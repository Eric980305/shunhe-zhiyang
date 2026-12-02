# Herb Garden API v1

## Pharmacy task controls,2.2.5 candidate

The workshop capability adds cancel:"unfinished-refund" while preserving all
revision1 queue fields and the30-unit append cap. Existing clients may ignore
the added field. Updated clients guard cancellation when it is absent.

cancel_job uses the existing authenticated actions endpoint with count1 and a
job ID owned by that account. Stop the logical same-medicine queue: retain all
completed/collected work, return only unfinished units' original ingredients
and2 coins/unit, and keep completed unclaimed outputs available for collection.
Do not grant output/XP on cancellation. A completed task cannot be refunded.
The mutation, refund, log and UUID idempotency record share the existing SQLite
transaction, including legacy parallel batches. No schema migration is needed.

The reviewed update is backend-updates/2.2.5. Source preparation is not proof
of production activation; see verification/2.2.5/backend-activation/activation.json.

Username alias follow-up (2026-11-24): the default mount opens the existing
data/auth.sqlite3 in read-only mode and resolves only username by garden owner
ID. Every state/list/visit alias and future victim theft log uses 药友-username.
Nickname and stored legacy hash aliases do not override the account username.
Existing garden rows need no migration or owner sign-in. Missing accounts use
药友-未命名; no account ID/hash/phone is exposed. Existing historical log text
is retained. Response fields, commands and economy rules stay unchanged.
The two-file reviewed package is backend-updates/2.2.4-username; existing clients
need no rebuild. See verification/username-alias/result.json for activation status.

Mount inside the existing wellness API; no new production listener or port.
The host's `current_user` authenticates every player endpoint. The callback is
verified against the ad provider signature instead. This extension does not
read consultation messages, health profiles or the learning notebook.

| Method | Path after `/api/v1/herb-garden` | Contract |
| --- | --- | --- |
| GET | `/state` | Independent server-authoritative garden, server clock and public ad capability |
| POST | `/actions` | UUID command plus one validated action; atomic transaction and idempotent replay |
| GET | `/rules` | Public non-private land rules and snake unlock order |
| GET | `/shop-rules` | Public tools, purchase-limit and auto-plant capabilities |
| GET | `/neighbors` | Only opted-in gardens, public aliases and crop availability; no account IDs or bags |
| POST | `/ad-challenges` | Five-minute nonce bound to the signed-in account; unavailable without configured ads |
| GET | `/ad-status/{nonce}` | Only that account can confirm whether its nonce was rewarded |
| GET | `/ad-callback` | uni-ad signed server callback; unique transaction and nonce prevent duplicate credit |

Example command: `{"id":"<UUID>","action":{"type":"plant","item":"bohe","plot":1}}`.
Allowed actions: plant, plant_all, harvest, harvest_all, buy, reserve, unreserve,
sell, produce, collect, collect_all, order, upgrade, public, steal, buy_tool, use_tool. Client times,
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

## Land rules revision 2 (client 2.1.2)

`GET /api/v1/herb-garden/rules` is public and returns only the non-private land
contract. Authenticated state and command responses also include `land`.
The snake order is `[0,1,2,5,4,3,6,7,8,11,10,9]`; cumulative plot counts are
3 initially, 5 at level 3, 8 at level 6 and 12 at level 10. Physical IDs and the
saved-state schema remain unchanged. Harvesting existing crops does not require
that the plot still meets the new replanting threshold. New planting and land
upgrades wait for matching server rules, while other existing game actions work.

## Shop rules revision2 (client2.2.0)

Public `GET /api/v1/herb-garden/shop-rules` and authenticated state/action/replay
responses return `{revision:2,tools:[...],purchaseLimit:"affordable-coins",
autoPlant:"owned-seed-price-desc"}`. No player inventory is exposed publicly.

`buy` and `buy_tool` accept a strictly positive safe integer count. The maximum
is floor(current server coins / catalog unit price), without the former30-unit
purchase cap. The server checks unlocks and affordability inside the transaction;
failed or racing purchases cannot overdraw the wallet. Quantity controls and
quotes are previews; explicit confirmation sends exactly one UUID command.
Uncertain outcomes freeze controls and retry the same UUID, never a new purchase.
Other batch actions, including `sell`, `reserve` and `produce`, retain count1–30.
Existing protected reserves remain protected during sales.

