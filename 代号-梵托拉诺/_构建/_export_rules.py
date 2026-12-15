# -*- coding: utf-8 -*-
"""
_export_rules.py —— 把数据表导出成 rules.json（原型的唯一数据源）

为什么要有它：
    规则书、数据表、骨架三份文档靠人手对齐，已经错过 5 次
    （囚禁 +3、截短 3 伤、防弹 X、夺取、非法值）。
    从这一步起，凡是「数值」一律以 rules.json 为准，文档只写话术。

用法：
    python _构建/_export_rules.py          # 读 数据表-*.xlsx（自动取版本号最大的）
    产出：产出/rules.json

同时做一致性体检（不通过会打印 FAIL，退出码 1）：
    1. 14 个区、邻接必须对称
    2. 全城基础容量 == 30
    3. 动作条数 == 22（冻结项；v1.5.0 加了「戒备」）
    4. 「一次性」判定：每处用法都标「消耗」才进一次性清单
    5. 物品里出现「装备」用法的，必须写明部位
    6. 角色自带的装备必须都在物品表里
    7. 会真的造成伤害的物品，其「伤害类型」必须在「伤害类型」页里
"""
import json
import os
import re
import sys
import glob
import datetime

import openpyxl

# bat 里是 chcp 936，cmd 按 GBK 解码。不要强行改成 utf-8（会乱码），
# 只保证遇到编不出的字符时变成 ? 而不是整个构建崩掉。
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(errors='replace')

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)

DENSITY_CAP = {'密集': 3, '一般': 2, '稀疏': 1}      # 舆论容量 = 人口密度
NEWSPAPER_BONUS = 1                                   # 报社 +1
EXPECT_DISTRICTS = 14
EXPECT_ACTIONS = 22                                   # 冻结项（§5.2，v1.2：建筑用法移出动作表；v1.5.0 +戒备）
EXPECT_BASE_CAP = 28        # 14 区人口容量合计（不含报社）
EXPECT_FULL_CAP = 30        # 含两座报社

FAILS = []


def fail(msg):
    FAILS.append(msg)


def pick_sheet_file():
    files = glob.glob(os.path.join(ROOT, '数据表-梵托拉诺-v*.xlsx'))
    if not files:
        raise SystemExit('找不到数据表')

    def ver(p):
        m = re.search(r'v(\d+)\.(\d+)\.(\d+)', os.path.basename(p))
        return tuple(int(x) for x in m.groups()) if m else (0, 0, 0)

    files.sort(key=ver)
    return files[-1]


def rows(ws, header_row=3):
    """按表头取值，返回 [dict]。

    数据表的纪律是「一行一个用法，多用法合并名称单元格」，
    所以纵向合并的区域要向下填充，否则第二行起名称会是 None。
    """
    hdr = [ws.cell(row=header_row, column=c).value for c in range(1, ws.max_column + 1)]
    hdr = [str(h).strip() if h else '' for h in hdr]
    # 表头大小写不统一过一次（「角色」页的 id 列曾被打成「ID」），
    # 那会让 id 读成空、然后刷出 14 条「缺 id」。统一成小写，人工也不用记。
    hdr = ['id' if h == 'ID' else h for h in hdr]

    # 纵向合并 → 逐格填充左上角的值
    fills = []
    for rng in ws.merged_cells.ranges:
        if rng.min_col != rng.max_col:
            continue                      # 横向合并（标题行）不管
        top = ws.cell(row=rng.min_row, column=rng.min_col).value
        for r in range(rng.min_row + 1, rng.max_row + 1):
            fills.append((r, rng.min_col, top))

    out = []
    for r in range(header_row + 1, ws.max_row + 1):
        vals = [ws.cell(row=r, column=c).value for c in range(1, ws.max_column + 1)]
        for (fr, fc, tv) in fills:
            if fr == r:
                vals[fc - 1] = tv
        if not any(v not in (None, '') for v in vals):
            continue
        d = {}
        for h, v in zip(hdr, vals):
            if not h:
                continue
            d[h] = ('' if v is None else str(v).strip())
        out.append(d)
    return out


