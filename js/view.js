// 畫面主體：場景、角色、鏡頭、自動畫質。只讀 session 給的狀態，不改遊戲規則。
import * as T from 'three';
import { loadAll, setDetail } from './view_assets.js';
import { buildMap } from './map.js';
import { Human, Nian } from './view_actors.js';
import { Fx } from './fx.js';
import { ARENA } from './config.js';

const { sin, cos, PI, min, max, abs, atan2, hypot } = Math, clamp = (v, a, b) => min(b, max(a, v)), wrap = a => atan2(sin(a), cos(a));
/* 由低到高：像素比上限、陰影、法線貼圖 */
const LEVELS = [{ dpr: .75, shadow: 0, detail: false }, { dpr: 1, shadow: 0, detail: true }, { dpr: 1.3, shadow: 1024, detail: true }, { dpr: 1.75, shadow: 1024, detail: true }];

export class View {
  constructor(canvas) {
    this.canvas = canvas; this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.12; this.r.shadowMap.type = T.PCFShadowMap; this.r.shadowMap.enabled = true; this.r.info.autoReset = false;
    const s = this.scene = new T.Scene(); s.fog = new T.Fog('#5c4a44', 28, 100); s.background = new T.Color('#1c2230'); this.cam = new T.PerspectiveCamera(56, 1, .15, 240);
    s.add(new T.HemisphereLight('#ffe4c8', '#94806a', 1.7)); const d = this.sun = new T.DirectionalLight('#ffe3bd', 2.5); d.position.set(-5, 11, 6); d.shadow.mapSize.set(1024, 1024); const c = d.shadow.camera; c.left = c.bottom = -11; c.right = c.top = 11; c.near = 1; c.far = 34; d.shadow.normalBias = .03; d.shadow.bias = -.0006; s.add(d, d.target);
    this.actors = new Map(); this.camYaw = 0; this.camPos = new T.Vector3(0, 6, 12); this.look = new T.Vector3(0, 1, 0); this.dist = 5; this.snap = true; this.level = 2; this.lock = false; this.ms = 16.7; this.n = 0; this.sum = 0; this.good = 0; this.cap = 3; this.orbit = 0; this.mode = 'menu'; this.follow = null; this.v = new T.Vector3(); this.fr = new T.Frustum(); this.pm = new T.Matrix4(); this.sp = new T.Sphere(new T.Vector3(), 2.6);
    canvas.addEventListener('webglcontextlost', e => e.preventDefault()); addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
  }
  async load(on) { await loadAll(on); this.map = buildMap(); this.scene.add(this.map); this.fx = new Fx(this.scene); const m = (navigator.deviceMemory || 4), c = navigator.hardwareConcurrency || 4; this.setLevel(m <= 2 || c <= 4 ? 1 : 2); this.resize(); this.r.compile(this.scene, this.cam); }
  setLevel(i) { i = clamp(i, 0, 3); this.level = i; const L = LEVELS[i], sh = !!L.shadow; if (this.sun.castShadow !== sh) this.sun.castShadow = sh; setDetail(L.detail); if (this.fx) this.fx.low = i < 1; for (const a of this.actors.values()) this.detailOf(a); this.resize(); }
  detailOf(a) { if (a.wool) { const v = LEVELS[this.level].detail ? a.wool.nmap : null; if (a.wool.normalMap !== v) { a.wool.normalMap = v; a.wool.needsUpdate = true; } } }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(min(devicePixelRatio || 1, LEVELS[this.level].dpr)); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.tall = h > w; this.cam.fov = this.tall ? 68 : 54; this.cam.updateProjectionMatrix(); this.offset(); }
  /** 結算時把主角移到面板以外的空白處（x、y 是要不要移） */
  shift(x, y) { this.sh = [x, y]; this.offset(); }
  offset() { const w = innerWidth, h = innerHeight, [x, y] = this.sh || [0, 0]; if (x || y) this.cam.setViewOffset(w, h, this.tall ? 0 : x * w * .2, this.tall ? y * h * .2 : 0, w, h); else this.cam.clearViewOffset(); }
  /** 依實測幀時間調整畫質；分頁切走的長幀不算 */
  measure(ms) {
    if (ms > 250) return; this.ms += (ms - this.ms) * .05; this.sum += ms; if (++this.n < 60) return; const avg = this.sum / this.n; this.n = this.sum = 0; if (this.lock) return;
    if (avg > 27 && this.level > 0) { this.cap = this.level - 1; this.setLevel(this.level - 1); this.good = 0; } else if (avg < 18.5) { if (++this.good >= 8 && this.level < this.cap) { this.good = 0; this.setLevel(this.level + 1); } } else this.good = 0;
  }
  /** 讓角色和名單一致；外觀或陣營變了就換模型 */
  sync(list, skinOf) {
    const seen = new Set(); for (const a of list) {
      seen.add(a.id); const key = a.role === 'nian' ? 'n' : 'h' + skinOf(a.id); let o = this.actors.get(a.id); if (o && o.key !== key) { this.drop(a.id); o = null; }
      if (!o) { o = a.role === 'nian' ? new Nian() : new Human(skinOf(a.id)); o.key = key; o.id = a.id; o.yaw = a.yaw; this.detailOf(o); this.scene.add(o.group); this.actors.set(a.id, o); }
    }
    for (const id of [...this.actors.keys()]) if (!seen.has(id)) this.drop(id);
  }
  drop(id) { const o = this.actors.get(id); if (!o) return; this.scene.remove(o.group); o.dispose(); this.actors.delete(id); }
  at(id) { const o = this.actors.get(id); return o ? { x: o.group.position.x, y: o.group.position.y, z: o.group.position.z, yaw: o.group.rotation.y } : null; }

  /** 遊戲中：frame＝session.frame()，me＝跟誰，mood＝結算表情(id) */
  update(dt, frame, { me, skinOf, mood, mode }) {
    const L = frame ? frame.actors : []; this.sync(L, skinOf); const sh = [];
    for (const a of L) { const o = this.actors.get(a.id); o.a = a; o.group.position.set(a.x, a.y, a.z); o.yaw += wrap(a.yaw - o.yaw) * (1 - Math.exp(-18 * dt)); o.group.rotation.y = o.yaw; o.update(dt, a, mood?.(a)); sh.push({ x: a.x, y: a.y, z: a.z, r: a.role === 'nian' ? 2.5 + (o.puff || 0) * 2.6 : 1.15 }); }
    this.fx.update(dt, this.cam, frame); this.fx.shadows(sh, frame?.wools);
    if (mode === 'follow' && this.actors.has(me)) this.chase(dt, this.actors.get(me)); else this.circle(dt, mode, me);
    this.cam.updateMatrixWorld(); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)); for (const o of this.actors.values()) { this.sp.center.copy(o.group.position); this.sp.center.y += 1 + (o.puff || 0); this.sp.radius = 2.6 + (o.puff || 0) * 1.2; o.group.visible = this.fr.intersectsSphere(this.sp); }
  }
  /** 背後鏡頭：往移動方向平順轉；正對鏡頭跑回來時不亂轉 */
  chase(dt, o) {
    const a = o.a, p = o.group.position, nian = a.role === 'nian', free = !['fly', 'down'].includes(a.act), d = wrap(a.yaw - this.camYaw), sp = hypot(a.vx, a.vz);
    if (this.snap) this.camYaw = a.yaw; else if (free && !this.hold && (sp > .4 || a.act === 'charge_warn' || a.act === 'charge')) this.camYaw = wrap(this.camYaw + sin(d) * (abs(d) > 2.6 ? .35 : 1) * dt * 2.1);
    // 變澎時鏡頭退後、抬高，毛球才不會擋住整個畫面
    this.fat = this.snap ? 0 : (this.fat || 0) + ((a.act === 'puff' && a.actT < 1.3 ? 1 : 0) - (this.fat || 0)) * (1 - Math.exp(-(a.act === 'puff' ? 18 : 4) * dt)); const fat = this.fat;
    const D = (nian ? 6.6 : 5.4) * (this.tall ? 1.22 : 1) * (1 + fat * .5), H = (nian ? 4.1 : 3.3) * (this.tall ? 1.25 : 1) + fat * 2.4, eye = (nian ? 1.25 : .95) - (this.tall ? .3 : 0), sx = sin(this.camYaw), cz = cos(this.camYaw), lim = ARENA.half - .15;
    // 被撞飛很遠時鏡頭拉高、稍微退後，方向不轉，才看得到飛多遠又不會暈
    const far = a.act === 'fly' && sp > 12; this.air = this.snap ? 0 : (this.air || 0) + ((far ? 1 : 0) - (this.air || 0)) * (1 - Math.exp(-(far ? 5 : 2.5) * dt)); const air = this.air;
    // 靠近院牆時先縮短、抬高；還不夠就退到牆外，並把擋住的那面房屋藏起來（hideWalls）
    let t = 1; const ax = clamp(p.x, -lim, lim), az = clamp(p.z, -lim, lim), bx = -sx * D * (1 + air * .3), bz = -cz * D * (1 + air * .3); if (bx > 0) t = min(t, (lim - ax) / bx); if (bx < 0) t = min(t, (-lim - ax) / bx); if (bz > 0) t = min(t, (lim - az) / bz); if (bz < 0) t = min(t, (-lim - az) / bz); t = clamp(t, .62, 1);
    this.dist += (t - this.dist) * (this.snap ? 1 : 1 - Math.exp(-(t < this.dist ? (far || air > .3 ? 5 : 16) : 4) * dt)); const k = min(t, this.dist), up = (1 - k) * (nian ? 2.2 : 2) + this.over(p, bx * k, bz * k, dt); this.v.set(ax + bx * k, H + up + air * 1.4, az + bz * k);
    // 沿著院牆走時鏡頭往院內讓，屋簷才不會佔掉半個畫面
    const mx = ARENA.half - 2.2 * max(0, 1 - abs(sx) * 1.6), mz = ARENA.half - 2.2 * max(0, 1 - abs(cz) * 1.6); if (abs(sx) < .62) this.v.x = clamp(this.v.x, -mx, mx); if (abs(cz) < .62) this.v.z = clamp(this.v.z, -mz, mz);
    const f = this.snap ? 1 : 1 - Math.exp(-(far || air > .3 ? 10 : 14) * dt); this.camPos.lerp(this.v, f);
    const ah = 2.6 * k + .5 - (1 - k) * 2.4; this.v.set(p.x + sx * ah, eye + (min(p.y, 2) * .5 * (1 - air) + p.y * .7 * air) - (1 - k) * .3, p.z + cz * ah); this.look.lerp(this.v, this.snap ? 1 : 1 - Math.exp(-(far || air > .3 ? 10 : 16) * dt)); this.snap = false; this.apply(dt);
  }
  /** 中央香爐擋在鏡頭和角色之間時，把鏡頭抬高越過它 */
  over(p, bx, bz, dt) { let hit = 0; for (const b of ARENA.blocks) if ((b.h || 1) > 1.2) for (let i = 1; i <= 8; i++) if (abs(p.x + bx * i / 8 - b.x) < b.hx && abs(p.z + bz * i / 8 - b.z) < b.hz) hit = 1; this.lift = (this.lift || 0) + (hit * 1.7 - (this.lift || 0)) * (1 - Math.exp(-6 * dt)); return this.lift; }
  /** 0 北 1 西 2 南 3 東：鏡頭到了那面房屋的簷下或外側就整面不畫 */
  hideWalls() { const S = this.map.userData.sides, p = this.camPos, L = ARENA.half - .05, h = [p.z < -L, p.x < -L, p.z > L, p.x > L]; for (let i = 0; i < 4; i++) for (const m of S[i]) m.visible = !h[i]; }
  apply() { this.hideWalls(); const s = this.fx.shake * this.fx.shake * .22; this.cam.position.copy(this.camPos); if (s > 0) { const t = this.fx.t * 60; this.cam.position.x += sin(t * 1.3) * s; this.cam.position.y += sin(t * 1.7) * s; } this.cam.lookAt(this.look); this.sun.target.position.set(this.look.x, 0, this.look.z); this.sun.position.set(this.look.x - 5, 11, this.look.z + 6); }
  /** 選單、旁觀、結算用的環繞鏡頭 */
  circle(dt, mode, me) {
    this.orbit += dt * (mode === 'result' ? .16 : .07); let cx = 0, cz = 0, r = 9.8, h = 3.6, ly = 1.6; const f = this.actors.get(me);
    if (mode === 'result' && f) { cx = clamp(f.group.position.x, -8, 8); cz = clamp(f.group.position.z, -8, 8); r = f.kind === 'nian' ? 5.4 : 4.3; h = 1.5; ly = 2.5; if (this.tall) { r *= 1.3; ly = 2.1; } } else if (mode === 'watch') { r = 11.5; h = 7.5; ly = .3; } else { r = this.tall ? 7.4 : 6.6; h = 1.9; ly = this.tall ? 2.4 : 1.7; cz = 4.6; }
    const a = mode === 'menu' ? sin(this.orbit * 1.5) * .5 : this.orbit, L = ARENA.half - .2; this.v.set(clamp(cx + sin(a) * r, -L, L), h, clamp(cz + cos(a) * r, -L, L)); const k = this.snap ? 1 : 1 - Math.exp(-3.5 * dt); this.camPos.lerp(this.v, k); this.look.lerp(this.v.set(cx, ly, cz), k); this.snap = false; this.apply();
  }
  render() { this.r.info.reset(); this.r.render(this.scene, this.cam); }
  /** 世界座標 → 螢幕像素；在鏡頭後面回傳 null */
  project(x, y, z) { this.v.set(x, y, z).project(this.cam); return this.v.z > 1 ? null : [(this.v.x * .5 + .5) * innerWidth, (-this.v.y * .5 + .5) * innerHeight]; }
}
