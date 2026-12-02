"""Aggregate official GAIA metrics and clearly labeled local diagnostics."""

from __future__ import annotations

from collections.abc import Sequence
from statistics import fmean
from typing import Any


def compute_gaia_metrics(results: Sequence[dict[str, Any]]) -> dict[str, Any]:
    if not results:
        raise ValueError("GAIA metrics require at least one result.")

    correct = sum(int(bool(result["is_correct"])) for result in results)
    level_metrics: dict[str, dict[str, float | int]] = {}
    for level in (1, 2, 3):
        level_results = [result for result in results if result["level"] == level]
        if not level_results:
            continue
        level_correct = sum(int(bool(result["is_correct"])) for result in level_results)
        level_metrics[f"level_{level}"] = {
            "total_samples": len(level_results),
            "correct_samples": level_correct,
            "accuracy": level_correct / len(level_results),
        }

    drop_rates: dict[str, float | None] = {}
    for current_level, next_level in ((1, 2), (2, 3)):
        current = level_metrics.get(f"level_{current_level}")
        following = level_metrics.get(f"level_{next_level}")
        if current is None or following is None:
            continue
        current_accuracy = float(current["accuracy"])
        drop_rates[f"level_{current_level}_to_{next_level}"] = (
            None
            if current_accuracy == 0
            else (current_accuracy - float(following["accuracy"])) / current_accuracy
        )

    annotator_steps = [
        float(result["annotator_steps"])
        for result in results
        if result["is_correct"] and result.get("annotator_steps") is not None
    ]
    accuracy = correct / len(results)
    return {
        "total_samples": len(results),
        "correct_samples": correct,
        "accuracy": accuracy,
        "exact_match_rate": accuracy,
        "level_metrics": level_metrics,
        "diagnostics": {
            "difficulty_progression_drop_rate": drop_rates,
            "average_annotator_steps_correct": (
                fmean(annotator_steps) if annotator_steps else None
            ),
        },
    }


__all__ = ["compute_gaia_metrics"]
