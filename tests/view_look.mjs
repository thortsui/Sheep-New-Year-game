// 年獸滑畫面轉視角：在院子各處用固定速度轉一圈，畫面每一格轉的角度要跟手指一致，不可以忽快忽慢、倒轉或突跳；自己一直在畫面內。
// 在頁面裡用固定 1/60 秒逐格算，不看實際幀率，約 20 秒。PW=<playwright-core 資料夾> node tests/view_look.mjs
import { open, sizes, finish } from './view_env.mjs'; const fails = [];
await Promise.all(sizes.map(async ([w, h]) => {
  const { p, tag, done } = await open({ w, h, query: '&bots=2' }), ok = (v, t) => { if (!v) fails.push(`${tag} ${t}`); };
  try {
    const r = await p.evaluate(() => {
      const V = sheep.view, dt = 1 / 60, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), view = () => Math.atan2(V.look.x - V.camPos.x, V.look.z - V.camPos.z);
      const man = (id, role, x, z) => ({ id, role, x, y: 0, z, yaw: 0, vx: 0, vz: 0, hp: 9, hpMax: 9, cd: [0, 0, 0], cdMax: [1, 1, 1], act: 'idle', actT: 0, inv: 0 });
      const show = L => V.update(dt, { actors: L, shots: [], warns: [], wools: [] }, { me: 1, skinOf: () => 0, mode: 'follow' }), inside = q => !!q && q[0] > 0 && q[0] < innerWidth && q[1] > 0 && q[1] < innerHeight;
      const mk = () => ({ n: 0, off: 0, jerk: 0, back: 0, lost: 0, px: 0, worst: null, worstJ: null }), all = { 站著: mk(), 邊走: mk() }; let out;
      // step＝每格轉幾度（弧度），walk＝邊轉邊往畫面前方走（公尺／秒）
      const spin = (x, z, step, walk) => { out = all[walk ? '邊走' : '站著']; const m = man(1, 'nian', x, z), f = man(2, 'human', -x * .5, -z * .5), L = [m, f]; V.snap = true; show(L); for (let i = 0; i < 30; i++) show(L); let a = view(), e0 = 0, s0 = V.project(m.x, 1, m.z); const N = Math.round(2 * Math.PI / Math.abs(step));
        for (let i = 0; i < N; i++) { V.camYaw = wrap(V.camYaw + step); if (walk) { m.x = Math.max(-13, Math.min(13, m.x + Math.sin(V.camYaw) * walk * dt)); m.z = Math.max(-13, Math.min(13, m.z + Math.cos(V.camYaw) * walk * dt)); m.vx = Math.sin(V.camYaw) * walk; m.vz = Math.cos(V.camYaw) * walk; m.act = 'run'; m.yaw = V.camYaw; } show(L); const b = view(), d = wrap(b - a), e = d - step; a = b; out.n++;
          if (Math.abs(e) / Math.abs(step) > out.off) { out.off = Math.abs(e) / Math.abs(step); out.worst = [x, z, +step.toFixed(4), walk, i, +e.toFixed(4)]; } if (i && Math.abs(e - e0) / Math.abs(step) > out.jerk) { out.jerk = Math.abs(e - e0) / Math.abs(step); out.worstJ = [x, z, +step.toFixed(4), walk, i]; } e0 = e; if (d * step < 0) out.back++;
          const s = V.project(m.x, 1, m.z), rx = Math.cos(V.camYaw), rz = -Math.sin(V.camYaw); if (!inside(s) || !inside(V.project(m.x, 0, m.z)) || !inside(V.project(m.x + rx, 1, m.z + rz)) || !inside(V.project(m.x - rx, 1, m.z - rz))) out.lost++;   /* 身體左右各 1 公尺也要在畫面內 */ else if (s0) out.px = Math.max(out.px, Math.hypot(s[0] - s0[0], s[1] - s0[1])); s0 = s; } };
      for (const x of [-12.6, -10, -6, 0, 5, 9, 11.5, 12.9]) for (const z of [-12.9, -9, -3, 2, 7, 10.5, 12.6]) for (const step of [.057, -.057, .0095, -.0095, .15]) spin(x, z, step, 0);
      for (const [x, z] of [[0, 0], [12, 12], [-12.5, 3], [6, -12.5], [-9, -9]]) for (const step of [.057, -.0095, .02]) spin(x, z, step, 5);
      V.snap = true; for (const o of Object.values(all)) for (const k of ['off', 'jerk', 'px']) o[k] = +o[k].toFixed(3); return all;
    });
    console.log(tag, JSON.stringify(r));
    for (const [k, o] of Object.entries(r)) { const w = k === '邊走'; ok(o.off < (w ? .6 : .15), `${k} 畫面轉的角度和手指差太多：最多差 ${o.off} 倍 ${JSON.stringify(o.worst)}`); ok(o.jerk < (w ? .3 : .06), `${k} 轉速突跳：相鄰兩格差 ${o.jerk} 倍 ${JSON.stringify(o.worstJ)}`); ok(o.back === 0, `${k} 畫面倒轉 ${o.back} 格`); ok(o.lost === 0, `${k} 看不到自己 ${o.lost} 格`); }
  } catch (e) { fails.push(tag + ' ' + e.message); }
  const bad = await done(); fails.push(...bad.map(b => tag + ' ' + b));
}));
finish('年獸轉視角測試', fails);
