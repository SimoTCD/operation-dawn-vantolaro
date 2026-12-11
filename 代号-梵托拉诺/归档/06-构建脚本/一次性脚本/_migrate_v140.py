# -*- coding: utf-8 -*-
"""
_migrate_v140.py —— 数据表 v1.3.0 → v1.4.0（一次性脚本）

做六件事：
  1. 「伤害类型」从「关键词」页剥离，独立成一页（关键词页那 4 行小方阵本来就
     不是关键词——它连表头都是另一套：谁造成／防具挡不挡）。
  2. 「建筑」页删掉「黑方能否演讲/恐吓」列：全图黑方都能恐吓，这一列恒等于「能」。
     以后真有禁言的地点，写成地点效果／关键词／地区状态，不占一整列。
  3. 「版图」页改名「地区」（规则书里说的就是「地区」）。
  4. 按 id修改列表.xlsx 改 20 个 id；伤害类型同时拿到 4 个新 id。
  5. 三个中文名：设摄像→安装监控、反侦察→反侦查、用绳索→使用绳索。
  6. 更新「说明」页：版本行、页签清单、id 规矩、恐怖分子的命名备注。

跑完把旧的 v1.3.0 移进 归档/05-数据表/，根目录只留 v1.4.0。
"""
import os
import shutil
from copy import copy

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v1.3.0.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v1.4.0.xlsx')

# ── id 对照：表 → [(名字, 老 id, 新 id)] ──────────────────────────────
ID_CHANGES = {
    '角色': [('急救员', 'medic', 'paramedic'),
             ('马仔', 'thug', 'henchman'),
             ('私家侦探', 'peeper', 'shadow')],
    '动作': [('潜藏', 'hide', 'conceal'),
             ('制伏', 'restrain', 'subdue'),
             ('反侦查', 'counterspy', 'evade')],
    '附赠动作': [('递交物品', 'give', 'giveitem'),
                 ('拿取物品', 'take', 'takeitem'),
                 ('销毁物品', 'destroy', 'destroyitem'),
                 # 动作「急救」已经占了 firstaid，附赠动作按用户的写法加后缀
                 ('急救', 'aid', 'firstaid-bonusaction'),
                 ('使用绳索', 'rope', 'userope')],       # 名字先改过（见 NAME_CHANGES）
    '物品': [('截短霰弹枪', 'sawnoff', 'sawedoff'),
             ('毒针', 'poisonneedle', 'poisonsyringe'),
             ('手铐', 'cuffs', 'handcuffs'),
             ('治疗针', 'syringe', 'healingsyringe')],
    '关键词': [('装备（X）：Y', 'equip', 'equipment'),
               ('暗袭', 'ambush', 'silent')],
    '建筑': [('酒馆', 'tavern', 'pub'),
             ('旅馆', 'hotel', 'motel')],
    '地区': [('货场', 'freight', 'freightyard')],
}

# ── 中文名改动（表, 老名, 新名）─────────────────────────────────────
NAME_CHANGES = [
    ('动作', '设摄像', '安装监控'),
    ('动作', '反侦察', '反侦查'),
    ('附赠动作', '用绳索', '使用绳索'),
]

DAMAGE_TYPES = [
    ('枪弹', 'bullet', '挡', '减', '全部枪械，含电击枪',
     '防弹衣、防弹头盔只防这一种。市政厅对它 −1', '已采用'),
    ('爆炸', 'explosion', '不挡', '减', '炸药',
     '直接进入生命值。市政厅对它 −1', '已采用'),
    ('毒素', 'poison', '不挡', '不减', '毒针',
     '直接进入生命值。市政厅对它**不减**', '已采用'),
    ('无类型', 'typeless', '不挡', '不减', '近身攻击、弹簧刀等没写类型的',
     '没写类型＝没有类型。刀是反甲手段，靠的就是这一条', '已采用'),
]


# 每张表的「名字」列叫什么。写死是故意的：猜错过一次 ——「地区」页里也有一列
# 叫「建筑」（那一区有哪些建筑），按「先到先得」去猜会把它当成名字列。
NAME_HDR = {'角色': '名称', '动作': '动作', '附赠动作': '附赠动作',
            '物品': '名称', '关键词': '关键词', '建筑': '建筑', '地区': '区名'}


def cols_of(ws):
    """返回 (名字列号, id 列号)。"""
    hdr = {str(ws.cell(row=3, column=c).value).strip(): c
           for c in range(1, ws.max_column + 1)
           if ws.cell(row=3, column=c).value}
    key = NAME_HDR.get(ws.title)
    if key not in hdr:
        raise SystemExit(f'{ws.title}：表头里没有「{key}」，实际是 {list(hdr)}')
    id_col = hdr.get('id') or hdr.get('ID')
    if not id_col:
        raise SystemExit(f'{ws.title}：表头里没有 id 列，实际是 {list(hdr)}')
    return hdr[key], id_col


