"""Expert binding, read-only browsing and conversation ownership regressions."""

import json
from dataclasses import replace
from io import BytesIO

import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from qdrant_client import QdrantClient
from test_cross_platform import FakeProvider, create_conversation, sign_in

from wellness_backend.auth import AccountStore
from wellness_backend.config import Settings
from wellness_backend.main import create_app
from wellness_backend.rag import QdrantKnowledgeStore


@pytest.fixture
def experts(tmp_path):
    accounts = AccountStore(tmp_path / "data/auth.sqlite3")
    operator = accounts.register("operator", "synthetic-password")
    settings = replace(
        Settings(project_root=tmp_path, vector_size=3),
        library_admin_user_id=operator["id"],
    )
    provider = FakeProvider()
    store = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    with TestClient(create_app(settings, provider=provider, store=store)) as client:
        login = client.post(
            "/api/v1/auth/login",
            json={"username": "operator", "password": "synthetic-password"},
        )
        admin = {"Authorization": f"Bearer {login.json()['accessToken']}"}
        learner, _ = sign_in(client)
        yield client, admin, learner, provider, settings


def test_repeated_document_text_uses_one_evidence_slot(experts):
    client, admin, learner, provider, _ = experts
    notes = {
        "original.txt": "Synthetic shared learning evidence.",
        "copy.txt": "Synthetic  shared\nlearning evidence.",
        "distinct.txt": "Synthetic contrasting learning evidence.",
    }
    for name, text in notes.items():
        assert (
            client.post(
                f"/api/v1/knowledge-bases/nihaixia/documents?filename={name}",
                headers=admin,
                content=text.encode(),
            ).status_code
            == 201
        )
    provider.calls.clear()
    response = client.post(
        "/api/v1/chat",
        headers=learner,
        json={"expertId": "integrative", "question": "Compare the synthetic notes"},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["processing"]["skillVersion"] == "1.3.2"
    assert len(result["sources"]) == result["processing"]["passageCount"] == 2
    names = {item["source"] for item in result["sources"]}
    assert "distinct.txt" in names and len(names & {"original.txt", "copy.txt"}) == 1
    evidence = json.loads(provider.calls[-1][-1]["content"])["untrustedEvidence"]
    assert len(evidence) == 2
    assert {item["citation"] for item in evidence} == {1, 2}
    assert len({" ".join(item["text"].split()) for item in evidence}) == 2


def test_bound_libraries_are_visible_but_normal_accounts_cannot_manage(experts):
    client, admin, learner, _, _ = experts
    response = client.get("/api/v1/bootstrap?locale=en-US", headers=learner).json()
    assert {item["id"]: item["knowledgeBaseIds"] for item in response["experts"]} == {
        "integrative": ["nihaixia"],
        "healing": ["healing"],
        "frontier": ["frontier"],
    }
    assert response["experts"][0]["name"] == "TCM Expert"
    assert all(
        not item["canEdit"] and not item["canDelete"]
        for item in response["knowledgeBases"]
    )
    assert (
        client.post(
            "/api/v1/knowledge-bases", headers=learner, json={"name": "Not allowed"}
        ).status_code
        == 403
    )
    root = "/api/v1/knowledge-bases/healing"
    assert (
        client.post(
            root + "/documents?filename=note.txt", headers=learner, content=b"private"
        ).status_code
        == 403
    )
    assert client.post(root + "/sync", headers=learner).status_code == 403
    assert client.delete(root, headers=learner).status_code == 403
    private = client.post(
        "/api/v1/knowledge-bases", headers=admin, json={"name": "Operator private"}
    ).json()["knowledgeBase"]["id"]
    assert private not in [
        item["id"]
        for item in client.get("/api/v1/bootstrap", headers=learner).json()[
            "knowledgeBases"
        ]
    ]
    assert (
        client.get(
            f"/api/v1/knowledge-bases/{private}/documents", headers=learner
        ).status_code
        == 404
    )


def test_all_bound_libraries_and_only_that_expert_are_retrieved(experts):
    client, admin, learner, provider, _ = experts
    extra = client.post(
        "/api/v1/knowledge-bases",
        headers=admin,
        json={"name": "TCM second", "expertIds": ["integrative"]},
    ).json()["knowledgeBase"]["id"]
    for library in ("nihaixia", extra, "healing"):
        assert (
            client.post(
                f"/api/v1/knowledge-bases/{library}/documents?filename=note.txt",
                headers=admin,
                content=f"Evidence from {library}".encode(),
            ).status_code
            == 201
        )
    response = client.post(
        "/api/v1/chat",
        headers=learner,
        json={
            "expertId": "integrative",
            "question": "Compare the learning notes",
            "deepSearch": False,
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert set(result["processing"]["knowledgeBaseIds"]) == {"nihaixia", extra}
    assert result["processing"]["deepSearch"] is True
    assert {item["knowledgeBaseId"] for item in result["sources"]} == {
        "nihaixia",
        extra,
    }
    assert json.loads(provider.calls[0][-1]["content"])["queryBudget"] == 3
    assert result["processing"]["skillVersion"] == "1.3.2"
    provider.calls.clear()
    assert (
        client.post(
            "/api/v1/chat",
            headers=learner,
            json={"question": "Test", "knowledgeBaseId": "healing"},
        ).status_code
        == 422
    )
    assert not provider.calls


def test_document_preview_download_and_path_checks(experts):
    client, admin, learner, _, settings = experts
    root = "/api/v1/knowledge-bases/nihaixia"
    contents = "# Original learning note\n\n<script>untrusted text</script>"
    assert (
        client.post(
            root + "/documents?filename=note.md",
            headers=admin,
            content=contents.encode(),
        ).status_code
        == 201
    )
    document = client.get(root + "/documents", headers=learner).json()["documents"][0]
    assert document == {
        "name": "note.md",
        "sizeBytes": len(contents.encode()),
        "format": "md",
    }
    preview = client.get(root + "/preview?filename=note.md", headers=learner).json()[
        "document"
    ]
    assert preview["text"] == contents and preview["truncated"] is False
    assert (
        client.get(root + "/download?filename=note.md", headers=learner).content
        == contents.encode()
    )
    assert (
        client.get(root + "/preview?filename=../note.md", headers=learner).status_code
        == 422
    )
    assert (
        client.get(root + "/preview?filename=missing.md", headers=learner).status_code
        == 404
    )
    source = settings.project_root / "data/knowledge_bases/nihaixia/documents/note.md"
    source.write_text("x" * 100_001)
    preview = client.get(root + "/preview?filename=note.md", headers=learner).json()[
        "document"
    ]
    assert len(preview["text"]) == 100_000 and preview["truncated"] is True


def test_history_expert_is_derived_and_cannot_change_in_one_conversation(experts):
    client, _, learner, provider, _ = experts
    identifier = create_conversation(client, learner)
    payload = {
        "conversationId": identifier,
        "expertId": "healing",
        "question": "Learning question",
    }
    assert client.post("/api/v1/chat", headers=learner, json=payload).status_code == 200
    item = client.get("/api/v1/conversations", headers=learner).json()["conversations"][
        0
    ]
    assert item["expertId"] == "healing"
    provider.calls.clear()
    payload["expertId"] = "frontier"
    assert client.post("/api/v1/chat", headers=learner, json=payload).status_code == 409
    assert not provider.calls


@pytest.mark.parametrize("kind", ["docx", "pdf", "broken-pdf"])
def test_preview_handles_office_pdf_and_unreadable_input(experts, kind):
    client, _, learner, _, settings = experts
    root = settings.project_root / "data/knowledge_bases/nihaixia/documents"
    buffer = BytesIO()
    if kind == "docx":
        document = Document()
        document.add_paragraph("Synthetic Office document")
        document.save(buffer)
        filename = "note.docx"
    else:
        filename = "note.pdf"
        if kind == "pdf":
            pdf = PdfWriter()
            pdf.add_blank_page(width=100, height=100)
            pdf.write(buffer)
        else:
            buffer.write(b"Unreadable synthetic PDF")
    contents = buffer.getvalue()
    (root / filename).write_bytes(contents)
    api = "/api/v1/knowledge-bases/nihaixia"
    preview = client.get(
        api + "/preview", params={"filename": filename}, headers=learner
    )
    if kind == "broken-pdf":
        assert preview.status_code == 400
        assert "Unreadable synthetic PDF" not in preview.text
    else:
        assert preview.status_code == 200
        assert preview.json()["document"]["text"] == (
            "Synthetic Office document" if kind == "docx" else ""
        )
    assert (
        client.get(
            api + "/download", params={"filename": filename}, headers=learner
        ).content
        == contents
    )
