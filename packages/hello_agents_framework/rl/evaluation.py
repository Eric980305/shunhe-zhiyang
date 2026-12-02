"""Deterministic Chapter 11 evaluation metrics over generated completions."""

from __future__ import annotations

import math
import re
from collections.abc import Sequence
from statistics import fmean
from typing import Any

from .rewards import STEP_PATTERN, AccuracyReward

FINAL_ANSWER_MARKER = re.compile(r"Final\s+Answer\s*:", re.IGNORECASE)
GSM8K_CALCULATION_MARKER = re.compile(r"<<[^<>]+>>")


def compute_evaluation_metrics(
    completion_groups: Sequence[Sequence[str]],
    ground_truth: Sequence[str],
    *,
    token_count_groups: Sequence[Sequence[int]],
    inference_seconds: Sequence[float],
    tolerance: float = 1e-6,
) -> dict[str, Any]:
    """Compute top-1, pass-at-k, numerical, efficiency, and format metrics."""
    sample_count = len(ground_truth)
    if sample_count == 0:
        raise ValueError("evaluation requires at least one sample.")
    if not (
        len(completion_groups)
        == len(token_count_groups)
        == len(inference_seconds)
        == sample_count
    ):
        raise ValueError("evaluation inputs must have the same sample count.")

    group_size = len(completion_groups[0])
    if group_size == 0 or any(len(group) != group_size for group in completion_groups):
        raise ValueError("completion groups must be non-empty and equally sized.")
    if any(len(group) != group_size for group in token_count_groups):
        raise ValueError("token-count groups must match completion groups.")
    if any(value < 0 or not math.isfinite(value) for value in inference_seconds):
        raise ValueError("inference times must be finite and non-negative.")

    accuracy_reward = AccuracyReward(tolerance=tolerance)
    top1 = [group[0] for group in completion_groups]
    top1_scores = accuracy_reward(top1, ground_truth=ground_truth)
    pass_scores = [
        max(accuracy_reward(group, ground_truth=[truth] * group_size))
        for group, truth in zip(completion_groups, ground_truth, strict=True)
    ]

    absolute_errors: list[float] = []
    for completion, truth in zip(top1, ground_truth, strict=True):
        predicted = accuracy_reward.extract_answer(completion)
        expected = accuracy_reward.extract_answer(truth) or truth
        predicted_number = accuracy_reward._as_number(predicted or "")
        expected_number = accuracy_reward._as_number(expected)
        if predicted_number is not None and expected_number is not None:
            absolute_errors.append(abs(predicted_number - expected_number))

    top1_token_counts = [group[0] for group in token_count_groups]
    top1_steps = [len(STEP_PATTERN.findall(completion)) for completion in top1]
    format_scores = [float(_has_expected_format(completion)) for completion in top1]
    total_seconds = sum(inference_seconds)
    return {
        "accuracy": fmean(top1_scores),
        "accuracy_at_k": fmean(pass_scores),
        "top_k": group_size,
        "numerical_mae": fmean(absolute_errors) if absolute_errors else None,
        "numerical_coverage": len(absolute_errors) / sample_count,
        "average_completion_tokens": fmean(top1_token_counts),
        "average_reasoning_steps": fmean(top1_steps),
        "format_correctness": fmean(format_scores),
        "mean_inference_seconds": fmean(inference_seconds),
        "p95_inference_seconds": _percentile(inference_seconds, 0.95),
        "generated_tokens_total": sum(sum(group) for group in token_count_groups),
        "inference_seconds_total": total_seconds,
        "num_samples": sample_count,
        "automated_quality_scope": "format markers only; coherence requires review",
    }


def build_evaluation_details(
    questions: Sequence[str],
    predictions: Sequence[str],
    ground_truth: Sequence[str],
    ground_truth_solutions: Sequence[str],
    *,
    completion_tokens: Sequence[int],
    inference_seconds: Sequence[float],
    tolerance: float = 1e-6,
) -> list[dict[str, Any]]:
    """Build evidence records for manual or heuristic error analysis."""
    sample_count = len(ground_truth)
    if sample_count == 0 or not (
        len(questions)
        == len(predictions)
        == len(ground_truth_solutions)
        == len(completion_tokens)
        == len(inference_seconds)
        == sample_count
    ):
        raise ValueError("detail inputs must have the same non-zero sample count.")

    accuracy_reward = AccuracyReward(tolerance=tolerance)
    scores = accuracy_reward(predictions, ground_truth=ground_truth)
    details: list[dict[str, Any]] = []
    for question, prediction, truth, solution, token_count, seconds, score in zip(
        questions,
        predictions,
        ground_truth,
        ground_truth_solutions,
        completion_tokens,
        inference_seconds,
        scores,
        strict=True,
    ):
        extracted_prediction = accuracy_reward.extract_answer(prediction)
        expected_answer = accuracy_reward.extract_answer(truth) or truth
        predicted_number = accuracy_reward._as_number(extracted_prediction or "")
        expected_number = accuracy_reward._as_number(expected_answer)
        details.append(
            {
                "question": question,
                "prediction": prediction,
                "ground_truth": truth,
                "ground_truth_solution": solution,
                "ground_truth_steps": _count_ground_truth_steps(solution),
                "extracted_prediction": extracted_prediction,
                "is_correct": bool(score),
                "format_correct": _has_expected_format(prediction),
                "reasoning_steps": len(STEP_PATTERN.findall(prediction)),
                "completion_tokens": token_count,
                "inference_seconds": seconds,
                "numerical_error": (
                    abs(predicted_number - expected_number)
                    if predicted_number is not None and expected_number is not None
                    else None
                ),
            }
        )
    return details


def _has_expected_format(completion: str) -> bool:
    return bool(
        FINAL_ANSWER_MARKER.search(completion) and STEP_PATTERN.search(completion)
    )


def _count_ground_truth_steps(solution: str) -> int | None:
    count = len(GSM8K_CALCULATION_MARKER.findall(solution))
    return count or None


def _percentile(values: Sequence[float], quantile: float) -> float:
    ordered = sorted(values)
    if len(ordered) == 1:
        return ordered[0]
    position = (len(ordered) - 1) * quantile
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return ordered[lower]
    weight = position - lower
    return ordered[lower] * (1 - weight) + ordered[upper] * weight


__all__ = ["build_evaluation_details", "compute_evaluation_metrics"]
