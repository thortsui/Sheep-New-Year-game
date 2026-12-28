# 在 DGX 的 Blender 執行（由 run.py 透過 Blender MCP 轉送）：blender -b --python job.py -- <cat> <第幾份> <共幾份> <秒數> [id...]
import os,sys,time,json,traceback,importlib
H=os.path.dirname(os.path.abspath(__file__));RT=os.path.dirname(H)
def go(cat,ids=None,limit=25,new=False,part=None):
    """建模並輸出到 _raw/<cat>/。ids=None 全部；new=True 只做還沒輸出的；超過 limit 秒先停並列出剩下的"""
    sys.path[:0]=[H] if H not in sys.path else []
    import kit;importlib.reload(kit);p=os.path.join(RT,'cats',cat+'.py');ns={k:v for k,v in vars(kit).items() if not k.startswith('__')};ns['__name__']=cat;ns['__file__']=p
    exec(compile(open(p,encoding='utf8').read(),p,'exec'),ns);R=kit.REG;O=os.path.join(RT,'_raw',cat);os.makedirs(O,exist_ok=True)
    sf=os.path.join(RT,'lists',cat+'.json');st={}
    if ids:
        miss=[i for i in ids if i not in [r['id'] for r in R]]
        if miss:print('找不到',miss)
        R=[r for r in R if r['id'] in ids]
    sk=os.path.join(RT,'skip.json');sk=set(json.load(open(sk))) if os.path.exists(sk) else set();R=[r for r in R if ids or r['id'] not in sk]
    if part:R=R[part[0]::part[1]]
    st={};sf=os.path.join(RT,'part',cat+'_%d.json'%part[0]);t0=time.time();ok=0;left=[]
    for r in R:
        if time.time()-t0>limit:left.append(r['id']);continue
        t=time.time()
        try:
            import random;random.seed(r['id']);a=r['fn']();o={}
            if isinstance(a,tuple) and isinstance(a[-1],dict):a,o=a[0],a[-1]
            res,s=kit.finish(a,**o);f=os.path.join(O,r['id']+'.glb');kit.write_glb(res,f,r['id'],o.get('rig'));s.update(name=r['name'],sub=r['sub'],mats=list(res));st[r['id']]=s;ok+=1
            w='  ⚠面數多' if s['tris']>16000 else ''
            if len(res)>5:w+='  ⚠材質%d種（上限5）'%len(res)
            print(r['id'],s['tris'],'面',s['size'],'%.1fs'%(time.time()-t),w)
        except Exception:
            e=traceback.format_exc().strip().split('\n');print('✗',r['id'],' | '.join(x.strip() for x in e[-4:])[:420])
    json.dump(st,open(sf,'w',encoding='utf8'),ensure_ascii=False,indent=0);print(f'完成 {ok}/{len(R)}，{time.time()-t0:.0f} 秒',('還剩 '+' '.join(left)) if left else '')

if __name__=='__main__':
    a=sys.argv[sys.argv.index('--')+1:]
    try:go(a[0],a[4:] or None,float(a[3]),part=(int(a[1]),int(a[2])))
    except Exception:print('✗ 分類檔錯誤',' | '.join(x.strip() for x in traceback.format_exc().strip().split('\n')[-5:])[:600])
