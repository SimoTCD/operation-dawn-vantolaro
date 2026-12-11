# -*- coding: utf-8 -*-
"""文案定位器 —— 改裁判器里任何一句话之前，先问它「这句话在几个地方出现」。

用法（在项目根目录跑）：

    python _构建/_找文案.py 血债          # 搜「血债」，逐条列出现位置
    python _构建/_找文案.py 制伏 手枪      # 多个词：先列各自的命中，再列同时含全部词的行
    python _构建/_找文案.py --keys         # 列出所有「逻辑键」：改了要同步代码的名字
    python _构建/_找文案.py --where        # 列出七个文案来源各管什么

为什么需要它：裁判器的文案不是一个文件说了算，它散在七个地方
（TEXT 字典 / 界面层 / 引擎层 / 模板骨架 / 数据表 → rules.json / set 数据 / 地图数据）。
改一句话如果只改了其中一处，就会出现「界面上改了、日志里没改」这种半截状态。
这个脚本把七处一次搜完，并且会告诉你命中的那个词是不是「名字」（逻辑键）。
"""
import io
import json
import os
import re
import sys

# 不要强行改成 utf-8：bat 里是 chcp 936，cmd 按 GBK 解码。
# 强行写 utf-8 的话，体检的中文提示在 cmd 窗口里全是乱码 —— 报错了但没人看得懂。
# 用系统默认编码，只保证遇到编不出的字符时不崩。
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(errors='replace')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.path.join(ROOT, '_构建')


def _xlsx_name():
    """取版本号最大的数据表。写死文件名这件事过期过两次，不再写死。"""
    import glob
    fs = glob.glob(os.path.join(ROOT, '数据表-梵托拉诺-v*.xlsx'))

    def ver(p):
        m = re.search(r'v(\d+(?:\.\d+)*)', os.path.basename(p))
        return tuple(int(x) for x in m.group(1).split('.')) if m else (0,)

    return os.path.basename(max(fs, key=ver)) if fs else '数据表-梵托拉诺-v0.xlsx'

# 文案来源。改顺序会改变输出顺序 —— 按「从上游到下游」排：
# 先数据（改了会重新生成 rules.json）、再模板、再代码。
SOURCES = [
    ('../文案/界面.md',       '界面固定文案（唯一真源，构建时注入成 TEXT；改它）'),
    ('_play_template.html',  '页面骨架里的静态文字（标题、按钮、开局页）'),
    ('_play_ui.js',          '界面层：toast／对话框／选项／状态标签／单位'),
    ('_play_engine.js',      '引擎层：日志叙述 ＋ 「为什么不能这样做」的原因'),
    ('_sets.json',           '八套开局 set 的名字与一句话简介'),
    ('_build2.py',           '地图：区名、密度、区里有哪些建筑'),
    ('_adj.json',            '地图：区名（邻接表的键）'),
    ('../产出/rules.json',    '数据表导出物 —— 改这里没用，改 数据表-*.xlsx'),
    ('../' + _xlsx_name(), '数据表：角色／动作／附赠动作／物品／关键词／伤害类型／建筑／地区 的说明文字'),
]

# 这些是「名字」，同时也是代码里的键。改它们不是改文案，是改数据。
KEY_KINDS = [
    ('角色', 'roles', '名称'),
    ('动作', 'actions', '动作'),
    ('附赠动作', 'bonusActions', '附赠动作'),
    ('物品', 'items', '名称'),
    ('关键词', 'keywords', '关键词'),
    ('区', 'districts', 'name'),
    ('建筑', 'buildings', '建筑'),
]


def load_rules():
    p = os.path.join(ROOT, '产出', 'rules.json')
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return {}


def logical_keys(R):
    """所有「名字兼逻辑键」的词 → 它属于哪一类。"""
    out = {}
    for label, arr_key, name_key in KEY_KINDS:
        for x in (R.get(arr_key) or []):
            if not isinstance(x, dict):
                continue
            n = x.get(name_key) or x.get('名称') or x.get('id')
            if isinstance(n, str) and n:
                out.setdefault(n, set()).add(label)
    return out


def read_lines(path):
    if os.path.isabs(path):
        full = path
    elif path.startswith('../'):
        full = os.path.join(ROOT, path[3:])
    else:
        full = os.path.join(BASE, path)
    full = os.path.normpath(full)
    if not os.path.exists(full):
        return full, None
    try:
        raw = open(full, encoding='utf-8').read()
    except UnicodeDecodeError:
        return full, None
    return full, raw.split('\n')


def excerpt(line, word, pad=34):
    """把命中处周围切出来，前后各留一点上下文。"""
    i = line.find(word)
    if i < 0:
        return line.strip()[:110]
    a = max(0, i - pad)
    b = min(len(line), i + len(word) + pad)
    s = line[a:b].strip()
    return ('…' if a else '') + s + ('…' if b < len(line) else '')


