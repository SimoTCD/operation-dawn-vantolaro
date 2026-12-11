# -*- coding: utf-8 -*-
"""
区外地貌 —— 海、陆、山、田、路、港

为什么单独一个文件
------------------
`_play_build.py` 管「14 个区怎么排」，这里管「区外面那圈画什么」。
同一个坐标系（viewBox -120,-200,1880,1400），但改动频率完全不同：
区的形状是规则的一部分，基本不动；区外是纯美术，会反复调。

三条铁律
--------
1. **不许碰区的形状。** 这里画的一切都在区**下面**（先画，区后盖），
   哪怕地形画歪了，也只会在区外的留白里露出来。
2. **海岸线不能切进区里。** 所以海岸不是手画的，是「区的最南轮廓 + 一段留白」
   算出来的（`envelope()` + `GAP`）。手写坐标迟早有一个区探进水里。
3. **颜色只从 `_theme.BOARD` 取**，这里不写死十六进制。

画的是什么地方
--------------
地中海北岸（伊比利亚／南法／利古里亚那一路）一座沿海城市的一角：
北边一道山脊，被三道山口切开。城贴着山脚长，三条路从山口出去，铁路从车站
往北接干线。西边是出城的老路，东边是新城外侧的公路。南边是湾：西段沙滩、
中段码头与防波堤、东段海滨大道、东头一处岩岬，湾里停着渔船。

画法上的取舍
------------
区外那圈只有 80–160 单位宽，缩到全图只有几毫米。所以**不做纹理，只做结构**：
认得出的东西（山口、路、铁路、岸、堤、船）用清楚的线，认不出的东西一律不画。
一堆浅色的细纹在这个尺度上只会变成脏点 —— 最早那版满屏斜线的「空白带」
就是这么变成一块抹布的。
"""

import math

# ──────────────────────────────────────────────────────────── 曲线

def _seg(p0, p1, p2, p3, t=1.0):
    """Catmull-Rom 一段 → 三次贝塞尔。t 是张力（1.0 最平滑）。"""
    c1 = (p1[0] + (p2[0] - p0[0]) / 6 * t, p1[1] + (p2[1] - p0[1]) / 6 * t)
    c2 = (p2[0] - (p3[0] - p1[0]) / 6 * t, p2[1] - (p3[1] - p1[1]) / 6 * t)
    return f'C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}'


def cr(pts, closed=False, t=1.0):
    """一串控制点 → 平滑路径。手画地图全用它，直线段会露出「折」的感觉。"""
    P = [(float(a), float(b)) for a, b in pts]
    if len(P) < 2:
        return ''
    if closed:
        n = len(P)
        d = [f'M{P[0][0]:.1f} {P[0][1]:.1f}']
        for i in range(n):
            d.append(_seg(P[(i - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n], t))
        return ' '.join(d) + ' Z'
    Q = [P[0]] + P + [P[-1]]
    d = [f'M{Q[1][0]:.1f} {Q[1][1]:.1f}']
    for i in range(1, len(Q) - 2):
        d.append(_seg(Q[i - 1], Q[i], Q[i + 1], Q[i + 2], t))
    return ' '.join(d)


def piece(pts, x):
    """在 [(x, y), ...] 上线性插值（pts 按 x 递增）。"""
    if x <= pts[0][0]:
        return pts[0][1]
    if x >= pts[-1][0]:
        return pts[-1][1]
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        if x0 <= x <= x1:
            t = 0 if x1 == x0 else (x - x0) / (x1 - x0)
            return y0 + (y1 - y0) * t
    return pts[-1][1]


# ──────────────────────────────────────────────────────────── 海岸

def _south_chain(cells):
    """外轮廓上「朝南」的那一段（＝海岸的骨）。

    判据是**边的法线朝下**，不是「y 很大」也不是「x 在城的范围里」：
    城墙、山墙那些竖向边法线朝东西，一律不算。这样海岸线不可能被西墙、
    东墙带歪 —— 曾经的毛病正是这个：西墙的 y 从 100 拉到 900，
    一被算进南岸，海岸就先横着走到墙上、再垂直掉下来，涂上 34 宽的浅滩色，
    看上去像城市西侧立着一条浅蓝色的河。

    具体做法：把所有朝南的边挑出来，取**包含全图最南点的那一段连续边**，
    再串成一条折线。四个角上法线一转，起点和终点自己就落在西南、东南两个角上。"""
    from _cells_organic import ring_points
    ring = ring_points(cells)
    n = len(ring)

    # 屏幕坐标 y 向下：面积为正＝顺时针，顺时针的外法线是 (dy, -dx)
    area = sum(ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1]
               for i in range(n))
    sgn = 1.0 if area > 0 else -1.0

    south = []
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1.0
        if sgn * (-dx / L) > 0.5:          # 外法线的 y 分量过半，才算「朝南」
            south.append(i)
    if not south:
        raise SystemExit('外轮廓上找不到朝南的岸线')

    # 从最南的那条边往两头扩，扩到不连续为止 —— 不许绕回北墙
    def mid(i):
        a, b = ring[i], ring[(i + 1) % n]
        return (a[1] + b[1]) * 0.5

    i0 = max(south, key=mid)
    keep = {i0}
    i = i0
    while (i - 1) % n in south and (i - 1) % n != i0:
        i = (i - 1) % n
        keep.add(i)
    i = i0
    while (i + 1) % n in south and (i + 1) % n != i0:
        i = (i + 1) % n
        keep.add(i)

    order = sorted(keep)
    # 一段连续边 → 折线：按走序串起来，最后补上末边的终点
    chain = [ring[i] for i in order] + [ring[(order[-1] + 1) % n]]
    chain.sort(key=lambda p: p[0])
    # 同一个 x 上可能有两三个点（拐角往回折），只留最南的那个，
    # 否则 envelope 的线性插值会在回折处画出一个尖角。
    out = {}
    for x, y in chain:
        k = round(x, 1)
        if k not in out or y > out[k]:
            out[k] = y
    return sorted(out.items())


