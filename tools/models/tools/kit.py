# -*- coding: utf-8 -*-
"""上課摸魚黏土風 3D 建模工具（Blender 4.0+ 背景執行）
單位公尺、Z 朝上、正面朝 -Y。box/cyl/cone/lathe/loft/prism 底面在 z=0；ball/torus/blob 以中心為原點。
每個造型函式回傳 Part；可連續呼叫 .at(x,y,z) .rot(rx,ry,rz 角度) .sc(s 或 (sx,sy,sz)) .paint() .grad() .noise()。
G(a,b,...) 把多個 Part／G 組成一組，同樣能 .at/.rot/.sc。
"""
import bpy,bmesh,math,random,json,struct,io,os
import numpy as np
from mathutils import Vector,Matrix,noise as _mn
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon
from math import pi,sin,cos,sqrt,atan2
PI=pi;TAU=2*pi
TEX=os.environ.get('KIT_TEX',os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','textures'))
REG=[]
def M(id,name,sub=''):
    """登錄一個模型：@M('english_id','中文名','小分類')  函式不收參數，回傳 Part/G/list"""
    def d(f):
        if any(r['id']==id for r in REG): raise ValueError('id 重複 '+id)
        REG.append(dict(id=id,name=name,sub=sub,fn=f));return f
    return d
# ---------- 顏色 ----------
def _lin(c):c=np.asarray(c,float);return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def rgb(h):
    if isinstance(h,(tuple,list,np.ndarray)):return np.asarray(h,float)[:3]
    h=h.lstrip('#');h=''.join(a*2 for a in h) if len(h)==3 else h
    return np.array([int(h[i:i+2],16)/255 for i in(0,2,4)])
def hexs(c):return '#'+''.join('%02x'%int(round(max(0,min(1,v))*255)) for v in c)
def shade(h,l):
    """HSL 亮度加減（同遊戲 shadeC）：shade('#c44',-.06)"""
    import colorsys;r,g,b=rgb(h);H,L,S=colorsys.rgb_to_hls(r,g,b);return hexs(colorsys.hls_to_rgb(H,max(0,min(1,L+l)),S))
def mix(a,b,t):return hexs(rgb(a)*(1-t)+rgb(b)*t)
# ---------- 材質：name:(roughness,metallic,法線貼圖,法線強度,底圖,alpha,emissive倍率) ----------
MATS={'clay':(.78,0,'clay',0.68,'mottle',1,0),'paint':(.6,0,'clay',0.41,'mottle',1,0),'gloss':(.32,0,'clay',0.24,None,1,0),'cloth':(.95,0,'cloth',0.68,'mottle',1,0),'knit':(.95,0,'knit',0.75,'mottle',1,0),'leather':(.62,0,'leather',0.61,'mottle',1,0),
'wood':(.78,0,'wood',0.68,'woodc',1,0),'bark':(.92,0,'bark',0.88,'mottle',1,0),'stone':(.9,0,'stone',0.75,'stonec',1,0),'brick':(.9,0,'stone',0.48,'stonec',1,0),'concrete':(.92,0,'sand',0.48,'stonec',1,0),
'metal':(.38,.85,'brushed',0.41,None,1,0),'gold':(.3,.9,'clay',0.27,None,1,0),'hammered':(.42,.8,'hammer',0.61,None,1,0),'rust':(.85,.3,'stone',0.61,'stonec',1,0),
'fur':(.92,0,'fur',0.75,'mottle',1,0),'leaf':(.72,0,'leaf',0.54,'mottle',1,0),'grass':(.9,0,'fur',0.61,'mottle',1,0),'dirt':(.95,0,'dirt',0.82,'stonec',1,0),'sand':(.95,0,'sandr',0.61,'mottle',1,0),
'snow':(.82,0,'snow',0.54,None,1,0),'ice':(.12,0,'ice',0.41,None,.78,0),'glass':(.06,0,None,0,None,.32,0),'jelly':(.18,0,'clay',0.17,None,.72,0),'water':(.08,0,'water',0.61,None,.8,0),
'food':(.62,0,'clay',0.48,'mottle',1,0),'bread':(.85,0,'sand',0.54,'mottle',1,0),'wax':(.45,0,'clay',0.34,None,1,0),'paper':(.92,0,'paper',0.41,'mottle',1,0),'plastic':(.42,0,'clay',0.17,None,1,0),'rubber':(.85,0,'sand',0.27,None,1,0),'glow':(.6,0,None,0,None,1,1.6),'ink':(1,0,None,0,None,1,.3),'inkd':(1,0,None,0,None,1,.12),'skin':(.8,0,None,0,'@face',1,0)}
CREASE=42
# ---------- 變形基礎 ----------
class _T:
    def parts(s):raise NotImplementedError
    def _m(s,m):
        A=np.array(m.to_3x3());t=np.array(m.translation);f=np.linalg.det(A)<0
        for p in s.parts():
            p.V=p.V@A.T+t
            if f:p.F=[tuple(reversed(q)) for q in p.F]
        return s
    def at(s,x=0,y=0,z=0):return s._m(Matrix.Translation((x,y,z)))
    def rot(s,rx=0,ry=0,rz=0):
        """角度制，先 x 再 y 再 z，繞原點"""
        r=math.radians;return s._m(Matrix.Rotation(r(rz),4,'Z')@Matrix.Rotation(r(ry),4,'Y')@Matrix.Rotation(r(rx),4,'X'))
    def sc(s,k):
        k=(k,k,k) if np.isscalar(k) else k;return s._m(Matrix.Diagonal((*k,1)))
    def aim(s,d):
        """把 +Z 轉向方向 d"""
        return s._m(Vector((0,0,1)).rotation_difference(Vector(d).normalized()).to_matrix().to_4x4())
    def copy(s):
        import copy;return copy.deepcopy(s)
    def box_(s):
        V=np.concatenate([p.V for p in s.parts()]);return V.min(0),V.max(0)
    def on(s,z=0):lo,_=s.box_();return s.at(0,0,z-lo[2])
    def center(s):lo,hi=s.box_();return s.at(-(lo[0]+hi[0])/2,-(lo[1]+hi[1])/2,0)
    def fit(s,size,axis=None):
        """等比縮放到最大邊（或指定軸 0/1/2）= size"""
        lo,hi=s.box_();d=hi-lo;return s.sc(size/(d.max() if axis is None else d[axis]))
    def mirror(s,ax='x'):
        """回傳鏡像複製（不改原本）"""
        q=s.copy();return q.sc((-1,1,1) if ax=='x' else (1,-1,1))
    def bend(s,fn):
        """fn(V)->V，自由變形；V 是 (n,3) numpy"""
        for p in s.parts():p.V=np.asarray(fn(p.V),float)
        return s
    def twist(s,deg):
        """沿 z 扭轉，總角度 deg"""
        lo,hi=s.box_();h=max(1e-6,hi[2]-lo[2]);r=math.radians(deg)
        def f(V):a=(V[:,2]-lo[2])/h*r;c,q=np.cos(a),np.sin(a);return np.stack([V[:,0]*c-V[:,1]*q,V[:,0]*q+V[:,1]*c,V[:,2]],1)
        return s.bend(f)
    def paint(s,fn):
        """fn(x,y,z)->'#hex' 逐頂點上色（世界座標）"""
        for p in s.parts():p.C=np.array([rgb(fn(*v)) for v in p.V])
        return s
    def grad(s,bottom,top,ax=2):
        lo,hi=s.box_();a,b=rgb(bottom),rgb(top)
        for p in s.parts():t=((p.V[:,ax]-lo[ax])/max(1e-9,hi[ax]-lo[ax]))[:,None];p.C=a*(1-t)+b*t
        return s
    def noise(s,amt=.06,freq=None,seed=0):
        """顏色明暗雜訊"""
        lo,hi=s.box_();f=freq or 5/max(1e-6,(hi-lo).max())
        for p in s.parts():p.C=np.clip(p.C*(1+amt*np.array([_mn.noise(Vector(v*f)+Vector((seed*7.3,0,0))) for v in p.V])[:,None]*2),0,1)
        return s
    def tint(s,c):
        for p in s.parts():p.C=np.tile(rgb(c),(len(p.V),1))
        return s
    def mat(s,m):
        for p in s.parts():p.m=m
        return s
    def skin(s,*b):
        """指定跟著哪些骨頭動：.skin('head') 整塊跟著頭；.skin('upperArm.L','lowerArm.L') 只在這幾根間混合；可用 'cape*'。不指定＝自動"""
        for p in s.parts():p.bind=list(b)
        return s
    def rough(s,amp,freq=None,seed=0):
        """表面起伏：amp 公尺"""
        lo,hi=s.box_();f=freq or 3/max(1e-6,(hi-lo).max());sd=Vector((seed*3.1+.3,seed*1.7,seed*.9))
        for p in s.parts():
            c=(lo+hi)/2;d=p.V-c;l=np.linalg.norm(d,axis=1,keepdims=True)+1e-9
            p.V=p.V+d/l*amp*np.array([_mn.fractal(Vector(v*f)+sd,1,2,3) for v in p.V])[:,None]
        return s
class Part(_T):
    def __init__(s,V,F,col='#cccccc',mat='clay',flat=False,crease=None):
        s.V=np.asarray(V,float).reshape(-1,3);s.F=[tuple(int(i) for i in f) for f in F];s.C=np.tile(rgb(col),(len(s.V),1));s.m=mat;s.flat=flat;s.crease=crease
    def parts(s):return[s]
class G(_T):
    def __init__(s,*a):s.a=[];[s.add(x) for x in a]
    def add(s,*a):
        for x in a:
            if x is None:continue
            if isinstance(x,(list,tuple)):s.add(*x)
            elif hasattr(x,'parts'):s.a.append(x)
            else:s.add(*list(x))
        return s
    def parts(s):return[p for x in s.a for p in x.parts()]
# ---------- 造型 ----------
def box(w,d,h,r=None,col='#ccc',mat='clay',seg=2):
    """圓角方塊（底面 z=0）。r 不給＝最短邊的 14%"""
    r=min(r if r is not None else min(w,d,h)*.14,w/2-1e-5,d/2-1e-5,h/2-1e-5);r=max(r,1e-5);N=2*seg+1;P=[];F=[];ix={};H=np.array([w/2,d/2,h/2])
    T=[i/(seg) for i in range(seg+1)] # 0..1
    def coord(half):
        a=[(-half+r)-r*cos(t*pi/2) for t in T];return a+[-v for v in reversed(a)]
    cs=[coord(H[0]),coord(H[1]),coord(H[2])];n=len(cs[0])
    def vid(i,j,k):
        q=(i,j,k)
        if q not in ix:
            v=np.array([cs[0][i],cs[1][j],cs[2][k]]);c=np.clip(v,-(H-r),H-r);e=v-c;l=np.linalg.norm(e)
            if l>1e-12:
                m=np.abs(e).max();e=e/l*r if l>r*.0 else e
                v=c+e
            ix[q]=len(P);P.append(v)
        return ix[q]
    for a in range(n-1):
        for b in range(n-1):
            for s_ in(0,n-1):
                q=[(s_,a,b),(s_,a+1,b),(s_,a+1,b+1),(s_,a,b+1)];F.append([vid(*x) for x in(q if s_ else q[::-1])])
                q=[(a,s_,b),(a+1,s_,b),(a+1,s_,b+1),(a,s_,b+1)];F.append([vid(*x) for x in(q[::-1] if s_ else q)])
                q=[(a,b,s_),(a+1,b,s_),(a+1,b+1,s_),(a,b+1,s_)];F.append([vid(*x) for x in(q if s_ else q[::-1])])
    P=np.array(P);P[:,2]+=h/2;return Part(P,F,col,mat)
def lowbox(w,d,h,r=None,col='#ccc',mat='clay'):
    """省面切角方塊（44 面，底面 z=0；box 最少 108 面）。r 不給＝最短邊的 14%。小零件、大場景、細碎配件用這個"""
    H=np.array([w,d,h],float)/2;r=max(1e-5,min(r if r is not None else min(w,d,h)*.14,min(w,d,h)*.45));P=[];ix={};F=[];S=(-1,1)
    for a in S:
        for b in S:
            for e in S:
                for k in range(3):
                    q=(H-r)*np.array([a,b,e],float);q[k]=H[k]*(a,b,e)[k];ix[a,b,e,k]=len(P);P.append(q)
    def add(*f):
        q=[P[i] for i in f];n=np.cross(q[1]-q[0],q[2]-q[0]);F.append(tuple(f) if n@sum(q)>0 else tuple(f[::-1]))
    for k in range(3):
        i,j=[t for t in range(3) if t!=k]
        def g(sk,si,sj,face):v=[0,0,0];v[k]=sk;v[i]=si;v[j]=sj;return ix[v[0],v[1],v[2],face]
        for u in S:add(*[g(u,a,b,k) for a,b in((-1,-1),(1,-1),(1,1),(-1,1))])
        for a in S:
            for b in S:add(g(-1,a,b,i),g(1,a,b,i),g(1,a,b,j),g(-1,a,b,j))
    for a in S:
        for b in S:
            for e in S:add(*[ix[a,b,e,k] for k in range(3)])
    P=np.array(P);P[:,2]+=h/2;return Part(P,F,col,mat)
def _smooth(L,n):
    """單調三次補間（同遊戲 smR）"""
    if n<=1 or len(L)<3:return [tuple(x) for x in L]
    L=np.array(L,float);q=len(L);T=np.zeros_like(L)
    for i in range(1,q-1):
        a=L[i]-L[i-1];b=L[i+1]-L[i];T[i]=np.where(a*b<=0,0,2*a*b/np.where(a+b==0,1,a+b))
    o=[]
    for i in range(q-1):
        for k in range(n):
            t=k/n;o.append((2*t**3-3*t*t+1)*L[i]+(t**3-2*t*t+t)*T[i]+(3*t*t-2*t**3)*L[i+1]+(t**3-t*t)*T[i+1])
    o.append(L[-1]);return[tuple(x) for x in o]
def loft(rings,n=24,col='#ccc',mat='clay',sm=2,sq=2,fold=0,folds=8,cap=True):
    """rings=[(z,rx,ry,ox=0,oy=0),...] 由下往上；sq 超橢圓指數（2 圓、4 接近方）；fold 皺褶幅度"""
    R=_smooth([tuple(r)+(0,)*(5-len(r)) for r in rings],sm);V=[];F=[]
    for z,a,b,ox,oy in R:
        for i in range(n):
            t=i/n*TAU;c,s=cos(t),sin(t);k=1 if sq==2 else (abs(c)**sq+abs(s)**sq)**(-1/sq);k*=1+fold*sin(t*folds);V.append((ox+c*a*k,oy+s*b*k,z))
    for j in range(len(R)-1):
        for i in range(n):a=j*n+i;b=j*n+(i+1)%n;F.append((a,b,b+n,a+n))
    if cap:
        for j,rev in((0,1),(len(R)-1,0)):
            c=len(V);V.append((R[j][3],R[j][4],R[j][0]))
            for i in range(n):a=j*n+i;b=j*n+(i+1)%n;F.append((b,a,c) if rev else(a,b,c))
    return Part(V,F,col,mat)
def lathe(prof,n=28,col='#ccc',mat='clay',sm=1,arc=360):
    """旋轉體：prof=[(r,z),...] 由下往上（或沿外輪廓走，可往內摺做杯子內壁）；r=0 會收成點"""
    P=_smooth(prof,sm);V=[];F=[];ids=[];full=arc>=360;m=n if full else n+1
    for r,z in P:
        if abs(r)<1e-9:ids.append([len(V)]*m);V.append((0,0,z))
        else:
            ids.append(list(range(len(V),len(V)+m)));V+=[(r*cos(math.radians(arc)*i/n),r*sin(math.radians(arc)*i/n),z) for i in range(m)]
    for j in range(len(P)-1):
        for i in range(n):
            k=(i+1)%m;q=[ids[j][i],ids[j][k],ids[j+1][k],ids[j+1][i]];u=[];[u.append(x) for x in q if x not in u]
            if len(u)>2:F.append(u)
    return Part(V,F,col,mat)
def cyl(r,h,r2=None,n=24,bev=None,col='#ccc',mat='clay'):
    """圓柱／圓台，邊緣圓角"""
    r2=r if r2 is None else r2;b=min(r,r2,h/2)*.16 if bev is None else min(bev,h/2);b=max(b,1e-5);e=.293*b
    md=[(r+(r2-r)*k,b+(h-2*b)*k) for k in(.14,.86)] if h>max(r,r2)*.9 else [] # 長柱多兩圈，陰影才不會拉到整面
    return lathe([(0,0),(max(r-b,1e-6),0),(max(r-e,1e-6),e),(r,b),*md,(r2,h-b),(max(r2-e,1e-6),h-e),(max(r2-b,1e-6),h),(0,h)],n,col,mat)
def cone(r,h,n=24,tip=.06,col='#ccc',mat='clay'):
    """圓頭圓錐"""
    t=r*tip;return lathe([(0,0),(r*.92,0),(r,h*.03),(t*1.6,h*.94),(t,h*.985),(0,h)],n,col,mat)
def ball(r=1,col='#ccc',mat='clay',n=20,sc=(1,1,1)):
    """球／橢球（中心在原點）"""
    m=max(4,n//2);return lathe([(r*sin(pi*i/m) if 0<i<m else 0,-r*cos(pi*i/m)) for i in range(m+1)],n,col,mat).sc(sc)
def dome(r,h=None,col='#ccc',mat='clay',n=24):
    m=max(3,n//4);h=h or r;return lathe([(0,0)]+[(r*cos(pi/2*i/m) if i<m else 0,h*sin(pi/2*i/m)) for i in range(m+1)],n,col,mat)
def torus(R,r,col='#ccc',mat='clay',n=28,m=10,arc=360,flat=1):
    """躺在 XY 平面的圓環"""
    full=arc>=360;N=n if full else n+1;V=[];F=[]
    for i in range(N):
        a=math.radians(arc)*i/n
        for j in range(m):b=TAU*j/m;q=R+r*cos(b);V.append((q*cos(a),q*sin(a),r*flat*sin(b)))
    for i in range(n):
        for j in range(m):a=i*m+j;b=i*m+(j+1)%m;c=((i+1)%N)*m;F.append((a,c+j,c+(j+1)%m,b))
    if not full:F.append(tuple(range(m)));F.append(tuple(reversed(range(n*m,n*m+m))))
    return Part(V,F,col,mat)
def tube(pts,r=.02,n=10,col='#ccc',mat='clay',sm=4,closed=False,flat=1,caps=True):
    """沿路徑的管子。pts=[(x,y,z)...]；r 可為數字、list（各點半徑）或 fn(t 0..1)；flat<1 壓扁"""
    P=np.array(pts,float);q=len(P)
    if q==2 and sm>1 and not closed:P=P[:1]+(P[1:]-P[:1])*np.array([0,.14,.86,1])[:,None] if not hasattr(r,'__len__') else P;q=len(P);sm=1 if q==4 else sm
    if sm>1 and q>2:
        o=[]
        for i in range(q if closed else q-1):
            g=lambda k:P[k%q] if closed else P[max(0,min(q-1,k))];a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
            for k in range(sm):t=k/sm;o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
        if not closed:o.append(P[-1])
        Q=np.array(o)
    else:Q=P
    L=len(Q);rad=[(r(i/max(1,L-1)) if callable(r) else np.interp(i/max(1,L-1),np.linspace(0,1,len(r)),r) if hasattr(r,'__len__') else r) for i in range(L)]
    T=[Vector((Q[(i+1)%L]-Q[i-1]) if closed else (Q[min(L-1,i+1)]-Q[max(0,i-1)])).normalized() for i in range(L)]
    u=T[0].orthogonal().normalized();V=[];F=[]
    if abs(T[0].z)<.9:u=(Vector((0,0,1))-T[0]*T[0].z).normalized()
    for i in range(L):
        u=(u-T[i]*u.dot(T[i])).normalized();w=T[i].cross(u)
        for j in range(n):a=TAU*j/n;V.append(Vector(Q[i])+u*(cos(a)*rad[i]*flat)+w*(sin(a)*rad[i]))
    for i in range(L if closed else L-1):
        for j in range(n):a=i*n+j;b=i*n+(j+1)%n;c=((i+1)%L)*n;F.append((a,b,c+(j+1)%n,c+j))
    if not closed and caps:
        for i,s,rv in((0,-1,1),(L-1,1,0)):
            c=len(V);V.append(Vector(Q[i])+T[i]*(rad[i]*.45*s))
            for j in range(n):a=i*n+j;b=i*n+(j+1)%n;F.append((b,a,c) if rv else(a,b,c))
    return Part([tuple(v) for v in V],F,col,mat)
def _bm(bm,col,mat,**k):
    bm.verts.index_update();p=Part([v.co[:] for v in bm.verts],[[v.index for v in f.verts] for f in bm.faces],col,mat,**k);bm.free();return p
def prism(poly,h,bev=None,col='#ccc',mat='clay',seg=2):
    """2D 多邊形 [(x,y)..]（逆時針）往上擠出 h，邊緣倒圓"""
    A=sum(poly[i-1][0]*poly[i][1]-poly[i][0]*poly[i-1][1] for i in range(len(poly)));poly=poly if A>0 else poly[::-1]
    bm=bmesh.new();a=[bm.verts.new((x,y,0)) for x,y in poly];b=[bm.verts.new((x,y,h)) for x,y in poly];q=len(poly);bm.faces.new(a[::-1]);bm.faces.new(b);[bm.faces.new((a[i],a[(i+1)%q],b[(i+1)%q],b[i])) for i in range(q)]
    lo=min(math.dist(poly[i],poly[i-1]) for i in range(q));bv=min(h*.2,.45*h) if bev is None else min(bev,h*.45);bv=min(bv,max(lo*.45,h*.02))
    if bv>1e-5:
        bm.edges.ensure_lookup_table();E=[e for e in bm.edges if abs(e.verts[0].co.z-e.verts[1].co.z)<1e-9];bmesh.ops.bevel(bm,geom=E,offset=bv,segments=seg,profile=.5,affect='EDGES',clamp_overlap=True)
    return _bm(bm,col,mat)
def upright(p):
    """把 XY 平面的造型立起來，正面朝 -Y（prism、text 用）"""
    return p.rot(90,0,0)
def sheet(fn,nu=16,nv=8,thick=.004,col='#ccc',mat='cloth'):
    """參數曲面 fn(u,v)->(x,y,z)，u,v 0..1，加厚成薄片（布、葉、旗、花瓣）"""
    P=np.array([[fn(i/nu,j/nv) for j in range(nv+1)] for i in range(nu+1)],float);du=np.gradient(P,axis=0);dv=np.gradient(P,axis=1);N=np.cross(du,dv);N/=np.linalg.norm(N,axis=2,keepdims=True)+1e-12;a=(P+N*thick/2).reshape(-1,3);b=(P-N*thick/2).reshape(-1,3);n=len(a);w=nv+1;F=[]
    for i in range(nu):
        for j in range(nv):q=i*w+j;F.append((q,q+w,q+w+1,q+1));F.append((n+q,n+q+1,n+q+w+1,n+q+w))
    E=[i*w for i in range(nu+1)]+[nu*w+j for j in range(1,w)]+[i*w+nv for i in range(nu-1,-1,-1)]+[j for j in range(nv-1,0,-1)]
    for i in range(len(E)):x,y=E[i],E[(i+1)%len(E)];F.append((y,x,n+x,n+y))
    return Part(np.concatenate([a,b]),F,col,mat)
def leaf(l=.2,w=.08,curl=.3,fold=.25,col='#5f9a3c',mat='leaf',n=8,point=1.0,thick=None):
    """葉子／花瓣：根部在原點，朝 +Y 長，curl 下垂、fold 中肋對折"""
    def f(u,v):
        s=v*2-1;ww=w/2*max(.02,sin(pi*min(1,u**.8*.97+.03))**.8*(1 if u<.6 else 1-(u-.6)/.4*(.25*point)));a=curl*u;return(s*ww,l*(sin(a)/curl if curl else u),abs(s)*ww*fold*2-l*(1-cos(a))/curl if curl else abs(s)*ww*fold*2)
    return sheet(f,n,4,thick or max(.0015,w*.03),col,mat)
def blob(r=.5,amp=.18,freq=1.6,seed=0,sub=3,col='#999',mat='stone',flat=False,sc=(1,1,1)):
    """不規則團塊：石頭（flat=True 較稜角）、灌木、雲、雪堆"""
    bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1);sd=Vector((seed*5.17+.7,seed*2.31,seed*1.13))
    for v in bm.verts:k=1+amp*_mn.fractal(v.co*freq+sd,1,2,3);v.co=v.co*(r*k)
    return _bm(bm,col,mat,flat=flat).sc(sc)
def terrain(w,d,fn,nx=48,ny=48,base=.25,col='#7fae55',mat='grass',side=None,smat='dirt'):
    """地形：fn(x,y)->z；四周做實心側面到 -base。回傳 G(地面,側面)"""
    X=np.linspace(-w/2,w/2,nx+1);Y=np.linspace(-d/2,d/2,ny+1);V=[(x,y,fn(x,y)) for x in X for y in Y];W=ny+1;F=[(i*W+j,(i+1)*W+j,(i+1)*W+j+1,i*W+j+1) for i in range(nx) for j in range(ny)]
    E=[i*W for i in range(nx+1)]+[nx*W+j for j in range(1,W)]+[i*W+ny for i in range(nx-1,-1,-1)]+[j for j in range(ny-1,0,-1)];S=[V[i] for i in E]+[(V[i][0],V[i][1],-base) for i in E];n=len(E);SF=[(i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n)]+[tuple(range(2*n-1,n-1,-1))]
    return G(Part(V,F,col,mat),Part(S,SF,side or '#8a6440',smat))
def text(s,size=.2,depth=.03,col='#fff',mat='paint',bold=True,bev=.12):
    """立體字（中英文皆可），躺在 XY、中心在原點；要立起來用 upright()"""
    s=s.translate(str.maketrans('₀₁₂₃₄₅₆₇₈₉','0123456789')) # 字型沒有下標數字，會變方框
    c=bpy.data.curves.new('t','FONT');c.body=s;c.size=size;c.extrude=depth/2;c.bevel_depth=depth*bev;c.bevel_resolution=1;c.resolution_u=3;c.align_x='CENTER';c.align_y='CENTER'
    for f in(['/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'] if bold else [])+['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc','C:/Windows/Fonts/msjhbd.ttc']:
        if os.path.exists(f):
            c.font=bpy.data.fonts.load(f,check_existing=True)
            if 'Noto' in f:c.size=size*2.1 # Noto 在 Blender 裡比正黑體小一半，補回來
            break
    o=bpy.data.objects.new('t',c);_sc().collection.objects.link(o);c2=c;p=_ev(o,col,mat);bpy.data.curves.remove(c2);return p
def _sc():
    # 只在自己的場景工作，不碰使用者的場景
    return bpy.data.scenes.get('MOYU_3D_工作區') or bpy.data.scenes.new('MOYU_3D_工作區')
def _ob(p):
    P=p.parts();V=np.concatenate([q.V for q in P]);F=[];o=0
    for q in P:F+=[tuple(i+o for i in f) for f in q.F];o+=len(q.V)
    m=bpy.data.meshes.new('m');m.from_pydata(V.tolist(),[],F);m.validate();ob=bpy.data.objects.new('m',m);_sc().collection.objects.link(ob);return ob
def _ev(o,col,mat,**k):
    S=_sc()
    with bpy.context.temp_override(scene=S,view_layer=S.view_layers[0]):
        S.view_layers[0].update();g=S.view_layers[0].depsgraph;g.update();d=o.evaluated_get(g)
    m=d.to_mesh();me=o.data if o.type=='MESH' else None;p=Part([v.co[:] for v in m.vertices],[tuple(f.vertices) for f in m.polygons],col,mat,**k);d.to_mesh_clear();bpy.data.objects.remove(o,do_unlink=True)
    if me and not me.users:bpy.data.meshes.remove(me)
    return p
def boolean(a,b,op='DIFFERENCE'):
    """布林：a 減 b（或 UNION/INTERSECT）。a 用單一 Part；結果顏色取 a"""
    A,B=_ob(a),_ob(b);m=A.modifiers.new('b','BOOLEAN');m.operation=op;m.object=B;m.solver='EXACT';q=a.parts()[0];r=_ev(A,hexs(q.C.mean(0)),q.m,flat=q.flat);mb=B.data;bpy.data.objects.remove(B,do_unlink=True);bpy.data.meshes.remove(mb);return r
def cut(a,*bs):
    for b in bs:a=boolean(a,b)
    return a
try:import pyopenvdb as _VDB # DGX 的 Blender 沒編入體素重建，改用同一個 OpenVDB 函式庫
except ImportError:_VDB=None
def _remesh(VV,q,voxel):
    T=[];o=0
    for x in q:
        for t in _tris(x):T.append((t[0]+o,t[1]+o,t[2]+o))
        o+=len(x.V)
    g=_VDB.FloatGrid.createLevelSetFromPolygons(VV.astype(np.float32),triangles=np.array(T,np.uint32),transform=_VDB.createLinearTransform(voxelSize=voxel),halfWidth=3.0);P,Q=g.convertToQuads(0.0);P=np.array(P,float);Q=np.array(Q,int)
    a,b,c,d=(P[Q[:,i]] for i in range(4));v=(np.cross(b-a,c-a)*a).sum()+(np.cross(c-a,d-a)*a).sum()
    return Part(P,Q if v>0 else Q[:,::-1])
def fuse(*ps,voxel=.03,smooth=6,col=None,mat=None):
    """把多個造型融成一整塊黏土（動物、角色、雪堆）：體素重建＋平滑"""
    g=G(*ps);q=g.parts();CC=np.concatenate([x.C for x in q]);VV=np.concatenate([x.V for x in q]);o=_ob(_remesh(VV,q,voxel) if _VDB else g)
    if not _VDB:m=o.modifiers.new('r','REMESH');m.mode='VOXEL';m.voxel_size=voxel
    s=o.modifiers.new('s','SMOOTH');s.factor=.5;s.iterations=smooth
    r=_ev(o,'#ccc',mat or q[0].m)
    if col:return r.tint(col)
    from mathutils.kdtree import KDTree
    k=KDTree(len(VV));[k.insert(v,i) for i,v in enumerate(VV)];k.balance();r.C=np.array([CC[[i for _,i,_ in k.find_n(v,3)]].mean(0) for v in r.V]);return r
def simplify(p,ratio=.5):
    o=_ob(p);m=o.modifiers.new('d','DECIMATE');m.ratio=ratio;q=p.parts()[0];C=np.concatenate([x.C for x in p.parts()]);V=np.concatenate([x.V for x in p.parts()]);r=_ev(o,'#ccc',q.m,flat=q.flat)
    from mathutils.kdtree import KDTree
    k=KDTree(len(V));[k.insert(v,i) for i,v in enumerate(V)];k.balance();r.C=np.array([C[k.find(v)[1]] for v in r.V]);return r
# ---------- 2D 輪廓（給 prism） ----------
def circle2(r,n=28):return[(r*cos(TAU*i/n),r*sin(TAU*i/n)) for i in range(n)]
def star2(R,r,n=5,rot=90):return[((R if i%2==0 else r)*cos(math.radians(rot)+pi*i/n),(R if i%2==0 else r)*sin(math.radians(rot)+pi*i/n)) for i in range(2*n)]
def heart2(s,n=36):return[(s*.0295*16*sin(t)**3,s*.0295*(13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t)+2.5)) for t in[TAU*(i+.5)/n for i in range(n)]]
def rrect2(w,h,r,n=5):
    r=min(r,w/2-1e-5,h/2-1e-5);return[(sx*(w/2-r)+r*cos(a0+pi/2*i/n),sy*(h/2-r)+r*sin(a0+pi/2*i/n)) for sx,sy,a0 in((1,1,0),(-1,1,pi/2),(-1,-1,pi),(1,-1,1.5*pi)) for i in range(n+1)]
def gear2(R,r,n=12):
    o=[]
    for i in range(n):
        for f,q in((-.30,r),(-.2,R),(.2,R),(.30,r)):a=TAU*(i+f)/n;o.append((q*cos(a),q*sin(a)))
    return o
def ngon2(r,n,rot=0):return[(r*cos(TAU*i/n+math.radians(rot)),r*sin(TAU*i/n+math.radians(rot))) for i in range(n)]
# ---------- 排列 ----------
def ring(n,R,fn,start=0,arc=360,face=True):
    """n 個 fn(i) 排成圓；face 讓每個跟著轉"""
    g=G()
    for i in range(n):a=start+arc*i/(n if arc>=360 else max(1,n-1));p=fn(i);p.at(R,0,0).rot(0,0,a) if face else p.at(R*cos(math.radians(a)),R*sin(math.radians(a)),0);g.add(p)
    return g
def row(n,dx,fn,dy=0,dz=0):return G([fn(i).at((i-(n-1)/2)*dx,(i-(n-1)/2)*dy,i*dz) for i in range(n)])
def scatter(n,w,d,fn,seed=1,z=None,gap=0):
    """在 w×d 內散布；z=fn(x,y) 貼地形；gap 最小間距"""
    R=random.Random(seed);g=G();P=[];t=0
    while len(P)<n and t<n*40:
        t+=1;x,y=R.uniform(-w/2,w/2),R.uniform(-d/2,d/2)
        if gap and any((x-a)**2+(y-b)**2<gap*gap for a,b in P):continue
        P.append((x,y));g.add(fn(len(P)-1,R).rot(0,0,R.uniform(0,360)).at(x,y,z(x,y) if z else 0))
    return g
def eyes(x=.05,y=-.1,z=.1,r=.018,shine=True):
    """一對黑亮眼睛（正面 -Y）"""
    g=G()
    for s in(-1,1):
        g.add(ball(r,'#15121a','gloss',12).at(s*x,y,z))
        if shine:g.add(ball(r*.32,'#ffffff','gloss',8).at(s*x-r*.3,y-r*.8,z+r*.4))
    return g
# ---------- 輸出 ----------
def wobv(V,amp,f):x,y,z=(V*f).T;w=lambda x,y,z:np.sin(x*1.9+y*1.3+1.7)*np.cos(z*2.1-y*.7)+.5*np.sin(x*4.3-z*3.7+y*4.9);return V+amp*np.stack([w(x,y,z),w(y+3,z,x),w(z+5,x,y)],1)
def _tris(p):
    T=[];D=[]
    for f in p.F:
        if len(f)==3:T.append(f)
        elif len(f)==4:T+=[(f[0],f[1],f[2]),(f[0],f[2],f[3])]
        else:T+=[tuple(f[i] for i in t) for t in tessellate_polygon([[Vector(p.V[i]) for i in f]])]
    T=np.array(T,int).reshape(-1,3);return T
def _fixn(p,T):
    # ngon 三角化後方向可能相反：以原面法線校正
    return T
_DIR=[]
for _i in range(14):_z=sqrt((_i+.5)/14);_a=_i*2.39996;_DIR.append((sqrt(1-_z*_z)*cos(_a),sqrt(1-_z*_z)*sin(_a),_z))
# ---------- 骨架與物理（用法見 BRIEF「骨架與物理」） ----------
SPR=dict(cloth=dict(stiff=.02,drag=.12,grav=1,wind=1),flag=dict(stiff=.01,drag=.08,grav=.35,wind=1.6),rope=dict(stiff=0,drag=.08,grav=1,wind=.35),chain=dict(stiff=0,drag=.05,grav=1.2,wind=.05),hair=dict(stiff=.18,drag=.25,grav=.3,wind=.7),tail=dict(stiff=.22,drag=.22,grav=.15,wind=.3),ear=dict(stiff=.35,drag=.3,grav=.1,wind=.4),jelly=dict(stiff=.3,drag=.1,grav=.2,wind=.2),plant=dict(stiff=.3,drag=.15,grav=.05,wind=1),floppy=dict(stiff=.12,drag=.1,grav=.6,wind=.2))
class Rig:
    """骨架。座標用模型完成後的最終座標（不會跟著 .at/.rot 走）。R=Rig('humanoid') → 加骨頭 → 函式回傳 (物件, dict(rig=R))"""
    def __init__(s,kind='prop'):s.kind=kind;s.b=[];s.ix={};s.col=[]
    def bone(s,name,head,tail,parent=None,r=None,phys=None,**kw):
        """一根骨頭 head→tail。phys='cloth' 等 SPR 名稱或 dict＝會受物理影響；r＝粗細（權重與碰撞用）"""
        if name in s.ix:raise ValueError('骨頭重複 '+name)
        if parent is not None and parent not in s.ix:raise ValueError('找不到父骨 '+parent)
        h,t=np.array(head,float),np.array(tail,float);L=float(np.linalg.norm(t-h))
        if L<1e-5:raise ValueError('骨頭長度 0 '+name)
        q=dict(n=name,h=h,t=t,p=parent,r=L*.25 if r is None else r,ph={**SPR[phys],'type':phys} if isinstance(phys,str) else phys,nb=set(),**kw);s.ix[name]=len(s.b);s.b.append(q);return name
    def chain(s,name,pts,parent=None,phys='rope',r=None,**kw):
        """沿著點列做一串骨頭 name_0,name_1…；軟武器、尾巴、繩子、觸手、頭髮、耳朵"""
        o=[]
        for i in range(len(pts)-1):o.append(s.bone(f'{name}_{i}',pts[i],pts[i+1],o[-1] if o else parent,r,phys,**kw))
        return o
    def cloth(s,name,fn,nu=4,nv=5,parent=None,phys='cloth',loop=False):
        """布料格網：fn(u,v)->(x,y,z)，v=0 是固定的那一邊、v=1 是自由的那一邊；nu 直排數、nv 每排段數。披風、裙襬、旗子、布幔。loop=True 裙子一圈"""
        us=[(i/nu if loop else i/max(1,nu-1)) for i in range(nu)]
        for i,u in enumerate(us):s.chain(f'{name}{i}',[fn(u,j/nv) for j in range(nv+1)],parent,phys,cl=name,cu=i)
        for i in range(nu):
            k=i+1 if i+1<nu else (0 if loop and nu>2 else None)
            if k is None:continue
            for j in range(nv):s.link(f'{name}{i}_{j}',f'{name}{k}_{j}')
    def link(s,a,b):s.b[s.ix[a]]['nb'].add(b);s.b[s.ix[b]]['nb'].add(a)
    def collide(s,bone,r,off=(0,0,0)):
        """碰撞球：布料與頭髮不會穿過。中心＝骨頭起點＋off（公尺）"""
        assert bone in s.ix,bone;s.col.append(dict(bone=bone,r=float(r),off=[float(x) for x in off]))
    def weights(s,p,S):
        """每個頂點 4 根骨頭：先找最近的骨頭，只跟相鄰骨頭混合（左右腿不會互拉），再沿表面平滑"""
        n=len(s.b);V=p.V;b=getattr(p,'bind',None);A=np.array([q['h'] for q in s.b]);B=np.array([q['t'] for q in s.b]);rr=np.array([q['r'] for q in s.b]);use=np.ones(n,bool)
        if b:
            import fnmatch;bs=[b] if isinstance(b,str) else list(b);ix=[i for i,q in enumerate(s.b) if any(fnmatch.fnmatchcase(q['n'],x) for x in bs)]
            if not ix:raise ValueError('skin 找不到骨頭 %s'%b)
            use[:]=False;use[ix]=True
        def dist(V):
            d=B-A;t=np.clip(((V[:,None]-A)*d).sum(2)/(d*d).sum(1),0,1);x=np.linalg.norm(V[:,None]-A-d*t[:,:,None],axis=2)
            x=np.where(use,np.maximum(0,x-rr)+x*.05,1e9);return x
        nb=np.eye(n,dtype=bool)
        for i,q in enumerate(s.b):
            for k in ([s.ix[q['p']]] if q['p'] else [])+[s.ix[x] for x in q['nb']]:nb[i,k]=nb[k,i]=True
        rigid=b is None and np.ptp(V,axis=0).max()<.16*S or use.sum()==1
        if rigid:d=dist(V.mean(0)[None]);W=np.zeros((len(V),n));W[:,d[0].argmin()]=1
        else:
            d=dist(V);m=d.argmin(1);e=np.maximum(d.min(1),S*.004)[:,None];W=np.where(nb[m]&use,1/(d+e)**4,0);W/=W.sum(1,keepdims=True)
            _,w=np.unique(np.round(V/max(1e-7,S*1e-5)).astype(np.int64),axis=0,return_inverse=True);w=w.reshape(-1);k=w.max()+1;X=np.zeros((k,n));c=np.bincount(w,minlength=k)[:,None];np.add.at(X,w,W);X/=c
            E=np.array([(f[i],f[(i+1)%len(f)]) for f in p.F for i in range(len(f))]);a,z=w[E[:,0]],w[E[:,1]];g=np.maximum(1,np.bincount(a,minlength=k)+np.bincount(z,minlength=k))[:,None]
            for _ in range(4):Y=np.zeros_like(X);np.add.at(Y,a,X[z]);np.add.at(Y,z,X[a]);X=np.where(g>0,.5*X+.5*Y/g,X);X/=np.maximum(1e-12,X.sum(1,keepdims=True))
            W=X[w]
        k=min(4,n);o=np.argsort(-W,axis=1)[:,:k];w=np.take_along_axis(W,o,1);w=np.where(w<.02,0,w);w/=w.sum(1,keepdims=True);o=np.where(w>0,o,0)
        return np.pad(o,((0,0),(0,4-k))).astype(np.uint16),np.pad(w,((0,0),(0,4-k))).astype(np.float32)
def humanoid(hip,neck,head,shoulder,elbow,hand,hipj,knee,foot,toe=None,finger=None):
    """兩腳人形。只給左邊（模型面向 -Y，左手在 +X），右邊自動鏡像。
    hip 骨盆中心、neck 脖子底、head 頭頂；shoulder/elbow/hand 肩肘腕；hipj/knee/foot 大腿根、膝、腳踝；toe 腳尖、finger 手掌末端"""
    R=Rig('humanoid');v=lambda a:np.array(a,float);hp,nk,hd=v(hip),v(neck),v(head);sp=hp+(nk-hp)*.35;ch=hp+(nk-hp)*.68;hb=nk+(hd-nk)*.18
    w=abs(shoulder[0]);R.bone('hips',hp,sp,r=w*.8);R.bone('spine',sp,ch,'hips',w*.95);R.bone('chest',ch,nk,'spine',w*.95);R.bone('neck',nk,hb,'chest',w*.25);R.bone('head',hb,hd,'neck',np.linalg.norm(hd-hb)*.4)
    for k,g in(('L',1),('R',-1)):
        m=lambda a:v(a)*(g,1,1);sh,el,ha=m(shoulder),m(elbow),m(hand);fi=m(finger) if finger is not None else ha+(ha-el)*.35
        R.bone('shoulder.'+k,ch+(nk-ch)*.7+(sh-nk)*(.25,.25,0),sh,'chest',w*.2);R.bone('upperArm.'+k,sh,el,'shoulder.'+k,np.linalg.norm(el-sh)*.15);R.bone('lowerArm.'+k,el,ha,'upperArm.'+k);R.bone('hand.'+k,ha,fi,'lowerArm.'+k)
        a,b,c=m(hipj),m(knee),m(foot);t=m(toe) if toe is not None else c+v((0,-1,-.3))*np.linalg.norm(b-c)*.5
        R.bone('upperLeg.'+k,a,b,'hips');R.bone('lowerLeg.'+k,b,c,'upperLeg.'+k);R.bone('foot.'+k,c,t,'lowerLeg.'+k)
    return R
def quadruped(hip,chest,neck,head,nose,front,elbow,paw,back,knee,hock,toe,tail=None,tail_phys='tail'):
    """四腳動物。hip 骨盆、chest 胸口、neck 頸根、head 頭根、nose 鼻尖；前腳 front→elbow→paw、後腳 back→knee→hock→toe 只給 +X 那側；tail 點列"""
    R=Rig('quadruped');v=lambda a:np.array(a,float);hp,cs,nk=v(hip),v(chest),v(neck);md=(hp+cs)/2;w=max(abs(front[0]),abs(back[0]))
    R.bone('hips',hp,md,r=w);R.bone('spine',md,cs,'hips',w);R.bone('chest',cs,nk,'spine',w);R.bone('neck',nk,head,'chest');R.bone('head',head,nose,'neck',np.linalg.norm(v(nose)-v(head))*.5)
    for k,g in(('L',1),('R',-1)):
        m=lambda a:v(a)*(g,1,1);a,b,c=m(front),m(elbow),m(paw);R.bone('frontUpper.'+k,a,b,'chest');R.bone('frontLower.'+k,b,c,'frontUpper.'+k)
        a,b,c,d=m(back),m(knee),m(hock),m(toe);R.bone('backUpper.'+k,a,b,'hips');R.bone('backLower.'+k,b,c,'backUpper.'+k);R.bone('backFoot.'+k,c,d,'backLower.'+k)
    if tail is not None:R.chain('tail',tail,'hips',tail_phys)
    return R
def finish(obj,wob=1.0,ao=1.0,tile=None,ground=True,rig=None,origin=None):
    """整理成 {材質:(P,N,UV,C,I)}；做手捏起伏、環境遮蔽、方塊 UV"""
    P=[p for p in (obj if hasattr(obj,'parts') else G(obj)).parts() if len(p.F)]
    for i,p in enumerate(P):
        if not np.isfinite(np.asarray(p.V,float)).all():print('  ⚠第',i,'個零件（',p.m,'）有 NaN 頂點，會消失')
    _skconv(P);_facetex(P);V=np.concatenate([p.V for p in P]);lo,hi=np.nanmin(V,0),np.nanmax(V,0);S=float((hi-lo).max())
    sh=np.array([(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2] if ground else 0]) if origin is None else np.array(list(origin)+[0]*(3-len(origin)),float);tl=tile or min(1.1,max(S*.42,.02));amp=.0022*min(3.5,max(.02,S/1.6))*wob;fr=17/min(3.5,max(.02,S/1.6))
    out={};allT=[];allV=[];o=0;tmp=[]
    if rig:rig.off=sh # 模型會置中貼地，骨架一起平移
    for p in P:
        T=_tris(p);v=wobv(p.V-sh,amp,fr);a,b,c=v[T[:,0]],v[T[:,1]],v[T[:,2]];n=np.cross(b-a,c-a);ar=np.linalg.norm(n,axis=1);k=ar>1e-14*max(1e-6,S*S);T=T[k];n=n[k];ar=ar[k]
        if not len(T):continue
        if p.m=='skin':n=np.cross(p.V[T[:,1]]-p.V[T[:,0]],p.V[T[:,2]]-p.V[T[:,0]]);ar=np.maximum(np.linalg.norm(n,axis=1),1e-20) # 皮膚：位置照舊有手捏起伏，光影用沒有起伏的面算，看起來平滑
        fn=n/ar[:,None];allT.append(T+o);allV.append(v);o+=len(v);tmp.append((p,v,T,n,fn))
    AV=np.concatenate(allV);AT=np.concatenate(allT);AO_=[t for t,q in zip(allT,tmp) if MATS[q[0].m][5]==1];AT=np.concatenate(AO_ or allT);bvh=BVHTree.FromPolygons(AV.tolist(),AT.tolist()) if ao else None;R=S*.3 # 透明材質不擋光
    for p,v,T,n,fn in tmp:
        nt=len(T);cv=T.reshape(-1);cf=np.repeat(np.arange(nt),3)
        # 位置相同的頂點視為同一點（避免接縫）
        _,wid=np.unique(np.round(v/max(1e-7,S*1e-5)).astype(np.int64),axis=0,return_inverse=True);wv=wid.reshape(-1)[cv]
        if p.flat:cn=fn[cf]
        else:
            od=np.argsort(wv,kind='stable');sw=wv[od];st=np.flatnonzero(np.r_[True,sw[1:]!=sw[:-1]]);sz=np.diff(np.r_[st,len(sw)]);gi=np.repeat(np.arange(len(st)),sz);rep=sz[gi];A=np.repeat(np.arange(len(sw)),rep);off=np.arange(len(A))-np.repeat(np.cumsum(np.r_[0,rep[:-1]]),rep);Bx=st[gi[A]]+off
            i1=od[A];i2=od[Bx];ok=(fn[cf[i1]]*fn[cf[i2]]).sum(1)>cos(math.radians(p.crease or CREASE));cn=np.zeros((nt*3,3));np.add.at(cn,i1[ok],n[cf[i2[ok]]]);l=np.linalg.norm(cn,axis=1,keepdims=True);cn=np.where(l>1e-20,cn/np.maximum(l,1e-20),fn[cf])
        C=p.C[cv].copy()
        if p.m=='skin' and getattr(p,'tex',None) is not None:C=p.fc_[cv].copy()
        if ao and MATS[p.m][5]==1 and not MATS[p.m][6]:
            vn=np.zeros((len(v),3));np.add.at(vn,cv,cn);vn/=np.linalg.norm(vn,axis=1,keepdims=True)+1e-12;occ=np.ones(len(v));used=np.unique(cv)
            step=max(1,len(AV)//30000+1);D=_DIR[::step]
            for i in used:
                N_=Vector(vn[i]);t=N_.orthogonal().normalized();b=N_.cross(t);q=Vector(v[i])+N_*(S*.004);h=0
                for d in D:
                    r=t*d[0]+b*d[1]+N_*d[2];x=bvh.ray_cast(q,r,R)
                    if x[0] is not None:h+=1-.6*x[3]/R
                    elif ground and r.z<0 and q.z<-r.z*R:h+=.55*(1-max(0,q.z)/(-r.z*R+1e-9))
                occ[i]=max(.2,1-.62*ao*h/len(D))
            if p.m=='skin': # 遮蔽陰影抹平，皮膚才不會一塊一塊
                e=np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]);e=np.concatenate([e,e[:,::-1]]);w=wid.reshape(-1);k=w.max()+1;c0=np.maximum(1,np.bincount(w[used],minlength=k));o_=np.bincount(w[used],occ[used],k)/c0;g_=np.maximum(1,np.bincount(w[e[:,0]],minlength=k))
                for _ in range(6):o_=.5*o_+.5*np.bincount(w[e[:,0]],o_[w[e[:,1]]],k)/g_
                occ[used]=o_[w[used]]
            C*=np.stack([occ[cv]**.92,occ[cv],occ[cv]**1.03],1)
        ax=np.abs(fn).argmax(1)[cf];q=v[cv]/tl;uv=np.where((ax==0)[:,None],q[:,[1,2]],np.where((ax==1)[:,None],q[:,[0,2]],q[:,[0,1]]))
        if p.m in('wood','metal'): # 木紋、金屬拉絲順著零件的長邊
            e=np.ptp(p.V,axis=0);w=(ax!=2) if e[2]>1.2*max(e[0],e[1]) else (ax==2) if e[1]>1.2*max(e[0],e[2]) else None
            if w is not None:uv[w]=np.stack([uv[w,1],-uv[w,0]],1)
        if p.m=='skin':uv=p.uv_[cv].copy() if getattr(p,'tex',None) is not None else np.tile(F2D['w'],(len(cv),1))
        key=p.m+('#%d%d%d'%tuple(np.round(p.C.mean(0)*2).astype(int)) if MATS[p.m][6]>.2 else '') # 發光色依零件顏色分組，不再混成一色
        X=(v[cv],cn,uv,np.clip(C,0,1))
        if rig:J_,W_=rig.weights(p,S);X+=(J_[cv].astype(np.float32),W_[cv])
        out.setdefault(key,[]).append(X)
    res={};tri=0
    for m,L in out.items():
        a=[np.concatenate(x).astype(np.float32) for x in zip(*L)];K=np.concatenate([np.round(a[0]/max(1e-7,S*1e-5)),np.round(a[1]*60),np.round(a[2]*20000 if m=='skin' else a[2]*2000),np.round(a[3]*255)]+([a[4],np.round(a[5]*255)] if rig else []),1).astype(np.int64);_,i,inv=np.unique(K,axis=0,return_index=True,return_inverse=True);res[m]=(*[x[i] for x in a[:4]],inv.reshape(-1).astype(np.uint32))+((a[4][i],a[5][i]) if rig else ());tri+=len(inv.reshape(-1))//3
    return res,dict(size=[round(float(x),4) for x in (hi-lo)],tris=tri,**(dict(bones=len(rig.b),phys=sum(q['ph'] is not None for q in rig.b),rig=rig.kind) if rig else {}))
