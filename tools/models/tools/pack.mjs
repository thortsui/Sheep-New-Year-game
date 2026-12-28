// 壓縮＋縮圖：node pack.mjs <cat> [id ...]   （不給 id＝處理 _raw 比 glb 新的）  選項 --quad 每個模型四個角度（5 個一張，只看圖不壓縮）、--rig 骨架檢查圖（骨架線、測試姿勢、大風、大風背面）、--big=id 出大圖四個角度
// 實際工作在 DGX 執行（pack.sh、pack_core.mjs），本機只轉送檔案，不吃記憶體
import fs from'fs';import path from'path';import{spawn}from'child_process';
const RT=path.resolve(import.meta.dirname,'..').replace(/\\/g,'/'),A=process.argv.slice(2),big=A.filter(a=>a.startsWith('--big=')).flatMap(a=>a.slice(6).split(',')),rig=A.includes('--rig'),quad=rig||A.includes('--quad'),[cat,...ids]=A.filter(a=>!a.startsWith('--')),view=quad||big.length>0,R=`${RT}/_raw/${cat}`,G=`${RT}/glb/${cat}`;
if(!/^[\w-]+$/.test(cat||'')||[...ids,...big].some(i=>!/^[\w-]+$/.test(i))){console.log('用法：node pack.mjs <cat> [id ...] [--quad] [--big=id]');process.exit(1)}
for(const d of[G,`${RT}/preview/${cat}`])fs.mkdirSync(d,{recursive:true});
const mt=f=>fs.existsSync(f)?fs.statSync(f).mtimeMs:0,ls=d=>fs.readdirSync(d).filter(f=>f.endsWith('.glb')).map(f=>f.slice(0,-4));
let L=big.length?big:ids.length?ids:quad?ls(G).filter(i=>!rig||JSON.parse(fs.readFileSync(`${RT}/lists/${cat}.json`,'utf8'))[i]?.rig):ls(R).filter(i=>mt(`${R}/${i}.glb`)>mt(`${G}/${i}.glb`)+9);
{const S=view?G:R,no=L.filter(i=>!mt(`${S}/${i}.glb`));if(no.length)console.log('✗ 找不到檔案',no.join(' '));L=L.filter(i=>!no.includes(i))}
if(!L.length){console.log('沒有新的');process.exit()}
const src=view?'glb':'_raw',t0=new Map(L.map(i=>[i,mt(`${R}/${i}.glb`)])),J=Math.random().toString(36).slice(2,10),TAR='C:/Windows/System32/tar.exe',o={cwd:RT,windowsHide:true};
const done=p=>new Promise(r=>p.on('close',r)),go=async()=>{
 const a=spawn(TAR,['-cf','-','tools/pack_core.mjs','tools/view.html','tools/physics.js',`lists/${cat}.json`,...L.map(i=>`${src}/${cat}/${i}.glb`)],{...o,stdio:['ignore','pipe','inherit']});
 const s=spawn('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=15','dgx','bash','~/model3d/pack.sh',J,view?(ids.length||big.length?'I':'A'):L.length<ls(R).length?'Q':'P',cat,...(big.length?['--big='+L.join(',')]:quad?[rig?'--rig':'--quad',...L]:L)],{...o,stdio:['pipe','pipe','pipe']}),x=spawn(TAR,['-xmf','-'],{...o,stdio:['pipe','inherit','ignore']});
 for(const p of[s.stdin,x.stdin])p.on('error',()=>{});a.stdout.pipe(s.stdin);s.stdout.pipe(x.stdin);let e='';s.stderr.on('data',d=>{e+=d});
 const[c]=await Promise.all([done(s),done(x)]);process.stdout.write(e.replaceAll('/w/',RT+'/'));return c};
let c=await go();if(c==255){await new Promise(r=>setTimeout(r,4000));c=await go()}
if(c){console.log('✗ DGX 失敗，請稍後再跑一次（代碼',c+'）');process.exit(1)}
if(!view)for(const[i,t]of t0){const f=`${G}/${i}.glb`;if(mt(f))fs.utimesSync(f,t/1000,t/1000)} // 記成來源的時間：期間又重做過的，下次會再壓一次
if(!view)for(const i of t0.keys()){const f=`${G}/${i}.glb`;if(!mt(f))continue;try{const b=fs.readFileSync(f),n=JSON.parse(b.subarray(20,20+b.readUInt32LE(12))).materials?.length||0;if(n>5||b.length>358400)console.log(`⚠ ${i}：${n>5?`成品材質 ${n} 種（上限 5）`:''}${b.length>358400?` 檔案 ${Math.round(b.length/1024)}KB（上限 350）`:''}`)}catch{}} // 成品檢查：只提醒，不擋
