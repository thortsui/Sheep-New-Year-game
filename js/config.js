// 所有可調的數值都在這裡。距離公尺、時間秒（NET 是毫秒）。
// 【定】＝使用者決定，不可自行更改；其餘是建議值，可以調。規則說明見 docs/遊戲規格.md

export const VERSION = '17';            // 連線版本：協定或規則改了就加一，兩邊不同會請玩家重新整理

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
  maxPlayers: 30,    // 【定】含電腦玩家
  maxNian: 7,        // 【定】人越多年獸越多；【建議】最多 7 隻
  skins: ['rocket_boy', 'pyro', 'lion_dancer', 'beehive'], // 【定】四種人物：沖天炮少年、煙火師、舞獅武師、蜂炮裝備的人；player.skin 是這裡的索引
};

export const HUMAN = {
  r: 0.4, speed: 2.3,   // 【定】走路每秒幾公尺，年獸是這個的倍數（NIAN.speed）。衝刺、衝撞、擊退、炮速都另外設定，不受影響
  cd: [4, 3, 6],     // 【定】衝刺、丟鞭炮、沖天炮
  dash: { dist: 4, time: 0.25 },
  // 【定】鞭炮是後搖：一按就出去，丟完才收招，飛 0.57 秒。沖天炮是前搖：先準備再射，飛滿 16 公尺從按下算約 0.57 秒。【建議】其餘的秒數，可以調
  throw: { time: 0.4, fly: 0.57, r: 1.8, high: 2.6, hand: 1.3, max: 12 },    // time 是丟完的收招（可以走路，不能用別的技能），fly 是飛幾秒，也就是按下到爆炸的時間；high 是拋物線最高點，max 是拖曳瞄準最遠丟幾公尺（輕點瞄年獸不限）
  rocket: { warn: 0.3, time: 0.15, range: 16, speed: 60, y: 1.0, r: 0.3, boom: 1.2, width: 0.9 },   // warn 是按下後準備幾秒才射（站著不動，被打飛就不射），time 是射完的收招（也站著），speed 是每秒飛幾公尺；被年獸彈回來的另外看 NIAN.puff.back.speed
  up: 4,             // 【定】從被打到開始算，幾秒後才能動（飛行加倒地；飛得久就躺得短，每一種打法都一樣）
  safe: 1.0,         // 起身後不會再被擊退的時間
};

export const NIAN = {
  r: 0.8, speed: { from: [2, 2.2], to: [10, 4], min: 2 },   // 【定】跑速是一般人的幾倍，看一般人數：[人數, 倍數]，2 人 2.2 倍、10 人以上 4 倍，中間平均增加，最少 min 倍；算法在 nianFast()
  cd: [5, 0, 10],    // 【定】衝撞、頂、變澎
  cdFix: [false, false, true],   // 【定】變澎固定冷卻：人數、紅包、狂暴模式都不會縮短或清掉
  charge: { dist: 16, time: .35, back: .15, width: 2.2, guard: true },   // 【定】沒有前搖和預警，按下立刻衝，撞到牆或障礙物就停；衝＋收招約 0.5 秒。【建議】time 衝、back 收招。【定】guard：衝的時候炸不到，收招時會被炸傷
  butt: { total: .32, r: 2.4, angle: Math.PI },  // 【定】沒有前搖，按下立刻判定；total 是打完後收招的時間（不能走路、不能用技能），縮小時減半。【定】angle 是總張角：正前方 180 度（左右各 90 度）
  puff: { time: 1.5, r: 2, h: 3.4, push: [.1, 1.2], move: 0.55, back: { fly: .9, high: 2, speed: 22 } },   // r、h 是反彈的範圍與高度，push 是第幾秒到第幾秒會把 r 內的人彈開（脹開到漏氣前），move 是期間移動速度倍率，back 是彈回去的炮：鞭炮飛 fly 秒、最高 high，沖天炮每秒 speed 公尺（維持舊的速度，一般人才來得及躲）
  safe: 0,           // 【定】被炸到後的無敵時間。0＝可以一直連炸，每一下都扣血；暈眩另外有 stun.immune，不會連續暈
  push: { dist: 1.5, time: .18 },   // 【定】被炸到扣血時往後推幾公尺；time 是幾秒內推完
  stun: { time: .5, immune: 2.5, again: false },   // 【定】後退完再暈幾秒。【建議】immune 是暈完後幾秒內不會再暈（照樣扣血和後退）；again 是暈的時候再被炸要不要重新計時
  cool: { from: 4, step: 0.06, min: 0.5 },   // 超過 from 個一般人後，每人少 step，最低 min
  hpPer: 5,          // 【定】總血量＝一般人數（含電腦）×5，多隻平分、除不盡進位（1 個一般人 5、2 個 10、4 個 20、8 個對 2 隻各 20、24 個對 6 隻各 20）。單隻最多是 29 個一般人對 1 隻的 145，快照用一個位元組（255）裝得下
  hpMin: 3,          // 每隻最少幾滴：年獸比一般人多很多時才用得到（例如 1 個一般人對 7 隻，平分只剩 1 滴）
};

