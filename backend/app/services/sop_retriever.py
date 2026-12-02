"""Async SOP retriever backed by deterministic local corpus (Vertex AI Search hook ready for Day 3)."""

from typing import Any

_SOP_CORPUS: list[dict[str, Any]] = [
    {
        "sop_id": "SOP-CLN-204",
        "revision": "Rev.4",
        "title": "Cleanroom Grade B Differential Pressure & Environmental Control",
        "effective_date": "2026-01-15",
        "rule_summary": "Suite 04 Grade B requires >= 15.0 Pa differential cascade at all times.",
        "min_diff_pressure_pa": 15.0,
        "superseded_rejected": "SOP-CLN-204 Rev.3 [OBSOLETE_REJECTED]",
        "regulation": "Revised Schedule M, Part I / EU GMP Annex 1",
        "keywords": ("pressure", "pa", "pascal", "hvac", "cleanroom", "suite", "cln", "204", "cascade", "grade"),
    },
    {
        "sop_id": "SOP-DISP-108",
        "revision": "Rev.6",
        "title": "API & Excipient Gravimetric Dispensing and Material Verification",
        "effective_date": "2026-02-01",
        "rule_summary": (
            "API Paracetamol IP target 12.40 +/- 0.05 kg; Magnesium Stearate NF 0.45 +/- 0.01 kg. "
            "Quarantined or expired lots are strictly prohibited."
        ),
        "api_target_kg": 12.40,
        "api_tolerance_kg": 0.05,
        "excipient_target_kg": 0.45,
        "excipient_tolerance_kg": 0.01,
        "superseded_rejected": "SOP-DISP-108 Rev.5 [OBSOLETE_REJECTED]",
        "regulation": "Revised Schedule M / 21 CFR 211.101",
        "keywords": ("dispens", "weight", "kg", "paracetamol", "magnesium", "stearate", "lot", "quarant", "108", "tolerance"),
    },
    {
        "sop_id": "SOP-QA-019",
        "revision": "Rev.3",
        "title": "Contemporaneous eBMR Read-Back Lock & OOS Deviation Escalation",
        "effective_date": "2026-03-01",
        "rule_summary": (
            "Mandatory spoken read-back confirmation required prior to cryptographic SHA-256 ALCOA+ sealing. "
            "Any OOS pressure (<15.0 Pa) or quarantined lot triggers immediate QA_HOLD."
        ),
        "superseded_rejected": "SOP-QA-019 Rev.2 [OBSOLETE_REJECTED]",
        "regulation": "Revised Schedule M, Part I, Clause 11.4 / 21 CFR 211.194",
        "keywords": ("ebmr", "alcoa", "readback", "read-back", "oos", "deviation", "qa", "hold", "signature", "019"),
    },
]


async def retrieve_sop(query: str) -> dict[str, Any]:
    """Retrieve active GMP SOP rule from local deterministic corpus (Day 3: Vertex AI Search)."""
    q = (query or "").strip().lower()

    best_doc = _SOP_CORPUS[0]
    best_score = -1
    for doc in _SOP_CORPUS:
        score = sum(1 for kw in doc["keywords"] if kw in q)
        if score > best_score:
            best_score = score
            best_doc = doc

    return {
        "source": "local_deterministic_sop_corpus",
        "query": query,
        "sop_id": best_doc["sop_id"],
        "revision": best_doc["revision"],
        "title": best_doc["title"],
        "rule_summary": best_doc["rule_summary"],
        "superseded_rejected": best_doc["superseded_rejected"],
        "regulation": best_doc["regulation"],
        "min_diff_pressure_pa": best_doc.get("min_diff_pressure_pa", 15.0),
    }
