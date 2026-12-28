// 特效：全部是實例化的物件池，沒在用的不畫。模型特效用淡出變黑（加法混色）或縮小消失，不需要排序。
import * as T from 'three';
import { one, MAT } from './view_assets.js';
import { ARENA } from './config.js';

const { sin, cos, PI, random, min, max } = Math, R = (a, b) => a + random() * (b - a), pick = a => a[random() * a.length | 0];
const M = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), V = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), E = new T.Euler(), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);

class Pool {
  /** mode：'face' 永遠面向鏡頭、'flat' 貼地、'free' 自由旋轉；dim＝加法混色用變黑淡出 */
  constructor(scene, geo, mat, cap, { mode = 'free', dim = false, order = 0 } = {}) {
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
      const e = 1 - (1 - min(1, k / p.pop)) ** 3, f = k < p.hold ? 1 : 1 - (k - p.hold) / (1 - p.hold); let s = p.s0 + (p.s1 - p.s0) * e; if (!this.dim) s *= f;
      if (p.follow) p.follow(p); V.set(p.x, p.y, p.z);
      if (this.mode === 'face') { Q.copy(cam.quaternion); if (p.rz) Q.multiply(Q2.setFromAxisAngle(Z, p.rz)); } else Q.setFromEuler(E.set(p.rx, p.ry, p.rz, 'YXZ'));
      M.compose(V, Q, S.copy(p.sc).multiplyScalar(max(.0001, s))); this.m.setMatrixAt(n, M); this.m.setColorAt(n, this.dim ? C.copy(p.c).multiplyScalar(f) : p.c); n++;
    }
    this.m.count = n; this.m.visible = n > 0; if (n) { this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor.needsUpdate = true; this.m.instanceMatrix.clearUpdateRanges(); this.m.instanceMatrix.addUpdateRange(0, n * 16); }
  }
  clear() { for (const p of this.L) { p.follow = null; this.free.push(p); } this.L.length = 0; this.m.count = 0; this.m.visible = false; }
}
/** 每幀重新填的實例（飛行物、羊毛、腳下陰影） */
class Fill { constructor(scene, geo, mat, cap, order = 0) { this.m = new T.InstancedMesh(geo, mat, cap); this.m.frustumCulled = false; this.m.renderOrder = order; this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.cap = cap; this.begin(); scene.add(this.m); } begin() { this.n = 0; } put(m) { if (this.n < this.cap) this.m.setMatrixAt(this.n++, m); } end() { this.m.count = this.n; this.m.visible = this.n > 0; this.m.instanceMatrix.needsUpdate = true; } }

function radial(stops, size = 128) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); for (const [o, a] of stops) r.addColorStop(o, a); g.fillStyle = r; g.fillRect(0, 0, size, size); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }

