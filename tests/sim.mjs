// 規則測試：node tests/sim.mjs（約 2 秒，不用網路）
import assert from 'node:assert/strict';
import { Sim, DT, speedOf, landing, warnsOf, seenBy, pack, unpack, packInput, unpackInput, cdMax, pose } from '../js/sim.js';
import { botThink } from '../js/bot.js';
import { ARENA, HUMAN, NIAN, suggestNian, nianHp, coolScale } from '../js/config.js';
import { cleanName, blankName, saveName, loadName } from '../js/session.js';
let n = 0, bad = 0; const test = (t, f) => { try { f(); n++; console.log('  通過', t); } catch (e) { bad++; console.log('✗ 失敗', t, '\n', e.message, e.stack.split('\n')[2]); } };
/** ids 1.. 是年獸，10.. 是一般人；直接放到指定位置並跳過倒數 */
const make = (nians, humans) => { const P = [...nians.map((_, i) => ({ id: i + 1, role: 'nian' })), ...humans.map((_, i) => ({ id: i + 10, role: 'human' }))], s = Sim.create(P, 7); s.s.phase = 'play'; s.s.pre = 0; nians.forEach((p, i) => Object.assign(s.actor(i + 1), { x: p[0], z: p[1], yaw: p[2] ?? 0 })); humans.forEach((p, i) => Object.assign(s.actor(i + 10), { x: p[0], z: p[1], yaw: p[2] ?? 0 })); return s; };
const run = (s, sec, f) => { const ev = []; for (let i = 0; i < Math.round(sec / DT); i++) { f && f(s, i); s.step(); ev.push(...s.take()); } return ev; }, near = (a, b, e = .12) => assert.ok(Math.abs(a - b) <= e, `${a} 應該接近 ${b}`), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), has = (ev, t) => ev.filter(e => e.t === t);

