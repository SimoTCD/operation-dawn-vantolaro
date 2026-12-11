# -*- coding: utf-8 -*-
"""
区界「自然化」—— 把 14 个区拼成的那个直角矩形，改成一条像样的城市界线

  python _构建/_cells_organic.py        #  _cells_base.json  →  _cells.json

为什么要有这一道工序
--------------------
原来的 14 个区是在一个矩形里切出来的：北边一条 y=-40 的直线从 x=-40 一直拉到
x=1640，东、西两边各一条 x=常数 的直线。这在图上读作「美国州界」——
一条 1700 单位长、笔直无误的边，任谁看一眼都知道那不是一座有历史的欧洲城市
长出来的样子。

第一版改法（v1.3.1）是「把每条边各自揉一下」：每段直线叠一个低频鼓包加一点高频
颤动，两端归零。出来的是**一条被揉皱的矩形**——边还是那四条边的位置，只是不再
笔直。玩家一眼就看穿了：「还是直角，只是变成了波浪边。」

第二版（这一版）换了个思路：**不做「每段各自抖动」，做「整块地一起变形」。**

  · 定义一个连续的位移场 F(x, y)。同样的 (x,y) 永远得到同样的位移，
    所以相邻两段在拐角处自动接得上，不需要「两端归零」那种补丁。
  · 场的来源分两半：
      ① 几处**有来由的地形**（见 FEATURES）。城市界线不是随机数，它绕着什么走：
         车站前的铁路缺口、西门外沿出城路长出来的一圈、新城往东探出去的岬角、
         墓园所在的小丘…… 写清楚「这里为什么凹进去」，形状才可信。
      ② 两层很低的起伏，负责把「没有地形理由」的那几段也从直线上拉下来。
  · 不光揉边，**连拐点一起挪**。所以比例、朝向、哪边鼓哪边瘪都变了，
    不再是「同一个矩形换了条边」。

**拓扑一点没动。** 谁能走到谁记在 `_adj.json` 里，跟几何无关；
这里只挪了「城与野地之间」那一条线，区与区之间的缝一条都没碰。
所以：邻接表不变、容量不变、建筑不变、角色落点不变 —— 玩法零改动。

位移上限是按边算的（`limit()`）：
  · 朝北的边往外只敢走 18 —— 再往外就压住城北那条老路和三条出山路了；
    但往里可以走 50，于是北边界成了「几个湾 + 几个岬」，不是一条线。
  · 东西两侧空地多，往外可到 64。
  · 朝南的边克制在 30 上下 —— 海岸要贴着它走，动太远渔船和礁石就跟不上了。

输入 `_cells_base.json`（改界之前的直角版，冻结保存），
输出 `_cells.json`（`_play_build.py` / `_build2.py` 都读它）。
可反复重跑：base 不动，所以调参数不会累积变形。
"""

import json
import math
import os

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, '_cells_base.json')
DST = os.path.join(BASE, '_cells.json')

R = 1.0      # 全局振幅系数：想整体更野／更规矩，只动这一个数
STEP = 42    # 界线上的取样间距（单位）。太大＝折线感，太小＝毛躁


# ──────────────────────────────────────────────────── 这一点地方为什么长成这样

# (x, y, 影响半径, 位移量)。正＝往外鼓，负＝往里收。
# 这些不是随手撒的点，每一个都能说出一句「所以这里凹进去／凸出来」：
FEATURES = [
    (-30, 10, 190, -66),     # 西北角：削掉那个九十度圆角，城在这儿斜着退进去
    (-90, 280, 250, 104),    # 西门外：沿出城老路长出来的一圈房子，界线跟着鼓出去
    (-70, 680, 210, -72),    # 再往南收回来 —— 西边于是成了一道 S，不是一条竖线
    (170, -70, 210, -58),    # 墓园那片高地：城不往上盖，界线绕它凹进来
    (400, -80, 150, -34),    # 两条出山路之间的凹口
    (540, -80, 160, 46),     # 两道山口之间的一小块台地，稍微探出去
    (780, -70, 180, -74),    # 第二条出山路的路口，往里让
    (1000, -80, 170, 52),
    (1190, -80, 190, -96),   # 车站：铁路从这儿切进来，站前是一大片空场
    (1470, -70, 180, -58),
    (1640, 20, 180, -60),    # 东北角：同样斜着退一步，不留一个正圆角
    (1720, 250, 260, 118),   # 新城往东探出去的那个岬角
    (1700, 650, 220, -84),   # 岬角下面收回来，海口才张得开
    (40, 880, 230, 46),      # 河湾外那片沙嘴
    (980, 910, 260, -44),    # 渔市、码头前面往里退一步，形成一个湾
]


