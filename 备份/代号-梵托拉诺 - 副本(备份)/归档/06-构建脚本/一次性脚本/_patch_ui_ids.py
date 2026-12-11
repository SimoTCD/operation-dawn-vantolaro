# -*- coding: utf-8 -*-
"""
_patch_ui_ids.py —— 把界面里的「中文当键」换成 id（一次性工具，跑完可留作记录）

为什么要有这一步：
    以前动作面板的清单是 _play_ui.js 里手抄的一份数组，引擎分派又是 case '制伏'。
    两处都以中文为键 —— 改一个中文叫法，要同时改数据表、引擎、界面、测试，
    漏一处就静默失效。v1.3.0 起键是 id，中文只是显示名。

它会做：
    1. 动作面板清单改由 RULES.panel 生成（数据表「面板／顺序」两列）。
    2. 所有 E.check / E.perform 的动作参数改成 id。
    3. 按钮副标题（原来 shortHint 里那张中文表）改成读文案 act.<id>.hint。
    4. 角色判断（"是不是记者"）改成 E.hasRole(c,'reporter')。

用法：python _构建/_patch_ui_ids.py
"""
import os

BASE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.join(BASE, '_play_ui.js')

R = [
    # ── 1. 面板清单 ──────────────────────────────────────────────────
    ("""/* 动作面板上按什么顺序、出现哪些。
   合并的原则：一件事只有一个入口。
     · 狙击 → 攻击（它只是「打远处的人」这一种打法）
     · 治疗 / 炸毁建筑 / 自爆 → 使用物品（都是消耗一件东西）
     · 装备／卸下 → 装备/卸除
     · 采购 / 打听 / 查地址 → 不在对应建筑就不显示（别拿一整排灰按钮占地方） */""",
     """/* 动作面板上按什么顺序、出现哪些 —— 不再在这里写死。
   唯一真源是数据表「动作」页的「面板 / 顺序」两列（导出成 rules.json 的 panel）。
   以前这里手抄过一份，结果和规则漂移成「21 条 vs 22 条、只重合 18 条」。
   合并的原则（写在数据表里，不写在代码里）：
     · 狙击 → 攻击（它只是「打远处的人」这一种打法）
     · 治疗 / 炸毁建筑 → 使用物品（都是消耗一件东西）
     · 采购 / 打听 / 查地址 → 不在对应建筑就不显示（别拿一整排灰按钮占地方） */"""),

    ("""const ACT_GROUPS = {
  police: ['攻击', '监视', '反侦察', '潜藏', '疾行', '救援', '携带', '演讲', '搜查', '设摄像',
    '制伏', '谈判', '使用物品', '急救', '装备／卸下', '报道', '采购', '打听', '查地址'],
  mafia: ['攻击', '监视', '反侦察', '潜藏', '疾行', '救援', '携带', '恐吓', '破坏',
    '制伏', '使用物品', '急救', '自爆', '装备／卸下', '报道', '采购', '打听', '查地址'],
};
/* 不满足就整条不渲染（省得一排灰按钮占地方）：
   采购/打听/查地址 看地点；自爆 看有没有炸药。 */
const LOC_ACTIONS = ['采购', '打听', '查地址', '自爆'];""",
     """const PANEL_DEF = (typeof RULES !== 'undefined' && RULES.panel) || [];
/* 阵营三分：双方 / 警方 / 黑方。police 里放「双方」和「警方」。 */
const ACT_GROUPS = {
  police: PANEL_DEF.filter(p => p.side !== '黑方').map(p => p.id),
  mafia: PANEL_DEF.filter(p => p.side !== '警方').map(p => p.id),
};
/* id → 面板上的中文名。按钮、二级菜单标题一律从这里取，
   绝不在这里再写一遍中文字面量。 */
const ACT_NAME = {};
PANEL_DEF.forEach(p => { ACT_NAME[p.id] = p.name; });
/* 面板上想换个更好懂的说法时，只改这里（键是 id） */
const ACT_LABEL = { equip: '装备/卸除', demolish: '炸毁建筑' };
const actLabel = (id) => ACT_LABEL[id] || ACT_NAME[id] || E.AN(id);
/* 不满足就整条不渲染（省得一排灰按钮占地方）：
   采购/打听/查地址 看地点；自爆 看有没有炸药。 */
const LOC_ACTIONS = ['buy', 'inquire', 'lookup', 'selfdestruct'];"""),

    # 旧的 ACT_LABEL 定义（在新位置重复出现）删掉
    ("""const ACT_LABEL = { '装备／卸下': '装备/卸除', '炸毁': '炸毁建筑' };

""", ""),

    # ── 2. 面板过滤与渲染 ────────────────────────────────────────────
    ("""    .filter(n => n !== '报道' || c.name === '记者')
    .filter(n => n !== '谈判' || c.name === '谈判专家')""",
     """    .filter(n => n !== 'report' || E.hasRole(c, 'reporter'))
    .filter(n => n !== 'negotiate' || E.hasRole(c, 'negotiator'))"""),

    ("""  const virt = (n) => {
    if (n !== '使用物品') return null;""",
     """  const virt = (n) => {
    if (n !== 'useitem') return null;"""),

    ("""      <span class="t">${esc(ACT_LABEL[n] || n)}</span><span class="s">${ck.ok ? (used ? '已用过' : shortHint(n)) : esc(ck.why || '')}</span></button>`;""",
     """      <span class="t">${esc(actLabel(n))}</span><span class="s">${ck.ok ? (used ? '已用过' : shortHint(n)) : esc(ck.why || '')}</span></button>`;"""),

    # ── 3. shortHint 改成读文案表 ────────────────────────────────────
    ("""function shortHint(n) {
  const H = {
    攻击: '选武器＋目标', 监视: '锁定一个人', 反侦察: '切断盯梢', 潜藏: '变暗置', 疾行: '+1 步',
    救援: '开铐／劫囚', 携带: '带一个人走', 演讲: '占 1 格', 搜查: '掀开本区', 设摄像: '−1 支持度',
    恐吓: '轻/重喊', 破坏: '拆机房', 制伏: '消耗一件束具', 谈判: '须目标明置', 治疗: '回血', 急救: '停表或用药',
    使用物品: '医疗・炸药', 狙击: '须自己监视',
    自爆: '同归于尽', 炸毁: '炸一栋楼', '装备／卸下': '穿上／扒下', 报道: '钉成明置',
    采购: '取一件货', 打听: '问人数', 查地址: '问关键角色',
  };
  return H[n] || '';
}""",
     """/* 按钮上那行小字。文案在 文案/界面.md 的「动作副标题」一节，键是 act.<id>.hint。
   缺了就是空——不猜、不兜底，`python _构建/check_all.py` 会把缺的那条点名。 */
function shortHint(id) {
  const k = 'act.' + id + '.hint';
  return (typeof TEXT !== 'undefined' && TEXT[k]) || '';
}"""),

    # ── 4. 分派入口 ──────────────────────────────────────────────────
    ("""  if (name === '使用物品') return useItem(c);

  const ck = E.check(c, name);
  if (!ck.ok) return toast(ck.why);

  if (name === '急救') return clickAid(c);""",
     """  if (name === 'useitem') return useItem(c);

  const ck = E.check(c, name);
  if (!ck.ok) return toast(ck.why);

  if (name === 'firstaid') return clickAid(c);"""),

    ("""  const ck = E.check(c, '攻击');
  if (!ck.ok) return toast(ck.why);""",
     """  const ck = E.check(c, 'attack');
  if (!ck.ok) return toast(ck.why);"""),

    ("""  chooseWeapon(c, ck.opts.slice(), '攻击');""",
     """  chooseWeapon(c, ck.opts.slice(), 'attack');"""),

    ("""      return askTarget(pool, '狙击 · 选目标', (tid) => run(() => E.perform('狙击', { target: tid })));""",
     """      return askTarget(pool, actLabel('snipe') + ' · 选目标', (tid) => run(() => E.perform('snipe', { target: tid })));"""),

    ("""      name, (tid) => run(() => E.perform('攻击', { target: tid, atk })));""",
     """      name, (tid) => run(() => E.perform('attack', { target: tid, atk })));"""),

    # ── 5. 使用物品菜单 ──────────────────────────────────────────────
    ("""const ITEM_MENU = [
  ['治疗', '治疗', '用医疗物品给同区的人回血'],
  ['炸毁建筑', '炸毁', '安炸药炸掉本区一栋普通建筑'],
  ['自爆', '自爆', '引燃炸药：本区其他所有人挨炸，自己也死'],
];""",
     """const ITEM_MENU = [
  ['treat', '用医疗物品给同区的人回血'],
  ['demolish', '安炸药炸掉本区一栋普通建筑'],
  ['selfdestruct', '引燃炸药：本区其他所有人挨炸，自己也死'],
];"""),

    ("""  const items = ITEM_MENU.map(([label, act, s]) => {
    const ck = E.check(c, act);
    return { t: label, s: ck.ok ? s : ck.why, val: act, disabled: !ck.ok };
  });
  pick('使用物品', items, (it) => clickAction(it.val), '用物品都占一个动作位。');""",
     """  const items = ITEM_MENU.map(([act, s]) => {
    const ck = E.check(c, act);
    return { t: actLabel(act), s: ck.ok ? s : ck.why, val: act, disabled: !ck.ok };
  });
  pick(actLabel('useitem'), items, (it) => clickAction(it.val), '用物品都占一个动作位。');"""),

    # ── 6. 急救 ─────────────────────────────────────────────────────
    ("""  const bare = () => askTarget(pool, '急救 · 选目标', (tid) => run(() => E.perform('急救', { target: tid })));
  if (!kits.length) return bare();
  pick('急救 · 徒手还是用物品', [""",
     """  const bare = () => askTarget(pool, actLabel('firstaid') + ' · 选目标', (tid) => run(() => E.perform('firstaid', { target: tid })));
  if (!kits.length) return bare();
  pick(actLabel('firstaid') + ' · 徒手还是用物品', ["""),

    # ── 7. 制伏 / 选目标 / 治疗 ──────────────────────────────────────
    ("""  askTarget(ck.pool, '制伏 · 选目标', (tid) => {
    if (tools.length === 1) return run(() => E.perform('制伏', { target: tid, tool: tools[0] }));""",
     """  askTarget(ck.pool, actLabel('restrain') + ' · 选目标', (tid) => {
    if (tools.length === 1) return run(() => E.perform('restrain', { target: tid, tool: tools[0] }));"""),

    ("""    })), (it) => run(() => E.perform('制伏', { target: tid, tool: it.val })));""",
     """    })), (it) => run(() => E.perform('restrain', { target: tid, tool: it.val })));"""),

    ("""  askTarget(pool, `${name} · 选目标`,""",
     """  askTarget(pool, `${actLabel(name)} · 选目标`,"""),

    ("""      chooseTarget(c, pool, '治疗', (tid) => run(() => E.perform('治疗', { target: tid, kit: it.val })));""",
     """      chooseTarget(c, pool, 'treat', (tid) => run(() => E.perform('treat', { target: tid, kit: it.val })));"""),

    # ── 8. 恐吓 / 摄像 / 地区 / 炸楼 / 装备 / 采购 / 救援 / 破坏 / 自爆 ──
    ("""  pick('恐吓 · 喊多响', [""",
     """  pick(actLabel('intimidate') + ' · 喊多响', ["""),

    ("""  ], (it) => run(() => E.perform('恐吓', { heavy: it.val === 'heavy' })),""",
     """  ], (it) => run(() => E.perform('intimidate', { heavy: it.val === 'heavy' })),"""),

    ("""  const render = () => pick('设摄像 · 覆盖（本区 + 至多 2 个邻区）',""",
     """  const render = () => pick(actLabel('setcam') + ' · 覆盖（本区 + 至多 2 个邻区）',"""),

    ("""        b.onclick = () => { closeDlg(); run(() => E.perform('设摄像', { coverage: sel.slice(), center: c.dist })); };""",
     """        b.onclick = () => { closeDlg(); run(() => E.perform('setcam', { coverage: sel.slice(), center: c.dist })); };"""),

    ("""  pick(`${name} · 选一个地区`,""",
     """  pick(`${actLabel(name)} · 选一个地区`,"""),

    ("""  askBuildingTarget(pool.map(b => [c.dist, b]), '炸毁 · 点一栋楼',""",
     """  askBuildingTarget(pool.map(b => [c.dist, b]), actLabel('demolish') + ' · 点一栋楼',"""),

    ("""      run(() => E.perform('炸毁', { building: b }));""",
     """      run(() => E.perform('demolish', { building: b }));"""),

    ("""  pick('装备／卸下', items, (it) => run(() => E.perform('装备／卸下', Object.assign({ target: c.id }, it.val))));""",
     """  pick(actLabel('equip'), items, (it) => run(() => E.perform('equip', Object.assign({ target: c.id }, it.val))));"""),

    ("""  pick('采购 · 拿一件', st.map(x => ({""",
     """  pick(actLabel('buy') + ' · 拿一件', st.map(x => ({"""),

    ("""  })), (it) => run(() => E.perform('采购', it.val)));""",
     """  })), (it) => run(() => E.perform('buy', it.val)));"""),

    ("""  pick('救援', items, () => run(() => E.perform('救援', {})));""",
     """  pick(actLabel('rescue'), items, () => run(() => E.perform('rescue', {})));"""),

    ("""  pick('破坏哪一处监控中心', cams.map(ca => ({""",
     """  pick(actLabel('sabotage') + ' · 破坏哪一处监控中心', cams.map(ca => ({"""),

    ("""  })), (it) => run(() => E.perform('破坏', { cam: it.val })));""",
     """  })), (it) => run(() => E.perform('sabotage', { cam: it.val })));"""),

    ("""  dlg('引爆炸药', `""",
     """  dlg(actLabel('selfdestruct'), `"""),

    ("""    { label: '引爆', cls: 'warn', fn: () => { closeDlg(); run(() => E.perform('自爆', {})); } }]);""",
     """    { label: '引爆', cls: 'warn', fn: () => { closeDlg(); run(() => E.perform('selfdestruct', {})); } }]);"""),

    # ── 9. 附赠动作 ─────────────────────────────────────────────────
    ("""  if (id === 'aid') return chooseTarget(c, S().chars.filter(x => x.dist === c.dist && x.st.down), '急救', (tid) => run(() => E.bonus('aid', { target: tid })));""",
     """  if (id === 'aid') return chooseTarget(c, S().chars.filter(x => x.dist === c.dist && x.st.down), 'firstaid', (tid) => run(() => E.bonus('aid', { target: tid })));"""),

    ("""    pick('搜查后追击', pool.map(t => ({ t: nmTxt(t), s: `攻击 或 制伏 ${hpWithArmor(t)} 生命`, val: t.id })),""",
     """    pick('搜查后追击', pool.map(t => ({ t: nmTxt(t), s: `${actLabel('attack')} 或 ${actLabel('restrain')} ${hpWithArmor(t)} 生命`, val: t.id })),"""),

    ("""          { t: '攻击', s: '下一步选武器', val: 'attack' },
          { t: '制伏', s: tie ? '用你手上的束具' : '需要手铐或绳索', val: 'restraint', disabled: !tie },""",
     """          { t: actLabel('attack'), s: '下一步选武器', val: 'attack' },
          { t: actLabel('restrain'), s: tie ? '用你手上的束具' : '需要手铐或绳索', val: 'restraint', disabled: !tie },"""),

    ("""          const ck = E.check(c, '攻击');
          pick('用什么打', (ck.opts || []).map((o, i) => ({""",
     """          const ck = E.check(c, 'attack');
          pick('用什么打', (ck.opts || []).map((o, i) => ({"""),
]


def main():
    s = open(UI, encoding='utf-8').read()
    miss = []
    for a, b in R:
        if s.count(a) == 0:
            miss.append(a.strip().split('\n')[0][:60])
            continue
        assert s.count(a) == 1, '出现多次：' + a[:60]
        s = s.replace(a, b)
    open(UI, 'w', encoding='utf-8', newline='\n').write(s)
    print(f'替换 {len(R) - len(miss)} / {len(R)} 段')
    for m in miss:
        print('  未匹配：', m)


if __name__ == '__main__':
    main()
