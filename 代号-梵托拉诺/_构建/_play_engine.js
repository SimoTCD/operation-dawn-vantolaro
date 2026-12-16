/* ════════════════════════════════════════════════════════════════
   梵托拉诺 · 沙盒裁判器 —— 规则引擎
   ------------------------------------------------------------------
   这一层只做判定，不碰 DOM。所有 UI 都通过 E.* 读状态、发指令。
   数值全部来自 rules.json，一个都不写死。
   ════════════════════════════════════════════════════════════════ */
(function (global) {
'use strict';

const C = RULES.constants;

/* ─────────────────────────── 索引 ─────────────────────────── */
const DIST = {};
DATA.districts.forEach(d => DIST[d.id] = d);
const ORDER = DATA.order;
const SPECIAL = ['钟楼', '车站', '新城'];          // 含特殊建筑的三个区
const SKYNET = { '钟楼': '市政厅', '车站': '警察局', '新城': '监狱' };

const SIDE2KEY = { '警方': 'police', '黑方': 'mafia', '中立': 'neutral' };
const ROLES = {};
RULES.roles.forEach(r => ROLES[r.名称] = r);
/* v1.3.0：角色也用 id 认人。ROLE_BY_ID 给「这个人是不是记者」这类判断用，
   不再写 r.name === '记者' —— 改角色中文名不该动逻辑。 */
const ROLE_BY_ID = {};
RULES.roles.forEach(r => { if (r.id) ROLE_BY_ID[r.id] = r; });
const hasRole = (c, id) => !!(c && c.roleId === id);

/* ── 动作的键（v1.3.0）──────────────────────────────────────────────
   规则里的键是 **id**（attack / restrain / buy …），中文名只是显示名。
   改一个动作的中文叫法，不该让 check / perform 找不到它。
   `actId()` 是过渡用的兼容层：还写着中文的调用（旧的测试脚本、回放）
   会先被翻译成 id；新代码请直接传 id。等所有调用都换成 id 后它可以删掉。 */
const ACTS = {};
const AID = {};
RULES.actions.forEach(a => {
  if (!a.id) return;
  ACTS[a.id] = a;
  if (!AID[a.动作]) AID[a.动作] = a.id;
});
const actId = (k) => AID[k] || k;
const AN = (id) => (ACTS[id] && ACTS[id].动作) || id;

const SHORT = {
  市长: '市', 巡警: '巡', 刑警: '刑', 谈判专家: '谈', 急救员: '救', 特警: '特',
  教父: '父', 马仔: '仔', 杀手: '杀', 绑匪: '绑', 恐怖分子: '恐',
  狙击手: '狙', 私家侦探: '侦', 记者: '记',
};

// 一件物品可能有多条「用法」（防暴霰弹枪两种弹、炸药两个用法）
const ITEMS = {};
RULES.items.forEach(it => {
  (ITEMS[it.名称] = ITEMS[it.名称] || []).push(it);
});
const def = n => (ITEMS[n] || [])[0] || null;
/* 物品按 id 取显示名（v1.5.17 起）：引擎里不再写死「搜查证」「假证件」这类名字，
   数据表改名不会让判定静默失效。 */
const itemNameById = (id) => { const it = RULES.items.find(x => x.id === id); return it ? it.名称 : id; };
const WARRANT = itemNameById('warrant');           // 搜查证（可执行搜查）
const FAKEID = itemNameById('fakeid');             // 假证件（2 耐久）
const QUIETPASS = itemNameById('policebadge');     // 警官证（旧搜查令的被动：空搜不明置）

// 武器类：能拿来「攻击」的（用法标「攻击」）
const weaponUses = (name) => (ITEMS[name] || []).filter(i => i['动作标签'] === '攻击');
// 护甲部位
const slotOf = (name) => {
  const d = def(name); if (!d) return null;
  if (d['类别'].includes('护甲')) return 'armor';
  if (d['类别'].includes('头盔')) return 'helmet';
  return null;
};
const isWeapon = (name) => {
  const d = def(name); return !!d && d['类别'].includes('武器');
};
const isGun = (name) => {
  const d = def(name); return !!d && d['类别'].includes('枪械');
};
const isShotgun = (name) => {
  const d = def(name); return !!d && d['类别'].includes('霰弹枪');
};
const isLongGun = (name) => {
  const d = def(name); return !!d && d['类别'].includes('长枪械');
};
const lethalOf = (text) => (text || '').includes('高致命') ? '高' : (text || '').includes('中致命') ? '中' : '低';

/* ── 攻击范围（第 11 轮 R135／R136）──────────────────────────────
   规则（用户 2026-12-10 21:49 定的口径）：
     · 一名角色进行攻击时，身上每一件带「武器」关键词的**用法**都是一种攻击手段；
       近身攻击是**基准手段**，任何人都恒有它，它永远不是物品。
     · 攻击范围默认 0 ＝ 只能选同区的敌人。
     · 数据表在效果里写 `**攻击范围 +N**`，表示范围 +N；`+1` 就是「同区或邻区」。
   为什么是「解析这句话」而不是在表里加一列：用户把标记写在同一格效果里，
   加列会让「效果」与列两份都可能不一致；这个正则只认一种写法，
   体检里再加一条「凡是提到攻击范围就必须能被这条正则命中」，就不怕写歪。
   范围用 BFS 数「几步以内」—— 现在只有 +1，但 +2 也照算，不会悄悄错。 */
const ATK_RANGE_RE = /攻击范围\s*\+\s*(\d+)/;
const atkRange = (use) => {
  const m = ((use && use['效果']) || '').match(ATK_RANGE_RE);
  return m ? parseInt(m[1], 10) : 0;
};
/* 从 c 所在区出发，range 步以内（含本区）。range 0 → 只有本区。 */
const atkReach = (c, range) => {
  const seen = { [c.dist]: 0 };
  let fringe = [c.dist];
  for (let d = 1; d <= (range | 0); d++) {
    const next = [];
    fringe.forEach(k => ((DIST[k] && DIST[k].adj) || []).forEach(j => {
      if (seen[j] == null) { seen[j] = d; next.push(j); }
    }));
    if (!next.length) break;
    fringe = next;
  }
  return Object.keys(seen);
};
// 容错：'高致命'/'高'/'高处' 都归到三档
const LETH = (t) => String(t || '').includes('高') ? '高' : String(t || '').includes('中') ? '中' : '低';


/* ─────────────────────────── 状态 ─────────────────────────── */
let S = null;
let SEQ = [];
let UNDO = [];              // 快照栈
let REDO = [];              // 撤销之后还压在这里，等着被「重做」捡回去
let UID = 0;
const clone = o => JSON.parse(JSON.stringify(o));

/* ── 调试：透支行动（第 15 轮 · 用户 2026-12-12 要的）──────────────
   打开之后：动作／附赠动作都能重复用，移动步数可以扣成负数。
   **不是**给无限资源，而是「允许透支」—— 存的那几个计数器照常 +/-，
   只是不再拦。所以撤销／结束激活之后一切照旧（结束激活会把 act 整个丢掉）。
   它是本机调试开关，不写存档；读档之后保持当前开关状态，不吃存档里的值。 */
let OVERDRAFT = false;
function setOverdraft(v) { OVERDRAFT = !!v; }
function isOverdraft() { return OVERDRAFT; }

function turnSeq() {
  const out = [{ day: 0, slot: -1, side: 'mafia', phase: '夜', label: '额外回合' }];
  for (let d = 1; d <= C.daysTotal; d++) {
    out.push({ day: d, slot: 0, side: 'police', phase: '昼', label: '昼·警' });
    out.push({ day: d, slot: 1, side: 'mafia', phase: '昼', label: '昼·黑' });
    out.push({ day: d, slot: 2, side: 'mafia', phase: '夜', label: '夜·黑' });
    out.push({ day: d, slot: 3, side: 'police', phase: '夜', label: '夜·警' });
  }
  return out;
}

/* 预置开局（§15.1 两套示例阵容 + 一个便于测试的对峙布局） */
const LINEUP = {
  police: [
    ['市长', 1], ['巡警', 4], ['刑警', 1], ['谈判专家', 1], ['急救员', 1], ['私家侦探', 1],
  ],
  mafia: [
    ['教父', 1], ['马仔', 3], ['杀手', 1], ['绑匪', 1], ['恐怖分子', 1], ['私家侦探', 1],
  ],
};

/* 开局 set 的起始布置会临时盖住下面这张表。它是一个「按名字排好的队列」，
   同名角色按队列依次取区 —— 所以两套 set 可以有 3 个马仔，也可以有 6 个。
   开局选 set 界面在 newGame() 之前把它灌进来；撤销／读档不经过这里。 */
let START_OVERRIDE = null;

/* 预置开局区（没有选 set 时仍用它，保证旧存档与冒烟测试的默认行为不变）
   硬约束：教父在窝点；黑方其余不在钟楼/车站/新城 */
const START_DIST = {
  市长: '钟楼', 巡警: '车站', 刑警: '车站', 谈判专家: '石板巷', 急救员: '车站',
  私家侦探: { police: '车站', mafia: '烟囱区' },
  记者: { police: '大拱门', mafia: '货场' },
  教父: '墓园', 马仔: '烟囱区', 杀手: '石板巷', 绑匪: '大拱门', 恐怖分子: '河湾',
};

/* 同名角色超过 1 个时，用 A / B / C 区分 —— 而且第一个也带。
   只有一个时不带后缀（「市长」，不是「市长 A」）。
   为什么用字母不用数字：数字读起来像「第几个」，字母读起来像「哪一个」，
   而这几张牌是同一种人，不是排队。 */
/* 「马仔」→「A」；唯一的角色没有字母（tag 就是简称本身）。 */
const tagLetter = (c) => String(c.tag || '').replace(SHORT[c.name] || '', '');

function assignTags(chars) {
  const cnt = {}, seen = {};
  chars.forEach(c => { cnt[c.name] = (cnt[c.name] || 0) + 1; });
  chars.forEach(c => {
    if (cnt[c.name] <= 1) { c.tag = SHORT[c.name]; return; }
    const k = (seen[c.name] = (seen[c.name] || 0) + 1);
    c.tag = SHORT[c.name] + String.fromCharCode(64 + k);
  });
}

function makeChar(name, camp, i) {
  const r = ROLES[name];
  const hp = parseInt(r['生命'], 10);
  let sd = null;
  if (START_OVERRIDE && START_OVERRIDE[name] && START_OVERRIDE[name].length) {
    sd = START_OVERRIDE[name].shift();
  }
  if (!sd) sd = START_DIST[name] || '车站';
  if (sd && typeof sd === 'object') sd = sd[SIDE2KEY[camp]] || '车站';
  const c = {
    id: 'c' + (++UID),
    name,
    roleId: r.id || name,     // 角色身份（ASCII）。判断「是不是记者」看它，不看 name
    /* 恐怖分子的 roleId 固定是 bomber（不是 terrorist）——这是有意的：
       id 是代码的事，显示名才是玩家的事。将来做多语言，玩家看到的名字写
       Terrorist；若为通过极严格的审查要和谐，显示名改「炸弹客」／Bomber，
       roleId 与所有 case 一行都不用动。见数据表「说明」页同名一条。 */
    tag: SHORT[name],        // 最后统一由 assignTags() 补 A/B/C
    camp,                              // 警方 / 黑方 / 中立
    side: SIDE2KEY[camp],
    tier: r['层级'],
    role: r['特性'],
    maxHp: hp, maxHp0: hp,
    hp: hp,
    dist: sd,
    revealed: (r.id === 'mayor'),
    dark: (r.id !== 'mayor'),
    // down=昏迷 / dying=濒死 是两个独立状态，各带一个倒计时（地图上就是 💫🩸）
    st: {
      stun: false, down: false, dying: false, downN: 0, dyingN: 0,
      restraint: false, carriedBy: null, jailed: false, dead: false,
      /* 一对对称的伤害修正状态（见 isProtected／damage）。
         protected 有两个来源（演讲／戒备／市政厅光环），所以除了布尔量还要记
         「这一份是哪来的、什么时候到期」——否则「戒备」会被天结束提前抹掉。 */
      protected: false, protSrc: null, protUntil: 0,
      endangered: false,                // 「危险」：所有伤害 +1（毒素除外）。目前无来源
      bound: null,                      // 身上那件束具 {name, by}（不占装备栏，见 §6.9.x）
    },
    equip: [],                          // {name, dur, slot}
    held: [],                           // {name}
    watch: null,                        // 监视目标 id
    cuffedBy: null,
    jailer: null,
    jailDist: null,
    jailN: 0,
    used: {},                           // 每局/每轮限定
    lastBy: null,                       // 最近一次挨打：伤害来源（见 normSrc）
    hits: [],                           // 最近几次挨打的流水，给「反击来源」这类技能读
  };
  /* 初始物品（数据表 v1.5.17 起在「角色」页「初始物品」）：
     导出脚本把注记解析成 r.initial = [{item, n, equipped, only}]。
     · only：'police'／'mafia' 只在对应阵营时发放（私家侦探按阵营拿搜查证／假证件）
     · equipped：默认 true；只有护甲/头盔有装备位，其余一律进持有
     · 非护甲但写了耐久度的（假证件）在持有里也带 dur —— 每用一次扣 1。 */
  (r.initial || []).forEach(it => {
    if (it.only && it.only !== SIDE2KEY[camp]) return;
    for (let k = 0; k < (it.n || 1); k++) {
      const sl = it.equipped === false ? null : slotOf(it.item);
      if (sl) c.equip.push({ name: it.item, dur: armorDur(it.item), slot: sl });
      else {
        const h = { name: it.item };
        const du = durOf(it.item);
        if (du) h.dur = du;
        c.held.push(h);
      }
    }
  });
  return c;
}

/* 日志与提示里怎么写一个角色：名字 + 全角括号里的简称。
   「马仔仔C」读起来像一个人的名字，「马仔（仔C）」才看得出括号是注解。 */
/* 日志里怎么称呼一个人（R28）。
   中立角色**永远**带阵营：同一张「私家侦探」可能两边各有一个，
   只写「（侦）」时读者分不清是谁家的。警/黑的分辨任务本来就靠 tag，
   中立这张牌跨了阵营边界，所以它得两个都说。
   —— 角色详情页与功能栏不加这个前缀（那里本身就是按阵营分栏的）。 */
const isNeutralRole = (c) => ((ROLES[c.name] || {})['阵营'] === '中立');
const NM = (c) => c.name + '（' +
  (isNeutralRole(c) ? CAMP_CN[c.side] + '·' : '') + c.tag + '）';

function durOf(name) {
  // 物品效果里写的「拥有 N 点耐久度」（护甲、假证件等）；没有写就是 0
  const d = def(name);
  const m = d && d.效果.match(/拥有\s*(\d+)\s*点/);
  return m ? parseInt(m[1], 10) : 0;
}
function armorDur(name) {
  // 轻型 2 / 重型 4 / 头盔 1 —— 从物品效果文本里读，避免写死
  return durOf(name) || 1;
}

function newGame(opts) {
  opts = opts || {};
  UID = 0; UNDO = []; REDO = [];
  /* 开局 set：start 是「名字 → 区数组」，按同名角色的编号顺序取。
     深拷贝一份，免得界面上反复开局把 set 自己的数组 shift 空了。 */
  START_OVERRIDE = opts.start ? JSON.parse(JSON.stringify(opts.start)) : null;
  SEQ = turnSeq();
  S = {
    turn: 0,
    support: C.support.start,
    blood: 0,
    caps: {},           // 区 -> {p: n, m: n} 已占格
    capsDead: {},       // 区 -> 被炸掉的容量
    yellUsed: {},       // 区 -> true（恐吓一局一次）
    speechToday: 0,
    monitors: [],          // 监控摄像（每道：coverage 覆盖区 / center 终端区 / alive）
    buildingsDown: {},  // 区 -> [建筑名]
    ground: [],         // 地上的物品 {dist, name} —— 丢下／死亡掉落都往这儿写
    jail: [],           // {id, by:'police'|'mafia', dist, perm}
    freeMonitor: false, // 血债 7 给的那颗「免费摄像」券（用掉就清）
    hideout: opts.hideout || '墓园',  // 窝点（黑方密选区）
    hideoutFound: false,// 警方抄到窝点没有 —— 没抄到之前，地图上对警方不画

    blackMarketOpen: true,
    market: { public: [], black: [] },
    log: [],
    logN: 0,            // 日志条目的终身流水号（撤销随快照回退）
    over: null,
    sel: null,
    act: null,          // 当前激活
    auto: null,
    pending: null,      // 正在问的那一个事件（见 queuePending）
    pendingQ: [],       // 还在排队的事件
  };
  ORDER.forEach(k => { S.caps[k] = { p: 0, m: 0 }; S.capsDead[k] = 0; });

  const chars = [];
  let i;
  i = 0; (opts.police || LINEUP.police).forEach(([n, cnt]) => {
    for (let k = 0; k < cnt; k++) chars.push(makeChar(n, '警方', i++));
  });
  i = 0; (opts.mafia || LINEUP.mafia).forEach(([n, cnt]) => {
    for (let k = 0; k < cnt; k++) chars.push(makeChar(n, '黑方', i++));
  });
  S.chars = chars;
  assignTags(S.chars);

  // 市场
  RULES.market.forEach(m => {
    const bucket = m['堆'] === '黑市' ? 'black' : 'public';
    const n = parseInt(m['件数'], 10) || 0;
    for (let k = 0; k < n; k++) S.market[bucket].push(m['物品']);
  });

  log('sys', `开局：${C.daysTotal} 天 · 警方 ${chars.filter(c => c.camp === '警方').length} 人 · 黑方 ${chars.filter(c => c.camp === '黑方').length} 人`);
  log('sys', '黑方先执行一个额外回合');
  return S;
}


/* ─────────────────────────── 工具 ─────────────────────────── */
const A = () => S.chars;
const byId = id => S.chars.find(c => c.id === id);
const alive = c => !c.st.dead;
/* 第 2-7 轮：被携带不再给失能（所以不列进 disabled）；它只拦「被敌方携带者不能激活」。 */
const disabled = c => c.st.dead || c.st.down || c.st.stun || c.st.restraint;
const carrierIsEnemy = c => {
  if (!c || !c.st.carriedBy) return false;
  const car = S.chars.find(x => x.id === c.st.carriedBy);
  return !!car && car.side !== c.side;
};
const canBePicked = c => alive(c) && !disabled(c) && !c.st.jailed
  && !missing(c, c.side) && !carrierIsEnemy(c);
/* 「失防」（第 2-3 轮，数据表「状态」页新状态）：受到任何实际伤害立即死亡。
   来源只有两个（数据表「失防」的结束条件：「源状态结束时同步结束」）：
   昏迷（含昏迷＋濒死）与被囚禁。0 生命值本身只给昏迷，不给失防。 */
const helpless = c => !!(c && (c.st.down || c.st.jailed));

/* 谁能休养（第 2-3 轮用户口径，数据表「回合」页同步）：
   **失能只会导致无法被激活；有且只有昏迷才会导致无法休养 ——
   只要不处于昏迷状态就总是可以休养**（已被淘汰／已入狱的除外：dead 已挡）。
   于是被震慑、被制伏、被携带、被囚禁（包括笼里的）都能休养；
   昏迷（含昏迷＋濒死）不能。 */
const canRest = c => {
  if (!c || !alive(c)) return false;
  if (missing(c, c.side)) return false;      // 第 2-7 轮：失踪也不能休养
  /* 第 2-9 轮：唯一例外＝在未被摧毁的医院里昏迷也可以休养（在那里休养会回满并醒来）。 */
  if (c.st.down) return atHospital(c);
  return true;
};
const atHospital = c => !!c && BLDG_AT(c.dist).includes('医院') && !isDown(c.dist, '医院');

const capLeft = k => Math.max(0, DIST[k].cap - S.caps[k].p - S.caps[k].m - S.capsDead[k]);
const capFull = k => DIST[k].cap - S.capsDead[k];
const totalCap = () => ORDER.reduce((a, k) => a + capFull(k), 0);
const totalUsed = () => ORDER.reduce((a, k) => a + S.caps[k].p + S.caps[k].m, 0);

/* kind  说话的是谁（sys / rule / police / mafia / big）
   msg   正文（可以带 <b> <u> <i>，界面直接按 HTML 插）
   extra 附加字段。目前只有伤害用它挂 src（来源）与 tail（正文之后那句结果）——
         why：正文要按**看的人**改写，不能在写日志那一刻就定死。 */
function log(kind, msg, extra) {
  /* 每条一个终身递增的编号（v1.5.5 · 实测问题 3）。导出的复盘按这个号读，
     「第 137 条之后支持度突然变了」不用去数行。撤销/重做走快照，编号也跟着回退。 */
  const e = { n: (S.logN || 0) + 1, t: S.turn, kind, msg, day: curTurn().day, slot: curTurn().label };
  S.logN = e.n;
  if (extra) Object.assign(e, extra);
  S.log.push(e);
  if (S.log.length > 800) S.log.shift();
}
function curTurn() { return SEQ[S.turn] || SEQ[SEQ.length - 1]; }
function sideNow() { return curTurn().side; }

/* 快照 / 撤销 / 重做
   撤销把「现在的局面」推进 REDO 再回到上一张快照；重做正好反着走。
   任何新动作都会 snapshot()，那一刻重做的路就断了 —— 和大多数编辑器一致。 */
function snapshot() {
  UNDO.push(clone(S));
  if (UNDO.length > 60) UNDO.shift();
  REDO.length = 0;
}
function undo() {
  if (!UNDO.length) return false;
  REDO.push(clone(S));
  if (REDO.length > 60) REDO.shift();
  S = UNDO.pop();
  return true;
}
function redo() {
  if (!REDO.length) return false;
  UNDO.push(clone(S));
  S = REDO.pop();
  return true;
}

/* ── 监视（v1.5：从「盯屏幕」改成「一颗摄像头 + 一条全局供电」）──
   一个地区**最多一颗摄像头**，而且「有没有」是**公开信息** —— 黑方要判断自己
   能不能拆，就必须看得见；警方也没法靠藏一颗摄像头骗人。
   两种摄像头：
     天网  sky ：官方自带，砌在楼里，**拆不掉**
     普通  mon ：警方白天装的，**可拆**（拆掉就没了，但警方可以重新装）
   终端（监控终端）还在，但它已不是一枚可以拆掉的零件，只剩位置的含义：
   天网的终端就在它那一栋楼里；**所有普通摄像的终端都在警察局**。

   「有没有画面」也不再问「终端那一格有没有人」，而是**一条全局条件**：
   任一官方建筑（＝有 天网 的那三处）里有未失能的警方 → **全城摄像都有画面**。
   代价是明确的：摄像从此是一件纯资源，黑方唯一的应对就是拆。 */
function camAt(dist) {
  if (!dist || !DIST[dist]) return null;
  if (SKYNET[dist]) return { kind: 'sky', dist, where: SKYNET[dist], live: monitorLive(dist, 'police') };
  const m = S.monitors.find(x => x.alive && x.dist === dist);
  return m ? { kind: 'mon', dist, id: m.id, live: monitorLive(dist, 'police') } : null;
}
const hasCam = dist => !!camAt(dist);
function guardAt(dist, side) {
  return S.chars.some(c => c.dist === dist && c.side === side && alive(c) && !disabled(c));
}
/* 警察局在哪个区：从地图建筑算，不写死「车站」。 */
function stationDist() {
  return ORDER.find(k => (DIST[k].bldg || []).includes('警察局')
    && !isDown(k, '警察局')) || null;
}

/* 第 2-7 轮监控口径（覆盖第 2-6 轮的加强方案）：
     · 每个摄像头（天网／普通）的终端就在它所在地区：
       位于该区的**未失能**警方可以看本区画面；
     · 位于警察局的未失能警方可以看全地图所有画面；
     · 画面被某一方看着时，该区所有角色对那一方可见，敌方攻击的暗袭失效；
     · 摄像头不再给「自动监视」、不影响演讲／恐吓、也不阻止潜藏。
   天网与普通摄像头只剩两点区别：开局已在三座官方建筑、黑方拆不掉。 */
function monitorLive(dist, side) {
  if (side !== 'police') return false;
  if (!SKYNET[dist] && !S.monitors.some(m => m.alive && m.dist === dist)) return false;
  const st = stationDist();
  return guardAt(dist, 'police') || (!!st && guardAt(st, 'police'));
}
function camFeeds(side) {
  if (side !== 'police') return false;
  return ORDER.some(k => monitorLive(k, side));
}
function skyLive(dist) { return !!SKYNET[dist] && monitorLive(dist, 'police'); }
function camLive(dist) { return !!camAt(dist) && monitorLive(dist, 'police'); }
function monitorCovers(dist) { return hasCam(dist); }
/* ⛔ 停用（第 2-7 轮）：摄像头不再给「无来源的自动监视」，它只改变可见性（见 seenBy）。 */
function skynetFor() { return false; }

/* 「受保护」——本作唯一的减伤。
   两个来源，**同一个状态**：
     · 演讲：演讲者本人，直到当天结束（写在 st.protected 上）
     · 市政厅：光环，不写状态 —— 站在钟楼的**警方**角色随时算受保护
   为什么市政厅不写进状态：光环会随人走，写进状态就得在每次移动后手动补/删，
   迟早漏一次。现算最省心，代价只是每算一次伤害多两个比较。

   以前市政厅那条是「钟楼里所有人 −1（枪弹/爆炸）」——黑方也吃。
   结果警方进钟楼抓人，电击枪不震慑、手枪打不死，抓人比野外还难。
   现在只保护警方：这是「自己的地盘」，不保护闯进来的人。 */
/* 只算「光环」那一份，不含演讲／戒备的 st.protected ——
   界面上要能说清「这份受保护是谁给的」，只有光环才写来源。 */
function protectedByAura(c) {
  if (!c || c.st.dead) return false;
  const A = C.protected || {};
  if (!A.auraDistrict) return false;
  if (c.side !== (A.auraSide || 'police')) return false;
  if (c.dist !== A.auraDistrict) return false;
  if (!(DIST[c.dist].bldg || []).includes(A.auraBuilding)) return false;
  return !isDown(c.dist, A.auraBuilding);          // 楼被炸了，光环也就没了
}
function isProtected(c) {
  if (!c || c.st.dead) return false;
  if (c.st.protected) return true;
  return protectedByAura(c);
}

/* 「失踪」：己方失能的人被一个**己方看不见的敌人**扛着 —— 你不知道他在哪个区。
   依据 §7.4：「昏迷／被制伏／被携带／被囚禁的己方角色按明置／暗置走，
   若暗置，你也不知道他在哪个区」；但他是不是活着、还剩多少血，你永远知道。
   v1.6.8 只做「被看不见的敌人扛走」这一种 —— 站在原地的昏迷者仍然看得见。 */
function missing(c, side) {
  if (!c || c.side !== side || c.st.dead || c.st.jailed) return false;
  if (!c.st.carriedBy) return false;
  const car = S.chars.find(x => x.id === c.st.carriedBy);
  return !!car && car.side !== side && !seenBy(car, side);
}

/* 市政厅「高级保密」（§12.2 市政厅 3）：市长在市政厅里时**不能被监视**。
   只挡「锁定」这一层 —— 同区的人照样能打他（§12.2 的判定说明：挡瞄准，不挡子弹），
   天网／摄像给他的「可见」也不受影响（狙击要的是**本人亲自监视**，不是画面）。
   楼名与区名跟「受保护光环」共用同一份配置，不另写死：它俩说的是同一栋楼。
   市政厅被炸掉，这条就不存在了：保密是楼给的，不是市长自带的。
   v1.6.7：这条规则书写了、代码一直没接 —— 实测里狙击手照样跨区锁市长。 */
/* 监视的目标池空了，是不是因为「市长正好在可监视范围内、还躲在市政厅」？
   界面拿它决定要不要在「没有可锁定的目标」后面补一句括号说明 ——
   补得对是提示，补得错是噪音（第 7 轮：那句话以前无条件出现，太长）。 */
function mayorSealedInWatchScope(c) {
  if (!c) return false;
  const rng = [c.dist];
  /* ⚠️ 这里以前写的是 `hasItem('望远镜')` —— 漏了第一个参数。
     模块级的 `hasItem` 签名是 `(c, n)`，而这里传的是一个字符串，
     于是它去读 `'望远镜'.held` → undefined.some → **TypeError**。
     后果：凡是「监视池为空」的那一刻，界面在 chooseTarget 里抛异常，
     提示条弹不出来，只有按钮留在亮着的状态 —— 看起来就是「点监视没反应」。
     （2026-12-11 用户实测报告；这类「只在失败分支上崩」的错最难自己撞见。） */
  const heldNames = ((c.held || []).concat(c.equip || [])).map(h => h && h.name);
  const hasOptic = heldNames.some(w => isLongGun(w) || w === '狙击步枪')
    || heldNames.includes('望远镜')
    || hasRole(c, 'shadow');
  if (hasOptic) (DIST[c.dist] ? DIST[c.dist].adj : []).forEach(k => rng.push(k));
  const mayor = S.chars.find(x => hasRole(x, 'mayor'));
  return !!(mayor && alive(mayor) && mayor.side !== c.side && rng.includes(mayor.dist)
    && sealedFromWatch(mayor));
}

function sealedFromWatch(t) {
  if (!t || !hasRole(t, 'mayor')) return false;
  const A = C.protected || {};
  if (!A.auraDistrict || !A.auraBuilding) return false;
  return t.dist === A.auraDistrict && !isDown(A.auraDistrict, A.auraBuilding);
}

/* 第 2-7 轮「连同监视」：监视关系沿携带关系自动延伸。
   监视者 w 直接监视着 X → 若 X 正携带某人，则该被携带者也被 w 连同监视；
   若 X 正被某人携带，则该携带者也被 w 连同监视。派生算，不落字段：
   携带关系或监视关系一断，连同监视自动消失。 */
function watchSetOf(w) {
  const out = new Set();
  if (!w || !w.watch) return out;
  out.add(w.watch);
  const t = S.chars.find(x => x.id === w.watch);
  if (t) {
    if (t.st.carriedBy) out.add(t.st.carriedBy);
    S.chars.forEach(x => { if (x.st.carriedBy === t.id) out.add(x.id); });
  }
  return out;
}
/* 是否「对某一方可见」——即能否被该方选为目标（§5.6）。
   第 2-7 轮口径：自己人通常可见，但**失踪**（对己方不可见）除外；
   明置；被该方（直接或连同）监视；在正被该方看着画面的摄像头所在区。 */
function seenBy(target, side) {
  if (!target) return false;
  if (target.side === side) return !missing(target, side);
  /* 第 2-10 轮：一名被另一角色携带着的角色总是对其携带者可见。 */
  if (target.st.carriedBy) {
    const car = byId(target.st.carriedBy);
    if (car && car.side === side) return true;
  }
  if (target.revealed) return true;
  if (S.chars.some(w => w.side === side && !disabled(w) && watchSetOf(w).has(target.id))) return true;
  if (monitorLive(target.dist, side)) return true;
  return false;
}
/* 谁在监视我（直接或连同；用于反侦查）。失能者的监视已经断了，不算数。 */
function watchedBy(target) {
  return S.chars.filter(w => !disabled(w) && watchSetOf(w).has(target.id));
}

/* 失能 = 监视立刻终止（v1.5.5 · 实测问题 1）。
   统一走这里，保证昏迷/震慑/被制伏/被携带/入狱/死亡六个入口一致。
   watch 字段也清空，免得醒来之后「自动恢复」监视 —— 规则是终止，不是暂停。 */
function breakWatch(c, why) {
  if (!c.watch) return;
  const t = byId(c.watch);
  c.watch = null;
  if (t) log('sys', `${NM(c)} 停止监视 ${NM(t)}（${why}）`);
}

/* 放下：携带者**随时免费**把身上的人放在当前区（§9.4 那一行「放下」）。
   v1.5.6 之前这条只写在规则书里、引擎没做 —— 于是「带上来的人永远下不来」，
   连敌对俘虏都没法自愿丢在街上。它不是动作，不走 perform：不吃动作位、
   不吃附赠动作、也不要求此刻有人正在激活。
   盟友「在自己回合开始时免费脱离」是另一条（可选的，不是自动），暂不在引擎里做。 */
/* 放下（§9.4）：随时免费，不花动作、不花附赠、不要求有人正在激活。
   v1.5.8 起它多了一个岔路：**放地上**，还是**关进本区那栋牢**。
   第二个参数 `jail` 是建筑名（'警察局' / '监狱' / '窝点'），空＝只放地上。
   为什么把「关」放在这一刻而不是扛起来那一刻：扛起来只是「搬」，
   关进去才是「处置」—— 而且这样警方才有机会把人从看守所提押到监狱。 */
function putDown(cid, jail) {
  const c = byId(cid);
  if (!c) return { ok: false, why: '该角色不存在' };
  if (!alive(c)) return { ok: false, why: '该角色已被淘汰' };
  const carried = S.chars.filter(x => x.st.carriedBy === c.id);
  if (!carried.length) return { ok: false, why: '该角色没有携带任何人' };
  const canJail = carried.filter(x => {
    const at = jail ? jailOption(c, x) : null;
    return at && at.bld === jail;
  });
  if (jail && !canJail.length) return { ok: false, why: `${c.dist} 没有能用于关押该角色的场所` };
  snapshot();
  let jailed = 0;
  carried.forEach(x => {
    x.st.carriedBy = null;
    x.dist = c.dist;                 // 人在他身上，所以位置本来就是这里；写一次防漂移
    const at = jail ? jailOption(c, x) : null;
    if (at && at.bld === jail) { imprison(x, c.dist, at); jailed += 1; return; }
    log('sys', `<b>${NM(c)}</b> 放下 <b>${NM(x)}</b>（在 ${c.dist}）`);
  });
  return { ok: true, n: carried.length, jailed };
}

/* 提押（v1.5.8）：把牢里的人重新扛起来。三件事 ——
   ① 清掉囚禁状态与牢房记录（人不在牢里了）；
   ② 把当初入狱时给的分**收回去**：不然「关进去 → 提出来 → 再关进去」就是刷分；
   ③ 保持「被制伏」：铐子没解，放下之后他仍然站不起来，也仍然能被再扛一次。 */
function takeFromCell(v, by) {
  const rec = S.jail.find(j => j.id === v.id);
  v.st.jailed = false;
  v.jailDist = null;
  v.st.restraint = true;
  S.jail = S.jail.filter(j => j.id !== v.id);
  if (rec) {
    /* 撤回当初真的加/扣的那一笔（第 2-3 轮：监狱翻倍但监狱不可提押；
       这里仍用 rec.n 记录实际分值，警察局 1/2/5、窝点 1/2/5）。 */
    const N = rec.n || tierN(v.tier);
    if (rec.by === 'police') opinion(-N, `提押 ${NM(v)}·${v.tier}（离开${rec.dist}，囚禁加分撤回）`);
    else opinion(N, `转移 ${NM(v)}（离开窝点，囚禁扣分撤回）`);
  }
  log('rule', `<b>${NM(by)}</b> 把 <b>${NM(v)}</b> 从${rec ? rec.dist : '牢里'}${rec && rec.by === 'police' ? '提押' : '转移'}出来`);
}

/* 这个囚犯归不归他看管（提押的前提）。 */
function isCaptiveOf(carrier, victim) {
  const rec = S.jail.find(j => j.id === victim.id);
  return !!rec && rec.by === carrier.side;
}

/* 携带者一旦失能，身上的人立刻掉在原地（§9.4）。昏迷／震慑／被制伏／死亡四口共用。
   和 putDown 的区别：这条是不由自主的，所以**不 snapshot**、也不给撤销点。 */
function dischargeCarried(c, why) {
  const drop = S.chars.filter(x => x.st.carriedBy === c.id);
  if (!drop.length) return;
  drop.forEach(x => {
    x.st.carriedBy = null;
    x.dist = c.dist;
    log('sys', `<b>${NM(x)}</b> 从 <b>${NM(c)}</b> 身上掉下（${why}），落在 ${c.dist}`);
  });
}

/* ───────── 盟友自己下车（§9.4，v1.5.9） ─────────
   规则原文：「被携带的盟友（带上来之前未失能）可在**自己的回合开始时免费脱离**。」
   几个刻意的取舍：
   · 只给**盟友**（被敌人扛着的人不在此列 —— 那不叫下车，那叫逃跑，得靠救援或放走）；
   · 走不了的人不给候选：昏迷／濒死／被震慑／被制伏，以及已被关起来的；
   · **不自动**：规则写的是「可」。伤员留在担架上被人扛着跑，本身就是一个选择。 */
function canDismount(c) {
  if (!c || !c.st.carriedBy || !alive(c)) return false;
  const car = byId(c.st.carriedBy);
  if (!car || car.side !== c.side) return false;   // 被敌人扛着只能等对方放
  if (c.st.down || c.st.dying || c.st.stun || c.st.restraint || c.st.jailed) return false;
  return true;
}

function dismountables(side) {
  return S.chars.filter(c => c.side === side && canDismount(c));
}

/* 自己下来：免费，不吃动作／附赠／步数。落在携带者当前所在的区。 */
function dismount(cid) {
  const c = byId(cid);
  if (!canDismount(c)) return { ok: false, why: '该角色当前无法主动下来（处于失能状态，或正在被敌方角色携带）' };
  const carrier = byId(c.st.carriedBy);
  snapshot();
  c.st.carriedBy = null;
  if (carrier) c.dist = carrier.dist;
  log('rule', `<b>${NM(c)}</b> 自己从 <b>${carrier ? NM(carrier) : '?'}</b> 身上下来（落在 ${c.dist}）`);
  /* 同回合可能不止一个人等着下车：还有就再挂一次。走队列，别把已经排着的事件挤掉。 */
  const left = dismountables(curTurn().side);
  if (left.length) queuePending({ type: 'dismount', ids: left.map(x => x.id) });
  return { ok: true };
}

/* 容量 */
function useCap(dist, who, n) {
  const left = capLeft(dist);
  const use = Math.min(n, left);
  S.caps[dist][who === 'police' ? 'p' : 'm'] += use;
  return use;
}
function freeCap(dist, who, n) {
  S.caps[dist][who === 'police' ? 'p' : 'm'] =
    Math.max(0, S.caps[dist][who === 'police' ? 'p' : 'm'] - n);
}

/* 明置 / 暗置。第 2-7 轮：携带者的明暗变更会同步给被携带者（见 syncCarried）。
   脱离携带时不还原（保持脱离那一刻的明暗）。 */
function syncCarried(c) {
  if (!c || !S) return;
  S.chars.forEach(x => {
    if (x.st.carriedBy !== c.id) return;
    if (c.revealed && !x.revealed) reveal(x);
    else if (!c.revealed && x.revealed) hide(x);
  });
}
function reveal(c, why) {
  if (!c || c.revealed) return;
  c.revealed = true; c.dark = false;
  if (why) log('sys', `${NM(c)} 明置（${why}）`);
  /* 教父能力（第 18 轮 · R166）：**被明置的那一刻**挂一面旗子，界面据此问一句
     「用不用」。旗子挂在人身上（`st`），不挂在全局 —— 存档读到一半也不会丢，
     撤销／读档之后它自己就对上了。数据表写的是「每局限 1 次」，
     所以用过之后 `gfUsed` 一立，后面再怎么明置也不会再问。 */
  if (c.roleId === 'godfather' && !c.st.gfUsed && alive(c)) {
    if (!c.st.gfAsk) log('rule', `教父被明置 —— <b>可以</b>发动一次能力（每局限 1 次）`);
    c.st.gfAsk = true;
  }
  syncCarried(c);
}

/* ── 教父能力（第 18 轮）──────────────────────────────────────
   数据表「角色」页：每局限 1 次：被明置时，可以立即暗置自己，随后可以立即移动一步。
   做成三个小动作，而不是一个大函数：
     · gfUse      发动：暗置、记「本局已用」、给一格「可以马上走一步」的旗子
     · gfDecline  不发动：把那面待决定的旗子放掉（日志照实说「仍为明置」）
     · gfStep     走那一步（只走一格、只到邻区），走完旗子收掉
   为什么不把「走一步」并进 gfUse：能力原话是「**可以**立即移动一步」——
   不走是允许的，所以那一步得是玩家自己点的，不能替他决定。 */
function gfChar() {
  return S.chars.find(x => x.st && (x.st.gfAsk || x.st.gfStep)) || null;
}
function gfUse(id) {
  const c = id ? byId(id) : S.chars.find(x => x.st.gfAsk);
  if (!c) return bad('现在没有待决定的教父能力');
  if (c.roleId !== 'godfather') return bad('只有教父有这个能力');
  if (c.st.gfUsed) return bad('教父能力本局已经用过了');
  if (!c.revealed) return bad('只有被明置时才能发动');
  /* 「立即」两个字是要紧的：那一刻答了「算了」，这次明置的机会就过去了。
     不这么写，玩家可以在明置状态下拖到下一回合再点 —— 那就不是「被明置时」，
     而是「只要亮着随时能用」。下一次被明置（潜藏之后又露）会重新问。 */
  if (!c.st.gfAsk) return bad('现在没有待决定的教父能力');
  snapshot();
  c.st.gfAsk = false;
  c.st.gfUsed = true;
  hide(c);
  log('rule', `教父发动能力：<b>暗置</b>自己（本局已用），随后可以立即移动一步`);
  c.st.gfStep = true;
  return { ok: true };
}
function gfDecline(id) {
  const c = id ? byId(id) : S.chars.find(x => x.st.gfAsk);
  if (!c || !c.st.gfAsk) return { ok: true };
  snapshot();                 // 手滑点了「算了」也能撤销回来
  c.st.gfAsk = false;
  log('sys', `教父没有发动能力（仍为明置）`);
  return { ok: true };
}
function gfStepCancel(id) {
  const c = id ? byId(id) : S.chars.find(x => x.st.gfStep);
  if (!c || !c.st.gfStep) return { ok: true };
  log('sys', `教父不再移动（那一步放弃）`);
  c.st.gfStep = false;
  return { ok: true };
}
function gfStep(id, to) {
  const c = byId(id);
  if (!c || !c.st.gfStep) return bad('现在不能移动这一步');
  if (c.st.carriedBy) return bad('被携带的人不能自己移动');
  if (!DIST[c.dist].adj.includes(to)) return bad('只能移动到相邻地区');
  snapshot();
  const from = c.dist;
  const carried = S.chars.filter(x => x.st.carriedBy === c.id);
  c.dist = to;
  carried.forEach(x => x.dist = to);       // 第 2-7 轮：携带者怎么移动，被携带者都随同
  c.st.gfStep = false;
  log('sys', `教父（能力）移动 ${from} → ${to}`);
  [c].concat(carried).forEach(x => breakWatchOnEnter(x));
  return { ok: true };
}
function hide(c) {
  c.revealed = false; c.dark = true;
  syncCarried(c);
}

/* 支持度 */
function opinion(delta, why) {
  if (!delta) return;
  const before = S.support;          // 左边写「变动前」，不是「这次变动了多少」
  S.support += delta;
  log(delta > 0 ? 'police' : 'mafia',
    `支持度 ${fmtS(before)} → ${fmtS()}${why ? '　（' + why + '）' : ''}`);
}
const fmtS = (v) => { const n = (v == null ? S.support : v); return n > 0 ? '+' + n : String(n); };

/* 血债 */
/* 血债（v1.6.2 · D1 方案甲）
   一句话的算式：**支持度 += N − 4**（N＝血债格数），第 7 格之后恒 +3。
   落在代码里就是「游码」那张表（`C.bloodDebtCurve`，正数＝向黑方）：
     1 格 −3 · 2 格 −2 · 3 格 −1 · 4 格 0 · 5 格 +1 · 6 格 +2 · 7 格 +3 · 8 格起 +3
   第 4 格是「麻木」（增量 0），第 5 格开始民众倒向秩序，第 7 格把账清平（累计 0）。
   为什么不再往上涨：现实中民众一旦下了决心，再死几个人都是同一件事 ——
   所以第 8 格起不进不出，这条曲线只统计「民众的恐惧怎么变成愤怒」。 */
function blood(n, why) {
  for (let i = 0; i < n; i++) {
    const before = S.blood;
    S.blood += 1;
    const idx = Math.min(S.blood, 7);
    const inc = C.bloodDebtCurve[idx];       // 正数＝帮黑方
    const supBefore = S.support;             // 同样：左边写变动前，不写「这次动了多少」
    S.support -= inc;
    log('mafia', `血债 ${before} → ${S.blood}  |  支持度 ${fmtS(supBefore)} → ${fmtS()}`);
    if (S.blood === 3) trigger('民众举报');
    if (S.blood === 5) trigger('外援空降');
    if (S.blood === 7) trigger('第二次外援＋全城戒严');
  }
  if (why) log('sys', `血债来源：${why}`);
}

/* ── 待处理事件队列（v1.6.6）──────────────────────────────
   血债一次可以跨过**两格**阈值：自爆在满区是 +4，正好能从 2 跳到 6，把 3 和 5 一起跨过。
   而 `S.pending` 只有一个格子 —— 后一个事件会把前一个**覆盖掉**，
   于是「民众举报」被「外援空降」挤掉，玩家从头到尾没见过那一次。
   2026-12-07 实测就是这么卡住的（举报卡在界面上，选不了地区）。

   所以改成队列：谁先到谁先问。`S.pending` 是「正在问的那一个」，
   `S.pendingQ` 是还在排队的；界面每处理完一个就取下一个。 */
function queuePending(p) {
  if (!p) return;
  if (!S.pending) { S.pending = p; return; }
  (S.pendingQ = S.pendingQ || []).push(p);
}
function hasPending() {
  return !!(S.pending || (S.pendingQ && S.pendingQ.length));
}

function trigger(name) {
  log('rule', `⚑ 阈值事件：${name}`);
  if (name === '民众举报') {
    queuePending({ type: 'report' });
  } else if (name === '外援空降') {
    /* 规则书写的是「空降在**指定区**」，以前代码写死车站（`pickSpawn` 恒返回车站）。
       现在把选点交回给警方 —— 和民众举报走同一条「在地图上点一个区」的路。 */
    queuePending({ type: 'spawn', tier: 0 });
  } else if (name === '第二次外援＋全城戒严') {
    /* 免费摄像这一半不依赖选点，所以**立刻生效**：放进队列等玩家选完区的话，
       他会先看见「可以免费装」，然后发现其实还没到手。 */
    S.freeMonitor = true;
    log('police', '全城戒严：警方免费获得一个额外的监控摄像头（不占名额、不扣支持度）');
    queuePending({ type: 'spawn', tier: 1 });
  }
}

/* 特警空降（v1.6.6）：落在警方指定的区。tier 只影响打哪个「第二名」的措辞。 */
function spawnSWAT(k, tier) {
  const c = makeChar('特警', '警方', tier ? 1 : 0);
  c.dist = DIST[k] ? k : '车站';
  S.chars.push(c);
  assignTags(S.chars);
  log('police', `第${tier ? '二' : '一'}名特警空降在 <b>${c.dist}</b>（不占构筑点数）`);
  return c;
}

/* 民众举报的落地。搬回引擎是为了能被断言直接测 —— 以前这段循环写在界面里，
   只在真机上点一遍才能验，而它恰恰是 2026-12-07 卡住的那一处。 */
function reportAt(k) {
  if (!DIST[k]) return { ok: false, why: '该地区不存在' };
  const hit = S.chars.filter(c => c.dist === k && c.side === 'mafia' && alive(c));
  hit.forEach(c => reveal(c, '民众举报'));
  log('rule', `民众举报：已明置所有位于 <b>${k}</b> 的黑方角色${hit.length ? '' : '　<i>（该地区没有黑方角色）</i>'}`);
  return { ok: true, n: hit.length };
}


/* ─────────────────────────── 伤害来源 ─────────────────────────── */
/*
  一条伤害的「来源」由两个参数组成（§9.9）：

    camp   阵营：'none' 无 / 'neutral' 中立 / 'police' 警方 / 'mafia' 黑方
    id     角色 id，或 null ＝ 只到某一方、不指向具体的人

  所以一条伤害可以是：
    · 没有来源（事故、环境、旧档里的旧记录）      {camp:'none', id:null}
    · 只来自某一方，不知道具体是谁                {camp:'mafia', id:null}
    · 来自一个具体的角色（死人、囚犯也算）        {camp:'mafia', id:'c7'}

  **角色一旦给出，阵营就以角色自己的阵营为准** —— 两者矛盾时（比如调试里
  把来源填成「警方」又点了黑方的人）不让它们打架，只信棋子本身。

  谁能知道来源是谁，见 _play_ui.js 的 srcHTML()：取决于「来源那个角色」
  相对**当前行动方**的可见性。规则层不判可见性，只如实记录。
*/
const CAMP_CN = { none: '无', neutral: '中立', police: '警方', mafia: '黑方' };

/* 把各种写法收成标准来源：角色对象 / 角色 id / 'police' 这类阵营名 / 空 */
function normSrc(by) {
  if (by == null) return { camp: 'none', id: null };
  if (typeof by === 'string') {
    const c = byId(by);
    if (c) return { camp: c.side, id: c.id };
    return CAMP_CN[by] ? { camp: by, id: null } : { camp: 'none', id: null };
  }
  const id = by.id || null;
  const c = id ? byId(id) : null;
  if (c) return { camp: c.side, id: c.id };
  return { camp: CAMP_CN[by.camp] ? by.camp : 'none', id };
}

/* ─────────────────────── 「全部」＝目标此刻的上限 ───────────────────────
   治疗和伤害都可以直接写「全部」，不必先算出一个整数再传进来（v1.6.0）。
   「全部」取的永远是**目标此刻的生命值上限** —— 不是「缺了多少血」，
   也不是施法者的某个数。所以：
     · 医院休养 = 恢复「全部」 → 满血的人回 0 点（超出的部分按 §6.1 丢掉）
     · 将来若有「把治疗变成伤害」的角色，同一个词在两边都说得通
   §6.1 写明：上限之外的部分不转移、不溢出成伤害。 */
const FULL = '全部';
const isFullAmt = v => v === FULL || v === 'full';
const amountOf = (v, t) => (isFullAmt(v) ? t.maxHp : (Number(v) || 0));

/* 治疗只做「加血 + 封顶」这一件事，日志由调用方写（两处的说法不一样）。 */
function healTo(t, v) {
  const amount = amountOf(v, t);
  const before = t.hp;
  t.hp = Math.min(t.maxHp, t.hp + amount);
  return { amount, before, after: t.hp };
}

/* ─────────────────────────── 伤害 ─────────────────────────── */
/*
  五步（C.damageOrder）：取值 → 减伤 → 防具吸收 → 进生命 → 判结果
  - 减伤：安保 −1（枪弹/爆炸）、市政厅 −1（枪弹/爆炸），可叠加
  - 防具：只吸「防具挡不挡＝挡」的类型（数据表说了算，现在只有枪弹），
    按耐久扣；多件时自动选「不毁件」的那件
  - 实际 0 ＝ 未受伤（电击枪不震慑、血债照算——那是另一条）

  判结果这一档是「致命性」唯一管事的地方：
    高致命 → 直接死
    中致命 → 昏迷 + 濒死（两个独立状态，各有自己的倒计时）
    低致命 → 只是昏迷（3 格后自己醒）
*/
const CD = Object.assign({ down: 3, dying: 3 }, (C && C.countdown) || {});

function damage(target, amount, type, opts) {
  opts = opts || {};
  const lethal = LETH(opts.lethal || '低');
  const by = normSrc(opts.by);
  const item = opts.item || '';
  /* 这一击是不是炸药的爆炸（由调用方声明；目前只有自爆那条路）。
     第 2-4 轮起它跟着 kill() 走：死于炸药的黑方角色不计「黑方角色死亡 +1」。 */
  const byExplosive = !!opts.explosive;
  const trace = [];
  // 「全部」在这里＝取目标此刻的生命值上限，和 healTo 用的是同一把尺子。
  const fullAmt = isFullAmt(amount);
  const raw = amountOf(amount, target);
  let dmg = raw;

  // ② 伤害修正：「受保护」−1（唯一的减伤），「危险」+1（对称的加伤）
  let red = 0;
  if (isProtected(target) && !(C.protected.except || []).includes(type)) {
    red += C.protected.reduction; trace.push(`受保护 −${C.protected.reduction}`);
  }
  if (target.st.endangered && !(C.endangered.except || []).includes(type)) {
    red -= C.endangered.increase; trace.push(`危险 +${C.endangered.increase}`);
  }
  if (red) { dmg = Math.max(0, dmg - red); trace.push(`修正完 ${dmg}`); }

  // ③ 防具
  /* 「哪些类型被防具挡」只认数据表（伤害类型页的「防具挡不挡」）。
     以前这里写死 `type === '枪弹'`，于是那张表里真正的判据在代码里被抄了第二份：
     改表不会改行为，而体检也看不出来（两边都「说得对」，只是有一边没人读）。 */
  const armorStops = !!(C.damageTypes && C.damageTypes[type] && C.damageTypes[type].blockedByArmor);
  let absorbed = 0;
  if (armorStops && !opts.ignoreArmor) {
    const armors = target.equip.filter(e => e.slot && e.dur > 0);
    while (dmg > 0 && armors.some(a => a.dur > 0)) {
      // 自动策略：优先选「吃了这口也不会毁」的，保件数；否则选耐久最大的
      let pick = armors.find(a => a.dur > dmg && a.dur > 0)
        || armors.slice().sort((a, b) => b.dur - a.dur).find(a => a.dur > 0);
      if (!pick) break;
      const take = Math.min(pick.dur, dmg);
      pick.dur -= take; dmg -= take; absorbed += take;
      trace.push(`${pick.name} 吸 ${take}${pick.dur === 0 ? '（毁）' : `（剩 ${pick.dur}）`}`);
    }
    if (absorbed) trace.push(`实伤 ${dmg}`);
  }

  // ④ 进生命
  const before = target.hp;
  target.hp = Math.max(0, target.hp - dmg);

  // ⑤ 判结果
  const real = before - target.hp;
  /* 判据用「修正后仍打进来的伤害」，不是「实际扣了多少血」。
     0 血的人血已经是 0，real 恒为 0 —— 用 real 判命中会让这条规则永远不触发
     （实测：0 血市长挨弹簧刀，日志写「被完全挡住，未受伤」，人没死）。
     护甲吸干净、受保护减到 0 时 dmg=0，仍算没打进去，不触发。 */
  const hit = dmg > 0;

  // 日志一句话说清三件事：谁、吃了多少点什么伤害、这一击多致命。
  // 括号里那句致命性是必须的 —— 同样「归零」，低致命只是晕，中致命才会流血。
  // 用的是什么家伙，挨打的人自己一定知道，所以写在正文里；
  // 「是谁打的」交给界面按视角处理（src 字段），引擎不替谁隐瞒。
  const how = item ? `被 <b>${item}</b> 击中` : '受到了伤害';
  const tail = `${trace.length ? '　' + trace.join(' · ') : ''}　${
    hit ? `<u>−${real} 生命值</u>` : '<i>被完全挡住，未受伤</i>'}`;
  // 量写「全部」时把折算出来的数报出来 —— 玩家看日志要能对上血条。
  const amtTxt = fullAmt
    ? `<u>全部生命值（${raw} 点${type}伤害）</u>`
    : `<u>${amount} 点${type}伤害</u>`;
  log('sys', `${NM(target)} ${how}：${amtTxt}（${lethal}致命）`,
    { src: by, tail });

  /* 记在挨打的人身上。以后的「对伤害来源反击」要读 lastBy；
     hits 是最近几次的流水，给「上一击是谁」之外的技能留余量。
     存进快照，所以撤销之后这条账也跟着回退。 */
  target.lastBy = by;
  (target.hits = target.hits || []).push({ by, amount: raw, type, lethal, item, t: S.turn });
  if (target.hits.length > 12) target.hits.shift();

  /* 处于失防状态（昏迷／被囚禁）→ 再挨任何实伤即死（数据表「状态·失防」）。
     0 生命值本身只给昏迷；昏迷给失能＋失防；被囚禁也给失能＋失防。
     所以判据是**此刻是否处于失防**（helpless），不再直接看 hp === 0。
     死因写「处于失防状态时受到伤害」而不是「补刀」——「补刀」是俗称，
     规则里没有这个动作（用户 2026-12-12 第 19 轮的话）。 */
  if (hit && helpless(target)) {
    kill(target, `${lethal}致命·处于失防状态时受到伤害`, by.camp, { explosive: byExplosive });
    return { real, hit, killed: true };
  }
  if (target.hp === 0 && dmg > 0) {
    if (lethal === '高') kill(target, '高致命', by.camp, { explosive: byExplosive });
    else {
      downed(target);
      if (lethal === '中') dying(target);
    }
  }
  return { real, hit, killed: false };
}

/* 昏迷 = 生命 0 且「还稳得住」：3 格后自己醒，醒时回 1 血。
   濒死 = 同一击是中致命，伤口在流血：3 格后死亡。
   两者是**独立的两个状态**，各有自己的倒计时 —— 所以地图上会同时看到
   💫💫💫 和 🩸🩸🩸；低致命只有前者。 */
function downed(c) {
  if (c.st.dead) return;
  if (!c.st.down) {
    c.st.down = true;
    c.st.downN = CD.down;
    log('rule', `${NM(c)} 生命归零 → <b>昏迷</b>（💫 ${c.st.downN} 次回合开始后，以 1 生命值醒来；被补刀依然会死亡）`);
    breakWatch(c, '昏迷');
    dischargeCarried(c, '昏迷');
    dropHeld(c);
  }
}
function dying(c) {
  if (c.st.dead) return;
  if (!c.st.dying) {
    c.st.dying = true;
    c.st.dyingN = CD.dying;
    /* 昏迷那条表**保留数字、但冻结**（原来是直接归零）。
       归零看起来等价，其实差了两个东西：
       ① 玩家看不到「他本来还差几格会醒」，只看到一团更重的伤；
       ② 急救只清濒死、不清昏迷 —— 归零之后 downN 是 0，
          那个被判「停摆」的昏迷倒计时就再也走不动了，人只能靠治疗醒。
       现在归零改由 tick 那一层按 `!st.dying` 跳过，数字留着。 */
    log('rule', `${NM(c)} 追加 <b>濒死</b>（🩸 ${c.st.dyingN} 次回合开始后，死亡；被补刀则死亡；被急救或治疗则停摆）`);
  }
}
/* 醒过来：血回到正数，两条表一起清 */
function wake(c, hp) {
  const had = c.st.down || c.st.dying;
  c.st.down = false; c.st.dying = false; c.st.downN = 0; c.st.dyingN = 0;
  if (hp) c.hp = Math.max(c.hp, hp);
  return had;
}

/* ────────────── 淘汰：死亡 与 入狱 共用的一次性结算（v1.6.2）──────────────
   规则（§6.10）：**死亡**与**被囚禁在监狱**合称**淘汰**。被淘汰的那一刻，五件事
   同时发生，缺一件就会留下读不通的残影：
     ① 立即明置 —— 尸体和囚犯都藏不住；
     ② 失去所有状态（昏迷／濒死／震慑／被制伏／受保护／危险……）；
     ③ 自己扛着的人掉在原地；扛着自己的人手上空了；
     ④ 监视**双向**断开（盯着他的、他盯着的）——是断，不是暂停，醒来也不会接回来；
     ⑤ 从此不能再携带人，也不能再被携带／监视。
   以前「死亡」写在 kill() 里、「入狱」写在 imprison() 里，两边各写一半 ——
   于是出现过「入狱的人还扛着同伙」「入狱的人还暗置着」「监狱里躺着一具尸体」。
   现在只有这一个出口，两条路都调它。 */
function outOfPlay(c, why) {
  reveal(c, why);                    // ① 明置（已明置则不重复记日志）
  dischargeCarried(c, why);          // ③ 他扛着的人掉下（不由自主，所以不 snapshot）
  if (c.st.carriedBy) {              // ③ 他正被扛着 → 对方松手
    const car = byId(c.st.carriedBy);
    c.st.carriedBy = null;
    if (car) log('sys', `<b>${NM(car)}</b> 不再携带 ${NM(c)}（${NM(c)} 已被淘汰）`);
  }
  if (c.watch) c.watch = null;       // ④ 他盯的人
  S.chars.forEach(x => {             // ④ 盯他的人
    if (x.watch === c.id) { x.watch = null; log('sys', `${NM(x)} 跟丢了目标（对方已被淘汰）`); }
  });
  // ② 其余状态清零：淘汰不是一个「还能挂状态」的身份
  c.st.down = false; c.st.dying = false; c.st.downN = 0; c.st.dyingN = 0;
  c.st.stun = false; c.st.restraint = false;
  c.st.protected = false; c.st.protSrc = null; c.st.protUntil = 0;
  c.st.endangered = false;
  c.cuffedBy = null;
}

/* 死者的账（第 2-3 轮口径重写；第 2-4 轮把「死于炸药」收成一个条件）。
   用户把两句话改清楚了：
     · **黑方角色死亡**：当一名黑方角色死亡时，只要他**没有正被囚禁在警察局中**、
       且**不是死于炸药** → 警方支持度 +1。不再问「谁杀的」——
       所以黑方杀自己人、流血死都 +1；**用炸药自爆而死、或被另一黑方角色用炸药
       自爆炸死**都不 +1（第 2-4 轮：炸药死因不看是谁的炸药）。
     · **被囚禁的警方角色死亡**：一名警方角色死亡时，如果正被囚禁在黑方窝点中
       → 警方支持度额外 +1。不再用「撕票」这个不规范的说法。
   两件事都在 kill() 里统一结算（任何死因都会走这里）：
     ① 黑方角色：`killOpinion`（+1），死于炸药（flags.explosive／flags.selfdestruct）除外；
        囚在警察局者除外。
     ② 警方角色：`ransomExtra`（+1），仅当死于窝点囚禁中。
   「死于炸药」＝被炸药的爆炸伤害直接打死（`damage()` 收到 opts.explosive 时把
   flag 传给 kill），以及自爆者本人。被炸成濒死、之后因倒计时走完而死不算
   「死于炸药」——那一步的死因是濒死。
   另外血债的「警方角色死亡」也从这里记账（见下），不再挂在伤害调用点上。 */
function kill(c, why, bySide, flags) {
  if (c.st.dead) return;
  flags = flags || {};
  const byExplosive = !!(flags.explosive || flags.selfdestruct);
  const wasJailed = !!c.st.jailed;                 // 关着的人：出局时会把这面旗清掉
  const jailRec = wasJailed ? (S.jail || []).find(j => j.id === c.id) : null;
  const jailedInPoliceStation = !!(wasJailed && (
    (jailRec && jailRec.by === 'police' && !jailRec.perm)
    || (!jailRec && c.jailer === 'police')));
  const jailedInHideout = !!(wasJailed && (
    (jailRec && jailRec.by === 'mafia')
    || (!jailRec && c.jailer === 'mafia')));
  c.st.dead = true;
  log('rule', `🪦 <u>${NM(c)} 死亡</u>（${why}）`);
  outOfPlay(c, '淘汰');
  if (c.side === 'mafia' && !byExplosive && !jailedInPoliceStation) {
    opinion(C.killOpinion, `黑方角色死亡 ${NM(c)}`);
  }
  if (c.side === 'police' && jailedInHideout) {
    opinion(C.ransomExtra, `被囚禁的警方角色死亡 ${NM(c)}`);
  }
  if (c.side === 'police') {
    const d = (C.bloodDebt && C.bloodDebt.policeDeath && C.bloodDebt.policeDeath[c.tier]) || 0;
    if (d) blood(d, `警方角色死亡 ${c.name}（${c.tier}）`);
  }
  /* 尸体不在牢里：囚禁登记一起撤，否则监狱里会一直躺着一具尸体。 */
  c.st.jailed = false; c.jailDist = null; c.jailer = null;
  S.jail = (S.jail || []).filter(j => j.id !== c.id);
  c.hp = 0;
  // 掉落：束具、装备与持有全掉在地上
  dropBound(c, c.dist);
  c.equip.forEach(e => e.dur = 0);
  const drop = c.equip.map(e => e.name).concat(c.held.map(h => h.name));
  c.held = []; c.equip = [];
  if (drop.length) {
    S.ground = S.ground || [];
    drop.forEach(n => S.ground.push({ dist: c.dist, name: n }));
    log('sys', `掉落：${drop.join(' · ')}（在 ${c.dist}）`);
  }
  // 斩首
  if (hasRole(c, 'mayor')) end('黑方', '市长死亡');
  if (hasRole(c, 'godfather')) end('警方', '教父死亡');
}

/* ⛔ 停用（第 2-3 轮）：死亡血债已改由 kill() 统一按层级结算（任意死因，含警方角色），
   「黑方击杀普通／高级角色 +1/+2」那条旧规则已被覆盖。保留这个函数只为旧引用不报错，
   已没有任何调用点；恢复旧口径时把「按凶手阵营」的判据加回并重新挂到伤害调用点。 */
function onKilledBy() { return false; }


/* ─────────────────────────── 回合 ─────────────────────────── */
function curSide() { return curTurn().side; }

function pickables(side) {
  return S.chars.filter(c => c.side === side && canBePicked(c));
}

/* 倒计时（§6.4）
   两条表**都在每个回合开始时走一格**——不管这个回合属于哪一方，
   也不管这个人有没有被人抬着走。
     💫 昏迷：3 格后自己醒，回 1 血。
     🩸 濒死：3 格后死亡。躺在地上不救，也一样在流血；「抬起来」不是它开始
        流血的条件，抬起来只是把人挪到急救员身边的一种手段。
   带濒死的人不走 💫 那张表：濒死是更重的一层。
   能停表的只有**规则效果**（急救、回血），不是「有没有人拿着他」。 */
function tickCountdowns() {
  S.chars.forEach(c => {
    if (!alive(c)) return;
    // 先走 🩸（会死人的那条），再走 💫
    if (c.st.dying) {
      if (!c.st.dyingN) return;
      c.st.dyingN -= 1;
      if (c.st.dyingN <= 0) {
        log('rule', `🩸 ${NM(c)} 的濒死倒计时已归零`);
        kill(c, '濒死倒计时已归零');
      } else {
        log('sys', `🩸 ${NM(c)} 濒死倒计时 → ${c.st.dyingN}`);
      }
      return;
    }
    /* 濒死期间昏迷那条表**冻结**（数字留着，不清零 —— 见 dying()）。
       濒死更重，先结算它；等急救把人从濒死里拉出来，昏迷倒计时从原来的地方接着走。 */
    if (c.st.down && c.st.downN && !c.st.dying) {
      c.st.downN -= 1;
      if (c.st.downN <= 0) {
        wake(c, 1);
        log('rule', `💫 ${NM(c)} 苏醒了，且生命值恢复至 1`);
      } else {
        log('sys', `💫 ${NM(c)} 昏迷倒计时 → ${c.st.downN}`);
      }
    }
  });
}

/* 「戒备」那一份受保护的到期：**到下一天同一个回合开始时**结束。
   判据是回合序号（一共 4 个回合／天），所以夜 2 戒备的人，会在第二天夜 2
   开始的那一刻掉保护 —— 而不是像演讲那样「天结束就没了」。
   演讲那份走的仍是 endDay 那一条（protSrc 不是 alert 就被清）。 */
function expireAlert() {
  S.chars.forEach(c => {
    if (!c.st.protected || c.st.protSrc !== 'alert') return;
    if (S.turn < (c.st.protUntil || 0)) return;
    c.st.protected = false; c.st.protSrc = null; c.st.protUntil = 0;
    log('sys', `${NM(c)} 的「受保护」已到期（戒备已持续满一轮）`);
  });
}

function beginTurn() {
  S.sel = null; S.act = null;
  const t = curTurn();
  S.speechToday = 0;
  expireAlert();
  tickCountdowns();
  /* 只剩「被震慑／被关在警察局」的人时，这个回合仍然有得选 —— 他们可以休养。
     所以 auto 的判据不是「有没有人能激活」，而是「有没有人能做点什么」。 */
  const anyRest = S.chars.some(c => c.side === t.side && canRest(c));
  if (!pickables(t.side).length && !anyRest) {
    log('rule', `${t.side === 'police' ? '警方' : '黑方'}没有任何可激活的角色 → 本回合被强制跳过`);
    S.auto = true;
  } else S.auto = false;
  // 提示投降
  S.canSurrender = true;
  /* 本回合阵营里有没有「被盟友扛着、但自己走得动」的人 —— 有就问一句（§9.4）。
     不自动执行：规则写的是「可」。有别的 pending 时不抢（举报优先）。 */
  if (!hasPending()) {
    const dm = dismountables(t.side);
    if (dm.length) queuePending({ type: 'dismount', ids: dm.map(c => c.id) });
  }
}

function nextTurn() {
  if (curTurn().slot === 3) endDay();
  if (S.over) return;
  S.turn += 1;
  if (S.turn >= SEQ.length) {
    finishElection();
    return;
  }
  beginTurn();
  const t = curTurn();
  log('sys', `— 第 ${t.day} 天 ${t.label} —`);
}

function endDay() {
  const d = curTurn().day;
  // #9 天结束时：旅馆熄灯（全区暗置 + 断监视）+ 安保失效
  ORDER.forEach(k => {
    if (!BLDG_AT(k).includes('旅馆') || isDown(k, '旅馆')) return;
    const inHotel = S.chars.filter(c => c.dist === k && alive(c));
    const gone = inHotel.filter(c => c.revealed);
    gone.forEach(c => hide(c));
    inHotel.forEach(t => { S.chars.forEach(x => { if (x.watch === t.id) x.watch = null; }); });
    if (inHotel.length) log('sys', `过夜（${k}）：${gone.length ? gone.map(c => c.name).join('、') + ' 暗置' : '无人明置'}，监视中断`);
  });
  /* 天结束清的是**演讲**那份受保护。戒备那份按回合序号自己到期（见 expireAlert），
     否则在夜 2 戒备的人会被 6 小时后的一次「天结束」提前抹掉。 */
  const guarded = S.chars.filter(c => c.st.protected && c.st.protSrc !== 'alert');
  guarded.forEach(c => { c.st.protected = false; c.st.protSrc = null; });
  if (guarded.length) log('sys', `第 ${d} 天结束：${guarded.map(c => c.name).join('、')} 的「受保护」失效`);
  log('sys', `—— 第 ${d} 天结束 ——`);
}

function finishElection() {
  if (S.support >= 0) end('警方', `选举夜：警方支持度 ${fmtS()}（≥0，现任市长连任）`);
  else end('黑方', `选举夜：警方支持度 ${fmtS()}（<0，黑手党当选市长）`);
}

function end(winner, why) {
  if (S.over) return;
  S.over = { winner, why };
  log('big', `⚑ 对局结束：<b>${winner}胜</b>　${why}`);
}

function BLDG_AT(k) { return DIST[k].bldg; }
function isDown(k, b) { return (S.buildingsDown[k] || []).includes(b); }
/* 这座邮局本局查过没有 —— 键名只在引擎里拼，界面不抄 '查_' 这个前缀。 */
function lookedUp(k) { return !!S.yellUsed['查_' + k]; }


/* ─────────────────────────── 激活 ─────────────────────────── */
function startAct(id) {
  const c = byId(id);
  if (!c || !canBePicked(c) || c.side !== curSide()) return false;
  snapshot();
  /* 第 2-7 轮：激活一个被友方携带的角色时，自动脱离携带。 */
  if (c.st.carriedBy) {
    const car = byId(c.st.carriedBy);
    if (car && car.side === c.side) {
      c.st.carriedBy = null;
      c.dist = car.dist;
      log('sys', `<b>${NM(c)}</b> 脱离 ${NM(car)} 的携带（激活）`);
    }
  }
  S.sel = id;
  S.act = { id, action: false, bonus: false, moves: C.movePerActivation, moved: 0 };
  log('sys', `<b>${NM(c)}</b> 激活${c.dist ? '（' + c.dist + '）' : ''}`);
  return true;
}

function rest(id) {
  const c = byId(id);
  if (!c || !canRest(c) || c.side !== curSide()) return false;
  snapshot();
  const atHosp = atHospital(c);
  /* 医院那句「恢复全部生命值」＝**恢复数额等同于目标的生命值上限**，
     不是「补满差额」。两者对这一条的结果一样，但定义不能含糊：以后出现
     「把治疗效果变成伤害」的角色时，同一个「全部」要能直接喂给伤害。
     满血的人在医院休养，治疗量仍是「上限」，只是被 §6.1 的上限丢掉了。 */
  const h = healTo(c, atHosp ? FULL : C.rest.heal);
  log('sys', `<b>${NM(c)}</b> 休养${atHosp ? '（医院：回满）' : ''}：${h.before} → ${h.after} 生命值`);
  /* 第 2-9 轮：昏迷也能在医院休养；回血后按「获得治疗会醒来」的旧口径醒过来。 */
  if (c.hp > 0 && (c.st.down || c.st.dying)) {
    wake(c);
    log('sys', `${NM(c)} 恢复了意识`);
  }
  if (c.st.stun) { c.st.stun = false; log('sys', `${NM(c)} 解除震慑`); }
  S.act = null; S.sel = null;
  nextTurn();
  return true;
}

function endAct() {
  S.act = null; S.sel = null;
  nextTurn();
}

/* 规则：一个角色在激活途中失能或死亡 —— 这次激活立即中止，
   剩下的移动／动作／附赠动作全部作废。自爆是最典型的例子：
   炸药结算完，人没了，界面不该还留着一个「还能移动 1 步」的空壳。

   必须放在整段动作结算完之后（perform/bonus 的出口）调用，
   不能塞进 damage() 里就地切回合 —— 一颗炸弹要挨个结算在场所有人，
   中途翻页会让后面那些伤害落到错的回合里。 */
function settleAct() {
  if (!S.act || S.over) return;
  const c = byId(S.act.id);
  if (!c || !disabled(c)) return;
  log('rule', `⚠ ${NM(c)} 在激活期间${c.st.dead ? '死亡' : '陷入失能'} —— 本次激活被终止（剩余的移动步数、动作、附赠动作均作废）`);
  endAct();
}

/* 动作 / 附赠动作的对外入口：跑完原文，再检查激活者还在不在。
   引擎里其余地方一律走这两个，不再直接调 performRaw / bonusRaw。 */
function perform(name, p) {
  const r = performRaw(name, p);
  settleAct();
  return r;
}
function bonus(id, p) {
  const r = bonusRaw(id, p);
  settleAct();
  return r;
}

/* 自由行为的对外入口（v1.6.17）。和 bonus 一样的包装，只是**不设预算**：
   丢一件东西在脚下不该让「这一次激活已经用过附赠动作」。
   settleAct 还是要跑 —— 放下一个人不改变什么，但丢弃是「东西离开手」，
   万一将来某件东西掉地会触发什么，这条出口也仍然是对的。 */
function free(id, p) {
  const r = freeRaw(id, p);
  if (r && r.ok && S.act) S.act.searchBonus = false;   // 第 2-7 轮：自由行为也算「下一步行为」
  settleAct();
  return r;
}

/* 移动（激活内的那 1 步） */
function move(cid, to) {
  const c = byId(cid); if (!c || !S.act || S.act.id !== cid) return false;
  if (S.act.moves <= 0 && !OVERDRAFT) return false;
  if (!DIST[c.dist].adj.includes(to)) return false;
  if (c.st.carriedBy) return false;
  snapshot();
  S.act.searchBonus = false;              // 第 2-7 轮：下一步不是那三选一 → 窗口关闭
  const from = c.dist;
  c.dist = to;
  S.act.moves -= 1; S.act.moved += 1;
  // 带着人走
  const carried = S.chars.filter(x => x.st.carriedBy === c.id);
  carried.forEach(x => x.dist = to);
  log('sys', `${NM(c)} 移动 ${from} → ${to}${carried.length ? '（带着 ' + carried.map(x => x.name).join('、') + '）' : ''}`);
  /* 市长踏进市政厅的那一刻，盯着他的人立刻跟丢（§12.2 · 高级保密）。
     监视是「锁定」不是「看见」，所以断了就是断了 —— 他再出门也不会自动接回来。
     被扛进去也算：位置是结果，不是动作。 */
  [c].concat(carried).forEach(x => breakWatchOnEnter(x));
  /* v1.5.8：**没有「进入即明置」了。**
     数据表也把「进入即明置」那一列删掉了 —— 现在没有任何地区会因为「走进去」而
     把人亮出来。看住一片区的职责全部交给天网／摄像头（它们给的是「监视」，
     不是「明置」：警方看得到，但名字不会公开挂在桌上）。
     删掉的不只是规则，还有「假证件」的功能来源 —— 见 台账 D4。 */
  return true;
}
/* 踏进市政厅的那一刻，盯着他的人立刻跟丢（§12.2 · 高级保密）。
   监视是「锁定」不是「看见」，所以断了就是断了 —— 他再出门也不会自动接回来。
   单独抽出来是因为**教父能力那一步**也要走同一条规矩（第 18 轮）。 */
function breakWatchOnEnter(x) {
  if (!sealedFromWatch(x)) return;
  S.chars.forEach(w => {
    if (w.watch !== x.id) return;
    w.watch = null;
    log('sys', `${NM(w)} 跟丢了目标（${NM(x)} 进入市政厅，高级保密）`);
  });
}
const SPECIAL_BLD = ['市政厅', '警察局', '监狱'];


/* ─────────────────────────── 动作 ─────────────────────────── */
/* 每个动作返回 {ok, why, need} —— need 是 UI 要追问的东西 */
function check(c, actName, ctx) {
  actName = actId(actName);          /* 兼容：传中文名也行，内部一律按 id 分派 */
  ctx = ctx || {};
  const self = c;
  const same = (t) => t.dist === self.dist;
  const weapons = () => self.held.map(h => h.name).filter(isWeapon)
    .concat(self.equip.filter(e => isWeapon(e.name)).map(e => e.name));
  const hasItem = (n) => self.held.some(h => h.name === n) || self.equip.some(e => e.name === n);
  const enemiesIn = k => S.chars.filter(x => x.dist === k && alive(x) && x.side !== self.side && x.side !== 'neutral');

  switch (actName) {
    case 'attack': {
      /* 基准手段：近身攻击（范围 0）。它不占物品位，也不在 held 里 ——
         任何人任何时刻都拿得出它，除非某条效应另行禁止（目前没有那样的效应）。 */
      const opts = [{ n: '近身攻击', dmg: 1, lth: '低', type: '无类型', rng: 0 }];
      const wseen = {};
      weapons().forEach(w => weaponUses(w).forEach(u => {
        const key = w + '|' + u['用法'] + '|' + u['效果'];
        if (wseen[key]) return;                       // 同名的两把枪只列一次
        wseen[key] = 1;
        opts.push({
          n: w + (weaponUses(w).length > 1 ? '·' + u['用法'] : ''), w,
          dmg: parseInt((u['效果'].match(/(\d+)\s*点/) || [])[1] || 1, 10),
          lth: lethalOf(u['效果']), type: u['伤害类型'] || '无类型', use: u,
          rng: atkRange(u),
          /* 「狙击」这个用法有自己的目标条件（正被自己监视）与流程，
             不能当成普通攻击打。标出来，界面照狙击走，别再多列一条同名的。 */
          sniper: u['用法'] === '狙击',
        });
      }));
      return { ok: true, need: 'weapon', opts };
    }
    case 'watch': {
      const rng = [self.dist];
      const hasOptic = weapons().some(w => isLongGun(w) || w === '狙击步枪')
        || hasItem('望远镜') || hasRole(self, 'shadow');
      if (hasOptic) DIST[self.dist].adj.forEach(k => rng.push(k));
      /* 第 2-7 轮：目标从「一个已明置的敌人」改为「同区一名角色」（可见性由基础规则统一管）。
         友方也可以监视（用来防失踪等），不再限定阵营。 */
      const pool = S.chars.filter(t => t.id !== self.id &&
        /* 已被淘汰的人不是目标（§6.10）：尸体和监狱里的囚犯都不再「被跟踪」。 */
        alive(t) && !t.st.jailed &&
        /* 市政厅里的市长不给锁（§12.2 · 高级保密）。 */
        !sealedFromWatch(t) &&
        rng.includes(t.dist) && seenBy(t, self.side) && self.watch !== t.id);
      return { ok: true, need: 'target', pool };
    }
    case 'evade': return { ok: true };
    case 'conceal': {
      /* 第 7 轮：潜藏的前提从「恒为真」改成「当前是明置的」——
         暗置的人再潜藏一次没有任何效果，却会白白花掉一个动作，
         而且让人误以为「按一下更安全」。写清楚比允许更省事。 */
      /* 第 2-7 轮：摄像头不再阻止潜藏；只剩「必须明置才能潜藏」。 */
      if (!self.revealed) return { ok: false, why: '该角色目前为暗置' };
      return { ok: true };
    }
    case 'dash': {
      if (S.chars.some(x => x.st.carriedBy === self.id)) return { ok: false, why: '无法疾行：该角色正携带着其他角色' };
      return { ok: true };
    }
    case 'rescue': {
      const ally = S.chars.filter(t => t.dist === self.dist && t.st.restraint && t.side === self.side &&
        t.id !== self.id && !t.st.jailed);
      const cells = S.jail.filter(j => j.dist === self.dist && j.by !== self.side && !j.perm);
      return { ok: true, need: 'rescue', ally, cells };
    }
    case 'carry': {
      /* 三类目标（v1.5.8）＋ 第 2-7 轮：目标须对你可见；被携带时不能携带别人。
         ① 己方任何人 —— 伤员后送，本来就是这条动作最常见的用法；
         ② 敌方**失能**的人 —— 打晕／铐上才扛得动；
         ③ 自己的囚犯 —— 提押。 */
      if (self.st.carriedBy) return { ok: false, why: '被携带时不能进行携带' };
      const pool = S.chars.filter(t => t.dist === self.dist && t.id !== self.id &&
        alive(t) && !t.st.carriedBy && seenBy(t, self.side) && (
          (!t.st.jailed && t.side === self.side) ||
          (!t.st.jailed && t.side !== self.side && disabled(t)) ||
          (t.st.jailed && isCaptiveOf(self, t))
        ));
      return { ok: true, need: 'target', pool };
    }
    case 'speech': {
      if (self.side !== 'police') return { ok: false, why: '只有警方角色才能演讲' };
      if (curTurn().phase !== '昼') return { ok: false, why: '演讲只能在昼间进行' };
      if (S.speechToday >= 1) return { ok: false, why: '警方每天至多只能进行 1 次演讲' };
      if (capLeft(self.dist) < 1) return { ok: false, why: `${self.dist} 的舆论容量已满` };
      return { ok: true };
    }
    case 'search': {
      /* v1.5.17：搜查不再是警方通用动作 —— 只有装备着「搜查证」的警方角色能做。
         搜查证从数据表物品 id=warrant 取名字；黑方拿到也不能用（「谁可执行」写死）。 */
      if (self.side !== 'police') return { ok: false, why: '只有警方角色才能搜查' };
      if (!hasItem(WARRANT)) return { ok: false, why: '需要装备' + WARRANT };
      return { ok: true };
    }
    /* 安装监控（v1.5 重写）：一颗摄像头管一个区，只有两个前提 ——
       现在是白天、这个区还没有摄像头（**天网也算摄像头**，所以三处官方建筑
       开局就装满了，装不进去）。 */
    case 'setmonitor': {
      if (self.side !== 'police') return { ok: false, why: '只有警方角色才能安装监控摄像头' };
      if (curTurn().phase !== '昼') return { ok: false, why: '只能在昼间安装监控摄像头' };
      const here = camAt(self.dist);
      if (here) return { ok: false, why: here.kind === 'sky' ? `${self.dist} 已有天网` : `${self.dist} 已有摄像头` };
      if (S.monitors.length >= C.controlSlots && !S.freeMonitor) return { ok: false, why: `已到 ${C.controlSlots} 道上限` };
      return { ok: true };
    }
    /* 戒备：花一个动作换一圈「受保护」，维持一整轮（到下一天同一回合开始）。 */
    case 'alert': {
      if (self.st.down || self.st.dying) return { ok: false, why: '处于失能状态的角色无法进行戒备' };
      return { ok: true };
    }
    case 'intimidate': {
      if (self.side !== 'mafia') return { ok: false, why: '只有黑方可以进行恐吓' };
      if (S.yellUsed[self.dist]) return { ok: false, why: `${self.dist} 已被恐吓过。每个地区只能被恐吓一次` };
      const l = capLeft(self.dist);
      if (l < 1) return { ok: false, why: `${self.dist} 容量已满` };
      return { ok: true, need: 'yell', light: l >= 1, heavy: l >= 2 };
    }
    /* 破坏监控（id 仍是 sabotage）：只要本区那颗摄像头是**普通摄像**就能拆，
       白天夜里都行。天网砌在楼里，拆不掉。 */
    case 'sabotage': {
      if (self.side !== 'mafia') return { ok: false, why: '只有黑方角色才能破坏监控摄像头' };
      const cam = camAt(self.dist);
      if (!cam) return { ok: false, why: '本区没有监控摄像头', obs: true };
      if (cam.kind === 'sky') return { ok: false, why: `${cam.dist} 是天网摄像头。天网无法被拆除` };
      return { ok: true };
    }
    /* 制伏（v1.3.1 回到通用动作）：两件事同时成立——目标已失能，手里有束具。
       束具不再由物品定义，而是由这个动作消耗；多种束具时由执行者选一种。 */
    case 'subdue': {
      const tools = bindsOf(self);
      if (!tools.length) {
        const hasBind = (self.held || []).concat(self.equip || []).some(h => isBind(h.name));
        return { ok: false, why: hasBind ? MSG_BIND_POLICE_ONLY : '需要一件束具' };
      }
      /* 已被淘汰的人不是「已失能」的一员（§6.10）：尸体的手已经不用铐了。
         第 2-7 轮：目标须对你可见；「同阵营携带保护」保留（被己方盟友携带的人不能被敌方制伏）。 */
      const pool = S.chars.filter(t => t.dist === self.dist && t.side !== self.side &&
        alive(t) && disabled(t) && !t.st.restraint && seenBy(t, self.side) &&
        !(t.st.carriedBy && ((byId(t.st.carriedBy) || {}).side === t.side)));
      if (!pool.length) return { ok: false, why: '本区没有已失能的敌人' };
      return { ok: true, need: 'restraint', tools, pool };
    }
    /* 谈判：警方唯一的「站着也能铐走」入口。
       条件是**目标已明置**——不是失能，也不是束具。他要谈的是已经暴露的人；
       暗置的人不跟他谈，那也就意味着这条能力不绕过可见性。 */
    case 'negotiate': {
      if (self.name !== '谈判专家') return { ok: false, why: '只有谈判专家才能进行谈判' };
      const pool = S.chars.filter(t => t.dist === self.dist && t.side !== self.side &&
        alive(t) && t.revealed && !t.st.restraint && !t.st.jailed);
      if (!pool.length) return { ok: false, why: `${self.dist} 没有明置的敌人` };
      return { ok: true, need: 'target', pool };
    }
    case 'treat': {
      const kits = self.held.filter(h => h.name === '治疗针' || h.name === '绷带' || h.name === '医疗包');
      if (!kits.length) return { ok: false, why: '没有医疗物品' };
      return { ok: true, need: 'heal', kits };
    }
    case 'firstaid': {
      const kits = self.held.filter(h => h.name === '治疗针' || h.name === '医疗包' || h.name === '绷带');
      return { ok: true, need: 'firstaid' };
    }
    case 'snipe': {
      if (!self.held.some(h => h.name === '狙击步枪')) return { ok: false, why: '需要狙击步枪' };
      /* 池子＝「正被自己监视」**且**在攻击范围内（第 11 轮 R135）。
         界面用的是同一套过滤，两处不一致就会出现「点得到、点了说不合法」。 */
      const reach = atkReach(self, atkRange((ITEMS['狙击步枪'] || []).find(u => u['用法'] === '狙击')));
      return { ok: true, need: 'target', pool: S.chars.filter(t => t.side !== self.side
        && alive(t) && watchSetOf(self).has(t.id) && seenBy(t, self.side) && reach.includes(t.dist)) };
    }
    case 'selfdestruct': {
      if (self.side !== 'mafia') return { ok: false, why: '只有黑方角色才能接通炸药的引信' };
      if (!self.held.some(h => h.name === '炸药')) return { ok: false, why: '需要炸药' };
      return { ok: true, need: 'confirm' };
    }
    case 'demolish': {
      if (self.side !== 'mafia') return { ok: false, why: '只有黑方角色才能接通炸药的引信' };
      if (!self.held.some(h => h.name === '炸药')) return { ok: false, why: '需要炸药' };
      const bs = BLDG_AT(self.dist).filter(b => !SPECIAL_BLD.includes(b) && !isDown(self.dist, b));
      if (!bs.length) return { ok: false, why: '本区没有能被炸毁的建筑（特殊建筑无法被炸毁）' };
      return { ok: true, need: 'bomb', pool: bs };
    }
    case 'equip': return { ok: true, need: 'equip' };
    /* 建筑给的用法（第 2-9 轮：采购／打听改为附赠动作，不再能走动作位） */
    case 'buy': {
      if (!ctx || !ctx.__bonus) return { ok: false, why: '采购是附赠动作，不能占用动作位' };
      const here = BLDG_AT(self.dist).filter(b => !isDown(self.dist, b));
      if (!here.includes('市场')) return { ok: false, why: '当前位置没有市场' };
      return { ok: true, need: 'buy' };
    }
    case 'inquire': {
      if (!ctx || !ctx.__bonus) return { ok: false, why: '打听是附赠动作，不能占用动作位' };
      if (!BLDG_AT(self.dist).filter(b => !isDown(self.dist, b)).includes('酒馆')) return { ok: false, why: '当前位置没有酒馆' };
      return { ok: true, need: 'district' };
    }
    case 'lookup': {
      if (!BLDG_AT(self.dist).filter(b => !isDown(self.dist, b)).includes('邮局')) return { ok: false, why: '当前位置没有邮局' };
      if (lookedUp(self.dist)) return { ok: false, why: '这座邮局本局已查过' };
      return { ok: true, need: 'district' };
    }
    case 'report': {
      if (!hasRole(self, 'reporter')) return { ok: false, why: '只有记者才能进行报道' };
      /* 第 2-8 轮：报道不再要求「正被己方监视」——摄像头已不提供监视，放宽为
         「一个你可见的敌方角色」（基本规则的可见性通则本来就管这一条，写明只为防误解）。 */
      const pool = S.chars.filter(t => t.side !== self.side && alive(t) && seenBy(t, self.side));
      return { ok: true, need: 'target', pool };
    }
  }
  return { ok: false, why: '未知动作' };
}


/* ─────────────────────────── 执行 ─────────────────────────── */
const bad = (why) => ({ ok: false, why });
const hasItem = (c, n) => c.held.some(h => h.name === n) || c.equip.some(e => e.name === n);
/* 第 2-3 轮 · D7 方案①：警方**每次使用**非法物品，支持度 -= 该物品的非法值。
   判据只看「使用者是警方」＋「这件物品的非法值 > 0」；持有、拾取、装备、销毁都不扣
   （销毁反而另走 +1 规则）。目前会扣的用法：截短霰弹枪 3、毒针 1、弹簧刀 1、绳索 1。
   自爆／炸毁只有黑方能用（炸药非法值也是 0），所以那条路永远不扣。 */
const illegalOf = (n) => parseInt(((def(n) || {})['非法值']), 10) || 0;
function payIllegalUse(c, item) {
  if (!c || c.side !== 'police' || !item) return 0;
  const v = illegalOf(item);
  if (!v) return 0;
  opinion(-v, `警方使用了非法物品 ${item}`);
  return v;
}
const consume = (c, n) => {
  const i = c.held.findIndex(h => h.name === n);
  if (i >= 0) c.held.splice(i, 1);
};

/* ── 一次性物品（§6.9.2）─────────────────────────────────────
   「一次性不限件数」这句规则以前只在规则书里 —— 代码里所有上限都数
   held.length，于是「不限」从来没生效过。真源是导出脚本算出来的
   checks.onceOnlyItems（每处用法都标「消耗」才算），这里只读它。 */
const ONCE_ONLY = new Set((RULES.checks && RULES.checks.onceOnlyItems) || []);
const isOnceItem = (n) => ONCE_ONLY.has(n);
/* 占 3 件上限的只有**非一次性**物品。假证件这种「一张纸」正是靠这条规则
   才不占格子的（见数据表它的备注）。 */
const heldCount = (c) => (c.held || []).filter(h => !isOnceItem(h.name)).length;

/* ── 假证件（D4，2026-12-07 实装）────────────────────────────
   判据就是数据表那一行写死的四条：**暗置**、**黑方**、**被警方搜查**、**手上有假证件**。
   · 已明置的人不烧 —— 反正已经被看见了，证件留着下次用。
   · 黑方搜查黑方不烧 —— 同伙递来的假证不是拿来自证清白的。
   生效方式是「自动消耗」，不占动作、不问玩家：它是一件被动物品。 */
function fakeIdBlocks(victim, searcher) {
  if (searcher.side !== 'police' || victim.side !== 'mafia') return false;
  if (victim.revealed) return false;
  const h = (victim.held || []).find(x => x.name === FAKEID)
    || (victim.equip || []).find(x => x.name === FAKEID);
  if (!h) return false;
  const max = durOf(FAKEID) || 1;
  h.dur = (h.dur == null ? max : h.dur) - 1;
  if (h.dur <= 0) {
    victim.held = (victim.held || []).filter(x => x !== h);
    victim.equip = (victim.equip || []).filter(x => x !== h);
  }
  log('rule', `${NM(victim)} 出示了<b>${FAKEID}</b>。本次搜查没能将其明置（${FAKEID}耐久 −1，剩 ${h.dur}）`);
  return true;
}
/* ── 束具（§6.9.x）─────────────────────────────────────────────
   手铐和绳索不再自带动作，它们只是「制伏」这个动作的弹药。
   一件物品是不是束具，只看它效果栏里的关键词。 */
const isBind = (n) => { const d = def(n); return !!d && String(d['效果'] || '').includes('束具'); };
/* 第 2-10 轮（D12）：束具的效果写在各自物品里 ——
   · 「只有警方角色才能使用或回收此束具」＝警方专用（手铐）；
   · 「明置自己和目标」＝制伏时双方明置；
   · 「将目标的明暗状态变为和自己相同」＝目标的明暗跟随制伏者；
   · 「销毁此物品不增加支持度」＝破例不给警方加分。都读效果栏，不写死物品名。 */
const bindPoliceOnly = (n) => { const d = def(n); return !!d && String(d['效果'] || '').includes('只有警方角色才能使用'); };
/* 同一句原因给 check 和 perform 共用（只留一处字面量）：手里只有警方专用束具的对方角色。 */
const MSG_BIND_POLICE_ONLY = '该束具只有警方角色才能使用';
const canUseBind = (c, n) => !!c && !!n && (!bindPoliceOnly(n) || c.side === 'police');
const noDestroyBonus = (n) => { const d = def(n); return !!d && String(d['效果'] || '').includes('销毁此物品不增加支持度'); };
const bindsOf = (c) => {
  const names = [];
  (c.held || []).forEach(h => { if (isBind(h.name) && canUseBind(c, h.name) && names.indexOf(h.name) < 0) names.push(h.name); });
  (c.equip || []).forEach(e => { if (isBind(e.name) && canUseBind(c, e.name) && names.indexOf(e.name) < 0) names.push(e.name); });
  return names;
};
/* 束具离开身体：被解救、被淘汰（死亡或入狱）时，它掉在当地的地上（谁都能捡）。
   注意「被囚禁」不在此列 —— 羁押在警察局／窝点的人仍然铐着（第 7 轮 R97 第 1 条），
   只有关进监狱（＝淘汰）才掉。 */
function dropBound(c, where) {
  const b = c && c.st && c.st.bound;
  if (!b) return null;
  S.ground = S.ground || [];
  const k = where || c.dist;
  S.ground.push({ dist: k, name: b.name });
  c.st.bound = null;
  log('sys', `${NM(c)} 持有的 ${b.name} 掉落在了 ${k}（可被任何人拾取）`);
  return b.name;
}

function stun(c, why) {
  if (c.st.dead || c.st.stun) return;
  c.st.stun = true;
  log('rule', `${NM(c)} <b>震慑</b>（${why}）`);
  breakWatch(c, '震慑');
  dischargeCarried(c, '震慑');
  dropHeld(c);
}

/* 失能就撒手：**持有的**东西掉在所在地区，**装备着的**还在身上（§6.9.7）。
   这条规则以前只写在规则书里，引擎一直没做——于是「打晕一个人，他的枪还握在手里」，
   而「掉在地上的物品」也因此从来不存在。现在地面是看得见的物件了，这条必须补上。 */
function dropHeld(c, where) {
  if (!c.held || !c.held.length) return;
  S.ground = S.ground || [];
  const k = where || c.dist;
  const names = c.held.map(h => h.name);
  c.held.forEach(h => S.ground.push({ dist: k, name: h.name }));
  c.held = [];
  log('sys', `${NM(c)} 持有的物品掉落在地：${names.join('、')}（位于 ${k}）`);
}

/* 制伏的四个入口（制伏动作／谈判／绳索／追击）都走这里：先撒手，再上铐。
   第 2-10 轮：制伏时谁被明置，由所用的束具效果决定（negotiate 不用束具，自己明置双方）。 */
function restrain(t, by, tool) {
  if (!t || t.st.restraint) return;
  breakWatch(t, '被制伏');
  dischargeCarried(t, '被制伏');
  dropHeld(t);
  t.st.restraint = true;
  t.cuffedBy = by;
  /* 束具用掉之后不是消失，是**换位置**——铐在他身上。 */
  t.st.bound = tool ? { name: tool, by } : null;
  if (tool) {
    log('rule', `${NM(t)} <b>被制伏</b>（${tool}）`);
    bindReveal(byId(by), t, tool);
  }
  /* 这里**不**触发囚禁：制伏发生在原地（警察局里铐人也要等携带逻辑处理），
     否则在车站铐人就会被当成「已在警察局」而提前囚禁，抬进监狱的永久淘汰就丢了。 */
}
/* 束具自述它的明暗效果（读效果栏）。 */
function bindReveal(c, t, tool) {
  if (!c || !t) return;
  const d = def(tool); const eff = d ? String(d['效果'] || '') : '';
  if (eff.includes('明置自己和目标')) {
    reveal(c, '制伏'); reveal(t, '被制伏');
  } else if (eff.includes('变为和自己相同')) {
    if (c.revealed) reveal(t, '被制伏');
    else if (t.revealed) { hide(t); log('rule', `<b>${NM(t)}</b> 暗置（被制伏）`); }
  }
}
/* 被解救时束具的去向（§9.7，第 2-10 轮）：回收／掉地／销毁。
   不能回收（「只有警方角色才能使用或回收」的束具落到非警方手里）→ 强制销毁；
   回收受 3 件持有上限限制；销毁不触发「销毁非法物品 +1」。 */
function disposeBound(c, t, choice) {
  const b = t && t.st && t.st.bound;
  if (!b) return null;
  const tool = b.name;
  if (!canUseBind(c, tool)) choice = 'destroy';
  if (choice === 'take') {
    if (heldCount(c) >= C.itemsHeldMax) choice = 'drop';
    else {
      t.st.bound = null;
      c.held.push({ name: tool });
      log('rule', `<b>${NM(c)}</b> 回收了 ${NM(t)} 身上的 ${tool}`);
      return 'take';
    }
  }
  if (choice === 'destroy') {
    t.st.bound = null;
    log('rule', `<b>${NM(c)}</b> 销毁了 ${NM(t)} 身上的 ${tool}`);
    return 'destroy';
  }
  dropBound(t, c.dist);
  return 'drop';
}

/* 攻击后谁露脸：暗袭＝攻击者不因此明置。
   返回「为什么这次没明置」这句话（'' ＝ 要明置）。
   ★ 第 18 轮修的三件事：
   ① **已经明置的人一律返回 ''** —— 他本来就亮着，再说「未因这次攻击明置」
      是假话（用户实测：明置的杀手近身攻击，日志却说他有暗袭）。
   ② **杀手只认手枪**（数据表：「夜间用手枪发动的攻击具有暗袭」）。
      以前写成 `isGun()`，于是夜间端一把狙击步枪／别的枪械也算暗袭 —— 表里没这句。
   ③ ~~补刀单独说一声~~ → **第 19 轮删掉**，见下。
   ★ 第 19 轮（用户 2026-12-12）：「规则里可没说补刀不算攻击。补刀只是一个俗称。
   不存在『补刀』这样一个动作。……暗袭是一个关键词。带有暗袭的攻击让攻击者
   不因为这次攻击而暴露自己。」
   所以「打一个已经倒下的人露不露脸」**没有第二条判据** —— 只看这次攻击本身带不带
   暗袭，和目标还剩多少血无关：
     · 暗置的杀手夜间用手枪 → 有暗袭 → 不露脸（哪怕对方已经躺在地上）
     · 同一个人白天用手枪     → 没有暗袭 → 露脸
   以前这里有一行 `if (wasDown) return '<b>补刀</b>'`，等于凭「目标已倒下」额外发了一次
   暗袭 —— 那条规则是我上一轮凭设计感补的，数据表与用户的理解里都没有它。
   （原本写的是「天然暗袭」，理由写在规则书里；现在一并撤掉。） */
const QUIET_AMBUSH = '<b>暗袭</b>';
function silentWhy(c, t, atk) {
  if (c.revealed) return '';
  /* 第 2-7 轮：监控摄像头（天网／普通一样）正被敌方阵营看着时，该区的敌方暗袭失效。 */
  if (['police', 'mafia'].some(s => s !== c.side && monitorLive(c.dist, s))) return '';
  if (atk.w === '毒针') return QUIET_AMBUSH;
  if (hasRole(c, 'hitman') && curTurn().phase === '夜' && atk.w === '手枪') return QUIET_AMBUSH;
  if (hasRole(c, 'sniper') && curTurn().phase === '夜' && atk.w === '狙击步枪') return QUIET_AMBUSH;
  if (hasItem(c, '消音器') && isGun(atk.w || '') && !isShotgun(atk.w || '')) return QUIET_AMBUSH;
  return '';
}
const silentAttack = (c, t, atk) => !!silentWhy(c, t, atk);

function performRaw(name, p) {
  name = actId(name);                /* 同上 */
  p = p || {};
  const asBonus = !!p.__bonus;       // 第 2-7 轮：搜查附赠三选一走同一条结算，只换预算
  if (S.over) return bad('对局已结束');
  if (!S.act) return bad('先选择一名角色并激活之');
  const c = byId(S.act.id);
  if (!c) return bad('该角色已被淘汰');
  if (asBonus) {
    if (p.__searchBonus && !S.act.searchBonus) return bad('当前没有搜查后的附赠动作');
    if (S.act.bonus && !OVERDRAFT) return bad('本次激活期间已经执行过附赠动作');
  } else if (S.act.action && !OVERDRAFT) return bad('本次激活期间已经执行过动作');
  const ck = check(c, name, p);
  if (!ck.ok) return bad(ck.why);
  snapshot();
  if (S.act) S.act.searchBonus = false;   // 任何行为都会关掉上一次搜查的附赠窗口（撤销可恢复）

  const t0 = (id) => byId(id);
  /* 这一条动作要不要给玩家弹一句短提示（第 18 轮）。形如
     `[文案键, 变量]` 或 `[文案键A, 文案键B, 变量]`（按结果二选一）。 */
  let TOAST = null;

  switch (name) {

    /* ── 攻击 ───────────────────────────────────── */
    case 'attack': {
      const t = t0(p.target);
      const atk = p.atk || { n: '近身攻击', dmg: 1, lth: '低', type: '无类型' };
      if (!t || t.st.dead) return bad('目标不合法');
      /* 射程：范围 0（近身攻击、普通枪械）只及本区；范围 +1 及邻区。
         以前这里写死 `t.dist !== c.dist`，于是「攻击范围 +1」只是效果里的一行散文。 */
      const rng = atk.rng != null ? atk.rng : atkRange(atk.use);
      if (!atkReach(c, rng).includes(t.dist)) {
        return bad(rng ? '不在射程内（这件武器的攻击范围 +' + rng + '，只及同区与邻区）'
                       : '不在射程内（通常情况下仅限同区）');
      }
      if (!seenBy(t, c.side)) return bad('你看不见目标（目标须已明置，或正被己方监视）');
      log('sys', `<b>${NM(c)}</b> 攻击 <b>${NM(t)}</b>（${atk.n}）`);
      if (atk.w) payIllegalUse(c, atk.w);
      const res = damage(t, atk.dmg, atk.type, { ignoreArmor: atk.ignore, lethal: atk.lth, by: c, item: atk.n });
      if (atk.w === '电击枪' && res.real > 0) stun(t, '电击枪');
      if (atk.w === '毒针') {
        t.maxHp = Math.max(1, t.maxHp - 3);
        log('rule', `${NM(t)} 生命上限 −3 → ${t.maxHp}${t.hp > t.maxHp ? '，当前生命值降至 ' + (t.hp = t.maxHp) : ''}`);
        consume(c, '毒针');
      }
      if (atk.consume) consume(c, atk.w);
      // 血债：黑方打关键角色，一次结算 +1（被挡也算）
      if (c.side === 'mafia' && t.tier === '关键角色') blood(1, `对 ${NM(t)} 的伤害事件`);
      /* 露不露脸只看「这次攻击带不带暗袭」（第 19 轮：没有「补刀」这条旁路）。 */
      const whyQuiet = silentWhy(c, t, atk);
      if (whyQuiet) log('sys', `${NM(c)} 未因这次攻击明置（${whyQuiet}）`);
      else reveal(c, '当众动手');
      break;
    }

    /* ── 监视 ───────────────────────────────────── */
    case 'watch': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      /* 淘汰之后不能再被监视（§6.10）。界面上池子里已经没有了，这里再挡一次 ——
         从旧快照点回来、或者连点两下的时候，那一枚可能刚变成尸体。 */
      if (!alive(t)) return bad(`无法监视 ${NM(t)}：目标已被淘汰`);
      if (t.st.jailed) return bad(`无法监视 ${NM(t)}：目标正被囚禁`);
      /* 从旧目标池点回来、或连点两下时，市长可能已经走进市政厅了。 */
      if (sealedFromWatch(t)) return bad('市长只要位于市政厅内，就无法被监视（市政厅具有<b>高级保密</b>特性）');
      c.watch = t.id;
      log('sys', `${NM(c)} 开始监视 ${NM(t)}（此后只要监视不断开，那么后者即使被暗置，也依然对监视者及其所属阵营可见）`);
      break;
    }

    /* ── 反侦查 ─────────────────────────────────── */
    case 'evade': {
      const ws = watchedBy(c);
      if (!ws.length) { log('sys', `${NM(c)} 进行了反侦查：<i>该角色当前并未被监视</i>`); break; }
      ws.forEach(w => {
        w.watch = null;
        if (DIST[w.dist].adj.includes(c.dist) || w.dist === c.dist) w.known = c.dist;
      });
      log('rule', `${NM(c)} 切断了来自 ${ws.map(w => w.name).join('、')} 的监视；监视者同时<b>会得知自己跟丢了</b>该角色`);
      break;
    }

    /* ── 潜藏 ───────────────────────────────────── */
    case 'conceal': {
      hide(c);
      log('sys', `${NM(c)} 潜藏（暗置）`);
      break;
    }

    /* ── 疾行 ───────────────────────────────────── */
    case 'dash': {
      S.act.moves += 1;
      log('sys', `${NM(c)} 进行了疾行：本次激活内，该角色还可移动 ${S.act.moves} 步`);
      break;
    }

    /* ── 救援 ───────────────────────────────────── */
    case 'rescue': {
      /* 「同区的己方被制伏者」＝**自由的人**，不包括关在牢里的 ——
         牢里的同伙要走下面的劫囚那一支。以前这里少了 `!x.st.jailed`，
         于是黑方去救被关进警察局的同伙，走的是这一支：铐子掉了、人还在牢里，
         玩家看到的是「救了个寂寞」（第 20 轮做束具断言时才发现）。 */
      const ally = S.chars.filter(x => x.dist === c.dist && x.st.restraint && x.side === c.side
        && x.id !== c.id && !x.st.jailed);
      /* 第 2-10 轮：被解救者的束具去向由解救者决定（p.dispose: [{id, choice}]）；
         没给就掉地（旧行为），不能回收的束具一律强制销毁。 */
      const choices = {};
      (Array.isArray(p.dispose) ? p.dispose : []).forEach(d => { if (d && d.id) choices[d.id] = d.choice; });
      if (ally.length) {
        ally.forEach(x => { x.st.restraint = false; x.cuffedBy = null; if (x.st.bound) disposeBound(c, x, choices[x.id] || 'drop'); });
        log('rule', `${NM(c)} 解除了针对 ${ally.map(x => NM(x)).join('、')} 的制伏`);
        break;
      }
      // 劫囚
      const cellJail = S.jail.filter(j => j.dist === c.dist && j.by !== c.side && !j.perm);
      if (!cellJail.length) { log('sys', `${NM(c)} 尝试救援，但发现当前地区没有可被救出的角色`); break; }
      const guards = S.chars.filter(x => x.dist === c.dist && x.side !== c.side && alive(x) && !disabled(x));
      if (guards.length) {
        restrain(c, null); c.st.stun = false;
        log('rule', `${NM(c)} 尝试救援但失败了：当前地区有 ${guards.map(g => g.name).join('、')} 在场，他们制伏了 ${NM(c)} 并将其囚禁于当前地区`);
      } else {
        cellJail.forEach(j => {
          const v = byId(j.id);
          v.st.jailed = false; v.st.restraint = false; v.jailDist = null;
          /* 开铐：同样由解救者决定束具去向（§9.7，第 2-10 轮）；不能回收则强制销毁。 */
          if (v.st.bound) disposeBound(c, v, choices[v.id] || 'drop');
          S.jail = S.jail.filter(x => x !== j);
          const N = j.n || tierN(v.tier);
          if (j.by === 'police') opinion(-(N + 1), `${NM(v)} 被救走（−N−1）`);
          else opinion(N - 1, `${NM(v)} 被救走了（警方因该角色被囚禁而失去的支持度被有损地退还了，损失量为 1）`);
          log('rule', `<b>${NM(v)}</b> 获救，落在 ${c.dist}`);
        });
      }
      break;
    }

    /* ── 携带 ───────────────────────────────────── */
    case 'carry': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      if (S.chars.some(x => x.st.carriedBy === c.id)) return bad('当前正携带着一名角色，无法再携带另一角色');
      if (c.st.carriedBy) return bad('被携带时不能进行携带');
      /* 提押：把已经在牢里的人重新扛起来（v1.5.8）。
         判据在 check('carry') 里 —— 只有**看守方**扛得动自己的囚犯。 */
      if (t.st.jailed) takeFromCell(t, c);
      /* 第 2-7 轮：正携带别人的 B 被携带时，B 身上的人自动脱离（不能套娃）。 */
      S.chars.filter(x => x.st.carriedBy === t.id).forEach(x => {
        x.st.carriedBy = null;
        x.dist = t.dist;
        log('sys', `<b>${NM(x)}</b> 从 <b>${NM(t)}</b> 身上自动脱离（${NM(t)} 被携带）`);
      });
      t.st.carriedBy = c.id;
      t.dist = c.dist;
      /* 明暗性跟随携带者；被携带不再给失能，所以不再 breakWatch(t)。 */
      syncCarried(c);
      log('sys', `<b>${NM(c)}</b> 携带 <b>${NM(t)}</b>`);
      break;
    }

    /* ── 演讲 ───────────────────────────────────── */
    case 'speech': {
      // 任何警察、任何地方都是 base；市长无条件额外 +1（第 2-7 轮：不再受摄像头影响）
      const mayor = hasRole(c, 'mayor');
      const gain = C.speech.base + (mayor ? (C.speech.mayorBonus || 0) : 0);
      useCap(c.dist, 'police', C.speech.costCapacity);
      opinion(gain, `演讲 @${c.dist}${mayor ? '（市长特性：支持度额外 +1）' : ''}`);
      reveal(c, '演讲');
      c.st.protected = true;
      /* 演讲那份的到期点是「天结束」。如果这人身上已经有一份更长的「戒备」，
         不要让演讲把它改写成较短的——两句话都成立时，取更晚的那个。 */
      if (c.st.protSrc !== 'alert') c.st.protSrc = 'speech';
      S.speechToday += 1;
      log('rule', `${NM(c)}「受保护」直到当天结束（期间每次受到的伤害 –${C.protected.reduction}，毒素伤害除外）`);
      break;
    }

    /* ── 搜查 ───────────────────────────────────── */
    case 'search': {
      const here = S.chars.filter(x => x.dist === c.dist && x.side !== c.side && alive(x) && !disabled(x));
      if (!here.length) {
        if (c.side === 'police') checkHideout(c.dist);
        /* 白搜一趟不必明置自己：**刑警的特性**，或持有旧被动物品「警官证」
           （原名搜查令，v1.5.18 改名；旧数据表里它是「搜查令」，名字由导出脚本带成常量）。
           两句话是同一个意思（「搜查时若未搜出敌人，则不会明置」）。 */
        const quiet = hasRole(c, 'detective') || hasItem(c, QUIETPASS);
        if (quiet) log('sys', `<b>${NM(c)}</b> 搜查了 ${c.dist}：<i>未发现任何黑方角色</i>（未搜出敌人，不必明置自己）`);
        else { reveal(c, '搜查'); log('sys', `<b>${NM(c)}</b> 搜查了 ${c.dist}：<i>未发现任何黑方角色</i>，只有他自己被明置了`); }
        S.act.searchBonus = true;      // 第 2-7 轮：搜空也开放三选一
        break;
      }
      reveal(c, '搜查');
      if (c.side === 'police') checkHideout(c.dist);
      /* 假证件在这里生效：**暗置的黑方**被**警方**搜查时，自动消耗一张，
         这次搜查搜不出他。已明置的人不烧证件（反正已经被看见了），
         黑方搜查黑方也不烧（同伙递过来的假证没理由拿来自证清白）。 */
      const caught = here.filter(x => !fakeIdBlocks(x, c));
      S.act.searchBonus = true;        // 第 2-7 轮：无论搜出与否都开放三个附赠选项
      if (!caught.length) {
        log('rule', `已搜查 ${c.dist}：<i>未搜出任何黑方角色</i>`);
        break;
      }
      caught.forEach(x => reveal(x, '被搜出'));
      S.act.searchPool = caught.map(x => x.id);
      log('rule', `搜出了 ${caught.map(x => NM(x)).join('、')}；可以立即用<b>附赠动作</b>执行「攻击」「制伏」「安装监控」之一`);
      break;
    }

    /* ── 安装监控 ─────────────────────────────────── */
    case 'setmonitor': {
      if (curTurn().phase !== '昼') return bad('只能在昼间安装监控摄像头');
      if (camAt(c.dist)) return bad(`${c.dist} 已经有监控摄像头了`);
      const free = !!S.freeMonitor;
      if (free) S.freeMonitor = false;
      else opinion(C.control['摄像'], `安装摄像头 @${c.dist}`);
      S.monitors.push({ id: 'mon' + (S.monitors.length + 1), dist: c.dist, alive: true });
      log('rule', `已在 ${c.dist} 安装了监控摄像头${free ? '　<i>，本次不扣减警方支持度</i>' : ''}（本区或警察局有未失能警方时，该画面可被访问）`);
      break;
    }

    /* ── 戒备 ───────────────────────────────────── */
    case 'alert': {
      c.st.protected = true;
      c.st.protSrc = 'alert';
      c.st.protUntil = S.turn + 4;      // 4 个回合＝一天；下一天同一回合开始时到期
      log('rule', `<b>${NM(c)}</b> 开始进行戒备：自己「受保护」直至下一天的同一回合开始（期间每次受到的伤害 –${C.protected.reduction}，毒素伤害除外）`);
      break;
    }

    /* ── 恐吓 ───────────────────────────────────── */
    case 'intimidate': {
      const heavy = !!p.heavy;
      const need = heavy ? C.intimidate.heavy.capacity : C.intimidate.light.capacity;
      if (capLeft(c.dist) < need) return bad('本区的剩余舆论容量不足');
      useCap(c.dist, 'mafia', need);
      opinion(heavy ? C.intimidate.heavy.opinion : C.intimidate.light.opinion,
        `${heavy ? '重度恐吓' : '轻度恐吓'} @${c.dist}（占据 ${need} 格舆论容量）`);
      S.yellUsed[c.dist] = true;
      S.chars.filter(x => x.dist === c.dist && x.side === 'mafia')
        .forEach(x => reveal(x, '恐吓'));
      break;
    }

    /* ── 破坏监控 ───────────────────────────────── */
    case 'sabotage': {
      const cam = camAt(c.dist);
      if (!cam) return bad('本区没有监控摄像头');
      if (cam.kind === 'sky') return bad('天网摄像头无法被拆毁');
      const mon = S.monitors.find(x => x.id === cam.id);
      if (mon) mon.alive = false;
      log('rule', `<b>${NM(c)}</b> 拆毁了位于 ${c.dist} 的摄像头`);
      reveal(c, '破坏监控');
      break;
    }

    /* ── 制伏 ───────────────────────────────────── */
    case 'subdue': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      const tools = bindsOf(c);
      if (!tools.length) {
        const hasBind = (c.held || []).concat(c.equip || []).some(h => isBind(h.name));
        return bad(hasBind ? MSG_BIND_POLICE_ONLY : '需要一件束具');
      }
      const tool = tools.indexOf(p.tool) >= 0 ? p.tool : tools[0];
      payIllegalUse(c, tool);
      consume(c, tool);
      restrain(t, c.id, tool);
      log('rule', `<b>${NM(c)}</b> 用 ${tool} 制伏了 <b>${NM(t)}</b>`);
      break;
    }

    /* ── 谈判 ───────────────────────────────────── */
    case 'negotiate': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      if (!t.revealed) return bad('目标必须已明置');
      /* 先明置自己，再铐人 —— 这一步是这条能力的代价（他 3 血、没武器）。
         顺序有讲究：万一目标在结算里溜了，谈判专家也已经暴露了。 */
      reveal(c, '谈判');
      restrain(t, c.id, null);          // 谈判不用束具：他的「铐」是一句话
      reveal(t, '被谈下');
      log('rule', `<b>${NM(c)}</b> 进行谈判：明置自己，令 <b>${NM(t)}</b> 屈服（被制伏，留在 ${t.dist}）`);
      break;
    }

    /* ── 治疗 ───────────────────────────────────── */
    case 'treat': {
      const t = t0(p.target);
      const kit = p.kit || '治疗针';
      if (!t) return bad('无合法目标');
      const d = def(kit);
      /* 物品效果栏是唯一真源：写「恢复 N 点」就回 N 点，写「恢复全部」就回满
         （＝回目标此刻的生命值上限）。改数据表就能加强治疗针，不用碰代码。 */
      const m = d['效果'].match(/恢复\s*(\d+)\s*点/);
      const amt = /恢复\s*(全部|所有)/.test(d['效果']) ? FULL : (m ? parseInt(m[1], 10) : 1);
      const h = healTo(t, amt);
      if (h.after > 0 && (t.st.down || t.st.dying)) { wake(t); log('sys', `${NM(t)} 脱离了昏迷／濒死`); }
      log('sys', `<b>${NM(c)}</b> 用 ${kit} 治疗了 ${NM(t)}：${h.before} → ${h.after} 生命值${d['效果'].includes('消耗') ? '（物品已被消耗）' : ''}`);
      if (d['效果'].includes('消耗')) consume(c, kit);
      break;
    }

    /* ── 急救 ───────────────────────────────────── */
    case 'firstaid': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      if (t.st.dying) { t.st.dying = false; t.st.dyingN = 0; }
      log('rule', `<b>${NM(c)}</b> 对 ${NM(t)} 进行了急救，终止了该角色的濒死状态<i>（该角色未恢复生命值，仍处于昏迷）</i>`);
      break;
    }

    /* ── 狙击 ───────────────────────────────────── */
    case 'snipe': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      if (!watchSetOf(c).has(t.id)) return bad('必须<b>亲自</b>监视着目标，才能对其进行狙击');
      /* 第 11 轮 R135：除了「正被自己监视」，还得在**攻击范围**内。
         以前只校验 watch，于是「监视住了邻区的人 → 他再走两区 → 照样一枪」，
         等于狙击枪能跨两个区开枪。范围取自数据表那句 `**攻击范围 +1**`。 */
      const snipeUse = (ITEMS['狙击步枪'] || []).find(u => u['用法'] === '狙击');
      if (!atkReach(c, atkRange(snipeUse)).includes(t.dist)) {
        return bad('目标位于攻击范围之外，无法狙击');
      }
      /* 数值也从数据表来（第 12 轮 R142）：伤害值、伤害类型、是否无视防具、致命性。
         以前这四样在这里写死 —— 数值是对的，但改表不会生效，和「攻击范围」是同一类隐患。
         表里要是一时找不到那一行，退回原来的 4／枪弹／无视／高，不让它变成 0 伤。 */
      const eff = (snipeUse && snipeUse['效果']) || '';
      const dmg = parseInt((eff.match(/(\d+)\s*点/) || [])[1] || 4, 10);
      const dtype = (snipeUse && snipeUse['伤害类型']) || '枪弹';
      const pierce = !eff || /无视防具/.test(eff);
      const lth = eff ? lethalOf(eff) : '高';
      log('sys', `<b>${NM(c)}</b> 狙击了 <b>${NM(t)}</b>（造成 ${dmg} 点${dtype}伤害${pierce ? '，无视防具' : ''}）`);
      payIllegalUse(c, '狙击步枪');
      const res = damage(t, dmg, dtype, { ignoreArmor: pierce, lethal: lth, by: c, item: '狙击步枪' });
      if (c.side === 'mafia' && t.tier === '关键角色') blood(1, `对 ${NM(t)} 的伤害事件`);
      const whyQuietS = silentWhy(c, t, { w: '狙击步枪' });
      if (whyQuietS) log('sys', `${NM(c)} 未因这次攻击明置（${whyQuietS}）`);
      else reveal(c, '当众开枪');
      break;
    }

    /* ── 自爆（不是攻击：不取目标、不查明置、防具不挡） ── */
    case 'selfdestruct': {
      log('rule', `<b>${NM(c)}</b> 引爆了炸药：自己当场死亡，本区所有其他角色（无论敌我）均受到 ${C.explosive.damage} 点爆炸伤害`);
      const victims = S.chars.filter(x => x.dist === c.dist && x.id !== c.id && alive(x));
      victims.forEach(v => {
        const res = damage(v, C.explosive.damage, '爆炸', { lethal: C.explosive.lethal, noCarrierSave: true, by: c, item: '炸药', explosive: true });
        /* 爆炸也是「一次伤害事件」：黑方炸到关键角色照样 +1 血债（被挡也算）。
           以前只有 attack/snipe 两个 case 计，自爆漏了 —— 实测里市长吃 3 点爆炸却不动血债。 */
        if (c.side === 'mafia' && v.tier === '关键角色') blood(1, `对 ${NM(v)} 的伤害事件（爆炸）`);
      });
      /* E2（v1.6.4）：自爆还炸到了「不是棋子的人」。
         这一条不数尸体 —— 平民没有棋子，数不出来。数的是**这个区还剩多少空舆论容量**：
         那是「还有多少人愿意听」，也就是街上还有多少人。
         max(1, …)：哪怕在最空的区自爆，也不该比炸毁一栋楼（+2）更干净；
         反过来，在满区自爆会一次推 4–5 格血债 —— 这个代价是故意的，
         它让「恐怖分子站哪儿」变成一次真正的选择，而不是「随便找个人多的地方」。 */
      if (c.side === 'mafia') {
        const emptyCap = capLeft(c.dist);
        const n = Math.max(1, emptyCap);
        blood(n, `自爆波及到了 ${c.dist} 的平民（该区还剩 ${emptyCap} 格空舆论容量，血债额外增长了 ${n} 格）`);
      }
      consume(c, '炸药');
      kill(c, '引爆了炸药，自爆身亡', c.side, { selfdestruct: true });
      break;
    }

    /* ── 炸毁 ───────────────────────────────────── */
    case 'demolish': {
      const b = p.building;
      if (!b) return bad('此处没有能被炸毁的建筑（特殊建筑无法被炸毁）');
      (S.buildingsDown[c.dist] = S.buildingsDown[c.dist] || []).push(b);
      consume(c, '炸药');
      log('rule', `<b>${NM(c)}</b> 炸毁了位于 ${c.dist} 的 <b>${b}</b>；该建筑在本局游戏内失效`);
      if (b === '报社') { S.capsDead[c.dist] += 1; log('sys', `${c.dist} 失去了 1 个舆论容量`); }
      blood(2, `炸毁建筑 ${b}`);
      reveal(c, '爆炸');
      break;
    }

    /* ── 装备／卸下 ─────────────────────────────── */
    case 'equip': {
      const t = t0(p.target) || c;
      if (p.mode === 'unequip') {
        const e = t.equip.find(x => x.name === p.item);
        if (!e) return bad('该角色未持有此物品');
        if (heldCount(c) >= C.itemsHeldMax) return bad('一名角色至多只能持有 3 件物品（一次性物品不计入此限制）');
        t.equip = t.equip.filter(x => x !== e);
        c.held.push({ name: e.name });
        log('sys', `${NM(c)} 取下了 ${NM(t)} 身上的 ${e.name}`);
      } else {
        const i = c.held.findIndex(x => x.name === p.item);
        if (i < 0) return bad('该角色未持有此物品');
        const sl = slotOf(p.item);
        if (!sl) return bad('此物品对应的装备部位不存在');
        if (t.equip.some(x => x.slot === sl)) return bad('该部位已有装备');
        c.held.splice(i, 1);
        t.equip.push({ name: p.item, dur: armorDur(p.item), slot: sl });
        log('sys', `${NM(c)} 把 ${p.item} 装备到了 ${NM(t)} 的${sl === 'armor' ? '护甲' : '头盔'}栏`);
      }
      break;
    }

    /* ── 建筑用法 ───────────────────────────────── */
    case 'buy': {
      const pool = p.stack === 'black' ? S.market.black : S.market.public;
      const i = pool.indexOf(p.item);
      if (i < 0) return bad('此处没有物品');
      if (c.side !== 'mafia' && p.stack === 'black') return bad('警方只能访问公开市场');
      if (p.stack === 'black' && !S.blackMarketOpen) return bad('黑市每局只能被访问一次');
      /* 黑市只在夜里开张（v1.5.1）：白天人多眼杂，非法交易越少人看见越好。
         公开市场不受影响 —— 那是合法的。 */
      if (p.stack === 'black' && curTurn().phase !== '夜') return bad('只能在夜间访问黑市');
      /* 只有**非一次性**物品占 3 件上限（§6.9.2）。一次性物品买了就揣走，
         这既是规则书那句话，也是假证件「一张纸不占地方」的依据。 */
      if (!isOnceItem(p.item)) {
        if (heldCount(c) >= C.itemsHeldMax) return bad('一名角色至多只能持有 3 件物品（一次性物品不计入此限制）');
      }
      pool.splice(i, 1);
      c.held.push({ name: p.item });
      if (p.stack === 'black') { S.blackMarketOpen = false; log('rule', '黑市已关闭（黑市每局只能被访问一次）'); }
      log('sys', `${NM(c)} 在 ${c.dist} 采购：<b>${p.item}</b>`);
      break;
    }
    case 'inquire': {
      const k = p.district;
      /* 2026-12-09 用户改口径（数据表「建筑」页·酒馆）：打听报的是
         **暗置且未失能**的敌方角色，不是「所有敌方角色」。
         为什么：暗置才是「他还藏在暗处、你不知道他在」的那部分；
         明置的人本来就在脸上，失能的人打不了也跑不了。报总数会让
         「打听」变成一次廉价的人数普查，而不是一次情报判断。 */
      const n = S.chars.filter(x => x.dist === k && alive(x) && !x.revealed
        && !disabled(x) && x.side !== c.side && x.side !== 'neutral').length;
      log('rule', `打听了 ${k} 的情况：该地区当前有 <b>${n} 名暗置且未失能的敌人</b>`);
      /* 第 18 轮：日志栏是临时的，玩家真正会看的是那一闪而过的提示条。
         引擎只把**数值**递出去（地区名与人数），句子由界面按 `inq.say` 拼 ——
         同一句话不在这里再写一份。 */
      TOAST = ['inq.say', { k, n }];
      break;
    }
    case 'lookup': {
      const k = p.district;
      S.yellUsed['查_' + c.dist] = true;
      const zone = [k].concat(DIST[k].adj);
      const hit = S.chars.some(x => zone.includes(x.dist) && alive(x) && x.tier === '关键角色' && x.side !== c.side);
      log('rule', `通过 ${c.dist} 的邮局查询了地址：${k} 及其邻区内 <b>${hit ? '有' : '没有'}</b> 敌方关键角色`);
      TOAST = [hit ? 'lookup.say.hit' : 'lookup.say.none', { k }];
      break;
    }
    case 'report': {
      const t = t0(p.target);
      if (!t) return bad('无合法目标');
      if (t.side === c.side || !alive(t) || !seenBy(t, c.side)) return bad('目标必须是对你可见的敌方角色');
      reveal(t, '记者报道');
      const atPaper = BLDG_AT(c.dist).filter(b => !isDown(c.dist, b)).includes('报社');
      if (!atPaper) reveal(c, '不在报社内');
      log('rule', `<b>${NM(c)}</b> 进行了报道，明置了 ${NM(t)} ${atPaper ? '（记者在报社，故未被明置）' : '；记者自身同时也已被明置'}`);
      break;
    }
    default: return bad('未实装的动作：' + name);
  }

  if (asBonus) S.act.bonus = true;
  else S.act.action = true;
  return { ok: true, toast: TOAST };
}


