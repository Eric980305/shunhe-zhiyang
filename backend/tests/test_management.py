"""Synthetic, offline tests for owner management and private human support."""

import json
import sqlite3
from dataclasses import replace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient
from test_cross_platform import FakeProvider

from wellness_backend.auth import AccountStore
from wellness_backend.config import Settings, load_settings
from wellness_backend.main import create_app
from wellness_backend.rag import QdrantKnowledgeStore

BASE = "/api/v1"


@pytest.fixture
def managed(tmp_path):
    accounts = AccountStore(tmp_path / "data/auth.sqlite3")
    owner = accounts.register("owner", "test-password")
    alice = accounts.register("alice", "test-password")
    bob = accounts.register("bob", "test-password")
    settings = Settings(project_root=tmp_path, vector_size=3, admin_user_id=owner["id"])
    provider = FakeProvider()
    vectors = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    app = create_app(settings, provider=provider, store=vectors)
    users = [owner, alice, bob]
    headers = [
        {"Authorization": f"Bearer {accounts.create_session(u['id'])}"} for u in users
    ]
    with TestClient(app) as client:
        yield client, accounts, app.state.management, users, headers
    assert provider.calls == [], "Human support must never invoke the model."


def send(client, path, headers, text="你好", identifier=None, **extra):
    return client.post(
        BASE + path,
        headers=headers,
        json={
            "clientMessageId": identifier or str(uuid4()),
            "text": text,
            **extra,
        },
    )


def detail(client, user, admin):
    return client.get(BASE + f"/admin/users/{user['id']}", headers=admin).json()


def test_admin_role_is_explicit_and_all_management_endpoints_are_guarded(managed):
    client, _, _, (_, alice, _), (admin, user, _) = managed
    for path in [
        "/admin/me",
        "/admin/users",
        f"/admin/users/{alice['id']}",
        f"/admin/users/{alice['id']}/avatar",
        "/admin/settings",
        "/admin/audit",
        f"/admin/users/{alice['id']}/support/messages",
    ]:
        assert client.get(BASE + path).status_code == 401
        assert client.get(BASE + path, headers=user).status_code == 403
        assert client.get(BASE + path, headers=admin).status_code in (200, 404)
    for path, method, body in [
        (f"/admin/users/{alice['id']}", "PATCH", {"nickname": "x"}),
        (f"/admin/users/{alice['id']}/status", "PUT", {"disabled": True}),
        ("/admin/settings", "PUT", {"phoneNumber": "12345", "name": "客服"}),
        (f"/admin/users/{alice['id']}/support/read", "POST", {"sequence": 0}),
    ]:
        assert (
            client.request(method, BASE + path, headers=user, json=body).status_code
            == 403
        )


def test_user_only_sees_own_messages_and_cannot_forge_recipient_or_sender(managed):
    client, _, _, (_, alice, bob), (admin, a, b) = managed
    response = send(client, "/support/messages", a, text="Alice private")
    assert response.status_code == 200
    for extra in [
        {"userId": bob["id"]},
        {"sender": "support"},
        {"recipient": bob["id"]},
    ]:
        assert send(client, "/support/messages", a, **extra).status_code == 422
    assert client.get(BASE + "/support/messages", headers=b).json()["messages"] == []
    assert (
        client.get(
            BASE + f"/admin/users/{alice['id']}/support/messages", headers=b
        ).status_code
        == 403
    )
    send(client, f"/admin/users/{bob['id']}/support/messages", admin, text="Only Bob")
    assert [
        m["text"]
        for m in client.get(BASE + "/support/messages", headers=b).json()["messages"]
    ] == ["Only Bob"]
    assert [
        m["text"]
        for m in client.get(BASE + "/support/messages", headers=a).json()["messages"]
    ] == ["Alice private"]


