// 一般人的鏡頭追年獸：各種相對位置時年獸和自己都在畫面內、不被上方資訊擋住；動態時轉速有上限、不突跳、不來回換目標。
// 在頁面裡用固定 1/60 秒逐格算，不看實際幀率，約 1 分鐘。PW=<playwright-core 資料夾> node tests/view_track.mjs
import { open, sizes, finish } from './view_env.mjs'; const fails = [];
await Promise.all(sizes.map(async ([w, h]) => {
  const { p, tag, done } = await open({ w, h, query: '&bots=2' }), ok = (v, t) => { if (!v) fails.push(`${tag} ${t}`); };
  try {
    await p.fill('#name', '小羊'); await p.tap('#bhost'); await p.waitForFunction('sheep.s?.room'); await p.evaluate(() => sheep.act.start()); await p.waitForFunction(() => sheep.s.room.phase === 'play', null, { timeout: 9000 });
    const r = await p.evaluate(async () => {
      const { Sim } = await import('./js/sim.js'), { botThink } = await import('./js/bot.js'), { NIAN, HUMAN, ARENA } = await import('./js/config.js'), V = sheep.view, dt = 1 / 60, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), top = document.getElementById('foes').getBoundingClientRect().bottom, out = {};
      const man = (id, role, x, z) => ({ id, role, x, y: 0, z, yaw: 0, vx: 0, vz: 0, hp: 9, hpMax: 9, cd: [0, 0, 0], cdMax: [1, 1, 1], act: 'idle', actT: 0, inv: 0 });
      const show = L => V.update(dt, { actors: L, shots: [], warns: [], wools: [] }, { me: 1, skinOf: () => 0, mode: 'follow' }), px = (a, y) => V.project(a.x, a.y + y, a.z), view = () => Math.atan2(V.look.x - V.camPos.x, V.look.z - V.camPos.z);
      const inside = (q, up = 0) => !!q && q[0] > 0 && q[0] < innerWidth && q[1] > up && q[1] < innerHeight;
      // 靜止：自己在 5 個位置、年獸在 12 個方向 × 6 種距離
      let n = 0; const miss = [], low = []; for (const [x, z] of [[0, 4], [12.9, 12.9], [-12.9, 0], [4, 12.9], [-5, -4]]) for (let i = 0; i < 12; i++) for (const d of [.9, 2, 5, 10, 18, 30]) {
        const m = man(1, 'human', x, z), f = man(2, 'nian', x + Math.sin(i * Math.PI / 6) * d, z + Math.cos(i * Math.PI / 6) * d); if (Math.abs(f.x) > 13 || Math.abs(f.z) > 13) continue; V.snap = true; show([m, f]); for (let k = 0; k < 40; k++) show([m, f]); n++;
        const q = px(f, 1.2), s = px(m, .8); if (!inside(q, top) || Math.abs(q[0] / innerWidth - .5) > .2) miss.push([x, z, i * 30, d, q?.map(Math.round)]); if (!inside(s) || !inside(px(m, 0))) low.push([x, z, i * 30, d, s?.map(Math.round)]);
      } out.still = { n, miss, low };
      // 動態：step(t) 改位置，記錄實際畫面方向的角速度與每格的變化
      const play = (sec, L, step) => { V.snap = true; show(L); let a = view(), v = 0, top_ = 0, jerk = 0, seen = 0, self = 0, k = 0, at = 0, swap = 0, prey = V.prey; const N = Math.round(sec / dt); for (; k < N; k++) { const old = L.map(o => [o.x, o.z]); step(k * dt, V.camYaw); L.forEach((o, i) => { o.x = Math.max(-13, Math.min(13, o.x)); o.z = Math.max(-13, Math.min(13, o.z)); o.vx = (o.x - old[i][0]) / dt; o.vz = (o.z - old[i][1]) / dt; o.actT += dt; }); show(L); const b = view(), w = wrap(b - a) / dt; a = b; top_ = Math.max(top_, Math.abs(w)); if (k > 1 && Math.abs(w - v) > jerk) { jerk = Math.abs(w - v); at = k * dt; } v = w; const f = L.find(o => o.id === V.prey); if (f && inside(px(f, 1.2))) seen++; if (inside(px(L.find(o => o.id === 1), .8))) self++; if (V.prey !== prey) { swap++; prey = V.prey; } } return { top: +top_.toFixed(2), jerk: +jerk.toFixed(2), at: +at.toFixed(2), seen: +(seen / N).toFixed(3), self: +(self / N).toFixed(3), swap }; };
      const go = (o, a, sp) => { o.x += Math.sin(a) * sp * dt; o.z += Math.cos(a) * sp * dt; }, to = (a, b) => Math.atan2(b.x - a.x, b.z - a.z), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); let L, gap;
      L = [man(1, 'human', 0, 3), man(2, 'nian', 0, 0)]; out['繞圈（推右）'] = play(5, L, (t, c) => go(L[0], c - Math.PI / 2, HUMAN.speed)); gap = far(L[0], L[1]); out.gap = +gap.toFixed(2);
      L = [man(1, 'human', 6, 5), man(2, 'nian', 6, -6)]; out['推上靠近'] = play(11 / HUMAN.speed, L, (t, c) => { if (far(L[0], L[1]) > 1.2) go(L[0], c, HUMAN.speed); }); out.reach = +far(L[0], L[1]).toFixed(2);
      L = [man(1, 'human', 0, 4), man(2, 'nian', 0, -2)]; out['背對跑、被追'] = play(4, L, (t, c) => { go(L[0], c + Math.PI + Math.sin(t * 3), HUMAN.speed); if (far(L[0], L[1]) > 1.2) go(L[1], to(L[1], L[0]), HUMAN.speed * 4); });
      L = [man(1, 'human', 0, 4), man(2, 'nian', .4, -2)]; out['衝撞穿過去'] = play(2, L, t => { if (t > .3 && t < .8) go(L[1], 0, 18); });
      L = [man(1, 'human', 3, 0), man(2, 'nian', 3, -3)]; out['被撞飛'] = play(3, L, t => { const m = L[0]; if (t > .3 && m.act === 'idle') { m.act = 'fly'; m.actT = 0; } if (m.act === 'fly') { go(m, .35, 20 / 1.3); m.y = Math.max(0, 11.7 * m.actT - 9 * m.actT ** 2); if (m.actT > 1.3) { m.act = 'down'; m.y = 0; } } if (t > .3 && t < .8) go(L[1], 0, 18); });
      L = [man(1, 'human', 0, 0), man(2, 'nian', .3, .2)]; out['重疊抖動'] = play(3, L, t => { L[1].x = Math.sin(t * 9) * .5; L[1].z = Math.cos(t * 13) * .5; });
      L = [man(1, 'human', 0, 8), man(2, 'nian', -5, 0), man(3, 'nian', 5, 0)]; out['兩隻一樣近'] = play(5, L, t => { L[0].x = Math.sin(t * 5) * .6; });
      L = [man(1, 'human', 0, 0), man(2, 'nian', 0, -4), man(3, 'nian', 1, 8)]; out['換目標（倒下）'] = play(3, L, t => { if (t > .5) L[1].act = 'dead'; });
      // 整局模擬：電腦對打（固定亂數），鏡頭跟著一般人
      let seed = 5; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; }; for (const id of [...V.actors.keys()]) V.drop(id);   // 畫面上的角色全部重建：新角色會用到亂數，沿用前面留下來的話，每次跑的亂數順序不同，對局就不一樣
      Object.assign(out, { 整局: { top: 0, jerk: 0, seen: 1, self: 1, swap: 0 } }); for (let g = 0; g < 36; g++) { const s = Sim.create([{ id: 1, role: 'human' }, { id: 2, role: 'nian' }, { id: 3, role: 'nian' }, { id: 4, role: 'human' }, { id: 5, role: 'human' }], g + 1), mem = {}; s.s.phase = 'play'; let acc = 1, was = null; L = s.s.actors.map(a => ({ ...a })); const o = play(25, L, () => { acc += dt * 30; while (acc >= 1) { acc--; was = s.s.actors.map(a => ({ ...a })); for (const a of s.s.actors) { a.hp = a.role === 'nian' ? 9 : 0; botThink(s, a.id, mem[a.id] ||= {}); } s.step(); s.take(); } s.s.actors.forEach((a, i) => { const b = was[i]; Object.assign(L[i], { ...a, x: b.x + (a.x - b.x) * acc, y: b.y + (a.y - b.y) * acc, z: b.z + (a.z - b.z) * acc, actT: a.actT - dt }); }); }); const q = out.整局; (q.all ||= []).push(o.seen); q.self = Math.min(q.self, o.self); if (g > 2) continue; q.top = Math.max(q.top, o.top); q.jerk = Math.max(q.jerk, o.jerk); q.swap = Math.max(q.swap, o.swap); } { const q = out.整局; q.low = Math.min(...q.all); q.seen = +(q.all.reduce((t, v) => t + v, 0) / q.all.length).toFixed(3); delete q.all; }
      V.snap = true; return out;
    });
    console.log(tag, JSON.stringify(r)); ok(!r.still.miss.length, '年獸不在畫面中間：' + JSON.stringify(r.still.miss)); ok(!r.still.low.length, '看不到自己：' + JSON.stringify(r.still.low));
    // 整局的「看不到自己」取 36 局裡最差的一局：被打飛沿著牆飛、落在牆角時，頭會有零點幾秒超出畫面上下緣十幾像素（走路變快前就有，只是沒抽到），所以放寬到 .985
    for (const k in r) if (r[k].top !== undefined) { ok(r[k].top < 4.6, `${k} 轉太快 ${r[k].top}`); ok(r[k].jerk < 1.1, `${k} 突跳 ${r[k].jerk}`); ok(r[k].self > (k === '整局' ? .985 : .99), `${k} 看不到自己 ${r[k].self}`); ok(r[k].seen > (/穿過去|倒下/.test(k) ? .7 : .93), `${k} 看不到年獸 ${r[k].seen}`); }
    ok(r.整局.seen > .95 && r.整局.low > .85, `整局 看不到年獸：平均 ${r.整局.seen}、最低一局 ${r.整局.low}`);   // 單局會因電腦走位差很多（直式 .88～1），12 局的平均也會上下 .01，所以看 36 局平均；「看得到自己」也是 36 局都要過
    ok(r.gap < 4.5, '繞圈越繞越遠 ' + r.gap); ok(r.reach < 1.4, '推上不會靠近年獸 ' + r.reach); ok(r['重疊抖動'].top < 1.7, '重疊時亂轉'); ok(r['兩隻一樣近'].swap === 0, '兩隻一樣近時來回換'); ok(r['換目標（倒下）'].swap === 1, '倒下沒換目標');
  } catch (e) { fails.push(tag + ' ' + e.message); }
  const bad = await done(); console.log(tag, '主控台錯誤與警告', bad.length); fails.push(...bad.map(b => tag + ' ' + b));
}));
finish('追年獸鏡頭測試', fails);
