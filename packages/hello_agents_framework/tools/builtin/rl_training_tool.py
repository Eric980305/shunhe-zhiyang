"""Local Chapter 11 dataset, reward, training, and evaluation boundary."""

from __future__ import annotations

import json
import math
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any

from ...rl import (
    AccuracyReward,
    CombinedReward,
    LengthPenaltyReward,
    StepReward,
    evaluate_accuracy,
    format_math_dataset,
    train_grpo,
    train_sft,
)
from ..base import Tool

SUPPORTED_DATASET_SOURCE = "openai/gsm8k"
SUPPORTED_DATASET_CONFIG = "main"
SUPPORTED_FORMATS = {"sft", "rl"}
SUPPORTED_SPLITS = {"train", "test"}
MAX_PREVIEW_SAMPLES = 100
MAX_TRAIN_SAMPLES = 10_000
SUPPORTED_REWARD_TYPES = {"accuracy", "combined", "length_penalty", "step"}
SUPPORTED_ALGORITHMS = {"sft", "grpo"}
SUPPORTED_OPTIMIZERS = {"adamw_torch", "adafactor"}
SUPPORTED_REPORT_TO = {"none", "tensorboard", "wandb"}
DEFAULT_ACCURACY_TOLERANCE = 1e-6


class RLTrainingTool(Tool):
    """Orchestrate explicit local data, reward, training, and evaluation operations."""

    name = "rl_training"
    description = (
        "Prepare explicitly sourced SFT/RL samples, create rewards, train with TRL, "
        "or evaluate a local model."
    )

    def __init__(
        self,
        *,
        dataset_source: str = SUPPORTED_DATASET_SOURCE,
        dataset_config: str = SUPPORTED_DATASET_CONFIG,
        dataset_revision: str = "main",
        cache_dir: str | Path | None = None,
    ) -> None:
        self.dataset_source = self._supported_dataset_source(dataset_source)
        self.dataset_config = self._supported_dataset_config(dataset_config)
        self.dataset_revision = self._required_text(dataset_revision, "dataset_revision")
        self.cache_dir = (
            Path(cache_dir).expanduser().resolve()
            if cache_dir is not None
            else (Path.home() / ".cache" / "huggingface").resolve()
        )
        self.reward_functions: dict[
            str, Callable[..., Sequence[float]]
        ] = {}
        self.datasets: dict[str, Any] = {}

    @property
    def parameters(self) -> dict[str, Any]:
        return {
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": ["load_dataset", "create_reward", "train", "evaluate"],
                },
                "dataset_source": {
                    "type": "string",
                    "enum": [SUPPORTED_DATASET_SOURCE],
                    "description": "Hugging Face dataset repository ID.",
                },
                "dataset_config": {
                    "type": "string",
                    "enum": [SUPPORTED_DATASET_CONFIG],
                    "description": "Named dataset configuration.",
                },
                "dataset_revision": {
                    "type": "string",
                    "description": "Explicit Hugging Face dataset revision.",
                },
                "split": {"type": "string", "enum": sorted(SUPPORTED_SPLITS)},
                "format": {"type": "string", "enum": sorted(SUPPORTED_FORMATS)},
                "max_samples": {
                    "oneOf": [
                        {
                            "type": "integer",
                            "minimum": 1,
                            "maximum": MAX_TRAIN_SAMPLES,
                        },
                        {"type": "null"},
                    ],
                },
                "cache_dir": {
                    "type": "string",
                    "description": "Explicit local Hugging Face dataset cache directory.",
                },
                "tokenizer_source": {
                    "type": "string",
                    "description": "Explicit local tokenizer directory.",
                },
                "reward_type": {
                    "type": "string",
                    "enum": sorted(SUPPORTED_REWARD_TYPES),
                },
                "tolerance": {
                    "type": "number",
                    "minimum": 0,
                    "default": DEFAULT_ACCURACY_TOLERANCE,
                },
                "max_length": {
                    "type": "integer",
                    "minimum": 1,
                    "default": 1024,
                },
                "penalty_weight": {
                    "type": "number",
                    "minimum": 0,
                    "default": 0.001,
                },
                "step_bonus": {
                    "type": "number",
                    "minimum": 0,
                    "default": 0.1,
                },
                "algorithm": {
                    "type": "string",
                    "enum": sorted(SUPPORTED_ALGORITHMS),
                },
                "dataset": {
                    "type": "string",
                    "description": "Name of a dataset registered in this tool instance.",
                },
                "reward": {
                    "type": "string",
                    "description": "Name of a reward registered in this tool instance.",
                },
                "reward_config": {"type": "object"},
                "model_name": {"type": "string"},
                "model_path": {"type": "string"},
                "output_dir": {"type": "string"},
                "num_epochs": {"type": "integer", "minimum": 1},
                "batch_size": {"type": "integer", "minimum": 1},
                "gradient_accumulation_steps": {"type": "integer", "minimum": 1},
                "completion_only_loss": {"type": "boolean"},
                "use_lora": {"type": "boolean"},
                "learning_rate": {"type": "number", "exclusiveMinimum": 0},
                "weight_decay": {"type": "number", "minimum": 0},
                "warmup_ratio": {"type": "number", "minimum": 0, "maximum": 1},
                "optimizer": {
                    "type": "string",
                    "enum": sorted(SUPPORTED_OPTIMIZERS),
                },
                "logging_steps": {"type": "integer", "minimum": 1},
                "save_steps": {"type": "integer", "minimum": 1},
                "lora_rank": {"type": "integer", "minimum": 1},
                "lora_alpha": {"type": "integer", "minimum": 1},
                "lora_target_modules": {
                    "oneOf": [
                        {"type": "string"},
                        {"type": "array", "items": {"type": "string"}, "minItems": 1},
                    ]
                },
                "num_generations": {"type": "integer", "minimum": 2},
                "ds3_gather_for_generation": {"type": "boolean"},
                "max_new_tokens": {"type": "integer", "minimum": 1},
                "top_k": {"type": "integer", "minimum": 1},
                "seed": {"type": "integer", "minimum": 0},
                "return_details": {"type": "boolean"},
                "temperature": {"type": "number", "exclusiveMinimum": 0},
                "kl_coef": {"type": "number", "minimum": 0},
                "clip_range": {
                    "type": "number",
                    "exclusiveMinimum": 0,
                    "maximum": 1,
                },
                "report_to": {
                    "type": "string",
                    "enum": sorted(SUPPORTED_REPORT_TO),
                },
                "run_name": {"type": "string"},
                "log_completions": {"type": "boolean"},
                "gradient_checkpointing": {"type": "boolean"},
                "bf16": {"type": "boolean"},
                "fp16": {"type": "boolean"},
                "max_grad_norm": {
                    "type": "number",
                    "exclusiveMinimum": 0,
                },
            },
            "required": ["action"],
            "additionalProperties": False,
        }

    def run(self, parameters: Mapping[str, Any]) -> str:
        if not isinstance(parameters, Mapping):
            raise TypeError("parameters must be a mapping.")
        values = dict(parameters)
        action = self._required_text(values.get("action"), "action")
        if action == "load_dataset":
            return self._load_dataset(values)
        if action == "create_reward":
            return self._create_reward(values)
        if action == "train":
            return self._train(values)
        if action == "evaluate":
            return self._evaluate(values)
        raise ValueError(f"unsupported action: {action}")

    def register_dataset(self, name: str, dataset: Any) -> None:
        """Register one in-memory dataset for reuse by later train actions."""
        key = self._required_text(name, "dataset name")
        if not hasattr(dataset, "column_names") or not hasattr(dataset, "select"):
            raise TypeError("dataset must provide column_names and select().")
        self.datasets[key] = dataset

    def register_reward_function(
        self, name: str, reward_function: Callable[..., Sequence[float]]
    ) -> None:
        """Register one callable reward for reuse by later GRPO actions."""
        key = self._required_text(name, "reward name")
        if not callable(reward_function):
            raise TypeError("reward_function must be callable.")
        self.reward_functions[key] = reward_function

    def _load_dataset(self, values: dict[str, Any]) -> str:
        expected = {
            "action",
            "dataset_source",
            "dataset_config",
            "dataset_revision",
            "split",
            "format",
            "max_samples",
            "cache_dir",
            "tokenizer_source",
        }
        self._validate_fields(values, expected)

        dataset_source = self._required_text(values["dataset_source"], "dataset_source")
        dataset_config = self._required_text(values["dataset_config"], "dataset_config")
        dataset_revision = self._required_text(values["dataset_revision"], "dataset_revision")
        split = self._choice(values["split"], "split", SUPPORTED_SPLITS)
        format_type = self._choice(values["format"], "format", SUPPORTED_FORMATS)
        max_samples = self._sample_limit(values["max_samples"])
        cache_dir = Path(self._required_text(values["cache_dir"], "cache_dir")).expanduser().resolve()
        tokenizer_source = Path(
            self._required_text(values["tokenizer_source"], "tokenizer_source")
        ).expanduser().resolve()

        if dataset_source != SUPPORTED_DATASET_SOURCE:
            raise ValueError(f"unsupported dataset_source: {dataset_source}")
        if dataset_config != SUPPORTED_DATASET_CONFIG:
            raise ValueError(f"unsupported dataset_config: {dataset_config}")
        if not tokenizer_source.is_dir():
            raise FileNotFoundError(f"tokenizer_source is not a directory: {tokenizer_source}")

        source_dataset, formatted = self._prepare_dataset(
            dataset_source=dataset_source,
            dataset_config=dataset_config,
            dataset_revision=dataset_revision,
            split=split,
            cache_dir=cache_dir,
            tokenizer_source=tokenizer_source,
            format_type=format_type,
            max_samples=max_samples,
        )

        result = {
            "status": "success",
            "dataset_source": dataset_source,
            "dataset_url": f"https://huggingface.co/datasets/{dataset_source}",
            "dataset_config": dataset_config,
            "dataset_revision": dataset_revision,
            "split": split,
            "cache_dir": str(cache_dir),
            "source_cache_files": sorted(
                {
                    entry["filename"]
                    for entry in source_dataset.cache_files
                    if isinstance(entry.get("filename"), str)
                }
            ),
            "tokenizer_source": str(tokenizer_source),
            "format": format_type,
            "dataset_size": len(formatted),
            "sample_keys": list(formatted.column_names),
            "samples": [formatted[index] for index in range(len(formatted))],
        }
        return json.dumps(result, ensure_ascii=False, indent=2)

    def _create_reward(self, values: dict[str, Any]) -> str:
        if "reward_type" not in values:
            raise ValueError("missing required parameters: reward_type")
        reward_type = self._choice(values["reward_type"], "reward_type", SUPPORTED_REWARD_TYPES)
        reward: AccuracyReward | CombinedReward | LengthPenaltyReward | StepReward
        if reward_type == "accuracy":
            self._validate_fields(values, {"action", "reward_type"}, optional={"tolerance"})
            reward = AccuracyReward(
                tolerance=values.get("tolerance", DEFAULT_ACCURACY_TOLERANCE)
            )
        elif reward_type == "length_penalty":
            self._validate_fields(
                values,
                {"action", "reward_type"},
                optional={"max_length", "penalty_weight", "tolerance"},
            )
            reward = LengthPenaltyReward(
                max_length=values.get("max_length", 1024),
                penalty_weight=values.get("penalty_weight", 0.001),
                tolerance=values.get("tolerance", DEFAULT_ACCURACY_TOLERANCE),
            )
        elif reward_type == "step":
            self._validate_fields(
                values,
                {"action", "reward_type"},
                optional={"step_bonus", "tolerance"},
            )
            reward = StepReward(
                step_bonus=values.get("step_bonus", 0.1),
                tolerance=values.get("tolerance", DEFAULT_ACCURACY_TOLERANCE),
            )
        else:
            self._validate_fields(
                values,
                {"action", "reward_type"},
                optional={"reward_config"},
            )
            reward = self._combined_reward(values.get("reward_config", {}))
        self.reward_functions[reward_type] = reward
        result: dict[str, Any] = {
            "status": "success",
            "reward_type": reward_type,
            "description": reward.description,
            "tolerance": reward.tolerance,
            "reward_timing": "terminal",
            "sparse": isinstance(reward, AccuracyReward),
        }
        if isinstance(reward, CombinedReward):
            result["components"] = {
                "accuracy_weight": reward.accuracy_weight,
                "length_weight": reward.length_weight,
                "step_weight": reward.step_weight,
                "max_length": reward.length_reward.max_length,
                "penalty_weight": reward.length_reward.penalty_weight,
                "step_bonus": reward.step_reward.step_bonus,
            }
        elif isinstance(reward, LengthPenaltyReward):
            result.update(
                {
                    "max_length": reward.max_length,
                    "penalty_weight": reward.penalty_weight,
                    "length_unit": reward.length_unit,
                    "accuracy_gated": True,
                }
            )
        elif isinstance(reward, StepReward):
            result.update(
                {
                    "step_bonus": reward.step_bonus,
                    "step_detection": reward.step_detection,
                    "accuracy_gated": True,
                }
            )
        return json.dumps(result, ensure_ascii=False, indent=2)

    def _combined_reward(self, config: Any) -> CombinedReward:
        if not isinstance(config, Mapping):
            raise TypeError("reward_config must be a mapping.")
        self._validate_fields(dict(config), {"components"})
        components = config["components"]
        if not isinstance(components, list) or not components:
            raise TypeError("reward_config.components must be a non-empty list.")

        settings: dict[str, Any] = {
            "accuracy_weight": 0.0,
            "length_weight": 0.0,
            "step_weight": 0.0,
        }
        seen: set[str] = set()
        for raw_component in components:
            if not isinstance(raw_component, Mapping):
                raise TypeError("each reward component must be a mapping.")
            component = dict(raw_component)
            component_type = self._choice(
                component.get("type"),
                "reward component type",
                {"accuracy", "length_penalty", "step"},
            )
            if component_type in seen:
                raise ValueError(f"duplicate reward component: {component_type}")
            seen.add(component_type)
            weight = self._bounded_number(
                component.get("weight", 1.0),
                "reward component weight",
                minimum=0.0,
                maximum=100.0,
            )
            if component_type == "accuracy":
                self._validate_fields(component, {"type"}, optional={"weight"})
                settings["accuracy_weight"] = weight
            elif component_type == "length_penalty":
                self._validate_fields(
                    component,
                    {"type"},
                    optional={"weight", "target_length", "penalty_weight"},
                )
                settings["length_weight"] = weight
                settings["max_length"] = self._positive_int(
                    component.get("target_length", 200),
                    "target_length",
                    maximum=1_000_000,
                )
                settings["penalty_weight"] = self._bounded_number(
                    component.get("penalty_weight", 0.001),
                    "penalty_weight",
                    minimum=0.0,
                    maximum=1.0,
                )
            else:
                self._validate_fields(
                    component,
                    {"type"},
                    optional={"weight", "step_bonus"},
                )
                settings["step_weight"] = weight
                settings["step_bonus"] = self._bounded_number(
                    component.get("step_bonus", 0.1),
                    "step_bonus",
                    minimum=0.0,
                    maximum=100.0,
                )
        return CombinedReward(**settings)

    def _train(self, values: dict[str, Any]) -> str:
        required = {
            "action",
            "algorithm",
            "model_name",
            "output_dir",
            "num_epochs",
            "batch_size",
            "use_lora",
        }
        optional = {
            "max_samples",
            "custom_dataset",
            "dataset",
            "custom_reward",
            "reward",
            "reward_type",
            "reward_config",
            "split",
            "learning_rate",
            "weight_decay",
            "warmup_ratio",
            "optimizer",
            "logging_steps",
            "save_steps",
            "lora_rank",
            "lora_alpha",
            "lora_target_modules",
            "num_generations",
            "max_new_tokens",
            "temperature",
            "kl_coef",
            "clip_range",
            "report_to",
            "run_name",
            "log_completions",
            "gradient_checkpointing",
            "bf16",
            "fp16",
            "max_grad_norm",
            "max_length",
            "gradient_accumulation_steps",
            "completion_only_loss",
            "ds3_gather_for_generation",
        }
        self._validate_fields(values, required, optional=optional)
        algorithm = self._choice(values["algorithm"], "algorithm", SUPPORTED_ALGORITHMS)
        model_path = Path(self._required_text(values["model_name"], "model_name")).expanduser().resolve()
        output_dir = Path(self._required_text(values["output_dir"], "output_dir")).expanduser().resolve()
        num_epochs = self._positive_int(values["num_epochs"], "num_epochs", maximum=100)
        batch_size = self._positive_int(values["batch_size"], "batch_size", maximum=256)
        use_lora = self._boolean(values["use_lora"], "use_lora")
        bf16 = self._boolean(values.get("bf16", False), "bf16")
        fp16 = self._boolean(values.get("fp16", False), "fp16")
        if bf16 and fp16:
            raise ValueError("bf16 and fp16 cannot both be true.")
        self._require_model_directory(model_path, "model_name")
        if output_dir.exists() and any(output_dir.iterdir()):
            raise FileExistsError(f"output_dir is not empty: {output_dir}")

        dataset, dataset_source, dataset_name = self._resolve_training_dataset(
            values,
            algorithm=algorithm,
            model_path=model_path,
        )
        common = {
            "model_path": model_path,
            "tokenizer_path": model_path,
            "dataset": dataset,
            "output_dir": output_dir,
            "num_epochs": num_epochs,
            "batch_size": batch_size,
            "use_lora": use_lora,
        }
        if algorithm == "sft":
            grpo_only = {
                "custom_reward",
                "reward",
                "reward_type",
                "reward_config",
                "num_generations",
                "max_new_tokens",
                "temperature",
                "kl_coef",
                "clip_range",
                "log_completions",
            }
            supplied = sorted(grpo_only & values.keys())
            if supplied:
                raise ValueError(
                    "GRPO-only parameters are not supported by SFT: "
                    + ", ".join(supplied)
                )
            training = train_sft(
                **common,
                learning_rate=self._positive_number(
                    values.get("learning_rate", 5e-5), "learning_rate"
                ),
                weight_decay=self._bounded_number(
                    values.get("weight_decay", 0.01),
                    "weight_decay",
                    minimum=0.0,
                    maximum=1.0,
                ),
                warmup_ratio=self._bounded_number(
                    values.get("warmup_ratio", 0.1),
                    "warmup_ratio",
                    minimum=0.0,
                    maximum=1.0,
                ),
                optimizer=self._choice(
                    values.get("optimizer", "adamw_torch"),
                    "optimizer",
                    SUPPORTED_OPTIMIZERS,
                ),
                logging_steps=self._positive_int(
                    values.get("logging_steps", 10),
                    "logging_steps",
                    maximum=1_000_000,
                ),
                save_steps=(
                    self._positive_int(
                        values["save_steps"], "save_steps", maximum=1_000_000
                    )
                    if "save_steps" in values
                    else None
                ),
                lora_rank=self._positive_int(
                    values.get("lora_rank", 8), "lora_rank", maximum=1024
                ),
                lora_alpha=self._positive_int(
                    values.get("lora_alpha", 16), "lora_alpha", maximum=65_536
                ),
                lora_target_modules=self._target_modules(
                    values.get("lora_target_modules", "all-linear")
                ),
                max_length=self._positive_int(
                    values.get("max_length", 512), "max_length", maximum=65_536
                ),
                gradient_accumulation_steps=self._positive_int(
                    values.get("gradient_accumulation_steps", 1),
                    "gradient_accumulation_steps",
                    maximum=1024,
                ),
                completion_only_loss=self._boolean(
                    values.get("completion_only_loss", False),
                    "completion_only_loss",
                ),
                gradient_checkpointing=self._boolean(
                    values.get("gradient_checkpointing", True),
                    "gradient_checkpointing",
                ),
                bf16=True if bf16 else None,
                fp16=fp16,
                max_grad_norm=self._positive_number(
                    values.get("max_grad_norm", 1.0), "max_grad_norm"
                ),
                report_to=self._choice(
                    values.get("report_to", "none"),
                    "report_to",
                    SUPPORTED_REPORT_TO,
                ),
                run_name=(
                    self._required_text(values["run_name"], "run_name")
                    if "run_name" in values
                    else None
                ),
            )
            reward_name = None
        else:
            sft_only = {
                "completion_only_loss",
                "gradient_accumulation_steps",
                "max_length",
                "weight_decay",
            }
            supplied = sorted(sft_only & values.keys())
            if supplied:
                raise ValueError(
                    "SFT-only parameters are not supported by GRPO: "
                    + ", ".join(supplied)
                )
            reward, reward_name = self._resolve_training_reward(values, dataset_name)
            num_generations = self._positive_int(
                values.get("num_generations", 4),
                "num_generations",
                maximum=64,
            )
            if num_generations < 2:
                raise ValueError("num_generations must be at least 2.")
            report_to = self._choice(
                values.get("report_to", "none"),
                "report_to",
                SUPPORTED_REPORT_TO,
            )
            run_name = (
                self._required_text(values["run_name"], "run_name")
                if "run_name" in values
                else None
            )
            log_completions = self._boolean(
                values.get("log_completions", False),
                "log_completions",
            )
            if log_completions and report_to != "wandb":
                raise ValueError("log_completions requires report_to='wandb'.")
            training = train_grpo(
                **common,
                reward=reward,
                learning_rate=self._positive_number(
                    values.get("learning_rate", 1e-5), "learning_rate"
                ),
                warmup_ratio=self._bounded_number(
                    values.get("warmup_ratio", 0.1),
                    "warmup_ratio",
                    minimum=0.0,
                    maximum=1.0,
                ),
                optimizer=self._choice(
                    values.get("optimizer", "adamw_torch"),
                    "optimizer",
                    SUPPORTED_OPTIMIZERS,
                ),
                logging_steps=self._positive_int(
                    values.get("logging_steps", 10),
                    "logging_steps",
                    maximum=1_000_000,
                ),
                save_steps=(
                    self._positive_int(
                        values["save_steps"], "save_steps", maximum=1_000_000
                    )
                    if "save_steps" in values
                    else None
                ),
                num_generations=num_generations,
                max_new_tokens=self._positive_int(
                    values.get("max_new_tokens", 256),
                    "max_new_tokens",
                    maximum=65_536,
                ),
                temperature=self._positive_number(
                    values.get("temperature", 0.8), "temperature"
                ),
                kl_coef=self._bounded_number(
                    values.get("kl_coef", 0.05),
                    "kl_coef",
                    minimum=0.0,
                    maximum=10.0,
                ),
                clip_range=self._bounded_number(
                    values.get("clip_range", 0.2),
                    "clip_range",
                    minimum=1e-12,
                    maximum=1.0,
                ),
                lora_rank=(
                    self._positive_int(
                        values["lora_rank"], "lora_rank", maximum=1024
                    )
                    if "lora_rank" in values
                    else None
                ),
                lora_alpha=(
                    self._positive_int(
                        values["lora_alpha"], "lora_alpha", maximum=65_536
                    )
                    if "lora_alpha" in values
                    else None
                ),
                lora_target_modules=(
                    self._target_modules(values["lora_target_modules"])
                    if "lora_target_modules" in values
                    else None
                ),
                report_to=report_to,
                run_name=run_name,
                log_completions=log_completions,
                gradient_checkpointing=self._boolean(
                    values.get("gradient_checkpointing", True),
                    "gradient_checkpointing",
                ),
                bf16=True if bf16 else None,
                fp16=fp16,
                max_grad_norm=self._positive_number(
                    values.get("max_grad_norm", 1.0),
                    "max_grad_norm",
                ),
                ds3_gather_for_generation=self._boolean(
                    values.get("ds3_gather_for_generation", True),
                    "ds3_gather_for_generation",
                ),
            )

        result = {
            "status": "success",
            "algorithm": algorithm.upper(),
            "model": str(model_path),
            "output_dir": str(output_dir),
            "dataset_source": dataset_source,
            "dataset_revision": (
                self.dataset_revision if dataset_source == self.dataset_source else None
            ),
            "cache_dir": (
                str(self.cache_dir) if dataset_source == self.dataset_source else None
            ),
            "dataset_size": len(dataset),
            "num_samples": len(dataset),
            "reward": reward_name,
            "num_epochs": num_epochs,
            "batch_size": batch_size,
            **training,
        }
        return json.dumps(result, ensure_ascii=False, indent=2)

    def _resolve_training_dataset(
        self,
        values: dict[str, Any],
        *,
        algorithm: str,
        model_path: Path,
    ) -> tuple[Any, str, str | None]:
        direct_dataset = values.get("custom_dataset")
        registered_name = values.get("dataset")
        if direct_dataset is not None and registered_name is not None:
            raise ValueError("custom_dataset and dataset cannot be used together.")

        dataset_name: str | None = None
        if direct_dataset is not None:
            dataset = direct_dataset
            dataset_source = "custom_dataset"
        elif registered_name is not None:
            dataset_name = self._required_text(registered_name, "dataset")
            if dataset_name not in self.datasets:
                raise ValueError(f"unknown registered dataset: {dataset_name}")
            dataset = self.datasets[dataset_name]
            dataset_source = f"registered:{dataset_name}"
        else:
            if "max_samples" not in values:
                raise ValueError("max_samples is required for the configured Hub dataset.")
            max_samples = self._optional_sample_limit(values["max_samples"])
            _, dataset = self._prepare_dataset(
                dataset_source=self.dataset_source,
                dataset_config=self.dataset_config,
                dataset_revision=self.dataset_revision,
                split=self._choice(values.get("split", "train"), "split", SUPPORTED_SPLITS),
                cache_dir=self.cache_dir,
                tokenizer_source=model_path,
                format_type="sft" if algorithm == "sft" else "rl",
                max_samples=max_samples,
            )
            return dataset, self.dataset_source, None

        dataset = self._validate_custom_dataset(dataset, algorithm)
        if "max_samples" in values and values["max_samples"] is not None:
            max_samples = self._sample_limit(
                values["max_samples"], maximum=MAX_TRAIN_SAMPLES
            )
            dataset = dataset.select(range(min(max_samples, len(dataset))))
        return dataset, dataset_source, dataset_name

    def _resolve_training_reward(
        self, values: dict[str, Any], dataset_name: str | None
    ) -> tuple[Callable[..., Sequence[float]], str]:
        direct_reward = values.get("custom_reward")
        registered_name = values.get("reward")
        configured_type = values.get("reward_type")
        selected = sum(
            item is not None
            for item in (direct_reward, registered_name, configured_type)
        )
        if selected > 1:
            raise ValueError(
                "custom_reward, reward, and reward_type cannot be used together."
            )
        if "reward_config" in values and configured_type is None:
            raise ValueError("reward_config requires reward_type.")
        if direct_reward is not None:
            if not callable(direct_reward):
                raise TypeError("custom_reward must be callable.")
            return direct_reward, "custom_reward"
        if configured_type is not None:
            reward_type = self._choice(
                configured_type,
                "reward_type",
                SUPPORTED_REWARD_TYPES,
            )
            config = values.get("reward_config", {})
            if not isinstance(config, Mapping):
                raise TypeError("reward_config must be a mapping.")
            if reward_type == "combined":
                return self._combined_reward(config), "combined"
            allowed = {
                "accuracy": {"tolerance"},
                "length_penalty": {
                    "target_length",
                    "max_length",
                    "penalty_weight",
                    "tolerance",
                },
                "step": {"step_bonus", "tolerance"},
            }[reward_type]
            self._validate_fields(dict(config), set(), optional=allowed)
            tolerance = config.get("tolerance", DEFAULT_ACCURACY_TOLERANCE)
            if reward_type == "accuracy":
                return AccuracyReward(tolerance=tolerance), "accuracy"
            if reward_type == "length_penalty":
                if "target_length" in config and "max_length" in config:
                    raise ValueError("use only one of target_length or max_length.")
                return (
                    LengthPenaltyReward(
                        max_length=config.get(
                            "target_length",
                            config.get("max_length", 1024),
                        ),
                        penalty_weight=config.get("penalty_weight", 0.001),
                        tolerance=tolerance,
                    ),
                    "length_penalty",
                )
            return (
                StepReward(
                    step_bonus=config.get("step_bonus", 0.1),
                    tolerance=tolerance,
                ),
                "step",
            )
        if registered_name is not None:
            reward_name = self._required_text(registered_name, "reward")
        elif dataset_name in self.reward_functions:
            reward_name = dataset_name
        else:
            return AccuracyReward(tolerance=DEFAULT_ACCURACY_TOLERANCE), "accuracy"
        if reward_name not in self.reward_functions:
            raise ValueError(f"unknown registered reward: {reward_name}")
        return self.reward_functions[reward_name], f"registered:{reward_name}"

    @staticmethod
    def _validate_custom_dataset(dataset: Any, algorithm: str) -> Any:
        if not hasattr(dataset, "column_names") or not hasattr(dataset, "select"):
            raise TypeError("custom dataset must provide column_names and select().")
        columns = set(dataset.column_names)
        required = (
            {"prompt", "completion"}
            if algorithm == "sft"
            else {"question", "prompt", "ground_truth", "full_answer"}
        )
        missing = required - columns
        if missing:
            raise ValueError(
                f"{algorithm} dataset is missing columns: "
                + ", ".join(sorted(missing))
            )
        if algorithm == "sft" and "text" not in columns:
            dataset = dataset.map(lambda row: {"text": row["prompt"] + row["completion"]})
        return dataset

    def _evaluate(self, values: dict[str, Any]) -> str:
        required = {"action", "model_path", "max_samples", "use_lora"}
        self._validate_fields(
            values,
            required,
            optional={
                "dataset",
                "top_k",
                "temperature",
                "max_new_tokens",
                "seed",
                "return_details",
            },
        )
        model_path = Path(self._required_text(values["model_path"], "model_path")).expanduser().resolve()
        max_samples = self._sample_limit(values["max_samples"], maximum=MAX_TRAIN_SAMPLES)
        use_lora = self._boolean(values["use_lora"], "use_lora")
        self._require_model_directory(model_path, "model_path")

        if "dataset" in values:
            dataset_name = self._required_text(values["dataset"], "dataset")
            if dataset_name not in self.datasets:
                raise ValueError(f"unknown registered dataset: {dataset_name}")
            dataset = self._validate_custom_dataset(
                self.datasets[dataset_name],
                "grpo",
            )
            dataset = dataset.select(range(min(max_samples, len(dataset))))
            dataset_source = f"registered:{dataset_name}"
            dataset_revision = None
            cache_dir = None
        else:
            _, dataset = self._prepare_dataset(
                dataset_source=self.dataset_source,
                dataset_config=self.dataset_config,
                dataset_revision=self.dataset_revision,
                split="test",
                cache_dir=self.cache_dir,
                tokenizer_source=model_path,
                format_type="rl",
                max_samples=max_samples,
            )
            dataset_source = self.dataset_source
            dataset_revision = self.dataset_revision
            cache_dir = str(self.cache_dir)
        metrics = evaluate_accuracy(
            model_path=model_path,
            dataset=dataset,
            reward=AccuracyReward(tolerance=DEFAULT_ACCURACY_TOLERANCE),
            top_k=self._positive_int(
                values.get("top_k", 1),
                "top_k",
                maximum=32,
            ),
            temperature=self._positive_number(
                values.get("temperature", 0.8),
                "temperature",
            ),
            max_new_tokens=self._positive_int(
                values.get("max_new_tokens", 128),
                "max_new_tokens",
                maximum=65_536,
            ),
            seed=self._non_negative_int(values.get("seed", 42), "seed"),
            return_details=self._boolean(
                values.get("return_details", False),
                "return_details",
            ),
        )
        actual_lora = metrics.get("parameter_mode") == "lora"
        if actual_lora != use_lora:
            expected = "LoRA adapter" if use_lora else "full model"
            raise RuntimeError(f"model_path does not contain the expected {expected}: {model_path}")
        result = {
            "status": "success",
            "model_path": str(model_path),
            "dataset_source": dataset_source,
            "dataset_revision": dataset_revision,
            "cache_dir": cache_dir,
            **metrics,
        }
        return json.dumps(result, ensure_ascii=False, indent=2)

    @staticmethod
    def _validate_fields(
        values: dict[str, Any], required: set[str], *, optional: set[str] | None = None
    ) -> None:
        optional = optional or set()
        missing = sorted(required - set(values))
        if missing:
            raise ValueError("missing required parameters: " + ", ".join(missing))
        unexpected = sorted(set(values) - required - optional)
        if unexpected:
            raise ValueError("unexpected parameters: " + ", ".join(unexpected))

    def _prepare_dataset(
        self,
        *,
        dataset_source: str,
        dataset_config: str,
        dataset_revision: str,
        split: str,
        cache_dir: Path,
        tokenizer_source: Path,
        format_type: str,
        max_samples: int | None,
    ) -> tuple[Any, Any]:
        source_dataset = self._load_source_dataset(
            dataset_source=dataset_source,
            dataset_config=dataset_config,
            dataset_revision=dataset_revision,
            split=split,
            cache_dir=cache_dir,
        )
        selected = (
            source_dataset
            if max_samples is None
            else source_dataset.select(range(min(max_samples, len(source_dataset))))
        )
        tokenizer = self._load_tokenizer(tokenizer_source)
        formatted = format_math_dataset(
            selected,
            format_type=format_type,
            tokenizer=tokenizer,
        )
        return source_dataset, formatted

    @staticmethod
    def _load_source_dataset(
        *,
        dataset_source: str,
        dataset_config: str,
        dataset_revision: str,
        split: str,
        cache_dir: Path,
    ) -> Any:
        from datasets import load_dataset

        return load_dataset(
            dataset_source,
            dataset_config,
            revision=dataset_revision,
            split=split,
            cache_dir=str(cache_dir),
        )

    @staticmethod
    def _load_tokenizer(tokenizer_source: Path) -> Any:
        from transformers import AutoTokenizer

        return AutoTokenizer.from_pretrained(str(tokenizer_source), local_files_only=True)

    @staticmethod
    def _required_text(value: Any, field: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field} must be a non-empty string.")
        return value.strip()

    @classmethod
    def _choice(cls, value: Any, field: str, choices: set[str]) -> str:
        normalized = cls._required_text(value, field).lower()
        if normalized not in choices:
            raise ValueError(f"unsupported {field}: {normalized}")
        return normalized

    @staticmethod
    def _sample_limit(value: Any, *, maximum: int = MAX_PREVIEW_SAMPLES) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError("max_samples must be an integer.")
        if not 1 <= value <= maximum:
            raise ValueError(f"max_samples must be between 1 and {maximum}.")
        return value

    @classmethod
    def _optional_sample_limit(cls, value: Any) -> int | None:
        if value is None:
            return None
        return cls._sample_limit(value, maximum=MAX_TRAIN_SAMPLES)

    @staticmethod
    def _positive_number(value: Any, field: str) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise TypeError(f"{field} must be a number.")
        number = float(value)
        if not math.isfinite(number) or number <= 0:
            raise ValueError(f"{field} must be finite and positive.")
        return number

    @staticmethod
    def _bounded_number(
        value: Any, field: str, *, minimum: float, maximum: float
    ) -> float:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise TypeError(f"{field} must be a number.")
        number = float(value)
        if not math.isfinite(number) or not minimum <= number <= maximum:
            raise ValueError(f"{field} must be between {minimum} and {maximum}.")
        return number

    @classmethod
    def _target_modules(cls, value: Any) -> str | list[str]:
        if isinstance(value, str):
            return cls._required_text(value, "lora_target_modules")
        if not isinstance(value, list) or not value:
            raise TypeError("lora_target_modules must be a string or non-empty list.")
        return [cls._required_text(item, "lora_target_modules item") for item in value]

    @classmethod
    def _supported_dataset_source(cls, value: Any) -> str:
        source = cls._required_text(value, "dataset_source")
        if source != SUPPORTED_DATASET_SOURCE:
            raise ValueError(f"unsupported dataset_source: {source}")
        return source

    @classmethod
    def _supported_dataset_config(cls, value: Any) -> str:
        config = cls._required_text(value, "dataset_config")
        if config != SUPPORTED_DATASET_CONFIG:
            raise ValueError(f"unsupported dataset_config: {config}")
        return config

    @staticmethod
    def _require_model_directory(path: Path, field: str) -> None:
        is_adapter = (path / "adapter_config.json").is_file()
        required_files = (
            ("tokenizer_config.json",)
            if is_adapter
            else ("config.json", "tokenizer_config.json")
        )
        missing = [name for name in required_files if not (path / name).is_file()]
        has_weights = bool(list(path.glob("*.safetensors")))
        if not path.is_dir() or missing or not has_weights:
            details = ", ".join(missing) if missing else "model or adapter weights"
            raise FileNotFoundError(f"incomplete {field} directory {path}: missing {details}")

    @staticmethod
    def _positive_int(value: Any, field: str, *, maximum: int) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError(f"{field} must be an integer.")
        if not 1 <= value <= maximum:
            raise ValueError(f"{field} must be between 1 and {maximum}.")
        return value

    @staticmethod
    def _non_negative_int(value: Any, field: str) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError(f"{field} must be an integer.")
        if value < 0:
            raise ValueError(f"{field} must be non-negative.")
        return value

    @staticmethod
    def _boolean(value: Any, field: str) -> bool:
        if not isinstance(value, bool):
            raise TypeError(f"{field} must be a boolean.")
        return value


__all__ = ["RLTrainingTool"]
