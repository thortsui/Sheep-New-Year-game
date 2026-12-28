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
@M('nian_sheep','年獸羊','年獸羊')
def _():
    R0=N_(.35,.5,.34);z=.71;hs=.57;br=.12;lr=.062
    # ---------- 羊毛身體（做法同大角公羊） ----------
    a=A(WOOL,'knit',N=42,T=3150,sm=3);C=N_(0,.03,z)
    a.b(ball(1,WOOL,'knit',20,tuple(R0)).at(*C),*[ball(br,shade(WOOL,.018*(i%3-1)),'knit',10).at(*(C+d*R0*N_(.94,.98,.94))) for i,d in enumerate(fib(46))],ball(br,WOOL,'knit').at(0,R0[1]*1.1,z+R0[2]*.2));a.build().under('#e3b48c',.15,1)
    # ---------- 頭 ----------
    NP=N_(0,-.7,1.0);hr=.24;b=A(RED,'clay',T=2450,N=46,sm=4);b.head(NP,hr,0,8);b.skull((1.02,.98,.95))
    b.h(tube([(0,-.35,.02),(0,-.9,-.1),(0,-1.32,-.18)],[.72,.6,.5],18,RED,'clay',sm=2).sc((1.02,1,.86)),ball(1,RED,'clay',18,(.54,.42,.4)).at(0,-1.36,-.14),*both(lambda s:ball(1,RED,'clay',14,(.3,.34,.27)).at(s*.33,-1.26,-.3)),*both(lambda s:ball(1,RED,'clay',14,(.36,.26,.22)).at(s*.46,-.68,.62)));b.sn=N_(0,-1.42,-.16)
    B0=N_(0,-R0[1]*.62,z+.12);b.b(tube([tuple(B0),tuple((B0+NP)/2+N_(0,-.02,0)),tuple(NP)],[hr*.95,hr*.86,hr*.78],14,RED,'clay'));b.build()
    b.under(DRED,.2,1).dot((0,-1.6,-.1),(.62,.62,.5),'#d9543a',True)
    b.mask(lambda V:np.minimum(np.minimum(-.36-V[:,2]-.12*np.abs(V[:,0]),-.55-V[:,1]),.44-np.abs(V[:,0])),'#5c1a20',True) # 上顎內側
    H=lambda *p:b.hx(*p)
    # 大眼：白眼球、金虹膜、羊的橫瞳孔；火焰眉
    for s in(-1,1):
        o=N_(s*.5,-.8,.36);n=U((s*.42,-1,.1));er=.42;T_=lambda q,t=0:q._m(Vector((0,-1,0)).rotation_difference(Vector(tuple(n))).to_matrix().to_4x4())
        H(ball(er*1.22,'#e8963a','clay',16,(1,.55,1)).at(0,.09,0)._m(Vector((0,-1,0)).rotation_difference(Vector(tuple(n))).to_matrix().to_4x4()).at(*o))
        H(ball(er,'#fbf4e4','fang',18).at(*o),T_(ball(1,'#f2a51e','gloss',16,(.235,.08,.235)).at(-s*.03,-er*.86,-.04)).at(*o),T_(ball(1,'#1b1614','gloss',14,(.17,.05,.1)).at(-s*.03,-er*1.0,-.04)).at(*o),T_(ball(.062,'#fffdf6','gloss',8).at(-.09,-er*1.04,.07)).at(*o))
        # 上眼皮：往內壓低，看起來兇
        lid=ball(er*1.12,DRED,'clay',14);lid.F=[f for f in lid.F if np.mean([lid.V[i][2] for i in f])>er*.6];H(lid.rot(20,s*20,0)._m(Vector((0,-1,0)).rotation_difference(Vector(tuple(n))).to_matrix().to_4x4()).at(*o))
        br_=tube([(s*.15,-1.2,.56),(s*.4,-1.2,.8),(s*.7,-1.02,1.02),(s*.98,-.72,1.36)],[.085,.14,.11,.012],8,GOLD,'fur',sm=4);H(br_.grad('#f0962c',LGOLD))
        H(tube([(s*.3,-1.12,.78),(s*.44,-1.06,.98),(s*.5,-.92,1.24)],[.07,.08,.01],7,'#f0962c','fur',sm=3))
    b.nostrils(26,16,.105,'#5c1a20')
    H(tube([tuple((lambda q:q[0]+q[1]*.012)(b.hit(0,e,b.sn))) for e in(14,0,-14,-28)],.028,6,'#5c1a20','clay',sm=1)) # 人中（羊的裂唇）
    # 上獠牙與門牙
    FANG='#fbf1dc'
    H(*both(lambda s:tube([(s*.42,-1.2,-.36),(s*.47,-1.27,-.64),(s*.44,-1.31,-.95)],[.115,.095,.012],9,FANG,'fang',sm=3)),*both(lambda s:tube([(s*.17,-1.55,-.38),(s*.17,-1.59,-.56)],[.075,.04],8,FANG,'fang',sm=2)))
    # 下顎：自己一根骨頭
    jm=np.array(b.M);JW=lambda q:q._m(b.M).skin('jaw')
    j=fuse(tube([(0,-.3,-.62),(0,-.8,-.7),(0,-1.26,-.66)],[.42,.42,.36],16,RED,'clay',sm=2).sc((1.05,1,1)),ball(1,RED,'clay',14,(.38,.26,.3)).at(0,-1.29,-.62),voxel=.055,smooth=3,mat='clay');j.V[:,2]=np.minimum(j.V[:,2],-.56-.05*np.clip(1-np.abs(j.V[:,0])/.3,0,1));j=simplify(j,min(1,900/(2*len(j.F))));top=j.V[:,2]>-.63
    j.C=np.where((top&(np.abs(j.V[:,0])<.36)&(j.V[:,1]>-1.44))[:,None],rgb('#5c1a20'),rgb('#d9543a'))
    b.x(JW(j),JW(tube([(0,-.55,-.6),(0,-.92,-.57),(0,-1.2,-.56)],[.2,.23,.12],12,'#e8808a','gloss',sm=3,flat=.4)),*[JW(tube([(s*.31,-1.27,-.64),(s*.37,-1.42,-.46),(s*.34,-1.5,-.2)],[.085,.07,.012],8,FANG,'fang',sm=3)) for s in(-1,1)],*[JW(ball(1,FANG,'fang',8,(.055,.045,.075)).at(x,-1.44+.25*x*x,-.55)) for x in(-.12,0,.12)])
    # 下巴火焰鬚
    b.x(*[JW(flame((x,-1.0+.25*abs(x),-.92),(x*.9,-.15+.35*abs(x),-1),.62-.5*abs(x),.13,k,up=(0,-1,.1),bow=.3,n=7,sm=2)) for x,k in((-.24,1),(.24,1),(0,2))])
    # 耳朵
    b.ears('ov',.86,.12,1.3,.34,104,.32,0,-8,inn='#f0a070',col=RED,th=.38)
    # 頭頂羊毛＋額前金焰
    H(*fluffs([(d*N_(.55,.52,.36)+N_(0,.2,.98),.36) for d in fib(10,-.2,1)]))
    H(*[flame((x,-.66,.8),(x*1.6,-.55,1),l,.13,k,up=(0,.9,.5),bow=.22,n=8,sm=3) for x,l,k in((-.2,.5,1),(.2,.5,1),(0,.78,2))])
    # 大捲角：金色、有環紋
    for s in(-1,1):
        pp=np.linspace(-.62,5.75,35);t=np.linspace(0,1,35);Q=[(s*(.56+1.22*x**.8),.42+(1.12-.5*x)*sin(p),.1+(1.12-.5*x)*cos(p)) for x,p in zip(t,pp)];rr=[(.43*(1-x)**.7+.035)*(1+.075*(1 if i%2 else -1)*(x<.93)) for i,x in enumerate(t)]
        h=tube(Q,rr,10,GOLD,'clay',sm=1);m=len(Q);ti=np.r_[np.repeat(np.arange(m),10),0,m-1];x=(ti/(m-1))[:,None];h.C=(rgb('#d08f2c')*(1-x)+rgb(LGOLD)*x)*np.where(ti%2,1.06,.8)[:,None];h.C=np.clip(h.C,0,1);h.crease=75;H(h)
    # 臉頰、下巴後方的羊毛
    H(*fluffs([((s*x,y,zz),q_) for s in(-1,1) for x,y,zz,q_ in((.78,-.02,-.42,.33),(.52,.05,-.8,.36),(.74,.34,-.1,.34),(.8,.45,.3,.3))]))
    b.x(*[q.skin('neck') for q in fluffs([(B0*(1-t)+NP*t+N_(.19*cos(w),.02,.2*sin(w)),.105) for t in(.35,.72) for w in np.linspace(-2.7,-.44,4)]+[(B0*(1-t)+NP*t+N_(x,.1,.165-.5*abs(x)*abs(x)*6),.115) for t in(.28,.58,.86) for x in(-.13,0,.13)])])
    # ---------- 火焰鬃毛：頭後、頸、胸三圈，再沿背脊一排 ----------
    ax=U(NP-B0);g=G();rd=random.Random(8)
    for r_,(cen,rx,rz,n,l,lean,bone,a0,a1) in enumerate((((NP+N_(0,.25,.02)),.17,.2,13,.38,.62,'neck',-20,200),((NP*.35+B0*.65)+N_(0,.13,.0),.24,.25,13,.38,.85,'chest',-42,222),(B0+N_(0,.06,.02),.29,.28,9,.3,1.05,'chest',28,152))):
        for i in range(n):
            an=math.radians(a0+(a1-a0)*(i+(0 if r_<2 else .5))/(n-1 if r_<2 else n));d=N_(cos(an),lean+rd.uniform(-.08,.08),sin(an));p=cen+N_(cos(an)*rx,0,sin(an)*rz);kk=l*rd.uniform(.85,1.12)*(.76+.26*max(0,sin(an)));g.add(flame(p,d,kk,.062,(i+r_)%3,n=6-(r_>0),up=(0,.25,1) if sin(an)>-.2 else (0,-.2,.6)).skin(bone))
    for i in range(6):
        y=-.16+.125*i;q=a.bb.ray_cast(Vector((0,y,3)),Vector((0,0,-1)))[0];k=['chest','chest','spine','spine','hips','hips'][i]
        for x in(-.055,.055) if i<5 else(0,):g.add(flame((x*(1-.1*i),y+(.05 if x>0 else 0),q[2]-.02),(x*4,.75,.8),.27-.022*i,.055,(i+(x>0))%3,up=(0,.1,1)).skin(k))
    # 身側祥雲渦紋
    for s in(-1,1):
        for y,zz,r,sd,k in((-.02,.8,.12,1,'spine'),(.25,.72,.095,-1,'hips'),(.12,.58,.07,1,'spine')):g.add(swirl(a,(s*.3,y,zz),(s,0,.12),r,.022,GOLD if sd>0 else RED,sd*s).skin('chest','spine','hips'))
    # ---------- 四腿：紅腿、金蹄、腳踝火焰 ----------
    X=R0[0]*.54;ys=(-R0[1]*.56,R0[1]*.62);LEG=[];hh=.07
    F,Bk,gr=POSE['stand']
    for i,s in enumerate((-1,1)):
        for f in(1,0):
            S=N_(s*X,ys[0] if f else ys[1],hs);P,d=fpath(S,hs,*F[i],1) if f else bpath(S,hs,*Bk[i],1);LEG.append((f,s,[x.copy() for x in P]));low=('frontLower' if f else 'backFoot')+KS(s);e=P[-1]
            g.add(hf(e,d,lr*1.08,hh,GOLD,1).mat('gloss').skin(low));P[-1]=e+N_(0,0,hh*.7);P=[N_(s*X*.96,S[1],z-.02)]+P
            bn=[x+KS(s) for x in(('frontUpper','frontLower') if f else('backUpper','backLower','backFoot'))];L=tube([tuple(x) for x in P],[lr*1.35,lr*1.4]+[lr*1.06]*(len(P)-3)+[lr],12,RED,'clay',sm=4);L.paint(lambda x,y,q:mix(DRED,RED,max(0,min(1,q/.35))));g.add(L.skin(*bn))
            c=e+N_(0,0,hh*1.25)
            for t,l,k in((90,.17,1),(35,.13,0),(145,.13,2)):an=math.radians(t);dd=N_(cos(an),sin(an),.5);g.add(flame(c+N_(cos(an),sin(an),0)*lr*.75,dd,l,.034,k,bow=.3,n=6,sm=2).skin(low))
            g.add(tube([(e[0],e[1]-lr*1.22,.002),(e[0],e[1]-lr*1.12,hh*.95)],[.011,.006],5,'#6a3a18','gloss',sm=1).skin(low)) # 分蹄線
            g.add(torus(lr*1.12,.016,GOLD,'clay',16,6).at(e[0],e[1],hh*1.25).skin(low))
    # ---------- 火焰尾 ----------
    tb=N_(0,R0[1]*1.12,z+.09);TP=[tb,tb+N_(0,.1,.1),tb+N_(0,.13,.26),tb+N_(0,.06,.44)]
    for i in range(5):
        t=TAU*i/5;o=N_(cos(t)*.055,sin(t)*.045,0);sp=1+.0*i;P=[tuple(TP[0]+o*.5),tuple(TP[1]+o*1.0),tuple(TP[2]+o*1.35),tuple(TP[3]+o*(1.9 if i%2 else 1.2)+N_(0,0,-.1*(i%3)))];q=tube(P,[.045,.062,.05,.004],7,FL[i%3][0],'fur',sm=3);q.crease=120;m=(len(q.V)-2)//7;t_=np.r_[np.repeat(np.linspace(0,1,m),7),0,1][:,None];q.C=rgb(FL[i%3][0])*(1-t_)+rgb(FL[i%3][1])*t_;g.add(q.skin('tail*'))
    # ---------- 骨架（名稱同模型庫 quadruped，多一根 jaw） ----------
    a.C=N_(0,-R0[1]*.45,z);a.H=N_(0,R0[1]*.62,z);a.B=B0;a.mid=(a.C+a.H)/2;a.R3=(R0[0]*.95,R0[0],R0[0]*.95);a.nr=hr*.9;a.lr=lr;a.LG=LEG;a.M=b.M;a.sn=b.sn;a.J=[];a.trunk()
    a.jc('tail',TP,'hips','tail',.05);a.j('jaw',b.W((0,-.28,-.5)),b.W((0,-1.34,-.66)),'head',None,.05);a.J+=b.J
    R=Rig('quadruped');[R.bone(n,h,t,p,r,ph) for n,h,t,p,ph,r in a.J]
    a.P.skin('hips','spine','chest').noise(.04);b.P.skin('chest','neck','head').noise(.05)
    T_=G(a.P,b.P,*b.e,g)
    if os.environ.get('SHEEP_COUNT'):
        import collections;c=collections.Counter()
        for q in T_.parts():c[(q.m,str(getattr(q,'bind','')))]+=sum(len(f)-2 for f in q.F)
        for k,v in c.most_common(14):print(v,k)
    return T_,dict(rig=R,wob=.6,ao=.85,origin=(0,0,0))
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
