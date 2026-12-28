# -*- coding: utf-8 -*-
"""共用造型函式。原樣節錄自 3D 模型庫 cats/farm_var.py（四足動物）與 cats/fx_wind.py（墨筆特效），只供 sheep_year.py 載入。"""
BK='#26282c';WH='#f3f0e8';PK='#e2a09a';np_=np
def U(v):v=np.asarray(v,float);return v/(np.linalg.norm(v)+1e-12)
def D_(az,el):a,e=math.radians(az),math.radians(el);return np.array([sin(a)*cos(e),-cos(a)*cos(e),sin(e)])
def earc(w,l,c,m):
    e=lathe([(0,-.12*l),(w*.8,-.1*l),(w,.06*l),(w*.86,.36*l),(w*.55,.7*l),(w*.24,.93*l),(0,l)],16,c,m,sm=2);e.crease=120;return e
def both(f):return[f(-1),f(1)]
class A:
    """一隻動物：b()＝融合的身體零件；h()＝融合的頭部零件；x()/hx()＝另外插上的零件；mask() 切出清楚的花紋邊界"""
    def __init__(s,c,mat='fur',N=42,T=4600,sm=5,uni=False,sep=0):s.uni=uni;s.sep=sep;s.fh=[];s.c=c;s.m=mat;s.N=N;s.T=T;s.sm=sm;s.f=[];s.e=[];s.paws=[];s.M=Matrix();s.sn=np.zeros(3);s.P=None;s.J=[];s.LG=[];s.tf=0;s.C=None
    def b(s,*p):s.f+=p;return s
    def x(s,*p):s.e+=p;return s
    def head(s,pos,r,turn=0,pitch=0,roll=0):
        q=math.radians;s.M=Matrix.Translation(tuple(pos))@Matrix.Rotation(q(turn),4,'Z')@Matrix.Rotation(q(pitch),4,'X')@Matrix.Rotation(q(roll),4,'Y')@Matrix.Scale(r,4);return s
    def h(s,*p):
        (s.fh if s.sep else s.f).extend([q._m(s.M) for q in p]);return s
    def hx(s,*p,b='head'):
        for q in p:
            if not q:continue
            q._m(s.M);[k.skin(b) for k in q.parts() if not getattr(k,'bind',None)];s.e.append(q)
        return s
    def j(s,n,h,t,p=None,ph=None,r=None):s.J.append((n,np.array(h,float),np.array(t,float),p,ph,r));return s
    def jc(s,n,P,p,ph,r=None):
        for i in range(len(P)-1):s.j(f'{n}_{i}',P[i],P[i+1],p if i==0 else f'{n}_{i-1}',ph,r)
        return s
    def trunk(s):
        """軀幹、頸、頭、四肢的骨頭（名稱同 kit.quadruped）"""
        J=s.J;s.J=[];rc,rb,rh=s.R3;o=s.W((0,0,0));sc=s.M.to_scale()[0];n=s.W(s.sn if np.linalg.norm(s.sn)>.1 else (0,-1,0))
        s.j('hips',s.H,s.mid,None,None,rh*.8).j('spine',s.mid,s.C,'hips',None,rb*.82).j('chest',s.C,s.B,'spine',None,rc*.8).j('neck',s.B,o,'chest',None,s.nr*.85).j('head',o,n,'neck',None,sc*.8)
        for f,q,P in s.LG:
            k='.L' if q>0 else '.R';P=[np.array(x,float) for x in P];P[0]=P[0]*.85+P[1]*.15
            if f:s.j('frontUpper'+k,P[0],P[1],'chest',None,s.lr).j('frontLower'+k,P[1],P[-1],'frontUpper'+k,None,s.lr)
            else:s.j('backUpper'+k,P[0],P[1],'hips',None,s.lr).j('backLower'+k,P[1],P[2],'backUpper'+k,None,s.lr).j('backFoot'+k,P[2],P[3],'backLower'+k,None,s.lr)
        s.J+=J
    def L(s,V):Mi=np.array(s.M.inverted());return V@Mi[:3,:3].T+Mi[:3,3]
    def W(s,p):return np.array(s.M@Vector(tuple(p)))
    def skull(s,sc=(1,1,1),col=None):return s.h(ball(1,col or s.c,s.m,24,sc))
    def snout(s,l,w,z=-.25,t=.75,hz=.85,col=None,y0=-.45):
        """l＝鼻尖離頭心的距離，w＝根部半徑，t＝尖端比例"""
        c=col or s.c;r=w*t;e=-(l-r);s.h(tube([(0,y0,0),(0,(y0+e)/2,0),(0,e,0)],[w,(w+r)/2,r],16,c,s.m,sm=2).sc((1,1,hz)).at(0,0,z),ball(r,c,s.m,16,(1,1,hz)).at(0,e,z));s.sn=np.array([0,e,z]);return s
    def _fz(s,parts,N,T,uni):
        g=G(*parts);lo,hi=g.box_();v=float((hi-lo).max())/N;p=fuse(g,voxel=v,smooth=s.sm,mat=s.m);n=sum(len(f)-2 for f in p.F)
        if n>T*1.1 and uni:p=fuse(g,voxel=v*sqrt(n/T),smooth=max(2,s.sm-2),mat=s.m)  # 有花紋的：網格要均勻，不用減面
        elif n>T:p=simplify(p,T/n)
        p.V[:,2]=np.maximum(p.V[:,2],0);T_=[]
        for f in p.F:T_+=[(f[0],f[i],f[i+1]) for i in range(1,len(f)-1)]
        p.F=T_;return p
    def build(s):
        """sep>0：頭用自己的細網格另外融合（頭相對身體很小時用），數字是頭的面數"""
        p=s._fz(s.f,s.N,s.T,s.uni);s.bv=s.bb=BVHTree.FromPolygons(p.V.tolist(),p.F)
        if s.sep:
            q=s._fz(s.fh,30,s.sep,False);s.bv=BVHTree.FromPolygons(q.V.tolist(),q.F);n=len(p.V);p.F=p.F+[tuple(i+n for i in f) for f in q.F];p.V=np.concatenate([p.V,q.V]);p.C=np.concatenate([p.C,q.C])
        s.P=p;F=np.array(p.F);n=np.cross(p.V[F[:,1]]-p.V[F[:,0]],p.V[F[:,2]]-p.V[F[:,0]]);vn=np.zeros_like(p.V)
        for i in range(3):np.add.at(vn,F[:,i],n)
        s.vn=vn/(np.linalg.norm(vn,axis=1,keepdims=True)+1e-12)
        if s.C is not None and s.LG:s.trunk()
        return s
    def stick(s,p,off=0):
        """把點貼到身體表面"""
        q=s.bb.find_nearest(Vector(tuple(p)));return np.array(q[0])+U(np.array(p)-np.array(q[0]))*off if q[0] is not None else np.array(p)
    def under(s,col,lo=.1,hi=.75,fn=None):
        """朝下的面漸層成肚色"""
        w=np.clip((-s.vn[:,2]-lo)/(hi-lo),0,1)
        if fn is not None:w=w*fn(s.P.V)
        s.P.C=s.P.C*(1-w[:,None])+rgb(col)*w[:,None];return s
    def back(s,col,lo=.3,hi=1,k=.8):
        w=np.clip((s.vn[:,2]-lo)/(hi-lo),0,1)[:,None]*k;s.P.C=s.P.C*(1-w)+rgb(col)*w;return s
    def mask(s,fn,col,head=False):
        """fn(V)>0 的地方塗 col，沿等值線切開三角形，邊界清楚。head=True 時 V 是頭部座標"""
        p=s.P;V=p.V;f=np.asarray(fn(s.L(V) if head else V),float);f=np.where(np.abs(f)<1e-9,1e-9,f);c=rgb(col);NV=list(V);NC=list(p.C);F=[];vm={};em={}
        def vp(i):
            if i not in vm:vm[i]=len(NV);NV.append(V[i]);NC.append(c)
            return vm[i]
        def ep(i,j,k):
            if i>j:i,j=j,i
            q=(i,j,k)
            if q not in em:t=min(.96,max(.04,f[i]/(f[i]-f[j])));em[q]=len(NV);NV.append(V[i]*(1-t)+V[j]*t);NC.append(c if k else p.C[i]*(1-t)+p.C[j]*t)
            return em[q]
        for t in p.F:
            k=[f[i]>0 for i in t];n=sum(k)
            if n==0:F.append(t)
            elif n==3:F.append(tuple(vp(i) for i in t))
            else:
                o=k.index(True) if n==1 else k.index(False);a,b_,d=t[o],t[(o+1)%3],t[(o+2)%3];K=n==1;q=vp if K else (lambda i:i);w=(lambda i:i) if K else vp
                F.append((q(a),ep(a,b_,K),ep(a,d,K)));u,v=ep(a,b_,not K),ep(a,d,not K);F.append((u,w(b_),w(d)));F.append((u,w(d),v))
        p.V=np.array(NV);p.C=np.array(NC);p.F=F;return s
    def dot(s,c,r,col,head=False):
        c=np.asarray(c,float);r=np.asarray(r,float)*np.ones(3);return s.mask(lambda V:1-(((V-c)/r)**2).sum(1),col,head)
    def picks(s,n,gap,seed=1,ok=None):
        """依面積在整個表面取點（大三角形中間也取得到）"""
        R=np.random.default_rng(seed);V=s.P.V;F=np.array([f[:3] for f in s.P.F]);ar=np.linalg.norm(np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]),axis=1);f=F[R.choice(len(F),n*25,p=ar/ar.sum())];w=R.dirichlet((1,1,1),len(f));Q=(V[f]*w[:,:,None]).sum(1);o=[]
        for q in Q:
            if (ok is None or ok(q)) and (not o or ((np.array(o)-q)**2).sum(1).min()>gap*gap):o.append(q)
            if len(o)>=n:break
        return np.array(o)
    def pick(s,n,gap,seed=1,ok=None):
        """在表面平均挑點"""
        R=random.Random(seed);V=s.P.V;I=[i for i in range(len(V)) if ok is None or ok(V[i])];R.shuffle(I);o=[]
        for i in I:
            if all(((V[i]-q)**2).sum()>gap*gap for q in o):o.append(V[i])
            if len(o)>=n:break
        return np.array(o)
    def spots(s,Q,r,col,ring=None,seed=0):
        R=random.Random(seed);rr=np.array([r*R.uniform(.75,1.2) for _ in Q])
        def f(V):
            d=np.linalg.norm(V[:,None]-Q[None],axis=2)/rr;e=1-d.min(1);return np.minimum(e,d.min(1)-ring) if ring else e
        return s.mask(f,col)
    def sock(s,col,r,which=None):
        for i,q in enumerate(s.paws):
            if which is None or i in which:s.dot(q,r,col)
        return s
    def hit(s,az,el,c=(0,0,0)):
        """從頭內某點往外射，回傳表面點與法線（頭部座標）"""
        R=s.M.to_3x3();o=s.M@Vector(tuple(c));d=(R@Vector(D_(az,el))).normalized();x=s.bv.ray_cast(o,d);r=s.M.to_scale()[0]
        if x[0] is None:return np.array(c)+D_(az,el)*.5,D_(az,el)
        n=x[1] if x[1].dot(d)>0 else -x[1];return np.array(s.M.inverted()@x[0]),U(np.array(R.transposed()@n)/r)
    def eyes(s,az=32,el=18,r=.17,iris=None,slit=None,sink=.42,ring=None,lid=None,c=(0,0,0)):
        for k in(-1,1):
            p,n=s.hit(k*az,el,c);o=p-n*r*sink
            if ring:s.hx(ball(1,ring,s.m,14).sc((r*1.45,r*1.45,r*.6)).aim(n).at(*(p-n*r*.3)))
            s.hx(ball(r,iris or '#1b1614','gloss',14).at(*o))
            if iris:s.hx(ball(1,'#15110f','gloss',12).sc((r*(slit or .7),r*.4,r*.72)).rot(0,0,0).at(0,-r*.72,0)._m(Vector((0,-1,0)).rotation_difference(Vector(U(n+np.array([0,-.5,0])))).to_matrix().to_4x4()).at(*o))
            s.hx(ball(r*.3,'#fbf8f2','gloss',8).at(*(o+U(U(n+np.array([0,-.5,0]))+np.array([-.35,-.1,.5]))*r*(1.02 if iris else .88))))
            if lid:s.hx(tube([tuple(o+U(n*.75+np.array([t*.8,0,.75-.3*t*t]))*r*1.08) for t in(-1,-.5,0,.5,1)],r*.24,6,lid,s.m,sm=1))
        return s
    def nose(s,r=.17,el=28,col='#2b2220',sc=(1.3,.75,.9),up=0):
        r*=.86;p,n=s.hit(0,el+8,s.sn);s.hx(ball(r,col,'gloss',14,sc).at(*(p-n*r*.25+np.array([0,0,up]))));s.np=p;return s
    def mouth(s,w=55,el=-18,smile=14,r=.035,col='#4a3029',phil=True,c=None):
        c=s.sn if c is None else c;el-=14;P=[]
        for i in range(9):t=i/4-1;p,n=s.hit(t*w,el+smile*(abs(t)**1.6)-(6*(1-abs(abs(t)-.5)*2) if phil else 0),c);P.append(tuple(p+n*r*.2))
        s.hx(tube(P,r,6,col,'clay',sm=1))
        if phil:
            a=[];[a.append(tuple((lambda q:q[0]+q[1]*r*.2)(s.hit(0,e,c)))) for e in(el,el+12,el+24)];s.hx(tube(a,r*.9,6,col,'clay',sm=1))
        return s
    def nostrils(s,az=22,el=20,r=.07,col='#5a3a34'):
        for k in(-1,1):p,n=s.hit(k*az,el,s.sn);s.hx(ball(1,col,'clay',10).sc((r,r*1.3,r*.45)).aim(n).at(*p))
        return s
    def ears(s,kind,x,z,l,w,roll=20,y=.05,pitch=0,yaw=0,col=None,inn=PK,th=.42,fuse_=False,k=.66):
        c=col or s.c
        for q in(-1,1):
            if kind=='tri':e=G(earc(w,l,c,s.m).sc((1,th,1)));i=earc(w*k,l*k*1.08,inn or c,s.m).sc((1,th,1)).at(0,-w*th*(1-k)*1.45,l*.04)
            else:e=G(ball(1,c,s.m,16,(w,w*th,l/2)).at(0,0,l*.42));i=ball(1,inn or c,s.m,14,(w*k,w*th*k,l/2*k)).at(0,-w*th*(1-k)*1.4,l*.44)
            if fuse_:s.h(e.rot(pitch,q*roll,q*yaw).at(q*x,y,z));e=G()
            if inn:e.add(i.rot(pitch,q*roll,q*yaw).at(q*x,y,z) if fuse_ else i)
            bn='ear.L' if q>0 else 'ear.R';T=G(Part([(0,0,l*t) for t in((0,.45,.92) if l>1.3 else (0,.92))],[])).rot(pitch,q*roll,q*yaw).at(q*x,y,z);s.jc(bn,[s.W(v) for v in T.parts()[0].V],'head','ear',l*w*0+w*.3*s.M.to_scale()[0])
            s.hx((e if fuse_ else e.rot(pitch,q*roll,q*yaw).at(q*x,y,z)).skin(bn+'*'))
        return s
    def whisk(s,n=3,l=.8,col='#efe9dd',el=0,r=.016):
        for k in(-1,1):
            for i in range(n):p,q=s.hit(k*48,el-14+14*i,s.sn);d=U((k*1,-.12,(i-(n-1)/2)*.22));s.hx(tube([tuple(p),tuple(p+d*l*.5),tuple(p+d*l+np.array([0,0,-.08]))],[r*1.4,r,r*.6],5,col,'gloss',sm=1))
        return s
    def done(s,size,axis=2,nz=.05,**o):
        
        for k,q in enumerate([s.P]+[q for e in s.e for q in e.parts()]):
            if not np.isfinite(q.V).all() or not np.isfinite(q.C).all():print('NaN 零件',k,len(q.V),q.m)
        s.P.noise(nz);g=G(s.P,*s.e).on().center();g.fit(size,axis).on();return (g,dict(wob=.6,**o))
