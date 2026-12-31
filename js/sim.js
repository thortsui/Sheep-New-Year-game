// 遊戲規則：純邏輯，不碰 DOM、three.js、時間與網路。只在房主執行；訪客只用 walk() 預測自己、用 pose/warnsOf 算畫面。
// state 是單純的物件，dump() 可以轉 JSON，pack()/unpack() 是網路用的精簡格式；兩種都能接續（換房主）。
import { ARENA, GAME, HUMAN, NIAN, KNOCK, WOOL, GIFT, nianHp, nianFast, coolScale } from './config.js';

export const DT = 1 / GAME.tick;
const SLACK = 1e-3;   // 時間打包成毫秒再接續會差一點點，準備時間到了沒有要留這麼多餘裕，換房主才不會晚一步
const ENDUP = 1.2;   // 分出勝負時還躺著的人，最多再躺這麼久就起來
export const ACTS = ['idle', 'run', 'charge', 'charge_end', 'butt', 'puff', 'dash', 'throw', 'rocket_warn', 'rocket', 'fly', 'down', 'dead', 'stun'];
const FREE = new Set(['idle', 'run', 'throw', 'puff']);      // 這些動作期間可以走路
const PHASES = ['countdown', 'play', 'end'], G = 18, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, hyp = Math.hypot;
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const radius = role => role === 'nian' ? NIAN.r : HUMAN.r;
export const isFree = act => FREE.has(act);
/** 紅包效果：年獸的體型倍率（變大、縮小），其他人和其他效果都是 1 */
export const scaleOf = a => a.buff === 'big' ? GIFT.big : a.buff === 'small' ? GIFT.small : 1;
/** 和障礙物碰撞的半徑：變大時維持原本大小，才不會卡在牆邊或石桌旁；和人接觸另外用 scaleOf 放大 */
const wallR = (role, buff) => radius(role) * (buff === 'small' ? GIFT.small : 1);
/** 動作快幾倍：縮小的年獸衝撞、頂都是兩倍速（變澎不加速，免得免疫時間變短） */
export const rateOf = a => a.buff === 'small' && /^(charge|butt)/.test(a.act) ? GIFT.fast : 1;

/* ================= 移動與碰撞 ================= */
/** 把圓推出障礙物與場外；回傳有沒有碰到 */
function pushOut(p, r) {
  let hit = false; const H = ARENA.half;
  for (const b of ARENA.blocks) {
    const dx = p.x - b.x, dz = p.z - b.z, cx = clamp(dx, -b.hx, b.hx), cz = clamp(dz, -b.hz, b.hz), ex = dx - cx, ez = dz - cz, d = hyp(ex, ez);
    if (d >= r) continue;
    hit = true;
    if (d > 1e-6) { p.x = b.x + cx + ex / d * r; p.z = b.z + cz + ez / d * r; }
    else if (b.hx - Math.abs(dx) < b.hz - Math.abs(dz)) p.x = b.x + (dx < 0 ? -1 : 1) * (b.hx + r);
    else p.z = b.z + (dz < 0 ? -1 : 1) * (b.hz + r);
  }
  if (Math.abs(p.x) > H) { p.x = clamp(p.x, -H, H); hit = true; }
  if (Math.abs(p.z) > H) { p.z = clamp(p.z, -H, H); hit = true; }
  return hit;
}
/** 移動一段距離，太快時分段，不會穿過障礙物 */
export function slide(p, dx, dz, r) {
  const n = Math.max(1, Math.ceil(hyp(dx, dz) / 0.25)); let hit = false;
  for (let i = 0; i < n; i++) { p.x += dx / n; p.z += dz / n; if (pushOut(p, r)) hit = true; }
  return hit;
}
/** 跑速（公尺／秒）。humans 是這一局的一般人數（state.humans），年獸的跑速看它；房主和訪客都要傳同一個 */
export const speedOf = (role, act, buff, humans) => HUMAN.speed * (role === 'nian' ? nianFast(humans) : 1) * (act === 'puff' ? NIAN.puff.move : 1) * (buff === 'small' ? GIFT.fast : 1);
/** 走路一步；房主和訪客的預測用同一份 */
export function walk(p, role, act, mx, mz, dt, buff, humans) { const v = speedOf(role, act, buff, humans), l = hyp(mx, mz), k = l > 1 ? 1 / l : 1; return slide(p, mx * k * v * dt, mz * k * v * dt, wallR(role, buff)); }
/** 衝撞往 yaw 前進 d 公尺；撞到牆或障礙物就停在那裡並回傳 true。只是擦過邊不算。分小段走，不會穿過去；房主和訪客的預測用同一份 */
export function rush(p, yaw, d, buff) {
  const n = Math.max(1, Math.ceil(d / .2)), sx = Math.sin(yaw) * d / n, cz = Math.cos(yaw) * d / n, r = wallR('nian', buff);
  for (let i = 0; i < n; i++) { const x = p.x, z = p.z; slide(p, sx, cz, r); if ((p.x - x) * sx + (p.z - z) * cz < (sx * sx + cz * cz) * .85) return true; } return false;
}
/** 年獸照現在的速度再過 sec 秒會在哪（畫面推算用）：衝撞只推到衝完為止，不會推過頭再拉回來，也不會穿牆 */
export function coast(a, sec) {
  const p = { x: a.x, z: a.z }; if (a.act === 'charge') rush(p, a.yaw, NIAN.charge.dist / NIAN.charge.time * Math.min(sec * rateOf(a), Math.max(0, NIAN.charge.time - a.actT)), a.buff);
  else if (isFree(a.act)) slide(p, a.vx * sec, a.vz * sec, wallR('nian', a.buff)); return p;
}
/** 叫人：兩個分身現在的位置（左、右），由本體的位置和方向算出，不另外存。旁邊有牆或障礙物時靠過來貼著，所以分身不會在牆裡，也不會和本體隔著東西；gap＝離本體幾公尺 */
export function twins(a) {
  const H = ARENA.half + .02, r = NIAN.r - .02, n = Math.ceil(GIFT.twin / .1), ok = (x, z) => Math.abs(x) <= H && Math.abs(z) <= H && !ARENA.blocks.some(b => hyp(Math.max(0, Math.abs(x - b.x) - b.hx), Math.max(0, Math.abs(z - b.z) - b.hz)) < r);
  return [1, -1].map(side => { const ux = Math.cos(a.yaw) * side, uz = -Math.sin(a.yaw) * side; let i = 0; while (i < n && ok(a.x + ux * GIFT.twin * (i + 1) / n, a.z + uz * GIFT.twin * (i + 1) / n)) i++; const gap = GIFT.twin * i / n; return { x: a.x + ux * gap, z: a.z + uz * gap, gap, side }; });
}
/** 兩點之間有沒有障礙物；分身打人要看得到才算，不能隔著東西打 */
const clear = (x, z, tx, tz) => { const n = Math.ceil(hyp(tx - x, tz - z) / .1); for (let i = 0; i <= n; i++) if (inBlock(x + (tx - x) * i / (n || 1), z + (tz - z) * i / (n || 1), 0)) return false; return true; };
/** 年獸出招的位置：本體，有「叫人」時再加兩個分身 */
const bodies = a => a.buff === 'twin' ? [a, ...twins(a)] : [a];
const inBlock = (x, z, r) => ARENA.blocks.some(b => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r);

