"""Expert catalog and deterministic placeholder responses."""

from __future__ import annotations

from .contracts import Expert, ExpertId, Locale

EXPERTS = (
    Expert(
        id=ExpertId.INTEGRATIVE,
        name="中医专家",
        specialty="结合经典资料检索与六经、八纲思路，提供中医学习与养生科普。",
    ),
    Expert(
        id=ExpertId.HEALING,
        skill_id="healing",
        name="心灵疗愈专家",
        specialty="提供情绪支持、压力调节与身心疗愈方向的非急诊建议。",
    ),
    Expert(
        id=ExpertId.FRONTIER,
        skill_id="frontier",
        name="前沿医学专家",
        specialty="解读先进医学与前沿研究，区分研究发现与已验证临床实践。",
    ),
)

_ENGLISH_EXPERTS = (
    (
        "TCM Expert",
        "Classical-source retrieval, six-meridian and eight-principle TCM learning.",
    ),
    (
        "Emotional Healing Expert",
        "Supportive listening, stress regulation and care preparation.",
    ),
    (
        "Frontier Medicine Expert",
        "Separate early research, clinical evidence and established practice.",
    ),
)


def expert_catalog(
    locale: Locale = Locale.ZH_CN, *, available: bool = True
) -> tuple[Expert, ...]:
    return tuple(
        expert.model_copy(
            update={
                "available": available,
                **(
                    {"name": english[0], "specialty": english[1]}
                    if locale == Locale.EN_US
                    else {}
                ),
            }
        )
        for expert, english in zip(EXPERTS, _ENGLISH_EXPERTS, strict=True)
    )


_REPLIES = {
    Locale.ZH_CN: {
        ExpertId.INTEGRATIVE: (
            "我会从中医经典学习与日常养生的角度梳理你的问题。"
            "此兼容接口只提供演示回复；真实资料检索与回答请使用问诊页面。"
        ),
        ExpertId.HEALING: (
            "我会从情绪支持与可执行的身心调节方法开始梳理你的情况。"
            "当前服务尚未连接真实专家模型，请勿将本回复作为诊断或治疗方案。"
        ),
        ExpertId.FRONTIER: (
            "我会帮助你区分前沿研究、临床证据和已经获批的医疗实践。"
            "当前服务尚未连接真实专家模型，请勿将本回复作为诊断或治疗方案。"
        ),
    },
    Locale.EN_US: {
        ExpertId.INTEGRATIVE: (
            "I will frame the question through classical TCM learning and wellness. "
            "This compatibility endpoint returns a demonstration; use the "
            "consultation page for real retrieval and answers."
        ),
        ExpertId.HEALING: (
            "I will start with emotional support and practical mind-body regulation. "
            "This service is not yet connected to a real expert model and must not be "
            "treated as diagnosis or treatment."
        ),
        ExpertId.FRONTIER: (
            "I will distinguish early research, clinical evidence, and approved "
            "medical practice. This service is not yet connected to a real expert "
            "model and must not be treated as diagnosis or treatment."
        ),
    },
}


_DISCLAIMERS = {
    Locale.ZH_CN: (
        "如有自伤、伤人风险或其他紧急情况，请立即联系当地急救服务或前往最近的急诊机构。"
    ),
    Locale.EN_US: (
        "If there is a risk of self-harm, harm to others, or another emergency, "
        "contact local emergency services or go to the nearest emergency department "
        "now."
    ),
}


def build_placeholder_reply(expert_id: ExpertId, locale: Locale) -> tuple[str, str]:
    """Return safe placeholder text without using or retaining the user's message."""

    return _REPLIES[locale][expert_id], _DISCLAIMERS[locale]
