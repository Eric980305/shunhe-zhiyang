"""Area identity, material economy, migration and transaction races."""
import concurrent.futures
import json
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import Action, install
from server.store import GameError, GameStore


@pytest.fixture
def game(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path / "areas.sqlite3", clock=lambda: clock[0])
    with store.transaction() as db:
        _, state = store.load(db, "a", clock[0])
        state.update(coins=100000, level=30)
        state["items"] = {name: 10000 for name in store.items if name not in {"mint_leaf","chrysanthemum","hawthorn_slice","astragalus_slice","raw_jineijin","source_haipiaoxiao","source_wulingzhi","source_huashi","source_quanxie","source_haima","source_lubian"}}
        store.save(db, "a", state, clock[0])
    return store, clock


def command(store, kind, identifier=None, **fields):
    return store.action("a", identifier or str(uuid.uuid4()), {"type": kind, **fields})["state"]


def test_new_actions_accept_area_quantities_but_retain_existing_batch_limits(game):
    store, _ = game
    assert Action(type="start_area", item="bohe", count=120).count == 120
    assert Action(type="buy_material", item="timber", count=100).count == 100
    for kind in ("produce", "sell", "reserve", "upgrade_pharmacy"):
        with pytest.raises(ValueError):
            Action(type=kind, item="bohe", count=31)
    assert store.shop_rules["pharmacy"] == json.loads(
        Path(__file__).parents[1].joinpath("server/pharmacy-rules.json").read_text())


def two_material_areas(store):
    with store.transaction() as db:
        _, state = store.load(db, "a", store.clock())
        state["pharmacy"]["level"] = 2
        store.save(db, "a", state, store.clock())


def test_identical_medicines_are_separate_and_collecting_one_retains_the_other(game):
    store, clock = game
    two_material_areas(store)
    first = command(store, "start_area", item="bohe", count=120)["jobs"][0]
    clock[0] += 1000
    second = command(store, "start_area", item="bohe", count=2)["jobs"][1]
    assert first["areaId"] != second["areaId"]
    before = store.state("a")["state"]
    with pytest.raises(GameError, match="已满"):
        command(store, "start_area", item="juhua")
    assert store.state("a")["state"] == before
    with pytest.raises(GameError, match="更新客户端"):
        command(store, "produce", item="bohe")
    clock[0] += 26000
    result = command(store, "collect", job=second["id"])
    assert result["jobs"] == [first] and result["items"]["bohe"] == 10002
    assert len(command(store, "start_area", item="juhua")["jobs"]) == 2


def test_cancelling_one_area_preserves_sibling_clock_stock_and_completed_outputs(game):
    store, clock = game
    two_material_areas(store)
    first = command(store, "start_area", item="bohe", count=10)["jobs"][0]
    before = command(store, "start_area", item="bohe", count=5)
    clock[0] += 27000
    result = command(store, "cancel_job", job=first["id"])
    assert result["items"]["raw_bohe"] == before["items"]["raw_bohe"] + 8
    assert result["coins"] == before["coins"] + 16
    assert result["jobs"][0]["count"] == 2 and result["jobs"][1] == before["jobs"][1]
    result = command(store, "collect", job=first["id"])
    assert result["jobs"] == [before["jobs"][1]] and result["items"]["bohe"] == 10002
    clock[0] += 38000
    result = command(store, "collect_all")
    assert not result["jobs"] and result["items"]["bohe"] == 10007


def test_every_recipe_cap_is_authoritative_and_over_capacity_never_spends(game):
    store, _ = game
    for recipe in store.recipes.values():
        limit = store.pharmacy_rules["limits"][recipe["id"]]
        before = store.state("a")["state"]
        with pytest.raises(GameError, match="每个加工区最多"):
            command(store, "start_area", item=recipe["id"], count=limit+1)
        assert store.state("a")["state"] == before
        result = command(store, "start_area", item=recipe["id"], count=limit)
        job = result["jobs"][0]
        assert job["capacity"] == limit and job["count"] == limit
        command(store, "cancel_job", job=job["id"])


def test_all_upgrade_bills_are_atomic_and_independent_from_garden_progress(game):
    store, _ = game
    start = store.state("a")["state"]
    for stage in store.pharmacy_rules["levels"][1:]:
        # Supply all but the last material to exercise rollback after partial checks.
        entries = list(stage["cost"].items())
        for name, needed in entries[:-1]:
            command(store, "buy_material", item=name, count=needed)
        before = store.state("a")["state"]
        with pytest.raises(GameError, match="不足"):
            command(store, "upgrade_pharmacy")
        assert store.state("a")["state"] == before
        name, needed = entries[-1]
        before = command(store, "buy_material", item=name, count=needed)
        command_id = str(uuid.uuid4())
        result = command(store, "upgrade_pharmacy", command_id)
        assert command(store, "upgrade_pharmacy", command_id) == result
        assert result["pharmacy"]["level"] == stage["level"]
        assert all(count == 0 for count in result["pharmacy"]["materials"].values())
        assert result["level"] == start["level"] and result["xp"] == start["xp"]
        assert result["coins"] == before["coins"]
    with pytest.raises(GameError, match="最高等级"):
        command(store, "upgrade_pharmacy")


