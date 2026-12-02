"""Exercise real cookie handling against disposable accounts and ASGI apps."""

from http.cookies import SimpleCookie

import pytest
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient
from test_cross_platform import FakeProvider
from test_management import managed as managed

from wellness_backend.auth import SESSION_SECONDS
from wellness_backend.config import Settings
from wellness_backend.main import create_app
from wellness_backend.management import ADMIN_COOKIE, ADMIN_COOKIE_PATH
from wellness_backend.rag import QdrantKnowledgeStore

BASE = "/api/v1"
CONSOLE = {"X-Wellness-Console": "1"}


@pytest.fixture
def browser(managed):
    client, *_ = managed
    client.base_url = "http://127.0.0.1"
    return managed


def sign_in(client):
    login = client.post(
        BASE + "/auth/login",
        json={"username": "owner", "password": "test-password"},
    )
    assert login.status_code == 200
    token = login.json()["accessToken"]
    response = client.post(
        BASE + "/admin/session",
        headers={**CONSOLE, "Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 200
    return token, response


def test_cookie_is_private_host_scoped_and_restores_without_bearer(browser):
    client, accounts, _, users, _ = browser
    token, response = sign_in(client)
    assert set(response.json()) == {"user", "expiresIn"}
    assert token not in response.text
    assert response.json()["expiresIn"] == SESSION_SECONDS
    cookie = SimpleCookie(response.headers["Set-Cookie"])[ADMIN_COOKIE]
    assert cookie["httponly"]
    assert cookie["samesite"].lower() == "strict"
    assert cookie["path"] == ADMIN_COOKIE_PATH
    assert cookie["max-age"] == str(SESSION_SECONDS)
    assert not cookie["domain"] and not cookie["secure"]
    assert response.headers["Cache-Control"] == "no-store"
    for _ in range(2):
        restored = client.get(BASE + "/admin/me")
        assert restored.status_code == 200
        assert restored.json()["user"]["id"] == users[0]["id"]
        assert "Set-Cookie" not in restored.headers  # Absolute, not sliding expiry.
    assert accounts.resolve(token)["id"] == users[0]["id"]


@pytest.mark.parametrize(
    "origin,secure",
    [
        ("https://health.linkwise.site", True),
        ("http://health.linkwise.site", True),
        ("https://127.0.0.1", True),
        ("http://localhost", False),
    ],
)
def test_secure_flag_except_for_http_loopback(browser, origin, secure):
    client, *_ = browser
    client.base_url = origin
    _, response = sign_in(client)
    cookie = SimpleCookie(response.headers["Set-Cookie"])[ADMIN_COOKIE]
    assert bool(cookie["secure"]) == secure
    if origin.startswith("https:"):
        assert client.get(BASE + "/admin/me").status_code == 200


def test_session_survives_new_application_with_the_same_database(browser):
    client, accounts, _, users, _ = browser
    token, _ = sign_in(client)
    settings = Settings(
        project_root=accounts.path.parent.parent,
        vector_size=3,
        admin_user_id=users[0]["id"],
    )
    provider = FakeProvider()
    vectors = QdrantKnowledgeStore(settings, provider, QdrantClient(":memory:"))
    app = create_app(settings, provider=provider, store=vectors)
    with TestClient(app, base_url="http://127.0.0.1") as reopened:
        reopened.cookies.set(ADMIN_COOKIE, token, path=ADMIN_COOKIE_PATH)
        assert reopened.get(BASE + "/admin/me").json()["user"]["id"] == users[0]["id"]
    assert provider.calls == []


def test_cookie_never_authenticates_other_apis_or_overrides_bearer(browser):
    client, _, _, _, (_, alice, _) = browser
    sign_in(client)
    assert client.get(BASE + "/auth/me").status_code == 401
    assert client.get(BASE + "/support/status").status_code == 401
    assert client.get(BASE + "/admin/me", headers=alice).status_code == 403
    for authorization in ("Bearer invalid", "", "Basic invalid"):
        assert (
            client.get(
                BASE + "/admin/me", headers={"Authorization": authorization}
            ).status_code
            == 401
        )


@pytest.mark.parametrize("reason", ["expired", "revoked", "disabled", "nonadmin"])
def test_invalid_or_nonadmin_sessions_cannot_restore(browser, reason):
    client, accounts, _, users, _ = browser
    token, _ = sign_in(client)
    if reason == "expired":
        with accounts._connect() as db:
            db.execute("UPDATE sessions SET expires_at=0")
    elif reason == "revoked":
        accounts.delete_session(token)
    elif reason == "disabled":
        with accounts._connect() as db:
            db.execute("UPDATE users SET disabled_at=1 WHERE id=?", (users[0]["id"],))
    else:
        client.cookies.clear()
        client.cookies.set(
            ADMIN_COOKIE,
            accounts.create_session(users[1]["id"]),
            path=ADMIN_COOKIE_PATH,
        )
    expected = 403 if reason == "nonadmin" else 401
    assert client.get(BASE + "/admin/me").status_code == expected
    assert client.get(BASE + "/admin/users").status_code == expected


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {**CONSOLE, "Origin": "https://evil.example"},
        {**CONSOLE, "Origin": "http://127.0.0.1:5173"},
        {**CONSOLE, "Origin": "null"},
        {**CONSOLE, "Sec-Fetch-Site": "cross-site"},
    ],
)
def test_cookie_write_csrf_is_denied_without_side_effects(browser, headers):
    client, accounts, store, _, _ = browser
    token, _ = sign_in(client)
    before = store.settings()
    response = client.put(
        BASE + "/admin/settings",
        headers=headers,
        json={"name": "changed", "phoneNumber": "12345"},
    )
    assert response.status_code == 403
    assert store.settings() == before
    assert client.delete(BASE + "/admin/session", headers=headers).status_code == 403
    assert accounts.resolve(token)


