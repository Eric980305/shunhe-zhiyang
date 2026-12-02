# Wellness API Contract v1

# Support availability and immediate message delivery (2026-11-20)

## Scope

Fix the false unavailable notice while the support page is still loading, and
replace the client's three-second message polling and admin's fifteen-second
user-list refresh with notifications over held HTTP requests. Target the existing
uni-app Android/iOS/WeChat/Web client and the FastAPI admin console on 18085.
Reuse account sessions, owner checks, SQLite message sequences and send UUIDs.

Availability has separate unknown/loading, ready and error states. Only a
successful response with enabled=false displays the unavailable notice. Loading
and failed reads do not assert that support is disabled.

Add authenticated GET support/changes and admin/support/changes endpoints.
Each returns a durable message cursor and changed flag. No cursor initializes
immediately; otherwise wait up to 25 seconds, waking immediately after a message
commit. A held request consumes an async waiter, not a sleeping worker thread.
Native uni.request uses the existing HTTPS request domain with a 30-second
transport deadline. No additional socket domain, port or native permission.

Clients fetch data after establishing a change cursor and immediately reconnect
after notifications. Advance that cursor only after fetching changes succeeds.
Hide/unload/logout/account changes cancel the held request and invalidate old
responses. Retry connection failures with bounded backoff; do not retry sends
automatically. Revalidate session/role before returning private notifications.
User management does not consume support messages or advance read markers.

## Acceptance

- Healthy loading never shows the unavailable notice; disabled and failed reads
  show the appropriate distinct states.
- A held admin/user request wakes on a committed message without waiting for
  a three/fifteen-second timer; subsequent requests recover missed changes.
- User events are owner scoped, admin events require the configured admin,
  expired/revoked/disabled sessions fail closed, and timeouts/cancellation clean
  up waiters. The existing single-worker API requirement remains explicit.
- Client race/retry/deduplication/read-cursor and admin module-isolation tests
  pass, together with backend HTTP tests, offline suite and changed-file Ruff.
- Build fresh Web/WeChat exports and an Android artifact when the installed
  toolchain is accessible. Compilation and synthetic timing do not constitute
  physical-device/public-network acceptance.

The independent backend is outside the writable roots. Stage exact-baseline
sources with a checked installer/rollback and preserve the existing pending
cookie-session correction. Report activation and client publication separately.



## Admin browser sessions 1.1.1 (2026-11-20)

The console remains part of the existing API process on 18085. Opening its
browser URL does not start a separate admin service. Existing launchd RunAtLoad
and KeepAlive manage the shared process.

- Existing `POST /auth/login` remains rate-limited and returns the established
  Bearer response. The console uses that token only during sign-in.
- `POST /admin/session`, with that Bearer and `X-Wellness-Console: 1`, verifies
  the configured active administrator, sets `wellness_admin_session`, and returns
  `{user,expiresIn:604800}` without a token. Cookie: HttpOnly, host-only,
  Path=/api/v1/admin, SameSite=Strict, Max-Age=604800, Secure except on HTTP loopback.
- `GET /admin/me` accepts that cookie and restores the administrator after page
  refresh/browser reopen. Stored sessions keep their existing seven-day absolute
  expiry and survive process restarts. No sliding renewal is added.
- Admin data routes also accept the cookie. Explicit Authorization headers always
  take precedence. Cookie requests must be same-origin when Origin is supplied;
  writes require `X-Wellness-Console: 1`. Cookies never authenticate non-admin APIs.
- `DELETE /admin/session` requires the console header/same-origin validation,
  revokes the cookie session and clears its exact cookie path; returns 204 even
  for missing/expired cookies. Network failures are shown and can be retried.
- The page keeps passwords/tokens out of browser storage, URLs and logs. A failed
  restore due to a network/server error preserves the cookie for another try.
  Invalid/expired/disabled/non-admin sessions never expose the workspace.
- UI version metadata becomes `{version:"1.1.1"}`. No database migration, client
  release, new public port or model/RAG changes.

## Admin console 1.1.0 (2026-11-19)

Keep all business API/account/message response shapes unchanged. The console
at `/api/v1/admin/console` now separates Support and User management. Switching
to Users stops chat polling/read markers; cross-module actions retain the
selected identity and conversation drafts. Theme/list preferences contain no
account tokens, and authentication stays in memory.

`GET /api/v1/admin/console/version.json` is public UI version metadata only:
`{version:"1.1.0"}`. All console assets are no-store and carry CSP/nosniff.
Canonical web source/launcher is `admin-console/` in wellness-backend. Existing
18085 routes, cloud forward, client URLs, medical model and RAG are unchanged.

Admin user lists prioritize unread support conversations, then most recent
support activity and account creation. Search and pagination remain available.

## User management and human support (2026-11-19)

All routes below are relative to `/api/v1`. Existing AI routes and owner-only
health history are unchanged. `WELLNESS_ADMIN_USER_ID` designates one existing
active account; the browser console and all admin data routes use the same
opaque Bearer sessions as the client. No role flag from a request is trusted.

- `GET /support/info` is public: `{enabled,phoneNumber,name}`. Phone/name are
  administrator-configured. Empty phone is not rendered. Reads never create a
  conversation. `GET /support/status` requires login: `{unreadCount}`.
- `GET /support/messages` requires login, derives user identity from session.
  Optional `before` or `after` sequence (mutually exclusive), limit1..50,
  default latest50, chronological order. Returns `{messages,hasOlder,hasNewer,
  latestSequence,userReadSequence,adminReadSequence}`. Each message has
  `{id,sequence,clientMessageId,sender,text,createdAt}`, sender `user|support`.
- `POST /support/messages` body `{clientMessageId:UUID,text}` ->201 `{message}`.
  Text1..2000, trimmed, no unsafe control characters; no recipient/sender fields.
  Same scoped UUID/text returns the original message without duplicate unread
  increments; UUID reused with different content/sender ->409. No automatic send
  retry. `POST /support/read` body `{sequence}` advances only this user's read
  marker, never ahead of a real message in this conversation. Marker0 is valid.
- `GET /admin/me` ->`{user}` for the configured admin only; normal users403.
  `GET /admin/users?query=&offset=0&limit=40` ->`{users,nextOffset}`. Search is
  literal/parameterized; metadata includes account state, public profile,
  masked bound phone, contact note/phone and unread support count.
