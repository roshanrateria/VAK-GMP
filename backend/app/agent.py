"""Google ADK root agent and Day 1 in-memory stub tools for VAK-GMP."""

from google.adk.agents import Agent

from app.config import settings

_LOT_INVENTORY: dict[str, dict[str, str | None]] = {
    "P-882": {
        "lot_id": "P-882",
        "material": "Paracetamol IP (API)",
        "status": "RELEASED",
        "expiry_date": "2027-08-31",
        "qc_cert_ref": "QC-COA-2026-882",
        "block_reason": None,
    },
    "M-104": {
        "lot_id": "M-104",
        "material": "Magnesium Stearate IP (Excipient)",
        "status": "QUARANTINED",
        "expiry_date": "2025-11-30",
        "qc_cert_ref": "QC-HOLD-2025-104",
        "block_reason": "Expired / Pending QA Disposition",
    },
    "M-112": {
        "lot_id": "M-112",
        "material": "Magnesium Stearate IP (Excipient)",
        "status": "RELEASED",
        "expiry_date": "2027-04-15",
        "qc_cert_ref": "QC-COA-2026-112",
        "block_reason": None,
    },
}


def verify_lot_inventory(lot_id: str) -> dict:
    """Look up ERP inventory status, expiry date, and QC release status for a material lot.

    Args:
        lot_id: Lot identifier printed on the drum or bin label (e.g. P-882, M-104, M-112).

    Returns:
        Dictionary containing lot release status, material name, expiry date, and any hold reason.
    """
    normalized = lot_id.strip().upper()
    record = _LOT_INVENTORY.get(normalized)
    if not record:
        return {
            "found": False,
            "lot_id": normalized,
            "material": None,
            "status": "NOT_FOUND",
            "expiry_date": None,
            "qc_cert_ref": None,
            "block_reason": "Lot ID not present in Suite 04 dispensed staging manifest.",
        }
    return {"found": True, **record}


def check_cleanroom_telemetry(suite_id: str = "SUITE-04") -> dict:
    """Read live Grade B cleanroom environmental telemetry (differential pressure, temp, RH).

    Args:
        suite_id: Cleanroom suite identifier (default SUITE-04; pass ALERT/LOW for test fault).

    Returns:
        Dictionary with differential pressure in Pascals, 15.0 Pa minimum SOP threshold,
        temperature, relative humidity, and specification compliance boolean.
    """
    normalized = (suite_id or "SUITE-04").strip().upper()
    low_pressure = "ALERT" in normalized or "LOW" in normalized
    diff_pressure = 12.0 if low_pressure else 16.4
    return {
        "suite_id": normalized,
        "diff_pressure_pa": diff_pressure,
        "min_limit_pa": 15.0,
        "temp_celsius": 21.4,
        "rh_percent": 44,
        "in_spec": diff_pressure >= 15.0,
    }


SYSTEM_INSTRUCTION = (
    "You are VAK-GMP, a precision pharmaceutical cleanroom GMP Voice and Vision "
    "compliance copilot assisting operators in Cleanroom Suite 04 (Grade B) for "
    "Batch B-409 (Paracetamol IP 500mg).\n"
    "Speak concisely and clearly in Hinglish or English matching the operator.\n"
    "CRITICAL RULES:\n"
    "1. Call verify_lot_inventory when the operator shows or names a material lot "
    "(e.g. P-882, M-104, M-112) or when visible in camera frames.\n"
    "2. Call check_cleanroom_telemetry when checking room pressure or environmental status.\n"
    "3. If a lot status is QUARANTINED or diff_pressure_pa is below 15.0 Pa, immediately "
    "warn the operator to stop dispensing and escalate to QA.\n"
    "4. Keep spoken responses brief, factual, and suited for a noisy 78 dB cleanroom."
)


root_agent = Agent(
    name="vak_gmp_live_agent",
    model=settings.gemini_live_model,
    description=(
        "Hands-free voice and 1FPS vision cleanroom GMP compliance copilot for Batch B-409."
    ),
    instruction=SYSTEM_INSTRUCTION,
    tools=[verify_lot_inventory, check_cleanroom_telemetry],
)