def field(x, y):
    """连续位移场。同样的坐标永远同样的值 —— 相邻段在拐角处自动接得上。"""
    v = 0.0
    for fx, fy, sg, amt in FEATURES:
        d2 = (x - fx) ** 2 + (y - fy) ** 2
        if d2 < (3.2 * sg) ** 2:
            v += amt * math.exp(-d2 / (2.0 * sg * sg))
    # 三层很低的起伏：负责把「没有地形理由」的那几段也从直线上拉下来。
    # 周期分别约 1550 / 600 / 420 单位 —— 从「整块地偏一点」到「一小段鼓一下」。
    v += 26.0 * math.sin(x / 247.0 + 1.9) * math.cos(y / 283.0 + 0.5)
    v += 13.0 * math.sin(x / 96.0 + 0.8)
    v += 9.0 * math.sin(y / 88.0 - 1.1)
    return v


def limit(w, nx, ny):
    """按「这条边朝哪」给位移封顶。

    北边（ny 接近 -1）往外只给 20：再往外就压住城北那条老路和三条出山路了；
    往里给得大方（-96），所以北边界是「几个湾夹几个岬」，而不是一条线。
    东西两侧空地多，往外可到 110 —— 城市本来就该往有地的一边多长。
    朝南克制在 34：海岸贴着它走，动太远渔船和礁石就跟不上了。"""
    north = max(0.0, -ny)
    south = max(0.0, ny)
    out_cap = 110.0 - 90.0 * north ** 1.5
    if south > 0.55:
        out_cap = min(out_cap, 34.0)
    in_cap = 96.0
    w = min(w, out_cap)
    w = max(w, -in_cap)
    return w * R


# 城界与「城内已经定好的路口」之间至少留出的空隙（单位）。
#
# 为什么需要这道约束：移的是**城界**，区与区之间的缝一动没动。界线往里收
# 得太深时，靠边那个三区共用的路口就会被推到界线外面去 —— 图上表现为
# 从区的一角伸出一根针（v1.3.2 大拱门北边那根就是这么来的：那条北界线
# 往里走了 71，而那个路口只离界 66）。
#
# 所以这不是审美参数，是几何硬约束：城可以缩小，但不能小到把自己的路口
# 吐到城外。13 个单位在 100% 缩放下约 8 像素，够让「针」彻底缩回去。
KEEP = 13.0


# ──────────────────────────────────────────────────── 几何小工具

def inside(pt, poly):
    x, y = pt
    c = False
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if ((y0 > y) != (y1 > y)) and (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0):
            c = not c
    return c


def area(poly):
    a = 0.0
    for i in range(len(poly)):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % len(poly)]
        a += x0 * y1 - x1 * y0
    return a / 2


def key(p):
    """坐标 → 可哈希的键（0.05 的精度）。两个区共用同一个顶点时坐标逐位相同，
    所以键也相同 —— 后面就靠它把「同一个点」认出来。"""
    return (round(p[0] * 20), round(p[1] * 20))


def ring_normals(ring):
    """每个顶点的**朝外**法线（屏幕坐标 y 向下，面积为正时外法线是 (dy,-dx)）。"""
    n = len(ring)
    sgn = 1.0 if area(ring) > 0 else -1.0
    edge = []
    for i in range(n):
        p, q = ring[i], ring[(i + 1) % n]
        dx, dy = q[0] - p[0], q[1] - p[1]
        L = math.hypot(dx, dy) or 1.0
        edge.append((sgn * dy / L, sgn * (-dx) / L))
    out = []
    for i in range(n):
        a, b = edge[(i - 1) % n], edge[i]
        x, y = a[0] + b[0], a[1] + b[1]
        L = math.hypot(x, y) or 1.0
        out.append((x / L, y / L))
    return out


