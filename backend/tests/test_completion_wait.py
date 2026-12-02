"""Checked answer delivery must not wait for the next client polling interval."""

import asyncio
import threading

import httpx
import pytest
from fastapi.testclient import TestClient
from test_answer_pool import wait_for
from test_answer_queue import account, application, submit
from test_cross_platform import complete

from wellness_backend.answer_pool import AnswerPool


def test_waited_status_delivers_the_completed_answer_without_another_poll(tmp_path):
    app, provider = application(tmp_path)
    with TestClient(app) as client:
        identity = account(app, 0)
        assert submit(client, identity).status_code == 202

        async def scenario():
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as reader:
                reading = asyncio.create_task(
                    reader.get(
                        f"/api/v1/conversations/{identity[1]}",
                        headers=identity[0],
                        params={"waitMs": 1000},
                    )
                )
                try:
                    await asyncio.sleep(0.05)
                    assert not reading.done(), (
                        "Status returned before the answer was ready; the client "
                        "must now wait for another polling interval."
                    )
                    provider.gate.set()
                    response = await asyncio.wait_for(reading, 0.5)
                    assert response.status_code == 200
                    saved = response.json()["conversation"]
                    assert saved["pending"] is None
                    assert saved["messages"][-1]["role"] == "assistant"
                    assert (
                        "Synthetic educational answer"
                        in saved["messages"][-1]["content"]
                    )
                    assert len(provider.calls) == 1
                finally:
                    provider.gate.set()
                    await asyncio.gather(reading, return_exceptions=True)

        try:
            asyncio.run(scenario())
        finally:
            provider.gate.set()


def test_wait_timeout_keeps_the_original_answer_running_and_legacy_reads_immediate(
    tmp_path,
):
    app, provider = application(tmp_path)
    with TestClient(app) as client:
        identity, other = account(app, 0), account(app, 1)
        assert submit(client, identity).status_code == 202
        path = f"/api/v1/conversations/{identity[1]}"
        try:
            assert (
                client.get(
                    path, headers=other[0], params={"waitMs": 10_000}
                ).status_code
                == 404
            )
            assert app.state.answer_pool.observers == {}
            for invalid in [-1, 10_001, "invalid"]:
                assert (
                    client.get(
                        path, headers=identity[0], params={"waitMs": invalid}
                    ).status_code
                    == 422
                )
            waited = client.get(
                path, headers=identity[0], params={"waitMs": 20}
            ).json()["conversation"]
            assert waited["pending"]["pollAfterMs"] == 1000
            assert app.state.answer_pool.observers == {}
            ordinary = client.get(path, headers=identity[0]).json()["conversation"]
            assert ordinary["pending"]["pollAfterMs"] in (1500, 5000)
            assert ordinary["pending"]["turnId"] == waited["pending"]["turnId"]
            assert not app.state.answer_pool.jobs[
                waited["pending"]["turnId"]
            ].cancelled()
        finally:
            provider.gate.set()
        completed = complete(client, *identity)
        assert not completed["messages"][-1].get("failed")
        assert len(provider.calls) == 1


def test_logout_during_completion_wait_cannot_return_the_answer(tmp_path):
    app, provider = application(tmp_path)
    with TestClient(app) as client:
        identity = account(app, 0)
        assert submit(client, identity).status_code == 202

        async def scenario():
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as reader:
                reading = asyncio.create_task(
                    reader.get(
                        f"/api/v1/conversations/{identity[1]}",
                        headers=identity[0],
                        params={"waitMs": 1000},
                    )
                )
                try:
                    await asyncio.sleep(0.05)
                    assert not reading.done()
                    logged_out = await reader.post(
                        "/api/v1/auth/logout", headers=identity[0]
                    )
                    assert logged_out.status_code == 204
                    provider.gate.set()
                    response = await asyncio.wait_for(reading, 0.5)
                    assert response.status_code == 401
                    assert "Synthetic educational answer" not in response.text
                finally:
                    provider.gate.set()
                    await asyncio.gather(reading, return_exceptions=True)

        try:
            asyncio.run(scenario())
        finally:
            provider.gate.set()


