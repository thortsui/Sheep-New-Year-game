# -*- coding: utf-8 -*-
"""羊年遊戲專用模型：年獸羊、羊毛團、羊毛噴飛三段。
造型函式來自 tools/kit.py（3D 模型庫的黏土風工具）與 cats/_sheep_lib.py（節錄自模型庫 farm_var、fx_wind）。
單位公尺、Z 朝上、正面朝 -Y；輸出 glb 後是 Y 朝上、正面朝 +Z。"""
exec(compile(open(os.path.join(os.path.dirname(__file__),'_sheep_lib.py'),encoding='utf8').read(),'_sheep_lib','exec'),globals())
MATS['fang']=(.32,0,'clay',.24,None,1,.06) # 牙與眼白：同 gloss，帶一點自發光，在嘴裡才不會被環境遮蔽壓成灰色
WOOL='#f5ecdc';RED='#b9352a';DRED='#8c2622';GOLD='#e0a83c';LGOLD='#f7d880'
FL=[('#b92f22','#f08a2c'),('#cf4526','#f7ac3a'),('#e2662a','#ffd257')] # 火焰鬃毛：根→尖
N_=lambda *a:np.array(a,float)
KS=lambda s:'.L' if s>0 else '.R'
def flame(p,d,l,r,k=1,up=(0,0,1),bow=.28,n=6,mat='fur',sm=2):
    """一束火焰毛：從 p 往 d 長 l，中段鼓、尾端往 up 翹並收尖"""
    p,d,up=N_(*p),U(d),N_(*up);q=tube([tuple(p-d*r*.7),tuple(p+d*l*.3-up*l*bow*.25),tuple(p+d*l*.68-up*l*bow*.02),tuple(p+d*l+up*l*bow)],[r*.85,r*1.1,r*.72,r*.07],n,FL[k][0],mat,sm=sm)
    m=(len(q.V)-2)//n;t=np.r_[np.repeat(np.linspace(0,1,m),n),0,1][:,None]**1.15;q.C=rgb(FL[k][0])*(1-t)+rgb(FL[k][1])*t;q.crease=120;return q
def fluffs(L):
    """小毛球：[(位置,半徑)]，低面數但平滑"""
    o=[]
    for i,(p,q) in enumerate(L):x=ball(q,shade(WOOL,.015*(i%3-1)),'knit',9).at(*p);x.crease=180;o.append(x)
    return o
def swirl(a,c,n,r,w,col,sd=1,turn=1.5,lift=.6,flat=0):
    """貼在羊毛表面的祥雲渦紋（黏土條）"""
    n=U(n);u=U(np.cross(n,(0,0,1)));v=np.cross(n,u);P=[]
    for i in range(22):
        t=i/21;an=sd*(t*TAU*turn)+math.pi*(.5-.5*sd);q=r*(1-.84*t);p=N_(*c)+(u*cos(an)+v*sin(an))*q;h=a.bb.ray_cast(Vector(tuple(p+n*.3)),Vector(tuple(-n)));p=np.array(h[0]) if h[0] is not None else p;P.append(p)
    P=np.array(P);k=(P-N_(*c))@n;P+=np.outer((np.percentile(k,70)-k)*flat,n) # flat＝往平面拉齊，免得陷進毛球縫裡
    for _ in range(2):P[1:-1]=(P[:-2]+2*P[1:-1]+P[2:])/4
    return tube([tuple(p+n*w*lift) for p in P],lambda t:w*(.55+.6*sin(pi*min(1,.15+t*.8))),5,col,'clay',sm=1)