INITIAL_ANNOT = {'已装备': 'equipped', '未装备': 'unequipped', '仅警方': 'police', '仅黑方': 'mafia'}


def parse_initial(text):
    """「角色」页「初始物品」列 → 结构化清单（v1.5.17 起）。
    语法：逗号或分号分隔；每项可带全角/半角括号注记，多个注记用逗号隔开：
      · 已装备（默认）／未装备
      · 仅警方／仅黑方（按这名角色本局所在阵营筛）
    例：手枪；搜查证（已装备，仅警方）；假证件（已装备，仅黑方）
    导出成 ASCII 字段，JS 不用碰中文注记（散落文案闸门不涨）。"""
    out = []
    text = (text or '').strip()
    if not text or text == '无':
        return out
    # 只在括号外切分隔符（「搜查证（已装备，仅警方）」里的逗号是注记的分隔）
    parts, buf, depth = [], '', 0
    for ch in text:
        if ch in '（(':
            depth += 1
        elif ch in '）)':
            depth = max(0, depth - 1)
        if depth == 0 and ch in '，,；;':
            parts.append(buf); buf = ''
        else:
            buf += ch
    if buf.strip():
        parts.append(buf)
    for part in parts:
        part = part.strip()
        if not part or part == '无':
            continue
        notes = []

        def grab(m):
            notes.extend([x.strip() for x in re.split(r'[，,、]', m.group(1)) if x.strip()])
            return ''

        rem = re.sub(r'[（(]([^（）()]*)[）)]', grab, part).strip()
        cnt = 1
        m = re.match(r'^(.*?)\s*[×xX]\s*(\d+)$', rem)
        if m:
            nm, cnt = m.group(1).strip(), int(m.group(2))
        else:
            nm = rem
        equipped, only = True, None
        for note in notes:
            kind = INITIAL_ANNOT.get(note)
            if not kind:
                fail(f'「初始物品」的注记「{note}」不认识（只认 已装备／未装备／仅警方／仅黑方）：{part}')
                continue
            if kind == 'equipped':
                equipped = True
            elif kind == 'unequipped':
                equipped = False
            else:
                only = kind
        out.append({'item': nm, 'n': cnt, 'equipped': equipped, 'only': only})
    return out


