# WeChat Sign-in and Payment Integration Plan

## Optional phone binding and initial nicknames (October 17)

Generate a 3–5-character Chinese nickname only when creating a new WeChat account;
persist it with the existing ID and keep repeat/custom/legacy profiles unchanged.
Add optional owner-authenticated native phone-code binding and removal. Store the
canonical phone privately with existing account-file permissions and expose only
its last four digits. Do not merge accounts or treat the phone as a login factor.

Reuse the fixed WeChat TLS host and bounded HTTP handling. Use stable-token POST
with `force_refresh=false`, an in-memory expiry cache/lock and no automatic retries.
Validate phone/app watermark; reject code replay, unlinked accounts, malformed data,
provider permission failure and all upstream secrets in errors. Additive migrations
must retain existing IDs, sessions and consent. Keep numbers out of tests/logs/docs
except explicitly synthetic fixtures. Offline validation must isolate module-level
app initialization from private configuration and the live database.

Verify first/repeat/concurrent nicknames, phone authorization/isolation/removal,
invalid/reused codes, token caching/expiry, provider/network failures, client cancel
and stale-account callbacks, plus emitted native controls. Real phone authorization
requires the owner's device confirmation, actual platform permission/quota and
privacy declaration. No recharge or authenticated-platform workaround is authorized.
Prepare and verify all changes before requesting the required production restart.

Implementation verification: 214 offline tests pass, one opt-in live test is
skipped, and Ruff passes. Fresh client export passes ten emitted-renderer checks.
Native DevTools renders the optional phone control but its click supplies no phone
authorization code; exact platform/simulator cause is unconfirmed. The owner then
explicitly approved API-only activation. Zero-unfinished-answer preflight and
graceful API restart succeed, with the tunnel PID unchanged. Additive schema is
present and account/session/binding counts are unchanged. Both local/public health,
phone-route schemas and anonymous 401 authorization checks pass. Existing client
session/profile/history settings restore; fresh export passes ten renderer checks.
No real phone was exchanged, quota purchased or private credential inspected.
The post-activation simulator still supplies no native phone code. CLI preview
refresh succeeds and native preview shows 525 KB with October 17, 21:53 local
expiry. The owner has the QR and device-test request; real authorization remains
pending and must not be inferred from route availability or certification alone.

Updated: 2026-10-17. Status: Mini Program identity/profile code implemented and
server configuration activated; real-device verification pending.
Android native OAuth and payments remain deferred.

## Certification and activation recheck (October 17)

### Owner configuration activated; real-device login pending

The owner has now completed both private settings. A value-suppressed check
confirms presence and an AppID matching the client. The owner explicitly approved
an API-only graceful restart. Task activity was rechecked before SIGTERM; no
answers were running/queued. The managed API relaunched with a new PID while the
reverse tunnel PID stayed unchanged. Local/public health checks pass. The public
negative probe now returns sanitized HTTP 400 for an invalid code through the
WeChat exchange path, replacing the former unconfigured 503. Existing account,
valid-session and WeChat-identity counts are unchanged. Real-device login still
requires the owner's scan of the fresh client preview; do not treat a negative
code rejection as successful authentication. Never print provider responses,
credential URLs, login codes, session keys or session tokens.

No successful real-user identity exchange, account creation/linking or development
version upload occurred during this activation. The client build and its nine emitted
renderer checks pass; DevTools shows the new startup login prompt and preview QR.

### Earlier activation check

The owner reports completed Mini Program certification and reaffirms direct
WeChat sign-in. This does not configure the backend automatically. Read-only
checks confirm login/link routes in both local/public OpenAPI schemas. The
owner-authorized presence recheck still finds both Mini Program settings absent
from the project `.env` and checking process environment; running-service values
remain uninspected. Await owner-private configuration, then use the reviewed
activation flow and real-device verification. Do not request AppSecret in chat.

All 16 focused offline WeChat tests and 31 focused client transport/profile/startup
checks pass. Backend module-level app construction was isolated to a temporary
project, without loading private settings or migrating the live account store.
No credential, service restart, live identity exchange or upload changed here.

## Implemented Mini Program boundary

- `POST /auth/wechat/mini` accepts only a temporary code. The backend exchanges
  it with WeChat over fixed-host TLS, resolves a unique `(appid, openid)` mapping,
  creates a passwordless internal account when needed, and issues the existing
  seven-day opaque session. Neither identifiers nor provider secrets reach clients
  or application logs. Failures do not trigger automatic retries.
