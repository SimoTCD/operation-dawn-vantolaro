# -*- coding: utf-8 -*-
"""
check_all.py —— 构建后的一致性体检（不管规则对不对，只管「有没有对不上」）

  python _构建/check_all.py

它查五件事，每一件都对应一种「静默失效」——不报错、不崩，只是安静地不对：

  1. 文案缺键   代码里 L('x.y')、顶栏清单里 k: 'x.y'、模板里 data-t="x.y"，
                但 文案/界面.md 里没有这一条。
                → 界面上会原样显示键名（L 的兜底就是这个），难看，但看得见。
  2. 文案死键   文案表里有这一条，但没有任何地方引用它。
                → 改了没有反应。开局页那三句「开局布置／替双方各选…／开始对局」
                  当初就是这么死掉的：模板里另写了一份一模一样的中文。
  3. 动作面板   面板上每一格，引擎里都要有 case '<id>'、文案里都要有 act.<id>.hint。
                → 否则按钮点下去会被判成「未知动作」。
  4. id 纪律    每张表 id 非空、纯 ASCII、同类内唯一（同一件物品的多个用法共用 id）。
  5. 产物新旧   源文件比构建产物新 → 你改了东西但没重新构建。
  6. 旧名回潮   已经改掉的 id / 中文名又出现在代码或界面文案里。
                → 改名的成本集中在「漏掉一处」，这一条专门盯漏。
  7. 昼夜接线   模板里的 #night、主题里的 --c-night-veil、界面里的 applyNight
                三者必须同时在。少一个不会报错，只会「夜里地图不变色」——
                静默失效，最难查。
  8. JS 语法    _play_engine.js 与 _play_ui.js 用 `node --check` 过一遍。
                → 括号多一个，页面会整块死掉（顶栏、面板、日志全没），
                  而构建、体检、断言全都照样通过。这是最贵的一种错。
  9. 默认值     默认值只许住在 PREFS 里，复位一律读 PREFS_DEFAULT。
                → 只要有一个「字号回 100%」写死在别处，改默认字号就漏一处，
                  界面提示还会骗人。
 10. 伤害类型   规则书 §6.2.1 那张表 与 数据表「伤害类型」页必须说同一件事。
                规则改写、表格没改（或反过来）不会崩 —— 只会让「防具挡不挡」
                变成两个答案，而玩家读的那份不是裁判器执行的那份。
 11. 开局布置   `_build/_sets.json` 里的起始区必须是真区、角色必须在阵容里、
                条数必须刚好对上，黑方还得守住 §3.3 那两条禁令。
                → 打错一个字不会报错：棋子会被塞进不存在的地方，或者安静地
                  退回引擎里的老位置 —— 你以为改了，其实没改。

「区」是例外：引擎与存档仍以中文区名作键（c.dist、邻接表、存档文件里都是中文），
所以区查的是 slug（数据层已就位），而不是 id。
"""
import json
import os
import re
import shutil
import subprocess
import sys

# 不要强行改成 utf-8：bat 里是 chcp 936，cmd 按 GBK 解码。
# 强行写 utf-8 的话，体检的中文提示在 cmd 窗口里全是乱码 —— 报错了但没人看得懂。
# 用系统默认编码，只保证遇到编不出的字符时不崩。
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(errors='replace')

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
sys.path.insert(0, BASE)

import _text_md

UI = os.path.join(BASE, '_play_ui.js')
TPL = os.path.join(BASE, '_play_template.html')
ENG = os.path.join(BASE, '_play_engine.js')
TXT = os.path.join(ROOT, '文案', '界面.md')
RB = os.path.join(ROOT, '规则书-v1.2-rc.md')
OUT = os.path.join(ROOT, '产出', '沙盒-梵托拉诺-裁判器.html')

# 「使用物品」只是把 治疗／炸毁／自爆 收进一个二级菜单的入口：
# 界面层在 E.check 之前就把它拦下来了（clickAction），引擎里没有这个动作。
UI_ONLY = {'useitem'}

FAIL, WARN = [], []


def fail(sec, msg):
    FAIL.append((sec, msg))


def warn(sec, msg):
    WARN.append((sec, msg))


def read(p):
    return open(p, encoding='utf-8').read()


# ────────────────────────────── 1 & 2 ──────────────────────────────
def check_text(TEXT, ui, tpl):
    """refs＝必须存在的键；blob＋dyn＝只要能被指到就算有人用。"""
    refs = set()
    for m in re.finditer(r"\bL\(\s*'([A-Za-z0-9_.\-]+)'", ui):
        refs.add(m.group(1))
    # 顶栏那种「清单式」引用：{ k: 'top.save' }。只收带点的 ——
    # 文案键一定有分组前缀；而 val: { k: 'ground' } 里的 k 是另一回事。
    for m in re.finditer(r"\bk:\s*'([A-Za-z][A-Za-z0-9_]*\.[A-Za-z0-9_.\-]*)'", ui):
        refs.add(m.group(1))
    for m in re.finditer(r'data-t(?:-title)?="([A-Za-z0-9_.\-]+)"', tpl):
        refs.add(m.group(1))
    # 三元／变量拼的：L(cond ? 'a.b' : 'a.c')。把含 L( 的那一行里所有
    # 「带点的短字符串」都算进来 —— 比死抠语法更不容易漏。
    for line in ui.split('\n'):
        if 'L(' not in line:
            continue
        for m in re.finditer(r"'([a-z][A-Za-z0-9_]*\.[A-Za-z0-9_.\-]+)'", line):
            refs.add(m.group(1))

    for k in sorted(refs):
        if k not in TEXT:
            fail('文案缺键', f'{k}　（代码在用，文案表里没有）')

    # 代码里动态拼出来的键族：shortHint 里的 'act.' + id + '.hint'。
    # 出现过 `'前缀.' +` 就以整族放过。
    dyn = set(re.findall(r"'([A-Za-z0-9_.]+\.)'\s*\+", ui))
    blob = ui + '\n' + tpl

    for k in sorted(TEXT):
        if k in refs or ("'" + k + "'") in blob or ('"' + k + '"') in blob:
            continue
        if any(k.startswith(pfx) for pfx in dyn):
            continue
        warn('文案死键', f'{k}　（文案表里有，没人用 —— 改了不会有反应）')


# ────────────────────────────── 3 ──────────────────────────────
def check_panel(R, TEXT, eng):
    panel = R.get('panel') or []
    if not panel:
        fail('动作面板', 'rules.json 里没有 panel —— 数据表「动作」页的「面板／顺序」两列丢了？')
        return
    orders = [p['order'] for p in panel]
    if orders != list(range(1, len(orders) + 1)):
        fail('动作面板', f'顺序必须是从 1 开始的连续整数，现在是：{orders}')

    cases = set(re.findall(r"case '([A-Za-z][A-Za-z0-9_]*)':", eng))
    act_ids = {(a.get('id') or '') for a in R.get('actions', [])}
    for p in panel:
        pid = p['id']
        if pid not in UI_ONLY and pid not in cases:
            fail('动作面板', f"「{p['name']}」({pid}) 在面板上，但引擎里没有 case '{pid}'")
        if ('act.' + pid + '.hint') not in TEXT:
            fail('动作面板', f"「{p['name']}」({pid}) 缺文案 act.{pid}.hint")
        # 「面板入口」那几行本来就标了 类别=面板，不在 actions 里，属正常
        if pid not in act_ids and p.get('kind') != '面板':
            fail('动作面板', f"「{p['name']}」({pid}) 在面板上，但动作页里没有同一 id 的行")


# ────────────────────────────── 4 ──────────────────────────────
def check_ids(R):
    TABLES = [
        ('角色', 'roles', '名称', 'id'),
        ('动作', 'actions', '动作', 'id'),
        ('物品', 'items', '名称', 'id'),
        ('建筑', 'buildings', '建筑', 'id'),
        ('关键词', 'keywords', '关键词', 'id'),
        ('附赠动作', 'bonusActions', '附赠动作', 'id'),
        ('区', 'districts', 'name', 'slug'),   # 区查 slug（见文件头）
    ]
    glob = {}

    def one(label, nm, hid, id_key='id'):
        if not hid:
            fail('id', f'{label}「{nm}」没有 {id_key}')
            return
        if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*', hid):
            fail('id', f'{label}「{nm}」的 {id_key}「{hid}」不是纯 ASCII')
        # 跨表也不许撞：id 是「这个东西的名字」。两个东西同名，将来的
        # 多语言词表、存档、协议都说不清是谁。
        prev = glob.get(hid)
        if prev and prev != (label, nm):
            fail('id', f'id「{hid}」被 {prev[0]}「{prev[1]}」和 {label}「{nm}」共用')
        glob[hid] = (label, nm)

    for label, arr, name_key, id_key in TABLES:
        seen, done = {}, set()
        for x in R.get(arr, []):
            nm = x.get(name_key) or x.get('名称') or ''
            hid = (x.get(id_key) or '').strip()
            if nm in done:            # 同一件东西的多个用法共用 id，不算重复
                continue
            done.add(nm)
            if hid in seen:
                fail('id', f'{label} 的 {id_key}「{hid}」被「{seen[hid]}」和「{nm}」同时占用')
            seen[hid] = nm
            one(label, nm, hid, id_key)

    # 伤害类型放在 constants 里（引擎按中文名取：C.damageTypes['枪弹']），
    # 不是一张平表，所以单独走一遍。
    for nm, v in (R.get('constants', {}).get('damageTypes') or {}).items():
        one('伤害类型', nm, (v.get('id') or '').strip())