/* ─────────────────────── 窝点 ─────────────────────── */
/* 窝点是黑方密选区，对警方不可见（地图上不画）。
   警方把这一区搜干净，就算「抄到」了 —— 抄到之后它就是一张明牌。 */
function checkHideout(k) {
  if (S.hideoutFound || k !== S.hideout) return false;
  S.hideoutFound = true;
  log('rule', `警方发现了黑方的窝点：窝点位于 ${k}`);
  return true;
}

/* ─────────────────────── 囚禁 ─────────────────────── */
function tierN(tier) {
  if (tier === '关键角色') return C.imprison['关键'];
  if (tier === '高级角色') return C.imprison['高级'];
  return C.imprison['普通'];
}
/* 第 2-3 轮：囚入**监狱**（永久／淘汰）的支持度收益翻倍（普通 2 · 高级 4 · 关键 10）。
   警察局（临时）与黑方窝点仍按 tierN（1 / 2 / 5）。 */
function prisonN(tier) {
  if (tier === '关键角色') return C.imprisonPrison['关键'];
  if (tier === '高级角色') return C.imprisonPrison['高级'];
  return C.imprisonPrison['普通'];
}

/* 敌方囚禁地点：黑方→警察局/监狱，警方→窝点（实测问题 10）。
   返回 {by, perm, bld}：by＝这一方能不能关人，perm＝监狱（永久，被淘汰），
   bld＝那颗按钮上要写的楼名（囚入警察局／监狱／窝点）。楼被炸不算。 */
