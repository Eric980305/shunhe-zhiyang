"""Tool adapter for generated-data pairwise evaluation."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from ...evaluation import AIMEDataset, WinRateEvaluator
from ...evaluation.evaluators.artifacts import (
    write_win_rate_artifacts,
)
from ..base import Tool


class WinRateTool(Tool):
    name = "win_rate_evaluation"
    description = "Compare configured generated AIME problems with real references."

    def __init__(
        self,
        generated_dataset: AIMEDataset,
        reference_dataset: AIMEDataset,
        judge: Callable[[str], str],
        *,
        artifact_dir: str | Path | None = None,
    ) -> None:
        self._evaluator = WinRateEvaluator(
            generated_dataset,
            reference_dataset,
            judge,
        )
        self._artifact_dir = Path(artifact_dir) if artifact_dir is not None else None

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        }

    def run(self, parameters: Mapping[str, Any]) -> dict[str, Any]:
        if parameters:
            raise ValueError("win_rate_evaluation does not accept runtime parameters.")
        results = self._evaluator.evaluate()
        if self._artifact_dir is not None:
            result_file, report_file = write_win_rate_artifacts(
                results,
                self._artifact_dir,
            )
            results["result_file"] = str(result_file)
            results["report_file"] = str(report_file)
        return results


__all__ = ["WinRateTool"]