# ────────────────────────────── 4b ──────────────────────────────
def check_bonus(R, eng):
    """附赠动作的名字/条件写在引擎里，但「有哪些」应当只有数据表一页说了算。

    两边各留一份名单是漂移的温床（动作面板当初就是这么错的）：
    表里有、引擎没有 → 界面上永远不出现；引擎有、表里没有 → 查不到出处。
    """
    rows = R.get('bonusActions') or []
    if not rows:
        fail('附赠动作', 'rules.json 里没有 bonusActions —— 数据表「附赠动作」页没导出？')
        return
    sheet = {(x.get('id') or '').strip() for x in rows if (x.get('id') or '').strip()}
    # 只扫 bonusSources() 的函数体（v1.6.17）：以前扫整个引擎里的 `id: …, name:`，
    # 于是 freeSources()（自由行为）一挂上去就被当成「数据表里没有的附赠动作」。
    # 这一条管的是「名单对不对」，不是「引擎里还有别的名单」。
    _i = eng.find('function bonusSources(')
    _body = eng[_i:eng.find('\nfunction ', _i + 10)] if _i >= 0 else ''
    code = set(re.findall(r"id:\s*'([a-z][A-Za-z0-9_-]*)',\s*name:", _body))
    for i in sorted(sheet - code):
        fail('附赠动作', f'「附赠动作」页有 {i}，但引擎 bonusSources() 里没有 —— 界面上不会出现')
    for i in sorted(code - sheet):
        fail('附赠动作', f'引擎里有附赠动作 {i}，但「附赠动作」页没有这一行')


# ────────────────────────────── 4c ──────────────────────────────
SETS = os.path.join(BASE, '_sets.json')


def check_sets(R):
    """开局 set 的起始布置（`_构建/_sets.json`）必须是「能真的开局」的。

    为什么要这一条：这份文件是纯数据，引擎对它**照单全收**——
      · 区名打错一个字 → 棋子被塞进一个不存在的地方，地图上直接不画它；
      · 角色名打错 → 那颗棋子退回 `START_DIST` 的老位置，你以为改了，其实没改；
      · 数量比阵容少一个 → 多出来的那一个同样悄悄退回老位置；
      · 数量比阵容多 → 多写的几行永远用不上，改起来还以为生效了。
    这四种都是**不报错、不崩、只是安静地不对**，正是最该在构建时拦住的那类。

    判据全部来自规则书 §3.3，没有第二份标准：
      ① 角色名在数据表「角色」页里；区名是 14 个区之一
      ② 每个角色的条数 == 该 set 阵容里的数量（不多不少）
      ③ 黑方：教父在窝点；窝点不含特殊建筑（市政厅／警察局／监狱）
      ④ 其余黑方角色不在含特殊建筑的区（钟楼／车站／新城）
    """
    if not os.path.exists(SETS):
        fail('开局布置', '_构建/_sets.json 不见了 —— 开局页会没有可选套组')
        return
    try:
        S = json.load(open(SETS, encoding='utf-8'))
    except Exception as e:
        fail('开局布置', f'_sets.json 读不出来：{e}')
        return

    dists = {d['name'] for d in R.get('districts', [])}
    roles = {r.get('名称') for r in R.get('roles', []) if r.get('名称')}
    # 「特殊建筑」按规则书 §12：市政厅 · 警察局 · 监狱。
    # 不手抄区名 —— 从 districts 的 buildings 反推，数据表改了这里自动跟上。
    SPECIAL = {'市政厅', '警察局', '监狱'}
    spec_dists = {d['name'] for d in R.get('districts', [])
                  if SPECIAL & set(d.get('buildings') or [])}

    for side in ('police', 'mafia'):
        for st in S.get(side) or []:
            tag = f'[{side}·{st.get("name") or st.get("id")}]'
            lineup = {n: c for n, c in (st.get(side) or [])}
            start = st.get('start') or {}

            for n in start:
                if n not in roles:
                    fail('开局布置', f'{tag} start 里的「{n}」不是数据表里的角色')
                elif n not in lineup:
                    fail('开局布置', f'{tag} start 里有「{n}」，但阵容里没有这个角色')
            for n, cnt in lineup.items():
                got = len(start.get(n) or [])
                if got == 0:
                    fail('开局布置', f'{tag} 阵容里有「{n}」，但 start 里没有它'
                                    '　—— 会退回引擎里的老位置（等于没改）')
                elif got != cnt:
                    fail('开局布置', f'{tag}「{n}」阵容 {cnt} 个，start 里却给了 {got} 个'
                                    f'（少的那几个会退回老位置）')
            for n, arr in start.items():
                for k in arr:
                    if k not in dists:
                        fail('开局布置', f'{tag}「{n}」的起始区「{k}」不存在（14 个区里没有）')

            if side == 'mafia':
                hd = st.get('hideout')
                if hd not in dists:
                    fail('开局布置', f'{tag} 窝点「{hd}」不存在')
                elif hd in spec_dists:
                    fail('开局布置', f'{tag} 窝点设在「{hd}」—— 那里有特殊建筑，规则 §3.3 禁止')
                if (start.get('教父') or [None])[0] != hd:
                    fail('开局布置', f'{tag} 教父不在窝点（{hd}）—— §3.3 要求教父开局在窝点')
                for n, arr in start.items():
                    if n == '教父':
                        continue
                    for k in arr:
                        if k in spec_dists:
                            fail('开局布置', f'{tag}「{n}」开局在「{k}」（特殊建筑区）'
                                            '　—— §3.3 禁止，否则恐怖分子开局就能在市政厅自爆')


def check_damage_types(R):
    """§6.2.1「伤害类型」与数据表「伤害类型」页必须说同一件事。

    这份规则是「一份数据、两处人读」的典型：玩家读规则书，裁判器读 rules.json。
    两边漂移不会崩、不会报错 —— 只会在某个夜里，防弹衣挡下了一次本该穿过去的伤害，
    而规则书上写着「不挡」。

    查三件事：
      ① 类型名对得上（书上那张表的行 = 数据表的键）
      ② 「防具只挡哪些」对得上（书上那句话 vs 每行的「防具挡不挡」）
      ③ 那句话还在 —— 它是判据本身，不是叙述，缺了就等于没有了标准答案
    """
    if not os.path.exists(RB):
        warn('伤害类型', '找不到 规则书-v1.2-rc.md，这一条跳过')
        return
    rb = open(RB, encoding='utf-8').read()
    m = re.search(r'^#### 6\.2\.1.*?$(.*?)(?=^### |^---$)', rb, re.M | re.S)
    if not m:
        fail('伤害类型', '规则书里找不到 §6.2.1 —— 章节号是不是改了？体检按它定位')
        return
    body = m.group(1)

    names = []
    for ln in body.splitlines():
        if not ln.startswith('|'):
            continue
        cells = [c.strip() for c in ln.strip().strip('|').split('|')]
        head = cells[0].replace('**', '').strip() if cells else ''
        if not head or head == '伤害类型' or set(head) <= set('-: '):
            continue
        names.append(head)

    data = (R.get('constants') or {}).get('damageTypes') or {}
    if not data:
        fail('伤害类型', 'rules.json 里没有 constants.damageTypes —— 导出脚本改过？')
        return
    if set(names) != set(data):
        only_rb = sorted(set(names) - set(data))
        only_db = sorted(set(data) - set(names))
        fail('伤害类型', f'规则书 §6.2.1 与数据表对不上：书上多 {only_rb or "无"}；表里多 {only_db or "无"}')

    mb = re.search(r'只挡(.+?)伤害', body)
    if not mb:
        fail('伤害类型', '规则书 §6.2.1 里读不出「防具……只挡 X 伤害」这句话'
                        '　—— 它是判据，改写时请保留这个句式')
        return
    blocked_rb = {t.strip().strip('*') for t in re.split(r'[、／/]', mb.group(1)) if t.strip()}
    blocked_db = {k for k, v in data.items() if v.get('blockedByArmor')}
    if blocked_rb != blocked_db:
        fail('伤害类型', f'「防具挡哪些」对不上：规则书 {sorted(blocked_rb)}，'
                        f'数据表「防具挡不挡」{sorted(blocked_db)}')


