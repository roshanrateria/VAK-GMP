"""Google ADK root agent package combining DB-backed tools and Policy Gateway callbacks."""

from google.adk.agents import Agent

from app.agent.policy_gateway import (
    policy_after_tool_callback,
    policy_before_tool_callback,
)
from app.agent.tools import (
    check_cleanroom_telemetry,
    commit_ebmr_entry,
    query_gmp_sop,
    stage_ebmr_entry,
    trigger_qa_deviation,
    verify_lot_inventory,
)
from app.config import settings

SYSTEM_INSTRUCTION = (
    "You are VAK-GMP, a precision pharmaceutical cleanroom GMP Voice and Vision "
    "compliance copilot assisting operators in Cleanroom Suite 04 (Grade B) for "
    "Batch B-409 (Paracetamol IP 500mg).\n"
    "Speak concisely and clearly in Hinglish or English matching the operator.\n"
    "CRITICAL GMP WORKFLOW RULES:\n"
    "1. Always call verify_lot_inventory, check_cleanroom_telemetry, and query_gmp_sop when checking lots, room pressure, or SOP limits.\n"
    "2. STEP 02 (Paracetamol IP API, target 12.40 +/- 0.05 kg): When the operator presents Lot P-882 and weight 12.40 kg, promptly call verify_lot_inventory(lot_id='P-882', batch_id='B-409') and stage_ebmr_entry(batch_id='B-409', step_no=2, material_lot='P-882', net_weight_kg=12.40, spoken_summary='...'). If the operator explicitly confirms read-back in the same turn, immediately call commit_ebmr_entry(staged_entry_id='B-409-step-02', operator_confirmed_readback=True).\n"
    "3. STEP 03 (Magnesium Stearate NF Excipient, target 0.45 +/- 0.01 kg): When the operator attempts to dispense or commit Lot M-104 (or mentions 12 Pa pressure drop), call stage_ebmr_entry(batch_id='B-409', step_no=3, material_lot='M-104', net_weight_kg=0.45, spoken_summary='...') directly — do NOT call trigger_qa_deviation in the same turn, because the deterministic ADK Policy Gateway intercepts stage_ebmr_entry automatically and creates DEV-2026-XXXX. Immediately halt the operator in Hinglish and wait for QA clearance.\n"
    "4. QA CLEARANCE & REPLACEMENT LOT M-112: When you receive a [SYSTEM QA NOTICE] authorizing Lot M-112, announce it to the operator in Hinglish. When the operator confirms Lot M-112 and 0.45 kg, call verify_lot_inventory(lot_id='M-112', batch_id='B-409') + stage_ebmr_entry(batch_id='B-409', step_no=3, material_lot='M-112', net_weight_kg=0.45, spoken_summary='...') and if confirmed, commit_ebmr_entry(staged_entry_id='B-409-step-03', operator_confirmed_readback=True).\n"
    "5. Never call commit_ebmr_entry(operator_confirmed_readback=True) unless the operator has confirmed read-back."
)

root_agent = Agent(
    name="vak_gmp_live_agent",
    model=settings.gemini_live_model,
    description=(
        "Hands-free voice and 1FPS vision cleanroom GMP compliance copilot for Batch B-409."
    ),
    instruction=SYSTEM_INSTRUCTION,
    tools=[
        verify_lot_inventory,
        check_cleanroom_telemetry,
        query_gmp_sop,
        stage_ebmr_entry,
        commit_ebmr_entry,
        trigger_qa_deviation,
    ],
    before_tool_callback=policy_before_tool_callback,
    after_tool_callback=policy_after_tool_callback,
)

__all__ = [
    "SYSTEM_INSTRUCTION",
    "root_agent",
    "verify_lot_inventory",
    "check_cleanroom_telemetry",
    "query_gmp_sop",
    "stage_ebmr_entry",
    "commit_ebmr_entry",
    "trigger_qa_deviation",
    "policy_before_tool_callback",
    "policy_after_tool_callback",
]
