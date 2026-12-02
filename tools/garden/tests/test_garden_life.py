"""Decoration inventory conservation, social boundaries, and once-only rewards."""

import copy
import json
import sqlite3
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import install
from server.garden_life import DECORATIONS, LIFE_RULES, free_cell, placement_valid
from server.store import GameError, GameStore


@pytest.fixture
def game(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path / "garden.sqlite3", clock=lambda: clock[0])
    for owner in ("a", "b", "c"):
        store.action(owner, str(uuid.uuid4()), {"type": "public", "enabled": True})
    return store, clock


def act(store, owner, **action):
    return store.action(owner, str(uuid.uuid4()), action)


def space(layout, item="grass", rotation=0, skip=None):
    for x in range(24):
        for y in range(24):
            if (x, y) != skip and placement_valid(layout, DECORATIONS[item], x, y, rotation):
                return {"x": x, "y": y, "rotation": rotation}
    raise AssertionError("Expected free space")


def layout(store, owner="a"):
    return store.state(owner)["state"]["decorations"]


def test_existing_save_adds_only_new_fields_and_never_regrants_starter_pack(game):
    store, _ = game
    before = store.state("a")["state"]
    with store.transaction() as db:
        legacy = copy.deepcopy(before)
        del legacy["decorations"], legacy["peach"]
        store.save(db, "a", legacy, store.clock())
    migrated = store.state("a")["state"]
    assert {k: v for k, v in migrated.items() if k not in {"decorations", "peach"}} == legacy
    assert migrated["decorations"]["placed"][0]["item"] == "peach_pond"
    act(store, "a", type="recall_decorations", layoutRevision=0)
    restarted = GameStore(store.path, clock=store.clock).state("a")["state"]
    assert restarted["decorations"]["placed"] == []
    assert restarted["decorations"]["bag"]["peach_pond"] == 1


def test_cancel_is_a_client_draft_and_confirm_rotate_recall_conserve_inventory(game):
    store, _ = game
    initial = store.state("a")["state"]
    current = layout(store)
    action = {"type": "place_decoration", "item": "yellow_flowers", "layoutRevision": current["revision"], **space(current, "yellow_flowers", 1)}
    command = str(uuid.uuid4())
    first = store.action("a", command, action)
    assert store.action("a", command, action)["state"] == first["state"]
    placed = first["state"]["decorations"]["placed"][-1]
    assert placed["rotation"] == 1
    assert first["state"]["decorations"]["bag"]["yellow_flowers"] == initial["decorations"]["bag"]["yellow_flowers"] - 1
    act(store, "a", type="recall_decoration", instance=placed["id"], layoutRevision=layout(store)["revision"])
    state = store.state("a")["state"]
    assert state["decorations"]["bag"] == initial["decorations"]["bag"]
    for key in ("coins", "items", "plots", "jobs", "xp", "energy"):
        assert state[key] == initial[key]


@pytest.mark.parametrize("bad", [{"x": -1}, {"x": True}, {"x": 100}, {"rotation": 4}, {"x": 0, "y": 0}, {"layoutRevision": 300}])
def test_invalid_or_stale_placements_have_no_partial_inventory_changes(game, bad):
    store, _ = game
    before = store.state("a")["state"]
    a = {"type": "place_decoration", "item": "grass", "layoutRevision": 0, **space(before["decorations"]), **bad}
    with pytest.raises(GameError):
        act(store, "a", **a)
    assert store.state("a")["state"] == before


def test_overlap_is_rejected_and_rotating_existing_object_does_not_consume_bag(game):
    store, _ = game
    current = layout(store)
    point = space(current)
    first = act(store, "a", type="place_decoration", item="grass", layoutRevision=0, **point)
    placed = first["state"]["decorations"]["placed"][-1]
    with pytest.raises(GameError, match="此处不能放置"):
        act(store, "a", type="place_decoration", item="grass", layoutRevision=1, **point)
    after = act(store, "a", type="place_decoration", item="grass", instance=placed["id"], layoutRevision=1, **{**point, "rotation": 2})
    assert after["state"]["decorations"]["bag"] == first["state"]["decorations"]["bag"]
    assert len(after["state"]["decorations"]["placed"]) == 2


