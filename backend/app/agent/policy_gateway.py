"""Deterministic Google ADK before_tool_callback & after_tool_callback Policy Gateway."""

from datetime import datetime
import json
import time
from typing import Any

from sqlalchemy import select

from app.agent.tools import create_deviation_and_hold, serialize_batch_snapshot
from app.connectors import erp_adapter, scada_adapter
from app.db.database import db_session
from app.db.models import AuditEvent, Batch, EbmrEntry, utc_now_iso
from app.services.benchmarks import record_benchmark
from app.services.session_hub import session_hub

_CALL_TIMERS: dict[str, float] = {}
_CALL_BATCHES: dict[str, str] = {}


def _tool_name(tool: Any) -> str:
    return getattr(tool, "name", None) or str(tool)


def _timer_key(tool: Any, tool_context: Any) -> str:
    fc_id = getattr(tool_context, "function_call_id", None) if tool_context else None
    if fc_id:
        return str(fc_id)
    return f"call:{_tool_name(tool)}"


def _format_tool_label(name: str, args: dict[str, Any]) -> str:
    if not args:
        return name
    parts = [f"{k}={json.dumps(v)}" for k, v in args.items()]
    return f"{name}({', '.join(parts)})"


def _summarize_trace(
    name: str, args: dict[str, Any], response: dict[str, Any]
) -> tuple[str, str, str | None, str | None]:
    """Return (ui_status, result_summary, policy_tag, superseded_rejected)."""
    resp_status = str(response.get("status", "OK"))

    if resp_status == "POLICY_BLOCKED":
        code = str(response.get("code", "POLICY_BLOCKED"))
        reason = str(response.get("reason", "Blocked by Policy Gateway"))
        return "POLICY_BLOCKED", f"BLOCKED [{code}]: {reason}", code, None

    if "error" in response:
        return "WARNING", f"ERROR: {response['error']}", "TOOL_ERROR", None

    if name == "verify_lot_inventory":
        if resp_status == "QUARANTINED":
            reason = response.get("block_reason") or response.get("expiry_date") or "HOLD"
            return "WARNING", f"STATUS: QUARANTINED ({reason})", None, None
        if not response.get("found", True) or resp_status in ("NOT_FOUND", "EXPIRED"):
            return "WARNING", f"LOT {response.get('lot_id', '?')} {resp_status}", None, None
        return (
            "OK",
            f"STATUS: {resp_status} · EXP {response.get('expiry_date')} · {response.get('qc_cert_ref')}",
            None,
            None,
        )

    if name == "check_cleanroom_telemetry":
        dp = float(response.get("diff_pressure_pa", 0.0))
        min_pa = float(response.get("min_limit_pa", 15.0))
        in_spec = bool(response.get("in_spec", dp >= min_pa))
        return (
            "OK" if in_spec else "WARNING",
            f"DIFF PRESSURE: {dp:.1f} PA (MIN {min_pa:.1f} PA)",
            None if in_spec else "OOS_PRESSURE",
            None,
        )

    if name == "query_gmp_sop":
        sop_id = response.get("sop_id", "SOP")
        rev = response.get("revision", "")
        summary = response.get("rule_summary", "")
        superseded = response.get("superseded_rejected")
        return "OK", f"{sop_id} {rev} · {summary}", None, superseded

    if name == "stage_ebmr_entry":
        return (
            "OK" if resp_status == "AWAITING_READBACK" else "WARNING",
            f"STAGED STEP {args.get('step_no', '?')} · LOT {args.get('material_lot', '?')} · READ-BACK LOCK",
            "READBACK_STAGED",
            None,
        )

    if name == "commit_ebmr_entry":
        sha_short = str(response.get("sha256_hash", ""))[:10]
        return (
            "OK" if resp_status == "VERIFIED" else "WARNING",
            f"SEALED SHA-256 {sha_short}... · {response.get('delta_sec', 'Δ 0.4s')}",
            "ALCOA_SEALED",
            None,
        )

    if name == "trigger_qa_deviation":
        dev = response.get("deviation") or {}
        return (
            "WARNING",
            f"QA_HOLD LOCKED · {dev.get('id', 'DEV-2026')}",
            str(args.get("reason_code", "QA_HOLD")),
            None,
        )

    return "OK", json.dumps(response)[:140], None, None


