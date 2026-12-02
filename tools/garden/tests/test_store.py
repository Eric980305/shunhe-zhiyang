import concurrent.futures
import hashlib
import json
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import install
from server.store import GameError, GameStore


@pytest.fixture
def game(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path / "game.sqlite3", clock=lambda: clock[0])
    return store, clock


def command(store, owner, action, identifier=None):
    return store.action(owner, identifier or str(uuid.uuid4()), action)


def test_tool_purchases_and_usage_are_authoritative_atomic_and_idempotent(game):
    store, clock = game
    buy_id = str(uuid.uuid4())
    purchase = {"type": "buy_tool", "item": "compost", "count": 2}
    first = command(store, "a", purchase, buy_id)
    replay = command(store, "a", purchase, buy_id)
    assert first["state"]["coins"] == replay["state"]["coins"] == 260
    assert replay["state"]["tools"]["compost"] == 2
    command(store, "a", {"type": "plant", "item": "zisuye", "plot": 1})
    use_id = str(uuid.uuid4())
    use = {"type": "use_tool", "item": "compost", "plot": 1}
    result = command(store, "a", use, use_id)
    result = command(store, "a", use, use_id)
    assert result["state"]["plots"][1]["readyAt"] == clock[0] + 5000
    assert result["state"]["tools"]["compost"] == 1
    before = store.state("a")["state"]
    with pytest.raises(GameError):
        command(store, "a", {"type": "use_tool", "item": "compost", "plot": 2})
    assert store.state("a")["state"] == before
    clock[0] += 5000
    with pytest.raises(GameError):
        command(store, "a", use)
    assert store.state("a")["state"]["tools"]["compost"] == 1


def test_workshop_tool_advances_a_batch_without_duplicate_products(game):
    store, _clock = game
    mutate(store, "a", items={"raw_bohe": 10})
    command(store, "a", {"type": "produce", "item": "bohe", "count": 10})
    command(store, "a", {"type": "buy_tool", "item": "work_token"})
    job = store.state("a")["state"]["jobs"][0]["id"]
    command(store, "a", {"type": "use_tool", "item": "work_token", "job": job})
    result = command(store, "a", {"type": "collect_all"})
    assert result["state"]["items"]["bohe"] == 2
    assert result["state"]["tools"]["work_token"] == 0
    with pytest.raises(GameError):
        command(store, "a", {"type": "collect_all"})


def mutate(store, owner, **values):
    with store.transaction() as db:
        _, state = store.load(db, owner, store.clock())
        state.update(values)
        store.save(db, owner, state, store.clock())


def test_same_medicine_append_retains_eight_ready_units_without_idle_credit(game):
    store, clock = game
    mutate(store, "a", items={"raw_bohe": 10}, coins=1000)
    command(store, "a", {"type": "produce", "item": "bohe", "count": 8})
    clock[0] += 120000
    appended = command(store, "a", {"type": "produce", "item": "bohe", "count": 2})["state"]
    assert len(appended["jobs"]) == 1
    job = appended["jobs"][0]
    assert job["count"] == 10 and job["collected"] == 0
    assert job["startedAt"] + 8 * 13000 == clock[0]
    assert appended["items"]["raw_bohe"] == 0 and appended["coins"] == 980
    first = command(store, "a", {"type": "collect", "job": job["id"]})["state"]
    assert first["items"]["bohe"] == 8 and first["jobs"][0]["collected"] == 8
    with pytest.raises(GameError, match="暂时没有"):
        command(store, "a", {"type": "collect", "job": job["id"]})
    clock[0] += 12999
    with pytest.raises(GameError):
        command(store, "a", {"type": "collect_all"})
    clock[0] += 1
    assert command(store, "a", {"type": "collect_all"})["state"]["items"]["bohe"] == 9
    clock[0] += 13000
    final = command(store, "a", {"type": "collect_all"})["state"]
    assert final["items"]["bohe"] == 10 and not final["jobs"]