def test_layout_revision_serializes_two_last_item_placements(game):
    store, _ = game
    current = layout(store)
    point = space(current, "bonsai")
    def place(_):
        try:
            act(store, "a", type="place_decoration", item="bonsai", layoutRevision=0, **point)
            return True
        except GameError:
            return False
    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sum(executor.map(place, range(2))) == 1
    assert layout(store)["bag"]["bonsai"] == 0
    assert sum(p["item"] == "bonsai" for p in layout(store)["placed"]) == 1


def test_purchase_prices_and_reward_exclusivity_are_authoritative(game):
    store, _ = game
    state = store.state("a")["state"]
    with store.transaction() as db:
        state["ingots"] = 100
        store.save(db, "a", state, store.clock())
    bought = act(store, "a", type="buy_decoration", currency="ingots", item="grass", count=2, layoutRevision=0)["state"]
    assert bought["coins"] == 280 and bought["ingots"] == 40 and bought["decorations"]["bag"]["grass"] == 6
    with pytest.raises(GameError):
        act(store, "a", type="buy_decoration", currency="ingots", item="gourd_rock", layoutRevision=1)
    assert store.state("a")["state"] == bought


def test_gift_is_atomic_free_once_per_garden_per_china_day_and_replay_safe(game):
    store, clock = game
    clock[0] = int(datetime.fromisoformat("2026-11-24T15:59:59+00:00").timestamp() * 1000)
    target = store.state("b")["gardenId"]
    before_a = store.state("a")["state"]
    command = str(uuid.uuid4())
    action = {"type": "give_flower", "target": target}
    store.action("a", command, action)
    store.action("a", command, action)
    assert store.state("b")["state"]["peach"]["received"] == 1
    with pytest.raises(GameError, match="今天已经送过"):
        act(store, "a", **action)
    giver = store.state("a")["state"]
    assert giver["peach"] == before_a["peach"]
    assert giver["coins"] == before_a["coins"] and giver["energy"] == before_a["energy"]
    assert store.visit("a", target)["garden"]["flowers"]["giftedToday"]
    clock[0] += 1000
    act(store, "a", **action)
    assert store.state("b")["state"]["peach"]["received"] == 2
    act(store, "c", **action)
    assert store.state("b")["state"]["peach"]["received"] == 3


def test_different_gift_commands_racing_cannot_double_award(game):
    store, _ = game
    target = store.state("b")["gardenId"]
    def gift(_):
        try:
            act(store, "a", type="give_flower", target=target)
            return True
        except GameError:
            return False
    with ThreadPoolExecutor(max_workers=3) as executor:
        assert sum(executor.map(gift, range(3))) == 1
    assert store.state("b")["state"]["peach"]["received"] == 1


def test_own_private_and_closed_gardens_reject_gifts_and_visit_records(game):
    store, _ = game
    own, other = store.state("a")["gardenId"], store.state("b")["gardenId"]
    with pytest.raises(GameError):
        act(store, "a", type="give_flower", target=own)
    with pytest.raises(GameError):
        store.record_visit("a", own)
    act(store, "b", type="public", enabled=False)
    with pytest.raises(GameError):
        act(store, "a", type="give_flower", target=other)
    with pytest.raises(GameError):
        store.record_visit("a", other)
    assert store.state("b")["state"]["peach"]["received"] == 0


def test_visitor_records_are_explicit_paginated_and_expose_no_inventory(game):
    store, _ = game
    target = store.state("b")["gardenId"]
    store.visit("a", target)
    assert store.peach_visitors("b")["total"] == 0
    for n in range(12):
        owner = "visitor-" + str(n)
        act(store, owner, type="public", enabled=True)
        store.record_visit(owner, target)
        store.record_visit(owner, target)
    first, last = store.peach_visitors("b", 1), store.peach_visitors("b", 999)
    assert first["total"] == 12 and first["pages"] == 2
    assert len(first["visitors"]) == 10 and len(last["visitors"]) == 2 and last["page"] == 2
    assert set(first["visitors"][0]) == {"id", "alias", "level", "at", "gifted", "public"}
    public = store.visit("a", target)["garden"]
    assert set(public["flowers"]) == {"received", "giftedToday"}
    assert isinstance(public["decorations"], list)
    assert "bag" not in public and "coins" not in public


