// 六個技能的使用音效、背景音樂、人聲、人群是 assets/audio 的音檔（來源與授權見 assets/audio/來源.md）；其他音效和遠處煙火用 WebAudio 當場合成。
// 接法：fx 遊戲音效 → out；amb 人群與煙火、mus 音樂 → duck（大聲音效時讓開）→ out → 壓縮 → 喇叭。靜音只關 out，切到背景整個暫停。
import { NIAN } from './config.js';
const KEY = 'sheepyear-mute', PAD = .25, SONG = 43.68, CROWD = 26, FAST = 1.2, LAUGH = [0, 3.2, 6.4], VOL = { fx: 1, amb: .3, mus: .42, sing: 1.1 };
let ac = null, out = null, fx = null, amb = null, mus = null, duck = null, bus = null, noiseBuf = null, muted = false; try { muted = localStorage.getItem(KEY) === '1'; } catch { }
// 自己的亂數：不動用 Math.random，測試固定種子時對局才不會被聲音影響
let seed = Date.now() | 0; const rnd = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, R = (a, b) => a + rnd() * (b - a);
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { } if (out) out.gain.setTargetAtTime(v ? 0 : .7, ac.currentTime, .02); if (ac && !v) load(); }
const vol = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
/** 要在使用者點擊後呼叫，手機才會出聲 */
export function unlock() {
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); const c = ac.createDynamicsCompressor(); c.connect(ac.destination); out = vol(muted ? 0 : .7, c); fx = bus = vol(VOL.fx, out); duck = vol(1, out); amb = vol(VOL.amb, duck); mus = vol(VOL.mus, duck);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    document.addEventListener('visibilitychange', awake); addEventListener('pagehide', () => ac.suspend().catch(() => { })); addEventListener('pageshow', awake); nextF = R(2, 5); nextL = R(10, 20); awake();
  }
  if (ac.state !== 'running' && !document.hidden) ac.resume().catch(() => { }); if (!muted) load();
}
/** 切到背景就整個暫停，回來從原處接著播；環境聲的時間照音訊時鐘算，暫停時不會走，所以不會一次補播一堆 */
let timer = null; function awake() { clearInterval(timer); timer = null; if (document.hidden) { ac.suspend().catch(() => { }); return; } ac.resume().catch(() => { }); timer = setInterval(around, 400); }
const env = (v, a, d, t) => { const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(bus); return g; };
function tone(f0, f1, dur, v, type = 'sine', at = 0) { const t = ac.currentTime + at, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); o.connect(env(v, .006, dur, t)); o.start(t); o.stop(t + dur + .05); }
function noise(dur, v, f0, f1, q = .8, type = 'lowpass', at = 0) { const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur); s.connect(f).connect(env(v, .004, dur, t)); s.start(t, rnd() * .8); s.stop(t + dur + .05); }
const drum = (v, f, at) => { tone(f, f * .45, .22, v, 'sine', at); noise(.05, v * .4, 900, 300, 1, 'lowpass', at); };
const FX = {
  click: v => tone(700, 980, .07, .18 * v, 'triangle'), tick: v => { drum(.5 * v, 190, 0); tone(880, 880, .1, .16 * v, 'triangle'); }, go: v => { drum(.8 * v, 150, 0); for (const f of [523, 659, 784]) tone(f, f, .5, .12 * v, 'triangle', .02); noise(.8, .12 * v, 6000, 2500, .5, 'highpass'); },
  boom: v => { noise(.55, .85 * v, 2600, 90); tone(150, 38, .4, .8 * v); for (let i = 0; i < 6; i++) noise(.03, .3 * v, 4200, 1800, 1, 'bandpass', .08 + rnd() * .4); }, hit: v => { tone(420, 210, .3, .3 * v, 'sawtooth'); tone(300, 480, .22, .22 * v, 'square', .08); }, knock: v => { drum(.8 * v, 230, 0); noise(.18, .35 * v, 1500, 300); tone(500, 1300, .35, .14 * v, 'sine', .04); }, reflect: v => { tone(300, 1200, .22, .35 * v, 'triangle'); tone(1500, 1500, .4, .14 * v, 'sine', .05); }, puff: v => { tone(120, 340, .3, .4 * v, 'triangle'); noise(.3, .15 * v, 400, 1600, 1, 'bandpass'); },
  stun: v => { const n = Math.max(2, Math.round(NIAN.stun.time / .17)); for (let i = 0; i < n; i++) { const f = 1250 - i * 90, w = NIAN.push.time + i * NIAN.stun.time / n; tone(f, f * 1.22, .1, .09 * v, 'sine', w); tone(f * 1.22, f * .95, .09, .07 * v, 'sine', w + .09); } },
  // 狂暴模式：大鑼加漸快的鼓；衝撞沒受傷：清脆的叮；變大的第一下：悶悶的一聲
  rage: v => { drum(.9 * v, 120, 0); noise(1.4, .22 * v, 2600, 500, .7, 'bandpass'); for (const f of [196, 247, 294, 392]) tone(f, f * 1.01, 1.2, .1 * v, 'sawtooth', .02); for (let i = 0, t = .35; i < 7; i++, t += .24 - i * .018) drum(.45 * v, 170 + i * 12, t); },
  guard: v => { tone(1760, 1740, .35, .2 * v, 'triangle'); tone(2640, 2600, .25, .1 * v, 'sine', .01); noise(.06, .2 * v, 5000, 3000, 1, 'highpass'); }, dent: v => { drum(.6 * v, 200, 0); tone(260, 340, .2, .22 * v, 'triangle', .03); },
  gift: v => [784, 988, 1175, 1568, 2093].forEach((f, i) => { tone(f, f, .32, .17 * v, 'triangle', i * .055); tone(f * 2, f * 2, .2, .05 * v, 'sine', i * .055); }), giftdrop: v => { tone(1900, 900, .9, .05 * v, 'sine'); drum(.35 * v, 170, 1.16); tone(1568, 1568, .3, .07 * v, 'triangle', 1.18); },
  charge: v => { noise(.45, .5 * v, 300, 1900, 1.2, 'bandpass'); tone(95, 160, .4, .4 * v, 'sawtooth'); }, dash: v => noise(.28, .3 * v, 700, 3000, 1.4, 'bandpass'), butt: v => { noise(.16, .4 * v, 500, 1600, 1, 'bandpass'); tone(160, 90, .15, .3 * v, 'square'); }, throw: v => { noise(.18, .2 * v, 900, 2400, 2, 'bandpass'); noise(.3, .07 * v, 5200, 6400, 3, 'bandpass', .05); }, rocket: v => { tone(500, 2300, .3, .18 * v, 'sawtooth'); noise(.35, .35 * v, 1200, 4200, 1.5, 'bandpass'); }, pickup: v => { tone(784, 784, .1, .16 * v, 'triangle'); tone(1175, 1175, .16, .16 * v, 'triangle', .08); }, dead: v => { tone(380, 70, .9, .4 * v, 'sawtooth'); drum(.9 * v, 110, .75); }, firework: v => { noise(.9, .4 * v, 1800, 120); for (let i = 0; i < 9; i++) noise(.025, .16 * v, 5000, 3000, 1, 'bandpass', .25 + rnd() * .8); }, no: v => tone(220, 180, .08, .12 * v, 'square'),
  win: v => [523, 587, 659, 784, 1047].forEach((f, i) => { tone(f, f, i > 3 ? .8 : .2, .2 * v, 'triangle', i * .13); drum(.4 * v, 160, i * .13); }), lose: v => [440, 392, 330, 262].forEach((f, i) => tone(f, f, .32, .17 * v, 'triangle', i * .2)),
}, last = {};
/** 使用技能的真實錄音（檔名 sk_技能）和音量；還沒載好或抓不到就用上面同名的合成音 */
const SHORT = { charge: .5, throw: .35, rocket: .5 };   // 錄音比動作長的，過這幾秒就很快淡出
const SKILL = { charge: 1.5, butt: 1.2, puff: 1, dash: .9, throw: .8, rocket: 1.3 };
/** 有錄音就播並回傳 true。每次音高略有不同，連續用才不會一模一樣；跳過 mp3 開頭的編碼空白，按下就有聲 */
function sample(n, v) { const b = SKILL[n] && buf['sk_' + n]; if (!b) return false; const s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = R(.95, 1.06); const g = vol(v * SKILL[n], fx); if (SHORT[n]) g.gain.setTargetAtTime(0, ac.currentTime + SHORT[n], .06); s.connect(g); s.start(0, b.lead); count.skill[n] = (count.skill[n] || 0) + 1; return true; }
const lead = b => { const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .01) i++; return i < d.length ? Math.max(0, i / b.sampleRate - .002) : 0; };
/** vol：0～1，依距離遞減；同一音效 45 毫秒內不重複，避免爆音 */
export function play(n, v = 1) { if (!ac || muted || ac.state !== 'running' || v < .02) return; const t = ac.currentTime; if (t - (last[n] || -1) < .045) return; last[n] = t; if (!sample(n, v)) FX[n]?.(v); const k = DUCK[n]; if (k) { const g = duck.gain, l = 1 - k[0] * Math.min(1, v); g.cancelScheduledValues(t); g.setTargetAtTime(l, t, .015); g.setTargetAtTime(1, t + k[1], .25); } }
/** 重要音效響的時候，音樂和環境聲先小聲：[降多少, 秒] */
const DUCK = { boom: [.5, .3], hit: [.6, .4], knock: [.5, .3], charge: [.35, .4], rocket: [.35, .4], dead: [.6, .9], win: [.75, 1.6], lose: [.75, 1.3], go: [.4, .6], tick: [.4, .2] };

