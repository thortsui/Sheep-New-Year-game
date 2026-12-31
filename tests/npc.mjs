// NPC 測試：加減與上限、讓位、當年獸、混合房間、換房主、只剩一位真人、重新開始、電腦模式、不卡牆、不偷看。假網路，約 30 秒。node tests/npc.mjs [情境名稱的一部分]
// 勝負平衡另外看 tests/npc_balance.mjs
import assert from 'node:assert/strict';
import { createSession } from '../js/session.js'; import { botThink } from '../js/bot.js'; import { Sim, DT } from '../js/sim.js'; import { FakeNet, wait } from '../js/net.js'; import { ARENA, HUMAN, NIAN, suggestNian } from '../js/config.js'; 
const cases = [], test = (t, f) => cases.push([t, f]), until = async (f, ms, what) => { const e = Date.now() + ms; while (Date.now() < e) { if (f()) return; await wait(20); } throw new Error('等不到：' + what); };
async function room(n) {
  const net = new FakeNet({ delay: 40, jitter: 30, loss: .03, seed: 3 }), P = [], add = async name => { const tr = net.transport(), s = createSession({ name, transport: tr, store: null }); s.fixedScore = 100 - P.length * 5; s.tr0 = tr; s.log = []; for (const t of ['error', 'end', 'migrate']) s.on(t, e => s.log.push({ t, e })); if (P.length) await s.join(P.find(p => p.isHost).code); else await s.host(); P.push(s); return s; };
  for (let i = 0; i < n; i++) await add(i ? '玩家' + i : '房主'); return { net, P, h: P[0], add, close: () => P.forEach(p => p.leave()) };
}
const npc = s => s.room.players.filter(p => p.bot), nians = s => s.room.players.filter(p => p.role === 'nian'), playing = P => until(() => P.every(p => p.room.phase === 'play'), 7000, '開始'), kill = s => { s.asleep = true; s.tr0.crash(); };
const pos = s => new Map(s.sim.s.actors.map(a => [a.id, [a.x, a.z]])), movedBots = (s, a) => npc(s).filter(b => { const q = s.sim.actor(b.id), p = a.get(b.id); return q && p && Math.hypot(q.x - p[0], q.z - p[1]) > .8; }).length;

