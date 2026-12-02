"""Admin-only saved profile display and real, isolated account deletion."""

from uuid import uuid4

from test_management import managed as managed

from wellness_backend.library import Library

BASE = "/api/v1"


def target_path(users, suffix=""):
    return BASE + f"/admin/users/{users[1]['id']}" + suffix


def delete_payload(store, user):
    return {
        "profileVersion": store.user(user["id"])["profileVersion"],
        "confirmUsername": user["username"],
    }


def test_admin_health_is_private_and_matches_birth_rules(
    managed,
):
    client, accounts, store, users, headers = managed
    path = target_path(users, "/health-profile")
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers[1]).status_code == 403
    blank = client.get(path, headers=headers[0]).json()
    assert blank["birthProfile"] is None and blank["healthMemory"]["notes"] == ""
    date = {
        "calendar": "solar",
        "year": 1990,
        "month": 5,
        "day": 20,
        "isLeapMonth": False,
        "gender": "female",
    }
    saved = client.put(
        BASE + "/auth/birth-profile", headers=headers[1], json=date
    ).json()["birthProfile"]
    accounts.save_health_memory(
        users[1]["id"], "Synthetic saved profile <script>plain text</script>"
    )
    detail = client.get(path, headers=headers[0]).json()
    assert detail["birthProfile"] == saved
    assert detail["healthMemory"]["notes"].startswith("Synthetic saved profile")
    assert detail["healthMemory"]["updatedAt"]
    assert (
        client.get(target_path(users), headers=headers[0]).json().get("healthMemory")
        is None
    )
    with store.connect() as c:
        audit = c.execute(
            "SELECT fields FROM admin_audit WHERE action='view_health_profile'"
        ).fetchall()
        assert audit and "Synthetic saved" not in str([tuple(r) for r in audit])
    accounts.set_consent(users[1]["id"], False)
    blank = client.get(path, headers=headers[0]).json()
    assert (
        not blank["saveConsultations"]
        and blank["birthProfile"] is None
        and blank["healthMemory"]["notes"] == ""
    )


def test_delete_cleans_target_account_and_preserves_other_users(
    managed,
):
    client, accounts, store, users, headers = managed
    target = users[1]["id"]
    other = users[2]["id"]
    owner = users[0]["id"]
    accounts.save_health_memory(target, "Synthetic private target profile")
    accounts.save_health_memory(other, "Other profile stays")
    accounts.save_gender(target, "male")
    store.send(target, target, "user", str(uuid4()), "Synthetic target message")
    store.send(target, owner, "support", str(uuid4()), "Synthetic reply")
    store.send(other, other, "user", str(uuid4()), "Other message stays")
    convo = client.app.state.conversations.create(target)["id"]
    with store.connect() as c:
        c.execute(
            "INSERT INTO wechat_identities VALUES(?,?,?)",
            ("synthetic-app", "synthetic-openid", target),
        )
        c.execute(
            "INSERT INTO admin_user_notes VALUES(?,?,?)",
            (target, "12345", "Synthetic note"),
        )
        c.execute(
            "INSERT INTO health_profile_updates VALUES(?,?,?,?,?)",
            ("saved-update", target, "completed", "{}", 1),
        )
        c.execute(
            "INSERT INTO conversation_turns(id,conversation_id,request,started_at,"
            "state,progress) VALUES(?,?,?,?,'complete',?)",
            ("saved-turn", convo, "{}", 1, "[]"),
        )
        c.execute(
            "INSERT INTO conversation_cancellations VALUES(?,?)", (convo, "old-cancel")
        )
    response = client.request(
        "DELETE",
        target_path(users),
        headers=headers[0],
        json=delete_payload(store, users[1]),
    )
    assert response.status_code == 200 and response.json() == {
        "deleted": True,
        "userId": target,
    }
    assert client.get(BASE + "/auth/me", headers=headers[1]).status_code == 401
    assert client.get(target_path(users), headers=headers[0]).status_code == 404
    with store.connect() as c:
        assert c.execute("SELECT 1 FROM users WHERE id=?", (target,)).fetchone() is None
        for table in [
            "sessions",
            "wechat_identities",
            "birth_profiles",
            "health_memories",
            "health_profile_updates",
            "conversations",
            "support_threads",
            "support_messages",
            "admin_user_notes",
        ]:
            assert (
                c.execute(
                    f"SELECT count(*) FROM {table} WHERE user_id=?", (target,)
                ).fetchone()[0]
                == 0
            ), table
        assert (
            c.execute(
                "SELECT 1 FROM conversation_turns WHERE id=?", ("saved-turn",)
            ).fetchone()
            is None
        )
        assert (
            c.execute(
                "SELECT 1 FROM conversation_cancellations WHERE conversation_id=?",
                (convo,),
            ).fetchone()
            is None
        )
        assert c.execute(
            "SELECT 1 FROM admin_audit WHERE target_id=? AND action='delete_account'",
            (target,),
        ).fetchone()
        assert not c.execute("PRAGMA foreign_key_check").fetchall()
    assert accounts.health_memory(other)["notes"] == "Other profile stays"
    assert len(store.messages(other)["messages"]) == 1
    accounts.finish_health_update(
        "saved-update",
        target,
        state="completed",
        notes="Late result must not revive account",
    )
    recreated = accounts.register("alice", "test-password")
    assert (
        recreated["id"] != target and store.messages(recreated["id"])["messages"] == []
    )


