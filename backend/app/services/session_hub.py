"""Registry mapping batch_id -> active WebSockets & ADK LiveRequestQueues for live push."""

import asyncio
from dataclasses import dataclass
import logging
from typing import Any

from fastapi import WebSocket
from google.adk.agents import LiveRequestQueue
from google.genai import types

logger = logging.getLogger("vak_gmp.session_hub")


@dataclass
class LiveSessionHandle:
    session_id: str
    batch_id: str
    websocket: WebSocket
    live_request_queue: LiveRequestQueue


class SessionHub:
    """Thread/task-safe in-memory hub of active WebSocket + ADK LiveRequestQueue sessions."""

    def __init__(self) -> None:
        self._by_batch: dict[str, dict[str, LiveSessionHandle]] = {}
        self._lock = asyncio.Lock()

    async def register(
        self,
        *,
        batch_id: str,
        session_id: str,
        websocket: WebSocket,
        live_request_queue: LiveRequestQueue,
    ) -> None:
        async with self._lock:
            bucket = self._by_batch.setdefault(batch_id, {})
            bucket[session_id] = LiveSessionHandle(
                session_id=session_id,
                batch_id=batch_id,
                websocket=websocket,
                live_request_queue=live_request_queue,
            )

    async def unregister(self, *, batch_id: str, session_id: str) -> None:
        async with self._lock:
            bucket = self._by_batch.get(batch_id)
            if not bucket:
                return
            bucket.pop(session_id, None)
            if not bucket:
                self._by_batch.pop(batch_id, None)

    async def _handles_for(self, batch_id: str) -> list[LiveSessionHandle]:
        async with self._lock:
            return list(self._by_batch.get(batch_id, {}).values())

    async def broadcast(self, batch_id: str, event: dict[str, Any]) -> int:
        """Broadcast a JSON event to all active WebSocket clients for batch_id."""
        handles = await self._handles_for(batch_id)
        delivered = 0
        for handle in handles:
            try:
                await handle.websocket.send_json(event)
                delivered += 1
            except Exception:
                logger.debug(
                    "Dropping stale WS delivery for session=%s batch=%s",
                    handle.session_id,
                    batch_id,
                )
        return delivered

    async def inject_system_notice(self, batch_id: str, notice_text: str) -> int:
        """Inject a system notice into active ADK LiveRequestQueues so Gemini speaks immediately."""
        handles = await self._handles_for(batch_id)
        injected = 0
        for handle in handles:
            try:
                handle.live_request_queue.send_content(
                    types.Content(
                        role="user",
                        parts=[types.Part.from_text(text=f"[SYSTEM QA NOTICE] {notice_text}")],
                    )
                )
                injected += 1
            except Exception:
                logger.debug(
                    "Failed to inject notice into queue for session=%s batch=%s",
                    handle.session_id,
                    batch_id,
                )
        return injected


session_hub = SessionHub()
