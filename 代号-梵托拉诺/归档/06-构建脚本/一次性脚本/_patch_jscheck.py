# -*- coding: utf-8 -*-
"""一次性补丁：给 check_all.py 加一条「JS 语法」体检。

起因：这一轮改字号滚动条，_play_ui.js 里多写了一个 `}`，
构建照常成功、体检全绿、断言全过 —— 打开页面却是全死的（顶栏一个按钮都没有）。
原因是 126 条断言只跑引擎，不跑界面；而 Python 看不出 JS 的括号错。
`node --check` 只解析语法、不执行代码，正好补这个洞。
"""
import io

P = '_构建/check_all.py'
s = io.open(P, encoding='utf-8').read()

# ── 1. 文件头补一条 ────────────────────────────────────────────
old = """  7. 昼夜接线   模板里的 #night、主题里的 --c-night-veil、界面里的 applyNight
                三者必须同时在。少一个不会报错，只会「夜里地图不变色」——
                静默失效，最难查。
"""
new = """  7. 昼夜接线   模板里的 #night、主题里的 --c-night-veil、界面里的 applyNight
                三者必须同时在。少一个不会报错，只会「夜里地图不变色」——
                静默失效，最难查。
  8. JS 语法    _play_engine.js 与 _play_ui.js 用 `node --check` 过一遍。
                → 括号多一个，页面会整块死掉（顶栏、面板、日志全没），
                  而构建、体检、断言全都照样通过。这是最贵的一种错。
"""
assert s.count(old) == 1
s = s.replace(old, new)

# ── 2. import ─────────────────────────────────────────────────
old = """import json
import os
import re
import sys
"""
new = """import json
import os
import re
import shutil
import subprocess
import sys
"""
assert s.count(old) == 1
s = s.replace(old, new)

# ── 3. 检查函数（放在 check_night 之前） ──────────────────────
old = "def check_night(tpl, ui, out):"
new = '''def check_js_syntax(root):
    """用 node --check 过一遍两个源文件。

    为什么值得单独一条：JS 少一个括号不会让任何构建步骤失败 ——
    构建照常合成 html，体检照常全绿，129 条断言照常通过（它们只跑引擎），
    但你双击打开，页面是死的。这条能在三秒内把它拦住。
    没装 node 就跳过（不算失败）—— 本机没 node 的人不该被这条卡住。
    """
    node = shutil.which('node')
    if not node:
        return
    for f in ('_play_engine.js', '_play_ui.js'):
        p = os.path.join(root, '_构建', f)
        if not os.path.exists(p):
            continue
        r = subprocess.run([node, '--check', p], capture_output=True, text=True,
                           encoding='utf-8', errors='replace')
        if r.returncode != 0:
            # node 的报错很长，只挑关键两行：位置 + 那句 SyntaxError
            lines = [l.strip() for l in (r.stderr or '').splitlines() if l.strip()]
            where = next((l for l in lines if f in l), '')
            why = next((l for l in lines if 'Error' in l), '')
            fail('JS 语法', f'{f} 解析失败：{why}'
                            + (f'（{where}）' if where else '')
                            + '　—— 打开页面会整块死掉')


def check_night(tpl, ui, out):'''
assert s.count(old) == 1
s = s.replace(old, new)

# ── 4. 调用 ───────────────────────────────────────────────────
old = """    check_night(tpl, ui, OUT)
    check_fresh()"""
new = """    check_night(tpl, ui, OUT)
    check_js_syntax(ROOT)
    check_fresh()"""
assert s.count(old) == 1
s = s.replace(old, new)

# ── 5. 报告分组 ───────────────────────────────────────────────
old = """    for sec in ('文案缺键', '动作面板', '附赠动作', 'id', '旧名回潮', '昼夜',
                '文案死键', '产物'):"""
new = """    for sec in ('文案缺键', '动作面板', '附赠动作', 'id', '旧名回潮', '昼夜',
                'JS 语法', '文案死键', '产物'):"""
assert s.count(old) == 1
s = s.replace(old, new)

io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('check_all 加了 JS 语法体检')