# ────────────────────────────── 5 ──────────────────────────────
def check_fresh():
    if not os.path.exists(OUT):
        warn('产物', '还没构建过 产出/沙盒-梵托拉诺-裁判器.html')
        return
    t_out = os.path.getmtime(OUT)
    for src in (UI, TPL, ENG, TXT, os.path.join(ROOT, '产出', 'rules.json')):
        if os.path.exists(src) and os.path.getmtime(src) > t_out + 1:
            warn('产物', f'{os.path.basename(src)} 比产物新 —— 忘了重新构建')


def check_terms(ui, tpl, eng, txt):
    """已经废弃的名字不许回来。

    为什么值得单独一条：改名最贵的不是「改」，是「漏」。漏一处不会崩，
    只会让某个按钮被判成未知动作 / 某段文案永远改不动。"""
    BAN = {
        'setcam': '安装监控的旧 id（v1.4.1 改 setmonitor）',
        '设摄像': '安装监控的旧中文名',
        '反侦察': '旧写法（2026-12-04 定为「反侦查」）',
        '机房': '旧称（v1.4.1 统一为「监控终端」）',
        '监控中心': '旧称（v1.4.1 统一为「监控终端」）',
        # v1.5：摄像改成「一颗一区、可拆的那颗」，终端不再是可拆的零件。
        # 这三句都是旧机制的残句 —— 留着它们，界面就会承诺一个不存在的动作。
        '拆监控终端': '旧机制（v1.5 起拆的是那台摄像头，终端只剩位置）',
        '终端值守': '旧机制（v1.5 起画面看「官方建筑里有没有人」）',
        '监控终端所在': '旧机制（v1.5 起没有「终端所在的区」了）',
    }
    for name, blob in (('_play_ui.js', ui), ('_play_template.html', tpl),
                       ('_play_engine.js', eng), ('文案/界面.md', txt)):
        for w, why in BAN.items():
            if w in blob:
                fail('旧名回潮', f'{name} 里还有「{w}」：{why}')
    # 「使用绳索」里天然含「用绳索」，所以这里不能用裸 in
    for name, blob in (('_play_ui.js', ui), ('_play_engine.js', eng), ('文案/界面.md', txt)):
        if re.search(r'(?<!使)用绳索', blob):
            fail('旧名回潮', f'{name} 里还有「用绳索」：旧写法（现为「使用绳索」）')

    # 数据表里的旧术语（rules.json 是它的投影，所以查它就等于查了表）
    R = json.load(open(os.path.join(ROOT, '产出', 'rules.json'), encoding='utf-8'))
    blob = json.dumps(R, ensure_ascii=False)
    for w, why in (('机房', '旧称（现为「监控终端」）'),
                   ('监控中心', '旧称（现为「监控终端」）')):
        if w in blob:
            fail('旧名回潮', f'数据表里还有「{w}」：{why}')


def check_js_syntax(root):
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


# 构建时注入 / 浏览器自带的全局名（TEXT/RULES/DATA/SETS 由模板里的脚本给出）。
_JS_KNOWN = {
    'E', 'TEXT', 'RULES', 'DATA', 'SETS', 'TH', 'SD',
    'Math', 'JSON', 'Date', 'Set', 'Map', 'Number', 'String', 'Object',
    'Array', 'Boolean', 'Promise', 'URL', 'Blob', 'Uint8Array',
    'Infinity', 'NaN',
}


def _skip_regex(src, out, i):
    """把一段 `/.../flags` 涂成空格，返回结束位置。

    为什么要单独处理：esc() 里有 `.replace(/"/g, …)` 这种写法，
    不认正则的话，那个 `"` 会被当成字符串开头，一路吞到下一个 `"` ——
    后面几百行代码全被当成字符串涂掉，检查就彻底失效了。
    """
    n = len(src)
    j = i + 1
    in_class = False
    while j < n:
        c = src[j]
        if c == '\\':
            if out[j] != '\n':
                out[j] = ' '
            if j + 1 < n and out[j + 1] != '\n':
                out[j + 1] = ' '
            j += 2
            continue
        if c == '[':
            in_class = True
        elif c == ']':
            in_class = False
        elif c == '/' and not in_class:
            j += 1
            while j < n and src[j].isalpha():
                j += 1
            break
        elif c == '\n':
            break
        if out[j] != '\n':
            out[j] = ' '
        j += 1
    if out[i] != '\n':
        out[i] = ' '
    return j


def _js_code_only(src):
    """把注释和字符串字面量涂成空格，只留下真正会执行的代码。

    为什么不用正则一把梭：模板字符串里的 `${...}` **是代码**，正则会把整段
    连同里面的引用一起吃掉，而这恰好是这个项目最容易出错的地方
    （`${L(...)}`、`${E.xxx}` 全在模板串里）。所以这里写一个小状态机，
    保留 `${}` 的内容，只涂掉纯文本部分。
    """
    n = len(src)
    out = list(src)
    i = 0
    # 栈元素：('code', 花括号深度) / ('tpl',) / ('str', 引号) / ('line',) / ('block',)
    st = [('code', 0)]

    def blank(k):
        if out[k] != '\n':
            out[k] = ' '

    while i < n:
        top = st[-1]
        ch = src[i]
        nx = src[i + 1] if i + 1 < n else ''
        if top[0] == 'code':
            if ch == '/' and nx not in ('/', '*'):
                # 正则字面量：上一个「有效字符」是运算符/括号时才算（`/` 除法不算）。
                k = i - 1
                while k >= 0 and src[k] in ' \t\r\n':
                    k -= 1
                prev = src[k] if k >= 0 else ''
                if prev == '' or prev in '(,=:[!&|?{};+-*%~^<>\n':
                    i = _skip_regex(src, out, i)
                    continue
            if ch == '/' and nx == '/':
                st.append(('line',)); blank(i); blank(i + 1); i += 2; continue
            if ch == '/' and nx == '*':
                st.append(('block',)); blank(i); blank(i + 1); i += 2; continue
            if ch in ('\'', '"'):
                st.append(('str', ch)); blank(i); i += 1; continue
            if ch == '`':
                st.append(('tpl',)); blank(i); i += 1; continue
            if ch == '{':
                st[-1] = ('code', top[1] + 1); i += 1; continue
            if ch == '}':
                if top[1] == 0 and len(st) > 1:
                    st.pop()          # 结束一段 ${ }
                    blank(i); i += 1; continue
                st[-1] = ('code', top[1] - 1); i += 1; continue
            i += 1; continue
        if top[0] == 'line':
            if ch == '\n':
                st.pop()
            else:
                blank(i)
            i += 1; continue
        if top[0] == 'block':
            if ch == '*' and nx == '/':
                blank(i); blank(i + 1); st.pop(); i += 2; continue
            blank(i); i += 1; continue
        if top[0] == 'str':
            if ch == '\\':
                blank(i)
                if i + 1 < n:
                    blank(i + 1)
                i += 2; continue
            blank(i)
            if ch == top[1]:
                st.pop()
            i += 1; continue
        if top[0] == 'tpl':
            if ch == '\\':
                blank(i)
                if i + 1 < n:
                    blank(i + 1)
                i += 2; continue
            if ch == '$' and nx == '{':
                blank(i); blank(i + 1)
                st.append(('code', 0))
                i += 2; continue
            blank(i)
            if ch == '`':
                st.pop()
            i += 1; continue
    return ''.join(out)