def fib(n,lo=-1,hi=1):
    for i in range(n):z=hi-(hi-lo)*(i+.5)/n;q=sqrt(max(0,1-z*z));yield np.array([q*cos(i*2.39996),q*sin(i*2.39996),z])
def _d(t):t=math.radians(t);return np.array([0,-sin(t),-cos(t)])
def fpath(S,h,u,l,g=1,out=0,bend=None):
    """前腳：肩→膝→蹄。u,l＝上下段角度（往前為正）；g＝踩到地"""
    v=.5*cos(math.radians(u))+.5*cos(math.radians(l));k=S[2]/(h*v) if g else 1;o=np.array([1.,0,0]);K=S+_d(u)*.5*h*k+o*out*.45;return[S,K,K+_d(l)*.5*h*k+o*out*.55],_d(l)
def bpath(S,h,t,m,c,g=1,out=0):
    """後腳：髖→膝→飛節→蹄"""
    L=np.array([.42,.34,.3])/.984;v=sum(L*[cos(math.radians(x)) for x in(t,m,c)]);k=S[2]/(h*v) if g else 1;o=np.array([1.,0,0]);A1=S+_d(t)*L[0]*h*k+o*out*.35;A2=A1+_d(m)*L[1]*h*k+o*out*.35;return[S,A1,A2,A2+_d(c)*L[2]*h*k+o*out*.3],_d(c)
