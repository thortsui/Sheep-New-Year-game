// 遊戲規則：純邏輯，不碰 DOM、three.js、時間與網路。只在房主執行；訪客只用 walk() 預測自己、用 pose/warnsOf 算畫面。
// state 是單純的物件，dump() 可以轉 JSON，pack()/unpack() 是網路用的精簡格式；兩種都能接續（換房主）。
import { ARENA, GAME, HUMAN, NIAN, KNOCK, WOOL, nianHp, coolScale } from './config.js';

export const DT = 1 / GAME.tick;
export const ACTS = ['idle', 'run', 'charge_warn', 'charge', 'butt_warn', 'butt', 'puff', 'dash', 'throw', 'rocket_warn', 'rocket', 'fly', 'down', 'dead'];
const FREE = new Set(['idle', 'run', 'throw', 'puff']);      // 這些動作期間可以走路
const PHASES = ['countdown', 'play', 'end'], G = 18, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, hyp = Math.hypot;
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const radius = role => role === 'nian' ? NIAN.r : HUMAN.r;
export const isFree = act => FREE.has(act);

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
export const speedOf = (role, act) => (role === 'nian' ? NIAN.speed : HUMAN.speed) * (act === 'puff' ? NIAN.puff.move : 1);
/** 走路一步；房主和訪客的預測用同一份 */
export function walk(p, role, act, mx, mz, dt) { const v = speedOf(role, act), l = hyp(mx, mz), k = l > 1 ? 1 / l : 1; return slide(p, mx * k * v * dt, mz * k * v * dt, radius(role)); }
const inBlock = (x, z, r) => ARENA.blocks.some(b => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r);

/* ================= 飛行物 ================= */
/** 鞭炮在 t 秒時的位置（落地 y＝0） */
function arc(s) { const k = clamp(s.t / s.dur, 0, 1), lift = s.y0 * (1 - k); return { x: s.x + (s.tx - s.x) * k, y: lift + 4 * s.high * k * (1 - k), z: s.z + (s.tz - s.z) * k }; }
/** 給畫面用：位置與速度方向（單位向量） */
export function pose(s) {
  if (s.kind === 'rocket') return { x: s.x + Math.sin(s.yaw) * s.gone, y: HUMAN.rocket.y, z: s.z + Math.cos(s.yaw) * s.gone, dx: Math.sin(s.yaw), dy: 0, dz: Math.cos(s.yaw) };
  const p = arc(s), k = clamp(s.t / s.dur, 0, 1), vx = (s.tx - s.x) / s.dur, vz = (s.tz - s.z) / s.dur, vy = (-s.y0 + 4 * s.high * (1 - 2 * k)) / s.dur, l = hyp(vx, vy, vz) || 1;
  return { ...p, dx: vx / l, dy: vy / l, dz: vz / l };
}
/** 把飛行物往前推 dt 秒（畫面外插用，不判定） */
export const advance = (s, dt) => s.kind === 'rocket' ? { ...s, gone: Math.min(s.range, s.gone + dt * HUMAN.rocket.speed) } : { ...s, t: Math.min(s.dur, s.t + dt) };

/** 目前所有的攻擊預警。side＝發動攻擊的一方。late＝往前推幾秒 */
export function warnsOf(st, late = 0) {
  const out = [], W = (id, side, shape, x, z, yaw, t, dur, o) => out.push({ id, side, shape, x, z, yaw, len: 0, width: 0, r: 0, angle: 0, t: Math.min(t, dur), dur, ...o });
  const R = HUMAN.rocket, C = NIAN.charge, B = NIAN.butt;
  for (const a of st.actors) {
    const t = a.actT + late;
    if (a.act === 'charge_warn') W('a' + a.id, 'nian', 'line', a.ax, a.az, a.yaw, t, C.warn, { len: C.dist, width: C.width });
    else if (a.act === 'charge') W('a' + a.id, 'nian', 'line', a.ax, a.az, a.yaw, C.warn, C.warn, { len: C.dist, width: C.width });
    else if (a.act === 'butt_warn') W('a' + a.id, 'nian', 'fan', a.x, a.z, a.yaw, t, B.warn, { r: B.r, angle: B.angle });
    else if (a.act === 'rocket_warn') W('a' + a.id, 'human', 'line', a.x, a.z, a.yaw, t, R.warn, { len: R.range, width: R.width });
  }
  for (const s of st.shots) {
    const side = s.reflected ? 'nian' : 'human';
    if (s.kind === 'rocket') W('s' + s.id, side, 'line', s.x, s.z, s.yaw, R.warn, R.warn, { len: s.range, width: R.width });
    else W('s' + s.id, side, 'circle', s.tx, s.tz, 0, s.t + late, s.dur, { r: HUMAN.throw.r });
  }
  return out;
}
/** 【定】一般人只看得到年獸的預警，年獸只看得到一般人的；旁觀者（含倒下的年獸）兩邊都看得到 */
export const seenBy = (warns, role) => role === 'human' ? warns.filter(w => w.side === 'nian') : role === 'nian' ? warns.filter(w => w.side === 'human') : warns;
/** 三個技能的冷卻總秒數 */
export const cdMax = (role, humans) => role === 'nian' ? NIAN.cd.map(c => c * coolScale(humans)) : HUMAN.cd.slice();