- `GET /admin/users/{id}` ->`{user}` basic profile detail with authorized bound
  phone, editable contact details, gender/birth input and `profileVersion`.
  No passwords, tokens, WeChat openid, private health memory or AI transcripts.
  `GET /admin/users/{id}/avatar` returns the private PNG to the admin only.
- `PATCH /admin/users/{id}` body `{profileVersion,nickname?,contactPhone?,note?,
  gender?,birthDate?}` ->`{user}`; omitted fields unchanged, birthDate null clears
  the date. Uses existing calendar validation and honors birth-saving consent.
  Bound WeChat phone is read-only; manual contact phone does not claim verification.
  Stale profileVersion ->409 before writes; edits are transactional.
- `PUT /admin/users/{id}/status` body `{profileVersion,disabled:boolean}` ->`{user}`.
  Disabled users cannot password/WeChat sign in or use sessions; current tokens
  are revoked. The configured admin cannot disable itself. Existing histories
  are retained; disabling does not replay/cancel paid requests.
- `GET|POST /admin/users/{id}/support/messages` and
  `POST /admin/users/{id}/support/read` use the same message/read contract for
  the selected existing account. The operator can initiate a conversation.
- `GET|PUT /admin/settings` ->`{phoneNumber,name}`. PUT validates display name and
  optional public phone; updates are immediately visible to clients.
  `GET /admin/audit?offset=0` gives the latest100 metadata-only audit events,
  including actor/target/action/field names/time, never message/profile values.
- `GET /admin/console` and fixed console JS/CSS are public login resources under
  the existing API proxy prefix. Data authorization remains server-side. Use
  CSP, no-store for private data, text-only rendering and memory-only browser
  token state. Poll only visible pages, one request in flight per resource.

Support tables are independent of health memory/AI history, persisted for
follow-up. Schema migrations only add tables/columns; source rollback retains
new support messages. User creation dates unavailable for legacy rows remain
unknown rather than invented. No real user is messaged during software tests.

## Video learning through the existing entry point (2026-11-11)

These read-only routes are relative to the production origin, outside `/api/v1`:

- `GET|HEAD /learning-api/catalog`: preserve the video library catalog envelope.
- `GET|HEAD /learning-media/v-{20 lowercase hex digits}.mp4`: stream video bytes.
- `GET|HEAD /learning-posters/v-{20 lowercase hex digits}.jpg`: stream posters.
- `OPTIONS` on these valid routes advertises their read-only methods.

Clients use `https://health.linkwise.site`. Caddy and the existing SSH tunnel
continue to forward cloud loopback 18085 to Mac loopback 18085. The local FastAPI
entry forwards only the above paths to `http://127.0.0.1:18086`; `/api/v1/*`
continues through the existing business handlers. There is no new cloud port,
SSH tunnel, account state, provider call or video copy.

Forward byte `Range` and conditional range/cache headers, preserve upstream
200/206/404/416 statuses, byte-range headers, MIME type and content length.
Stream in bounded chunks and close the upstream on completion/disconnect.
Configured Web origins may use HEAD and range/cache condition headers, and may
read Content-Range, Accept-Ranges and Content-Length response metadata.
Do not forward account authorization, cookies, health data, arbitrary headers,
query strings or a caller-selected upstream URL. Do not follow redirects.
Connection failure returns 503 and upstream timeout returns 504 with a generic
message and `Retry-After: 5`. Other HTTP paths/methods retain ordinary routing.

Verification: real media request-parser responses through the FastAPI proxy,
HEAD/GET/OPTIONS, start/middle/suffix/invalid ranges, streaming/disconnect
cleanup, credential stripping, offline recovery and unaffected business health.

## Optional completion waiting (2026-11-10)

`GET /conversations/{id}` accepts optional integer `waitMs` (0..10,000, default
0). Existing requests remain immediate. If an owned conversation has a pending
answer, an opted-in request may await that turn's completion for at most waitMs
before returning the usual `{conversation}` envelope. Values outside the range
return 422. Finished/missing tasks return immediately; waiting never starts or
retries model work and never returns partial/unvalidated output.

Waiting is asynchronous with at most four observers per active turn; excess
observers fall back to an immediate ordinary snapshot. A timeout/disconnected
observer cannot cancel the answer. After an admitted wait, recheck the session,
ownership and current stored state. Revoked sessions return 401; missing or
other-owner conversations return 404. If the task is still pending after an
admitted wait, `pollAfterMs` is 1000; ordinary reads keep 5000 queued/1500 active.
This metadata remains within existing client validation bounds.

Clients opt in only after accepting a known turn. Initial reload/history reads
remain immediate, page/account guards still discard stale results, and servers
without this optional query retain ordinary polling behavior. Keep the 15-second
client request timeout and all model, prompt, evidence and profile policies.

## Consultation controls (2026-10-26)

- `POST /conversations/{id}/turns/{turnId}/cancel` -> 200 `{conversation}`.
  Requires ownership of the conversation. Idempotently marks that turn
  cancelled, clears its answer and suppresses failed bubbles; preserves its user
  message with `stopped:true`. Also handles a result completed just before stop.
  A late completion cannot restore it; another owner's existing turn -> 404.
  Unknown turns within an owned conversation create a bounded cancellation
  tombstone (up to 64 unsubmitted IDs per conversation, overflow -> 429). This
  prevents a disconnected or late submission with that ID from starting later.
  Invalid UUID -> 422; missing/other-owner conversation -> 404.
  Queue cancellation releases only that job; an executing synchronous provider
  call can finish upstream but cannot commit an answer or further profile work.
- `DELETE /conversations/{id}/messages/{messageId}` -> 200 `{conversation}`.
  Deletes the selected user or assistant message only. IDs are existing
  `{turn UUID}-user|assistant` display IDs. Owner-scoped, repeated deletion is
  idempotent; unknown -> 404, active conversation -> 409. Erase its body, rebuild
  the title from the first surviving user message (localized generic title if
  only an answer survives), invalidate conversation/history translation jobs.
  Exclude an incomplete/deleted pair from future ordinary context. Source deletion
  also removes dependent quote previews. Already committed independent profiles
  are not erased by message deletion; queued/running source profile work cannot
  subsequently commit. Clearing a profile remains its own operation.
- `POST /chat/tasks` and `/chat` add optional `quotedMessageId`, a validated
  `{turn UUID}-user|assistant` ID, requiring `conversationId`. Resolve a visible,
  nonfailed message from that same owned conversation before admission and again
  before execution; unavailable references -> 404 before inference. Return saved
  user messages with optional `quote:{id,role,content}` (content bounded to 2000
  characters). Persist only the reference ID, never a second quote-body copy.
  Planning/answering receive an explicitly labelled reference with original role;
  profile extraction still receives only the new question as fresh self-report.
  Original stored question remains unchanged. Old clients omitting this field
  keep existing behavior. No client-supplied quote text, role or user ID accepted.

