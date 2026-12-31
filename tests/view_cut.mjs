// 斷招畫面：拖曳瞄準時被打飛會取消、放開也不發射、搖桿不受影響；衝刺、沖天炮準備中被打斷時的提示；丟完被打飛，鞭炮照飛照炸。約 45 秒。PW=<playwright-core 資料夾> node tests/view_cut.mjs
import { open, sizes, finish } from './view_env.mjs'; const fails = [];
await Promise.all(sizes.map(async ([w, h]) => {
  const { p, c, tag, shot, ms, done } = await open({ w, h, query: '&bots=3' }), ok = (n, y, x) => { console.log(tag, y ? '通過' : '失敗', n); if (!y) fails.push(`${tag} ${n} ${JSON.stringify(x ?? '')}`); };
  try {
    await p.fill('#name', '小羊'); await p.tap('#bhost'); await p.waitForFunction('sheep.s?.room'); await ms(400); await p.evaluate(() => { sheep.act.toggle(2); sheep.act.start(); const s = sheep.s; s.pumpBots = 0; for (const q of s.R.players) q.bot = false; window.A = i => s.sim.s.actors.find(a => a.id === i); window.got = []; s.on('event', e => got.push(e)); });
    await p.waitForFunction(() => sheep.s.room.phase === 'play', null, { timeout: 9000 });
    const reset = () => p.evaluate(() => { const S = sheep.s.sim.s; S.left = 55; S.shots = []; S.gifts = []; S.actors.forEach((a, i) => Object.assign(a, { x: -9 + i * 4, z: -11, act: 'idle', actT: 0, y: 0, vx: 0, vz: 0, mx: 0, mz: 0, inv: 0, cd: [0, 0, 0], buff: '', buffT: 0 })); Object.assign(A(sheep.s.me), { x: 0, z: 8, yaw: Math.PI }); document.getElementById('say').textContent = ''; got.length = 0; }).then(() => ms(200));
    /** 真的由年獸頂過來：放到旁邊，讓牠頂 */
    const butt = () => p.evaluate(() => { const a = A(sheep.s.me); Object.assign(A(2), { x: a.x, z: a.z - 1.6, yaw: 0, act: 'idle', actT: 0, cd: [0, 0, 0], buff: '' }); sheep.s.sim.skill(2, 1, 0); });
    const st = () => p.evaluate(() => { const a = A(sheep.s.me); return { act: a.act, aim: !!sheep.input.aim, line: sheep.view.fx.aimM.visible, x: sheep.input.x, id: sheep.input.id, say: document.getElementById('say').innerText, shots: sheep.frame.shots.length, own: sheep.s.sim.s.shots.length, want: sheep.s.want.size, cut: got.filter(e => e.t === 'knock').map(e => e.cut), fired: got.filter(e => ['rocket', 'throw', 'dash'].includes(e.t) && e.by === sheep.s.me).length, boom: got.filter(e => e.t === 'boom').length }; });
    const cdp = await c.newCDPSession(p), T = (type, a) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: a.map(([x, y, id]) => ({ x, y, id })) }), rect = n => p.evaluate(n => { const r = document.querySelector(`#skills button:nth-child(${n})`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, n), J = [100, h - 110], J2 = [140, h - 110];
    for (const [n, name] of [[3, '沖天炮'], [2, '鞭炮']]) {
      const B = await rect(n), P = [B[0] - 50, B[1] - 40]; await reset(); await T('touchStart', [[...J, 1]]); await T('touchMove', [[...J2, 1]]); await T('touchStart', [[...J2, 1], [...B, 2]]); await T('touchMove', [[...J2, 1], [...P, 2]]); await ms(100); let a = await st(); ok(`${name}：左手走、右手瞄準中`, a.aim && a.line && a.x > .3, a);
      await butt(); await ms(150); a = await st(); ok(`${name}：被打飛就收起瞄準，搖桿還在左手上`, a.act === 'fly' && !a.aim && !a.line && a.x > .3 && a.id !== null, a); ok(`${name}：只是瞄準、還沒出招，不顯示斷招`, a.say.includes('頂飛') && !a.say.includes('打斷') && a.cut[0] === -1, a);
      await T('touchEnd', [[...P, 2]]); await ms(100); await T('touchMove', [[J[0] - 40, J[1], 1]]); await ms(5200); a = await st(); ok(`${name}：放開手指、落地後都沒有射出，搖桿照樣能推`, a.fired === 0 && !a.own && !a.want && a.x < -.3 && ['idle', 'run'].includes(a.act), a); await T('touchEnd', []); await ms(120); a = await st(); ok(`${name}：放開搖桿歸零`, a.x === 0 && a.id === null, a);
    }
    for (const [key, i, name] of [['KeyL', 2, '沖天炮'], ['KeyK', 1, '鞭炮'], ['KeyJ', 0, '衝刺']]) {
      await reset(); await p.evaluate(() => { const a = A(sheep.s.me); a.buff = 'triple'; a.buffT = 9; }); await p.keyboard.press(key); await p.waitForFunction(k => A(sheep.s.me).act === k, ['dash', 'throw', 'rocket_warn'][i], { polling: 5, timeout: 2000 }); await butt(); await p.waitForFunction(() => A(sheep.s.me).act === 'fly', null, { polling: 10, timeout: 2000 }); await ms(120); const a = await st(); if (i === 1) await shot('收招被打飛');
      if (i === 1) { ok(`${name}收招中被打飛：只說被頂飛，不說打斷`, a.say.includes('被年獸頂飛了') && !a.say.includes('打斷') && a.cut[0] === -1, a); } else ok(`${name}被打斷：保留頂飛提示，多一行「招式被打斷！」`, a.say.includes('被年獸頂飛了') && a.say.includes('招式被打斷！') && a.cut[0] === i, a);
      await ms(5200); const b = await st(); ok(`${name}：${i === 1 ? '丟出去的三顆照樣爆炸' : '沒有爆炸'}，也沒有自己補放`, b.boom === (i === 1 ? 3 : 0) && b.fired === (i === 2 ? 0 : 1) && ['idle', 'run'].includes(b.act), b);
      const out = await p.evaluate(() => { const e = document.getElementById('say'), r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }); ok(`${name}：提示沒有超出畫面`, !out);
    }
    // 被打飛後，已經丟出去的落點預警還在
    await reset(); const v = await p.evaluate(async () => { const { warnsOf } = await import('./js/sim.js'), S = sheep.s.sim; S.skill(sheep.s.me, 1); const a = warnsOf(S.s).filter(q => q.side === 'human').length; S.knock(A(sheep.s.me), A(2), 0, 'butt'); return [a, warnsOf(S.s).filter(q => q.side === 'human').length]; }); ok('被打飛後落點預警還在', v[0] === 1 && v[1] === 1, v);
    await reset(); const u = await p.evaluate(async () => { const { warnsOf } = await import('./js/sim.js'), S = sheep.s.sim, n = () => warnsOf(S.s).filter(q => q.side === 'human').length; S.skill(sheep.s.me, 2); const a = n(); S.knock(A(sheep.s.me), A(2), 0, 'butt'); return [a, n()]; }); ok('沖天炮的預警線跟著斷招消失', u[0] === 1 && u[1] === 0, u);
  } catch (e) { fails.push(tag + ' ' + e.stack); await shot('失敗'); }
  fails.push(...(await done()).map(b => tag + ' 主控台 ' + b));
}));
finish('斷招畫面測試', fails);
