# -*- coding: utf-8 -*-
"""
P1a · 沙盒裁判器 —— 构建脚本

  python _构建/_play_build.py

输入：产出/rules.json · _cells.json · _adj.json · _theme.py · _play_template.html
      · _play_engine.js · _play_ui.js · 文案/*.md
输出：产出/沙盒-梵托拉诺-裁判器.html（单文件，双击即用）

文案从 文案/界面.md 读（纯文本，能直接改、能 diff）。
动作面板的清单从 rules.json 的 actions 生成，不再手抄第二份。
"""
import json, math, os, sys

# bat 里是 chcp 936，cmd 按 GBK 解码。不要强行改成 utf-8（会乱码），
# 只保证遇到编不出的字符时变成 ? 而不是整个构建崩掉。
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(errors='replace')

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
sys.path.insert(0, BASE)

from _theme import css_vars, js_theme, BOARD, SIDES, INK, TILE, CAM
import _text_md
import _text_override as OV
import _map_terrain as TERRAIN

TEXT = _text_md.load(os.path.join(ROOT, '文案', '界面.md'))

CELLS = json.load(open(os.path.join(BASE, '_cells.json'), encoding='utf-8'))
ADJ = json.load(open(os.path.join(BASE, '_adj.json'), encoding='utf-8'))
RULES = json.load(open(os.path.join(ROOT, '产出', 'rules.json'), encoding='utf-8'))
SETS = json.load(open(os.path.join(BASE, '_sets.json'), encoding='utf-8'))  # 开局 set（双方各 5 套，第 2-4 轮各加一套）

ORDER = ['墓园', '坡顶', '石板巷', '大拱门', '车站', '新城', '烟囱区', '钟楼',
         '河湾', '铁桥', '货场', '码头', '渔市', '滨海道']
DENSE = {'墓园': '稀疏', '坡顶': '一般', '石板巷': '一般', '大拱门': '一般', '车站': '密集',
         '新城': '一般', '烟囱区': '稀疏', '钟楼': '密集', '河湾': '稀疏', '铁桥': '一般',
         '货场': '稀疏', '码头': '密集', '渔市': '密集', '滨海道': '一般'}
CAPB = {'密集': 3, '一般': 2, '稀疏': 1}
BLDG = {'钟楼': ['市政厅', '邮局'], '石板巷': ['酒馆'], '大拱门': ['报社'],
        '坡顶': ['旅馆', '邮局'], '车站': ['警察局', '报社'], '新城': ['医院', '监狱'],
        '烟囱区': ['市场'], '河湾': ['市场'], '铁桥': ['医院'], '码头': ['市场', '旅馆'],
        '渔市': ['酒馆'], '货场': ['市场'], '滨海道': ['酒馆', '旅馆'], '墓园': ['邮局']}


def capacity(k):
    n = CAPB[DENSE[k]]
    if '报社' in BLDG[k]:
        n += 1
    return n


# ---------------------------------------------------------------- 几何（与 _build2.py 同源）

def centroid(p):
    A = cx = cy = 0
    for i in range(len(p)):
        x0, y0 = p[i]; x1, y1 = p[(i + 1) % len(p)]
        f = x0 * y1 - x1 * y0; A += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f
    A *= 0.5
    return (cx / (6 * A), cy / (6 * A)) if abs(A) > 1e-6 else p[0]


def inside(pt, poly):
    x, y = pt; c = False; n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]; x1, y1 = poly[(i + 1) % n]
        if ((y0 > y) != (y1 > y)) and (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0):
            c = not c
    return c


def dedge(pt, poly):
    x, y = pt; best = 1e9
    for i in range(len(poly)):
        x0, y0 = poly[i]; x1, y1 = poly[(i + 1) % len(poly)]
        dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy
        t = 0 if L2 == 0 else max(0, min(1, ((x - x0) * dx + (y - y0) * dy) / L2))
        best = min(best, math.hypot(x - (x0 + t * dx), y - (y0 + t * dy)))
    return best