# 判定「这条边属于南岸」的最小水平跨度。
# 西墙、东墙在图上几乎是竖直的（|dx| 只有几单位），正常已经被法线判据挡掉了；
# 这一条是兜底：万一边界起伏得厉害，也不会把半截竖墙算进来。
MIN_DX = 6.0


def envelope(cells, step=4, lo=-200, hi=1800):
    """南岸在每个 x 上的 y（＝水不能越过的底线），两头的空白用端点值延出去。"""
    south = _south_chain(cells)
    xs = list(range(lo, hi + 1, step))
    out = {}
    for x in xs:
        best = None
        for (x0, y0), (x1, y1) in zip(south, south[1:]):
            if abs(x1 - x0) >= MIN_DX and (x0 - x) * (x1 - x) <= 0:
                y = y0 + (x - x0) / (x1 - x0) * (y1 - y0)
                if best is None or y > best:
                    best = y
        out[x] = best
    # 城西／城东之外沿用端点值：海岸自然地继续出画
    known = [x for x in xs if out[x] is not None]
    if not known:
        raise SystemExit('算不出南岸 —— 14 个区的外轮廓有问题')
    west, east = out[known[0]], out[known[-1]]
    for x in xs:
        if out[x] is None:
            out[x] = west if x < known[0] else east
    return out


def _env_at(env, x):
    ks = sorted(env)
    if x <= ks[0]:
        return env[ks[0]]
    if x >= ks[-1]:
        return env[ks[-1]]
    for i in range(len(ks) - 1):
        a, b = ks[i], ks[i + 1]
        if a <= x <= b:
            t = 0 if b == a else (x - a) / (b - a)
            return env[a] + (env[b] - env[a]) * t
    return env[ks[-1]]


# 城与水之间留多宽的地。
#
# v1.3.1 改过一次，原因是玩家看出问题来了：原来这张表从 7 一路摆到 120
# （湾里留 74、东头留 120），于是城区南沿和海岸之间夹出几片**谁也不属于**
# 的陆地：西头一块楔形沙嘴、东头一块三角岬，看上去像「陆地溢出到海里去了」。
# 一座沿海城市的版图不该长这样：城就该到水边为止。
#
# 现在这条带基本等宽（15–22），只在城外的两头慢慢放宽（海岸离开城市往外退）。
# 等宽的留白读作「滨水的那一条」，不等宽的留白读作「多出来的地」。
GAP = [(-300, 34), (-200, 26), (-120, 20), (-60, 18), (0, 17), (120, 16), (300, 15),
       (480, 14), (600, 13), (720, 13), (860, 15), (1000, 17), (1120, 18),
       (1240, 18), (1340, 19), (1420, 21), (1500, 22), (1560, 22), (1620, 26),
       (1700, 34), (1780, 44), (1860, 50)]


# 南边那条出城的路、路尽头那座灯桩、以及通往它的防波堤 ——
# 玩家判定为「视觉噪点，可能误导」，暂时**关掉**（不删代码，一个开关就回来）。
# 关掉之后：码头区直接临水，渔船停在湾里，图上不再有一条从城里伸进海里的线。
SHOW_SOUTH_ROAD = False
SHOW_MOLE = False
SHOW_LAMP = False


