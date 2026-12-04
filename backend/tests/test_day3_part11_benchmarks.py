"""Deterministic Day 3 tests for Part 11 Ed25519 Dual-Witness, Tamper Check, SOP Index & Benchmarks."""

import asyncio
import os
from pathlib import Path
import sys
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agent.policy_gateway import (  # noqa: E402
    policy_after_tool_callback,
    policy_before_tool_callback,
)
from app.agent.tools import (  # noqa: E402
    commit_ebmr_entry,
    query_gmp_sop,
    serialize_batch_snapshot,
    stage_ebmr_entry,
)
from app.config import settings  # noqa: E402
from app.db.database import configure_database, db_session, dispose_database  # noqa: E402
from app.db.models import EbmrEntry  # noqa: E402
from app.db.seed import reset_demo_batch  # noqa: E402
from app.main import app  # noqa: E402
from app.services.vision_grounder import normalize_vision_detections  # noqa: E402
from app.ws_live import (  # noqa: E402
    extract_agent_transcript_from_part,
    sanitize_agent_transcript_text,
)


class _StubTool:
    def __init__(self, name: str) -> None:
        self.name = name


@pytest_asyncio.fixture(autouse=True)
async def isolated_db(tmp_path: Path):
    db_file = tmp_path / "test_day3_vak_gmp.db"
    configure_database(f"sqlite+aiosqlite:///{db_file.as_posix()}")
    await reset_demo_batch("B-409")
    yield
    await dispose_database()


@pytest.mark.asyncio
async def test_part11_pin_enforced_and_ed25519_dual_witness_verified():
    block_res = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"),
        args={
            "batch_id": "B-409",
            "step_no": 3,
            "material_lot": "M-104",
            "net_weight_kg": 0.45,
            "spoken_summary": "Lot M-104 commit attempt",
        },
        tool_context=SimpleNamespace(function_call_id="fc-day3-pin"),
    )
    assert block_res is not None
    dev_id = block_res["deviation_id"]

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        bad_resp = await client.post(
            f"/api/deviations/{dev_id}/authorize",
            json={
                "decision": "AUTHORIZE_LOT_SWAP",
                "approved_replacement_lot": "M-112",
                "qa_manager_id": "QA-402",
                "qa_manager_name": "Dr. S. Kulkarni",
                "operator_id": "OP-108",
                "qa_pin": "9999",
            },
        )
        assert bad_resp.status_code == 403

        ok_resp = await client.post(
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
        assert ok_resp.status_code == 200
        dev_payload = ok_resp.json()["deviation"]
        assert dev_payload["signature_algorithm"] == "Ed25519"
        assert dev_payload["signature_valid"] is True
        assert dev_payload["public_key_fingerprint"]
        assert dev_payload["operator_id"] == "OP-108"

        verify_resp = await client.post(f"/api/deviations/{dev_id}/verify-signature")
        assert verify_resp.status_code == 200
        verify_json = verify_resp.json()
        assert verify_json["signature_valid"] is True
        assert verify_json["algorithm"] == "Ed25519"
        assert verify_json["witnesses"] == ["OP-108", "#QA-402"]


@pytest.mark.asyncio
async def test_simulate_tamper_detects_step2_and_reset_restores_chain():
    await stage_ebmr_entry(
        batch_id="B-409",
        step_no=2,
        material_lot="P-882",
        net_weight_kg=12.40,
        spoken_summary="Lot P-882, 12.40 kg confirm karein.",
    )
    await commit_ebmr_entry(
        staged_entry_id="B-409-step-02",
        operator_confirmed_readback=True,
        operator_id="OP-108",
    )

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        tamper_resp = await client.post("/api/batches/B-409/simulate-tamper")
        assert tamper_resp.status_code == 200
        tamper_json = tamper_resp.json()
        assert tamper_json["chain_valid"] is False
        assert tamper_json["broken_at_step"] == 2
        assert "CHAIN_TAMPER_DETECTED" in tamper_json["status"]

        verify_resp = await client.get("/api/batches/B-409/verify-chain")
        assert verify_resp.status_code == 200
        assert verify_resp.json()["chain_valid"] is False

        reset_resp = await client.post("/api/batches/B-409/reset")
        assert reset_resp.status_code == 200
        assert reset_resp.json()["chain_valid"] is True

        export_resp = await client.get("/api/batches/B-409/audit-export")
        assert export_resp.status_code == 200
        export_json = export_resp.json()
        assert export_json["chain_verification"]["chain_valid"] is True
        assert export_json["export_version"] == "21CFR-PART11-ALCOA-V1"


@pytest.mark.asyncio
async def test_benchmarks_endpoint_returns_populated_stats():
    ctx = SimpleNamespace(function_call_id="fc-bench-sop")
    await policy_before_tool_callback(
        tool=_StubTool("query_gmp_sop"),
        args={"query": "Suite 04 differential pressure"},
        tool_context=ctx,
    )
    await policy_after_tool_callback(
        tool=_StubTool("query_gmp_sop"),
        args={"query": "Suite 04 differential pressure"},
        tool_context=ctx,
        tool_response={"sop_id": "SOP-CLN-204", "revision": "Rev.4", "status": "OK"},
    )

    block_res = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"),
        args={
            "batch_id": "B-409",
            "step_no": 3,
            "material_lot": "M-104",
            "net_weight_kg": 0.45,
            "spoken_summary": "Try lot M-104",
        },
        tool_context=SimpleNamespace(function_call_id="fc-bench-m104"),
    )
    assert block_res is not None
    dev_id = block_res["deviation_id"]

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        await client.post(
            f"/api/deviations/{dev_id}/authorize",
            json={
                "decision": "AUTHORIZE_LOT_SWAP",
                "approved_replacement_lot": "M-112",
                "qa_pin": "4029",
                "operator_id": "OP-108",
            },
        )
        await stage_ebmr_entry(
            batch_id="B-409",
            step_no=3,
            material_lot="M-112",
            net_weight_kg=0.45,
            spoken_summary="M-112 confirm",
        )
        await commit_ebmr_entry(
            staged_entry_id="B-409-step-03",
            operator_confirmed_readback=True,
            operator_id="OP-108",
        )

        bench_resp = await client.get("/api/benchmarks?batch_id=B-409")
        assert bench_resp.status_code == 200
        bench = bench_resp.json()
        assert bench["total_samples"] >= 4
        assert bench["metrics"]["policy_intercept_ms"]["samples"] >= 1
        assert bench["metrics"]["policy_intercept_ms"]["p50"] is not None
        assert bench["metrics"]["erp_scada_tool_ms"]["p95"] is not None
        assert bench["metrics"]["dual_witness_signoff_s"]["samples"] >= 1
        assert bench["metrics"]["alcoa_commit_delta_ms"]["samples"] >= 1