def write_glb(res,path,name,rig=None):
    B=bytearray();bv=[];ac=[];mt=[];pr=[];im=[];tx=[];cache={}
    def view(b,t=None):
        while len(B)%4:B.append(0)
        bv.append({'buffer':0,'byteOffset':len(B),'byteLength':len(b),**({'target':t} if t else {})});B.extend(b);return len(bv)-1
    def acc(a,ct,ty,t,mm=False):ac.append({'bufferView':view(a.tobytes(),t),'componentType':ct,'count':len(a) if ty!='SCALAR' else a.size,'type':ty,**({'min':a.min(0).tolist(),'max':a.max(0).tolist()} if mm else {})});return len(ac)-1
    def img(n):
        if n not in cache:b=open(os.path.join(TEX,n+'.png'),'rb').read();im.append({'bufferView':view(b),'mimeType':'image/png','name':n});tx.append({'source':len(im)-1,'sampler':0});cache[n]=len(tx)-1
        return cache[n]
    for m,(P,N,U,C,I,*JW) in res.items():
        m=m.split('#')[0];r,me,nt,ns,bt,al,em=MATS[m];q={'name':m,'pbrMetallicRoughness':{'roughnessFactor':r,'metallicFactor':me}}
        if bt=='@face':
            if F2D['png'] is None:bt=None
            else:im.append({'bufferView':view(F2D['png']),'mimeType':'image/png','name':'face'});tx.append({'source':len(im)-1,'sampler':1});q['pbrMetallicRoughness']['baseColorTexture']={'index':len(tx)-1};bt=None
        if bt:q['pbrMetallicRoughness']['baseColorTexture']={'index':img(bt)}
        if nt:q['normalTexture']={'index':img(nt),'scale':ns}
        if al<1:q['alphaMode']='BLEND';q['pbrMetallicRoughness']['baseColorFactor']=[1,1,1,al];q['doubleSided']=True
        if em:
            c=_lin(C.mean(0));q['emissiveFactor']=[float(min(1,x*em)) for x in c]
        mt.append(q);P2=np.stack([P[:,0],P[:,2],-P[:,1]],1).astype(np.float32);N2=np.stack([N[:,0],N[:,2],-N[:,1]],1).astype(np.float32);U2=np.stack([U[:,0],1-U[:,1]],1).astype(np.float32);C2=np.round(np.c_[_lin(C),np.ones(len(C))]*65535).astype(np.uint16)
        pr.append({'attributes':{'POSITION':acc(P2,5126,'VEC3',34962,True),'NORMAL':acc(N2,5126,'VEC3',34962),'TEXCOORD_0':acc(U2,5126,'VEC2',34962),'COLOR_0':acc(C2,5123,'VEC4',34962)},'indices':acc(I.astype(np.uint32),5125,'SCALAR',34963),'material':len(mt)-1});ac[pr[-1]['attributes']['COLOR_0']]['normalized']=True
        if JW:pr[-1]['attributes'].update(JOINTS_0=acc(JW[0].astype(np.uint16),5123,'VEC4',34962),WEIGHTS_0=acc(JW[1].astype(np.float32),5126,'VEC4',34962))
    nodes=[{'mesh':0,'name':name}];roots=[0];skin=None
    if rig: # 每根骨頭的靜止姿勢旋轉都是 0，只有位移；物理參數放 extras.phys（three.js 會讀到 userData）
        g=lambda a:np.array([a[0],a[2],-a[1]],float);n=len(rig.b);M4=np.tile(np.eye(4),(n,1,1))
        for i,q in enumerate(rig.b):
            f=lambda a:g(a-rig.off);h=f(q['h']);M4[i,:3,3]=-h;o=h-(f(rig.b[rig.ix[q['p']]]['h']) if q['p'] else 0);e={'tail':[round(float(x),5) for x in f(q['t'])-h],'r':round(float(q['r']),5)}
            if q['ph']:e['phys']={k:v for k,v in q['ph'].items()}
            if q['nb']:e['link']=sorted(q['nb'])
            if 'cl' in q:e['cloth']=q['cl']
            nodes.append({'name':q['n'],'translation':[float(x) for x in o],'extras':e})
            if q['p']:nodes[1+rig.ix[q['p']]].setdefault('children',[]).append(1+i)
            else:roots.append(1+i)
        skin={'joints':list(range(1,n+1)),'inverseBindMatrices':acc(M4.transpose(0,2,1).reshape(n,16).astype(np.float32),5126,'MAT4',None),'name':'rig'};nodes[0]['skin']=0
        nodes[0]['extras']={'rig':rig.kind,'colliders':[{**c,'off':[c['off'][0],c['off'][2],-c['off'][1]]} for c in rig.col]}
    while len(B)%4:B.append(0)
    j={'asset':{'version':'2.0','generator':'moyu-kit'},'scene':0,'scenes':[{'nodes':roots}],'nodes':nodes,**({'skins':[skin]} if skin else {}),'meshes':[{'name':name,'primitives':pr}],'materials':mt,'accessors':ac,'bufferViews':bv,'buffers':[{'byteLength':len(B)}]}
    if im:j.update(images=im,textures=tx,samplers=[{'wrapS':10497,'wrapT':10497,'magFilter':9729,'minFilter':9987}]+([{'wrapS':33071,'wrapT':33071,'magFilter':9729,'minFilter':9987}] if F2D['png'] and '@face' in [MATS[m.split('#')[0]][4] for m in res] else []))
    s=json.dumps(j,ensure_ascii=False).encode();s+=b' '*(-len(s)%4);open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(s)+len(B))+struct.pack('<II',len(s),0x4E4F534A)+s+struct.pack('<II',len(B),0x004E4942)+bytes(B))