def test_all_reward_tiers_accumulate_once_without_spending_flowers(game):
    store, _ = game
    with store.transaction() as db:
        _, state = store.load(db, "a", store.clock())
        state["peach"]["received"] = 30
        store.save(db, "a", state, store.clock())
    before = store.state("a")["state"]
    assert [r["flowers"] for r in LIFE_RULES["rewards"]] == [3, 5, 10, 15, 20, 30]
    assert [r["coins"] for r in LIFE_RULES["rewards"]] == sorted({r["coins"] for r in LIFE_RULES["rewards"]})
    for reward in reversed(LIFE_RULES["rewards"]):
        action = {"type": "claim_flowers", "threshold": reward["flowers"]}
        command = str(uuid.uuid4())
        first = store.action("a", command, action)
        assert store.action("a", command, action)["state"] == first["state"]
        with pytest.raises(GameError, match="已经领取"):
            act(store, "a", **action)
    after = store.state("a")["state"]
    assert after["coins"] == before["coins"] + sum(r["coins"] for r in LIFE_RULES["rewards"])
    assert after["peach"]["received"] == 30 and len(after["peach"]["claimed"]) == 6
    for reward in LIFE_RULES["rewards"]:
        for item, n in reward["decorations"].items():
            assert after["decorations"]["bag"][item] == before["decorations"]["bag"].get(item, 0) + n
    act(store, "a", type="recall_decorations", layoutRevision=layout(store)["revision"])
    assert store.state("a")["state"]["peach"] == after["peach"]


@pytest.mark.parametrize("threshold", [3, 5, 10, 15, 20, 30, 31, 2])
def test_insufficient_or_unknown_rewards_never_credit_any_resources(game, threshold):
    store, _ = game
    before = store.state("a")["state"]
    with pytest.raises(GameError):
        act(store, "a", type="claim_flowers", threshold=threshold)
    assert store.state("a")["state"] == before


