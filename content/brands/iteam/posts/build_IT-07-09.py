"""Writes the source HTML for IT-07, IT-08 and IT-09. Run: python build_IT-07-09.py"""
from pathlib import Path

HERE = Path(__file__).parent
CSS_LINK = '<link rel="stylesheet" href="/brands/iteam/assets/brand/post.css">'
IMG = '/brands/iteam/assets/images/final/'
ARROW = '<svg class="ic" viewBox="0 0 24 24" style="width:28px;height:28px{st}"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'


def page(title, css, cls, tag, dark, body, right):
    logo = 'logo-full-reverse.png' if dark else 'logo-full.png'
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>{CSS_LINK}'
            f'<style>{css}</style></head><body><div class="post {cls}">'
            f'<div class="head"><img class="logo" src="/brands/iteam/assets/brand/logo/{logo}" alt="iTeamExperts"><span class="tag">{tag}</span></div>'
            f'{body}<div class="foot"><span><b>iteamexperts.com</b> · @iteamexpert</span>{right}</div></div></body></html>')


def ic(paths, cls=''):
    return f'<svg class="ic {cls}" viewBox="0 0 24 24">{paths}</svg>'


def write(folder, name, html):
    d = HERE / folder / 'source'
    d.mkdir(parents=True, exist_ok=True)
    (d / name).write_text(html, encoding='utf-8')


PHONE = '<span>+961 78 763729</span>'
SWIPE_LIGHT = f'<span class="swipe">Swipe {ARROW.format(st=";stroke:var(--brand)")}</span>'

# ---------- IT-07 Smart websites (static, dark) ----------
write('IT-07_smart-websites', 'IT-07.html', page('IT-07 A website that answers on its own', """
.photo{height:470px;margin-top:var(--s6);border:2px solid var(--rule-dark)}
.photo img{object-position:50% 35%}
.body{flex:1;display:flex;flex-direction:column;justify-content:center;gap:var(--s3)}
.h-l{font-size:84px;white-space:nowrap}
.lead{font-size:30px;max-width:56ch}
.ticks{list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:16px var(--s3);margin-top:var(--s1)}
.ticks li{font-family:var(--display);font-size:24px;white-space:nowrap;font-weight:500;color:var(--white);padding-left:40px;position:relative;line-height:1.3}
.ticks li::before{content:"";position:absolute;left:0;top:16px;width:24px;height:5px;background:var(--signal)}
""", 'dark grid', 'Smart websites', True, f"""
<div class="photo"><img src="{IMG}IT-IMG-05.jpg" alt=""></div>
<div class="body">
<h1 class="h-l">A website that<br><span class="accent">answers on its own.</span></h1>
<p class="lead">Fast, measurable sites with a built-in assistant that captures and qualifies leads at any hour.</p>
<ul class="ticks"><li>Sites and landing pages</li><li>AI assistant and lead capture</li><li>Arabic and English, RTL ready</li><li>Conversion tracking</li></ul>
</div>""", PHONE))

# ---------- IT-08 Lead generation (carousel, light) ----------
FILTER = '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'
SEND = '<path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>'
CHECK = '<path d="M20 7L10 17l-5-5"/>'
CAL = '<rect x="3" y="5" width="18" height="16" rx="1.5"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3"/>'
STEPS = [
    ('Build the list', FILTER, 'Target accounts in your sectors and markets, each with the right person to talk to.'),
    ('Reach out', SEND, 'Outbound sequences written for each segment. Short, specific, no mass blasts.'),
    ('Qualify', CHECK, 'Inbound leads from your site, WhatsApp and outreach replies, qualified the moment they arrive.'),
    ('Book', CAL, 'Qualified meetings land straight in your CRM, with the context attached.'),
]
NAMES = ['Build', 'Reach out', 'Qualify', 'Book']


def strip(active):
    cells = ''.join(
        f'<div class="st{" on" if i == active else ""}"><b>0{i + 1}</b><span>{n}</span></div>' for i, n in enumerate(NAMES))
    return f'<div class="strip">{cells}</div>'


