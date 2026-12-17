# -*- coding: utf-8 -*-
"""
梵托拉诺 · 美术配色基调（唯一真源）

改动规则
--------
只改这个文件，然后重跑 `_play_build.py`（裁判器）或 `_build2.py`（城市区划图）。
HTML / JS / CSS 里一律不许写死颜色，只能用 `var(--c-xxx)` 或 JS 的 `TH.c.xxx`。
换基调＝改这里的一两个值，全线跟着变。

v1.3.0 的两处大改
----------------
1. **阵营色对调（只对警方）**：警方的「色」从金改成蓝，金退到「字」的位置。
     深蓝底 + 蓝线 + 金字。
   理由：棋子原来是金边，金比血红亮一档，两张牌放一起像「警方的更贵」。
   现在两边在棋盘上等重（同为 H≈358/214、S≈60%、L=45%），只剩色相在区分。
   这条同时接管了全游戏：血条、舆论格、侧栏边框全都跟着变蓝。

2. **UI 分深/浅两套**。地图与棋子不受影响（见 TILE / BOARD）。
   默认跟随系统，用户可强制深/浅/自动（顶栏那个「自动」按钮）。

谁用在哪：索引（改之前先看这一行）
--------------------------------
SIDES           → --c-police-* / --c-mafia-* / --c-neutral-*
                  侧栏阵营条、选项卡底纹、地图上建筑名牌的边框与字
BOARD           → --c-board-*    地图底（海／山／田／路／岸／港／纸／区界），构建时烤进 SVG
                                 区外那圈「画框」的全部颜色都在这里（见 _map_terrain.py）
NIGHT           → --c-night-*    夜晚压在地形上的蓝灰（multiply）。只定色，强度由 JS 写 opacity
HOT             → --c-hot-*      点开角色后「这一步能走到哪」的蒙版
INK             → --c-ink-*      只给地图上的墨（区名、建筑图标、建筑名）
TILE            → --c-tile-*     棋子（底色／边框／字／血条／角标／盾牌），**不随深浅模式变**
UI_DARK         → --c-ui-*       外壳、顶栏、右栏、弹窗、日志、设置面板
UI_LIGHT        → 同名覆盖       （只有 _UI_KEYS 里列出的键会跟着深浅切换）
METER           → --c-meter-*    右栏「警方支持度」那条进度条（.sbar，量程 −35…+35）
BLOOD           → --c-blood-*    右栏「血债」那 7 格（.blood）
CAP             → --c-cap-*      右栏容量条（.capbar）＋地图上区的容量圆点（.capdot）
TYPE / SPACE    → --f-* / --s-*  字体与间距

注意：地图和棋子**故意**不跟深浅模式。纸色地图是这张桌子的底，
跟着界面反色会变成一张黑地图，区和字全糊。所以 TILE / BOARD / INK / HOT
只有一套，两套主题共用。日志、面板、按钮才换。

旧的那套十六进制没有删，备份在 `_theme_legacy_v121.py`（同目录）。
"""

# ---------------------------------------------------------------- 阵营

SIDES = {
    'police': dict(
        zh='警方',
        bg='#0E2A47',        # 制服蓝，压暗
        bg2='#123A5E',       # 同色提亮一档（hover / 选中）
        bgDeep='#071A2C',    # 最深的底（面板、卡片）
        line='#3070B8',      # 市政蓝：边框、血条、舆论格（v1.3 由金改蓝）
        line2='#6AA0DC',     # 蓝的高光（选中描边）
        lineDim='#22456E',   # 暗蓝：禁用态、分隔线
        text='#EFD9A4',      # 亮金：压在深蓝底上的字。明度对齐黑方银灰 D5D8DD，
                             # 饱和压低 —— 深底上要「发亮」，不是「发黄」
        ink='#0A1622',       # 压在蓝底上的深字
    ),
    'mafia': dict(
        zh='黑方',
        bg='#0B0B0C',        # 不是纯黑：留一点灰，才看得出边界
        bg2='#191518',       # 提亮一档，微红
        bgDeep='#050506',
        line='#C02830',      # 血红
        line2='#F0555C',     # 高光红
        lineDim='#6B1A1E',
        text='#EFC9C6',
        ink='#140406',
        banner='#2A1214',    # 右栏「黑方的角色」那一条：只比背景深一点的红，不抢戏
    ),
    'neutral': dict(
        zh='中立',
        bg='#1A1917',
        bg2='#26241F',
        bgDeep='#0D0C0B',
        line='#9C8F76',      # 旧铜，既不属于警也不属于黑
        line2='#C6B694',
        lineDim='#57503F',
        text='#DCD3C0',
        ink='#121110',
    ),
}


def side(camp):
    """中文阵营名 → 键。角色表里写的是「警方／黑方／中立」。"""
    return {'警方': 'police', '黑方': 'mafia', '中立': 'neutral'}.get(camp, 'neutral')


# ---------------------------------------------------------------- 盘面（不受深浅模式影响）

