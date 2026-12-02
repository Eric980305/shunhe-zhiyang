"""Explicit schemas for the new authenticated API."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .contracts import ExpertId, Locale


class ApiModel(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True, serialize_by_alias=True, extra="forbid"
    )


class ChatRequest(ApiModel):
    conversation_id: UUID | None = Field(default=None, alias="conversationId")
    turn_id: UUID | None = Field(default=None, alias="turnId")
    quoted_message_id: str | None = Field(
        default=None,
        alias="quotedMessageId",
        strict=True,
        pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(user|assistant)$",
    )
    expert_id: ExpertId = Field(default=ExpertId.INTEGRATIVE, alias="expertId")
    knowledge_base_id: str | None = Field(
        default=None, alias="knowledgeBaseId", min_length=1, max_length=80
    )
    skill_id: str | None = Field(
        default=None, alias="skillId", min_length=1, max_length=80
    )
    question: str = Field(min_length=1, max_length=4000)
    image_ids: list[UUID] = Field(default_factory=list, alias="imageIds", max_length=3)

    @field_validator("image_ids")
    @classmethod
    def unique_images(cls, value: list[UUID]) -> list[UUID]:
        if len(value) != len(set(value)):
            raise ValueError("Image IDs must be unique.")
        return value

    deep_search: bool = Field(default=True, alias="deepSearch", strict=True)

    @field_validator("deep_search")
    @classmethod
    def require_deep_search(cls, value: bool) -> bool:
        # Legacy false values cannot disable the product's retrieval budget.
        return True

    locale: Locale = Locale.ZH_CN

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Question must contain text.")
        return value.strip()


class CreateKnowledgeBase(ApiModel):
    name: str = Field(min_length=1, max_length=80)
    expert_ids: list[ExpertId] = Field(
        default_factory=list, alias="expertIds", max_length=3
    )


class Credentials(ApiModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=1, max_length=1024)


class PrivacyConsent(ApiModel):
    save_consultations: bool = Field(alias="saveConsultations", strict=True)


class HealthMemoryUpdate(ApiModel):
    instruction: str = Field(strict=True, min_length=1, max_length=2000)
    revision: int = Field(strict=True, ge=0)
    locale: Locale = Locale.ZH_CN

    @field_validator("instruction")
    @classmethod
    def validate_notes(cls, value: str) -> str:
        if any(
            (ord(char) < 32 and char not in "\n\t") or 127 <= ord(char) <= 159
            for char in value
        ):
            raise ValueError("Notes must not contain control characters.")
        if not value.strip():
            raise ValueError("An update instruction is required.")
        return value.strip()


class WeChatCode(ApiModel):
    code: str = Field(strict=True, min_length=1, max_length=128, pattern=r"^[\w-]+$")


class ProfileUpdate(ApiModel):
    nickname: str = Field(strict=True, max_length=32)

    @field_validator("nickname")
    @classmethod
    def validate_nickname(cls, value: str) -> str:
        if any(ord(char) < 32 or 127 <= ord(char) <= 159 for char in value):
            raise ValueError("Nickname must not contain control characters.")
        return value.strip()


class GenderUpdate(ApiModel):
    gender: Literal["male", "female"]


class BirthDateInput(ApiModel):
    calendar: Literal["solar", "lunar"]
    year: int = Field(strict=True, ge=1900, le=2100)
    month: int = Field(strict=True, ge=1, le=12)
    day: int = Field(strict=True, ge=1, le=31)
    is_leap_month: bool = Field(alias="isLeapMonth", strict=True)
    gender: Literal["male", "female", "unspecified"] = "unspecified"


class TranslationRequest(ApiModel):
    locale: Locale