/* ================= 模擬 ================= */
export class Sim {
  /** players：[{id, role:'nian'|'human'}] */
  static create(players, seed = 1, round = 0) {
    const nians = players.filter(p => p.role === 'nian'), humans = players.filter(p => p.role === 'human'), hp = nianHp(humans.length, nians.length);
    const st = { round: round & 255, t: 0, phase: 'countdown', pre: GAME.countdown, left: GAME.time, humans: humans.length, seed: seed >>> 0, next: 1, winner: null, actors: [], shots: [], wools: [] };
    const add = (p, role, x, z, yaw) => st.actors.push({ id: p.id, role, x, y: 0, z, yaw, vx: 0, vy: 0, vz: 0, hp: role === 'nian' ? hp : 0, hpMax: role === 'nian' ? hp : 0, cd: [0, 0, 0], act: 'idle', actT: 0, inv: 0, ax: x, az: z, mx: 0, mz: 0, ack: 0, hits: 0, knocks: 0, wool: 0 });
    nians.forEach((p, i) => add(p, 'nian', (i - (nians.length - 1) / 2) * 3.4, -9.5, 0));
    humans.forEach((p, i) => { const row = i >= 6 ? 1 : 0, n = row ? humans.length - 6 : Math.min(6, humans.length), k = i - row * 6; add(p, 'human', (k - (n - 1) / 2) * 2.4, 9.3 + row * 1.8, Math.PI); });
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
    if (isFree(a.act) && this.s.phase !== 'end') a.yaw = wrap(yaw);
  }
  /** 斷線的人原地不動 */
  halt(id) { const a = this.actor(id); if (a) a.mx = a.mz = 0; }
  /** 使用技能；不能用就回傳 false。冷卻從按下開始算 */
  skill(id, i, yaw) {
    const s = this.s, a = this.actor(id); if (!a || s.phase !== 'play' || !(a.act === 'idle' || a.act === 'run') || !(i === 0 || i === 1 || i === 2) || a.cd[i] > 0) return false;
    const near = a.role === 'human' && i === 1 ? this.nearest(a) : null; if (a.role === 'human' && i === 1 && !near) return false;
    if (Number.isFinite(yaw)) a.yaw = wrap(yaw);
    const act = (n) => { a.act = n; a.actT = 0; a.ax = a.x; a.az = a.z; }, at = { x: a.x, y: 0, z: a.z, id: a.id, by: a.id, yaw: a.yaw };
    a.cd[i] = cdMax(a.role, s.humans)[i];
    if (a.role === 'nian') {
      if (i === 0) act('charge_warn'); else if (i === 1) act('butt_warn'); else { act('puff'); this.emit('puff', at); }
    } else if (i === 0) { act('dash'); this.emit('dash', at); }
    else if (i === 1) {
      const T = HUMAN.throw; act('throw'); this.emit('throw', at);
      s.shots.push({ id: this.id(), kind: 'cracker', owner: a.id, reflected: false, by: 0, x: a.x, z: a.z, y0: T.hand, tx: near.x, tz: near.z, high: T.high, t: 0, dur: T.fly, yaw: 0, gone: 0, range: 0 });
    } else act('rocket_warn');
    return true;
  }
  id() { const s = this.s, n = s.next; s.next = n % 60000 + 1; return n; }
  nearest(a) { let best = null, d = 1e9; for (const n of this.s.actors) if (n.role === 'nian' && n.act !== 'dead') { const e = hyp(n.x - a.x, n.z - a.z); if (e < d) { d = e; best = n; } } return best; }

