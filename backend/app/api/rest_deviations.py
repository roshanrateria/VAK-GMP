"""REST endpoints for OOS QA deviations and 21 CFR Part 11 Ed25519 Dual-Witness authorization."""

from datetime import datetime, timezone
import json
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from app.agent.tools import _serialize_deviation, serialize_batch_snapshot
from app.config import settings
from app.connectors import scada_adapter
from app.db.database import db_session
from app.db.models import AuditEvent, Batch, EbmrEntry, QaDeviation, ist_hms_now, utc_now_iso
from app.services.alcoa_crypto import (
    build_dual_witness_payload,
    compute_snapshot_sha256,
    get_qa_public_key_fingerprint,
    sign_dual_witness_payload,
    verify_dual_witness_signature,
)
from app.services.benchmarks import record_benchmark
from app.services.session_hub import session_hub

router = APIRouter(prefix="/api/deviations", tags=["deviations"])


class AuthorizeDeviationRequest(BaseModel):
    decision: Literal["AUTHORIZE_LOT_SWAP", "MAINTAIN_HARD_STOP"]
    approved_replacement_lot: str | None = "M-112"
    qa_manager_id: str = "QA-402"
    qa_manager_name: str = "Dr. S. Kulkarni"
    operator_id: str = "OP-108"
    qa_pin: str = ""
    restore_pressure_pa: float | None = None


def _parse_utc_iso(ts: str | None) -> datetime | None:
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except ValueError:
        return None


@router.get("")
async def list_deviations(batch_id: str | None = None) -> dict:
    async with db_session() as session:
        stmt = select(QaDeviation).order_by(QaDeviation.created_at.desc())
        if batch_id:
            stmt = stmt.where(QaDeviation.batch_id == batch_id)
        rows = list(await session.scalars(stmt))
    return {"deviations": [_serialize_deviation(d) for d in rows]}


