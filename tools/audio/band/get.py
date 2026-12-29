import re,os,subprocess,urllib.parse,concurrent.futures as cf,json
J=[]
def gh(repo,path,out): J.append((f'https://raw.githubusercontent.com/{repo}/'+('master' )+'/'+urllib.parse.quote(path),out))
V=[l.split('\t')[0] for l in open('my/VCSL.files',encoding='utf8')]; S=[l.split('\t')[0] for l in open('my/VSCO.files',encoding='utf8')]
b=os.path.basename
for p in V:
    if re.search(r'Dan Tranh/(Normal/.*_(f|mf)_|Tremolo/)',p) or re.search(r'Gong [12]/|Clash Cymbals|Finger Cymbals|Struck Idiophones/Woodblock/|Suspended Cymbal 1/susCymb1_(hit|cresc)|Bass Drum 1/bassdrum_hit|/Bass Drum 1/.*hit',p) and p.endswith(('.wav','.mp3')): gh('sgossner/VCSL',p,'smp/vcsl/'+b(p))
for p in S:
    if re.search(r'Cello Section/(susvib/.*_v1_1|pizzT/.*_v2)|Viola Section/(susvib/.*_v1_1|pizz/)|Violin Section/(susVib/.*_v1|Pizz/)|Solo Contrabass/Pizz/|Flute/(susvib|stac)/|Piccolo/',p) and p.endswith('.wav'): gh('sgossner/VSCO-2-CE',p,'smp/vsco/'+b(p))
def ls(r): return json.loads(subprocess.run(['gh','api',f'repos/{r}/git/trees/HEAD?recursive=1'],capture_output=True,text=True,encoding='utf8').stdout)['tree']
br={}
for r,rx,o in (('sfzinstruments/aliexpress-erhu',r'^(Programs/|LICENSE|Samples/(sus|stac)/)','smp/erhu/'),('sparklecatta-lang/XSXB-Band-Samples',r'^(guzheng\.sfz|LICENSE|samples/guzheng/)','smp/zheng/')):
    br[r]=subprocess.run(['gh','api','repos/'+r,'--jq','.default_branch'],capture_output=True,text=True).stdout.strip()
    for t in ls(r):
        if t['type']=='blob' and re.search(rx,t['path']): J.append((f"https://raw.githubusercontent.com/{r}/{br[r]}/"+urllib.parse.quote(t['path']),o+t['path']))
D={67:384940,68:384939,69:384938,70:384937,71:384944,72:384943,73:384942,74:384941,75:384946,76:384945,77:384956,78:384955,79:384954,80:384953,81:384960,82:384959,83:384958,84:384957,85:384962,86:384961,87:384950,88:384951,89:384948,90:384949,91:384952}
for m,i in D.items(): J.append((f'https://cdn.freesound.org/previews/{i//1000}/{i}_5093019-hq.ogg',f'smp/dizi/{m:03d}.ogg'))
for i,u in [(x,17110092) for x in (856549,856550,856551,856552,856557,856558,856559,856560,863783)]+[(x,17675683) for x in (833687,833688,833689,833690)]+[(406109,7919598)]: J.append((f'https://cdn.freesound.org/previews/{i//1000}/{i}_{u}-hq.ogg',f'smp/fs/{i}.ogg'))
def g(j):
    u,o=j; os.makedirs(os.path.dirname(o),exist_ok=True)
    if os.path.exists(o) and os.path.getsize(o)>500: return 0
    r=subprocess.run(['curl','-sfL','--retry','3','--max-time','240','-A','Mozilla/5.0','-o',o,u]).returncode
    if r: print('FAIL',r,u)
    return r
print(len(J),'files'); 
with cf.ThreadPoolExecutor(8) as e: print('failed',sum(1 for r in e.map(g,J) if r))
