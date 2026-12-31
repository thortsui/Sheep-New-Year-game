// NPC 玩家的腦袋：純邏輯，只在房主執行，每個模擬步呼叫一次 botThink()。難度只有一種（普通），數值在 config.js 的 BOT。
// 公平原則：NPC 只用真人看得到的東西——對手的位置與動作（晚一點點才看到）、seenBy() 過濾後的對方預警、地上的羊毛和紅包、對手看得出來的體型、自己的冷卻。
// 不讀對手的冷卻、搖桿輸入，也不讀飛行物的落點（那要從預警看）。年獸的衝撞和頂沒有預警，只能看牠的動作和距離。操作也和真人一樣只有 sim.input() 和 sim.skill()。
// 記憶 mem 不進快照：換房主後新房主用空的記憶接著想，角色狀態本來就在快照裡。
import { ARENA, HUMAN, NIAN, BOT, GIFT } from './config.js';
import { DT, radius, scaleOf, warnsOf, seenBy, wrap } from './sim.js';

const hyp = Math.hypot, rnd = (a, b) => a + Math.random() * (b - a), chance = p => Math.random() < p, bell = s => (Math.random() + Math.random() + Math.random() - 1.5) * s;
const DIRS = 16, STEP = Math.PI * 2 / DIRS, LOOK = [[.6, 1], [1.4, .7], [2.6, .4]];   // 往前看幾公尺、各佔多少份量
const FAR = { down: 1, fly: 1 };

/** 這一點站不站得下（障礙物、圍牆） */
const solid = (x, z, r) => Math.abs(x) > ARENA.half + .02 || Math.abs(z) > ARENA.half + .02 || ARENA.blocks.some(b => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r);
const shutAt = (a, yaw, r) => solid(a.x + Math.sin(yaw) * .6, a.z + Math.cos(yaw) * .6, r) || solid(a.x + Math.sin(yaw) * 1.3, a.z + Math.cos(yaw) * 1.3, r);
/** 兩點之間有沒有被障礙物擋住 */
function clear(a, b, r) { const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(hyp(dx, dz) / .5); for (let i = 1; i < n; i++) if (solid(a.x + dx * i / n, a.z + dz * i / n, r)) return false; return true; }
/** 這一點在不在預警範圍裡 */
function inWarn(w, x, z, pad) {
  const dx = x - w.x, dz = z - w.z, d = hyp(dx, dz); if (w.shape === 'circle') return d <= w.r + pad;
  if (w.shape === 'fan') return d <= w.r + pad && (d < .6 || Math.abs(wrap(Math.atan2(dx, dz) - w.yaw)) <= w.angle / 2 + .15);
  const s = Math.sin(w.yaw), c = Math.cos(w.yaw), along = dx * s + dz * c; return along > -pad && along < w.len + pad && Math.abs(dx * c - dz * s) <= w.width / 2 + pad;
}

/** 一隻年獸要應付幾個人：0＝一對一，1＝一對五，最多 1.1。人越多年獸越分心，喘氣也越久（血量跟著人數變多，這樣才不會越多人越打不贏） */
const crowd = s => { let n = 0, h = 0; for (const a of s.actors) if (a.role === 'human') h++; else if (a.act !== 'dead') n++; return Math.min(1.1, Math.max(0, (h / Math.max(1, n) - 1) / 4)); };

