# -*- coding: utf-8 -*-
"""v0.7.3 收尾：术语「道具」-> 「物品」、说明页统计、动作措辞"""
import os, math
from openpyxl import load_workbook

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
F = os.path.join(ROOT, '数据表-梵托拉诺-v0.7.3.xlsx')
wb = load_workbook(F)

# 保留原文的格（解释「同义词」与「更名」的两处）
keep = {}
for sh, addr in (('说明', 'A2'), ('说明', 'A3'), ('物品', 'A2')):
    keep[(sh, addr)] = wb[sh][addr].value

for name in ('说明', '角色', '动作', '建筑', '市场'):
    ws = wb[name]
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and '道具' in c.value:
                c.value = c.value.replace('道具', '物品')

for (sh, addr), v in keep.items():
    wb[sh][addr].value = v

# 说明页：页签清单一律、动作统计 23 -> 24
ws = wb['说明']
for r in range(1, ws.max_row + 1):
    v = ws.cell(row=r, column=2).value
    if isinstance(v, str):
        v = v.replace('八张页签：角色 · 动作 · 物品与武器', '八张页签：角色 · 动作 · 物品')
        v = v.replace('动作表共 23 条：通用 7 · 阵营 5 · 物品 6 · 角色 2 · 建筑 3',
                      '动作表共 24 条：通用 7 · 阵营 5 · 物品 7 · 角色 2 · 建筑 3')
        ws.cell(row=r, column=2).value = v
ws.cell(row=22, column=1).value = '物品'

# 动作页：装备／卸下的「前提与限制」写清楚
ws = wb['动作']
cols = {ws.cell(row=3, column=c).value: c for c in range(1, ws.max_column + 1)}
r = ws.max_row
ws.cell(row=r, column=cols['前提与限制']).value = (
    '须同区；一个动作只做一件。装：该部位须空着（同一部位只能有一件装备），'
    '装完的物品从持有转为装备、不再计入 3 件上限。卸：你手上须有余量（未达 3 件）。')

# 行高重算（说明页）
for rr in range(5, ws.max_row + 1):
    pass
ws2 = wb['说明']
for rr in range(5, ws2.max_row + 1):
    v = str(ws2.cell(row=rr, column=2).value or '')
    lines = max(1, math.ceil(len(v) / 66))
    ws2.row_dimensions[rr].height = max(24, lines * 16 + 8)

wb.save(F)
print('ok')

# 复查
wb = load_workbook(F)
left = []
for ws in wb:
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and '道具' in c.value:
                left.append((ws.title, c.coordinate, c.value[:50]))
print('剩余「道具」：')
for x in left:
    print(' ', x)