def boundary_edges(cells):
    """只属于一个区的边 ＝ 城市外轮廓。

    判法是**数一遍**：14 个区是严格拼起来的，所以每一条区与区之间的缝
    必然出现两次（两家各一条，方向相反）；只出现一次的，就是外墙。

    早先这里是「在边中点两侧各探一个点，落进别家就算缝」。改界之后这条路走不通了：
    区被压窄的地方，0.8 单位的探针会越到隔壁去，外墙被误判成缝，
    闭环断开，`chain()` 直接报「不是两条边」。数边不看法线，几何怎么歪都不会错。
    """
    cnt = {}
    rep = {}
    for name, poly in cells.items():
        n = len(poly)
        for i in range(n):
            a, b = tuple(poly[i]), tuple(poly[(i + 1) % n])
            k = tuple(sorted([key(a), key(b)]))
            if k not in cnt:
                rep[k] = (name, a, b)
            cnt[k] = cnt.get(k, 0) + 1
    return [rep[k] for k, c in cnt.items() if c == 1]


def chain(edges):
    """散着的边界边 → 一个闭环（按顺序的顶点键）。"""
    nxt = {}
    for _, a, b in edges:
        nxt.setdefault(key(a), []).append(key(b))
        nxt.setdefault(key(b), []).append(key(a))
    for k, v in nxt.items():
        if len(v) != 2:
            raise SystemExit(f'外轮廓在 {k} 上不是两条边（{len(v)} 条）——'
                             f'说明区的拼法有洞或重叠，先修 base 再来。')
    start = next(iter(nxt))
    ring, prev, cur = [], None, start
    while True:
        ring.append(cur)
        a, b = nxt[cur]
        nk = a if a != prev else b
        prev, cur = cur, nk
        if cur == start:
            break
    return ring


def ring_points(cells):
    """城市外轮廓的一圈坐标（闭合，按顺序）。给 _map_terrain 算海岸用 ——
    海岸必须只认「南边那一条」，不能把西边的凹凸也算进去（那会把海推进城里）。"""
    edges = boundary_edges(cells)
    ring = chain(edges)
    pos = {}
    for _, a, b in edges:
        pos.setdefault(key(a), (float(a[0]), float(a[1])))
        pos.setdefault(key(b), (float(b[0]), float(b[1])))
    return [pos[k] for k in ring]


# ──────────────────────────────────────────────────── 主流程

