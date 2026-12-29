"""混音：平衡、聲像、房間殘響、輕壓縮、限制器；輸出 v2(b)_music。python mix.py A|B [倍速]"""
import sys,json,os,subprocess,numpy as np,soundfile as sf,pyloudnorm as pl
from pedalboard import Pedalboard,Reverb,Compressor,Limiter,HighpassFilter,LowShelfFilter,HighShelfFilter,PeakFilter,Gain
V=sys.argv[1]; SP=float(sys.argv[2]) if len(sys.argv)>2 else 1.; tag=V+('' if SP==1 else 'f'); d=f'v2/stem/{tag}/'; SR=48000
# 目標響度(LUFS，有聲段)、聲像(-1左..1右)、殘響量、低切
S=dict(dizi=(-17.5,-.12,.20,300),erhu=(-16.8,.14,.22,170),flute=(-17.8,-.14,.22,240),zheng=(-25.5,-.38,.18,110),zhengt=(-30,-.3,.25,150),pizz=(-29.5,.36,.2,140),
 bass=(-26.5,0,.05,35),cellos=(-31,.28,.25,80),violins=(-31,-.3,.28,180),perc=(-25,.04,.16,30))
if V=='B': S.update(cellos=(-28.5,.28,.28,80),violins=(-28,-.3,.3,180),perc=(-29,.04,.2,30),zheng=(-26.5,-.38,.2,110))
m=pl.Meter(SR); mix=0; send=0; STEM={}
for p,(L,pan,rv,hp) in S.items():
    f=d+p+'.wav'
    if not os.path.exists(f): continue
    x,_=sf.read(f,always_2d=True); n=len(x); x=np.vstack([x,x,x]).astype(np.float32)
    fx=[HighpassFilter(hp)]
    if p in('dizi','flute'): fx+=[PeakFilter(3200,-1,1)]
    if p in('zheng','pizz'): fx+=[HighShelfFilter(3000,3)]
    if p=='bass': fx+=[PeakFilter(700,4,.7)]
    if p=='erhu': fx+=[PeakFilter(2600,-2,1.2),PeakFilter(450,1.5,.8)]
    if p in('dizi','erhu','flute'): fx+=[Compressor(-26,2.2,12,140)]
    if p=='perc': fx+=[LowShelfFilter(110,-3),HighShelfFilter(2500,4),Compressor(-22,2,8,120)]
    x=Pedalboard(fx)(x.T,SR).T
    g=10**((L-m.integrated_loudness(x[n:2*n]))/20) if p!='zhengt' else 10**((L-20*np.log10(np.sqrt((x[n:2*n][abs(x[n:2*n]).max(1)>1e-3]**2).mean())))/20)
    x=x*g; a=(pan+1)*np.pi/4; mono=x.mean(1); w=.55; y=np.stack([(mono+(x[:,0]-mono)*w)*np.cos(a)*1.414,(mono+(x[:,1]-mono)*w)*np.sin(a)*1.414],1).astype(np.float32)
    STEM[p]=y[n:2*n]; mix=mix+y; send=send+y*rv
wet=Pedalboard([HighpassFilter(220),Reverb(room_size=.52,damping=.55,wet_level=1,dry_level=0,width=1),HighShelfFilter(6000,-3)])(send.T,SR).T
y=mix+wet*1.1; y=Pedalboard([Compressor(-17,1.6,25,200)])(y.astype(np.float32).T,SR).T
for _ in range(4):
    g=10**((-14-m.integrated_loudness(y[n:2*n]))/20); z=Pedalboard([Limiter(-1.8,90)])((y*g).astype(np.float32).T,SR).T
    y=y*g if abs(m.integrated_loudness(z[n:2*n])+14)<.15 else y*g*10**((-14-m.integrated_loudness(z[n:2*n]))/20)
    z=Pedalboard([Limiter(-1.8,90)])(y.astype(np.float32).T,SR).T
o=z[n:2*n]; pad=round(.25*SR); w=z[n-pad:2*n+pad]
name={'A':'v2_music','B':'v2b_music'}[V]+('' if SP==1 else '_fast'); sf.write(f'v2/{name}.wav',w,SR,subtype='PCM_24')
ff=lambda *a:subprocess.run(['ffmpeg','-v','error','-y','-i',f'v2/{name}.wav',*a],check=True)
ff('-b:a','192k',f'{name}.mp3'); ff('-ar','32000','-b:a','80k',f'v2/{name}_game80.mp3'); ff('-ar','32000','-b:a','64k',f'v2/{name}_game64.mp3')
os.makedirs('v2/mixstem',exist_ok=True); [sf.write(f'v2/mixstem/{tag}_{p}.wav',s,SR) for p,s in STEM.items()]
for f in (f'v2/{name}.wav',f'{name}.mp3',f'v2/{name}_game80.mp3',f'v2/{name}_game64.mp3'):
    q,sr=sf.read(f,always_2d=True) if f.endswith('wav') else (np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-f','f32le','-ac','2','-ar','48000','-'],capture_output=True).stdout,np.float32).reshape(-1,2),48000)
    from scipy.signal import resample_poly; tp=abs(resample_poly(q,4,1)).max(); print(f,os.path.getsize(f)//1024,'KB',round(len(q)/sr,3),'s LUFS',round(pl.Meter(sr).integrated_loudness(q.astype(float)),2),'真峰值dB',round(20*np.log10(tp),2),'滿刻度取樣',int((abs(q)>=.999).sum()))
k=int(.02*SR); r=lambda a:20*np.log10(np.sqrt((a**2).mean())); print('接縫：跳差',np.abs(o[0]-o[-1]).max().round(4),'平常相鄰最大差',np.abs(np.diff(o,axis=0)).max().round(3),'前後20ms音量',r(o[-k:]).round(1),r(o[:k]).round(1))
