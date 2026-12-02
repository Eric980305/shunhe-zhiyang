"""Offline identity, legacy migration and profile ownership checks."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from types import SimpleNamespace
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient
from PIL import Image, PngImagePlugin
from qdrant_client import QdrantClient

from wellness_backend import wechat
from wellness_backend.auth import PASSWORD_ITERATIONS, AccountStore
from wellness_backend.config import Settings, load_settings
from wellness_backend.conversations import ConversationStore
from wellness_backend.main import create_app
from wellness_backend.providers import OpenAICompatibleProvider
from wellness_backend.rag import QdrantKnowledgeStore
from wellness_backend.wechat import WeChatLoginError, WeChatMiniLogin

APP_ID = "wx0123456789abcdef"


@pytest.fixture
def client(tmp_path):
    settings = Settings(project_root=tmp_path, wechat_mini_app_id=APP_ID)
    identity = WeChatMiniLogin(settings)

    def exchange(code):
        if code == "invalid":
            raise WeChatLoginError("WeChat login code expired; please try again.", 400)
        if code == "offline":
            raise WeChatLoginError("WeChat sign-in is temporarily unavailable.")
        return f"verified_{code.split('-')[0]}"

    identity.exchange = exchange

    def phone(code):
        failures = {"expired": 400, "denied": 403, "offline": 503, "limited": 429}
        if code in failures:
            raise WeChatLoginError("Phone authorization unavailable.", failures[code])
        return "+8613800000000"

    identity.phone = phone
    provider = OpenAICompatibleProvider(settings)
    store = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    app = create_app(settings, store=store, wechat_login=identity)
    with TestClient(app) as result:
        yield result


def enter(client, code="alice-1"):
    response = client.post("/api/v1/auth/wechat/mini", json={"code": code})
    assert response.status_code == 200, response.text
    data = response.json()
    return data["user"], {"Authorization": f"Bearer {data['accessToken']}"}


def raster(size=(512, 512)):
    output = BytesIO()
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("private-note", "discard synthetic metadata")
    Image.new("RGB", size, "teal").save(output, "PNG", pnginfo=metadata)
    return output.getvalue()


def test_entry_replay_restore_logout_and_passwordless(client):
    user, headers = enter(client)
    assert user["username"] == "微信用户"
    assert user["wechatLinked"] and user["saveConsultations"]
    assert re.fullmatch(r"[\u4e00-\u9fff]{3,5}", user["nickname"])
    assert not user["hasAvatar"] and user["phoneMasked"] == ""
    assert client.get("/api/v1/auth/me", headers=headers).json()["user"] == user
    assert client.post("/api/v1/conversations", headers=headers).status_code == 201
    same, other_headers = enter(client, "alice-2")
    assert same["id"] == user["id"]
    assert same["nickname"] == user["nickname"]
    assert (
        client.post("/api/v1/auth/wechat/mini", json={"code": "alice-1"}).status_code
        == 400
    )
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert client.get("/api/v1/auth/me", headers=other_headers).status_code == 200
    assert (
        client.post(
            "/api/v1/auth/login", json={"username": "微信用户", "password": ""}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/auth/login", json={"username": "微信用户", "password": "guessed"}
        ).status_code
        == 401
    )


def test_identity_rejects_claims_invalid_codes_and_throttles(client):
    route = "/api/v1/auth/wechat/mini"
    for data in (
        {"openid": "forged"},
        {"code": "a", "openid": "forged"},
        {"code": ""},
        {"code": "a" * 129},
        {"code": 123},
    ):
        response = client.post(route, json=data)
        assert response.status_code == 422
        assert "forged" not in response.text
    assert client.post(route, json={"code": "invalid"}).status_code == 400
    assert client.post(route, json={"code": "offline"}).status_code == 503
    for index in range(8):
        assert client.post(route, json={"code": f"alice-{index}"}).status_code == 200
    assert client.post(route, json={"code": "alice-9"}).status_code == 429


def test_link_keeps_old_id_consent_history_and_rejects_conflicts(client):
    credentials = {"username": "existing", "password": "synthetic-password"}
    old = client.post("/api/v1/auth/register", json=credentials).json()["user"]
    token = client.post("/api/v1/auth/login", json=credentials).json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}
    client.patch(
        "/api/v1/auth/privacy", json={"saveConsultations": True}, headers=headers
    )
    saved = client.post("/api/v1/conversations", headers=headers).json()["conversation"]
    route = "/api/v1/auth/wechat/mini/link"
    assert client.post(route, json={"code": "old-1"}).status_code == 401
    assert (
        client.post(route, json={"code": "invalid"}, headers=headers).status_code == 400
    )
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
    linked = client.post(route, json={"code": "old-1"}, headers=headers)
    assert linked.status_code == 200
    assert linked.json()["user"]["id"] == old["id"]
    assert (
        client.post(route, json={"code": "old-2"}, headers=headers).status_code == 200
    )
    assert (
        client.post(route, json={"code": "different-1"}, headers=headers).status_code
        == 409
    )
    restored, wx_headers = enter(client, "old-3")
    assert restored["id"] == old["id"] and restored["saveConsultations"]
    assert restored["nickname"] == old["nickname"] == ""
    assert (
        client.get(
            f"/api/v1/conversations/{saved['id']}", headers=wx_headers
        ).status_code
        == 200
    )
    _, stranger = enter(client, "stranger-1")
    assert (
        client.post(route, json={"code": "old-4"}, headers=stranger).status_code == 409
    )
    assert (
        client.get(f"/api/v1/conversations/{saved['id']}", headers=stranger).status_code
        == 404
    )


def test_profile_avatar_persist_privately_without_granting_consent(client):
    user, headers = enter(client)
    assert (
        client.patch(
            "/api/v1/auth/privacy", json={"saveConsultations": False}, headers=headers
        ).status_code
        == 200
    )
    route = "/api/v1/auth/profile"
    assert client.patch(route, json={"nickname": "other"}).status_code == 401
    updated = client.patch(route, json={"nickname": " 浚民 "}, headers=headers)
    assert updated.json()["user"]["nickname"] == "浚民"
    for payload in (
        {"nickname": "x", "id": "other"},
        {"nickname": "x\n"},
        {"nickname": "x" * 33},
        {"nickname": False},
    ):
        assert client.patch(route, json=payload, headers=headers).status_code == 422
    avatar_route = "/api/v1/auth/avatar"
    assert client.get(avatar_route, headers=headers).status_code == 404
    uploaded = client.post(
        avatar_route, files={"file": ("../../fake.svg", raster())}, headers=headers
    )
    assert uploaded.status_code == 200
    assert uploaded.json()["user"]["hasAvatar"]
    image = client.get(avatar_route, headers=headers)
    assert image.headers["content-type"] == "image/png"
    assert image.headers["cache-control"] == "no-store"
    assert image.headers["x-content-type-options"] == "nosniff"
    with Image.open(BytesIO(image.content)) as decoded:
        assert decoded.size == (256, 256) and not decoded.info
    assert client.get(avatar_route).status_code == 401
    _, other = enter(client, "other-1")
    assert client.get(avatar_route, headers=other).status_code == 404
    assert (
        client.post(
            avatar_route, files={"file": ("x.png", b"<svg/>")}, headers=headers
        ).status_code
        == 422
    )
    assert (
        client.post(
            avatar_route,
            files={"file": ("x.png", b"x" * (1024 * 1024 + 1))},
            headers=headers,
        ).status_code
        == 413
    )
    assert (
        client.post(
            avatar_route, content=b"x" * (2 * 1024 * 1024), headers=headers
        ).status_code
        == 413
    )
    assert (
        client.post(
            avatar_route,
            files={"file": ("x.png", raster((2001, 2000)))},
            headers=headers,
        ).status_code
        == 422
    )
    restored, restored_headers = enter(client, "alice-2")
    assert restored["id"] == user["id"] and restored["nickname"] == "浚民"
    assert restored["hasAvatar"] and not restored["saveConsultations"]
    assert client.get(avatar_route, headers=restored_headers).content == image.content


def test_additive_migration_preserves_password_session_and_operator_id(tmp_path):
    path = tmp_path / "auth.sqlite3"
    salt = b"synthetic-salt"
    digest = hashlib.pbkdf2_hmac("sha256", b"password", salt, PASSWORD_ITERATIONS)
    with sqlite3.connect(path) as connection:
        connection.execute("""CREATE TABLE users (id TEXT PRIMARY KEY,
            username TEXT NOT NULL, username_key TEXT UNIQUE NOT NULL,
            salt BLOB NOT NULL, password_hash BLOB NOT NULL,
            save_consultations INTEGER NOT NULL DEFAULT 0)""")
        connection.execute(
            "INSERT INTO users VALUES ('operator', 'owner', 'owner', ?, ?, 1)",
            (salt, digest),
        )
    accounts = AccountStore(path)
    ConversationStore(path)
    token = accounts.create_session("operator")
    assert accounts.authenticate("owner", "password")["id"] == "operator"
    linked = accounts.wechat_account(
        APP_ID, "verified", "code", link_user_id="operator"
    )
    assert linked["id"] == "operator" and linked["saveConsultations"]
    assert linked["phoneMasked"] == "" and linked["nickname"] == ""
    assert accounts.resolve(token)["id"] == "operator"
    assert accounts.authenticate("owner", "password")["wechatLinked"]
    assert accounts.register("new-password", "password")["saveConsultations"]
    assert accounts.wechat_account(APP_ID, "new-identity", "new-code")[
        "saveConsultations"
    ]


def test_concurrent_first_entry_resolves_one_account_without_password_verifier(
    tmp_path,
):
    accounts = AccountStore(tmp_path / "auth.sqlite3")
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(
            pool.map(
                lambda index: accounts.wechat_account(APP_ID, "same", f"code-{index}"),
                range(16),
            )
        )
    assert len({item["id"] for item in results}) == 1
    assert len({item["nickname"] for item in results}) == 1
    assert all(
        re.fullmatch(r"[\u4e00-\u9fff]{3,5}", item["nickname"]) for item in results
    )
    with sqlite3.connect(accounts.path) as connection:
        assert connection.execute("SELECT count(*) FROM users").fetchone()[0] == 1
        assert connection.execute(
            "SELECT salt, password_hash, password_enabled FROM users"
        ).fetchone() == (b"", b"", 0)
        assert "code-" not in str(
            connection.execute("SELECT * FROM wechat_login_codes").fetchall()
        )
    # Same OpenID under a different AppID must never merge implicitly.
    another = accounts.wechat_account("wx1111111111111111", "same", "another-code")
    assert another["id"] != results[0]["id"]


@pytest.mark.parametrize(
    "payload,status,expected",
    [
        ({"openid": "verified-openid", "session_key": "synthetic-private"}, 200, None),
        ({"errcode": 40029, "errmsg": "synthetic-secret"}, 200, 400),
        ({"errcode": 40163}, 200, 400),
        ({"errcode": -1, "errmsg": "synthetic-secret"}, 200, 503),
        ({"errcode": [], "openid": "x"}, 200, 503),
        ({"openid": "x"}, 200, 503),
        (["unexpected"], 200, 503),
        ({"openid": "x", "session_key": "private"}, 302, 503),
        ("x" * 17000, 200, 503),
    ],
)
def test_provider_fixed_tls_exchange_and_sanitized_failures(
    monkeypatch, caplog, payload, status, expected
):
    calls = []

    class Connection:
        def __init__(self, host, timeout):
            assert host == "api.weixin.qq.com" and timeout == 8

        def request(self, method, path):
            calls.append((method, path))

        def getresponse(self):
            return SimpleNamespace(
                status=status, read=lambda size: json.dumps(payload).encode()[:size]
            )

        def close(self):
            calls.append("closed")

    monkeypatch.setattr(wechat, "HTTPSConnection", Connection)
    settings = Settings(
        wechat_mini_app_id=APP_ID, wechat_mini_app_secret="synthetic-secret"
    )
    provider = WeChatMiniLogin(settings)
    if expected:
        with pytest.raises(WeChatLoginError) as failure:
            provider.exchange("one-use-code")
        assert failure.value.status_code == expected
        assert "synthetic" not in str(failure.value)
    else:
        assert provider.exchange("one-use-code") == "verified-openid"
    assert calls[-1] == "closed" and len(calls) == 2
    params = parse_qs(urlsplit(calls[0][1]).query)
    assert params["js_code"] == ["one-use-code"]
    assert params["grant_type"] == ["authorization_code"]
    assert "synthetic-secret" not in repr(settings)
    assert "synthetic-secret" not in caplog.text


def test_missing_configuration_and_network_errors_are_safe(tmp_path, monkeypatch):
    with pytest.raises(WeChatLoginError, match="not configured"):
        WeChatMiniLogin(Settings()).exchange("unused")

    def unavailable(*args, **kwargs):
        raise OSError("synthetic-private-upstream-url")

    class BrokenConnection:
        request = unavailable

        def getresponse(self):
            raise AssertionError("Request failed first.")

        def close(self):
            pass

    monkeypatch.setattr(
        wechat, "HTTPSConnection", lambda *args, **kwargs: BrokenConnection()
    )
    provider = WeChatMiniLogin(
        Settings(wechat_mini_app_id=APP_ID, wechat_mini_app_secret="synthetic")
    )
    with pytest.raises(WeChatLoginError) as failure:
        provider.exchange("unused")
    assert "private" not in str(failure.value)
    monkeypatch.setenv("WELLNESS_WECHAT_MINI_APP_ID", APP_ID)
    monkeypatch.setenv("WELLNESS_WECHAT_MINI_APP_SECRET", "synthetic-server-only")
    configured = load_settings(project_root=tmp_path)
    assert configured.wechat_mini_app_id == APP_ID
    assert configured.wechat_mini_app_secret == "synthetic-server-only"
    assert "synthetic-server-only" not in repr(configured)


def test_phone_binding_is_optional_owner_scoped_masked_and_removable(client, tmp_path):
    route = "/api/v1/auth/wechat/mini/phone"
    assert client.post(route, json={"code": "phone-1"}).status_code == 401
    assert client.delete("/api/v1/auth/phone").status_code == 401
    user, headers = enter(client)
    _, other = enter(client, "other-1")
    for data in ({"code": ""}, {"code": "phone-1", "phone": "forged"}, {"code": 123}):
        response = client.post(route, json=data, headers=headers)
        assert response.status_code == 422 and "forged" not in response.text
    response = client.post(route, json={"code": "phone-1"}, headers=headers)
    assert response.status_code == 200
    updated = response.json()["user"]
    assert updated == {**user, "phoneMasked": "****0000"}
    assert "13800000000" not in response.text
    assert (
        client.get("/api/v1/auth/me", headers=other).json()["user"]["phoneMasked"] == ""
    )
    restored, restored_headers = enter(client, "alice-2")
    assert restored == updated
    assert (
        client.post(route, json={"code": "phone-1"}, headers=other).status_code == 400
    )
    with sqlite3.connect(tmp_path / "data/auth.sqlite3") as connection:
        assert (
            connection.execute(
                "SELECT phone_number FROM users WHERE id = ?", (user["id"],)
            ).fetchone()[0]
            == "+8613800000000"
        )
        assert "phone-1" not in str(
            connection.execute("SELECT * FROM wechat_login_codes").fetchall()
        )
    assert client.delete("/api/v1/auth/phone", headers=other).status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).json()["user"] == updated
    assert (
        client.delete("/api/v1/auth/phone", headers=restored_headers).json()["user"]
        == user
    )
    assert client.get("/api/v1/auth/me", headers=headers).json()["user"] == user
    with sqlite3.connect(tmp_path / "data/auth.sqlite3") as connection:
        assert (
            connection.execute(
                "SELECT phone_number FROM users WHERE id = ?", (user["id"],)
            ).fetchone()[0]
            == ""
        )


def test_phone_denial_failure_and_throttling_preserve_login(client):
    route = "/api/v1/auth/wechat/mini/phone"
    credentials = {"username": "legacy", "password": "synthetic-password"}
    client.post("/api/v1/auth/register", json=credentials)
    token = client.post("/api/v1/auth/login", json=credentials).json()["accessToken"]
    assert (
        client.post(
            route, json={"code": "phone"}, headers={"Authorization": f"Bearer {token}"}
        ).status_code
        == 403
    )
    user, headers = enter(client)
    for code, status in (
        ("expired", 400),
        ("denied", 403),
        ("offline", 503),
        ("limited", 429),
    ):
        assert (
            client.post(route, json={"code": code}, headers=headers).status_code
            == status
        )
        assert client.get("/api/v1/auth/me", headers=headers).json()["user"] == user
    for index in range(5):
        assert (
            client.post(
                route, json={"code": f"phone-{index}"}, headers=headers
            ).status_code
            == 200
        )
    assert (
        client.post(route, json={"code": "phone-overflow"}, headers=headers).status_code
        == 429
    )


def phone_info():
    return {
        "phone_info": {
            "purePhoneNumber": "13800000000",
            "countryCode": "86",
            "watermark": {"appid": APP_ID, "timestamp": 1700000000},
        }
    }


def phone_provider(monkeypatch, responses):
    calls = []

    class Connection:
        def __init__(self, host, timeout):
            assert host == "api.weixin.qq.com" and timeout == 8

        def request(self, method, path, body, headers):
            assert method == "POST" and headers["Content-Type"] == "application/json"
            calls.append((path, json.loads(body)))

        def getresponse(self):
            result = responses.pop(0)
            if isinstance(result, Exception):
                raise result
            return SimpleNamespace(
                status=200, read=lambda limit: json.dumps(result).encode()[:limit]
            )

        def close(self):
            pass

    monkeypatch.setattr(wechat, "HTTPSConnection", Connection)
    provider = WeChatMiniLogin(
        Settings(wechat_mini_app_id=APP_ID, wechat_mini_app_secret="synthetic-secret")
    )
    return provider, calls


def test_phone_provider_uses_cached_stable_token_and_checks_app_watermark(
    monkeypatch, caplog
):
    provider, calls = phone_provider(
        monkeypatch,
        [
            {"access_token": "synthetic-token", "expires_in": 7200},
            phone_info(),
            phone_info(),
        ],
    )
    assert provider.phone("native-code-1") == "+8613800000000"
    assert provider.phone("native-code-2") == "+8613800000000"
    assert len(calls) == 3
    assert calls[0][0] == "/cgi-bin/stable_token"
    assert calls[0][1]["force_refresh"] is False
    assert calls[0][1]["grant_type"] == "client_credential"
    assert calls[1][1] == {"code": "native-code-1"}
    assert "synthetic-token" not in caplog.text and "13800000000" not in caplog.text


@pytest.mark.parametrize(
    ("result", "status"),
    [
        ({"errcode": 48001, "errmsg": "private detail"}, 403),
        ({"errcode": 40029}, 400),
        ({"errcode": 40163}, 400),
        ({"errcode": 45011}, 429),
        ({"errcode": 45009}, 503),
        ({"errcode": 40001}, 503),
        ({"errcode": True}, 503),
        ({"phone_info": {"watermark": {"appid": "another-app"}}}, 503),
        (
            {"phone_info": {**phone_info()["phone_info"], "purePhoneNumber": "forged"}},
            503,
        ),
        ({"phone_info": {**phone_info()["phone_info"], "countryCode": True}}, 503),
        ({"oversized": "x" * 17000}, 503),
        (OSError("private network information"), 503),
    ],
)
def test_phone_provider_fails_safely_without_retry(monkeypatch, result, status):
    provider, calls = phone_provider(
        monkeypatch,
        [
            {"access_token": "synthetic-token", "expires_in": 7200},
            result,
        ],
    )
    with pytest.raises(WeChatLoginError) as failure:
        provider.phone("native-code")
    assert failure.value.status_code == status
    assert "private" not in str(failure.value) and "synthetic" not in str(failure.value)
    assert len(calls) == 2
    if isinstance(result, dict) and result.get("errcode") == 40001:
        assert provider._access_token == ""


def test_phone_token_configuration_expiry_and_malformed_token(monkeypatch):
    with pytest.raises(WeChatLoginError, match="not configured"):
        WeChatMiniLogin(Settings()).phone("unused")
    provider, calls = phone_provider(
        monkeypatch,
        [
            {"access_token": "synthetic-token", "expires_in": 7200},
            phone_info(),
            {"access_token": "synthetic-refreshed-token", "expires_in": 7200},
            phone_info(),
        ],
    )
    provider.phone("first")
    provider._token_expiry = 0
    provider.phone("second")
    assert len(calls) == 4
    for invalid in (
        {"access_token": "bad/token", "expires_in": 7200},
        {"access_token": "synthetic", "expires_in": True},
    ):
        provider, calls = phone_provider(monkeypatch, [invalid])
        with pytest.raises(WeChatLoginError):
            provider.phone("unused")
        assert len(calls) == 1