def main():
    src = pick_sheet_file()
    wb = openpyxl.load_workbook(src, data_only=True)
    ver = re.search(r'v\d+(?:\.\d+)*', os.path.basename(src)).group(0)

    # ---------------- 地区（邻接是权威数据，来自 _adj.json） ----------------
    adj = json.load(open(os.path.join(BASE, '_adj.json'), encoding='utf-8'))

    # 密度与建筑：从 _build2.py 的 META 里抠（那才是渲染用的真数据）
    build_src = open(os.path.join(BASE, '_build2.py'), encoding='utf-8').read()
    meta = {}
    for m in re.finditer(r"'([^']+)':\s*dict\(dense=(\w+),\s*bldg=\[([^\]]*)\]", build_src):
        name, dense, bldg = m.group(1), m.group(2), m.group(3)
        meta[name] = (dense, [b.strip().strip("'\"") for b in bldg.split(',') if b.strip()])

    # _build2.py 里写的是变量名 DENSE/MID/THIN
    DENSE_ALIAS = {'DENSE': '密集', 'MID': '一般', 'THIN': '稀疏'}

    districts = []
    for name, nb in adj.items():
        dense, bldg = meta.get(name, (None, []))
        if dense is None:
            fail(f'区「{name}」在 _build2.py 里找不到密度')
            dense = '稀疏'
        dense = DENSE_ALIAS.get(dense, dense)
        districts.append({
            'id': name,
            'name': name,
            'density': dense,
            'baseCapacity': DENSITY_CAP[dense],
            'newspaperBonus': NEWSPAPER_BONUS if '报社' in bldg else 0,
            'buildings': bldg,
            'adjacent': nb,
        })

    # 邻接对称
    for d in districts:
        for n in d['adjacent']:
            if d['id'] not in adj.get(n, []):
                fail(f'邻接不对称：{d["id"]} → {n}，但 {n} 没有回指')
    if len(districts) != EXPECT_DISTRICTS:
        fail(f'区数 {len(districts)} ≠ {EXPECT_DISTRICTS}')

    base_cap = sum(d['baseCapacity'] for d in districts)
    full_cap = sum(d['baseCapacity'] + d['newspaperBonus'] for d in districts)
    if base_cap != EXPECT_BASE_CAP:
        fail(f'基础容量合计 {base_cap} ≠ {EXPECT_BASE_CAP}')
    if full_cap != EXPECT_FULL_CAP:
        fail(f'含报社容量合计 {full_cap} ≠ {EXPECT_FULL_CAP}')

    # 区的 ASCII 短名（slug）：数据层先就位。引擎和存档目前仍以中文区名作键
    # （邻接表、棋子位置 `c.dist`、存档文件里都是中文），改过去要连存档一起迁移，
    # 所以这里只把 slug 带上，不改键 —— 免得为了整洁把老存档全废掉。
    try:
        slug_of = {r['区名']: r.get('id', '') for r in rows(wb['地区'])}
    except Exception:
        slug_of = {}
    for d in districts:
        d['slug'] = slug_of.get(d['name'], '')
        if not d['slug']:
            fail(f'区「{d["name"]}」在「地区」页没有 id')

    # ---------------- 六张表 ----------------
    wb2 = wb
    action_rows = rows(wb2['动作'])
    # 「面板」那几行不是规则动作，只是动作面板上的入口（v1.3.0）：
    # 数据表里给它们留一行，是为了「面板上的每一格都查得到出处」。
    actions = [a for a in action_rows if a.get('类别') != '面板']
    if len(actions) != EXPECT_ACTIONS:
        fail(f'动作条数 {len(actions)} ≠ {EXPECT_ACTIONS}（冻结项）')

    # 动作面板：谁上、什么顺序，只看这两列（v1.3.0，取代 _play_ui.js 里手抄的一份）
    panel = []
    for a in action_rows:
        side = (a.get('面板') or '').strip()
        if side in ('双方', '警方', '黑方'):
            try:
                order = int(float(a.get('顺序') or 0))
            except ValueError:
                order = 0
            panel.append({'id': a.get('id', ''), 'name': a.get('动作', ''),
                          'side': side, 'order': order, 'kind': a.get('类别', '')})
    panel.sort(key=lambda x: (x['order'], x['name']))
    for p in panel:
        if not p['id']:
            fail(f'面板项「{p["name"]}」缺 id')
    if [p['order'] for p in panel] != list(range(1, len(panel) + 1)):
        fail('面板的「顺序」列必须是 1,2,3… 不重复不留空：'
             + str([p['order'] for p in panel]))

    roles = rows(wb2['角色'])
    items = rows(wb2['物品'])
    for rl in roles:
        rl['initial'] = parse_initial(rl.get('初始物品') or rl.get('自带装备') or '')
    keywords = rows(wb2['关键词'])
    buildings = rows(wb2['建筑'])

    # ---------------- 状态（v1.5.9 起进 rules.json） ----------------
    # 这一页 2026-12-11 才建，当时只给作者看；v1.6.24 起界面读它：
    # 名片的状态行、名片与功能栏的徽章、点徽章弹窗、帮助页「状态」组、地图图例。
    # 所以这里顺手把中文列名翻成 ASCII 键 —— 界面只碰 ASCII，
    # 改中文列名不会再把界面打穿（也给将来做多语言留了缝）。
    # 名字（v1.5.10）：长在名字旁边的小记号 —— 只放**身份**（明置／暗置）。
    # 徽章那一排留给「此刻的处境」：被震慑、昏迷、受保护、正在监视、失踪。
    # 这样排的理由：同一张名片上，身份和处境并排会被读成同一类，
    # 而「他是明置的」和「他现在被震慑」回答的是两个不同的问题。
    # 位置只有三个值（v1.5.14 收窄，第 2-2 轮用户：「凭直觉，这个位置列可能有必要收窄」）：
    #   名字＝名字旁的小记号（只给身份）／徽章＝名片上那一排里的一颗（其余处境全在这儿）／
    #   名词＝只进帮助页。
    # 以前还有「状态行」「两者」：徽章栏与状态行合并之后，三档的落点完全一样，
    # 留着只是同义词。**旧表照样能导**（见下面的 ST_POS_ALIAS）—— 收列不该让老文件打不开。
    ST_POS = ('徽章', '名字', '名词')
    # 中文是给人读的，ASCII 是给代码认的 —— 界面只认 `posKind`，
    # 于是「改一个位置的叫法」不会再把几处 `=== '名字'` 悄悄弄坏
    # （也给多语言留了缝：换个语言翻 ST_POS 的键就行）。
    ST_POS_KEY = {'徽章': 'badge', '名字': 'name', '名词': 'noun'}
    # 已废的两档 → 归到「徽章」。不报错：它们说的是同一件事，只是老表里还写着。
    ST_POS_ALIAS = {'状态行': '徽章', '两者': '徽章'}
    states = []
    for s in rows(wb2['状态']):
        nm = (s.get('状态') or '').strip()
        if not nm:
            continue
        pos = (s.get('位置') or '').strip() or '徽章'
        pos = ST_POS_ALIAS.get(pos, pos)          # 老表里的「状态行／两者」当成「徽章」
        if pos not in ST_POS:
            fail(f'状态「{nm}」的「位置」只能写 {"／".join(ST_POS)}，现在是「{pos}」')
        note = (s.get('说明') or '').strip()
        if not note:
            fail(f'状态「{nm}」没有「说明」—— 点徽章会弹出空框')
        states.append({
            'id': (s.get('id') or '').strip(),
            'name': nm,
            'badge': (s.get('徽章') or '').strip(),
            'line': (s.get('状态行') or '').strip(),
            'color': (s.get('徽章色') or '').strip(),
            'pos': pos,
            'posKind': ST_POS_KEY[pos],
            'note': note,
            'end': (s.get('结束条件') or '').strip(),
        })
    seen_st = {}
    for s in states:
        if not s['id']:
            fail(f'状态「{s["name"]}」缺 id')
        if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*', s['id']):
            fail(f'状态「{s["name"]}」的 id「{s["id"]}」不是纯 ASCII（字母开头，只许 a-z 0-9 - _）')
        if s['id'] in seen_st:
            fail(f'状态的 id「{s["id"]}」被「{seen_st[s["id"]]}」和「{s["name"]}」同时占用')
        seen_st[s['id']] = s['name']
    # 市场页有两行说明（A1/F1 与 A2/F2 的标题与总述），表头在第 4 行。
    # 用默认的 3 会把「合计 13 件…」那行当表头，于是每一条货都挂在同一个长键上 ——
    # 安静地导出一堆垃圾，游戏里黑市/公开市场就成了空的。
    market = rows(wb2['市场'], header_row=4)
    bonus_actions = rows(wb2['附赠动作'])

    # ---------------- 伤害类型（v1.4.0 独立成页） ----------------
    # 以前这段硬编码在 constants 里，同时在「关键词」页还有一份小方阵，
    # 两处各自漂移。现在只有这张表是真源；constants.damageTypes 由它生成。
    damage_types = {}
    dmg_rows = rows(wb2['伤害类型'])
    for d in dmg_rows:
        name = d.get('名称', '').strip()
        if not name:
            continue
        if name in damage_types:
            fail(f'伤害类型「{name}」重复')
            continue
        block = d.get('防具挡不挡', '').strip()
        if block not in ('挡', '不挡'):
            fail(f'伤害类型「{name}」的「防具挡不挡」只能写 挡／不挡，现在是「{block}」')
        # 「市政厅减不减」这一列 v1.4.2 起删了：市政厅不再是「按类型减伤」，
        # 而是一个只保护警方的「受保护」光环（见 constants.protected）。
        damage_types[name] = {
            'id': d.get('id', '').strip(),
            'blockedByArmor': block == '挡',
            'sources': d.get('谁造成', '').strip(),
            'note': d.get('边界与易错点', '').strip(),
        }
    if not damage_types:
        fail('「伤害类型」页是空的')
    # 每个会真的造成伤害的用法，都必须填一个表里存在的类型。
    # 「—」和空值以前被当成「没类型」，其实那会让防具与减伤都静默失效。
    for it in items:
        eff = it.get('效果', '')
        if not re.search(r'\d+\s*点[^。]{0,12}伤害', eff):
            continue
        t = (it.get('伤害类型') or '').strip()
        if t not in damage_types:
            fail(f'物品「{it.get("名称", "")}·{it.get("用法", "")}」会造成伤害，'
                 f'但伤害类型是「{t}」——应填 {"／".join(damage_types)} 之一')

    # ---------------- id 纪律（v1.3.0） ----------------
    # 中文名是显示名，id 才是键。id 必须：非空、纯 ASCII、同类内唯一。
    # id 还要写成英文的正式写法 —— 将来做多语言时，id 不跟着显示名走。
    for label, table, strict in (('角色', roles, True), ('物品', items, True),
                                 ('动作', actions, True), ('建筑', buildings, True),
                                 ('关键词', keywords, True),
                                 ('伤害类型', dmg_rows, True),
                                 ('附赠动作', bonus_actions, True)):
        seen = {}
        names = []
        for row in table:
            nm = (row.get('名称') or row.get('动作') or row.get('建筑')
                  or row.get('关键词') or row.get('附赠动作'))
            if not nm:
                continue
            if nm in names:
                continue
            names.append(nm)
            hid = (row.get('id') or '').strip()
            if not hid:
                if strict:
                    fail(f'{label}「{nm}」缺 id')
                continue
            if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*', hid):
                fail(f'{label}「{nm}」的 id「{hid}」不是纯 ASCII（字母开头，只许 a-z 0-9 - _）')
            if hid in seen:
                fail(f'{label} 的 id「{hid}」被「{seen[hid]}」和「{nm}」同时占用')
            seen[hid] = nm

    # 一次性判定：每处用法都含「消耗」
    # 把「一行一个用法」合并成「一件物品的全部用法」
    by_item = {}
    for it in items:
        by_item.setdefault(it['名称'], []).append(it)

    once_list = []
    for name, usages in by_item.items():
        all_consume = all('**消耗**' in u.get('效果', '') for u in usages)
        if all_consume:
            once_list.append(name)
    rulebook = sorted(glob.glob(os.path.join(ROOT, '规则书-v*.md')),
                      key=lambda p: tuple(int(x) for x in re.search(r'v(\d+(?:\.\d+)*)', p).group(1).split('.')))[-1]
    declared = [x.strip() for x in
                re.search(r'→ ?(.+?)。', open(rulebook, encoding='utf-8').read()
                          .split('**什么算「一次性」**')[1]).group(1).split('·')]
    declared = [d.strip() for d in declared if d.strip()]
    if set(once_list) != set(declared):
        fail(f'一次性清单不一致：json={sorted(set(once_list))} 规则书={sorted(set(declared))}')

    # 装备用法必须写部位
    for it in items:
        if '装备' in it.get('使用方式', '') and '（' not in it.get('效果', ''):
            fail(f'物品「{it["名称"]}」标了装备用法，但效果里没写部位「装备（X）：Y」')

    # 角色初始物品必须在物品表里
    names = {i['名称'] for i in items}
    for rl in roles:
        for it in rl.get('initial') or []:
            if it['item'] not in names:
                fail(f'角色「{rl["名称"]}」初始物品「{it["item"]}」，但物品表里没有')

    # ---------------- 常量（规则书里的数，只能手写在这） ----------------
    constants = {
        'daysTotal': 10,                       # §3
        'roundsPerDay': 2,                     # §3
        'activationsPerRound': 2,              # §3
        'movePerActivation': 1,                # §5
        'itemsHeldMax': 3,                     # §6.9.2
        'armorSlots': ['护甲', '头盔'],          # §6.9.3
        'speech': {'base': 2, 'mayorWithCamera': 3, 'needDay': True, 'costCapacity': 1},   # 任何警察 +2；市长被摄像看见 +3
        'intimidate': {'light': {'opinion': -2, 'capacity': 1},
                       'heavy': {'opinion': -3, 'capacity': 2},
                       'oncePerDistrict': True},
        'imprison': {'普通': 1, '高级': 2, '关键': 5},   # §10.4　临时囚禁（警察局／窝点）按角色层级
        'imprisonPrison': {'普通': 2, '高级': 4, '关键': 10},  # 第 2-3 轮：囚入监狱（永久）翻倍
        'rescueRefund': {'police': -1, 'mafia': 1},  # 警方 −N−1（再 −1）／黑方只保留 1 点
        # 第 2-3 轮改口径：这两格保留旧键名（兼容断言），含义变成 ——
        #   killOpinion：一个黑方角色死亡（不是死于炸药、未正被囚禁在警察局）→ 警方 +1
        #   ransomExtra：一个警方角色死亡、且正被囚禁在黑方窝点 → 警方额外 +1
        'killOpinion': 1,
        'ransomExtra': 1,
        # 非法值不再单列一张罚款表 —— 它就在「物品」页的那一列里。
        # 原来这里有一份 {毒针:1, 截短霰弹枪:3}，既没人读、又漏了弹簧刀，
        # 是 v1.4.0 清掉的 «第二份真源»。
        'destroyIllegalBonus': 1,
        # v1.6.2 · D1 方案甲：支持度 += N − 4（N＝血债格数）。
        # 第 2-3 轮（2026-12-15）把上面这句有歧义的话说清：
        #   当血债增加时，如果增加到的是 7 或更高，警方支持度固定 +3，
        #   而不是 +4 或更多（也不是不加任何支持度）。
        # 换成这张表的写法（引擎里是 support -= 游码）就是游码 = 4 − N：
        # N = 1..7 → 3, 2, 1, 0, −1, −2, −3；N ≥ 8 取第 7 格 → 每次仍 +3。
        # 累计：−3, −5, −6, −6, −5, −3, 0，之后每格继续 +3。
        # 「麻木」从第 3 格挪到第 4 格（增量 0），第 5 格开始反弹 ——
        # 这样第 3 格还疼（−1），和它那一格的「民众举报」同向。
        'bloodDebtCurve': [0, 3, 2, 1, 0, -1, -2, -3],   # 血债 0..7 → 游码（正＝向黑方）
        'bloodDebtCap': 3,                              # 游码封顶；血债 7 或更高时每次仍 +3（只作口径）
        # 管控只剩「摄像」一种；盘查／封锁／宵禁 v1.2 已删，不再留空壳键
        'control': {'摄像': -1},
        'controlSlots': 3,
        'money': {'start': 10, 'kingFree': 1, 'pawnFree': 3, 'specialCostX2': True},
        'explosive': {'selfDamageKillUser': True, 'radius': 'district', 'damage': 4,
                      'lethal': '高致命', 'mafiaOnly': True},
        # v1.1：伤害类型。防具只挡「枪弹」，减伤（市政厅）只对「枪弹／爆炸」。
        # v1.4.0：不再写在这儿 —— 由「伤害类型」页生成（见上面 damage_types）。
        'damageTypes': damage_types,
        # 建筑 id → 名字。界面要用「邮局」「市场」去判断状态时，从这里取，
        # 不在 JS 里抄第二份中文名（散落文案闸门只降不升）。
        'buildingNames': {b['id']: b['建筑'] for b in buildings},
        # v1.1：支持度（取代游码/民意）。正=偏警方，负=偏黑帮
        'support': {'start': 0, 'zeroWinsPolice': True,
                    'speech': {'base': 2, 'mayorWithCamera': 3},
                    'intimidate': {'light': -2, 'heavy': -3}},
        # v1.1：演讲 +3 需摄像覆盖且监控中心有人守
        'camera': {'coverageDistricts': 3, 'centerMustBeInsideCoverage': True,
                   'centerIsSecret': True, 'oneCenterCanServeMany': True},
        # v1.1：「整次激活」的两件事
        # v1.2：回合＝激活 / 休养（取代「空过」与「整次激活」）
        # 「谁能休养」的真源是引擎 canRest()（v1.3.1 起震慑／警察局囚禁者也能休养）。
        # 这里原来有一份 cannotPick 名单写着「震慑、被囚禁不能选」——与实现相反，
        # 且没人读它。删掉，别再让两处说法打架。
        'rest': {'heal': 1, 'healAtHospital': 'full', 'curesStun': True},
        # v1.2：胜利条件（全灭已删，改投降）
        'victory': {'decapitation': True, 'election': True, 'surrender': True,
                    'totalAnnihilation': False,
                    'decapitationBeatsElection': True, 'bothDecapitation': 'draw'},
        # v1.2：演讲后获得「安保」（到当天结束，枪弹/爆炸 −1）
        # 唯一的减伤，做成一个状态（v1.4.2）。
        # 以前是「按伤害类型减」，于是「市政厅 + 演讲」会叠成 −2，
        # 而且要在两处分别记「哪些类型减」。现在是布尔状态 + 一张例外表。
        'protected': {'reduction': 1,
                      'except': ['毒素'],
                      'until': '演讲到天结束／戒备满一轮',
                      'stackable': False,
                      'auraDistrict': '钟楼',
                      'auraBuilding': '市政厅',
                      'auraSide': 'police'},
        # 「危险」：和「受保护」完全对称的加伤。目前**没有任何来源**
        # （留着的入口只有调试面板），加它是为了让「市政厅以后能不能给黑方
        # 上一层危险」这件事有地方落笔 —— 到那天只需要加一个来源，不用改算法。
        'endangered': {'increase': 1,
                       'except': ['毒素'],
                       'stackable': False,
                       'sources': []},
        # v1.2：伤害结算顺序（数字版按这个算）
        'damageOrder': ['取值', '伤害修正', '防具吸收', '进生命', '判结果'],
        # v1.2：血债（被挡住也算；窝点囚禁 +1）
        # 第 2-3 轮：警方角色死亡 → 按层级 +1/+2/+5（任意原因）；旧键 keyFigureHit 仍是
        # 对关键角色的「一次伤害事件 +1」。
        'bloodDebt': {'keyFigureHit': 1, 'keyFigureHitEvenIfPrevented': True,
                      'imprisonPoliceAtHideout': 1,
                      'policeDeath': {'普通角色': 1, '高级角色': 2, '关键角色': 5}},

    }

    out = {
        'meta': {
            'version': ver,
            'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
            'source': os.path.basename(src),
            'note': '本文件由 _构建/_export_rules.py 自动生成；数值以此为准，文档只写话术。',
        },
        'constants': constants,
        'districts': districts,
        'roles': roles,
        'actions': actions,
        'panel': panel,
        'bonusActions': bonus_actions,
        'items': items,
        'keywords': keywords,
        'states': states,
        'buildings': buildings,
        'market': market,
        'checks': {
            'districts': len(districts),
            'baseCapacity': base_cap,
            'fullCapacity': full_cap,
            'actions': len(actions),
            'panel': len(panel),
            'bonusActions': len(bonus_actions),
            'damageTypes': len(damage_types),
            'items': len(by_item),
            'itemUsages': len(items),
            'onceOnlyItems': once_list,
        },
    }

    os.makedirs(os.path.join(ROOT, '产出'), exist_ok=True)
    dst = os.path.join(ROOT, '产出', 'rules.json')
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=2)

    print(f'源：{os.path.basename(src)}  →  产出/rules.json')
    print(f'  区 {len(districts)}　动作 {len(actions)}　角色 {len(roles)}　'
          f'物品 {len(by_item)} 件（{len(items)} 个用法）　建筑 {len(buildings)}')
    print(f'  基础容量 {base_cap}（含报社 {full_cap}）')
    print(f'  一次性（{len(once_list)} 件）：{"、".join(once_list)}')
    if FAILS:
        print('\n=== 体检未通过 ===')
        for f_ in FAILS:
            print('  FAIL  ' + f_)
        sys.exit(1)
    print('\n=== 体检全部通过 ===')


if __name__ == '__main__':
    main()