function jailAt(victim, k) {
  const blds = BLDG_AT(k).filter(b => !isDown(k, b));
  if (victim.side === 'mafia') {
    if (blds.includes('监狱')) return { by: 'police', perm: true, bld: '监狱' };
    if (blds.includes('警察局')) return { by: 'police', perm: false, bld: '警察局' };
  }
  if (victim.side === 'police' && k === S.hideout) return { by: 'mafia', perm: false, bld: '窝点' };
  return null;
}

/* 这个人现在能不能被**这个搬运者**关进本区的牢里（v1.5.8）。
   返回 null 或 { by, perm, bld } —— 界面拿它决定「囚入｛建筑｝」那颗按钮出不出现，
   引擎拿它在「放下」那一刻执行。判据只有三条：
     ① 目标还没被关、也没被淘汰
     ② 目标处在失能状态（被扛着本身就等于失能，见 disabled()）
     ③ 本区有一处**属于搬运者阵营**的囚禁地
   第③条是新加的：以前不分阵营，于是黑方把同伙扛进车站（警察局）也会把他关起来。
   自动囚禁取消之后，「关不关」变成放下时的一次选择 —— 黑方扛着同伙进警察局
   只是路过，不会有人替他把同伙铐进看守所。 */
function jailOption(carrier, victim) {
  if (!carrier || !victim) return null;
  if (victim.st.jailed || victim.st.dead) return null;
  if (!disabled(victim)) return null;
  const at = jailAt(victim, carrier.dist);
  if (!at || at.by !== carrier.side) return null;
  return at;
}

