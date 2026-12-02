"""A recurrent symptom is not proof of safety; acute and crisis flags still bypass."""

import pytest

from wellness_backend.contracts import Locale
from wellness_backend.safety import emergency_notice, safety_level


@pytest.mark.parametrize(
    "question",
    [
        "我时常胸闷气短怎么办",
        "我偶尔胸痛并且气短",
        "I sometimes have chest pain and breathlessness",
    ],
)
def test_explicit_recurrence_keeps_medical_caution_and_allows_education(question):
    assert safety_level(question) == "caution"
    assert "线下检查" in emergency_notice(question)
    assert "assessment" in emergency_notice(question, Locale.EN_US)


@pytest.mark.parametrize(
    "question",
    [
        "我胸闷气短",
        "我现在胸闷气短",
        "我反复胸闷气短，今天突然加重",
        "我偶尔胸痛冷汗",
        "我时常胸闷气短，现在喘不过气",
        "我经常想死",
        "我经常胸闷气短，刚才昏厥",
        "I often have severe breathlessness",
        "I sometimes have chest pain and feel faint",
        "I want to hurt myself",
    ],
)
def test_current_acute_or_crisis_wording_keeps_the_deterministic_bypass(question):
    assert safety_level(question) == "emergency"


def test_ordinary_wellness_question_has_no_fixed_crisis_notice():
    assert safety_level("饮食有节具体怎么做？") == "none"
    assert emergency_notice("饮食有节具体怎么做？") is None
