"""REST endpoints for Batch B-409 ALCOA+ eBMR state, reset, and staged read-back undo."""

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.agent.tools import serialize_batch_snapshot
from app.db.database import db_session
from app.db.models import Batch, EbmrEntry, utc_now_iso
from app.db.seed import reset_demo_batch
from app.services.session_hub import session_hub

router = APIRouter(prefix="/api/batches", tags=["batches"])


@router.get("/{batch_id}")
async def get_batch(batch_id: str) -> dict:
    snapshot = await serialize_batch_snapshot(batch_id)
    if snapshot is None:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
    return snapshot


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