POSE={'stand':([(3,-2),(-2,-2)],[(20,-25,0)]*2,(1,1,1,1)),'walk':([(20,6),(-14,-24)],[(6,-42,-16),(36,-10,12)],(1,1,1,1)),'trot':([(52,-38),(-12,-16)],[(-4,-46,-24),(48,-34,4)],(0,1,1,0)),
'gallop':([(66,52),(46,24)],[(-22,-58,-52),(-4,-44,-38)],(0,0,0,0)),'gather':([(34,-62),(8,-44)],[(56,-8,34),(38,-22,20)],(0,0,0,0)),'jump':([(64,-46),(50,-58)],[(-8,-46,-30),(-14,-50,-34)],(0,0,0,0)),
'rear':([(74,-28),(50,-46)],[(30,-30,-6),(22,-34,-4)],(0,0,1,1)),'side':([(26,12),(10,-14)],[(34,-14,2),(16,-28,-6)],(0,0,0,0)),'wobble':([(16,10),(-6,-12)],[(8,-30,-6),(26,-20,8)],(1,1,1,1))}
def hf(F,d,lr,hh,c,g):
    up=np.array([0,0,1.]) if g else -d;return cyl(lr*1.2,hh,lr*1.08,14,col=c).aim(tuple(up)).at(*F)
