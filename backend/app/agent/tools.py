"""Real async DB- and connector-backed ADK tools for VAK-GMP."""

import asyncio
import json
import time
from typing import Any

from sqlalchemy import select

from app.connectors import erp_adapter, scada_adapter
from app.db.database import db_session
from app.db.models import (
    AuditEvent,
    Batch,
    EbmrEntry,
    QaDeviation,
    ist_hms_now,
    utc_now_iso,
)
from app.services.alcoa_crypto import (
    GENESIS_HASH,
    build_entry_hash_payload,
    compute_entry_hash,
    verify_batch_chain,
    verify_dual_witness_signature,
)
from app.services.benchmarks import record_benchmark
from app.services.session_hub import session_hub
from app.services.sop_retriever import retrieve_sop


def _hms_from_iso(iso_ts: str | None) -> str | None:
    if not iso_ts:
        return None
    if "T" in iso_ts and len(iso_ts) >= 19:
        return iso_ts[11:19]
    return iso_ts


def _serialize_deviation(dev: QaDeviation) -> dict[str, Any]:
    sig_valid = False
    if dev.signature_hex and dev.signing_payload_json:
        try:
            payload = json.loads(dev.signing_payload_json)
            sig_valid = verify_dual_witness_signature(payload, dev.signature_hex)
        except Exception:
            sig_valid = False

    return {
        "id": dev.id,
        "code": dev.code,
        "batch_id": dev.batch_id,
        "reason_code": dev.reason_code,
        "title": dev.title,
        "severity": dev.severity,
        "status": dev.status,
        "cited_regulation": dev.cited_regulation,
        "cited_sop": dev.cited_sop,
        "hinglish_source": dev.hinglish_source,
        "english_report": dev.english_report,
        "recommended_lot": dev.recommended_lot,
        "approved_replacement_lot": dev.approved_replacement_lot,
        "qa_reviewer": dev.qa_reviewer,
        "qa_badge_id": dev.qa_badge_id,
        "operator_id": dev.operator_id,
        "signature_hex": dev.signature_hex,
        "public_key_fingerprint": dev.public_key_fingerprint,
        "signed_at_utc": dev.signed_at_utc,
        "signoff_duration_s": dev.signoff_duration_s,
        "signature_algorithm": "Ed25519" if dev.signature_hex else None,
        "signature_valid": sig_valid,
        "audio_timestamp": dev.audio_timestamp,
        "created_at": dev.created_at,
        "resolved_at": dev.resolved_at,
    }


async def serialize_batch_snapshot(batch_id: str = "B-409") -> dict[str, Any] | None:
    """Build canonical JSON snapshot of Batch, eBMR steps, deviations, telemetry, and hash chain."""
    async with db_session() as session:
        batch = await session.scalar(select(Batch).where(Batch.id == batch_id))
        if batch is None:
            return None

        entries = list(
            await session.scalars(
                select(EbmrEntry)
                .where(EbmrEntry.batch_id == batch_id)
                .order_by(EbmrEntry.step_no.asc())
            )
        )
        deviations = list(
            await session.scalars(
                select(QaDeviation)
                .where(QaDeviation.batch_id == batch_id)
                .order_by(QaDeviation.created_at.desc())
            )
        )

    telemetry = await scada_adapter.get_suite_telemetry(batch.suite_id)
    chain_info = verify_batch_chain(entries)

    active_dev = next((d for d in deviations if d.status == "OPEN_HOLD"), None)
    if active_dev is None and deviations:
        active_dev = deviations[0]

    serialized_entries = [
        {
            "id": e.id,
            "batch_id": e.batch_id,
            "step_no": e.step_no,
            "title": e.title,
            "material_spec": e.material_spec,
            "lot_id": e.lot_id,
            "target_qty": e.target_qty,
            "actual_qty": e.actual_qty,
            "net_weight_kg": e.net_weight_kg,
            "status": e.status,
            "spoken_summary": e.spoken_summary,
            "staged_readback": (
                json.loads(e.staged_readback_json) if e.staged_readback_json else None
            ),
            "operator_id": e.operator_id,
            "qa_witness_id": e.qa_witness_id,
            "note": e.note,
            "prev_hash": e.prev_hash,
            "sha256_hash": e.sha256_hash,
            "delta_sec": e.delta_sec,
            "sealed_at": e.sealed_at,
            "timestamp": _hms_from_iso(e.sealed_at),
        }
        for e in entries
    ]

    staged_readback = next(
        (
            item["staged_readback"]
            for item in serialized_entries
            if item["status"] == "AWAITING_READBACK" and item["staged_readback"]
        ),
        None,
    )

    return {
        "batch": {
            "id": batch.id,
            "product_name": batch.product_name,
            "suite_id": batch.suite_id,
            "grade": batch.grade,
            "status": batch.status,
            "updated_at": batch.updated_at,
        },
        "ebmr_entries": serialized_entries,
        "staged_readback": staged_readback,
        "deviations": [_serialize_deviation(d) for d in deviations],
        "active_deviation": _serialize_deviation(active_dev) if active_dev else None,
        "telemetry": telemetry,
        "chain_valid": chain_info["chain_valid"],
        "verified_steps": chain_info["verified_steps"],
        "broken_at_step": chain_info["broken_at_step"],
    }