# ==================== 年獸羊：羊的長臉與蓬毛，年獸特徵（火焰、小獠牙、渦紋、金蹄）只當點綴 ====================
def _fr(n):return Vector((0,-1,0)).rotation_difference(Vector(tuple(n))).to_matrix().to_4x4()
@M('nian_sheep','年獸羊','年獸羊')
def _():
    SK,SKD,LEGC,LEGD,LINE,FANG='#f0d6b4','#d2a680','#efd5b3','#a9744c','#7a4436','#fdf5e4'
    R0=N_(.36,.47,.35);z=.71;hs=.57;lr=.058
    a=A(WOOL,'knit',N=40,T=3000,sm=2);C=N_(0,.03,z)
    a.b(ball(1,WOOL,'knit',20,tuple(R0*.97)).at(*C),*[ball(.128+.02*((i*7)%5)/4,shade(WOOL,.018*(i%3-1)),'knit',10).at(*(C+d*R0*N_(.97,1.0,.97))) for i,d in enumerate(fib(40))],ball(.13,WOOL,'knit').at(0,R0[1]*1.12,z+R0[2]*.2));a.build().under('#ecc9a4',.2,1)
    # ---------- 頭：長楔形羊臉 ----------
    NP=N_(0,-.7,1.0);hr=.24;b=A(SK,'clay',T=2000,N=50,sm=3);b.head(NP,hr,0,14);b.skull((.84,.95,.86))
    b.h(tube([(0,-.3,.0),(0,-.85,-.04),(0,-1.34,-.2),(0,-1.68,-.33)],[.7,.6,.46,.35],18,SK,'clay',sm=2).sc((.95,1,1)),ball(1,SK,'clay',14,(.31,.21,.22)).at(0,-1.75,-.31),*both(lambda q:ball(1,SK,'clay',12,(.19,.21,.16)).at(q*.14,-1.71,-.52)),*both(lambda q:ball(1,SK,'clay',12,(.26,.3,.2)).at(q*.5,-.6,.47)));b.sn=N_(0,-1.72,-.4)
    B0=N_(0,-.31,z+.12);b.b(tube([tuple(B0),tuple((B0+NP)/2+N_(0,-.02,0)),tuple(NP)],[hr*.95,hr*.84,hr*.74],14,WOOL,'clay'));b.build();b.under(SKD,.25,1)
    # 臉上的紋：眼周、鼻樑
    for q in(-1,1):b.dot((q*.6,-.66,.2),(.44,.46,.47),'#d0523a',True)
    b.dot((0,-1.08,.42),(.13,.56,.24),'#d0523a',True);b.dot((0,-2.0,-.32),(.25,.26,.17),'#dd9a84',True)
    b.mask(lambda V:np.minimum(np.minimum(-.5-V[:,2],-.6-V[:,1]),np.minimum(.27-np.abs(V[:,0]),V[:,1]+1.78)),'#5c1a20',True)
    H=lambda *p:b.hx(*p)
    for q in(-1,1):
        o=N_(q*.55,-.66,.24);n=U((q*.72,-1,.06));er=.35
        H(ball(er,'#fbf4e4','fang',16)._m(_fr(n)).at(*o),*[x._m(_fr(n)).at(*o) for x in(ball(1,'#f2a51e','gloss',14,(.225,.07,.225)).at(-q*.03,-er*.85,-.02),ball(1,'#1b1614','gloss',12,(.175,.045,.09)).at(-q*.03,-er*1.02,-.02),ball(.05,'#fffdf6','gloss',7).at(-.07,-er*1.1,.07))])
        lid=ball(er*1.12,'#c04a34','clay',14);lid.F=[f for f in lid.F if np.mean([lid.V[i][2] for i in f])>er*.55];H(lid.rot(12,q*14,0)._m(_fr(n)).at(*o))
        H(tube([(q*.18,-1.06,.56),(q*.42,-1.06,.72),(q*.7,-.9,.88),(q*.94,-.66,1.16)],[.075,.125,.1,.01],7,GOLD,'fur',sm=3).grad('#e8622c','#ffc94a'))
        # 斜細縫鼻孔
        hp=lambda x,zz:(lambda h:np.array(h[0])+N_(0,-.004,0) if h[0] is not None else N_(x,-1.9,zz))(b.bv.ray_cast(b.M@Vector((x,-4,zz)),(b.M.to_3x3()@Vector((0,1,0))).normalized()))
        L_=lambda P,r:b.x(tube([tuple(hp(*k)) for k in P],[k*hr for k in r],6,LINE,'clay',sm=2).skin('head'))
        L_([(q*.07,-.36),(q*.13,-.3),(q*.2,-.23)],[.018,.034,.014])
        # Y 形鼻縫的一臂與嘴線
        L_([(q*.085,-.4),(q*.045,-.44),(0,-.49)],[.013,.017,.019]);L_([(0,-.58),(q*.09,-.63),(q*.19,-.61),(q*.26,-.54)],[.018,.018,.017,.009])
    b.x(tube([tuple(hp(0,k)) for k in(-.48,-.53,-.59)],.019*hr,6,LINE,'clay',sm=2).skin('head'))
    H(*both(lambda q:tube([(q*.29,-1.46,-.48),(q*.315,-1.5,-.66),(q*.3,-1.53,-.84)],[.062,.052,.01],7,FANG,'fang',sm=2)))
    # 下顎
    JW=lambda q:q._m(b.M).skin('jaw')
    j=fuse(tube([(0,-.3,-.48),(0,-.9,-.53),(0,-1.42,-.6)],[.38,.34,.23],14,SK,'clay',sm=2),ball(1,SK,'clay',12,(.2,.18,.18)).at(0,-1.5,-.6),voxel=.05,smooth=3,mat='clay');j.V[:,2]=np.minimum(j.V[:,2],-.5-.06*np.clip((-.9-j.V[:,1])/.5,0,1));k=sum(len(f)-2 for f in j.F);j=simplify(j,min(1,560/k));top=(j.V[:,2]>-.53-.06*np.clip((-.9-j.V[:,1])/.5,0,1))&(np.abs(j.V[:,0])<.22)&(j.V[:,1]>-1.58);j.C=np.where(top[:,None],rgb('#5c1a20'),rgb(SKD))
    b.x(JW(j),JW(tube([(0,-.6,-.53),(0,-1.05,-.54),(0,-1.4,-.58)],[.14,.16,.09],9,'#e8808a','gloss',sm=2,flat=.35)),*[JW(ball(1,FANG,'fang',7,(.045,.04,.055)).at(x,-1.58,-.57)) for x in(-.08,.0,.08)])
    # 葉片耳：水平外伸，在捲角前面
    b.ears('ov',.74,.2,1.3,.29,97,-.2,0,-10,inn='#d9573c',col=SK,th=.36)
    # 羊毛：頭頂一大團、額前瀏海、臉頰一圈
    H(*fluffs([(d*N_(.58,.56,.34)+N_(0,.12,.92),.37) for d in fib(10,-.2,1)]+[((x,-.5,.86-.5*x*x),.25) for x in(-.3,0,.3)]+[((q*x,y,zz),r) for q in(-1,1) for x,y,zz,r in((.74,.12,-.28,.33),(.6,-.02,-.64,.33),(.3,.02,-.86,.33),(.72,.36,.12,.33))]))
    # 大捲角：在耳朵後面，往外旋開
    for q in(-1,1):
        m=32;t=np.linspace(0,1,m);pp=np.linspace(-.75,6.0,m);Q=[(q*(.46+1.5*x**.95),.68+(1.02-.48*x)*sin(p),.3+(1.02-.48*x)*cos(p)) for x,p in zip(t,pp)];rr=[(.42*(1-x)**.62+.03)*(1+.085*(1 if i%2 else -1)*(x<.95)) for i,x in enumerate(t)]
        h=tube(Q,rr,10,GOLD,'clay',sm=1);ti=np.r_[np.repeat(np.arange(m),10),0,m-1];x=(ti/(m-1))[:,None];h.C=np.clip((rgb('#dc9a34')*(1-x)+rgb(LGOLD)*x)*np.where(ti%2,1.06,.76)[:,None],0,1);h.crease=75;H(h)
    # 頸部羊毛（跟著脖子動，低頭時蓋住接縫）
    ln=lambda t:B0*(1-t)+NP*t
    b.x(*[q.skin('neck') for q in fluffs([(ln(t)+N_(.2*cos(w),.03,.2*sin(w)),.12) for t in(.3,.7) for w in np.linspace(-2.75,-.39,4)]+[(ln(t)+N_(x,.1,.16-2.5*x*x),.125) for t in(.2,.52,.84) for x in(-.13,0,.13)])])
    g=G();top=lambda x,y:np.array(a.bb.ray_cast(Vector((x,y,3)),Vector((0,0,-1)))[0])
    # 頸後短火焰：全部綁 chest，低頭時整排留在背上，不會裂開
    n,sp=7,.21
    for i in range(n):x=sp*(2*i/(n-1)-1);p=top(x,-.2+.05*(x/sp)**2);g.add(flame(p-N_(0,0,.03),(x*2.2,.45,1),.17*(1-.3*(x/sp)**2),.05,i%3,up=(0,.6,.5),bow=.22,n=6).skin('chest'))
    for q in(-1,1):
        for y,zz,r,sd,k in((-.02,.8,.12,1,'spine'),(.25,.72,.095,-1,'hips'),(.1,.57,.07,1,'spine')):g.add(swirl(a,(q*.3,y,zz),(q,0,.12),r,.022,GOLD if sd>0 else RED,sd*q,flat=.6).skin('chest','spine','hips'))
    # ---------- 四腿 ----------
    X=.189;ys=(-.28,.31);LEG=[];hh=.075;F,Bk,gr=POSE['stand']
    for i,q in enumerate((-1,1)):
        for f in(1,0):
            S=N_(q*X,ys[0] if f else ys[1],hs);P,d=fpath(S,hs,*F[i],1) if f else bpath(S,hs,*Bk[i],1);LEG.append((f,q,[x.copy() for x in P]));low=('frontLower' if f else 'backFoot')+KS(q);e=P[-1]
            g.add(hf(e,d,lr*1.1,hh,GOLD,1).mat('gloss').skin(low));P[-1]=e+N_(0,0,hh*.7);P=[N_(q*X*.8,S[1]+(.07 if f else -.03),z-.06)]+P
            bn=[x+KS(q) for x in(('frontUpper','frontLower') if f else('backUpper','backLower','backFoot'))];L=tube([tuple(x) for x in P],[lr*1.0,lr*1.3]+[lr*1.02]*(len(P)-3)+[lr*.95],10,LEGC,'clay',sm=4);L.paint(lambda x,y,k:mix(LEGD,LEGC,max(0,min(1,(k-.04)/.24))));g.add(L.skin(*bn))
            c=e+N_(0,0,hh*1.25)
            g.add(flame(c+N_(0,lr*.75,0),(0,1,.5),.11,.034,1,bow=.3,n=6).skin(low))
            g.add(tube([(e[0],e[1]-lr*1.24,.002),(e[0],e[1]-lr*1.14,hh*.95)],[.011,.006],5,'#6a3a18','gloss',sm=1).skin(low),torus(lr*1.12,.015,RED,'clay',14,5).at(e[0],e[1],hh*1.2).skin(low))
            # 腿根的蓬毛
            g.add(*[k.skin(bn[0]) for k in fluffs([((q*X,S[1]+(0 if f else .02),.44),.115)]+([((q*X*.97,S[1]-.02,.54),.105)] if f else []))])
    # ---------- 火焰尾 ----------
    tb=N_(0,.56,z+.09);TP=[tb,tb+N_(0,.1,.1),tb+N_(0,.13,.26),tb+N_(0,.06,.44)]
    for i in range(5):
        t=TAU*i/5;o=N_(cos(t)*.055,sin(t)*.045,0);P=[tuple(TP[0]+o*.5),tuple(TP[1]+o),tuple(TP[2]+o*1.35),tuple(TP[3]+o*(1.9 if i%2 else 1.2)+N_(0,0,-.1*(i%3)))];x=tube(P,[.045,.062,.05,.004],7,FL[i%3][0],'fur',sm=3);x.crease=120;m=(len(x.V)-2)//7;t_=np.r_[np.repeat(np.linspace(0,1,m),7),0,1][:,None];x.C=rgb(FL[i%3][0])*(1-t_)+rgb(FL[i%3][1])*t_;g.add(x.skin('tail*'))
    # ---------- 骨架 ----------
    a.C=N_(0,-.225,z);a.H=N_(0,.31,z);a.B=B0;a.mid=(a.C+a.H)/2;a.R3=(.3325,.35,.3325);a.nr=hr*.9;a.lr=lr;a.LG=LEG;a.M=b.M;a.sn=b.sn;a.J=[];a.trunk()
    a.jc('tail',TP,'hips','tail',.05);a.j('jaw',b.W((0,-.28,-.5)),b.W((0,-1.6,-.66)),'head',None,.05);a.J+=b.J
    R=Rig('quadruped');[R.bone(n,h,t,p,r,ph) for n,h,t,p,ph,r in a.J]
    a.P.skin('hips','spine','chest').noise(.03);b.P.skin('chest','neck','head').noise(.04)
    # 脖子切出來改用羊毛材質：變澎時身體放大會撐開脖子，才會跟著羊毛一起發亮
    import copy;nk=copy.deepcopy(b.P);nk.m='knit';nk.C=np.tile(rgb(WOOL),(len(nk.V),1));far=(np.linalg.norm(b.P.V-NP,axis=1)>hr*1.05)&(b.P.V[:,1]>-.72);isn=[all(far[i] for i in f) for f in b.P.F]
    nk.F=[f for f,k in zip(b.P.F,isn) if k];b.P.F=[f for f,k in zip(b.P.F,isn) if not k]
    return G(a.P,b.P,nk,*b.e,g),dict(rig=R,wob=.6,ao=.55,origin=(0,0,0))