def test_delete_guards_identity_version_admin_auth_and_active_jobs_atomically(managed):
    client, accounts, store, users, headers = managed
    path = target_path(users)
    payload = delete_payload(store, users[1])
    assert (
        client.request(
            "DELETE", path, headers={"X-Wellness-Console": "1"}, json=payload
        ).status_code
        == 401
    )
    assert (
        client.request("DELETE", path, headers=headers[2], json=payload).status_code
        == 403
    )
    assert (
        client.request(
            "DELETE",
            path,
            headers=headers[0],
            json={**payload, "confirmUsername": "bob"},
        ).status_code
        == 422
    )
    assert (
        client.request(
            "DELETE",
            path,
            headers=headers[0],
            json={**payload, "profileVersion": "0" * 64},
        ).status_code
        == 409
    )
    mine = BASE + f"/admin/users/{users[0]['id']}"
    assert (
        client.request(
            "DELETE", mine, headers=headers[0], json=delete_payload(store, users[0])
        ).status_code
        == 403
    )
    with store.connect() as c:
        c.execute(
            "INSERT INTO health_profile_updates VALUES(?,?,?,?,?)",
            ("running-profile", users[1]["id"], "running", "{}", 1),
        )
    assert (
        client.request("DELETE", path, headers=headers[0], json=payload).status_code
        == 409
    )
    assert client.get(BASE + "/auth/me", headers=headers[1]).status_code == 200
    with store.connect() as c:
        c.execute("UPDATE health_profile_updates SET state='completed'")
    convo = client.app.state.conversations.create(users[1]["id"])["id"]
    with store.connect() as c:
        c.execute(
            "INSERT INTO conversation_turns(id,conversation_id,request,started_at,"
            "state,progress) VALUES(?,?,?,?,'running',?)",
            ("busy-turn", convo, "{}", 1, "[]"),
        )
    assert (
        client.request("DELETE", path, headers=headers[0], json=payload).status_code
        == 409
    )
    assert store.user(users[1]["id"])["username"] == "alice"


def test_owned_private_library_blocks_before_any_deletion(managed):
    client, accounts, store, users, headers = managed
    Library(accounts.path.parent / "knowledge_bases").create(
        "Synthetic private library", users[1]["id"]
    )
    response = client.request(
        "DELETE",
        target_path(users),
        headers=headers[0],
        json=delete_payload(store, users[1]),
    )
    assert response.status_code == 409
    assert client.get(BASE + "/auth/me", headers=headers[1]).status_code == 200


def test_unexpected_foreign_key_conflict_rolls_back_partial_cleanup(managed):
    client, accounts, store, users, headers = managed
    target = users[1]["id"]
    convo = client.app.state.conversations.create(target)["id"]
    accounts.save_health_memory(target, "Keep until whole deletion succeeds")
    with store.connect() as connection:
        connection.execute(
            "CREATE TABLE future_resource(user_id TEXT REFERENCES users(id))"
        )
        connection.execute("INSERT INTO future_resource VALUES(?)", (target,))
        connection.execute(
            "INSERT INTO conversation_turns(id,conversation_id,request,"
            "started_at,state,progress) VALUES(?,?,?,1,?,?)",
            ("kept-turn", convo, "{}", "complete", "[]"),
        )
    result = client.request(
        "DELETE",
        target_path(users),
        headers=headers[0],
        json=delete_payload(store, users[1]),
    )
    assert result.status_code == 409
    assert client.get(BASE + "/auth/me", headers=headers[1]).status_code == 200
    assert (
        accounts.health_memory(target)["notes"] == "Keep until whole deletion succeeds"
    )
    with store.connect() as connection:
        assert connection.execute(
            "SELECT 1 FROM conversation_turns WHERE id=?", ("kept-turn",)
        ).fetchone()
        assert connection.execute(
            "SELECT 1 FROM conversations WHERE id=?", (convo,)
        ).fetchone()
