// 模型與共用材質。glb 是 tools/view/bake.mjs 做的輕量版，只帶頂點色；細節貼圖全部共用，才能合併繪製。
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BASE = new URL('../', import.meta.url).href;
export const url = p => BASE + p;
/** 四種人物；session 給的 skin 是 0～3 的編號，也接受檔名 */
export const SKINS = ['hero_class_rocket_1', 'people_villager_firework', 'hero_class_lion_2', 'newyear_tw_beehiveman'];
const LITE = [...SKINS, 'nian_sheep', 'wool_ball', 'cracker', 'cracker_string', 'firework_box', 'fx_fw_heart', 'fx_fw_palm', 'fx_fw_peony', 'fx_fw_ring', 'fx_fw_willow', 'fx_fw_burst'];
const MAP = ['he_wall', 'he_win_glaze', 'he_screen', 'he_post', 'couplets', 'lantern_round', 'lantern_palace', 'stone_lion', 'kumquat', 'fu_sign', 'censer', 'bg_guanyin', 'bg_shizi', 'bg_gulou'];

/* lite/rocket.glb 和 map/he_door.glb 沒有任何地方用到（沖天炮是 fx.js 用程式做的），所以不載入；檔案留著，重建腳本照舊 */
const lib = new Map(); export const MAT = {}, TEX = {};

function materials() {
  const S = (o, n, c, ns = .5) => { const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0, ...o }); if (n) { m.normalMap = TEX[n]; m.normalScale.set(ns, ns); m.nmap = TEX[n]; } if (c) m.map = TEX[c]; return m; };
  MAT.stone = S({ roughness: .92 }, 'stone', 'stonec', .38); MAT.wood = S({ roughness: .78 }, 'wood', 'woodc', .6); MAT.paint = S({ roughness: .65 }, 'clay', null, .4);
  MAT.paper = S({ roughness: .9 }, 'paper', null, .4); MAT.cloth = S({ roughness: .95 }, 'cloth', null, .6); MAT.gloss = S({ roughness: .35 }, 'clay', null, .25);
  MAT.gold = S({ roughness: .38, metalness: .25, emissive: '#5a3208', emissiveIntensity: .5 }, 'clay', null, .3);
  MAT.glow = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(1.5, 1.15, .8) }); MAT.lamp = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(1.3, 1, .8) });
  MAT.body = S({ roughness: .8 }, 'cloth', null, .55); MAT.wool = S({ roughness: .95 }, 'knit', null, .8); MAT.horn = S({ roughness: .7 }, 'fur', null, .5); MAT.prop = S({ roughness: .7 }, 'paper', null, .35);
  MAT.flat = new T.MeshBasicMaterial({ vertexColors: true }); MAT.fx = new T.MeshBasicMaterial({ vertexColors: true });
}
/** 烤光用：材質本身的顏色乘上底圖的平均色（遠看看不出底圖的紋路） */
export function flat(m) {
  const c = m.color.clone().multiplyScalar(1 - (m.metalness || 0)); if (!m.map) return c; const old = flats.get(m.map); if (old) return c.multiply(old);   // 同一張底圖只讀一次：從畫布讀回像素很慢，烤遠景時每塊幾何都會問一次
  const k = document.createElement('canvas'), N = k.width = k.height = 32, x = k.getContext('2d'); x.drawImage(m.map.image, 0, 0, N, N); const d = x.getImageData(0, 0, N, N).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) s[j] += s2l(d[i + j] / 255) / (N * N); const avg = new T.Color(...s); flats.set(m.map, avg); return c.multiply(avg);
}
const flats = new WeakMap();
/** 低畫質時拿掉法線貼圖 */
export function setDetail(on) { for (const m of [...Object.values(MAT), ...faceMats]) if (m.nmap) { const v = on ? m.nmap : null; if (m.normalMap !== v) { m.normalMap = v; m.needsUpdate = true; } } }
const faceMats = [];

