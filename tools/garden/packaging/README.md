# WeChat icon font

The two `*-icons-mini.ttf` files are TrueType subsets of the existing DCloud uni-icons2.0.9
font, with AppIcon's21and GardenActionIcon's11code points (28unique). They are5340and2516bytes respectively.
Original full fonts and source components remain untouched. The WeChat staging
step alone replaces both copies, preserving every glyph outline, hinting program
and horizontal metric. App/H5/iOS/Android retain the original complete font.

Regenerate with fontTools pyftsubset (glyph names retained; all layout features),
then run `ops/wechat-errors-3.0.38/verify-icon-font.py` under a Python environment
with fontTools. The pinned manifest checks both original hashes and the exact
current map before staging, so adding an icon requires a reviewed regeneration.
Source/provenance remains `mobile/assets/ui/README.md`.