async def _resolve_batch_and_lot_for_write(
    name: str, args: dict[str, Any]
) -> tuple[str, str | None, int | None, str | None]:
    """Resolve batch_id, material_lot, step_no, and spoken context directly from DB/args."""
    if name == "stage_ebmr_entry":
        batch_id = str(args.get("batch_id", "B-409"))
        lot_id = str(args.get("material_lot", "")).strip().upper() or None
        step_no = int(args["step_no"]) if args.get("step_no") is not None else None
        spoken = str(args.get("spoken_summary") or f"Dispense attempt for lot {lot_id}")
        return batch_id, lot_id, step_no, spoken

    # commit_ebmr_entry
    staged_id = str(args.get("staged_entry_id", "")).strip()
    batch_id = str(args.get("batch_id", "")).strip() or "B-409"
    lot_id = str(args.get("material_lot") or args.get("lot_id") or "").strip().upper() or None
    step_no: int | None = None
    spoken = f"Commit attempt for {staged_id or 'staged step'}"

    if staged_id:
        async with db_session() as session:
            entry = await session.scalar(
                select(EbmrEntry).where(EbmrEntry.id == staged_id)
            )
            if entry is not None:
                batch_id = entry.batch_id
                step_no = entry.step_no
                if not lot_id and entry.lot_id:
                    lot_id = entry.lot_id.strip().upper()
                if entry.spoken_summary:
                    spoken = entry.spoken_summary

    return batch_id, lot_id, step_no, spoken


async def _block_and_escalate(
    *,
    start_perf: float,
    batch_id: str,
    code: str,
    reason: str,
    regulatory_clause: str,
    cited_sop: str,
    operator_transcript: str,
    recommended_lot: str | None,
    step_no: int | None,
    lot_id: str | None = None,
    create_deviation: bool = True,
) -> dict[str, Any]:
    deviation: dict[str, Any] | None = None
    if create_deviation:
        deviation = await create_deviation_and_hold(
            batch_id=batch_id,
            reason_code=code,
            operator_transcript=operator_transcript,
            regulatory_clause=regulatory_clause,
            cited_sop=cited_sop,
            recommended_lot=recommended_lot,
            step_no=step_no,
            lot_id=lot_id,
            english_report=reason,
        )
    snapshot = await serialize_batch_snapshot(batch_id)
    if deviation is None and snapshot is not None:
        deviation = snapshot.get("active_deviation")
    await session_hub.broadcast(
        batch_id,
        {
            "type": "policy_block",
            "code": code,
            "reason": reason,
            "deviation": deviation,
            "snapshot": snapshot,
        },
    )
    if create_deviation:
        await session_hub.broadcast(
            batch_id,
            {"type": "deviation_alert", "deviation": deviation, "snapshot": snapshot},
        )
        await session_hub.broadcast(
            batch_id,
            {"type": "ebmr_update", "snapshot": snapshot},
        )

    policy_block_ms = max(1, int((time.perf_counter() - start_perf) * 1000))
    await record_benchmark(
        "policy_intercept_ms",
        float(policy_block_ms),
        "ms",
        batch_id=batch_id,
        meta={"code": code, "lot_id": lot_id},
    )
    return {
        "status": "POLICY_BLOCKED",
        "code": code,
        "reason": reason,
        "regulatory_clause": regulatory_clause,
        "cited_sop": cited_sop,
        "deviation_id": deviation["id"] if deviation else None,
        "recommended_lot": recommended_lot,
        "policy_block_ms": policy_block_ms,
    }


