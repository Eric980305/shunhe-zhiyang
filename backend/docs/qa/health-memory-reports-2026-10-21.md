# Colloquial Health Capture Repair Acceptance

Date: 2026-10-21.

The owner requires automatic chat updates alongside manual additions. A tight
reproducer and 11 initially failing cases find that both extraction instructions
and validation require a first-person pronoun, discarding ordinary Chinese
reports with omitted subjects. Model-proposed whole self-report clauses now pass
context/provenance checks without this requirement. A bounded exact-clause fallback
also fills recognizable symptom/routine omissions without another model call.
Keep qualifiers, negation, non-diagnostic self-report status, four updates,
account/consent/revision guards and successful-answer-only writes. General medical
questions, hypothetical/third-party cases and identifying details remain excluded.

All 313 backend checks pass, with one opt-in legacy live test skipped. Ruff and
changed-file formatting pass. The client passes 84 checks including 15 fresh
WeChat renderer checks, plus three real disposable API/browser flows and six
bilingual viewport flows. Real API tests cover automatic capture -> owner profile
read -> manual addition -> subsequent automatic capture -> next-chat recall.
Browser runners use synthetic accounts/SQLite, local vectors and a fake provider;
analytics is intercepted. There are no additional paid model requests, production
content or private configuration reads. Prior live evaluation's 12-request limit
remains exhausted; no new live-model coverage is claimed.

The API-only corrective activation stays within the owner's existing approval
for this feature. Idle preflight and source hashes pass; graceful restart recovery
takes 2.29 seconds. Local/public health pass and the tunnel is unchanged. Counts
remain 18 accounts, eight sessions, five WeChat bindings, 14 conversations,
29 turns and one memory row; schema version remains one. No schema migration,
historical-record backfill, identity/content/credential read or other service change.
Old omissions require a new self-report or manual addition.

Android 1.2.2/build 113 and Web/WeChat outputs are verified. No Mini Program
publication or iOS binary. Phone acceptance is pending. Both project memory files
are updated. Full artifact digest, screenshots and limits are documented in
`/Users/eric/Documents/Codex/App-andriod-ios-mini_program-v0.0.1/docs/qa/health-memory-reports-2026-10-21.md`.
Temporary runners/reports: `/tmp/wellness-memory-report-fix`.
