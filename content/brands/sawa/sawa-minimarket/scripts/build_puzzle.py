"""SAWA 9-post puzzle feed: one 3240x4320 canvas (3x3 tiles of 1080x1440, Instagram 3:4), cut into 9 posts.
Run from sawa-minimarket/:  python -I -X utf8 scripts/build_puzzle.py
Render from content/:       node brands/sawa/sawa-minimarket/scripts/render-puzzle.mjs
Posting order: post 1 lands bottom-right ... post 9 lands top-left (Instagram puts the newest first)."""
import math, os

A = '/brands/sawa/sawa-minimarket/assets'
P = '/brands/sawa/sawa-minimarket/posts/_photos'
HERE = os.path.dirname(os.path.abspath(__file__))
TW, TH = 1080, 1440
W, H = TW * 3, TH * 3
LOGO_IN = f'<img src="{A}/logo/sawa-logo-full.png" alt="SAWA" style="height:1.15em;vertical-align:-0.3em;margin:0 4px">'

# posting order -> (row, col)
CELL = {1: (2, 2), 2: (2, 1), 3: (2, 0), 4: (1, 2), 5: (1, 1), 6: (1, 0), 7: (0, 2), 8: (0, 1), 9: (0, 0)}

# n, kicker (red), headline (owner), supporting line (owner), photo
POSTS = [
    (1, 'ميني ماركت', f'أهلاً فيكن بـ{LOGO_IN}!', 'كل شي بتحتاجوه للبيت ولليوميات تحت سقف واحد.', 'p01-shop-inside.jpg'),
    (2, 'مشروبات باردة', 'انتعاش طول وقت!', 'تشكيلة من المشروبات الباردة والمنعشة.', 'p02-fridge.jpg'),
    (3, 'شيبس وسناكات', 'لكل وقت... في شي طيّب!', 'تشكيلة من الشيبس والسناكات المفضّلة عندكن.', 'p03-chips.jpg'),
    (4, 'سلطات طازة', 'بدكن وجبة خفيفة؟', 'سلطات Olivea، سيزر ومكسيكية، جاهزة لتستمتعوا فيها.', 'p04-salads.jpg'),
    (5, 'كل شي تحت سقف واحد', 'تشكيلة كاملة لكل البيت!', 'من المشروبات والسناكات، للمواد الغذائية ومستلزمات البيت.', None),
    (6, 'تنظيف وعناية بالبيت', 'كل بيت بلاقو طلبه!', 'مستلزمات التنظيف والعناية بالبيت، بتلاقوها عنا.', 'p06-cleaning.jpg'),
    (7, 'مواد غذائية وعناية شخصية', 'كل احتياجاتك!', 'مواد غذائية، عناية شخصية ومستلزمات أساسية.', 'p07-essentials.jpg'),
    (8, 'شوكولا وحلويات', 'حلاوة بتفرّح كل الأوقات!', 'شوكولا، بسكويت وحلويات من ماركات بتحبوها.', 'p05-sweets.jpg'),
    (9, 'زورونا', 'ناطرين زيارتكن!', 'الجودة والتوفير اجتمعوا <span class="ltr">SAWA</span>!', 'p09-entrance.jpg'),
]

def layout(r, c):
    """Checkerboard: 'A' = text top + photo bottom, 'B' = photo top + text bottom."""
    return 'B' if c == 1 else 'A'

CY = {'A': 960, 'B': 500}   # photo-circle centre (tile coords) per layout

def band_center(r, x):
    """Soft wave that starts high on the left and flows down to the right, the same direction in every row."""
    ph = [0.6, 2.4, 4.2][r]
    return r * TH + 680 + 150 * (x / W) + 22 * math.sin(2 * math.pi * x / 1500 + ph)

def _norm_pts(r, d):
    out = []
    for x in range(-120, W + 121, 10):
        y = band_center(r, x)
        dy = (band_center(r, x + 1) - band_center(r, x - 1)) / 2
        n = math.hypot(1, dy)
        out.append((x - dy / n * d, y + d / n))
    return out

HALF = 108          # half thickness of the lime ribbon
GAP, PINK = 34, 13  # pink line: gap above the ribbon and its width

def band_path(r):
    top = _norm_pts(r, -HALF)
    bot = _norm_pts(r, HALF)[::-1]
    return 'M' + ' L'.join(f'{x:.0f},{y:.0f}' for x, y in top + bot) + 'Z'

def band_line(r, off=None):
    pts = _norm_pts(r, -(HALF + GAP + PINK / 2))
    return 'M' + ' L'.join(f'{x:.0f},{y:.0f}' for x, y in pts)

