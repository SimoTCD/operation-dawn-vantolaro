# -*- coding: utf-8 -*-
"""数据表 v0.6.5 -> v0.7.0
1) 宣讲 -> 演讲
2) 地区/区域/区 三词互通，优先「地区」「区」
3) 教堂换效果（教区档案）；仓库 -> 市场（两个供应堆）；咖啡馆 -> 酒馆
4) 新增「市场」页签
5) 粗体只留「特性/子特性名」与「关键词」，其余全部去粗
"""
import os, re, math, shutil
from copy import copy
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '数据表-梵托拉诺-v0.6.5.xlsx')
DST = os.path.join(ROOT, '数据表-梵托拉诺-v0.7.0.xlsx')
shutil.copy(SRC, DST)

wb = load_workbook(DST)

# ---------------------------------------------------------------- 工具
KEYWORDS = {'消耗', '暗袭', '防弹', '防弹 2', '防弹 4', '防弹 X', '监控网', '无视防弹'}

def strip_bold(text):
    """只保留关键词与「能力名。」两类的粗体。"""
    if not isinstance(text, str) or '**' not in text:
        return text
    def sub(m):
        inner = m.group(1)
        if inner in KEYWORDS:
            return m.group(0)
        if inner.endswith('。') and len(inner) <= 9:   # 建筑能力名，如「市长驻地。」
            return m.group(0)
        return inner
    return re.sub(r'\*\*(.+?)\*\*', sub, text)

def term(text):
    """术语替换：同区域 -> 同区；相邻区域 -> 邻区；其余「区域」-> 「地区」"""
    if not isinstance(text, str):
        return text
    text = text.replace('宣讲', '演讲')
    text = text.replace('**无视防弹**', '无视**防弹**')
    text = text.replace('同区域', '同区')
    text = text.replace('相邻区域', '邻区')
    text = text.replace('区域', '地区')
    return text

def fix(text):
    return strip_bold(term(text))

def reheight(ws, widths, start=4, per=2.1, line=16, pad=8, lo=28, hi=170):
    for r in range(start, ws.max_row + 1):
        lines = 1
        for j, w in enumerate(widths, start=1):
            v = ws.cell(row=r, column=j).value
            if v is None or v == '':
                continue
            n = 0
            for part in str(v).split('\n'):
                n += max(1, math.ceil(len(part) / max(4, int(w / per))))
            lines = max(lines, n)
        ws.row_dimensions[r].height = min(hi, max(lo, lines * line + pad))

# ---------------------------------------------------------------- 1. 全表去粗 + 术语
for n in wb.sheetnames:
    ws = wb[n]
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str):
                c.value = fix(c.value)

# ---------------------------------------------------------------- 2. 说明页
ws = wb['说明']
ws['A2'].value = ('v0.7.0  |  2026-11-30 03:10 (北京时间)  |  '
                  '宣讲→演讲 · 术语「地区／区域／区」互通 · 教堂换效果（教区档案）· 仓库→市场（公开市场／黑市两堆）· 咖啡馆→酒馆 · 新增「市场」页 · 粗体收敛')
ws['A3'].value = ('本轮改：① 市长特性改为「在没有特殊建筑的地区演讲，游码额外 +1」（已在角色页）；'
                  '② 记者「报道」改为「明置一个正被己方监视的敌方角色；随后若记者所在地区没有报社，明置记者」；'
                  '③ 教堂删除「避难」，改为「教区档案」；④ 仓库改为市场，两个供应堆写进新的「市场」页；'
                  '⑤ 粗体只用于特性名与关键词。')

def setkv(ws, key, val, row=None):
    for r in range(1, ws.max_row + 1):
        v = ws.cell(row=r, column=1).value
        if isinstance(v, str) and v.startswith(key):
            ws.cell(row=r, column=1).value = key
            ws.cell(row=r, column=2).value = val
            return r
    return None

setkv(ws, '这是什么',
      '本游戏所有数值与文本的唯一维护入口。八张页签：角色 · 动作 · 道具与武器 · 关键词 · 建筑 · 市场 · 版图（外加本页）。')
setkv(ws, '术语纪律',
      '明置／暗置是状态，也兼作动词；潜藏是唯一的「自己变暗置」的动作。已废止：曝光、隐匿、暴露、在案、羁押、关押、抽象行动、棋子（改称角色）、宣讲（改称演讲）。'
      '地区／区域／区三词同义，可互通；优先写「地区」或「区」（同区、邻区）。')