`POST /chat/tasks` additionally accepts optional UUID `turnId`. This correlation
ID is not an authorization credential. The server uses it for one turn only;
duplicates -> 409 without repeated inference. New clients choose it before
submission and can cancel it before the 202 arrives. If a cancellation tombstone
already exists, admission saves the stopped question and returns the usual 202
envelope without scheduling inference or profile work. Legacy requests omitting
`turnId` retain server-generated IDs. Never retry paid submission automatically.

Cancelled turns use additive SQLite flags without rebuilding legacy tables or
altering existing state constraints. Model progress stages remain compatible;
clients render a unified thinking message. New endpoint consumers must update
Web/Mini Program/APK; prior backend-only releases do not include these controls.

Base URL in production: `https://health.linkwise.site/api/v1`

## Independent gender and automatic birth settings (2026-11-11)

Authenticated `PATCH /auth/birth-profile` accepts exactly `{gender:"male"|"female"}`.
It saves gender independently of a date and preserves an existing birthday.
GET/PUT/PATCH/DELETE add top-level `gender:"male"|"female"|"unspecified"`;
old clients may ignore this additive property. A gender-only profile returns
`birthProfile:null`, never a fabricated birthday. Reuse the private birth row's
input JSON with empty solar_date until a full date exists; no schema migration,
new broad account field or model call. GET excludes all erased information.
Future consultations read the saved choice at execution time through the existing
personalBirthContext input; a gender-only record contains only `input.gender`,
with no invented date, age or Yunqi. Existing prompts and inference stages stay.
PUT omitting gender preserves the saved choice; explicit legacy unspecified
continues to work. Preview retains its old nonpersistent behavior/default.
The store checks consent within the same transaction as PATCH/PUT. DELETE and
privacy withdrawal erase both independent gender and date, with owner isolation.
New clients automatically submit committed valid date selections directly to
PUT, display normalized dates from the response, and keep no local birth cache.

## Private birth and Yunqi context (2026-11-09)

Add authenticated `GET|PUT|DELETE /auth/birth-profile` and
`POST /auth/birth-profile/preview`. PUT/preview accept exactly
`{calendar:"solar"|"lunar",year:int,month:int,day:int,isLeapMonth:bool,
gender?:"male"|"female"|"unspecified"}`. Gender is optional, defaults to
`unspecified`, and is never inferred. Existing stored input and old clients
remain valid. The response's `input` includes the normalized choice. It shares
the same owner, preview, saving-consent and deletion boundaries as the date.
The hall may derive an ephemeral age-band/gender portrait from this private
response; neither the birth envelope nor appearance enters game/device storage.
Integers/Boolean are strict. Gregorian leap-month flags, invalid lunar days/leap
months, normalized Gregorian dates before 1901 or after today (UTC+8), and unknown
fields return 422. PUT requires existing saving consent (403 otherwise).

GET/PUT/DELETE return `{birthProfile:null|{input,solarDate,lunarDate,yunqi},
currentYunqi}`; preview returns `{birthProfile:{...}}` without persistence.
`input` preserves the submitted calendar/date/flag. `lunarDate` is a display
label. Yunqi contains `version`, `timezone`, `boundaryDay` and `candidates`.
Each candidate has year/Ganzhi, annualMovement, movementStrength, governingQi,
earthQi, phase, mainQi, guestQi, startDate and endDate (exclusive). Boundaries
are Dahan, Chunfen, Xiaoman, Dashu, Qiufen, Xiaoxue; Dahan starts the Yunqi year.
Date-only transition birthdays have both adjacent candidates, never a unique
claim. Current Yunqi uses the actual current UTC+8 instant, without ambiguity.

Birth data is owner-scoped, optional, editable/removable and excluded from device
storage, logs, conversation response envelopes and automatic health-profile
facts. Consent withdrawal also deletes birth data. No DOB field in broad user
account responses. Existing accounts need no backfill. Additive table migration
does not touch old profiles or game progress.

Planning and answering receive `personalBirthContext` separately from the
latest owner health-memory revision, re-read when a queued turn starts. Birthday
data is traditional background, not diagnosis/prescription/clinical evidence;
current self-report overrides old health notes. No extra model call is added.

## Stable internal profile evidence (2026-10-22)

No public request/response change. Profile AI proposals may select server-assigned
references to admissible current-owner statements, a submitted change instruction
or existing profile lines. References resolve to the original text before the
same provenance/negation/ownership and revision/deletion checks. Literal quotations
remain compatible. Fully cited old lines may be reorganized without a redundant
explicit replacement list; uncited lines remain unchanged. Old conversation and
assistant answers remain contextual, never new evidence or a history backfill.

A short exchange can create a partial self-report profile; it does not establish
a clinical diagnosis. Untouched health facts survive updates, while explicit
corrections/resolution/deletion affect the corresponding details. Planning and
answer generation currently receive the entire owner-only bounded profile
snapshot as `personalHealthMemory`, together with the question and current chat
context. Relevance is enforced by prompts, not by filtering fields before model
transmission. Do not claim that only topic-selected profile fields are sent.

TCM symptom replies explain distinct relevant approaches and their applicable
manifestations before focused unanswered questions and a concise response example.
Preserve evidence qualifications, non-prescribing limits and emergency routing.
These internal policy changes do not require a new client or expose diagnostic
details, source references or model formatting requirements to the end user.

## Failure-path resilience (2026-10-21)

Optional planning provider failures can fall back once to the existing bounded
original-question/context query. This does not retry the failed model operation;
retrieval, answer generation, evidence checks and independent profile processing
continue in their existing order. Permanent HTTP client/auth errors and missing
configuration remain failures. `processing.plannerFallback` retains its existing
meaning and schema. No extra model-repair call or public diagnostic field.

Profile proposals may have a prose/code-fence wrapper around one valid JSON
object. Reject ambiguous/multiple objects and unsupported facts. Normalize only
benign whitespace/terminal punctuation in attributable quotes, preserving words,
negation and time. Whole existing lines may be quoted together. Successful profile
processing drops isolated numeric/list-marker-only legacy lines; substantive
measurements remain. Failure preserves the previous snapshot. Internal diagnostic
codes contain no user/model text or secrets. All public schemas remain unchanged.

