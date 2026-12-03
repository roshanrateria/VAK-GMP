"""SQLAlchemy 2.0 ORM models for VAK-GMP ALCOA+ eBMR, ERP, SCADA, and QA."""

from datetime import datetime, timezone

from sqlalchemy import Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ist_hms_now() -> str:
    return datetime.now().strftime("%H:%M:%S")


class Batch(Base):
    __tablename__ = "batches"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    product_name: Mapped[str] = mapped_column(String(128))
    suite_id: Mapped[str] = mapped_column(String(32), default="SUITE-04")
    grade: Mapped[str] = mapped_column(String(32), default="Grade B")
    status: Mapped[str] = mapped_column(String(32), default="IN_PROGRESS")
    created_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)
    updated_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)


class EbmrEntry(Base):
    __tablename__ = "ebmr_entries"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    batch_id: Mapped[str] = mapped_column(String(32), ForeignKey("batches.id"), index=True)
    step_no: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(160))
    material_spec: Mapped[str] = mapped_column(String(200))
    lot_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    target_qty: Mapped[str | None] = mapped_column(String(64), nullable=True)
    actual_qty: Mapped[str | None] = mapped_column(String(64), nullable=True)
    net_weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="QUEUED")
    spoken_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    staged_readback_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    operator_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    qa_witness_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    note: Mapped[str | None] = mapped_column(String(256), nullable=True)
    prev_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    sha256_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    delta_sec: Mapped[str | None] = mapped_column(String(32), nullable=True)
    sealed_at: Mapped[str | None] = mapped_column(String(64), nullable=True)
    updated_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)


class InventoryLot(Base):
    __tablename__ = "inventory_lots"

    lot_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    material_name: Mapped[str] = mapped_column(String(128))
    material_code: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(32))
    expiry_date: Mapped[str] = mapped_column(String(32))
    qc_cert_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    block_reason: Mapped[str | None] = mapped_column(String(256), nullable=True)
    sap_plant: Mapped[str] = mapped_column(String(32), default="IN-UNIT-04")
    updated_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)


class CleanroomTelemetry(Base):
    __tablename__ = "cleanroom_telemetry"

    suite_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    opc_node: Mapped[str] = mapped_column(String(128))
    diff_pressure_pa: Mapped[float] = mapped_column(Float)
    min_limit_pa: Mapped[float] = mapped_column(Float, default=15.0)
    temp_c: Mapped[float] = mapped_column(Float, default=20.4)
    rh_pct: Mapped[float] = mapped_column(Float, default=44.0)
    status: Mapped[str] = mapped_column(String(32), default="IN_SPEC")
    updated_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)


class QaDeviation(Base):
    __tablename__ = "qa_deviations"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    code: Mapped[str] = mapped_column(String(32))
    batch_id: Mapped[str] = mapped_column(String(32), ForeignKey("batches.id"), index=True)
    reason_code: Mapped[str] = mapped_column(String(64))
    title: Mapped[str] = mapped_column(String(160))
    severity: Mapped[str] = mapped_column(String(16), default="CRITICAL")
    status: Mapped[str] = mapped_column(String(32), default="OPEN_HOLD")
    cited_regulation: Mapped[str] = mapped_column(String(160))
    cited_sop: Mapped[str] = mapped_column(String(128))
    hinglish_source: Mapped[str] = mapped_column(Text)
    english_report: Mapped[str] = mapped_column(Text)
    recommended_lot: Mapped[str | None] = mapped_column(String(32), nullable=True)
    approved_replacement_lot: Mapped[str | None] = mapped_column(String(32), nullable=True)
    qa_reviewer: Mapped[str] = mapped_column(String(64), default="Dr. S. Kulkarni")
    qa_badge_id: Mapped[str] = mapped_column(String(32), default="#QA-402")
    operator_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    signature_hex: Mapped[str | None] = mapped_column(String(256), nullable=True)
    public_key_fingerprint: Mapped[str | None] = mapped_column(String(64), nullable=True)
    signed_at_utc: Mapped[str | None] = mapped_column(String(64), nullable=True)
    signoff_duration_s: Mapped[float | None] = mapped_column(Float, nullable=True)
    signing_payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    audio_timestamp: Mapped[str] = mapped_column(String(32), default=ist_hms_now)
    created_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)
    resolved_at: Mapped[str | None] = mapped_column(String(64), nullable=True)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    batch_id: Mapped[str] = mapped_column(String(32), index=True)
    event_type: Mapped[str] = mapped_column(String(64))
    actor: Mapped[str] = mapped_column(String(64))
    tool_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    verdict: Mapped[str] = mapped_column(String(32), default="OK")
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)


class BenchmarkMetric(Base):
    __tablename__ = "benchmark_metrics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    batch_id: Mapped[str] = mapped_column(String(32), index=True, default="B-409")
    session_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    metric_name: Mapped[str] = mapped_column(String(64), index=True)
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(16))
    meta_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[str] = mapped_column(String(64), default=utc_now_iso)