BOARD = dict(
    paper='#EDE6D8',        # 地图纸（区与区之间的缝、区名的描边）
    paperEdge='#DCD2BE',
    sea='#C0CFD2',          # 浅灰绿的水，不抢戏
    seaLine='#AFC0C3',
    seaWave='#7E9AA1',      # 海面的波纹／海岸线：比水面深两档，一笔就分出陆与海
    seaShallow='#CFDADB',   # 近岸浅滩：沿海岸线铺的一条更亮的水
    foam='#E6ECEB',         # 拍岸的白边
    # 区外的陆地。比区暗一档、暖一档 —— 城区才是主角，四周只是「城还在往外长」。
    # 它不是空白：上面有山、田、路、铁路、村子，那是这张图的画框。
    outland='#D9CEB7',
    hillLine='#A99A7C',     # 山的全部线条：山脚线、山包轮廓、坡上晕滃
    hach='#A2937A',         # 晕滃、崖壁
    fieldPatch='#D2C6AB',   # 田块底
    fieldLine='#B3A382',    # 犁沟／葡萄行
    sand='#EFE7D0',         # 沙滩：全场最亮的一块，岸才立得起来
    rock='#A2937A',         # 礁石
    quay='#8E8168',         # 码头岸壁、防波堤
    road='#7C6E56',         # 路
    roadCase='#EDE5D3',     # 路的浅色包边（路压在暗底上要提亮一档才看得出走向）
    rail='#6F6450',         # 铁路
    town='#7E7260',         # 区外的房子、棚屋
    # 人口密度 → 区底色（浅／中／深三档，只差一点点）
    denseThin='#F6F2EA',
    denseMid='#EDE6D6',
    denseDense='#E2D9C6',
    seam='#B9AB90',         # 区界
    seamLight='#FFFFFF',
)

# 点开一个角色时，他「这一步能走到哪」的蒙版。
# 不用金色描边：金边和「选中」的金边撞在一起，分不出哪个是选中、哪个是能去。
# 用一层偏青的绿 —— 绿色在这张图里没有第二个人用，读到就是「可以」。
HOT = dict(
    fill='#4FD1B0',         # 蒙版底色（画在区的形状上，整片压一层）
    fillOp='.20',           # 蒙版不透明度：要能看见区的底色和名字，只当一层薄纱
    line='#2FA98C',         # 蒙版的边（淡，跟着形状走）
    lineOp='.55',
    # 「拿在手上的动作」那颗按钮的**文字色**。地图上用它当底色没问题，
    # 但浅色界面里当字色就偏亮（第 7 轮验收：浅色下看不清）。
    # 所以给它单独一支：深色沿用 line，浅色在 _LIGHT_EXTRA 里压暗。
    ink='#2FA98C',
)

# 血债事件／情报选区的「描边高亮」（第 17 轮）。
# 和 HOT 是两套东西，别合并：
#   HOT  ＝ 「这一步能走到哪」——**填满的一片**（蒙版压在区的形状上）
#   AIM  ＝ 「请点一个区」——**描边在呼吸**（只有边和光晕，区里什么都不盖）
# 三种用途三种颜色，靠「哪件事」记，不靠「谁在选」：
#   lime（青柠/黄绿）：打听 · 查地址 · 民众举报
#   blue（警蓝）    ：特警空降
#   --c-ink-hl（金）：别的「点地图」都走这支，留给以后
AIM = dict(
    lime='#A5C731',
    blue='#3B87D6',
)

# 名字旁边那枚「明置／暗置」小记号（第 19 轮从徽章里拆出来）。
# ★ 第 20 轮用户定的口径：**两套主题共用同一组值，不跟着深浅模式换。**
#   理由：这两枚记号说的是同一件事的两个面，换成相对色就必然有一边反掉 ——
#   旧版用 `--c-ui-textDim` 当填充，深色模式下那是一块**亮**的实心，
#   于是「暗置」看起来比「明置」更亮（用户截图里的那个反）。
#   现在钉死成绝对的一对：
#     明置 ＝ 浅底 ＋ 深字（纸）
#     暗置 ＝ 深底 ＋ 浅字（墨）
#   两套主题里读起来一样，也就不用再管「实心是亮还是暗」。
#   hover 只把**底**提亮一档，字色不动（旧版 hover 把字改成 --c-ui-text，
#   浅色模式下等于把深字改成更深的黑、再把底压掉，糊成一团）。
IDMK = dict(
    onBg='#EFE7D7',         # 明置：浅底（比纸再暖一档，压在浅色面板上也分得出）
    onInk='#241E17',        # 明置：深字
    onLine='#C6B79C',       # 明置：描边（浅色下给它一条边，否则只是一块浅色）
    onBgHover='#FBF6EA',    # 明置 hover：底再亮一档
    offBg='#2C2723',        # 暗置：深底
    offInk='#F2EBDD',       # 暗置：浅字
    offLine='#5A5147',      # 暗置：描边（深色模式下没有这条边，它就和面板糊在一起）
    offBgHover='#443D35',   # 暗置 hover：底抬一档（仍然比字暗）。第 21 轮再提一格 ——
                            # 用户实测「亮度变化不明显」，3A342C 只差 14 级，眼睛几乎看不出
)