@router.post("/{deviation_id}/authorize")
async def authorize_deviation(
    deviation_id: str, body: AuthorizeDeviationRequest
) -> dict:
    if (body.qa_pin or "").strip() != settings.qa_demo_pin:
        raise HTTPException(
            status_code=403,
            detail="Invalid 21 CFR Part 11 QA Manager PIN",
        )

    now = utc_now_iso()
    badge = (
        body.qa_manager_id
        if body.qa_manager_id.startswith("#")
        else f"#{body.qa_manager_id}"
    )
    operator_id = (body.operator_id or "OP-108").strip() or "OP-108"

    async with db_session() as session:
        deviation = await session.scalar(
            select(QaDeviation).where(QaDeviation.id == deviation_id)
        )
        if deviation is None:
            raise HTTPException(
                status_code=404, detail=f"Deviation {deviation_id} not found"
            )

        batch_id = deviation.batch_id
        batch = await session.scalar(select(Batch).where(Batch.id == batch_id))
        suite_id = batch.suite_id if batch else "SUITE-04"
        entries = list(
            await session.scalars(
                select(EbmrEntry)
                .where(EbmrEntry.batch_id == batch_id)
                .order_by(EbmrEntry.step_no.asc())
            )
        )

        if body.decision == "AUTHORIZE_LOT_SWAP":
            replacement_lot = (body.approved_replacement_lot or "M-112").strip().upper()
            deviation.status = "AUTHORIZED_CLEARED"
            deviation.approved_replacement_lot = replacement_lot
            deviation.qa_reviewer = body.qa_manager_name
            deviation.qa_badge_id = badge
            deviation.resolved_at = ist_hms_now()

            if batch is not None:
                batch.status = "IN_PROGRESS"
                batch.updated_at = now

            held_step = next((e for e in entries if e.status == "QA_HOLD"), None)
            if held_step is not None:
                held_step.status = "ACTIVE"
                held_step.qa_witness_id = badge
                if held_step.step_no == 3:
                    held_step.lot_id = replacement_lot
                    held_step.note = f"QA Cleared ({badge}) · Approved Lot {replacement_lot}"
                else:
                    held_step.note = f"QA Cleared ({badge}) · Pressure Restored"
                held_step.updated_at = now
            step3 = next((e for e in entries if e.step_no == 3), None)
            if step3 is not None and (held_step is None or held_step.step_no != 3):
                step3.lot_id = replacement_lot
                step3.qa_witness_id = badge
                step3.note = f"QA Pre-Approved Replacement Lot {replacement_lot}"
                step3.updated_at = now
        else:
            replacement_lot = None
            deviation.status = "HARD_STOP_MAINTAINED"
            deviation.qa_reviewer = body.qa_manager_name
            deviation.qa_badge_id = badge
            deviation.resolved_at = ist_hms_now()
            if batch is not None:
                batch.status = "QA_HOLD"
                batch.updated_at = now

        snapshot_sha256 = compute_snapshot_sha256(entries)
        created_dt = _parse_utc_iso(deviation.created_at)
        now_dt = _parse_utc_iso(now) or datetime.now(timezone.utc)
        signoff_duration_s = (
            round(max(0.01, (now_dt - created_dt).total_seconds()), 2)
            if created_dt is not None
            else 0.05
        )
        signing_payload = build_dual_witness_payload(
            batch_id=batch_id,
            deviation_id=deviation_id,
            operator_id=operator_id,
            qa_manager_id=badge,
            approved_replacement_lot=replacement_lot,
            decision=body.decision,
            timestamp_utc=now,
            snapshot_sha256=snapshot_sha256,
        )
        sig_meta = sign_dual_witness_payload(signing_payload)
        deviation.operator_id = operator_id
        deviation.signature_hex = sig_meta["signature_hex"]
        deviation.public_key_fingerprint = sig_meta["public_key_fingerprint"]
        deviation.signed_at_utc = now
        deviation.signoff_duration_s = signoff_duration_s
        deviation.signing_payload_json = json.dumps(
            signing_payload, sort_keys=True, separators=(",", ":")
        )

        session.add(
            AuditEvent(
                batch_id=batch_id,
                event_type=f"QA_{body.decision}",
                actor=badge,
                tool_name="authorize_deviation_ed25519",
                verdict=deviation.status,
                duration_ms=int(signoff_duration_s * 1000),
                payload_json=json.dumps(
                    {
                        "deviation_id": deviation_id,
                        "decision": body.decision,
                        "operator_id": operator_id,
                        "approved_replacement_lot": replacement_lot,
                        "restore_pressure_pa": body.restore_pressure_pa,
                        "public_key_fingerprint": sig_meta["public_key_fingerprint"],
                        "signature_hex": sig_meta["signature_hex"],
                    }
                ),
                created_at=now,
            )
        )
        await session.commit()
        await session.refresh(deviation)

    await record_benchmark(
        "dual_witness_signoff_s",
        float(signoff_duration_s),
        "s",
        batch_id=batch_id,
        meta={"deviation_id": deviation_id, "decision": body.decision},
    )

    if body.decision == "AUTHORIZE_LOT_SWAP" and body.restore_pressure_pa is not None:
        await scada_adapter.set_suite_pressure_override(
            suite_id=suite_id,
            diff_pressure_pa=body.restore_pressure_pa,
            batch_id=batch_id,
            broadcast=True,
        )

    dev_payload = _serialize_deviation(deviation)
    snapshot = await serialize_batch_snapshot(batch_id)
    assert snapshot is not None

    await session_hub.broadcast(
        batch_id,
        {"type": "deviation_alert", "deviation": dev_payload, "snapshot": snapshot},
    )
    await session_hub.broadcast(
        batch_id,
        {"type": "ebmr_update", "snapshot": snapshot},
    )

    if body.decision == "AUTHORIZE_LOT_SWAP":
        pressure_note = (
            f" Cleanroom pressure restored to {body.restore_pressure_pa:.1f} Pa."
            if body.restore_pressure_pa is not None
            else ""
        )
        await session_hub.inject_system_notice(
            batch_id,
            (
                f"QA Manager {body.qa_manager_name} ({badge}) signed 21 CFR Part 11 clearance for {deviation_id} and "
                f"authorized swap to approved replacement Lot {replacement_lot} for Batch {batch_id}.{pressure_note} "
                f"Immediately announce this QA clearance to the operator in concise Hinglish and ask them to confirm Lot {replacement_lot}."
            ),
        )
    else:
        await session_hub.inject_system_notice(
            batch_id,
            (
                f"QA Manager {body.qa_manager_name} ({badge}) maintained HARD STOP on {deviation_id} for Batch {batch_id}. "
                "Inform the operator in concise Hinglish that dispensing remains locked."
            ),
        )

    return {"deviation": dev_payload, "snapshot": snapshot}


@router.post("/{deviation_id}/verify-signature")
async def verify_deviation_signature(deviation_id: str) -> dict:
    async with db_session() as session:
        deviation = await session.scalar(
            select(QaDeviation).where(QaDeviation.id == deviation_id)
        )
        if deviation is None:
            raise HTTPException(
                status_code=404, detail=f"Deviation {deviation_id} not found"
            )

    sig_valid = False
    payload = None
    if deviation.signature_hex and deviation.signing_payload_json:
        try:
            payload = json.loads(deviation.signing_payload_json)
            sig_valid = verify_dual_witness_signature(payload, deviation.signature_hex)
        except Exception:
            sig_valid = False

    return {
        "deviation_id": deviation.id,
        "signature_valid": sig_valid,
        "algorithm": "Ed25519",
        "witnesses": [deviation.operator_id or "OP-108", deviation.qa_badge_id],
        "public_key_fingerprint": deviation.public_key_fingerprint
        or get_qa_public_key_fingerprint(),
        "signed_at_utc": deviation.signed_at_utc,
        "signoff_duration_s": deviation.signoff_duration_s,
    }