function imprison(victim, k, place) {
  const by = place.by, perm = place.perm;

  const N = (by === 'police' && perm) ? prisonN(victim.tier) : tierN(victim.tier);
  victim.st.jailed = true; victim.st.restraint = true;
  victim.st.carriedBy = null; victim.jailDist = k;
  victim.jailN = N; victim.jailer = by;
  S.jail.push({ id: victim.id, by, dist: k, perm, n: N });
  /* 进了牢里就不再看得见、也不再盯人：两条监视边一起断。 */
  if (victim.watch) victim.watch = null;
  S.chars.forEach(x => {
    if (x.watch === victim.id) { x.watch = null; log('sys', `${NM(x)} 跟丢了目标（对方已被囚禁）`); }
  });
  /* 物品留在牢外：掉在囚禁地那一片地上，谁都能来捡（§6.9.7）。
     ★ 第 20 轮（用户第 7 轮 R97 第 1 条）**束具有一个例外**：
       被囚禁在**非监狱**的地点（警察局／窝点）只是羁押，人还在场上、还铐着，
       那副铐子物理上仍在他身上 —— 它不能飞到地上。
       只有**淘汰**（死亡，或关进监狱）才把所有东西一起清掉，
       所以 dropBound 挪到了下面 perm 那一段。 */
  if (perm) dropBound(victim, k);
  victim.equip.forEach(e => e.dur = 0);
  const prisonDrop = victim.equip.map(e => e.name).concat(victim.held.map(h => h.name));
  victim.equip = []; victim.held = [];
  if (prisonDrop.length) {
    S.ground = S.ground || [];
    prisonDrop.forEach(n => S.ground.push({ dist: k, name: n }));
    log('sys', `${prisonDrop.join('、')} 掉落在了 ${k}（可被任何人拾取）`);
  }
  if (by === 'police') {
    wake(victim, amountOf(FULL, victim));               // 只有警察局治人：回满（＝上限），两条表一起清
    opinion(N, `囚禁 ${NM(victim)}·${victim.tier} @${k}`);
  } else {
    opinion(-N, `囚禁 ${NM(victim)}·${victim.tier} @窝点`);
    blood(C.bloodDebt.imprisonPoliceAtHideout, `警方角色被关进窝点`);
  }
  log('rule', `<b>${NM(victim)}</b> 被囚禁在了 ${k}${perm ? '（被淘汰）' : ''}${by === 'police' ? '，其生命值恢复至满' : '，其生命值不变'}`);
  /* 监狱是**永久**囚禁 —— 那已经不是「一种状态」，是淘汰（§6.10）。
     所以它走和死亡同一个出口：明置、清状态、断开携带与监视。
     只留 st.jailed / jailer / jailDist 三个字段给地图画那道红栏杆 ——
     「他在监狱里」这件事本身要看得见，而「他还在场上」不必。 */
  if (perm) {
    /* 淘汰＝所有东西都掉：铐子也在其中（R97 第 3 条）。
       非 perm 的上面已经跳过这一步 —— 羁押中的铐子留在他身上（第 1 条）。 */
    dropBound(victim, k);
    victim.st.dead = true;
    outOfPlay(victim, '入狱');
  }
  if (perm && hasRole(victim, 'godfather')) end('警方', '教父入狱');
}