def check_js_globals(ui, eng):
    """扫出「用了但从没定义过」的全大写常量。

    为什么需要这条：v1.5.5 里 `renderActing` 还在读一张早就删掉的 `ITEM_MENU`，
    node --check 只看语法，完全看不见 —— 结果是**一激活就 ReferenceError**，
    renderAll 中断在中途，界面看起来还在、点下去毫无反应，整局卡死。
    这类错只有「把用到的名字和声明过的名字对一遍」才抓得到。
    """
    prop = re.compile(r'(?:^|[^.\w$?])\s*$')
    for fname, src in (('_play_ui.js', ui), ('_play_engine.js', eng)):
        code = _js_code_only(src)
        decl = set(re.findall(r'(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)', code))
        # `const H = 16, GAP = 4;` / `const T = a, INK = b` —— 逗号后面的也是声明
        decl |= set(re.findall(r',\s*([A-Za-z_$][\w$]*)\s*=', code))
        for grp in re.findall(r'(?:const|let|var)\s*\{([^}]*)\}\s*=', code):
            for part in grp.split(','):
                nm = part.split(':')[-1].split('=')[0].strip()
                if nm:
                    decl.add(nm)
        for grp in re.findall(r'(?:const|let|var)\s*\[([^\]]*)\]\s*=', code):
            for part in grp.split(','):
                nm = part.strip()
                if nm:
                    decl.add(nm)

        seen = set()
        for m in re.finditer(r'\b([A-Z][A-Z0-9_]{2,})\b', code):
            nm = m.group(1)
            if nm in decl or nm in _JS_KNOWN or nm in seen:
                continue
            before = code[max(0, m.start() - 3):m.start()]
            if re.search(r'[.$?]\s*$', before):      # E.ORDER 这种属性访问
                continue
            if re.fullmatch(r'[0-9A-F]{3,8}', nm):    # 十六进制色号
                continue
            seen.add(nm)
            fail('JS 全局名', f'{fname} 用了 `{nm}`，但整个文件里没有定义它'
                             '　—— 这一行执行时会 ReferenceError，界面会卡在半截')


def check_night(tpl, ui, out):
    """昼夜必须真的接上：夜幕层、颜色变量、应用函数，缺一个就静默失效。"""
    # 三个 id 分别对应：地形夜幕 / 棋子夜幕 / 建筑挖洞。
    for el, what in (('night', '地形夜幕'), ('nightTok', '棋子夜幕'), ('bldgHoles', '建筑挖洞')):
        if f'id="{el}"' not in tpl:
            fail('昼夜', f'模板里没有 #{el}（{what}）')
    if 'id="night"' not in tpl:
        fail('昼夜', '模板里没有 #night（夜幕层）—— 夜里地图不会变色')
    if 'applyNight' not in ui:
        fail('昼夜', '_play_ui.js 里没有 applyNight()')
    elif 'applyNight()' not in ui.split('function renderAll', 1)[-1].split('/* ──', 1)[0]:
        warn('昼夜', 'renderAll 里似乎没有调用 applyNight() —— 昼夜不会跟着回合走')
    if os.path.exists(out):
        built = read(out)
        if '--c-night-veil' not in built:
            fail('昼夜', '产物里没有 --c-night-veil：主题的 NIGHT 没进 CSS')
        if 'id="night"' not in built:
            fail('昼夜', '产物里没有 #night')

    # 建筑名两档：夜里「受遮」与「开灯」是两套字色，缺一个就有一档永远不生效。
    for cls in ('bldgnight', 'bldglamp'):
        if f'#map.{cls}' not in tpl:
            fail('昼夜', f'模板里没有 #map.{cls} 这套建筑名配色')
        if f"'{cls}'" not in ui and f'"{cls}"' not in ui:
            fail('昼夜', f'_play_ui.js 里没有 toggle 过 {cls} —— 那一档建筑名永远不变色')

    # 手机的系统深色：不声明 color-scheme，浏览器会**把整页反色**，
    # 于是米白的纸地图被翻成灰蓝、深墨的区名被翻成淡白 —— 而地图本该只受昼夜控制。
    if 'name="color-scheme"' not in tpl:
        fail('昼夜', '模板里没有 <meta name="color-scheme">：手机系统深色会把地图一起反色')


def check_adj_geometry():
    """邻接表 与 区界几何 必须说同一件事（2026-12-09 第 6 轮）。

    以前「谁和谁相邻」只有一条命根子：`_adj.json`。地图只是画出来的样子，
    它可以和表不一致 —— 于是出现了「石板巷和车站在图上只差一个尖角、
    看上去挨着，实际也真能一步走过去」，而没有任何东西会报错。
    现在两头对账，两边都得对：
      · 图上共用一条边（≥ 6 单位）的两家 → 表里必须有；
      · 表里写着相邻的两家 → 图上必须真的共用一条边。
    6 单位是「点接触」与「真的贴在一起」的分界：只碰一个角的两家，
    在图上读作「隔着」，在表里也不该写成相邻。
    """
    import math
    try:
        cells = json.load(open(os.path.join(BASE, '_cells.json'), encoding='utf-8'))
        adj = json.load(open(os.path.join(BASE, '_adj.json'), encoding='utf-8'))
    except Exception as e:
        fail('相邻几何', f'读不到 _cells.json / _adj.json（{e}）')
        return

    # 两个区共用同一个顶点时坐标逐位相同，先归一到 0.2 单位再认边
    def vk(p):
        return (round(p[0] * 5), round(p[1] * 5))

    shared = {}
    for name, poly in cells.items():
        n = len(poly)
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]
            kk = tuple(sorted([vk(a), vk(b)]))
            shared.setdefault(kk, []).append((name, a, b))

    geo = {}
    for us in shared.values():
        if len(us) != 2:
            continue
        (n1, a1, b1), (n2, _, _) = us
        if n1 == n2:
            continue
        key = tuple(sorted([n1, n2]))
        geo[key] = geo.get(key, 0.0) + math.dist(a1, b1)

    MINLEN = 6.0
    table = set()
    for a, ns in adj.items():
        for b in ns:
            if b not in adj:
                fail('相邻几何', f'邻接表里 {a} → {b}，但 {b} 不是一个区')
                continue
            if a not in adj[b]:
                fail('相邻几何', f'邻接表不对称：{a} 写了 {b}，{b} 没写 {a}')
            if a < b:
                table.add((a, b))

    for pair, L in sorted(geo.items()):
        if L >= MINLEN and pair not in table:
            fail('相邻几何', f'图上 {pair[0]} 与 {pair[1]} 共用 {L:.0f} 单位的边，'
                             f'邻接表里却没写 —— 玩家会「看图以为能走」')
    for pair in sorted(table):
        if geo.get(pair, 0.0) < MINLEN:
            fail('相邻几何', f'邻接表里 {pair[0]} ↔ {pair[1]} 相邻，'
                             f'图上却只共用了 {geo.get(pair, 0.0):.1f} 单位的边')


def check_map_ink(tpl):
    """地图上的颜色只许用「地图墨」和「地图底」的变量。

    地图以前借过 --c-ui-focus / --c-ui-danger：那是**界面**的色，会跟着深浅模式
    换。于是「手机切成深色」时，地图上被选中的建筑、被照着的天网圈会一起换色 ——
    玩家看到的是「地图没跟着昼夜走，倒是跟着系统走了」。
    规则只有一句：#map 自己的样式里不许出现 --c-ui-*。
    """
    bad = []
    for i, line in enumerate(tpl.split('\n'), 1):
        s = line.strip()
        if not s.startswith('#map'):
            continue
        if '--c-ui-' in s:
            bad.append(f'{i}: {s[:90]}')
    for b in bad[:4]:
        fail('地图配色', f'#map 的样式里用了界面变量（会跟系统深浅变）：{b}')
    if len(bad) > 4:
        fail('地图配色', f'……还有 {len(bad) - 4} 处')


