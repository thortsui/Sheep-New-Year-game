// 教學頁。兩種：等待室的「玩法」（四張卡片，可左右滑，能關掉）和電腦模式開場的 3 秒重點（自動消失，取代倒數）。
// 數字都從 config 讀；按鈕圖示和遊戲裡同一份，位置也照遊戲裡排。
import { GAME, HUMAN, NIAN, GIFT } from './config.js';
import { ICON, SKILL, svg } from './hud.js';

const $ = i => document.getElementById(i), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const PIC = {
  nian: '<path d="M15 20C6 22 4 11 12 9c6-1 8 5 4 7M33 20c9 2 11-9 3-11-6-1-8 5-4 7"/><path d="M15 18c0 14 3 23 9 23s9-9 9-23c-3-5-15-5-18 0z"/><path d="M20 25v1M28 25v1M21 34c2 2 4 2 6 0"/>',
  human: '<circle cx="24" cy="12" r="7"/><path d="M24 19v14M24 24l-10 5M24 24l11-7M24 33l-7 11M24 33l7 11"/>',
  stick: '<circle cx="24" cy="24" r="18"/><circle cx="29" cy="20" r="8" fill="#ffc861"/>', tap: '<circle cx="14" cy="32" r="8"/><circle cx="34" cy="13" r="7"/><circle cx="35" cy="33" r="10" fill="#ffc861"/>',
  swipe: '<path d="M6 16h36M12 10l-6 6 6 6M36 10l6 6-6 6"/><path d="M21 44V28c0-4 6-4 6 0v7l8 2c3 1 3 4 2 7"/>', aim: '<circle cx="13" cy="35" r="7" fill="#ffc861"/><path d="M18 30L33 15M24 13l10 1 1 10" /><circle cx="37" cy="11" r="6" stroke-dasharray="4 4"/>',
  gift: '<rect x="12" y="6" width="24" height="36" rx="4" fill="#d9220f"/><circle cx="24" cy="22" r="6" fill="#ffc861"/><path d="M4 12l3 2M44 12l-3 2M4 34l3-2M44 34l-3-2"/>', rain: '<rect x="5" y="6" width="11" height="16" rx="2" fill="#d9220f"/><rect x="20" y="22" width="11" height="16" rx="2" fill="#d9220f"/><rect x="34" y="8" width="10" height="15" rx="2" fill="#d9220f"/><path d="M10 28v6M39 29v6M25 6v9"/>',
  dizzy: '<path d="M24 24c2-3 6 0 4 4-3 5-12 3-12-4 0-9 13-12 18-4 5 9-2 20-12 20"/><path d="M8 8l3 3M11 8L8 11M38 6l3 3M41 6l-3 3"/>', cut: '<path d="M10 38L30 18l-6-6L38 6l-4 15"/><path d="M8 10l32 30" stroke="#ff9a5c" stroke-width="5"/>',
};
/** 等待室每招一句話；開場每招最多 6 個字 */
const SAY = {
  charge: [`瞬間衝 ${NIAN.charge.dist} 公尺，衝時炸不到`, '往前撞飛'], butt: [`前面 ${Math.round(NIAN.butt.angle * 180 / Math.PI)} 度都頂飛`, '頂飛前面'], puff: [`彈回炮，冷卻固定 ${NIAN.cd[2]} 秒`, '彈回炮'],
  dash: ['快跑一小段，躲開年獸', '快跑躲開'], throw: ['一按就丟，丟完要收一下', '拖曳丟過去'], rocket: ['站著準備一下，飛很快', '拖曳瞄準'],
};
const pic = d => { const e = el('i', 'pic'); e.innerHTML = svg(d); e.setAttribute('aria-hidden', 'true'); return e; };
const line = (d, b, t) => { const e = el('li'), x = el('div'); x.append(el('b', '', b), el('span', '', t)); e.append(pic(d), x); return e; };
const skills = (role, k) => SKILL[role].map(([i, n], j) => { const e = el('li', 'k' + (j + 1)), x = el('div'); x.append(el('b', '', n), el('span', '', SAY[i][k])); e.append(pic(ICON[i]), x); return e; });