/* ─────────────────────── 附赠动作 ─────────────────────── */
/* 「经手物品」拆成了三件事（v1.3.1）：递交 / 拿取 / 销毁。
   拆的理由不是规则变了，是界面表达不了：一个入口同时管「从谁那儿拿、给谁、扔掉」，
   一次还只能挑一件，第四种组合就得再加一层菜单。拆开之后每个入口只有一种问句。
   三件都仍然是「一次激活只能用一次附赠动作」——拆的是入口，不是预算。

   v1.6.17 再拆一次：**「丢在地上」从递交里分出去，成了自由行为**（见下面 freeRaw）。
   第四种组合就是它 —— 「给谁」和「扔在哪」本来是两件事，挤在一个入口里
   的结果是界面上必须画一条指向地面的箭头，而那条箭头永远是最乱的一根线。 */
const canHandTo = (c, t) => t.dist === c.dist && !t.st.carriedBy && (t.side === c.side || disabled(t) || !!t.st.jailed);
/* 递交和拿取的门槛不一样：给东西得对方接得住（醒着的自己人），
   拿东西是掏（自己人，或已经动不了的人）。这两句不对称，是故意的。 */
const canGiveTo = (c, t) => t.id !== c.id && t.dist === c.dist && t.side === c.side && !disabled(t) && !t.st.jailed && !t.st.carriedBy;

