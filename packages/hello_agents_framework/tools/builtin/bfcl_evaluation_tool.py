"""One-call BFCL evaluation workflow for HelloAgents."""

from __future__ import annotations

import json
import os
import re
import shlex
import shutil
import subprocess
from collections.abc import Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ...evaluation import BFCLDataset, BFCLEvaluator
from ..base import Tool

DEFAULT_ARTIFACT_ROOT = (
    Path(__file__).resolve().parents[3] / "examples" / "chapter12_evaluation"
)


class BFCLEvaluationTool(Tool):
    """Run local BFCL scoring, export official JSONL, and optionally call BFCL."""

    name = "bfcl_evaluation"
    description = "Evaluate one HelloAgents Agent on a BFCL v4 category."

    def __init__(
        self,
        bfcl_data_dir: str | Path | None = None,
        project_root: str | Path | None = None,
        *,
        cli_executable: str = "bfcl",
    ) -> None:
        self.project_root = Path(
            project_root or DEFAULT_ARTIFACT_ROOT
        ).expanduser().resolve()
        self.bfcl_data_dir = _resolve_data_dir(bfcl_data_dir, self.project_root)
        self.cli_executable = cli_executable

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "agent": {
                    "type": "object",
                    "description": "Python Agent instance supplied by application code.",
                },
                "category": {"type": "string", "default": "simple_python"},
                "max_samples": {"type": "integer", "minimum": 0, "default": 5},
                "run_official_eval": {"type": "boolean", "default": True},
                "model_name": {"type": "string"},
            },
            "required": ["agent"],
            "additionalProperties": False,
        }

    def run(
        self,
        parameters: Mapping[str, Any] | None = None,
        *,
        agent: Any | None = None,
        category: str = "simple_python",
        max_samples: int = 5,
        run_official_eval: bool = True,
        model_name: str | None = None,
    ) -> dict[str, Any]:
        """Execute the Chapter 12.2.3 workflow."""
        if parameters is not None:
            allowed = {
                "agent",
                "category",
                "max_samples",
                "run_official_eval",
                "model_name",
            }
            unknown = set(parameters) - allowed
            if unknown:
                raise ValueError(
                    f"unknown BFCL evaluation parameters: {sorted(unknown)}"
                )
            if agent is not None:
                raise ValueError("provide parameters or keyword arguments, not both.")
            agent = parameters.get("agent")
            category = parameters.get("category", category)
            max_samples = parameters.get("max_samples", max_samples)
            run_official_eval = parameters.get("run_official_eval", run_official_eval)
            model_name = parameters.get("model_name", model_name)
        if agent is None or not callable(getattr(agent, "run", None)):
            raise TypeError("agent must provide a callable run(prompt) method.")
        if not isinstance(max_samples, int) or isinstance(max_samples, bool):
            raise TypeError("max_samples must be an integer.")
        if max_samples < 0:
            raise ValueError("max_samples must be zero or greater.")
        if not isinstance(run_official_eval, bool):
            raise TypeError("run_official_eval must be a boolean.")
        if model_name is not None and not isinstance(model_name, str):
            raise TypeError("model_name must be a string or None.")
        actual_model = _agent_model_name(agent)
        if (
            run_official_eval
            and model_name is not None
            and actual_model is not None
            and model_name != actual_model
        ):
            raise ValueError(
                f"model_name {model_name!r} does not match the Agent model "
                f"{actual_model!r}; refusing to misattribute BFCL results."
            )

        _print_heading("BFCL一键评估")
        print(f"评估类别: {category}")
        print(f"样本数量: {max_samples or '全部'}")
        print(f"智能体: {getattr(agent, 'name', 'Unknown')}")

        _print_heading("步骤1: 运行HelloAgents评估")
        dataset = BFCLDataset(self.bfcl_data_dir, category=category)
        evaluator = BFCLEvaluator(dataset, category=category)
        results = evaluator.evaluate(agent, max_samples=max_samples or None)
        print(f"准确率: {results['overall_accuracy']:.2%}")
        print(f"正确数: {results['correct_samples']}/{results['total_samples']}")

        _print_heading("步骤2: 导出BFCL格式结果")
        export_path = (
            self.project_root
            / "evaluation_results"
            / "bfcl_official"
            / f"BFCL_v4_{category}_result.json"
        )
        evaluator.export_to_bfcl_format(results, export_path)
        print(f"输出文件: {export_path}")

        official_model = model_name or actual_model
        _print_heading("步骤3: 运行BFCL官方评估")
        if run_official_eval:
            official = self.run_official_evaluation(
                result_file=export_path,
                model_name=official_model,
                category=category,
            )
            if official.get("result_file"):
                print(f"结果文件: {official['result_file']}")
            if official.get("command"):
                print(f"运行命令: {shlex.join(official['command'])}")
            print(f"官方评估状态: {official['status']}")
            output = (
                official.get("stdout")
                if official["status"] == "passed"
                else official.get("reason")
                or official.get("stderr")
                or official.get("stdout")
            )
            if output:
                print(_one_line(str(output)))
        else:
            official = {"status": "skipped", "reason": "run_official_eval=False"}
            print("官方评估状态: skipped")
        results["official_evaluation"] = official
        results["result_file"] = str(export_path)
        _print_heading("步骤4: 生成评估报告")
        results["report_file"] = str(self.generate_report(results))
        print(f"报告: {results['report_file']}")
        return results

    def run_official_evaluation(
        self,
        result_file: str | Path,
        model_name: str | None,
        category: str,
    ) -> dict[str, Any]:
        """Copy one exported JSONL file and run the official BFCL CLI."""
        source_file = Path(result_file).expanduser().resolve()
        if not source_file.is_file():
            raise FileNotFoundError(f"BFCL result file not found: {source_file}")
        if category not in BFCLDataset.CATEGORY_MAPPING:
            raise ValueError(f"unsupported BFCL category: {category!r}.")
        if not model_name:
            return {
                "status": "failed",
                "reason": "model_name is required for official BFCL evaluation.",
            }
        model_directory = _safe_model_directory(model_name)
        result_root = self.project_root / "result"
        score_root = self.project_root / "score"
        target = result_root / model_directory / f"BFCL_v4_{category}_result.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source_file, target)

        command = [
            self.cli_executable,
            "evaluate",
            "--model",
            model_name,
            "--test-category",
            category,
            "--partial-eval",
            "--result-dir",
            result_root.name,
            "--score-dir",
            score_root.name,
        ]
        environment = os.environ.copy()
        environment["BFCL_PROJECT_ROOT"] = str(self.project_root)
        try:
            completed = subprocess.run(
                command,
                cwd=self.project_root,
                env=environment,
                capture_output=True,
                text=True,
                timeout=600,
                check=False,
            )
        except FileNotFoundError:
            return {
                "status": "failed",
                "reason": f"BFCL CLI not found: {self.cli_executable}",
                "result_file": str(target),
                "command": command,
            }
        except subprocess.TimeoutExpired:
            return {
                "status": "failed",
                "reason": "BFCL CLI timed out after 600 seconds.",
                "result_file": str(target),
                "command": command,
            }

        score_files = sorted(
            str(path) for path in score_root.rglob(f"BFCL_v4_{category}_score.json")
        )
        return {
            "status": "passed" if completed.returncode == 0 else "failed",
            "partial_eval": True,
            "returncode": completed.returncode,
            "result_file": str(target),
            "score_files": score_files,
            "summary_file": str(score_root / "data_overall.csv"),
            "command": command,
            "stdout": completed.stdout,
            "stderr": completed.stderr,
        }

    def generate_report(
        self,
        results: Mapping[str, Any],
        output_file: str | Path | None = None,
    ) -> Path:
        """Write the detailed Chapter 12 Markdown report and return its path."""
        generated = datetime.now(UTC).astimezone()
        official = results.get("official_evaluation", {})
        accuracy = float(results.get("overall_accuracy", 0.0))
        report = f"""# BFCL评估报告

**生成时间**: {generated:%Y-%m-%d %H:%M:%S %z}

## 📊 评估概览

- **智能体**: {results.get("agent_name", "Unknown")}
- **评估类别**: {results.get("category", "Unknown")}
- **评估模式**: {results.get("evaluation_mode", "ast")}
- **总体准确率**: {accuracy:.2%}
- **正确样本数**: {results.get("correct_samples", 0)}/{results.get("total_samples", 0)}
- **官方评估状态**: {official.get("status", "not-run")}
- **是否部分评估**: {official.get("partial_eval", False)}

## 📈 详细指标

### 分类准确率

"""
        for category, metrics in results.get("category_metrics", {}).items():
            report += (
                f"- **{category}**: {metrics.get('accuracy', 0.0):.2%} "
                f"({metrics.get('correct', 0)}/{metrics.get('total', 0)})\n"
            )

        report += """
## 📝 样本详情

| 样本ID | 问题 | 预测结果 | 正确答案 | 是否正确 |
| --- | --- | --- | --- | --- |
"""
        details = results.get("detailed_results", [])
        for detail in details[:10]:
            report += (
                f"| {_md_cell(detail.get('sample_id', ''))} "
                f"| {_md_cell(_question_text(detail.get('question', '')), 60)} "
                f"| {_md_cell(detail.get('predicted', []), 60)} "
                f"| {_md_cell(detail.get('expected', []), 60)} "
                f"| {'✅' if detail.get('success') else '❌'} |\n"
            )
        if len(details) > 10:
            report += f"\n*仅显示前10个样本，共{len(details)}个样本。*\n"

        filled = round(accuracy * 50)
        report += (
            "\n## 📊 准确率可视化\n\n```text\n"
            f"准确率: {'█' * filled}{'░' * (50 - filled)} {accuracy:.2%}\n"
            "```\n\n## 💡 建议\n\n"
        )
        if accuracy >= 0.9:
            report += "- ✅ 当前样本表现优秀；扩大样本范围后再判断稳定性。\n"
        elif accuracy >= 0.7:
            report += "- ⚠️ 当前表现良好；建议重点检查失败样本的函数选择和参数。\n"
        else:
            report += "- ❌ 当前表现需要改进；建议检查输出协议、函数选择和参数构造。\n"
        if official.get("partial_eval"):
            report += "- ⚠️ 官方 CLI 运行的是部分评估，不能等同于完整排行榜成绩。\n"

        reason = official.get("reason") or official.get("stderr")
        if reason:
            report += (
                f"\n## 官方评估详情\n\n`{_md_cell(_one_line(str(reason)), 500)}`\n"
            )

        if output_file is None:
            report_dir = self.project_root / "evaluation_reports"
            report_dir.mkdir(parents=True, exist_ok=True)
            report_path = report_dir / f"bfcl_report_{generated:%Y%m%d_%H%M%S_%f}.md"
        else:
            report_path = Path(output_file).expanduser().resolve()
            report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(report, encoding="utf-8")
        return report_path