def _outward_normals(ring):
    """外轮廓每个顶点的**朝外**法线（屏幕坐标 y 向下；面积为正时外法线是 (dy,-dx)）。"""
    n = len(ring)
    a = 0.0
    for i in range(n):
        x0, y0 = ring[i]
        x1, y1 = ring[(i + 1) % n]
        a += x0 * y1 - x1 * y0
    sgn = 1.0 if a > 0 else -1.0
    edge = []
    for i in range(n):
        p, q = ring[i], ring[(i + 1) % n]
        dx, dy = q[0] - p[0], q[1] - p[1]
        L = math.hypot(dx, dy) or 1.0
        edge.append((sgn * dy / L, sgn * (-dx) / L))
    out = []
    for i in range(n):
        u, v = edge[(i - 1) % n], edge[i]
        x, y = u[0] + v[0], u[1] + v[1]
        L = math.hypot(x, y) or 1.0
        out.append((x / L, y / L))
    return out


def _south_run(ring, nrm):
    """外轮廓上「朝南」的那一段（连续，含两端），按走序返回顶点下标。"""
    n = len(ring)

    def south(i):
        return nrm[i][1] > 0.30

    i0 = max(range(n), key=lambda i: ring[i][1])
    lo = hi = i0
    for _ in range(n):
        j = (lo - 1) % n
        if j == hi or not south(j):
            break
        lo = j
    for _ in range(n):
        j = (hi + 1) % n
        if j == lo or not south(j):
            break
        hi = j
    cnt = ((hi - lo) % n) + 1
    return [(lo + k) % n for k in range(min(cnt, n))]


def coastline(cells, step=22):
    """海岸控制点 ＝ 城外轮廓的南段**沿法线等距外扩** GAP。

    为什么不再用「每个 x 取最南点」的老办法：那样得到的是一条 y=f(x) 的曲线，
    它跟城市轮廓之间必然出现「同一段 x 上离得远、换个 x 又贴上来」的宽窄不一。
    宽的地方读作「陆地多出来一块」，窄到零的地方读作「城贴水」，两头一夹，
    就是玩家截图里那两只从岸上伸进海里的「脚」。

    沿法线外扩不会宽窄不一：每一点离城都是 GAP，所以那条带从左到右一个宽度，
    只读作一条「滨水的滩」。两头的出画段再让海岸缓缓往南退一点 ——
    城外的滩本来就比城里的宽。
    """
    from _cells_organic import ring_points
    ring = ring_points(cells)
    nrm = _outward_normals(ring)
    seq = _south_run(ring, nrm)

    out = {}
    for i in seq:
        x, y = ring[i]
        nx, ny = nrm[i]
        g = piece(GAP, x)
        px, py = x + nx * g, y + ny * g
        k = round(px, 1)
        if k not in out or py > out[k]:
            out[k] = py
    if not out:
        raise SystemExit('算不出南岸 —— 14 个区的外轮廓有问题')

    xs = sorted(out)
    # 两头出画：一路往西／往东，微微往南退，接到画框外面去。
    # 退的时候带一点起伏 —— 一条笔直的延长线会让人看出「这里开始是补的了」。
    west, east = [], []
    x, y = xs[0], out[xs[0]]
    while x > VB['x'] - 160:
        x -= 46.0
        y += 3.5 + 2.4 * math.sin((x + 1300) / 71.0)
        west.insert(0, (float(x), y))
    x, y = xs[-1], out[xs[-1]]
    while x < VB['x'] + VB['w'] + 160:
        x += 46.0
        y += 3.5 + 2.4 * math.sin((x - 700) / 71.0)
        east.append((float(x), y))
    return west + [(float(x), out[x]) for x in xs] + east


def _coast_y(coast, x):
    for i in range(len(coast) - 1):
        x0, y0 = coast[i]
        x1, y1 = coast[i + 1]
        if x0 <= x <= x1:
            t = 0 if x1 == x0 else (x - x0) / (x1 - x0)
            return y0 + (y1 - y0) * t
    return coast[-1][1]


# ──────────────────────────────────────────────────────────── 线状装饰

def ticks(pts, gap=10.0, length=7.0, side=-1, jitter=0.0, taper=False, seed=5):
    """沿一条线撒等距短划（枕木、山脚晕滃）。
    全部子路径合成一条 —— 几十根短线也只占一个节点。
    jitter/taper 让长短不一：等长的短划连起来像拉链，长短不齐才像手画的。"""
    rnd = _rng(seed)
    segs = []
    total = 0.0
    for i in range(len(pts) - 1):
        d = math.dist(pts[i], pts[i + 1])
        segs.append((pts[i], pts[i + 1], d, total))
        total += d
    out = []
    t = gap * 0.5
    while t < total:
        for p0, p1, d, s0 in segs:
            if s0 <= t <= s0 + d and d > 1e-6:
                u = (t - s0) / d
                x = p0[0] + (p1[0] - p0[0]) * u
                y = p0[1] + (p1[1] - p0[1]) * u
                dx = (p1[0] - p0[0]) / d
                dy = (p1[1] - p0[1]) / d
                k = 1.0
                if taper:
                    k = 0.35 + 0.65 * math.sin(math.pi * min(1.0, max(0.0, t / total)))
                L = length * k * (1.0 + jitter * (rnd() - 0.5))
                out.append(f'M{x:.1f} {y:.1f} l{-dy * side * L:.1f} {dx * side * L:.1f}')
                break
        t += gap
    return ' '.join(out)