def test_life_api_uses_existing_auth_and_rejects_forged_rewards_and_coordinates(tmp_path):
    app = FastAPI()
    def auth(authorization: str | None = Header(default=None)):
        if authorization != "Bearer synthetic-a":
            raise HTTPException(401)
        return {"id": "a"}
    store = GameStore(tmp_path / "game.sqlite3")
    install(app, auth, SimpleNamespace(project_root=tmp_path), store=store)
    client, headers, base = TestClient(app), {"Authorization": "Bearer synthetic-a"}, "/api/v1/herb-garden"
    assert client.get(base + "/peach-visitors").status_code == 401
    assert client.get(base + "/life-rules").json() == LIFE_RULES
    for owner in ("a", "b"):
        act(store, owner, type="public", enabled=True)
    target = store.state("b")["gardenId"]
    visit_url = base + "/neighbors/" + target + "/visits"
    assert client.get(visit_url, headers=headers).status_code == 405
    assert client.post(visit_url).status_code == 401
    assert client.post(visit_url, headers=headers).json() == {"recorded": True}
    assert client.post(visit_url, headers=headers).status_code == 200
    assert store.peach_visitors("b")["total"] == 1
    for action in [
        {"type": "claim_flowers", "threshold": 3, "coins": 900},
        {"type": "give_flower", "target": "synthetic", "received": 30},
        {"type": "place_decoration", "item": "grass", "x": 1.5, "y": 3, "rotation": 0, "layoutRevision": 0},
        {"type": "place_decoration", "item": "grass", "x": True, "y": 3, "rotation": 0, "layoutRevision": 0},
    ]:
        assert client.post(base + "/actions", headers=headers, json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": action}).status_code == 422
    assert client.get(base + "/peach-visitors?page=0", headers=headers).status_code == 422


def test_ingot_exchange_uuid_replay_and_ingot_only_decoration_price(game):
    store, _ = game
    command = str(uuid.uuid4())
    action = {"type": "exchange_ingots", "currency": "ingots", "count": 2}
    first = store.action("a", command, action)
    assert store.action("a", command, action)["state"] == first["state"]
    assert first["state"]["coins"] == 240 and first["state"]["ingots"] == 2
    before = store.state("a")["state"]
    for purchase in ({"type": "buy_decoration", "item": "grass", "layoutRevision": 0},
                     {"type": "buy_decoration", "currency": "ingots", "item": "grass", "layoutRevision": 0}):
        with pytest.raises(GameError):
            act(store, "a", **purchase)
        assert store.state("a")["state"] == before


def test_ingot_exchange_last_affordable_unit_has_one_winner(game):
    store, _ = game
    state = store.state("a")["state"]
    state["coins"] = 20
    with store.transaction() as db:
        store.save(db, "a", state, store.clock())
    def exchange(_):
        try:
            act(store, "a", type="exchange_ingots", currency="ingots")
            return True
        except GameError:
            return False
    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sum(executor.map(exchange, range(2))) == 1
    after = store.state("a")["state"]
    assert after["coins"] == 0 and after["ingots"] == 1


def test_clinic_adds_advertised_ingots_once_without_changing_coin_quote(game):
    from server.order_board import current_offers
    from server.garden_life import order_ingot_reward
    store, _ = game
    before = store.state("a")["state"]
    before["items"] = {"bohe": 33}
    with store.transaction() as db:
        store.save(db, "a", before, store.clock())
    offer = current_offers(before, store.patients, store.items)[0]
    command = str(uuid.uuid4())
    action = {"type": "fulfill_order", "offerId": offer["id"]}
    done = store.action("a", command, action)
    assert store.action("a", command, action)["state"] == done["state"]
    assert done["state"]["coins"] == before["coins"] + offer["base"] + offer["bonus"]
    assert done["state"]["ingots"] == order_ingot_reward(offer) == 1
    with pytest.raises(GameError):
        act(store, "a", **action)


def test_precise_terrain_reserves_scenery_and_matches_client_for_every_cell():
    import subprocess
    root = Path(__file__).resolve().parents[3]
    script = """import {freeLifeCell,LIFE_RULES} from './mobile/pages/herb-garden/garden-life.js';const a=[];for(let x=LIFE_RULES.grid.min;x<LIFE_RULES.grid.size;x++)for(let y=LIFE_RULES.grid.min;y<LIFE_RULES.grid.size;y++)if(freeLifeCell(x,y))a.push([x,y]);console.log(JSON.stringify(a))"""
    js = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script], cwd=root))
    py = [[x, y] for x in range(LIFE_RULES["grid"]["min"], LIFE_RULES["grid"]["size"]) for y in range(LIFE_RULES["grid"]["min"], LIFE_RULES["grid"]["size"]) if free_cell(x, y)]
    assert py == js and len(py) > 100
    assert free_cell(-1, 10) and free_cell(16, 13)
    assert not free_cell(16, 0) and not free_cell(24, 21) and not free_cell(23, 27)


def test_marked_east_field_and_bridge_leaves_reject_but_lower_left_lawn_saves(game):
    store, _ = game
    before = store.state("a")["state"]
    for x, y in [(12, 8), (13, 8), (32, 31)]:
        with pytest.raises(GameError, match="此处不能放置"):
            act(store, "a", type="place_decoration", item="grass", x=x, y=y, rotation=0, layoutRevision=0)
        assert store.state("a")["state"] == before
    saved = act(store, "a", type="place_decoration", item="grass", x=28, y=30, rotation=0, layoutRevision=0)["state"]
    assert saved["decorations"]["bag"]["grass"] == before["decorations"]["bag"]["grass"] - 1
    assert saved["decorations"]["placed"][-1]["x"] == 28
    for key in ("coins", "ingots", "plots", "jobs", "peach"):
        assert saved[key] == before[key]


