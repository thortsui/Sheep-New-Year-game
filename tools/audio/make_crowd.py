"""人群聊天的循環聲和幾段笑聲：用 Freesound 上 CC0 的真實錄音疊出來（來源與授權見 assets/audio/來源.md）。
重做：python tools/audio/make_crowd.py <放原始錄音的資料夾，檔名是 Freesound 編號.mp3> <暫存資料夾>（要有 ffmpeg、numpy、scipy）"""
import os, subprocess, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, sosfiltfilt

SR, LOOP, FADE, PAD = 44100, 26.0, 2.5, .25
src, tmp = sys.argv[1], sys.argv[2]
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'audio')


def load(i, a, n, swap=False):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(n), '-i', os.path.join(src, f'{i}.mp3'), '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(b, 'f4').reshape(-1, 2).astype('f8')
    assert len(x) >= n * SR - 2000, f'{i} 不夠長'
    x = np.pad(x, ((0, max(0, int(n * SR) - len(x))), (0, 0)))[:int(n * SR)]
    x = sosfiltfilt(butter(2, [190, 7500], 'band', fs=SR, output='sos'), x, axis=0)
    return x[:, ::-1] if swap else x


def level(x, k=1.0):
    """慢慢把忽大忽小拉平（約 1.5 秒），單一個人的喊聲才不會突出來"""
    e = np.sqrt(sosfiltfilt(butter(1, .5, 'low', fs=SR, output='sos'), (x ** 2).mean(1)).clip(1e-9))
    return x * ((.1 / e) ** k)[:, None]


# 同一群人不同時間疊在一起，再加遠一點的另外兩群：聽得出是人在聊天，聽不清楚在講什麼
n = LOOP + FADE
mix = level(load(586146, 58, n)) + .8 * level(load(586146, 114, n, True)) + .5 * level(load(675146, 8, n)) + .45 * level(load(608996, 150, n, True))
mix = level(mix, .6)
f, N = int(FADE * SR), int(LOOP * SR)
w = np.sin(np.linspace(0, np.pi / 2, f))[:, None]
loop = mix[:N].copy()
loop[:f] = mix[:f] * w + mix[N:N + f] * w[::-1]     # 結尾淡進開頭，循環沒有接縫


def save(x, name, rate, br, ch):
    x = np.clip(x, -.97, .97)
    p = os.path.join(tmp, name + '.wav')
    wavfile.write(p, SR, (x * 32767).astype('i2'))
    o = os.path.join(dst, name + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', br, '-ar', str(rate), '-ac', str(ch), o], check=True)
    print(name, f'{len(x) / SR:.2f} 秒', os.path.getsize(o), '位元組', f'峰值 {abs(x).max():.2f}  RMS {20 * np.log10(np.sqrt((x ** 2).mean())):.1f} dB')


loop *= .1 / np.sqrt((loop ** 2).mean())
p = int(PAD * SR)
save(np.concatenate([loop[-p:], loop, loop[:p]]), 'crowd', 24000, '56k', 2)

# 笑聲：三段各 3 秒，前後淡入淡出，中間空 0.2 秒
out = []
for i, a in ((675146, 18.3), (486177, 8.2), (675146, 38.3)):
    x = load(i, a, 3)
    x *= .13 / np.sqrt((x ** 2).mean())
    t = np.arange(len(x)) / SR
    out += [x * (np.minimum(1, t / .35) * np.minimum(1, (3 - t) / .9))[:, None], np.zeros((int(.2 * SR), 2))]
save(np.concatenate(out)[:, :1], 'laugh', 24000, '40k', 1)
