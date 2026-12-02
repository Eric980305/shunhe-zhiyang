"""Explicit local configuration with shared provider settings and safe defaults."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values

PROJECT_ROOT = Path(__file__).resolve().parents[2]
PROVIDER_SETTINGS = frozenset(
    {
        "LLM_API_KEY",
        "LLM_BASE_URL",
        "LLM_MODEL_ID",
        "LLM_REASONING_EFFORT",
        "LLM_SERVICE_TIER",
        "EMBED_API_KEY",
        "EMBED_BASE_URL",
        "EMBED_MODEL_NAME",
        "QDRANT_URL",
        "QDRANT_API_KEY",
        "QDRANT_VECTOR_SIZE",
    }
)
SERVICE_TIERS = frozenset(
    {"auto", "default", "flex", "scale", "priority", "fast", "ultrafast"}
)


class ConfigurationError(RuntimeError):
    """A safe configuration failure for public responses."""


@dataclass(frozen=True)
class Settings:
    project_root: Path = PROJECT_ROOT
    llm_api_key: str = field(default="", repr=False)
    llm_base_url: str = ""
    llm_model: str = ""
    embedding_api_key: str = field(default="", repr=False)
    embedding_base_url: str = ""
    embedding_model: str = ""
    qdrant_url: str = "http://127.0.0.1:6333"
    qdrant_api_key: str | None = field(default=None, repr=False)
    qdrant_collection: str = "wellness_knowledge_1024"
    vector_size: int = 1024
    allowed_origins: tuple[str, ...] = (
        "https://health.linkwise.site",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    )
    request_timeout_seconds: float = 60.0
    chunk_chars: int = 1400
    chunk_overlap_chars: int = 180
    llm_reasoning_effort: str | None = None
    llm_service_tier: str | None = None
    library_admin_user_id: str = ""
    admin_user_id: str = ""
    wechat_mini_app_id: str = ""
    wechat_mini_app_secret: str = field(default="", repr=False)
    max_answer_tasks: int = 8
    max_pending_answer_tasks: int = 256
    answer_queue_timeout_seconds: int = 1800

    def __post_init__(self) -> None:
        if self.llm_service_tier is not None and self.llm_service_tier not in SERVICE_TIERS:
            raise ConfigurationError("Invalid LLM_SERVICE_TIER configuration.")
        if not 1 <= self.max_answer_tasks <= 32:
            raise ConfigurationError(
                "WELLNESS_MAX_ANSWER_TASKS must be between 1 and 32."
            )
        if not self.max_answer_tasks <= self.max_pending_answer_tasks <= 2048:
            raise ConfigurationError(
                "WELLNESS_MAX_PENDING_ANSWER_TASKS must cover active jobs "
                "and not exceed 2048."
            )
        if not 1 <= self.answer_queue_timeout_seconds <= 86400:
            raise ConfigurationError(
                "WELLNESS_ANSWER_QUEUE_TIMEOUT_SECONDS must be between 1 and 86400."
            )

    def require_model_configuration(self, *, embedding: bool = True) -> None:
        required = (
            (
                ("EMBED_API_KEY", self.embedding_api_key),
                ("EMBED_BASE_URL", self.embedding_base_url),
                ("EMBED_MODEL_NAME", self.embedding_model),
            )
            if embedding
            else (
                ("LLM_API_KEY", self.llm_api_key),
                ("LLM_BASE_URL", self.llm_base_url),
                ("LLM_MODEL_ID", self.llm_model),
            )
        )
        missing = [name for name, value in required if not value]
        if missing:
            raise ConfigurationError(
                "Missing server configuration: " + ", ".join(missing)
            )
        if self.llm_reasoning_effort not in {
            None,
            "none",
            "low",
            "medium",
            "high",
            "xhigh",
            "max",
        }:
            raise ConfigurationError("Invalid LLM_REASONING_EFFORT configuration.")


def _configuration_values(project_root: Path) -> dict[str, str]:
    project_values = dotenv_values(project_root / ".env")
    local = {key: value for key, value in project_values.items() if value is not None}
    selected = os.environ.get("WELLNESS_ENV_FILE", local.get("WELLNESS_ENV_FILE", ""))
    shared: dict[str, str] = {}
    if selected.strip():
        path = Path(selected.strip()).expanduser()
        if not path.is_absolute():
            path = project_root / path
        if not path.is_file():
            raise ConfigurationError("WELLNESS_ENV_FILE is not a readable file.")
        try:
            shared = {
                key: value
                for key, value in dotenv_values(path).items()
                if key in PROVIDER_SETTINGS and value is not None
            }
        except OSError as error:
            raise ConfigurationError(
                "WELLNESS_ENV_FILE is not a readable file."
            ) from error
    # Sharing an AI service must never grant reference-app data or admin access.
    return {**shared, **local, **os.environ}


def load_settings(*, project_root: Path = PROJECT_ROOT) -> Settings:
    values = _configuration_values(project_root)
    key = values.get("LLM_API_KEY", "").strip()
    base = values.get("LLM_BASE_URL", "").strip()
    model = values.get("LLM_MODEL_ID", "").strip()
    try:
        dimension = int(values.get("QDRANT_VECTOR_SIZE", "1024"))
    except ValueError as error:
        raise ConfigurationError("QDRANT_VECTOR_SIZE must be an integer.") from error
    if dimension <= 0:
        raise ConfigurationError("QDRANT_VECTOR_SIZE must be positive.")
    limits = {}
    for name, default in (
        ("WELLNESS_MAX_ANSWER_TASKS", 8),
        ("WELLNESS_MAX_PENDING_ANSWER_TASKS", 256),
        ("WELLNESS_ANSWER_QUEUE_TIMEOUT_SECONDS", 1800),
    ):
        try:
            limits[name] = int(values.get(name, str(default)))
        except ValueError as error:
            raise ConfigurationError(f"{name} must be an integer.") from error
    return Settings(
        project_root=Path(
            values.get("WELLNESS_DATA_ROOT", str(project_root))
        ).expanduser(),
        llm_api_key=key,
        llm_base_url=base,
        llm_model=model,
        llm_service_tier=values.get("LLM_SERVICE_TIER", "").strip().lower() or None,
        embedding_api_key=values.get("EMBED_API_KEY", "").strip() or key,
        embedding_base_url=values.get("EMBED_BASE_URL", "").strip() or base,
        embedding_model=values.get("EMBED_MODEL_NAME", "").strip(),
        qdrant_url=values.get("QDRANT_URL", "http://127.0.0.1:6333").strip(),
        qdrant_api_key=values.get("QDRANT_API_KEY", "").strip() or None,
        qdrant_collection=values.get(
            "WELLNESS_QDRANT_COLLECTION", f"wellness_knowledge_{dimension}"
        ),
        vector_size=dimension,
        allowed_origins=tuple(
            value.strip()
            for value in values.get(
                "WELLNESS_CORS_ORIGINS", ",".join(Settings().allowed_origins)
            ).split(",")
            if value.strip()
        ),
        llm_reasoning_effort=values.get(
            "LLM_REASONING_EFFORT", "low" if model == "gpt-5.6-sol" else ""
        ).strip()
        or None,
        library_admin_user_id=values.get("WELLNESS_LIBRARY_ADMIN_USER_ID", "").strip(),
        admin_user_id=values.get("WELLNESS_ADMIN_USER_ID", "").strip(),
        wechat_mini_app_id=values.get("WELLNESS_WECHAT_MINI_APP_ID", "").strip(),
        wechat_mini_app_secret=values.get(
            "WELLNESS_WECHAT_MINI_APP_SECRET", ""
        ).strip(),
        max_answer_tasks=limits["WELLNESS_MAX_ANSWER_TASKS"],
        max_pending_answer_tasks=limits["WELLNESS_MAX_PENDING_ANSWER_TASKS"],
        answer_queue_timeout_seconds=limits["WELLNESS_ANSWER_QUEUE_TIMEOUT_SECONDS"],
    )
