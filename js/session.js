// 房間：開房、加入、選年獸、開始、斷線重連、房主離開後接續。畫面只透過這裡和遊戲溝通，介面見 docs/遊戲規格.md 第 7 節。
//
// 換房主的做法（細節在各函式）：
// - 每台裝置都有自己的位址（node.addr），名單裡大家都看得到，所以房主不見時可以直接互連，不必等房號釋放。
// - epoch 是「第幾任房主」。交棒就加一；兩個房主碰到時，epoch 大的留下（一樣大就看 id 小的），另一個變成一般玩家。
// - 快照就是完整狀態，每個人手上都有；人選照房主廣播的效能分數排，所以大家算出來一樣。
// - 房號只是別名，新房主在背景接手；權杖由房間密碼 sid 算出，同房的人才能接手。
import { VERSION, ARENA, GAME, HUMAN, NIAN, NET, BOT, AUTO, MATCH, suggestNian } from './config.js';
import { Sim, DT, pack, unpack, packInput, unpackInput, pose, advance, early, reach, aimed, launch, scaleOf, bigOf, warnsOf, seenBy, cdMax, speedOf, walk, isFree, rateOf, slide, rush, coast, wrap } from './sim.js';
import { botThink } from './bot.js';
import { NetError, WHY, natWhy, Bucket, Timeline, peerTransport, offlineTransport, wait, hex, newCode, okCode, okAddr, parse, b64, unb64, hash } from './net.js';
import { Matching, tidy } from './match.js';
export { WHY, okCode } from './net.js';

const mix = l => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; };
const noop = () => { }, clock = () => performance.now(), num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b, MODES = ['volunteer', 'random', 'manual'], PLAYING = ['countdown', 'play'], okSkin = v => Number.isInteger(v) && v >= 0 && v < GAME.skins.length;

/* ================= 名字與網址 ================= */
/** 整理名字：去掉控制字元、隱形字元、改變文字方向的字元，頭尾空白；1～8 個字。不合格回傳 null */
export function cleanName(v) {
  if (typeof v !== 'string' || v.length > 200) return null;
  const s = strip(v), l = [...s];
  return l.length >= 1 && l.length <= 8 ? s : null;
}
const strip = v => v.normalize('NFC').replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u3164\uffa0\u115f\u1160]/gu, '').replace(/\s+/g, ' ').replace(/\p{M}{3,}/gu, '').trim();
/** 名字欄等於沒填（空的，或只有空白和隱形字元）：由房主自動取名 */
export const blankName = v => typeof v !== 'string' || (v.length <= 200 && !strip(v));
const local = k => { try { return globalThis[k] || null; } catch { return null; } };
export const loadName = () => { try { return cleanName(local('localStorage').getItem('sheepName')) || ''; } catch { return ''; } };
/** 存自己取的名字；沒填就清掉以前存的，下次名字欄還是空白。自動取的名字不可以存進來 */
export const saveName = v => { const n = cleanName(v); try { if (n) local('localStorage').setItem('sheepName', n); else if (blankName(v)) local('localStorage').removeItem('sheepName'); } catch { } return n; };
/** 網址裡的房號（掃 QR Code 進來）；沒有就回傳 null */
export const codeFromUrl = (search = location.search) => { const c = new URLSearchParams(search).get('room'); return okCode(c) ? c : null; };
/** 這個分頁剛才是不是這間房的房主（自己按離開的不算） */
export const myRoom = code => { try { const v = JSON.parse(local('sessionStorage').getItem('sheepSeat')); return !!code && v?.code === code && typeof v.sid === 'string'; } catch { return false; } };
/** 上次選的造型；沒選過是 null */
export const loadSkin = () => { try { const v = local('localStorage').getItem('sheepSkin'), n = v === null ? null : +v; return okSkin(n) ? n : null; } catch { return null; } };
export const saveSkin = v => { try { okSkin(v) ? local('localStorage').setItem('sheepSkin', v) : local('localStorage').removeItem('sheepSkin'); } catch { } };
export const linkFor = code => (typeof location === 'undefined' ? '' : location.origin + location.pathname) + '?room=' + code;

/** o：{ name, transport?, bots?, store?, offline?, skin?, match? }。offline＝電腦模式：完全不連網，沒有房號和 QR Code，用 solo() 開始。
 *  skin＝選好的造型（0～3，null 是自動分配）。match＝自由配對：用 match() 開始，名字一律不送出去；secret 是這次開網頁的隨機碼，slotPrefix 給測試換槽位用 */
export const createSession = (o = {}) => new Session(o);

export class Session {
  constructor({ name, transport, bots = 0, store, version = VERSION, offline = false, skin = null, match = false, secret, slotPrefix } = {}) {
    Object.assign(this, { name: match ? null : cleanName(name), mt: !!match, skin: okSkin(skin) ? skin : null, secret: secret || hex(16), slotPrefix, skip: new Map(), since: 0, offline: !!offline, tr: offline ? offlineTransport() : transport || null, bots0: bots, store: store === undefined ? local('sessionStorage') : store, ver: String(version), ev: {}, asleep: false, perf: { ms: 16.7, n: 0 } });
    this.reset();
  }
  reset() { Object.assign(this, { st: 'idle', me: null, R: null, V: null, node: null, sid: null, epoch: 0, seats: new Map(), waiters: new Set(), fresh: 0, sim: null, prev: null, acc: 0, tl: new Timeline(), snap: null, evq: [], ended: new Map(), wire: null, heard: 0, hold: null, M: null, ui: null, alias: null, seq: 0, in: { mx: 0, mz: 0, yaw: 0 }, pred: null, fore: null, leapt: {}, mine: [], shove: null, shoveAt: undefined, hist: [], want: new Map(), mems: new Map(), last: Date.now(), t: {}, gen: (this.gen || 0) + 1, dirty: false, phase0: null, round0: 0, probes: [], goAt: 0, due: 0, tending: false, tendN: 0, deaf: false, far: null }); }

  /* ---------- 對外 ---------- */
  on(t, f) { (this.ev[t] ||= []).push(f); return this; }
  off(t, f) { this.ev[t] = (this.ev[t] || []).filter(g => g !== f); return this; }
  emit(t, ...a) { for (const f of this.ev[t] || []) try { f(...a); } catch (e) { console.error(e); } }
  get isHost() { return this.st === 'host'; }
  get code() { return this.R && !this.offline && !this.mt ? this.R.code : null; }
  /** 給 QR Code 和複製連結用的網址。openExternalBrowser＝在 LINE 裡點開時改用手機的瀏覽器（LINE 官方參數），其他地方沒有作用 */
  get link() { return this.R && !this.offline && !this.mt ? linkFor(this.R.code) + '&openExternalBrowser=1' : null; }
  get room() { return this.V; }
  get paused() { return !!this.ui; }
  fail(code) { this.emit('error', { code, msg: WHY[code] || code }); return false; }

  async host() {
    this.begin(); const gen = this.gen;
    try {
      const node = await this.openNode(gen); this.sid = hex(8); let code;
      for (let i = 0; ; i++) { code = newCode(); try { this.alias = await node.claim(NET.prefix + code, this.aliasToken(), () => this.canClaim()); break; } catch (e) { if (e.code !== 'taken' || i > 5) throw e; } }
      if (gen !== this.gen) { node.close(); throw new NetError('left'); }
      this.token = hex(16); this.me = 1; this.epoch = 1;
      this.R = this.newRoom(code);
      this.st = 'host'; this.t.led = Date.now(); this.t.alias = this.t.led + 8000; /* 朋友通常在頭幾分鐘進來，房號那條連線無聲斷掉要早點發現 */ this.saveSeat(); this.go(); if (this.bots0) this.addBots(this.bots0); this.sync(); return code;
    } catch (e) { this.abort(gen); throw e; }
  }
  newRoom(code, more = {}) { const p = this.player(1, this.name, hash(this.token), this.node.addr); this.wear(p, this.skin); return { rev: 0, sid: this.sid, code, epoch: 1, phase: 'lobby', hostId: 1, players: [p], pick: { mode: 'volunteer', ids: [], count: 1, auto: true }, last: [], round: 0, nextId: 2, gone: [], ban: [], result: null, ...more }; }
  /** 加入。找不到、沒回應會自動再試並發 trying 事件；wait 是最久試多久（用連結進來的人房號不會打錯，等久一點）。自己開的房間如果已經沒人了，就用原房號重新開好 */
  async join(code, { patient = false } = {}) {
    if (!okCode(code)) throw new NetError('code'); this.begin(); const gen = this.gen, old = this.readSeat(); this.token = old && old.code === code && /^[0-9a-f]{32}$/.test(old.token) ? old.token : hex(16);
    let t0 = Date.now(), seen = t0; const awake = setInterval(() => { const t = Date.now(), d = t - seen; seen = t; if (d > 4000 && gen === this.gen) { t0 += d; this.node?.wake(); } }, 500);   // 切去別的 App 時整頁會停住：那段時間不算，回來先重接媒合服務
    try {
      await this.openNode(gen); t0 = Date.now(); let addr = NET.prefix + code, refs = 0, none = 0, nat = 0, mute = 0, r; const own = this.token === old?.token && /^[0-9a-f]{16}$/.test(old?.sid) ? old.sid : null;
      for (; ;) {   // 換房主途中、房主切去別的 App 時會暫時連不上，所以多試幾次
        r = await this.attempt(addr, Math.min(nat ? NET.dialMore : NET.dial, Math.max(1000, NET.tryLong - (Date.now() - t0))), {}); if (gen !== this.gen) throw new NetError('left'); if (r.k === 'ok') { this.go(); return code; }
        if (r.k === 'no' && r.why !== 'nobody') throw new NetError(WHY[r.why] ? r.why : 'unreachable'); if (r.k === 'ref' && r.host && refs++ < 3) { addr = r.host; continue; }
        if (r.code !== 'unreachable' || r.k !== 'fail') mute = 0; else if (++mute % 2 === 0) this.node.wake();   // 連續沒有任何消息，也可能是我自己的媒合連線斷了卻沒通知：重接再撥
        if (r.code === 'nobody' || r.k === 'no') { none++; nat = 0; } else { none = 0; nat = r.code === 'nat' ? nat + 1 : 0; } addr = NET.prefix + code;
        if (own && none && r.code === 'nobody') return await this.reopen(code, own, gen);
        const left = (none && !patient ? NET.try : NET.tryLong) - (Date.now() - t0), why = nat ? 'nat' : none ? 'nobody' : r.code === 'signal' ? 'signal' : 'unreachable';   // 連不通要連續兩次才算；不管怎麼交替，總共最久 1 分鐘；原因用最近一次的
        if (left <= 1500 || nat > 1) throw new NetError(why === 'nat' ? natWhy(r) : why, null, { diag: r.diag }); this.emit('trying', { why, left }); await wait(1300); if (gen !== this.gen) throw new NetError('left');
      }
    } catch (e) { this.abort(gen); throw e; } finally { clearInterval(awake); }
  }
  /** 房主重新整理，或分頁被手機收掉又回來：房裡沒別人，原房號就沒人接。用同一個房間密碼重新登記，傳出去的連結才不會失效。萬一其實有人接手了，會照一般規則讓給任期較新的房主 */
  async reopen(code, sid, gen) {
    this.sid = sid; const a = await this.node.claim(NET.prefix + code, this.aliasToken(), () => this.canClaim()).catch(e => { throw e.code === 'taken' ? new NetError('nobody') : e; }); if (gen !== this.gen) { a.close(); throw new NetError('left'); }
    this.alias = a; this.me = 1; this.epoch = 1; this.R = this.newRoom(code); this.st = 'host'; this.t.led = Date.now(); this.t.alias = Date.now() + 5000; this.saveSeat(); this.go(); this.sync(); return code;
  }
  /** 自己離開。房主離開時會先通知大家，由剩下的人接續 */
  leave() {
    if (this.st === 'idle') return;
    if (this.st === 'host') { this.saveSeat({ code: this.R.code, token: this.token }); for (const s of this.seats.values()) this.put(s.link, { k: 'bye', why: 'left' }); } else this.put(this.wire, { k: 'bye' });
    this.finish('left');
  }

