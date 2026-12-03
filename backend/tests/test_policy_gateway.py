"""Deterministic Day 2 tests for ADK Policy Gateway, ALCOA+ SHA-256 chain, and QA clearance."""

from pathlib import Path
import sys
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, update

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agent.policy_gateway import (  # noqa: E402
    policy_after_tool_callback,
    policy_before_tool_callback,
)
from app.agent.tools import (  # noqa: E402
    commit_ebmr_entry,
    serialize_batch_snapshot,
    stage_ebmr_entry,
)
from app.connectors import scada_adapter  # noqa: E402
from app.db.database import configure_database, db_session, dispose_database  # noqa: E402
from app.db.models import Batch, EbmrEntry, QaDeviation  # noqa: E402
from app.db.seed import reset_demo_batch  # noqa: E402
from app.main import app  # noqa: E402
from app.services.alcoa_crypto import verify_batch_chain  # noqa: E402


class _StubTool:
    def __init__(self, name: str) -> None:
        self.name = name


@pytest_asyncio.fixture(autouse=True)
async def isolated_db(tmp_path: Path):
    db_file = tmp_path / "test_vak_gmp.db"
    configure_database(f"sqlite+aiosqlite:///{db_file.as_posix()}")
    await reset_demo_batch("B-409")
    yield
    await dispose_database()


@pytest.mark.asyncio
async def test_quarantined_lot_m104_hard_blocked():
    ctx = SimpleNamespace(function_call_id="fc-m104-1")
    args = {
        "batch_id": "B-409",
        "step_no": 3,
        "material_lot": "M-104",
        "net_weight_kg": 0.45,
        "spoken_summary": "Batch B-409 mein Magnesium Stearate lot M-104 daal do.",
    }
    block_res = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"), args=args, tool_context=ctx
    )
    assert block_res is not None
    assert block_res["status"] == "POLICY_BLOCKED"
    assert block_res["code"] == "QUARANTINED_LOT_BLOCKED"
    assert str(block_res["deviation_id"]).startswith("DEV-2026-")

    await policy_after_tool_callback(
        tool=_StubTool("stage_ebmr_entry"),
        args=args,
        tool_context=ctx,
        tool_response=block_res,
    )

    async with db_session() as session:
        batch = await session.scalar(select(Batch).where(Batch.id == "B-409"))
        devs = list(await session.scalars(select(QaDeviation).where(QaDeviation.batch_id == "B-409")))
        assert batch is not None and batch.status == "QA_HOLD"
        assert len(devs) == 1
        assert devs[0].id == block_res["deviation_id"]
        assert devs[0].status == "OPEN_HOLD"


@pytest.mark.asyncio
async def test_low_pressure_12pa_hard_blocked():
    await scada_adapter.set_suite_pressure_override(
        suite_id="SUITE-04", diff_pressure_pa=12.0, batch_id="B-409", broadcast=False
    )

    ctx = SimpleNamespace(function_call_id="fc-12pa-1")
    args = {
        "batch_id": "B-409",
        "step_no": 2,
        "material_lot": "P-882",
        "net_weight_kg": 12.40,
        "spoken_summary": "Lot P-882, 12.40 kg confirm karein.",
    }
    block_res = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"), args=args, tool_context=ctx
    )
    assert block_res is not None
    assert block_res["status"] == "POLICY_BLOCKED"
    assert block_res["code"] == "OOS_PRESSURE_VIOLATION"
    assert "SOP-CLN-204 Rev.4" in block_res["cited_sop"]

    async with db_session() as session:
        batch = await session.scalar(select(Batch).where(Batch.id == "B-409"))
        devs = list(await session.scalars(select(QaDeviation).where(QaDeviation.batch_id == "B-409")))
        assert batch is not None and batch.status == "QA_HOLD"
        assert len(devs) == 1
        assert devs[0].reason_code == "OOS_PRESSURE_VIOLATION"


