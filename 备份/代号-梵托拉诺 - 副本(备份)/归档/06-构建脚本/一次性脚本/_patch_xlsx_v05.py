# -*- coding: utf-8 -*-
"""数据表 v0.4 -> v0.5
① 新增通用动作「携带」（押送并入其中）
② 恐吓改为两档（1 格 −2 / 2 格 −3）
③ 说明页口径更新（血债、全灭、点数）
"""
import os, math
from openpyxl import load_workbook
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v0.4.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v0.5.xlsx')

wb = load_workbook(SRC)

HEAD_FILL = PatternFill('solid', fgColor='FF2F3437')
GRP_FILL = PatternFill('solid', fgColor='FFEDE7D6')
ALT_FILL = PatternFill('solid', fgColor='FFF7F5EF')
thin = Side(style='thin', color='FFD9D9D9')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)


def find(sheet, name):
    ws = wb[sheet]
    for r in range(4, ws.max_row + 1):
        if ws.cell(row=r, column=1).value == name:
            return ws, r
    raise KeyError(name)


# ---------------- ① 新增「携带」 ----------------
ws, r_jy = find('动作', '救援')
INS = r_jy + 1
ws.insert_rows(INS)
CARRY = ('携带', '通用', '任何角色', '同区一个**盟友**，或一个**失能**的敌人',
         '把目标带在身上（担架／铐走／塞进后座都算）。目标进入**被携带**：不能行动、不能移动、随你移动。',
         '须同区。一个角色同时只携带一个。携带者**不能疾行**；可以随时**免费放下**（放在当前区）。'
         '被携带的盟友（带上来前未失能）可在自己回合开始时免费脱离。',
         '这是唯一的「让两个角色共享移动」的动作。押送＝携带一个被制伏的敌人。'
         '被携带者继承携带者的明暗与被监视状态。')
WIDTHS_A = [10, 8, 20, 26, 52, 44, 34]
for j, v in enumerate(CARRY, 1):
    c = ws.cell(row=INS, column=j, value=v)
    c.font = Font(name='HarmonyOS Sans SC', size=10)
    c.border = BOX
    c.alignment = Alignment(vertical='top', wrap_text=True,
                            horizontal='center' if j in (1, 2) else 'left')
    c.fill = GRP_FILL if j == 2 else PatternFill(fill_type=None)

# 重排斑马纹 + 行高（整表）
for r in range(4, ws.max_row + 1):
    idx = r - 4
    for j in range(1, 8):
        c = ws.cell(row=r, column=j)
        c.border = BOX
        if j == 2:
            c.fill = GRP_FILL
        else:
            c.fill = ALT_FILL if idx % 2 == 1 else PatternFill(fill_type=None)
    lines = 1
    for j, w in enumerate(WIDTHS_A, 1):
        v = ws.cell(row=r, column=j).value
        if v is None:
            continue
        lines = max(lines, math.ceil(len(str(v)) / max(5, int(w / 2.1))))
    ws.row_dimensions[r].height = min(160, max(28, lines * 16 + 8))

# 表头说明：押送已不是「规则」
ws['A2'].value = ('这里只放「动作」——即一次激活里那三件事中的第一件（或附赠动作）。'
                  '移动、囚禁、明置/暗置这些不是动作的东西，留在《规则骨架》与《规则书》里。'
                  '**押送已于 v0.5 并入通用动作「携带」。**')

# ---------------- ② 恐吓改两档 ----------------
ws, r = find('动作', '恐吓')
ws.cell(row=r, column=5).value = (
    '两档，使用时任选：**轻喊**＝耗 **1 格**、游码 **−2**；**重喊**＝耗 **2 格**、游码 **−3**。'
    '两种都**明置本区所有黑方角色**（含自己）。')
ws.cell(row=r, column=6).value = (
    '轻喊须本区容量 **≥1**；重喊须 **≥2**（只剩 1 格时只能轻喊）。')
ws.cell(row=r, column=7).value = (
    '只明置黑方自己人，不明置警方——恐吓是「让你看见我」，不是探照灯。'
    '两档的存在理由：容量是双方抢的东西，黑方要自己决定「喊得响」还是「喊得多」。'
    '1 格区（墓园·烟囱区·河湾·货场）只能轻喊。')
ws.row_dimensions[r].height = 120

# ---------------- ③ 说明页 ----------------
ws2 = wb['说明']
ws2['A2'].value = ('v0.5  |  2026-11-29 15:05 (北京时间)  |  取代 v0.4；本轮改：新增通用动作「携带」'
                   '（押送并入）· 恐吓两档（1 格 −2 / 2 格 −3）· 血债回到「只计死亡」· 全灭排除昏迷与震慑'
                   '· 构筑 8 点 → 10 点 · 囚禁 +3')

for r in range(1, ws2.max_row + 1):
    a = ws2.cell(row=r, column=1).value
    if not a:
        continue
    a = str(a); b = ws2.cell(row=r, column=2)
    if '昏迷倒计时' in a:
        b.value = ('单纯昏迷（被「低致命」打到 0）在自己的回合开始递减，3 格走完回 1 点血。'
                   '「昏迷＋濒死」（被「中致命」打到 0）不数这条表——他不会自己醒，必须急救、回血或处决。'
                   '**全灭判定不认「单纯昏迷」，但认「昏迷＋濒死」**：前者会自己站起来，后者不会。')
    elif '血债口径' in a:
        b.value = ('只统计黑方的暴力，且**只在「死亡」时计**：击杀兵 +1、击杀特 +2、对王每点伤害 +1、炸建筑 +2。'
                   '**打晕 / 制伏 / 囚禁不计血债。**'
                   '理由是记忆成本：死人是永久的，不存在「这个人已经计过没有」的账；'
                   '而若失能也计，玩家就得记谁触发过，还会导出「让已被打晕过的人再去扛子弹」这种病态选择。')

wb.save(DST)
print('saved', DST)
