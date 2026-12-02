# Answer and Profile Failure Regressions

Date: 2026-10-21. Backend-compatible repair; client/policy remain 1.3.0.

The reported 21:13 answer failure is confirmed at optional retrieval planning by
read-only state/error-category metadata. The 21:21 profile failure has only the
old generic ProviderError log, so its exact upstream cause is unproven. No real
user content, identity or credential values are inspected.

New red HTTP regressions reproduce synchronous/queued answers being aborted by
temporary planning failure and valid profile proposals rejected because of
harmless wrapping/evidence formatting. Temporary planning faults now fall back
to a bounded current-question/topic query without a paid retry. Permanent HTTP
or configuration errors, required answer failures and citation checks still fail.

Profile parsing accepts one strict JSON object with benign prose/fences, rejecting
ambiguous/incomplete/duplicate/wrong-schema outputs. Quotes normalize only layout
and terminal periods, never words/negation/time; punctuation alone is not evidence.
Whole old profile lines can be quoted together. Unrelated facts remain; successful
processing removes isolated legacy list markers while retaining measurements.
Invalid proposals preserve the prior revision/content/time with no partial write.

Safe logs identify stage, finite reason, exception class and HTTP status without
raw upstream bodies or health text. Normal `uv run pytest` collection isolates
module-level app initialization from private settings and production storage.
The live-provider opt-in remains separate.

Reproduce through `test_failure_regressions.py`, `test_profile_output_regressions.py`
and `test_provider_failures.py`. These exercise chat/instruction updates, both
answer routes, provider/format/provenance faults, retry by the user, account
isolation, temporary-input erasure and six captured synthetic model fixtures.
No additional real-model call, secret access, historical backfill or client/API
schema change is introduced. Previous 12-call approval remains exhausted.

All 64 new regressions and the complete 390-check backend suite pass, with one
live opt-in skipped. Ruff/changed formatting pass; client 88 required renderer/
transport checks and the local Web build pass. Six recorded synthetic profile
outputs replay without a new real-model call. These checks are not exhaustive
model/network or clinical validation.

The corrective API-only activation reuses prior owner authorization after idle
and source-bound checks. Local/public health recovers in 2.17 seconds; tunnel PID
is unchanged. Aggregate counts retain 18 users/eight sessions/five bindings/
15 chats/35 turns/one profile/five jobs; schema version stays one. No migration,
backfill or automatic replay of failed requests. A subsequent completed update
clears old failure status and normalizes list debris. No new client binary needed.

The paired frontend report has full acceptance detail; temporary evidence is under
`/tmp/wellness-failure-regressions-20261021`.