@pytest.mark.asyncio
async def test_unconfirmed_readback_hard_blocked():
    stage_args = {
        "batch_id": "B-409",
        "step_no": 2,
        "material_lot": "P-882",
        "net_weight_kg": 12.40,
        "spoken_summary": "Lot P-882, 12.40 kg confirm karein.",
    }
    pre = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"),
        args=stage_args,
        tool_context=SimpleNamespace(function_call_id="fc-stage-2"),
    )
    assert pre is None
    await stage_ebmr_entry(**stage_args)

    commit_args = {
        "staged_entry_id": "B-409-step-02",
        "operator_confirmed_readback": False,
        "operator_id": "OP-108",
    }
    block_res = await policy_before_tool_callback(
        tool=_StubTool("commit_ebmr_entry"),
        args=commit_args,
        tool_context=SimpleNamespace(function_call_id="fc-commit-unconf"),
    )
    assert block_res is not None
    assert block_res["status"] == "POLICY_BLOCKED"
    assert block_res["code"] == "READBACK_REQUIRED"

    async with db_session() as session:
        step2 = await session.scalar(select(EbmrEntry).where(EbmrEntry.id == "B-409-step-02"))
        devs = list(await session.scalars(select(QaDeviation).where(QaDeviation.batch_id == "B-409")))
        assert step2 is not None and step2.status == "AWAITING_READBACK"
        assert step2.sha256_hash is None
        assert len(devs) == 0


@pytest.mark.asyncio
async def test_qa_authorize_lifts_hold_and_commits_m112():
    # 1. Trigger M-104 quarantine block on Step 03
    block_res = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"),
        args={
            "batch_id": "B-409",
            "step_no": 3,
            "material_lot": "M-104",
            "net_weight_kg": 0.45,
            "spoken_summary": "Try lot M-104",
        },
        tool_context=SimpleNamespace(function_call_id="fc-m104-auth"),
    )
    assert block_res is not None and block_res["status"] == "POLICY_BLOCKED"
    dev_id = block_res["deviation_id"]

    # 2. Authorize swap to M-112 via REST endpoint
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.post(
            f"/api/deviations/{dev_id}/authorize",
            json={
                "decision": "AUTHORIZE_LOT_SWAP",
                "approved_replacement_lot": "M-112",
                "qa_manager_id": "QA-402",
                "qa_manager_name": "Dr. S. Kulkarni",
                "operator_id": "OP-108",
                "qa_pin": "4029",
            },
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["deviation"]["status"] == "AUTHORIZED_CLEARED"
    assert body["snapshot"]["batch"]["status"] == "IN_PROGRESS"

    # 3. Stage & commit M-112 with confirmed read-back
    stage_args = {
        "batch_id": "B-409",
        "step_no": 3,
        "material_lot": "M-112",
        "net_weight_kg": 0.45,
        "spoken_summary": "Lot M-112 Magnesium Stearate, 0.45 kg confirm karein.",
    }
    assert (
        await policy_before_tool_callback(
            tool=_StubTool("stage_ebmr_entry"),
            args=stage_args,
            tool_context=SimpleNamespace(function_call_id="fc-m112-stage"),
        )
        is None
    )
    staged = await stage_ebmr_entry(**stage_args)
    assert staged["status"] == "AWAITING_READBACK"

    commit_args = {
        "staged_entry_id": "B-409-step-03",
        "operator_confirmed_readback": True,
        "operator_id": "OP-108",
    }
    assert (
        await policy_before_tool_callback(
            tool=_StubTool("commit_ebmr_entry"),
            args=commit_args,
            tool_context=SimpleNamespace(function_call_id="fc-m112-commit"),
        )
        is None
    )
    committed = await commit_ebmr_entry(**commit_args)
    assert committed["status"] == "VERIFIED"
    assert committed["chain_valid"] is True

    snap = await serialize_batch_snapshot("B-409")
    assert snap is not None
    assert snap["chain_valid"] is True
    assert snap["verified_steps"] == 2


@pytest.mark.asyncio
async def test_alcoa_hash_chain_detects_tampering():
    await stage_ebmr_entry(
        batch_id="B-409",
        step_no=2,
        material_lot="P-882",
        net_weight_kg=12.40,
        spoken_summary="Lot P-882, 12.40 kg confirm karein.",
    )
    committed = await commit_ebmr_entry(
        staged_entry_id="B-409-step-02",
        operator_confirmed_readback=True,
        operator_id="OP-108",
    )
    assert committed["chain_valid"] is True

    # Tamper directly in SQLite without re-hashing
    async with db_session() as session:
        await session.execute(
            update(EbmrEntry)
            .where(EbmrEntry.id == "B-409-step-02")
            .values(net_weight_kg=12.95)
        )
        await session.commit()

        entries = list(
            await session.scalars(
                select(EbmrEntry)
                .where(EbmrEntry.batch_id == "B-409")
                .order_by(EbmrEntry.step_no.asc())
            )
        )

    check = verify_batch_chain(entries)
    assert check["chain_valid"] is False
    assert check["broken_at_step"] == 2
