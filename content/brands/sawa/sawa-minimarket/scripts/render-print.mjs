// Render a SAWA print page (e.g. the A3 flyer) to a print PDF and a 300 dpi PNG.
// Usage (from content/):  node brands/sawa/sawa-minimarket/scripts/render-print.mjs <page.html> [--mm 297x420]
// Output: <post>/final/<name>.pdf and <post>/final/<name>_300dpi.png
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../../..');               // content/
const { chromium } = await import(pathToFileURL(path.join(ROOT, 'studio/node_modules/playwright/index.mjs')).href);
const args = process.argv.slice(2);
const file = path.resolve(args[0]);
const mm = (args[args.indexOf('--mm') + 1] && args.includes('--mm') ? args[args.indexOf('--mm') + 1] : '297x420').split('x').map(Number);
const pxW = Math.round(mm[0] / 25.4 * 96), pxH = Math.round(mm[1] / 25.4 * 96);
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/${path.relative(ROOT, file).split(path.sep).join('/')}`;
const postDir = path.basename(path.dirname(file)) === 'source' ? path.dirname(path.dirname(file)) : path.dirname(file);
const outDir = path.join(postDir, 'final'); fs.mkdirSync(outDir, { recursive: true });
const name = path.basename(file, '.html');
const browser = await chromium.launch();
const scale = 300 / 96;
const page = await browser.newPage({ viewport: { width: pxW, height: pxH }, deviceScaleFactor: scale });
await page.goto(url, { waitUntil: 'networkidle' }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
await page.screenshot({ path: path.join(outDir, `${name}_300dpi.png`), clip: { x: 0, y: 0, width: pxW, height: pxH } });
await page.pdf({ path: path.join(outDir, `${name}.pdf`), width: `${mm[0]}mm`, height: `${mm[1]}mm`, printBackground: true, pageRanges: '1' });
const prev = await browser.newPage({ viewport: { width: pxW, height: pxH } });
await prev.goto(url, { waitUntil: 'networkidle' }); await prev.evaluate(() => document.fonts.ready);
fs.mkdirSync(path.join(postDir, 'preview'), { recursive: true });
await prev.screenshot({ path: path.join(postDir, 'preview', `${name}.png`) });
await browser.close(); srv.close();
console.log('wrote', path.relative(ROOT, outDir), `${name}.pdf + ${name}_300dpi.png (${Math.round(pxW*scale)}x${Math.round(pxH*scale)})`);
