// 方形四合院：四面房屋圍著院子，掛滿年節裝飾。所有靜態物件依材質合併，裝飾也併進去，不另外增加繪製次數。
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { get, MAT, flat } from './view_assets.js';
import { ARENA } from './config.js';

const GLOW = new T.Color('#ff9f5c');
/** 夕陽的方位只寫在這裡。disc＝天空畫的太陽，light＝打光的方向：同一個方位，光抬高一點，影子才不會長到蓋住半個院子 */
const sunAt = (deg, up) => { const a = deg * Math.PI / 180, e = up * Math.PI / 180; return new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
export const SUN = { disc: sunAt(-34, 13), light: sunAt(-34, 25) };
/** 天光與夕陽的顏色和強度。即時打光（view.js）和烤進頂點色的遠景、煙霧共用這一份 */
export const LIGHT = { sky: '#ffe4cc', ground: '#c48e62', hemi: 2.05, sun: '#ffad4e', power: 7.6 };
/** 把天光、夕陽和材質顏色直接算進頂點色，之後用 MAT.flat 畫，不必每格算光。只給不接收影子的東西用。
    spin＝會水平亂轉的東西：夕陽取轉一圈的平均，不然亮面會跟著轉 */
export function bake(g, mat, spin = false) {
  const c = g.attributes.color, n = g.attributes.normal, a = flat(mat), d = mat.isMeshBasicMaterial, sky = new T.Color(LIGHT.sky), gnd = new T.Color(LIGHT.ground), sun = new T.Color(LIGHT.sun), em = mat.emissive ? mat.emissive.clone().multiplyScalar(mat.emissiveIntensity) : new T.Color(0, 0, 0), L = SUN.light, l = new T.Color();
  for (let i = 0; i < c.count; i++) {
    if (d) l.setRGB(1, 1, 1); else {
      const x = n.getX(i), y = n.getY(i), z = n.getZ(i); let k = 0; if (spin) { const h = Math.hypot(x, z) * Math.hypot(L.x, L.z); for (let j = 0; j < 16; j++) k += Math.max(0, y * L.y + h * Math.cos(j * Math.PI / 8)) / 16; } else k = Math.max(0, x * L.x + y * L.y + z * L.z);
      l.copy(gnd).lerp(sky, .5 + .5 * y).multiplyScalar(LIGHT.hemi / Math.PI); const s = k * LIGHT.power / Math.PI; l.r += sun.r * s; l.g += sun.g * s; l.b += sun.b * s;
    }
    c.setXYZ(i, c.getX(i) * a.r * l.r + em.r, c.getY(i) * a.g * l.g + em.g, c.getZ(i) * a.b * l.b + em.b);
  }
  return g;
}
const rnd = (s => () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (s >>> 0) / 4294967296))(20271);

