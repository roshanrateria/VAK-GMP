"""Decoupled SAP/LIMS OData-aligned inventory adapter backed by SQLite InventoryLot."""

from datetime import date
from typing import Any

from sqlalchemy import select

from app.db.database import db_session
from app.db.models import InventoryLot


def _serialize_lot(lot: InventoryLot) -> dict[str, Any]:
    today_iso = date.today().isoformat()
    is_expired = bool(lot.expiry_date and lot.expiry_date < today_iso)
    effective_status = lot.status
    block_reason = lot.block_reason
    if is_expired and effective_status == "RELEASED":
        effective_status = "EXPIRED"
        block_reason = f"Lot expired on {lot.expiry_date}"

    return {
        "found": True,
        "odata_entity": f"MaterialLots('{lot.lot_id}')",
        "sap_plant": lot.sap_plant,
        "lot_id": lot.lot_id,
        "material": lot.material_name,
        "material_code": lot.material_code,
        "status": effective_status,
        "is_expired": is_expired,
        "expiry_date": lot.expiry_date,
        "qc_cert_ref": lot.qc_cert_ref,
        "block_reason": block_reason,
    }


async def get_lot(lot_id: str) -> dict[str, Any]:
    """Query ERP/LIMS inventory status, COA ref, and expiry date for a material lot."""
    normalized = (lot_id or "").strip().upper()
    async with db_session() as session:
        lot = await session.scalar(
            select(InventoryLot).where(InventoryLot.lot_id == normalized)
        )
    if lot is None:
        return {
            "found": False,
            "odata_entity": f"MaterialLots('{normalized}')",
            "lot_id": normalized,
            "material": None,
            "material_code": None,
            "status": "NOT_FOUND",
            "is_expired": False,
            "expiry_date": None,
            "qc_cert_ref": None,
            "block_reason": "Lot ID not present in SAP/LIMS Suite 04 staging manifest.",
        }
    return _serialize_lot(lot)


async def list_lots() -> list[dict[str, Any]]:
    """Return all SAP/LIMS inventory lots ordered by lot_id."""
    async with db_session() as session:
        result = await session.scalars(
            select(InventoryLot).order_by(InventoryLot.lot_id.asc())
        )
        rows = list(result)
    return [_serialize_lot(lot) for lot in rows]
