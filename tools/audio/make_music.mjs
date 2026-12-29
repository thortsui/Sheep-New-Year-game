// 背景音樂〈恭喜恭喜〉（陳歌辛 1914～1961 曲）純音樂版：只取主旋律，和聲、伴奏、鑼鼓、音色都是這支程式自己寫、自己合成的，沒有用任何錄音。
// 重做：node tools/audio/make_music.mjs <暫存資料夾>（要有 ffmpeg），成品寫到 assets/audio/song.mp3
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath, pathToFileURL } from 'node:url';

export const SR = 44100, BEAT = .39, BAR = BEAT * 4, INTRO = 4, VERSE = 12, BARS = INTRO + VERSE * 2, LOOP = BARS * BAR, PAD = .25;
/** 主旋律：[簡譜音級, 拍數]，1＝G，負數＝低八度，0＝休止；每列一小節（4/4，四分音符一拍）。三份譜互相核對，見 assets/audio/來源.md */
export const MELODY = [
  [[-6, 1], [-7, 1], [1, 1], [2, 1]], [[4, 1], [3, 1], [3, 2]], [[3, 1], [6, 1], [6, 1], [3, 1]], [[3, 1], [2, 1], [2, 2]],
  [[2, 1], [4, 1], [3, 1], [2, 1]], [[2, 1], [1, 1], [1, 2]], [[1, 1], [-7, 1], [-6, 1], [-5, 1]], [[-6, 2], [-6, 2]],
  [[2, 1.5], [3, .5], [1, 1.5], [3, .5]], [[-7, 1.5], [3, .5], [-6, 1.5], [3, .5]], [[2, 1.5], [3, .5], [1, 1.5], [3, .5]], [[-7, 1], [3, 1], [-6, 1], [0, 1]],
];
const DEG = [0, 0, 2, 4, 5, 7, 9, 11];
/** 簡譜音級換 MIDI 音高：1＝G4（67），低音 6＝E4（64） */
export const midi = d => 67 + DEG[Math.abs(d)] - (d < 0 ? 12 : 0);
/** 每一段的音符：{t 秒, d 秒, m MIDI}，t 從循環開頭算 */
export const notes = v => { const o = []; let b = (INTRO + VERSE * v) * 4; for (const bar of MELODY) for (const [d, n] of bar) { if (d) o.push({ t: b * BEAT, d: n * BEAT, m: midi(d) }); b += n; } return o; };
export const hz = m => 440 * 2 ** ((m - 69) / 12);