/* 音檔：第一次點擊後才在背景下載，小的技能音效先一起抓，再依序抓大的；抓不到就安靜地略過，過一陣子再點擊會重試 */
const FILES = ['song', 'crowd', 'laugh', 'song_fast'], buf = {}; let busy = false, retry = 0;
const decode = b => new Promise((ok, no) => { const p = ac.decodeAudioData(b, ok, no); p?.catch?.(no); });
async function load() {
  if (busy || performance.now() < retry) return; busy = true;
  const get = async (n, then) => { if (!buf[n]) try { const r = await fetch(new URL(`../assets/audio/${n}.mp3`, import.meta.url)); if (!r.ok) throw 0; const b = await decode(await r.arrayBuffer()); then?.(b); buf[n] = b; return true; } catch { retry = performance.now() + 30000; } };
  await Promise.all(Object.keys(SKILL).map(n => get('sk_' + n, b => { b.lead = lead(b); })));
  for (const n of FILES) if (await get(n)) { if (n === 'crowd') crowd(); else if (n !== 'laugh') tune(); }
  busy = false;
}
/** 循環播放：檔案前後各多放 PAD 秒的循環內容，解碼時開頭差幾十毫秒也不會有空隙 */
function loop(b, len, to, at, from = 0) { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + len; s.connect(to); s.start(at, PAD + from); return s; }

