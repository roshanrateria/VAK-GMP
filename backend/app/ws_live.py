"""FastAPI WebSocket bridge for Google ADK bidirectional audio + 1FPS vision streaming."""

from array import array
import asyncio
import base64
import hashlib
import json
import logging
import math
import re
import time
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from google.adk.agents import LiveRequestQueue
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from app.agent import root_agent
from app.agent.policy_gateway import _summarize_trace
from app.config import settings
from app.services.benchmarks import record_benchmark
from app.services.session_hub import session_hub
from app.services.vision_grounder import detect_cleanroom_boxes

PCM_SPEECH_RMS_THRESHOLD = 450.0

_THOUGHT_TAG_RE = re.compile(r"<thought>.*?</thought>", re.IGNORECASE | re.DOTALL)
_CONTROL_MARKER_RE = re.compile(
    r"(\(\s*no\s+speech\s*\)|\[\s*paused\s*\]|\[\s*inaudible\s*\]|\[\s*noise\s*\]|\[\s*silence\s*\])",
    re.IGNORECASE,
)
_MONOLOGUE_LINE_RE = re.compile(
    r"^\s*(?:--|thinking process\s*:|\*\*thought\b|thought\s*:).*$",
    re.IGNORECASE,
)


def sanitize_agent_transcript_text(text: str | None) -> str | None:
    """Strip internal reasoning lines and speech control artifacts from live transcripts."""
    if not text:
        return None
    cleaned = _THOUGHT_TAG_RE.sub(" ", str(text))
    cleaned = _CONTROL_MARKER_RE.sub(" ", cleaned)
    kept_lines: list[str] = []
    for raw_line in cleaned.splitlines():
        if _MONOLOGUE_LINE_RE.match(raw_line):
            continue
        stripped = raw_line.strip()
        if stripped:
            kept_lines.append(stripped)
    collapsed = re.sub(r"\s+", " ", " ".join(kept_lines)).strip()
    return collapsed or None


def extract_agent_transcript_from_part(
    part: Any, *, audio_mode: bool = True
) -> str | None:
    """Extract fallback text from a model content part, strictly disabled in AUDIO mode."""
    if audio_mode:
        return None
    if getattr(part, "thought", False):
        return None
    return sanitize_agent_transcript_text(getattr(part, "text", None))


def _pcm16_rms(pcm_bytes: bytes) -> float:
    """Compute RMS energy of little-endian 16-bit signed PCM audio."""
    usable = len(pcm_bytes) - (len(pcm_bytes) % 2)
    if usable <= 0:
        return 0.0
    samples = array("h")
    samples.frombytes(pcm_bytes[:usable])
    if not samples:
        return 0.0
    total_sq = sum(s * s for s in samples)
    return math.sqrt(total_sq / len(samples))

logger = logging.getLogger("vak_gmp.ws_live")

router = APIRouter()

session_service = InMemorySessionService()
runner = Runner(
    app_name=settings.app_name,
    agent=root_agent,
    session_service=session_service,
)


def _now_hms() -> str:
    return datetime.now().strftime("%H:%M:%S")


def _format_tool_label(name: str, args: dict[str, Any]) -> str:
    if not args:
        return name
    parts = [f"{k}={json.dumps(v)}" for k, v in args.items()]
    return f"{name}({', '.join(parts)})"