/** 看一眼：記下現在的畫面，回傳「反應時間之前」看到的對手，和已經注意到的預警 */
function look(s, a, m, E) {
  const foes = []; for (const f of s.actors) if (f.role !== a.role && f.act !== 'dead') foes.push({ id: f.id, x: f.x, z: f.z, vx: f.vx, vz: f.vz, act: f.act, big: (scaleOf(f) - 1) * radius(f.role) });
  m.views.push({ t: m.t, foes }); while (m.views.length > 1 && m.views[1].t <= m.t - m.lag) m.views.shift();
  const now = new Map(); for (const w of seenBy(warnsOf(s), a.role)) {
    const key = w.shape + w.x.toFixed(1) + ',' + w.z.toFixed(1), old = m.warns.get(key), behind = Math.abs(wrap(Math.atan2(w.x - a.x, w.z - a.z) - a.yaw)) > 1.9;   // 背後的東西鏡頭照不到，比較晚發現
    now.set(key, old ? Object.assign(old, { w }) : { w, at: m.t + rnd(...E.react) + (behind ? E.behind : 0), miss: chance(E.miss + (a.role === 'nian' ? m.crowd * BOT.nian.crowdMiss + (w.shape === 'circle' ? BOT.nian.blind : 0) : 0)), dash: chance(BOT.human.dashOut), puff: chance(BOT.nian.puffOne) });
  }
  const lie = m.lie ||= new Map(); for (const f of m.views[0].foes) if (!FAR[f.act]) lie.delete(f.id); else if (!lie.has(f.id)) lie.set(f.id, m.t);   // 看到誰被打飛，就記得他躺多久了
  m.warns = now; let l = [...now.values()].filter(q => !q.miss && q.at <= m.t);
  if (l.length > E.focus) { const far = q => hyp(q.w.x - a.x, q.w.z - a.z) - (inWarn(q.w, a.x, a.z, .4) ? 20 : 0); l = l.sort((p, q) => far(p) - far(q)).slice(0, E.focus); }   // 注意力有限：同時只顧得了幾個，人多圍攻就會漏掉
  return { foes: m.views[0].foes, warns: l };
}

/** 往 want 走，但避開障礙物、牆和危險範圍；回傳方向。被擋住時選定一邊繞過去，不會左右搖擺 */
function steer(a, m, want, warns, r, pad) {
  if (shutAt(a, want, r)) {
    const turn = side => { for (let i = 1; i <= DIRS * .6; i++) if (!shutAt(a, want + side * i * STEP, r)) return i; return 99; };
    if (!m.around) { const l = turn(1), q = turn(-1); m.around = l < q ? 1 : q < l ? -1 : chance(.5) ? 1 : -1; } let i = turn(m.around); if (i > 90) i = turn(m.around = -m.around); want += m.around * Math.min(i, DIRS / 2) * STEP;
  } else m.around = 0;
  let best = want, top = -1e9; for (let i = 0; i < DIRS; i++) {
    const d = want + i * STEP; let v = Math.cos(d - want) + Math.cos(d - m.dir) * .12; const sx = Math.sin(d), cz = Math.cos(d);
    for (const [l, k] of LOOK) { const x = a.x + sx * l, z = a.z + cz * l; if (solid(x, z, r)) v -= 2.2 * k; for (const q of warns) if (inWarn(q.w, x, z, pad(q.w))) v -= 1.8 * k; }
    if (v > top) { top = v; best = d; }
  }
  return wrap(best);
}

/** 每個模擬步呼叫一次；mem 是給每個 NPC 的記憶（一開始給空物件） */
export function botThink(sim, id, mem) {
  const s = sim.s, a = sim.actor(id), m = mem; if (!a || a.act === 'dead' || s.phase !== 'play') return;
  if (m.t === undefined) Object.assign(m, { t: 0, next: rnd(0, BOT.think), views: [], warns: new Map(), lag: rnd(...(a.role === 'human' ? BOT.human.see : BOT).lag), dir: a.yaw, go: a.yaw, sp: 0, side: chance(.5) ? 1 : -1, mood: 0, ready: [rnd(.5, 2), rnd(.2, 1.5), rnd(1, 3)], cool: [false, false, false], x: a.x, z: a.z, still: 0, free: 0, tgt: 0, rest: 0, was: '' });
  m.t += DT; if ((m.next -= DT) <= 0) { m.next = BOT.think * rnd(.8, 1.25); decide(sim, s, a, m); }
  const d = wrap(m.go - m.dir), k = BOT.turn * DT; m.dir = wrap(m.dir + Math.max(-k, Math.min(k, d)));   // 轉身要時間，不會瞬間掉頭
  sim.input(id, Math.sin(m.dir) * m.sp, Math.cos(m.dir) * m.sp, m.dir);
}