def test_same_origin_cookie_mutation_and_existing_bearer_writes_work(browser):
    client, _, store, _, (admin, _, _) = browser
    sign_in(client)
    assert (
        client.put(
            BASE + "/admin/settings",
            headers={**CONSOLE, "Origin": "http://127.0.0.1"},
            json={"name": "owner support", "phoneNumber": "12345"},
        ).status_code
        == 200
    )
    assert store.settings()["name"] == "owner support"
    assert (
        client.put(
            BASE + "/admin/settings",
            headers=admin,
            json={"name": "native owner", "phoneNumber": "12345"},
        ).status_code
        == 200
    )


def test_session_exchange_requires_admin_bearer_and_console_origin(browser):
    client, _, _, _, (admin, alice, _) = browser
    path = BASE + "/admin/session"
    assert client.post(path, headers=CONSOLE).status_code == 401
    assert client.post(path, headers={**CONSOLE, **alice}).status_code == 403
    assert client.post(path, headers=admin).status_code == 403
    assert (
        client.post(
            path, headers={**CONSOLE, **admin, "Origin": "https://evil.example"}
        ).status_code
        == 403
    )
    sign_in(client)
    assert client.post(path, headers=CONSOLE).status_code == 401


@pytest.mark.parametrize("expired", [False, True])
def test_logout_revokes_and_clears_cookie_even_when_expired(browser, expired):
    client, accounts, _, _, _ = browser
    token, _ = sign_in(client)
    if expired:
        accounts.delete_session(token)
    response = client.delete(BASE + "/admin/session", headers=CONSOLE)
    assert response.status_code == 204 and response.content == b""
    cookie = SimpleCookie(response.headers["Set-Cookie"])[ADMIN_COOKIE]
    assert cookie["path"] == ADMIN_COOKIE_PATH and cookie["max-age"] == "0"
    assert cookie["httponly"] and cookie["samesite"] == "strict"
    assert not accounts.resolve(token)
    assert client.get(BASE + "/admin/me").status_code == 401
    assert client.delete(BASE + "/admin/session", headers=CONSOLE).status_code == 204


def test_replacing_browser_session_revokes_previous_cookie_only(browser):
    client, accounts, _, _, (native, _, _) = browser
    first, _ = sign_in(client)
    second, _ = sign_in(client)
    assert not accounts.resolve(first)
    assert accounts.resolve(second)
    assert accounts.resolve(native["Authorization"][7:])