/* 第 2-7 轮：旧的「搜查后追击」停用（保留定义与实现，开关关着 —— 「能禁用就不删」）。 */
const SEARCH_CHASE_ENABLED = false;
const visibleEnemyHere = (c) => S.chars.some(t => t.dist === c.dist && t.side !== c.side
  && alive(t) && !t.st.jailed && seenBy(t, c.side));
const visibleDownedEnemyHere = (c) => S.chars.some(t => t.dist === c.dist && t.side !== c.side
  && alive(t) && disabled(t) && !t.st.restraint && seenBy(t, c.side)
  && !(t.st.carriedBy && ((byId(t.st.carriedBy) || {}).side === t.side)));

function bonusSources(c) {
  S.ground = S.ground || [];
  const here = S.ground.filter(g => g.dist === c.dist);
  const lootable = S.chars.some(t => t.id !== c.id && canHandTo(c, t) && t.held.length);
  const out = [
    { id: 'giveitem', name: '递交物品', s: '交给同区盟友',
      ok: c.held.length > 0, why: '未持有任何物品' },
    { id: 'takeitem', name: '拿取物品', s: '从盟友处或地上拿',
      ok: here.length > 0 || lootable, why: '此处无可拿物品' },
    { id: 'destroyitem', name: '销毁物品', s: '永久销毁',
      ok: c.held.length > 0 || here.length > 0, why: '没有可销毁的物品' },
  ];
  if (hasRole(c, 'paramedic')) out.push({ id: 'firstaid-bonusaction', name: '快速急救', s: '可用附赠动作急救' });
  /* 第 2-9 轮：建筑给的附赠动作（采购／打听／就医）。只在建筑未被摧毁、且人站在那个区时出现。 */
  const bHere = BLDG_AT(c.dist).filter(b => !isDown(c.dist, b));
  if (bHere.includes('市场')) out.push({ id: 'buy', name: '采购', s: '从市场拿一件物品', ok: true });
  if (bHere.includes('酒馆')) out.push({ id: 'inquire', name: '打听', s: '问一个地区有几名敌人', ok: true });
  if (bHere.includes('医院')) out.push({ id: 'hospitalheal', name: '就医', s: '恢复 1 点生命值', ok: true });
  if (hasRole(c, 'kidnapper')) {
    const has = c.held.some(h => isBind(h.name) && canUseBind(c, h.name));
    out.push({ id: 'userope', name: '使用绳索', s: has ? '制伏同区失能敌人' : '没有绳索了',
      ok: has, why: '没有绳索了' });
  }
  /* 第 2-7 轮：搜查后的「立即三选一」——窗口由引擎的 S.act.searchBonus 开关，
     下一步行为之后自动收回。三项都走和正常动作相同的检查/结算（见 bonusRaw）。 */
  if (c.id === (S.act && S.act.id) && S.act.searchBonus) {
    const tools = bindsOf(c);
    const mk = check(c, 'setmonitor');
    out.push({ id: 'afterattack', name: '搜查后攻击', s: '用附赠动作攻击',
      ok: visibleEnemyHere(c), why: '本区没有可见的敌人' });
    out.push({ id: 'aftersubdue', name: '搜查后制伏', s: '用附赠动作制伏',
      ok: !!tools.length && visibleDownedEnemyHere(c),
      why: tools.length ? '本区没有可见的已失能敌人' : '需要一件束具' });
    out.push({ id: 'aftersetmonitor', name: '搜查后安装监控', s: '用附赠动作安装监控',
      ok: mk.ok, why: mk.why || '' });
  }
  /* 人走光了就不再列这颗按钮 —— 留着它只会让人点进去看一句「没有目标」。
     （第 2-7 轮起停用：SEARCH_CHASE_ENABLED=false；定义与实现保留。） */
  if (SEARCH_CHASE_ENABLED && c.id === (S.act && S.act.id) && chaseTargets(c).length)
    out.push({ id: 'chase', name: '搜查后追击', s: '攻击或制伏' });
  return out;
}

