// 所有可調的數值都在這裡。距離公尺、時間秒（NET 是毫秒）。
// 【定】＝使用者決定，不可自行更改；其餘是建議值，可以調。規則說明見 docs/遊戲規格.md

export const VERSION = '1';            // 連線版本：協定或規則改了就加一，兩邊不同會請玩家重新整理

/** 場地：以原點為中心的正方形，角色中心可走 ±half。blocks 是障礙物（擋人、擋衝撞、擋沖天炮）；h 是畫面用的參考高度 */
export const ARENA = {
  half: 13,
  blocks: [
    { x: 0, z: 0, hx: 1.1, hz: 1.1, h: 1.7, kind: 'burner' },        // 中央大香爐
    { x: -6.5, z: -6.5, hx: 1.2, hz: 1.2, h: 0.8, kind: 'planter' }, // 四角花圃
    { x: 6.5, z: -6.5, hx: 1.2, hz: 1.2, h: 0.8, kind: 'planter' },
    { x: -6.5, z: 6.5, hx: 1.2, hz: 1.2, h: 0.8, kind: 'planter' },
    { x: 6.5, z: 6.5, hx: 1.2, hz: 1.2, h: 0.8, kind: 'planter' },
    { x: -9.5, z: 0, hx: 0.6, hz: 1.6, h: 0.8, kind: 'bench' },      // 兩側石桌椅
    { x: 9.5, z: 0, hx: 0.6, hz: 1.6, h: 0.8, kind: 'bench' },
  ],
};

export const GAME = {
  tick: 30,          // 房主模擬頻率
  time: 60,          // 【定】一局 60 秒
  countdown: 3,
  minPlayers: 2,
  maxPlayers: 12,    // 【定】
  maxNian: 3,        // 【定】
  skins: ['rocket_boy', 'pyro', 'lion_dancer', 'beehive'], // 【定】四種人物：沖天炮少年、煙火師、舞獅武師、蜂炮裝備的人；player.skin 是這裡的索引
};

export const HUMAN = {
  r: 0.4, speed: 4.6,
  cd: [4, 3, 6],     // 【定】衝刺、丟鞭炮、沖天炮
  dash: { dist: 4, time: 0.25 },
  throw: { time: 0.35, fly: 1.0, r: 1.8, high: 4.5, hand: 1.3 },   // time 是丟的動作（可以邊走），high 是拋物線最高點
  rocket: { warn: 0.5, time: 0.25, range: 16, speed: 22, y: 1.0, r: 0.3, boom: 1.2, width: 0.9 },
  down: 1.2, safe: 1.0,   // 倒地、起身後不會再被擊退的時間
};

export const NIAN = {
  r: 0.8, speed: 5.0,
  cd: [5, 0, 10],    // 【定】衝撞、頂、變澎
  charge: { warn: 0.8, dist: 9, time: 0.5, width: 2.2 },
  butt: { warn: 0.35, total: 0.6, r: 2.4, angle: Math.PI * 0.6 },  // angle 是扇形總張角
  puff: { time: 1.5, r: 1.7, move: 0.55 },                         // r 是反彈的範圍，move 是期間移動速度倍率
  safe: 0.6,         // 被炸到後的無敵時間
  cool: { from: 4, step: 0.06, min: 0.5 },   // 超過 from 個一般人後，每人少 step，最低 min
  hpPer: 5,          // 【定】血量＝一般人數×5
  hpMin: 3,          // 每隻最少幾滴
};

/** 擊退：水平距離、滯空時間（決定高度） */
export const KNOCK = {
  charge: { dist: 20, time: 1.3 },   // 【定】被衝撞要飛非常遠（院子寬 26，常會一路飛到牆邊）
  butt: { dist: 9, time: 1.0 },
  reflect: { dist: 4.5, time: 0.6 },
};
export const WOOL = { pick: 0.95, max: 40, near: 1.4, far: 3 };

export const NET = {
  proto: 1, prefix: 'thortsui-sheepyear-',
  snap: 66, input: 50, ping: 1000, tick: 100,   // 快照、輸入、心跳、內部檢查的間隔
  quiet: 4000,       // 多久沒消息算離開
  grace: 10000,      // 非房主斷線保留多久
  hold: 10000, choose: 5000,   // 【定】換房主：總共 10 秒，第 5 秒公布人選
  giveUp: 60000,     // 換房主最久等多久
  hidden: 2500,      // 房主切到背景多久就主動交棒
  dial: 9000, candDial: 3500, hello: 6000, pending: 16,
  guest: { msg: 2048, cast: 32, rate: 20, burst: 50, castRate: 35, castBurst: 70, strikes: 20, flood: 200 }, // 訪客資料上限
};

/** 依總人數建議幾隻年獸 */
export const suggestNian = n => n >= 12 ? 3 : n >= 8 ? 2 : 1;
/** 每隻年獸的血量 */
export const nianHp = (humans, nians) => Math.max(NIAN.hpMin, Math.ceil(humans * NIAN.hpPer / Math.max(1, nians)));
/** 年獸冷卻倍率 */
export const coolScale = humans => Math.max(NIAN.cool.min, 1 - NIAN.cool.step * Math.max(0, humans - NIAN.cool.from));
