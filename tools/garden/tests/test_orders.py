"""Use isolated databases to exercise order replay, races and all-or-nothing stock."""

import concurrent.futures
import copy
import json
import subprocess
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import install
from server.order_board import ORDER_RULES, current_offers, generation, order_level
from server.store import GameError, GameStore


@pytest.fixture
def store(tmp_path):
    return GameStore(tmp_path / "game.sqlite3", clock=lambda: 1800000000000)


def action(store, payload, identifier=None):
    return store.action("orders-test", identifier or str(uuid.uuid4()), payload)["state"]


def mutate(store, **values):
    with store.transaction() as db:
        _, state = store.load(db, "orders-test", store.clock())
        state.update(values)
        store.save(db, "orders-test", state, store.clock())


def offers(store, state):
    return current_offers(state, store.patients, store.items)


def refresh(store):
    return action(store, {"type": "refresh_orders", "generation": generation(store.state("orders-test")["state"])})


def mixed(store):
    mutate(store, level=12, items={item: 100 for item in store.items})
    for _ in range(20):
        state = refresh(store)
        offer = next((offer for offer in offers(store, state) if len(offer["needs"]) > 1), None)
        if offer:
            return state, offer
    raise AssertionError("No multi-item quote was generated")


def test_refresh_is_free_unlocked_varied_and_replay_safe(store):
    mutate(store, items={"bohe": 33}, reserved={"bohe": 2})
    before = store.state("orders-test")["state"]
    identifier = str(uuid.uuid4())
    first = action(store, {"type": "refresh_orders", "generation": 0}, identifier)
    assert action(store, {"type": "refresh_orders", "generation": 0}, identifier) == first
    for key in ("items", "seeds", "reserved", "coins", "xp", "fulfilled", "orders", "plots", "jobs", "tools", "pharmacy"):
        assert first[key] == before[key]
    previous = first
    for _ in range(20):
        state = refresh(store)
        current = offers(store, state)
        assert len({offer["templateId"] for offer in current}) == 3
        assert all(order_level(offer, store.items) <= 1 for offer in current)
        assert not ({offer["templateId"] for offer in current} & {offer["templateId"] for offer in offers(store, previous)})
        previous = state
    with pytest.raises(GameError, match="已更新"):
        action(store, {"type": "refresh_orders", "generation": 0})


def test_legacy_quotes_and_inventory_survive_adoption(store):
    mutate(store, items={"bohe": 33}, orders=[0, 4, 5])
    before = store.state("orders-test")["state"]
    old = offers(store, before)
    state = action(store, {"type": "fulfill_order", "offerId": old[0]["id"]})
    assert state["items"] == {"bohe": 30} and state["coins"] == 364 and state["xp"] == 15
    assert state["orders"] == [0, 4, 5] and state["fulfilled"] == 1
    assert offers(store, state)[1:] == old[1:]
    with pytest.raises(GameError, match="按新清单"):
        action(store, {"type": "order", "slot": 0, "order": 0})
    assert store.state("orders-test")["state"] == state


def test_multi_item_missing_or_locked_quote_never_debits_and_complete_replays_once(store):
    before, offer = mixed(store)
    last, quantity = list(offer["needs"].items())[-1]
    missing = {**before["items"], last: quantity - 1}
    mutate(store, items=missing)
    failed = store.state("orders-test")["state"]
    with pytest.raises(GameError, match="还差1份"):
        action(store, {"type": "fulfill_order", "offerId": offer["id"]})
    assert store.state("orders-test")["state"] == failed
    mutate(store, items=before["items"], level=order_level(offer, store.items) - 1)
    with pytest.raises(GameError, match="尚未解锁"):
        action(store, {"type": "fulfill_order", "offerId": offer["id"]})
    mutate(store, level=12)
    identifier = str(uuid.uuid4()); payload = {"type": "fulfill_order", "offerId": offer["id"]}
    state = action(store, payload, identifier)
    assert action(store, payload, identifier) == state
    for item, quantity in offer["needs"].items():
        assert state["items"][item] == before["items"][item] - quantity
    assert state["coins"] == before["coins"] + offer["base"] + offer["bonus"]
    assert state["xp"] == before["xp"] + offer["xp"] and state["fulfilled"] == 1
    for other in offers(store, before):
        if other["id"] != offer["id"]:
            assert other in offers(store, state)
    with pytest.raises(GameError, match="已更新"):
        action(store, payload)
    assert store.state("orders-test")["state"] == state