INK = dict(
    main='#16110D',
    soft='#4A4038',
    mute='#8A7E6E',
    faint='#B8AC98',
    red='#B02A30',          # 只用于「危险 / 减分」，不是黑方阵营色
    green='#3E7A52',        # 只用于「加分 / 合法」
    amber='#B07C1E',        # 只用于「提醒 / 有待观察」
    # ── 地图上的三种金（v1.5.1 从 --c-ui-focus 独立出来）──────────────
    # 它们以前直接借 --c-ui-focus：那是**界面**的聚焦色，会跟着深浅模式换。
    # 于是「手机切深色」时，地图上被选中的建筑会换一支金 —— 地图本该只受
    # 昼夜控制。现在这三种金固定在这里，界面的 focus 再怎么变都碰不到地图。
    sel='#C9A227',          # 白天：选中建筑的**文字**金（= 原来 ui-focus 的值，观感不变）
    gold='#9A7414',         # 白天：选中建筑的**图标描边**金（暗金，压在纸底上够沉）
    hl='#EEC840',           # 夜里·非开灯档：选中建筑的**文字与图标描边**金（亮金，压暗地形上对比最高）
    vermeil='#D2950E',      # 夜里·开灯档：同上（赤金 —— 亮底上用亮金会发光、糊成一片）
)


# ---------------------------------------------------------------- 摄像头
#
# 摄像头在地图上是一个**圆形的底板 + 一枚图标**，跟建筑同一个画法 ——
# 只有一处不同：形状是圆、外描边更细。
#
# 底板配色沿用「特殊建筑」那套（上半黑 → 下半阵营色），于是三种摄像头
# 之间的关系一句话就能说完：
#
#   · 天网    → 黑 → 市政蓝：跟市政厅/警察局/监狱**完全同色**，一眼看出是官方的
#   · 普通摄像 → 黑 → 冷灰：同一个模子，但下半截不是蓝，而是「明度更高、
#               饱和度很低的冷灰」—— 它是警方自己买来装的那一颗，不是焊在
#               楼里的东西。既不会被误读成第三个阵营，也不会跟天网混在一起。
#
# 为什么不用形状区分（单环/双环）：环太细，手机上一缩就没了；底色是一整块
# 面积，缩到多小都还在。
CAM = dict(
    gray='#A8B8BB',   # 普通摄像的下半截：H≈198 / S≈18% / L≈70%

    # ── 开灯档：摄像头的小红灯（v1.5.4 集中到这里）────────────────
    # 想改红灯的颜色和亮度，只改下面三个数，然后重跑构建：
    #   led     = 灯的颜色（CSS 变量 --c-cam-led，灯芯与光晕共用）
    #   ledCore = 灯芯不透明度，按「当前夜色强度 × 这个数」算；满夜色时就是它
    #   ledGlow = 光晕不透明度，是灯芯的几倍（0.22 = 灯芯的 22%）
    # 它跟 INK.red（危险/减分那支红）**分开**：改地图的通用红不该顺手改了这颗灯。
    led="#C41420",
    ledCore=0.95,
    ledGlow=0.25,
)


# ---------------------------------------------------------------- 昼夜
#
# 夜里**不换颜色表**，只在地形上压一层蓝灰（multiply）。
# 为什么不换掉 --c-board-*：那些颜色被烤进几千个 SVG 元素里，
# 逐个变量插值重绘两秒会掉帧；一层 rect 的 opacity 走 GPU 合成，永远顺。
#
# multiply 而不是普通半透明：深墨（区名、路、栏杆）会更深、浅纸（羊皮纸）
# 会变蓝灰，而不是「蒙一层雾」。夜里该更清楚的反而更清楚。
#
# 强度由 JS 写的 opacity 决定（0…strength），这里只定色和上限。
# 位置在底图之上、棋子／建筑／物品之下 —— 夜里该暗的是地，不是人和招牌。
NIGHT = dict(
    veil='#8FA8C4',      # 夜幕：偏冷的灰蓝。乘在羊皮纸 #EDE6D8 上 ≈ #8296A9
    strength='.92',      # 夜间不透明度上限。留一点余地，浅色细节不会被压死
)