  setVolunteer(v) { v = !!v; if (this.isHost) { const p = this.p(this.me); p.volunteer = v; this.sync(); } else this.put(this.wire, { k: 'vol', v }); }
  /** 選造型：0～3，null＝自動分配。開始後鎖定，要回等待室才能改；選擇會跟著人走（換房主、斷線回來、再玩一局） */
  setSkin(v) { if (!okSkin(v)) v = null; if (this.R && this.R.phase !== 'lobby') return false; this.skin = v; if (this.isHost) { this.wear(this.p(this.me), v); this.sync(); } else if (this.st === 'guest') this.put(this.wire, { k: 'skin', v }); return true; }
  wear(p, v) { p.own = okSkin(v); if (p.own) p.skin = v; }
  setPick({ mode, ids, count } = {}) {
    if (!this.isHost || this.mt) return this.fail('host'); const k = this.R.pick;
    if (MODES.includes(mode)) k.mode = mode;
    if (Array.isArray(ids)) k.ids = [...new Set(ids)].filter(i => this.p(i)).slice(0, GAME.maxNian);
    if (count === null) k.auto = true; else if (Number.isInteger(count)) { k.auto = false; k.count = Math.max(1, Math.min(GAME.maxNian, count)); }
    this.sync(); return true;
  }
  /** 電腦模式：開離線房、加 NPC、選好年獸就開始。role：'nian' 我當年獸、'human' 我當一般人、'random' 隨機；count 是年獸數量，null＝自動 */
  async solo({ role = 'random', bots = BOT.solo, count = null } = {}) {
    if (!this.offline) throw new Error('solo() 只能用在 offline 的房間'); await this.host(); this.setBots(Math.max(1, bots)); const R = this.R, npc = mix(R.players.filter(p => p.bot).map(p => p.id)); this.setPick({ mode: 'random', count });
    if (role !== 'random') this.setPick({ mode: 'manual', ids: (role === 'nian' ? [this.me, ...npc] : npc).slice(0, Math.min(R.pick.count, R.players.length - 1)) }); return this.start();
  }
  /** 房主開始；人選不夠會發 error 並回傳 false */
  start() { if (!this.isHost || this.mt) return this.fail('host'); if (this.R.phase !== 'lobby' || this.hold) return false; return this.begin_(false); }
  /** 結算後：房主按下立刻開始；其他人是「準備好」，再按一次取消 */
  restart() {
    if (!this.R || this.R.phase !== 'result') return false;
    const p = this.p(this.me); if (this.isHost && this.mt) { p.ready = !p.ready; this.sync(); return true; }
    if (this.isHost) return !this.hold && this.begin_(true);
    this.put(this.wire, { k: 'ready', v: !(p && p.ready) }); return true;
  }
  toLobby() { if (!this.isHost || this.mt) return this.fail('host'); const R = this.R; if (R.phase === 'lobby') return true; R.phase = 'lobby'; R.result = null; this.sim = null; this.trim(); for (const p of R.players) { p.ready = false; p.role = 'human'; } this.plain(); this.sync(); return true; }
  kick(id) { if (!this.isHost) return this.fail('host'); const p = this.p(id); if (!p || id === this.me) return false; const s = this.seats.get(id); if (s) { this.put(s.link, { k: 'bye', why: 'kicked' }); this.shut(s); } if (p.h) { this.R.ban.push(p.h); if (this.R.ban.length > 20) this.R.ban.shift(); } this.drop(id, false); return true; }
  /** NPC 玩家：只有房主能加減，總人數含 NPC 最多 GAME.maxPlayers。進行中加的先旁觀 */
  addBots(n = 1) { if (!this.isHost || this.mt) return this.fail('host'); while (n-- > 0 && this.R.players.length < GAME.maxPlayers) { const p = this.player(this.newId(), null, '', '', true); if (this.R.phase !== 'lobby') p.role = 'spectator'; this.R.players.push(p); } this.sync(); return true; }
  removeBots() { return this.setBots(0); }
  /** 把 NPC 調整成 n 個（超過上限就到上限為止） */
  setBots(n) { if (!this.isHost) return this.fail('host'); if (!Number.isInteger(n) || n < 0) return false; let c = this.R.players.filter(p => p.bot).length; if (n > c) return this.addBots(n - c); while (c-- > n) this.drop(this.spare().id, false); return true; }

  input({ mx = 0, mz = 0, yaw = 0 } = {}) { if (![mx, mz, yaw].every(Number.isFinite)) return; const l = Math.hypot(mx, mz), k = l > 1 ? 1 / l : 1; this.in = { mx: mx * k, mz: mz * k, yaw: wrap(yaw) }; }
  skill(i, yaw, to = null) { const y = Number.isFinite(yaw) ? wrap(yaw) : this.in.yaw; // yaw 可省略；拖曳瞄準時傳入瞄準的方向。to＝{x,z} 是鞭炮的落點，不給就丟向年獸
    if (to && !okSpot(to.x, to.z)) return false;
    if (!(i === 0 || i === 1 || i === 2) || !this.R || this.R.phase !== 'play' || this.ui) return false;
    if (this.isHost) return this.press(this.me, i, y, to); if (this.st !== 'guest') return false; this.leap(i, y, to); this.put(this.wire, slim({ k: 's', i, y, ...(to ? { x: to.x, z: to.z } : {}) })); return true;
  }
  reportPerf({ frameMs } = {}) { if (num(frameMs, .5, 5000)) { this.perf.ms += (frameMs - this.perf.ms) * (this.perf.n++ < 5 ? .5 : .08); } }
  /** 效能分數：每秒幀數為主，核心數和記憶體為輔；頁面在背景就是 0 */
  score() { if (this.hidden) return 0; if (this.fixedScore != null) return this.fixedScore; const n = typeof navigator === 'undefined' ? {} : navigator; return Math.round(Math.min(120, 1000 / this.perf.ms) + Math.min(8, n.hardwareConcurrency || 4) + Math.min(8, n.deviceMemory || 4)); }

  /* ---------- 生命週期 ---------- */
  begin() { if (this.st !== 'idle') throw new NetError('busy'); this.reset(); this.st = 'joining'; }
  async openNode(gen) { const node = await (this.tr || peerTransport()).open(); if (gen !== this.gen) { node.close(); throw new NetError('left'); } this.node = node; node.onlink = l => this.meet(l); return node; }
  abort(gen) { if (gen !== this.gen) return; const n = this.node; clearInterval(this.timer); this.unwatch && this.unwatch(); this.reset(); n && n.close(); }
  go() { this.last = Date.now(); clearInterval(this.timer); this.timer = setInterval(() => this.run(), 16); this.watch(); }
  finish(why) { const n = this.node, a = this.alias; if (this.M) this.M.done = true; clearInterval(this.timer); this.unwatch && this.unwatch(); if (why === 'kicked' && !this.mt) this.saveSeat(null); const ui = this.ui; this.reset(); setTimeout(() => { a && a.close(); n && n.close(); }, 350); if (ui && why !== 'left') this.emit('migrate', { state: 'failed', left: 0, newHostId: null, why }); this.emit('end', { why, msg: WHY[why] || why }); }
  /** sid 只有房主才記，重新載入後能把自己的房間開回來 */
  saveSeat(v = { code: this.R && this.R.code, token: this.token, sid: this.st === 'host' ? this.sid : undefined }) { if (this.offline || this.mt) return; try { v ? this.store.setItem('sheepSeat', JSON.stringify(v)) : this.store.removeItem('sheepSeat'); } catch { } }
  readSeat() { try { return JSON.parse(this.store.getItem('sheepSeat')); } catch { return null; } }
  aliasToken() { return hash(this.sid + ':alias'); }
  /** 別名斷線後能不能自動登記回去：睡著過的房主不行，可能已經有新房主 */
  canClaim() { return this.st === 'host' && Date.now() - this.last < NET.quiet && !this.asleep; }

  /** 頁面切到背景、關掉、回來 */
  watch() {
    this.unwatch && this.unwatch(); if (typeof document === 'undefined') return;
    const net = () => { this.t.alias = 0; this.node?.wake(); }, vis = () => document.hidden ? this.hide() : this.show(), bye = () => this.pagehide(), back = () => { if (!document.hidden) this.show(); };
    document.addEventListener('visibilitychange', vis); addEventListener('pagehide', bye); addEventListener('pageshow', back); addEventListener('online', net); /* 換網路：舊的媒合連線多半已經斷了，但沒有通知 */ this.unwatch = () => { document.removeEventListener('visibilitychange', vis); removeEventListener('pagehide', bye); removeEventListener('pageshow', back); removeEventListener('online', net); this.unwatch = null; };
    this.hidden = document.hidden;
  }
  hide() { this.hidden = true; this.in.mx = this.in.mz = 0; if (this.st === 'guest') this.put(this.wire, { k: 'perf', v: 0 }); const g = this.gen; clearTimeout(this.hideT); this.hideT = setTimeout(() => { if (g === this.gen && this.hidden && this.st === 'host' && this.mates().length) this.stepDown(null, 'hidden'); }, NET.hidden); }
  show() { this.hidden = false; clearTimeout(this.hideT); this.t.perf = this.t.tend = 0; this.run(); }
  pagehide() { if (this.st === 'host') { if (this.mates().length) this.stepDown(null, 'left'); else if (this.alias) { if (this.mt) this.unlist(); else { this.alias.close(); this.alias = null; } this.t.alias = this.t.tend = 0; /* 沒有真的關掉、之後又恢復時，才會重新登記 */ } } else if (this.st === 'guest') this.put(this.wire, { k: 'away' }); }

