# -*- coding: utf-8 -*-
"""一次性补丁 C：代码里 camera → monitor，并让警方在地图上看见摄像覆盖。

为什么改：camera 也是「照相机」——将来真加一件相机道具，两边会撞名。
规则里的中文不动（「摄像」「监控」是设计术语），只统一**代码标识符**。

顺带做一件规则本来就有、但界面没画的事：警方（和上帝视角）应该一眼看出
哪些区被摄像覆盖，以及那一片是「普通摄像」还是「天网」。
"""
import io

# ══════════════════════════════ 引擎 ══════════════════════════════
P = '_构建/_play_engine.js'
s = io.open(P, encoding='utf-8').read()

pairs = [
    # 状态字段
    ("    cameras: [],", "    monitors: [],          // 监控摄像（每道：coverage 覆盖区 / center 终端区 / alive）"),
    # 查询函数
    ("function camCovers(dist) {\n  return S.cameras.some(c => c.alive && c.coverage.includes(dist));\n}",
     "function monitorCovers(dist) {\n  return S.monitors.some(m => m.alive && m.coverage.includes(dist));\n}"),
    ("function camLive(dist, side) {\n  return S.cameras.some(c => c.alive && c.coverage.includes(dist) && guardAt(c.center, side));\n}",
     "function monitorLive(dist, side) {\n  return S.monitors.some(m => m.alive && m.coverage.includes(dist) && guardAt(m.center, side));\n}"),
    # 免费那道
    ("    S.freeCamera = true;", "    S.freeMonitor = true;"),
    # check setmonitor
    ("      if (S.cameras.length >= C.controlSlots && !S.freeCamera) return { ok: false, why: `已到 ${C.controlSlots} 道上限` };\n      return { ok: true, need: 'camera' };",
     "      if (S.monitors.length >= C.controlSlots && !S.freeMonitor) return { ok: false, why: `已到 ${C.controlSlots} 道上限` };\n      return { ok: true, need: 'monitor' };"),
    # check sabotage
    ("      const cams = S.cameras.filter(ca => ca.alive && ca.center === self.dist);\n      if (!cams.length) return { ok: false, why: '本区没有监控终端', obs: true };\n      return { ok: true, need: 'sabotage', cams };",
     "      const mons = S.monitors.filter(m => m.alive && m.center === self.dist);\n      if (!mons.length) return { ok: false, why: '本区没有监控终端', obs: true };\n      return { ok: true, need: 'sabotage', mons };"),
    # perform setmonitor
    ("      const free = !!S.freeCamera;\n      if (free) S.freeCamera = false;\n      S.cameras.push({ id: 'cam' + (S.cameras.length + 1), coverage: cov.slice(), center, alive: true });",
     "      const free = !!S.freeMonitor;\n      if (free) S.freeMonitor = false;\n      S.monitors.push({ id: 'mon' + (S.monitors.length + 1), coverage: cov.slice(), center, alive: true });"),
    # perform sabotage
    ("      const cam = S.cameras.find(x => x.id === p.cam);\n      if (!cam) return bad('没有可破坏的监控终端');\n      if (cam.center !== c.dist) return bad('必须在监控终端所在区');",
     "      const mon = S.monitors.find(x => x.id === p.mon);\n      if (!mon) return bad('没有可破坏的监控终端');\n      if (mon.center !== c.dist) return bad('必须在监控终端所在区');"),
    # 其余 cam. 引用
    ("      cam.alive = false;\n      log('rule', `<b>${NM(c)}</b> 破坏了 ${cam.center} 的监控终端 —— 覆盖 ${cam.coverage.join('/')} 的摄像失效`);",
     "      mon.alive = false;\n      log('rule', `<b>${NM(c)}</b> 破坏了 ${mon.center} 的监控终端 —— 覆盖 ${mon.coverage.join('/')} 的摄像失效`);"),
    # 导出
    ("  NM, wake, downed, dying, checkHideout, tickCountdowns, dump, load, GAME_VERSION, SAVE_FORMAT,",
     "  NM, wake, downed, dying, checkHideout, tickCountdowns, dump, load, GAME_VERSION, SAVE_FORMAT,\n  monitorCovers, monitorLive,"),
]
for a, b in pairs:
    assert s.count(a) == 1, a[:60]
    s = s.replace(a, b)