# ==================== 羊毛 ====================
def puffy(r,seed=0,n=9,col=WOOL,core=.72,vox=.13,T=700,sc=(1,1,1),lump=.42,far=(.6,.76)):
    """蓬鬆羊毛團：幾顆大小不一的毛球融成一塊"""
    q=random.Random(seed);P=[ball(r*core,col,'knit',14)]
    for i,d in enumerate(fib(n)):P.append(ball(r*lump*q.uniform(.82,1.2),shade(col,.02*(i%3-1)),'knit',10).at(*((d+N_(q.uniform(-.25,.25),q.uniform(-.25,.25),q.uniform(-.25,.25))*(n<12))*r*q.uniform(*far))))
    p=fuse(*P,voxel=r*vox,smooth=2,mat='knit');k=sum(len(f)-2 for f in p.F);p=simplify(p,T/k) if k>T else p;p.crease=70;return p.sc(sc)
@M('wool_ball','羊毛團','羊毛')
def _():
    r=.165;p=puffy(r,3,22,vox=.068,T=3700,lump=.36,core=.74,far=(.76,.86),sc=(1.06,1.0,.92));lo=p.V[:,2].min();p.V[:,2]=np.maximum(p.V[:,2],lo+.018);p.noise(.03)
    t=np.clip((p.V[:,2]-lo)/(2*r*.92),0,1)[:,None];p.C=p.C*(1-.16*(1-t)**2*N_(.4,.8,1.1))
    class Q:bb=BVHTree.FromPolygons(p.V.tolist(),[tuple(f) for f in p.F])
    g=G(p)
    def top(x,y):h=Q.bb.ray_cast(Vector((x,y,1)),Vector((0,0,-1)));return np.array(h[0])
    # 頭上一小撮年獸火焰毛、身側紅金渦紋、幾根翹出來的毛捲
    c=top(0,.02);g.add(*[flame(c+N_(x,y,-.012),(x*9,y*9+.12,1),l,.027,k,up=(x*2,.7,.4),bow=.26,n=8,sm=3) for x,y,l,k in((0,0,.15,2),(-.028,.0,.1,1),(.028,.004,.105,0))])
    for az,el,rr,col,sd in((-24,6,.058,GOLD,1),(42,-8,.045,RED,-1),(152,8,.056,GOLD,1),(-112,2,.046,RED,-1)):
        d=D_(az,el);g.add(swirl(Q,d*r*.8,d,rr,.0088,col,sd,lift=.9,turn=1.4,flat=.8))
    for i,(az,el) in enumerate(((-75,38),(80,30),(10,48),(185,42),(-150,-12),(118,-14))):
        d=D_(az,el);h=Q.bb.ray_cast(Vector(tuple(d*.4)),Vector(tuple(-d)))[0];h=np.array(h);u=U(np.cross(d,(0,0,1)))*(1 if i%2 else -1);v=np.cross(d,u);P=[h+d*(-.012+.036*min(1,k/4))+u*(.032*sin(k*.72)*(1-.06*k))+v*(.032*(1-cos(k*.72))*(1-.06*k)) for k in range(9)];g.add(tube([tuple(x) for x in P],lambda t:.0125*(1-.7*t),6,'#fffaf0','knit',sm=2))
    return g.on(),dict(wob=.5,ao=.8,origin=(0,0,0))
