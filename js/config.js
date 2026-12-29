// 所有可調的數值都在這裡。距離公尺、時間秒（NET 是毫秒）。
// 【定】＝使用者決定，不可自行更改；其餘是建議值，可以調。規則說明見 docs/遊戲規格.md

export const VERSION = '5';            // 連線版本：協定或規則改了就加一，兩邊不同會請玩家重新整理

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
  throw: { time: 0.35, fly: 1.2, r: 1.8, high: 2.6, hand: 1.3, max: 12 },    // time 是丟的動作（可以邊走），fly【定】，high 是拋物線最高點，max 是拖曳瞄準最遠丟幾公尺（輕點瞄年獸不限）
  rocket: { warn: 0.5, time: 0.25, range: 16, speed: 22, y: 1.0, r: 0.3, boom: 1.2, width: 0.9 },
  down: 1.2, safe: 1.0,   // 倒地、起身後不會再被擊退的時間
};

export const NIAN = {
  r: 0.8, speed: HUMAN.speed * 1.5,   // 【定】一般人的 1.5 倍
  cd: [5, 0, 10],    // 【定】衝撞、頂、變澎
  charge: { warn: .55, dist: 9, time: 0.5, width: 2.2 },
  butt: { warn: .18, total: .38, r: 2.4, angle: Math.PI * 0.6 },  // angle 是扇形總張角
  puff: { time: 1.5, r: 2, h: 3.4, push: [.1, 1.2], move: 0.55, back: { fly: .9, high: 2 } },   // r、h 是反彈的範圍與高度，push 是第幾秒到第幾秒會把 r 內的人彈開（脹開到漏氣前），move 是期間移動速度倍率，back 是彈回去的鞭炮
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
  puff: { dist: 5, time: 0.8 },      // 被變澎的年獸彈開
};
export const WOOL = { pick: 0.95, max: 40, near: 1.4, far: 3 };

/** NPC 玩家。【定】只有一種普通難度；平衡只調這裡，不動上面使用者定的血量、冷卻、擊退 */
export const BOT = {
  solo: 5,                 // 電腦模式預設幾個 NPC
  think: .12,              // 幾秒想一次（每個 NPC 錯開），中間只照原方向走
  lag: [.18, .32],         // 看到的對手位置晚幾秒
  react: [.15, .36], behind: .2, miss: .14,   // 看到預警後的反應時間、背後的再慢多少、完全沒注意到的機率
  focus: 2,                // 同時最多顧得了幾個預警
  turn: 11,                // 轉身速度（弧度／秒）
  human: {
    keep: [4.5, 8], safe: 5.5, panic: 3.2, space: 3, woolFar: 6, greedy: .3, lazy: .3,   // 想保持的距離、多遠算安全、多近會衝刺逃、和同伴的間隔、撿羊毛
    wait: [[.2, 1.2], [.5, 2.4], [.5, 2]], dashOut: .55,                                // 冷卻好了之後幾秒內才用；用衝刺躲預警的機率
    rocket: [4, 13], lead: [.7, 1.1], miss: .1, punish: .4, wild: .12, turns: .3,      // 沖天炮距離、提前量、角度誤差；年獸停下來時／移動時每次考慮丟鞭炮的機率；同伴每有一顆在天上就少丟多少
    throwLead: [.7, 1.1], throwMiss: .5,   // 鞭炮落點的提前量（1＝完全照年獸現在的速度）、誤差幾公尺
  },
  nian: {
    pace: [.55, .75], blind: .55,   // 平常追人用全速的幾成（年獸比人快很多，全速追會甩不掉；躲預警才用全速）；忙著追人、沒注意到鞭炮落點的機率（鞭炮飛得久，每顆都躲就炸不到了）
    rest: [1, 1.9], restCharge: .75, restButt: .55, crowdRest: .6, crowdMiss: .6,   // 衝撞、頂之後喘口氣幾秒與機率；應付的人越多，越常喘氣、越容易漏看預警
    wait: [[.2, 1.6], [.2, .9], [.5, 2]], lazy: .2, buttFar: 1.7, butt: .7, charge: [2.5, 7.5], lead: [.5, 1], miss: .1, puffMany: .4, puffOne: .35, soon: .45,
    // 每次考慮時的機率與誤差：多近會頂、頂的機率、衝撞距離、提前量、角度誤差、兩發以上要中／單發要中時變澎的機率、鞭炮剩幾秒落地才考慮變澎
  },
};
/** NPC 的名字（自創；4 個字以內，直放的名單才放得下） */
export const NPC_NAMES = ['阿嬤拖鞋', '珍奶去冰', '滷肉加蛋', '香菜不要', '巷口雞排', '紅包給我', '麻將缺咖', '夜市撈魚', '年糕黏牙', '發財金魚', '蘿蔔糕焦', '廟口阿伯', '湯圓露餡', '橘子大吉', '瓜子不停', '圍爐搶肉', '拜年兩包', '蚵仔加辣', '春聯貼反', '守歲睡著', '開工好累', '芋圓控', '臭豆腐王', '機車沒油'];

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
