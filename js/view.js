// 畫面主體：場景、角色、鏡頭、自動畫質。只讀 session 給的狀態，不改遊戲規則。
import * as T from 'three';
import { loadAll, setDetail } from './view_assets.js';
import { buildMap, SUN, LIGHT } from './map.js';
import { Human, Nian } from './view_actors.js';
import { Fx } from './fx.js';
import { ARENA, LOOK, GIFT, LOCK } from './config.js';
import { SkyFire } from './sky_fire.js';
import { Gifts } from './gift.js';
import { scaleOf } from './sim.js';

const { sin, cos, PI, min, max, abs, atan2, hypot } = Math, clamp = (v, a, b) => min(b, max(a, v)), wrap = a => atan2(sin(a), cos(a)), step = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
/* 由低到高：像素比上限、陰影、法線貼圖、天空煙火同時幾發 */
/** 把 p 拉到離 to 最遠 d 公尺 */
const pull = (p, to, d) => { const l = p.distanceTo(to); if (l > d) p.lerp(to, 1 - d / l); };
const LEVELS = [{ dpr: .75, shadow: 0, detail: false, fire: 0 }, { dpr: 1, shadow: 0, detail: true, fire: 1 }, { dpr: 1.3, shadow: 1024, detail: true, fire: 2 }, { dpr: 1.75, shadow: 1024, detail: true, fire: 2 }];

