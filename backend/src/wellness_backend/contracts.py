"""Public API contracts for the wellness service."""

from __future__ import annotations

from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class ExpertId(StrEnum):
    """Stable identifiers used by clients to select an expert."""

    INTEGRATIVE = "integrative"
    HEALING = "healing"
    FRONTIER = "frontier"


class Locale(StrEnum):
    """Locales supported by the initial API contract."""

    ZH_CN = "zh-CN"
    EN_US = "en-US"


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: Literal["wellness-backend"]
    version: str


class Expert(BaseModel):
    id: ExpertId
    name: str
    specialty: str
    skill_id: str = Field(default="nihaixia", serialization_alias="skillId")
    available: bool = True


class ExpertListResponse(BaseModel):
    experts: tuple[Expert, ...]


class ConsultationRequest(BaseModel):
    expert_id: ExpertId
    message: Annotated[str, Field(min_length=1, max_length=2000)]
    locale: Locale = Locale.ZH_CN

    @field_validator("message")
    @classmethod
    def message_must_contain_text(cls, value: str) -> str:
        message = value.strip()
        if not message:
            raise ValueError("message must contain non-whitespace characters")
        return message


class ConsultationResponse(BaseModel):
    consultation_id: UUID
    expert_id: ExpertId
    reply: str
    disclaimer: str
    mode: Literal["placeholder"]
