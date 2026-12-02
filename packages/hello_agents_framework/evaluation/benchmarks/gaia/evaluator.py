"""Deterministic evaluator for precomputed GAIA answers."""

from __future__ import annotations

import json
import re
import time
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .dataset import GAIADataset
from .metrics import compute_gaia_metrics
from .quasi_exact_match import quasi_exact_match

FINAL_ANSWER_MARKER = re.compile(r"FINAL\s+ANSWER\s*:\s*", re.IGNORECASE)


def _annotator_steps(metadata: dict[str, Any] | None) -> float | None:
    if not metadata:
        return None
    value = metadata.get("Number of steps")
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


class GAIAEvaluator:
    def __init__(self, dataset: GAIADataset, level: int | None = None) -> None:
        if level is not None and (type(level) is not int or level not in {1, 2, 3}):
            raise ValueError("GAIA evaluator level must be 1, 2, 3, or None.")
        if level is not None and dataset.level is not None and level != dataset.level:
            raise ValueError("evaluator level must match the dataset level.")
        self.dataset = dataset
        self.level = level if level is not None else dataset.level

    def evaluate(
        self,
        target: Mapping[str, str] | Any,
        max_samples: int | None = None,
    ) -> dict[str, Any]:
        """Score precomputed answers or run an Agent over selected samples."""
        if not isinstance(target, Mapping):
            return self.evaluate_agent(target, max_samples=max_samples)
        if max_samples is not None:
            raise ValueError("max_samples is only valid for Agent evaluation.")

        samples = self._selected_samples()
        unknown_ids = sorted(set(target) - {sample.id for sample in samples})
        if unknown_ids:
            raise ValueError(f"answers contain unknown sample ids: {unknown_ids!r}.")
        details: list[dict[str, Any]] = []
        for sample in samples:
            if sample.final_answer is None:
                raise ValueError(
                    f"GAIA sample {sample.id!r} has no public final answer and cannot "
                    "be scored locally. Use validation for local evaluation."
                )
            predicted = target.get(sample.id, "")
            if not isinstance(predicted, str):
                raise TypeError(f"answer for {sample.id!r} must be a string.")
            details.append(
                {
                    "sample_id": sample.id,
                    "level": sample.level,
                    "predicted_answer": predicted,
                    "expected_answer": sample.final_answer,
                    "is_correct": quasi_exact_match(predicted, sample.final_answer),
                    "annotator_steps": _annotator_steps(sample.annotator_metadata),
                }
            )
        metrics = compute_gaia_metrics(details)
        return {
            "benchmark": "GAIA",
            **metrics,
            "exact_matches": metrics["correct_samples"],
            "scored": True,
            "details": details,
        }

    def evaluate_agent(
        self,
        agent: Any,
        max_samples: int | None = None,
    ) -> dict[str, Any]:
        """Run isolated GAIA questions through an Agent and score public answers."""
        if not callable(getattr(agent, "run", None)):
            raise TypeError("agent must provide a callable run(prompt) method.")
        if max_samples is not None and max_samples <= 0:
            raise ValueError("max_samples must be positive or None.")

        samples = self._selected_samples()
        if max_samples is not None:
            samples = samples[:max_samples]
        details = [self._evaluate_sample(agent, sample) for sample in samples]
        scored = all(detail["is_correct"] is not None for detail in details)
        if scored:
            metrics = compute_gaia_metrics(details)
            exact_matches: int | None = metrics["correct_samples"]
            exact_match_rate: float | None = metrics["exact_match_rate"]
        else:
            metrics = {
                "total_samples": len(details),
                "correct_samples": None,
                "accuracy": None,
                "exact_match_rate": None,
                "level_metrics": {},
                "diagnostics": {},
            }
            exact_matches = None
            exact_match_rate = None
        return {
            "benchmark": "GAIA",
            "agent_name": getattr(agent, "name", "Unknown"),
            **metrics,
            "exact_matches": exact_matches,
            "exact_match_rate": exact_match_rate,
            "scored": scored,
            "details": details,
        }

    def export_to_gaia_format(
        self,
        results: Mapping[str, Any],
        output_path: str | Path,
        *,
        include_reasoning: bool = True,
    ) -> Path:
        """Write official GAIA JSONL without questions or ground truth."""
        if not isinstance(include_reasoning, bool):
            raise TypeError("include_reasoning must be a boolean.")
        target = Path(output_path).expanduser().resolve()
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("w", encoding="utf-8") as output:
            for detail in results.get("details", []):
                record = {
                    "task_id": detail.get("sample_id", ""),
                    "model_answer": detail.get("predicted_answer", ""),
                }
                if include_reasoning:
                    record["reasoning_trace"] = detail.get(
                        "reasoning_trace", detail.get("response", "")
                    )
                output.write(json.dumps(record, ensure_ascii=False) + "\n")
        return target

    def _selected_samples(self) -> list[Any]:
        return [
            sample
            for sample in self.dataset
            if self.level is None or sample.level == self.level
        ]

    def _evaluate_sample(self, agent: Any, sample: Any) -> dict[str, Any]:
        started = time.perf_counter()
        try:
            response = _run_isolated(agent, _build_prompt(sample))
            predicted = extract_final_answer(response)
            is_correct = (
                None
                if sample.final_answer is None
                else quasi_exact_match(predicted, sample.final_answer)
            )
            return {
                "sample_id": sample.id,
                "level": sample.level,
                "predicted_answer": predicted,
                "expected_answer": sample.final_answer,
                "response": response,
                "reasoning_trace": response,
                "is_correct": is_correct,
                "annotator_steps": _annotator_steps(sample.annotator_metadata),
                "execution_time": time.perf_counter() - started,
            }
        except Exception as exc:  # noqa: BLE001
            return {
                "sample_id": sample.id,
                "level": sample.level,
                "predicted_answer": "",
                "expected_answer": sample.final_answer,
                "response": "",
                "reasoning_trace": "",
                "is_correct": None if sample.final_answer is None else False,
                "annotator_steps": _annotator_steps(sample.annotator_metadata),
                "execution_time": time.perf_counter() - started,
                "error": f"{type(exc).__name__}: {exc}",
            }


def extract_final_answer(response: str) -> str:
    """Extract the answer after the last official marker, or use bare output."""
    if not isinstance(response, str):
        raise TypeError("agent response must be a string.")
    matches = list(FINAL_ANSWER_MARKER.finditer(response))
    answer = response[matches[-1].end() :] if matches else response
    return answer.strip()


def _build_prompt(sample: Any) -> str:
    prompt = sample.question
    if sample.file_path is not None:
        prompt += f"\n\nAttached file path: {sample.file_path}"
    return prompt


def _run_isolated(agent: Any, prompt: str) -> str:
    get_history = getattr(agent, "get_history", None)
    clear_history = getattr(agent, "clear_history", None)
    add_message = getattr(agent, "add_message", None)
    if not all(callable(method) for method in (get_history, clear_history, add_message)):
        return agent.run(prompt)

    previous_history = get_history()
    clear_history()
    try:
        return agent.run(prompt)
    finally:
        clear_history()
        for message in previous_history:
            add_message(message)


__all__ = ["GAIAEvaluator", "extract_final_answer"]