`plant_all` needs no selected item. It sorts owned, unlocked crop seedlings by
`seedPrice` descending (catalog order breaks ties), then fills empty unlocked
plots in the existing snake order. A supplied legacy item is ignored. Exhaust
more expensive stock before moving to cheaper stock, stop when stock/land runs
out, and never buy seeds automatically. Existing crops and currency are unchanged.
An empty operation fails without a state mutation. Timers and yield still come
from the same catalog as individual planting.

`use_tool` accepts count1 plus a physical plot or job ID. `compost` costs10 and
removes up to30000ms from one growing plot; empty/ripe targets are rejected.
`work_token` costs16 and advances an unfinished job by up to30000ms, retaining
batch output and already collected products. Validate target and stock before
consuming one tool. Version1 saves still accept an optional empty tools bag.

New clients require matching revision2 capabilities before online purchases or
one-click planting. Individual planting, harvesting and existing non-shop game
actions retain their old contracts. The two-file update changes only api.py and
store.py inside the existing game extension; no database migration, new listener,
account/consultation/LLM configuration or catalog changes are needed.

As of client2.2.1, the prior2.2.0 update has been activated by the owner. Live
shop-rules match revision2 and both formal game files match the reviewed after
hashes. The2.2.1 field/plus/hint refinement changes no API, server code, database
or economy rules and needs no backend reload. Historical activation evidence
remains under verification/2.2.0; current state is verified in2.2.1/result.json.


## Same-medicine workshop queues (2.2.3)

The existing public shop-rules response adds a workshop object:
{revision:1, queue:"same-item-sequential", collection:"completed-units",
maxWorkstations:6, maxAppend:30}. Previous shop revision2, purchases and planting
contracts remain. New clients require this capability before online produce.

produce still accepts1–30 units per command and charges only the new quantities.
It appends to the latest finishing record of that medicine, retaining partial
work. For a finished record, startedAt becomes now minus its previous duration
before increasing count; expired idle time cannot credit newly appended units.
Distinct medicines occupy stations. Existing medicine appends bypass the full
station check but still validate all materials/fees and safe aggregate counts.

collect through any record ID collects completed unclaimed products of that
medicine across its legacy records. collect_all handles every medicine. Keep
fully collected legacy records while any record of that medicine remains, then
remove the complete group. Preserve raw legacy clocks and IDs; no schema/save
version changes. Server transactions, command UUID replay and rollback remain.
Clients group legacy records read-only for one card and derive fractional total
work, next-unit completion and final completion from the underlying records.

The reviewed store.py-only deployment payload is backend-updates/2.2.3. Current
activation state must be read from verification/2.2.3; prepared code is not proof
that the production service has reloaded it.


## Public neighbor scenes and global crop claims (2.2.4)

shop-rules adds neighbors={revision:1,visit:"garden-scene",
theft:"global-once-per-crop",units:1,energy:20}. Existing shop/workshop contracts
remain. New clients require this capability before entering or stealing through
the new scene flow. Previous2.2.3 workshop activation is confirmed active.

GET /api/v1/herb-garden/neighbors/{garden_id} requires the host's existing
authentication and mutual public opt-in, and rejects self visits. garden_id is
a UUID. Return garden{id,alias,level,plots}, serverNow and neighborRules. The12
plot projections contain only index,crop,cropId,plantedAt,readyAt,harvestLeft,
stolen,status and canSteal. Status is empty/growing/mature/stolen. Never expose
owner IDs, inventory, balances, jobs, reservations or private logs. Visiting is
read-only for the target and does not debit energy or grant stock.

Existing neighbors response shape remains id/alias/level/active plots; add the
public status/stolen fields. A global indexed theft lookup or reduced yield
marks a crop stolen for EVERY visitor. No old audit rows are removed, including
legacy duplicate history. The non-unique crop_id index preserves such history.

steal still uses the existing actions endpoint with target garden UUID, physical
plot index and exact cropId. Require count1, mutual opt-in, energy20, a current
mature planted crop, no historical claim for that cropId, and owner remainder
at least ceil(yield*.8). Use actual0–11 plot indices instead of comparing index
to the number of unlocked plots; planted legacy crops remain eligible. Query,
energy/inventory updates, victim decrement/log/revision and audit insertion are
one BEGIN IMMEDIATE transaction. Competing visitors have one winner; failures
consume nothing. UUID replay remains idempotent. Harvest/replant creates a new
cropId, so old commands cannot steal the new crop and old claims cannot block it.

The reviewed two-file deployment is backend-updates/2.2.4. Runtime activation
requires live rule/hash confirmation; prepared source is not proof of reload.