/** 鞭炮瞄準的落點：離丟的人最遠 HUMAN.throw.max，而且在場內 */
export function landing(a, x, z) { const dx = x - a.x, dz = z - a.z, k = Math.min(1, HUMAN.throw.max / (hyp(dx, dz) || 1)), H = ARENA.half; return { x: clamp(a.x + dx * k, -H, H), z: clamp(a.z + dz * k, -H, H) }; }

/* ================= 飛行物 ================= */
/** 鞭炮在 t 秒時的位置（落地 y＝0） */
function arc(s) { const k = clamp(s.t / s.dur, 0, 1), lift = s.y0 * (1 - k); return { x: s.x + (s.tx - s.x) * k, y: lift + 4 * s.high * k * (1 - k), z: s.z + (s.tz - s.z) * k }; }
/** 給畫面用：位置與速度方向（單位向量） */
export function pose(s) {
  if (s.kind === 'rocket') return { x: s.x + Math.sin(s.yaw) * s.gone, y: HUMAN.rocket.y, z: s.z + Math.cos(s.yaw) * s.gone, dx: Math.sin(s.yaw), dy: 0, dz: Math.cos(s.yaw) };
  const p = arc(s), k = clamp(s.t / s.dur, 0, 1), vx = (s.tx - s.x) / s.dur, vz = (s.tz - s.z) / s.dur, vy = (-s.y0 + 4 * s.high * (1 - 2 * k)) / s.dur, l = hyp(vx, vy, vz) || 1;
  return { ...p, dx: vx / l, dy: vy / l, dz: vz / l };
}
/** 沖天炮每秒飛幾公尺；被年獸彈回來的比較慢 */
const speedOfShot = s => s.reflected ? NIAN.puff.back.speed : HUMAN.rocket.speed;
/** 還沒射出去（沖天炮準備中，t 從 −準備秒數 數到 0），或往回推到還沒丟出去、彈回來的時候：t 是負的，不能畫、不會打到東西 */
export const early = s => s.t < 0;
/** 把飛行物往前推 dt 秒，負的就是往回（畫面內插、外插用，不判定） */
export const advance = (s, dt) => { const t = s.t + dt; return s.kind === 'rocket' ? { ...s, t, gone: clamp(s.gone + (Math.max(0, t) - Math.max(0, s.t)) * speedOfShot(s), 0, s.range) } : { ...s, t: Math.min(s.dur, t) }; };
/** 沖天炮從 from 公尺處再飛到 to 公尺，中間會先碰到牆或障礙物的話回傳那裡（畫面外插用，才不會畫到牆的另一邊） */
export function reach(s, from, to) { const sx = Math.sin(s.yaw), cz = Math.cos(s.yaw); for (let g = from; g < to; g += .2) if (blocked(s.x + sx * g, s.z + cz * g)) return g; return to; }
const blocked = (x, z) => Math.abs(x) > ARENA.half + .4 || Math.abs(z) > ARENA.half + .4 || inBlock(x, z, .05);

/** 大顆砲的倍率 */
export const bigOf = q => q.big ? GIFT.huge : 1;
/** 這次要發射的角度偏移：三連發是中間、左、右 */
const fan = a => a.buff === 'triple' ? [0, -GIFT.spread, GIFT.spread] : [0];

/** 丟鞭炮、射沖天炮瞄哪裡：回傳鞭炮的落點 near 和面向 yaw；沒有年獸可以瞄就回傳 null。to 不給就丟向最近的活年獸 */
export function aimed(a, actors, i, yaw, to) {
  let near = null; if (i === 1) { near = to ? landing(a, to.x, to.z) : nearest(a, actors); if (!near) return null; if (to && hyp(near.x - a.x, near.z - a.z) > .3) yaw = Math.atan2(near.x - a.x, near.z - a.z); }
  return { near, yaw: Number.isFinite(yaw) ? wrap(yaw) : a.yaw };
}
/** 一次出手會放出去的炮（i：1 鞭炮、2 沖天炮），房主和訪客的預測都用這一份。id 由呼叫的人給 */
export function launch(a, i, near) {
  const T = HUMAN.throw, H = ARENA.half, q = o => ({ id: 0, owner: a.id, reflected: false, big: a.buff === 'huge', by: 0, x: a.x, z: a.z, t: 0, y0: 0, tx: 0, tz: 0, high: 0, dur: 1, yaw: 0, gone: 0, range: 0, ...o });
  if (i === 2) return fan(a).map(o => q({ kind: 'rocket', t: -HUMAN.rocket.warn, yaw: wrap(a.yaw + o), range: HUMAN.rocket.range }));
  const dx = near.x - a.x, dz = near.z - a.z; return fan(a).map(o => { const c = Math.cos(o), n = Math.sin(o); return q({ kind: 'cracker', y0: T.hand, tx: o ? clamp(a.x + dx * c + dz * n, -H, H) : near.x, tz: o ? clamp(a.z + dz * c - dx * n, -H, H) : near.z, high: T.high, dur: T.fly }); });
}
function nearest(a, actors) { let best = null, d = 1e9; for (const n of actors) if (n.role === 'nian' && n.act !== 'dead') { const e = hyp(n.x - a.x, n.z - a.z); if (e < d) { d = e; best = n; } } return best; }