@pytest.mark.parametrize("boundary", ["delete", "withdraw"])
def test_removed_history_cannot_be_returned_after_completion_wait(tmp_path, boundary):
    app, provider = application(tmp_path)
    with TestClient(app) as client:
        identity = account(app, 0)
        assert submit(client, identity).status_code == 202

        async def scenario():
            completed, resume = asyncio.Event(), asyncio.Event()
            observe = app.state.answer_pool.wait_for_completion

            async def pause_after_completion(turn_id, timeout):
                waited = await observe(turn_id, timeout)
                completed.set()
                await resume.wait()
                return waited

            app.state.answer_pool.wait_for_completion = pause_after_completion
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as reader:
                path = f"/api/v1/conversations/{identity[1]}"
                reading = asyncio.create_task(
                    reader.get(path, headers=identity[0], params={"waitMs": 1000})
                )
                try:
                    await asyncio.sleep(0.05)
                    assert not reading.done()
                    provider.gate.set()
                    await asyncio.wait_for(completed.wait(), 1)
                    if boundary == "delete":
                        removed = await reader.delete(path, headers=identity[0])
                        assert removed.status_code == 204
                    else:
                        removed = await reader.patch(
                            "/api/v1/auth/privacy",
                            headers=identity[0],
                            json={"saveConsultations": False},
                        )
                        assert removed.status_code == 200
                    resume.set()
                    response = await asyncio.wait_for(reading, 0.5)
                    assert response.status_code == 404
                    assert "Synthetic educational answer" not in response.text
                finally:
                    provider.gate.set()
                    resume.set()
                    await asyncio.gather(reading, return_exceptions=True)

        try:
            asyncio.run(scenario())
        finally:
            provider.gate.set()


def test_observers_are_bounded_and_disconnect_does_not_cancel_paid_work():
    pool = AnswerPool(1, 1, 30)
    gate, entered = threading.Event(), threading.Event()
    failures = []

    def work():
        entered.set()
        assert gate.wait(5)

    pool.reserve("owner")
    pool.submit("owner", "turn", work, failures.append)
    assert entered.wait(1)

    async def scenario():
        observers = [
            asyncio.create_task(pool.wait_for_completion("turn", 1)) for _ in range(4)
        ]
        try:
            await asyncio.sleep(0)
            assert len(pool.observers["turn"]) == 4
            assert await pool.wait_for_completion("turn", 1) is False
            observers[0].cancel()
            with pytest.raises(asyncio.CancelledError):
                await observers[0]
            assert len(pool.observers["turn"]) == 3
            assert not pool.jobs["turn"].cancelled()
            observers[0] = asyncio.create_task(pool.wait_for_completion("turn", 1))
            await asyncio.sleep(0)
            pool.cancel("turn")
            assert all(await asyncio.gather(*observers))
            assert pool.observers == {}
            assert not pool.jobs["turn"].done()
            assert pool.users == {"owner": 1}
        finally:
            gate.set()
            await asyncio.gather(*observers, return_exceptions=True)

    try:
        asyncio.run(scenario())
        wait_for(lambda: not pool.users)
        assert failures == []
        assert asyncio.run(pool.wait_for_completion("finished", 1)) is False
    finally:
        gate.set()
        pool.close()


def test_many_waiters_do_not_exhaust_api_threads(tmp_path):
    app, provider = application(tmp_path)
    with TestClient(app) as client:
        identities = [account(app, index) for index in range(16)]
        for identity in identities:
            assert submit(client, identity).status_code == 202

        async def scenario():
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as reader:
                reading = [
                    asyncio.create_task(
                        reader.get(
                            f"/api/v1/conversations/{identity[1]}",
                            headers=identity[0],
                            params={"waitMs": 5000},
                        )
                    )
                    for identity in identities
                    for _ in range(4)
                ]
                try:
                    async with asyncio.timeout(3):
                        while (
                            sum(map(len, app.state.answer_pool.observers.values())) < 64
                        ):
                            await asyncio.sleep(0.005)
                    health = await asyncio.wait_for(reader.get("/api/v1/health"), 0.5)
                    assert health.status_code == 200
                    provider.gate.set()
                    responses = await asyncio.wait_for(asyncio.gather(*reading), 2)
                    assert all(
                        response.status_code == 200
                        and response.json()["conversation"]["pending"] is None
                        for response in responses
                    )
                    assert app.state.answer_pool.observers == {}
                    assert len(provider.calls) == len(identities)
                finally:
                    provider.gate.set()
                    await asyncio.gather(*reading, return_exceptions=True)

        try:
            asyncio.run(scenario())
        finally:
            provider.gate.set()
