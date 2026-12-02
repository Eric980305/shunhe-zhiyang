"""Injected LLM Judge for generated AIME problem packages."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from ..benchmarks.aime import AIMEDataset, AIMESample

JUDGE_DIMENSIONS = ("correctness", "clarity", "difficulty_match", "completeness")


class LLMJudgeEvaluator:
    def __init__(self, dataset: AIMEDataset, judge: Callable[[str], str]) -> None:
        if not callable(judge):
            raise TypeError("judge must be callable.")
        self.dataset = dataset
        self.judge = judge

    def evaluate(self) -> dict[str, Any]:
        if not self.dataset:
            raise ValueError("AIME dataset must be loaded before evaluation.")
        details = []
        for sample in self.dataset:
            sample.require_generated_package()
            response = self.judge(self._prompt(sample))
            scores, reason = self._parse_response(response)
            details.append(
                {
                    "sample_id": sample.id,
                    "scores": scores,
                    "average_score": sum(scores.values()) / len(scores),
                    "reason": reason,
                }
            )

        average = sum(item["average_score"] for item in details) / len(details)
        dimension_averages = {
            dimension: sum(item["scores"][dimension] for item in details)
            / len(details)
            for dimension in JUDGE_DIMENSIONS
        }
        return {
            "evaluation": "LLM_JUDGE",
            "total_samples": len(details),
            "average_score": average,
            "dimension_averages": dimension_averages,
            "pass_rate": sum(item["average_score"] >= 3.5 for item in details)
            / len(details),
            "excellent_rate": sum(
                item["average_score"] >= 4.5 for item in details
            )
            / len(details),
            "details": details,
        }

    @staticmethod
    def _prompt(sample: AIMESample) -> str:
        return (
            "Evaluate one generated AIME-style problem package. Return only JSON "
            "with numeric keys correctness, clarity, difficulty_match, completeness "
            "(1-5) and a string reason. Correctness covers the mathematical logic and "
            "answer; clarity covers the problem statement and explanation; "
            "difficulty_match covers AIME-style difficulty; completeness covers the "
            "worked solution.\n"
            f"Problem: {sample.problem}\n"
            f"Answer: {sample.answer}\n"
            f"Worked solution: {sample.solution}"
        )

    @staticmethod
    def _parse_response(response: str) -> tuple[dict[str, float], str]:
        if not isinstance(response, str):
            raise TypeError("judge response must be a string.")
        try:
            payload = json.loads(response)
        except json.JSONDecodeError as exc:
            raise ValueError("judge response must be valid JSON.") from exc
        if not isinstance(payload, dict) or set(payload) != {
            *JUDGE_DIMENSIONS,
            "reason",
        }:
            raise ValueError("judge response has an invalid schema.")
        scores: dict[str, float] = {}
        for dimension in JUDGE_DIMENSIONS:
            score = payload[dimension]
            if (
                isinstance(score, bool)
                or not isinstance(score, int | float)
                or not 1 <= score <= 5
            ):
                raise ValueError(f"judge score {dimension!r} must be between 1 and 5.")
            scores[dimension] = float(score)
        reason = payload["reason"]
        if not isinstance(reason, str) or not reason.strip():
            raise ValueError("judge reason must be a non-empty string.")
        return scores, reason


__all__ = ["JUDGE_DIMENSIONS", "LLMJudgeEvaluator"]
