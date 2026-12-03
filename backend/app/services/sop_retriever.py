"""Async SOP retriever backed by live Vertex AI Search with deterministic local SOP corpus fallback."""

import asyncio
from collections.abc import Mapping
import html
import logging
from pathlib import Path
import re
from typing import Any

from app.config import settings

logger = logging.getLogger("vak_gmp.sop_retriever")

CORPUS_DIR = Path(__file__).resolve().parent.parent / "sop_corpus"
_VERTEX_CLIENT: Any = None
_VERTEX_CLIENT_LOCATION: str | None = None

_LOCAL_CORPUS_INDEX: list[dict[str, Any]] = [
    {
        "sop_id": "SOP-CLN-204",
        "revision": "Rev.4",
        "status": "ACTIVE",
        "filename": "SOP-CLN-204_Rev4_ACTIVE.txt",
        "title": "Cleanroom Grade B Differential Pressure & Environmental Control",
        "effective_date": "2026-01-15",
        "rule_summary": (
            "Suite 04 Grade B requires >= 15.0 Pa differential cascade at all times; "
            "< 15.0 Pa triggers immediate QA_HOLD and OOS deviation."
        ),
        "min_diff_pressure_pa": 15.0,
        "superseded_rejected": "SOP-CLN-204 Rev.3 (10.0 Pa) [OBSOLETE_REJECTED]",
        "regulation": "Revised Schedule M, Part I, Clause 11.4 / 21 CFR 211.194",
        "keywords": (
            "pressure",
            "pa",
            "pascal",
            "hvac",
            "cleanroom",
            "suite",
            "cln",
            "204",
            "cascade",
            "grade",
            "15",
            "12",
        ),
    },
    {
        "sop_id": "SOP-DISP-108",
        "revision": "Rev.6",
        "status": "ACTIVE",
        "filename": "MFR-B409_Paracetamol_500mg.txt",
        "title": "MFR-B409 / API & Excipient Gravimetric Dispensing and Material Verification",
        "effective_date": "2026-02-01",
        "rule_summary": (
            "API Paracetamol IP target 12.40 +/- 0.05 kg (Lot P-882); Magnesium Stearate NF "
            "0.45 +/- 0.01 kg (Lot M-112). Quarantined/expired lots (M-104) trigger hard stop."
        ),
        "api_target_kg": 12.40,
        "api_tolerance_kg": 0.05,
        "excipient_target_kg": 0.45,
        "excipient_tolerance_kg": 0.01,
        "superseded_rejected": "SOP-DISP-108 Rev.5 [OBSOLETE_REJECTED]",
        "regulation": "Revised Schedule M / 21 CFR 211.101",
        "keywords": (
            "dispens",
            "weight",
            "kg",
            "paracetamol",
            "magnesium",
            "stearate",
            "lot",
            "quarant",
            "108",
            "mfr",
            "b409",
            "b-409",
            "p-882",
            "m-104",
            "m-112",
            "tolerance",
            "yield",
            "granulation",
        ),
    },
    {
        "sop_id": "SOP-QA-019",
        "revision": "Rev.3",
        "status": "ACTIVE",
        "filename": "MFR-B409_Paracetamol_500mg.txt",
        "title": "Contemporaneous eBMR Read-Back Lock, Part 11 Dual-Witness & OOS Escalation",
        "effective_date": "2026-03-01",
        "rule_summary": (
            "Mandatory spoken read-back confirmation required prior to SHA-256 ALCOA+ sealing. "
            "QA hold clearance requires 21 CFR Part 11 PIN re-auth & Ed25519 Dual-Witness signature."
        ),
        "superseded_rejected": "SOP-QA-019 Rev.2 [OBSOLETE_REJECTED]",
        "regulation": "Revised Schedule M, Part I, Clause 11.4 / 21 CFR Part 11 & 211.194",
        "keywords": (
            "ebmr",
            "alcoa",
            "readback",
            "read-back",
            "oos",
            "deviation",
            "qa",
            "hold",
            "signature",
            "ed25519",
            "part 11",
            "witness",
            "019",
        ),
    },
]


def _is_obsolete_doc(text: str) -> bool:
    upper = (text or "").upper()
    return (
        "OBSOLETE" in upper
        or "SUPERSEDED" in upper
        or "DO NOT USE" in upper
        or "REV.3" in upper
        and "10.0 PA" in upper
    )


def _get_vertex_client(location: str) -> Any:
    global _VERTEX_CLIENT, _VERTEX_CLIENT_LOCATION
    if _VERTEX_CLIENT is not None and _VERTEX_CLIENT_LOCATION == location:
        return _VERTEX_CLIENT
    from google.cloud import discoveryengine_v1 as discoveryengine

    client_options = (
        {"api_endpoint": f"{location}-discoveryengine.googleapis.com"}
        if location != "global"
        else None
    )
    _VERTEX_CLIENT = discoveryengine.SearchServiceClient(client_options=client_options)
    _VERTEX_CLIENT_LOCATION = location
    return _VERTEX_CLIENT