def test_active_append_keeps_partial_work_and_rejected_append_is_atomic(game):
    store, clock = game
    mutate(store, "a", items={"raw_bohe": 2})
    first = command(store, "a", {"type": "produce", "item": "bohe"})["state"]["jobs"][0]
    clock[0] += 6500
    state = command(store, "a", {"type": "produce", "item": "bohe"})["state"]
    assert len(state["jobs"]) == 1 and state["jobs"][0]["count"] == 2
    assert state["jobs"][0]["startedAt"] == first["startedAt"]
    before = store.state("a")["state"]
    with pytest.raises(GameError, match="不足"):
        command(store, "a", {"type": "produce", "item": "bohe"})
    assert store.state("a")["state"] == before
    clock[0] += 6500
    assert command(store, "a", {"type": "collect_all"})["state"]["items"]["bohe"] == 1


def test_parallel_legacy_records_keep_clocks_and_collect_as_one_medicine(game):
    store, clock = game
    start = clock[0]
    old = [{"id": "old-a", "item": "bohe", "count": 4, "collected": 1, "startedAt": start, "seconds": 13},
           {"id": "old-b", "item": "bohe", "count": 4, "collected": 0, "startedAt": start + 13000, "seconds": 13}]
    mutate(store, "a", items={"raw_bohe": 2, "bohe": 1}, jobs=old)
    assert store.state("a")["state"]["jobs"] == old
    clock[0] += 52000
    state = command(store, "a", {"type": "produce", "item": "bohe", "count": 2})["state"]
    assert len(state["jobs"]) == 2 and sum(j["count"] for j in state["jobs"]) == 10
    assert [j["startedAt"] for j in state["jobs"]] == [start, start + 13000]
    state = command(store, "a", {"type": "collect", "job": "old-a"})["state"]
    assert state["items"]["bohe"] == 7 and len(state["jobs"]) == 2
    assert sum(j["collected"] for j in state["jobs"]) == 7
    with pytest.raises(GameError):
        command(store, "a", {"type": "collect", "job": "old-b"})
    clock[0] = start + 91000
    state = command(store, "a", {"type": "collect", "job": "old-b"})["state"]
    assert state["items"]["bohe"] == 10 and not state["jobs"]


def test_six_distinct_stations_allow_append_but_not_a_seventh_medicine(game):
    store, clock = game
    ingredients = {name: 1000 for recipe in store.recipes.values() for name in recipe["ingredients"]}
    mutate(store, "a", level=12, coins=10000, items=ingredients)
    recipes = list(store.recipes)
    # Retained pre-partition queues may exceed a zone quota; their exact records
    # and same-item appends survive, while a new seventh type is rejected.
    mutate(store, "a", jobs=[{"id": "old-"+str(i), "item": item, "count": 1, "collected": 0, "startedAt": clock[0], "seconds": store.recipes[item]["seconds"]} for i,item in enumerate(recipes[:6])])
    state = command(store, "a", {"type": "produce", "item": recipes[0], "count": 30})["state"]
    assert len(state["jobs"]) == 6 and state["jobs"][0]["count"] == 31
    with pytest.raises(GameError, match="工位已满|加工区已满"):
        command(store, "a", {"type": "produce", "item": recipes[6]})


def test_simultaneous_append_and_collection_replays_never_duplicate_products(game):
    store, clock = game
    mutate(store, "a", items={"raw_bohe": 10}, coins=1000)
    command(store, "a", {"type": "produce", "item": "bohe", "count": 8})
    clock[0] += 120000
    append_id = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: command(store, "a", {"type": "produce", "item": "bohe", "count": 2}, append_id), range(4)))
    assert sum(not r.get("replayed", False) for r in results) == 1
    state = store.state("a")["state"]
    assert state["coins"] == 980 and state["jobs"][0]["count"] == 10
    collect_id = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda _: command(store, "a", {"type": "collect_all"}, collect_id), range(4)))
    state = store.state("a")["state"]
    assert state["items"]["bohe"] == 8 and state["xp"] == 24


def test_acceleration_cannot_prepay_work_appended_after_completion(game):
    store, clock = game
    mutate(store, "a", items={"raw_bohe": 2}, tools={"work_token": 1})
    job = command(store, "a", {"type": "produce", "item": "bohe"})["state"]["jobs"][0]["id"]
    command(store, "a", {"type": "use_tool", "item": "work_token", "job": job})
    clock[0] += 60000
    state = command(store, "a", {"type": "produce", "item": "bohe"})["state"]
    assert state["jobs"][0]["startedAt"] + 13000 == clock[0]
    state = command(store, "a", {"type": "collect_all"})["state"]
    assert state["items"]["bohe"] == 1 and state["jobs"][0]["count"] == 2


