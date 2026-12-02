"""Thin TRL training functions for the local Chapter 11 framework."""

from __future__ import annotations

import json
import os
from collections.abc import Callable, Sequence
from pathlib import Path
from time import perf_counter
from typing import Any

from .evaluation import build_evaluation_details, compute_evaluation_metrics


def _write_training_metrics(
    trainer: Any,
    output_dir: Path,
    metric_keys: tuple[str, ...],
) -> tuple[list[dict[str, Any]], Path]:
    history = [
        {key: entry[key] for key in metric_keys if key in entry}
        for entry in getattr(trainer.state, "log_history", [])
        if any(key in entry for key in metric_keys if key not in {"step", "epoch"})
    ]
    metrics_path = output_dir / "training_metrics.jsonl"
    metrics_path.parent.mkdir(parents=True, exist_ok=True)
    metrics_path.write_text(
        "".join(
            json.dumps(entry, ensure_ascii=False) + "\n"
            for entry in history
        ),
        encoding="utf-8",
    )
    return history, metrics_path


def _distributed_world_size() -> int:
    try:
        world_size = int(os.environ.get("WORLD_SIZE", "1"))
    except ValueError as exc:
        raise ValueError("WORLD_SIZE must be an integer.") from exc
    if world_size < 1:
        raise ValueError("WORLD_SIZE must be positive.")
    return world_size


def _save_training_artifacts(
    trainer: Any,
    tokenizer: Any,
    output_dir: Path,
    metric_keys: tuple[str, ...],
) -> tuple[list[dict[str, Any]], Path]:
    """Let Trainer coordinate ZeRO saves and keep auxiliary writes on rank zero."""
    trainer.save_model(str(output_dir))
    is_main = getattr(trainer, "is_world_process_zero", lambda: True)()
    metrics_path = output_dir / "training_metrics.jsonl"
    if is_main:
        tokenizer.save_pretrained(str(output_dir))
        history, metrics_path = _write_training_metrics(trainer, output_dir, metric_keys)
    else:
        history = []
    wait = getattr(getattr(trainer, "accelerator", None), "wait_for_everyone", None)
    if callable(wait):
        wait()
    return history, metrics_path


def create_lora_config(
    *,
    rank: int = 8,
    alpha: int = 16,
    target_modules: str | list[str] = "all-linear",
    dropout: float = 0.05,
) -> Any:
    """Return a LoRA configuration for the teaching trainers."""
    from peft import LoraConfig

    return LoraConfig(
        task_type="CAUSAL_LM",
        r=rank,
        lora_alpha=alpha,
        lora_dropout=dropout,
        bias="none",
        target_modules=target_modules,
    )