# ---------------------------------------------------------------- 地图棋子（不受深浅模式影响）
#
# 一枚棋子要回答四件事，所以每个阵营给六个值：
#   暗置（默认）：暗底 + 阵营色边框 + 亮字
#   明置（.rev）：亮底 + 阵营色边框 + 暗字   ← 另设计的一套，不是简单反色
#   描边色 ink  ：血条数字的描边（就是底色再压暗一档）
#   底色 tint   ：侧栏选项卡的底纹（带 alpha，铺在面板色上）
#
# 明置用「亮底」而不是「反色」：反色会让红方变成粉底红字，
# 亮底 + 深字才像一张被翻过来的牌 —— 灯打上去了。
TILE = dict(
    # 警方
    policeLine='#3070B8',       # 与血红同 S/L，只差色相
    policeText='#F2D888',       # 亮金（v1.3.1 由 #EFD9A4 提亮一档：压在深蓝底上更有金属感）。
                                # 和黑方银灰 D5D8DD 是同一明度层级的对称两色。
    policeInk='#04101C',        # 血条描边 = 底色再暗一档
    policeTint='#3070B840',
    policeRevText='#0B1F34',
    # 黑方
    mafiaLine='#C02830',
    mafiaText='#D5D8DD',        # 银灰，明度对齐警方的金
    mafiaInk='#000000',
    mafiaTint='#C0283040',
    mafiaRevText='#381012',
    # 中立
    neutralLine='#9C8F76',
    neutralText='#DCD3C0',
    neutralInk='#0A0908',
    neutralTint='#9C8F7640',
    neutralRevText='#2A2418',
    # ── 棋子的底：自上而下一道渐变 ──
    # 暗置 = 深底（上稍亮、下更沉，像一盏灯从头顶打下来）；
    # 明置 = 亮底（上近白、下压一档灰蓝，牌被翻过来的那种「受光」）。
    # 地图上（SVG）与右栏（HTML 圆片）用的是同一组值 —— 两处必须一模一样，
    # 否则同一个角色在图上和栏里像两个人。中性没指定，按中立色做同一路。
    policeBgTop='#163656',      # 暗置底 · 上
    policeBgBot='#041830',      # 暗置底 · 下
    policeRevBg='#F4F8FA',      # 明置底 · 上
    policeRevBgBot='#D8E8F8',   # 明置底 · 下
    mafiaBgTop='#363655',       # 暗置底 · 上
    mafiaBgBot='#0C0C10',       # 暗置底 · 下
    mafiaRevBg='#FFF8FA',       # 明置底 · 上
    mafiaRevBgBot="#FAE8EA",    # 明置底 · 下
    neutralBgTop='#2A2723',     # 暗置底 · 上（中立没指定，按中立色递推）
    neutralBgBot='#0F0E0C',     # 暗置底 · 下（中立没指定，按中立色递推）
    neutralRevTop='#EFE9DC',    # 明置底 · 上（中立没指定，按中立色递推）
    neutralRevBot='#D8CFBE',    # 明置底 · 下（中立没指定，按中立色递推）
    # 血条文字里的语义色（只有这两处用）
    hpLow='#E07A76',            # 当前血不满 / 上限被削：略淡的中红
    hpArmor='#7FC08C',          # 护甲可吸收：略淡的中绿
    # 棋子脚下的生命条（横条）。数字压在条上，条本身负责「还剩几成」这件事。
    # 轨道（＝已损失的那一截）和边框都用「同一阵营色再压到几乎发黑」，
    # 这样「槽」和「还剩的那截」一眼分得开 —— 原来两端都是灰的，分不清哪截是血。
    hpTrackPolice='#0A1725',    # 暗到发黑的蓝：警方条的槽与描边
    hpTrackMafia='#230609',     # 暗到发黑的红：黑方条的槽与描边
    hpTrackNeutral='#171412',   # 中立：墨黑
    hpTrackOp='1',
    # 安保状态的小盾牌
    shield='#FFE060',           # 亮金：全场最亮的一点，一眼扫到「这个人有人保」
    shieldInk='#3A2A05',        # 盾牌描边（压暗金，不然在纸面上发虚）
    shieldHi='#FFF8DC',         # 盾面渐变的左上：偏白的亮金（金属受光的那一角）
    shieldDark='#E0B93A',       # 盾面渐变的右下：比主色沉一档，别让底面发光
    shieldInner='#A66A1A',      # 内描边：偏红、更暗的金 —— 模拟边缘那道沟槽
    # 死亡与囚禁的覆盖标记（不再用 emoji 徽章，直接画在棋子上）
    cage='#AEB6BF',             # 铁笼：冷灰的金属色，跟两边的阵营色都不沾
    deadX='#FF4A44',            # 红叉：比血债的红更亮一档，压在暗底上才亮得起来
                                # （v1.6.1 起监狱的栏杆也用它 —— 「已淘汰」这一件事只有一种红）
    rope='#8A5A32',             # 窝点捆人的绳索：牛皮／茶色。刻意不用阵营色 ——
                                # 它不是「谁赢了」，是「他被绳子绑住了」
)


# ---------------------------------------------------------------- 界面（深 / 浅两套）

