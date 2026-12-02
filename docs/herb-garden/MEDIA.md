# Herb-garden artwork delivery (2.1.3)

The image/audio audit covers the entire uploaded Mini Program, including every
subpackage. Keep the conservative 200,000-byte gate and the separate 2 MiB
main/subpackage gates. Never relax the audit or disguise media as encoded code.

| Image | Unchanged bytes | Dimensions | SHA-256 |
| --- | ---: | --- | --- |
| garden.jpg | 521801 | 1024 x 1536 | 32d6a0c4d016ea89aef50cf76c2b3eaef26f791d9b21dfa6e7339a0c9ba1bd9e |
| sprites.png | 840666 | 768 x 768 RGBA | dd6510ac7750451503075bcbf65678068bad40b107bb9eb38a72fede732ec516 |

The source is `demos/hello-cross-platform/pages/herb-garden/assets/`. Platform
conditional imports bundle identical bytes on Android/Web and omit both files
from WeChat. The WeChat public URLs are on the existing allowlisted HTTPS origin:
`https://health.linkwise.site/app-assets/herb-garden/<stem>-<sha256>.<extension>`.
No new service or port is needed. The existing cloud Caddy public-art handler
serves these exact paths after deployment; arbitrary paths remain 404.

`artwork-cache.js` coalesces parallel downloads, checks HTTP 200, exact byte size,
decoded dimensions and type, then saves to `wx.env.USER_DATA_PATH/<filename>`.
It sends no account/auth/health/game data. Saved valid public images work offline;
the first offline visit has labels and a retry affordance, not cached HD images.
If persistent storage is full, the valid temporary file can render this session.
Individual failures do not discard another valid image; later retries remain
available. Image decode errors invalidate only the named public artwork file.

`wechat_package.py` counts ALL media and replaces the preview from a fresh export;
overlay copying must not retain retired artwork. The original private DevTools
preferences and an external rollback copy are retained. Existing product sources
and the game's snake-order land rules are byte-identical to the scope baseline.

Cloud activation: `python3 games/herb-garden/deploy-artwork.py --apply` from an
authorized Mac terminal. It uses the existing SSH identity without copying or
printing it. The remote installer rejects unexpected live handler changes,
verifies immutable image hashes, validates the candidate in Caddy's managed
environment, keeps a handler backup and rolls back routing after reload failure.
It never changes the main Caddyfile or restarts the business API. Public checks
cover the new assets, previous clinic portrait, unknown-path 404 and API health.
Use `--check` for subsequent read-only verification. Receipts explicitly separate
installation and public verification; a blocked SSH connection is not deployment.

On 2026-11-23 the local 2.1.3 package has 199492 image/audio bytes, main 1196582
bytes, game 96242 bytes. The native DevTools fresh preview is 1369 KB. After the
fresh preview and rescan its panel says `小程序表现良好，未发现代码质量问题`.
The native scanner can retain old package-size results until preview recompiles;
reopen the project and rescan the new preview instead of changing audit settings.
The cloud SSH step was blocked by this session's environment and remains pending.

## Scene integration assets,2.1.9

The two original files remain byte-identical and their public routes remain
served for older clients. Three new versioned assets are added: world.jpg
(1024x1536), icons.png (768x768 RGBA,2x2 isolated padded cells), and ground.jpg
(768x384, two natural soil textures). Exact byte counts and SHA256 values are
in the game artwork-manifest.json. Full source bitmaps are retained in the
project; generated PNG originals remain under generated_images.

APK/H5 bundle the new images. WeChat continues to omit all game bitmaps from
the uploaded package and uses the same public cache, format/dimension/size
checks and retry behavior. Complete package media remains199492 bytes; no
bytes are hidden in code, no audit limit is relaxed and no unrelated media is
recompressed. The updated installer preserves the exact old2-route handler
while adding the3 new routes, with an explicit legacy-upgrade test.

Production image update remains blocked: SSH connection was rejected before
any remote write. Do not call the new-world Mini Program visuals production
verified until apply-scene-update.sh succeeds and public checks pass. Local
H5 visual QA and the self-contained APK can show all new artwork independently.

## 2.2.0 status correction

The owner's current phone screenshot and the original WeChat simulator now
render the expanded world, ground atlas and all distinct UI icons. The previous
2.1.9 SSH/publication blocker is historical. This release changes no artwork
bytes and requires no image publication. The aggregate media gate remains
199492 bytes/25 files. Only the new game-economy backend activation is pending.

## 2.2.1 current status

All artwork bytes remain unchanged and load in the original WeChat project.
The prior2.2.0 economy backend update is now active (revision2), so its pending
activation statement above is historical. This UI-only release requires no
image publication or backend restart. The media gate remains199492 bytes.