  /** 主迴圈（每 16 毫秒；frame() 也會呼叫） */
  run() {
    if (this.asleep || this.st === 'idle' || this.st === 'joining') return; const t = Date.now(), gap = t - this.last; this.last = t; if (gap > 2000) this.woke(gap); if (this.st === 'idle') return;
    if (this.st === 'host') this.pump(gap); else if (this.st === 'guest') this.pushInput(t);
    if (t - (this.t.beat || 0) >= NET.tick) { this.t.beat = t; this.beat(t); }
  }
  /** 計時器停了一陣子（鎖屏、切走）。房主停太久就不能再當房主；訪客先聽聽看房主還在不在 */
  woke(gap) {
    const t = Date.now(), n = this.node; if (this.st === 'host' && this.alias?.online && !this.mates().length) n.self(this.aliasId(), 1500).then(v => { if (v !== 'me' && this.node === n) n.wake(); }); else n.wake();   // 還在等人的房主先確認媒合還通不通：通的話不斷開重接，朋友正在撥的那一次才不會白費
    if (this.st === 'host') { if (gap > NET.quiet - 200 && this.mates().length) return this.stepDown(null, 'hidden'); for (const s of this.seats.values()) s.heard = t; if (this.hold) this.hold.until += gap; }
    else if (this.st === 'guest') this.heard = Math.max(this.heard, t - NET.quiet + 1500);
    if (this.ui) { this.ui.t0 += gap; this.ui.until += gap; } if (this.M) this.M.t0 += gap;
  }
  beat(t) {
    if (this.ui) this.tickUi(t); const ping = t - (this.t.ping || 0) >= NET.ping; if (ping) this.t.ping = t;
    if (t - (this.t.perf || 0) > 3000) { this.t.perf = t; const v = this.score(); if (this.st === 'host') { const p = this.p(this.me); if (Math.abs(p.score - v) >= 3) { p.score = v; this.sync(); } } else if (this.st === 'guest') this.put(this.wire, { k: 'perf', v }); }
    if (this.evq.length && this.st !== 'host') this.flushEvents();
    if (this.st === 'host') {
      for (const s of [...this.seats.values()]) if (t - s.heard > NET.quiet) this.lose(s, true); else if (ping) this.put(s.link, { k: 'p', t });
      if (this.hold) { if (t >= this.hold.until) this.resume(); } else for (const p of [...this.R.players]) if (!p.on && !p.bot && t - p.lostAt > (this.idle_() ? MATCH.lost : NET.grace)) this.drop(p.id, true);
      if (this.mt) { this.tickMatch(t); if (this.st !== 'host') return; }
      else if (this.R.phase === 'result' && !this.hold) { const l = this.R.players.filter(p => p.on && !p.bot && p.id !== this.me); if (l.length && l.every(p => p.ready)) { for (const p of l) p.ready = false; if (!this.begin_(true)) this.sync(); } }
      while (this.probes.length && this.probes[0].at <= t) { const q = this.probes.shift(); this.suspect(q.addr); }
      if (!this.offline && !this.mt && !this.aliasBusy && t >= (this.t.alias || 0)) this.keepAlias();
    } else if (this.st === 'guest') {
      if (ping) this.put(this.wire, { k: 'p', t }); if (t - this.heard < 1000) this.answer();
      if (t - this.heard > NET.quiet) this.migrate({ why: 'lost' });
    } else if (this.st === 'migrate' && this.idle_() && t - this.M.t0 > 12000 && !this.hidden) this.rematch();   // 還在等人而已，接不上就重新找
    else if (this.st === 'migrate' && t - this.M.t0 > NET.giveUp && !this.hidden) this.finish('timeout');
  }

  /* ---------- 房間資料 ---------- */
  p(id) { return this.R && this.R.players.find(p => p.id === id); }
  /** name 是畫面上的名字；base 是固定的名字（開局時年獸可能暫時改叫羊獸）；auto＝沒填名字的真人 */
  player(id, name, h, a, bot = false) { const base = name || this.number(bot ? AUTO.npc : AUTO.human); return { id, name: base, base, auto: !name && !bot, on: true, volunteer: false, ready: false, skin: this.freeSkin(), own: false, role: 'human', score: 60, h, a, bot, wait: false, lostAt: 0 }; }
  /** 其他真人（不含電腦） */
  mates() { return this.R ? this.R.players.filter(p => p.id !== this.me && !p.bot && (p.on || p.wait)) : []; }
  newId() { const R = this.R; for (; ;) { const i = R.nextId; R.nextId = i % 250 + 1; if (!this.p(i) && !R.gone.some(g => g.id === i)) return i; } }
  taken(v) { return !!this.R && this.R.players.some(p => p.name === v || p.base === v); }
  unique(n) { if (!this.taken(n)) return n; let i = 2; while (this.taken(n + i)) i++; return n + i; }
  /** 沒人用的最小號碼：玩家1、電腦1… */
  number(k) { let i = 1; while (this.taken(k + i)) i++; return k + i; }
  /** 開局時定好這一局的名字，局中不再變：沒填名字的真人當年獸叫羊獸，兩個以上就加號碼；其他人用固定的名字 */
  rename() { this.plain(); const l = this.R.players.filter(p => p.auto && p.role === 'nian'); for (const p of l) p.name = l.length > 1 ? this.number(AUTO.nian) : this.unique(AUTO.nian); }
  plain() { for (const p of this.R.players) p.name = p.base; }
  /** 要讓位時請哪個 NPC 走：先挑旁觀的，再挑沒被指定當年獸的，最後加入的先走 */
  spare() { const k = this.R.pick, v = p => (p.role === 'spectator' ? 0 : 2) + (k.mode === 'manual' && k.ids.includes(p.id) ? 1 : 0); return this.R.players.filter(p => p.bot).reverse().sort((a, b) => v(a) - v(b))[0]; }
  /** 總人數超過上限就請 NPC 讓位。進行中真人可以先超額進來旁觀，換局時才整理 */
  trim(max = GAME.maxPlayers) { let b; while (this.R.players.length > max && (b = this.spare())) this.drop(b.id, false); }
  freeSkin() { const c = GAME.skins.map((_, i) => (this.R ? this.R.players : []).filter(p => p.skin === i).length), m = Math.min(...c), l = c.map((n, i) => n === m ? i : -1).filter(i => i >= 0); return l[Math.random() * l.length | 0]; }
  /** 房主改了資料之後呼叫：整理、廣播、通知畫面 */
  sync(first) {
    const R = this.R; if (!R || !this.isHost) return; R.rev++; R.hostId = this.me; R.epoch = this.epoch; const n = R.players.filter(p => p.on || p.wait).length, k = R.pick; k.ids = k.ids.filter(i => this.p(i)); if (k.auto) k.count = suggestNian(n); if (k.mode === 'manual' && k.ids.length) k.count = k.ids.length;
    const m = { k: 'room', r: R }; if (first) m.snap = b64(pack(this.sim.s)); for (const s of this.seats.values()) this.put(s.link, m); this.changed();
  }
  changed() {
    const R = this.R; this.V = { rev: R.rev, code: R.code, phase: R.phase, hostId: R.hostId, round: R.round, match: this.mt, count: R.count ?? null, players: R.players.map(({ id, name, on, volunteer, ready, skin, own, role, score, bot }) => ({ id, name, on, volunteer, ready, skin, own: !!own, role, score, bot })), pick: { ...R.pick, ids: [...R.pick.ids] }, result: R.result };
    const ph = R.phase, old = this.phase0; this.phase0 = ph; const again = R.round !== this.round0; this.round0 = R.round; this.emit('change', this.V); if (ph !== old || (again && ph !== 'lobby')) this.emit('phase', ph, old);
  }
  /** 名單移除。keep＝記住他，回來時用同一個 id 和名字 */
  drop(id, keep) { const R = this.R, p = this.p(id); if (!p) return; const s = this.seats.get(id); if (s) this.shut(s); R.players = R.players.filter(q => q !== p); if (keep && p.h) { R.gone = R.gone.filter(g => g.h !== p.h); R.gone.push({ id, h: p.h, name: p.base, auto: p.auto, skin: p.skin, own: p.own }); if (R.gone.length > GAME.maxPlayers) R.gone.shift(); } this.want.delete(id); this.mems.delete(id); if (this.sim) this.sim.remove(id); this.sync(); }

  /** 選出年獸並開局。again＝結算後重新開始：自願與指定沿用上一局的人，少了就補人，不會卡住 */
  begin_(again) {
    this.trim(); const R = this.R, on = R.players.filter(p => p.on), n = on.length, k = R.pick, npc = mix(on.filter(p => p.bot).map(p => p.id)); if (n < GAME.minPlayers) return this.fail('few');
    let ids = []; const want = Math.min(k.mode === 'manual' ? k.ids.length || k.count : k.auto ? suggestNian(n) : k.count, n - 1, GAME.maxNian), here = i => on.some(p => p.id === i), vols = mix(on.filter(p => p.volunteer).map(p => p.id));
    if (k.mode === 'random') ids = mix(on.map(p => p.id)).slice(0, want);
    else if (again) { ids = R.last.filter(here); for (const i of [...(k.mode === 'manual' ? k.ids.filter(here) : vols), ...npc, ...mix(on.map(p => p.id))]) if (ids.length < want && !ids.includes(i)) ids.push(i); ids = ids.slice(0, want); }
    else if (k.mode === 'manual') { ids = k.ids.filter(here); if (!ids.length || ids.length > n - 1) return this.fail('pick'); }
    else { ids = [...vols, ...npc].slice(0, want); if (ids.length < want) return this.fail('volunteer'); }   // 自願的人不夠就由 NPC 補上
    R.last = ids; R.round++; R.result = null; R.phase = 'countdown'; const skins = []; while (skins.length < n) skins.push(...mix(GAME.skins.map((_, i) => i)));
    for (const p of R.players) { p.ready = false; p.role = !p.on ? 'spectator' : ids.includes(p.id) ? 'nian' : 'human'; if (p.role === 'human' && !p.own) p.skin = skins.pop(); } this.rename(); if (this.mt) { R.count = null; this.due = 0; this.unlist(); }
    this.sim = Sim.create(mix(on), Math.random() * 4294967296, R.round); this.prev = null; this.acc = 0; this.want.clear(); this.mems.clear(); this.t.snap = 0; this.t.endAt = 0; this.sync(true); return true;
  }

