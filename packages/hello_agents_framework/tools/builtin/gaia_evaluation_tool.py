"""One-call GAIA evaluation, export, and reporting for Chapter 12."""

from __future__ import annotations

from collections.abc import Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ...evaluation import GAIADataset, GAIAEvaluator
from ..base import Tool

DEFAULT_ARTIFACT_ROOT = (
    Path(__file__).resolve().parents[3] / "examples" / "chapter12_evaluation"
)


class GAIAEvaluationTool(Tool):
    """Run an Agent on GAIA or score a precomputed answer mapping."""

    name = "gaia_evaluation"
    description = "Evaluate final answers against the GAIA benchmark."

    def __init__(
        self,
        dataset: GAIADataset | None = None,
        *,
        artifact_root: str | Path | None = None,
    ) -> None:
        self.dataset = dataset
        self.artifact_root = Path(
            artifact_root or DEFAULT_ARTIFACT_ROOT
        ).expanduser().resolve()

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "agent": {"type": "object"},
                "level": {"type": "integer", "minimum": 1, "maximum": 3},
                "max_samples": {"type": "integer", "minimum": 0},
                "split": {"type": "string", "enum": ["validation", "test"]},
                "export_results": {"type": "boolean"},
                "generate_report": {"type": "boolean"},
                "answers": {
                    "type": "object",
                    "additionalProperties": {"type": "string"},
                },
            },
            "additionalProperties": False,
        }

    def run(
        self,
        parameters: Mapping[str, Any] | None = None,
        *,
        agent: Any | None = None,
        level: int = 1,
        max_samples: int = 5,
        split: str = "validation",
        export_results: bool = True,
        generate_report: bool = True,
    ) -> dict[str, Any]:
        """Execute precomputed scoring or the complete Agent evaluation flow."""
        if parameters is not None:
            if set(parameters) == {"answers"}:
                return self._evaluate_precomputed(parameters["answers"])
            if agent is not None:
                raise ValueError("provide parameters or keyword arguments, not both.")
            allowed = {
                "agent",
                "level",
                "max_samples",
                "split",
                "export_results",
                "generate_report",
            }
            unknown = set(parameters) - allowed
            if unknown:
                raise ValueError(f"unknown GAIA parameters: {sorted(unknown)}")
            agent = parameters.get("agent")
            level = parameters.get("level", level)
            max_samples = parameters.get("max_samples", max_samples)
            split = parameters.get("split", split)
            export_results = parameters.get("export_results", export_results)
            generate_report = parameters.get("generate_report", generate_report)

        _validate_run_inputs(
            agent=agent,
            level=level,
            max_samples=max_samples,
            split=split,
            export_results=export_results,
            generate_report=generate_report,
        )
        dataset = self.dataset or GAIADataset(split=split, level=level)

        _print_heading("GAIA一键评估")
        print(f"智能体: {getattr(agent, 'name', 'Unknown')}")
        print(f"数据分割: {dataset.split}")
        print(f"难度级别: {dataset.level or '全部'}")
        print(f"样本数量: {max_samples or '全部'}")

        _print_heading("步骤1: 运行HelloAgents评估")
        dataset.load()
        evaluator = GAIAEvaluator(dataset)
        results = evaluator.evaluate_agent(agent, max_samples=max_samples or None)
        results["split"] = dataset.split
        results["level"] = dataset.level
        if results["scored"]:
            print(f"精确匹配率: {results['exact_match_rate']:.2%}")
            print(f"正确数: {results['exact_matches']}/{results['total_samples']}")
        else:
            print("精确匹配率: 不可用（test 标准答案未公开）")

        generated = datetime.now(UTC).astimezone()
        if export_results:
            _print_heading("步骤2: 导出GAIA格式结果")
            result_file = self._export_results(evaluator, results, generated)
            guide_file = self._generate_submission_guide(results, result_file, generated)
            results["result_file"] = str(result_file)
            results["submission_guide"] = str(guide_file)
            print(f"输出文件: {result_file}")
            print(f"提交说明: {guide_file}")
        else:
            results["result_file"] = None
            results["submission_guide"] = None

        if generate_report:
            _print_heading("步骤3: 生成评估报告")
            report_file = self.generate_report(results)
            results["report_file"] = str(report_file)
            print(f"报告: {report_file}")
        else:
            results["report_file"] = None
        return results

    def _evaluate_precomputed(self, answers: Any) -> dict[str, Any]:
        if self.dataset is None:
            raise ValueError("precomputed answers require a configured dataset.")
        if not isinstance(answers, Mapping):
            raise TypeError("answers must be an object keyed by sample id.")
        return GAIAEvaluator(self.dataset).evaluate(answers)

    def _export_results(
        self,
        evaluator: GAIAEvaluator,
        results: Mapping[str, Any],
        generated: datetime,
    ) -> Path:
        level = results.get("level") or "all"
        target = (
            self.artifact_root
            / "evaluation_results"
            / "gaia_official"
            / f"gaia_{results.get('split', 'validation')}_level{level}_result_"
            f"{generated:%Y%m%d_%H%M%S_%f}.jsonl"
        )
        return evaluator.export_to_gaia_format(
            results,
            target,
            include_reasoning=True,
        )

    def _generate_submission_guide(
        self,
        results: Mapping[str, Any],
        result_file: Path,
        generated: datetime,
    ) -> Path:
        eligible = results.get("split") == "test"
        target = result_file.parent / f"SUBMISSION_GUIDE_{generated:%Y%m%d_%H%M%S_%f}.md"
        status = (
            "This test-split file has the official JSONL shape; submit it through "
            "the current GAIA leaderboard process for private scoring."
            if eligible
            else "Validation leaderboard submissions are closed. This file is for "
            "local development only and is not an official leaderboard result."
        )
        target.write_text(
            "# GAIA Submission Guide\n\n"
            f"- Split: `{results.get('split')}`\n"
            f"- Result file: `{result_file}`\n"
            "- Required fields: `task_id`, `model_answer`\n"
            "- Optional field: `reasoning_trace`\n\n"
            f"{status}\n",
            encoding="utf-8",
        )
        return target

    def generate_report(
        self,
        results: Mapping[str, Any],
        output_file: str | Path | None = None,
    ) -> Path:
        """Write a GAIA Markdown report and return its resolved path."""
        generated = datetime.now(UTC).astimezone()
        target = (
            Path(output_file).expanduser().resolve()
            if output_file is not None
            else self.artifact_root
            / "evaluation_reports"
            / f"gaia_report_{generated:%Y%m%d_%H%M%S_%f}.md"
        )
        target.parent.mkdir(parents=True, exist_ok=True)
        if results.get("scored"):
            score = f"{float(results['exact_match_rate']):.2%}"
            correct = f"{results['exact_matches']}/{results['total_samples']}"
            filled = round(float(results["exact_match_rate"]) * 40)
            chart = f"{'█' * filled}{'░' * (40 - filled)} {score}"
        else:
            score = "N/A (private test answers)"
            correct = "N/A"
            chart = "N/A (private test answers)"
        level_metrics = "".join(
            f"- **Level {name.removeprefix('level_')}**: "
            f"{float(metric['accuracy']):.2%} "
            f"({metric['correct_samples']}/{metric['total_samples']})\n"
            for name, metric in results.get("level_metrics", {}).items()
        ) or "- N/A\n"
        rows = "".join(
            f"| {_md(detail.get('sample_id', ''))} "
            f"| {detail.get('level', '')} "
            f"| {_md(detail.get('predicted_answer', ''), 80)} "
            f"| {_md(detail.get('expected_answer') or 'PRIVATE', 80)} "
            f"| {_match_label(detail.get('is_correct'))} |\n"
            for detail in results.get("details", [])[:10]
        )
        target.write_text(
            "# GAIA评估报告\n\n"
            f"**生成时间**: {generated:%Y-%m-%d %H:%M:%S %z}\n\n"
            "## 📊 评估概览\n\n"
            f"- **智能体**: {results.get('agent_name', 'Unknown')}\n"
            f"- **数据分割**: {results.get('split')}\n"
            f"- **难度级别**: {results.get('level') or 'all'}\n"
            f"- **总样本数**: {results.get('total_samples', 0)}\n"
            f"- **精确匹配数**: {correct}\n"
            f"- **精确匹配率**: {score}\n\n"
            "## 📈 详细指标\n\n"
            "### 分级准确率\n\n"
            f"{level_metrics}\n"
            "## 📝 样本详情（前10个）\n\n"
            "| 任务ID | 级别 | 预测答案 | 正确答案 | 精确匹配 |\n"
            "| --- | --- | --- | --- | --- |\n"
            f"{rows}\n"
            "## 📊 准确率可视化\n\n"
            f"```text\n精确匹配: {chart}\n```\n\n"
            "## 💡 建议\n\n"
            f"{_recommendation(results.get('exact_match_rate'))}\n",
            encoding="utf-8",
        )
        return target