# ---------- 2D 貼圖臉：照遊戲《上課摸魚》老師 face2()／headC() 的做法（說明在 docs/人物貼圖臉說明.md） ----------
# 用法：分類檔最後一行 _FT26=face2d_on(globals())。臉部貼圖先畫在 Cv 畫布（五官層和底色層分開），輸出時才合成、多張臉拼成一張
F2D={'png':None,'on':False,'do':False,'w':(.04,.04),'ac':[],'an':[],'sk':[],'LN':None,'lo':False}
class _Sk(str):pass
SKIN_=_Sk('wax') # 皮膚記號：建模過程中等於 'wax'，舊的修正、併材質都照舊；整件做完才換成 'skin'
class _Beast(BaseException):pass
class Cv:
    """小畫布（numpy，sRGB，y 朝下，跟網頁 canvas 同樣座標）"""
    def __init__(s,S,col):s.S=S;s.sk=col;s.a=np.zeros((S,S,3));s.al=np.zeros((S,S,1));s.cl=None;s.ey={};s.un=False
    def _put(s,m,x0,y0,c,al):
        if s.cl is not None:m=m*s.cl[y0:y0+m.shape[0],x0:x0+m.shape[1]]
        w=(m*al)[:,:,None];k=np.s_[y0:y0+m.shape[0],x0:x0+m.shape[1]];c=(rgb(c) if isinstance(c,str) else np.asarray(c))*255
        if s.un:w=w*(1-s.al[k]);s.a[k]+=c*w;s.al[k]+=w
        else:s.a[k]=s.a[k]*(1-w)+c*w;s.al[k]=s.al[k]*(1-w)+w
    def _box(s,x0,y0,x1,y1):
        x0,y0=max(0,int(x0)-2),max(0,int(y0)-2);x1,y1=min(s.S,int(x1)+3),min(s.S,int(y1)+3)
        return None if x1<=x0 or y1<=y0 else (x0,y0,*np.meshgrid(np.arange(x0,x1)+.5,np.arange(y0,y1)+.5))
    def _ell(s,x,y,rx,ry,rot=0):
        R=max(rx,ry);b=s._box(x-R,y-R,x+R,y+R)
        if b is None:return None
        x0,y0,X,Y=b;c,q=cos(rot),sin(rot);U=((X-x)*c+(Y-y)*q)/rx;V=(-(X-x)*q+(Y-y)*c)/ry;d=np.sqrt(U*U+V*V)+1e-9;g=np.sqrt((U/rx)**2+(V/ry)**2)/d+1e-9;return np.clip(.5-(d-1)/g,0,1),x0,y0
    def ell(s,x,y,rx,ry,c,al=1,rot=0):
        m=s._ell(x,y,rx,ry,rot)
        if m:s._put(*m,c,al)
    def clip_ell(s,x,y,rx,ry,rot=0):s.cl=np.zeros((s.S,s.S));m,a,b=s._ell(x,y,rx,ry,rot);s.cl[b:b+m.shape[0],a:a+m.shape[1]]=m
    def _poly(s,P):
        P=np.array(P,float);b=s._box(*P.min(0),*P.max(0));x0,y0,X,Y=b;m=np.zeros(X.shape)
        for ox in(-.375,-.125,.125,.375):
            for oy in(-.375,-.125,.125,.375):
                x,y=X+ox,Y+oy;k=np.zeros(X.shape,bool)
                for (ax,ay),(bx,by) in zip(P,np.roll(P,-1,0)):
                    if ay!=by:k^=((ay>y)!=(by>y))&(x<(bx-ax)*(y-ay)/(by-ay)+ax)
                m+=k/16
        return m,x0,y0
    def poly(s,P,c,al=1):s._put(*s._poly(P),c,al)
    def clip_poly(s,P):s.cl=np.zeros((s.S,s.S));m,a,b=s._poly(P);s.cl[b:b+m.shape[0],a:a+m.shape[1]]=m
    def line(s,P,w,c,al=1):
        """圓頭線；w 可以是一個數或每點一個數"""
        P=np.array(P,float);W=np.broadcast_to(np.asarray(w,float),(len(P),))/2;r=W.max();b=s._box(*(P.min(0)-r),*(P.max(0)+r))
        if b is None:return
        x0,y0,X,Y=b;D=np.full(X.shape,1e9)
        for i in range(len(P)-1):
            a,d=P[i],P[i+1]-P[i];L=d@d
            if L<1e-9:continue
            t=np.clip(((X-a[0])*d[0]+(Y-a[1])*d[1])/L,0,1);D=np.minimum(D,np.hypot(X-a[0]-t*d[0],Y-a[1]-t*d[1])-(W[i]*(1-t)+W[i+1]*t))
        s._put(np.clip(.5-D,0,1),x0,y0,c,al)
    def comp(s,base=None):
        """底色層＋五官層；左下角白色塊給其他皮膚用（在頭的投影圓以外）"""
        x=(np.tile(rgb(s.sk)*255,(s.S,s.S,1)) if base is None else base*255)*(1-s.al)+s.a;x[int(s.S*.9):,:int(s.S*.1)]=255;return x
