# SAWA Mini Market: Brand & Project Brief

Handoff from a Claude chat session (19 Nov 2026) to continue in Claude Code.
Read this whole file before making anything for SAWA mini market.

---

## 1. The business

| | |
|---|---|
| Name | **SAWA mini market** (Arabic: ميني ماركت SAWA). The logo reads "SAWA". |
| Owner | Nabih, who also runs the Peaxcel / Invocom digital agency. This is his own family business, not a client. |
| Type | Neighbourhood mini market / grocery in Lebanon |
| Location | حومين الفوقا – طريق عام عربصاليم (Houmine El Fawqa, Arabsalim main road) |
| WhatsApp (orders) | **81 982379**: on product and price posts and on the shop's product stickers. Use it by default. |
| WhatsApp (jobs post) | 71 313917: appeared only on the hiring post. |
| Slogan | **الجودة والتوفير اجتمعوا SAWA!** ("Quality and savings came together, SAWA!") |
| Language | Lebanese colloquial Arabic, right-to-left. English is secondary (small labels only). |

### Do not confuse with "Sawa 3D printing"
Nabih also owns **Sawa**, a 3D printing family business. It has a different identity: petroleum teal, the Montserrat font, and a ribbon wordmark. Never mix the two brands. This brief covers **only the mini market** (lime green and red, cart-wheel logo).

### What the shop sells (seen in the store walkthrough video)
- **Cold drinks:** Tropicana bottles and boxes, Pepsi, 7up, energy drinks (Dark Blue), water bottles, water packs
- **Snacks & chips:** Master, Doritos, Snips, Corn Pops and other bagged chips, Pringles
- **Fresh ready salads:** Olivea brand Caesar salad and Mexican salad boxes (Caesar sold at **$5**)
- **Chocolate & sweets:** Milka, Lulu biscuits, Chupa Chups, Smarties/Kinder, Clorets gum, kids' candy
- **Cleaning:** General (floor cleaner), Clorox, dish soaps, fabric softeners
- **Dairy & chilled:** Candia Candy'Up flavoured milk, jelly cups
- **Groceries & personal care:** canned goods, Colgate, Nivea

### Current constraints (owner's words)
- **Not available now:** homemade rakakat, sambousek, kibbeh, and vegetables. Old posts advertised homemade kibbeh nayyeh ($3.5) and rakakat ($4 a dozen), but **do not make posts for these.**
- **Available:** ready salads, plus all the shelf categories above.
- The owner **takes his own product photos**. He wants **reusable post templates and background layouts**, not AI-generated images.
- Never invent prices or products. Use placeholders like `[السعر]`, `[اسم المنتج]` and `[التاريخ]`.
- Marketing goal for video: show **full shelves / full coverage**. Never show empty or half-empty shelves.

---

## 2. Brand identity

### Logo
- Wordmark **SAWA**, stylised so it can read as "SAVVA". The **W is drawn as two Vs with shopping-cart wheels** under each V, and a thin cart-handle line runs over the top.
- Versions in use: **lime on light**, **white on lime**, **red** (sometimes), and a round white sticker that says "SAWA mini market" with the phone number.
- Files in `assets/logo/` (`sawa-logo-green.png`, `-white.png`, `-red.png`, transparent, about 1686×561). These were **extracted from existing posts**, so they are raster and a little soft. The original vector logo has been requested from the owner; swap it in when it arrives.
- Placement: **top-left** of posts (headline sits top-right because of RTL).

### Colours
| Token | Hex | Use |
|---|---|---|
| Lime (primary) | `#95BF1F` | Backgrounds, logo, check badges, bars |
| Deep green | `#173006` | Text on lime, dark scenes |
| Red | `#D7173A` | Price starbursts, CTA pills, highlight tags, phone number |
| Pink | `#F6B3C2` | Secondary swoosh layer, small decorative circles |
| Paper | `#F6F8F0` / `#F4F5F7` | Light backgrounds |
| Pale lime | `#F3F8E6` | Placeholder fills, chips |
| Ink | `#1E2A12` | Body text on white |
| Mid green | `#3F6A0A` / `#4F6B2A` | Secondary text |
| White | `#FFFFFF` | Wave, cards, borders |