/* 換色：模型的紅色頂點載入時調整。房屋、燈籠、春聯是喜氣的紅，但比鞭炮深；人物、年獸、煙火盒換成別的顏色，才襯得出鞭炮和沖天炮。模型檔不動，lite 與完整版、重建腳本都不受影響。
   每條規則 [色相起, 色相迄, 最低飽和, 新色相, 飽和倍率, 明度倍率]，角度制、紅色跨 0 所以起點用負數；依序比對，中了就停。
   RED 的鍵是「模型」或「模型/材質」，沒列到的用 '*'；null＝不換 */
const red = (h, s = 1, v = 1) => [-40, 21, .38, h, s, v], LACQ = [[-40, 32, .38, 4, 1.2, 1.12]], TAN = [[-40, 32, .3, 38, .5, 1.15]], AMBER = [red(37, 1, 1.08)];
const RED = {
  '*': LACQ, cracker: [[-40, 21, .38, -3, 1.3, 1.18]], cracker_string: [[-40, 21, .38, -3, 1.3, 1.25]],
  // 人物：少年橘色滾邊、煙火師藍綠上衣、舞獅武師橘背心、蜂炮金黃安全帽；臉和皮膚不動
  'hero_class_rocket_1/face': null, 'people_villager_firework/face': null, 'hero_class_lion_2/face': null, 'newyear_tw_beehiveman/face': null,
  hero_class_rocket_1: [red(30)], people_villager_firework: [red(190, .85, .95)], hero_class_lion_2: [red(28, 1.15, 1.45)], newyear_tw_beehiveman: [red(43, .95, 1.1)],
  // 年獸羊：火焰毛和臉上的紋換成橘金；臉和腿調白，角和蹄維持金色。羊毛另外用 WOOLY 染紅
  nian_sheep: [red(29, 1.05, 1.15), [21, 62, .45, 42, 1.05, 1.08], [15, 62, .1, 38, .4, 1.06]], wool_ball: AMBER, firework_box: [[-40, -9, .3, 36, 1.2, 1.1], red(186, .8, .95)], rocket: AMBER,
  // 四合院：牆裙土灰；門窗柱子（'*'）朱漆、燈籠亮紅、春聯和福字紅底金字
  'he_wall/stone': TAN, 'he_door/stone': TAN, 'he_screen/stone': TAN, 'he_win_glaze/stone': TAN,
  'couplets/paper': [red(2, 1.2, 1.05), [21, 65, .3, 45, .85, 1.9]], 'fu_sign/cloth': [red(2, 1.2, 1.1)], 'fu_sign/gold': [[0, 65, .2, 45, .85, 1.9]],
  'lantern_round/lamp': [red(1, 1.3, 1.1)], 'lantern_round/gold': null, 'lantern_palace/lamp': null, 'censer/paint': null, 'kumquat/gloss': null,
};
const s2l = v => v < .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, l2s = v => v < .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
/** 大紅羊毛：模型裡米白色的毛（飽和度低）換成大紅，暗部也留住亮度才不會糊成黑色；金色渦紋和火焰毛飽和度高，不受影響 */
const WOOLY = /^(nian_sheep|wool_ball)\/wool$/, wooly = x => { const v = .2 + .66 * x; return [v, v * .05, v * .09]; };
function recolor(name, geos) {
  for (const k in geos) {
    const id = name + '/' + k, rules = id in RED ? RED[id] : name in RED ? RED[name] : RED['*'], c = geos[k].attributes.color.array, wool = WOOLY.test(id); if (!rules) continue;
    for (let i = 0; i < c.length; i += 3) {
      const r = l2s(c[i]), g = l2s(c[i + 1]), b = l2s(c[i + 2]), x = Math.max(r, g, b), d = x - Math.min(r, g, b); if (wool && x > .12 && d < x * .36) { wooly(x).forEach((v, j) => { c[i + j] = s2l(v); }); continue; } if (d < .02) continue;
      let h = 60 * (x === r ? (g - b) / d : x === g ? 2 + (b - r) / d : 4 + (r - g) / d); if (h > 180) h -= 360; const s = d / x, q = rules.find(q => h >= q[0] && h < q[1] && s >= q[2]); if (!q) continue;
      const S = Math.min(1, s * q[4]), V = Math.min(1, x * q[5]); for (let j = 0; j < 3; j++) { const t = ((q[3] + 360) / 60 + [5, 3, 1][j]) % 6; c[i + j] = s2l(V - V * S * Math.max(0, Math.min(t, 4 - t, 1))); }
    }
  }
}