def main():
    cells = json.load(open(SRC, encoding='utf-8'))
    edges = boundary_edges(cells)
    ring = chain(edges)

    # 环上的顶点坐标（原始值，不取整）——按出现顺序记下第一个写法
    pos = {}
    for _, a, b in edges:
        pos.setdefault(key(a), (float(a[0]), float(a[1])))
        pos.setdefault(key(b), (float(b[0]), float(b[1])))
    RING = [pos[k] for k in ring]
    nr = len(RING)
    NRM = ring_normals(RING)

    # 环外的「内点」＝三区共用的路口。界线内收时不许越过它们，见 KEEP。
    ring_keys = set(key(p) for p in RING)
    INNER, seen_in = [], set()
    for poly in cells.values():
        for p in poly:
            k = key(p)
            if k in ring_keys or k in seen_in:
                continue
            seen_in.add(k)
            INNER.append((p[0], p[1]))

    def keep_out(px, py, nx, ny, w):
        """向内挪这一步，退到「离最近的路口还剩 KEEP」为止。

        位移只有一个自由度（沿法线），所以不必做几何求交：二分一下 w，
        找到「刚好不压到路口」的那个最靠外的位置。向外的位移（w>=0）不管，
        城墙往外扩不会把路口吐出去。"""
        if w >= 0 or not INNER:
            return w

        def bad(ww):
            x, y = px + nx * ww, py + ny * ww
            for vx, vy in INNER:
                if (x - vx) ** 2 + (y - vy) ** 2 < KEEP * KEEP:
                    return True
            return False

        if not bad(w):
            return w
        lo, hi = 0.0, w            # lo 可以，hi 不行
        for _ in range(18):
            mid = (lo + hi) / 2
            if bad(mid):
                hi = mid
            else:
                lo = mid
        return lo

    # ① 拐点自己也要挪。一个拐点被两个区共用，所以挪它是**整块地**一起变，
    #    而不是「每家各自揉自己的边」。挪完记进 VNEW，后面所有区的顶点都走它。
    VNEW, WV = {}, []
    for i, p in enumerate(RING):
        nx, ny = NRM[i]
        w = keep_out(p[0], p[1], nx, ny, limit(field(p[0], p[1]), nx, ny))
        WV.append(w)
        VNEW[key(p)] = (round(p[0] + nx * w, 2), round(p[1] + ny * w, 2))

    # ② 把界线重新取样：pts 是环上的点（闭合，M 个，不重复首点）
    pts = []
    anchor = {}
    for i in range(nr):
        j = (i + 1) % nr
        anchor[i] = len(pts)
        a, b = RING[i], RING[j]
        pts.append(VNEW[key(a)])
        L = math.dist(a, b)
        k = max(2, int(round(L / STEP)))
        for q in range(1, k):
            t = q / k
            x = a[0] + (b[0] - a[0]) * t
            y = a[1] + (b[1] - a[1]) * t
            # 法线在两点之间线性过渡再归一 —— 拐角处不会有折
            nx = NRM[i][0] * (1 - t) + NRM[j][0] * t
            ny = NRM[i][1] * (1 - t) + NRM[j][1] * t
            L2 = math.hypot(nx, ny) or 1.0
            nx, ny = nx / L2, ny / L2
            w = keep_out(x, y, nx, ny, limit(field(x, y), nx, ny))
            pts.append((round(x + nx * w, 2), round(y + ny * w, 2)))
    M = len(pts)

    def arc(i, j):
        """环上从顶点 i 走到顶点 j 的中间点（不含两端）。
        环是按顺序铺的，所以「往前走到 anchor[j]」就是那条边上的弧段。"""
        a, b = anchor[i % nr], anchor[j % nr]
        fwd = (b - a) % M
        return [pts[(a + t) % M] for t in range(1, fwd)]

    idx = {k: i for i, k in enumerate(ring)}

    # ③ 每个区：顶点换成新位置，界线上的边换成弧段，内部的缝原样不动
    out = {}
    changed = {}
    for name, poly in cells.items():
        n = len(poly)
        new = []
        for i in range(n):
            a = tuple(poly[i])
            b = tuple(poly[(i + 1) % n])
            pa = VNEW.get(key(a), (round(a[0], 2), round(a[1], 2)))
            new.append([pa[0], pa[1]])
            ka, kb = key(a), key(b)
            if ka in idx and kb in idx:
                for p in arc(idx[ka], idx[kb]):
                    new.append([p[0], p[1]])
        out[name] = new
        changed[name] = (len(poly), len(new),
                         abs(area(new)) / max(1e-6, abs(area(poly))))

    # ④ 自检：面积别翻、别塌
    for name, (n0, n1, ratio) in changed.items():
        if not (0.72 < ratio < 1.30):
            raise SystemExit(f'{name} 的面积变了 {ratio:.2f} 倍 —— 振幅或取样出问题了（区间是 0.72–1.30）')

    json.dump(out, open(DST, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'ok  外轮廓 {nr} 个拐点 → {M} 个点  环长 '
          f'{sum(math.dist(pts[i], pts[(i + 1) % M]) for i in range(M)):.0f}'
          f'  位移 {min(WV):+.0f}…{max(WV):+.0f}')
    for name, (n0, n1, ratio) in changed.items():
        print(f'    {name:4s} {n0:2d} → {n1:3d} 点   面积 ×{ratio:.3f}')


if __name__ == '__main__':
    main()