  /** 玩家離開；有一方全走光就分出勝負 */
  remove(id) { const s = this.s; s.actors = s.actors.filter(a => a.id !== id); if (s.phase !== 'end') this.judge(); }
  judge() {
    const s = this.s; if (s.phase === 'end') return;
    const n = s.actors.filter(a => a.role === 'nian' && a.act !== 'dead').length, h = s.actors.filter(a => a.role === 'human').length;
    if (!n) this.finish('human'); else if (!h) this.finish('nian');
  }
  finish(winner) { const s = this.s; s.phase = 'end'; s.winner = winner; s.shots = []; for (const a of s.actors) { a.mx = a.mz = a.vx = a.vz = 0; if (a.act !== 'dead' && a.act !== 'fly' && a.act !== 'down') { a.act = 'idle'; a.actT = 0; } } this.emit('end', { x: 0, y: 0, z: 0, id: 0, by: 0, winner }); }
  stats() { return this.s.actors.map(a => ({ id: a.id, hits: a.hits, knocks: a.knocks, wool: a.wool })); }

  /** 走一步，固定 DT 秒 */
  step() {
    const s = this.s, dt = DT; s.t += 1000 / GAME.tick;
    if (s.phase === 'countdown') { s.pre -= dt; if (s.pre <= 1e-6) { s.pre = 0; s.phase = 'play'; } return; }
    for (const a of s.actors) this.act(a, dt);
    if (s.phase === 'end') return;
    this.bump(); this.fly(dt); this.pick();
    s.left = Math.max(0, s.left - dt); this.judge(); if (s.phase === 'play' && s.left <= 1e-6) { s.left = 0; this.finish('nian'); }
  }
  act(a, dt) {
    const s = this.s, go = (n) => { a.act = n; a.actT = 0; }, nian = a.role === 'nian', ox = a.x, oz = a.z, p = { x: a.x, y: 0, z: a.z, id: a.id, by: a.id, yaw: a.yaw };
    for (let i = 0; i < 3; i++) a.cd[i] = Math.max(0, a.cd[i] - dt);
    if (a.act === 'dead') return;
    if (a.act !== 'fly' && a.act !== 'down') a.inv = Math.max(0, a.inv - dt);
    a.actT += dt; const T = a.actT + 1e-6, sx = Math.sin(a.yaw), cz = Math.cos(a.yaw);
    if (FREE.has(a.act)) {
      const m = s.phase === 'end' ? 0 : hyp(a.mx, a.mz); if (m > .02) walk(a, a.role, a.act, a.mx, a.mz, dt);
      if (a.act === 'throw') { if (T >= HUMAN.throw.time) go('idle'); } else if (a.act === 'puff') { if (T >= NIAN.puff.time) go('idle'); }
      else if ((m > .02) !== (a.act === 'run')) go(m > .02 ? 'run' : 'idle');
    } else if (a.act === 'charge_warn') { if (T >= NIAN.charge.warn) { go('charge'); this.emit('charge', p); } }
    else if (a.act === 'charge') {
      const C = NIAN.charge, d = C.dist / C.time * Math.min(dt, C.time - a.actT + dt), x = a.x, z = a.z; const stop = slide(a, sx * d, cz * d, NIAN.r); this.ram(a, x, z);
      if (T >= C.time || (stop && hyp(a.x - x, a.z - z) < d * .5)) go('idle');
    } else if (a.act === 'butt_warn') {
      if (T >= NIAN.butt.warn) { go('butt'); this.emit('butt', p); for (const h of s.actors) if (h.role === 'human') { const dx = h.x - a.x, dz = h.z - a.z, d = hyp(dx, dz); if (d <= NIAN.butt.r && (d < .3 || Math.abs(wrap(Math.atan2(dx, dz) - a.yaw)) <= NIAN.butt.angle / 2)) this.knock(h, a, a.yaw, 'butt'); } }
    } else if (a.act === 'butt') { if (T >= NIAN.butt.total - NIAN.butt.warn) go('idle'); }
    else if (a.act === 'dash') { const D = HUMAN.dash, d = D.dist / D.time * Math.min(dt, D.time - a.actT + dt); slide(a, sx * d, cz * d, HUMAN.r); if (T >= D.time) go('idle'); }
    else if (a.act === 'rocket_warn') {
      if (T >= HUMAN.rocket.warn) { go('rocket'); this.emit('rocket', p); s.shots.push({ id: this.id(), kind: 'rocket', owner: a.id, reflected: false, by: 0, x: a.x, z: a.z, y0: 0, tx: 0, tz: 0, high: 0, t: 0, dur: 1, yaw: a.yaw, gone: 0, range: HUMAN.rocket.range }); }
    } else if (a.act === 'rocket') { if (T >= HUMAN.rocket.time) go('idle'); }
    else if (a.act === 'fly') {
      const kx = a.vx, kz = a.vz; a.y += a.vy * dt - G * dt * dt / 2; a.vy -= G * dt;
      if (a.y > 1) { a.x = clamp(a.x + kx * dt, -ARENA.half, ARENA.half); a.z = clamp(a.z + kz * dt, -ARENA.half, ARENA.half); } else slide(a, kx * dt, kz * dt, HUMAN.r);
      if (a.y <= 0 && a.vy < 0) { a.y = a.vy = a.vx = a.vz = 0; slide(a, 0, 0, HUMAN.r); go('down'); } return; // 飛的時候 vx,vz 是擊退速度，不要覆蓋
    } else if (a.act === 'down') { if (T >= HUMAN.down) { go('idle'); a.inv = HUMAN.safe; } }
    a.vx = (a.x - ox) / dt; a.vz = (a.z - oz) / dt;
  }
  /** 衝撞這一步掃過的範圍 */
  ram(n, x, z) {
    const dx = n.x - x, dz = n.z - z, L = dx * dx + dz * dz || 1e-9;
    for (const h of this.s.actors) if (h.role === 'human') { const k = clamp(((h.x - x) * dx + (h.z - z) * dz) / L, 0, 1), ex = h.x - x - dx * k, ez = h.z - z - dz * k; if (hyp(ex, ez) <= NIAN.charge.width / 2 + .1) { const side = Math.sign(Math.cos(n.yaw) * (h.x - n.x) - Math.sin(n.yaw) * (h.z - n.z)) || 1; this.knock(h, n, n.yaw + side * .35, 'charge'); } }
  }
  /** 擊退一位一般人；飛行中、倒地、剛起身都不會再被打 */
  knock(h, by, yaw, kind) {
    if (h.act === 'fly' || h.act === 'down' || h.inv > 0) return false;
    const K = KNOCK[kind]; h.act = 'fly'; h.actT = 0; h.y = .01; h.vx = Math.sin(yaw) * K.dist / K.time; h.vz = Math.cos(yaw) * K.dist / K.time; h.vy = G * K.time / 2; h.inv = HUMAN.safe;
    if (by) by.knocks++; this.emit('knock', { x: h.x, y: 1, z: h.z, id: h.id, by: by ? by.id : 0, kind, yaw: wrap(yaw) }); return true;
  }
  /** 年獸把一般人擠開 */
  bump() { const s = this.s; for (const n of s.actors) if (n.role === 'nian' && n.act !== 'dead') for (const a of s.actors) { if (a === n || a.act === 'fly' || a.act === 'dead' || (a.role === 'nian' && a.id < n.id)) continue; const R = NIAN.r + radius(a.role), dx = a.x - n.x, dz = a.z - n.z, d = hyp(dx, dz); if (d >= R) continue; const k = R - d, ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1; if (a.role === 'nian') { slide(a, ux * k / 2, uz * k / 2, NIAN.r); slide(n, -ux * k / 2, -uz * k / 2, NIAN.r); } else slide(a, ux * k, uz * k, HUMAN.r); } }
  fly(dt) {
    const s = this.s, keep = [], puffs = s.actors.filter(a => a.act === 'puff');
    for (const q of s.shots) {
      const last = pose(q); let done = false; q.t += dt;
      if (q.kind === 'rocket') {
        const R = HUMAN.rocket, n = 3;
        for (let i = 0; i < n && !done; i++) {
          q.gone += R.speed * dt / n; const p = pose(q), wall = Math.abs(p.x) > ARENA.half + .4 || Math.abs(p.z) > ARENA.half + .4 || inBlock(p.x, p.z, .05);
          if (!q.reflected) {
            const hit = s.actors.find(a => a.role === 'nian' && a.act !== 'dead' && hyp(a.x - p.x, a.z - p.z) <= (a.act === 'puff' ? NIAN.puff.r : NIAN.r) + R.r);
            if (hit && hit.act === 'puff') { this.bounce(q, hit, p); break; }
            if (hit || wall || q.gone >= q.range) { this.boom(q, p, R.boom); done = true; }
          } else { const hit = s.actors.find(a => a.role === 'human' && a.act !== 'fly' && a.act !== 'down' && hyp(a.x - p.x, a.z - p.z) <= HUMAN.r + R.r + .1); if (hit || wall || q.gone >= q.range) { this.boom(q, p, R.boom); done = true; } }
        }
      } else {
        const p = pose(q), hit = !q.reflected && puffs.find(a => hyp(a.x - p.x, a.z - p.z) <= NIAN.puff.r + .2 && p.y < 2.6 && p.dy < 0);
        if (hit) this.bounce(q, hit, p); else if (q.t >= q.dur - 1e-6) { const by = !q.reflected && puffs.find(a => hyp(a.x - p.x, a.z - p.z) <= HUMAN.throw.r); if (by) this.bounce(q, by, p); else { this.boom(q, p, HUMAN.throw.r); done = true; } }
      }
      if (!done) keep.push(q);
    }
    s.shots = keep;
  }
  /** 變澎反彈：飛回丟的人現在的位置；丟的人不在了就原路彈開 */
  bounce(q, n, p) {
    const o = this.actor(q.owner), tx = o ? o.x : q.x, tz = o ? o.z : q.z; q.reflected = true; q.by = n.id;
    this.emit('reflect', { x: p.x, y: Math.max(.6, p.y), z: p.z, id: q.id, by: n.id, owner: q.owner, kind: q.kind });
    if (q.kind === 'rocket') { q.yaw = Math.atan2(tx - p.x, tz - p.z); q.x = p.x; q.z = p.z; q.gone = 0; q.t = 0; }
    else { q.x = p.x; q.z = p.z; q.y0 = Math.max(.3, p.y); q.tx = tx; q.tz = tz; q.high = 3; q.t = 0; q.dur = .8; }
  }
  boom(q, p, r) {
    const s = this.s, o = this.actor(q.owner); this.emit('boom', { x: p.x, y: p.y, z: p.z, id: q.id, by: q.owner, kind: q.kind, reflected: q.reflected, r });
    for (const a of s.actors) {
      const d = hyp(a.x - p.x, a.z - p.z);
      if (q.reflected) { if (a.role === 'human' && d <= r + (q.kind === 'rocket' ? HUMAN.r : 0)) this.knock(a, this.actor(q.by), d > .05 ? Math.atan2(a.x - p.x, a.z - p.z) : q.yaw || a.yaw + Math.PI, 'reflect'); }
      else if (a.role === 'nian' && a.act !== 'dead' && a.act !== 'puff' && a.inv <= 0 && d <= r + (q.kind === 'rocket' ? NIAN.r : 0)) this.hurt(a, o, p);
    }
  }
  hurt(n, by, p) {
    n.hp--; n.inv = NIAN.safe; if (by) by.hits++; this.emit('hit', { x: n.x, y: 1, z: n.z, id: n.id, by: by ? by.id : 0, hp: n.hp }); this.drop(n);
    if (n.hp <= 0) { n.hp = 0; n.act = 'dead'; n.actT = 0; n.vx = n.vz = 0; this.emit('dead', { x: n.x, y: 0, z: n.z, id: n.id, by: by ? by.id : 0 }); }
  }
  drop(n) { const s = this.s, a = this.rnd() * TAU, d = WOOL.near + this.rnd() * (WOOL.far - WOOL.near), w = { x: n.x, z: n.z }; slide(w, Math.sin(a) * d, Math.cos(a) * d, .4); w.id = this.id(); if (s.wools.length >= WOOL.max) s.wools.shift(); s.wools.push({ id: w.id, x: w.x, z: w.z }); this.emit('wool', { x: w.x, y: 0, z: w.z, id: w.id, by: n.id, fx: n.x, fz: n.z }); }
  pick() { const s = this.s; if (!s.wools.length) return; s.wools = s.wools.filter(w => { const h = s.actors.find(a => a.role === 'human' && a.act !== 'fly' && a.act !== 'down' && hyp(a.x - w.x, a.z - w.z) <= WOOL.pick); if (!h) return true; h.wool++; this.emit('pickup', { x: w.x, y: .3, z: w.z, id: w.id, by: h.id }); return false; }); }
}