@router.websocket("/ws/live/{session_id}")
async def live_websocket_endpoint(
    websocket: WebSocket,
    session_id: str,
    user_id: str = Query(default="operator-01"),
    batch_id: str = Query(default="B-409"),
) -> None:
    """Bidirectional WebSocket bridging 16kHz PCM16 audio + 1FPS JPEG frames to ADK run_live."""
    await websocket.accept()

    existing = await session_service.get_session(
        app_name=settings.app_name,
        user_id=user_id,
        session_id=session_id,
    )
    if existing is None:
        await session_service.create_session(
            app_name=settings.app_name,
            user_id=user_id,
            session_id=session_id,
        )

    live_request_queue = LiveRequestQueue()
    await session_hub.register(
        batch_id=batch_id,
        session_id=session_id,
        websocket=websocket,
        live_request_queue=live_request_queue,
    )

    run_config_kwargs: dict[str, Any] = {
        "streaming_mode": StreamingMode.BIDI,
        "response_modalities": [types.Modality.AUDIO],
        "speech_config": types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(
                    voice_name=settings.gemini_live_voice
                )
            )
        ),
        "input_audio_transcription": types.AudioTranscriptionConfig(),
        "output_audio_transcription": types.AudioTranscriptionConfig(),
    }
    if settings.enable_proactive_audio:
        run_config_kwargs["proactivity"] = types.ProactivityConfig(proactive_audio=True)

    run_config = RunConfig(**run_config_kwargs)

    live_ready = asyncio.Event()
    session_ready_sent = False

    turn_state: dict[str, Any] = {
        "ttfa_anchor_ts": None,
        "last_tool_result_perf": None,
        "tool_turn_start_perf": None,
        "tool_turn_latency_ms": None,
        "first_audio_sent": False,
    }
    tool_starts: dict[str, float] = {}
    tool_labels: dict[str, str] = {}
    tool_args: dict[str, dict[str, Any]] = {}
    vision_state: dict[str, Any] = {
        "in_flight": False,
        "last_ts": 0.0,
        "last_sig": None,
    }
    vision_tasks: set[asyncio.Task[Any]] = set()

    async def _run_vision_sidecar(frame_bytes: bytes) -> None:
        try:
            detections = await detect_cleanroom_boxes(frame_bytes)
            await safe_send_json(
                {
                    "type": "cv_detections",
                    "detections": detections,
                    "model": settings.gemini_vision_model,
                }
            )
        except Exception:
            pass
        finally:
            vision_state["in_flight"] = False

    async def safe_send_json(payload: dict[str, Any]) -> None:
        try:
            await websocket.send_json(payload)
        except Exception:
            pass

    async def emit_session_ready() -> None:
        nonlocal session_ready_sent
        if session_ready_sent:
            return
        session_ready_sent = True
        live_ready.set()
        await safe_send_json(
            {
                "type": "session_ready",
                "sessionId": session_id,
                "model": settings.gemini_live_model,
                "provider": settings.provider_name,
                "proactiveAudio": settings.enable_proactive_audio,
            }
        )

    async def upstream_task() -> None:
        try:
            while True:
                message = await websocket.receive()
                msg_type = message.get("type")
                if msg_type == "websocket.disconnect":
                    break

                raw_bytes = message.get("bytes")
                if raw_bytes:
                    if not live_ready.is_set():
                        continue
                    rms = _pcm16_rms(raw_bytes)
                    if rms >= PCM_SPEECH_RMS_THRESHOLD and not turn_state["first_audio_sent"]:
                        turn_state["ttfa_anchor_ts"] = time.perf_counter()
                    live_request_queue.send_realtime(
                        types.Blob(mime_type="audio/pcm;rate=16000", data=raw_bytes)
                    )
                    continue

                text_data = message.get("text")
                if not text_data:
                    continue

                try:
                    payload = json.loads(text_data)
                except json.JSONDecodeError:
                    continue

                kind = payload.get("type")
                if kind == "ping":
                    await safe_send_json({"type": "pong"})
                elif kind == "audio":
                    if not live_ready.is_set():
                        continue
                    b64 = payload.get("data", "")
                    if not b64:
                        continue
                    pcm_bytes = base64.b64decode(b64)
                    rms = _pcm16_rms(pcm_bytes)
                    if rms >= PCM_SPEECH_RMS_THRESHOLD and not turn_state["first_audio_sent"]:
                        turn_state["ttfa_anchor_ts"] = time.perf_counter()
                    live_request_queue.send_realtime(
                        types.Blob(
                            mime_type=payload.get("mimeType", "audio/pcm;rate=16000"),
                            data=pcm_bytes,
                        )
                    )
                elif kind == "audio_end":
                    if not live_ready.is_set():
                        continue
                    turn_state["ttfa_anchor_ts"] = time.perf_counter()
                    turn_state["first_audio_sent"] = False
                    # Stream 200ms zero-PCM flush so automatic VAD triggers cleanly without activity errors
                    live_request_queue.send_realtime(
                        types.Blob(
                            mime_type="audio/pcm;rate=16000",
                            data=bytes(6400),
                        )
                    )
                elif kind in ("video", "video_frame"):
                    if not live_ready.is_set():
                        continue
                    b64 = payload.get("data", "")
                    if not b64:
                        continue
                    if "," in b64 and b64.startswith("data:"):
                        b64 = b64.split(",", 1)[1]
                    jpeg_bytes = base64.b64decode(b64)
                    live_request_queue.send_realtime(
                        types.Blob(
                            mime_type=payload.get("mimeType", "image/jpeg"),
                            data=jpeg_bytes,
                        )
                    )
                    frame_sig = hashlib.blake2b(jpeg_bytes, digest_size=8).digest()
                    now_mono = time.monotonic()
                    if (
                        not vision_state["in_flight"]
                        and frame_sig != vision_state["last_sig"]
                        and (
                            vision_state["last_ts"] == 0.0
                            or now_mono - vision_state["last_ts"] >= 2.5
                        )
                    ):
                        vision_state["in_flight"] = True
                        vision_state["last_ts"] = now_mono
                        vision_state["last_sig"] = frame_sig
                        vtask = asyncio.create_task(_run_vision_sidecar(jpeg_bytes))
                        vision_tasks.add(vtask)
                        vtask.add_done_callback(vision_tasks.discard)
                elif kind == "text":
                    user_text = str(payload.get("text", "")).strip()
                    if not user_text:
                        continue
                    turn_state["ttfa_anchor_ts"] = time.perf_counter()
                    turn_state["last_tool_result_perf"] = None
                    turn_state["tool_turn_start_perf"] = None
                    turn_state["tool_turn_latency_ms"] = None
                    turn_state["first_audio_sent"] = False
                    live_request_queue.send_content(
                        types.Content(
                            role="user",
                            parts=[types.Part.from_text(text=user_text)],
                        )
                    )
                elif kind == "activity_start":
                    turn_state["ttfa_anchor_ts"] = time.perf_counter()
                    turn_state["first_audio_sent"] = False
                    live_request_queue.send_activity_start()
                elif kind == "activity_end":
                    live_request_queue.send_activity_end()
        except WebSocketDisconnect:
            pass
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("Upstream WebSocket error for session %s", session_id)
            await safe_send_json(
                {
                    "type": "error",
                    "code": "UPSTREAM_ERROR",
                    "message": str(exc),
                }
            )
        finally:
            live_request_queue.close()

    async def downstream_task() -> None:
        if not settings.is_provider_configured:
            await emit_session_ready()
            hint = (
                "Set GOOGLE_CLOUD_PROJECT in backend/.env for Vertex AI "
                "or set GOOGLE_GENAI_USE_VERTEXAI=FALSE and GOOGLE_API_KEY for AI Studio."
            )
            await safe_send_json(
                {
                    "type": "error",
                    "code": "PROVIDER_NOT_CONFIGURED",
                    "message": f"ADK Live provider not configured ({settings.provider_name}). {hint}",
                }
            )
            while True:
                await asyncio.sleep(3600)

        async def _ready_fallback() -> None:
            await asyncio.sleep(8.5)
            await emit_session_ready()

        fallback_task = asyncio.create_task(_ready_fallback())
        try:
            async for event in runner.run_live(
                user_id=user_id,
                session_id=session_id,
                live_request_queue=live_request_queue,
                run_config=run_config,
            ):
                if not session_ready_sent:
                    await emit_session_ready()
                if event.error_message or event.error_code:
                    await safe_send_json(
                        {
                            "type": "error",
                            "code": str(event.error_code or "ADK_ERROR"),
                            "message": str(event.error_message or "ADK Live stream error"),
                        }
                    )

                if event.interrupted:
                    turn_state["ttfa_anchor_ts"] = None
                    turn_state["last_tool_result_perf"] = None
                    turn_state["tool_turn_start_perf"] = None
                    turn_state["tool_turn_latency_ms"] = None
                    turn_state["first_audio_sent"] = False
                    await safe_send_json({"type": "barge_in", "interrupted": True})

                if event.input_transcription and event.input_transcription.text:
                    cleaned_input = sanitize_agent_transcript_text(
                        event.input_transcription.text
                    )
                    if (
                        bool(event.input_transcription.finished)
                        or turn_state["ttfa_anchor_ts"] is None
                    ):
                        turn_state["ttfa_anchor_ts"] = time.perf_counter()
                    if cleaned_input:
                        await safe_send_json(
                            {
                                "type": "transcript",
                                "speaker": "OPERATOR",
                                "text": cleaned_input,
                                "finished": bool(event.input_transcription.finished),
                                "languageTag": "HI-EN",
                            }
                        )

                if event.output_transcription and event.output_transcription.text:
                    cleaned_output = sanitize_agent_transcript_text(
                        event.output_transcription.text
                    )
                    if cleaned_output:
                        await safe_send_json(
                            {
                                "type": "transcript",
                                "speaker": "VAK-GMP",
                                "text": cleaned_output,
                                "finished": bool(event.output_transcription.finished),
                                "languageTag": "HI-EN",
                            }
                        )

                for call in event.get_function_calls() or []:
                    if turn_state["tool_turn_start_perf"] is None:
                        turn_state["tool_turn_start_perf"] = time.perf_counter()
                    call_id = call.id or f"tool-{int(time.time() * 1000)}"
                    call_args = dict(call.args or {})
                    tool_label = _format_tool_label(call.name or "tool", call_args)
                    tool_starts[call_id] = time.perf_counter()
                    tool_labels[call_id] = tool_label
                    tool_args[call_id] = call_args
                    await safe_send_json(
                        {
                            "type": "tool_call",
                            "id": call_id,
                            "toolName": tool_label,
                            "args": call_args,
                            "timestamp": _now_hms(),
                        }
                    )

                for resp in event.get_function_responses() or []:
                    resp_id = resp.id or f"tool-{int(time.time() * 1000)}"
                    started = tool_starts.pop(resp_id, time.perf_counter())
                    tool_label = tool_labels.pop(resp_id, resp.name or "tool")
                    saved_args = tool_args.pop(resp_id, {})
                    now_perf = time.perf_counter()
                    duration_ms = max(1, int((now_perf - started) * 1000))
                    raw_result = dict(resp.response or {})
                    status, summary, policy_tag, superseded_rejected = _summarize_trace(
                        resp.name or "", saved_args, raw_result
                    )
                    turn_state["last_tool_result_perf"] = now_perf
                    turn_state["first_audio_sent"] = False
                    if turn_state["tool_turn_start_perf"] is not None:
                        turn_state["tool_turn_latency_ms"] = max(
                            1,
                            int((now_perf - turn_state["tool_turn_start_perf"]) * 1000),
                        )
                    await safe_send_json(
                        {
                            "type": "tool_result",
                            "id": resp_id,
                            "toolName": tool_label,
                            "durationMs": duration_ms,
                            "status": status,
                            "resultSummary": summary,
                            "policyTag": policy_tag,
                            "supersededRejected": superseded_rejected,
                            "rawResult": raw_result,
                            "timestamp": _now_hms(),
                        }
                    )

                parts = event.content.parts if event.content and event.content.parts else []
                for part in parts:
                    inline = getattr(part, "inline_data", None)
                    if (
                        inline is not None
                        and inline.data
                        and (inline.mime_type or "").startswith("audio/")
                    ):
                        ttfa_ms: int | None = None
                        anchor_perf = (
                            turn_state["last_tool_result_perf"]
                            or turn_state["ttfa_anchor_ts"]
                        )
                        if not turn_state["first_audio_sent"] and anchor_perf is not None:
                            ttfa_ms = max(
                                1,
                                int((time.perf_counter() - anchor_perf) * 1000),
                            )
                            turn_state["first_audio_sent"] = True
                            asyncio.create_task(
                                record_benchmark(
                                    "audio_ttfa_ms",
                                    float(ttfa_ms),
                                    "ms",
                                    batch_id=batch_id,
                                    session_id=session_id,
                                    meta={
                                        "tool_turn_latency_ms": turn_state[
                                            "tool_turn_latency_ms"
                                        ]
                                    },
                                )
                            )

                        raw_audio = inline.data
                        b64_audio = (
                            base64.b64encode(raw_audio).decode("ascii")
                            if isinstance(raw_audio, (bytes, bytearray))
                            else str(raw_audio)
                        )
                        await safe_send_json(
                            {
                                "type": "audio",
                                "mimeType": inline.mime_type,
                                "data": b64_audio,
                                "ttfaMs": ttfa_ms,
                                "toolTurnLatencyMs": turn_state["tool_turn_latency_ms"],
                            }
                        )
                    else:
                        audio_mode = types.Modality.AUDIO in (
                            run_config.response_modalities or []
                        )
                        fallback_text = (
                            None
                            if event.output_transcription
                            else extract_agent_transcript_from_part(
                                part, audio_mode=audio_mode
                            )
                        )
                        if fallback_text:
                            await safe_send_json(
                                {
                                    "type": "transcript",
                                    "speaker": "VAK-GMP",
                                    "text": fallback_text,
                                    "finished": not bool(event.partial),
                                    "languageTag": "HI-EN",
                                }
                            )

                if event.turn_complete:
                    turn_state["ttfa_anchor_ts"] = None
                    turn_state["last_tool_result_perf"] = None
                    turn_state["tool_turn_start_perf"] = None
                    turn_state["tool_turn_latency_ms"] = None
                    turn_state["first_audio_sent"] = False
                    await safe_send_json({"type": "turn_complete"})

        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.exception("ADK run_live error for session %s", session_id)
            await safe_send_json(
                {
                    "type": "error",
                    "code": "LIVE_STREAM_ERROR",
                    "message": str(exc),
                }
            )
        finally:
            fallback_task.cancel()

    async def session_cap_task() -> None:
        max_secs = int(settings.max_live_session_seconds or 0)
        if max_secs <= 0:
            while True:
                await asyncio.sleep(3600)
        await asyncio.sleep(max_secs)
        await safe_send_json(
            {
                "type": "session_notice",
                "code": "SESSION_TIME_LIMIT",
                "message": "Demo session time limit reached (5m). Click reconnect to start a fresh session.",
            }
        )
        await asyncio.sleep(0.25)

    upstream = asyncio.create_task(upstream_task())
    downstream = asyncio.create_task(downstream_task())
    cap_task = asyncio.create_task(session_cap_task())

    try:
        done, pending = await asyncio.wait(
            [upstream, downstream, cap_task],
            return_when=asyncio.FIRST_COMPLETED,
        )
        # If upstream disconnected cleanly while downstream might flush/cancel, give downstream
        # a tiny window only if it wasn't an error; otherwise cancel pending cleanly.
        for task in pending:
            task.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
        for task in done:
            _ = task.exception() if not task.cancelled() else None
    finally:
        for vtask in list(vision_tasks):
            vtask.cancel()
        await session_hub.unregister(batch_id=batch_id, session_id=session_id)
        live_request_queue.close()
        try:
            await websocket.close()
        except Exception:
            pass
