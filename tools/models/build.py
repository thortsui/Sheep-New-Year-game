# -*- coding: utf-8 -*-
"""重建羊年遊戲的自製模型（年獸羊、羊毛團、羊毛噴飛）。
  python -X utf8 build.py <工作資料夾> [id …] [--pack] [--install]
    1. 把程式複製到工作資料夾，用「另外啟動的背景 Blender」建模，得到 _raw/sheep_year/*.glb（不會碰到開著的 Blender）
    2. --pack     送到 DGX 壓縮（Draco＋webp）並拍縮圖，得到 glb/、preview/
    3. --install  把 glb/ 的成品複製到遊戲的 assets/models/
Blender 位置可用環境變數 BLENDER 指定（測過 4.3.2）。"""
import sys,os,shutil,subprocess,json,glob
H=os.path.dirname(os.path.abspath(__file__));A=sys.argv[1:];W=os.path.abspath(A[0]);ids=[a for a in A[1:] if not a.startswith('--')];C='sheep_year'
BL=os.environ.get('BLENDER',os.path.expanduser('~/Blender/blender-4.3.2-windows-x64/blender.exe'))
DST=dict(nian_sheep='sheep',wool_ball='wool',fx_wool_burst_1='wool',fx_wool_burst_2='wool',fx_wool_burst_3='wool')
for d in('cats','tools','textures'):shutil.copytree(f'{H}/{d}',f'{W}/{d}',dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
for d in('lists','part'):os.makedirs(f'{W}/{d}',exist_ok=True)
r=subprocess.run([BL,'-b','-t','4','--factory-startup','--python-exit-code','1','--python',f'{W}/tools/job.py','--',C,'0','1','600',*ids],capture_output=True,text=True,encoding='utf8',errors='replace')
print('\n'.join(l for l in (r.stdout+r.stderr).split('\n') if l.strip() and not l.startswith(('Blender ','Read ')))[-3000:])
p=f'{W}/lists/{C}.json';L=json.load(open(p,encoding='utf8')) if os.path.exists(p) else {};L.update(json.load(open(f'{W}/part/{C}_0.json',encoding='utf8')));json.dump(L,open(p,'w',encoding='utf8'),ensure_ascii=False,indent=0)
if '--pack' in A:subprocess.run(['node',f'{W}/tools/pack.mjs',C,*(ids or DST)],check=True)
if '--install' in A:
    for i in ids or DST:
        d=os.path.join(H,'..','..','assets','models',DST[i]);os.makedirs(d,exist_ok=True);shutil.copyfile(f'{W}/glb/{C}/{i}.glb',f'{d}/{i}.glb');print('→',os.path.normpath(f'{d}/{i}.glb'),os.path.getsize(f'{d}/{i}.glb'))