const F32 = (a, n) => { if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && a.itemSize === n && a.array.length === a.count * n) return new T.BufferAttribute(new Float32Array(a.array), n);   /* 本來就是同樣排列的 32 位元浮點數：整塊複製，數值一模一樣 */ const o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) o[i * n + k] = a.getComponent(i, k); return new T.BufferAttribute(o, n); };
/** 同材質名稱的幾何合成一塊，屬性型別統一 */
function collect(gltf) {
  const by = {}; gltf.scene.updateMatrixWorld(true); let bones = null, face = null, skinned = null;
  gltf.scene.traverse(o => {
    if (!o.isMesh) return; const g = new T.BufferGeometry(), s = o.geometry, n = o.material.name;
    g.setAttribute('position', F32(s.attributes.position, 3)); g.setAttribute('normal', F32(s.attributes.normal, 3));
    g.setAttribute('uv', s.attributes.uv ? F32(s.attributes.uv, 2) : new T.BufferAttribute(new Float32Array(s.attributes.position.count * 2), 2));
    g.setAttribute('color', s.attributes.color ? F32(s.attributes.color, 3) : new T.BufferAttribute(new Float32Array(s.attributes.position.count * 3).fill(1), 3));
    if (o.isSkinnedMesh) { const j = s.attributes.skinIndex; g.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(F32(j, 4).array), 4)); g.setAttribute('skinWeight', F32(s.attributes.skinWeight, 4)); skinned = o; }
    else g.applyMatrix4(o.matrixWorld);
    g.setIndex(s.index); if (o.material.map) face = o.material; (by[n] ||= []).push(g);
  });
  const geos = {}; for (const n in by) { geos[n] = by[n].length > 1 ? mergeGeometries(by[n]) : by[n][0]; geos[n].computeBoundingBox(); geos[n].computeBoundingSphere(); }
  return { geos, scene: gltf.scene, skinned, face };
}
export async function loadAll(onProgress = () => { }) {
  const draco = new DRACOLoader().setDecoderPath(url('vendor/three/draco/')).preload() /* 解碼器和模型一起開始下載，不等第一個模型到了才抓 */, gl = new GLTFLoader().setDRACOLoader(draco), tl = new T.TextureLoader();
  const names = [...LITE.map(n => ['assets/models/lite/', n]), ...MAP.map(n => ['assets/models/map/', n])], tn = ['stone', 'stonec', 'wood', 'woodc', 'clay', 'cloth', 'fur', 'knit', 'paper']; let done = 0; const total = names.length + tn.length, tick = () => onProgress(++done / total);
  await Promise.all([
    ...tn.map(async n => { const t = await tl.loadAsync(url('assets/models/lite/tex/' + n + '.webp')); t.wrapS = t.wrapT = T.RepeatWrapping; t.flipY = false; if (/c$/.test(n) && n !== 'c') t.colorSpace = T.SRGBColorSpace; TEX[n] = t; tick(); }),
    ...names.map(async ([d, n]) => { const L = collect(await gl.loadAsync(url(d + n + '.glb'))); recolor(n, L.geos); lib.set(n, L); tick(); })]);
  draco.dispose(); materials();
  for (const s of SKINS) { const L = lib.get(s), m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, map: L.face?.map || null }); L.faceMat = m; faceMats.push(m); }
}
export const get = n => lib.get(n);
/** 把一個模型的所有材質合成單一幾何（特效、道具用） */
export function one(n) { const L = lib.get(n); if (!L.one) { const v = Object.values(L.geos); L.one = v.length > 1 ? mergeGeometries(v) : v[0]; L.one.computeBoundingSphere(); L.one.computeBoundingBox(); } return L.one; }