_DEVIATION_LOCK = asyncio.Lock()
_EBMR_WRITE_LOCK = asyncio.Lock()


def _infer_target_step_no(
    step_no: int | None,
    lot_id: str | None,
    operator_transcript: str,
    reason_code: str,
) -> int | None:
    if step_no is not None:
        return int(step_no)

    norm_lot = (lot_id or "").strip().upper()
    text_lower = f"{operator_transcript or ''} {reason_code or ''}".lower()

    if norm_lot in ("M-104", "M-112") or any(
        kw in text_lower
        for kw in ("m-104", "m104", "m-112", "magnesium", "stearate", "excipient", "step 03", "step 3")
    ):
        return 3
    if norm_lot == "P-882" or any(
        kw in text_lower for kw in ("p-882", "p882", "paracetamol", "step 02", "step 2")
    ):
        return 2
    return None


async def create_deviation_and_hold(
    *,
    batch_id: str,
    reason_code: str,
    operator_transcript: str,
    regulatory_clause: str,
    cited_sop: str = "SOP-QA-019 Rev.3",
    title: str | None = None,
    recommended_lot: str | None = "M-112",
    step_no: int | None = None,
    lot_id: str | None = None,
    english_report: str | None = None,
) -> dict[str, Any]:
    """Lock batch in QA_HOLD, persist or update open DEV-2026-XXXX safely under lock."""
    now = utc_now_iso()
    hms = ist_hms_now()
    inferred_step_no = _infer_target_step_no(step_no, lot_id, operator_transcript, reason_code)

    async with _DEVIATION_LOCK:
        async with db_session() as session:
            existing_devs = list(await session.scalars(select(QaDeviation)))
            open_dev = next(
                (
                    d
                    for d in existing_devs
                    if d.batch_id == batch_id and d.status == "OPEN_HOLD"
                ),
                None,
            )

            max_seq = 890
            for d in existing_devs:
                if "-" in d.id:
                    tail = d.id.rsplit("-", 1)[-1]
                    if tail.isdigit():
                        max_seq = max(max_seq, int(tail))
            dev_id = open_dev.id if open_dev is not None else f"DEV-2026-{max_seq + 1:04d}"

            batch = await session.scalar(select(Batch).where(Batch.id == batch_id))
            if batch is not None:
                batch.status = "QA_HOLD"
                batch.updated_at = now

            entries = list(
                await session.scalars(
                    select(EbmrEntry)
                    .where(EbmrEntry.batch_id == batch_id)
                    .order_by(EbmrEntry.step_no.asc())
                )
            )
            target_entry = None
            if inferred_step_no is not None:
                target_entry = next(
                    (e for e in entries if e.step_no == int(inferred_step_no)), None
                )
            if target_entry is None:
                target_entry = next(
                    (e for e in entries if e.status in ("AWAITING_READBACK", "ACTIVE")),
                    None,
                )
            if target_entry is not None and target_entry.status != "VERIFIED":
                target_entry.status = "QA_HOLD"
                target_entry.staged_readback_json = None
                target_entry.note = f"QA HOLD · {dev_id} ({reason_code})"
                target_entry.updated_at = now

            report_text = english_report or (
                f"Automated Policy Gateway blocked {reason_code} in Suite 04 Grade B ({batch_id}). "
                f"Hard stop engaged per {regulatory_clause}; QA authorization required before resuming."
            )

            if open_dev is not None:
                if reason_code in ("QUARANTINED_LOT_BLOCKED", "OOS_PRESSURE_VIOLATION"):
                    open_dev.reason_code = reason_code
                    open_dev.title = title or f"{reason_code} · Suite 04 Compliance Hold"
                    open_dev.cited_regulation = regulatory_clause
                    open_dev.cited_sop = cited_sop
                    open_dev.english_report = report_text
                    if recommended_lot:
                        open_dev.recommended_lot = recommended_lot
                deviation = open_dev
            else:
                deviation = QaDeviation(
                    id=dev_id,
                    code=dev_id,
                    batch_id=batch_id,
                    reason_code=reason_code,
                    title=title or f"{reason_code} · Suite 04 Compliance Hold",
                    severity="CRITICAL",
                    status="OPEN_HOLD",
                    cited_regulation=regulatory_clause,
                    cited_sop=cited_sop,
                    hinglish_source=operator_transcript,
                    english_report=report_text,
                    recommended_lot=recommended_lot,
                    qa_reviewer="Dr. S. Kulkarni",
                    qa_badge_id="#QA-402",
                    audio_timestamp=hms,
                    created_at=now,
                )
                session.add(deviation)
                session.add(
                    AuditEvent(
                        batch_id=batch_id,
                        event_type="QA_DEVIATION_OPENED",
                        actor="POLICY_GATEWAY",
                        verdict="QA_HOLD",
                        duration_ms=0,
                        payload_json=json.dumps({"deviation_id": dev_id, "reason_code": reason_code}),
                        created_at=now,
                    )
                )
            await session.commit()
            await session.refresh(deviation)

        return _serialize_deviation(deviation)