def _rng(seed):
    """确定性伪随机：同一张图每次构建出来的抖动必须一模一样。"""
    s = [seed & 0xFFFFFFFF]

    def nxt():
        s[0] = (1103515245 * s[0] + 12345) & 0x7FFFFFFF
        return s[0] / 0x7FFFFFFF
    return nxt


# ──────────────────────────────────────────────────────────── defs

def defs(B):
    """地表纹理。两个 pattern 就够。
    一律写在属性里（fill="url(#pOlive)"），不走 CSS：
    file:// 下 CSS 里的 url(#id) 会被当成绝对地址，pattern 直接失效。"""
    return (
        # 犁沟／葡萄行
        f'<pattern id="pRow" width="12" height="12" patternUnits="userSpaceOnUse" '
        f'patternTransform="rotate(24)">'
        f'<path d="M0 2 H12" fill="none" stroke="{B["fieldLine"]}" stroke-width="1.6"/>'
        f'</pattern>'
        # 橄榄园：等距的小圆点（树冠）
        f'<pattern id="pOlive" width="16" height="14" patternUnits="userSpaceOnUse" '
        f'patternTransform="rotate(-10)">'
        f'<circle cx="4.5" cy="4" r="2" fill="{B["fieldLine"]}"/>'
        f'<circle cx="12" cy="10.5" r="2" fill="{B["fieldLine"]}"/>'
        f'</pattern>'
    )


# ──────────────────────────────────────────────────────────── 各层

VB = dict(x=-120, y=-200, w=1880, h=1400)


def _sea(B, coast):
    """海：底色 + 一条更亮的近岸浅滩 + 离岸的等深线。不加渐变 ——
    印刷品似的地图靠「一条条线」说深度，不靠过渡。"""
    p = [f'<rect class="sea" x="{VB["x"] - 60}" y="{VB["y"] - 60}" '
         f'width="{VB["w"] + 120}" height="{VB["h"] + 120}"/>']
    p.append(f'<path class="shoal" d="{cr(coast)}"/>')
    # 等深线：只在岸坡平缓的那一段画（东头是岬角，照搬会插进陆地）
    deep = [(x, y + 64) for x, y in coast if x <= 1320]
    p.append(f'<path class="depthline" d="{cr(deep)}"/>')
    return '\n'.join(p)


# 北边那道山脊。不是一条带子，是四块山，中间三道山口 ——
# 一条均匀的带子读起来像「纸边」，四块山 + 三个缺口才读得出「翻山的路」。
MASSIFS = [
    (-260, 300, [(-260, -126), (-180, -108), (-80, -98), (20, -110), (120, -96),
                 (220, -110), (300, -128)]),
    (390, 770, [(390, -134), (470, -114), (560, -124), (650, -106), (770, -128)]),
    (860, 1230, [(860, -142), (950, -120), (1040, -132), (1130, -110), (1230, -128)]),
    (1360, 1810, [(1360, -134), (1440, -110), (1520, -122), (1600, -104),
                  (1690, -116), (1810, -106)]),
]

# 山脚到环路之间那一条地：七块田，两种纹理错开。位置给三条出山路留了口子。
# 田块的**上下边不写死**，跟着山脚线走（top = 山脚 + 6，往下厚 24）——
# 写死的方块会跟山脚线打架：山脚在 -142 的地方田盖在山包上，在 -96 的地方
# 又跟山脚之间留一条空带。跟着走，就是一溜「山脚下的梯田」，怎么调山都不用改田。
PLOTS = [
    (28, 180, 'pRow', 24), (204, 336, 'pOlive', 22), (430, 564, 'pRow', 24),
    (598, 708, 'pOlive', 22), (898, 1024, 'pRow', 24), (1042, 1158, 'pOlive', 22),
    (1400, 1576, 'pRow', 24),
]

# 城外西、东那两条带上的园子。不是为了好看，是为了「不是一张空地」：
# 这两条带只有 80–120 宽，画不了房子群，画得了地界。
# 四条边带一点歪斜 —— 地图上的地界没有跟画框平行的。
# 靠画框那一侧故意伸到框外：地界线不落在画框上，图上就不会多一根直边。
OUT_FIELDS = [
    (-140, 66, -52, 180, 'pRow', 5),
    (-140, 206, -46, 300, 'pOlive', -4),
    (-140, 336, -58, 452, 'pRow', 4),
    (-140, 476, -46, 530, 'pOlive', 3),
    (1646, 58, 1790, 156, 'pOlive', -5),
    (1646, 316, 1790, 422, 'pRow', 4),
]


