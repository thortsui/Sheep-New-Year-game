// 角色：模型沒有動畫片段，全部用程式擺骨架。
// 人物四個模型的靜止姿勢各不相同，所以姿勢用「四肢要指的方向」描述，由靜止方向換算旋轉，四個人就能共用同一套動作。
import * as T from 'three';
import * as SK from 'three/addons/utils/SkeletonUtils.js';
import { get, MAT, SKINS, one } from './view_assets.js';
import { KNOCK } from './config.js';

const { sin, cos, PI, min, max, abs } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), ease = t => t * t * (3 - 2 * t);
const qa = new T.Quaternion(), qb = new T.Quaternion(), eu = new T.Euler();
export const HUMAN_H = 1.6, NIAN_SCALE = 1.32;

function body(name, mats) {
  const L = get(name), root = SK.clone(L.scene), bones = {}, meshes = []; let sk = null;
  root.traverse(o => { if (o.isSkinnedMesh) { sk ||= o; meshes.push(o); } if (o.isBone) bones[o.name] = o; });
  const parent = sk.parent, bm = sk.bindMatrix, skeleton = sk.skeleton; meshes.forEach(m => m.removeFromParent()); const out = [];
  for (const k in L.geos) { const m = new T.SkinnedMesh(L.geos[k], mats(k, L)); m.bind(skeleton, bm); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false; parent.add(m); out.push(m); }
  return { root, bones, meshes: out, skeleton };
}