def _resolve_data_dir(value: str | Path | None, project_root: Path) -> Path:
    configured = value or os.getenv("BFCL_DATA_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    candidates = (
        project_root
        / "temp_gorilla"
        / "berkeley-function-call-leaderboard"
        / "bfcl_eval"
        / "data",
        Path.home()
        / "Documents"
        / "Project"
        / "temp_gorilla"
        / "berkeley-function-call-leaderboard"
        / "bfcl_eval"
        / "data",
    )
    return next((path for path in candidates if path.is_dir()), candidates[0])


def _agent_model_name(agent: Any) -> str | None:
    return getattr(getattr(agent, "llm", None), "model", None)


def _safe_model_directory(model_name: str) -> str:
    directory = model_name.replace("/", "_")
    if not re.fullmatch(r"[A-Za-z0-9._-]+", directory) or ".." in directory:
        raise ValueError("model_name contains unsafe path characters.")
    return directory


def _one_line(value: str) -> str:
    return " ".join(value.split())[:500]


def _question_text(question: Any) -> str:
    if isinstance(question, list):
        contents = [
            message.get("content", "")
            for turn in question
            if isinstance(turn, list)
            for message in turn
            if isinstance(message, Mapping)
        ]
        if contents:
            return " ".join(str(content) for content in contents)
    return str(question)


def _md_cell(value: Any, limit: int = 80) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    text = " ".join(text.split()).replace("|", "\\|").replace("`", "\\`")
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _print_heading(title: str) -> None:
    print("\n" + "=" * 60)
    print(title)
    print("=" * 60)


__all__ = ["BFCLEvaluationTool"]
