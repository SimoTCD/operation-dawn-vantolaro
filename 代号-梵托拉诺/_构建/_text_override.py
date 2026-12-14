# -*- coding: utf-8 -*-
"""散落文案的「父级」：文案/散落文案.md

为什么需要这一层
----------------
`文案/界面.md` 是有键的界面文案 —— 按钮、标题、设置项、图例。运行时从 TEXT 取，
改它一定生效，而且是零成本。

但界面和引擎里还有近千处「长在代码里」的句子：引擎日志（「刑警 制伏 马仔」）、
弹窗正文、提示语。它们没法整体搬家 —— 一句话往往和它前后的一个变量、一个分支
死死绑在一起，硬抽成「key + 参数」会让代码本身变得不可读，而收益只是「改文案方便」。

所以换成另一种做法：**不动源码，构建时替换**。
  · `文案/散落文案.md` 是父级：一行一条「原文 → 改为」，改这里就等于改游戏里那句。
  · 源码保持原样：日志句子仍然写在产生它的那一行旁边，读代码的人不会来回跳。
  · 运行时零开销：替换发生在构建期，产物里就是最终文本，没有任何查表。

锚定策略（防止「改了但没生效」这种最坑的情况）
--------------------------------------------
每条记录带一个行号做首选锚点，同时带原文全文做校验：
  1. 那一行确实包含原文 → 就地替换；
  2. 行号漂了（源码被改过） → 全文在文件里**唯一**时自动找回，并在构建输出里提示行号变化；
  3. 全文出现多次 → 报错（绝不猜），让人把行号改对。
宁可在构建时报错，也不要安静地漏掉一句 —— 那正是「改了文档却没生效」的老毛病。
"""

import datetime
import io
import os
import re

DOC_REL = os.path.join('文案', '散落文案.md')
DOC_HEAD = """# 散落文案（父级 · 改这里会真的生效）

> **三份文案文档的分工，先看这一段：**
>
> | 文件 | 是什么 | 改它有用吗 |
> | --- | --- | --- |
> | `文案/界面.md` | 有键的界面文案（按钮／标题／设置项／图例／状态说明） | **有用**。构建时整体注入成 `TEXT`，运行时查表，零成本 |
> | **`文案/散落文案.md`（本文件）** | 长在代码里的句子（引擎日志、弹窗正文、提示语） | **有用**。构建时按「原文」逐条替换 |
> | `文案/索引-散落文案.md` | 自动生成的查询表：这句话在源码第几行 | **没用**。它只是给你看行号的，改它不会影响任何东西 |
>
> **怎么改：** 只填「改为」这一栏。「原文」是锚点，**一个字都别动** ——
> 动了就锚不上，构建会直接报错告诉你哪一条断了。留空＝保留原句。
> 改完直接构建（`_构建/一键出包.bat` 或 `python _构建/_play_build.py`）。
>
> 只收了「成句的」文案（≥6 个汉字、单行、≤120 字）。一个词、一个 id、一行代码注释
> 不在表内 —— 那些不是玩家读的句子，改了反而危险。

## 这张表的两个已确认的行为（2026-12-07，别再猜）

**① 留空＝什么都不改。**
「改为」那一栏**空着**、或者只有**半角空格**（没有别的字符）时，这一条被**整条跳过**：
原文不会被替换成空串，也不会被替换成一串空格。想删掉一句话，请显式写上你要的结果
（例如写「—」或者改成新句子），**不要靠留空来表达「删掉」**。

**② 构建成功后会自己刷新（它不是一次性的表）。**
一句「原文 → 改为」真的生效之后，构建会做两件事：
1. 把**新句子写回源码**（`_play_ui.js` / `_play_engine.js` 里对应的那一行就地换掉）；
2. 重新生成本表 —— 那一行的「原文」变成**新句子**，「改为」**清空**。

所以这张表任何时候都只描述「**现在源码里是什么**」，不是一份修改历史：
下次要再改同一句，直接在新的一行填「改为」即可。反过来，**旧的「改成什么」不会留在表里** ——
要留档请写在 `待办/历史-处理记录.md`，或者直接看 git。
（例外：改完以后短于 6 个汉字、或含反引号的句子不进表 —— 表只收「成句的」文案。）

"""