def _skew_rect(x0, y0, x1, y1, k):
    return [(x0, y0 + k), (x1, y0), (x1, y1 - k), (x0, y1)]


# 沿路的房子（cx, cy, 列, 行, 种子）。城北那一条贴着环路 —— 城外不是荒地，
# 是沿着出城的路一溜排开的民房；这一条排开之后，中间那 14 个区才读成「老城」，
# 而不是「整座城就长成一个饼」。
CLUSTERS = [
    (250, -52, 6, 2, 21), (612, -52, 7, 2, 22), (966, -52, 8, 2, 23),
    (1502, -52, 6, 2, 24), (1212, -96, 3, 2, 31),
    (1694, 176, 3, 4, 27), (1700, 386, 2, 3, 28),
    (-88, 250, 2, 3, 29), (-92, 470, 2, 2, 30),
]


def _y_at(pts, x):
    """折线上取 x 处的 y（线性插值）。"""
    for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
        if xa <= x <= xb and xb > xa:
            return ya + (yb - ya) * (x - xa) / (xb - xa)
    return None


def _poly(pts):
    """直角多边形（田块用；山和岸才需要 cr 的圆滑）。"""
    d = [f'M{pts[0][0]:.1f} {pts[0][1]:.1f}']
    for x, y in pts[1:]:
        d.append(f'L{x:.1f} {y:.1f}')
    return ' '.join(d) + ' Z'


def _y_between(pts, x):
    """线上取 y；x 落在两端之外时取端点值（山脚线两端常在山口里）。"""
    if x <= pts[0][0]:
        return pts[0][1]
    if x >= pts[-1][0]:
        return pts[-1][1]
    return _y_at(pts, x)


def _qbez(p0, p1, p2, t):
    """二次贝塞尔取点与切线。"""
    a, b, c = (1 - t) ** 2, 2 * (1 - t) * t, t * t
    x = a * p0[0] + b * p1[0] + c * p2[0]
    y = a * p0[1] + b * p1[1] + c * p2[1]
    dx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0])
    dy = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1])
    return (x, y), (dx, dy)


# 山头最高只能到这条线。再高就被画框上缘横切一刀，山的顶变成画框的边。
RANGE_TOP = -186


def _range(south, seed):
    """沿山脚线排一串山包 —— 老地图画山就是这个画法。

    为什么不是「给一整块山涂色」：涂色的山只剩轮廓能读，轮廓拉平就是台地，
    轮廓起伏就是城墙垛口（两版都试过，都不行）。山包的轮廓一笔一笔叠过去，
    任何一个尺寸下都读得出来 —— 这是地图语言，不是插画。

    三个要点：
    · **填山色**。包与包必然重叠，只有填掉后面的线，重叠才读成「一层压一层」
      而不是一张网（不填的时候，交叉的轮廓线织成渔网，比不画还难看）。
    · **肩要圆、顶要圆**。控制点落在「与基座同高」和「与峰顶同高」上，
      曲线在峰顶是水平切线，才不是帐篷尖。
    · **矮**。高度只取宽度的三成多。这一带是海岸丘陵，不是阿尔卑斯。"""
    rnd = _rng(seed)
    hills = []          # 每项 (轮廓, 这一颗的晕滃)：必须挨着画，
    #                      否则后一颗的填色会盖住前一颗的线，而前面那颗的晕滃
    #                      却飞到后面那颗身上
    x = south[0][0] - 10
    while x < south[-1][0] + 16:
        yb = _y_between(south, x)
        w = 104 + rnd() * 54
        h = min(w * (0.30 + rnd() * 0.13), yb - RANGE_TOP)
        h = max(h, 12)
        bx0, bx1 = x - w / 2, x + w / 2
        px = x + (rnd() - .5) * w * .12
        py = yb - h
        d = (f'M{bx0:.1f} {yb:.1f} '
             f'C{bx0 + w * .30:.1f} {yb - h * .62:.1f} {px - w * .30:.1f} {py:.1f} {px:.1f} {py:.1f} '
             f'C{px + w * .26:.1f} {py:.1f} {bx1 - w * .28:.1f} {yb - h * .48:.1f} {bx1:.1f} {yb:.1f}')
        hair = []
        # 右坡晕滃：越往下越长，像光斜着扫过
        for i in range(3):
            t = .20 + i * .24
            (hx, hy), (tx, ty) = _qbez((px, py), (px + w * .26, py), (bx1, yb), t)
            m = math.hypot(tx, ty) or 1.0
            nx, ny = -ty / m, tx / m
            L = 2.4 + 4.2 * t * (0.7 + 0.6 * rnd())
            hair.append(f'M{hx:.1f} {hy:.1f} l{nx * L:.1f} {ny * L:.1f}')
        hills.append((d, ' '.join(hair)))
        x += w * 0.52 + rnd() * 16
    return hills