test('加減、上限 30、名字不重複、只有房主能改、請離', async () => {
  const { P, h, close } = await room(2); h.setBots(4); assert.equal(npc(h).length, 4); h.setBots(99); assert.equal(h.room.players.length, 30); assert.equal(npc(h).length, 28); h.setBots(3); assert.equal(npc(h).length, 3); await until(() => npc(P[1]).length === 3, 2000, '訪客看到 NPC');
  assert.equal(new Set(h.room.players.map(p => p.name)).size, 5); assert.deepEqual(npc(h).map(p => p.name), ['電腦1', '電腦2', '電腦3']); assert.deepEqual(npc(P[1]).map(p => p.name), ['電腦1', '電腦2', '電腦3']);
  assert.equal(P[1].setBots(9), false); assert.equal(P[1].addBots(1), false); assert.equal(h.setBots(-1), false); assert.equal(h.setBots(1.5), false); h.kick(npc(h)[0].id); assert.equal(npc(h).length, 2); h.removeBots(); assert.equal(h.room.players.length, 2); close();
});
test('電腦N：請離後補最小空號、不撞真人名字、讓位和重新開始不改號碼、當年獸仍叫電腦N', async () => {
  const { h, P, add, close } = await room(1), names = () => npc(h).map(p => p.name); await add('電腦2'); h.setBots(3); assert.deepEqual(names(), ['電腦1', '電腦3', '電腦4']); h.kick(npc(h)[1].id); assert.deepEqual(names(), ['電腦1', '電腦4']); h.addBots(1); assert.deepEqual(names(), ['電腦1', '電腦4', '電腦3']); const x = await add('電腦1'); assert.notEqual(h.room.players.find(p => p.id === x.me).name, '電腦1');
  h.setPick({ mode: 'manual', ids: npc(h).map(p => p.id).slice(0, 2) }); h.start(); assert.deepEqual(nians(h).map(p => p.name), ['電腦1', '電腦4']); await playing(P); h.sim.finish('human'); await until(() => P.every(p => p.room.phase === 'result'), 2000, '結算'); assert.ok(P[1].room.result.stats.filter(q => q.bot).every(q => /^電腦\d+$/.test(q.name))); h.restart(); assert.deepEqual(names(), ['電腦1', '電腦4', '電腦3']); close();
});
test('電腦模式沒填名字：一般人是玩家1，當年獸是羊獸，電腦照樣叫電腦N；重新開始不變', async () => {
  for (const [role, count, me] of [['human', null, '玩家1'], ['nian', null, '羊獸'], ['nian', 3, '羊獸']]) { const s = createSession({ name: '', offline: true }), all = () => s.room.players.map(p => p.name).join(); await s.solo({ role, bots: 5, count }); const want = me + ',電腦1,電腦2,電腦3,電腦4,電腦5'; assert.equal(all(), want); s.sim.finish('nian'); await until(() => s.room.phase === 'result', 5000, '結算'); assert.equal(s.room.result.stats.find(q => q.id === s.me).name, me); s.restart(); assert.equal(all(), want); s.leave(); }
});
test('等待室滿了：真人進來就有 NPC 讓位，指定當年獸的 NPC 最後才走；全是真人才算滿', async () => {
  const { h, add, close } = await room(1); h.setBots(29); const keep = npc(h).at(-1).id; h.setPick({ mode: 'manual', ids: [keep] }); await add('新人'); assert.equal(h.room.players.length, 30); assert.equal(npc(h).length, 28); assert.ok(h.room.players.some(p => p.id === keep));
  for (let i = 0; i < 28; i++) await add('真人' + i); assert.equal(npc(h).length, 0); assert.equal(h.room.players.length, 30); await assert.rejects(add('第三一'), e => e.code === 'full'); close();
});
test('遊戲中滿了：真人先進來旁觀，場上不變，下一局 NPC 讓位', async () => {
  const { P, h, add, close } = await room(1); h.setBots(29); h.setPick({ mode: 'random' }); h.start(); await playing(P); const x = await add('晚到'), y = await add('更晚'); assert.equal(h.sim.s.actors.length, 30); assert.equal(h.room.players.length, 32); assert.equal(x.room.players.find(p => p.id === x.me).role, 'spectator'); await until(() => x.frame().actors.length === 30, 2000, '看得到場上');
  h.sim.finish('nian'); await until(() => P.every(p => p.room.phase === 'result'), 2000, '結算'); assert.equal(h.room.result.stats.filter(q => q.bot).length, 29); h.restart(); await playing(P); assert.equal(h.room.players.length, 30); assert.equal(npc(h).length, 27); assert.ok([x, y].every(s => h.sim.actor(s.me))); close();
});
test('NPC 當年獸：自願不夠由 NPC 補、指定、隨機都抽得到；自願的真人優先', async () => {
  const { h, P, close } = await room(2); assert.equal(h.start(), false); h.setBots(4); assert.equal(h.start(), true); assert.ok(nians(h).length === 2 && nians(h).every(p => p.bot)); h.toLobby(); h.setVolunteer(true); h.setPick({ count: 2 }); h.start(); assert.ok(nians(h).some(p => p.id === h.me) && nians(h).some(p => p.bot)); h.toLobby();
  const b = npc(h)[1].id; h.setPick({ mode: 'manual', ids: [b] }); h.start(); assert.deepEqual(nians(h).map(p => p.id), [b]); const seen = new Set(); for (let i = 0; i < 80; i++) { h.toLobby(); h.setPick({ mode: 'random', count: 1 }); h.start(); seen.add(!!nians(h)[0].bot); } assert.equal(seen.size, 2); assert.equal(P[1].st, 'guest'); close();
});
test('混合房間換房主：NPC 不會被選為房主，接續後繼續動，再換一次也一樣；最後只剩一位真人照玩', async () => {
  const { P, h, close } = await room(3); h.setBots(5); h.setPick({ mode: 'manual', ids: [npc(h)[0].id] }); for (const b of h.R.players) if (b.bot) b.score = 200; h.start(); await playing(P); await wait(1200); const names = npc(h).map(p => p.name), hp = nians(h)[0].id, left = h.sim.s.left;
  kill(h); const [, a, b] = P; await until(() => a.isHost && !a.paused && b.room.hostId === a.me && !b.paused, 17000, '第一次接手'); assert.deepEqual(npc(a).map(p => p.name), names); assert.ok(a.sim.actor(hp) && left - a.sim.s.left < 4); let at = pos(a); await wait(1500); assert.ok(movedBots(a, at) >= 3, '接手後 NPC 要會動');
  kill(a); await until(() => b.isHost && !b.paused, 17000, '第二次接手'); at = pos(b); await wait(1500); assert.ok(movedBots(b, at) >= 3); await wait(9500); assert.equal(b.room.phase, 'play', '只剩一位真人還能玩'); assert.equal(b.room.players.filter(p => !p.bot).length, 1); assert.equal(b.room.players.length, 6);
  b.sim.finish('human'); await until(() => b.room.phase === 'result', 1000, '結算'); assert.equal(b.restart(), true); assert.equal(b.room.phase, 'countdown'); close();
});
test('狂暴模式中換房主：剩餘時間、躺著的人都接續，新房主那邊照樣沒有冷卻，時間到恢復；訪客看得到剩幾秒', async () => {
  const { P, h, close } = await room(3); h.setBots(4); h.setPick({ mode: 'manual', ids: [npc(h)[0].id] }); h.start(); await playing(P); h.sim.dropGift = () => { }; h.sim.s.gifts = []; const [, a, b] = P; h.sim.give(h.sim.actor(b.me), 'rage'); h.sim.knock(h.sim.actor(b.me), h.sim.actor(nians(h)[0].id), 0, 'butt'); await wait(700); const r = a.frame().rage; assert.ok(r > 3.5 && r < 4.8, '訪客看到剩 ' + r); assert.ok(a.sim === null);
  kill(h); await until(() => a.isHost && !a.paused && !b.paused, 17000, '接手'); const S = a.sim, k = S.s.rage; assert.ok(k > 2 && k < 4.7, '接手後剩 ' + k); S.dropGift = () => { }; const q = S.actor(b.me); assert.ok(q.act === 'down' || q.act === 'fly'); const T = q.actT, t0 = S.s.left; const me = S.actor(a.me); Object.assign(me, { act: 'idle', actT: 0, inv: 9 }); assert.equal(S.skill(a.me, 0, 0), true); assert.equal(me.cd[0], 0); await until(() => q.act !== 'down' && q.act !== 'fly', 6000, '起身'); assert.ok(Math.abs(t0 - S.s.left - (HUMAN.up - T)) < .2, '起身時間 ' + (t0 - S.s.left)); await until(() => S.s.rage === 0, 6000, '狂暴結束'); Object.assign(me, { act: 'idle', actT: 0, inv: 9, cd: [0, 0, 0] }); assert.equal(S.skill(a.me, 0, 0), true); assert.ok(me.cd[0] > 3); close();
});
test('重新開始：NPC 不擋「全部人都按」', async () => { const { P, h, close } = await room(3); h.setBots(4); h.setPick({ mode: 'random' }); h.start(); await playing(P); h.sim.finish('human'); await until(() => P.every(p => p.room.phase === 'result'), 2000, '結算'); P[1].restart(); await wait(400); assert.equal(h.room.phase, 'result'); P[2].restart(); await playing(P); assert.equal(h.room.round, 2); assert.equal(h.sim.s.actors.length, 7); close(); });
test('電腦模式：三種角色、年獸數量、沒有房號、重新開始、整局打完', async () => {
  for (const [role, bots, count] of [['nian', 5, null], ['human', 5, null], ['random', 11, null], ['nian', 5, 3], ['human', 2, 3], ['human', 1, null], ['nian', 1, 3]]) {
    const s = createSession({ name: '阿明', offline: true }); assert.equal(await s.solo({ role, bots, count }), true); assert.equal(s.code, null); assert.equal(s.link, null); assert.equal(s.room.players.length, bots + 1); const n = nians(s), me = s.room.players.find(p => p.id === s.me), want = Math.min(count || suggestNian(bots + 1), bots); assert.equal(n.length, want, role); if (role !== 'random') assert.equal(me.role, role);
    s.sim.finish('nian'); s.pump(0); await until(() => s.room.phase === 'result', 1000, '結算'); assert.equal(s.restart(), true); if (role !== 'random') assert.equal(s.room.players.find(p => p.id === s.me).role, role); s.leave();
  }
  const s = createSession({ name: '阿明', offline: true }); await s.solo({ role: 'human', bots: 4 }); await until(() => s.room.phase === 'play', 5000, '開始'); s.hidden = true; await wait(100); const l = s.sim.s.left; await wait(700); assert.equal(s.sim.s.left, l, '切到別的 App 就暫停'); s.hidden = false; await wait(400); assert.ok(s.sim.s.left < l); s.leave();
});

