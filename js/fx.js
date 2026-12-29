// 特效：全部是實例化的物件池，沒在用的不畫。模型特效用淡出變黑（加法混色）或縮小消失，不需要排序。
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { one, MAT } from './view_assets.js';
import { bake } from './map.js';
import { ARENA, HUMAN, NIAN, GIFT } from './config.js';
import { pose, scaleOf, bigOf, rateOf } from './sim.js';
import { rage } from './gift.js';

const { sin, cos, PI, random, min, max } = Math, R = (a, b) => a + random() * (b - a), pick = a => a[random() * a.length | 0];
const M = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), C2 = new T.Color(), E = new T.Euler(), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);

class Pool {
  /** mode：'face' 永遠面向鏡頭、'flat' 貼地、'free' 自由旋轉；dim＝加法混色用變黑淡出、fade＝一般混色用透明度淡出（材質要經過 faded()） */
  constructor(scene, geo, mat, cap, { mode = 'free', dim = false, fade = false, order = 0 } = {}) {
    if (fade) { this.fade = new T.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(T.DynamicDrawUsage); geo = geo.clone().setAttribute('fade', this.fade); }
    this.m = new T.InstancedMesh(geo, mat, cap); this.m.frustumCulled = false; this.m.count = 0; this.m.visible = false; this.m.renderOrder = order; this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.m.setColorAt(0, C.set('#fff')); this.m.instanceColor.setUsage(T.DynamicDrawUsage);
    this.cap = cap; this.mode = mode; this.dim = dim; this.L = []; this.free = []; scene.add(this.m);
  }
  add(x, y, z, o) {
    if (this.L.length >= this.cap) this.free.push(this.L.shift());
    const p = this.free.pop() || { c: new T.Color(), q: new T.Quaternion(), sc: new T.Vector3() }; p.x = x; p.y = y; p.z = z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.g = o.g || 0; p.drag = o.drag || 0; p.s0 = o.s0 ?? 1; p.s1 = o.s1 ?? p.s0; p.life = o.life || .5; p.t = -(o.delay || 0); p.c.set(o.color || '#ffffff'); if (o.k) p.c.multiplyScalar(o.k); p.rx = o.rx || 0; p.ry = o.ry || 0; p.rz = o.rz || 0; p.wx = o.wx || 0; p.wy = o.wy || 0; p.wz = o.wz || 0; p.floor = o.floor; p.follow = o.follow || null; p.pop = o.pop ?? .3; p.hold = o.hold ?? .5; p.sc.set(o.sx || 1, o.sy || 1, o.sz || 1); this.L.push(p); return p;
  }
  update(dt, cam) {
    const L = this.L; let n = 0;
    for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].life) { L[i].follow = null; this.free.push(L[i]); L.splice(i, 1); }
    for (const p of L) {
      if (p.t < 0) continue; const k = p.t / p.life, d = max(0, 1 - p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vx *= .8; p.vz *= .8; p.vy = 0; p.wx = p.wy = p.wz = 0; }
      const e = 1 - (1 - min(1, k / p.pop)) ** 3, f = k < p.hold ? 1 : 1 - (k - p.hold) / (1 - p.hold); let s = p.s0 + (p.s1 - p.s0) * e; if (this.fade) this.fade.array[n] = f; else if (!this.dim) s *= f;
      if (p.follow) p.follow(p); V.set(p.x, p.y, p.z);
      if (this.mode === 'face') { Q.copy(cam.quaternion); if (p.rz) Q.multiply(Q2.setFromAxisAngle(Z, p.rz)); } else Q.setFromEuler(E.set(p.rx, p.ry, p.rz, 'YXZ'));
      M.compose(V, Q, S.copy(p.sc).multiplyScalar(max(.0001, s))); this.m.setMatrixAt(n, M); this.m.setColorAt(n, this.dim ? C.copy(p.c).multiplyScalar(f) : p.c); n++;
    }
    this.m.count = n; this.m.visible = n > 0; if (n) { this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor.needsUpdate = true; this.m.instanceMatrix.clearUpdateRanges(); this.m.instanceMatrix.addUpdateRange(0, n * 16); if (this.fade) this.fade.needsUpdate = true; }
  }
  clear() { for (const p of this.L) { p.follow = null; this.free.push(p); } this.L.length = 0; this.m.count = 0; this.m.visible = false; }
}
/* ---------- 鞭炮、沖天炮、羊毛絮：飛行中和手上共用同一份 ---------- */
const paint = (g, color, shade = 0) => { const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 3); C.set(color); for (let i = 0; i < p.count; i++) { const k = 1 - shade * (.5 - .5 * n.getY(i)); a[i * 3] = C.r * k; a[i * 3 + 1] = C.g * k; a[i * 3 + 2] = C.b * k; } g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; }, made = {};
/** 全場最紅的東西：不受燈光、霧和色調映射影響，明暗直接畫在頂點色上 */
function cracker() {
  const g = one('cracker').clone(), c = g.attributes.color, n = g.attributes.normal; g.computeBoundingBox(); g.translate(0, -.1, 0);
  for (let i = 0; i < c.count; i++) { const r = c.getX(i), k = .8 + .2 * n.getZ(i) * .6 + .1 * n.getX(i); const y = g.attributes.position.getY(i), cap = abs2(n.getY(i)) > .7 && y < .09 && Math.hypot(g.attributes.position.getX(i), g.attributes.position.getZ(i)) < .046; if (cap) c.setXYZ(i, .6, 0, .003); else if (r > .15 && c.getY(i) < r * .3) c.setXYZ(i, k, 0, .004 * k); else c.setXYZ(i, min(1, r * 1.5), min(.8, c.getY(i) * 1.5), c.getZ(i)); }
  return { geo: g, mat: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }) };
}
/** 一整支粗的沖天炮，頭朝 +y，原點在炮身中間。大紅，只有細金邊；明暗畫在頂點色上，看得出立體 */
function rocket() {
  const L = [], add = (g, c, y = 0) => { g = paint((g.index ? g.toNonIndexed() : g).translate(0, y, 0), c); const n = g.attributes.normal, a = g.attributes.color; for (let i = 0; i < a.count; i++) { const k = .68 + .32 * max(0, n.getX(i) * .5 - n.getZ(i) * .75 + n.getY(i) * .45); a.setXYZ(i, a.getX(i) * k, a.getY(i) * k, a.getZ(i) * k); } L.push(g); }, tube = (r, h, y, c, r2 = r) => add(new T.CylinderGeometry(r2, r, h, 18), c, y), A = '#ff0010', B = '#c2000c', AU = '#ffc02e';
  tube(.17, .66, 0, A); for (const y of [-.2, .02]) tube(.176, .07, y, B); for (const y of [-.32, .32]) tube(.184, .03, y, AU); tube(.2, .03, .345, AU); tube(.2, .38, .55, A, .012); tube(.1, .1, -.38, '#5a0a0a', .13); tube(.026, .85, -.75, '#8a1a10');
  for (let i = 0; i < 4; i++) add(new T.BoxGeometry(.2, .24, .035).translate(.22, 0, 0).rotateY(i * PI / 2), B, -.28); return { geo: mergeGeometries(L), mat: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }) };
}
/** 炸開的羊毛絮：扁扁一撮，放的時候才上色（大紅，少數金色），沒有金色捲紋和火苗，和可撿的羊毛球分得出來 */
function tuft() { const L = []; for (const [x, y, z, r] of [[0, 0, 0, .2], [.18, .03, .05, .14], [-.17, .02, -.04, .15], [.04, .06, .16, .13], [-.03, .05, -.17, .12]]) L.push(new T.IcosahedronGeometry(r, 1).scale(1, .72, 1).translate(x, y, z)); const g = mergeGeometries(L); return { geo: paint(g, '#ffffff', .3), mat: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) }; }
export const prop = n => made[n] ||= { cracker, rocket, tuft }[n]();

