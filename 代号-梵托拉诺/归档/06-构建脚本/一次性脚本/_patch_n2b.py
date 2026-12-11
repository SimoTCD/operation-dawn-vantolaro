# -*- coding: utf-8 -*-
"""一次性补丁 2：滚动条的样式 + 文案。"""
import io

# ── CSS ────────────────────────────────────────────────────────
P = '_构建/_play_template.html'
s = io.open(P, encoding='utf-8').read()

anchor = ".set-sw{display:flex;align-items:center;gap:7px;"
add = """/* ── 字号滚动条 ────────────────────────────────────────────────
   用原生 range 而不是自绘：键盘 ←/→ 天然可用，触屏拖动天然可用，
   读屏也知道这是个「可调的数」。自绘滑轨要自己补这三样，纯亏。
   只改外观：细轨 + 小方块滑块，和 .set-btns 的线条感保持一致。 */
.set-range{flex:1;display:flex;align-items:center;gap:10px;min-width:170px}
.set-range input[type=range]{
  flex:1;min-width:0;height:calc(16px * var(--ui));
  background:transparent;cursor:pointer;-webkit-appearance:none;appearance:none;
}
.set-range input[type=range]::-webkit-slider-runnable-track{
  height:2px;border-radius:1px;background:var(--c-ui-line);
}
.set-range input[type=range]::-webkit-slider-thumb{
  -webkit-appearance:none;appearance:none;
  width:calc(9px * var(--ui));height:calc(13px * var(--ui));
  margin-top:calc(-5.5px * var(--ui));
  border:none;border-radius:1px;background:var(--c-ui-textDim);
  transition:background .13s;
}
.set-range input[type=range]:hover::-webkit-slider-thumb,
.set-range input[type=range]:focus::-webkit-slider-thumb{background:var(--c-ui-focus)}
.set-range input[type=range]:focus{outline:none}
.set-range input[type=range]::-moz-range-track{
  height:2px;border-radius:1px;background:var(--c-ui-line);
}
.set-range input[type=range]::-moz-range-thumb{
  width:calc(9px * var(--ui));height:calc(13px * var(--ui));
  border:none;border-radius:1px;background:var(--c-ui-textDim);
}
.set-range input[type=range]:hover::-moz-range-thumb{background:var(--c-ui-focus)}
/* 数值：等宽数字，拖动时不会因字宽变化而左右跳 */
.set-pct{
  flex:none;width:calc(40px * var(--ui));text-align:right;
  font-size:calc(11.5px * var(--ui));color:var(--c-ui-text);
  font-variant-numeric:tabular-nums;
}
"""
assert s.count(anchor) == 1
s = s.replace(anchor, add + anchor)
io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('CSS 加好')

# ── 文案 ───────────────────────────────────────────────────────
T = '文案/界面.md'
t = io.open(T, encoding='utf-8').read()
old = """### set.size.small
小

### set.size.normal
中

### set.size.big
大

### set.size.huge
特大
"""
new = """### set.size.note
50%–250%，步长 10%。在滑条上按住方向键可以 ±10%。只改界面文字的大小，不改地图缩放。
"""
assert t.count(old) == 1
t = t.replace(old, new)
io.open(T, 'w', encoding='utf-8', newline='\n').write(t)
print('文案改好')