const seeded = f => () => { const real = Math.random; let q = 11; Math.random = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 2 ** 32; }; try { return f(); } finally { Math.random = real; } };
test('不卡牆：隔著障礙物也追得到；整局沒有人原地推牆', seeded(() => {
  let slow = 0; for (let i = 0; i < 200; i++) { const s = Sim.create([{ id: 1, role: 'nian' }, { id: 2, role: 'human' }], i), a = s.actor(1), h = s.actor(2), b = ARENA.blocks[i % 7], g = i * 2.4, m = {}; s.s.phase = 'play'; a.x = b.x + Math.sin(g) * 3; a.z = b.z + Math.cos(g) * 3; h.x = b.x - Math.sin(g) * 3; h.z = b.z - Math.cos(g) * 3; s.bump(); s.act(h, DT); let t = 0; while (t < 6 && Math.hypot(a.x - h.x, a.z - h.z) > 2.6) { botThink(s, 1, m); a.cd = [9, 9, 9]; s.step(); t += DT; } if (t >= 6) slow++; } assert.equal(slow, 0, slow + ' 次繞不過去');
  let stuck = 0, n = 0; for (let g = 0; g < 15; g++) { const s = Sim.create([...Array(12)].map((_, i) => ({ id: i + 1, role: i < 2 ? 'nian' : 'human' })), g), m = {}, last = {}; while (s.s.phase !== 'end') { for (const a of s.s.actors) botThink(s, a.id, m[a.id] ||= {}); s.step(); for (const a of s.s.actors) { const l = last[a.id] ||= { x: a.x, z: a.z, t: 0 }; if (Math.hypot(a.x - l.x, a.z - l.z) > .15 /* 一般人慢慢走每秒 0.8 公尺，來回繞也會超過 */ || Math.hypot(a.mx, a.mz) < .3 || !['idle', 'run'].includes(a.act)) last[a.id] = { x: a.x, z: a.z, t: 0 }; else if ((l.t += DT) > 1) { stuck++; l.t = -1e9; } n++; } } } assert.equal(stuck, 0, `${stuck} 次想走卻超過 1 秒沒動`);
}));
test('不偷看：不讀對手的冷卻、搖桿、狀態秒數，也不讀飛行物落點', seeded(() => {
  const s = Sim.create([...Array(8)].map((_, i) => ({ id: i + 1, role: i < 2 ? 'nian' : 'human' })), 5), m = {}, bad = new Set(), SECRET = ['cd', 'mx', 'mz', 'inv', 'hp', 'ax', 'az'], real = s.s; let who = null;
  const guard = (o, keys, mine) => new Proxy(o, { get: (t, k) => { if (who && keys.includes(k) && !mine(t)) bad.add(k); return t[k]; } }); const view = { actor: id => real.actors.find(a => a.id === id), input: (...a) => { who = null; s.input(...a); }, skill: (...a) => { const w = who; who = null; const r = s.skill(...a); who = w; return r; }, get s() { return new Proxy(real, { get: (t, k) => k === 'actors' ? t.actors.map(a => who && a.role !== who.role ? guard(a, SECRET, () => false) : a) : k === 'shots' ? t.shots.map(q => guard(q, ['tx', 'tz', 'dur', 'yaw'], () => false)) : t[k] }); } };
  // warnsOf() 會讀落點再由 seenBy() 過濾，那是畫面也會畫的東西；所以只檢查它以外的讀取
  const stackOk = () => /warnsOf/.test(new Error().stack); const add = bad.add.bind(bad); bad.add = k => stackOk() ? bad : add(k);
  while (real.phase !== 'end') { for (const a of [...real.actors]) { who = a; botThink(view, a.id, m[a.id] ||= {}); who = null; } s.step(); } assert.deepEqual([...bad], []);
}));
test('看得到的攻擊才躲：一般人會躲開彈回來的鞭炮，有反應時間、也會漏看；衝撞沒有預警，不會未卜先知', seeded(() => {
  const go = f => { let hit = 0; for (let i = 0; i < 200; i++) { const s = Sim.create([{ id: 1, role: 'nian' }, { id: 2, role: 'human' }], i), n = s.actor(1), h = s.actor(2), m = {}; s.s.phase = 'play'; s.dropGift = () => { }; Object.assign(n, { x: 3, z: -9, yaw: 0 }); Object.assign(h, { x: 3, z: 0, yaw: Math.PI, cd: [9, 9, 9] }); for (let k = 0; k < 20; k++) { botThink(s, 2, m); h.mx = h.mz = 0; } f(s); for (let k = 0; k < 45; k++) { botThink(s, 2, m); h.cd = [9, 9, 9]; s.step(); } if (s.take().some(e => e.t === 'knock')) hit++; } return hit; };
  const back = go(s => s.s.shots.push({ id: 900, kind: 'cracker', owner: 2, reflected: true, big: false, by: 1, x: 3, z: -8, y0: 1, tx: 3, tz: 0, high: NIAN.puff.back.high, t: 0, dur: NIAN.puff.back.fly, yaw: 0, gone: 0, range: 0 })), run = go(s => s.skill(1, 0, 0)); console.log(`    不能衝刺時，200 次被彈回來的鞭炮炸到 ${back} 次、被 9 公尺外的衝撞撞到 ${run} 次`);
  assert.ok(back > 2 && back < 190, `鞭炮 ${back}`); assert.ok(run > 180, `衝撞 ${run}：0.35 秒就到，躲得掉表示偷看`);
}));

const pick = process.argv[2], todo = cases.filter(c => !pick || c[0].includes(pick)); let bad = 0; process.on('unhandledRejection', e => { bad++; console.log('✗ 未處理的錯誤', e); }); const t0 = Date.now(), go = async ([t, f]) => { try { await f(); console.log('  通過', t); } catch (e) { bad++; console.log('✗ 失敗', t, '\n   ', String(e.message).slice(0, 300), (e.stack || '').split('\n').find(l => l.includes('npc.mjs'))?.trim()); } };
const sync = todo.filter(c => c[1].length === 0 && c[1].constructor.name !== 'AsyncFunction'); for (const c of sync) await go(c); await Promise.all(todo.filter(c => !sync.includes(c)).map(go));
console.log(`\nNPC 測試：${todo.length - bad} 通過、${bad} 失敗，${((Date.now() - t0) / 1000).toFixed(0)} 秒`); process.exit(bad ? 1 : 0);