# ---- 墨筆特效（fx_wind） ----
MATS['xf']=(1,0,'clay',.35,None,1,.2)  # 火、光
MATS['xs']=(.9,0,'clay',.6,None,1,.06) # 煙、土
MATS['xk']=(1,0,None,0,None,1,.03)     # 墨線
INK='#1b1626'
PAL={} # 色盤名稱表沒帶過來，ramp() 直接給色碼清單
def nrm(v):v=np.asarray(v,float);return v/(np.linalg.norm(v)+1e-12)
def V3(*a):return np.array(a,float)
def ramp(k,t):
    c=PAL[k] if isinstance(k,str) else k;t=max(0,min(.9999,t))*(len(c)-1);i=int(t);return rgb(c[i])*(1-t+i)+rgb(c[i+1])*(t-i)
def fnm(p):
    T=[]
    for f in p.F:T+=[(f[0],f[i],f[i+1]) for i in range(1,len(f)-1)]
    T=np.array(T,int);V=p.V;q=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]);N=np.zeros_like(V)
    for j in range(3):np.add.at(N,T[:,j],q)
    # 接縫、極點同位置的點共用法線
    _,w=np.unique(np.round(V*1e5).astype(np.int64),axis=0,return_inverse=True);w=w.reshape(-1);M=np.zeros((w.max()+1,3));np.add.at(M,w,N);N=M[w]
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-12)
def pt(az,el=0,r=1,c=(0,0,0)):a,e=math.radians(az),math.radians(el);return V3(*c)+r*V3(cos(e)*cos(a),cos(e)*sin(a),sin(e))
def tone(p,k,lo=.15,hi=.9,mat=None,amt=.03):
    for q in p.parts():
        N=fnm(q);t=.5+.5*(N@LIGHT);q.C=np.array([ramp(k,lo+(hi-lo)*x) for x in t])
        if mat:q.m=mat
    return p.noise(amt) if amt else p