function decide(sim, s, a, m) {
  m.crowd = crowd(s); const P = a.role === 'nian' ? BOT.nian : BOT.human, v = look(s, a, m, P.see || BOT), busy = a.act !== 'idle' && a.act !== 'run';
  for (let i = 0; i < 3; i++) { if (a.cd[i] > 0) m.cool[i] = true; else if (m.cool[i]) { m.cool[i] = false; m.ready[i] = m.t + rnd(...P.wait[i]); } }   // 冷卻好了也不會馬上按
  if (s.rage > 0) { m.rest = 0; for (let i = 0; i < 3; i++) m.ready[i] = Math.min(m.ready[i], m.t); }   // 狂暴模式（全場都看得到）：能放就放
  if ((m.mood -= BOT.think) <= 0) { m.mood = rnd(.8, 2.4); if (chance(.55)) m.side = -m.side; m.wob = rnd(-.35, .35); m.pref = rnd(...BOT.human.keep); m.greedy = chance(BOT.human.greedy); m.lazy = chance(P.lazy); m.gift = chance(P.gift); m.pace = rnd(...BOT.nian.pace); }
  // 想走卻一直在原地（推牆或左右猶豫）：換個方向走一下
  if (busy || m.sp < .3 || hyp(a.x - m.x, a.z - m.z) > .3) { m.x = a.x; m.z = a.z; m.still = m.t; } if (m.t - m.still > .6) { m.still = m.t; m.free = m.t + .7; m.esc = rnd(-Math.PI, Math.PI); m.around = 0; }
  if (!v.foes.length) { m.sp = 0; return; }
  if (m.was === 'charge' || m.was === 'butt') { if (!busy) { const c = m.crowd; if (chance((m.was === 'charge' ? P.restCharge : P.restButt) + c * P.crowdRest)) m.rest = m.t + rnd(...P.rest) * (1 + c * .4); } } m.was = a.act;
  (a.role === 'nian' ? nian : human)(sim, s, a, m, v, busy); if (m.t < m.free) { m.go = steer(a, m, m.esc, v.warns, radius(a.role), () => .4); m.sp = 1; }
}

/** 想撿的紅包：近的、快落地或已經落地的；ok 可以再過濾（例如旁邊有年獸） */
function giftFor(s, a, m, far, ok = () => true) { if (!m.gift) return null; let g = null, e = far; for (const o of s.gifts) { const d = hyp(o.x - a.x, o.z - a.z); if (d < e && o.t > GIFT.fall - 1 && ok(o)) { e = d; g = o; } } return g; }