/* 人群聊天、笑聲、遠處煙火 */
let people = null, nextF = 0, nextL = 0, skyAt = -9; const count = { firework: 0, laugh: 0, skill: {} };
function crowd() { if (people) return; const t = ac.currentTime, g = vol(0, amb); g.gain.setTargetAtTime(1, t, 1); people = loop(buf.crowd, CROWD, g, t, R(0, CROWD)); }
const side = (p, to) => { if (!ac.createStereoPanner) return to; const n = ac.createStereoPanner(); n.pan.value = Math.max(-1, Math.min(1, p)); n.connect(to); return n; };
/** 一發遠處煙火：升空咻聲、悶悶的爆開、劈啪餘音。at＝幾秒後升空，rise＝升空秒數，pan＝左右，far＝0 近～1 遠 */
function firework({ at = 0, rise = R(.7, 1.2), pan = R(-.9, .9), far = rnd() } = {}) {
  if (!ac || muted || ac.state !== 'running') return; count.firework++; const f = ac.createBiquadFilter(), v = 2.2 - far * 1.3, b = at + rise + .05 + far * .3, old = bus; f.type = 'lowpass'; f.frequency.value = 5200 - far * 3700; f.connect(side(pan, amb)); bus = f;
  try {
    if (rnd() < .8) { const t = ac.currentTime + at, o = ac.createOscillator(), w = ac.createOscillator(), k = ac.createGain(), e = ac.createGain(), p = R(.85, 1.2); o.frequency.setValueAtTime(620 * p, t); o.frequency.exponentialRampToValueAtTime(1900 * p, t + rise); w.frequency.value = R(13, 22); k.gain.value = 34; w.connect(k).connect(o.frequency); e.gain.setValueAtTime(.0001, t); e.gain.exponentialRampToValueAtTime(.11 * v, t + rise * .35); e.gain.exponentialRampToValueAtTime(.0001, t + rise); o.connect(e).connect(f); for (const x of [o, w]) { x.start(t); x.stop(t + rise + .02); } noise(rise, .06 * v, 900, 3000, 2, 'bandpass', at); }
    noise(1.1, .95 * v, 900, 70, .6, 'lowpass', b); tone(R(80, 105), 34, .6, .85 * v, 'sine', b); noise(.9, .22 * v, 420, 60, .5, 'lowpass', b + R(.28, .42));
    if (rnd() < .75) for (let i = 0, n = R(8, 18) | 0; i < n; i++) { const x = rnd(); noise(.022, .34 * v * (1 - x * .7), R(2600, 5200), 1900, 1.4, 'bandpass', b + .3 + x * 1.5); }
  } finally { bus = old; }
}
/** 天空畫面剛升空的煙火配上聲音（只讀 sky_fire.js 的時間和位置，讀不到就略過） */
const skyT = []; export function sky(view) { const u = view.fire?.u, t = u?.t?.value, at = u?.at?.value; if (!t || !at) return; const y = Math.atan2(view.look.x - view.camPos.x, view.look.z - view.camPos.z); for (let i = 0; i < t.length; i++) { if (t[i] < 0 && !(skyT[i] < 0) && ac) { const p = at[i], d = Math.hypot(p.x, p.z); skyAt = ac.currentTime; firework({ rise: -t[i], pan: Math.sin(y - Math.atan2(p.x, p.z)) * 1.3, far: Math.max(.35, Math.min(1, (d - 30) / 40)) }); } skyT[i] = t[i]; } }
function around() {
  if (ac.state !== 'running') return; const t = ac.currentTime;
  if (t >= nextF) { nextF = t + R(8, 18); if (t - skyAt < 3) nextF = t + R(3, 7); else if (rnd() < .25) { const p = R(-.8, .8), far = rnd(); for (let i = 0, n = R(2, 4.99) | 0, at = 0; i < n; i++, at += R(.25, .7)) firework({ at, pan: p + R(-.25, .25), far }); } else firework(); }
  if (t >= nextL) { nextL = t + R(13, 30); if (buf.laugh && !muted) { count.laugh++; const s = ac.createBufferSource(); s.buffer = buf.laugh; s.connect(vol(R(.5, 1), side(R(-.8, .8), amb))); s.start(t, LAUGH[rnd() * 3 | 0], 3.1); } }
}