def hull(p,d=.02,c=INK,seed=0,var=.5):
    """墨線外框（反面外殼）"""
    g=G()
    for q in p.parts():
        N=fnm(q);f=2.2/max(1e-6,np.ptp(q.V,axis=0).max());w=np.array([1+var*_mn.noise(Vector(v*f)+Vector((seed*3.3,1,0)))*2 for v in q.V])[:,None];h=Part(q.V+N*d*w,[tuple(reversed(x)) for x in q.F],c,'xk');h.crease=180;g.add(h)
    return g
def dirs(n,seed=0,lo=0,hi=90,ph=0):
    """半球上分布均勻但不規則的方向 (az,el)"""
    Q=random.Random(seed);a,b=sin(math.radians(lo)),sin(math.radians(hi));return [((i*137.508+ph+Q.uniform(-12,12))%360,math.degrees(math.asin(a+(b-a)*(i+.5)/n))) for i in range(n)]
def stroke(P,w,k=None,th=.4,n=14,c=INK,mat='xk',N=(0,0,1),a=.35,b=.35,m=.04):
    """墨筆一劃：P(u) 路徑，兩端收尖的扁透鏡截面；k 給色盤就由深到亮"""
    N=N if callable(N) else (lambda u,N=nrm(N):N);V=[];F=[];C=[];R_=[(-1,0),(-.5,.8),(.5,.8),(1,0),(.5,-.8),(-.5,-.8)]
    for i in range(n+1):
        u=i/n;p=P(u);d=nrm(P(min(1,u+.01))-P(max(0,u-.01)));s=nrm(np.cross(d,N(u)));z=np.cross(s,d);h=w*max(m,min(1,u/a)**.7*min(1,(1-u)/b)**.7)
        for x,y in R_:V.append(p+s*x*h+z*y*h*th);C.append(ramp(k,.1+.85*u) if k else rgb(c))
        if i:j=i*6;F+=[(j-6+e,j-6+(e+1)%6,j+(e+1)%6,j+e) for e in range(6)]
    F+=[(5,4,3,2,1,0),tuple(n*6+e for e in range(6))];p=Part(V,F,'#fff',mat);p.C=np.array(C);p.crease=60;return p
def arcp(R,a0,a1,z=0,z1=None,R1=None,c=(0,0),sq=1,tilt=0):
    R1=R if R1 is None else R1;z1=z if z1 is None else z1
    def f(u):a=math.radians(a0+(a1-a0)*u);r=R+(R1-R)*u;return V3(c[0]+r*cos(a),c[1]+r*sin(a)*sq,z+(z1-z)*u)
    return f
LIGHT=nrm((-.3,-.45,.85))