/** 目前所有的攻擊預警（年獸的衝撞、頂都沒有預警，只剩彈回去的炮）。side＝發動攻擊的一方。late＝往前推幾秒 */
export function warnsOf(st, late = 0) {
  const out = [], W = (id, side, shape, x, z, yaw, t, dur, o) => out.push({ id, side, shape, x, z, yaw, len: 0, width: 0, r: 0, angle: 0, t: Math.min(t, dur), dur, ...o });
  for (const s of st.shots) {   // 鞭炮只有飛行期間有；沖天炮按下就有，準備完剛好填滿，斷招就跟著消失
    const side = s.reflected ? 'nian' : 'human';
    if (s.kind === 'rocket') W('s' + s.id, side, 'line', s.x, s.z, s.yaw, s.reflected ? s.t + late : HUMAN.rocket.warn + s.t + late, s.reflected ? s.range / speedOfShot(s) : HUMAN.rocket.warn, { len: s.range, width: HUMAN.rocket.width * bigOf(s) });
    else W('s' + s.id, side, 'circle', s.tx, s.tz, 0, s.t + late, s.dur, { r: HUMAN.throw.r * bigOf(s) });
  }
  return out;
}
/** 【定】一般人只看得到年獸的預警，年獸只看得到一般人的；旁觀者（含倒下的年獸）兩邊都看得到 */
export const seenBy = (warns, role) => role === 'human' ? warns.filter(w => w.side === 'nian') : role === 'nian' ? warns.filter(w => w.side === 'human') : warns;
/** 這一招的冷卻是不是固定的（變澎） */
const fixCd = (role, i) => role === 'nian' && NIAN.cdFix[i];
/** 冷卻馬上歸零，固定冷卻的招照樣倒數 */
const clearCd = a => { a.cd = a.cd.map((c, i) => fixCd(a.role, i) ? c : 0); };
/** 三個技能的冷卻總秒數；人多、buff 是 cool 時縮短，固定冷卻的招不變 */
export const cdMax = (role, humans, buff = '') => role === 'nian' ? NIAN.cd.map((c, i) => fixCd(role, i) ? c : c * coolScale(humans) * (buff === 'cool' ? GIFT.cool : 1)) : HUMAN.cd.slice();
/** 掉紅包的時程：開打 e 秒後總共該掉幾個。只看時間，換房主後不會重掉或漏掉 */
export const giftsBy = e => { const T = GAME.time - GIFT.rush, k = 1e-4; return e + k < T ? Math.floor((e + k) / GIFT.every) : Math.ceil(T / GIFT.every) - 1 + Math.floor((e - T + k) / GIFT.rushEvery) + 1; };

