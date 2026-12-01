"""FastAPI WebSocket bridge for Google ADK bidirectional audio + 1FPS vision streaming."""

import asyncio
import base64
import json
import logging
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
from app.config import settings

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


def _summarize_tool_result(tool_name: str, response: dict[str, Any]) -> tuple[str, str]:
    """Build concise HUD status ('OK' | 'WARNING') and one-line summary for tool_result."""
    if tool_name == "verify_lot_inventory":
        lot_status = str(response.get("status", "UNKNOWN"))
        if lot_status == "QUARANTINED":
            reason = response.get("block_reason") or response.get("expiry_date") or "HOLD"
            return "WARNING", f"STATUS: QUARANTINED ({reason})"
        if not response.get("found", True) or lot_status == "NOT_FOUND":
            return "WARNING", f"LOT {response.get('lot_id', '?')} NOT FOUND"
        return (
            "OK",
            f"STATUS: {lot_status} · EXP {response.get('expiry_date')} · {response.get('qc_cert_ref')}",
        )

    if tool_name == "check_cleanroom_telemetry":
        dp = float(response.get("diff_pressure_pa", 0.0))
        min_pa = float(response.get("min_limit_pa", 15.0))
        in_spec = bool(response.get("in_spec", dp >= min_pa))
        status = "OK" if in_spec else "WARNING"
        return status, f"DIFF PRESSURE: {dp:.1f} PA (MIN {min_pa:.1f} PA)"

    return "OK", json.dumps(response)[:140]


@router.websocket("/ws/live/{session_id}")
async def live_websocket_endpoint(
    websocket: WebSocket,
    session_id: str,
    user_id: str = Query(default="operator-01"),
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
        "turn_start_perf": None,
        "last_input_transcript_perf": None,
        "last_tool_result_perf": None,
        "first_audio_sent": False,
    }
    tool_starts: dict[str, float] = {}
    tool_labels: dict[str, str] = {}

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
                    if turn_state["turn_start_perf"] is None:
                        turn_state["turn_start_perf"] = time.perf_counter()
                        turn_state["first_audio_sent"] = False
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
                    if turn_state["turn_start_perf"] is None:
                        turn_state["turn_start_perf"] = time.perf_counter()
                        turn_state["first_audio_sent"] = False
                    live_request_queue.send_realtime(
                        types.Blob(
                            mime_type=payload.get("mimeType", "audio/pcm;rate=16000"),
                            data=pcm_bytes,
                        )
                    )
                elif kind == "video":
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
                elif kind == "text":
                    user_text = str(payload.get("text", "")).strip()
                    if not user_text:
                        continue
                    turn_state["turn_start_perf"] = time.perf_counter()
                    turn_state["first_audio_sent"] = False
                    live_request_queue.send_content(
                        types.Content(
                            role="user",
                            parts=[types.Part.from_text(text=user_text)],
                        )
                    )
                elif kind == "activity_start":
                    turn_state["turn_start_perf"] = time.perf_counter()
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
                    turn_state["turn_start_perf"] = None
                    turn_state["last_input_transcript_perf"] = None
                    turn_state["last_tool_result_perf"] = None
                    turn_state["first_audio_sent"] = False
                    await safe_send_json({"type": "barge_in", "interrupted": True})

                if event.input_transcription and event.input_transcription.text:
                    turn_state["last_input_transcript_perf"] = time.perf_counter()
                    await safe_send_json(
                        {
                            "type": "transcript",
                            "speaker": "OPERATOR",
                            "text": event.input_transcription.text,
                            "finished": bool(event.input_transcription.finished),
                            "languageTag": "HI-EN",
                        }
                    )

                if event.output_transcription and event.output_transcription.text:
                    await safe_send_json(
                        {
                            "type": "transcript",
                            "speaker": "VAK-GMP",
                            "text": event.output_transcription.text,
                            "finished": bool(event.output_transcription.finished),
                            "languageTag": "HI-EN",
                        }
                    )

                for call in event.get_function_calls() or []:
                    call_id = call.id or f"tool-{int(time.time() * 1000)}"
                    call_args = dict(call.args or {})
                    tool_label = _format_tool_label(call.name or "tool", call_args)
                    tool_starts[call_id] = time.perf_counter()
                    tool_labels[call_id] = tool_label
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
                    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
                    raw_result = dict(resp.response or {})
                    status, summary = _summarize_tool_result(resp.name or "", raw_result)
                    turn_state["last_tool_result_perf"] = time.perf_counter()
                    turn_state["first_audio_sent"] = False
                    await safe_send_json(
                        {
                            "type": "tool_result",
                            "id": resp_id,
                            "toolName": tool_label,
                            "durationMs": duration_ms,
                            "status": status,
                            "resultSummary": summary,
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
                            or turn_state["last_input_transcript_perf"]
                            or turn_state["turn_start_perf"]
                        )
                        if not turn_state["first_audio_sent"] and anchor_perf is not None:
                            ttfa_ms = max(
                                1,
                                int((time.perf_counter() - anchor_perf) * 1000),
                            )
                            turn_state["first_audio_sent"] = True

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
                            }
                        )
                    elif (
                        getattr(part, "text", None)
                        and not getattr(part, "thought", False)
                        and not event.output_transcription
                    ):
                        await safe_send_json(
                            {
                                "type": "transcript",
                                "speaker": "VAK-GMP",
                                "text": part.text,
                                "finished": not bool(event.partial),
                                "languageTag": "HI-EN",
                            }
                        )

                if event.turn_complete:
                    if turn_state["first_audio_sent"]:
                        turn_state["turn_start_perf"] = None
                        turn_state["last_input_transcript_perf"] = None
                        turn_state["last_tool_result_perf"] = None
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

    upstream = asyncio.create_task(upstream_task())
    downstream = asyncio.create_task(downstream_task())

    try:
        done, pending = await asyncio.wait(
            [upstream, downstream],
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
        live_request_queue.close()
        try:
            await websocket.close()
        except Exception:
            pass
