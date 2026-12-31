// 進入點：把 session（遊戲與連線）、view（3D）、hud、ui、輸入、聲音接起來。
import { VERSION, HUMAN, GIFT, GAME, ARENA, MATCH, LOCK } from './config.js';
import { landing, twins } from './sim.js';
import { createSession, loadName, saveName, blankName, codeFromUrl, myRoom, linkFor, cleanName, okCode, loadSkin, saveSkin } from './session.js';
import { shoot } from './skins.js';
import { View } from './view.js';
import { Hud, BUFF } from './hud.js';
import { Device } from './device.js';
import { Ui } from './ui.js';
import { rage } from './gift.js';
import { Guide } from './guide.js';
import { Input, AIM_R } from './input.js';
import * as snd from './sound.js';
import { offlineTransport, hex } from './net.js';

const q = new URLSearchParams(location.search), $ = i => document.getElementById(i), T = window.SHEEP_TEST || null;
const view = new View($('gl')), hud = new Hud(); let face = 0, s = null, frame = null, mig = null, mode = 'home', roleTip = 0, fireT = 0, seq = 0, lastMine = null, ready = false, skin = loadSkin(), agreed = false; const secret = hex(16); try { agreed = localStorage.getItem('sheepMatchOk') === '1'; } catch { }
const room = () => s?.room || null, meP = () => room()?.players.find(p => p.id === s.me), nameOf = id => room()?.players.find(p => p.id === id)?.name || (frame === menu ? '' : '玩家'), skinOf = id => frame === menu ? id : room()?.players.find(p => p.id === id)?.skin || 0;

/* 首頁與等待室的展示角色 */
const man = (id, role, x, z, yaw) => ({ id, role, x, y: 0, z, yaw, vx: 0, vz: 0, hp: 1, hpMax: 1, cd: [0, 0, 0], cdMax: [1, 1, 1], act: 'idle', actT: 0, inv: 0 });
const menu = { phase: null, timeLeft: 60, shots: [], warns: [], wools: [], gifts: [], actors: [man(9, 'nian', 0, 4.4, .12), man(0, 'human', -1.75, 5.5, .3), man(1, 'human', 1.75, 5.5, -.3), man(2, 'human', -2.75, 4.4, .5), man(3, 'human', 2.75, 4.4, -.5)] };