def pole(poly):
    c = centroid(poly)
    xs = [q[0] for q in poly]; ys = [q[1] for q in poly]
    best = None; bd = -1
    for gx in range(int(min(xs)), int(max(xs)) + 1, 5):
        for gy in range(int(min(ys)), int(max(ys)) + 1, 5):
            if not inside((gx, gy), poly):
                continue
            d = dedge((gx, gy), poly)
            if d > bd:
                bd = d; best = (gx, gy)
    if best is None:
        best = c; bd = 20
    return (best[0] * 0.70 + c[0] * 0.30, best[1] * 0.70 + c[1] * 0.30, bd)


def rounded(poly, r=24):
    n = len(poly); d = []
    for i in range(n):
        px, py = poly[i - 1]; vx, vy = poly[i]; nx, ny = poly[(i + 1) % n]
        l1 = math.dist((px, py), (vx, vy)); l2 = math.dist((vx, vy), (nx, ny))
        rr = max(0.0, min(r, 0.42 * l1, 0.42 * l2))
        if rr < 3:
            d.append(('L' if d else 'M') + f'{vx:.1f},{vy:.1f}')
        else:
            a1 = (vx + (px - vx) * rr / l1, vy + (py - vy) * rr / l1)
            a2 = (vx + (nx - vx) * rr / l2, vy + (ny - vy) * rr / l2)
            d.append(('L' if d else 'M') + f'{a1[0]:.1f},{a1[1]:.1f}')
            d.append(f'Q{vx:.1f},{vy:.1f} {a2[0]:.1f},{a2[1]:.1f}')
    return ' '.join(d) + ' Z'


POLES = {k: pole(CELLS[k]) for k in CELLS}

ICON = {
    '市政厅': '<path d="M3 11 L12 4.6 L21 11"/><path d="M5.5 11 V18.4"/><path d="M12 11 V18.4"/><path d="M18.5 11 V18.4"/><path d="M3 19 H21"/>',
    '警察局': '<path d="M12 3.6 L19.4 6.4 V11.6 C19.4 16.2 15.9 19.2 12 20.6 C8.1 19.2 4.6 16.2 4.6 11.6 V6.4 Z"/><path d="M9.4 11.6 L11.4 13.6 L15 9.8"/>',
    '监狱': '<path d="M5 3.4 V20.6"/><path d="M10 3.4 V20.6"/><path d="M15 3.4 V20.6"/><path d="M20 3.4 V20.6"/><path d="M3.4 8.2 H21.6"/><path d="M3.4 15.6 H21.6"/>',
    '医院': '<path d="M12 4.2 V19.8"/><path d="M4.2 12 H19.8"/>',
    '邮局': '<path d="M4.5 7.2 H19.5 V16.8 H4.5 Z"/><path d="M4.5 7.2 L12 12.6 L19.5 7.2"/>',
    '报社': '<path d="M4.4 5.2 H17.4 V19.2 H4.4 Z"/><path d="M7.2 9 H14.6"/><path d="M7.2 12.2 H14.6"/><path d="M7.2 15.4 H11.8"/><path d="M17.4 8.6 H20 V17.4 A1.8 1.8 0 0 1 18.2 19.2"/>',
    '酒馆': '<path d="M5.2 10 H14.4 V16.8 A3.2 3.2 0 0 1 11.2 20 H8.4 A3.2 3.2 0 0 1 5.2 16.8 Z"/><path d="M14.4 11.8 H17 A2.1 2.1 0 0 1 17 16 H14.4"/><path d="M5.2 10 A2 2 0 0 1 7.3 8.6 A2.3 2.3 0 0 1 9.8 7 A2.3 2.3 0 0 1 12.3 8.6 A2 2 0 0 1 14.4 10"/>',
    '市场': '<path d="M4.6 9.4 L6.8 4.6 H17.2 L19.4 9.4"/><path d="M3.8 9.4 Q5.9 12.2 8 9.4 Q10.1 12.2 12.2 9.4 Q14.3 12.2 16.4 9.4 Q18.3 12.2 20.2 9.4"/><path d="M5.6 9.6 V19.8"/><path d="M18.4 9.6 V19.8"/><path d="M5.6 15.4 H18.4"/>',
    '旅馆': '<path d="M3.4 19.4 V10.2"/><path d="M3.4 15.4 H20.6 V19.4"/><path d="M6.4 15.4 V12.2 H10.8 V15.4"/>',
    # 摄像头（v1.5.2）：镜头筒 + 机箱 + 立杆 + 底座。
    # 画成「机箱 + 右侧更宽的镜头罩」——这是「摄像机」最省笔画的写法；
    # 下面那根杆和一条底座线把它从「一台放在桌上的录像机」拉回「挂在街上的东西」。
    # 只用 4 笔：再细的零件（云台、支架螺丝）在手机上一缩就糊成一片。
    # 只留三笔：机箱、镜头罩、一根短立柱。第一版还画了底座横线，
    # 实测在地图默认缩放下（一个圆只有 15 像素）它和红点糊成一团 —— 删了。
    '监控': '<path d="M4.6 8.8 H13.0 A1.7 1.7 0 0 1 14.7 10.5 V13.1 A1.7 1.7 0 0 1 13.0 14.8 H4.6 A1.7 1.7 0 0 1 2.9 13.1 V10.5 A1.7 1.7 0 0 1 4.6 8.8 Z"/>'
            '<path d="M14.7 10.7 L19.5 8.3 V15.3 L14.7 12.9"/>'
            '<path d="M8.7 14.8 V18.6"/>',
    # 黑方窝点：一间没有门牌的小屋子（地面线 + 单坡屋顶 + 门）
    '窝点': '<path d="M3 20.4 H21"/><path d="M6.4 20.4 V12.6 L12 8.6 L17.6 12.6 V20.4"/>'
            '<path d="M10.4 20.4 V16.2 H13.6 V20.4"/>',
}