# ==================== 羊毛噴飛：起／盛／散 ====================
# 原點＝爆開的中心（被打中的點），不貼地；tuft0～tuft13 在三段裡是同一撮毛，方向一致，程式把骨頭沿「離原點的方向」移動即可
TD=[(-90,8),(-52,34),(-128,30),(-14,12),(-166,16),(28,38),(152,40),(62,10),(118,8),(-90,64),(90,58),(-40,-24),(-142,-22),(75,-26)]
TK=[1.12,.92,1.0,1.05,.9,.86,1.0,1.02,.88,1.05,.92,.8,.86,.78]
def tuft(r,i,strand=2,T=330):
    """一撮毛：小毛團＋墨邊＋翹出的毛絲；第 3、7、11 撮帶火焰毛"""
    p=puffy(r,20+i,9,lump=.4,core=.66,vox=.17,T=T,sc=((1.15,.92,.9),(.92,1.1,.95),(1,.95,1.15))[i%3]);p.C=np.clip(p.C*(.93+.07*(fnm(p)@LIGHT))[:,None],0,1);g=G(p,hull(p,r*.075,seed=i,var=.5));q=random.Random(i)
    for k in range(strand):
        d=U((q.uniform(-1,1),q.uniform(-1,1),q.uniform(-.5,1)));u=U(np.cross(d,(.3,.2,1)));v=np.cross(d,u);g.add(tube([tuple(d*r*(.78+.19*m)+(u*sin(m*1.1)+v*(1-cos(m*1.1)))*r*.34) for m in range(7)],lambda t:r*.12*(1-.78*t),5,'#fffaf0','knit',sm=2))
    if i%4==3:g.add(*[flame((x*r*.4,0,r*.55),(x*.8,.1,1),r*(1.25-.35*abs(x)),r*.24,(i//4+n)%3,bow=.25,n=6,sm=2) for n,x in enumerate((-1,0,1))])
    return g
class FX:
    def __init__(s):s.R=Rig('prop');s.R.bone('root',(0,0,0),(0,0,.12),r=.3);s.g=G()
    def add(s,n,o,at=(0,0,0)):c=N_(*at);s.R.bone(n,c,c+N_(0,0,.12),'root',.3);s.g.add(G(o).skin(n));return s
    def out(s):return s.g,dict(ground=False,ao=0,wob=0,origin=(0,0,0),rig=s.R,tile=.42)
def dash(az,el,r0,r1,w,k=None,o=.006,bow=0):
    """由中心往外的速度線；k＝色盤（紅金），不給＝墨"""
    a,b=pt(az,el,r0),pt(az,el,r1);u=U(np.cross(b-a,(0,0,1)));P=lambda t:a+(b-a)*t+u*bow*sin(pi*t);nn=U(np.cross(b-a,u));s=stroke(P,w,k,.55,8,mat='xf' if k else 'xk',N=nn,a=.62,b=.3)
    return G(s,hull(s,o,var=.2)) if k else s
RG_=['#a51f0c','#e2502a','#f7a531','#ffe08a']
@M('fx_wool_burst_1','羊毛噴飛一 鼓起','羊毛特效')
def _():
    f=FX();c=puffy(.2,5,12,vox=.12,T=1500,sc=(1.12,1.12,.86));f.add('core',G(c,hull(c,.014,seed=2)))
    for i,((a,e),k) in enumerate(zip(TD,TK)):p=pt(a,e,.235*(.92+.1*k));f.add('tuft%d'%i,tuft(.085*k,i,1,260).rot(0,0,i*47).at(*p),p)
    f.add('streak',[dash(a+18,e*.8+4,.34,.34+l,.017,RG_ if j%2 else None) for j,((a,e),l) in enumerate(zip(TD[:10],(.13,.1,.15,.09,.12,.1,.14,.1,.12,.13)))]);return f.out()
@M('fx_wool_burst_2','羊毛噴飛二 炸開','羊毛特效')
def _():
    f=FX();q=random.Random(4)
    for i,((a,e),k) in enumerate(zip(TD,TK)):
        p=pt(a,e,.62*k);f.add('tuft%d'%i,tuft(.15*(.82+.3*((i*5)%7)/6),i,2,300).rot(i*31%90-45,i*53%80-40,i*47).at(*p),p)
    # 中間鬆開的毛絮（小、大小懸殊）
    S=[]
    for i,(a,e) in enumerate(dirs(8,3,-40,80,20)):r=.045+.05*q.random();x=puffy(r,40+i,6,vox=.22,T=130);S.append(G(x,hull(x,.007,seed=i)).at(*pt(a,e,.2+.16*q.random())))
    f.add('fluff',S)
    f.add('streak',[dash(a,e,.17,.62*k-.17,.03*(.7+.5*(i%3)/2),RG_ if i%3 else None,bow=.02*(-1)**i) for i,((a,e),k) in enumerate(zip(TD,TK))])
    f.add('spark',[dash(a,e,.72+.1*(i%2),.92+.13*(i%3),.016,None if i%2 else RG_) for i,(a,e) in enumerate(dirs(9,8,-15,75,40))]);return f.out()
@M('fx_wool_burst_3','羊毛噴飛三 飄散','羊毛特效')
def _():
    f=FX()
    for i,((a,e),k) in enumerate(zip(TD,TK)):
        p=pt(a,e*.8,.86*k)+N_(0,0,-.2-.05*(i%3));r=.12*(.72+.34*((i*5)%7)/6);t=tuft(r,i,3,240).rot(i*67%120-60,i*41%100-50,i*47)
        c=cat_(p+N_(.0,0,r*1.5),p+N_(.05*(-1)**i,0,r*1.5+.07),p+N_(-.03*(-1)**i,0,r*1.5+.14),p+N_(.02*(-1)**i,0,r*1.5+.2))
        f.add('tuft%d'%i,G(t.at(*p),stroke(c,.0085,None,.5,8,N=(0,1,0),a=.5,b=.5) if i%2==0 else None),p)
    S=[]
    for i,(a,e) in enumerate(dirs(12,6,-30,70,10)):
        p=pt(a,e,.32+.3*((i*.618)%1))+N_(0,0,-.1);r=.045;S.append(tube([tuple(p+N_(r*sin(m*.9)*(1+.15*m),r*.6*cos(m*1.3),r*.55*m)) for m in range(7)],lambda t:.013*(1.1-abs(t-.5)*1.7),5,'#fffaf0' if i%3 else FL[1][0],'knit',sm=2))
    return f.add('fluff',S).out()
def cat_(*p):
    p=np.array(p,float);n=len(p)-1
    def f(u):
        x=max(0,min(.99999,u))*n;i=int(x);t=x-i;g=lambda k:p[max(0,min(n,k))];a,b,c,d=g(i-1),g(i),g(i+1),g(i+2);return .5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3)
    return f
