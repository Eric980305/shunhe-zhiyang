"""Atomic artifact writers shared by generated-data evaluators."""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any

DIMENSION_LABELS = {
    "correctness": "Correctness",
    "clarity": "Clarity",
    "difficulty_match": "Difficulty Match",
    "completeness": "Completeness",
}


def atomic_write_text(path: str | Path, content: str) -> Path:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(
        dir=target.parent,
        prefix=f".{target.name}.",
        suffix=".tmp",
    )
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as temporary:
            temporary.write(content)
            temporary.flush()
            os.fsync(temporary.fileno())
        os.replace(temporary_name, target)
    except Exception:
        Path(temporary_name).unlink(missing_ok=True)
        raise
    return target.resolve()


def atomic_write_json(path: str | Path, payload: Any) -> Path:
    return atomic_write_text(
        path,
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
    )


def write_llm_judge_artifacts(
    results: dict[str, Any],
    output_dir: str | Path,
) -> tuple[Path, Path]:
    directory = Path(output_dir)
    result_file = atomic_write_json(directory / "results.json", results)
    rows = "\n".join(
        f"| {DIMENSION_LABELS[key]} | {value:.2f}/5.00 |"
        for key, value in results["dimension_averages"].items()
    )
    report = f"""# LLM Judge Evaluation Report

## Overall Metrics

- Average score: {results["average_score"]:.2f}/5.00
- Pass rate: {results["pass_rate"]:.2%} (>= 3.5)
- Excellent rate: {results["excellent_rate"]:.2%} (>= 4.5)

## Dimension Scores

| Dimension | Average |
| --- | ---: |
{rows}

Evaluated samples: {results["total_samples"]}
"""
    report_file = atomic_write_text(directory / "report.md", report)
    return result_file, report_file


def write_win_rate_artifacts(
    results: dict[str, Any],
    output_dir: str | Path,
) -> tuple[Path, Path]:
    directory = Path(output_dir)
    result_file = atomic_write_json(directory / "results.json", results)
    report = f"""# Win Rate Evaluation Report

| Outcome | Count | Rate |
| --- | ---: | ---: |
| Generated wins | {results["wins"]} | {results["win_rate"]:.2%} |
| Reference wins | {results["losses"]} | {results["loss_rate"]:.2%} |
| Ties | {results["ties"]} | {results["tie_rate"]:.2%} |

Total comparisons: {results["total_comparisons"]}
"""
    report_file = atomic_write_text(directory / "report.md", report)
    return result_file, report_file


__all__ = [
    "atomic_write_json",
    "atomic_write_text",
    "write_llm_judge_artifacts",
    "write_win_rate_artifacts",
]
