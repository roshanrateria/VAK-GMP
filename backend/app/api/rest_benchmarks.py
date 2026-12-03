"""REST endpoint exposing live SQLite latency and 21 CFR Part 11 benchmark metrics."""

from fastapi import APIRouter

from app.api.rest_batches import compute_full_chain_report
from app.services.benchmarks import get_benchmarks_summary

router = APIRouter(prefix="/api/benchmarks", tags=["benchmarks"])


@router.get("")
async def get_benchmarks(batch_id: str | None = None) -> dict:
    summary = await get_benchmarks_summary(batch_id=batch_id)
    chain_verification = await compute_full_chain_report(batch_id or "B-409")
    return {
        **summary,
        "chain_verification": chain_verification,
    }