- `POST /auth/wechat/mini/link` requires the existing account's Bearer session
  and a fresh verified code. Use the client legacy-link entry before first WeChat
  entry to keep old history/operator grants. Conflicting accounts are not merged.
  Additive SQLite migration preserves old IDs, passwords, sessions and consent.
- Optional `PATCH /auth/profile` and authenticated `POST/GET /auth/avatar` retain
  a nickname and one private avatar. Avatars are bounded raster uploads normalized
  to metadata-free PNG at most 256px. No client profile claim authenticates a user.
  Skipping the profile does not restrict access or change saved-history consent.
- Mini Program guest UI defaults to WeChat entry in both languages. APK/Web keep
  password entry while Android mobile-application registration is unresolved.
  Password endpoints remain available for these clients and explicit legacy linking.

## Activation gate and verification

Configure `WELLNESS_WECHAT_MINI_APP_ID` and `WELLNESS_WECHAT_MINI_APP_SECRET` in
the backend's private project `.env` or managed service environment. Match the
Mini Program AppID in the client. These settings are deliberately excluded from
the shared AI-provider configuration. Never copy AppSecret into a client, document
or chat. Unconfigured identity exchange returns 503 without creating an account.

The owner authorized a presence-only check on October 15. Both settings were absent
from the backend project configuration and the checking process environment. No
values were displayed/recorded; the running service environment was not inspected.
No credential was changed, live account database migrated, public service restarted,
real WeChat identity exchanged, or development/release version uploaded in this task.

Validation uses fake WeChat responses and disposable stores: 198 backend offline
tests pass, one paid integration test is skipped, and Ruff passes. Coverage includes
first/repeat/concurrent identity, reuse/expiry/provider failures, legacy migration,
link conflicts, session lifecycle, private profiles/uploads and preserved consent.
All 52 client checks pass in required compiled-Mini-Program mode. Web/Mini Program
compilation and the emitted permission gate pass. Native DevTools verifies bilingual
guest entry and old-account linking without submitting real credentials or codes;
it reports zero runtime errors and existing SDK/DevTools warnings. Browser fixtures
verify the same profile component at 320/390/1280px using synthetic account state;
they do not exercise the native identity exchange or avatar picker.

After private configuration is supplied, activate the backend through its normal
reviewed deployment/restart flow, then verify first/repeat login, session restoration,
legacy linking and optional native profile controls on a real WeChat device. Local
compilation is not an uploaded phone preview or published release. Android requires
its own approved mobile application and signed-package SDK verification later.

## Current execution priority

The owner now defers WeChat payment and merchant work. Focus first on Mini Program
WeChat identity, automatic internal account creation and restored sessions; explain
Android WeChat OAuth as the subsequent platform integration. The Mini Program
implementation above completes the local code stage. Payment requirements
below remain future context, not an active prerequisite for login implementation.

For the Mini Program, show a concise first-entry purpose/consent explanation and
a user-initiated WeChat entry action; subsequent visits restore the app session.
The identity code exchange does not itself display a nickname/avatar authorization
dialog. Do not simulate such a WeChat system dialog or assume startup grants
profile access. If profile customization is needed, use the supported user-chosen
avatar/nickname controls separately. Keep phone authorization separate and omit
it from basic sign-in. Preserve existing saved-history consent independently.

## Confirmed direction and open decisions

Replace the username/password user experience with WeChat sign-in. Retain the
existing FastAPI service and session model. Payment is a deferred product direction.
Owner-confirmed delivery scope:

- First delivery platforms: Mini Program and Android. Native iOS and Web follow
  later and are outside the first implementation.
- Paid items: physical goods and AI usage/membership. Approved pricing and
  fulfillment/refund rules are not yet supplied.
- The owner is unsure where to check account readiness. Current Mini Program
  subject/verification/filing, mobile application approval, merchant account and
  enabled standard/virtual payment products remain unknown. Request status,
  not secrets; inability to find a page is not proof that no account exists.

The client's latest owner-confirmed record, dated October 13, describes a personal
Mini Program without completed filing. That is historical evidence, not a fresh
platform check. Official direct-merchant Mini Program payment requires a supported
business subject, a verified Mini Program, merchant permissions and AppID binding.
Do not assume that a working preview AppID also permits payment. These cited
conditions concern ordinary merchant payment. AI digital purchases require a
separate current virtual-payment eligibility/product check; do not apply the
ordinary-merchant subject restriction as a universal ban on personal developers.
The official virtual-payment documentation could not be loaded by the research
tool; third-party reports do not establish this account's current eligibility,
supported APIs, rates or limits.