/* ---------- 地面預警：一個方片，著色器依形狀畫線、扇形、圓 ---------- */
class Warns {
  constructor(scene) { this.scene = scene; this.L = []; this.geo = new T.PlaneGeometry(1, 1).rotateX(-PI / 2); for (let i = 0; i < 28; i++) this.make(); }
  make() {
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { shape: { value: 0 }, size: { value: new T.Vector2(1, 1) }, ang: { value: 1 }, k: { value: 0 }, time: { value: 0 } },
      vertexShader: 'uniform vec2 size;varying vec2 p;void main(){p=position.xz*size;gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,0.,p.y,1.);}',
      fragmentShader: `uniform float shape,ang,k,time;uniform vec2 size;varying vec2 p;
void main(){float d,f,s=0.;vec2 h=size*.5;
if(shape<.5){d=max(abs(p.x)-h.x,abs(p.y)-h.y);f=(p.y+h.y)/size.y;float c=abs(p.x)*.9-p.y+time*4.;s=smoothstep(.42,.5,abs(fract(c*.55)-.5)+.12);}
else if(shape<1.5){float r=length(p),a=abs(atan(p.x,p.y));d=max(r-h.x,(a-ang*.5)*r);f=r/h.x;s=smoothstep(.4,.5,abs(fract(r*1.6-time*2.)-.5)+.08);}
else{float r=length(p);d=r-h.x;f=r/h.x;s=max(smoothstep(.09,.05,abs(p.x)),smoothstep(.09,.05,abs(p.y)))*step(r,h.x*.32)+smoothstep(.07,.03,abs(r-h.x*.32));}
if(d>0.)discard;float edge=smoothstep(-.17,-.09,d),fill=step(f,k),pulse=.5+.5*sin(time*18.);
vec3 c=mix(vec3(.8,.0,.0),vec3(1.,.05,.01),fill);c=mix(c,vec3(1.,.78,.55),edge*(.35+.35*pulse));c=mix(c,vec3(1.,.35,.2),s*.35);
float al=.5+.28*fill+.12*s;al=max(al,edge*.95);gl_FragColor=vec4(c,al);
#include <colorspace_fragment>
}` });
    const o = new T.Mesh(this.geo, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 2; this.scene.add(o); this.L.push(o); return o;
  }
  /** 只畫 frame().warns 給的 */
  set(warns, t) {
    warns.forEach((w, i) => {
      const o = this.L[i] || this.make(), u = o.material.uniforms, k = w.dur ? min(1, w.t / w.dur) : 1; o.visible = true; o.rotation.y = w.yaw || 0; u.k.value = k; u.time.value = t; u.ang.value = w.angle || 1;
      if (w.shape === 'line') { u.shape.value = 0; u.size.value.set(w.width, w.len); o.position.set(w.x + sin(w.yaw) * w.len / 2, .035, w.z + cos(w.yaw) * w.len / 2); }
      else { u.shape.value = w.shape === 'fan' ? 1 : 2; u.size.value.set(w.r * 2, w.r * 2); o.position.set(w.x, .04, w.z); }
    });
    for (let i = warns.length; i < this.L.length; i++) this.L[i].visible = false;
  }
}