# 散落文案的**基线上限**：只能往下走，不能涨。
# 这三个数字来自 `python _构建/_text_index.py --count`，是同一份实现算出来的，
# 所以不会出现「体检和索引对不上」。
# 想加一条界面文案 → 进 文案/界面.md；想把某个键挪回代码里 → 这里会拦下来。
SCATTER_CAP = {
    # 437 → 416（v1.6.3）：经手物品从「弹窗清单」改成地图直选，三份清单的标题、
    # 说明、副标题全部搬进了 文案/界面.md（pick.*）—— 这一轮不是「又加了几句」，
    # 是**把写死的句子搬走了**，所以基线跟着降一档。
    # 416 → 413（v1.6.4）：容量抬头、天平说明、图例那几行都改走文案键（cap.* / lg.cap*）。
    # 413 → 388（v1.6.6）：瞄准的五句提示、投降与重开的两段话全部搬进 文案/界面.md
    #                  （aim.* / surrender.* / restart.*）—— 顺手把「点不动地区」那条
    #                  改了措辞并重排，界面上的硬编码中文因此掉了一档。
    # 388 → 386（v1.6.10）：休养对话框的标题与按钮、两条「附赠动作」提示改走
    #                  rest.* / key.via.*，键盘那一整套（key.*）一句硬编码都没有。
    # 386 → 380（v1.6.11）：激活／休养／结束激活三颗大按钮改走 side.activate /
    #                  rest.title / side.end，"明置""暗置""受保护"三个状态名也搬进了
    #                  st.rev.name / st.dark.name / st.prot.name（关键手表要用同一个词）。
    #                  **基线只降不升**：这一轮没有任何新句子写进 JS。
    # 378 → 377（v1.6.13）：天数那一行改走 clock.day；按键表的表头与
    #                  「休养／救援」拆行都走 key.t.col.* / key.t.rest.*。
    # 377 → 379（v1.6.23）：帮助页第三组「关键词」改成读数据表，为此多了两个
    #                  中文**列名**（取「关键词」「定义」两列）—— 它们是读表的键，
    #                  不是给玩家读的句子（真正的文案在表里）。这是唯一一次为
    #                  「列名」提基线：再涨仍然算违规。列名的根治办法是让导出
    #                  脚本给每行配 ASCII 键，等实装状态表时一起做。
    # 379 → 368（v1.6.24）：状态文案整批搬进数据表「状态」页，界面只读表 ——
    #                  名片那 11 行 tagBtn、功能栏那一份、地图图例、帮助页状态组
    #                  全部换成读 `RULES.states`；写死的那句「受保护（…）」也没了。
    # 368 → 364（v1.6.26）：追击窗那两个副标题（「下一步选择武器」「使用你手上的束具」
    #                  「需要手铐或绳索」）与瞄准池空那句长提示都改走文案键
    #                  （chase.pick.* / chase.noTool / aim.empty.tok）。
    #                  **基线只降不升**：这一轮没有新句子写进 JS。
    # 364 → 361（v1.6.28）：整备／购买／救援三句空池提示搬进文案键
    #                  （equip.none / buy.none / rescue.none）。
    # 363 → 361（v1.6.30）：打听／查地址那句「选择一个地区」改走文案键
    #                  （aim.pick.dist），区名列表整段删掉。
    # 361 → 363（v1.6.29）：**这一档为「读表的措辞」而提**（第 16 轮 S1）——
    #                  `陷入${t.name}状态` 是从数据表「状态」页的说明里读出
    #                  「谁给了谁」的那把钥匙，`状态` 是名片上那个行标（`kv` 的键）。
    #                  两处都不是给玩家读的句子：一句是匹配表里已有的措辞，
    #                  一句是既有的界面行标被搬到了条件渲染里。再涨仍然算违规。
    # 361 → 357（v1.6.31）：状态位置改认 `posKind`（badge/line/both/name），
    #                  三处中文比较（'徽章' / '状态行' / '两者'）换成了 ASCII ——
    #                  这是**为读表而减**，不是删文案。
    # 357 → 356（v1.6.34，第 21 轮）：`已用过` 这三个字搬进 文案/界面.md 的
    #   `act.used.short` —— 它现在还要在短提示里用一份（act.used.why），写两遍就会走样。
    # 356 → 355（v1.6.36，第 2-1 轮）：名片上那行「状态」并进徽章栏，
    #   于是 `状态` 这个标签字面量消失了（状态清单改成 stateList() 一份）。
    # 355 → 354（v1.6.37，第 2-2 轮）：`没有搜到任何人` 搬进 文案 `chase.none`
    #   —— 同一句现在还要给「搜到的人已经走了」用，写两遍就会走样。
    # 354 → 353（v1.6.38，第 2-3 轮）：失防的父子层级改成从数据表说明里解析
    #   「陷入A和B状态」，少了一个硬写的中文匹配串；基线跟着降。
    # 353 → 350（v1.6.42，第 2-7 轮）：监控区卡／摄像头卡／安装确认改写后，
    #   净少 3 处中文字面量（新加的三选一交互句全部走 文案/界面.md 的 after.*）。
    # 350 → 349（v1.6.44，第 2-9 轮）：休养确认框整段搬进 文案/界面.md 的 rest.*
    #   （昏迷在医院休养要加一句「并恢复意识」—— 顺手把旧模板里的句子移走，净减 1）。
    # 349 → 348（v1.6.45，第 2-10 轮）：束具处置弹窗的三选一句话全搬进 文案/界面.md
    #   的 bound.*（标题／选项／说明／短提示），界面里不再写死。
    # 348 → 335（v1.6.46，第 2-11 轮）：回合条的「激活中／动作／附赠动作／移动 N 步」
    #   改走 turn.act.ing／turn.used.*，物品详情（使用条件／非法／类别／按钮）与
    #   「选武器／选用法」改走 item.*／atk.pick.*。
    #   **基线只降不升**：这一轮没有新句子写进 JS。
    '_play_ui.js': 335,
    # 493 → 499（v1.6.0）：假证件「出示了假证件」、搜查「一个人也没搜出来」、
    # 以及「手上放不下（最多 3 件非一次性物品）」这类新规则自带的日志。
    # 499 → 503（v1.6.2）：淘汰那条规则的日志（「已被淘汰，无法监视」「手上空了」）。
    # 引擎这一份是软闸门，涨了只提示 —— 但它仍然只该因为「新规则要说话」而涨。
    # 503 → 504（v1.6.4）：自爆的平民账要自己报一句来源（区名＋空容量＋点数）。
    # 504 → 503（同一版）：防具判据改读数据表，`damage()` 里那个写死的 '枪弹' 没了。
    # 503（v1.6.6）：血债阈值事件改成队列（民众举报／特警空降／全城戒严）。
    #   新增的日志（特警空降、免费摄像、举报落地）与删掉的旧句子
    #   （写死车站那句、旧的 report.text）正好抵消，净数不变。
    # 503 → 505（v1.6.7）：市政厅「高级保密」接上了 —— 硬传时的一句拒绝
    #   （「市长在市政厅内，不能被监视」）＋ 市长踏进去时的一句「跟丢了目标」。
    #   这两句都绑着变量和分支，按规矩就该长在代码里。
    # 506 → 508（v1.6.10）：日志里的称呼加中立阵营前缀（R28）。
    # 508 → 511（v1.6.16）：潜藏的拒绝理由从「恒可」改成「必须明置」，
    #   多了一句 why（『无法潜藏：该角色已经处于暗置状态』）＋ 一条同一句的注释。
    #   `NM()` 用 CAMP_CN + '·' 拼出来，所以只多了「阵营」「中立」「·」三个字面量；
    #   这三处都在**日志模板**里，按规矩就该长在代码里（不是给玩家读的界面文案）。
    # 505 → 506（v1.6.8）：递交改成「每件各自一个去向」，多了一处目标校验的拒绝句
    #   （同一个 id 不存在会退到地上，必须先挡）。
    # 511 → 525（v1.6.17）：递交／丢弃拆分。新增的是**新规则自带的句子**：
    #   自由行为那一栏的三条名单（丢弃物品／放下 X／囚入 Y）＋ 三条拒绝理由
    #   （未持有所选物品／请指定一名递交对象／未知自由行为）＋ 丢弃落地的那句日志。
    #   全部绑着变量或分支，按规矩就该长在产生它的那一行旁边。
    # 525 → 526（v1.6.18）：搜查令接上刑警那条特性 —— `hasItem(c, '搜查令')`
    #   这一件东西的名字。物品名一直是字面量（'消音器' / '望远镜' 都是这么写的），
    #   `held` 里也只存名字、不存 id，所以这一处照旧。
    # 526 → 533 → 536 → 538（v1.6.22）：攻击范围进代码，然后狙击的数值也改成读表（R142）。
    #   ① 真正给玩家读的只有两句：「不在射程内（这件武器的攻击范围 +N…）」与「狙击失败／目标位于攻击范围之外」；
    #   ② 其余是**注释里被引号／反引号括起来的词**（**攻击范围 +N**、同区或邻区、数据表、表）——
    #      索引脚本连注释里的引号串都算，所以数字会比实际句数多。
    # 538 → 541（v1.6.31）：暗袭日志拆成两种理由（补刀 / 暗袭）。
    #   以前两种情况共用一句「这次攻击具有暗袭」，于是「明置的杀手近身攻击」
    #   也会报一句「未因这次攻击明置」—— 玩家读到的是一句假话。
    #   新增的是**新规则自带的句子**（补刀这个词、暗袭这个词各一份）。
    # 541 → 553（v1.6.31）：教父能力实装（R166）。新增的是**新规则自带的句子**：
    #   两条日志（被明置待决定／发动后暗置）＋ 四句拒绝理由（没有待决定的、
    #   不是教父、本局已用、只有明置才能发动）＋ 三步移动的三句拒绝理由。
    #   全部绑着条件分支，按规矩就该长在产生它的那一行旁边。
    # 554 → 553（v1.6.32，第 19 轮）：把 `<b>补刀</b>` 这个理由整条删掉 ——
    #   规则里没有「补刀」这个动作，暗袭只是关键词。少一个中文字面量，基线跟着降。
    # 553 → 555（v1.6.37，第 2-2 轮）：**补两条一直没实现的规则的日志**
    #   ——「击毙 X」「撕票 X」。规则书 §10.4 写着、常量表里也有 killOpinion／
    #   ransomExtra，但以前没有一行代码读它们（用户实测：马仔流血死掉，支持度不动）。
    #   这两句必须生在 `kill()` 里：只有那里同时知道「谁杀的」和「他当时关没关着」。
    # 555 → 560（v1.6.38，第 2-3 轮）：按用户新口径改写死者账 + 补非法物品扣分。
    #   新增的是**新规则自带的日志**（「黑方角色死亡」「被囚禁的警方角色死亡」
    #   「警方角色死亡（层级）」「警方使用了非法物品 X」＋「处于失防状态时受到伤害」
    #   替换旧死因），全部绑着变量/分支，按规矩就该长在产生它的那一行旁边。
    # 560 → 556（v1.6.40，第 2-5 轮）：初始物品改成读导出脚本解析的 r.initial，
    #   引擎里删掉「自带装备」「无」等硬写中文；新物品名全部由 itemNameById 从数据表取
    #   （搜查证／假证件／警官证）。新增的「只有警方角色才能搜查」「需要装备…」两条
    #   是有意的规则拒绝理由；中文**净减 4 处**，基线跟着降。
    # 556 → 572（v1.6.42，第 2-7 轮）：新规则自带的日志与拒绝理由 ——
    #   失能/携带/被携带的三条（被携带时不能携带、被携带自动脱离）、连同监视、
    #   搜查后三选一的按钮名与副标题（引擎的 bonusSources 一直是名字的家）、
    #   监视目标改为同区可见角色、新监控访问与暗袭失效。净增 16 处，均绑变量/分支。
    # 572 → 586（v1.6.44，第 2-9 轮）：采购／打听／就医三个附赠动作进引擎 ——
    #   两条「不是动作位」的拒绝理由、bonusSources 的三个副标题、
    #   就医的医院检查与日志、医院休养醒来的那一句。都是新规则自带、绑着分支的句子。
    # 586 → 596（v1.6.45，第 2-10 轮）：D12 束具 —— 手铐「只有警方角色才能使用」的
    #   拒绝理由（check 与 perform 共用一处字面量）、绳索把已明置目标变暗的日志
    #   「暗置（被制伏）」、救援回收／销毁束具的两条日志。全部绑着分支。
    '_play_engine.js': 596,
    '_play_template.html': 7,
}
# 引擎里的日志句子**只能**写在产生它的那一行旁边（一句话往往绑着一个变量和一层分支），
# 硬拆成 key 只会让代码不可读。它现在由 `文案/散落文案.md` 这个父级文档统一修改，
# 所以这里只作为「涨了多少」的提示，不当硬错误 —— 界面那两份才是「本该写进界面.md」的。
SCATTER_SOFT = {'_play_engine.js'}


