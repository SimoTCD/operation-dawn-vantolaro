# -*- coding: utf-8 -*-
"""数据表 v0.5.1 -> v0.6：落地 2026-11-29 晚的十一条指令。"""
import os, math, shutil
from openpyxl import load_workbook
from copy import copy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '归档', '数据表-梵托拉诺-v0.5.1.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v0.6.xlsx')
shutil.copy(SRC, DST)
wb = load_workbook(DST)


def setc(ws, addr, val):
    ws[addr].value = val


# ============ 1. 角色页：市长 7 → 8 血 ============
ws = wb['角色']
for r in range(4, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '市长':
        old = ws.cell(row=r, column=5).value
        assert str(old).strip() == '7', repr(old)
        ws.cell(row=r, column=5).value = 8
        print('市长生命 7 -> 8')

# ============ 2. 动作页 ============
ws = wb['动作']
rows = {}
for r in range(4, ws.max_row + 1):
    v = ws.cell(row=r, column=1).value
    if v:
        rows[v] = r

# 2.1 攻击：补刀 + 对失能目标天然暗袭
r = rows['攻击']
ws.cell(row=r, column=5).value = (
    '选定一件武器（不选＝近身攻击），按该武器造成伤害与致命性。'
    '**若目标已昏迷（含濒死）或生命为 0，则本次攻击只要造成任何实际伤害，'
    '目标立即死亡，不论这次攻击的致命性是什么。**'
)
ws.cell(row=r, column=6).value = (
    '目标须为「明置」或「被己方监视」；须在武器射程内（默认同区）。'
    '**对已失能的目标发动攻击时，这次攻击天然具有「暗袭」。**'
)
ws.cell(row=r, column=7).value = (
    '武器只提供伤害、致命性与特殊效果；攻击动作本身人人都有。'
    '**「补刀」不需要专用动作**——近身 1 点伤害就够杀死一个 0 血或昏迷的人，'
    '所以「处决」这个动作已在 v0.6 删除，功能并入攻击。'
)

# 2.2 删除「处决」
r = rows['处决']
ws.delete_rows(r, 1)
print('删除「处决」动作')

# 重新取行号
rows = {}
for r in range(4, ws.max_row + 1):
    v = ws.cell(row=r, column=1).value
    if v:
        rows[v] = r

# 2.3 携带：两条新规则
r = rows['携带']
ws.cell(row=r, column=5).value = (
    '把目标带在身上（担架／铐走／塞进后座都算）。目标进入**被携带**：'
    '不能行动、不能移动、随你移动。'
    '**一旦携带者陷入失能（昏迷／震慑／被制伏／死亡），被携带者立刻自动从携带者身上下来，'
    '留在携带者当时所在的区。**'
)
ws.cell(row=r, column=6).value = (
    '须同区。一个角色同时只携带一个。携带者**不能疾行**；可以随时**免费放下**（放在当前区）。'
    '被携带的盟友（带上来前未失能）可在自己回合开始时免费脱离。'
    '**若携带者与被携带者属于同一阵营，被携带者不能被敌方角色制伏**'
    '（刑警扛着巡警时，绑匪不能直接铐走那个巡警）。'
)
ws.cell(row=r, column=7).value = (
    '这是唯一的「让两个角色共享移动」的动作。押送＝携带一个被制伏的敌人。'
    '被携带者继承携带者的明暗与被监视状态。'
    '**被携带者本身仍可被制伏**（制伏不解除携带关系，只是多铐一层）。'
)

# 2.4 制伏：被携带者也可被制伏
r = rows['制伏']
ws.cell(row=r, column=6).value = (
    '使用道具；目标须可被选择。**被携带的角色同样可以被制伏——制伏不解除携带关系**，'
    '他只是多了一层「被铐着」，离开携带者之后仍然铐着。'
    '**唯一的例外：携带者与被携带者同阵营时，被携带者不能被敌方制伏。**'
)
ws.cell(row=r, column=7).value = (
    '制伏者与被制伏者都明置。'
    '**制伏不让他离开携带者**——位置仍随携带者移动，只是多一项「被制伏」状态。'
)

# 2.5 恐吓：同一区一局一次
r = rows['恐吓']
ws.cell(row=r, column=6).value = (
    '轻喊须本区容量 **≥1**；重喊须 **≥2**（只剩 1 格时只能轻喊）。'
    '**同一个区，一局之内最多被恐吓 1 次**——喊过就哑了，民众被吓过一次就麻木。'
)
ws.cell(row=r, column=7).value = (
    '只明置黑方自己人，不明置警方——恐吓是「让你看见我」，不是探照灯。'
    '两档的存在理由：容量决定「能喊多响」。'
    '**每区一次**这条把黑方的恐吓上限锁在 12 次（8 个 ≥2 格区重喊 ＋ 4 个 1 格区轻喊）＝−32，'
    '而警方真实上限 +25 左右——这是 2026-11-29 第 3 轮推演算出来的平衡点。'
)

# 2.6 避难：不能被攻击（代替不能被处决）
r = rows['避难']
ws.cell(row=r, column=5).value = '本区内处于**失能**状态的敌人**不能被攻击**。'
ws.cell(row=r, column=7).value = (
    '想杀，得先把人拖出教堂，或者等他自己站起来。'
    '**它挡的是「补刀」，不是「打斗」**——一个还站着的人在这里照样会被打。'
)

# 2.7 重算行高
WIDTHS = [10, 8, 20, 26, 52, 44, 34]
for r in range(4, ws.max_row + 1):
    lines = 1
    for j in range(7):
        v = ws.cell(row=r, column=j + 1).value
        if v is None:
            continue
        per = max(5, int(WIDTHS[j] / 2.1))
        lines = max(lines, math.ceil(len(str(v)) / per))
    ws.row_dimensions[r].height = min(160, max(26, lines * 16 + 8))

# 表头下方的说明行同步
ws.cell(row=2, column=1).value = (
    '这里只放「动作」——即一次激活里那三件事中的第一件（或附赠动作）。'
    '移动、囚禁、明置/暗置这些不是动作的东西，留在《规则骨架》与《规则书》里。'
    '**押送已于 v0.5 并入通用动作「携带」；「处决」已于 v0.6 并入「攻击」（补刀）。**'
    '**通用动作只剩 7 个**：攻击·监视·反侦察·潜藏·疾行·救援·携带。'
)

# ============ 3. 建筑页 ============
ws = wb['建筑']
brow = {}
for r in range(4, ws.max_row + 1):
    v = ws.cell(row=r, column=1).value
    if v:
        brow[v] = r

# 3.1 市政厅：易读性重写 + 监控网
r = brow['市政厅']
ws.cell(row=r, column=5).value = (
    '市长开局在此。**「不能被监视」只意味着别人没法瞄准他——他照样可以被打。**'
    '他开局就是明置的，任何人只要和他同区，都能直接对他开枪或近身攻击。'
    '**针对市长的攻击伤害 −1**，且警方会立即得知攻击者所在的区（随行安保）。'
    '**内建不可破坏的监控网：本区发生的任何攻击，攻击者立即明置，暗袭无效。**'
)
ws.cell(row=r, column=8).value = (
    '三条都是「反狙击、反偷袭」，不是「免打」：'
    '① 不能监视 → 4 伤无视防弹的狙击打不到；'
    '② 伤害 −1 → 在市政厅里杀他要多打一两枪；'
    '③ 监控网 → 暗袭在这里失效，谁敢动手谁露脸。'
    '**所以市长躲在市政厅是安全的，但一旦出门，这三条全部消失。**'
)

# 3.2 警察局
r = brow['警察局']
ws.cell(row=r, column=5).value = (
    '警方驻地。**囚禁地**：被制伏的黑方角色可被押到这里，黑方可救援。'
    '**内建不可破坏的监控网：本区发生的任何攻击，攻击者立即明置，暗袭无效。**'
)
ws.cell(row=r, column=8).value = '与监狱的区别：这里是临时的，能救。监控网让「摸进来劫狱」必须公开动手。'

# 3.3 监狱
r = brow['监狱']
ws.cell(row=r, column=5).value = (
    '**永久囚禁地**。黑方角色被囚禁在此 → **永久移出游戏**（不是死亡，虽然效果类似）。'
    '教父被囚禁在此 → **警方立即胜**。不可救援。'
    '**已经移出游戏的角色不能被任何动作选为目标**（不能攻击、不能携带、不能救援、不能被处决）。'
    '**内建不可破坏的监控网：本区发生的任何攻击，攻击者立即明置，暗袭无效。**'
)

# 3.4 教堂：避难措辞同步
r = brow['教堂']
ws.cell(row=r, column=5).value = (
    '**避难**：本区内处于**失能**状态的敌人**不能被攻击**。被动生效，不占动作。'
)
ws.cell(row=r, column=8).value = '想杀，得先把人拖出教堂。替代方案：告解（解除震慑）／布道（宣讲 +1）。'

# 3.5 行高重算
W2 = [12, 12, 6, 18, 62, 10, 14, 40]
for r in range(4, ws.max_row + 1):
    lines = 1
    for j in range(8):
        v = ws.cell(row=r, column=j + 1).value
        if v is None:
            continue
        if isinstance(v, str) and v in ('是', '否', '不能', '能'):
            continue
        per = max(4, int(W2[j] / 2.1))
        lines = max(lines, math.ceil(len(str(v)) / per))
    ws.row_dimensions[r].height = min(160, max(26, lines * 16 + 8))

# ============ 4. 关键词 ============
ws = wb['关键词']
for r in range(4, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '暗袭':
        ws.cell(row=r, column=6).value = (
            '① 只隐藏「谁干的」，不隐藏尸体：死者的阵营立刻知道有人死了。'
            '② **对已失能的目标发动攻击，天然具有暗袭**（他没反抗、没喊叫，你只是走过去补一刀）。'
            '③ **在特殊建筑（市政厅／警察局／监狱）里暗袭无效**——那里有不可破坏的监控网。'
            '④ 与「潜藏」不同：暗袭是这次攻击不留名，潜藏是之后不被看见。'
        )

# ============ 5. 说明页 ============
ws = wb['说明']
ws['A2'].value = ('v0.6  |  2026-11-29 22:30 (北京时间)  |  取代 v0.5.1；'
                  '本轮改：市长 8 血 · 恐吓「同区一局一次」· 删「处决」并入攻击（补刀）· '
                  '特殊建筑加监控网 · 携带者失能则被携带者自动下车 · 全灭简化为「失能或死亡」')
# 追加两行口径
last = ws.max_row
newrows = [
    ('补刀', '**生命为 0（含昏迷）的角色，只要受到任何实际伤害，立即死亡，不论致命性。**'
             '伤害被防弹完全吸收（实际伤害 0）不算。所以任何角色花一个「攻击」就能补刀，'
             '**不需要「处决」这个动作**。对已失能目标的攻击天然带「暗袭」；'
             '但在特殊建筑里暗袭无效。'),
    ('囚禁', '**被囚禁的瞬间自动获得「被制伏」，无论他此前是否已失能。**'
             '入口仍是「一个被制伏的敌人被携带进入囚禁地」——保留这一条，'
             '是因为它撑住了本作最好的一个瞬间：**押送者倒下，人还铐在原地**。'
             '监狱里的黑方角色永久移出游戏，不再能被任何动作选中。'),
    ('全灭', '**一方的所有非王角色都处于「失能或死亡」→ 另一方立即获胜。**'
             '失能＝昏迷／震慑／被制伏／被携带／被囚禁。'
             '**不再区分「会不会自己好」**——从设定上，只要全城警力瘫痪一瞬，'
             '黑帮的 NPC 人马就能占城；教父党羽全倒，也没人再护得住他。'),
    ('恐吓上限', '每区一局只能喊 1 次 → 8 个 ≥2 格区重喊（−24）＋4 个 1 格区轻喊（−8）＝**−32**，共 12 次激活。'
                '黑方全场 21 次激活，所以还剩 9 次做战术动作。'),
]
for k, v in newrows:
    last += 1
    ws.cell(row=last, column=1).value = k
    ws.cell(row=last, column=2).value = v
    ws.cell(row=last, column=2).alignment = copy(ws.cell(row=last - 1, column=2).alignment)
    ws.cell(row=last, column=1).alignment = copy(ws.cell(row=last - 1, column=1).alignment)
    ws.cell(row=last, column=1).font = copy(ws.cell(row=last - 1, column=1).font)
    ws.cell(row=last, column=2).font = copy(ws.cell(row=last - 1, column=2).font)
    ws.row_dimensions[last].height = max(30, math.ceil(len(v) / 60) * 16 + 10)

# 修正「昏迷倒计时」里提到「处决」的地方
for r in range(1, ws.max_row + 1):
    v = ws.cell(row=r, column=2).value
    if isinstance(v, str) and '处决' in v:
        ws.cell(row=r, column=2).value = v.replace('必须急救、回血或处决', '必须急救、回血，或被补刀')
        ws.cell(row=r, column=2).value = ws.cell(row=r, column=2).value.replace(
            '**全灭判定不认「单纯昏迷」，但认「昏迷＋濒死」**：前者会自己站起来，后者不会。',
            '**全灭判定 v0.6 起「单纯昏迷」也算**（新规则：只要全员失能就判负，不再区分会不会自己好）。')

wb.save(DST)
print('saved', DST)