function render() {
  const N = Math.round(LOOP * SR), bus = () => [new Float32Array(N), new Float32Array(N)], dry = bus(), wet = bus(); let seed = 7; const rnd = () => { seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) / 4294967296; };
  /** 把一段聲音寫進循環（超過結尾就繞回開頭，接縫才自然） */
  const put = (t, len, pan, send, f) => { const s = Math.round(t * SR), n = Math.round(len * SR), l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4); for (let i = 0; i < n; i++) { const v = f(i / SR, i), k = ((s + i) % N + N) % N; dry[0][k] += v * l; dry[1][k] += v * r; wet[0][k] += v * send * l; wet[1][k] += v * send * r; } };
  const TAU = Math.PI * 2, adsr = (t, d, a, r) => Math.min(1, t / a) * (t > d ? Math.max(0, 1 - (t - d) / r) : 1);
  // 嗩吶：諧音多、中高頻有共鳴峰，起音往上滑、後段加抖音
  const suona = (t, d, m, v, pan = -.12) => { const f0 = hz(m), H = []; for (let h = 1; h * f0 < 9000 && h < 22; h++) { const f = h * f0, g = (.35 + 1.1 * Math.exp(-(((f - 1250) / 520) ** 2)) + .8 * Math.exp(-(((f - 2900) / 700) ** 2))) / h ** .55 * Math.exp(-f / 5200); H.push(g); } const S = H.reduce((a, b) => a + b); let p = 0; const len = d * .93; put(t, len + .07, pan, .24, x => { const vib = x > .16 ? Math.sin(TAU * 5.6 * x) * .0065 * Math.min(1, (x - .16) / .2) : 0; p += f0 * (1 - .03 * Math.exp(-x / .018) + vib) / SR; let s = 0; const b = Math.min(1, x / .05); for (let h = 0; h < H.length; h++) s += H[h] * (h > 5 ? b : 1) * Math.sin(TAU * p * (h + 1)); return s / S * v * 1.9 * adsr(x, len, .012, .065); }); };
  // 笛子：基音為主、帶氣聲；長音前加上方裝飾音
  const dizi = (t, d, m, v, pan = .22) => { const f0 = hz(m); let p = 0, n1 = 0, n2 = 0; const len = d * .95, orn = d > .5; put(t, len + .08, pan, .34, x => { const up = orn && x > .02 && x < .075 ? 2 ** (2 / 12) : 1, vib = x > .2 ? Math.sin(TAU * 5.1 * x) * .005 * Math.min(1, (x - .2) / .25) : 0; p += f0 * up * (1 + vib) / SR; const w = rnd() * 2 - 1; n1 += (w - n1) * .35; n2 += (n1 - n2) * .06; const s = Math.sin(TAU * p) + .34 * Math.sin(TAU * 2 * p) + .2 * Math.sin(TAU * 3 * p) + .05 * Math.sin(TAU * 5 * p) + (n1 - n2) * (.22 + .8 * Math.exp(-x / .02)); return s * .6 * v * adsr(x, len, .022, .075); }); };
  // 揚琴：敲弦，高次諧音衰減快
  const yang = (t, m, v, pan = 0, dec = .55) => { const f0 = hz(m); put(t, dec * 2.6, pan, .3, x => { let s = 0; for (let h = 1; h < 8; h++) { const f = f0 * h * (1 + .0004 * h * h); if (f > 11000) break; s += Math.sin(TAU * f * x + h) / h ** 1.05 * Math.exp(-x * (1 + h * .6) / dec); } return s * v * .5 * Math.min(1, x / .0015) * Math.min(1, (dec * 2.6 - x) / .05); }); };
  // 大阮撥弦低音
  const bass = (t, m, d, v) => { const f0 = hz(m); put(t, d + .1, 0, .05, x => { let s = 0; for (let h = 1; h < 7; h++) s += Math.sin(TAU * f0 * h * x) / h ** .9 * Math.exp(-x * (1.6 + h * 1.5)); return s * v * .62 * Math.min(1, x / .004) * (x > d ? Math.max(0, 1 - (x - d) / .1) : 1); }); };
  // 大鼓、鼓邊、小鑼（音高往上彎）、鈸、大鑼
  const drum = (t, v, f = 78) => { let p = 0, n = 0; put(t, .5, -.05, .16, x => { p += f * (1 + 1.1 * Math.exp(-x / .025)) / SR; n += (rnd() * 2 - 1 - n) * .22; return (Math.sin(TAU * p) * Math.exp(-x / .15) + .25 * Math.sin(TAU * p * 1.59) * Math.exp(-x / .06) + n * .9 * Math.exp(-x / .012)) * v * Math.min(1, x / .001); }); };
  const rim = (t, v) => { let n = 0; put(t, .09, .3, .15, x => { const w = rnd() * 2 - 1, h = w - n; n += (w - n) * .3; return (h * .5 + Math.sin(TAU * 870 * x)) * Math.exp(-x / .014) * v; }); };
  const metal = (t, v, len, dec, base, R, bend, nz, pan, send) => { let n = 0; const P = R.map(() => 0), ph = R.map(() => rnd() * TAU); put(t, len, pan, send, x => { const b = 1 + bend * (1 - Math.exp(-x / .09)), w = rnd() * 2 - 1, h = w - n; n += (w - n) * .35; let s = 0; for (let i = 0; i < R.length; i++) { P[i] += base * R[i] * b / SR; s += Math.sin(TAU * P[i] + ph[i]) * Math.exp(-x / dec * (1 + i * .22)) / (1 + i * .25); } return (s / 2.6 + h * nz * Math.exp(-x / (dec * .55))) * v * Math.min(1, x / .0015) * Math.min(1, (len - x) / .04); }); };
  const gong = (t, v) => metal(t, v, .75, .24, 640, [1, 1.53, 2.12, 2.74, 3.61], .075, .12, .35, .25), cym = (t, v, d = .13) => metal(t, v, d * 4, d, 2230, [1, 1.34, 1.71, 2.17, 2.63, 3.07], 0, .85, -.35, .2), big = (t, v) => metal(t, v, 2.6, .85, 205, [1, 1.48, 2.03, 2.61, 3.4, 4.3, 5.2], -.04, .1, 0, .3);

  // 和聲（每半小節一個和弦，自己配的）：[低音, 揚琴分解和弦四個音]
  const C = { e: [40, [64, 67, 71, 67]], a: [45, [64, 69, 72, 69]], g: [43, [62, 67, 71, 67]], c: [48, [64, 67, 72, 67]], d: [38, [62, 66, 69, 66]], b: [47, [62, 66, 71, 66]], B: [47, [63, 66, 71, 66]] };
  const H = ['eg', 'ae', 'ec', 'aa', 'ad', 'gg', 'cd', 'ee', 'ag', 'be', 'ac', 'Be'], at = (bar, beat) => bar * BAR + beat * BEAT;
  // 前奏四小節：鑼鼓點開場，第三小節起揚琴往上跑
  big(at(0, 0), .3); [0, .5, 1, 2, 2.5, 3, 3.5].forEach((b, i) => { drum(at(0, b), i % 3 ? .5 : .85); drum(at(1, b), i % 3 ? .5 : .85); }); [0, 1, 2, 3].forEach(b => { cym(at(0, b), .19); cym(at(1, b), .19); gong(at(0, b + .5), .17); gong(at(1, b + .5), .17); });
  [[0, 'e'], [2, 'c'], [4, 'a'], [6, 'B']].forEach(([b, k]) => { const [r, ch] = C[k]; for (let i = 0; i < 4; i++) yang(at(2, b + i * .5), ch[i] + 12, .26, -.2); bass(at(2, b), r, BEAT * 1.8, .5); }); for (let i = 0; i < 4; i++) yang(at(3, 3 + i * .25), [71, 74, 76, 79][i], .24, -.1);
  [0, 1, 1.5, 2, 3, 4, 5, 5.5, 6, 6.5, 7, 7.25, 7.5, 7.75].forEach((b, i) => drum(at(2, b), i % 5 ? .42 : .8)); [1, 3, 5].forEach(b => gong(at(2, b), .15)); [2, 6].forEach(b => cym(at(2, b), .15));
  for (let v = 0; v < 2; v++) {
    const B0 = INTRO + VERSE * v, L = notes(v);
    for (const [i, n] of L.entries()) { const cho = n.t >= at(B0 + 8, 0) - .001; if (v || cho) suona(n.t, n.d, n.m, cho ? .3 : .27); if (!v || cho) dizi(n.t, n.d, n.m + 12, cho ? .13 : .22); if (!v) yang(n.t, n.m, .22, -.25, .4); else if (n.d > .5) for (let k = 0; k < Math.round(n.d / BEAT * 4); k++) yang(n.t + k * BEAT / 4, n.m + 12, .09 + .03 * (k % 2), -.25, .3); }
    for (let b = 0; b < VERSE; b++) {
      const bar = B0 + b, cho = b > 7, last = b === 11; for (let h = 0; h < 2; h++) { const [r, ch] = C[H[b][h]]; bass(at(bar, h * 2), r, BEAT * 1.1, .56); if (!last || !h) bass(at(bar, h * 2 + 1), r + (h ? 7 : 12) - (r > 45 ? 12 : 0), BEAT * .7, .34); for (let i = 0; i < 4; i++) yang(at(bar, h * 2 + i * .5), ch[i], i ? .075 : .1, .3, .3); }
      (b % 4 === 3 ? [0, 1, 2, 2.5, 3, 3.5] : cho ? [0, .5, 1.5, 2, 3] : [0, 1.5, 2]).forEach((k, i) => drum(at(bar, k), i ? .4 : .7)); [1, 3].forEach(k => rim(at(bar, k), .12)); if (b % 2) gong(at(bar, 3), .12); if (cho) { cym(at(bar, 1), .11, .08); cym(at(bar, 3), .11, .08); } if (b === 0 || b === 8) cym(at(bar, 0), .2, .3); if (last) { gong(at(bar, 2), .15); cym(at(bar, 2), .17, .2); }
    }
  }
  // 小院子的殘響：四個梳狀濾波加兩個全通；跑兩圈取第二圈，尾音才會接回開頭
  const out = bus(), LEN = [[1557, 1617, 1491, 1422], [1580, 1640, 1514, 1445]]; for (let c = 0; c < 2; c++) { const D = LEN[c].map(n => ({ b: new Float32Array(n), i: 0, z: 0 })), A = [225 + c * 23, 556 + c * 23].map(n => ({ b: new Float32Array(n), i: 0 })); for (let r = 0; r < 2; r++) for (let i = 0; i < N; i++) { const x = wet[c][i]; let y = 0; for (const d of D) { const o = d.b[d.i]; d.z = o * .72 + d.z * .28; d.b[d.i] = x + d.z * .74; d.i = (d.i + 1) % d.b.length; y += o; } y *= .25; for (const a of A) { const o = a.b[a.i], q = y + o * .5; a.b[a.i] = q; y = o - q * .5; a.i = (a.i + 1) % a.b.length; } if (r) out[c][i] = dry[c][i] + y; } }
  let rms = 0, peak = 0; for (const c of out) for (const x of c) rms += x * x; const g = .15 / Math.sqrt(rms / N / 2); for (const c of out) for (let i = 0; i < N; i++) { const x = c[i] * g, a = Math.abs(x); c[i] = Math.sign(x) * (a < .55 ? a : .55 + .35 * Math.tanh((a - .55) / .35)); peak = Math.max(peak, Math.abs(c[i])); } return { out, N, peak };
}
/** 檔案前後各多放 PAD 秒循環內容：不同瀏覽器解碼 MP3 時開頭會差幾十毫秒，有這段就不會有空隙 */
export function wav(ch, N, file) { const p = Math.round(PAD * SR), M = N + p * 2, b = Buffer.alloc(44 + M * ch.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + M * ch.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch.length, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * ch.length * 2, 28); b.writeUInt16LE(ch.length * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(M * ch.length * 2, 40); for (let i = 0; i < M; i++) for (let c = 0; c < ch.length; c++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(ch[c][(i - p + N) % N] * 32767))), 44 + (i * ch.length + c) * 2); fs.writeFileSync(file, b); }
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const tmp = process.argv[2]; if (!tmp) throw new Error('請給暫存資料夾'); const { out, N, peak } = render(), w = path.join(tmp, 'song.wav'), m = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../assets/audio/song.mp3');
  wav(out, N, w); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '64k', '-ar', '32000', '-joint_stereo', '1', m]); console.log('循環', LOOP.toFixed(2), '秒，峰值', peak.toFixed(2), '檔案', fs.statSync(m).size);
}