# 陆地比 14 个区大一圈。北／东／西三边的内陆具体画什么（山、田、路、港）
# 在 `_map_terrain.py` 里 —— 那边是纯美术，改起来不碰规则；这里只管区怎么排。
# 海岸线不是手画的：它由「区的最南轮廓 + 一段留白」算出来，所以永远不会切进区里。


def token_grads():
    """棋子底的六道渐变：三阵营 × 明置／暗置。

    为什么是 SVG 渐变而不是 CSS：SVG 里底色是一个 <circle fill="…">，
    CSS 的 fill 优先级高于属性，写了就会把渐变盖成一块死色；
    而在 file:// 下 CSS 里的 url(#id) 又会被当成绝对地址。
    所以渐变放 defs、由 JS 写成属性 fill="url(#tkPoliceRev)"。

    值的唯一来源是 `_theme.TILE`。右栏那枚 .chip 用同一组颜色画同在向的
    CSS 渐变 —— 两处必须看得出是同一枚棋子，所以不许各写一份十六进制。"""
    T = TILE

    def g(gid, top, bot):
        return (f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
                f'<stop offset="0" stop-color="{top}"/>'
                f'<stop offset="1" stop-color="{bot}"/></linearGradient>')

    return (g('tkPolice', T['policeBgTop'], T['policeBgBot'])
            + g('tkPoliceRev', T['policeRevBg'], T['policeRevBgBot'])
            + g('tkMafia', T['mafiaBgTop'], T['mafiaBgBot'])
            + g('tkMafiaRev', T['mafiaRevBg'], T['mafiaRevBgBot'])
            + g('tkNeutral', T['neutralBgTop'], T['neutralBgBot'])
            + g('tkNeutralRev', T['neutralRevTop'], T['neutralRevBot']))


def bldg_grads():
    """两枚渐变，给「特殊建筑」和「窝点」的方框用。
       上半黑 → 下半阵营色。它不是装饰：颜色往下走 = 这栋楼归谁。
       写在属性里（fill="url(#spGrad)"），不走 CSS —— file:// 下 CSS 的 url(#id) 会失效。"""
    def g(gid, bottom, flat=0.55):
        """flat ＝ 上半截纯黑占到百分之几才开始渐变。

        建筑用 0.55：它是一块 34×34 的方底，下半截的面积足够承载那点颜色。
        摄像头用 0.42 —— 圆的下半截**几何上只有一条窄弧**，同样的 0.55
        会把颜色压到最后 1/5 里，蓝和灰在 26 像素的圆上几乎分不出来。
        （实测过：0.55 的灰底和蓝底并排时看不出区别，0.42 才分得开。）
        """
        return (
            f'<linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1">'
            f'<stop offset="0" stop-color="{INK["main"]}"/>'
            f'<stop offset="{flat}" stop-color="{INK["main"]}"/>'
            f'<stop offset="1" stop-color="{bottom}"/>'
            '</linearGradient>')
    # 上半黑、下半蓝：市政厅 / 警察局 / 监狱，以及**天网摄像头**
    # 上半黑、下半红：黑方窝点
    # 上半黑、下半冷灰：**普通摄像**（警方自己装的那颗，不是官方系统）
    return (g('spGrad', SIDES['police']['line'])
            + g('hoGrad', SIDES['mafia']['line'])
            + g('camGrad', CAM['gray'], flat=0.42))


