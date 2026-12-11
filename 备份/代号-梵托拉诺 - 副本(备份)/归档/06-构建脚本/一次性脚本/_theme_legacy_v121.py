# -*- coding: utf-8 -*-
"""
【备份】梵托拉诺 · 旧配色（v1.2.1，2026-12-01 之前的那一套）

这个文件**不参与构建**，只是留档。
v1.3.0 把配色改成「警方=深蓝底+蓝线+金字 / 棋子明暗两套 / UI 深浅双模式」，
按用户要求：旧样式从 HTML 里删掉，但在这里留一份，先别彻底丢。

想退回去怎么办
--------------
把下面 SIDES_OLD / TILE_OLD / UI_OLD 里对应的值抄回 `_theme.py` 同名条目，
再重跑 `python _构建/_play_build.py`。注意 v1.3 的模板已经用到新变量名
（policeRevBg、policeInk、policeTint、hpLow、hpArmor、hover、topA 等），
所以只抄 SIDES 不够，模板也要一起退。**只当参考用，别指望一键回滚。**
"""

# ---------------------------------------------------------------- 阵营（旧）
SIDES_OLD = {
    'police': dict(
        zh='警方',
        bg='#0E2A47',
        bg2='#123A5E',
        bgDeep='#071A2C',
        line='#D8A748',      # ← 旧：金线
        line2='#F0CD84',
        lineDim='#7C5F28',
        text='#F2E2BE',      # ← 旧：金偏白的字
        ink='#0A1622',
    ),
    'mafia': dict(
        zh='黑方',
        bg='#0B0B0C', bg2='#191518', bgDeep='#050506',
        line='#C0272D', line2='#F0555C', lineDim='#6B1A1E',
        text='#EFC9C6', ink='#140406',
    ),
    'neutral': dict(
        zh='中立',
        bg='#1A1917', bg2='#26241F', bgDeep='#0D0C0B',
        line='#9C8F76', line2='#C6B694', lineDim='#57503F',
        text='#DCD3C0', ink='#121110',
    ),
}

# ---------------------------------------------------------------- 地图棋子（旧）
# 旧版只有四个值：没有明置配色、没有描边色、没有侧栏底纹。
# 明置的棋子当时和暗置长得一模一样（这就是用户提的那个问题）。
TILE_OLD = dict(
    policeLine='#2F6FB5',
    policeText='#F2E2BE',    # ← 旧：淡到近白，看上去「单薄」
    mafiaLine='#C0272D',
    mafiaText='#D5D8DD',
)

# ---------------------------------------------------------------- 界面（旧，只有深色）
UI_OLD = dict(
    bg='#0C0B0A',
    panel='#151311',
    panel2='#1D1A17',
    line='#2E2A25',
    lineSoft='#3E3831',
    text='#E6DFD2',
    textDim='#B3A896',
    textFaint='#8A7F70',
    focus='#C9A227',
    danger='#C0272D',
    ok='#4E8F63',
)

# 旧版散落在 CSS 里、没有收进变量的硬编码色（v1.3 已全部收进 UI_* 字典）
UI_HARDCODED_OLD = {
    '顶栏渐变': 'linear-gradient(180deg,#17140F,#100E0C)',
    '按钮 hover': '#221E19',
    '日志行 hover': 'rgba(255,255,255,.022)',
    '日志表头右注': '#4A4239',
    '弹窗蒙版': 'rgba(6,5,4,.72)',
    '弹窗阴影': 'rgba(0,0,0,.6)',
    '主动作按钮 hover 字': '#1A1408',
}

# 旧版语义色
SEMANTIC_OLD = {
    'meter.posLine': '#D8A748',   # ← 支持度正值原来是金色，现为蓝
    'cap.police': '#D8A748',      # ← 舆论格被警方占原来是金色，现为蓝
    'meter.zero': '#E6DFD2',
    'blood.track': '#241F1B',
}
