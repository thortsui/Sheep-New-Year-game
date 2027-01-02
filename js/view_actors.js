// 角色：模型沒有動畫片段，全部用程式擺骨架。
// 人物四個模型的靜止姿勢各不相同，所以姿勢用「四肢要指的方向」描述，由靜止方向換算旋轉，四個人就能共用同一套動作。
import * as T from 'three';
import * as SK from 'three/addons/utils/SkeletonUtils.js';
import { get, MAT, SKINS } from './view_assets.js';
import { prop, PUFF } from './fx.js';
import { Couplets } from './couplet.js';
import { KNOCK, NIAN, HUMAN, GIFT } from './config.js';
import { twins } from './sim.js';

const { sin, cos, PI, min, max, abs } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), ease = t => t * t * (3 - 2 * t);
const qa = new T.Quaternion(), qb = new T.Quaternion(), eu = new T.Euler();
/** 暈眩全程幾秒（含一開始的後退）與進度 0～1 */
const STUN = NIAN.push.time + NIAN.stun.time; export const stunK = t => clamp(t / STUN);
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
    // 準備射的時候抱著的沖天炮：很粗，雙手抱著、頭朝前
    const q = prop('rocket'); this.hold = new T.Mesh(q.geo, q.mat); this.hold.visible = false; this.hold.castShadow = false; this.hold.rotation.x = PI / 2; this.hold.position.set(-.05, .92, .62); this.pivot.add(this.hold); this.height = HUMAN_H;
  }
  w(n, x, y, z) { this.want[n].set(x, y, z).normalize(); }
  arms(lu, ll, ru, rl) { this.w('upperArmL', ...lu); this.w('lowerArmL', ...ll); this.w('handL', ...ll); this.w('upperArmR', ...ru); this.w('lowerArmR', ...rl); this.w('handR', ...rl); }
  leg(s, th, kn, out = .06) { const x = s === 'L' ? out : -out, a = th - kn; this.w('upperLeg' + s, x, -cos(th), sin(th)); this.w('lowerLeg' + s, x * .5, -cos(a), sin(a)); this.w('foot' + s, x, -.42 * cos(a) + sin(a) * .75 * (a > 0 ? 1 : .8), cos(a) * .9 + .1); }
  /** a＝frame() 的角色；mood＝結算時的 'cheer'／'sad' */
  update(dt, a, mood) {
    this.t += dt; const t = this.t, act = mood || a.act || 'idle', T0 = a.actT || 0; let sp = Math.hypot(a.vx || 0, a.vz || 0); if (mood) sp = 0; this.sp += (sp - this.sp) * min(1, dt * 12);
    const L = this.lw, H = this.hw; L[0] = L[1] = L[2] = H[0] = H[1] = H[2] = 0; let lift = 0, tilt = 0, rate = 20, ground = true; const run = clamp(this.sp / 2.2), br = sin(t * 2.4) * .03;
    const fast = clamp((this.sp - 2.3) / 1.15); if (run > .05) this.ph += dt * (11.3 + 3.7 * fast);   // 每秒 2.3 公尺以下步頻固定、步幅跟著速度變大；再快（走路是 3.45）步幅和步頻各加一些，腳往後踩的距離才和前進的一樣，不會滑步
    const p = this.ph, s = sin(p), A = .85 * run * (1 + .4 * fast);
    // 底：待機與跑
    const kneeL = run * (.35 + 1.05 * max(0, cos(p + .5))), kneeR = run * (.35 + 1.05 * max(0, -cos(p + .5)));
    this.leg('L', s * A + .1 * run, kneeL); this.leg('R', -s * A + .1 * run, kneeR); const sw = s * .95 * run;
    this.arms([.42 - .1 * run, -1, -sw - .05], [.12, -1 + .75 * run, .35 - sw * .5 + run * .75], [-.42 + .1 * run, -1, sw - .05], [-.12, -1 + .75 * run, .35 + sw * .5 + run * .75]);
    L[0] = .2 * run + br; L[1] = -s * .16 * run; H[0] = -.12 * run - br; H[1] = s * .1 * run + (1 - run) * sin(t * .7) * .18; lift = abs(cos(p)) * .06 * run;
    if (act === 'dash') { L[0] = .62; H[0] = -.45; this.arms([.5, -.35, -1], [.35, -.1, -1], [-.5, -.35, -1], [-.35, -.1, -1]); this.leg('L', .95, .5); this.leg('R', -.95, .55); rate = 34; lift = .06; }
    else if (act === 'throw') {   // 一按就甩出去：手從頭上往前揮，身體跟著往前壓、往左扭；剩下的時間慢慢收回來
      const f = ease(clamp(.35 + T0 / .1)) * (1 - ease(clamp((T0 - .15) / (HUMAN.throw.time - .15)))), q = 1 - f, up = clamp(1 - T0 / .07); L[1] = .7 * f - .3 * up; L[0] += .42 * f; H[1] = -.45 * f;
      this.arms([.5, -.3 * f - .8 * q, -.3 * f], [.25, -.05 * f - .7 * q, .3], [-.5, -.05 * f - .9 * q + 1.6 * up, 1.6 * f - .4 * up], [-.12, -.2 * f - .6 * q + 1.4 * up, 1.6 * f + .3 * q]); if (run < .3) { this.leg('L', .42 * f, .25 * f, .1); this.leg('R', -.32 * f, .3 * f, .1); } rate = 60;
    }
    else if (act === 'rocket_warn') {   // 準備：抱著沖天炮越蹲越低、往前瞄
      const b = ease(clamp(T0 / (HUMAN.rocket.warn * .7))), q = sin(t * 46) * .02 * b; L[0] = .06 + .24 * b; this.arms([.2, -.35 + q, 1], [-.35, .15 + q, 1], [-.35, -.3 + q, 1], [.1, .12 + q, 1]); this.leg('L', .4 + .5 * b, .45 + .75 * b, .16); this.leg('R', -.3 - .25 * b, .3 + .6 * b, .16); rate = 34; H[0] = -.05 - .2 * b;
    }
    else if (act === 'rocket') {   // 射出：被後座力推得往後仰
      const b = ease(clamp(.5 + T0 / .1)) * (1 - .4 * ease(clamp((T0 - .08) / (HUMAN.rocket.time - .08)))), q = 1 - b; L[0] = -.42 * b; this.arms([.25, -.1 * b - .9 * q, b], [-.2 * b, .45 * b - .8 * q, b + .3 * q], [-.35, -.05 * b - .9 * q, b], [.05, .4 * b - .8 * q, b + .3 * q]); this.leg('L', .85 * b, 1.1 * b, .06 + .1 * b); this.leg('R', -.5 * b, .8 * b, .06 + .1 * b); rate = 44; H[0] = .25 * b;
    }
    else if (act === 'fly') { const w = t * 17; tilt = -min(1.45, T0 * 3.2); L[0] = -.3; this.arms([1, .3 + .5 * sin(w), .3], [.8, .8 * cos(w), .4], [-1, .3 + .5 * cos(w), .3], [-.8, .8 * sin(w), .4]); this.leg('L', .7 + .4 * sin(w), .7, .25); this.leg('R', .7 + .4 * cos(w), .7, .25); H[0] = .3; ground = false; rate = 26; }
    else if (act === 'down') { const up = ease(clamp((T0 - (HUMAN.up - .42)) / .42)); tilt = -PI / 2 * (1 - up); ground = up > .5; const w = sin(t * 9) * .08 * (1 - up); this.arms([1, -.35 - up, .1 + w], [.9, -.4 - up * .5, .1], [-1, -.35 - up, .1 - w], [-.9, -.4 - up * .5, .1]); const c = sin(up * PI); this.leg('L', .18 + 1.1 * c, .25 + 1.7 * c, .22); this.leg('R', .1 + .9 * c, .15 + 1.6 * c, .22); L[0] = .9 * c; H[1] = sin(t * 5) * .3 * (1 - up); rate = 22; }
    else if (act === 'cheer') { const j = abs(sin(t * 5.2)); lift = j * .32; this.arms([.45, 1, .1], [.1 + .3 * sin(t * 10), 1, .1], [-.45, 1, .1], [-.1 + .3 * sin(t * 10), 1, .1]); this.leg('L', .15 + .3 * j, .3 + .5 * j, .14); this.leg('R', -.1 + .2 * j, .3 + .5 * j, .14); H[0] = -.25; }
    else if (act === 'sad') { L[0] = .42; H[0] = .45; H[1] = sin(t * 1.6) * .25; this.arms([.2, -1, .35], [.05, -1, .4], [-.2, -1, .35], [-.05, -1, .4]); this.leg('L', .2, .3); this.leg('R', .1, .25); }
    this.hold.visible = act === 'rocket_warn'; this.hold.scale.setScalar(a.buff === 'huge' ? 2.3 : 1.3);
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
/** 變澎時毛球的中心（模型座標，會再乘 NIAN_SCALE）與半徑 */
const BALL = { y: 1.5, z: .02, r: 1.36 };
/** 每個頂點要不要跟著變成毛球：頭、腿、尾巴上的毛不要 */
function ballWeight(geo, bones) {
  if (geo.attributes.ball) return; const out = bones.map(b => { for (let o = b; o?.isBone; o = o.parent) if (/^(head|frontUpper|backUpper|tail)/.test(o.name)) return 1; return 0; }), I = geo.attributes.skinIndex, W = geo.attributes.skinWeight, a = new Float32Array(I.count);
  for (let i = 0; i < I.count; i++) { let k = 1; for (let j = 0; j < 4; j++) k -= W.getComponent(i, j) * out[I.getComponent(i, j)]; a[i] = max(0, k); } geo.setAttribute('ball', new T.BufferAttribute(a, 1));
}
/** 讓毛的頂點往一顆大球推：u 是 0～1.4 的膨脹程度，c 是球心高度，shake 是表面抖動 */
function balloon(mat, U, plain = false) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = 'attribute float ball;uniform float uPuff,uTime;uniform vec3 uBall;\n' + s.vertexShader.replace('#include <project_vertex>', `if(uPuff>.001){vec3 q=(position-vec3(0.,.77,0.))/vec3(.44,.5,.6);float l=clamp(length(q),.72,1.2);vec3 n=normalize(q);
float b=1.+(l-1.)*.42+.05*sin(n.x*7.+1.)*sin(n.y*8.)*sin(n.z*7.+2.)+.025*sin(n.y*9.+n.x*6.+uTime*34.);vec3 g=uBall+n*${BALL.r.toFixed(2)}*b*max(1.,uPuff);transformed=mix(transformed,g,min(1.,uPuff)*ball);${mat.isMeshDepthMaterial ? '' : 'vNormal=normalize(mix(vNormal,normalMatrix*n,.55*min(1.,uPuff)*ball));'}}
#include <project_vertex>`);
    if (plain) return;
    // 輪廓的暖金色邊光：大紅羊毛才不會和紅柱子、紅燈籠糊在一起（陰影用的材質沒有這一段，不受影響）
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=vec3(1.,.5,.2)*pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.)*.4;\n#include <opaque_fragment>');
  }; mat.customProgramCacheKey = () => plain ? 'balloon2' : 'balloon'; return mat;
}
/** 腿長（公尺，體型 1 倍時；前腳 0.70、後腳 0.71） */
const LEG = .7;
const D2R = PI / 180, NB = ['spine', 'chest', 'neck', 'head', 'jaw', 'frontUpperL', 'frontLowerL', 'frontUpperR', 'frontLowerR', 'backUpperL', 'backLowerL', 'backFootL', 'backUpperR', 'backLowerR', 'backFootR', 'tail_0', 'tail_1', 'tail_2', 'earL_0', 'earR_0'];
/** 變澎時要一起搬到球面上的骨頭 */
const PUFFED = ['hips', 'neck', 'head', 'frontUpperL', 'frontUpperR', 'backUpperL', 'backUpperR', 'tail_0'];
/** 變澎的膨脹程度：先不動（身體在縮）、砰地脹過頭、彈幾下穩住、最後噗噗漏氣 */
function puffAt(t) {
  if (t < PUFF.pop) return 0; const x = t - PUFF.pop; if (t < PUFF.leak) return 1 - Math.exp(-6 * x) * cos(x * 23) + sin(t * 33) * .012;
  const u = clamp((t - PUFF.leak) / (NIAN.puff.time - PUFF.leak)); return max(0, (1 - u ** 1.4) * (1 + .13 * sin(u * 34)));
}
/** 「叫人」的分身：沿用本體的幾何、骨架和動作，只換成純白材質、換位置，所以不用再算一次姿勢。沒有名字、血量和春聯 */
const white = () => new T.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, emissive: '#dfe6ff', emissiveIntensity: .3 }), WHITE = white(), TM = new T.Matrix4(), T2 = new T.Matrix4();
class Twins {
  constructor(o) {
    this.o = o; this.mat = balloon(white(), o.U, true); this.group = new T.Group(); this.group.name = 'twins'; this.group.visible = false; this.k = 0; this.list = [0, 1].map(() => ({ gap: 0, s: 0, m: new T.Matrix4() }));
    for (const e of this.list) for (const src of o.meshes) { const m = new T.SkinnedMesh(src.geometry, src.material === o.wool ? this.mat : WHITE); m.bind(src.skeleton, src.bindMatrix); m.frustumCulled = false; m.updateMatrixWorld = () => { m.matrixWorld.multiplyMatrices(e.m, src.matrixWorld); m.bindMatrixInverse.copy(src.bindMatrixInverse); }; m.visible = false; e.list = (e.list || []).concat(m); this.group.add(m); }
  }
  /** 依本體現在的位置排好；出現和消失各縮放約 0.2 秒，擠在牆邊時縮小收進本體 */
  update(dt, a) {
    const on = a.buff === 'twin' && a.act !== 'dead'; this.k = clamp(this.k + (on ? dt : -dt) / .2); this.group.visible = this.k > 0; if (!this.k) { this.fresh = true; return; }
    const g = this.o.group.position, yaw = this.o.group.rotation.y, L = twins({ x: g.x, z: g.z, yaw }), f = this.fresh ? 1 : 1 - Math.exp(-22 * dt); this.fresh = false;
    this.list.forEach((e, i) => { e.gap += (L[i].gap - e.gap) * f; e.s = ease(this.k) * ease(clamp((e.gap - .8) / .6)); const v = e.s > .01; for (const m of e.list) m.visible = v; e.x = g.x + cos(yaw) * L[i].side * e.gap; e.z = g.z - sin(yaw) * L[i].side * e.gap; e.m.makeTranslation(e.x, 0, e.z).multiply(TM.makeScale(e.s, e.s, e.s)).multiply(T2.makeTranslation(-g.x, 0, -g.z)); });
  }
  dispose() { this.mat.dispose(); }
}
export class Nian {
  constructor() {
    this.kind = 'nian'; this.wool = MAT.wool.clone(); this.wool.nmap = MAT.wool.nmap; this.wool.emissive = new T.Color('#ff5a34'); this.wool.emissiveIntensity = .1; this.U = { uPuff: { value: 0 }, uTime: { value: 0 }, uBall: { value: new T.Vector3(0, BALL.y, BALL.z) } }; balloon(this.wool, this.U);
    Object.assign(this, body('nian_sheep', k => k === 'wool' ? this.wool : MAT.horn)); this.group = new T.Group(); this.pivot = new T.Group(); this.group.add(this.pivot); this.pivot.add(this.root); this.pivot.scale.setScalar(NIAN_SCALE);
    this.t = Math.random() * 9; this.ph = 0; this.sp = 0; this.cur = {}; for (const n of NB) this.cur[n] = [0, 0, 0]; this.pit = 0; this.lift = 0; this.puff = 0; this.roll = 0; this.height = 2.35; this.hitT = 0; this.back = 0; this.sq = 0; this.sv = 0; this.was = '';
    this.p0 = {}; for (const n of PUFFED) this.p0[n] = this.bones[n].position.clone(); this.cz = this.p0.hips.z + this.bones.spine.position.z + this.bones.chest.position.z; for (const m of this.meshes) if (m.material === this.wool) { ballWeight(m.geometry, this.skeleton.bones); m.customDepthMaterial = balloon(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), this.U); }
    this.couplets = new Couplets(this.bones.hips, this.U); this.twins = new Twins(this); this.group.add(this.twins.group);
  }
  /** 被炸到：身體往後仰一下。只疊在原本的動作上，不會蓋掉正在用的技能；(x,z)＝被推去的方向 */
  hit(x = 0, z = 0) { this.hitT = .32; const l = Math.hypot(x, z); this.hv = l > .01 ? [x / l, z / l] : [-sin(this.group.rotation.y), -cos(this.group.rotation.y)]; }
  update(dt, a, mood) {
    this.t += dt; const t = this.t, act = mood || a.act || 'idle', T0 = a.actT || 0, W = {}, S = (n, x, y = 0, z = 0) => W[n] = [x, y, z]; let sp = Math.hypot(a.vx || 0, a.vz || 0); if (mood) sp = 0; this.sp += (min(sp / (this.k || 1), 34) - this.sp) * min(1, dt * 12);   // 體型越大步伐越慢，縮小時小碎步
    // 步伐：每隻腳一圈分成「著地往後掃」和「抬起來收回前面」兩段。往後掃的速度＝前進速度，蹄碰地的時候才不會滑；跑越快掃得越快、騰空越久（像馬在奔），步頻只增加一點點，不會快到像抽搐
    const run = clamp(this.sp / 2.5), pace = min(4, 1 + .14 * this.sp), A = min(.8, run * (.35 + .045 * this.sp)), land = clamp(2 * A * LEG * pace / max(this.sp, .1), .15, .6), p = (this.ph += dt * pace * 2 * PI), s = sin(p), c = cos(p), br = sin(t * 2) * 2;
    /** 一隻腳現在的 [往後擺幾度, 抬起來多少 0～1]；off 是這隻腳比左前腳晚多少圈 */
    const leg = off => { const u = ((p / (2 * PI) - off) % 1 + 1) % 1; if (u < land) return [A * (2 * u / land - 1) / D2R, 0]; const y = (u - land) / (1 - land); return [A * cos(PI * y) / D2R, sin(PI * y)]; }, [fl, flh] = leg(0), [fr, frh] = leg(.09), [bl, blh] = leg(.5), [bk, bkh] = leg(.59); let pit = 0, lift = 0, puff = 0, roll = 0, rate = 18, push = 0, wag = 0, sway = 0; if (this.was !== act) { if (this.was === 'puff') this.sv = -7; this.was = act; }
    S('spine', br * .4 + run * 4 * c); S('chest', run * -4 * c); S('neck', br + run * (6 + 7 * s)); S('head', -br - run * (5 + 6 * s), (1 - run) * sin(t * .8) * 14); S('jaw', 4 + run * 7 + br); S('tail_0', run * 18 + sin(t * 3) * 6, 0, sin(t * 4) * 10); S('tail_1', 0, 0, sin(t * 4 - .6) * 10); S('tail_2', 0, 0, sin(t * 4 - 1.2) * 12); S('earL_0', 0, 8 + 8 * sin(t * 2.3), 0); S('earR_0', 0, -8 - 8 * sin(t * 2.3), 0);
    S('frontUpperL', fl); S('frontLowerL', run * 62 * flh); S('frontUpperR', fr); S('frontLowerR', run * 62 * frh); S('backUpperL', bl); S('backLowerL', run * 40 * blh); S('backFootL', run * -30 * blh); S('backUpperR', bk); S('backLowerR', run * 40 * bkh); S('backFootR', run * -30 * bkh);
    // 身體像搖搖馬：前腳著地時前面低、後腳著地時後面低，四腳都離地的那一下往上彈。前後腳著地的中間點都不抬高，蹄才碰得到地
    { const q = p - (land / 2 + .045) * 2 * PI; pit = run * .035 * cos(q); lift = run * (.035 * (1 - cos(2 * q)) + .027 * max(0, cos(q))); }
    if (act === 'charge') { S('neck', 38 + 5 * s); S('head', 4); S('jaw', 10); rate = 60; pit = .06; lift += .04; }
    else if (act === 'charge_end') { const k = 1 - ease(clamp(T0 / NIAN.charge.back)); S('neck', 10 * k); S('head', -12 * k); S('jaw', 12); S('chest', -5 * k); S('frontUpperL', -30 * k); S('frontUpperR', -26 * k); S('frontLowerL', 6 * k); S('frontLowerR', 6 * k); S('backUpperL', -22 * k); S('backUpperR', -18 * k); pit = -.08 * k; lift = 0; S('tail_0', 14 * k); rate = 45; }   // 收招：四腳撐住煞車
    else if (act === 'butt') { // 沒有前搖：一按就撞出去，頭從左甩到右（正面 180 度），剩下的時間慢慢收回來
      const k = clamp(T0 / NIAN.butt.total), w = k < .35 ? 1 - 2 * ease(k / .35) : -1 + ease((k - .35) / .65), out = k < .15 ? .65 + .35 * k / .15 : 1 - ease((k - .15) / .85); push = .75 * out; wag = .8 * w; S('neck', 18 * out - 4, 48 * w); S('head', -14 * out, 26 * w, -16 * w);
      S('jaw', 26 * out + 4); S('chest', -10 * out); S('frontUpperL', -34 * out); S('frontUpperR', -30 * out); S('backUpperL', 16 * out); S('backUpperR', 16 * out); pit = -.2 * out; lift = .1 * out; rate = 75; }
    else if (act === 'puff') { // 整隻脹成毛球：頭、腿、尾巴被推到球面上，四隻腳張開亂踢；漏氣時左右亂甩
      puff = puffAt(T0); const o = min(1, puff), j = sin(t * 24) * 9; if (T0 < PUFF.pop) { this.sq = -.38 * sin(PI / 2 * T0 / PUFF.pop); this.tight = true; } else if (this.tight) { this.tight = false; this.sq = 0; this.sv = 5; } if (T0 > PUFF.leak) wag = sin(T0 * 44) * .2;
      S('spine', 0); S('chest', 0); S('neck', -8 * o); S('head', -6 + sin(t * 20) * 4, 0, sin(t * 15) * 5); S('jaw', 34); S('frontUpperL', -34 * o + j, 0, 48 * o); S('frontUpperR', -34 * o - j, 0, -48 * o); S('backUpperL', 34 * o - j, 0, 48 * o); S('backUpperR', 34 * o + j, 0, -48 * o); S('backLowerL', 0); S('backLowerR', 0); S('tail_0', 0, 0, sin(t * 26) * 24); rate = 40; }
    else if (act === 'stun') { // 被炸暈：先後仰，再頭重腳輕地晃，最後一小段慢慢站穩（時間照設定值算）
      const D = NIAN.stun.time, k = ease(clamp((T0 - NIAN.push.time * .6) / min(.16, D * .25))) * ease(clamp((STUN - T0) / min(.25, D * .35))), w = max(0, T0 - NIAN.push.time * .6) * max(7.5, 3 * PI / D); sway = .13 * k * sin(w); wag = .12 * k * sin(w * .5 + 1); S('neck', 16 * k + 10 * k * sin(w + .6), 16 * k * cos(w)); S('head', 8 * k, 14 * k * sin(w), 24 * k * cos(w)); S('jaw', 6 + 22 * k); S('frontUpperL', 10 * k * sin(w), 0, 16 * k); S('frontUpperR', -10 * k * sin(w), 0, -16 * k); S('frontLowerL', 14 * k * max(0, cos(w))); S('frontLowerR', 14 * k * max(0, -cos(w))); S('backUpperL', -8 * k * sin(w), 0, 14 * k); S('backUpperR', 8 * k * sin(w), 0, -14 * k); S('tail_0', -10 * k, 0, 20 * k * sin(w)); pit = .03 * k; lift = -.03 * k; rate = 22; }
    else if (act === 'dead') { roll = PI / 2 * (T0 ? ease(clamp(T0 / .45)) : 1); S('neck', -6); S('head', 6, 0, 8); S('jaw', 26); S('frontUpperL', -30 + sin(t * 3) * 3); S('frontUpperR', -16); S('backUpperL', 26); S('backUpperR', 14); S('tail_0', 10); lift = 0; pit = 0; }
    else if (act === 'cheer') { const j = abs(sin(t * 4.4)); lift = j * .3; pit = -.3 * j; S('neck', -14); S('head', -12 + sin(t * 9) * 6); S('jaw', 30); S('frontUpperL', -36 * j); S('frontUpperR', -30 * j); S('backUpperL', 16 * j); S('backUpperR', 16 * j); }
    else if (act === 'sad') { S('neck', 30); S('head', 14, sin(t * 1.5) * 12); }
    let tipX = 0, tipZ = 0; if (this.hitT > 0) { this.hitT = max(0, this.hitT - dt); const k = sin(PI * min(1, (1 - this.hitT / .32) * .85 + .15)) * .2, y = this.group.rotation.y, [x, z] = this.hv; tipX = k * (x * sin(y) + z * cos(y)); tipZ = -k * (x * cos(y) - z * sin(y)); if (act === 'idle' || act === 'run') S('neck', -12 * k * 5); }   // 往被推的方向傾斜
    const k = 1 - Math.exp(-rate * dt), kl = 1 - Math.exp(-max(rate, 18 + 60 * run) * dt);   // 跑的時候腿要跟緊步伐：照平常的速度慢慢跟，擺幅會縮水、時間也會晚，蹄就變成在往前伸的時候碰地
    for (const n of NB) { const q = this.cur[n], w = W[n] || [0, 0, 0], b = this.bones[n], f = /^(front|back)/.test(n) ? kl : k; for (let i = 0; i < 3; i++) q[i] += (w[i] - q[i]) * f; b?.rotation.set(q[0] * D2R, q[1] * D2R, q[2] * D2R); }
    this.pit += (pit - this.pit) * kl; this.lift += (lift - this.lift) * kl; this.roll += (roll - this.roll) * (1 - Math.exp(-10 * dt)); if (act === 'puff') this.puff = puff; else this.puff *= Math.exp(-16 * dt);
    // 彈簧：縮放的餘震（脹開、漏完氣之後抖幾下）
    for (let h = dt; h > 0; h -= .012) { const q = min(h, .012); this.sv += (-this.sq * 520 - this.sv * 13) * q; if (act !== 'puff' || T0 >= PUFF.pop) this.sq += this.sv * q; else this.sv = 0; }
    const f = this.puff, o = min(1, f), B = this.bones, P0 = this.p0, r = BALL.r * max(1, f), on = (n, x, y, z, s) => { const v = B[n].position.copy(P0[n]); if (o > .001) v.set(v.x + (x - v.x) * o, v.y + (y - v.y) * o, v.z + (z - v.z) * o); B[n].scale.setScalar(1 + (s - 1) * o); };
    // 骨頭座標是相對父骨頭的，先算出球面上的位置再扣掉
    const cy = BALL.y + r - BALL.r, hy = P0.hips.y + (cy - P0.hips.y) * o; this.U.uPuff.value = f < .001 ? 0 : f; this.U.uTime.value = t; this.U.uBall.value.y = cy; B.hips.position.set(P0.hips.x, hy + this.lift, P0.hips.z); B.hips.rotation.x = this.pit;
    const hz = P0.hips.z, cz = this.cz;
    on('neck', 0, r * .3, r * .72 - cz, 1.15); on('head', 0, r * .08, r * .2, 1.42); for (const [s, k] of [['L', 1], ['R', -1]]) { on('frontUpper' + s, k * r * .55, -r * .66, r * .42 - cz, 1.25); on('backUpper' + s, k * r * .55, -r * .66, -r * .42 - hz, 1.25); } on('tail_0', 0, r * .25, -r * .9 - hz, 1.8);
    this.wool.emissiveIntensity = .1 + o * .1 + max(0, this.hitT) * 1.6;
    // 春聯：走路輕輕往後擺，衝撞時整條往後飄，停下慢慢垂回來
    this.couplets.update(dt, { wind: act === 'charge' ? 1 : act === 'dead' ? 0 : min(.34, this.sp * .034), amp: act === 'dead' ? 0 : act === 'stun' ? .3 : act === 'charge_end' ? .16 : .04 + run * .12, roll: clamp(this.roll / (PI / 2)), lift: this.lift, pit: this.pit, puff: o });
    this.back += (push - this.back) * k; const w = 1 - this.sq * .5, g = NIAN_SCALE; this.pivot.scale.set(g * w, g * (1 + this.sq), g * w); this.pivot.rotation.set(tipX, wag, this.roll + wag * (act === 'puff' ? .8 : .15) + tipZ + sway); this.pivot.position.set(this.roll * .55, this.roll / (PI / 2) * .5, this.back);
  }
  dispose() { this.twins.dispose(); this.couplets.dispose(); this.skeleton.dispose(); this.wool.dispose(); for (const m of this.meshes) m.customDepthMaterial?.dispose(); }
}
