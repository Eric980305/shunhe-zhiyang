"""Pure reward functions used by the local Chapter 11 training boundary."""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from typing import Any

NUMBER_PATTERN = re.compile(
    r"[-+]?(?:(?:\d{1,3}(?:,\d{3})+)|(?:\d+\.\d*|\.\d+)|\d+)(?:[eE][-+]?\d+)?"
)
ANSWER_PATTERNS = (
    re.compile(r"Final\s+Answer\s*:\s*([^\n\r]+)", re.IGNORECASE),
    re.compile(r"####\s*([^\n\r]+)"),
)
STEP_PATTERN = re.compile(r"^\s*(?:Step|步骤)\s*\d+\s*[:：]", re.IGNORECASE | re.MULTILINE)


class AccuracyReward:
    """Score whether each completion's extracted final answer matches its label."""

    description = "Return 1.0 for an equivalent final answer and 0.0 otherwise."

    def __init__(self, tolerance: float = 1e-6) -> None:
        if isinstance(tolerance, bool) or not isinstance(tolerance, (int, float)):
            raise TypeError("tolerance must be a number.")
        if not math.isfinite(tolerance) or tolerance < 0:
            raise ValueError("tolerance must be finite and non-negative.")
        self.tolerance = float(tolerance)

    def __call__(
        self,
        completions: Sequence[str],
        *,
        ground_truth: Sequence[str],
        **_: Any,
    ) -> list[float]:
        if isinstance(completions, (str, bytes)) or isinstance(ground_truth, (str, bytes)):
            raise TypeError("completions and ground_truth must be sequences of strings.")
        if len(completions) != len(ground_truth):
            raise ValueError("completions and ground_truth must have the same length.")

        rewards: list[float] = []
        for completion, expected in zip(completions, ground_truth, strict=True):
            predicted_answer = self.extract_answer(completion)
            expected_answer = self.extract_answer(expected) or self._required_text(
                expected, "ground_truth"
            )
            rewards.append(1.0 if self.is_equivalent(predicted_answer, expected_answer) else 0.0)
        return rewards

    @staticmethod
    def extract_answer(text: str) -> str | None:
        normalized = AccuracyReward._required_text(text, "answer text")
        for pattern in ANSWER_PATTERNS:
            matches = pattern.findall(normalized)
            if matches:
                return matches[-1].strip()
        numbers = NUMBER_PATTERN.findall(normalized)
        return numbers[-1] if numbers else None

    def is_equivalent(self, predicted: str | None, expected: str) -> bool:
        if predicted is None:
            return False
        predicted_number = self._as_number(predicted)
        expected_number = self._as_number(expected)
        if predicted_number is not None and expected_number is not None:
            return math.isclose(
                predicted_number,
                expected_number,
                rel_tol=0.0,
                abs_tol=self.tolerance,
            )
        return self._normalize_text(predicted) == self._normalize_text(expected)

    @staticmethod
    def _as_number(value: str) -> float | None:
        matches = NUMBER_PATTERN.findall(value.replace("$", "").replace("%", ""))
        if len(matches) != 1:
            return None
        try:
            number = float(matches[0].replace(",", ""))
        except ValueError:
            return None
        return number if math.isfinite(number) else None

    @staticmethod
    def _normalize_text(value: str) -> str:
        return " ".join(value.casefold().strip().split())

    @staticmethod
    def _required_text(value: Any, field: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field} must be a non-empty string.")
        return value.strip()


class LengthPenaltyReward:
    """Apply a character-length penalty only to correct completions."""

    description = (
        "Return 0.0 for an incorrect answer; otherwise penalize characters "
        "above max_length."
    )
    length_unit = "characters"

    def __init__(
        self,
        *,
        max_length: int = 1024,
        penalty_weight: float = 0.001,
        tolerance: float = 1e-6,
    ) -> None:
        if isinstance(max_length, bool) or not isinstance(max_length, int):
            raise TypeError("max_length must be an integer.")
        if max_length < 1:
            raise ValueError("max_length must be positive.")
        if isinstance(penalty_weight, bool) or not isinstance(
            penalty_weight, (int, float)
        ):
            raise TypeError("penalty_weight must be a number.")
        if not math.isfinite(penalty_weight) or penalty_weight < 0:
            raise ValueError("penalty_weight must be finite and non-negative.")
        self.max_length = max_length
        self.penalty_weight = float(penalty_weight)
        self.accuracy_reward = AccuracyReward(tolerance=tolerance)

    @property
    def tolerance(self) -> float:
        return self.accuracy_reward.tolerance

    def __call__(
        self,
        completions: Sequence[str],
        *,
        ground_truth: Sequence[str],
        **kwargs: Any,
    ) -> list[float]:
        accuracy_rewards = self.accuracy_reward(
            completions,
            ground_truth=ground_truth,
            **kwargs,
        )
        rewards: list[float] = []
        for completion, accuracy in zip(completions, accuracy_rewards, strict=True):
            if accuracy == 0.0:
                rewards.append(0.0)
                continue
            excess_length = max(0, len(completion) - self.max_length)
            penalty = self.penalty_weight * excess_length
            rewards.append(max(0.0, accuracy - penalty))
        return rewards