# 只收「成句的」文案：太短的是标签／id，太长或带换行的是模板串，放不进表格。
MIN_CJK = 6
MAX_LEN = 120
# 这些字符在表里当分隔符，必须转义。
PIPE = '\x00'


def _cells(line):
    """把 `| a | b | c |` 拆成 ['a','b','c']，认 `\\|` 转义。"""
    s = line.strip()
    if s.startswith('|'):
        s = s[1:]
    if s.endswith('|'):
        s = s[:-1]
    s = s.replace('\\|', PIPE)
    return [c.strip().replace(PIPE, '|') for c in s.split('|')]


def _esc(t):
    return t.replace('|', '\\|').replace('\n', ' ')


def is_blank(t):
    """「改为」这一栏算不算「没填」。

    空串、半角空格、全角空格、制表符 —— 都算没填。这一条是**故意**的：
    「留空」是这张表最常用的动作（写一句我不想动的原文时，手会自然地空着），
    所以它绝不能被解释成「把原句改成空字符串」，那会安静地吃掉一句文案。
    想删掉一句话，请显式写出你要的结果。
    """
    return not (t or '').strip()


def load(path):
    """读父级文档 → [{file, line, src, dst}]。文档不存在就返回空表（不报错）。"""
    if not os.path.exists(path):
        return []
    out = []
    cur = None
    for raw in io.open(path, encoding='utf-8').read().split('\n'):
        if raw.startswith('## '):
            cur = raw[3:].strip()
            continue
        if not cur or not raw.startswith('|'):
            continue
        cells = _cells(raw)
        if len(cells) < 3:
            continue
        a, b, c = cells[0], cells[1], cells[2]
        if not a.isdigit():          # 表头与分隔线
            continue
        out.append({'file': cur, 'line': int(a), 'src': b, 'dst': c})
    return out


def apply(name, src, entries):
    """把属于 name 的条目应用到 src 上。返回 (新文本, 生效条数, 错误列表)。"""
    lines = src.split('\n')
    errs = []
    hit = 0
    for e in entries:
        if e['file'] != name or is_blank(e['dst']):
            continue
        if e['dst'] == e['src']:
            continue
        idx = e['line'] - 1
        # ① 行号还准
        if 0 <= idx < len(lines) and e['src'] in lines[idx]:
            lines[idx] = lines[idx].replace(e['src'], e['dst'])
            hit += 1
            continue
        # ② 行号漂了，但全文唯一
        n = src.count(e['src'])
        if n == 1:
            did = False
            for i, ln in enumerate(lines):
                if e['src'] in ln:
                    lines[i] = ln.replace(e['src'], e['dst'])
                    e['line'] = i + 1      # 顺手把行号扶正，下次不用再找
                    did = True
                    break
            if did:
                hit += 1
                continue
        # ③ 锚不上 —— 报错，绝不猜
        errs.append(f'{name}:{e["line"]} 锚不上（同一句在文件里出现 {n} 次）：'
                    f'「{e["src"][:40]}」')
    return '\n'.join(lines), hit, errs


def write_back(path, text):
    """把替换过的源码写回磁盘，**保留文件原本的行尾**。

    这个仓库的工作副本是 CRLF（.gitattributes 管着 checkout）。若这里按 LF 写回，
    一次改一句文案就会把整个文件的每一行都标成「改过」—— diff 变成噪音，
    真正改了什么反而看不见了。
    """
    raw = io.open(path, 'rb').read()
    nl = '\r\n' if b'\r\n' in raw else '\n'
    with io.open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(text.replace('\n', nl) if nl != '\n' else text)


