// 模型與共用材質。glb 是 tools/view/bake.mjs 做的輕量版，只帶頂點色；細節貼圖全部共用，才能合併繪製。
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const BASE = new URL('../', import.meta.url).href;
export const url = p => BASE + p;
/** 四種人物；session 給的 skin 是 0～3 的編號，也接受檔名 */
export const SKINS = ['hero_class_rocket_1', 'people_villager_firework', 'hero_class_lion_2', 'newyear_tw_beehiveman'];
const LITE = [...SKINS, 'nian_sheep', 'wool_ball', 'fx_wool_burst_1', 'fx_wool_burst_2', 'fx_wool_burst_3', 'cracker', 'cracker_string', 'firework_box', 'rocket', 'fx_fw_heart', 'fx_fw_palm', 'fx_fw_peony', 'fx_fw_ring', 'fx_fw_willow', 'fx_fw_burst', 'fx_confetti', 'fx_smoke_puff', 'fx_spark_spray', 'fx_dust_foot', 'fx_dust_trail', 'fx_speed_lines', 'fx_speed_tunnel', 'fx_wind_dash_1', 'fx_wind_dash_2', 'fx_wind_dash_3'];
const MAP = ['he_wall', 'he_door', 'he_win_glaze', 'he_screen', 'he_post', 'couplets', 'lantern_round', 'lantern_palace', 'stone_lion', 'kumquat', 'fu_sign', 'censer', 'bg_guanyin', 'bg_shizi', 'bg_gulou'];

const lib = new Map(); export const MAT = {}, TEX = {};

function materials() {
  const S = (o, n, c, ns = .5) => { const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0, ...o }); if (n) { m.normalMap = TEX[n]; m.normalScale.set(ns, ns); m.nmap = TEX[n]; } if (c) m.map = TEX[c]; return m; };
  MAT.stone = S({ roughness: .92 }, 'stone', 'stonec', .38); MAT.wood = S({ roughness: .78 }, 'wood', 'woodc', .6); MAT.paint = S({ roughness: .65 }, 'clay', null, .4);
  MAT.paper = S({ roughness: .9 }, 'paper', null, .4); MAT.cloth = S({ roughness: .95 }, 'cloth', null, .6); MAT.gloss = S({ roughness: .35 }, 'clay', null, .25);
  MAT.gold = S({ roughness: .38, metalness: .25, emissive: '#5a3208', emissiveIntensity: .5 }, 'clay', null, .3);
  MAT.glow = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(1.5, 1.15, .8) }); MAT.lamp = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(2.2, 1.25, .95) });
  MAT.body = S({ roughness: .8 }, 'cloth', null, .55); MAT.wool = S({ roughness: .95 }, 'knit', null, .8); MAT.horn = S({ roughness: .7 }, 'fur', null, .5); MAT.prop = S({ roughness: .7 }, 'paper', null, .35);
  MAT.puff = new T.MeshLambertMaterial({ vertexColors: true, emissive: '#5a2f1c', emissiveIntensity: .6 }); MAT.fx = new T.MeshBasicMaterial({ vertexColors: true });
}
/** 低畫質時拿掉法線貼圖 */
export function setDetail(on) { for (const m of [...Object.values(MAT), ...faceMats]) if (m.nmap) { const v = on ? m.nmap : null; if (m.normalMap !== v) { m.normalMap = v; m.needsUpdate = true; } } }
const faceMats = [];

const F32 = (a, n) => { const o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) o[i * n + k] = a.getComponent(i, k); return new T.BufferAttribute(o, n); };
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
  const draco = new DRACOLoader().setDecoderPath(url('vendor/three/draco/')), gl = new GLTFLoader().setDRACOLoader(draco), tl = new T.TextureLoader();
  const names = [...LITE.map(n => ['assets/models/lite/', n]), ...MAP.map(n => ['assets/models/map/', n])], tn = ['stone', 'stonec', 'wood', 'woodc', 'clay', 'cloth', 'fur', 'knit', 'paper']; let done = 0; const total = names.length + tn.length, tick = () => onProgress(++done / total);
  await Promise.all([
    ...tn.map(async n => { const t = await tl.loadAsync(url('assets/models/lite/tex/' + n + '.webp')); t.wrapS = t.wrapT = T.RepeatWrapping; t.flipY = false; if (/c$/.test(n) && n !== 'c') t.colorSpace = T.SRGBColorSpace; TEX[n] = t; tick(); }),
    ...names.map(async ([d, n]) => { lib.set(n, collect(await gl.loadAsync(url(d + n + '.glb')))); tick(); })]);
  draco.dispose(); materials();
  for (const s of SKINS) { const L = lib.get(s), m = new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, map: L.face?.map || null }); L.faceMat = m; faceMats.push(m); }
}
export const get = n => lib.get(n);
/** 把一個模型的所有材質合成單一幾何（特效、道具用） */
export function one(n) { const L = lib.get(n); if (!L.one) { const v = Object.values(L.geos); L.one = v.length > 1 ? mergeGeometries(v) : v[0]; L.one.computeBoundingSphere(); L.one.computeBoundingBox(); } return L.one; }
