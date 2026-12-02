"""Reinforcement-learning primitives for the local Chapter 11 exercises."""

from .datasets import (
    format_cmb_exam_dataset,
    format_ddxplus_dataset,
    format_lcmdc_dataset,
    format_math_dataset,
    format_medical_o1_sft_dataset,
    format_previsit_trajectory_dataset,
    format_pubmedqa_dataset,
)
from .evaluation import build_evaluation_details, compute_evaluation_metrics
from .rewards import AccuracyReward, CombinedReward, LengthPenaltyReward, StepReward
from .trainers import (
    create_lora_config,
    evaluate_accuracy,
    train_grpo,
    train_sft,
)

__all__ = [
    "AccuracyReward",
    "CombinedReward",
    "LengthPenaltyReward",
    "StepReward",
    "build_evaluation_details",
    "compute_evaluation_metrics",
    "create_lora_config",
    "evaluate_accuracy",
    "format_cmb_exam_dataset",
    "format_ddxplus_dataset",
    "format_lcmdc_dataset",
    "format_math_dataset",
    "format_medical_o1_sft_dataset",
    "format_previsit_trajectory_dataset",
    "format_pubmedqa_dataset",
    "train_grpo",
    "train_sft",
]
