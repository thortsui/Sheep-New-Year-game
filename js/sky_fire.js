// 天空遠景煙火：在屋頂外面偶爾放一發，純裝飾、沒有聲音。只有一個點雲，位置全在著色器裡算，每幀只更新幾個數字。
import * as T from 'three';

const N = 110, MAX = 2, UP = .9, LIFE = 2.4, COL = [['#e01414', '#ff4a1e'], ['#fff6d8', '#ffffff'], ['#0c9a4c', '#22c46a'], ['#1450e0', '#2f8cff'], ['#7a1ee0', '#b04aff'], ['#e0146e', '#ff4a96']];
// 自己的亂數：不動用 Math.random，測試固定種子時對局才不會被煙火影響
let seed = Date.now() | 0; const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const R = (a, b) => a + rnd() * (b - a);

export class SkyFire {
  constructor(scene) {
    const n = N * MAX, dir = new Float32Array(n * 3), k = new Float32Array(n * 2), v = new T.Vector3();
    for (let i = 0; i < n; i++) { v.randomDirection().multiplyScalar(i % 4 ? R(.86, 1) : R(.3, .55)).toArray(dir, i * 3); k[i * 2] = Math.floor(i / N); k[i * 2 + 1] = (i % N) / N; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(dir, 3)); g.setAttribute('k', new T.BufferAttribute(k, 2));
    const each = f => Array.from({ length: MAX }, f); this.u = { at: { value: each(() => new T.Vector4(0, 0, 0, 1)) }, t: { value: each(() => 99) }, a: { value: each(() => new T.Color()) }, b: { value: each(() => new T.Color()) }, px: { value: 1 } };
    this.m = new T.Points(g, new T.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, fog: false,    // 天空是亮的，加法混色會糊成白色，所以用一般混色、顏色飽和
      vertexShader: `uniform vec4 at[${MAX}];uniform float t[${MAX}];uniform vec3 a[${MAX}],b[${MAX}];uniform float px;attribute vec2 k;varying vec4 c;
void main(){int i=int(k.x+.5);float s=t[i],r=k.y;vec3 p=at[i].xyz;float q,z;
if(s<0.){float l=r*.35;p.y-=14.*pow(clamp(-s/${UP}+l,0.,1.),1.6);q=step(r,.3)*(1.-r*3.);c.rgb=vec3(1.,.95,.8);z=.4;}
else{p+=position*at[i].w*(1.-exp(-3.2*s));p.y-=.9*s*s;float e=s/${LIFE};q=pow(max(0.,1.-e),1.4)*(1.-.45*step(.55,e)*step(.5,fract(r*37.+s*7.)));c.rgb=mix(b[i],a[i],smoothstep(0.,.35,e+r*.12));z=.85;}
c.a=min(1.,q*1.5);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=q>.01?max(1.5,z*px/-m.z):0.;}`,
      fragmentShader: `varying vec4 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c.rgb,c.a*smoothstep(.5,.1,d));
#include <colorspace_fragment>
}` })); this.m.name = 'sky_fire'; this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = -4; this.wait = 1.5; this.max = MAX; scene.add(this.m);
  }
  /** 在鏡頭看得到的方向附近放一發 */
  fire(yaw) {
    const i = this.u.t.value.findIndex(t => t > LIFE); if (i < 0) return; const d = R(44, 60), y = yaw + R(-.6, .6), c = COL[rnd() * COL.length | 0];
    this.u.at.value[i].set(Math.sin(y) * d, R(13, 20), Math.cos(y) * d, R(4, 6.5)); this.u.t.value[i] = -UP; this.u.a.value[i].set(c[0]); this.u.b.value[i].set(c[1]);
  }
  /** yaw＝鏡頭朝向；max＝同時最多幾發，0＝關掉（低畫質） */
  update(dt, yaw, max, px) {
    this.u.px.value = px; const t = this.u.t.value; let on = 0; for (let i = 0; i < MAX; i++) if (t[i] <= LIFE) { t[i] += dt; on++; }
    if (max && (this.wait -= dt) <= 0) { this.wait = R(3, 7.5); if (on < max) { this.fire(yaw); on++; } } this.m.visible = on > 0 && max > 0;
  }
}
