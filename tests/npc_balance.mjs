// NPC 平衡統計：固定亂數，全部由 NPC 對打。node tests/npc_balance.mjs [每組局數，預設 60] [old|butt|gift|push，預設 push]。old＝頂 108 度、沒紅包；butt＝頂 180 度、沒紅包；gift＝再加紅包；push＝再加炸到往後推和暈眩，也就是現在的規則。使用者 2026-12-30 決定年獸血量加高、躺 4 秒，接受電腦對打時一般人勝率較低，所以 4 對 1 不再要求 35%～65%，只印出來。還會失敗的情況：4 對 1 有一方完全贏不了或一般人贏超過 65%；全部加起來有一方沒贏過；有一局不會結束；年獸一滴血都沒掉
import { Sim } from '../js/sim.js'; import { botThink } from '../js/bot.js';
import { NIAN } from '../js/config.js';
const N = +process.argv[2] || 60, MODE = process.argv[3] || 'push', T0 = Date.now(); const GIFTS = ['cool', 'reset', 'big', 'small', 'refresh', 'triple', 'huge']; let bad = 0, worst = 0, all = 0, games = 0; const no = t => { bad++; console.log('✗ ' + t); }; if (MODE === 'old') NIAN.butt.angle = Math.PI * .6; if (MODE !== 'push') { NIAN.push.dist = 0; NIAN.stun.time = 0; } if (MODE === 'old' || MODE === 'butt') Sim.prototype.dropGift = () => { };
for (const [h, k] of [[4, 1], [1, 1], [2, 1], [3, 1], [4, 2], [5, 2], [6, 2], [8, 2], [8, 3], [9, 3], [12, 4], [16, 4], [20, 5], [24, 6]]) {
  let seed = 7; Math.random = () => { let t = seed = seed + 0x6D2B79F5 >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  let win = 0, hp = 0, time = 0, steps = 0, ms = 0; const c = {}; for (let g = 0; g < N; g++) {
    const P = [...Array(h + k)].map((_, i) => ({ id: i + 1, role: i < k ? 'nian' : 'human' })), s = Sim.create(P, g + 1), mem = P.map(() => ({}));
    let turn = 0; while (s.s.phase !== 'end') { if (++turn > 3000) { no(`${h} 對 ${k} 第 ${g + 1} 局沒有結束`); break; } const t = performance.now(); P.forEach((p, i) => botThink(s, p.id, mem[i])); ms += performance.now() - t; steps++; s.step(); for (const e of s.take()) { const n = e.t + (e.kind ? ':' + e.kind : ''); c[n] = (c[n] || 0) + 1; } }
    if (s.s.winner === 'human') win++; const l = s.s.actors.filter(a => a.role === 'nian'); hp += l.reduce((t, a) => t + a.hp, 0) / l.reduce((t, a) => t + a.hpMax, 0); time += 60 - s.s.left;
  }
  const p = win / N, a = n => ((c[n] || 0) / N).toFixed(1); worst = Math.max(worst, ms / steps); all += win; games += N; if (h === 4 && k === 1) { if (p < .35) console.log('  4 對 1 低於原本的 35% 目標：使用者 2026-12-30 接受'); if (win === 0 || p > .65) no('4 對 1 一般人勝率 ' + (p * 100).toFixed(0) + '%'); } if (hp / N > .98) no(`${h} 對 ${k} 年獸幾乎沒掉血`);
  console.log(`一般人 ${h} 對年獸 ${k}：一般人贏 ${win}/${N}（${(p * 100).toFixed(0)}%），年獸剩血 ${(hp / N * 100).toFixed(0)}%，平均 ${(time / N).toFixed(0)} 秒｜每局 炸中 ${a('hit')}（鞭炮 ${a('throw')}、沖天炮 ${a('rocket')}）、撞飛 ${a('knock:charge')}/${a('charge')}、頂飛 ${a('knock:butt')}/${a('butt')}、變澎 ${a('puff')} 反彈 ${a('reflect:cracker')}+${a('reflect:rocket')}、衝刺 ${a('dash')}、撿羊毛 ${a('pickup')}、紅包 ${GIFTS.map(k => k + ' ' + a('gift:' + k)).join(' ')}`);
}
console.log(`NPC 思考最多每步 ${worst.toFixed(3)} 毫秒（每步 33 毫秒），共 ${((Date.now() - T0) / 1000).toFixed(0)} 秒`); if (all === 0 || all === games) no('有一方一局都沒贏'); process.exit(bad ? 1 : 0);