async def verify_lot_inventory(lot_id: str, batch_id: str = "B-409") -> dict[str, Any]:
    """Query SAP/LIMS ERP inventory status, COA reference, and expiry date for a material lot.

    Args:
        lot_id: Material lot identifier printed on the drum or bin label (e.g. P-882, M-104, M-112).
        batch_id: Active batch identifier (default B-409).

    Returns:
        Dictionary containing lot release status, material name, expiry date, COA, and any hold reason.
    """
    lot = await erp_adapter.get_lot(lot_id)
    return {"batch_id": batch_id, **lot}


async def check_cleanroom_telemetry(suite_id: str = "SUITE-04") -> dict[str, Any]:
    """Read live OPC-UA SCADA telemetry for Grade B cleanroom differential pressure, temp, and RH.

    Args:
        suite_id: Cleanroom suite identifier (default SUITE-04).

    Returns:
        Dictionary with differential pressure (Pa), 15.0 Pa SOP limit, temperature, RH, and in_spec.
    """
    return await scada_adapter.get_suite_telemetry(suite_id)


async def query_gmp_sop(query: str) -> dict[str, Any]:
    """Retrieve active GMP SOP threshold rules (pinning active revisions and rejecting obsolete ones).

    Args:
        query: Natural-language compliance or SOP topic question.

    Returns:
        Active SOP rule dictionary with revision and superseded revision notice.
    """
    return await retrieve_sop(query)


