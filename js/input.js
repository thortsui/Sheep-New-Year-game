// 輸入：左半邊浮動搖桿、搖桿區以外滑動轉視角（只有年獸）、右邊三顆技能鈕（各記各的手指，可同時按）、電腦鍵盤 WASD＋J/K/L。
// aim＝拖曳瞄準的技能：按住拖曳、放開發射、拖到取消區放開不發射。沖天炮選方向，輕點朝面向；鞭炮選方向和距離，輕點丟向年獸。
// 鍵盤：按住 L＋方向鍵選沖天炮方向；按住 K＋方向鍵移動鞭炮落點；Esc 取消。
/** 拖曳多遠算最遠（像素） */
export const AIM_R = 62;
/** 手機偶爾會漏送「放開」，舊手指的紀錄清不掉，之後怎麼按都沒反應。這裡用 e.touches（真的還在螢幕上的手指）核對：
 *  不在的就呼叫 lost(指標編號, 是不是剛剛正常放開)。位子被佔住時用 again(e, f) 先記著，核對後發現舊的早就不在，就把這次按下補做一次。
 *  手指按著不動、兩指同時按都還在 e.touches 裡，不會被誤放。 */
function watchFingers(lost) {
  const held = new Map(); let fresh = [], retry = [];
  const gone = (p, now) => { if (held.delete(p)) lost(p, now); }, has = (l, t) => [...l].some(q => q.identifier === t);
  const away = e => [...held].filter(([, t]) => t === null ? !e.touches.length : !has(e.touches, t)).map(([p]) => p);
  addEventListener('pointerdown', e => { if (!e.isTrusted) return; lost(e.pointerId, false); /* 同一個編號又按下，舊的一定放開了 */ if (e.pointerType !== 'mouse') { held.set(e.pointerId, null); fresh.push(e); } }, true);
  addEventListener('touchstart', e => {
    for (const p of away(e)) gone(p, false);
    for (const t of e.changedTouches) {
      for (const [p, i] of [...held]) if (i === t.identifier) gone(p, false); // 觸控編號會重複使用
      let k = -1, m = 40; fresh.forEach((q, i) => { const d = Math.hypot(q.clientX - t.clientX, q.clientY - t.clientY); if (d < m) { m = d; k = i; } }); if (k >= 0) held.set(fresh.splice(k, 1)[0].pointerId, t.identifier);
    }
    const l = retry; retry = []; for (const f of l) f(); retry = []; if (e.touches.length === e.changedTouches.length) fresh = [];
  }, { capture: true, passive: true });
  /* 等一下再放：讓正常的 pointerup 先處理 */ for (const n of ['touchend', 'touchcancel']) addEventListener(n, e => { const l = away(e), now = n === 'touchend'; if (l.length) setTimeout(() => l.forEach(p => gone(p, now)), 60); }, { capture: true, passive: true });
  return (e, f) => { if (e.isTrusted && e.pointerType !== 'mouse') retry.push(f); };
}
export class Input {
  constructor({ zone, stick, knob, look, onLook, buttons, onSkill, aim }) {
    this.aimer = aim; this.aim = null;
    this.x = this.y = 0; this.id = null; this.keys = new Set(); this.on = false; this.onSkill = onSkill; this.stick = stick; this.knob = knob; const R = 52;
    const put = (dx, dy) => { const l = Math.hypot(dx, dy), k = l > R ? R / l : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; const m = Math.min(1, l / R), d = m < .14 ? 0 : m; this.x = l ? dx / l * d : 0; this.y = l ? dy / l * d : 0; };
    const end = () => { this.id = null; this.x = this.y = 0; knob.style.transform = ''; stick.classList.remove('hold'); stick.style.left = stick.style.top = ''; };
    const again = watchFingers(p => { if (p === this.id) end(); if (p === this.eye) this.eyeEnd(); if (this.aim?.id === p) this.aimEnd(false); });
    const grab = e => { if (!this.on || e.button > 0) return; if (this.id !== null) return again(e, () => grab(e)); e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { } const b = zone.getBoundingClientRect(); this.ox = Math.min(b.right - 40, Math.max(b.left + 66, e.clientX)); this.oy = Math.min(b.bottom - 66, Math.max(b.top + 66, e.clientY)); stick.classList.add('hold'); stick.style.left = this.ox - b.left + 'px'; stick.style.top = this.oy - b.top + 'px'; put(e.clientX - this.ox, e.clientY - this.oy); }; zone.addEventListener('pointerdown', grab);
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.id) { e.preventDefault(); put(e.clientX - this.ox, e.clientY - this.oy); } }); 
    // 年獸轉視角：搖桿區以外的一根手指（或滑鼠）左右拖曳。放開只是停住，不會多轉；手指滑到技能鈕上放開也算放開，不會按到
    this.eye = null; this.eyeX = 0; this.eyeEnd = () => { this.eye = null; };
    const peek = e => { if (!this.on || e.button > 0) return; if (this.eye !== null) return again(e, () => peek(e)); e.preventDefault(); this.eye = e.pointerId; this.eyeX = e.clientX; try { look.setPointerCapture(e.pointerId); } catch { } }; look.addEventListener('pointerdown', peek);
    addEventListener('pointermove', e => { if (e.pointerId !== this.eye) return; if (e.pointerType === 'mouse' && !e.buttons) return this.eyeEnd(); const d = e.clientX - this.eyeX; this.eyeX = e.clientX; if (this.on && d) onLook(d); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(n, e => { if (e.pointerId === this.id) end(); if (e.pointerId === this.eye) this.eyeEnd(); });
    buttons.forEach((b, i) => { b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (!this.on) return; if (aim.uses(i)) { if (this.aim) again(e, () => this.aimStart(i, b, e)); else this.aimStart(i, b, e); return; } b.classList.add('down'); try { b.setPointerCapture(e.pointerId); } catch { } onSkill(i); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => b.classList.remove('down'));
      b.addEventListener('pointermove', e => { const A = this.aim; if (A && A.id === e.pointerId) { e.preventDefault(); this.aimMove(e.clientX, e.clientY); } }); b.addEventListener('pointerup', e => { if (this.aim?.id === e.pointerId) { this.aimMove(e.clientX, e.clientY); this.aimEnd(true); } }); for (const n of ['pointercancel', 'lostpointercapture']) b.addEventListener(n, e => { if (this.aim?.id === e.pointerId) this.aimEnd(false); }); });
    this.end = end; const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''), SK = { KeyJ: 0, KeyK: 1, KeyL: 2 };
    addEventListener('keydown', e => { if (!this.on || typing()) return; if (/^(Key[WASD]|Arrow)/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); } if (e.code === 'Escape') this.aimEnd(false); if (e.code in SK && !e.repeat) { const i = SK[e.code]; if (aim.uses(i)) this.aimStart(i, buttons[i], null); else onSkill(i); } }); addEventListener('keyup', e => { if (this.aim?.id === 'key' && SK[e.code] === this.aim.i) this.aimEnd(true); this.keys.delete(e.code); }); const off = () => { this.keys.clear(); end(); this.eyeEnd(); this.aimEnd(false); }; addEventListener('blur', off); addEventListener('pagehide', off); document.addEventListener('visibilitychange', () => { if (document.hidden) off(); });
    // 擋掉手機的縮放、捲動、長按選單
    for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(n, e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) e.preventDefault(); }, { passive: false }); document.addEventListener('touchmove', e => { if (e.touches.length > 1 || this.on) e.preventDefault(); }, { passive: false }); let last = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - last < 320 && !e.target.closest?.('button,input,a,label')) e.preventDefault(); last = n; }, { passive: false });
  }
  enable(v) { if (this.on === v) return; this.on = v; if (!v) { this.keys.clear(); this.end(); this.eyeEnd(); this.aimEnd(false); } }
  aimStart(i, b, e) { if (this.aim || !this.aimer.start(i)) return; const r = b.getBoundingClientRect(); this.aim = { i, b, id: e ? e.pointerId : 'key', ox: e ? e.clientX : 0, oy: e ? e.clientY : 0, dx: 0, dy: 0, drag: false, out: false, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; b.classList.add('down'); if (e) try { b.setPointerCapture(e.pointerId); } catch { } this.aimer.show(this.aim); }
  /** 拖超過 14 像素才算有瞄準；回到按下的位置就變回輕點 */
  aimMove(x, y) { const A = this.aim; A.dx = x - A.ox; A.dy = y - A.oy; A.drag = Math.hypot(A.dx, A.dy) > 14; A.out = this.aimer.inCancel(x, y); this.aimer.show(A); }
  aimEnd(fire) { const A = this.aim; if (!A) return; if (A.id === 'key') this.aimKeys(); this.aim = null; A.b.classList.remove('down'); this.aimer.show(null); if (fire && !A.out) this.aimer.fire(A); }
  /** 沖天炮：方向鍵就是方向。鞭炮：方向鍵慢慢移動落點，從年獸的位置開始 */
  aimKeys(dt = 0) {
    const A = this.aim, K = this.keys; if (A?.id !== 'key') return; const x = K.has('ArrowRight') - K.has('ArrowLeft'), y = K.has('ArrowDown') - K.has('ArrowUp'); if (!x && !y) return; const from = this.aimer.from(A);
    if (from) { if (!A.drag) [A.dx, A.dy] = from; A.dx += x * dt * 70; A.dy += y * dt * 70; const k = Math.min(1, AIM_R / (Math.hypot(A.dx, A.dy) || 1)); A.dx *= k; A.dy *= k; } else { A.dx = x * 50; A.dy = y * 50; } A.drag = true; this.aimer.show(A);
  }
  /** 螢幕方向：x 右、y 上，長度 0～1 */
  read() { const K = this.aim?.id === 'key' ? new Set([...this.keys].filter(k => k[0] === 'K')) : this.keys; if (K.size) { const x = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0), y = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0), l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; } return { x: this.x, y: -this.y }; }
}
