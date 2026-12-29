// 年獸羊身上的兩幅春聯：左右各一幅，直排「咩咩咩咩咩咩」。純裝飾，不影響任何規則。
// 形狀全部在頂點著色器裡算（從背上貼著身體繞下來，下半截垂著），CPU 每幀只改幾個數字；一隻羊一次繪製。
import * as T from 'three';

const TEXT = '咩咩咩咩咩咩', SEG = 22;
let tex = null, geo = null;
/** 紅紙、金邊、金字；所有年獸共用一張 */
function paper() {
  if (tex) return tex; const w = 256, h = 1168, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#ffc93c'; g.fillRect(0, 0, w, h); g.fillStyle = '#a90a12'; g.fillRect(17, 17, w - 34, h - 34); g.strokeStyle = '#ffc93c'; g.lineWidth = 4; g.strokeRect(27, 27, w - 54, h - 54);
  g.fillStyle = '#ffe98a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 172px "Noto Serif TC","Songti TC","PMingLiU","Noto Serif CJK TC",serif'; const n = [...TEXT], s = (h - 76) / n.length; n.forEach((t, i) => g.fillText(t, w / 2, 38 + s * (i + .5) + 4));
  tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4; return tex;
}
/** 頂點的 x＝左右 -.5～.5、y＝從上到下 0～1、z＝哪一側（1 左、-1 右） */
function sheet() {
  if (geo) return geo; const P = [], I = []; for (const g of [1, -1]) { const b = P.length / 3; for (let i = 0; i <= SEG; i++) for (let j = 0; j < 3; j++) P.push(j / 2 - .5, i / SEG, g); for (let i = 0; i < SEG; i++) for (let j = 0; j < 2; j++) { const q = b + i * 3 + j; I.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); } }
  geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setIndex(I); return geo;
}
const VERT = `uniform float uPuff,uTime,uWind,uRoll,uAmp;uniform vec3 uBall;varying vec2 vU;varying vec3 vN,vP;
void main(){
float g=position.z,s=position.y,w=position.x*.25,ds=s*1.14/14.;vec3 c=vec3(0.,.71,-.03),p=vec3(g*.222,1.187,-.03),d=vec3(g,0.,0.),n=vec3(0.,1.,0.);
for(int i=0;i<14;i++){float q=(float(i)+.5)*ds,e=q/1.14,th=.45+q/.52;th=mix(min(th,1.5708),th,uRoll);
float k=uWind*smoothstep(.02,.34,e),f=smoothstep(.4,1.,e)*(1.-uRoll);
vec3 dh=vec3(g*(cos(th)+f*(.1+uAmp*sin(uTime*7.-e*5.+g))),-sin(th),f*uAmp*.7*sin(uTime*5.3-e*3.+g*2.)),nh=vec3(g*sin(th),cos(th),0.);
vec3 dw=vec3(g*(.16+.55*e*sin(e*11.-uTime*26.+g)),.1+.3*e*sin(e*7.-uTime*19.+g),-1.);
d=normalize(mix(dh,dw,k));n=normalize(mix(nh,vec3(g,.3,0.),k));p+=d*ds;}
vec3 b=normalize(cross(n,d));n=normalize(cross(d,b));p+=b*w;
float r=length((p-c)/vec3(.47,.49,.6));if(r<1.)p=c+(p-c)/max(r,.3);
if(uPuff>.001){float o=min(1.,uPuff),R=1.53*max(1.,uPuff),a=.35+s*1.42;vec3 h=normalize(vec3(g*sin(a),cos(a),0.)*R+vec3(0.,0.,-g)*w*1.9);p=mix(p,uBall+h*R,o);n=normalize(mix(n,h,o));}
vU=vec2(position.x+.5,1.-s);vN=normalMatrix*n;vec4 m=modelViewMatrix*vec4(p,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}`;
// 從背面看時左右翻回來，字才不會反
const FRAG = `uniform sampler2D map;varying vec2 vU;varying vec3 vN,vP;
void main(){float f=dot(normalize(vN),normalize(-vP));vec2 u=vU;if(f<0.)u.x=1.-u.x;gl_FragColor=vec4(texture2D(map,u).rgb*(.8+.25*abs(f)),1.);
#include <colorspace_fragment>
}`;
export class Couplets {
  /** hips＝羊的臀部骨頭；U＝和羊毛共用的膨脹程度、時間、毛球中心 */
  constructor(hips, U) {
    this.home = hips.position.clone(); this.hips = hips; this.wind = 0; this.amp = 0; this.u = { ...U, map: { value: paper() }, uWind: { value: 0 }, uRoll: { value: 0 }, uAmp: { value: 0 } };
    this.mat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG }); this.mesh = new T.Mesh(sheet(), this.mat); this.mesh.name = 'couplets'; this.mesh.frustumCulled = false; this.mesh.position.copy(this.home).negate();
    this.group = new T.Group(); this.group.add(this.mesh); hips.parent.add(this.group);
  }
  /** wind 0～1 被風往後吹多少、amp 擺動多少、roll 0～1 倒下多少、lift／pit 身體上下與前傾 */
  update(dt, { wind, amp, roll, lift, pit, puff }) {
    const k = (a, b, up, down) => a + (b - a) * (1 - Math.exp(-(b > a ? up : down) * dt)), o = 1 - Math.min(1, puff); this.wind = k(this.wind, wind, 16, 5); this.amp = k(this.amp, amp, 10, 4);
    this.u.uWind.value = this.wind * (1 - roll); this.u.uAmp.value = this.amp; this.u.uRoll.value = roll; this.group.position.copy(this.home); this.group.position.y += lift * o; this.group.rotation.x = pit * o;
  }
  dispose() { this.group.removeFromParent(); this.mat.dispose(); }
}