setkv(ws, '恐吓上限',
      '每区一局只能喊 1 次 → 7 个 ≥2 格区重喊（−21）＋ 4 个 1 格区轻喊（−8）＝上限 −29，共 11 次喊话。'
      '（钟楼·车站·新城都禁喊——三座特殊建筑所在地区）现实是 −27：① 窝点若在 1 格区，那一次永远不能喊（会明置教父）；'
      '② 喊话是就地动作，喊 11 个地区要走 4–6 步。第 6 轮推演实测 −27。')
setkv(ws, '布置',
      '教父必须开局在窝点；其余黑方角色的初始区不得在含特殊建筑的地区（钟楼／车站／新城）。窝点本身也不能在特殊建筑区。'
      '→ 直接后果：窝点几乎必然落在 4 个 1 格区（墓园／烟囱区／河湾／货场）之一，否则等于白丢 1 点恐吓额度。'
      '墓园（教堂＝教区档案）与河湾（市场＝可逛）是两个最自然的选择。')
setkv(ws, '空行',
      '蓝色分组列（阵营／类别）是视觉分隔用的，不是合并单元格。动作表共 23 条：通用 7 · 阵营 5 · 道具 6 · 角色 2 · 建筑 3（救治·打听·逛市场）。'
      '避难、过夜是被动，已移到「建筑」页，不再占动作表的位置。')

# 补一行：市场
last = ws.max_row
src_row = 5
r = last + 1
for col in (1, 2):
    s = ws.cell(row=src_row, column=col); d = ws.cell(row=r, column=col)
    d.font = copy(s.font); d.fill = copy(s.fill); d.border = copy(s.border); d.alignment = copy(s.alignment)
ws.cell(row=r, column=1).value = '市场'
ws.cell(row=r, column=2).value = (
    '4 座市场，共用两个供应堆：公开市场 9 件、黑市 5 件。警方只能逛公开市场；黑方两家都能逛，但黑市全局只开一次。'
    '取走不补，取一件花一个动作。详见「市场」页。')
ws.row_dimensions[r].height = 46

# 修 布置 行的样式（之前误抄了标题样式）
for r in range(5, ws.max_row + 1):
    a = ws.cell(row=r, column=1); b = ws.cell(row=r, column=2)
    a.font = copy(ws.cell(row=5, column=1).font)
    a.alignment = copy(ws.cell(row=5, column=1).alignment)
    b.font = copy(ws.cell(row=5, column=2).font)
    b.alignment = copy(ws.cell(row=5, column=2).alignment)
ws.column_dimensions['B'].width = 139.8
for r in range(5, ws.max_row + 1):
    v = str(ws.cell(row=r, column=2).value or '')
    lines = max(1, math.ceil(len(v) / 66))
    ws.row_dimensions[r].height = max(24, lines * 16 + 8)

# ---------------------------------------------------------------- 3. 角色页
ws = wb['角色']
cols = {ws.cell(row=3, column=c).value: c for c in range(1, ws.max_column + 1)}
for r in range(4, ws.max_row + 1):
    name = ws.cell(row=r, column=1).value
    if name == '市长':
        ws.cell(row=r, column=cols['特性']).value = '在没有特殊建筑的地区演讲时，游码额外 +1。'
    if name == '记者':
        ws.cell(row=r, column=cols['特性']).value = (
            '特殊动作「报道」：明置一个正被己方监视的敌方角色。随后，若记者所在地区没有报社，明置记者。')
        ws.cell(row=r, column=cols['设计意图']).value = (
            '1 血，脆得像纸。他是把一个人钉在报纸上的最短路径——在报社里报道不必露脸，不在报社就得站到灯下。'
            '所以警方得先占住报社，或者接受记者一次性报废。')
    if name == '马仔':
        ws.cell(row=r, column=cols['设计意图']).value = (
            '纯身体。黑方的兵比警方更该用来试探——他死了只值 1 点血债，而试探出来的位置很值钱。'
            '注意：马仔不能制伏任何人（没有绳索）。名字待定：马仔／爪牙／喽啰。')
reheight(ws, [10, 7, 6, 6, 6, 20, 40, 16, 12, 46, 6], start=4, hi=150)

# ---------------------------------------------------------------- 4. 动作页
ws = wb['动作']
ws['A2'].value = ('v0.7.0  |  2026-11-30 03:10 (北京时间)  |  '
                  '演讲（原宣讲）· 报道对齐角色页 · 取装备→逛市场（公开市场／黑市）· 打听改在酒馆')
C = {ws.cell(row=3, column=c).value: c for c in range(1, ws.max_column + 1)}

def setrow(ws, key, mapping):
    for r in range(4, ws.max_row + 1):
        if ws.cell(row=r, column=1).value == key:
            for k, v in mapping.items():
                ws.cell(row=r, column=C[k]).value = v
            return r
    return None