## Owner account-status lookup

Only Mini Program login configuration and, later, Android mobile-application
approval concern the current login work. Merchant/virtual-payment rows are deferred.

These are separate management systems. Sign in normally as the owner/admin;
the integration does not inspect authenticated dashboards. Credential inspection
requires separate owner permission and is limited to the authorized scope above.

| Check | Management entry and lookup | Report only |
| --- | --- | --- |
| Mini Program identity | [Public Platform](https://mp.weixin.qq.com/), select the existing app; Settings / Basic settings or Account information | Subject type, certification status and filing status |
| Mini Program AppID | Public Platform: Development and services -> Development management -> Development settings | Confirm the selected app is the existing project AppID; do not reveal/reset AppSecret |
| Android WeChat application | [Open Platform](https://open.weixin.qq.com/): Management center -> Mobile applications -> View/details | Whether Yihe Zhiyang exists, application review status, and WeChat login capability status |
| Ordinary payment merchant | [Merchant Platform](https://pay.weixin.qq.com/): Account center -> Merchant information | Whether an accessible merchant account exists; do not send financial or identity documents |
| Standard payment permissions | Merchant Platform: Product center -> JSAPI payment / APP payment; Account center -> Business scenario management | Enabled/pending/disabled permissions and whether the intended AppIDs are bound |
| AI digital payment | In the Mini Program dashboard, locate Virtual payment (it may be grouped under Payments and transactions); consult the official virtual-payment guide | Entry visible/absent, displayed eligibility and enabled/pending/not-enabled status |

Menu grouping can vary with role and dashboard revision. If login or an entry
is unavailable, record that exact state; do not treat it as a failed application.
The existing Android package is `site.linkwise.health`; the project already owns
its signing identity. A separate approved mobile-application AppID is required
for App WeChat login; do not reuse the Mini Program AppID.

## Inspected baseline before implementation

| Boundary | Current behavior | Required change |
| --- | --- | --- |
| Client `common/api.js` and Profile | Register/password login; opaque session restore | WeChat platform entry and the same validated session response |
| Backend `auth.py` and auth routes in `main.py` | Salted passwords, internal UUIDs, hashed seven-day sessions | Server-verified WeChat identity and passwordless account creation/linking |
| History, privacy and operator identity | Internal user IDs own records/grants | Preserve IDs and ownership during migration |
| Client Store | Static example products/prices and detail dialogs | Approved server-side offer, order and fulfillment boundary |
| Backend commerce | No orders, payment attempts or notifications | Durable owner-scoped orders and verified payment lifecycle |
| Native hosts | Android optional WeChat integration removed; iOS Core/File only | Add only required SDK modules/callbacks/configuration and rebuild |

## Stage 1: replace the sign-in entry (Mini Program local stage complete)

Mini Program code and offline verification are delivered above; configuration and
device verification remain. Android is deferred because the owner cannot currently
create the mobile application in Open Platform. Diagnose the exact displayed reason
when supplied, then integrate its separately approved AppID and native SDK.

1. Update `docs/api-contract.md` before implementing the chosen platform route.
2. Mini Program obtains a temporary WeChat code; the backend exchanges it with
   WeChat using server-held configuration, then issues the existing opaque session.
   Return neither AppSecret nor session_key to the client. Do not treat a
   client-supplied OpenID, nickname or avatar as authentication evidence.
3. Add a unique verified `(appid, openid)` identity mapping to an internal user ID.
   Design the schema migration for passwordless users explicitly; never assign
   a shared placeholder password. Preserve existing users and records.
4. Treat UnionID as optional and scoped to the associated Open Platform account.
   Define cross-platform linking explicitly; do not assume every client receives
   it, or merge existing accounts from display names.
5. Provide an explicit way to prove ownership of both an existing account and a
   WeChat identity before linking. Preserve the configured operator user ID.
   Switch off public password registration/login after the selected clients and
   account migration are ready; hiding a form alone does not retire the API.
6. App needs its own approved mobile application, SDK setup and signed-device QA.
   Web browser contexts need a separately chosen login flow. Do not reuse the
   Mini Program API or AppID indiscriminately across all clients.

Acceptance: first and repeat login; same-identity concurrent login without duplicate
accounts; invalid/reused code and provider failure; sanitized errors; unconfigured
fail-closed behavior; session restore/logout; account isolation; consent preservation;
existing-account/operator migration; bilingual rendered UI and emitted Mini Program
renderer. Use fake providers and temporary stores before a real-device login.

## Stage 2: implement the selected paid product (deferred by owner)

Both physical goods and AI access are required. Define the approved offers and
fulfillment first. Physical goods require address,
stock/shipping and refund handling; AI usage/membership requires entitlement
grant/consumption/expiry and refund rules. Do not promote example catalog prices
into chargeable offers or implement an assumed membership model.

Keep prices and totals authoritative on the backend, using integer CNY fen.
Persist an owner-scoped order before requesting prepayment. Use stable unique
merchant order numbers and idempotent state transitions; ambiguous network failure
requires status recovery, not a second order/charge. Select the approved payment
product per client and offer: ordinary Mini Program payment for approved physical
goods, separately eligible Mini Program virtual payment for AI purchases, and
approved Android App payment. Keep virtual-payment credentials, signing and
callback contracts distinct from ordinary APIv3 payment; do not route all offers
through one assumed prepayment API. Native iOS/Web payment is deferred.

For ordinary APIv3 payments, verify responses and callbacks using the configured
trusted WeChat payment public key/platform certificate. Validate the callback signature over the original
body, reject invalid/replayed input, decrypt authenticated content, and match
AppID, merchant, order, amount/currency and transaction identity. Repeated valid
notifications must acknowledge safely without duplicate fulfillment. Persist
payment state and a durable fulfillment decision atomically before acknowledging.
Recover delayed/missing notifications through verified order queries. Client SDK
success is a reason to refresh server status, never proof of payment.

The current public API depends on a local Mac and reverse SSH. Callback outages
must be recoverable through persistent orders and reconciliation. Do not present
the existing process supervision as payment availability certification.

For a future native iOS delivery selling AI access, evaluate Apple's digital-goods rules
for the intended storefront before selecting payment. Physical goods and digital
access have different rules. Do not promise that WeChat payment is usable for
every product on every platform.

Acceptance: server pricing; order ownership; duplicate create/callback handling;
tampered signature/body/amount/merchant rejection; cancellation; timeout/unknown
status recovery; delayed notifications; exactly-once fulfillment effects; refund
reconciliation and entitlement consequences where applicable; unavailable-config
failure; real-device approved payment/refund verification as a separate final gate.
Offline checks must not place live orders or move money.

## Configuration and execution boundaries

Keep provider credentials and signing material server-side in operator-configured
private storage; document names/paths only. The owner's scoped presence-only check
is recorded above; it does not authorize unrelated credential reads or edits.
Adding SDKs must preserve the client's final-artifact permission checks.
Preserve unrelated worktree changes, existing data, signing identity and services.
The updated API contract records delivered routes, migration behavior and limits.
Future Android/payment changes must update that contract before implementation.

## Primary references checked on 2026-10-15

- [DCloud sign-in API](https://uniapp.dcloud.net.cn/api/plugins/login.html)
- [DCloud supported user-selected avatar controls](https://uniapp.dcloud.net.cn/component/button)
- [Tencent CloudBase explanation of self-hosted identity exchange](https://cloudbase.cloud.tencent.com/blog/2026/06/08/wechat-miniprogram-ai-skill)
- [DCloud payment API and platform differences](https://uniapp.dcloud.io/api/plugins/payment.html)
- [WeChat Mini Program payment eligibility](https://pay.wechatpay.cn/doc/v3/merchant/4012791894)
- [WeChat payment preparation and AppID binding](https://pay.wechatpay.cn/doc/v3/merchant/4015459512)
- [WeChat account/AppID lookup paths](https://pay.wechatpay.cn/doc/v3/merchant/4013070756)
- [WeChat business-scenario management](https://pay.wechatpay.cn/doc/v3/merchant/4017312501)
- [DCloud Android/App WeChat login setup](https://uniapp.dcloud.net.cn/tutorial/app-oauth-weixin.html)
- [WeChat payment signing and verification](https://pay.wechatpay.cn/doc/v3/merchant/4012365342)
- [WeChat payment callbacks and order-query recovery](https://pay.wechatpay.cn/doc/v3/merchant/4012791902)
- [Apple payment review rules, sections 3.1.1 and 3.1.3](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase)

Official pointer requiring owner/backend confirmation (content unavailable to
the research tool, not used as verified eligibility evidence):
[WeChat personal-subject virtual-payment guide](https://developers.weixin.qq.com/miniprogram/dev/platform-capabilities/business-capabilities/virtual-payment/person.html).