@pytest.mark.parametrize("race", ["refresh", "deliver", "refresh-deliver", "same-id"])
def test_concurrent_races_have_one_board_mutation_or_one_idempotent_result(store, race):
    before, offer = mixed(store)
    refresh_payload = {"type": "refresh_orders", "generation": generation(before)}
    delivery = {"type": "fulfill_order", "offerId": offer["id"]}
    tasks = [refresh_payload] * 2 if race == "refresh" else [delivery] * 2 if race in {"deliver", "same-id"} else [refresh_payload, delivery]
    shared = str(uuid.uuid4()) if race == "same-id" else None
    def run(payload):
        try:
            return action(store, payload, shared)
        except GameError:
            return None
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(run, tasks))
    assert sum(result is not None for result in results) == (2 if shared else 1)
    state = store.state("orders-test")["state"]
    assert generation(state) == generation(before) + 1
    delivered = state["fulfilled"] - before["fulfilled"]
    assert delivered in (0, 1)
    assert state["coins"] == before["coins"] + delivered * (offer["base"] + offer["bonus"])
    for item, quantity in offer["needs"].items():
        assert state["items"][item] == before["items"][item] - delivered * quantity


def test_api_rejects_forged_prices_quantities_ids_and_authenticates_new_actions(store):
    def anonymous():
        raise HTTPException(status_code=401, detail="Authentication required")
    protected = FastAPI()
    install(protected, anonymous, SimpleNamespace(project_root=store.path.parent), store=store)
    for payload in [{"type": "refresh_orders", "generation": 0}, {"type": "fulfill_order", "offerId": "legacy-0-0"}]:
        assert TestClient(protected).post('/api/v1/herb-garden/actions', json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": payload}).status_code == 401
    app = FastAPI()
    install(app, lambda: {"id": "orders-test"}, SimpleNamespace(project_root=store.path.parent), store=store)
    client = TestClient(app)
    assert client.get('/api/v1/herb-garden/shop-rules').json()["orders"] == ORDER_RULES
    for payload in [{"type": "refresh_orders", "generation": True}, {"type": "refresh_orders", "generation": 0, "base": 9999}, {"type": "fulfill_order", "offerId": "x" * 81}, {"type": "fulfill_order", "offerId": "legacy-0-0", "needs": {"bohe": 0}}]:
        assert client.post('/api/v1/herb-garden/actions', json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": payload}).status_code == 422
    for payload in [{"type": "refresh_orders"}, {"type": "refresh_orders", "generation": 0, "count": 2}, {"type": "fulfill_order", "offerId": "missing"}]:
        assert client.post('/api/v1/herb-garden/actions', json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": payload}).status_code == 409
    response = client.post('/api/v1/herb-garden/actions', json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "refresh_orders", "generation": 0}})
    assert response.status_code == 200 and response.json()["state"]["clinicOrders"]["active"]


def test_javascript_and_python_refresh_and_delivery_match_exactly(store):
    clock = [1800000000000]
    store.clock = lambda: clock[0]
    mutate(store, level=12, items={item: 100 for item in store.items})
    initial = store.state("orders-test")["state"]
    state = copy.deepcopy(initial)
    steps = []
    for n in range(12):
        clock[0] += 3600000
        payload = {"type": "refresh_orders", "generation": generation(state)} if n % 3 == 0 else {"type": "fulfill_order", "offerId": offers(store, state)[n % 3]["id"]}
        steps.append({"action": payload, "now": clock[0]}); state = action(store, payload)
    root = Path(__file__).parents[3]
    script = "import {localAction} from './mobile/pages/herb-garden/model.js';import fs from 'node:fs';const x=JSON.parse(fs.readFileSync(0,'utf8'));let s=x.state;for(const {action,now} of x.steps)s=localAction(s,action,now).state;console.log(JSON.stringify(s))"
    result = subprocess.run(["node", "--input-type=module", "-e", script], cwd=root, input=json.dumps({"state": initial, "steps": steps}), text=True, capture_output=True, check=True)
    assert json.loads(result.stdout) == state
