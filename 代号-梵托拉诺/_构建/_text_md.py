# -*- coding: utf-8 -*-
"""
_text_md.py —— 文案 .md 的读写（唯一真源）

为什么是 .md 而不是 .py / .xlsx / .csv
--------------------------------------
· .py 里写字幕，中文句子被引号和转义包着，改一句话要先确认引号没漏；
· .xlsx 是给人「看得清楚」，不是给机器读的：一格一格、有格式、有合并，
  程序读它要绕过一堆东西，而且 diff 出来是二进制，看不出你改了什么；
· .csv 在 Excel 里默认存成 GBK，一进 VSCode 就全是乱码。
· .md 是纯 UTF-8 文本：能写长句、能换行、能直接 diff、双击就能看。

文件格式（故意做得啰嗦，因为它是给人改的）
------------------------------------------
    ## 分组标题              ← 只是给人导航，程序忽略
    ### key.name             ← 一个键，必须是 _###_ 开头、纯 ASCII
    正文第一行
    正文第二行

    空行会被保留成段落；一个键的正文到下一个 `###` 或 `##` 为止。
    值里可以写 HTML（比如 <b>），界面上会原样生效。
    值里可以写 {n} 这样的占位符，调用处替换。
"""
import os
import re

KEY_RE = re.compile(r'^###[ \t]+([A-Za-z0-9_.\-]+)[ \t]*$')
GRP_RE = re.compile(r'^##[ \t]+(.+?)[ \t]*$')


def load(path):
    """读 .md → {key: 值}。键的顺序就是文件里的顺序。"""
    if not os.path.exists(path):
        raise SystemExit('找不到文案文件：' + path)
    out = {}
    order = []
    cur = None
    buf = []

    def flush():
        if cur is None:
            return
        while buf and not buf[0].strip():
            buf.pop(0)
        while buf and not buf[-1].strip():
            buf.pop()
        out[cur] = '\n'.join(buf)

    with open(path, encoding='utf-8') as f:
        for raw in f:
            line = raw.rstrip('\n').rstrip('\r')
            m = KEY_RE.match(line)
            if m:
                flush()
                cur = m.group(1)
                if cur in out:
                    raise SystemExit(f'文案键重复：{cur}（{path}）')
                order.append(cur)
                buf = []
                continue
            if GRP_RE.match(line):
                flush()
                cur = None
                buf = []
                continue
            if cur is None:
                continue          # 文件开头的说明、占位符注释，都忽略
            buf.append(line)
    flush()
    return out


def load_many(*paths):
    """按顺序合并多个 .md；同键后者覆盖前者（用于「默认 + 补丁」两层的场合）。"""
    out = {}
    for p in paths:
        out.update(load(p))
    return out


def dump(data, path, groups=None):
    """把 {key: 值} 写成 .md（只在迁移/导出时用）。

    groups 是 [(前缀, 中文标题)] —— 按前缀分组，组的顺序按前缀第一次出现。
    """
    groups = groups or []
    title_of = dict(groups)
    pref_order = []
    by_pref = {}
    for k in data:
        p = k.split('.')[0]
        if p not in by_pref:
            by_pref[p] = []
            pref_order.append(p)
        by_pref[p].append(k)

    lines = []
    for p in pref_order:
        title = title_of.get(p, p)
        lines.append('')
        lines.append(f'## {title}')
        for k in by_pref[p]:
            lines.append('')
            lines.append(f'### {k}')
            lines.extend(data[k].split('\n'))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(lines).lstrip('\n') + '\n')
    return sum(len(v) for v in data.values())