def test_workshop_capability_is_explicit(game):
    store, _clock = game
    assert store.shop_rules["workshop"] == {"revision": 1, "queue": "same-item-sequential", "collection": "completed-units", "maxWorkstations": 6, "maxAppend": 30, "cancel": "unfinished-refund"}


@pytest.mark.parametrize("kind,item,price,bag", [
    ("buy", "bohe", 12, "seeds"), ("buy_tool", "compost", 10, "tools"),
])
def test_large_purchases_use_only_affordability_and_replay_without_double_spending(game, kind, item, price, bag):
    store, _ = game
    mutate(store, "buyer", coins=10000)
    before = store.state("buyer")["state"]
    maximum = before["coins"] // price
    action = {"type": kind, "item": item, "count": maximum}
    identifier = str(uuid.uuid4())
    first = command(store, "buyer", action, identifier)
    replay = command(store, "buyer", action, identifier)
    assert first["state"]["coins"] == replay["state"]["coins"] == 10000 % price
    assert first["state"][bag][item] == before[bag].get(item, 0) + maximum
    assert replay["replayed"]
    with pytest.raises(GameError, match="铜钱不足"):
        command(store, "buyer", {"type": kind, "item": item, "count": 1})
    assert store.state("buyer")["state"] == first["state"]


def test_racing_large_purchases_never_overdraw_the_shared_balance(game):
    store, _ = game
    mutate(store, "buyer", coins=1000)
    def buy():
        try:
            command(store, "buyer", {"type": "buy_tool", "item": "compost", "count": 100})
            return True
        except GameError:
            return False
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: buy(), range(2))) == [False, True]
    state = store.state("buyer")["state"]
    assert state["coins"] == 0 and state["tools"]["compost"] == 100


def test_auto_plant_uses_mixed_owned_seeds_dearest_first_in_snake_order(game):
    store, _ = game
    mutate(store, "planter", level=6, coins=123,
           seeds={"bohe": 10, "zisuye": 1, "juhua": 2, "shanzha": 1, "huangqi": 1, "renshen": 100})
    before = store.state("planter")["state"]
    identifier = str(uuid.uuid4())
    result = command(store, "planter", {"type": "plant_all"}, identifier)
    state = result["state"]
    assert [state["plots"][i]["crop"] for i in store.open_plots(6)] == [
        "bohe", "huangqi", "shanzha", "juhua", "juhua", "zisuye", "bohe", "bohe"]
    assert state["plots"][0] == before["plots"][0]
    assert state["coins"] == 123 and state["seeds"]["bohe"] == 8 and state["seeds"]["renshen"] == 100
    assert command(store, "planter", {"type": "plant_all"}, identifier)["state"] == state
    with pytest.raises(GameError, match="空地"):
        command(store, "planter", {"type": "plant_all"})
    mutate(store, "empty", seeds={"renshen": 100})
    empty = store.state("empty")["state"]
    with pytest.raises(GameError, match="药苗不足"):
        command(store, "empty", {"type": "plant_all"})
    assert store.state("empty")["state"] == empty


