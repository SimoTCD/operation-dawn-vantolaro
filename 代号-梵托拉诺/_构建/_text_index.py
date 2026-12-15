# -*- coding: utf-8 -*-
"""
_text_index.py —— 把「散落在代码里的中文」摊成一张可查的索引

为什么要有它：
    文案表（文案/界面.md）已经有 260 来个键，但界面里还有两百多处、
    引擎日志里还有近五百处**直接写在代码里的中文**。改一句话时，
    你得先知道它在哪个文件、哪一行 —— 光靠记是记不住的。

    这份索引**不改任何东西**，只负责回答一句：
    「这句话到底写在哪？」

用法：
    python _构建/_text_index.py            # 重新生成 文案/索引-散落文案.md
    python _构建/_text_index.py --count    # 只打印四个数字（体检用）

产物：
    文案/索引-散落文案.md      （可以直接在编辑器里搜一句话）
"""
import io
import os
import re
import sys
import datetime

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)

FILES = [
    ('界面（_构建/_play_ui.js）', os.path.join(BASE, '_play_ui.js')),
    ('引擎日志（_构建/_play_engine.js）', os.path.join(BASE, '_play_engine.js')),
    ('模板（_构建/_play_template.html）', os.path.join(BASE, '_play_template.html')),
]

CJK = re.compile(r'[\u4e00-\u9fff]')
# 一行里的字符串：'…' / "…" / `…`。故意不做完整词法分析 ——
# 这是「去哪儿找」的索引，不是编译器；宁可多列一行，也别漏掉。
LIT = re.compile(r"""(['"`])((?:\\.|(?!\1)[^\\])*)\1""")


def strip_comments(src, html=False):
    """去掉注释，保留字符串。这样索引里不会混进注释里的举例。"""
    src = re.sub(r'/\*[\s\S]*?\*/', lambda m: '\n' * m.group(0).count('\n'), src)
    src = re.sub(r'(^|[^:"\'\\])//[^\n]*', lambda m: m.group(1), src)
    if html:
        src = re.sub(r'<!--[\s\S]*?-->', lambda m: '\n' * m.group(0).count('\n'), src)
    return src


def collect(path, html=False):
    if not os.path.exists(path):
        return []
    src = io.open(path, encoding='utf-8').read()
    clean = strip_comments(src, html)
    out = []
    for ln, line in enumerate(clean.split('\n'), 1):
        for m in LIT.finditer(line):
            text = m.group(2)
            if not CJK.search(text):
                continue
            out.append((ln, text.strip()))
    return out


def counts():
    res = []
    for name, path in FILES:
        res.append((name, len(collect(path, html=path.endswith('.html')))))
    tx = io.open(os.path.join(ROOT, '文案', '界面.md'), encoding='utf-8').read()
    keys = len(re.findall(r'^### (\S+)$', tx, re.M))
    res.append(('文案表（文案/界面.md）', keys))
    return res


