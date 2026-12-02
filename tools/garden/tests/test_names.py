"""Account display names name public gardens without changing either save store."""

import hashlib
import sqlite3
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import install
from server.store import GameStore


def account_fixture(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, nickname TEXT)")
        db.executemany("INSERT INTO users VALUES (?,?,?)", [
            ("a", "采药客", "这个是昵称"),
            ("b", "Garden_Owner-1109", "另一昵称"),
        ])


def seeded_game(path, **kwargs):
    store = GameStore(path, clock=lambda: 1800000000000, **kwargs)
    for owner in ("a", "b"):
        store.action(owner, str(uuid.uuid4()), {"type": "public", "enabled": True})
    with store.transaction() as db:
        db.execute("UPDATE gardens SET alias='药友1109' WHERE owner='b'")
    return store


def test_existing_neighbor_uses_username_without_owner_reentering_or_save_changes(tmp_path):
    accounts = tmp_path / "auth.sqlite3"
    account_fixture(accounts)
    store = seeded_game(tmp_path / "garden.sqlite3", account_path=accounts)
    before_auth = hashlib.sha256(accounts.read_bytes()).hexdigest()
    before_game = hashlib.sha256(store.path.read_bytes()).hexdigest()
    neighbor = store.neighbors("a")[0]
    assert neighbor["alias"] == "药友-Garden_Owner-1109"
    assert store.visit("a", neighbor["id"])["garden"]["alias"] == neighbor["alias"]
    assert set(neighbor) == {"id", "alias", "level", "plots", "badge", "badgeCount"}
    assert hashlib.sha256(accounts.read_bytes()).hexdigest() == before_auth
    assert hashlib.sha256(store.path.read_bytes()).hexdigest() == before_game
    assert store.state("b")["alias"] == neighbor["alias"]
    assert store.state("a")["alias"] == "药友-采药客"
    with sqlite3.connect(accounts) as db:
        db.execute("UPDATE users SET username=? WHERE id='b'", ("药园主" + "x" * 61,))
    expected = "药友-药园主" + "x" * 61
    assert store.neighbors("a")[0]["alias"] == expected
    assert store.visit("a", neighbor["id"])["garden"]["alias"] == expected


def test_wechat_neighbor_uses_current_nickname_without_reentering_or_save_changes(tmp_path):
    accounts = tmp_path / "auth.sqlite3"
    account_fixture(accounts)
    with sqlite3.connect(accounts) as db:
        db.execute("UPDATE users SET username='微信用户', nickname='  缘壹  ' WHERE id='b'")
    store = seeded_game(tmp_path / "garden.sqlite3", account_path=accounts)
    before_auth = hashlib.sha256(accounts.read_bytes()).hexdigest()
    before_game = hashlib.sha256(store.path.read_bytes()).hexdigest()

    neighbor = store.neighbors("a")[0]
    assert neighbor["alias"] == "药友-缘壹"
    assert store.visit("a", neighbor["id"])["garden"]["alias"] == "药友-缘壹"
    assert set(neighbor) == {"id", "alias", "level", "plots", "badge", "badgeCount"}
    assert hashlib.sha256(accounts.read_bytes()).hexdigest() == before_auth
    assert hashlib.sha256(store.path.read_bytes()).hexdigest() == before_game
    assert store.state("b")["alias"] == "药友-缘壹"
    with sqlite3.connect(accounts) as db:
        db.execute("UPDATE users SET nickname='缘壹新名字' WHERE id='b'")
    assert store.neighbors("a")[0]["alias"] == "药友-缘壹新名字"
    assert store.visit("a", neighbor["id"])["garden"]["alias"] == "药友-缘壹新名字"
    assert store.state("b")["alias"] == "药友-缘壹新名字"
    with sqlite3.connect(store.path) as db:
        assert db.execute("SELECT alias FROM gardens WHERE owner='b'").fetchone()[0] == "药友1109"


@pytest.mark.parametrize("username,nickname,expected", [
    (" 微信用户 ", "缘壹", "药友-缘壹"),
    ("微信用户", None, "药友-未命名"),
    ("微信用户", "   ", "药友-未命名"),
    ("微信用户", " 微信用户 ", "药友-未命名"),
    (None, " 缘壹 ", "药友-缘壹"),
    (" ", "缘壹", "药友-缘壹"),
    (" ", None, "药友-未命名"),
])
def test_default_account_names_use_nickname_or_safe_fallback(tmp_path, username, nickname, expected):
    accounts = tmp_path / "auth.sqlite3"
    account_fixture(accounts)
    with sqlite3.connect(accounts) as db:
        db.execute("UPDATE users SET username=?,nickname=? WHERE id='b'", (username, nickname))
    store = seeded_game(tmp_path / "garden.sqlite3", account_path=accounts)
    neighbor = store.neighbors("a")[0]
    assert neighbor["alias"] == expected
    assert store.visit("a", neighbor["id"])["garden"]["alias"] == expected