## AI-authored private profiles (2026-10-21)

This supersedes raw PUT notes and answer/profile JSON coupling below. Normal
answers are plain text. Successful non-emergency consultations enqueue a separate
AI profile update using bounded current question/answer and owned prior context.
Profile failure never fails or removes the answer. No client-submitted user ID
or arbitrary conversation history is accepted.

Owner-only `GET /auth/health-memory` returns
`{healthMemory:{notes,updatedAt,revision},profileUpdate:null|{id,state,updatedAt}}`.
States are `queued|running|completed|failed|cancelled`. `notes` is the processed,
AI-authored profile (at most 2,000 characters), not the user's change instruction.
The client renders it read-only and derives its empty label from the current
account nickname. Profile text remains self-reported and unverified.

`PUT /auth/health-memory` now accepts
`{instruction:nonemptyString<=2000,revision:nonnegativeInteger,locale:"zh-CN"|"en-US"}`.
The instruction can add, correct or remove details. With saving consent and a
matching current revision, it returns 202 with the same GET shape and a queued
profile update. Poll GET while queued/running. Raw `notes`/`confirmed` requests
return 422; there is no direct public write of an unprocessed profile. Revision
conflicts return 409 and full/per-account queues return 429 with Retry-After.
An accepted request is not a successful profile write. Show completion only after
the job completes. Failure preserves the previous profile and has a separate,
localized retry message without internal model/schema diagnostics.

Both sources use the same AI profile processor and evidence validation. Model
proposals must anchor summarized details in exact owner statements or existing
profile lines/whole clauses. A replacement grounded in selected old clauses keeps
the other clauses verbatim; arbitrary fragments cannot drop negation or qualifiers.
Prefer one health fact per profile line. Assistant replies may supply conversational context but cannot
establish diagnoses, medication taken or conditions. Preserve negation, time and
uncertainty; exclude hypothetical/third-party facts, identity/contact details and
model advice. Preserve unrelated existing details. Writes require the unchanged
execution revision, active job and current consent.

DELETE clears the profile, invalidates queued/in-flight updates and retains an
empty revision tombstone. Privacy withdrawal also cancels profile work. Temporary
job inputs are erased on completion/failure/cancellation; startup marks interrupted
work failed without automatically repeating paid calls. A dedicated bounded FIFO
worker serializes profile updates; its capacity/account limits and expiry reuse
the answer-pool mechanism, independently of answer execution. No automatic paid
repair/retry or historical-conversation backfill is performed. GET/PUT/DELETE
responses are private/no-store. Authenticated chat and source contracts stay intact.
Each successful non-emergency consultation and each accepted manual instruction
can incur one additional profile-model request, separate from answer/planning
requests. Profile work never extends the answer's completion dependency.

## Context and private health memory revision (2026-10-21)

This supersedes independent-question/display-only-history statements below. For
an authenticated conversation, the server selects at most four completed prior
turn pairs, within 12,000 characters, owned by the caller and bound to the selected
expert. Current, failed and pending turns are excluded. Planning and answering
receive this context as untrusted dialogue, not new evidence or instructions.
Clients never submit arbitrary history; new chats have no previous-chat context.
Stateless requests receive no chat history. Existing queue/owner guards remain.

The account's AI-authored health profile may inform future questions and chats,
with its timestamp and self-report status. It is not a verified clinical record.
The latest explicit user correction takes priority; unknown facts remain unknown.
The independent update workflow and current `/auth/health-memory` schema are
defined above. Empty profiles have `notes:"",updatedAt:null` and a nonnegative
revision (initially zero). Viewing/updating/deleting profiles never reads another
account's records. There are no new request fields on chat.

JSON bodies use UTF-8. Document upload endpoints accept raw bytes or multipart files as specified below; downloads return file bytes.

Expert answers use concise plain-language synthesis. The API retains validated
inline citation markers, ordered `sources` and processing metadata for internal
traceability. Consumer consultation clients omit those numeric markers and the
source/excerpt appendix from display, including history and translations, without
changing stored originals. This presentation rule does not remove evidence
limitations, health safeguards or alter any response schema.

## `GET /health`

Response `200`:

```json
{
  "status": "ok",
  "service": "wellness-backend",
  "version": "0.1.0"
}
```

## `GET /experts`

Response `200`:

```json
{
  "experts": [
    {
      "id": "integrative",
      "name": "中医专家",
      "specialty": "结合经典资料检索与六经、八纲思路，提供中医学习与养生科普。"
    }
  ]
}
```

The complete catalog contains `integrative`, `healing`, and `frontier`.

## `POST /consultations`

Request:

```json
{
  "expert_id": "healing",
  "message": "最近压力很大，睡不好。",
  "locale": "zh-CN"
}
```

Constraints:

- `expert_id`: one of `integrative`, `healing`, or `frontier`
- `message`: 1-2000 non-whitespace characters
- `locale`: `zh-CN` or `en-US`; defaults to `zh-CN`

Response `200`:

```json
{
  "consultation_id": "b041693c-f98b-4f4a-9035-0904e5fb89a3",
  "expert_id": "healing",
  "reply": "我会从情绪支持与可执行的身心调节方法开始梳理你的情况。当前服务尚未连接真实专家模型，请勿将本回复作为诊断或治疗方案。",
  "disclaimer": "如有自伤、伤人风险或其他紧急情况，请立即联系当地急救服务或前往最近的急诊机构。",
  "mode": "placeholder"
}
```

Validation failures return HTTP `422` with sanitized details; raw submitted input is omitted.

## Compatibility policy

- Additive optional fields may be introduced within v1.
- Removing or renaming fields, changing field types, or changing endpoint semantics requires `/api/v2`.

### Expert-owned evidence correction (2026-10-11)

The following product correction supersedes optional user-selected retrieval and personal-library management in the October draft. This authenticated API is still a local, unreleased development contract. Public compatibility endpoints and legacy expert identifiers remain stable.

