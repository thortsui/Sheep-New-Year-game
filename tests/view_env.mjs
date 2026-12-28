// 畫面測試共用：本機伺服器、無頭 Chromium、截圖。playwright-core 裝在專案外：PW=<資料夾>；CHROME=<瀏覽器路徑，可省略>；OUT=<截圖資料夾，預設系統暫存>
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
export const need = createRequire(path.resolve(process.env.PW || '.', 'x.js')); const { chromium } = need('playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); export const OUT = process.env.OUT || path.join(os.tmpdir(), 'sheep-view'); fs.mkdirSync(OUT, { recursive: true });
const TYPE = { html: 'text/html;charset=utf-8', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', webp: 'image/webp', png: 'image/png', json: 'application/json', glb: 'model/gltf-binary' };
export const sizes = [[844, 390], [390, 844]];
/** 開一頁。done() 關掉並回傳主控台的錯誤與警告 */
export async function open({ w, h, query = '' }) {
  const srv = http.createServer((q, r) => { let u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u.endsWith('/')) u += 'index.html'; fs.readFile(path.join(root, u), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPE[u.split('.').pop()] || 'application/octet-stream' }); r.end(e ? '' : b); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const exe = process.env.CHROME;
  const b = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : [] });
  const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1.5 }), p = await c.newPage(), bad = [], tag = `${w}x${h}`;
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) bad.push(m.text().slice(0, 300)); }); p.on('pageerror', e => bad.push(e.stack.slice(0, 400))); await p.addInitScript(() => { window.SHEEP_TEST = {}; });
  await p.goto(`http://127.0.0.1:${srv.address().port}/?debug&q=2${query}`); await p.waitForFunction('window.sheep&&sheep.ready', null, { timeout: 60000 });
  const file = n => path.join(OUT, `${tag}_${n}.png`); return { p, c, tag, file, shot: n => p.screenshot({ path: file(n) }), ms: t => p.waitForTimeout(t), done: async () => { await b.close(); srv.close(); return bad; } };
}
/** 可見的按鈕、輸入框有沒有超出畫面 */
export const outside = p => p.evaluate(() => [...document.querySelectorAll('button,input')].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest('#plist') && !e.closest('.tbl') && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map(e => e.id || e.textContent));
export function finish(name, fails) { for (const f of fails) console.log('✗', f); console.log(name + (fails.length ? '失敗' : '通過'), '截圖：' + OUT); process.exit(fails.length ? 1 : 0); }
