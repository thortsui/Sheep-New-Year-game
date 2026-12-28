// 方形四合院：四面房屋圍著院子。所有靜態物件依材質合併，整個場景只要十幾次繪製。
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { get, MAT } from './view_assets.js';
import { ARENA } from './config.js';

const GLOW = new T.Color('#ffb469');
const rnd = (s => () => (s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, (s >>> 0) / 4294967296))(20271);

export function buildMap() {
  const root = new T.Group(), H = ARENA.half, W = H + .95, by = {}, lamps = [];
  const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const mtx = (x, y, z, ry = 0, s = 1) => new T.Matrix4().compose(P.set(x, y, z), Q.setFromAxisAngle(up, ry), typeof s === 'number' ? S.set(s, s, s) : S.set(...s));
  let group = 4; // 0～3 四面房屋（鏡頭退到外面時整面隱藏）、4 院內、5 牆外樓閣
  const add = (mat, g) => (by[(mat === 'paper' || mat === 'cloth' ? 'paint' : mat) + '|' + group] ||= []).push(g);
  const put = (name, m, tint) => { const L = get(name); for (const k in L.geos) { const g = L.geos[k].clone().applyMatrix4(m); if (tint?.[k]) { const c = g.attributes.color, t = new T.Color(tint[k]); for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * t.r, c.getY(i) * t.g, c.getZ(i) * t.b); } add(k, g); } };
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
    // 簷下：木色橫樑、藍綠彩繪、金線
    box('paint', '#84643e', W * 2, .3, .2, at(0, 3.1, .5)); box('gold', '#e8a640', W * 2, .05, .24, at(0, 3.25, .5)); box('paint', '#1f6a62', W * 2, .55, .1, at(0, 3.25, .06)); box('gold', '#e8a640', W * 2, .05, .14, at(0, 3.02, .07));
    for (let i = -6; i <= 6; i++) box('paint', i % 2 ? '#d8c79c' : '#d98a34', .9, .26, .12, at(i * 2, 3.25, .07));
    roof(F, eave, eaveY, roofL, W);
    // 倒福與花盆
    for (const x of [-8, 8]) put('fu_sign', at(x, 1.25, .2, 0, 1.9));
    for (const x of [-2.75, 2.75, -11, 11]) put('kumquat', at(x, .1, .47, rnd() * 6, 1.75));
    if (s % 2 === 0) for (const x of [-4, 4]) put('stone_lion', at(x, .1, .42, 0, .62), { stone: '#fff0dc' });
    // 燈籠：簷下一排、門口一對大宮燈
    for (const x of [-11, -7, -3.4, 3.4, 7, 11]) lamps.push(at(x, 2.02, .8, rnd() * 6, 2.05)); for (const m of lamps.slice(-6)) put('lantern_round', m);
    for (const x of [-1.42, 1.42]) put('lantern_palace', at(x, 1.72, .62, .5, 2.2));
  }
  group = 4;
  // 四個角落斜拉的燈籠串
  const wire = []; for (let s = 0; s < 4; s++) {
    const R = new T.Matrix4().makeRotationY(s * Math.PI / 2), a = new T.Vector3(-eave - 1.6, 6, -3.2), b = new T.Vector3(-3.2, 6, -eave - 1.6);
    const pt = t => new T.Vector3().lerpVectors(a, b, t).add(new T.Vector3(0, 1.0 - Math.sin(t * Math.PI) * .75, 0)).applyMatrix4(R);
    for (let i = 0; i < 16; i++) wire.push(pt(i / 16), pt((i + 1) / 16)); for (let i = 1; i < 7; i++) { const p = pt(i / 7); const m = mtx(p.x, p.y - .8, p.z, i, 1.65); lamps.push(m); put('lantern_round', m); }
  }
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
  const LP = lamps.map(m => new T.Vector3().setFromMatrixPosition(m)).filter(p => p.y < 3), v = new T.Vector3(), near = [];
  root.userData.sides = [[], [], [], []];
  for (const key in by) {
    const [k, grp] = key.split('|'), g = mergeGeometries(by[key]); by[key].forEach(x => x.dispose()); const p = g.attributes.position, c = g.attributes.color;
    if (grp === '5') for (let i = 0; i < p.count; i++) c.setXYZ(i, c.getX(i) * .66, c.getY(i) * .66, c.getZ(i) * .74);
    else if (k !== 'glow' && k !== 'lamp') for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let e = 0; for (const L of LP) { const d = (v.x - L.x) ** 2 + (v.z - L.z) ** 2 + (v.y - L.y - .4) ** 2; if (d < 9) e += 1 / (1 + d * 1.6); } e = Math.min(1.5, e * 1.25); const ao = .62 + .38 * Math.min(1, v.y / .9 + .25); c.setXYZ(i, c.getX(i) * ao * (1 + e * GLOW.r), c.getY(i) * ao * (1 + e * GLOW.g), c.getZ(i) * ao * (1 + e * GLOW.b)); }
    const m = new T.Mesh(g, MAT[k]); m.name = 'map_' + key; m.matrixAutoUpdate = false; m.receiveShadow = grp < 5; root.add(m); if (grp < 4) root.userData.sides[grp].push(m);
  }
  // 院子外的地面：鏡頭退到牆外、房屋隱藏時才看得到
  const floor = ground(H, W, LP), far = new T.Mesh(new T.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: floor.children[0].material.map, color: '#8d8276' })), fp = far.geometry.attributes; for (let i = 0; i < 4; i++) fp.uv.setXY(i, (fp.position.getX(i) + fp.position.getZ(i)) * .29, (fp.position.getX(i) - fp.position.getZ(i)) * .29); far.name = 'map_far'; far.position.y = -.06; root.add(far);
  root.add(floor, sky());
  return root;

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
    const at = (...a) => F.clone().multiply(mtx(...a)), ry = Y(D), rz = z0 - D; box('wood', '#6e4a2c', W * 2, .1, .06, at(0, y0 - .06, z0 - .03)); box('wood', '#543a26', W * 2, .05, .85, at(0, y0 + .04, z0 - .42));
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
  const deco = document.createElement('canvas'); deco.width = deco.height = 512; const d = deco.getContext('2d'); d.translate(256, 256); d.lineWidth = 7; d.strokeStyle = 'rgba(232,186,120,.6)'; for (const r of [246, 226, 120]) { d.beginPath(); d.arc(0, 0, r, 0, 7); d.stroke(); } d.fillStyle = 'rgba(44,74,78,.6)'; d.beginPath(); d.arc(0, 0, 222, 0, 7); d.arc(0, 0, 124, 0, 7, true); d.fill(); d.fillStyle = 'rgba(232,186,120,.55)'; for (let i = 0; i < 12; i++) { d.save(); d.rotate(i * Math.PI / 6); d.beginPath(); d.ellipse(0, -173, 20, 40, 0, 0, 7); d.fill(); d.restore(); }
  const dt = new T.CanvasTexture(deco); dt.colorSpace = T.SRGBColorSpace; dt.anisotropy = 4; const dm = new T.Mesh(new T.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: dt, transparent: true, roughness: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); dm.position.y = .012; dm.receiveShadow = true; dm.renderOrder = -5; dm.name = 'map_deco'; out.add(dm);
  return out;
}

function sky() {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
void main(){vec3 n=normalize(d);float y=n.y;vec3 c=mix(vec3(1.,.55,.13),vec3(.5,.27,.1),smoothstep(-.02,.3,y));c=mix(c,vec3(.05,.12,.2),smoothstep(.12,.46,y));c=mix(c,vec3(.015,.03,.085),smoothstep(.5,1.,y));
vec3 L=normalize(vec3(.35,.42,-.84));float a=dot(n,L);c+=vec3(1.,.72,.42)*.2*pow(max(a,0.),12.);c=mix(c,vec3(1.,.9,.7),smoothstep(.9962,.997,a));
vec2 g=vec2(atan(n.x,n.z)*42.,y*60.);vec2 f=fract(g)-.5;float r=h(floor(g));c+=vec3(1.,.85,.65)*step(.965,r)*smoothstep(.16,.0,length(f))*smoothstep(.25,.6,y);gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}` });
  const s = new T.Mesh(new T.SphereGeometry(110, 24, 16), m); s.name = 'map_sky'; s.renderOrder = -10; s.frustumCulled = false; return s;
}