- Expert libraries are operator-owned. Each library metadata file records `expertIds`; only explicitly bound shared libraries supply evidence. Provision empty `nihaixia`, `healing`, and `frontier` defaults idempotently. Existing private libraries/files/vectors remain private and are not automatically published or bound.
- Bootstrap accepts `locale` and adds `expertIds` to libraries and `knowledgeBaseIds` to experts. A normal account sees only bound shared libraries. `canEdit`/`canDelete` remain false for normal accounts. Creation, upload, deletion and indexing require the configured immutable operator account. `POST /knowledge-bases` accepts `{name,expertIds?:ExpertId[]}`; omitted bindings create an operator-private library. No client management interface is provided.
- Documents add `{name,sizeBytes,format}`. `GET /knowledge-bases/{id}/preview?filename=...` returns `{document:{name,format,text,truncated}}` with at most 100,000 extracted text characters. Plain text is rendered without HTML/Markdown execution. Image-only PDFs report unavailable text. Original-byte downloads retain the existing authenticated endpoint. Preview applies the same file/path/access checks and processing exclusion as download.
- Chat automatically retrieves across ALL libraries bound to the chosen expert, with one shared budget of 3 queries/10 passages and at most 3 passages per library/document. `deepSearch` always normalizes to true; omission and legacy false values cannot disable it. Optional legacy `knowledgeBaseId` must be visible AND bound to the expert, otherwise 404/422 before model calls; it never narrows automatic retrieval. Processing adds `knowledgeBaseIds`; legacy `knowledgeBaseId` is the first bound ID. Each source adds `knowledgeBaseId`.
- History entries add `expertId` derived from saved turns, including existing records. A conversation is bound to the expert of its first submitted turn; changing expert returns 409 before model calls. Existing displayed history is not resubmitted or used as implicit model context.
- Acceptance: all-expert bootstrap isolation, normal-account write denial, multi-library scoped retrieval, rejected cross-expert/private evidence, text preview/download/path checks, forced deep retrieval and expert-stable conversations pass unit/HTTP tests. No reference corpus migration is included.

## Authenticated cross-platform API (2026-10-10)

### Bounded answer queue (2026-10-12)

This additive revision preserves `POST /chat/tasks` 202 `{state:"running",conversationId,turnId,safetyNotice}`. Acceptance means the saved turn is admitted; it may be waiting. Defaults: eight dedicated answer threads, 256 total admitted unfinished answers (waiting plus executing), and two unfinished answers per account. Capacity/account overflow returns 429 with `Retry-After: 5`; clients must not automatically resubmit paid requests. The synchronous `/chat` compatibility endpoint does not queue and returns 429 when execution capacity is unavailable or saved work is waiting.

Owner-scoped `GET /conversations/{id}` pending metadata adds `turnId`, `queuePosition` (nonnegative integer, only while queued; one is the first waiting job, zero means starting), and `pollAfterMs` (5000 while queued, 1500 otherwise). `stage=queued` is a new waiting stage; existing stages remain unchanged. `startedAt` remains submission time, including waiting. Recheck expert/library authorization at execution; never expose another account's content in queue metadata.

Queued turns reserve their conversation and block deletion/consent withdrawal. Existing deterministic safety notices are returned at acceptance and shown while waiting; capacity errors also include an applicable notice, so urgent guidance does not wait for model execution. Waiting beyond the timeout (default 1800 seconds) fails without model calls. Shutdown fails unstarted jobs and waits for active work; restart marks interrupted turns failed without replay. Keep one API worker. See [the concurrency plan](concurrency-plan.md).

New endpoints below use camelCase JSON. Existing `/health`, `/experts` and `/consultations` remain public and compatible; `/consultations` remains explicitly `placeholder`. Real clients use `/chat/tasks`. `GET /experts?locale=en-US` localizes the catalog and adds `skillId` and `available`. New endpoints use `Authorization: Bearer <opaque token>`; never place tokens in URLs. Errors contain a safe `detail` string. Validation errors omit submitted input.

### Accounts and consent

- October 17 default-history revision: new password and WeChat accounts have
  `saveConsultations:true`. A one-time account policy upgrade enables saving for
  existing accounts as requested by the owner; IDs, sessions and saved records
  remain unchanged. The current client removes Profile's history shortcut and
  saving settings; Consultation keeps the latest-20 drawer and individual delete.
  SQLite `user_version=1` records this upgrade so later explicit privacy withdrawals
  are preserved across restart. Retention, owner checks and running-task deletion
  protection are unchanged. Tests must use disposable stores; live activation
  requires separate scoped production approval.
- October 17 addition: newly created WeChat-only accounts receive a server-generated
  nickname containing 3–5 Chinese characters, persisted once in the same account
  transaction. Repeat login, legacy linking and profile edits do not regenerate it.
  Existing nicknames/accounts are preserved. Nicknames are display data, not unique IDs.
- Public account envelopes additionally contain `phoneMasked:string` (empty when
  unbound; otherwise `****` plus the last four digits). Never return/store the full
  phone number in client state, nor use phone numbers to merge or authenticate accounts.
- `POST /auth/wechat/mini/phone`: authenticated `{code}` -> `{user}`. Requires the
  account's existing WeChat association and a fresh native `getPhoneNumber` code,
  distinct from `wx.login` codes. Server-only fixed-host TLS obtains a stable access
  token, exchanges the phone code once, validates provider data/app watermark and
  persists the canonical phone on this account only. Unknown fields -> 422;
  invalid/reused codes -> 400, missing association/provider permission -> 403,
  throttled -> 429, configuration/network/quota/provider failure -> sanitized 503.
  No automatic retry or account/history-consent changes. Only hashed phone codes
  are retained for replay rejection. API tokens/phone codes/numbers are not logged.
- `DELETE /auth/phone`: authenticated -> `{user}` with an empty `phoneMasked`.
  Removes only the current account's contact number; keeps identity/history intact.
  Phone authorization is optional and user-initiated. Platform eligibility, privacy
  declarations and available paid/free quota must be checked before real use;
  implementation does not establish entitlement or authorize purchases.
- Mini Program revision (2026-10-15): public users additionally contain
  `{nickname:string,hasAvatar:boolean,wechatLinked:boolean}`. Existing ID,
  username semantics stay stable; new WeChat accounts have the display username
  `微信用户`, no password login and saving enabled. Avatar/nickname are optional.
- `POST /auth/wechat/mini`: `{code}` -> the existing login envelope. Backend alone
  exchanges the one-use code with WeChat, then creates/resolves (configured AppID,
  verified OpenID). No client OpenID/profile claims accepted; unknown fields -> 422.
  Invalid/reused code -> 400, throttled -> 429, missing config/provider failure -> 503.
  Never return AppSecret, session_key, raw code, OpenID or UnionID. No automatic retry.
- `POST /auth/wechat/mini/link`: authenticated `{code}` -> `{user}`. Prove the old
  account with its existing Bearer session before linking a verified WeChat identity.
  Association is idempotent for the same account; identity/account conflicts -> 409.
  Never merge accounts or transfer records/grants. Users with old records should use
  this entry before creating a new WeChat account. Password endpoints remain active
  for APK/Web and explicit migration; Android WeChat OAuth is not delivered here.
