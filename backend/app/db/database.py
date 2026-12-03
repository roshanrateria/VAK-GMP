"""Async SQLAlchemy engine and session management for VAK-GMP."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.config import settings


class Base(DeclarativeBase):
    """Declarative base for VAK-GMP ORM models."""


_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None
_current_url: str = settings.database_url


def configure_database(database_url: str) -> None:
    """Configure (or reconfigure for tests) the async engine and session factory."""
    global _engine, _session_factory, _current_url
    _current_url = database_url
    _engine = create_async_engine(database_url, echo=False, future=True)
    _session_factory = async_sessionmaker(
        bind=_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )


def get_engine() -> AsyncEngine:
    if _engine is None:
        configure_database(_current_url)
    assert _engine is not None
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    if _session_factory is None:
        configure_database(_current_url)
    assert _session_factory is not None
    return _session_factory


async def dispose_database() -> None:
    """Dispose current async engine cleanly (useful between tests)."""
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _session_factory = None


_QA_DEVIATION_DAY3_COLUMNS: tuple[tuple[str, str], ...] = (
    ("operator_id", "VARCHAR(32)"),
    ("signature_hex", "VARCHAR(256)"),
    ("public_key_fingerprint", "VARCHAR(64)"),
    ("signed_at_utc", "VARCHAR(64)"),
    ("signoff_duration_s", "FLOAT"),
    ("signing_payload_json", "TEXT"),
)


async def init_db() -> None:
    """Create all SQLAlchemy tables if they do not exist and apply Day 3 SQLite migrations."""
    import app.db.models  # noqa: F401  Ensure ORM models are registered on Base.metadata

    engine = get_engine()
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        res = await conn.execute(text("PRAGMA table_info(qa_deviations)"))
        existing_cols = {row[1] for row in res.fetchall()}
        for col_name, col_type in _QA_DEVIATION_DAY3_COLUMNS:
            if col_name not in existing_cols:
                await conn.execute(
                    text(f"ALTER TABLE qa_deviations ADD COLUMN {col_name} {col_type}")
                )


@asynccontextmanager
async def db_session() -> AsyncIterator[AsyncSession]:
    """Context manager yielding an AsyncSession for tools, connectors, and callbacks."""
    factory = get_session_factory()
    async with factory() as session:
        yield session


async def get_db_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding an AsyncSession."""
    factory = get_session_factory()
    async with factory() as session:
        yield session
