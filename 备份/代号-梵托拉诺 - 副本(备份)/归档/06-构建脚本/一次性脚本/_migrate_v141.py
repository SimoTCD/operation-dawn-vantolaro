# -*- coding: utf-8 -*-
"""数据表 v1.4.0 → v1.4.1（一次性脚本，跑完归档）

改动只有两类，都是「改名字」，不动规则：

1. 「安装监控」的 id：setcam → setmonitor
   理由：这个词覆盖的不是一个摄像头，而是「摄像头 + 监控终端」这一对东西。
   英文正式写法取 monitor（监控）而不是 cam（相机）。

2. 术语统一：「机房 / 监控中心」→「**监控终端**」
   它不是一个可以进入的建筑，而是一台设备。原来的两个词（机房、监控中心）
   在表里混用，读的人会以为是两个东西。
"""
import glob
import os
import re
import shutil

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = max(glob.glob(os.path.join(ROOT, '数据表-梵托拉诺-v*.xlsx')),
          key=lambda p: [int(x) for x in re.search(r'v(\d+(?:\.\d+)*)', p).group(1).split('.')])
DST = os.path.join(ROOT, '数据表-梵托拉诺-v1.4.1.xlsx')
ARCH = os.path.join(ROOT, '归档', '05-数据表')


def hdr_of(ws):
    return {str(ws.cell(row=3, column=c).value).strip(): c
            for c in range(1, ws.max_column + 1) if ws.cell(row=3, column=c).value}


def main():
    wb = openpyxl.load_workbook(SRC)

    # ── 1. id：安装监控 ───────────────────────────────────────────
    ws = wb['动作']
    h = hdr_of(ws)
    hit = 0
    for r in range(4, ws.max_row + 1):
        if str(ws.cell(row=r, column=h['动作']).value or '').strip() == '安装监控':
            assert str(ws.cell(row=r, column=h['id']).value).strip() == 'setcam', \
                f'安装监控这一行的 id 已经是 {ws.cell(row=r, column=h["id"]).value!r}'
            ws.cell(row=r, column=h['id'], value='setmonitor')
            hit += 1
    assert hit == 1, f'安装监控应当只有一行，实际 {hit}'

    # ── 2. 术语：机房 / 监控中心 → 监控终端 ────────────────────────
    # 只替换这两个词本身；「监控摄像头」「天网」等相邻概念不动。
    WORDS = [('监控中心', '监控终端'), ('机房', '监控终端')]
    n = 0
    for sheet in wb.worksheets:
        for row in sheet.iter_rows():
            for c in row:
                v = c.value
                if not isinstance(v, str):
                    continue
                w = v
                for a, b in WORDS:
                    w = w.replace(a, b)
                if w != v:
                    c.value = w
                    n += 1
    print(f'术语替换 {n} 个单元格')

    # ── 3. 版本行与变更记录 ───────────────────────────────────────
    ws = wb['动作']
    v = ws['A2'].value
    assert v.startswith('v1.4.0'), v[:40]
    ws['A2'] = ('v1.4.1  |  2026-12-04  |  21 条：通用 8 · 警方 3 · 黑方 2 · 物品 6 · 角色 2'
                '（v1.4.1：安装监控 id → setmonitor；「机房／监控中心」统一称「监控终端」）')

    ws = wb['说明']
    ws['A2'] = ('v1.4.1  |  「安装监控」id → setmonitor（监控＝monitor，不是单个相机）；'
                '「机房／监控中心」统一称「监控终端」（一台设备，不是可进入的建筑）')
    note = ('**附赠动作单独一页**（6 条：递交物品／拿取物品／销毁物品／急救／使用绳索／搜查后追击）。')
    assert note in (ws['B15'].value or ''), '说明页 B15 已变，先看一眼再改'

    # ── 4. 存盘 ──────────────────────────────────────────────────
    wb.save(DST)
    print('写出', os.path.basename(DST))

    os.makedirs(ARCH, exist_ok=True)
    shutil.copy2(SRC, os.path.join(ARCH, os.path.basename(SRC)))
    os.remove(SRC)
    print('旧表已归档：归档/05-数据表/' + os.path.basename(SRC))


if __name__ == '__main__':
    main()