def check_text_scatter(root):
    """数一数「直接写在代码里的中文」，涨了就报错。

    为什么要这条：文案表已经有 260 个键，但界面和引擎里还剩七百多处中文字面量。
    不设闸门的话，下一个人（包括我）加功能时会顺手再写两句中文进去 ——
    一两个月后，你想改一句提示语就得 grep 三个文件。
    这条不要求把存量清零（那是另一场大工程），只要求**不再变多**。
    """
    import importlib
    sys.path.insert(0, os.path.join(root, '_构建'))
    try:
        ti = importlib.import_module('_text_index')
    except Exception as e:
        warn('散落文案', f'索引脚本跑不起来（{e}），这一条跳过')
        return
    # 索引是给人查行号用的，长期不更新就会「查到旧行号」—— 比没有更坑。
    idx = os.path.join(root, '文案', '索引-散落文案.md')
    newest = max(os.path.getmtime(os.path.join(root, '_构建', f))
                 for f in ('_play_ui.js', '_play_engine.js', '_play_template.html'))
    if os.path.exists(idx) and os.path.getmtime(idx) < newest:
        warn('散落文案', '文案/索引-散落文案.md 比源码旧 —— 跑 python _构建/_text_index.py 刷新')

    for name, n in ti.counts():
        base = SCATTER_CAP.get(os.path.basename(name.split('（')[-1].rstrip('）')))
        if base is None:
            continue
        if n > base:
            msg = (f'{name} 的中文字面量 {n} 处，超过基线 {base}'
                   '　—— 新文案请写进 文案/界面.md（有键）或 文案/散落文案.md（整句）')
            soft = os.path.basename(name.split('（')[-1].rstrip('）')) in SCATTER_SOFT
            (warn if soft else fail)('散落文案', msg)
        elif n < base:
            warn('散落文案', f'{name} 降到 {n} 处（基线 {base}）'
                             '　—— 把 SCATTER_CAP 里的数字改小一档，闸门才跟得上')


def check_text_override(root):
    """校验 `文案/散落文案.md` 里填好的「改为」都还锚得上。

    为什么单独查：那些替换只在构建时发生。构建失败当然会挡住，但体检先看一眼更省事 ——
    尤其在你改过源码、行号漂了之后，能立刻知道哪一条要重锚。
    """
    import importlib
    sys.path.insert(0, os.path.join(root, '_构建'))
    try:
        ov = importlib.import_module('_text_override')
    except Exception as e:
        warn('文案覆盖', f'覆盖脚本跑不起来（{e}），这一条跳过')
        return
    doc = os.path.join(root, ov.DOC_REL)
    entries = ov.load(doc)
    if not entries:
        warn('文案覆盖', '文案/散落文案.md 还没有生成 —— 跑 python _构建/_text_index.py')
        return
    filled = [e for e in entries if e['dst']]
    for name in ('_play_engine.js', '_play_ui.js'):
        src = read(os.path.join(root, '_构建', name))
        for e in ov.check(name, src, entries):
            fail('文案覆盖', e)
    if filled:
        print(f'    （文案覆盖：{len(filled)} 条已填「改为」，构建时生效）')
    # 表比源码旧 → 「改了却没生效」的典型来源
    newest = max(os.path.getmtime(os.path.join(root, '_构建', f))
                 for f in ('_play_ui.js', '_play_engine.js'))
    if os.path.getmtime(doc) < newest:
        warn('文案覆盖', '文案/散落文案.md 比源码旧 —— 跑 python _构建/_text_index.py 刷新（会保留你填的「改为」）')


def check_tip(tpl, ui):
    """轻提示（短提示框）的两条契约 —— 用户 2026-12-12 第 19 轮点名。

    ① **上边距＝左边距**：纵向位置必须是「顶栏实测高度 ＋ 同一道 gap」。
       以前写死 `top:46px*ui`，顶栏高度却随字号在 44–53px 之间变，
       于是上边距 2–7px、左边距 26px —— 两块白留得不一样多（实测截图）。
       这条拦的是「有人图省事改回一个固定数字」。
    ② **强制换行**：`rich()` 里那条 `\\n → <br>` 是唯一出口（`tip()`、
       弹窗正文、名片说明都走它）。删掉它，所有带换行的文案会挤成一行，
       而且**不会报错** —— 所以钉在这里。
    """
    i = tpl.find('.tipbox{')
    if i < 0:
        return fail('轻提示', '找不到 .tipbox 的样式')
    block = tpl[i:tpl.find('}', i) + 1]
    m = re.search(r'top:\s*([^;]+);', block)
    if not m:
        fail('轻提示', '.tipbox 没有 top —— 它会掉到屏幕顶上，压住顶栏')
    elif '--top-h' not in m.group(1):
        fail('轻提示', f'.tipbox 的 top 又写成固定值「{m.group(1).strip()}」——'
                      '纵向要跟着顶栏实测高度走（--top-h ＋ --tip-gap）')
    if '--tip-gap' not in block:
        fail('轻提示', '.tipbox 没有 --tip-gap —— 上下与左右的留白会各写一份，迟早不一致')
    if 'syncTopH()' not in ui:
        fail('轻提示', 'syncTopH() 不见了 —— --top-h 没人写，位置会退回 CSS 里的兜底值')
    i = ui.find('function tip(')
    j = ui.find('\nfunction ', i + 1)
    tipbody = ui[i:j if j > 0 else len(ui)]
    if 'syncTopH()' not in tipbody:
        fail('轻提示', 'tip() 里没有调用 syncTopH() —— 换字号后位置不会重算')
    if "replace(/\\\\n/g, '<br>')" not in ui:
        fail('轻提示', 'rich() 的「\\n → <br>」不见了 —— 强制换行会失效（且不报错）')


    # ③ **倒计时条只在它真的在倒计时时露出来**（第 2-2 轮用户定的口径）：
    #    两个场合 —— 预览「这条提示会亮多久」，以及「等你再按一次键、超时就作废」。
    #    其余场合都藏在 `.tipbox.nobar` 下。以前是全局 display:none（第 2-1 轮），
    #    用户实测后说「该显示的时候也得显示」，于是从「一直关」改成「按场合开」。
    if not re.search(r'\.tipbox\.nobar \.pbar\{display:none\}', tpl):
        fail('轻提示', '「没有倒计时的时候把条藏起来」这条规则不见了 —— '
                      '它会被读成「限时作答」（`.tipbox.nobar .pbar{display:none}`）')
    if 'toggle(\'nobar\'' not in ui and 'toggle("nobar"' not in ui:
        fail('轻提示', 'tip() 不再按场合切换 nobar —— 倒计时条会一直画在每条提示上')
    # ④ 「提示：」是**标签**，而且只在提醒／警告时加（第 2-2 轮）：
    #    「为什么不能点」「刚才做了什么」都不加，否则显得多余。
    if "L('tip.label')" not in ui or 'class="lb"' not in ui:
        fail('轻提示', '「提示：」这个标签不见了（文案键 tip.label / .lb）')
    if "o.label === true" not in ui:
        fail('轻提示', '「提示：」不再由 label 开关控制 —— 会又变成每条都顶两个字')
    # ⑤ 二次确认那一处必须**显式打开**条与标签：它是「真的在倒计时」的场合。
    i = ui.find('function keyAsk(')
    j = ui.find('\nfunction ', i + 1)
    body = ui[i:j if j > 0 else len(ui)]
    if 'bar: true' not in body:
        fail('轻提示', 'keyAsk() 没有打开倒计时条 —— 「等你再按一次键」正是该显示它的场合')
    # ⑥ tip() 的签名只有 (msg, opt)。以前 keyAsk 把回调当第 4 个参数传进去，
    #    被安静地丢掉：超时不取消、绿格不还。这里拦一句，提醒别再传第 4 个。
    # （只认「第 2 个参数是毫秒数、后面还跟着东西」这个老形状：现在的第 2 个参数
    #   是一个对象，对象里当然有一堆逗号，按逗号数数会误报。）
    if re.search(r'tip\([^;]{0,80}?,\s*(?:ASK_MS|\d+)\s*,', ui):
        fail('轻提示', '有一处 tip() 用了 (msg, 毫秒, 回调) 的老写法 —— '
                      '第 3 个参数会被丢掉，请写成 (msg, { ms, onClose })')