**Contrast rule:** white text on lime fails contrast. On lime, use **deep green `#173006`** for text (white only for very large display words). White on red is fine.

### Typography
- **Cairo** (Google Fonts), weights 600–900, for both Arabic and Latin.
- Headlines 800/900, body 600/700. Prices in Cairo 900 with `direction:ltr` (e.g. `5$`).

### Graphic motifs (vectors in `assets/graphics/`)
- `dots-arc.svg`: white halftone dot arc radiating from the centre (signature element, top half of green posts)
- `wave-white.svg`: white wave splitting the lime top from a white bottom area (footer zone)
- `starburst.svg`: red 22-point price badge with a dashed white inner ring, rotated about -8°
- `swoosh-red.svg`: red and pink swoosh from the top-left corner (used on announcements and jobs)
- `pattern-geo.svg`: light grey 8-point-star line pattern, 120px tile (occasions, Ramadan)
- Extras: red or pink circles partly off-canvas, a diagonal lime band at the bottom, lanterns for Ramadan

### Layout conventions
- Sizes: **1080×1080** feed posts, **1080×1920** stories and reels.
- Logo top-left, headline top-right (RTL), product photo centre (white 10px border, about 44px radius, slight -3° rotation, soft shadow).
- Price starburst overlapping the photo corner.
- **Footer on every post:** location with a red pin on the right, WhatsApp icon and **81 982379** in red on the left, about 40px from the bottom.

### Voice and example copy (Lebanese dialect)
- صار فيكن تطلبوا أطيب السلطات
- الجودة والتوفير اجتمعوا SAWA!
- رفوفنا دايماً مليانة · تشكيلة كاملة لكل البيت
- متوفر دايماً · جديد عنا · وصل لعنا · عروض الويكند · لفترة محدودة
- اطلب عالواتساب · زورونا اليوم · للاستعلام زورونا أو تواصلوا على الرقم التالي
- Keep lines short, warm and value-led. No invented stats.

---

## 3. Work already done

### A. Post template canvas (Claude Design)
Live, editable: https://claude.ai/artifact/NCLv7snF2g7GtcWdvSV7QG
Source copies are in `templates/`. The `.dc.html` files use the Claude Design runtime (`support.js`, `<x-dc>`), so they don't render standalone. Read them as **exact layout specs** (positions, sizes, colours, copy). `templates/generate_templates.py` is the generator that wrote them. Asset paths have been rewritten to `../assets/...`.

| File | Purpose |
|---|---|
| `Main.dc.html` | Background 1: lime, dot arc, white wave, white logo, footer |
| `BG-Red-Swoosh.dc.html` | Background 2: light grey with red/pink swoosh |
| `BG-Pattern.dc.html` | Background 3: white geo pattern, lime diagonal band, red circle |
| `Price-Spotlight.dc.html` | Product + price (classic salad-post style) |
| `Discount.dc.html` | Red background, big `30%`, old price struck out, new price pill, round photo |
| `New-Product.dc.html` | "جديد عنا" tag + product name + photo + price badge |
| `Weekend-Offers.dc.html` | 2×2 grid of product cards with prices (promotions) |
| `Event-Occasion.dc.html` | Greeting or event with date and time chips |
| `Announcement.dc.html` | Hiring or news, based on the job post |
| `Story-Offer.dc.html` | 1080×1920 story with WhatsApp CTA pill |

### B. Promo reel (HTML motion piece)
Live: https://claude.ai/artifact/LWDtrjYYTuVcX2k16j9y1Y. Source: `reel/index.html` + `reel/media/`. It runs standalone in a browser.