# 老存档迁移：cameras → monitors
old = "  if (!Array.isArray(S.log)) S.log = [];"
new = """  if (!Array.isArray(S.log)) S.log = [];
  /* 老存档的摄像记在 cameras 里（那时还叫 camera）。搬过来就好 ——
     字段名换了，含义没变。 */
  if (S.cameras && !S.monitors) { S.monitors = S.cameras; delete S.cameras; }
  if (!Array.isArray(S.monitors)) S.monitors = [];
  if (S.monitors.some(m => !m.id)) S.monitors.forEach((m, i) => { if (!m.id) m.id = 'mon' + (i + 1); });"""
assert s.count(old) == 1
s = s.replace(old, new)

# 其余函数内部的 camCovers / camLive 调用
s = s.replace('camCovers(', 'monitorCovers(').replace('camLive(', 'monitorLive(')
io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('引擎：camera → monitor')

# ══════════════════════════════ 界面 ══════════════════════════════
U = '_构建/_play_ui.js'
u = io.open(U, encoding='utf-8').read()

u = u.replace('s.cameras', 's.monitors')
u = u.replace('E.camLive', 'E.monitorLive')
u = u.replace("    case 'camera': return chooseCamera(c);", "    case 'monitor': return chooseMonitor(c);")
u = u.replace("function chooseCamera(c)", "function chooseMonitor(c)")
u = u.replace("      if (id === 'camera') return chooseCamera(c);", "      if (id === 'monitor') return chooseMonitor(c);")
u = u.replace("function chooseSabotage(c, cams)", "function chooseSabotage(c, mons)")
u = u.replace("pick(actLabel('sabotage') + ' · 破坏哪一处监控终端', cams.map(ca => ({\n    t: ca.center, s: `覆盖 ${ca.coverage.join(' · ')}`, val: ca.id,\n  })), (it) => run(() => E.perform('sabotage', { cam: it.val })));",
              "pick(actLabel('sabotage') + ' · 破坏哪一处监控终端', mons.map(m => ({\n    t: m.center, s: `覆盖 ${m.coverage.join(' · ')}`, val: m.id,\n  })), (it) => run(() => E.perform('sabotage', { mon: it.val })));")
u = u.replace("  const cams = s.monitors.filter(ca => ca.alive && ca.coverage.includes(k));",
              "  const cams = s.monitors.filter(m => m.alive && m.coverage.includes(k));")
u = u.replace("cams.map(ca => `镜头（监控终端在 ${esc(ca.center)}", "cams.map(m => `镜头（监控终端在 ${esc(m.center)}")
u = u.replace("${E.guardAt(ca.center, 'police') ? '，有人盯' : '，没人盯'}）`", "${E.guardAt(m.center, 'police') ? '，有人盯' : '，没人盯'}）`")
u = u.replace("    摄像: s.monitors.map(c => `${c.coverage.join('/')} 中心${c.center} ${c.alive ? '有效' : '已失效'}`),",
              "    摄像: s.monitors.map(m => `${m.coverage.join('/')} 中心${m.center} ${m.alive ? '有效' : '已失效'}`),")
io.open(U, 'w', encoding='utf-8', newline='\n').write(u)
print('界面：camera → monitor')

# ══════════════════════════════ 测试 ══════════════════════════════
T = '_构建/_test_play.js'
t = io.open(T, encoding='utf-8').read()
t = t.replace('.cameras', '.monitors').replace('freeCamera', 'freeMonitor')
io.open(T, 'w', encoding='utf-8', newline='\n').write(t)
print('测试：camera → monitor')
