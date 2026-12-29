"""〈恭喜恭喜〉純音樂編曲：A＝中國樂器熱鬧版，B＝二胡加弦樂的溫暖版。python arr.py A|B [倍速]"""
import mido,random,subprocess,sys,os,json,numpy as np,soundfile as sf
V=sys.argv[1]; SP=float(sys.argv[2]) if len(sys.argv)>2 else 1.0; random.seed(11)
BEAT=.39; LOOP=112; SR=48000; TPB=960; OUT=f'v2/stem/{V}{"" if SP==1 else "f"}'; os.makedirs(OUT,exist_ok=True)
MEL=[[(-6,1),(-7,1),(1,1),(2,1)],[(4,1),(3,1),(3,2)],[(3,1),(6,1),(6,1),(3,1)],[(3,1),(2,1),(2,2)],[(2,1),(4,1),(3,1),(2,1)],[(2,1),(1,1),(1,2)],[(1,1),(-7,1),(-6,1),(-5,1)],[(-6,2),(-6,2)],[(2,1.5),(3,.5),(1,1.5),(3,.5)],[(-7,1.5),(3,.5),(-6,1.5),(3,.5)],[(2,1.5),(3,.5),(1,1.5),(3,.5)],[(-7,1),(3,1),(-6,1),(0,1)]]
DEG=[0,0,2,4,5,7,9,11]; mid=lambda d:67+DEG[abs(d)]-(12 if d<0 else 0)
def mel(bar0,a=0,b=12):
    o=[];t=(bar0)*4
    for bi in range(a,b):
        for j,(d,n) in enumerate(MEL[bi]):
            if d: o.append([t,n,mid(d),bi,j])
            t+=n
    return o