const RED = ['#ff3b22', '#e02318', '#ff5a2a', '#ffc24a', '#c81c14'], FW = ['peony', 'willow', 'palm', 'ring', 'burst', 'heart'];
export class Fx {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.shake = 0; this.show = []; const add = new T.MeshBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), P = (n, mat, cap, o) => new Pool(scene, one(n), mat, cap, o); this.P = {}; const p = this.P;
    p.smoke = P('fx_smoke_puff', MAT.puff, 40); p.foot = P('fx_dust_foot', MAT.puff, 36); p.trail = P('fx_dust_trail', MAT.puff, 10); p.wool1 = P('fx_wool_burst_1', MAT.wool, 5); p.wool2 = P('fx_wool_burst_2', MAT.wool, 5); p.wool3 = P('fx_wool_burst_3', MAT.wool, 5);
    p.spark = P('fx_spark_spray', add, 24, { dim: true }); p.confetti = P('fx_confetti', new T.MeshLambertMaterial({ vertexColors: true, emissive: '#7a2418', emissiveIntensity: .7 }), 10); p.lines = P('fx_speed_lines', add, 12, { dim: true }); p.tunnel = P('fx_speed_tunnel', add, 6, { dim: true });
    for (let i = 1; i < 4; i++) p['wind' + i] = P('fx_wind_dash_' + i, add, 12, { dim: true }); for (const n of FW) p[n] = P('fx_fw_' + n, add, 8, { dim: true });
    const quad = new T.PlaneGeometry(1, 1), glow = new T.MeshBasicMaterial({ map: radial([[0, '#fff'], [.25, 'rgba(255,235,200,.85)'], [.6, 'rgba(255,170,90,.25)'], [1, 'rgba(0,0,0,0)']]), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    const ring = new T.MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,0)'], [.62, 'rgba(0,0,0,0)'], [.84, '#fff'], [.94, 'rgba(255,190,120,.5)'], [1, 'rgba(0,0,0,0)']]), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    p.glow = new Pool(scene, quad, glow, 150, { mode: 'face', dim: true, order: 4 }); p.ring = new Pool(scene, quad.clone().rotateX(-PI / 2), ring, 16, { dim: true, order: 3 });
    const paper = new T.PlaneGeometry(.11, .15); p.paper = new Pool(scene, paper, new T.MeshBasicMaterial({ side: T.DoubleSide }), 420);
    this.cr = new Fill(scene, one('cracker'), MAT.prop, 24); this.ro = new Fill(scene, one('rocket'), MAT.prop, 24); this.wo = new Fill(scene, one('wool_ball'), MAT.wool, 44); this.wo.m.castShadow = false;
    this.sh = new Fill(scene, quad.clone().rotateX(-PI / 2), new T.MeshBasicMaterial({ map: radial([[0, 'rgba(20,4,8,.62)'], [.5, 'rgba(20,4,8,.4)'], [1, 'rgba(20,4,8,0)']]), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 70, 1);
    // 沖天炮瞄準線：只有自己看得到，淺藍色，和紅色預警分開
    this.aimM = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, uniforms: { size: { value: new T.Vector2(1, 1) }, time: { value: 0 }, off: { value: 0 } }, vertexShader: 'uniform vec2 size;varying vec2 p;void main(){p=position.xz*size;gl_Position=projectionMatrix*modelViewMatrix*vec4(p.x,0.,p.y,1.);}',
      fragmentShader: `uniform vec2 size;uniform float time,off;varying vec2 p;void main(){vec2 h=size*.5;float d=abs(p.x)-h.x,e=smoothstep(-.14,-.07,d),s=smoothstep(.40,.46,abs(fract((abs(p.x)-p.y+time*3.)*.6)-.5)),f=smoothstep(h.y,h.y-1.2,p.y);vec3 c=mix(vec3(.12,.62,.95),vec3(.8,.97,1.),max(e,s*.8));c=mix(c,vec3(.45),off);gl_FragColor=vec4(c,max(.5,max(e*.95,s*.8))*mix(.35,1.,f)*(1.-.55*off));
#include <colorspace_fragment>
}` })); this.aimM.name = 'aim'; this.aimM.visible = false; this.aimM.frustumCulled = false; this.aimM.renderOrder = 3; scene.add(this.aimM);
    this.warn = new Warns(scene); this.low = false; this.last = new Map();
  }
  n(k) { return this.low ? Math.ceil(k * .5) : k; }
  scraps(x, y, z, n, v = 5, up = 5) { for (let i = this.n(n); i--;) { const a = R(0, 2 * PI), s = R(.3, 1) * v; this.P.paper.add(x, y, z, { vx: sin(a) * s, vz: cos(a) * s, vy: R(.4, 1) * up, g: 6.5, drag: 1.7, s0: R(.8, 1.5), life: R(1.4, 2.6), hold: .75, color: pick(RED), rx: R(0, 6), ry: R(0, 6), wx: R(-12, 12), wy: R(-9, 9), wz: R(-12, 12), floor: .03, pop: .05 }); } }
  boom(x, y, z, r = 1.8) {
    const p = this.P; y = max(.35, y); p.glow.add(x, y + .3, z, { s0: 1, s1: r * 3.4, life: .34, color: '#ffb347', k: 1.6, pop: .5, hold: .15 }); p.glow.add(x, y + .3, z, { s0: .6, s1: r * 1.7, life: .2, color: '#fff3d0', k: 2, hold: .3 }); p.ring.add(x, .07, z, { s0: .5, s1: r * 2.5, life: .42, color: '#ffa04a', k: 1.3, pop: .9, hold: .2 });
    for (let i = 0; i < 3; i++) p.spark.add(x, y + .2, z, { s0: .5, s1: r * R(.8, 1.15), life: R(.28, .45), color: pick(['#ffd27a', '#ff9a3c', '#ffe9b0']), k: 1.5, ry: R(0, 6), rx: R(-.5, .5), pop: .5, hold: .4 }); p.confetti.add(x, y + .4, z, { s0: .3, s1: r * .75, vy: 1.6, g: 3, life: .8, ry: R(0, 6), wy: 2, hold: .45 });
    for (let i = this.n(6); i--;) { const a = R(0, 2 * PI), v = R(.8, 2.4); p.smoke.add(x + sin(a) * .3, y + R(0, .4), z + cos(a) * .3, { vx: sin(a) * v, vz: cos(a) * v, vy: R(.4, 1.8), drag: 2, s0: .4, s1: R(.8, 1.35), life: R(.55, 1), ry: R(0, 6), wy: R(-1, 1), hold: .35, color: '#ffd9bd' }); } this.scraps(x, y + .3, z, 30);
  }
  wool(x, y, z) { const p = this.P, ry = R(0, 6); p.wool1.add(x, y, z, { s0: 1, s1: 1.5, life: .13, hold: 1, ry }); p.wool2.add(x, y, z, { delay: .11, s0: 1.1, s1: 1.7, life: .26, hold: 1, ry }); p.wool3.add(x, y, z, { delay: .35, s0: 1.5, s1: 1.9, vy: .4, g: 3.4, life: .85, hold: .35, ry }); }
  hitStar(x, y, z) { const p = this.P; p.glow.add(x, y, z, { s0: .5, s1: 2.6, life: .22, color: '#ffe0a0', k: 1.7, hold: .2 }); p.spark.add(x, y, z, { s0: .4, s1: 1.5, life: .3, color: '#ffe7a8', k: 1.6, ry: R(0, 6), hold: .4 }); for (let i = 0; i < 4; i++) p.foot.add(x + R(-.4, .4), .05, z + R(-.4, .4), { s0: 1, s1: 2.6, life: .5, ry: R(0, 6), color: '#ffdcc0' }); }
  /** 跟著角色跑的風：get() 回傳角色目前位置 */
  wind(get, big) { const p = this.P, f = q => { const a = get(); if (a) { q.x = a.x; q.z = a.z; q.ry = a.yaw; } }, a = get(); if (!a) return; const k = big ? 1.2 : .62; [1, 2, 3].forEach((i, n) => p['wind' + i].add(a.x, .1, a.z, { delay: n * (big ? .16 : .08), life: big ? .24 : .15, s0: k, ry: a.yaw, follow: f, color: '#ff7436', k: big ? .8 : .5, hold: .5 })); p.lines.add(a.x, .1, a.z, { life: big ? .6 : .32, s0: k * 1.2, s1: k * 1.7, ry: a.yaw, follow: f, color: '#ff9650', k: .9 }); if (big) p.tunnel.add(a.x, 1, a.z, { life: .5, s0: 1.2, s1: 1.7, ry: a.yaw, follow: q => { f(q); q.rz += .1; }, color: '#ff9c4a', k: .8 }); }
  reflect(x, y, z) { const p = this.P; p.ring.add(x, y, z, { s0: .6, s1: 3.6, life: .35, color: '#ffe08a', k: 1.6, rx: R(-.6, .6), rz: R(-.6, .6) }); p.glow.add(x, y, z, { s0: 1, s1: 3, life: .25, color: '#fff0b0', k: 1.7 }); p.spark.add(x, y, z, { s0: .5, s1: 1.8, life: .35, color: '#fff0b8', k: 1.6, ry: R(0, 6) }); }
  rocketLaunch(x, z, yaw) { const p = this.P; for (let i = 0; i < 5; i++) p.smoke.add(x - sin(yaw) * .3, 1, z - cos(yaw) * .3, { vx: -sin(yaw) * R(1, 3) + R(-.6, .6), vz: -cos(yaw) * R(1, 3) + R(-.6, .6), vy: R(-.2, .8), drag: 2.4, s0: .3, s1: .75, life: R(.4, .7), ry: R(0, 6), color: '#ffe2c8' }); p.glow.add(x + sin(yaw) * .5, 1, z + cos(yaw) * .5, { s0: .4, s1: 1.8, life: .16, color: '#ffc46a', k: 1.6 }); }
  /** 天上放一朵煙火；y0 是升空起點 */
  firework(x, z, h = R(9, 14), delay = 0, onBang) {
    this.show.push({ t: -delay, x, z, h, y: .5, v: h / .75, n: pick(FW), bang: onBang, tr: 0 });
  }
  finale(n = 16, onBang) { for (let i = 0; i < n; i++) { const a = R(0, 2 * PI), d = R(9, 20); this.firework(sin(a) * d, cos(a) * d, R(8, 14), i * .42 + R(0, .3), onBang); } }
  update(dt, cam, frame) {
    this.t += dt; this.shake = max(0, this.shake - dt * 2.6); const p = this.P;
    for (let i = this.show.length - 1; i >= 0; i--) { const s = this.show[i]; if ((s.t += dt) < 0) continue; s.y += s.v * dt; if ((s.tr -= dt) <= 0) { s.tr = .03; p.glow.add(s.x, s.y, s.z, { s0: .7, s1: .2, life: .4, color: '#ffc27a', hold: 0 }); } if (s.y >= s.h) { this.show.splice(i, 1); const w = p[s.n], o = { ry: R(0, 6), k: 1.5, hold: .35, vy: -.3, life: 1.7, pop: .35 }; w.add(s.x, s.h, s.z, { ...o, s0: .5, s1: R(3.2, 4.6), rx: R(-.3, .3) }); w.add(s.x, s.h, s.z, { ...o, s0: .3, s1: 2.2, delay: .06, life: 1.3, ry: R(0, 6), color: '#ffd9a0' }); p.glow.add(s.x, s.h, s.z, { s0: 3, s1: 14, life: .5, color: '#ff9a50', k: .9, hold: .1 }); for (let j = this.n(14); j--;) { const a = R(0, 2 * PI), e = R(-.6, 1), v = R(3, 7); p.glow.add(s.x, s.h, s.z, { vx: sin(a) * v, vz: cos(a) * v, vy: e * v, g: 3, drag: .9, s0: .6, s1: .3, life: R(1, 1.9), color: pick(['#ffd27a', '#ff8a4a', '#ff5a4a', '#fff0c0']), k: 1.3 }); } s.bang?.(s); } }
    const f = frame; this.cr.begin(); this.ro.begin(); this.wo.begin();
    if (f) {
      for (const s of f.shots) {
        V.set(s.x, s.y, s.z);
        if (s.kind === 'cracker') { Q.setFromEuler(E.set(this.t * 11 + s.id, s.id * 1.7, this.t * 4)); this.cr.put(M.compose(V, Q, S.setScalar(2.6))); }
        else { Q.setFromUnitVectors(Y, V.set(s.dx, s.dy, s.dz).normalize()); const L = 1.5; V.set(s.x - s.dx * .55, s.y - s.dy * .55, s.z - s.dz * .55); this.ro.put(M.compose(V, Q, S.setScalar(L))); }
        // 尾跡：依時間間隔放，不受幀率影響
        const k = s.kind + s.id; let t = (this.last.get(k) ?? .03) - dt, guard = 0; while (t <= 0 && guard++ < 3) { t += .03; const c = s.reflected ? '#ffe07a' : '#ffab52', b = guard * .3; p.glow.add(s.x - s.dx * b + R(-.05, .05), s.y - s.dy * b + R(-.05, .05), s.z - s.dz * b, { vx: -s.dx + R(-.5, .5), vy: R(-.6, .5), vz: -s.dz + R(-.5, .5), s0: s.kind === 'rocket' ? .75 : .5, s1: .15, life: .32, color: c, k: 1.4, hold: .1 }); if (s.kind === 'rocket' && random() < .55) p.smoke.add(s.x - s.dx * .8, s.y, s.z - s.dz * .8, { vy: .4, s0: .16, s1: .42, life: .5, color: '#ffdcc0', ry: R(0, 6) }); } this.last.set(k, t);
      }
      // 被撞飛很遠的人：火花與煙的拖尾、撞牆、落地
      for (const a of f.actors) {
        const k = 'fly' + a.id, st = this.last.get(k), sp = Math.hypot(a.vx || 0, a.vz || 0);
        if (a.act === 'fly' && sp > 12) {
          const o = st || { t: 0, n: 0, wall: 0 }; if (!st) this.last.set(k, o); o.t -= dt; const ux = a.vx / sp, uz = a.vz / sp, wall = max(abs2(a.x), abs2(a.z)) > ARENA.half - .05;
          for (let g = 0; o.t <= 0 && g < 3; g++) { o.t += .022; const b = g * .33 + .3, x = a.x - ux * b, y = a.y + .8, z = a.z - uz * b; if (wall) continue; p.glow.add(x + R(-.12, .12), y + R(-.12, .12), z + R(-.12, .12), { s0: 1.5, s1: .5, life: .95, color: pick(['#ff8a3c', '#ffb052', '#ff6a30']), k: 2, hold: .5 }); if (o.n % 9 === 0) p.lines.add(a.x, a.y, a.z, { life: .28, s0: 1, s1: 1.5, ry: Math.atan2(ux, uz), follow: q => { q.x = a.x; q.y = a.y; q.z = a.z; }, color: '#ff9650', k: 1 }); if (++o.n % 5 === 0) p.smoke.add(x, y, z, { vy: .3, s0: .55, s1: .95, life: .7, ry: R(0, 6), color: '#ffd9bd', hold: .3 }); }
          if (wall && !o.wall) { o.wall = 1; for (let i = 0; i < 5; i++) p.smoke.add(a.x + R(-.5, .5), a.y + R(.3, 1.3), a.z + R(-.5, .5), { vx: -ux * R(1, 3), vz: -uz * R(1, 3), vy: R(-.3, .8), drag: 2, s0: .4, s1: 1, life: .6, ry: R(0, 6), color: '#ffd9bd' }); }
        } else if (st) { this.last.delete(k); if (a.act === 'down') { for (let i = 0; i < 7; i++) { const d = i * .9; p.foot.add(a.x + sin(d) * .5, .06, a.z + cos(d) * .5, { vx: sin(d) * 2, vz: cos(d) * 2, drag: 3, s0: 1.4, s1: 3.2, life: .6, ry: d, color: '#ffdcc0' }); } p.ring.add(a.x, .07, a.z, { s0: .5, s1: 2.6, life: .35, color: '#ffb070', k: .9 }); } }
      }
      if (this.last.size > 90) this.last.clear();
      for (const w of f.wools) { V.set(w.x, .06 + abs2(sin(this.t * 2.6 + w.id)) * .1, w.z); Q.setFromAxisAngle(Y, this.t * .8 + w.id); this.wo.put(M.compose(V, Q, S.setScalar(1.35))); }
    }
    this.cr.end(); this.ro.end(); this.wo.end(); this.warn.set(f ? f.warns : [], this.t); for (const k in p) p[k].update(dt, cam);
  }
  /** a＝{x,z,yaw,len,width,off} 或 null */
  aim(a) { const o = this.aimM, u = o.material.uniforms; o.visible = !!a; if (!a) return; u.size.value.set(a.width, a.len); u.time.value = this.t; u.off.value = a.off ? 1 : 0; o.rotation.y = a.yaw; o.position.set(a.x + sin(a.yaw) * a.len / 2, .05, a.z + cos(a.yaw) * a.len / 2); }
  /** 腳下的圓形陰影 */
  shadows(list, wools) { this.sh.begin(); Q.identity(); for (const a of list) { const s = (a.r || 1) * max(.35, 1 - (a.y || 0) * .2); this.sh.put(M.compose(V.set(a.x, .022, a.z), Q, S.set(s, 1, s))); } if (wools) for (const w of wools) this.sh.put(M.compose(V.set(w.x, .022, w.z), Q, S.set(.75, 1, .75))); this.sh.end(); }
  clear() { for (const k in this.P) this.P[k].clear(); this.show.length = 0; this.last.clear(); this.shake = 0; this.warn.set([], 0); this.aim(null); }
}
const abs2 = Math.abs;
