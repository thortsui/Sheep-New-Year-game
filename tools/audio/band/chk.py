"""逐音檢查：單音樂器的音準與起音、各軌之間的半音相撞、伴奏每個音有沒有真的發聲"""
import sys,json,numpy as np,soundfile as sf; sys.path.insert(0,'my'); from samp import f0
V=sys.argv[1]; SP=float(sys.argv[2]) if len(sys.argv)>2 else 1.; B=.39/SP; d=f'v2/stem/{V}{"" if SP==1 else "f"}/'; T=json.load(open(d+'notes.json')); bad=0
for p in ('dizi','erhu','flute'):
    if p not in T: continue
    x,sr=sf.read(d+p+'.wav',always_2d=True); x=x.mean(1); C=[];W=[]
    for t,n,m,v,j in sorted(T[p]):
        if n<.4: continue
        g=[]; f=440*2**((m-69)/12)
        for q in np.linspace(t+.55*min(n,1),t+n*.85,5):
            i=int(q*B*sr); s=x[i-1200:i+1200]
            if len(s)<2400: continue
            z=f0(s,sr,200,3000)
            if z==z: g.append(1200*np.log2(z/f))
        if len(g)<2: W.append((round(t/4,2),m,'測不到')); continue
        c=float(np.median(g)); C.append(c)
        if abs(c)>30: W.append((round(t/4,2),m,round(c)))
    print(p,'音數',len(C),'偏差中位',round(float(np.median(C)),1),'音分, 最大',round(max(map(abs,C)),1),'異常',W[:12])
    # 起音：音量跳升到穩定值一半的時間
    L=[]
    for k,(t,n,m,v,j) in enumerate(sorted(T[p])):
        if n<.7: continue
        a=int(t*B*sr); s=x[max(0,a-int(.05*sr)):a+int(.3*sr)]; e=np.sqrt(np.convolve(s**2,np.ones(480)/480,'same')); h=np.median(e[int(.2*sr):]); i=np.argmax(e>h*.5); L.append(i/sr*1000-50)
    print('   相對拍點到半音量 ms：中位',round(np.median(L)),'最晚',round(max(L)))
for p in T:
    if p in('dizi','erhu','flute','perc'): continue
    x,sr=sf.read(d+p+'.wav',always_2d=True); x=x.mean(1); lo=0; q=[]
    for t,n,m,v,j in T[p]:
        i=int((t+.15)*B*sr)%len(x); s=x[i:i+int(.25*sr)]; 
        if len(s)<9000: continue
        F=np.abs(np.fft.rfft(s*np.hanning(len(s)),65536)); f=440*2**((m-69)/12); k=lambda a:int(a/sr*65536)
        q.append(20*np.log10(max(max(F[k(f*h*.985):k(f*h*1.015)+2].max() for h in(1,2,3))/(F.max()+1e-12),1e-6)))
    q=np.array(q); print(p,'該音能量相對該瞬間最強峰 dB：中位',round(np.median(q),1),'低於-30dB 的',int((q<-30).sum()),'/',len(q))
A=[(t,n,m,p) for p,L in T.items() if p!='perc' for t,n,m,v,j in L]; R={}
for i,a in enumerate(A):
    for b in A[i+1:]:
        o=min(a[0]+min(a[1],1.6),b[0]+min(b[1],1.6))-max(a[0],b[0])
        if o>.2 and abs(a[2]-b[2])%12 in(1,11): R.setdefault(tuple(sorted((a[3],b[3]))),[]).append((round(max(a[0],b[0])/4,2),a[2],b[2],round(o,2)))
print('半音相撞(重疊>0.2拍)：'); [print('  ',k,len(v),v[:8]) for k,v in R.items()]; print('音域',{p:(min(n[2] for n in L),max(n[2] for n in L)) for p,L in T.items() if p!='perc'})