async def stage_ebmr_entry(
    batch_id: str,
    step_no: int,
    material_lot: str,
    net_weight_kg: float,
    spoken_summary: str,
) -> dict[str, Any]:
    """Stage an eBMR step for mandatory spoken read-back confirmation prior to ALCOA+ SHA-256 sealing.

    Args:
        batch_id: Batch ID (e.g. B-409).
        step_no: eBMR step number (1-4).
        material_lot: Material lot ID being dispensed (e.g. P-882, M-112).
        net_weight_kg: Measured scale net weight in kilograms.
        spoken_summary: Concise Hinglish/English read-back phrase for the operator to confirm.

    Returns:
        Staged entry details and exact spoken read-back confirmation prompt.
    """
    now = utc_now_iso()
    norm_lot = (material_lot or "").strip().upper()
    weight_val = round(float(net_weight_kg), 2)

    async with _EBMR_WRITE_LOCK:
        async with db_session() as session:
            batch = await session.scalar(select(Batch).where(Batch.id == batch_id))
            if batch is None:
                return {"status": "ERROR", "reason": f"Batch {batch_id} not found."}

            entry = await session.scalar(
                select(EbmrEntry).where(
                    EbmrEntry.batch_id == batch_id, EbmrEntry.step_no == int(step_no)
                )
            )
            if entry is None:
                return {
                    "status": "ERROR",
                    "reason": f"Step {step_no} not found for batch {batch_id}.",
                }
            if entry.status == "VERIFIED":
                return {
                    "status": "ERROR",
                    "reason": f"Step {step_no} is already sealed VERIFIED.",
                }

            readback_prompt = (
                spoken_summary.strip()
                or f"Lot {norm_lot}, {weight_val:.2f} kg confirm karein — Commit kar do?"
            )
            readback_payload = {
                "stepId": entry.id,
                "promptText": readback_prompt,
                "fields": [
                    {"label": "LOT", "value": norm_lot},
                    {"label": "NET WEIGHT", "value": f"{weight_val:.2f} kg"},
                    {"label": "STEP", "value": f"0{entry.step_no}"},
                ],
                "progressPct": 68,
                "awaitingConfirmation": True,
            }

            entry.lot_id = norm_lot
            entry.net_weight_kg = weight_val
            entry.actual_qty = f"{weight_val:.2f} kg"
            entry.spoken_summary = readback_prompt
            entry.staged_readback_json = json.dumps(readback_payload)
            entry.status = "AWAITING_READBACK"
            entry.note = "Awaiting spoken read-back confirmation"
            entry.updated_at = now

            batch.status = "AWAITING_READBACK"
            batch.updated_at = now
            await session.commit()

        snapshot = await serialize_batch_snapshot(batch_id)
        await session_hub.broadcast(
            batch_id,
            {"type": "readback_staged", "staged_readback": snapshot["staged_readback"], "snapshot": snapshot},
        )
        await session_hub.broadcast(batch_id, {"type": "ebmr_update", "snapshot": snapshot})

    return {
        "status": "AWAITING_READBACK",
        "staged_entry_id": f"{batch_id}-step-{int(step_no):02d}",
        "batch_id": batch_id,
        "step_no": int(step_no),
        "lot_id": norm_lot,
        "net_weight_kg": weight_val,
        "readback_prompt": readback_prompt,
    }


