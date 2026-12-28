// 骨架物理（three.js）：讓模型裡標了 extras.phys 的骨頭受重力、風、慣性影響，布料會互相牽住，碰到身體會被推開
// 用法：import{Springs}from'./physics.js'; const sp=new Springs(gltf.scene,{wind:[4,0,1]}); 每幀在角色動作更新之後呼叫 sp.update(dt)
// 角色換位置（瞬移、重生）後呼叫 sp.reset()；sp.wind.set(x,y,z) 可隨時改風，單位是加速度 m/s²，微風 2、大風 8、颱風 16
import*as T from'three';
const a=new T.Vector3,b=new T.Vector3,c=new T.Vector3,q=new T.Quaternion,q2=new T.Quaternion,ps=new T.Vector3;
export class Springs{
 constructor(root,{wind=[0,0,0],gravity=9.8,ground=null}={}){this.root=root;this.wind=new T.Vector3(...wind);this.gravity=gravity;this.ground=ground;this.t=0;this.acc=0;this.L=[];this.col=[];const by={},lv=[];
  root.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false}); // 動起來後會超出靜止時的範圍，不可用舊範圍裁掉
  root.traverse(o=>{if(o.isBone||o.userData.tail)by[o.userData.name||o.name]=by[o.name]=o});
  const dep=o=>{let d=0;for(let p=o.parent;p;p=p.parent)d++;return d};
  root.traverse(o=>{const u=o.userData;if(u.phys){const s={o,p:{stiff:.1,drag:.1,grav:1,wind:1,...u.phys},r:u.r||0,tail:new T.Vector3(...u.tail),q0:o.quaternion.clone(),cur:new T.Vector3,prev:new T.Vector3,head:new T.Vector3,rest:new T.Vector3,pq:new T.Quaternion,len:1,ph:Math.random()*.6,cloth:!!u.cloth,ln:[]};o.userData._s=s;(lv[dep(o)]||=[]).push(s)}
   if(u.colliders)for(const k of u.colliders){const B=by[T.PropertyBinding.sanitizeNodeName(k.bone)];if(B)this.col.push({B,r:k.r,off:new T.Vector3(...k.off),w:new T.Vector3})}});
  this.lv=lv.filter(Boolean);root.updateWorldMatrix(true,true);for(const L of this.lv)for(const s of L){this.tip(s,s.cur);for(const n of s.o.userData.link||[]){const m=by[T.PropertyBinding.sanitizeNodeName(n)]?.userData._s;if(m&&m!==s&&!m.ln.some(x=>x.m===s))s.ln.push({m,d:0})}}
  for(const L of this.lv)for(const s of L)for(const l of s.ln)l.d=s.cur.distanceTo(l.m.cur);this.reset()}
 tip(s,v){return v.copy(s.tail).applyMatrix4(s.o.matrixWorld)}
 reset(){for(const L of this.lv)for(const s of L)s.o.quaternion.copy(s.q0);this.root.updateWorldMatrix(true,true);for(const L of this.lv)for(const s of L){this.tip(s,s.cur);s.prev.copy(s.cur)}this.acc=0}
 update(dt){this.acc=Math.min(this.acc+dt,.1);while(this.acc>=1/60){this.acc-=1/60;this.step(1/60)}}
 step(h){this.t+=h;const h2=h*h;this.root.updateWorldMatrix(true,true);for(const k of this.col)k.w.copy(k.off).applyMatrix4(k.B.matrixWorld);
  for(const L of this.lv){
   for(const s of L){const o=s.o;o.parent.updateWorldMatrix(false,false);o.parent.matrixWorld.decompose(ps,s.pq,c);s.len=s.tail.length()*c.x;s.head.copy(o.position).applyMatrix4(o.parent.matrixWorld);s.rest.copy(s.tail).applyQuaternion(s.q0).applyQuaternion(s.pq).normalize().multiplyScalar(s.len).add(s.head);
    a.copy(s.cur).sub(s.prev).multiplyScalar(1-s.p.drag);s.prev.copy(s.cur);s.cur.add(a);s.cur.y-=this.gravity*s.p.grav*h2;const g=.75+.35*Math.sin(this.t*2.1+s.head.x*2.3+s.ph)+.3*Math.sin(this.t*5.3+s.head.y*4+s.head.z*3);s.cur.addScaledVector(this.wind,s.p.wind*g*h2);
    s.cur.lerp(s.rest,Math.min(1,s.p.stiff*.2))}
   for(let i=0;i<3;i++){for(const s of L)for(const l of s.ln){a.copy(l.m.cur).sub(s.cur);const d=a.length()||1e-6,e=(d-l.d)/d*.4;if(Math.abs(d-l.d)>l.d*.04){s.cur.addScaledVector(a,e);l.m.cur.addScaledVector(a,-e)}}
    for(const s of L){for(const k of this.col){a.copy(s.cur).sub(k.w);const m=k.r+(s.cloth?.01:s.r*.5),d=a.length();if(d<m&&d>1e-6)s.cur.addScaledVector(a,(m-d)/d)}if(this.ground!==null&&s.cur.y<this.ground+s.r*.3)s.cur.y=this.ground+s.r*.3;a.copy(s.cur).sub(s.head);s.cur.copy(s.head).addScaledVector(a,s.len/(a.length()||1e-6))}}
   for(const s of L){a.copy(s.rest).sub(s.head).normalize();b.copy(s.cur).sub(s.head).normalize();q.setFromUnitVectors(a,b);q2.copy(s.pq).multiply(s.q0);q.multiply(q2);s.o.quaternion.copy(s.pq).invert().multiply(q);s.o.updateMatrix();s.o.matrixWorld.multiplyMatrices(s.o.parent.matrixWorld,s.o.matrix)}}
 }}
