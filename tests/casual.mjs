// 「隨手玩」的對局模擬：估計真人亂玩時的勝率，和遊戲裡的 NPC（js/bot.js）無關，只給測試用。
// node tests/casual.mjs 局數 選項 人數:年獸數 ...　例：node tests/casual.mjs 100 base 6:2 20:4。選項用逗號疊加：base、sharp／wild（瞄準誤差小／大）、slow（年獸 80% 速度）、brave／flee（年獸靠近時從不／一定逃）、npc（改用遊戲的 NPC 對照）、me／menian（電腦模式：一個隨手玩的真人當一般人／年獸，其他都是遊戲的 NPC）。人數:年獸數:血量 可以覆寫每隻血量，不影響正式規則
import { pathToFileURL } from 'node:url'; import { Sim, DT, scaleOf, warnsOf, seenBy } from '../js/sim.js'; import { botThink } from '../js/bot.js'; import { ARENA, HUMAN, NIAN, GIFT } from '../js/config.js';
const hyp = Math.hypot, R = (a, b) => a + Math.random() * (b - a), bell = s => (Math.random() + Math.random() + Math.random() - 1.5) * 2 * s;   // 標準差約等於 s
/* 假設（可調）：aim 是沖天炮瞄準誤差（弧度，標準差）、atNian 是沖天炮朝年獸而不是朝面向的機率、flee 是年獸靠近 3 公尺內會走開的機率、speed 是年獸用全速的幾成 */
export const BASE = { aim: .35, atNian: .6, flee: .5, speed: 1, lag: [.2, .4], press: [.15, .9], nPress: [.1, .35] };
export const OPTS = { base: {}, sharp: { aim: .1, atNian: 1 }, wild: { aim: .8, atNian: .4 }, slow: { speed: .8 }, brave: { flee: 0 }, flee: { flee: 1 }, npc: { npc: true }, me: { npc: true, me: 'human' }, menian: { npc: true, me: 'nian' } };
const solid = (x, z, r) => Math.abs(x) > ARENA.half + .02 || Math.abs(z) > ARENA.half + .02 || ARENA.blocks.some(b => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r);
const shut = (a, y, r) => [.6, 1.2].some(l => solid(a.x + Math.sin(y) * l, a.z + Math.cos(y) * l, r));
/** 撞到東西就選一邊繞過去 */
function around(a, m, want, r) { if (!shut(a, want, r)) { m.side = 0; return want; } m.side ||= Math.random() < .5 ? 1 : -1; for (const s of [m.side, -m.side]) for (let i = 1; i < 9; i++) if (!shut(a, want + s * i * .39, r)) { m.side = s; return want + s * i * .39; } return want + Math.PI; }
export function casual(sim, id, m, o) {
  const s = sim.s, a = sim.actor(id); if (!a || a.act === 'dead' || s.phase !== 'play') return; const nian = a.role === 'nian';
  if (!m.v) Object.assign(m, { t: 0, v: [], lag: R(...o.lag), next: 0, go: a.yaw, sp: 1, at: [0, 0, 0].map(() => R(.3, 2)), cool: [0, 0, 0], way: null, till: 0 });
  m.t += DT; m.v.push({ t: m.t, f: s.actors.filter(f => f.role !== a.role && f.act !== 'dead').map(f => ({ x: f.x, z: f.z, act: f.act })) }); while (m.v.length > 1 && m.v[1].t <= m.t - m.lag) m.v.shift();   // 看到的是 0.2～0.4 秒前的對手
  for (let i = 0; i < 3; i++) if (a.cd[i] > 0) m.cool[i] = 1; else if (m.cool[i]) { m.cool[i] = 0; m.at[i] = m.t + R(...(nian ? o.nPress : o.press)); }
  const foes = m.v[0].f, dist = f => hyp(f.x - a.x, f.z - a.z), best = l => l.reduce((b, f) => !b || dist(f) < dist(b) ? f : b, null), ready = i => (a.act === 'idle' || a.act === 'run') && a.cd[i] <= 0 && m.t >= m.at[i];
  if ((m.next -= DT) <= 0) {
    m.next = R(.12, .2); let want;
    if (nian) { const t = best(foes.filter(f => f.act !== 'fly' && f.act !== 'down')) || best(foes); if (!t) return; const g = best(s.gifts.filter(g => g.t > GIFT.fall - .3 && dist(g) < 3)), q = g && dist(g) < dist(t) ? g : t; want = Math.atan2(q.x - a.x, q.z - a.z); m.sp = q === t && dist(t) < .9 * scaleOf(a) + .3 ? 0 : o.speed; m.tgt = t; }
    else {
      const n = best(foes), g = best(s.gifts.filter(g => g.t > GIFT.fall - 1)); if (n && dist(n) < 3 && (m.run ??= Math.random() < o.flee)) want = Math.atan2(a.x - n.x, a.z - n.z); else if (g) want = Math.atan2(g.x - a.x, g.z - a.z);
      else { if (!m.way || m.t > m.till || dist(m.way) < .8) { do m.way = { x: R(-12, 12), z: R(-12, 12) }; while (solid(m.way.x, m.way.z, .6)); m.till = m.t + R(1, 3); m.run = undefined; } want = Math.atan2(m.way.x - a.x, m.way.z - a.z); } if (m.t > m.till) { m.run = undefined; m.till = m.t + R(1, 3); } m.sp = 1;
    }
    m.go = around(a, m, want, nian ? NIAN.r : HUMAN.r);
  }
  sim.input(id, Math.sin(m.go) * m.sp, Math.cos(m.go) * m.sp, m.go);
  if (nian) {
    const t = m.tgt; if (!t) return; const k = scaleOf(a), d = dist(t), up = t.act !== 'fly' && t.act !== 'down', yaw = Math.atan2(t.x - a.x, t.z - a.z);
    if (ready(2) && (foes.some(f => f.act !== 'fly' && f.act !== 'down' && dist(f) < 2.2 * k) || seenBy(warnsOf(s), 'nian').some(w => w.shape === 'circle' ? dist(w) < w.r && w.dur - w.t < .6 : Math.abs((a.x - w.x) * Math.cos(w.yaw) - (a.z - w.z) * Math.sin(w.yaw)) < 1 && (a.x - w.x) * Math.sin(w.yaw) + (a.z - w.z) * Math.cos(w.yaw) > 0)) && sim.skill(id, 2, m.go)) return;
    if (up && d < NIAN.butt.r * k * .9 && ready(1)) { if (sim.skill(id, 1, yaw + bell(.15))) m.at[1] = m.t + NIAN.butt.total + R(...o.nPress); }
    else if (up && d < NIAN.charge.dist * .9 && ready(0)) sim.skill(id, 0, yaw + bell(.1));
  } else { const n = best(foes); if (!n) return; for (const i of [1, 2, 0]) if (ready(i) && sim.skill(id, i, i === 2 && Math.random() < o.atNian ? Math.atan2(n.x - a.x, n.z - a.z) + bell(o.aim) : m.go)) return; }
}
export function play(n, k, N, o, hp = 0) {
  let seed = 7; const old = Math.random; Math.random = () => { let t = seed = seed + 0x6D2B79F5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const r = { n, k, hpMax: 0, win: 0, left: 0, sec: 0, hit: 0, shot: 0, knock: 0, gn: 0, gh: 0, stuck: 0, alive: 0 }; for (let g = 0; g < N; g++) { const P = [...Array(n)].map((_, i) => ({ id: i + 1, role: i < k ? 'nian' : 'human' })), s = Sim.create(P, g + 1); if (hp) for (const a of s.s.actors) if (a.role === 'nian') a.hp = a.hpMax = hp; const mem = P.map(() => ({})), last = {}; while (s.s.phase !== 'end') { P.forEach((p, i) => (o.npc && i !== (o.me === 'nian' ? 0 : o.me ? k : -1) ? botThink : casual)(s, p.id, mem[i], o)); s.step(); for (const e of s.take()) { if (e.t === 'hit') r.hit++; else if (e.t === 'throw' || e.t === 'rocket') r.shot++; else if (e.t === 'knock') r.knock++; else if (e.t === 'gift') P[e.by - 1].role === 'nian' ? r.gn++ : r.gh++; } if (s.s.phase === 'play') for (const a of s.s.actors) { const l = last[a.id]; r.alive++; if (!l || hyp(a.x - l.x, a.z - l.z) > .3 || hyp(a.mx, a.mz) < .3 || (a.act !== 'run' && a.act !== 'idle')) last[a.id] = { x: a.x, z: a.z, t: 0 }; else if ((l.t += DT) > 1) r.stuck++; } } if (s.s.winner === 'human') r.win++; const l = s.s.actors.filter(a => a.role === 'nian'); r.hpMax = l[0].hpMax; r.left += l.reduce((t, a) => t + a.hp, 0) / l.length / r.hpMax; r.sec += 60 - s.s.left; }
  Math.random = old; for (const f of ['win', 'left']) r[f] = r[f] / N * 100; for (const f of ['sec', 'hit', 'shot', 'knock', 'gn', 'gh']) r[f] /= N; r.stuck = r.stuck / r.alive * 100; return r;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const [N, name, ...L] = process.argv.slice(2), o = Object.assign({}, BASE, ...name.split(',').map(k => OPTS[k])); for (const x of L) { const [n, k, hp] = x.split(':').map(Number), r = play(n, k, +N, o, hp); console.log(`${name.padEnd(6)} ${n} 人 年獸 ${k} 血 ${r.hpMax}：一般人 ${r.win.toFixed(0)}%，剩血 ${r.left.toFixed(0)}%，${r.sec.toFixed(0)} 秒，丟中 ${r.hit.toFixed(0)}/${r.shot.toFixed(0)}，被打飛 ${r.knock.toFixed(0)}，紅包 人 ${r.gh.toFixed(1)} 獸 ${r.gn.toFixed(1)}，卡住 ${r.stuck.toFixed(1)}%`); } }
