"""REST endpoints for Batch B-409 ALCOA+ eBMR state, tamper simulation, Part 11 export, and reset."""

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app.agent.tools import _serialize_deviation, serialize_batch_snapshot
from app.db.database import db_session
from app.db.models import AuditEvent, Batch, EbmrEntry, QaDeviation, utc_now_iso
from app.db.seed import reset_demo_batch
from app.services.alcoa_crypto import (
    verify_batch_chain,
    verify_dual_witness_signature,
)
from app.services.benchmarks import get_benchmarks_summary
from app.services.session_hub import session_hub

router = APIRouter(prefix="/api/batches", tags=["batches"])


async def compute_full_chain_report(batch_id: str) -> dict | None:
    """Recompute SHA-256 chain across all eBMR steps and verify Ed25519 deviation signatures."""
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

    chain_info = verify_batch_chain(entries)
    sig_checks = []
    for dev in deviations:
        if not dev.signature_hex:
            continue
        valid = False
        if dev.signing_payload_json:
            try:
                valid = verify_dual_witness_signature(
                    json.loads(dev.signing_payload_json), dev.signature_hex
                )
            except Exception:
                valid = False
        sig_checks.append(
            {
                "deviation_id": dev.id,
                "algorithm": "Ed25519",
                "public_key_fingerprint": dev.public_key_fingerprint,
                "witnesses": [dev.operator_id or "OP-108", dev.qa_badge_id],
                "signature_valid": valid,
            }
        )

    all_sigs_valid = all(item["signature_valid"] for item in sig_checks)
    if not chain_info["chain_valid"]:
        broken_step = chain_info["broken_at_step"]
        status_label = f"CHAIN_TAMPER_DETECTED at Step {int(broken_step):02d}"
    elif not all_sigs_valid:
        status_label = "ED25519_SIGNATURE_INVALID"
    else:
        status_label = "VALID"

    return {
        "batch_id": batch_id,
        "chain_valid": chain_info["chain_valid"],
        "verified_steps": chain_info["verified_steps"],
        "broken_at_step": chain_info["broken_at_step"],
        "signatures_checked": len(sig_checks),
        "all_signatures_valid": all_sigs_valid,
        "deviation_signatures": sig_checks,
        "status": status_label,
    }


