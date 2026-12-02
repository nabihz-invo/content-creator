"""Writes the IT-05 slides into source/. Run: python build.py"""
from pathlib import Path

OUT = Path(__file__).parent / "source"
OUT.mkdir(exist_ok=True)

HEAD = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{t}</title><link rel="stylesheet" href="/brands/iteam/assets/brand/post.css"><style>{css}</style></head><body><div class="post dark grid">'
LOGO = '<div class="head"><img class="logo" src="/brands/iteam/assets/brand/logo/logo-full-reverse.png" alt="iTeamExperts"><span class="tag">Custom CRM</span></div>'
END = '</div></body></html>'
ARROW = '<svg class="ic" viewBox="0 0 24 24" style="width:28px;height:28px"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'


def foot(n):
    right = f'<span class="swipe">Swipe {ARROW}</span>' if n == 1 else f'<span class="count">{n} / 5</span>'
    return f'<div class="foot"><span><b>iteamexperts.com</b> · @iteamexpert</span>{right}</div>'


def ic(paths, size=None):
    st = f' style="width:{size}px;height:{size}px"' if size else ''
    return f'<svg class="ic" viewBox="0 0 24 24"{st}>{paths}</svg>'


CRM = '<path d="M4 6h7v12H4zM13 6h7v5h-7zM13 13h7v5h-7z"/>'
DOC = '<path d="M6 4h9l4 4v12H6z"/><path d="M14 4v5h5M9 13h6M9 16.5h6"/>'
CHECK = '<path d="M20 7L10 17l-5-5"/>'
PEOPLE = '<path d="M17 20v-2a3 3 0 00-3-3H7a3 3 0 00-3 3v2"/><circle cx="10.5" cy="8" r="3.2"/><path d="M19 11h3M20.5 9.5v3"/>'
TIME = '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'
CHAT = '<path d="M20 12a8 8 0 01-11.8 7L4 20l1-4.2A8 8 0 1120 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>'
FILTER = '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>'
SHEET = '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 10h16M4 15h16M10 4v16"/>'

BODY = '.body{flex:1;display:flex;flex-direction:column;justify-content:center;gap:var(--s6)}'

slides = {}

slides[1] = (BODY.replace('gap:var(--s6)', '') + """
.photo{height:560px;margin-top:var(--s6);border:2px solid var(--rule-dark)}
.photo img{object-position:50% 90%}
.h-l{font-size:80px}""", f"""
<div class="photo"><img src="/brands/iteam/assets/images/final/IT-IMG-03.jpg" alt=""></div>
<div class="body"><h1 class="h-l">Your pipeline lives in a spreadsheet and <span class="accent">three WhatsApp groups.</span></h1></div>""")

slides[2] = (BODY + """
.rows{display:flex;flex-direction:column;gap:var(--s3)}
.card{display:flex;align-items:center;gap:var(--s4)}
.card svg{width:60px;height:60px;flex:none}
.card h3{font-family:var(--display);font-weight:600;font-size:44px;line-height:1.2;color:var(--white)}""", f"""
<div class="body">
<h2 class="h-l">What it costs you.</h2>
<div class="rows">
<div class="card lead-card">{ic(CHAT)}<h3>Quotes lost in chats.</h3></div>
<div class="card">{ic(PEOPLE)}<h3>Nobody knows who followed up.</h3></div>
<div class="card">{ic(TIME)}<h3>The manager asks for the numbers every Monday.</h3></div>
</div></div>""")


def stage(name, icon, cls=''):
    return f'<div class="stage{cls}">{ic(icon)}<span>{name}</span><i></i><i class="s"></i><i></i></div>'