# 深色：现在的这一套。改这里要同时看下面 UI_LIGHT。
UI_DARK = dict(
    bg='#0C0B0A',           # 外壳（比地图暗，地图才亮）
    panel='#151311',        # 右栏
    panel2='#1D1A17',       # 卡片、按钮
    line='#2E2A25',         # 分隔线（右栏分区、弹窗页眉页脚）
    lineSoft='#3E3831',     # 更轻的边：按钮、输入框、卡片描边
    text='#E6DFD2',         # 主文字
    textDim='#B3A896',      # 次级文字
    textFaint='#8A7F70',    # 弱化文字
    focus='#C9A227',        # 高亮（金）
    focusInk='#1A1408',     # 高亮底上的字
    danger='#C02830',       # 危险／删除类（重开、掉血字）
    godLamp='#FF3B33',      # 上帝视角亮着的那盏灯（深色底：要亮到刺眼）
    ok='#4E8F63',           # 成功／正向（读档成功、回血字）
    # 回合条里「已经执行过」的那一项（第 2-11 轮）：划掉 + 换色。
    #   doneOn  ＝ 调试「允许超支」开着：漏下去还能再做，亮绿（深底上要跳出来）；
    #   doneOff ＝ 没开超支：真的用完了，取 text 与 panel 的中间值（预计算成实色，
    #             比 color-mix／opacity 便宜，也不用管底下是哪块面板）。
    doneOn='#63D083',
    doneOff='#79746C',
    hover='#221E19',        # 按钮 / 行 hover
    rowHover='#1A1714',     # 日志行 hover
    topA='#17140F',         # 顶栏渐变 上
    topB='#100E0C',         # 顶栏渐变 下
    mask='rgba(6,5,4,.72)', # 弹窗蒙版
    shadow='rgba(0,0,0,.6)',  # 浮层投影（弹窗、图例、横幅）
    track='#241F1B',        # 进度条轨道（支持度、血债）
    ruleBg='rgba(192,39,45,.05)',  # 日志里「规则」行的底色
    # 日志里的三个语义色（谁在哪里用：见模板 CSS「日志」一节）
    logGold='#D8A64A',      # 支持度变化  −− 原来借的是地图墨色，深色底上发闷
    logRed='#D3706F',       # 掉血、受伤    浅色底上这个亮度反而糊，所以浅色另配
    logGreen='#74A985',     # 回血、加分
    # 整行按阵营上色的日志（支持度变更、血债变动都走这一类）。
    # 深色底上就是棋子那套金／银，浅色底上必须换 —— 银灰在纸底上等于没写。
    logPartyPolice='#D8A848',
    logPartyMafia='#D5D8DD',
    # 「该黑方动了」那个提示块、右栏「黑方的角色／警方的角色」那一条。
    # 深色模式下直接用棋子的深底＋金／银字；浅色模式必须另配浅底深字，
    # 否则浅色界面里嵌着一块深色牌，看着像贴上去的。
    whoPoliceBg='#0E2A47', whoPoliceText='#D8A848',
    whoMafiaBg='#2A1214', whoMafiaText='#D5D8DD',
    # 右栏两根进度条（血债格 / 舆论容量）。深色模式沿用地图那套饱和色。
    # 血债格：**点亮**与**阈值**是两套槽，值暂时相同（v1.6.2 按用户要求拆开）——
    # 以前 3／5／7 那三格是一块亮粉底 + 深字，和其余格的暗红底 + 白字对不上，
    # 同一张表里出现两种「点亮」，读起来像两种状态。现在两套槽分开命名、
    # 先给同一组值：观感由用户自己调，改这里就够，不用再碰 CSS。
    bloodFill='#b82024', bloodFillInk='#FFFFFF',      # 普通点亮格
    bloodEvFill='#b82024', bloodEvInk='#FFFFFF',      # 阈值点亮格（3 举报／5 外援／7 戒严）
    # 阈值格的记号：**看得见，但不抢**。半透明是故意的 —— 同一条线既要压在
    # 面板上（未点亮），又要压在红底上（已点亮），只有带透明度的中性色两头都对。
    bloodMark='rgba(255,255,255,.22)',
    # 右栏容量条里「已毁」那一段。和地图上的容量点同一个意思：**涂黑**。
    capPolice='#3070B8', capMafia='#C02830', capDead='#000000',
    # 右栏角色卡片左边那条「还剩几成血」的底纹（.pick button 的 --hp-tint）。
    # 深色沿用棋子那套饱和色 —— 用户确认这个刚好。浅色另配一套更亮的，
    # 否则原始阵营色压在米色卡上会显成一块脏印子。
    hpTintPolice='#3070B840', hpTintMafia='#C0283040', hpTintNeutral='#9C8F7640',
)

# 浅色：纸感。地图本来就是纸色，所以外壳选比地图略暗的暖灰，
# 这样地图仍然是最亮的一块，视线不会被面板抢走。
UI_LIGHT = dict(
    bg='#E7E0D2',           # 外壳（比地图纸略暗一档）
    panel='#F5F0E6',        # 右栏／弹窗底
    panel2='#EDE5D7',       # 卡片、按钮、选中态底
    line='#D3C8B6',         # 分隔线
    lineSoft='#BFB29C',     # 更轻的边
    text='#1E1913',         # 主文字
    textDim='#4E443A',      # 次级文字（日志正文、说明）
    textFaint='#7C7061',    # 弱化文字（刻度、单位、脚注）
    focus='#9A7414',        # 高亮金（选中、可点）—— 比深色那套压深，纸底上才抓手
    focusInk='#FFF8E7',     # 高亮底上的字
    danger='#A8242A',       # 危险／删除
    godLamp='#B0121A',      # 上帝视角那盏灯（浅色底：亮红发飘，压深一档）
    ok='#2F6B45',           # 成功／正向
    # 回合条「已执行」的两档（第 2-11 轮）：浅底上绿要压深才看得出来；
    # 「淡」取 text 与 panel 的中间值（预计算实色，不靠半透明）。
    doneOn='#1F7F45',
    doneOff='#88827A',
    hover='#E3DACA',        # 按钮 / 行 hover
    rowHover='#E2D9C8',     # 日志行 hover
    topA='#F7F2E7',         # 顶栏渐变 上
    topB='#EFE7D9',         # 顶栏渐变 下
    mask='rgba(40,34,26,.42)',   # 弹窗蒙版（浅底上用暖灰，不用纯黑）
    shadow='rgba(70,60,46,.28)', # 浮层投影
    track='#D6CBB8',        # 进度条轨道（支持度、血债）
    ruleBg='rgba(168,36,42,.06)',
    # 浅色底上，同一批「金／红／绿」必须压深两档才读得清 —— 不是把深色那套调透明度
    logGold='#8A5C0E',      # 支持度变化：暗金，纸底上清楚
    logRed='#A32C29',       # 掉血：暗砖红
    logGreen='#2C6B45',     # 回血
    logPartyPolice='#8A5A0C',   # 暗金：纸底上还认得出是「警方那一行」
    logPartyMafia='#3D4249',    # 石板灰：替代深色模式下的银灰
    # 浅底深字：整条提示不再是「一块深色牌贴在浅色界面上」
    whoPoliceBg='#D7E3F3', whoPoliceText='#12406C',
    whoMafiaBg='#F3DADB', whoMafiaText='#7B1B20',
    # 两根进度条整体提亮一档：浅底上原来的暗红／墨黑像两块脏印子
    bloodFill='#b82024', bloodFillInk='#FFFFFF',
    bloodEvFill='#b82024', bloodEvInk='#FFFFFF',
    bloodMark='rgba(0,0,0,.17)',
    capPolice='#4E88CC', capMafia='#D0464C', capDead='#000000',
    hpTintPolice='#7FB2E85C', hpTintMafia='#E58A8D5C', hpTintNeutral='#B9AC9355',
)


