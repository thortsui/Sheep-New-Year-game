// 遊戲中的介面：時間、年獸血量、技能鈕、提示、頭頂名字。名字一律用 textContent。
import { AIM_R } from './input.js';
import { GIFT } from './config.js';
import { stunK } from './view_actors.js';
/** 紅包效果：短名（持續顯示）、拿到時的提示。reset、refresh 立刻生效，只提示一下 */
export const BUFF = { cool: ['冷卻減半', '冷卻減半！技能更快好'], reset: ['冷卻歸零', '技能全部好了！'], big: ['變大', '變大了！碰到人就彈開'], small: ['縮小', '縮小了！跑得超快'], refresh: ['冷卻刷新', '技能全部好了！'], triple: ['炮變三倍', '炮變三倍！'], huge: ['大顆炮', '炮變超大顆！'] };
const $ = i => document.getElementById(i); export const svg = d => `<svg viewBox="0 0 48 48" fill="none" stroke="#fff3d6" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICON = {
  charge: '<path d="M4 16h10M2 24h9M4 32h10"/><path d="M20 12c9-5 21 1 21 12s-12 17-21 12"/><path d="M27 19c5-1 8 2 7 6s-6 5-8 2"/>', butt: '<path d="M24 42V20M15 28l9-9 9 9"/><path d="M8 20C6 10 13 5 19 8M40 20c2-10-5-15-11-12"/>', puff: '<path d="M14 35a8 8 0 0 1-3-15 9 9 0 0 1 14-9 9 9 0 0 1 13 9 8 8 0 0 1-3 15 9 9 0 0 1-11 3 9 9 0 0 1-10-3z"/><path d="M20 24c2-4 9-3 8 1s-6 3-5 0"/>',
  dash: '<path d="M10 12l12 12-12 12M24 12l12 12-12 12"/>', throw: '<rect x="15" y="19" width="17" height="22" rx="3" fill="#ffc861" stroke="#fff3d6" transform="rotate(14 24 30)"/><path d="M27 18c1-7 6-8 9-5M37 6v3M43 9l-3 2M43 16l-3-1"/>', rocket: '<path d="M34 6c5 1 7 3 8 8L26 30l-8-8z" fill="#ffc861"/><path d="M18 22l-7 2 5 5M26 30l-2 7-5-5M14 34L6 42"/>',
};
export const SKILL = { nian: [['charge', '衝撞'], ['butt', '頂'], ['puff', '變澎']], human: [['dash', '衝刺'], ['throw', '丟鞭炮'], ['rocket', '沖天炮']] };
export class Hud {
  constructor() { this.root = $('hud'); this.labels = new Map(); this.box = $('skills'); this.btn = [0, 1, 2].map(() => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<div></div><i></i><span></span><b></b>'; this.box.append(b); return b; }); $('flash').style.background = 'radial-gradient(ellipse at center,transparent 45%,rgba(255,150,20,.8))'; this.kind = null; this.t = -1; this.cdT = ['', '', '']; this.foes = new Map(); this.cn = null; }
  setRole(k) {
    if (this.kind === k) return; this.kind = k; this.box.hidden = !SKILL[k]; $('zone').hidden = !SKILL[k]; $('look').hidden = k !== 'nian'; this.box.dataset.role = k;
    if (SKILL[k]) SKILL[k].forEach(([i, n], j) => { const b = this.btn[j]; b.firstChild.innerHTML = svg(ICON[i]); b.children[2].textContent = n; b.setAttribute('aria-label', n); b.classList.remove('cool'); this.cdT[j] = ''; });
  }
  show(v) { this.root.hidden = !v; if (!v) { this.kind = null; $('role').textContent = ''; $('count').textContent = ''; this.cn = null; this.buff(null); this.dizzy(null); } }
  /** 自己身上的紅包效果和剩餘時間 */
  buff(a) {
    const e = $('buff'), k = a && a.act !== 'dead' && BUFF[a.buff] ? a.buff : ''; if (k !== this.bk) { this.bk = k; e.hidden = !k; if (k) e.firstChild.textContent = BUFF[k][0]; this.bs = null; } if (!k) return;
    const m = GIFT.time[k] || 1, now = m <= 1, s = now ? '' : Math.ceil(a.buffT) + ' 秒'; if (s !== this.bs) { this.bs = s; e.children[1].textContent = s; e.classList.toggle('end', !now && a.buffT <= 3); } e.lastChild.style.setProperty('--k', now ? 1 : Math.max(0, Math.min(1, a.buffT / m)).toFixed(3));
  }
  /** 自己被炸暈：技能鈕變灰紫色加斜線，和冷卻的轉圈倒數分開 */
  dizzy(a) { const on = !!a; if (on !== this.dz) { this.dz = on; $('dizzy').hidden = !on; this.box.classList.toggle('stun', on); } if (on) $('dizzy').lastChild.style.setProperty('--k', (1 - stunK(a.actT)).toFixed(3)); }
  tip(title, text) { const e = $('role'); e.textContent = ''; if (!title) return; const b = document.createElement('b'); b.textContent = title; e.append(b, text); }
  /** sub 是第二行的小字 */
  say(t, sub = '') { const e = $('say'); e.textContent = t; if (sub) { const b = document.createElement('div'); b.textContent = sub; b.style.cssText = 'font-size:.72em;text-align:center;margin-top:4px;color:#ffd08a'; e.append(b); } e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  flash() { const e = $('flash'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
  count(v) { if (v === this.cn) return false; this.cn = v; const e = $('count'); e.textContent = v; e.classList.remove('pop'); if (v !== '') { void e.offsetWidth; e.classList.add('pop'); } return v !== ''; }
  /** 瞄準中：按鈕外圈的方向盤與取消區 */
  aim(A) { const e = $('aimpad'), c = $('acancel'); e.hidden = c.hidden = !A; if (!A) return; e.style.left = A.cx + 'px'; e.style.top = A.cy + 'px'; const l = Math.hypot(A.dx, A.dy), k = l > AIM_R ? AIM_R / l : 1; e.firstChild.style.transform = `translate(${A.dx * k}px,${A.dy * k}px)`; e.classList.toggle('out', A.out); c.classList.toggle('on', A.out); }
  inCancel(x, y) { const r = $('acancel').getBoundingClientRect(); return r.width > 0 && Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) < r.width / 2 + 10; }
  deny(i) { const b = this.btn[i]; b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); }
  press(i, ok) { const b = this.btn[i]; if (ok) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); } }
  /** 每幀更新；只有值變了才碰 DOM */
  update(f, me, nameOf) {
    const t = Math.ceil(f.timeLeft - .001); if (t !== this.t) { this.t = t; $('timer').firstChild.textContent = t; $('timer').classList.toggle('hot', t <= 10 && f.phase === 'play'); }
    const a = f.actors.find(a => a.id === me); this.buff(a); this.dizzy(a?.act === 'stun' ? a : null); if (a && SKILL[this.kind]) for (let i = 0; i < 3; i++) { const c = a.cd[i], m = a.cdMax[i] || 1, s = c > .05 ? (c >= 1 ? '' + Math.ceil(c) : c.toFixed(1)) : ''; if (s || this.cdT[i]) this.btn[i].style.setProperty('--k', 1 - Math.min(1, c / m)); if (s !== this.cdT[i]) { this.cdT[i] = s; this.btn[i].lastChild.textContent = s; this.btn[i].classList.toggle('cool', !!s); } }
    const seen = new Set(); for (const n of f.actors) if (n.role === 'nian') { seen.add(n.id); let e = this.foes.get(n.id); if (!e) { const d = document.createElement('div'); d.className = 'foe'; d.innerHTML = '<div><span></span><b></b></div><i></i>'; $('foes').append(d); e = { d, hp: -1 }; this.foes.set(n.id, e); d.classList.toggle('me', n.id === me); } const nm = nameOf(n.id); if (e.nm !== nm) e.d.querySelector('span').textContent = e.nm = nm; if (e.hp !== n.hp) { e.hp = n.hp; const b = e.d.querySelector('b'); b.textContent = n.hp > 0 ? n.hp : '倒下'; if (n.hp > 0) b.append(Object.assign(document.createElement('small'), { textContent: '／' + n.hpMax })); e.d.lastChild.style.setProperty('--k', n.hpMax ? n.hp / n.hpMax : 0); e.d.classList.toggle('dead', n.hp <= 0); } }
    if (this.nf !== seen.size) { this.nf = seen.size; $('foes').classList.toggle('many', seen.size > 3); }
    for (const [id, e] of this.foes) if (!seen.has(id)) { e.d.remove(); this.foes.delete(id); }
  }
  /** 頭頂名字 */
  names(view, list, me, nameOf) {
    const seen = new Set(); for (const a of list) {
      const o = view.actors.get(a.id); if (!o) continue; let e = this.labels.get(a.id); if (!e) { e = { d: document.createElement('div'), nm: null, v: true }; $('labels').append(e.d); this.labels.set(a.id, e); } seen.add(a.id);
      const nm = nameOf(a.id), c = (a.role === 'nian' ? 'nian' : '') + (a.id === me ? ' me' : ''); if (e.nm !== nm) { e.d.textContent = e.nm = nm; e.w = null; } if (e.c !== c) { e.d.className = e.c = c; e.w = null; }
      const g = o.group.position, low = a.act === 'down' || a.act === 'dead', p = o.group.visible ? view.project(g.x, g.y + (low ? 1 : (o.height + (o.puff || 0) * 1.9) * (o.k || 1) + (a.buff === 'huge' && a.id !== me ? .95 : 0)), g.z) : null, v = !!p; if (v !== e.v) { e.v = v; e.d.style.display = v ? '' : 'none'; } if (!v) continue; if (!e.w) e.w = e.d.offsetWidth;
      const d = Math.hypot(g.x - view.cam.position.x, g.z - view.cam.position.z), s = Math.max(.72, Math.min(1.1, 9 / (d + 2))); e.d.style.transform = `translate(${(p[0] - e.w / 2).toFixed(1)}px,${(p[1] - 24).toFixed(1)}px) scale(${s.toFixed(2)})`;
    }
    for (const [id, e] of this.labels) if (!seen.has(id)) { e.d.remove(); this.labels.delete(id); }
  }
}