def _search_vertex_sync(query: str) -> dict[str, Any] | None:
    """Query Google Cloud Discovery Engine (Vertex AI Search) with version-pinning post-filter."""
    from google.cloud import discoveryengine_v1 as discoveryengine

    location = (settings.vertex_search_location or "global").strip()
    client = _get_vertex_client(location)
    serving_config = (
        f"projects/{settings.google_cloud_project.strip()}/locations/{location}"
        f"/collections/default_collection/dataStores/{settings.vertex_datastore_id.strip()}"
        "/servingConfigs/default_search"
    )
    request = discoveryengine.SearchRequest(
        serving_config=serving_config,
        query=query or "SOP-CLN-204 Grade B differential pressure",
        page_size=5,
        content_search_spec=discoveryengine.SearchRequest.ContentSearchSpec(
            snippet_spec=discoveryengine.SearchRequest.ContentSearchSpec.SnippetSpec(
                return_snippet=True
            )
        ),
    )
    response = client.search(request=request, timeout=15.0)

    rejected_notes: list[str] = []
    chosen: dict[str, Any] | None = None

    for result in response.results:
        doc = result.document
        derived = dict(doc.derived_struct_data or {})
        struct_data = dict(doc.struct_data or {})
        title = str(
            struct_data.get("title")
            or derived.get("title")
            or doc.name.rsplit("/", 1)[-1]
        )
        raw_snippets: list[str] = []
        for s in derived.get("snippets") or []:
            if isinstance(s, Mapping):
                val = str(s.get("snippet", "")).strip()
                if val:
                    raw_snippets.append(val)
        snippet_text = html.unescape(
            re.sub(
                r"\s+",
                " ",
                re.sub(r"<[^>]+>", "", " ".join(raw_snippets) or str(struct_data.get("summary", ""))),
            )
        ).strip()
        combined = f"{title} {snippet_text}"

        if _is_obsolete_doc(combined):
            rejected_notes.append(f"{title} [OBSOLETE_REJECTED]")
            continue

        if chosen is None:
            sop_match = re.search(r"(SOP-[A-Z]+-\d+|MFR-B\d+)", combined, re.IGNORECASE)
            sop_id = sop_match.group(1).upper() if sop_match else "SOP-CLN-204"
            rev_match = re.search(r"Rev\.?\s*(\d+)", combined, re.IGNORECASE)
            if rev_match:
                revision = f"Rev.{rev_match.group(1)}"
            elif sop_id.startswith("MFR-"):
                revision = "Rev.6"
            else:
                revision = "Rev.4"
            chosen = {
                "source": "vertex_ai_search",
                "query": query,
                "sop_id": sop_id,
                "revision": revision,
                "title": title,
                "document_uri": str(derived.get("link") or ""),
                "rule_summary": snippet_text
                or "Active GMP standard retrieved from Vertex AI Search.",
                "superseded_rejected": (
                    ", ".join(rejected_notes)
                    if rejected_notes
                    else "SOP-CLN-204 Rev.3 (10.0 Pa) [OBSOLETE_REJECTED]"
                ),
                "regulation": "Revised Schedule M, Part I, Clause 11.4 / 21 CFR 211.194",
                "min_diff_pressure_pa": 15.0,
            }

    if chosen is not None and rejected_notes:
        chosen["superseded_rejected"] = ", ".join(rejected_notes)
    return chosen


def _load_corpus_text(filename: str) -> str:
    path = CORPUS_DIR / filename
    if path.exists():
        try:
            return path.read_text(encoding="utf-8")
        except Exception:
            return ""
    return ""


async def retrieve_sop(query: str) -> dict[str, Any]:
    """Retrieve active GMP SOP rule from Vertex AI Search or indexed local SOP corpus."""
    q = (query or "").strip()

    if settings.vertex_datastore_id.strip() and settings.google_cloud_project.strip():
        try:
            vertex_result = await asyncio.to_thread(_search_vertex_sync, q)
            if vertex_result is not None:
                return vertex_result
        except Exception as exc:
            logger.warning("Vertex AI Search fallback to local_sop_index: %s", exc)

    q_lower = q.lower()
    obsolete_detected: list[str] = []
    if CORPUS_DIR.exists():
        for txt_file in sorted(CORPUS_DIR.glob("*.txt")):
            name_upper = txt_file.name.upper()
            if "OBSOLETE" in name_upper or "REV3" in name_upper:
                obsolete_detected.append(
                    f"{txt_file.stem.replace('_', ' ')} [OBSOLETE_REJECTED]"
                )

    best_doc = _LOCAL_CORPUS_INDEX[0]
    best_score = -1
    for doc in _LOCAL_CORPUS_INDEX:
        corpus_text = _load_corpus_text(doc["filename"]).lower()
        score = sum(2 for kw in doc["keywords"] if kw in q_lower)
        if corpus_text:
            for token in re.findall(r"[a-z0-9.-]{3,}", q_lower):
                if token in corpus_text:
                    score += 1
        if score > best_score:
            best_score = score
            best_doc = doc

    superseded = best_doc["superseded_rejected"]
    if best_doc["sop_id"] == "SOP-CLN-204" and obsolete_detected:
        superseded = f"SOP-CLN-204 Rev.3 (10.0 Pa) [OBSOLETE_REJECTED]"

    return {
        "source": "local_sop_index",
        "query": query,
        "sop_id": best_doc["sop_id"],
        "revision": best_doc["revision"],
        "status": best_doc["status"],
        "effective_date": best_doc["effective_date"],
        "title": best_doc["title"],
        "rule_summary": best_doc["rule_summary"],
        "superseded_rejected": superseded,
        "regulation": best_doc["regulation"],
        "min_diff_pressure_pa": best_doc.get("min_diff_pressure_pa", 15.0),
        "corpus_document": best_doc["filename"],
    }
