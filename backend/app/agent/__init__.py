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
    "1. Call verify_lot_inventory, check_cleanroom_telemetry, and query_gmp_sop when checking lots, room pressure, or SOP limits.\n"
    "2. Never write or seal an eBMR step without calling stage_ebmr_entry first to stage the spoken read-back lock, then asking the operator for explicit confirmation before calling commit_ebmr_entry(operator_confirmed_readback=True).\n"
    "3. If the Policy Gateway returns status='POLICY_BLOCKED', or if a lot is QUARANTINED/EXPIRED or diff_pressure_pa < 15.0 Pa, immediately halt the operator in clear Hinglish, cite the deviation ID / SOP rule, and wait for QA clearance.\n"
    "4. When you receive a [SYSTEM QA NOTICE] indicating QA authorized a swap or cleared a hold, immediately announce the QA clearance and approved replacement lot to the operator in Hinglish."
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
