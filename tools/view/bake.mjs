// 把模型庫與本專案的原始 glb 減面、合併材質，做成遊戲真正載入的輕量版。
// 用法：在裝有 @gltf-transform/*、meshoptimizer、draco3dgltf、sharp 的資料夾執行：
//   node bake.mjs <專案根目錄> <模型庫 glb 資料夾> [只做名稱含此字的]
// 所有貼圖都拿掉（只留人臉），執行時依材質名稱套用 assets/models/lite/tex/ 的共用貼圖，才能合併繪製。
import fs from 'fs';import path from 'path';import{createRequire}from'module';import{pathToFileURL}from'url';
const req=createRequire(path.join(process.cwd(),'x.js')),imp=async n=>import(pathToFileURL(req.resolve(n)).href);
const{NodeIO}=await imp('@gltf-transform/core'),{ALL_EXTENSIONS}=await imp('@gltf-transform/extensions'),F=await imp('@gltf-transform/functions'),{MeshoptSimplifier}=await imp('meshoptimizer'),draco=(await imp('draco3dgltf')).default;
const[,,ROOT,LIB,ONLY='']=process.argv,A=path.join(ROOT,'assets/models');
await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder':await draco.createDecoderModule(),'draco3d.encoder':await draco.createEncoderModule()});
const lum=c=>.3*c[0]+.59*c[1]+.11*c[2];
// 每個工作：src、out、tris（目標面數）、keepSkin、mats（名稱→合併後名稱，null＝丟掉）、drop(判斷要丟的頂點)、warm（冷色特效改暖色）
const L=(c,id)=>path.join(LIB,c,id+'.glb'),G=(d,id)=>path.join(A,d,id+'.glb');
const body={cloth:'body',leather:'body',fur:'body',gold:'body',gloss:'body',skin:'face',ink:null};
const fxm={xk:null,'*':'fx'};
const jobs=[
 ...['hero_class_rocket_1','people_villager_firework','hero_class_lion_2','newyear_tw_beehiveman'].map(id=>({src:G('character',id),out:'lite/'+id,tris:8500,skin:1,face:1,mats:id=='people_villager_firework'?{...body,gold:null}:body,dropBones:/^prop/})),
 {src:G('sheep','nian_sheep'),out:'lite/nian_sheep',tris:11000,skin:1,mats:{knit:'wool','*':'horn'}},
 {src:G('wool','wool_ball'),out:'lite/wool_ball',tris:1100,mats:{knit:'wool','*':'wool'}},
 ...[1,2,3].map(i=>({src:G('wool','fx_wool_burst_'+i),out:'lite/fx_wool_burst_'+i,tris:2600,mats:{xk:null,'*':'wool'}})),
 {src:G('firecracker','fa_firecracker_giant'),out:'lite/cracker',tris:900,mats:{glow:'fx','*':'prop'}},
 {src:G('firecracker','fa_firecracker_string'),out:'lite/cracker_string',tris:2600,mats:{'*':'prop'}},
 {src:G('firework','fa_firework_box'),out:'lite/firework_box',tris:2200,mats:{'*':'prop'}},
 {src:G('rocket','xm_rocket'),out:'lite/rocket',tris:900,mats:{glass:null,sand:null,'*':'prop'}},
 ...['heart','palm','peony','ring','willow'].map(i=>({src:G('firework','fx_fw_'+i),out:'lite/fx_fw_'+i,tris:1600,mats:fxm})),
 {src:G('firework','xm_firework'),out:'lite/fx_fw_burst',tris:1800,mats:fxm},
 {src:G('fx','fx_confetti'),out:'lite/fx_confetti',tris:1200,mats:fxm},
 {src:G('fx','fx_smoke_puff'),out:'lite/fx_smoke_puff',tris:700,mats:{'*':'puff'}},
 {src:G('fx','fx_spark_spray'),out:'lite/fx_spark_spray',tris:700,mats:fxm},
 {src:G('fx_speed','fx_dust_foot'),out:'lite/fx_dust_foot',tris:600,mats:{'*':'puff'}},
 {src:G('fx_speed','fx_dust_trail'),out:'lite/fx_dust_trail',tris:1200,mats:{'*':'puff'}},
 {src:G('fx_speed','fx_speed_lines'),out:'lite/fx_speed_lines',tris:700,mats:fxm,warm:1},
 {src:G('fx_speed','fx_speed_tunnel'),out:'lite/fx_speed_tunnel',tris:900,mats:fxm,warm:1},
 ...[1,2,3].map(i=>({src:G('fx_speed','fx_wind_dash_'+i),out:'lite/fx_wind_dash_'+i,tris:1500,mats:fxm,warm:1})),
 // ---- 四合院 ----
 ...[['he_wall',450],['he_door',850],['he_win_glaze',650],['he_screen',900],['he_post',280]].map(([i,t])=>({src:L('mod_house_tw','mod_house_tw_'+i),out:'map/'+i,tris:t,err:.02})),
 {src:L('fest_asia','fa_couplets'),out:'map/couplets',tris:1700},{src:L('fest_asia','fa_lantern_round'),out:'map/lantern_round',tris:300,cut:(m,v)=>m=='gold'&&v[1]>.2&&v[1]<.4,mats:{paper:'lamp','*':'gold'}},
 {src:L('fest_asia','fa_lantern_palace'),out:'map/lantern_palace',tris:1000,mats:{glow:'lamp',wood:'wood','*':'paint'}},
 {src:L('fest_asia','fa_stone_lion'),out:'map/stone_lion',tris:1300},{src:L('fest_asia','fa_kumquat'),out:'map/kumquat',tris:750,err:.03},{src:L('fest_asia','fa_fu_sign'),out:'map/fu_sign',tris:350},
 {src:L('fest_asia','fa_censer'),out:'map/censer',tris:2200},
 ...['guanyin','shizi','gulou'].map(i=>({src:L('arch_song_ming','arch_song_ming_'+i),out:'map/bg_'+i,tris:2400,err:.05,mats:{grass:null,stone:'stone',glow:'glow','*':'paint'}})),
];
const PASS={gloss:'gloss',brick:'stone',concrete:'stone',dirt:'stone',sand:'stone',clay:'paint',leather:'paint',leaf:'paint'};
for(const j of jobs){
 if(ONLY&&!j.out.includes(ONLY))continue;
 const doc=await io.read(j.src),R=doc.getRoot(),buf=R.listBuffers()[0],M={};
 let faceTex=null;if(j.face)faceTex=R.listMaterials().find(m=>m.getName()=='skin').getBaseColorTexture();
 const mat=n=>M[n]||=doc.createMaterial(n).setRoughnessFactor(.85).setMetallicFactor(0);
 for(const node of R.listNodes()){if(!j.skin){node.setSkin(null);if(node.getMesh()&&!/^\s*$/.test(''))0}}
 for(const mesh of R.listMeshes())for(const p of mesh.listPrimitives()){
  const n=p.getMaterial().getName(),em=p.getMaterial().getEmissiveFactor();let t=j.mats?(n in j.mats?j.mats[n]:j.mats['*']??n):(PASS[n]||n);
  if(t==null){p.dispose();continue}
  // 丟掉手上道具（權重主要在 prop 骨頭的三角形）
  if(j.dropBones){const jt=R.listSkins()[0].listJoints(),J=p.getAttribute('JOINTS_0'),W=p.getAttribute('WEIGHTS_0'),ix=p.getIndices(),bad=new Uint8Array(J.getCount()),a=[],b=[];
   for(let i=0;i<bad.length;i++){J.getElement(i,a);W.getElement(i,b);let k=0;for(let q=1;q<4;q++)if(b[q]>b[k])k=q;bad[i]=j.dropBones.test(jt[a[k]].getName())?1:0}
   const o=[],I=ix.getArray();for(let i=0;i<I.length;i+=3)if(!bad[I[i]]&&!bad[I[i+1]]&&!bad[I[i+2]])o.push(I[i],I[i+1],I[i+2]);if(!o.length){p.dispose();continue}p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(o)).setBuffer(buf))}
  if(j.cut){const V=p.getAttribute('POSITION'),I=p.getIndices().getArray(),o=[],v=[];for(let i=0;i<I.length;i+=3){V.getElement(I[i],v);if(!j.cut(n,v))o.push(I[i],I[i+1],I[i+2])}p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(o)).setBuffer(buf))}
  if(!j.skin){p.setAttribute('JOINTS_0',null);p.setAttribute('WEIGHTS_0',null)}
  const C=p.getAttribute('COLOR_0');
  if(C){const N=C.getCount(),o=new Float32Array(N*3),c=[];for(let i=0;i<N;i++){C.getElement(i,c);let q=[c[0],c[1],c[2]];
    if(t=='fx'){const m=Math.max(...q,.01),e=Math.max(...em);if(e>0&&m<.2)q=em.map(v=>v/e);if(j.warm){const l=Math.min(1,.35+lum(q)*1.1);q=[1,.5+.45*l,.18+.62*l*l]}}
    o.set(q,i*3)}p.setAttribute('COLOR_0',doc.createAccessor().setType('VEC3').setArray(o).setBuffer(buf))}
  p.setMaterial(mat(t));
 }
 for(const m of R.listMaterials())if(!Object.values(M).includes(m))m.dispose();
 if(faceTex&&M.face)M.face.setBaseColorTexture(faceTex);
 doc.setLogger({debug(){},info(){},warn(){},error:console.error});await doc.transform(F.prune({keepLeaves:true,keepAttributes:true}),F.weld(),F.joinPrimitives?F.join({keepNamed:false}):F.join());
 const cnt=()=>R.listMeshes().flatMap(m=>m.listPrimitives()).reduce((s,p)=>s+p.getIndices().getCount()/3,0);const n0=cnt();
 for(let k=0,err=j.err||.006;k<6&&cnt()>j.tris*1.05;k++,err*=1.8){const r=j.tris/cnt();
  for(const p of R.listMeshes().flatMap(m=>m.listPrimitives())){const I=new Uint32Array(p.getIndices().getArray()),V=new Float32Array(p.getAttribute('POSITION').getArray());
   if(I.length<90)continue;const[o]=MeshoptSimplifier.simplify(I,V,3,Math.max(30,Math.round(I.length/3*r)*3),err,['Permissive','Prune']);if(o.length)p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(o)).setBuffer(buf));F.compactPrimitive(p)}}
 await doc.transform(F.prune({keepLeaves:true,keepAttributes:true}),F.dedup({keepUniqueNames:true}),F.draco({quantizePosition:13,quantizeNormal:9,quantizeColor:9,quantizeTexcoord:12}));
 const out=path.join(A,j.out+'.glb');fs.mkdirSync(path.dirname(out),{recursive:true});await io.write(out,doc);
 console.log(j.out.padEnd(28),String(n0).padStart(6),'→',String(cnt()).padStart(5),(fs.statSync(out).size/1024|0)+'KB',R.listMeshes().flatMap(m=>m.listPrimitives()).map(p=>p.getMaterial().getName()).join());
}
if(!ONLY){const T=path.join(A,'lite/tex');fs.mkdirSync(T,{recursive:true});
 const grab=async(f,names)=>{const d=await io.read(f);for(const t of d.getRoot().listTextures())if(names.includes(t.getName()))fs.writeFileSync(path.join(T,t.getName()+'.webp'),t.getImage())};
 await grab(L('mod_house_tw','mod_house_tw_he_wall'),['stone','stonec','wood','woodc','clay']);await grab(G('sheep','nian_sheep'),['knit','fur']);await grab(G('character','hero_class_rocket_1'),['cloth']);await grab(L('fest_asia','fa_couplets'),['paper'])}