  /* ---------- 房主：模擬 ---------- */
  /** 早按一點點（0.2 秒內）也算；衝刺、丟鞭炮的途中按別招，做完那個動作就接著放 */
  press(id, i, yaw, to) { if (this.sim && this.sim.skill(id, i, yaw, to)) return true; const a = this.sim && this.sim.actor(id); const T = a && a.role === 'human' && ['dash', 'throw'].indexOf(a.act) !== i && { dash: HUMAN.dash.time, throw: HUMAN.throw.time }[a.act]; if (a && a.act !== 'dead' && a.cd[i] <= .2) this.want.set(id, { i, yaw, to, n: Math.max(6, T ? Math.ceil((T - a.actT) / DT) + 2 : 0) }); return false; }
  pump(gap) {
    const S = this.sim, R = this.R; if (!S || this.hold || (this.offline && this.hidden)) return; this.acc += Math.min(gap / 1000, .25); let n = 0, k = 0;
    while (this.acc >= DT) {
      this.acc -= DT; n++; this.prev = new Map(S.s.actors.map(a => [a.id, { x: a.x, y: a.y, z: a.z, yaw: a.yaw }]));
      if (this.p(this.me)) S.input(this.me, this.in.mx, this.in.mz, this.in.yaw);
      for (const p of R.players) if (p.bot) { let m = this.mems.get(p.id); if (!m) this.mems.set(p.id, m = {}); botThink(S, p.id, m); }
      for (const [id, w] of this.want) if (S.skill(id, w.i, w.yaw, w.to) || --w.n <= 0) this.want.delete(id);
      S.step(); for (; k < S.events.length; k++) if (S.events[k].t === 'knock') this.want.delete(S.events[k].id);   // 被打飛就忘掉排隊中的按鍵，落地後不會自己補放
    }
    const l = S.take(); if (l.length) { for (const e of l) if (e.t === 'knock') this.want.delete(e.id);   // 兩次模擬之間按下的頂，這裡才輪到
      this.tell({ k: 'ev', l: l.map(slim) }); this.gone1 = l.filter(e => e.t === 'boom' && e.kind === 'rocket'); for (const e of l) this.emit('event', e); }
    if (R.phase === 'countdown' && S.s.phase !== 'countdown') { R.phase = 'play'; this.sync(); }
    if (R.phase === 'play' && S.s.phase === 'end') { this.sendSnap(); R.phase = 'result'; R.result = { winner: S.s.winner, stats: S.stats().map(q => ({ ...q, name: this.p(q.id)?.name || '', role: this.p(q.id)?.role || 'human', bot: !!this.p(q.id)?.bot })) }; for (const p of R.players) p.ready = false; this.t.endAt = Date.now(); this.sync(); }
    const t = Date.now(), every = R.phase === 'result' && t - this.t.endAt > 3000 ? 1000 : NET.snap; if (n && t - (this.t.snap || 0) >= every - 8) { this.t.snap = t; this.sendSnap(); }
  }
  sendSnap() { if (!this.seats.size) return; const b = pack(this.sim.s); for (const s of this.seats.values()) if (s.link.buffered() < 16384) this.raw(s.link, b, true); }
  tell(o) { for (const s of this.seats.values()) this.put(s.link, o); }
  put(l, o) { if (l) this.raw(l, JSON.stringify(o)); }
  raw(l, d, fast) { try { l.send(d, fast); } catch { } }

  /* ---------- 有人連過來 ---------- */
  meet(l) {
    if (this.fresh >= NET.pending || this.st === 'idle' || this.asleep) return l.close(); this.fresh++; let off = () => { off = noop; clearTimeout(t); this.fresh--; }; const t = setTimeout(() => { off(); l.close(); }, NET.hello);
    l.onclose = () => off(); l.onmessage = d => {
      off(); l.onmessage = noop; if (this.asleep) return; const m = parse(d, 1024), later = () => setTimeout(() => l.close(), 1500); if (!m) return l.close();
      if (m.k === 'mq' && this.mt) { this.put(l, this.info()); return later(); }
      if (m.k === 'who') { this.put(l, m.sid === this.sid ? { k: 'iam', ...this.iam() } : { k: 'iam', no: true }); return later(); }
      if (m.k === 'yield') { later(); if (m.sid === this.sid && this.st === 'host' && okAddr(m.host) && this.worse(m)) this.stepDown(m.host, 'moved'); return; }
      if (m.k !== 'hi' || typeof m.t !== 'string' || !/^[0-9a-f]{32}$/.test(m.t) || !okAddr(m.a)) return l.close();
      if (m.p !== NET.proto || m.v !== this.ver) { this.put(l, { k: 'no', why: 'version' }); if (this.st === 'host' && !this.mt) this.fail('oldguest'); return later(); }
      if (this.st === 'host') return this.admit(l, m); if (m.sid !== this.sid || (this.hidden && this.st === 'migrate')) { this.put(l, { k: 'no', why: 'nobody' }); return later(); }
      // 我不是房主：知道房主是誰就轉介；我自己也在懷疑房主不見了，就先請對方等
      if (this.st === 'guest' && Date.now() - this.heard < 1500) { this.put(l, { k: 'ref', ...this.iam() }); return later(); }
      const w = { l, m }; if (this.waiters.size >= GAME.maxPlayers) return l.close(); this.waiters.add(w); l.onclose = () => this.waiters.delete(w); this.put(l, { k: 'wait' });
      const M = this.M; if (this.st === 'migrate' && M && !M.done && m.lost && M.dialing && this.p(M.dialing)?.h === hash(m.t)) { const r = Number.isInteger(m.rev) ? m.rev : 0; if (r > this.R.rev || (r === this.R.rev && this.me < M.dialing)) this.lead(M); } // 兩個人都以為對方是新房主：名單較新的說了算
    };
  }
  iam() { const live = this.st === 'host' || (this.st === 'guest' && Date.now() - this.heard < 1500), h = this.R && live ? this.p(this.R.hostId) : null; return { id: this.me, e: this.epoch, isHost: this.st === 'host', alive: live, host: this.st === 'host' ? this.node.addr : h ? h.a : null }; }
  /** 我這個房主應該讓給對方嗎 */
  worse(o) { return Number.isInteger(o.e) && (o.e > this.epoch || (o.e === this.epoch && o.id < this.me)); }
  /** 回覆正在等我決定的人 */
  answer() { for (const w of [...this.waiters]) { this.waiters.delete(w); w.l.onclose = null; if (this.st === 'host') this.admit(w.l, w.m); else { this.put(w.l, { k: 'ref', ...this.iam() }); setTimeout(() => w.l.close(), 1500); } } }

  /** 房主：讓一個人入座（新人、斷線回來、換房主後過來） */
  admit(l, m) {
    const R = this.R, own = hash(m.t), mine = own === this.p(this.me)?.h, tk = mine || m.copy ? hex(16) : null, h = tk ? hash(tk) : own, no = why => { this.put(l, { k: 'no', why }); setTimeout(() => l.close(), 1500); }; if (R.ban.includes(h)) return no('kicked'); if ((m.sid && m.sid !== this.sid) || !!m.mt !== this.mt) return no('nobody');
    if (m.lost && m.sid === this.sid && Number.isInteger(m.e) && m.e >= this.epoch && m.e < this.epoch + 50 && m.old !== this.me) this.epoch = m.e + 1;
    let p = R.players.find(q => q.h === h); const was = p && this.seats.get(p.id);
    if (was && !this.mt && !m.sid && !m.asked && p.a !== m.a) {   // 位子上的人沒說要走：是分頁被收掉重開，還是複製分頁、舊的還開著？問一聲，還會回話就給新來的另一個位子，不然兩個分頁會一直互搶
      m.asked = true; const g = this.gen, t = Date.now(); let gone = false; l.onclose = () => { gone = true; }; this.put(l, { k: 'wait' }); this.put(was.link, { k: 'p', t }); setTimeout(() => this.put(was.link, { k: 'p', t }), 700);
      setTimeout(() => { if (gone) return; if (g !== this.gen || this.st !== 'host' || this.asleep) return l.close(); m.copy = this.seats.get(p.id) === was && was.heard >= t + 700; this.admit(l, m); }, 1500); return;
    }
    if (!p) {
      if (this.mt && R.phase !== 'lobby' && !R.gone.some(q => q.h === h)) return no('mbusy'); if (this.mt && R.players.length >= MATCH.need) return no('mfull');
      if (R.players.filter(q => !q.bot).length >= GAME.maxPlayers) return no('full'); if (!PLAYING.includes(R.phase)) this.trim(GAME.maxPlayers - 1); else if (R.players.length >= GAME.maxPlayers && this.spare()?.role === 'spectator') this.drop(this.spare().id, false);   // 滿了就請一個 NPC 讓位；局中先旁觀，換局時再整理
      const g = R.gone.find(q => q.h === h); R.gone = R.gone.filter(q => q !== g); const n = this.mt ? null : cleanName(m.name); p = this.player(g ? g.id : this.newId(), n && this.unique(n), h, m.a); if (g && g.auto && p.auto && !this.taken(g.name)) p.name = p.base = g.name; if (g) { p.skin = g.skin; p.own = !!g.own; } if (okSkin(m.sk) && R.phase === 'lobby') this.wear(p, m.sk); if (R.phase !== 'lobby') p.role = 'spectator'; R.players.push(p);
    }
    const o = this.seats.get(p.id); if (o) this.shut(o); const G = NET.guest, s = { id: p.id, link: l, heard: Date.now(), msgs: new Bucket(G.rate, G.burst), casts: new Bucket(G.castRate, G.castBurst), strikes: 0, flood: 0, seq: -1 };
    p.on = true; p.wait = p.left = false; p.a = m.a; if (num(m.sc, 0, 200)) p.score = Math.round(m.sc); R.rev++; R.epoch = this.epoch; R.hostId = this.me;
    l.onmessage = d => { if (s.link === l && !this.asleep) this.take(s, d); }; l.onclose = () => { if (this.seats.get(s.id) === s) this.lose(s, true); };
    this.put(l, { k: 'ok', tk: tk || undefined, id: p.id, sid: this.sid, e: this.epoch, r: R, hold: this.hold ? Math.max(1, this.hold.until - Date.now()) : 0, snap: this.sim && R.phase !== 'lobby' ? b64(pack(this.sim.s)) : null }); this.seats.set(p.id, s); this.sync();
  }
  /** 房主：訪客的一則訊息。格式不對記一次警告，太多或狂送就請出去 */
  take(s, d) {
    const G = NET.guest, p = this.p(s.id), bin = typeof d !== 'string'; s.heard = Date.now(); if (!p) return; if (!(bin ? s.casts : s.msgs).take()) { if (++s.flood > G.flood) this.kick(s.id); return; } const bad = () => { if (++s.strikes > G.strikes) this.kick(s.id); };
    if (bin) { const v = d instanceof ArrayBuffer && d.byteLength <= G.cast ? unpackInput(d) : null; if (!v) return bad(); const df = v.seq - s.seq & 65535; if (s.seq >= 0 && (df === 0 || df > 32767)) return; s.seq = v.seq; if (this.sim && !this.hold) this.sim.input(s.id, v.mx, v.mz, v.yaw, v.seq); return; }
    const m = parse(d, G.msg); if (!m) return bad();
    if (m.k === 'p') { num(m.t, 0, 1e15) ? this.put(s.link, { k: 'q', t: m.t }) : bad(); } else if (m.k === 'q') { if (!num(m.t, 0, 1e15)) bad(); }
    else if (m.k === 's') { if (!Number.isInteger(m.i) || m.i < 0 || m.i > 2 || !num(m.y, -3.2, 3.2)) return bad(); const aimed = m.x !== undefined || m.z !== undefined; if (aimed && !okSpot(m.x, m.z)) return bad(); if (!this.hold && this.R.phase === 'play') this.press(s.id, m.i, m.y, aimed ? { x: m.x, z: m.z } : null); }   // 距離上限由 sim 依房主手上的位置限制
    else if (m.k === 'vol' || m.k === 'ready') { if (typeof m.v !== 'boolean') return bad(); if (m.k === 'vol') p.volunteer = m.v; else if (this.R.phase === 'result') p.ready = m.v; else return; this.sync(); }
    else if (m.k === 'skin') { if (m.v !== null && !okSkin(m.v)) return bad(); if (this.R.phase === 'lobby') { this.wear(p, m.v); this.sync(); } }
    else if (m.k === 'perf') { if (!num(m.v, 0, 200)) return bad(); const v = Math.round(m.v); if (Math.abs(v - p.score) >= 3 || (!v && p.score)) { p.score = v; this.sync(); } }
    else if (m.k === 'bye') this.drop(s.id, false); else if (m.k === 'away') this.lose(s, false); else bad();
  }
  shut(s) { const l = s.link; if (this.seats.get(s.id) === s) this.seats.delete(s.id); if (l) { l.onmessage = l.onclose = noop; setTimeout(() => l.close(), 300); } }
  /** 訪客斷線：角色停在原地，保留 10 秒。也可能是我自己和大家斷了，所以問問看他是不是已經有別的房主 */
  lose(s, ask) { this.shut(s); const p = this.p(s.id), t = Date.now(); if (!p || !p.on) return; p.on = false; p.lostAt = t; if (this.sim) this.sim.halt(p.id); this.want.delete(p.id); if (ask && p.a) for (const d of [1500, 5000, 11000, 20000]) this.probes.push({ at: t + d, addr: p.a }); this.probes.sort((a, b) => a.at - b.at); this.sync(); }
  async who(addr, ms) { let l; try { l = await this.node.connect(addr, ms); } catch { return null; } try { return await new Promise(r => { const t = setTimeout(() => r(null), ms); l.onclose = () => { clearTimeout(t); r(null); }; l.onmessage = d => { clearTimeout(t); const m = parse(d, 1024); r(m && m.k === 'iam' && !m.no && Number.isInteger(m.e) && (m.host === null || okAddr(m.host)) ? m : null); }; this.put(l, { k: 'who', sid: this.sid }); }); } finally { l.onclose = l.onmessage = null; l.close(); } }
  async suspect(addr) { const g = this.gen, m = await this.who(addr, 3000); if (g === this.gen && this.st === 'host' && m && m.host && m.e > this.epoch) this.stepDown(m.host, 'moved'); }