def train_sft(
    *,
    model_path: Path,
    tokenizer_path: Path,
    dataset: Any,
    output_dir: Path,
    num_epochs: int,
    batch_size: int,
    use_lora: bool,
    learning_rate: float = 5e-5,
    weight_decay: float = 0.01,
    warmup_ratio: float = 0.1,
    optimizer: str = "adamw_torch",
    logging_steps: int = 10,
    save_steps: int | None = None,
    lora_rank: int = 8,
    lora_alpha: int = 16,
    lora_target_modules: str | list[str] = "all-linear",
    max_length: int = 512,
    completion_only_loss: bool = False,
    gradient_accumulation_steps: int = 1,
    gradient_checkpointing: bool = True,
    bf16: bool | None = None,
    fp16: bool = False,
    max_grad_norm: float = 1.0,
    report_to: str = "none",
    run_name: str | None = None,
) -> dict[str, Any]:
    """Run one SFT job and save either an adapter or full model output."""
    from transformers import AutoTokenizer
    from trl import SFTConfig, SFTTrainer

    tokenizer = AutoTokenizer.from_pretrained(str(tokenizer_path), local_files_only=True)
    config = SFTConfig(
        output_dir=str(output_dir),
        num_train_epochs=num_epochs,
        per_device_train_batch_size=batch_size,
        dataset_text_field="text",
        completion_only_loss=completion_only_loss,
        max_length=max_length,
        learning_rate=learning_rate,
        weight_decay=weight_decay,
        warmup_ratio=warmup_ratio,
        optim=optimizer,
        report_to=report_to,
        run_name=run_name,
        save_strategy="steps" if save_steps is not None else "no",
        save_steps=save_steps or 500,
        logging_steps=logging_steps,
        gradient_accumulation_steps=gradient_accumulation_steps,
        gradient_checkpointing=gradient_checkpointing,
        bf16=bf16,
        fp16=fp16,
        max_grad_norm=max_grad_norm,
        model_init_kwargs={
            "dtype": "bfloat16" if bf16 else "float16" if fp16 else "float32"
        },
    )
    peft_config = (
        create_lora_config(
            rank=lora_rank,
            alpha=lora_alpha,
            target_modules=lora_target_modules,
        )
        if use_lora
        else None
    )
    trainer = SFTTrainer(
        model=str(model_path),
        args=config,
        train_dataset=dataset,
        processing_class=tokenizer,
        peft_config=peft_config,
    )
    trainable_parameters = sum(
        parameter.numel()
        for parameter in trainer.model.parameters()
        if parameter.requires_grad
    )
    total_parameters = sum(parameter.numel() for parameter in trainer.model.parameters())
    trainable_ratio = trainable_parameters / total_parameters
    if use_lora and trainable_ratio >= 0.1:
        raise RuntimeError(
            "LoRA preflight failed: at least 10% of model parameters are trainable."
        )
    train_output = trainer.train()
    training_history, metrics_path = _save_training_artifacts(
        trainer,
        tokenizer,
        output_dir,
        ("step", "epoch", "loss", "grad_norm", "learning_rate"),
    )
    final_loss = getattr(train_output, "training_loss", None)
    if final_loss is None:
        final_loss = getattr(train_output, "metrics", {}).get("train_loss")
    return {
        "parameter_mode": "lora" if use_lora else "full",
        "model_path": str(output_dir),
        "final_loss": float(final_loss) if final_loss is not None else None,
        "training_metrics_path": str(metrics_path),
        "logged_steps": len(training_history),
        "max_length": max_length,
        "completion_only_loss": completion_only_loss,
        "precision": "bf16" if bf16 else "fp16" if fp16 else "fp32",
        "gradient_accumulation_steps": gradient_accumulation_steps,
        "gradient_checkpointing": gradient_checkpointing,
        "trainable_parameters": trainable_parameters,
        "total_parameters": total_parameters,
        "trainable_parameter_ratio": trainable_ratio,
        "report_to": report_to,
        "run_name": run_name,
    }


