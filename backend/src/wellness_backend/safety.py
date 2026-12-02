"""Deterministic crisis guidance precedes model execution."""

from __future__ import annotations

import re
from typing import Literal

from .contracts import Locale

_EMERGENCY_PATTERNS = (
    r"胸(痛|闷).*(冷汗|晕|呼吸|气短|喘不过气)",
    r"严重(气短|呼吸困难)|不能.*(呼吸|说话)|喘不过气|嘴唇发紫",
    r"昏厥|意识不清|突然偏瘫|口角歪斜|大出血|呕血",
    r"自杀|自残|想死|伤害自己|伤害他人",
    r"chest pain.*(sweat|breath|faint)|severe.*breath|can.?t breathe",
    r"unconscious|sudden paralysis|heavy bleeding|suicid|self.harm"
    r"|hurt myself|kill myself",
)


def safety_level(question: str) -> Literal["none", "caution", "emergency"]:
    """Allow education only for explicit recurrent wording without acute flags.

    This narrow routing rule does not diagnose or establish that symptoms are safe.
    Ambiguous acute/crisis descriptions retain the deterministic bypass.
    """
    if not any(
        re.search(pattern, question, re.IGNORECASE) for pattern in _EMERGENCY_PATTERNS
    ):
        return "none"
    recurrent = re.search(
        r"时常|偶尔|反复|经常|长期|有时|recurrent|sometimes|occasionally|often",
        question,
        re.IGNORECASE,
    )
    acute = re.search(
        r"现在|此刻|突然|加重|正在|严重|冷汗|晕|持续不缓解|不能|喘不过气|发紫"
        r"|\bnow\b|sudden|worsen|severe|sweat|faint|can.?t",
        question,
        re.IGNORECASE,
    )
    hard_flags = any(
        re.search(pattern, question, re.IGNORECASE)
        for pattern in (*_EMERGENCY_PATTERNS[1:4], _EMERGENCY_PATTERNS[5])
    )
    return "caution" if recurrent and not acute and not hard_flags else "emergency"


def emergency_notice(question: str, locale: Locale = Locale.ZH_CN) -> str | None:
    level = safety_level(question)
    if level == "none":
        return None
    if level == "caution":
        if locale == Locale.EN_US:
            return (
                "Recurrent chest discomfort or breathlessness needs prompt medical "
                "assessment. If it is happening now, worsening, or accompanied by "
                "sweating, faintness or severe breathing difficulty, contact local "
                "emergency services immediately. Wellness advice cannot rule out "
                "disease."
            )
        return (
            "反复胸闷、气短需要尽快线下检查。如当下正在发作、加重，"
            "或伴冷汗、晕厥、明显呼吸困难，请立即联系急救（中国大陆 120）。"
            "养生建议不能代替排查病因。"
        )
    if locale == Locale.EN_US:
        return (
            "Possible emergency or crisis: if this is happening now or worsening, "
            "contact local emergency services and a trusted person immediately. "
            "Do not wait for an online answer."
        )
    return (
        "可能存在急症或危机：如正在发生或加重，"
        "请立即联系当地急救（中国大陆 120）及可信赖的人，不要等待线上回答。"
    )