# ---------------------------------------------------------------- 语义量

# 警方支持度：负=偏黑，正=偏警方，0=判警方胜（规则 §10.1）
METER = dict(
    negLine='#C02830',      # 偏黑
    posLine='#3070B8',      # 偏警方（v1.3 由金改蓝，与棋子边框同源）
    zero='#E6DFD2',         # 零位的刻线
    track='#241F1B',
)

# 血债 0–7，越往上越危险（黑方视角：3 是甜点，7 是灾难）
BLOOD = dict(
    low='#C02830',
    peak='#F0555C',
    high='#7A2B2F',
    track='#241F1B',
)

# 容量（舆论格）：空 / 满 / 被演讲占 / 被恐吓占
CAP = dict(
    empty='#3A342C',
    police='#3070B8',       # v1.3：由金改蓝
    mafia='#C02830',
    # 被炸毁的舆论容量（v1.6.4）：**涂黑**，不是不画。
    # 以前这里是一颗「比空还暗」的色，可代码同时把它从格数里减掉了 ——
    # 于是「报社被炸掉一格」在图上等于凭空少一颗，谁也读不出来。
    dead='#000000',
    # 黑点外面那一圈极细的灰：纯粹为了「夜色里也看得见这里有一颗」。
    # 深色地图本身就是深蓝黑，一颗纯黑圆点会和背景糊在一起；
    # 有了这道边，它读起来是**一个洞**，正是我们要的意思。
    deadRim='#A2968A',
    # 打在黑格上的**红细叉**（v1.6.10 · Q13）：涂黑只说「没了」，
    # 红叉才说「是被打掉的」。够亮以压过纯黑，又够细（1.2–1.5px）不抢眼。
    # 不用纯红：纯红在深色底上会发光，读起来像「正在发生」而不是「已经发生」。
    deadX='#E0474D',
)


# 经手物品的「抽屉」（2026-12-08 第 4 轮，按用户的 P 图定稿）。
# 它画在**地图上**，但**面板本身跟深浅主题走**（第 5 轮用户要求）：
#   · 外框／标题栏 ＝ 加深一档的阵营色（用户指定 #224499 / #A01820），两套主题共用 ——
#     它长在棋子和地块旁边，换色会跟地图打架；
#   · 面板底、物品行底、物品名字、右侧那串说明 ＝ 两套。
#     浅色那套是「纸」，深色那套是「压暗的纸」—— 不跟的话，深色界面里摊开一张
#     亮白纸，比地图还刺眼。
#   · 标题栏上的字两套都是白的（用户："物品持有者的标题的文字颜色依然使用目前的浅色"）。
# `_LIGHT_EXTRA` 里的同名变量会在浅色模式下覆盖（见 css_vars）。
PK = dict(
    framePolice='#224499',      # 用户指定
    frameMafia='#A01820',       # 用户指定
    frameNeutral='#4A4A52',     # 中立兜底：不属于任何一方，就压成灰蓝
    ink='#FFFFFF',              # 标题栏上的字（两套都是白）
    # ── 下面这些是「深色」那一套（:root 默认），浅色在 _LIGHT_PK 里覆盖 ──
    body='#1B1815',             # 面板底：比右栏暗一档，摊在地图上才不像一块浮起来的白纸
    item='#282420',             # 常规物品的行底
    itemIllegal='#3A2120',      # 非法物品的行底：暗处的一点红
    name='#EDE6DA',             # 常规物品的名字
    nameIllegal='#F09A92',      # 非法物品的名字（深底上要提亮才读得清）
    meta='#9C8E7C',             # 右侧那串「一次性 · 非法 1」
    rowLine='#3A342E',          # 行底的一圈极淡描边
    # 选中时的红：**和金色明度相仿、饱和度更高**（用户第 5 轮的原话）。
    # 金色是主题里的 --c-ui-focus（深色 #C9A227 / 浅色 #9A7414），
    # 这两个红按同一个 L 算出来：深色 L≈47%、浅色 L≈34%，S 都拉到 85–90%。
    selRed='#D8231B',           # 深色模式的「选中红」；浅色在 _LIGHT_EXTRA 里覆盖
    # ── 递交去向的记号（棋子旁边那个「→」圆片）的描边与箭头色 ──
    # 2026-12-09 第 6 轮：深色模式下要「学棋子暗置那一套」——
    #   外框 ＝ 棋子外框的阵营色（--c-tile-*-Line）
    #   箭头 ＝ 棋子文字的浅色（--c-tile-*-Text）
    #   填充保持不变（还是面板底，深色下就是那块近黑）
    # 浅色模式按用户的话「保持现状」，即描边和箭头都还是加深的阵营色，
    # 所以在 _LIGHT_EXTRA 里把这两个值覆盖回 #224499 / #A01820。
    dstPoliceLine='var(--c-tile-policeLine)',
    dstPoliceText='var(--c-tile-policeText)',
    dstMafiaLine='var(--c-tile-mafiaLine)',
    dstMafiaText='var(--c-tile-mafiaText)',
)


