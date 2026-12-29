"""用量到的音高、音量產生 SFZ：每個取樣都修正音準、統一音量"""
import json,re,os,sys; sys.path.insert(0,'my'); from samp import info
import glob
S='../../smp/'; N=dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)
def nm(s): return N[s[0].upper()]+(1 if '#' in s else 0)-(1 if len(s)>2 and s[1]=='b' else 0)+12*(int(s[-1])+1)
def cents(r,m):
    f=r['midi']; 
    if f is None: return 0
    d=f-m; d-=12*round(d/12); return round(-100*d) if abs(d)<.6 else 0
def ranges(ms):
    ms=sorted(set(ms)); o={}
    for i,m in enumerate(ms): o[m]=((ms[i-1]+m)//2+1 if i else 0,(m+ms[i+1])//2 if i+1<len(ms) else 127)
    return o
def w(n,t): open(f'v2/sfz/{n}.sfz','w').write(t)
rel=lambda p:'../../'+p.replace('\\','/')
# 笛子：句首用原本的起音，句中連奏跳過起音的雜音；cc21 抖音、cc11 力度
t='<global> amp_veltrack=35 amplitude_oncc11=100 amplitude_smoothcc11=25 bend_up=200 bend_down=-200 bend_smooth=8 lfo01_freq=5.1 lfo01_delay=0.16 lfo01_fade=0.22 lfo01_pitch_oncc21=30 lfo01_volume_oncc21=2.2 polyphony=4\n'
for trig,off,att in (('first',.075,.018),('legato',.24,.012)):
    t+=f'<group> trigger={trig} group=1 off_by=1 off_mode=time off_time=0.075 ampeg_attack={att} ampeg_release=0.075\n'
    for m in range(74,92):
        src={79:78,80:78,76:78,77:78,86:84,87:84,88:90,89:90}.get(m,m) if trig=='first' else m; O=max(off,.33) if m in(79,80,81) and trig=='legato' else .15 if m==81 or src==84 else off
        r=info(f'smp/dizi/{src:03d}.wav'); from soundfile import read; import numpy as np
        x,sr=read(r['p']); x=x if x.ndim==1 else x.mean(1); from samp import f0; g=[f0(x[int(a*sr):int(a*sr)+4800],sr,300,2500) for a in (.4,.6,.9,1.2)]; r['midi']=float(np.median([69+12*np.log2(v/440) for v in g])); rms=20*np.log10(np.sqrt((x[int(.3*sr):int(1.2*sr)]**2).mean()))
        t+=f'<region> sample={rel(r["p"])} key={m} pitch_keycenter={src} tune={cents(r,src)} volume={-12-rms:.1f} offset={int(O*sr)}\n'
w('dizi',t)
# 二胡：長弓＋起音疊短弓，連奏時跳過長弓的慢起音
t='<global> amp_veltrack=30 amplitude_oncc11=100 amplitude_smoothcc11=30 bend_up=200 bend_down=-200 bend_smooth=8 lfo01_freq=5.7 lfo01_delay=0.14 lfo01_fade=0.2 lfo01_pitch_oncc21=38 lfo01_volume_oncc21=1.4\n'
import soundfile as sf,numpy as np
E={}
for p in glob.glob('smp/erhu/Samples/sus/*rr1.wav'):
    m=nm(re.search(r'erhu_([a-g]b?\d)',p)[1])-12; E[m]=p
for trig,off,att in (('first',.10,.05),('legato',.36,.018)):
    t+=f'<group> trigger={trig} group=1 off_by=1 off_mode=time off_time=0.11 ampeg_attack={att} ampeg_release=0.12\n'
    for m,p in sorted(E.items()):
        r=info(p); x,sr=sf.read(p,always_2d=True); x=x.mean(1); rms=20*np.log10(np.sqrt((x[int(.35*sr):int(1.1*sr)]**2).mean())); t+=f'<region> sample={rel(p)} key={m} pitch_keycenter={m} tune={cents(r,m)} volume={-18-rms:.1f} offset={int((max(off,.32 if trig=="first" else .42) if m in(69,74,76) else off)*sr)}\n'
t+='<group> group=2 off_by=2 off_time=0.05 off_mode=time ampeg_attack=0.004 ampeg_hold=0.1 ampeg_decay=0.22 ampeg_sustain=0 ampeg_release=0.1 amp_veltrack=90\n'
for m in E:
    ps=sorted(glob.glob('smp/erhu/Samples/stac/'+os.path.basename(E[m]).replace('sus_rr1','stac_rr*'))); k=len(ps)
    for i,p in enumerate(ps): r=info(p); t+=f'<region> sample={rel(p)} key={m} pitch_keycenter={m} tune={cents(r,m)} volume={-13-r["pk"]:.1f} offset={max(0,int((r["on"]-8)/1000*r["sr"]))} seq_length={k} seq_position={i+1}\n'
w('erhu',t)
# 彈撥（越南箏，和古箏同類）：兩層力度；另有搖指
D={}
for p in glob.glob('smp/vcsl/*_1.wav'):
    q=re.match(r'([A-Ga-g]#?\d)_(mf|f|Trem)_1',os.path.basename(p)); 
    if q: D[(nm(q[1])+12,q[2])]=p
R=ranges([m for m,_ in D]); t='<global> amp_veltrack=80 ampeg_release=0.28 ampeg_attack=0.001\n'; t2='<global> amp_veltrack=70 amplitude_oncc11=100 amplitude_smoothcc11=40 ampeg_release=0.18 ampeg_attack=0.03\n'
def tune(p,m,a=.12,b=.6):
    x,sr=sf.read(p,always_2d=True); x=x.mean(1); r=info(p,False); from samp import f0; f=440*2**((m-69)/12); v=[f0(x[int((r['on']/1000+q)*sr):int((r['on']/1000+q)*sr)+int((.2 if m<50 else .06)*sr)],sr,f*.8,f*1.25) for q in np.arange(a,b,.08)]; v=[1200*np.log2(z/f) for z in v if z==z]; return (round(-float(np.median(v))) if v else 0),r,x,sr
for (m,k),p in sorted(D.items()):
    c,r,x,sr=tune(p,m,.12,.6 if k!='Trem' else 4); lo,hi=R[m]
    if k=='Trem': rms=20*np.log10(np.sqrt((x[int(1.5*sr):int(4*sr)]**2).mean())); t2+=f'<region> sample={rel(p)} lokey={lo} hikey={hi} pitch_keycenter={m} tune={c} volume={-20-rms:.1f} offset={int(1.5*sr)}\n'
    else: t+=f'<region> sample={rel(p)} lokey={lo} hikey={hi} pitch_keycenter={m} tune={c} volume={-9-r["pk"]:.1f} {"hivel=84" if k=="mf" else "lovel=85"} offset={max(0,int((r["on"]-2)/1000*sr))}\n'
    if abs(c)>15: print('箏 取樣偏差',m,k,-c)
w('zheng',t); w('zhengt',t2)
# 管弦：撥奏、低音提琴撥奏、弦樂長音墊底
def multi(name,rx,oct_,hdr,sus=None,norm=-9):
    L={}
    for p in glob.glob('smp/vsco/*.wav'):
        q=re.match(rx,os.path.basename(p))
        if q: L.setdefault(nm(q[1])+oct_,[]).append(p)
    R=ranges(L); t='<global> '+hdr+'\n'
    for m,ps in sorted(L.items()):
        for i,p in enumerate(sorted(ps)):
            c,r,x,sr=tune(p,m,.1,.5) if not sus else tune(p,m,2,3.5); 
            if sus: v=norm-20*np.log10(np.sqrt((x[int(sus*sr):int((sus+2)*sr)]**2).mean())); o=int(sus*sr)
            else: v=norm-r['pk']; o=max(0,int((r['on']-3)/1000*sr))
            if abs(c)>20: print(name,'取樣偏差',m,-c,os.path.basename(p))
            t+=f'<region> sample={rel(p)} lokey={R[m][0]} hikey={R[m][1]} pitch_keycenter={m} tune={c} volume={v:.1f} offset={o} seq_length={len(ps)} seq_position={i+1}\n'
    w(name,t); print(name,sorted(L))
multi('pizz',r'ViolaEns_pizz_([A-G]#?\d)_v2_rr\d',12,'amp_veltrack=80 ampeg_release=0.35')
multi('cpizz',r'pizzT_([A-G]#?\d)_v2_RR\d',12,'amp_veltrack=80 ampeg_release=0.4')
multi('bass',r'BKCtbss_Pizz_((?:A#0(?=_v3)|C1(?=_v3)|E1(?=_v3)|D1|F#1|G#1|A1|C#2|E2))_v\d_rr\d',12,'amp_veltrack=80 ampeg_release=0.25')
multi('cellos',r'susvib_([A-G]#?\d)_v1_1',12,'amp_veltrack=60 amplitude_oncc11=100 amplitude_smoothcc11=60 ampeg_attack=0.14 ampeg_release=0.3',2.2,-22)
multi('violins',r'VlnEns_susVib_([A-G]#?\d)_v1',12,'amp_veltrack=60 amplitude_oncc11=100 amplitude_smoothcc11=60 ampeg_attack=0.16 ampeg_release=0.35',3.0,-22)
multi('flute',r'LDFlute_susvib_([A-G]#?\d)_v1_1',12,'amp_veltrack=35 amplitude_oncc11=100 amplitude_smoothcc11=25 ampeg_attack=0.03 ampeg_release=0.12',.45,-15)
# 打擊：36 大鼓心 38 鼓邊 40 鼓框 42 小鑼 44 小鈸(悶) 46 大鈸 48 梆子 50 大鑼
P=[(36,'smp/fs/856550.wav',1,75,'',-3),(36,'smp/fs/856549.wav',76,127,'',-3),(38,'smp/fs/856552.wav',1,75,'',-4),(38,'smp/fs/856551.wav',76,127,'',-4),(40,'smp/fs/856557.wav',1,127,'seq_length=2',-6),(40,'smp/fs/856558.wav',1,127,'seq_length=2 seq_position=2',-6),
 (42,'smp/vcsl/gong_2_f.wav',1,127,'transpose=9 ampeg_decay=0.9 ampeg_sustain=0 pitcheg_attack=0.12 pitcheg_start=0 pitcheg_decay=9 pitcheg_sustain=100 pitcheg_depth=45',-4),
 (44,'smp/vcsl/cymbal_crash1_short1.wav',1,127,'seq_length=2 ampeg_decay=0.7 ampeg_sustain=0',-2),(44,'smp/vcsl/cymbal_crash1_short2.wav',1,127,'seq_length=2 seq_position=2 ampeg_decay=0.7 ampeg_sustain=0',-2),(46,'smp/vcsl/cymbal_crash1_mf1.wav',1,127,'ampeg_decay=2.6 ampeg_sustain=0',-3),
 (48,'smp/vcsl/wood_click_f_rr1.wav',1,127,'seq_length=2',-3),(48,'smp/vcsl/wood_click_f_rr2.wav',1,127,'seq_length=2 seq_position=2',-3),(50,'smp/vcsl/gong_mf.wav',1,127,'ampeg_decay=4 ampeg_sustain=0',-8)]
t='<global> amp_veltrack=85 loop_mode=one_shot\n'
for k,p,a,b,x,v in P: r=info(p,False); t+=f'<region> sample={rel(p)} key={k} pitch_keycenter={k} lovel={a} hivel={b} volume={v-r["pk"]:.1f} offset={max(0,int((r["on"]-2)/1000*r["sr"]))} {x}\n'
w('perc',t)