export class View {
  constructor(canvas) {
    this.canvas = canvas; this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.1; this.r.shadowMap.type = T.PCFShadowMap; this.r.shadowMap.enabled = true; this.r.info.autoReset = false;
    const s = this.scene = new T.Scene(); s.fog = new T.Fog('#f0a868', 30, 150); s.background = new T.Color('#f2b27a'); this.cam = new T.PerspectiveCamera(56, 1, .15, 240);
    // 黃昏：夕陽在西北邊低低的，方向和天空畫的太陽一致（map.js 的 SUN）。陰影相機固定罩住整個院子，長影才不會在邊緣被切斷，也不會隨鏡頭抖動
    s.add(new T.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.hemi)); const d = this.sun = new T.DirectionalLight(LIGHT.sun, LIGHT.power); d.position.copy(SUN.light).multiplyScalar(40); d.shadow.mapSize.set(1024, 1024); const c = d.shadow.camera; c.left = -20; c.right = 20; c.bottom = -10; c.top = 11; c.near = 8; c.far = 72; d.shadow.normalBias = .04; d.shadow.bias = -.0008; s.add(d, d.target);
    this.actors = new Map(); this.camYaw = 0; this.camPos = new T.Vector3(0, 6, 12); this.look = new T.Vector3(0, 1, 0); this.dist = 5; this.snap = true; this.level = 2; this.lock = false; this.ms = 16.7; this.n = 0; this.sum = 0; this.good = 0; this.cap = 3; this.orbit = 0; this.mode = 'menu'; this.follow = null; this.v = new T.Vector3(); this.fr = new T.Frustum(); this.pm = new T.Matrix4(); this.piv = new T.Vector3(); this.side = new T.Vector3(); this.turn = 0; this.prey = null; this.preyT = 0; this.soft = 0; this.wide = 0; this.sp = new T.Sphere(new T.Vector3(), 2.6); this.cb = new T.Vector3(); this.lb = new T.Vector3(); this.cam1 = ''; this.aimYaw = null; this.aimV = 0;
    canvas.addEventListener('webglcontextlost', e => e.preventDefault()); addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
  }
  async load(on) { await loadAll(on); this.map = buildMap(); this.scene.add(this.map); this.fx = new Fx(this.scene); this.fire = new SkyFire(this.scene); this.gifts = new Gifts(this.scene); const m = (navigator.deviceMemory || 4), c = navigator.hardwareConcurrency || 4; this.setLevel(m <= 2 || c <= 4 ? 1 : 2); this.resize(); this.r.compile(this.scene, this.cam); }
  setLevel(i) { i = clamp(i, 0, 3); this.level = i; const L = LEVELS[i], sh = !!L.shadow; if (this.sun.castShadow !== sh) this.sun.castShadow = sh; setDetail(L.detail); if (this.fx) this.fx.low = i < 1; for (const a of this.actors.values()) this.detailOf(a); this.resize(); }
  detailOf(a) { if (a.wool) { const v = LEVELS[this.level].detail ? a.wool.nmap : null; if (a.wool.normalMap !== v) { a.wool.normalMap = v; a.wool.needsUpdate = true; } } }
  resize() { const w = this.w = innerWidth, h = this.h = innerHeight; this.r.setPixelRatio(min(devicePixelRatio || 1, LEVELS[this.level].dpr)); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.tall = h > w; this.cam.fov = this.tall ? 68 : 54; this.cam.updateProjectionMatrix(); this.offset(); }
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
      if (!o) { o = a.role === 'nian' ? new Nian() : new Human(skinOf(a.id)); o.key = key; o.id = a.id; o.yaw = a.yaw; o.k = scaleOf(a); this.detailOf(o); this.scene.add(o.group); this.actors.set(a.id, o); if (o.twins) this.r.compile(o.group, this.cam, this.scene); /* 分身的材質先編譯好，第一次叫人才不會頓一下 */ }
    }
    for (const id of [...this.actors.keys()]) if (!seen.has(id)) this.drop(id);
  }
  drop(id) { const o = this.actors.get(id); if (!o) return; this.scene.remove(o.group); o.dispose(); this.actors.delete(id); }
  at(id) { const o = this.actors.get(id); return o ? { x: o.group.position.x, y: o.group.position.y, z: o.group.position.z, yaw: o.group.rotation.y } : null; }

  /** 遊戲中：frame＝session.frame()，me＝跟誰，mood＝結算表情(id) */
  update(dt, frame, { me, skinOf, mood, mode }) {
    const L = frame ? frame.actors : []; this.sync(L, skinOf); const sh = [];
    for (const a of L) { const o = this.actors.get(a.id); o.a = a; o.group.position.set(a.x, a.y, a.z); o.yaw += wrap(a.yaw - o.yaw) * (1 - Math.exp(-18 * dt)); o.group.rotation.y = o.yaw;
      // 紅包的變大、縮小：平順縮放，約 0.4 秒到位
      const k = scaleOf(a); o.k += (k - o.k) * (1 - Math.exp(-9 * dt)); if (abs(o.k - k) < .004) o.k = k; o.group.scale.setScalar(o.k); o.update(dt, a, mood?.(a)); const q = { x: a.x, y: a.y, z: a.z, r: (a.role === 'nian' ? 2.5 + (o.puff || 0) * 2.6 : 1.15) * o.k }; sh.push(q); if (o.twins) { o.twins.update(dt, a); if (o.twins.k) for (const e of o.twins.list) if (e.s > .01) sh.push({ x: e.x, y: 0, z: e.z, r: q.r * e.s }); } }
    this.fx.me = me; this.fx.size ||= id => this.actors.get(id)?.k; this.fx.update(dt, this.cam, frame); for (const g of this.gifts.update(dt, frame?.gifts, this.map.userData.halo.px.value)) sh.push(g); this.fx.shadows(sh, frame?.wools);
    if (mode === 'follow' && this.actors.has(me)) { const o = this.actors.get(me); if (o.kind === 'nian') this.chase(dt, o); else { this.cam1 = ''; this.track(dt, o); } } else { this.cam1 = ''; this.circle(dt, mode, me); }
    this.fire.update(dt, atan2(this.look.x - this.camPos.x, this.look.z - this.camPos.z), LEVELS[this.level].fire, this.map.userData.halo.px.value);
    this.cam.updateMatrixWorld(); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)); for (const o of this.actors.values()) { this.sp.center.copy(o.group.position); this.sp.center.y += (1 + (o.puff || 0)) * o.k; this.sp.radius = (2.6 + (o.puff || 0) * 1.2) * max(.7, o.k) + (o.twins?.k ? GIFT.twin : 0); let on = this.fr.intersectsSphere(this.sp);
      // 人在畫面外、長影子還在畫面內時也要畫，影子才不會突然不見
      if (!on && this.sun.castShadow) { const h = (o.kind === 'nian' ? 2.4 : 1.7) * o.k + o.group.position.y, L = h / SUN.light.y / 2; this.sp.center.set(o.group.position.x - SUN.light.x * L, 0, o.group.position.z - SUN.light.z * L); this.sp.radius = L * .9 + .6; on = this.fr.intersectsSphere(this.sp); } o.group.visible = on; }
  }
  /** 一般人的鏡頭要對準哪隻年獸：最近的活年獸。別隻要明顯更近才換，換過 1 秒內不再換，兩隻差不多近時才不會來回跳 */
  target(dt, p) {
    let b = null, m = 1e9; const far = n => hypot(n.group.position.x - p.x, n.group.position.z - p.z), ok = n => n?.kind === 'nian' && n.a && n.a.act !== 'dead'; for (const n of this.actors.values()) if (ok(n) && far(n) < m) { m = far(n); b = n; }
    const c = this.actors.get(this.prey); this.preyT -= dt; this.soft = max(0, this.soft - dt); if (this.snap || !ok(c) || (b !== c && this.preyT <= 0 && m < far(c) * .75 - .5)) { if (b && b.id !== this.prey) { this.preyT = 1; this.soft = 1; } this.prey = b?.id ?? null; return b; } return c;
  }
  /** 一般人的鏡頭：在自己背後，一直對準年獸。水平方向只由 camYaw 決定，不再另外延遲，搖桿和拖曳方向才會和畫面一致 */
  track(dt, o) {
    const a = o.a, p = o.group.position, snap = this.snap, n = this.target(dt, p), ease = r => snap ? 1 : 1 - Math.exp(-r * dt), to = (k, v, r) => this[k] = snap ? v : this[k] + (v - this[k]) * ease(r), fly = a.act === 'fly', lie = fly || a.act === 'down', dx = n ? n.group.position.x - p.x : 0, dz = n ? n.group.position.z - p.z : 0, d = hypot(dx, dz), want = n ? atan2(dx, dz) : snap ? a.yaw : this.camYaw, near = 1 - step(1.2, 3.4, d);
    // 像彈簧一樣轉過去：速度連續、有上限。貼得很近時方向變化太快，轉慢一點；剛換目標、被打飛和躺著時也慢一點（躺 4 秒，年獸常從旁邊跑過去；走路速度砍半後年獸繞過去也慢了一半，所以只慢一點點，不然直式畫面窄、躺著時常看不到牠）。lead 補上繞圈時的落後，推左右才不會越繞越遠
    if (snap) { this.camYaw = this.was = want; this.turn = this.lead = 0; } else {
      this.lead += (clamp(wrap(want - this.was) / max(dt, .001), -2.5, 2.5) * (1 - near) * (1 - this.soft) - this.lead) * ease(5); this.was = want; let e = wrap(want + this.lead * .13 - this.camYaw); if (abs(e) > 2.6 && e * this.turn < 0 && abs(this.turn) > .3) e += Math.sign(this.turn) * 2 * PI;   // 正好在背後時選定一邊轉
      const T = .13 + near * .4 + this.soft * .25 + (lie ? .12 : 0), top = 4 - near * 2.4 - (lie ? .6 : 0), w = 2 / T, x = w * dt, k = 1 / (1 + x + .48 * x * x + .235 * x * x * x); e = clamp(e, -top * T, top * T); const g = (this.turn - w * e) * dt; this.turn = (this.turn - w * g) * k; this.camYaw = wrap(this.camYaw + e + (g - e) * k);
    }
    const sx = sin(this.camYaw), cz = cos(this.camYaw), lim = ARENA.half - .15, far = fly && hypot(a.vx, a.vz) > 12, al = to('ahead', max(0, dx * sx + dz * cz), 7);
    // 年獸在附近變澎、自己飛很遠時退後抬高
    const huge = n ? clamp((n.k - 1) / 1.5, 0, 1) : 0, fat = to('fat', max(n?.a.act === 'puff' && n.a.actT < 1.3 ? (1 + huge * .5) * (1 - step(4, 9, d)) : 0, huge * (1 - step(6, 15, d) * .6)), n?.a.act === 'puff' ? 12 : 4), air = to('air', far ? 1 : 0, far ? 5 : 2.5), D0 = 5.4 * (this.tall ? 1.22 : 1) * (1 + fat * .5 + air * .3);
    // 還沒轉到位、年獸在畫面左右外面時先退後一點把牠收進來（直式畫面左右只有 35 度，最容易發生），轉到位再慢慢回來；牠在正後方時退後也沒用，就不退
    const hf = Math.tan(this.cam.fov * PI / 360) * this.cam.aspect * .85, er = n ? abs(wrap(want - this.camYaw)) : 0, need = clamp(d * (sin(er) / hf - cos(er)) / D0 - 1, 0, .5) * (1 - step(1.2, 2, er)), D = D0 * (1 + to('wide', need, need > this.wide ? 6 : 2.5));
    if (snap) this.piv.copy(p); else this.piv.lerp(p, ease(far || air > .3 ? 10 : 14)); const q = this.piv, ax = clamp(q.x, -lim, lim), az = clamp(q.z, -lim, lim), bx = -sx * D, bz = -cz * D;
    // 靠牆：稍微縮短，再退到牆外並藏起那面房屋；太短的話會變成俯視，遠處的年獸和自己就放不進同一個畫面
    let t = 1; if (bx > 0) t = min(t, (lim - ax) / bx); if (bx < 0) t = min(t, (-lim - ax) / bx); if (bz > 0) t = min(t, (lim - az) / bz); if (bz < 0) t = min(t, (-lim - az) / bz); const k = to('dist', clamp(t, .88, 1), t < this.dist ? 9 : 4), x = ax + bx * k, z = az + bz * k;
    const y = 3.5 * (this.tall ? 1.22 : 1) + to('close', near, 5) * 1.2 + fat * 1.8 + air * 1.4 + this.over(q, bx * k, bz * k, dt) + to('peek', n && this.block(p, dx, dz) ? 1 : 0, 3);
    // 沿著院牆走時往院內讓，避開屋簷。直式畫面窄，讓太多自己會被擠到畫面邊緣切掉一半（鏡頭本來就退到牆外時要讓 2 公尺多），所以直式最多讓 1.3 公尺；這樣還進不了院內就留在牆外（那面房屋本來就不畫），不要停在簷下
    const inn = this.tall ? 1 : 1.2, mx = ARENA.half - inn * max(0, 1 - abs(sx) * 1.6), mz = ARENA.half - inn * max(0, 1 - abs(cz) * 1.6); const give = (c, m) => { const s = abs(c) - m, cap = this.tall ? 1.3 : 9; return s <= 0 ? 0 : -Math.sign(c) * (s <= cap ? s : clamp(abs(c) - ARENA.half - .25, 0, cap)); }; this.v.set(give(x, mx) * (1 - step(.3, .62, abs(sx))), 0, give(z, mz) * (1 - step(.3, .62, abs(cz)))); if (snap) this.side.copy(this.v); else this.side.lerp(this.v, ease(6)); this.camPos.set(x + this.side.x, y, z + this.side.z);
    // 上下角度：年獸在畫面中間偏上（避開上方的時間和血量），自己在下方
    const L = D * k, hi = atan2(y - 1.3 - fat, L + al), lo = atan2(y - .9 - q.y * .8, L), tilt = to('tilt', max(hi + (lo - hi) * (this.tall ? .4 : .28), lo - .25), 10), f = clamp(al * .5, 1.5, 7); this.look.set(q.x + sx * f + this.side.x * .75, y - Math.tan(tilt) * (L + f), q.z + cz * f + this.side.z * .75); this.snap = false; this.apply();   // 對準的點跟著橫移：只移鏡頭的話，在牆邊轉身時畫面會比轉速上限多轉三成
  }
  /** 年獸鎖定：視角要對準的方向（弧度）；null＝不鎖，停在現在的方向 */
  aimTo(yaw) { this.aimYaw = Number.isFinite(yaw) ? yaw : null; if (this.aimYaw === null) this.aimV = 0; }
  /** 年獸滑螢幕轉視角：只轉左右 */
  spin(px) { this.camYaw = wrap(this.camYaw - px * LOOK.turn); }
  /** 年獸的鏡頭：方向只由玩家滑動決定，放開就停在那裡，不會自動轉回背後；開局面向院子中央 */
  chase(dt, o) {
    const a = o.a, p = o.group.position; let q = this.camPos, l = this.look; if (this.snap) this.camYaw = this.was = atan2(-p.x, -p.z);
    // 轉動時鏡頭繞著自己轉（位置跟著一起轉），滑很快也不會從身上穿過去
    // 鎖定：像彈簧一樣轉過去，速度連續、有上限（和一般人的鏡頭同一個算法）
    if (this.aimYaw !== null && !this.snap && dt > 0) { const T = LOCK.ease, w = 2 / T, x = w * dt, k = 1 / (1 + x + .48 * x * x + .235 * x * x * x), e = clamp(wrap(this.aimYaw - this.camYaw), -LOCK.turn * T, LOCK.turn * T), g = (this.aimV - w * e) * dt; this.aimV = (this.aimV - w * g) * k; this.camYaw = wrap(this.camYaw + e + (g - e) * k); }
    // q、l＝還沒往院內讓的鏡頭位置和對準點（讓的量另外算，見下面）。換成這種鏡頭的第一格從現在的畫面接過去
    if (this.snap || this.cam1 !== 'chase') { this.cb.copy(q); this.lb.copy(l); if (this.snap) this.side.set(0, 0, 0); else this.cb.sub(this.side); } this.cam1 = 'chase'; q = this.cb; l = this.lb;
    // 轉動時鏡頭繞著自己轉（位置跟著一起轉），滑很快也不會從身上穿過去
    const e = wrap(this.camYaw - this.was), es = sin(e), ec = cos(e); this.was = this.camYaw; if (e) for (const v of [q, l]) { const x = v.x - p.x, z = v.z - p.z; v.x = p.x + x * ec + z * es; v.z = p.z - x * es + z * ec; }
    // 變澎時鏡頭退後、抬高，毛球才不會擋住整個畫面
    const huge = clamp((o.k - 1) / 1.5, 0, 1), tiny = clamp((1 - o.k) * 2, 0, 1); this.fat = this.snap ? 0 : (this.fat || 0) + ((a.act === 'puff' && a.actT < 1.3 ? 1 + huge : huge * 1.25) - (this.fat || 0)) * (1 - Math.exp(-(a.act === 'puff' ? 18 : 4) * dt)); const fat = this.fat;
    const D = 6.6 * (this.tall ? 1.22 : 1) * (1 + fat * .5) * (1 - tiny * .16), H = 4.1 * (this.tall ? 1.25 : 1) * (1 - tiny * .16) + fat * 2.4, eye = 1.25 - (this.tall ? .3 : 0), sx = sin(this.camYaw), cz = cos(this.camYaw), lim = ARENA.half - .15;
    // 靠近院牆時先縮短、抬高；還不夠就退到牆外，並把擋住的那面房屋藏起來（hideWalls）
    // 鏡頭只超出牆一點點時不用縮（超出不到 1 公尺的部分慢慢算進來）：自己貼著牆、鏡頭和牆平行時，方向差一點點就會從「不用縮」跳到「縮到最短」，轉視角會頓一下
    let t = 1; const ax = clamp(p.x, -lim, lim), az = clamp(p.z, -lim, lim), bx = -sx * D, bz = -cz * D, cut = (c, b) => { const o = abs(c + b) - lim; if (o > 0 && c * b >= 0 && b) t = min(t, 1 + ((lim - abs(c)) / abs(b) - 1) * step(0, 1, o)); }; cut(ax, bx); cut(az, bz); t = clamp(t, .62, 1);
    this.dist += (t - this.dist) * (this.snap ? 1 : 1 - Math.exp(-(t < this.dist ? 16 : 4) * dt)); const k = min(t, this.dist), up = (1 - k) * 2.2 + this.over(p, bx * k, bz * k, dt); this.v.set(ax + bx * k, H + up, az + bz * k);
    const f = this.snap ? 1 : 1 - Math.exp(-14 * dt); q.lerp(this.v, f); pull(q, this.v, 3);   // 衝撞很快：鏡頭最多落後 3 公尺，朝鏡頭衝時才不會從身上穿過去
    // 沿著院牆走時鏡頭往院內讓，屋簷才不會佔掉半個畫面。讓的量慢慢變、對準的點也跟著橫移：以前是直接把鏡頭位置夾住、轉到某個角度突然放開，
    // 在牆邊轉視角時畫面會忽快忽慢、突然跳一下甚至倒轉。直式畫面窄，讓太多自己會被擠到畫面邊緣，所以最多讓 1.1 公尺；這樣還進不了院內就留在牆外
    const inn = this.tall ? 1 : 2.2, mx = ARENA.half - inn * max(0, 1 - abs(sx) * 1.6), mz = ARENA.half - inn * max(0, 1 - abs(cz) * 1.6), cap = this.tall ? 1.1 : 9, give = (c, m) => { const s = abs(c) - m; return s <= 0 ? 0 : -Math.sign(c) * (s <= cap ? s : cap + (clamp(abs(c) - ARENA.half - .25, 0, cap) - cap) * clamp(s - cap, 0, 1)); };   // 超過上限後的 1 公尺內慢慢換成「留在牆外」，不要一格跳過去
    this.v.set(give(this.v.x, mx) * (1 - step(.3, .62, abs(sx))), 0, give(this.v.z, mz) * (1 - step(.3, .62, abs(cz)))); if (this.snap) this.side.copy(this.v); else this.side.lerp(this.v, 1 - Math.exp(-6 * dt));
    const ah = 2.6 * k + .5 - (1 - k) * 2.4; this.v.set(p.x + sx * ah, eye - (1 - k) * .3, p.z + cz * ah); l.lerp(this.v, this.snap ? 1 : 1 - Math.exp(-16 * dt)); pull(l, this.v, 3);
    this.camPos.copy(q).add(this.side); this.look.copy(l).add(this.side); this.snap = false; this.apply(dt);
  }
  /** 中央香爐擋在鏡頭和角色之間時，把鏡頭抬高越過它 */
  over(p, bx, bz, dt) { this.lift = (this.lift || 0) + (this.block(p, bx, bz) * 1.7 - (this.lift || 0)) * (1 - Math.exp(-6 * dt)); return this.lift; }
  /** 從 p 往 (bx,bz) 這一段有沒有被香爐擋住 */
  block(p, bx, bz) { const n = Math.ceil(hypot(bx, bz) / .8); for (const b of ARENA.blocks) if ((b.h || 1) > 1.2) for (let i = 1; i <= n; i++) if (abs(p.x + bx * i / n - b.x) < b.hx && abs(p.z + bz * i / n - b.z) < b.hz) return 1; return 0; }
  /** 0 北 1 西 2 南 3 東：鏡頭到了那面房屋的簷下或外側就整面不畫 */
  hideWalls() { const S = this.map.userData.sides, O = this.map.userData.halo, p = this.camPos, L = ARENA.half - .05, h = [p.z < -L, p.x < -L, p.z > L, p.x > L]; for (let i = 0; i < 4; i++) { for (const m of S[i]) m.visible = !h[i]; O.on[i] = h[i] ? 0 : 1; } const up = p.y < 7.3; O.on[6] = up ? 1 : 0; for (const m of this.map.userData.high) m.visible = up; O.px.value = this.r.domElement.height * this.cam.projectionMatrix.elements[5] / 2; }
  apply() { this.hideWalls(); const s = this.fx.shake * this.fx.shake * .22; this.cam.position.copy(this.camPos); if (s > 0) { const t = this.fx.t * 60; this.cam.position.x += sin(t * 1.3) * s; this.cam.position.y += sin(t * 1.7) * s; } this.cam.lookAt(this.look); }
  /** 選單、旁觀、結算用的環繞鏡頭 */
  circle(dt, mode, me) {
    this.orbit += dt * (mode === 'result' ? .16 : .07); let cx = 0, cz = 0, r = 9.8, h = 3.6, ly = 1.6; const f = this.actors.get(me);
    if (mode === 'result' && f) { cx = clamp(f.group.position.x, -8, 8); cz = clamp(f.group.position.z, -8, 8); r = f.kind === 'nian' ? 5.4 * max(1, f.k * .8) : 4.3; h = 1.5; ly = 2.5; if (this.tall) { r *= 1.3; ly = 2.1; } } else if (mode === 'watch') { r = 11.5; h = 7.5; ly = .3; } else { r = this.tall ? 7.4 : 6.6; h = 1.9; ly = this.tall ? 2.4 : 1.7; cz = 4.6; }
    const a = mode === 'menu' ? sin(this.orbit * 1.5) * .5 : this.orbit, L = ARENA.half - .2; this.v.set(clamp(cx + sin(a) * r, -L, L), h, clamp(cz + cos(a) * r, -L, L)); const k = this.snap ? 1 : 1 - Math.exp(-3.5 * dt); this.camPos.lerp(this.v, k); this.look.lerp(this.v.set(cx, ly, cz), k); this.snap = false; this.apply();
  }
  render() { this.r.info.reset(); this.r.render(this.scene, this.cam); }
  /** 世界座標 → 螢幕像素；在鏡頭後面回傳 null。寬高用 resize 記下的，每格對 30 個名牌讀 innerWidth 會逼瀏覽器重排版面 */
  project(x, y, z) { this.v.set(x, y, z).project(this.cam); return this.v.z > 1 ? null : [(this.v.x * .5 + .5) * this.w, (-this.v.y * .5 + .5) * this.h]; }
}