- `PATCH /auth/profile`: authenticated `{nickname}` (trimmed 0–32 characters, no
  control characters) -> `{user}`. Empty restores default display; identity/consent
  fields are forbidden. Profile updates never change account ownership.
- `POST /auth/avatar`: authenticated multipart `file` -> `{user}`. At most 1MiB
  PNG/JPEG/WebP, at most 4 million decoded pixels. Decode, resize to 256px and save
  metadata-free PNG; malformed/unsupported -> 422, too large -> 413. Replace the
  owner's single avatar atomically; original filenames/paths/URLs are not retained.
- `GET /auth/avatar`: authenticated owner's PNG bytes, `image/png`, `no-store`;
  missing -> 404. No public avatar URL; cross-account reads are impossible.
- `POST /auth/register`: `{username,password}` -> 201 `{user}`. Username 2–64 letters/digits/underscore/hyphen; password 1–1024 characters. Duplicate -> 409. Body and login/register attempts are bounded.
- `POST /auth/login`: same body -> `{user,accessToken,tokenType:"Bearer",expiresIn:604800}`. Invalid -> 401, throttled -> 429. Public user: `{id,username,saveConsultations}`; saving defaults true.
- `GET /auth/me` -> `{user}`; expired/missing/revoked token -> 401.
- `POST /auth/logout` -> 204; revoke current token.
- `PATCH /auth/privacy`: compatibility endpoint `{saveConsultations:true|false}` -> `{user}`. False atomically removes all account history; an active turn -> 409 until terminal state. Explicit withdrawals after the policy upgrade remain disabled across restart. The current Profile no longer exposes this switch.

### Bootstrap and libraries

`GET /bootstrap` -> `{experts,skills,knowledgeBases,processing,syncingKnowledgeBaseId,qdrant}`. Libraries contain `{id,name,expertIds,ready,pointCount,documentCount,canEdit,canDelete}`; experts add `knowledgeBaseIds`. `locale` localizes expert names. Qdrant outages remain visible and do not prevent account access or ungrounded general chat.

The initially empty `nihaixia`, `healing` and `frontier` libraries are bound to their experts and shared for reading. Only `WELLNESS_LIBRARY_ADMIN_USER_ID` may create or modify libraries; nobody may delete the three defaults. Existing private libraries remain owner-only for direct reads and are never bound automatically. Unknown/inaccessible IDs return 404; readable but unbound retrieval IDs return 422.

- `POST /knowledge-bases`: operator-only `{name,expertIds?}` -> 201 `{knowledgeBase:{id,name,expertIds}}`; bound libraries are shared, omitted bindings remain operator-private.
- `GET /knowledge-bases/{id}/documents` -> `{documents:[{name,sizeBytes,format}]}`.
- `GET /knowledge-bases/{id}/preview?filename=...` -> `{document:{name,format,text,truncated}}`. Preview returns extracted plain text, capped at 100,000 characters; empty extraction points readers to the original download. Permissions and path/processing checks match downloads.
- `POST /knowledge-bases/{id}/documents?filename=...`: raw bytes; `POST /knowledge-bases/{id}/upload`: multipart `file` (+ optional `filename`). Both -> 201 `{document:{name},result:{files,chunks,upserted,staleDeleted,durationMs,skipped}}` after indexing. Maximum 20 MiB; `.md`, `.txt`, `.pdf`, `.docx`; safe relative paths only. Duplicate -> 409; unsafe -> 422; oversized -> 413; unreadable -> 400 and remove new source. Provider failure -> 503 and preserve completed batches/source for recovery.
- `GET /knowledge-bases/{id}/download?filename=...`: authenticated original-byte attachment. Allowed Web origins can read `Content-Disposition` through the CORS exposed-header list.
- `DELETE /knowledge-bases/{id}/documents/{filename}` -> 204, vectors first; vector failure preserves source.
- `DELETE /knowledge-bases/{id}` -> 204; default -> 403.
- `POST /knowledge-bases/{id}/sync` -> 202 `{state:"running"}`; recovery embeds missing chunks only. `GET .../sync/status` -> `{state:"idle|running|complete|failed",result?,error?}`. Mutations use a single-worker lock; conflicting requests/downloads -> 409. Sync status is manager-only.

### Real chat and background tasks

Policy refinement (2026-10-12): TCM uses project-owned `nihaixia` v1.1.0 distilled from the operator's installed skill; stable expert/skill IDs and response shapes are unchanged. Health `skillPolicyVersion` and answer `processing.skillVersion` report the loaded version. Planning and generation load shared method plus only their relevant stage. Retrieved passages remain evidence, not policy: exact/whitespace-equivalent text copies use one context slot with the selected source identity retained. Partially overlapping passages remain distinct. The installed skill directory is not a runtime dependency or automatically imported corpus. See `docs/nihaixia-refinement.md`.

The TCM expert is displayed as `中医专家` / `TCM Expert`; its legacy `integrative` identifier remains stable. It uses the reviewed `nihaixia` policy, the configured general model and automatic expert-bound RAG. No fine-tuned model or training endpoint is connected. `GET /experts` and authenticated bootstrap return the same display names.

`POST /chat` accepts `{expertId:"integrative|healing|frontier",skillId?,knowledgeBaseId?:string,question,deepSearch?:true,locale:"zh-CN|en-US",conversationId?:UUID}`. Question 1–4000 non-whitespace characters; each expert fixes its authorized policy (integrative defaults to `nihaixia`, healing/frontier to their reviewed policies). Mismatched policy or readable cross-expert library -> 422. All expert bindings are used automatically; legacy deepSearch false values normalize to true. Omitted conversationId is stateless and never saved. Supplied IDs require account consent and ownership. No configured provider -> 503.

`POST /chat/tasks` requires the same body with `conversationId`, checks all permissions and reserves one running turn, then returns 202 `{state:"running",conversationId,turnId,safetyNotice}`. Poll `GET /conversations/{id}`; do not resubmit on reload/disconnect. Concurrent sends within one conversation -> 409; exceeding the account or total unfinished-task limit -> 429 before paid work. Accepted turns may queue when execution slots are occupied. Graceful shutdown fails unstarted jobs and drains active pipelines; restart marks abandoned turns failed without retry.