def train_grpo(
    *,
    model_path: Path,
    tokenizer_path: Path,
    dataset: Any,
    reward: Callable[..., Sequence[float]],
    output_dir: Path,
    num_epochs: int,
    batch_size: int,
    use_lora: bool,
    learning_rate: float = 1e-5,
    warmup_ratio: float = 0.1,
    optimizer: str = "adamw_torch",
    logging_steps: int = 10,
    save_steps: int | None = None,
    num_generations: int = 4,
    max_new_tokens: int = 256,
    temperature: float = 0.8,
    kl_coef: float = 0.05,
    clip_range: float = 0.2,
    lora_rank: int | None = None,
    lora_alpha: int | None = None,
    lora_target_modules: str | list[str] | None = None,
    report_to: str = "none",
    run_name: str | None = None,
    log_completions: bool = False,
    gradient_checkpointing: bool = True,
    bf16: bool | None = None,
    fp16: bool = False,
    max_grad_norm: float = 1.0,
    ds3_gather_for_generation: bool = True,
) -> dict[str, Any]:
    """Continue an SFT adapter, or create a new LoRA adapter, with GRPO."""
    from transformers import AutoTokenizer
    from trl import GRPOConfig, GRPOTrainer

    generation_batch_size = batch_size * _distributed_world_size()
    if generation_batch_size % num_generations:
        raise ValueError(
            "global generation batch size must be divisible by num_generations."
        )

    tokenizer = AutoTokenizer.from_pretrained(str(tokenizer_path), local_files_only=True)
    config = GRPOConfig(
        output_dir=str(output_dir),
        num_train_epochs=num_epochs,
        per_device_train_batch_size=batch_size,
        num_generations=num_generations,
        max_completion_length=max_new_tokens,
        temperature=temperature,
        beta=kl_coef,
        epsilon=clip_range,
        learning_rate=learning_rate,
        warmup_ratio=warmup_ratio,
        optim=optimizer,
        report_to=report_to,
        run_name=run_name,
        log_completions=log_completions,
        gradient_checkpointing=gradient_checkpointing,
        bf16=bf16,
        fp16=fp16,
        max_grad_norm=max_grad_norm,
        ds3_gather_for_generation=ds3_gather_for_generation,
        save_strategy="steps" if save_steps is not None else "no",
        save_steps=save_steps or 500,
        logging_steps=logging_steps,
    )
    if (model_path / "adapter_config.json").is_file():
        if not use_lora:
            raise ValueError("use_lora must be true when model_path is a LoRA adapter.")
        adapter_settings = json.loads(
            (model_path / "adapter_config.json").read_text(encoding="utf-8")
        )
        if lora_rank is not None and lora_rank != adapter_settings.get("r"):
            raise ValueError("lora_rank must match the existing SFT adapter.")
        if lora_alpha is not None and lora_alpha != adapter_settings.get("lora_alpha"):
            raise ValueError("lora_alpha must match the existing SFT adapter.")
        from peft import AutoPeftModelForCausalLM

        model: Any = AutoPeftModelForCausalLM.from_pretrained(
            str(model_path),
            is_trainable=True,
            local_files_only=True,
        )
        peft_config = None
        initialization = "continued_sft_adapter"
    else:
        model = str(model_path)
        peft_config = (
            create_lora_config(
                rank=lora_rank or 8,
                alpha=lora_alpha or 16,
                target_modules=lora_target_modules or "all-linear",
            )
            if use_lora
            else None
        )
        initialization = "new_lora_adapter" if use_lora else "full_model"
    trainer = GRPOTrainer(
        model=model,
        reward_funcs=reward,
        args=config,
        train_dataset=dataset,
        processing_class=tokenizer,
        peft_config=peft_config,
    )
    trainer.train()
    metric_keys = (
        "step",
        "epoch",
        "loss",
        "grad_norm",
        "learning_rate",
        "reward",
        "reward_std",
        "kl",
        "policy_loss",
        "clip_ratio",
        "clip_ratio/low_mean",
        "clip_ratio/high_mean",
        "clip_ratio/region_mean",
        "completions/mean_length",
    )
    training_history, metrics_path = _save_training_artifacts(
        trainer,
        tokenizer,
        output_dir,
        metric_keys,
    )
    average_reward = next(
        (
            float(entry["reward"])
            for entry in reversed(training_history)
            if "reward" in entry
        ),
        None,
    )
    return {
        "parameter_mode": "lora" if use_lora else "full",
        "model_path": str(output_dir),
        "initialization": initialization,
        "num_generations": num_generations,
        "average_reward": average_reward,
        "training_metrics_path": str(metrics_path),
        "logged_steps": len(training_history),
        "report_to": report_to,
        "run_name": run_name,
        "gradient_checkpointing": gradient_checkpointing,
        "precision": "bf16" if bf16 else "fp16" if fp16 else "auto",
        "max_grad_norm": max_grad_norm,
        "ds3_gather_for_generation": ds3_gather_for_generation,
    }


