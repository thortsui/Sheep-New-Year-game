// 估算這台裝置大概能順順地跑幾個人。只是估計，不擋人；結果只留在這一頁的記憶體，不會存檔也不會傳出去。
// 做法：在選單閒著的時候，用真的場景量「沒有角色」和「有 5 個角色」各畫一次要多久（含等顯示晶片畫完），
// 換算成 每幀時間 ＝ 場景 ＋ 人數 × 每人，再找出不超過 budget 的最多人數。每次量完會重畫正常畫面，看不出來。
export const BENCH = {
  wait: 1.2,          // 選單閒置幾秒後開始
  warm: 3, rounds: 22, // 前幾輪丟掉；一輪量兩種，順的裝置不到 1 秒
  budget: 21,         // 一幀最多花幾毫秒（畫面和顯示晶片的時間相加，實際上兩邊會重疊，所以比 16.7 寬）
  other: 2,           // 特效、介面、規則、電腦玩家：每人的成本再乘幾倍（和 12～30 人實測比對過）
  phone: .85,         // 手機玩久會發熱降速，先打折
  min: 4, max: 30,
  soft: 6,            // 沒有顯示晶片加速（軟體繪圖）時最多幾人
  lowMem: [2, 10],    // 記憶體在幾 GB 以下時最多幾人（瀏覽器有提供才算）
  lowCore: [2, 8],    // 處理器核心數在幾個以下時最多幾人
};
/** 大概的等級，只看建議人數。只是估計，查不出手機型號 */
export const grade = n => n >= 20 ? '強' : n >= 10 ? '中' : '弱';
/** m＝{base, each}（毫秒）、cores、mem、gpu、phone → 建議人數 */
export function advise(m, B = BENCH) {
  let n = (B.budget * (m.phone ? B.phone : 1) - m.base) / Math.max(.02, m.each * B.other); if (/swiftshader|llvmpipe|softpipe|basic render/i.test(m.gpu || '')) n = Math.min(n, B.soft);
  if (m.mem && m.mem <= B.lowMem[0]) n = Math.min(n, B.lowMem[1]); if (m.cores && m.cores <= B.lowCore[0]) n = Math.min(n, B.lowCore[1]);
  n = Math.max(B.min, Math.min(B.max, n)); return n >= B.max ? B.max : Math.floor(n / 2) * 2;
}
/** 去掉最慢的三成再平均：避開偶爾的卡頓，計時器很粗的瀏覽器也還算得準 */
const mean = l => { const s = [...l].sort((a, b) => a - b).slice(0, Math.max(1, Math.ceil(l.length * .7))); return s.reduce((a, b) => a + b, 0) / s.length; };

export class Device {
  constructor(view, done) { this.view = view; this.done = done; this.result = null; this.t = 0; this.reset(); document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); }); }
  reset() { this.i = 0; this.a = []; this.b = []; this.u = []; this.t = 0; this.busy = false; }
  /** 中止並還原；下次閒下來再重量 */
  stop() { if (this.busy) this.unlock(); if (!this.result) this.reset(); }
  unlock() { const v = this.view; v.lock = this.lock; v.n = v.sum = 0; this.busy = false; }   // 量測的那一秒不能算進自動畫質
  /** 每幀在正式繪製之前呼叫；idle＝現在是不是停在選單 */
  step(dt, idle) {
    if (this.result) return; if (!idle || document.hidden) { this.stop(); return; } const v = this.view; if ((this.t += dt) < BENCH.wait) return;
    try {
      if (!this.busy) { this.busy = true; this.lock = v.lock; v.lock = true; this.gl = v.r.getContext(); this.px = new Uint8Array(4); }
      const L = [...v.actors.values()], gl = this.gl, wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px), one = on => { const was = L.map(o => o.group.visible); if (!on) for (const o of L) o.group.visible = false; else for (const o of L) o.group.visible = true; wait(); const t = performance.now(); v.render(); wait(); const d = performance.now() - t; L.forEach((o, i) => o.group.visible = was[i]); return d; };
      if (L.length < 3) return; const on = this.i % 2 === 1, d = one(on); if (this.i >= BENCH.warm * 2) (on ? this.b : this.a).push(d);
      if (on) { const t = performance.now(); for (let k = 0; k < 3; k++) for (const o of L) if (o.a) o.update(0, o.a); if (this.i >= BENCH.warm * 2) this.u.push((performance.now() - t) / 3); }   // 擺骨架的成本
      if (++this.i >= (BENCH.warm + BENCH.rounds) * 2) this.finish(L.length);
    } catch (e) { this.unlock(); this.result = { n: 0 }; this.done(this.result); }
  }
  finish(k) {
    const a = mean(this.a), b = mean(this.b), u = mean(this.u); let gpu = ''; try { const x = this.gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(this.gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : this.gl.RENDERER) || ''); } catch { }
    const m = { base: a, each: Math.max(0, b - a + u) / k, cores: navigator.hardwareConcurrency || 0, mem: navigator.deviceMemory || 0, gpu, phone: matchMedia('(pointer:coarse)').matches }; this.unlock(); this.result = { n: advise(m), ...m }; this.done(this.result);
  }
}
