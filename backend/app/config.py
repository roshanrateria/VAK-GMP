"""Configuration for VAK-GMP Day 1 Google ADK Live backend."""

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    """Application settings loaded from backend/.env and environment variables."""

    model_config = SettingsConfigDict(
        env_file=_ENV_PATH,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    google_genai_use_vertexai: bool = True
    google_cloud_project: str = ""
    google_cloud_location: str = "us-central1"
    google_application_credentials: str = ""
    google_api_key: str = ""

    gemini_live_model: str = "gemini-live-2.5-flash-native-audio"
    gemini_vision_model: str = "gemini-2.5-flash"
    gemini_live_voice: str = "Aoede"
    enable_proactive_audio: bool = False

    host: str = "0.0.0.0"
    port: int = 8000
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    frontend_origin: str = ""
    cors_origin_regex: str = r"^https://.*\.run\.app$"
    max_live_session_seconds: int = 300
    app_name: str = "vak_gmp_live"
    database_url: str = "sqlite+aiosqlite:///./vak_gmp.db"
    vertex_datastore_id: str = ""
    vertex_search_location: str = "global"
    qa_signing_private_key_pem: str = ""
    qa_demo_pin: str = "4029"

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        extra = self.frontend_origin.strip()
        if extra and extra not in origins:
            origins.append(extra)
        return origins

    @property
    def sop_source(self) -> str:
        if self.vertex_datastore_id.strip() and self.google_cloud_project.strip():
            return "vertex_ai_search"
        return "local_sop_index"

    @property
    def provider_name(self) -> str:
        return "vertex_ai" if self.google_genai_use_vertexai else "ai_studio"

    @property
    def is_provider_configured(self) -> bool:
        if self.google_genai_use_vertexai:
            return bool(self.google_cloud_project.strip())
        return bool(self.google_api_key.strip())

    def apply_genai_env(self) -> None:
        """Export resolved GenAI / ADK provider variables to process environment."""
        os.environ["GOOGLE_GENAI_USE_VERTEXAI"] = (
            "TRUE" if self.google_genai_use_vertexai else "FALSE"
        )
        if self.google_genai_use_vertexai:
            if self.google_cloud_project:
                os.environ["GOOGLE_CLOUD_PROJECT"] = self.google_cloud_project
            if self.google_cloud_location:
                os.environ["GOOGLE_CLOUD_LOCATION"] = self.google_cloud_location
            if self.google_application_credentials:
                os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = (
                    self.google_application_credentials
                )
        else:
            if self.google_api_key:
                os.environ["GOOGLE_API_KEY"] = self.google_api_key


settings = Settings()
settings.apply_genai_env()