/* ---------- 人物 ---------- */
const LIMB = ['upperArmL', 'lowerArmL', 'handL', 'upperArmR', 'lowerArmR', 'handR', 'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR'];
export class Human {
  constructor(skin) {
    this.kind = 'human'; const id = SKINS[((skin | 0) % 4 + 4) % 4], b = body(id, (k, L) => k === 'face' ? L.faceMat : MAT[k] || MAT.body); Object.assign(this, b);
    this.group = new T.Group(); this.pivot = new T.Group(); this.group.add(this.pivot); this.pivot.add(b.root); const B = this.bones;
    this.rest = {}; this.len = {}; this.dir = {}; this.want = {};
    for (const n of LIMB) { const t = B[n].userData.tail; this.len[n] = Math.hypot(...t); this.rest[n] = new T.Vector3(...t).normalize(); this.dir[n] = new T.Vector3(0, -1, 0); this.want[n] = new T.Vector3(0, -1, 0); }
    this.legOff = abs(B.upperLegL.position.y); this.soft = Object.values(B).filter(o => o.userData.phys && !/^(rk|mt|bomb)/.test(o.name)).map(o => ({ o, q: o.quaternion.clone(), k: /^cape/.test(o.name) ? .55 : .3 }));
    this.t = Math.random() * 9; this.ph = 0; this.sp = 0; this.lean = [0, 0, 0]; this.lw = [0, 0, 0]; this.head = [0, 0, 0]; this.hw = [0, 0, 0]; this.lift = 0; this.tilt = 0; this.first = true;
    // 手上臨時拿的道具
    this.hold = {}; for (const n of ['cracker', 'rocket']) { const m = new T.Mesh(one(n), MAT.prop); m.visible = false; m.castShadow = false; this.hold[n] = m; B.handR.add(m); }
    this.hold.cracker.scale.setScalar(1.5); this.hold.cracker.position.set(0, 0, .03); this.hold.rocket.scale.setScalar(1.5); this.height = HUMAN_H;
  }
  w(n, x, y, z) { this.want[n].set(x, y, z).normalize(); }
  arms(lu, ll, ru, rl) { this.w('upperArmL', ...lu); this.w('lowerArmL', ...ll); this.w('handL', ...ll); this.w('upperArmR', ...ru); this.w('lowerArmR', ...rl); this.w('handR', ...rl); }
  leg(s, th, kn, out = .06) { const x = s === 'L' ? out : -out, a = th - kn; this.w('upperLeg' + s, x, -cos(th), sin(th)); this.w('lowerLeg' + s, x * .5, -cos(a), sin(a)); this.w('foot' + s, x, -.42 * cos(a) + sin(a) * .75 * (a > 0 ? 1 : .8), cos(a) * .9 + .1); }
  /** a＝frame() 的角色；mood＝結算時的 'cheer'／'sad' */
  update(dt, a, mood) {
    this.t += dt; const t = this.t, act = mood || a.act || 'idle', T0 = a.actT || 0; let sp = Math.hypot(a.vx || 0, a.vz || 0); if (mood) sp = 0; this.sp += (sp - this.sp) * min(1, dt * 12);
    const L = this.lw, H = this.hw; L[0] = L[1] = L[2] = H[0] = H[1] = H[2] = 0; let lift = 0, tilt = 0, rate = 20, ground = true; const run = clamp(this.sp / 2.2), br = sin(t * 2.4) * .03;
    this.ph += dt * (this.sp * 2.35 + (run > .05 ? 2 : 0)); const p = this.ph, s = sin(p), A = .85 * run;
    // 底：待機與跑
    const kneeL = run * (.35 + 1.05 * max(0, cos(p + .5))), kneeR = run * (.35 + 1.05 * max(0, -cos(p + .5)));
    this.leg('L', s * A + .1 * run, kneeL); this.leg('R', -s * A + .1 * run, kneeR); const sw = s * .95 * run;
    this.arms([.42 - .1 * run, -1, -sw - .05], [.12, -1 + .75 * run, .35 - sw * .5 + run * .75], [-.42 + .1 * run, -1, sw - .05], [-.12, -1 + .75 * run, .35 + sw * .5 + run * .75]);
    L[0] = .2 * run + br; L[1] = -s * .16 * run; H[0] = -.12 * run - br; H[1] = s * .1 * run + (1 - run) * sin(t * .7) * .18; lift = abs(cos(p)) * .06 * run;
    let hc = false, hr = false;
    if (act === 'dash') { L[0] = .62; H[0] = -.45; this.arms([.5, -.35, -1], [.35, -.1, -1], [-.5, -.35, -1], [-.35, -.1, -1]); this.leg('L', .95, .5); this.leg('R', -.95, .55); rate = 34; lift = .06; }
    else if (act === 'throw') { const k = clamp(T0 / .35), f = ease(clamp((k - .28) / .4)); hc = k < .5; L[1] = -.55 + 1.15 * f; L[0] += -.18 + .42 * f; this.arms([.5, -.1, .9 - f], [.25, .15, .9 - f * .7], [-.55, .55 - .5 * f, -.7 + 1.6 * f], [-.15, 1 - 1.15 * f, -.5 + 1.5 * f]); rate = 34; }
    else if (act === 'rocket_warn' || act === 'rocket') { const fire = act === 'rocket'; hr = !fire; L[0] = fire ? -.22 : .12; this.arms([.2, -.35, 1], [-.35, .15, 1], [-.35, -.3, 1], [.1, .12, 1]); if (run < .3) { this.leg('L', .55, .65, .14); this.leg('R', -.35, .35, .14); } rate = 28; H[0] = fire ? .1 : -.05; }
    else if (act === 'fly') { const w = t * 17; tilt = -min(1.45, T0 * 3.2); L[0] = -.3; this.arms([1, .3 + .5 * sin(w), .3], [.8, .8 * cos(w), .4], [-1, .3 + .5 * cos(w), .3], [-.8, .8 * sin(w), .4]); this.leg('L', .7 + .4 * sin(w), .7, .25); this.leg('R', .7 + .4 * cos(w), .7, .25); H[0] = .3; ground = false; rate = 26; }
    else if (act === 'down') { const up = ease(clamp((T0 - .78) / .42)); tilt = -PI / 2 * (1 - up); ground = up > .5; const w = sin(t * 9) * .08 * (1 - up); this.arms([1, -.35 - up, .1 + w], [.9, -.4 - up * .5, .1], [-1, -.35 - up, .1 - w], [-.9, -.4 - up * .5, .1]); const c = sin(up * PI); this.leg('L', .18 + 1.1 * c, .25 + 1.7 * c, .22); this.leg('R', .1 + .9 * c, .15 + 1.6 * c, .22); L[0] = .9 * c; H[1] = sin(t * 5) * .3 * (1 - up); rate = 22; }
    else if (act === 'cheer') { const j = abs(sin(t * 5.2)); lift = j * .32; this.arms([.45, 1, .1], [.1 + .3 * sin(t * 10), 1, .1], [-.45, 1, .1], [-.1 + .3 * sin(t * 10), 1, .1]); this.leg('L', .15 + .3 * j, .3 + .5 * j, .14); this.leg('R', -.1 + .2 * j, .3 + .5 * j, .14); H[0] = -.25; }
    else if (act === 'sad') { L[0] = .42; H[0] = .45; H[1] = sin(t * 1.6) * .25; this.arms([.2, -1, .35], [.05, -1, .4], [-.2, -1, .35], [-.05, -1, .4]); this.leg('L', .2, .3); this.leg('R', .1, .25); }
    this.hold.cracker.visible = hc; this.hold.rocket.visible = hr;
    const k = this.first ? 1 : 1 - Math.exp(-rate * dt); for (const n of LIMB) this.dir[n].lerp(this.want[n], k).normalize(); for (let i = 0; i < 3; i++) { this.lean[i] += (L[i] - this.lean[i]) * k; this.head[i] += (H[i] - this.head[i]) * k; } this.lift += (lift - this.lift) * k; this.tilt += (tilt - this.tilt) * (this.first ? 1 : 1 - Math.exp(-16 * dt)); this.first = false;
    this.pose(ground); const lie = clamp(-this.tilt / (PI / 2)), far = act === 'fly' && Math.hypot(a.vx || 0, a.vz || 0) > 12;
    // 被衝撞飛很遠：以身體中心後空翻兩圈，落地時剛好接回躺平
    if (far) this.spin = PI * 4 * ease(clamp(T0 / (KNOCK.charge.time * .92))); else if (act !== 'fly') this.spin = 0; const th = this.tilt - (this.spin || 0); this.pivot.rotation.x = th; this.pivot.position.set(0, lie * .2 + (act === 'fly' ? .5 * lie : 0), lie * .55); if (this.spin) this.pivot.position.set(0, .8 - .8 * cos(th), -.8 * sin(th) - .24 * lie);
    const back = min(1.1, this.sp * .16) + lie * .2; for (const q of this.soft) q.o.quaternion.copy(q.q).multiply(qa.setFromEuler(eu.set(back * q.k + sin(t * 7 + q.k * 9) * .05 * (run + .3), 0, 0)));
    this.pivot.visible = !(a.inv > 0 && act !== 'down' && act !== 'fly' && !mood && (t * 9 % 1) < .3);
  }
  pose(ground) {
    const B = this.bones, l = this.lean, D = this.dir;
    B.spine.rotation.set(l[0] * .5, l[1] * .5, l[2] * .5); B.chest.rotation.set(l[0] * .5, l[1] * .5, l[2] * .5); B.head.rotation.set(...this.head);
    const Qc = qb.setFromEuler(B.spine.rotation).multiply(qa.setFromEuler(B.chest.rotation)).clone();
    const chain = (names, Qp) => { let par = Qp; for (const n of names) { const q = new T.Quaternion().setFromUnitVectors(this.rest[n], D[n]); q.premultiply(Qp); B[n].quaternion.copy(par).invert().multiply(q); par = q; } };
    chain(['upperArmL', 'lowerArmL', 'handL'], Qc); chain(['upperArmR', 'lowerArmR', 'handR'], Qc); const I = new T.Quaternion(); chain(['upperLegL', 'lowerLegL', 'footL'], I); chain(['upperLegR', 'lowerLegR', 'footR'], I);
    const foot = s => this.len['upperLeg' + s] * D['upperLeg' + s].y + this.len['lowerLeg' + s] * D['lowerLeg' + s].y - .085; const y = ground ? this.legOff - min(foot('L'), foot('R')) : this.legOff + .5; this.hy = this.hy === undefined ? y : this.hy + (y - this.hy) * .5; B.hips.position.set(0, this.hy + this.lift, 0);
  }
  dispose() { this.skeleton.dispose(); }
}

