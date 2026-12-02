"""Selected physical areas stay stable across collect, stop, upgrade and races."""
import concurrent.futures
import copy
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.api import Action
from server.store import GameError, GameStore


@pytest.fixture
def game(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path / "slots.sqlite3", clock=lambda: clock[0])
    with store.transaction() as db:
        _, state = store.load(db, "a", clock[0])
        state.update(coins=10000, level=12, items={"raw_bohe": 1000, "raw_juhua": 1000})
        store.save(db, "a", state, clock[0])
    return store, clock


def command(store, kind, identifier=None, **fields):
    return store.action("a", identifier or str(uuid.uuid4()), {"type": kind, **fields})["state"]


def two_material_areas(store):
    with store.transaction() as db:
        _, state = store.load(db, "a", store.clock())
        state["pharmacy"]["level"] = 2
        store.save(db, "a", state, store.clock())


def test_selected_second_area_stays_there_when_first_area_is_claimed(game):
    store, clock = game
    two_material_areas(store)
    state = command(store, "start_area", area=1, item="bohe", count=10)
    second = copy.deepcopy(state["jobs"][0])
    assert state["pharmacy"]["positions"] == {second["id"]: 1}
    state = command(store, "start_area", area=0, item="bohe", count=1)
    first = state["jobs"][1]
    clock[0] += 13000
    state = command(store, "collect", job=first["id"])
    assert state["jobs"] == [second]
    assert state["pharmacy"]["positions"] == {second["id"]: 1}
    clock[0] += 13000
    state = command(store, "collect", job=second["id"])
    assert state["jobs"][0]["collected"] == 2
    state = command(store, "cancel_job", job=second["id"])
    assert state["jobs"] == [] and state["pharmacy"]["positions"] == {}
    state = command(store, "start_area", area=1, item="juhua", count=2)
    assert state["pharmacy"]["positions"] == {state["jobs"][0]["id"]: 1}
    # A normal read and a new store instance retain the chosen physical position.
    reloaded = GameStore(store.path, clock=store.clock)
    assert reloaded.state("a")["state"]["pharmacy"]["positions"] == state["pharmacy"]["positions"]


def test_invalid_locked_and_occupied_selected_areas_never_spend(game):
    store, _ = game
    two_material_areas(store)
    state = command(store, "start_area", area=1, item="bohe", count=2)
    before = copy.deepcopy(state)
    for area in (-1, 3, 12, 1.5, "0", True):
        with pytest.raises(GameError, match="尚未开放"):
            command(store, "start_area", area=area, item="bohe")
    with pytest.raises(GameError, match="占用"):
        command(store, "start_area", area=1, item="bohe")
    assert store.state("a")["state"] == before
    for area in (-1, 12, 1.5, "0", True):
        with pytest.raises(ValueError):
            Action(type="start_area", area=area, item="bohe")
    # Existing unselected commands remain compatible and use the free first area.
    state = command(store, "start_area", item="bohe")
    assert sorted(state["pharmacy"]["positions"].values()) == [0, 1]


def test_racing_for_one_selected_area_has_one_winner_even_if_another_area_is_empty(game):
    store, _ = game
    before = store.state("a")["state"]

    def attempt(_):
        try:
            command(store, "start_area", area=1, item="bohe")
            return True
        except GameError:
            return False

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        assert sum(pool.map(attempt, range(6))) == 1
    after = store.state("a")["state"]
    assert len(after["jobs"]) == 1 and list(after["pharmacy"]["positions"].values()) == [1]
    assert after["coins"] == before["coins"] - 2
    assert after["items"]["raw_bohe"] == before["items"]["raw_bohe"] - 1


def test_replay_cannot_move_a_batch_or_spend_again_in_another_area(game):
    store, _ = game
    identifier = str(uuid.uuid4())
    first = command(store, "start_area", identifier, area=1, item="bohe", count=120)
    assert command(store, "start_area", identifier, area=1, item="bohe", count=120) == first
    with pytest.raises(GameError, match="编号"):
        command(store, "start_area", identifier, area=0, item="bohe", count=120)
    assert store.state("a")["state"] == first


def test_upgrade_preserves_positions_and_exposes_new_empty_area(game):
    store, _ = game
    state = command(store, "start_area", area=1, item="bohe", count=120)
    jobs, positions = copy.deepcopy(state["jobs"]), copy.deepcopy(state["pharmacy"]["positions"])
    command(store, "buy_material", item="timber", count=6)
    command(store, "buy_material", item="stone", count=4)
    state = command(store, "upgrade_pharmacy")
    assert state["jobs"] == jobs and state["pharmacy"]["positions"] == positions
    assert state["pharmacy"]["level"] == 2
    state = command(store, "start_area", area=2, item="juhua", count=1)
    assert state["pharmacy"]["positions"][state["jobs"][1]["id"]] == 2
    assert store.shop_rules["pharmacy"]["mode"] == "typed-areas"
    assert store.shop_rules["pharmacy"]["placement"] == "selected-slot"
