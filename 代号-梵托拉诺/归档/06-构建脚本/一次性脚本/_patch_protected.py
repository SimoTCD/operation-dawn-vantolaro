# -*- coding: utf-8 -*-
"""一次性补丁 D：把「减伤」收进一个状态 —— 受保护（protected）。

用户拍板的三件事：
  ① 减伤不再是一条「按类型叠加」的算式，而是一个状态：**受到的所有伤害 −1（毒素除外）**。
     状态不叠加，所以「市政厅 + 演讲」不会变成 −2 —— 那是记忆负担。
  ② 市政厅改成光环：**只有警方**角色在钟楼时算受保护。以前黑方站在钟楼也 −1，
     结果警方去抓人反而低效（电击枪不震慑、手枪打不死）。
  ③ 演讲给的状态持续到当天结束（不变），只是从「枪弹/爆炸」扩到「除毒素以外全部」。
"""
import io

# ══════════════════════════════ 引擎 ══════════════════════════════
P = '_构建/_play_engine.js'
s = io.open(P, encoding='utf-8').read()

# 1. 状态初始化
old = "      restraint: false, carriedBy: null, jailed: false, dead: false, guard: false,"
new = "      restraint: false, carriedBy: null, jailed: false, dead: false, protected: false,"
assert s.count(old) == 1
s = s.replace(old, new)

# 2. 减伤：改成「受保护」判定
old = """  // ② 减伤
  let red = 0;
  if (C.damageTypes[type] && C.damageTypes[type].reducedByCityHall && target.dist === '钟楼') {
    red += 1; trace.push('市政厅 −1');
  }
  if (target.st.guard && C.speechGuard.types.includes(type)) {
    red += C.speechGuard.damageReduction; trace.push('安保 −1');
  }"""
new = """  // ② 减伤：只有一个来源 —— 「受保护」
  let red = 0;
  if (isProtected(target) && !(C.protected.except || []).includes(type)) {
    red += C.protected.reduction; trace.push(`受保护 −${C.protected.reduction}`);
  }"""
assert s.count(old) == 1
s = s.replace(old, new)

# 3. isProtected：状态 + 市政厅光环
anchor = "/* 是否「被某一方看见」——即能否被该方选为目标（§5.6） */"
assert s.count(anchor) == 1
fn = """/* 「受保护」——本作唯一的减伤。
   两个来源，**同一个状态**：
     · 演讲：演讲者本人，直到当天结束（写在 st.protected 上）
     · 市政厅：光环，不写状态 —— 站在钟楼的**警方**角色随时算受保护
   为什么市政厅不写进状态：光环会随人走，写进状态就得在每次移动后手动补/删，
   迟早漏一次。现算最省心，代价只是每算一次伤害多两个比较。

   以前市政厅那条是「钟楼里所有人 −1（枪弹/爆炸）」——黑方也吃。
   结果警方进钟楼抓人，电击枪不震慑、手枪打不死，抓人比野外还难。
   现在只保护警方：这是「自己的地盘」，不保护闯进来的人。 */
function isProtected(c) {
  if (!c || c.st.dead) return false;
  if (c.st.protected) return true;
  const A = C.protected || {};
  if (!A.auraDistrict) return false;
  if (c.side !== (A.auraSide || 'police')) return false;
  if (c.dist !== A.auraDistrict) return false;
  if (!(DIST[c.dist].bldg || []).includes(A.auraBuilding)) return false;
  return !isDown(c.dist, A.auraBuilding);          // 楼被炸了，光环也就没了
}

"""
s = s.replace(anchor, fn + anchor)

# 4. 演讲
old = """      c.st.guard = true;"""
new = """      c.st.protected = true;"""
assert s.count(old) == 1
s = s.replace(old, new)

old = """      log('rule', `${NM(c)} 获「安保」直到天结束：枪弹/爆炸 −${C.speechGuard.damageReduction}`);"""
new = """      log('rule', `${NM(c)} 获「受保护」直到天结束：所有伤害 −${C.protected.reduction}（毒素除外）`);"""
assert s.count(old) == 1
s = s.replace(old, new)