def test_idempotency_conflicts_and_unread_markers_are_scoped_and_monotone(managed):
    client, _, _, (_, alice, _), (admin, a, b) = managed
    path = f"/admin/users/{alice['id']}/support"
    identifier = str(uuid4())
    first = send(client, path + "/messages", admin, identifier=identifier).json()
    assert (
        send(client, path + "/messages", admin, identifier=identifier).json() == first
    )
    assert (
        send(
            client, path + "/messages", admin, identifier=identifier, text="different"
        ).status_code
        == 409
    )
    assert (
        send(client, "/support/messages", a, identifier=identifier).status_code == 409
    )
    assert client.get(BASE + "/support/status", headers=a).json() == {"unreadCount": 1}
    second = send(client, path + "/messages", admin).json()

    def read(seq, h=a):
        return client.post(BASE + "/support/read", headers=h, json={"sequence": seq})

    assert read(second["sequence"]).json()["unreadCount"] == 0
    assert read(first["sequence"]).json()["unreadCount"] == 0
    assert read(first["sequence"], b).status_code == 422
    assert read(second["sequence"] + 100).status_code == 422
    assert read(-1).status_code == 422
    send(client, "/support/messages", a)
    listing = client.get(BASE + "/admin/users?query=alice", headers=admin).json()
    assert listing["users"][0]["unreadCount"] == 1
    assert (
        client.get(BASE + "/admin/users", headers=admin).json()["users"][0]["id"]
        == alice["id"]
    )
    last = client.get(BASE + path + "/messages", headers=admin).json()["messages"][-1]
    assert client.post(
        BASE + path + "/read", headers=admin, json={"sequence": last["sequence"]}
    ).json()["unreadCount"] == 0


def test_history_boundaries_and_interleaved_users(managed):
    client, _, store, (_, alice, bob), (admin, a, _) = managed
    for i in range(65):
        store.send(alice["id"], alice["id"], "user", str(uuid4()), str(i))
        store.send(bob["id"], bob["id"], "user", str(uuid4()), "private")
    latest = client.get(BASE + "/support/messages", headers=a).json()
    assert len(latest["messages"]) == 50 and latest["hasOlder"]
    before = latest["messages"][0]["sequence"]
    older = client.get(BASE + f"/support/messages?before={before}", headers=a).json()
    assert len(older["messages"]) == 15 and not older["hasOlder"]
    assert [m["text"] for m in older["messages"]] == [str(i) for i in range(15)]
    after = client.get(BASE + "/support/messages?after=0&limit=20", headers=a).json()
    assert after["hasNewer"] and len(after["messages"]) == 20
    assert (
        client.get(BASE + "/support/messages?before=2&after=0", headers=a).status_code
        == 422
    )
    assert client.get(BASE + "/support/messages?limit=51", headers=a).status_code == 422
    assert (
        client.get(BASE + "/admin/users?limit=1", headers=admin).json()["nextOffset"]
        == 1
    )
    assert (
        client.get(BASE + "/admin/users?query=%25", headers=admin).json()["users"] == []
    )


@pytest.mark.parametrize(
    "text", ["", "  \n ", "bad\x00text", "bad\x7ftext", "x" * 2001, 123]
)
def test_message_validation(managed, text):
    client, _, _, _, (_, a, _) = managed
    assert send(client, "/support/messages", a, text=text).status_code == 422


def test_settings_phone_and_private_no_store(managed):
    client, _, _, _, (admin, a, _) = managed
    assert client.get(BASE + "/support/info").json() == {
        "enabled": True,
        "phoneNumber": "",
        "name": "人工客服",
    }
    result = client.put(
        BASE + "/admin/settings",
        headers=admin,
        json={"name": "顺和客服", "phoneNumber": "+86 138-0000-0000"},
    )
    assert result.status_code == 200
    assert client.get(BASE + "/support/info").json()["phoneNumber"] == "+8613800000000"
    assert (
        client.put(
            BASE + "/admin/settings",
            headers=a,
            json={"name": "x", "phoneNumber": "12345"},
        ).status_code
        == 403
    )
    assert (
        client.put(
            BASE + "/admin/settings",
            headers=admin,
            json={"name": "x", "phoneNumber": "tel:12345"},
        ).status_code
        == 422
    )
    assert (
        client.get(BASE + "/support/messages", headers=a).headers["Cache-Control"]
        == "no-store"
    )


