window.poseshot=async(s,w,h)=>{const{g,tr}=await load(`/glb/sheep_year/${s.id}.glb`),by={},miss=[],R=Math.PI/180;g.traverse(o=>{if(o.userData.tail)by[o.name]=o});const san=n=>T.PropertyBinding.sanitizeNodeName(n);
 for(const[n,v]of Object.entries(s.pose||{})){const o=by[san(n)];o?o.rotation.set(...v.map(x=>x*R)):miss.push(n)}
 for(const[n,v]of Object.entries(s.move||{})){const o=by[san(n)];o?o.position.add(new T.Vector3(...v)):miss.push(n)}
 g.updateMatrixWorld(true);if(s.wind){const sp=new Springs(g,{wind:s.wind,ground:0});for(let i=0;i<110;i++)sp.step(1/60)}
 // 依擺好姿勢的實際頂點算外框
 const B=new T.Box3,v=new T.Vector3;let ns=0,mx=0,where=null,bad=0;g.traverse(o=>{if(!o.isMesh)return;const p=o.geometry.attributes.position,Q=[],P0=[];for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);P0.push(v.clone());if(o.isSkinnedMesh)o.applyBoneTransform(i,v);v.applyMatrix4(o.matrixWorld);if(!isFinite(v.x+v.y+v.z))bad++;Q.push(v.clone());B.expandByPoint(v)}
  // 邊長被拉長幾倍（只看拉長後超過 1.5 公分的邊）
  const I=o.geometry.index.array;for(let i=0;i<I.length;i+=3)for(let k=0;k<3;k++){const a=I[i+k],b=I[i+(k+1)%3],l=Q[a].distanceTo(Q[b]);if(l<.015)continue;const r=l/Math.max(.004,P0[a].distanceTo(P0[b]));if(r>2)ns++;if(r>mx){mx=r;where=[o.material.name,...P0[a].toArray().map(x=>+x.toFixed(3))]}}});const mats=[];g.traverse(o=>{if(o.isMesh)mats.push(o.material.name)});const info={id:s.id,label:s.label,tr,mats:mats.join(),bad,stretchMax:+mx.toFixed(2),over2:ns,where,min:B.min.toArray(),max:B.max.toArray(),bones:Object.keys(by).length};
 if(s.box)B.set(new T.Vector3(...s.box[0]),new T.Vector3(...s.box[1]));g.userData.B=B;const r=draw(g,w,h,s.ang??.62,s.el??.3,s.floor!==false,s.pad||1);free(g);return{...r,miss,info}};
