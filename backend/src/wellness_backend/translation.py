"""Local display translation; original conversations and RAG evidence are immutable."""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any
from uuid import uuid4

import httpx

MAX_CHARACTERS = 120_000
MAX_FRAGMENTS = 2_000
MAX_RESPONSE_BYTES = 100_000
FAILURE_NOTICE = "Translation unavailable. Original text retained."
# Keep evidence references, URLs and numeric values byte-identical.
PROTECTED = re.compile(r"(https?://\S+|\[(?:S)?\d+\]|[0-9]+(?:[.,:/-][0-9]+)*(?:%|‰)?)")
CJK = re.compile(r"[\u3400-\u9fff]")
EDGE_PUNCTUATION = " \t\r\n。！？!?.,，；;：:、…\"'“”‘’（）()"
Checkpoint = Callable[[], Awaitable[None]]
Translator = Callable[[list[str], str, Checkpoint], Awaitable[list[str]]]


class TranslationError(Exception):
    """Never expose upstream errors or consultation content."""


def fragments(text: str) -> list[str]:
    """Adapt deepresearch's bounded text strategy without its report/storage layer."""
    parts = []
    for part in PROTECTED.split(text):
        if PROTECTED.fullmatch(part):
            parts.append(part)
            continue
        while len(part) > 500:
            cuts = list(re.finditer(r"[。！？.!?\s]", part[:500]))
            end = cuts[-1].end() if cuts and cuts[-1].end() > 250 else 500
            parts.append(part[:end])
            part = part[end:]
        if part:
            parts.append(part)
    result = []
    for part in parts:
        core = part.strip(EDGE_PUNCTUATION)
        if not core or PROTECTED.fullmatch(part):
            result.append(part)
            continue
        # Isolated leading punctuation can provoke hallucinated translations.
        start = len(part) - len(part.lstrip(EDGE_PUNCTUATION))
        end = len(part.rstrip(EDGE_PUNCTUATION))
        result.extend(value for value in (part[:start], core, part[end:]) if value)
    return result


def source_fingerprint(messages: list[dict[str, Any]]) -> str:
    content = [(item["id"], item["content"]) for item in messages]
    return hashlib.sha256(json.dumps(content, ensure_ascii=False).encode()).hexdigest()


async def translate_texts(
    texts: list[str], locale: str, checkpoint: Checkpoint
) -> list[str]:
    parts = [fragments(text) for text in texts]
    target = {"en-US": "en", "zh-CN": "zh-Hans"}[locale]
    source = {"en": "zh-Hans", "zh-Hans": "en"}[target]
    # Bilingual en/zh contract: batch auto-detection mislabels mixed-language lists.
    pending = list(
        dict.fromkeys(
            part
            for values in parts
            for part in values
            if not PROTECTED.fullmatch(part)
            and any(char.isalpha() for char in part)
            and bool(CJK.search(part)) == (source == "zh-Hans")
        )
    )
    translations: dict[str, str] = {}
    try:
        async with httpx.AsyncClient(
            timeout=30, trust_env=False, follow_redirects=False
        ) as client:
            for offset in range(0, len(pending), 16):
                await checkpoint()
                batch = pending[offset : offset + 16]
                async with client.stream(
                    "POST",
                    "http://127.0.0.1:5014/translate",
                    json={
                        "q": batch,
                        "source": source,
                        "target": target,
                        "format": "text",
                    },
                ) as response:
                    response.raise_for_status()
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body.extend(chunk)
                        if len(body) > MAX_RESPONSE_BYTES:
                            raise TranslationError(FAILURE_NOTICE)
                result = json.loads(body).get("translatedText")
                if (
                    not isinstance(result, list)
                    or len(result) != len(batch)
                    or any(
                        not isinstance(value, str)
                        or not value.strip()
                        or len(value) > 4000
                        for value in result
                    )
                ):
                    raise TranslationError(FAILURE_NOTICE)
                await checkpoint()
                translations.update(zip(batch, result, strict=True))
    except (httpx.HTTPError, ValueError, AttributeError) as error:
        raise TranslationError(FAILURE_NOTICE) from error
    return [
        "".join(translations.get(part, part) for part in values) for values in parts
    ]