def test_profile_edits_are_atomic_versioned_and_preserve_verified_phone(managed):
    client, accounts, _, (_, alice, _), (admin, _, _) = managed
    accounts.set_phone(alice["id"], "appid", "+8613800000000", "synthetic-phone-code")
    path = BASE + f"/admin/users/{alice['id']}"
    before = detail(client, alice, admin)
    payload = {
        "profileVersion": before["profileVersion"],
        "nickname": "新名字",
        "contactPhone": "12345",
        "note": "仅内部",
    }
    edited = client.patch(path, headers=admin, json=payload)
    assert edited.status_code == 200
    assert edited.json()["phoneNumber"] == before["phoneNumber"]
    assert edited.json()["contactPhone"] == "12345"
    assert client.patch(path, headers=admin, json=payload).status_code == 409
    for extra in [
        {"phoneNumber": "12345"},
        {"saveConsultations": True},
        {"nickname": None},
    ]:
        assert (
            client.patch(
                path,
                headers=admin,
                json={"profileVersion": edited.json()["profileVersion"], **extra},
            ).status_code
            == 422
        )
    version = edited.json()["profileVersion"]
    invalid = {
        "profileVersion": version,
        "nickname": "partial",
        "birthDate": {
            "calendar": "solar",
            "year": 2000,
            "month": 2,
            "day": 30,
            "isLeapMonth": False,
        },
    }
    assert client.patch(path, headers=admin, json=invalid).status_code == 422
    assert detail(client, alice, admin)["nickname"] == "新名字"
    value = client.get(BASE + "/admin/users", headers=admin).text
    assert "password" not in value and "token" not in value and "openid" not in value
    assert "salt" not in json.dumps(before) and "healthMemory" not in before


def test_birth_validation_consent_and_user_changes_invalidate_admin_version(managed):
    client, accounts, _, (_, alice, _), (admin, _, _) = managed
    path = BASE + f"/admin/users/{alice['id']}"
    old = detail(client, alice, admin)
    accounts.update_profile(alice["id"], "用户自己修改")
    assert (
        client.patch(
            path,
            headers=admin,
            json={"profileVersion": old["profileVersion"], "note": "stale"},
        ).status_code
        == 409
    )
    before = detail(client, alice, admin)
    birth = {
        "calendar": "solar",
        "year": 2000,
        "month": 2,
        "day": 29,
        "isLeapMonth": False,
    }
    saved = client.patch(
        path,
        headers=admin,
        json={
            "profileVersion": before["profileVersion"],
            "gender": "female",
            "birthDate": birth,
        },
    ).json()
    assert saved["birthInput"]["gender"] == "female"
    cleared = client.patch(
        path,
        headers=admin,
        json={"profileVersion": saved["profileVersion"], "birthDate": None},
    ).json()
    assert cleared["birthInput"] == {"gender": "female"}
    accounts.set_consent(alice["id"], False)
    before = detail(client, alice, admin)
    assert (
        client.patch(
            path,
            headers=admin,
            json={
                "profileVersion": before["profileVersion"],
                "gender": "male",
                "note": "partial",
            },
        ).status_code
        == 403
    )
    assert detail(client, alice, admin)["note"] == ""


