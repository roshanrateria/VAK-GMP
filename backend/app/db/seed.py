"""Idempotent database seeding and deterministic batch reset helper."""

from sqlalchemy import delete, select

from app.db.database import db_session, init_db
from app.db.models import (
    AuditEvent,
    Batch,
    CleanroomTelemetry,
    EbmrEntry,
    InventoryLot,
    QaDeviation,
    utc_now_iso,
)
from app.services.alcoa_crypto import (
    GENESIS_HASH,
    build_entry_hash_payload,
    compute_entry_hash,
)


async def _upsert_seed_catalog() -> None:
    """Ensure ERP lots and Suite 04 SCADA baseline exist (resetting to nominal values)."""
    now = utc_now_iso()
    lots = [
        InventoryLot(
            lot_id="P-882",
            material_name="Paracetamol IP Micronized",
            material_code="MAT-API-001",
            status="RELEASED",
            expiry_date="2028-04-30",
            qc_cert_ref="QC-2026-1142",
            block_reason=None,
            sap_plant="IN-UNIT-04",
            updated_at=now,
        ),
        InventoryLot(
            lot_id="M-104",
            material_name="Magnesium Stearate NF",
            material_code="MAT-EXC-104",
            status="QUARANTINED",
            expiry_date="2026-10-12",
            qc_cert_ref="QC-HOLD-2026-104",
            block_reason="Expired / Pending QA Disposition",
            sap_plant="IN-UNIT-04",
            updated_at=now,
        ),
        InventoryLot(
            lot_id="M-112",
            material_name="Magnesium Stearate NF",
            material_code="MAT-EXC-112",
            status="RELEASED",
            expiry_date="2028-09-15",
            qc_cert_ref="QC-2026-1409",
            block_reason=None,
            sap_plant="IN-UNIT-04",
            updated_at=now,
        ),
    ]

    async with db_session() as session:
        for lot in lots:
            await session.merge(lot)

        telemetry = CleanroomTelemetry(
            suite_id="SUITE-04",
            opc_node="ns=2;s=Suite04.DiffPressurePa",
            diff_pressure_pa=16.8,
            min_limit_pa=15.0,
            temp_c=20.4,
            rh_pct=44.0,
            status="IN_SPEC",
            updated_at=now,
        )
        await session.merge(telemetry)
        await session.commit()


async def reset_demo_batch(batch_id: str = "B-409") -> None:
    """Reset Batch B-409, eBMR steps 01-04, deviations, lots, and Suite 04 SCADA telemetry."""
    await init_db()
    await _upsert_seed_catalog()

    now = utc_now_iso()
    step1_sealed_at = "2026-12-02T14:02:11Z"

    async with db_session() as session:
        await session.execute(delete(AuditEvent).where(AuditEvent.batch_id == batch_id))
        await session.execute(delete(QaDeviation).where(QaDeviation.batch_id == batch_id))
        await session.execute(delete(EbmrEntry).where(EbmrEntry.batch_id == batch_id))
        await session.execute(delete(Batch).where(Batch.id == batch_id))

        batch = Batch(
            id=batch_id,
            product_name="Paracetamol IP 500mg",
            suite_id="SUITE-04",
            grade="Grade B",
            status="IN_PROGRESS",
            created_at=now,
            updated_at=now,
        )
        session.add(batch)

        step1 = EbmrEntry(
            id=f"{batch_id}-step-01",
            batch_id=batch_id,
            step_no=1,
            title="Line Clearance & Environmental Baseline",
            material_spec="Suite 04 Grade B · HVAC Differential Cascade >= 15.0 Pa",
            lot_id="SUITE-04",
            target_qty="15.0–20.0 Pa",
            actual_qty="16.8 Pa · 20.4°C",
            net_weight_kg=16.8,
            status="VERIFIED",
            spoken_summary="Suite 04 pressure 16.8 Pa, temperature 20.4 C within specification.",
            operator_id="OP-108",
            prev_hash=GENESIS_HASH,
            delta_sec="Δ 0.3s",
            sealed_at=step1_sealed_at,
            updated_at=now,
        )
        step1.sha256_hash = compute_entry_hash(
            GENESIS_HASH, build_entry_hash_payload(step1)
        )

        step2 = EbmrEntry(
            id=f"{batch_id}-step-02",
            batch_id=batch_id,
            step_no=2,
            title="API Dispensing: Paracetamol IP",
            material_spec="Paracetamol IP Micronized · SOP-DISP-108 Rev.6",
            lot_id=None,
            target_qty="12.40 ±0.05 kg",
            actual_qty=None,
            net_weight_kg=None,
            status="ACTIVE",
            note="Pending scale capture",
            updated_at=now,
        )

        step3 = EbmrEntry(
            id=f"{batch_id}-step-03",
            batch_id=batch_id,
            step_no=3,
            title="Excipient Addition: Magnesium Stearate",
            material_spec="Magnesium Stearate NF · Lubricant Stage",
            lot_id=None,
            target_qty="0.45 ±0.01 kg",
            actual_qty=None,
            net_weight_kg=None,
            status="QUEUED",
            updated_at=now,
        )

        step4 = EbmrEntry(
            id=f"{batch_id}-step-04",
            batch_id=batch_id,
            step_no=4,
            title="Granulation & Yield Sign-Off",
            material_spec="RMG-02 Final Blend & In-Process Yield Reconciliation",
            lot_id=None,
            target_qty="12.85 kg ±1.0%",
            actual_qty=None,
            net_weight_kg=None,
            status="QUEUED",
            updated_at=now,
        )

        session.add_all([step1, step2, step3, step4])
        session.add(
            AuditEvent(
                batch_id=batch_id,
                event_type="BATCH_SEEDED",
                actor="SYSTEM",
                verdict="OK",
                duration_ms=0,
                payload_json='{"suite_id":"SUITE-04","step1_sealed":true}',
                created_at=now,
            )
        )
        await session.commit()


async def seed_if_empty(batch_id: str = "B-409") -> None:
    """Idempotently initialize schema and seed B-409 only when absent."""
    await init_db()
    async with db_session() as session:
        existing = await session.scalar(select(Batch.id).where(Batch.id == batch_id))
    if existing is None:
        await reset_demo_batch(batch_id)