test('血量公式：1、4、8、9 個一般人與多隻年獸', () => {
  const hp = (h, k) => Sim.create([...Array(h + k)].map((_, i) => ({ id: i + 1, role: i < k ? 'nian' : 'human' }))).s.actors[0].hp;
  assert.deepEqual([hp(1, 1), hp(4, 1), hp(8, 1), hp(9, 1)], [5, 20, 40, 45]); assert.deepEqual([hp(8, 2), hp(9, 2), hp(9, 3), hp(1, 3), hp(3, 2)], [20, 23, 15, 3, 8]); assert.equal(nianHp(10, 3), 17);
});
test('年獸數量建議與冷卻隨人數縮短', () => { assert.deepEqual([2, 7, 8, 11, 12].map(suggestNian), [1, 1, 2, 2, 3]); assert.equal(coolScale(4), 1); near(coolScale(5), .94, 1e-9); near(coolScale(11), .58, 1e-9); assert.equal(coolScale(50), .5); assert.deepEqual(cdMax('human', 11), [4, 3, 6]); near(cdMax('nian', 9)[0], 3.5, 1e-9); });
test('冷卻時間：衝撞5 頂0 變澎10；衝刺4 鞭炮3 沖天炮6', () => {
  for (const [who, i, cd, act] of [[1, 0, 5, 1.05], [1, 1, 0, .38], [1, 2, 10, 1.5], [10, 0, 4, .25], [10, 1, 3, .35], [10, 2, 6, .75]]) { const s = make([[0, -8]], [[-11, 11, Math.PI]]); assert.ok(s.skill(who, i)); let t = 0; while (!s.skill(who, i) && t < 20) { s.step(); t += DT; } near(t, Math.max(cd, act), .08); }
});
test('動作途中不能用別的技能；倒數和結束不能用', () => { const s = make([[0, -8]], [[0, 11, Math.PI]]); s.skill(1, 0); assert.equal(s.skill(1, 1), false); s.s.phase = 'countdown'; assert.equal(s.skill(10, 0), false); s.s.phase = 'end'; assert.equal(s.skill(10, 0), false); assert.equal(s.skill(10, 7), false); assert.equal(s.skill(99, 0), false); });
test('衝撞：預警 0.55 秒不動，再衝 9 公尺、0.5 秒，撞飛路上的人', () => { const s = make([[-4, -11, 0]], [[-4, -5], [4, 4]]), a = s.actor(1); s.skill(1, 0); run(s, .5); near(a.z, -11, .01); assert.equal(a.act, 'charge_warn'); const ev = run(s, .6); near(a.z, -2, .02); assert.equal(has(ev, 'charge').length, 1); assert.deepEqual(has(ev, 'knock').map(e => e.id), [10]); assert.equal(a.knocks, 1); });
test('被衝撞飛非常遠：空曠處約 20 公尺，不出場、不卡在障礙物裡', () => {
  const s = make([[4, -12, 0]], [[4, -9]]), h = s.actor(10), z = h.z; s.knock(h, s.actor(1), 0, 'charge'); run(s, 1.5); assert.ok(h.z - z > 19 && h.z - z < 21.5, `飛了 ${h.z - z}`);
  for (let i = 0; i < 300; i++) { const q = make([[0, -4]], [[Math.sin(i * 7) * 12, Math.cos(i * 3) * 12]]), a = q.actor(10); q.bump(); run(q, .05); q.knock(a, q.actor(1), i * .37, 'charge'); run(q, 1.6); assert.equal(a.act, 'down'); assert.ok(Math.abs(a.x) <= 13.01 && Math.abs(a.z) <= 13.01); assert.ok(!ARENA.blocks.some(b => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - b.hx), Math.max(0, Math.abs(a.z - b.z) - b.hz)) < HUMAN.r - .01), '卡在障礙物'); }
});
test('衝撞被障礙物擋下，不會穿過去', () => { const s = make([[0, -6, 0]], [[8, 11]]); s.skill(1, 0); run(s, 1.5); assert.ok(s.actor(1).z <= -ARENA.blocks[0].hz - NIAN.r + .01); });
test('頂：0.18 秒後只打正前方扇形 2.4 公尺，打飛後倒地 1.2 秒、起身 1 秒內不再被擊退', () => {
  const s = make([[4, 0, 0]], [[4, 2], [4, -2], [4, 3.2]]), h = s.actor(10); s.skill(1, 1); assert.equal(has(run(s, .13), 'knock').length, 0); const ev = run(s, .1); assert.deepEqual(has(ev, 'knock').map(e => e.id), [10]);
  run(s, .3); assert.equal(h.act, 'fly'); assert.ok(h.y > .8); let t = 0; while (h.act === 'fly') { s.step(); t += DT; } assert.ok(h.z > 9, '要被打退 9 公尺左右'); let d = 0; while (h.act === 'down') { s.step(); d += DT; } near(d, HUMAN.down, .05);
  s.take(); assert.equal(s.knock(h, s.actor(1), 0, 'butt'), false); run(s, .9); assert.equal(s.knock(h, s.actor(1), 0, 'butt'), false); run(s, .2); assert.equal(s.knock(h, s.actor(1), 0, 'butt'), true);
});
test('衝刺：往面對方向 4 公尺、0.25 秒', () => { const s = make([[0, -10]], [[4, 0, Math.PI / 2]]); s.skill(10, 0); const x = s.actor(10).x; s.actor(1).x = -8; run(s, .3); near(s.actor(10).x - x, 4, .02); });
test('鞭炮：瞄最近的活年獸按下當時的位置，1.2 秒落地，拋物線，扣 1 滴、掉羊毛', () => {
  const s = make([[-9, -9], [3, 3]], [[3, 10, 0]]); s.skill(10, 1); near(s.s.shots[0].tx, 3, .01); near(s.s.shots[0].tz, 3, .01); run(s, .6); const y = pose(s.s.shots[0]).y; assert.ok(y > 3 && y < 3.5, '最高點 ' + y); const ev = run(s, .55); assert.equal(has(ev, 'boom').length, 0); ev.push(...run(s, .1)); assert.equal(has(ev, 'boom').length, 1); assert.equal(s.actor(2).hp, s.actor(2).hpMax - 1); assert.equal(s.actor(10).hits, 1); assert.equal(s.s.wools.length, 1);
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
test('年獸跑速是一般人的 1.5 倍，變澎時再乘 0.55', () => { near(speedOf('nian', 'run') / speedOf('human', 'run'), 1.5, 1e-9); near(speedOf('nian', 'puff'), 6.9 * .55, 1e-9); const s = make([[4, -10]], [[-4, -10]]); run(s, 1, () => { s.input(1, 0, 1, 0); s.input(10, 0, 1, 0); }); near((s.actor(1).z + 10) / (s.actor(10).z + 10), 1.5, .02); });
test('倒下的年獸不會被瞄準', () => { const s = make([[3, 3], [-9, -9]], [[3, 10]]); s.actor(1).act = 'dead'; s.skill(10, 1); near(s.s.shots[0].tx, -9, .01); });
test('沖天炮：預警 0.5 秒，直線飛，打中扣血；射程 16 公尺；障礙物會擋', () => {
  const s = make([[4, -4]], [[4, 8, Math.PI]]); s.skill(10, 2); run(s, .45); assert.equal(s.s.shots.length, 0); run(s, .1); assert.equal(s.s.shots.length, 1); run(s, .7); assert.equal(s.actor(1).hp, s.actor(1).hpMax - 1);
  const f = make([[-8, -12]], [[4, 12, Math.PI]]); f.skill(10, 2); const b = has(run(f, 2), 'boom')[0]; near(b.z, 12 - 16, .4);
  const w = make([[0, -5]], [[0, 6, Math.PI]]); w.skill(10, 2); run(w, 2); assert.equal(w.actor(1).hp, w.actor(1).hpMax);
});
test('連續爆炸：0.6 秒無敵，不會一次扣光', () => { const s = make([[3, 3]], [[3, 9], [2, 9], [4, 9], [5, 9]]); for (let i = 10; i < 14; i++) s.skill(i, 1); run(s, 1.3); assert.equal(s.actor(1).hp, s.actor(1).hpMax - 1); });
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
test('變澎結束後就會受傷', () => { const s = make([[4, -2]], [[4, 6, Math.PI]]); s.skill(1, 2); run(s, 1.55); s.skill(10, 2); run(s, 1.2); assert.equal(s.actor(1).hp, s.actor(1).hpMax - 1); });
test('預警過濾：一般人只看年獸的、年獸只看一般人的、旁觀者都有', () => {
  const s = make([[-3, 0, 0], [-8, -8]], [[4, 9, Math.PI], [5, 9], [6, 9]]); s.skill(1, 0); s.skill(2, 1); s.skill(10, 2); s.skill(11, 1); s.step(); const w = warnsOf(s.s); assert.deepEqual(w.map(q => q.side + q.shape).sort(), ['humancircle', 'humanline', 'nianfan', 'nianline']);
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
  try { for (let g = 0; g < 20; g++) {
    const s = Sim.create([...Array(12)].map((_, i) => ({ id: i + 1, role: i < 3 ? 'nian' : 'human' })), 99 + g), m = {}; for (let i = 0; i < 300 + g * 40; i++) { for (let j = 1; j < 13; j++) botThink(s, j, m[j] ||= {}); s.step(); }
    const same = (x, y, at) => { if (typeof x === 'number') assert.ok(Math.abs(x - y) <= .009 || Math.abs(Math.abs(x - y) - Math.PI * 2) <= .009, `${at}：${x} 還原成 ${y}`); else if (x && typeof x === 'object') for (const k in x) same(x[k], y?.[k], at + '.' + k); else assert.equal(y, x, at); };
    const buf = pack(s.s), u = unpack(buf); assert.ok(buf.byteLength < 1100); near(s.s.t, u.t, 1); for (const k of ['round', 'phase', 'pre', 'left', 'humans', 'seed', 'next', 'winner', 'actors', 'wools']) same(s.s[k], u[k], k);
    assert.equal(u.shots.length, s.s.shots.length); s.s.shots.forEach((q, i) => { for (const k of ['id', 'owner', 'by', 'kind', 'reflected', 'x', 'z', 't', ...(q.kind === 'rocket' ? ['yaw', 'gone'] : ['y0', 'tx', 'tz', 'high', 'dur'])]) same(q[k], u.shots[i][k], 'shots.' + k); });
    const a = Sim.load(s.dump()), b = new Sim(u), c = Sim.load(s.dump()); for (const q of [a, b, c]) for (let i = 0; i < 15; i++) q.step(); assert.deepEqual(a.dump(), c.dump());
    for (const p of a.s.actors) { const q = b.actor(p.id); if (q.hp !== p.hp) { edge++; assert.ok(Math.abs(q.hp - p.hp) === 1, '血量差太多'); } assert.ok(dist(p, q) < .65, '位置差 ' + dist(p, q)); } near(a.s.left, b.s.left, .01); // .65＝最快動作（衝撞）一格的距離
  } assert.ok(edge <= 1, '血量不同 ' + edge + ' 次'); /* 剛好站在爆炸邊緣時，四捨五入會差一滴（400 局約 2%），20 局容許一次 */ } finally { Math.random = real; }
  assert.equal(unpack(new ArrayBuffer(9)), null);
});
test('輸入格式', () => { const o = unpackInput(packInput(70000, .5, -1, 3)); assert.equal(o.seq, 70000 & 65535); near(o.mx, .5, .01); near(o.yaw, 3, .001); assert.equal(unpackInput(new ArrayBuffer(8)), null); assert.equal(unpackInput('x'), null); });
test('沒填名字：空白算沒填、太長不算；不存自動名字，清空就忘掉', () => {
  for (const v of ['', '  ', '　\u200b', undefined]) assert.equal(blankName(v), true); for (const v of ['小明', '一二三四五六七八九', 'x'.repeat(300)]) assert.equal(blankName(v), false);
  const m = new Map(), old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) } });
  try { assert.equal(saveName('小明'), '小明'); assert.equal(loadName(), '小明'); saveName('一二三四五六七八九'); assert.equal(loadName(), '小明'); assert.equal(saveName(''), null); assert.equal(m.size, 0); assert.equal(loadName(), ''); } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; }
});
test('名字驗證', () => { assert.equal(cleanName('  小明 '), '小明'); assert.equal(cleanName(''), null); assert.equal(cleanName('　 \u200b'), null); assert.equal(cleanName('一二三四五六七八'), '一二三四五六七八'); assert.equal(cleanName('一二三四五六七八九'), null); assert.equal(cleanName('a\u202eb\nc'), 'abc'); assert.equal(cleanName('<b>'), '<b>'); assert.equal(cleanName(5), null); assert.equal(cleanName('🐑🐑'), '🐑🐑'); });
console.log(`\n規則測試：${n} 通過、${bad} 失敗`); process.exit(bad ? 1 : 0);