def test_api_custom_purchase_validation_preserves_other_batch_limits(game, tmp_path):
    store, _ = game
    app = FastAPI()
    def auth(authorization: str | None = Header(default=None)):
        if authorization != "Bearer synthetic-buyer":
            raise HTTPException(401)
        return {"id": "buyer"}
    install(app, auth, SimpleNamespace(project_root=tmp_path), store=store)
    client = TestClient(app)
    headers = {"Authorization": "Bearer synthetic-buyer"}
    mutate(store, "buyer", coins=10000)
    assert client.get("/api/v1/herb-garden/shop-rules").json() == store.shop_rules
    assert store.shop_rules["purchaseLimit"] == "affordable-coins"
    def post(action, authenticated=True):
        return client.post("/api/v1/herb-garden/actions", headers=headers if authenticated else {},
                           json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": action})
    assert post({"type": "buy", "item": "bohe", "count": 31}, False).status_code == 401
    before = store.state("buyer")["state"]
    for value in [0, -1, 1.5, True, "31", 9007199254740992]:
        assert post({"type": "buy", "item": "bohe", "count": value}).status_code == 422
    for kind in ["sell", "produce", "reserve"]:
        assert post({"type": kind, "item": "bohe", "count": 31}).status_code == 422
    assert post({"type": "buy", "item": "bohe", "count": 834}).status_code == 409
    assert store.state("buyer")["state"] == before
    result = post({"type": "buy", "item": "bohe", "count": 833})
    assert result.status_code == 200 and result.json()["state"]["coins"] == 4
    assert post({"type": "plant_all"}).status_code == 200


def test_idempotency_and_atomic_failed_spending(game):
    store, _clock = game
    store.state("a")
    before = store.state("a")["state"]
    with pytest.raises(GameError):
        command(store, "a", {"type": "buy", "item": "renshen", "count": 30})
    assert store.state("a")["state"] == before
    identifier = str(uuid.uuid4())
    first = command(store, "a", {"type": "buy", "item": "bohe"}, identifier)
    second = command(store, "a", {"type": "buy", "item": "bohe"}, identifier)
    assert second["replayed"] and first["state"]["coins"] == second["state"]["coins"]
    with pytest.raises(GameError):
        command(store, "a", {"type": "buy", "item": "bohe", "count": 2}, identifier)


def test_racing_thieves_cannot_overdraw_victim_or_energy(game):
    store, clock = game
    for owner in ("a", "b", "c"):
        command(store, owner, {"type": "public", "enabled": True})
    clock[0] += 9000
    garden = store.state("a")
    action = {
        "type": "steal",
        "target": garden["gardenId"],
        "plot": 0,
        "cropId": garden["state"]["plots"][0]["cropId"],
    }

    def take(owner):
        try:
            return command(store, owner, action)["notice"]
        except GameError:
            return None

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        results = list(pool.map(take, ("b", "c")))
    assert sum(bool(x) for x in results) == 1
    assert store.state("a")["state"]["plots"][0]["harvestLeft"] == 4
    assert sorted(store.state(x)["state"]["energy"] for x in ("b", "c")) == [100, 120]
    assert store.state("a")["state"]["logs"][0]["type"] == "stolen"
    command(store, "a", {"type": "harvest", "plot": 0})
    assert store.state("a")["state"]["items"]["raw_bohe"] == 4


def test_partial_batch_claims_and_repeated_collection(game):
    store, clock = game
    mutate(store, "a", items={"raw_bohe": 30})
    command(store, "a", {"type": "produce", "item": "bohe", "count": 30})
    clock[0] += 13000
    assert (
        command(store, "a", {"type": "collect_all"})["state"]["items"]["bohe"] == 1
    )
    with pytest.raises(GameError):
        command(store, "a", {"type": "collect_all"})
    clock[0] += 29 * 13000
    final = command(store, "a", {"type": "collect_all"})["state"]
    assert final["items"]["bohe"] == 30 and not final["jobs"]


def test_neighbor_responses_never_include_private_inventory_or_owner_ids(game):
    store, _clock = game
    for owner in ("a", "b"):
        command(store, owner, {"type": "public", "enabled": True})
    neighbor = store.neighbors("a")[0]
    assert set(neighbor) == {"id", "alias", "level", "plots", "badge", "badgeCount"}
    assert not store.neighbors("b")[0]["plots"][0]["canSteal"]
    with pytest.raises(GameError):
        command(
            store,
            "a",
            {
                "type": "steal",
                "target": store.state("a")["gardenId"],
                "plot": 0,
                "cropId": "",
            },
        )


def test_public_visit_exposes_all_positions_and_all_three_crop_states(game):
    store, clock = game
    for owner in ("a", "b", "c"):
        command(store, owner, {"type": "public", "enabled": True})
    command(store, "b", {"type": "plant", "item": "zisuye", "plot": 1})
    garden_id = store.state("b")["gardenId"]
    before = store.state("b")["state"]
    scene = store.visit("a", garden_id)
    assert set(scene["garden"]) == {"id", "alias", "level", "plots", "decorations", "flowers", "badge", "badgeCount", "orders", "friendDelivery"}
    assert len(scene["garden"]["plots"]) == 12
    assert [p["index"] for p in scene["garden"]["plots"]] == list(range(12))
    assert scene["garden"]["plots"][0]["status"] == "growing"
    assert scene["garden"]["plots"][2]["status"] == "empty"
    assert store.state("b")["state"] == before
    clock[0] += 8000
    plot = store.visit("a", garden_id)["garden"]["plots"][0]
    assert plot["status"] == "mature" and plot["canSteal"]
    stolen = command(store, "a", {"type": "steal", "target": garden_id, "plot": 0, "cropId": plot["cropId"]})["state"]
    assert stolen["energy"] == 100 and stolen["items"]["raw_bohe"] == 1
    other = store.visit("c", garden_id)["garden"]["plots"][0]
    assert other["status"] == "stolen" and other["stolen"] and not other["canSteal"]
    assert other["harvestLeft"] == 4
    row = next(g for g in store.neighbors("c") if g["id"] == garden_id)
    assert row["plots"][0]["status"] == "stolen"
    with pytest.raises(GameError, match="已被偷过"):
        command(store, "c", {"type": "steal", "target": garden_id, "plot": 0, "cropId": plot["cropId"]})
    assert store.state("c")["state"]["energy"] == 120
    harvested = command(store, "b", {"type": "harvest", "plot": 0})["state"]
    assert harvested["items"]["raw_bohe"] == 4
    assert store.visit("c", garden_id)["garden"]["plots"][0]["status"] == "empty"


def test_global_claim_is_once_even_if_more_than_one_unit_could_fit_the_retention_floor(tmp_path):
    clock = [1800000000000]
    catalog = json.loads((Path(__file__).parents[1] / "server/catalog.json").read_text())
    next(c for c in catalog["crops"] if c["id"] == "bohe")["yield"] = 20
    store = GameStore(tmp_path / "large-yield.sqlite3", catalog=catalog, clock=lambda: clock[0])
    for owner in ("a", "b", "c"):
        command(store, owner, {"type": "public", "enabled": True})
    plots = store.state("b")["state"]["plots"]
    plots[0]["harvestLeft"] = 20
    mutate(store, "b", plots=plots)
    clock[0] += 8000
    target = store.state("b")["gardenId"]
    action = {"type": "steal", "target": target, "plot": 0, "cropId": plots[0]["cropId"]}
    command(store, "a", action)
    assert store.state("b")["state"]["plots"][0]["harvestLeft"] == 19
    with pytest.raises(GameError, match="已被偷过"):
        command(store, "c", action)


def test_two_different_thieves_racing_for_one_crop_have_one_global_winner(game):
    store, clock = game
    for owner in ("a", "b", "c"):
        command(store, owner, {"type": "public", "enabled": True})
    clock[0] += 8000
    target = store.state("b")["gardenId"]
    crop_id = store.state("b")["state"]["plots"][0]["cropId"]
    action = {"type": "steal", "target": target, "plot": 0, "cropId": crop_id}
    def attempt(owner):
        try:
            command(store, owner, action)
            return True
        except GameError:
            return False
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(pool.map(attempt, ("a", "c"))) == 1
    thieves = [store.state(owner)["state"] for owner in ("a", "c")]
    assert sorted(s["energy"] for s in thieves) == [100, 120]
    assert sum(s["items"].get("raw_bohe", 0) for s in thieves) == 1
    assert store.state("b")["state"]["plots"][0]["harvestLeft"] == 4
    with store.transaction() as db:
        assert db.execute("SELECT COUNT(*) FROM thefts WHERE crop_id=?", (crop_id,)).fetchone()[0] == 1


def test_historical_claims_remain_visible_globally_without_deleting_old_rows(game):
    store, clock = game
    for owner in ("a", "b"):
        command(store, owner, {"type": "public", "enabled": True})
    target = store.state("b")["gardenId"]
    crop_id = store.state("b")["state"]["plots"][0]["cropId"]
    with store.transaction() as db:
        for old in ("old-thief-a", "old-thief-b"):
            db.execute("INSERT INTO thefts VALUES(?,?,?,?)", (old, crop_id, "b", clock[0]))
    reopened = GameStore(store.path, clock=lambda: clock[0])
    clock[0] += 8000
    assert reopened.visit("a", target)["garden"]["plots"][0]["status"] == "stolen"
    with pytest.raises(GameError, match="已被偷过"):
        command(reopened, "a", {"type": "steal", "target": target, "plot": 0, "cropId": crop_id})
    with reopened.transaction() as db:
        assert db.execute("SELECT COUNT(*) FROM thefts WHERE crop_id=?", (crop_id,)).fetchone()[0] == 2


def test_snake_position_five_is_visitable_and_replant_gets_a_fresh_global_claim(game):
    store, clock = game
    for owner in ("a", "b", "c"):
        command(store, owner, {"type": "public", "enabled": True})
    mutate(store, "b", level=3)
    command(store, "b", {"type": "plant", "item": "bohe", "plot": 5})
    clock[0] += 20000
    target = store.state("b")["gardenId"]
    plot = store.visit("a", target)["garden"]["plots"][5]
    first_id = plot["cropId"]
    action = {"type": "steal", "target": target, "plot": 5, "cropId": first_id}
    command(store, "a", action)
    command(store, "b", {"type": "harvest", "plot": 5})
    command(store, "b", {"type": "plant", "item": "bohe", "plot": 5})
    clock[0] += 20000
    next_id = store.visit("c", target)["garden"]["plots"][5]["cropId"]
    assert next_id != first_id
    before = store.state("c")["state"]
    with pytest.raises(GameError):
        command(store, "c", action)
    assert store.state("c")["state"] == before
    command(store, "c", {**action, "cropId": next_id})
    assert store.state("c")["state"]["items"]["raw_bohe"] == 1


def test_visit_privacy_access_changes_and_invalid_theft_never_spend_resources(game, tmp_path):
    store, clock = game
    for owner in ("a", "b"):
        command(store, owner, {"type": "public", "enabled": True})
    target = store.state("b")["gardenId"]
    own_id = store.state("a")["gardenId"]
    with pytest.raises(GameError):
        store.visit("a", own_id)
    plot = store.visit("a", target)["garden"]["plots"][0]
    action = {"type": "steal", "target": target, "plot": 0, "cropId": plot["cropId"]}
    before = store.state("a")["state"]
    for invalid in (action, {**action, "count": 2}):
        with pytest.raises(GameError):
            command(store, "a", invalid)
    assert store.state("a")["state"] == before
    clock[0] += 8000
    mutate(store, "a", energy=19)
    with pytest.raises(GameError, match="体力不足"):
        command(store, "a", action)
    assert store.state("a")["state"]["energy"] == 19
    command(store, "b", {"type": "public", "enabled": False})
    with pytest.raises(GameError):
        store.visit("a", target)
    app = FastAPI()
    def auth(authorization: str | None = Header(default=None)):
        if authorization != "Bearer synthetic-a":
            raise HTTPException(401)
        return {"id": "a"}
    install(app, auth, SimpleNamespace(project_root=tmp_path), store=store)
    client = TestClient(app)
    assert client.get('/api/v1/herb-garden/neighbors/' + target).status_code == 401
    headers = {"Authorization": "Bearer synthetic-a"}
    assert client.get('/api/v1/herb-garden/neighbors/' + target, headers=headers).status_code == 409
    assert client.get('/api/v1/herb-garden/neighbors/not-a-uuid', headers=headers).status_code == 422
    command(store, "b", {"type": "public", "enabled": True})
    response = client.get('/api/v1/herb-garden/neighbors/' + target, headers=headers)
    assert response.status_code == 200
    assert not {"owner", "items", "seeds", "coins", "jobs", "logs", "energy"}.intersection(response.json()["garden"])


def test_reward_nonce_is_single_use_and_energy_is_capped(game):
    store, _clock = game
    mutate(store, "a", energy=115)
    nonce = store.ad_challenge("a")
    assert not store.ad_reward("b", nonce, "wrong-user")
    assert store.ad_reward("a", nonce, "transaction-1")
    assert store.ad_reward("a", nonce, "transaction-1")
    assert not store.ad_reward("a", nonce, "transaction-2")
    state = store.state("a")["state"]
    assert state["energy"] == 120 and state["adsToday"] == 1


def test_api_auth_and_signed_ad_callback(game, tmp_path):
    store, _clock = game
    app = FastAPI()

    def auth(authorization: str | None = Header(default=None)):
        if authorization != "Bearer synthetic-a":
            raise HTTPException(401)
        return {"id": "a"}

    install(
        app,
        auth,
        SimpleNamespace(project_root=tmp_path),
        store=store,
        ad_config={
            "adpid": "unit-a",
            "secret": "synthetic-secret",
            "platforms": ["Android"],
        },
    )
    client = TestClient(app)
    assert client.get("/api/v1/herb-garden/rules").json() == store.land
    assert client.get("/api/v1/herb-garden/state").status_code == 401
    headers = {"Authorization": "Bearer synthetic-a"}
    assert (
        client.get("/api/v1/herb-garden/state", headers=headers).json()["land"]
        == store.land
    )
    mutate(store, "a", energy=90)
    nonce = client.post("/api/v1/herb-garden/ad-challenges", headers=headers).json()[
        "nonce"
    ]
    query = {
        "adpid": "unit-a",
        "sign": "invalid",
        "trans_id": "one",
        "user_id": "a",
        "extra": nonce,
    }
    assert not client.get("/api/v1/herb-garden/ad-callback", params=query).json()[
        "isValid"
    ]
    query["sign"] = hashlib.sha256(b"synthetic-secret:one").hexdigest()
    assert client.get("/api/v1/herb-garden/ad-callback", params=query).json()["isValid"]
    assert client.get("/api/v1/herb-garden/ad-callback", params=query).json()["isValid"]
    assert store.state("a")["state"]["energy"] == 100
    assert (
        client.post(
            "/api/v1/herb-garden/actions",
            headers=headers,
            json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "ad_reward"}},
        ).status_code
        == 422
    )


