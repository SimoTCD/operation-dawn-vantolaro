# -*- coding: utf-8 -*-
"""一次性补丁 A：图例设置失效 / 地上违法物品底色 / 倒计时读数 / 盾牌图标。

四个 bug 都很小，但成因各不相同：
  1. 图例：buildLegend() 会把 hidden 取消，而 beginFromSets 无条件调它 ——
     于是「关掉图例」在开新局后被强行打开。修在 buildLegend 里：尊重偏好。
  2. 地上违法物品：`.bad .gbx` 把 fill 整个换成了 9% 的红，等于没有底色。
     改成「先铺合法底色，再叠一层半透明红」。
  3. 倒计时：三颗 emoji 只靠透明度区分，在 28px 的棋子上根本看不出变化。
     改成「emoji + 数字」。
  4. 盾牌：只画一道描边，像个色块。加金色渐变 + 内描边。
"""
import io

# ══════════════════════════════ 1. 图例 ══════════════════════════════
P = '_构建/_play_ui.js'
s = io.open(P, encoding='utf-8').read()

old = """function buildLegend() {
  const el = $('#legend');
  if (!el) return;"""
new = """function buildLegend() {
  const el = $('#legend');
  if (!el) return;
  /* 偏好说不要，就别画 —— 而且要把 hidden 重新盖上。
     以前这里只是「画」，取消 hidden 无条件执行；而 beginFromSets() 又直接调本函数，
     于是「设置里关掉图例 → 重开一局」会把图例强行打开。体检也看不出这种错：
     代码里没有任何一行写着「忽略偏好」。 */
  if (!PREFS.legend) { el.hidden = true; el.innerHTML = ''; return; }"""
assert s.count(old) == 1
s = s.replace(old, new)

# ═══════════════════════ 2. 地上违法物品：叠色 ═══════════════════════
old = """        <rect class="gbx" x="0" y="0" width="${w}" height="${H}" rx="3"/>
        <text class="gtx" x="${(w / 2).toFixed(1)}" y="${H - 4.8}">${esc(nm)}</text>"""
new = """        <rect class="gbx" x="0" y="0" width="${w}" height="${H}" rx="3"/>
        ${ill ? `<rect class="gtint" x="0" y="0" width="${w}" height="${H}" rx="3"/>` : ''}
        <text class="gtx" x="${(w / 2).toFixed(1)}" y="${H - 4.8}">${esc(nm)}</text>"""
assert s.count(old) == 1
s = s.replace(old, new)

# ═══════════════════════ 3. 倒计时改成「emoji + 数字」 ═══════════════════════
old = """  let cdRow = '';
  const dying = !c.st.dead && c.st.dying;
  const down = !c.st.dead && !c.st.dying && c.st.down;
  if (dying || down) {
    const left = dying ? c.st.dyingN : c.st.downN;
    const emo = dying ? '🩸' : '💫';
    const w = 10, x0 = -w;
    // 亮着几颗 = 还剩几格。从右往左暗下去，看起来就是「在掉」。
    cdRow = [0, 1, 2].map(i =>
      `<text class="cdeo" x="${x0 + i * w}" y="${-R - 11}" opacity="${i < left ? 1 : .3}">${emo}</text>`).join('');
  }"""
new = """  let cdRow = '';
  const dying = !c.st.dead && c.st.dying;
  const down = !c.st.dead && !c.st.dying && c.st.down;
  if (dying || down) {
    /* 三颗 emoji 只靠透明度区分「还剩几格」，在 28px 的棋子上根本读不出来 ——
       看起来就是三颗一样的图标，永远不变。改成「图标 + 数字」：变一个数，
       一眼就知道在掉。⏸ 表示这条表当前是停的（濒死者没人拖）。 */
    const left = dying ? c.st.dyingN : c.st.downN;
    const emo = dying ? '🩸' : '💫';
    const frozen = dying && !c.st.carriedBy;
    cdRow = `<text class="cdeo" y="${-R - 10.5}">${emo}${left}${frozen ? '⏸' : ''}</text>`;
  }"""
assert s.count(old) == 1
s = s.replace(old, new)

# ═══════════════════════ 4. 盾牌：渐变 + 内描边 ═══════════════════════
old = """    ${c.st.guard ? `<path class="guard" transform="translate(-13,-13) scale(.9)"
        d="M0,-5.4 L4.4,-3.3 L4.4,0.7 C4.4,3.3 2.2,5 0,6 C-2.2,5 -4.4,3.3 -4.4,0.7 L-4.4,-3.3 Z"
        fill="var(--c-tile-shield)" stroke="var(--c-tile-shieldInk)" stroke-width="1" stroke-linejoin="round"/>` : ''}"""