def _peak_mark(south, seed):
    """最高那个包上钉一个标高三角（地形图的峰标）。"""
    top = min(south, key=lambda q: q[1])
    x = top[0] + 6
    y = _y_between(south, x) - 34
    return (f'<path class="peak" d="M{x - 4.4:.1f} {y:.1f} L{x + 4.4:.1f} {y:.1f} '
            f'L{x:.1f} {y - 6:.1f} Z"/>')


def _relief(B):
    """山、田、树、村。全在城区北／西／东那三条带上。

    山不涂深色块：这张图的语汇是「纸 + 细墨线 + 淡色块」，压一块深卡其上去，
    整张图就多一条顶边（第一版就是这样，像被框住了）。改成线描的山包链：
    底色就是陆地色，靠一条一条轮廓线叠出层次。"""
    p = []
    # 整条北山脚连成一条线：山包和梯田都从这条线上取 y
    foot = [pt for _, _, south in MASSIFS for pt in south]

    # 先铺田：田在坡脚下，山包压不到它，它也压不到山包
    for x0, x1, pat, depth in PLOTS:
        n = max(3, int((x1 - x0) / 46) + 1)
        top = []
        for i in range(n):
            x = x0 + (x1 - x0) * i / (n - 1)
            top.append((x, _y_between(foot, x) + 6))
        pts = top + [(x, y + depth) for x, y in reversed(top)]
        d = _poly(pts)
        p.append(f'<path class="fpatch" d="{d}"/>')
        p.append(f'<path class="field" fill="url(#{pat})" d="{d}"/>')

    for x0, y0, x1, y1, pat, k in OUT_FIELDS:
        d = _poly(_skew_rect(x0, y0, x1, y1, k))
        p.append(f'<path class="fpatch" d="{d}"/>')
        p.append(f'<path class="field" fill="url(#{pat})" d="{d}"/>')

    for x0, x1, south in MASSIFS:
        seed = int(x0) & 0xFFFF
        for d, hair in _range(south, seed):
            p.append(f'<path class="hillglyph" d="{d}"/>')
            p.append(f'<path class="hach" d="{hair}"/>')
        # 山脚线：最要紧的一笔，把山包收在一条线上
        p.append(f'<path class="hillfoot" d="{cr(south)}"/>')
        # 坡上短划 + 山脚晕滃：补上包与包之间的空当
        p.append(f'<path class="hach" d="{ticks(south, gap=11, length=8, side=1, jitter=0.85, taper=True, seed=seed)}"/>')
        p.append(_peak_mark(south, seed))

    for x, y in [(-96, -76), (-64, -140), (-112, -196), (150, -88), (300, -66),
                 (742, -64), (1000, -66), (1352, -88), (1666, -170), (1716, -88),
                 (1748, -48), (-94, 300), (-98, 620)]:
        p.append(_pine(x, y))
    for x, y in [(-106, -28), (-56, -210), (356, -88), (620, -64), (1258, -100),
                 (1694, -124), (-102, 470)]:
        p.append(_cypress(x, y))

    for cx, cy, cols, rows, seed in CLUSTERS:
        p.append(f'<g class="town">{_houses(cx, cy, cols, rows, seed)}</g>')
    p.append(_church(1652, 208))
    return '\n'.join(p)


def _houses(cx, cy, cols, rows, seed):
    """一小片民房：位置、大小、朝向都带一点抖，但每次构建一模一样。"""
    rnd = _rng(seed)
    out = []
    for r in range(rows):
        for c in range(cols):
            if rnd() > 0.72:
                continue
            x = cx + (c - (cols - 1) / 2) * 10.4 + (rnd() - .5) * 6.4
            y = cy + (r - (rows - 1) / 2) * 8.2 + (rnd() - .5) * 5.0
            w = 6.0 + rnd() * 2.6
            h = 4.6 + rnd() * 1.8
            a = (rnd() - .5) * 16
            out.append(f'<rect x="{x - w / 2:.1f}" y="{y - h / 2:.1f}" width="{w:.1f}" '
                       f'height="{h:.1f}" rx=".5" transform="rotate({a:.1f} {x:.1f} {y:.1f})"/>')
    return ''.join(out)


def _church(x, y):
    return (f'<g class="town"><path d="M{x} {y} V{y - 12} M{x - 3.4} {y - 8.4} '
            f'H{x + 3.4}" fill="none"/></g>')