# 5. 天结束清状态
old = """  const guarded = S.chars.filter(c => c.st.guard);
  guarded.forEach(c => c.st.guard = false);
  if (guarded.length) log('sys', `第 ${d} 天结束：${guarded.map(c => c.name).join('、')} 的安保失效`);"""
new = """  const guarded = S.chars.filter(c => c.st.protected);
  guarded.forEach(c => c.st.protected = false);
  if (guarded.length) log('sys', `第 ${d} 天结束：${guarded.map(c => c.name).join('、')} 的「受保护」失效`);"""
assert s.count(old) == 1
s = s.replace(old, new)

# 6. 苏醒时清
s = s.replace("  c.st.guard = false; c.cuffedBy = null; c.jailDist = null;",
              "  c.st.protected = false; c.cuffedBy = null; c.jailDist = null;")

# 7. 老存档迁移
old = """  if (S.monitors.some(m => !m.id)) S.monitors.forEach((m, i) => { if (!m.id) m.id = 'mon' + (i + 1); });"""
new = """  if (S.monitors.some(m => !m.id)) S.monitors.forEach((m, i) => { if (!m.id) m.id = 'mon' + (i + 1); });
  /* 老存档里这个状态叫 guard（那时只挡枪弹和爆炸）。 */
  S.chars.forEach(c => {
    if (c.st.protected == null) c.st.protected = !!c.st.guard;
    delete c.st.guard;
  });"""
assert s.count(old) == 1
s = s.replace(old, new)

# 8. 导出
s = s.replace("  monitorCovers, monitorLive, guardAt, skynetFor, assignTags,",
              "  monitorCovers, monitorLive, guardAt, skynetFor, isProtected, assignTags,")
io.open(P, 'w', encoding='utf-8', newline='\n').write(s)
print('引擎：受保护')

# ══════════════════════════════ 界面 ══════════════════════════════
U = '_构建/_play_ui.js'
u = io.open(U, encoding='utf-8').read()
u = u.replace("${c.st.guard ? guardMark() : ''}", "${E.isProtected(c) ? guardMark() : ''}")
u = u.replace("if (c.st.guard) out.push('安保（枪弹/爆炸 −1）');",
              "if (E.isProtected(c)) out.push('受保护（所有伤害 −1，毒素除外）');")
u = u.replace("if (c.st.guard) tags.push('<span class=\"tag good\">安保</span>');",
              "if (E.isProtected(c)) tags.push('<span class=\"tag good\">受保护</span>');")
io.open(U, 'w', encoding='utf-8', newline='\n').write(u)
print('界面：受保护')

# ══════════════════════════════ 导出脚本 ══════════════════════════════
E = '_构建/_export_rules.py'
e = io.open(E, encoding='utf-8').read()
old = """        'speechGuard': {'damageReduction': 1, 'types': ['枪弹', '爆炸'],
                        'until': '天结束时', 'stackable': False},"""
new = """        # 唯一的减伤，做成一个状态（v1.4.2）。
        # 以前是「按伤害类型减」，于是「市政厅 + 演讲」会叠成 −2，
        # 而且要在两处分别记「哪些类型减」。现在是布尔状态 + 一张例外表。
        'protected': {'reduction': 1,
                      'except': ['毒素'],
                      'until': '天结束时',
                      'stackable': False,
                      'auraDistrict': '钟楼',
                      'auraBuilding': '市政厅',
                      'auraSide': 'police'},"""
assert e.count(old) == 1
e = e.replace(old, new)

# 伤害类型页的「市政厅减不减」列已删
old = """            'reducedByCityHall': reduce_ == '减',"""
assert e.count(old) == 1
e = e.replace(old, "            'reducedByCityHall': False,   # 已废弃：市政厅改成「受保护」光环，不再按伤害类型减")
io.open(E, 'w', encoding='utf-8', newline='\n').write(e)
print('导出：protected 常量')
