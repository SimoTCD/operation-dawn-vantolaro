/* ════════════════════════════════════════════════════════════════
   梵托拉诺 · 沙盒裁判器 —— 界面层
   只负责「把状态画出来」和「把点击翻译成引擎指令」。
   ════════════════════════════════════════════════════════════════ */
(function () {
'use strict';

const NS = 'http://www.w3.org/2000/svg';
const $ = s => document.querySelector(s);
const S = () => E.S;
const esc = s => String(s).replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));

/* ── 一小套行内标记 ─────────────────────────────────────────────
   文案会经常改，而规则说明里早晚要分行、要列条目、要标一个词。
   与其每次改文案都回来动 HTML，不如让文案自己带标记：

     \n   换行            \t   一个制表位（两字宽）
     \\   一个字面反斜杠
     **粗**   *斜*   ~~删除线~~   `行内代码`

   数据表里填一格文字时，用的是**真换行**，行首写 `//` 的那一行是**旁注**
   （解释为什么这样设计，不是规则本身）。两种都在这儿统一处理：
   真换行当作 `\n`，行首 `//` 整行换成一句暗一档的附注 —— 注释符号不给玩家看。

   做的时候有个坑：`\\` 必须在处理 `\n` 之前摘出来，否则「反斜杠 + n」
   会被当成换行。所以先把 `\\` 换成占位符，最后再换回来。
   （顺带说明：这里认的是「行内粗体／斜体／删除线／代码」＋「行首 `//` 旁注」
   ＋「行首 `- ` 无序清单」「行首 `1. ` 有序清单」。不认标题、链接、表格。）

   ★ 2026-12-09：数据表「建筑」页·市场第一次用了 markdown 的无序列表（`- ` 分条）。
     以前这里不认，于是那三条会原样带着 `- ` 显示成一行 —— 用户看出来的「生 markdown」。
     现在连列表一起认：连续几行 `- ` 合成一个 <ul>，`1. ` 合成 <ol>。 */
function rich(s) {
  let t = String(s == null ? '' : s);
  const keep = [];
  /* 先把真换行归一成 `\n`，顺手把旁注那一行打上占位符。
     占位符用 \u0002 / \u0003：它们过得了 esc()，也不会和正文撞。 */
  t = t.split(/\r?\n/).map(line => {
    const m = /^\s*\/\/\s*(.*)$/.exec(line);
    return m ? '\u0002' + m[1] + '\u0003' : line;
  }).join('\\n');
  t = t.replace(/\\\\/g, () => { keep.push('\\'); return '\u0000'; });
  t = esc(t);
  /* 列表分组。**必须放在 esc() 之后**：`<ul>`／`<li>` 是我们自己造的标签，
     先造就会被 esc() 转义成可见文字。逐行看，连续的同类条目合成一个块。 */
  {
    const buf = [];
    let mode = null;
    const close = () => { if (mode) { buf.push(mode === 'ul' ? '</ul>' : '</ol>'); mode = null; } };
    for (const line of t.split('\\n')) {
      const mu = /^\s*[-*]\s+(.+)$/.exec(line);
      const mo = /^\s*\d+[.)]\s+(.+)$/.exec(line);
      if (mu || mo) {
        const want = mu ? 'ul' : 'ol';
        if (mode !== want) { close(); buf.push(want === 'ul' ? '<ul class="mdl">' : '<ol class="mdl">'); mode = want; }
        buf.push('<li>' + (mu ? mu[1] : mo[1]) + '</li>');
        continue;
      }
      close();
      buf.push(line);
    }
    close();
    t = buf.join('\\n');
  }
  t = t.replace(/\\n/g, '<br>').replace(/\\t/g, '<span class="tb"></span>');
  /* 清单块前后各多出来的那个 <br> 去掉 —— 它们只是「上一行／下一行」的分隔符，
     不是空行。留着会让每条清单上下各空一行。 */
  t = t.replace(/<br>\s*(<(?:ul|ol)[^>]*>)/g, '$1')
       .replace(/<br>\s*(<li>)/g, '$1')          /* 条目之间的那个 <br>：条目自己就是一行 */
       .replace(/(<\/(?:ul|ol)>)\s*<br>/g, '$1');
  t = t.replace(/`([^`]+?)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>');
  t = t.replace(/~~([^~\n]+?)~~/g, '<s>$1</s>');
  t = t.replace(/\*([^*\n]+?)\*/g, '<i>$1</i>');
  /* 日志里两个事实之间的那道竖线（「血债 0 → 1  |  支持度 0 → -2」）。
     两侧的空格由 .dv 的左右内边距给 —— HTML 会把连续空格压成一个，
     靠空格本身对不齐。所以这里连空格一起吃掉，交给 CSS 排版。 */
  t = t.replace(/[ \t]+\|[ \t]+/g, '<span class="dv">|</span>');
  return t.replace(/\u0000/g, '\\')
          .replace(/\u0002/g, '<span class="nt">')
          .replace(/\u0003/g, '</span>');
}
/* 老名字留着：几十处调用写的是 md()，行为就是 rich()。 */
const md = rich;

/* 动作面板上按什么顺序、出现哪些 —— 不再在这里写死。
   唯一真源是数据表「动作」页的「面板 / 顺序」两列（导出成 rules.json 的 panel）。
   以前这里手抄过一份，结果和规则漂移成「21 条 vs 22 条、只重合 18 条」。
   合并的原则（写在数据表里，不写在代码里）：
     · 狙击 → 攻击（它只是「打远处的人」这一种打法）
     · 治疗 / 炸毁建筑 → 使用物品（都是消耗一件东西）
     · 采购 / 打听 / 查地址 → 不在对应建筑就不显示（别拿一整排灰按钮占地方） */
/* 界面文案：全部来自 _构建/_文案.py（构建时灌成本页的 TEXT 常量）。
   L('side.mv.on', {n: 2}) 会把 {n} 换成 2。键不存在时返回键名本身 ——
   这样漏配的地方会直接在界面上露出来，而不是静默变成空白。 */
const L = (k, vars) => {
  let s = (typeof TEXT !== 'undefined' && TEXT[k] != null) ? TEXT[k] : k;
  if (vars) Object.keys(vars).forEach(n => { s = s.split('{' + n + '}').join(vars[n]); });
  return s;
};

const PANEL_DEF = (typeof RULES !== 'undefined' && RULES.panel) || [];
/* 阵营三分：双方 / 警方 / 黑方。police 里放「双方」和「警方」。 */
/* 静态文字上桌：HTML 里写 <span data-t="app.title">，这里按文案表填进去。
   为什么不在模板里直接留空：留空的话，文案表要是漏了这条，界面会安静地少一块，
   谁也不知道。所以 HTML 里保留原句当兜底，改文案只改 文案/界面.md 一处，
   漏了则由 `python _构建/check_all.py` 点名。 */
function applyText(root) {
  const box = root || document;
  box.querySelectorAll('[data-t]').forEach(el => {
    const k = el.getAttribute('data-t');
    const v = (typeof TEXT !== 'undefined' && TEXT[k] != null) ? TEXT[k] : null;
    if (v == null) return;
    if (el.tagName === 'TITLE') el.textContent = v;
    else if (el.tagName === 'INPUT' || el.tagName === 'BUTTON') el.textContent = v;
    else el.innerHTML = md(v);
  });
  box.querySelectorAll('[data-t-title]').forEach(el => {
    const k = el.getAttribute('data-t-title');
    const v = (typeof TEXT !== 'undefined' && TEXT[k] != null) ? TEXT[k] : null;
    if (v != null) el.title = v;
  });
}

const ACT_GROUPS = {
  police: PANEL_DEF.filter(p => p.side !== '黑方').map(p => p.id),
  mafia: PANEL_DEF.filter(p => p.side !== '警方').map(p => p.id),
};
/* id → 面板上的中文名。按钮、二级菜单标题一律从这里取，
   绝不在这里再写一遍中文字面量。 */
const ACT_NAME = {};
PANEL_DEF.forEach(p => { ACT_NAME[p.id] = p.name; });
/* 面板上想换个更好懂的说法时，只改这里（键是 id） */
/* 副标题说「哪里不成立」，点了之后的短提示说「怎样才成立」（第 22 轮用户要求）。
   以前两处引的是**同一句** `ck.why` —— 副标题已经写着「本区有监控覆盖」，
   再弹一遍一模一样的字，等于什么都没多说一句。
   现在每个动作在 `文案/界面.md` 里有自己的 `actwhy.<id>`（一句「怎么才行」），
   拼法是「{哪里不成立}。{怎么才成立}」；没写的动作退回一句通用的，不静默。 */
function whyTip(id, why, label) {
  const k = 'actwhy.' + id;
  const more = L(k);
  if (more !== k) return L('why.tip.join', { why, more });
  return L('why.tip.generic', { act: label || id, why });
}

const ACT_LABEL = {
  demolish: '炸毁建筑',
};
const actLabel = (id) => ACT_LABEL[id] || ACT_NAME[id] || E.AN(id);
/* 不满足就整条不渲染（省得一排灰按钮占地方）：
   采购/打听/查地址 看地点；自爆 看有没有炸药。 */
const LOC_ACTIONS = ['lookup', 'selfdestruct'];

/* ─────────────────────────── 焦点 ───────────────────────────
   全图只允许一个焦点：区 / 建筑 / 棋子，三者互斥。跟《城市区划图》同一套手感——
     · 点一下就选中，其余全部压暗（一层黑纸，被选中的那块挖空）
     · 再点同一个 ＝ 取消
     · 点空白（海、内陆）／ 按 Esc ＝ 取消
   焦点只属于「看」，不进引擎状态、不进撤销栈。
   ──────────────────────────────────────────────────────────── */
const FO = { kind: null, key: null };
/* 点开一个人时，那束光圈的半径（地图坐标）。原来是 54，把棋子连同头顶的
   状态徽章罩不太住，边缘会切到徽章上；62 刚好整圈包住（v1.3.1）。 */
const CHAR_HOLE = 62;
// 上帝视角：默认关。每次刷新／重开都回到「当前行动方看得见什么」——
// 这是玩家真正看到的那张图，而不是裁判偷看的那张。
let GOD = false;

/* ★ 血债事件选区的**临时视角**（第 17 轮）。
   民众举报／特警空降都是「官方在街上动手」，这一刻玩家要看的是**警方眼里**的这张图：
   黑方视角下满地图是幽灵棋子（看不见的人在哪儿本来就不知道），
   而这两个事件偏偏要「点一个区」—— 在幽灵堆里选，等于让黑方玩家猜。
   所以这两个事件一开始选地区，就临时借用警方的眼睛；选完／取消／重开立刻还回去。
   只借**看**：不改回合、不改任何引擎状态。 */
let EYE = null;                       /* 'police' ／ 'mafia' ＝ 临时借谁的眼睛。
   两个用户：血债事件（举报／空降）借警方，教父能力借黑方 —— 都是「另一个人
   正在做选择」，用错视角就等于让他在幽灵堆里点。 */
const eyeSide = () => EYE || E.curTurn().side;
/* 调试：「允许直接跳过回合」（第 15 轮）。开了之后双击 P 就能把当前回合走完，
   什么都不做。和 GOD 一样**不写存档、不进 PREFS** —— 它是临时试玩用的梯子，
   不是这一局的属性。 */
let DBG_SKIP = false;
/* 「设置 › 调试功能 › 在地图上选角色」点中的那一个。
   它压过「正在激活的人」—— 否则正在激活时那一栏永远改不到别人（第 4 轮实测）。 */
let DBG_PICK = null;

/* 重绘之后要顺手更新的「界面上的小事实」（比如撤销／重做能不能按）。
   renderAll 在模块级，syncUndoRedo 在 boot 里，所以用一个钩子接起来。 */
let AFTER_RENDER = () => {};

/* 地图上画什么，由玩家自己定（设置面板里的两个开关）。
   这是「本机偏好」，存 localStorage，不进存档文件 —— 换台机器看同一局，
   显示方式跟着那台机器走，而不是跟着存档走。 */
const SHOW = { hpbar: true, hpnum: true, showOut: false };

/* ═══════════════════════════════════════════════════════════════════
   ★ 「设置里的默认值」只在**这一个对象**里定义 —— 唯一真源。
     · 设置面板不写默认值：它每个控件的 `on` / `checked` 都是拿 PREFS 现值的；
     · 重置按钮也不写默认值：它把 PREFS_DEFAULT 整个盖回来（见下面一行）；
     · UI 启动时的第一帧同样是 loadPrefs() 读 PREFS，读不到存盘就用这里。
   所以改默认值＝改这里的数字，别去面板里找第二份。加一项新偏好也只动这里
   （外加 PREF_KEY 里给它一个存盘键）。
   ═══════════════════════════════════════════════════════════════════
   本机偏好。放在模块级（不是 boot() 里）—— tipbox 的倒计时、聚光灯开关
   都要随时读它，而它们不是每次重绘都经过 boot()。 */
const PREFS = {
  ui: 120,             // 界面字号（百分数 50–250）。--ui 系数 = 这个数 / 100
                       // 120：默认字号在手机上偏小，100% 读起来要凑近
  theme: 'auto', hpbar: true, hpnum: true, showOut: false,
  spot: true,          // 聚光灯（选中时压暗其余部分）
  tipMs: 3000,         // 轻提示停留多久（毫秒）。设置里改，代码里只认这个数
  legend: true,        // 地图右上角那个图例按钮（连同图例一起）
  zoomTop: true,       // 顶栏的缩放组
  zoomPanel: true,     // 地图右下角的缩放面板
  zoomRail: true,      // 地图右下角的竖向缩放滑轨
  notitle: false,      // 隐藏顶栏的标题（Q12）：横屏只藏标题与副标题；
                       // 竖屏连第一行一起收掉，两个按钮落到第二行最右

  /* ── 键盘（Q16／Q17）────────────────────────────────────────
     三个开关分开，是因为它们回答三个不同的问题：
       keys     —— 要不要用快捷键（有人只用鼠标，误触比加速更烦）
       numKeys  —— 弹窗里的选项要不要编号、能不能按 1/2/3 选
       keyHints —— 动作名后面要不要挂「(A)」这种提示
     键位本身不在这里，在 KEYMAP 里（那张表是唯一真源）。 */
  keys: true,
  numKeys: true,
  keyHints: true,
  /* 物品清单（给玩家看的名字，不叫「抽屉」）的大小：50 / 75 / 100 / 125（%）。
     默认 75%：100% 是按桌面鼠标调的，手机上 100% 会盖住半个区。
     这里只影响「经手物品」时摊开的那一张表，不动物品栏里的常驻列表。 */
  itemScale: 100,       // 2026-12-10：四档整体上调一档后，「中」就是原本的「大」＝100
  /* 物品操作用「旧弹窗模式」（R18）：只给调试。 */
  itemDlg: false,
  /* 徽章上要不要同时写出上位状态（第 16 轮 · S1）。
     默认关：『被震慑』已经回答了『他为什么不能动』，再挂一个抽象的『失能』
     只是同一件事说两遍。打开之后那颗会淡一档跟在后面，给需要「归类」的人。 */
  stBoth: false,
  /* 黑市图标角标（第 2-11 轮）：只对黑方视角生效，警方视角始终看不到。
     已关＝本局黑市已用掉；开启＝此刻能进（夜间且没用掉）。 */
  bmClosedTag: 'always', // 「黑市已关」：hide / night（仅在夜晚展示）/ always
  bmOpenTag: 'night',    // 「黑市开启」：hide / night（仅在夜晚展示）
  drawer: false,       // ⛔ 已停用（第 4 轮锁死 false）。留着键只为兼容老存档
  orient: 'auto',      // 窄屏的布局方向：auto（横屏两栏／竖屏单栏）/ portrait / landscape
  /* 栏①「态势」在两栏形态下放哪：right（默认，压在行动栏上方）／left（左下角，和日志同高）。
     用户 2026-12-08 定的默认值是右上。 */
  statSide: 'right',
  night: 'normal',     // 昼夜变色的过渡速度：instant / fast / normal / slow
                       // normal ＝ 2 秒，是「看得见在变、又不拖」的那一档
                       // （v1.5.5：原来的 off 拆到 nightLevel，速度只管快慢）
  nightLevel: 'strong',// 天黑强度：off(禁用) / weak(½) / mid(¾) / strong(默认)

  tokNight: 'half',    // 天黑时的棋子：none / light(1/4) / third(1/3) / half(1/2)
  bldgNight: 'lamp',   // 天黑时的建筑：none / lamp(开灯) / light(半额) / full(全额)
                       // 开灯：楼是亮的、字是深的，夜里照样读得清

  /* 需要你在地图上点目标时，**合法的那一类放大、同类里不合法的缩小**。
     这是给触屏做的：手指盖住 15 像素的圆，你不告诉它「该点哪个」，它就只能猜。
     两档分开设，是因为有人只想要「放大」，不想要「缩小」（缩下去的字更难认）。 */
  aimIn: 'light',      // 合法目标：none / light(5%) / mid(10%) / heavy(15%)
  aimOut: 'light',     // 同类的非法目标：同上，方向是缩小
};

/* 默认值的**快照**。只在「重置全部设置」时用一次。
   注意它是 copy，不是引用 —— 所以用户改了 PREFS 不会污染它。 */
const PREFS_DEFAULT = Object.assign({}, PREFS);
/* 每个偏好对应一个 localStorage 键。重置全部设置＝把这些键全删掉再回默认。 */
const PREF_KEY = {
  ui: 'vt_ui', theme: 'vt_theme', hpbar: 'vt_hpbar', hpnum: 'vt_hpnum',
  showOut: 'vt_showout', spot: 'vt_spot', tipMs: 'vt_tipms',
  legend: 'vt_legend', zoomTop: 'vt_zoomtop', zoomPanel: 'vt_zoompanel',
  notitle: 'vt_notitle', keys: 'vt_keys', numKeys: 'vt_numkeys',
  keyHints: 'vt_keyhints', itemScale: 'vt_itemscale', itemDlg: 'vt_itemdlg', stBoth: 'vt_stboth',
  bmClosedTag: 'vt_bmclosedtag', bmOpenTag: 'vt_bmopentag',
  drawer: 'vt_drawer', night: 'vt_night', nightLevel: 'vt_nightlevel', orient: 'vt_orient',
  tokNight: 'vt_toknight', bldgNight: 'vt_bldgnight', zoomRail: 'vt_zoomrail',
  aimIn: 'vt_aimin', aimOut: 'vt_aimout', statSide: 'vt_statside',
};

/* 提示时长：三档，外加一个可以自己填的数值。
   这里一律用**毫秒**整数 —— 不用「秒」，是因为以后想写 1.5 秒这种值，
   用秒当单位就得到处出现小数。 */
const TIP_MS = { short: 2000, normal: 3000, long: 6000, huge: 10000 };

/* ── 昼夜 ──────────────────────────────────────────────────────
   「现在是不是夜里」只有一个来源：回合表（E.curTurn().phase）。界面不存这个状态。
   一局要过 40 次昼夜，读错时段的成本很高（演讲只能在昼、狙击只在夜…），
   所以夜必须一眼看得出：地形整体转成蓝灰，海更蓝更暗。

   画法是一层 rect 的 opacity 0↔1（见模板 #night），**不换颜色表**。
   换表要改几千个 SVG 的 fill，逐帧插值两秒会掉帧；一层 rect 走 GPU，2 秒永远顺。

   ★ 同步纪律（别改成计时器、别加 transitionend 回调）：
   · 目标值每次都从 phase 现算，不缓存「现在是白天」这种布尔量。
   · 只有目标值变了才写 opacity —— 重复写同一个值会让过渡重启，看起来像闪一下。
   · 不排队、不等待。动画走到一半昼夜又变，CSS 会从当前插值直接走向新目标；
     这就是「4 秒里昼夜来回两次」也不会错位的原因：根本没有中间态需要维护。 */
const NIGHT_MS = { instant: 0, fast: 800, normal: 2000, slow: 4000 };
/* 天黑强度：占「完整夜色」的几分之几。禁用=0，弱=½，中=¾，强=1（默认）。
   它乘在夜幕的 opacity 上，地形、棋子、建筑、摄像头三层一起跟着变。 */
const NIGHT_LEVEL = { off: 0, weak: 0.5, mid: 0.75, strong: 1 };
/* 天黑对这个组件的「额度」＝「占全额夜色的几分之几」。
   注意棋子上限是 1/2、建筑上限是 1 —— 这是用户定的，不是笔误：
   棋子是玩家要读的东西，压太狠就没人看得清自己是谁了。 */
const TOK_NIGHT = { none: 0, light: 0.25, third: 1 / 3, half: 0.5 };
const BLDG_NIGHT = { none: 0, lamp: 0, light: 0.5, full: 1 };
const NIGHT_AT = {};          // id → 上一次写进去的目标值（同一层不许重复写）

function nightMs() {
  const v = NIGHT_MS[PREFS.night];
  return v == null ? NIGHT_MS.normal : v;
}
function nightStrength() {
  const v = parseFloat((TH.night || {}).strength);
  const base = Number.isFinite(v) ? v : 0.92;
  const lv = NIGHT_LEVEL[PREFS.nightLevel];
  return base * (lv == null ? NIGHT_LEVEL.strong : lv);
}

/* 把一层夜幕的 opacity 写到目标值。
   · 值没变就不写：重复写同一个值会让过渡重启，看起来像闪一下。
   · instant=true：先把时长压到 0、强制结算、再恢复 —— 设置项变化要「当场看见」。
   · 不排队、不监听 transitionend：动画走到一半目标又变，CSS 会从当前插值
     继续走向新目标。4 秒里昼夜来回两次也不会错位，因为**根本没有中间态**。 */
function nightWrite(id, v, ms, instant) {
  const el = $('#' + id);
  if (!el) return;
  if (instant) {
    el.style.transitionDuration = '0ms';
    el.style.opacity = String(v);
    void el.getBoundingClientRect();      // 强制结算：让 0ms 真的当场走完
    el.style.transitionDuration = Math.max(0, ms) + 'ms';
    NIGHT_AT[id] = v;
    return;
  }
  el.style.transitionDuration = Math.max(0, ms) + 'ms';
  if (NIGHT_AT[id] === v) return;
  el.style.opacity = String(v);
  NIGHT_AT[id] = v;
}

/* 建筑处的「洞」：只有「开灯」一档需要它 —— 把建筑周围那一圈地形照亮。
   其余档位不挖洞：建筑本来就画在夜幕之上，「受多少影响」由它自己身上那层
   .bveil 决定（见 applyNight）。 */
function syncBldgHoles() {
  const g = $('#bldgHoles');
  if (!g) return;
  if (!(NIGHT_AT['night'] > 0) || PREFS.bldgNight !== 'lamp') { g.innerHTML = ''; return; }
  g.setAttribute('filter', 'url(#lampBlur)');
  g.innerHTML = BLDG_HOLES.map(o => {
    const w = o.w * 1.9, h = o.h * 2.1;
    const cy = o.y + o.h * 0.18;                 // 光要照到下方那行字
    return `<rect x="${(o.x - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}"
      width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(Math.min(w, h) * 0.3).toFixed(1)}"
      fill="#000"/>`;
  }).join('');
}

/* 一层地形＋两层组件，全在这里对齐。
   地形 #night 永远全额；棋子 #nightTok 按 0 / ¼ / ½；建筑不是靠 opacity，
   而是靠 mask 挖洞（见 syncBldgHoles）。 */
function applyNight(instant) {
  const ms = nightMs();
  const base = (ms >= 0 && E.curTurn().phase === '夜') ? nightStrength() : 0;

  nightWrite('night', base, ms, instant);
  nightWrite('nightTok', base * (TOK_NIGHT[PREFS.tokNight] || 0), ms, instant);

  /* 建筑名换色：分两档，跟「建筑受多少遮罩」走，不跟遮罩深浅走。
       .bldgnight ＝ 楼被压暗 → 米白字 + 深描边
       .bldglamp  ＝ 楼里开灯 → 深字 + 米白描边
     「不受影响」也归在 .bldgnight：楼虽然没被压暗，但它站在暗地形上，
     米白字比深字稳 —— 而底板是纸色，深描边正好把字从纸上剥出来。 */
  const map = $('#map');
  if (map) {
    map.style.setProperty('--night-ms', Math.max(0, ms) + 'ms');
    map.classList.toggle('bldgnight', base > 0 && PREFS.bldgNight !== 'lamp');
    map.classList.toggle('bldglamp', base > 0 && PREFS.bldgNight === 'lamp');
  }
  syncBldgVeil();
  syncBldgHoles();
}

/* 建筑／摄像头那层遮罩的深浅。
   ★ 必须在 renderBldg **和** renderMons 之后各调一次：renderAll 的顺序是先
     applyNight、后重建这两层节点，而重建出来的是**新节点** —— 没有内联
     opacity，CSS 默认是 0。只在 applyNight 里写一次，等于白写。 */
function syncBldgVeil() {
  const map = $('#map');
  if (!map) return;
  const base = NIGHT_AT['night'] > 0 ? NIGHT_AT['night'] : 0;
  const bv = base * (BLDG_NIGHT[PREFS.bldgNight] || 0);
  map.querySelectorAll('.bveil').forEach(el => { el.style.fillOpacity = String(bv); });
  /* 摄像头吃同一份遮罩 —— 设置里「建筑受多少」就是摄像头受多少。
     唯一的例外是「开灯」档：那一档建筑是**在地上挖个洞照亮**，而摄像头不挖洞
     （它是一台设备，不该在地上烫出一个光斑），改成亮一颗小红灯，见下面的 .mled。 */
  map.querySelectorAll('.mveil').forEach(el => { el.style.fillOpacity = String(bv); });
  /* 灯的亮度也集中在 _theme.py：CAM.ledCore / CAM.ledGlow（见 TH.cam）。
     这里只剩「夜色强度 × 系数」这个算法，不写任何具体数字。 */
  const led = (NIGHT_AT['night'] > 0 && PREFS.bldgNight === 'lamp')
    ? (NIGHT_AT['night'] || 0) * TH.cam.ledCore : 0;
  map.querySelectorAll('.mled').forEach(el => { el.style.opacity = String(led); });
  map.querySelectorAll('.mledg').forEach(el => { el.style.opacity = String(led * TH.cam.ledGlow); });
}
const SEP = '\u0001';                 // 区名里不会出现的分隔符
const bkey = (k, b) => k + SEP + b;
const bsplit = (key) => { const i = key.indexOf(SEP); return [key.slice(0, i), key.slice(i + 1)]; };

/* 这个角色，当前行动方看不看得见？
   own    ＝ 自己人
   public ＝ 对方也看得见（明置／被监视／被摄像／被携带者的明暗继承）
   ghost  ＝ 只有对方看得见 —— 上帝视角下才画得出来 */
function visOf(c) {
  const side = eyeSide();
  /* 自己的人被看不见的敌人扛走了（失踪）→ 地图上不画，但功能栏里还在。 */
  if (c.side === side) return E.missing(c, side) ? 'ghost' : 'own';
  if (E.seenBy(c, side)) return 'public';
  return 'ghost';
}
/* 注意：这一支**不**跟临时视角走。它回答的是「我方眼里这个人失踪了吗」，
   用在名片和状态行上 —— 选地区那几秒里，玩家不该看到自己人的卡片突然改口。
   地图上的幽灵棋子走的是 `visOf()`，那里才认临时视角。 */
const missingOf = (c) => E.missing(c, E.curTurn().side);

function focusSet(kind, key) {
  if (FO.kind === kind && FO.key === key) return focusClear();   // 再点一次＝取消
  FO.kind = kind; FO.key = key;
  renderAll();
}

function focusClear() {
  FO.kind = null; FO.key = null;
  renderAll();
}

/* 把焦点落到 SVG 上：清旧标记 → 画新标记 → 设压暗层 */
let FOCUS_T = 0;          // 聚光灯的换场计时器
function applyFocus() {
  const dim = $('#dim'), dimD = $('#dimD'), dimG = $('#dimG');
  if (!dim || !dimD) return;

  // 激活中不压暗：这会儿满屏都是「能走到哪」，压暗只会让人看不见路
  if (S().act) { FO.kind = null; FO.key = null; }
  // 设置里可以整块关掉聚光灯：关了就是「选中仍然有标记，但不压暗全场」
  const spotOn = PREFS.spot;

  document.querySelectorAll('#map .cell.sel, #map .bdg.sel, #map .mon.sel').forEach(el => el.classList.remove('sel'));

  let hole = '', op = 0;

  if (FO.kind === 'district') {
    const d = E.DIST[FO.key];
    if (d) {
      const el = document.querySelector(`#map .cell[data-d="${FO.key}"]`);
      if (el) el.classList.add('sel');
      hole = d.d; op = .36;
    }
  } else if (FO.kind === 'building') {
    const [k, b] = bsplit(FO.key);
    const d = E.DIST[k];
    if (d) {
      hole = d.d; op = .24;
      document.querySelectorAll(`#map .bdg[data-d="${k}"]`).forEach(g => {
        if (g.dataset.b !== b) return;
        g.classList.add('sel');
      });
    }
  } else if (FO.kind === 'monitor') {
    /* 摄像头选中：光打在**它所在的那个区**上，而不是画一个圆洞 ——
       「它在哪个区」是这张卡要回答的第一件事，一个点大小的洞答不了。 */
    const d = E.DIST[FO.key];
    if (d) {
      hole = d.d; op = .26;
      document.querySelectorAll(`#map .mon[data-d="${FO.key}"]`).forEach(g => g.classList.add('sel'));
    }
  } else if (FO.kind === 'char') {
    const c = E.byId(FO.key);
    const p = c && TOKPOS[c.id];
    if (p) {
      // 只圈他一个人：圆洞比「点亮整个区」更能回答「我选的是谁」。
      // 半径按屏幕给：62 单位在 100% 缩放下约 33 像素，
      // 够把一枚棋子连同头顶的徽章整圈罩进去，又不至于把隔壁区也照亮。
      const r = CHAR_HOLE;
      hole = `M${p[0] - r},${p[1]} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0 Z`;
      op = .34;
    }
  }
  if (!spotOn) { hole = ''; op = 0; }

  /* 换场：不是「咣」一下换地方，而是旧的那束先灭、新的那束由小到大打在
     目标上。人眼在夜里认一束光是靠「亮起来」这个动作，不是靠它亮着 ——
     所以哪怕只有 0.2 秒，也要有起落。
     同一处焦点重绘（比如点旁边的按钮）不会重放，否则每按一下闪一次。 */
  clearTimeout(FOCUS_T);
  const prev = dimD.getAttribute('d') || '';
  const sweep = () => {
    if (!dimG) return;
    dimG.classList.remove('sweep');
    void dimG.getBoundingClientRect();     // 强制回流，动画才重放得起来
    dimG.classList.add('sweep');
  };

  if (!hole) {
    dim.setAttribute('opacity', '0');
    if (prev) FOCUS_T = setTimeout(() => {
      if (!FO.kind) dimD.setAttribute('d', '');
    }, 160);
    return;
  }
  if (hole === prev) {
    dim.setAttribute('opacity', String(op));
    return;
  }
  if (!prev) {
    // 本来没有光：不必先「灭」，直接把洞放上去、张开来。
    dimD.setAttribute('d', hole);
    sweep();
    requestAnimationFrame(() => dim.setAttribute('opacity', String(op)));
    return;
  }
  // 换地方：旧的那束先灭（.14s），再在新的位置张开
  dim.setAttribute('opacity', '0');
  FOCUS_T = setTimeout(() => {
    dimD.setAttribute('d', hole);
    sweep();
    dim.setAttribute('opacity', String(op));
  }, 90);
}

/* ─────────────────────────── 顶栏 ─────────────────────────── */
function renderClock() {
  const t = E.curTurn();
  const el = $('#clock');
  /* 天数写成「天数：1 / 10」（第 5 轮，用户指定）——
     原来的「第 1 天 / 共 10 天」再加上四格，在 390px 上一行放不下，只能折行。 */
  /* 开局那一步（额外回合）的 day 是 0 —— 序列里它就是「第 1 天之前那一夜」。
     2026-12-09 第 6 轮：用户明确要它显示成**第 0 天**（我上一版抬到了 1，
     理由是「出现第 0 天不好看」—— 这个理由被否了，按用户的来）。 */
  const day = `<div class="day">${L('clock.day', { d: t.day, n: E.C.daysTotal })}</div>`;
  const LAB = ['昼·警', '昼·黑', '夜·黑', '夜·警'];
  const SIDE = ['police', 'mafia', 'mafia', 'police'];
  const cells = LAB.map((lab, i) =>
    `<span class="slot ${t.slot === i ? 'on' : ''} ${t.slot > i ? 'done' : ''}" data-side="${SIDE[i]}">${lab}</span>`).join('');
  const extra = `<span class="slot on" data-side="mafia">${L('clock.extra')}</span>`;
  /* 竖屏（单栏）：额外回合与那四格**不同时出现**（第 5 轮）。
     五格并排本来就挤，而「额外回合」那一格在语义上还盖过四格（此刻不属于任何一段）。
     横屏宽得多，仍然两样都画 —— 一眼看得到「现在在哪一段」以及「今天走到哪了」。 */
  const narrow = window.matchMedia('(max-width:1080px)').matches
    && !document.body.classList.contains('lay-two');
  if (t.slot === -1) {
    el.innerHTML = day + extra + (narrow ? '' : cells);
    return;
  }
  el.innerHTML = day + cells;
}

/* ─────────────────────────── 三根表 ─────────────────────────── */

/* 支持度的读法：一句人话，带「现在」。
   为什么要有梯度：只有「站在警方这边 / 往黑方倒」两档时，
   +3 和 +28 看起来是同一件事，而实际上一个是「风向刚转」、一个是「已经没救了」。 */
function supDesc(sp) {
  if (sp === 0) return '民众态度中立，现任市长将连任';
  const a = Math.abs(sp), p = sp > 0;
  if (a >= 21) return p ? '民众现在一边倒地站在警方这边' : '民众现在一边倒地站在黑方那边';
  if (a >= 11) return p ? '民众现在明显支持警方' : '民众现在明显支持黑方';
  if (a >= 4) return p ? '民众现在比较支持警方' : '民众现在比较支持黑方';
  return p ? '民众现在略微偏向警方' : '民众现在略微偏向黑方';
}
/* 血债那一行右边的一句话（v1.6.2 随曲线重写）。
   新曲线是：1–3 格还在疼，第 4 格麻木，第 5 格起转为愤怒，第 7 格账清平。
   文案走 L()，不写死在这 —— 这些句子玩家天天看，一定会被改。 */
function bloodDesc(n) {
  if (n === 0) return L('blood.hint.0');
  if (n < 3) return L('blood.hint.1');
  if (n === 3) return L('blood.hint.3');
  if (n === 4) return L('blood.hint.4');
  if (n < 7) return L('blood.hint.5');
  return L('blood.hint.7');
}

function renderMeters() {
  const s = S();
  const sp = s.support;
  const cls = sp > 0 ? 'pos' : sp < 0 ? 'neg' : 'zero';
  /* 分母用**原始格数**（含被炸毁的）：炸掉一格不等于把这一格从总量里删掉，
     它变成一颗黑格留在盘子上 —— 否则「3 格炸成 2 格」在数字上看不出来。 */
  const capAll = E.ORDER.reduce((a, k) => a + (E.DIST[k].cap || 0), 0);
  const capUse = E.totalUsed();
  /* 负号用 en dash（–），不用连字符（-）。数字用 --f-digit（等宽），
     连字符在等宽字体里只有半个字宽，'-3' 读起来像 ' -3'（R25）。 */
  const spTxt = sp === 0 ? '0' : (sp > 0 ? '+' : '–') + Math.abs(sp);

  /* ── 支持度：一把细尺 ─────────────────────────────────────────
     量程 −35…+35，0 在正中；正数往右长（蓝＝警方），负数往左长（红＝黑方）。
     每 1 点一根**短线挂在尺下面**，±5 一根长线 —— 用户要的是「尺」，
     不是「进度条」：进度条只说「多少」，尺还说「离下一个大刻度还差几格」。
     刻度的长短差是唯一的层级手段，所以除 0 以外都压得很低，不许抢色块。 */
  const RANGE = 35;
  const half = Math.min(50, Math.abs(sp) / RANGE * 50);
  const bar = sp === 0 ? ''
    : sp > 0 ? `<div class="f pos" style="left:50%;width:${half}%"></div>`
             : `<div class="f neg" style="left:${50 - half}%;width:${half}%"></div>`;
  const ticks = Array.from({ length: RANGE * 2 + 1 }, (_, i) => {
    const v = i - RANGE;
    const cls2 = v === 0 ? 't0' + (sp === 0 ? ' win' : '') : (v % 5 === 0 ? 't5' : 't1');
    return `<div class="tick ${cls2}" style="left:${(i / (RANGE * 2) * 100).toFixed(2)}%"></div>`;
  }).join('');

  /* ── 血债：标签按「不丢信息、也不撒谎」的规则排 ────────────────
     血债 n 到 7 为止都是「格」，7 以后没有新档位（≥7 恒 +3），
     但**欠了多少**仍然是有意义的数字。所以：
       n ∈ [1,7] → 1…7 ＋ `…`          （还欠着，但没多到要记数）
       n ＝ 8    → 1…8 ＋ `…`
       n ≥ 9     → 1…7 ＋ `…` ＋ n ＋ `…`
     末尾那个 `…` 是用户 2026-12-08 特意要的：`1 2 3 4 5 6 7 … 12` 会让
     人误读成「12 就是血债的上限」。两头都留省略号，说的才是「还没到头」。

     行数：**横屏一行、竖屏两行**（同一句话）。横屏一行放得下 10 格；
     竖屏面板窄、又要和标签抢宽度，两行才不至于每格只剩 6px 点不中。 */
  const bl = s.blood;
  const BLOOD_EV = { 3: 1, 5: 1, 7: 1 };
  const labels = [];
  for (let n = 1; n <= 7; n++) labels.push(n);
  if (bl <= 7) labels.push('…');
  else if (bl === 8) { labels.push(8); labels.push('…'); }
  else { labels.push('…'); labels.push(bl); labels.push('…'); }
  const bcells = labels.map((lb) => {
    const num = typeof lb === 'number';
    /* 点亮判据：「这一格到过了」。省略号永远不点亮 —— 它不是一格。 */
    const on = num && bl >= lb;
    const lv = Math.min(8, Math.max(1, num ? lb : 8));
    const ex = num && BLOOD_EV[lb] ? ' ev' : (!num ? ' more' : (num && lb > 7 ? ' high' : ''));
    return `<button class="p${on ? ' on' : ''}${ex}" data-lv="${lv}" title="${esc(L('blood.cell.tip', { n: lv }))}">${esc(String(lb))}</button>`;
  });
  /* 一行还是两行：**永远一行**（第 5 轮）。
     两行是 v1.6.11 在竖屏里为了「和标签抢宽度」做的妥协；现在竖屏三样各占一行、
     整块面板都是它的，10 格一字排开还有富余（10×19 ＋ 9×3 ≈ 217px），
     所以那一层妥协撤掉 —— 用户的要求是「血债格子不需要中间换行」。 */
  const blood = `<div class="brow">${bcells.join('')}</div>`;

  /* ── 舆论容量：一格一点，按区分组 ─────────────────────────────
     以前是一条连续进度条：三个区挨在一起，看不出「哪一个区满了」。
     改成小方格之后，每个区自己一组，组间留一道缝 —— 30 格仍然装得下，
     而且「钟楼 3 格全满」直接看得出来。
     被炸毁的格子＝**黑底 ＋ 红细叉**（Q13）：它不是空格，是「曾经有、现在没了」，
     所以既不透明、也不画虚线。 */
  const capCells = E.ORDER.map(k => {
    const n = E.DIST[k].cap;
    if (!n) return '';
    const d = s.capsDead[k], pn = s.caps[k].p, mn = s.caps[k].m;
    let h = '';
    for (let i = 0; i < n; i++) {
      const st = i < d ? 'x' : (i < d + pn ? 'p' : (i < d + pn + mn ? 'm' : 'e'));
      const t = st === 'x' ? L('cap.cell.dead', { k, i: i + 1, n })
              : st === 'p' ? L('cap.cell.police', { k, i: i + 1, n })
              : st === 'm' ? L('cap.cell.mafia', { k, i: i + 1, n })
              : L('cap.cell.empty', { k, i: i + 1, n });
      h += `<i class="c ${st}" title="${esc(t)}"></i>`;
    }
    return `<span class="capgrp">${h}</span>`;
  }).join('');

  $('#meters').innerHTML = `
    <div>
      <div class="mrow">
        <span class="mlabel">警方支持度</span>
        <span class="mval ${cls}">${spTxt}</span>
        <span class="mnote">${supDesc(sp)}</span>
      </div>
      <div class="sbar fine" data-sp="${sp}" style="margin-top:7px">${bar}${ticks}</div>
    </div>
    <div class="mrow bloodrow">
      <span class="mlabel">血债</span>
      <div class="blood">${blood}</div>
      <span class="mnote">${bloodDesc(s.blood)}</span>
    </div>
    ${s.freeMonitor ? `<div class="mrow">
      <span class="mlabel">${L('free.mon.label')}</span>
      <span class="mval" style="color:var(--c-ui-focus)">×1</span>
      <span class="mnote">${L('free.mon')}</span>
    </div>` : ''}
    <div>
      <div class="mrow">
        <span class="mlabel">舆论容量</span>
        <span class="mval" style="color:var(--c-ui-textDim)">${capUse} <span style="font-size:calc(11px * var(--ui));color:var(--c-ui-textFaint)">/ ${capAll}</span></span>
        <span class="mnote">${(() => {
          const dn = Object.values(s.capsDead || {}).reduce((a, b) => a + b, 0);
          return L(dn ? 'cap.note.dead' : 'cap.note', { n: dn });
        })()}</span>
      </div>
      <div class="capgrid" style="margin-top:7px">${capCells}</div>
    </div>`;

  layTicks();
  syncStripH();
}

/* 底部横带（态放置在左下角）的高度 = 标题条 ＋ 三根表的实际高度。
   为什么要用 JS 量：`min-content` 会把**日志**也拖进来（实测 230px，
   而三根表只要 168）—— 日志自己有一大堆行，它的 min-content 大得多。
   用固定值又会在字号 250% 时切掉内容。所以量一次、写进 --strip-h，
   让「横带」正好等于三根表的高度：既不多占地图，也不切内容。
   只在「态放置在左下」时生效；折叠时那一栏宽度收窄，高度不变，不用重算。 */
function syncStripH() {
  if (!document.body.classList.contains('stat-left')) return;
  const t = $('#mtr-t'), m = $('#meters');
  if (!t || !m) return;
  const h = t.getBoundingClientRect().height + m.getBoundingClientRect().height;
  if (h > 40) document.documentElement.style.setProperty('--strip-h', Math.ceil(h) + 'px');
}

/* 刻度线怎么排才算「匀」，以及为什么最后选了这个（第 5 轮 → 第 2-1 轮重定）
   ────────────────────────────────────────────────────────────────
   · 第一版：按百分比摆（i/70）。步长 5.83px，每根都落在小数坐标上，
     浏览器把 1px 摊到相邻两颗像素上各涂一半 —— **深浅不一**。
   · 第二版：每根**各自**推到最近的整像素。线一样黑了，但间距成了 5、6、5…
     —— 被判定「疏密不均」。
   · 第三版（用了很久）：**让步长本身是整数设备像素**，70 段 × step 就是尺宽。
     线绝对等距、绝不含糊 —— 代价是尺子比容器短一截：实测容器 408，
     step 只有 5，刻度只铺到 350，**右边空了 58px**。为了「零点在正中」，
     色块于是按百分比从 50% 起 —— 而零点（第 35 根）实际在 175px，
     色块却从 204px 起。**这就是用户报的「不从正中间出发」**（差 29px，
     而且留空的那 58px 让整把尺看起来被挤在左边）。
   · 这一版反过来取舍：**尺身铺满（100%），每一根刻度各自对齐设备像素**
     （`round(i × 宽 × DPR ÷ 70) ÷ DPR`）。于是
       ① 每根线都落在设备像素边界上 —— 深浅一致（回到第二版的好处）；
       ② 尺身铺满、零点正好在正中（第 35 根 = 半宽）—— 用户这次要的；
       ③ 代价只剩「间距差 1 个设备像素」：DPR1 时 58 个 6px 配 12 个 5px，
          而 DPR≥2 时差的是半个 CSS 像素以下，肉眼谈不上。
     色块也改走这套坐标：两端**直接取对应刻度的坐标**，所以「10 点」的色块
     右端永远落在第 45 根刻度上，不会和尺对不上。 */
function layTicks() {
  const sb = document.querySelector('#meters .sbar');
  if (!sb) return;
  const box = sb.parentElement;
  const avail = box ? box.clientWidth : 0;
  if (avail < 140) return;            // 面板还没显示（竖屏别的标签页）：下次渲染再对齐
  const N = 70;                       // −35…+35 共 71 根，70 段
  const dpr = window.devicePixelRatio || 1;
  /* 左边缘对齐设备像素：量一次、补一个亚像素的 margin ——
     否则整排线一起「软」，虽然均匀，但看起来像蒙了一层灰。 */
  sb.style.marginLeft = '0px';
  const r0 = sb.getBoundingClientRect();
  const snap = Math.round(r0.left * dpr) / dpr - r0.left;
  sb.style.marginLeft = snap.toFixed(2) + 'px';
  const W = sb.clientWidth || avail;          // 尺身实际宽度（已铺满）
  const P = (i) => Math.round(i * W * dpr / N) / dpr;   // 第 i 根刻度的 x（设备像素对齐）
  sb.querySelectorAll('.tick').forEach((el, i) => {
    el.style.left = P(i).toFixed(2) + 'px';
  });
  const f = sb.querySelector('.f');
  if (f) {
    const RANGE = 35;
    const sp = Math.max(-RANGE, Math.min(RANGE, Number(sb.dataset.sp) || 0));
    const a = P(RANGE + Math.min(0, sp));     // 负值的左端
    const b = P(RANGE + Math.max(0, sp));     // 正值的右端
    f.style.left = a.toFixed(2) + 'px';
    f.style.width = Math.max(0, b - a).toFixed(2) + 'px';
  }
}

/* 血债每一格的说明。用数组存键名，不拼字符串 —— 体检脚本是按字面量
   判断「这个键有没有人用」的，`'blood.d' + n` 拼出来的它看不见。 */
const BLOOD_TXT = ['blood.d1', 'blood.d2', 'blood.d3', 'blood.d4',
                   'blood.d5', 'blood.d6', 'blood.d7', 'blood.d8'];

/* 血债格子的点击说明。用**事件委托**挂在 document 上：
   #meters 的内容每次 renderMeters 都整体重建，逐格绑 onclik 会随着重绘一起丢；
   委托一次，管一辈子。 */
document.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('#meters [data-lv]');
  if (!el) return;
  const lv = Math.min(8, Math.max(1, parseInt(el.dataset.lv, 10) || 1));
  dlg(L('blood.tip.title'),
    `<div class="bdtip">${L(BLOOD_TXT[lv - 1])}</div>` +
    `<div class="set-note" style="margin-top:12px">${L('blood.tip.note')}</div>`,
    [{ label: L('dlg.ok'), cls: 'primary', fn: closeDlg }]);
});

/* ─────────────────────────── 回合条 ─────────────────────────── */
function renderTurnbar() {
  const s = S(), t = E.curTurn();
  const side = t.side;
  const nm = side === 'police' ? '警方' : '黑方';
  let hint = '';
  if (s.over) hint = '对局已结束';
  else if (s.auto) hint = '无人可动 —— <b>强制跳过本回合</b>';
  else if (s.act) {
    /* 已执行过的那几项打删除线（第 2-11 轮）：
       超支开着时漏下去＝还能再做（绿）；没开＝真的用完了（淡）。
       两种颜色都走主题两套（--c-ui-doneOn / --c-ui-doneOff），不在 JS 里写死。 */
    const cls = E.isOverdraft() ? 'tu-on' : 'tu-off';
    const u = (done, txt) => (done ? `<s class="${cls}">${txt}</s>` : txt);
    const used = [
      u(!!s.act.action, L('turn.used.act')),
      u(!!s.act.bonus, L('turn.used.bonus')),
      u(s.act.moves <= 0, L('turn.used.move', { n: s.act.moves })),
    ];
    hint = `${L('turn.act.ing')}：<b>${nmTxt(E.byId(s.act.id))}</b><br><span style="font-size:10.5px;color:var(--c-ui-textFaint)">${used.join(' · ')}</span>`;
  } else if (FO.kind === 'char') hint = '选「激活」或「休养」';
  else if (FO.kind === 'district') hint = `在看 <b>${esc(FO.key)}</b><br><span style="font-size:10.5px;color:var(--c-ui-textFaint)">点击棋子开始行动</span>`;
  else if (FO.kind === 'building') hint = `在看 <b>${esc(bsplit(FO.key)[1])}</b><br><span style="font-size:10.5px;color:var(--c-ui-textFaint)">${esc(bsplit(FO.key)[0])}</span>`;
  else hint = `${L('turn.done', { side: `<b>${nm}</b>` })}<br><span style="font-size:10.5px;color:var(--c-ui-textFaint)">${L('turn.pick')}</span>`;

  /* 投降不再挂在这里（第 4 轮）：它搬去了屏幕右上角那排按钮，
     和「存档／撤销」这些对局级动作放在一起。回合条只留「轮到谁」。 */
  $('#turnbar').innerHTML = `
    <span class="who ${side}">${nm}</span>
    <span class="hint">${hint}</span>`;
}

/* ─────────────────────────── 地图 ─────────────────────────── */

const SPECIAL_B = ['市政厅', '警察局', '监狱'];
/* 建筑名从数据表取（id → 名字），界面不抄第二份。 */
const BLD_NAME = (typeof RULES !== 'undefined' && RULES.constants && RULES.constants.buildingNames) || {};
const ICONS = (DATA.icons || {});

/* 站位。两条硬约束：
   ① 顺序必须稳定 —— 一个区里谁先谁后只由 chars 数组决定，跟「谁正在激活」无关。
      之前按选中/激活排到最后，结果一动棋子就跳位置，看的人会以为换人了。
   ② 不许压住区名和容量点（在 y-48）、也不许压住建筑（在 y+rad*0.55）。
      所以不是把棋子缩小，而是把它们在中间这条带子里铺开 —— 人多就往两边站。 */
function layout(d, n) {
  if (n <= 1) return [[d.x, d.y + 6]];
  const top = d.y - 6;
  const bot = d.y + d.rad * 0.55 - 26;
  if (n <= 3) {
    const W = Math.min(52, d.rad * 0.52);
    return Array.from({ length: n }, (_, i) => [d.x + (i - (n - 1) / 2) * W, d.y + 6]);
  }
  const cols = n <= 8 ? 4 : 5;
  const rows = Math.ceil(n / cols);
  // 52 是「一枚棋子 + 它的血量字 + 头上那行 emoji」的净高。
  // 再挤就会让下面那行的 emoji 压到上面那行的血量字上（原来 42 就是这样）。
  // 58 是「一枚棋子 + 它的血量字 + 头上两行 emoji」的净高。
  // 挤到 42 的时候，下面那行的 emoji 会正好压在上一行的血量字上。
  const H = rows > 1 ? Math.min(62, Math.max(34, (bot - top) / (rows - 1))) : 0;
  const W = Math.min(46, (d.rad * 1.05) / (cols - 1 < 1 ? 1 : cols - 1));
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    const cnt = Math.min(cols, n - r * cols);
    out.push([d.x + (c - (cnt - 1) / 2) * W, top + r * H]);
  }
  return out;
}

/* 状态全用 emoji 说 —— 地图上寸土寸金，一个「昏」字占的位置够放三个符号。
   🪢 被制伏 · ⚡ 震慑
   死亡和囚禁不在这里了：它们会盖住棋子上的其它一切，所以直接改棋子的样子
   （铁笼 / 红叉，见 tokenSVG 里的 .cage / .deadx）。

   死亡不是一种状态：人被移出对局，就只是一具「尸体」标记，身上不该再挂
   任何别的东西。引擎在 kill() 里已经把其余状态清干净了，这里再挡一道 ——
   存档／旧档里可能留着「死了且被囚禁」这种脏数据。 */
function stateEmojis(c) {
  if (c.st.dead) return [];
  const out = [];
  if (c.st.restraint) out.push('🪢');
  if (c.st.stun) out.push('⚡');
  return out;
}

const TOKPOS = {};   // 角色 id → 棋子在 SVG 里的坐标（压暗层要用它挖洞）
let TOKANIM = 0;     // 正在跑的那段移动动画的 rAF id（N6）

/* 棋子上的字往上抬多少。视觉重心比几何中心低一点点，不抬像是掉在圆的下半部。
   注意：侧栏那枚 42px 的棋子（.chip）有自己的 --chip-lift，两处是独立的值，
   只是当前恰好都是 1px —— 改这里不会动那里。 */
const TOKEN_LABEL_LIFT = 1;

/* 棋子脚下那条血条的尺寸。数字压在条上 —— 而数字的长短随「护甲」变
   （2 / 5 和 2 (+2) / 5 差一截），所以条的最终宽度是画完量出来的，
   见 fitHpBars()。这里只给默认值。 */
const HPBAR = { w: 34, h: 12, y: 16.5 };            // y ＝ 条的上沿（相对棋子中心）
const HPBAR_MID = HPBAR.y + HPBAR.h / 2;            // 条的竖向中心
const HPTXT_Y = HPBAR_MID + 3.7;                    // 10.5px 字的基线；+3.7 是观感居中

/* ── 「现在在地图上选什么」（v1.6.1，U3）──────────────────────
   选中目标时，合法的那一类**放大**、同类里不合法的**缩小**。
   两个约束：
     · **同类**：点棋子时，建筑一颗都不许动 —— 否则整张地图在你挑人的时候
       自己抖了一下，反而更难认。
     · **不缩放时不留痕迹**：值为 1 时连 transform 都不写，DOM 与改动前完全一致，
       所以关掉这个设置就等于没做过这个功能（也就不用担心它对布局有副作用）。

   为什么是「放大合法」而不是「压暗非法」：压暗在这张图上已经有三个用途
   （昼夜、聚光灯、未选中），再加一层就分不清是哪一件事造成的了。 */
const AIM_SC = { none: 0, light: 0.05, mid: 0.10, heavy: 0.15 };

/* 现在在选什么：'tok' 棋子 / 'bldg' 建筑 / 'dist' 地区 / null 没在选 */
function aimKind() {
  if (AIM) return AIM.pool ? 'tok' : (AIM.bpool ? 'bldg' : 'dist');
  /* 没在 AIM 里，但「轮到你选人」也是同一种状态（U2）。一旦你已经选中了某个人、
     还没按激活，就不再缩放 —— 那时候该安静下来，让「被拿起」那一个人说话。 */
  if (!S().act && !pickedPickable()) return 'tok';
  return null;
}

/* 已经「拿起」了一枚能动的棋子吗？（U2）
   只有**能激活或能休养**的棋子才算 —— 点开一个敌人看他的卡，
   不该把全场那圈提示灯都关掉，也不该打断缩放提示。 */
function pickedPickable() {
  if (FO.kind !== 'char' || !FO.key) return false;
  const c = E.byId(FO.key);
  if (!c || c.side !== E.curTurn().side) return false;
  return E.canBePicked(c) || E.canRest(c);
}

/* legal＝这一枚是不是合法目标；sameKind＝它是不是和「正在选的东西」同一类 */
function aimScale(legal, sameKind) {
  if (!sameKind) return 1;
  const d = AIM_SC[legal ? PREFS.aimIn : PREFS.aimOut] || 0;
  if (!d) return 1;
  return +(legal ? 1 + d : 1 - d).toFixed(4);
}

function tokenSVG(c, x, y) {
  const sel = FO.kind === 'char' && FO.key === c.id;
  const off = !E.canBePicked(c);
  const ghost = visOf(c) === 'ghost';
  const dead = !!c.st.dead;
  const jailed = !!c.st.jailed;
  /* 死了／关在牢里的，一律按**暗置**画：明置那套亮底是在说「这张牌翻开了，
     这个人还在场上」，而这两种状态下他已经不在场上了。 */
  const rev = !!c.revealed && !dead && !jailed;
  // 正在被操作的那个人：悬空（见 CSS 的 .tk.hov），不再是一盏一直亮着的灯。
  const acting = !!(S().act && S().act.id === c.id);
  /* v1.5.5 实测问题 11：轮到某方选人时，所有合法目标（可激活或可休养）
     跟「选攻击目标」一样发光。判据直接用引擎导出的 canBePicked/canRest，
     免得两边各写一份「谁能动」而慢慢对不上。 */
  /* U2（v1.6.1）：只要已经选中了某个人，全场就停止闪烁 ——
     否则关掉聚光灯的人根本分不清「我在看谁」和「我现在能点谁」。
     选中只是「拿起来」，还没确认；取消选中（点空白）就恢复全场闪烁。 */
  const selAny = pickedPickable();
  const awaitingPick = !S().act && !AIM && !selAny && c.side === E.curTurn().side
    && (E.canBePicked(c) || E.canRest(c));
  const aimed = !!(AIM && AIM.pool && AIM.pool.has(c.id)) || awaitingPick;
  // 「被拿起」＝正被选中（等着你按激活／休养），或正在激活中
  const hov = (sel || acting) && !aimed;
  const R = 16;
  TOKPOS[c.id] = [x, y];

  /* 底色：一道自上而下的渐变（defs 里的 tkPolice／tkMafia／tkNeutral…）。
     必须写成属性 —— CSS 的 fill 会盖掉它，而 file:// 下 CSS 的 url(#) 不认。 */
  const grad = `url(#tk${c.side === 'police' ? 'Police' : c.side === 'mafia' ? 'Mafia' : 'Neutral'}${rev ? 'Rev' : ''})`;

  /* 血条 + 血量：条说「还剩几成」，数字说「准确几滴」。
     两者各有一个开关（设置面板），但几何位置固定不变 —— 关掉一个，
     另一个不许跳位。 */
  const armor = c.equip.reduce((a, e) => a + (e.dur || 0), 0);
  const frac = Math.max(0, Math.min(1, c.hp / Math.max(1, c.maxHp0)));
  // 血空了就得整条是槽。原来写 Math.max(2, …) 是怕「0 宽看不见」，
  // 结果 0 血还留着一小截实部，看着像还有半滴。
  const bw = frac <= 0 ? 0 : Math.max(2, (HPBAR.w - 2) * frac);
  const bar = (SHOW.hpbar && !dead) ? `
    <rect class="hpbar-track" x="${-HPBAR.w / 2}" y="${HPBAR.y}" width="${HPBAR.w}" height="${HPBAR.h}" rx="2"/>
    <rect class="hpbar-fill" x="${-HPBAR.w / 2 + 1}" y="${HPBAR.y + 1}" width="${bw.toFixed(1)}" height="${HPBAR.h - 2}" rx="1.5"/>` : '';
  const hpTxt = (!SHOW.hpnum || dead) ? '' : `<text class="hptxt" y="${HPTXT_Y}">`
    + `<tspan class="${c.hp < c.maxHp ? 'w' : 'n'}">${c.hp}</tspan>`
    + (armor > 0 ? `<tspan class="a"> (+${armor})</tspan>` : '')
    + `<tspan class="s"> / </tspan>`
    + `<tspan class="${c.maxHp < c.maxHp0 ? 'w' : 'n'}">${c.maxHp}</tspan>`
    + `</text>`;

  const st = stateEmojis(c);

  /* 倒计时：🩸 濒死 / 💫 昏迷，各 3 格。**亮着几颗＝还剩几格**，最右边那颗
     先淡下去（25% 不透明），走完就整排消失。
     为什么不用「一颗暗一点」以外的写法：三颗 emoji 是彩色字形，
     `fill-opacity` 对它们**完全无效**（彩色字体不吃 fill），所以以前那版
     看起来永远一样亮 —— 必须用元素级的 `opacity`，而且每个 emoji 单独一个
     <text>：tspan 的 opacity 在部分渲染器里同样不生效。
     这一行同时兼任「他失能了」的标记，所以不再需要「昏」字那种角标。
     位置在状态徽章**之上**：两样都有的时候竖向排开，谁也不压谁。 */
  let cdRow = '';
  const dying = !c.st.dead && c.st.dying;
  const down = !c.st.dead && !c.st.dying && c.st.down;
  if (dying || down) {
    const left = Math.max(0, dying ? c.st.dyingN : c.st.downN);
    const total = Math.max(left, (E.C && E.C.countdown && (dying ? E.C.countdown.dying : E.C.countdown.down)) || 3);
    const emo = dying ? '🩸' : '💫';
    const gap = 11.2;
    const x0 = -((total - 1) * gap) / 2;
    const cy = -R - 14.5;
    /* v1.5.5 实测问题 12：倒计时画到 #cdLayer（夜幕之上），垫一块小圆角黑底。
       整组透明度 = (棋子透明度 + 1) / 2 —— 比棋子亮一档，但仍能看出它属于哪枚棋子。 */
    const opacity = (TOK_OP + 1) / 2;
    let cd = `<g class="cdwrap" data-cd="${c.id}" transform="translate(${x},${y})" opacity="${opacity.toFixed(3)}">`
      + `<rect class="cdbg" x="${(x0 - 6).toFixed(1)}" y="${(cy - 10).toFixed(1)}" `
      + `width="${(total * gap + 1).toFixed(1)}" height="14" rx="4"/></g>`;
    for (let i = 0; i < total; i++) {
      const on = i < left;
      cd += `<text class="cdeo" data-cd="${c.id}" x="${(x + x0 + i * gap).toFixed(1)}" y="${(y + cy).toFixed(1)}"`
        + ` opacity="${on ? 1 : 0.25}">${emo}</text>`;
    }
    (CDPOS.push(cd));
  }
  /* 状态（⚡🪢🔒🪦）做成小徽章，横排在棋子**外面上沿**，只压住一点点圆边。
     原来贴在棋子里面（y=-11.4），徽章和角色字抢同一块地方，两样都糊。
     现在整排抬到圆外，角色字归角色字、状态归状态。
     emoji 本身是彩色的，直接压在深蓝／黑底上糊成一团，垫一颗同阵营色的
     实心圆才有「这是几颗徽章」的读法。
     塞不下就只留一个「…」：3 个以上徽章连成一片反而看不出是几个，
     不如直接说「他身上有事，去看功能栏」。濒死／昏迷走上面那行倒计时，不计在内。 */
  const shown = st.length >= 3 ? ['…'] : st;
  const stGap = 10.4;
  const stX0 = -(shown.length - 1) * stGap / 2;
  const stRow = shown.map((e, i) => {
    const body = e === '…'
      // 省略号不用字体画：4.8 半径里那三个点要么糊成一横，要么干脆不出墨。
      // 直接画三个小圆，多大都认得出。
      ? '<g class="stdots"><circle cx="-2.3" cy=".5" r=".95"/>'
        + '<circle cx="0" cy=".5" r=".95"/><circle cx="2.3" cy=".5" r=".95"/></g>'
      : `<text class="stemoji" y="2.1">${e}</text>`;
    return `<g class="stbadge" transform="translate(${(stX0 + i * stGap).toFixed(1)},${-(R + 2.2)})">`
      // 垫一圈纸色，让徽章跟棋子（同色系）分开：不然它读成棋子边上的一个凸起
      + `<circle class="stbh" r="5.7"/><circle class="stb" r="4.5"/>${body}</g>`;
  }).join('');

  /* ── 牢门／绳子（v1.6.1，U6）────────────────────────────────
     四件事各有各的画法，**每次只画一种** —— 以前红叉和牢门会叠在一起，
     两种「他已经不在场上了」的说法互相打架，而且谁也没说清是哪一种。
       · 死亡      → 只有红叉
       · 警察局    → 只有铁栏（冷银）
       · 监狱      → 只有铁栏（红：和红叉同一个红，「已淘汰」只有一种颜色）
       · 窝点      → 只有绳子（棕）
     铁栏只留竖栏，栏的两端按圆截出来（±√(R²−x²)），所以在圆里刚刚好。
     **那两道横箍删了**：它们横跨整个圆，把棋子上的字一分为三，读起来像被划掉。 */
  const jailedByPolice = jailed && c.jailer === 'police';
  const inPrison = jailedByPolice && !!c.st.dead;
  let cage = '';
  if (jailed) {
    if (c.jailer === 'mafia') {
      /* 三道横在腰间的绳索（竖直方向的 60%–80%），各自歪几度 ——
         完全平行的三道线看起来像图表，不像绑起来的人。 */
      cage = `<g class="rope">
        <path d="M-15.4,3.0 L15.2,4.0"/>
        <path d="M-14.4,6.6 L14.6,7.4"/>
        <path d="M-12.2,9.8 L11.9,10.7"/></g>`;
    } else {
      const xs = [-12.4, -6.2, 0, 6.2, 12.4];
      let d = '';
      xs.forEach(bx => {
        const h = Math.sqrt(Math.max(1, R * R - bx * bx)) - 0.6;
        d += `M${bx.toFixed(1)},${(-h).toFixed(1)} V${h.toFixed(1)} `;
      });
      cage = `<g class="cage${inPrison ? ' prison' : ''}"><path d="${d}"/></g>`;
    }
  }
  /* 红叉：细、长、微微发光。两根线都压过圆心，所以不管底下是什么字都读得出「完了」。
     进了监狱的人也是 dead —— 但那个红由栏杆来说，不再叠一道叉。 */
  const cross = dead && !jailed
    ? `<g class="deadx"><path d="M-10,-10 L10,10 M10,-10 L-10,10"/></g>`
    : '';

  const tsc = aimScale(aimed, aimKind() === 'tok');
  return `<g class="tk ${c.side}${rev ? ' rev' : ''}${sel ? ' sel' : ''}${off ? ' off' : ''}${ghost ? ' ghost' : ''}${aimed ? ' aim' : ''}${hov ? ' hov' : ''}${dead ? ' dd' : ''}${jailed ? ' jl' : ''}${aimed && acting ? ' aimoff' : ''}"
    data-id="${c.id}" data-frac="${frac.toFixed(3)}" transform="translate(${x},${y})${tsc !== 1 ? ` scale(${tsc})` : ''}">
    <g class="lid">
    <circle class="body" r="${R}" fill="${grad}"/>
    <text class="lbl" y="${8 - TOKEN_LABEL_LIFT}">${esc(E.SHORT[c.name] || c.name[0])}</text>
    ${bar}${hpTxt}
    ${stRow}${cdRow}
    ${E.isProtected(c) ? guardMark() : ''}
    ${idxOf(c) ? `<text class="aidx" x="${R * 0.72}" y="${-(R * 0.22 + 1.6)}">${esc(idxOf(c))}</text>` : ''}
    ${cage}${cross}
    <circle class="hit" r="${R + 7}" fill="transparent"/>
    </g>
  </g>`;
}

/* 血条要跟数字一样长。数字里有护甲时会多出一截「(+2)」，
   写死宽度就会出现「字比条长、露在条外面」——所以画完再量一次，
   按文字的实测宽度把条改宽。只改条，不改字（字一动手写就白算了）。 */
function fitHpBars(root) {
  if (!root) return;
  root.querySelectorAll('.tk').forEach(g => {
    const txt = g.querySelector('.hptxt');
    const tr = g.querySelector('.hpbar-track');
    if (!txt || !tr) return;
    let tw = 0;
    try { tw = txt.getBBox().width; } catch (_) { return; }
    if (!tw) return;
    const w = Math.max(HPBAR.w, tw + 7);
    const f = parseFloat(g.dataset.frac) || 0;
    tr.setAttribute('x', (-w / 2).toFixed(1));
    tr.setAttribute('width', w.toFixed(1));
    const fl = g.querySelector('.hpbar-fill');
    if (fl) {
      fl.setAttribute('x', (-w / 2 + 1).toFixed(1));
      fl.setAttribute('width', (f <= 0 ? 0 : Math.max(1.5, (w - 2) * f)).toFixed(1));
    }
  });
}

/* 窝点在谁眼里是明的？
   黑方：永远是明牌（自己的家）。
   警方：找到之前不画；上帝视角下给一个虚线影子，方便裁判看全局。 */
function hideoutVis() {
  const s = S(), side = E.curTurn().side;
  if (side === 'mafia' || s.hideoutFound) return { show: true, ghost: false };
  return { show: GOD, ghost: GOD };
}

/* 建筑：方框 + 图标 + 名字，跟《城市区划图》同一套长相。
   建筑按局势画（窝点要藏），所以不在构建期烤进 SVG。 */
/* 每个建筑图标在夜幕 mask 里要挖的洞。renderBldg 每次重画时重建 ——
   建筑是跟着区的位置走的，洞必须跟着搬。 */
let BLDG_HOLES = [];

/* 黑市图标上的角标（第 2-11 轮）：只对黑方视角露；警方视角始终看不到。
   状态是唯一真相：已关＝本局黑市已用掉（blackMarketOpen===false）；
   开启＝此刻可以进（还没用掉 且 是夜间）。
   设置只决定「按状态该画的角标露不露」：
     PREFS.bmClosedTag → hide / night / always
     PREFS.bmOpenTag   → hide / night（开启本身只在夜间成立） */
function bmTag() {
  const s = S();
  if (eyeSide() !== 'mafia') return null;
  const night = E.curTurn().phase === '夜';
  if (!s.blackMarketOpen) {
    const m = PREFS.bmClosedTag;
    return (m === 'always' || (m === 'night' && night)) ? L('bldg.market.closed') : null;
  }
  return (night && PREFS.bmOpenTag !== 'hide') ? L('bldg.market.open') : null;
}

function bldgSVG(k, b, cx, cy, W, cls) {
  BLDG_HOLES.push({ x: cx, y: cy, w: W, h: W });
  const raw = ICONS[b] || '';
  const g = raw.replace(/<path/g,
    '<path stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"');
  const sc = (W * 0.60) / 24;
  const fs = Math.max(10.5, W * 0.48);
  const tw = W / 2 + fs * 0.9;
  const down = b !== '窝点' && E.isDown(k, b);
  /* 「效果一局只用一次」的楼，用掉之后整体转灰（R4）。
     只有邮局够格整栋灰：市场关了黑市还能卖公开货，整栋灰会说谎。 */
  const spent = b === BLD_NAME.postoffice && E.lookedUp(k);
  /* 市场只挂一个角标：夜晚挂「黑市开启」、用掉后挂「黑市已关」（第 2-11 轮；
     两者互斥，且只对黑方视角画 —— 见 bmTag）。 */
  const mtag = b === BLD_NAME.market ? bmTag() : null;
  // 等目标期间（点名一栋楼）：三档光，跟棋子那套一一对应
  const aim = AIM && AIM.bpool && AIM.bpool.has(bkey(k, b));
  const aimCls = !aim ? ''
    : b === '窝点' || cls.includes('ho') ? ' aim aimm'
    : cls.includes('sp') ? ' aim aimp' : ' aim aimg';
  // 底色一律走 SVG 属性：普通建筑＝纸底，特殊建筑＝黑→蓝，窝点＝黑→红
  const fill = b === '窝点' ? 'url(#hoGrad)'
    : cls.includes('sp') ? 'url(#spGrad)' : (TH.board && TH.board.paper) || '#EDE6D8';
  const bsc = aimScale(!!aim, aimKind() === 'bldg');
  /* 炸毁：一层暗罩 ＋ 一个红叉，只盖图标那一块；底下那行字不动（R5）。 */
  const deadMark = down ? `<g class="bdead">
      <rect x="${(-W / 2).toFixed(1)}" y="${(-W / 2).toFixed(1)}" width="${W.toFixed(1)}" height="${W.toFixed(1)}" rx="${(W * 0.16).toFixed(1)}"/>
      <path d="M${(-W * 0.26).toFixed(1)},${(-W * 0.26).toFixed(1)} L${(W * 0.26).toFixed(1)},${(W * 0.26).toFixed(1)}
               M${(W * 0.26).toFixed(1)},${(-W * 0.26).toFixed(1)} L${(-W * 0.26).toFixed(1)},${(W * 0.26).toFixed(1)}"/>
    </g>` : '';
  /* 市场的角标（黑市开启／黑市已关）：贴在图标右上角，字走文案表（不写死）。 */
  const mbadge = mtag ? (() => {
    const t = mtag;
    const f = Math.max(7.5, W * 0.3), w = f * Array.from(t).length + 7;
    return `<g class="bbadge" transform="translate(${(W / 2).toFixed(1)},${(-W / 2 - 3).toFixed(1)})">
      <rect x="${(-w).toFixed(1)}" y="${(-f - 4).toFixed(1)}" width="${w.toFixed(1)}" height="${(f + 6).toFixed(1)}" rx="3"/>
      <text x="${(-w / 2).toFixed(1)}" y="${(-2.5).toFixed(1)}" style="font-size:${f.toFixed(1)}px">${esc(t)}</text></g>`;
  })() : '';
  return `<g class="bdg ${cls}${down ? ' down' : ''}${spent ? ' spent' : ''}${aimCls}" data-d="${k}" data-b="${b}" transform="translate(${cx.toFixed(1)},${cy.toFixed(1)})${bsc !== 1 ? ` scale(${bsc})` : ''}">
    <rect class="bx" x="${(-W / 2).toFixed(1)}" y="${(-W / 2).toFixed(1)}" width="${W.toFixed(1)}" height="${W.toFixed(1)}" rx="${(W * 0.16).toFixed(1)}" fill="${fill}"/>
    <g transform="scale(${sc.toFixed(4)}) translate(-12,-12)">${g}</g>
    <rect class="bveil" x="${(-W / 2).toFixed(1)}" y="${(-W / 2).toFixed(1)}"
          width="${W.toFixed(1)}" height="${W.toFixed(1)}" rx="${(W * 0.16).toFixed(1)}"/>
    ${deadMark}${mbadge}
    <text class="blbl" y="${(W / 2 + fs + 1.5).toFixed(1)}" style="font-size:${fs.toFixed(1)}px">${esc(b)}</text>
    <rect class="bhit" x="${(-tw).toFixed(1)}" y="${(-W / 2 - 2).toFixed(1)}" width="${(tw * 2).toFixed(1)}" height="${(W + fs + 5).toFixed(1)}"/>
  </g>`;
}

function renderBldg() {
  const s = S();
  const hv = hideoutVis();
  BLDG_HOLES = [];
  let html = '';
  E.ORDER.forEach(k => {
    const d = E.DIST[k];
    if (!d) return;
    const items = (d.bldg || []).map(b => ({ b, cls: SPECIAL_B.includes(b) ? 'sp' : '' }));
    if (k === s.hideout && hv.show) items.push({ b: '窝点', cls: 'ho' + (hv.ghost ? ' ghost' : '') });
    if (!items.length) return;
    const n = items.length;
    const W = Math.max(19, Math.min(34, d.rad * 0.44));
    const gap = W + Math.max(11, W * 0.95);
    const total = n * W + (n - 1) * (gap - W);
    const x0 = d.x - total / 2 + W / 2;
    const by = d.y + d.rad * 0.55;
    items.forEach((it, j) => { html += bldgSVG(k, it.b, x0 + j * gap, by, W, it.cls); });
  });
  $('#bldg').innerHTML = html;
  syncBldgVeil();           // 新建的节点要重新上色（见函数注释）
  syncBldgHoles();          // 建筑搬了位置，mask 里的洞跟着搬
}

/* ── 地上的物品 ─────────────────────────────────────────────
   丢下的东西以前只写一句日志就没了 —— 玩家看不见、也捡不回来。
   现在它们真的有位置（S.ground），在地图上就是这个区右下角的一个小方框：
   名字写在里面，非法物品的框和字都是红的。点开能看到完整效果。 */
function renderGround() {
  const g = $('#ground');
  if (!g) return;
  const by = {};
  (S().ground || []).forEach((it, i) => {
    if (!E.DIST[it.dist]) return;
    /* 选物品期间，当前区的地面物品改由 #pick 那一层画（在棋子上层、可直接点），
       这里跳过它，否则同一件东西会在图上出现两次。见 renderPick 的注释。 */
    if (PICK && it.dist === PICK.actor.dist) return;
    (by[it.dist] = by[it.dist] || []).push({ it, i });
  });
  let html = '';
  Object.keys(by).forEach(k => {
    const d = E.DIST[k], list = by[k];
    const x0 = d.x + d.rad * 0.56;
    const H = 16, GAP = 4;
    list.slice(0, 4).forEach((o, j) => {
      const nm = o.it.name;
      const w = 10 * Array.from(nm).length + 15;
      const ill = (parseInt((E.def(nm) || {})['非法值'], 10) || 0) > 0;
      const y = d.y - 30 + j * (H + GAP);
      html += `<g class="gnd${ill ? ' bad' : ''}" data-g="${o.i}"
        transform="translate(${x0.toFixed(1)},${y.toFixed(1)})">
        <title>${esc(nm)} · ${esc(itemNote(nm))}</title>
        <rect class="gbx" x="0" y="0" width="${w}" height="${H}" rx="3"/>
        ${ill ? `<rect class="gtint" x="0" y="0" width="${w}" height="${H}" rx="3"/>` : ''}
        <text class="gtx" x="${(w / 2).toFixed(1)}" y="${H - 4.8}">${esc(nm)}</text>
      </g>`;
    });
    if (list.length > 4) {
      const w = 10 * String(list.length - 4).length + 22;
      const y = d.y - 30 + 4 * (H + GAP);
      html += `<g class="gnd more" transform="translate(${x0.toFixed(1)},${y.toFixed(1)})">
        <rect class="gbx" x="0" y="0" width="${w}" height="${H}" rx="3"/>
        <text class="gtx" x="${(w / 2).toFixed(1)}" y="${H - 4.8}">+${list.length - 4}</text></g>`;
    }
  });
  g.innerHTML = html;
  g.querySelectorAll('.gnd[data-g]').forEach(el => {
    el.onclick = (ev) => {
      ev.stopPropagation();
      /* 经手物品时点地上的一格＝选中／取消那一件（v1.6.3），
         不再打开说明框 —— 说明在抽屉里也看得到（悬停有 title）。 */
      if (PICK) return pickClickGround(+el.dataset.g);
      showGroundItem(+el.dataset.g);
    };
  });
}

function showGroundItem(i) {
  const it = (S().ground || [])[i];
  if (!it) return;
  const rows = E.ITEMS[it.name] || [];
  const ill = illOf(it.name);
  const illRow = !ill ? '' :
    `<div class="kv"><span class="k">非法值</span><span class="v" style="color:var(--c-ui-danger)">${ill}</span></div>
     <div class="note" style="margin:-2px 0 8px">每当警方角色使用它一次，警方支持度便 −${ill}（持有非法物品但不使用，就不扣支持度）。
     警方角色销毁它时，警方支持度 +1。</div>`;
  const body = `<div class="kv"><span class="k">位置</span><span class="v">${esc(it.dist)} 的地上</span></div>` + illRow
    + rows.map(r => `<div class="rulebox" style="margin-top:8px">${
      rows.length > 1 && r['用法'] && r['用法'] !== '—' ? `<b>${esc(r['用法'])}</b><br>` : ''
    }${md(r['效果'] || '')}${
      r['备注'] && r['备注'] !== '—' ? `<div class="note">${md(r['备注'])}</div>` : ''}</div>`).join('')
    + `<div style="font-size:10.5px;color:var(--c-ui-textFaint);margin-top:10px">
        用「附赠动作 → 拿取物品」来拾取它。</div>`;
  dlg(esc(it.name), body, [{ label: '知道了', cls: 'primary', fn: closeDlg }]);
}

/* 盾牌（＝有人保护）。两件事：
   ① 盾面用金色渐变，左上更亮偏白、右下回到原来的金 —— 平涂的金在深底上
      是一块死色，看不出是「金属」。
   ② 外描边内侧再压一道更细的内描边，中间露出一点点底色，像盾牌边缘的沟槽。
      做法是把同一条路径缩到 0.72 再描一次，比手工做内缩路径省事、也不会走形。 */
const SHIELD_D = 'M0,-5.4 L4.4,-3.3 L4.4,0.7 C4.4,3.3 2.2,5 0,6 C-2.2,5 -4.4,3.3 -4.4,0.7 L-4.4,-3.3 Z';
function guardMark() {
  /* 尺寸说明：棋子半径 16（SVG 用户单位），地图缩放到「全城」时 1 单位≈0.55px，
     所以这枚盾牌在屏幕上大约 7×8 像素。不能再小了 —— 更小就只剩一个点。
     真要看清内描边得放大到 200%，这没问题：它是「有没有」的提示，不是信息主体。 */
  return `<g class="guard" transform="translate(-14.5,-14.5) scale(1.15)">
    <path d="${SHIELD_D}" fill="url(#shieldGrad)"
          stroke="var(--c-tile-shieldInk)" stroke-width="1" stroke-linejoin="round"/>
    <path d="${SHIELD_D}" transform="scale(.72)" fill="none"
          stroke="var(--c-tile-shieldInner)" stroke-width=".5"
          stroke-linejoin="round" opacity=".9"/>
  </g>`;
}

/* 当前棋子本体的透明度（.tk.off 是唯一的按棋子来源）。夜幕是另一层遮罩，
   倒计时被移到夜幕之上，所以只按这一档取均值即可。 */
const TOK_OP = 0.74;
let CDPOS = [];

/* ── 携带连线（U7，v1.6.1）────────────────────────────────────
   一个被扛起来的人，地图上原来只是「挨得近一点」，看不出谁跟着谁走。
   这里补一条线，方向**从被携带者指向携带者** —— 被带走的是前者，不是后者。

   画法：同一条 d 画三条（描边 → 本体 → 流光）。
     · 描边不是装饰：这张地图上有米白的纸、有深蓝的夜，一条纯色细线在这两种底上都
       会有一半消失。先描一圈半透明黑，线在任何底色上都立得起来。
     · 流光用 stroke-dasharray 走一个长周期（4.6 秒），一截很淡的光顺着方向慢慢掠过去。
       不用箭头：箭头在「一堆圆」的画面上像 UI 控件，不像两个人在连着。
     · 画在 #tokens 的**最前面** = 所有棋子之下，谁也不遮；
       又因为它在 #tokens 里面，夜幕对它的作用和棋子完全一样（同一层遮罩）。
   配色读的是「谁扛谁」：同阵营＝自己那方的颜色；跨阵营＝束具的颜色
   （警方是冷银的手铐，黑方是棕色的绳子）。 */
const LINK_TONE = {
  'police>police': 'pp', 'mafia>mafia': 'mm',
  'police>mafia': 'pm', 'mafia>police': 'mp',
};

function linkLayer() {
  const R = 16, TRIM = R + 3, MINLEN = TRIM * 2 + 6;
  let out = '';
  S().chars.forEach(c => {
    const cid = c.st.carriedBy;
    if (!cid) return;
    const a = TOKPOS[c.id], b = TOKPOS[cid];
    if (!a || !b) return;                      // 有一头没画出来（藏起淘汰者／幽灵）
    const car = E.byId(cid);
    if (!car) return;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy);
    if (L < MINLEN) return;                    // 两个人叠在一起就没什么可连的
    const ux = dx / L, uy = dy / L;
    const x0 = a[0] + ux * TRIM, y0 = a[1] + uy * TRIM;
    const x1 = b[0] - ux * TRIM, y1 = b[1] - uy * TRIM;
    const d = `M${x0.toFixed(1)},${y0.toFixed(1)} L${x1.toFixed(1)},${y1.toFixed(1)}`;
    const tone = LINK_TONE[car.side + '>' + c.side] || 'pm';
    out += `<g class="lk ${tone}"><path class="lk-halo" d="${d}"/>`
      + `<path class="lk-line" d="${d}"/><path class="lk-flow" d="${d}"/></g>`;
  });
  return out ? `<g class="lk-layer" pointer-events="none">${out}</g>` : '';
}

/* ── 棋子跨区移动的小动画（N6 · v1.6.5）──────────────────────────
   「像把棋子从一格挪到另一格」，不是瞬移。两件事先说清楚：

   **为什么自己补帧，而不用 CSS transition。**
   SVG 的 transform 同时有「属性」和「CSS 属性」两个来源，CSS 一写就**覆盖**属性
   （v1.6.1 的缩放踩过这个坑：CSS transform 一上，棋子直接跳回原点）。
   属性又不吃 transition。所以只能 240ms、ease-out，每帧把 `translate()` 写成插值。

   **起点从哪来：从 DOM 里量，不自己记。**
   渲染前先读一遍当前每个 `.tk` 的 `transform` —— 那就是「此刻画在哪」（正在播的动画
   也算）。自己维护一份「上次坐标」的话，只要有一次渲染是「量了坐标但没播动画」
   （重复渲染、被中途取消），那份账就会和屏幕对不上，下一次移动会从错误的地方起步。
   DOM 永远是真值，所以这里每次都重新量。

   **三样东西必须一起动。**
     ① 棋子本体（#tokens 里的 .tk）；
     ② 它的倒计时那排（🩸💫 画在 #cdLayer，是**另一层** —— 不跟着动就整排散架）；
     ③ 携带连线（`.lk-layer` 画的是静态坐标）→ 播放期间整层先隐掉，播完再回来，
        否则两个人一起走过去时，线会留在原地、像被扯断。

   **三种情况不动。**
     · 距离 < 2px：同一格里的重排，动起来像抖；
     · 距离 > 420px：开局、读档、空降 —— 那不是「走了一步」；
     · 元素找不到：这一枚刚被藏起来（藏起淘汰者）或刚出现。 */
function paintedNow() {
  const out = { tok: {}, cd: {} };
  const g = $('#tokens');
  if (g) {
    g.querySelectorAll('.tk[data-id]').forEach(el => {
      const m = (el.getAttribute('transform') || '').match(/translate\(([-\d.]+),([-\d.]+)\)/);
      if (m) out.tok[el.dataset.id] = [+m[1], +m[2]];
    });
  }
  /* 倒计时那排记的是**相对棋子的偏移**，不是坐标 —— 因为重绘之后它们是新节点，
     坐标会换成新位置；能沿用的只有「相对我还差多少」这个关系。 */
  const cd = $('#cdLayer');
  if (cd) {
    cd.querySelectorAll('[data-cd]').forEach(n => {
      const id = n.dataset.cd, pos = out.tok[id];
      if (!pos) return;
      let x, y;
      if (n.tagName.toLowerCase() === 'g') {
        const m = (n.getAttribute('transform') || '').match(/translate\(([-\d.]+),([-\d.]+)\)/);
        if (!m) return;
        x = +m[1]; y = +m[2];
      } else {
        x = +n.getAttribute('x'); y = +n.getAttribute('y');
      }
      (out.cd[id] = out.cd[id] || []).push({ ox: x - pos[0], oy: y - pos[1] });
    });
  }
  return out;
}

/* 「这一次是一次跨了几格的移动」——给动画用的路线（第 2-2 轮）。
   用户实测：**一次走两步**（疾行）时，棋子的动画不对。真因很直白：
   `moveTo()` 是一格一格调 `E.move()` 的，但**只重画一次**；而插值只拿
   「重画前画在哪」和「重画后该在哪」两个点 —— 于是两格的距离被画成一条直线，
   棋子从 A 直接飞过中间那个区落到 C，看起来像瞬移，也看不出「他是绕过去的」。
   这里记下路线（起点区 ＋ 每一格），`animTokens()` 沿折线插值。
   只影响**画**：位置、日志、规则全在引擎那边，一格一格走。 */
let ROUTE_ANIM = {};

function animTokens(painted) {
  if (TOKANIM) { cancelAnimationFrame(TOKANIM); TOKANIM = 0; }
  const g = $('#tokens');
  if (!g) return;
  const lk = g.querySelector('.lk-layer');
  const cdLayer = $('#cdLayer');
  const moves = [];
  painted = painted || { tok: {}, cd: {} };
  Object.keys(TOKPOS).forEach(id => {
    const a = painted.tok[id], b = TOKPOS[id];
    /* 路线要**在这一轮就取走**（不管后面走不走这条动画）：
       以前是在「决定画」之后才取，于是一条不画的路线会留在表里，
       被下一次移动拿去用 —— 表现就是「走一格却绕了一大圈」。 */
    const route = ROUTE_ANIM[id];
    delete ROUTE_ANIM[id];
    if (!a || !b) return;
    const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
    /* 「跳太远就不插值」是给**出生／瞬移**留的：那种情况两点之间没有路。
       一次走两格本来就会跨很远（实测 车站→渔市 超过这个上限），
       所以只要手上有路线，就不再按直线距离否掉它。 */
    if (dist < 2 || (dist > 420 && !(route && route.length > 2))) return;
    const el = g.querySelector(`.tk[data-id="${id}"]`);
    if (!el) return;
    /* 只替换 translate 那一段，留住后面的 scale()（目标缩放 U3 写在属性里） */
    const tail = (el.getAttribute('transform') || '').replace(/^translate\([^)]*\)/, '');
    /* 重绘之后倒计时那排是**新节点**，按同一顺序把偏移接上去 */
    const offs = painted.cd[id] || [];
    const nodes = cdLayer ? [...cdLayer.querySelectorAll(`[data-cd="${id}"]`)] : [];
    const cds = nodes.map((n, i) => (offs[i] ? Object.assign({ n, kind: n.tagName.toLowerCase() === 'g' ? 'g' : 't' }, offs[i]) : null))
      .filter(Boolean);
    /* 折线：起点用**画面上那个点**（不是区中心 —— 一个区里站着好几个人时，
       每个人的格位都不一样），途经点用区中心（那是唯一已知的坐标），
       终点同样用画面上的点。这样中途不会「跳一下」。 */
    let pts = [[a[0], a[1]], [b[0], b[1]]];
    if (route && route.length > 2) {
      const mid = route.slice(1, -1).map(k => {
        const d = E.DIST[k];
        return d ? [d.x, d.y] : null;
      }).filter(Boolean);
      pts = [[a[0], a[1]]].concat(mid, [[b[0], b[1]]]);
    }
    const seg = [], tot = [];
    let sum = 0;
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      seg.push(L); sum += L; tot.push(sum);
    }
    moves.push({ el, a, b, tail, cds, pts, seg, tot, len: sum || 1 });
  });
  if (!moves.length) { if (lk) lk.classList.remove('lk-hold'); return; }

  if (lk) lk.classList.add('lk-hold');
  const place = (m, x, y) => {
    m.el.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})${m.tail}`);
    m.cds.forEach(o => {
      if (o.kind === 'g') {
        o.n.setAttribute('transform', `translate(${(x + o.ox).toFixed(1)},${(y + o.oy).toFixed(1)})`);
      } else {
        o.n.setAttribute('x', (x + o.ox).toFixed(1));
        o.n.setAttribute('y', (y + o.oy).toFixed(1));
      }
    });
  };
  /* 先**同步**摆回起点：不然新 DOM 会先在终点闪一帧，再跳回起点开始走。 */
  moves.forEach(m => place(m, m.a[0], m.a[1]));

  /* 走两格就走久一点：整段还是同一条缓动曲线，只是总时间按格数加。
     不给每格单独 240ms —— 那会让「一次疾行」看着像两次分开的移动。 */
  const segMax = moves.reduce((n, m) => Math.max(n, m.pts.length - 1), 1);
  const t0 = performance.now(), DUR = 240 + 120 * (segMax - 1);
  /* 折线上「走了 k（0…1）那么远」的那个点：按**长度**分，不按格数 ——
     长的一格自然走得久，短的那格不会突然窜过去。 */
  const pointOn = (m, k) => {
    const want = m.len * k;
    for (let i = 0; i < m.seg.length; i++) {
      if (want <= m.tot[i] || i === m.seg.length - 1) {
        const base = i ? m.tot[i - 1] : 0;
        const f = m.seg[i] ? Math.min(1, Math.max(0, (want - base) / m.seg[i])) : 1;
        return [m.pts[i][0] + (m.pts[i + 1][0] - m.pts[i][0]) * f,
                m.pts[i][1] + (m.pts[i + 1][1] - m.pts[i][1]) * f];
      }
    }
    return m.pts[m.pts.length - 1];
  };
  const step = (now) => {
    /* rAF 给的时间戳是**这一帧的开始**，可能比刚才的 performance.now() 还早 ——
       不夹到 0 的话第一帧会算出负进度，棋子先往回退一下。 */
    const t = Math.min(1, Math.max(0, (now - t0) / DUR));
    const k = 1 - Math.pow(1 - t, 3);          // ease-out：起步快、落位稳
    moves.forEach(m => { const p = pointOn(m, k); place(m, p[0], p[1]); });
    if (t < 1) { TOKANIM = requestAnimationFrame(step); return; }
    TOKANIM = 0;
    moves.forEach(m => place(m, m.b[0], m.b[1]));
    if (lk) lk.classList.remove('lk-hold');
  };
  TOKANIM = requestAnimationFrame(step);
}

function renderTokens() {
  const s = S();
  const g = $('#tokens');
  /* 先量「此刻画在哪」—— 必须在清 DOM 之前（N6） */
  const painted = paintedNow();
  const byD = {};
  CDPOS = [];
  Object.keys(TOKPOS).forEach(k => delete TOKPOS[k]);
  s.chars.forEach(c => {
    if (visOf(c) === 'ghost' && !GOD) return;      // 玩家视角：看不见就是看不见
    // 设置里可以「藏起已出局的」——死人堆在区里会挡住活人，
    // 监狱那一位更是常年钉在同一格。藏掉之后布局会自己让开。
    // 但**被囚禁在警察局／窝点的人不藏**：那还是活人、还救得回来（第 9 轮）。
    if (!SHOW.showOut && isOut(c)) return;
    (byD[c.dist] = byD[c.dist] || []).push(c);
  });
  let html = '';
  Object.keys(byD).forEach(k => {
    const d = E.DIST[k];
    if (!d) return;
    // 位置永远按 chars 数组顺序算 —— 位置不能因为「被扛起来」而跳格。
    const list = byD[k];
    /* 但**排格位的顺序**要先整理一遍（第 9 轮）：扛着人的和挂在他身上的必须挨着。
       layout() 是照数组顺序一格一格发的，而数组顺序是「谁先进局谁在前」——
       于是一个区里站着七八个人时，被扛的那位可能被发到三格之外，
       中间还隔着别人，看起来像「他自己走过来的」。
       ★ 只把两个人挪到一起还不够：layout() 每行 4 格（人多了 5 格）、
         且**每行各自居中**，所以「携带者在行尾、被携带的下一格＝下一行行首」
         这一对会被拉得很开（行首还是居中的那个位置）。
         所以成对的两个人要**从格位 0 起头**排 —— 一对占两个格位、行宽又是偶数，
         任何一对都不会被行尾切开。剩下的人照原顺序接在后面。 */
    const paired = [], single = [];
    list.forEach(c => {
      if (c.st.carriedBy) return;                       // 被携带的跟着携带者一起排
      (list.some(x => x.st.carriedBy === c.id) ? paired : single).push(c);
    });
    const grouped = [];
    paired.forEach(c => {
      grouped.push(c);
      list.forEach(x => { if (x.st.carriedBy === c.id) grouped.push(x); });
    });
    grouped.push(...single);
    list.forEach(c => { if (!grouped.includes(c)) grouped.push(c); });  // 携带者不在本区：兜底
    const pos = layout(d, grouped.length);
    /* 画的顺序另算：被携带的那枚排到携带者前面去（＝图层更下），
       于是他从「站在旁边」变成「挂在他背上」，而不是挡住扛他的人。
       只改绘制顺序、不改格位 —— 扛起／放下时棋子不会横跳一格。 */
    const order = grouped.map((_, i) => i)
      .sort((a, b) => (grouped[a].st.carriedBy ? 0 : 1) - (grouped[b].st.carriedBy ? 0 : 1));
    order.forEach(i => { html += tokenSVG(grouped[i], pos[i][0], pos[i][1]); });
  });
  // 连线要先算：它要用刚填好的 TOKPOS。画在最前面 → 落在所有棋子之下。
  const lk = linkLayer();
  g.innerHTML = lk + html;
  const cdLayer = $('#cdLayer');
  if (cdLayer) cdLayer.innerHTML = CDPOS.join('');
  fitHpBars(g);        // 条要跟数字一样长，只能画完再量
  animTokens(painted); // 跨区移动补一段插值（N6）—— 必须在倒计时那层填完之后

  // 可移动的区：只在「移动模式」里画。整片压一层偏青的绿（.hotfill），中间标步数。
  // 不用金边：金边和「选中」的金边撞色，分不出哪个是选中、哪个是能去。
  const hot = $('#hot');
  let hs = '';
  if (MOVE && s.act) {
    MOVE.steps.forEach((n, k) => {
      const d = E.DIST[k];
      if (!d || !d.d) return;
      hs += `<path class="hotfill" data-go="${k}" d="${d.d}"/>`;
      // 只有一步的时候不标数字：每个亮着的区都是 1，标了也没信息，还挡字。
      // 两步以上（疾行）才标 —— 和城市规划图的距离数字是同一个意思。
      if (MOVE.max > 1) {
        hs += `<g class="stepbadge" transform="translate(${d.x},${(d.y - 30 * d.s).toFixed(1)})">
          <circle r="12"/><text y="5.2">${n}</text></g>`;
      }
    });
  }
  hot.innerHTML = hs;
}

/* ── 摄像头 ───────────────────────────────────────────────────
   一个区最多一颗，但「有没有摄像头」是公开信息 —— 双方都得看得见它，才谈得上
   「黑方判断能不能拆」和「警方判断哪儿能演讲 +3」。

   画法在 v1.5.2 整个换掉了：从「一个带颜色的环 + 中心点」变成**和建筑同一套**：
   一块有面积的圆底板（上半黑 → 下半阵营色／冷灰）＋ 一枚线条画出来的镜头筒。
   理由很朴素：环没有面积，手机上一缩就剩一个点；而玩家不看图例，就永远不知道
   那是什么。面积和图标能回答「这是个东西」，配色能回答「这是哪种东西」。

   下面不写字：一个区最多一颗，写了反而像另一栋楼。 */
/* 第 2-7 轮：搜查后的三个附赠按钮标题（如「搜查后安装监控」）不换行；
   一行放不下时按 0.4px 一档缩小字号，刚好放下为止（保底 60%）。 */
function fitShrinkTitles(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('.abtn.fit .t').forEach(el => {
    el.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(el).fontSize) || 11.5;
    const min = fs * 0.6;
    let guard = 0;
    while (el.scrollWidth > el.clientWidth + 0.5 && fs > min && guard++ < 60) {
      fs -= 0.4;
      el.style.fontSize = fs.toFixed(2) + 'px';
    }
  });
}

function renderMons() {
  const g = $('#mons');
  if (!g) return;
  const policeView = eyeSide() === 'police' || GOD;
  const icon = (ICONS['监控'] || '');
  let html = '';
  E.ORDER.forEach(k => {
    const d = E.DIST[k];
    if (!d) return;
    const cam = E.camAt(k);
    if (!cam) return;
    const sky = cam.kind === 'sky';
    const feeds = E.monitorLive(k, 'police');
    /* 「画面断没断」只有警方看得懂 —— 对黑方来说，那等于「现在有没有人在盯我」，
       是他本来就不知道的事。所以只给警方／上帝视角画这个「虚线态」。 */
    const off = policeView && !feeds;
    const R = Math.max(11, Math.min(14, d.rad * 0.085));
    // 图标占圆的 1.42 倍半径：默认缩放下这一整个圆只有 15 像素，
    // 图标再小一点就只剩一团墨 —— 建筑用 0.60×边长，这里必须更满。
    const sc = ((R * 1.42) / 24).toFixed(4);
    /* v1.5.4：挪到区名右侧、略偏上，和区中心那一片棋子分开。
       区名是 text-anchor:middle、30px + .1em 字距 → 半宽约 16.5px/字，
       所以「区名右边缘」＝ 中心 x + 字数 × 16.5；再留 R + 6 的缝。
       y 跟区名同一条基线（d.y − 58×s），再抬高 3px。 */
    const x = d.x + k.length * 16.5 + R + 6;
    const y = d.y - 58 * d.s - 3;
    const tip = sky
      ? (policeView
          ? `天网摄像头（本地终端在${esc(cam.where)}）：${feeds ? '画面正被警方看着：本区所有角色对警方可见，敌方暗袭失效。' : '画面没有人在看。'}天网摄像头无法被拆除。`
          : '天网摄像头（官方，无法拆除）：画面被警方看着时，本区所有角色对警方可见，敌方暗袭失效。')
      : (policeView
          ? `普通摄像头（本地终端在此区）：${feeds ? '画面正被警方看着' : '画面没有人在看'}。黑方角色可以拆除普通摄像头，但拆除者会被明置。`
          : '此处有警方设下的普通摄像头。黑方角色可以拆除普通摄像头，但拆除者会被明置。');
    html += `<g class="mon${sky ? ' sp' : ''}${off ? ' off' : ''}" data-d="${esc(k)}" data-m="${sky ? 'sky' : 'mon'}"
      transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
      <title>${tip}</title>
      <circle class="mbox" r="${R.toFixed(1)}" fill="${sky ? 'url(#spGrad)' : 'url(#camGrad)'}"/>
      <g transform="scale(${sc}) translate(-12,-12)">${icon}</g>
      <circle class="mveil" r="${R.toFixed(1)}"/>
      <circle class="mledg" cx="0" cy="${(R * 0.62).toFixed(1)}" r="${(R * 0.26).toFixed(1)}"/>
      <circle class="mled" cx="0" cy="${(R * 0.62).toFixed(1)}" r="${(R * 0.11).toFixed(1)}"/>
      <circle class="mhit" r="${(R + 2).toFixed(1)}"/>
    </g>`;
  });
  g.innerHTML = html;
  syncBldgVeil();     // 新建的 .mveil / .mled 要重新上色（和 renderBldg 同一个理由）
}

function renderCaps() {
  const s = S();
  let html = '';
  E.ORDER.forEach(k => {
    const d = E.DIST[k];
    /* **画满原始格数**（v1.6.4）。以前这里画的是 capFull()＝原始容量减掉被炸毁的，
       于是「报社被炸掉一格」在图上等于**少画一颗**：那颗凭空消失，剩下的格子看起来
       还是满的，玩家读不出「这里原本有三格、现在被炸掉一格」。
       现在被炸毁的那几颗照画，只是涂黑 —— 一格舆论容量被摧毁，是**看得见的损失**，
       不是一次安静的减法。 */
    const n = d.cap;
    if (!n) return;
    /* 圆点间距＝直径＋4。留 2px 缝时相邻两颗还是几乎咬在一起（区一缩小，
       2px 也看不见了），再加 2px 才真的「一颗一颗」。 */
    const r = 6 * d.s;
    const w = r * 2 + 4;
    const x0 = d.x - (n - 1) * w / 2;
    const y = d.y - 40 * d.s;
    for (let i = 0; i < n; i++) {
      /* 顺序固定：先涂黑（已毁），再警，再黑，最后空。位置不动 ——
         演讲／恐吓占格时，黑的会从右往左退，而不是让整排格子重排。 */
      let cls = 'e';
      const pi = s.capsDead[k], pn = s.caps[k].p, mn = s.caps[k].m;
      if (i < pi) cls = 'x';
      else if (i < pi + pn) cls = 'p';
      else if (i < pi + pn + mn) cls = 'm';
      /* 被炸毁的那一颗：黑底 ＋ 红细叉（Q13）。叉比圆点缩进 30%，
         否则端头会从圆里长出去，看起来像一根钉子而不是一个「作废」。 */
      const xm = cls === 'x'
        ? `<path class="xm" d="M${(-r * .52).toFixed(2)},${(-r * .52).toFixed(2)} L${(r * .52).toFixed(2)},${(r * .52).toFixed(2)} M${(r * .52).toFixed(2)},${(-r * .52).toFixed(2)} L${(-r * .52).toFixed(2)},${(r * .52).toFixed(2)}"/>`
        : '';
      html += `<g class="capdot" transform="translate(${(x0 + i * w).toFixed(1)},${y})"><circle class="${cls}" r="${r}"/>${xm}</g>`;
    }
  });
  $('#caps').innerHTML = html;
}

/* ─────────────────────────── 功能栏 ─────────────────────────── */
/* 「在哪个区」前面那个小图钉。原来是一个 emoji —— emoji 的字重、大小、
   基线都由字体决定，在 42px 的名片里和旁边的字永远对不齐，而且各家系统画得都不一样。
   换成和内联图标同一套描边字形（#i-pin），大小和颜色都能由 CSS 定。 */
const PIN = `<svg class="pin" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><use href="#i-pin"/></svg>`;

const armorOf = (c) => c.equip.reduce((t, e) => t + (e.dur || 0), 0);
const hpWithArmor = (c) => `${c.hp}${armorOf(c) ? ` (+${armorOf(c)})` : ''}/${c.maxHp}`;

/* 关在监狱（那栋楼在新城）＝已入狱、被移出对局；关在警察局或窝点只是被囚禁。
   两者不是同义词：前者是后者的真子集。判据用「那区有没有监狱」，不写死区名。 */
const inPrison = (c) => !!(c && c.st.jailed && c.jailDist
  && E.BLDG_AT(c.jailDist).includes('监狱'));

/* 「已经出局」和「暂时关着」是两件事（第 9 轮）。
   出局 = 死亡，或者**囚入监狱**（关进去就再也救不回来，§9.1）。
   关在警察局或窝点只是被囚禁 —— 那两个人还救得回来，窝点里那位甚至还会死在里面。
   所以设置项「显示已被淘汰的角色」只该藏**出局**的人；
   以前它把 `st.jailed` 整个当真，于是一个还等着被救的同伙凭空从地图和名单上消失。
   ★ 判断只写在这里，地图、候选名单、设置里那一下清焦点都调它。 */
const isOut = (c) => !!(c && (c.st.dead || inPrison(c)));

/* ── 状态表（数据表「状态」页）────────────────────────────────────
   文案的唯一真源。代码只补三样表里写不了的东西：
     ST_TEST  这个状态**现在**成不成立（读存档字段）
     ST_VARS  徽章里的 {where}／{who} 填什么
     ST_SUF   倒计时那半个记号（💫N／🩸N／⚡／🪢）
   表里加一条状态、却没在这里补判据，界面就画不出来 ——
   无头测试会当场指出「表里有、代码里没有」。v1.6.24 起界面不再抄文案。 */
const STATES = (typeof RULES !== 'undefined' && RULES.states) || [];
const ST_DEF = {};
STATES.forEach(s => { ST_DEF[s.id] = s; });

/* 「哪个状态会给予哪个状态」—— 仍然读表：说明里写着「陷入 X 状态」的，
   就是 X 的源状态。不另立一张关系表，表改了这里跟着变。
   （「失能」那条的说明也是这么写的：「导致失能状态的源状态结束时，失能状态会同步结束」。）
   ★ 加新状态时唯一的义务：说明里用「陷入 <某个状态的名称> 状态」这句话。 */
const ST_GIVES = {};      // 源状态 id → [它给予的状态 id]
const ST_GIVEN = {};      // 被给予的状态 id → [源状态 id]
/* 说明里写「陷入A和B状态」／「陷入A、B状态」都认（第 2-3 轮新增失防之后，
   昏迷／被囚禁的说明是「陷入失能和失防状态」—— 旧解析只认单数「陷入失能状态」）。 */
STATES.forEach(s => {
  const note = String(s.note || '');
  const names = [];
  const re = /陷入([^。；\n]+?)状态/g;
  let m;
  while ((m = re.exec(note))) {
    m[1].split(/[和、，,／/]/).forEach(x => { const v = x.trim(); if (v) names.push(v); });
  }
  STATES.forEach(t => {
    if (t.id === s.id || !names.includes(t.name)) return;
    (ST_GIVES[s.id] = ST_GIVES[s.id] || []).push(t.id);
    (ST_GIVEN[t.id] = ST_GIVEN[t.id] || []).push(s.id);
  });
});

const ST_TEST = {
  revealed: c => !!c.revealed,
  hidden: c => !c.revealed,
  protected: c => E.isProtected(c),
  watching: c => !!c.watch,
  carried: c => !!c.st.carriedBy,
  subdued: c => !!c.st.restraint,
  stunned: c => !!c.st.stun,
  unconscious: c => !!c.st.down,
  dying: c => !!c.st.dying,
  captured: c => !!c.st.jailed,
  imprisoned: c => inPrison(c),
  missing: c => !!missingOf(c),
  dead: c => !!c.st.dead,
  /* 「失能」是上位词：被打懵、被铐、昏迷、被扛着、关在牢里 —— 都算。
     死人除外：他已经不在局里，不再挂这个。 */
  incapacitated: c => !c.st.dead && (E.disabled(c) || !!c.st.jailed),
  /* 失防（第 2-3 轮）：来源只有昏迷与被囚禁（数据表「失防」）。0 生命值本身只给昏迷。 */
  helpless: c => E.helpless(c),
};

const ST_VARS = {
  captured: c => ({ where: c.jailDist }),
  imprisoned: c => ({ where: c.jailDist }),
  watching: c => ({ who: (E.byId(c.watch) || {}).name || '?' }),
  carried: c => ({ who: (E.byId(c.st.carriedBy) || {}).name || '?' }),
};

const ST_SUF = {
  dying: c => `🩸${c.st.dyingN}`,
  /* 昏迷＋濒死时，昏迷那条表是**冻结**的（濒死更重，先结算它）。
     原来这里干脆不写 💫，读起来像是「昏迷没有倒计时」；
     现在把数字留着，后面缀一句「已暂停」——一句话说清两件事：
     他还有一个会醒的倒计时，只是这会儿不走。 */
  unconscious: c => (!c.st.downN ? '' : `💫${c.st.downN}${c.st.dying ? L('st.down.paused') : ''}`),
  stunned: () => '⚡',
  subdued: c => (c.st.bound ? `🪢（${c.st.bound.name}）` : '🪢'),
};

/* 把表里写的 {where}／{who} 换掉。没给值的占位符原样留着 ——
   宁可让人看见 `{who}` 知道漏了，也不要悄悄变成空字符串。 */
function stFill(s, c, id) {
  const v = (ST_VARS[id] ? ST_VARS[id](c) : null) || {};
  return String(s == null ? '' : s).replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
}
function stBadge(id, c) {
  const d = ST_DEF[id];
  /* 第 2-1 轮：两栏合并之后，只有「状态行」文本的那几条（被制伏／昏迷／濒死…）
     也要能画成徽章 —— 依次退回 badge → line → name。 */
  return d ? stFill(d.badge || d.line || d.name, c, id) : '';
}
/* 一颗徽章上写什么：表里的徽章文本 ＋ 倒计时那半个记号（第 16 轮）。
   为什么把后缀挪到徽章上：父状态被提升成徽章之后，状态行不再重复它 ——
   后缀得跟着走，否则「昏迷 💫3」就只剩一个光秃秃的「昏迷」，倒计时谁也看不见。 */
function stLabel(id, c) {
  return stBadge(id, c) + (ST_SUF[id] ? ' ' + ST_SUF[id](c) : '');
}
function stTag(id, c, dim) {
  const d = ST_DEF[id];
  if (!d) return '';
  const cls = d.color === '好' ? 'good' : (d.color === '警告' ? 'warn' : '');
  return `<button class="tag ${cls}${dim ? ' dim' : ''}" data-st="${esc(id)}" data-cid="${esc(c ? c.id : '')}">${esc(stLabel(id, c))}</button>`;
}

/* 现在真的成立的「失能源状态」（第 16 轮 S1）。规则直接读表（ST_GIVEN）。
   失踪的人不列「被 X 携带」—— 那正是他失踪的原因，写出来等于把对方亮出来。 */
function stSources(c) {
  return (ST_GIVEN.incapacitated || []).filter(id =>
    ST_TEST[id] && ST_TEST[id](c) && !(id === 'carried' && missingOf(c)));
}
/* 名片与功能栏共用：**徽章**只放上位／身份性的那几颗（明置·暗置·受保护·监视·失踪·失能），
   具体状态（昏迷／濒死／被制伏……）留给下面那行文字 —— 同一件事不写两遍。 */
/* 名字旁的记号（第 18 轮）：哪些状态长在「名字」这一列，全看数据表的「位置」。
   现在只有明置／暗置。`off` 那半档虚线用在「暗置」上 —— 暗置不是缺省状态，
   而是「别人看不见你」，虚线正好读成「没亮出来」。 */
function nameMarks(c) {
  const out = [];
  STATES.forEach(s => {
    if (s.posKind !== 'name') return;
    const t = ST_TEST[s.id];
    if (!t || !t(c)) return;
    out.push(`<span class="idmk${s.id === 'hidden' ? ' off' : ''}" data-st="${esc(s.id)}" data-cid="${esc(c.id)}">${esc(stBadge(s.id, c))}</span>`);
  });
  return out.join('');
}

/* 现在成立的状态，**一份清单**（第 2-1 轮）。
   为什么重写：以前「徽章」和「状态行」各走一遍 STATES、各有一套筛法 ——
   父状态优先后，徽章把「被制伏／昏迷／被震慑」顶了上去，状态行于是常常只剩
   一句「正常」，两栏说的其实是同一件事（用户：「界限依然模糊不清」）。
   现在**只留一排徽章**，徽章和文字摘要（功能栏、日志、导出、地图提示）
   都从这一份清单里取，顺序也一样 —— 看到的和读到的不会再打架。
   `posKind` 的用处只剩两个：`name`（长在名字旁）与 `noun`（只进帮助页）。 */
function stateList(c) {
  if (inPrison(c)) return [{ id: 'imprisoned', dim: false }];
  /* 死亡是「这个人已经不在局里」，不再往下挂一串「被囚禁 · 濒死」。 */
  if (c.st.dead) return [{ id: 'dead', dim: false }];
  const src = stSources(c).filter(id => !(id === 'carried' && missingOf(c)));
  const out = [];
  /* 去重是必须的（实测：被制伏 ＋ 昏迷 各出现两次）。原因很直白 ——
     这两条既是「失能」的源状态（在 incapacitated 那一支里被推一遍），
     自己又会在下面这一轮被推一遍。以前徽章栏只收 badge/both，同一条走不到两处；
     合并之后所有处境都走这一轮，于是必须在这儿拦。 */
  const seen = new Set();
  const add = (id, dim) => { if (seen.has(id)) return; seen.add(id); out.push({ id, dim }); };
  STATES.forEach(s => {
    if (s.posKind === 'name' || s.posKind === 'noun') return;
    const t = ST_TEST[s.id];
    if (!t || !t(c)) return;
    if (s.id === 'carried' && missingOf(c)) return;
    /* ★ 父状态优先：失能是个上位词，它永远由某个具体状态给出。
       徽章上写「被震慑」而不是抽象的「失能」—— 玩家问的是「他为什么不能动」。
       设置里要求两者都显示时，那颗「失能」淡一档跟在后面。 */
    if (s.id === 'incapacitated') {
      if (src.length) {
        src.forEach(id => add(id, false));
        if (PREFS.stBoth) add('incapacitated', true);
      } else {
        add('incapacitated', false);
      }
      return;
    }
    add(s.id, false);
  });
  return out;
}

function stateTags(c) {
  return stateList(c).map(x => stTag(x.id, c, x.dim));
}
/* ⛔ **停用中**：名片上原本还有一行「状态」文字（每段可点）。第 2-1 轮把它并进了
   徽章栏（用户：「我略微倾向于仅保留徽章栏」），于是它再没有被调用。
   ★ 第 2-2 轮用户定的规矩：**能禁用就别删**（「注释掉也比直接删掉强」）——
   所以这段代码留在这儿，一行都不删，只是没有调用点。
   想把它加回来：在 `charCard()` 里徽章那一排后面补回一行 `.kv`（键名「状态」、
   值取本函数的返回值），**同时把徽章那一排去掉** —— 两处都画就是同一件事说两遍
   （这正是当初合并它们的原因）。体检「状态一排」会在有人重新调用它时点名。 */
function stateLineHTML(c) {
  const segs = stateList(c);
  if (!segs.length) return '';
  return segs.map(x => `<span class="stlnk" data-st="${esc(x.id)}" data-cid="${esc(c.id)}">${
    esc(stFill((ST_DEF[x.id] || {}).line || (ST_DEF[x.id] || {}).badge || (ST_DEF[x.id] || {}).name || '', c, x.id))
  }</span>`).join(' · ');
}
/* 文字摘要（功能栏那一行、日志、导出、调试页都读它）。
   跟徽章栏同一份清单 —— 所以「看到的」和「读到的」永远一致。 */
function statusText(c) {
  const L2 = stateList(c).map(x => {
    const d = ST_DEF[x.id] || {};
    return stFill(d.line || d.badge || d.name || '', c, x.id)
      + (ST_SUF[x.id] ? ' ' + ST_SUF[x.id](c) : '');
  });
  return L2.length ? L2.join(' · ') : L('st.normal');
}

/* ── 徽章 / 物品点开（N3）────────────────────────────────────────
   两条都是「同一个东西，原来只是死字，现在可以点」：
   · 徽章（明置／昏迷／被制伏…）→ 念一遍规则：这状态什么意思、怎么解除
   · 持有物品 → 完整条目 + 此刻能不能就地用掉
   都用 dlg 弹，不新开组件 —— 弹层已经是玩家认识的那个「点开看」的地方。
   v1.6.24：文字从 `ST_DEF` 取（表里），按钮上只挂 id；
   以前把整段文案塞进 data-note 属性，换行与引号都得靠转义，现在不需要了。 */
function bindTags(root) {
  (root || document).querySelectorAll('[data-st]').forEach(b => {
    if (!ST_DEF[b.dataset.st]) return;
    b.onclick = (ev) => {
      ev.stopPropagation();
      stDialog(E.byId(b.dataset.cid), b.dataset.st);
    };
  });
}

/* ── 教父能力（第 18 轮 · R166）────────────────────────────────
   数据表：「每局限 1 次：被明置时，可以立即暗置自己，随后可以立即移动一步。」
   引擎在 `reveal()` 里挂 `st.gfAsk`，这里负责**问一句**。
   为什么要问：被明置通常是别人的动作造成的（举报、搜查、报道、攻击），
   黑方玩家那一刻可能正在看别处 —— 不问，他就不知道自己还有一次翻盘的机会。
   答完再问是错的：能力写的是「被明置**时**」。 */
let GF_ASKED = '';        // 已经为谁弹过这一问（关掉窗之后还会再 renderAll）
function maybeGodfather() {
  const c = S().chars.find(x => x.st && x.st.gfAsk && E.alive(x));
  if (!c) {
    GF_ASKED = '';
    /* ★ 第 20 轮：撤销／重做会把局面拨回「刚发动、还没走那一步」——
       引擎身上的 `gfStep` 旗子回来了，而地图上的高亮（AIM）是**界面**状态，
       被 clearUIOnTimeTravel 清掉了。不把这一步重新摊开，玩家就看着一条
       「可以立即移动一步」的日志，却找不到任何入口。 */
    const g = S().chars.find(x => x.st && x.st.gfStep && E.alive(x));
    if (g && !AIM && !PICK && $('#mask').hidden) gfStepPick(g.id);
    return;
  }
  if (GF_ASKED === c.id) return;
  /* 手头还有一个窗（选武器／选地区／经手物品）就先等 —— 两张窗叠着，
     「确定」到底确认哪一张会变成猜谜。那些窗一关就会再 renderAll 一次。 */
  if (!$('#mask').hidden || AIM || PICK) return;
  GF_ASKED = c.id;
  dlg(L('gf.ask.title'),
    `<div style="line-height:1.85">
      <div class="kv"><span class="k">${L('gf.ask.who')}</span><span class="v">${esc(c.name)}${nameMarks(c)}</span></div>
      <div>${L('gf.ask.body')}</div>
    </div>`,
    [{ label: L('gf.ask.use'), cls: 'primary', fn: () => { closeDlg(); gfDoUse(c.id); } },
     { label: L('gf.ask.no'), cls: 'ghost', fn: () => { closeDlg(); E.gfDecline(c.id); renderAll(); } }]);
}

/* 发动之后紧接着就是「可以立刻走一步」—— 不走也允许，所以给的是取消键，
   而不是替他挑一个区。那一步也只到邻区（能力写的是「移动一步」）。 */
function gfDoUse(id) {
  const r = E.gfUse(id);
  if (!r || r.ok === false) return toast((r && r.why) || L('gf.ask.fail'));
  renderAll();
  gfStepPick(id);
}

/* 「立刻走一步」的选区。两个入口共用：点了「发动能力」之后，以及
   **撤销把局面拨回这一刻**之后（见 maybeGodfather）。 */
function gfStepPick(id) {
  const c = E.byId(id);
  if (!c || !c.st.gfStep) return;
  /* 那一步是一次**移动**，所以高亮用「能走到哪」的青绿（'hot'），不用情报那支青柠；
     同时临时借**黑方**的眼睛 —— 教父刚把自己变回暗置，在警方视角下他是一枚幽灵，
     让黑方玩家在看不见自己的地方点一步是说不过去的（第 19 轮用户要求）。 */
  askDistrictTarget(E.DIST[c.dist].adj.slice(), L('gf.move.title'), (k) => {
    const rr = E.gfStep(id, k);
    if (!rr || rr.ok === false) return toast((rr && rr.why) || L('gf.move.fail'));
    renderAll();
  }, false, 'hot', 'mafia');
  if (AIM) AIM.dcancel = () => E.gfStepCancel(id);
}

/* 状态详情（第 16 轮 · S1 方案 C）。
   两个方向都能走：点「失能」看得见「现在是谁让他失能」，点「被震慑」看得见
   「它带来了什么」。父状态自己的效果永远在最上面 —— 玩家问「为什么」的时候
   答案在第二层，但第一层必须先说清这个状态本身是什么。
   下面那一栏比正文小一号（`.stsub`），是「它带来的」而不是主文。
   触屏友好：可点的都是行，没有任何「悬停才出现」的东西。 */
function stDialog(c, id) {
  const d = ST_DEF[id];
  if (!d) return;
  const row = (text, lab) => (text
    ? `<div class="kv"><span class="k">${L(lab)}</span><span class="v">${rich(text)}</span></div>` : '');
  const jump = (sid) => `<button class="stjump" data-st="${esc(sid)}" data-cid="${esc(c ? c.id : '')}">${esc(stLabel(sid, c))}</button>`;
  const box = (title, ids) => (ids.length ? `<div class="stsub">
      <div class="sth">${esc(title)}</div>
      ${ids.map(x => `<div class="str">${jump(x)}<span class="stn">${rich((ST_DEF[x] || {}).note || '')}</span></div>`).join('')}
    </div>` : '');
  /* 「来源」只列**此刻真的成立**的那几颗 —— 列一整套理论上的可能，
     等于让人把「他现在为什么这样」再推一遍。 */
  const srcs = c ? (ST_GIVEN[id] || []).filter(x => ST_TEST[x] && ST_TEST[x](c)) : [];
  const body = `<div style="line-height:1.85">
      ${row(d.note, 'st.dlg.effect')}${row(d.end, 'st.dlg.end')}
    </div>`
    + box(L('st.dlg.from'), srcs) + box(L('st.dlg.gives'), ST_GIVES[id] || []);
  dlg(esc(d.name || ''), body,
    [{ label: '知道了', cls: 'primary', fn: closeDlg }]);
  bindTags($('#dlg'));        // 弹窗里那几颗也能点：一路往下问到底
}

/* 一件东西对应哪个动作 —— 看数据表的「用法」和「动作标签」，不另立一张表。
   武器一律走「攻击」（选项在那里挑），炸药按用法分自爆/炸毁，药品走治疗，
   束具走制伏。认不出来就不给按钮（假证件这种本来就不用主动用）。 */
function useActionFor(vars) {
  const use = vars.map(v => v['用法'] || '');
  const tag = vars.map(v => v['动作标签'] || '');
  if (use.includes('自爆')) return 'selfdestruct';
  if (use.includes('炸毁')) return 'demolish';
  if (tag.includes('攻击')) return 'attack';
  if (tag.includes('治疗')) return 'treat';
  if (vars.some(v => String(v['效果'] || '').includes('束具'))) return 'subdue';
  return null;
}
/* 一个用法行的小标题（第 2-11 轮）：用法 → 动作标签 → 使用方式，都没有就空着。
   以前一律退回『—』，于是「绳索」那行的标题真的画出一条横线 —— 不怪玩家把它
   当成破折号 bullet。数据表里『—』是「没有这一项」的意思，不是显示字。 */
function useNameOf(v) {
  const a = v['用法'], b = v['动作标签'], c = v['使用方式'];
  const pick = (x) => (x && x !== '—') ? x : '';
  return pick(a) || pick(b) || pick(c);
}
function itemDialog(c, i) {
  const h = c.held[+i];
  if (!h) return;
  const vars = E.ITEMS[h.name] || [];
  const d = vars[0] || {};
  const ill = illOf(h.name);
  const act = useActionFor(vars);
  const ck = act ? E.check(c, act) : null;
  /* 「现在使用」只有在这个人正被激活时才有意义 —— 平时点下去只会得到一句
     「本次激活期间已经执行过动作」，那是把玩家往坑里带。 */
  const acting = !!(S().act && S().act.id === c.id);

  /* 第 2-11 轮重排：先回答「能不能用」→ 再给「效果」（字号略大、上下留白）
     → 其余信息（非法、类别）。无条件可用时「使用条件」整行不画：
     那时这一行只会是一句「可以用」——等于没说。 */
  const cond = !act ? ''
    : !acting ? `<div class="kv item-cond"><span class="k">${L('item.cond')}</span><span class="v">${L('item.cond.needAct')}</span></div>`
    : (ck && ck.ok) ? ''
    : `<div class="kv item-cond"><span class="k">${L('item.cond')}</span><span class="v">${L('item.cond.no', { why: esc((ck && ck.why) || '—') })}</span></div>`;

  /* 单效果直接写；多个用法／多个效果 → 无序列表，每条拿用法名当小标题。 */
  let eff = '';
  if (vars.length === 1) {
    eff = `<div class="kv item-eff"><span class="v">${md(vars[0]['效果'] || '—')}</span></div>`;
  } else if (vars.length > 1) {
    eff = `<div class="kv item-eff"><span class="v"><ul class="uses">${vars.map(v => {
      const nm = useNameOf(v);
      return `<li>${nm ? `<span class="uh">${esc(nm)}</span>` : ''}${md(v['效果'] || '—')}</li>`;
    }).join('')}</ul></span></div>`;
  }

  const illTxt = ill
    ? L(E.noDestroyBonus(h.name) ? 'item.illegal.nodestroy' : 'item.illegal', { n: ill })
    : L('item.legal');
  const cat = d['类别'];
  const catRow = (cat && cat !== '—')
    ? `<div class="kv item-info"><span class="k">${L('item.cat')}</span><span class="v">${esc(cat)}</span></div>` : '';
  const body = `${cond}${eff}
    <div class="kv item-info"><span class="v">${illTxt}</span></div>${catRow}`;

  const btns = [{ label: L('dlg.close'), cls: 'ghost', fn: closeDlg }];
  if (act && acting && ck && ck.ok) {
    /* 手上这件就是武器：直接用「它」进选目标，不再弹一遍武器列表。 */
    const wopts = act === 'attack' ? (ck.opts || []).filter(o => o.w === h.name) : [];
    if (wopts.length) {
      btns.push({ label: L('item.atk.btn', { w: h.name }), cls: 'primary', fn: () => {
        closeDlg();
        holdSet('attack');
        if (wopts.length === 1) return attackWith(c, wopts[0], 'attack');
        pick(L('atk.pick.use'), weaponItems(wopts), (it) => attackWith(c, wopts[it.val], 'attack'));
      } });
    } else {
      btns.push({ label: L('item.now.btn', { act: actLabel(act) }), cls: 'primary', fn: () => { closeDlg(); clickAction(act); } });
    }
  }
  dlg(esc(h.name), body, btns);
}
function bindHeld(root, c) {
  (root || document).querySelectorAll('[data-held]').forEach(b => {
    const who = c || E.byId(b.dataset.cid);
    if (!who) return;
    b.onclick = () => itemDialog(who, b.dataset.held);
  });
}

function charCard(c, withBtns) {
  const side = E.curTurn().side;
  const mine = c.side === side;
  const canAct = mine && E.canBePicked(c);
  /* 休养是另一张名单：被震慑、被关在警察局／窝点的人不能激活，但可以休养。
     两个按钮因此各有各的禁用条件，别再用同一个 canAct 管。 */
  const canRest = mine && E.canRest(c);
  const pips = Array.from({ length: c.maxHp0 }, (_, i) => {
    const on = i < c.hp;
    return `<div class="pip ${on ? 'on ' + c.side : (i >= c.maxHp ? 'dead' : '')}"></div>`;
  }).join('');
  const lostMax = c.maxHp0 - c.maxHp;
  const armor = c.equip.reduce((t, e) => t + (e.dur || 0), 0);
  const onMe = S().chars.filter(x => x.st.carriedBy === c.id);

  /* 徽章＝**此刻的全部处境**（第 2-1 轮合并：以前还分「徽章／状态行」两栏，
     父状态优先之后两栏说的往往是同一件事，用户说界限模糊）。 */
  const tags = stateTags(c);

  const equip = c.equip.length ? c.equip.map(e =>
    `<div class="itm"><span class="nm">${esc(e.name)}</span><span class="du">耐久 ${e.dur}</span></div>`).join('')
    : '<div class="itm" style="opacity:.4"><span class="nm">（无）</span></div>';
  /* 持有列表：非法物品除了红字，还要把**数字**写出来。
     「红 = 非法」只回答「能不能碰」，不回答「碰了要付几分」——
     而警方的决定恰恰是后者（毒针 1 分算得过来，短喷 3 分要掂量）。 */
  const held = c.held.length ? c.held.map((h, i) => {
    const d = E.def(h.name);
    const ill = d ? (parseInt(d['非法值'], 10) || 0) : 0;
    return `<button class="itm-btn ${ill ? 'illegal' : ''}" data-held="${i}" data-cid="${esc(c.id)}">
      <span class="nm">${esc(h.name)}</span>${
      ill ? `<span class="ill">非法${ill}</span>` : ''}${
      h.dur != null ? `<span class="go">${esc(L('held.dur', { n: h.dur }))}</span>`
        : ((d && d['效果'] && d['效果'].includes('消耗')) ? '<span class="go">一次性</span>' : '<span class="go">详情</span>')}</button>`;
  }).join('') : '<div class="itm" style="opacity:.4"><span class="nm">（无）</span></div>';

  return `
    <div class="chd">
      <div class="chip ${c.side}${c.revealed ? ' rev' : ''}"><span>${esc(E.SHORT[c.name] || c.name[0])}</span></div>
      <div style="min-width:0">
        <div class="cname">${esc(c.name)}${nmSup(c)}${nameMarks(c)}</div>
        <div class="cmeta">${esc(c.tier)} · ${esc(c.camp)} · 在&#160;${PIN}${esc(c.dist)}</div>
      </div>
    </div>
    <div class="hprow">${pips}<span class="hppt">${c.hp}${armor ? ` (+${armor})` : ''}/${c.maxHp}${lostMax ? `（上限 −${lostMax}）` : ''}</span></div>
    <div class="tags">${tags.join('')}</div>
    ${onMe.length ? `<div class="kv"><span class="k">携带</span><span class="v">${onMe.map(x => esc(x.name) + nmSup(x)).join('、')}　·　${L('drop.free')}</span></div>` : ''}
    <div class="kv"><span class="k">特性</span><span class="v">${md(c.role || '无')}${
      c.st.gfUsed ? `<span class="stlnk" style="margin-left:6px;cursor:default;text-decoration:none;color:var(--c-ui-textFaint)">${L('gf.used')}</span>` : ''}</span></div>
    <div class="sec"><div class="sech">装备位</div>${equip}</div>
    <div class="sec"><div class="sech">持有 · ${E.heldCount(c)}/${E.C.itemsHeldMax}</div>${held}</div>
    ${withBtns ? (mine ? `${putDownBtn(c)}<div class="bigrow">
      <button class="big side-${side}" id="do-act" ${canAct ? '' : 'disabled style="opacity:.35"'}>${L('side.activate')}${keyTag(L('key.k.space'))}</button>
      <button class="big ghost" id="do-rest" ${canRest ? '' : 'disabled style="opacity:.35"'}>${L('rest.title')}${keyTag('R')}</button>
    </div>` : `${putDownBtn(c)}<div style="font-size:10.5px;color:var(--c-ui-textFaint);text-align:center;padding:10px 0 0">
      这是对方的角色 —— 现在不是对方玩家的回合${E.canBePicked(c) ? '，但你可以点击该角色以查看其信息和情况' : ''}
    </div>`) : ''}
  `;
}

/* 放下（§9.4）：携带者**随时免费**把身上的人放在当前区 —— 不花动作、不花附赠动作，
   也不要求此刻有人正在激活。所以它单独一格，和「激活／休养」分开画：
   那两件是这一回合的预算，这件事不是。 */
/* 放下（§9.4）＋ 囚入（v1.5.8）。
   两颗按钮只在**本区真有一处属于他阵营的牢**时才是两颗；否则只有「放下」。
   为什么把「关不关」放在放下那一刻：扛起来是「搬」，关进去是「处置」。
   分开之后，同一个动作既能「把同伙放在地上」，也能「把俘虏送进看守所」，
   而警方还多了一条「从看守所提押到监狱」的路 —— 全都不用新增动作。 */
/* ── 两个「先藏起来，别删掉」的开关（2026-12-10 第 9 轮用户要求）──────────
   **CARD_PUTDOWN**：名片里那两颗大按钮（放下 X／囚入 Y）画在「激活／休养」
     上面，于是**这个人还没被激活**时也能按下去。可它花的是零预算，
     看起来却像「点了这一下就等于开始行动了」—— 用户实测时以为自己在指挥
     一个还没激活的人。现在这两个入口只长在**激活期间**的「自由行为」栏里
     （见 freeBox）；名片上那两颗永远不画。
     不删函数：以后若想放回名片，把这张开关翻成 true 就行
     （`#do-drop` / `#do-jail` 的绑定代码一直都在）。
   **FREE_BTN_ICON**：「自由行为 → 丢弃物品」前面那枚弯箭头。眼下二十来条动作
     都没图标，只给这一颗加，看着像别的按钮缺了什么。用户选「先不加」；
     抽屉里「待丢弃」那一列的记号**不在此列**，那个照旧画。 */
const CARD_PUTDOWN = false;
const FREE_BTN_ICON = false;

function putDownBtn(c) {
  if (!CARD_PUTDOWN) return '';
  const onMe = S().chars.filter(x => x.st.carriedBy === c.id);
  if (!onMe.length) return '';
  const who = onMe.map(x => nmTxt(x)).join('、');
  const at = E.jailOption(c, onMe[0]);          // 一次只扛得动一个人
  const jailBtn = at
    ? `<button class="big side-${c.side}" id="do-jail">${L('drop.jail', { where: at.bld })}</button>`
    : '';
  return `<div class="bigrow" style="margin-top:8px">
    <button class="big ghost" id="do-drop">${L('drop.btn', { who })}</button>${jailBtn}
  </div>`;
}
/* 「囚入」这一下走哪条路：自由行为那一栏（激活面板）和名片上的大按钮共用它。
   名片里那两颗按钮是 #do-drop / #do-jail，面板里是 data-free="putdown" / "jail" ——
   两条入口、同一套结算，不各写一份。 */
function goJail(c) {
  const onMe = S().chars.filter(x => x.st.carriedBy === c.id);
  const at = onMe.length ? E.jailOption(c, onMe[0]) : null;
  if (!at) return;
  const go = () => {
    closeDlg();
    const r = E.putDown(c.id, at.bld);
    if (!r.ok) return tip(r.why);
    tip(L('drop.jail.ok', { where: at.bld, who: idTxt(onMe[0]) }));
    renderAll();
  };
  /* ★ 第 2-2 轮：**一律先弹窗**。用户的要求是「按快捷键时本身无需二次确认，
     让囚入这一行为自己的弹窗提供二次确认」——也就是说这个窗就是那道闸，
     进牢房（淘汰，救不回来）和进看守所／窝点（还能劫狱）都要问一句，
     只是问法不同：前者把「淘汰」写进正文，后者说明「还救得回来」。
     键位交给 `dlg()` 写一次（`keys`）＋ `DLG_K.hot` 让 I 也能确认 ——
     和休养（R）完全同一套路。 */
  const body = L(at.perm ? 'drop.jail.body.perm' : 'drop.jail.body',
    { who: esc(idTxt(onMe[0])), where: esc(at.bld) });
  dlg(L('drop.jail', { where: at.bld }), body,
    [{ label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
     { label: L('drop.jail.go'), cls: 'primary', fn: go, keys: 'I 或 Enter' }]);
  /* I 是这颗按钮的第二个键：`DLG_K.hot` 由 dlg 的按键层认（见 dlgKey）。 */
  DLG_K.hot = { k: 'i', fn: go };
}

/* 放下一个人（第 21 轮）。
   ★ 本区正好有一处**属于他阵营的牢**时，放下就等于「不关他」——
     那是一个需要说一句的选择，所以提示写成「已放下 X（未将其囚禁）」。
     不是二次确认（人已经放下了），是**事后的一句警告**：错过的那颗按钮还在旁边。
   判据必须在 `putDown()` **之前**算：放下之后他就不再是「被扛着的人」，
   `jailOption()` 也就不再成立（它要求目标失能／被扛）。 */
function putDownNow(c) {
  const onMe = S().chars.filter(x => x.st.carriedBy === c.id);
  const who = onMe[0] || null;
  const at = who ? E.jailOption(c, who) : null;
  const r = E.putDown(c.id);
  if (!r.ok) return tip(r.why);
  /* 点名（第 22 轮）：以前只有「已将该角色放下」—— 扛着谁、放下的是谁，全凭记。
     同名分属两方时由 idTxt 补上「警方的」，同一方多个时带 A／B。 */
  if (!who) return;
  if (at) tip(L('drop.ok.warn', { who: idTxt(who) }));
  else tip(L('drop.ok', { who: idTxt(who) }));
  renderAll();
}

function bindPutDown(c) {
  const b = $('#do-drop');
  if (b) b.onclick = () => putDownNow(c);
  const j = $('#do-jail');
  if (j) j.onclick = () => goJail(c);
}

/* ── 自由行为（v1.6.17）────────────────────────────────────────
   一栏按钮，两种东西：丢弃物品（把手上的一件或几件扔在脚下）＋ 放下携带者
   （本来免费，只是以前长在名片里，和「激活／休养」那两个花预算的按钮挨着，
   读起来像要花什么）。
   抬头就写着「自由行为」—— 所以按钮上**不写**「不消耗动作」：
   同一句话写两遍，玩家会开始怀疑第一遍。
   为什么单独一栏、不塞进附赠动作：预算不一样。附赠动作一次激活只有 1 个，
   这一栏是 0 个；混在一起，玩家会以为「丢个东西就不能再拿东西了」。 */
function freeBox(c) {
  const list = E.freeSources(c);
  if (!list || !list.length) return '';
  const ico = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" '
    + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#i-drop"/></svg>';
  return `<div class="sec" style="margin-top:10px;padding-top:9px">
      <div class="sech">${L('side.free')}</div>
      <div class="acts acts3">${list.map(b => {
        const off = b.ok === false;
        return `<button class="abtn${off ? ' dis' : ''}" data-free="${esc(b.id)}"${off
          ? ` aria-disabled="true" data-why="${esc(whyTip(b.id, b.why || L('act.off.why'), b.name))}"` : ''} title="${esc(off ? (b.why || '') : (b.s || ''))}">
        <span class="t">${(FREE_BTN_ICON && b.id === 'dropitem') ? ico : ''}${esc(b.name)}${keyBadge(b.id)}</span><span class="s">${
          hintTxt(off ? (b.why || '—') : b.s)}</span></button>`;
      }).join('')}</div>
    </div>`;
}

/* 一栏里的那颗按钮被点了。三条路，都不花预算：
     dropitem → 打开抽屉勾选（和销毁/拿取同一套复选框）
     putdown  → 直接把扛着的人放在当前区
     jail     → 走 goJail（必要时先确认「进监狱＝淘汰」） */
function clickFree(id, c) {
  if (!c) return;
  dropTransient();
  if (id === 'dropitem') {
    if (!c.held.length) return toast(L(PICK_NONE.drop));
    return pickStart('drop', c);
  }
  if (id === 'putdown') return putDownNow(c);
  if (id === 'jail') return goJail(c);
}

function bindCharBtns(c) {
  bindPutDown(c);
  bindTags($('#detail'));
  bindHeld($('#detail'), c);
  const a = $('#do-act'), r = $('#do-rest');
  if (a) a.onclick = () => activateChar(c);
  if (r) r.onclick = () => restDialog(c);
}

/* 激活与休养拆成独立函数（v1.6.10）：键盘的「空格／Enter＝激活」「R＝休养」
   要走同一条路。以前它们只写在这两个 onclick 里，键盘就得把那几句再抄一遍 ——
   抄第二遍的那份迟早和第一份不一样。 */
function activateChar(c) {
  FO.kind = null; FO.key = null;
  E.startAct(c.id);
  renderAll();
}
function restDialog(c) {
  /* 确认这一步只写一遍：Enter、按钮、R 三个入口都调它。
     （第 6 轮实测：按钮上写着「确定休养 (R)」，可按 R 没反应 ——
     原因就是这一句只长在按钮的 onclick 里。） */
  const go = () => {
    closeDlg(); E.rest(c.id);
    // 休养没有「结束激活」那一步，所以焦点得自己清掉：不清，这个角色会一直
    // 亮着，像是还在等他动作，而实际上这一步已经过去了。
    FO.kind = null; FO.key = null;
    renderAll();
  };
  /* ★ 第 9 轮：键位**只由 dlg() 写一次**，label 里不再自带「(R 或 Enter)」。
     上一版把键位写进 label，再让 dlg() 按「是不是键盘叫出来的」决定要不要补，
     于是鼠标打开时会补出一个「(Enter)」——「确定休养 (R 或 Enter) (Enter)」。
     现在两个来源合成一个：`keys` 交给 dlg()，它认「显示键位」这个设置；
     按钮文字就是「确定休养」四个字，不再看是谁把窗叫出来的。 */
  /* 第 2-9 轮：昏迷也能在医院休养（回满并醒来）；休养句整段搬进 文案/界面.md 的 rest.* */
  dlg(L('rest.title'), md(L('rest.body', {
    n: c.name,
    heal: L(E.atHospital(c) ? 'rest.heal.hosp' : 'rest.heal.norm'),
    stun: c.st.stun ? L('rest.stun') : '',
    wake: (c.st.down || c.st.dying) ? L('rest.wake') : '',
  })),
    [{ label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
     { label: L('rest.go'), cls: 'primary', fn: go, keys: 'R 或 Enter' }]);
  DLG_K.hot = { k: 'r', fn: go };
}

/* 结束激活：按钮和 Enter 都走这里（Enter 先过一层二次确认）。 */
function endActNow() {
  E.endAct();
  // 和休养一样：这一步过去了，不该还留着一个人亮着
  FO.kind = null; FO.key = null;
  MOVE = null;
  /* ★ 第 6 轮实测：攻击选目标时直接结束激活，那张「点击地图上发亮的棋子」
     的横幅还挂在屏幕上，地图上发光的也从「可激活的人」变成了「这一次的合法目标」。
     只把 MOVE 清掉是不够的 —— **所有**「拿在手上等一个目标」的东西都得放掉。
     同一件事在休养、投降、重开、时间倒流那几条路上也要成立，所以走同一个出口。 */
  AIM = null;
  PICK = null;
  HOLD = null;
  renderAll();
}

/* ─────────────────────────── 区 / 建筑 详情 ─────────────────────────── */
const bdef = (b) => (RULES.buildings || []).find(x => x['建筑'] === b) || {};
const isSpecial = (b) => String(bdef(b)['类别'] || '').includes('特殊');
const bCount = (b) => E.ORDER.filter(k => (E.DIST[k].bldg || []).includes(b)).length;

function capDots(k) {
  const s = S();
  const capAll = E.DIST[k].cap;             // 原始格数：被炸毁的那几颗照画（涂黑）
  const pn = s.caps[k].p, mn = s.caps[k].m, dead = s.capsDead[k];
  let html = '';
  for (let i = 0; i < capAll; i++) {
    const cls = i < dead ? 'x' : i < dead + pn ? 'p' : i < dead + pn + mn ? 'm' : 'e';
    html += `<span class="cdot ${cls}"></span>`;
  }
  return `<div class="caprow">${html}<span class="capnote">${dead + pn + mn}/${capAll}</span></div>`;
}

/* 区卡片里「在场」名单后面那一小撮红字：只报「不能正常行动」的三种。
   被制伏／被囚禁不在这里说 —— 那些在人物卡里有一整行状态。
   （原来这里调的是 STATE_TAG()，那个函数早就没了，于是「本区有人」时
     整个区卡片会抛异常、点不开。就是「有的区能看、有的区点不动」的根因。） */
function seriousTag(c) {
  if (c.st.dead) return '已死亡';
  if (c.st.dying) return '濒死';
  if (c.st.down) return '昏迷';
  return '';
}

function districtCard(k) {
  /* 卡片里的建筑按钮要靠这个变量拼 `区|楼` 的 key（R14）。
     以前只有 infoDialog 会写它 —— 于是从功能栏看区卡片时它还是上一个区的值，
     点建筑就去到了错误的地方（或者干脆不动）。 */
  CARD_DISTRICT = k;
  const d = E.DIST[k];
  const s = S();
  const capAll = d.cap;                     // 抬头写「原本有几格」
  const cap = E.capFull(k);                 // 规则文案判定用「现在还能用几格」
  const pn = s.caps[k].p, mn = s.caps[k].m, dead = s.capsDead[k];

  const hv = hideoutVis();
  const bs = (d.bldg || []).slice();
  if (k === s.hideout && hv.show) bs.push('窝点');
  const blds = bs.map(b => {
    const down = b !== '窝点' && E.isDown(k, b);
  /* 「效果一局只用一次」的楼，用掉之后整体转灰（R4）。
     只有邮局够格整栋灰：市场关了黑市还能卖公开货，整栋灰会说谎。 */
  const spent = b === BLD_NAME.postoffice && E.lookedUp(k);
  /* 市场只挂一个「黑市已关」的角标（R4 · 丙）。 */
  const mb = b === BLD_NAME.market && S().blackMarketOpen === false;
    const ho = b === '窝点';
    const sp = ho || isSpecial(b);
    return `<button class="bl${sp ? ' sp' : ''}${ho ? ' ho' : ''}${down ? ' down' : ''}" data-b="${esc(b)}">
      <span class="bl-n">${esc(b)}</span>
      <span class="bl-s">${down ? '已炸毁' : ho ? (hv.ghost ? '黑方窝点（未确认）' : '黑方窝点') : sp ? '特殊' : '普通'}</span></button>`;
  }).join('') || '<span style="color:var(--c-ui-textFaint);font-size:11px">这一区没有建筑</span>';

  const ppl = s.chars.filter(c => c.dist === k && (GOD || visOf(c) !== 'ghost'));
  const pplHtml = ppl.length ? ppl.map(c => {
    const ghost = visOf(c) === 'ghost';
    const st = seriousTag(c);
    return `<button class="pp ${c.side}${ghost ? ' ghost' : ''}" data-id="${c.id}">
      <span class="pp-n">${esc(nmTxt(c))}${ghost ? '　<i style="font-style:normal;color:var(--c-ui-textFaint)">幽灵</i>' : ''}${st ? `　<span style="color:var(--c-ui-danger)">${st}</span>` : ''}</span>
      <span class="pp-s">${c.hp}/${c.maxHp}</span></button>`;
  }).join('') : '<span style="color:var(--c-ui-textFaint);font-size:11px">现在没有人在这一区</span>';

  const adj = (d.adj || []).map(a => `<button class="bl" data-goto="${esc(a)}">
      <span class="bl-n">${esc(a)}</span><span class="bl-s">${E.capFull(a)} 格</span></button>`).join('');

  /* 摄像这一块 v1.5 起对**双方都说实话**：有没有摄像头是公开的。
     唯一还分视角的是「画面通不通」——那取决于三处官方建筑里有没有能动的警方，
     对黑方来说等于「这个区现在有没有人盯着我」。
     终端也提，但它只是位置：天网在它自己那栋楼，普通摄像都在警察局。 */
  const policeView = eyeSide() === 'police' || GOD;
  const cam = E.camAt(k);
  const feeds = E.monitorLive(k, 'police');   // 本区画面能否访问（v1.5.5）
  const camTxt = !cam ? '没有摄像头'
    : cam.kind === 'sky'
      ? (policeView
          ? `天网摄像头（本地终端在${cam.where}）。${feeds ? '画面可被访问：本区或警察局内当前存在未失能的警方角色' : '画面无法被访问：本区和警察局内当前都不存在未失能的警方角色'}`
          : '天网摄像头（官方，无法拆除）：画面被警方看着时，本区所有角色对警方可见，敌方暗袭失效。')
      : (policeView
          ? `普通摄像头（本地终端在${k}）。${feeds ? '画面可被访问：本区或警察局内当前存在未失能的警方角色' : '画面无法被访问：本区和警察局内当前都不存在未失能的警方角色'}`
          : '**普通摄像头**：黑方角色可以拆除，但拆除者会被**明置**。');

  /* 天网是否存在只看建筑（公开），**是否生效**要看有没有画面 ——
     后者对黑方是未知的，所以黑方视角不给「未生效」这种话。 */
  const hasSky = !!E.SKYNET[k];
  const skyTxt = policeView
    ? (hasSky
        ? `本区有特殊建筑（${E.SKYNET[k]}），其中有**无法被拆除**的天网摄像头。`
        : '本区不存在天网摄像头。')
    : '';
  /* ★ 这两句里带着 markdown 的 `**`（「**天网摄像头无法被拆除。**」）。
     以前是直接拼进模板的 —— 于是玩家在区卡片上看见的是两个星号，
     正是用户截图里圈出来的「生 markdown」。一律交给 rich() 过一遍：
     粗体、转义、换行它都管，这里只负责用 `\n` 断行。 */
  const monLine = md(skyTxt ? `${camTxt}\n${skyTxt}` : camTxt);

  return `
    <div class="dhd">
      <div class="dtitle">${esc(k)}</div>
      <div class="cmeta">${L(dead ? 'cap.meta.dead' : 'cap.meta', {
        dense: esc(d.dense), n: capAll, dead, used: pn + mn, p: pn, m: mn })}</div>
    </div>
    ${capDots(k)}
    <div class="kv" style="margin-top:7px"><span class="k">演讲</span><span class="v">${
      cap >= 2 ? '每次演讲占用 1 格舆论容量' : '若演讲，最后那格舆论容量会被占用'}</span></div>
    <div class="kv"><span class="k">恐吓</span><span class="v">${
      cap >= 2 ? '每个地区只能被恐吓一次。<br>轻度恐吓：占用 1 格舆论容量，警方支持度 –2。<br>重度恐吓：占用 2 格舆论容量，警方支持度 –3。'
               : '每个地区只能被恐吓一次。<br>轻度恐吓：占用最后那格舆论容量，警方支持度 –2。<br>此处的剩余舆论容量不足以进行重度恐吓。'}</span></div>
    <div class="kv"><span class="k">监视</span><span class="v">${monLine}</span></div>

    <div class="sec"><div class="sech">建筑 · 点击查看规则</div><div class="blrow">${blds}</div></div>
    <div class="sec"><div class="sech">在场 · ${ppl.length}</div><div class="pplist">${pplHtml}</div></div>
    <div class="sec"><div class="sech">相邻 ${(d.adj || []).length} 区</div><div class="blrow">${adj}</div></div>
    <div style="font-size:10px;color:var(--c-ui-textFaint);margin-top:12px;line-height:1.7">
      再次点击该区域（或点击地图空白处／按 Esc 键）取消选中。</div>`;
}

/* 窝点不是 RULES.buildings 里的一栋楼，是黑方在开局时应定的一块地方。
   卡片单独写，免得为了它往数据表里塞一条假建筑。 */
function hideoutCard(k) {
  const s = S();
  const found = s.hideoutFound;
  const hold = s.chars.filter(c => c.st.jailed && c.jailDist === k && c.side === 'police');
  const mine = E.curTurn().side === 'mafia';
  return `
    <div class="dhd">
      <div class="btag ho">黑方密选地</div>
      <div class="dtitle">黑方窝点</div>
      <div class="cmeta">在 ${esc(k)}　·　${found
        ? '<b style="color:var(--c-ui-mafia-text)">已被警方找到</b>'
        : (mine ? '只有黑方知道它在此处' : '警方尚未找到')}</div>
    </div>
    <div class="rulebox">
      <b>关人。</b>警方角色在这里被<b>放下</b>时，可以把他囚禁在窝点（不治疗，保留原生命值）。<br>
      <b>血债。</b>把一个警方角色关进窝点，血债 +1（按动作计，只算一次）。<br>
      <b>牢里的人可以被劫走。</b>本区没有守卫时，警方角色能一次把这里的人全救出、带走。
    </div>
    <div class="sec"><div class="sech">现在囚有 ${hold.length} 人</div>
      ${hold.length ? hold.map(c => `<div class="itm"><span class="nm">${esc(nmTxt(c))}</span>
        <span class="du">${c.hp}/${c.maxHp} 生命值</span></div>`).join('')
        : '<div class="itm" style="opacity:.45"><span class="nm">（空）</span></div>'}
    </div>
    <div class="sec"><div class="sech">怎么被发现的</div>
      <div class="kv"><span class="k">找到</span><span class="v">
        警方在这一区执行<b>搜查</b>，就算找到了窝点 —— 从此它对警方明面化。</span></div>
    </div>
    <div style="font-size:10px;color:var(--c-ui-textFaint);margin-top:12px;line-height:1.7">
      教父开局位于窝点。所以「找到窝点」离「找到教父」只差一次搜查。</div>`;
}

/* 供应堆（第 7 轮）。用户的规则：**任意时刻点地图上任意一个市场**就能看还剩什么 ——
   不需要有棋子在那儿，也不消耗任何动作。所以它是建筑卡里的一段「现状」，
   不是「采购」那个动作的一部分；采购仍然只在激活的角色站在市场里时才出现。
   黑方两家都看得到（公开＋黑市），警方只看到公开 —— 黑市对警方根本不存在。
   这一段是只读的：不进 PICK、不发动作、不碰 S.market。 */
function marketStock() {
  const s = S();
  const side = E.curTurn().side;
  const mine = side === 'mafia' || GOD;
  const pack = (arr) => {
    const n = {};
    arr.forEach(x => { n[x] = (n[x] || 0) + 1; });
    return Object.keys(n).map(k => `<div class="itm"><span class="nm">${esc(k)}</span>
      <span class="du">×${n[k]}</span></div>`).join('');
  };
  const box = (title, arr) => `<div class="mstk">
      <div class="mstk-h">${title}<span class="mstk-n">${L('mkt.sec', { n: arr.length })}</span></div>
      ${arr.length ? pack(arr) : `<div class="itm" style="opacity:.45"><span class="nm">${L('mkt.none')}</span></div>`}
    </div>`;
  return `<div class="sec"><div class="sech">${L('mkt.head')}</div>
      ${box(L('mkt.pub'), s.market.public)}
      ${mine ? box(L('mkt.black'), s.market.black)
             : `<div class="mstk-note">${L('mkt.hidden')}</div>`}
      <div class="mstk-peek">${L('mkt.peek')}</div>
    </div>`;
}

function buildingCard(k, b) {
  if (b === '窝点') return hideoutCard(k);
  const def = bdef(b);
  const sp = isSpecial(b);
  const down = E.isDown(k, b);
  const n = bCount(b);
  const sibs = (E.DIST[k].bldg || []).filter(x => x !== b)
    .map(x => `<button class="bl${isSpecial(x) ? ' sp' : ''}" data-b="${esc(x)}">
      <span class="bl-n">${esc(x)}</span><span class="bl-s">${isSpecial(x) ? '特殊' : '普通'}</span></button>`).join('');

  return `
    <div class="dhd">
      <div class="btag ${sp ? 'sp' : ''}">${sp ? '特殊建筑' : '普通建筑'}</div>
      <div class="dtitle">${esc(b)}</div>
      <div class="cmeta">在 ${esc(k)}　·　全城 ${n} 座　·　${down
        ? '<b style="color:var(--c-ui-danger)">本座已炸毁</b>'
        : '正常'}</div>
    </div>
    <div class="rulebox">${md(def['规则'] || '（这一页还没登记）')}</div>
    ${b === BLD_NAME.market ? marketStock() : ''}
    <div class="sec"><div class="sech">这一座</div>
      <div class="kv"><span class="k">所在</span><span class="v">
        <button class="lnk" data-goto="${esc(k)}">${esc(k)}</button>　容量 ${E.capFull(k)} 格　${
          (E.DIST[k].adj || []).length} 个邻区</span></div>
      <div class="kv"><span class="k">状态</span><span class="v">${
        down ? '已被炸毁，所有效果失效' : '完好'}</span></div>
    </div>
    ${sibs ? `<div class="sec"><div class="sech">同一区还有</div><div class="blrow">${sibs}</div></div>` : ''}
    <div style="font-size:10px;color:var(--c-ui-textFaint);margin-top:12px;line-height:1.7">
      同名的建筑规则完全一样 —— 建筑是「类型」，不是「个体」。</div>`;
}

/* 摄像头卡片。它不是 RULES.buildings 里的一栋楼（没有「建筑」页那一条），
   但玩家会去点它 —— 所以给一张和建筑同构的卡：这是什么、管哪儿、通不通、
   拆不拆得掉、终端在哪。黑方视角少两行：「画面通没通」是他本来就不知道的事。 */
function monitorCard(k) {
  const cam = E.camAt(k);
  if (!cam) return districtCard(k);
  const sky = cam.kind === 'sky';
  const policeView = eyeSide() === 'police' || GOD;
  const feeds = E.monitorLive(k, 'police');   // 本区画面能否访问（v1.5.5 按位置判）
  const term = `${esc(k)}（本地终端；警察局的未失能警方可看全部摄像头的画面）`;
  return `
    <div class="dhd">
      <div class="btag ${sky ? 'sp' : ''}">${sky ? '天网摄像头' : '普通摄像头'}</div>
      <div class="dtitle">监控摄像头</div>
      <div class="cmeta">在 ${esc(k)}　·　${sky ? '天网摄像头无法被拆除' : '警方临时加装的摄像头'}</div>
    </div>
    <div class="rulebox">${sky
      ? '“焊在”这栋楼里的政府官方的监控系统。<b>无法被拆除</b>，也不占那 3 个名额（市政厅、警察局、监狱各有一个）。'
      : '警方临时加装的监控摄像头。<b>一处摄像头只覆盖它所在的地区</b>。这种摄像头可以被黑方角色拆除，但拆除者会被<b>明置</b>。'}</div>
    <div class="sec"><div class="sech">它看到了什么</div>
      <div class="kv"><span class="k">覆盖范围</span><span class="v">只覆盖 <b>${esc(k)}</b> 这一个区</span></div>
      <div class="kv"><span class="k">监控画面</span><span class="v">${policeView
        ? (feeds ? '可访问：本区或警察局内当前存在未失能的警方角色'
          : '<b style="color:var(--c-ui-danger)">无法访问</b>：本区和警察局内当前都不存在未失能的警方角色')
        : '监控画面当前是否正被看着，只有警方知道'}</span></div>
      <div class="kv"><span class="k">效果</span><span class="v">${policeView && !feeds
        ? '监控画面无人看着：<b>没有任何效果</b>（监控正常工作，只是没人在看）'
        : '监控画面正被看着：本区<b>所有角色都对警方可见</b>，敌方角色在本区攻击时<b>暗袭失效</b>'}</span></div>
      <div class="kv"><span class="k">终端</span><span class="v">${term}</span></div>
    </div>
    <div class="sec"><div class="sech">拆</div>
      ${sky
        ? `<div class="kv"><span class="k">结论</span><span class="v"><b>无法拆除。</b>
            黑方唯一的应对方法，就是别在这个区动手。</span></div>`
        : `<div class="kv"><span class="k">怎么拆</span><span class="v">站在 <b>${esc(k)}</b>，用一个动作来
            <b>破坏监控</b>。昼夜都行，没有其他前提。</span></div>
          <div class="kv"><span class="k">代价</span><span class="v"><b>拆除者会被明置</b> —— 镜头没了，但全城都会知道是谁拆的。</span></div>
          <div class="kv"><span class="k">拆完</span><span class="v">本区的监控被拆毁。警方之后仍然可以重新在这里安装摄像头，但代价照付（需要一个动作，仅限昼间，且警方支持度 –1）。</span></div>`}
    </div>
    <div style="font-size:10px;color:var(--c-ui-textFaint);margin-top:12px;line-height:1.7">
      每个地区至多只能安装一个监控摄像头（天网也算，所以三处特殊建筑开局就无法也不必再额外装摄像头）。
      <button class="lnk" data-goto="${esc(k)}">看 ${esc(k)} 区</button></div>`;
}

/* 把卡片挂到功能栏，并把里面的按钮接上 */
function bindCard(root) {
  const go = (fn) => () => { closeDlg(); fn(); };
  /* 「点一个地方 ＝ 打开它」（第 5 轮 P1-7）。
     ★ 为什么会坏：激活中 `applyFocus()` 会把 FO 清掉（「这会儿满屏都是能走到哪，
       压暗只会挡路」），而这里的 onclick 走的是 `focusSet()` ——
       焦点刚设上就被抹掉，于是「激活期间点区卡片里的建筑」永远没反应。
     正确做法是分工：**激活中**要的是**弹窗**（不打断手上的激活），
     平时才是「在右栏里换焦点」。这也正是地图点击本来的规则
     （`if (act) return infoDialog(...)`），卡片里的按钮照抄一遍就对了。 */
  const openAt = (kind, key) => {
    if (S().act) return infoDialog(kind, key);
    return focusSet(kind, key);
  };
  bindTags(root); bindHeld(root);
  root.querySelectorAll('[data-b]').forEach(el => {
    /* 弹窗底栏那几颗按钮也用 data-b（存的是**序号**）——
       顺手把它们也接成「跳到 区|0 号楼」，点关闭就变成了一次莫名其妙的跳转。
       所以先跳过 .ft 里的按钮。 */
    if (el.closest('.ft')) return;
    el.onclick = go(() => openAt('building', bkey(CARD_DISTRICT || '', el.dataset.b)));
  });
  /* 卡片里点一个人 ＝ **让他闪一下**，不是把他「拿起来」（R14）。
     以前这里调 focusSet('char')，那个动作会把棋子抬起来看你——在「正在看这个区
     有哪些人」的语境里，那是两件事：我是想指出「是这一个」，不是想选中他。 */
  root.querySelectorAll('[data-id]').forEach(el => {
    el.onclick = () => { closeDlg(); flashToken(el.dataset.id); };
  });
  root.querySelectorAll('[data-goto]').forEach(el => {
    el.onclick = go(() => {
      const k = el.dataset.goto;
      /* 相邻区同一条规矩：激活中点它也要有反应（开弹窗）。 */
      if (S().act) return infoDialog('district', k);
      focusDistrict(k); focusSet('district', k);
    });
  });
}
function mountCard(html) {
  const box = $('#detail');
  box.innerHTML = html;
  bindCard(box);
  return box;
}
/* 激活中不打断流程，改用弹窗看东西 */
function infoDialog(kind, key) {
  let html = '', title = '';
  if (kind === 'district') {
    CARD_DISTRICT = key; html = districtCard(key); title = key;
  } else if (kind === 'building') {
    const [k, b] = bsplit(key); CARD_DISTRICT = k; html = buildingCard(k, b); title = b;
  } else if (kind === 'monitor') {
    CARD_DISTRICT = key; html = monitorCard(key); title = '监控摄像头';
  } else {
    const c = E.byId(key);
    if (!c) return;
    html = charCard(c, false); title = nmTxt(c);
  }
  dlg(esc(title), html, [{ label: '关闭', cls: 'ghost', fn: closeDlg }],
    (root) => bindCard(root));
}
/* 让一个棋子闪两下（R14）。**不走 renderAll** —— 重绘会把刚加上的类冲掉，
   而且「指出一下」不该改变任何状态。 */
let FLASH_T = 0;
function flashToken(id) {
  const el = document.querySelector(`#tokens [data-id="${id}"]`);
  if (!el) return;
  document.querySelectorAll('#tokens .flash').forEach(x => x.classList.remove('flash'));
  void el.getBoundingClientRect();        // 断一下重排，连点同一个人也能重播
  el.classList.add('flash');
  clearTimeout(FLASH_T);
  FLASH_T = setTimeout(() => el.classList.remove('flash'), 900);
}

/* 卡片里的建筑按钮没说自己在哪个区 —— 建筑焦点要靠它拼 key */
let CARD_DISTRICT = null;

function renderDetail() {
  const s = S();
  const box = $('#detail');

  if (s.over) {
    box.innerHTML = `
      <div class="empty" style="text-align:center;padding-top:26px">
        <div style="font-family:var(--f-serif);font-size:22px;letter-spacing:.1em;color:var(--c-ui-text)">${esc(s.over.winner)}胜</div>
        <div style="margin-top:10px;line-height:1.7">${esc(s.over.why)}</div>
        <div style="margin-top:18px;font-size:11px;color:var(--c-ui-textFaint)">支持度：${E.fmtS()}  ·  血债：${s.blood}  ·  第 ${E.curTurn().day} 天</div>
      </div>`;
    return;
  }

  if (s.act) return renderActing(E.byId(s.act.id));

  if (FO.kind === 'district') {
    CARD_DISTRICT = FO.key;
    return mountCard(districtCard(FO.key));
  }
  if (FO.kind === 'building') {
    const [k, b] = bsplit(FO.key);
    CARD_DISTRICT = k;
    return mountCard(buildingCard(k, b));
  }
  if (FO.kind === 'monitor') {
    CARD_DISTRICT = FO.key;
    return mountCard(monitorCard(FO.key));
  }

  const sel = FO.kind === 'char' ? E.byId(FO.key) : null;
  if (sel) {
    box.innerHTML = charCard(sel, true);
    bindCharBtns(sel);
    return;
  }

  if (s.auto) {
    box.innerHTML = `<div class="empty">当前行动方<b>没有任何可激活或可休养的角色</b>（全部失能／被囚禁）。<br>必须直接跳过本回合。
      </div><div class="bigrow"><button class="big primary" id="do-skip">跳过本回合</button></div>`;
    $('#do-skip').onclick = () => { E.nextTurn(); renderAll(); };
    return;
  }

  const side = E.curTurn().side;
  /* 名单同理：只按「出局」藏（见 isOut）。被囚禁的人还得能被点开看——
     不然玩家没法确认他关在哪、还能不能救。 */
  const list = s.chars.filter(c => c.side === side
    && (SHOW.showOut || !isOut(c)));
  box.innerHTML = `<div class="who2">
      <button class="on ${side}" style="cursor:default">${L(side === 'police' ? 'side.police' : 'side.mafia')}</button>
    </div>
    <div class="empty" style="padding:0 0 9px">${L('side.pick')}<br>
      ${L('side.pick2')}<br>
      ${L('side.tint')}</div>
    <div class="pick">${list.map(c => `
      <button data-id="${c.id}" ${(E.canBePicked(c) || E.canRest(c)) ? '' : 'disabled'}
        style="--hp-tint:var(${c.side === 'police' ? '--c-ui-hpTintPolice'
          : c.side === 'mafia' ? '--c-ui-hpTintMafia' : '--c-ui-hpTintNeutral'});
               --hp-pct:${Math.round((c.hp / Math.max(1, c.maxHp0)) * 100)}%">
        <div class="t">${esc(c.name)}${nmSup(c)}${nameMarks(c)}<span style="font-size:10px;color:var(--c-ui-textFaint);margin-left:5px">&#160;${PIN}${esc(c.dist)}</span></div>
        <div class="s">${hpWithArmor(c)} 生命 · ${esc(statusText(c))}</div>
      </button>`).join('')}</div>`;
  box.querySelectorAll('.pick button').forEach(b => {
    b.onclick = () => selectChar(b.dataset.id, true);
  });
}

/* 激活中的紧凑卡：只留最需盯的四样 —— 谁、几血、什么状态、手上有什么 */
function compactCard(c) {
  const tags = stateTags(c);
  const held = c.held.map((h, i) => {
    const ill = illOf(h.name);
    const one = (E.def(h.name) || {})['效果'] || '';
    return `<button class="itm-btn${ill ? ' illegal' : ''}" data-held="${i}" data-cid="${esc(c.id)}" title="${esc(one.slice(0, 40))}">
      <span class="nm">${esc(h.name)}</span>${ill ? `<span class="ill">非法${ill}</span>` : ''}
      <span class="go">详情</span></button>`;
  }).join('');
  const eq = c.equip.map(e => `${e.name}(${e.dur})`);
  return `<div class="chd" style="margin-bottom:7px">
      <div class="chip ${c.side}${c.revealed ? ' rev' : ''}" style="width:34px;height:34px;font-size:15px"><span>${esc(E.SHORT[c.name] || c.name[0])}</span></div>
      <div style="min-width:0;flex:1">
        <div class="cname" style="font-size:14px">${esc(c.name)}${nmSup(c)}${nameMarks(c)}</div>
        <div class="cmeta">${esc(c.tier)} · &#160;${PIN}${esc(c.dist)}</div>
      </div>
      <div style="font-family:var(--f-digit);font-size:13px;color:${c.hp === 0 ? 'var(--c-ui-danger)' : 'var(--c-ui-textDim)'};flex:none">${hpWithArmor(c)}</div>
    </div>
    <div class="tags" style="margin:0 0 6px">${tags.join('')}</div>
    <div class="sec" style="margin:0 0 6px;padding-top:0;border-top:0">
      <div class="sech" style="margin-bottom:5px">持有 · ${E.heldCount(c)}/${E.C.itemsHeldMax}${
        eq.length ? `<span style="letter-spacing:0;color:var(--c-ui-textDim)">　装备：${esc(eq.join('、'))}</span>` : ''}</div>
      ${held || '<div style="font-size:calc(11px * var(--ui));color:var(--c-ui-textFaint)">（空手）</div>'}
    </div>`;
}

/* 名字 + 编号。tag 是「市」「巡1」这种，前缀就是名字首字——
   只有第 2 个及以后才需要编号，否则会显示成「市长市」。 */
const idxOf = (c) => String(c.tag || '').replace(E.SHORT[c.name] || '', '');
const nmTxt = (c) => c.name + (idxOf(c) ? ' ' + idxOf(c) : '');
/* 名字够不够分清一个人（第 22 轮用户要求）：
   同名多个人 → `nmTxt` 已经带 A／B；但**同名且分属两方**时，字母是各数各的，
   光看「A」还是猜不出是谁家的。那时前面补一句阵营：「警方的私家侦探」。
   用在**会被单独看到**的地方（提示条、弹窗正文）；
   功能栏／名片里本来按阵营分栏，那里只用 `nmTxt` 就够，不补。 */
const idTxt = (c) => (c && S().chars.some(x => x.id !== c.id && x.name === c.name && x.side !== c.side)
  ? L('name.camp', { camp: E.CAMP_CN[c.side] }) : '') + (c ? nmTxt(c) : '');
const nmSup = (c) => idxOf(c) ? ' ' + esc(idxOf(c)) : '';

function renderActing(c) {
  const s = S();
  const side = c.side;
  const names = ACT_GROUPS[side === 'police' ? 'police' : 'mafia']
    .filter(n => n !== 'report' || E.hasRole(c, 'reporter'))
    .filter(n => n !== 'negotiate' || E.hasRole(c, 'negotiator'))
    .filter(n => LOC_ACTIONS.indexOf(n) < 0 || E.check(c, n).ok);

  /* 「使用物品」是合出来的入口：只要治疗／炸毁建筑／自爆有一个能用，它就是可用的。
     三个都不能用时，把第一条原因写在按钮下面，玩家知道差了什么东西。 */
  const virt = (n) => {
    if (n !== 'useitem') return null;
    const acts = itemUseActs(c);
    if (!acts.length) return { ok: false, why: L('useitem.none') };
    const subs = acts.map(a => E.check(c, a));
    return subs.some(x => x.ok) ? { ok: true } : { ok: false, why: subs[0].why };
  };

  const btns = names.map(n => {
    const ck = virt(n) || E.check(c, n);
    /* 调试「透支行动」：开了之后「已用过」不再拦（第 15 轮）。
       计数器照样记，只是不再拿它当能不能点的判据。 */
    const used = s.act.action && !E.isOverdraft();
    /* 副标题折两行也会被极长的文案顶掉，所以把**完整那句**挂到 title 上：
       鼠标停一下就看得全，不用去猜省略号后面是什么。 */
    const sub = ck.ok ? (used ? L('act.used.short') : shortHint(n)) : (ck.why || '');
    /* 为什么现在做不了 —— 点了会弹这条（第 21 轮）。
       第 22 轮起它**不再等于**按钮上那行小字：小字说「哪里不成立」，
       这条说「怎样才成立」（见 whyTip）。 */
    const why = ck.ok
      ? (used ? L('act.used.why') : '')
      : whyTip(n, ck.why || L('act.off.why'), actLabel(n));
    const ok = ck.ok && !used;
    return `<button class="abtn${ok ? '' : ' dis'}" data-act="${esc(n)}"${ok ? ''
      : ` aria-disabled="true" data-why="${esc(why)}"`} title="${esc(sub.replace(/<br\s*\/?>|\\n/g, ' '))}">
      <span class="t">${esc(actLabel(n))}${keyBadge(n)}</span><span class="s">${hintTxt(sub)}</span></button>`;
  }).join('');

  const bs = E.bonusSources(c);

  // 还能走几步：单独一块、单独一个数字 —— 而且这一块**本身就是移动按钮**。
  // 这是激活时最容易被忘掉的一件事：忘了走，就等于白丢一步。
  const mv = s.act.moves;
  /* 调试「透支行动」（第 15 轮）：步数耗尽之后还能走，扣成负数也算数。
     只在设置 › 调试功能里开着的时候成立 —— 正常对局这里一个字节都不变。 */
  const over = E.isOverdraft();
  const canMove = mv > 0 || over;
  const movBox = `<button class="movbox${MOVE ? ' on' : ''}" id="do-move" ${canMove ? '' : 'disabled'}>
      <span class="n ${mv > 0 ? 'on' : 'off'}">${over && mv <= 0 ? L('side.mv.over.n', { n: mv }) : mv}</span>
      <span class="lb">${mv > 0
        ? (MOVE
          ? `${L('side.mv.ing')}<br><span style="color:var(--c-ui-textFaint)">${L('side.mv.hint')}</span>`
          : `${L('side.mv.on', { n: mv })}<br><span style="color:var(--c-ui-textFaint)">${L('side.mv.enter')}</span>`)
        : (over
          ? `${L('side.mv.over')}<br><span style="color:var(--c-ui-textFaint)">${L('side.mv.over.hint')}</span>`
          : `${L('side.mv.done')}<br><span style="color:var(--c-ui-textFaint)">${
              canStillDash(s, bs) ? L('side.mv.done2') : L('side.mv.done3')}</span>`)}</span>
      <span class="go">${MOVE ? L('side.mv.cancel') : L('side.mv.go')}</span>
    </button>`;

  const anyAct = (!s.act.action || over) && names.some(n => {
    const ck = virt(n) || E.check(c, n);
    return ck.ok;
  });
  const anyBonus = (!s.act.bonus || over) && (bs || []).some(b => b.ok !== false);
  const anyMove = canMove;
  const spent = !anyAct && !anyBonus && !anyMove;

  $('#detail').innerHTML = compactCard(c) + movBox + `
    <div class="sec" style="margin-top:10px;padding-top:9px">
      <div class="sech">${L('side.act')} · ${s.act.action ? '已用' : '可用'}</div>
      <div class="acts">${btns}</div>
    </div>
    <div class="sec" style="margin-top:10px;padding-top:9px">
      <div class="sech">${L('side.bonus')} · ${s.act.bonus ? '已用' : '可用'}</div>
      <div class="acts">${bs.map(b => {
        const off = (s.act.bonus && !E.isOverdraft()) || b.ok === false;
        const why = b.ok === false ? whyTip(b.id, b.why || L('act.off.why'), b.name)
          : L('act.bonus.used.why');
        const fit = /^after/.test(b.id);
        return `<button class="abtn${off ? ' dis' : ''}${fit ? ' fit' : ''}" data-bonus="${b.id}"${off
          ? ` aria-disabled="true" data-why="${esc(why)}"` : ''} title="${esc(b.ok === false ? (b.why || '') : (b.s || ''))}">
        <span class="t">${esc(b.name)}</span><span class="s">${
          hintTxt(b.ok === false ? (b.why || '—') : b.s)}</span></button>`;
      }).join('')}</div>
    </div>
    ${freeBox(c)}
    <div class="bigrow" style="margin-top:10px">
      <button class="big ghost" id="do-undo">${L('side.undo')}</button>
      <button class="big primary${spent ? ' glow' : ''}" id="do-end">${L('side.end')}${keyTag(L('key.k.end'))}</button>
    </div>
    <div style="font-size:10px;color:var(--c-ui-textFaint);margin-top:8px;line-height:1.7">
      ${L('side.foot')}
    </div>`;
  fitShrinkTitles($('#detail'));

  /* 点了不可用的动作 → 弹一条短提示说「为什么现在做不了」（第 21 轮）。
     以前这些按钮带 `disabled`，浏览器连 click 都不派发，玩家只能盯着那行灰字猜。
     判据只看 aria-disabled，不看 class —— 类名是给样式用的，语义只有一份。 */
  const bindBtn = (b, act) => {
    b.onclick = () => {
      if (b.getAttribute('aria-disabled') === 'true') return tip(b.dataset.why || L('act.off.why'));
      act();
    };
  };
  $('#detail').querySelectorAll('[data-act]').forEach(b => bindBtn(b, () => clickAction(b.dataset.act)));
  $('#detail').querySelectorAll('[data-bonus]').forEach(b => bindBtn(b, () => clickBonus(b.dataset.bonus)));
  $('#detail').querySelectorAll('[data-free]').forEach(b => bindBtn(b, () => clickFree(b.dataset.free, c)));
  bindTags($('#detail'));
  bindHeld($('#detail'), c);
  /* 撤销／重做一律走 clearUIOnTimeTravel：只 `renderAll()` 会把上一次的
     选区、临时视角、教父那面「已问过」的印记留在原地。 */
  const u = $('#do-undo'); if (u) u.onclick = () => {
    if (!E.undo()) return toast(L('key.noundo'));
    clearUIOnTimeTravel(); renderAll();
  };
  const mb = $('#do-move');
  if (mb) mb.onclick = () => (MOVE ? cancelMove() : startMove(c));
  const e = $('#do-end'); if (e) e.onclick = () => endActNow();
  paintHold();          // 换了一批新按钮，绿色得重新挂上去
}

/* 这一步之后，还能不能再抠出一步「疾行」来？
   两条路：动作位还没用（疾行是动作），或者（将来）某个附赠动作也能疾行。
   两条都断了，就别再吊着玩家去点「疾行」—— 那一下点下去只会挨一句「不能这样做」。 */
function canStillDash(s, bs) {
  if (E.isOverdraft()) return true;
  if (!s.act.action) return true;
  if (!s.act.bonus && (bs || []).some(b => b.id === 'dash' || b.id === 'sprint')) return true;
  return false;
}

/* 按钮上那行小字。文案在 文案/界面.md 的「动作副标题」一节，键是 act.<id>.hint。
   缺了就是空——不猜、不兜底，`python _构建/check_all.py` 会把缺的那条点名。 */
function shortHint(id) {
  const k = 'act.' + id + '.hint';
  return (typeof TEXT !== 'undefined' && TEXT[k]) || '';
}

/* ─────────────────────────── 日志 ─────────────────────────── */
/* ── 日志里那句「是谁打的」──────────────────────────────────────
   一条伤害由引擎如实记下来源（camp + id），但**写日志的人不一定有资格知道**：
   他知不知道，取决于「来源那个角色」相对于**当前行动方**看不看得见。
   暗置的杀手在夜里开枪 → 警方只读到「来源不明」；他一旦明置、或被监视、
   或被摄像拍到，同一行字就变回名字（历史日志跟着一起改，因为他现在是知道的）。
   上帝视角下全部照实写。
   只到阵营、或根本没有来源的那种，没什么可藏的，照写。 */
function srcHTML(l) {
  const src = l.src;
  if (!src || src.camp === 'none') return '';
  const side = E.curTurn().side;
  const arrow = '<i class="ar">←</i>';
  if (!src.id) {
    return `　<span class="src">${arrow}${esc(E.CAMP_CN[src.camp] || src.camp)}</span>`;
  }
  const c = E.byId(src.id);
  const known = GOD || (c && (c.side === side || E.seenBy(c, side)));
  if (known) return `　<span class="src">${arrow}${esc(c ? E.NM(c) : '已离场')}</span>`;
  return `　<span class="src unk">${arrow}${L('log.src.unknown')}</span>`;
}

function renderLog() {
  const s = S();
  const box = $('#log');
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 70;
  box.innerHTML = s.log.map(l =>
    `<div class="ln ${l.kind}"><span class="tm">${l.n == null ? '' : '#' + l.n + ' '}D${l.day}·${esc(l.slot)}</span>`
    + `<span class="ms">${l.msg}${srcHTML(l)}${l.tail || ''}</span></div>`).join('');
  $('#logn').textContent = s.log.length;
  const tln = $('#tablogn'); if (tln) tln.textContent = s.log.length;
  if (near) box.scrollTop = box.scrollHeight;
}

/* ── 导出对局日志 ─────────────────────────────────────────────
   为什么要它：实测复盘靠「打完之后把发生了什么说清楚」，而日志在界面里
   只能滚着看、还不能全选复制（手机上尤其）。以前的做法是手抄或截图 ——
   一条一条抄，抄三局就不想再测了。

   导出的是一份 **.md**：表头（时间、第几天第几回合、支持度、血债、摄像、
   结果、当时的画面设置）＋ 双方阵容表 ＋ 完整日志表。它可以被直接拖进
   任何编辑器读，也可以被下一步的复盘脚本吃。

   两个约定：
     · 日志里那些 <b> 之类会转成 markdown 的 ** —— 导出的是给人读的文本，
       不是 HTML 片段；
     · 伤害来源一律写**真实来源**（不按视角隐藏）。这是裁判记录，不是
       玩家看到的那一份 —— 复盘要的是事实。文件头里写明了这一点。 */
const P2 = (n) => String(n).padStart(2, '0');

/* HTML 日志 → markdown 纯文本。只处理日志里实际会出现的标签。 */
function mdPlain(h) {
  return String(h == null ? '' : h)
    .replace(/<b>/g, '**').replace(/<\/b>/g, '**')
    .replace(/<u>/g, '').replace(/<\/u>/g, '')
    .replace(/<i[^>]*>/g, '').replace(/<\/i>/g, '')
    .replace(/<br\s*\/?>/g, '　')
    .replace(/<span[^>]*>/g, '').replace(/<\/span>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .trim();
}
const mdCell = (x) => mdPlain(x).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function logToMd() {
  const s = S();
  const t = E.curTurn();
  const now = new Date();
  const stamp = `${now.getFullYear()}-${P2(now.getMonth() + 1)}-${P2(now.getDate())} `
    + `${P2(now.getHours())}:${P2(now.getMinutes())}`;
  const alive = s.chars.filter(c => !c.st.dead);
  const mons = s.monitors.filter(m => m.alive);
  const skyN = Object.keys(E.SKYNET || {}).length;
  const sideCn = { police: '警方', mafia: '黑方' };

  const rows = s.chars.map(c => {
    const src = c.src || '';
    return `| ${sideCn[c.side] || c.side} | ${c.name}${src ? `（${mdCell(src)}）` : ''} `
      + `| ${c.dist} | ${c.hp}/${c.maxHp} | ${c.st.dead ? '死亡' : c.revealed ? '明置' : '暗置'} `
      + `| ${mdCell(statusText(c))} |`;
  }).join('\n');

  const lines = s.log.map(l => {
    const sc = l.src && l.src.id ? (E.byId(l.src.id) ? E.byId(l.src.id).name : '已离场')
      : (l.src && l.src.camp && l.src.camp !== 'none' ? (E.CAMP_CN[l.src.camp] || l.src.camp) : '');
    const body = mdCell((l.kind === 'note' ? L('log.note.md') + ' ' : '') + (l.msg || '') + (l.tail ? '　' + l.tail : ''));
    return `| ${l.n == null ? '·' : l.n} | D${l.day}·${l.slot} | ${l.kind} | ${body}${sc ? `（← ${sc}）` : ''} |`;
  }).join('\n');

  return [
    '# 梵托拉诺 · 对局日志',
    '',
    `- **导出**：${stamp}（本机时间）`,
    `- **导出时的局面**：第 ${t.day} 天 · ${t.label}（回合 ${s.turn + 1} / ${E.SEQ ? E.SEQ.length : '?'}）`,
    `- **结果**：${s.over ? `${s.over.winner}胜 —— ${mdPlain(s.over.why)}` : '未结束'}`,
    `- **支持度** ${E.fmtS()}　**血债** ${s.blood}　**摄像** ${mons.length} 颗普通 ＋ ${skyN} 台天网`,
    `- **画面设置**：建筑 ${PREFS.bldgNight}／棋子 ${PREFS.tokNight}／界面尺寸 ${PREFS.ui}%`,
    '',
    '> 这是**裁判记录**：伤害来源一律写真实来源，不按玩家里看到的那一份隐藏。',
    '',
    `## 双方阵容（${alive.length} 人在场 / 共 ${s.chars.length} 人）`,
    '',
    '| 阵营 | 角色 | 位置 | 生命 | 明暗 | 状态 |',
    '| --- | --- | --- | --- | --- | --- |',
    rows,
    '',
    `## 日志（${s.log.length} 条）`,
    '',
    '| # | 回合 | 类型 | 事件 |',
    '| --- | --- | --- | --- |',
    lines,
    '',
  ].join('\n');
}

function saveText(name, text) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}

function exportLog() {
  const s = S(), t = E.curTurn();
  const now = new Date();
  const name = `梵托拉诺-对局-D${t.day}-${t.slot}-`
    + `${now.getFullYear()}${P2(now.getMonth() + 1)}${P2(now.getDate())}-`
    + `${P2(now.getHours())}${P2(now.getMinutes())}.md`;
  try {
    saveText(name, logToMd());
    tip(L('log.export.ok'));
  } catch (e) {
    dlg('导出失败', '浏览器拦住了下载。你可以用<b>复制</b>，把内容贴进一个 .md 文件里。',
      [{ label: '关闭', cls: 'ghost', fn: closeDlg },
       { label: '复制到剪贴板', cls: 'primary', fn: () => { copyLog(); closeDlg(); } }]);
  }
}
function copyLog() {
  const txt = logToMd();
  if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => tip(L('log.export.ok2')), () => {});
}

/* ─────────────────────────── 弹窗 ─────────────────────────── */
/* head：夹在标题与正文之间的那条东西（设置页的标签条）。
   cls ：挂在 #dlg 上的额外类。传 'fixed' 时头、标签、底栏固定，只有正文滚。 */
/* 哪一个是「确认」、哪一个是「取消」（Q16）。
   判据写在**这一个函数**里，是因为按钮的 cls 只说明它长什么样，
   不说明它是什么 —— 而键盘要知道的是「按 Enter 会发生什么」。
   · 取消：最后一个「ghost 外观 + 取消类字样」的按钮；
   · 确认：第一个 primary/warn/danger；
   · 只有一个按钮时，它就是两者（Enter 和 Esc 都关）。
   认不出来（比如一排都是 ghost 的功能项）就返回 -1：Esc 只关窗，不触发任何动作。 */
const CANCEL_TXT = /^(取消|关闭|返回|否$|算了|不要)/;
function dlgKeys(btns) {
  const n = (btns || []).length;
  if (!n) return { ok: -1, cancel: -1 };
  if (n === 1) return { ok: 0, cancel: 0 };
  let cancel = -1;
  btns.forEach((b, i) => {
    if ((b.cls || '').includes('ghost') && CANCEL_TXT.test(b.label || '')) cancel = i;
  });
  let ok = btns.findIndex((b, i) => i !== cancel && /(primary|warn|danger)/.test(b.cls || ''));
  if (ok < 0) ok = cancel === 0 ? n - 1 : 0;
  return { ok, cancel };
}

/* 当前这张弹窗的键盘状态：按钮、可选项（数字键用）。
   每次 dlg()/pick() 都重置一次 —— 弹窗是**瞬间存在**的东西，
   上一张的键位绝不能漏到下一张（比如在确认框上按 1 触发了更早的选项）。 */
/* hot：这张窗上除 Enter/Esc 之外**还认**的一个键（目前只有「休养」的 R）。
   它挂在 DLG_K 上而不是绑进 keydown 里，是因为同一个键在不同窗上意思不同 ——
   绑死了就变成「R 永远等于休养」，而休养窗之外按 R 是「救人」。 */
let DLG_K = { btns: null, ok: -1, cancel: -1, opts: null, hot: null };

function dlg(title, body, btns, mount, head, cls) {
  holdKeep();          // 还在同一个动作的流程里，别把它「落地」掉
  const m = $('#mask'), d = $('#dlg');
  d.className = 'dlg' + (cls ? ' ' + cls : '');
  const list = btns || [];
  const K = dlgKeys(list);
  DLG_K = { btns: list, ok: K.ok, cancel: K.cancel, opts: null, hot: null };
  /* 确认／取消这一对，把键位写进按钮文字里（Q16）。
     只有「真有取消」的弹窗才写 —— 一排都是功能项的弹窗，
     给它挂一个 (Esc) 是在撒谎。 */
  const mark = list.length >= 2 && K.cancel >= 0;
  d.innerHTML = `<h3>${title}</h3>${head || ''}<div class="bd">${body}</div>
    <div class="ft">${list.map((b, i) => {
      /* 按钮上的键位提示（第 9 轮）：**只在这个设置开着的时候才写**。
         设置里明明有一项「在动作名后面显示键位」，关掉它却还留着弹窗里的
         「(Enter) (Esc)」—— 那是自相矛盾。关掉就一处都不写。
         开着的时候**只说一次**：`b.keys` 是这颗按钮自己认的键
         （「确定休养」写 'R 或 Enter'），它优先于默认的 Enter／Esc；
         `b.suf === false`＝这颗按钮不要提示。以前靠 label 里手写键位再补一个，
         于是「确定休养 (R 或 Enter) (Enter)」——Enter 出现两遍。 */
      const keyStr = (!mark || !PREFS.keyHints || b.suf === false) ? ''
        : (b.keys != null ? b.keys
          : (i === K.ok ? 'Enter' : (i === K.cancel ? 'Esc' : '')));
      const suf = keyStr ? (' (' + keyStr + ')') : '';
      return `<button class="tbtn ${b.cls || ''}" data-b="${i}" ${b.disabled ? 'disabled' : ''}>${esc(b.label)}${esc(suf)}</button>`;
    }).join('')}</div>`;
  m.hidden = false;
  d.querySelectorAll('.ft button').forEach(b => {
    b.onclick = () => { const f = list[+b.dataset.b].fn; if (f) f(); };
  });
  if (mount) mount(d);
}
function closeDlg() {
  $('#mask').hidden = true;
  /* ★ S2 第③道闸（第 15 轮）：记下「刚关掉」的时刻。
     一次连按会跨过两个界面状态 —— 第一下在弹窗里＝确认，弹窗一关，
     第二下落回主界面＝结束激活。这不是手快，是**界面比手快**。
     所以主界面在关窗后的 250ms 内不认确定键（也顺手不认取消键）。 */
  DLG_CLOSED = Date.now();
  /* 这一格动作是不是就不做了？（见 holdExpire：同一轮里接着问的流程会续上） */
  holdExpire();
}
/* 弹窗最后一次关掉的时刻（0＝从没关过）。 */
let DLG_CLOSED = 0;
const DLG_ABSORB = 250;

/* 竖屏的「更多操作」下拉（Q12）。收起来这件事有三个入口
   （点外面、点其中一项、再点一次按钮），所以只留一个函数。 */
/* ── 弹窗的键盘（Q16）─────────────────────────────────────────
   一张弹窗上能按的键只有三类，写在一处，别散到各个调用点去：
     · 数字 1–9：选第几个选项（设置里可关；关掉时选项不带序号）
     · Enter   ：确认（大键盘与小键盘都认 —— `key` 都是 'Enter'）
     · Esc     ：取消；单按钮的窗（「知道了」）与纯信息窗，Esc 就是关掉
   输入框里的 Enter 不归这里管（那是「提交这一行」），所以先让路。 */
document.addEventListener('keydown', (e) => {
  const mask = $('#mask');
  if (!mask || mask.hidden) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
  const k = e.key;
  /* 小键盘那颗 Enter 在大键盘旁边，手感和小键盘的「确认」一致。
     它的 `key` 一般也是 'Enter'，但某些外接键盘／输入法会给出别的值，
     所以再认一次 `code`——用户第 7 轮明确要求「小键盘 Enter 也要工作」。 */
  /* 第 15 轮：确定键＝空格／大键盘 Enter／小键盘 Enter，取消键＝Esc／小键盘 .／
     Backspace／Delete。以前空格只是靠「按钮拿到焦点」这件浏览器默认行为生效的 ——
     焦点一丢（点过空白处），空格就变成滚页面。显式映射之后它永远是「确认」。 */
  const isEnter = k === 'Enter' || k === ' ' || e.code === 'NumpadEnter';
  const isCancel = k === 'Escape' || k === 'Backspace' || k === 'Delete'
    || e.code === 'NumpadDecimal';

  if (/^[1-9]$/.test(k) && !typing) {
    const i = (+k) - 1;
    const o = DLG_K.opts && DLG_K.opts[i];
    if (o && !o.off && o.el) {
      e.preventDefault(); e.stopImmediatePropagation();
      o.el.click();
      return;
    }
  }
  /* 输入框里的 Backspace／Delete 是「删一个字」，不许当成关窗。 */
  if (isCancel && !(typing && (k === 'Backspace' || k === 'Delete'))) {
    e.preventDefault(); e.stopImmediatePropagation();
    const b = DLG_K.btns && DLG_K.btns[DLG_K.cancel];
    if (b && b.fn) b.fn(); else closeDlg();
    return;
  }
  /* 这张窗自带的那个键（R ＝ 确定休养）。放在 Enter 之前判，两者互不影响。 */
  if (DLG_K.hot && !typing && k.toLowerCase() === DLG_K.hot.k) {
    const f = DLG_K.hot.fn;
    if (f) { e.preventDefault(); e.stopImmediatePropagation(); f(); }
    return;
  }
  if (isEnter && !typing) {
    const b = DLG_K.btns && DLG_K.btns[DLG_K.ok];
    if (!b || b.disabled || !b.fn) return;
    e.preventDefault(); e.stopImmediatePropagation();
    b.fn();
  }
}, true);

function closeMore() {
  const m = $('#moremenu');
  if (m && !m.hidden) m.hidden = true;
  const b = $('#btn-more');
  if (b) b.classList.remove('on');
}

function pick(title, items, onPick, note) {
  /* 数字键前缀（Q16）：能在设置里关掉。开着的时候序号必须写进**选项本身**，
     写在标题旁边没有用 —— 玩家的眼睛在选项上。 */
  holdKeep();
  const num = !!PREFS.numKeys && items.length > 1;
  const body = (note ? `<div style="margin-bottom:2px">${note}</div>` : '') +
    `<div class="pick">${items.map((it, i) =>
      `<button data-i="${i}" ${it.disabled ? 'disabled' : ''}>
        <div class="t">${num ? `<span class="pk-n">${i + 1}.</span>` : ''}${esc(it.t)}</div>${
          it.s ? `<div class="s">${esc(it.s)}</div>` : ''}</button>`).join('')}</div>`;
  dlg(title, body, [{ label: '取消', cls: 'ghost', fn: closeDlg }], (root) => {
    const btns = [...root.querySelectorAll('.pick button')];
    /* 只登记**能用**的选项：按 2 落到一个灰掉的按钮上，比什么都不发生更糟。 */
    DLG_K.opts = btns.map((el, i) => ({ el, off: !!items[i].disabled }));
    btns.forEach(b => {
      b.onclick = () => { closeDlg(); onPick(items[+b.dataset.i]); };
    });
  });
}

/* 多选版：勾几件都行，一次确认。
   为什么另写一个而不是给 pick 加参数：单选是「点了就走」，多选要「勾完再走」，
   两种手感的按钮布局不一样（单选整行就是一个按钮，多选整行是一个勾选框）。
   混成一个组件，两边都会变别扭。 */
function pickMany(title, items, onPick, note, okLabel) {
  holdKeep();
  const body = (note ? `<div class="pkmnote">${note}</div>` : '') +
    `<div class="picks">${items.map((it, i) =>
      `<label class="pkm${it.disabled ? ' off' : ''}">
        <input type="checkbox" data-i="${i}" ${it.disabled ? 'disabled' : ''}>
        <span class="bx"></span>
        <span class="tx"><span class="t">${esc(it.t)}</span>${
          it.s ? `<span class="s">${esc(it.s)}</span>` : ''}</span>
      </label>`).join('')}</div>`;
  dlg(title, body, [
    { label: '取消', cls: 'ghost', fn: closeDlg },
    { label: okLabel || '确认', cls: 'primary', fn: () => {
      const d = $('#dlg');
      const sel = [...d.querySelectorAll('.picks input:checked')].map(x => items[+x.dataset.i].val);
      if (!sel.length) return toast('一件都没选');
      closeDlg();
      onPick(sel);
    } },
  ]);
}

const targetItems = (pool) => (pool || []).map(t => ({
  t: nmTxt(t),
  s: `${t.tier} · ${t.hp}/${t.maxHp} 生命 · ${t.dist} · ${statusText(t)}`,
  val: t.id,
}));

/* ─────────────────────────── 动作分派 ─────────────────────────── */
/* 「同一时间只能拿起一个动作」（第 5 轮 P1-6 用户要求）。
   界面上有三种「拿在手上的东西」，同一刻只能有一样：
     · 移动 —— 地图上亮着绿色可达区；
     · 瞄准 —— 等玩家在图上点目标；
     · 经手 —— 抽屉开着、箭头挂着。
   以前它们各管各的：按了「移动」之后照样能点别的动作，绿色的区一直亮着，
   于是「点一下地图」到底算走还是算打，没有答案。
   这里是唯一的收口：任何一条动作入口进来，先把另两样撤掉。
   注意**不**在这里 renderAll —— 调用方紧接着就会走自己的下一步（多半是开弹窗），
   多画一次会把刚建好的东西冲掉一半。 */
/* 「拿在手上的动作」——动作按钮亮绿（第 6 轮）。
   两条路进这里：鼠标点了一条要选目标／选武器／再确认的动作（HOLD），
   或者键盘按了一个要二次确认的键（CFM.act）。两者在界面上是同一件事，
   所以只有一个判据 `holdId()`，按钮只认它。
   亮绿的含义和「待移动」那块绿区完全一样：**这一步已经拿起，但还没落地**。 */
let HOLD = null;        // 动作 id
let HOLD_G = 0;         // 代次：closeDlg 之后留一帧，等同一轮里的下一步接手
function holdId() { return (CFM && CFM.act) || HOLD; }
function paintHold() {
  const el = $('#detail');
  if (!el) return;
  const id = holdId();
  el.querySelectorAll('.abtn[data-act]').forEach(b => {
    b.classList.toggle('hold', !!id && b.dataset.act === id);
  });
}
function holdSet(id) { HOLD = id || null; paintHold(); }
function holdClear() { if (!HOLD) return; HOLD = null; paintHold(); }
/* 弹窗关掉之后，这一轮是不是还要接着问（选武器 → 选目标 → …）。
   同步流程里下一步会在**同一轮任务**里把 HOLD 重新挂上（holdKeep），
   所以只在「真的没人接手」时才清。用 setTimeout(0) 而不是立即清，
   是因为 closeDlg() 紧接着就要跑调用方的 onPick()。 */
function holdExpire() {
  const g = ++HOLD_G;
  setTimeout(() => { if (HOLD_G === g) holdClear(); }, 0);
}
function holdKeep() { HOLD_G++; }

function dropTransient() {
  /* ★ 第 6 轮实测：激活中点「移动」（绿区亮起），再去点「攻击」，
     绿区还亮着、还点得动。真因不是没清状态，而是清了**没有立刻擦掉画面** ——
     这里原来只写 `MOVE = null`（不发重绘），等玩家取消武器窗才发现地图在撒谎。
     现在：真撤掉了东西就重画一次。三个模式都空的时候不重画（省一次全量渲染，
     也因为调用方紧接着要开自己的弹窗，多画一次没意义）。 */
  const had = !!(MOVE || AIM || PICK);
  if (MOVE) MOVE = null;
  if (AIM) aimCancel();          // sticky 的（民众举报／特警空降）不给退，它自己会拦住
  if (PICK) pickCancel();
  holdClear();
  if (had && !(AIM || PICK)) renderAll();
}

/* 引擎递过来的「结果提示」用到的键（第 18 轮）。写成一张明表有两个用处：
   ① 死键体检扫得到它们（`L(r.toast[0])` 是动态键，扫不出来）；
   ② 以后引擎想说一句新的结果，先在这里登记 —— 忘登记就不会出声。 */
const SAY_KEYS = ['inq.say', 'lookup.say.hit', 'lookup.say.none'];

function run(fn) {
  /* 兜底：任何真正落到引擎上的动作，都不该还挂着「移动中」的绿区，
     也不该还有一格动作亮着「拿在手上」。 */
  if (MOVE) MOVE = null;
  HOLD = null;
  const r = fn();
  if (r && r.ok === false) {
    /* ★ 第 15 轮实测：追击选了「制伏」，引擎回一句「目标未失能」就 return 了 ——
       什么都没重画。于是：
         · 按钮还亮着绿（看着像这条动作还在手上）；
         · 顶上「搜查后追击 · 点击发亮的棋子」那条横幅还挂着（那一下点击已经没了）；
         · 再点棋子只是选中某人，取消按钮也没得取消。
       失败也是界面状态的变化，所以**必须重画**，并且把那格绿光擦掉。 */
    paintHold();
    renderAll();
    toast(r.why);
    return false;
  }
  renderAll();
  /* 引擎偶尔要「说一句结果」（第 18 轮）：打听／查地址只产信息、不改场面，
     那句话在日志栏里一闪就没人看了 —— 玩家真正会读的是这一条。
     引擎只递 `[文案键, 变量]`，句子在 文案/界面.md 里。 */
  if (r && r.toast && SAY_KEYS.includes(r.toast[0])) toast(L(r.toast[0], r.toast[1] || {}));
  return true;
}

/* ─────────────────────────── 轻提示 / 弹窗 ───────────────────────────
   两种说话方式，别混用：
     tip()   —— 「这一步不成立」。不需要你输入、不需要你确认，看一眼就继续。
                钉在顶栏下面正中，3 秒自己走（时长可设），右边能提前关。
                来不及看清也不要紧：同样的操作再做一遍，它就再出现一次。
     dlg()   —— 真要你读、要你选、要你确认的东西（存档去处的说明、投降、
                重开、炸楼之前那一下）。
   toast() 是**分流器**：短句走 tip，长句或指定为重的走弹窗。这样几十处
   「不能这样做」的调用点不用一个个去改，短的自然就变轻了。
   ──────────────────────────────────────────────────────────────── */
let TIP_T = 0;

/* 顶栏的真实高度 → `--top-h`（第 19 轮）。
   用户实测：短提示框「距顶栏的上边距」和「距屏幕左边的左边距」不相等。
   根因是 `.tipbox` 的 `top` 写死 46px*ui，而顶栏高度是「9px*2 内边距 ＋ 一行字」，
   字号 100% 时 44、100% 往上还会再长 —— 于是上边距 2–7px，左边距却有 22px*ui。
   现在纵向 = 顶栏高度 ＋ 那道 gap，横向 = 同一道 gap，两边必然相等。
   只在 tip() 里量：一条提示最多亮几秒，省掉一个 resize 监听器也省掉一处会失灵的记忆。 */
function syncTopH() {
  const t = document.querySelector('#app > .top');
  if (!t) return;
  /* 不取整：顶栏高度多半带小数（9px×2 内边距 ＋ 一行 1.55 倍行高），
     四舍五入会让上边距比左边距多出零点几像素 —— 既然这一轮的判据是「两边相等」，
     就别在半路把它改掉。 */
  const h = t.getBoundingClientRect().height;
  if (h > 20) document.documentElement.style.setProperty('--top-h', h.toFixed(2) + 'px');
}
/* 短提示消失时要做的事（二次确认靠它：超时／点叉号 = 取消这次操作）。
   只在「自己消失」时调用；被 hideTip 主动收掉的（Esc、按了别的键）不算 ——
   那两条路由调用方自己收尾，否则会把刚清掉的状态又清一遍。 */
let TIP_CLOSE = null;
function hideTip() {
  const box = $('#tipbox');
  if (!box || box.hidden) return;
  clearTimeout(TIP_T);
  const f = TIP_CLOSE;
  TIP_CLOSE = null;
  box.classList.remove('in');
  setTimeout(() => { if (!box.classList.contains('in')) box.hidden = true; }, 200);
  if (f) f();
}

/* tip(msg, opt) —— opt 可以是旧写法的一个毫秒数，也可以是：
     { ms, onClose, bar, label }
   ★ 第 2-2 轮（用户第一次体感实测后定的两条，都在这一个函数里）：

   ① **倒计时条只在「它真的在倒计时」时露出来** —— 也就是两种场合：
      「预览这条提示会亮多久」（设置里那一颗试演），和「等你再按一次键，
      超时就作废」（二次确认）。其余场合它只是一句会自己走开的话：
      把「还剩多久」画出来，会被读成「限时作答」——用户实测时就是这么误读的。
      → 默认 `bar:false`，那两处显式传 `bar:true`。

   ② **「提示：」只在「提醒／警告」的时候加**（「正在通过附赠动作…进行攻击」）。
      「为什么这个动作不能点」和「刚才做了什么」都不加 —— 它们本身就是答案，
      前面再顶一个「提示：」只是多两个字（用户原话：「否则显得多余」）。
      → 默认 `label:false`，提醒类显式传 `label:true`。 */
function tip(msg, opt) {
  const o = (typeof opt === 'number') ? { ms: opt } : (opt || {});
  const box = $('#tipbox'), tx = $('#tip-msg'), bar = $('#tip-bar');
  if (!box || !tx) return;
  syncTopH();               // 纵向位置跟着顶栏的真实高度走（见上面的注释）
  /* 短提示**只有一句话 ＋ 一个叉号**（2026-12-08 第 4 轮）。
     以前这里还挂过「确定／取消」两颗按钮做二次确认 —— 去掉了：
     能用鼠标的时候，玩家直接去右边栏点动作就好，凭两颗按钮再确认一遍
     既难看也多余。二次确认改由**再按一次同一个快捷键**完成。 */
  tx.innerHTML = (o.label === true
    ? `<span class="lb">${esc(L('tip.label'))}</span>` : '') + rich(msg);
  box.classList.toggle('nobar', o.bar !== true);
  box.hidden = false;
  const life = Math.max(500, o.ms || PREFS.tipMs || PREFS_DEFAULT.tipMs);
  /* 进度条：走不走、看不看得见，都听 `bar` 的。计时本身始终由下面的 setTimeout
     负责 —— 关掉进度条不会让提示多留一秒。 */
  if (o.bar === true) {
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(1)';
    void bar.offsetWidth;
    bar.style.transition = `transform ${life}ms linear`;
    bar.style.transform = 'scaleX(0)';
  }
  requestAnimationFrame(() => box.classList.add('in'));
  TIP_CLOSE = o.onClose || null;
  clearTimeout(TIP_T);
  TIP_T = setTimeout(hideTip, life);
}

/* 叉号：以前没有绑任何处理 —— 点了没反应，只能等它自己走。
   （2026-12-08 第 4 轮实测）现在它等于「提前收掉这一条」。 */
function bindTipClose() {
  const x = $('#tip-x');
  if (x) x.onclick = () => hideTip();
}

/* 报错分流：≤ 42 字按「轻提示」处理。这个数不是拍脑袋 ——
   超过两行的字，眼睛来不及在倒计时里读完，那还不如给一个要按「知道了」的弹窗。 */
const TOAST_BIG = 42;

/* toast(msg, opt)：opt 传 true ＝ 老写法「不管多短都弹窗」；
   传对象 ＝ { big, bar, label }，后两个原样交给 tip()（见 tip 的注释）。
   传对象但没写 big 时，仍然按字数分流 —— 分流规则只有这一处。 */
function toast(msg, opt) {
  const s = String(msg || '');
  const o = (opt === true) ? { big: true } : (opt || {});
  if (!o.big && s.length <= TOAST_BIG) return tip(s, o);
  dlg(L('dlg.err'), `<b>${rich(s)}</b>`, [{ label: L('dlg.ok'), cls: 'primary', fn: closeDlg }]);
}

/* 轻提示：成功、进行中这类消息。底下浮一条，几秒自己淡出，点在它身上立刻收掉。
   存档成功绝不能用 toast()——那会让人以为失败了。 */
function note(msg, sub, ms) {
  const box = $('#toaster');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'tst';
  el.innerHTML = esc(msg) + (sub ? `<span class="k">${esc(sub)}</span>` : '');
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  let done = false;
  const kill = () => {
    if (done) return;
    done = true;
    el.classList.remove('in');
    setTimeout(() => el.remove(), 240);
  };
  el.onclick = kill;
  setTimeout(kill, ms || 4600);
}

function clickAction(name) {
  /* 二次确认期间点同一颗按钮 ＝ 确认（第 6 轮用户要求）。
     以前这里会重新走一遍 clickAction，于是「再点一次」只是又弹一次同样的窗 ——
     键盘说「再按一次 5」，鼠标却没有对应的动作，两条路的手感不一样。 */
  if (CFM.fn && CFM.act === name) {
    const f = CFM.fn;
    keyCancel();
    return f();
  }
  dropTransient();
  const c = E.byId(S().act.id);
  // 「使用物品」在引擎里不存在（它只是治疗／炸毁／自爆的入口），
  // 所以必须在 E.check 之前拦下来，否则会被判成「未知动作」。
  if (name === 'useitem') { holdSet(name); return useItem(c); }

  const ck = E.check(c, name);
  if (!ck.ok) return toast(ck.why);
  /* 这一步真的「拿起来了」：按钮亮绿，直到它落地或被取消。 */
  holdSet(name);

  if (name === 'firstaid') return clickAid(c);

  switch (ck.need) {
    case 'weapon': return clickAttack(c);
    case 'target': return chooseTarget(c, ck.pool, name);
    /* v1.6.19：这一格的键从 'bind' 改成 'restraint'，跟着数据表「关键词」页
       那条的 id 走（原来表里叫 bind，代码里也跟着叫 bind）。两处一起改才算安全 ——
       它是 check() 与界面之间的一个约定，只改一边就变成「点制伏没反应、也不报错」。 */
    case 'restraint': return clickBind(c, ck);
    case 'heal': return chooseHeal(c, ck.kits);
    case 'firstaid': return chooseTarget(c, S().chars.filter(x => x.dist === c.dist && x.st.down), name);
    case 'yell': return chooseYell(c, ck);
    case 'monitor': return chooseMonitor(c);
    case 'district': return chooseDistrict(c, name);
    case 'bomb': return chooseBomb(c, ck.pool);
    case 'equip': return chooseEquip(c);
    case 'rescue': return chooseRescue(c, ck);
    case 'sabotage': return chooseSabotage(c, ck);
    case 'confirm': return confirmSelfBomb(c);
    default: return run(() => E.perform(name, {}));
  }
}

/* 攻击：武器列表里带上狙击步枪。
   狙击本来就是一个「攻击手段」，单列一项会让人以为要另花一个动作。
   两者的差别只在目标条件（狙击只能打自己正在监视的人）和致命性，
   这些都写在选项副标题里，选中的那一刻就切换目标池。 */
function clickAttack(c) {
  const ck = E.check(c, 'attack');
  if (!ck.ok) return toast(ck.why);
  /* 狙击步枪本来就在 check('攻击') 的武器表里（带 sniper 标记）。
     以前这里又补了一条同名的合成项，于是「选武器」里出现两个狙击步枪。 */
  chooseWeapon(c, ck.opts.slice(), 'attack');
}

/* after：**这一下打完要怎么结算**。不给就是「用动作攻击」。
   2026-12-08 实测（快捷键走「搜查后追击」）：这个参数以前根本不存在 ——
   `runPath()` 传了第 4 个参数，而函数只收 3 个，多出来的被静默丢掉。
   于是「附赠动作追击」打到一半拐去了 `E.perform('attack')`，也就是**动作位**；
   动作已经用掉过，就弹一句「本次激活期间已经执行过动作」然后什么都没发生，
   可瞄准态已经清了、地图还留着那一层光 —— 看起来就是「卡死、Esc 也退不出来」。 */
/* 一把武器的选项 → pick() 的行。选武器与「用{武器}攻击」共用同一份，
   副标题（伤害 · 致命性 · 射程）才不会一边改了一边没改。 */
function weaponItems(opts) {
  return opts.map((o, i) => ({
    t: o.n,
    s: `${o.dmg} 点${o.type} · ${o.lth}致命${o.sniper ? L('atk.snipe.sub')
      : (o.w === '狙击步枪' ? ' · 无视防具' : '')
      + (o.rng > 0 ? L('atk.range.sub', { n: o.rng }) : '')}`,
    val: i,
  }));
}
/* 选定一件武器之后的全部流程。抽出来只为一件事（第 2-11 轮）：
   物品详情里的「用{武器}攻击」直接复用这里 —— 两条路必须走同一套
   合法目标池、狙击流程与消耗标记，否则「从物品详情打」会绕开射程／暗袭。 */
function attackWith(c, atk, name, after) {
  /* 射程（第 11 轮 R136）：范围 0 只及同区；+1 及邻区。目标池与引擎用同一个
     `atkReach()`，免得「界面让我点、点完说不合法」。 */
  const reach = E.atkReach(c, atk.rng || 0);
  if (atk.sniper) {
    const pool = S().chars.filter(t => t.side !== c.side && E.watchSetOf(c).has(t.id) && E.alive(t) && !t.st.jailed
      && reach.includes(t.dist) && E.seenBy(t, c.side));
    if (!pool.length) return abortAct(L('atk.snipe.none'));
    return askTarget(pool, actLabel('snipe') + ' · 选目标', (tid) =>
      after ? after(tid, atk) : run(() => E.perform('snipe', { target: tid })));
  }
  atk.ignore = atk.w === '狙击步枪';
  atk.consume = !!(atk.use && atk.use['效果'] && atk.use['效果'].includes('消耗'));
  chooseTarget(c, S().chars.filter(t => reach.includes(t.dist) && t.side !== c.side && E.alive(t) && !t.st.jailed && E.seenBy(t, c.side)),
    name, (tid) => (after ? after(tid, atk) : run(() => E.perform('attack', { target: tid, atk }))));
}
function chooseWeapon(c, opts, name, after) {
  pick(L('atk.pick.weapon'), weaponItems(opts), (it) => attackWith(c, opts[it.val], name, after));
}

/* 使用物品 = 「花掉一件东西」的入口：治疗 / 炸毁建筑 / 自爆。
   自爆同时留在动作面板上单独一格 —— 它是不可逆的自杀，不该只藏在二级菜单里；
   但它花的就是手上那包炸药，所以从「使用物品」进来也说得通。
   两条路走到**同一个确认框**（confirmSelfBomb）：规则只有一份，
   不会出现「从这边进去就不用二次确认」。 */
const MED_KITS = ['治疗针', '医疗包', '绷带'];
/* 动作 → 文案键。写成一张明表，而不是在 L() 里拼前缀：
   文案体检是靠扫字面量找键的，拼出来的键它扫不到，两边就会悄悄漂移。 */
const ITEM_USE_KEY = {
  treat: 'useitem.treat',
  demolish: 'useitem.demolish',
  selfdestruct: 'useitem.selfdestruct',
};

/* v1.5.5 实测问题 4：只列**手里真有**的物品用法。
   以前 ITEM_MENU 三条全列，没炸药的人也会看到「只有黑方角色才能接通炸药的引信」，
   像是拿着一件不存在的东西。武器（枪/刀）**不进这个菜单** —— 它们只有一个正当用法：
   攻击动作。从「使用物品」进去会绕过攻击的合法目标过滤（视线/距离/明置），
   是 bug 温床；玩家心智里「开枪」也本来就是攻击，不是「用个东西」。 */
/* 手上这些物品能做哪几件事 —— 全工程唯一一份。
   面板上「使用物品」能不能点、点开有几个条目，都从这走。
   教训：v1.5.5 里菜单改成了「看手里有什么」，可用性却还在读一张早就删掉的
   旧表（ITEM_MENU），一激活就 ReferenceError，界面直接卡死。 */
function itemUseActs(c) {
  const held = c.held.map(h => h.name);
  const out = [];
  if (held.some(h => MED_KITS.includes(h))) out.push('treat');
  if (held.includes('炸药')) out.push('demolish', 'selfdestruct');
  return out;
}

function useItem(c) {
  const items = itemUseActs(c).map(a => [a, L(ITEM_USE_KEY[a])]);
  if (!items.length) return tip(L('useitem.none'));
  const menu = items.map(([act, s]) => {
    const ck = E.check(c, act);
    return { t: actLabel(act), s: ck.ok ? s : ck.why, val: act, disabled: !ck.ok };
  });
  pick(actLabel('useitem'), menu, (it) => clickAction(it.val),
    '只列出你持有的物品。武器（枪／刀）请走「攻击」动作。');
}

/* 急救：先问一句「徒手还是用东西」。
   徒手只停表、不回血；带了医疗物品的话，多数人其实想用物品（＝治疗）。
   不主动问，玩家就得自己知道「急救」和「治疗」是两件事 —— 那是规则书的事，不是界面的。 */
function clickAid(c) {
  const flow = () => {
    const pool = S().chars.filter(x => x.dist === c.dist && x.st.down && !x.st.dead && x.id !== c.id);
    const kits = c.held.filter(h => MED_KITS.includes(h.name));
    const bare = () => askTarget(pool, actLabel('firstaid') + ' · 选择目标', (tid) => run(() => E.perform('firstaid', { target: tid })));
    if (!kits.length) return bare();
    pick(actLabel('firstaid') + ' · 徒手或使用物品', [
      { t: '徒手急救', s: '濒死 🩸 停表，不恢复生命值（目标会仍处于昏迷）', val: 'bare' },
      { t: `用${kits[0].name}`, s: `${md(E.def(kits[0].name)['效果']).replace(/<[^>]+>/g, '')}${E.def(kits[0].name)['效果'].includes('消耗') ? '　会被消耗掉' : '　可复用，不消耗'}`, val: 'kit' },
    ], (it) => (it.val === 'bare' ? bare() : chooseHeal(c, kits)));
  };
  /* 急救员用**动作**去急救时，先提一句「你有更便宜的做法」。
     只提一句、不拦：他可能就是想留着附赠动作去「拿取物品」。
     所以这里只有一颗「知道了」—— 有「取消」就变成二次确认了。 */
  if (E.hasRole(c, 'paramedic'))
    return dlg(L('aid.note.title'), L('aid.note.body'),
      [{ label: L('dlg.ok'), cls: 'primary', fn: () => { closeDlg(); flow(); } }]);
  flow();
}

/* ─────────────────── 在地图上点目标 ───────────────────
   要选一个「谁」的时候，不再弹一张人名列表 —— 直接在地图上点那个人。
   牌桌上本来就是「指着那个人说：打他」，列表把这一步翻译成了文字，反而绕。
   AIM 只要活着，就代表「这一下点击是用来选目标的」，不是「选中查看」。

   两种目标池：
     pool  → 棋子 id（发阵营色的光）
     bpool → 「区 + 建筑」拼成的 key（特殊建筑发蓝光、窝点发红光、普通建筑发金光）
     dpool → 地区名（民众举报这类「点一个区」的操作）
   三者互斥；渲染时按哪个存在走哪条路。 */
let AIM = null;

function askTarget(pool, label, cb) {
  const list = (pool || []).filter(Boolean);
  if (!list.length) return abortAct(L('aim.empty.tok'));
  /* 从这一行起，提示交给顶部横幅（第 22 轮）。残留的短提示要收掉 ——
     它自带倒计时，和「请点一个目标」并排出现时，玩家会以为倒计时是时限。 */
  hideTip();
  /* 进「选目标」之前，把别的模式先撤干净（2026-12-08 实测）：
     先按 1／点「移动」，再用快捷键走「搜查后追击」，地图上那些发绿的
     「可以走到这儿」会一直亮着、还点得动 —— 一次点击到底算走还是算打？
     三个模式互斥，收口在**这一个入口**上，键盘和鼠标才不会各走一边。 */
  if (MOVE) { MOVE = null; }
  if (PICK) { pickCancel(); }
  holdKeep();                 // 仍然是「拿着这条动作，等一个目标」
  AIM = { pool: new Set(list.map(c => c.id)), label, cb };
  renderAll();
}

/* 点一栋楼：跟点人是同一套手感（能点的发亮，点一下就成）。
   参数是 [[区, 楼名], …] —— 建筑是「类型」不是「个体」，
   同一个名字在全城可能有好几座，所以必须连区一起点出来。 */
function askBuildingTarget(pairs, label, hint, cb) {
  const list = (pairs || []).filter(Boolean);
  if (!list.length) return abortAct('没有可选的建筑');
  hideTip();                    // 同 askTarget：横幅接管提示
  holdKeep();
  AIM = { bpool: new Set(list.map(([k, b]) => bkey(k, b))), label, hint, bcb: cb };
  renderAll();
}

/* 点一个地区（民众举报）：和点人、点楼同一套手感。 */
/* sticky：血债阈值事件那种「必须选」的地区点名。
   它们没有「以后再说」——跳过就等于这次事件凭空没发生（举报不作数、特警不落地），
   所以取消按钮藏掉、Esc 也挡回来。 */
/* tone：这颗高亮用什么颜色（'' ／ 'lime' ／ 'blue' ／ 'hot'）。
   eye ：临时借谁的眼睛。'police' 给血债事件（民众举报／特警空降），
         'mafia' 给教父能力（第 19 轮）——它们都是「另一个人正在做选择」，
         用错视角就等于让人在幽灵堆里点。见 EYE 的注释。 */
function askDistrictTarget(list, label, cb, sticky, tone, eye) {
  const ks = (list || []).filter(Boolean);
  if (!ks.length) return abortAct(L('aim.empty.dist'));
  hideTip();                    // 同 askTarget：横幅接管提示
  holdKeep();
  AIM = { dpool: new Set(ks), label, dcb: cb, sticky: !!sticky, tone: tone || '' };
  EYE = eye || null;
  renderAll();
}

function aimCancel() {
  if (!AIM) return;
  /* 必须选的那种（民众举报／特警空降）不给退：退了这次事件就丢了。 */
  if (AIM.sticky) return note(L('aim.must'), L('aim.must.sub'));
  const dc = AIM.dcancel;      // 「取消」在这条路上不只是关横幅，还要收掉它的旗子
  AIM = null;
  EYE = null;                  // 临时借的警方视角，跟着这次选择一起还
  if (dc) dc();
  holdClear();                 // 目标不选了 ＝ 这条动作放下了
  renderAll();
}

/* 把「等目标」这一层彻底收掉：状态 ＋ 顶部横幅 ＋ 地图上的高亮。
   重开一局／读档／开局这几条路**不经过 renderAll**，所以必须有一个能单独调的出口
   —— 只写 `AIM = null` 的话，横幅和高亮都会留在屏幕上（第 15 轮实测第 2 条）。 */
function clearAim() { AIM = null; EYE = null; renderAim(); }

/* 「这一步做不下去了」的统一出口（第 15 轮）：
   没有合法目标时，以前只弹一句话，动作按钮还亮着绿、横幅还挂着，
   玩家会以为「还要再点一次」。现在**直接把这次动作作废**。 */
function abortAct(msg) {
  EYE = null;
  holdClear();
  renderAll();
  toast(msg);
}

function aimPick(id) {
  if (!AIM || !AIM.pool) return;
  if (!AIM.pool.has(id)) return note(L('aim.bad.tok'), L('aim.bad.tok.sub'));
  const cb = AIM.cb;
  clearAim();          // 横幅立刻收掉：接下来不管是开武器窗还是弹错，都不该还写着「选目标」
  holdClear();         // 目标点下去了：这条动作交给回调去落地
  cb(id);              // 回调里自己会重绘
}

function aimPickBuilding(key) {
  if (!AIM || !AIM.bpool) return;
  if (!AIM.bpool.has(key)) return note(L('aim.bad.bldg'), L('aim.bad.bldg.sub'));
  const cb = AIM.bcb;
  clearAim();
  holdClear();
  cb(key);
}

function aimPickDistrict(k) {
  if (!AIM || !AIM.dpool) return;
  if (!AIM.dpool.has(k)) return note(L('aim.bad.dist'), L('aim.bad.dist.sub'));
  const cb = AIM.dcb;
  clearAim();                  // 里面顺手把临时视角还回去
  holdClear();
  cb(k);
}

/* 内发光的「呼吸」（第 19 轮）：半径 4 → 11 → 4 循环，约 12 步/秒。
   为什么不交给 CSS/SMIL：滤镜一旦被动画驱动，浏览器**每帧**都要重跑一遍
   （14 个区实测 118 → 31 fps）。呼吸是慢动作，一秒十几步和六十步看不出区别，
   而开销差四倍。停在哪里很重要：没有 AIM 的时候必须停，否则它在后台一直烧。 */
const AIM_BLUR = { min: 4, max: 11, ms: 2400, step: 80 };
let AIM_BR = 0;
function breatheAim() {
  const f = document.querySelector('#aimBlur');
  if (!f) return;
  const on = !!AIM;
  if (!on) {
    if (AIM_BR) { clearInterval(AIM_BR); AIM_BR = 0; }
    return;
  }
  if (AIM_BR) return;                       // 已经在呼吸了
  const t0 = performance.now();
  AIM_BR = setInterval(() => {
    if (!AIM) { clearInterval(AIM_BR); AIM_BR = 0; return; }
    /* 余弦：0 → π 走一个来回，所以最小值时两端速度都是 0（不会突然折返）。 */
    const k = (1 - Math.cos((performance.now() - t0) / AIM_BLUR.ms * 2 * Math.PI)) / 2;
    f.setAttribute('stdDeviation', (AIM_BLUR.min + (AIM_BLUR.max - AIM_BLUR.min) * k).toFixed(2));
  }, AIM_BLUR.step);
}

function renderAim() {
  const bar = $('#aimbar');
  if (!bar) return;
  /* ★ 第 15 轮实测：等网民举报选区时直接「重开一局」，地图上那片高亮还在。
     真因在这一行 —— 收掉 AIM 之后 renderAim 会**提前 return**，
     于是 `#map .cell.aim` 这些类谁也没摘。高亮是画在 SVG 格子上的，
     不跟着状态走，就永远留着。所以先把类摘干净，再判断要不要画。 */
  /* 高亮的颜色只有一个出口：`#map` 上的 `--aim-glow`（滤镜里的 feFlood 读它，
     区内那层 color-mix 与描边也读它的别名 --aimc）。v-* 类只留给旧版样式。 */
  const MAP = $('#map');
  const TONE_VAR = { lime: '--c-aim-lime', blue: '--c-aim-blue', hot: '--c-hot-line' };
  if (MAP) MAP.style.setProperty('--aim-glow',
    `var(${TONE_VAR[AIM && AIM.tone] || '--c-ink-hl'})`);
  document.querySelectorAll('#map .cell.aim').forEach(el =>
    el.classList.remove('aim', 'v-lime', 'v-blue', 'v-hot'));
  if (!AIM) { bar.hidden = true; bar.innerHTML = ''; breatheAim(); return; }
  bar.hidden = false;
  const what = AIM.dpool
    ? `点击地图上发亮的地区（${AIM.dpool.size} 个可选）`
    : AIM.bpool
      ? `点击地图上发亮的建筑（${AIM.bpool.size} 个合法目标）`
      : `点击地图上发亮的棋子（${AIM.pool.size} 个合法目标）`;
  bar.innerHTML = `<b>${esc(AIM.label)}</b><span class="n">${what}${
    AIM.hint ? '　·　' + esc(AIM.hint) : ''}</span>${
    AIM.sticky ? '' : `<button id="aim-cancel">${L('aim.cancel')}</button>`}`;
  const ac = $('#aim-cancel');
  if (ac) ac.onclick = aimCancel;
  /* 地区池：区格是构建期烤进 SVG 的，这里直接给对应格子挂发亮类
     （旧的类在上面统一摘过了，这里只负责挂新的）。 */
  if (AIM.dpool) AIM.dpool.forEach(k => {
    const el = document.querySelector(`#map .cell[data-d="${k}"]`);
    if (!el) return;
    el.classList.add('aim');
    /* 三种用途三种颜色（第 17 轮）：青柠＝情报／举报，警蓝＝特警空降。
       没有 tone 的（理论上不该有）退回金色那支。 */
    if (AIM.tone) el.classList.add('v-' + AIM.tone);
  });
  breatheAim();
}

/* 制伏：先选人，再选用哪根绳／哪副铐。
   只有一种束具时直接跳过第二步 —— 让人为一个没有区别的选择多点一次是浪费。
   两种束具都有的情况真实存在：特警（手铐）捡到一根绳子，或绑匪抢了一副铐。 */
function clickBind(c, ck) {
  const tools = ck.tools || [];
  if (!tools.length) return abortAct('需要一件束具（手铐或绳索）');
  askTarget(ck.pool, actLabel('subdue') + ' · 选目标', (tid) => {
    if (tools.length === 1) return run(() => E.perform('subdue', { target: tid, tool: tools[0] }));
    pick('用哪一件束具', tools.map(t => ({
      t, s: t === '绳索' ? '用完会捆在对方身上 · 非法值 1（警方用它捆人会 –1 支持度）'
                         : '用完会铐在对方身上',
      val: t,
    })), (it) => run(() => E.perform('subdue', { target: tid, tool: it.val })));
  });
}

/* 动作／附赠动作按钮下面那行小字（副标题）。
   它可能出现「选择武器和目标，然后……」这种长句，需要手动断一下。
   第 7 轮用户要求：`<br>` 或 `\n` 至少认一个 —— 这里两个都认：
   先按 `<br>`／`\n`／真换行切开，逐段转义，再用 <br> 接回去。
   （必须先切再 esc，否则 `<br>` 会先被转义成可见文字。） */
function hintTxt(v) {
  return String(v == null ? '' : v).split(/<br\s*\/?>|\\n|\r?\n/i).map(esc).join('<br>');
}

function chooseTarget(c, pool, name, after) {
  /* 监视没有目标时，最可能的原因是「唯一看得见的那个人正躲在市政厅」——
     通用那句「必须选择明置或正被己方监视的敌人」会把人指错方向（他明明明置着）。 */
  if (!pool.length && name === 'watch') {
    /* 只在「市长确实挡在那儿」时才补那句括号 —— 否则一句通用提示就够
       （第 7 轮：那句话以前无条件跟着，太长，而且多数时候是误导）。
       第 15 轮：说完原因要**把这次动作作废** —— 以前按钮还亮着绿，玩家以为还能再点。 */
    return abortAct(L('aim.empty.watch') + (E.mayorSealedInWatchScope(c) ? L('aim.empty.watch.mayor') : ''));
  }
  askTarget(pool, `${actLabel(name)} · 选目标`,
    (tid) => (after ? after(tid) : run(() => E.perform(name, { target: tid }))));
}

function chooseHeal(c, kits) {
  pick('用哪一件', kits.map(k => ({ t: k.name, s: md(E.def(k.name)['效果']).replace(/<[^>]+>/g, ''), val: k.name })),
    (it) => {
      const pool = S().chars.filter(x => x.dist === c.dist && !x.st.dead);
      chooseTarget(c, pool, 'treat', (tid) => run(() => E.perform('treat', { target: tid, kit: it.val })));
    });
}

function chooseYell(c, ck) {
  const left = E.capLeft(c.dist);
  /* 只剩「轻度」可选时不再弹窗问一次 —— 只有一个选项的弹窗是白挡一下（R9）。 */
  if (!ck.heavy) return run(() => E.perform('intimidate', { heavy: false }));
  pick(actLabel('intimidate') + ' · 恐吓程度', [
    { t: '轻度恐吓　支持度 −2', s: `占据 1 格舆论容量（本区剩 ${left} 格）`, val: 'light', disabled: !ck.light },
    { t: '重度恐吓　支持度 −3', s: `占据 2 格舆论容量（本区剩 ${left} 格）`, val: 'heavy', disabled: !ck.heavy },
  ], (it) => run(() => E.perform('intimidate', { heavy: it.val === 'heavy' })),
    '进行恐吓后，本区所有黑方角色（含自己）都会被明置。');
}

/* 安装监控（v1.5）：不再选覆盖范围 —— 一颗摄像头只管**当前这一个区**。
   所以这一步没有可选项，只剩一个确认框（说清它值多少钱）。 */
function chooseMonitor(c, exec) {
  /* 血债 7 的「全城戒严」会给一张免费券：这一颗不扣支持度、不占名额。
     exec 第 2-7 轮起可换：普通安装走动作预算，搜查后安装走附赠预算。 */
  const free = !!S().freeMonitor;
  const go = exec || (() => run(() => E.perform('setmonitor', {})));
  dlg(actLabel('setmonitor'), `
    在 <b>${esc(c.dist)}</b> 装一个<b>普通摄像头</b>。<br><br>
    · 本区画面可被本区或警察局的未失能警方访问；警察局还能看全地图所有摄像头<br>
    · 画面被警方看着时：本区所有角色对警方可见，敌方在本区攻击时暗袭失效<br>
    · ${free ? L('mon.free') : L('mon.pay', { n: E.C.controlSlots })}<br>
    · 黑方**可以拆除**它；拆除者会被明置
    <div class="note">摄像头不影响演讲／恐吓的支持度，也不阻止潜藏。安装者不会因此明置。每个地区最多一个摄像头，所以三处特殊建筑（有天网）无法也无需再装摄像头。</div>`,
    [{ label: '取消', cls: 'ghost', fn: closeDlg },
    { label: '安装', cls: 'primary', fn: () => { closeDlg(); go(); } }]);
}

/* 打听／查地址（第 17 轮）：改成和「民众举报／特警空降」同一套**地图直选**。
   区名列表要玩家在脑子里把名字翻成地图上的位置，而地图就在旁边 ——
   「点哪个区」本来就该在地图上回答。高亮用青柠（黄绿）：和「移动」那块青绿分开，
   移动是**填满的一片**，这两个是**描边在呼吸**，颜色再分开就不会认错。 */
function chooseDistrict(c, name) {
  askDistrictTarget(E.ORDER.slice(), actLabel(name) + ' · ' + L('aim.pick.dist'),
    (k) => run(() => (name === 'inquire' ? E.bonus(name, { district: k }) : E.perform(name, { district: k }))), false, 'lime');
}

function chooseBomb(c, pool) {
  // 直接在地图上点那栋楼，不再弹一张楼名列表 ——
  // 「本区哪栋楼在哪」这事地图已经说清楚了，列表反而要玩家在脑子里再翻译一遍。
  askBuildingTarget(pool.map(b => [c.dist, b]), actLabel('demolish') + ' · 选择一栋建筑',
    '该建筑本局失效 · 血债 +2（如果炸毁的是报社，则当地还会失去 1 个空的舆论容量）',
    (key) => {
      const [, b] = bsplit(key);
      run(() => E.perform('demolish', { building: b }));
    });
}

function chooseEquip(c) {
  const canWear = c.held.filter(h => E.slotOf(h.name));
  const slotFree = (n) => !c.equip.some(e => e.slot === E.slotOf(n));
  const items = [];
  canWear.forEach(h => items.push({
    t: '整备：' + h.name, s: `部位「${E.slotOf(h.name) === 'armor' ? '护甲' : '头盔'}」${slotFree(h.name) ? '空闲' : '已被占用'} · 耐久 ${E.armorDur(h.name)}`, val: { mode: 'equip', item: h.name },
  }));
  c.equip.forEach(e => items.push({
    t: '卸下：' + e.name, s: `耐久 ${e.dur} · 收进手上（${E.heldCount(c)}/${E.C.itemsHeldMax}）`, val: { mode: 'unequip', item: e.name },
  }));
  if (!items.length) return abortAct(L('equip.none'));
  pick(actLabel('equip'), items, (it) => run(() => E.perform('equip', Object.assign({ target: c.id }, it.val))));
}

function chooseBuy(c) {
  const st = [];
  S().market.public.forEach(n => st.push({ t: n, s: '公开市场', val: { stack: 'public', item: n } }));
  /* 黑市只在夜里开（v1.5.1）：白天人多眼杂，非法交易是越少人看见越好。
     白天进去也**看得见**黑市里有什么 —— 只是拿不走，所以那一堆在这里
     只当提示用（点了会说明为什么不行）。 */
  if (c.side === 'mafia' && S().blackMarketOpen) {
    const night = E.curTurn().phase === '夜';
    S().market.black.forEach(n => st.push({
      t: n,
      s: night ? '黑市（交易后关闭）' : '黑市（仅在夜间开张；点击以说明原因）', 
      val: { stack: 'black', item: n },
    }));
  }
  if (!st.length) return abortAct(L('buy.none'));
  pick(actLabel('buy') + ' · 获取一件', st.map(x => ({
    t: x.t,
    s: x.s + (E.def(x.t) && E.def(x.t)['效果'].includes('消耗') ? ' · 一次性（不占持物上限）' : ' · 占 1 件持物上限'),
    val: x.val,
  })), (it) => run(() => E.bonus('buy', it.val)));
}

function chooseRescue(c, ck) {
  const items = [];
  (ck.ally || []).forEach(a => items.push({ t: '解除束缚：' + nmTxt(a), s: a.dist, val: { type: 'ally', id: a.id } }));
  (ck.cells || []).forEach(j => {
    const v = E.byId(j.id);
    const guards = S().chars.filter(x => x.dist === c.dist && x.side !== c.side && E.alive(x) && !E.disabled(x));
    items.push({
      t: '劫囚：' + nmTxt(v), s: `在 ${j.dist}${guards.length ? ` · 有 ${guards.length} 名守卫（你会被制伏并囚禁）` : ' · 无守卫（全部救出）'}`, val: { type: 'jail', id: j.id },
    });
  });
  if (!items.length) return abortAct(L('rescue.none'));
  pick(actLabel('rescue'), items, (it) => {
    /* 第 2-10 轮：被解救者身上的束具由解救者决定去向（回收／掉地／销毁）。
       劫囚分支：有守卫＝救援失败（自己会被铐），没有释放任何人，不用问。 */
    let freed = ck.ally || [];
    if (it.val && it.val.type === 'jail') {
      const guards = S().chars.some(x => x.dist === c.dist && x.side !== c.side && E.alive(x) && !E.disabled(x));
      freed = guards ? [] : (ck.cells || []).map(j => E.byId(j.id)).filter(Boolean);
    }
    askBoundDispose(c, freed, (decisions, auto) => {
      const okGo = run(() => E.perform('rescue', { dispose: decisions }));
      if (okGo && auto.length) tip(auto.map(x => L('bound.destroyed', { who: x.who, tool: x.tool })).join('\n'));
    });
  });
}

/* 第 2-10 轮：被解救者身上的束具怎么处置（逐件问；不能回收的强制销毁，不问）。
   回收受 3 件持有上限限制；不够就灰掉并写明原因。 */
function askBoundDispose(c, freed, done) {
  const list = (freed || []).filter(x => x && x.st && x.st.bound)
    .map(x => ({ id: x.id, who: nmTxt(x), tool: x.st.bound.name }));
  const decisions = [];
  const auto = [];
  let slots = E.C.itemsHeldMax - E.heldCount(c);
  let i = 0;
  const next = () => {
    if (i >= list.length) return done(decisions, auto);
    const it = list[i++];
    if (!E.canUseBind(c, it.tool)) {
      decisions.push({ id: it.id, choice: 'destroy' });
      auto.push(it);
      return next();
    }
    const canTake = slots > 0;
    const opts = [
      { t: L('bound.take'), s: canTake ? L('bound.take.desc') : L('bound.take.full'), val: 'take', disabled: !canTake },
      { t: L('bound.drop'), s: L('bound.drop.desc', { dist: c.dist }), val: 'drop' },
      { t: L('bound.destroy'), s: L('bound.destroy.desc'), val: 'destroy' },
    ];
    pick(L('bound.title', { who: esc(it.who), tool: esc(it.tool) }), opts, (o) => {
      decisions.push({ id: it.id, choice: o.val });
      if (o.val === 'take') slots -= 1;
      next();
    });
  };
  next();
}

/* 破坏监控：目标只有一颗，也不需要选区，所以直接确认。
   它真正的代价是**明置**，这一句必须写进确认框 —— 不然玩家会以为是暗着拆的。 */
function chooseSabotage(c, ck) {
  dlg(actLabel('sabotage'), `
    拆毁 <b>${esc(c.dist)}</b> 的普通摄像头。<br><br>
    · 该摄像头消失，本区不再有这颗摄像头（警方未来依然能在此安装摄像头）<br>
    · <b>拆除者会被明置</b> —— 全城都会看见是摄像头谁拆的<br>
    · 天网无法被拆除<br><br>
    能看到你的人：${(S().chars.filter(x => x.dist === c.dist && x.side !== c.side && E.alive(x) && !E.disabled(x)) || []).map(x => esc(nmTxt(x))).join('、') || '<i>当前本区没有敌方角色</i>'}
    <div class="note">昼夜都能拆。拆一个摄像头只影响一个区，不会牵连其他地方。</div>`,
    [{ label: '取消', cls: 'ghost', fn: closeDlg },
    { label: '拆毁', cls: 'warn', fn: () => { closeDlg(); run(() => E.perform('sabotage', {})); } }]);
}

function confirmSelfBomb(c) {
  const victims = S().chars.filter(x => x.dist === c.dist && x.id !== c.id && E.alive(x));
  dlg(actLabel('selfdestruct'), `
    本区（<b>${esc(c.dist)}</b>）所有其他角色，<b>不论敌我均受到 ${E.C.explosive.damage} 点爆炸伤害</b>；无视防具。<br>
    <b>${esc(c.name)} 自己会死。</b><br><br>
    这些角色将被波及：${victims.length ? victims.map(v => esc(nmTxt(v))).join('、') : '<i>没有人</i>'}<br>
    <div class="note">这不是攻击：不取目标、不需要目标明置。被携带的人也会受到伤害。</div>`,
    [{ label: '取消', cls: 'ghost', fn: closeDlg },
    { label: '引爆', cls: 'warn', fn: () => { closeDlg(); run(() => E.perform('selfdestruct', {})); } }]);
}

function clickBonus(id) {
  dropTransient();
  const c = E.byId(S().act.id);
  if (id === 'giveitem') return bonusGive(c);
  if (id === 'takeitem') return bonusTake(c);
  if (id === 'destroyitem') return bonusDestroy(c);
  /* 第 2-9 轮：建筑给的三个附赠动作（采购／打听／就医） */
  if (id === 'buy') return chooseBuy(c);
  if (id === 'inquire') return chooseDistrict(c, 'inquire');
  if (id === 'hospitalheal') return run(() => E.bonus('hospitalheal', {}));
  if (id === 'firstaid-bonusaction') return chooseTarget(c, S().chars.filter(x => x.dist === c.dist && x.st.down), 'firstaid', (tid) => run(() => E.bonus('firstaid-bonusaction', { target: tid })));
  if (id === 'userope') return chooseTarget(c, S().chars.filter(x => x.dist === c.dist && x.side !== c.side && E.alive(x) && E.disabled(x) && !x.st.restraint), '使用绳索', (tid) => run(() => E.bonus('userope', { target: tid })));
  /* 第 2-7 轮：搜查后的附赠三选一。走和正常动作相同的入口（攻击选武器、制伏选目标与束具、安装走确认）。 */
  if (id === 'afterattack') {
    const ck = E.check(c, 'attack');
    if (!ck.ok) return toast(ck.why);
    return chooseWeapon(c, ck.opts.slice(), 'attack', (tid, atk) => run(() => E.bonus('afterattack', { target: tid, atk })));
  }
  if (id === 'aftersubdue') {
    const ck = E.check(c, 'subdue');
    if (!ck.ok) return toast(ck.why);
    const tools = ck.tools || [];
    const pool = (ck.pool || []).filter(t => visOf(t) !== 'ghost');
    if (!pool.length) return abortAct(L('after.none'));
    return askTarget(pool, actLabel('subdue') + ' · ' + L('after.target.pick'), (tid) => {
      if (tools.length === 1) return run(() => E.bonus('aftersubdue', { target: tid, tool: tools[0] }));
      pick(L('after.tool.title'), tools.map(t => ({ t, s: L('after.tool.desc'), val: t })),
        (it) => run(() => E.bonus('aftersubdue', { target: tid, tool: it.val })));
    });
  }
  if (id === 'aftersetmonitor') return chooseMonitor(c, () => run(() => E.bonus('aftersetmonitor', {})));
  if (id === 'chase') {
    /* ★ 第 2-2 轮（用户实测）：搜出两个人，教父把能力用掉、挪走了，
       横幅却还写着「2 个合法目标」。真因是这份名单用的是**搜的那一刻**的快照。
       现在问引擎要当下的合法目标（同区、活着），再按**玩家视角**剔掉看不见的
       —— 教父把自己变回暗置之后，在警方眼里他就是一枚不存在的棋子，
       不该被点、也不该被数进去。 */
    const pool = (E.chaseTargets(c) || []).filter(t => visOf(t) !== 'ghost');
    if (!pool.length) return abortAct(L('chase.none'));
    /* 追击的制伏和普通制伏同一套前提：手上得有束具。
       这不是「抓到现行就自动铐上」——谈判专家搜出人也铐不走，
       他的入口只有「谈判」，而谈判要求目标先明置。 */
    const tie = E.bindsOf(c).length > 0;
    /* v1.5.5 实测问题 5：不再用弹窗列名字——那些「攻击或制伏 X/X 生命」的副标题
       又长又绕。让玩家在地图上点发亮的棋子（和普通攻击一样）。
       ★ 第 22 轮：**这里不再弹短提示**。顶部那条横幅（`#aimbar`）已经写着
       「搜查后追击 · 点击地图上发亮的棋子（N 个合法目标）」，还带一颗「取消」；
       再在左上角弹一条会自动消失的短提示，等于同一句话说两遍，而且那条倒计时
       会让人以为「必须在它走完之前选完」。横幅是常驻的，它才是这条流程的提示。 */
    askTarget(pool, L('chase.title'), (target) => {
        /* 制伏有两个前提：① 手上有束具；② 目标得是失能的（引擎那道判据）。
           以前只查①，于是「追上一个活蹦乱跳的人 → 选制伏 → 被拒绝 → 界面已经收了」
           是一条死路（第 15 轮实测第 1 条）。现在把②也写进选项：
           点不下去，比点下去再告诉你「不行」诚实。 */
        const tb = E.byId(target);
        const canTie = tie && !!tb && E.disabled(tb);
        const whyOff = !tie ? L('chase.noTool') : L('chase.subdue.off');
        pick('怎么做', [
          { t: actLabel('attack'), s: L('chase.pick.atk'), val: 'attack' },
          { t: actLabel('subdue'), s: canTie ? L('chase.pick.sub') : whyOff, val: 'restraint', disabled: !canTie },
        ], (m) => {
          if (m.val === 'restraint') return run(() => E.bonus('chase', { target, mode: 'restraint' }));
          // 攻击＝真的打一下，所以和「攻击」动作同一套武器选项
          const ck = E.check(c, 'attack');
          pick('用什么打', (ck.opts || []).map((o, i) => ({
            t: o.n, s: `${o.dmg} 点${o.type} · ${o.lth}致命${o.w === '狙击步枪' ? ' · 无视防具' : ''}`, val: i,
          })), (w) => {
            const atk = (ck.opts || [])[w.val];
            atk.ignore = atk.w === '狙击步枪';
            atk.consume = !!(atk.use && atk.use['效果'] && atk.use['效果'].includes('消耗'));
            run(() => E.bonus('chase', { target, mode: 'attack', atk }));
          });
        });
      });
  }
}

/* 一件物品的非法值。0 ＝ 合法／不涉及。
   它是「价格」不是「禁令」：警方拿得动、也用得了，只是**每用一次**按这个数扣支持度；
   只是持有不扣（规则书 §6.9.8）。界面上必须把数字写出来 ——
   只画个红框，警察不知道自己这一枪要付 1 分还是 3 分。 */
function illOf(n) {
  const v = parseInt((E.def(n) || {})['非法值'], 10);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/* 一件物品的「一眼说明」：优先给攻击效果，其次给类别。
   列表里只占一行小字，不追求完整 —— 完整的那份在物品／建筑详情里。 */
function itemNote(n) {
  const rows = (E.ITEMS[n] || []);
  const r = rows.find(x => x['动作标签'] === '攻击') || rows[0] || {};
  let eff = String(r['效果'] || r['类别'] || '').replace(/\*\*/g, '').replace('（关键词）', '');
  eff = eff.split('。')[0].replace(/\s+/g, ' ').trim();
  if (String(r['效果'] || '').includes('束具')) eff = '束具 · 制伏用';
  const ill = illOf(n);
  if (ill) {
    // 非法值比效果描述更要紧：宁可效果被截短，也要让「非法 N」完整露出来
    const head = eff.length > 18 ? eff.slice(0, 17) + '…' : eff;
    return `${head} · 非法值 ${ill}`;
  }
  return eff.length > 24 ? eff.slice(0, 23) + '…' : eff;
}

/* ═══════════════ 经手物品：地图直选（v1.6.3 · U1）═══════════════
   拿取 / 递交 / 销毁共用一套。以前三个都是 `pickMany` 弹窗清单 ——
   一张清单里既有物品名又有「在谁手上」，名字长一点就折行；而且它逼你先读完
   一整屏，才敢点第一下。现在改成**在地图上点**：

     点棋子 → 他脚下弹出一个小抽屉，列出他身上可经手的东西
     点物品（抽屉里的一行，或地上的一格）→ 选中／取消，再点一次就撤
     地上的一格就是一件，直接点，不用先找到「地上的那些」那一栏
     「确认」一次结算 —— 和以前一样只花一个附赠动作

   **一次操作可以同时从几个人身上和地上拿**（用户 2026-12-07 批复）：
   已选中的东西不会因为抽屉收起而丢失，换个棋子接着选就行。

   三条刻意的取舍：
   ① **同时只开一个抽屉**。多个抽屉并排会互相压住，而「谁的东西」这件事
      在点的那一下已经清楚了；已选中的东西有勾，不必一直摊着。
   ② **超限在选择阶段就堵死**，不是等到确认才报错 —— 报错的那一下，
      玩家已经在脑子里把这次操作做完了。
   ③ **一次性物品不占格**（§6.9.2）。计数只数非一次性的，界面上写「非一次性 x/3」，
      不写「x/3 件」—— 后者会让人以为揣两根治疗针就满了。
   ─────────────────────────────────────────────────────────────── */
let PICK = null;      // { mode, actor, open, sel:[{k,i,id,name}], dst }

/* 文案键用**明表**，不拼 'pick.' + mode —— 体检脚本是按字面量找键的，
   拼出来的它看不见，于是这些键会被当成「没人用」而报死键。 */
const PICK_TITLE = { take: 'pick.take', give: 'pick.give', destroy: 'pick.destroy', drop: 'pick.drop' };
const PICK_OK = { take: 'pick.take.ok', give: 'pick.give.ok', destroy: 'pick.destroy.ok', drop: 'pick.drop.ok' };
const PICK_HINT = { take: 'pick.hint.take', give: 'pick.hint.give', destroy: 'pick.hint.destroy', drop: 'pick.hint.drop' };
const PICK_NONE = { take: 'pick.none.take', give: 'pick.none.give', destroy: 'pick.none.destroy', drop: 'pick.none.drop' };

/* 谁身上的东西这一趟能经手。三种模式共用一张名单：
     拿取 / 销毁 —— 同区、有东西，且「己方 或 已失能 或 在牢里」；
     销毁额外含自己（把手上那件烧了）；
     递交 —— 来源永远是自己，别人身上的一律不算。 */
function pickSrcChars(mode, c) {
  return S().chars.filter(t => {
    if (!t.held.length || t.dist !== c.dist) return false;
    /* 递交与丢弃的来源都只有自己（别身上的东西不是你的）。 */
    if (mode === 'give' || mode === 'drop') return t.id === c.id;
    if (t.id === c.id) return mode === 'destroy';
    return t.side === c.side || E.disabled(t) || t.st.jailed;
  });
}
/* 递交的收件人：同区、己方、醒着（§9.7 那句「给东西得对方接得住」）。 */
function pickDstChars(c) {
  return S().chars.filter(t => t.id !== c.id && t.dist === c.dist &&
    t.side === c.side && E.alive(t) && !E.disabled(t) && !t.st.jailed);
}
const pickGroundHere = (c) => (S().ground || [])
  .map((g, i) => ({ g, i })).filter(o => o.g.dist === c.dist);

/* ── 选择项的身份 ─────────────────────────────────────────────
   一件东西可能在「某人身上第 i 件」或「地上第 i 件」，下标会互相撞，
   所以身份写成三元组 (来源, 人, 下标)，不能只看下标。 */
const pkKey = (e) => e.k + '|' + (e.id || '') + '|' + e.i;
const pickEntry = (sel) => PICK.sel.find(x => pkKey(x) === pkKey(sel));
/* 「已经选中、还没指方向」的那一件（只有递交有这个概念）。
   一件一件来：同时只允许一件悬着，否则界面上会出现两条「你去哪」的箭头。 */
const pickPending = () => (PICK.mode === 'give' ? PICK.sel.find(x => x.to === undefined) : null);

/* 计数：只数**非一次性**。递交时这件东西是往外走的，不占自己的格。 */
function pickCount() {
  const c = PICK.actor;
  const add = PICK.sel.filter(x => !E.isOnceItem(x.name)).length;
  return { cur: E.heldCount(c), add, max: E.C.itemsHeldMax };
}
/* 拿取才看上限（东西往自己身上走）；销毁没有上限。 */
function pickRoom(name) {
  if (PICK.mode !== 'take') return true;
  const k = pickCount();
  return k.cur + k.add + (E.isOnceItem(name) ? 0 : 1) <= k.max;
}
/* 递交：这件东西塞进收件人手里还放得下吗？已经指给他的那几件要一起算。 */
function pickDstRoom(t, name, except) {
  const add = PICK.sel.filter(x => x !== except && x.to === t.id && !E.isOnceItem(x.name)).length;
  return E.heldCount(t) + add + (E.isOnceItem(name) ? 0 : 1) <= E.C.itemsHeldMax;
}

/* 这一套选择现在还能确认吗 —— 递交要求每一件都指了方向。 */
function pickFits() {
  if (!PICK) return false;
  if (PICK.mode === 'give') return !pickPending();
  if (PICK.mode === 'destroy' || PICK.mode === 'drop') return true;
  const k = pickCount();
  return k.cur + k.add <= k.max;
}

function pickStart(mode, c) {
  /* 递交／销毁／丢弃的来源都是自己，直接把抽屉摊开；拿取才要先去点别人。 */
  PICK = { mode, actor: c, open: (mode === 'give' || mode === 'destroy' || mode === 'drop') ? c.id : null, sel: [] };
  if (mode === 'give' || mode === 'drop') {
    if (!c.held.length) { PICK = null; return toast(L(PICK_NONE[mode])); }
  } else {
    const chars = pickSrcChars(mode, c), gnd = pickGroundHere(c);
    if (!chars.length && !gnd.length) { PICK = null; return toast(L(PICK_NONE[mode])); }
    /* 只有一个来源时直接把它摊开：让玩家多点一下才看得到唯一那堆东西，
       是把「地图直选」做成了「地图上找一下」。 */
    if (chars.length === 1 && !gnd.length) PICK.open = chars[0].id;
  }
  pickRender(true);
}

function pickCancel() {
  if (!PICK) return;
  PICK = null;
  holdClear();          // 抽屉收了 ＝ 这一趟经手不做了
  renderAll();
}

/* PICK 的每一次内部变化只重画物品层（R10）：棋子 DOM 不动，
   悬空动画的周期也就不会被「开一次抽屉」打断。 */
function pickRender(full) {
  if (full) renderAll();
  else renderPick();
}

function pickRemove(e) {
  const i = PICK.sel.indexOf(e);
  if (i >= 0) PICK.sel.splice(i, 1);
}

/* ── 递交：点物品 → 等去向；点去向 → 画箭头 ─────────────────── */
function pickGivePick(owner, i) {
  const h = owner.held[i];
  if (!h) return;
  const key = { k: 'char', id: owner.id, i, name: h.name };
  const cur = pickEntry(key);
  if (cur) {
    /* 再点一次：把它的箭头擦掉，重新等一个去向（不是取消这一件）。 */
    if (cur.to === undefined) { pickRemove(cur); pickRender(); return; }
    cur.to = undefined;
    /* 同时只留一件「悬着」：别的没指方向的那件直接放掉。 */
    PICK.sel.forEach(e => { if (e !== cur && e.to === undefined) pickRemove(e); });
    pickRender();
    return;
  }
  const pend = pickPending();
  if (pend) pickRemove(pend);          // 换一件：上一件还没指方向，直接放掉
  PICK.sel.push({ ...key, to: undefined });
  pickRender();
}

function pickGiveToChar(id) {
  const pend = pickPending();
  if (!pend) return note(L('pick.needItem'), L('pick.needItem.sub'));
  const t = E.byId(id);
  if (!t || t.id === PICK.actor.id) {
    note(L('pick.badDst'), L('pick.badDst.sub'));
    pickRemove(pend); pickRender();
    return true;
  }
  if (!pickDstChars(PICK.actor).some(x => x.id === id)) {
    note(L('pick.badDst'), L('pick.badDst.sub'));
    pickRemove(pend); pickRender();    // 不合法 → 取消这一件的选中（不是留着箭头）
    return true;
  }
  if (!pickDstRoom(t, pend.name, pend)) {
    note(L('pick.over.dst', { who: nmTxt(t), max: E.C.itemsHeldMax }), L('pick.over.sub'));
    pickRemove(pend); pickRender();
    return true;
  }
  pend.to = id;
  pickRender();
  return true;
}


/* ── 拿取／销毁：点一件切换一次 ─────────────────────────────── */
function pickToggleItem(sel) {
  const cur = pickEntry(sel);
  if (cur) { pickRemove(cur); pickRender(); return; }
  if (!pickRoom(sel.name)) {
    note(L('pick.over', { max: E.C.itemsHeldMax }), L('pick.over.sub'));
    return;
  }
  PICK.sel.push(sel);
  pickRender();
}

function pickConfirm() {
  if (!PICK || !PICK.sel.length) return;
  if (PICK.mode === 'give' && pickPending()) {
    return note(L('pick.needDir'), L('pick.needDir.sub'));
  }
  if (!pickFits()) return note(L('pick.over', { max: E.C.itemsHeldMax }), L('pick.over.sub'));
  const sel = PICK.sel.slice();
  const mode = PICK.mode;
  /* 递交／丢弃的来源只有自己，所以一律折成 `held` 下标（引擎那边按 c.held 取）。
     递交的去向跟着每一件走（`to`），可以一件给甲、一件给乙。
     ★ 丢弃曾经在这里漏掉：抽屉的行身份是 `{k:'char', id, i}`（那张表本来就是
       「某人身上第 i 件」），而 dropitem 只认 `k === 'held'` —— 于是点确认之后
       引擎一句「未持有所选物品」，界面上什么都没发生。折的时候必须自己改身份。 */
  const picks = mode === 'give'
    ? sel.map(x => ({ k: 'held', i: x.i, to: x.to }))
    : mode === 'drop'
    ? sel.map(x => ({ k: 'held', i: x.i }))
    : sel.map(x => (x.k === 'ground' ? { k: 'ground', i: x.i } : { k: 'char', id: x.id, i: x.i }));
  PICK = null;
  holdClear();
  if (mode === 'give') run(() => E.bonus('giveitem', { picks }));
  else if (mode === 'take') run(() => E.bonus('takeitem', { picks }));
  else if (mode === 'drop') run(() => E.free('dropitem', { picks }));   // 自由行为：不占预算
  else run(() => E.bonus('destroyitem', { picks }));
  renderAll();
}

/* ── 画：抽屉 · 地面 · 箭头 ───────────────────────────────────
   所有锚点在画的时候顺手记进 PK_ANCH，箭头最后画（它要读这些锚点）。 */
let PK_ANCH = {};
let PK_DRAWER = null;          // 抽屉此刻占的框，引线要用

/* 一个地图单位等于几个屏幕像素。抽屉、地面块、箭头都按**屏幕尺寸**定大小，
   否则地图一缩放，手机上就只剩 6px 高的一行 —— 那正是「点不中」的根。 */
function mapScale() {
  const m = typeof document !== 'undefined' && document.getElementById('map');
  const t = m && m.getScreenCTM && m.getScreenCTM();
  return (t && t.a) ? t.a : 1;
}

/* 抽屉：一行一件。画在 SVG 里而不是 HTML 浮层 —— 它跟着地图缩放走。
   **放在棋子正上方**（放不下就放下方），不放左右：左右正好是同一区里
   其他棋子的位置，抽屉会压住收件人，箭头也只剩三个像素长。 */
/* 抽屉／地面块「一个基准像素等于多少地图单位」。
   ────────────────────────────────────────────────────────────────
   第 5 轮的要求是「跟着地图缩放」，我实现成了「屏幕上想要 214px，再除以比例尺」，
   还加了一个 188 屏幕像素的下限。第 6 轮验收说清楚了它错在哪：
   那个下限把 20%–90% 这一整段缩放**抹平**了 —— 不管缩到几分之几，
   抽屉都停在 188px，于是「每次打开都是同一个大小」，和棋子毫无关系。
   现在只留一个数：**1 个基准像素 ＝ P 个地图单位，P ＝ 物品清单大小**。
   棋子（半径 16 地图单位）和它画在同一把尺子上，于是：
     · 地图放大 → 两者一起放大，比例不变（这就是「和棋子成比例」）；
     · 改「物品清单大小」→ 只有抽屉变，棋子不变（这正是那个设置的意思）；
     · 同一个倍率下重开 → 尺寸一模一样（不随点击时机变）。
   代价：缩到 20% 时抽屉只有 ~30px 宽，读不了。这是「与棋子成比例」的必然结果，
   不是 bug —— 那个倍率下棋子本身也只有 7px。 */
function pkUnit() {
  return (PREFS.itemScale || 75) / 100;
}
/* 当前这一帧的 P。角标、箭头、地面块都读它，别再各自除一次比例尺 ——
   除比例尺的意思是「屏幕上恒定大小」，那和「跟着棋子走」正好相反。 */
let PK_P = 0.75;

/* 「丢弃」的记号：一段**下沉的弧线**箭头 ＋ 一条地平线。
   ★ 为什么不是垂直线条＋地平线：那个组合在屏幕上读作「下载」（用户原话）。
     带弧度之后读起来是「东西脱手、落到地上」。
   24 格坐标系（和界面那套图标同一格），靠 scale 适配当前行高，
   所以物品清单大小、地图缩放怎么变，它和行都是同比例。 */
function dropGlyph(x, y, size) {
  const k = size / 24;
  return `<g class="dropg" transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${k.toFixed(4)})">
    <path d="M3.4 4.6C8.8 6.2 12 9.2 12 15.2"/>
    <path d="M9.3 12.2 12 15.4l2.7-3.2"/>
    <path d="M3.6 19.9h16.8"/></g>`;
}

function pickDrawerSVG() {
  const c = PICK.open ? E.byId(PICK.open) : null;
  const pos = c && TOKPOS[c.id];
  if (!c || !pos) { PK_DRAWER = null; return ''; }
  const rows = c.held;
  if (!rows.length) { PK_DRAWER = null; return ''; }
  const P = pkUnit();               // 地图单位 / 基准像素
  const W = 214 * P;
  const HDR = 30 * P;               // 标题栏（阵营色那一块）
  const RH = 30 * P;                // 一行物品
  const GAP = 4 * P;                // 行与行之间的缝
  const PADX = 8 * P, PADY = 8 * P, PADB = 8 * P;
  const F = 12.5 * P, FM = 9.5 * P, FT = 12 * P;
  const inner = W - PADX * 2;
  const H = HDR + PADY + rows.length * RH + (rows.length - 1) * GAP + PADB;
  const above = pos[1] - H - 30 * P > -150;
  const x = Math.min(Math.max(pos[0] - W / 2, -100), 1840 - W);
  const y = above ? pos[1] - H - 30 * P : pos[1] + 40 * P;
  PK_DRAWER = { x, y, w: W, h: H, above };
  const pend = pickPending();
  /* 行底那一块是「一个圆角矩形 ＋ 一行两端对齐的字」。
     名称靠左、说明靠右 —— 两端都贴着同一对边，读起来才像一张表而不是一句话。 */
  let body = '';
  rows.forEach((h, i) => {
    const key = { k: 'char', id: c.id, i, name: h.name };
    const sel = pickEntry(key);
    const isPend = !!sel && sel === pend;
    const illN = illOf(h.name) || 0;
    const once = E.isOnceItem(h.name);
    const ry = HDR + PADY + i * (RH + GAP);
    PK_ANCH[pkKey(key)] = [x + PADX + 2, y + ry + RH / 2];
    /* 右侧那串：`一次性 · 非法 1`。选中时让位给 ✓（不然两者会叠在一起）。 */
    const meta = [once ? L('pick.once') : '', illN ? L('pick.illegal', { n: illN }) : '']
      .filter(Boolean).join(' · ');
    const showMeta = meta && !sel;
    body += `<g class="pkr${sel ? ' sel' : ''}${sel && PICK.mode === 'destroy' ? ' doom' : ''}${isPend ? ' pend' : ''}${illN ? ' bad' : ''}" data-pk-i="${i}"
      transform="translate(${PADX},${ry})">
      <rect class="hit" x="0" y="-2" width="${inner}" height="${RH + GAP + 4}" fill="transparent"/>
      <rect class="pr" x="0" y="0" width="${inner}" height="${RH}" rx="${4 * P}"/>
      <text class="pn" x="${10 * P}" y="${(RH / 2 + F * 0.36).toFixed(1)}" style="font-size:${F}px">${esc(h.name)}</text>
      ${showMeta ? `<text class="pm" x="${inner - 10 * P}" y="${(RH / 2 + FM * 0.36).toFixed(1)}" text-anchor="end" style="font-size:${FM}px">${esc(meta)}</text>` : ''}
      ${sel ? (PICK.mode === 'destroy'
        ? `<text class="ex" x="${inner - 10 * P}" y="${(RH / 2 + F * 0.36).toFixed(1)}" text-anchor="end" style="font-size:${F}px">✕</text>`
        : PICK.mode === 'drop'
        ? dropGlyph(inner - 10 * P - 15 * P, RH / 2 - 7.5 * P, 15 * P)
        : `<text class="ck" x="${inner - 10 * P}" y="${(RH / 2 + F * 0.36).toFixed(1)}" text-anchor="end" style="font-size:${F}px">✓</text>`) : ''}
    </g>`;
  });
  return `<g class="pk ${c.side}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
    <rect class="pkb" x="0" y="0" width="${W}" height="${H}" rx="${7 * P}"/>
    <rect class="pkh" x="0" y="0" width="${W}" height="${HDR}" rx="${7 * P}"/>
    <rect class="pkh" x="0" y="${(HDR - 7 * P).toFixed(1)}" width="${W}" height="${(7 * P).toFixed(1)}"/>
    <text class="pkt" x="${(10 * P).toFixed(1)}" y="${(HDR / 2 + FT * 0.36).toFixed(1)}" style="font-size:${FT}px">${esc(nmTxt(c))}</text>
    <g class="pkx" data-pk-x="1">
      <rect class="hit" x="${(W - 24 * P).toFixed(1)}" y="0" width="${(24 * P).toFixed(1)}" height="${HDR}" fill="transparent"/>
      <text x="${(W - 12 * P).toFixed(1)}" y="${(HDR / 2 + FT * 0.36).toFixed(1)}" text-anchor="middle" style="font-size:${FT}px">×</text>
    </g>
    ${body}</g>`;
}

/* 地上那一堆：选物品时搬到最上层来（压在棋子底下的按钮不是按钮）。
   递交模式下它只是**落点** —— 点哪一件都等于「丢在这块地上」（Q2 甲）。 */
function pickGroundSVG(c) {
  const d = E.DIST[c.dist];
  const list = pickGroundHere(c);
  if (!d || !list.length) return '';
  /* 和抽屉、角标同一把尺子（见 pkUnit）：地图放大它就放大，重画时尺寸不变。 */
  const P = PK_P || pkUnit();
  const H = 34 * P, GAP = 6 * P, F = 13 * P;
  /* 宽度按最长那件东西取，别用固定 170 —— 「绷带」两个字也占 170px，
     等于白白在区里糊一块板子，正好盖住站在旁边的人。 */
  const maxLen = Math.max(...list.map(o => Array.from(o.g.name).length), 2);
  /* 宽度跟着「物品清单大小」一起缩放：以前这里写死 100%，
     于是把大小调到 50% 时抽屉变小了、地上的方块没变，两块对不上。 */
  const W = Math.min(Math.max((64 + 15 * maxLen) * P, 108 * P), 192 * P);
  const TH = (H + GAP) * list.length;

  /* 落点：先避开这个区里所有棋子（含正在拿东西的那位），再避开抽屉，最后才将就。
     候选按「右 → 左下 → 左 → 下 → 上」排 —— 右侧通常是空的。 */
  const boxes = [];
  E.S.chars.forEach(t => {
    const p = TOKPOS[t.id];
    if (!p || t.dist !== c.dist) return;
    const r = (t.id === c.id ? 22 : 17) * P;
    boxes.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]);
  });
  if (PK_DRAWER) boxes.push([PK_DRAWER.x, PK_DRAWER.y, PK_DRAWER.x + PK_DRAWER.w, PK_DRAWER.y + PK_DRAWER.h]);
  /* 区名画在中心上方 58·s 处（_play_build.py 里同一套换算），别把地名糊掉。 */
  {
    const ns = Math.max(0.84, Math.min(1.20, d.rad / 62));
    const hw = 27 * ns * Array.from(c.dist).length;
    boxes.push([d.x - hw, d.y - 58 * ns - 26 * ns, d.x + hw, d.y - 58 * ns + 14 * ns]);
  }
  const cand = [
    [d.x + d.rad * 0.46, d.y - TH / 2],
    [d.x + d.rad * 0.46, d.y + d.rad * 0.34],
    [d.x - d.rad * 0.46 - W, d.y - TH / 2],
    [d.x - W / 2, d.y + d.rad * 0.5],
    [d.x - W / 2, d.y - d.rad * 0.5 - TH],
  ].map(([x, y]) => [
    Math.min(Math.max(x, -60), 1840 - W),
    Math.min(Math.max(y, -140), 1140 - TH),
  ]);
  const hit = (x, y) => boxes.some(b => x < b[2] + 4 && x + W > b[0] - 4 && y < b[3] + 4 && y + TH > b[1] - 4);
  const pick = cand.find(([x, y]) => !hit(x, y)) || cand[0];
  const [x, y0] = pick;

  let out = '';
  list.forEach((o, j) => {
    const key = { k: 'ground', i: o.i };
    /* 递交／丢弃时地面上的东西不是可选项（也不该被点成「落点」）。 */
    const sel = (PICK.mode === 'give' || PICK.mode === 'drop') ? null : pickEntry(key);
    const ill = illOf(o.g.name) > 0;
    const yy = y0 + j * (H + GAP);
    PK_ANCH[pkKey(key)] = [x + 2, yy + H / 2];
    out += `<g class="pkg${sel ? ' sel' : ''}${sel && PICK.mode === 'destroy' ? ' doom' : ''}${ill ? ' bad' : ''}" data-pk-g="${o.i}"
      transform="translate(${x.toFixed(1)},${yy.toFixed(1)})">
      <rect class="hit" x="-5" y="-5" width="${W + 10}" height="${H + 10}" fill="transparent"/>
      <rect class="pr" x="0" y="0" width="${W}" height="${H}" rx="${4 * P}"/>
      <text class="pn" x="${10 * P}" y="${(H / 2 + F * 0.36).toFixed(1)}" style="font-size:${F}px">${esc(o.g.name)}</text>
      ${sel ? (PICK.mode === 'destroy'
        ? `<text class="ex" x="${W - 12 * P}" y="${(H / 2 + F * 0.36).toFixed(1)}" text-anchor="end" style="font-size:${F}px">✕</text>`
        : `<text class="ck" x="${W - 12 * P}" y="${(H / 2 + F * 0.36).toFixed(1)}" text-anchor="end" style="font-size:${F}px">✓</text>`) : ''}
    </g>`;
  });
  return out;
}

/* 棋子上的小角标：他手上有几件、你已经从他那儿选了几件；递交时的收件人记号。
   ★ 尺寸这件事来回改过两次，两次的错误方向相反，都记在这里：
     · 最早写成**地图单位**（14×14），地图缩到 36% 时只剩 5px 宽，手指点不中
       （2026-12-08「递交物品不总是能正常工作」的真因）；
     · 改成除以比例尺之后，屏幕上恒为 16px —— 点得中了，但放大到 400% 时
       棋子有 128px、记号还是 16px，像贴上去的一张邮票（第 6 轮实测）。
   现在：和抽屉一样用 P（＝物品清单大小）当地图单位。于是它和棋子**始终**
   同比例 —— 棋子多大，它就有多大的一半。 */
function pickChipsSVG() {
  const c = PICK.actor;
  /* 尺寸一律用**地图单位**，和棋子本身同一个坐标系（棋子半径 16、名字 18px）：
     于是「棋子多大，记号就有多大的一半」，任何缩放倍率下比例都不变。
     这几个数不要乘「物品清单大小」—— 那档设置管的是抽屉，不是棋子。 */
  const D = 16;                          // 圆片直径 ＝ 棋子的半径
  const FF = 9.5;                        // 字号
  const OFF = 9;                         // 相对棋子中心的偏移
  let out = '';
  pickSrcChars(PICK.mode, c).forEach(t => {
    if (t.id === c.id && PICK.mode === 'give') return;     // 自己：抽屉已经摊开了
    const pos = TOKPOS[t.id];
    if (!pos) return;
    const n = PICK.sel.filter(x => x.k !== 'ground' && x.id === t.id).length;
    const txt = n ? `${n}/${t.held.length}` : String(t.held.length);
    const w = 10 + 5.6 * txt.length;
    out += `<g class="pkm${n ? ' sel' : ''}" transform="translate(${(pos[0] + OFF).toFixed(1)},${(pos[1] + OFF).toFixed(1)})">
      <rect x="0" y="0" width="${w.toFixed(2)}" height="${D.toFixed(2)}" rx="${(D / 2).toFixed(2)}"/>
      <text x="${(w / 2).toFixed(2)}" y="${(D * 0.72).toFixed(2)}" style="font-size:${FF.toFixed(2)}px">${txt}</text></g>`;
  });
  if (PICK.mode === 'give') {
    pickDstChars(c).forEach(t => {
      const pos = TOKPOS[t.id];
      if (!pos) return;
      const on = PICK.sel.some(x => x.to === t.id);
      /* 命中区：可视尺寸跟着棋子走，但**手指要够得着**。
         缩到 50% 时这枚记号只有 6–8 个屏幕像素，和棋子一样大 —— 那是「看起来对」，
         但对触屏是「点不中」。所以另给一个透明圆（最少 26 屏幕像素），
         只扩大命中、不改变外观。用 circle 而不是 rect：`.pkd rect` 那条描边规则
         会连命中矩形一起画出来（`.pkr .hit` 踩过一模一样的坑）。 */
      const K = mapScale() || 1;
      const HR = Math.max(D / 2, 13 / K);
      out += `<g class="pkd ${c.side}${on ? ' on' : ''}" data-pk-to="${t.id}"
        transform="translate(${(pos[0] - OFF - D).toFixed(1)},${(pos[1] + OFF).toFixed(1)})">
        <circle class="hit" cx="${(D / 2).toFixed(2)}" cy="${(D / 2).toFixed(2)}" r="${HR.toFixed(2)}"
          fill="none" stroke="none" pointer-events="all"/>
        <rect x="0" y="0" width="${D.toFixed(2)}" height="${D.toFixed(2)}" rx="${(D / 2).toFixed(2)}" pointer-events="none"/>
        <text x="${(D / 2).toFixed(2)}" y="${(D * 0.72).toFixed(2)}" style="font-size:${FF.toFixed(2)}px" pointer-events="none">→</text></g>`;
    });
  }
  return out;
}

/* 一条箭头：从物品指向人／地面。带一条纸色描边，免得在深色区名上糊掉。
   方向永远从「东西」出发 —— 因为东西才是要走的那一头。 */
function pkArrow(from, to, cls, color) {
  const K = PK_P;              // 这里的「1 个基准像素」和抽屉是同一把尺子
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  /* 终点退开 8px，别让箭头插进棋子／圆点里 */
  const ex = to[0] - ux * 8, ey = to[1] - uy * 8;
  const mx = from[0] + (ex - from[0]) * 0.5 - uy * Math.min(38, len * 0.18);
  const my = from[1] + (ey - from[1]) * 0.5 + ux * Math.min(38, len * 0.18);
  /* 箭头方向取「控制点 → 终点」 */
  const ax = ex - mx, ay = ey - my;
  const al = Math.hypot(ax, ay) || 1;
  const bx = ax / al, by = ay / al;
  const hx = ex - bx * 9 / K, hy = ey - by * 9 / K;
  const px = -by * 4.5 / K, py = bx * 4.5 / K;
  const head = `M${ex.toFixed(1)},${ey.toFixed(1)} L${(hx + px).toFixed(1)},${(hy + py).toFixed(1)} L${(hx - px).toFixed(1)},${(hy - py).toFixed(1)} Z`;
  const d = `M${from[0].toFixed(1)},${from[1].toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`;
  return `<path class="pk-halo" d="${d}"/><path class="pk-arrow ${cls}" d="${d}"${color ? ` style="stroke:${color}"` : ''}/>
    <circle class="pk-dot" cx="${from[0].toFixed(1)}" cy="${from[1].toFixed(1)}" r="${4 / K}"${color ? ` style="fill:${color}"` : ''}/>
    <path class="pk-head" d="${head}"${color ? ` style="fill:${color}"` : ''}/>`;
}

function pickArrowsSVG() {
  const c = PICK.actor;
  const d = E.DIST[c.dist];
  /* 箭头一律用**阵营色**（第 4 轮）。以前「递交」那一头是金色 ——
     金色在这张地图上已经是「选中／聚焦」的意思，一条金箭头读起来
     像「这一件被选中了」，而不是「这一件要去那儿」。
     现在：警方用蓝、黑方用红，和棋子、和抽屉标题栏是同一个颜色。 */
  const FC = c.side === 'police' ? 'var(--c-police-line2)' : 'var(--c-mafia-line2)';
  let out = '';
  PICK.sel.forEach(e => {
    const a = PK_ANCH[pkKey(e)];
    if (!a) return;
    if (PICK.mode === 'take') {
      const p = TOKPOS[c.id];
      if (p) out += pkArrow(a, [p[0], p[1] - 4], 'take', FC);
      return;
    }
    if (PICK.mode !== 'give' || e.to === undefined) return;
    const p = TOKPOS[e.to];
    if (p) out += pkArrow(a, [p[0], p[1] - 4], 'give', FC);
  });
  return out;
}

function renderPick() {
  const layer = $('#pick'), bar = $('#pickbar');
  if (!layer || !bar) return;
  if (!PICK) { layer.innerHTML = ''; bar.hidden = true; bar.innerHTML = ''; return; }
  const c = PICK.actor;
  PK_ANCH = {};
  PK_P = pkUnit();          // 这一帧的尺子：角标、箭头、抽屉、地面块共用

  const dr = PICK.open ? TOKPOS[PICK.open] : null;

  /* 先算抽屉（它会记下自己的框），地面块才能避开它。 */
  const drawer = pickDrawerSVG();
  const ground = pickGroundSVG(c);
  /* 引线：从抽屉朝棋子的那条边牵一根，说明「这一屉是谁的」。 */
  let lead2 = '';
  if (dr && PK_DRAWER) {
    const by = PK_DRAWER.above ? PK_DRAWER.y + PK_DRAWER.h : PK_DRAWER.y;
    lead2 = `<line class="pk-lead" x1="${dr[0]}" y1="${dr[1] - (PK_DRAWER.above ? 12 : -12)}" x2="${dr[0]}" y2="${by}"/>`;
  }
  layer.innerHTML = pickChipsSVG() + ground + lead2 + drawer + pickArrowsSVG();

  /* 行／地面块／去向点的点击**不在这里绑**：
     它们在 #pick 里，而 #pick 就在地图 SVG 里。地图那层的 click 路由
     会用「按下时的真实目标」把它们交给 pickHit() —— 一条路径，不会两边各修一半。
     （以前在这里逐个绑 onclick，撞上指针捕获后永远不触发：2026-12-08 的「点不中」。） */
  const k = pickCount();
  const pend = pickPending();
  const cap = PICK.mode === 'give'
    ? `<span class="cap">${L('pick.count', { n: PICK.sel.length, k: PICK.sel.filter(x => !E.isOnceItem(x.name)).length, max: E.C.itemsHeldMax })}</span>`
    : PICK.mode === 'drop'
    ? `<span class="cap">${L('pick.count.drop', { n: PICK.sel.length })}</span>`
    : PICK.mode === 'destroy' ? ''
    : `<span class="cap${pickFits() ? '' : ' over'}">${L('pick.count', {
        n: PICK.sel.length, k: k.cur + k.add, max: k.max })}</span>`;
  const pendTxt = pend ? `<span class="dst">${L('pick.pending', { item: pend.name })}</span>` : '';
  bar.hidden = false;
  bar.innerHTML = `<b>${L(PICK_TITLE[PICK.mode])}</b>${pendTxt}${cap}
    <span class="n">${L(PICK_HINT[PICK.mode])}</span>
    <button id="pick-cancel">${L('pick.cancel')}</button>
    <button id="pick-ok" class="pri" ${PICK.sel.length && pickFits() ? '' : 'disabled'}>${L(PICK_OK[PICK.mode])}</button>`;
  $('#pick-cancel').onclick = pickCancel;
  $('#pick-ok').onclick = pickConfirm;
}

/* #pick 层里的所有点击，统一从这里进。
   为什么要绕这一道：抽屉画在地图 SVG 里，而地图的 pointerdown 会
   `setPointerCapture` —— 一旦捕获，随后的 click 目标会被改写成 <svg>，
   元素自己的 onclick 就永远不触发（2026-12-08 实测：抽屉点不中）。
   交给地图那层的路由，用「按下时的真实目标」判断，就绕开了这件事。 */
function pickHit(src) {
  if (!PICK || !src || !src.closest) return false;
  /* 抽屉右上角的 ×：整件事取消掉（不是「取消这一件」）。 */
  if (src.closest('.pkx')) { pickCancel(); return true; }
  const rowEl = src.closest('.pkr');
  if (rowEl) {
    const owner = E.byId(PICK.open);
    if (!owner) return true;
    const i = +rowEl.dataset.pkI;
    if (PICK.mode === 'give') pickGivePick(owner, i);
    else {
      const h = owner.held[i];
      if (h) pickToggleItem({ k: 'char', id: owner.id, i, name: h.name });
    }
    return true;
  }
  const gEl = src.closest('.pkg');
  if (gEl) {
    /* 地面块不再是落点（递交只交给人、丢弃是整片扔在脚下），
       只有拿取／销毁会去勾它。 */
    if (PICK.mode === 'give' || PICK.mode === 'drop') return true;
    const i = +gEl.dataset.pkG;
    const it = (S().ground || [])[i];
    if (it) pickToggleItem({ k: 'ground', i, name: it.name });
    return true;
  }
  const dEl = src.closest('.pkd');
  if (dEl) { pickGiveToChar(dEl.dataset.pkTo); return true; }
  /* 抽屉面板的空白处：吃掉这一下，别让它当成「点地图」去弹地区卡片。 */
  return !!src.closest('#pick');
}

/* 三个入口。
   `PREFS.itemDlg` 打开时走**旧弹窗模式**（R18）：一排勾选框 + 一个目标，
   不画箭头、不支持一件一个去向。它是给调试用的 ——
   测别的功能时，不必先跟一张会挡住半张地图的清单打交道。 */
function bonusGive(c) { return PREFS.itemDlg ? oldGive(c) : pickStart('give', c); }
function bonusTake(c) { return PREFS.itemDlg ? oldTake(c) : pickStart('take', c); }
function bonusDestroy(c) { return PREFS.itemDlg ? oldDestroy(c) : pickStart('destroy', c); }

/* ── 旧弹窗模式（只给调试）────────────────────────────────────
   它不做「一件一个去向」：一组勾选 + 一个去向，全部一起去同一个地方。
   真玩的时候这是不够用的（所以才重做成箭头式），但调试时它更快。 */
function oldGive(c) {
  if (!c.held.length) return toast(L(PICK_NONE.give));
  pickMany(L('old.item.give'), c.held.map((h, i) => ({
    t: h.name, s: E.isOnceItem(h.name) ? L('old.once') : '', val: i,
  })), (vals) => {
    const dsts = pickDstChars(c).map(t => ({
      t: nmTxt(t), s: `${t.dist} · ${E.heldCount(t)}/${E.C.itemsHeldMax}`, val: t.id,
    }));
    pick(L('old.pick.dst'), dsts, (it) => run(() => E.bonus('giveitem', {
      picks: vals.map(i => ({ k: 'held', i, to: it.val })),
    })));
  }, '', L('old.ok'));
}

function oldTake(c) {
  const src = pickSrcChars('take', c);
  const items = [];
  src.forEach(t => t.held.forEach((h, i) => items.push({
    t: h.name, s: `${nmTxt(t)} · ${t.dist}`, val: { k: 'char', id: t.id, i },
  })));
  pickGroundHere(c).forEach(o => items.push({
    t: o.g.name, s: L('old.from.ground'), val: { k: 'ground', i: o.i },
  }));
  if (!items.length) return toast(L(PICK_NONE.take));
  /* 容量在这里不自己算一遍：`takeitem` 已经按「非一次性才算一格」挡过一次，
     调试模式少抄一份判据，就少一个「两边不一样」的机会。 */
  pickMany(L('old.item.take'), items, (vals) => {
    run(() => E.bonus('takeitem', { picks: vals }));
  }, '', L('old.ok'));
}

function oldDestroy(c) {
  const items = c.held.map((h, i) => ({ t: h.name, s: L('old.from.self'), val: { k: 'char', id: c.id, i } }));
  pickGroundHere(c).forEach(o => items.push({ t: o.g.name, s: L('old.from.ground'), val: { k: 'ground', i: o.i } }));
  if (!items.length) return toast(L(PICK_NONE.destroy));
  pickMany(L('old.item.destroy'), items, (vals) => {
    run(() => E.bonus('destroyitem', { picks: vals }));
  }, '', L('old.ok'));
}

/* 地图上的两种点击（由画布的事件委托调用）。
   返回 true ＝ 这一下被「经手物品」吃掉了，别再走选中／看资料那条路。 */
function pickClickToken(id) {
  if (!PICK) return false;
  const c = PICK.actor;
  if (PICK.mode === 'give') {
    if (id === c.id) { PICK.open = c.id; pickRender(); return true; }   // 摊开自己的抽屉
    return pickGiveToChar(id);
  }
  if (!pickSrcChars(PICK.mode, c).some(x => x.id === id)) {
    note(L('pick.badSrc'), L('pick.badSrc.sub'));
    return true;
  }
  PICK.open = (PICK.open === id) ? null : id;
  pickRender();
  return true;
}

/* 点地面（区格／建筑／摄像头都算这块地）。
   递交与丢弃都不用点地：一个要的是**人**，另一个是「全扔在脚下」——
   以前「递交」还得让你点这块地来指定落点，于是抽屉旁边永远拖着一条指向地面的箭头。 */
function pickClickDistrict() {
  if (!PICK) return false;
  return true;                 // 拿取／销毁：地面上的东西要点头上的方块，不是点地
}

/* 点「地上那一堆」里的一格（#gnd 里的 .gnd[data-g]）。
   ★ 这条路由以前调的是一个**根本不存在的函数名**（pickClickGround 从来没定义过）：
     只要在经手物品时点地上那一格，就是 ReferenceError —— 界面看着像「点了没反应」。
     顺手补齐：拿取／销毁＝勾选这一件；递交／丢弃＝地面不是目标，吃掉这一下。 */
function pickClickGround(i) {
  if (!PICK) return false;
  if (PICK.mode === 'give' || PICK.mode === 'drop') return true;
  const it = (S().ground || [])[i];
  if (it) pickToggleItem({ k: 'ground', i, name: it.name });
  return true;
}

/* 点地图外的空白：取消「悬着那一件」的选中，留在经手模式里（Q3 甲）。 */
function pickClickBlank() {
  if (!PICK) return true;
  const pend = pickPending();
  if (pend) { pickRemove(pend); pickRender(); }
  return true;
}

/* ─────────────────────────── 移动 / 选中 ─────────────────────────── */
/* ── 移动模式 ────────────────────────────────────────────────
   以前「走到邻区」和「查看邻区」抢同一个点击：想看邻区的信息，得先把自己挪过去，
   或者吃一句「不能移动」。现在移动是显式的模式：
     点「还能移动几步」那块 → 进模式，把所有能到的区点亮并标上步数
     点亮着的区 → 沿路走过去（每一格都走引擎的正规流程：进场明置、被囚都照旧）
     点「取消移动」/ Esc → 退出，回到「点哪看哪」
   ───────────────────────────────────────────────────────── */
let MOVE = null;   // { steps: Map<区, 步数>, path: Map<区, 上一跳> }

function moveReach(c, maxSteps) {
  const steps = new Map([[c.dist, 0]]);
  const path = new Map();
  let frontier = [c.dist];
  for (let d = 1; d <= maxSteps; d++) {
    const next = [];
    frontier.forEach(k => {
      ((E.DIST[k] && E.DIST[k].adj) || []).forEach(nk => {
        if (steps.has(nk) || !E.DIST[nk]) return;
        steps.set(nk, d);
        path.set(nk, k);
        next.push(nk);
      });
    });
    frontier = next;
  }
  steps.delete(c.dist);         // 原地不算「能走到的区」
  return { steps, path, max: maxSteps };
}

function startMove(c) {
  const s = S();
  if (!s.act) return;
  /* 透支开着时步数 ≤0 也能起步：先给一格，走一格扣一格（第 15 轮）。 */
  const steps = s.act.moves > 0 ? s.act.moves : (E.isOverdraft() ? 1 : 0);
  if (steps <= 0) return;
  MOVE = moveReach(c, steps);
  renderAll();
}

function cancelMove() {
  if (!MOVE) return;
  MOVE = null;
  renderAll();
}

function moveTo(k) {
  const s = S();
  if (!MOVE || !s.act) return;
  const c = E.byId(s.act.id);
  if (!MOVE.steps.has(k)) return note('这一步无法走到该地区', '只能点击亮着的地区');
  // 沿 BFS 的父指针还原路线，一格一格走
  const route = [];
  let cur = k;
  while (cur && cur !== c.dist) { route.unshift(cur); cur = MOVE.path.get(cur); }
  /* 登记这一次走了哪几格（见 ROUTE_ANIM 的注释）：一格也不用登记，
     那种情况两条基准点就够，插值本来就是对的。 */
  if (route.length > 1) ROUTE_ANIM[c.id] = [c.dist].concat(route);
  for (const step of route) {
    if (!E.move(c.id, step)) break;
    if (anyPending()) { MOVE = null; renderAll(); return; }  // renderAll 会接手 pending
  }
  // 还有步数就留在模式里，按新位置重算一遍；没有就自动退出
  MOVE = (S().act && (S().act.moves > 0 || E.isOverdraft()))
    ? moveReach(c, Math.max(1, S().act.moves)) : null;
  renderAll();
}

function selectChar(id, focus) {
  if (S().act) {
    if (S().act.id === id) return;
    return toast('当前正被激活的是另一名角色。请先结束其激活，或撤销先前的操作。');
  }
  if (focus) focusDistrict(E.byId(id).dist);
  focusSet('char', id);
}

/* 把镜头挪到某个区：只在「视野里已经有它、但放得不够大」时才按原样不动 */
function focusDistrict(k) {
  const d = E.DIST[k];
  if (!d) return;
  const inside = d.x > CAM.x + CAM.w * 0.12 && d.x < CAM.x + CAM.w * 0.88
    && d.y > CAM.y + CAM.h * 0.12 && d.y < CAM.y + CAM.h * 0.88;
  if (inside) return;
  CAM.w = CAM0.w / 1.45;
  CAM.h = CAM0.h / 1.45;
  CAM.x = d.x - CAM.w / 2;
  CAM.y = d.y - CAM.h / 2;
  clampCam();
  applyCam();
}

/* 血债到 3 的民众举报：立刻把警方拉到地图上点一个区（实测问题 6）。
   以前只在「移动之后」才检查 pending，于是打一枪血债到 3 也不弹，
   要等下一步移动才冒出来。现在 renderAll 末尾统一检查任何操作。 */
/* 还有没有排着的事件（正在问的 + 队列里的） */
function anyPending() {
  const st = S();
  return !!(st.pending || (st.pendingQ && st.pendingQ.length));
}

function showPending() {
  const st = S();
  /* 队列：引擎可能只把事件放进队列（`S.pending` 是空的），这里补上队头。 */
  if (!st.pending && st.pendingQ && st.pendingQ.length) st.pending = st.pendingQ.shift();
  const p = st.pending;
  if (!p) return;
  st.pending = null;
  /* 事件优先：正在挑物品就先放掉 —— 抽屉那一层会吃掉地图上的点击，
     留着它，下面「点地区」就永远点不到。 */
  PICK = null;
  if (p.type === 'report') {
    MOVE = null;
    AIM = null;
    /* 不再额外弹一条 tip：横幅自己就写着「民众举报 · 选一个地区」＋ 怎么点。
       两条并排挤在顶上，读起来像同一条被说了两遍（而且 tip 会压住横幅的左端）。 */
    askDistrictTarget(E.ORDER.slice(), L('report.title'), (k) => {
      E.reportAt(k);
      renderAll();
    }, true, 'lime', true);
    return;
  }
  /* 血债 5／7 的特警空降：规则书说「空降在指定区」，以前代码写死车站。 */
  if (p.type === 'spawn') {
    MOVE = null;
    AIM = null;
    askDistrictTarget(E.ORDER.slice(), L(p.tier ? 'spawn.title2' : 'spawn.title'), (k) => {
      E.spawnSWAT(k, p.tier || 0);
      renderAll();
    }, true, 'blue', true);
    return;
  }
  /* 盟友自己下车（§9.4）。只在**回合开始时**问一次 —— 规则给的是那个时点。
     拒绝就真的留在担架上，这一回合不再问；想反悔用「撤销」。 */
  if (p.type === 'dismount') {
    const ppl = (p.ids || []).map(id => E.byId(id)).filter(Boolean);
    if (!ppl.length) return;
    const first = ppl[0];
    const car = E.byId(first.st.carriedBy);
    dlg(L('dismount.title'),
      L('dismount.body', { who: `<b>${esc(idTxt(first))}</b>`, carrier: `<b>${esc(car ? idTxt(car) : '?')}</b>` }) + L('dismount.note'),
      [{ label: L('dismount.stay'), cls: 'ghost', fn: closeDlg },
       { label: L('dismount.go'), cls: 'primary', fn: () => {
           closeDlg();
           const r = E.dismount(first.id);
           if (!r.ok) tip(r.why);
           renderAll();
         } }]);
  }
}

/* ─────────────────────────── 顶栏动作 ─────────────────────────── */
/* 宣告投降：**两次**确认（v1.6.6 定，和「重开一局」用同一档）。
   数量不是重点，重点是两次的措辞一路加重：第一次说清代价，第二次才写「确定投降」。
   再往上加没有意义 —— 第三次点和第二次点之间，玩家已经没有任何新信息可读。 */
function surrender() {
  const side = E.curTurn().side;
  const me = side === 'police' ? '警方' : '黑方';
  const foe = side === 'police' ? '黑方' : '警方';
  const finish = () => {
    closeDlg();
    S().over = { winner: foe, why: '对方投降' };
    E.log('big', `⚑ 对局结束：<b>${foe}胜</b>　对方投降`);
    renderAll();
  };
  dlg(L('surrender.t1'), L('surrender.b1', { me }), [
    { label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
    { label: L('surrender.go'), cls: 'warn', fn: () => {
        dlg(L('surrender.t2'), L('surrender.b2', { me, foe }), [
          { label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
          { label: L('surrender.final'), cls: 'warn', fn: finish },
        ]);
      } },
  ]);
}

function snapshotDialog() {
  const s = S();
  const brief = {
    天: E.curTurn().day, 回合: E.curTurn().label,
    支持度: s.support, 血债: s.blood, 容量: `${E.totalUsed()}/${E.totalCap()}`,
    角色: s.chars.map(c => `${nmTxt(c)} ${c.hp}/${c.maxHp} @${c.dist} ${statusText(c)}`),
    摄像: s.monitors.filter(m => m.alive).map(m => m.dist).join('/') || '（无）',
    囚禁: s.jail.map(j => `${(E.byId(j.id) || {}).name}@${j.dist} by ${j.by}`),
  };
  dlg('状态快照', `<pre style="font-family:var(--f-mono);font-size:10.5px;line-height:1.6;white-space:pre-wrap;color:var(--c-ui-textDim)">${esc(JSON.stringify(brief, null, 1))}</pre>`,
    [{ label: '关闭', cls: 'ghost', fn: closeDlg }]);
}

/* ─────────────────────────── 地图相机 ───────────────────────────
   viewBox 就是相机：改它就等于缩放／平移。放大时线也跟着变粗，不会糊。
   滚轮缩放（以指针为锚点）· 拖拽平移 · 双指捏合 · 顶栏 ± 与复位
   ──────────────────────────────────────────────────────────────── */
const CAM0 = { x: -120, y: -200, w: 1880, h: 1400 };
const CAM = Object.assign({}, CAM0);
const CAM_MIN = 8;        // 最多放大到基准的 8 倍（800%）
const CAM_MAX = 5;        // 最多缩到 0.2 倍（20%）。原先 2.8（36%）在极端长宽比下不够用

function applyCam() {
  const m = $('#map');
  if (!m) return;
  m.setAttribute('viewBox', `${CAM.x.toFixed(1)} ${CAM.y.toFixed(1)} ${CAM.w.toFixed(1)} ${CAM.h.toFixed(1)}`);
  syncZoomUI();
}

/* 三套缩放控件（顶栏那组、右边缘滑轨、右下角面板）显示的是同一个数：
   倍率 s = CAM0.w / CAM.w。这里只负责把这个数摊到三个地方去。 */
const Z_MIN = 1 / CAM_MAX, Z_MAX = CAM_MIN;
function zoomScale() { return CAM0.w / CAM.w; }
/* 滑轨上的位置 t（0＝最小，1＝最大）。走对数刻度：线性刻度下
   1×→2× 和 2×→4× 各占一格，前半段几乎不动、后半段一跳一大截，手感是坏的。 */
function zoomRatio() {
  const s = Math.min(Z_MAX, Math.max(Z_MIN, zoomScale()));
  return (Math.log(s) - Math.log(Z_MIN)) / (Math.log(Z_MAX) - Math.log(Z_MIN));
}
function setZoomRatio(t) {
  t = Math.min(1, Math.max(0, t));
  const s = Math.exp(Math.log(Z_MIN) + t * (Math.log(Z_MAX) - Math.log(Z_MIN)));
  zoomAt(s / zoomScale(), .5, .5);
}
function syncZoomUI() {
  const pct = Math.round(zoomScale() * 100) + '%';
  const a = $('#zoomv'), b = $('#zp-val');
  if (a) a.textContent = pct;
  if (b) b.textContent = pct;
  const t = (zoomRatio() * 100).toFixed(2) + '%';
  const k = $('#zknob'), f = $('#zfill');
  if (k) k.style.bottom = t;
  if (f) f.style.height = t;
}
/* 不许把地图拖到看不见：留 28% 的余量 */
function clampCam() {
  const px = CAM.w * 0.28, py = CAM.h * 0.28;
  const minX = CAM0.x - px, maxX = CAM0.x + CAM0.w + px - CAM.w;
  CAM.x = maxX < minX ? CAM0.x + (CAM0.w - CAM.w) / 2 : Math.min(Math.max(CAM.x, minX), maxX);
  const minY = CAM0.y - py, maxY = CAM0.y + CAM0.h + py - CAM.h;
  CAM.y = maxY < minY ? CAM0.y + (CAM0.h - CAM.h) / 2 : Math.min(Math.max(CAM.y, minY), maxY);
}
function zoomAt(f, ax, ay) {
  const nw = Math.max(CAM0.w / CAM_MIN, Math.min(CAM0.w * CAM_MAX, CAM.w / f));
  const k = nw / CAM.w;
  CAM.x += CAM.w * ax * (1 - k);
  CAM.y += CAM.h * ay * (1 - k);
  CAM.w = nw;
  CAM.h = CAM0.h * (nw / CAM0.w);
  clampCam();
  applyCam();
}
/* 复位＝按当前容器的形状取景。
   容器比地图宽（电脑）→ 整张放进去，左右露一点海。
   容器比地图窄（手机／细长的窗口）→ 铺满宽度，上下裁掉一部分；拖动看，或缩小回全图。
   不这么做，meet 会把地图压成中间一条缝。 */
function camFit() {
  const el = $('#map');
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) { Object.assign(CAM, CAM0); return applyCam(); }
  // 窄屏（手机横屏／细长窗口）：铺满宽度，上下裁一点，靠拖动看。
  // 不这么做，meet 会把它压成中间一条缝——反过来，这也是「滚轮缩不回来」的解药。
  if (window.matchMedia('(max-width:1080px)').matches) {
    const h = CAM0.w * (r.height / r.width);
    const hh = Math.max(CAM0.h * 0.30, Math.min(CAM0.h, h));
    Object.assign(CAM, { x: CAM0.x, y: CAM0.y + (CAM0.h - hh) / 2, w: CAM0.w, h: hh });
  } else {
    Object.assign(CAM, CAM0);
  }
  applyCam();
}

/* ─────────────────────────── 总装 ─────────────────────────── */
/* 上帝视角的指示灯：只有开着的时候才出现在顶栏。它不是按钮（按钮在设置里），
   存在的理由只有一个 —— 让你别忘了我现在看的是全图。 */
function syncGodLamp() {
  const el = $('#godlamp');
  if (el) el.hidden = !GOD;
}

function renderAll() {
  try {
    renderAllIn();
  } catch (e) {
    /* 一块面板画炸了，不该把整局冻住 —— v1.5.5 就是这里翻的车：
       激活后面板函数抛了 ReferenceError，renderAll 中断在中途，
       地图刷了新、面板还是旧的、按钮绑的是旧节点，点下去毫无反应。
       现在把异常接住，在地图上挂一条红条，至少能看见「哪一行出错了」，
       而不是一个看起来正常、实际已经死掉的界面。 */
    uiCrash(e);
  }
  /* 阈值事件（民众举报）在**产生它的那一步**立刻处理，而不是等到下一次移动。
     showPending 里会再调 renderAll，用 PENDING_OPEN 防止递归重入。 */
  if (anyPending() && !PENDING_OPEN) {
    PENDING_OPEN = true;
    try { showPending(); } catch (e) { uiCrash(e); } finally { PENDING_OPEN = false; }
  }
  /* 教父能力（第 18 轮）：排在阈值事件**之后**。两者同时发生（民众举报把教父
     亮出来）时，先让选区那个窗出来；玩家选完地，renderAll 会再跑一遍，
     能力这一问自然接上 —— 顺序反过来会让两个「必须选」的窗抢同一刻。 */
  if (!PENDING_OPEN) { try { maybeGodfather(); } catch (e) { uiCrash(e); } }
}

/* 撤销／重做之后，界面上的「临时状态」一律作废（注释不写分节横线：
   体检是切「renderAll 到下一个分节头之间」找 applyNight 的，
   在这里插一个分节头会把那段切短，误报「昼夜不会跟着回合走」）。
   2026-12-08 实测两条，都是这一个原因：
     · 撤销掉「递交物品」之后，抽屉还开着（S.act.bonus 回到 false，
       于是 renderAllIn 里那条「附赠动作已用掉就收抽屉」的判据不再成立）；
     · 撤销之后某个区「能被选中两遍」、别处还留着一层暗罩 ——
       选中的是上一帧的那个东西，而地图已经是新的了。
   时间倒流之后，任何「我正拿着/我正瞄着/我正走着/我正在看」都不再成立，
   所以不猜，直接清空；焦点只在它指向的东西真的没了时才清掉（选区还在就留着）。 */
function clearUIOnTimeTravel() {
  PICK = null;
  AIM = null;
  EYE = null;
  MOVE = null;
  HOLD = null;
  /* 撤销／重做之后，那一问要**重新问**（第 20 轮用户报的 bug）。
     `GF_ASKED` 记的是「已经为谁弹过窗」，它活在界面侧、不进快照 ——
     撤销把 `st.gfAsk` 恢复出来了，这枚印记却还留着，于是再也问不出来，
     看起来就像「教父的一次性能力被撤销吃掉了」。 */
  GF_ASKED = '';
  if (!FO.kind) return;
  let alive = true;
  if (FO.kind === 'char') alive = !!E.byId(FO.key);
  else if (FO.kind === 'district') alive = !!E.DIST[FO.key];
  else if (FO.kind === 'monitor') alive = !!E.DIST[FO.key];
  else if (FO.kind === 'building') alive = !!E.DIST[bsplit(FO.key)[0]];
  if (!alive) { FO.kind = null; FO.key = null; }
}

function renderAllIn() {
  // 移动模式只在「有人正被激活且还有步数」时有效，条件没了就自己退出
  /* 第 16 轮：透支开着时步数扣成负数，模式**不该**跟着退出 ——
     以前这里只看 `moves <= 0`，于是走一步（1 → 0）绿区就没了，
     玩家会以为「透支只能走一步」。 */
  if (MOVE && (!S().act || (S().act.moves <= 0 && !E.isOverdraft()))) MOVE = null;
  /* 临时视角只在「正在等一个地区」的那一刻成立（第 17 轮）。
     任何一次「没有 AIM 的重绘」都把它还回去 —— 重开、读档、撤销、时间倒流
     都会落到这里，所以不需要在每条路上各写一遍。 */
  if (!AIM && EYE) EYE = null;
  /* 经手物品也一样：激活结束／撤销／换人，这次选择就不成立了。
     不主动清的话会留下一个指向旧棋子的抽屉，点它只会报「没有可拾取的物品」。 */
  if (PICK && (!S().act || S().act.bonus || S().act.id !== PICK.actor.id)) PICK = null;
  renderClock(); renderMeters(); renderTurnbar();
  applyNight();                       // 昼夜：跟着 phase 走，见函数上方那段纪律
  renderBldg(); renderGround(); renderTokens(); renderCaps(); renderMons(); renderDetail(); renderLog();
  renderAim();                        // 等目标的横幅
  renderPick();                       // 经手物品的抽屉与计数条（要在棋子画完之后）
  syncGodLamp();                      // 顶栏那盏「作弊中」的灯
  applyFocus();                       // 压暗层永远最后画
  AFTER_RENDER();
}

/* 渲染报错时的那条红条：只报一次（同一条错误不刷屏），并写进 console 与日志。
   故意做成「不会自己消失」—— 它一出现就说明有真 bug，不是提示。 */
let CRASHED = '';
function uiCrash(e) {
  const msg = (e && (e.stack || e.message)) || String(e);
  if (msg === CRASHED) return;
  CRASHED = msg;
  try { console.error('[renderAll]', e); } catch (_) {}
  const host = $('#detail');
  if (host) {
    host.insertAdjacentHTML('afterbegin',
      `<div style="border:1px solid var(--c-ui-danger);color:var(--c-ui-danger);
        padding:8px 10px;margin:0 0 9px;font-size:calc(10.5px * var(--ui));line-height:1.6;
        white-space:pre-wrap;word-break:break-all">界面渲染出错（游戏仍可操作，但这一块是旧的）：
${esc(String(msg).split('\n').slice(0, 4).join('\n'))}</div>`);
  }
}
let PENDING_OPEN = false;

/* ── 地图图例 ─────────────────────────────────────────────────
   色值全部从主题对象里取，不在这里抄十六进制 —— 改配色只改 _theme.py。
   不跟地图缩放：它要是跟着放大，500% 时会盖掉半个屏幕。窗口窄就先折起来。 */
function buildLegend() {
  const el = $('#legend');
  if (!el) return;
  /* 偏好说不要，就别画 —— 而且要把 hidden 重新盖上。
     以前这里只是「画」，取消 hidden 无条件执行；而 beginFromSets() 又直接调本函数，
     于是「设置里关掉图例 → 重开一局」会把图例强行打开。体检也看不出这种错：
     代码里没有任何一行写着「忽略偏好」。 */
  if (!PREFS.legend) { el.hidden = true; el.innerHTML = ''; return; }
  const T = TH.tile, INK = TH.ink, SD = TH.sides;
  const grad = (c) => `linear-gradient(180deg,${INK.main} 0%,${INK.main} 54%,${c} 100%)`;
  const chip = (txt, color) => `<span class="lg-v" style="color:${color}">${txt}</span>`;
  /* 图例里的两枚小样本：铁笼与红叉。画的是同一套几何，只是缩小到 13px */
  const miniCage = `<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"
    style="vertical-align:-2px;margin-right:3px"><g fill="none" stroke="${T.cage}" stroke-width="1.2"
    stroke-linecap="round"><path d="M2.3 2.7v7.6M6.5 1.7v9.6M10.7 2.7v7.6"/>
    <path d="M1.7 4.3h9.6M1.7 8.7h9.6"/></g></svg>`;
  const miniX = `<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"
    style="vertical-align:-2px;margin-right:3px"><path d="M2.7 2.7 10.3 10.3M10.3 2.7 2.7 10.3"
    fill="none" stroke="${T.deadX}" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  /* 摄像头的小样本：和地图上同一块「圆底板 + 上半黑 → 下半色」。
     13px 画不下那枚镜头筒 —— 图例只回答「这块色的是什么」，
     图标的事留给地图（那时它有 26–34 像素）。 */
  const miniMon = (id, bot) => `<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"
    style="vertical-align:-2px;margin-right:3px"><defs>
    <linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${INK.main}"/><stop offset=".55" stop-color="${INK.main}"/>
      <stop offset="1" stop-color="${bot}"/></linearGradient></defs>
    <circle cx="6.5" cy="6.5" r="5.4" fill="url(#${id})" stroke="${INK.soft}" stroke-width=".9"/></svg>`;
  const miniSky = miniMon('lgSkyG', SD.police.line);
  const miniCam = miniMon('lgCamG', TH.cam.gray);
  const sw = (bg) => `<span class="lg-sw" style="background:${bg}"></span>`;
  /* 舆论容量的四颗小圆点（v1.6.4）。地图上那排圆点是玩家最常看的东西之一，
     而「涂黑的那几颗」是新加的说法 —— 不解释，就没人知道它不是「空」。
     画的是和地图同一套：空心＝还没用、蓝／红＝谁占着、涂黑＝被炸掉了。 */
  const capDot = (cls) => `<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"
    style="vertical-align:-2px;margin-right:3px"><circle cx="6.5" cy="6.5" r="4.6"
    class="lg-cd ${cls}"/></svg>`;

  el.innerHTML = `
    <button class="lg-h" id="lg-toggle" aria-expanded="true">
      <span>${L('lg.title')}</span><i id="lg-fold">${L('lg.fold')}</i></button>
    <div class="lg-b">
      <div class="lg-r"><span class="lg-k">${L('lg.hp')}</span>
        <span class="lg-bar"><i></i></span><span class="lg-t">${L('lg.hpbar')}</span>
        ${chip('8/8', '#FFFFFF')}<span class="lg-t">${L('lg.full')}</span>
        ${chip('5/8', T.hpLow)}<span class="lg-t">${L('lg.low')}</span>
        ${chip('(+2)', T.hpArmor)}<span class="lg-t">${L('lg.armor')}</span>
      </div>
      <div class="lg-r"><span class="lg-k">${L('lg.state')}</span>
        <span class="lg-t">🩸 ${stBadge('dying')}</span><span class="lg-t">💫 ${stBadge('unconscious')}</span>
        <span class="lg-t">⚡ ${stBadge('stunned')}</span><span class="lg-t">🪢 ${stBadge('subdued')}</span>
      </div>
      <div class="lg-r"><span class="lg-k">${L('lg.over')}</span>
        ${miniCage}<span class="lg-t">${L('lg.cage')}</span>
        ${miniX}<span class="lg-t">${L('lg.dead')}</span>
      </div>
      <div class="lg-r"><span class="lg-k">${L('lg.cd')}</span>
        <span class="lg-t">${L('lg.cdnote')}</span>
      </div>
      <div class="lg-r"><span class="lg-k">${L('lg.mon')}</span>
        ${miniSky}<span class="lg-t">${L('lg.monsky')}</span>
        ${miniCam}<span class="lg-t">${L('lg.moncam')}</span>
      </div>
      <div class="lg-r"><span class="lg-k">${L('lg.bldg')}</span>
        ${sw(grad(SD.police.line))}<span class="lg-t">${L('lg.sp')}</span>
        ${sw(grad(SD.mafia.line))}<span class="lg-t">${L('lg.ho')}</span>
        ${sw(TH.board.paper)}<span class="lg-t">${L('lg.plain')}</span>
      </div>
      <div class="lg-r"><span class="lg-k">${L('lg.cap')}</span>
        ${capDot('e')}<span class="lg-t">${L('lg.capE')}</span>
        ${capDot('p')}<span class="lg-t">${L('lg.capP')}</span>
        ${capDot('m')}<span class="lg-t">${L('lg.capM')}</span>
        ${capDot('x')}<span class="lg-t">${L('lg.capX')}</span>
      </div>
    </div>`;

  const toggle = () => {
    el.classList.toggle('fold');
    const folded = el.classList.contains('fold');
    $('#lg-toggle').setAttribute('aria-expanded', String(!folded));
    $('#lg-fold').textContent = folded ? L('lg.unfold') : L('lg.fold');
  };
  $('#lg-toggle').onclick = toggle;
  el.hidden = false;
  if (window.innerWidth < 1080) toggle();   // 窄窗口先折起来，别让它挡住地图
}

/* ── 开局 set 选择 ──────────────────────────────────────────────
   两套固定开局，各 5 套（第 2-4 轮各加一套）。选完才建局 —— 规则 §3.2 的「构筑公开」由这里的
   「阵容」一栏承担；§3.3 的「位置保密」则靠引擎只把区写进自己的棋子。 */
const PG = { police: SETS.police[0].id, mafia: SETS.mafia[0].id };
const pgSet = side => SETS[side].find(s => s.id === PG[side]) || SETS[side][0];
const pgLineup = list => (list || []).map(([n, c]) => `${n}×${c}`).join(' · ');

function renderPregame() {
  const cols = $('#pg-cols');
  if (!cols) return;
  /* 第 2-4 轮：横屏下「同一行的两个 set 高度相等」。
     两列是共用行轨道的 subgrid：它们必须跨同样的行数（表头 + 最多那一边的卡数），
     否则行轨道对不上；行数写进 inline 的 grid-row，CSS 里的 subgrid 才能共用。 */
  const rows = 1 + Math.max(...['police', 'mafia'].map(side => SETS[side].length));
  cols.style.setProperty('--pg-rows', String(rows));
  const col = (side, title) => {
    const cards = SETS[side].map(s => {
      const own = pgLineup(side === 'police' ? s.police : s.mafia);
      const lines = [`<b>阵容</b> ${esc(own)}`];
      if (s.hideout) lines.push(`<b>窝点</b> ${esc(s.hideout)}`);
      else lines.push(`<b>市长</b> ${esc((s.start['市长'] || [])[0] || '—')}`);
      return `<button class="pg-set${PG[side] === s.id ? ' on' : ''}" data-side="${side}" data-id="${esc(s.id)}">
        <div class="nm">${esc(s.name)}</div>
        <div class="ln">${esc(s.line)}</div>
        <div class="meta">${lines.join('<br>')}</div>
      </button>`;
    }).join('');
    return `<div class="pg-col ${side}"><div class="pg-hd"><i></i>${esc(title)}
      <small>${side === 'police' ? L('pg.police') : L('pg.mafia')}</small></div>${cards}</div>`;
  };
  cols.innerHTML = col('police', '警方') + col('mafia', '黑方');
  cols.querySelectorAll('.pg-set').forEach(b => {
    b.onclick = () => { PG[b.dataset.side] = b.dataset.id; renderPregame(); };
  });
  const ps = pgSet('police'), ms = pgSet('mafia');
  const sum = $('#pg-sum');
  if (sum) sum.textContent = L('pg.sum', { p: ps.name, m: ms.name, h: ms.hideout });
}

function showPregame() {
  renderPregame();
  const el = $('#pregame');
  if (el) el.hidden = false;
}

function beginFromSets() {
  const ps = pgSet('police'), ms = pgSet('mafia');
  GOD = false; FO.kind = null; FO.key = null;
  /* 界面上的临时态一律清掉：上一个对局可能还挂着「等一个地区」的回调，
     留着它，新开局第一屏就会冒出一条指向旧对局的横幅。 */
  clearAim(); PICK = null; MOVE = null; HOLD = null;
  E.newGame({
    police: ps.police, mafia: ms.mafia,
    start: Object.assign({}, ps.start, ms.start),
    hideout: ms.hideout,
  });
  E.log('rule', L('pg.log', { p: ps.name, m: ms.name, h: ms.hideout }));
  E.beginTurn();
  $('#pregame').hidden = true;
  GAME_ON = true;
  syncGodLamp(); renderAll(); camFit(); buildLegend();
  maybeHelp();
}

/* back：从「设置 › 帮助」点进来的，关掉以后回到设置那一页。
   开局自动弹的那一次不带 back —— 那时没有设置面板可以回去。 */
function helpDialog(back) {
  dlg(L('help.title'), L('help.body'),
    [{ label: L('help.ok'), cls: 'primary', fn: () => { closeDlg(); if (back) openSettings(back); } }],
    null, null, 'fixed');
}
function maybeHelp() {
  if (localStorage.getItem('vt_help_seen') === '1') return;
  localStorage.setItem('vt_help_seen', '1');
  helpDialog();
}

/* 顶栏那两条动作（存档／设置）在 boot() 里才有具体实现，
   而键盘要在模块级调用它们 —— 用一个钩子接上，不把 boot 的内部变量抬出来。 */
let ACT_SAVE = null, ACT_SET = null;
/* 存档是异步的（要开保存框），连按两下 Ctrl+S 会弹两个框 —— 一个开关挡住。 */
let SAVING = false;
/* 对局正式开始后才拦「关页面／刷新」（Q19）。开局选 set 那一步不拦 ——
   那时候还没有任何进度可以丢。 */
let GAME_ON = false;
window.addEventListener('beforeunload', (e) => {
  if (!GAME_ON) return;
  e.preventDefault();
  e.returnValue = '';          // 有些浏览器只认这一句
  return '';
});

/* ═══════════════════════════ 键盘 ═══════════════════════════

   两条设计原则（用户 2026-12-08 的原话）：
     · 所有操作尽量**只用左手**（左半个键盘）就能完成；
     · 容易被误触、或后果严重的，不要和别的键挤在一起 —— 该确认就确认。

   所以这张表里右侧那一列（`ask`）不是装饰：
     ask: true   → 按下去先出一个 2 秒的短提示，再按一次才真做（不取目标的那种）
     ask: 'cond' → 视情况（宣传／恐吓：只有一种选择时才确认）

   键位**不写死在事件处理里** —— 处理函数只问「这个键是哪条动作」，
   所以以后要做自定义键位，改这张表就够了。

   字母键的取法（2026-12-11 第 13 轮）：**优先英文单词首字母**，冲突时让
   「更常按、更直觉」的那个占首字母。所以 S 给了 Search（搜查），
   制伏退到 **B = Bind**（束具那件事本来就是「绑」）；装摄像头 = **V = Video**。
   三者都在左手区（B、V 在下排中间），和其余字母键一致。
   ─────────────────────────────────────────────────────────────── */
const KEYMAP = {
  attack:    { k: ['a'] },                 // Attack
  watch:     { k: ['w'] },                 // Watch
  evade:     { k: ['e'], ask: true },      // Evade
  /* H 让给「经手物品」（Handle，第 15 轮）——那是全场最常按的一件事。
     潜藏退到 **Q = Quiet**：还在左上角那片左手区，和 A W E 挨着。 */
  conceal:   { k: ['q'], ask: true },      // Quiet（原来是 Hide 的 H）
  dash:      { k: ['d'], ask: true },      // Dash
  firstaid:  { k: ['f'] },                 // First-aid
  carry:     { k: ['c'] },                 // Carry
  subdue:    { k: ['b'] },                 // Bind（束具；S 让给「搜查」，因为 Search 的首字母更硬）
  search:    { k: ['s'] },                 // Search
  setmonitor:{ k: ['v'], ask: true },      // Video（装摄像头要扣支持度，误触代价大 → 二次确认）
  negotiate: { k: ['n'] },                 // Negotiate（谈判，只有谈判专家手上有这颗）
  speech:    { k: ['2'], ask: 'cond' },    // 宣传（警方）
  intimidate:{ k: ['2'], ask: 'cond' },    // 恐吓（黑方）
  sabotage:  { k: ['x'], ask: true },      // 破坏监控
  useitem:   { k: ['t'] },                 // Tool
  rescue:    { k: ['r'] },                 // Rescue
  alert:     { k: ['g'], ask: true },      // Guard
  /* I ＝ 囚入（Imprison，第 2-2 轮用户点名）。它不在动作面板上 ——
     它是**自由行为**那一栏里的一颗（扛着人、且本区有属于自己阵营的牢时才出现），
     但照样进这张表：设置里的键位表是从这张表生成的，漏了她就没有一处记载。 */
  jail:      { k: ['i'] },
  /* 「移动」不是动作面板上的一条动作（它有自己的按钮 #do-move），
     但它**是一个快捷键**，所以照样进这张表 —— 不然「设置 › 按键」里的
     键位表会漏掉它（2026-12-08 实测：就是漏了这一条）。 */
  move:      { k: ['1'] },                 // Move
};
/* 「R＝休养或救援」「空格/Enter＝激活或结束」这两组不在这张表里：
   它们不是「某一条动作」，而是**当前界面的状态**决定的。见 keyPress()。 */

const keyLabelOf = (id) => {
  const m = KEYMAP[id];
  return (m && m.k.length) ? m.k[0].toUpperCase() : '';
};
/* 动作标题后面挂的那一小段：`攻击 (A)`。设成可关 —— 熟手不需要，新手需要。
   `.kb` 把键位排成小一号（和动作标题后面那一小段同一套样式），
   所以「激活 (空格 / Enter)」这种长标签也不会盖过按钮本身。 */
function keyTag(txt) {
  if (!PREFS.keyHints || !txt) return '';
  return `<span class="kb"> (${esc(txt)})</span>`;
}
function keyBadge(id) {
  const l = keyLabelOf(id);
  return l ? keyTag(l) : '';
}

/* 二次确认（Q17）：2 秒的短提示 ＋ 两颗按钮。
   三条取消路径都要通：等它自己消失、按 Esc、点「取消」。
   按**别的**快捷键也算取消 —— 而且要接着把那个键正常执行掉。 */
/* 二次确认的唯一真相：一次「登记 → 2 秒内再按同一个键 → 执行」。
   ★ 2026-12-08 第 4 轮改了三处：
     ① **去掉「确定／取消」两颗按钮**（用户原话：有鼠标就直接去右边栏点动作了，
        这两颗按钮只是难看）。于是它退回成一条纯提示；
     ② **超时 = 取消**，点叉号也 = 取消（TIP_CLOSE 回调）；
     ③ 键名**一律存小写**。以前存的是显示用的 'G'，而按下的键是小写 'g'，
        比较永远不相等 —— 于是「再按一次 G」只是把提示重新刷了一遍，
        根本没有确认（实测 P0-3 报的就是这个）。 */
const ASK_MS = 2000;        // 二次确认的窗口（用户定：2 秒）
/* act：这次确认属于哪一条动作。界面要据此把那一格按钮点亮（第 6 轮）——
   键盘和鼠标走的是同一套状态，所以它记在这里，不另起一份。 */
/* at：登记这一下的时刻。S2 第②道闸要用它 ——
   「连按两下」和「先想一下再确认」在时间上分得开，250ms 是那条线。 */
let CFM = { key: '', keys: [], fn: null, t: 0, gen: 0, act: null, at: 0 };
let CFM_GEN = 0;
/* 二次确认的最短间隔（S2 第②道闸）：比这更快的第二下不算确认。
   250ms 比人类双击（≈120–180ms）略长一点，比「看一下再决定」短得多。 */
const CFM_GAP = 250;
function keyCancel() {
  CFM = { key: '', keys: [], fn: null, t: 0, gen: 0, act: null, at: 0 };
  hideTip();
  paintHold();
}

/* 「这个键现在还能触发另一件事吗？」（第 16 轮）
   只有这种时候才值得用 250ms 拦一下：玩家按的第二下可能本来想做那件别的事。
   判据不另写一份键位表 —— 直接问界面上那排动作按钮，它们是唯一的真相。 */
function keyAlsoOtherAct(k) {
  if (!CFM.act) return false;              // 结束激活这类「不属于任何动作」的确认：不拦
  const names = [...document.querySelectorAll('#detail [data-act]')].map(b => b.dataset.act);
  return names.some(n => n !== CFM.act && (KEYMAP[n] || { k: [] }).k.includes(k));
}
/* keys：这次确认认**哪几个键**（第 12 轮）。不给就只认 kLab 那一个。
   为什么要它：「结束激活」现在是「空格 或 Enter」，而且用户要求
   **第一次按哪个、第二次按另一个，都算数** —— 只存一个键名做不到这件事。
   存的是小写原样（空格是 ' '、回车是 'enter'），判据那边也照这个比。 */
function keyAsk(kLab, text, fn, act, keys) {
  const gen = ++CFM_GEN;
  const list = (keys && keys.length ? keys : [kLab]).map(x => String(x).toLowerCase());
  CFM = { key: list[0], keys: list, fn, t: Date.now() + ASK_MS, gen, act: act || null, at: Date.now() };
  /* 「拿在手上还没落地」的那一格亮绿 —— 二次确认也是「还没落地」的一种。 */
  paintHold();
  /* ★ 第 2-1 轮顺手修的真 bug：这个回调以前是**第 4 个**参数，而 `tip()`
     只收三个（msg, ms, onClose）—— 于是它每次都被丢掉：提示自己走完以后
     CFM 没清、那一格绿也没还，界面停在一个「还在等你确认」的样子上。
     键盘再按同一个键时靠时间戳兜住了，所以平时只是看着脏，不是死锁。 */
  /* 这是「倒计时条该露出来」的第一个场合：**它真的在倒计时** ——
     2 秒内不按，这次操作作废；条走到头就是那一刻。
     「提示：」也在这里加：它确实是在提醒你「还要按一下」。 */
  tip(text, { ms: ASK_MS, bar: true, label: true, onClose: () => {
    /* 自己消失（或点了叉号）：这次操作作废。代次对不上说明已经被换掉/取消了。 */
    if (CFM.gen === gen) { CFM = { key: '', keys: [], fn: null, t: 0, gen: 0, act: null, at: 0 }; paintHold(); }
  } });
}

/* 按某个动作按钮（不绕过它自己的可用性判断 —— 键盘和鼠标必须同一套规则）。
   返回 false ＝ 这个角色压根没有这条动作（阵营／职业限制）。 */
function pressAct(id) {
  const b = document.querySelector(`#detail [data-act="${id}"]`);
  if (!b) return false;
  if (b.disabled) { toast(b.title || L('key.noAct')); return true; }
  if (AIM) aimCancel();
  if (PICK) pickCancel();
  b.click();
  return true;
}

/* ── 攻击／制伏：动作、搜查后追击、别的附赠动作，三条路（Q18）──
   用户写的那段伪代码我改了结构：不逐条 if-else 枚举八种组合，
   而是先**算出这次能走哪几条路**，再按条数决定 ——
   0 条说原因，1 条直接走，多条才问。枚举组合的写法每加一条路就要重写一遍。 */
const atkPoolOf = (c) => S().chars.filter(t => t.dist === c.dist && t.side !== c.side
  && E.alive(t) && !t.st.jailed && E.seenBy(t, c.side));

function strikePaths(c, id) {
  const s = S(), out = [];
  /* 第 16 轮：透支开着时「动作」这一条也还在 ——
     原来只判 `!s.act.action`，于是透支下按 A 会被判成「没有可走的路」，
     报的却是「本区没有可见的敌人」（鼠标点同一颗按钮却是好的）。 */
  if (!s.act.action || E.isOverdraft()) {
    const ck = E.check(c, id);
    if (ck.ok && (id !== 'attack' || atkPoolOf(c).length)) out.push({ via: 'action' });
  }
  const bs = (E.bonusSources(c) || []).filter(b => b.ok !== false);
  if (bs.some(b => b.id === 'chase')) out.push({ via: 'chase' });
  if (id === 'subdue' && bs.some(b => b.id === 'userope')) out.push({ via: 'userope' });
  return out;
}

function chaseSubdue(c) {
  /* 同一份名单：同区 + 活着（`E.chaseTargets`）＋ 现在还失能 ＋ 玩家看得见。 */
  const pool = (E.chaseTargets(c) || []).filter(t => E.disabled(t) && visOf(t) !== 'ghost');
  if (!pool.length) return toast(L('key.chase.none'));
  askTarget(pool, actLabel('subdue') + ' · ' + L('key.via.chase'), (tid) => {
    const tools = E.check(c, 'subdue').tools || [];
    if (!tools.length) return toast(L('key.needBind'));
    run(() => E.bonus('chase', { target: tid, mode: 'subdue' }));
  });
}
function ropeSubdue(c) {
  const pool = S().chars.filter(t => t.dist === c.dist && t.side !== c.side
    && E.alive(t) && E.disabled(t) && !t.st.restraint);
  askTarget(pool, actLabel('subdue') + ' · ' + L('key.via.rope'), (tid) =>
    run(() => E.bonus('userope', { target: tid })));
}

function runPath(c, id, via) {
  if (via === 'chase') {
    if (id === 'subdue') return chaseSubdue(c);
    toast(L('key.via.chase', { a: actLabel('attack') }), { label: true });
    return chooseWeapon(c, E.check(c, 'attack').opts, 'attack',
      (tid, atk) => run(() => E.bonus('chase', { target: tid, mode: 'attack', atk })));
  }
  if (via === 'userope') { toast(L('key.via.rope', { a: actLabel(id) }), { label: true }); return ropeSubdue(c); }
  return pressAct(id);
}

function keyStrike(c, id) {
  const paths = strikePaths(c, id);
  if (!paths.length) {
    const ck = E.check(c, id);
    return toast(ck.ok ? L('key.noTarget') : ck.why);
  }
  const name = actLabel(id);
  if (paths.length === 1) {
    const via = paths[0].via;
    /* 两条「附赠动作」路各自一句话 —— 不拼键名，体检脚本要按字面量找键。 */
    if (via === 'chase') toast(L('key.via.chase', { a: name }), { label: true });
    else if (via === 'userope') toast(L('key.via.rope', { a: name }), { label: true });
    return runPath(c, id, via);
  }
  /* 多条路：**问**（Q18 的三个方案里选甲）。
     理由写在 `待做.md`：这两条路花的是不同的资源（动作 vs 附赠动作），
     默认挑一个等于替玩家做一次资源分配，而他可能正想留着动作做别的。
     `pick()` 本身支持数字键，所以问一句的成本是一次按键。 */
  pick(name + ' · ' + L('key.which'), paths.map(p => ({
    t: p.via === 'action' ? L('key.use.action', { a: name })
      : p.via === 'chase' ? L('key.use.chase', { a: name })
      : L('key.use.rope', { a: name }),
    s: p.via === 'action' ? L('key.slot.action') : L('key.slot.bonus'),
    val: p.via,
  })), (it) => runPath(c, id, it.val));
}

/* ⚠ 「正在通过附赠动作…」这几句带 `label:true`（第 2-2 轮）：它们是**提醒**，
   不是结论 —— 玩家按 A 想用动作打，结果走的是附赠动作那一条；说一声「你现在
   花的是附赠动作」。同一句话在任何别的地方都是废话，所以只有这几处加「提示：」。
   「本区没有可见的敌人」「已放下谁」不加：它们本身就是答案。 */

/* ── Shift + 动作键：用附赠动作做同一件事（第 15 轮）──────────────
   为什么是「Shift」而不是另找三个字母：附赠动作不是另一件事，
   而是**同一件事换个预算**。Shift+A/B/F 读作「攻击／制伏／急救，但用附赠动作」，
   一次就记住了；另给绳索一个字母、给急救一个字母，玩家要记六件事。
   `strikePaths()` 已经把「走哪几条路」算好了（动作／追击／绳索），
   这里只把「动作」那一条**滤掉** —— 剩下的就是附赠能做的。 */
const SHIFT_ACT = { a: 'attack', b: 'subdue', f: 'firstaid' };

function keyBonusAct(c, letter) {
  const id = SHIFT_ACT[letter];
  if (!id) return false;
  if (id === 'firstaid') return bonusFirstaid(c);
  return keyStrikeBonus(c, id);
}

function keyStrikeBonus(c, id) {
  const paths = strikePaths(c, id).filter(p => p.via !== 'action');
  if (!paths.length) return toast(L('key.noBonusAct', { a: actLabel(id) }));
  if (paths.length === 1) {
    const via = paths[0].via;
    if (via === 'chase') toast(L('key.via.chase', { a: actLabel(id) }), { label: true });
    else if (via === 'userope') toast(L('key.via.rope', { a: actLabel(id) }), { label: true });
    return runPath(c, id, via);
  }
  const name = actLabel(id);
  pick(name + ' · ' + L('key.which'), paths.map(p => ({
    t: p.via === 'chase' ? L('key.use.chase', { a: name }) : L('key.use.rope', { a: name }),
    s: L('key.slot.bonus'),
    val: p.via,
  })), (it) => runPath(c, id, it.val));
}

/* 附赠动作的「快速急救」：急救员专属，只解濒死、不回血（见引擎 firstaid-bonusaction）。
   目标池和按钮那条路完全一样 —— 同一份判据，两处入口。 */
function bonusFirstaid(c) {
  const b = (E.bonusSources(c) || []).find(x => x.id === 'firstaid-bonusaction');
  if (!b) return toast(L('key.noBonusAct', { a: actLabel('firstaid') }));
  if (b.ok === false) return toast(b.why || L('key.noBonusAct', { a: actLabel('firstaid') }));
  const pool = S().chars.filter(x => x.dist === c.dist && x.st.down && !x.st.dead);
  if (!pool.length) return toast(L('key.noDown'));
  askTarget(pool, actLabel('firstaid') + ' · ' + L('key.pickTarget'), (tid) =>
    run(() => E.bonus('firstaid-bonusaction', { target: tid })));
}

/* ── H：经手物品（第 15 轮）────────────────────────────────────
   四件事本来就是一组：递交／拿取／销毁（三个附赠动作）＋ 丢弃（自由行为）。
   以前它们散在右栏「附赠动作」和「自由行为」两处，玩家要记住「丢弃不花预算、
   其余花附赠动作」才能找对地方。H 把它们收在一句话里：**这件东西要怎么经手。**
   每一条是不是能做，直接读 `bonusSources()` / 手上有没有东西 —— 不写第二份判据。 */
function keyHand(c) {
  /* 和鼠标走同一个入口：先把「拿在手上」的东西撤干净（移动绿区／瞄准／抽屉），
     再开这一层的四选一。`clickBonus()` 也是这么做的。 */
  dropTransient();
  const bs = E.bonusSources(c) || [];
  const find = (id) => bs.find(b => b.id === id) || null;
  const rows = [];
  const addB = (id, key, fn) => {
    const b = find(id);
    if (!b) return;
    rows.push({ t: L(key), s: b.ok === false ? (b.why || '—') : b.s, val: id, disabled: b.ok === false, fn });
  };
  addB('giveitem', 'key.hand.give', () => bonusGive(c));
  addB('takeitem', 'key.hand.take', () => bonusTake(c));
  addB('destroyitem', 'key.hand.dest', () => bonusDestroy(c));
  /* 丢弃是自由行为：不花动作、不花附赠动作，所以它永远可选（只要手上有东西）。 */
  const canDrop = c.held.length > 0;
  rows.push({
    t: L('key.hand.drop'),
    s: canDrop ? L('key.hand.drop.s') : L('key.hand.drop.no'),
    val: 'dropitem', disabled: !canDrop,
    fn: () => clickFree('dropitem', c),
  });
  const usable = rows.filter(r => !r.disabled);
  if (!usable.length) return toast(L('key.hand.none'));
  /* 只有一件事能做就直接做 —— 一个只有一个选项的窗是白挡一下。 */
  if (usable.length === 1) return usable[0].fn();
  pick(L('key.hand.title'), rows, (it) => {
    const r = rows.find(x => x.val === it.val);
    if (r && r.fn) r.fn();
  });
}

/* 急救（Q15）：快捷键走**徒手**（要快捷，就别在中间插一道选择）。
   身上带着医疗物品时说一声 —— 只是说一声，不拦。 */
function keyFirstaid(c) {
  const kits = c.held.filter(h => MED_KITS.includes(h.name));
  if (kits.length) toast(L('key.bare', { kit: kits[0].name }), { label: true });
  const pool = S().chars.filter(x => x.dist === c.dist && x.st.down && !x.st.dead && x.id !== c.id);
  if (!pool.length) return toast(L('key.noDown'));
  askTarget(pool, actLabel('firstaid') + ' · ' + L('key.pickTarget'),
    (tid) => run(() => E.perform('firstaid', { target: tid })));
}

/* 宣传／恐吓（Q16 读法甲）：
   有两种选择 → 弹选择框，那一步本身就是闸，不再确认；
   只剩一种 → 按下去就生效，所以反而要一次确认。 */
function keyYell(c) {
  const isPol = c.side === 'police';
  const id = isPol ? 'speech' : 'intimidate';
  const b = document.querySelector(`#detail [data-act="${id}"]`);
  if (!b) return false;
  if (b.disabled) return toast(b.title || L('key.noAct'));
  if (isPol) {
    return keyAsk('2', L('key.ask.yell', { a: actLabel('speech') }),
      () => pressAct('speech'), 'speech');
  }
  const ck = E.check(c, 'intimidate');
  if (!ck.ok) return toast(ck.why);
  if (ck.heavy) return pressAct('intimidate');
  return keyAsk('2', L('key.ask.yell', { a: actLabel('intimidate') }),
    () => run(() => E.perform('intimidate', { heavy: false })), 'intimidate');
}

/* 一个键 → 一条动作。名次按当前动作栏里**真的有**的那颗按钮找，
   所以「宣传／恐吓」同一个 2 键能落到各自阵营的那一条。 */
function keyAct(c, k) {
  const names = [...document.querySelectorAll('#detail [data-act]')].map(b => b.dataset.act);
  const id = names.find(n => (KEYMAP[n] || { k: [] }).k.includes(k));
  if (!id) return false;
  /* 灰按钮按下去先说原因 —— 尤其是带二次确认的那几个（安装监控、潜藏、戒备…）：
     以前会先弹「再按一次 V 以确认」，按了第二次才告诉你「本区已有天网」，
     等于让人白按一下。原因本来就在按钮的 title 上。 */
  const btn = document.querySelector(`#detail [data-act="${id}"]`);
  if (btn && btn.disabled) { toast(btn.title || L('key.noAct')); return true; }
  if (id === 'attack' || id === 'subdue') return keyStrike(c, id), true;
  if (id === 'firstaid') return keyFirstaid(c), true;
  if (id === 'speech' || id === 'intimidate') return keyYell(c), true;
  const m = KEYMAP[id];
  if (m && m.ask === true) {
    return keyAsk(k.toUpperCase(), L('key.ask.act', { k: k.toUpperCase(), a: actLabel(id) }),
      () => pressAct(id), id), true;
  }
  return pressAct(id);
}

/* 主入口。return true ＝ 这个键被吃掉了。 */
function keyPress(e) {
  /* 开局 set 选择（第 2-4 轮）：确定键（空格／大键盘 Enter／小键盘 Enter）＝开始对局。
     它不受「显示键位」开关影响 —— 这不是一条动作快捷键，是这一屏的默认确认键。
     弹窗（如玩法指南）压在上面时不抢，让弹窗那套走。 */
  const pg = $('#pregame');
  if (pg && !pg.hidden) {
    if ($('#mask') && !$('#mask').hidden) return false;
    const pgRaw = e.code === 'NumpadEnter' ? 'Enter' : e.key;
    if (pgRaw === 'Enter' || pgRaw === ' ' || pgRaw === 'Spacebar') {
      if (e.repeat) return true;
      const go = $('#pg-go');
      if (go) go.click();
      return true;
    }
    return false;
  }
  if (!PREFS.keys) return false;
  /* 弹窗开着时归 dlg 那套管（它有编号、Enter/Esc），别在这里抢 */
  if ($('#mask') && !$('#mask').hidden) return false;

  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return false;

  /* 小键盘的 Enter 在某些外接键盘／输入法下 `key` 不是 'Enter'。
     第 12 轮用户点名「大键盘 Enter 或小键盘 Enter 都算」，所以这里按 `code`
     把它归一成 'Enter' —— 后面所有判据（含二次确认登记的那组键）都只看 raw。 */
  const raw = e.code === 'NumpadEnter' ? 'Enter' : e.key;
  const k = raw.length === 1 ? raw.toLowerCase() : raw;

  /* ★ S2 第①道闸（第 15 轮）：按住不放产生的连发，一律不算「又按了一下」。
     没有这一行，按住空格 200ms 就能连出十几个 keydown ——
     「再按一次确认」会被它们骗过去，等于一按到底就结束激活。 */
  if (e.repeat) return true;

  /* S2：把「哪个键算确定、哪个键算取消」写成明表，不再靠浏览器默认行为。
     确定键 ＝ 空格 ＋ 大键盘 Enter ＋ 小键盘 Enter（一键多源，像 RPG 的 A 键）；
     取消键 ＝ Esc ＋ 小键盘小数点 ＋ Backspace ＋ Delete。
     小键盘的 `.` 在某些键盘上 `key` 是 'Delete'／'.'／'Decimal'，三种都认。 */
  const isConfirm = raw === 'Enter' || raw === ' ' || k === 'spacebar';
  const isCancel = raw === 'Escape' || raw === 'Backspace' || raw === 'Delete'
    || e.code === 'NumpadDecimal' || k === '.';

  /* ★ S2 第③道闸：弹窗刚关掉的 250ms 内，主界面不认这两组键。
     玩家不需要学习这条 —— 「刚关掉一个窗、紧接着的那一下」在人类操作里
     本来就属于上一个动作。 */
  if (DLG_CLOSED && Date.now() - DLG_CLOSED < DLG_ABSORB && (isConfirm || isCancel)) return true;

  /* ── Ctrl 组合 ── */
  if (e.ctrlKey || e.metaKey) {
    if (e.altKey) return false;
    if (k === 'z') { e.preventDefault(); if (!E.undo()) toast(L('key.noundo')); else { clearUIOnTimeTravel(); renderAll(); } return true; }
    if (k === 'y') { e.preventDefault(); if (!E.redo()) toast(L('key.noredo')); else { clearUIOnTimeTravel(); renderAll(); } return true; }
    if (k === 's') { e.preventDefault(); if (ACT_SAVE) ACT_SAVE(); return true; }
    if (raw === ',') { e.preventDefault(); if (ACT_SET) ACT_SET(); return true; }
    return false;
  }

  /* 取消键（Esc／小键盘 .／Backspace／Delete）：先撤掉「再按一次」那道确认
     （Q17 的三条取消路径之一），没有确认在进行时让给下面那层
     （取消瞄准／取消选中／关弹窗，见 boot 里那个 keydown）。 */
  if (isCancel) {
    if (CFM.fn) { e.preventDefault(); keyCancel(); return true; }
    return false;
  }

  /* ── 二次确认还没走完 ── */
  if (CFM.fn) {
    const f = CFM.fn;
    /* 认一组键（第 12 轮）：默认只有登记时那一个；「结束激活」登记了三个
       （空格／大键盘 Enter／小键盘 Enter），**第一次按空格、第二次按 Enter 也算数**。
       两边的写法统一成「小写原样」：空格是 ' '、回车是 'enter'。 */
    const same = (CFM.keys && CFM.keys.length ? CFM.keys : [CFM.key])
      .includes(String(k).toLowerCase());
    const fresh = Date.now() <= CFM.t + 80;
    /* ★ S2 第②道闸（第 15 轮，第 16 轮收窄过）：250ms 只拦「**异操作同键**」——
       也就是这个键现在还能触发**另一件**事的时候。同一件事连按两次，
       玩家是在确认，不是在误触：一秒内按两下是这个动作最自然的节奏。
       以前不分青红皂白吞掉，表现就是「按了没反应」，反而像 bug（第 16 轮 R179）。 */
    const twin = keyAlsoOtherAct(k);
    const gapOk = !twin || Date.now() - (CFM.at || 0) >= CFM_GAP;
    /* 太快又是异操作同键：**不确认，也不取消** —— 让他再按一下。 */
    if (same && fresh && !gapOk) return true;
    keyCancel();
    if (same && fresh) return true, void f();
    /* 按的是别的键：确认取消，然后照常执行那个键 —— 见函数头注释。 */
  }

  if (raw === 'F1') { e.preventDefault(); if (ACT_SET) ACT_SET(); return true; }

  const s = S();
  const c = s.act ? E.byId(s.act.id) : (FO.kind === 'char' ? E.byId(FO.key) : null);

  /* ── 调试：跳过回合（双击 P）──
     只有「允许直接跳过回合」开着的时候才认这个键；激活中不给跳 ——
     那一步该走「结束激活」，否则一个动作做到一半的界面会被突然抽掉。
     第一下只是提示，第二下才真跳（借二次确认那套，超时＝取消）。 */
  if (DBG_SKIP && k === 'p') {
    e.preventDefault();
    if (s.act) return toast(L('key.skip.busy')), true;
    return keyAsk('P', L('key.ask.skip'), () => { E.nextTurn(); renderAll(); }), true;
  }

  /* ── 激活中 ── */
  if (s.act) {
    /* ★ 第 2-2 轮（用户实测）：「经手物品」的抽屉开着、已经勾好东西时，
       Enter／空格 应该是**点那颗「拿取 / 递交 / 销毁 / 丢弃」**，
       而不是「结束激活」。以前它一路落到下面那一段，于是勾好再按回车，
       人被收工了，抽屉还开着 —— 看着像「确认了却没拿到」。
       没勾任何东西时也吃掉这一下：同样不该掉进「结束激活」（那是两件事）。 */
    if (PICK) {
      if (isConfirm) {
        e.preventDefault();
        const ok = $('#pick-ok');
        if (ok && !ok.disabled) pickConfirm();
        return true;
      }
    }
    /* 结束激活：空格 或 Enter（大键盘／小键盘都算）—— 第 12 轮用户要求。
       选人阶段这两个键是「激活」，激活中就是「结束」，同一组键在不同阶段
       干不同的事，所以这里不会和「激活」抢：`s.act` 已经把它们分开了。 */
    if (raw === 'Enter' || raw === ' ') {
      e.preventDefault();
      return keyAsk(L('key.k.end'), L('key.ask.end'), () => endActNow(), null,
        ['Enter', ' ']), true;
    }
    if (k === 'r') return pressAct('rescue'), true;
    /* ★ 第 15 轮：Shift + 动作键 ＝ **用附赠动作**做这件事。
       Shift+A 攻击（追击）· Shift+B 制伏（绳索／追击）· Shift+F 急救（急救员）。
       这个「Shift＝换个预算」的读法一通百通，不用给每一条附赠动作另找一个字母。 */
    if (e.shiftKey && (k === 'a' || k === 'b' || k === 'f')) {
      if (AIM) aimCancel();
      if (PICK) pickCancel();
      e.preventDefault();
      return keyBonusAct(c, k), true;
    }
    /* I ＝ 囚入（第 2-2 轮）：**不套二次确认这一层** —— 它自己要弹一个窗，
       那个窗就是确认（和休养同一个套路）。所以这里直接开门。
       走 `freeSources()` 而不是自己判「有没有牢」：按钮上写的理由和这里说的
       必须是同一句。 */
    if (k === 'i') {
      e.preventDefault();
      if (AIM) aimCancel();
      if (PICK) pickCancel();
      const b = (E.freeSources(c) || []).find(x => x.id === 'jail');
      if (!b || b.ok === false) return toast((b && b.why) || L('act.off.why')), true;
      return goJail(c), true;
    }
    /* H ＝ 经手物品（Handle）：一个四选一的小窗，选完接原来那套地图直选。 */
    if (k === 'h') {
      if (AIM) aimCancel();
      if (PICK) pickCancel();
      e.preventDefault();
      return keyHand(c), true;
    }
    if (k === keyLabelOf('move').toLowerCase()) {
      const b = $('#do-move');
      if (!b) return false;
      if (b.disabled) return toast(b.title || L('key.noMove')), true;
      b.click(); return true;
    }
    /* 其余字母／数字：先看有没有这条动作 */
    if (/^[a-z0-9]$/.test(k)) {
      if (AIM) { aimCancel(); }
      if (keyAct(c, k)) { e.preventDefault(); return true; }
      return false;
    }
    return false;
  }


  /* ── 选人阶段 ── */
  if (raw === ' ' || raw === 'Enter') {
    const a = $('#do-act');
    if (a && !a.disabled) { e.preventDefault(); a.click(); return true; }
    if (c) return toast(L('key.cantAct')), true;
    return false;
  }
  if (k === 'r') {
    const b = $('#do-rest');
    if (!b) return false;
    if (b.disabled) return toast(L('key.cantRest')), true;
    e.preventDefault();
    restDialog(E.byId(FO.key));
    return true;
  }
  return false;
}

/* 吃掉的键一律 `preventDefault`（第 16 轮）。
   以前只 `stopPropagation`，于是「空格＝结束激活」那一套在**焦点还在某个按钮上**时
   会连带触发那颗按钮的默认行为 —— 玩家按两下空格想确认结束激活，
   结果同时把「撤销」按了（焦点是上一次点击留下的）。`stopPropagation` 拦不住默认行为，
   只有 `preventDefault` 能。 */
document.addEventListener('keydown', (e) => {
  if (!keyPress(e)) return;
  e.preventDefault();
  e.stopPropagation();
}, true);

/* 再堵一条：鼠标点按钮不留焦点（第 16 轮）。
   上面那行只保证「我们接手的键」不会被按钮抢走；但玩家也可能按到我们**不**接手的键，
   或者浏览器在别的路径上把 click 派给焦点元素。
   `mousedown` 里取消默认，按钮就不会抢走焦点（仍可 Tab 过去用键盘操作）。
   只对 button 生效 —— 设置页的复选框、输入框照旧。 */
document.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('button')) e.preventDefault();
}, true);

function boot() {
  applyText();          /* 先把静态文字换成文案表里的 */
  E.newGame();
  E.beginTurn();
  renderAll();
  camFit();
  buildLegend();

  /* — 地图：拖拽 / 滚轮 / 双指 — */
  const svgEl = $('#map');
  const ptrs = new Map();
  let drag0 = null, pinch0 = null, moved = false;
  /* setPointerCapture 会把 click 的 target 改成 svg 自己 ——
     结果点棋子、点区、点建筑全都被当成「点了空白」。
     所以按下时先记住真正的目标，click 时用它。 */
  let downT = null;

  const pinchInfo = () => {
    const v = [...ptrs.values()];
    const r = svgEl.getBoundingClientRect();
    return {
      d: Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y),
      cx: ((v[0].x + v[1].x) / 2 - r.left) / r.width,
      cy: ((v[0].y + v[1].y) / 2 - r.top) / r.height,
    };
  };

  /* 捕获**延迟到真的开始拖**才做。
     一按下就捕获，会把随后的 click 目标改写成 <svg>：
     抽屉里的行、地面块就再也收不到自己的点击（2026-12-08 修的就是这个）。 */
  const capd = new Set();
  svgEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    downT = e.target;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (ptrs.size === 1) drag0 = { x: e.clientX, y: e.clientY, cx: CAM.x, cy: CAM.y };
    else if (ptrs.size === 2) { drag0 = null; pinch0 = pinchInfo(); }
  });

  svgEl.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size >= 2 && pinch0) {
      const p = pinchInfo();
      if (pinch0.d > 6 && p.d > 6) zoomAt(p.d / pinch0.d, p.cx, p.cy);
      pinch0 = p; moved = true;
      return;
    }
    if (!drag0) return;
    const dx = e.clientX - drag0.x, dy = e.clientY - drag0.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    if (!moved && !capd.size) {
      /* 第一次越过阈值：把当前所有指头都捕获住，拖到地图外也还跟手 */
      ptrs.forEach((_, id) => { try { svgEl.setPointerCapture(id); capd.add(id); } catch (_) {} });
    }
    moved = true;
    svgEl.classList.add('grabbing');
    const r = svgEl.getBoundingClientRect();
    CAM.x = drag0.cx - dx * (CAM.w / r.width);
    CAM.y = drag0.cy - dy * (CAM.h / r.height);
    clampCam();
    applyCam();
  });

  const endPtr = (e) => {
    capd.delete(e.pointerId);
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch0 = null;
    if (ptrs.size === 0) { drag0 = null; svgEl.classList.remove('grabbing'); }
  };
  svgEl.addEventListener('pointerup', endPtr);
  svgEl.addEventListener('pointercancel', endPtr);

  svgEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svgEl.getBoundingClientRect();
    const f = e.deltaY > 0 ? 1 / 1.18 : 1.18;
    zoomAt(f, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  }, { passive: false });

  /* — 点击（拖动过就不算点击）
       非激活时：点谁就选中谁，再点一次取消，点空白也取消。
       激活中：点建筑/别的区/人 → 弹窗看，不打断手上的激活。
       选中着一个棋子时点楼／区＝**换焦点**：人是被取消选中了，但你要看的那栋楼
       ／那个区会立刻打开。以前这里是「只取消、不打开」，读起来就是「点了没反应」。— */
  svgEl.addEventListener('click', (e) => {
    if (moved) { moved = false; return; }
    const act = S().act;
    // 用按下时的目标：捕获之后 e.target 已经不可信
    const src = (downT && downT.closest) ? downT : e.target;
    /* 经手物品的抽屉／地面块／去向点：它们就在这张 SVG 里，先交给 pickHit。 */
    if (PICK && src.closest && src.closest('#pick')) return pickHit(src);
    if (!src.closest || src === svgEl) { if (PICK) return pickClickBlank(); if (!act) focusClear(); return; }

    // 先看是不是在点名一栋楼（炸毁）：这时候整张图都在等这一下
    const bd = src.closest('.bdg');
    if (AIM && AIM.bpool) {
      if (bd) return aimPickBuilding(bkey(bd.dataset.d, bd.dataset.b));
      return note(L('aim.need.bldg'), L('aim.need.bldg.sub'));
    }

    /* 点名一个地区（血债 3 的民众举报、血债 5／7 的特警空降）。
       **这一段必须在「正在等目标」那句提示之前** —— 以前它在后面，
       于是点地区永远先撞上 `if (AIM) return note('尚未选择目标')`，
       选地区这一步在地图上根本点不动（2026-12-07 实测卡死的那一处）。
       建筑和摄像头都长在区里，点它们也算点了那个区：
       不然「发亮的区」有大半面积是点不动的（那栋楼正好盖在区中央）。 */
    if (AIM && AIM.dpool) {
      const zone = src.closest('.cell') || src.closest('.bdg') || src.closest('.mon');
      if (zone) return aimPickDistrict(zone.dataset.d);
      return note(L('aim.need.dist'), L('aim.need.dist.sub'));
    }

    const tk = src.closest('.tk');
    if (tk) {
      /* 经手物品时，点棋子＝开／关他的抽屉（递交模式里还兼任「选收件人」）。 */
      if (PICK) return pickClickToken(tk.dataset.id);
      if (AIM) return aimPick(tk.dataset.id);
      if (act) return infoDialog('char', tk.dataset.id);
      return selectChar(tk.dataset.id);
    }

    // 正在等一个目标：这时候点别处只会打断思路，不取消也不移动
    if (AIM) return note('尚未选择目标', '点击发亮的棋子；或按 Esc 取消');

    /* 经手物品：点地面（区格／建筑／摄像头都算这块地）＝给这一件选落点。
       这一段必须排在各种「点开看资料」之前 —— 否则点地面会弹区卡片，
       而不是把东西放下（和 2026-12-07 举报点不动是同一类顺序错误）。 */
    if (PICK) {
      const zone0 = src.closest('.cell') || src.closest('.bdg') || src.closest('.mon');
      if (zone0) return pickClickDistrict(zone0.dataset.d);
      return pickClickBlank();
    }

    /* 摄像头：和建筑一样「点开看」。它在区里占据一小块面积，所以
       移动模式下必须当成「点这个区」放行 —— 否则那一块就变成走不进去的死角。 */
    const mn = src.closest('.mon');
    if (mn) {
      const k = mn.dataset.d;
      if (MOVE) return moveTo(k);
      if (act) return infoDialog('monitor', k);
      return focusSet('monitor', k);
    }

    if (bd) {
      const key = bkey(bd.dataset.d, bd.dataset.b);
      if (act) return infoDialog('building', key);
      /* 选中着一个棋子时点楼／区：**取消选中那个人，同时看这个地方**。
         以前这里只 focusClear，等于「点了没反应」—— 玩家想看完人的资料顺手
         点一下楼，结果是地图空了一下、什么都没弹出来。 */
      return focusSet('building', key);
    }

    const cell = src.closest('.cell');
    if (cell) {
      const k = cell.dataset.d;
      if (MOVE) return moveTo(k);
      if (act) return infoDialog('district', k);
      return focusSet('district', k);
    }

    if (!act) focusClear();                      // 海面／内陆／别的空白
  });

  /* 点地图**外面**的空白＝取消「悬着那一件」的选中（Q3 甲）。
     只认真正的空白：地图里由上面那段管；物品条是自己的按钮；弹窗、设置、
     任何控件都不算空白 —— 它们是「另一层」，点它们照常工作。 */
  document.addEventListener('click', (e) => {
    if (!PICK) return;
    /* 这一下可能来自一个**已经被重画的节点**：点抽屉里的一行会立刻重画整层，
       被点的那个 rect 当场就从文档里摘掉了。事件继续往上冒泡时它的
       closest('#map') 全是 false —— 于是被误判成「点了空白」，
       刚选中的那一件立刻被取消（2026-12-08 实测：抽屉点不中）。
       判据用「这个节点还在不在文档里」，而不是问它挂在谁身上。 */
    if (!e.target || !document.contains(e.target)) return;
    if (e.target.closest && (e.target.closest('#map') || e.target.closest('#pickbar')
      || e.target.closest('.dlg') || e.target.closest('#mask')
      || e.target.closest('button, input, select, textarea, a'))) return;
    pickClickBlank();
  });

  /* — 地图缩放按钮（顶栏一组 ＋ 右下角面板一组）— */
  $('#z-in').onclick = () => zoomAt(1.3, .5, .5);
  $('#z-out').onclick = () => zoomAt(1 / 1.3, .5, .5);
  $('#z-fit').onclick = camFit;
  $('#zp-in').onclick = () => zoomAt(1.3, .5, .5);
  $('#zp-out').onclick = () => zoomAt(1 / 1.3, .5, .5);
  $('#zp-fit').onclick = camFit;

  /* — 右边缘的竖向滑轨：按住就缩，松手就停，点轨道直接跳 —
     位置换算成「比例 t」（0＝最小，1＝最大），再交给 setZoomRatio 换成倍率。
     用对数刻度的理由见 setZoomRatio 上面那段注释。 */
  const rail = $('#zrail');
  if (rail) {
    let railDrag = false;
    const tOf = (e) => {
      const r = rail.getBoundingClientRect();
      return 1 - (e.clientY - r.top) / Math.max(1, r.height);
    };
    rail.addEventListener('pointerdown', (e) => {
      railDrag = true; rail.classList.add('on');
      try { rail.setPointerCapture(e.pointerId); } catch (_) {}
      setZoomRatio(tOf(e));
      e.preventDefault(); e.stopPropagation();
    });
    rail.addEventListener('pointermove', (e) => {
      if (!railDrag) return;
      setZoomRatio(tOf(e));
      e.preventDefault();
    });
    const railEnd = () => { railDrag = false; rail.classList.remove('on'); };
    rail.addEventListener('pointerup', railEnd);
    rail.addEventListener('pointercancel', railEnd);
  }

  /* ── 设置：字号 / 界面配色 / 地图上画什么 ───────────────────────
     这三样以前散在顶栏两组按钮里，还都只是「当场生效、不知道自己做了什么」。
     现在收进一个面板，每一项都写清楚它影响哪儿、不影响哪儿。
     都是本机偏好（localStorage），不写进存档。
     ──────────────────────────────────────────────────────────── */
  /* ── 设置：字号 / 配色 / 地图上画什么 / 提示时長 / 聚光灯 ─────────
     全是本机偏好（localStorage），不写进存档。
     ──────────────────────────────────────────────────────────── */
  const loadPrefs = () => {
    try {
      const u = parseFloat(localStorage.getItem(PREF_KEY.ui));
      /* 旧版存的是倍率（0.9 / 1 / 1.15 / 1.3），新版存百分数（50–250）。
         小于 5 的一律当旧值换算 —— 否则老用户一打开就是 1% 的字。 */
      if (u) PREFS.ui = u < 5 ? Math.round(u * 100) : Math.round(u);
      PREFS.theme = localStorage.getItem(PREF_KEY.theme) || PREFS.theme;
      PREFS.hpbar = localStorage.getItem(PREF_KEY.hpbar) !== '0';
      PREFS.hpnum = localStorage.getItem(PREF_KEY.hpnum) !== '0';
      /* 旧键 vt_hideout=1 表示「藏起来」；新键 vt_showout=1 表示「显示」。
      * 旧用户迁移：没写过新键时，把旧的取反。 */
      const so = localStorage.getItem(PREF_KEY.showOut);
      if (so != null) PREFS.showOut = so === '1';
      else if (localStorage.getItem('vt_hideout') != null) PREFS.showOut = localStorage.getItem('vt_hideout') === '0';
      PREFS.spot = localStorage.getItem(PREF_KEY.spot) !== '0';
      const t = parseInt(localStorage.getItem(PREF_KEY.tipMs), 10);
      if (t >= 500) PREFS.tipMs = t;
      PREFS.legend = localStorage.getItem(PREF_KEY.legend) !== '0';
      PREFS.zoomTop = localStorage.getItem(PREF_KEY.zoomTop) !== '0';
      PREFS.zoomPanel = localStorage.getItem(PREF_KEY.zoomPanel) !== '0';
      PREFS.drawer = false;   // ⛔ 抽屉模式已停用：旧存档里存着 true 也不认
      const or = localStorage.getItem(PREF_KEY.orient);
      if (or === 'portrait' || or === 'landscape') PREFS.orient = or;
      const ni = localStorage.getItem(PREF_KEY.night);
      /* 旧档兼容：原来的 night='off' 就是「完全禁用天黑」，迁到新拆分出的 nightLevel。 */
      if (ni === 'off') PREFS.nightLevel = 'off';
      else if (ni && NIGHT_MS[ni] != null) PREFS.night = ni;   // 认不出的值就保持原样
      const nl = localStorage.getItem(PREF_KEY.nightLevel);
      if (nl && NIGHT_LEVEL[nl] != null) PREFS.nightLevel = nl;
      const tn = localStorage.getItem(PREF_KEY.tokNight);
      if (tn && TOK_NIGHT[tn] != null) PREFS.tokNight = tn;
      const bn = localStorage.getItem(PREF_KEY.bldgNight);
      if (bn && BLDG_NIGHT[bn] != null) PREFS.bldgNight = bn;
      PREFS.zoomRail = localStorage.getItem(PREF_KEY.zoomRail) !== '0';
      /* 四档整体上调一档（第 7 轮）：50/75/100/125 → 75/100/125/150。
         旧档里的 50 已经不存在了，按「最小的那档」抬到 75 —— 不这么做的话，
         升级后物品清单会突然回到默认大小，玩家会以为设置被重置了。 */
      PREFS.stBoth = localStorage.getItem(PREF_KEY.stBoth) === '1';
      const bc = localStorage.getItem(PREF_KEY.bmClosedTag);
      if (bc === 'hide' || bc === 'night' || bc === 'always') PREFS.bmClosedTag = bc;
      const bo = localStorage.getItem(PREF_KEY.bmOpenTag);
      if (bo === 'hide' || bo === 'night') PREFS.bmOpenTag = bo;
      const is = parseInt(localStorage.getItem(PREF_KEY.itemScale), 10);
      if (is >= 75 && is <= 150) PREFS.itemScale = is;
      else if (is === 50) PREFS.itemScale = 75;
    } catch (_) {}
  };
  const savePref = (k) => {
    try {
      const v = PREFS[k];
      localStorage.setItem(PREF_KEY[k], typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
    } catch (_) {}
  };

  /* 界面字号。参数是**百分数**（50–250），内部转成 --ui 系数。
     滑条拖动时 oninput 会连发几十次 —— 那一路不写 localStorage
     （save=false），松手（onchange）才写。单次写不贵，但没必要在
     拖动过程中做几十次同步 IO。 */
  const applyUI = (v, save) => {
    const pct = Math.min(250, Math.max(50, Math.round(v / 10) * 10));
    PREFS.ui = pct;
    document.documentElement.style.setProperty('--ui', String(pct / 100));
    if (save !== false) savePref('ui');
    return pct;
  };
  /* 面板关掉以后滑条节点就没了，所以「恢复默认」这一类地方
     不能直接碰节点，要用这个来『有就同步』。 */
  const syncSizeCtl = (v) => {
    const r = document.getElementById('set-ui');
    if (r) r.value = String(v);
    const t = document.getElementById('set-ui-pct');
    if (t) t.textContent = v + '%';
  };
  const applyTheme = (v) => {
    PREFS.theme = v;
    document.documentElement.setAttribute('data-theme', v);
    savePref('theme');
  };
  const applyShow = () => {
    SHOW.hpbar = PREFS.hpbar;
    SHOW.hpnum = PREFS.hpnum;
    SHOW.showOut = PREFS.showOut;
    ['hpbar', 'hpnum', 'showOut'].forEach(savePref);
  };
  /* 图例整块（连同「展开图例」那个按钮）藏不藏 */
  const applyLegend = () => {
    const el = $('#legend');
    if (el && !PREFS.legend) { el.hidden = true; el.innerHTML = ''; }
    else if (el && PREFS.legend) buildLegend();
    savePref('legend');
  };
  /* 顶栏那组、右下角那块缩放面板，各自由设置控制显示／隐藏 */
  const applyZoomBars = () => {
    const z = $('#zoombar');
    if (z) z.style.display = PREFS.zoomTop ? '' : 'none';
    const p = $('#zpanel');
    if (p) p.hidden = !PREFS.zoomPanel;
    const r = $('#zrail');
    if (r) r.hidden = !PREFS.zoomRail;
    savePref('zoomTop'); savePref('zoomPanel'); savePref('zoomRail');
  };

  /* ── 功能栏的抽屉形态 ─────────────────────────────────────────
     只在窄屏生效：默认是「地图 38vh ＋ 功能栏占剩下的」，问题不是放不下，
     而是地图被压得太扁。抽屉把地图整块让出来，功能栏从底下滑出来。
     收起时留一条 32px 的拉手压在日志上方 —— 它同时是「打开」的唯一入口。 */
  let DRAWER_OPEN = false;
  const setDrawer = (open) => {
    DRAWER_OPEN = open;
    const as = document.querySelector('aside');
    if (as) as.classList.toggle('open', open);
    const b = $('#dtab');
    if (b) b.setAttribute('aria-expanded', String(open));
    const t = $('#dtab-t');
    if (t) t.textContent = open ? L('drawer.close') : L('drawer.open');
  };
  /* ── 窄屏的两种形态：单栏（竖屏）与两栏（横屏）──────────────────
     1080px 以下原来一律是「地图 38vh 在上、功能栏在下」。那是竖屏的排法，
     可手机横过来时它还是这一套 —— 于是横屏只剩 393px 高，地图被切成一条，
     面板挤成两行，日志再吃掉 56px。**横屏本来就该是两栏**：地图拿走整高，
     功能栏竖在右边。

     这个函数只负责决定 body 上挂哪个类：
       lay-two   → 两栏（地图整高 ＋ 右侧功能栏）
       什么都不挂 → 单栏（地图在上、功能栏在下）
     宽屏（>1080）两者都不挂，那是桌面布局。

     设置里的「屏幕方向」＝ 覆盖这个自动判断：
       auto      → 跟着屏幕转（横屏两栏 / 竖屏单栏）
       portrait  → 永远单栏（横着拿手机也想看竖屏排法）
       landscape → 永远两栏（竖着拿手机也想让地图拿满高度） */
  const applyOrient = () => {
    const narrow = window.matchMedia('(max-width:1080px)').matches;
    const land = window.matchMedia('(orientation:landscape)').matches;
    let two = false;
    if (narrow) {
      if (PREFS.orient === 'landscape') two = true;
      else if (PREFS.orient === 'portrait') two = false;
      else two = land;
    }
    document.body.classList.toggle('lay-two', two);
    savePref('orient');
    /* 两栏时抽屉没有意义（地图已经拿了整高），但**不改用户存下的开关** ——
       转回竖屏还要用。所以只在这里把运行态按下去。 */
    applyDrawer();
  };

  /* ── 竖屏的三个标签：态势 / 行动 / 日志（第 4 轮）──────────────
     互斥，且「再点一次当前这个」＝都收起（地图拿满整块）。
     只有 TAB 一个真相，body 上的 tab-* 类只由 applyTab() 写。 */
  let TAB = 'act';
  const applyTab = () => {
    const b = document.body;
    b.classList.toggle('tab-stats', TAB === 'stats');
    b.classList.toggle('tab-act', TAB === 'act');
    b.classList.toggle('tab-log', TAB === 'log');
    b.classList.toggle('tab-none', !TAB);
    document.querySelectorAll('#tabbar .tbt').forEach(el => {
      el.classList.toggle('on', el.dataset.tab === TAB);
      el.setAttribute('aria-expanded', String(el.dataset.tab === TAB));
    });
  };
  document.querySelectorAll('#tabbar .tbt').forEach(el => {
    el.onclick = () => {
      TAB = (TAB === el.dataset.tab) ? null : el.dataset.tab;
      applyTab();
      /* 面板出现／消失会改主区高度，地图要重新量一次（只影响渲染，不改状态） */
      requestAnimationFrame(() => renderAll());
    };
  });
  applyTab();

  /* ── 栏①的「位置」与「折叠」（第 4 轮）────────────────────────
     位置：right（默认，压在行动栏上方）／left（左下角，和日志同高）。
     折叠：只影响**两栏**形态；竖屏本来就用标签页，没有折叠这回事。
     两个状态都挂在 body 的类上 —— CSS 只读类名，不再有第二份真相。 */
  let MTR_OFF = false;                 // 运行态：这一栏是不是收起来了
  const applyStats = () => {
    const b = document.body;
    b.classList.toggle('stat-left', PREFS.statSide === 'left');
    /* 竖屏只有一列、三块走标签页 —— 这里**没有折叠**这回事。
       不加这一句的话：横屏里把态势收起来、再转成竖屏，它仍然带着 collapsed，
       于是标签页里那一块只剩一条把手、内容全看不见。 */
    const twoCol = b.classList.contains('lay-two') || window.matchMedia('(min-width:1081px)').matches;
    if (!twoCol) MTR_OFF = false;
    const box = $('#statspane');
    if (box) box.classList.toggle('collapsed', !!MTR_OFF);
    const t = $('#mtr-t');
    if (t) t.setAttribute('aria-expanded', String(!MTR_OFF));
    savePref('statSide');
  };
  const mtrBtn = $('#mtr-t');
  if (mtrBtn) mtrBtn.onclick = () => { MTR_OFF = !MTR_OFF; applyStats(); };

  /* ── 「抽屉模式」已停用（2026-12-08 · 第 4 轮）────────────────
     用户原话：「抽屉模式功能已经变成自带，目前打开这个功能会导致抽屉无法
     被拉出来。请禁用并隐藏设置里的抽屉模式功能，然后把这个功能的设置值
     锁死成 false，来 disable 这个功能。」

     所以这里不是「默认关」，是**永远关**：设置项撤掉、存下的旧值清掉、
     body.drawer 类强制摘掉。`setDrawer()` 只留一个「收起」的用法。 */
  const applyDrawer = () => {
    PREFS.drawer = false;
    try { localStorage.removeItem(PREF_KEY.drawer); } catch (_) {}
    document.body.classList.remove('drawer');
    setDrawer(false);
  };

  /* 隐藏标题（Q12）：只挂一个类，怎么让位交给 CSS ——
     横屏是 display:none；竖屏是「第一行整条不要」。
     ★ 第 5 轮：竖屏 + 隐藏标题时，那颗「设置」和「更多操作」要**搬进标签条右端**
       （用户的截图 QQ20261209-014646 就是这么指的）。做法不是复制一份按钮，
       而是把同一个 DOM 节点挪个父亲 —— 复制一份等于从此有两个真相，
       点了一个另一个不会变。
     判定条件写在这里、CSS 只认 body.pbtn-in-tab：两边不会各算一套。 */
  const placePBtn = () => {
    const bar = $('#pbtn'), top = document.querySelector('.top');
    const tabs = $('#tabbar'), god = $('#godlamp');
    if (!bar || !top || !tabs) return;
    const narrow = window.matchMedia('(max-width:1080px)').matches;
    const toBar = !!PREFS.notitle && narrow && !document.body.classList.contains('lay-two');
    if (toBar) {
      if (bar.parentElement !== tabs) tabs.appendChild(bar);
      document.body.classList.add('pbtn-in-tab');
    } else {
      if (bar.parentElement !== top) top.insertBefore(bar, god || null);
      document.body.classList.remove('pbtn-in-tab');
    }
  };
  const applyNotitle = () => {
    document.body.classList.toggle('notitle', !!PREFS.notitle);
    placePBtn();
    savePref('notitle');
  };

  loadPrefs();
  bindTipClose();
  applyNotitle();
  applyUI(PREFS.ui);
  applyTheme(PREFS.theme);
  applyShow();
  applyZoomBars();
  applyOrient();             // 先定两栏/单栏
  applyStats();              // 栏①的位置与折叠（依赖两栏/单栏已经定好）
  placePBtn();               // 竖屏 + 隐藏标题时，两颗按钮要搬进标签条
  applyNight(true);          // 开局多半是「额外回合＝夜」，直接从夜里开始，不播渐变
  const dtab = $('#dtab');
  if (dtab) dtab.onclick = () => setDrawer(!DRAWER_OPEN);

  /* 旋屏时什么都不做，这是原来那个「抽屉不生效」的真因之一：
     宽度断点是从 CSS 现算的，可 «订着哪个类» 是 JS 在初始化时算一次就忘了。
     手机一转，媒体查询变了、类名没变 —— 于是一个已经该收起的功能栏还摊着。
     这里在视口变化时重算一次（不做防抖：两次计算都只改几个类名，很便宜）。 */
  let vpTimer = 0;
  const onViewport = () => {
    clearTimeout(vpTimer);
    vpTimer = setTimeout(() => { applyOrient(); applyStats(); placePBtn(); renderAll(); }, 80);
  };
  window.addEventListener('resize', onViewport);
  window.addEventListener('orientationchange', onViewport);
  if (window.matchMedia) {
    const mq = window.matchMedia('(orientation: landscape)');
    if (mq.addEventListener) mq.addEventListener('change', onViewport);
  }

  /* 顶栏与品牌：文案从 _文案.py 来。HTML 里留的是兜底文字，
     万一忘了配某个键，页面上会直接露出键名，不会静默空白。 */
  const brand = document.querySelector('.brand');
  if (brand) {
    const sm = brand.querySelector('small');
    brand.childNodes[0].nodeValue = L('app.title');
    if (sm) sm.textContent = L('app.sub');

    /* ── 保底：连点标题栏或时间栏 5 次，界面尺寸回默认值 ─────────────
       字号拉到 250% 再进设置，面板本身也被放大，滑条可能已经在屏幕外 ——
       那就再也调不回来了（俗称赛博灯泡）。这里留一条不依赖任何界面的后路。
       第 6 轮改了两处：
         · 从 7 次降到 5 次（用户指定），窗口仍是 1.5 秒；
         · **标题可以整行藏起来**（设置里的「隐藏标题」），藏了之后标题栏就不存在了，
           所以时间栏（「天数：X / 10」加四个回合）也算一个入口 —— 它永远在，
           而且是「连点也不会误触任何功能」的那一条。两个入口共用一个计数器：
           手抖换了个地方点，不至于从头数。
         · 已经是默认值时不再假装修了一次，明说「已是默认值」。 */
    let taps = 0, last = 0;
    const tapReset = () => {
      const now = Date.now();
      taps = (now - last < 1500) ? taps + 1 : 1;
      last = now;
      if (taps < 5) return;
      taps = 0;
      const u = PREFS_DEFAULT.ui;
      if (Math.abs(PREFS.ui - u) < 0.001) { tip(L('set.size.same')); return; }
      PREFS.ui = u;
      applyUI(u);
      savePref('ui');
      syncSizeCtl(u);
      tip(L('set.size.reset'));
    };
    if (brand) brand.addEventListener('click', tapReset);
    const clockEl = $('#clock');
    if (clockEl) clockEl.addEventListener('click', tapReset);
  }

  /* ── 顶栏那六个动作 ────────────────────────────────────────────
     ICON_TOP = true：只画图标，无框，组间一条半透明细线。
     ICON_TOP = false：退回文字按钮（.tbtn 那套样式一直留着，没删）。
     两种版本都叫同样的 id，所以下面 boot 里的绑定不用改。 */
  const ICON_TOP = true;
  /* 顶栏的六个动作。`act` 是唯一的身份 —— 界面上的两个地方
     （横屏的一排图标、竖屏的「更多操作」菜单）都拿它去找同一个函数。
     以前是按 id 逐个绑 onclick，于是同一个动作想在两处出现就得写两遍绑定，
     迟早写歪一处（v1.6.10 起统一走 data-act）。 */
  const TOP_ITEMS = [
    { act: 'save', k: 'top.save', ic: 'i-save', tip: '存档 · 把这一局写成文件' },
    { act: 'load', k: 'top.load', ic: 'i-load', tip: '读档 · 从文件接着打' },
    { sep: 1 },
    { act: 'undo', k: 'top.undo', ic: 'i-undo', tip: '撤销上一步操作' },
    { act: 'redo', k: 'top.redo', ic: 'i-redo', tip: '重做（重做刚被撤销掉的那步操作）' },
    { sep: 1 },
    { act: 'set', k: 'top.set', ic: 'i-set', tip: '设置' },
    { sep: 1 },
    /* 投降（第 4 轮）：从角色卡的角落搬进顶栏 —— 它是对局级的动作，
       不该只有「选中了某个自己人」的时候才看得见。 */
    { act: 'surrender', k: 'top.surrender', ic: 'i-flag', kt: 'top.surrender.tip', warn: 1 },
    { act: 'reset', k: 'top.reset', ic: 'i-reset', tip: '重开一局（当前进度会丢失）', warn: 1 },
  ];
  const topBtnHTML = (it, w) => {
    const label = esc(L(it.k));
    /* `kt` ＝ 悬停提示的文案键（新加的动作一律走键，别在顶栏里再写中文）。 */
    const tipTxt = esc(it.kt ? L(it.kt) : (it.tip || ''));
    const cls = it.warn ? ' warn' : '';
    if (w === 'row') {
      /* 「更多操作」菜单里的一行：**文字 + 图标**，因为菜单没有悬停提示的位置。
         宽度受限，所以左右都对齐，读起来像一张清单。 */
      return `<button class="mrow-btn${cls}" data-act="${it.act}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
             stroke-linecap="round" stroke-linejoin="round"><use href="#${it.ic}"/></svg>
        <span>${label}</span></button>`;
    }
    if (!ICON_TOP) {
      return `<button class="tbtn${cls}" data-act="${it.act}" title="${tipTxt}">${label}</button>`;
    }
    return `<button class="ibtn${cls}" data-act="${it.act}" id="btn-${it.act}"
      title="${tipTxt}" aria-label="${label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
           stroke-linecap="round" stroke-linejoin="round"><use href="#${it.ic}"/></svg></button>`;
  };
  function renderTopbar() {
    const bar = $('#iconbar');
    if (bar) bar.innerHTML = TOP_ITEMS.map(it => it.sep ? '<span class="sep"></span>' : topBtnHTML(it)).join('');
    const mm = $('#moremenu');
    if (mm) mm.innerHTML = '<div class="mrow-h">' + esc(L('top.more')) + '</div>' +
      TOP_ITEMS.filter(it => !it.sep && it.act !== 'set').map(it => topBtnHTML(it, 'row')).join('');
  }
  renderTopbar();

  /* 撤销／重做能不能按，要从图标上看出来（不用点一下才知道是空的）。
     两个入口（图标排 / 更多菜单）一起同步。 */
  function syncUndoRedo() {
    document.querySelectorAll('[data-act="undo"]').forEach(b => { b.disabled = !E.canUndo(); });
    document.querySelectorAll('[data-act="redo"]').forEach(b => { b.disabled = !E.canRedo(); });
  }
  syncUndoRedo();
  AFTER_RENDER = syncUndoRedo;

  const TH_OPTS = [['auto', L('set.theme.auto')], ['dark', L('set.theme.dark')], ['light', L('set.theme.light')]];
  /* 缩放四档：0 / 5% / 10% / 15%。「不缩放」是**真的 0**，不是「很小」——
     有人说放大好看、缩小的字更难看，那就让他只开一边。 */
  /* 合法目标是「放大」、非法目标是「缩小」—— 方向相反，文案就不该共用一批键
     （第 7 轮：以前两边都写「不缩放 / 细微 / 中等 / 显著」，读起来要靠语境猜方向）。 */
  const AIM_IN = [['none', L('set.aim.in.none')], ['light', L('set.aim.in.light')],
                  ['mid', L('set.aim.in.mid')], ['heavy', L('set.aim.in.heavy')]];
  const AIM_OUT = [['none', L('set.aim.out.none')], ['light', L('set.aim.out.light')],
                   ['mid', L('set.aim.out.mid')], ['heavy', L('set.aim.out.heavy')]];

  /* ── 设置面板：分页 ────────────────────────────────────────────
     「设置」是给玩家的，「调试功能」是给裁判／开发者的（上帝视角就在那儿）。
     两页共用一套 .tabs 和 .set-* 样式，所以以后再加一页（比如「数据」）
     只是多一个 pane、多一个按钮，不用动结构。 */
  /* ── 设置的四个页 ──────────────────────────────────────────────
     拆页的判据只有一条：**一页回答一个「你在调什么」的问题**。
     以前全挤在一页里，改个字号要先往上划三四屏 —— 而且越往后加项，越像一张
     没人愿意读完的清单。四页（外观／地图／标注／帮助）各装 2–5 项，一屏能看完。
     **调试功能永远是最后一页**：它是给裁判的，不是给玩家的。 */
  const paneLook = () => `
    <div class="set">
      <div class="set-row rng">
        <span class="set-k">${L('set.size')}</span>
        <div class="set-range">
          <button class="set-step" id="set-ui-dec" aria-label="${L('set.size.dec')}">−</button>
          <input type="range" id="set-ui" min="50" max="250" step="10"
                 value="${PREFS.ui}" aria-label="${L('set.size')}">
          <button class="set-step" id="set-ui-inc" aria-label="${L('set.size.inc')}">+</button>
          <span class="set-pct" id="set-ui-pct">${PREFS.ui}%</span>
        </div>
      </div>
      <div class="set-note">${L('set.size.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.itemsize')}</span>
        <div class="set-btns" id="set-itemsize">${[
          /* 2026-12-10：四档**数值**整体上调一档，标签不动（用户：「只动数据，不动文案」）。
             原来的 50/75/100/125 → 75/100/125/150，默认值也从「大」改到「中」＝100。 */
          [75, L('set.itemsize.s')], [100, L('set.itemsize.m')],
          [125, L('set.itemsize.l')], [150, L('set.itemsize.xl')],
        ].map(([v, t]) => `<button data-ms="${v}" class="${PREFS.itemScale === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.itemsize.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.titlebar')}</span>
        <label class="set-sw"><input type="checkbox" id="set-notitle" ${PREFS.notitle ? 'checked' : ''}>${L('set.notitle')}</label>
      </div>
      <div class="set-note">${L('set.notitle.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.theme')}</span>
        <div class="set-btns" id="set-th">${TH_OPTS.map(([v, t]) =>
          `<button data-v="${v}" class="${PREFS.theme === v ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.theme.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.orient')}</span>
        <div class="set-btns" id="set-orient">${[
          ['auto', L('set.orient.auto')], ['portrait', L('set.orient.portrait')],
          ['landscape', L('set.orient.landscape')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.orient === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.orient.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.statpos')}</span>
        <div class="set-btns" id="set-statpos">${[
          ['right', L('set.statpos.right')], ['left', L('set.statpos.left')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.statSide === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.statpos.note')}</div>
      <!-- 「抽屉模式」已停用（2026-12-08 · 第 4 轮）：抽屉本身成了自带行为，
           再打开这一项会让功能栏卡在屏幕外拉不出来。设置值锁死 false，
           界面上的开关也一并撤掉 —— 留一个点不动的开关比没有更糟。 -->
    </div>`;

  const paneMap = () => `
    <div class="set">
      <div class="set-row">
        <span class="set-k">${L('set.nightLevel')}</span>
        <div class="set-btns" id="set-nightlevel">${[
          ['off', L('set.nightLevel.off')], ['weak', L('set.nightLevel.weak')],
          ['mid', L('set.nightLevel.mid')], ['strong', L('set.nightLevel.strong')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.nightLevel === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.nightLevel.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.night')}</span>
        <div class="set-btns" id="set-night">${[
          ['instant', L('set.night.instant')],
          ['fast', L('set.night.fast')], ['normal', L('set.night.normal')],
          ['slow', L('set.night.slow')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.night === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.night.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.nightTok')}</span>
        <div class="set-btns" id="set-toknight">${[
          ['none', L('set.nightTok.none')], ['light', L('set.nightTok.light')],
          ['third', L('set.nightTok.third')], ['half', L('set.nightTok.half')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.tokNight === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.nightTok.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.nightBldg')}</span>
        <div class="set-btns" id="set-bldgnight">${[
          ['none', L('set.nightBldg.none')], ['lamp', L('set.nightBldg.lamp')],
          ['light', L('set.nightBldg.light')], ['full', L('set.nightBldg.full')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.bldgNight === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.nightBldg.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.hide')}</span>
        <label class="set-sw"><input type="checkbox" id="set-showout" ${PREFS.showOut ? 'checked' : ''}>${L('set.showOut')}</label>
      </div>
      <div class="set-note">${L('set.hide.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.stbadge')}</span>
        <label class="set-sw"><input type="checkbox" id="set-stboth" ${PREFS.stBoth ? 'checked' : ''}>${L('set.stboth')}</label>
      </div>
      <div class="set-note">${L('set.stboth.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.bmClosed')}</span>
        <div class="set-btns" id="set-bmclosed">${[
          ['hide', L('set.bm.hide')], ['night', L('set.bm.night')], ['always', L('set.bm.always')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.bmClosedTag === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-row">
        <span class="set-k">${L('set.bmOpen')}</span>
        <div class="set-btns" id="set-bmopen">${[
          ['hide', L('set.bm.hide')], ['night', L('set.bm.night')],
        ].map(([k, t]) => `<button data-v="${k}" class="${PREFS.bmOpenTag === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.bm.note')}</div>
    </div>`;

  const paneMark = () => `
    <div class="set">
      <div class="set-row">
        <span class="set-k">${L('set.token')}</span>
        <label class="set-sw"><input type="checkbox" id="set-hpbar" ${PREFS.hpbar ? 'checked' : ''}>${L('set.hpbar')}</label>
        <label class="set-sw"><input type="checkbox" id="set-hpnum" ${PREFS.hpnum ? 'checked' : ''}>${L('set.hpnum')}</label>
      </div>
      <div class="set-note">${L('set.token.note')}</div>
      <div class="set-row mul">
        <span class="set-k">${L('set.view')}</span>
        <div class="set-opts">
          <label class="set-sw"><input type="checkbox" id="set-spot" ${PREFS.spot ? 'checked' : ''}>${L('set.spot')}</label>
          <label class="set-sw"><input type="checkbox" id="set-legend" ${PREFS.legend ? 'checked' : ''}>${L('set.legend')}</label>
          <label class="set-sw"><input type="checkbox" id="set-zoomtop" ${PREFS.zoomTop ? 'checked' : ''}>${L('set.zoomtop')}</label>
          <label class="set-sw"><input type="checkbox" id="set-zoompanel" ${PREFS.zoomPanel ? 'checked' : ''}>${L('set.zoompanel')}</label>
          <label class="set-sw"><input type="checkbox" id="set-zoomrail" ${PREFS.zoomRail ? 'checked' : ''}>${L('set.zoomrail')}</label>
        </div>
      </div>
      <div class="set-note">${L('set.view.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.aim.in')}</span>
        <div class="set-btns" id="set-aimin">${AIM_IN.map(([k, t]) =>
          `<button data-v="${k}" class="${PREFS.aimIn === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-row tight">
        <span class="set-k">${L('set.aim.out')}</span>
        <div class="set-btns" id="set-aimout">${AIM_OUT.map(([k, t]) =>
          `<button data-v="${k}" class="${PREFS.aimOut === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.aim.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.tip')}</span>
        <div class="set-btns" id="set-tip">${[
          ['short', L('set.tip.short')], ['normal', L('set.tip.normal')],
          ['long', L('set.tip.long')], ['huge', L('set.tip.huge')],
        ].map(([k, t]) => `<button data-ms="${TIP_MS[k]}" class="${PREFS.tipMs === TIP_MS[k] ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('set.tip.note')}</div>
    </div>`;

  /* 帮助页（第 4 轮）：三个入口，点开各自是一张独立弹窗。
     · 玩法指南 —— 长文，读一遍就够；
     · 关键词表 —— 状态名词的解释，内容从 st.*.note 取（只有一份）；
     · 按键表 —— 和「设置 › 按键」里的那个按钮**同一个函数**，
       所以两张表不可能打架。
     「恢复默认」搬去弹窗左下角了（见 openSettings）—— 它不是帮助。 */
  const paneMisc = () => `
    <div class="set">
      <div class="set-row">
        <span class="set-k">${L('help.title')}</span>
        <button class="tbtn" id="set-help">${L('help.btn')}</button>
      </div>
      <div class="set-note">${L('help.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('glossa.title')}</span>
        <button class="tbtn" id="set-gloss">${L('glossa.btn')}</button>
      </div>
      <div class="set-note">${L('glossa.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.keys.table')}</span>
        <button class="tbtn" id="set-keytable2">${L('set.keys.tablebtn')}</button>
      </div>
      <div class="set-note">${L('set.keys.table.note')}</div>
    </div>`;

  /* 页名 → 内容。顺序就是标签条的顺序，调试固定最后。 */
  const PANES = [
    ['look', () => L('set.tab.look'), paneLook],
    ['map', () => L('set.tab.map'), paneMap],
    ['mark', () => L('set.tab.mark'), paneMark],
    ['misc', () => L('set.tab.misc'), paneMisc],
    ['keys', () => L('set.tab.keys'), () => paneKeys()],
    ['dbg', () => L('set.tab.dbg'), () => paneDbg()],
  ];

  /* 键位表：**从 KEYMAP 生成**，不手抄第二份。
     手抄的那一份会在改键之后变成谎言，而这种谎言最伤人 ——
     玩家会照着一张对的表去按错的键。
     ★ 2026-12-08 第 4 轮：这张表从「设置页里的一块表格」搬进**独立弹窗**，
       因为摊在设置项里太占地方。表本身没有第二份 —— 「设置 › 帮助」和
       「设置 › 按键」两个入口点开的是**同一个函数**。 */
  const keyRows = () => {
    const rows = [];
    const push = (name, key, ask) => rows.push({ name, key, ask });
    const seen = {};
    /* 移动（1）：它不是动作面板上的一条动作，但确实是快捷键，单列第一行 */
    push(L('key.t.move'), keyLabelOf('move'), false);
    ACT_GROUPS.police.concat(ACT_GROUPS.mafia).forEach(id => {
      /* 救援不在这里单独出行（第 5 轮）：它和「休养」是同一个 R 键的两个场景，
         下面按「休养（选人阶段）／救援（激活中）两行」写 —— 各占一行、
         各自可以单独改键，重复列一遍反而看不清。 */
      if (id === 'rescue') return;
      const m = KEYMAP[id];
      if (!m || !m.k.length || seen[id]) return;
      /* 宣传／恐吓是同一个键：合成一行，写「宣传／恐吓」 */
      const pair = id === 'speech' ? ['speech', 'intimidate']
        : id === 'intimidate' ? ['speech', 'intimidate'] : [id];
      if (pair.length === 2) {
        if (seen.__yell) return;
        seen.__yell = 1;
        return push(actLabel('speech') + '／' + actLabel('intimidate'), '2', m.ask);
      }
      seen[id] = 1;
      push(actLabel(id), m.k[0].toUpperCase(), m.ask);
    });
    /* 第 15 轮新增的两行：附赠动作是「同一件事换个预算」，所以不占新字母；
       经手物品（H）是一组四选一，单列一行。 */
    push(L('key.t.shift'), 'Shift+A / B / F', false);
    push(L('key.t.hand'), 'H', false);
    push(L('key.t.jail'), keyLabelOf('jail'), false);
    push(L('key.t.act'), L('key.k.space'), false);
    /* R 键干两件事，按**场景**分：选人阶段是「休养」，激活中是「救援」。
       第 5 轮用户要求拆成两行 —— 将来允许自定义按键时，这两条可以分别设。 */
    push(L('key.t.rest.pick'), keyLabelOf('rescue'), false);
    push(L('key.t.rest.act'), keyLabelOf('rescue'), false);
    push(L('key.t.end'), L('key.k.end'), true);
    push(L('key.t.undo'), 'Ctrl+Z', false);
    push(L('key.t.redo'), 'Ctrl+Y', false);
    push(L('key.t.save'), 'Ctrl+S', false);
    /* 只写 F1：Ctrl+, 从来没实现过（keyPress 里只认 F1），写上去就是一句假话。 */
    push(L('key.t.set'), 'F1', false);
    return rows;
  };

  /* 一个弹窗、一份数据。两个入口都调它。 */
  const keyTableDialog = (back) => {
    const rows = keyRows();
    const tr = rows.map(r => `<tr><td>${esc(r.name)}</td><td class="k">${esc(r.key)}</td>
      <td class="a">${r.ask ? esc(L('key.t.need')) : ''}</td></tr>`).join('');
    /* 表头（第 5 轮）：三列各是什么，先写一遍再往下读 —— 30 行一张表，
       没有表头时最左边那一列要靠自己猜。 */
    const head = `<thead><tr><th>${esc(L('key.t.col.act'))}</th>
      <th class="k">${esc(L('key.t.col.key'))}</th>
      <th class="a">${esc(L('key.t.col.ask'))}</th></tr></thead>`;
    dlg(L('set.keys.table'),
      `<table class="keytab">${head}<tbody>${tr}</tbody></table>
       <div class="set-note" style="margin-top:10px">${L('set.keys.more')}</div>`,
      [{ label: L('dlg.close'), cls: 'primary', fn: () => { closeDlg(); if (back) openSettings(back); } }],
      null, null, 'fixed');   // fixed：表比窗口高时让 .bd 自己滚，底栏别被顶出屏外
  };

  /* 关键词表：**状态那几条直接从 st.*.note 取**，不另写一份解释 ——
     同一句话只该有一个作者，否则「点徽章看到的」和「关键词表里写的」
     迟早会变成两种说法。 */
  /* [词条名, 解释] —— 两个都直接写键名，不拼前缀：
     体检是按字面量扫「这个键有没有人用」的，拼出来的它看不见。 */
  const glossDialog = (back) => {
    /* 第三组「关键词」直接读数据表「关键词」页（RULES.keywords）。
       以前这一页只讲状态与四个规则名词，表里那九条玩家在游戏里一条也看不到 ——
       加进表不等于进游戏。现在表是唯一的作者：改定义＝改这里。 */
    const kw = ((typeof RULES !== 'undefined' && RULES.keywords) || [])
      .map(k => ({ nm: k['关键词'], df: k['定义'] }))
      .filter(o => (o.nm || '').trim())
      .map(o => `<div class="gloss"><div class="gt">${esc(o.nm)}</div>
        <div class="gd">${rich(o.df || '')}</div></div>`).join('');
    /* 状态组也读表（v1.6.24）。这里只印「说明」，「怎么解除」留给点徽章那一步 ——
       帮助页只该回答「这个词是什么」，一次翻完就该走。 */
    const stRows = STATES.map(s =>
      `<div class="gloss"><div class="gt">${esc(s.name)}</div>
        <div class="gd">${rich(s.note)}</div></div>`).join('');
    const body = `<div class="gsec">${L('glossa.st.t')}</div>` + stRows +
      `<div class="gsec">${L('glossa.base.t')}</div>
       <div class="gloss"><div class="gt">${esc(L('glossa.support.t'))}</div>
        <div class="gd">${L('glossa.support')}</div></div>
       <div class="gloss"><div class="gt">${esc(L('glossa.blood.t'))}</div>
        <div class="gd">${L('glossa.blood')}</div></div>
       <div class="gloss"><div class="gt">${esc(L('glossa.cap.t'))}</div>
        <div class="gd">${L('glossa.cap')}</div></div>
       <div class="gloss"><div class="gt">${esc(L('glossa.out.t'))}</div>
        <div class="gd">${L('glossa.out')}</div></div>` +
      (kw ? `<div class="gsec">${L('glossa.kw.t')}</div>${kw}` : '');
    dlg(L('glossa.title'), body,
      [{ label: L('dlg.close'), cls: 'primary', fn: () => { closeDlg(); if (back) openSettings(back); } }], null, null, 'fixed');
  };

  const paneKeys = () => {
    return `
    <div class="set">
      <div class="set-row">
        <span class="set-k">${L('set.keys')}</span>
        <label class="set-sw"><input type="checkbox" id="set-keys" ${PREFS.keys ? 'checked' : ''}>${L('set.keys.on')}</label>
      </div>
      <div class="set-note">${L('set.keys.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.numkeys')}</span>
        <label class="set-sw"><input type="checkbox" id="set-numkeys" ${PREFS.numKeys ? 'checked' : ''}>${L('set.numkeys.on')}</label>
      </div>
      <div class="set-note">${L('set.numkeys.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.keyhints')}</span>
        <label class="set-sw"><input type="checkbox" id="set-keyhints" ${PREFS.keyHints ? 'checked' : ''}>${L('set.keyhints.on')}</label>
      </div>
      <div class="set-note">${L('set.keyhints.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('set.keys.table')}</span>
        <button class="tbtn" id="set-keytable">${L('set.keys.tablebtn')}</button>
      </div>
      <div class="set-note">${L('set.keys.table.note')}</div>
    </div>`;
  };

  const paneDbg = () => {
    const c = dbgTarget();
    return `
    <div class="set">
      <div class="dbgnote">${L('dbg.warn')}</div>
      <div class="set-row">
        <span class="set-k">${L('dbg.god')}</span>
        <label class="set-sw"><input type="checkbox" id="dbg-god" ${GOD ? 'checked' : ''}>${L('dbg.god.sw')}</label>
      </div>
      <div class="set-note">${L('dbg.god.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('dbg.itemdlg')}</span>
        <label class="set-sw"><input type="checkbox" id="dbg-itemdlg" ${PREFS.itemDlg ? 'checked' : ''}>${L('dbg.itemdlg.sw')}</label>
      </div>
      <div class="set-note">${L('dbg.itemdlg.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('dbg.skip')}</span>
        <label class="set-sw"><input type="checkbox" id="dbg-skip" ${DBG_SKIP ? 'checked' : ''}>${L('dbg.skip.sw')}</label>
      </div>
      <div class="set-note">${L('dbg.skip.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('dbg.over')}</span>
        <label class="set-sw"><input type="checkbox" id="dbg-over" ${E.isOverdraft() ? 'checked' : ''}>${L('dbg.over.sw')}</label>
      </div>
      <div class="set-note">${L('dbg.over.note')}</div>
      <div class="set-row">
        <span class="set-k">${L('dbg.blood')}</span>
        <div class="set-btns" id="dbg-blood">
          ${[-5, -1, 1, 5, 0].map(v => `<button data-v="${v}">${v === 0 ? L('dbg.zero') : (v > 0 ? '+' + v : '−' + (-v))}</button>`).join('')}
        </div>
        <span class="set-note" style="margin:0">${L('dbg.now', { v: S().blood })}</span>
      </div>
      <div class="set-row">
        <span class="set-k">${L('dbg.sup')}</span>
        <div class="set-btns" id="dbg-sup">
          ${[-5, -1, 1, 5, 0].map(v => `<button data-v="${v}">${v === 0 ? L('dbg.zero') : (v > 0 ? '+' + v : '−' + (-v))}</button>`).join('')}
        </div>
        <span class="set-note" style="margin:0">${L('dbg.now', { v: E.fmtS() })}</span>
      </div>
      <div class="set-row">
        <span class="set-k">${L('dbg.who')}</span>
        <span class="set-note" style="margin:0">${c ? esc(nmTxt(c)) + ' · ' + esc(c.dist) : L('dbg.nobody')}</span>
        <button class="tbtn" id="dbg-pick">${L('dbg.pick')}</button>
      </div>
      <div class="set-note">${L('dbg.pick.note')}</div>
      <div class="set-row" style="gap:6px">
        <span class="set-k"></span>
        <button class="tbtn" id="dbg-hp-p" ${c ? '' : 'disabled'}>生命 +1</button>
        <button class="tbtn" id="dbg-hp-m" ${c ? '' : 'disabled'}>生命 −1</button>
        <button class="tbtn" id="dbg-rev" ${c ? '' : 'disabled'}>明置</button>
        <button class="tbtn" id="dbg-hide" ${c ? '' : 'disabled'}>暗置</button>
        <button class="tbtn" id="dbg-end" ${c ? '' : 'disabled'}>危险 ${c && c.st.endangered ? '（开）' : '（关）'}</button>
      </div>
      <div class="set-note">${L('dbg.who.note')}</div>

      <div class="set-row" style="margin-top:2px">
        <span class="set-k">${L('dbg.dmg')}</span>
        <button class="tbtn" id="dbg-dmg">${L('dbg.dmg.btn')}</button>
        <button class="tbtn" id="dbg-kill" ${c ? '' : 'disabled'}>${L('dbg.kill')}</button>
      </div>
      <div class="set-note">${L('dbg.dmg.note')}</div>
      <div class="set-note">${L('dbg.more')}</div>
    </div>`;
  };

  /* 调试要动谁：**在地图上手点的那一个最优先**（DBG_PICK），
     其次「正在激活的人」，最后「功能栏里选中的人」。
     ★ 2026-12-08 第 4 轮实测：以前没有第一档 —— 只要有角色正被激活，
       s.act 就把 DBG_PICK 永远压在下面，于是「在地图上选角色」看起来没生效，
       改的其实还是那个正在激活的人。 */
  const dbgTarget = () => {
    const s = S();
    if (DBG_PICK) { const p = E.byId(DBG_PICK); if (p) return p; }
    if (s.act) return E.byId(s.act.id);
    if (FO.kind === 'char') return E.byId(FO.key);
    return null;
  };
  /* 调试改动一律先拍一张快照，所以「撤销」还能救回来 —— 调试最怕的是
     手滑一下把局面弄成没法继续的样子。 */
  function dbgDo(why, fn) {
    E.snapshot();
    fn();
    E.log('sys', `⚙ 调试：${why}`);
    renderAll();
  }

  /* 设置页的绑定：**每一项都单独判空**。
     拆成四页之后，同一段代码每次只面对其中一页的控件 ——
     少一个 if 就会在最不该炸的时候炸：切到那一页就 TypeError，
     而其余三页看起来完全正常。 */
  function mountSet(root) {
    const q = (s) => root.querySelector(s);

    const ui = q('#set-ui');
    if (ui) {
      const pct = q('#set-ui-pct');
      const show = (v) => { if (pct) pct.textContent = v + '%'; };
      ui.oninput = () => show(applyUI(parseFloat(ui.value), false));  // 拖动：只改画面
      ui.onchange = () => show(applyUI(parseFloat(ui.value)));        // 松手／方向键：落盘
      /* − / + ：触屏上拖滑条想停在哪一档几乎是碰运气 —— 28px 的滑块要落在
         200 个像素的轨道里的某 10% 上。两个按钮各走一档，滑条退化成「看总体
         位置」的指示器。步长与滑条一致（10），上下限也一致（50–250）。 */
      const step = (d) => {
        const v = Math.max(50, Math.min(250, Math.round((PREFS.ui + d) / 10) * 10));
        ui.value = String(v);
        show(applyUI(v));
      };
      const dec = q('#set-ui-dec'), inc = q('#set-ui-inc');
      if (dec) dec.onclick = () => step(-10);
      if (inc) inc.onclick = () => step(+10);
    }

    /* 一组按钮：一个 onChange、按钮自己带 data-v（或 data-ms）。 */
    const seg = (sel, fn) => {
      const box = q(sel);
      if (!box) return;
      box.querySelectorAll('button').forEach(b => b.onclick = () => {
        fn(b.dataset.ms !== undefined ? b.dataset.ms : b.dataset.v);
        box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      });
    };
    /* 一个开关：勾上／取消都走同一句。 */
    const sw = (sel, fn) => { const e = q(sel); if (e) e.onchange = () => fn(e.checked); };

    seg('#set-itemsize', (v) => { PREFS.itemScale = parseInt(v, 10); savePref('itemScale'); renderAll(); });
    seg('#set-th', (v) => applyTheme(v));
    seg('#set-orient', (v) => { PREFS.orient = v; applyOrient(); renderAll(); });
    seg('#set-statpos', (v) => { PREFS.statSide = v; applyStats(); renderAll(); });

    seg('#set-night', (v) => { PREFS.night = v; savePref('night'); applyNight(true); });
    seg('#set-nightlevel', (v) => { PREFS.nightLevel = v; savePref('nightLevel'); applyNight(true); });
    seg('#set-toknight', (v) => { PREFS.tokNight = v; savePref('tokNight'); applyNight(true); });
    seg('#set-bldgnight', (v) => { PREFS.bldgNight = v; savePref('bldgNight'); applyNight(true); });
    seg('#set-aimin', (v) => { PREFS.aimIn = v; savePref('aimIn'); renderAll(); });
    seg('#set-aimout', (v) => { PREFS.aimOut = v; savePref('aimOut'); renderAll(); });
    /* 黑市图标角标（第 2-11 轮）：只影响黑方视角地图上的那一枚标签。 */
    seg('#set-bmclosed', (v) => { PREFS.bmClosedTag = v; savePref('bmClosedTag'); renderAll(); });
    seg('#set-bmopen', (v) => { PREFS.bmOpenTag = v; savePref('bmOpenTag'); renderAll(); });
    sw('#set-showout', (on) => {
      PREFS.showOut = on; applyShow();
      const f = FO.kind === 'char' && E.byId(FO.key);
      // 只有「这一下真的被藏起来了」才清焦点；被囚禁的人照常显示，不必清
      if (f && isOut(f) && !PREFS.showOut) { FO.kind = null; FO.key = null; }
      renderAll();
    });

    /* 徽章上要不要再加一颗「失能」（第 16 轮 S1）。改的是**文字**，所以要重画名片。 */
    sw('#set-stboth', (on) => { PREFS.stBoth = on; savePref('stBoth'); renderAll(); });
    sw('#set-hpbar', (on) => { PREFS.hpbar = on; applyShow(); renderAll(); });
    sw('#set-hpnum', (on) => { PREFS.hpnum = on; applyShow(); renderAll(); });
    sw('#set-spot', (on) => { PREFS.spot = on; savePref('spot'); renderAll(); });
    sw('#set-legend', (on) => { PREFS.legend = on; applyLegend(); });
    sw('#set-zoomtop', (on) => { PREFS.zoomTop = on; applyZoomBars(); });
    sw('#set-zoompanel', (on) => { PREFS.zoomPanel = on; applyZoomBars(); });
    sw('#set-zoomrail', (on) => { PREFS.zoomRail = on; applyZoomBars(); });
    sw('#set-notitle', (on) => { PREFS.notitle = on; applyNotitle(); });
    sw('#set-keys', (on) => { PREFS.keys = on; savePref('keys'); renderAll(); });
    sw('#set-numkeys', (on) => { PREFS.numKeys = on; savePref('numKeys'); });
    sw('#set-keyhints', (on) => { PREFS.keyHints = on; savePref('keyHints'); renderAll(); });
    seg('#set-tip', (ms) => {
      PREFS.tipMs = parseInt(ms, 10);
      savePref('tipMs');
      /* 这是「倒计时条该露出来」的第二个场合：**预览这条提示会亮多久**。
         条走到头，就是它自己收起来的那一刻。 */
      tip(L('set.tip.sample'), { ms: PREFS.tipMs, bar: true, label: true });
    });

    const hb = q('#set-help');
    if (hb) hb.onclick = () => helpDialog('misc');
    const gl = q('#set-gloss');
    if (gl) gl.onclick = () => glossDialog('misc');
    /* 两个「按键表」按钮 → 同一个弹窗。下次改键只改 KEYMAP 一处。 */
    const kt = q('#set-keytable');
    if (kt) kt.onclick = () => keyTableDialog('keys');
    const kt2 = q('#set-keytable2');
    if (kt2) kt2.onclick = () => keyTableDialog('misc');
  }

  /* 「恢复默认」：现在挂在设置弹窗的左下角（第 4 轮）。
     它仍然是二次确认 —— 一次点击清掉全部设置这件事太贵，不能只有一下。 */
  function resetAllPrefs() {
    dlg(L('set.reset.btn'), L('set.reset.note'), [
      { label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
      { label: L('set.reset.btn'), cls: 'warn', fn: () => {
          try { Object.keys(PREF_KEY).forEach(k => localStorage.removeItem(PREF_KEY[k])); } catch (_) {}
          Object.assign(PREFS, PREFS_DEFAULT);
          applyUI(PREFS.ui);
          syncSizeCtl(PREFS.ui);
          applyTheme(PREFS.theme); applyShow();
          applyLegend(); applyZoomBars(); applyDrawer(); applyNight(true);
          renderAll();
          closeDlg();
          note(L('set.reset.done'));
        } },
    ]);
  }

  function mountPane(root) {
    // 调试页有自己的 #dbg-god；其余四页都是设置页，走同一段绑定。
    if (!root.querySelector('#dbg-god')) return mountSet(root);

    const god = root.querySelector('#dbg-god');
    if (!god) return;
    god.onchange = () => { GOD = god.checked; renderAll(); };
    const idlg = root.querySelector('#dbg-itemdlg');
    if (idlg) idlg.onchange = () => { PREFS.itemDlg = idlg.checked; savePref('itemDlg'); };
    /* 两个新的调试开关（第 15 轮）。都不写存档、不进 PREFS —— 刷新就回到关。
       透支那条要**立刻重画**：动作栏里那些灰掉的按钮得当场亮回来。 */
    const skp = root.querySelector('#dbg-skip');
    if (skp) skp.onchange = () => { DBG_SKIP = skp.checked; };
    const ovr = root.querySelector('#dbg-over');
    if (ovr) ovr.onchange = () => { E.setOverdraft(ovr.checked); renderAll(); };
    /* R19：收起面板 → 所有棋子发光 → 点一个 → 回到这一页。
       发光那一套就是瞄准态（AIM），所以「不合法目标不发光」也顺带成立：
       这里把所有人都放进池子，一个都不「不合法」。 */
    const pickNew = root.querySelector('#dbg-pick');
    if (pickNew) pickNew.onclick = () => {
      closeDlg();
      askTarget(S().chars, L('dbg.pick'), (tid) => {
        DBG_PICK = tid;          // ← 这一句就是「地图选人生效」的全部
        FO.kind = 'char'; FO.key = tid;
        renderAll();
        openSettings('dbg');
      });
    };

    /* 血债 / 支持度：一步 ±1 太慢。±5 与「归零」是裁判最常用的三档，
       所以并排放成一组。血债在所有调试入口上都不许压到 0 以下 ——
       它是「已经出了几条人命」的计数，负数没有意义。 */
    const nudge = (kind, v) => {
      const isB = kind === 'blood';
      const label = isB ? L('dbg.blood') : L('dbg.sup');
      dbgDo(v === 0 ? `${label} ${L('dbg.zero')}` : `${label} ${v > 0 ? '+' + v : v}`, () => {
        if (isB) S().blood = Math.max(0, v === 0 ? 0 : S().blood + v);
        else if (v === 0) S().support = 0;
        else E.opinion(v, '调试');
      });
      mountPane(root);          // 面板上的「现在 X」要跟着变
    };
    root.querySelectorAll('#dbg-blood button').forEach(b =>
      b.onclick = () => nudge('blood', parseInt(b.dataset.v, 10)));
    root.querySelectorAll('#dbg-sup button').forEach(b =>
      b.onclick = () => nudge('sup', parseInt(b.dataset.v, 10)));

    const c = dbgTarget();
    if (c) {
      root.querySelector('#dbg-hp-p').onclick = () => { dbgDo(`${nmTxt(c)} 生命 +1`, () => {
        c.hp = Math.min(c.maxHp, c.hp + 1);
      }); mountPane(root); };
      root.querySelector('#dbg-hp-m').onclick = () => { dbgDo(`${nmTxt(c)} 生命 −1`, () => {
        E.damage(c, 1, '无类型', { lethal: '低', by: { camp: 'none', id: null } });
      }); mountPane(root); };
      root.querySelector('#dbg-rev').onclick = () => { dbgDo(`${nmTxt(c)} 明置`, () => E.reveal(c, '调试')); mountPane(root); };
      root.querySelector('#dbg-hide').onclick = () => { dbgDo(`${nmTxt(c)} 暗置`, () => E.hide(c)); mountPane(root); };
      root.querySelector('#dbg-end').onclick = () => {
        dbgDo(`${nmTxt(c)} 危险 → ${c.st.endangered ? '关' : '开'}`, () => { c.st.endangered = !c.st.endangered; });
        mountPane(root);
      };
      root.querySelector('#dbg-kill').onclick = () => { dbgDo(`${nmTxt(c)} 处死`, () => E.kill(c, '调试')); mountPane(root); };
    }
    root.querySelector('#dbg-dmg').onclick = () => openDbgDamage(c);
  }

  /* ── 调试：凭空造成一次伤害 ────────────────────────────────────
     来源可以指到**任意**一枚棋子：已经死了的、关在牢里的、被制伏的 ——
     「对伤害来源反击」这类技能迟早要测这些边界，所以这里不设限。
     也可以只指到某一方（不说是谁），或者干脆没有来源。

     表单状态放在 DGF 里而不是闭包里：选目标 / 选来源会重新开一次这个
     对话框，闭包活不过那一次重开。 */
  const DGF = { tgt: null, src: { camp: 'none', id: null }, n: 1, type: '枪弹', lth: '低' };

  const srcTxt = (s) => {
    if (!s || s.camp === 'none') return L('dbg.src.none');
    if (!s.id) return E.CAMP_CN[s.camp] + L('dbg.src.campOnly');
    const c = E.byId(s.id);
    return c ? nmTxt(c) : L('dbg.src.gone');
  };
  const toSrc = (val) => (val === 'none' || E.CAMP_CN[val])
    ? { camp: val, id: null } : { camp: 'none', id: val };

  function pickSource(done) {
    const items = [
      { t: L('dbg.src.none'), s: L('dbg.src.none.s'), val: 'none' },
      { t: E.CAMP_CN.police, s: L('dbg.src.camp'), val: 'police' },
      { t: E.CAMP_CN.mafia, s: L('dbg.src.camp'), val: 'mafia' },
      { t: E.CAMP_CN.neutral, s: L('dbg.src.camp'), val: 'neutral' },
      ...S().chars.map(c => ({ t: nmTxt(c), s: `${c.dist} · ${statusText(c)}`, val: c.id })),
    ];
    pick(L('dbg.src.title'), items, it => done(toSrc(it.val)));
  }

  function openDbgDamage(first) {
    if (first) DGF.tgt = first;
    drawDamage();
  }

  function drawDamage() {
    const TYPES = Object.keys(E.C.damageTypes);
    const LT = ['低', '中', '高'];
    let R = null;
    const body = `
      <div class="dbgf">
        <span class="dbgf-k">${L('dbg.dmg.target')}</span>
        <button class="dbgf-b" id="dg-t">${DGF.tgt ? esc(nmTxt(DGF.tgt)) : L('dbg.dmg.notarget')}</button>

        <span class="dbgf-k">${L('dbg.dmg.src')}</span>
        <button class="dbgf-b" id="dg-s">${esc(srcTxt(DGF.src))}</button>

        <span class="dbgf-k">${L('dbg.dmg.amount')}</span>
        <input class="dbgf-n" id="dg-n" type="number" min="0" max="20" step="1" value="${DGF.n}">

        <span class="dbgf-k">${L('dbg.dmg.type')}</span>
        <div class="set-btns" id="dg-ty">${TYPES.map(t =>
          `<button data-v="${esc(t)}" class="${t === DGF.type ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>

        <span class="dbgf-k">${L('dbg.dmg.lethal')}</span>
        <div class="set-btns" id="dg-lt">${LT.map(t =>
          `<button data-v="${t}" class="${t === DGF.lth ? 'on' : ''}">${t}</button>`).join('')}</div>
      </div>
      <div class="set-note">${L('dbg.dmg.note')}</div>`;

    dlg(L('dbg.dmg.title'), body, [
      { label: L('dlg.cancel'), cls: 'ghost', fn: () => { closeDlg(); openSettings('dbg'); } },
      { label: L('dbg.dmg.go'), cls: 'warn', disabled: !DGF.tgt, fn: () => {
          const el = R && R.querySelector('#dg-n');
          const n = Math.max(0, Math.min(20, parseInt(el && el.value, 10) || 0));
          const t = DGF.tgt, ty = DGF.type, lth = DGF.lth, src = DGF.src;
          closeDlg();
          dbgDo(`${nmTxt(t)} 受 ${n} 点${ty}伤害（调试）`, () => {
            E.damage(t, n, ty, { lethal: lth, by: src, item: L('dbg.dmg.item') });
          });
          openSettings('dbg');
        } },
    ], (root) => {
      R = root;
      root.querySelector('#dg-t').onclick = () => pick(L('dbg.dmg.target'),
        S().chars.map(c => ({ t: nmTxt(c), s: `${c.dist} · ${statusText(c)}`, val: c.id })),
        it => { DGF.tgt = E.byId(it.val); drawDamage(); });
      root.querySelector('#dg-s').onclick = () => pickSource(v => { DGF.src = v; drawDamage(); });

      const ty = root.querySelector('#dg-ty');
      ty.querySelectorAll('button').forEach(b => b.onclick = () => {
        DGF.type = b.dataset.v;
        ty.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      });
      const lt = root.querySelector('#dg-lt');
      lt.querySelectorAll('button').forEach(b => b.onclick = () => {
        DGF.lth = b.dataset.v;
        lt.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      });
      const num = root.querySelector('#dg-n');
      num.onchange = () => { DGF.n = Math.max(0, Math.min(20, parseInt(num.value, 10) || 0)); };
    });
  }

  /* 记住上次停在哪一页：调完字号退出去，下次打开还在「外观」。
     标签条交给 dlg 的 head 参数 —— 它在 .bd 外面，所以**不会跟着内容滚**。 */
  let SET_TAB = 'look';
  const paneOf = (k) => (PANES.find(p => p[0] === k) || PANES[0])[2];
  function openSettings(tab) {
    const cur = tab || SET_TAB || 'look';
    const bar = `<div class="tabs" id="set-tabs">${PANES.map(([k, name]) =>
      `<button data-tab="${k}" class="${cur === k ? 'on' : ''}">${name()}</button>`).join('')}</div>`;
    SET_TAB = cur;
    /* 第二颗按钮 `left`：靠左站（CSS 用 margin-right:auto 顶开）。
       它不能带 primary/warn/danger 里的任何一个类名，否则 dlgKeys 会把它
       认成「确认键」，Enter 一按就把设置清了。 */
    dlg(L('set.title'), `<div id="set-body">${paneOf(cur)()}</div>`,
      [{ label: L('set.reset.btn'), cls: 'left', fn: resetAllPrefs },
       { label: L('dlg.close'), cls: 'primary', fn: closeDlg }], (root) => {
        const tabs = root.querySelectorAll('#set-tabs button');
        tabs.forEach(b => b.onclick = () => {
          SET_TAB = b.dataset.tab;
          tabs.forEach(x => x.classList.toggle('on', x === b));
          root.querySelector('#set-body').innerHTML = paneOf(SET_TAB)();
          mountPane(root);
        });
        mountPane(root);
      }, bar, 'fixed');
  }
  /* 顶栏动作的唯一入口表（见 TOP_ITEMS 的注释）。 */
  const TOP_ACT = {};
  TOP_ACT.set = () => openSettings();
  TOP_ACT.surrender = () => surrender();
  ACT_SET = TOP_ACT.set;

  /* 导出日志：就在日志头右侧。它是「打完把记录交给我」的唯一通道 ——
     没有它，实测复盘就得靠手抄。 */
  const lx = $('#log-exp');
  if (lx) lx.onclick = exportLog;

  /* 手写注释（N5·余）：Enter 或按钮都行，空内容给一句提示而不是静默吃掉。
     写进同一条日志流，导出时带「（玩家注释）」前缀 —— 我读的时候一眼分得开
     「裁判记了什么」和「你当时在想什么」。 */
  const lni = $('#log-note'), lna = $('#log-add');
  if (lni) lni.placeholder = L('log.add.ph');
  const addNote = () => {
    const v = (lni.value || '').trim();
    if (!v) return tip(L('log.add.empty'));
    E.log('note', esc(v));
    lni.value = '';
    renderLog();
    tip(L('log.add.ok'));
  };
  if (lna) lna.onclick = addNote;
  if (lni) lni.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addNote(); } };

  TOP_ACT.undo = () => {
    if (!E.undo()) return toast('没有可撤销的步骤');
    clearUIOnTimeTravel();
    renderAll();
  };
  TOP_ACT.redo = () => {
    if (!E.redo()) return toast('没有可重做的步骤');
    clearUIOnTimeTravel();
    renderAll();
  };
  /* 重开一局：**两次**确认（v1.6.6）。以前只有一次，而它和投降同样不可逆 ——
     一次确认的「重开」按钮就贴在顶栏，手滑一下整局就没了。 */
  TOP_ACT.reset = () => {
    dlg(L('restart.t1'), L('restart.b1'), [
      { label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
      { label: L('restart.go'), cls: 'warn', fn: () => {
          dlg(L('restart.t2'), L('restart.b2'), [
            { label: L('dlg.cancel'), cls: 'ghost', fn: closeDlg },
            { label: L('restart.final'), cls: 'warn', fn: () => {
                closeDlg(); GOD = false; syncGodLamp(); FO.kind = null; FO.key = null;
                /* 收掉所有「拿在手上」的东西，**包括地图上那片高亮** ——
                   重开这一条不走 renderAll，只写 `AIM = null` 的话，
                   选区的高亮会一直留在新开局的图上（第 15 轮实测第 2 条）。 */
                clearAim(); PICK = null; MOVE = null; HOLD = null;
                showPregame();     // 重开也要重新选双方开局 set
              } },
          ]);
        } },
    ]);
  };
  /* — 上帝视角 —
     它不再是顶栏的一个按钮：那是作弊，应该藏在「设置 › 调试功能」里，
     而且要写明。所以这里只留一个「把状态同步到开关上」的小函数，
     供重开／读档之后复位（不记忆：每次刷新都从「关」开始）。 */
  const syncGod = () => { GOD = false; };

  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { applyDrawer(); camFit(); }, 220);
  });

  /* — 界面配色、字号、棋子显示：全部在设置面板里（见上） — */

  /* ── 存档：先让你亲眼看见存到哪 ───────────────────────────────
     ① 能弹「另存为」框的浏览器（桌面版 Chrome / Edge）→ 先弹框。
        你选哪个文件夹就存哪，存完把文件名报回来。这是唯一能确定路径的做法。
     ② 弹不出来（不支持 / 被拒 / 内嵌预览窗口）→ 退回浏览器下载，
        并明确写出它默认落进哪个文件夹，另给两条保底：再选一次位置、把全文抄走。
     绝不无声无息地「已导出」——上一版就是这么骗人的。
     ──────────────────────────────────────────────────────────── */
  const SAVE_TYPES = [{ description: '梵托拉诺存档', accept: { 'application/json': ['.json'] } }];
  const canPick = () => typeof window.showSaveFilePicker === 'function';

  async function saveToPickedPath(json, name) {
    if (!canPick()) return { ok: false, why: '这个浏览器没有「另存为」框' };
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, types: SAVE_TYPES });
      const w = await h.createWritable();
      await w.write(json);
      await w.close();
      return { ok: true, name: h.name };
    } catch (e) {
      if (e && e.name === 'AbortError') return { ok: false, cancel: true };
      // 别把 DOMException 的名字直接甩给玩家
      const say = { NotAllowedError: '浏览器未允许这次调用', SecurityError: '被安全策略拦截',
        TypeError: '当前环境不支持' }[e && e.name] || '打开保存框时出错了';
      return { ok: false, why: say };
    }
  }

  function downloadBlob(json, name) {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function copyText(txt) {
    const legacy = () => {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      ta.remove();
      return ok;
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt).then(() => true, legacy);
    }
    return Promise.resolve(legacy());
  }

  function showSaveText(json, name) {
    dlg('存档全文', `
      全选下面这些文字并复制，然后粘贴进记事本，保存为 <b>${esc(name)}</b>。
      <textarea id="saveText" readonly spellcheck="false">${esc(json)}</textarea>`,
      [{ label: '全选', cls: 'ghost', fn: () => { const t = $('#saveText'); t.focus(); t.select(); } },
      { label: '关闭', cls: 'primary', fn: closeDlg }],
      (root) => { const t = root.querySelector('#saveText'); t.focus(); t.select(); });
  }

  TOP_ACT.save = async () => {
    if (SAVING) return;
    SAVING = true;
    try { await doSave(); } finally { SAVING = false; }
  };
  ACT_SAVE = TOP_ACT.save;
  const doSave = async () => {
    const t = E.curTurn();
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const name = `梵托拉诺-存档-D${t.day}-${t.label.replace('·', '')}-${stamp}.json`;
    /* 存档开头带一句来源（Q19）：等这个裁判器正式挂到网站上以后，
       玩家手里那份文件能说清「我是从哪拿到的」。本地文件打开时没有域名，
       就不写 —— 与其编一个，不如空着。 */
    const dump = E.dump();
    if (/^https?:$/.test(location.protocol) && location.host) dump.source = location.host;
    const json = JSON.stringify(dump, null, 2);

    const r = await saveToPickedPath(json, name);
    if (r.ok) return note(`存档写好了：${r.name}`, '存进了你刚才在保存框里选的那个文件夹');
    if (r.cancel) return note('已取消，未写入任何文件');

    // 退回下载
    downloadBlob(json, name);
    dlg('存档已交给浏览器下载', `
      文件名 <b>${esc(name)}</b>　（${(json.length / 1024).toFixed(0)} 千字节）
      <div class="note">
        浏览器会把下载放进它自己的默认文件夹，通常是 <b>下载</b>；Windows 上路径形如
        <b>C:\\Users\\你的用户名\\Downloads</b>。如果浏览器弹过「保存到哪里」，那就是你选的地方。
      </div>
      <div class="note">
        「另存为」框没能打开（${esc(r.why)}）。如果这个页面是在应用内的预览窗口里打开的，
        下载常常被预览窗口直接吃掉、磁盘上什么都不留——那就用下面两条保底：
        换个地方另存一次，或者把全文抄出去自己存。
      </div>`,
      [
        { label: '复制全文', cls: 'ghost', fn: () => copyText(json).then(ok =>
            ok ? note('存档全文已复制', '粘贴进记事本，并保存为上述文件名即可')
               : (closeDlg(), showSaveText(json, name))) },
        { label: '另存一次', cls: 'ghost', fn: async () => {
            closeDlg();
            const r2 = await saveToPickedPath(json, name);
            if (r2.ok) note(`存档写好了：${r2.name}`, '存进了你刚才在保存框里选的那个文件夹');
            else if (!r2.cancel) note('还是没能打开保存框', '用「复制全文」那条路更稳');
          } },
        { label: '知道了', cls: 'primary', fn: closeDlg },
      ]);
  };

  /* — 读档：先检查版本，对不上就让玩家自己决定 — */
  TOP_ACT.load = () => $('#fileIn').click();
  $('#fileIn').onchange = (ev) => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      let obj;
      try { obj = JSON.parse(fr.result); } catch (_) { return toast('这个文件不是合法的 JSON'); }
      const v = obj && obj.version ? obj.version : '未知';
      const bad = v !== E.GAME_VERSION;
      const apply = () => {
        const r = E.load(obj);
        if (!r.ok) return toast(r.why);
        GOD = false; syncGod(); FO.kind = null; FO.key = null;
        camFit(); renderAll();
        note(`读档完成：${f.name}`,
          `存档版本 ${r.version}${r.versionMatch ? '' : '（与当前 ' + E.GAME_VERSION + ' 不一致）'}`);
      };
      if (!bad) return apply();
      dlg('版本不一致', `
        存档是 <b>${esc(v)}</b>，当前是 <b>${esc(E.GAME_VERSION)}</b>。<br>
        读进来大概率能跑，但字段可能对不上（比如规则改了、数值搬了家）。
        <div class="note">建议只在自己改过文件时硬读；正式测试局请用同版本的存档。</div>`,
        [{ label: '取消', cls: 'ghost', fn: closeDlg },
        { label: '仍然读取', cls: 'warn', fn: () => { closeDlg(); apply(); } }]);
    };
    fr.readAsText(f);
  };

  /* 顶栏动作的事件委托：图标排、更多菜单、以后可能加的第三处，
     都只要写 data-act，不用再各自绑一遍。 */
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-act]');
    if (!b) return;
    const fn = TOP_ACT[b.dataset.act];
    if (!fn) return;
    e.preventDefault();
    e.stopPropagation();
    closeMore();
    fn();
  });

  /* 两个按钮的名字走文案表（模板里不留中文字面量 —— 体检会拦）。 */
  const psetBtn = $('#btn-set-v');
  if (psetBtn) { psetBtn.title = L('top.set'); psetBtn.setAttribute('aria-label', L('top.set')); }
  const moreBtn = $('#btn-more');
  if (moreBtn) { moreBtn.title = L('top.more'); moreBtn.setAttribute('aria-label', L('top.more')); }
  if (moreBtn) moreBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const m = $('#moremenu');
    if (!m) return;
    const on = m.hidden;
    closeMore();
    m.hidden = !on;
    moreBtn.classList.toggle('on', !m.hidden);
  };
  /* 点别处收起。捕获阶段拦，免得先被地图那条「点空白」路由吃掉。 */
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest || !e.target.closest('.pbtn')) closeMore();
  }, true);

  const bsBtn = $('#btn-state'); if (bsBtn) bsBtn.onclick = snapshotDialog;
  $('#mask').onclick = (e) => { if (e.target.id === 'mask') closeDlg(); };
  document.addEventListener('keydown', (e) => {
    /* 取消键的三个来源（第 15 轮）：Esc、小键盘的 `.`、Backspace／Delete。
       Backspace 以前什么都不做，现在它和 Esc 是同一件事 ——
       「取消」在一个游戏里只该有一个意思。 */
    const isCancel = e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Delete'
      || e.code === 'NumpadDecimal';
    if (isCancel) {
      if (!$('#mask').hidden) return closeDlg();
      if (PICK) return pickCancel();
      if (AIM) return aimCancel();
      if (MOVE) return cancelMove();
      if (FO.kind) return focusClear();
    }
    if (e.key === '=' || e.key === '+') zoomAt(1.3, .5, .5);
    if (e.key === '-') zoomAt(1 / 1.3, .5, .5);
    if (e.key === '0') camFit();
  });

  /* 开局先选 set。此时 S 已经有一局默认状态垫着（下面的渲染都要读它），
     但覆盖层挡在上面，任何操作都点不到；确认后才用所选 set 真正建局。 */
  $('#pg-go').onclick = beginFromSets;
  showPregame();
}

document.addEventListener('DOMContentLoaded', boot);
// 调试口：控制台里 __render() 可重绘，方便改状态后看效果
window.__render = renderAll;
/* 经手物品的调试口（v1.6.3）：地图直选的状态全在闭包里，节点上又找不到入口，
   自动化测试点不到它。给一个最小的窗口：进／退／确认 + 读当前选择。 */
window.__pick = {
  start: pickStart, cancel: pickCancel, confirm: pickConfirm,
  /* 第 2-2 轮补两个：`hit(el)` 走的是**地图那一层的真实路由**（`pickHit`）——
     自动化里有时鼠标点不到（抽屉被图例压住、SVG 图层排序变了），
     但只要把元素交给它，测的就还是同一段判断，不是另写一条捷径。 */
  hit: pickHit, toggle: pickToggleItem,
  state: () => PICK && {
    mode: PICK.mode, open: PICK.open,
    pending: (pickPending() || {}).name || null,
    sel: PICK.sel.map(x => ({ k: x.k, id: x.id, i: x.i, name: x.name, to: x.to })),
  },
};
/* 「移动」的调试口（第 2-2 轮）：可达区的状态也在闭包里，而点地图要靠真实坐标 ——
   自动化想验「一次走两格」的动画时，鼠标经常先撞上图例或别的透明命中层。
   这里把入口和状态亮出来，测的还是同一个 `moveTo()`，不是另写一条路。 */
window.__move = {
  to: moveTo,
  state: () => MOVE && { max: MOVE.max, steps: [...MOVE.steps.keys()] },
};
window.__E = E;
// __tip(msg, ms) 直接把轻提示摆出来（只在控制台里用；正常路径一律走 toast()）
window.__tip = tip;
window.__note = note;
})();
