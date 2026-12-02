"""ALCOA+ SHA-256 hash-chaining & deterministic batch chain verification."""

import hashlib
import json
from typing import Any, Iterable

GENESIS_HASH = "0" * 64


def build_entry_hash_payload(entry: Any) -> dict[str, Any]:
    """Extract canonical fields covered by each eBMR entry's SHA-256 seal."""
    if isinstance(entry, dict):
        get = entry.get
    else:
        get = lambda k, default=None: getattr(entry, k, default)

    net_weight = get("net_weight_kg")
    return {
        "batch_id": str(get("batch_id", "")),
        "step_no": int(get("step_no", 0)),
        "title": str(get("title", "")),
        "lot_id": get("lot_id"),
        "actual_qty": get("actual_qty"),
        "net_weight_kg": float(net_weight) if net_weight is not None else None,
        "operator_id": get("operator_id"),
        "sealed_at": get("sealed_at"),
    }


def compute_entry_hash(prev_hash: str, payload: dict[str, Any]) -> str:
    """Compute SHA-256 hex digest chaining prev_hash with canonical JSON payload."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    raw = (prev_hash + canonical).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def verify_batch_chain(entries: Iterable[Any]) -> dict[str, Any]:
    """Recompute every sealed step in sequence and detect any hash mismatch."""
    ordered = sorted(
        entries,
        key=lambda e: int(e["step_no"] if isinstance(e, dict) else e.step_no),
    )
    expected_prev = GENESIS_HASH
    verified_steps = 0

    for entry in ordered:
        is_dict = isinstance(entry, dict)
        step_no = int(entry["step_no"] if is_dict else entry.step_no)
        status = str(entry["status"] if is_dict else entry.status)
        stored_prev = entry["prev_hash"] if is_dict else entry.prev_hash
        stored_hash = entry["sha256_hash"] if is_dict else entry.sha256_hash

        if status != "VERIFIED" and not stored_hash:
            continue

        if stored_prev != expected_prev or not stored_hash:
            return {
                "chain_valid": False,
                "verified_steps": verified_steps,
                "broken_at_step": step_no,
            }

        recomputed = compute_entry_hash(expected_prev, build_entry_hash_payload(entry))
        if recomputed != stored_hash:
            return {
                "chain_valid": False,
                "verified_steps": verified_steps,
                "broken_at_step": step_no,
            }

        verified_steps += 1
        expected_prev = stored_hash

    return {
        "chain_valid": True,
        "verified_steps": verified_steps,
        "broken_at_step": None,
    }