  /** 房號別名：確認它真的指向我；不是就接手，碰到另一個同房的房主就比大小 */
  async keepAlias() {
    this.aliasBusy = true; const g = this.gen, id = NET.prefix + this.R.code, ok = () => g === this.gen && this.st === 'host' && !this.asleep; let next = 3000;
    try {
      if (this.alias) {   // 只問媒合服務，不真的連自己：很多行動網路連不到自己，以前會誤判成房號壞掉，把大家斷線
        const w = await this.node.self(id, 5000); if (!ok()) return; if (w === 'me') { this.deaf = 0; next = Date.now() - (this.t.led || 0) < 180000 ? 10000 : 45000; return; }
        if (w !== 'other') { this.deaf = Math.min(4, (this.deaf || 0) + 1); this.node.wake(); next = 5000 * 1.6 ** this.deaf; return; }   // 沒登記到或沒消息：重接媒合服務，已連上的人不受影響
      }
      const m = await this.who(id, 3000); if (!ok()) return;
      if (m && m.host === this.node.addr) { next = Date.now() - (this.t.led || 0) < 180000 ? 10000 : 45000; return; }
      if (m && m.isHost && this.worse(m)) return this.stepDown(m.host, 'moved');
      if (m && m.isHost) { try { const l = await this.node.connect(id, 3000); this.put(l, { k: 'yield', sid: this.sid, e: this.epoch, id: this.me, host: this.node.addr }); setTimeout(() => l.close(), 1500); } catch { } await wait(1200); if (!ok()) return; }
      const old = this.alias; this.alias = null; if (old) old.release ? old.release() : old.close(); if (old) await wait(400); if (!ok()) return; const a = await this.node.claim(id, this.aliasToken(), () => this.canClaim()); if (!ok()) return a.close(); this.alias = a; next = 10000;
    } catch (e) { next = e.code === 'taken' ? 8000 : 3000; } finally { this.aliasBusy = false; this.t.alias = Date.now() + next; }
  }

  /* ---------- 訪客 ---------- */
  /** 連到一個位址並報到。成功就入座；回傳 {k:'ok'|'ref'|'no'|'fail'|'stop'} */
  async attempt(addr, ms, { M = null, lost = false } = {}) {
    const g = this.gen, dead = () => g !== this.gen || (M && (M.done || this.M !== M)); let l; try { l = await this.node.connect(addr, ms); } catch (e) { return { k: dead() ? 'stop' : 'fail', code: e.code, diag: e.diag, same: e.same }; } if (dead()) { l.close(); return { k: 'stop' }; }
    const m = await new Promise(r => { let t = setTimeout(() => r(null), Math.min(ms, NET.hello)); l.onclose = () => { clearTimeout(t); r(null); }; l.onmessage = d => { const m = parse(d, 65536); if (!m) return; clearTimeout(t); if (m.k === 'wait') { t = setTimeout(() => r(null), 8000); return; } l.onmessage = d => (l.early ||= []).push(d); r(m); }; this.put(l, { k: 'hi', p: NET.proto, v: this.ver, t: this.token, a: this.node.addr, name: this.mt ? undefined : this.name, mt: this.mt || undefined, sk: this.skin ?? undefined, sid: this.sid || undefined, e: this.epoch, rev: this.R ? this.R.rev : 0, lost, old: M ? M.old : 0, sc: this.score() }); });
    const quit = r => { l.onclose = l.onmessage = null; l.close(); return r; }; if (dead()) return quit({ k: 'stop' }); if (!m) return quit({ k: 'fail', code: 'unreachable' });
    if (m.k === 'ref') return quit({ k: 'ref', host: okAddr(m.host) ? m.host : null, e: m.e, alive: !!m.alive }); if (m.k === 'no') return quit({ k: 'no', why: String(m.why) });
    if (m.k !== 'ok' || !Number.isInteger(m.id) || !Number.isInteger(m.e) || !okRoom(m.r, this.mt) || (this.sid && m.sid !== this.sid) || m.e < this.epoch) return quit({ k: 'fail', code: 'nobody' });
    tidy(m.r, this.mt); this.seated(l, m); return { k: 'ok' };
  }
  seated(l, m) {
    const M = this.M, same = this.R && this.R.hostId === m.r.hostId; if (M) M.done = true; const o = this.wire; if (o && o !== l) { o.onmessage = o.onclose = null; o.close(); }
    if (typeof m.tk === 'string' && /^[0-9a-f]{32}$/.test(m.tk) && !this.mt) this.token = m.tk; /* 這是複製出來的分頁，換自己的權杖，之後換房主才不會和原本那個互搶 */ this.wire = l; this.sid = m.sid; this.epoch = m.e; this.me = m.id; this.R = m.r; this.st = 'guest'; this.M = null; this.heard = Date.now(); this.sim = null; this.tl = new Timeline(); this.snap = null; this.pred = this.shove = this.fore = null; this.mine = []; this.shoveAt = undefined; this.evq = []; if (m.snap) this.gotSnap(unb64(m.snap)); this.saveSeat(); this.answer();
    const early = l.early || []; l.onmessage = d => { if (this.wire === l && !this.asleep) this.hear(d); }; l.onclose = () => { if (this.wire === l) { this.wire = null; this.relink(); } };
    if (m.hold > 0) { this.openUi('left'); this.ui.until = Date.now() + Math.min(m.hold, NET.giveUp); this.ui.newHost = m.r.hostId; } else if (this.ui) { if (!same) this.ui.newHost = m.r.hostId; this.closeUi(); }
    this.changed(); for (const d of early) this.hear(d);
  }
  /** 線斷了但還沒到 4 秒：先試著接回同一個房主 */
  async relink() { const g = this.gen; await wait(250); while (g === this.gen && this.st === 'guest' && !this.wire && !this.asleep) { const a = this.p(this.R.hostId)?.a, r = a ? await this.attempt(a, 2500, {}) : { k: 'fail' }; if (r.k === 'ok') return; if (r.k === 'no' && r.why === 'kicked') return g === this.gen && this.finish('kicked'); if (r.k === 'no' && this.idle_() && g === this.gen) return this.rematch(); if (r.k === 'fail' && r.code === 'nobody' && this.st === 'guest' && !this.wire && g === this.gen) return this.migrate({ why: 'lost' }); await wait(400); } }
  gotSnap(b) { const s = b && unpack(b); if (!s || s.round !== (this.R.round & 255)) return; const t = clock(); this.tl.push(s, t); if (!this.snap || s.t > this.snap.t) { this.snap = s; this.snapAt = t; this.reckon(s); } }
  hear(d) {
    this.heard = Date.now(); if (typeof d !== 'string') { if (d instanceof ArrayBuffer) this.gotSnap(d); return; } const m = parse(d, 65536); if (!m) return;
    if (m.k === 'p') this.put(this.wire, { k: 'q', t: m.t }); else if (m.k === 'q') { this.rtt = Math.max(0, Date.now() - m.t); this.rttTop = Math.max(this.rtt, (this.rttTop || 0) * .9); /* 最近最慢的一次，網路忽快忽慢時用 */ }
    else if (m.k === 'room') { if (!okRoom(m.r, this.mt) || m.r.rev < this.R.rev) return; tidy(m.r, this.mt); const fresh = m.r.round !== this.R.round; this.R = m.r; this.epoch = m.r.epoch; if (fresh) { this.flushEvents(true); this.tl = new Timeline(); this.snap = null; this.pred = this.shove = this.fore = null; this.mine = []; this.shoveAt = undefined; this.hist = []; this.ended.clear(); if (m.snap) this.gotSnap(unb64(m.snap)); } this.changed(); }
    else if (m.k === 'ev') { if (Array.isArray(m.l)) for (const e of m.l.slice(0, 200)) if (e && typeof e.t === 'string') { e.got = clock(); if (e.id === this.me && Array.isArray(e.ids)) e.mute = this.own(e); if (e.id === this.me && e.t === 'knock' && e.cut === 2) this.mine = this.mine.filter(g => g.act !== 'rocket' || g.ids); /* 準備中被打飛 */ this.evq.push(e); } }
    else if (m.k === 'go') { this.tl = new Timeline(); if (this.snap) this.tl.push(this.snap, clock()); if (this.ui) this.closeUi(); }
    else if (m.k === 'move') { if (this.idle_() && Number.isInteger(m.slot) && m.slot >= 0 && m.slot < MATCH.slots) this.rematch(m.slot); }
    else if (m.k === 'bye') { if (m.why === 'kicked' || (m.why === 'idle' && this.mt)) return this.finish(m.why); this.migrate({ sure: true, why: m.why === 'left' ? 'left' : m.why === 'hidden' ? 'hidden' : 'moved', follow: okAddr(m.host) ? m.host : null }); }
  }
  /** 事件跟著畫面的時間播，爆炸才不會比鞭炮先到 */
  flushEvents(all) { const c = clock(), T = this.tl.l.length ? this.tl.play : -1e15; while (this.evq.length) { const e = this.evq[0]; if (!all && e.at > T && c - e.got < 450) break; this.evq.shift(); delete e.got; if (e.t === 'boom') { this.ended.set(e.id, e.at); if (this.ended.size > 400) this.ended.delete(this.ended.keys().next().value); } if (e.mute || (e.id === this.me && c - (this.leapt[e.t] ?? -1e9) < 900)) continue; /* 自己先演過了 */ if (e.t === 'boom' || e.t === 'reflect') { const o = this.mineOf(e.id); if (o && !o.done) e.t === 'boom' ? e.key = o.q.id : o.done = true; } /* key：拖尾接在先畫的那一顆後面 */ this.emit('event', e); } }
  pushInput(t) { if (this.ui || !PLAYING.includes(this.R.phase) || t - (this.t.input || 0) < NET.input) return; const a = this.snap && this.snap.actors.find(a => a.id === this.me); if (!a) return; this.t.input = t; this.seq = this.seq + 1 & 65535; if (this.pred) { const r = rest(this.shove); this.hist.push({ n: this.seq, x: this.pred.x + r.x, z: this.pred.z + r.z }); if (this.hist.length > 60) this.hist.shift(); } if (this.wire && this.wire.buffered() < 8192) this.raw(this.wire, packInput(this.seq, this.in.mx, this.in.mz, this.in.yaw), true); }
  /** 被炸到往後推：訪客自己也照推。比對時一律用「推完後的位置」，新的一次推移就把舊紀錄一起平移，才不會推兩次或抖回來 */
  shoved(s, a) { if (!(a.pushT > 0) || (this.shoveAt !== undefined && Math.abs(s.t - this.shoveAt) < 400)) return; this.shoveAt = s.t; this.shove = { pushT: NIAN.push.time, pushYaw: a.pushYaw }; const r = rest(this.shove); for (const q of this.hist) { q.x += r.x; q.z += r.z; } }
  /** 房主確認了第 ack 筆輸入時我在哪裡，和當時的預測比，差多少就慢慢修正 */
  reckon(s) { const a = s.actors.find(a => a.id === this.me); if (!a || !this.pred) return; if (!isFree(a.act) || (this.fore?.act === 'charge' && clock() < this.fore.at + this.fore.ms)) { this.hist = []; this.shove = null; return; } this.shoved(s, a); const i = this.hist.findIndex(h => h.n === a.ack); if (i < 0) return; const h = this.hist[i], to = rest(a), ex = a.x + to.x - h.x, ez = a.z + to.z - h.z, k = Math.hypot(ex, ez) > 1.5 ? .7 : .2; this.hist.splice(0, i); this.pred.x += ex * k; this.pred.z += ez * k; for (const q of this.hist) { q.x += ex * k; q.z += ez * k; } }