@pytest.mark.parametrize("username,nickname,actor", [
    ("采药客", "这个是昵称", "药友-采药客"),
    ("微信用户", "缘壹", "药友-缘壹"),
])
def test_new_theft_log_uses_display_name_and_retains_atomic_reward_and_replay(tmp_path, username, nickname, actor):
    accounts = tmp_path / "auth.sqlite3"
    account_fixture(accounts)
    with sqlite3.connect(accounts) as db:
        db.execute("UPDATE users SET username=?,nickname=? WHERE id='a'", (username, nickname))
    store = seeded_game(tmp_path / "garden.sqlite3", account_path=accounts)
    with store.transaction() as db:
        row, state = store.load(db, "b", store.clock())
        state["plots"][0]["readyAt"] = store.clock() - 1
        store.save(db, "b", state, store.clock())
        target, crop_id = row["garden_id"], state["plots"][0]["cropId"]
    command_id = str(uuid.uuid4())
    action = {"type": "steal", "target": target, "plot": 0, "cropId": crop_id}
    first = store.action("a", command_id, action)
    replay = store.action("a", command_id, action)
    assert first["state"] == replay["state"]
    assert first["state"]["energy"] == 100 and first["state"]["items"]["raw_bohe"] == 1
    victim = store.state("b")["state"]
    assert victim["plots"][0]["harvestLeft"] == 4
    assert victim["logs"][0]["text"] == actor + "偷走1份薄荷"
    assert len([entry for entry in victim["logs"] if entry["type"] == "stolen"]) == 1


@pytest.mark.parametrize("username,nickname,expected", [
    ("Garden_Owner-1109", "另一昵称", "药友-Garden_Owner-1109"),
    ("微信用户", "缘壹", "药友-缘壹"),
])
def test_production_mount_resolves_account_names_for_existing_gardens(tmp_path, username, nickname, expected):
    accounts = tmp_path / "data/auth.sqlite3"
    account_fixture(accounts)
    with sqlite3.connect(accounts) as db:
        db.execute("UPDATE users SET username=?,nickname=? WHERE id='b'", (username, nickname))
    seeded_game(tmp_path / "data/herb_garden.sqlite3")
    app = FastAPI()

    def auth(authorization: str | None = Header(default=None)):
        if authorization != "Bearer synthetic-a":
            raise HTTPException(401)
        return {"id": "a", "username": "not-the-account-source", "nickname": "nickname"}

    store = install(app, auth, SimpleNamespace(project_root=tmp_path))
    client = TestClient(app)
    endpoint = "/api/v1/herb-garden"
    headers = {"Authorization": "Bearer synthetic-a"}
    assert client.get(endpoint + "/neighbors").status_code == 401
    own = client.get(endpoint + "/state", headers=headers).json()
    assert own["alias"] == "药友-采药客"
    neighbors = client.get(endpoint + "/neighbors", headers=headers).json()["gardens"]
    assert neighbors[0]["alias"] == expected
    visit = client.get(endpoint + "/neighbors/" + neighbors[0]["id"], headers=headers)
    assert visit.json()["garden"]["alias"] == neighbors[0]["alias"]
    assert store.account_path == accounts
    spoof = {"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "public", "enabled": True, "alias": "伪造名字"}}
    assert client.post(endpoint + "/actions", json=spoof, headers=headers).status_code == 422


def test_missing_account_never_leaks_owner_hash_or_creates_auth_database(tmp_path):
    accounts = tmp_path / "auth.sqlite3"
    store = seeded_game(tmp_path / "garden.sqlite3", account_path=accounts)
    assert store.neighbors("a")[0]["alias"] == "药友-未命名"
    assert store.state("b")["alias"] == "药友-未命名"
    assert not accounts.exists()
    account_fixture(accounts)
    with sqlite3.connect(accounts) as db:
        db.execute("DELETE FROM users WHERE id='b'")
    assert store.neighbors("a")[0]["alias"] == "药友-未命名"