/** 紅包：碰到就隨機得到自己陣營的一種效果，新的蓋掉舊的。【定】every、rush、rushEvery、time 裡的秒數（reset、refresh 除外）、small、spread、砲的 2 倍 */
export const GIFT = {
  every: 5, rush: 10, rushEvery: 1,   // 每幾秒掉一個；最後 rush 秒改成每 rushEvery 秒一個
  fall: 1.2, r: .6,                   // 從空中落地幾秒（落地前碰不到）；紅包的半徑，加上角色半徑就是觸碰距離
  time: { cool: 10, big: 5, small: 10, twin: 5, triple: 10, huge: 10, reset: 1, refresh: 1, rage: 5 },   // 效果秒數；reset、refresh 立刻生效，1 秒只是給畫面顯示；【定】rage（狂暴模式）是全場一起 5 秒沒有冷卻（NIAN.cdFix 的招除外）
  bigHits: 2,                         // 【定】變大時被炸幾下才扣 1 滴；【建議】效果結束就重新算
  big: NIAN.puff.r / NIAN.r, small: .5,   // 體型倍率：變大＝變澎的大小
  fast: 2,                            // 縮小時移動和攻擊動作的速度倍率
  cool: .5, huge: 2, spread: Math.PI / 6,   // 冷卻倍率、大顆砲倍率（半徑）、三連發左右各偏幾度
  twin: 2.2,                          // 【定】叫人：左右各一個分身，跟著本體移動和出招，炸不到、不擋炮。【建議】離本體幾公尺，和衝撞寬度一樣，三條路線剛好相連
  kinds: { nian: ['cool', 'reset', 'big', 'small', 'twin', 'rage'], human: ['refresh', 'triple', 'huge', 'rage'] },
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
  rage: { throw: .4, rocket: .5, charge: .5 },   // 狂暴模式時每次考慮丟鞭炮、射沖天炮、衝撞的機率；冷卻好了也不再等，年獸不喘氣
  lie: { far: 7, soon: 1.5, near: 3 },            // 年獸挑目標時，躺著的人當成遠幾公尺；看他躺了多久，剩 soon 秒內要起身就只算遠 near
  human: {
    see: { lag: [.3, .5], react: [.3, .65], behind: .35, miss: .32, focus: 2 },   // 一般人自己的眼力，意思和上面同名的一樣（上面那組給年獸用）。年獸血量變少後調弱成普通玩家：反應慢、常漏看
    slip: .2, slipBy: 3,   // 出手時手滑的機率、手滑時誤差變成幾倍
    keep: [4.5, 8], safe: 5.5, panic: 3.2, brace: .15, space: 3, woolFar: 6, greedy: .3, lazy: .3,   // 想保持的距離、多遠算安全、多近會衝刺逃、年獸正在靠近時提早幾秒的距離就逃（頂和衝撞沒有預警，只能看牠靠近）、和同伴的間隔、撿羊毛
    gift: .75, giftFar: 7,   // 每次換心情時想不想撿紅包的機率、多遠以內才去撿
    wait: [[.5, 2.3], [.5, 2.4], [.5, 2.4]], dashOut: .55,                                // 冷卻好了之後幾秒內才用；用衝刺躲預警的機率
    rocket: [4, 13], lead: [.2, 1.4], miss: .8, punish: .4, wild: .12, turns: .3,      // 沖天炮距離、提前量、角度誤差；年獸停下來時／移動時每次考慮丟鞭炮的機率；同伴每有一顆在天上就少丟多少
    throwLead: [.1, 1.4], throwMiss: 3.6,   // 鞭炮落點的提前量（1＝完全照年獸現在的速度，算到飛行的時間後）、誤差幾公尺
  },
  nian: {
    pace: [.55, .75], blind: .55,   // 平常追人用全速的幾成（年獸比人快很多，全速追會甩不掉；躲預警才用全速）；忙著追人、沒注意到鞭炮落點的機率（每顆都躲就炸不到了）
    gift: .6, giftFar: 6,   // 同上，年獸的
    rest: [1, 1.9], restCharge: .75, restButt: .55, crowdRest: .6, crowdMiss: .6,   // 衝撞、頂之後喘口氣幾秒與機率；應付的人越多，越常喘氣、越容易漏看預警
    wait: [[.2, 1.6], [.2, .9], [.5, 2]], lazy: .2, buttFar: 1.7, butt: .7, charge: [2.5, 13.5], lead: [.5, 1], miss: .1, puffMany: .4, puffOne: .35, soon: .45,
    // 每次考慮時的機率與誤差：多近會頂、頂的機率、衝撞距離、提前量、角度誤差、兩發以上要中／單發要中時變澎的機率、鞭炮剩幾秒落地才考慮變澎
  },
};
/** 自動取的名字，後面接號碼：沒填名字的真人、電腦玩家（NPC）；沒填名字的真人當年獸的那一局叫羊獸 */
export const AUTO = { human: '玩家', npc: '電腦', nian: '羊獸' };

