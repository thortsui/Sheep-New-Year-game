// 規則測試：node tests/sim.mjs（約 2 秒，不用網路）
import assert from 'node:assert/strict';
import { Sim, DT, speedOf, landing, warnsOf, seenBy, pack, unpack, packInput, unpackInput, cdMax, pose, scaleOf, rateOf, giftsBy, coast, twins, held, reach, advance } from '../js/sim.js';
import { botThink } from '../js/bot.js';
import { ARENA, HUMAN, NIAN, GAME, GIFT, suggestNian, nianHp, nianFast, coolScale } from '../js/config.js';
import { cleanName, blankName, saveName, loadName } from '../js/session.js';
let n = 0, bad = 0; const test = (t, f) => { try { f(); n++; console.log('  通過', t); } catch (e) { bad++; console.log('✗ 失敗', t, '\n', e.message, e.stack.split('\n')[2]); } };
/** ids 1.. 是年獸，10.. 是一般人；直接放到指定位置並跳過倒數 */
const make = (nians, humans) => { const P = [...nians.map((_, i) => ({ id: i + 1, role: 'nian' })), ...humans.map((_, i) => ({ id: i + 10, role: 'human' }))], s = Sim.create(P, 7); s.s.phase = 'play'; s.s.pre = 0; nians.forEach((p, i) => Object.assign(s.actor(i + 1), { x: p[0], z: p[1], yaw: p[2] ?? 0 })); humans.forEach((p, i) => Object.assign(s.actor(i + 10), { x: p[0], z: p[1], yaw: p[2] ?? 0 })); return s; };
const run = (s, sec, f) => { const ev = []; for (let i = 0; i < Math.round(sec / DT); i++) { f && f(s, i); s.step(); ev.push(...s.take()); } return ev; }, near = (a, b, e = .12) => assert.ok(Math.abs(a - b) <= e, `${a} 應該接近 ${b}`), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), has = (ev, t) => ev.filter(e => e.t === t);

test('血量公式：每位一般人 3 滴、每多一人再加 1 滴，多隻平分、無條件進位，每隻最少 3 滴', () => {
  const hp = (h, k) => Sim.create([...Array(h + k)].map((_, i) => ({ id: i + 1, role: i < k ? 'nian' : 'human' }))).s.actors[0].hp;
  assert.deepEqual([hp(1, 1), hp(2, 1), hp(4, 1), hp(5, 1), hp(8, 1), hp(10, 1), hp(29, 1)], [3, 7, 15, 19, 31, 39, 115]); assert.deepEqual([hp(8, 2), hp(4, 2), hp(7, 2), hp(6, 3), hp(1, 3), hp(3, 2), hp(24, 6)], [16, 8, 14, 8, 3, 6, 16]); assert.equal(nianHp(10, 3), 13); assert.equal(nianHp(0, 1), 3);
  { const s = Sim.create([...Array(30)].map((_, i) => ({ id: i + 1, role: i ? 'human' : 'nian' }))), a = unpack(pack(s.s)).actors[0]; assert.deepEqual([a.hp, a.hpMax], [115, 115], '血量最多時打包不會壞'); }
  for (let n = 2; n <= 30; n++) for (let k = 1; k < n; k++) assert.equal(nianHp(n - k, k), Math.max(3, Math.ceil(((n - k) * 4 - 1) / k)));
});
test('年獸數量建議與冷卻隨人數縮短', () => { assert.deepEqual([2, 5, 6, 10, 11, 15, 16, 20, 21, 25, 26, 30].map(suggestNian), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]); assert.equal(coolScale(4), 1); near(coolScale(5), .94, 1e-9); near(coolScale(11), .58, 1e-9); assert.equal(coolScale(50), .5); assert.deepEqual(cdMax('human', 11), [4, 3, 6]); near(cdMax('nian', 9)[0], 3.5, 1e-9); });
test('冷卻時間：衝撞5 頂0 變澎10；衝刺4 鞭炮3 沖天炮6', () => {
  for (const [who, i, cd, act] of [[1, 0, 5, 1.05], [1, 1, 0, NIAN.butt.total], [1, 2, 10, 1.5], [10, 0, 4, .25], [10, 1, 3, .35], [10, 2, 6, .75]]) { const s = make([[0, -8]], [[-11, 11, Math.PI]]); assert.ok(s.skill(who, i)); let t = 0; while (!s.skill(who, i) && t < 20) { s.step(); t += DT; } near(t, Math.max(cd, act), .08); }
});
test('動作途中不能用別的技能；倒數和結束不能用', () => { const s = make([[0, -8]], [[0, 11, Math.PI]]); s.skill(1, 0); assert.equal(s.skill(1, 1), false); s.s.phase = 'countdown'; assert.equal(s.skill(10, 0), false); s.s.phase = 'end'; assert.equal(s.skill(10, 0), false); assert.equal(s.skill(10, 7), false); assert.equal(s.skill(99, 0), false); });
test('衝撞：按下馬上衝，沒有前搖、沒有預警；最遠 16 公尺，衝加收招約 0.5 秒，路上每個人都撞飛，旁邊和後面的不會', () => {
  const s = make([[-4, -12.5, 0]], [[-4, -10.5], [-3, -6], [-4.9, -1.2], [-4, 3], [-4, 5.3], [-2.4, -6], [4, 4]]), a = s.actor(1), ev = []; let t = 0, z = a.z; const zs = []; assert.ok(s.skill(1, 0)); assert.equal(a.act, 'charge'); ev.push(...s.take()); s.step(); ev.push(...s.take()); assert.ok(a.z - z > 1.4, '第一步就要衝出去'); assert.equal(s.skill(1, 1), false); t = DT;
  while (a.act !== 'idle') { assert.equal(warnsOf(s.s).length, 0); zs.push([a.act, a.z]); s.input(1, 1, 0, 1); s.step(); ev.push(...s.take()); t += DT; } near(a.z, -12.5 + 16, .001); near(a.x, -4, .001); near(t, .5, .035); assert.equal(NIAN.charge.time + NIAN.charge.back, .5); assert.ok(zs.filter(q => q[0] === 'charge_end').length >= 4, '收招時不能走路'); assert.equal(has(ev, 'charge').length, 1);
  assert.deepEqual(has(ev, 'knock').map(e => e.id).sort(), [10, 11, 12, 13]); assert.equal(a.knocks, 4); near(a.cd[0], cdMax('nian', 7)[0] - t, .01);
});
test('衝撞畫面推算 coast：不會推過終點，也不會穿過障礙物；快照存得下衝撞的速度', () => {
  const s = make([[4, -12, 0]], [[-9, 9]]), a = s.actor(1); s.skill(1, 0); run(s, .1); const c = unpack(pack(s.s)).actors[0]; near(c.vz, 16 / .35, .1); near(coast(c, .1).z, a.z + 4.57, .05); near(coast(c, 2).z, 4, .02); run(s, .3); assert.equal(a.act, 'charge_end'); assert.deepEqual(coast(a, 1), { x: a.x, z: a.z }); const q = make([[0, -8, 0]], [[-9, 9]]); q.skill(1, 0); q.step(); assert.ok(coast(q.actor(1), 1).z < -1.8); });