def _png(a):
    import zlib;a=np.clip(np.round(a),0,255).astype(np.uint8);h,w=a.shape[:2];raw=np.concatenate([np.zeros((h,1),np.uint8),a.reshape(h,-1)],1).tobytes();ck=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
    return b'\x89PNG\r\n\x1a\n'+ck(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+ck(b'IDAT',zlib.compress(raw,9))+ck(b'IEND',b'')
def _qd(a,b,c,n=14):
    """二次曲線（同 canvas 的 quadraticCurveTo）"""
    a,b,c=(np.array(x,float) for x in(a,b,c));return[tuple(a*(1-t)**2+b*2*t*(1-t)+c*t*t) for t in np.linspace(0,1,n)]
def facepaint(sk,eye='dot',brow='#4a3428',mouth='smile',nose=1,blush=.5,wr=0,lash=False,lip=None,az=23,el=-7,es=1,bt=0,freckle=False,ear=True,iris='#3a2a22',ec=None,pup='round',tilt=0,bel=-23,baz=36,nc=None,mz2=None,S=512,x=None,look=(0,0),mel=-33,ps=1,lid=0,low=0,sides=(-1,1),ms=1):
    """照 face2() 的非 TOON 分支畫五官。參數意義和舊的 face() 相同。回傳畫布"""
    h=S/2;ra=math.radians;px=lambda u:h+u*h*.98;py=lambda v:h-v*h*.98;U=lambda a,e:(cos(ra(e))*sin(ra(a)),sin(ra(e)));Q=lambda a,e:(px(U(a,e)[0]),py(U(a,e)[1]))
    mul=lambda c,k:hexs(_srgb(_lin(rgb(c))*_lin(rgb(k))));dk=mul(sk,'#c07a68');LN='#3a2018';x=x or Cv(S,sk);age=min(1,wr/.45)
    # 腮紅：五層疊起來的橢圓
    bu,bv=U(baz,bel)
    for s_ in sides if blush else():
        for r in range(5,0,-1):x.ell(px(s_*bu),py(bv),r*12,r*10,'#ef6a50',.07*min(1.6,blush))
    W=lerp_(.19,.17,age)*h*es;H=lerp_(.21,.17,age)*h*es
    if eye=='dot':W*=.86;H*=.9
    dv=U(0,el)[1]-U(0,-7)[1]
    for s_ in sides:
        X,Y=Q(s_*az,el);rt=ra(s_*tilt)*-1
        if eye in('dot','white','iris','glow'):
            x.ell(X,Y+2,W+7,H+7,dk,.5,rt);x.ell(X,Y,W,H,'#fffdf8' if eye!='glow' else iris,1,rt);x.clip_ell(X,Y,W,H,rt);x.ey[s_]=(X,Y,W,H,rt);cx=X-s_*W*.12*(not any(look))+look[0]*W*.42;Y0=Y;Y=Y-look[1]*H*.36;H0=H;H=H*ps
            if eye=='dot':x.ell(cx,Y,.62*H,.66*H,ec or '#17100e');r=.62*H
            elif eye=='white':x.ell(cx,Y,.5*H,.5*H,iris);x.ell(cx,Y,.34*H,.34*H,'#17100e');r=.48*H
            else:
                r=.7*H
                if eye=='iris':x.ell(cx,Y,.74*H,.78*H,mix(iris,'#1a0d10',.6));x.ell(cx,Y,.66*H,.7*H,iris)
                if pup:x.ell(cx,Y,*{'round':(.38*H,.42*H),'slit':(.15*H,.62*H),'bar':(.5*H,.18*H)}[pup],'#17100e')
            if eye!='glow' or pup:x.ell(cx-r*.35,Y-r*.4,r*.32,r*.32,'#ffffff')
            x.cl=None;Y=Y0;H=H0
            if lid or low:x.lid(s_,lid,low,shade(sk,-.035),LN)
        elif eye=='happy':x.line(_qd((X-W,Y+H*.24),(X,Y-H*.72),(X+W,Y+H*.24)),15*es,LN)
        elif eye=='shut':x.line(_qd((X-W,Y),(X,Y+H*.5),(X+W,Y)),15*es,LN)
        if lash and eye not in('happy','shut'):
            c='#2a1a14';x.line(_qd((X-s_*W*.95,Y-H*.35),(X-s_*W*.1,Y-H*1.42),(X+s_*W*1.06,Y-H*.3)),np.interp(np.linspace(0,1,14),[0,.4,1],[5,11,9]),c)
            x.line(_qd((X+s_*W*.98,Y-H*.38),(X+s_*W*1.2,Y-H*.5),(X+s_*W*1.42,Y-H*.8)),[*np.linspace(9,4,14)],c);x.line(_qd((X+s_*W*.72,Y-H*.72),(X+s_*W*.92,Y-H*.9),(X+s_*W*1.04,Y-H*1.18)),[*np.linspace(8,4,14)],c)
        if brow and brow!='x':
            by=Y-H*(1.62 if eye!='happy' else 1.3)-(6 if lash and eye!='happy' else 0);bw=W*1.2;tl=8*bt;x.line(_qd((X-s_*bw*.85,by+tl*.6),(X+s_*bw*.1,by-12-tl*.15),(X+s_*bw,by-tl*.5)),lerp_(20,25,age),brow)
        if wr:
            a=.9*min(1,.35+wr*.7);w=lerp_(6,11,age)
            k=1.24 if eye!='happy' else .72;x.line(_qd((X-W*.62,Y+H*k),(X,Y+H*(k+.42)),(X+W*.66,Y+H*k)),w*.85,dk,a*.8)
            x.line(_qd((px(s_*.25),py(-.385+dv)),(px(s_*.41),py(-.46+dv)),(px(s_*.40),py(-.63+dv))),w,dk,a)
            for (u0,v0),(u1,v1) in(((.66,.02),(.78,.08)),((.66,-.04),(.79,-.05))):x.line([(px(s_*u0),py(v0+U(0,el)[1])),(px(s_*u1),py(v1+U(0,el)[1]))],w,dk,a)
        if freckle:
            for q in range(4):x.ell(*Q(s_*(20+q*6),-23.5-(q*5)%7*.8),5,5,mix(sk,'#a8542e',.6),.9)
    if wr>.6:
        for v in(.5,.6):x.line(_qd((px(-.3),py(v)),(px(0),py(v-.05)),(px(.3),py(v))),10,dk,.8)
    # 嘴
    mx=px(0);my=py(U(0,mel)[1]);mw=.2*h*ms;LC=mix(sk,'#7a2c22',.82) if not lip else mix(lip,'#5a1218',.45)
    if lip and mouth in('smile','flat'):
        d=9 if mouth=='smile' else 0;L=_qd((mx-mw*.8,my-d),(mx-mw*.35,my-13+d*.4),(mx,my-6+d*.5))+_qd((mx,my-6+d*.5),(mx+mw*.35,my-13+d*.4),(mx+mw*.8,my-d))+_qd((mx+mw*.8,my-d),(mx,my+30+d),(mx-mw*.8,my-d));x.poly(L,lip,.92)
    if mouth=='smile':x.line(_qd((mx-mw*.85,my-9),(mx,my+(24 if not lip else 20)),(mx+mw*.85,my-9)),10 if not lip else 6,LC)
    elif mouth=='flat':x.line(_qd((mx-mw*.62,my),(mx,my+6),(mx+mw*.62,my)),10 if not lip else 6,LC)
    elif mouth=='o':x.ell(mx,my,mw*.52+5,31,LC);x.ell(mx,my,mw*.52-5,21,'#5a1218');x.clip_ell(mx,my,mw*.52-5,21);x.ell(mx,my+20,mw*.42,13,'#e8656a');x.cl=None
    elif mouth in('open','grin'):
        t=my-20;b=(82 if mouth=='open' else 52);P=_qd((mx-mw*1.12,t),(mx,t+10),(mx+mw*1.12,t))+_qd((mx+mw*1.12,t),(mx+mw*.95,t+b*.62),(mx,t+b*.66))[1:]+_qd((mx,t+b*.66),(mx-mw*.95,t+b*.62),(mx-mw*1.12,t))[1:]
        x.poly(P,'#5a1218' if mouth=='open' else '#fffaf0');x.clip_poly(P)
        if mouth=='open':x.ell(mx,t+b*.68,mw*.66,b*.27,'#e8656a');x.poly([(mx-mw*1.2,t-6),(mx+mw*1.2,t-6),(mx+mw*1.2,t+7)]+_qd((mx+mw*1.0,t+13),(mx,t+24),(mx-mw*1.0,t+13))+[(mx-mw*1.2,t+7)],'#fffaf0')
        else:
            for i in range(-3,4):x.line([(mx+i*mw*.32,t-9),(mx+i*mw*.32,t+b)],3.5,LC,.45)
        x.cl=None;x.line(P+[P[0]],8,LC)
    elif mouth in ARCS:L_=ARCS[mouth];P=[Q(a,e+mel) for a,e in L_];x.line(P if len(P)<3 else _f2smooth(P),10,LC)
    elif mouth=='pout':x.ell(mx,my,19,16,mix(sk,'#c8503f',.6))
    elif mouth=='teeth':
        P=[(mx+a*mw*1.05,my+b*24) for a,b in rrect2(2,2,.7,5)];x.poly(P,'#fffaf0')
        for i in(-.52,0,.52):x.line([(mx+i*mw,my-22),(mx+i*mw,my+22)],3.5,LC,.55)
        x.line([(mx-mw,my),(mx+mw,my)],3.5,LC,.7);x.line(P+[P[0]],8,LC)
    return x
def _f2smooth(P,n=6):
    P=np.array([P[0],*P,P[-1]],float);t=np.linspace(0,1,n,endpoint=False)[:,None];o=[]
    for i in range(1,len(P)-2):a,b,c,d=P[i-1:i+3];o+=list(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return o+[P[-1]]
ARCS=dict(frown=[(-11,-4),(-5,1),(5,1),(11,-4)],smirk=[(-8,0),(0,-1),(6,1),(13,5)],wavy=[(-13,0),(-8,3),(-3,-2),(3,3),(8,-2),(13,1)])
def _cvlid(x,s_,up,low,c,ln='#3a2018',rot=0):
    """畫在貼圖上的眼皮：up 上眼皮、low 下眼皮蓋住多少（0..1）"""
    if s_ not in x.ey:return
    X,Y,W,H,rt=x.ey[s_];rt+=math.radians(rot)*s_;W+=3;H+=3;c_,q=cos(rt),sin(rt);R=lambda P:[(X+a*c_-b*q,Y+a*q+b*c_) for a,b in P]
    for t,k in((up,-1),(low,1)):
        if t<=0:continue
        y=k*H*(1-2*t);b=[(a*W*1.06,y+k*-.07*H*(1-a*a)) for a in np.linspace(-1,1,13)];x.clip_ell(X,Y,W,H,rt);x.poly(R(b+[(W*1.3,k*H*1.3),(-W*1.3,k*H*1.3)]),c);x.cl=None
        w=math.sqrt(max(.04,1-(1-2*t)**2));x.line(R([(a*W*w*1.03,y+k*-.07*H*(1-a*a)) for a in np.linspace(-1,1,13)]),9 if k<0 else 6,ln)
Cv.lid=_cvlid
def _srgb(c):c=np.asarray(c,float);return np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
def lerp_(a,b,t):return a+(b-a)*t
_HB={}
class FPart(Part):
    keep=property(lambda s:1,lambda s,v:None) # 臉不能減面，否則貼圖座標會亂
def headmesh(s,f,sk,cv,na=44,nb=23,tight=1.15):
    """平滑蛋形頭＋headC() 的正面投影 UV。f(az,el)->頭部座標"""
    T_=np.linspace(-1,1,na+1)[:-1];A=np.sign(T_)*np.abs(T_)**tight*180;B=np.linspace(90,-90,nb);AE=[(0,90)]+[(a,b) for b in B[1:-1] for a in A]+[(0,-90)];X=[f(a,b) for a,b in AE];n=len(A);F=[];r=math.radians
    for i in range(n):
        F.append((0,1+i,1+(i+1)%n));q=1+n*(nb-3);F.append((len(X)-1,q+(i+1)%n,q+i))
        for j in range(nb-3):q=1+j*n;F.append((q+i,q+n+i,q+n+(i+1)%n,q+(i+1)%n))
    x=FPart(X,F,sk,SKIN_)
    # 在變形前的單位球上做正面投影；耳朵以後取圓外的膚色，後腦正中的接縫從貼圖最上緣繞過去，不會橫切過五官
    x.uv=np.array([(.5+.49*cos(r(e))*sin(r(a)),.5+.49*sin(r(e))) if abs(a)<=93 else (.988 if a>0 else .012,.5+.47*(abs(a)-93)/87) for a,e in AE])
    x.tex=cv;x.texc=sk;x.ae=(A,B);x.fr=np.array([abs(a)<=93 for a,e in AE]);x.src=np.arange(len(X));s.cv=cv;F2D['sk'].append(sk);return x
def _bake(p):
    """頂點上色（胡渣、臉譜、花紋、腮紅）搬到貼圖底色層；回傳 (底色圖或 None, 頂點色倍率)"""
    A,B=p.ae;n=len(A);sk=rgb(p.texc);C=np.tile(sk,(2+n*(len(B)-2),1)).astype(float)
    if len(p.src)!=len(p.C):print('  ⚠臉的頂點數對不上，臉上的上色沒有搬進貼圖');return None,np.clip(p.C/np.maximum(sk,.02),0,1)
    C[p.src]=p.C;fr=p.fr[p.src]
    if np.abs(p.C[fr]-sk).max(initial=0)<.012:return None,np.clip(p.C/np.maximum(sk,.02),0,1)
    G_=np.concatenate([np.repeat(C[:1],n,0),C[1:-1],np.repeat(C[-1:],n,0)]).reshape(len(B),n,3);G_=np.concatenate([G_,G_[:,:1]],1);A2=np.append(A,180.);S=p.tex.S
    def at(u,v):
        x,y=(u-.5)/.49,(v-.5)/.49;l=np.maximum(1,np.hypot(x,y));x,y=x/l,y/l;e=np.degrees(np.arcsin(np.clip(y,-1,1)));a=np.degrees(np.arcsin(np.clip(x/np.maximum(np.sqrt(np.maximum(0,1-y*y)),1e-6),-1,1)))
        i=np.interp(-e,-B,np.arange(len(B)));j=np.interp(a,A2,np.arange(n+1));i0=np.minimum(i.astype(int),len(B)-2);j0=np.minimum(j.astype(int),n-1);i,j=(i-i0)[...,None],(j-j0)[...,None]
        return (G_[i0,j0]*(1-j)+G_[i0,j0+1]*j)*(1-i)+(G_[i0+1,j0]*(1-j)+G_[i0+1,j0+1]*j)*i
    q=(np.arange(S)+.5)/S;K=np.clip(p.C/np.maximum(at(p.uv[:,0],p.uv[:,1]),.02),0,1);K[fr]=1;return at(*np.meshgrid(q,1-q)),K
def _skconv(P):
    """輸出前才把皮膚記號換成 'skin'；場景小人的皮膚是 'clay'，用膚色認。材質超過 5 種時其餘的 wax 也一起用 skin"""
    if not F2D['do']:return
    F2D['do']=False;ac=[rgb(shade(c,d)) for c in F2D['ac'] if c not in F2D['an'] for d in(0,-.02,-.03,-.035,-.05)]
    for p in P:
        if type(p.m) is _Sk or (p.m=='clay' and ac and len(p.C) and min(np.abs(p.C.mean(0)-c).max() for c in ac)<.012):p.m='skin'
    if len({p.m+(str(np.round(p.C.mean(0)*2)) if MATS[p.m][6]>.2 else '') for p in P if len(p.F)})>5 and any(p.m=='skin' for p in P):
        for p in P:
            if p.m=='wax':p.m='skin'
    elif any(p.m=='skin' for p in P): # 直接寫 'wax' 但就是膚色的零件（光頭、下巴、耳朵）
        q=[rgb(c) for c in F2D['sk']]
        for p in P:
            if p.m=='wax' and q and len(p.C) and 'head' in str(getattr(p,'bind','')) and min(np.abs(np.median(p.C,0)-c).max() for c in q)<.05:p.m='skin'
def _facetex(P):
    """輸出前：合成每張臉，一件有多張臉時拼成一張貼圖（1 張 512、2 張 1024×512、3～4 張 1024、5 張以上每格 256）"""
    L=[p for p in P if p.m=='skin' and getattr(p,'tex',None) is not None and len(p.F)];F2D['png']=None;F2D['w']=(.04,.04)
    if not L:return
    n=len(L);T=512 if n<=4 else 256;c=1 if n==1 else 2 if n<=4 else 4 if n<=16 else 8;R=-(-n//c);r2=1
    while r2<R:r2*=2
    W,H=c*T,r2*T;I=np.zeros((H,W,3))+255;g=0 if n==1 else 8
    for k,p in enumerate(L):
        b,p.fc_=_bake(p);a=p.tex.comp(b);S=len(a);m=T-2*g;x0,y0=k%c*T,k//c*T
        if m!=S: # 縮小：先放大取樣再平均
            q=(np.arange(m*4)+.5)/(m*4)*S-.5;i=np.clip(np.floor(q).astype(int),0,S-2);f=np.clip(q-i,0,1);a=a[i]*(1-f)[:,None,None]+a[i+1]*f[:,None,None];a=a[:,i]*(1-f)[None,:,None]+a[:,i+1]*f[None,:,None];a=a.reshape(m,4,m,4,3).mean((1,3))
        I[y0:y0+T,x0:x0+T]=np.pad(a,((g,g),(g,g),(0,0)),'edge');p.uv_=np.stack([(x0+g+p.uv[:,0]*m)/W,1-(y0+g+(1-p.uv[:,1])*m)/H],1)
        if k==0:F2D['w']=((x0+g+.04*m)/W,1-(y0+g+.96*m)/H)
    F2D['png']=_png(I)
# ---------- 把貼在臉上的薄零件（特殊嘴型、疤、油漬、臉譜線、眼袋）壓平畫進貼圖 ----------
def _aeinv(H,V):
    """頭部座標 → (az,el,離臉面多遠)"""
    k=id(H)
    if k not in _HB or _HB[k][0] is not H:
        a=np.arange(-108,109,4.);e=np.arange(-88,89,4.);Q=np.array([[H(x,y) for y in e] for x in a],float);_HB.clear();_HB[k]=(H,a,e,Q,Q/np.linalg.norm(Q,axis=2)[...,None])
    _,a,e,Q,D=_HB[k];l=np.linalg.norm(V,axis=1);d=V/np.maximum(l,1e-9)[:,None];q=(d@D.reshape(-1,3).T).argmax(1);i,j=np.clip(q//len(e),1,len(a)-2),np.clip(q%len(e),1,len(e)-2);U=(D[i+1,j]-D[i-1,j])/8;W=(D[i,j+1]-D[i,j-1])/8;r=d-D[i,j]
    uu,ww,uw=(U*U).sum(1),(W*W).sum(1),(U*W).sum(1);ru,rw=(r*U).sum(1),(r*W).sum(1);t=np.maximum(uu*ww-uw*uw,1e-14);x=np.clip((ru*ww-rw*uw)/t,-4,4);y=np.clip((rw*uu-ru*uw)/t,-4,4)
    R=np.linalg.norm(Q,axis=2);h=R[i,j]+(R[i+1,j]-R[i-1,j])/8*x+(R[i,j+1]-R[i,j-1])/8*y;return a[i]+x,e[j]+y,l-h
def flatten_(s,n,thick=.0165,H=None,L=None,hd=1):
    """s.hg.a[n:] 這些新零件：薄的畫進臉貼圖後移除；凸出較多的（鼓起的臉頰、牙齒外露的獠牙）留立體；幾乎貼平的（油漬、淡色塊）畫在五官底下"""
    cv=getattr(s,'cv',None);fp=getattr(s,'fp',None)
    if cv is None or getattr(fp,'tex',None) is not cv:return
    keep=[];S=cv.S
    for g in(s.hg.a[n:] if L is None else L):
        rest=[]
        for p in g.parts():
            if not len(p.F):continue
            a,e,h=_aeinv(H or s.H,p.V);h=h/hd
            if p.m=='glass' or h.max()>thick or np.abs(a).max()>86 or np.abs(e).max()>80:rest.append(p);continue
            ra=np.radians;x=S*(.5+.49*np.cos(ra(e))*np.sin(ra(a)));y=S*(.5-.49*np.sin(ra(e)));x0,y0=int(x.min())-2,int(y.min())-2;w,k=int(x.max())+3-x0,int(y.max())+3-y0
            M=np.zeros((k,w));K=np.zeros((k,w,3));Z=0
            for sg in(1,-1):
                for f in p.F:
                    f=list(f);X,Y=x[f],y[f];ar=(X*np.roll(Y,-1)-np.roll(X,-1)*Y).sum()*-.5*sg # 螢幕 y 朝下，朝外的面面積為正
                    if ar<=1e-6:continue
                    m,a0,b0=cv._poly(np.stack([X,Y],1));r=np.s_[b0-y0:b0-y0+m.shape[0],a0-x0:a0-x0+m.shape[1]];M[r]+=m;K[r]+=m[:,:,None]*p.C[f].mean(0);Z+=1
                if Z:break
            c=K/np.maximum(M,1e-6)[:,:,None];M=np.clip(M,0,1);X0,Y0=max(0,x0),max(0,y0);X1,Y1=min(S,x0+w),min(S,y0+k);r=np.s_[Y0-y0:Y1-y0,X0-x0:X1-x0];cv.un=h.max()<.0035;cv._put(M[r],X0,Y0,c[r],1);cv.un=False
        if len(rest)==len(g.parts()):keep.append(g)
        else:keep+=rest
    if L is not None:return keep
    s.hg.a[n:]=keep
FLAT_='mth bags brows fl fpt mole soot freck brow mouth ml mo lips'.split()
# ---------- 三種舊寫法 → 貼圖臉 ----------
def face2d(s,eye='dot',brow='#4a3428',mouth='smile',nose=1,blush=.5,wr=0,lash=False,lip=None,az=23,el=-7,es=1,bt=0,freckle=False,ear=True,iris='#3a2a22',ec=None,pup='round',tilt=0,bel=-23,baz=36,nc=None,mz2=None):
    """標準寫法 P.face()：五官畫在貼圖；鼻子、耳朵照老師用同膚色立體小球"""
    H,g,sk=s.H,s.hg,s.sk;HA_=getattr(H,'A',.192);m=SKIN_;mz=getattr(H,'mz',0)
    if es<.3:eye=None;es=1 # 眼睛另外做（閉眼、面具）
    x=headmesh(s,H,sk,facepaint(sk,eye,brow,mouth,nose,blush,wr,lash,lip,az,el,es,bt,freckle,ear,iris,ec,pup,tilt,bel,baz),40,27 if mz else 21,1.45 if mz else 1.15);g.add(x);s.fp=x;K=[]
    if mz>=.3:raise _Beast() # 龍、鯊魚、豬頭這類長嘴
    if ear:
        for sd in(1,-1):K+=[ball(1,sk,m,12).sc((.02,.034,.046)).rot(0,0,sd*-18).at(sd*(HA_+.012),.012,-.02),ball(1,shade(sk,-.08),m,8).sc((.012,.02,.028)).rot(0,0,sd*-18).at(sd*(HA_+.026),.002,-.02)]
    if nose:
        c=nc or shade(sk,-.02);K.append(ball(1,c,m,16).sc((.0205*nose,.02*nose,.0185*nose)).at(*H(0,-15,.007*nose)))
        if nose>=1.15:K+=[ball(1,c,m,16).sc((.0125*nose,.0085*nose,.026*nose)).at(*H(0,-8.5,-.001))]+[ball(1,shade(sk,-.03),m,12).sc((.0105*nose,.011*nose,.0095*nose)).at(*(np.array(H(0,-17,.004*nose))+np.array([sd*.0165*nose,.003,0]))) for sd in(1,-1)]
    for p in K:p.keep=1
    g.add(K);return s
def skinhead2d(s,blush=.6,ear=True,nose=1,nc=.2,bz=36):
    """skinhead()＋eye()/brow()/mouth() 分開呼叫的寫法"""
    H,sk=s.H,s.sk;az,el,es,ne,ns,me,ms,br=s.ap['fc'];cv=facepaint(sk,None,None,'none',0,blush*.85,bel=(el+me)/2-1,baz=bz);q=F2D['LN'] or(lambda n:n);x=headmesh(s,H,sk,cv,q(40),q(23)|1,1.12);s.kp(x);s.fp=x;s.ears=[]
    for sd in(1,-1):
        if ear:e=[ball(1,sk,s.skm,12).sc((.02,.036,.046)).rot(0,0,sd*-18).at(sd*(H.A+.01),.014,-.03),ball(1,mix(sk,'#c8604e',.35),s.skm,8).sc((.012,.021,.028)).rot(0,0,sd*-18).at(sd*(H.A+.025),.004,-.03)];s.kp(*e);s.ears+=e
    if nose:s.kp(ball(1,mix(sk,'#d8674f',nc),s.skm,12).sc((.0205*ns*nose,.0185*ns,.0165*ns)).at(*H(0,ne,.008*ns)))
    return s
def eye2d(f0):
    def eye(s,sd,kind='open',look=(0,0),iris='#4a3020',lid=0,lash=0,sz=1,ir=1,low=0):
        if not F2D['on'] or getattr(getattr(s,'fp',None),'tex',None) is None:return f0(s,sd,kind,look,iris,lid,lash,sz,ir,low)
        if kind in('open','bean'):
            az,el,es,*_=s.ap['fc'];facepaint(s.sk,'iris' if kind=='open' else 'dot',None,'none',0,0,az=az,el=el,es=es*sz*(.92 if kind=='open' else .95),iris=iris,lash=bool(lash),x=s.cv,look=look,ps=ir,lid=lid,low=low,sides=(sd,));return s
        n=len(s.hg.a);f0(s,sd,kind,look,iris,lid,lash,sz,ir,low);flatten_(s,n);return s
    return eye
def act2d(s,eye='open',mouth='smile',brow='flat',look=(0,0),bc='#3a2a26',blush=.5,nose=1,ec='#241c20',ez=1,ears=True,skin=None,freck=False,wr=False):
    """場景小人 Act.face()"""
    k=s.sk;F2D['ac'].append(k);cv=Cv(512,k);ey=eye if isinstance(eye,(tuple,list)) else (eye,eye);kw=dict(x=cv,el=3,az=23,mel=-28)
    facepaint(k,None,None,{'grin':'open','yell':'open'}.get(mouth,mouth) or 'none',0,blush,bel=-19,baz=40,ms=1.12 if mouth=='yell' else 1,wr=.62 if wr else 0,sides=(-1,1),**kw)
    U=lambda a,e:(256+250.9*cos(math.radians(e))*sin(math.radians(a)),256-250.9*sin(math.radians(e)));LN='#3a2018'
    for q,e in zip((-1,1),ey):
        z=ez*(1.12 if e=='wide' else .97);E_={'open':'dot','half':'dot','wide':'dot','dot':'dot','closed':'shut','happy':'happy'}.get(e)
        if E_:facepaint(k,E_,None,'none',0,0,es=z,ec=ec,look=look if any(look) else (0,0),ps=.62 if e=='wide' else 1,lid=.42 if e=='half' else 0,sides=(q,),**kw)
        elif e=='x':
            for L in(((-8,9),(8,-3)),((-8,-3),(8,9))):cv.line([U(q*23+a,b) for a,b in L],14*ez,LN)
        elif e=='squint':cv.line([U(q*(23-9),9),U(q*(23+7),3),U(q*(23-9),-3)][::1] if 0 else [U(q*23-q*9,9),U(q*23+q*7,3),U(q*23-q*9,-3)],14*ez,LN)
        if brow:
            bh=26+(3 if eye=='wide' else 0);d={'flat':(0,0),'angry':(-6,4),'sad':(5,-4),'up':(4,3),'one':((0,0),(8,5))[q>0]}.get(brow,(0,0));cv.line(_qd(U(q*11,bh-2+d[0]),U(q*22,bh+5+(d[0]+d[1])/2),U(q*35,bh-3+d[1])),[*np.linspace(19,15,14)],bc)
    if freck:
        for q in(-1,1):
            for i in range(3):cv.ell(*U(q*(29+i*7),-12-3*(i%2)),5,5,mix(k,'#a8542e',.6),.9)
    mi=getattr(s,'mini',0);x=headmesh(s,s.hp,k,cv,28 if mi else 34,15 if mi else 19);s.fp=x;g=G(x)
    if ears:g.add(*[ball(1,shade(k,-.02),SKIN_,8 if mi else 10).sc((.022,.034,.045)).at(*(s.hp(q*92,-6,.008)/s.hd)).sc(s.hd) for q in(-1,1)])
    if nose:g.add(ball(1,shade(k,-.02),SKIN_,8 if mi else 11).sc((.023*nose,.026*nose,.021*nose)).at(*(s.hp(0,-9,.008)/s.hd)).sc(s.hd))
    s._hpf=s.hp;s._mk=1;s.hh(g);s._mk=0;return s
def hh2d(f0):
    def hh(s,part,b='head'): # 貼在小人臉上的薄片：油漬、黑眼圈、淡色塊
        if F2D['on'] and b=='head' and not getattr(s,'_mk',1) and not getattr(s,'_an',0):
            L=flatten_(s,0,.0125,s._hpf,[p for p in part.parts()],s.hd)
            if L is not None:
                if not L:return part
                if len(L)<len(part.parts()):part=G(*L)
        return f0(s,part,b)
    return hh
def lids2d(f0):
    def lids(s,drop=.35,es=1,az=23,el=-7,rl=0,eye='white',c=None):
        cv=getattr(s,'cv',None)
        if not F2D['on'] or not getattr(cv,'ey',0):return f0(s,drop,es,az,el,rl,eye,c)
        for sd in(1,-1):cv.lid(sd,drop,0,c or shade(s.sk,-.045),rot=rl)
        return s
    return lids
def face2d_on(ns,skip='',skin='',only=None,lo=''):
    """放在分類檔最後（所有舊修正之後）：_FT26=face2d_on(globals())。
    skip：完全不改的件；skin：只把皮膚改平滑、臉維持立體的件（'*'＝整類）；only：只改這幾件；lo：總面數超過 25,000 的件，衣服道具多精簡約 900 面。id 用空白隔開，可省略分類名。
    獸臉（呼叫 muzzle()、頭換成毛皮）自動偵測，整件維持原樣"""
    import types,functools
    nm=ns['__name__'];S_=lambda x:set(x.split()) if isinstance(x,str) else set(x);sk_,so_,lo_,on_=S_(skip),S_(skin),S_(lo),S_(only) if only else None;hit=lambda q,X:q in X or q[len(nm)+1:] in X or '*' in X
    I=[q['id'] for q in ns['REG']];M=[k for X in(sk_,so_,lo_,on_ or()) for k in X if k!='*' and k not in I and nm+'_'+k not in I]
    if M:print('⚠face2d_on 找不到這些 id',M)
    for k in('SKN','SKNM'):
        if ns.get(k)=='wax':ns[k]=SKIN_
    CL=list({id(c):c for c in ns.values() if isinstance(c,type)}.values());bad=[]
    fn=[(c,k,f) for c in CL for k,f in list(c.__dict__.items()) if isinstance(f,types.FunctionType)]+[(None,k,f) for k,f in list(ns.items()) if isinstance(f,types.FunctionType) and f.__globals__ is ns]
    def raw(f): # 被 _keep() 之類包過的，找到裡面真正的函式
        while f.__closure__ and 'f0' in f.__code__.co_freevars:
            g=f.__closure__[f.__code__.co_freevars.index('f0')].cell_contents
            if not isinstance(g,types.FunctionType):break
            f=g
        return f
    for c,k,f in fn+[(c,k,raw(f)) for c,k,f in fn if raw(f) is not f]: # 預設參數裡的皮膚材質
        if f.__defaults__:
            a=f.__code__.co_varnames[:f.__code__.co_argcount][-len(f.__defaults__):];f.__defaults__=tuple(SKIN_ if type(v) is str and v=='wax' and n=='skm' else v for n,v in zip(a,f.__defaults__))
    def sw(new,old): # 開著才走新的
        @functools.wraps(old)
        def w(s,*a,**k):return (new if F2D['on'] and not getattr(s,'_an',0) else old)(s,*a,**k)
        return w
    def fl(old):
        @functools.wraps(old)
        def w(s,*a,**k):
            if not F2D['on'] or getattr(s,'cv',None) is None:return old(s,*a,**k)
            n=len(s.hg.a);R=old(s,*a,**k);flatten_(s,n);return R
        return w
    for c,k,f in fn:
        P=(lambda q:q.__code__.co_varnames[:q.__code__.co_argcount])(raw(f))
        if c is None:
            if k in('closed','lip') and P[:1]==('p',):ns[k]=fl(f)
            elif k=='bald' and P[:1]==('p',): # 光頭的青色髮根也算皮膚
                def bd(p,*a,_f=f,**q):
                    n=len(p.hg.a);R=_f(p,*a,**q)
                    if F2D['on']:
                        for g in p.hg.a[n:]:
                            for x in g.parts():x.m=SKIN_ if x.m=='wax' else x.m
                    return R
                ns[k]=bd
            continue
        if k=='face':
            if {'eye','brow','mouth','nose','blush','wr','iris'}<=set(P):c.face=sw(face2d,f)
            elif {'eye','mouth','look','ez','ears'}<=set(P):c.face=sw(act2d,f)
            elif 'shut' in f.__code__.co_consts:
                c.face=(lambda f,B:sw(lambda s,eye='dot',*a,**q:B.face(s,eye,*a,**q),f))(f,c.__mro__[1])
            elif any('face' in b.__dict__ for b in c.__mro__[1:]):pass # 只是包一層，會呼叫到底層
            else:bad.append(c.__name__)
        elif k=='skinhead':c.skinhead=sw(skinhead2d,f)
        elif k=='eye' and P[:3]==('s','sd','kind'):c.eye=eye2d(f)
        elif k=='lids' and 'drop' in P:c.lids=lids2d(f)
        elif k in FLAT_:setattr(c,k,fl(f))
        elif k=='muzzle' and 'nose' in P:
            def mzw(s,*a,_f=f,**q):
                if F2D['on']:raise _Beast()
                return _f(s,*a,**q)
            c.muzzle=mzw
        elif k=='anih':
            def an(s,*a,_f=f,**q):
                s._an=1;F2D['an'].append(s.sk);R=_f(s,*a,**q);return R
            c.anih=an
        elif k=='hh' and 'part' in P:c.hh=hh2d(f)
    if bad:print('⚠這些類別的 face() 寫法沒見過，沒有改',bad)
    if 'prune' in ns: # prune() 會刪掉被蓋住的面並重排頂點，貼圖座標要跟著帶
        f0=ns['prune']
        def prune(g):
            L=[(p,p.V,p.uv,p.src) for p in g.parts() if getattr(p,'tex',None) is not None];f0(g)
            for p,V,u,r in L:
                if len(p.V)!=len(V):i=[int(((V-v)**2).sum(1).argmin()) for v in p.V];p.uv=u[i].reshape(-1,2);p.src=r[i]
        ns['prune']=prune
    if 'slim' in ns and ns['slim'].__defaults__:
        f1=ns['slim']
        def slim(g,cap=f1.__defaults__[0],*a,**k):return f1(g,cap-900*bool(F2D['on'] and F2D['lo']),*a,**k)
        ns['slim']=slim
    def wrap(o,q,so,lo_):
        def run():
            import random
            st,s2=random.getstate(),np.random.get_state();F2D.update(on=not so,ac=[],an=[],sk=[],do=False,lo=lo_,LN=ns.get('LN') if callable(ns.get('LN')) else None)
            try:
                R=o();P=(R[0] if isinstance(R,tuple) else R).parts()
                if any(getattr(p,'tex',None) is not None and type(p.m) is not _Sk for p in P):raise _Beast()
            except _Beast:
                random.setstate(st);np.random.set_state(s2);F2D.update(on=False);print('獸臉，維持原樣',q);return o()
            finally:F2D['on']=False
            F2D['do']=True
            return R
        return run
    n=0
    for q in ns['REG']:
        if hit(q['id'],sk_) or (on_ is not None and not hit(q['id'],on_)):continue
        q['fn']=wrap(q['fn'],q['id'],hit(q['id'],so_),hit(q['id'],lo_));n+=1
    return n
