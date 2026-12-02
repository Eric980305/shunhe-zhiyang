"""Aggregate deterministic BFCL evaluation results."""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Mapping, Sequence
from numbers import Real
from typing import Any


def _category_weights(
    categories: set[str],
    configured: Mapping[str, float] | None,
) -> dict[str, float]:
    if configured is None:
        equal_weight = 1 / len(categories)
        return {category: equal_weight for category in categories}
    if set(configured) != categories:
        raise ValueError("category weights must match the evaluated categories.")
    weights: dict[str, float] = {}
    for category, value in configured.items():
        if isinstance(value, bool) or not isinstance(value, Real):
            raise TypeError("category weights must be numbers.")
        weight = float(value)
        if not math.isfinite(weight) or weight < 0:
            raise ValueError("category weights must be finite and non-negative.")
        weights[category] = weight
    if not math.isclose(sum(weights.values()), 1.0, abs_tol=1e-9):
        raise ValueError("category weights must sum to 1.")
    return weights


def compute_bfcl_metrics(
    results: Sequence[dict[str, Any]],
    *,
    category_weights: Mapping[str, float] | None = None,
) -> dict[str, Any]:
    if not results:
        raise ValueError("BFCL metrics require at least one result.")
    category_counts: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    correct = 0
    for result in results:
        category = result["category"]
        is_correct = bool(result["is_correct"])
        category_counts[category][0] += 1
        category_counts[category][1] += int(is_correct)
        correct += int(is_correct)
    weights = _category_weights(set(category_counts), category_weights)
    category_metrics = {
        category: {
            "total_samples": counts[0],
            "correct_samples": counts[1],
            "accuracy": counts[1] / counts[0],
            "weight": weights[category],
        }
        for category, counts in sorted(category_counts.items())
    }
    accuracy = correct / len(results)
    return {
        "total_samples": len(results),
        "correct_samples": correct,
        "incorrect_samples": len(results) - correct,
        "accuracy": accuracy,
        "ast_match_rate": accuracy,
        "weighted_accuracy": sum(
            metrics["accuracy"] * metrics["weight"]
            for metrics in category_metrics.values()
        ),
        "error_rate": 1 - accuracy,
        "category_metrics": category_metrics,
    }


__all__ = ["compute_bfcl_metrics"]