def build_doc():
    txt = io.open(os.path.join(ROOT, '文案', '界面.md'), encoding='utf-8').read()
    keys = len(re.findall(r'^### (\S+)$', txt, re.M))
    now = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

    L = []
    L.append('# 散落文案索引（**子级 · 改它没有任何作用**）')
    L.append('')
    L.append('> ⚠️ **这份文件是自动生成的查询表，不是给你改的。**')
    L.append('> 它只回答一件事：「这句话写在哪一行？」改了它，游戏里一个字都不会变。')
    L.append('> **要改文案 → 去 `文案/界面.md`（有键的）或 `文案/散落文案.md`（整句的）。**')
    L.append('>')
    L.append(f'> 最后更新：{now}（北京时间）　·　重新生成：`python _构建/_text_index.py`')
    L.append('')
    L.append('## 先说结论：文案一共住在四个地方')
    L.append('')
    L.append('| 位置 | 是什么 | 怎么改 |')
    L.append('| --- | --- | --- |')
    L.append(f'| **`文案/界面.md`**（{keys} 个键） | 界面上的固定文案：按钮、标题、提示、'
             '状态说明、图例、设置项… **构建时整体注入成 `TEXT`**，运行时零解析 | '
             '直接改 md，重跑构建。这是**首选** |')
    L.append('| **`文案/散落文案.md`**（整句层，约 200 条） | 长在代码里的**整句**：引擎日志、'
             '弹窗正文、提示语。构建时按「原文 → 改为」逐条替换 | '
             '**改这里就生效**。表格按文件与行号排好，直接在表里搜句子 |')
    L.append('| `_构建/_play_ui.js` · `_play_engine.js`（源码） | 上面那些句子的**家**；'
             '以及不适合进表的片段（模板串里带变量、多行、过短） | '
             '见第 2／3 节的行号。建议改 `散落文案.md`，不要直接动源码 |')
    L.append('| **`数据表-梵托拉诺-*.xlsx`** | 名字与数值：角色名／物品名／动作名／建筑名／关键词 | '
             '见第 5 节，**只有一部分会进裁判器** |')
    L.append('')
    L.append('> 规则：**能进 `界面.md` 的进 `界面.md`；成句的日志／弹窗进 `散落文案.md`。**')
    L.append('> 两份都改不到时才动源码。`check_all.py` 有一条「散落文案」在数中文字面量，')
    L.append('> 界面两份只许降不许升；引擎那份只作提示（日志句子本来就长在代码里）。')
    L.append('')

    for idx, (name, path) in enumerate(FILES, 2):
        rows = collect(path, html=path.endswith('.html'))
        L.append(f'## {idx}. {name} —— {len(rows)} 处')
        L.append('')
        if not rows:
            L.append('（无）')
            L.append('')
            continue
        L.append('| 行 | 文案 |')
        L.append('| --- | --- |')
        for ln, text in rows:
            one = text.replace('|', '\\|').replace('\n', ' ')
            if len(one) > 70:
                one = one[:70] + '…'
            L.append(f'| {ln} | `{one}` |')
        L.append('')

    L.append('## 5. 数据表：哪些进裁判器，哪些只是写着看的')
    L.append('')
    L.append('数据表 → `_构建/_export_rules.py` → `产出/rules.json` → 裁判器。'
             '**只有进了 rules.json 的才影响程序**，其余是给人看的注释。')
    L.append('')
    L.append('| 工作表 | 进裁判器？ | 用在哪儿 |')
    L.append('| --- | --- | --- |')
    L.append('| **地区** | ✅ | 14 个区、邻接、人口容量、报社加成、区名 id（slug） |')
    L.append('| **动作** | ✅ | 22 个动作的规则文本、条件、面板顺序与阵营（`RULES.actions` / `panel`） |')
    L.append('| **附赠动作** | ✅ | 附赠动作清单与前置条件 |')
    L.append('| **角色** | ✅ | 层级、阵营、费用、上限生命、特性、初始物品（含注记） |')
    L.append('| **物品** | ✅ | 名称、类别、非法值、用法、效果文本、伤害类型（一件可有多个用法行） |')
    L.append('| **关键词** | ✅ | 束具／非法物品等关键词定义 |')
    L.append('| **建筑** | ✅ | 建筑效果、造价、容量 |')
    L.append('| **市场** | ✅ | 黑市货单 |')
    L.append('| **伤害类型** | ✅ | 致命度与倍率（`C.damageTypes`，由这张表生成） |')
    L.append('| **说明** | ❌ 纯注释 | 给设计者看的写作规范，构建时**完全不读** |')
    L.append('')
    L.append('> 表里还有一类「只在导出脚本里用一次」的列：`id`、`顺序`、`面板`、`类别`。')
    L.append('> 它们参与构建（校验与排序），但不会原样出现在界面上。')
    L.append('')
    L.append('### 想改「名字」，该改哪儿')
    L.append('')
    L.append('| 想改的东西 | 真正的来源 | 注意 |')
    L.append('| --- | --- | --- |')
    L.append('| 动作按钮上的字 | 数据表「动作」页的 `动作` 列 | 想换个更好懂的说法而不动数据表，'
             '可在 `_play_ui.js` 的 `ACT_LABEL` 里覆盖 |')
    L.append('| 物品名、角色名、建筑名 | 数据表对应页 | 存档里存的是**名字**，改名会让老存档对不上 |')
    L.append('| 面板上出现哪些动作 | 数据表「动作」页的 `面板` 与 `顺序` 两列 | 不在 `双方/警方/黑方` 里的不上面板 |')
    L.append('')
    return '\n'.join(L)


def main():
    if '--count' in sys.argv:
        for name, n in counts():
            print(f'{name}\t{n}')
        return
    doc = build_doc()
    dst = os.path.join(ROOT, '文案', '索引-散落文案.md')
    io.open(dst, 'w', encoding='utf-8').write(doc)
    print(f'ok  {len(doc)} 字符  →  文案/索引-散落文案.md')

    # 顺带刷新父级表：**已经填好的「改为」会被保留**（按行号＋原文认领）。
    # 两个文件一起刷，省得「索引是新的、父级表是旧的」这种半新半旧。
    sys.path.insert(0, BASE)
    import _text_override as OV
    srcs = {'_play_engine.js': io.open(os.path.join(BASE, '_play_engine.js'), encoding='utf-8').read(),
            '_play_ui.js': io.open(os.path.join(BASE, '_play_ui.js'), encoding='utf-8').read()}
    n = OV.render(srcs, os.path.join(ROOT, OV.DOC_REL))
    print(f'ok  {n} 行  →  文案/散落文案.md（父级，改了会生效）')
    for name, n in counts():
        print(f'    {name}: {n}')


if __name__ == '__main__':
    main()
