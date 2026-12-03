"""Non-blocking Gemini 2D spatial grounding sidecar for cleanroom optical frames."""

import asyncio
import json
import logging
import re
from typing import Any

from google import genai
from google.genai import types

from app.config import settings

logger = logging.getLogger("vak_gmp.vision_grounder")

_GENAI_CLIENT: genai.Client | None = None
_PA_REGEX = re.compile(r"(\d+(?:\.\d+)?)\s*pa\b", re.IGNORECASE)
_VIOLATION_KEYWORDS = (
    "quarantined",
    "quarantine",
    "expired",
    "m-104",
    "m104",
    "oos",
    "breach",
    "hold",
)

_GROUNDING_PROMPT = (
    "Detect pharmaceutical cleanroom compliance targets visible in this overhead camera frame.\n"
    "Focus ONLY on:\n"
    "1. Pharma drums, stainless bins, plastic containers/jars, and their printed lot labels "
    "(e.g., LOT: P-882, LOT: M-104, LOT: M-112, QUARANTINED, RELEASED).\n"
    "2. Weighing scale digital LCD weight displays (e.g., 12.40 kg, 0.45 kg, 0.00 kg).\n"
    "3. Wall differential pressure monitor LED/LCD readouts (e.g., 16.8 Pa, 12.0 Pa, 16.4 Pa).\n"
    "Return a JSON array (max 5 objects) with exact schema:\n"
    '[{"id": "short-id", "label": "CONCISE UPPERCASE LABEL", "sublabel": "SECONDARY VALUE/SPEC", '
    '"status": "ok" | "violation" | "info", "box_2d": [ymin, xmin, ymax, xmax]}]\n'
    "Rules:\n"
    "- box_2d coordinates MUST be normalized integers from 0 to 1000.\n"
    "- Set status='violation' for QUARANTINED / EXPIRED lots (e.g. M-104) or pressure < 15.0 Pa.\n"
    "- Set status='ok' for RELEASED lots (P-882, M-112), valid scale weights, or pressure >= 15.0 Pa.\n"
    "- Return [] if no relevant target is clearly visible."
)


def _get_genai_client() -> genai.Client:
    """Return a cached google-genai Client configured for Vertex AI or AI Studio."""
    global _GENAI_CLIENT
    if _GENAI_CLIENT is not None:
        return _GENAI_CLIENT
    if settings.google_genai_use_vertexai:
        _GENAI_CLIENT = genai.Client(
            vertexai=True,
            project=settings.google_cloud_project,
            location=settings.google_cloud_location or "us-central1",
        )
    else:
        _GENAI_CLIENT = genai.Client(api_key=settings.google_api_key or None)
    return _GENAI_CLIENT


def _clamp_0_1000(val: Any) -> int | None:
    try:
        num = int(round(float(val)))
    except (TypeError, ValueError):
        return None
    return max(0, min(1000, num))


def normalize_vision_detections(raw_items: Any) -> list[dict[str, Any]]:
    """Clamp box_2d coordinates to [0, 1000] and enforce GMP violation classification."""
    if isinstance(raw_items, dict):
        raw_items = raw_items.get("detections") or raw_items.get("items") or []
    if not isinstance(raw_items, list):
        return []

    cleaned: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            continue
        raw_box = item.get("box_2d")
        if not isinstance(raw_box, (list, tuple)) or len(raw_box) != 4:
            continue
        coords = [_clamp_0_1000(c) for c in raw_box]
        if any(c is None for c in coords):
            continue
        ymin, xmin, ymax, xmax = (int(coords[0]), int(coords[1]), int(coords[2]), int(coords[3]))
        if ymax <= ymin or xmax <= xmin:
            continue

        label = str(item.get("label") or "TARGET").strip()
        sublabel = str(item.get("sublabel") or "").strip()
        combined = f"{label} {sublabel}".lower()

        raw_status = str(item.get("status") or "info").strip().lower()
        status = raw_status if raw_status in ("ok", "violation", "info") else "info"

        if any(kw in combined for kw in _VIOLATION_KEYWORDS):
            status = "violation"
        else:
            pa_match = _PA_REGEX.search(combined)
            if pa_match:
                try:
                    pa_val = float(pa_match.group(1))
                    if pa_val < 15.0:
                        status = "violation"
                    elif status == "info":
                        status = "ok"
                except ValueError:
                    pass

        cleaned.append(
            {
                "id": str(item.get("id") or f"det-{idx + 1}"),
                "label": label,
                "sublabel": sublabel,
                "status": status,
                "box_2d": [ymin, xmin, ymax, xmax],
            }
        )
    return cleaned[:6]


async def detect_cleanroom_boxes(jpeg_bytes: bytes) -> list[dict[str, Any]]:
    """Run Gemini 2D spatial grounding on one cleanroom JPEG frame asynchronously."""
    if not jpeg_bytes or not settings.is_provider_configured:
        return []

    client = _get_genai_client()
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        temperature=0.1,
        thinking_config=types.ThinkingConfig(thinking_budget=0),
    )

    try:
        response = await asyncio.wait_for(
            client.aio.models.generate_content(
                model=settings.gemini_vision_model,
                contents=[
                    types.Part.from_bytes(data=jpeg_bytes, mime_type="image/jpeg"),
                    _GROUNDING_PROMPT,
                ],
                config=config,
            ),
            timeout=8.0,
        )
        raw_text = (getattr(response, "text", None) or "").strip()
        if not raw_text:
            return []
        parsed = json.loads(raw_text)
        return normalize_vision_detections(parsed)
    except Exception as exc:
        logger.debug("Vision grounding skipped: %s", exc)
        return []