@pytest.mark.asyncio
async def test_sop_retriever_returns_active_rev4_and_rejects_rev3(monkeypatch):
    monkeypatch.setattr(settings, "vertex_datastore_id", "")
    res = await query_gmp_sop("Cleanroom Grade B differential pressure limit 12 Pascal")
    assert res["source"] == "local_sop_index"
    assert res["sop_id"] == "SOP-CLN-204"
    assert res["revision"] == "Rev.4"
    assert float(res["min_diff_pressure_pa"]) == 15.0
    assert "OBSOLETE_REJECTED" in res["superseded_rejected"]


@pytest.mark.asyncio
async def test_vertex_ai_search_live_when_configured():
    if not (settings.vertex_datastore_id.strip() and settings.google_cloud_project.strip()):
        pytest.skip("VERTEX_DATASTORE_ID not configured")

    res = await query_gmp_sop("Cleanroom Grade B differential pressure limit 12 Pascal")
    assert res["sop_id"] == "SOP-CLN-204"
    assert res["revision"] == "Rev.4"
    assert float(res["min_diff_pressure_pa"]) == 15.0
    assert "OBSOLETE_REJECTED" in res["superseded_rejected"]

    if res["source"] == "vertex_ai_search":
        assert res.get("document_uri", "").startswith("gs://")
        assert res["rule_summary"] != "Active GMP standard retrieved from Vertex AI Search."
    else:
        assert res["source"] == "local_sop_index"
        if os.environ.get("REQUIRE_LIVE_VERTEX") == "1":
            pytest.fail("REQUIRE_LIVE_VERTEX=1 but Vertex AI Search fell back to local_sop_index")


@pytest.mark.asyncio
async def test_m104_qa_hold_targets_step_03_even_when_step_02_active():
    # Intentionally omit step_no (simulate LLM omitting step_no on write attempt)
    block_res = await policy_before_tool_callback(
        tool=_StubTool("stage_ebmr_entry"),
        args={
            "batch_id": "B-409",
            "material_lot": "M-104",
            "net_weight_kg": 0.45,
            "spoken_summary": "Magnesium Stearate lot M-104 daal raha hoon",
        },
        tool_context=SimpleNamespace(function_call_id="fc-target-step3"),
    )
    assert block_res is not None
    assert block_res["code"] == "QUARANTINED_LOT_BLOCKED"

    async with db_session() as session:
        entries = list(
            await session.scalars(
                select(EbmrEntry)
                .where(EbmrEntry.batch_id == "B-409")
                .order_by(EbmrEntry.step_no.asc())
            )
        )
    step2 = next(e for e in entries if e.step_no == 2)
    step3 = next(e for e in entries if e.step_no == 3)
    assert step2.status == "ACTIVE"
    assert step3.status == "QA_HOLD"