/** 自動重試時的說明 */
const TRYING = { unreachable: '房主還沒回應，可能切到別的 App 了。請他打開遊戲畫面，這裡會自動再試，最久 1 分鐘。', nobody: '還找不到這個房間。請房主打開遊戲畫面，這裡會自動再試。', nat: '找到房主了，但網路還連不起來，正在再試一次，最久再 15 秒。', signal: '媒合服務還沒回應，正在再試。' };
/** 網站上有沒有更新的連線版本；查不到就當沒有 */
async function newer() { try { const t = await (await fetch('js/config.js?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout?.(6000) })).text(), v = +/VERSION = '(\d+)'/.exec(t)?.[1]; return v > +VERSION ? v : 0; } catch { return 0; } }
/** 這一版已經自動換過，但還是拿到舊檔 */
const tried = v => { try { return sessionStorage.getItem('sheepUpdate') === '' + v; } catch { return true; } };
/** 換成新版。單純重新整理最多 10 分鐘內還會拿到瀏覽器存的舊檔，所以先把程式檔重抓一次。同一版只自動換一次，才不會一直重載 */
async function update(v, code) {
  const no = () => { ui.busy(null); ui.err('遊戲有新版本，請關掉這個分頁，過幾分鐘再打開'); }; try { if (tried(v)) return no(); sessionStorage.setItem('sheepUpdate', v); } catch { return no(); }
  ui.busy('正在換成新版', null, false, '換好之後，請再按一次。'); const l = new Set([location.pathname, ...performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin) && /\.(js|css)$/.test(u))]); await Promise.race([Promise.all([...l].map(u => fetch(u, { cache: 'reload' }).catch(() => { }))), new Promise(r => setTimeout(r, 15000))]);   /* 這個畫面不能取消，所以不能無限等 */ if (code) location.replace(location.pathname + '?room=' + code); else location.reload();
}

/** 連線失敗的代碼，截圖就能判斷原因：原因-候選種類與狀態（見 net.js 的 sketch）-花了幾秒-裝置和瀏覽器-版本。沒有位址，也沒有名字 */
const tag = (e, t0) => { const u = navigator.userAgent, os = /iPhone|iPad|iPod/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'I' : /Android/.test(u) ? 'A' : 'D', b = /\bLine\//i.test(u) ? 'L' : /FBAN|FBAV|FB_IAB|Instagram/.test(u) ? 'F' : /CriOS|Chrome\//.test(u) ? 'C' : /FxiOS|Firefox\//.test(u) ? 'X' : /Safari\//.test(u) ? 'S' : 'O'; return [e.code || 'error', e.diag, t0 && Math.round((Date.now() - t0) / 1000) + 's', os + b, 'v' + VERSION].filter(Boolean).join('-'); };
/** 失敗說明。在 LINE、FB、IG 裡面打開又連不起來時，多給一個可以試的方法；沒有證據說一定是它害的，所以只說「也可以」 */
const why = e => { const m = /\b(Line)\/|FBAN|FBAV|FB_IAB|(Instagram)/i.exec(navigator.userAgent); return (e.code ? e.message : '連線失敗，請再試一次') + (m && ['nat', 'lan', 'block', 'unreachable', 'signal', 'unsupported', 'lib'].includes(e.code) ? `。你是在 ${m[1] ? 'LINE' : m[2] ? 'IG' : 'FB'} 裡打開的，也可以改用 Safari 或 Chrome 開同一個連結` : ''); };
const act = {
  tag,
  click() { snd.unlock(); snd.play('click'); }, mute() { snd.unlock(); snd.setMuted(!snd.isMuted()); return snd.isMuted(); },
  /** 沒填回傳 ''（房主會自動取名）；太長回傳 null */
  name(v) { const n = saveName(v) || (blankName(v) ? '' : null); if (n === null) { ui.err('名字最多 8 個字'); $('name').focus(); return null; } $('name').value = n; return n; },
  host(v) { const n = this.name(v); if (n !== null) this.enter(n, x => x.host(), '正在開房間'); },
  join(v, c) { const n = this.name(v); if (n === null) return; if (!okCode(c)) { ui.err('房號是 6 位數字'); return; } this.enter(n, x => x.join(c, { patient: c === ui.linkCode }), '正在加入房間 ' + c, false, c); },
  async enter(name, go, text, offline = false, code = null) {
    const my = ++seq, t0 = Date.now(); ui.err(''); ui.busy(text, null, true); this.drop(); if (s) s.leave(); const x = this.pend = make(name, offline); x.on('trying', e => { if (my === seq) ui.busy(text, null, true, TRYING[e.why]); });
    if (!offline) newer().then(v => { if (v && !tried(v) /* 換過還是舊的就照樣連，和一樣是舊版的朋友還能玩；不同版會另外說明 */ && my === seq && (this.pend === x || (s === x && x.isHost && room().players.length < 2))) { this.cancel(); s?.leave(); update(v, code); } });
    try { await go(x); if (my !== seq) { x.leave(); return; } this.pend = null; s = x; mig = null; ui.busy(null); if (!offline) try { history.replaceState(null, '', linkFor(x.code).replace(location.origin, '') + (q.has('debug') ? '&debug' : '')); } catch { } phase(room().phase); refresh(); teach(); }
    catch (e) { if (my !== seq) return; this.pend = null; ui.busy(null); ui.err(why(e), tag(e, t0)); if (e.code === 'version') newer().then(v => { if (my === seq) v ? update(v, code) : ui.err('房主的遊戲版本比較舊，請房主重新整理網頁再開房間', tag(e, t0)); }); if (e.code === undefined) console.error(e); }
  },
  /** 選造型：記在這台裝置，連線中就告訴大家 */
  skin(v) { if (s && room() && s.setSkin(v) === false) return; if (s) s.skin = v; skin = v; saveSkin(v); ui.skin(v); },
  /** 自由配對：第一次先看提醒，同意才連線。名字不會交給配對的房間 */
  match() {
    if (!agreed) return ui.consent(true); seq++; ui.err(''); saveName($('name').value); this.drop(); if (s) s.leave(); this.clearLink(); const x = s = make('', false, true); mig = null; x.since0 = Date.now(); seeking(); newer().then(v => { if (v && s === x && !(room()?.players.length > 1)) { x.leave(); update(v); } });   // 新舊版本配不到，也不會有任何提示，所以自己先查
    x.match().catch(e => { if (s !== x) return; s = null; home(); ui.err(why(e), tag(e, x.since0)); if (!e.code) console.error(e); });
  },
  agreed: () => agreed, agree() { if (agreed) return; agreed = true; try { localStorage.setItem('sheepMatchOk', '1'); } catch { } this.match(); }, matching: () => !!s?.mt, waiting: () => !!s?.mt && room()?.phase === 'lobby',
  /** 等太久，改玩別的 */
  instead(to) { s?.leave(); if (to === 'solo') this.soloMenu($('name').value); else this.host($('name').value); },
  /** 電腦模式：先選設定，按開始才建立離線房 */
  soloMenu(v) { if (this.name(v) !== null) soloScreen(); }, home() { home(); }, offline: () => !!s?.offline,
  solo(o) { const n = this.name($('name').value); if (n !== null) this.enter(n, x => x.solo(o), '準備中', true); else home(); },
  bots(d) { const r = room(); if (s?.isHost && r) s.setBots(Math.max(0, r.players.filter(p => p.bot).length + d)); },
  /** 正在連的那一個馬上停掉，不然會在背景連上，房主那邊多出一個人 */
  drop() { const x = this.pend; this.pend = null; x?.leave(); }, cancel() { seq++; this.drop(); ui.busy(null); }, clearLink() { const u = new URLSearchParams(location.search); u.delete('room'); u.delete('openExternalBrowser'); try { history.replaceState(null, '', location.pathname + (u.size ? '?' + u : '')); } catch { } },
  volunteer() { s?.setVolunteer(!meP()?.volunteer); }, start() { s?.start(); }, restart() { s?.restart(); }, toLobby() { if (s?.mt) s.leave(); else if (s?.offline) { s.leave(); soloScreen(); } else s?.toLobby(); }, kick(id) { s?.kick(id); }, pick(o) { if (s?.isHost) s.setPick(o); },
  toggle(id) { const p = room().pick, l = p.ids.includes(id) ? p.ids.filter(i => i !== id) : [...p.ids, id]; if (l.length > GAME.maxNian) return ui.toast(`最多指定 ${GAME.maxNian} 隻年獸`); s.setPick({ mode: 'manual', ids: l }); },
  /** 畫面一換，連點的第二下會按到首頁的按鈕，所以先擋一下 */
  leave() { if (!s) return; s.leave(); guide.shield(300); },
};
const guide = new Guide(act, () => briefClosed()); for (const i of ['bguide', 'mguide']) $(i).addEventListener('click', () => { act.click(); guide.show(); $('match').inert = true; }); { const f = guide.hide; guide.hide = function () { f.call(this); $('match').inert = false; }; }
/** 朋友加入後自動跳一次玩法；同一間房只跳一次，重新整理也不再跳。房主不跳，因為要給人掃 QR Code */
function teach() { const r = room(); if (!r || s.isHost || s.offline || s.mt) return; const k = 'sheep-taught-' + r.code; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { if (teach.last === r.code) return; } teach.last = r.code; if (r.phase === 'lobby') guide.show(); }
const ui = new Ui(act), device = new Device(view, d => ui.device(d)); ui.mute(snd.isMuted());
const input = new Input({ zone: $('zone'), stick: $('stick'), knob: $('knob'), look: $('look'), onLook: px => { if (lock) { const t = performance.now(); if (t - lookAt > 400) lookSum = 0; lookAt = t; lookSum += px; if (Math.abs(lookSum) < LOCK.drag) return; unlock(); /* 自己滑畫面轉視角就解除；手指只是碰一下不算 */ } view.spin(px); }, buttons: hud.btn, onSkill: i => { snd.unlock(); if (mig || !s) return; const a = frame?.actors.find(a => a.id === s.me), ok = a && a.cd[i] <= .2 && ['idle', 'run', 'throw', 'puff', 'dash'].includes(a.act), y = lockYaw(a); sendInput(); if (y !== null) { s.input({ ...s.in, yaw: y }); s.skill(i, y); if (ok) face = y; /* 鎖定中：招式朝被鎖的人放，不是朝八個方向裡的那一格 */ } else s.skill(i); hud.press(i, ok); if (ok) navigator.vibrate?.(12); else if (a?.act !== 'stun') { snd.play('no', .5); hud.deny(i); } }, aim: {
  uses: i => i > 0 && meP()?.role === 'human',
  start: i => { snd.unlock(); const a = mine_(), ok = canAim(a) && a.cd[i] <= .2; if (!ok) { snd.play('no', .5); hud.deny(i); if (a?.cd[i] > .2 && room()?.phase === 'play') hud.say('冷卻中'); } return ok; },
  show: A => { hud.aim(A); if (!A) view.fx.aim(null); }, inCancel: (x, y) => hud.inCancel(x, y),
  /** 鍵盤移動鞭炮落點的起點：年獸現在的位置，換成拖曳量 */
  from: A => { if (A.i !== 1) return null; const g = view.at(s.me), t = aimSpot(A, g), a = view.camYaw - Math.atan2(t.x - g.x, t.z - g.z), l = Math.hypot(t.x - g.x, t.z - g.z) / HUMAN.throw.max * AIM_R; return [Math.sin(a) * l, -Math.cos(a) * l]; },
  fire: A => { if (!canAim(mine_())) return; const t = A.i === 1 && A.drag ? aimSpot(A, view.at(s.me)) : null, y = A.i === 1 && !A.drag ? undefined : aimYaw(A); sendInput(); s.skill(A.i, y, t); if (y !== undefined) face = y; hud.press(A.i, true); navigator.vibrate?.(12); } } });
const mine_ = () => frame?.actors.find(a => a.id === s?.me), canAim = a => !!s && !!a && !mig && room()?.phase === 'play' && !['fly', 'down', 'dead', 'stun', 'rocket_warn', 'rocket'].includes(a.act);
/** 拖曳方向以鏡頭為準換成世界方向；沒拖就是面向 */
const aimYaw = A => A.drag ? view.camYaw - Math.atan2(A.dx, -A.dy) : (Math.hypot(input.x, input.y) > .05 ? face : mine_()?.yaw ?? face);

/** 鞭炮落點：拖曳的方向和距離（拖滿就是最遠）；沒拖就是最近的活年獸 */
function aimSpot(A, g) { if (A.drag) { const y = aimYaw(A), d = HUMAN.throw.max * Math.min(1, Math.hypot(A.dx, A.dy) / AIM_R); return landing(g, g.x + Math.sin(y) * d, g.z + Math.cos(y) * d); } let b = g, m = 1e9; for (const n of frame.actors) if (n.role === 'nian' && n.act !== 'dead') { const d = Math.hypot(n.x - g.x, n.z - g.z); if (d < m) { m = d; b = n; } } return { x: b.x, z: b.z }; }

/** 瞄準要畫的東西：三連發畫三個（中間、左右各偏 30 度），大顆炮畫兩倍大；算法和 sim.js 發射時一樣 */
function aims(A, g, a) {
  const big = a?.buff === 'huge' ? GIFT.huge : 1, L = a?.buff === 'triple' ? [0, -GIFT.spread, GIFT.spread] : [0], b = { x: g.x, z: g.z, off: A.out }, H = ARENA.half, lim = v => Math.max(-H, Math.min(H, v)); if (A.i !== 1) { const y = aimYaw(A); return L.map(o => ({ ...b, yaw: y + o, len: HUMAN.rocket.range, width: HUMAN.rocket.width * big })); }
  const t = aimSpot(A, g), dx = t.x - g.x, dz = t.z - g.z; return L.map(o => ({ ...b, r: HUMAN.throw.r * big, to: o ? { x: lim(g.x + dx * Math.cos(o) + dz * Math.sin(o)), z: lim(g.z + dz * Math.cos(o) - dx * Math.sin(o)) } : t }));
}
function make(name, offline, match) {
  const o = { name, skin }; if (match) Object.assign(o, { match, secret, slotPrefix: T?.slotPrefix }); if (offline) o.offline = true; else if (T?.transport) o.transport = T.transport; else if (q.has('bots')) { o.transport = offlineTransport(); o.bots = Math.min(GAME.maxPlayers - 1, +q.get('bots') || 3); }
  const x = createSession(o), mine = f => (...a) => { if (s === x) f(...a); };
  x.on('change', mine(refresh)); x.on('phase', mine(phase)); x.on('event', mine(event)); x.on('migrate', mine(m => { mig = m.state === 'waiting' || m.state === 'chosen' ? m : null; ui.migrate(m, nameOf, x.me); input.enable(playing()); if (m.state === 'resumed' && m.newHostId) ui.toast(m.newHostId === x.me ? '你是新的房主' : '新房主：' + nameOf(m.newHostId)); }));
  x.on('seek', mine(seeking)); x.on('error', mine(e => ui.toast(e.msg || e.message || '發生錯誤'))); x.on('end', mine(e => { s = null; mig = null; ui.migrate(null); ui.ask(false); if (['left', 'kicked'].includes(e.why)) act.clearLink(); home(); if (e.why !== 'left') ui.err(e.msg, ['kicked', 'idle'].includes(e.why) ? '' : tag({ code: e.why })); })); return x;
}
const seated = () => !!s && !mig && ['countdown', 'play'].includes(room()?.phase) && ['human', 'nian'].includes(meP()?.role) && !(frame?.actors.find(a => a.id === s.me)?.act === 'dead');
/** 開場教學蓋著時不能操作 */
const playing = () => seated() && !guide.brief;
/** 按叉叉關掉開場說明：只收起卡片，倒數照走，數字改顯示在畫面中間 */
function briefClosed() { hud.count(guide.n ?? ''); const n = meP()?.role === 'nian'; hud.tip(n ? '你是年獸' : '你是一般人', n ? '撐過 60 秒，不要被炸到血量歸零' : '在 60 秒內用鞭炮和沖天炮炸倒年獸'); roleTip = 3.3; input.enable(playing()); }
function home() { mode = 'home'; ui.consent(false); guide.hide(); guide.end(); snd.music(true); view.fx.clear(); view.snap = true; view.shift(1, .7); hud.show(false); input.enable(false); document.body.dataset.at = 'home'; ui.screen('home'); ui.home(loadName(), codeFromUrl()); try { if (!codeFromUrl()) history.replaceState(null, '', location.pathname + (q.has('debug') || q.has('bots') ? location.search : '')); } catch { } }
/** 配對畫面：還在找房間（剛按下去，或換一間）或在等人 */
function seeking() { mode = 'match'; snd.music(true); view.fx.clear(); view.snap = true; view.shift(0, 0); hud.show(false); input.enable(false); document.body.dataset.at = 'match'; ui.screen('match'); waiting(); }
function waiting() { if (mode !== 'match' || !s) return; const r = room(), n = r ? r.players.filter(p => p.on).length : 0; ui.match(r, s.me, s.isHost, s.since ? Date.now() - s.since : 0, s.far); guide.status(r?.count > 0 ? `${r.count} 秒後開始` : r ? `目前 ${n}／${MATCH.need} 人` : '正在找人'); }
setInterval(waiting, 500);
/** 等配對時發了新版：新來的人都在新版的槽位，這裡會永遠等下去，所以沒人一起等時，每分鐘查一次 */
setInterval(() => { const x = s; if (mode !== 'match' || document.hidden || !x?.mt || room()?.players.length > 1 || Date.now() - (x.asked || x.since0) < (T?.check || 60000)) return; x.asked = Date.now(); newer().then(v => { if (v && s === x && !(room()?.players.length > 1)) { x.leave(); update(v); } }); }, 1000);
/** 電腦模式的設定畫面，背景和首頁一樣 */
function soloScreen() { home(); mode = 'solo'; document.body.dataset.at = 'solo'; ui.screen('solo'); ui.solo(); }
function phase(p) {
  if (p !== 'lobby') { guide.hide(); ui.consent(false); } if (p === 'countdown' && s.offline && ['nian', 'human'].includes(meP()?.role)) guide.start(meP().role); else guide.end();   // 房主一開始，玩法頁就自動關掉
  if (p === 'lobby' && s.mt) seeking();
  else if (p === 'lobby') { mode = 'lobby'; snd.music(true); view.fx.clear(); view.snap = true; view.shift(0, 0); hud.show(false); document.body.dataset.at = 'lobby'; ui.screen('lobby'); }
  else if (p === 'countdown' || p === 'play') {
    if (mode !== 'game') { mode = 'game'; hud.show(true); document.body.dataset.at = 'game'; ui.screen(null); } if (p === 'countdown') { view.fx.clear(); view.snap = true; view.shift(0, 0); lastMine = null; face = meP()?.role === 'nian' ? 0 : Math.PI; }
    const r = meP()?.role; hud.setRole(r); if (guide.brief) { hud.tip(); hud.count(''); roleTip = 0; } else if (p === 'countdown') { r === 'nian' ? hud.tip('你是年獸', '撐過 60 秒，不要被炸到血量歸零') : r === 'human' ? hud.tip('你是一般人', '在 60 秒內用鞭炮和沖天炮炸倒年獸') : hud.tip('旁觀中', '下一局就能上場'); roleTip = 3.3; } else { hud.count('開始！'); snd.play('go'); setTimeout(() => hud.count(''), 700); if (r === 'spectator') { hud.tip('旁觀中', '下一局就能上場'); roleTip = 1e9; } }
  } else if (p === 'result') { const win = room().result?.winner, r = meP()?.role; mode = 'result'; snd.music(true); hud.show(false); document.body.dataset.at = 'result'; ui.screen('result'); snd.play(r === win || r === 'spectator' ? 'win' : 'lose'); view.fx.finale(18, bang); fireT = 9; view.shift(1, 1); view.snap = true; const w = frame?.actors.find(b => b.id === s.me && b.role === win) || frame?.actors.find(b => b.role === win && b.act !== 'dead'); view.orbit = (w?.yaw || 0) - .35; }
  input.enable(playing()); refresh();
}
function refresh() { const r = room(); if (!r) return; if (s.mt && r.phase === 'lobby') return waiting(); if (r.phase === 'lobby') { const n = r.players.filter(p => p.on).length; guide.status(`目前 ${n} 人` + (s.isHost ? '' : '，等房主開始')); } if (r.phase === 'lobby') ui.lobby(r, s.me, s.isHost, typeof s.link === 'string' ? s.link : linkFor(r.code)); else if (r.phase === 'result') ui.result(r, s.me, s.isHost); }
const vol = e => { const p = view.look; return 1 / (1 + Math.hypot(e.x - p.x, e.z - p.z) * .09); }, bang = f => snd.play('firework', .5);
let boomAt = null;   // 最近一次爆炸，用來判斷年獸往哪邊退
function event(e) {
  const F = view.fx, me = s.me, v = vol(e), get = () => view.at(e.id);
  if (e.t === 'boom') { boomAt = e; F.tail(e); F.boom(e.x, e.y, e.z, e.r || 1.8); F.shake = Math.max(F.shake, Math.min(1, v * 1.2 - .3)); snd.play('boom', v); }
  else if (e.t === 'hit') { F.wool(e.x, 1.25, e.z); F.scraps(e.x, 1.3, e.z, 14, 4, 6); const o = view.actors.get(e.id), b = boomAt, l = b && Math.hypot(e.x - b.x, e.z - b.z), dx = l > .05 ? (e.x - b.x) / l : 0, dz = l > .05 ? (e.z - b.z) / l : 0, px = Number.isFinite(e.dx) ? e.dx : dx, pz = Number.isFinite(e.dz) ? e.dz : dz; o?.hit?.(px, pz); if (e.hp > 0) F.skid(e, px, pz, o?.k); snd.play('hit', v); if (e.id === me) { hud.flash(); hud.say(`被炸到了！剩 ${Math.max(0, e.hp)} 滴`); navigator.vibrate?.(90); F.shake = Math.min(F.shake, .55); } else if (e.by === me) hud.say('炸到年獸了！'); }
  else if (e.t === 'guard') { const o = view.actors.get(e.id); F.guard(o?.group.position.x ?? e.x, o?.group.position.z ?? e.z, o?.k); snd.play('guard', v); hud.tag(e.id, '沒傷到！', 1); if (e.id === me) hud.say('衝撞中，炸不到！'); else if (e.by === me) hud.say('牠在衝撞，炸不傷！'); }
  else if (e.t === 'dent') { const o = view.actors.get(e.id); F.dent(e.x, e.z, o?.k); o?.hit?.(); snd.play('dent', v); hud.tag(e.id, '再一下！', 1.5); if (e.id === me) { hud.say('擋住一下！', '再被炸一下才扣血'); navigator.vibrate?.(40); } else if (e.by === me) hud.say('打中了！', '變大的年獸要再炸一下'); }
  else if (e.t === 'knock') { F.hitStar(e.x, 1, e.z); snd.play('knock', v); if (e.id === me) { input.aimEnd(false); hud.flash(); hud.say(e.kind === 'reflect' ? '被彈回來的炮炸飛了！' : e.kind === 'butt' ? '被年獸頂飛了！' : e.kind === 'puff' ? '被毛球彈開了！' : '被年獸撞飛了！', e.cut >= 0 ? '招式被打斷！' : ''); navigator.vibrate?.(90); F.shake = 1; } else if (e.by === me) hud.say(e.kind === 'reflect' ? '反彈成功！' : e.kind === 'butt' ? '頂飛了！' : e.kind === 'puff' ? '彈開了！' : '撞飛了！'); }
  else if (e.t === 'reflect') { F.reflect(e.x, e.y, e.z); snd.play('reflect', v); } else if (e.t === 'puff') { F.reflect(e.x, .9, e.z); snd.play('puff', v); } else if (e.t === 'charge') { F.wind(get, true, view.actors.get(e.id)?.k); snd.play('charge', v); } else if (e.t === 'dash') { F.wind(get, false); snd.play('dash', v); }
  else if (e.t === 'butt') snd.play('butt', v);
  else if (e.t === 'stun') snd.play('stun', e.id === me ? .9 : v * .6);
  else if (e.t === 'giftdrop') snd.play('giftdrop', v); else if (e.t === 'gift') { F.gift(e.x, e.z); snd.play('gift', e.by === me ? 1 : v * .6); if (e.kind === 'rage') { rage.start(); snd.play('rage'); hud.say('狂暴模式！', `${GIFT.time.rage} 秒內技能沒有冷卻，年獸變澎除外`); navigator.vibrate?.(60); } else if (e.by === me) { hud.say(BUFF[e.kind]?.[1] || '拿到紅包！'); navigator.vibrate?.(30); } }
  else if (e.t === 'throw') snd.play('throw', v); else if (e.t === 'rocket') { F.rocketLaunch(e.x, e.z, e.yaw); snd.play('rocket', v); } else if (e.t === 'pickup') { F.P.glow.add(e.x, .6, e.z, { s0: .5, s1: 1.8, life: .35, color: '#ffb41e', vy: 1 }); if (e.by === me) { snd.play('pickup'); hud.say('撿到羊毛'); } } else if (e.t === 'dead') { F.boom(e.x, 1, e.z, 2.6); F.wool(e.x, 1.2, e.z); F.scraps(e.x, 1.5, e.z, 60, 6, 8); snd.play('dead', v); hud.say(e.id === me ? '你倒下了，改為旁觀' : `${nameOf(e.id)} 被炸倒了！`); if (e.id === me) input.enable(false); }
}
/** 年獸的鎖定：只改自己的視角和送出去的方向，房主和別人都不知道。lock＝{ id 被鎖的人 }；dir8＝鎖定中走路的方向（八個方向之一） */
let lock = null, dir8 = null, lookSum = 0, lookAt = 0; const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), standing = a => a.role === 'human' && !['fly', 'down', 'dead'].includes(a.act), farOf = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function unlock(say) { if (!lock) return; lock = null; dir8 = null; view.aimTo(null); view.fx?.mark(null); hud.locked(false); if (say) hud.say(say); }
/** 現在該鎖誰：原本那個還站著、沒離太遠就不換；他被打飛或躺著時有別人站著就換；太遠而且有別人明顯比較近也換；人不見了（離開）換最近的 */
function lockPick(a, id) { let b = null, m = 1e9; for (const h of frame.actors) if (standing(h)) { const d = farOf(a, h); if (d < m) { m = d; b = h; } } const t = frame.actors.find(h => h.id === id && h.role === 'human'); if (!t) return b; if (!standing(t)) return b || t; return b !== t && farOf(a, t) > LOCK.far && m < farOf(a, t) - LOCK.gap ? b : t; }
function toggleLock() { if (lock) return unlock(); const a = mine_(); if (!s || mig || !a || a.role !== 'nian' || a.act === 'dead' || !['countdown', 'play'].includes(room()?.phase)) return; const t = lockPick(a, null); if (!t) { hud.locked(false, true); snd.play('no', .5); hud.say('沒有人可以鎖定'); return; } lock = { id: t.id }; dir8 = null; lookSum = 0; hud.locked(true); snd.play('pickup', .5); navigator.vibrate?.(12); }
/** 每一格：換人、轉視角、畫腳下的準星。自己倒下、這一局結束、不再是年獸就解除 */
function lockStep(a, on) { if (!lock) return; if (!on || !a || a.role !== 'nian' || a.act === 'dead') return unlock(); const t = lockPick(a, lock.id); if (!t) return unlock('沒有人可以鎖定了'); lock.id = t.id; const g = view.at(t.id) || t; view.aimTo(farOf(a, t) > LOCK.near ? Math.atan2(t.x - a.x, t.z - a.z) : null); view.fx.mark({ x: g.x, z: g.z, r: 1.25 * (view.actors.get(t.id)?.k || 1) }); }
/** 鎖定中招式要朝哪裡放：被鎖的人的方向；沒鎖就是 null */
function lockYaw(a) { const t = lock && a && frame?.actors.find(h => h.id === lock.id); return t && farOf(a, t) > .05 ? Math.atan2(t.x - a.x, t.z - a.z) : null; }
hud.lockB.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); snd.unlock(); if (input.on) toggleLock(); }); addEventListener('keydown', e => { if (e.code === 'KeyH' && !e.repeat && input.on && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) toggleLock(); });
addEventListener('pagehide', () => unlock()); document.addEventListener('visibilitychange', () => { if (document.hidden) unlock(); });
/** 螢幕方向換成世界方向；沒推搖桿時維持原本面向。鎖定中方向固定成八個方向，偏離這一格超過半格再加一點才換（見 LOCK.slack） */
function sendInput() { const i = input.read(), l = Math.min(1, Math.hypot(i.x, i.y)), c = view.camYaw; let mx = 0, mz = 0; if (l > .05) { let a = c - Math.atan2(i.x, i.y); if (lock) { if (dir8 === null || Math.abs(wrapA(a - dir8)) > Math.PI / 8 + LOCK.slack) dir8 = Math.round(a / (Math.PI / 4)) * Math.PI / 4; a = dir8; } mx = Math.sin(a) * l; mz = Math.cos(a) * l; face = a; } else dir8 = null; s.input({ mx, mz, yaw: face }); }

