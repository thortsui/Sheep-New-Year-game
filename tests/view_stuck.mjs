// 觸控漏掉「放開」時不會卡住：搖桿、拖曳瞄準。會實際模擬漏訊號，約 25 秒。PW=<playwright-core 資料夾> node tests/view_stuck.mjs
import { open, sizes, finish } from './view_env.mjs'; const fails = [];
const LOSE = ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel'];
/** 模擬手機漏送事件：window.lose 裡的事件在最前面就被吃掉，遊戲收不到 */
const init = () => { window.lose = []; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'touchend', 'touchcancel']) window.addEventListener(n, e => { if (window.lose.includes(n)) e.stopImmediatePropagation(); }, true); };
/** s＝搖桿中心、s2＝搖桿區裡另一點、b＝別的按鈕、v()＝搖桿左右值；down／move／up 是真的觸控 */
async function stuck({ p, s, s2, b, v, down, move, up, ok, ms }) {
  const lose = l => p.evaluate(l => { window.lose = l; }, l), push = async (id, dx) => { await down(id, ...s); await move(id, s[0] + dx / 2, s[1]); await move(id, s[0] + dx, s[1]); await ms(30); }, R = async (n, t) => { const x = await v(); ok(n, t(x), x); }, right = x => x > .3, left = x => x < -.3, zero = x => Math.abs(x) < .01;
  await push(1, 40); await R('推右邊', right); await up(1); await ms(90); await R('放開歸零', zero);
  for (const [n, l] of [['放開訊號全部漏掉', LOSE], ['只漏 pointerup／cancel／lostpointercapture', LOSE.slice(0, 3)]]) {
    await push(1, 40); await lose(l); await up(1); await ms(120); await lose([]); if (l.length === 3) await R(n + '：靠 touchend 自己歸零', zero); await push(2, -40); await R(n + '：再按能往反方向', left); await up(2); await ms(90); await R(n + '：再放開歸零', zero);
  }
  await push(1, 40); await p.evaluate(() => dispatchEvent(new Event('blur'))); await R('視窗失焦歸零', zero); await up(1); await ms(90);
  await push(1, 40); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await R('切到背景歸零', zero); await p.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await up(1); await ms(90);
  await push(1, 40); await ms(3000); await R('按住不動 3 秒不會被放開', right); await down(2, ...s2); await ms(120); await R('第二指按在搖桿區，不會搶走', right); await up(2); await ms(120); await R('第二指放開，第一指還在推', right);
  await down(3, ...b); await ms(120); await R('同時按別的地方，搖桿不受影響', right); await up(3); await ms(120); await R('別的地方放開，搖桿還在推', right); await up(1); await ms(90); await R('最後放開歸零', zero);
  await push(1, 40); await down(3, ...b); await lose(LOSE); await up(1); await ms(80); await lose([]); await push(2, -40); await R('另一指按著時漏掉放開，再按也能恢復', left); await up(2); await up(3); await ms(90); await R('全部放開歸零', zero);
}
await Promise.all(sizes.map(async ([w, h]) => {
  const { p, c, tag, ms, done } = await open({ w, h, query: '&bots=3' }), ok = (n, y, x) => { console.log(tag, y ? '通過' : '失敗', n); if (!y) fails.push(`${tag} ${n} ${JSON.stringify(x ?? '')}`); };
  try {
    await p.evaluate(init); await p.fill('#name', '小羊'); await p.tap('#bhost'); await p.waitForFunction('sheep.s?.room'); await ms(400); await p.evaluate(() => { sheep.act.toggle(2); sheep.act.start(); const s = sheep.s; s.pumpBots = 0; for (const q of s.R.players) q.bot = false; }); await p.waitForFunction(() => sheep.s.room.phase === 'play', null, { timeout: 9000 });
    const cdp = await c.newCDPSession(p), pts = new Map(), send = (type, l) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l }), down = async (id, x, y) => { pts.set(id, { x, y, id }); await send('touchStart', [...pts.values()]); }, move = async (id, x, y) => { pts.set(id, { x, y, id }); await send('touchMove', [...pts.values()]); }, up = async id => { const o = pts.get(id); pts.delete(id); await send('touchEnd', pts.size ? [o] : []); };
    const fresh = () => p.evaluate(() => { const S = sheep.s.sim.s; S.left = 55; S.shots = []; S.actors.forEach((a, i) => Object.assign(a, { x: -9 + i * 4, z: -11, act: 'idle', actT: 0, y: 0, vx: 0, vz: 0, mx: 0, mz: 0, inv: 0, cd: [0, 0, 0] })); Object.assign(S.actors.find(a => a.id === sheep.s.me), { x: 0, z: 9 }); }).then(() => ms(250));
    const B = await p.evaluate(() => { const r = document.querySelector('#skills button:nth-child(3)').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await fresh();
    await stuck({ p, s: [100, h - 110], s2: [140, h - 170], b: [w * .7, h * .3], v: () => p.evaluate(() => sheep.input.x), down, move, up, ok, ms });
    const st = () => p.evaluate(() => ({ aim: !!sheep.input.aim, act: sheep.s.sim.s.actors.find(a => a.id === sheep.s.me).act })), lose = l => p.evaluate(l => { window.lose = l; }, l); await fresh();
    await down(1, ...B); await move(1, B[0] - 60, B[1] - 40); await ms(80); let a = await st(); await lose(LOSE); await up(1); await ms(80); await lose([]); await down(2, w * .7, h * .3); await ms(80); let b = await st(); await up(2); ok('瞄準：漏掉放開後碰別處，收起瞄準線、不會自己發射', a.aim && !b.aim && b.act === 'idle', [a, b]);
    await down(1, ...B); await ms(60); await lose(LOSE); await up(1); await ms(80); await lose([]); await down(2, ...B); await ms(60); a = await st(); await up(2); await ms(150); b = await st(); ok('瞄準：再按能瞄準，放開才發射', a.aim && a.act === 'idle' && !b.aim && b.act === 'rocket_warn', [a, b]);
  } catch (e) { fails.push(tag + ' ' + e.stack); }
  fails.push(...(await done()).map(b => tag + ' 主控台 ' + b));
}));
finish('漏掉放開的測試', fails);