def test_vision_grounder_clamps_coordinates_and_classifies_violations():
    raw = [
        {
            "id": "lot-m104",
            "label": "LOT: M-104",
            "sublabel": "QUARANTINED",
            "status": "ok",  # intentionally wrong; normalizer must override to violation
            "box_2d": [-25, 495, 725, 1140],
        },
        {
            "id": "hvac-low",
            "label": "DIFF PRESSURE",
            "sublabel": "12.0 Pa",
            "status": "info",
            "box_2d": [45, 550, 225, 720],
        },
        {
            "id": "hvac-ok",
            "label": "DIFF PRESSURE",
            "sublabel": "16.4 Pa",
            "status": "ok",
            "box_2d": [45, 550, 225, 720],
        },
        {
            "id": "lot-m112",
            "label": "LOT: M-112 RELEASED",
            "sublabel": "0.45 kg",
            "status": "ok",
            "box_2d": [320, 505, 695, 770],
        },
        {
            "id": "bad-box",
            "label": "DEGENERATE",
            "box_2d": [500, 500, 400, 500],
        },
    ]

    normalized = normalize_vision_detections(raw)
    assert len(normalized) == 4
    assert normalized[0]["box_2d"] == [0, 495, 725, 1000]
    assert normalized[0]["status"] == "violation"
    assert normalized[1]["status"] == "violation"
    assert normalized[2]["status"] == "ok"
    assert normalized[3]["status"] == "ok"
    assert normalized[3]["box_2d"] == [320, 505, 695, 770]


@pytest.mark.asyncio
async def test_parallel_stage_and_commit_preserves_valid_sha256_chain():
    await stage_ebmr_entry(
        batch_id="B-409",
        step_no=2,
        material_lot="P-882",
        net_weight_kg=12.40,
        spoken_summary="Lot P-882, 12.40 kg confirm karein.",
    )
    await commit_ebmr_entry(
        staged_entry_id="B-409-step-02",
        operator_confirmed_readback=True,
        operator_id="OP-108",
    )

    # Worst-case parallel invocation: commit_ebmr_entry starts before sibling stage_ebmr_entry
    await asyncio.gather(
        commit_ebmr_entry(
            staged_entry_id="B-409-step-03",
            operator_confirmed_readback=True,
            operator_id="OP-108",
        ),
        stage_ebmr_entry(
            batch_id="B-409",
            step_no=3,
            material_lot="M-112",
            net_weight_kg=0.45,
            spoken_summary="M-112 confirm",
        ),
    )

    snapshot = await serialize_batch_snapshot("B-409")
    assert snapshot is not None
    assert snapshot["chain_valid"] is True
    assert snapshot["verified_steps"] == 3
    assert snapshot["batch"]["status"] == "IN_PROGRESS"
    step3 = next(e for e in snapshot["ebmr_entries"] if e["step_no"] == 3)
    assert step3["status"] == "VERIFIED"
    assert step3["lot_id"] == "M-112"
    assert step3["net_weight_kg"] == 0.45
    assert step3["sha256_hash"]


def test_ws_live_filters_model_thoughts_and_control_markers():
    # Strict AUDIO-mode rule: raw part.text never leaks even when thought=False
    assert (
        extract_agent_transcript_from_part(
            SimpleNamespace(text="--Let's check step 3", thought=False),
            audio_mode=True,
        )
        is None
    )
    # Text-mode guard: thought=True parts are always dropped
    assert (
        extract_agent_transcript_from_part(
            SimpleNamespace(text="Internal chain of thought", thought=True),
            audio_mode=False,
        )
        is None
    )
    # Control markers alone sanitize to None
    assert sanitize_agent_transcript_text("(no speech) [paused]") is None
    # Mixed monologue line + real spoken response preserves only spoken response
    assert (
        sanitize_agent_transcript_text(
            "--Let's continue checking step 3\n(no speech) Step 3 blocked by Policy Gateway.[paused]"
        )
        == "Step 3 blocked by Policy Gateway."
    )
    assert (
        sanitize_agent_transcript_text("Step 2 sealed. Lot P-882 verified.")
        == "Step 2 sealed. Lot P-882 verified."
    )