@pytest.mark.parametrize(
    "level,expected",
    [
        (1, [0, 1, 2]),
        (2, [0, 1, 2]),
        (3, [0, 1, 2, 5, 4]),
        (5, [0, 1, 2, 5, 4]),
        (6, [0, 1, 2, 5, 4, 3, 6, 7]),
        (9, [0, 1, 2, 5, 4, 3, 6, 7]),
        (10, [0, 1, 2, 5, 4, 3, 6, 7, 8, 11, 10, 9]),
        (30, [0, 1, 2, 5, 4, 3, 6, 7, 8, 11, 10, 9]),
    ],
)
def test_land_milestones_and_atomic_locked_plot_rejection(game, level, expected):
    store, _ = game
    mutate(store, "land-player", level=level, seeds={"bohe": 30})
    assert store.open_plots(level) == expected
    assert store.slots(level) == len(expected)
    state = command(store, "land-player", {"type": "plant_all", "item": "bohe"})[
        "state"
    ]
    assert {i for i, p in enumerate(state["plots"]) if p["crop"]} == set(expected)
    assert state["seeds"]["bohe"] == 30 - (len(expected) - 1)
    for index in set(range(12)) - set(expected):
        with pytest.raises(GameError, match="尚未解锁"):
            command(
                store, "land-player", {"type": "plant", "item": "bohe", "plot": index}
            )
        assert store.state("land-player")["state"] == state