/* 背景音樂〈恭喜恭喜〉：song 是純音樂，song_fast 是同一份譜用 1.2 倍速重新演奏（音不會變高，還沒載好就先用變速代替）；vocal 是同長度、對齊的人聲；沒有人聲檔時只播純音樂 */
let want = false, rate = 1, song = null, sing = null, voice = null, t0 = 0, p0 = 0; const where = t => (p0 + (t - t0) * rate) % SONG;
/** 從目前的樂句位置開始播；位置一律用原速的秒數算 */
function put(t, soft) { const f = rate !== 1 && buf.song_fast, g = vol(0, mus), s = loop(f || buf.song, f ? SONG / FAST : SONG, g, t, where(t) / (f ? FAST : 1)); g.gain.setTargetAtTime(1, t, soft); s.playbackRate.value = f ? 1 : rate; s.vol = g; return s; }
/** on＝要不要播；fast＝最後 10 秒加快（只播純音樂，人聲淡出才不會變尖） */
export function music(on, fast = false) { want = on; const r = fast ? FAST : 1; if (song && on && r !== rate) { const t = ac.currentTime + .03, old = song; p0 = where(t); t0 = t; rate = r; song = put(t, .015); old.vol.gain.setTargetAtTime(0, t, .015); old.stop(t + .12); sing?.playbackRate.setValueAtTime(r, t); voice?.gain.setTargetAtTime(fast ? 0 : 1, t, fast ? .06 : .5); } else if (!song) rate = r; if (ac && !!song !== on || on && song && buf.vocal && !sing) tune(); }
function tune() {
  if (!want) { if (song) { const t = ac.currentTime; for (const s of [song, sing]) s?.stop(t + .05); song = sing = voice = null; } return; }
  const t = ac.currentTime + .03; if (!song && buf.song) { t0 = t; p0 = 0; song = put(t, .08); }
  if (song && !sing && buf.vocal) { voice = vol(0, vol(VOL.sing, mus)); sing = loop(buf.vocal, SONG, voice, t, where(t)); sing.playbackRate.value = rate; if (rate === 1) voice.gain.setTargetAtTime(1, t, .4); }
}
/** 測試用 */
export const debug = () => ({ ac, out, fx, amb, mus, duck, buf, count, people, song, sing, voice, rate, want, timer, pos: song ? where(ac.currentTime) : null, firework });