/* 搜查后追击的**合法目标**（第 2-2 轮实测）。
   用户的原话：搜出两个人（其中一个是教父），教父发动能力转移走了，
   点「搜查后追击」却还写着「2 个合法目标」。
   真因：界面直接拿 `S.act.searchPool` 用，而那份名单是**搜的那一刻**拍的照 ——
   之后谁走了、谁死了，它都不会自己变。
   现在只有两条判据（引擎管得了的两条）：**还活着、还在同一个区**。
   「看不看得见」是玩家视角的事，由界面在 `visOf()` 那一层补 —— 引擎不替谁隐瞒。 */
function chaseTargets(c) {
  const ids = (S.act && S.act.searchPool) || [];
  return ids.map(byId).filter(t => t && c && t.id !== c.id && alive(t) && t.dist === c.dist);
}

/* ─────────────────────── 自由行为（v1.6.17） ───────────────────────
   「自由行为」＝不花动作、不花附赠动作、也不占移动的举手之劳。
   现在有两件，都很符合直觉：

     · **丢弃物品** —— 把手上的东西随手扔在当前区的地上（谁都能捡）。
       以前它挤在「递交物品」里，于是「把物品丢在地上的线」必须画出来；
       那条线要同时避开棋子、区名和抽屉，怎么画都乱。
       更要紧的是：把一件东西**给别人**和把一件东西**扔掉**本来就不是一件事 ——
       前者要对方接得住，后者不需要任何人配合。拆开之后两个入口都只有一个问句。

     · **放下携带者** —— 本来就免费（§9.4），只是以前长在名片里，
       和「激活／休养」那两个花预算的按钮挨着，读起来像是要花什么。
       挪进这一栏之后，「花预算的」和「不花的」在视觉上分开了。

   预算：**都不占**。所以这里不写 `S.act.bonus = true`，也不做 `S.act` 存在性检查 ——
   问题只是「是谁在做」，而那个「谁」在界面上永远是刚刚被点开的那个人。 */