async def commit_ebmr_entry(
    staged_entry_id: str,
    operator_confirmed_readback: bool,
    operator_id: str = "OP-108",
) -> dict[str, Any]:
    """Cryptographically chain and seal a staged eBMR step after spoken read-back confirmation.

    Args:
        staged_entry_id: Staged EbmrEntry ID (e.g. B-409-step-02 or B-409-step-03).
        operator_confirmed_readback: Must be strictly True after operator confirms spoken read-back.
        operator_id: Cleanroom operator badge ID (default OP-108).

    Returns:
        Dictionary with sealed SHA-256 hash, previous hash, contemporaneous delta, and chain status.
    """
    if operator_confirmed_readback is not True:
        return {
            "status": "POLICY_BLOCKED",
            "code": "READBACK_REQUIRED",
            "reason": "Mandatory spoken read-back confirmation is required prior to eBMR commit.",
        }

    # If invoked in parallel with stage_ebmr_entry in the same ADK tool batch,
    # yield briefly so sibling stage_ebmr_entry commits weight/lot before SHA-256 sealing.
    for _ in range(10):
        async with db_session() as probe_session:
            probe_entry = await probe_session.scalar(
                select(EbmrEntry).where(EbmrEntry.id == staged_entry_id)
            )
            if (
                probe_entry is None
                or probe_entry.status == "AWAITING_READBACK"
                or probe_entry.net_weight_kg is not None
            ):
                break
        await asyncio.sleep(0.025)

    commit_start = time.perf_counter()
    now = utc_now_iso()
    async with _EBMR_WRITE_LOCK:
        async with db_session() as session:
            entry = await session.scalar(
                select(EbmrEntry).where(EbmrEntry.id == staged_entry_id)
            )
            if entry is None:
                return {
                    "status": "ERROR",
                    "reason": f"Staged entry '{staged_entry_id}' not found.",
                }

            batch = await session.scalar(select(Batch).where(Batch.id == entry.batch_id))
            entries = list(
                await session.scalars(
                    select(EbmrEntry)
                    .where(EbmrEntry.batch_id == entry.batch_id)
                    .order_by(EbmrEntry.step_no.asc())
                )
            )

            prior_verified = [
                e for e in entries if e.step_no < entry.step_no and e.status == "VERIFIED" and e.sha256_hash
            ]
            prev_hash = prior_verified[-1].sha256_hash if prior_verified else GENESIS_HASH

            commit_ms = max(1, int((time.perf_counter() - commit_start) * 1000))
            entry.status = "VERIFIED"
            entry.operator_id = operator_id
            entry.delta_sec = f"Δ {max(0.01, commit_ms / 1000):.2f}s"
            entry.sealed_at = now
            entry.staged_readback_json = None
            entry.note = f"Sealed contemporaneously by {operator_id}"
            entry.prev_hash = prev_hash
            entry.sha256_hash = compute_entry_hash(prev_hash, build_entry_hash_payload(entry))
            entry.updated_at = now

            next_queued = next(
                (e for e in entries if e.step_no > entry.step_no and e.status == "QUEUED"),
                None,
            )
            if next_queued is not None:
                next_queued.status = "ACTIVE"
                next_queued.note = "Ready for optical & gravimetric verification"
                next_queued.updated_at = now

            all_verified = all(
                (e.id == entry.id or e.status == "VERIFIED") for e in entries
            )
            if batch is not None:
                batch.status = "ALCOA_VERIFIED" if all_verified else "IN_PROGRESS"
                batch.updated_at = now

            session.add(
                AuditEvent(
                    batch_id=entry.batch_id,
                    event_type="EBMR_STEP_SEALED",
                    actor=operator_id,
                    tool_name="commit_ebmr_entry",
                    verdict="VERIFIED",
                    duration_ms=commit_ms,
                    payload_json=json.dumps(
                        {
                            "entry_id": entry.id,
                            "step_no": entry.step_no,
                            "lot_id": entry.lot_id,
                            "sha256_hash": entry.sha256_hash,
                        }
                    ),
                    created_at=now,
                )
            )
            await session.commit()

            batch_id = entry.batch_id
            sealed_hash = entry.sha256_hash
            step_no = entry.step_no
            delta_sec = entry.delta_sec

        await record_benchmark(
            "alcoa_commit_delta_ms",
            float(commit_ms),
            "ms",
            batch_id=batch_id,
            meta={"step_no": step_no, "entry_id": staged_entry_id},
        )
        snapshot = await serialize_batch_snapshot(batch_id)
        await session_hub.broadcast(batch_id, {"type": "ebmr_update", "snapshot": snapshot})

    return {
        "status": "VERIFIED",
        "entry_id": staged_entry_id,
        "batch_id": batch_id,
        "step_no": step_no,
        "prev_hash": prev_hash,
        "sha256_hash": sealed_hash,
        "delta_sec": delta_sec,
        "chain_valid": snapshot["chain_valid"],
    }


async def trigger_qa_deviation(
    batch_id: str,
    reason_code: str,
    operator_transcript: str,
    regulatory_clause: str = "Revised Schedule M, Part I, Clause 11.4 / 21 CFR 211.194",
) -> dict[str, Any]:
    """Open an OOS Deviation Report and lock the batch in QA_HOLD when a GMP violation is detected.

    Args:
        batch_id: Batch ID (e.g. B-409).
        reason_code: Short machine code (e.g. QUARANTINED_LOT, OOS_PRESSURE_VIOLATION).
        operator_transcript: Spoken Hinglish/English operator context triggering the hold.
        regulatory_clause: Applicable GMP regulatory citation.

    Returns:
        Created deviation record and QA_HOLD status.
    """
    deviation = await create_deviation_and_hold(
        batch_id=batch_id,
        reason_code=reason_code,
        operator_transcript=operator_transcript,
        regulatory_clause=regulatory_clause,
        cited_sop="SOP-CLN-204 Rev.4 / SOP-DISP-108 Rev.6",
    )
    snapshot = await serialize_batch_snapshot(batch_id)
    await session_hub.broadcast(
        batch_id,
        {"type": "deviation_alert", "deviation": deviation, "snapshot": snapshot},
    )
    await session_hub.broadcast(batch_id, {"type": "ebmr_update", "snapshot": snapshot})
    return {"status": "QA_HOLD", "deviation": deviation}
