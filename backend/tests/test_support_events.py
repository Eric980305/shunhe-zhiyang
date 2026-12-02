"""Committed messages wake real ASGI requests without timer-based refreshes."""

import asyncio
import json
import time
from uuid import uuid4

import httpx
from test_management import managed as managed

from wellness_backend.support_events import SupportEvents

BASE = "/api/v1"


async def waiting(events, count=1):
    deadline = time.monotonic() + 3
    while events.waiters < count:
        assert time.monotonic() < deadline, "Notification request did not begin waiting"
        await asyncio.sleep(0.002)


def test_admin_and_user_receive_notifications_immediately_after_commit(managed):
    client, _, _, users, headers = managed
    events = client.app.state.support_events

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://127.0.0.1"
        ) as api:
            login = await api.post(
                BASE + "/auth/login",
                json={"username": "owner", "password": "test-password"},
            )
            exchange = await api.post(
                BASE + "/admin/session",
                headers={
                    "Authorization": "Bearer " + login.json()["accessToken"],
                    "X-Wellness-Console": "1",
                },
            )
            assert exchange.status_code == 200
            admin = asyncio.create_task(
                api.get(
                    BASE + "/admin/support/changes?after=0&wait=25", headers=headers[0]
                )
            )
            await waiting(events)
            started = time.monotonic()
            sent = await api.post(
                BASE + "/support/messages",
                headers=headers[1],
                json={
                    "clientMessageId": str(uuid4()),
                    "text": "Synthetic user message",
                },
            )
            result = await asyncio.wait_for(admin, timeout=1)
            admin_ms = (time.monotonic() - started) * 1000
            assert sent.status_code == result.status_code == 200
            first = sent.json()["sequence"]
            assert result.json() == {"cursor": first, "changed": True}
            user = asyncio.create_task(
                api.get(
                    BASE + f"/support/changes?after={first}&wait=25", headers=headers[1]
                )
            )
            await waiting(events)
            started = time.monotonic()
            reply = await api.post(
                BASE + f"/admin/users/{users[1]['id']}/support/messages",
                headers={"X-Wellness-Console": "1"},
                json={"clientMessageId": str(uuid4()), "text": "Synthetic reply"},
            )
            result = await asyncio.wait_for(user, timeout=1)
            user_ms = (time.monotonic() - started) * 1000
            assert result.json() == {
                "cursor": reply.json()["sequence"],
                "changed": True,
            }
            print(
                json.dumps(
                    {
                        "adminNotificationMs": round(admin_ms, 1),
                        "userNotificationMs": round(user_ms, 1),
                    }
                )
            )
            assert admin_ms < 1000 and user_ms < 1000
        assert events.waiters == 0

    asyncio.run(scenario())


def test_events_are_owner_scoped_and_admin_only(managed):
    client, _, store, users, headers = managed
    store.send(users[1]["id"], users[1]["id"], "user", str(uuid4()), "private")
    for path in ("/support/changes", "/admin/support/changes"):
        assert client.get(BASE + path).status_code == 401
    assert (
        client.get(BASE + "/admin/support/changes", headers=headers[1]).status_code
        == 403
    )
    own = client.get(BASE + "/support/changes", headers=headers[1]).json()
    other = client.get(BASE + "/support/changes", headers=headers[2]).json()
    assert own["cursor"] > 0 and other == {"cursor": 0, "changed": True}
    assert set(own) == {"cursor", "changed"}
    for query in ("wait=26", "wait=-1", "after=-1", "after=9007199254740992"):
        assert (
            client.get(
                BASE + "/support/changes?" + query, headers=headers[1]
            ).status_code
            == 422
        )


def test_another_users_message_does_not_complete_a_private_wait(managed):
    client, _, _, users, headers = managed
    events = client.app.state.support_events

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://test"
        ) as api:
            bob = asyncio.create_task(
                api.get(BASE + "/support/changes?after=0&wait=25", headers=headers[2])
            )
            await waiting(events)
            await api.post(
                BASE + "/support/messages",
                headers=headers[1],
                json={"clientMessageId": str(uuid4()), "text": "Alice"},
            )
            await asyncio.sleep(0.03)
            assert not bob.done()
            reply = await api.post(
                BASE + f"/admin/users/{users[2]['id']}/support/messages",
                headers=headers[0],
                json={"clientMessageId": str(uuid4()), "text": "Only Bob"},
            )
            assert (await asyncio.wait_for(bob, 1)).json()["cursor"] == reply.json()[
                "sequence"
            ]
        assert events.waiters == 0

    asyncio.run(scenario())


def test_reconnect_returns_missed_messages_without_waiting(managed):
    client, _, store, users, headers = managed
    initial = client.get(BASE + "/admin/support/changes", headers=headers[0]).json()
    message = store.send(users[1]["id"], users[1]["id"], "user", str(uuid4()), "missed")
    result = client.get(
        BASE + f"/admin/support/changes?after={initial['cursor']}&wait=0",
        headers=headers[0],
    )
    assert result.json() == {"cursor": message["sequence"], "changed": True}


def test_revoking_a_pending_session_fails_closed_and_releases_waiter(managed):
    client, accounts, _, _, headers = managed
    events = client.app.state.support_events

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://test"
        ) as api:
            pending = asyncio.create_task(
                api.get(BASE + "/support/changes?after=0&wait=25", headers=headers[1])
            )
            await waiting(events)
            accounts.delete_session(headers[1]["Authorization"][7:])
            assert (await asyncio.wait_for(pending, 2)).status_code == 401
        assert events.waiters == 0

    asyncio.run(scenario())


def test_timeout_and_cancellation_release_waiters(managed):
    client, _, _, _, headers = managed
    events = client.app.state.support_events

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://test"
        ) as api:
            response = await api.get(
                BASE + "/support/changes?after=0&wait=1", headers=headers[1]
            )
            assert response.json() == {"cursor": 0, "changed": False}
            pending = asyncio.create_task(
                api.get(BASE + "/support/changes?after=0&wait=25", headers=headers[1])
            )
            await waiting(events)
            pending.cancel()
            try:
                await pending
            except asyncio.CancelledError:
                pass
        assert events.waiters == 0

    asyncio.run(scenario())


def test_publication_between_read_and_wait_cannot_be_lost(monkeypatch):
    from wellness_backend import support_events

    events = SupportEvents()
    calls = 0

    async def read(function):
        nonlocal calls
        calls += 1
        if calls == 1:
            events.revision += 1
            return 0
        return 1

    class Request:
        async def is_disconnected(self):
            return False

    monkeypatch.setattr(support_events, "run_in_threadpool", read)

    async def scenario():
        result = await asyncio.wait_for(
            events.changes(lambda: 0, 0, 25, Request()), 0.2
        )
        assert result == {"cursor": 1, "changed": True}
        assert events.waiters == 0

    asyncio.run(scenario())


def test_disconnected_request_finishes_without_registering_a_waiter():
    class Request:
        async def is_disconnected(self):
            return True

    events = SupportEvents()

    async def scenario():
        result = await asyncio.wait_for(
            events.changes(lambda: 0, 0, 25, Request()), 0.2
        )
        assert result == {"cursor": 0, "changed": False}
        assert events.waiters == 0

    asyncio.run(scenario())
