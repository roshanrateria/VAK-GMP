"""FastAPI entrypoint for VAK-GMP Day 1 Google ADK Bidirectional Live backend."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agent import root_agent
from app.config import settings
from app.ws_live import router as ws_live_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("vak_gmp.main")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info(
        "Starting %s | provider=%s | model=%s | agent=%s",
        settings.app_name,
        settings.provider_name,
        settings.gemini_live_model,
        root_agent.name,
    )
    yield
    logger.info("Shutting down %s", settings.app_name)


app = FastAPI(
    title="VAK-GMP Live Spine",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ws_live_router)


@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "app_name": settings.app_name,
        "provider": settings.provider_name,
        "provider_configured": settings.is_provider_configured,
        "model": settings.gemini_live_model,
        "adk_agent": root_agent.name,
        "tools": ["verify_lot_inventory", "check_cleanroom_telemetry"],
    }