def check_meters(ui):
    """支持度那把尺：**色块和刻度必须用同一套坐标**（第 2-1 轮用户报的 bug）。

    「警方支持度不从正中间出发」的真因不是 50% 写错了，而是两个基准：
    刻度被换成「整数设备像素的 i*step」，色块却还按容器的百分比摆。
    尺子比容器短一截时（408 的容器、step 只有 5，刻度只铺到 350），
    零点在 175、色块从 204 起 —— 差 29px。
    现在两边都走 `P(i) = round(i·宽·DPR/70)/DPR`，尺身铺满、零点正好在正中。
    """
    i = ui.find('function layTicks()')
    if i < 0:
        return fail('支持度尺', 'layTicks() 不见了 —— 刻度与色块会各摆各的')
    j = ui.find('\nfunction ', i + 1)
    body = ui[i:j if j > 0 else len(ui)]
    if 'Math.round(i * W * dpr / N) / dpr' not in body:
        fail('支持度尺', '刻度不再对齐设备像素 —— 1px 的线会被摊成深浅不一（第 5 轮的老问题）')
    if "sb.querySelector('.f')" not in body or 'f.style.left = a' not in body:
        fail('支持度尺', '色块没有跟着刻度走 —— 会再次出现「不从正中间出发」')
    if 'data-sp=' not in ui:
        fail('支持度尺', '尺身上没有 data-sp —— layTicks() 不知道当前是多少点')


def check_statebar(ui):
    """名片上只剩**一排徽章**（第 2-1 轮，用户：「我略微倾向于仅保留徽章栏」）。

    为什么钉住：以前「徽章栏」和「状态行」各走一遍状态表、各有一套筛法。
    父状态优先之后，徽章把「被制伏／昏迷／被震慑」顶了上去，状态行于是常常
    只剩一句「正常」—— 同一件事两处说，用户说「界限依然模糊不清」。
    现在只有 `stateList()` 一份清单，徽章和文字摘要都从它取。
    这条拦的是「有人再补一行状态文字」，一补就又变成两处说同一件事。
    """
    if 'function stateList(' not in ui:
        return fail('状态一排', 'stateList() 不见了 —— 徽章和文字摘要会各走一套清单')
    # `stateLineHTML` 允许**存在**（用户第 2-2 轮的规矩：能禁用就别删），
    # 但**不许有调用点** —— 定义一次、调用一次，就是两处说同一件事（那正是要合并的）。
    if ui.count('stateLineHTML(') > 1:
        fail('状态一排', '`stateLineHTML()` 又被调用了 —— 名片会和徽章栏说同一件事；'
                        '真要加回那一行，就把徽章那一排去掉')
    if 'stateSegs' in ui:
        fail('状态一排', '名片上的「状态」那一行回来了（stateSegs）—— 它和徽章栏说的是同一件事')
    if 'stateList(c).map(x => stTag' not in ui:
        fail('状态一排', 'stateTags() 不再读 stateList() —— 两处清单迟早说不一样的话')
    # 只看**角色名片**那一段：建筑卡上也有一个「状态」（完好／已炸毁），
    # 那是另一件事，不该被这条拦。
    i = ui.find('function charCard(')
    j = ui.find('\nfunction ', i + 1)
    if i > 0 and '<span class="k">状态</span>' in ui[i:j]:
        fail('状态一排', '角色名片又画了「状态」这一行 —— 它和徽章栏说的是同一件事')


def check_timetravel(ui):
    """撤销／重做之后，界面上那些「我记着已经做过」的印记必须一起作废。

    用户 2026-12-12 第 20 轮报的 bug：教父发动能力后撤销，系统不再问。
    真因不在引擎（快照里有 `st.gfAsk`），而在界面侧那枚 `GF_ASKED` ——
    它不进快照，撤销把它留在原地，于是 `maybeGodfather()` 认为「已经问过」。
    凡是「因为已经弹过窗 / 已经选过」而压在界面上的旗子，都得在这里清掉。
    """
    i = ui.find('function clearUIOnTimeTravel()')
    if i < 0:
        return fail('时光倒流', '找不到 clearUIOnTimeTravel() —— 撤销后界面会停在上一帧')
    j = ui.find('\n}', i)
    body = ui[i:j]
    if 'GF_ASKED' not in body:
        fail('时光倒流', 'clearUIOnTimeTravel() 没有清 GF_ASKED —— 教父撤销后不会再问')
    # 撤销的两条入口（面板按钮 / 快捷键）都必须走这个清理函数
    for pat, what in ((r"#do-undo'?\),?\s*\}?\s*;?\s*if\s*\(u\)", '面板撤销按钮'),
                      (r"k === 'z'", 'Ctrl+Z')):
        m = re.search(pat, ui)
        if m and 'clearUIOnTimeTravel()' not in ui[m.start():m.start() + 260]:
            line = ui[:m.start()].count('\n') + 1
            fail('时光倒流', f'{what}那一路（第 {line} 行）没有调 clearUIOnTimeTravel()')


def check_offacts(ui, tpl):
    """不可用的动作按钮：**看得清** ＋ **点得动**（用户 2026-12-13 第 21 轮）。

    以前是 `disabled` 属性 ＋ `opacity:.26`。两件事一起坏：
      · 文字（动作名、以及「为什么不能做」那行）在 .26 下读不出来；
      · `disabled` 的按钮浏览器**不派发 click**，玩家点了没反应，只能猜。
    现在改成 `aria-disabled` ＋ `.dis` 类：按钮可点可聚焦，点下去弹短提示。
    这条只拦「有人图省事改回 disabled」和「改回了 disabled、`.dis` 样式却留着」。
    """
    if '.abtn:disabled' in tpl or '.abtn.dis' not in tpl:
        fail('不可用动作', '动作按钮又用回 `:disabled` 了 —— 那样点不动，'
                          '玩家只能盯着灰字猜原因（应保留 `.abtn.dis`）')
    if 'aria-disabled="true"' not in ui or 'data-why=' not in ui:
        fail('不可用动作', '按钮上没有 aria-disabled／data-why —— 点了说不出「为什么现在做不了」')
    i = ui.find('const bindBtn = ')
    if i < 0:
        return fail('不可用动作', '找不到 bindBtn() —— 三个按钮组各自绑 click 的时代，'
                                  '总有一组会漏掉「不可用」这条判据')
    body = ui[i:i + 700]
    if "getAttribute('aria-disabled')" not in body or 'tip(' not in body:
        fail('不可用动作', 'bindBtn() 没有「不可用 → 弹短提示」那一条')


