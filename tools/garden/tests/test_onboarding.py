"""First-visit acknowledgements are private, idempotent and independent of resources."""
import copy
import sqlite3
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import install
from server.store import GameStore


def test_seen_survives_restart_and_does_not_change_the_garden(tmp_path):
    store = GameStore(tmp_path / "garden.sqlite3", clock=lambda: 1800000000000)
    before = copy.deepcopy(store.state("a")["state"])
    assert store.state("a")["onboarding"] == {"version": 1, "seen": False}
    assert store.mark_guide_seen("a") == {"version": 1, "seen": True}
    assert store.state("a")["state"] == before
    other = GameStore(store.path, clock=store.clock)
    assert other.state("a")["onboarding"]["seen"] is True
    assert other.state("b")["onboarding"]["seen"] is False


def test_resetting_only_the_server_seen_record_reopens_guidance_without_resetting_resources(tmp_path):
    store = GameStore(tmp_path / "garden.sqlite3", clock=lambda: 1800000000000)
    before = copy.deepcopy(store.state("a")["state"])
    store.mark_guide_seen("a")
    store.mark_guide_seen("b")
    with sqlite3.connect(store.path) as db:
        db.execute("DELETE FROM garden_onboarding WHERE owner=?", ("a",))
    assert store.state("a")["onboarding"] == {"version": 1, "seen": False}
    assert store.state("b")["onboarding"]["seen"] is True
    assert store.mark_guide_seen("a") == {"version": 1, "seen": True}
    assert store.state("a")["state"] == before


def test_concurrent_acknowledgements_keep_one_record_and_no_game_commands(tmp_path):
    store = GameStore(tmp_path / "garden.sqlite3", clock=lambda: 1800000000000)
    before = copy.deepcopy(store.state("a")["state"])
    with ThreadPoolExecutor(max_workers=4) as pool:
        replies = list(pool.map(lambda _: store.mark_guide_seen("a"), range(8)))
    assert all(reply == {"version": 1, "seen": True} for reply in replies)
    with sqlite3.connect(store.path) as db:
        assert db.execute("SELECT count(*) FROM garden_onboarding WHERE owner='a'").fetchone()[0] == 1
        assert db.execute("SELECT count(*) FROM commands").fetchone()[0] == 0
    assert store.state("a")["state"] == before


def test_api_authentication_owner_isolation_and_strict_acknowledgement(tmp_path):
    app, store = FastAPI(), GameStore(tmp_path / "garden.sqlite3")
    def auth(x_user: str | None = Header(default=None)):
        if not x_user:
            raise HTTPException(401)
        return {"id": x_user}
    install(app, auth, SimpleNamespace(project_root=tmp_path), store=store)
    client, url = TestClient(app), "/api/v1/herb-garden/onboarding"
    assert client.post(url, json={}).status_code == 401
    assert client.post(url, json={"owner": "b"}, headers={"x-user": "a"}).status_code == 422
    reply = client.post(url, json={}, headers={"x-user": "a"})
    assert reply.status_code == 200 and reply.json() == {"onboarding": {"version": 1, "seen": True}}
    assert client.get("/api/v1/herb-garden/state", headers={"x-user": "a"}).json()["onboarding"]["seen"] is True
    assert client.get("/api/v1/herb-garden/state", headers={"x-user": "b"}).json()["onboarding"]["seen"] is False
