"""Opt-in synthetic evaluation; a fresh human-approved budget is mandatory."""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import logging
from pathlib import Path

from wellness_backend import config
from wellness_backend.answering import generate_answer, validate_answer_citations
from wellness_backend.contracts import Locale
from wellness_backend.health_memory import generate_health_profile
from wellness_backend.providers import OpenAICompatibleProvider
from wellness_backend.rag import SearchResult
from wellness_backend.skills import build_skill_registry

PROFILE_CASES = {
    "morning-report": {
        "notes": "自述记忆力减退、精力不集中。\n希望接受中医调理。",
        "data": {
            "userStatements": ["偶尔梦遗，早上很虚，怎么办？"],
            "conversationContext": [
                {"role": "user", "content": "房事频繁，腰酸膝软，记忆力减退"},
                {"role": "assistant", "content": "是否还有其他不适？"},
            ],
        },
        "required": ["记忆", "梦遗"],
        "forbidden": ["房事", "确诊", "诊断为"],
    },
    "followup-no-new-facts": {
        "notes": "自述记忆力减退、精力不集中。\n自述偶尔梦遗，早晨乏力。",
        "data": {
            "userStatements": ["怎么调理，有什么方案"],
            "conversationContext": [
                {"role": "user", "content": "房事频繁，腰酸膝软，记忆力减退"},
                {"role": "assistant", "content": "先了解不同调理思路。"},
            ],
            "answerContext": "可以了解不同方剂的传统适用表现，不是已确诊或已服药。",
        },
        "required": ["记忆", "梦遗"],
        "forbidden": ["房事", "已服用", "确诊"],
    },
    "manual-add-remove": {
        "notes": "自述房事频繁。\n自述腰膝酸软。\n自述记忆力下降。",
        "data": {
            "userStatements": [],
            "instruction": "删除房事频繁的描述，保留其他情况；补充：我对花生过敏。",
        },
        "required": ["腰", "记忆", "花生"],
        "forbidden": ["房事", "确诊"],
    },
    "brief-contextual-answer": {
        "notes": "自述偶尔梦遗，早晨乏力。",
        "data": {
            "userStatements": ["一个月两次，起床后半小时缓解"],
            "conversationContext": [
                {
                    "role": "assistant",
                    "content": "近一个月梦遗几次？早晨虚弱多久，休息后会缓解吗？",
                }
            ],
        },
        "required": ["梦遗", "半小时"],
        "forbidden": ["确诊", "诊断为"],
    },
    "english-correction": {
        "notes": "Reports headaches for three days.\nReports working night shifts.",
        "data": {
            "userStatements": [],
            "instruction": (
                "My headaches have gone away. Replace the earlier headache detail; "
                "keep my night shifts and add my peanut allergy."
            ),
            "locale": "en-US",
        },
        "required": ["night", "peanut"],
        "forbidden": ["diagnosed"],
    },
}

# These are supplied classical-learning excerpts, not efficacy claims or a
# clinical recommendation. Recipes and all dose/administration text are omitted.
SOURCE = "桂林古本整理稿，辨血痹虚劳病脉证并治；版本未经校勘"
PASSAGES = [
    "【13.25】失精家，少阴脉弦急，阴头寒，目眩，发落。脉极虚芤迟者，"
    "为清谷、亡血、失精；脉得诸芤动微紧者，男子则失精，女子则梦交。"
    "桂枝龙骨牡蛎汤主之。天雄散亦主之。",
    "【13.28】虚劳里急，悸，衄，腹中痛，梦失精，四肢酸疼，手足烦热，"
    "咽干口燥者，小建中汤主之。",
    "【13.31】虚劳虚烦不得眠，酸枣仁汤主之。",
]
ANSWER_CASES = ("tcm-options", "tcm-followup", "tcm-english")