def test_disabling_revokes_sessions_and_blocks_password_wechat_and_session_creation(
    managed,
):
    client, accounts, _, (owner, alice, _), (admin, a, _) = managed
    accounts.wechat_account(
        "appid", "alice-openid", "synthetic-link", link_user_id=alice["id"]
    )
    before = detail(client, alice, admin)
    path = BASE + f"/admin/users/{alice['id']}/status"
    disabled = client.put(
        path,
        headers=admin,
        json={"profileVersion": before["profileVersion"], "disabled": True},
    ).json()
    assert client.get(BASE + "/auth/me", headers=a).status_code == 401
    assert accounts.authenticate("alice", "test-password") is None
    with pytest.raises(PermissionError):
        accounts.create_session(alice["id"])
    with pytest.raises(ValueError):
        accounts.wechat_account("appid", "alice-openid", "different-code")
    mine = detail(client, owner, admin)
    assert (
        client.put(
            BASE + f"/admin/users/{owner['id']}/status",
            headers=admin,
            json={"profileVersion": mine["profileVersion"], "disabled": True},
        ).status_code
        == 403
    )
    assert (
        client.put(
            path,
            headers=admin,
            json={"profileVersion": disabled["profileVersion"], "disabled": False},
        ).status_code
        == 200
    )
    assert accounts.authenticate("alice", "test-password")
    assert client.get(BASE + "/auth/me", headers=a).status_code == 401


def test_audit_omits_message_and_profile_values_and_console_uses_csp(managed):
    client, _, _, (_, alice, _), (admin, _, _) = managed
    before = detail(client, alice, admin)
    client.patch(
        BASE + f"/admin/users/{alice['id']}",
        headers=admin,
        json={"profileVersion": before["profileVersion"], "note": "secret_note_value"},
    )
    send(
        client,
        f"/admin/users/{alice['id']}/support/messages",
        admin,
        text="<img src=x onerror=alert(1)> secret_message",
    )
    audit = client.get(BASE + "/admin/audit", headers=admin).text
    assert "secret_note_value" not in audit and "secret_message" not in audit
    html = client.get(BASE + "/admin/console")
    assert (
        html.status_code == 200
        and "frame-ancestors 'none'" in html.headers["Content-Security-Policy"]
    )
    script = client.get(BASE + "/admin/console/app.js").text
    for unsafe in [
        "innerHTML",
        "localStorage",
        "sessionStorage",
        "document.write",
        "eval(",
    ]:
        assert unsafe not in script
    assert ".textContent" in script and "crypto.randomUUID" in script


def test_unconfigured_admin_fails_closed_and_shared_env_cannot_grant_role(tmp_path):
    shared = tmp_path / "shared.env"
    shared.write_text("WELLNESS_ADMIN_USER_ID=not-an-owner\n")
    (tmp_path / ".env").write_text(f"WELLNESS_ENV_FILE={shared}\n")
    settings = load_settings(project_root=tmp_path)
    assert settings.admin_user_id == ""
    accounts = AccountStore(tmp_path / "data/auth.sqlite3")
    user = accounts.register("user", "password")
    provider = FakeProvider()
    settings = replace(settings, vector_size=3)
    vectors = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    with TestClient(create_app(settings, provider=provider, store=vectors)) as client:
        headers = {"Authorization": f"Bearer {accounts.create_session(user['id'])}"}
        assert not client.get(BASE + "/support/info").json()["enabled"]
        assert client.get(BASE + "/admin/me", headers=headers).status_code == 403
        assert send(client, "/support/messages", headers).status_code == 503


def test_legacy_migration_retains_unknown_dates_and_all_data(tmp_path):
    path = tmp_path / "auth.sqlite3"
    with sqlite3.connect(path) as db:
        db.execute(
            "CREATE TABLE users(id TEXT PRIMARY KEY, username TEXT, "
            "username_key TEXT UNIQUE, salt BLOB, password_hash BLOB)"
        )
        db.execute(
            "INSERT INTO users VALUES('old','old','old',?,?)", (b"salt", b"hash")
        )
    accounts = AccountStore(path)
    from wellness_backend.management_store import ManagementStore

    store = ManagementStore(path)
    assert store.user("old")["createdAt"] is None
    assert not store.user("old")["disabled"]
    AccountStore(path)
    assert accounts.path == path and store.user("old")["username"] == "old"
