# Art direction and provenance

Original generated artwork was commissioned for this game on 2026-11-23.
The supplied screenshots inform the pastoral farming genre and interaction
layout. Their game logos, characters, interface graphics and branded assets
are not copied into the new game.

## Garden scene

Current direction (2.1.1): casual illustrated Chinese isometric farm matching
its reference layout, outlined trees and thatched pharmacy at upper left,
clinic at lower left, turquoise stream and rocks at the edge. A clear grassy
center receives the actual connected 3 x 4 isometric land controls. No beds,
UI, labels or characters are baked into the background. Plants stand directly
on land with compact harvest bubbles, rather than individual white cards.
The earlier separated symmetrical courtyard layout is retired at the owner's
request. Further changes should preserve the reference's connected farmland.

Current original: `generated_images/exec-9ede22d1-eb30-43b9-be15-c2019629a541.png`,
1024 x 1536. Production: `pages/herb-garden/assets/garden.jpg`, JPEG quality 82.
Earlier original `exec-fff80b6d-cd7e-4c19-bf72-443955ab6077.png` is retained only
as source history. JPEG replaces the packaged WebP for device compatibility.

## Plant and workshop atlas

Direction: a transparent, evenly spaced 4 x 4 atlas of botanical game icons in
the same painted style; each item stays entirely in its own square. Row one:
mint, purple perilla, chrysanthemum, hawthorn. Row two: goji, licorice,
astragalus, atractylodes. Row three: Poria fungus starter/log, fangfeng,
ophiopogon, schisandra. Row four: ginseng, medicine pot, mortar, harvest basket.
No lettering, numerals or UI frames. Illustrations are not identification aids.

Original: `generated_images/exec-e6b07e78-5a4e-4282-be22-43d8162c6cdf.png`,
1254 x 1254 RGBA. Production: `pages/herb-garden/assets/sprites.png`,
resampled to 768 x 768 with alpha preserved. `GardenSprite.vue` uses real local
image elements on all platforms, with explicit pixel sizes and crop offsets.
Android/Web use a bundled import; WeChat uses validated persistent public art.
Image failures raise a visible retry control, and
a short label remains available if the atlas fails. No CSS image backgrounds
or percent-size atlas crops are required. HD images are deliberately absent
from the Mini Program package to satisfy its aggregate 200K media audit.
The game also reuses the existing
small visitor icon without altering the shared original.

Art is owned by the game; no new game artwork enters the original
WeChat main package. Original PNGs are retained for future authorized edits.
# Pharmacy painted UI atlases,2.2.5

The two owner screenshots define the pharmacy production and product-picker
surfaces. Generated real raster atlases provide blue cloth/vines/wooden frames
and amber cards/buttons/hanging tabs/selection cells/standard control marks.
pharmacy-panels.png is1536x1024 RGBA, with two768px-wide frames;
pharmacy-controls.png is1254x1254 RGBA,4x4 cells. GardenPharmacyArt uses measured
crop bounds rather than CSS drawings. UI copy, counts and actions remain live.
The five existing game artwork files are unchanged. The immutable artwork
manifest records exact sizes, dimensions and hashes. WeChat uses the existing
validated public cache; App/H5 bundle the files. Publication is pending; the
source artwork is not evidence that its public routes have been activated.