function freeSources(c) {
  const out = [
    { id: 'dropitem', name: '丢弃物品', s: '放在地上，谁都能捡',
      ok: c.held.length > 0, why: '未持有任何物品' },
  ];
  const onMe = S.chars.filter(x => x.st.carriedBy === c.id);
  if (onMe.length) {
    /* 「放下」不标注「免费」：这一栏的抬头就写着「自由行为」，
       再补一遍「不消耗动作」等于把同一句话说两次。 */
    /* 「放下」只写**全名**，不写「马仔A（仔A）」那种全名＋简称（第 9 轮）。
       这一栏的按钮本来就窄，一件事写成两截读起来像两个人；
       日志里加简称是为了在一大段话里区分同名的，这里一次只有一个人。 */
    /* 带上 A／B（第 22 轮）：同一方有两个「巡警」时，按钮上只写「放下 巡警」分不出是谁。
       这里**不补阵营** —— 它长在激活面板里，面板本来按阵营分开，缺的只是字母。
       （`待办/下一步.md` 里那张验收表第 3 条：功能栏只需要区分 ABCD。） */
    out.push({ id: 'putdown', name: '放下 ' + onMe.map(x => x.name + (tagLetter(x) ? ' ' + tagLetter(x) : '')).join('、'), s: '放在当前地区' });
    const at = jailOption(c, onMe[0]);          // 一次只扛得动一个人（和名片里同一句）
    if (at) out.push({ id: 'jail', name: '囚入' + at.bld,
      s: at.perm ? '进监狱＝淘汰出局' : '关进' + at.bld });
  }
  return out;
}

function bonusRaw(id, p) {
  p = p || {};
  if (!S.act) return bad('先选择一名角色并激活之');
  if (S.act.bonus && !OVERDRAFT) return bad('本次激活期间已经执行过附赠动作');
  const c = byId(S.act.id);
  S.ground = S.ground || [];
  /* 下标会被前面删掉的那件带歪 —— 先把「是哪一件」解析出来（拿引用，不拿下标），
     最后按引用去找位置。这样一次勾五件也不会只删对前两件。 */
  const resolve = (picks, allow) => {
    const out = [];
    (picks || []).forEach(pk => {
      if (!pk) return;
      if (pk.k === 'ground') {
        if (!allow.ground) return;
        const g = S.ground[pk.i];
        if (!g || g.dist !== c.dist || out.some(x => x.ref === g)) return;
        out.push({ from: 'ground', ref: g, name: g.name, pk });
      } else if (pk.k === 'held') {
        if (!allow.held) return;
        const it = c.held[pk.i];
        if (!it) return;
        out.push({ from: 'held', ref: it, name: it.name, pk });
      } else {
        const t = byId(pk.id);
        if (!allow.char || !t || !canHandTo(c, t)) return;
        const it = t.held[pk.i];
        if (!it || out.some(x => x.ref === it)) return;
        out.push({ from: 'char', who: t, ref: it, name: it.name, pk });
      }
    });
    return out;
  };
  const dropRefs = (got) => got.forEach(g => {
    if (g.from === 'ground') S.ground.splice(S.ground.indexOf(g.ref), 1);
    else if (g.from === 'held') c.held.splice(c.held.indexOf(g.ref), 1);
    else g.who.held.splice(g.who.held.indexOf(g.ref), 1);
  });

  switch (id) {
    /* ── 递交：只能交给人（v1.6.17） ─────────────────────── */
    case 'giveitem': {
      /* 两种入口：`picks` 带下标（界面用，能区分两根同名的治疗针），
         `items` 带名字（旧调用与测试用）。解析出的都是**物品对象**，
         下面一律按引用处理 —— 按下标删会随前面删掉的件数一起错位。
         v1.6.8 起「去向跟着每一件走」（`pk.to`）：一件给甲、一件给乙，
         在同一个附赠动作里完成 —— 这一条还留着。
         **v1.6.17 起不再接受「丢在地上」**：那是自由行为（freeRaw 的 dropitem），
         一个不要任何人配合的动作，不该和「交给谁」挤在同一个预算里。 */
      let moves;
      if (p.picks) {
        const got = resolve(p.picks, { held: true });
        if (!got.length) return bad('未持有所选物品');
        moves = got.map(g => ({
          ref: g.ref, name: g.name,
          to: (g.pk && g.pk.to !== undefined) ? g.pk.to : (p.target || null),
        }));
      } else {
        const names = (p.items || []).filter(Boolean);
        if (!names.length) return bad('未选择任何物品');
        moves = [];
        names.forEach(n => {
          const it = c.held.find(x => x.name === n);
          if (it && !moves.some(m => m.ref === it)) moves.push({ ref: it, name: it.name, to: p.target || null });
        });
        if (!moves.length) return bad('未持有所选物品');
      }
      if (p.target && !byId(p.target)) return bad('目标角色不存在');
      /* 每一件都得有收件人 —— 没有去向的那些请走「丢弃物品」。 */
      if (moves.some(m => m.to == null)) return bad('请指定一名递交对象（把物品丢在地上请用「丢弃物品」）');
      /* 按去向分组：先全部校验，再一起搬 —— 中途失败不能留下「一半已经交出去」的局面。 */
      const groups = [];
      moves.forEach(m => {
        const key = String(m.to);
        let g = groups.find(x => x.key === key);
        if (!g) { g = { key, to: byId(m.to), items: [] }; groups.push(g); }
        g.items.push(m);
      });
      for (const g of groups) {
        if (!g.to) return bad('目标角色不存在');
        if (g.to.dist !== c.dist) return bad(`${NM(g.to)} 不在当前地区`);
        if (!canGiveTo(c, g.to)) return bad('只能把物品交给同区内未失能的己方角色');
        const add = g.items.filter(m => !isOnceItem(m.name)).length;
        if (heldCount(g.to) + add > C.itemsHeldMax)
          return bad(`${NM(g.to)} 无法持有如此多的物品（一名角色至多只能持有 ${C.itemsHeldMax} 件物品，一次性物品不计入该限制内）`);
      }
      for (const g of groups) {
        const os = g.items.map(m => m.ref);
        os.forEach(o => c.held.splice(c.held.indexOf(o), 1));
        os.forEach(o => g.to.held.push(o));
        log('sys', `${NM(c)} 把 ${os.map(o => o.name).join('、')} 交给 ${NM(g.to)}`);
      }
      break;
    }

    /* ── 拿取：地上的，或同区人身上的（己方 / 已失能） ────── */
    case 'takeitem': {
      const got = resolve(p.picks, { ground: true, char: true });
      if (!got.length) return bad('没有可拾取的物品');
      if (heldCount(c) + got.filter(g => !isOnceItem(g.name)).length > C.itemsHeldMax)
        return bad(`无法持有如此多的物品（一名角色至多只能持有 ${C.itemsHeldMax} 件物品，一次性物品不计入该限制内）`);
      dropRefs(got);
      got.forEach(g => c.held.push(g.ref));
      const from = got.filter(g => g.from === 'char');
      const gnd = got.filter(g => g.from === 'ground');
      const parts = [];
      if (gnd.length) parts.push(`从地上拾起了 ${gnd.map(g => g.name).join('、')}`);
      from.forEach(g => parts.push(`从 ${NM(g.who)} 身上取走了 ${g.name}`));
      log('sys', `${NM(c)} ${parts.join('；')}`);
      break;
    }

    /* ── 销毁：范围和「拿取」完全一致 ─────────────────────
       本区地上的 + 本区友方（含自己）身上的 + 已失能者身上的。
       装备着的不能直接动——先卸下来（装备与持有是两回事）。 */
    case 'destroyitem': {
      const got = resolve(p.picks, { ground: true, char: true });
      if (!got.length) return bad('没有可以销毁的物品');
      dropRefs(got);
      let illegal = 0;
      got.forEach(g => {
        const d = def(g.name);
        if (d && (parseInt(d['非法值'], 10) || 0) > 0 && !noDestroyBonus(g.name)) illegal++;
      });
      /* 只有警方销毁才把分数推给警方（v1.5.3 收窄）：黑方烧掉自己的炸药
         只是清理，不给警方送分。原来不分阵营，规则书那句「不论是谁销毁的」
         已随之作废。判据是**销毁者阵营**，不是当前回合归属。 */
      const gain = c.side === 'police' ? C.destroyIllegalBonus * illegal : 0;
      if (gain) opinion(gain, `警方销毁了以下非法物品：${got.map(g => g.name).join('、')}，支持度增加`);
      log('sys', `${NM(c)} 销毁 ${got.map(g => g.name).join('、')}${illegal
        ? `（非法物品 ×${illegal}，${c.side === 'police'
          ? `警方支持度 +${gain}` : '黑方销毁了非法物品（这不会改变警方的支持度）'}）`
        : ''}`);
      break;
    }
    case 'firstaid-bonusaction': {
      const t = byId(p.target);
      if (!t) return bad('无合法目标');
      if (t.st.dying) { t.st.dying = false; t.st.dyingN = 0; }
      log('rule', `<b>${NM(c)}</b>（用附赠动作）对 ${NM(t)} 进行了急救，终止了该角色的濒死状态<i>（该角色未恢复生命值，仍处于昏迷）</i>`);
      break;
    }
    case 'userope': {
      const t = byId(p.target);
      if (!t) return bad('无合法目标');
      if (!c.held.some(h => h.name && isBind(h.name) && canUseBind(c, h.name))) return bad('需要绳索');
      const tool = c.held.find(h => h.name && isBind(h.name) && canUseBind(c, h.name)).name;
      payIllegalUse(c, tool);
      consume(c, tool);
      restrain(t, c.id, tool);
      log('rule', `<b>${NM(c)}</b>（用附赠动作）使用绳索制伏了 ${NM(t)}`);
      break;
    }
    /* ── 第 2-7 轮：搜查后附赠三选一（与正常动作同一套 check / 结算，只换预算）── */
    case 'afterattack': {
      if (!S.act.searchBonus) return bad('当前没有搜查后的附赠动作');
      return performRaw((p.atk && p.atk.sniper) ? 'snipe' : 'attack', Object.assign({}, p, { __bonus: true, __searchBonus: true }));
    }
    case 'aftersubdue': {
      if (!S.act.searchBonus) return bad('当前没有搜查后的附赠动作');
      return performRaw('subdue', Object.assign({}, p, { __bonus: true, __searchBonus: true }));
    }
    case 'aftersetmonitor': {
      if (!S.act.searchBonus) return bad('当前没有搜查后的附赠动作');
      return performRaw('setmonitor', Object.assign({}, p, { __bonus: true, __searchBonus: true }));
    }
    /* ── 第 2-9 轮：建筑给的三个附赠动作（跟正常动作走同一套 check／结算，只换预算）── */
    case 'buy': return performRaw('buy', Object.assign({}, p, { __bonus: true }));
    case 'inquire': return performRaw('inquire', Object.assign({}, p, { __bonus: true }));
    case 'hospitalheal': {
      if (!atHospital(c)) return bad('当前位置没有医院');
      const h = healTo(c, 1);
      log('sys', `<b>${NM(c)}</b> 就医：${h.before} → ${h.after} 生命值`);
      break;
    }
    case 'chase': {
      /* 第 2-2 轮：追击只对「搜出时在同一区、现在还在同一区」的人成立。
         他走了（教父把自己变回暗置再挪一步）就不再是这次搜查的战果。
         三条并成一句：引擎里的中文是**只降不升**的闸门，为一句防御性提示
         去顶基线不值得；界面那边有更准的一句（`chase.none`）。 */
      const t = byId(p.target);
      if (!t || !alive(t) || t.dist !== c.dist) return bad('无合法目标');
      if (p.mode === 'attack') {
        // 追击就是一次攻击 —— 手上有什么就用什么，不然「带枪去追」等于白带
        const atk = p.atk || { n: '近身攻击', dmg: 1, lth: '低', type: '无类型' };
        log('sys', `<b>${NM(c)}</b> 追击 ${NM(t)}（${atk.n}）`);
        if (atk.w) payIllegalUse(c, atk.w);
        const res = damage(t, atk.dmg, atk.type, { ignoreArmor: atk.ignore, lethal: atk.lth, by: c, item: atk.n });
        if (atk.w === '电击枪' && res.real > 0) stun(t, '电击枪');
        if (atk.consume) consume(c, atk.w);
      } else {
        /* 追击的制伏走普通制伏同一套前提（实测问题 9）：
           ① 追击者得有束具（或将来某个「不用束具也能铐」的特性）；
           ② 目标得处于失能（或将来某个「站着也能铐」的角色）。
           以前只查了①，于是搜查后追击能直接铐走一个活蹦乱跳的人。 */
        const tools = bindsOf(c);
        if (!tools.length) return bad('需要一件束具');
        if (!disabled(t)) return bad('目标必须处于失能状态才能被制伏');
        if (t.st.restraint || t.st.jailed) return bad('目标已被制伏或囚禁');
        payIllegalUse(c, tools[0]);
        consume(c, tools[0]);
        restrain(t, c.id, tools[0]);
        log('rule', `${NM(c)} 追击制伏 ${NM(t)}`);
      }
      break;
    }
    default: return bad('未知附赠动作');
  }
  S.act.bonus = true;
  S.act.searchBonus = false;      // 第 2-7 轮：下一步做了别的 → 收回三选一
  return { ok: true };
}


/* ─────────────────────── 自由行为（结算） ───────────────────────
   和 bonusRaw 一样解析「物品对象引用」（不按下标删），但**不碰 S.act.bonus**。
   「谁在做」优先取激活者；没有激活者时退到当前选中的那个人 ——
   界面上这一栏只出现在激活面板里，所以第二条路现在用不到，
   但留着它，以后想在名片上放一颗「丢弃」不用改引擎。 */
function freeRaw(id, p) {
  p = p || {};
  const c = (S.act && byId(S.act.id)) || (S.sel && byId(S.sel)) || null;
  if (!c) return bad('先选择一名角色并激活之');
  S.ground = S.ground || [];
  switch (id) {
    case 'dropitem': {
      /* 只认 `held`：地上那一堆不用「丢」，它已经在地上了。 */
      const got = [];
      (p.picks || []).forEach(pk => {
        if (!pk || pk.k !== 'held') return;
        const it = c.held[pk.i];
        if (it && !got.includes(it)) got.push(it);
      });
      if (!got.length) return bad('未持有所选物品');
      snapshot();
      got.forEach(it => {
        c.held.splice(c.held.indexOf(it), 1);
        S.ground.push({ dist: c.dist, name: it.name });
      });
      log('sys', `${NM(c)} 把 ${got.map(o => o.name).join('、')} 放在了 ${c.dist} 的地上`);
      return { ok: true };
    }
    case 'putdown':
      return putDown(c.id, p.bld);      // 放下自己会 snapshot、自己会记日志
    case 'jail': {
      const onMe = S.chars.filter(x => x.st.carriedBy === c.id);
      if (!onMe.length) return bad('没有携带任何人');
      const at = jailOption(c, onMe[0]);
      if (!at) return bad('本区没有可以关人的地方');
      return putDown(c.id, at.bld);
    }
    default: return bad('未知自由行为');
  }
}


/* ─────────────────────── 存 / 读档 ───────────────────────
   格式：JSON。选它不选 toml 的原因很简单 —— 这个文件唯一的读者是浏览器，
   而 JSON 天生就是浏览器的话；人要改也改得动（缩进两格就够了）。
   版本号写在文件里，读的时候对一下：对不上先提醒，再由玩家决定要不要硬读。 */
const SAVE_FORMAT = 'fantolano-save';
const GAME_VERSION = (RULES.meta && RULES.meta.version) || 'unknown';

function dump() {
  return {
    format: SAVE_FORMAT,
    app: '梵托拉诺 · 沙盒裁判器',
    version: GAME_VERSION,
    savedAt: new Date().toISOString(),
    seq: SEQ,
    uid: UID,
    state: S,
  };
}

function load(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, why: '这不是一个存档文件（正确的存档文件必须是 .json 格式）' };
  if (obj.format !== SAVE_FORMAT) return { ok: false, why: '文件格式错误（format 标记缺失）' };
  if (!obj.state || !Array.isArray(obj.seq) || !Array.isArray(obj.state.chars))
    return { ok: false, why: '文件中没有完整的局面数据' };
  if (obj.state.chars.some(c => !c.st)) return { ok: false, why: '文件中没有完整的角色数据' };

  SEQ = obj.seq.slice();
  UID = obj.uid || obj.state.chars.length + 10;
  S = obj.state;
  // 老存档没有的字段补上，免得读进来就崩
  ORDER.forEach(k => {
    if (!S.caps[k]) S.caps[k] = { p: 0, m: 0 };
    if (S.capsDead[k] == null) S.capsDead[k] = 0;
  });
  if (S.hideoutFound == null) S.hideoutFound = false;
  if (!S.market) S.market = { public: [], black: [] };
  if (!Array.isArray(S.jail)) S.jail = [];
  if (!Array.isArray(S.log)) S.log = [];
  /* 老存档的摄像记在 cameras 里（那时还叫 camera）。搬过来就好 ——
     字段名换了，含义没变。
     v1.5：一颗摄像头只管一个区。老档里「一道摄像覆盖好几个区、终端在其中一个区」
     的结构没用了，拆成一条条「区 → 摄像头」；同一个区重复的只留第一条。 */
  if (S.cameras && !S.monitors) { S.monitors = S.cameras; delete S.cameras; }
  if (!Array.isArray(S.monitors)) S.monitors = [];
  {
    const seen = {};
    S.monitors = S.monitors.map((m, i) => ({
      id: m.id || 'mon' + (i + 1),
      dist: m.dist || (m.coverage && m.coverage[0]) || '',
      alive: m.alive !== false,
    })).filter(m => {
      if (!m.dist || !m.alive || seen[m.dist]) return false;
      seen[m.dist] = true;
      return true;
    });
  }
  /* 老存档里这个状态叫 guard（那时只挡枪弹和爆炸）。 */
  S.chars.forEach(c => {
    if (c.st.protected == null) c.st.protected = !!c.st.guard;
    delete c.st.guard;
    if (c.st.endangered == null) c.st.endangered = false;
    if (c.st.protSrc == null) c.st.protSrc = null;
    if (c.st.protUntil == null) c.st.protUntil = 0;
  });
  S.act = null; S.sel = null;
  /* 队列是 v1.6.6 才有的字段；老存档没有，统一补一个空的。 */
  S.pending = null; S.pendingQ = [];
  S.chars.forEach(c => {
    const st = c.st;
    if (st.dying == null) st.dying = false;
    if (st.downN == null) st.downN = 0;
    if (st.dyingN == null) st.dyingN = 0;
  });
  /* 老存档可能留着「市长已经在市政厅里、却还被锁着」的监视（v1.6.7 之前没有这条判据）。 */
  S.chars.forEach(c => {
    const t = c.watch ? byId(c.watch) : null;
    if (t && sealedFromWatch(t)) c.watch = null;
  });
  UNDO = []; REDO = [];
  log('sys', `读档：${obj.savedAt || '（无时间戳）'} · 版本 ${obj.version || '未知'}`);
  return { ok: true, version: obj.version || '未知', versionMatch: obj.version === GAME_VERSION };
}

global.E = {
  /* 状态 */
  get S() { return S; }, set S(v) { S = v; },
  get SEQ() { return SEQ; },
  newGame, undo, redo, snapshot, canUndo: () => UNDO.length > 0, canRedo: () => REDO.length > 0,
  /* 回合 */
  curTurn, curSide, sideNow, pickables, beginTurn, nextTurn, endDay,
  startAct, rest, endAct, move, perform, bonus, bonusSources, putDown, free, freeSources,
  /* 教父能力（第 18 轮） */
  gfUse, gfDecline, gfStep, gfStepCancel, gfChar,
  /* 调试：透支行动（第 15 轮） */
  setOverdraft, isOverdraft,
  /* 读取 */
  byId, alive, disabled, helpless, canBePicked, canRest, atHospital, seenBy, watchedBy, watchSetOf, carrierIsEnemy, monitorCovers, monitorLive, guardAt, skynetFor, isProtected, protectedByAura, missing, sealedFromWatch, mayorSealedInWatchScope, lookedUp, camAt, hasCam, camFeeds, assignTags,
  NM, wake, downed, dying, checkHideout, tickCountdowns, dump, load, GAME_VERSION, SAVE_FORMAT,
  BLDG_AT, isDown,
  capLeft, capFull, totalCap, totalUsed,
  DIST, ORDER, SPECIAL, SKYNET, check, log, reveal, hide, fmtS,
  /* 结算 */
  damage, normSrc, CAMP_CN, stun, downed, kill, onKilledBy, blood, opinion, useCap, freeCap, trigger, queuePending, hasPending, spawnSWAT, reportAt, imprison, jailOption, jailAt, takeFromCell, canDismount, dismountables, dismount, chaseTargets,
  /* 物品 */
  def, slotOf, isWeapon, isGun, isShotgun, isLongGun, weaponUses, lethalOf, armorDur,
  atkRange, atkReach,
  isOnceItem, heldCount, FULL, isFullAmt, amountOf, healTo, bindsOf, canUseBind, noDestroyBonus,
  /* 常量 */
  C, ROLES, ITEMS, SHORT, DATA, RULES,
  /* 键与显示名（v1.3.0） */
  ACTS, AID, actId, AN, ROLE_BY_ID, hasRole,
};
})(window);
