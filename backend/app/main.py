"""FastAPI entrypoint for VAK-GMP Day 2 Policy Gateway, ALCOA+ SQLite Ledger & ADK Live backend."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agent import root_agent
from app.api.rest_batches import router as batches_router
from app.api.rest_benchmarks import router as benchmarks_router
from app.api.rest_connectors import router as connectors_router
from app.api.rest_deviations import router as deviations_router
from app.config import settings
from app.db.database import dispose_database
from app.db.seed import seed_if_empty
from app.ws_live import router as ws_live_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("vak_gmp.main")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await seed_if_empty("B-409")
    logger.info(
        "Starting %s | provider=%s | model=%s | agent=%s | db=%s",
        settings.app_name,
        settings.provider_name,
        settings.gemini_live_model,
        root_agent.name,
        settings.database_url,
    )
    yield
    await dispose_database()
    logger.info("Shutting down %s", settings.app_name)


app = FastAPI(
    title="VAK-GMP Compliance & ADK Live Backend",
    version="0.4.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ws_live_router)
app.include_router(batches_router)
app.include_router(benchmarks_router)
app.include_router(deviations_router)
app.include_router(connectors_router)


@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "app_name": settings.app_name,
        "provider": settings.provider_name,
        "provider_configured": settings.is_provider_configured,
        "model": settings.gemini_live_model,
        "sop_source": settings.sop_source,
        "max_live_session_seconds": settings.max_live_session_seconds,
        "adk_agent": root_agent.name,
        "tools": [
            "verify_lot_inventory",
            "check_cleanroom_telemetry",
            "query_gmp_sop",
            "stage_ebmr_entry",
            "commit_ebmr_entry",
            "trigger_qa_deviation",
        ],
    }