export class Guide {
  /** act：click() 按鍵聲；onSkip：開場說明被玩家自己關掉 */
  constructor(act, onSkip = () => { }) {
    this.act = act; this.onSkip = onSkip; this.open = false; this.brief = false; this.page = 0; const G = GAME, R = GIFT, P = this.pages = [];
    const add = (t, ...l) => { const s = el('section', 'gpage'); s.setAttribute('aria-label', t); s.append(el('h3', '', t), ...l); P.push(s); return s; }, list = (c, ...l) => { const u = el('ul', c); u.append(...l); return u; };
    add('誰會贏？', list('glist two2', line(PIC.nian, '年獸', `撐過 ${G.time} 秒就贏`), line(PIC.human, '一般人', `${G.time} 秒內炸倒所有年獸就贏`)));
    add('怎麼操作？', list('glist', line(PIC.stick, '左手推搖桿', '走路'), line(PIC.tap, '右手按按鈕', '放招式'), line(PIC.swipe, '年獸：滑右邊螢幕', '轉視角；按「鎖定」自動對準人'), line(PIC.aim, '一般人：按住拖曳', '瞄準，放開就發射')), el('p', 'gkey', '電腦鍵盤：WASD 走路，J、K、L 放招，H 鎖定'));
    const col = (n, role) => { const d = el('div', 'gcol ' + role); d.append(el('h4', '', n), list('gskill', ...skills(role, 0))); return d; }, two = el('div', 'gcols'); two.append(col('年獸', 'nian'), col('一般人', 'human')); add('有什麼招式？', two);
    add('要記得！', list('glist', line(PIC.gift, '碰到紅包，效果隨機', `年獸會叫分身；狂暴 ${R.time.rage} 秒沒冷卻，變澎除外`), line(PIC.rain, `最後 ${R.rush} 秒`, '會下紅包雨'), line(PIC.dizzy, '年獸被炸到', `會暈 ${NIAN.stun.time} 秒，快趁機進攻`), line(PIC.cut, '一般人被打飛', `${HUMAN.up} 秒後才能動，準備中的沖天炮也沒了`)));
    this.track = $('gtrack'); this.track.append(...P); this.dots = P.map((_, i) => { const b = el('i'); $('gdots').append(b); return b; });
    const on = (i, f) => $(i).addEventListener('click', () => { act.click(); f(); }); on('gclose', () => this.shut()); on('bclose', () => this.shut());
    // 點卡片外面也關；剛跳出來的 0.4 秒不算，免得連按「加入」「開始」時一閃就關掉
    for (const i of ['guide', 'brief']) $(i).addEventListener('click', e => { if (e.target === $(i) && performance.now() - this.at > 400) this.shut(); });
    on('gprev', () => this.to(this.page - 1)); on('gnext', () => this.page < P.length - 1 ? this.to(this.page + 1) : this.shut());
    this.track.addEventListener('scroll', () => { const w = this.track.clientWidth; if (w) this.mark(Math.round(this.track.scrollLeft / w)); }, { passive: true }); addEventListener('resize', () => { if (this.open) this.to(this.page, true); });
    addEventListener('keydown', e => { if (!(this.open || this.brief) || !$('ask').hidden || !$('migrate').hidden) return; if (e.key === 'Escape') { e.preventDefault(); this.shut(); } else if (this.brief) return; else if (e.key === 'ArrowRight') { e.preventDefault(); this.to(this.page + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); this.to(this.page - 1); } });
  }
  /** 玩家自己關掉。擋住 0.35 秒，連點兩下的第二下才不會按到底下的按鈕或搖桿 */
  shut() { const b = this.brief; if (!b && !this.open) return; this.hide(); this.end(); this.shield(350); if (b) this.onSkip(); }
  shield(ms) { const s = $('shield'); s.hidden = false; clearTimeout(this.st); this.st = setTimeout(() => s.hidden = true, ms); }
  mark(i) { i = Math.max(0, Math.min(this.pages.length - 1, i)); this.page = i; $('gnow').textContent = this.pages[i].getAttribute('aria-label'); this.dots.forEach((d, j) => d.classList.toggle('on', i === j)); $('gprev').disabled = i === 0; $('gnext').textContent = i === this.pages.length - 1 ? '知道了' : '下一頁'; this.pages.forEach((p, j) => p.setAttribute('aria-hidden', j !== i)); }
  to(i, now) { i = Math.max(0, Math.min(this.pages.length - 1, i)); this.track.scrollTo({ left: i * this.track.clientWidth, behavior: now ? 'instant' : 'smooth' }); if (now) this.mark(i); }
  /** 等待室的玩法頁。開著時後面的等待室不能按，也不會被 Tab 選到 */
  show() { if (this.open) return; this.open = true; this.at = performance.now(); document.body.classList.add('teach'); this.back = document.activeElement; $('guide').hidden = false; $('lobby').inert = true; this.to(0, true); $('gclose').focus({ preventScroll: true }); }
  hide() { if (!this.open) return; this.open = false; document.body.classList.remove('teach'); $('guide').hidden = true; $('lobby').inert = false; if (this.back?.isConnected && this.back !== document.body) this.back.focus?.({ preventScroll: true }); this.back = null; }
  /** 開著也看得到現在幾個人、在等誰 */
  status(t) { if ($('gstat').textContent !== t) $('gstat').textContent = t; }
  /** 電腦模式開場：只放這一局角色的重點 */
  start(role) {
    this.hide(); this.brief = true; this.at = performance.now(); document.body.classList.add('teach'); this.n = null; const nian = role === 'nian'; $('btitle').textContent = nian ? '你是年獸' : '你是一般人'; $('bgoal').textContent = nian ? `撐過 ${GAME.time} 秒，不要被炸倒` : `${GAME.time} 秒內炸倒年獸`; $('bgift').replaceChildren(pic(PIC.gift), el('span', '', '碰到紅包有神奇效果！'));
    $('bpad').className = 'bpad ' + role; $('bpad').replaceChildren(...skills(role, 1)); $('brief').hidden = false;
  }
  /** 3、2、1；數字變了才回傳 true */
  count(n) { if (n === this.n) return false; this.n = n; const e = $('bcount'); e.textContent = n; e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); return true; }
  end() { if (!this.brief) return; this.brief = false; document.body.classList.remove('teach'); $('brief').hidden = true; }
}
