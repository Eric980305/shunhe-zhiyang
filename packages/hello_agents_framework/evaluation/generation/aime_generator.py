"""AIME-style problem generation with validation and resumable persistence."""

from __future__ import annotations

import json
import random
import re
import time
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ...agents import SimpleAgent
from ...core.llm import HelloAgentsLLM
from ..benchmarks.aime import DEFAULT_DATA_DIR, AIMEDataset, AIMESample
from ..evaluators.artifacts import atomic_write_json, atomic_write_text

DEFAULT_GENERATED_DIR = (
    Path(__file__).resolve().parents[3]
    / "examples"
    / "chapter12_evaluation"
    / "data_generation"
    / "generated_data"
)
GENERATION_SCHEMA_VERSION = "aime-generated.v1"
JSON_FENCE_PATTERN = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)
LATEX_BACKSLASH_PATTERN = re.compile(r"(?<!\\)\\(?=[A-Za-z])")
RETRYABLE_STATUS_CODES = {408, 409, 429, 500, 502, 503, 504}

GENERATION_PROMPT = """You are a professional mathematics competition problem designer.

{reference_block}
AIME problem requirements:
1. The answer is one integer from 0 to 999.
2. Use Algebra, Geometry, Number Theory, Combinatorics, or Probability.
3. Require multi-step reasoning without advanced theory.
4. Target the local teaching difficulty of approximately AIME problems 6-9.
5. Create a problem that is substantively different from the reference.

Return only one JSON object. Escape every LaTeX backslash for JSON.
{{
  "problem": "Problem statement in English",
  "answer": 123,
  "solution": "Detailed solution in English",
  "topic": "Algebra"
}}
"""


