import soundfile as sf,numpy as np,glob,os,json,sys
def f0(x,sr,lo=50,hi=3000):
    n=len(x); 
    if n<256: return np.nan
    W=min(int(sr*.1),n//2); s=x[:2*W]; d=np.array([((s[:W]-s[t:t+W])**2).sum() for t in range(int(sr/lo) if sr/lo<W else W)]); c=np.ones(len(d)); c[1:]=d[1:]*np.arange(1,len(d))/np.maximum(np.cumsum(d[1:]),1e-12); a=int(sr/hi); q=np.where(c[a:-1]<.12)[0]
    if not len(q): return np.nan
    t=q[0]+a
    while t+1<len(c)-1 and c[t+1]<c[t]: t+=1
    y=c[t-1:t+2]; return sr/(t+(y[0]-y[2])/2/(y[0]-2*y[1]+y[2]+1e-12))
def info(p,pitch=True):
    x,sr=sf.read(p,always_2d=True); m=x.mean(1); h=int(sr*.005); e=np.sqrt(np.convolve(m**2,np.ones(h)/h,'same')); pk=e.max(); on=int(np.argmax(e>pk*.12)); 
    seg=m[on:on+int(sr*3)]; F=[]
    if pitch:
        k=[.08,.15,.25,.4,.6,.9,1.3]; 
        for t in k:
            i=on+int(t*sr); 
            if i+int(sr*.13)<len(m) and e[i]>pk*.03: F.append(f0(m[i:i+int(sr*.13)],sr))
    F=[v for v in F if v==v]; f=float(np.median(F)) if F else None
    t90=int(np.argmax(e[on:]>pk*.7)); a=m[on:on+int(sr*.8)]
    return dict(p=p.replace('\\','/'),sr=sr,dur=round(len(m)/sr,2),on=round(on/sr*1000),rise=round(t90/sr*1000),f=f,midi=None if not f else round(69+12*np.log2(f/440),2),spread=None if len(F)<2 else round(1200*np.log2(max(F)/min(F))),rms=round(20*np.log10(np.sqrt((a**2).mean())+1e-9),1),pk=round(20*np.log10(abs(x).max()+1e-9),1))
if __name__=='__main__':
    R=[]
    for g in sys.argv[2:]:
        for p in sorted(glob.glob(g)): R.append(info(p,'cymb' not in p and 'gong' not in p.lower() and 'Drum' not in p and 'hit_' not in p))
    json.dump(R,open(sys.argv[1],'w'))
    for r in R: print(os.path.basename(r['p']),*(r[k] for k in ('dur','on','rise','midi','spread','rms','pk')))