# 「无限大」的两张纸（夜幕 #night / #nightTok、压暗层 #dim）的覆盖范围。
# **不能等于画布** —— 玩家把地图缩到 20% 时会看见纸的边缘，边缘外面
# 露出来的就是没压暗的地图（第 6 轮实测：夜幕右边那条硬边就露出来了）。
# 20% 时可视区最大到 x∈[-3880, 5520]、y∈[-3000, 4000]（clampCam 的
# 28% 余量算出来的极限），所以这里取 24000 见方 —— 再缩也看不到边。
# 一张矩形而已，栅格化只算与视口相交的那块，代价可以忽略。
DIM = dict(x=-9000, y=-9000, w=24000, h=24000)
BIGBOX = f'x="{DIM["x"]}" y="{DIM["y"]}" width="{DIM["w"]}" height="{DIM["h"]}"'


def build_map():
    """裁判器用的地图：底层（海／内陆）＋ 区、区名。
       建筑、角色、容量都由 JS 画 —— 窝点要按局势隐藏，静态烤进 SVG 就动不了了。"""
    # 画布范围：模板 viewBox 是 -120 -200 1880 1400，四面各留余量给遮罩与海
    VB = dict(x=-140, y=-220, w=1920, h=1440)

    out = [
        '<defs>',
        TERRAIN.defs(BOARD),
        token_grads(),
        bldg_grads(),
        # 压暗层：白＝显示黑纸（暗），黑＝挖掉（亮）。把"当前看的那一块"填进 dimD 即自动点亮
        f'<mask id="dimHole" maskUnits="userSpaceOnUse" '
        f'{BIGBOX}>'
        f'<rect {BIGBOX} fill="#fff"/>'
        # 洞的边缘预先模糊掉 —— 压暗层就成了「一圈黑纸、中间一束光」，
        # 而不是一个硬边圆孔。stdDeviation 用的是地图坐标（viewBox 1880 宽），
        # 5.6 个单位在 100% 缩放下约 3 个屏幕像素：够软，又不至于糊成一团雾。
        '<filter id="holeSoft" x="-40%" y="-40%" width="180%" height="180%">'
        '<feGaussianBlur stdDeviation="5.6"/></filter>'
        # 洞外面再包一层 g：换焦点时让它从 0.86 倍「张开」到原大（CSS #dimG.sweep），
        # 读起来是一束光打上去，而不是一块黑纸突然换了个缺口。
        '<g id="dimG"><path id="dimD" fill="#000" filter="url(#holeSoft)" d=""/></g></mask>',
        '</defs>',
        # ① 区外那一圈：海、陆、山、田、路、港（_map_terrain.py）
        TERRAIN.build(CELLS, BOARD),
    ]
    for k in ORDER:
        out.append(f'<path class="cell d-{DENSE[k]}" d="{rounded(CELLS[k])}" data-d="{k}"/>')
    # 缝合：先压一条纸色粗线（盖住相邻区之间的圆角缝），再画一细线
    for k in ORDER:
        out.append(f'<path class="seamw" d="{rounded(CELLS[k])}"/>')
    for k in ORDER:
        out.append(f'<path class="seam" d="{rounded(CELLS[k])}"/>')
    for k in ORDER:
        px, py, rad = POLES[k]
        s = max(0.84, min(1.20, rad / 62))
        out.append(f'<text class="dname" x="{px:.1f}" y="{py - 58 * s:.1f}">{k}</text>')
    return '\n'.join(out)