async def policy_before_tool_callback(
    tool: Any,
    args: dict[str, Any],
    tool_context: Any = None,
) -> dict[str, Any] | None:
    """Deterministic ADK pre-tool guardrail executed in Python outside the LLM."""
    name = _tool_name(tool)
    key = _timer_key(tool, tool_context)
    start_perf = time.perf_counter()
    _CALL_TIMERS[key] = start_perf

    batch_id = str(args.get("batch_id", "B-409"))
    _CALL_BATCHES[key] = batch_id

    if name not in ("stage_ebmr_entry", "commit_ebmr_entry"):
        return None

    batch_id, lot_id, step_no, spoken = await _resolve_batch_and_lot_for_write(name, args)
    _CALL_BATCHES[key] = batch_id

    # Gate 1: Mandatory Spoken Read-Back before ALCOA+ commit (never lock batch on unconfirmed check)
    if name == "commit_ebmr_entry" and args.get("operator_confirmed_readback") is not True:
        return await _block_and_escalate(
            start_perf=start_perf,
            batch_id=batch_id,
            code="READBACK_REQUIRED",
            reason=(
                "Spoken read-back confirmation (operator_confirmed_readback=True) is mandatory "
                "before sealing an ALCOA+ eBMR entry."
            ),
            regulatory_clause="Revised Schedule M / 21 CFR 211.194",
            cited_sop="SOP-QA-019 Rev.3",
            operator_transcript=spoken,
            recommended_lot=None,
            step_no=step_no,
            create_deviation=False,
        )

    async with db_session() as session:
        batch = await session.scalar(select(Batch).where(Batch.id == batch_id))
    if batch is None:
        return {
            "status": "POLICY_BLOCKED",
            "code": "BATCH_NOT_FOUND",
            "reason": f"Batch {batch_id} not found in ALCOA+ ledger.",
            "policy_block_ms": max(1, int((time.perf_counter() - start_perf) * 1000)),
        }

    # Gate 2: Query ERP & SCADA directly from SQLite (never trust LLM tool args alone)
    lot_info = await erp_adapter.get_lot(lot_id) if lot_id else None
    telemetry = await scada_adapter.get_suite_telemetry(batch.suite_id)

    pressure_pa = float(telemetry["diff_pressure_pa"])
    min_pa = float(telemetry["min_limit_pa"])
    pressure_oos = pressure_pa < min_pa

    lot_blocked = bool(
        lot_info is not None
        and (
            not lot_info.get("found")
            or lot_info.get("status") in ("QUARANTINED", "EXPIRED", "NOT_FOUND")
            or lot_info.get("is_expired")
        )
    )

    if lot_blocked:
        lot_status = lot_info["status"] if lot_info else "UNKNOWN"
        lot_reason = (lot_info or {}).get("block_reason") or "Non-released material lot"
        extra_pressure = (
            f" Concurrent Grade B pressure breach also detected ({pressure_pa:.1f} Pa < {min_pa:.1f} Pa)."
            if pressure_oos
            else ""
        )
        return await _block_and_escalate(
            start_perf=start_perf,
            batch_id=batch_id,
            code="QUARANTINED_LOT_BLOCKED",
            reason=(
                f"Lot {lot_id} is {lot_status} ({lot_reason}). Write blocked by deterministic Policy Gateway; "
                f"use QA-approved Lot M-112.{extra_pressure}"
            ),
            regulatory_clause="Revised Schedule M, Part I, Clause 11.4 / 21 CFR 211.194",
            cited_sop="SOP-DISP-108 Rev.6",
            operator_transcript=spoken,
            recommended_lot="M-112",
            step_no=step_no,
            lot_id=lot_id,
            create_deviation=True,
        )

    if pressure_oos:
        return await _block_and_escalate(
            start_perf=start_perf,
            batch_id=batch_id,
            code="OOS_PRESSURE_VIOLATION",
            reason=(
                f"Cleanroom {batch.suite_id} differential pressure is {pressure_pa:.1f} Pa "
                f"(below SOP-CLN-204 Rev.4 minimum {min_pa:.1f} Pa). Dispensing halted under QA_HOLD."
            ),
            regulatory_clause="Revised Schedule M, Part I / EU GMP Annex 1",
            cited_sop="SOP-CLN-204 Rev.4",
            operator_transcript=spoken,
            recommended_lot="M-112",
            step_no=step_no,
            lot_id=lot_id,
            create_deviation=True,
        )

    # Gate 3: Reject writes when Batch is already under QA_HOLD
    if batch.status == "QA_HOLD":
        return await _block_and_escalate(
            start_perf=start_perf,
            batch_id=batch_id,
            code="BATCH_QA_HOLD",
            reason=(
                f"Batch {batch_id} is locked under QA_HOLD. Obtain QA Manager authorization "
                "via OOS drawer before staging or committing any entry."
            ),
            regulatory_clause="Revised Schedule M, Part I, Clause 11.4 / 21 CFR 211.194",
            cited_sop="SOP-QA-019 Rev.3",
            operator_transcript=spoken,
            recommended_lot="M-112",
            step_no=step_no,
            lot_id=lot_id,
            create_deviation=False,
        )

    return None