# 「指出一下」的闪烁色（2026-12-08 第 4 轮）。
# 用户的要求：**和阵营色同色相、同饱和度，只把明度推到更极端的一头** ——
# 白天（地图是米白的）压深，夜里（地图被压暗）提亮。
# 以前用的是一束近白色的金光，在米色地图上几乎看不出来（实测 P0-4 的原话：
# 「的确闪了两下，但颜色太不明显了」）。
FLASH = dict(
    policeDay='#14406F',
    policeNight='#9CCBFF',
    mafiaDay='#7A1116',
    mafiaNight='#FF8A90',
    neutralDay='#3A342C',
    neutralNight='#D6CCB8',
)

# ---------------------------------------------------------------- 字号与间距

TYPE = dict(
    ui='14px',
    uiSm='12.5px',
    uiLg='16px',
    num='19px',
    numSm='14px',
    # 等宽：日志、存档全文、代码块。JetBrains Mono 领头 —— 它的 0/O、1/l/I
    # 分得干净，行高也稳；没装就退到系统里的等宽，最后兜底 monospace。
    mono=("'JetBrains Mono','Cascadia Mono','SF Mono',ui-monospace,"
          "Consolas,'Noto Sans Mono',monospace"),
    # 无衬线：Roboto 领头，中文落到 HarmonyOS Sans SC。
    # 衬线：Source Serif 4 领头 —— 它就是思源宋体（Source Han Serif）的拉丁部分同源设计，
    #       骨架、重心、字怀都跟宋体对得上；而且是可变字重（200–900），
    #       默认等高（lining）＋支持等宽（tabular），表格里的数字不会跳。
    # 两处都从这里出：裁判器（_play_template.html）与城市区划图（_template.html）。
    sans=("'Roboto','HarmonyOS Sans SC','Microsoft YaHei','PingFang SC',"
          "'Noto Sans SC',-apple-system,system-ui,sans-serif"),
    serif=("'Source Serif 4','Source Serif Pro','思源宋体 CN','Noto Serif CN',"
           "'Source Han Serif CN','Songti SC','SimSun',serif"),
)

SPACE = dict(xs='2px', sm='4px', md='8px', lg='12px', xl='18px')


# ================================================================ 导出

def _flat(d, prefix):
    """嵌套 dict → {'--c-police-bg': '#0E2A47', ...}"""
    out = {}
    for k, v in d.items():
        name = f'{prefix}{k}'
        if isinstance(v, dict):
            out.update(_flat(v, name + '-'))
        elif isinstance(v, (str, int, float)):
            out[name] = str(v)
    return out


# 界面里「跟着深浅模式换」的键。其余（阵营色、地图、棋子）两套共用。
_UI_KEYS = ['bg', 'panel', 'panel2', 'line', 'lineSoft', 'text', 'textDim', 'textFaint',
            'focus', 'focusInk', 'danger', 'ok', 'doneOn', 'doneOff', 'hover', 'rowHover', 'godLamp',
            'topA', 'topB', 'mask', 'shadow', 'track', 'ruleBg',
            'logGold', 'logRed', 'logGreen', 'logPartyPolice', 'logPartyMafia',
            'whoPoliceBg', 'whoPoliceText', 'whoMafiaBg', 'whoMafiaText',
            'bloodFill', 'bloodFillInk', 'bloodEvFill', 'bloodEvInk', 'bloodMark',
            'capPolice', 'capMafia', 'capDead',
            'hpTintPolice', 'hpTintMafia', 'hpTintNeutral']

# 这些语义色在浅色模式下要换（它们画在界面上，不是地图上）
_LIGHT_EXTRA = {
    '--c-meter-zero': '#3A3226',
    '--c-blood-track': '#D6CBB8',
    # 抽屉（经手物品）的浅色那套：面板底／行底／名字／说明／描边 ＋ 选中时的红
    '--c-pk-body': '#F7F1E9',
    '--c-pk-item': '#EDE7DD',
    '--c-pk-itemIllegal': '#F6DDDB',
    '--c-pk-name': '#2B2218',
    '--c-pk-nameIllegal': '#8C1D1D',
    '--c-pk-meta': '#7C6E5C',
    '--c-pk-rowLine': '#E2D8C9',
    # 浅色下「拿在手上的动作」那颗按钮的文字要压暗一档：青绿当底色好看，
    # 当字色放在米白纸上偏亮（第 7 轮验收原话「略微看不清」）。
    '--c-hot-ink': '#1C7A64',
    '--c-pk-selRed': '#B02418',
    # 递交去向的记号：浅色下不学棋子（地图不换色），仍然是加深的阵营色
    '--c-pk-dstPoliceLine': '#224499',
    '--c-pk-dstPoliceText': '#224499',
    '--c-pk-dstMafiaLine': '#A01820',
    '--c-pk-dstMafiaText': '#A01820',
}


