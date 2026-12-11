# -*- coding: utf-8 -*-
"""一次性补丁：把「界面字号」从四档按钮改成 50–250% 的滚动条（步长 10%）。

保存后即可删/归档 —— 它不属于构建链。
"""
import io

P = '_构建/_play_ui.js'
s = io.open(P, encoding='utf-8').read()

pairs = []

# ── 1. 默认值改成百分数 ────────────────────────────────────────
pairs.append((
    "  ui: 1, theme: 'auto', hpbar: true, hpnum: true, showOut: false,",
    "  ui: 100,             // 界面字号（百分数 50–250）。--ui 系数 = 这个数 / 100\n"
    "  theme: 'auto', hpbar: true, hpnum: true, showOut: false,"))

# ── 2. loadPrefs：老值（倍率）迁成百分数 ──────────────────────
pairs.append((
    "      const u = parseFloat(localStorage.getItem(PREF_KEY.ui));\n"
    "      if (u) PREFS.ui = u;",
    "      const u = parseFloat(localStorage.getItem(PREF_KEY.ui));\n"
    "      /* 旧版存的是倍率（0.9 / 1 / 1.15 / 1.3），新版存百分数（50–250）。\n"
    "         小于 5 的一律当旧值换算 —— 否则老用户一打开就是 1% 的字。 */\n"
    "      if (u) PREFS.ui = u < 5 ? Math.round(u * 100) : Math.round(u);"))

# ── 3. applyUI：收百分数、钳范围、可选不写盘 ─────────────────
pairs.append((
    "  const applyUI = (v) => {\n"
    "    PREFS.ui = v;\n"
    "    document.documentElement.style.setProperty('--ui', v);\n"
    "    savePref('ui');\n"
    "  };",
    "  /* 界面字号。参数是**百分数**（50–250），内部转成 --ui 系数。\n"
    "     滑条拖动时 oninput 会连发几十次 —— 那一路不写 localStorage\n"
    "     （save=false），松手（onchange）才写。单次写不贵，但没必要在\n"
    "     拖动过程中做几十次同步 IO。 */\n"
    "  const applyUI = (v, save) => {\n"
    "    const pct = Math.min(250, Math.max(50, Math.round(v / 10) * 10));\n"
    "    PREFS.ui = pct;\n"
    "    document.documentElement.style.setProperty('--ui', String(pct / 100));\n"
    "    if (save !== false) savePref('ui');\n"
    "    return pct;\n"
    "  };"))

# ── 4. 面板：按钮组 → 滚动条 ──────────────────────────────────
pairs.append((
    "  const UI_OPTS = [[0.9, L('set.size.small')], [1, L('set.size.normal')],\n"
    "    [1.15, L('set.size.big')], [1.3, L('set.size.huge')]];\n",
    ""))

pairs.append((
    '      <div class="set-row">\n'
    '        <span class="set-k">${L(\'set.size\')}</span>\n'
    '        <div class="set-btns" id="set-ui">${UI_OPTS.map(([v, t]) =>\n'
    '          `<button data-v="${v}" class="${Math.abs(PREFS.ui - v) < 0.001 ? \'on\' : \'\'}">${t}</button>`).join(\'\')}</div>\n'
    '      </div>',
    '      <div class="set-row">\n'
    '        <span class="set-k">${L(\'set.size\')}</span>\n'
    '        <div class="set-range">\n'
    '          <input type="range" id="set-ui" min="50" max="250" step="10"\n'
    '                 value="${PREFS.ui}" aria-label="${L(\'set.size\')}">\n'
    '          <span class="set-pct" id="set-ui-pct">${PREFS.ui}%</span>\n'
    '        </div>\n'
    '      </div>\n'
    '      <div class="set-note">${L(\'set.size.note\')}</div>'))

# ── 5. 事件 ───────────────────────────────────────────────────
pairs.append((
    "    const ui = root.querySelector('#set-ui');\n"
    "    if (ui) {\n"
    "      ui.querySelectorAll('button').forEach(b => b.onclick = () => {\n"
    "        applyUI(parseFloat(b.dataset.v));\n"
    "        ui.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));\n"
    "      });",
    "    const ui = root.querySelector('#set-ui');\n"
    "    if (ui) {\n"
    "      const pct = root.querySelector('#set-ui-pct');\n"
    "      const show = (v) => { if (pct) pct.textContent = v + '%'; };\n"
    "      ui.oninput = () => show(applyUI(parseFloat(ui.value), false));  // 拖动：只改画面\n"
    "      ui.onchange = () => show(applyUI(parseFloat(ui.value)));        // 松手／方向键：落盘\n"
    "    }"))

# ── 6. 恢复默认后同步滑条 ─────────────────────────────────────
pairs.append((
    "              applyUI(PREFS.ui); applyTheme(PREFS.theme); applyShow();",
    "              applyUI(PREFS.ui);\n"
    "              syncSizeCtl(PREFS.ui);\n"
    "              applyTheme(PREFS.theme); applyShow();"))

for a, b in pairs:
    n = s.count(a)
    assert n == 1, (n, a[:70])
    s = s.replace(a, b)

# 面板外也要能同步滑条（「恢复默认」那一处不在 mountPane 里）
old = "  const applyTheme = (v) => {"
new = ("  /* 面板关掉以后滑条节点就没了，所以「恢复默认」这一类地方\n"
       "     不能直接碰节点，要用这个来『有就同步』。 */\n"
       "  const syncSizeCtl = (v) => {\n"
       "    const r = document.getElementById('set-ui');\n"
       "    if (r) r.value = String(v);\n"
       "    const t = document.getElementById('set-ui-pct');\n"
       "    if (t) t.textContent = v + '%';\n"
       "  };\n"
       "  const applyTheme = (v) => {")
assert s.count(old) == 1
s = s.replace(old, new)

io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('界面字号改成滚动条：6 处改好')