/* ================= 一般人 ================= */
function human(sim, s, a, m, v, busy) {
  const H = BOT.human; let t = null, d = 1e9; for (const f of v.foes) { const e = hyp(f.x - a.x, f.z - a.z) - Math.max(0, f.big); if (e < d) { d = e; t = f; } }
  const aim = Math.atan2(t.x - a.x, t.z - a.z), pad = () => .35, hot = v.warns.filter(q => inWarn(q.w, a.x, a.z, .3)), can = i => !busy && a.cd[i] <= 0 && m.t >= m.ready[i], safe = d > H.safe;
  // 走位：太近就跑、太遠就靠近，其他時候繞著走；離同伴太近會散開
  let x = 0, z = 0; const add = (yaw, k) => { x += Math.sin(yaw) * k; z += Math.cos(yaw) * k; };
  if (d < m.pref - 1.5) add(aim + Math.PI + m.side * .7, 1.6); else if (d > m.pref + 2) add(aim + m.side * .5, 1); else add(aim + m.side * 1.57, .8);
  for (const f of v.foes) if (f !== t) { const e = hyp(f.x - a.x, f.z - a.z); if (e < 6) add(Math.atan2(a.x - f.x, a.z - f.z), 1.2 * (1 - e / 6)); }
  for (const b of s.actors) if (b !== a && b.role === 'human') { const e = hyp(b.x - a.x, b.z - a.z); if (e < H.space) add(e > .1 ? Math.atan2(a.x - b.x, a.z - b.z) : m.dir, 1.3 * (1 - e / H.space)); }
  if (d < 8) { const w = ARENA.half - 2.5; if (Math.abs(a.x) > w) add(a.x > 0 ? -Math.PI / 2 : Math.PI / 2, .9); if (Math.abs(a.z) > w) add(a.z > 0 ? Math.PI : 0, .9); }   // 不要被逼到牆角
  if (m.greedy && safe) { let w = null, e = H.woolFar; for (const o of s.wools) { const q = hyp(o.x - a.x, o.z - a.z); if (q < e && v.foes.every(f => hyp(f.x - o.x, f.z - o.z) > 4.5)) { e = q; w = o; } } if (w) { x = w.x - a.x; z = w.z - a.z; } }
  const g = d > 2.6 && giftFor(s, a, m, H.giftFar, o => v.foes.every(f => { const e = hyp(f.x - o.x, f.z - o.z); return e > 2.5 && e > hyp(o.x - a.x, o.z - a.z) * .8; })); if (g) { x = g.x - a.x; z = g.z - a.z; }   // 比年獸先到得了才去
  m.go = steer(a, m, Math.atan2(x, z) + (hot.length ? 0 : m.wob), v.warns, HUMAN.r, pad); m.sp = hot.length || g || d < m.pref ? 1 : m.lazy ? .35 : .8;
  if (busy) return;
  // 技能：逃命衝刺 → 沖天炮 → 鞭炮
  const near = Math.max(0, ((a.x - t.x) * t.vx + (a.z - t.z) * t.vz) / (d + .01));   // 牠往我這邊靠近的速度
  const run = v.foes.find(f => f.act === 'charge' && inWarn({ shape: 'line', x: f.x, z: f.z, yaw: Math.atan2(f.vx, f.vz), len: NIAN.charge.dist, width: NIAN.charge.width }, a.x, a.z, .4));   // 看到牠正朝我衝過來（看到時已經晚了 lag 秒，多半來不及）：往旁邊閃
  if (run && a.cd[0] <= 0) { const y = Math.atan2(run.vx, run.vz), k = (a.x - run.x) * Math.cos(y) - (a.z - run.z) * Math.sin(y) < 0 ? -1 : 1; if (sim.skill(a.id, 0, y + k * Math.PI / 2)) { m.dir = m.go = wrap(y + k * Math.PI / 2); return; } }
  if (a.cd[0] <= 0 && (hot.some(q => q.dash) || (d - near * H.brace < H.panic && t.act !== 'stun' && can(0) && chance(.35)))) { if (sim.skill(a.id, 0, m.go)) { m.dir = m.go; return; } }
  if (hot.length || t.act === 'puff') return; const slip = () => chance(H.slip) ? H.slipBy : 1;
  const slow = hyp(t.vx, t.vz) < 1.5 || t.act === 'charge_end' || t.act === 'butt' || t.act === 'stun';
  if (can(2) && d > H.rocket[0] && d < H.rocket[1] && chance(s.rage > 0 ? BOT.rage.rocket : slow ? .5 : .16) && clear(a, t, .3)) {
    const T = HUMAN.rocket.warn + d / HUMAN.rocket.speed, k = t.act === 'charge' || t.act === 'stun' ? 0 : rnd(...H.lead), px = t.x + t.vx * T * k, pz = t.z + t.vz * T * k; if (sim.skill(a.id, 2, Math.atan2(px - a.x, pz - a.z) + bell(H.miss * slip()))) return;
  }
  let air = 0; for (const q of s.shots) if (q.kind === 'cracker' && !q.reflected) air++;   // 同伴正在丟、或已經在天上的鞭炮（都看得到）就先等等，不要一起浪費
  if (can(1) && d > 2.5 && chance(s.rage > 0 ? BOT.rage.throw : (slow ? H.punish : H.wild) / (1 + air * H.turns))) {   // 準備加飛行要一段時間才炸，所以丟在年獸要跑到的地方；牠追到人就會停，不會抓超過自己
    const v = hyp(t.vx, t.vz), l = t.act === 'charge' || t.act === 'stun' ? 0 : Math.min(v * (HUMAN.throw.warn + HUMAN.throw.fly) * rnd(...H.throwLead), d * .8), k = v > .5 ? l / v : 0, off = H.throwMiss * slip(); sim.skill(a.id, 1, aim, { x: t.x + t.vx * k + bell(off), z: t.z + t.vz * k + bell(off) });
  }
}