def test_material_purchase_idempotency_and_last_slot_race_cannot_double_spend(game):
    store, _ = game
    identifier = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: command(store, "buy_material", identifier,
                                                  item="timber", count=6), range(4)))
    assert all(result["coins"] == 99952 for result in results)
    assert results[0]["pharmacy"]["materials"]["timber"] == 6
    command(store, "buy_material", item="stone", count=4)
    upgrade_id = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: command(store, "upgrade_pharmacy", upgrade_id), range(4)))
    assert all(result["pharmacy"]["level"] == 2 for result in results)
    command(store, "start_area", item="bohe")
    command(store, "start_area", item="bohe")
    before = store.state("a")["state"]

    def last_slot(_):
        try:
            command(store, "start_area", item="yupingfeng")
            return True
        except GameError:
            return False

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        assert sum(pool.map(last_slot, range(6))) == 1
    result = store.state("a")["state"]
    assert len(result["jobs"]) == 3 and result["coins"] == before["coins"] - 2
    assert result["items"]["raw_bohe"] == before["items"]["raw_bohe"]
    assert result["items"]["huangqi"] == before["items"]["huangqi"] - 2


def test_legacy_jobs_keep_original_clocks_and_claims_without_free_building_levels(game):
    store, clock = game
    jobs = [{"id": "old-" + str(i), "item": item, "count": 200, "collected": 5,
             "startedAt": clock[0] - 30000, "seconds": store.recipes[item]["seconds"]}
            for i, item in enumerate(["bohe", "juhua", "shanzha"])]
    jobs.append({**jobs[0], "id": "parallel", "count": 3, "collected": 0})
    with store.transaction() as db:
        _, state = store.load(db, "a", clock[0])
        del state["pharmacy"]
        state["jobs"] = jobs
        store.save(db, "a", state, clock[0])
    migrated = store.state("a")["state"]
    assert migrated["jobs"] == jobs and migrated["pharmacy"]["level"] == 1
    assert migrated["pharmacy"]["materials"] == {} and not migrated["pharmacy"]["active"]
    assert sorted(migrated["pharmacy"]["positions"].values()) == [0, 1, 2]
    with pytest.raises(GameError, match="已满"):
        command(store, "start_area", item="bohe")
    clock[0] += 100000000
    result = command(store, "collect", job=jobs[0]["id"])
    assert result["items"]["bohe"] == 10198
    assert result["jobs"] == jobs[1:3]
    result = command(store, "collect_all")
    assert not result["jobs"] and result["pharmacy"]["level"] == 1


def test_authenticated_api_owns_materials_and_area_commands_and_replays_once(game, tmp_path):
    store, _ = game
    app = FastAPI()

    def authenticate(authorization: str | None = Header(default=None)):
        if authorization != "Bearer synthetic-test-token":
            raise HTTPException(401)
        return {"id": "a"}

    install(app, authenticate, SimpleNamespace(project_root=tmp_path), store=store)
    client = TestClient(app)
    route = "/api/v1/herb-garden/actions"
    headers = {"Authorization": "Bearer synthetic-test-token"}
    payload = {"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "buy_material", "item": "timber", "count": 6}}
    assert client.post(route, json=payload).status_code == 401
    first = client.post(route, json=payload, headers=headers)
    assert first.status_code == 200
    assert first.json()["state"]["pharmacy"]["materials"]["timber"] == 6
    assert client.post(route, json=payload, headers=headers).json()["replayed"] is True
    payload = {"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "start_area", "item": "bohe", "count": 120, "area": 1}}
    first = client.post(route, json=payload, headers=headers)
    assert first.status_code == 200
    replay = client.post(route, json=payload, headers=headers)
    assert replay.json()["replayed"] is True and len(replay.json()["state"]["jobs"]) == 1
    assert list(replay.json()["state"]["pharmacy"]["positions"].values()) == [1]
    assert replay.json()["state"]["coins"] == first.json()["state"]["coins"]
    payload["action"]["owner"] = "b"
    assert client.post(route, json=payload, headers=headers).status_code == 422
    assert store.state("b")["state"]["pharmacy"] == store.fresh_pharmacy()
