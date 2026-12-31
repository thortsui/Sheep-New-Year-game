// 加入房間：用真的介面點按、真的 PeerJS、手機直式。教學關得掉、離開後換一間、取消再加入、錯的房號、貼上的房號、版本不同、房主凍住再回來。
// 約 110 秒，要外網。PW=<playwright-core 資料夾> node tests/join_browser.mjs
import { open, finish } from './view_env.mjs'; const fails = [], all = [];
const ok = (v, t) => { console.log(v ? '通過' : '失敗', t); if (!v) fails.push(t); };
const dev = async () => { const d = await open({ w: 390, h: 844 }), p = d.p; all.push(d); p.setDefaultTimeout(9000);
  p.settle = async () => { const t = Date.now(); await p.waitForFunction(() => document.querySelector('#busy').hidden, null, { timeout: 45000 }); return Date.now() - t; };
  p.host = async () => { await p.tap('#bhost'); await p.waitForFunction('sheep.s?.room', null, { timeout: 30000 }); return p.textContent('#rcode'); };
  p.join = async c => { await p.fill('#code', c); await p.tap('#bjoin'); return p.settle(); };
  p.quit = async () => { if (await p.isVisible('#guide')) await p.tap('#gclose'); await p.tap('#bexit'); await p.tap('#ayes'); await p.waitForTimeout(300); };
  p.code = () => p.evaluate(() => sheep.s?.room?.code || null); p.n = () => p.evaluate(() => sheep.s?.room?.players.length || 0); return p; };
try {
  const [H, G, J] = await Promise.all([dev(), dev(), dev()]), a = await H.host(), b = await J.host(), none = ['000000', '000001', '000002'].find(c => c !== a && c !== b);
  let t = await G.join(none); ok((await G.textContent('#herr')).includes('找不到這個房號') && t < 18000, `不存在的房 ${t} 毫秒：` + await G.textContent('#herr'));
  await G.fill('#code', ''); await G.focus('#code'); await G.evaluate(v => document.execCommand('insertText', false, v), ` ${a.slice(0, 3)} ${a.slice(3)} `); ok(await G.inputValue('#code') === a, '貼上有空白的房號');
  await G.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelector('#bjoin').click(); }); await G.settle(); await H.waitForTimeout(2500); ok(await G.code() === a && await H.n() === 2, '連按四次加入，只多一個人');
  ok(await G.isVisible('#guide'), '自動跳教學'); await G.tap('#gclose'); await G.tap('#bvol'); await H.waitForTimeout(600); ok(await H.evaluate(() => sheep.s.room.players[1].volunteer), '關掉教學後，按鈕有作用');
  await G.quit(); ok(await G.isVisible('#code') && await G.isVisible('#bhost'), '離開後回到可以輸入房號的首頁'); await G.join(b); ok(await G.code() === b, '改加入另一間'); await G.quit(); await G.join(a); ok(await G.code() === a, '再回第一間'); ok(!await G.isVisible('#guide'), '同一間不再跳教學');
  await G.quit(); await G.fill('#code', a); await G.tap('#bjoin'); await G.tap('#bcancel'); await H.waitForTimeout(3000); ok(await H.n() === 1, '取消就真的停，不會在背景加入'); await G.tap('#bjoin'); await G.settle(); ok(await G.code() === a, '取消後能再加入');
  await J.quit(); ok(await J.isVisible('#code'), '房主離開後也看得到輸入房號'); await J.evaluate(() => { const s = RTCDataChannel.prototype.send; RTCDataChannel.prototype.send = function (d) { return s.call(this, typeof d === 'string' && d.includes('"k":"hi"') ? d.replace(/"v":"\d+"/, '"v":"0"') : d); }; }); await J.join(a); ok((await J.textContent('#herr')).includes('重新整理'), '版本不同會提示重新整理'); ok(/代碼 version-\d+s-\w+-v\d+/.test(await J.textContent('#herr')), '附上代碼：' + await J.textContent('#herr small'));
  await G.quit(); const D = await H.context().newCDPSession(H); await D.send('Debugger.enable'); await D.send('Debugger.pause'); H.evaluate(() => 1).catch(() => { }); await G.fill('#code', a); await G.tap('#bjoin'); await G.waitForSelector('#bsub:not([hidden])', { timeout: 25000 }); ok((await G.textContent('#bsub')).includes('請他打開遊戲畫面'), '房主切走凍住，說明正在自動再試：' + await G.textContent('#bsub')); await D.send('Debugger.resume'); t = await G.settle(); ok(await G.code() === a, `房主回來後，不用再按就進得去 ${t} 毫秒 ` + await G.textContent('#herr'));
  await G.quit(); await H.reload(); await H.waitForFunction('sheep.ready'); await H.settle(); ok(await H.code() === a && await H.evaluate(() => sheep.s.isHost), '房主重新載入，不用按就把原房號開回來'); await G.join(a); ok(await G.code() === a && await H.n() === 2, '朋友用原房號進得來');
  const V = await dev(), as = (ua, rtc) => V.evaluate(([ua, rtc]) => { Object.defineProperty(navigator, 'userAgent', { get: () => ua, configurable: true }); window.RTC0 ||= RTCPeerConnection; window.RTCPeerConnection = rtc ? RTC0 : undefined; }, [ua, rtc]), LINE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.0.0', SAF = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  await as(LINE, false); await V.join(none); t = await V.textContent('#herr'); ok(t.includes('LINE') && t.includes('Safari') && /-IL-v/.test(t), '在 LINE 裡打開又連不上，提示可以換瀏覽器：' + t);
  await as(SAF, false); await V.join(none); t = await V.textContent('#herr'); ok(t.includes('不支援') && !t.includes('LINE') && /-IS-v/.test(t), '一般瀏覽器不提：' + t);
  await as(LINE, true); await V.join(none); t = await V.textContent('#herr'); ok(t.includes('找不到這個房號') && !t.includes('LINE 裡'), '房號打錯和瀏覽器無關，不提：' + t);
} catch (e) { fails.push(e.stack.slice(0, 600)); }
for (const d of all) fails.push(...(await d.done()).filter(e => !e.includes('WebSocket')).map(e => '主控台 ' + e)); // 凍結後媒合連線重接的警告是預期的
finish('加入房間測試', fails);
