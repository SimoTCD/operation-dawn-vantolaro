# -*- coding: utf-8 -*-
"""数据表 v0.7.3 -> v0.7.4：耐久度选择权与超时规则"""
import os, math, shutil
from openpyxl import load_workbook

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v0.7.3.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v0.7.4.xlsx')
shutil.copy(SRC, DST)
wb = load_workbook(DST)

ws = wb['关键词']
for r in range(4, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '耐久度':
        ws.cell(row=r, column=6).value = (
            '① 等量抵消，不是免疫一次：2 点耐久抵 2 点伤害。② 伤害大于剩余耐久时，抵满为止，超出部分照常进入生命值。'
            '③ 磨损式：伤害被完全挡住也照扣。④ 同时穿多件防具受伤时，由**防守方**选择哪一件先掉耐久；'
            '选无意义（两件情形完全相同）时系统自动选；**超时未响应 → 系统选能保住最多件数的那个**。'
            '不给攻击方选——那会让头盔变成累赘（穿 4 点护甲戴 1 点头盔的人被「瞄头」时只有两个坏选项）。')
        ws.row_dimensions[r].height = max(30, math.ceil(len(ws.cell(row=r, column=6).value) / 32) * 15 + 8)
        break

ws = wb['说明']
ws['A2'].value = ('v0.7.4  |  2026-12-01 03:20 (北京时间)  |  '
                  '耐久度选择权定案（防守方选／超时保最多件数）· 被携带者不能被攻击（押送途中没有撕票）')

setkv_row = None
for r in range(1, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '物品':
        setkv_row = r
        break
if setkv_row:
    v = ws.cell(row=setkv_row, column=2).value
    v += ' **被携带的人不能被攻击（也不能被补刀）**——要伤他，先打倒携带者；所以撕票只发生在进牢之后。'
    ws.cell(row=setkv_row, column=2).value = v
    lines = max(1, math.ceil(len(v) / 66))
    ws.row_dimensions[setkv_row].height = max(24, lines * 16 + 8)

wb.save(DST)
print('saved', DST)