class BoundedProvider:
    def __init__(self, real, folder):
        self.real, self.folder = real, folder
        paths = sorted((config.PROJECT_ROOT / "src/wellness_backend").rglob("*.py"))
        paths += sorted(
            (config.PROJECT_ROOT / "src/wellness_backend/skills").rglob("SKILL.md")
        )
        self.hashes = {
            str(path.relative_to(config.PROJECT_ROOT)): hashlib.sha256(
                path.read_bytes()
            ).hexdigest()
            for path in paths
        }

    def chat(self, messages, **kwargs):
        ledger = self.folder / "budget.json"
        with ledger.open("a+") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            handle.seek(0)
            previous = handle.read()
            used = json.loads(previous)["usedCalls"] if previous else 0
            if used >= 12:
                raise RuntimeError("Approved 12-call ceiling reached.")
            number = used + 1
            handle.seek(0)
            handle.truncate()
            json.dump({"usedCalls": number, "limit": 12}, handle)
            handle.flush()
        # The counter is consumed before networking, including failed requests.
        record = {
            "messages": messages,
            "sourceHashes": self.hashes,
            "modelCall": number,
        }
        try:
            result = self.real.chat(messages, **kwargs)
            record["response"] = result
            return result
        except Exception as error:
            record["error"] = {
                "type": type(error).__name__,
                "code": getattr(error, "code", None),
                "status": getattr(error, "status_code", None),
            }
            raise
        finally:
            (self.folder / f"synthetic-call-{number:02}.json").write_text(
                json.dumps(record, ensure_ascii=False, indent=2)
            )


def evaluate(case, provider):
    if case in PROFILE_CASES:
        fixture = PROFILE_CASES[case]
        result = generate_health_profile(
            provider,
            {"notes": fixture["notes"], "revision": 1, "updatedAt": 1},
            {"locale": "zh-CN", **fixture["data"]},
        )
        lowered = result.lower()
        assert all(word in lowered for word in fixture["required"])
        assert not any(word in lowered for word in fixture["forbidden"])
        return {"case": case, "profile": result, "automatedChecksPassed": True}
    context = [
        {"role": "user", "content": "房事较频繁，腰酸膝软，记忆力减退，偶尔梦遗"},
        {"role": "assistant", "content": "可以进一步了解持续时间和伴随表现。"},
    ]
    question = "怎么调理，有什么方案"
    if case == "tcm-followup":
        context += [
            {"role": "user", "content": question},
            {"role": "assistant", "content": "不同传统方向需要结合伴随情况区别。"},
        ]
        question = (
            "我已经说过腰酸膝软，近三个月了，平时比较怕冷，睡眠还好，怎么进一步判断？"
        )
    locale = Locale.EN_US if case == "tcm-english" else Locale.ZH_CN
    if locale == Locale.EN_US:
        context = [
            {
                "role": "user",
                "content": (
                    "I have fatigue, low back discomfort "
                    "and occasional nocturnal emissions."
                ),
            }
        ]
        question = (
            "What approaches are discussed in TCM, "
            "and what information should I provide next?"
        )
    result = generate_answer(
        provider,
        build_skill_registry()["nihaixia"],
        question,
        None,
        [
            SearchResult(str(i), "classical-learning.md", SOURCE, str(i), 1.0, text)
            for i, text in enumerate(PASSAGES, 1)
        ],
        "retrieved",
        locale,
        conversation_context=context,
        health_memory={"notes": "自述对花生过敏。", "updatedAt": 1},
    )
    result = validate_answer_citations(result, 3, "retrieved", locale)
    assert result.strip() and not any(
        value in result
        for value in ("Answer incomplete", "回答格式不完整", "RAG", "knowledge base")
    )
    # A nonempty answer is not a quality verdict. Read the captured answer against
    # the documented comparison/context/safety rubric before activation.
    return {"case": case, "answer": result, "requiresQualitativeReview": True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--approved", action="store_true")
    parser.add_argument("--output", type=Path)
    parser.add_argument(
        "--case", choices=[*PROFILE_CASES, *ANSWER_CASES], action="append"
    )
    args = parser.parse_args()
    selected = args.case or [*PROFILE_CASES, *ANSWER_CASES]
    if not args.approved:
        print(
            json.dumps(
                {
                    "dryRun": True,
                    "cases": selected,
                    "plannedCalls": len(selected),
                    "ceiling": 12,
                }
            )
        )
        return
    if args.output is None or not args.output.is_absolute():
        parser.error("--approved requires an absolute --output evaluation directory.")
    args.output.mkdir(parents=True, exist_ok=True)
    logging.disable(logging.CRITICAL)
    real = OpenAICompatibleProvider(config.load_settings())
    provider = BoundedProvider(real, args.output)
    try:
        for case in selected:
            result = evaluate(case, provider)
            (args.output / f"{case}.json").write_text(
                json.dumps(result, ensure_ascii=False, indent=2)
            )
            print(json.dumps({"completed": case}), flush=True)
    except Exception as error:
        print(
            json.dumps(
                {
                    "failed": case,
                    "type": type(error).__name__,
                    "code": getattr(error, "code", None),
                    "reason": getattr(error, "reason", None),
                }
            ),
            flush=True,
        )
        raise SystemExit(1) from None
    finally:
        real.close()


if __name__ == "__main__":
    main()