setrow(ws, '演讲', {
    '效果': '明置自己；占用本地区 1 格舆论容量；游码 +2（市长在无特殊建筑的地区 +3）。',
    '前提与限制': '只能昼间使用；本地区舆论容量须 ≥1（0 格时不能演讲）。',
    '备注': '警方每轮最多 1 次（昼只有一个警方回合）。演讲必然明置演讲者——+2 是靠露脸换的，这也正是黑方优先杀演讲者的理由。',
})
setrow(ws, '报道', {
    '目标': '一个正被己方监视的敌方角色',
    '效果': '使目标明置。随后，若记者所在地区没有报社，明置记者。',
    '前提与限制': '目标须可被选择（正被己方监视）。',
    '备注': '它不是搜索动作——它是把「监视」钉成「明置」（监视会丢，明置不会）。在报社里报道可以不留名，不在报社就得站到灯下；记者只有 1 血。',
})
setrow(ws, '打听', {'谁可执行': '在酒馆的任何角色'})
setrow(ws, '取装备', {
    '动作': '逛市场',
    '谁可执行': '在市场的任何角色',
    '效果': '从对应供应堆里挑一件道具拿走（自己挑，不随机）。',
    '前提与限制': '警方只能逛公开市场；黑方可以逛公开市场，也可以逛黑市。黑市全局只能被进入 1 次。货物取走不补。',
    '备注': '市场是这个城市的杂货铺：台面上摆着轻货，柜台下压着硬货。黑市那一趟只能走一次，所以它是一笔买卖，不是日常补给。',
})
reheight(ws, [12, 10, 20, 26, 52, 40, 44], hi=170)

# ---------------------------------------------------------------- 5. 建筑页
ws = wb['建筑']
ws['A2'].value = '建筑是「类型」不是「个体」：城里四座市场，规则完全一样。你只需要记这 9 种。'
for r in range(4, ws.max_row + 1):
    v = ws.cell(row=r, column=1).value
    if v == '仓库':
        ws.cell(row=r, column=1).value = '市场'
    elif v == '咖啡馆':
        ws.cell(row=r, column=1).value = '酒馆'
C = {ws.cell(row=3, column=c).value: c for c in range(1, ws.max_column + 1)}

def setb(name, rule, note):
    for r in range(4, ws.max_row + 1):
        if ws.cell(row=r, column=1).value == name:
            ws.cell(row=r, column=C['规则']).value = rule
            ws.cell(row=r, column=C['备注']).value = note
            return r
    return None

setb('教堂',
     '1. **教区档案。**花一个动作，指定一个地区，得知该地区是否有敌方王。每座教堂每局只能被查一次。\n'
     '// 教堂保存着教区的婚丧嫁娶记录，神父知道谁住在哪条街。站着的人照样能被打——它不提供任何保护。',
     '替代了原来的「避难」（免死金牌，且与市政厅在钟楼叠成死角）。三座教堂 = 三次查询，'
     '警方得先用酒馆打听缩小范围，再把教堂用在最可疑的那一格。')

setb('市场',
     '1. **逛市场。**花一个动作，从公开市场堆或黑市堆里挑一件道具拿走（两堆见「市场」页）。\n'
     '// 台面上是轻货，柜台下是硬货。取走不补。警方只能逛公开市场；黑方两家都能逛；黑市全局只开一次。',
     '原来叫「翻找」（随机 3 选 1）——随机性会让刺杀线取决于运气，而且一个普通货仓里翻出毒针也不合理。'
     '改成两个固定供应堆之后，黑方的刺杀能力变成可计划、也可被对抗的。')

for r in range(4, ws.max_row + 1):
    if ws.cell(row=r, column=1).value == '酒馆':
        ws.cell(row=r, column=C['备注']).value = (
            '地中海的城市里，酒比咖啡好卖。规则一个字没改，只是换了块招牌。警方情报链的第一环。')
reheight(ws, [11, 9.3, 6, 25.6, 77.8, 11, 15, 44], hi=160)

# ---------------------------------------------------------------- 6. 版图页
ws = wb['版图']
ws['A2'].value = ('14 区 · 29 条街 · 图直径 5 步 · 20 座建筑 · 舆论容量全城 30 格。'
                  '「人口」只用来算容量，界面上只显示容量。')
for r in range(4, ws.max_row + 1):
    b = ws.cell(row=r, column=4).value
    if isinstance(b, str):
        ws.cell(row=r, column=4).value = b.replace('仓库', '市场').replace('咖啡馆', '酒馆')
reheight(ws, [10, 13, 11, 22, 11, 40, 76], hi=110)

# ---------------------------------------------------------------- 7. 新页签：市场
if '市场' in wb.sheetnames:
    del wb['市场']
