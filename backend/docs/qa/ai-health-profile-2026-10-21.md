# AI-Authored Health Profiles and TCM Replies

Date: 2026-10-21. Client 1.3.0 / Android build 114. Backend policy 1.3.0.

## Accepted Behavior

Each account has one private AI-authored profile. Both a completed consultation
and a submitted addition/correction/removal instruction use the same processor.
The page displays the processed profile read-only, a separate instruction input,
and `暂无[昵称]用户画像` when empty. Pending work is visible; failure preserves
the prior profile and draft. Profiles/drafts are not cached in persistent client
storage. Clearing a profile retains original conversations.

Normal answers are independent of profile JSON. The red HTTP reproducer confirms
the previous combined envelope could discard a readable answer after incomplete
metadata. A separate bounded worker now summarizes user-reported facts from the
question/answer context. Assistant advice cannot become a diagnosis or medication
history. There is at most one additional profile call per successful non-emergency
answer or accepted instruction, with no automatic paid retry or raw-write fallback.

TCM prompts compare several relevant approaches/formula examples and distinguishing
traditional indications/limitations, then ask focused missing health details.
Educational comparisons do not become individual prescriptions or dosing advice.
The existing acute-risk bypass and internal evidence checks remain active.

## Verification

- Backend: 326 offline tests pass; one opt-in legacy live test is skipped. Ruff
  and formatting of all 11 changed Python files pass. The runner isolates settings
  before importing the module-level app, without private configuration or stores.
- Client: all 88 checks pass, including 15 freshly compiled WeChat renderer
  checks. Queued/running work disables the change input so a previous completion
  cannot erase a newly typed instruction. Old internal answer-format diagnostics
  are hidden in both locales while meaningful safety notices remain.
- Six real disposable API/SQLite and Chrome/Playwright flows cover zh-CN/en-US
  at 320/390/1280px: empty label -> chat summary -> add/remove -> failed profile
  retaining the answer/draft -> retry -> later chat -> reload -> clear. No console
  errors or horizontal overflow. Phone/desktop screenshots are visually inspected.
  The Browser plugin is unavailable; installed Chrome/Playwright is used instead.
- Ownership, consent, revision conflicts, atomic profile/status reads, bounded
  queues, clear/withdrawal during work and deletion before profile-job admission
  have HTTP/unit regressions. Temporary inputs clear at terminal states; restart
  marks interrupted jobs failed without a paid replay. No old-chat backfill.

## Authorized Real-Model Evaluation

The owner explicitly authorizes at most 12 additional real model requests using
private local configuration internally, synthetic cases only, followed by an idle
API-only restart after passing evaluation. Exactly 12 requests are consumed;
the ledger is not reset. No paid embeddings or real-user records are used.

Six scenarios pass: colloquial chat -> AI profile; targeted removal plus allergy
addition; context-aware formula comparison; English chat -> profile; English
correction preserving unrelated night shifts; and a new RAG chat using the latest
profile. An acute case bypasses the model, and another account has no profile.
The RAG corpus is explicitly synthetic, not a claimed classical quotation.

One request fails without a captured response; no precise upstream cause is
claimed. Two captured profile outputs reveal real validation/merge defects:

1. A complete English quote contains several direct statements and a generic
   follow-up question. Sentence-boundary validation must accept the statements
   while rejecting diagnostic questions, hypothetical cases and other people.
2. A correction quotes one complete clause of a compound old line. Accept the
   attributable whole clause and preserve unselected clauses verbatim, rather
   than rejecting valid evidence or dropping the user's night-shift history.
   Arbitrary fragments cannot discard negation, time or qualifiers. New summaries
   prefer one fact per line.

Both defects have failing regressions before the repair. Eight successful outputs
are replayed to reconstruct isolated account state without additional paid calls;
new planning/answer/profile requests then complete within the same 12-call budget.
Reviewed TCM outputs provide three formula examples with differing circumstances,
focused questions, no personal doses, and relevant profile/allergy context.
These synthetic functional/style checks do not establish clinical efficacy or
exhaustive provider reliability. Network/model failures remain possible.

Temporary runners, source fingerprints, request ledger, synthetic captures,
quality review, screenshots and logs: `/tmp/wellness-ai-profile-20261021`.

## Activation

After source-bound review and zero unfinished answers/profile jobs, only
`site.linkwise.wellness-backend` receives a graceful restart. Local/public health
confirms policy 1.3.0 in 2.17 seconds; the tunnel stays running. Aggregate counts
remain 18 users, eight sessions, five WeChat bindings, 14 conversations, 29 turns
and one profile row. The additive profile-job table and deletion-generation
column are verified; schema version remains one. No production content or
credential values are inspected by the activation checks. No other service changes.

## Artifacts and Remaining Acceptance

- APK: `artifacts/mobile/2026-10-21/ShunheZhiyang-android-1.3.0.apk`.
- SHA-256: `aaf1a27b50b3185cad2de33cca22778be62414daab1ee4dd647278c3303ee9e6`.
- WeChat ZIP: `artifacts/mobile/2026-10-21/YiheZhiyang-wechat-1.3.0.zip`.

APK checks cover the previous signer/package identity, 88 launcher labels,
arm64-v8a/armeabi-v7a/x86, 28 byte-matched exported files, minimal permissions,
locked compiler/runtime 5.24, and identical aliases/release copies/checksums.
The WeChat archive excludes private configuration and retains compression and
required-component lazy loading. Web output is refreshed locally. No Mini Program
upload/publication or iOS binary build is performed. The owner must upload the
new Mini Program package; physical-phone acceptance remains pending. Existing
missed reports require a new consultation or submitted instruction, not a history
rescan. Both project MEMORY.md files record the workflow and verified activation.
