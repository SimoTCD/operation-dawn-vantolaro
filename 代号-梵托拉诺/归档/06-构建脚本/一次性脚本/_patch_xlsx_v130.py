# -*- coding: utf-8 -*-
"""
_patch_xlsx_v130.py —— 数据表升到 v1.3.0

这一次只做三件事（不动任何规则内容）：
  1. 七张表各加一列 `id`：稳定、纯 ASCII、给程序当键。中文名降级为「显示名」，
     从此改中文不再牵动逻辑。
  2. 动作表加 `面板` / `顺序` 两列：动作面板上显示什么、按什么次序，由这张表说了算
     （原来是 _play_ui.js 里手抄的一份常量，和数据表各说各话）。
  3. 动作表补 4 行「面板入口」：使用物品、采购、打听、查地址。
     它们不是规则动作（v1.2 已把建筑用法移出动作表），但面板上必须有位置，
     所以 `类别` 标成「面板」，且在备注里写明它们真正的规则在哪。
     这样「面板上的每一格」和「数据表里的某一行」始终一一对应。

用法：python _构建/_patch_xlsx_v130.py
产出：数据表-梵托拉诺-v1.3.0.xlsx（旧表移进 归档_数据表/，不删）
"""
import os
import shutil

import openpyxl
from openpyxl.styles import Alignment, Font

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v1.2.1.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v1.3.0.xlsx')

# ── id 对照表（左＝表里的中文，右＝ASCII id）────────────────────────────────
IDS = {
    '角色': {
        '市长': 'mayor', '巡警': 'patrol', '刑警': 'detective', '谈判专家': 'negotiator',
        '急救员': 'medic', '特警': 'swat', '教父': 'godfather', '马仔': 'thug',
        '杀手': 'hitman', '绑匪': 'kidnapper', '恐怖分子': 'bomber', '狙击手': 'sniper',
        '私家侦探': 'peeper', '记者': 'reporter',
    },
    '物品': {
        '近身攻击': 'unarmed', '电击枪': 'taser', '手枪': 'pistol',
        '防暴霰弹枪': 'riotshotgun', '截短霰弹枪': 'sawnoff', '冲锋枪': 'smg',
        '突击步枪': 'rifle', '狙击步枪': 'sniperrifle', '毒针': 'poisonneedle',
        '轻型防弹衣': 'vest-light', '重型防弹衣': 'vest-heavy', '防弹头盔': 'helmet',
        '防弹插板': 'plate', '手铐': 'cuffs', '绳索': 'rope', '治疗针': 'syringe',
        '绷带': 'bandage', '医疗包': 'medkit', '消音器': 'silencer', '汽车': 'car',
        '假证件': 'fakeid', '望远镜': 'binocular', '搜查令': 'warrant',
        '炸药': 'explosive', '弹簧刀': 'switchblade',
    },
    '关键词': {
        '消耗': 'consume', '耐久度': 'durability', '装备（X）：Y': 'equip',
        '暗袭': 'ambush', '无视防具': 'pierce', '天网系统': 'skynet',
        '伤害类型': 'damagetype', '束具': 'bind',
    },
    '建筑': {
        '市政厅': 'cityhall', '警察局': 'policestation', '监狱': 'jail', '医院': 'hospital',
        '邮局': 'postoffice', '报社': 'newspaper', '酒馆': 'tavern', '市场': 'market',
        '旅馆': 'hotel',
    },
    '版图': {
        '墓园': 'cemetery', '坡顶': 'hilltop', '石板巷': 'flagstone', '车站': 'station',
        '新城': 'newtown', '大拱门': 'arch', '烟囱区': 'chimney', '钟楼': 'clocktower',
        '货场': 'freight', '河湾': 'riverbend', '铁桥': 'ironbridge', '码头': 'dock',
        '渔市': 'fishmarket', '滨海道': 'seaside',
    },
    '附赠动作': {
        '递交物品': 'give', '拿取物品': 'take', '销毁物品': 'destroy',
        '急救': 'aid', '用绳索': 'rope', '搜查后追击': 'chase',
    },
    '动作': {
        '攻击': 'attack', '监视': 'watch', '反侦察': 'counterspy', '潜藏': 'hide',
        '疾行': 'dash', '救援': 'rescue', '携带': 'carry', '演讲': 'speech',
        '搜查': 'search', '设摄像': 'setcam', '恐吓': 'intimidate', '破坏': 'sabotage',
        '制伏': 'restrain', '治疗': 'treat', '急救': 'firstaid', '狙击': 'snipe',
        '自爆': 'selfdestruct', '炸毁': 'demolish', '谈判': 'negotiate',
        '报道': 'report', '装备／卸下': 'equip',
    },
}