def _pine(x, y):
    """石松：一根斜干 + 一顶压扁的伞冠。"""
    return (f'<g class="tree" transform="translate({x},{y})">'
            f'<path d="M0 0 V-7"/>'
            f'<ellipse cx="0.5" cy="-9.8" rx="6.4" ry="3"/></g>')


def _cypress(x, y):
    """柏：细高的一竖，地中海城郊最认得出的那个剪影。"""
    return (f'<g class="tree" transform="translate({x},{y})">'
            f'<path d="M0 0 V-6"/>'
            f'<ellipse cx="0" cy="-12.4" rx="2.5" ry="6.6"/></g>')


# ──────────────────────────────────────────────────────────── 路与铁路

# 城北那条老路：从西头横到东头，三条出山的路都挂在它上面。
BYPASS = [(-250, -68), (-150, -60), (-40, -64), (80, -58), (200, -64), (320, -58),
          (440, -62), (560, -56), (680, -60), (800, -55), (920, -60), (1040, -56),
          (1160, -61), (1280, -57), (1400, -62), (1520, -58), (1640, -64), (1760, -58)]

# 三条出城的路，各走一道山口。起点都压在区的边上 —— 区盖上去就是「路进了城」。
CLIMBS = [
    [(376, -38), (378, -62), (378, -88), (374, -118), (366, -156), (360, -210), (358, -280)],
    [(800, -38), (800, -64), (798, -92), (792, -122), (786, -160), (782, -210), (780, -280)],
    [(1298, -38), (1302, -64), (1306, -92), (1308, -120), (1310, -158), (1312, -210), (1314, -280)],
]
def shore_road(cells, coast):
    """西湾那条滨海路：走在「区的最南沿」和「海岸」之间那条带的正中。
    不手写坐标 —— 带子的宽窄每 50 单位就变一次，手写必然有一头压到区上。"""
    env = envelope(cells)
    pts = []
    for x in range(-172, 461, 18):
        e = _env_at(env, x)
        c = _coast_y(coast, x)
        pts.append((float(x), e + (c - e) * 0.55))
    # 末端往北拐进城里：最后那段会被 14 个区盖住，
    # 看见的就是「这条路拐进城了」，而不是断在海滩中间。
    pts += [(488.0, pts[-1][1] - 26), (506.0, pts[-1][1] - 68)]
    return pts


SIDE_ROADS = [
    [(-40, 548), (-104, 540), (-180, 548), (-260, 542)],       # 出城往西
    [(1640, 296), (1706, 290), (1770, 300), (1840, 292)],      # 出城往东（新城外）
]
RAIL = [(1150, -34), (1158, -58), (1176, -82), (1204, -102), (1238, -124),
        (1258, -156), (1268, -210), (1272, -280)]


def _routes(B, shore=None):
    roads = [BYPASS] + ([shore] if shore else []) + CLIMBS + SIDE_ROADS
    p = []
    for r in roads:
        p.append(f'<path class="roadcase" d="{cr(r)}"/>')
    for r in roads:
        p.append(f'<path class="road" d="{cr(r)}"/>')

    d = cr(RAIL)
    p.append(f'<path class="railcase" d="{d}"/>')
    p.append(f'<path class="rail" d="{d}"/>')
    p.append(f'<path class="railtie" d="{ticks(RAIL, gap=9, length=8, side=-1)}"/>')
    p.append(f'<path class="railtie" d="{ticks(RAIL, gap=9, length=8, side=1)}"/>')
    return '\n'.join(p)


# ──────────────────────────────────────────────────────────── 岸与港

def _coast_deco(coast, B):
    """岸的四段：沙滩 → 石砌码头 → 海滨大道 → 岩岬。
    这段分法不是装饰，它就是这个城的来历：有滩、有深水、有游步道、有挡风的岬。"""
    p = []
    sand = [(x, y) for x, y in coast if x <= 590]
    quay = [(x, y) for x, y in coast if 570 <= x <= 1245]
    prom = [(x, y) for x, y in coast if 1215 <= x <= 1680]

    # 城贴到水边之后，这几笔要整体往**海那侧**挪两三格，
    # 否则一半压在区的底色下面（区是后画的，会盖掉）。
    p.append(f'<path class="beach" d="{cr([(x, y + 3) for x, y in sand])}"/>')
    p.append(f'<path class="quaywall" d="{cr([(x, y + 1.5) for x, y in quay])}"/>')
    p.append(f'<path class="promenade" d="{cr(prom)}"/>')
    p.append(f'<path class="coastline" d="{cr(coast)}"/>')

    # 岩岬：几块礁石，大小不一。不要等距 —— 等距就成了拉链
    for x, y, s in [(1608, 786, 9), (1650, 812, 12), (1700, 788, 8),
                    (1738, 824, 11), (1664, 848, 7), (1772, 792, 6)]:
        p.append(f'<path class="rock" transform="translate({x},{y}) scale({s / 10:.2f})" '
                 f'd="M-11 5 q2 -7 8 -6 q3 -6 8 -1 q5 4 1 8 Z"/>')
    return '\n'.join(p)


