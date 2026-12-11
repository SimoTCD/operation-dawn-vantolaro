# -*- coding: utf-8 -*-
"""
v1.2.1 补丁（2026-12-01）
  ① 市长特性改口：不再挂「特殊建筑区」，改挂「摄像看得到他的地方」
  ② 特殊建筑区可以演讲／恐吓（取消「黑方不能讲」这条）
"""
import openpyxl, shutil, os, sys

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v1.2.0.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v1.2.1.xlsx')

shutil.copyfile(SRC, DST)
wb = openpyxl.load_workbook(DST)
log = []

# ── 角色页：市长特性 ──
ws = wb['角色']
for r in range(4, ws.max_row + 1):
    if ws.cell(r, 1).value == '市长':
        old = ws.cell(r, 7).value
        ws.cell(r, 7).value = ('在**警方摄像正常工作、看得见他**的地区演讲时，支持度额外 +1'
                               '（基础 +2 → +3）。其余与普通演讲完全一样。')
        ws.cell(r, 10).value = ('把「市长要露脸」写成一条**收益**，不是禁令：普通警察演讲也是 +2，'
                                '市长只在被摄像头看见时多拿 1 点。于是「装摄像」同时买了视野和他的分。')
        log.append(f'角色·市长 特性：{old} → 摄像覆盖 +1')

# ── 建筑页：特殊建筑不再禁止黑方演讲／恐吓 ──
ws = wb['建筑']
hdr = [ws.cell(3, c).value for c in range(1, ws.max_column + 1)]
col_can = hdr.index('黑方能否演讲/恐吓') + 1
for r in range(4, ws.max_row + 1):
    name = ws.cell(r, 1).value
    if name in ('市政厅', '警察局', '监狱'):
        old = ws.cell(r, col_can).value
        ws.cell(r, col_can).value = '能'
        log.append(f'建筑·{name} 黑方能否演讲/恐吓：{old} → 能')

# ── 说明页补一条变更记录 ──
ws = wb['说明']
r = ws.max_row + 1
while r > 3 and ws.cell(r - 1, 1).value in (None, ''):
    r -= 1
ws.cell(r, 1).value = ('v1.2.1（2026-12-01）：① 市长特性改挂「摄像看得到他」——普通警察任何地方演讲都是 +2，'
                       '市长在警方摄像正常工作的地方 +3；② 取消「特殊建筑区黑方不能演讲／恐吓」，三座楼不再禁言。')

wb.save(DST)
print(f'→ {os.path.basename(DST)}')
for x in log:
    print('  ·', x)
