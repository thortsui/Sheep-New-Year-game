// 紅包的畫面：掉落、落地彈一下、慢慢旋轉、金色閃光繞著轉、落點提示。只讀 frame.gifts，不改規則。
// 全部不受光、顏色固定；不管場上幾個紅包都只有 4 次繪製（紅包、閃光、地面光圈、掉落光柱）。
import * as T from 'three';
import { GIFT } from './config.js';

const CAP = 48, SPARK = 12, W = 1, H = 1.5, HIGH = 10, { sin, cos, PI, abs, min, max, exp } = Math;
const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), E = new T.Euler();

/** 紅包的圖：紅底、金框、上面的封口、中間金色圓章和「福」 */
function face() {
  const c = document.createElement('canvas'), w = c.width = 256, h = c.height = 384, g = c.getContext('2d'), gold = g.createLinearGradient(0, 0, w, h); for (const [o, k] of [[0, '#fff0a8'], [.35, '#ffc83c'], [.6, '#ffe58a'], [1, '#f0a020']]) gold.addColorStop(o, k);
  g.fillStyle = gold; g.fillRect(0, 0, w, h); const red = g.createLinearGradient(0, 0, 0, h); red.addColorStop(0, '#f21822'); red.addColorStop(1, '#c90414'); g.fillStyle = red; g.fillRect(13, 13, w - 26, h - 26);
  g.strokeStyle = gold; g.lineWidth = 4; g.strokeRect(25, 25, w - 50, h - 50); g.fillStyle = '#b00010'; g.beginPath(); g.moveTo(13, 13); g.lineTo(w - 13, 13); g.lineTo(w - 13, 74); g.quadraticCurveTo(w / 2, 158, 13, 74); g.fill(); g.lineWidth = 7; g.beginPath(); g.moveTo(13, 74); g.quadraticCurveTo(w / 2, 158, w - 13, 74); g.stroke();
  // 四個角的雲紋
  g.lineWidth = 5; for (const [x, y, a] of [[52, h - 52, 0], [w - 52, h - 52, -PI / 2]]) { g.save(); g.translate(x, y); g.rotate(a); for (const r of [9, 19]) { g.beginPath(); g.arc(0, 0, r, PI * .5, PI * 1.9); g.stroke(); } g.restore(); }
  g.fillStyle = gold; g.beginPath(); g.arc(w / 2, 208, 74, 0, 7); g.fill(); g.strokeStyle = '#c90414'; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, 208, 64, 0, 7); g.stroke(); g.fillStyle = '#c90414'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 88px "Noto Serif TC","PMingLiU","Songti TC",serif'; g.fillText('福', w / 2, 213);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** 圓角的厚紅包；側面取到貼圖最外圈的金色，背面左右翻轉讓字是正的 */