// 檢查用測試姿勢：k=0..1；只轉沒有物理的骨頭
export function testPose(root,k=1){const R={'upperArmL':[0,0,.9],'upperArmR':[0,0,-.6],'lowerArmL':[-.8,0,.3],'lowerArmR':[-.9,0,0],'upperLegL':[-.6,0,0],'upperLegR':[.35,0,0],'lowerLegL':[.8,0,0],'lowerLegR':[.3,0,0],'chest':[0,.25,0],'head':[.1,.3,.12],
 'frontUpperL':[-.45,0,0],'frontUpperR':[.4,0,0],'frontLowerL':[.4,0,0],'backUpperL':[.4,0,0],'backUpperR':[-.4,0,0],'backLowerR':[.35,0,0],'neck':[.1,.2,0]};let n=0;
 root.traverse(o=>{if(!o.userData.tail||o.userData.phys)return;const r=R[o.name];if(r){o.rotation.set(...r.map(x=>x*k));n++}});
 // 翅膀、魚鰭、觸手、蟲腳、尾巴、嘴：依骨頭名稱比對（可有 cub_、b_ 之類前綴），左右對稱
 const W=[[/wing(Upper|Up|Low|Mid|1)?(_0)?[LR]$/i,[0,0,.5]],[/wing(Lower|Tip|UpTip|LowTip|2)[LR]$/i,[0,0,.35]],[/wing3[LR]$/i,[0,0,.2]],[/elytra(_0)?[LR]$/i,[0,0,.45]],[/(pec|pelvic|fluke|flipper|fin[a-c]?)([abc])?(_0)?[LR]$/i,[.1,0,.4]],[/^fluke(_0)?$/,[.4,0,0]],[/^(spine|tail|abdomen|body|neck)_?\d+$/,[.05,.15,0]],[/leg\d(_0)?[LR]$/i,[.25,0,.15]],[/leg\d_1[LR]$/i,[0,0,-.25]],[/^claw/,[.3,.2,0]],[/^pincer/,[0,.35,0]],[/^jaw$/,[.25,0,0]],[/^arm\d_[01]$/,[.2,0,.2]],[/^bell$/,[.15,0,.15]]];
 root.traverse(o=>{if(!o.userData.tail||o.userData.phys||R[o.name])return;const m=(o.userData.name||o.name).replace(/\./g,'');for(const[r,v]of W)if(r.test(m)){const g=/R$/.test(m)?-1:1;o.rotation.set(v[0]*k,v[1]*k*g,v[2]*k*g);n++;break}});
 if(!n)root.traverse(o=>{if(!n&&o.userData.tail&&!o.userData.phys&&!o.parent?.userData?.tail){let c=0;o.children.forEach(x=>c+=!!x.userData.tail);if(c){o.rotation.z=.35*k;n=1}}})}
