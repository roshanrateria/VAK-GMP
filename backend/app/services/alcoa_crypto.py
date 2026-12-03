"""ALCOA+ SHA-256 hash-chaining & 21 CFR Part 11 Ed25519 dual-witness signatures."""

import hashlib
import json
from typing import Any, Iterable

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)

from app.config import settings

GENESIS_HASH = "0" * 64
_DEMO_SEED_MATERIAL = b"VAK-GMP-DEMO-QA-402-ED25519-KEY-V1"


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


def _load_qa_private_key() -> Ed25519PrivateKey:
    """Load configured PEM key or deterministically derive the QA-402 Ed25519 keypair."""
    pem_raw = (settings.qa_signing_private_key_pem or "").strip()
    if pem_raw:
        pem_norm = pem_raw.replace("\\n", "\n").encode("utf-8")
        key = serialization.load_pem_private_key(pem_norm, password=None)
        if isinstance(key, Ed25519PrivateKey):
            return key
    seed = hashlib.sha256(_DEMO_SEED_MATERIAL).digest()
    return Ed25519PrivateKey.from_private_bytes(seed)


def _get_qa_public_key_bytes() -> bytes:
    pub: Ed25519PublicKey = _load_qa_private_key().public_key()
    return pub.public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )


def get_qa_public_key_fingerprint() -> str:
    """Return 16-char uppercase SHA-256 fingerprint of QA-402 Ed25519 public key."""
    pub_bytes = _get_qa_public_key_bytes()
    return hashlib.sha256(pub_bytes).hexdigest()[:16].upper()


def compute_snapshot_sha256(entries: Iterable[Any]) -> str:
    """Compute SHA-256 over canonical ordered snapshot state for Part 11 witness binding."""
    ordered = sorted(
        entries,
        key=lambda e: int(e["step_no"] if isinstance(e, dict) else e.step_no),
    )
    rows = []
    for e in ordered:
        is_dict = isinstance(e, dict)
        net_wt = e["net_weight_kg"] if is_dict else e.net_weight_kg
        rows.append(
            {
                "step_no": int(e["step_no"] if is_dict else e.step_no),
                "status": str(e["status"] if is_dict else e.status),
                "lot_id": e["lot_id"] if is_dict else e.lot_id,
                "net_weight_kg": float(net_wt) if net_wt is not None else None,
                "sha256_hash": e["sha256_hash"] if is_dict else e.sha256_hash,
            }
        )
    canonical = json.dumps(rows, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def build_dual_witness_payload(
    *,
    batch_id: str,
    deviation_id: str,
    operator_id: str,
    qa_manager_id: str,
    approved_replacement_lot: str | None,
    decision: str,
    timestamp_utc: str,
    snapshot_sha256: str,
) -> dict[str, Any]:
    """Build canonical 21 CFR Part 11 dual-witness electronic signature payload."""
    return {
        "batch_id": batch_id,
        "deviation_id": deviation_id,
        "operator_id": operator_id,
        "qa_manager_id": qa_manager_id,
        "approved_replacement_lot": approved_replacement_lot,
        "decision": decision,
        "timestamp_utc": timestamp_utc,
        "snapshot_sha256": snapshot_sha256,
    }


def _canonical_signing_bytes(payload: dict[str, Any]) -> bytes:
    return json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")


def sign_dual_witness_payload(payload: dict[str, Any]) -> dict[str, str]:
    """Sign a Part 11 dual-witness payload with Ed25519 and return signature metadata."""
    priv = _load_qa_private_key()
    sig_bytes = priv.sign(_canonical_signing_bytes(payload))
    pub_bytes = _get_qa_public_key_bytes()
    return {
        "signature_hex": sig_bytes.hex(),
        "public_key_fingerprint": hashlib.sha256(pub_bytes).hexdigest()[:16].upper(),
        "public_key_hex": pub_bytes.hex(),
        "algorithm": "Ed25519",
    }


def verify_dual_witness_signature(
    payload: dict[str, Any], signature_hex: str | None
) -> bool:
    """Verify an Ed25519 dual-witness signature against QA-402 public key."""
    if not signature_hex:
        return False
    try:
        sig_bytes = bytes.fromhex(signature_hex)
        pub = _load_qa_private_key().public_key()
        pub.verify(sig_bytes, _canonical_signing_bytes(payload))
        return True
    except (ValueError, InvalidSignature):
        return False