let last = performance.now(), perfT = 0, sumMs = 0, nMs = 0, dustT = 0;
function loop(now) {
  requestAnimationFrame(loop); const ms = Math.max(0, now - last); last = now; if (document.hidden) return; const dt = Math.min(.05, ms / 1000); view.measure(ms); if (ms < 500) { sumMs += ms; nMs++; } if ((perfT += dt) > 1 && nMs) { perfT = 0; s?.reportPerf({ frameMs: sumMs / nMs }); sumMs = nMs = 0; }
  const r = room(), live = s && r && r.phase !== 'lobby'; if (live && !mig && seated()) sendInput(); const f = live ? s.frame(now) : null; if (s && !live) s.frame(now); const cut = !live && !!room() && room().phase !== 'lobby'; if (!s) mig = null;   // cut：配對滿了，就在這一格開局
  if (live && f.actors.length) frame = f; else if (!live) frame = menu; const a = live ? frame.actors.find(a => a.id === s.me) : null; if (a && a !== lastMine) { if (!lastMine || ['fly', 'down', 'charge', 'charge_end', 'dash', 'throw', 'rocket_warn', 'rocket'].includes(a.act)) face = !lastMine && a.role === 'nian' && a.act === 'idle' ? Math.atan2(-a.x, -a.z) : a.yaw; lastMine = a; }
  // 腳步與衝刺的揚塵
  if (live && (dustT -= dt) <= 0) { dustT = .07; for (const b of frame.actors) { const v = Math.hypot(b.vx, b.vz), P = view.fx.P; if (b.act === 'charge' || b.act === 'dash') for (let j = 0; j < (b.act === 'charge' ? 3 : 1); j++) { const u = j * .023, x = b.x - b.vx * u, z = b.z - b.vz * u; if (u > b.actT) break; /* 衝撞一次跨 3 公尺，中間也補上才連得起來 */ P.foot.add(x, .05, z, { s0: 1, s1: b.role === 'nian' ? 3.4 : 2, life: .5, vy: .3, ry: Math.random() * 6, color: '#ffe0c6' }); if (!j && b.act === 'charge' && b.buff === 'twin') for (const t of twins(b)) if (t.gap > .9) P.foot.add(t.x, .05, t.z, { s0: 1, s1: 3, life: .45, vy: .3, ry: Math.random() * 6, color: '#ffffff' }); if (b.act === 'charge') P.smoke.add(x, .3, z, { s0: .5, s1: 1.1, life: .4, ry: Math.random() * 6, color: '#fff0dc' }); } else if (v > 1.5 && b.act === 'run' && Math.random() < .22) P.foot.add(b.x, .03, b.z, { s0: .5, s1: 1.1, life: .35, ry: Math.random() * 6, color: '#f0cdb0' }); } }
  lockStep(a, live && !mig && r.phase !== 'result'); const win = r?.result?.winner, watch = a && a.act !== 'dead' && r.phase !== 'result', best = win && frame.actors.find(b => b.id === s.me && b.role === win) || win && frame.actors.find(b => b.role === win && b.act !== 'dead') || a; if (input.aim) { input.aimKeys(dt); if (!canAim(a)) input.aimEnd(false); } view.update(mig ? 0 : dt, frame, { me: r?.phase === 'result' ? best?.id : s?.me, skinOf, mode: !live ? 'menu' : r.phase === 'result' ? 'result' : watch ? 'follow' : 'watch', mood: r?.phase === 'result' ? b => ['dead', 'fly', 'down'].includes(b.act) ? null : b.role === win ? 'cheer' : 'sad' : null }); if (cut) view.snap = true;
  if (input.aim) { const g = view.at(s.me); if (g) view.fx.aim(aims(input.aim, g, a)); }
  if (live && r.phase !== 'result') { hud.update(f, s.me, nameOf); if (r.phase === 'countdown' && f.pre > 0) { if ((guide.brief ? guide : hud).count('' + Math.ceil(f.pre))) snd.play('tick'); } if (mode === 'game' && r.phase === 'play') snd.music(true, !mig && f.timeLeft <= 10); if (roleTip > 0 && (roleTip -= dt) <= 0) hud.tip(); if (a?.act === 'dead' && input.on) input.enable(false); }
  if (mode === 'result' && (fireT -= dt) <= 0) { fireT = .9; view.fx.finale(1, bang); }
  device.step(dt, !live && !input.on && $('busy').hidden && ['home', 'solo', 'lobby'].includes(mode)); snd.sky(view); hud.names(view, live ? frame.actors : [], s?.me, nameOf); view.render();
}
window.sheepUp?.();   // 程式檔都接起來了，index.html 不用再重抓
document.addEventListener('pointerdown', () => snd.unlock(), { passive: true });
(async () => {
  ui.busy('載入中', 0); try { await view.load(p => ui.busy('載入中', p)); } catch (e) { console.error(e); ui.busy('載入失敗，請重新整理網頁', null); return; }
  shoot(view); ui.skins(skin); if (q.has('q')) { view.lock = true; view.setLevel(+q.get('q') || 0); } frame = menu; ui.busy(null); home(); newer().then(v => { if (v && !s && !act.pend && mode === 'home') update(v, codeFromUrl()); }); if (myRoom(codeFromUrl())) act.join($('name').value, codeFromUrl());   /* 房主切去傳連結，分頁被手機收掉又重新載入：直接用原房號開回來，不用再按一次，朋友才不會一直等 */ ready = true; last = performance.now(); requestAnimationFrame(loop);
})();
if (q.has('debug')) window.sheep = { view, hud, ui, act, input, get lock() { return lock; }, get dir8() { return dir8; }, toggleLock, get s() { return s; }, get frame() { return frame; }, get ready() { return ready; }, menu, cleanName, device, guide };
