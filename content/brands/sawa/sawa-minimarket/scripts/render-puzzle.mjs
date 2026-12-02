// Render the SAWA puzzle canvas and cut it into 9 Instagram posts (1080x1440, 3:4).
// Usage (from content/): node brands/sawa/sawa-minimarket/scripts/render-puzzle.mjs
// Output: posts/PUZZLE/final/post-01.png … post-09.png (post-01 = bottom-right = publish first)
//         posts/PUZZLE/preview/grid.png (how the profile grid looks, with Instagram-like gaps)
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../../..');
const { chromium } = await import(pathToFileURL(path.join(ROOT, 'studio/node_modules/playwright/index.mjs')).href);
const TW = 1080, TH = 1440;
const CELL = { 1: [2, 2], 2: [2, 1], 3: [2, 0], 4: [1, 2], 5: [1, 1], 6: [1, 0], 7: [0, 2], 8: [0, 1], 9: [0, 0] };
const post = path.join(here, '..', 'posts', 'PUZZLE');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/${path.relative(ROOT, path.join(post, 'source', 'puzzle.html')).split(path.sep).join('/')}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: TW * 3, height: TH * 3 } });
await page.goto(url, { waitUntil: 'networkidle' }); await page.evaluate(() => document.fonts.ready); await page.waitForSelector('body[data-ready]'); await page.waitForTimeout(300);
fs.mkdirSync(path.join(post, 'final'), { recursive: true }); fs.mkdirSync(path.join(post, 'preview'), { recursive: true });
for (const [n, [r, c]] of Object.entries(CELL)) {
  await page.screenshot({ path: path.join(post, 'final', `post-0${n}.png`), clip: { x: c * TW, y: r * TH, width: TW, height: TH } });
}
// grid preview: draw the 9 tiles small with 6px gaps, like the profile grid
const g = await browser.newPage({ viewport: { width: 3 * 360 + 12, height: 3 * 480 + 12 } });
const imgs = Object.entries(CELL).map(([n, [r, c]]) =>
  `<img src="data:image/png;base64,${fs.readFileSync(path.join(post, 'final', `post-0${n}.png`)).toString('base64')}" style="position:absolute;left:${c * 366}px;top:${r * 486}px;width:360px;height:480px">`).join('');
await g.setContent(`<body style="margin:0;background:#fff;position:relative">${imgs}</body>`);
await g.screenshot({ path: path.join(post, 'preview', 'grid.png') });
await browser.close(); srv.close();
console.log('wrote posts/PUZZLE/final/post-01..09.png + preview/grid.png');
