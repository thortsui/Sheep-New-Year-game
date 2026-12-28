// 沖天炮拖曳瞄準：左手搖桿不放、右手拖曳、放開後方向一致；輕點、取消、冷卻、被打飛、觸控中斷、鍵盤。約 30 秒。PW=<playwright-core 資料夾> node tests/view_aim.mjs
import { open, sizes, finish } from './view_env.mjs'; const fails = [];
await Promise.all(sizes.map(async ([w, h]) => {
  const { p, c, tag, shot, ms, done } = await open({ w, h, query: '&bots=3' }), ok = (v, t) => { if (!v) fails.push(`${tag} ${t}`); };
  try {
    await p.fill('#name', '小羊'); await p.tap('#bhost'); await p.waitForFunction('sheep.s?.room'); await ms(400); await p.evaluate(() => { sheep.act.toggle(2); sheep.act.start(); const s = sheep.s; s.pumpBots = 0; for (const q of s.R.players) q.bot = false; window.A = i => s.sim.s.actors.find(a => a.id === i); });
    await p.waitForFunction(() => sheep.s.room.phase === 'play', null, { timeout: 9000 });
    const reset = () => p.evaluate(() => { const L = sheep.s.sim.s.actors; sheep.s.sim.s.left = 55; sheep.s.sim.s.shots = []; L.forEach((a, i) => Object.assign(a, { x: -9 + i * 4, z: -11, act: 'idle', actT: 0, y: 0, vx: 0, vz: 0, mx: 0, mz: 0, inv: 0, cd: [0, 0, 0] })); Object.assign(A(sheep.s.me), { x: 0, z: 9, yaw: Math.PI }); sheep.view.snap = true; }).then(() => ms(250));
    const cdp = await c.newCDPSession(p), T = (type, a) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: a.map(([x, y, id]) => ({ x, y, id })) }), rect = q => p.evaluate(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, q);
    const st = () => p.evaluate(() => { const m = sheep.view.fx.aimM, a = A(sheep.s.me), sh = sheep.s.sim.s.shots.find(q => q.kind === 'rocket'); return { aim: !!sheep.input.aim, line: m.visible, yaw: m.rotation.y, len: m.material.uniforms.size.value.y, wid: m.material.uniforms.size.value.x, cam: sheep.view.camYaw, act: a.act, ay: a.yaw, shot: sh?.yaw, x: a.x, z: a.z, cd: a.cd[2], cancel: !document.getElementById('acancel').hidden }; });
    const dif = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI, B = await rect('#skills button:nth-child(3)'), J = [100, h - 110], J2 = [130, h - 150];
    // 左手走、右手四個方向各拖一次
    for (const [i, [dx, dy]] of [[-70, -40], [30, -80], [-60, 60], [20, 75]].entries()) {
      await reset(); await T('touchStart', [[...J, 1]]); await T('touchMove', [[...J2, 1]]); await ms(150); await T('touchStart', [[...J2, 1], [...B, 2]]); await ms(40); await T('touchMove', [[...J2, 1], [B[0] + dx / 2, B[1] + dy / 2, 2]]); await T('touchMove', [[...J2, 1], [B[0] + dx, B[1] + dy, 2]]); await ms(100); const a = await st(); await ms(250); const b = await st(); if (i === 0) await shot('瞄準中');
      ok(b.aim && b.line && b.cancel && b.len === 16 && Math.abs(b.wid - .9) < .01, '瞄準線 ' + JSON.stringify(b)); ok(Math.hypot(b.x - a.x, b.z - a.z) > .3, '瞄準時不能走'); ok(dif(a.cam, b.cam) < .1, '瞄準中鏡頭在轉'); ok(dif(b.yaw, b.cam - Math.atan2(dx, -dy)) < 1, '方向換算'); ok(b.act !== 'rocket_warn', '還沒放開就發射');
      await T('touchEnd', [[B[0] + dx, B[1] + dy, 2]]); /* CDP：touchEnd 傳的是放開的那根手指 */ await ms(120); const d = await st(); ok(d.act === 'rocket_warn' && !d.line && !d.aim, '放開沒有發射 ' + d.act); await ms(480); const e = await st(); ok(e.shot !== undefined && dif(e.shot, b.yaw) < 1, `發射方向差 ${dif(e.shot ?? 9, b.yaw).toFixed(1)} 度`); ok(await p.evaluate(() => sheep.input.id !== null), '左搖桿被放掉'); console.log(tag, `方向 ${i + 1}：瞄準 ${(b.yaw * 57.3).toFixed(1)}° 發射 ${((e.shot ?? 0) * 57.3).toFixed(1)}°`); await T('touchEnd', []); await ms(200);
    }
    await reset(); const f0 = (await st()).ay; await T('touchStart', [[...B, 2]]); await ms(60); await T('touchEnd', []); await ms(150); let a = await st(); ok(a.act === 'rocket_warn' && dif(a.ay, f0) < 2, '輕點要朝面向發射 ' + JSON.stringify(a));
    await ms(900); await p.evaluate(() => { A(sheep.s.me).cd[2] = 4; }); await ms(150); await T('touchStart', [[...B, 2]]); await ms(60); a = await st(); ok(!a.aim && !a.line, '冷卻中不能瞄準'); ok(await p.evaluate(() => document.querySelector('#skills button:nth-child(3)').classList.contains('no')), '冷卻中沒有回饋'); await T('touchEnd', []);
    const begin = async () => { await reset(); await T('touchStart', [[...B, 2]]); await ms(40); await T('touchMove', [[B[0] - 60, B[1] - 40, 2]]); await ms(100); ok((await st()).aim, '沒有開始瞄準'); };
    await begin(); const C = await rect('#acancel'); await T('touchMove', [[...C, 2]]); await ms(120); await shot('取消'); await T('touchEnd', []); await ms(150); a = await st(); ok(a.act === 'idle' && a.cd === 0 && !a.line, '取消區還是發射了');
    await begin(); await T('touchCancel', []); await ms(150); a = await st(); ok(!a.aim && a.act === 'idle' && !a.line, 'pointercancel 沒取消');
    await begin(); await p.evaluate(() => { const h = A(sheep.s.me), n = A(2); sheep.s.sim.knock(h, n, 0, 'butt'); }); await ms(200); a = await st(); ok(!a.aim && !a.line, '被打飛沒取消'); await T('touchEnd', []); await ms(100); ok((await st()).act !== 'rocket_warn', '被打飛後放開還發射'); await ms(1500);
    await reset(); await p.keyboard.down('KeyL'); await p.keyboard.down('ArrowLeft'); await ms(150); a = await st(); ok(a.aim && dif(a.yaw, a.cam + Math.PI / 2) < 1, '鍵盤瞄準'); await p.keyboard.up('KeyL'); await p.keyboard.up('ArrowLeft'); await ms(150); ok(dif((await st()).ay, a.yaw) < 1, '鍵盤發射方向'); await ms(900);
    await begin(); await p.evaluate(() => { sheep.s.sim.s.left = .05; }); await ms(500); a = await st(); ok(!a.aim && !a.line && !a.cancel, '一局結束沒取消'); await T('touchEnd', []);
  } catch (e) { fails.push(tag + ' ' + e.message); await shot('失敗'); }
  const bad = await done(); console.log(tag, '主控台錯誤與警告', bad.length); fails.push(...bad.map(b => tag + ' ' + b));
}));
finish('拖曳瞄準測試', fails);