class AIMEGenerator:
    """Generate validated AIME-style problem packages."""

    def __init__(
        self,
        llm: HelloAgentsLLM | None = None,
        *,
        delay_seconds: float = 1.0,
        use_reference_examples: bool = True,
        reference_dataset: str | AIMEDataset = "TianHongZXY/aime-1983-2025",
        reference_data_dir: str | Path = DEFAULT_DATA_DIR,
        seed: int = 42,
        max_retries: int = 2,
        retry_base_seconds: float = 1.0,
        max_generation_attempts: int = 3,
    ) -> None:
        if delay_seconds < 0 or retry_base_seconds < 0:
            raise ValueError("generation delays must be non-negative.")
        if max_retries < 0 or max_generation_attempts < 1:
            raise ValueError("retry counts must be non-negative and attempts positive.")
        self.llm = llm or HelloAgentsLLM()
        self.agent = SimpleAgent(
            name="AIME Generator",
            llm=self.llm,
            system_prompt=(
                "You design rigorous AIME-style mathematics problems and return "
                "strict JSON only."
            ),
            enable_tool_calling=False,
        )
        self.delay_seconds = delay_seconds
        self.max_retries = max_retries
        self.retry_base_seconds = retry_base_seconds
        self.max_generation_attempts = max_generation_attempts
        self._random = random.Random(seed)
        self._last_call_time: float | None = None
        self._seen_problems: set[str] = set()
        self.reference_dataset_name = (
            reference_dataset.dataset_name
            if isinstance(reference_dataset, AIMEDataset)
            else reference_dataset
        )

        if not use_reference_examples:
            self.reference_examples: list[AIMESample] = []
        else:
            dataset = (
                reference_dataset
                if isinstance(reference_dataset, AIMEDataset)
                else AIMEDataset(
                    dataset_name=reference_dataset,
                    data_dir=reference_data_dir,
                )
            )
            self.reference_examples = dataset.load()

    def generate_single(self, sample_id: str) -> AIMESample:
        if not isinstance(sample_id, str) or not sample_id.strip():
            raise ValueError("sample_id must be a non-empty string.")
        reference = (
            self._random.choice(self.reference_examples)
            if self.reference_examples
            else None
        )
        prompt = self._build_prompt(reference)
        last_error: Exception | None = None
        for _ in range(self.max_generation_attempts):
            try:
                response = self._invoke_with_retry(prompt)
                sample = self._parse_response(
                    response,
                    sample_id=sample_id,
                    reference_id=reference.id if reference else None,
                )
                normalized_problem = self._normalize_problem(sample.problem)
                if normalized_problem in self._seen_problems:
                    raise ValueError("generated problem duplicates an accepted problem.")
                if reference is not None:
                    if normalized_problem == self._normalize_problem(reference.problem):
                        raise ValueError("generated problem duplicates its reference.")
                    if sample.answer == reference.answer:
                        raise ValueError("generated answer must differ from its reference.")
                self._seen_problems.add(normalized_problem)
                return sample
            except (json.JSONDecodeError, TypeError, ValueError) as exc:
                last_error = exc
        raise RuntimeError(
            f"failed to produce a valid AIME problem after "
            f"{self.max_generation_attempts} attempts: {last_error}"
        ) from last_error

    def generate_and_save(
        self,
        num_problems: int = 30,
        output_dir: str | Path = DEFAULT_GENERATED_DIR,
        *,
        progress_callback: Callable[[int, int, AIMESample], None] | None = None,
    ) -> dict[str, Any]:
        if type(num_problems) is not int or num_problems < 1:
            raise ValueError("num_problems must be a positive integer.")
        directory = Path(output_dir)
        directory.mkdir(parents=True, exist_ok=True)
        checkpoint_path = directory / "checkpoint.json"
        model = str(getattr(self.llm, "model", "unknown"))
        records = self._load_checkpoint(
            checkpoint_path,
            num_problems,
            model,
            self.reference_dataset_name,
        )
        self._seen_problems.update(
            self._normalize_problem(str(record["problem"])) for record in records
        )

        for index in range(len(records), num_problems):
            sample = self.generate_single(f"generated-{index + 1:04d}")
            records.append(self._to_record(sample))
            atomic_write_json(
                checkpoint_path,
                {
                    "schema_version": GENERATION_SCHEMA_VERSION,
                    "target_count": num_problems,
                    "model": model,
                    "reference_dataset": self.reference_dataset_name,
                    "problems": records,
                },
            )
            if progress_callback is not None:
                progress_callback(index + 1, num_problems, sample)

        generated_at = datetime.now(UTC)
        timestamp = generated_at.strftime("%Y%m%d_%H%M%S_%f")
        payload = {
            "schema_version": GENERATION_SCHEMA_VERSION,
            "generated_at": generated_at.isoformat(),
            "model": model,
            "reference_dataset": self.reference_dataset_name,
            "problems": records,
        }
        data_file = atomic_write_json(
            directory / f"aime_generated_{timestamp}.json",
            payload,
        )
        topic_counts = Counter(str(record["topic"]) for record in records)
        report = "\n".join(
            [
                "# AIME Generation Report",
                "",
                f"- Generated problems: {len(records)}",
                f"- Model: {model}",
                f"- Reference dataset: {self.reference_dataset_name}",
                f"- Generated at: {generated_at.isoformat()}",
                "",
                "## Topic Distribution",
                "",
                *(
                    f"- {topic}: {count}"
                    for topic, count in sorted(topic_counts.items())
                ),
                "",
            ]
        )
        report_file = atomic_write_text(
            directory / f"generation_report_{timestamp}.md",
            report,
        )
        checkpoint_path.unlink(missing_ok=True)
        return {
            "data_file": data_file,
            "report_file": report_file,
            "total_problems": len(records),
        }

    def _invoke_with_retry(self, prompt: str) -> str:
        for attempt in range(self.max_retries + 1):
            self._pace_request()
            self.agent.clear_history()
            try:
                response = self.agent.run(prompt)
                self._last_call_time = time.monotonic()
                return response
            except Exception as exc:
                self._last_call_time = time.monotonic()
                if attempt >= self.max_retries or not self._is_retryable(exc):
                    raise
                time.sleep(self.retry_base_seconds * (2**attempt))
            finally:
                self.agent.clear_history()
        raise AssertionError("retry loop must return or raise.")

    def _pace_request(self) -> None:
        if self._last_call_time is None:
            return
        remaining = self.delay_seconds - (time.monotonic() - self._last_call_time)
        if remaining > 0:
            time.sleep(remaining)

    @staticmethod
    def _is_retryable(error: Exception) -> bool:
        if isinstance(error, (ConnectionError, TimeoutError)):
            return True
        return getattr(error, "status_code", None) in RETRYABLE_STATUS_CODES

    @staticmethod
    def _build_prompt(reference: AIMESample | None) -> str:
        reference_block = ""
        if reference is not None:
            reference_block = (
                "Reference example for style only; do not copy it:\n"
                f"Problem: {reference.problem}\nAnswer: {reference.answer}\n"
            )
        return GENERATION_PROMPT.format(reference_block=reference_block)

    @staticmethod
    def _parse_response(
        response: str,
        *,
        sample_id: str,
        reference_id: str | None,
    ) -> AIMESample:
        if not isinstance(response, str) or not response.strip():
            raise ValueError("generator response must be a non-empty string.")
        fence = JSON_FENCE_PATTERN.search(response)
        json_text = fence.group(1).strip() if fence else response.strip()
        repaired = LATEX_BACKSLASH_PATTERN.sub(lambda _: r"\\", json_text)
        payload = json.loads(repaired)
        if not isinstance(payload, dict) or set(payload) != {
            "problem",
            "answer",
            "solution",
            "topic",
        }:
            raise ValueError("generator response has an invalid schema.")
        if isinstance(payload["answer"], bool) or not isinstance(
            payload["answer"], int | str
        ):
            raise TypeError("generated answer must be an integer from 0 to 999.")
        sample = AIMESample.from_record(
            {
                "id": sample_id,
                **payload,
                "reference_id": reference_id,
            }
        )
        sample.require_generated_package()
        return sample

    @staticmethod
    def _load_checkpoint(
        path: Path,
        target_count: int,
        model: str,
        reference_dataset: str,
    ) -> list[dict[str, Any]]:
        if not path.is_file():
            return []
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError("generation checkpoint is invalid JSON.") from exc
        if not isinstance(payload, dict) or payload.get("schema_version") != (
            GENERATION_SCHEMA_VERSION
        ):
            raise ValueError("generation checkpoint has an incompatible schema.")
        if payload.get("target_count") != target_count:
            raise ValueError("generation checkpoint target does not match num_problems.")
        if payload.get("model") != model:
            raise ValueError("generation checkpoint model does not match this run.")
        if payload.get("reference_dataset") != reference_dataset:
            raise ValueError("generation checkpoint reference dataset does not match.")
        records = payload.get("problems")
        if not isinstance(records, list):
            raise TypeError("generation checkpoint requires a problems array.")
        if not all(isinstance(record, dict) for record in records):
            raise TypeError("generation checkpoint contains an invalid problem.")
        dataset = AIMEDataset.from_records(records)
        for sample in dataset:
            sample.require_generated_package()
        if len(records) > target_count:
            raise ValueError("generation checkpoint exceeds the target count.")
        return records

    @staticmethod
    def _to_record(sample: AIMESample) -> dict[str, str]:
        sample.require_generated_package()
        record = {
            "id": sample.id,
            "problem": sample.problem,
            "answer": sample.answer,
            "solution": sample.solution or "",
            "topic": sample.topic or "",
        }
        if sample.reference_id is not None:
            record["reference_id"] = sample.reference_id
        return record

    @staticmethod
    def _normalize_problem(problem: str) -> str:
        return " ".join(problem.casefold().split())


__all__ = ["GENERATION_PROMPT", "AIMEGenerator"]