@dataclass
class TranslationJob:
    id: str
    owner: str
    conversation: str
    locale: str
    source: str
    state: str = "queued"
    messages: list[dict[str, str]] = field(default_factory=list)
    error: str | None = None
    task: asyncio.Task | None = None
    expiry: asyncio.TimerHandle | None = None

    def payload(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "locale": self.locale,
            "state": self.state,
            "pollAfterMs": 1500,
            "messages": self.messages,
            "error": self.error,
        }


class TranslationJobs:
    """One-worker API memory only; translations never occupy answer-pool threads."""

    def __init__(self, translator: Translator = translate_texts) -> None:
        self.translator = translator
        self.jobs: dict[str, TranslationJob] = {}
        self.semaphore = asyncio.Semaphore(1)

    def discard(self, owner: str, conversation: str | None = None) -> None:
        for job in list(self.jobs.values()):
            if job.owner == owner and (
                conversation is None or conversation == job.conversation
            ):
                self._drop(job.id)

    def _drop(self, identifier: str) -> None:
        if job := self.jobs.pop(identifier, None):
            if job.task:
                job.task.cancel()
            if job.expiry:
                job.expiry.cancel()

    async def start(
        self,
        owner: str,
        conversation: str,
        locale: str,
        messages: list[dict[str, Any]],
        checkpoint: Checkpoint,
    ) -> TranslationJob:
        texts = [item["content"] for item in messages]
        if (
            sum(map(len, texts)) > MAX_CHARACTERS
            or sum(len(fragments(text)) for text in texts) > MAX_FRAGMENTS
        ):
            raise OverflowError("Conversation exceeds local translation limits.")
        source = source_fingerprint(messages)
        for job in list(self.jobs.values()):
            if (job.owner, job.conversation, job.locale, job.source) == (
                owner,
                conversation,
                locale,
                source,
            ):
                if job.state != "failed":
                    return job
                self._drop(job.id)
        if sum(job.state in {"queued", "running"} for job in self.jobs.values()) >= 4:
            raise BlockingIOError("Local translator is busy. Try again later.")
        completed = [job for job in self.jobs.values() if job.task is None]
        for job in completed[: max(0, len(completed) - 31)]:
            self._drop(job.id)
        job = TranslationJob(str(uuid4()), owner, conversation, locale, source)
        self.jobs[job.id] = job
        job.task = asyncio.create_task(self._run(job, messages, checkpoint))
        return job

    async def _run(
        self,
        job: TranslationJob,
        messages: list[dict[str, Any]],
        checkpoint: Checkpoint,
    ) -> None:
        try:
            async with asyncio.timeout(180):
                await checkpoint()
                async with self.semaphore:
                    await checkpoint()
                    job.state = "running"
                    result = await self.translator(
                        [item["content"] for item in messages], job.locale, checkpoint
                    )
                    if (
                        len(result) != len(messages)
                        or any(
                            not isinstance(value, str)
                            or len(value) > MAX_CHARACTERS * 4
                            for value in result
                        )
                        or sum(map(len, result)) > MAX_CHARACTERS * 4
                    ):
                        raise TranslationError(FAILURE_NOTICE)
                    await checkpoint()
                    job.messages = [
                        {"id": item["id"], "content": content}
                        for item, content in zip(messages, result, strict=True)
                    ]
                    job.state = "complete"
        except asyncio.CancelledError:
            raise
        except Exception:
            job.state = "failed"
            job.error = FAILURE_NOTICE
        finally:
            job.task = None
            if job.id in self.jobs:
                job.expiry = asyncio.get_running_loop().call_later(
                    600, self._drop, job.id
                )

    def get(
        self, identifier: str, owner: str, conversation: str, source: str
    ) -> TranslationJob:
        job = self.jobs.get(identifier)
        if not job or (job.owner, job.conversation) != (owner, conversation):
            raise LookupError("Translation not found.")
        if job.source != source:
            self._drop(identifier)
            raise LookupError("Translation source changed.")
        return job

    async def close(self) -> None:
        tasks = [job.task for job in self.jobs.values() if job.task]
        for identifier in list(self.jobs):
            self._drop(identifier)
        await asyncio.gather(*tasks, return_exceptions=True)