# 动作面板：中文名 → (面板阵营, 顺序)。不在表里的＝不上面板（经「使用物品」进入）
PANEL = {
    '攻击': ('双方', 1), '监视': ('双方', 2), '反侦察': ('双方', 3), '潜藏': ('双方', 4),
    '疾行': ('双方', 5), '救援': ('双方', 6), '携带': ('双方', 7),
    '演讲': ('警方', 8),
    '恐吓': ('黑方', 9),
    '搜查': ('警方', 10),
    '破坏': ('黑方', 11),
    '设摄像': ('警方', 12),
    '制伏': ('双方', 13), '谈判': ('双方', 14),
    '急救': ('双方', 16),
    '自爆': ('黑方', 17),
    '装备／卸下': ('双方', 18),
    '报道': ('双方', 19),
}

# 补进动作表的面板入口：(名称, id, 面板阵营, 顺序, 谁可执行, 效果说明, 备注)
EXTRA = [
    ('使用物品', 'useitem', '双方', 15, '持有对应物品者',
     '展开一个二级菜单，把「治疗」「炸毁建筑」「自爆」三个入口收在一起。它们各自占**一个动作位**，与直接点它们完全一样。',
     '这不是一条新规则，只是面板上的合并入口：一件物品一个用法，菜单里选哪个就走哪个。'),
    ('采购', 'buy', '双方', 20, '在「市场」或「黑市」者',
     '从对应供应堆里取一件货，放进自己手上（受 3 件持有上限约束）。取走不补。',
     '建筑用法（见「建筑」页与规则书 §8）。写在这里只为让面板有据可查，别在「动作」页找它的规则。'),
    ('打听', 'inquire', '双方', 21, '在「酒馆」者',
     '问本区现在有几个**人**（只给数字，不给名字）。',
     '建筑用法（酒馆）。同上：这里只是面板入口。'),
    ('查地址', 'lookup', '双方', 22, '在「邮局」者',
     '问一个**关键角色**（市长／教父／杀手…）此刻在哪个区。',
     '建筑用法（邮局）。同上：这里只是面板入口。'),
]


def ensure_col(ws, header_row, name):
    """在最后一列右边加一列，表头写成 name，返回列号。已存在则直接返回。"""
    for c in range(1, ws.max_column + 1):
        v = ws.cell(row=header_row, column=c).value
        if v and str(v).strip() == name:
            return c
    c = ws.max_column + 1
    src = ws.cell(row=header_row, column=c - 1)
    cell = ws.cell(row=header_row, column=c, value=name)
    cell.font = Font(bold=True, color=src.font.color.rgb if src.font.color else None)
    cell.fill = openpyxl.styles.PatternFill('solid', fgColor='FFF3D9')
    cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    ws.column_dimensions[cell.column_letter].width = 12
    return c


