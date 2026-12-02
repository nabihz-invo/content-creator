// Builds the AGP series source pages (no brand, no CTA, English, WhatsApp-ready 1080x1350).
// Usage (from content/):  node agency-partner/build.mjs   then render with studio/post/render.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LABEL = 'Content production for agencies';

const page = (body, { dark = false, count = '' } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<link rel="stylesheet" href="/agency-partner/assets/agp.css">
<style>${extraCss}</style></head>
<body><div class="post${dark ? ' dark' : ''}">
<div class="top"><span><span class="dot"></span>${LABEL}</span>${count ? `<span class="count">${count}</span>` : ''}</div>
${body}
</div></body></html>
`;
const cnt = (i, n) => `<b>${i}</b> / ${n}`;

const extraCss = `
.team { margin-top: 72px; display: grid; grid-template-columns: 170px 1fr; row-gap: 34px; align-items: center; }
.team .lbl { font-size: 22px; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
.team .cells { display: flex; gap: 14px; flex-wrap: wrap; }
.sq { width: 58px; height: 58px; border-radius: 12px; background: var(--ink); }
.sq.new { background: var(--accent); }
.pp { width: 58px; height: 58px; border-radius: 50%; border: 6px solid var(--ink); }
.chips { display: flex; gap: 16px; margin-top: 56px; }
.chip { padding: 18px 30px; border-radius: 999px; background: var(--ink-2); border: 2px solid var(--line-d); font-size: 28px; font-weight: 600; }
.chip i { font-style: normal; color: var(--accent); margin-right: 10px; }
.cal { margin-top: 60px; display: grid; grid-template-columns: repeat(7, 1fr); gap: 12px; }
.cal div { height: 64px; border-radius: 10px; border: 2px solid var(--line-d); }
.cal .t { background: var(--accent); border-color: var(--accent); }
.cal .f { background: var(--paper); border-color: var(--paper); }
.cal .m { background: var(--muted-d); border-color: var(--muted-d); }
.key { display: flex; gap: 36px; margin-top: 26px; font-size: 22px; color: var(--muted-d); letter-spacing: .06em; }
.key span::before { content: ''; display: inline-block; width: 18px; height: 18px; border-radius: 5px; margin-right: 12px; vertical-align: -2px; background: var(--c); }
.big-q { font-family: 'Fraunces', serif; font-size: 66px; line-height: 1.12; letter-spacing: -0.015em; padding: 34px 0; border-bottom: 2px solid var(--line-d); }
.big-q:first-child { border-top: 2px solid var(--line-d); }
.purpose { font-family: 'Fraunces', serif; font-style: italic; font-size: 96px; line-height: 1.05; color: var(--accent); margin-top: 64px; letter-spacing: -0.02em; }
.shot { display: block; border-radius: 14px; box-shadow: 0 18px 40px rgba(23,20,15,.22), 0 2px 6px rgba(23,20,15,.12); }
.fan { position: relative; height: 560px; margin-top: 70px; }
.fan .shot { position: absolute; width: 380px; top: 40px; }
.fan .a { left: 0; transform: rotate(-7deg); top: 70px; }
.fan .b { left: 254px; z-index: 2; top: 20px; }
.fan .c { left: 508px; transform: rotate(7deg); top: 70px; }
.g3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; margin-top: 48px; }
.g3 .shot { width: 100%; }
.tag { display: inline-block; margin-top: 30px; font-size: 22px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
.tag b { color: var(--accent); font-weight: 700; }
.ba { margin-top: 52px; display: grid; grid-template-columns: 1fr 400px; gap: 48px; align-items: center; }
.was { font-size: 22px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
.raw { font-size: 50px; color: var(--muted); text-decoration: line-through; text-decoration-color: var(--accent); text-decoration-thickness: 3px; margin: 14px 0 40px; }
.now { font-family: 'Fraunces', serif; font-weight: 600; font-size: 54px; line-height: 1.1; letter-spacing: -0.015em; margin-top: 14px; }
.ba .shot { width: 400px; }
`;

const img = (src, cls = '') => `<img class="shot ${cls}" src="${src}" alt="">`;
const IT = (id, n = 1) => `/brands/iteam/posts/${id}/final/slide-${String(n).padStart(2, '0')}.png`;
const ST = (dir, n = 1) => `/posts/${dir}/final/en/slide-${String(n).padStart(2, '0')}.png`;
const range = n => Array.from({ length: n }, (_, i) => i + 1);
const pair = (label, raw, line, shot) => `
  <div class="ba"><div>
    <div class="was">The service, as listed</div><div class="raw">${raw}</div>
    <div class="was" style="color:var(--accent)">The line we wrote</div><div class="now">${line}</div>
  </div>${img(shot)}</div>`;

const posts = {
  'AGP-01_behind-the-scenes': {
    'AGP-01': page(`
<div class="body">
  <div class="rule"></div>
  <h1>Your content production, handled <em>behind the&nbsp;scenes.</em></h1>
  <p class="sub">You manage the clients and the strategy. <strong>We plan, write, design and edit the content</strong>, ready for your team to review.</p>
</div>
<div class="strip">
  <span class="step">PLAN</span><span class="arrow">→</span>
  <span class="step">WRITE</span><span class="arrow">→</span>
  <span class="step">DESIGN</span><span class="arrow">→</span>
  <span class="step">EDIT</span><span class="arrow">→</span>
  <span class="step end">READY TO REVIEW</span>
</div>`, { dark: true }),
  },

  'AGP-02_more-clients-same-team': {
    'AGP-02-01': page(`
<div class="body">
  <h1>More clients.<br><em>Same team.</em></h1>
  <p class="sub">And more content to deliver every week.</p>
  <div class="team">
    <span class="lbl">Clients</span>
    <div class="cells">${'<span class="sq"></span>'.repeat(4)}${'<span class="sq new"></span>'.repeat(6)}</div>
    <span class="lbl">Team</span>
    <div class="cells">${'<span class="pp"></span>'.repeat(3)}</div>
  </div>
</div>`, { count: cnt(1, 4) }),
    'AGP-02-02': page(`
<div class="body">
  <div class="rule"></div>
  <h2>Every new client means more posts, more captions, <em>more designs.</em></h2>
</div>`, { count: cnt(2, 4) }),
    'AGP-02-03': page(`
<div class="body">
  <h2>Inside the team:</h2>
  <div class="rows">
    <div class="row"><span class="n">01</span>Planning takes hours.</div>
    <div class="row"><span class="n">02</span>Writing takes more.</div>
    <div class="row"><span class="n">03</span>Designers are queued up.</div>
    <div class="row"><span class="n">04</span>Videos wait for an editor.</div>
  </div>
</div>`, { count: cnt(3, 4) }),
    'AGP-02-04': page(`
<div class="body">
  <div class="rule"></div>
  <h2>More production capacity, <em>without more headcount.</em></h2>
  <p class="sub"><strong>We handle the content.</strong> Your team keeps the strategy, the creative direction and the clients.</p>
</div>`, { count: cnt(4, 4) }),
  },

  'AGP-03_post-with-a-plan': {
    'AGP-03-01': page(`
<div class="body">
  <div class="rule"></div>
  <h2 style="font-size:92px">Stop posting just to stay active.<br><em>Start posting with a&nbsp;plan.</em></h2>
</div>`, { dark: true, count: cnt(1, 4) }),
    'AGP-03-02': page(`
<div class="body">
  <div class="big-q">Not sure what to post?</div>
  <div class="big-q">Repeating the same ideas?</div>
  <div class="big-q">Struggling to stay consistent?</div>
</div>`, { dark: true, count: cnt(2, 4) }),
    'AGP-03-03': page(`
<div class="body">
  <h2 style="font-size:70px">We turn each client’s goals, ideas and audience into <em>a clear plan.</em></h2>
  <div class="cal">${['t','','f','','m','',''
    ,'','m','','t','','f',''
    ,'f','','t','','','m',''
    ,'','t','','f','m','',''].map(c => `<div class="${c}"></div>`).join('')}</div>
  <div class="key"><span style="--c:var(--accent)">Topics</span><span style="--c:var(--paper)">Formats</span><span style="--c:var(--muted-d)">Messages</span></div>
</div>`, { dark: true, count: cnt(3, 4) }),
    'AGP-03-04': page(`
<div class="body">
  <h2>A clear direction for every account.</h2>
  <div class="purpose">Every post has a purpose.</div>
</div>`, { dark: true, count: cnt(4, 4) }),
  },
};

Object.assign(posts, {
  'AGP-07_more-than-one-slide': {
    'AGP-07-01': page(`
<div class="body">
  <h2>Some stories deserve <em>more than one slide.</em></h2>
  <div class="fan">${img(ST('2026-11/IDEA-010_outgrown-your-spreadsheet'), 'a')}${img(IT('IT-03_diagnose-before-quote'), 'b')}${img(ST('2026-12/IDEA-189_one-order-journey'), 'c')}</div>
</div>`, { count: cnt(1, 4) }),
    'AGP-07-02': page(`
<div class="body">
  <h2 style="font-size:66px">A journey, <em>one step per slide.</em></h2>
  <div class="g3">${range(6).map(n => img(ST('2026-12/IDEA-189_one-order-journey', n))).join('')}</div>
  <span class="tag"><b>Sample</b> · inventory software · 6 slides</span>
</div>`, { count: cnt(2, 4) }),
    'AGP-07-03': page(`
<div class="body">
  <h2 style="font-size:66px">A method, <em>one stage per slide.</em></h2>
  <div class="g3">${range(6).map(n => img(IT('IT-03_diagnose-before-quote', n))).join('')}</div>
  <span class="tag"><b>Sample</b> · consulting agency · 6 slides</span>
</div>`, { count: cnt(3, 4) }),
    'AGP-07-04': page(`
<div class="body">
  <div class="rule"></div>
  <h2>Cover. Steps. <em>Close.</em></h2>
  <p class="sub">We decide what goes on each slide, so complex information stays <strong>easy to follow from the first swipe to the last.</strong></p>
</div>`, { count: cnt(4, 4) }),
  },

  'AGP-08_every-brand-has-a-voice': {
    'AGP-08-01': page(`
<div class="body">
  <div class="rule"></div>
  <h1>Every brand has a voice. <em>We make it clear.</em></h1>
  <p class="sub">Same service. Same facts. <strong>Words people actually stop for.</strong></p>
</div>`, { dark: true, count: cnt(1, 4) }),
    'AGP-08-02': page(`<div class="body">${pair('', 'Data analytics', 'Reporting is someone’s Thursday. Every Thursday.', IT('IT-06_reporting-thursday'))}</div>`, { count: cnt(2, 4) }),
    'AGP-08-03': page(`<div class="body">${pair('', 'Chatbots &amp; voicebots', 'Leads arrive at 9pm. You reply at 11am.', IT('IT-04_leads-at-9pm'))}</div>`, { count: cnt(3, 4) }),
    'AGP-08-04': page(`
<div class="body">
  <h2>A service name says what you sell.</h2>
  <div class="purpose" style="font-size:80px">A good line shows the customer their own problem.</div>
  <p class="sub">The voice stays the client’s. We make it clearer, sharper and ready to post.</p>
</div>`, { dark: true, count: cnt(4, 4) }),
  },
});

for (const [folder, pages] of Object.entries(posts)) {
  const dir = path.join(HERE, 'posts', folder, 'source');
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, html] of Object.entries(pages)) fs.writeFileSync(path.join(dir, name + '.html'), html);
  console.log('built', folder, Object.keys(pages).length, 'page(s)');
}
