"""Tool adapter for generated-data LLM Judge evaluation."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from ...evaluation import AIMEDataset, LLMJudgeEvaluator
from ...evaluation.evaluators.artifacts import (
    write_llm_judge_artifacts,
)
from ..base import Tool


class LLMJudgeTool(Tool):
    name = "llm_judge_evaluation"
    description = "Evaluate configured generated AIME problem packages."

    def __init__(
        self,
        dataset: AIMEDataset,
        judge: Callable[[str], str],
        *,
        artifact_dir: str | Path | None = None,
    ) -> None:
        self._evaluator = LLMJudgeEvaluator(dataset, judge)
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
            raise ValueError("llm_judge_evaluation does not accept runtime parameters.")
        results = self._evaluator.evaluate()
        if self._artifact_dir is not None:
            result_file, report_file = write_llm_judge_artifacts(
                results,
                self._artifact_dir,
            )
            results["result_file"] = str(result_file)
            results["report_file"] = str(report_file)
        return results


__all__ = ["LLMJudgeTool"]