  /* ---------- 換房主 ---------- */
  holdMs() { return this.idle_() ? MATCH.hold : NET.hold; }
  openUi(why) { const t = Date.now(); this.ui ||= { t0: t, until: t + this.holdMs(), why, newHost: null, chosen: false, shown: null }; this.tickUi(t); }
  tickUi(t) { const u = this.ui, left = Math.max(0, Math.ceil((u.until - t) / 1000)); if (!u.chosen && u.newHost && t >= u.t0 + (this.idle_() ? MATCH.choose : NET.choose)) { u.chosen = true; u.shown = null; } const key = left + (t > u.until + 500 ? 'late' : ''); if (u.shown === key) return; u.shown = key; this.emit('migrate', { state: u.chosen ? 'chosen' : 'waiting', left, newHostId: u.chosen ? u.newHost : null, why: u.why, late: t > u.until + 500 }); }
  closeUi() { const u = this.ui; this.ui = null; if (u.newHost && !u.chosen) this.emit('migrate', { state: 'chosen', left: 0, newHostId: u.newHost, why: u.why, late: false }); this.emit('migrate', { state: 'resumed', left: 0, newHostId: this.R.hostId, why: u.why, late: false }); }

  /** 房主不見了。sure＝他自己說要離開；不確定時會先試著連回去，並問問別人 */
  migrate({ sure = false, why = 'lost', follow = null, stepped = false } = {}) {
    const l = this.wire; this.wire = null; if (l) { l.onmessage = l.onclose = null; l.close(); } this.ui = null; // 新房主又離開時重新倒數
    const R = this.R, old = R.hostId; this.st = 'migrate'; const M = this.M = { sure, why, follow, stepped, old, e0: this.epoch, t0: Date.now(), done: false, dialing: 0 }; this.openUi(why); if (!sure && !stepped) this.backToOld(M); this.search(M).catch(e => console.error(e));
  }
  async backToOld(M) { const a = this.p(M.old)?.a; while (a && !M.done && this.M === M) { const r = await this.attempt(a, 2500, { M }); if (r.k === 'ok' || r.k === 'stop') return; if (r.k === 'no' && r.why === 'kicked') return this.finish('kicked'); await wait(600); } }
  async search(M) {
    const R = this.R, live = () => !M.done && this.M === M, try_ = async (a, id = 0) => { M.dialing = id; const r = await this.attempt(a, NET.candDial, { M, lost: true }); M.dialing = 0; if (r.k === 'no' && r.why === 'kicked' && live()) { this.finish('kicked'); return true; } if (r.k === 'ref' && r.host === this.node.addr && live() && !this.hidden && !M.stepped) { this.lead(M); return true; } return r.k === 'ok' || r.k === 'stop' ? true : r; };
    // 照效能排；我自己如果是退下來的房主就排最後
    const cands = R.players.filter(p => !p.bot && p.id !== M.old && p.id !== this.me && (p.on || p.wait) && p.a), self = this.p(this.me); if (!M.stepped && self) cands.push(self); cands.sort((a, b) => b.score - a.score || a.id - b.id); if (M.stepped) cands.push({ id: this.me });
    if (M.follow && await try_(M.follow) === true) return;
    for (let pass = 0; live(); pass++) {
      for (let i = 0; i < cands.length && live(); i++) {
        const c = cands[i]; if (c.id !== this.me) { let r = await try_(c.a, c.id); if (r === true) return; if (r.k === 'ref' && r.host && r.host !== c.a && r.e > M.e0) r = await try_(r.host); if (r === true) return; continue; }
        const v = await this.mayLead(M, i === 0 && pass === 0); if (!live()) return; if (v === true) return this.lead(M); if (v && await try_(v) === true) return;
      }
      const al = this.aliasId(); if (live() && al && await try_(al) === true) return; await wait(700);
    }
  }
  /** 我可以當房主嗎：true、false，或另一個房主的位址。避免只有我自己斷線時，變成兩個房主 */
  async mayLead(M, top) {
    if (this.hidden) return false; if (M.sure && !M.stepped && M.why !== 'moved' && top) return true;
    const min = M.stepped ? 12000 : M.sure ? 0 : 2500, l = this.R.players.filter(p => p.id !== this.me && !p.bot && p.a).map(p => p.a), live = () => !M.done && this.M === M; let left = l.length, host = null, alive = false, net = null;
    const lost = () => [...this.waiters].some(w => w.m.lost); if (!lost() && !await this.node.ping()) return false; if (!live()) return false; // 自己的網路不通，不能說是房主不見了
    for (const a of l) this.who(a, 3000).then(m => { left--; if (!m) return; if (m.host && m.e > this.epoch) host = m.host; else if (m.alive && m.e === this.epoch && !M.sure) alive = true; });
    for (; ;) { if (!live()) return false; if (host) return host; if (alive) return false; const t = Date.now() - M.t0; if (t >= min) { if (lost()) return true; if (!left && net === null) { net = 0; this.node.ping().then(v => { net = v; }); } if (net) return true; if (net === false) return false; } await wait(40); }
  }
  /** 接手當房主：拿最後一份快照接著跑，等到第 10 秒再繼續 */
  lead(M) {
    if (M.done || this.M !== M) return; M.done = true; this.M = null; const R = this.R, t = Date.now(); this.st = 'host'; this.epoch++; this.seats = new Map(); this.probes = []; this.t.led = t; this.t.alias = t; this.acc = 0; this.prev = null; this.want.clear(); this.mems.clear();
    this.hold = { until: Math.max(this.ui.t0 + this.holdMs(), t + 1000) }; this.ui.until = this.hold.until; this.ui.newHost = this.me; this.sim = this.snap && R.phase !== 'lobby' ? Sim.load(this.snap) : this.sim && R.phase !== 'lobby' ? this.sim : null; if (this.sim) for (const a of this.sim.s.actors) { a.mx = a.mz = 0; a.ack = 0; }
    for (const p of R.players) if (p.id === this.me) { p.on = true; p.wait = false; p.a = this.node.addr; } else if (!p.bot && p.on) { p.on = false; p.lostAt = t; p.wait = p.id !== M.old; p.left = p.id === M.old && M.why === 'left'; }
    if (!this.sim && PLAYING.includes(R.phase)) { R.phase = 'lobby'; this.plain(); } if (!PLAYING.includes(R.phase)) this.trim(); if (this.mt) { R.slot = R.count = null; this.goAt = 0; this.due = R.phase === 'result' ? t + 22000 : 0; this.t.tend = t + 700; } this.t.endAt = t; this.evq = []; this.saveSeat(); this.tickUi(t); this.answer(); this.sync();
  }
  /** 第 10 秒：繼續。還沒連上的人從現在開始算 10 秒；說要離開的原房主直接移除 */
  resume() { const t = Date.now(); this.hold = null; for (const p of [...this.R.players]) if (!p.on && !p.bot) { p.wait = false; p.lostAt = t; if (p.left) this.drop(p.id, true); } this.tell({ k: 'go' }); this.closeUi(); this.sync(); }
  /** 不再當房主：切到背景太久、關頁，或發現已經有新房主。之後變成一般玩家回到房間 */
  stepDown(follow, why) {
    if (this.st !== 'host') return; for (const s of [...this.seats.values()]) { this.put(s.link, { k: 'bye', why, host: follow || undefined }); this.shut(s); } if (this.alias) this.alias.close(); this.alias = null; this.hold = null; this.probes = [];
    if (this.sim) { const s = this.sim.s; this.snap = s; this.snapAt = clock(); this.tl = new Timeline(); this.tl.push(s, this.snapAt); } this.pred = this.shove = this.fore = null; this.mine = []; this.hist = []; this.migrate({ stepped: true, why, follow });
  }