T={}                                            # 聲部 -> [(拍,長,音,力度)]
CC={}                                           # 聲部 -> [(拍,cc,值)]
def add(p,t,d,m,v): T.setdefault(p,[]).append([t,d,m,v])
def cc(p,t,c,v): CC.setdefault(p,[]).append((t,c,int(max(0,min(127,v)))))
def ring(L):                                    # 古箏餘音只留到和弦結束（每半小節）
    for n in L:
        e=(int(n[0]//2)+1)*2; n[1]=max(.35,min(n[1],e-n[0]))
# 整首的旋律時間表，給伴奏避開半音相撞
LEAD=mel(4)+mel(16)
if V=='A': LEAD+=mel(2,10,12)
else: LEAD+=mel(2,10,12)
def clash(t,d,m,win=.75):
    e=t+min(d,win)
    return any(a<e-.02 and a+n>t+.02 and (m-k)%12 in(1,11) for a,n,k,*_ in LEAD)
def solo(p,N,oct_,vel,orn=1,first_only=False):
    """主奏：樂句連奏、句尾換氣、長音抖音加漸強漸弱、倚音和大跳滑音"""
    for i,(t,n,m,bi,j) in enumerate(N):
        nx=N[i+1] if i+1<len(N) else None; end=nx is None or nx[0]>t+n+.01 or (j==len(MEL[bi])-1 and bi%2==1) or bi==7
        rep=nx and nx[2]==m; d=n*.8 if end and n>=2 else n*.86 if end else n*.9 if rep else n+.05
        k=m+oct_; v=vel+(6 if j==0 else 0)+(4 if m>=74 else 0)-(5 if end else 0); st=t
        if orn and n>=1.5 and bi in(1,3,5,8,10):   # 上方倚音（五聲音階的鄰音）
            up=k+(3 if k%12 in(4,11) else 2); add(p,t-.02,.15,up,v-14); st=t+.12; d-=.12
        elif orn and bi==7 and j==1: add(p,t-.02,.14,k-2,v-12); st=t+.11; d-=.11
        add(p,st,d,k,v)
        cc(p,max(0,st-.02),21,0 if n<1 else 38 if n<1.5 else 78 if n<2 else 96)
        ph=[96,104,112,108,106,102,98,92,112,108,114,104][bi]; cc(p,st,11,ph-8 if n>=1.5 else ph)
        if n>=1.5:
            for q in range(1,7): cc(p,st+d*q/7,11,ph-8+[4,9,11,9,4,-4][q-1])
H=['eg','ae','ee','aa','ag','ge','eb','ee','ae','Be','ag','Be']
C=dict(e=(40,[52,59,64,67,71]),g=(43,[55,62,67,71,74]),a=(45,[57,64,69,72,76]),b=(47,[54,59,62,66,71]),B=(47,[54,59,63,66,71]))
def fit(t,d,m,ch):
    if not clash(t,d,m): return m
    c=[x for x in ch if not clash(t,d,x)]; return min(c,key=lambda x:abs(x-m)) if c else None
def zheng_arp(bar,h,vel,dense=True):
    r,ch=C[H[(bar-4)%12][h]]; t=bar*4+h*2; pat=[0,2,1,3] if (bar+h)%2 else [0,1,2,3]
    for i,q in enumerate(pat):
        if not dense and i==3: continue
        m=fit(t+i*.5,1,ch[q],ch)
        if m: add('zheng',t+i*.5,1.3,m,vel+(10 if i==0 else -4 if i%2 else 0))
def gliss(t,up=True,n=11,sp=.09,v=58):
    P=[m for m in range(52,84) if m%12 in(4,7,9,11,2)]; P=P[-n:] if up else P[::-1][:n]
    for i,m in enumerate(P): add('zheng',t+i*sp,1.2,m,v+int(i*2.2))
def bassline(bar,vel,walk=False):
    for h in(0,1):
        r=C[H[(bar-4)%12][h]][0]; t=bar*4+h*2; r=r-12 if r>45 else r; add('bass',t,1.5,r,vel)
        if h or walk: add('bass',t+1,.8,r+7 if r+7<=48 else r-5,vel-16)
def offbeat(bar,vel,p='pizz'):
    for h in(0,1):
        r,ch=C[H[(bar-4)%12][h]]; t=bar*4+h*2+1
        for m in (ch[1],ch[2],ch[3]):
            m=m if m>=57 else m+12
            if not clash(t,.6,m,.4): add(p,t+random.uniform(0,.02),.6,m,vel)
def pad(bar,vel):
    for h in(0,1):
        k=H[(bar-4)%12][h]; r,ch=C[k]; t=bar*4+h*2; same=h==0 and H[(bar-4)%12][0]==H[(bar-4)%12][1]
        
        d=2
        for p,ms in(('cellos',[r if r>=40 else r+12,ch[1]]),('violins',[x for x in ch[2:4]])):
            for m in ms:
                m2=fit(t,d,m,[x for x in ch if x>=(57 if p=='violins' else 40)]) if True else m
                if m2 and not clash(t,d,m2,d): add(p,t-.12,d+.12,m2,vel)
        for p in('cellos','violins'):
            for q in range(5): cc(p,t+d*q/5,11,[88,100,108,102,92][q])
def perc(bar,L): 
    for b,k,v in L: add('perc',bar*4+b,.4,k,v)
DA,ED,RI,XL,BO,CR,WB,GG=36,38,40,42,44,46,48,50
if V=='A':
    # 前奏：鑼鼓點 → 古箏刮奏 → 笛子奏副歌尾句
    perc(0,[(0,DA,112),(0,GG,70),(1,ED,64),(1.5,ED,72),(2,DA,104),(2,BO,70),(3,DA,88),(3,XL,74),(3.5,ED,70)])
    perc(1,[(0,DA,108),(0,BO,74),(1,ED,66),(1.5,ED,74),(2,DA,100),(2,XL,78),(2.5,ED,64),(3,RI,72),(3.5,RI,60)]); gliss(1*4+2.9)
    solo('dizi',mel(2,10,12),12,92)
    for b,(x,y) in zip((2,3),(('a','g'),('B','e'))):
        for h,k in enumerate((x,y)):
            r,ch=C[k]; add('bass',b*4+h*2,1.5,r-12 if r>45 else r,84)
            for i,q in enumerate([0,2,1,3]):
                m=fit(b*4+h*2+i*.5,1,ch[q],ch); 
                if m: add('zheng',b*4+h*2+i*.5,1.3,m,72 if i else 82)
    perc(2,[(0,DA,86),(2,DA,70),(3,WB,50)]); perc(3,[(0,DA,84),(2,DA,96),(2,XL,70),(3,ED,60),(3.25,ED,66),(3.5,ED,74),(3.75,ED,84)])
    for v,B in enumerate((4,16)):
        if v==0: solo('dizi',mel(B,0,8),12,92)
        else: solo('erhu',mel(B,0,8),0,100)
        solo('dizi',mel(B+8,8,12),12,98); solo('erhu',mel(B+8,8,12),0,88,orn=0)
        for b in range(B,B+12):
            i=b-B; ch=i>=8
            bassline(b,92 if ch else 80,walk=ch)
            if v==0 and not ch: zheng_arp(b,0,66,True); zheng_arp(b,1,62,i%2==0); (offbeat(b,46) if i>=4 else None)
            elif v==1 and not ch:
                offbeat(b,54); 
                if i%2==0: zheng_arp(b,0,58,True); zheng_arp(b,1,54,True)
                pad(b,62)
            else: zheng_arp(b,0,76,True); zheng_arp(b,1,72,True); offbeat(b,60); pad(b,74)
            if not ch: perc(b,[(0,DA,72 if v==0 else 80)]+([(2,DA,56)] if v or i>=4 else [])+[(1,WB,44),(3,WB,40)] if i not in(3,7) else [(0,DA,76),(2,DA,72),(2.5,ED,58),(3,DA,82),(3.5,ED,66)]+([(3,XL,58)] if i==3 else [(2,XL,56),(3,BO,56)]))
            elif i in(8,10): perc(b,[(0,DA,104),(0,CR if i==8 else BO,72 if i==8 else 64),(1,XL,56),(1.5,ED,62),(2,DA,90),(3,XL,56),(3.5,ED,66)])
            elif i==9: perc(b,[(0,DA,98),(1,XL,54),(1.5,ED,60),(2,DA,88),(2,BO,58),(3,ED,66),(3.5,ED,62)])
            else: perc(b,[(0,DA,100),(1,DA,90),(2,DA,112),(2,BO,78),(2,XL,70)]+([(3,ED,60),(3.25,ED,64),(3.5,ED,72),(3.75,ED,80)] if v==0 else [(3,RI,60),(3.5,RI,68)]))
        # 句尾空檔的接句：第一段二胡沒出聲時用古箏，第二段用笛子
        F=[(1,[(2.5,76),(3,79),(3.5,76)]),(3,[(2.5,74),(3,76),(3.5,79)]),(5,[(2.5,79),(3,76),(3.5,74)])]
        for i,L in F:
            for q,m in L:
                t=(B+i)*4+q
                if v==0: add('zheng',t,1,m,70); add('zheng',t+.02,1,m-12,56)
                else: add('dizi',t,.46,m+(12 if m<76 else 0),70); cc('dizi',t-.02,11,78); cc('dizi',t-.02,21,0)
        if v==1: gliss((B+7)*4+3.0,True,11,.085,56)
        for i in(8,10) if v else ():
            add('zhengt',(B+i)*4,2,69,60); add('zhengt',(B+i)*4+2,2,67,60)
else:
    # B：二胡主奏，弦樂、撥奏、長笛，打擊很少
    for b,(x,y) in zip((0,1,2,3),(('e','g'),('a','B'),('a','g'),('B','e'))):
        for h,k in enumerate((x,y)):
            r,ch=C[k]; add('bass',b*4+h*2,1.6,r-12 if r>45 else r,76)
            for i,q in enumerate([0,1,2,3]):
                m=fit(b*4+h*2+i*.5,1,ch[q],ch)
                if m: add('zheng',b*4+h*2+i*.5,1.5,m,64+(8 if i==0 else 0))
            if b>1:
                for m in ch[1:3]: add('cellos',b*4+h*2-.12,2.1,m,60); 
    perc(0,[(0,DA,84),(0,CR,46),(2,DA,58)]); perc(1,[(0,DA,66),(2,DA,60),(3,ED,54),(3.5,ED,60)]); solo('flute',mel(2,10,12),12,86); perc(3,[(2,DA,70),(3,XL,46)])
    for v,B in enumerate((4,16)):
        solo('erhu',mel(B,0,8),0,100) if v==0 else solo('flute',mel(B,0,8),12,92)
        solo('erhu',mel(B+8,8,12),0,102); solo('flute',mel(B+8,8,12),12,76,orn=0)
        for b in range(B,B+12):
            i=b-B; ch=i>=8; bassline(b,86 if ch else 76,walk=ch); pad(b,72 if ch else 60 if v or i>=4 else 50); offbeat(b,58 if ch else 50)
            if v or ch or i%2==0: zheng_arp(b,0,62 if ch else 54); zheng_arp(b,1,58 if ch else 50)
            perc(b,[(0,DA,80 if ch else 60),(2,DA,62 if ch else 44),(3,WB,34)]+([(0,CR,48)] if i==8 else [])+([(2,XL,50)] if i==11 else []))
        for i,L in((1,[(2.5,76),(3,79),(3.5,76)]),(3,[(2.5,74),(3,76),(3.5,79)]),(5,[(2.5,79),(3,76),(3.5,74)])):
            for q,m in L: add('zheng',(B+i)*4+q,1,m,64)
def smooth_mono(L):      # 單音樂器：後一個音不可以早於前一個音結束太多
    L.sort(); 
    for a,b in zip(L,L[1:]):
        if a[0]+a[1]>b[0]+.06: a[1]=max(.05,b[0]+.05-a[0])
MONO={'dizi','erhu','flute'}
ring(T['zheng'])
for p in T:
    if p in MONO: smooth_mono(T[p])
    for n in T[p]:
        s=.004 if p in('perc','bass') else .008; n.append(max(-.022,min(.022,random.gauss(0,s)))/BEAT); n[3]=int(max(20,min(127,n[3]+random.gauss(0,3.5))))
json.dump(T,open(OUT+'/notes.json','w'))
ADV=dict(dizi=.02,erhu=.035,flute=.03)          # 慢起音的樂器提早一點點，聽起來才在拍上（秒）
for p,L in T.items():
    ev=[]
    for r in range(2):
        o=r*LOOP+4
        for t,d,m,v,j in L: a=t+o+j-ADV.get(p,0)*SP/BEAT*(1/SP); ev+=[(a,2,mido.Message('note_on',note=m,velocity=v)),(a+d,1 if p not in MONO else 3,mido.Message('note_off',note=m,velocity=0))]
        for t,c,v in CC.get(p,[]): ev.append((t+o-ADV.get(p,0)/BEAT,0,mido.Message('control_change',control=c,value=v)))
    ev.append((0,0,mido.Message('control_change',control=11,value=100))); ev.append((2*LOOP+4+12,9,mido.Message('note_off',note=0,velocity=0)))
    ev.sort(key=lambda e:(round(e[0]*TPB),e[1])); mf=mido.MidiFile(ticks_per_beat=TPB); tr=mido.MidiTrack(); mf.tracks.append(tr); tr.append(mido.MetaMessage('set_tempo',tempo=round(BEAT/SP*1e6))); last=0
    for a,_,m in ev: k=round(a*TPB); tr.append(m.copy(time=max(0,k-last))); last=max(last,k)
    mf.save(f'{OUT}/{p}.mid'); r=subprocess.run([os.path.abspath('sfizz/x/bin/Release/sfizz_render.exe'),'--sfz',f'v2/sfz/{p}.sfz','--midi',f'{OUT}/{p}.mid','--wav',f'{OUT}/{p}_raw.wav','-s',str(SR),'-q','3','-p','128','-b','128','--use-eot'],capture_output=True,text=True,errors='replace',creationflags=0x4000)
    if r.returncode: print(p,'失敗',r.stdout[-300:],r.stderr[-300:]); continue
    x,_=sf.read(f'{OUT}/{p}_raw.wav',always_2d=True); a=round((LOOP+4)*BEAT/SP*SR); n=round(LOOP*BEAT/SP*SR); x=x[a:a+n] if len(x)>=a+n else np.pad(x[a:],((0,a+n-len(x)),(0,0))); sf.write(f'{OUT}/{p}.wav',x,SR,subtype='FLOAT'); os.remove(f'{OUT}/{p}_raw.wav'); print(p,len(L),'音','peak',round(float(abs(x).max()),3),'rms',round(20*np.log10(np.sqrt((x**2).mean())+1e-9),1))
