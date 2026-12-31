// 遊戲中的介面：時間、年獸血量、技能鈕、提示、頭頂名字。名字一律用 textContent。
import { AIM_R } from './input.js';
import { GIFT, HUMAN } from './config.js';
import { rage } from './gift.js';
import { stunK } from './view_actors.js';
/** 紅包效果：短名（持續顯示）、拿到時的提示。reset、refresh 立刻生效，只提示一下 */
export const BUFF = { cool: ['冷卻減半', '冷卻減半！變澎除外'], reset: ['冷卻歸零', '技能好了！變澎除外'], big: ['變大', '變大了！碰到人就彈開'], small: ['縮小', '縮小了！跑得超快'], twin: ['叫人', '兩個分身來幫忙！'], refresh: ['冷卻刷新', '技能全部好了！'], triple: ['炮變三倍', '炮變三倍！'], huge: ['大顆炮', '炮變超大顆！'], rage: ['狂暴模式', '狂暴模式！'] };
const $ = i => document.getElementById(i); export const svg = d => `<svg viewBox="0 0 48 48" fill="none" stroke="#fff3d6" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  charge: '<path d="M4 16h10M2 24h9M4 32h10"/><path d="M20 12c9-5 21 1 21 12s-12 17-21 12"/><path d="M27 19c5-1 8 2 7 6s-6 5-8 2"/>', butt: '<path d="M24 42V20M15 28l9-9 9 9"/><path d="M8 20C6 10 13 5 19 8M40 20c2-10-5-15-11-12"/>', puff: '<path d="M14 35a8 8 0 0 1-3-15 9 9 0 0 1 14-9 9 9 0 0 1 13 9 8 8 0 0 1-3 15 9 9 0 0 1-11 3 9 9 0 0 1-10-3z"/><path d="M20 24c2-4 9-3 8 1s-6 3-5 0"/>',
  lock: '<circle cx="24" cy="24" r="11"/><path d="M24 5v9M24 34v9M5 24h9M34 24h9"/><circle cx="24" cy="24" r="2.5" fill="#fff3d6"/>',
  dash: '<path d="M10 12l12 12-12 12M24 12l12 12-12 12"/>', throw: '<rect x="15" y="19" width="17" height="22" rx="3" fill="#ffc861" stroke="#fff3d6" transform="rotate(14 24 30)"/><path d="M27 18c1-7 6-8 9-5M37 6v3M43 9l-3 2M43 16l-3-1"/>', rocket: '<path d="M34 6c5 1 7 3 8 8L26 30l-8-8z" fill="#ffc861"/><path d="M18 22l-7 2 5 5M26 30l-2 7-5-5M14 34L6 42"/>',
};
export const SKILL = { nian: [['charge', '衝撞'], ['butt', '頂'], ['puff', '變澎']], human: [['dash', '衝刺'], ['throw', '丟鞭炮'], ['rocket', '沖天炮']] };
export class Hud {
  constructor() { this.root = $('hud'); this.labels = new Map(); this.box = $('skills'); this.btn = [0, 1, 2].map(() => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<div></div><i></i><span></span><b></b>'; this.box.append(b); return b; });
    // 年獸的鎖定鈕：第四顆，比招式鈕小，只有年獸看得到
    { const b = this.lockB = document.createElement('button'); b.type = 'button'; b.id = 'lock'; b.hidden = true; b.innerHTML = svg(ICON.lock) + '<span>鎖定</span>'; b.setAttribute('aria-label', '鎖定'); b.setAttribute('aria-pressed', 'false'); this.box.append(b); }
    $('flash').style.background = 'radial-gradient(ellipse at center,transparent 45%,rgba(255,150,20,.8))'; this.kind = null; this.t = -1; this.cdT = ['', '', '']; this.foes = new Map(); this.cn = null; this.tags = new Map();
    // 狂暴模式：四周暖紅色的光（慢慢亮、慢慢暗，不閃）和上方的倒數；被打飛：畫面中間偏下的「幾秒後起身」
    const box = (id, css, to, html = '') => { const e = document.createElement('div'); e.id = id; e.style.cssText = css; e.innerHTML = html; to.append(e); return e; };
    this.glow = box('rageglow', 'position:absolute;inset:0;opacity:0;transition:opacity .7s;pointer-events:none;background:radial-gradient(ellipse at center,transparent 52%,rgba(255,96,16,.5) 100%);box-shadow:inset 0 0 0 4px rgba(255,190,70,.8)', this.root); this.root.prepend(this.glow);
    this.rageBox = box('rage', 'display:none;padding:3px 16px 7px;border-radius:12px;background:#b3120c;box-shadow:inset 0 0 0 2px #ffd257,0 3px 8px rgba(40,6,2,.45);color:#fff3c8;text-align:center;font-weight:900;font-size:18px;line-height:1.35;white-space:nowrap', this.root.querySelector('.top'), '<span></span><i style="display:block;height:6px;border-radius:3px;background:#ffd257;transform-origin:left"></i>');
    this.rise = box('rise', 'position:absolute;left:50%;top:max(57%,calc(var(--tb,0px) + 98px));transform:translate(-50%,-50%);display:none;padding:4px 20px 9px;border-radius:14px;background:rgba(60,14,8,.84);box-shadow:inset 0 0 0 2px #ffc861;color:#fff3d6;text-align:center;font-weight:900;font-size:22px;line-height:1.35;white-space:nowrap;font-variant-numeric:tabular-nums', this.root, '<span></span><i style="display:block;height:6px;border-radius:3px;background:#ffc861;transform-origin:left"></i>');
    // 上方那一欄變高變矮時，中間的提示字跟著往下讓；只有大小真的變了才會執行
    this.top = this.root.querySelector('.top'); this.zones = []; this.zoneT = this.sayT = 0; new ResizeObserver(() => { this.root.style.setProperty('--tb', (this.top.offsetHeight ? this.top.offsetTop + this.top.offsetHeight : 0) + 'px'); this.zoneT = 0; if (this.last?.[1].length) this.names(...this.last); /* 訊息跟著往下移，名字同一格就要避開，不能等下一格 */ }).observe(this.top);
    const fit = () => { this.w = innerWidth; this.h = innerHeight; this.zoneT = 0; }; fit(); addEventListener('resize', fit);
  }
  setRole(k) {
    if (this.kind === k) return; this.kind = k; this.box.hidden = !SKILL[k]; $('zone').hidden = !SKILL[k]; $('look').hidden = k !== 'nian'; this.lockB.hidden = k !== 'nian'; this.box.dataset.role = k;
    if (SKILL[k]) SKILL[k].forEach(([i, n], j) => { const b = this.btn[j]; b.firstChild.innerHTML = svg(ICON[i]); b.children[2].textContent = n; b.setAttribute('aria-label', n); b.classList.remove('cool'); this.cdT[j] = b.lastChild.textContent = ''; /* 上一局留下的秒數要清掉，不然會疊在圖案上 */ });
  }
  show(v) { this.root.hidden = !v; if (!v) { this.kind = this.last = null; $('role').textContent = ''; $('count').textContent = ''; this.cn = null; this.buff(null); this.dizzy(null); this.fallen(null); this.raging(0); this.tags.clear(); $('say').classList.remove('on'); rage.stop(); } this.zoneT = 0; }
  /** 自己身上的紅包效果和剩餘時間 */
  buff(a) {
    const e = $('buff'), k = a && a.act !== 'dead' && BUFF[a.buff] ? a.buff : ''; if (k !== this.bk) { this.bk = k; e.hidden = !k; if (k) e.firstChild.textContent = BUFF[k][0]; this.bs = null; } if (!k) return;
    const m = GIFT.time[k] || 1, now = m <= 1, s = now ? '' : Math.ceil(a.buffT) + ' 秒'; if (s !== this.bs) { this.bs = s; e.children[1].textContent = s; e.classList.toggle('end', !now && a.buffT <= 3); } e.lastChild.style.setProperty('--k', now ? 1 : Math.max(0, Math.min(1, a.buffT / m)).toFixed(3));
  }
  /** 自己被炸暈：技能鈕變灰紫色加斜線，和冷卻的轉圈倒數分開 */
  dizzy(a) { const on = !!a; if (on !== this.dz) { this.dz = on; $('dizzy').hidden = !on; this.box.classList.toggle('stun', on); } if (on) $('dizzy').lastChild.style.setProperty('--k', (1 - stunK(a.actT)).toFixed(3)); }
  /** 自己被打飛：倒數 HUMAN.up 秒，數完就能動 */
  fallen(a) { const l = a ? Math.max(0, HUMAN.up - a.actT) : 0, n = Math.ceil(l - .001); if (n !== this.fl) { this.fl = n; this.zoneT = 0; /* 剛出現就讓名字避開 */ this.rise.style.display = n > 0 ? '' : 'none'; this.rise.firstChild.textContent = n + ' 秒後起身'; this.box.classList.toggle('stun', n > 0 || !!this.dz); } if (n > 0) this.rise.lastChild.style.transform = `scaleX(${(l / HUMAN.up).toFixed(3)})`; }
  /** 狂暴模式剩幾秒 */
  raging(l) { const n = Math.ceil(l - .001); if (n !== this.rg) { this.rg = n; this.rageBox.style.display = n > 0 ? '' : 'none'; this.rageBox.firstChild.textContent = `狂暴模式！${n} 秒`; this.glow.style.opacity = n > 0 ? 1 : 0; } if (n > 0) this.rageBox.lastChild.style.transform = `scaleX(${Math.min(1, l / GIFT.time.rage).toFixed(3)})`; }
  /** 頭上名字後面暫時多幾個字 */
  tag(id, text, sec = 1) { this.tags.set(id, { text, until: performance.now() + sec * 1000 }); }
  tip(title, text) { const e = $('role'); e.textContent = ''; if (!title) return; const b = document.createElement('b'); b.textContent = title; e.append(b, text); }
  /** sub 是第二行的小字 */
  say(t, sub = '') { const e = $('say'); e.textContent = t; if (sub) { const b = document.createElement('div'); b.textContent = sub; b.style.cssText = 'font-size:.72em;text-align:center;margin-top:4px;color:#ffd08a'; e.append(b); } e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); this.sayT = performance.now(); this.zoneT = 0; }
  flash() { const e = $('flash'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  count(v) { if (v === this.cn) return false; this.cn = v; this.zoneT = 0; const e = $('count'); e.textContent = v; e.classList.toggle('word', ('' + v).length > 1); e.classList.remove('pop'); if (v !== '') { void e.offsetWidth; e.classList.add('pop'); if (this.last?.[1].length) this.names(...this.last); /* 名字同一格就讓開，不能等下一格 */ } return v !== ''; }
  /** 瞄準中：按鈕外圈的方向盤與取消區 */
  aim(A) { const e = $('aimpad'), c = $('acancel'); if (e.hidden === !!A) { this.root.classList.toggle('aiming', !!A); this.zoneT = 0; } e.hidden = c.hidden = !A; if (!A) return; e.style.left = A.cx + 'px'; e.style.top = A.cy + 'px'; const l = Math.hypot(A.dx, A.dy), k = l > AIM_R ? AIM_R / l : 1; e.firstChild.style.transform = `translate(${A.dx * k}px,${A.dy * k}px)`; e.classList.toggle('out', A.out); c.classList.toggle('on', A.out); }
  inCancel(x, y) { const r = $('acancel').getBoundingClientRect(); return r.width > 0 && Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) < r.width / 2 + 10; }
  /** 鎖定鈕亮不亮；no＝按了但沒有人可以鎖，搖一下 */
  locked(on, no = false) { const b = this.lockB; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); if (no) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); } }
  deny(i) { const b = this.btn[i]; b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); }
  press(i, ok) { const b = this.btn[i]; if (ok) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); } }
  /** 每幀更新；只有值變了才碰 DOM */
  update(f, me, nameOf) {
    const t = Math.ceil(f.timeLeft - .001); if (t !== this.t) { this.t = t; $('timer').firstChild.textContent = t; $('timer').classList.toggle('hot', t <= 10 && f.phase === 'play'); }
    const a = f.actors.find(a => a.id === me); this.buff(a); this.dizzy(a?.act === 'stun' ? a : null); this.fallen(a && (a.act === 'fly' || a.act === 'down') ? a : null); this.raging(rage.left(f)); if (a && SKILL[this.kind]) for (let i = 0; i < 3; i++) { const c = a.cd[i], m = a.cdMax[i] || 1, s = c > .05 ? (c >= 1 ? '' + Math.ceil(c) : c.toFixed(1)) : ''; if (s || this.cdT[i]) this.btn[i].style.setProperty('--k', 1 - Math.min(1, c / m)); if (s !== this.cdT[i]) { this.cdT[i] = s; this.btn[i].lastChild.textContent = s; this.btn[i].classList.toggle('cool', !!s); } }
    const seen = new Set(); for (const n of f.actors) if (n.role === 'nian') { seen.add(n.id); let e = this.foes.get(n.id); if (!e) { const d = document.createElement('div'); d.className = 'foe'; d.innerHTML = '<div><span></span><b></b></div><i></i>'; $('foes').append(d); e = { d, hp: -1 }; this.foes.set(n.id, e); d.classList.toggle('me', n.id === me); } const nm = nameOf(n.id); if (e.nm !== nm) e.d.querySelector('span').textContent = e.nm = nm; if (e.hp !== n.hp) { e.hp = n.hp; const b = e.d.querySelector('b'); b.textContent = n.hp > 0 ? n.hp : '倒下'; if (n.hp > 0 && n.hpMax < 100 /* 三位數時只寫剩幾滴，才放得下名字 */) b.append(Object.assign(document.createElement('small'), { textContent: '／' + n.hpMax })); e.d.lastChild.style.setProperty('--k', n.hpMax ? n.hp / n.hpMax : 0); e.d.classList.toggle('dead', n.hp <= 0); } }
    if (this.nf !== seen.size) { this.nf = seen.size; $('foes').classList.toggle('many', seen.size > 3); }
    for (const [id, e] of this.foes) if (!seen.has(id)) { e.d.remove(); this.foes.delete(id); }
  }
  /** 名字不能碰到的地方：固定的介面和提示字。每 0.2 秒、或介面有變時才量一次，不是每格量 */
  measure(now) {
    if (now < this.zoneT) return; this.zoneT = now + 200; const L = this.zones = [], add = e => { const r = e.getBoundingClientRect(); if (r.width > 0) L.push([r.left - 3, r.top - 2, r.right + 3, r.bottom + 2]); };
    for (const e of document.querySelectorAll('#timer,#foes .foe,#buff,#dizzy,#rage,#role,.top #toast,#rise,#skills button,#tools button,#stick,#aimpad,#acancel,#result .card,.veil .card')) add(e);
    const s = $('say'); if (s.classList.contains('on')) { const w = s.offsetWidth / 2 + 3, h = s.offsetHeight / 2 + 2, x = s.offsetLeft, y = s.offsetTop; L.push([x - w, y - h, x + w, y + h]); } if (this.cn) { const c = $('count'), r = c.getBoundingClientRect(), f = parseFloat(getComputedStyle(c).fontSize), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2, w = f * ('' + this.cn).length * .55; if (r.width) L.push([x - w, y - f * .6, x + w, y + f * .6]); }
  }
  /** 頭頂名字。擠在一起時往上錯開，沒位置就先不顯示：自己、年獸、離鏡頭近的優先。寬度用字數估，不碰版面 */
  names(view, list, me, nameOf) { this.last = [view, list, me, nameOf];
    const seen = new Set(), now = performance.now(), put = this.put ||= []; if (this.sayT && now - this.sayT >= 1300) { this.sayT = this.zoneT = 0; $('say').classList.remove('on'); } /* 訊息和名字的避讓一起結束；減少動態效果時也才會收掉 */ put.length = 0; for (const a of list) {
      const o = view.actors.get(a.id); if (!o) continue; let e = this.labels.get(a.id); if (!e) { e = { d: document.createElement('div'), nm: null, on: null, slot: 0, free: 0 }; $('labels').append(e.d); this.labels.set(a.id, e); } seen.add(a.id);
      const g0 = this.tags.get(a.id), lie = a.id !== me && (a.act === 'fly' || a.act === 'down') ? Math.ceil(HUMAN.up - a.actT - .001) : 0; if (g0 && now > g0.until) this.tags.delete(a.id);
      const nm = nameOf(a.id) + (lie > 0 ? `　${lie} 秒後起身` : this.tags.has(a.id) ? '　' + g0.text : ''), nian = a.role === 'nian', c = (nian ? 'nian' : '') + (a.id === me ? ' me' : ''); if (e.nm !== nm) { e.d.textContent = e.nm = nm; e.em = 0; for (const ch of nm) e.em += ch > '\u2e7f' ? 1 : .62; } if (e.c !== c) e.d.className = e.c = c;
      const g = o.group.position, low = a.act === 'down' || a.act === 'dead', d = Math.hypot(g.x - view.cam.position.x, g.z - view.cam.position.z);
      e.p = o.group.visible ? view.project(g.x, g.y + (low ? 1 : (o.height + (o.puff || 0) * 1.9) * (o.k || 1) + (a.buff === 'huge' && a.id !== me ? .95 : 0)), g.z) : null; e.s = Math.max(.72, Math.min(1.1, 9 / (d + 2))); e.fs = nian ? 17 : 15; e.rank = a.id === me ? -1 : d + (nian ? 0 : 100); put.push(e);
    }
    if (put.length) this.measure(now); const Z = this.zones, used = this.used ||= []; used.length = 0; put.sort((a, b) => a.rank - b.rank);
    for (const e of put) {
      let ok = false, x = 0, y = 0; if (e.p && e.p[0] > -20 && e.p[0] < this.w + 20 && e.p[1] > 0 && e.p[1] < this.h) {
        const hw = e.em * e.fs * e.s / 2 + 3, hh = e.fs * e.s * .6, step = hh * 2 + 1, m = e.on ? 0 : 4, y0 = e.p[1] - 24 + e.fs * .6; x = Math.max(hw, Math.min(this.w - hw, e.p[0]));
        const free = k => { y = y0 - k * step; if (y - hh < 2) return false; const l = x - hw - m, r = x + hw + m, t = y - hh - m, b = y + hh + m; for (const L of [Z, used]) for (const q of L) if (l < q[2] && r > q[0] && t < q[3] && b > q[1]) return false; return true; };
        // 先留在原本那一格，不行再找最低的空位，名字才不會跳來跳去；不見的要連續空出 0.15 秒才再出現
        if (e.on && free(e.slot)) ok = true; else for (let k = 0; k < 4 && !ok; k++) if (free(k)) { ok = true; e.slot = k; }
        if (!ok) e.free = 0; else if (e.on === false) { e.free ||= now; ok = now - e.free >= 150; } if (ok) used.push([x - hw, y - hh, x + hw, y + hh]);
      } else e.free = 0;
      if (ok !== e.on) { e.on = ok; e.d.style.opacity = ok ? 1 : 0; } if (ok) e.d.style.transform = `translate(${x.toFixed(1)}px,${(y - e.fs * .6).toFixed(1)}px) translateX(-50%) scale(${e.s.toFixed(2)})`;
    }
    for (const [id, e] of this.labels) if (!seen.has(id)) { e.d.remove(); this.labels.delete(id); }
  }
}