STRIP_CSS = """
.strip{display:grid;grid-template-columns:repeat(4,1fr);gap:var(--s2)}
.st{background:var(--white);border:2px solid var(--rule);border-top:6px solid var(--rule);border-radius:3px;padding:var(--s2) var(--s3)}
.st b{display:block;font-family:var(--display);font-size:20px;font-weight:600;color:var(--muted)}
.st span{font-family:var(--display);font-size:26px;font-weight:600;color:var(--muted)}
.st.on,.strip.all .st:first-child{border-top-color:var(--signal)}
.st.on b,.strip.all .st b{color:var(--brand)} .st.on span,.strip.all .st span{color:var(--ink)}
"""

write('IT-08_lead-generation', 'IT-08-01.html', page('IT-08-01', """
.post{padding-bottom:0}
.body{display:flex;flex-direction:column;gap:var(--s3);margin-top:var(--s8)}
.h-l{font-size:74px;white-space:nowrap}
.bleed{position:absolute;left:0;right:0;top:600px;bottom:112px;z-index:0}
.bleed img{width:100%;height:100%;object-fit:cover;object-position:50% 80%;display:block}
.bleed::before{content:"";position:absolute;left:0;right:0;top:0;height:6px;background:var(--signal)}
.foot{background:var(--paper);margin-left:-80px;margin-right:-80px;padding:0 80px;border-top:0}
""", '', 'Lead generation', False, f"""
<div class="body">
<h1 class="h-l">Qualified conversations,<br><span class="mark">not scraped lists.</span></h1></div>
<div class="bleed"><img src="{IMG}IT-IMG-06.jpg" alt=""></div>""", SWIPE_LIGHT))

for i, (title, icon, text) in enumerate(STEPS):
    n = i + 2
    write('IT-08_lead-generation', f'IT-08-0{n}.html', page(f'IT-08-0{n}', STRIP_CSS + """
.body{flex:1;display:flex;flex-direction:column;justify-content:center;gap:var(--s4)}
.top{display:flex;align-items:flex-end;justify-content:space-between}
.num{font-family:var(--display);font-weight:600;font-size:200px;line-height:.85;color:var(--brand);letter-spacing:-.04em}
.tile{width:140px;height:140px;background:var(--white);border:2px solid var(--rule);border-top:6px solid var(--signal);border-radius:3px;display:flex;align-items:center;justify-content:center}
.tile svg{width:68px;height:68px;stroke-width:1.6}
.h-l{font-size:104px}
.txt{font-size:38px;line-height:1.45;color:var(--body);max-width:32ch;border-left:6px solid var(--signal);padding-left:var(--s4)}
.strip{margin-top:var(--s4)}
""", '', 'Lead generation', False, f"""
<div class="body">
<div class="top"><div class="num">0{i + 1}</div><div class="tile">{ic(icon, 'ink')}</div></div>
<h2 class="h-l">{title}</h2>
<p class="txt">{text}</p>
{strip(i)}
</div>""", f'<span class="count">{n} / 5</span>'))

# ---------- IT-09 Social media content (static, dark) ----------
write('IT-09_social-content', 'IT-09.html', page('IT-09 Posting is not the hard part', """
.photo{height:380px;margin-top:var(--s6);border:2px solid var(--rule-dark)}
.photo img{object-position:50% 78%}
.body{flex:1;display:flex;flex-direction:column;justify-content:center;gap:var(--s3)}
.h-l{font-size:66px;white-space:nowrap}
.lead{font-size:30px;max-width:56ch}
.row{display:flex;flex-direction:column;align-items:flex-start;gap:var(--s3);margin-top:var(--s1)}
.chips li{font-size:24px;padding:10px 22px}
.cta{background:var(--signal);color:var(--ink);font-family:var(--display);font-weight:600;font-size:28px;padding:20px 32px;border-radius:3px;white-space:nowrap}
""", 'dark grid', 'Social media content', True, f"""
<div class="photo"><img src="{IMG}IT-IMG-07.jpg" alt=""></div>
<div class="body">
<h1 class="h-l">Posting isn&rsquo;t the hard part.<br><span class="accent">Deciding what&rsquo;s<br>worth posting is.</span></h1>
<p class="lead">Monthly plans by topic, carousels, reel scripts and captions in Arabic and English, scheduled and reviewed every month.</p>
<div class="row"><ul class="chips"><li>Plan</li><li>Produce</li><li>Schedule</li></ul><span class="cta">Tell us what&rsquo;s slowing you down</span></div>
</div>""", PHONE))

print('wrote IT-07, IT-08 (5 slides), IT-09')
