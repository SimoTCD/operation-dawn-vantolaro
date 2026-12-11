# -*- coding: utf-8 -*-
"""一次性补丁 B：建筑天黑的三层重排。

原来的做法：建筑画在夜幕**下面**，靠在地形夜幕的 mask 上挖洞来「不受影响」。
挖的洞是圆角矩形，跟建筑图标（方块＋描线）对不齐，边上会漏出一圈白边。

改成：
  · 建筑整个移到夜幕**上面** —— 常态就不受影响，不需要挖洞。
  · 「轻／全额」两档，在每栋建筑内部、图标之后、名字之前插一层遮罩矩形
    （`.bveil`）。它的大小就是建筑底板的圆角方块，所以边缘严丝合缝，
    没有洞可言；名字排在它后面，天然压在遮罩之上。
  · 「开灯」仍然需要地形上的洞（要把周围一圈照亮），所以 mask 里的洞保留，
    但**只有开灯档**才填。
"""
import io

# ══════════════════════════════ 模板 ══════════════════════════════
T = '_构建/_play_template.html'
t = io.open(T, encoding='utf-8').read()

# 1. 建筑组移到夜幕之后（原先在夜幕之前）
old = """      <!-- 建筑在地形之上、夜幕之下：这样「建筑受天黑影响」＝默认，
           「不受影响」＝在 mask 上给它挖个洞。反过来做的话，
           要么建筑永远压不暗，要么得把整组建筑画两遍。 -->
      <g id="bldg"></g>

      <!-- 夜幕：一层蓝灰 multiply。压在地形与建筑之上、可达区／物品／棋子之下。
           边界取 9000 单位，和压暗层同一个理由：任何缩放下都看不到「没盖住的边」。 -->
      <rect id="night" x="-4400" y="-4400" width="9000" height="9000"
            opacity="0" mask="url(#nightMask)"/>"""
new = """      <!-- 夜幕：一层蓝灰 multiply。只压地形、可达区、物品 —— **不压建筑**。
           边界取 9000 单位，和压暗层同一个理由：任何缩放下都看不到「没盖住的边」。 -->
      <rect id="night" x="-4400" y="-4400" width="9000" height="9000"
            opacity="0" mask="url(#nightMask)"/>

      <!-- 建筑在夜幕**之上**：常态就是「不受影响」。
           要让它受影响的档位，遮罩不画在这里，而是画进每栋建筑内部
           （见 .bveil）—— 那样遮罩的形状就是建筑自己的底板，边缘不会漏白。 -->
      <g id="bldg"></g>"""
assert t.count(old) == 1
t = t.replace(old, new)

# 2. mask 里的洞只服务「开灯」
old = """        <!-- 夜幕的 mask：白＝压暗，黑＝挖洞。
             建筑默认就在夜幕之下（所以「受影响」是不用做任何事的默认档），
             「不受影响」靠在建筑位置挖洞实现 —— 洞由 renderBldg 写进 #bldgHoles。 -->"""
new = """        <!-- 夜幕的 mask：白＝压暗，黑＝挖洞。
             现在只有一个用途：「开灯」—— 在建筑位置挖一个**放大并模糊**的洞，
             让建筑周围那一圈地形亮起来。其余档位都不挖（建筑本来就压在夜幕上面）。
             洞由 renderBldg 写进 #bldgHoles。 -->"""
assert t.count(old) == 1
t = t.replace(old, new)

# 3. .bveil：建筑自己的那层夜
old = """#map .bdg .bx{stroke:var(--c-ink-soft);stroke-width:1.8;transition:.15s}"""
new = """/* 建筑自己的那层夜幕。画的顺序：底板 → 图标 → 本层 → 名字。
   所以「轻／全额」只影响图标，名字永远在它上面、永远读得清。
   尺寸＝底板，边缘严丝合缝 —— 这是当初 mask 挖洞漏白边的正解。 */
#map .bdg .bveil{fill:var(--c-night-veil);fill-opacity:0;pointer-events:none;
  transition:fill-opacity var(--night-ms,.2s) linear}
#map .bdg .bx{stroke:var(--c-ink-soft);stroke-width:1.8;transition:.15s}"""
assert t.count(old) == 1
t = t.replace(old, new)

# 4. 夜里建筑名的颜色：用户指定 #EDE6D8；描边保持现状（深色）
old = """#map.bldgdim .bdg .blbl{fill:var(--c-board-paper);stroke:var(--c-ink-main)}"""
new = """/* 夜里建筑名的颜色。名字现在画在遮罩**之上**（见 .bveil），不会再被压暗 ——
   所以问题只剩「浅底上的深字」换不换。换成一个比纸色更亮、更偏灰白的米色，
   在蓝灰地形上对比最稳；描边保持深色不动。 */
#map.bldgdim .bdg .blbl{fill:#EDE6D8;stroke:var(--c-ink-main)}"""
assert t.count(old) == 1
t = t.replace(old, new)