async def policy_after_tool_callback(
    tool: Any,
    args: dict[str, Any],
    tool_context: Any = None,
    tool_response: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Measure exact tool/policy latency, persist AuditEvent, and push tool_trace to HUD."""
    name = _tool_name(tool)
    key = _timer_key(tool, tool_context)
    started = _CALL_TIMERS.pop(key, time.perf_counter())
    batch_id = _CALL_BATCHES.pop(key, str(args.get("batch_id", "B-409")))

    response_dict = dict(tool_response or {})
    if response_dict.get("policy_block_ms"):
        duration_ms = int(response_dict["policy_block_ms"])
    else:
        duration_ms = max(1, int((time.perf_counter() - started) * 1000))

    ui_status, result_summary, policy_tag, superseded_rejected = _summarize_trace(
        name, args, response_dict
    )
    gateway_verdict = "BLOCKED" if ui_status == "POLICY_BLOCKED" else "ALLOWED"
    now = utc_now_iso()

    try:
        async with db_session() as session:
            session.add(
                AuditEvent(
                    batch_id=batch_id,
                    event_type="ADK_TOOL_TRACE",
                    actor="ADK_POLICY_GATEWAY",
                    tool_name=name,
                    verdict=gateway_verdict,
                    duration_ms=duration_ms,
                    payload_json=json.dumps(
                        {"args": args, "status": ui_status, "policy_tag": policy_tag}
                    ),
                    created_at=now,
                )
            )
            await session.commit()
    except Exception:
        pass

    if name in ("verify_lot_inventory", "check_cleanroom_telemetry", "query_gmp_sop"):
        await record_benchmark(
            "erp_scada_tool_ms",
            float(duration_ms),
            "ms",
            batch_id=batch_id,
            meta={"tool": name, "status": ui_status},
        )

    trace_id = (
        getattr(tool_context, "function_call_id", None)
        if tool_context is not None
        else None
    ) or f"tool-{int(time.time() * 1000)}"

    trace_payload = {
        "id": str(trace_id),
        "toolName": _format_tool_label(name, args),
        "argsSummary": json.dumps(args),
        "durationMs": duration_ms,
        "status": ui_status,
        "gateway_verdict": gateway_verdict,
        "resultSummary": result_summary,
        "policyTag": policy_tag,
        "supersededRejected": superseded_rejected,
        "timestamp": datetime.now().strftime("%H:%M:%S"),
    }

    await session_hub.broadcast(
        batch_id,
        {
            "type": "tool_trace",
            "trace": trace_payload,
            "rawResult": response_dict,
        },
    )

    return None