def check_whytips(ui, eng, txt, R):
    """「哪里不成立」与「怎样才成立」是两句话（用户 2026-12-14 第 22 轮）。

    以前副标题和点下去的短提示引的是**同一个** `ck.why` —— 同一句说两遍。
    现在副标题留引擎那句短的，点下去弹 `actwhy.<id>` 那句「怎么才行」。
    这条拦四件事：
      ① 有人把 `whyTip()` 拆了、或让它退回副标题；
      ② 新加动作没写 `actwhy`（会静默退回通用句，玩家读到一句废话）；
      ③ 「放下／囚入」这类提示又变回不点名的说法（用户同轮第 3 条）；
      ④ 「在地图上点」的流程里又弹会自己消失的短提示（横幅已经在说同一件事）。
    """
    if 'function whyTip(' not in ui or 'why.tip.join' not in ui:
        fail('两句话', 'whyTip()／why.tip.join 不见了 —— 短提示会退回和副标题同一句')
    keys = set(re.findall(r'^### (\S+)$', txt, re.M))
    for k in ('why.tip.generic', 'why.tip.join', 'name.camp'):
        if k not in keys:
            fail('两句话', f'文案缺键 `{k}`')
    for row in (R.get('panel') or []):
        pid = row.get('id')
        if pid and ('actwhy.' + pid) not in keys:
            fail('两句话', f'动作 `{pid}` 没有 actwhy 文案 —— 点下去只会把副标题再说一遍')

    # 「点名」：放下／囚入的三条提示都要带 {who}
    for k in ('drop.ok', 'drop.ok.warn', 'drop.jail.ok'):
        m = re.search(r'^### ' + re.escape(k) + r'\n(.*?)(?=\n### |\Z)', txt, re.S | re.M)
        if not m:
            fail('两句话', f'文案缺键 `{k}`')
        elif '{who}' not in m.group(1):
            fail('两句话', f'`{k}` 没写 {{who}} —— 同名多人时又分不出是谁')
    if 'const idTxt' not in ui or 'name.camp' not in ui:
        fail('两句话', 'idTxt() 不见了 —— 跨阵营同名（警方的私家侦探）会退回只写名字')
    if 'tagLetter(x)' not in eng:
        fail('两句话', '自由行为「放下 X」没带 A／B —— 同方两个同名角色分不出是谁')

    # 横幅接管：三个「在地图上点」的入口进场都要收掉残留短提示，且不再弹新的
    for fn in ('askTarget', 'askBuildingTarget', 'askDistrictTarget'):
        i = ui.find('function ' + fn + '(')
        if i < 0:
            fail('两句话', f'找不到 {fn}()')
        else:
            body = ui[i:i + 900]
            if 'hideTip()' not in body:
                fail('两句话', f'{fn}() 没有 hideTip() —— 会带着倒计时和横幅并排出现')
    if 'chase.tip' in keys:
        fail('两句话', 'chase.tip 又回来了 —— 追击的提示由顶部横幅给，不要再弹短提示')


def check_defaults(ui, txt):
    """默认值集中管理：PREFS 是唯一真源，RESET 读它的快照。

    以前字号保底写着 `PREFS.ui = 100; applyUI(100)`，改默认字号就得同时改
    三处；提示文案里还写着「回到 100%」，改完默认值就变成假话。
    这条只拦「写死数字」，不规定数值是多少 —— 换默认值不必改体检。
    """
    if 'const PREFS_DEFAULT = Object.assign({}, PREFS);' not in ui:
        fail('默认值', 'PREFS_DEFAULT 快照不见了 —— 重置会没有唯一真源')
    pats = ((r'PREFS\.ui\s*=\s*\d+', 'PREFS.ui 写死了数字'),
            (r'applyUI\(\s*\d+\s*\)', 'applyUI 传了写死的数字'),
            (r'syncSizeCtl\(\s*\d+\s*\)', 'syncSizeCtl 传了写死的数字'))
    for pat, what in pats:
        for m in re.finditer(pat, ui):
            line = ui[:m.start()].count('\n') + 1
            fail('默认值', f'{what}（第 {line} 行）—— 复位应读 PREFS_DEFAULT.ui')
    m = re.search(r'### set\.size\.reset\s*\n(.*?)(?=\n### |\Z)', txt, re.S)
    if m and re.search(r'\d+\s*%', m.group(1)):
        fail('默认值', '文案 set.size.reset 写了具体百分数 —— 改默认值后这句会骗人')


def check_keymap(ui, R):
    """键位不撞车 —— 用户 2026-12-11 的明确要求（「按键不得重复」）。

    只认 KEYMAP 这张表：空格／Enter／Esc／F1／R 是「状态键」，由 keyPress() 按
    当前界面状态分派，不在表里。宣传与恐吓共用 2 是有意的 —— 一个只出现在
    警方面板、一个只出现在黑方面板，同一时刻不可能两个都在。
    """
    i = ui.index('const KEYMAP = {')
    j = ui.index('\n};', i)
    block = ui[i:j]
    seen, ids = {}, []
    for m in re.finditer(r'^\s{2}(\w+):\s*\{([^}]*)\}', block, re.M):
        aid, body = m.group(1), m.group(2)
        ids.append(aid)
        km = re.search(r'k:\s*\[([^\]]*)\]', body)
        if not km:
            fail('键盘键位', f'{aid} 在 KEYMAP 里没有 k: […]')
            continue
        for k in re.findall(r"['\"]([^'\"]+)['\"]", km.group(1)):
            if len(k) != 1:
                fail('键盘键位', f'{aid} 的键「{k}」不是单个字符')
            seen.setdefault(k, []).append(aid)
    twins = {'speech', 'intimidate'}
    for k, who in sorted(seen.items()):
        if len(who) > 1 and not set(who) <= twins:
            fail('键盘键位', f'键 {k.upper()} 被 {"、".join(who)} 同时占用 —— 按下去只会命中一个')
    # useitem 是界面自己的聚合按钮（治疗／炸毁／自爆按「用法」分派），不是动作表的一行
    # move／useitem 是界面自己的聚合入口；jail 是「自由行为」里的一颗
    # （第 2-2 轮：I ＝ 囚入）。三者都不在动作表里，但都是真的键位。
    real = {a.get('id') for a in (R.get('actions') or [])} | {'move', 'useitem', 'jail'}
    for aid in ids:
        if aid not in real:
            fail('键盘键位', f'KEYMAP 里的「{aid}」不是动作表里的 id')


def main():
    TEXT = _text_md.load(TXT)
    ui, tpl, eng = read(UI), read(TPL), read(ENG)
    R = json.load(open(os.path.join(ROOT, '产出', 'rules.json'), encoding='utf-8'))

    check_text(TEXT, ui, tpl)
    check_panel(R, TEXT, eng)
    check_ids(R)
    check_bonus(R, eng)
    check_sets(R)
    check_damage_types(R)
    check_terms(ui, tpl, eng, read(TXT))
    check_night(tpl, ui, OUT)
    check_adj_geometry()
    check_map_ink(tpl)
    check_defaults(ui, read(TXT))
    check_tip(tpl, ui)
    check_statebar(ui)
    check_meters(ui)
    check_timetravel(ui)
    check_whytips(ui, eng, read(TXT), R)
    check_offacts(ui, tpl)
    check_js_syntax(ROOT)
    check_js_globals(ui, eng)
    check_text_scatter(ROOT)
    check_text_override(ROOT)
    check_keymap(ui, R)
    check_fresh()

    for sec in ('文案缺键', '动作面板', '附赠动作', '开局布置', '伤害类型', 'id', '旧名回潮', '相邻几何', '昼夜',
                'JS 语法', 'JS 全局名', '散落文案', '文案覆盖', '文案死键', '产物', '默认值', '键盘键位', '轻提示', '状态一排', '支持度尺', '时光倒流', '不可用动作', '两句话'):
        rows = [m for s, m in FAIL if s == sec] + [m for s, m in WARN if s == sec]
        if not rows:
            continue
        hard = any(s == sec for s, _ in FAIL)
        print(f"\n[{'FAIL' if hard else 'WARN'}] {sec}（{len(rows)}）")
        for m in rows:
            print('   ' + m)

    if FAIL:
        print(f'\n=== 体检未通过：{len(FAIL)} 个硬问题，{len(WARN)} 个警告 ===')
        sys.exit(1)
    if WARN:
        print(f'\n=== 通过，但有 {len(WARN)} 个警告 ===')
        return
    print('\n=== 全部通过 ===')


if __name__ == '__main__':
    main()