/* ================= 精簡格式 ================= */
class W { constructor(n) { this.v = new DataView(new ArrayBuffer(n)); this.i = 0; } u8(x) { this.v.setUint8(this.i++, x); } i8(x) { this.v.setInt8(this.i++, clamp(Math.round(x), -127, 127)); } u16(x) { this.v.setUint16(this.i, clamp(Math.round(x), 0, 65535)); this.i += 2; } i16(x) { this.v.setInt16(this.i, clamp(Math.round(x), -32767, 32767)); this.i += 2; } u32(x) { this.v.setUint32(this.i, x >>> 0); this.i += 4; } done() { return this.v.buffer.slice(0, this.i); } }
class R { constructor(b) { this.v = new DataView(b); this.i = 0; } u8() { return this.v.getUint8(this.i++); } i8() { return this.v.getInt8(this.i++); } u16() { this.i += 2; return this.v.getUint16(this.i - 2); } i16() { this.i += 2; return this.v.getInt16(this.i - 2); } u32() { this.i += 4; return this.v.getUint32(this.i - 4); } }
const ANG = 10000;
/** 完整狀態 → ArrayBuffer。12 人約 0.5～0.9 KB，新房主可以直接用它接續 */
export function pack(s) {
  const w = new W(4096); w.u8(2); w.u8(s.round); w.u32(s.t); w.u8(PHASES.indexOf(s.phase)); w.u16(s.pre * 1000); w.u16(s.left * 1000); w.u8(s.humans); w.u32(s.seed); w.u16(s.next); w.u8(s.winner ? s.winner === 'nian' ? 1 : 2 : 0);
  w.u8(s.actors.length); for (const a of s.actors) { w.u8(a.id); w.u8((a.role === 'nian' ? 1 : 0) | ACTS.indexOf(a.act) << 1); w.i16(a.x * 1000); w.i16(a.y * 1000); w.i16(a.z * 1000); w.i16(wrap(a.yaw) * ANG); w.i16(a.vx * 1000); w.i16(a.vy * 1000); w.i16(a.vz * 1000); w.u8(a.hp); w.u8(a.hpMax); for (const c of a.cd) w.u16(c * 1000); w.u16(a.actT * 1000); w.u16(a.inv * 1000); w.i16(a.ax * 1000); w.i16(a.az * 1000); w.i8(a.mx * 127); w.i8(a.mz * 127); w.u16(a.ack); w.u8(a.hits); w.u8(a.knocks); w.u8(a.wool); }
  w.u8(s.shots.length); for (const q of s.shots) { w.u16(q.id); w.u8(q.owner); w.u8(q.by); w.u8((q.kind === 'rocket' ? 1 : 0) | (q.reflected ? 2 : 0)); w.i16(q.x * 1000); w.i16(q.z * 1000); w.u16(q.t * 1000); if (q.kind === 'rocket') { w.i16(q.yaw * ANG); w.u16(q.gone * 1000); } else { w.u16(q.y0 * 1000); w.i16(q.tx * 1000); w.i16(q.tz * 1000); w.u16(q.high * 1000); w.u16(q.dur * 1000); } }
  w.u8(s.wools.length); for (const o of s.wools) { w.u16(o.id); w.i16(o.x * 1000); w.i16(o.z * 1000); } return w.done();
}
/** 格式不對回傳 null */
export function unpack(b) {
  try {
    const r = new R(b); if (r.u8() !== 2) return null; const s = { round: r.u8(), t: r.u32(), phase: PHASES[r.u8()], pre: r.u16() / 1000, left: r.u16() / 1000, humans: r.u8(), seed: r.u32(), next: r.u16(), winner: [null, 'nian', 'human'][r.u8()], actors: [], shots: [], wools: [] }, m = () => r.i16() / 1000, u = () => r.u16() / 1000; if (!s.phase) return null;
    let n = r.u8(); if (n > GAME.maxPlayers) return null; while (n--) { const id = r.u8(), f = r.u8(), act = ACTS[f >> 1]; if (!act) return null; s.actors.push({ id, role: f & 1 ? 'nian' : 'human', act, x: m(), y: m(), z: m(), yaw: r.i16() / ANG, vx: m(), vy: m(), vz: m(), hp: r.u8(), hpMax: r.u8(), cd: [u(), u(), u()], actT: u(), inv: u(), ax: m(), az: m(), mx: r.i8() / 127, mz: r.i8() / 127, ack: r.u16(), hits: r.u8(), knocks: r.u8(), wool: r.u8() }); }
    n = r.u8(); while (n--) { const q = { id: r.u16(), owner: r.u8(), by: r.u8() }, f = r.u8(); q.kind = f & 1 ? 'rocket' : 'cracker'; q.reflected = !!(f & 2); q.x = m(); q.z = m(); q.t = u(); if (f & 1) Object.assign(q, { yaw: r.i16() / ANG, gone: u(), range: HUMAN.rocket.range, y0: 0, tx: 0, tz: 0, high: 0, dur: 1 }); else Object.assign(q, { y0: u(), tx: m(), tz: m(), high: u(), dur: u(), yaw: 0, gone: 0, range: 0 }); s.shots.push(q); }
    n = r.u8(); while (n--) s.wools.push({ id: r.u16(), x: m(), z: m() }); return s;
  } catch { return null; }
}
/** 訪客的操作：序號、移動、方向，共 7 位元組 */
export function packInput(seq, mx, mz, yaw) { const w = new W(8); w.u8(1); w.u16(seq & 65535); w.i8(mx * 127); w.i8(mz * 127); w.i16(wrap(yaw) * ANG); return w.done(); }
export function unpackInput(b) { if (!(b instanceof ArrayBuffer) || b.byteLength !== 7) return null; const r = new R(b); if (r.u8() !== 1) return null; const o = { seq: r.u16(), mx: r.i8() / 127, mz: r.i8() / 127, yaw: r.i16() / ANG }; return Math.abs(o.yaw) <= 3.1417 ? o : null; }

