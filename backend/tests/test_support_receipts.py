"""First-read receipts, user visibility and permanent admin history."""

import asyncio
from unittest.mock import patch
from uuid import uuid4

import httpx
from test_management import managed as managed
from test_management import send
from test_support_events import waiting

from wellness_backend.management_store import ManagementStore

BASE = "/api/v1"
CLOCK = "wellness_backend.management_store.time.time"


def test_receipts_start_at_recipient_read_and_user_filter_expires_at_exact_hour(
    managed,
):
    client, _, store, users, headers = managed
    admin, alice, _ = headers
    user_id = users[1]["id"]
    path = f"/admin/users/{user_id}/support"
    with patch(CLOCK, return_value=1000):
        outgoing = send(client, "/support/messages", alice).json()
        incoming = send(client, path + "/messages", admin).json()
        assert outgoing["readAt"] is incoming["readAt"] is None
    with patch(CLOCK, return_value=2000):
        wrong = client.post(
            BASE + "/support/read",
            headers=alice,
            json={"sequences": [outgoing["sequence"]]},
        ).json()
        assert wrong["receiptUpdates"] == []
        first = client.post(
            BASE + path + "/read",
            headers=admin,
            json={"sequences": [outgoing["sequence"]]},
        ).json()
        assert first["receiptUpdates"][0]["readAt"] == 2000
    with patch(CLOCK, return_value=5599):
        rows = client.get(BASE + "/support/messages", headers=alice).json()["messages"]
        assert len(rows) == 2
        again = client.post(
            BASE + path + "/read",
            headers=admin,
            json={"sequences": [outgoing["sequence"]]},
        ).json()
        assert again["receiptUpdates"] == []
    with patch(CLOCK, return_value=5600):
        for query in ("", "?after=0", "?before=999"):
            rows = client.get(BASE + "/support/messages" + query, headers=alice).json()[
                "messages"
            ]
            assert [m["sequence"] for m in rows] == [incoming["sequence"]]
        archive = client.get(BASE + path + "/messages", headers=admin).json()[
            "messages"
        ]
        assert len(archive) == 2 and archive[0]["readAt"] == 2000
        assert store.unread(user_id) == 1
        client.post(
            BASE + "/support/read",
            headers=alice,
            json={"sequences": [incoming["sequence"]]},
        )
    with patch(CLOCK, return_value=9200):
        assert (
            client.get(BASE + "/support/messages", headers=alice).json()["messages"]
            == []
        )
        assert (
            len(client.get(BASE + path + "/messages", headers=admin).json()["messages"])
            == 2
        )


def test_explicit_receipts_leave_unseen_older_messages_unread_and_are_scoped(managed):
    client, _, store, users, headers = managed
    path = f"/admin/users/{users[1]['id']}/support"
    messages = [send(client, path + "/messages", headers[0]).json() for _ in range(3)]
    last = messages[-1]["sequence"]
    assert (
        client.post(
            BASE + "/support/read", headers=headers[2], json={"sequences": [last]}
        ).status_code
        == 422
    )
    for value in ([], [True], [0], [1] * 51):
        assert (
            client.post(
                BASE + "/support/read", headers=headers[1], json={"sequences": value}
            ).status_code
            == 422
        )
    result = client.post(
        BASE + "/support/read", headers=headers[1], json={"sequences": [last, last]}
    ).json()
    assert result["unreadCount"] == 2
    assert store.unread(users[1]["id"]) == 2
    assert [
        m["readAt"] is None for m in store.messages(users[1]["id"])["messages"]
    ] == [True, True, False]


def test_receipt_changes_are_paginated_and_not_skipped_by_message_cursor(managed):
    client, _, store, users, headers = managed
    user_id = users[1]["id"]
    for _ in range(65):
        store.send(user_id, user_id, "user", str(uuid4()), "synthetic")
    snapshot = store.messages(user_id)
    initial = snapshot["receiptCursor"]
    marker = store.message_cursor(user_id)
    store.mark_read(user_id, "support", 65)
    assert store.message_cursor(user_id) > marker
    first = store.messages(user_id, after=65, receipts_after=initial)
    assert (
        first["messages"] == []
        and len(first["receiptUpdates"]) == 50
        and first["hasMoreReceipts"]
    )
    second = store.messages(user_id, after=65, receipts_after=first["receiptCursor"])
    assert len(second["receiptUpdates"]) == 15 and not second["hasMoreReceipts"]
    assert (
        len({r["sequence"] for r in first["receiptUpdates"] + second["receiptUpdates"]})
        == 65
    )
    # Reopening must not interpret the compatibility high-water marker as reading
    # messages that were never explicitly acknowledged.
    store.mark_read(user_id, "support", sequences=[1])
    reopened = ManagementStore(store.path)
    assert reopened.messages(user_id)["messages"][-1]["readAt"] is not None


def test_read_receipt_wakes_sender_without_any_new_text(managed):
    client, _, _, users, headers = managed
    message = send(client, "/support/messages", headers[1]).json()
    events = client.app.state.support_events

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=client.app), base_url="http://test"
        ) as api:
            cursor = (
                await api.get(BASE + "/support/changes?wait=0", headers=headers[1])
            ).json()["cursor"]
            held = asyncio.create_task(
                api.get(
                    BASE + f"/support/changes?after={cursor}&wait=25",
                    headers=headers[1],
                )
            )
            await waiting(events)
            result = await api.post(
                BASE + f"/admin/users/{users[1]['id']}/support/read",
                headers=headers[0],
                json={"sequences": [message["sequence"]]},
            )
            assert result.status_code == 200
            changed = (await asyncio.wait_for(held, 1)).json()
            assert changed["changed"] and changed["cursor"] > cursor
            page = (
                await api.get(
                    BASE + "/support/messages?after=1&receiptsAfter=0",
                    headers=headers[1],
                )
            ).json()
            assert page["messages"] == [] and page["receiptUpdates"][0]["sequence"] == 1

    asyncio.run(scenario())


def test_restart_preserves_unread_holes_and_legacy_migration_has_one_hour_grace(
    managed,
):
    client, _, store, users, headers = managed
    user_id = users[1]["id"]
    for _ in range(3):
        store.send(user_id, users[0]["id"], "support", str(uuid4()), "old unread")
    with patch(CLOCK, return_value=1000):
        store.mark_read(user_id, "user", sequences=[3])
    restarted = ManagementStore(store.path)
    assert restarted.unread(user_id) == 2
    with store.connect() as connection:
        connection.execute("DROP INDEX support_receipt_changes")
        connection.execute("DROP INDEX support_unread_receipts")
        connection.execute("ALTER TABLE support_messages DROP COLUMN read_at")
        connection.execute("ALTER TABLE support_messages DROP COLUMN read_revision")
        connection.execute("ALTER TABLE support_threads DROP COLUMN change_revision")
        connection.execute("DROP TABLE support_change_state")
    with patch(CLOCK, return_value=10000):
        migrated = ManagementStore(store.path)
        assert [m["readAt"] for m in migrated.messages(user_id)["messages"]] == [
            10000
        ] * 3
        assert len(migrated.messages(user_id, user_view=True)["messages"]) == 3
    with patch(CLOCK, return_value=13600):
        assert migrated.messages(user_id, user_view=True)["messages"] == []
        assert len(migrated.messages(user_id)["messages"]) == 3
