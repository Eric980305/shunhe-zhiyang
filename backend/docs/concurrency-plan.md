# Bounded consultation concurrency (2026-10-12)

## Goal

Accept 200 authenticated, consenting accounts submitting one saved consultation each. Preserve expert/RAG/authentication boundaries and one API worker. Do not change cloud/SSH, reference data or credentials, or make paid load-test calls.

## Design and tasks

- Add a dedicated standard-library ThreadPoolExecutor, eight threads by default, isolated from Starlette's pool for API/database operations.
- Bound all admitted unfinished jobs, including reservations and synchronous compatibility answers, at 256; retain two per account. Atomically reserve capacity, persist a queued turn, then submit it. Release capacity on every rejection/failure/completion.
- Keep the SQL `running` reservation state for uniqueness, retention and consent guards; use `progress.stage=queued` for waiting. Preserve the 202 `state=running` response and add owner-scoped queue position and poll hints. Never reveal other users/questions.
- Keep acceptance validation, persistence and scheduling in one shared-pool function so a disconnected request cannot leave an unscheduled persisted turn. Re-resolve expert/library access at execution.
- Display bilingual waiting position; poll queued jobs every five seconds and executing jobs every 1.5 seconds, with bounded jitter.
- Expire jobs after 30 minutes waiting without calling models. Shutdown stops admission, fails unstarted jobs, then waits for active work. Restart preserves interrupted-turn failure without automatic paid replay.
- Validate process/project controls: answer concurrency 1..32; total pending capacity concurrency..2048; queue timeout 1..86400 seconds. Provider-file sharing cannot override these application limits.

## Acceptance and verification

Test saturation/release, duplicate submissions, account isolation, expiration, shutdown, failure and restart. Submit 200 concurrent authenticated ASGI requests against a blocked synthetic provider: all return 202, at most eight execute, owner-scoped queue progress and unrelated API reads remain usable, then all 200 finish exactly once. Measure synthetic acceptance latency. Run offline backend tests, Ruff, compilation, client tests and available platform builds/rendered checks.

## Limits

Admission is not immediate generation. Waiting depends on model latency and quotas. Pool/index coordination remains process-local: keep `--workers 1`. Persisted queued work is visible but not automatically replayed after process loss. Real-provider/cloud/SSH capacity and physical-device behavior require separate verification.

## Delivered verification

Implementation and offline acceptance are complete: 93 backend tests and 23 client tests pass; all 200 authenticated synthetic requests are accepted and complete once, with eight executing and 192 waiting. Lint, compilation, rendered bilingual queue restoration and available platform source builds/resource synchronization pass. Full measurements, screenshots and remaining public/device verification boundaries are in [the verification report](concurrency-verification.md).
