// Captures the SAWA reel (brands/sawa/sawa-minimarket/reel/index.html) to MP4 via its window.__reel.seek(t),
// so AGP-09 can play it as the "after". Usage (from content/): node agency-partner/tools/capture-sawa-reel.mjs [from] [to] [scale]
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const req = createRequire(path.join(ROOT, 'studio/package.json'));
const { chromium } = req('playwright');
let ff = 'ffmpeg'; try { ff = req('ffmpeg-static'); } catch { }

const [from = 0, to = 33, scale = 0.5] = process.argv.slice(2).map(Number);
const FPS = 30, OUT = path.join(ROOT, 'agency-partner/assets/media/sawa-reel.mp4');
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: scale });
await page.goto(`http://127.0.0.1:${srv.address().port}/brands/sawa/sawa-minimarket/reel/index.html`, { waitUntil: 'networkidle' });
await page.addStyleTag({ content: 'body{margin:0;overflow:hidden} #frame{position:fixed!important;left:0!important;top:0!important;width:1080px!important;height:1920px!important} #stage{transform:none!important;border-radius:0!important;box-shadow:none!important} body>*:not(#frame){display:none!important}' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(800);

const proc = spawn(ff, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=540:960', '-c:v', 'libx264', '-crf', '22', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT], { stdio: ['pipe', 'ignore', 'pipe'] });
let err = ''; proc.stderr.on('data', d => err += d);
const stage = await page.$('#stage');
const n = Math.round((to - from) * FPS);
for (let i = 0; i < n; i++) {
  const t = from + i / FPS;
  await page.evaluate(t => new Promise(res => {
    window.__reel.seek(t);
    const vids = [...document.querySelectorAll('#stage video')].filter(v => v.seeking);
    if (!vids.length) return requestAnimationFrame(() => res());
    let left = vids.length; vids.forEach(v => v.addEventListener('seeked', () => { if (--left === 0) requestAnimationFrame(() => res()); }, { once: true }));
    setTimeout(res, 400);
  }), t);
  proc.stdin.write(await stage.screenshot({ type: 'jpeg', quality: 90 }));
  if (i % 150 === 0) console.log('frame', i, '/', n);
}
proc.stdin.end();
await new Promise((res, rej) => proc.on('close', c => c === 0 ? res() : rej(new Error(err.slice(-1500)))));
await browser.close(); srv.close();
console.log('wrote', path.relative(ROOT, OUT));
