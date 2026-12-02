# Bounded consultation verification — 2026-10-12

## Result

The offline 200-account acceptance criterion passes: 200 authenticated accounts submit one saved question each concurrently; eight pipelines execute while 192 wait. Every accepted question finishes once, with its answer visible only to its owner. This measures application admission against a synthetic provider, not real model throughput or public deployment capacity.

| Last full-suite burst measurement | Result |
| --- | --- |
| Concurrent consenting accounts / accepted 202 responses | 200 / 200 |
| Peak dedicated answer threads | 8 |
| Waiting tasks / distinct owner-visible positions | 192 / 1..192 |
| Submission acceptance p50 / p95 | 471 ms / 795 ms |
| Combined health and account reads while answers blocked | 3 ms |
| Provider invocations / unique questions / completed turns | 200 / 200 / 200 |

Accounts, consent, sessions and empty conversations are provisioned before the burst; production Bearer ownership checks apply to each request. The ASGI client sends requests concurrently in process, with temporary SQLite and in-memory Qdrant. The synthetic provider blocks until all jobs are admitted, then releases them. Registration/password hashing, real documents/embedding requests, real model generation latency, network sockets, TLS, cloud proxy and SSH are outside these timing measurements. Local runs vary with machine load; earlier p95 measurements were 633 and 849 ms.

## Automated checks

- `uv run pytest -q -s`: **93 passed, 1 skipped** (live paid AI is opt-in). Covers pool/account limits, queue capacity/release, duplicate-turn rejection, owner isolation, expired-job persistence without model execution, queued shutdown failure and active draining, interrupted-turn recovery without replay, HTTP disconnect after persistence, immediate existing safety notice on overflow, and the 200-account burst. Provider concurrency tests prove one initialization per shared client and eight overlapping requests without serializing network work.
- `uv run ruff check .`, Python compilation and `git diff --check`: pass.
- Client `node --test tests/*.test.mjs` under Node 24: **23 passed**. Includes queued restoration, bilingual positions, bounded polling, immediate existing safety notices, completion cleanup and invalid transport metadata.
- HBuilderX 5.24 Web compile-mode startup and rendered routes: pass. WeChat compile-only build: pass, preserving the existing AppID; authorized DevTools/device preview was not attempted. App resource export, Android/iOS synchronization and byte comparison: pass. Signed native packages/devices were not tested.
- Started the updated local backend using the existing client startup script. Loopback `127.0.0.1:18085/api/v1/health` returns the expected healthy Wellness service; `http://localhost:5173/` returns HTTP 200. No real consultation/model call was submitted for this smoke check.

## Rendered browser QA

Browser plugin not available; used the existing bundled Playwright runtime with an isolated headless Chrome context. All API responses were synthetic fixtures, so UI checks made no paid calls and created no real accounts or conversations.

- URL: `http://localhost:5173/#/`; final title: `Consultation`.
- Viewports: 390×844, 320×740 and 1280×900. Inspected Chinese phone/desktop and English narrow screenshots; queue text remains readable and the page has no horizontal overflow.
- Entered through the real sign-in UI, submitted one question, verified position 192 and absence of the old 1.5-second queued polling rate. Switched languages, reloaded waiting/active/completed states, checked an immediate synthetic safety notice, and verified exactly one task submission across reloads.
- No page/console errors or Vite error overlay. Final answer replaces the waiting indicator.
- Screenshots: [Chinese phone](qa/concurrency/queued-phone-zh.png), [Chinese narrow phone](qa/concurrency/queued-narrow-zh.png), [Chinese desktop](qa/concurrency/queued-desktop-zh.png), [English narrow phone](qa/concurrency/queued-narrow-en.png), [completed English phone](qa/concurrency/completed-narrow-en.png).

## Operational limits

Keep one API worker because admission/index coordination is process-local. Defaults are eight execution threads, 256 total unfinished reservations, two unfinished turns per account and 1800-second maximum wait checked at dispatch. Queue position is an approximate live snapshot, not an ETA. Polling is five seconds while waiting and 1.5 seconds while executing, plus positive jitter.

No automatic retry or restart replay of paid work. Graceful shutdown fails unstarted jobs and waits for active calls before closing clients. More execution threads require measured provider quotas and host capacity; 200 users can be admitted without creating 200 threads, but this does not promise 200 immediate answers. Public cloud/reverse-SSH availability and end-to-end load remain separate verification.