function shape() {
  const s = new T.Shape(), x = W / 2 - .03, y = H / 2 - .03, r = .08; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new T.ExtrudeGeometry(s, { depth: .08, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -.04), p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const k = p.getX(i) / W; u.setXY(i, n.getZ(i) < -.5 ? .5 - k : .5 + k, p.getY(i) / H + .5); } return g;
}
/** 地面光圈與光柱：每個實例帶一個 k（掉落進度 0～1，落地後是 2） */
const plate = (geo, cap, frag, o) => { const k = new T.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(T.DynamicDrawUsage); geo.setAttribute('k', k); const m = new T.InstancedMesh(geo, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { time: { value: 0 } }, vertexShader: 'attribute float k;varying float vk,nz;varying vec2 p;void main(){vk=k;p=uv*2.-1.;nz=abs(normalize(mat3(modelViewMatrix*instanceMatrix)*normal).z);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: `uniform float time;varying float vk,nz;varying vec2 p;void main(){vec4 c;${frag}gl_FragColor=c;
#include <colorspace_fragment>
}`, ...o }), cap); m.frustumCulled = false; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); return m; };

/** 狂暴模式還剩幾秒。frame() 有 rage 就用它（中途加入、換房主後也對）；沒有就從收到事件那一刻自己倒數 */
export const rage = { until: 0, start() { this.until = performance.now() + GIFT.time.rage * 1000; }, stop() { this.until = 0; }, left(f) { return !f || f.phase !== 'play' ? 0 : (l => l > .04 ? l : 0)(Number.isFinite(f.rage) ? f.rage : (this.until - performance.now()) / 1000); } };   // 房主畫面的時間會往回補一格，歸零後還剩一點點，所以太小就算 0

export class Gifts {
  constructor(scene) {
    this.t = 0; this.L = new Map(); this.list = [];
    this.m = new T.InstancedMesh(shape(), new T.MeshBasicMaterial({ map: face(), toneMapped: false, fog: false }), CAP); this.m.setColorAt(0, C.set('#fff')); this.m.frustumCulled = false; this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); this.m.instanceColor.setUsage(T.DynamicDrawUsage); this.m.name = 'gift';
    // 落點：奶白色的虛線圈往內收，和年獸（橘黃實心）、一般人（藍色實心）的預警都不一樣；落地後變成淡淡的金光
    const po = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
    this.ring = plate(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), CAP, `float r=length(p),a=atan(p.y,p.x);if(vk<1.5){float R=mix(.94,.5,vk),dash=smoothstep(-.1,.1,sin(a*10.+time*3.)),l=smoothstep(.07,.03,abs(r-R))*dash,g=.38*smoothstep(.5,.0,r)*vk;c=vec4(mix(vec3(1.,.6,.06),vec3(1.,.97,.86),l),max(l*.95,g)*smoothstep(0.,.12,vk));}else c=vec4(1.,.62,.05,.6*(1.-smoothstep(0.,1.,r))*(.85+.15*sin(time*3.)));`, po); this.ring.renderOrder = 2; this.ring.name = 'gift_ring';
    this.beam = plate(new T.CylinderGeometry(.34, .5, 1, 14, 1, true).translate(0, .5, 0), CAP, 'c=vec4(1.,.56,.04,.62*smoothstep(.1,.95,nz)*pow(max(0.,.5-p.y*.5),1.3)*smoothstep(0.,.2,vk)*(1.-smoothstep(.9,1.,vk)));', { side: T.FrontSide }); this.beam.renderOrder = 3; this.beam.name = 'gift_beam';
    // 閃光：位置在著色器裡繞著紅包轉
    const n = CAP * SPARK, k = new Float32Array(n * 2); for (let i = 0; i < n; i++) { k[i * 2] = i % SPARK / SPARK; k[i * 2 + 1] = (i * .618) % 1; } this.at = new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage); const g = new T.BufferGeometry(); g.setAttribute('position', this.at); g.setAttribute('k', new T.BufferAttribute(k, 2));
    this.u = { time: { value: 0 }, px: { value: 400 } }; this.s = new T.Points(g, new T.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, vertexShader: `uniform float time,px;attribute vec2 k;varying float v;varying float w;void main(){float a=k.x*6.2832+time*(1.5+k.y*.5),r=.78+.16*sin(time*2.+k.y*20.);vec3 p=position+vec3(cos(a)*r,(k.y-.5)*1.7+.16*sin(time*2.6+k.x*31.),sin(a)*r);float tw=.5+.5*sin(time*7.+k.y*40.);v=.35+.65*tw;w=k.y;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=max(2.,(.2+.26*tw)*px/-m.z);}`,
      fragmentShader: `varying float v;varying float w;void main(){vec2 p=abs(gl_PointCoord-.5)*2.;float s=smoothstep(1.,.0,sqrt(p.x)+sqrt(p.y)),g=.5*pow(max(0.,1.-length(p)),2.);float a=min(1.,s*3.+g)*v;if(a<.02)discard;gl_FragColor=vec4(mix(vec3(1.,.66,.1),vec3(1.,.98,.8),clamp(s*4.+w*.3,0.,1.)),a);
#include <colorspace_fragment>
}` })); this.s.frustumCulled = false; this.s.visible = false; this.s.renderOrder = 5; this.s.name = 'gift_spark'; scene.add(this.m, this.ring, this.beam, this.s);
  }
  /** px＝一公尺在距離 1 時的像素數。回傳給腳下陰影用的清單 */
  update(dt, gifts, px) {
    this.t += dt; const F = GIFT.fall, sh = this.list; sh.length = 0; let n = 0, b = 0; const seen = this.seen ||= new Set(); seen.clear();
    for (const g of gifts || []) {
      if (n >= CAP) break; seen.add(g.id); let t = this.L.get(g.id); t = t === undefined || abs(t + dt - g.t) > .2 ? g.t : t + dt; this.L.set(g.id, t);   // 訪客收到的時間一跳一跳，自己順著走
      const fall = min(1, t / F), x = max(0, t - F), air = fall < 1 ? HIGH * (1 - fall ** 1.6) : 1.1 * abs(sin(x * PI / .38)) * exp(-x * 4.2), sq = fall < 1 ? .1 : -.32 * exp(-x * 7) * cos(x * 21), calm = min(1, x / 1.2), y = H / 2 + .1 + air + calm * (.1 + .07 * sin(this.t * 2 + g.id)), ry = fall < 1 ? t * 9 : F * 9 + x * 1.1 + 2.2 * (1 - exp(-x * 3)), tilt = fall < 1 ? .3 * sin(t * 7) : .3 * exp(-x * 4) * sin(x * 14);
      M.compose(P.set(g.x, y + sq * H * .3, g.z), Q.setFromEuler(E.set(0, ry, tilt, 'YXZ')), S.set(1 - sq * .5, 1 + sq, 1 - sq * .5)); this.m.setMatrixAt(n, M); this.m.setColorAt(n, C.setScalar(.88 + .12 * sin(ry * 2 + .8))); Q.identity();
      const r = fall < 1 ? 2.8 : 3; this.ring.setMatrixAt(n, M.compose(P.set(g.x, .045, g.z), Q, S.set(r, 1, r))); this.ring.geometry.attributes.k.array[n] = fall < 1 ? fall : 2;
      if (fall < 1) { this.beam.setMatrixAt(b, M.compose(P.set(g.x, .05, g.z), Q, S.set(1, 9, 1))); this.beam.geometry.attributes.k.array[b++] = fall; }
      for (let i = 0, o = n * SPARK * 3; i < SPARK; i++, o += 3) { this.at.array[o] = g.x; this.at.array[o + 1] = y; this.at.array[o + 2] = g.z; } sh.push({ x: g.x, y: air, z: g.z, r: 1.25 }); n++;
    }
    for (const id of this.L.keys()) if (!seen.has(id)) this.L.delete(id);
    for (const [m, c] of [[this.m, n], [this.ring, n], [this.beam, b]]) { m.count = c; m.visible = c > 0; if (!c) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; const k = m.geometry.attributes.k; if (k) { k.needsUpdate = true; m.material.uniforms.time.value = this.t; } }
    this.s.visible = n > 0; this.s.geometry.setDrawRange(0, n * SPARK); if (n) { this.at.clearUpdateRanges(); this.at.addUpdateRange(0, n * SPARK * 3); this.at.needsUpdate = true; } this.u.time.value = this.t; this.u.px.value = px; return sh;
  }
}