io.open(T, 'w', encoding='utf-8', newline='\n').write(t)
print('模板：图层顺序 + .bveil + 名字颜色')

# ══════════════════════════════ JS ══════════════════════════════
P = '_构建/_play_ui.js'
s = io.open(P, encoding='utf-8').read()

# 1. 每栋建筑插一层遮罩（图标之后、名字之前）
old = """    <g transform="scale(${sc.toFixed(4)}) translate(-12,-12)">${g}</g>
    <text class="blbl" """
new = """    <g transform="scale(${sc.toFixed(4)}) translate(-12,-12)">${g}</g>
    <rect class="bveil" x="${(-W / 2).toFixed(1)}" y="${(-W / 2).toFixed(1)}"
          width="${W.toFixed(1)}" height="${W.toFixed(1)}" rx="${(W * 0.16).toFixed(1)}"/>
    <text class="blbl" """
assert s.count(old) == 1
s = s.replace(old, new)

# 2. 洞只在「开灯」时填
old = """/* 建筑处的「洞」：夜幕 mask 里挖掉的部分 —— 洞里越黑，建筑越亮（黑＝不遮）。
   四档的差别全在这里，不在 opacity 上。 */
function syncBldgHoles() {
  const g = $('#bldgHoles');
  if (!g) return;
  const mode = PREFS.bldgNight;
  if (!(NIGHT_AT['night'] > 0) || mode === 'full') { g.innerHTML = ''; return; }
  const lamp = mode === 'lamp';
  const op = mode === 'light' ? 0.5 : 1;         // 半额：洞只挖一半深
  g.setAttribute('filter', lamp ? 'url(#lampBlur)' : '');
  g.innerHTML = BLDG_HOLES.map(o => {
    const w = lamp ? o.w * 1.9 : o.w * 1.08;
    const h = lamp ? o.h * 2.1 : o.h * 1.08;
    const cy = lamp ? o.y + o.h * 0.18 : o.y;    // 开灯要照到下方那行字
    return `<rect x="${(o.x - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}"
      width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(Math.min(w, h) * 0.3).toFixed(1)}"
      fill="#000" opacity="${op}"/>`;
  }).join('');
}"""
new = """/* 建筑处的「洞」：只有「开灯」一档需要它 —— 把建筑周围那一圈地形照亮。
   其余档位不挖洞：建筑本来就画在夜幕之上，「受多少影响」由它自己身上那层
   .bveil 决定（见 applyNight）。 */
function syncBldgHoles() {
  const g = $('#bldgHoles');
  if (!g) return;
  if (!(NIGHT_AT['night'] > 0) || PREFS.bldgNight !== 'lamp') { g.innerHTML = ''; return; }
  g.setAttribute('filter', 'url(#lampBlur)');
  g.innerHTML = BLDG_HOLES.map(o => {
    const w = o.w * 1.9, h = o.h * 2.1;
    const cy = o.y + o.h * 0.18;                 // 光要照到下方那行字
    return `<rect x="${(o.x - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}"
      width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(Math.min(w, h) * 0.3).toFixed(1)}"
      fill="#000"/>`;
  }).join('');
}"""
assert s.count(old) == 1
s = s.replace(old, new)

# 3. applyNight：建筑改用自己那层遮罩
old = """  nightWrite('night', base, ms, instant);
  nightWrite('nightTok', base * (TOK_NIGHT[PREFS.tokNight] || 0), ms, instant);

  /* 建筑名换色：只要地图真的暗了、又不是开灯，就换成浅字深描边。
     「不受影响」也要换 —— 建筑块是亮的没错，但那行字压在它下方的暗地形上。 */
  const map = $('#map');
  if (map) map.classList.toggle('bldgdim', base > 0 && PREFS.bldgNight !== 'lamp');
  syncBldgHoles();
}"""
new = """  nightWrite('night', base, ms, instant);
  nightWrite('nightTok', base * (TOK_NIGHT[PREFS.tokNight] || 0), ms, instant);

  /* 建筑：不是 opacity，而是每栋楼内部那层 .bveil 的 fill-opacity。
     一栋楼一个节点，21 栋就是 21 次写样式 —— 比再套一层 mask 便宜，
     而且形状＝底板，边缘不会漏。 */
  const map = $('#map');
  if (map) {
    const bv = base * (BLDG_NIGHT[PREFS.bldgNight] || 0);
    map.style.setProperty('--night-ms', Math.max(0, ms) + 'ms');
    map.querySelectorAll('.bveil').forEach(el => { el.style.fillOpacity = String(bv); });
  }
  /* 建筑名换色：只要地图真的暗了、又不是开灯，就换成浅字深描边。
     「不受影响」也要换 —— 名字压在图标下方的暗地形上。 */
  if (map) map.classList.toggle('bldgdim', base > 0 && PREFS.bldgNight !== 'lamp');
  syncBldgHoles();
}"""
assert s.count(old) == 1
s = s.replace(old, new)

io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('JS：bveil + 洞只用于开灯 + applyNight')