def main():
    if not os.path.exists(SRC):
        raise SystemExit('找不到源表：' + SRC)
    wb = openpyxl.load_workbook(SRC)

    for sheet, table in IDS.items():
        ws = wb[sheet]
        col = ensure_col(ws, 3, 'id')
        name_col = 1
        n = 0
        # 一件物品有多种用法时，名称单元格是纵向合并的（只有第一行有值）。
        # 只沿着真正的合并区向下补，不做「看到空就沿用上一行」—— 那会把
        # 关键词页里那段「伤害类型」小方阵的表头也顺走，认成同一件东西。
        fill = {}
        for rng in ws.merged_cells.ranges:
            if rng.min_col == rng.max_col == name_col:
                top = ws.cell(row=rng.min_row, column=name_col).value
                for r in range(rng.min_row + 1, rng.max_row + 1):
                    fill[r] = top
        for r in range(4, ws.max_row + 1):
            nm = ws.cell(row=r, column=name_col).value
            if nm is None and r in fill:
                nm = fill[r]
            if nm is not None:
                nm = str(nm).strip()
            if nm in table:
                ws.cell(row=r, column=col, value=table[nm]).alignment = Alignment(horizontal='left', vertical='center')
                n += 1
        print(f'{sheet:<5} id 列 → 填了 {n} 行（列 {openpyxl.utils.get_column_letter(col)}）')

    # ── 动作表：面板两列 ─────────────────────────────────────────────
    ws = wb['动作']
    c_panel = ensure_col(ws, 3, '面板')
    c_order = ensure_col(ws, 3, '顺序')
    for r in range(4, ws.max_row + 1):
        nm = ws.cell(row=r, column=1).value
        if nm is None:
            continue
        nm = str(nm).strip()
        side, order = PANEL.get(nm, ('—', None))
        ws.cell(row=r, column=c_panel, value=side).alignment = Alignment(horizontal='center', vertical='center')
        ws.cell(row=r, column=c_order, value=order).alignment = Alignment(horizontal='center', vertical='center')

    # ── 动作表：补 4 行面板入口 ───────────────────────────────────────
    id_col = None
    for c in range(1, ws.max_column + 1):
        if str(ws.cell(row=3, column=c).value or '').strip() == 'id':
            id_col = c
    assert id_col, '动作表没有 id 列'
    row = ws.max_row + 1
    for (nm, aid, side, order, who, eff, note) in EXTRA:
        vals = {'动作': nm, '类别': '面板', '谁可执行': who, '目标': '—',
                '效果': eff, '前提与限制': '同其对应的规则（见备注）', '备注': note,
                'id': aid, '面板': side, '顺序': order}
        for c in range(1, ws.max_column + 1):
            h = str(ws.cell(row=3, column=c).value or '').strip()
            if h in vals:
                ws.cell(row=row, column=c, value=vals[h]).alignment = Alignment(vertical='top', wrap_text=True)
                ws.cell(row=row, column=c).font = Font(size=ws.cell(row=4, column=c).font.size or 10)
        row += 1
    print(f'动作表：补了 {len(EXTRA)} 行面板入口，共 {ws.max_row - 3} 行')

    # ── 说明页：记一笔 ───────────────────────────────────────────────
    ws0 = wb['说明']
    ws0.cell(row=2, column=1, value='v1.3.0  |  加 id 列（七张表）· 动作表加「面板／顺序」· 补 4 行面板入口')
    ws0.cell(row=3, column=1, value='v1.3.0 的规矩：**中文名是显示名，id 是键**。程序只认 id；'
                          '改中文名要动「界面文案」和规则书，不要动 id。'
                          '动作面板上显示什么、什么顺序，看「动作」页的「面板／顺序」两列。')

    wb.save(DST)
    print('写出：' + os.path.basename(DST))

    arch = os.path.join(ROOT, '归档_数据表')
    os.makedirs(arch, exist_ok=True)
    dst_old = os.path.join(arch, os.path.basename(SRC))
    if os.path.exists(dst_old):
        os.remove(SRC)                      # 已经有一份归档了，根目录这份删掉
        print('归档里已有旧表，根目录副本已删：' + os.path.basename(SRC))
    else:
        shutil.move(SRC, dst_old)
        print('旧表已移入 归档_数据表/' + os.path.basename(SRC))


if __name__ == '__main__':
    main()
