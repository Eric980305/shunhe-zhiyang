# TCM Continuity and Health Memory Acceptance

Date: 2026-10-21. Reviewed policy: 1.2.1.

The owner chooses automatic profile updates from current-user chat self-reports,
and authorizes at most 12 isolated real-model requests followed by an idle API-only
graceful restart after evaluation passes. No real user content is used in evaluation.

All 276 offline backend checks and Ruff pass; changed Python files are formatted.
The separate opt-in live test remains skipped. The client passes 83 checks,
15 fresh WeChat render checks, 45 browser answer states and six bilingual profile
flows at narrow/mobile/desktop widths. Android 1.2.1/build 112 and local Web/WeChat
outputs are built and verified. No Mini Program publication or iOS binary build.

Exactly 12 real model requests cover six synthetic functional scenarios: initial
TCM meal routine with automatic night-shift/allergy capture; wellness follow-up;
daily application follow-up; explicit day-shift correction retaining the allergy;
new-chat recall; recurrent-symptom caution plus TCM education. Three use a local
indexed fixture and three use empty-evidence generation. Acute guidance calls no
model. No paid embeddings or automatic retries occur.

Two earlier HTTP attempts abort and consume three requests, included in the limit.
One is a confirmed provider timeout; the first failure detail was not retained.
The context-planning extended timeout is verified offline only, without exceeding
the request limit. Upstream latency is still a limitation. This evaluation does
not establish clinical outcomes or real-corpus answer quality.

Captured responses reveal punctuation lost during provenance checking and an
internal JSON envelope appended after prose. Regression tests plus replay of
captured outputs 10/11 verify both repairs without further paid requests. The
final real symptom response and all acceptance assertions pass. Profile fields
never enter public answers/history/translation metadata.

The approved API-only SIGTERM restart activates policy 1.2.1 in 2.26 seconds with
zero unfinished answers. Local/public health pass and the tunnel PID is unchanged.
Aggregate counts remain 18 users, eight sessions, five WeChat bindings, 13 chats
and 21 turns. Schema user_version remains one; health_memories/revision are
additive. No production identities, content or credential values are inspected.
No historical-user-record backfill occurs. Public schema exposes profile CRUD and
revision; unauthenticated profile reads return 401, without inference.

Detailed report and client artifact digest:
`/Users/eric/Documents/Codex/App-andriod-ios-mini_program-v0.0.1/docs/qa/health-memory-2026-10-21.md`.
Synthetic reports/runners: `/tmp/wellness-continuity-20261021`.
Physical-phone acceptance is pending. Both project memory files are updated.
