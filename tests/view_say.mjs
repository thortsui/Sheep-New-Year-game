// 畫面中間的訊息和頭上名字不會重疊，也不會一直留著（手機開「減少動態效果」、畫面卡頓時）。約 45 秒。PW=<playwright-core 資料夾> node tests/view_say.mjs
import { open, finish } from './view_env.mjs'; const fails = [];
await Promise.all([[844, 390], [390, 844]].map(async ([w, h]) => {
  const { p, tag, shot, done } = await open({ w, h }); try {
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.evaluate(() => { sheep.act.solo?.(); }); if (!await p.evaluate(() => !!sheep.s)) await p.tap('#bsolo');
    await p.waitForTimeout(800); if (!await p.evaluate(() => !!sheep.s?.room)) { const b = p.locator('.screen button:visible', { hasText: /開始|開打/ }).first(); await b.tap(); }
    await p.waitForFunction(() => sheep.s?.room?.phase === 'play', null, { timeout: 30000 });
    const r = await p.evaluate(() => new Promise(res => {
      const S = sheep.s.sim, I = S.actor(sheep.s.me), say = document.querySelector('#say'), out = { hit: 0, seen: 0, stay: 0 }, t0 = performance.now(); let n = -1, last = 0;
      const box = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
      const f = () => { const now = performance.now(), k = Math.floor((now - t0) / 2200); if (now - t0 > 11000) return res(out);
        S.s.actors.forEach((a, i) => { if (a !== I) { a.x = I.x + Math.sin(i * 2.4) * (1 + i * .3); a.z = I.z + Math.cos(i * 2.4) * (1 + i * .3); } }); I.inv = 1; I.act = 'idle';
        if (k !== n) { n = k; last = now; sheep.hud.say('被年獸頂飛了！'); }
        const on = +getComputedStyle(say).opacity > .15; if (on) { out.seen++; if (now - last > 1500 && say.textContent === '被年獸頂飛了！') out.stay++; const a = box(say); for (const d of document.querySelectorAll('#labels div')) if (+getComputedStyle(d).opacity > .15) { const b = box(d); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) { out.hit++; break; } } }
        if (Math.random() < .2) { const e = performance.now() + 120; while (performance.now() < e); } setTimeout(() => requestAnimationFrame(f)); }; f();
    }));
    console.log(tag, r); if (r.seen < 20) fails.push(`${tag} 訊息沒出現`); if (r.stay) fails.push(`${tag} 訊息過了 1.5 秒還在：${r.stay} 次`); if (r.hit) fails.push(`${tag} 訊息和名字重疊：${r.hit} 次`); await shot('訊息');
  } catch (e) { fails.push(tag + ' ' + e.stack.slice(0, 400)); await shot('訊息壞掉').catch(() => { }); } fails.push(...(await done()).map(b => tag + ' 主控台 ' + b));
}));
// 上方提示框出現、消失時，訊息會跟著移動；名字要在同一格就避開。每一格畫完後才檢查
await Promise.all([1, 2, 3].map(async k => {
  const { p, shot, done } = await open({ w: 320, h: 568 }), tag = '320x568 提示框 ' + k; try {
    await p.addStyleTag({ content: '#say.on{animation:none!important;opacity:1!important}' }); await p.tap('#bsolo'); await p.waitForTimeout(600); await p.locator('.screen button:visible', { hasText: /開始|開打/ }).first().tap(); await p.waitForFunction(() => sheep.s?.room?.phase === 'play', null, { timeout: 30000 }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => new Promise(res => {
      const S = sheep.s.sim, I = S.actor(sheep.s.me), say = document.querySelector('#say'), out = { seen: 0, moved: 0, hit: 0 }, t0 = performance.now(); let last = 0, tip = 0, py = 0;
      const box = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
      const f = () => setTimeout(() => { const now = performance.now(); if (now - t0 > 15000) return res(out);
        if (say.classList.contains('on')) { out.seen++; const a = box(say); if (Math.abs(a.top - py) > 2) out.moved++; py = a.top; for (const d of document.querySelectorAll('#labels div')) if (+getComputedStyle(d).opacity > .15) { const b = box(d); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) { out.hit++; break; } } }
        S.s.actors.forEach((a, i) => { if (a !== I) { a.x = I.x + Math.sin(i * 2.4) * (1 + i * .3); a.z = I.z + Math.cos(i * 2.4) * (1 + i * .3); } }); I.inv = 1; I.act = 'idle'; if (now - last > 1350) { last = now; sheep.hud.say('超級無敵長的名字 被炸倒了！'); } const n = Math.floor((now - t0) / 217) % 2; if (n !== tip) { tip = n; n ? sheep.hud.tip('你是一般人', '在 60 秒內用鞭炮和沖天炮炸倒年獸，' + '年獸多的時候提示框會更高，' + '所以這裡多放幾行字') : sheep.hud.tip(); } requestAnimationFrame(f); }); requestAnimationFrame(f);
    }));
    console.log(tag, r); if (r.seen < 100 || r.moved < 5) fails.push(tag + ' 沒有真的測到訊息移動'); if (r.hit) fails.push(`${tag} 訊息移動時和名字重疊：${r.hit} 格`); await shot('提示框' + k);
  } catch (e) { fails.push(tag + ' ' + e.stack.slice(0, 400)); } fails.push(...(await done()).map(b => tag + ' 主控台 ' + b));
})); finish('訊息重疊測試', fails);