  /* ---------- 畫面 ---------- */
  /** 每個畫面幀呼叫。回傳插值後的狀態；沒有在玩時 actors 是空的 */
  frame(now = clock()) {
    this.run(); const R = this.R, out = { phase: R ? R.phase : null, pre: 0, timeLeft: GAME.time, actors: [], shots: [], warns: [], wools: [], gifts: [] }; if (!R || R.phase === 'lobby') { this.fr = now; return out; } const dt = Math.min(.1, Math.max(0, (now - (this.fr ?? now)) / 1000)); this.fr = now;
    let s, late = 0, w, fly = null; const pos = new Map(), toss = new Map();
    if (this.isHost) { if (!this.sim) return out; s = w = this.sim.s; const k = this.hold ? 1 : Math.min(1, this.acc / DT); late = this.hold ? 0 : this.acc - DT; if (this.prev) for (const a of s.actors) { const p = this.prev.get(a.id); if (p) pos.set(a.id, mixPos(p, a, k)); } }
    else {
      const T = this.tl.at(clock()); if (!T) return out; const { a, b, k } = T; s = b && k >= 1 ? b : a; w = this.snap || s; if (!this.ui) this.flushEvents();
      const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < .5; if (b) for (const q of b.actors) { const p = a.actors.find(p => p.id === q.id); if (p) pos.set(q.id, Math.hypot(p.x - q.x, p.z - q.z) > (q.role === 'nian' ? 20 : 3.5) ? q : q.role === 'nian' && k > 1 ? { ...q, ...coast(q, Math.min(80, T.t - b.t) / 1000) } : q.role === 'nian' && p.act === 'charge' && near(coast(p, (b.t - a.t) / 1000), q) ? { ...mixPos(p, q, k), ...coast(p, (T.t - a.t) / 1000) } : mixPos(p, q, k)); }   // 年獸衝撞時兩份快照差 3 公尺以上，也要畫出中間；從前一份照衝撞的速度算，撞到東西停下的那一段才不會先衝到再被拉回來
      late = this.ui ? 0 : Math.max(0, Math.min(.12, (T.t - s.t) / 1000)); fly = this.flying(a, b, this.ui ? s.t : Math.min(T.t, (b || a).t + 120));
      if (b && s === a) for (const q of b.actors) { const t = q.actT - (b.t - T.t) / 1000; if (['throw', 'rocket_warn', 'rocket'].includes(q.act) && t >= 0) toss.set(q.id, { act: q.act, actT: t, yaw: q.yaw }); }   // 兩份快照之間才出手的：炮已經補畫出來了，動作也要一起開始
    }
    out.pre = Math.max(0, s.pre - (s.phase === 'countdown' ? late : 0)); out.timeLeft = Math.max(0, Math.min(GAME.time, s.left - (s.phase === 'play' ? late : 0))); out.winner = s.winner; out.rage = s.phase === 'play' ? Math.max(0, (s.rage || 0) - late) : 0;
    const mine = this.p(this.me), me = w.actors.find(a => a.id === this.me);
    for (const a of s.actors) { const p = pos.get(a.id) || a; out.actors.push({ id: a.id, role: a.role, x: p.x, y: p.y, z: p.z, yaw: p.yaw, vx: a.vx, vz: a.vz, hp: a.hp, hpMax: a.hpMax, cd: a.cd.map(c => Math.max(0, c - Math.max(0, late))), cdMax: cdMax(a.role, s.humans, a.buff), act: a.act, actT: Math.max(0, a.actT + late * rateOf(a)), inv: a.inv, buff: a.buff, buffT: Math.max(0, a.buffT - Math.max(0, late)), ...toss.get(a.id) }); }
    if (!this.isHost && me) { const o = out.actors.find(a => a.id === this.me); if (o) this.predict(o, me, dt); } else if (this.isHost && me && isFree(me.act) && !this.hold) { const o = out.actors.find(a => a.id === this.me); if (o) o.yaw = me.act === 'throw' ? me.yaw : this.in.yaw; }
    if (fly && this.mine.length) fly = this.flyMine(fly, out.actors, dt);
    for (const q of fly || s.shots.map(q => late ? advance(q, late) : q)) if (!early(q)) out.shots.push({ id: q.id, kind: q.kind, owner: q.owner, ...pose(q), reflected: q.reflected, big: !!q.big, gone: q.gone });
    // 房主的畫面比模擬晚不到一步，但沖天炮一步就飛 2 公尺：這一步炸掉的，把飛到爆炸處的最後一小段也畫出來。end＝拖尾已經接好了
    if (this.isHost && !this.hold) for (const e of this.gone1 || []) { const v = e.reflected ? NIAN.puff.back.speed : HUMAN.rocket.speed, g = v * (Math.ceil(e.gone / v / DT - 1e-6) * DT + late); if (e.at === s.t && g > 0 && g <= e.gone) out.shots.push({ id: e.id, kind: 'rocket', owner: e.by, x: e.x - Math.sin(e.yaw) * (e.gone - g), y: e.y, z: e.z - Math.cos(e.yaw) * (e.gone - g), dx: Math.sin(e.yaw), dy: 0, dz: Math.cos(e.yaw), reflected: e.reflected, big: e.r > HUMAN.rocket.boom, gone: g, end: true }); }
    const ahead = this.isHost ? late : this.ui ? 0 : Math.max(0, Math.min(.2, (clock() - (this.snapAt || 0)) / 1000)), role = !mine || mine.role === 'spectator' || !me || me.act === 'dead' ? 'spectator' : mine.role;
    out.warns = w.phase === 'play' ? seenBy(warnsOf(w, ahead), role) : []; out.wools = s.wools.map(o => ({ ...o })); out.gifts = s.gifts.map(g => ({ ...g, t: Math.max(0, g.t + (s.phase === 'play' ? late : 0)) })); return out;
  }
  /** 訪客畫面在 t（模擬時間，毫秒）看到的炮。沖天炮每秒 60 公尺，兩份快照（a、b）之間就飛 4 公尺，只看快照會少掉剛射出和快打到的那兩段，所以：
   *  b 裡的往回推到 t，還沒丟出去（或還沒彈回來）就不算；只在 a 裡的往前推，推到爆炸的地方為止；兩份都沒有、但已經收到爆炸事件的，從爆炸的地方往回推 */
  flying(a, b, t) {
    const L = [], B = new Map((b ? b.shots : []).map(q => [q.id, q])), boom = new Map(); for (const e of this.evq) if (e.t === 'boom') boom.set(e.id, e); const over = id => this.ended.has(id) && this.ended.get(id) >= a.t;
    if (b) for (const q of b.shots) { const f = advance(q, (t - b.t) / 1000); if (early(f) || over(q.id)) continue; const e = boom.get(q.id); if (q.kind === 'rocket' && t > b.t) f.gone = Math.min(reach(f, q.gone, f.gone), e ? e.gone : q.reflected ? 1e9 : Math.max(q.gone, meets(q, b.actors))); L.push(f); }
    const have = new Set(L.map(q => q.id)); for (const q of a.shots) {
      if (have.has(q.id) || over(q.id)) continue; const f = advance(q, (t - a.t) / 1000), n = B.get(q.id), e = boom.get(q.id); if (early(f)) continue;
      if (q.kind === 'rocket') f.gone = Math.min(n && n.reflected !== q.reflected ? Math.hypot(n.x - q.x, n.z - q.z) : reach(f, q.gone, f.gone), e && !n ? e.gone : n || q.reflected ? 1e9 : Math.max(q.gone, meets(q, a.actors)), f.gone); L.push(f); have.add(q.id);
    }
    for (const e of boom.values()) if (e.kind === 'rocket' && !have.has(e.id) && !B.has(e.id) && e.at >= t && Number.isFinite(e.gone)) { const f = advance({ id: e.id, kind: 'rocket', owner: e.by, reflected: !!e.reflected, big: e.r > HUMAN.rocket.boom, x: e.x - Math.sin(e.yaw) * e.gone, z: e.z - Math.cos(e.yaw) * e.gone, yaw: e.yaw, gone: e.gone, range: HUMAN.rocket.range, t: e.gone / (e.reflected ? NIAN.puff.back.speed : HUMAN.rocket.speed) }, (t - e.at) / 1000); if (!early(f)) L.push(f); }
    return L;
  }
  /** 訪客自己丟的炮：按下（沖天炮是準備完）就先在自己畫面上飛，不等房主。準備中被打飛就取消。爆炸要照比較晚的畫面時間播，所以飛慢一點點，讓炮到的時候剛好炸。
   *  own()＝房主回覆了，記下是哪幾顆；mineOf()＝這一顆是不是先畫過的；flyMine()＝每一幀往前飛，並把房主那一份換掉。被彈回來的改畫房主的 */
  own(e) { const t = clock(), g = this.mine.find(g => !g.ids && g.act === e.t && t - g.at < 1500); if (!g) { const o = this.lapse; if (!o || o.act !== e.t || t - o.at > 2500) return false; this.lapse = null; return true; } /* 等太久先收掉的那一顆，回覆還是來了：炮改畫房主的，聲音已經播過 */ g.ids = e.ids; g.T = e.at; g.l.length = Math.min(g.l.length, e.ids.length); return true; }
  mineOf(id) { for (const g of this.mine) { const i = g.ids ? g.ids.indexOf(id) : -1; if (g.l[i]) return g.l[i]; } return null; }
  flyMine(list, actors, dt) {
    const t = clock(), play = this.tl.play, hide = new Set(), L = [], R = HUMAN.rocket; if (this.ui || this.R.phase !== 'play') { this.mine = []; return list; } const me = this.snap.actors.find(a => a.id === this.me);
    this.mine = this.mine.filter(g => {
      const lie = ['fly', 'down'].includes(me?.act), from = g.at + g.warn; if (!g.ids && (t - from > Math.min(1200, Math.max(500, (this.rttTop ?? 80) * 1.5 + 350)) || (lie && (t < from || t - from > (this.rtt ?? 80) + 150)))) { if (t >= from) this.lapse = g; return false; }   // 房主沒有收（例如那時候已經被打飛）
      if (t < from && !g.ids) return true; if (g.warn && !g.fired) { g.fired = true; const q = g.l[0].q; this.emit('event', { t: 'rocket', x: q.x, y: 0, z: q.z, id: this.me, by: this.me, yaw: q.yaw }); }   // 準備完：射出、出聲
      g.l.forEach((o, i) => {
        const id = g.ids?.[i], q = o.q; if (o.done) return; const e = id && this.evq.find(e => e.id === id && (e.t === 'boom' || e.t === 'reflect')), now = id && list.find(q => q.id === id), real = id && this.snap.shots.find(q => q.id === id && !q.reflected);
        if ((id && this.ended.has(id)) || (now && now.reflected)) { o.done = true; return; } if (id) hide.add(id);
        const rocket = q.kind === 'rocket', k = Math.min(1, dt * 15); if (real) for (const n of rocket ? ['x', 'z'] : ['tx', 'tz']) q[n] += (real[n] - q[n]) * k;   // 點一下丟的時候，房主看到的年獸位置比較新
        let end = rocket ? reach(q, 0, q.range) : 1; if (e) end = rocket ? Math.min(q.range, Math.hypot(e.x - q.x, e.z - q.z)) : e.t === 'boom' ? 1 : Math.min(1, Math.hypot(e.x - q.x, e.z - q.z) / (Math.hypot(q.tx - q.x, q.tz - q.z) || 1));
        else if (rocket) end = Math.min(end, meets(q, actors));   // 快打到年獸就先慢下來等房主，不會穿過去
        if (rocket && now) end = Math.max(end, now.gone); const left = ((e ? e.at : g.T + (rocket ? end / R.speed : q.dur) * 1000) - play) / 1000, go = p => p >= end ? end : p + (end - p) * Math.min(1, dt / Math.max(dt, left));
        if (rocket) q.gone = go(q.gone); else q.t = go(q.t / q.dur) * q.dur; L.push(q);
      });
      return t - g.at < 3000 && g.l.some(o => !o.done);
    });
    const wait = new Set(this.mine.filter(g => !g.ids).map(g => g.act === 'rocket' ? 'rocket' : 'cracker'));   // 快照有時比回覆早到：還沒認領的也先不畫，才不會同時出現兩顆
    return [...list.filter(q => !hide.has(q.id) && !(wait.has(q.kind) && q.owner === this.me && !q.reflected && !this.mineOf(q.id))), ...L];
  }
  /** 訪客按頂、衝撞、丟鞭炮、沖天炮：房主的回覆要等一下才到，自己的畫面先做動作、先出聲、先衝出去、炮先飛出去。有沒有打到還是等房主 */
  leap(i, yaw, to) {
    const a = this.snap?.actors.find(a => a.id === this.me), F = this.fore, t = clock(); if (!a || !this.pred) return; const act = LEAP[a.role][i]; if (!act) { if (F) delete F.next; if (a.role === 'human' && a.cd[0] - (t - this.snapAt) / 1000 <= .2) this.dashT = Math.max(t, F ? F.at + F.ms : 0) + HUMAN.dash.time * 1000; return; }
    if (a.role === 'human' && t < (this.dashT || 0)) { if (F) delete F.next; return; }   // 衝刺中按的炮要等衝完才放，房主放了再畫，不然會先畫出一顆不會爆炸的
    if (F && t < F.at + F.ms) { if (F.at + F.ms - t <= 200 || (F.act === 'throw' && act !== 'throw')) { if (a.cd[i] - (t - this.snapAt) / 1000 <= .2 || this.snap.rage > 0) { F.next = [i, yaw, to]; F.asked = t; } /* 和房主的 press() 同樣條件：冷卻還太久，房主不會記住 */ else delete F.next; } return; }
    if (!(a.act === 'idle' || a.act === 'run' || (F && LEAPS.includes(a.act))) || (a.cd[i] - (t - this.snapAt) / 1000 > .02 && !(this.snap.rage > 0))) return; const C = NIAN.charge, q = rateOf({ act, buff: a.buff });
    if (a.role === 'human') {
      const P = { id: a.id, buff: a.buff, x: this.pred.x, z: this.pred.z, yaw: a.yaw }, m = aimed(P, this.snap.actors, i, yaw, to); if (!m) return; P.yaw = m.yaw; this.mineN = (this.mineN || 0) % 9000 + 10;
      const T = i === 1 ? HUMAN.throw : HUMAN.rocket, warn = (T.warn || 0) * 1000; this.mine.push({ act: i === 1 ? 'throw' : 'rocket', at: t, warn, ids: null, T: this.snap.t + t - this.snapAt + (this.rtt ?? 80) + warn, l: launch(P, i, m.near).map((q, n) => ({ q: { ...q, t: 0, id: 1e5 + this.mineN + n } })) });   // T＝房主放出去的時間，回覆之前先用估的；id 超過 60000，不會和房主的重複
      this.fore = { act, at: t, ms: warn + T.time * 1000, yaw: m.yaw, seen: false }; if (!warn) this.emit('event', { t: act, x: P.x, y: 0, z: P.z, id: a.id, by: a.id, yaw: m.yaw }); return;
    }
    this.fore = { act, at: t, ms: (i ? NIAN.butt.total : C.time + C.back) * 1000 / q, run: i ? 0 : C.time * 1000 / q, q, buff: a.buff, gone: 0, yaw, seen: false }; this.leapt[act] = t; this.emit('event', { t: act, x: this.pred.x, y: 0, z: this.pred.z, id: a.id, by: a.id, yaw });
  }
  /** 先做的動作現在怎樣：房主說我在做別的（暈眩、倒下、別的技能）就放棄；做完就先走，房主那邊也差不多同時做完 */
  leaping(a) {
    let F = this.fore; if (!F) return null; const t = clock(); if (!['idle', 'run', ...LEAPS].includes(a.act) || t > F.at + F.ms + 500) return this.fore = null; const mine = a.act === F.act || (F.act === 'charge' && a.act === 'charge_end') || (F.act === 'rocket_warn' && a.act === 'rocket'); if (mine) F.seen = true; if (F.next && a.cd[F.next[0]] > 0 && a.cd[F.next[0]] + (this.snapAt - F.asked) / 1000 > .2) delete F.next; /* 按的時候冷卻其實還久，只是還沒傳到 */ if (t < F.at + F.ms) return F;
    if (F.next !== undefined) { const y = F.next; delete F.next; this.leap(...y); return this.fore; } if (F.seen && !mine) return this.fore = null; return F;
  }
  /** 訪客的自己：可以走的時候先在本機走，被打或用技能時跟著房主最新的位置滑過去 */
  predict(o, a, dt) {
    const age = this.ui ? 0 : Math.min(.15, (clock() - this.snapAt) / 1000), P = this.pred ||= { x: a.x, y: a.y, z: a.z }, K = this.R.phase === 'play' && !this.ui, k = 1 - Math.exp(-dt * 18), F = K ? this.leaping(a) : this.fore = null, el = F ? clock() - F.at : 0, toss = F && F.act === 'throw' && el < F.ms, act = toss ? 'throw' : F ? 'run' : a.act;
    if (F && el < F.ms && !toss) { P.y += (0 - P.y) * k; o.yaw = F.yaw; o.vx = o.vz = 0; if (F.act === 'butt') { o.act = 'butt'; o.actT = el / F.ms * NIAN.butt.total; } else if (F.act === 'rocket_warn') { const w = HUMAN.rocket.warn, on = el / 1000 < w; o.act = on ? 'rocket_warn' : 'rocket'; o.actT = el / 1000 - (on ? 0 : w); }
      else {   // 衝撞：和房主用同一份 rush()，撞到東西就提早收招
        const C = NIAN.charge, x = P.x, z = P.z; if (F.end === undefined) { const d = C.dist * Math.min(1, el / F.run) - F.gone; F.gone += d; if (rush(P, F.yaw, d, F.buff)) { F.end = el; F.ms = Math.min(F.ms, el + C.back * 1000 / F.q); } else if (el >= F.run) F.end = F.run; }
        const on = F.end === undefined; o.act = on ? 'charge' : 'charge_end'; o.actT = (on ? el : el - F.end) / 1000 * F.q; if (on && dt > 0) { o.vx = (P.x - x) / dt; o.vz = (P.z - z) / dt; } } }
    else if (K && isFree(act)) { const S = this.shove; if (S && S.pushT > 0) { const o = rest(S); S.pushT = Math.max(0, S.pushT - dt); const l = rest(S); slide(P, o.x - l.x, o.z - l.z, .4); } walk(P, a.role, act, this.in.mx, this.in.mz, dt, a.buff, this.snap.humans); P.y += (0 - P.y) * k; const v = speedOf(a.role, act, a.buff, this.snap.humans); o.vx = this.in.mx * v; o.vz = this.in.mz * v; o.yaw = act === 'throw' ? (toss ? F : a).yaw : this.in.yaw; if (act === 'idle' || act === 'run') { const m = Math.hypot(this.in.mx, this.in.mz) > .02; if ((o.act === 'run') !== m || !isFree(o.act)) o.actT = 0; o.act = m ? 'run' : 'idle'; } else { o.act = act; o.actT = toss ? el / 1000 : a.actT + age; } }
    else {
      let mx = a.vx * age, mz = a.vz * age; if (a.role === 'nian') { const c = coast(a, age); mx = c.x - a.x; mz = c.z - a.z; } if (a.act === 'stun') { const o = rest(a), l = rest({ pushT: a.pushT - age, pushYaw: a.pushYaw }); mx = o.x - l.x; mz = o.z - l.z; }   // 後退只推算剩下的距離，才不會衝過頭再退回來
      P.x += (a.x + mx - P.x) * k; P.z += (a.z + mz - P.z) * k; P.y += (Math.max(0, a.y + a.vy * age) - P.y) * k; o.act = a.act; o.actT = a.actT + age * rateOf(a); o.yaw = a.yaw; o.vx = a.vx; o.vz = a.vz; }
    o.x = P.x; o.y = Math.max(0, P.y); o.z = P.z; o.hp = a.hp; o.inv = a.inv; o.buff = a.buff; o.buffT = Math.max(0, a.buffT - age); o.cdMax = cdMax(a.role, this.snap.humans, a.buff); o.cd = a.cd.map(c => Math.max(0, c - age));
  }
}
Object.assign(Session.prototype, Matching);
/** 訪客可以先在自己畫面上做的招式，順序和技能編號一樣；LEAPS 是這些招式的所有動作，包括衝撞的收招 */
const LEAP = { nian: ['charge', 'butt'], human: [null, 'throw', 'rocket_warn'] }, LEAPS = ['charge', 'butt', 'charge_end', 'throw', 'rocket_warn', 'rocket'];
/** 沖天炮飛幾公尺會碰到年獸，碰不到就是無限遠。只給畫面用，有沒有打中由房主決定 */
const meets = (q, actors) => { let m = 1e9; for (const n of actors) if (n.role === 'nian' && n.act !== 'dead') { const x = n.x - q.x, z = n.z - q.z, s = Math.sin(q.yaw), c = Math.cos(q.yaw), f = x * s + z * c, w = Math.abs(x * c - z * s), r = (n.act === 'puff' ? NIAN.puff.r : NIAN.r) * scaleOf(n) + HUMAN.rocket.r * bigOf(q); if (f > 0 && w < r) m = Math.min(m, Math.max(0, f - Math.sqrt(r * r - w * w))); } return m; };
/** 還沒推完的位移 */
const rest = a => { const k = a && a.pushT > 0 ? a.pushT / NIAN.push.time * NIAN.push.dist : 0; return { x: k ? Math.sin(a.pushYaw) * k : 0, z: k ? Math.cos(a.pushYaw) * k : 0 }; };
const mixPos = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: Math.max(0, p.y + (q.y - p.y) * k), z: p.z + (q.z - p.z) * k, yaw: wrap(p.yaw + wrap(q.yaw - p.yaw) * Math.min(1, k)) });
const slim = e => { const o = {}; for (const k in e) o[k] = typeof e[k] === 'number' ? Math.round(e[k] * 1000) / 1000 : e[k]; return o; };
/** 鞭炮落點：要是數字，而且在場內 */
const okSpot = (x, z) => num(x, -ARENA.half, ARENA.half) && num(z, -ARENA.half, ARENA.half);
/** 房主送來的房間資料，基本形狀要對 */
const okRoom = (r, mt) => !!r && typeof r === 'object' && Number.isInteger(r.rev) && Number.isInteger(r.epoch) && Number.isInteger(r.hostId) && Number.isInteger(r.round) && (mt ? r.match === true && r.players?.length <= MATCH.need : !r.match && okCode(r.code)) && ['lobby', 'countdown', 'play', 'result'].includes(r.phase) && r.pick && Array.isArray(r.pick.ids) && Array.isArray(r.gone) && Array.isArray(r.ban) && Array.isArray(r.last) && Array.isArray(r.players) && r.players.length <= GAME.maxPlayers * 2 && r.players.filter(p => p && !p.bot).length <= GAME.maxPlayers && r.players.every(p => p && Number.isInteger(p.id) && typeof p.name === 'string' && p.name.length <= 40 && typeof p.base === 'string' && p.base.length <= 40 && typeof p.auto === 'boolean' && ['nian', 'human', 'spectator'].includes(p.role) && Number.isInteger(p.skin) && num(p.score, 0, 200) && typeof p.h === 'string' && (p.a === '' || okAddr(p.a)));