def test_ingot_api_accepts_affordable_large_exchange_and_rejects_forged_wallet(tmp_path):
    app = FastAPI()
    def auth():
        return {"id": "a"}
    store = GameStore(tmp_path / "game.sqlite3")
    state = store.state("a")["state"]
    state["coins"] = 700
    with store.transaction() as db:
        store.save(db, "a", state, store.clock())
    install(app, auth, SimpleNamespace(project_root=tmp_path), store=store)
    client, base = TestClient(app), "/api/v1/herb-garden/actions"
    response = client.post(base, json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "exchange_ingots", "currency": "ingots", "count": 35}})
    assert response.status_code == 200
    assert response.json()["state"]["coins"] == 0 and response.json()["state"]["ingots"] == 35
    for action in [{"type": "exchange_ingots", "currency": "ingots", "count": True},
                   {"type": "exchange_ingots", "currency": "coins"},
                   {"type": "exchange_ingots", "currency": "ingots", "ingots": 900}]:
        assert client.post(base, json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": action}).status_code == 422


def test_reverse_exchange_is_replay_safe_and_round_trip_has_no_profit(game):
    store, _ = game
    before = store.state("a")["state"]
    before.update(coins=127, ingots=3)
    with store.transaction() as db:
        store.save(db, "a", before, store.clock())
    command = str(uuid.uuid4())
    action = {"type": "exchange_coins", "currency": "coins", "count": 2}
    result = store.action("a", command, action)
    assert result["state"]["coins"] == 167 and result["state"]["ingots"] == 1
    assert store.action("a", command, action)["state"] == result["state"]
    with pytest.raises(GameError):
        store.action("a", command, {"type": "exchange_ingots", "currency": "ingots", "count": 2})
    restored = act(store, "a", type="exchange_ingots", currency="ingots", count=2)["state"]
    assert restored["coins"] == 127 and restored["ingots"] == 3
    for key in ["decorations", "peach", "plots", "items", "xp"]:
        assert restored[key] == before[key]


def test_reverse_exchange_last_ingot_has_one_winner(game):
    store, _ = game
    before = store.state("a")["state"]
    before.update(coins=127, ingots=1)
    with store.transaction() as db:
        store.save(db, "a", before, store.clock())
    def convert(_):
        try:
            act(store, "a", type="exchange_coins", currency="coins")
            return True
        except GameError:
            return False
    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sum(executor.map(convert, range(2))) == 1
    done = store.state("a")["state"]
    assert done["ingots"] == 0 and done["coins"] == 147


@pytest.mark.parametrize("count", [0, -1, True, 1.5, 4])
def test_reverse_exchange_invalid_or_unowned_amount_never_changes_wallet(game, count):
    store, _ = game
    before = store.state("a")["state"]
    before["ingots"] = 3
    with store.transaction() as db:
        store.save(db, "a", before, store.clock())
    with pytest.raises(GameError):
        act(store, "a", type="exchange_coins", currency="coins", count=count)
    assert store.state("a")["state"] == before


def test_reverse_exchange_receiving_capacity_is_checked_before_debit(game):
    store, _ = game
    before = store.state("a")["state"]
    before.update(coins=9007199254740981, ingots=1)
    with store.transaction() as db:
        store.save(db, "a", before, store.clock())
    with pytest.raises(GameError, match="上限"):
        act(store, "a", type="exchange_coins", currency="coins")
    assert store.state("a")["state"] == before


def test_reverse_exchange_api_accepts_large_count_and_rejects_wrong_direction(tmp_path):
    app = FastAPI()
    store = GameStore(tmp_path / "game.sqlite3")
    before = store.state("a")["state"]
    before.update(coins=127, ingots=40)
    with store.transaction() as db:
        store.save(db, "a", before, store.clock())
    install(app, lambda: {"id": "a"}, SimpleNamespace(project_root=tmp_path), store=store)
    client, base = TestClient(app), "/api/v1/herb-garden/actions"
    response = client.post(base, json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": {"type": "exchange_coins", "currency": "coins", "count": 35}})
    assert response.status_code == 200
    assert response.json()["state"]["coins"] == 827 and response.json()["state"]["ingots"] == 5
    for action in [{"type": "exchange_coins", "currency": "ingots"}, {"type": "exchange_coins", "currency": "coins", "coins": 900}]:
        assert client.post(base, json={"id": str(uuid.uuid4()), "processingRevision": 2, "economyRevision": 2, "action": action}).status_code == 422