/* ---------- 年獸羊 ---------- */
const D2R = PI / 180, NB = ['spine', 'chest', 'neck', 'head', 'jaw', 'frontUpperL', 'frontLowerL', 'frontUpperR', 'frontLowerR', 'backUpperL', 'backLowerL', 'backFootL', 'backUpperR', 'backLowerR', 'backFootR', 'tail_0', 'tail_1', 'tail_2', 'earL_0', 'earR_0'];
export class Nian {
  constructor() {
    this.kind = 'nian'; this.wool = MAT.wool.clone(); this.wool.nmap = MAT.wool.nmap; this.wool.emissive = new T.Color('#ff9a30'); this.wool.emissiveIntensity = 0;
    Object.assign(this, body('nian_sheep', k => k === 'wool' ? this.wool : MAT.horn)); this.group = new T.Group(); this.pivot = new T.Group(); this.group.add(this.pivot); this.pivot.add(this.root); this.pivot.scale.setScalar(NIAN_SCALE);
    this.t = Math.random() * 9; this.ph = 0; this.sp = 0; this.cur = {}; for (const n of NB) this.cur[n] = [0, 0, 0]; this.pit = 0; this.lift = 0; this.puff = 0; this.roll = 0; this.hip0 = this.bones.hips.position.clone(); this.height = 2.35; this.hitT = 0;
  }
  hit() { this.hitT = .45; }
  update(dt, a, mood) {
    this.t += dt; const t = this.t, act = mood || a.act || 'idle', T0 = a.actT || 0, W = {}, S = (n, x, y = 0, z = 0) => W[n] = [x, y, z]; let sp = Math.hypot(a.vx || 0, a.vz || 0); if (mood) sp = 0; this.sp += (min(sp, 9) - this.sp) * min(1, dt * 12);
    const run = clamp(this.sp / 2.5), p = (this.ph += dt * (this.sp * 1.75 + run * 3)), s = sin(p), s2 = sin(p + .55), c = cos(p), br = sin(t * 2) * 2; let pit = 0, lift = 0, puff = 0, roll = 0, rate = 18;
    S('spine', br * .4 + run * 4 * c); S('chest', run * -4 * c); S('neck', br + run * (6 + 7 * s)); S('head', -br - run * (5 + 6 * s), (1 - run) * sin(t * .8) * 14); S('jaw', 4 + run * 7 + br); S('tail_0', run * 18 + sin(t * 3) * 6, 0, sin(t * 4) * 10); S('tail_1', 0, 0, sin(t * 4 - .6) * 10); S('tail_2', 0, 0, sin(t * 4 - 1.2) * 12); S('earL_0', 0, 8 + 8 * sin(t * 2.3), 0); S('earR_0', 0, -8 - 8 * sin(t * 2.3), 0);
    S('frontUpperL', run * (-6 - 46 * s)); S('frontLowerL', run * (12 + 34 * max(0, c))); S('frontUpperR', run * (-6 - 46 * s2)); S('frontLowerR', run * (12 + 34 * max(0, cos(p + .55)))); S('backUpperL', run * (6 + 40 * s)); S('backLowerL', run * (8 - 26 * max(0, c))); S('backFootL', run * (8 + 14 * max(0, c))); S('backUpperR', run * (6 + 40 * s2)); S('backLowerR', run * (8 - 26 * max(0, c))); S('backFootR', run * (8 + 14 * max(0, c))); lift = run * (.05 + .1 * max(0, -c)); pit = run * .1 * s;
    if (act === 'charge_warn') { const k = clamp(T0 / .3), sh = sin(t * 46) * 1.6, paw = max(0, sin(t * 15)); S('neck', 40 * k + sh); S('head', 2); S('jaw', 14); S('chest', 8); S('frontUpperL', -26 - 24 * paw); S('frontLowerL', 14 + 40 * paw); S('frontUpperR', 10); S('backUpperL', 24); S('backLowerL', -12); S('backUpperR', 18); S('backLowerR', -8); pit = -.05; lift = .0; S('tail_0', -24); }
    else if (act === 'charge') { S('neck', 38 + 5 * s); S('head', 4); S('jaw', 10); rate = 30; pit = .06; lift += .04; }
    else if (act === 'butt_warn') { const k = clamp(T0 / .3); S('neck', 34 * k); S('chest', 10 * k); S('head', 12 * k); S('frontUpperL', 18 * k); S('frontUpperR', 18 * k); S('backUpperL', 20 * k); S('backUpperR', 20 * k); pit = .1 * k; rate = 28; }
    else if (act === 'butt') { const k = clamp(T0 / .25); S('neck', -26 + 14 * k); S('head', -22); S('jaw', 26); S('chest', -10); S('frontUpperL', -34 + 26 * k); S('frontUpperR', -30 + 26 * k); S('backUpperL', 14); S('backUpperR', 14); pit = -.3 * sin(PI * clamp(.25 + k * .75)); lift = .06; rate = 40; }
    else if (act === 'puff') { puff = 1 + sin(t * 26) * .05; S('neck', -12); S('head', -14 + sin(t * 20) * 3); S('jaw', 32); const w = 8; S('frontUpperL', -w, 0, 8); S('frontUpperR', -w, 0, -8); S('backUpperL', w, 0, 8); S('backUpperR', w, 0, -8); }
    else if (act === 'dead') { roll = PI / 2 * (T0 ? ease(clamp(T0 / .45)) : 1); S('neck', -6); S('head', 6, 0, 8); S('jaw', 26); S('frontUpperL', -30 + sin(t * 3) * 3); S('frontUpperR', -16); S('backUpperL', 26); S('backUpperR', 14); S('tail_0', 10); lift = 0; pit = 0; }
    else if (act === 'cheer') { const j = abs(sin(t * 4.4)); lift = j * .3; pit = -.3 * j; S('neck', -14); S('head', -12 + sin(t * 9) * 6); S('jaw', 30); S('frontUpperL', -36 * j); S('frontUpperR', -30 * j); S('backUpperL', 16 * j); S('backUpperR', 16 * j); }
    else if (act === 'sad') { S('neck', 30); S('head', 14, sin(t * 1.5) * 12); }
    if (this.hitT > 0) { this.hitT -= dt; const k = this.hitT / .45; S('head', -26 * k, sin(t * 40) * 18 * k); S('neck', -14 * k); pit -= .14 * k; }
    const k = 1 - Math.exp(-rate * dt); for (const n of NB) { const q = this.cur[n], w = W[n] || [0, 0, 0], b = this.bones[n]; for (let i = 0; i < 3; i++) q[i] += (w[i] - q[i]) * k; b?.rotation.set(q[0] * D2R, q[1] * D2R, q[2] * D2R); }
    this.pit += (pit - this.pit) * k; this.lift += (lift - this.lift) * k; this.roll += (roll - this.roll) * (1 - Math.exp(-10 * dt)); this.puff += (puff - this.puff) * (1 - Math.exp(-14 * dt));
    // 變澎：身體骨頭放大、腿和頭縮回原大小，再把身體抬高讓腳仍踩地
    const f = 1 + .48 * this.puff, B = this.bones; B.hips.scale.setScalar(f); for (const n of ['backUpperL', 'backUpperR', 'tail_0', 'neck', 'frontUpperL', 'frontUpperR']) B[n].scale.setScalar(1 / f); B.hips.position.set(this.hip0.x, this.hip0.y + (f - 1) * .17 + this.lift, this.hip0.z * f); B.hips.rotation.x = this.pit;
    this.wool.emissiveIntensity = this.puff * (.42 + .16 * sin(t * 22)) + max(0, this.hitT) * .9; this.pivot.rotation.z = this.roll; this.pivot.position.set(this.roll * .55, this.roll / (PI / 2) * .5, 0);
  }
  dispose() { this.skeleton.dispose(); this.wool.dispose(); }
}
