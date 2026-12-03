"""Live SQLite benchmark telemetry service for 21 CFR Part 11 & ADK Live latency."""

import json
import math
from typing import Any

from sqlalchemy import select

from app.db.database import db_session
from app.db.models import BenchmarkMetric, utc_now_iso

CANONICAL_METRICS: tuple[str, ...] = (
    "audio_ttfa_ms",
    "policy_intercept_ms",
    "erp_scada_tool_ms",
    "dual_witness_signoff_s",
    "alcoa_commit_delta_ms",
)

DEFAULT_UNITS: dict[str, str] = {
    "audio_ttfa_ms": "ms",
    "policy_intercept_ms": "ms",
    "erp_scada_tool_ms": "ms",
    "dual_witness_signoff_s": "s",
    "alcoa_commit_delta_ms": "ms",
}


def _percentile(sorted_vals: list[float], pct: float) -> float:
    """Compute percentile with linear interpolation over pre-sorted numeric list."""
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return float(sorted_vals[0])
    rank = (len(sorted_vals) - 1) * (pct / 100.0)
    lo = int(math.floor(rank))
    hi = int(math.ceil(rank))
    if lo == hi:
        return float(sorted_vals[lo])
    frac = rank - lo
    return float(sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac)


async def record_benchmark(
    metric_name: str,
    value: float,
    unit: str,
    batch_id: str = "B-409",
    session_id: str | None = None,
    meta: dict[str, Any] | None = None,
) -> None:
    """Persist a live latency/compliance benchmark measurement safely."""
    try:
        async with db_session() as session:
            session.add(
                BenchmarkMetric(
                    batch_id=batch_id,
                    session_id=session_id,
                    metric_name=metric_name,
                    value=round(float(value), 3),
                    unit=unit,
                    meta_json=json.dumps(meta or {}),
                    created_at=utc_now_iso(),
                )
            )
            await session.commit()
    except Exception:
        # Never block critical GMP/ADK operations if metrics persistence fails
        pass


async def get_benchmarks_summary(
    batch_id: str | None = None,
    limit: int = 30,
) -> dict[str, Any]:
    """Return p50/p95/min/max/last stats for all canonical metrics plus recent rows."""
    async with db_session() as session:
        stmt = select(BenchmarkMetric).order_by(BenchmarkMetric.id.desc())
        if batch_id:
            stmt = stmt.where(BenchmarkMetric.batch_id == batch_id)
        rows = list(await session.scalars(stmt))

    grouped: dict[str, list[BenchmarkMetric]] = {m: [] for m in CANONICAL_METRICS}
    for row in rows:
        grouped.setdefault(row.metric_name, []).append(row)

    metrics_summary: dict[str, dict[str, Any]] = {}
    for name in CANONICAL_METRICS:
        bucket = grouped.get(name, [])
        if not bucket:
            metrics_summary[name] = {
                "samples": 0,
                "p50": None,
                "p95": None,
                "min": None,
                "max": None,
                "last": None,
                "unit": DEFAULT_UNITS.get(name, "ms"),
            }
            continue

        sorted_vals = sorted(float(r.value) for r in bucket)
        metrics_summary[name] = {
            "samples": len(bucket),
            "p50": round(_percentile(sorted_vals, 50.0), 2),
            "p95": round(_percentile(sorted_vals, 95.0), 2),
            "min": round(sorted_vals[0], 2),
            "max": round(sorted_vals[-1], 2),
            "last": round(float(bucket[0].value), 2),
            "unit": bucket[0].unit,
        }

    recent_runs = [
        {
            "id": r.id,
            "batch_id": r.batch_id,
            "session_id": r.session_id,
            "metric_name": r.metric_name,
            "value": round(float(r.value), 3),
            "unit": r.unit,
            "meta": json.loads(r.meta_json) if r.meta_json else {},
            "created_at": r.created_at,
        }
        for r in rows[:limit]
    ]

    return {
        "batch_id": batch_id or "ALL",
        "total_samples": len(rows),
        "metrics": metrics_summary,
        "recent_runs": recent_runs,
    }
