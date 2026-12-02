"""Pairwise generated-problem evaluation with position balancing."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

from ..benchmarks.aime import AIMEDataset, AIMESample


class WinRateEvaluator:
    def __init__(
        self,
        generated_dataset: AIMEDataset,
        reference_dataset: AIMEDataset,
        judge: Callable[[str], str],
    ) -> None:
        if not callable(judge):
            raise TypeError("judge must be callable.")
        if not generated_dataset or not reference_dataset:
            raise ValueError("AIME datasets must be loaded before evaluation.")
        if len(generated_dataset) != len(reference_dataset):
            raise ValueError(
                "generated and reference datasets must contain the same number of samples."
            )
        for sample in generated_dataset:
            sample.require_generated_package()
        self.generated_dataset = generated_dataset
        self.reference_dataset = reference_dataset
        self.judge = judge

    def evaluate(self) -> dict[str, Any]:
        details = []
        for index, (candidate, reference) in enumerate(
            zip(self.generated_dataset, self.reference_dataset, strict=True)
        ):
            candidate_label = "A" if index % 2 == 0 else "B"
            reference_label = "B" if candidate_label == "A" else "A"
            problems = {candidate_label: candidate, reference_label: reference}
            response = self.judge(
                self._prompt(problems["A"], problems["B"])
            )
            winner, reason = self._parse_response(response)
            actual_winner = (
                "candidate"
                if winner == candidate_label
                else "reference"
                if winner == reference_label
                else "tie"
            )
            details.append(
                {
                    "generated_sample_id": candidate.id,
                    "reference_sample_id": reference.id,
                    "candidate_label": candidate_label,
                    "winner": actual_winner,
                    "reason": reason,
                }
            )

        wins = sum(item["winner"] == "candidate" for item in details)
        losses = sum(item["winner"] == "reference" for item in details)
        ties = len(details) - wins - losses
        total = len(details)
        return {
            "evaluation": "WIN_RATE",
            "total_comparisons": total,
            "wins": wins,
            "losses": losses,
            "ties": ties,
            "win_rate": wins / total,
            "loss_rate": losses / total,
            "tie_rate": ties / total,
            "details": details,
        }

    @staticmethod
    def _prompt(problem_a: AIMESample, problem_b: AIMESample) -> str:
        return (
            "Compare two AIME-style problems. Judge problem quality rather than prose "
            "length. Return only JSON with winner equal to \"A\", \"B\", or \"tie\", "
            "plus a string reason. Consider mathematical validity, clarity, AIME-style "
            "difficulty, and whether the stated answer is correct.\n"
            f"Problem A: {problem_a.problem}\nAnswer A: {problem_a.answer}\n"
            f"Problem B: {problem_b.problem}\nAnswer B: {problem_b.answer}"
        )

    @staticmethod
    def _parse_response(response: str) -> tuple[str, str]:
        if not isinstance(response, str):
            raise TypeError("judge response must be a string.")
        try:
            payload = json.loads(response)
        except json.JSONDecodeError as exc:
            raise ValueError("judge response must be valid JSON.") from exc
        if not isinstance(payload, dict) or set(payload) != {"winner", "reason"}:
            raise ValueError("win-rate response has an invalid schema.")
        winner = payload["winner"]
        reason = payload["reason"]
        if winner not in {"A", "B", "tie"}:
            raise ValueError("winner must be A, B, or tie.")
        if not isinstance(reason, str) or not reason.strip():
            raise ValueError("judge reason must be a non-empty string.")
        return winner, reason


__all__ = ["WinRateEvaluator"]
