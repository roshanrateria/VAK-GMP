"""Decoupled OPC-UA-aligned BMS/SCADA telemetry adapter backed by SQLite CleanroomTelemetry."""

import json
from typing import Any

from sqlalchemy import select

from app.db.database import db_session
from app.db.models import AuditEvent, CleanroomTelemetry, utc_now_iso
from app.services.session_hub import session_hub


def _serialize_telemetry(row: CleanroomTelemetry) -> dict[str, Any]:
    in_spec = float(row.diff_pressure_pa) >= float(row.min_limit_pa)
    return {
        "suite_id": row.suite_id,
        "opc_node": row.opc_node,
        "diff_pressure_pa": round(float(row.diff_pressure_pa), 2),
        "min_limit_pa": round(float(row.min_limit_pa), 2),
        "temp_c": round(float(row.temp_c), 2),
        "rh_pct": round(float(row.rh_pct), 1),
        "in_spec": in_spec,
        "status": "IN_SPEC" if in_spec else "OOS_ALARM",
        "updated_at": row.updated_at,
    }


async def get_suite_telemetry(suite_id: str = "SUITE-04") -> dict[str, Any]:
    """Read current OPC-UA cleanroom telemetry from SQLite."""
    normalized = (suite_id or "SUITE-04").strip().upper()
    async with db_session() as session:
        row = await session.scalar(
            select(CleanroomTelemetry).where(CleanroomTelemetry.suite_id == normalized)
        )
        if row is None:
            row = CleanroomTelemetry(
                suite_id=normalized,
                opc_node=f"ns=2;s={normalized}.DiffPressurePa",
                diff_pressure_pa=16.8,
                min_limit_pa=15.0,
                temp_c=20.4,
                rh_pct=44.0,
                status="IN_SPEC",
                updated_at=utc_now_iso(),
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
    return _serialize_telemetry(row)


async def set_suite_pressure_override(
    *,
    suite_id: str = "SUITE-04",
    diff_pressure_pa: float,
    batch_id: str = "B-409",
    broadcast: bool = True,
) -> dict[str, Any]:
    """Override cleanroom differential pressure in DB and broadcast telemetry_update."""
    normalized = (suite_id or "SUITE-04").strip().upper()
    now = utc_now_iso()
    async with db_session() as session:
        row = await session.scalar(
            select(CleanroomTelemetry).where(CleanroomTelemetry.suite_id == normalized)
        )
        if row is None:
            row = CleanroomTelemetry(
                suite_id=normalized,
                opc_node=f"ns=2;s={normalized}.DiffPressurePa",
                diff_pressure_pa=float(diff_pressure_pa),
                min_limit_pa=15.0,
                temp_c=20.4,
                rh_pct=44.0,
                status="IN_SPEC" if float(diff_pressure_pa) >= 15.0 else "OOS_ALARM",
                updated_at=now,
            )
            session.add(row)
        else:
            row.diff_pressure_pa = float(diff_pressure_pa)
            row.status = (
                "IN_SPEC"
                if float(diff_pressure_pa) >= float(row.min_limit_pa)
                else "OOS_ALARM"
            )
            row.updated_at = now

        session.add(
            AuditEvent(
                batch_id=batch_id,
                event_type="SCADA_PRESSURE_OVERRIDE",
                actor="SCADA_BMS",
                verdict="IN_SPEC" if float(diff_pressure_pa) >= 15.0 else "OOS_ALARM",
                duration_ms=0,
                payload_json=json.dumps(
                    {"suite_id": normalized, "diff_pressure_pa": float(diff_pressure_pa)}
                ),
                created_at=now,
            )
        )
        await session.commit()
        await session.refresh(row)

    payload = _serialize_telemetry(row)
    if broadcast:
        await session_hub.broadcast(
            batch_id,
            {
                "type": "telemetry_update",
                "telemetry": payload,
            },
        )
    return payload
