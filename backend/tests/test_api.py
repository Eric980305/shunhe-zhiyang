"""Contract tests for the public wellness API."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from wellness_backend.config import Settings
from wellness_backend.main import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(project_root=tmp_path))) as result:
        yield result


def test_health(client) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "wellness-backend",
        "version": "0.1.0",
        "skillPolicyVersion": "1.3.2",
    }
    assert response.headers["cache-control"] == "no-store"


def test_expert_catalog_has_all_supported_experts(client) -> None:
    response = client.get("/api/v1/experts")

    assert response.status_code == 200
    assert [expert["id"] for expert in response.json()["experts"]] == [
        "integrative",
        "healing",
        "frontier",
    ]
    assert response.json()["experts"][0]["name"] == "中医专家"
    assert response.json()["experts"][0]["skillId"] == "nihaixia"
    assert client.get("/api/v1/experts?locale=en-US").json()["experts"][0]["name"] == (
        "TCM Expert"
    )


def test_consultation_returns_placeholder_without_echoing_message(client) -> None:
    private_message = "最近压力很大，睡不好。"
    response = client.post(
        "/api/v1/consultations",
        json={
            "expert_id": "healing",
            "message": private_message,
            "locale": "zh-CN",
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["expert_id"] == "healing"
    assert payload["mode"] == "placeholder"
    assert private_message not in payload["reply"]
    assert "急救" in payload["disclaimer"]


def test_consultation_supports_english(client) -> None:
    response = client.post(
        "/api/v1/consultations",
        json={
            "expert_id": "frontier",
            "message": "What does this new study mean?",
            "locale": "en-US",
        },
    )

    assert response.status_code == 200
    assert "clinical evidence" in response.json()["reply"]


def test_consultation_rejects_unknown_expert(client) -> None:
    response = client.post(
        "/api/v1/consultations",
        json={"expert_id": "unknown", "message": "hello", "locale": "en-US"},
    )

    assert response.status_code == 422


def test_consultation_rejects_blank_message(client) -> None:
    response = client.post(
        "/api/v1/consultations",
        json={"expert_id": "healing", "message": "   ", "locale": "zh-CN"},
    )

    assert response.status_code == 422