slides[3] = (BODY + """
.h-l{font-size:84px}
.pipe{display:grid;grid-template-columns:repeat(4,1fr);gap:var(--s3)}
.stage{background:var(--ink-2);border:2px solid var(--rule-dark);border-top:6px solid var(--ink-3);border-radius:3px;padding:var(--s3);display:flex;flex-direction:column;gap:14px;position:relative;min-height:300px}
.stage::after{content:"";position:absolute;top:58px;right:-26px;width:24px;height:2px;background:var(--signal)}
.stage:last-child::after{display:none}
.stage.won{border-top-color:var(--signal)}
.stage svg{width:44px;height:44px}
.stage span{font-family:var(--display);font-size:30px;font-weight:600;color:var(--white);margin-bottom:8px}
.stage i{display:block;height:28px;border-radius:3px;background:var(--ink-3);border:1px solid var(--rule-dark)}
.stage i.s{width:70%}
.note{font-size:32px;color:var(--on-dark-muted)}""", f"""
<div class="body">
<div class="eyebrow">What we build</div>
<h2 class="h-l">Pipelines, quotes<br>and approvals<br><span class="accent">in one place.</span></h2>
<div class="pipe">{stage('Lead', FILTER)}{stage('Quote', DOC)}{stage('Approval', CHECK)}{stage('Won', CRM, ' won')}</div>
<p class="note">Every deal, quote and follow-up in one record, with one owner.</p>
</div>""")

slides[4] = (BODY + """
.h-l{font-size:88px}
.ticks{list-style:none;display:flex;flex-direction:column;gap:var(--s3)}
.ticks li{font-family:var(--display);font-size:42px;font-weight:500;color:var(--white);padding-left:56px;position:relative}
.ticks li::before{content:"";position:absolute;left:0;top:28px;width:32px;height:6px;background:var(--signal)}
.for{font-family:var(--display);font-size:22px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--on-dark-muted);margin-bottom:var(--s3)}""", """
<div class="body">
<h2 class="h-l">Built to your pipeline, <span class="accent">not a template&rsquo;s.</span></h2>
<ul class="ticks"><li>Role-based access</li><li>Audit trail on every change</li><li>WhatsApp and email threading</li></ul>
<div><div class="for">Built for</div><ul class="chips"><li>Tenders</li><li>Projects</li><li>Service contracts</li><li>Distributors</li></ul></div>
</div>""")

slides[5] = (BODY.replace('--s6', '--s8') + """
.h-l{font-size:70px;white-space:nowrap}
.mig{display:grid;grid-template-columns:1fr 120px 1fr;align-items:center}
.src{display:flex;flex-direction:column;gap:var(--s2)}
.box{background:var(--ink-2);border:2px solid var(--rule-dark);border-radius:3px;padding:var(--s3);font-family:var(--display);font-size:32px;font-weight:600;color:var(--on-dark);display:flex;align-items:center;gap:16px}
.box svg{width:40px;height:40px}
.arrow{display:flex;justify-content:center}
.arrow svg{width:72px;height:72px}
.dest{background:var(--ink-2);border:2px solid var(--rule-dark);border-top:6px solid var(--signal);border-radius:3px;padding:var(--s4);font-family:var(--display);font-size:38px;font-weight:600;line-height:1.2;color:var(--white);display:flex;flex-direction:column;gap:16px}
.dest svg{width:56px;height:56px}
.cta{display:inline-flex;align-self:flex-start;background:var(--signal);color:var(--ink);font-family:var(--display);font-weight:600;font-size:32px;padding:22px 40px;border-radius:3px}""", f"""
<div class="body">
<h2 class="h-l">Moving from spreadsheets<br>or HubSpot?<br><span class="accent">We migrate it.</span></h2>
<div class="mig">
 <div class="src"><div class="box">{ic(SHEET)}Spreadsheets</div><div class="box">{ic(CRM)}HubSpot</div></div>
 <div class="arrow">{ic('<path d="M5 12h14M13 6l6 6-6 6"/>')}</div>
 <div class="dest">{ic(CRM)}Your CRM, built around how you sell</div>
</div>
<span class="cta">Start a project &middot; iteamexperts.com</span>
</div>""")

for n, (css, body) in slides.items():
    html = HEAD.format(t=f'IT-05-0{n}', css=css) + LOGO + body + foot(n) + END
    (OUT / f'IT-05-0{n}.html').write_text(html, encoding='utf-8')
print('wrote', len(slides), 'slides')