- 33 s, 1080×1920, message: **"رفوفنا دايماً مليانة"** (our shelves are always full)
- Timeline:
  - 0–3.0 s: intro dot burst, logo, "ميني ماركت", "كل شي بتحتاجو تحت سقف واحد"
  - 3.0–6.4 s: hook. Scrolling photo columns, "رفوفنا دايماً مليانة" + check
  - 6.4–24.4 s: six categories, 3 s each: cold drinks, snacks & chips, fresh salads (the only live video clip), chocolate & sweets, cleaning, dairy & groceries. Each has a main card with a Ken Burns zoom, two mini cards, a "متوفر دايماً" stamp and an AR title with an EN chip.
  - 24.4–28.6 s: finale. "تغطية كاملة · ولا رف فاضي", a 4×5 tile grid with checks, a "امتلاء الرفوف" bar counting to 100%
  - 28.6–33 s: outro. Logo, "زورونا اليوم", location, red WhatsApp CTA
  - Red / white / lime brand wipe (with logo) between scenes
- Deterministic engine: `window.__reel.seek(t)` renders any frame, ready for frame-accurate MP4 export.
- No music yet; the owner may send a track.

### C. Source footage notes (owner's store walkthrough)
- Original: `1001613462.mp4`, 478×850, about 216 s, about 27.6 fps, phone footage. **Heavy motion blur**, and a **TECNO POVA watermark bottom-left** (crop the bottom 62px). The file is not in this package; ask the owner for it.
- Sharpest moments (seconds): Candy'Up milk 2.9 · jelly 5.3 · Caesar salad 9.6 (steady clip 9.0–10.9) · Mexican salad 12.3 · Olivea box 14.4 · 7up/Pepsi 20.8 · blue cans 25.5 · Tropicana bottles 27.4 · Tropicana boxes 28.8 · chips 33.4 / 34.0 / 36.2 / 38.4 · Colgate/Nivea 65.2 · Clorox 76.7 · dish soaps 79.1 · General 81.1 / 83.0 · canned 97.0 · water packs 103.4 · biscuit shelves 123.3 / 124.7 (dense only at the bottom; top rows are sparse, so crop) · Smarties 200.8 · Chupa Chups 203.9 · Lulu + Milka 207.2 · Lulu/Pringles 210.0 · Clorets 213.5
- Avoid: wide shots of the biscuit and cereal area (visible gaps), and the empty top of the dairy fridge.
- `scripts/analyze.py`: per-frame sharpness (Laplacian variance) and motion scores
- `scripts/enhance.py`: crop watermark → light NL-means denoise → Lanczos upscale to 1080 wide → CLAHE → two-radius unsharp → +15% saturation and slight warmth
- `scripts/shots.py`: Playwright screenshots of the reel at given times, using `__reel.seek`
- Salad clip pipeline (ffmpeg): `crop=478:788:0:0,hqdn3d=2:2:3:3,scale=1080:-2:flags=lanczos,unsharp=5:5:0.8:5:5:0,eq=contrast=1.05:saturation=1.15,setpts=PTS/0.7,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:vsbmc=1`

---

## 4. Open items / next steps
1. **Export the reel to MP4** after the owner approves the HTML: Playwright → `__reel.seek(t)` per frame at 30 fps → JPEG q92 → ffmpeg libx264 `-crf 18 -preset veryfast -pix_fmt yuv420p`, then add music with `-c:v copy` if a track is supplied.
2. **Replace the logo** with the original vector file when the owner sends it.
3. Confirm the phone numbers: 81 982379 for orders, 71 313917 only for jobs (assumed).
4. Content ideas that fit the current stock: weekly offers (Weekend-Offers template), the salad of the day, new arrivals, holiday greetings (Christmas and New Year in December; the next Ramadan is around Feb 2027), and cold drinks.
5. **Reshoot tips for better video:** move very slowly or hold 3 s on each shelf, all lights on, phone stabilised, landscape or vertical consistently, no watermark.

## 5. Rules for any new SAWA output
- RTL Arabic first, Lebanese dialect, Cairo font, brand colours above.
- Logo top-left, footer with location and **81 982379** on every post.
- Never invent prices, products or stats. Use placeholders.
- Never show empty shelves.
- Never use Sawa 3D printing styling (teal, Montserrat).
- Owner photos go into the templates. AI images only if explicitly asked.
