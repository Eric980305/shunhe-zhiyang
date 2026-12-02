# Shared UI icons

`uniicons.ttf` is the existing DCloud uni-icons 2.0.9 font already shipped with the garden, copied into the main package to avoid a main-to-subpackage dependency. Source: the installed HBuilderX official uni-ui sample (`uni_modules/uni-icons`).

`components/AppIcon.vue` pins the family on the actual icon text node, including Android English mode. Main native tab PNGs are rendered from the same official font at 81×81, using an indexed 16-level alpha palette; they are real icon-library glyphs, not Unicode substitutes. Learning uses a video-screen/play icon (81px native PNGs and matching CSS geometry); its retained source is `ops/ui-3.0.0/refinement-06/assets/video-icon.svg.txt`. Its 45px painted width is optically matched to the 45–46px neighboring glyphs; a shared 81px canvas alone is insufficient. The former headphones icon has been replaced. Other font icons include consultation `chatbubble` (U+E697), clinic `home` (U+E662), shop `shop` (U+E62F), profile `person` (U+E699).

Existing authored `static/clinic/herbs-atlas.jpg` and `static/heritage-sprig.png` are reused. Store specimen images are explicitly labelled botanical inspiration, not product photographs. No additional raster downloads are required for the new UI.