/** 年獸滑螢幕轉視角：手指每滑 1 像素（CSS 像素，直式橫式一樣長）轉幾弧度。.0095＝滑 330 像素轉半圈 */
export const LOOK = { turn: .0095 };
/** 年獸的鎖定（只在自己的畫面上，不經過房主）：按一下開、再按一下關，視角自動對準一個一般人。
 *  far＝鎖住的人超過幾公尺、而且有別人近了 gap 公尺以上才換人；他被打飛、躺著時有別人站著就換。turn＝視角最快每秒轉幾弧度，ease＝大約幾秒轉到位；near＝貼到幾公尺內視角就不再跟（太近時方向變太快）。
 *  走路方向固定成八個方向：推搖桿的方向要偏離現在這一格超過半格（22.5 度）再加 slack 才換下一格，被鎖的人小幅移動時身體和腳才不會一直轉來轉去。drag＝手指滑超過幾像素才算自己轉視角（會解除鎖定） */
export const LOCK = { far: 22, gap: 3, turn: 7, ease: .14, near: .8, slack: 9 * Math.PI / 180, drag: 14 };

export const NET = {
  proto: 1, prefix: 'thortsui-sheepyear-',
  snap: 66, input: 50, ping: 1000, tick: 100,   // 快照、輸入、心跳、內部檢查的間隔
  quiet: 4000,       // 多久沒消息算離開
  grace: 10000,      // 非房主斷線保留多久
  hold: 10000, choose: 5000,   // 【定】換房主：總共 10 秒，第 5 秒公布人選
  giveUp: 60000,     // 換房主最久等多久
  hidden: 2500,      // 房主切到背景多久就主動交棒
  try: 11000, tryLong: 60000,   // 加入時最久自動試多久：打房號、找不到；用連結進來或房主沒回應
  dial: 9000, dialMore: 15000, candDial: 3500, hello: 6000, pending: 40,   // dialMore：上一次對方有回話卻沒接通，第二次多等一點；pending 是同時等報到的連線數，要大於 maxPlayers，換房主時大家會一起連過來
  guest: { msg: 2048, cast: 32, rate: 20, burst: 50, castRate: 35, castBurst: 70, strikes: 20, flood: 200 }, // 訪客資料上限
};

/** 【定】依總人數建議幾隻年獸：每 5 人一組，不滿也算一隻 */
export const suggestNian = n => Math.max(1, Math.min(GAME.maxNian, Math.ceil(n / 5)));
/** 每隻年獸的血量。humans 是開局時的一般人數，含電腦 */
export const nianHp = (humans, nians) => Math.max(NIAN.hpMin, Math.ceil(humans * NIAN.hpPer / Math.max(1, nians)));
/** 年獸跑速是一般人的幾倍。humans 是開局時的一般人數，含電腦 */
export const nianFast = humans => { const { from: [a, x], to: [b, y], min } = NIAN.speed; return Math.max(min, Math.min(y, x + (y - x) * (humans - a) / (b - a))); };
/** 年獸冷卻倍率 */
export const coolScale = humans => Math.max(NIAN.cool.min, 1 - NIAN.cool.step * Math.max(0, humans - NIAN.cool.from));

/** 自由配對（js/match.js） */
export const MATCH = {
  prefix: NET.prefix + 'm', slots: 8,   // 公開槽位的名稱：字首＋版本＋號碼。同時在「等人」的房間最多這麼多，開局就讓出來
  need: 6,             // 【定】滿幾個真人自動開始，不補電腦
  count: 5000,         // 滿了之後倒數多久
  slow: 30000,         // 等多久提示可以改玩別的
  again: 30000,        // 打完多久沒按「再玩一局」就請出去
  hold: 4000, choose: 2000, lost: 4000,   // 等人時換房主、斷線保留都比遊戲中短
  dial: 5000, claim: 6000, stale: 20000,  // 連線、登記的時限；沒回應的槽多久內不再試
  tend: [5000, 20000], verify: 45000, first: 6000,     // 往前面的槽合併、確認槽位的間隔
};