@router.get("/{batch_id}")
async def get_batch(batch_id: str) -> dict:
    snapshot = await serialize_batch_snapshot(batch_id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
    return snapshot


@router.get("/{batch_id}/verify-chain")
async def verify_chain_endpoint(batch_id: str) -> dict:
    report = await compute_full_chain_report(batch_id)
    if report is None:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
    return report


@router.post("/{batch_id}/simulate-tamper")
async def simulate_tamper(batch_id: str) -> dict:
    """Intentionally mutate a sealed step in SQLite without re-hashing to prove SHA-256 tamper detection."""
    now = utc_now_iso()
    async with db_session() as session:
        entries = list(
            await session.scalars(
                select(EbmrEntry)
                .where(EbmrEntry.batch_id == batch_id)
                .order_by(EbmrEntry.step_no.asc())
            )
        )
        if not entries:
            raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")

        step2 = next(
            (e for e in entries if e.step_no == 2 and e.status == "VERIFIED" and e.sha256_hash),
            None,
        )
        target = step2 or next(
            (e for e in reversed(entries) if e.status == "VERIFIED" and e.sha256_hash),
            None,
        )
        if target is None:
            raise HTTPException(
                status_code=409,
                detail="No sealed VERIFIED eBMR entries found to tamper",
            )

        base_weight = float(target.net_weight_kg or 12.40)
        new_weight = round(base_weight + 0.05, 2)
        target.net_weight_kg = new_weight
        if target.step_no == 1:
            target.actual_qty = f"{new_weight:.2f} Pa · TAMPERED"
        else:
            target.actual_qty = f"{new_weight:.2f} kg"
        target.note = f"TAMPER TEST (+0.05 -> {new_weight:.2f})"
        target.updated_at = now
        tampered_step_no = target.step_no
        await session.commit()

    report = await compute_full_chain_report(batch_id)
    assert report is not None
    snapshot = await serialize_batch_snapshot(batch_id)
    assert snapshot is not None
    await session_hub.broadcast(batch_id, {"type": "ebmr_update", "snapshot": snapshot})

    return {
        **report,
        "tampered_step_no": tampered_step_no,
        "snapshot": snapshot,
    }


@router.get("/{batch_id}/audit-export")
async def export_part11_audit_bundle(batch_id: str) -> JSONResponse:
    snapshot = await serialize_batch_snapshot(batch_id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")

    report = await compute_full_chain_report(batch_id)
    benchmarks = await get_benchmarks_summary(batch_id=batch_id)

    async with db_session() as session:
        events = list(
            await session.scalars(
                select(AuditEvent)
                .where(AuditEvent.batch_id == batch_id)
                .order_by(AuditEvent.id.asc())
            )
        )
        deviations = list(
            await session.scalars(
                select(QaDeviation)
                .where(QaDeviation.batch_id == batch_id)
                .order_by(QaDeviation.created_at.asc())
            )
        )

    bundle = {
        "export_version": "21CFR-PART11-ALCOA-V1",
        "exported_at_utc": utc_now_iso(),
        "compliance_standards": [
            "21 CFR Part 11 (Dual-Witness Ed25519)",
            "21 CFR 211.194",
            "Revised Schedule M, Part I, Clause 11.4",
            "ALCOA+ SHA-256 Hash Chain",
        ],
        "batch": snapshot["batch"],
        "chain_verification": report,
        "telemetry": snapshot["telemetry"],
        "ebmr_entries": snapshot["ebmr_entries"],
        "deviations": [_serialize_deviation(d) for d in deviations],
        "audit_events": [
            {
                "id": ev.id,
                "event_type": ev.event_type,
                "actor": ev.actor,
                "tool_name": ev.tool_name,
                "verdict": ev.verdict,
                "duration_ms": ev.duration_ms,
                "payload": json.loads(ev.payload_json) if ev.payload_json else {},
                "created_at": ev.created_at,
            }
            for ev in events
        ],
        "benchmarks": benchmarks,
    }

    return JSONResponse(
        content=bundle,
        headers={
            "Content-Disposition": f'attachment; filename="VAK-GMP_{batch_id}_Part11_Audit.json"'
        },
    )


@router.post("/{batch_id}/reset")
async def reset_batch(batch_id: str) -> dict:
    await reset_demo_batch(batch_id)
    snapshot = await serialize_batch_snapshot(batch_id)
    assert snapshot is not None
    await session_hub.broadcast(batch_id, {"type": "ebmr_update", "snapshot": snapshot})
    await session_hub.broadcast(
        batch_id,
        {"type": "telemetry_update", "telemetry": snapshot["telemetry"]},
    )
    return snapshot


@router.post("/{batch_id}/staged/{staged_id}/undo")
async def undo_staged_readback(batch_id: str, staged_id: str) -> dict:
    now = utc_now_iso()
    async with db_session() as session:
        entry = await session.scalar(
            select(EbmrEntry).where(
                EbmrEntry.batch_id == batch_id,
                EbmrEntry.id == staged_id,
            )
        )
        if entry is None:
            raise HTTPException(
                status_code=404,
                detail=f"Staged entry {staged_id} not found for batch {batch_id}",
            )
        if entry.status == "VERIFIED":
            raise HTTPException(
                status_code=409,
                detail="Cannot undo an already sealed VERIFIED entry",
            )

        entry.status = "ACTIVE"
        entry.staged_readback_json = None
        entry.spoken_summary = None
        entry.actual_qty = None
        entry.net_weight_kg = None
        entry.lot_id = None
        entry.note = "Staged read-back reverted by operator"
        entry.updated_at = now

        batch = await session.scalar(select(Batch).where(Batch.id == batch_id))
        if batch is not None and batch.status == "AWAITING_READBACK":
            batch.status = "IN_PROGRESS"
            batch.updated_at = now

        await session.commit()

    snapshot = await serialize_batch_snapshot(batch_id)
    assert snapshot is not None
    await session_hub.broadcast(batch_id, {"type": "ebmr_update", "snapshot": snapshot})
    return snapshot