/* ================= 模擬 ================= */
export class Sim {
  /** players：[{id, role:'nian'|'human'}] */
  static create(players, seed = 1, round = 0) {
    const nians = players.filter(p => p.role === 'nian'), humans = players.filter(p => p.role === 'human'), hp = nianHp(humans.length, nians.length);
    const st = { round: round & 255, t: 0, phase: 'countdown', pre: GAME.countdown, left: GAME.time, humans: humans.length, seed: seed >>> 0, next: 1, winner: null, rage: 0, actors: [], shots: [], wools: [], gifts: [] };
    const add = (p, role, x, z, yaw) => st.actors.push({ id: p.id, role, x, y: 0, z, yaw, vx: 0, vy: 0, vz: 0, hp: role === 'nian' ? hp : 0, hpMax: role === 'nian' ? hp : 0, cd: [0, 0, 0], act: 'idle', actT: 0, inv: 0, ax: x, az: z, mx: 0, mz: 0, ack: 0, hits: 0, knocks: 0, wool: 0, buff: '', buffT: 0, pushT: 0, pushYaw: 0, calmT: 0, dent: 0 });
    nians.forEach((p, i) => add(p, 'nian', (i - (nians.length - 1) / 2) * Math.min(3.4, 24 / Math.max(1, nians.length - 1)), -9.5, 0));
    const per = humans.length > 11 ? 10 : 6; humans.forEach((p, i) => { const row = i / per | 0, n = Math.min(per, humans.length - row * per), k = i - row * per; add(p, 'human', (k - (n - 1) / 2) * 2.4, 9.3 + row * 1.8, Math.PI); });
    return new Sim(st);
  }
  constructor(st) { this.s = st; this.events = []; }
  dump() { return JSON.parse(JSON.stringify(this.s)); }
  static load(st) { return new Sim(JSON.parse(JSON.stringify(st))); }
  actor(id) { return this.s.actors.find(a => a.id === id); }
  rnd() { let t = this.s.seed = this.s.seed + 0x6D2B79F5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  emit(t, o) { this.events.push({ t, at: this.s.t, ...o }); }
  /** 取走累積的事件 */
  take() { const e = this.events; this.events = []; return e; }

  input(id, mx, mz, yaw, ack) {
    const a = this.actor(id); if (!a || ![mx, mz, yaw].every(Number.isFinite)) return;
    const l = hyp(mx, mz), k = l > 1 ? 1 / l : 1; a.mx = mx * k; a.mz = mz * k; if (ack != null) a.ack = ack;
    if (isFree(a.act) && a.act !== 'throw' && this.s.phase !== 'end') a.yaw = wrap(yaw);   // 丟鞭炮時可以走，但臉朝著要丟的方向
  }
  /** 斷線的人原地不動 */
  halt(id) { const a = this.actor(id); if (a) a.mx = a.mz = 0; }
  /** 使用技能；不能用就回傳 false。冷卻從按下開始算。to＝{x,z} 是鞭炮的落點，不給就丟向最近的活年獸 */
  skill(id, i, yaw, to) {
    const s = this.s, a = this.actor(id); if (!a || s.phase !== 'play' || !(a.act === 'idle' || a.act === 'run') || !(i === 0 || i === 1 || i === 2) || a.cd[i] > 0) return false;
    if (a.role === 'human' && i === 1 && to && !(Number.isFinite(to.x) && Number.isFinite(to.z))) return false;
    const m = aimed(a, s.actors, a.role === 'human' ? i : 0, yaw, to); if (!m) return false; a.yaw = m.yaw;
    const act = (n) => { a.act = n; a.actT = 0; a.ax = a.x; a.az = a.z; }, at = { x: a.x, y: 0, z: a.z, id: a.id, by: a.id, yaw: a.yaw };
    a.cd[i] = s.rage > 0 && !fixCd(a.role, i) ? 0 : cdMax(a.role, s.humans, a.buff)[i];   // 狂暴模式：沒有冷卻（變澎除外），但還是要做完動作才能放下一招
    if (a.role === 'nian') {
      if (i === 0) { act('charge'); a.pushT = 0; this.emit('charge', at); } else if (i === 1) { act('butt'); this.butt(a, at); } else { act('puff'); this.emit('puff', at); }
    } else if (i === 0) { act('dash'); this.emit('dash', at); }
    else {   // 鞭炮一按就離手；沖天炮先準備，由 fly() 射出。落點、方向、幾發、多大都在按下這一刻決定
      const l = launch(a, i, m.near); for (const q of l) { q.id = this.id(); s.shots.push(q); } act(i === 1 ? 'throw' : 'rocket_warn'); if (i === 1) this.emit('throw', { ...at, ids: l.map(q => q.id) });   // ids：訪客靠它認出哪幾顆是自己畫面上先丟出去的
    }
    return true;
  }
  id() { const s = this.s, n = s.next; s.next = n % 60000 + 1; return n; }

  /** 玩家離開；有一方全走光就分出勝負 */
  remove(id) { const s = this.s; s.actors = s.actors.filter(a => a.id !== id); s.shots = s.shots.filter(q => q.owner !== id || !early(q)); if (s.phase !== 'end') this.judge(); }
  judge() {
    const s = this.s; if (s.phase === 'end') return;
    const n = s.actors.filter(a => a.role === 'nian' && a.act !== 'dead').length, h = s.actors.filter(a => a.role === 'human').length;
    if (!n) this.finish('human'); else if (!h) this.finish('nian');
  }
  finish(winner) { const s = this.s; s.phase = 'end'; s.winner = winner; s.shots = []; s.rage = 0; for (const a of s.actors) { if (a.act === 'down') a.actT = Math.max(a.actT, HUMAN.up - ENDUP); a.mx = a.mz = a.vx = a.vz = 0; if (a.act !== 'dead' && a.act !== 'fly' && a.act !== 'down') { a.act = 'idle'; a.actT = 0; } } this.emit('end', { x: 0, y: 0, z: 0, id: 0, by: 0, winner }); }
  stats() { return this.s.actors.map(a => ({ id: a.id, hits: a.hits, knocks: a.knocks, wool: a.wool })); }

  /** 走一步，固定 DT 秒 */
  step() {
    const s = this.s, dt = DT; s.t += 1000 / GAME.tick;
    if (s.phase === 'countdown') { s.pre -= dt; if (s.pre <= 1e-6) { s.pre = 0; s.phase = 'play'; } return; }
    if (s.rage > 0 && (s.rage -= dt) <= 1e-6) s.rage = 0;
    for (const a of s.actors) this.act(a, dt);
    if (s.phase === 'end') return;
    this.bump(); this.fly(dt); this.pick(); this.gifts(dt);
    s.left = Math.max(0, s.left - dt); this.judge(); if (s.phase === 'play' && s.left <= 1e-6) { s.left = 0; this.finish('nian'); }
  }
  act(a, dt) {
    const s = this.s, go = (n) => { a.act = n; a.actT = 0; }, nian = a.role === 'nian', ox = a.x, oz = a.z;
    for (let i = 0; i < 3; i++) a.cd[i] = Math.max(0, a.cd[i] - dt);
    if (a.buff && (a.buffT -= dt) <= 1e-6) this.calm(a);
    if (a.act === 'dead') return;
    if (a.calmT > 0) a.calmT = Math.max(0, a.calmT - dt);
    if (a.pushT > 0) { const P = NIAN.push, k = Math.min(dt, a.pushT) / P.time * P.dist; a.pushT = Math.max(0, a.pushT - dt); if (a.pushT < 1e-6) a.pushT = 0; slide(a, Math.sin(a.pushYaw) * k, Math.cos(a.pushYaw) * k, wallR(a.role, a.buff)); }
    if (a.act !== 'fly' && a.act !== 'down') a.inv = Math.max(0, a.inv - dt);
    const q = rateOf(a), k = scaleOf(a); a.actT += dt * q; const T = a.actT + 1e-6, sx = Math.sin(a.yaw), cz = Math.cos(a.yaw);
    if (FREE.has(a.act)) {
      const m = s.phase === 'end' ? 0 : hyp(a.mx, a.mz); if (m > .02) walk(a, a.role, a.act, a.mx, a.mz, dt, a.buff, s.humans);
      if (a.act === 'throw') { if (T >= HUMAN.throw.time) go('idle'); } else if (a.act === 'puff') { const [from, to] = NIAN.puff.push; if (T >= from && T <= to) for (const b of bodies(a)) for (const h of s.actors) if (h.role === 'human') { const dx = h.x - b.x, dz = h.z - b.z, d = hyp(dx, dz); if (d <= NIAN.puff.r * k && (b === a || clear(b.x, b.z, h.x, h.z))) this.knock(h, a, d > .05 ? Math.atan2(dx, dz) : a.yaw, 'puff'); } if (T >= NIAN.puff.time) go('idle'); }
      else if ((m > .02) !== (a.act === 'run')) go(m > .02 ? 'run' : 'idle');
    } else if (a.act === 'charge') {
      const C = NIAN.charge, d = C.dist / C.time * Math.min(dt * q, C.time - a.actT + dt * q), x = a.x, z = a.z, was = bodies(a), stop = rush(a, a.yaw, d, a.buff), over = a.actT - C.time; this.ram(a, x, z); if (was.length > 1) twins(a).forEach((b, i) => this.ram(a, was[i + 1].x, was[i + 1].z, b));
      if (stop || T >= C.time) { go('charge_end'); if (!stop) a.actT = Math.max(0, over); }   // 多出來的零頭算進收招，總時間才準
    } else if (a.act === 'charge_end') { if (T >= NIAN.charge.back) go('idle'); }
    else if (a.act === 'butt') { if (T >= NIAN.butt.total) go('idle'); }
    else if (a.act === 'stun') { if (T >= NIAN.push.time + NIAN.stun.time) go('idle'); }
    else if (a.act === 'dash') { const D = HUMAN.dash, d = D.dist / D.time * Math.min(dt, D.time - a.actT + dt); slide(a, sx * d, cz * d, HUMAN.r); if (T >= D.time) go('idle'); }
    else if (a.act === 'rocket_warn') { if (T >= HUMAN.rocket.warn - SLACK) go('rocket'); }   // 炮在同一步由 fly() 射出
    else if (a.act === 'rocket') { if (T >= HUMAN.rocket.time) go('idle'); }
    else if (a.act === 'fly') {
      const kx = a.vx, kz = a.vz; a.y += a.vy * dt - G * dt * dt / 2; a.vy -= G * dt;
      if (a.y > 1) { a.x = clamp(a.x + kx * dt, -ARENA.half, ARENA.half); a.z = clamp(a.z + kz * dt, -ARENA.half, ARENA.half); } else slide(a, kx * dt, kz * dt, HUMAN.r);
      if (a.y <= 0 && a.vy < 0) { a.y = a.vy = a.vx = a.vz = 0; slide(a, 0, 0, HUMAN.r); a.act = 'down'; if (s.phase === 'end') a.actT = Math.max(a.actT, HUMAN.up - ENDUP); /* 時間接著算，不重來 */ } return; // 飛的時候 vx,vz 是擊退速度，不要覆蓋
    } else if (a.act === 'down') { if (T >= HUMAN.up) { go('idle'); a.inv = HUMAN.safe; } }
    a.vx = (a.x - ox) / dt; a.vz = (a.z - oz) / dt;
  }
  /** 頂：按下的那一刻就打正前方半圓，之後只剩收招 */
  butt(a, at) { const r = NIAN.butt.r * scaleOf(a); this.emit('butt', at); for (const b of bodies(a)) for (const h of this.s.actors) if (h.role === 'human') { const dx = h.x - b.x, dz = h.z - b.z, d = hyp(dx, dz); if (d <= r && (b === a || clear(b.x, b.z, h.x, h.z)) && (d < .3 || Math.abs(wrap(Math.atan2(dx, dz) - a.yaw)) <= NIAN.butt.angle / 2 + 1e-4)) this.knock(h, a, a.yaw, 'butt'); } }
  /** 衝撞這一步掃過的範圍：從 (x,z) 到 b（本體或分身現在的位置），打到的都算 n 的 */
  ram(n, x, z, b = n) {
    const dx = b.x - x, dz = b.z - z, L = dx * dx + dz * dz || 1e-9;
    for (const h of this.s.actors) if (h.role === 'human') { const k = clamp(((h.x - x) * dx + (h.z - z) * dz) / L, 0, 1), ex = h.x - x - dx * k, ez = h.z - z - dz * k; if (hyp(ex, ez) <= NIAN.charge.width * scaleOf(n) / 2 + .1 && (b === n || clear(x + dx * k, z + dz * k, h.x, h.z))) { const side = Math.sign(Math.cos(n.yaw) * (h.x - b.x) - Math.sin(n.yaw) * (h.z - b.z)) || 1; this.knock(h, n, n.yaw + side * .35, 'charge'); } }
  }
  /** 擊退一位一般人；從這一刻起 HUMAN.up 秒後才能動（actT 在飛和躺的時候連續計時）。飛行中、倒地、剛起身都不會再被打。
   *  【定】正在衝刺就打斷，停下來；沖天炮還在準備就不射，預警一起消失；冷卻不退。已經離手的炮照飛照炸，不算打斷。knock 事件的 cut 是被打斷的技能（0 衝刺、2 沖天炮），沒有就是 -1 */
  knock(h, by, yaw, kind) {
    if (h.act === 'fly' || h.act === 'down' || h.inv > 0) return false;
    const K = KNOCK[kind], s = this.s, mine = s.shots.filter(q => q.owner === h.id && early(q)), cut = h.act === 'dash' ? 0 : mine.length ? 2 : -1; for (const q of mine) q.cut = true; if (mine.length) s.shots = s.shots.filter(q => !q.cut);
    h.act = 'fly'; h.actT = 0; h.y = .01; h.vx = Math.sin(yaw) * K.dist / K.time; h.vz = Math.cos(yaw) * K.dist / K.time; h.vy = G * K.time / 2; h.inv = HUMAN.safe;
    if (by) by.knocks++; this.emit('knock', { x: h.x, y: 1, z: h.z, id: h.id, by: by ? by.id : 0, kind, yaw: wrap(yaw), cut }); return true;
  }
  /** 年獸把一般人擠開；變大時碰到就彈飛，還不能被彈的（剛起身）慢慢擠開 */
  bump() { const s = this.s; for (const n of s.actors) if (n.role === 'nian' && n.act !== 'dead') for (const a of s.actors) { if (a === n || a.act === 'fly' || a.act === 'dead' || (a.role === 'nian' && a.id < n.id)) continue; const big = n.buff === 'big', R = NIAN.r * scaleOf(n) + radius(a.role) * scaleOf(a), dx = a.x - n.x, dz = a.z - n.z, d = hyp(dx, dz); if (d >= R) continue; if (big && n.act !== 'stun' && a.role === 'human' && this.knock(a, n, d > .05 ? Math.atan2(dx, dz) : n.yaw, 'puff')) continue; const k = Math.min(R - d, big || a.buff === 'big' ? .3 : 9), ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1; if (a.role === 'nian') { slide(a, ux * k / 2, uz * k / 2, wallR('nian', a.buff)); slide(n, -ux * k / 2, -uz * k / 2, wallR('nian', n.buff)); } else slide(a, ux * k, uz * k, HUMAN.r); } }
  fly(dt) {
    const s = this.s, keep = [], puffs = s.actors.filter(a => a.act === 'puff');
    const fire = new Map(); for (const q of s.shots) if (early(q) && (q.t += dt) >= -SLACK) { q.t = 0; fire.set(q.owner, (fire.get(q.owner) || new Set()).add(q)); }   // 沖天炮準備好了：這一步射出，下一步開始飛
    for (const [id, l] of fire) { const o = this.actor(id); this.emit('rocket', { x: o.x, y: 0, z: o.z, id, by: id, yaw: o.yaw, ids: [...l].map(q => q.id) }); }
    for (const q of s.shots) {
      if (q.cut) continue; if (early(q) || fire.get(q.owner)?.has(q)) { const o = this.actor(q.owner); q.x = o.x; q.z = o.z; keep.push(q); continue; }
      const last = pose(q); let done = false; q.t += dt; if (q.kind === 'cracker' && q.t >= q.dur - dt / 2) q.t = q.dur;   // 落在最接近的那一步，不會每次都晚
      if (q.kind === 'rocket') {
        const R = HUMAN.rocket, v = speedOfShot(q), n = Math.ceil(v * dt / .2 - 1e-6);   // 一步飛 2 公尺，每 0.2 公尺看一次，才不會穿過牆、障礙物和年獸
        for (let i = 0; i < n && !done; i++) {
          q.gone = Math.min(q.range, q.gone + v * dt / n); const p = pose(q), wall = blocked(p.x, p.z);
          if (!q.reflected) {
            const hit = s.actors.find(a => a.role === 'nian' && a.act !== 'dead' && hyp(a.x - p.x, a.z - p.z) <= (a.act === 'puff' ? NIAN.puff.r : NIAN.r) * scaleOf(a) + R.r * bigOf(q));
            if (hit && hit.act === 'puff') { this.bounce(q, hit, p); break; }
            if (hit || wall || q.gone >= q.range - 1e-6) { this.boom(q, p, R.boom * bigOf(q)); done = true; }
          } else { const hit = s.actors.find(a => a.role === 'human' && a.act !== 'fly' && a.act !== 'down' && hyp(a.x - p.x, a.z - p.z) <= HUMAN.r + R.r * bigOf(q) + .1); if (hit || wall || q.gone >= q.range - 1e-6) { this.boom(q, p, R.boom * bigOf(q)); done = true; } }
        }
      } else {
        const p = pose(q), hit = !q.reflected && puffs.find(a => hyp(a.x - p.x, a.z - p.z) <= NIAN.puff.r * scaleOf(a) + .2 && p.y < NIAN.puff.h * scaleOf(a) && p.dy < 0);
        if (hit) this.bounce(q, hit, p); else if (q.t >= q.dur - 1e-6) { const by = !q.reflected && puffs.find(a => hyp(a.x - p.x, a.z - p.z) <= Math.max(HUMAN.throw.r * bigOf(q), NIAN.puff.r * scaleOf(a))); if (by) this.bounce(q, by, p); else { this.boom(q, p, HUMAN.throw.r * bigOf(q)); done = true; } }
      }
      if (!done) keep.push(q);
    }
    s.shots = keep.filter(q => !q.cut);   // 這一步裡準備的人被別的爆炸打飛
  }
  /** 變澎反彈：飛回丟的人現在的位置；丟的人不在了就原路彈開 */
  bounce(q, n, p) {
    const o = this.actor(q.owner), tx = o ? o.x : q.x, tz = o ? o.z : q.z; q.reflected = true; q.by = n.id;
    this.emit('reflect', { x: p.x, y: Math.max(.6, p.y), z: p.z, id: q.id, by: n.id, owner: q.owner, kind: q.kind });
    if (q.kind === 'rocket') { q.yaw = Math.atan2(tx - p.x, tz - p.z); q.x = p.x; q.z = p.z; q.gone = 0; q.t = 0; }
    else { q.x = p.x; q.z = p.z; q.y0 = Math.max(.3, p.y); q.tx = tx; q.tz = tz; q.high = NIAN.puff.back.high; q.t = 0; q.dur = NIAN.puff.back.fly; }
  }
  boom(q, p, r) {
    const s = this.s, o = this.actor(q.owner); this.emit('boom', { x: p.x, y: p.y, z: p.z, id: q.id, by: q.owner, kind: q.kind, reflected: q.reflected, r, ...(q.kind === 'rocket' ? { yaw: q.yaw, gone: q.gone } : {}) });   // yaw、gone：沖天炮從哪裡飛來；飛太快、兩份快照之間就炸掉時，畫面靠它補畫
    for (const a of s.actors) {
      const d = hyp(a.x - p.x, a.z - p.z);
      if (q.reflected) { if (a.role === 'human' && d <= r + (q.kind === 'rocket' ? HUMAN.r : 0)) this.knock(a, this.actor(q.by), d > .05 ? Math.atan2(a.x - p.x, a.z - p.z) : q.yaw || a.yaw + Math.PI, 'reflect'); }
      else if (a.role === 'nian' && a.act !== 'dead' && a.act !== 'puff' && d <= r + NIAN.r * (q.kind === 'rocket' ? scaleOf(a) : Math.max(0, scaleOf(a) - 1))) {
        if (a.act === 'charge' && NIAN.charge.guard) this.emit('guard', { x: a.x, y: 1, z: a.z, id: a.id, by: q.owner });   // 【定】衝出去的時候炸不到：不扣血、不推、不暈
        else if (a.inv <= 0) this.hurt(a, o, p, q);
      }
    }
  }
  /** 年獸被炸到：變大時第一下只記著（dent），第二下才扣血；被炸後沒有無敵（NIAN.safe 是 0），三連發同時炸到算三下。扣血後再往爆炸的反方向推一小段。幾乎正中時改用飛行方向（鞭炮用丟的人到年獸的方向） */
  hurt(n, by, p, q) {
    n.inv = NIAN.safe; if (n.buff === 'big' && ++n.dent < GIFT.bigHits) { this.emit('dent', { x: n.x, y: 1, z: n.z, id: n.id, by: by ? by.id : 0 }); return; }
    n.dent = 0; n.hp--; if (by) by.hits++; this.emit('hit', { x: n.x, y: 1, z: n.z, id: n.id, by: by ? by.id : 0, hp: n.hp }); this.drop(n);
    { const dx = n.x - p.x, dz = n.z - p.z, fx = by ? by.x : q.x, fz = by ? by.z : q.z; n.pushT = NIAN.push.time; n.pushYaw = wrap(hyp(dx, dz) > .25 ? Math.atan2(dx, dz) : q.kind === 'rocket' ? q.yaw : Math.atan2(n.x - fx, n.z - fz)); this.stun(n); }
    if (n.hp <= 0) { n.hp = 0; n.act = 'dead'; n.actT = 0; n.buff = ''; n.buffT = n.pushT = n.calmT = n.dent = 0; n.vx = n.vz = 0; this.emit('dead', { x: n.x, y: 0, z: n.z, id: n.id, by: by ? by.id : 0 }); }
  }
  /** 後退後暈一下：不能走路和用技能，正在收招的「頂」和衝撞會中斷（那一下已經打出去了）。calmT 是還要幾秒才能再暈，免得人多時一直動不了 */
  stun(n) { const S = NIAN.stun; if (!S.time || (n.act === 'stun' ? !S.again : n.calmT > 0)) return; n.act = 'stun'; n.actT = 0; n.calmT = NIAN.push.time + S.time + S.immune; this.emit('stun', { x: n.x, y: 1, z: n.z, id: n.id, by: 0 }); }
  drop(n) { const s = this.s, a = this.rnd() * TAU, d = WOOL.near + this.rnd() * (WOOL.far - WOOL.near), w = { x: n.x, z: n.z }; slide(w, Math.sin(a) * d, Math.cos(a) * d, .4); w.id = this.id(); if (s.wools.length >= WOOL.max) s.wools.shift(); s.wools.push({ id: w.id, x: w.x, z: w.z }); this.emit('wool', { x: w.x, y: 0, z: w.z, id: w.id, by: n.id, fx: n.x, fz: n.z }); }
  pick() { const s = this.s; if (!s.wools.length) return; s.wools = s.wools.filter(w => { const h = s.actors.find(a => a.role === 'human' && a.act !== 'fly' && a.act !== 'down' && hyp(a.x - w.x, a.z - w.z) <= WOOL.pick); if (!h) return true; h.wool++; this.emit('pickup', { x: w.x, y: .3, z: w.z, id: w.id, by: h.id }); return false; }); }
  /** 紅包：照時程從天上掉下來，落地後第一個碰到的人得到效果；沒人碰就留著 */
  gifts(dt) {
    const s = this.s, e = GAME.time - s.left; for (const g of s.gifts) g.t = Math.min(60, g.t + dt);
    for (let n = giftsBy(e + dt) - giftsBy(e); n > 0 && e + dt < GAME.time - 1e-3; n--) this.dropGift();
    s.gifts = s.gifts.filter(g => {
      if (g.t < GIFT.fall) return true; let best = null, m = 1e9; for (const a of s.actors) if (a.act !== 'dead' && a.act !== 'fly' && a.act !== 'down') { const d = hyp(a.x - g.x, a.z - g.z) - radius(a.role) * scaleOf(a); if (d <= GIFT.r && d < m) { m = d; best = a; } }
      if (!best) return true; const K = GIFT.kinds[best.role], kind = K[Math.min(K.length - 1, this.rnd() * K.length | 0)]; this.give(best, kind); this.emit('gift', { x: g.x, z: g.z, id: g.id, by: best.id, kind }); return false;
    });
  }
  /** 找一個走得到、離其他紅包不太近的地方 */
  dropGift() {
    const s = this.s, H = ARENA.half - .8; let x = 0, z = 0; for (let i = 0; i < 40; i++) { x = (this.rnd() * 2 - 1) * H; z = (this.rnd() * 2 - 1) * H; if (!inBlock(x, z, GIFT.r + .2) && (i > 25 || s.gifts.every(g => hyp(g.x - x, g.z - z) > 2))) break; }
    const p = { x, z }; pushOut(p, GIFT.r); const g = { id: this.id(), x: p.x, z: p.z, t: 0 }; s.gifts.push(g); this.emit('giftdrop', { x: g.x, z: g.z, id: g.id }); return g;
  }
  /** 得到效果：蓋掉舊的 */
  give(a, kind) {
    this.calm(a); if (kind === 'rage') { this.s.rage = GIFT.time.rage; for (const b of this.s.actors) clearCd(b); return; }   // 【定】狂暴模式：全場一起，不算在個人身上；再撿到就重新計時
    a.buff = kind; a.buffT = GIFT.time[kind]; if (kind === 'reset' || kind === 'refresh') clearCd(a);
  }
  /** 效果結束；從縮小變回來時推出障礙物，不會卡住 */
  calm(a) { const small = a.buff === 'small'; a.buff = ''; a.buffT = a.dent = 0; if (small) pushOut(a, radius(a.role)); }
}

/* ================= 精簡格式 ================= */
class W { constructor(n) { this.v = new DataView(new ArrayBuffer(n)); this.i = 0; } u8(x) { this.v.setUint8(this.i++, x); } i8(x) { this.v.setInt8(this.i++, clamp(Math.round(x), -127, 127)); } u16(x) { this.v.setUint16(this.i, clamp(Math.round(x), 0, 65535)); this.i += 2; } i16(x) { this.v.setInt16(this.i, clamp(Math.round(x), -32767, 32767)); this.i += 2; } u32(x) { this.v.setUint32(this.i, x >>> 0); this.i += 4; } done() { return this.v.buffer.slice(0, this.i); } }
class R { constructor(b) { this.v = new DataView(b); this.i = 0; } u8() { return this.v.getUint8(this.i++); } i8() { return this.v.getInt8(this.i++); } u16() { this.i += 2; return this.v.getUint16(this.i - 2); } i16() { this.i += 2; return this.v.getInt16(this.i - 2); } u32() { this.i += 4; return this.v.getUint32(this.i - 4); } }
const ANG = 10000, VEL = 300;   // 衝撞每秒 46 公尺（縮小時 91），用 1000 倍會超過 i16
const BUFFS = ['', 'cool', 'reset', 'big', 'small', 'refresh', 'triple', 'huge', 'twin'];   // 新的只能加在最後
/** 完整狀態 → ArrayBuffer。12 人約 0.5～0.9 KB、30 人約 1.3～2.5 KB，新房主可以直接用它接續 */
export function pack(s) {
  const w = new W(64 + s.actors.length * 50 + s.shots.length * 24 + s.wools.length * 8 + s.gifts.length * 8); w.u8(9); w.u8(s.round); w.u32(s.t); w.u8(PHASES.indexOf(s.phase)); w.u16(s.pre * 1000); w.u16(s.left * 1000); w.u16(s.rage * 1000); w.u8(s.humans); w.u32(s.seed); w.u16(s.next); w.u8(s.winner ? s.winner === 'nian' ? 1 : 2 : 0);
  w.u8(s.actors.length); for (const a of s.actors) { w.u8(a.id); w.u8((a.role === 'nian' ? 1 : 0) | ACTS.indexOf(a.act) << 1); w.i16(a.x * 1000); w.i16(a.y * 1000); w.i16(a.z * 1000); w.i16(wrap(a.yaw) * ANG); w.i16(a.vx * VEL); w.i16(a.vy * 1000); w.i16(a.vz * VEL); w.u8(a.hp); w.u8(a.hpMax); for (const c of a.cd) w.u16(c * 1000); w.u16(a.actT * 1000); w.u16(a.inv * 1000); w.i16(a.ax * 1000); w.i16(a.az * 1000); w.i8(a.mx * 127); w.i8(a.mz * 127); w.u16(a.ack); w.u8(Math.min(255, a.hits)); w.u8(Math.min(255, a.knocks)); w.u8(Math.min(255, a.wool)); w.u8(BUFFS.indexOf(a.buff)); w.u16(a.buffT * 1000); if (a.role === 'nian') { w.u16(a.pushT * 1000); w.i16(a.pushYaw * ANG); w.u16(a.calmT * 1000); w.u8(a.dent); } }
  w.u16(s.shots.length); for (const q of s.shots) { w.u16(q.id); w.u8(q.owner); w.u8(q.by); w.u8((q.kind === 'rocket' ? 1 : 0) | (q.reflected ? 2 : 0) | (q.big ? 4 : 0)); w.i16(q.x * 1000); w.i16(q.z * 1000); w.i16(q.t * 1000); /* 準備中是負的 */ if (q.kind === 'rocket') { w.i16(q.yaw * ANG); w.u16(q.gone * 1000); } else { w.u16(q.y0 * 1000); w.i16(q.tx * 1000); w.i16(q.tz * 1000); w.u16(q.high * 1000); w.u16(q.dur * 1000); } }
  w.u8(s.wools.length); for (const o of s.wools) { w.u16(o.id); w.i16(o.x * 1000); w.i16(o.z * 1000); }
  w.u8(s.gifts.length); for (const g of s.gifts) { w.u16(g.id); w.i16(g.x * 1000); w.i16(g.z * 1000); w.u16(g.t * 1000); } return w.done();
}
/** 格式不對回傳 null */
export function unpack(b) {
  try {
    const r = new R(b); if (r.u8() !== 9) return null; const s = { round: r.u8(), t: r.u32(), phase: PHASES[r.u8()], pre: r.u16() / 1000, left: r.u16() / 1000, rage: r.u16() / 1000, humans: r.u8(), seed: r.u32(), next: r.u16(), winner: [null, 'nian', 'human'][r.u8()], actors: [], shots: [], wools: [], gifts: [] }, m = () => r.i16() / 1000, u = () => r.u16() / 1000; if (!s.phase) return null;
    let n = r.u8(); if (n > GAME.maxPlayers) return null; while (n--) { const id = r.u8(), f = r.u8(), act = ACTS[f >> 1]; if (!act) return null; s.actors.push({ id, role: f & 1 ? 'nian' : 'human', act, x: m(), y: m(), z: m(), yaw: r.i16() / ANG, vx: r.i16() / VEL, vy: m(), vz: r.i16() / VEL, hp: r.u8(), hpMax: r.u8(), cd: [u(), u(), u()], actT: u(), inv: u(), ax: m(), az: m(), mx: r.i8() / 127, mz: r.i8() / 127, ack: r.u16(), hits: r.u8(), knocks: r.u8(), wool: r.u8(), buff: BUFFS[r.u8()] || '', buffT: u(), pushT: f & 1 ? u() : 0, pushYaw: f & 1 ? r.i16() / ANG : 0, calmT: f & 1 ? u() : 0, dent: f & 1 ? r.u8() : 0 }); }
    n = r.u16(); while (n--) { const q = { id: r.u16(), owner: r.u8(), by: r.u8() }, f = r.u8(); q.kind = f & 1 ? 'rocket' : 'cracker'; q.reflected = !!(f & 2); q.big = !!(f & 4); q.x = m(); q.z = m(); q.t = m(); if (f & 1) Object.assign(q, { yaw: r.i16() / ANG, gone: u(), range: HUMAN.rocket.range, y0: 0, tx: 0, tz: 0, high: 0, dur: 1 }); else Object.assign(q, { y0: u(), tx: m(), tz: m(), high: u(), dur: u(), yaw: 0, gone: 0, range: 0 }); s.shots.push(q); }
    n = r.u8(); while (n--) s.wools.push({ id: r.u16(), x: m(), z: m() });
    n = r.u8(); while (n--) s.gifts.push({ id: r.u16(), x: m(), z: m(), t: u() }); return s;
  } catch { return null; }
}
/** 訪客的操作：序號、移動、方向，共 7 位元組 */
export function packInput(seq, mx, mz, yaw) { const w = new W(8); w.u8(1); w.u16(seq & 65535); w.i8(mx * 127); w.i8(mz * 127); w.i16(wrap(yaw) * ANG); return w.done(); }
export function unpackInput(b) { if (!(b instanceof ArrayBuffer) || b.byteLength !== 7) return null; const r = new R(b); if (r.u8() !== 1) return null; const o = { seq: r.u16(), mx: r.i8() / 127, mz: r.i8() / 127, yaw: r.i16() / ANG }; return Math.abs(o.yaw) <= 3.1417 ? o : null; }