/** 白色拖尾：每個鞭炮一條連續的帶子，面向鏡頭，尾巴漸漸變細變透明；鞭炮沒了還會留一下 */
class Trails {
  constructor(scene, cap = 72, N = 58) {
    this.cap = cap; this.N = N; this.life = .78; this.L = Array.from({ length: cap }, () => ({ id: null, p: new Float32Array(N * 4), n: 0, k: 1, live: false })); const g = this.g = new T.BufferGeometry(), idx = [];
    for (let k = 0; k < cap; k++) for (let i = 0; i < N - 1; i++) { const a = (k * N + i) * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setIndex(idx); this.pos = new T.BufferAttribute(new Float32Array(cap * N * 6), 3).setUsage(T.DynamicDrawUsage); this.uv = new T.BufferAttribute(new Float32Array(cap * N * 4), 2).setUsage(T.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('uv', this.uv);
    this.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;void main(){float e=smoothstep(1.,.35,abs(u.x));gl_FragColor=vec4(vec3(1.),e*u.y*.95);
#include <colorspace_fragment>
}` })); this.m.name = 'trail'; this.m.frustumCulled = false; this.m.renderOrder = 3; this.m.visible = false; scene.add(this.m); this.a = new T.Vector3(); this.b = new T.Vector3();
  }
  /** 每幀記一次位置；太密就只更新最前面那一點 */
  push(id, x, y, z, t, k = 1) {
    let s = this.L.find(s => s.id === id); if (!s) { s = this.L.find(s => s.id === null); if (!s) return; s.id = id; s.n = 0; } s.live = true; s.k = k; const p = s.p;
    if (s.n > 1 && t - p[(s.n - 2) * 4 + 3] < .014) s.n--; else if (s.n === this.N) { p.copyWithin(0, 4); s.n--; } p.set([x, y, z, t], s.n * 4); s.n++;
  }
  update(cam, t) {
    const P = this.pos.array, U = this.uv.array, N = this.N; let k = 0;
    for (const s of this.L) {
      if (s.id === null) continue; const p = s.p; let cut = 0; while (cut < s.n && t - p[cut * 4 + 3] > this.life) cut++; if (cut) { p.copyWithin(0, cut * 4, s.n * 4); s.n -= cut; } if (!s.live && s.n < 2) { s.id = null; continue; } s.live = false; if (s.n < 2) continue;
      for (let i = 0; i < N; i++) {
        const j = min(i, s.n - 1), o = j * 4, a = max(0, j - 1) * 4, b = min(s.n - 1, j + 1) * 4, f = max(0, 1 - (t - p[o + 3]) / this.life), w = (.05 + .17 * f) * s.k, q = (k * N + i) * 2;
        this.a.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]); this.b.set(cam.position.x - p[o], cam.position.y - p[o + 1], cam.position.z - p[o + 2]); this.a.cross(this.b).normalize().multiplyScalar(w);
        for (let e = 0; e < 2; e++) { const d = e ? -1 : 1, v = (q + e) * 3; P[v] = p[o] + this.a.x * d; P[v + 1] = p[o + 1] + this.a.y * d; P[v + 2] = p[o + 2] + this.a.z * d; U[(q + e) * 2] = d; U[(q + e) * 2 + 1] = min(1, f * 1.5); }
      } k++;
    }
    this.m.visible = k > 0; this.g.setDrawRange(0, k * (N - 1) * 6); if (k) { this.pos.clearUpdateRanges(); this.pos.addUpdateRange(0, k * N * 6); this.uv.clearUpdateRanges(); this.uv.addUpdateRange(0, k * N * 4); this.pos.needsUpdate = this.uv.needsUpdate = true; }
  }
  clear() { for (const s of this.L) { s.id = null; s.n = 0; s.live = false; } this.m.visible = false; }
}

/** 火光的材質：加法混色疊在亮的地板或紅色背景上會糊成一片，所以用一般混色，也不吃燈光和色調映射 */
const faded = o => { const m = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, ...o }); m.onBeforeCompile = s => { s.vertexShader = 'attribute float fade;varying float vFade;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade=fade;'); s.fragmentShader = 'varying float vFade;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a*=vFade;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'fade'; return m; };
/** 爆開的直線火花：往上半球放射的細長尖刺，根部亮黃、尖端橘 */
function rays(n = 26) { const L = []; for (let i = 0; i < n; i++) { const h = .06 + .9 * ((i * .618) % 1), a = i * 2.4, l = i % 3 ? .5 : .72, g = new T.ConeGeometry(.022, l, 4).translate(0, .38 + l / 2, 0); { const q = g.attributes.position, a = new Float32Array(q.count * 3); for (let j = 0; j < q.count; j++) { const k = min(1, max(0, (q.getY(j) - .38) / l)); C.set('#fff3b8').lerp(C2.set('#ff8a10'), k); a.set([C.r, C.g, C.b], j * 3); } g.setAttribute('color', new T.BufferAttribute(a, 3)); } L.push(g.applyQuaternion(Q.setFromUnitVectors(Y, V.set(cos(a) * Math.sqrt(1 - h * h), h, sin(a) * Math.sqrt(1 - h * h))))); } return mergeGeometries(L); }
/** 立體五角星，正面亮黃、側面橘 */
function star3() { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .45 : 1, a = i * PI / 5; s[i ? 'lineTo' : 'moveTo'](sin(a) * r, cos(a) * r); } const g = new T.ExtrudeGeometry(s, { depth: .3, bevelEnabled: false }).translate(0, 0, -.15), n = g.attributes.normal, a = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { C.set(abs2(n.getZ(i)) > .5 ? '#ffe23c' : '#f59a12'); a.set([C.r, C.g, C.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; }
/** 頂的掃擊：朝 +z 的半圓環，半徑 1，外緣亮、內緣淡；張角照 NIAN.butt.angle */
function sweep() { const N = 28, w = NIAN.butt.angle, P = [], K = [], I = []; for (let i = 0; i <= N; i++) { const d = (i / N - .5) * w, thin = 1 - .55 * abs2(i / N * 2 - 1) ** 3; for (const [r, c] of [[1, '#fff8dc'], [1 - .2 * thin, '#ffd257'], [1 - .5 * thin, '#ff9a2a']]) { P.push(sin(d) * r, 0, cos(d) * r); C.set(c); K.push(C.r, C.g, C.b); } if (i < N) for (const o of [0, 1]) { const q = i * 3 + o; I.push(q, q + 1, q + 3, q + 3, q + 1, q + 4); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setIndex(I); return g; }
/** 四角星，火星用 */
function starTex(s = 64) { const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'), m = s / 2; g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? m * .24 : m * .96, a = i * PI / 4; g.lineTo(m + sin(a) * r, m - cos(a) * r); } g.fill(); return new T.CanvasTexture(c); }
/** 紙屑模型換成鞭炮屑的顏色：藍→紅（只佔一小部分）、紫→橘、綠→白，其他→金 */
const shreds = g => { g = g.clone(); const c = g.attributes.color, n = g.attributes.normal, a = new Float32Array(c.count * 3); for (let i = 0; i < c.count; i++) { const r = c.getX(i), e = c.getY(i), b = c.getZ(i), k = .72 + .28 * Math.abs(n.getY(i) * .6 + n.getX(i) * .5); C.set(b > r && b > e ? r < .15 ? '#e8141a' : '#ff8a18' : e > r ? '#fff6e0' : '#ffc23a'); a.set([C.r * k, C.g * k, C.b * k], i * 3); } g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };

/** 每幀重新填的實例（飛行物、羊毛、腳下陰影） */
class Fill { constructor(scene, geo, mat, cap, order = 0) { this.m = new T.InstancedMesh(geo, mat, cap); this.m.frustumCulled = false; this.m.renderOrder = order; this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.cap = cap; this.begin(); scene.add(this.m); } begin() { this.n = 0; } put(m) { if (this.n < this.cap) this.m.setMatrixAt(this.n++, m); } end() { this.m.count = this.n; this.m.visible = this.n > 0; this.m.instanceMatrix.needsUpdate = true; } }

function radial(stops, size = 128) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); for (const [o, a] of stops) r.addColorStop(o, a); g.fillStyle = r; g.fillRect(0, 0, size, size); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }

/* ---------- 地面預警：一個方片，著色器依形狀畫線、扇形、圓 ---------- */
class Warns {
  constructor(scene) { this.scene = scene; this.L = []; this.geo = new T.PlaneGeometry(1, 1).rotateX(-PI / 2); for (let i = 0; i < 28; i++) this.make(); }
  make() {
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { shape: { value: 0 }, size: { value: new T.Vector2(1, 1) }, ang: { value: 1 }, k: { value: 0 }, time: { value: 0 }, man: { value: 0 } },
      vertexShader: 'uniform vec2 size;varying vec2 p;void main(){p=position.xz*size;gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,0.,p.y,1.);}',
      fragmentShader: `uniform float shape,ang,k,time,man;uniform vec2 size;varying vec2 p;
void main(){float d,f,s=0.;vec2 h=size*.5;
if(shape<.5){d=max(abs(p.x)-h.x,abs(p.y)-h.y);f=(p.y+h.y)/size.y;float c=abs(p.x)*.9-p.y+time*4.;s=smoothstep(.42,.5,abs(fract(c*.55)-.5)+.12);}
else if(shape<1.5){float r=length(p),a=abs(atan(p.x,p.y));d=max(r-h.x,(a-ang*.5)*r);f=r/h.x;s=smoothstep(.4,.5,abs(fract(r*1.6-time*2.)-.5)+.08);}
else{float r=length(p);d=r-h.x;f=r/h.x;s=max(smoothstep(.09,.05,abs(p.x)),smoothstep(.09,.05,abs(p.y)))*step(r,h.x*.32)+smoothstep(.07,.03,abs(r-h.x*.32));}
if(d>0.)discard;float edge=smoothstep(-.17,-.09,d),fill=step(f,k),pulse=.5+.5*sin(time*18.);
vec3 c=mix(mix(vec3(1.,.31,.0),vec3(1.,.55,.01),fill),mix(vec3(.01,.12,.62),vec3(.03,.34,1.),fill),man);c=mix(c,mix(vec3(1.,.95,.5),vec3(.75,.95,1.),man),edge*(.55+.45*pulse));c=mix(c,mix(vec3(1.,.8,.2),vec3(.3,.75,1.),man),s*.5);
float al=.7+.18*fill+.12*s;al=max(al,edge*.95);float rim=smoothstep(-.075,-.05,d)*(1.-man);c=mix(c,vec3(.16,.02,.0),rim);gl_FragColor=vec4(c,al);
#include <colorspace_fragment>
}` });
    const o = new T.Mesh(this.geo, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 2; this.scene.add(o); this.L.push(o); return o;
  }
  /** 只畫 frame().warns 給的；年獸的是亮橘黃（傍晚的地面也是金黃色，所以最外圈加一條深褐細線），一般人的是藍色 */
  set(warns, t) {
    warns.forEach((w, i) => {
      const o = this.L[i] || this.make(), u = o.material.uniforms, k = w.dur ? min(1, w.t / w.dur) : 1; o.visible = true; o.rotation.y = w.yaw || 0; u.man.value = w.side === 'human' ? 1 : 0; u.k.value = k; u.time.value = t; u.ang.value = w.angle || 1;
      if (w.shape === 'line') { u.shape.value = 0; u.size.value.set(w.width, w.len); o.position.set(w.x + sin(w.yaw) * w.len / 2, .035, w.z + cos(w.yaw) * w.len / 2); }
      else { u.shape.value = w.shape === 'fan' ? 1 : 2; u.size.value.set(w.r * 2, w.r * 2); o.position.set(w.x, .04, w.z); }
    });
    for (let i = warns.length; i < this.L.length; i++) this.L[i].visible = false;
  }
}

const PAPER = ['#e8141a', '#ffc23a', '#ffc23a', '#ff9320', '#ff9320', '#fff6e0'], HOT = ['#fff6c8', '#ffe04a', '#ffc21e', '#ff9a14'], FWC = ['#e8141a', '#1f6cf0', '#fff4d0', '#12a452', '#e8287e', '#8a34e8'], FW = ['peony', 'willow', 'palm', 'ring', 'burst', 'heart'];
export class Fx {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.shake = 0; this.show = []; this.st = new Map(); const add = new T.MeshBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), P = (n, mat, cap, o) => new Pool(scene, one(n), mat, cap, o); this.P = {}; const p = this.P;
    const puff = (n, cap) => new Pool(scene, bake(one(n).clone(), MAT.puff, true), MAT.flat, cap); p.smoke = puff('fx_smoke_puff', 130); p.foot = puff('fx_dust_foot', 70); p.trail = puff('fx_dust_trail', 16);   // 煙和揚塵：光烤進頂點色
    p.wool1 = P('fx_wool_burst_1', MAT.wool, 16); p.wool2 = P('fx_wool_burst_2', MAT.wool, 16); p.wool3 = P('fx_wool_burst_3', MAT.wool, 16);
    p.spark = P('fx_spark_spray', add, 30, { dim: true }); p.confetti = new Pool(scene, shreds(one('fx_confetti')), new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 20); p.rspark = new Pool(scene, rays(), faded({ vertexColors: true, side: T.DoubleSide }), 48, { fade: true, order: 5 }); p.lines = P('fx_speed_lines', add, 40, { dim: true }); p.tunnel = P('fx_speed_tunnel', add, 12, { dim: true });
    for (let i = 1; i < 4; i++) p['wind' + i] = P('fx_wind_dash_' + i, add, 36, { dim: true }); const fw = faded({ vertexColors: true, side: T.DoubleSide }); for (const n of FW) p[n] = new Pool(scene, paint(one('fx_fw_' + n).clone(), '#ffffff'), fw, 8, { fade: true });   // 傍晚的天空很亮，煙火用一般混色和飽和的顏色才看得清楚
    const quad = new T.PlaneGeometry(1, 1), glow = new T.MeshBasicMaterial({ map: radial([[0, '#fff'], [.25, 'rgba(255,235,200,.85)'], [.6, 'rgba(255,170,90,.25)'], [1, 'rgba(0,0,0,0)']]), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    const ring = new T.MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,0)'], [.62, 'rgba(0,0,0,0)'], [.84, '#fff'], [.94, 'rgba(255,190,120,.5)'], [1, 'rgba(0,0,0,0)']]), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    p.glow = new Pool(scene, quad, glow, 240, { mode: 'face', dim: true, order: 4 }); p.ring = new Pool(scene, quad.clone().rotateX(-PI / 2), ring, 44, { dim: true, order: 3 });
    p.rglow = new Pool(scene, quad, faded({ map: radial([[0, '#fffef4'], [.2, '#fff6b8'], [.42, 'rgba(255,214,64,.97)'], [.66, 'rgba(255,146,24,.72)'], [.85, 'rgba(250,104,10,.24)'], [1, 'rgba(240,90,0,0)']]) }), 280, { mode: 'face', fade: true, order: 4 });   // 白熱核心→亮黃→橘
    p.rstar = new Pool(scene, quad, faded({ map: starTex() }), 320, { mode: 'face', fade: true, order: 5 });
    p.rring = new Pool(scene, quad.clone().rotateX(-PI / 2), faded({ map: radial([[0, 'rgba(255,255,255,0)'], [.6, 'rgba(255,255,255,.12)'], [.82, 'rgba(255,255,255,1)'], [.93, 'rgba(255,255,255,.9)'], [1, 'rgba(255,255,255,0)']]) }), 30, { fade: true, order: 3 });
    p.sweep = new Pool(scene, sweep(), faded({ vertexColors: true, side: T.DoubleSide }), 24, { fade: true, order: 4 });   // 頂的半圓掃擊
    const paper = new T.PlaneGeometry(.11, .15); p.paper = new Pool(scene, paper, new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false }), 620);
    const cr = prop('cracker'), ro = prop('rocket'), tu = prop('tuft'); p.tuft = new Pool(scene, tu.geo, tu.mat, 420); this.trail = new Trails(scene);
    this.cr = new Fill(scene, cr.geo, cr.mat, 260); this.ro = new Fill(scene, ro.geo, ro.mat, 120); this.wo = new Fill(scene, one('wool_ball'), MAT.wool, 44); this.wo.m.castShadow = false;
    this.sh = new Fill(scene, quad.clone().rotateX(-PI / 2), new T.MeshBasicMaterial({ map: radial([[0, 'rgba(20,4,8,.62)'], [.5, 'rgba(20,4,8,.4)'], [1, 'rgba(20,4,8,0)']]), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 130, 1);
    this.dz = new Fill(scene, star3(), new T.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }), 60, 4); this.dz.m.name = 'dizzy';   // 暈眩時繞頭的星星
    // 身上有紅包效果的人：腳下一圈金色光環
    this.halo = new Fill(scene, quad.clone().rotateX(-PI / 2), new T.MeshBasicMaterial({ map: radial([[0, 'rgba(255,240,170,.12)'], [.62, 'rgba(255,224,110,.2)'], [.8, 'rgba(255,246,190,1)'], [.9, 'rgba(255,196,40,.85)'], [1, 'rgba(255,190,40,0)']]), transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 30, 2);
    // 瞄準：只有自己看得到，淺藍色，和橘黃色的年獸預警分開。沖天炮是線，鞭炮是落點圈加拋物線上的點
    this.aimM = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: { size: { value: new T.Vector2(1, 1) }, time: { value: 0 }, off: { value: 0 }, round: { value: 0 } }, vertexShader: 'uniform vec2 size;varying vec2 p;void main(){p=position.xz*size;gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,0.,p.y,1.);}',
      fragmentShader: `uniform vec2 size;uniform float time,off,round;varying vec2 p;void main(){vec2 h=size*.5;float r=length(p);if(round>.5){float d=r-h.x;if(d>0.)discard;float e=smoothstep(-.17,-.09,d),s=max(smoothstep(.2,.13,r),smoothstep(.07,.03,abs(r-h.x*(1.-fract(time*1.2)))));vec3 c=mix(vec3(.12,.62,.95),vec3(.8,.97,1.),max(e,s));c=mix(c,vec3(.45),off);gl_FragColor=vec4(c,max(.42,max(e*.95,s*.8))*(1.-.55*off));
#include <colorspace_fragment>
return;}float d=abs(p.x)-h.x,e=smoothstep(-.14,-.07,d),s=smoothstep(.40,.46,abs(fract((abs(p.x)-p.y+time*3.)*.6)-.5)),f=smoothstep(h.y,h.y-1.2,p.y);vec3 c=mix(vec3(.12,.62,.95),vec3(.8,.97,1.),max(e,s*.8));c=mix(c,vec3(.45),off);gl_FragColor=vec4(c,max(.5,max(e*.95,s*.8))*mix(.35,1.,f)*(1.-.55*off));
#include <colorspace_fragment>
}` })); this.aims = [this.aimM]; for (let i = 0; i < 2; i++) { const m = new T.Mesh(this.aimM.geometry, this.aimM.material.clone()); m.name = 'aim' + (i + 1); m.visible = false; m.frustumCulled = false; m.renderOrder = 3; this.aims.push(m); scene.add(m); } this.aimM.name = 'aim'; this.aimM.visible = false; this.aimM.frustumCulled = false; this.aimM.renderOrder = 3; scene.add(this.aimM);
    this.dots = new Fill(scene, new T.IcosahedronGeometry(.09, 1), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false }), 48, 6); this.dots.m.name = 'aimdots'; this.dots.end();
    this.warn = new Warns(scene); this.low = false; this.last = new Map();
  }
  n(k) { return this.low ? Math.ceil(k * .5) : k; }
  scraps(x, y, z, n, v = 5, up = 5) { for (let i = this.n(n); i--;) { const a = R(0, 2 * PI), s = R(.3, 1) * v; this.P.paper.add(x, y, z, { vx: sin(a) * s, vz: cos(a) * s, vy: R(.4, 1) * up, g: 6.5, drag: 1.7, s0: R(.8, 1.5), life: R(1.4, 2.6), hold: .75, color: pick(PAPER), rx: R(0, 6), ry: R(0, 6), wx: R(-12, 12), wy: R(-9, 9), wz: R(-12, 12), floor: .03, pop: .05 }); } }
  /** 鞭炮、沖天炮爆炸：白熱閃光→幾團往外翻的黃橘火球→火星和紙屑，外緣的煙晚一點冒出來 */
  boom(x, y, z, r = 1.8) {
    const p = this.P; const big = max(1, r / 1.8); y = max(.35, y); p.glow.add(x, y + 1.5, z, { s0: 1.5, s1: r * 2.7, life: .22, color: '#ffe0a0', k: 1.6, pop: .4, hold: .15 }); p.rglow.add(x, y + 1.05, z, { s0: 1.2, s1: r * 1.8, life: .4, pop: .25, hold: .5 }); p.rring.add(x, .07, z, { s0: .5, s1: r * 2.7, life: .42, color: '#ffc640', pop: .85, hold: .3 });
    for (let i = this.n(9), n = i, a0 = R(0, 6); i--;) { const a = a0 + i / n * 2 * PI, v = R(2.4, 4.6) * r / 1.8; p.rglow.add(x + sin(a) * .25, y + R(.2, .7), z + cos(a) * .25, { vx: sin(a) * v, vz: cos(a) * v, vy: R(.8, 3.6), drag: 3, s0: .5, s1: r * R(.6, .95), life: R(.4, .62), color: pick(['#ffffff', '#ffe9c0', '#ffd49a']), pop: .4, hold: .4 }); }
    for (let i = 0; i < 4; i++) p.rspark.add(x, y + .2, z, { s0: .6, s1: r * R(.95, 1.35), life: R(.3, .46), color: '#ffffff', ry: R(0, 6), rx: R(-.5, .5), pop: .5, hold: .5 }); p.confetti.add(x, y + .4, z, { s0: .4, s1: r * .85, vy: 1.6, g: 3, life: .8, ry: R(0, 6), wy: 2, hold: .45 });
    for (let i = this.n(18); i--;) { const a = R(0, 2 * PI), v = R(3, 8); p.rstar.add(x, y + .4, z, { rz: R(0, 6), wz: R(-9, 9), vx: sin(a) * v * big, vz: cos(a) * v * big, vy: R(1, 6) * big, g: 9, drag: 1, s0: .6 * big, s1: .3 * big, life: R(.45, .8), color: pick(HOT), hold: .6 }); }
    for (let i = this.n(8), n = i; i--;) { const a = i / n * 2 * PI + R(-.3, .3), v = R(1.4, 3) * big; p.smoke.add(x + sin(a) * .8 * big, y + R(.1, .6), z + cos(a) * .8 * big, { delay: R(.12, .24), vx: sin(a) * v, vz: cos(a) * v, vy: R(.6, 2), drag: 2, s0: .35 * big, s1: R(.75, 1.2) * big, life: R(.6, .95), ry: R(0, 6), wy: R(-1, 1), hold: .3, color: pick(['#ffe9d2', '#e8dccf', '#cfc4ba']) }); } this.scraps(x, y + .3, z, 38);
  }
  wool(x, y, z) { const p = this.P, ry = R(0, 6); p.wool1.add(x, y, z, { s0: 1, s1: 1.5, life: .13, hold: 1, ry }); p.wool2.add(x, y, z, { delay: .11, s0: 1.1, s1: 1.7, life: .26, hold: 1, ry }); p.wool3.add(x, y, z, { delay: .35, s0: 1.5, s1: 1.9, vy: .4, g: 3.4, life: .85, hold: .35, ry }); }
  hitStar(x, y, z) { const p = this.P; p.glow.add(x, y, z, { s0: .5, s1: 2.6, life: .22, color: '#ffe0a0', k: 1.7, hold: .2 }); p.spark.add(x, y, z, { s0: .4, s1: 1.5, life: .3, color: '#ffe7a8', k: 1.6, ry: R(0, 6), hold: .4 }); for (let i = 0; i < 4; i++) p.foot.add(x + R(-.4, .4), .05, z + R(-.4, .4), { s0: 1, s1: 2.6, life: .5, ry: R(0, 6), color: '#ffdcc0' }); }
  /** 跟著角色跑的風：get() 回傳角色目前位置 */
  wind(get, big, size = 1) { const p = this.P, f = q => { const a = get(); if (a) { q.x = a.x; q.z = a.z; q.ry = a.yaw; } }, a = get(); if (!a) return; const k = (big ? 1.2 : .62) * size; [1, 2, 3].forEach((i, n) => p['wind' + i].add(a.x, .1, a.z, { delay: n * (big ? .16 : .08), life: big ? .24 : .15, s0: k, ry: a.yaw, follow: f, color: '#ff7436', k: big ? .8 : .5, hold: .5 })); p.lines.add(a.x, .1, a.z, { life: big ? .6 : .32, s0: k * 1.2, s1: k * 1.7, ry: a.yaw, follow: f, color: '#ff9650', k: .9 }); if (big) p.tunnel.add(a.x, 1, a.z, { life: .5, s0: 1.2 * size, s1: 1.7 * size, ry: a.yaw, follow: q => { f(q); q.rz += .1; }, color: '#ff9c4a', k: .8 }); }
  reflect(x, y, z) { const p = this.P; p.ring.add(x, y, z, { s0: .6, s1: 3.6, life: .35, color: '#ffe08a', k: 1.6, rx: R(-.6, .6), rz: R(-.6, .6) }); p.glow.add(x, y, z, { s0: 1, s1: 3, life: .25, color: '#fff0b0', k: 1.7 }); p.spark.add(x, y, z, { s0: .5, s1: 1.8, life: .35, color: '#fff0b8', k: 1.6, ry: R(0, 6) }); }
  rocketLaunch(x, z, yaw) { const p = this.P, s = sin(yaw), c = cos(yaw); for (let i = this.n(10); i--;) { const e = i % 2 ? 1 : -1, v = R(2, 5), b = R(0, 2.5); p.smoke.add(x + c * e * .4, .5, z - s * e * .4, { vx: c * e * v - s * b, vz: -s * e * v - c * b, vy: R(-.2, .9), drag: 2.4, s0: .35, s1: R(.7, 1.1), life: R(.35, .6), ry: R(0, 6), color: '#fff0dc' }); } p.rglow.add(x + s * .5, 1, z + c * .5, { s0: 1, s1: 3, life: .24, hold: .3 }); p.rspark.add(x - s * .2, 1, z - c * .2, { s0: .5, s1: 1.3, life: .26, color: '#ffffff', ry: yaw, rx: -PI / 2, hold: .4 }); p.rring.add(x, .07, z, { s0: .5, s1: 3.6, life: .34, color: '#ffc640', hold: .3 }); }
  /** 年獸被炸退時腳下的塵土，沿著被推的路線冒出來；(x,z)＝方向 */
  skid(a, x, z, k = 1) { for (let i = this.n(8), n = i; i--;) { const d = 1.5 * i / n; this.P.foot.add(a.x + x * d + R(-.5, .5) * k, .05, a.z + z * d + R(-.5, .5) * k, { delay: i / n * .18, vx: -x * R(.5, 2), vz: -z * R(.5, 2), vy: .3, drag: 3, s0: .7 * k, s1: 2 * k, life: .4, ry: R(0, 6), color: '#ffe6cc' }); } }
  /** 碰到紅包：金光一閃、星星往上噴、紅金紙屑 */
  gift(x, z) { const p = this.P; p.rglow.add(x, 1.5, z, { s0: 1, s1: 3, life: .3, hold: .3 }); p.rring.add(x, .08, z, { s0: .6, s1: 5.5, life: .5, color: '#ffe27a', pop: .8, hold: .35 }); p.rring.add(x, 1.35, z, { s0: .6, s1: 2.5, life: .36, color: '#fff6cc', rx: PI / 2 - .3, pop: .8, hold: .3 }); for (let i = this.n(26), n = i; i--;) { const a = i / n * 2 * PI, v = R(1.5, 5); p.rstar.add(x, R(.5, 1.5), z, { rz: R(0, 6), wz: R(-7, 7), vx: sin(a) * v, vz: cos(a) * v, vy: R(2, 7), g: 7, drag: 1, s0: R(.5, .9), s1: .3, life: R(.6, 1.1), color: pick(['#fff8d0', '#ffd84a', '#ffb81e']), hold: .6 }); } this.scraps(x, 1.1, z, 22, 4, 5); }
  /** 衝撞中被炸到但沒受傷：一圈立起來的金盾閃一下，火星往外彈開 */
  guard(x, z, k = 1) { const p = this.P; for (const [y, rx] of [[1.2, PI / 2], [1.2, 0], [.08, 0]]) p.rring.add(x, y * (y > 1 ? k : 1), z, { s0: 2 * k, s1: 4.4 * k, life: .42, color: '#ffe89a', rx, pop: .7, hold: .5 }); for (let i = this.n(12), n = i; i--;) { const a = i / n * 2 * PI; p.rstar.add(x + sin(a) * 1.5 * k, R(.6, 1.9) * k, z + cos(a) * 1.5 * k, { vx: sin(a) * 6, vz: cos(a) * 6, vy: R(0, 3), g: 9, drag: 1, s0: .6, s1: .2, life: .5, color: pick(['#ffffff', '#fff3b0', '#ffd84a']), rz: R(0, 6), hold: .5 }); } }
  /** 變大時的第一下：有打中，但還沒扣血。少少的毛屑和一小圈淡金光，和扣血時的羊毛噴飛分得出來 */
  dent(x, z, k = 1) { const p = this.P; p.rring.add(x, 1.2 * k, z, { s0: .8 * k, s1: 2 * k, life: .35, color: '#ffe2b0', rx: PI / 2 - .3, pop: .7, hold: .25 }); for (let i = this.n(8); i--;) { const a = R(0, 2 * PI); p.tuft.add(x + sin(a) * k, 1.4 * k, z + cos(a) * k, { vx: sin(a) * 4, vz: cos(a) * 4, vy: R(2, 4), g: 6, drag: 1.5, s0: .7, s1: 1, color: '#e5141c', life: .9, hold: .6, floor: .08, rx: R(0, 6), ry: R(0, 6), wx: R(-6, 6), wz: R(-6, 6) }); } this.scraps(x, 1.4 * k, z, 8, 4, 4); }
  /** 變澎的一圈羊毛：360 度往外噴，飛遠再慢慢飄下來。只是特效，撿不到 */
  woolRing(x, z, k = 1) {
    const p = this.P, n = this.n(52), a0 = R(0, 6); for (let i = 0; i < n; i++) { const a = a0 + (i + R(-.4, .4)) / n * 2 * PI, far = i % 3, v = far ? R(12, 17) : R(6, 10), s = R(.9, 1.7); p.tuft.add(x + sin(a) * 1.3 * k, R(.7, 2.4) * k, z + cos(a) * 1.3 * k, { vx: sin(a) * v * k, vz: cos(a) * v * k, vy: far ? R(1, 3.2) : R(3.5, 6), g: far ? 2.1 : 3.4, drag: 2.3, s0: s * .5, s1: s, color: pick(['#e5141c', '#e5141c', '#c40c18', '#ff3a2a', '#ffc23a']), life: R(1.2, 2.1), hold: .6, pop: .12, floor: .08, rx: R(0, 6), ry: R(0, 6), wx: R(-7, 7), wy: R(-5, 5), wz: R(-7, 7) }); }
    p.ring.add(x, .09, z, { s0: 2 * k, s1: 15 * k, life: .5, color: '#ffffff', k: 1.5, pop: .95, hold: .25 }); p.ring.add(x, 1.6, z, { s0: 2, s1: 9, life: .32, color: '#fff3d8', k: 1.3, pop: .95, hold: .2 }); p.glow.add(x, 1.7, z, { s0: 3, s1: 8.5, life: .2, color: '#fff3dc', k: .8, hold: .2 });
    for (let i = this.n(14), m = i; i--;) { const a = i / m * 2 * PI; p.smoke.add(x + sin(a) * 1.4, .3, z + cos(a) * 1.4, { vx: sin(a) * 8, vz: cos(a) * 8, vy: .5, drag: 3, s0: .7, s1: 1.7, life: R(.5, .8), ry: R(0, 6), color: '#ffffff', hold: .3 }); }
  }
  /** 動作一開始的小特效，看狀態變化放，每個人的畫面都會有 */
  begin(a, was) {
    const p = this.P, s = sin(a.yaw), c = cos(a.yaw);
    if (a.act === 'butt') {   // 正前方 180 度：按下就打到，所以整個半圓立刻閃一下，再從左掃到右；塵土沿著半圓往外噴
      const k = scaleOf(a), r = NIAN.butt.r * k; p.sweep.add(a.x, .1, a.z, { ry: a.yaw, s0: r, s1: r, life: .13, hold: .5, color: '#ffffff' }); p.sweep.add(a.x, .09, a.z, { ry: a.yaw, s0: r * .7, s1: r, life: .34, pop: .4, hold: .4, color: '#ffffff' }); p.sweep.add(a.x, .95 * k, a.z, { ry: a.yaw, s0: r * .4, s1: r * .96, life: .24, pop: .6, hold: .35, color: '#fff2cc' });
      for (let i = this.n(13), n = i - 1; i--;) { const e = i / n, d = a.yaw + (.5 - e) * NIAN.butt.angle, u = sin(d), w = cos(d); p.foot.add(a.x + u * r * .6, .05, a.z + w * r * .6, { delay: e * .1, vx: u * 4 * k, vz: w * 4 * k, drag: 3, s0: .8 * k, s1: 2.6 * k, life: .45, ry: d, color: '#ffe6cc' }); p.rstar.add(a.x + u * r * .8, .7 * k, a.z + w * r * .8, { delay: e * .1, vx: u * 5 * k, vz: w * 5 * k, vy: R(1, 3), g: 8, s0: .5 * max(.7, k), s1: .2, life: .4, color: pick(HOT), rz: R(0, 6), hold: .4 }); }
    }
    else if (a.act === 'charge') { const k = scaleOf(a), id = a.id, life = NIAN.charge.time / rateOf(a), f = q => { const o = this.pos?.get(id); if (o?.act !== 'charge') { q.life = min(q.life, q.t + .08); return; } q.x = o.x; q.z = o.z; }; for (const [y, rx] of [[1.2 * k, PI / 2], [.09, 0]]) p.rring.add(a.x, y, a.z, { s0: 3.3 * k, s1: 3.5 * k, life, color: '#ffe07a', rx, ry: rx ? a.yaw : 0, pop: .15, hold: .85, follow: f });   // 衝出去的時候炸不到：身上套一圈金光
      p.ring.add(a.x, .08, a.z, { s0: .8, s1: 5, life: .35, color: '#ffd68a', k: 1.4, pop: .9, hold: .3 }); for (let i = this.n(9); i--;) p.smoke.add(a.x - s * .8 + R(-.5, .5), .25, a.z - c * .8 + R(-.5, .5), { vx: -s * R(2, 7) + R(-2, 2), vz: -c * R(2, 7) + R(-2, 2), vy: R(.3, 1.8), drag: 2.6, s0: .5, s1: R(1, 1.7), life: R(.45, .8), ry: R(0, 6), color: '#fff0dc', hold: .3 }); }
    else if (a.act === 'down' && was === 'fly') { for (let i = 0; i < 8; i++) { const d = i * PI / 4; p.foot.add(a.x + sin(d) * .5, .06, a.z + cos(d) * .5, { vx: sin(d) * 3, vz: cos(d) * 3, drag: 3, s0: 1.4, s1: 3.2, life: .6, ry: d, color: '#ffeedd' }); } p.ring.add(a.x, .07, a.z, { s0: .5, s1: 3, life: .35, color: '#ffd9a0' }); }
  }
  /** 天上放一朵煙火；y0 是升空起點 */
  firework(x, z, h = R(9, 14), delay = 0, onBang) {
    this.show.push({ t: -delay, x, z, h, y: .5, v: h / .75, n: pick(FW), bang: onBang, tr: 0 });
  }
  finale(n = 16, onBang) { for (let i = 0; i < n; i++) { const a = R(0, 2 * PI), d = R(9, 20); this.firework(sin(a) * d, cos(a) * d, R(8, 14), i * .42 + R(0, .3), onBang); } }
  update(dt, cam, frame) {
    this.t += dt; this.shake = max(0, this.shake - dt * 2.6); const p = this.P;
    for (let i = this.show.length - 1; i >= 0; i--) { const s = this.show[i]; if ((s.t += dt) < 0) continue; s.y += s.v * dt; if ((s.tr -= dt) <= 0) { s.tr = .03; p.glow.add(s.x, s.y, s.z, { s0: .7, s1: .2, life: .4, color: '#ffc27a', hold: 0 }); } if (s.y >= s.h) { this.show.splice(i, 1); const w = p[s.n], o = { ry: R(0, 6), color: FWC[this.fwc = (this.fwc + 1 || 0) % FWC.length], hold: .35, vy: -.3, life: 1.7, pop: .35 }; w.add(s.x, s.h, s.z, { ...o, s0: .5, s1: R(3.2, 4.6), rx: R(-.3, .3) }); w.add(s.x, s.h, s.z, { ...o, s0: .3, s1: 2.2, delay: .06, life: 1.3, ry: R(0, 6), color: '#fff8e0' }); p.glow.add(s.x, s.h, s.z, { s0: 3, s1: 14, life: .5, color: '#ff9a50', k: .35, hold: .1 }); for (let j = this.n(14); j--;) { const a = R(0, 2 * PI), e = R(-.6, 1), v = R(3, 7); p.rstar.add(s.x, s.h, s.z, { vx: sin(a) * v, vz: cos(a) * v, vy: e * v, g: 3, drag: .9, s0: .6, s1: .3, life: R(1, 1.9), color: pick(['#ffffff', '#ff5a1a', '#e01a14', '#fff6d0']) }); } s.bang?.(s); } }
    const f = frame, hot = rage.left(f); this.pos = new Map(f ? f.actors.map(a => [a.id, a]) : []); this.cr.begin(); this.ro.begin(); this.wo.begin(); this.halo.begin(); this.dz.begin();
    if (f) {
      for (const s of f.shots) {
        V.set(s.x, s.y, s.z);
        if (s.kind === 'cracker') { Q.setFromEuler(E.set(this.t * 18 + s.id, Math.atan2(s.dx, s.dz) + .5, 0, 'YXZ')); this.cr.put(M.compose(V, Q, S.setScalar(3.4 * bigOf(s)))); this.trail.push(s.id, s.x, s.y, s.z, this.t, bigOf(s)); }   // 往前翻跟斗，一圈約 0.35 秒，落地前轉三圈多；轉軸斜一點，背後看也看得出在轉
        else { Q.setFromUnitVectors(Y, V.set(s.dx, s.dy, s.dz).normalize()); Q.multiply(Q2.setFromAxisAngle(Y, this.t * 16)); V.set(s.x - s.dx * .5, s.y - s.dy * .5, s.z - s.dz * .5); this.ro.put(M.compose(V, Q, S.setScalar(1.7 * bigOf(s)))); }
        // 尾跡：依時間間隔放，不受幀率影響
        const k = s.kind + s.id; let t = (this.last.get(k) ?? .03) - dt, guard = 0; while (t <= 0 && guard++ < 3) { t += .03; const b = guard * .3; if (s.kind === 'cracker') { p.rstar.add(s.x + R(-.12, .12), s.y + R(-.12, .12), s.z + R(-.12, .12), { vx: R(-.8, .8), vy: R(-.8, .8), vz: R(-.8, .8), s0: .36, s1: .16, life: .32, color: pick(HOT), hold: .3, rz: R(0, 6) }); continue; }
          const g = bigOf(s), e = 1.15 * g + b; p.rglow.add(s.x - s.dx * (e + .33), s.y, s.z - s.dz * (e + .33), { vx: -s.dx * 2, vz: -s.dz * 2, s0: 1.1 * g, s1: .4 * g, life: .24, hold: .3 }); p.rglow.add(s.x - s.dx * e + R(-.1, .1), s.y - s.dy * e + R(-.1, .1), s.z - s.dz * e + R(-.1, .1), { vx: -s.dx * 3 + R(-.9, .9), vy: R(-.9, .9), vz: -s.dz * 3 + R(-.9, .9), s0: 1.4 * g, s1: .5 * g, life: .3, color: pick(['#ffffff', '#ffdfa8', '#ffc98a']), hold: .35 }); if (random() < .5) p.rstar.add(s.x - s.dx * e, s.y, s.z - s.dz * e, { vx: R(-2.5, 2.5), vy: R(-1, 2.5), vz: R(-2.5, 2.5), g: 4, s0: .5, s1: .25, life: .4, color: pick(HOT), hold: .4, rz: R(0, 6) }); if (random() < .5) p.smoke.add(s.x - s.dx * (e + 1.6), s.y + .25, s.z - s.dz * (e + 1.6), { vx: R(-.6, .6), vz: R(-.6, .6), vy: R(.1, .7), s0: .3, s1: R(.65, 1.05), life: R(.4, .7), color: '#ffffff', ry: R(0, 6), hold: .2 }); } this.last.set(k, t);
      }
      // 被撞飛很遠的人：火花與煙的拖尾、撞牆、落地
      for (const a of f.actors) {
        const k = 'fly' + a.id, st = this.last.get(k), sp = Math.hypot(a.vx || 0, a.vz || 0);
        if (a.act === 'fly' && sp > 12) {
          const o = st || { t: 0, n: 0, wall: 0 }; if (!st) this.last.set(k, o); o.t -= dt; const ux = a.vx / sp, uz = a.vz / sp, wall = max(abs2(a.x), abs2(a.z)) > ARENA.half - .05;
          for (let g = 0; o.t <= 0 && g < 3; g++) { o.t += .022; const b = g * .33 + .3, x = a.x - ux * b, y = a.y + .8, z = a.z - uz * b; if (wall) continue; p.glow.add(x + R(-.12, .12), y + R(-.12, .12), z + R(-.12, .12), { s0: 1.5, s1: .5, life: .95, color: pick(['#ff8a3c', '#ffb052', '#ff6a30']), k: 2, hold: .5 }); if (o.n % 9 === 0) p.lines.add(a.x, a.y, a.z, { life: .28, s0: 1, s1: 1.5, ry: Math.atan2(ux, uz), follow: q => { q.x = a.x; q.y = a.y; q.z = a.z; }, color: '#ff9650', k: 1 }); if (++o.n % 5 === 0) p.smoke.add(x, y, z, { vy: .3, s0: .55, s1: .95, life: .7, ry: R(0, 6), color: '#ffd9bd', hold: .3 }); }
          if (wall && !o.wall) { o.wall = 1; for (let i = 0; i < 5; i++) p.smoke.add(a.x + R(-.5, .5), a.y + R(.3, 1.3), a.z + R(-.5, .5), { vx: -ux * R(1, 3), vz: -uz * R(1, 3), vy: R(-.3, .8), drag: 2, s0: .4, s1: 1, life: .6, ry: R(0, 6), color: '#ffd9bd' }); }
        } else if (st) { this.last.delete(k); }
      }
      for (const a of f.actors) {
        const o = this.st.get(a.id) || { act: a.act, ring: a.act === 'puff', air: 0 }; if (o.act !== a.act || (a.act === 'butt' && a.actT < o.t - .1)) { this.begin(a, o.act); /* 連續頂時動作名稱沒變，看時間有沒有重來 */ o.act = a.act; o.ring = false; o.air = 0; } o.t = a.actT; this.st.set(a.id, o); if (a.act !== 'puff') continue;
        if (!o.ring && a.actT >= PUFF.pop) { o.ring = true; this.woolRing(a.x, a.z, scaleOf(a)); }
        if (a.actT > PUFF.leak && (o.air -= dt) <= 0) { o.air = .045; const d = a.yaw + PI + sin(this.t * 31) * .9; const g = scaleOf(a); p.smoke.add(a.x + sin(d) * 1.1 * g, 1.2 * g, a.z + cos(d) * 1.1 * g, { vx: sin(d) * 6, vz: cos(d) * 6, vy: R(-.5, 1.5), drag: 2, s0: .3, s1: 1, life: .4, ry: R(0, 6), color: '#ffffff', hold: .2 }); }
      }
      this.buffs(f.actors, dt, hot);
      if (this.last.size > 260) this.last.clear();
      for (const w of f.wools) { V.set(w.x, .06 + abs2(sin(this.t * 2.6 + w.id)) * .1, w.z); Q.setFromAxisAngle(Y, this.t * .8 + w.id); this.wo.put(M.compose(V, Q, S.setScalar(1.35))); }
    }
    this.cr.end(); this.ro.end(); this.wo.end(); this.halo.end(); this.dz.end(); this.trail.update(cam, this.t); this.warn.set(f ? f.warns : [], this.t); for (const k in p) p[k].update(dt, cam);
  }
  /** 別人也看得出誰有效果：腳下金環；三倍＝三顆鞭炮繞著轉、大顆砲＝頭上一顆大鞭炮（自己的不畫，會擋住視線）；年獸冷卻變快＝身邊一圈金星；變大縮小看體型就知道 */
  buffs(list, dt, hot = 0) {
    this.bt = (this.bt || 0) - dt; const tick = this.bt <= 0; if (tick) this.bt = .07;
    if (hot > 0 && tick) for (let i = this.n(4); i--;) this.P.rstar.add(R(-ARENA.half, ARENA.half), R(0, .5), R(-ARENA.half, ARENA.half), { vy: R(1.6, 3.2), vx: R(-.4, .4), s0: .5, s1: .2, life: R(1, 1.6), color: pick(['#ffd84a', '#ff9a2a', '#ff6a30']), rz: R(0, 6), wz: R(-3, 3), pop: .2, hold: .5 });   // 狂暴模式：整個院子慢慢往上飄的火星
    for (const a of list) {
      if (a.act === 'stun') { const k = this.size?.(a.id) ?? scaleOf(a), q = min(1, max(0, a.actT - .05) / .1) * min(1, max(0, (stunLen - a.actT) / .12)); if (q > 0) for (let i = 0; i < 5; i++) { const d = this.t * 8 + i * 2 * PI / 5; Q.setFromEuler(E.set(0, this.t * 6 + i, .2, 'YXZ')); this.dz.put(M.compose(V.set(a.x + sin(a.yaw) * .75 * k + sin(d) * .85 * k, a.y + (2.3 + .1 * sin(d * 2)) * k, a.z + cos(a.yaw) * .75 * k + cos(d) * .85 * k), Q, S.setScalar(.27 * q * max(.75, k)))); } }
      if (hot > 0 && !a.buff && a.act !== 'dead') { const r = (a.role === 'nian' ? 3.4 : 1.8) * scaleOf(a); Q.identity(); this.halo.put(M.compose(V.set(a.x, .05, a.z), Q, S.set(r, 1, r))); }   // 狂暴模式：人人腳下一圈金光
      if (!a.buff || a.act === 'dead') continue; const k = scaleOf(a), nian = a.role === 'nian', end = a.buffT < 2 && a.buffT > 0 && sin(this.t * 16) < -.2, r = (nian ? 3.6 : 1.9) * k * (1 + .05 * sin(this.t * 6)); if (end) continue;   // 快結束時一閃一閃
      Q.identity(); this.halo.put(M.compose(V.set(a.x, .05, a.z), Q, S.set(r, 1, r)));
      if (a.buff === 'triple') for (let i = 0; i < 3; i++) { const d = this.t * 3.2 + i * 2 * PI / 3; Q.setFromEuler(E.set(.35, d, .25, 'YXZ')); this.cr.put(M.compose(V.set(a.x + sin(d) * .85, a.y + 1.15 + .1 * sin(this.t * 4 + i * 2), a.z + cos(d) * .85), Q, S.setScalar(2.2))); }
      else if (a.buff === 'huge' && a.id !== this.me) { Q.setFromEuler(E.set(0, this.t * 2.4, .3 + .15 * sin(this.t * 5), 'YXZ')); this.cr.put(M.compose(V.set(a.x, a.y + 2.35 + .08 * sin(this.t * 4), a.z), Q, S.setScalar(4.2))); }
      else if (tick && nian && a.buff !== 'big') { const d = this.t * 7, q = 1.5 * k; for (const o of [0, PI]) this.P.rstar.add(a.x + sin(d + o) * q, R(.5, 1.9) * k, a.z + cos(d + o) * q, { vy: .8, s0: .55 * max(.7, k), s1: .2, life: .5, color: a.buff === 'cool' ? '#c8f2ff' : '#ffe070', rz: R(0, 6), hold: .4 }); }
    }
  }
  /** 瞄準；可以一次給好幾個（三連發）。a＝沖天炮 {x,z,yaw,len,width,off}、鞭炮 {x,z,to:{x,z},off}，或 null */
  aim(list) {
    const H = HUMAN.throw; list = list ? [].concat(list) : []; this.dots.begin();
    this.aims.forEach((o, n) => {
      const a = list[n], u = o.material.uniforms; o.visible = !!a; if (!a) return; u.time.value = this.t; u.off.value = a.off ? 1 : 0; u.round.value = a.to ? 1 : 0;
      if (!a.to) { u.size.value.set(a.width, a.len); o.rotation.y = a.yaw; o.position.set(a.x + sin(a.yaw) * a.len / 2, .05, a.z + cos(a.yaw) * a.len / 2); return; }
      u.size.value.set((a.r || H.r) * 2, (a.r || H.r) * 2); o.rotation.y = 0; o.position.set(a.to.x, .05, a.to.z); this.dots.m.material.color.set(a.off ? '#8a8a8a' : '#c8f4ff'); const s = { kind: 'cracker', x: a.x, z: a.z, y0: H.hand, tx: a.to.x, tz: a.to.z, high: H.high, dur: 1 }; Q.identity(); for (let i = 0; i < 14; i++) { const p = pose({ ...s, t: (i + this.t * 2.5 % 1) / 14 }); this.dots.put(M.compose(V.set(p.x, p.y, p.z), Q, S.setScalar(1))); }
    }); this.dots.end();
  }
  /** 腳下的圓形陰影 */
  shadows(list, wools) { this.sh.begin(); Q.identity(); for (const a of list) { const s = (a.r || 1) * max(.35, 1 - (a.y || 0) * .2); this.sh.put(M.compose(V.set(a.x, .022, a.z), Q, S.set(s, 1, s))); } if (wools) for (const w of wools) this.sh.put(M.compose(V.set(w.x, .022, w.z), Q, S.set(.75, 1, .75))); this.sh.end(); }
  clear() { for (const k in this.P) this.P[k].clear(); this.show.length = 0; this.last.clear(); this.st.clear(); this.trail.clear(); this.shake = 0; this.warn.set([], 0); this.aim(null); }
}
const abs2 = Math.abs, stunLen = NIAN.push.time + NIAN.stun.time;
/** 變澎的時間點（actT 秒）：縮到 pop 時砰地脹開，leak 開始漏氣，到 NIAN.puff.time 縮回原狀 */
export const PUFF = { pop: .1, leak: NIAN.puff.time - .3 };