class StepReward:
    """Add a bonus for explicit reasoning-step markers on correct completions."""

    description = (
        "Return 0.0 for an incorrect answer; otherwise add step_bonus for each "
        "explicit Step N: or 步骤N： marker."
    )
    step_detection = "explicit_markers"

    def __init__(self, *, step_bonus: float = 0.1, tolerance: float = 1e-6) -> None:
        if isinstance(step_bonus, bool) or not isinstance(step_bonus, (int, float)):
            raise TypeError("step_bonus must be a number.")
        if not math.isfinite(step_bonus) or step_bonus < 0:
            raise ValueError("step_bonus must be finite and non-negative.")
        self.step_bonus = float(step_bonus)
        self.accuracy_reward = AccuracyReward(tolerance=tolerance)

    @property
    def tolerance(self) -> float:
        return self.accuracy_reward.tolerance

    def __call__(
        self,
        completions: Sequence[str],
        *,
        ground_truth: Sequence[str],
        **kwargs: Any,
    ) -> list[float]:
        accuracy_rewards = self.accuracy_reward(
            completions,
            ground_truth=ground_truth,
            **kwargs,
        )
        rewards: list[float] = []
        for completion, accuracy in zip(completions, accuracy_rewards, strict=True):
            if accuracy == 0.0:
                rewards.append(0.0)
                continue
            step_count = len(STEP_PATTERN.findall(completion))
            rewards.append(accuracy + self.step_bonus * step_count)
        return rewards


class CombinedReward:
    """Combine correctness with weighted length and step components once."""

    description = (
        "Combine one accuracy baseline with a weighted length penalty and "
        "weighted explicit-step bonus."
    )

    def __init__(
        self,
        *,
        accuracy_weight: float = 1.0,
        length_weight: float = 0.5,
        step_weight: float = 0.3,
        max_length: int = 200,
        penalty_weight: float = 0.001,
        step_bonus: float = 0.1,
        tolerance: float = 1e-6,
    ) -> None:
        self.accuracy_weight = self._weight(accuracy_weight, "accuracy_weight")
        self.length_weight = self._weight(length_weight, "length_weight")
        self.step_weight = self._weight(step_weight, "step_weight")
        self.accuracy_reward = AccuracyReward(tolerance=tolerance)
        self.length_reward = LengthPenaltyReward(
            max_length=max_length,
            penalty_weight=penalty_weight,
            tolerance=tolerance,
        )
        self.step_reward = StepReward(step_bonus=step_bonus, tolerance=tolerance)

    @property
    def tolerance(self) -> float:
        return self.accuracy_reward.tolerance

    def __call__(
        self,
        completions: Sequence[str],
        *,
        ground_truth: Sequence[str],
        **kwargs: Any,
    ) -> list[float]:
        accuracy = self.accuracy_reward(
            completions,
            ground_truth=ground_truth,
            **kwargs,
        )
        length = self.length_reward(
            completions,
            ground_truth=ground_truth,
            **kwargs,
        )
        steps = self.step_reward(
            completions,
            ground_truth=ground_truth,
            **kwargs,
        )
        return [
            self.accuracy_weight * acc
            + self.length_weight * (length_score - acc)
            + self.step_weight * (step_score - acc)
            for acc, length_score, step_score in zip(
                accuracy,
                length,
                steps,
                strict=True,
            )
        ]

    @staticmethod
    def _weight(value: Any, field: str) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise TypeError(f"{field} must be a number.")
        number = float(value)
        if not math.isfinite(number) or number < 0:
            raise ValueError(f"{field} must be finite and non-negative.")
        return number


__all__ = ["AccuracyReward", "CombinedReward", "LengthPenaltyReward", "StepReward"]
