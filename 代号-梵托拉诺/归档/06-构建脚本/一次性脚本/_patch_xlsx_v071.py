# -*- coding: utf-8 -*-
"""数据表 v0.7.0 -> v0.7.1
1) 囚禁回满血（说明页「囚禁」条 + 警察局备注）
2) 教堂 -> 邮局；教区档案 -> 查地址（建筑页 / 版图页 / 说明页）
3) 黑市「全局 1 次」确认（市场页合计行）
4) 说明页版本行与「本轮改」
"""
import os, math, shutil
from copy import copy
from openpyxl import load_workbook

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v0.7.0.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v0.7.1.xlsx')
shutil.copy(SRC, DST)
wb = load_workbook(DST)


def setkv(ws, key, val):
    for r in range(1, ws.max_row + 1):
        v = ws.cell(row=r, column=1).value
        if isinstance(v, str) and v.strip() == key:
            ws.cell(row=r, column=2).value = val
            # 重算行高（B 列宽 139.8，每行约 66 字）
            lines = max(1, math.ceil(len(val) / 66))
            ws.row_dimensions[r].height = max(24, lines * 16 + 8)
            return r
    raise SystemExit('未找到键：' + key)


# ---------------------------------------------------------------- 说明页
ws = wb['说明']
ws['A2'].value = ('v0.7.1  |  2026-11-30 12:50 (北京时间)  |  '
                  '囚禁回满血 · 教堂→邮局（教区档案→查地址）· 黑市「全局 1 次」确认')
ws['A3'].value = ('本轮改：① 被囚禁的角色恢复全部生命值（已损失的生命上限不恢复），昏迷倒计时结束，'
                  '但「被制伏」不解除——三个囚禁地一律；② 教堂改名为邮局，能力名「教区档案」改为「查地址」，效果一字未改；'
                  '③ 黑市整局只开 1 次，确认为定稿，不再留开关。')

setkv(ws, '囚禁',
      '被囚禁的瞬间自动获得「被制伏」，无论他此前是否已失能。'
      'v0.7.1 新增：此刻同时恢复全部生命值（填满当前上限；已损失的生命上限不恢复），昏迷倒计时随之结束。'
      '所以牢里的人回满血也站不起来——他被铐着。三个囚禁地（警察局／监狱／窝点）一律如此。'
      '入口仍是「一个被制伏的敌人被携带进入囚禁地」——保留这一条，是因为它撑住了本作最好的一个瞬间：押送者倒下，人还铐在原地。'
      '监狱里的黑方角色永久移出游戏，不再能被任何动作选中。'
      '为什么回满血：撕票从此必须真打 2–5 次而不是补一刀；抓一个残血爪牙等于顺手把他治好，'
      '「抓谁」第一次变成选择（抓教父对，抓马仔亏）。')

setkv(ws, '布置',
      '教父必须开局在窝点；其余黑方角色的初始区不得在含特殊建筑的地区（钟楼／车站／新城）。窝点本身也不能在特殊建筑区。'
      '→ 直接后果：窝点几乎必然落在 4 个 1 格区（墓园／烟囱区／河湾／货场）之一，否则等于白丢 1 点恐吓额度。'
      '墓园（邮局＝查地址）与河湾（市场＝可逛）是两个最自然的选择。')

setkv(ws, '市场',
      '4 座市场，共用两个供应堆：公开市场 9 件、黑市 5 件。警方只能逛公开市场；黑方两家都能逛，'
      '但黑市整局只开 1 次（v0.7.1 确认：不设「每座各 1 次」）。取走不补，取一件花一个动作。详见「市场」页。')

# ---------------------------------------------------------------- 建筑页
ws = wb['建筑']
cols = {ws.cell(row=3, column=c).value: c for c in range(1, ws.max_column + 1)}
for r in range(4, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '教堂':
        ws.cell(row=r, column=1).value = '邮局'
        ws.cell(row=r, column=cols['规则']).value = (
            '1. **查地址。**花一个动作，指定一个地区，得知该地区是否有敌方王。每座邮局每局只能被查一次。\n'
            '// 爪牙没有地址，王有——挂号信、电报、正式函件都要写门牌。三座邮局：钟楼管市政函件，坡顶管住宅投递，'
            '墓园那座只有一个人当班。它不提供任何保护，站着的人照样能被打。')
        ws.cell(row=r, column=cols['备注']).value = (
            '替代了原来的「避难」（免死金牌，且与市政厅在钟楼叠成死角）。'
            'v0.7.1 由「教堂」改名「邮局」：教堂与「教父」绑太紧，会被当成黑方专属建筑；且「教区档案」和「查门牌」这个动作用词不搭。'
            '三座邮局 = 三次查询，警方得先用酒馆打听缩小范围，再把邮局用在最可疑的那一格。')
        width = 92
        lines = 0
        for part in str(ws.cell(row=r, column=cols['规则']).value).split('\n'):
            lines += max(1, math.ceil(len(part) / 46))
        ws.row_dimensions[r].height = max(60, lines * 15 + 10)
        break
else:
    raise SystemExit('未找到教堂行')

# 警察局备注补一句
for r in range(4, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '警察局':
        ws.cell(row=r, column=cols['备注']).value = (
            '与监狱的区别：这里是临时的，能救。监控网让「摸进来劫狱」必须公开动手。'
            'v0.7.1：进来的人恢复全部生命值（见「说明」页「囚禁」条）——牢房不是病床，也不是刑场。')
        ws.row_dimensions[r].height = max(ws.row_dimensions[r].height or 40, 58)

# ---------------------------------------------------------------- 版图页
ws = wb['版图']
for row in ws.iter_rows(min_row=4, min_col=4, max_col=4):
    for c in row:
        if isinstance(c.value, str) and '教堂' in c.value:
            c.value = c.value.replace('教堂', '邮局')

# ---------------------------------------------------------------- 市场页
ws = wb['市场']
for r in range(1, ws.max_row + 1):
    v = ws.cell(row=r, column=1).value
    if isinstance(v, str) and v.startswith('合计 14 件'):
        ws.cell(row=r, column=1).value = (
            '合计 14 件：公开市场 9 件（双方共用，不限次数，取完即空）；'
            '黑市 5 件（只有黑方能进，一整局只能进 1 次，只能拿 1 件，其余四件烂在柜台上）。'
            'v0.7.1 确认：这是定稿，不设「每座市场各 1 次」。')
        ws.row_dimensions[r].height = 44
        break

wb.save(DST)
print('saved', DST)