def test_one_seed_uses_the_first_empty_plot_in_arrow_order(game):
    store, _ = game
    s = store.state("land-player")["state"]
    s["plots"][1] = dict(s["plots"][0], cropId="previous-1")
    s["plots"][2] = dict(s["plots"][0], cropId="previous-2")
    mutate(store, "land-player", level=3, seeds={"bohe": 1}, plots=s["plots"])
    state = command(store, "land-player", {"type": "plant_all", "item": "bohe"})[
        "state"
    ]
    assert state["plots"][5]["crop"] == "bohe"
    assert state["plots"][4]["crop"] is None


@pytest.mark.parametrize("level,index", [(3, 3), (6, 8)])
def test_legacy_planted_crop_survives_and_can_be_harvested(game, level, index):
    store, clock = game
    s = store.state("old-player")["state"]
    original_id = s["plots"][0]["cropId"]
    s["plots"][index] = s["plots"][0]
    s["plots"][0] = store.empty_plot()
    mutate(store, "old-player", level=level, plots=s["plots"])
    assert store.state("old-player")["state"]["plots"][index]["cropId"] == original_id
    clock[0] += 9000
    state = command(store, "old-player", {"type": "harvest", "plot": index})["state"]
    assert state["items"]["raw_bohe"] == 5
    assert state["plots"][index]["crop"] is None
    with pytest.raises(GameError, match="尚未解锁"):
        command(store, "old-player", {"type": "plant", "item": "bohe", "plot": index})


@pytest.mark.parametrize("level,extra,total", [(2, 2, 5), (5, 3, 8), (9, 4, 12)])
def test_upgrade_opens_only_the_new_milestone_plots(game, level, extra, total):
    store, _ = game
    mutate(store, "upgrade-player", level=level, xp=10000, coins=100000)
    result = command(store, "upgrade-player", {"type": "upgrade"})
    assert f"新增{extra}畦土地" in result["notice"]
    assert store.slots(result["state"]["level"]) == total
