// 擺姿勢拍圖：node pose.mjs <工作資料夾> <shots.json>   （shots.json：{out,cols,w,h,shots:[{id,label,ang,el,pose:{骨名:[x,y,z 度]},move:{骨名:[x,y,z 公尺]},box:[半徑],floor,wind,sk}]}）
import fs from'fs';import path from'path';import{spawnSync}from'child_process';
const[W,js]=process.argv.slice(2).map(p=>path.resolve(p)),S=JSON.parse(fs.readFileSync(js,'utf8')),J='pose'+Math.random().toString(36).slice(2,9),TAR=process.platform=='win32'?'C:/Windows/System32/tar.exe':'tar',H=import.meta.dirname,D=`${W}/pose_${J}`;
fs.mkdirSync(`${D}/tools`,{recursive:true});fs.mkdirSync(`${D}/lists`);fs.writeFileSync(`${D}/lists/${J}.json`,JSON.stringify(S));fs.copyFileSync(`${H}/pose/pack_core.mjs`,`${D}/tools/pack_core.mjs`);fs.copyFileSync(`${H}/physics.js`,`${D}/tools/physics.js`);
fs.writeFileSync(`${D}/tools/view_pose.html`,fs.readFileSync(`${H}/view.html`,'utf8').replace('window.ready=1',fs.readFileSync(`${H}/pose/poseshot.js`,'utf8')+'\nwindow.ready=1'));
const F=[...new Set(S.shots.map(s=>`glb/sheep_year/${s.id}.glb`))],o={maxBuffer:2e9,windowsHide:true};
const a=spawnSync(TAR,['-cf','-','-C',D,'tools','lists','-C',W,...F],o),s=spawnSync('ssh',['-o','BatchMode=yes','-o','ConnectTimeout=15','dgx','bash','~/model3d/pack.sh',J,'I',J],{...o,input:a.stdout});process.stdout.write(a.stderr+''+s.stderr);
spawnSync(TAR,['-xf','-','-C',W],{...o,input:s.stdout});fs.rmSync(D,{recursive:true});console.log(`${W}/preview/${S.out}.png`);