/* ================= 年獸 ================= */
function nian(sim, s, a, m, v, busy) {
  const N = BOT.nian, pad = w => w.shape === 'circle' ? .3 : .75; let t = null, top = 1e9;
  // 追誰：近的、還站著的、沒有別隻年獸在追的；剛鎖定的人比較不會換
  for (const f of v.foes) {
    let e = hyp(f.x - a.x, f.z - a.z) + (FAR[f.act] ? (HUMAN.up - (m.t - (m.lie.get(f.id) ?? m.t)) < BOT.lie.soon ? BOT.lie.near : BOT.lie.far) : 0) - (f.id === m.tgt ? 2 : 0); for (const b of s.actors) if (b !== a && b.role === 'nian' && b.act !== 'dead' && hyp(b.x - f.x, b.z - f.z) < 3.5) e += 4;
    if (e < top) { top = e; t = f; }
  }
  m.tgt = t.id; const d = hyp(t.x - a.x, t.z - a.z), up = !FAR[t.act], aim = Math.atan2(t.x - a.x, t.z - a.z), can = i => !busy && a.cd[i] <= 0 && m.t >= m.ready[i], hot = v.warns.filter(q => inWarn(q.w, a.x, a.z, pad(q.w)));
  const k = Math.min(.5, d / 9), lx = t.x + t.vx * k * (up ? 1 : 0), lz = t.z + t.vz * k * (up ? 1 : 0);
  const size = scaleOf(a), g = giftFor(s, a, m, N.giftFar, o => !up || hyp(o.x - a.x, o.z - a.z) < d + 2);   // 紅包順路才撿，不會丟下眼前的人跑很遠；大家都躺著就趁機去撿
  m.go = g ? steer(a, m, Math.atan2(g.x - a.x, g.z - a.z), v.warns, NIAN.r, pad) : steer(a, m, Math.atan2(lx - a.x, lz - a.z) + (d > 3 ? m.wob : 0), v.warns, NIAN.r, pad); m.sp = !up && d < 2.6 && !g ? 0 : hot.length ? 1 : m.lazy ? N.pace[0] : m.pace; if (m.t < m.rest && !hot.length) m.sp = 0; if (busy) return;   // 攻擊完會喘口氣，這是一般人的機會
  // 變澎：一次好幾發要中，或偶爾單發也擋
  const soon = hot.filter(q => q.w.shape !== 'circle' || q.w.dur - q.w.t < BOT.nian.soon); if (a.cd[2] <= 0 && (soon.length >= 2 ? chance(N.puffMany) : soon.some(q => q.puff))) { if (sim.skill(a.id, 2, m.dir)) return; }
  if (!up || m.t < m.rest) return; const late = m.t >= m.ready[1];
  if (d < N.buttFar + (size - 1) * NIAN.butt.r * .7 && late && chance(N.butt)) { m.ready[1] = m.t + NIAN.butt.total + rnd(...N.wait[1]); if (sim.skill(a.id, 1, aim + bell(.5))) return; }
  if (can(0) && d > N.charge[0] && d < N.charge[1] && chance(s.rage > 0 ? BOT.rage.charge : .3) && clear(a, t, NIAN.r)) {
    const T = d / (NIAN.charge.dist / NIAN.charge.time), q = rnd(...N.lead); sim.skill(a.id, 0, Math.atan2(t.x + t.vx * T * q - a.x, t.z + t.vz * T * q - a.z) + bell(N.miss));
  }
}