test('被衝撞飛非常遠：空曠處約 20 公尺，不出場、不卡在障礙物裡', () => {
  const s = make([[4, -12, 0]], [[4, -9]]), h = s.actor(10), z = h.z; s.knock(h, s.actor(1), 0, 'charge'); run(s, 1.5); assert.ok(h.z - z > 19 && h.z - z < 21.5, `飛了 ${h.z - z}`);
  for (let i = 0; i < 300; i++) { const q = make([[0, -4]], [[Math.sin(i * 7) * 12, Math.cos(i * 3) * 12]]), a = q.actor(10); q.bump(); run(q, .05); q.knock(a, q.actor(1), i * .37, 'charge'); run(q, 1.6); assert.equal(a.act, 'down'); assert.ok(Math.abs(a.x) <= 13.01 && Math.abs(a.z) <= 13.01); assert.ok(!ARENA.blocks.some(b => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - b.hx), Math.max(0, Math.abs(a.z - b.z) - b.hz)) < HUMAN.r - .01), '卡在障礙物'); }
});
test('衝撞被障礙物擋下，不會穿過去', () => { const s = make([[0, -6, 0]], [[8, 11]]); s.skill(1, 0); run(s, 1.5); assert.ok(s.actor(1).z <= -ARENA.blocks[0].hz - NIAN.r + .01); });
test('頂：按下立刻只打正前方扇形 2.4 公尺，打飛後從被打到算 4 秒才能動、起身 1 秒內不再被擊退', () => {
  const s = make([[4, 0, 0]], [[4, 2], [4, -2], [4, 3.2]]), h = s.actor(10); s.skill(1, 1); const ev = s.take(); assert.equal(has(ev, 'butt').length, 1); assert.equal(has(run(s, .1), 'knock').length, 0, '收招時不會再打人'); assert.deepEqual(has(ev, 'knock').map(e => e.id), [10]);
  run(s, .3); assert.equal(h.act, 'fly'); assert.ok(h.y > .8); let t = 0; while (h.act === 'fly') { s.step(); t += DT; } assert.ok(h.z > 9, '要被打退 9 公尺左右'); let d = 0; while (h.act === 'down') { s.step(); d += DT; } near(d + t + .4, HUMAN.up, .05);
  s.take(); assert.equal(s.knock(h, s.actor(1), 0, 'butt'), false); run(s, .9); assert.equal(s.knock(h, s.actor(1), 0, 'butt'), false); run(s, .2); assert.equal(s.knock(h, s.actor(1), 0, 'butt'), true);
});
test('衝刺：往面對方向 4 公尺、0.25 秒', () => { const s = make([[0, -10]], [[4, 0, Math.PI / 2]]); s.skill(10, 0); const x = s.actor(10).x; s.actor(1).x = -8; run(s, .3); near(s.actor(10).x - x, 4, .02); });
test('鞭炮：瞄最近的活年獸按下當時的位置，準備 0.4 秒加飛 0.35 秒，拋物線，扣 1 滴、掉羊毛', () => {
  const s = make([[-9, -9], [3, 3]], [[3, 10, 0]]); s.skill(10, 1); near(s.s.shots[0].tx, 3, .01); near(s.s.shots[0].tz, 3, .01); run(s, .4 + .5 * .35); const y = pose(s.s.shots[0]).y; assert.ok(y > 3 && y < 3.5, '最高點 ' + y); const ev = run(s, .13); assert.equal(has(ev, 'boom').length, 0); ev.push(...run(s, .1)); assert.equal(has(ev, 'boom').length, 1); assert.equal(s.actor(2).hp, s.actor(2).hpMax - 1); assert.equal(s.actor(10).hits, 1); assert.equal(s.s.wools.length, 1);
  const q = make([[3, 3]], [[3, 10, 0]]); q.skill(10, 1); run(q, .2); q.actor(1).x = 6.5; q.actor(1).z = 3; run(q, 1.3); assert.equal(q.actor(1).hp, q.actor(1).hpMax, '走開就不會被炸到');
});
test('鞭炮瞄準：丟在指定的地方，臉朝落點，炸得到那裡的年獸；輕點不限距離', () => {
  const s = make([[-9, -9], [6, 2]], [[3, 10, 0]]); assert.ok(s.skill(10, 1, 0, { x: 6.5, z: 2.5 })); const q = s.s.shots[0]; near(q.tx, 6.5, 1e-9); near(q.tz, 2.5, 1e-9); near(s.actor(10).yaw, Math.atan2(3.5, -7.5), 1e-9); near(warnsOf(s.s)[0].x, 6.5, 1e-9); run(s, 1.25); assert.equal(s.actor(2).hp, s.actor(2).hpMax - 1); assert.equal(s.actor(1).hp, s.actor(1).hpMax);
  const f = make([[-12, -12]], [[12, 12, 0]]); f.skill(10, 1); near(f.s.shots[0].tx, -12, .01); near(f.s.shots[0].tz, -12, .01); near(f.actor(10).yaw, 0, 1e-9);
});
test('鞭炮瞄準：超過最遠距離就落在同方向最遠處，不出場；亂填的落點不能丟', () => {
  const s = make([[-9, -9]], [[-10, 10, 0]]), a = s.actor(10); s.skill(10, 1, 0, { x: 13, z: 10 }); near(s.s.shots[0].tx, -10 + HUMAN.throw.max, 1e-9); near(s.s.shots[0].tz, 10, 1e-9);
  for (let i = 0; i < 500; i++) { const p = { x: Math.sin(i) * 13, z: Math.cos(i * 2.3) * 13 }, t = landing(p, Math.sin(i * 5) * 1e4, Math.cos(i * 3) * 1e4); assert.ok(Math.abs(t.x) <= 13 && Math.abs(t.z) <= 13 && dist(p, t) <= HUMAN.throw.max + 1e-9); }
  for (const to of [{ x: NaN, z: 0 }, { x: 0, z: Infinity }, { x: '3', z: 1 }, { x: 1 }, {}]) { const q = make([[3, 3]], [[3, 9]]); assert.equal(q.skill(10, 1, 0, to), false); assert.equal(q.s.shots.length, 0); assert.equal(q.actor(10).cd[1], 0); } assert.equal(a.act, 'throw');
});
test('年獸跑速看一般人數：1 人 2 倍、2 人 2.2 倍、每多一人平均增加、10 人以上 4 倍；變澎時再乘 0.55，縮小再乘 2；一般人不變', () => {
  for (const [n, k] of [[1, 2], [2, 2.2], [5, 2.875], [6, 3.1], [10, 4], [20, 4], [29, 4]]) { near(nianFast(n), k, 1e-9); near(speedOf('nian', 'run', '', n), 4.6 * k, 1e-9); near(speedOf('nian', 'puff', '', n), 4.6 * k * .55, 1e-9); near(speedOf('nian', 'run', 'small', n), 4.6 * k * 2, 1e-9); assert.equal(speedOf('human', 'run', '', n), 4.6);
    const s = make([[-3.5, -12]], [...Array(n)].map((_, i) => [3.5 + i * .3, -12])); run(s, .5, () => { s.input(1, 0, 1, 0); s.input(10, 0, 1, 0); }); near((s.actor(1).z + 12) / (s.actor(10).z + 12), k, .02); const u = new Sim(unpack(pack(s.s))), z = u.actor(1).z; u.input(1, 0, 1, 0); run(u, .1); near(u.actor(1).z - z, 4.6 * k * .1, .02); u.remove(10); assert.equal(u.s.humans, n, '有人離開，跑速不變'); }
});
test('倒下的年獸不會被瞄準', () => { const s = make([[3, 3], [-9, -9]], [[3, 10]]); s.actor(1).act = 'dead'; s.skill(10, 1); near(s.s.shots[0].tx, -9, .01); });
test('沖天炮：準備 0.6 秒，直線飛，打中扣血；射程 16 公尺；障礙物會擋', () => {
  const s = make([[4, -4]], [[4, 8, Math.PI]]); s.skill(10, 2); run(s, .55); assert.ok(held(s.s.shots[0])); run(s, .1); assert.equal(s.s.shots.length, 1); assert.ok(!held(s.s.shots[0])); run(s, .3); assert.equal(s.actor(1).hp, s.actor(1).hpMax - 1);
  const f = make([[-8, -12]], [[4, 12, Math.PI]]); f.skill(10, 2); const b = has(run(f, 2), 'boom')[0]; near(b.z, 12 - 16, 1e-6);
  const w = make([[0, -5]], [[0, 6, Math.PI]]); w.skill(10, 2); run(w, 2); assert.equal(w.actor(1).hp, w.actor(1).hpMax);
});
test('連續爆炸：年獸被炸到後沒有無敵，同時四顆就扣 4 滴', () => { const s = make([[3, 3]], [[3, 9], [2, 9], [4, 9], [5, 9]]); for (let i = 10; i < 14; i++) s.skill(i, 1); run(s, 1.3); assert.equal(s.actor(1).hp, s.actor(1).hpMax - 4); });
const THROW = HUMAN.throw.warn + HUMAN.throw.time;
test('變澎：免疫，鞭炮反彈回丟的人，只擊退；反彈後的預警算年獸的', () => {
  const s = make([[3, 0]], [[3, 7]]); s.skill(10, 1); run(s, .7); s.skill(1, 2); let warn = null; const ev = run(s, 1.8, s => { const q = s.s.shots.find(q => q.reflected); if (q) warn = warnsOf(s.s).find(w => w.id === 's' + q.id); });
  assert.equal(has(ev, 'reflect').length, 1); assert.equal(s.actor(1).hp, s.actor(1).hpMax); assert.deepEqual(has(ev, 'knock').map(e => [e.id, e.by, e.kind]), [[10, 1, 'reflect']]); assert.equal(warn.side, 'nian'); assert.equal(s.actor(1).knocks, 1);
});
test('變澎：沖天炮反彈回射的人', () => { const s = make([[4, -2]], [[4, 6, Math.PI]]); s.skill(10, 2); run(s, .4); s.skill(1, 2); const ev = run(s, 1.4); assert.equal(has(ev, 'reflect').length, 1); assert.equal(s.actor(1).hp, s.actor(1).hpMax); assert.equal(has(ev, 'knock')[0].id, 10); });
test('變澎把旁邊的人往四面彈開約 5 公尺，遠的人、別的年獸和漏氣後不受影響', () => {
  const s = make([[4, -9], [5.8, -9]], [[4, -7.5], [2.6, -9], [4, -5]]), [a, b, c] = [10, 11, 12].map(i => s.actor(i)); s.skill(1, 2); assert.equal(has(run(s, .05), 'knock').length, 0, '還在縮的時候不彈'); const ev = has(run(s, .2), 'knock');
  assert.deepEqual(ev.map(e => [e.id, e.kind, e.by]), [[10, 'puff', 1], [11, 'puff', 1]]); assert.equal(c.act, 'idle'); assert.equal(s.actor(2).act, 'idle'); assert.equal(s.actor(1).knocks, 2); run(s, .8); near(a.z, -2.5, .3); near(a.x, 4, .1); near(b.x, -2.4, .3); near(b.z, -9, .1);
  const q = make([[4, -9]], [[4, -5]]), h = q.actor(10); q.skill(1, 2); run(q, .5); h.z = -7.6; assert.equal(has(run(q, .1), 'knock').length, 1, '脹著的時候靠過來也會彈開');
  const e = make([[4, -9]], [[4, -5]]); e.skill(1, 2); run(e, 1.3); e.actor(10).z = -7.6; assert.equal(has(run(e, .3), 'knock').length, 0, '漏氣後不彈');
});
/* ---------- 斷招 ---------- */
/** 打飛一般人的五種方法：做完前置，回傳「現在打」的函式 */
const HITS = {
  衝撞: s => { const n = s.actor(1); Object.assign(n, { x: 3, z: 2.2, yaw: 0, act: 'charge', actT: 0 }); }, 頂: s => { const n = s.actor(1); Object.assign(n, { x: 3, z: 2, yaw: 0, act: 'idle', actT: 0, cd: [0, 0, 0] }); s.skill(1, 1, 0); },
  變澎: s => { const n = s.actor(1); Object.assign(n, { x: 3, z: 2, act: 'puff', actT: .2 }); }, 變大: s => { const n = s.actor(1); Object.assign(n, { x: 3, z: 2.6, buff: 'big', buffT: 5 }); },
  反彈的炮: s => { s.s.shots.push({ id: 900, kind: 'cracker', owner: 11, reflected: true, big: false, by: 1, x: 3, z: 3.5, y0: .3, tx: 3, tz: 3.5, high: 2, t: .9, dur: .9, yaw: 0, gone: 0, range: 0 }); },
};
const cutBy = (how, i, buff, wait) => { const s = make([[-9, -9]], [[3, 4, 0], [-9, 9]]), a = s.actor(10); if (buff) Object.assign(a, { buff, buffT: 9 }); s.s.left = 58; assert.ok(s.skill(10, i, 0, i === 1 ? { x: 3, z: 9 } : undefined)); run(s, wait); s.take(); const cd = a.cd[i]; HITS[how](s); const e = run(s, .1); return { s, a, e, cd, k: has(e, 'knock').filter(q => q.id === 10) }; };
for (const how of Object.keys(HITS)) test('斷招（' + how + '）：沖天炮三條都不射、剛丟的鞭炮連預警一起消失，冷卻不退', () => {
  for (const buff of ['', 'triple', 'huge']) {
    const r = cutBy(how, 2, buff, .2); assert.equal(r.k.length, 1); assert.equal(r.k[0].cut, 2); assert.equal(r.a.act, 'fly'); assert.ok(r.a.cd[2] > r.cd - .15 && r.a.cd[2] > 5, '冷卻不退'); const e = run(r.s, 3.5); assert.equal(has(e, 'rocket').length, 0); assert.equal(has(e, 'boom').filter(b => b.by === 10).length, 0); assert.ok(!r.s.s.shots.some(q => q.owner === 10));
    const t = cutBy(how, 1, buff, .2); assert.equal(t.k[0].cut, 1); assert.ok(!t.s.s.shots.some(q => q.owner === 10), '鞭炮要消失'); assert.ok(!warnsOf(t.s.s).some(w => w.side === 'human'), '預警圈要消失'); assert.ok(t.a.cd[1] > 2.5); assert.equal(has(run(t.s, 2), 'boom').filter(b => b.by === 10).length, 0);
  }
});
for (const how of Object.keys(HITS)) test('斷招（' + how + '）：衝刺中被打到就停下並被打飛，計入撞飛次數，冷卻不退', () => {
  for (const after of [0, .1, .2]) { const s = make([[-9, -9]], [[3, 4, 0], [-9, 9]]), a = s.actor(10); s.s.left = 58; assert.ok(s.skill(10, 0, 0)); run(s, after); Object.assign(a, { x: 3, z: 4 }); assert.equal(a.act, 'dash'); HITS[how](s); s.step(); const k = has(s.take(), 'knock').filter(q => q.id === 10); assert.equal(k.length, 1, after + ' 秒'); assert.equal(k[0].cut, 0); assert.equal(a.act, 'fly'); assert.ok(a.cd[0] > 3.5); assert.equal(s.actor(1).knocks, 1); const left = a.cd[0]; run(s, 2.5); assert.equal(a.act, 'down'); near(a.cd[0], left - 2.5, .05); }
});
test('衝撞：衝的時候被鞭炮、沖天炮炸不到，不扣血、不推、不暈、衝完全程；收招時會被炸傷和炸暈；頂的收招也會被炸暈，但那一下已經打出去', () => {
  const go = (kind, at, i = 0) => { const s = make([[3, -8, 0]], [[-9, 9], [-11, 11]]), n = s.actor(1); n.hp = n.hpMax = 12; assert.ok(s.skill(1, i, 0)); let left = false; const ev = []; for (let t = 0; t < 45; t++) { if (kind && !left && t * DT >= at - 1e-6) { left = true; s.boom({ id: 800, kind, owner: 10, reflected: false, big: false, yaw: -Math.PI / 2, x: n.x + 3, z: n.z }, { x: n.x + .5, y: 0, z: n.z + .3 }, HUMAN.throw.r); } s.step(); ev.push(...s.take()); } return { n, ev }; };
  const free = go(null).n; near(free.z, 8, .05);
  for (const kind of ['cracker', 'rocket']) { for (const at of [0, .1, .25]) { const r = go(kind, at), t = kind + ' ' + at; assert.equal(r.n.hp, 12, t); assert.equal(has(r.ev, 'guard').length, 1, t); assert.equal(has(r.ev, 'boom').length, 1, t); assert.equal(has(r.ev, 'hit').length + has(r.ev, 'wool').length + has(r.ev, 'stun').length, 0, t); near(r.n.x, free.x, 1e-6); near(r.n.z, free.z, 1e-6); } { const r = go(kind, .4); assert.equal(r.n.hp, 11, '收招可以炸'); assert.equal(has(r.ev, 'guard').length, 0); assert.equal(has(r.ev, 'stun').length, 1); }
    const b = go(kind, 0.03, 1); assert.equal(b.n.hp, 11); assert.equal(has(b.ev, 'stun').length, 1, '收招會被炸暈'); assert.equal(has(b.ev, 'butt').length, 1); }
});
test('斷招：丟完動作後在空中的鞭炮不受影響；連丟兩次只消失後一次；別人的、被彈回來的都留著；沒出招就沒有斷招', () => {
  const s = make([[-9, -9]], [[3, 4, 0], [-9, 9]]), a = s.actor(10); s.skill(10, 1, 0, { x: 3, z: 9 }); run(s, THROW + .04); assert.ok(['idle', 'run'].includes(a.act)); HITS.變澎(s); let e = run(s, .1); assert.equal(has(e, 'knock')[0].cut, -1); assert.equal(s.s.shots.length, 1); assert.equal(has(run(s, 1.2), 'boom').length, 1);
  const q = make([[-9, -9]], [[3, 4, 0], [-9, 9]]), b = q.actor(10); q.skill(10, 1, 0, { x: 3, z: 9 }); const old = q.s.shots[0].id; q.s.shots[0].dur = 1.2; /* 飛久一點，才會和下一顆同時在 */ run(q, THROW + .02); b.cd[1] = 0; assert.ok(q.skill(10, 1, 0, { x: 3, z: 9 })); q.skill(11, 1, 0, { x: -9, z: 3 }); const other = q.s.shots.at(-1).id; q.s.shots.push({ ...q.s.shots[1], id: 901, reflected: true, by: 1, tx: -9, tz: 0, t: 0, dur: .9 }); run(q, .1); HITS.變澎(q); e = run(q, .04); assert.equal(has(e, 'knock')[0].cut, 1); assert.deepEqual(q.s.shots.map(o => o.id).sort((x, y) => x - y), [old, other, 901].sort((x, y) => x - y));
});
test('斷招：打包接續後結果一樣，不會多出或漏掉鞭炮', () => { for (const wait of [.03, .1, .2, .33]) { const s = make([[-9, -9]], [[3, 4, 0], [-9, 9]]); s.actor(10).buff = 'triple'; s.actor(10).buffT = 9; s.skill(10, 1, 0, { x: 3, z: 9 }); run(s, wait); const c = new Sim(unpack(pack(s.s))); assert.equal(c.s.shots.length, 3); for (const o of [s, c]) { HITS.頂(o); run(o, .1); assert.equal(o.actor(10).act, 'fly'); assert.equal(o.s.shots.length, 0, wait + ' 秒'); } } });
/* ---------- 前搖：準備慢、飛得快 ---------- */
/** 從按下開始一步一步走，記下離手、爆炸各在第幾秒 */
const timing = (s, i, to, sec = 2) => { const o = {}; assert.ok(s.skill(10, i, undefined, to)); for (let k = 1; k <= sec / DT; k++) { s.step(); for (const e of s.take()) if (['throw', 'rocket', 'boom'].includes(e.t)) (o[e.t] ||= []).push(+(k * DT).toFixed(4)); } return o; };
test('前搖的數字：鞭炮準備 0.4、飛 0.35、共 0.75 秒；沖天炮準備 0.6 秒、每秒 60 公尺；收招很短；冷卻、範圍、距離沒動', () => {
  const T = HUMAN.throw, R = HUMAN.rocket; assert.deepEqual([T.warn, T.fly, T.r, T.max, T.high], [.4, .35, 1.8, 12, 2.6]); assert.ok(T.time <= .1); assert.deepEqual([R.warn, R.speed, R.range, R.boom, R.width], [.6, 60, 16, 1.2, .9]); assert.ok(R.time <= .25); assert.deepEqual(HUMAN.cd, [4, 3, 6]); assert.deepEqual([NIAN.puff.back.fly, NIAN.puff.back.speed], [.9, 22]);
});
test('鞭炮：0.4 秒離手、再飛 0.35 秒爆炸，離手前只有預警；近的遠的一樣久', () => {
  for (const to of [{ x: 3, z: 8 }, { x: 3, z: -2 }]) { const s = make([[-9, -9]], [[3, 10, Math.PI]]), o = timing(s, 1, to); assert.equal(o.throw.length, 1); near(o.throw[0], .4, .001); near(o.boom[0], .75, DT * .6); near(o.boom[0] - o.throw[0], .35, DT * .6); }
  const s = make([[-9, -9]], [[3, 10, Math.PI]]), a = s.actor(10); s.skill(10, 1, 0, { x: 3, z: 3 }); assert.ok(held(s.s.shots[0])); let w = warnsOf(s.s)[0]; assert.deepEqual([w.shape, w.x, w.z, w.side], ['circle', 3, 3, 'human']); near(w.t, 0, 1e-9); near(w.dur, .75, 1e-9); assert.equal(has(s.take(), 'throw').length, 0, '離手才發聲'); const id = w.id; run(s, .4); w = warnsOf(s.s)[0]; assert.equal(w.id, id); near(w.t, .4, .001); assert.equal(a.act, 'throw'); run(s, HUMAN.throw.time + .001); assert.equal(a.act, 'idle'); near(a.cd[1], 3 - .5, .04);
});
test('沖天炮：0.6 秒射出，準備時不能走；每秒 60 公尺；射出後很快能動', () => {
  const s = make([[-9, -9]], [[3.6, 11, Math.PI]]), a = s.actor(10), z = []; s.skill(10, 2); const w = warnsOf(s.s)[0]; assert.equal(w.shape, 'line'); near(w.t, 0, 1e-9); near(w.dur, .6, 1e-9); let at = 0, end = 0; for (let k = 1; k <= 60 && !end; k++) { s.input(10, 1, 0, 1); const x = a.x; s.step(); if (a.act === 'rocket_warn' || a.act === 'rocket') { assert.equal(a.x, x, '準備和收招時站著不動'); near(Math.abs(a.yaw), Math.PI, 1e-9); } const e = s.take(); if (has(e, 'rocket').length) at = k * DT; if (has(e, 'boom').length) end = k * DT; else if (at) z.push(s.s.shots[0].gone); }
  near(at, .6, .001); for (let i = 1; i < z.length; i++) near(z[i] - z[i - 1], 60 * DT, 1e-6); near(end - at, 16 / 60, DT); assert.equal(HUMAN.rocket.warn + HUMAN.rocket.time <= .75 + 1e-9, true);
});
test('邊走邊準備：丟鞭炮時能走，落點不變、從離手當下的位置飛出去，臉朝落點', () => {
  const s = make([[-9, -9]], [[2, 10, 0]]), a = s.actor(10); s.skill(10, 1, 0, { x: 4, z: 4 }); const y = a.yaw; near(y, Math.atan2(2, -6), 1e-9); let ev = run(s, .4, () => s.input(10, 1, 0, 1.5)); near(a.x - 2, 4.6 * .4, .001); assert.equal(a.yaw, y); const q = s.s.shots[0], e = has(ev, 'throw')[0]; near(q.x, a.x, 1e-9); near(e.x, a.x, 1e-9); assert.deepEqual([q.tx, q.tz, q.t], [4, 4, 0]); ev = run(s, .5, () => s.input(10, 1, 0, 1.5)); const b = has(ev, 'boom')[0]; near(b.x, 4, 1e-6); near(b.z, 4, 1e-6); s.input(10, 0, 0, 1.5); assert.equal(a.yaw, 1.5, '丟完就能轉向');
});
test('離手前一步被打飛：不丟出、不爆炸、不出聲；離手那一步之後被打飛：照飛照炸、不算斷招。沖天炮也一樣', () => {
  for (const [i, warn, name] of [[1, .4, 'throw'], [2, .6, 'rocket']]) for (const [steps, out] of [[-1, 0], [0, 1], [2, 1]]) for (const save of [false, true]) {
    let s = make([[-9, -9]], [[3, 4, 0], [-9, 9]]); s.actor(10).buff = 'triple'; s.actor(10).buffT = 9; s.skill(10, i, 0, i === 1 ? { x: 3, z: 9 } : undefined); const ev = run(s, warn + steps * DT); if (save) s = new Sim(unpack(pack(s.s))); assert.equal(s.knock(s.actor(10), s.actor(1), 2, 'butt'), true); ev.push(...s.take()); ev.push(...run(s, 1.5)); const t = `${name} ${steps} ${save}`;
    assert.equal(has(ev, name).length, out, t); assert.equal(has(ev, 'boom').length, out * 3, t); assert.equal(has(ev, 'knock')[0].cut, out ? -1 : i, t); assert.ok(s.actor(10).cd[i] > 0, '冷卻不退');
  }
});
test('準備中斷線離開：手上的不丟，已經離手的照炸；準備中分出勝負就全部清掉', () => {
  for (const [t, n] of [[.2, 0], [.45, 1]]) { const s = make([[-9, -9]], [[3, 4, 0], [9, 9]]); s.skill(10, 1, 0, { x: 3, z: 9 }); run(s, t); s.remove(10); assert.equal(s.s.shots.length, n); assert.equal(has(run(s, 1), 'boom').length, n); }
  const s = make([[-9, -9]], [[3, 4, 0]]); s.skill(10, 2); s.finish('nian'); assert.equal(s.s.shots.length, 0); assert.equal(has(run(s, 1), 'rocket').length, 0);
});
test('三連發、大顆看按下的那一刻：準備中效果到期、換新、才拿到，都不影響這一次', () => {
  for (const i of [1, 2]) for (const [was, now, n, big] of [['triple', '', 3, false], ['huge', '', 1, true], ['', 'triple', 1, false], ['', 'huge', 1, false], ['triple', 'huge', 3, false], ['huge', 'triple', 1, true]]) {
    const s = make([[-9, -9]], [[3.6, 11, Math.PI]]), a = s.actor(10); a.buff = was; a.buffT = was ? .1 : 0; s.skill(10, i, Math.PI, i === 1 ? { x: 3.6, z: 5 } : undefined); assert.equal(warnsOf(s.s).length, n); run(s, .2); assert.equal(a.buff, ''); if (now) s.give(a, now); assert.equal(warnsOf(s.s).length, n); const b = has(run(s, 1.2), 'boom'), r = i === 1 ? 1.8 : 1.2; assert.equal(b.length, n, was + now); for (const e of b) near(e.r, r * (big ? 2 : 1), 1e-9);
  }
});
test('每秒 60 公尺不穿牆、不穿障礙物：從各種位置往各方向射，都停在第一個碰到的東西前面', () => {
  const inB = (x, z, r) => ARENA.blocks.some(b => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r); let n = 0, hitB = 0; for (let i = 0; i < 3000; i++) { const x = Math.sin(i * 1.7) * 12.8, z = Math.cos(i * 2.9) * 12.8, yaw = i * .37; if (inB(x, z, HUMAN.r)) continue; const s = make([[0, 0]], [[x, z, yaw]]); s.actor(1).act = 'dead'; s.judge = () => { }; s.skill(10, 2); const b = has(run(s, 1), 'boom')[0]; n++; assert.ok(b, '沒有爆炸');
    let g = 0; while (g < 16 && !inB(x + Math.sin(yaw) * g, z + Math.cos(yaw) * g, 0) && Math.abs(x + Math.sin(yaw) * g) < 13.4 && Math.abs(z + Math.cos(yaw) * g) < 13.4) g += .01; assert.ok(b.gone <= g + .21, `穿過去了 ${b.gone} > ${g}`); if (inB(b.x, b.z, .05)) hitB++; } assert.ok(n > 2500 && hitB > 300, n + ' ' + hitB);
});
test('每秒 60 公尺不會漏打年獸：各種距離、正面跑過來、縮小、四倍速都打得到', () => {
  for (const k of ['', 'big', 'small']) for (const v of [0, -1, 1]) for (let d = 1.5; d < 13; d += .13) { const s = make([[3.6, 11 - d, 0]], [[3.6, 11, Math.PI], ...Array(9).fill([-11, 11])]), a = s.actor(1); a.hp = a.hpMax = 50; a.buff = k; a.buffT = 9; a.dent = 1; s.bump = () => { }; s.dropGift = () => { }; s.skill(10, 2); for (let i = 0; i < 18; i++) { a.x = 3.6; a.z = 11 - d; s.step(); } s.take(); a.x = 3.6; a.z = 11 - d; s.input(1, 0, v, v < 0 ? Math.PI : 0); const ev = run(s, .5); if (has(ev, 'boom')[0].gone >= 15.9 && v < 0) continue; /* 逃出射程 */ assert.equal(has(ev, 'hit').length, 1, `${k} ${v} ${d.toFixed(2)}`); }
});
test('彈回去的沖天炮維持每秒 22 公尺，彈回去的鞭炮維持 0.9 秒；預警算年獸的', () => {
  const s = make([[4, -5]], [[4, 9, Math.PI]]); s.skill(10, 2); run(s, .5); s.skill(1, 2); let g = [], w = null; const ev = run(s, 1.2, () => { const q = s.s.shots[0]; if (q?.reflected) { g.push(q.gone); w = warnsOf(s.s)[0]; } }); assert.equal(has(ev, 'reflect').length, 1); assert.equal(w.side, 'nian'); assert.ok(g.length > 8); for (let i = 1; i < g.length; i++) near(g[i] - g[i - 1], 22 * DT, 1e-6); assert.equal(has(ev, 'knock')[0].kind, 'reflect');
  const c = make([[3, 0]], [[3, 7]]); c.skill(1, 2); c.skill(10, 1); let at = 0, end = 0; for (let k = 1; k < 60; k++) { c.step(); const e = c.take(); if (has(e, 'reflect').length) at = k; if (has(e, 'boom').length) end = k; } assert.ok(at > 12); near((end - at) * DT, .9, DT);
});
test('準備中、飛行中打包接續：在任何一步換房主，離手、爆炸的時間和位置都一樣', () => {
  for (const i of [1, 2]) for (const buff of ['', 'triple', 'huge']) { const mk = () => { const s = make([[-9, -9]], [[3.6, 11, Math.PI]]); s.actor(10).buff = buff; s.actor(10).buffT = 9; s.skill(10, i, Math.PI, i === 1 ? { x: 3.6, z: 2 } : undefined); return s; }, go = at => { let s = mk(); const L = []; for (let k = 1; k <= 40; k++) { if (k === at) s = new Sim(unpack(pack(s.s))); s.step(); for (const e of s.take()) if (['throw', 'rocket', 'boom'].includes(e.t)) L.push([k, e.t, e.x.toFixed(1), e.z.toFixed(1)].join()); } return L; }; const a = go(0); assert.ok(a.length >= 2); for (let k = 1; k <= 40; k++) assert.deepEqual(go(k), a, '第 ' + k + ' 步'); }
  const s = make([[-9, -9]], [[3.6, 11, Math.PI]]); s.skill(10, 1, 0, { x: 3, z: 3 }); run(s, .2); const u = unpack(pack(s.s)); near(u.shots[0].t, -.2, .001); assert.ok(held(u.shots[0]));
});
test('畫面推算：advance 可以往回、離手前算準備中；reach 停在牆或障礙物', () => {
  const q = { kind: 'rocket', x: 0, z: 6, yaw: Math.PI, gone: 2, t: 2 / 60, range: 16, dur: 1 }; near(advance(q, -1 / 60).gone, 1, 1e-9); near(advance(q, .05).gone, 5, 1e-9); assert.ok(held(advance(q, -.05))); near(advance({ ...q, t: -.05, gone: 0 }, .1).gone, 3, 1e-9); near(advance({ ...q, reflected: true }, .1).gone, 4.2, 1e-9); near(reach(q, 2, 16), 6 - 1.15, .21); near(reach({ ...q, x: 4, yaw: 0 }, 2, 16), 7.4, .21);
});
test('變澎結束後就會受傷', () => { const s = make([[4, -2]], [[4, 6, Math.PI]]); s.skill(1, 2); run(s, 1.55); s.skill(10, 2); run(s, 1.2); assert.equal(s.actor(1).hp, s.actor(1).hpMax - 1); });
test('預警過濾：一般人只看年獸的、年獸只看一般人的、旁觀者都有', () => {
  const s = make([[-3, 0, 0], [-8, -8]], [[4, 9, Math.PI], [5, 9], [6, 9]]); s.skill(10, 2); s.skill(11, 1); for (const kind of ['rocket', 'cracker']) s.s.shots.push({ ...s.s.shots[0], id: 900 + kind.length, kind, reflected: true, by: 1, range: 16, yaw: 1, x: -3, z: 5 }); s.step(); const w = warnsOf(s.s); assert.deepEqual(w.map(q => q.side + q.shape).sort(), ['humancircle', 'humanline', 'niancircle', 'nianline']);
  assert.ok(seenBy(w, 'human').length === 2 && seenBy(w, 'human').every(q => q.side === 'nian')); assert.ok(seenBy(w, 'nian').length === 2 && seenBy(w, 'nian').every(q => q.side === 'human')); assert.equal(seenBy(w, 'spectator').length, 4);
});
test('時間到年獸贏：剛好 60 秒', () => { const s = Sim.create([{ id: 1, role: 'nian' }, { id: 2, role: 'human' }]); let t = 0, p = 0; while (s.s.phase !== 'end') { if (s.s.phase === 'countdown') p += DT; else t += DT; s.step(); } near(t, 60, .05); near(p, 3, .05); assert.equal(s.s.winner, 'nian'); });
test('全部年獸倒下一般人贏；剩一隻還沒結束', () => { const s = make([[3, 3], [-9, -9]], [[3, 9]]); s.actor(1).hp = 1; s.skill(10, 1); const ev = run(s, 1.3); assert.equal(has(ev, 'dead').length, 1); assert.equal(s.s.phase, 'play'); s.actor(2).hp = 1; run(s, 2.5); s.skill(10, 1); run(s, 1.3); assert.equal(s.s.winner, 'human'); assert.equal(s.s.phase, 'end'); });
test('一方全部離開', () => { const a = make([[3, 3]], [[3, 9], [5, 9]]); a.remove(1); assert.equal(a.s.winner, 'human'); const b = make([[3, 3]], [[3, 9], [5, 9]]); b.remove(10); assert.equal(b.s.phase, 'play'); b.remove(11); assert.equal(b.s.winner, 'nian'); });
test('羊毛：碰到就撿走，計入統計', () => { const s = make([[-9, -9]], [[4, 9], [8, 9]]); s.s.wools.push({ id: 900, x: 4.3, z: 9 }); const ev = run(s, .1); assert.equal(has(ev, 'pickup')[0].by, 10); assert.equal(s.stats().find(q => q.id === 10).wool, 1); assert.equal(s.s.wools.length, 0); });
test('走路：不出場、不穿障礙物，斜走不會比較快', () => { const s = make([[-9, -9]], [[4, 0]]), a = s.actor(10); run(s, 1, () => s.input(10, 1, 1, 0)); near(Math.hypot(a.x - 4, a.z), HUMAN.speed, .1); for (let i = 0; i < 900; i++) { if (i % 20 === 0) s.input(10, Math.random() * 2 - 1, Math.random() * 2 - 1, 0); s.step(); assert.ok(Math.abs(a.x) <= ARENA.half + 1e-9 && Math.abs(a.z) <= ARENA.half + 1e-9); for (const b of ARENA.blocks) assert.ok(Math.abs(a.x - b.x) >= b.hx || Math.abs(a.z - b.z) >= b.hz); } s.input(10, NaN, 1, 0); assert.ok(Number.isFinite(a.mx)); });
test('序列化：JSON 完全一致；精簡格式每個欄位都保留，接續後不走樣', () => {
  // 精簡格式會四捨五入（位置 1 公釐、搖桿 1/127），放著同一個操作跑很久誤差會放大，所以逐欄比對還原當下，再比對接續後 0.5 秒
  const real = Math.random; let seed = 1, edge = 0; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  try { for (let g = 0; g < 60; g++) {
    const s = Sim.create([...Array(12)].map((_, i) => ({ id: i + 1, role: i < 3 ? 'nian' : 'human' })), 99 + g), m = {}; for (let i = 0; i < 300 + g % 20 * 40; i++) { for (let j = 1; j < 13; j++) botThink(s, j, m[j] ||= {}); s.step(); }
    const same = (x, y, at) => { if (typeof x === 'number') assert.ok(Math.abs(x - y) <= .009 || Math.abs(Math.abs(x - y) - Math.PI * 2) <= .009, `${at}：${x} 還原成 ${y}`); else if (x && typeof x === 'object') for (const k in x) same(x[k], y?.[k], at + '.' + k); else assert.equal(y, x, at); };
    const buf = pack(s.s), u = unpack(buf); assert.ok(buf.byteLength < 1100); near(s.s.t, u.t, 1); for (const k of ['round', 'phase', 'pre', 'left', 'humans', 'seed', 'next', 'winner', 'actors', 'wools', 'gifts']) same(s.s[k], u[k], k);
    assert.equal(u.shots.length, s.s.shots.length); s.s.shots.forEach((q, i) => { for (const k of ['id', 'owner', 'by', 'kind', 'reflected', 'x', 'z', 't', ...(q.kind === 'rocket' ? ['yaw', 'gone'] : ['y0', 'tx', 'tz', 'high', 'dur'])]) same(q[k], u.shots[i][k], 'shots.' + k); });
    const a = Sim.load(s.dump()), b = new Sim(u), c = Sim.load(s.dump()); for (const q of [a, b, c]) for (let i = 0; i < 15; i++) q.step(); assert.deepEqual(a.dump(), c.dump());
    for (const p of a.s.actors) { const q = b.actor(p.id); if (q.hp !== p.hp) { edge++; assert.ok(Math.abs(q.hp - p.hp) === 1, '血量差太多'); } const turn = q.hp === p.hp && (Math.cos(q.pushYaw - p.pushYaw) < .95 || (q.act === 'fly') !== (p.act === 'fly')); if (turn) edge++; const slip = q.hp === p.hp && !turn && dist(p, q) >= .65; if (slip) edge++; /* 衝刺差一格結束，在障礙物轉角滑往別處（400 局約 1～3 次），一起算進下面的次數上限 */ /* 站在範圍邊緣：被另一顆推往別的方向，或只有一邊被打飛 */ const one = turn && p.role === 'human' && (q.act === 'fly') !== (p.act === 'fly'); /* 一般人剛好在衝撞命中的邊緣，只有一邊被撞飛：0.5 秒內最多飛一整段；一樣算進次數上限 */ assert.ok(dist(p, q) < (one ? 10 : slip ? 1.5 : q.hp === p.hp && !turn ? .65 : .65 + NIAN.push.dist * 2), '位置差 ' + dist(p, q)); } near(a.s.left, b.s.left, .01); // .65＝最快動作（衝撞）一格的距離
  } assert.ok(edge <= 3, '爆炸邊緣結果不同 ' + edge + ' 次'); /* 時間四捨五入到毫秒，爆炸可能差一格，剛好在邊緣就會差一滴（400 局約 2%），60 局容許三次 */ } finally { Math.random = real; }
  assert.equal(unpack(new ArrayBuffer(9)), null);
});
/* 紅包 */
const buff = (s, id, k) => { s.give(s.actor(id), k); return s.actor(id); }, still = s => { s.dropGift = () => { }; return s; };
test('頂：正前方 180 度，左右 90 度打得到、背後打不到；變大、縮小時範圍跟著體型', () => {
  const D = Math.PI / 180, hit = (deg, d, k, yaw = 0) => { const s = still(make([[3.5, 0, yaw]], [[3.5 + Math.sin(yaw + deg * D) * d, Math.cos(yaw + deg * D) * d]])); if (k) buff(s, 1, k); s.bump = () => { }; s.skill(1, 1); return has(run(s, .25), 'knock').filter(e => e.kind === 'butt').length; };
  for (const yaw of [0, .7, Math.PI / 2, 2.5, -Math.PI, -2.1]) { for (const g of [0, 45, -45, 89, -89, 90, -90]) assert.equal(hit(g, 2.3, '', yaw), 1, `${g} 度`); for (const g of [91, -91, 135, 180]) assert.equal(hit(g, 2.3, '', yaw), 0, `${g} 度`); }
  for (const [k, r] of [['', 2.4], ['big', 6], ['small', 1.2]]) for (const g of [0, 90, -90]) { assert.equal(hit(g, r - .02, k), 1, k + g); assert.equal(hit(g, r + .02, k), 0, k + g); assert.equal(hit(180, r * .8, k), 0, k + '背後'); }
  const s = make([[3, 0]], [[3, 9]]); s.skill(1, 1); assert.equal(warnsOf(s.s).length, 0, '頂沒有預警'); const x = s.actor(1).x; run(s, NIAN.butt.total - .05, () => { s.input(1, 1, 0, 1); assert.equal(s.skill(1, 0), false); assert.equal(s.skill(1, 1), false); }); near(s.actor(1).x, x, 1e-9); run(s, .1); assert.equal(s.skill(1, 1), true, '收完招馬上能再頂');
});
test('紅包時程：每 5 秒一個，最後 10 秒每秒一個；沒人碰就一直留著，落點走得到', () => {
  for (let g = 0; g < 30; g++) { const s = make([[-12, -12]], [[12, 12]]), at = []; s.s.seed = g * 977; s.actor(1).act = 'dead'; s.judge = () => { }; const real = s.give; s.give = real; const h = s.actor(10); let n = 0;
    while (s.s.phase !== 'end') { h.act = 'down'; h.actT = 0; s.step(); for (const e of s.take()) if (e.t === 'giftdrop') { at.push(60 - s.s.left); n++; assert.ok(Math.abs(e.x) <= 13 && Math.abs(e.z) <= 13); assert.ok(!ARENA.blocks.some(b => Math.abs(e.x - b.x) < b.hx + HUMAN.r && Math.abs(e.z - b.z) < b.hz + HUMAN.r), '在障礙物裡'); } }
    assert.equal(n, 19); assert.equal(s.s.gifts.length, 19); at.forEach((t, i) => near(t, i < 9 ? (i + 1) * 5 : 50 + i - 9, .05)); }
  assert.equal(giftsBy(4.9), 0); assert.equal(giftsBy(49.9), 9); assert.equal(giftsBy(50), 10);
});
test('紅包：空中碰不到，落地才算；倒地、飛行、倒下的年獸不能撿；只給最近的一個人', () => {
  const s = still(make([[-9, -9]], [[4, 9], [4.5, 9]])); s.s.gifts.push({ id: 900, x: 4, z: 9, t: 0 }); assert.equal(has(run(s, GIFT.fall - .1), 'gift').length, 0); const e = has(run(s, .2), 'gift'); assert.equal(e.length, 1); assert.equal(e[0].by, 10); assert.ok(GIFT.kinds.human.includes(e[0].kind)); assert.equal(s.s.gifts.length, 0); assert.equal(s.actor(11).buff, '');
  const q = still(make([[3, 3]], [[4, 9]])); q.actor(10).act = 'down'; q.actor(1).act = 'dead'; q.judge = () => { }; q.s.gifts.push({ id: 1, x: 4, z: 9, t: 5 }, { id: 2, x: 3, z: 3, t: 5 }); assert.equal(has(run(q, .3), 'gift').length, 0); assert.equal(q.s.gifts.length, 2);
});
test('紅包效果各自機會相同，陣營不會拿錯', () => { for (const [id, K] of [[1, GIFT.kinds.nian], [10, GIFT.kinds.human]]) { const s = still(make([[-9, -9]], [[4, 9]])), c = {}; for (let i = 0; i < 4000; i++) { const a = s.actor(id); s.s.gifts = [{ id: 1, x: a.x, z: a.z, t: 9 }]; s.s.rage = 0; s.gifts(DT); const k = s.s.rage > 0 ? 'rage' : a.buff; c[k] = (c[k] || 0) + 1; } assert.deepEqual(Object.keys(c).sort(), [...K].sort()); for (const k of K) near(c[k] / 4000, 1 / K.length, .03); } });
test('新的蓋掉舊的；時間到就恢復；冷卻歸零', () => {
  const s = still(make([[3, 3]], [[-4, 9]])), a = buff(s, 1, 'big'); near(scaleOf(a), 2.5, 1e-9); buff(s, 1, 'small'); near(scaleOf(a), .5, 1e-9); a.cd = [4, 1, 8]; buff(s, 1, 'reset'); assert.equal(scaleOf(a), 1); assert.deepEqual(a.cd, [0, 0, 8]); const h = s.actor(10); h.cd = [1, 2, 3]; buff(s, 10, 'triple'); buff(s, 10, 'refresh'); assert.equal(h.buff, 'refresh'); assert.deepEqual(h.cd, [0, 0, 0]);
  for (const [id, k, t] of [[1, 'cool', 10], [1, 'big', 5], [1, 'small', 10], [10, 'triple', 10], [10, 'huge', 10]]) { const p = buff(s, id, k); run(s, t - .1); assert.equal(p.buff, k); run(s, .2); assert.equal(p.buff, '', k); }
});
/** n 個一般人、站得遠遠的；按下變澎到能再按一次要幾秒，mid(s, a) 在第 3 秒做 */
const puffCd = (n, before, mid) => { const s = still(make([[-9, -9]], [...Array(n)].map((_, i) => [9, i / n * 4]))), a = s.actor(1); assert.equal(a.cd[2], 0, '開局是 0'); before?.(s, a); assert.ok(s.skill(1, 2)); assert.equal(a.cd[2], 10); let t = 0; while (t < 20) { s.step(); t += DT; if (mid && Math.abs(t - 3) < DT / 2) mid(s, a); if (s.skill(1, 2)) break; } assert.equal(a.cd[2], 10, '第二次也從 10 秒開始'); return t; };
for (const n of [1, 5, 13, 28]) for (const [t, before, mid] of [['沒有效果'], ['先撿冷卻減半', s => buff(s, 1, 'cool')], ['倒數中撿冷卻減半', 0, s => buff(s, 1, 'cool')], ['先撿冷卻歸零', s => buff(s, 1, 'reset')], ['倒數中撿冷卻歸零', 0, s => buff(s, 1, 'reset')], ['狂暴模式中使用', s => buff(s, 10, 'rage')], ['倒數中自己撿狂暴', 0, s => buff(s, 1, 'rage')], ['倒數中別人撿狂暴', 0, s => buff(s, 10, 'rage')]])
  test(`變澎固定 10 秒冷卻：一般人 ${n} 人，${t}`, () => near(puffCd(n, before || null, mid), 10, .05));
