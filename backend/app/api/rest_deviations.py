"""REST endpoints for OOS QA deviations and QA Manager authorization decisions."""

import json
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from app.agent.tools import _serialize_deviation, serialize_batch_snapshot
from app.connectors import scada_adapter
from app.db.database import db_session
from app.db.models import AuditEvent, Batch, EbmrEntry, QaDeviation, ist_hms_now, utc_now_iso
from app.services.session_hub import session_hub

router = APIRouter(prefix="/api/deviations", tags=["deviations"])


class AuthorizeDeviationRequest(BaseModel):
    decision: Literal["AUTHORIZE_LOT_SWAP", "MAINTAIN_HARD_STOP"]
    approved_replacement_lot: str | None = "M-112"
    qa_manager_id: str = "QA-402"
    qa_manager_name: str = "Dr. S. Kulkarni"
    restore_pressure_pa: float | None = None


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
    now = utc_now_iso()
    badge = (
        body.qa_manager_id
        if body.qa_manager_id.startswith("#")
        else f"#{body.qa_manager_id}"
    )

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

            entries = list(
                await session.scalars(
                    select(EbmrEntry)
                    .where(EbmrEntry.batch_id == batch_id)
                    .order_by(EbmrEntry.step_no.asc())
                )
            )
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

        session.add(
            AuditEvent(
                batch_id=batch_id,
                event_type=f"QA_{body.decision}",
                actor=badge,
                verdict=deviation.status,
                duration_ms=0,
                payload_json=json.dumps(
                    {
                        "deviation_id": deviation_id,
                        "decision": body.decision,
                        "approved_replacement_lot": replacement_lot,
                        "restore_pressure_pa": body.restore_pressure_pa,
                    }
                ),
                created_at=now,
            )
        )
        await session.commit()
        await session.refresh(deviation)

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
                f"QA Manager {body.qa_manager_name} ({badge}) cleared {deviation_id} and "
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