new = """    ${c.st.guard ? guardMark() : ''}"""
assert s.count(old) == 1
s = s.replace(old, new)

# 盾牌画法单独成一个函数，放在 renderTokens 之前
anchor = "function renderTokens() {"
assert s.count(anchor) == 1
shield_fn = """/* 盾牌（＝有人保护）。两件事：
   ① 盾面用金色渐变，左上更亮偏白、右下回到原来的金 —— 平涂的金在深底上
      是一块死色，看不出是「金属」。
   ② 外描边内侧再压一道更细的内描边，中间露出一点点底色，像盾牌边缘的沟槽。
      做法是把同一条路径缩到 0.72 再描一次，比手工做内缩路径省事、也不会走形。 */
const SHIELD_D = 'M0,-5.4 L4.4,-3.3 L4.4,0.7 C4.4,3.3 2.2,5 0,6 C-2.2,5 -4.4,3.3 -4.4,0.7 L-4.4,-3.3 Z';
function guardMark() {
  return `<g class="guard" transform="translate(-13,-13) scale(.9)">
    <path d="${SHIELD_D}" fill="url(#shieldGrad)"
          stroke="var(--c-tile-shieldInk)" stroke-width="1" stroke-linejoin="round"/>
    <path d="${SHIELD_D}" transform="scale(.72)" fill="none"
          stroke="var(--c-tile-shieldInner)" stroke-width=".5"
          stroke-linejoin="round" opacity=".9"/>
  </g>`;
}

"""
s = s.replace(anchor, shield_fn + anchor, 1)

io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('UI 四处改好')

# ══════════════════════════ CSS / 模板 ══════════════════════════
T = '_构建/_play_template.html'
t = io.open(T, encoding='utf-8').read()

# 地上物品：底色保留，红改成叠加层
old = """.gnd.bad .gbx{stroke:var(--c-ui-danger);fill:var(--c-ui-danger);fill-opacity:.09}"""
new = """/* 违法物品：先铺和合法物品一模一样的底，再叠一层半透明红。
   以前是把 fill 整个换成 9% 的红 —— 等于没有底，夜里跟地图糊成一片。 */
.gnd .gtint{fill:var(--c-ui-danger);fill-opacity:.30;pointer-events:none}
.gnd.bad .gbx{stroke:var(--c-ui-danger)}"""
assert t.count(old) == 1
t = t.replace(old, new)

# 盾牌渐变
old = """        <filter id="lampBlur\""""
new = """        <!-- 盾牌的金：左上偏白、右下回到原色。objectBoundingBox 让这条渐变
             跟着盾牌自己的大小走，棋子缩放时不会跑偏。 -->
        <linearGradient id="shieldGrad" x1="0.18" y1="0.02" x2="0.82" y2="1">
          <stop offset="0" stop-color="var(--c-tile-shieldHi)"/>
          <stop offset="0.55" stop-color="var(--c-tile-shield)"/>
          <stop offset="1" stop-color="var(--c-tile-shieldDark)"/>
        </linearGradient>
        <filter id="lampBlur\""""
assert t.count(old) == 1
t = t.replace(old, new)

# 倒计时字号：现在要放下 emoji + 两位数字
old = """.tk .cdeo{font-size:10px;text-anchor:middle;letter-spacing:.6px}"""
new = """.tk .cdeo{font-size:9px;text-anchor:middle;letter-spacing:.2px}"""
assert t.count(old) == 1
t = t.replace(old, new)

io.open(T, 'w', encoding='utf-8', newline='\n').write(t)
print('模板改好')

# ══════════════════════════ 主题色 ══════════════════════════
M = '_构建/_theme.py'
m = io.open(M, encoding='utf-8').read()
old = """    shield='#FFE060',           # 亮金：全场最亮的一点，一眼扫到「这个人有人保」
    shieldInk='#3A2A05',        # 盾牌描边（压暗金，不然在纸面上发虚）"""
new = """    shield='#FFE060',           # 亮金：全场最亮的一点，一眼扫到「这个人有人保」
    shieldInk='#3A2A05',        # 盾牌描边（压暗金，不然在纸面上发虚）
    shieldHi='#FFF8DC',         # 盾面渐变的左上：偏白的亮金（金属受光的那一角）
    shieldDark='#E0B93A',       # 盾面渐变的右下：比主色沉一档，别让底面发光
    shieldInner='#A66A1A',      # 内描边：偏红、更暗的金 —— 模拟边缘那道沟槽"""
assert m.count(old) == 1
m = m.replace(old, new)
io.open(M, 'w', encoding='utf-8', newline='\n').write(m)
print('主题色加好')