/* ================= 簡單機器人（測試與單機練習） ================= */
/** 每一步呼叫一次；mem 是給每個機器人的記憶 */
export function botThink(sim, id, mem) {
  const s = sim.s, a = sim.actor(id); if (!a || a.act === 'dead' || s.phase !== 'play') return; const rnd = Math.random, foes = s.actors.filter(b => b.role !== a.role && b.act !== 'dead');
  let t = null, d = 1e9; for (const f of foes) { const e = hyp(f.x - a.x, f.z - a.z) + (f.act === 'down' || f.act === 'fly' ? 6 : 0); if (e < d) { d = e; t = f; } } if (!t) return;
  mem.turn = (mem.turn ?? 0) - DT; if (mem.turn <= 0) { mem.turn = .4 + rnd() * .9; mem.side = rnd() < .5 ? -1 : 1; mem.bias = rnd() * .7; }
  const aim = Math.atan2(t.x - a.x, t.z - a.z); let go = aim, sp = 1;
  if (a.role === 'nian') { go += mem.side * mem.bias * .4; if (d < 2 && rnd() < .12) sim.skill(id, 1, aim); else if (d > 3 && d < 8 && rnd() < .05) sim.skill(id, 0, aim); else if (s.shots.some(q => !q.reflected && hyp(q.tx - a.x, q.tz - a.z) < 1.8 && q.t > .55) && rnd() < .1) sim.skill(id, 2, aim); }
  else { const mad = t.act === 'charge_warn' || d < 4.5; go = mad ? aim + Math.PI + mem.side * .9 : d > 9 ? aim + mem.side * .5 : aim + mem.side * 1.5; sp = mad ? 1 : .75; if (mad && rnd() < .04) sim.skill(id, 0, go); else if (rnd() < .025) sim.skill(id, 1, aim); else if (d < 14 && rnd() < .015) sim.skill(id, 2, aim); }
  if (Math.abs(a.x) > 11.5 || Math.abs(a.z) > 11.5) go = Math.atan2(-a.x, -a.z) + mem.side * .6;
  sim.input(id, Math.sin(go) * sp, Math.cos(go) * sp, go);
}