def main():
    dist = []
    for k in ORDER:
        px, py, rad = POLES[k]
        dist.append(dict(
            id=k, dense=DENSE[k], cap=capacity(k), bldg=BLDG[k], adj=ADJ[k],
            x=round(px, 1), y=round(py, 1), rad=round(rad, 1), d=rounded(CELLS[k]),
            s=round(max(0.84, min(1.20, rad / 62)), 3),
        ))
    full_cap = sum(d['cap'] for d in dist)

    data = dict(districts=dist, order=ORDER, fullCap=full_cap,
                # 建筑图标搬到 JS 里画：窝点要按局势显示/隐藏，烤进静态 SVG 就动不了了
                icons=ICON)

    # 散落文案的父级：文案/散落文案.md。构建期替换，运行时零成本。
    # 锚不上就**直接失败** —— 静默漏掉一句，比不改更糟。
    over = OV.load(os.path.join(ROOT, OV.DOC_REL))
    eng_src = open(os.path.join(BASE, '_play_engine.js'), encoding='utf-8').read()
    ui_src = open(os.path.join(BASE, '_play_ui.js'), encoding='utf-8').read()
    eng, n_eng, e_eng = OV.apply('_play_engine.js', eng_src, over)
    ui, n_ui, e_ui = OV.apply('_play_ui.js', ui_src, over)
    errs = e_eng + e_ui
    if errs:
        print('文案覆盖失败（改「原文」那一栏会导致锚不上）：')
        for e in errs:
            print('  ·', e)
        raise SystemExit(1)

    # 替换真的生效了 → 把新句子落回源码，再把父级表刷成新快照（原文＝新句、改为＝空）。
    # 不落回源码的话，表里的「原文」会变成一句源码里不存在的话，下次构建直接锚不上。
    applied = {}
    if n_eng:
        applied['_play_engine.js'] = eng
    if n_ui:
        applied['_play_ui.js'] = ui
    if applied:
        n_rows = OV.commit(applied, os.path.join(ROOT, OV.DOC_REL), BASE)
        print(f'    文案落回源码 {len(applied)} 个文件（引擎 {n_eng} 条 · 界面 {n_ui} 条）')
        print(f'    文案/散落文案.md 已刷新：原文改成新句、改为清空（共 {n_rows} 行）')

    html = open(os.path.join(BASE, '_play_template.html'), encoding='utf-8').read()
    html = (html
            .replace('@@BIGBOX@@', BIGBOX)
            .replace('@@CSSVARS@@', css_vars())
            .replace('@@THEME@@', js_theme())
            .replace('@@TEXT@@', json.dumps(TEXT, ensure_ascii=False, separators=(',', ':')))
            .replace('@@SETS@@', json.dumps(SETS, ensure_ascii=False, separators=(',', ':')))
            .replace('@@RULES@@', json.dumps(RULES, ensure_ascii=False, separators=(',', ':')))
            .replace('@@DATA@@', json.dumps(data, ensure_ascii=False, separators=(',', ':')))
            .replace('@@MAP@@', build_map())
            .replace('@@ENGINE@@', eng)
            .replace('@@UI@@', ui)
            )

    os.makedirs(os.path.join(ROOT, '产出'), exist_ok=True)
    out = os.path.join(ROOT, '产出', '沙盒-梵托拉诺-裁判器.html')
    open(out, 'w', encoding='utf-8').write(html)

    # 调参台已暂停维护（2026-12-02）：它导出的 Python 会把行尾注释弄丢，还不如直接改
    # _theme.py。这里不再生成，页面留在根目录当历史参考，不会跟着 _theme.py 更新。
    # 要恢复：把 归档/06-构建脚本/旧模板/_tool_template.html 里那两处
    # @@THEME@@ / @@TEXT@@ 重新灌进来即可。
    if n_eng or n_ui:
        print(f'    文案覆盖生效 {n_eng + n_ui} 条（引擎 {n_eng} · 界面 {n_ui}）')
    print(f'ok  {len(html):,} 字符  →  {os.path.basename(out)}')
    print(f'    14 区 · 容量合计 {full_cap}')


if __name__ == '__main__':
    main()
