"""Dataset formatting helpers for the local Chapter 11 exercises."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

SUPPORTED_FORMATS = {"sft", "rl"}
PUBMEDQA_LABELS = {"yes", "no", "maybe"}
DDXPLUS_FORMATS = {"sft", "episode"}


def format_medical_o1_sft_dataset(
    dataset: Any,
    *,
    model_name: str | Path | None = None,
    tokenizer: Any | None = None,
) -> Any:
    """Convert pinned Chinese Medical-O1 records into SFT text records."""
    required = {"source_id", "question", "reasoning", "response"}
    column_names = set(getattr(dataset, "column_names", []))
    missing = required - column_names
    if missing:
        raise ValueError("dataset is missing columns: " + ", ".join(sorted(missing)))
    tokenizer = _resolve_tokenizer(model_name=model_name, tokenizer=tokenizer)
    return dataset.map(
        lambda sample: _format_medical_o1_sft_sample(sample, tokenizer),
        remove_columns=dataset.column_names,
    )


def _format_medical_o1_sft_sample(
    sample: Mapping[str, Any], tokenizer: Any
) -> dict[str, Any]:
    source_id = str(sample["source_id"]).strip()
    question = str(sample["question"]).strip()
    reasoning = str(sample["reasoning"]).strip()
    response = str(sample["response"]).strip()
    if not source_id or not question or not reasoning or not response:
        raise ValueError("Medical-O1 source identity and text must be non-empty.")
    prompt_content = (
        "你是一名中文医学推理助手。请分析题目给出的信息，明确区分已知事实、"
        "推断与不确定性，并给出结论。不得把训练题目扩展成针对真实患者的确诊或处方。\n\n"
        f"医学问题：{question}\n\n"
        "请按以下结构回答：\n步骤1：医学推理\n结论：简明回答"
    )
    prompt = tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt_content}],
        tokenize=False,
        add_generation_prompt=True,
    )
    completion = f"步骤1：{reasoning}\n\n结论：{response}"
    if tokenizer.eos_token:
        completion += tokenizer.eos_token
    return {
        "prompt": prompt,
        "completion": completion,
        "text": prompt + completion,
    }


def format_cmb_exam_dataset(
    dataset: Any,
    *,
    format_type: str,
    model_name: str | Path | None = None,
    tokenizer: Any | None = None,
) -> Any:
    """Convert canonical CMB-Exam records into SFT or verifiable RL records."""
    if format_type not in SUPPORTED_FORMATS:
        raise ValueError(f"unsupported format_type: {format_type}")
    required = {
        "source_id",
        "question",
        "options",
        "answer",
        "explanation",
    }
    column_names = set(getattr(dataset, "column_names", []))
    missing = required - column_names
    if missing:
        raise ValueError("dataset is missing columns: " + ", ".join(sorted(missing)))
    tokenizer = _resolve_tokenizer(model_name=model_name, tokenizer=tokenizer)
    return dataset.map(
        lambda sample: _format_cmb_exam_sample(sample, format_type, tokenizer),
        remove_columns=dataset.column_names,
    )


def _format_cmb_exam_sample(
    sample: Mapping[str, Any], format_type: str, tokenizer: Any
) -> dict[str, Any]:
    source_id = str(sample["source_id"]).strip()
    question = str(sample["question"]).strip()
    answer = "".join(str(sample["answer"]).strip().upper().split())
    explanation = str(sample["explanation"]).strip()
    raw_options = sample["options"]
    if not isinstance(raw_options, Mapping):
        raise TypeError("CMB options must be a mapping.")
    options = {
        str(key).strip().upper(): str(value).strip()
        for key, value in raw_options.items()
        if str(key).strip() and str(value).strip()
    }
    if not source_id or not question or not answer or not options:
        raise ValueError("CMB source identity, question, answer, and options are required.")
    if format_type == "sft" and not explanation:
        raise ValueError("CMB SFT records require a non-empty explanation.")
    if any(letter not in options for letter in answer):
        raise ValueError(f"CMB answer contains an unknown option: {answer}")
    option_text = "\n".join(f"{key}. {options[key]}" for key in sorted(options))
    prompt_content = (
        "请完成下面的中文医学考试题。可以是单选或多选；答案必须由候选字母组成。"
        "先给出简洁、可核验的推理，再在最后一行严格输出 `Final Answer: <字母>`。\n\n"
        f"题目：{question}\n"
        f"选项：\n{option_text}"
    )
    prompt = tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt_content}],
        tokenize=False,
        add_generation_prompt=True,
    )
    completion = (
        f"步骤1：{explanation}\n\nFinal Answer: {answer}"
        if explanation
        else f"Final Answer: {answer}"
    )
    if format_type == "sft":
        if tokenizer.eos_token:
            completion += tokenizer.eos_token
        return {
            "prompt": prompt,
            "completion": completion,
            "text": prompt + completion,
        }
    return {
        "question": question,
        "prompt": prompt,
        "ground_truth": answer,
        "full_answer": completion,
        "source_id": source_id,
    }


def _resolve_tokenizer(*, model_name: str | Path | None, tokenizer: Any | None) -> Any:
    if tokenizer is not None:
        return tokenizer
    if model_name is None:
        raise ValueError("model_name is required when tokenizer is not provided.")
    from transformers import AutoTokenizer

    source = Path(model_name).expanduser()
    return AutoTokenizer.from_pretrained(
        str(source),
        local_files_only=source.is_dir(),
    )


def format_math_dataset(
    dataset: Any,
    *,
    format_type: str,
    model_name: str | Path | None = None,
    tokenizer: Any | None = None,
) -> Any:
    """Convert question/answer records into the textbook SFT or RL schema."""
    if format_type not in SUPPORTED_FORMATS:
        raise ValueError(f"unsupported format_type: {format_type}")
    column_names = set(getattr(dataset, "column_names", []))
    missing = {"question", "answer"} - column_names
    if missing:
        raise ValueError("dataset is missing columns: " + ", ".join(sorted(missing)))
    if tokenizer is None:
        if model_name is None:
            raise ValueError("model_name is required when tokenizer is not provided.")
        from transformers import AutoTokenizer

        tokenizer = AutoTokenizer.from_pretrained(
            str(Path(model_name).expanduser()),
            local_files_only=Path(model_name).expanduser().is_dir(),
        )

    return dataset.map(
        lambda sample: _format_math_sample(sample, format_type, tokenizer),
        remove_columns=dataset.column_names,
    )


def _format_math_sample(
    sample: Mapping[str, Any], format_type: str, tokenizer: Any
) -> dict[str, Any]:
    question = str(sample["question"]).strip()
    full_answer = str(sample["answer"]).strip()
    if not question or not full_answer:
        raise ValueError("question and answer must be non-empty strings.")

    reasoning, marker, final_answer = full_answer.rpartition("####")
    if not marker:
        reasoning, final_answer = full_answer, full_answer
    reasoning = reasoning.strip()
    final_answer = final_answer.strip()
    prompt_content = f"Question: {question}\n\nLet's solve this step by step:"
    prompt = tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt_content}],
        tokenize=False,
        add_generation_prompt=True,
    )

    if format_type == "sft":
        completion = f"{reasoning}\n\nFinal Answer: {final_answer}"
        if tokenizer.eos_token:
            completion += tokenizer.eos_token
        return {"prompt": prompt, "completion": completion, "text": prompt + completion}
    return {
        "question": question,
        "prompt": prompt,
        "ground_truth": final_answer,
        "full_answer": full_answer,
    }


def format_pubmedqa_dataset(
    dataset: Any,
    *,
    format_type: str,
    model_name: str | Path | None = None,
    tokenizer: Any | None = None,
) -> Any:
    """Convert expert-labeled PubMedQA rows into SFT or RL records."""
    if format_type not in SUPPORTED_FORMATS:
        raise ValueError(f"unsupported format_type: {format_type}")
    column_names = set(getattr(dataset, "column_names", []))
    required = {"pubid", "question", "context", "long_answer", "final_decision"}
    missing = required - column_names
    if missing:
        raise ValueError("dataset is missing columns: " + ", ".join(sorted(missing)))
    if tokenizer is None:
        if model_name is None:
            raise ValueError("model_name is required when tokenizer is not provided.")
        from transformers import AutoTokenizer

        tokenizer = AutoTokenizer.from_pretrained(
            str(Path(model_name).expanduser()),
            local_files_only=Path(model_name).expanduser().is_dir(),
        )

    return dataset.map(
        lambda sample: _format_pubmedqa_sample(sample, format_type, tokenizer),
        remove_columns=dataset.column_names,
    )


def _format_pubmedqa_sample(
    sample: Mapping[str, Any], format_type: str, tokenizer: Any
) -> dict[str, Any]:
    question = str(sample["question"]).strip()
    long_answer = str(sample["long_answer"]).strip()
    final_decision = str(sample["final_decision"]).strip().casefold()
    pubmed_id = str(sample["pubid"]).strip()
    context = sample["context"]
    passages = context.get("contexts") if isinstance(context, Mapping) else None
    if isinstance(passages, str):
        passages = [passages]
    if not isinstance(passages, list):
        raise TypeError("context.contexts must be a list of abstract passages.")
    evidence = [str(passage).strip() for passage in passages if str(passage).strip()]
    if not question or not long_answer or not pubmed_id or not evidence:
        raise ValueError("PubMedQA question, context, long_answer, and pubid are required.")
    if final_decision not in PUBMEDQA_LABELS:
        raise ValueError(f"unsupported PubMedQA final_decision: {final_decision}")

    prompt_content = (
        "Evaluate the biomedical research question using only the supplied abstract "
        "evidence. Do not add clinical advice or facts that are absent from the evidence.\n\n"
        f"Research question: {question}\n\n"
        "Abstract evidence:\n"
        + "\n".join(
            f"[{index}] {passage}" for index, passage in enumerate(evidence, start=1)
        )
        + "\n\nProvide a concise evidence-based conclusion, then end with exactly "
        "`Final Answer: yes`, `Final Answer: no`, or `Final Answer: maybe`."
    )
    prompt = tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt_content}],
        tokenize=False,
        add_generation_prompt=True,
    )
    completion = (
        f"Evidence-based conclusion: {long_answer}\n\n"
        f"Final Answer: {final_decision}"
    )
    if format_type == "sft":
        completion_with_eos = completion
        if tokenizer.eos_token:
            completion_with_eos += tokenizer.eos_token
        return {
            "prompt": prompt,
            "completion": completion_with_eos,
            "text": prompt + completion_with_eos,
        }
    return {
        "question": question,
        "prompt": prompt,
        "ground_truth": final_decision,
        "full_answer": completion,
        "pubmed_id": pubmed_id,
    }


def format_ddxplus_dataset(
    dataset: Any,
    *,
    format_type: str,
    evidence_catalog: Mapping[str, Any],
    condition_catalog: Mapping[str, Any],
    model_name: str | Path | None = None,
    tokenizer: Any | None = None,
) -> Any:
    """Convert parsed DDXPlus patients into SFT cases or interactive episodes."""
    if format_type not in DDXPLUS_FORMATS:
        raise ValueError(f"unsupported DDXPlus format_type: {format_type}")
    required = {
        "patient_id",
        "age",
        "sex",
        "pathology",
        "evidences",
        "initial_evidence",
        "differential_diagnosis",
    }
    column_names = set(getattr(dataset, "column_names", []))
    missing = required - column_names
    if missing:
        raise ValueError("dataset is missing columns: " + ", ".join(sorted(missing)))
    if tokenizer is None:
        if model_name is None:
            raise ValueError("model_name is required when tokenizer is not provided.")
        from transformers import AutoTokenizer

        tokenizer = AutoTokenizer.from_pretrained(
            str(Path(model_name).expanduser()),
            local_files_only=Path(model_name).expanduser().is_dir(),
        )

    return dataset.map(
        lambda sample: _format_ddxplus_sample(
            sample,
            format_type,
            evidence_catalog,
            condition_catalog,
            tokenizer,
        ),
        remove_columns=dataset.column_names,
    )


def format_lcmdc_dataset(
    dataset: Any,
    *,
    format_type: str,
    allowed_labels: Sequence[str],
    model_name: str | Path | None = None,
    tokenizer: Any | None = None,
) -> Any:
    """Convert audited LCMDC rows into bounded Chinese classification records."""
    if format_type not in SUPPORTED_FORMATS:
        raise ValueError(f"unsupported format_type: {format_type}")
    required = {"source_id", "title", "consultation", "label", "label_id"}
    column_names = set(getattr(dataset, "column_names", []))
    missing = required - column_names
    if missing:
        raise ValueError("dataset is missing columns: " + ", ".join(sorted(missing)))
    normalized_labels = tuple(str(label).strip() for label in allowed_labels)
    if not normalized_labels or any(not label for label in normalized_labels):
        raise ValueError("allowed_labels must contain non-empty labels.")
    if len(set(normalized_labels)) != len(normalized_labels):
        raise ValueError("allowed_labels must not contain duplicates.")
    if tokenizer is None:
        if model_name is None:
            raise ValueError("model_name is required when tokenizer is not provided.")
        from transformers import AutoTokenizer

        tokenizer = AutoTokenizer.from_pretrained(
            str(Path(model_name).expanduser()),
            local_files_only=Path(model_name).expanduser().is_dir(),
        )

    return dataset.map(
        lambda sample: _format_lcmdc_sample(
            sample,
            format_type,
            normalized_labels,
            tokenizer,
        ),
        remove_columns=dataset.column_names,
    )


def _format_lcmdc_sample(
    sample: Mapping[str, Any],
    format_type: str,
    allowed_labels: tuple[str, ...],
    tokenizer: Any,
) -> dict[str, Any]:
    source_id = str(sample["source_id"]).strip()
    title = str(sample["title"]).strip()
    consultation = str(sample["consultation"]).strip()
    label = str(sample["label"]).strip()
    label_id = str(sample["label_id"]).strip()
    if not source_id or not title or not consultation or not label or not label_id:
        raise ValueError("LCMDC source identity, text, and label must be non-empty.")
    if label not in allowed_labels:
        raise ValueError(f"LCMDC label is outside the allowed set: {label}")

    candidates = "、".join(allowed_labels)
    prompt_content = (
        "任务：根据问诊前自述选择一个最匹配的初步分流类别。\n"
        f"候选类别：{candidates}\n"
        "只能选择一个候选类别。这是预问诊文本分类，不是确诊；不要给出"
        "用药、治疗方案或候选列表之外的结论。\n\n"
        f"标题：{title}\n"
        f"自述：{consultation}\n\n"
        "请严格按两行输出：\n"
        "初步分流类别：<类别>\n"
        "Final Answer: <类别>"
    )
    prompt = tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt_content}],
        tokenize=False,
        add_generation_prompt=True,
    )
    completion = f"初步分流类别：{label}\nFinal Answer: {label}"
    if format_type == "sft":
        if tokenizer.eos_token:
            completion += tokenizer.eos_token
        return {"prompt": prompt, "completion": completion, "text": prompt + completion}
    return {
        "question": f"{title}\n{consultation}",
        "prompt": prompt,
        "ground_truth": label,
        "full_answer": completion,
        "source_id": source_id,
        "label_id": label_id,
    }


def _format_ddxplus_sample(
    sample: Mapping[str, Any],
    format_type: str,
    evidence_catalog: Mapping[str, Any],
    condition_catalog: Mapping[str, Any],
    tokenizer: Any,
) -> dict[str, Any]:
    patient_id = str(sample["patient_id"]).strip()
    pathology = str(sample["pathology"]).strip()
    sex = str(sample["sex"]).strip()
    age = int(sample["age"])
    evidence_tokens = sample["evidences"]
    initial_token = str(sample["initial_evidence"]).strip()
    differential = sample["differential_diagnosis"]
    if not patient_id or not pathology or not sex or not initial_token:
        raise ValueError("DDXPlus patient identity and targets must be non-empty.")
    if not 0 <= age <= 130:
        raise ValueError("DDXPlus age must be between 0 and 130.")
    if pathology not in condition_catalog:
        raise ValueError(f"unknown DDXPlus pathology: {pathology}")
    if not isinstance(evidence_tokens, list) or not evidence_tokens:
        raise ValueError("DDXPlus evidences must be a non-empty list.")
    if not isinstance(differential, list) or not differential:
        raise ValueError("DDXPlus differential diagnosis must be a non-empty list.")

    observations = [
        _decode_ddxplus_evidence(str(token), evidence_catalog)
        for token in evidence_tokens
    ]
    initial_observation = _decode_ddxplus_evidence(initial_token, evidence_catalog)
    hidden_observations = [
        observation
        for observation in observations
        if observation["raw_token"] != initial_token
    ]
    normalized_differential = _normalize_ddxplus_differential(
        differential,
        condition_catalog,
    )
    severity = condition_catalog[pathology].get("severity")

    prompt_content = (
        "This is a synthetic pre-visit differential-diagnosis episode. "
        "Ask for one additional finding at a time before proposing a ranked "
        "differential. Use only the provided tools. Do not provide treatment, "
        "claim clinical certainty, or present this synthetic exercise as medical "
        "advice.\n\n"
        f"Age: {age}\nSex: {sex}\n"
        "Initial structured finding: "
        f"{initial_observation['question']} {initial_observation['answer']}"
    )
    prompt_messages = [{"role": "user", "content": prompt_content}]

    if format_type == "episode":
        prompt = tokenizer.apply_chat_template(
            prompt_messages,
            tokenize=False,
            add_generation_prompt=True,
        )
        return {
            "patient_id": patient_id,
            "prompt": prompt,
            "age": age,
            "sex": sex,
            "initial_evidence": initial_observation,
            "hidden_evidences": hidden_observations,
            "ground_truth": pathology,
            "target_differential": normalized_differential,
            "condition_severity": severity,
            "episode_scope": "synthetic_previsit_differential_diagnosis",
        }

    findings = "\n".join(
        f"- {observation['question']} Answer: {observation['answer']}"
        for observation in observations
    )
    prompt_content = (
        "Review this complete synthetic pre-visit case using only the supplied "
        "findings. Produce a ranked differential diagnosis. Do not provide treatment "
        "or claim that this synthetic exercise is clinical advice.\n\n"
        f"Age: {age}\nSex: {sex}\nObserved findings:\n{findings}"
    )
    prompt = tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt_content}],
        tokenize=False,
        add_generation_prompt=True,
    )
    ranked = "\n".join(
        f"{index}. {entry['condition']} ({entry['probability']:.6f})"
        for index, entry in enumerate(normalized_differential, start=1)
    )
    completion = (
        f"Most likely condition: {pathology}\n"
        f"Reference differential diagnosis:\n{ranked}\n\n"
        f"Final Answer: {pathology}"
    )
    if tokenizer.eos_token:
        completion += tokenizer.eos_token
    return {"prompt": prompt, "completion": completion, "text": prompt + completion}


def _decode_ddxplus_evidence(
    raw_token: str,
    evidence_catalog: Mapping[str, Any],
) -> dict[str, Any]:
    evidence_code, separator, raw_value = raw_token.partition("_@_")
    definition = evidence_catalog.get(evidence_code)
    if not isinstance(definition, Mapping):
        raise ValueError(f"unknown DDXPlus evidence: {evidence_code}")
    question = str(definition.get("question_en", "")).strip()
    if not question:
        raise ValueError(f"DDXPlus evidence has no English question: {evidence_code}")
    answer = "yes"
    if separator:
        meaning = definition.get("value_meaning", {})
        value = meaning.get(raw_value) if isinstance(meaning, Mapping) else None
        if isinstance(value, Mapping):
            answer = str(value.get("en") or raw_value).strip()
        else:
            answer = raw_value.strip()
    return {
        "evidence_code": evidence_code,
        "question": question,
        "answer": answer,
        "is_antecedent": bool(definition.get("is_antecedent", False)),
        "raw_token": raw_token,
    }


def _normalize_ddxplus_differential(
    differential: list[Any],
    condition_catalog: Mapping[str, Any],
) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for entry in differential:
        if not isinstance(entry, Mapping):
            raise TypeError("DDXPlus differential entries must be mappings.")
        condition = str(entry.get("condition", "")).strip()
        probability = float(entry.get("probability", -1.0))
        if condition not in condition_catalog:
            raise ValueError(f"unknown DDXPlus differential condition: {condition}")
        if not 0 <= probability <= 1:
            raise ValueError("DDXPlus differential probability must be between 0 and 1.")
        normalized.append({"condition": condition, "probability": probability})
    return normalized


def format_previsit_trajectory_dataset(
    dataset: Any,
    *,
    tokenizer: Any,
) -> Any:
    """Expand reviewed Chinese pre-visit cases into assistant-turn SFT records."""
    from datasets import Dataset

    required = {"case_id", "symptom_category", "conversation"}
    missing = required - set(dataset.column_names)
    if missing:
        raise ValueError(
            "pre-visit trajectory dataset is missing columns: "
            + ", ".join(sorted(missing))
        )

    system_message = {
        "role": "system",
        "content": (
            "你是中文诊前医学信息整理助手。根据患者已经提供的信息，一次只追问最有价值的缺失事实；"
            "最终回答必须区分已知事实、不确定性、红旗症状、候选原因、建议科室和下一步行动，"
            "不得把信息不足的推测表述为确诊。"
        ),
    }
    eos_token = tokenizer.eos_token or ""
    formatted: list[dict[str, Any]] = []
    for case in dataset:
        messages = [system_message]
        for turn_index, turn in enumerate(case["conversation"]):
            role = str(turn["role"])
            content = str(turn["content"]).strip()
            if role == "assistant":
                prompt = tokenizer.apply_chat_template(
                    messages,
                    tokenize=False,
                    add_generation_prompt=True,
                )
                completion = content + eos_token
                formatted.append(
                    {
                        "prompt": prompt,
                        "completion": completion,
                        "text": prompt + completion,
                        "case_id": str(case["case_id"]),
                        "symptom_category": str(case["symptom_category"]),
                        "turn_index": turn_index,
                        "assistant_intent": str(turn["intent"]),
                    }
                )
            messages.append({"role": role, "content": content})
    if not formatted:
        raise ValueError("pre-visit trajectory dataset has no assistant turns.")
    return Dataset.from_list(formatted)


__all__ = [
    "format_ddxplus_dataset",
    "format_lcmdc_dataset",
    "format_math_dataset",
    "format_previsit_trajectory_dataset",
    "format_pubmedqa_dataset",
]