def is_comment(line):
    st = line.strip()
    return st.startswith(('//', '#', '*', '/*', '<!--'))


def search_xlsx(full, words):
    """数据表是二进制，单独走 openpyxl —— 它才是角色／动作／物品说明文字的老家。"""
    try:
        import openpyxl
    except ImportError:
        return {w: [] for w in words}
    hits = {w: [] for w in words}
    try:
        wb = openpyxl.load_workbook(full, data_only=True)
    except Exception:
        return hits
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                v = cell.value
                if not isinstance(v, str):
                    continue
                for w in words:
                    if w in v:
                        hits[w].append((f'{os.path.basename(full)}【{ws.title}】',
                                        cell.coordinate, v.replace('\n', ' ⏎ ')))
    return hits


def search(words, keys):
    hits = {w: [] for w in words}
    for rel, _why in SOURCES:
        full, lines = read_lines(rel)
        if rel.endswith('.xlsx'):
            x = search_xlsx(full, words)
            for w in words:
                hits[w].extend(x[w])
            continue
        if lines is None:
            continue
        for n, line in enumerate(lines, 1):
            for w in words:
                if w in line:
                    tag = '（注释）' if is_comment(line) else ''
                    hits[w].append((rel, n, tag + line))
    return hits


def main():
    args = [a for a in sys.argv[1:]]

    if not args or args[0] in ('-h', '--help'):
        print(__doc__)
        return

    R = load_rules()

    if args[0] == '--where':
        print('裁判器的文案有七个来源：\n')
        for i, (rel, why) in enumerate(SOURCES, 1):
            full, lines = read_lines(rel)
            if rel.endswith('.xlsx'):
                state = '二进制' if os.path.exists(full) else '（不存在）'
            else:
                state = f'{len(lines)} 行' if lines else '（不存在）'
            print(f'  {i}. {rel:38s} {state:>10s}   {why}')
        print('\n改任意一句之前先跑一次：python _构建/_找文案.py <关键词>')
        return

    if args[0] == '--keys':
        K = logical_keys(R)
        print(f'「名字兼逻辑键」共 {len(K)} 个。这些词不是文案，是数据键：')
        print('改它们要同时改数据表、rules.json 与代码里的引用，否则动作会失灵。\n')
        by_kind = {}
        for name, kinds in K.items():
            for k in kinds:
                by_kind.setdefault(k, []).append(name)
        for k in [x[0] for x in KEY_KINDS]:
            names = sorted(by_kind.get(k, []))
            if not names:
                continue
            print(f'  【{k}】{len(names)} 个')
            print('    ' + '、'.join(names))
            print()
        print('可以直接改措辞的（不是键）：角色特性、设计意图、物品效果、动作说明、关键词释义、建筑规则、')
        print('set 名字与简介、日志叙述、提示语、按钮文字。')
        return

    words = [a for a in args if not a.startswith('--')]
    if not words:
        print('给一个词：python _构建/_找文案.py 血债')
        return

    K = logical_keys(R)
    hits = search(words, K)

    for w in words:
        rows = hits[w]
        print(f'\n══ 「{w}」 命中 {len(rows)} 行 ' + '═' * 40)
        if w in K:
            print(f'  ⚠ 这是一个逻辑键（{"、".join(sorted(K[w]))}）——改它要同步数据表与代码引用。')
        if not rows:
            print('  （没有命中。可能是这句是拼接出来的，试着搜更短的一段。）')
            continue
        cur = None
        for rel, n, line in rows:
            if rel != cur:
                if '【' in rel:
                    why = '数据表（改这里才生效；rules.json 是它的导出物）'
                else:
                    why = dict(SOURCES).get(rel, '')
                print(f'\n  ── {rel}   {why}')
                cur = rel
            if isinstance(n, int):
                print(f'    {n:5d}  {excerpt(line, w)}')
            else:
                print(f'    {n:>5s}  {excerpt(line, w)}')

    if len(words) > 1:
        print('\n══ 同时含全部词的行 ' + '═' * 40)
        found = False
        for rel, _why in SOURCES:
            full, lines = read_lines(rel)
            if lines is None:
                continue
            for n, line in enumerate(lines, 1):
                if all(w in line for w in words):
                    print(f'  {rel}:{n}  {line.strip()[:110]}')
                    found = True
        if not found:
            print('  （没有一行同时含这些词 —— 说明它们分处不同位置，需要各自改。）')

    print('\n改完记得重建：python _构建/_play_build.py && node _构建/_test_play.js')


if __name__ == '__main__':
    main()