test('變澎固定冷卻不影響其他招；換房主照樣倒數；狂暴時 NPC 年獸不會空按變澎、照樣出別的招', () => {
  near(cdMax('nian', 13)[0], 2.5, 1e-9); near(cdMax('nian', 13, 'cool')[0], 1.25, 1e-9); for (const n of [1, 5, 13, 30]) for (const k of ['', 'cool']) assert.equal(cdMax('nian', n, k)[2], 10); assert.deepEqual(cdMax('human', 30, 'cool'), [4, 3, 6]);
  const s = still(make([[3, -4]], [[3, 9], [-9, 9]])); for (const a of s.s.actors) a.cd = [3, 3, 3]; buff(s, 10, 'refresh'); assert.deepEqual([s.actor(10).cd, s.actor(11).cd, s.actor(1).cd], [[0, 0, 0], [3, 3, 3], [3, 3, 3]]); buff(s, 10, 'rage'); assert.deepEqual([s.actor(11).cd, s.actor(1).cd], [[0, 0, 0], [0, 0, 3]]); assert.ok(s.skill(1, 0)); assert.equal(s.actor(1).cd[0], 0);
  s.actor(1).cd[2] = 7; const u = new Sim(unpack(pack(s.s))); near(u.actor(1).cd[2], 7, .001); run(u, 1); near(u.actor(1).cd[2], 6, .01);
  const C = [0, 0, 0]; let no = 0; for (let g = 0; g < 8; g++) { /* 電腦有隨機，多跑幾次 */ const q = still(make([[4, 0]], [[4, 4], [2, 4], [6, 4]])), m = {}, old = q.skill.bind(q); q.actor(1).hp = q.actor(1).hpMax = 200; q.actor(1).cd[2] = 10; q.skill = (id, i, ...r) => { const v = old(id, i, ...r); if (id === 1) { if (v) C[i]++; else if (i === 2) no++; } return v; };
  buff(q, 10, 'rage'); run(q, 4.9, () => { for (const id of [10, 11, 12]) { q.skill(id, 1); q.actor(id).inv = 0; } botThink(q, 1, m); }); } assert.equal(C[2], 0); assert.equal(no, 0, '空按'); assert.ok(C[0] + C[1] >= 16, '狂暴時還會出招：' + C);
});
test('年獸冷卻砍半：只有得到之後才用的技能', () => { const s = still(make([[3, 3]], [[-9, 9]])), a = s.actor(1); a.cd[2] = 8; buff(s, 1, 'cool'); assert.equal(a.cd[2], 8); s.skill(1, 0); near(a.cd[0], 2.5, 1e-9); assert.deepEqual(cdMax('nian', 1, 'cool'), [2.5, 0, 10]); });
test('變大：不按技能碰到人就彈飛，衝撞寬度和變澎範圍放大，貼牆和石桌旁不會卡住', () => {
  const s = still(make([[3, -3]], [[3, -.8], [3, .5]])); buff(s, 1, 'big'); const e = has(run(s, .05), 'knock'); assert.deepEqual(e.map(q => [q.id, q.by, q.kind]), [[10, 1, 'puff']]); assert.equal(s.actor(11).act, 'idle');
  const ram = k => { const q = still(make([[3.6, -11, 0]], [[3.6 + 2.6, -6.5 + 3]])); if (k) buff(q, 1, k); q.bump = () => { }; q.skill(1, 0); return has(run(q, 1.2), 'knock').length; }; assert.equal(ram(''), 0); assert.equal(ram('big'), 1);
  const puff = k => { const q = still(make([[3, 0]], [[3, 4.5]])); if (k) buff(q, 1, k); q.skill(1, 2); return has(run(q, .3), 'knock').length; }; assert.equal(puff(''), 0); assert.equal(puff('big'), 1);
  for (const k of ['big', 'small']) for (let i = 0; i < 40; i++) { const q = still(make([[Math.sin(i * 7) * 12, Math.cos(i * 3) * 12]], [[12, 12]])), a = q.actor(1); q.bump(); buff(q, 1, k); let far = 0; run(q, GIFT.time[k] + .2, (q, n) => { if (n % 15 === 0) q.input(1, Math.sin(n + i), Math.cos(n * 1.7 + i), 0); far = Math.max(far, Math.hypot(a.vx, a.vz)); }); assert.ok(!ARENA.blocks.some(b => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - b.hx), Math.max(0, Math.abs(a.z - b.z) - b.hz)) < NIAN.r - .01), '結束後卡在障礙物'); assert.ok(far > 3); }
});
test('縮小：移動兩倍快、衝撞和頂的動作兩倍快、距離不變、範圍一半；變澎不加速', () => {
   const s = still(make([[3.6, -12, 0]], [[-9, 9]])), a = buff(s, 1, 'small'); s.skill(1, 0); let t = 0; while (a.act !== 'idle') { s.step(); t += DT; } near(t, .25, .035); near(a.z, 4, .02); a.act = 'puff'; assert.equal(rateOf(a), 1); a.act = 'idle';
  s.skill(1, 1); t = 0; while (a.act !== 'idle') { s.step(); t += DT; } near(t, NIAN.butt.total / 2, .04); a.x = 3.6; a.z = -10; run(s, .5, () => s.input(1, 0, 1, 0)); near(a.z, -10 + 4.6 * 2 * 2 * .5, .1);
});
test('砲數量×3：鞭炮、沖天炮往中間和左右 30 度，預警也是三條', () => {
  const s = still(make([[3, 3]], [[-3, 11, Math.PI]])), h = buff(s, 10, 'triple'); s.skill(10, 1, 0, { x: -3, z: 5 }); assert.equal(s.s.shots.length, 3); const ang = s.s.shots.map(q => Math.round(Math.atan2(q.tx - h.x, -(q.tz - h.z)) * 180 / Math.PI)).sort((a, b) => a - b); assert.deepEqual(ang, [-30, 0, 30]); for (const q of s.s.shots) near(Math.hypot(q.tx - h.x, q.tz - h.z), 6, .01); assert.equal(warnsOf(s.s).length, 3);
  const r = still(make([[-9, -9]], [[3.6, 11, Math.PI]])); buff(r, 10, 'triple'); r.skill(10, 2); assert.equal(warnsOf(r.s).length, 3); assert.equal(new Set(warnsOf(r.s).map(w => w.id)).size, 3); const want = warnsOf(r.s).map(w => w.yaw.toFixed(3)).sort(); run(r, .53); assert.deepEqual(r.s.shots.map(q => q.yaw.toFixed(3)).sort(), want);
});
test('大顆砲：爆炸半徑和預警都是兩倍', () => {
  const hit = (k, d) => { const s = still(make([[3 + d, 3]], [[3, 11]])); if (k) buff(s, 10, k); s.skill(10, 1, 0, { x: 3, z: 3 }); assert.equal(s.s.shots[0].big, k === 'huge'); near(warnsOf(s.s)[0].r, k ? 3.6 : 1.8, 1e-9); const e = has(run(s, 1.3), 'boom')[0]; near(e.r, k ? 3.6 : 1.8, 1e-9); return s.actor(1).hpMax - s.actor(1).hp; }; assert.equal(hit('', 3), 0); assert.equal(hit('huge', 3), 1); assert.equal(hit('huge', 3.7), 0);
  const s = still(make([[-9, -9]], [[3.6, 11, Math.PI]])); buff(s, 10, 'huge'); s.skill(10, 2); near(warnsOf(s.s)[0].width, 1.8, 1e-9); near(has(run(s, 2), 'boom')[0].r, 2.4, 1e-9);
});
test('衝撞：各種位置和方向都不會穿牆、穿障礙物；撞到就停並提早收招；路線上該撞到的人都撞到；縮小（速度加倍）也一樣', () => {
  let early = 0; for (const small of [0, 1]) for (let i = 0; i < 300; i++) {
    const s = still(make([[Math.sin(i * 7.1) * 12.5, Math.cos(i * 3.3) * 12.5, i * .77]], [...Array(12)].map((_, k) => [Math.sin(i + k * 2.1) * 12, Math.cos(i * 1.7 + k * 3.1) * 12]))), a = s.actor(1); if (small) buff(s, 1, 'small'); s.bump(); for (const h of s.s.actors) if (h.role === 'human') { h.x = Math.max(-13, Math.min(13, h.x)); } const from = { x: a.x, z: a.z }, H = s.s.actors.filter(h => h.role === 'human').map(h => ({ id: h.id, x: h.x, z: h.z })); s.skill(1, 0); const ev = s.take(); let t = 0;
    while (a.act !== 'idle') { s.step(); ev.push(...s.take()); t += DT; const r = NIAN.r * scaleOf(a); assert.ok(Math.abs(a.x) <= 13.001 && Math.abs(a.z) <= 13.001); assert.ok(!ARENA.blocks.some(b => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - b.hx), Math.max(0, Math.abs(a.z - b.z) - b.hz)) < r - .01), '卡進障礙物'); assert.ok(t < .6); }
    const L = Math.hypot(a.x - from.x, a.z - from.z); assert.ok(L <= 16.01); if (L < 15) { early++; assert.ok(t < .5 / (small ? 2 : 1) + .07); } const ux = (a.x - from.x) / (L || 1), uz = (a.z - from.z) / (L || 1), hit = new Set(has(ev, 'knock').map(e => e.id)); if (L > 1) for (const h of H) { const al = (h.x - from.x) * ux + (h.z - from.z) * uz, off = Math.abs((h.x - from.x) * uz - (h.z - from.z) * ux); if (al > .3 && al < L - .3 && off < NIAN.charge.width * scaleOf(a) / 2 - .4) assert.ok(hit.has(h.id), `第 ${i} 次漏撞 ${h.id}`); }
  } assert.ok(early > 100, '太少撞牆：' + early);
});
test('叫人：左右各一個分身，離 2.2 公尺，跟著位置和方向；5 秒後消失；新的蓋掉舊的，倒下就沒了', () => {
  const s = still(make([[5, 1, 0]], [[-9, 9]])), a = buff(s, 1, 'twin'); assert.ok(GIFT.kinds.nian.includes('twin') && !GIFT.kinds.human.includes('twin')); for (const yaw of [0, .7, 2, -2.5]) { a.yaw = yaw; const L = twins(a); assert.equal(L.length, 2); for (const [i, q] of [[0, 1], [1, -1]]) { near(L[i].x, 5 + Math.cos(yaw) * 2.2 * q, 1e-6); near(L[i].z, 1 - Math.sin(yaw) * 2.2 * q, 1e-6); } }
  run(s, 4.95); assert.equal(a.buff, 'twin'); run(s, .1); assert.equal(a.buff, ''); buff(s, 1, 'twin'); buff(s, 1, 'cool'); assert.equal(a.buff, 'cool'); buff(s, 1, 'twin'); assert.equal(a.buff, 'twin'); a.hp = 1; s.boom({ id: 9, kind: 'cracker', owner: 10, x: 3, z: 0, yaw: 0 }, { x: a.x, y: 0, z: a.z + .5 }, 1.8); assert.equal(a.act, 'dead'); assert.equal(a.buff, '');
});
test('叫人：衝撞、頂、變澎時分身一起打飛兩側的人；同一招同一個人只算一次；沒有分身時打不到', () => {
  for (const [i, H] of [[0, [[5.2, -4], [.8, -4], [3, -4], [4.1, -6]]], [1, [[5.6, -9.5], [.4, -9.5], [3, -9], [4.1, -9.3]]], [2, [[6.4, -11], [-.4, -11], [3, -9.6], [4.1, -10]]]]) for (const on of [true, false]) { const s = still(make([[3, -11, 0]], [...H, [11, 11]])), a = s.actor(1); if (on) buff(s, 1, 'twin'); assert.ok(s.skill(1, i, 0)); const ev = [...s.take(), ...run(s, 1.6)], k = has(ev, 'knock').map(e => e.id).sort(); assert.deepEqual(k, on ? [10, 11, 12, 13] : [12, 13], `第 ${i} 招 ${on} ${k}`); assert.equal(a.knocks, k.length); assert.ok(has(ev, 'knock').every(e => e.by === 1)); assert.equal(has(ev, ['charge', 'butt', 'puff'][i]).length, 1); if (i === 2) near(a.cd[2], 10 - 1.6, .05); }
});
test('叫人：鞭炮、沖天炮直接穿過分身，不擋、不反彈、不扣血；本體照樣會被炸', () => {
  for (const act of ['idle', 'puff']) { const s = still(make([[-3, -8, 0]], [[-.8, 5, Math.PI]])), a = buff(s, 1, 'twin'); if (act === 'puff') s.skill(1, 2, 0); const n = i => s.s.shots.push({ id: 900 + i, kind: 'rocket', owner: 10, reflected: false, big: false, by: 0, x: -.8 + i * 3, z: -4, y0: 0, tx: 0, tz: 0, high: 0, t: 0, dur: 1, yaw: Math.PI, gone: 0, range: 16 }); assert.ok(Math.abs(twins(a)[0].x + .8) < .01); if (act === 'puff') { a.x = -4; } n(0); const ev = run(s, .6); assert.equal(has(ev, 'reflect').length, 0); assert.equal(has(ev, 'hit').length, 0); const b = has(ev, 'boom'); assert.equal(b.length, 1); assert.ok(b[0].z < -12.5, '要飛到牆邊才爆 ' + b[0].z); }
  const s = still(make([[-3, -8, 0]], [[-9, 9]])), a = buff(s, 1, 'twin'), hp = a.hp; s.boom({ id: 9, kind: 'cracker', owner: 10, x: 0, z: 0, yaw: 0 }, { x: 1.6, y: 0, z: -8 }, 1.8); assert.equal(a.hp, hp, '炸在分身上'); s.boom({ id: 9, kind: 'cracker', owner: 10, x: 0, z: 0, yaw: 0 }, { x: -3, y: 0, z: -7 }, 1.8); assert.equal(a.hp, hp - 1); assert.equal(a.act, 'stun'); assert.equal(s.skill(1, 1), false, '暈的時候分身也不能出招'); assert.equal(twins(a).length, 2);
});
test('叫人：分身不會在牆裡或障礙物裡，也不隔著牆、障礙物打人；本體的路線和沒有分身時一樣', () => {
  let seed = 3; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647; const inn = (x, z, e) => ARENA.blocks.some(b => Math.abs(x - b.x) < b.hx + e && Math.abs(z - b.z) < b.hz + e), cross = (p, q) => { for (let i = 0; i <= 60; i++) if (inn(p.x + (q.x - p.x) * i / 60, p.z + (q.z - p.z) * i / 60, -.05)) return true; return false; };
  for (let g = 0; g < 500; g++) { let x, z; do { x = r() * 26 - 13; z = r() * 26 - 13; } while (inn(x, z, .8)); const yaw = r() * 6.28 - 3.14, a = still(make([[x, z, yaw]], [[-13, 13]])), b = still(make([[x, z, yaw]], [[-13, 13]])); buff(a, 1, 'twin'); for (const s of [a, b]) { s.actor(10).inv = 99; s.skill(1, 0, yaw); } for (let i = 0; i < 14; i++) { a.step(); b.step(); const A = a.actor(1), B = b.actor(1); assert.ok(Math.hypot(A.x - B.x, A.z - B.z) < 1e-9 && A.act === B.act, '本體被分身影響'); for (const t of twins(A)) { assert.ok(Math.abs(t.x) <= 13.03 && Math.abs(t.z) <= 13.03 && !inn(t.x, t.z, .5) && t.gap <= 2.2001, `分身在牆裡 ${t.x},${t.z}`); assert.ok(!cross(A, t), '分身和本體隔著障礙物'); } } }
  for (const wall of [true, false]) { const at = wall ? [0, 0] : [4, -3], s = still(make([[at[0] - 4.1, at[1], 0]], [[at[0] - .2, at[1] + 1.5], [9, 11]])); buff(s, 1, 'twin'); near(twins(s.actor(1))[0].x, at[0] - 1.9, .1); s.skill(1, 1, 0); assert.equal(s.actor(10).act, wall ? 'idle' : 'fly', wall ? '香爐轉角另一邊的人不能被打到' : '沒有東西擋著就打得到'); }
  { const s = still(make([[-2.2, -9, 0]], [[-9, 9], [0, 3]])); buff(s, 1, 'twin'); s.skill(1, 0, 0); run(s, .2); assert.ok(s.actor(1).z > -1, '分身碰到香爐時本體照樣往前'); }
});
test('叫人：快照來回和換房主接續都還在，時間照走；本體和人接觸的範圍不變，分身不推人、不撿紅包', () => {
  const s = still(make([[3, -4, 0]], [[5.2, -4], [-9, 9]])); buff(s, 1, 'twin'); s.s.gifts.push({ id: 900, x: .8, z: -4, t: 9 }); run(s, 1); near(s.actor(10).x, 5.2, .001); assert.equal(s.s.gifts.length, 1); const c = unpack(pack(s.s)), k = still(new Sim(c)), a = k.actor(1); assert.equal(a.buff, 'twin'); near(a.buffT, 4, .02); assert.ok(k.skill(1, 1, 0)); run(k, .1); assert.equal(k.actor(10).act, 'fly'); run(k, 3.8); assert.equal(a.buff, 'twin'); run(k, .2); assert.equal(a.buff, '');
});
const bang = (dx, dz, kind = 'cracker', f = () => { }, at = [3, -4], yaw = 0) => { const s = still(make([[...at]], [[at[0], at[1] + 7]])), a = s.actor(1); f(s, a); const q = { id: 9, kind, owner: 10, reflected: false, big: false, yaw, x: at[0], z: at[1] + 7 }, x = a.x, z = a.z; s.boom(q, { x: a.x + dx, y: 0, z: a.z + dz }, 1.8); return { s, a, x, z, q, moved: () => Math.hypot(a.x - x, a.z - z) }; };
test('年獸被炸到往後推 1.5 公尺：往爆炸反方向、分好幾格推完；體型不影響；正中時用飛行方向', () => {
  const b = bang(1, 0); let max = 0, px = b.a.x; run(b.s, .3, () => { max = Math.max(max, Math.abs(b.a.x - px)); px = b.a.x; }); near(b.a.x - b.x, -1.5, .001); near(b.a.z, b.z, .001); assert.ok(max < .3, '瞬移 ' + max); assert.equal(b.a.act, 'stun'); assert.equal(b.a.pushT, 0);
  for (const k of ['big', 'small']) { const c = bang(.6, .8, 'cracker', (s, a) => { buff(s, 1, k); a.dent = k === 'big' ? 1 : 0; }); run(c.s, .3); near(c.moved(), 1.5, .001); } const r = bang(0, .1, 'rocket', undefined, undefined, Math.PI); run(r.s, .3); near(r.a.z - r.z, -1.5, .001); const t = bang(0, 0); run(t.s, .3); near(t.a.z - t.z, -1.5, .001);
});
test('往後推：靠牆不出場、不進障礙物；無敵、變澎、倒下、衝撞中都不推', () => {
  const w = bang(0, 1, 'cracker', undefined, [3, -12.5]); run(w.s, .3); near(w.a.z, -13, .001); const o = bang(0, -1, 'cracker', undefined, [0, -2.5]); run(o.s, .3); assert.ok(o.a.z <= -1.9 + .001);
  for (const f of [(s, a) => { a.inv = .5; }, s => s.skill(1, 2), (s, a) => { a.hp = 1; s.judge = () => { }; }]) { const b = bang(1, 0, 'cracker', f); run(b.s, .3); near(b.moved(), 0, .001); } const c = bang(1, 0, 'cracker', s => s.skill(1, 0)); assert.equal(c.a.hp, c.a.hpMax); run(c.s, 1.2); near(c.a.x, c.x, .001); assert.ok(c.a.z > c.z + 1);
  const p = still(make([[3, -4]], [[3, 3, Math.PI]])); p.actor(1).hp = p.actor(1).hpMax = 20; buff(p, 10, 'triple'); for (const x of [2.5, 3, 3.5]) p.s.shots.push({ id: x * 2, kind: 'cracker', owner: 10, reflected: false, big: false, by: 0, x: 3, z: 3, y0: 1, tx: x, tz: -3, high: 1, t: 0, dur: .2, yaw: 0, gone: 0, range: 0 }); run(p, .6); assert.equal(p.actor(1).hp, 17); near(dist(p.actor(1), { x: 3, z: -4 }), 1.5, .001);
});
test('不會再暈的期間被炸：照樣扣血和後退，但能走路、能用技能；頂打的是按下當時的位置；打包後接續一樣', () => {
  const b = bang(1, 0, 'cracker', (s, a) => { a.calmT = 9; }), c = bang(1, 0, 'cracker', (s, a) => { a.calmT = 9; s.input(1, 0, -1, 0); }); run(b.s, .05); b.s.take(); assert.equal(b.s.skill(1, 1), true); const e = has(b.s.take(), 'butt')[0]; assert.equal(e.x, b.a.x); run(b.s, .3); near(b.moved(), 1.5, .001); run(c.s, .3); near(c.a.x - c.x, -1.5, .001); near(c.a.z - c.z, -speedOf('nian', 'run', '', c.s.s.humans) * .3, .02);
  const d = bang(1, .3); run(d.s, .07); const u = new Sim(unpack(pack(d.s.s))); near(u.actor(1).pushT, d.a.pushT, .001); run(d.s, .3); for (let i = 0; i < 9; i++) u.step(); near(dist(u.actor(1), d.a), 0, .01); near(d.moved(), 1.5, .001);
});
test('暈眩：後退後暈 0.5 秒，不能走路和用技能，冷卻照走；暈完 2.5 秒內不會再暈但照樣扣血', () => {
  const b = bang(1, 0, 'cracker', (s, a) => { a.cd[2] = 5; a.hp = a.hpMax = 20; }), s = b.s, a = b.a; assert.equal(a.act, 'stun'); assert.equal(has(s.take(), 'stun').length, 1); s.input(1, 0, 1, 2); let t = 0; while (a.act === 'stun') { for (const i of [0, 1, 2]) assert.equal(s.skill(1, i), false); s.step(); t += DT; } near(t, .68, .05); near(a.z, b.z, .3); assert.ok(a.yaw !== 2); near(a.cd[2], 5 - t, .01);
  const again = () => { const h = a.hp; s.boom(b.q, { x: a.x + 1, y: 0, z: a.z }, 1.8); assert.equal(a.hp, h - 1); return a.act === 'stun'; }; s.input(1, 0, 0, 0); assert.equal(again(), false); run(s, 1.2); assert.equal(again(), false); run(s, 1.4); assert.equal(again(), true); run(s, .62); const T = a.actT; assert.equal(again(), true); assert.equal(a.actT, T, '暈的時候再被炸不重新計時');
});
test('連續被炸：每一下都扣血，暈著也扣；暈眩不重新計時，暈完 2.5 秒內也不會再暈', () => {
  const b = bang(1, 0, 'cracker', (s, a) => { a.hp = a.hpMax = 60; }), s = b.s, a = b.a; let n = 0, t = 0, free = 0, stuns = has(s.take(), 'stun').length; const at = [0];
  while (t < 6.5) { const h = a.hp; s.boom(b.q, { x: a.x + 1, y: 0, z: a.z }, 1.8); n++; assert.equal(a.hp, h - 1, '第 ' + n + ' 下沒扣血'); const e = has([...s.take(), ...run(s, .2)], 'stun'); t += .2; if (e.length) { stuns += e.length; at.push(t); } if (a.act !== 'stun') free += .2; }
  assert.equal(stuns, 3, '6.5 秒內只會暈 3 次'); for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] > 3, '暈眩間隔 ' + (at[i] - at[i - 1])); assert.ok(free > 4, '大部分時間能動 ' + free);
});
test('暈眩：頂的收招會中斷、衝撞和變澎不會暈、倒下優先；變大時暈著不彈人，效果時間照走', () => {
  const b = bang(1, 0, 'cracker', s => s.skill(1, 1)); assert.equal(b.a.act, 'stun'); assert.equal(has(b.s.take(), 'butt').length + has(run(b.s, .5), 'butt').length, 1); assert.equal(bang(1, 0, 'cracker', s => s.skill(1, 0)).a.act, 'charge'); assert.equal(bang(1, 0, 'cracker', s => s.skill(1, 2)).a.act, 'puff'); assert.equal(bang(1, 0, 'cracker', (s, a) => { a.hp = 1; }).a.act, 'dead');
  const c = bang(1, 0, 'cracker', (s, a) => { buff(s, 1, 'big'); a.dent = 1; }); Object.assign(c.s.actor(10), { x: c.a.x, z: c.a.z + 2.2 }); assert.equal(has(run(c.s, .6), 'knock').length, 0); near(c.a.buffT, GIFT.time.big - .6, .05); run(c.s, .2); Object.assign(c.s.actor(10), { x: c.a.x, z: c.a.z + 2.2 }); assert.equal(has(run(c.s, .1), 'knock').length, 1);
  const u = unpack(pack(bang(1, 0).s.s)); assert.equal(u.actors[0].act, 'stun'); near(u.actors[0].calmT, 3.18, .01);
});
/* 2026-12-30：4 秒起身（先 3 秒，同一天改）、衝撞無敵、變大兩下、狂暴模式 */
for (const how of Object.keys(HITS)) test('被打飛（' + how + '）：不管飛多久，從被打到算 4 秒整才能動；躺著不會再被打、不能撿紅包；起身後 1 秒保護', () => {
  const s = still(make([[-9, -9]], [[3, 4, 0], [-9, 9]])), a = s.actor(10); s.s.left = 58; HITS[how](s); let k = null; for (let i = 0; i < 9 && !k; i++) { s.step(); k = has(s.take(), 'knock').find(e => e.id === 10); } assert.ok(k); Object.assign(s.actor(1), { x: -9, z: -9, act: 'idle', actT: 0, buff: '', buffT: 0 }); let t = 0, down = 0;
  while (a.act === 'fly' || a.act === 'down') { assert.equal(s.skill(10, 0, 0), false); if (a.act === 'down') { down++; assert.equal(s.knock(a, s.actor(1), 0, 'charge'), false); if (down === 5) s.s.gifts.push({ id: 700, x: a.x, z: a.z, t: 9 }); if (down === 20) { assert.equal(s.s.gifts.length, 1); near(a.actT, t, .05); s.s.gifts = []; } } s.input(10, 1, 0, 1); s.step(); t += DT; assert.ok(t < 6); }
  near(t, 4, .04); assert.ok(down > 30); s.input(10, 0, 0, 0); assert.equal(s.knock(a, s.actor(1), 0, 'butt'), false); run(s, .9); assert.equal(s.knock(a, s.actor(1), 0, 'butt'), false); run(s, .15); assert.equal(s.knock(a, s.actor(1), 0, 'butt'), true);
});
test('被打飛：打包接續後起身時間不變；分出勝負時躺著的人很快就起來', () => {
  for (const wait of [.4, 1.5, 2.5, 3.5]) { const s = still(make([[-9, -9]], [[3, 4]])); s.knock(s.actor(10), s.actor(1), 0, 'butt'); run(s, wait); const u = new Sim(unpack(pack(s.s))); let t = wait; while (u.actor(10).act !== 'idle') { u.step(); t += DT; } near(t, 4, .06); }
  for (const wait of [.4, 1.5]) { const s = still(make([[-9, -9]], [[3, 4]])); s.knock(s.actor(10), s.actor(1), 0, 'butt'); run(s, wait); s.finish('human'); run(s, wait < 1 ? 1.9 : 1.25); assert.equal(s.actor(10).act, 'idle'); }
});
test('變大：炸兩下才扣一滴；第一下不扣血、不掉羊毛、不退不暈；連續炸每下都算；效果結束或換效果就重新算；打包保留', () => {
  const s = still(make([[3, -4]], [[3, 9]])), a = buff(s, 1, 'big'), full = a.hp, hit = () => { s.boom({ id: 9, kind: 'cracker', owner: 10, reflected: false, big: false, yaw: 0, x: 3, z: 9 }, { x: a.x + 1, y: 0, z: a.z }, 1.8); return s.take(); };
  let e = hit(); assert.equal(has(e, 'dent').length, 1); assert.equal(has(e, 'hit').length + has(e, 'wool').length + has(e, 'stun').length, 0); assert.equal(a.hp, full); assert.equal(a.pushT, 0); assert.equal(a.act, 'idle'); assert.equal(s.actor(10).hits, 0); assert.equal(unpack(pack(s.s)).actors[0].dent, 1);
  e = hit(); assert.equal(has(e, 'hit').length, 1, '馬上再一下就扣血'); assert.equal(a.hp, full - 1); assert.equal(a.act, 'stun'); assert.equal(a.dent, 0); assert.equal(s.actor(10).hits, 1);
  run(s, .65); hit(); assert.equal(a.dent, 1); buff(s, 1, 'big'); assert.equal(a.dent, 0); run(s, .65); hit(); assert.equal(a.dent, 1); run(s, 5); assert.equal(a.buff, ''); assert.equal(a.dent, 0); e = hit(); assert.equal(a.hp, full - 2, '沒變大時一下就扣');
  for (const k of ['', 'small', 'cool']) { const q = still(make([[3, -4]], [[3, 9]])); if (k) buff(q, 1, k); const n = q.actor(1), h = n.hp; q.boom({ id: 9, kind: 'rocket', owner: 10, reflected: false, yaw: 0, x: 3, z: 9 }, { x: 3, y: 0, z: -3.5 }, 1.2); assert.equal(n.hp, h - 1, k); }
});
test('狂暴模式：誰撿到都是全場 5 秒，冷卻馬上歸零、期間不產生冷卻（變澎除外）、結束後正常；別人的效果留著，撿到的人舊效果清掉', () => {
  for (const who of [1, 10]) { const s = still(make([[3, -9], [-9, -9]], [[-9, 9], [9, 9]])); for (const a of s.s.actors) a.cd = [3, 3, 3]; buff(s, 11, 'triple'); buff(s, 2, 'small'); buff(s, who, who === 1 ? 'cool' : 'huge'); buff(s, who, 'rage'); assert.equal(s.s.rage, 5); assert.equal(s.actor(who).buff, ''); assert.equal(s.actor(11).buff, 'triple'); assert.equal(s.actor(2).buff, 'small'); assert.ok(s.s.actors.every(a => a.cd.every((c, i) => c === (a.role === 'nian' && i === 2 ? 3 : 0))));
    let n = 0, t = 0; const T = [0, 0]; while (s.s.rage > 0) { if (s.skill(1, 1)) T[0]++; if (s.skill(10, 1, 0, { x: -9, z: 3 })) T[1]++; assert.ok(s.actor(1).cd[1] === 0 && s.actor(10).cd[1] === 0); s.step(); t += DT; } near(t, 5, .04); assert.ok(T[0] >= 14, '頂可以一直用：' + T[0]); assert.ok(T[1] >= 9 && T[1] <= 11, '丟的動作做完才能再丟：' + T[1]); run(s, 1.6); s.skill(1, 0); s.skill(10, 1); assert.ok(s.actor(1).cd[0] === 5 && s.actor(10).cd[1] === 3); }
  const s = still(make([[3, -9]], [[-9, 9]])); buff(s, 1, 'rage'); run(s, 3); near(s.s.rage, 2, .04); buff(s, 10, 'rage'); assert.equal(s.s.rage, 5, '再撿到重新計時'); s.finish('nian'); assert.equal(s.s.rage, 0);
});
test('狂暴模式：打包往返、接續後剩餘時間一樣；事件帶得出是狂暴', () => {
  const s = still(make([[3, -9]], [[-9, 9]])); s.rnd = () => .999; s.s.gifts.push({ id: 5, x: -9, z: 9, t: 9 }); const e = has(run(s, DT), 'gift'); assert.equal(e[0].kind, 'rage'); run(s, 2); const u = new Sim(unpack(pack(s.s))); near(u.s.rage, s.s.rage, .001); let t = 0; while (u.s.rage > 0) { assert.ok(u.skill(10, 0, t) || u.actor(10).act === 'dash'); u.step(); t += DT; } near(t, 3, .05);
});
test('狂暴模式最多幾顆炮：30 人全部一直丟，全部三倍', () => {
  for (const [k, buffs] of [[1, 0], [1, 10], [6, 0], [6, 24]]) { const s = still(Sim.create([...Array(30)].map((_, i) => ({ id: i + 1, role: i < k ? 'nian' : 'human' })), 3)); s.s.phase = 'play'; for (const a of s.s.actors) if (a.role === 'nian') a.hp = a.hpMax = 250; let b = 0; for (const a of s.s.actors) if (a.role === 'human' && b++ < buffs) { a.buff = 'triple'; a.buffT = 9; } s.give(s.s.actors[0], 'rage'); let top = 0, size = 0; while (s.s.rage > 0) { for (const a of s.s.actors) s.skill(a.id, a.role === 'nian' ? 2 : 1); s.step(); const p = pack(s.s); top = Math.max(top, s.s.shots.length); size = Math.max(size, p.byteLength); assert.equal(unpack(p).shots.length, s.s.shots.length); } console.log(`    年獸 ${k}、三倍 ${buffs} 人：最多 ${top} 顆、快照 ${size} 位元組`); assert.ok(size < 16384); }
});
test('30 人：出生不重疊、不在障礙物裡；打完整局都打包得回來', () => {
  for (const [n, k] of [[30, 1], [30, 3], [30, 7], [20, 5], [13, 3], [12, 1], [7, 1]]) { const s = Sim.create([...Array(n)].map((_, i) => ({ id: 250 - i, role: i < k ? 'nian' : 'human' })), 5), A = s.s.actors; for (const a of A) { assert.ok(Math.abs(a.x) <= 13 && Math.abs(a.z) <= 13); const r = a.role === 'nian' ? NIAN.r : HUMAN.r; assert.ok(!ARENA.blocks.some(b => Math.abs(a.x - b.x) < b.hx + r && Math.abs(a.z - b.z) < b.hz + r)); for (const b of A) if (a !== b) assert.ok(dist(a, b) > 1.2, '太近'); } assert.ok(A[0].hpMax <= 255); }
  let big = 0, ms = 0, c = 0, kinds = new Set(); for (let g = 0; g < 4; g++) { const s = Sim.create([...Array(30)].map((_, i) => ({ id: i + 1, role: i < 6 ? 'nian' : 'human' })), g), m = {}; while (s.s.phase !== 'end') { const t = performance.now(); for (const a of s.s.actors) botThink(s, a.id, m[a.id] ||= {}); s.step(); ms += performance.now() - t; c++; s.take(); if (c % 50 === 0) { const a = s.s.actors[c / 50 % 30], K = GIFT.kinds[a.role]; if (a.act !== 'dead') s.give(a, K[c / 50 % K.length]); } if (c % 10 === 0) { const b = pack(s.s), u = unpack(b); big = Math.max(big, b.byteLength); assert.equal(u.actors.length, 30); assert.deepEqual(u.actors.map(a => a.buff), s.s.actors.map(a => a.buff)); u.actors.forEach((a, i) => near(a.buffT, s.s.actors[i].buffT, .002)); assert.deepEqual(u.gifts.map(q => q.id), s.s.gifts.map(q => q.id)); u.gifts.forEach((q, i) => { near(q.x, s.s.gifts[i].x, .002); near(q.t, s.s.gifts[i].t, .002); }); assert.deepEqual(u.shots.map(q => q.big), s.s.shots.map(q => q.big)); for (const a of u.actors) kinds.add(a.buff); } } }
  assert.equal(kinds.size, 9, '每種效果都出現過'); console.log(`    30 人：快照最大 ${big} 位元組，30 個 NPC 加規則平均每步 ${(ms / c).toFixed(2)} 毫秒`);
});
test('輸入格式', () => { const o = unpackInput(packInput(70000, .5, -1, 3)); assert.equal(o.seq, 70000 & 65535); near(o.mx, .5, .01); near(o.yaw, 3, .001); assert.equal(unpackInput(new ArrayBuffer(8)), null); assert.equal(unpackInput('x'), null); });
test('沒填名字：空白算沒填、太長不算；不存自動名字，清空就忘掉', () => {
  for (const v of ['', '  ', '　\u200b', undefined]) assert.equal(blankName(v), true); for (const v of ['小明', '一二三四五六七八九', 'x'.repeat(300)]) assert.equal(blankName(v), false);
  const m = new Map(), old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) } });
  try { assert.equal(saveName('小明'), '小明'); assert.equal(loadName(), '小明'); saveName('一二三四五六七八九'); assert.equal(loadName(), '小明'); assert.equal(saveName(''), null); assert.equal(m.size, 0); assert.equal(loadName(), ''); } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; }
});
test('名字驗證', () => { assert.equal(cleanName('  小明 '), '小明'); assert.equal(cleanName(''), null); assert.equal(cleanName('　 \u200b'), null); assert.equal(cleanName('一二三四五六七八'), '一二三四五六七八'); assert.equal(cleanName('一二三四五六七八九'), null); assert.equal(cleanName('a\u202eb\nc'), 'abc'); assert.equal(cleanName('<b>'), '<b>'); assert.equal(cleanName(5), null); assert.equal(cleanName('🐑🐑'), '🐑🐑'); });
console.log(`\n規則測試：${n} 通過、${bad} 失敗`); process.exit(bad ? 1 : 0);