def evaluate_accuracy(
    *,
    model_path: Path,
    dataset: Any,
    reward: Callable[..., Sequence[float]],
    max_new_tokens: int = 128,
    top_k: int = 1,
    temperature: float = 0.8,
    seed: int = 42,
    return_details: bool = False,
) -> dict[str, Any]:
    """Generate deterministic top-1 or sampled top-k answers and score them."""
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer

    if top_k < 1:
        raise ValueError("top_k must be positive.")
    if top_k > 1 and temperature <= 0:
        raise ValueError("temperature must be positive for top-k sampling.")
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)

    tokenizer = AutoTokenizer.from_pretrained(str(model_path), local_files_only=True)
    if (model_path / "adapter_config.json").is_file():
        from peft import AutoPeftModelForCausalLM

        model = AutoPeftModelForCausalLM.from_pretrained(
            str(model_path), local_files_only=True
        )
        parameter_mode = "lora"
    else:
        model = AutoModelForCausalLM.from_pretrained(
            str(model_path), local_files_only=True
        )
        parameter_mode = "full"

    if torch.cuda.is_available():
        device = "cuda"
    elif torch.backends.mps.is_available():
        device = "mps"
    else:
        device = "cpu"
    model = model.to(device)
    model.eval()

    completion_groups: list[list[str]] = []
    token_count_groups: list[list[int]] = []
    inference_seconds: list[float] = []
    ground_truth: list[str] = []
    ground_truth_solutions: list[str] = []
    questions: list[str] = []
    for sample in dataset:
        inputs = tokenizer(sample["prompt"], return_tensors="pt").to(device)
        if device == "cuda":
            torch.cuda.synchronize()
        elif device == "mps":
            torch.mps.synchronize()
        started_at = perf_counter()
        generation_options = {
            "max_new_tokens": max_new_tokens,
            "do_sample": top_k > 1,
            "num_return_sequences": top_k,
            "pad_token_id": tokenizer.pad_token_id or tokenizer.eos_token_id,
        }
        if top_k > 1:
            generation_options["temperature"] = temperature
        with torch.no_grad():
            outputs = model.generate(
                **inputs,
                **generation_options,
            )
        if device == "cuda":
            torch.cuda.synchronize()
        elif device == "mps":
            torch.mps.synchronize()
        inference_seconds.append(perf_counter() - started_at)

        prompt_length = inputs["input_ids"].shape[1]
        completions: list[str] = []
        token_counts: list[int] = []
        for output in outputs:
            generated = output[prompt_length:]
            completion = tokenizer.decode(generated, skip_special_tokens=True)
            completions.append(completion)
            token_counts.append(
                len(tokenizer.encode(completion, add_special_tokens=False))
            )
        completion_groups.append(completions)
        token_count_groups.append(token_counts)
        ground_truth.append(sample["ground_truth"])
        ground_truth_solutions.append(sample["full_answer"])
        questions.append(sample["question"])

    metrics = compute_evaluation_metrics(
        completion_groups,
        ground_truth,
        token_count_groups=token_count_groups,
        inference_seconds=inference_seconds,
    )
    top1_completions = [group[0] for group in completion_groups]
    rewards = reward(top1_completions, ground_truth=ground_truth)
    result = {
        **metrics,
        "average_reward": sum(rewards) / len(rewards),
        "device": device,
        "parameter_mode": parameter_mode,
        "max_new_tokens": max_new_tokens,
        "temperature": temperature if top_k > 1 else None,
        "seed": seed,
    }
    if return_details:
        details = build_evaluation_details(
            questions,
            top1_completions,
            ground_truth,
            ground_truth_solutions,
            completion_tokens=[group[0] for group in token_count_groups],
            inference_seconds=inference_seconds,
        )
        result["details"] = details
        result["errors"] = [detail for detail in details if not detail["is_correct"]]
    return result


__all__ = [
    "create_lora_config",
    "evaluate_accuracy",
    "train_grpo",
    "train_sft",
]
