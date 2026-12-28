// 輸入：左半邊浮動搖桿、右邊三顆技能鈕（各記各的手指，可同時按）、電腦鍵盤 WASD＋J/K/L。
// aim＝拖曳瞄準的技能：按住拖曳、放開發射、拖到取消區放開不發射。沖天炮選方向，輕點朝面向；鞭炮選方向和距離，輕點丟向年獸。
// 鍵盤：按住 L＋方向鍵選沖天炮方向；按住 K＋方向鍵移動鞭炮落點；Esc 取消。
/** 拖曳多遠算最遠（像素） */
export const AIM_R = 62;
export class Input {
  constructor({ zone, stick, knob, buttons, onSkill, aim }) {
    this.aimer = aim; this.aim = null;
    this.x = this.y = 0; this.id = null; this.keys = new Set(); this.on = false; this.onSkill = onSkill; this.stick = stick; this.knob = knob; const R = 52;
    const put = (dx, dy) => { const l = Math.hypot(dx, dy), k = l > R ? R / l : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; const m = Math.min(1, l / R), d = m < .14 ? 0 : m; this.x = l ? dx / l * d : 0; this.y = l ? dy / l * d : 0; };
    const end = () => { this.id = null; this.x = this.y = 0; knob.style.transform = ''; stick.classList.remove('hold'); stick.style.left = stick.style.top = ''; };
    zone.addEventListener('pointerdown', e => { if (!this.on || this.id !== null || e.button > 0) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { } const b = zone.getBoundingClientRect(); this.ox = Math.min(b.right - 40, Math.max(b.left + 66, e.clientX)); this.oy = Math.min(b.bottom - 66, Math.max(b.top + 66, e.clientY)); stick.classList.add('hold'); stick.style.left = this.ox - b.left + 'px'; stick.style.top = this.oy - b.top + 'px'; put(e.clientX - this.ox, e.clientY - this.oy); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.id) { e.preventDefault(); put(e.clientX - this.ox, e.clientY - this.oy); } }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, e => { if (e.pointerId === this.id) end(); });
    buttons.forEach((b, i) => { b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (!this.on) return; if (aim.uses(i)) { this.aimStart(i, b, e); return; } b.classList.add('down'); try { b.setPointerCapture(e.pointerId); } catch { } onSkill(i); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => b.classList.remove('down'));
      b.addEventListener('pointermove', e => { const A = this.aim; if (A && A.id === e.pointerId) { e.preventDefault(); this.aimMove(e.clientX, e.clientY); } }); b.addEventListener('pointerup', e => { if (this.aim?.id === e.pointerId) { this.aimMove(e.clientX, e.clientY); this.aimEnd(true); } }); for (const n of ['pointercancel', 'lostpointercapture']) b.addEventListener(n, e => { if (this.aim?.id === e.pointerId) this.aimEnd(false); }); });
    this.end = end; const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''), SK = { KeyJ: 0, KeyK: 1, KeyL: 2 };
    addEventListener('keydown', e => { if (!this.on || typing()) return; if (/^(Key[WASD]|Arrow)/.test(e.code)) { this.keys.add(e.code); e.preventDefault(); } if (e.code === 'Escape') this.aimEnd(false); if (e.code in SK && !e.repeat) { const i = SK[e.code]; if (aim.uses(i)) this.aimStart(i, buttons[i], null); else onSkill(i); } }); addEventListener('keyup', e => { if (this.aim?.id === 'key' && SK[e.code] === this.aim.i) this.aimEnd(true); this.keys.delete(e.code); }); addEventListener('blur', () => { this.keys.clear(); end(); this.aimEnd(false); });
    // 擋掉手機的縮放、捲動、長按選單
    for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dragstart', 'selectstart']) document.addEventListener(n, e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) e.preventDefault(); }, { passive: false }); document.addEventListener('touchmove', e => { if (e.touches.length > 1 || this.on) e.preventDefault(); }, { passive: false }); let last = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - last < 320 && !e.target.closest?.('button,input,a,label')) e.preventDefault(); last = n; }, { passive: false });
  }
  enable(v) { if (this.on === v) return; this.on = v; if (!v) { this.keys.clear(); this.end(); this.aimEnd(false); } }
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
