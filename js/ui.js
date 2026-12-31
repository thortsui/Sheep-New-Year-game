// 選單畫面：首頁、等待室、結算、換房主、各種提示。只負責 DOM，動作交給 main.js 的 act。
import { drawQR } from './qr.js';
import { GAME, BOT, MATCH, suggestNian } from './config.js';
import { picker, face, SKIN_NAME } from './skins.js';
import { grade } from './device.js';
import { natWhy } from './net.js';

const $ = i => document.getElementById(i), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const S = d => `<svg viewBox="0 0 24 24" fill="none" stroke="#ffe2b0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = { on: S('<path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11"/>'), off: S('<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>'), full: S('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), exit: S('<path d="M10 4H5v16h5M14 8l5 4-5 4M19 12H9"/>') };
/** 房號：全形轉半形，去掉空白、橫線等其他字（從聊天貼上時常有） */
const digits = v => v.normalize('NFKC').replace(/\D/g, '').slice(0, 6);
export class Ui {
  constructor(act) {
    this.act = act; this.qr = ''; this.room = null; const on = (i, f) => $(i).addEventListener('click', () => { act.click(); f(); });
    const nm = () => $('name').value, go = () => { if (!$('hlink').hidden) act.join(nm(), this.linkCode); };
    $('hform').addEventListener('submit', e => { e.preventDefault(); document.activeElement?.blur(); go(); }); on('bhost', () => act.host(nm())); on('bjoin', () => act.join(nm(), digits($('code').value))); on('bother', () => { this.linkCode = null; $('hlink').hidden = true; $('hnew').hidden = false; act.clearLink(); });
    $('name').addEventListener('input', () => this.err('')); const fix = e => { if (e.isComposing) return; const t = e.target, v = digits(t.value); if (t.value !== v) t.value = v; }; $('code').addEventListener('input', fix); $('code').addEventListener('compositionend', fix); $('code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); act.join(nm(), digits(e.target.value)); } });
    on('bvol', () => act.volunteer()); on('bstart', () => act.start()); on('bexit', () => this.ask(true)); on('bagain', () => act.restart()); on('bback', () => act.toLobby()); on('bcancel', () => act.cancel()); on('ano', () => this.ask(false)); on('ayes', () => { this.ask(false); act.leave(); }); on('bmenu', () => this.ask(true)); on('bmatch', () => act.match()); on('mcancel', () => act.leave()); on('mleave', () => act.leave()); on('msafe', () => this.consent(true)); on('mpc', () => act.instead('solo')); on('mroom', () => act.instead('host')); on('cono', () => this.consent(false)); on('cook', () => { this.consent(false); act.agree(); }); on('bcopy', () => this.copy());
    for (const b of $('modes').children) b.addEventListener('click', () => { act.click(); act.pick({ mode: b.dataset.m }); }); this.nians('counts', () => this.kn, n => act.pick({ count: n }));
    this.so = { role: 'human', bots: BOT.solo, count: null }; on('bsolo', () => act.soloMenu(nm())); on('sback', () => act.home()); on('sstart', () => act.solo({ ...this.so }));
    for (const b of $('sroles').children) b.addEventListener('click', () => { act.click(); this.so.role = b.dataset.r; this.solo(); }); this.nians('scounts', () => this.sn, n => { this.so.count = n; this.solo(); });
    const step = (i, f) => { on(i, f); this.hold($(i), f); }; step('sminus', () => { this.so.bots--; this.solo(); }); step('splus', () => { this.so.bots++; this.solo(); }); step('nminus', () => act.bots(-1)); step('nplus', () => act.bots(1));
    $('bmenu').innerHTML = I.exit; $('bfull').innerHTML = I.full; $('bmute').addEventListener('click', () => this.mute(act.mute())); $('bfull').hidden = !document.fullscreenEnabled; $('bfull').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => { }); });
  }
  /** 年獸數量：「自動」加上加減鈕。now()＝現在幾隻，set(n)＝改成幾隻，null 是自動 */
  nians(id, now, set) { const [a, st] = $(id).children, [l, , m] = st.children, on = (b, f) => { b.addEventListener('click', () => { this.act.click(); f(); }); if (b !== a) this.hold(b, f); }; on(a, () => set(null)); on(l, () => set(now() - 1)); on(m, () => set(now() + 1)); }
  /** n＝幾隻、auto＝是不是自動、top＝最多幾隻、lock＝不能改 */
  showNians(id, n, auto, top, lock) { const [a, st] = $(id).children, [l, b, m] = st.children; a.classList.toggle('on', auto); a.setAttribute('aria-pressed', auto); a.disabled = lock; b.textContent = n; l.disabled = lock || n <= 1; m.disabled = lock || n >= top; }
  /** 加減鈕按住會連續加減（最多 30 人，一下一下按太久）。放開、滑出去、切到背景都會停 */
  hold(b, f) {
    let t = 0, ran = false; const stop = () => { clearTimeout(t); t = 0; }, go = () => { if (b.disabled || !b.offsetWidth) return stop(); ran = true; f(); t = setTimeout(go, 110); };
    b.addEventListener('pointerdown', () => { stop(); ran = false; t = setTimeout(go, 450); }); for (const n of ['pointerup', 'pointercancel', 'blur', 'pagehide']) addEventListener(n, stop); b.addEventListener('pointerleave', stop); document.addEventListener('visibilitychange', stop); addEventListener('touchend', e => { if (!e.touches.length) stop(); }, { passive: true });
    b.addEventListener('click', e => { if (ran) { ran = false; e.stopImmediatePropagation(); } }, true);
  }
  /** 這台裝置建議幾人：只提醒，不擋人。d＝device.js 的結果，null＝還沒量好 */
  device(d) { this.dev = d; if (!$('solo').hidden) this.advice('sdev', this.so.bots + 1); if (!$('lobby').hidden) this.advice('ldev', this.all || 1); }
  /** 兩段字，放不下時只在中間換行 */
  pair(a, b) { const e = el('span', 'pair'); e.append(el('i', '', a), el('i', '', b)); return e; }
  advice(id, all) {
    const e = $(id), w = id === 'sdev' ? '裝置' : '', n = this.dev?.n, over = n > 0 && all > n; e.classList.toggle('over', over); if (!this.dev) { e.textContent = w + '效能檢測中…'; return; } if (!n) { e.textContent = w + '效能測不出來，會卡就減少人數'; return; }
    e.replaceChildren(el('b', 'g' + grade(n), grade(n)), this.pair(`${w}效能${grade(n) === '中' ? '中等' : grade(n)}，`, n >= GAME.maxPlayers ? `${n} 人也可以` : `建議 ${n} 人以下`));
  }
  /** 選造型的三個地方，等模型載入、拍好圖才做 */
  skins(v) { this.sk = ['sskin', 'lskin', 'mskin'].map(i => picker($(i), v => { this.act.click(); this.act.skin(v); })); this.skin(v); }
  skin(v) { for (const f of this.sk || []) f(v); $('lsk').textContent = SKIN_NAME[v] || '自動'; }
  /** 配對前的提醒。read＝已經同意過，只是再看一次 */
  consent(on, read = this.act.agreed()) { $('consent').hidden = !on; $('match').inert = $('home').inert = on; if (!on) return; $('cono').hidden = read; $('cook').textContent = read ? '知道了' : '同意並配對'; $(read ? 'cook' : 'cono').focus({ preventScroll: true }); }
  /** 配對等待。r 是 null 代表還在找；wait＝已經等了幾毫秒；far＝有別間在等人，但網路連不過去（same＝同一個網路、diag＝代碼） */
  match(r, me, isHost, wait, far) {
    const on = r ? r.players.filter(p => p.on).length : 0, w = Math.floor(wait / 1000), full = r?.count > 0; $('mnum').replaceChildren(...(full ? [el('b', '', r.count), ' 秒後開始'] : r ? [el('b', '', `${on}／${MATCH.need}`), ' 人'] : ['正在找人…']));
    $('mstat').textContent = full ? '人到齊了，準備開打！' : `已等 ${w < 60 ? w + ' 秒' : Math.floor(w / 60) + ' 分 ' + w % 60 + ' 秒'}，滿 ${MATCH.need} 人自動開始`; const alone = far && on < 2; $('mslow').hidden = full || wait < (alone ? 12000 : MATCH.slow); $('mwhy').textContent = alone ? (far.same ? '有人在等，但你們的裝置之間連不起來。換成 Wi-Fi 或行動網路再配對，或先玩別的。' : '有人在等，但你們的網路連不起來。可以換成 Wi-Fi 或行動網路再配對，或先玩別的。') + `（代碼 ${this.act.tag({ code: natWhy(far), diag: far.diag })}）` : '現在人比較少，要不要先玩別的？';
    const sig = JSON.stringify([r?.players.map(p => [p.id, p.name, p.on, p.own, p.skin]), me, isHost]); if (sig === this.msig) return; this.msig = sig;
    $('mlist').replaceChildren(...Array.from({ length: MATCH.need }, (_, i) => { const p = r?.players[i], li = el('li', p ? p.id === me ? 'me' : p.on ? '' : 'off' : 'none'); if (!p) { li.append(el('span', '', '等人中')); return li; } li.append(face(p.own ? p.skin : null), el('span', '', p.name)); if (p.id === me) li.append(el('em', '', '你')); if (isHost && p.id !== me) { const b = el('button', 'x', '✕'); b.type = 'button'; b.setAttribute('aria-label', '請離 ' + p.name); b.addEventListener('click', () => this.act.kick(p.id)); li.append(b); } return li; }));
  }
  mute(v) { $('bmute').innerHTML = v ? I.off : I.on; $('bmute').setAttribute('aria-label', v ? '打開聲音' : '靜音'); }
  screen(n) { for (const i of ['home', 'solo', 'lobby', 'match', 'result']) $(i).hidden = i !== n; const to = n === 'lobby' ? $('qr').parentNode : document.body; if ($('tools').parentNode !== to) to.append($('tools')); /* 直式等待室會捲動，靜音鈕要跟著卡片走 */ $('bmenu').hidden = n !== null; if (n !== 'home') $('herr').textContent = ''; }
  home(name, code) { if (name && !$('name').value) $('name').value = name; this.linkCode = code || null; $('lcode').textContent = code || ''; $('hlink').hidden = !code; $('hnew').hidden = !!code; }
  /** 電腦模式的設定：想當誰、幾個 NPC、幾隻年獸 */
  solo() {
    const o = this.so; o.bots = Math.max(1, Math.min(GAME.maxPlayers - 1, o.bots)); const all = o.bots + 1, top = Math.min(GAME.maxNian, o.bots); if (o.count) o.count = Math.max(1, Math.min(top, o.count)); const n = this.sn = Math.min(o.count || suggestNian(all), top); this.showNians('scounts', n, !o.count, top, false);
    for (const b of $('sroles').children) { const v = b.dataset.r === o.role; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); }
    $('snum').textContent = o.bots; $('sminus').disabled = o.bots <= 1; $('splus').disabled = all >= GAME.maxPlayers; this.advice('sdev', all);
    $('stip').textContent = `${n} 隻年獸對 ${all - n} 個一般人。` + (o.role === 'nian' ? n > 1 ? `你和 ${n - 1} 個 NPC 當年獸。` : '你是年獸，其他都是 NPC。' : o.role === 'human' ? '年獸由 NPC 當。' : '每一局重新抽誰當年獸。');
  }
  /** tag＝給玩家截圖回報的代碼 */
  err(t, tag) { $('herr').textContent = t || ''; if (t && tag) $('herr').append(el('small', '', '代碼 ' + tag)); if (t) $('herr').scrollIntoView({ block: 'nearest' }); /* 矮螢幕時說明在卡片最下面，要捲過去才看得到 */ }
  busy(t, p, cancel, sub) { $('busy').hidden = !t; if (t) { $('btext').textContent = t; $('bsub').textContent = sub || ''; $('bsub').hidden = !sub; $('bcancel').hidden = !cancel; const b = $('bbar'); b.parentNode.hidden = p == null; if (p != null) b.style.transform = `scaleX(${p})`; } }
  ask(v) { $('asktext').textContent = this.act.offline() || this.act.matching() ? '要離開這一局嗎？' : '要離開房間嗎？'; $('ask').hidden = !v; }
  /** 遊戲中排在上方那一欄裡（時間、血量下面），才不會蓋到別的提示 */
  toast(t) { const e = $('toast'), to = document.body.dataset.at === 'game' ? $('hud').querySelector('.top') : document.body; if (e.parentNode !== to) to.append(e); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), 2600); }
  async copy() { const t = this.link; let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = el('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch { } a.remove(); } if (!ok) return this.toast('複製失敗，請直接告訴朋友房號'); const b = $('bcopy'); b.textContent = '已複製！'; clearTimeout(this.ct); this.ct = setTimeout(() => b.textContent = '複製連結', 2000); }

  lobby(r, me, isHost, link) {
    this.link = link; if (this.qr !== link) { this.qr = link; drawQR($('qr'), link, { size: 720, dark: '#4a1008' }); $('rcode').textContent = r.code; }
    const k = r.pick, on = r.players.filter(p => p.on), mine = r.players.find(p => p.id === me), man = k.mode === 'manual'; $('pn').textContent = `${on.length}／${GAME.maxPlayers}`; const npc = r.players.filter(p => p.bot).length;
    $('npc').hidden = !isHost; $('nnum').textContent = npc; $('nminus').disabled = !npc; $('nplus').disabled = r.players.length >= GAME.maxPlayers; this.all = r.players.length; $('ldev').hidden = !isHost; if (isHost) this.advice('ldev', this.all);
    const sig = JSON.stringify([r.players.map(p => [p.id, p.name, p.on, p.volunteer, p.own, p.skin]), k, isHost, r.hostId, me]); if (sig === this.sig) return; this.sig = sig;
    $('plist').replaceChildren(...r.players.map(p => {
      const nian = man ? k.ids.includes(p.id) : k.mode === 'volunteer' && p.volunteer, li = el('li', [p.id === me && 'me', nian && 'nian', !p.on && 'off', p.bot && 'bot', man && isHost && 'tap'].filter(Boolean).join(' ')); if (!p.bot && p.own) li.append(face(p.skin)); li.append(el('span', '', p.name)); if (p.bot) li.append(el('em', 'npc', 'NPC')); if (p.id === r.hostId) li.append(el('em', '', '房主')); if (man && nian) li.append(el('em', 'v', '年獸')); else if (p.volunteer) li.append(el('em', 'v', '想當年獸')); if (!p.on) li.append(el('em', 'v', '斷線'));
      if (man && isHost) li.addEventListener('click', () => { this.act.click(); this.act.toggle(p.id); }); else if (isHost && p.id !== me) { const b = el('button', p.bot ? 'x' : '', p.bot ? '✕' : '請離'); b.type = 'button'; b.setAttribute('aria-label', '請離 ' + p.name); b.addEventListener('click', () => this.act.kick(p.id)); li.append(b); } return li;
    }));
    const b = $('bvol'); b.textContent = mine?.volunteer ? '取消當年獸' : '我要當年獸'; b.classList.toggle('on', !!mine?.volunteer); b.hidden = k.mode !== 'volunteer';
    for (const b of $('modes').children) { b.classList.toggle('on', b.dataset.m === k.mode); b.disabled = !isHost; } this.kn = man ? k.ids.length : k.count; this.showNians('counts', this.kn, !!k.auto && !man, Math.min(GAME.maxNian, Math.max(1, on.length - 1)), !isHost || man);
    const vol = on.filter(p => p.volunteer).length; let tip = '', ok = on.length >= GAME.minPlayers; if (!ok) tip = '至少要 2 人，請朋友掃碼或加 NPC。'; else if (k.mode === 'volunteer') { const fill = Math.min(npc, Math.max(0, k.count - vol)); ok = vol + fill >= k.count; tip = !ok ? `還差 ${k.count - vol - fill} 個人自願當年獸。` : fill ? (vol ? `${vol} 個人自願，另外 ${fill} 隻年獸由 NPC 當。` : `還沒有人自願，${fill} 隻年獸會由 NPC 當。`) : `有 ${vol} 個人想當年獸，會選出 ${k.count} 隻。`; } else if (k.mode === 'random') tip = `開始時隨機抽 ${k.count} 個人當年獸。`; else { ok = k.ids.length > 0 && k.ids.length < on.length; tip = isHost ? '點名字指定年獸，再點一次取消（最多 ' + GAME.maxNian + ' 個）。' : '房主正在指定年獸。'; }
    $('ptip').textContent = tip; const s = $('bstart'); s.textContent = isHost ? '開始遊戲' : '等房主開始'; s.disabled = !isHost || !ok;
  }
  result(r, me, isHost) {
    const R = r.result; if (!R) return; const win = R.winner, nian = win === 'nian', mine = r.players.find(p => p.id === me); $('rtitle').textContent = nian ? '年獸獲勝！' : '一般人獲勝！'; $('rsub').textContent = nian ? '年獸撐過了 60 秒' : '年獸全部被炸倒了';
    if (mine && mine.role !== 'spectator') $('rsub').textContent += mine.role === win ? '，你贏了' : '，再來一局';
    const rows = [...R.stats].sort((a, b) => (b.role === 'nian') - (a.role === 'nian') || b.hits - a.hits || b.knocks - a.knocks || b.wool - a.wool);
    $('rrows').replaceChildren(...rows.map(s => { const n = s.role === 'nian', t = el('tr', (n ? 'nian ' : '') + (s.id === me ? 'me' : '')), nm = el('td', '', s.name + (n ? '（年獸）' : '')); if (s.bot) nm.append(el('em', 'npc', 'NPC')); t.append(nm, el('td', '', n ? '－' : s.hits), el('td', '', n ? s.knocks : '－'), el('td', '', n ? '－' : s.wool)); return t; }));
    if (r.match) { const l = r.players.filter(p => p.on), n = l.filter(p => p.ready).length; $('rwait').textContent = mine?.ready ? `等其他人（${n}／${l.length} 人要再玩）` : `${n}／${l.length} 人要再玩。${MATCH.again / 1000} 秒內沒按會離開配對。`; $('bagain').textContent = mine?.ready ? '取消' : '再玩一局'; $('bback').hidden = false; $('bback').textContent = '離開'; return; }
    const on = r.players.filter(p => p.on && !p.bot && p.id !== r.hostId), rd = on.filter(p => p.ready).length; $('rwait').textContent = on.length ? isHost ? `${rd}／${on.length} 位玩家準備好了` : mine?.ready ? `準備好了（${rd}／${on.length}），等房主或其他人` : `按「重新開始」表示準備好（${rd}／${on.length}）` : ''; $('bagain').textContent = !isHost && mine?.ready ? '取消準備' : '重新開始'; $('bback').hidden = !isHost; $('bback').textContent = this.act.offline() ? '改設定' : '回等待室';
  }
  /** 換房主的暫停畫面 */
  migrate(m, nameOf, me) {
    const on = m && (m.state === 'waiting' || m.state === 'chosen'); $('migrate').hidden = !on; if (!on) return; this.ask(false); $('mleave').textContent = this.act.waiting() ? '取消配對' : '離開';   /* 可能接很久，要隨時能走 */ $('mleft').textContent = m.left > 0 ? m.left : '…'; const t = $('mtext'), gone = m.why === 'left' || m.why === 'hidden'; t.textContent = '';
    // 只有確定是房主離開才這樣寫；lost 也可能是自己斷線
    $('mhead').textContent = gone ? '房主離開，正在選擇新的房主' : m.why === 'moved' ? '正在換新的房主' : '房主離開或斷線，正在選擇新的房主';
    if (m.state === 'chosen') { t.append('新房主是 ', el('b', '', nameOf(m.newHostId)), m.newHostId === me ? '（你）' : ''); if (m.left <= 0) t.append(el('br'), '正在連線，請稍等…'); else t.append(el('br'), this.act.waiting() ? '馬上繼續等人' : '倒數結束後從剛才的進度繼續'); } else t.append(m.left <= 0 || m.late ? '還沒接上，再等一下…' : m.why === 'lost' ? '可能是房主離開了，也可能是你的網路斷了' : this.act.waiting() ? '配對會繼續，請稍等' : '遊戲暫停中，正在找手機效能最好的人');
  }
}