def commit(applied, path, base=None):
    """构建成功后：把新句子写回源码，再把父级表刷成**新快照**。

    applied ＝ {文件名: 已替换的源码}，只传真的变了的那些。
    为什么必须写回源码（而不是只清空「改为」）：
    「原文」是锚点。源码里还是旧句、表里已变成新句，下一次构建就锚不上，
    表会安静地骗人 —— 那比不刷新更糟。写回之后两边才重新对齐。
    """
    base = base or os.path.dirname(os.path.abspath(__file__))
    for name, text in applied.items():
        write_back(os.path.join(base, name), text)
    srcs = {}
    for name in ('_play_engine.js', '_play_ui.js'):
        p = os.path.join(base, name)
        if os.path.exists(p):
            srcs[name] = io.open(p, encoding='utf-8').read()
    return render(srcs, path)


def check(name, src, entries):
    """只校验不替换 —— 给体检用。返回错误列表。"""
    _, _, errs = apply(name, src, entries)
    return errs


def collect(src, name):
    """从源码里扫出「成句的」中文字面量，生成父级文档的正文。

    用一个小状态机找字符串边界（引号、模板串、注释），只取单行、长度合适的。
    """
    rows = []
    n = len(src)
    i = 0
    line = 1
    while i < n:
        ch = src[i]
        if ch == '\n':
            line += 1
            i += 1
            continue
        # 注释：跳过
        if ch == '/' and i + 1 < n and src[i + 1] == '/':
            while i < n and src[i] != '\n':
                i += 1
            continue
        if ch == '/' and i + 1 < n and src[i + 1] == '*':
            i += 2
            while i + 1 < n and not (src[i] == '*' and src[i + 1] == '/'):
                if src[i] == '\n':
                    line += 1
                i += 1
            i += 2
            continue
        if ch in ('\'', '"', '`'):
            q = ch
            start_line = line
            j = i + 1
            buf = []
            ok = True
            while j < n:
                c = src[j]
                if c == '\\' and j + 1 < n:
                    buf.append(src[j:j + 2])
                    if src[j + 1] == '\n':
                        line += 1
                    j += 2
                    continue
                if c == q:
                    break
                if c == '\n':
                    line += 1
                    if q == '`':
                        ok = False       # 多行模板串：不进表
                    buf.append(c)
                    j += 1
                    continue
                buf.append(c)
                j += 1
            body = ''.join(buf)
            rows_ok = (ok
                       and MIN_CJK <= len(re.findall(r'[\u4e00-\u9fff]', body))
                       and len(body) <= MAX_LEN
                       # 下面几条是「这不是一句完整的话」的机械判据：
                       # 收进去的表必须一行一句，否则改起来比翻源码还难。
                       and body.strip() == body
                       and not body.startswith((':', '}', ')', ',', '+', '?'))
                       and '`' not in body)
            if rows_ok:
                rows.append((start_line, body))
            i = j + 1
            continue
        i += 1
    return rows


def render(sources, path):
    """把 sources（{文件名: 源码}）渲染成父级文档，并**保留用户已经填好的「改为」**。"""
    prev = load(path)
    old = {(e['file'], e['line'], e['src']): e['dst'] for e in prev}
    # 行号漂了也不要紧：同一文件里这句话**只出现一次**时，把「改为」认回去。
    # 认不回来（同一句出现多次）就退回空白 —— 宁可让你重填，也别把改动搬到错的地方。
    by_src = {}
    for e in prev:
        if not is_blank(e['dst']):
            by_src.setdefault((e['file'], e['src']), []).append(e['dst'])
    now = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    out = [DOC_HEAD, f'> 最后更新：{now}（北京时间）　·　本表由构建刷新（原文＝当前源码，改为＝空）', '']
    total = 0
    for name, src in sources.items():
        rows = collect(src, name)
        if not rows:
            continue
        total += len(rows)
        out.append(f'## {name}\n')
        out.append('| 行 | 原文 | 改为 |')
        out.append('| --- | --- | --- |')
        for ln, body in rows:
            dst = old.get((name, ln, body), '')
            if not dst:
                cand = by_src.get((name, body), [])
                if len(cand) == 1:
                    dst = cand[0]
            out.append(f'| {ln} | {_esc(body)} | {_esc(dst) if dst else ""} |')
        out.append('')
    io.open(path, 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
    return total
