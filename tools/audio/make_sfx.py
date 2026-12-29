"""六個技能的使用音效：用 Freesound 上 CC0 的真實錄音剪接（來源與授權見 assets/audio/來源.md）。
重做：python tools/audio/make_sfx.py <放原始錄音的資料夾，檔名是 Freesound 編號.mp3> <暫存資料夾>（要有 ffmpeg、numpy、scipy）"""
import os, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

SR = 44100
src, tmp = sys.argv[1], sys.argv[2]
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'audio')


def loud(x, w=.1):
    """最大聲的 0.1 秒有多大聲"""
    n = int(w * SR)
    return np.sqrt(np.convolve(x ** 2, np.ones(n) / n).max())


def cut(i, a, n, fade, pitch=1.0, low=80, high=12000, attack=.004):
    """從第 a 秒取 n 秒（播出來的長度），音量拉到一樣；pitch 小於 1 會變低、變慢"""
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(src, f'{i}.mp3'), '-ac', '1', '-af', f'aresample=48000,asetrate={int(48000 * pitch)},aresample={SR}', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(b, 'f4').astype('f8')
    x = sosfilt(butter(2, [low, high], 'band', fs=SR, output='sos'), x)
    s = int(a / pitch * SR)
    x = x[s:s + int(n * SR)].copy()
    assert len(x) > n * SR * .95, f'{i} 不夠長'
    t = np.arange(len(x)) / SR
    x *= np.minimum(1, t / attack) * np.clip((len(x) / SR - t) / fade, 0, 1) ** 1.5
    return x / loud(x)


def mix(*parts):
    """每一份是（聲音, 音量, 晚幾秒）"""
    out = np.zeros(max(len(x) + int(d * SR) for x, _, d in parts))
    for x, v, d in parts:
        s = int(d * SR)
        out[s:s + len(x)] += x * v
    return out


def save(name, x):
    x = x / loud(x) * .2
    x = np.where(abs(x) > .6, np.sign(x) * (.6 + .3 * np.tanh((abs(x) - .6) / .3)), x)   # 尖峰壓圓，最大不超過 0.9
    p, o = os.path.join(tmp, name + '.wav'), os.path.join(dst, name + '.mp3')
    wavfile.write(p, SR, (x * 32767).astype('i2'))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '72k', '-ac', '1', o], check=True)
    on = np.argmax(abs(x) > .02) / SR
    print(f'{name}: {len(x) / SR:.2f} 秒，{os.path.getsize(o)} 位元組，{on * 1000:.0f} 毫秒開始有聲，峰值 {abs(x).max():.2f}，最大聲處 {20 * np.log10(loud(x)):.1f} dB')


save('sk_charge', mix((cut(677221, .06, 1.05, .35, .85), 1, 0), (cut(564628, 5.42, .85, .3, low=60), .8, 0)))      # 羊叫（調低）＋奔跑蹄聲
save('sk_butt', mix((cut(683259, .10, .56, .12), .8, 0), (cut(352719, .10, .22, .1, low=120), 1, 0)))             # 山羊短叫＋揮擊風聲
save('sk_puff', cut(574848, 2.29, .85, .2, .9))                                                                   # 吹氣球
save('sk_dash', mix((cut(719636, .045, .2, .1, .8, low=120), 1, 0), (cut(494567, 2.98, .42, .15), .6, 0)))         # 風聲＋跑步聲
save('sk_throw', mix((cut(719637, .035, .15, .08, low=150), 1, 0), (cut(372186, 1, 1.15, .7, attack=.05), .4, .02)))  # 揮手風聲＋引線燃燒
save('sk_rocket', mix((cut(675773, .005, 1.1, .6), 1, 0), (cut(840511, .12, 1.0, .5), .55, .02)))                  # 兩段煙火火箭升空
