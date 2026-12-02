# SAWA mini market: 9-post puzzle feed (v3, 1 Dec 2026)

**Format:** one 3×3 puzzle. The 9 posts are cut from one big image, so the full profile grid reads as one design,
and each post still works alone in the feed. Tiles are 1080×1440 (3:4, the profile-grid shape); text stays inside
the middle 1080×1350, so nothing important is lost if a post is shown at 4:5.
Build: `python -I -X utf8 scripts/build_puzzle.py` (from sawa-minimarket/), then
`node brands/sawa/sawa-minimarket/scripts/render-puzzle.mjs` (from content/) → `posts/PUZZLE/final/post-01..09.png` + `preview/grid.png`.

**Publish in order post-01 → post-09, with nothing posted in between.** Instagram puts the newest post top-left, so post-01 ends up bottom-right and post-09 top-left.

| Publish | Grid spot | Post |
|---|---|---|
| 1 | bottom right | Welcome |
| 2 | bottom middle | Cold drinks |
| 3 | bottom left | Snacks |
| 4 | middle right | Salads |
| 5 | centre | Everything under one roof (big logo, no photo) |
| 6 | middle left | Cleaning |
| 7 | top right | Everyday essentials |
| 8 | top middle | Chocolate & sweets |
| 9 | top left | Visit SAWA |

---

## Content (owner's plan, 30 Nov 2026)

Owner's content plan. No prices in these 9 posts, so nothing to invent. Style: the owner's own simple posts
(lime top + white bottom, dots arc, one main visual, red headline + one dark line, small footer with logo · location · 81 982379).
Format: 1080×1080 feed posts, Arabic only. Not linked to Supabase/CRM.

The A3 discount flyer (`FLYER-01_discount-a3`) is a separate print item, outside these 9.

| # | Post | Headline (red) | Supporting line (dark) | Visual | Photos to shoot |
|---|---|---|---|---|---|
| 01 | Welcome to SAWA | أهلاً فيكن بـ SAWA! | كل شي بتحتاجوه للبيت ولليوميات تحت سقف واحد. | Shop interior, full organised shelves | `p01-shop-inside.jpg`: wide, from the door, all lights on, the fullest aisle |
| 02 | Cold drinks | انتعاش طول وقت! | تشكيلة من المشروبات الباردة والمنعشة. | Pepsi, 7up, Tropicana… | `p02-fridge.jpg`: drinks fridge, door open, full rows, straight on |
| 03 | Snacks & chips | لكل وقت... في شي طيّب! | تشكيلة من الشيبس والسناكات المفضّلة عندكن. | Master, Doritos, Snips, Pringles | `p03-chips.jpg`: the chips shelf, close enough that the bags fill the frame |
| 04 | Fresh salads | بدكن وجبة خفيفة؟ | سلطات Olivea، سيزر ومكسيكية، جاهزة لتستمتعوا فيها. | Caesar + Mexican boxes | `p04-salads.jpg`: **both boxes together in one photo**, lids on, 30–45° from above |
| 05 | Chocolate & sweets | حلاوة بتفرّح كل الأوقات! | شوكولا، بسكويت وحلويات من ماركات بتحبوها. | Milka, Lulu, Kinder, Smarties, Chupa Chups | `p05-sweets.jpg`: the sweets shelf or the products arranged together on the counter |
| 06 | Cleaning & home | كل بيت بلاقو طلبه! | مستلزمات التنظيف والعناية بالبيت، بتلاقوها عنا. | Clorox, General, dish soap, softener | `p06-cleaning.jpg`: the cleaning shelf, front labels facing out |
| 07 | Everyday essentials | كل احتياجاتك! | مواد غذائية، عناية شخصية ومستلزمات أساسية. | Canned goods, Colgate, Nivea | `p07-essentials.jpg`: groceries + personal-care shelf |
| 08 | Everything under one roof | تشكيلة كاملة لكل البيت! | من المشروبات والسناكات، للمواد الغذائية ومستلزمات البيت. | Centre tile: big SAWA logo (no photo) | none |
| 09 | Visit SAWA | ناطرين زيارتكن! | الجودة والتوفير اجتمعوا SAWA! | Shop entrance + location + WhatsApp | `p09-entrance.jpg`: shop front in daylight, sign readable, no cars blocking |

## How to shoot
- One photo per post, so each one must be good: daylight or all lights on, phone held still, no flash, no hands, no watermark.
- Shelves: tidy and fill them first, labels facing forward, no empty gaps in the frame. Shoot straight on, not from an angle.
- Square or portrait, centred on the products.

## Notes on the content
- Post 04 shows two salads; keep it to ONE photo with both boxes, not two photos side by side.
- Post 08 is the centre tile: the logo, no photo.
- Posts 01 and 09 could look alike; 01 is inside the shop, 09 is the entrance outside.
- The earlier separate posts are replaced by the puzzle. Photos keep the same file names in `_photos/`; each photo is shown in a circle, so keep the products in the middle of the frame.