Completed result: `{answer,sources,safetyNotice,processing}`. Sources: `{id,knowledgeBaseId,kind:"knowledge_base",source,title,section,score,excerpt}`; score is similarity, not clinical confidence. Processing: `{expertId,skillId,skillVersion,knowledgeBaseId,knowledgeBaseIds,evidenceStatus,deepSearch,queryCount,passageCount,plannerFallback,plan,stages,timingsMs,durationMs}`. Evidence status `not_selected|empty|no_hits|retrieved|emergency`. Deep retrieval permits 3 unique queries and 10 passages across all bound libraries, at most 3 per library/document. The lower normal budget is retained only as an internal utility, not a user setting. General answers include an explicit localized evidence limitation and no citations. Invalid citation numbers/ranges fail closed. Emergency terms return immediate deterministic help without inference. Provider errors never leak raw bodies, prompts or credentials; no automatic chat retry.

### Conversations

- `POST /conversations` -> 201 `{conversation}`; requires recorded consent. Empty drafts are not listed; client creates a draft only immediately before sending.
- `GET /conversations` -> `{conversations:[{id,title,updatedAt,expertId}],nextOffset:null}`; latest 20 submitted conversations, owner-scoped. Reads and answer completion do not change recency.
- `GET /conversations/{id}` -> `{conversation:{id,title,updatedAt,messages,settings,pending}}`. Settings includes expertId, skillId, knowledgeBaseId, deepSearch and locale. The first submitted expert binds the conversation; attempts to change it return 409 before inference. Messages are server-generated display records, with citations/processing on checked assistant results. Pending: null or `{stage,startedAt,safetyNotice}`. Failed assistant records have `failed:true` and a safe notice. Historical records are not model context.
- `DELETE /conversations/{id}` -> 204, including its turns; running -> 409.

Retention permanently removes overflow conversations/turns. Privacy withdrawal removes all saved conversations. SQLite is owner-only but not encrypted at rest; no health payloads are logged. These records are learning history, not clinical records. Single API worker is required.

### Conversation display translation (2026-10-12)

- `POST /conversations/{id}/translation` with `{locale:"en-US"|"zh-CN"}` -> 202 `{translation:{id,locale,state,pollAfterMs:1500,messages:[],error:null}}`; a cache hit may already be `complete`. Requires session, ownership and consent. Pending answers return 409. Only server-saved message text is translated; arbitrary client text is rejected.
- `GET /conversations/{id}/translation/{jobId}` -> 200 same wrapper; `state` is `queued`, `running`, `complete` or `failed`. Completed messages contain `{id,content}` with original IDs. Failure exposes a safe `error` and preserves originals. Reads never start jobs. Expired/deleted/stale/wrong-owner jobs return 404; revoked sessions 401; missing consent 403.
- Identical requests join; failed jobs can be retried by POST. One executes at a time, four unfinished max (429 on overflow), 180-second deadline including waiting, 120,000 input characters/2,000 fragments max (413), ten-minute memory-only cache, 32 completed jobs max. Provider failure has no cloud/model fallback. Privacy withdrawal/history deletion/logout invalidate jobs.
- Original history, source excerpts, document labels, citation IDs, numbers and URLs remain unchanged. Clients label machine translation and support originals. Display translation is independent of Qdrant/RAG and does not establish clinical translation quality.

For history titles, reserve `id=history`: `POST /conversations/history/translation`
and `GET /conversations/history/translation/{jobId}` use the same locale, wrapper,
limits and failure semantics. The server snapshots the current owner's latest 20
nonempty titles. Completed `translation.messages` entries use the conversation ID
as `id` and the translated title as `content`; inputs are never client-supplied.
These jobs are separate from full-conversation jobs but share the bounded worker
and cache. Changed list IDs/order/titles invalidate polls; deletion, withdrawal
and logout discard affected jobs. Opening/deleting continues to use original IDs.

### Client transport requirements

Use uni-app `uni.request` for JSON, `uni.uploadFile` for multipart and `uni.downloadFile` with Authorization for documents. Each task/progress request is short; no Fetch, Cookie or NDJSON streaming assumption. Configure `https://health.linkwise.site` in WeChat request/upload/download domain allowlists and supply an owned AppID before real-device testing. Model credentials stay on the server.