ws = wb.create_sheet('市场', wb.sheetnames.index('建筑') + 1)
ws.sheet_view.showGridLines = False

W = {'A': 11, 'B': 15, 'C': 6, 'D': 46, 'E': 44, 'F': 9}
for k, v in W.items():
    ws.column_dimensions[k].width = v

def cell(r, c, v, style='body'):
    x = ws.cell(row=r, column=c)
    x.value = v
    if style == 'title':
        x.font = copy(wb['关键词']['A1'].font)
        x.alignment = copy(wb['关键词']['A1'].alignment)
    elif style == 'sub':
        x.font = copy(wb['关键词']['A2'].font)
        x.alignment = copy(wb['关键词']['A2'].alignment)
    elif style == 'head':
        x.font = copy(wb['关键词']['A3'].font)
        x.fill = copy(wb['关键词']['A3'].fill)
        x.alignment = copy(wb['关键词']['A3'].alignment)
        x.border = copy(wb['关键词']['A3'].border)
    else:
        x.font = copy(wb['关键词']['A4'].font)
        x.alignment = copy(wb['关键词']['A4'].alignment)
        x.border = copy(wb['关键词']['A4'].border)
    return x

ws.merge_cells('A1:F1'); ws.merge_cells('A2:F2')
cell(1, 1, '市场表', 'title')
cell(2, 1, '两个供应堆，全局共用，取走不补。警方只能逛公开市场；黑方两家都能逛，但黑市全局只开一次。'
            '每一次拿货花一个动作，货是自己挑的，不随机。', 'sub')
hdrs = ['堆', '道具', '件数', '用途', '为什么摆在这儿', '状态']
for i, h in enumerate(hdrs, 1):
    cell(3, i, h, 'head')
ws.row_dimensions[1].height = 26
ws.row_dimensions[2].height = 32
ws.row_dimensions[3].height = 24

rows = [
    ('公开市场', '绷带', 3, '治疗 1 点，消耗。', '药房柜台后面永远有一卷。', '暂定'),
    ('公开市场', '医疗包', 2, '治疗 1 点，可复用。', '五金店也卖急救箱。', '暂定'),
    ('公开市场', '手枪', 2, '2 点伤害，中致命。', '柜台下面的抽屉里有，问一句就有。', '暂定'),
    ('公开市场', '冲锋枪', 1, '短点射 2 点中致命／清空弹匣 3 点高致命（消耗）。', '这把是压箱底的，只有一把。', '暂定'),
    ('公开市场', '望远镜', 1, '可以监视邻区。', '渔具店的存货。', '暂定'),
    ('黑市', '毒针', 1, '3 点高致命，生命上限 −3，暗袭，消耗。', '黑市只为这一件开着，谁先到谁拿。', '暂定'),
    ('黑市', '截短霰弹枪', 1, '3 点伤害，高致命。', '锯短了才塞得进大衣。', '暂定'),
    ('黑市', '炸药', 1, '自爆 4 点高致命（使用者死亡）／炸毁一座普通建筑。', '恐怖分子那一包是自带的，这是第二包。', '暂定'),
    ('黑市', '轻型防弹衣', 1, '防弹 2。', '比命便宜。', '暂定'),
    ('黑市', '消音器', 1, '使用枪械的攻击都带暗袭。', '这一件卖得最贵，因为它卖的是「没人知道是谁」。', '暂定'),
]
r = 4
for row in rows:
    for i, v in enumerate(row, 1):
        cell(r, i, v)
    ws.row_dimensions[r].height = 34
    r += 1

r += 1
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
x = cell(r, 1, '合计 14 件：公开市场 9 件（双方共用，不限次数，取完即空）；黑市 5 件（只有黑方能进，一整局只能进 1 次，只能拿 1 件，其余四件烂在柜台上）。', 'sub')
x.alignment = copy(wb['关键词']['A2'].alignment)
ws.row_dimensions[r].height = 34

# ---------------------------------------------------------------- 8. 保存
wb.save(DST)
print('saved', DST)

# ---------------------------------------------------------------- 9. 自检
wb2 = load_workbook(DST)
print('sheets:', wb2.sheetnames)
for n in wb2.sheetnames:
    ws2 = wb2[n]
    n_bold = 0
    for row in ws2.iter_rows():
        for c in row:
            if isinstance(c.value, str) and '**' in c.value:
                n_bold += c.value.count('**') // 2
    print(f'  {n}: {ws2.max_row} 行, 粗体 {n_bold} 处')
ws2 = wb2['市场']
for row in ws2.iter_rows(values_only=True):
    if any(row):
        print('   |', ' | '.join('' if v is None else str(v)[:34] for v in row))
