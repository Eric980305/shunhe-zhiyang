import concurrent.futures
import sys
import uuid
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
from server.store import GameError, GameStore


def test_stop_refunds_only_unfinished_and_uuid_replays_once(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path / "garden.sqlite3", clock=lambda: clock[0])
    with store.transaction() as db:
        _, state = store.load(db, "a", clock[0])
        state["items"]["raw_bohe"] = 10
        store.save(db, "a", state, clock[0])
    produced = store.action("a", str(uuid.uuid4()), {"type": "produce", "item": "bohe", "count": 10})
    job = produced["state"]["jobs"][0]["id"]
    clock[0] += 27000
    command = str(uuid.uuid4())
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: store.action("a", command, {"type": "cancel_job", "job": job}), range(4)))
    assert sum(not result.get("replayed", False) for result in results) == 1
    state = store.state("a")["state"]
    assert state["items"]["raw_bohe"] == 8 and state["coins"] == 276
    assert state["jobs"][0]["count"] == 2 and state["xp"] == 0
    state = store.action("a", str(uuid.uuid4()), {"type": "collect", "job": job})["state"]
    assert state["items"]["bohe"] == 2 and state["xp"] == 6 and not state["jobs"]
    before = store.state("a")["state"]
    with pytest.raises(GameError):
        store.action("b", str(uuid.uuid4()), {"type": "cancel_job", "job": job})
    assert store.state("a")["state"] == before


def test_completed_task_cannot_be_cancelled_or_refunded(tmp_path):
    clock = [1800000000000]
    store = GameStore(tmp_path / "garden.sqlite3", clock=lambda: clock[0])
    with store.transaction() as db:
        _, state = store.load(db, "a", clock[0]); state["items"]["raw_bohe"] = 2
        store.save(db, "a", state, clock[0])
    result = store.action("a", str(uuid.uuid4()), {"type": "produce", "item": "bohe"})
    clock[0] += 13000
    before = store.state("a")["state"]
    with pytest.raises(GameError, match="已完成"):
        store.action("a", str(uuid.uuid4()), {"type": "cancel_job", "job": result["state"]["jobs"][0]["id"]})
    assert store.state("a")["state"] == before