Official transport references: [uni.request](https://uniapp.dcloud.net.cn/api/request/request.html), [upload/download](https://uniapp.dcloud.net.cn/api/request/network-file.html), [file selection](https://uniapp.dcloud.net.cn/api/media/file.html).

### Installed skill document delivery (2026-10-12)

The existing TCM library may contain an operator-imported `skill-materials/`
snapshot. Original documents remain readable/downloadable through unchanged
routes, including seven archive-only sources documented in
`docs/skill-corpus-import.md`. Sync results add `duplicateChunks` (default zero)
and report archive exclusions in `skipped`. Exclusions persist through full sync;
single-source indexing of an archive returns the existing safe input error.
Retrieved managed-source limitations are added to internal untrusted model
context, without changing public chat source shapes or expert permissions.


## Support receipts and user visibility (1.3.0)

Messages include readAt (recipient first read, nullable) and userVisibleUntil
(readAt+3600, nullable). User GET /support/messages excludes expired read messages
for all pagination modes; admin history remains unfiltered. Unread messages never
expire. serverTime is returned for client timer alignment. Existing read markers
are migrated with a full one-hour grace period; no content is deleted.

POST */support/read accepts sequence (legacy high-water) or sequences (1..50
explicit visible message IDs). Only the receiving side can acknowledge a message.
Read time is server generated, immutable after the first read, and unread counts
use per-message receipt state. It returns receiptUpdates and serverTime.

GET */support/messages accepts receiptsAfter, a bounded receipt-change cursor.
It returns receiptUpdates (at most 50), receiptCursor and hasMoreReceipts alongside
text pagination. Initial snapshots initialize the receipt cursor transactionally.
The held /changes cursor also changes after read receipts, so both endpoints
refresh read state even if no new text arrives.


## Admin health details and account deletion (1.4.0)

GET /admin/users/{id}/health-profile returns saved birthProfile (computed with
the existing date-only Yunqi algorithm), healthMemory and profileUpdate. It is
configured-admin only, no-store, read-only and makes no AI call. It respects
saveConsultations and returns explicit empty states. User listings/basic details
do not include health content. Health-detail access is audited without content.

DELETE /admin/users/{id} accepts profileVersion and confirmUsername. It performs
real account deletion atomically with its sessions, WeChat identity, birth/health
data, conversation turns and support messages/notes. Current/system administrators
are protected. Pending consultation/profile jobs and owned private knowledge bases
block deletion with 409 before writes. Cross-user content and public libraries
are preserved; older accounts referenced as staff actors cannot be orphaned.
The UI replaces disable/restore with a scoped permanent-delete confirmation;
legacy status API retains its previous non-destructive semantics for old clients.
Deletion is audited without profile/message content and wakes admin support views.
No real account is deleted during implementation or testing.
# Consultation image attachments (candidate, 2026-11-23)

This section is additive. Existing text-only requests and responses remain
compatible. Image support must be installed on the backend before client use.

- Authenticated `GET /bootstrap` adds `chatImages:{enabled:true,maxImages:3,
  maxUploadBytes:8388608,formats:["jpeg","png","webp"]}`. This advertises the
  adapter contract, not a successful live provider test.
- `POST /conversations/{id}/images`: authenticated multipart `file`, explicit
  history consent and conversation ownership required. At most8MiB input,
  decoded JPEG/PNG/WEBP, single frame, at most20 million pixels. Returns201
  `{image:{id,mimeType,bytes,width,height}}`. Server normalizes orientation,
  limits the longest edge to3072px, flattens transparency and removes metadata.
  The stored private JPEG lives at `data/chat_images/<userId>/<imageId>.jpg`;
  clients cannot supply the owner, storage path or public image URL.
- `GET /conversations/{id}/images/{imageId}`: authenticated private JPEG bytes,
  `Cache-Control:no-store`. Authentication and ownership are required on every
  read. No bearer token is accepted in an image URL.
- `DELETE /conversations/{id}/images/{imageId}` removes only an unbound draft
  attachment. Once sent, delete its user message or conversation instead.
- `POST /chat` and `/chat/tasks` add optional `imageIds`, a unique list of at
  most3 UUIDs uploaded by this owner into this conversation. A nonempty question
  is still required; the client supplies a localized image-reading request for
  image-only sends. IDs are validated before queue admission and bound to the
  accepted turn in the same SQLite transaction. IDs cannot be reused by a new
  turn, another conversation or another account. Image requests require a
  conversation even on the synchronous endpoint.
- Saved user messages optionally add `images:[{id,mimeType,bytes,width,height}]`.
  Existing text-only messages do not gain empty attachment fields. The adapter
  passes verified local image bytes as native Chat Completions `image_url`
  data-URL blocks with `detail:high`, alongside the existing text request.
  It does not publish photos, fetch client URLs, substitute OCR text or retry
  an incompatible/failed paid request as text-only.
- When a follow-up has no new images, at most3 images from the last4 completed,
  visible, uncancelled turns in the same owned conversation may be reattached.
  Deleted or failed turns never contribute image context. Image content is
  untrusted reference data; the answer must mark unreadable details and cannot
  treat a report as proof it belongs to the account holder.
- Per-owner normalized storage is bounded at64MiB. Unbound uploads expire after
  24h and are cleaned at startup and the next upload. User-message deletion,
  conversation deletion, automatic history pruning, privacy withdrawal and
  account deletion remove associated metadata and private files. Failures between
  filesystem and SQLite commits are recovered by an orphan sweep under the same
  SQLite writer lock. Raw photo metadata and image bytes are not logged or
  written into health memory.



# Herb Garden API v1

Mount inside the existing wellness API; no new production listener or port.
The host's `current_user` authenticates every player endpoint. The callback is
verified against the ad provider signature instead. This extension does not
read consultation messages, health profiles or the learning notebook.

| Method | Path after `/api/v1/herb-garden` | Contract |
| --- | --- | --- |
| GET | `/state` | Independent server-authoritative garden, server clock and public ad capability |
| POST | `/actions` | UUID command plus one validated action; atomic transaction and idempotent replay |
| GET | `/neighbors` | Only opted-in gardens, public aliases and crop availability; no account IDs or bags |
| POST | `/ad-challenges` | Five-minute nonce bound to the signed-in account; unavailable without configured ads |
| GET | `/ad-status/{nonce}` | Only that account can confirm whether its nonce was rewarded |
| GET | `/ad-callback` | uni-ad signed server callback; unique transaction and nonce prevent duplicate credit |

Example command: `{"id":"<UUID>","action":{"type":"plant","item":"bohe","plot":1}}`.
Allowed actions: plant, plant_all, harvest, harvest_all, buy, reserve, unreserve,
sell, produce, collect, collect_all, order, upgrade, public, steal. Client times,
prices, outputs, level rewards and balances are never accepted as authority.
Invalid schema returns 422, insufficient resources / stale operations return 409,
missing authentication returns 401. Uncertain network outcomes retry the same UUID.
An existing UUID with different contents is rejected. The latest 2,000 completed
command IDs per player are retained; identifiers are not reusable game commands.

Each crop yields five units. At most one may be stolen: four remain protected
for its owner. Both balances, 20 energy and both records commit together, even
under concurrent theft. Default participation is off. Natural recovery grants
one energy each 180 seconds up to 120, based on the server clock, including
elapsed time while the app is closed. Local saves are never imported online.

Storage: `<backend>/data/herb_garden.sqlite3`, separate from `auth.sqlite3`.
Include this SQLite database in the normal backend backup. Use SQLite's backup
API for a consistent live snapshot. Seed and inventory counts are game resources.
The local-only save belongs to the app account or guest and remains on-device.

## Optional real ads

Use the independent `<backend>/herb-garden.env` file, or existing process
variables: `WELLNESS_GARDEN_ADPID`, `WELLNESS_GARDEN_AD_SECRET`, and comma-separated
`WELLNESS_GARDEN_AD_PLATFORMS` (`Android`, `iOS`, `weixin-mp`). Never put secrets in
the client. Reload the existing backend after configuration.

uni-ad supplies `adpid`, `trans_id`, `user_id`, `extra` (the nonce) and `sign`;
verify `sha256(secret + ':' + trans_id)` and the configured ad unit. Respond
`{"isValid":true}` only for a valid, account-bound, unexpired transaction or its
verified replay. Grant 10 energy, at most 10 times per Shanghai calendar day;
cap at 120. Client video completion by itself never grants a reward.

No ad unit or callback secret ships with this feature. SDK/module enablement,
provider review, callback configuration and WeChat's uniCloud / secure callback
bridge must be completed before the corresponding platform is enabled. This
change does not add an SDK or change the host app's permission manifest.

Official protocol: https://uniapp.dcloud.net.cn/uni-ad/ad-rewarded-video