def _validate_run_inputs(**values: Any) -> None:
    agent = values["agent"]
    if not callable(getattr(agent, "run", None)):
        raise TypeError("agent must provide a callable run(prompt) method.")
    level = values["level"]
    if type(level) is not int or level not in {1, 2, 3}:
        raise ValueError("level must be 1, 2, or 3.")
    max_samples = values["max_samples"]
    if type(max_samples) is not int or max_samples < 0:
        raise ValueError("max_samples must be a non-negative integer.")
    if values["split"] not in {"validation", "test"}:
        raise ValueError("split must be 'validation' or 'test'.")
    for name in ("export_results", "generate_report"):
        if not isinstance(values[name], bool):
            raise TypeError(f"{name} must be a boolean.")


def _match_label(value: Any) -> str:
    if value is None:
        return "N/A"
    return "✅" if value else "❌"


def _recommendation(score: Any) -> str:
    if score is None:
        return "- test 标准答案未公开，请提交官方排行榜评分。"
    if float(score) >= 0.8:
        return "- 表现良好；扩大样本后再判断稳定性。"
    return "- 建议检查工具使用、来源筛选和多步推理能力。"


def _md(value: Any, limit: int = 120) -> str:
    text = " ".join(str(value).split()).replace("|", "\\|").replace("`", "\\`")
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _print_heading(title: str) -> None:
    print("\n" + "=" * 60)
    print(title)
    print("=" * 60)


__all__ = ["GAIAEvaluationTool"]
