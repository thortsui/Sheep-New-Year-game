// 完整流程（12 人，11 個電腦）＋重開 5 局的記憶體物件數；兩個方向同時跑，約 1 分鐘。ROUNDS＝局數（預設 6）
// 場景物件不含角色本身：外觀隨機，每種角色骨頭數不同，另外檢查角色剛好 12 個。PW=<playwright-core 資料夾> node tests/view_flow.mjs
import { open, sizes, outside, finish } from './view_env.mjs'; const fails = [], N = +process.env.ROUNDS || 6;
await Promise.all(sizes.map(async ([w, h]) => {
  const { p, tag, shot, ms, done } = await open({ w, h, query: '&bots=11' }), out = async n => { const o = await outside(p); if (o.length) fails.push(`${tag} ${n} 超出畫面：${o}`); };
  try {
    await shot('1首頁'); await out('首頁'); await p.fill('#name', '小羊'); await p.tap('#bhost'); await p.waitForFunction('sheep.s?.room'); await ms(800); await shot('2等待室'); await out('等待室');
    if (!await p.evaluate(() => !document.getElementById('bstart').disabled && document.getElementById('ptip').textContent.includes('NPC'))) fails.push(tag + ' 沒人自願時應由 NPC 補上年獸'); await p.tap('#counts [data-n="1"]'); await ms(200); const one = await p.evaluate(() => sheep.s.room.pick); await p.tap('#counts [data-n="0"]'); await ms(200); const auto = await p.evaluate(() => sheep.s.room.pick);
    if (one.count !== 1 || !auto.auto || auto.count !== 3) fails.push(`${tag} 數量按鈕 ${JSON.stringify([one, auto])}`);
    await p.tap('#modes [data-m=random]'); await p.tap('#bstart'); const mem = [];
    for (let i = 0; i < N; i++) {
      await p.waitForFunction(() => sheep.s.room.phase === 'play', null, { timeout: 15000 }); await ms(300); let peak = {};
      for (const k of ['KeyJ', 'KeyK', 'KeyL']) { await p.keyboard.press(k); await ms(800); const q = await p.evaluate(() => { const r = sheep.view.r.info.render, me = sheep.s.room.players.find(q => q.id === sheep.s.me); return { calls: r.calls, tri: r.triangles, own: sheep.frame.warns.filter(v => v.side === me.role).length }; }); if (q.own) fails.push(tag + ' 看到自己這邊的預警'); if (!(peak.tri > q.tri)) peak = q; }
      if (!i) { await shot('3遊戲'); await out('遊戲'); }
      await p.evaluate(() => { sheep.s.sim.s.left = .2; }); await p.waitForFunction(() => sheep.s.room.phase === 'result', null, { timeout: 9000 }); await ms(1300); if (!i) { await shot('4結算'); await out('結算'); }
      mem.push(await p.evaluate(k => { const I = sheep.view.r.info; let n = 0, on = 0; sheep.view.scene.traverse(() => n++); for (const a of sheep.view.actors.values()) { on++; a.group.traverse(() => n--); } return { geo: I.memory.geometries, tex: I.memory.textures, prog: I.programs.length, obj: n, on, dom: document.querySelectorAll('*').length, ...k }; }, peak)); if (i < N - 1) await p.tap('#bagain');
    }
    console.log(tag, '每局：幾何/貼圖/程式/場景物件/DOM｜最高繪製次數/三角形'); mem.forEach((m, i) => console.log(`  第 ${i + 1} 局 ${m.geo}/${m.tex}/${m.prog}/${m.obj}+${m.on}人/${m.dom}｜${m.calls}/${m.tri}`));
    for (const k of ['geo', 'tex', 'prog', 'obj']) if (mem.at(-1)[k] > Math.max(mem[1][k], mem[2][k]) + 8) fails.push(`${tag} ${k} 從 ${mem[1][k]} 增加到 ${mem.at(-1)[k]}`); if (mem.some(m => m.on !== 12)) fails.push(tag + ' 角色數不是 12');
  } catch (e) { fails.push(tag + ' ' + e.message); await shot('失敗'); }
  const bad = await done(); console.log(tag, '主控台錯誤與警告', bad.length); fails.push(...bad.map(b => tag + ' ' + b));
}));
finish('流程與重開測試', fails);