def find_row(ws, name):
    """按名字找到那一行。返回 (行号, 名字列号, id 列号)；找不到返回 (None, ...)。"""
    name_col, id_col = cols_of(ws)
    for r in range(4, ws.max_row + 1):
        v = ws.cell(row=r, column=name_col).value
        if v is not None and str(v).strip() == name:
            return r, name_col, id_col
    return None, name_col, id_col


def main():
    wb = openpyxl.load_workbook(SRC)

    # ── 1. 关键词页：切掉伤害类型那段 ─────────────────────────────────
    ws_kw = wb['关键词']
    # 第 10 行起是空行 + 「伤害类型」伪关键词 + 4 行小方阵 + 空行，第 18 行才是「束具」
    assert str(ws_kw.cell(row=11, column=1).value).strip() == '伤害类型', \
        f'关键词页第 11 行不是「伤害类型」，而是 {ws_kw.cell(row=11, column=1).value!r}——表被改过，先看一眼再跑'
    assert str(ws_kw.cell(row=18, column=1).value).strip() == '束具', \
        f'关键词页第 18 行不是「束具」，而是 {ws_kw.cell(row=18, column=1).value!r}'
    ws_kw.delete_rows(10, 8)          # 删 10–17：空行 + 伪关键词 + 方阵 + 空行
    ws_kw['A2'] = ('写在效果栏里的粗体词。效果固定、全表通用，玩家只需要记这一页。'
                   '关键词不宜超过 6 个——v1.3.1 因「束具」破例到 7 个；'
                   '数字型规则（伤害类型、非法值）不再做成关键词。')
    ws_kw.freeze_panes = 'A4'

    # ── 2. 新建「伤害类型」页（放在关键词后面）─────────────────────────
    ws_dt = wb.create_sheet('伤害类型')
    idx = wb.sheetnames.index('关键词')
    cur = wb.sheetnames.index('伤害类型')
    wb.move_sheet('伤害类型', offset=(idx + 1) - cur)      # 紧跟在「关键词」后面

    ws_dt['A1'] = '伤害类型表'
    ws_dt['A2'] = ('每次伤害都标一个类型。它决定防具与减伤是否生效——**看类型，不看武器叫什么**。'
                   '「物品」页的「伤害类型」列填这里的名称；「关键词」页不再重复这段。')
    heads = ['名称', 'id', '防具挡不挡', '市政厅减不减', '谁造成', '边界与易错点', '状态']
    for c, h in enumerate(heads, 1):
        ws_dt.cell(row=3, column=c, value=h)
    for r, row in enumerate(DAMAGE_TYPES, 4):
        for c, v in enumerate(row, 1):
            ws_dt.cell(row=r, column=c, value=v)

    ws_dt.merge_cells('A1:G1')
    ws_dt.merge_cells('A2:G2')
    # 样式照抄「关键词」页同样的位置，免得新页长得像外人
    for r in (1, 2, 3, 4, 5):
        for c in range(1, 8):
            src = ws_kw.cell(row=r, column=min(c, ws_kw.max_column))
            dst = ws_dt.cell(row=r, column=c)
            dst._style = copy(src._style)
            if src.alignment:
                dst.alignment = copy(src.alignment)
    for col, w in zip('ABCDEFG', (10.0, 16.0, 13.0, 15.0, 30.0, 62.0, 8.0)):
        ws_dt.column_dimensions[col].width = w
    ws_dt.row_dimensions[1].height = 26
    ws_dt.row_dimensions[2].height = 30
    ws_dt.row_dimensions[3].height = 30
    ws_dt.row_dimensions[4].height = 30
    ws_dt.freeze_panes = 'A4'

    # ── 3. 建筑页：删掉「黑方能否演讲/恐吓」列 ─────────────────────────
    ws_b = wb['建筑']
    hdr = {str(ws_b.cell(row=3, column=c).value).strip(): c
           for c in range(1, ws_b.max_column + 1)}
    col = hdr.get('黑方能否演讲/恐吓')
    assert col, f'建筑页没有「黑方能否演讲/恐吓」列，表头是 {list(hdr)}'
    ws_b.delete_cols(col)
    # 删列后列宽不会跟着挪，重设一遍
    for c, w in zip('ABCDEFGH', (11.0, 9.3, 6.0, 25.6, 77.8, 11.0, 44.0, 20.0)):
        ws_b.column_dimensions[c].width = w

    # ── 4. 版图 → 地区 ───────────────────────────────────────────────
    wb['版图'].title = '地区'

    # ── 5. 中文名 ────────────────────────────────────────────────────
    for sheet, old, new in NAME_CHANGES:
        ws = wb[sheet]
        r, name_col, _id = find_row(ws, old)
        assert r is not None, f'{sheet} 里找不到「{old}」'
        ws.cell(row=r, column=name_col, value=new)

    # ── 6. id ────────────────────────────────────────────────────────
    for sheet, pairs in ID_CHANGES.items():
        ws = wb[sheet]
        for name, old, new in pairs:
            r, name_col, id_col = find_row(ws, name)
            assert r is not None, f'{sheet} 里找不到「{name}」'
            if str(ws.cell(row=r, column=id_col).value or '').strip() != old:
                raise SystemExit(f'{sheet}「{name}」现在的 id 是 '
                                 f'{ws.cell(row=r, column=id_col).value!r}，不是预期的 {old!r}')
            # 一件东西多个用法（多个同名行）共用同一个 id，全部改掉
            for rr in range(4, ws.max_row + 1):
                if str(ws.cell(row=rr, column=name_col).value or '').strip() == name:
                    ws.cell(row=rr, column=id_col, value=new)

    # 弹簧刀会真的造成伤害，之前伤害类型是空的 → 补成「无类型」；近身攻击同理
    ws_i = wb['物品']
    _n, id_col_i = cols_of(ws_i)
    hdr_i = {str(ws_i.cell(row=3, column=c).value).strip(): c
             for c in range(1, ws_i.max_column + 1)}
    for nm in ('弹簧刀', '近身攻击'):
        r, name_col, _ = find_row(ws_i, nm)
        assert r is not None, f'物品里找不到「{nm}」'
        ws_i.cell(row=r, column=hdr_i['伤害类型'], value='无类型')

    # ── 7. 说明页 ────────────────────────────────────────────────────
    ws_n = wb['说明']
    ws_n['A2'] = ('v1.4.0  |  伤害类型独立成页 · 建筑页删「黑方能否演讲/恐吓」列 · '
                  '版图→地区 · 20 个 id 按英文正式写法调整')
    ws_n['A3'] = ('0. 规矩：**中文名是显示名，id 是键**。程序只认 id；改中文名只动「文案/界面.md」与规则书，'
                  '不动 id。id 要写成**英文的正式写法**（evade 而不是 counterspy、handcuffs 而不是 cuffs、'
                  'paramedic 而不是 medic）——将来做多语言时，id 不跟着显示名走。')
    for r in range(4, ws_n.max_row + 1):
        if str(ws_n.cell(row=r, column=1).value or '').strip() == '这是什么':
            ws_n.cell(row=r, column=2).value = (
                '本游戏所有数值与文本的唯一维护入口。十张页签：角色 · 动作 · 附赠动作 · 物品 · '
                '关键词 · 伤害类型 · 建筑 · 市场 · 地区（外加本页）。')

    # 追加两条：命名备注 + 版本记录
    r = ws_n.max_row + 1
    ws_n.cell(row=r, column=1, value='id 与显示名')
    ws_n.cell(row=r, column=2, value=(
        '**恐怖分子**：id 固定为 `bomber`，不改。将来做多语言，玩家看到的名字写 Terrorist；'
        '若为通过极严格的审查需要和谐，显示名改「炸弹客」/ Bomber——id 依然不动。'
        '理由：id 是代码的事，不是玩家的事；为审查改动只该动显示层。'))
    r += 1
    ws_n.cell(row=r, column=1, value='v1.4.0')
    ws_n.cell(row=r, column=2, value=(
        '① 伤害类型从「关键词」页拆出独立成页（id：bullet／explosion／poison／typeless）；'
        '② 建筑页删「黑方能否演讲/恐吓」——全图黑方都能恐吓，禁言以后写成地点效果／关键词／地区状态；'
        '③「版图」改名「地区」；④ 设摄像→安装监控、反侦察→反侦查、用绳索→使用绳索；'
        '⑤ 20 个 id 按英文正式写法调整（见根目录 id修改列表.xlsx）。'))

    wb.save(DST)
    print('写出', os.path.basename(DST))

    # ── 8. 旧表归档 ──────────────────────────────────────────────────
    arch = os.path.join(ROOT, '归档', '05-数据表')
    os.makedirs(arch, exist_ok=True)
    shutil.move(SRC, os.path.join(arch, os.path.basename(SRC)))
    print('旧表移入 归档/05-数据表/' + os.path.basename(SRC))


if __name__ == '__main__':
    main()