export function buildMap() {
  const root = new T.Group(), H = ARENA.half, W = H + .95, by = {}, lamps = [], glows = [], FLAG = ['#c4200f', '#e8a640', '#1f7a6c', '#f2e2bc', '#2f6fa8', '#d9662a'];
  const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const mtx = (x, y, z, ry = 0, s = 1) => new T.Matrix4().compose(P.set(x, y, z), Q.setFromAxisAngle(up, ry), typeof s === 'number' ? S.set(s, s, s) : S.set(...s));
  let group = 4; // 0～3 四面房屋（鏡頭退到外面時整面隱藏）、4 院內、5 牆外樓閣、6 跨院子的高空燈串（鏡頭升到那麼高時隱藏）
  const add = (mat, g) => (by[(mat === 'paper' || mat === 'cloth' ? 'paint' : mat) + '|' + group] ||= []).push(g);
  const put = (name, m, tint) => { const L = get(name); for (const k in L.geos) { const g = L.geos[k].clone(); g.boundingBox = g.boundingSphere = null; g.applyMatrix4(m);   /* 包圍盒合併後才用得到，先拿掉，applyMatrix4 就不會每放一次重算兩遍 */ if (tint?.[k]) { const c = g.attributes.color, t = new T.Color(tint[k]); for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * t.r, c.getY(i) * t.g, c.getZ(i) * t.b); } add(k, g); } };
  const box = (mat, col, w, h, d, m) => { const g = new T.BoxGeometry(w, h, d), n = g.attributes.position.count, c = new T.Color(col), a = new Float32Array(n * 3), uv = g.attributes.uv, p = g.attributes.position, nn = g.attributes.normal; for (let i = 0; i < n; i++) { a.set([c.r, c.g, c.b], i * 3); const y = Math.abs(nn.getY(i)) > .5; uv.setXY(i, (Math.abs(nn.getX(i)) > .5 ? p.getZ(i) : p.getX(i)) * .5, (y ? p.getZ(i) : p.getY(i)) * .5); } g.setAttribute('color', new T.BufferAttribute(a, 3)); add(mat, g.applyMatrix4(m)); };

  const plan = ['he_wall', 'he_win_glaze', 'he_screen', 'he_win_glaze', 'he_wall', 'he_screen', 'he_wall', 'he_screen', 'he_wall', 'he_win_glaze', 'he_screen', 'he_win_glaze', 'he_wall'];
  const eave = H + .2, eaveY = 3.2, roofL = W + 5;
  for (let s = 0; s < 4; s++) {
    group = s; // 每一面：本地座標 x 沿牆、z 朝院內為正，牆面在 z=0
    const F = new T.Matrix4().makeRotationY(s * Math.PI / 2).multiply(new T.Matrix4().makeTranslation(0, 0, -W)), at = (...a) => F.clone().multiply(mtx(...a));
    plan.forEach((n, i) => { put(n, at((i - 6) * 2, 0, 0)); if (/win|screen/.test(n)) box('glow', i % 3 ? '#d9772c' : '#c9601f', 1.8, 2.2, .02, at((i - 6) * 2, 1.35, -.09)); });
    for (const x of [-13.45, 13.45]) box('stone', '#9a8468', 1, 3, .24, at(x, 1.5, 0));
    put('couplets', at(0, .1, .22, 0, 1.08));
    for (const x of [-13.2, -9, -5, -1.75, 1.75, 5, 9, 13.2]) put('he_post', at(x, .1, .5, 0, [1, 1.04, 1]));
    // 台基：內緣就是可走範圍的邊
    box('stone', '#857562', W * 2, .1, .8, at(0, .05, .4)); box('stone', '#ab987c', W * 2, .13, .16, at(0, .065, .82));
    // 簷下：朱漆橫樑、藍綠彩繪、金線
    box('paint', '#a5281a', W * 2, .3, .2, at(0, 3.1, .5)); box('gold', '#e8a640', W * 2, .05, .24, at(0, 3.25, .5)); box('paint', '#1f6a62', W * 2, .55, .1, at(0, 3.25, .06)); box('gold', '#e8a640', W * 2, .05, .14, at(0, 3.02, .07));
    for (let i = -6; i <= 6; i++) box('paint', i % 2 ? '#c23a24' : '#d98a34', .9, .26, .12, at(i * 2, 3.25, .07));
    roof(F, eave, eaveY, roofL, W);
    // 倒福與花盆
    for (const x of [-8, 8]) put('fu_sign', at(x, 1.25, .2, 0, 1.9));
    for (const x of [-2.75, 2.75, -11, 11]) put('kumquat', at(x, .1, .47, rnd() * 6, 1.75));
    if (s % 2 === 0) for (const x of [-4, 4]) put('stone_lion', at(x, .1, .42, 0, .62), { stone: '#fff0dc' });
    // 燈籠：簷下一排、門口一對大宮燈
    for (const x of [-11, -7, -3.4, 3.4, 7, 11]) lamps.push(at(x, 2.02, .8, rnd() * 6, 2.05)); for (const m of lamps.slice(-6)) put('lantern_round', m);
    for (const x of [-1.42, 1.42]) put('lantern_palace', at(x, 1.72, .62, .5, 2.2));
    dress(at);
  }
  group = 4;
  // 四個角落斜拉的燈籠串
  const wire = []; for (let s = 0; s < 4; s++) {
    const R = new T.Matrix4().makeRotationY(s * Math.PI / 2), a = new T.Vector3(-eave - 1.6, 6, -3.2), b = new T.Vector3(-3.2, 6, -eave - 1.6);
    const pt = t => new T.Vector3().lerpVectors(a, b, t).add(new T.Vector3(0, 1.0 - Math.sin(t * Math.PI) * .75, 0)).applyMatrix4(R);
    for (let i = 0; i < 16; i++) wire.push(pt(i / 16), pt((i + 1) / 16)); for (let i = 1; i < 7; i++) { const p = pt(i / 7); const m = mtx(p.x, p.y - .8, p.z, i, 1.65); lamps.push(m); put('lantern_round', m); }
  }
  // 跨院子的高空燈串：比鏡頭高，只出現在畫面上緣和遠處，不會擋到人
  group = 6; for (const r of [0, Math.PI / 2]) for (const o of [-10, -5.5, 5.5, 10]) garland(new T.Matrix4().makeRotationY(r), [-W - 3.8, 9, o], [W + 3.8, 9, o], .85, 15, 1.15);
  group = 4;
  root.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(wire), new T.LineBasicMaterial({ color: '#2a2622' })));

  // 院內障礙物：位置與大小完全照 ARENA.blocks
  (ARENA.blocks || []).forEach((b, i) => {
    const w = b.hx * 2, d = b.hz * 2, at = (y, x = 0, z = 0, r = 0, k = 1) => mtx(b.x + x, y, b.z + z, r, k);
    if (b.kind === 'burner') { box('stone', '#9c8a72', w, .3, d, at(.15)); box('stone', '#cbb491', w - .3, .16, d - .3, at(.38)); box('gold', '#d99434', w - .24, .05, d - .24, at(.32)); put('censer', at(.46, 0, 0, 0, .84)); }
    else if (b.kind === 'bench') {
      box('stone', '#c0a888', w, .14, d, at(.73)); box('stone', '#dcc6a2', w - .1, .03, d - .1, at(.81)); for (const s of [-1, 1]) box('stone', '#8f7c66', w * .7, .66, .3, at(.33, 0, s * d * .34)); box('stone', '#84725e', .16, .3, d * .62, at(.4));
      put('firework_box', at(.82, 0, -.85, .3, 2.1)); put('firework_box', at(.82, .05, .75, 2.2, 1.8)); put('cracker_string', new T.Matrix4().makeTranslation(b.x + .1, .9, b.z - .3).multiply(new T.Matrix4().makeRotationX(Math.PI / 2))); for (let k = 0; k < 3; k++) put('cracker', at(.82, -.25 + k * .2, .2 + (k % 2) * .12, k, 1.5));
    } else {
      const e = .22, h = .5; for (const s of [-1, 1]) { box('stone', '#94836c', w, h, e, at(h / 2, 0, s * (b.hz - e / 2))); box('stone', '#94836c', e, h, d - e * 2, at(h / 2, s * (b.hx - e / 2), 0)); box('stone', '#d2be9c', w, .07, e + .02, at(h, 0, s * (b.hz - e / 2))); box('stone', '#d2be9c', e + .02, .07, d - e * 2, at(h, s * (b.hx - e / 2), 0)); }
      box('stone', '#44362a', w - e, .3, d - e, at(.24)); put('kumquat', at(.12, 0, 0, i, [2.6, .98, 2.6])); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .78; put('kumquat', at(.12, Math.cos(a) * .66, Math.sin(a) * .66, k, [1.7, .72, 1.7])); }
    }
  });

  // 牆外的樓閣剪影
  group = 5; put('bg_guanyin', mtx(0, -.5, -34, 0, 1.75)); put('bg_shizi', mtx(-33, -.5, -12, 1.1, 1.5)); put('bg_gulou', mtx(32, -.5, -8, -1.2, 1.45)); put('bg_shizi', mtx(12, -.5, 34, 3.3, 1.45)); put('bg_guanyin', mtx(-24, -.5, 30, 2.4, 1.3));

  // 燈籠的暖光直接烤進頂點色，不用點光源
  const LP = lamps.map(m => new T.Vector3().setFromMatrixPosition(m)).filter(p => p.y < 3), v = new T.Vector3(), fars = {};
  // 每個頂點只看附近的燈籠：燈光只照 3 公尺，所以先把燈籠依位置分格（格子比 3 公尺大一點），每格記下自己和相鄰格的燈籠，順序和 LP 一樣，算出來的顏色和逐一比對全部燈籠完全相同
  const CELL = 3.05, cells = new Map(), none = [], cell = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), near = (x, z) => cells.get(cell(x, z)) || none;
  LP.forEach(L => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const key = cell(L.x + i * CELL, L.z + j * CELL), l = cells.get(key); if (l) l.push(L); else cells.set(key, [L]); } });
  root.userData.sides = [[], [], [], []]; root.userData.high = [];
  for (const key in by) {
    const [k, grp] = key.split('|'), g = mergeGeometries(by[key]); by[key].forEach(x => x.dispose()); const p = g.attributes.position, c = g.attributes.color;
    if (grp === '5') for (let i = 0; i < p.count; i++) c.setXYZ(i, c.getX(i) * 1.15, c.getY(i) * 1.1, c.getZ(i) * 1.1);
    else if (k !== 'glow' && k !== 'lamp' && grp !== '6') for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let e = 0; for (const L of near(v.x, v.z)) { const d = (v.x - L.x) ** 2 + (v.z - L.z) ** 2 + (v.y - L.y - .4) ** 2; if (d < 9) e += 1 / (1 + d * 1.6); } e = Math.min(1.5, e * 1.25); const ao = .62 + .38 * Math.min(1, v.y / .9 + .25); c.setXYZ(i, c.getX(i) * ao * (1 + e * GLOW.r), c.getY(i) * ao * (1 + e * GLOW.g), c.getZ(i) * ao * (1 + e * GLOW.b)); }
    if (grp > 4) { bake(g, MAT[k]); g.deleteAttribute('normal'); g.deleteAttribute('uv'); (fars[grp] ||= []).push(g); continue; }
    const m = new T.Mesh(g, MAT[k]); m.name = 'map_' + key; m.matrixAutoUpdate = false; m.receiveShadow = true; root.add(m); if (grp < 4) root.userData.sides[grp].push(m);
  }
  // 牆外樓閣和高空燈串：光已經烤進頂點色，各合成一個物件畫完
  for (const grp in fars) { const m = new T.Mesh(mergeGeometries(fars[grp]), MAT.flat); fars[grp].forEach(g => g.dispose()); m.name = 'map_flat|' + grp; m.matrixAutoUpdate = false; root.add(m); if (grp === '6') root.userData.high.push(m); }
  // 院子外的地面：鏡頭退到牆外、房屋隱藏時才看得到
  const floor = ground(H, W, LP), far = new T.Mesh(new T.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: floor.children[0].material.map, color: '#8d8276' })), fp = far.geometry.attributes; for (let i = 0; i < 4; i++) fp.uv.setXY(i, (fp.position.getX(i) + fp.position.getZ(i)) * .29, (fp.position.getX(i) - fp.position.getZ(i)) * .29); far.name = 'map_far'; far.position.y = -.06; root.add(far);
  root.add(floor, sky(), halos(), casters());
  return root;

  /** 香爐、花圃、石桌的影子：一個看不見的簡化外形，只畫進陰影圖。比實物小一圈，才不會在實物上留下黑斑 */
  function casters() {
    const L = [], bx = (w, h, d, x, y, z) => L.push(new T.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed()), ball = (r, k, x, y, z) => L.push(new T.IcosahedronGeometry(r, 1).scale(1, k, 1).translate(x, y, z));
    for (const b of ARENA.blocks) { const w = b.hx * 2 - .12, d = b.hz * 2 - .12; if (b.kind === 'burner') { bx(w, .36, d, b.x, .18, b.z); ball(.5, .8, b.x, 1.05, b.z); bx(1.3, .1, .16, b.x, 1.4, b.z); } else if (b.kind === 'bench') { bx(w, .1, d, b.x, .72, b.z); for (const s of [-1, 1]) bx(w * .65, .66, .26, b.x, .33, b.z + s * d * .34); } else { bx(w, .44, d, b.x, .22, b.z); ball(.7, .5, b.x, .5, b.z); } }
    const m = new T.Mesh(mergeGeometries(L.map(g => { g.deleteAttribute('uv'); return g; })), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.name = 'map_caster'; m.castShadow = true; m.matrixAutoUpdate = false; return m;
  }
  /** 上色後放進合併清單 */
  function tint(mat, g, col, m) { const n = g.attributes.position.count, c = new T.Color(col), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); add(mat, g.applyMatrix4(m)); }
  /** 兩面都看得到的薄片：q＝四邊形或三角形的頂點 */
  function sheet(col, q, m, mat = 'paint') {
    const n = q.length, p = [...q, ...q].flat(), a = new T.Vector3(...q[1]).sub(new T.Vector3(...q[0])).cross(new T.Vector3(...q[2]).sub(new T.Vector3(...q[0]))).normalize(), g = new T.BufferGeometry(), I = n === 4 ? [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6] : [0, 1, 2, 3, 5, 4];
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => i < n ? [a.x, a.y, a.z] : [-a.x, -a.y, -a.z]).flat(), 3)); g.setAttribute('uv', new T.Float32BufferAttribute([...q, ...q].flatMap(v => [v[0], v[1]]), 2)); g.setIndex(I); tint(mat, g, col, m);
  }
  /** 遠處用的簡單燈籠，約 110 個三角形 */
  function lamp(m) {
    const s = new T.SphereGeometry(.3, 8, 5).scale(1, .82, 1), p = s.attributes.position, c = new Float32Array(p.count * 3), a = new T.Color('#d81408'), b = new T.Color('#ff5a1c'), t = new T.Color(); for (let i = 0; i < p.count; i++) { t.copy(a).lerp(b, Math.max(0, 1 - Math.abs(p.getY(i) + .06) * 5)); c.set([t.r, t.g, t.b], i * 3); } s.setAttribute('color', new T.BufferAttribute(c, 3)); add('lamp', s.applyMatrix4(m));
    for (const y of [-.25, .25]) tint('gold', new T.CylinderGeometry(.12, .12, .06, 6, 1).translate(0, y, 0), '#e8a640', m); tint('gold', new T.ConeGeometry(.05, .3, 4, 1, true).translate(0, -.42, 0), '#e8a640', m); glows.push([new T.Vector3().setFromMatrixPosition(m), group]);
  }
  /** 一條繩子掛 n 格：燈籠和彩旗交錯 */
  function garland(F, a, b, sag, n, k, every = 2) {
    const A = new T.Vector3(...a), B = new T.Vector3(...b), pt = t => new T.Vector3().lerpVectors(A, B, t).add(new T.Vector3(0, -Math.sin(t * Math.PI) * sag, 0)), yaw = Math.atan2(-(B.z - A.z), B.x - A.x), put1 = (p, r = yaw) => F.clone().multiply(mtx(p.x, p.y, p.z, r)), L = A.distanceTo(B) / n;
    for (let i = 0; i < n; i++) {
      const p = pt(i / n), q = pt((i + 1) / n), d = q.y - p.y; sheet('#3a1a14', [[0, 0, 0], [L, d, 0], [L, d + .035, 0], [0, .035, 0]], put1(p)); if (i && i % every === 0) lamp(F.clone().multiply(mtx(p.x, p.y - .34 * k, p.z, i, k)));
      for (let j = 1; j < 4; j++) { const x = L * j / 4, w = .15 * k, y = d * j / 4; sheet(FLAG[(i * 3 + j) % FLAG.length], [[x - w, y, 0], [x, y - .42 * k, .03], [x + w, y, 0]], put1(p)); }
    }
  }
  /** 一面房屋的年節裝飾：簷前燈串、紅綵帶、金錢吊飾、鞭炮串、屋脊旗子 */
  function dress(at) {
    const F = at(0, 0, 0), posts = [-13.2, -9, -5, -1.75, 1.75, 5, 9, 13.2];
    garland(F, [-12.6, 4.75, 1.02], [0, 4.75, 1.02], .5, 10, 1.05); garland(F, [0, 4.75, 1.02], [12.6, 4.75, 1.02], .5, 10, 1.05);
    for (let i = 0; i < 7; i++) {
      const a = posts[i], b = posts[i + 1], N = 8, y = t => 2.98 - Math.sin(t * Math.PI) * .34, h = t => .2 + Math.sin(t * Math.PI) * .12; if (i !== 3) for (let j = 0; j < N; j++) { const t = j / N, u = (j + 1) / N, x = a + (b - a) * t, w = a + (b - a) * u, z = .7 + (j % 2) * .04, z1 = .7 + ((j + 1) % 2) * .04; sheet('#ac1c0f', [[x, y(t) - h(t), z], [w, y(u) - h(u), z1], [w, y(u), z1], [x, y(t), z]], F); sheet('#f0b440', [[x, y(t) - h(t) - .05, z], [w, y(u) - h(u) - .05, z1], [w, y(u) - h(u), z1], [x, y(t) - h(t), z]], F, 'gold'); }
      if (i !== 3) { const x = (a + b) / 2 + (i % 2 ? .55 : -.55), m = at(x, 2.42, .74); tint('gold', new T.TorusGeometry(.12, .045, 4, 10), '#f0b440', m); tint('gold', new T.BoxGeometry(.02, .3, .02).translate(0, .3, 0), '#f0b440', m); sheet('#c4200f', [[-.05, -.42, 0], [.05, -.42, 0], [.03, -.14, 0], [-.03, -.14, 0]], m); }
    }
    for (const x of posts) { tint('paint', new T.SphereGeometry(.17, 8, 5).scale(1, 1, .5), '#c4200f', at(x, 2.95, .74)); tint('gold', new T.SphereGeometry(.07, 6, 4), '#f0b440', at(x, 2.95, .82)); }
    for (const x of [-9, -1.75, 1.75, 9]) for (let i = 0; i < 22; i++) { const s = i % 2 ? 1 : -1, m = at(x + s * .06, 2.66 - i * .062, .75 + (i % 3) * .03).multiply(new T.Matrix4().makeRotationZ(s * .75)); tint('paint', new T.CylinderGeometry(.038, .038, .17, 5, 1), i % 6 === 5 ? '#e8a640' : '#d21a10', m); }
    for (let i = -3; i <= 3; i++) { const m = at(i * 4.2, 6.9, -3.45); box('wood', '#5a3a26', .05, 1.5, .05, m.clone().multiply(mtx(0, .5, 0))); sheet(i % 2 ? '#e8a640' : '#c4200f', [[.03, .55, 0], [.95, .82, .12], [.03, 1.2, 0]], m); }
  }
  /** 燈籠的光暈：全部燈籠一次畫完；房屋隱藏時跟著隱藏 */
  function halos() {
    for (const m of lamps) { const p = new T.Vector3(0, .17, 0).applyMatrix4(m), s = [0, 1, 2, 3].find(i => { const a = [-p.z, -p.x, p.z, p.x][i]; return p.y < 3 && a > W - 1.2; }); glows.push([p, s ?? 4]); }
    const on = new Float32Array(7).fill(1), g = new T.BufferGeometry().setFromPoints(glows.map(q => q[0])); g.setAttribute('grp', new T.Float32BufferAttribute(glows.map(q => q[1]), 1));
    const px = { value: 1 }, o = new T.Points(g, new T.ShaderMaterial({ uniforms: { on: { value: on }, px }, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'uniform float on[7],px;attribute float grp;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=on[int(grp+.5)]*min(1.7*px/-m.z,px*.4);if(on[int(grp+.5)]<.5)gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: 'void main(){float d=1.-smoothstep(0.,1.,length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(1.,.2,.03,d*d*.62);\n#include <colorspace_fragment>\n}' }));
    o.name = 'map_halo'; o.frustumCulled = false; o.renderOrder = 1; root.userData.halo = { on, px }; return o;
  }

  function roof(F, eave, y0, L, W) {
    const n = 5, D = 4.4, pos = [], nor = [], col = [], uv = [], idx = [], step = .34, N = Math.floor(L * 2 / step), prof = [[-.17, 0], [-.085, .0], [-.045, .085], [.045, .085], [.085, 0], [.17, 0]], z0 = W - eave;
    const Y = d => y0 + d * .46 + d * d * .05, c = new T.Color(), v = new T.Vector3();
    for (let i = 0; i <= N; i++) {
      const x = -L + i * step, base = pos.length / 3, sh = .82 + rnd() * .3;
      for (let k = 0; k <= n; k++) { const d = D * k / n; prof.forEach(([a, h], j) => { v.set(x + a, Y(d) + h, z0 - d).applyMatrix4(F); pos.push(v.x, v.y, v.z); c.set(h > .03 ? '#85807a' : '#4a4744').multiplyScalar(sh * (k % 2 ? .93 : 1.05)); col.push(c.r, c.g, c.b); uv.push((x + a) * .6, d * .6); }); }
      const J = prof.length; for (let k = 0; k < n; k++) for (let j = 0; j < J - 1; j++) { const a = base + k * J + j; idx.push(a, a + 1, a + J, a + 1, a + J + 1, a + J); }
      const g = new T.CircleGeometry(.105, 7), q = g.attributes.position.count, w = new Float32Array(q * 3); c.set('#e2a13c'); for (let j = 0; j < q; j++) w.set([c.r, c.g, c.b], j * 3); g.setAttribute('color', new T.BufferAttribute(w, 3)); if (Math.abs(x) < W) add('gold', g.applyMatrix4(F.clone().multiply(new T.Matrix4().makeTranslation(x, y0 + .02, z0 + .02))));
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); add('paint', g);
    // 簷口底板、正脊與翹起的脊端
    const at = (...a) => F.clone().multiply(mtx(...a)), ry = Y(D), rz = z0 - D; box('wood', '#7c2a1c', W * 2, .1, .06, at(0, y0 - .06, z0 - .03)); box('wood', '#5a221a', W * 2, .05, .85, at(0, y0 + .04, z0 - .42));
    box('paint', '#6a655f', L * 2, .46, .3, at(0, ry + .2, rz)); box('gold', '#e8a640', L * 2, .09, .38, at(0, ry + .45, rz)); for (let i = -5; i <= 5; i++) box('gold', '#d99434', .5, .2, .34, at(i * 2.6, ry + .2, rz));
  }
}

function ground(H, W, lamps) {
  // 斜鋪暖灰石磚：一張可重複的貼圖；燈光另外用低解析的光照貼圖
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#463c33'; g.fillRect(0, 0, 512, 512); const n = 4, s = 512 / n, cols = ['#8f8475', '#867b6d', '#9a8e7c', '#7e7469', '#938878', '#a09482'];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = cols[(x * 7 + y * 5 + x * y * 3) % 6]; g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6); g.fillStyle = 'rgba(255,205,150,.13)'; g.fillRect(x * s + 3, y * s + 3, s - 6, 5); g.fillStyle = 'rgba(30,22,16,.18)'; g.fillRect(x * s + 3, y * s + s - 9, s - 6, 6); for (let k = 0; k < 26; k++) { g.fillStyle = k % 2 ? 'rgba(255,190,140,.09)' : 'rgba(40,30,22,.12)'; g.beginPath(); g.arc(x * s + 8 + rnd() * (s - 16), y * s + 8 + rnd() * (s - 16), 1 + rnd() * 5, 0, 7); g.fill(); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
  const N = 256, k = document.createElement('canvas'); k.width = k.height = N; const q = k.getContext('2d'); q.fillStyle = '#1e1a17'; q.fillRect(0, 0, N, N); q.globalCompositeOperation = 'lighter'; const X = v => (v / (W * 2) + .5) * N;
  const spot = (x, z, r, a) => { const d = q.createRadialGradient(X(x), X(z), 0, X(x), X(z), r / (W * 2) * N); d.addColorStop(0, `rgba(255,200,140,${a})`); d.addColorStop(1, 'rgba(255,190,120,0)'); q.fillStyle = d; q.fillRect(0, 0, N, N); }; for (const p of lamps) spot(p.x, p.z, 4.2, .42); spot(0, 0, 11, .3);
  const lm = new T.CanvasTexture(k); lm.channel = 1; lm.flipY = false; lm.colorSpace = T.SRGBColorSpace;
  const geo = new T.PlaneGeometry(W * 2, W * 2).rotateX(-Math.PI / 2), p = geo.attributes.position, u0 = new Float32Array(p.count * 2), u1 = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); u0.set([(x + z) * .29, (x - z) * .29], i * 2); u1.set([x / (W * 2) + .5, z / (W * 2) + .5], i * 2); } geo.setAttribute('uv', new T.BufferAttribute(u0, 2)); geo.setAttribute('uv1', new T.BufferAttribute(u1, 2));
  const m = new T.Mesh(geo, new T.MeshStandardMaterial({ map: t, roughness: .9, lightMap: lm, lightMapIntensity: 1.5 })); m.receiveShadow = true; m.name = 'map_ground';
  const out = new T.Group(); out.add(m);
  // 邊界石條與中央團花
  const deco = document.createElement('canvas'); deco.width = deco.height = 512; const d = deco.getContext('2d'); d.translate(256, 256); d.lineWidth = 7; d.strokeStyle = 'rgba(232,186,120,.6)'; for (const r of [246, 226, 120]) { d.beginPath(); d.arc(0, 0, r, 0, 7); d.stroke(); } d.fillStyle = 'rgba(44,74,78,.6)'; d.beginPath(); d.arc(0, 0, 222, 0, 7); d.arc(0, 0, 124, 0, 7, true); d.fill(); d.lineWidth = 5; d.strokeStyle = 'rgba(176,52,34,.75)'; for (const r of [236, 132]) { d.beginPath(); d.arc(0, 0, r, 0, 7); d.stroke(); } d.fillStyle = 'rgba(240,190,96,.7)'; for (let i = 0; i < 12; i++) { d.save(); d.rotate(i * Math.PI / 6); d.beginPath(); d.ellipse(0, -173, 20, 40, 0, 0, 7); d.fill(); d.restore(); }
  const dt = new T.CanvasTexture(deco); dt.colorSpace = T.SRGBColorSpace; dt.anisotropy = 4; const dm = new T.Mesh(new T.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: dt, transparent: true, roughness: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); dm.position.y = .012; dm.receiveShadow = true; dm.renderOrder = -5; dm.name = 'map_deco'; out.add(dm);
  return out;
}

/** 天空由下往上：金黃→橘粉→淡藍紫；夕陽低掛在屋頂上方，薄雲朝太陽那邊被照亮 */
function sky() {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { L: { value: SUN.disc } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 L;varying vec3 d;
void main(){vec3 n=normalize(d);float y=n.y,a=max(dot(n,L),0.),w=.5+.5*dot(normalize(n.xz),normalize(L.xz));
vec3 c=mix(vec3(1.,.56,.13),vec3(.97,.34,.14),smoothstep(.08,.34,y));c=mix(c,vec3(.76,.28,.32),smoothstep(.26,.52,y));c=mix(c,vec3(.31,.28,.58),smoothstep(.42,.78,y));c=mix(c,vec3(.16,.21,.52),smoothstep(.68,1.,y));c*=mix(.86,1.04,w);
vec2 q=n.xz/(y+.22);float s=sin(q.x*2.1+sin(q.y*1.7+1.)*1.3)*.5+sin(q.y*4.3+q.x*1.3+sin(q.x*3.1)*.9)*.35+sin(q.x*7.7-q.y*6.1+sin(q.y*5.)*1.1)*.15,k=smoothstep(.12,.75,s)*smoothstep(.03,.2,y)*smoothstep(1.,.5,y);
c=mix(c,mix(vec3(.9,.4,.36),vec3(1.,.66,.24),w*w),k*.55);
c=mix(c,vec3(1.,.58,.1),.6*pow(a,14.));c=mix(c,vec3(1.,.8,.3),.75*pow(a,150.));c=mix(c,vec3(1.,.98,.84),smoothstep(.9972,.9979,a));gl_FragColor=vec4(min(c,1.),1.);
#include <colorspace_fragment>
}` });
  const s = new T.Mesh(new T.SphereGeometry(110, 24, 16), m); s.name = 'map_sky'; s.renderOrder = -10; s.frustumCulled = false; return s;
}
