"""Opt-in real RAG integration; no reference corpus or user data is modified."""

from __future__ import annotations

import time
from dataclasses import replace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

from wellness_backend.auth import AccountStore
from wellness_backend.config import load_settings
from wellness_backend.main import create_app


@pytest.mark.live_ai
def test_real_embedding_retrieval_and_saved_tcm_answer(tmp_path):
    configured = load_settings()
    configured.require_model_configuration()
    configured.require_model_configuration(embedding=False)
    identifier = uuid4().hex
    collection = f"wellness_live_test_{identifier}"
    credentials = {"username": "live-rag-test", "password": uuid4().hex}
    operator = AccountStore(tmp_path / "data/auth.sqlite3").register(**credentials)
    settings = replace(
        configured,
        project_root=tmp_path,
        qdrant_collection=collection,
        library_admin_user_id=operator["id"],
    )
    cleanup = QdrantClient(
        url=settings.qdrant_url,
        api_key=settings.qdrant_api_key,
        timeout=10,
        check_compatibility=False,
    )
    original = {
        item.name: cleanup.get_collection(item.name).points_count
        for item in cleanup.get_collections().collections
        if item.name.startswith("doctor_expert_platform_")
    }
    marker = f"WELLNESS-RAG-CHECK-{identifier[:12]}"
    source = (
        "# Synthetic learning fixture\n\n"
        f"这是一份用于软件功能验证的合成测试笔记，校验标识是 {marker}。\n"
        "笔记仅说明学习框架：六经与八纲可以作为比较中医概念的不同分析轴。"
        "本测试资料不是经典原文、临床证据或个体诊疗建议。\n"
    ).encode()
    try:
        with TestClient(create_app(settings)) as client:
            login = client.post("/api/v1/auth/login", json=credentials)
            assert login.status_code == 200
            headers = {"Authorization": f"Bearer {login.json()['accessToken']}"}
            assert (
                client.patch(
                    "/api/v1/auth/privacy",
                    headers=headers,
                    json={"saveConsultations": True},
                ).status_code
                == 200
            )
            experts = client.get("/api/v1/experts").json()["experts"]
            assert experts[0]["name"] == "中医专家"
            response = client.post(
                "/api/v1/knowledge-bases",
                headers=headers,
                json={
                    "name": "Disposable RAG verification",
                    "expertIds": ["integrative"],
                },
            )
            assert response.status_code == 201
            library = response.json()["knowledgeBase"]["id"]
            uploaded = client.post(
                f"/api/v1/knowledge-bases/{library}/upload",
                headers=headers,
                files={"file": ("rag-fixture.md", source, "text/markdown")},
            )
            assert uploaded.status_code == 201, "Real document embedding failed."
            conversation = client.post("/api/v1/conversations", headers=headers).json()[
                "conversation"
            ]["id"]
            response = client.post(
                "/api/v1/chat/tasks",
                headers=headers,
                json={
                    "conversationId": conversation,
                    "expertId": "integrative",
                    "question": (
                        "这份测试笔记的校验标识是什么？请引用笔记，"
                        "并说明六经与八纲在本资料中只是学习框架。"
                    ),
                    "locale": "zh-CN",
                },
            )
            assert response.status_code == 202
            deadline = time.monotonic() + 200
            while time.monotonic() < deadline:
                saved = client.get(
                    f"/api/v1/conversations/{conversation}", headers=headers
                ).json()["conversation"]
                if saved["messages"] and saved["pending"] is None:
                    break
                time.sleep(0.1)
            else:
                pytest.fail("Real saved task exceeded its verification deadline.")
            answer = saved["messages"][-1]
            assert answer["role"] == "assistant" and not answer.get("failed")
            assert marker in answer["content"] and "[1]" in answer["content"]
            processing = answer["processing"]
            assert processing["skillId"] == "nihaixia"
            assert processing["evidenceStatus"] == "retrieved"
            assert 1 <= processing["queryCount"] <= 3
            assert processing["deepSearch"] is True
            assert library in processing["knowledgeBaseIds"]
            assert processing["passageCount"] >= 1
            assert processing["stages"] == [
                "skill",
                "plan",
                "retrieve",
                "answer",
                "citations",
            ]
            assert answer["sources"][0]["source"] == "rag-fixture.md"
            restored = client.get(
                f"/api/v1/conversations/{conversation}", headers=headers
            ).json()["conversation"]
            assert restored["messages"][-1]["content"] == answer["content"]
            assert (
                client.delete(
                    f"/api/v1/conversations/{conversation}", headers=headers
                ).status_code
                == 204
            )
    finally:
        if cleanup.collection_exists(collection):
            cleanup.delete_collection(collection)
        assert {
            name: cleanup.get_collection(name).points_count for name in original
        } == original, "Reference vector counts changed during verification."
        cleanup.close()