def _block(sel, d, indent='  '):
    return [f'{sel}{{'] + [f'{indent}--{k}: {v};' for k, v in d.items()] + ['}']


def css_vars():
    """返回全部 CSS 变量。
       ① :root            深色（默认，也是「强制深色」用的那一套）
       ② :root[data-theme="light"]   强制浅色
       ③ @media (prefers-color-scheme: light) + [data-theme="auto"]  跟随系统
    """
    flat = {}
    for k, v in SIDES.items():
        flat.update(_flat(v, f'c-{k}-'))
    flat.update(_flat(BOARD, 'c-board-'))
    flat.update(_flat(HOT, 'c-hot-'))
    flat.update(_flat(AIM, 'c-aim-'))
    flat.update(_flat(IDMK, 'c-idmk-'))
    flat.update(_flat(INK, 'c-ink-'))
    flat.update(_flat(CAM, 'c-cam-'))   # 摄像头小红灯：--c-cam-led
    flat.update(_flat(NIGHT, 'c-night-'))
    flat.update(_flat(UI_DARK, 'c-ui-'))
    flat.update(_flat(METER, 'c-meter-'))
    flat.update(_flat(BLOOD, 'c-blood-'))
    flat.update(_flat(CAP, 'c-cap-'))
    flat.update(_flat(PK, 'c-pk-'))
    flat.update(_flat(FLASH, 'c-flash-'))
    flat.update(_flat(TILE, 'c-tile-'))
    flat.update(_flat(TYPE, 'f-'))
    flat.update(_flat(SPACE, 's-'))

    light = {f'--c-ui-{k}': UI_LIGHT[k] for k in _UI_KEYS}
    light.update(_LIGHT_EXTRA)

    lines = [
        '/* ═══════════════════════════════════════════════════════════════',
        '   配色变量 · 全部由 _构建/_theme.py 生成，不要在这里手改（会被覆盖）。',
        '   要改颜色 → 改 _theme.py 里的 UI_DARK / UI_LIGHT / SIDES / TILE → 重跑构建。',
        '',
        '   下面是「深色」，同时是「强制深色」用的那一套。',
        '   浅色在下面第二块（:root[data-theme="light"]）和第三块（跟随系统）里。',
        '   ═══════════════════════════════════════════════════════════════ */',
        ':root{']
    for k in sorted(flat):
        lines.append(f'  --{k}: {flat[k]};')
    lines.append('}')

    lines.append('')
    lines.append('/* 浅色 · 强制（顶栏切到「浅」时） */')
    lines.append(':root[data-theme="light"]{')
    for k in sorted(light):
        lines.append(f'  {k}: {light[k]};')
    lines.append('}')

    lines.append('')
    lines.append('/* 浅色 · 跟随系统（顶栏为「自动」且系统是浅色时） */')
    lines.append('@media (prefers-color-scheme: light){')
    lines.append('  :root[data-theme="auto"]{')
    for k in sorted(light):
        lines.append(f'    {k}: {light[k]};')
    lines.append('  }')
    lines.append('}')
    return '\n'.join(lines)


def annotations():
    """把自己的行尾注释读回来：路径 → 注释，例如 UI_DARK.bg / SIDES.police.line。

    调参台拿这些注释当说明文字。好处是「说明」和「代码」永远同步 ——
    不会出现注释写「外壳」、实际那一条早被改成别的用途。
    """
    import re as _re, io as _io, os as _os
    src = _io.open(_os.path.abspath(__file__), encoding='utf-8').read()
    stack = []          # [(缩进, 名字)]：一路记录「现在在哪个 dict 里」
    out = {}
    for line in src.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        indent = len(line) - len(line.lstrip())
        # 出了这个缩进，就说明上一个 dict 结束了
        while stack and indent <= stack[-1][0]:
            stack.pop()
        m_open = _re.match(r"\s*'?([A-Za-z_][A-Za-z0-9_]*)'?\s*[:=]\s*(?:dict\(|\{\s*$)", line)
        if m_open:
            stack.append((indent, m_open.group(1)))
            continue
        m_key = _re.match(r"\s*'?([A-Za-z_][A-Za-z0-9_]*)'?\s*[:=]\s*'[^']*',?(?:\s*#\s*(.*))?$", line)
        if m_key and m_key.group(2) and stack:
            path = '.'.join([n for _, n in stack] + [m_key.group(1)])
            out[path] = m_key.group(2).strip()
    return out


def js_theme():
    """给 JS 用的同一份常量（避免 JS 里再抄一遍十六进制）。"""
    import json
    return json.dumps(
        dict(sides=SIDES, board=BOARD, ink=INK, hot=HOT, night=NIGHT, cam=CAM,
             ui=UI_DARK, uiLight=UI_LIGHT,
             meter=METER, blood=BLOOD, cap=CAP, tile=TILE, type=TYPE, space=SPACE,
             notes=annotations()),
        ensure_ascii=False, indent=None, separators=(',', ':'))


if __name__ == '__main__':
    print(css_vars())