def vine_path(X, ph):
    pts = [(X + 30 * math.sin(2 * math.pi * y / 720 + ph), y) for y in range(-20, H + 21, 20)]
    return 'M' + ' L'.join(f'{x:.1f},{y:.0f}' for x, y in pts)

def leaf(x, y, rot, s=1.0, fill='#95BF1F'):
    return (f'<g transform="translate({x},{y}) rotate({rot}) scale({s})">'
            f'<path d="M0,0 C18,-26 58,-30 84,0 C58,30 18,26 0,0Z" fill="{fill}"/>'
            f'<path d="M4,0 L74,0" stroke="#173006" stroke-width="3" stroke-linecap="round"/></g>')

def svg_layer():
    out = [f'<svg class="layer" width="{W}" height="{H}" viewBox="0 0 {W} {H}">']
    for r in range(3):
        out.append(f'<path d="{band_path(r)}" fill="#95BF1F"/>')
        out.append(f'<path d="{band_line(r)}" fill="none" stroke="#F6B3C2" stroke-width="{PINK}" stroke-linecap="round"/>')
    for X, ph in ((TW, 0.4), (TW * 2, 2.2)):
        out.append(f'<path d="{vine_path(X, ph)}" fill="none" stroke="#173006" stroke-width="7" stroke-linecap="round" opacity=".8"/>')
        for i, y in enumerate((300, 1180, 1700, 2600, 3100, 4000)):
            x = X + 30 * math.sin(2 * math.pi * y / 720 + ph)
            out.append(leaf(x, y, -35 if i % 2 else 215, 0.9, '#95BF1F' if i % 3 else '#173006'))
    # red dots on the four inner corners (each one shared by 4 tiles)
    for x in (TW, TW * 2):
        for y in (TH, TH * 2):
            out.append(f'<circle cx="{x}" cy="{y}" r="58" fill="#D7173A"/><circle cx="{x}" cy="{y}" r="26" fill="#fff"/>')
    # soft pink circles on the outer edge
    for cx, cy, rr in ((0, 2050, 120), (W, 640, 110), (W, 3500, 90), (0, 3700, 70)):
        out.append(f'<circle cx="{cx}" cy="{cy}" r="{rr}" fill="#F6B3C2"/>')
    out.append('</svg>')
    return '\n'.join(out)

PHONE = ('<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#D7173A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">'
         '<path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.5-4.3A8.5 8.5 0 1 1 20.5 11.6z"/>'
         '<path d="M9.2 8.4c.2 3.2 3 6 6.3 6.3l1-1.5-1.9-1-.9.8a4.6 4.6 0 0 1-2.4-2.4l.8-.9-1-1.9z"/></svg>')
PIN = '<svg width="30" height="30" viewBox="0 0 24 24" fill="#D7173A"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>'

def find_photo(name):
    """The owner's photo for this slot: same base name, any of .jpg/.jpeg/.png/.webp (newest wins)."""
    d = os.path.join(HERE, '..', 'posts', '_photos')
    base = os.path.splitext(name)[0]
    hits = [f for f in os.listdir(d) if os.path.splitext(f)[0] == base and os.path.splitext(f)[1].lower() in ('.jpg', '.jpeg', '.png', '.webp')]
    return max(hits, key=lambda f: os.path.getmtime(os.path.join(d, f))) if hits else None

def tile(n, kicker, head, sub, photo):
    r, c = CELL[n]
    x0, y0 = c * TW, r * TH
    ringrot = [20, 140, 260, 60, 0, 200, 320, 100, 230][n - 1]
    L = layout(r, c)
    ARC_RED, ARC_PINK = 380, 330
    cy = CY[L]
    txt_top = 70 if L == 'A' else 905
    if photo is None:
        circle = f'<div class="disc logo-disc"><img src="{A}/logo/sawa-logo-full.png" alt="SAWA mini market"></div>'
    elif find_photo(photo):
        circle = f'<div class="disc"><img src="{P}/{find_photo(photo)}" alt=""></div>'
    else:
        circle = (f'<div class="disc ph"><svg width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#95BF1F" stroke-width="1.6">'
                  f'<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="4"/><path d="M8 6l1.5-2h5L16 6"/></svg>'
                  f'<div>{photo}</div></div>')
    extra = f'<div class="loc">{PIN}<span>حومين الفوقا – طريق عام عربصاليم</span></div>' if n == 9 else ''
    foot_logo = '' if photo is None else f'<img class="flogo" src="{A}/logo/sawa-logo-full.png" alt="SAWA">'
    return f'''
  <!-- POST {n} · row {r + 1} col {c + 1}{' · photo: ' + photo if photo else ''} -->
  <section class="tile {L}" style="left:{x0}px;top:{y0}px" data-post="{n}">
    <div class="txt" style="top:{txt_top}px">
      <div class="kick">{kicker}</div>
      <div class="head fit2">{head}</div>
      <div class="sub">{sub}</div>{extra}
    </div>
    <svg class="arc" style="top:{cy - 400}px;transform:rotate({ringrot}deg)" width="800" height="800" viewBox="0 0 800 800">
      <circle cx="400" cy="400" r="352" fill="none" stroke="#D7173A" stroke-width="18" stroke-linecap="round" stroke-dasharray="{ARC_RED} 9999" pathLength="1000"/>
      <circle cx="400" cy="400" r="384" fill="none" stroke="#F6B3C2" stroke-width="10" stroke-linecap="round" stroke-dasharray="{ARC_PINK} 9999" pathLength="1000"/>
    </svg>
    <div class="dwrap" style="top:{cy - 320}px">{circle}</div>
    <div class="foot">{foot_logo}<div class="ph-n">{PHONE}<span>81 982379</span></div></div>
  </section>'''