def _harbour(coast, B):
    """防波堤 + 渔船。堤从渔市前面的岸上折出去，把一片水面围成港池。
    这是整张图上最有力的一个「海港」记号，所以画得比岸线重。"""
    p = []
    ax, bx = 1188, 1092
    ay = _coast_y(coast, ax) - 10
    by = _coast_y(coast, bx) + 96
    mole = [(ax, ay), (1150, ay + 44), (1112, ay + 90), (bx, by)]
    d = cr(mole, t=0.85)
    if SHOW_MOLE:
        p.append(f'<path class="molecase" d="{d}"/>')
        p.append(f'<path class="mole" d="{d}"/>')
    # 堤头灯桩
    if SHOW_LAMP:
        p.append(f'<g class="lighthouse" transform="translate({bx},{by:.1f})">'
                 f'<circle class="base" cx="0" cy="0" r="9"/>'
                 f'<rect x="-3.4" y="-16" width="6.8" height="15" rx="1.4"/>'
                 f'<circle cx="0" cy="-18.6" r="3.1"/></g>')

    # 渔船：一条船身 + 一面帆。船身 22 长，缩到全图还有十几个像素，认得出
    for x, oy in [(985, 34), (1030, 26), (930, 52), (1075, 60)]:
        y = _coast_y(coast, x) + oy
        p.append(f'<g class="boat" transform="translate({x},{y:.1f})">'
                 f'<path d="M-13 0 q3.5 7 13 7 q9.5 0 13 -7 Z"/>'
                 f'<path d="M0 -1 V-18"/>'
                 f'<path d="M1.4 -17 L11 -6 L1.4 -4.6 Z"/></g>')
    for x, oy in [(884, 74), (1148, 104)]:
        y = _coast_y(coast, x) + oy
        p.append(f'<circle class="buoy" cx="{x}" cy="{y:.1f}" r="2.4"/>')
    return '\n'.join(p)


def _waves(coast, B):
    """海面：几组横浪。只放在空水面上，别贴着岸 —— 岸边已经有浅滩和岸线了。"""
    p = []
    for x, y, w in [(-60, 974, 40), (110, 1046, 46), (250, 1120, 38), (-96, 1126, 34),
                    (410, 1168, 44), (170, 1186, 36), (610, 1190, 40),
                    (1500, 986, 40), (1616, 1074, 46), (1730, 1136, 36),
                    (1382, 1132, 34), (1552, 1186, 40)]:
        p.append(f'<path class="wave" d="M{x - w / 2:.0f} {y} q{w / 4:.0f} -6 {w / 2:.0f} 0 '
                 f'q{w / 4:.0f} 6 {w / 2:.0f} 0"/>')
    return '\n'.join(p)


def cr_cont(pts):
    """`cr()` 的续接版：不写 M，直接从当前点往外走 C。
    用来把一段平滑曲线接在一条已经开始的路径后面。"""
    s = cr(pts)
    return s[s.index('C'):]


def _land_path(coast):
    """陆地多边形：北、东、西三边都在画框外，走直角；南边严格沿海岸。

    这里**不能**用 cr(closed=True) 把整个多边形一起圆滑 —— 闭合曲线经过
    「竖墙 → 海岸」那两个九十度拐角时会顺着切线往外甩一截，画出来就是
    岸上伸进海里的一只脚。直角边用 L，只把海岸那一段单独平滑。"""
    x0, x1 = VB['x'] - 160, VB['x'] + VB['w'] + 160
    y0 = VB['y'] - 160
    d = [f'M{x0:.1f} {y0:.1f}', f'L{x1:.1f} {y0:.1f}',
         f'L{x1:.1f} {coast[-1][1] + 10:.1f}',
         f'L{coast[-1][0]:.1f} {coast[-1][1]:.1f}',
         cr_cont(coast[::-1]),
         f'L{x0:.1f} {coast[0][1] + 10:.1f} Z']
    return ' '.join(d)


def build(cells, B):
    """把区外那一圈整个拼出来。顺序就是遮挡关系，别乱调。"""
    coast = coastline(cells)
    parts = [
        _sea(B, coast),
        _waves(coast, B),
        f'<path class="land" d="{_land_path(coast)}"/>',
        _relief(B),
        _routes(B, shore_road(cells, coast) if SHOW_SOUTH_ROAD else None),
        _coast_deco(coast, B),
        _harbour(coast, B),
    ]
    return '\n'.join(parts)
