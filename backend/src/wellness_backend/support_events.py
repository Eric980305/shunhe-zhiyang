"""Single-worker notifications backed by durable SQLite message cursors."""

import asyncio

from starlette.concurrency import run_in_threadpool


class SupportEvents:
    def __init__(self):
        self.condition = asyncio.Condition()
        self.revision = 0
        self.waiters = 0

    async def publish(self):
        async with self.condition:
            self.revision += 1
            self.condition.notify_all()

    async def changes(self, read, after, wait, request):
        deadline = asyncio.get_running_loop().time() + wait
        while True:
            revision = self.revision
            cursor = await run_in_threadpool(read)
            changed = after is None or cursor != after
            remaining = deadline - asyncio.get_running_loop().time()
            if changed or remaining <= 0:
                return {"cursor": cursor, "changed": changed}
            if await request.is_disconnected():
                return {"cursor": cursor, "changed": False}
            async with self.condition:
                # A send may commit between the database read and this lock.
                if self.revision != revision:
                    continue
                self.waiters += 1
                try:
                    await asyncio.wait_for(
                        self.condition.wait(), timeout=min(remaining, 1.0)
                    )
                except TimeoutError:
                    pass
                finally:
                    self.waiters -= 1
