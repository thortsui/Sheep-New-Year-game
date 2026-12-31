// index.html 的 modulepreload 清單要和實際載入的程式檔一致：少一個就變慢，多一個就白下載。node tests/preload.mjs（--print 印出正確的清單）
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports, need = [], main = html.match(/<script type="module"[^>]*src="([^"]+)"/)[1];
const find = (from, v) => { if (v.startsWith('.')) return path.posix.join(path.posix.dirname(from), v); const k = Object.keys(map).filter(k => k === v || (k.endsWith('/') && v.startsWith(k))).sort((a, b) => b.length - a.length)[0]; if (!k) throw new Error(`${from} 載入了不認得的 ${v}`); return path.posix.normalize(map[k] + v.slice(k.length)); };
/** 只看一開始就會載入的（import … from、export … from、import '…'），動態 import() 不算 */
const walk = f => { if (need.includes(f)) return; need.push(f); const s = fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); for (const m of s.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[\w$*\s{},]*?\bfrom\s*)?(["'])([^"'\n]+)\1/g)) walk(find(f, m[2])); };
walk(path.posix.normalize(main)); need.shift();
if (process.argv.includes('--print')) { console.log(need.map(f => `<link rel="modulepreload" href="${f}">`).join('\n')); process.exit(); }
const have = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map(m => m[1]), less = need.filter(f => !have.includes(f)), more = have.filter((f, i) => !need.includes(f) || have.indexOf(f) !== i), late = have.length && html.indexOf('rel="modulepreload"') < html.indexOf('type="importmap"');
if (less.length) console.log('✗ 清單少了：' + less.join('、')); if (more.length) console.log('✗ 清單多了：' + more.join('、')); if (late) console.log('✗ importmap 要放在 modulepreload 前面，舊瀏覽器才認得'); const bad = less.length || more.length || late;
console.log(bad ? '預先載入清單不一致' : `預先載入清單一致，${have.length} 個檔案`); process.exit(bad ? 1 : 0);
