// 選造型：圖片用遊戲裡的模型當場拍（不用另外下載），等待室、配對、電腦模式共用同一種選單。
import * as T from 'three';
import { Human } from './view_actors.js';
import { LIGHT } from './map.js';

export const SKIN_NAME = ['沖天炮', '煙火師', '舞獅', '蜂炮'];
const PIC = [], W = 168, H = 200;
/** 載入完、第一格畫面之前拍一次：借主畫布畫四個人，馬上抄下來。拍不成就只顯示名字 */
export function shoot(view) {
  const r = view.r, size = r.getSize(new T.Vector2()), dpr = r.getPixelRatio(), s = new T.Scene(), cam = new T.PerspectiveCamera(17.5, W / H, .1, 20), sh = r.shadowMap.enabled; s.background = new T.Color('#e9a45e'); s.add(new T.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.hemi * 1.15)); const d = new T.DirectionalLight('#fff0da', LIGHT.power * .8); d.position.set(2, 3, 4); s.add(d); cam.position.set(0, 1.2, 4.1); cam.lookAt(0, 1.08, 0);
  try {
    r.shadowMap.enabled = false; r.setPixelRatio(1); r.setSize(W, H, false);
    SKIN_NAME.forEach((_, i) => { const o = new Human(i); o.group.rotation.y = .32; o.t = 0; for (let k = 0; k < 3; k++) o.update(.05, { act: 'idle', actT: 0, vx: 0, vz: 0 }); s.add(o.group); r.render(s, cam); const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(r.domElement, 0, 0, W, H); PIC[i] = c.toDataURL('image/webp', .85); s.remove(o.group); o.dispose(); });
  } catch (e) { console.error(e); } finally { r.shadowMap.enabled = sh; r.setPixelRatio(dpr); r.setSize(size.x, size.y, false); }
}
const el = (t, c) => { const e = document.createElement(t); if (c) e.className = c; return e; };
/** 一小張人像；i 是 null 就畫問號（還沒選，開始時自動分配） */
export function face(i) { const e = el('i', 'sface'); if (Number.isInteger(i)) { const k = (i % 4 + 4) % 4; e.style.backgroundImage = PIC[k] ? `url(${PIC[k]})` : ''; e.title = SKIN_NAME[k]; } else { e.textContent = '？'; e.title = '自動分配'; } return e; }
/** 四張圖點了就換，再點一次取消（自動分配）。回傳更新用的函式 */
export function picker(box, on) {
  const b = SKIN_NAME.map((n, i) => { const e = el('button'), t = el('span'); e.type = 'button'; t.textContent = n; e.append(face(i), t); e.addEventListener('click', () => on(e.classList.contains('on') ? null : i)); return e; }); box.classList.add('skins'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', '選造型'); box.replaceChildren(...b);
  return v => b.forEach((e, i) => { e.classList.toggle('on', i === v); e.setAttribute('aria-pressed', i === v); });
}