HTML = f'''<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>SAWA · puzzle feed (9 posts)</title>
<link rel="stylesheet" href="{A}/sawa.css">
<style>
  body {{ margin: 0; background: #ddd; }}
  .canvas {{ position: relative; width: {W}px; height: {H}px; overflow: hidden; background: #F7F8F1;
    font-family: 'Cairo', sans-serif; direction: rtl; color: var(--deep); }}
  .layer {{ position: absolute; inset: 0; }}
  .halftone {{ position: absolute; opacity: .9; }}
  .tile {{ position: absolute; width: {TW}px; height: {TH}px; }}
  .txt {{ position: absolute; left: 90px; right: 90px; height: 385px; display: flex; flex-direction: column;
    align-items: center; justify-content: center; text-align: center; gap: 4px; z-index: 5; }}
  .kick {{ font-size: 40px; font-weight: 800; color: #111; }}
  .head {{ font-size: 92px; font-weight: 1000; line-height: 1.28; color: var(--red); text-wrap: balance; margin-bottom: 8px; }}
  .sub {{ font-size: 37px; font-weight: 600; line-height: 1.45; color: #3B4A2C; max-width: 860px; text-wrap: balance; margin-top: 22px; }}
  .loc {{ display: flex; align-items: center; gap: 8px; font-size: 30px; font-weight: 700; color: var(--ink); margin-top: 6px; }}
  .dwrap {{ position: absolute; left: 220px; width: 640px; height: 640px; }}
  .disc {{ position: absolute; inset: 0; border-radius: 50%; overflow: hidden;
    border: 16px solid #fff; box-shadow: 0 30px 50px rgba(23,48,6,.28); background: #fff; }}
  .disc img {{ width: 100%; height: 100%; object-fit: cover; }}
  .disc.ph {{ background: #F3F8E6; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
    font-size: 28px; font-weight: 700; color: #3F6A0A; direction: ltr; }}
  .logo-disc {{ display: flex; align-items: center; justify-content: center; }}
  .logo-disc img {{ width: 500px; height: auto; object-fit: contain; }}
  .arc {{ position: absolute; left: 140px; }}
  .foot {{ position: absolute; left: 90px; right: 90px; top: 1318px; height: 60px; }}
  .flogo {{ position: absolute; right: 0; top: 0; height: 58px; width: auto; }}
  .ph-n {{ position: absolute; left: 0; top: 8px; display: flex; align-items: center; gap: 10px; font-size: 32px; font-weight: 900; color: var(--deep); direction: ltr; }}
</style>
</head>
<body>
<div class="canvas">
{svg_layer()}
  <img class="halftone" src="{A}/graphics/dots-arc.svg" alt="" style="left:{TW + 90}px;top:{TH + 150}px;width:900px;height:483px;opacity:.6">
{''.join(tile(*p) for p in POSTS)}
</div>
<script>
  // headline: at most 2 lines, shrink until it fits
  document.fonts.ready.then(() => {{ for (const el of document.querySelectorAll('.fit2')) {{
    let fs = parseFloat(getComputedStyle(el).fontSize);
    const lh = () => parseFloat(getComputedStyle(el).lineHeight);
    while (el.offsetHeight > lh() * 2.05 && fs > 54) {{ fs -= 2; el.style.fontSize = fs + 'px'; }}
  }} document.body.dataset.ready = 1; }});
</script>
</body>
</html>
'''
out = os.path.join(HERE, '..', 'posts', 'PUZZLE', 'source')
os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'puzzle.html'), 'w', encoding='utf-8').write(HTML)
print('built', os.path.normpath(os.path.join(out, 'puzzle.html')))
