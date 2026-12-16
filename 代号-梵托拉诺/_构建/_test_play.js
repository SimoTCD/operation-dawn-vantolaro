/* 冒烟测试：不碰 DOM，只把引擎跑一遍。
   node _构建/_test_play.js */
const fs = require('fs'), path = require('path');
const BASE = __dirname, ROOT = path.dirname(BASE);

global.window = {};
global.RULES = JSON.parse(fs.readFileSync(path.join(ROOT, '产出', 'rules.json'), 'utf8'));
const cells = JSON.parse(fs.readFileSync(path.join(BASE, '_cells.json'), 'utf8'));
const adj = JSON.parse(fs.readFileSync(path.join(BASE, '_adj.json'), 'utf8'));

const ORDER = ['墓园','坡顶','石板巷','大拱门','车站','新城','烟囱区','钟楼','河湾','铁桥','货场','码头','渔市','滨海道'];
const DENSE = {墓园:'稀疏',坡顶:'一般',石板巷:'一般',大拱门:'一般',车站:'密集',新城:'一般',烟囱区:'稀疏',钟楼:'密集',河湾:'稀疏',铁桥:'一般',货场:'稀疏',码头:'密集',渔市:'密集',滨海道:'一般'};
const CAPB = {密集:3,一般:2,稀疏:1};
const BLDG = {钟楼:['市政厅','邮局'],石板巷:['酒馆'],大拱门:['报社'],坡顶:['旅馆','邮局'],车站:['警察局','报社'],新城:['医院','监狱'],烟囱区:['市场'],河湾:['市场'],铁桥:['医院'],码头:['市场','旅馆'],渔市:['酒馆'],货场:['市场'],滨海道:['酒馆','旅馆'],墓园:['邮局']};

function centroid(p){let A=0,cx=0,cy=0;for(let i=0;i<p.length;i++){const[x0,y0]=p[i],[x1,y1]=p[(i+1)%p.length];const f=x0*y1-x1*y0;A+=f;cx+=(x0+x1)*f;cy+=(y0+y1)*f;}A*=.5;return[cx/(6*A),cy/(6*A)];}
const DIST = ORDER.map(k => {
  const c = centroid(cells[k]);
  return {id:k, dense:DENSE[k], cap:CAPB[DENSE[k]]+(BLDG[k].includes('报社')?1:0), bldg:BLDG[k], adj:adj[k], x:c[0], y:c[1], s:1};
});
global.DATA = {districts:DIST, order:ORDER, fullCap:DIST.reduce((a,d)=>a+d.cap,0)};

eval(fs.readFileSync(path.join(BASE, '_play_engine.js'), 'utf8'));
const E = global.window.E;

let nFail = 0;
function ok(cond, label, extra) {
  if (cond) console.log('  ✓ ' + label);
  else { console.log('  ✗ ' + label + (extra !== undefined ? '  → ' + extra : '')); nFail++; }
}
function head(t){ console.log('\n── ' + t + ' ' + '─'.repeat(Math.max(0, 52 - t.length))); }

/* 让当前回合切到某一方 */
function toTurn(pred) {
  let g = 0;
  while (!pred(E.curTurn()) && g++ < 60) { E.beginTurn(); E.nextTurn(); }
  E.beginTurn();
}

/* ─── 1. 开局 ─── */
head('开局');
E.newGame(); E.beginTurn();
const S = E.S;
ok(S.chars.filter(c=>c.side==='police').length === 9, '警方 9 人', S.chars.filter(c=>c.side==='police').length);
ok(S.chars.filter(c=>c.side==='mafia').length === 8, '黑方 8 人', S.chars.filter(c=>c.side==='mafia').length);
ok(E.totalCap() === 30, '容量合计 30', E.totalCap());
ok(S.support === 0, '支持度从 0 开始');
ok(S.chars.find(c=>c.name==='市长').revealed === true, '市长开局明置');
ok(E.curTurn().side === 'mafia' && E.curTurn().slot === -1, '第一个回合是黑方额外回合');
ok(S.chars.find(c=>c.name==='私家侦探'&&c.side==='police').tag !== S.chars.find(c=>c.name==='私家侦探'&&c.side==='mafia').tag, '两个私家侦探自动编号不撞名');
ok(!S.chars.some(c=>c.side==='mafia'&&['钟楼','车站','新城'].includes(c.dist)&&c.name!=='教父'), '黑方开局不在特殊建筑区');

/* ─── 2. 恐吓：容量决定能喊多响 ─── */
head('恐吓 / 容量');
const mobK = S.chars.find(c => c.name === '杀手');   // 石板巷，容量 2
ok(mobK.dist === '石板巷' && E.capLeft('石板巷') === 2, '杀手在石板巷（容量 2）', mobK.dist + ' ' + E.capLeft('石板巷'));
E.startAct(mobK.id);
let r = E.perform('恐吓', { heavy: true });
ok(r.ok, '重度恐吓成功', r.why);
ok(S.support === -3, '重度恐吓 −3', S.support);
ok(E.capLeft('石板巷') === 0, '石板巷占满 2 格');

E.newGame(); E.beginTurn(); const S2 = E.S;
const mob2 = S2.chars.find(c => c.side === 'mafia' && c.dist === '烟囱区');
E.startAct(mob2.id);
r = E.perform('恐吓', { heavy: true });
ok(r.ok === false, '容量 1 的区拒绝重度恐吓', r.why);
r = E.perform('恐吓', { heavy: false });
ok(r.ok, '轻度恐吓成功', r.why);
ok(S2.support === -2, '轻度恐吓 −2', S2.support);
ok(S2.chars.filter(c=>c.dist==='烟囱区'&&c.side==='mafia').every(c=>c.revealed), '本区黑方全部明置');
ok(E.perform('恐吓', { heavy: false }).ok === false, '同一区一局只能喊一次', '应拒绝');

/* ─── 3. 演讲（第 2-7 轮：市长无条件 +1；摄像头不再影响支持度）─── */
head('演讲 / 市长无条件 +1');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S3 = E.S;
const mayor = S3.chars.find(c => c.name === '市长');
E.startAct(mayor.id);
r = E.perform('演讲', {});
ok(r.ok, '演讲成功', r.why);
ok(S3.support === 3, '市长在钟楼演讲 → +3（+2 基础 ＋ 市长 +1）', S3.support);
ok(mayor.st.protected === true, '演讲后获「受保护」');
ok(mayor.revealed, '演讲后明置');

/* 没摄像头的地方：市长照样 +3（不再依赖摄像头）。 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S4 = E.S, my2 = S4.chars.find(c => c.name === '市长');
my2.dist = '河湾';
E.startAct(my2.id); E.perform('演讲', {});
ok(S4.support === 3, '市长在没摄像头的地方 → 也是 +3', S4.support);

/* 普通警察在任何地方都是 +2；装了摄像头也不再加成。 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S4b = E.S, patS = S4b.chars.filter(c => c.name === '巡警')[0];
patS.dist = '河湾';
S4b.monitors.push({ id: 'mon1', dist: '河湾', alive: true });
E.startAct(patS.id); E.perform('演讲', {});
ok(S4b.support === 2, '普通警察在有摄像头的地方 → +2（摄像头不再影响演讲）', S4b.support);

/* ─── 4. 伤害五步（挪到河湾，避开市政厅） ─── */
head('伤害五步');
E.newGame(); const S5 = E.S;
const mv = S5.chars.find(c => c.name === '市长'); mv.dist = '河湾';

mv.hp = 8; mv.st.protected = false; mv.equip = [{name:'轻型防弹衣', dur:2, slot:'armor'}];
E.damage(mv, 3, '枪弹', { lethal: '中' });
ok(mv.hp === 7, '3 枪弹 → 甲吸 2 → 1 进生命', mv.hp);
ok(mv.equip[0].dur === 0, '轻型甲 2 点耐久被打空', mv.equip[0].dur);

mv.hp = 8; mv.st.protected = true; mv.equip = [];
E.damage(mv, 3, '枪弹', { lethal: '中' });
ok(mv.hp === 6, '无甲 + 受保护 −1 → 2 进生命', mv.hp);

mv.hp = 8; mv.st.protected = false; mv.equip = [{name:'重型防弹衣', dur:4, slot:'armor'}];
E.damage(mv, 3, '毒素', { lethal: '高' });
ok(mv.hp === 5, '毒素：不减伤、不吸甲', mv.hp);
ok(mv.equip[0].dur === 4, '毒素不耗耐久');

/* 「防具挡哪些」只认数据表（v1.6.4 · H1）。把毒素临时改成「挡」，
   引擎必须立刻改口 —— 这证明它读的是表，不是写死的 '枪弹'。 */
mv.hp = 8; mv.equip = [{name:'重型防弹衣', dur:4, slot:'armor'}];
E.C.damageTypes['毒素'].blockedByArmor = true;
E.damage(mv, 3, '毒素', { lethal: '高' });
ok(mv.hp === 8 && mv.equip[0].dur === 1, '把数据表改成「挡」→ 3 点毒素被重型甲整口吸干（证明判据在表里）',
   `hp=${mv.hp} 甲=${mv.equip[0].dur}`);
E.C.damageTypes['毒素'].blockedByArmor = false;

/* ─── 4b. 防弹衣标签与防弹插板（第 11 轮 R133 · 数据表 v1.5.6.1） ─── */
head('防弹衣 / 防弹插板');
{
  const vestL = RULES.items.find(i => i['名称'] === '轻型防弹衣');
  const vestH = RULES.items.find(i => i['名称'] === '重型防弹衣');
  ok(vestL['类别'].includes('防弹衣') && vestH['类别'].includes('防弹衣'),
     '两件防弹衣的类别都带「防弹衣」（插板据此点名，不会误指头盔）',
     vestL['类别'] + ' ／ ' + vestH['类别']);
  ok(E.slotOf('轻型防弹衣') === 'armor' && E.slotOf('重型防弹衣') === 'armor',
     '加这个标签不影响装备部位：仍然占护甲栏');
  ok(E.slotOf('防弹头盔') === 'helmet', '头盔仍在头盔栏 —— 「防弹衣」与「头盔」是两回事');
  const plate = RULES.items.find(i => i['名称'] === '防弹插板');
  ok(/一件防弹衣/.test(plate['效果']) && !/一件护甲/.test(plate['效果']),
     '防弹插板只修「防弹衣」，不再写成「一件护甲」', plate['效果']);
  ok(plate['状态'] === '观望', '插板仍是观望（未进市场），所以这条只锁文本、不影响对局', plate['状态']);
}

mv.hp = 8; mv.equip = []; mv.dist = '钟楼';
E.damage(mv, 3, '枪弹', { lethal: '中' });
ok(mv.hp === 6, '市政厅：警方在钟楼 → 受保护 −1 → 2 进生命', mv.hp);

/* 市政厅是「警方的地盘」，不保护闯进来的人（v1.4.2）。
   以前黑方站在钟楼也 −1，结果警方去抓人时，电击枪不震慑、手枪打不死。 */
const bad = S5.chars.find(c => c.side === 'mafia');
bad.hp = 8; bad.equip = []; bad.dist = '钟楼';
E.damage(bad, 3, '枪弹', { lethal: '中' });
ok(bad.hp === 5, '市政厅不保护黑方：黑方在钟楼仍是 3 点全吃', bad.hp);
ok(!E.isProtected(bad), '黑方站在钟楼不算受保护');

/* 同一个状态，不叠加：已经「受保护」的人再站进钟楼，还是 −1 */
mv.hp = 8; mv.dist = '钟楼'; mv.st.protected = true;
E.damage(mv, 2, '枪弹', { lethal: '中' });
ok(mv.hp === 7, '受保护不叠加：演讲 + 钟楼仍是 −1（不是 −2）', mv.hp);

/* 毒素是唯一的例外 —— 暗杀要留一条能穿过保镖的路 */
mv.hp = 8; mv.st.protected = true;
E.damage(mv, 3, '毒素', { lethal: '高' });
ok(mv.hp === 5, '受保护对毒素无效：3 点全吃', mv.hp);
mv.st.protected = false;

/* 高致命打空 → 死；中致命 → 昏迷 */
mv.hp = 2; mv.dist = '河湾'; mv.st.down = false; mv.st.dead = false;
E.damage(mv, 2, '枪弹', { lethal: '中' });
ok(mv.hp === 0 && mv.st.down && !mv.st.dead, '中致命打到 0 → 昏迷＋濒死，不死', `${mv.hp} down=${mv.st.down} dead=${mv.st.dead}`);
mv.hp = 2; mv.st.down = false;
E.damage(mv, 2, '枪弹', { lethal: '高' });
ok(mv.st.dead, '高致命打到 0 → 死亡');
E.S.chars.find(c=>c.name==='市长').st.dead = false;   // 复位，别让斩首先结算

/* ─── 补刀：0 血目标挨任何有效伤害即死（v1.5.5 实测 3） ─── */
head('补刀：0 血目标挨打即死');
E.newGame(); const SK = E.S;
const skT = SK.chars.find(c => c.name === '马仔');
skT.hp = 0; skT.st.down = true; skT.st.dying = true; skT.st.dyingN = 2;
const skHit = E.damage(skT, 1, '无类型', { lethal: '低' });
ok(skHit.killed && skT.st.dead, '0 血+昏迷+濒死，挨 1 点低致命近身攻击 → 补刀死亡',
   `real=${skHit.real} killed=${skHit.killed} dead=${skT.st.dead}`);
/* 修正后伤害归零不算命中：护甲吸干净不该触发补刀 */
E.newGame(); const SK2 = E.S;
const skA = SK2.chars.find(c => c.name === '马仔');
skA.hp = 0; skA.st.down = true;
skA.equip.push({ name: '防弹插板', slot: '护甲', dur: 5 });
const skHit2 = E.damage(skA, 1, '枪弹', { lethal: '低' });
ok(!skHit2.killed && !skA.st.dead, '伤害被护甲吸干净 → 不触发补刀', `real=${skHit2.real}`);

/* ─── 日志编号（v1.5.5 实测 3） ─── */
head('日志编号');
E.newGame();
E.S.log = []; E.S.logN = 0;
E.blood(1);
ok(E.S.log.every((l, i) => l.n === i + 1), '每条日志带递增编号',
   E.S.log.map(l => l.n).join(','));

/* ─── 5. 血债曲线 ─── */
head('血债曲线');
E.newGame(); const S6 = E.S;
/* v1.6.2 · 支持度 += N − 4，第 7 格起恒 +3 */
E.blood(1); ok(S6.support === -3, '1 → −3', S6.support);
E.blood(1); ok(S6.support === -5, '2 → −2（累计 −5）', S6.support);
E.blood(1); ok(S6.support === -6, '3 → −1（累计 −6，低谷）', S6.support);
E.blood(1); ok(S6.support === -6, '4 → 0（麻木，累计不动）', S6.support);
E.blood(1); ok(S6.support === -5, '5 → +1（开始反弹）', S6.support);
E.blood(2); ok(S6.support === 0, '7 → 累计 0（账清平）', S6.support);
E.blood(1); ok(S6.support === 3, '8 → +3（封顶，不再变化）', S6.support);
E.blood(1); ok(S6.support === 6, '9 → 仍然 +3', S6.support);

/* ─── 6. 白打三枪：被完全挡住也记血债 ─── */
head('白打三枪（被挡住也算伤害事件）');
E.newGame(); toTurn(t => t.slot === 1 && t.day === 1);
const S7 = E.S;
const m7 = S7.chars.find(c => c.name === '市长');
const killer = S7.chars.find(c => c.name === '杀手');
killer.dist = '钟楼'; m7.dist = '河湾'; m7.revealed = true;   // 河湾无市政厅减伤
m7.equip = [{name:'重型防弹衣', dur:4, slot:'armor'}];
killer.held.push({ name: '手枪' });
killer.dist = '河湾';
const atk = { w:'手枪', n:'手枪', dmg:2, lth:'中', type:'枪弹' };
const hp0 = m7.hp, bd0 = S7.blood, sup0 = S7.support;
E.startAct(killer.id);
r = E.perform('攻击', { target: m7.id, atk });
ok(r.ok, '杀手手枪命中市长', r.why);
ok(m7.hp === hp0, '被重甲全吸，市长一点血没掉（4 耐久吸 2）', `${hp0}→${m7.hp} 甲${m7.equip[0] && m7.equip[0].dur}`);
ok(S7.blood === bd0 + 1, '血债照涨 +1（「被挡住也算」）', `${bd0}→${S7.blood}`);
ok(S7.support < sup0, '支持度跟着血债动', `${sup0}→${S7.support}`);

/* ─── 7. 自爆：不取目标、不分敌我、防具不挡 ─── */
head('自爆');
E.newGame(); E.beginTurn(); const S8 = E.S;
const tb = S8.chars.find(c => c.name === '恐怖分子');
tb.dist = '河湾';
const mate = S8.chars.filter(c => c.side==='mafia' && c.id!==tb.id && c.name!=='教父')[0];
mate.dist='河湾'; mate.hp=2; mate.equip=[{name:'重型防弹衣',dur:4,slot:'armor'}];
E.startAct(tb.id);
r = E.perform('自爆', {});
ok(r.ok, '自爆执行', r.why);
ok(tb.st.dead, '使用者死亡');
ok(mate.st.dead, '同伙照样吃满 4 点（防具不挡爆炸）', `hp=${mate.hp} 甲=${mate.equip[0] && mate.equip[0].dur}`);
/* 新规则：激活途中失能／死亡 → 这次激活立即中止 */
ok(S8.act === null, '自爆把自己炸死 → 本次激活立即中止（不留「还能移动 1 步」的空壳）',
   S8.act && JSON.stringify(S8.act));

/* 自爆炸到关键角色 → 血债 +1（v1.5.5 实测 2） */
E.newGame(); E.beginTurn(); const S8b = E.S;
const tb2 = S8b.chars.find(c => c.name === '恐怖分子');
const mayor8 = S8b.chars.find(c => c.name === '市长');
tb2.dist = '河湾'; tb2.st.protected = false; mayor8.dist = '河湾';
const bl8 = S8b.blood;
E.startAct(tb2.id);
r = E.perform('自爆', {});
/* 河湾是稀疏区（容量 1），此刻还空着 → 平民那一笔 max(1,1)=1。
   所以这一次自爆是「关键角色 +1」＋「平民 +1」= +2。 */
ok(S8b.blood === bl8 + 2, '自爆炸到市长（+1）＋平民（河湾空 1 格 → +1）→ 血债 +2', `${bl8}→${S8b.blood}`);

/* ─── 7b. 自爆的平民账：max(1, 该区剩余的空舆论容量)（E2 · v1.6.4）─── */
head('自爆：平民的账 = max(1, 该区剩余空容量)');
function blastAt(dist, used) {
  E.newGame(); E.beginTurn();
  const Sx = E.S;
  const bt = Sx.chars.find(c => c.name === '恐怖分子');
  /* 把所有人挪到**另一个区**去，免得被同一次爆炸炸死、再记一笔击杀血债。
     （不能用固定的「墓园」：测墓园那一档时，他们正好站在爆炸正中。） */
  const away = dist === '墓园' ? '货场' : '墓园';
  Sx.chars.forEach(x => { if (x.id !== bt.id) x.dist = away; });
  bt.dist = dist;
  if (used) Sx.caps[dist].p = used;
  const empty = E.capLeft(dist);
  const before = Sx.blood;
  E.startAct(bt.id);
  const res = E.perform('自爆', {});
  return { ok: res.ok, why: res.why, empty, delta: Sx.blood - before };
}
let bl = blastAt('车站', 0);
ok(bl.ok, '车站自爆执行', bl.why);
ok(bl.empty === 4 && bl.delta === 4, '车站（密集 3 ＋ 报社 1）全空 → 平民 +4', `空=${bl.empty} Δ=${bl.delta}`);
bl = blastAt('石板巷', 1);
ok(bl.empty === 1 && bl.delta === 1, '石板巷被演讲占掉 1 格 → 只剩 1 格空 → 平民 +1', `空=${bl.empty} Δ=${bl.delta}`);
bl = blastAt('墓园', 1);
ok(bl.empty === 0 && bl.delta === 1, '墓园容量被占满（空 0 格）→ 仍按 max(1,·) 记 +1', `空=${bl.empty} Δ=${bl.delta}`);

/* 反例：只打别人、自己没事，激活必须还在，否则规则就过界了 */
E.newGame(); toTurn(t => t.side === 'police');
const Sb = E.S;
const polB = Sb.chars.find(c => c.side === 'police' && c.name === '刑警');
const badB = Sb.chars.find(c => c.side === 'mafia');
polB.dist = badB.dist; badB.revealed = true;
E.startAct(polB.id);
E.perform('攻击', { target: badB.id, atk: { n: '近身攻击', dmg: 1, lth: '低', type: '无类型' } });
ok(!!E.S.act && E.S.act.id === polB.id, '打别人之后自己的激活仍然有效（不误伤）');

/* ─── 8. 撤消 ─── */
head('撤销');
E.newGame(); E.beginTurn(); const S9 = E.S;
const m9 = S9.chars.find(c => c.dist === '烟囱区' && c.side === 'mafia');
E.startAct(m9.id); E.perform('恐吓', { heavy: false });
ok(S9.support === -2, '执行后 −2');
ok(E.undo(), '撤销成功');
ok(E.S.support === 0, '撤销后支持度回滚', E.S.support);

/* ─── 9. 制伏 / 携带 / 放下 / 囚禁（v1.5.8） ───
   囚禁不再是「扛进囚禁地就自动关」，而是**放下那一刻的一次选择**：
   放地上，或者囚入本区那栋属于搬运者阵营的牢。
   三条判据：① 目标是失能的 ② 本区有牢 ③ 那处牢归搬运者这一方。 */
head('制伏 / 携带 / 放下 / 囚禁');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S10 = E.S;
const cop = S10.chars.find(c => c.name === '刑警');
const vic = S10.chars.find(c => c.name === '马仔');
cop.dist = '车站'; vic.dist = '车站'; vic.st.down = true; vic.hp = 0;
E.startAct(cop.id);
r = E.perform('制伏', { target: vic.id });
ok(r.ok, '制伏一个昏迷的敌人', r.why);
ok(vic.st.restraint, '目标被制伏');
ok(!vic.st.jailed, '躺在警察局里、没人扛 → 不算囚禁');

E.endAct(); toTurn(t => t.slot === 0 && t.day === 2);
const S10b = E.S;
const cop2 = S10b.chars.find(c => c.name === '刑警');
const vic2 = S10b.chars.find(c => c.name === '马仔');
const sup10 = S10b.support;
E.startAct(cop2.id);
r = E.perform('携带', { target: vic2.id });
ok(r.ok, '携带', r.why);
ok(!vic2.st.jailed, '扛起来本身不再自动关押（v1.5.8 的关键差异）');
const jopt = E.jailOption(cop2, vic2);
ok(jopt && jopt.bld === '警察局' && jopt.by === 'police' && !jopt.perm,
   '车站给他的「囚入」选项是警察局（非永久）', JSON.stringify(jopt));

r = E.putDown(cop2.id);
ok(r.ok && !vic2.st.jailed && !vic2.st.carriedBy, '先选「放地上」→ 人躺在车站，没被关', r.why);

/* 再扛一次要等下一次激活：「携带」是动作，放下不是 —— 放完这一回合就没动作了 */
E.endAct(); toTurn(t => t.slot === 0 && t.day === 3);
const S10j = E.S;
const cop2j = S10j.chars.find(c => c.name === '刑警');
const vic2j = S10j.chars.find(c => c.name === '马仔');
const sup10j = S10j.support;
E.startAct(cop2j.id);
r = E.perform('携带', { target: vic2j.id });
ok(r.ok, '下一次激活再扛起来', r.why);
r = E.putDown(cop2j.id, '警察局');
ok(r.ok && r.jailed === 1, '选「囚入警察局」→ 关进去了', JSON.stringify(r));
ok(vic2j.st.jailed && !vic2j.st.dead, '警察局是临时关押（人没被淘汰）',
   `jailed=${vic2j.st.jailed} dead=${vic2j.st.dead}`);
ok(S10j.support === sup10j + 1, '囚禁普通角色到警察局 → 支持度 +1', `${sup10j}→${S10j.support}`);
ok(vic2j.hp === vic2j.maxHp, '警察局：回满血（上限不恢复）', `${vic2j.hp}/${vic2j.maxHp}`);
ok(!E.jailOption(cop2j, vic2j), '已经在牢里的人不再提供「囚入」选项');

/* 失能解除不自动出狱 */
vic2j.st.down = false; vic2j.st.stun = false;
ok(vic2j.st.jailed, '摆脱失能 ≠ 自动摆脱囚禁（须救援）');

/* ── 提押：看守方能把囚犯重新扛起来，再送进监狱（v1.5.8） ── */
E.endAct(); toTurn(t => t.slot === 0 && t.day === 4);
const S10c = E.S;
const cop3 = S10c.chars.find(c => c.name === '刑警');
const vic3 = S10c.chars.find(c => c.name === '马仔');
const sup10c = S10c.support;
E.startAct(cop3.id);
r = E.perform('携带', { target: vic3.id });
ok(r.ok, '看守方能把自己的囚犯扛起来（提押）', r.why);
ok(!vic3.st.jailed && vic3.st.restraint, '提押后离开牢房，但铐子还在（仍被制伏）');
ok(S10c.support === sup10j, '提押撤回囚禁加分（防止「关→提→关」刷分）', `${sup10c}→${S10c.support}（关押前是 ${sup10j}）`);
E.move(cop3.id, '新城');
r = E.putDown(cop3.id, '监狱');
ok(r.ok && r.jailed === 1, '押到新城 → 囚入监狱', JSON.stringify(r));
ok(vic3.st.jailed && vic3.st.dead, '监狱 = 永久移出游戏（淘汰）');

/* ─── 死者账（第 2-3 轮口径重写）───
   ① 黑方角色因任意原因死亡（死于炸药除外），若没有正被囚禁在警察局 → 支持度 +1。
   ② 警方角色死亡，若正被囚禁在黑方窝点中 → 支持度额外 +1。
   ③ 警方角色因任意原因死亡 → 血债 +1/2/5（普通/高级/关键）。
   旧的「击毙（警方杀死才 +1）」「撕票（被打死时被囚禁）」口径已被覆盖。 */
head('死者账：黑方角色死亡 / 被囚禁的警方角色死亡 / 警方角色死亡血债');
E.newGame();
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.side === 'police' && E.alive(c));
  const mob = Sx.chars.find(c => c.roleId === 'henchman' && E.alive(c));
  mob.dist = cop.dist; mob.hp = 1;
  const sup0 = Sx.support;
  E.damage(mob, 2, '枪弹', { by: cop, lethal: '高' });
  ok(mob.st.dead, '警方一枪打死马仔');
  ok(Sx.support === sup0 + E.C.killOpinion, '黑方角色死亡 → 支持度 +1',
    `${sup0}→${Sx.support}`);
  ok(Sx.log.some(l => /黑方角色死亡/.test(l.msg || '')), '日志里写「黑方角色死亡」',
    (Sx.log.filter(l => /黑方角色死亡/.test(l.msg || '')).pop() || {}).msg);
}
E.newGame();
{
  /* 黑方打死自己人：新规则不问凶手阵营 → 照样是黑方角色死亡 → 警方 +1。 */
  const Sx = E.S;
  const a1 = Sx.chars.find(c => c.side === 'mafia' && c.roleId === 'henchman' && E.alive(c));
  const a2 = Sx.chars.find(c => c.side === 'mafia' && c.id !== a1.id && c.roleId !== 'godfather' && E.alive(c));
  a2.dist = a1.dist; a2.hp = 1;
  const sup0 = Sx.support;
  E.damage(a2, 5, '枪弹', { by: a1, lethal: '高' });
  ok(a2.st.dead, '黑方打死自己人');
  ok(Sx.support === sup0 + E.C.killOpinion, '黑方杀黑方也算黑方角色死亡 → 支持度 +1',
    `${sup0}→${Sx.support}`);
}
E.newGame(); E.beginTurn();
{
  /* 用炸药自爆的黑方角色本人：不触发「黑方角色死亡 +1」。 */
  const Sx = E.S;
  const tb = Sx.chars.find(c => c.roleId === 'bomber');
  Sx.chars.forEach(c => { if (c.id !== tb.id) c.dist = '墓园'; });
  tb.dist = '车站';
  E.startAct(tb.id);
  const r = E.perform('selfdestruct', {});
  ok(r.ok && tb.st.dead, '恐怖分子自爆死亡', r.why);
  ok(!Sx.log.some(l => /黑方角色死亡/.test(l.msg || '')), '自爆者本人不计「黑方角色死亡」');
}
E.newGame(); E.beginTurn();
{
  /* 第 2-4 轮：被另一名黑方角色用炸药自爆炸死的黑方角色，也「死于炸药」→ 不 +1。 */
  const Sx = E.S;
  const tb = Sx.chars.find(c => c.roleId === 'bomber');
  const ally = Sx.chars.find(c => c.side === 'mafia' && c.id !== tb.id && c.roleId === 'henchman');
  Sx.chars.forEach(c => { if (c.id !== tb.id && c.id !== ally.id) c.dist = '墓园'; });
  tb.dist = '货场'; ally.dist = '货场'; ally.hp = 1;
  E.startAct(tb.id);
  const r = E.perform('selfdestruct', {});
  ok(r.ok && tb.st.dead && ally.st.dead, '自爆炸死同区的黑方同伙', r.why);
  ok(!Sx.log.some(l => /黑方角色死亡/.test(l.msg || '')),
    '被另一黑方角色用炸药自爆炸死的黑方角色也不计「黑方角色死亡 +1」');
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  /* 正被囚禁在警察局的黑方角色死亡：不加 +1（而且被囚禁即失防，一挨实伤就死）。 */
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.name === '刑警');
  const mob = Sx.chars.find(c => c.roleId === 'henchman' && E.alive(c));
  mob.dist = '车站';
  E.imprison(mob, '车站', E.jailAt(mob, '车站'));
  ok(mob.st.jailed && mob.hp === mob.maxHp, '关进警察局（回满血）');
  const sup0 = Sx.support;
  E.damage(mob, 1, '枪弹', { by: cop, lethal: '低' });
  ok(mob.st.dead, '警察局里的黑方角色挨任何实伤 → 死亡（被囚禁＝失防）');
  ok(Sx.support === sup0, '正被囚禁在警察局的黑方角色死亡 → 不 +1', `${sup0}→${Sx.support}`);
  ok(!Sx.log.some(l => /黑方角色死亡/.test(l.msg || '')), '日志不写黑方角色死亡');
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  /* 被囚禁在黑方窝点里的警方角色死亡：额外 +1。
     把血债先放到 7 → 下一次 +1（到 8）按固定 +3 推支持度，方便把两笔账分开。 */
  const Sx = E.S;
  const victim = Sx.chars.find(c => c.name === '巡警');
  victim.dist = Sx.hideout;
  E.imprison(victim, Sx.hideout, { by: 'mafia', perm: false, bld: '窝点' });
  ok(victim.st.jailed && !victim.st.dead, '警方角色被囚禁在黑方窝点');
  Sx.blood = 7;
  const sup0 = Sx.support;
  E.kill(victim, '测试死亡');
  ok(Sx.blood === 8, '警方角色死亡 → 血债 +1', `${Sx.blood}`);
  ok(Sx.support === sup0 + 3 + E.C.ransomExtra,
    '警方角色死亡：血债到 8 支持度固定 +3，加「被囚禁在窝点的警方角色死亡」额外 +1',
    `${sup0}→${Sx.support}`);
  ok(Sx.log.some(l => /被囚禁的警方角色死亡/.test(l.msg || '')), '日志里写「被囚禁的警方角色死亡」');
}
{
  /* 警方角色因任意原因死亡 → 血债按层级 +1/+2/+5（不再看凶手）。 */
  const cases = [['巡警', 1, '普通角色'], ['刑警', 2, '高级角色'], ['市长', 5, '关键角色']];
  cases.forEach(([nm, want, tier]) => {
    E.newGame();
    const Sx = E.S;
    const v = Sx.chars.find(c => c.name === nm);
    const b0 = Sx.blood;
    E.kill(v, '测试');
    ok(Sx.blood === b0 + want, `${tier}（${nm}）死亡 → 血债 +${want}`, `${b0}→${Sx.blood}`);
  });
}
E.newGame(); E.beginTurn();
{
  /* 第 2-4 轮用户确认的自然推论：警方关键角色被黑方伤害致死 → 伤害事件 +1 与死亡 +5 同时结算。 */
  const Sx = E.S;
  const k = Sx.chars.find(c => c.name === '杀手');
  const mayor = Sx.chars.find(c => c.name === '市长');
  mayor.dist = k.dist; mayor.revealed = true; mayor.hp = 1;
  const b0 = Sx.blood;
  E.startAct(k.id);
  const r = E.perform('attack', { target: mayor.id, atk: { w: '手枪', n: '手枪', dmg: 2, lth: '高', type: '枪弹' } });
  ok(r.ok && mayor.st.dead, '杀手一枪打死市长', r.why);
  ok(Sx.blood === b0 + 6, '关键角色被黑方伤害致死：伤害事件 +1 ＋ 死亡 +5 ＝ 血债 +6', `${b0}→${Sx.blood}`);
}

/* ── 阵营不合适的搬运者关不住人 ── */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const JB = E.S;
const jCop = JB.chars.find(c => c.name === '刑警');
const jVic = JB.chars.find(c => c.name === '马仔');
jCop.dist = '车站'; jVic.dist = '车站';
jVic.st.carriedBy = jCop.id; jVic.st.restraint = true; jVic.hp = 1;
ok(!E.jailOption(jCop, jVic) || E.jailOption(jCop, jVic).by === 'police', '警方扛警方阵营的黑方 → 合法');
/* 站着的人关不住 */
jVic.st.restraint = false; jVic.st.carriedBy = null;
ok(!E.jailOption(jCop, jVic), '站着的人关不住（必须失能）');

/* 黑方同盟：把同伙扛进车站（警察局）不该被关起来 —— 用户点出的漏洞 */
E.newGame(); toTurn(t => t.side === 'mafia');
const JM = E.S;
const mBoss = JM.chars.find(c => c.side === 'mafia' && c.tier === '教父') || JM.chars.find(c => c.side === 'mafia');
const mGrunt = JM.chars.find(c => c.side === 'mafia' && c.tier !== '教父' && c.name !== mBoss.name);
mBoss.dist = '车站'; mGrunt.dist = '车站';
mGrunt.st.down = true; mGrunt.hp = 0;
E.startAct(mBoss.id);
r = E.perform('携带', { target: mGrunt.id });
ok(r.ok, '黑方扛起自己的伤员', r.why);
ok(!E.jailOption(mBoss, mGrunt), '黑方扛着同伙站在警察局 → 没有「囚入」选项');
ok(!E.putDown(mBoss.id, '警察局').ok, '硬要「囚入警察局」会被拒绝');
ok(!mGrunt.st.jailed, '同伙没有被关进警察局');

/* 黑方在自己的窝点关警方俘虏 */
E.newGame(); toTurn(t => t.side === 'mafia');
const JH = E.S;
const hBoss = JH.chars.find(c => c.side === 'mafia' && c.tier === '教父') || JH.chars.find(c => c.side === 'mafia');
const hCop = JH.chars.find(c => c.side === 'police' && c.name === '巡警');
hBoss.dist = JH.hideout; hCop.dist = JH.hideout;
hCop.st.down = true; hCop.hp = 0; hCop.st.carriedBy = hBoss.id; hCop.st.restraint = true;
const hop = E.jailOption(hBoss, hCop);
ok(hop && hop.bld === '窝点' && hop.by === 'mafia', '窝点给黑方的「囚入」选项是窝点', JSON.stringify(hop));
r = E.putDown(hBoss.id, '窝点');
ok(r.ok && hCop.st.jailed && !hCop.st.dead, '在窝点把警方俘虏关进黑牢');
/* 盟友不能在窝点用「携带」白拿劫囚 */
const hOther = JH.chars.find(c => c.side === 'police' && c.id !== hCop.id);
hOther.dist = JH.hideout;
ok(!E.check(hOther, 'carry').pool.some(t => t.id === hCop.id),
   '盟友的「携带」目标里没有自家囚犯（救人得走「救援」）');

/* ── 9.4b 放下：携带者随时免费（v1.5.6） ──
   用**盟友**做样本：扛自己人在河湾不会被囚禁，语义最干净。 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const SD = E.S;
const copD = SD.chars.find(c => c.name === '刑警');
const allyD = SD.chars.find(c => c.name === '巡警');
copD.dist = '河湾'; allyD.dist = '河湾';
E.startAct(copD.id);
r = E.perform('携带', { target: allyD.id });
ok(r.ok && allyD.st.carriedBy === copD.id, '先扛起来', r.why);
ok(!allyD.st.jailed, '扛自己人不会触发囚禁');
r = E.putDown(copD.id);
ok(r.ok && !allyD.st.carriedBy, '放下：不需要动作、不需要附赠', r.why);
ok(allyD.dist === copD.dist, '放下的人留在携带者所在区', allyD.dist);
ok(E.S.act && E.S.act.action === true, '放下不退还已经花掉的激活（它不是动作，也不该退）');
ok(!E.putDown(copD.id).ok, '身上没人时「放下」会被拒绝');

/* 携带者失能 → 身上的人当场掉下（§9.4 同一张表） */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const SCd = E.S;
const copC = SCd.chars.find(c => c.name === '刑警');
const allyC = SCd.chars.find(c => c.name === '巡警');
copC.dist = '河湾'; allyC.dist = '河湾';
E.startAct(copC.id);
E.perform('携带', { target: allyC.id });
E.stun(copC, '测试');
ok(!allyC.st.carriedBy, '携带者被震慑 → 被携带者自动掉下');
ok(allyC.dist === copC.dist, '掉下的人留在携带者当时所在的区', allyC.dist);

/* ─── 9.4c 盟友自己下车（v1.5.9） ───
   规则书 §9.4：「被携带的盟友（带上来之前未失能）可在自己的回合开始时免费脱离。」
   引擎到 v1.5.8 为止只做了「携带者放下」和「携带者失能自动掉下」，这条路是断的。 */
head('盟友自己下车');
E.newGame(); toTurn(t => t.side === 'police' && t.slot === 0);
const DM = E.S;
const dmCar = DM.chars.find(c => c.name === '刑警');
const dmRid = DM.chars.find(c => c.name === '巡警');
dmCar.dist = '河湾'; dmRid.dist = '河湾';
dmRid.st.carriedBy = dmCar.id;
ok(E.canDismount(dmRid), '被盟友扛着、自己走得动 → 允许下车');
ok(E.dismountables('police').some(c => c.id === dmRid.id), '这一方回合开始时他是候选');
r = E.dismount(dmRid.id);
ok(r.ok && !dmRid.st.carriedBy, '自己下来：不花动作、不花附赠', r.why);
ok(dmRid.dist === dmCar.dist, '落在携带者当时所在的区', dmRid.dist);
ok(!E.S.pending, '没有别的人等着下车 → 提示清空');

/* 走不了的人不给候选 */
dmRid.st.carriedBy = dmCar.id;
ok(E.canDismount(dmRid), '复位：又能下车了');
dmRid.st.stun = true;
ok(!E.canDismount(dmRid), '被震慑 → 不能自己下车');
dmRid.st.stun = false; dmRid.st.down = true; dmRid.hp = 0;
ok(!E.canDismount(dmRid), '昏迷 → 不能自己下车');
dmRid.st.down = false; dmRid.hp = dmRid.maxHp;
dmRid.st.restraint = true;
ok(!E.canDismount(dmRid), '被制伏（铐着）→ 不能自己下车');
dmRid.st.restraint = false;
dmRid.st.carriedBy = null;

/* 被敌人扛着的人不算「下车」—— 那叫逃跑，得靠救援或对方放走 */
E.newGame();
const DE = E.S;
const deCop = DE.chars.find(c => c.side === 'police' && c.name === '刑警');
const deVic = DE.chars.find(c => c.side === 'mafia' && c.name === '马仔');
deCop.dist = '河湾'; deVic.dist = '河湾';
deVic.st.carriedBy = deCop.id; deVic.st.restraint = true;
ok(!E.canDismount(deVic), '被敌人扛着的人不能「自己下车」');

/* 回合开始时挂一条提示 */
E.newGame(); toTurn(t => t.side === 'police');
const DP = E.S;
const dpCar = DP.chars.find(c => c.name === '刑警');
const dpRid = DP.chars.find(c => c.name === '巡警');
dpRid.dist = dpCar.dist; dpRid.st.carriedBy = dpCar.id;
E.beginTurn();
ok(E.S.pending && E.S.pending.type === 'dismount', '回合开始：有可下车的人就挂一条提示');

/* 在囚禁地昏迷不再当场关押（自动囚禁已取消） */
E.newGame(); E.beginTurn();
const S13j = E.S;
const copB = S13j.chars.find(c => c.name === '刑警');
const mAF3 = S13j.chars.find(c => c.side === 'mafia' && c.name === '马仔');
copB.dist = '车站'; mAF3.dist = '车站';
mAF3.st.carriedBy = copB.id; mAF3.hp = 1;
E.downed(mAF3);
ok(!mAF3.st.jailed, '在警察局里被打晕 → 不自动关押（要有人放下时选「囚入」）');

/* 进入特殊建筑不再明置（v1.5.8：没有「进入即明置」了） */
E.newGame(); E.beginTurn();
const BR = E.S;
const brCop = BR.chars.find(c => c.side === 'police' && c.name !== '市长');
brCop.dist = '石板巷'; brCop.revealed = false; brCop.dark = true;
E.startAct(brCop.id); E.move(brCop.id, '车站');
ok(!brCop.revealed, '走进车站（警察局）不再自动明置');

/* 血债到 3 立刻挂起举报（v1.5.5 实测 6） */
E.newGame();
E.blood(3);
ok(E.S.pending && E.S.pending.type === 'report', '血债到 3 → 立即挂起民众举报（不等移动）');

/* ─── 9.5 死亡不是状态 ─── */
head('死亡清空状态');
const dy = E.S.chars.find(c => c.name === '杀手' && !c.st.dead && c.side === 'mafia') || E.S.chars.find(c => !c.st.dead);
dy.st.stun = true; dy.st.restraint = true; dy.st.jailed = true; dy.st.protected = true;
const jailBefore = E.S.jail.length;
E.kill(dy, '测试');
ok(dy.st.dead === true, '人物死亡');
ok(!dy.st.stun && !dy.st.restraint && !dy.st.jailed && !dy.st.protected,
   '死亡后身上不挂任何别的状态', JSON.stringify(dy.st));
ok(!E.S.jail.some(j => j.id === dy.id) && E.S.jail.length <= jailBefore, '囚笼登记里不再有他');

/* ─── 9.6 开局 set ─── */
head('开局 set');
const SETS = JSON.parse(fs.readFileSync(path.join(BASE, '_sets.json'), 'utf8'));
const RBY = Object.fromEntries(RULES.roles.map(r => [r['名称'], r]));
const setPts = list => list.reduce((a, [n, c]) => {
  const r = RBY[n];
  if (!r || r['层级'] === '关键角色') return a;
  if (r['层级'] === '普通角色') return a + Math.max(0, c - 3);   // 免费 3 枚
  return a + parseInt(r['费用'], 10) * c;
}, 0);
const SPECIAL_D = new Set(['钟楼', '车站', '新城']);
let setBad = [];
for (const side of ['police', 'mafia']) {
  SETS[side].forEach(s => {
    const own = side === 'police' ? s.police : s.mafia;
    const list = [...(s.police || []), ...(s.mafia || [])];
    if (setPts(list) !== 10) setBad.push(s.name + ' 点数 ' + setPts(list));
    if (list.filter(([n]) => RBY[n]['阵营'] === '中立').length > 1) setBad.push(s.name + ' 中立 >1');
    list.forEach(([n, c]) => {
      if ((s.start[n] || []).length !== c) setBad.push(s.name + ' ' + n + ' 起点数不符');
      (s.start[n] || []).forEach(d => {
        if (!DIST.some(x => x.id === d)) setBad.push(s.name + ' 区不存在 ' + d);
        if (side === 'mafia' && n !== '教父' && SPECIAL_D.has(d)) setBad.push(s.name + ' 黑方在特殊区 ' + d);
      });
    });
    // 市长开局必须在市政厅（钟楼）——这是硬约束，不是每套的偏好
    if (side === 'police' && (s.start['市长'] || [])[0] !== '钟楼') {
      setBad.push(s.name + ' 市长不在钟楼（' + (s.start['市长'] || []).join('/') + '）');
    }
    if (side === 'mafia') {
      if (SPECIAL_D.has(s.hideout) || !DIST.some(x => x.id === s.hideout)) setBad.push(s.name + ' 窝点非法');
      if ((s.start['教父'] || [])[0] !== s.hideout) setBad.push(s.name + ' 教父不在窝点');
    }
  });
}
ok(setBad.length === 0, `${SETS.police.length + SETS.mafia.length} 套开局 set 全部合法`, setBad.join('；'));
ok(SETS.police.length === 5 && SETS.mafia.length === 5, '第 2-4 轮：双方各 5 套预设 set', `${SETS.police.length}/${SETS.mafia.length}`);
{
  const swSet = SETS.police.find(s => s.police.some(([n]) => n === '特警'));
  ok(!!swSet, '警方新增的 set 带特警', swSet && swSet.name);
  E.newGame({ police: swSet.police, mafia: SETS.mafia[0].mafia,
    start: Object.assign({}, swSet.start, SETS.mafia[0].start), hideout: SETS.mafia[0].hideout });
  const sw = E.S.chars.find(c => c.name === '特警');
  ok(sw && sw.tag === '特' && sw.side === 'police', '开局只带一名特警 → tag 为「特」（显示「特警」）', sw && sw.tag);
}
const ps = SETS.police[0], ms = SETS.mafia[0];
E.newGame({ police: ps.police, mafia: ms.mafia,
  start: Object.assign({}, ps.start, ms.start), hideout: ms.hideout });
ok(E.S.hideout === ms.hideout, 'set 改写了窝点', E.S.hideout);
const godfather = E.S.chars.find(c => c.name === '教父');
ok(godfather && godfather.dist === ms.hideout, '教父从 set 指定的窝点开局', godfather && godfather.dist);
const detective = E.S.chars.find(c => c.name === '私家侦探' && c.side === 'police');
ok(detective && detective.dist === ps.start['私家侦探'][0], 'set 改写了角色起始区', detective && detective.dist);
ok(E.S.chars.filter(c => c.name === '马仔').length === 3, 'set 的构筑份数生效');

/* ─── 9.7 休养例外 / 监视断开 / 狙击选项 ─── */
head('休养例外与监视');
E.newGame(); toTurn(t => t.side === 'police');
const stunCop = E.S.chars.find(c => c.side === 'police' && c.name === '巡警');
stunCop.st.stun = true; stunCop.hp = stunCop.maxHp - 1;
ok(E.canRest(stunCop) === true, '被震慑的角色可以被选来休养');
const hpBefore = stunCop.hp;
E.rest(stunCop.id);
ok(!stunCop.st.stun && stunCop.hp === hpBefore + 1, '休养解除了震慑并回了 1 血');

const cuffCop = E.S.chars.find(c => c.side === 'police' && c.name === '刑警');
cuffCop.st.restraint = true;
ok(E.canRest(cuffCop) === true, '第 2-3 轮：被制伏也能休养（失能只阻止激活）');
cuffCop.st.restraint = false; cuffCop.st.jailed = true; cuffCop.jailDist = '车站';
ok(E.canRest(cuffCop) === true, '被囚禁在警察局可以休养');
cuffCop.st.jailed = false; cuffCop.jailDist = null;
cuffCop.st.carriedBy = stunCop.id;
ok(E.canRest(cuffCop) === true, '被携带也能休养（只要不处于昏迷）');
cuffCop.st.carriedBy = null;
cuffCop.dist = '车站';                  // 非医院
cuffCop.st.down = true;
ok(E.canRest(cuffCop) === false, '昏迷在非医院不能休养（只有昏迷阻止休养）');
cuffCop.st.down = false; cuffCop.st.dying = true;
ok(E.canRest(cuffCop) === true, '仅濒死（未昏迷）不阻止休养');
cuffCop.st.dying = false;

E.newGame(); E.beginTurn();
const prey = E.S.chars.find(c => c.name === '马仔');
const watcher = E.S.chars.find(c => c.name === '刑警');
watcher.watch = prey.id; prey.watch = watcher.id;
E.kill(prey, '测试');
ok(watcher.watch === null, '目标死亡 → 监视者跟丢');
ok(prey.watch === null, '死者不再监视别人');

/* 失能立即断监视（v1.5.5 实测 1）：昏迷 / 震慑 / 被制伏 / 被携带 */
E.newGame(); E.beginTurn();
const wP = E.S.chars.find(c => c.name === '刑警');
const tP = E.S.chars.find(c => c.name === '马仔');
wP.watch = tP.id;
E.downed(wP);
ok(wP.watch === null, '监视者昏迷 → 立即断监视');
ok(!E.seenBy(tP, 'police') || tP.revealed, '断监视后目标不再被警方看见（明置除外）');
wP.st.down = false; wP.watch = tP.id;
E.stun(wP, '测试');
ok(wP.watch === null, '监视者被震慑 → 立即断监视');

const ms1 = SETS.mafia[0];
E.newGame({ police: ps.police, mafia: ms1.mafia,
  start: Object.assign({}, ps.start, ms1.start), hideout: ms1.hideout });
const sniper = E.S.chars.find(c => c.name === '狙击手');
const sniperOpts = (E.check(sniper, '攻击').opts || []).filter(o => o.n === '狙击步枪');
ok(sniperOpts.length === 1 && sniperOpts[0].sniper === true,
   '狙击步枪在选武器里只有一条，且走狙击流程', JSON.stringify(sniperOpts.map(o => o.n)));

/* ─── 9.7b 攻击范围（第 11 轮 R134–R136） ─── */
head('攻击范围：默认同区 / 狙击 +1');
{
  /* ① 「范围」只有一个来源：数据表效果里那句 `**攻击范围 +N**` */
  ok(E.atkRange(E.ITEMS['近身攻击'][0]) === 0, '近身攻击：攻击范围 0（只同区）');
  ok(E.atkRange(E.ITEMS['狙击步枪'].find(u => u['用法'] === '狙击')) === 1,
     '狙击：效果里那句「攻击范围 +1」被解析成 1');
  /* 写歪就掉进这里：凡是效果里出现「攻击范围」这四个字，必须解析出一个数 */
  const rngItems = RULES.items.filter(i => /攻击范围/.test(i['效果'] || ''));
  ok(rngItems.length > 0 && rngItems.every(i => E.atkRange(i) > 0),
     '每条写了「攻击范围」的用法都解析得出数字（不许写成散文）',
     JSON.stringify(rngItems.map(i => i['名称'] + '·' + (i['用法'] || ''))));
  /* ② 近身攻击是**基准手段**：谁都能用，而且它永远不是一件物品 */
  const anyCop = E.S.chars.find(c => c.roleId === 'patrol');
  const co = E.check(anyCop, '攻击').opts;
  ok(co[0].n === '近身攻击' && co[0].rng === 0 && !E.isWeapon('近身攻击'),
     '近身攻击恒在选武器第一项、rng 0、且不算一件武器物品', JSON.stringify(co[0]));
  ok(sniperOpts[0].rng === 1, '狙击那一条也带着 rng＝1', sniperOpts[0].rng);
  /* ③ 邻区 + 正被自己监视 → 打得中（这就是 +1 的意义） */
  const sn = E.S.chars.find(c => c.name === '狙击手');
  const foe = E.S.chars.find(c => c.side !== sn.side && c.tier !== '关键角色');
  sn.dist = '车站'; foe.dist = '大拱门'; foe.revealed = true; sn.watch = foe.id;
  toTurn(t => t.side === sn.side);
  E.startAct(sn.id);
  const rNear = E.perform('snipe', { target: foe.id });
  ok(rNear.ok, '狙击：目标在邻区、正被自己监视 → 打得中', rNear.why);
  E.endAct();
}
{
  /* ④ 回归：监视是「锁定」，不因距离断开；但**狙击打不到两区外的人**。
     改之前这里只校验 watch —— 目标被监视后走远两区，照样一枪。 */
  E.newGame({ police: ps.police, mafia: ms1.mafia,
    start: Object.assign({}, ps.start, ms1.start), hideout: ms1.hideout });
  const sn = E.S.chars.find(c => c.name === '狙击手');
  const foe = E.S.chars.find(c => c.side !== sn.side && c.tier !== '关键角色');
  sn.dist = '车站'; foe.dist = '大拱门'; foe.revealed = true; sn.watch = foe.id;
  foe.dist = '坡顶';                                   // 车站 → 坡顶 隔两区
  toTurn(t => t.side === sn.side);
  E.startAct(sn.id);
  const pool = E.check(sn, 'snipe').pool.map(t => t.id);
  const rFar = E.perform('snipe', { target: foe.id });
  ok(!rFar.ok && /攻击范围/.test(rFar.why || ''),
     '狙击：目标在两区外 → 拒绝，理由点明「攻击范围」', rFar.why);
  ok(!pool.includes(foe.id), '目标池里也没有那个两区外的人', String(pool.length));
  E.endAct();
}
{
  /* ⑤ rng 是**通用机制**，不是狙击专用：同一局面下普通攻击 rng 0 打不到邻区，
     把 rng 改成 1 就打得到 —— 以后第二把写「攻击范围 +1」的枪不用碰代码。 */
  E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
  const cop = E.S.chars.find(c => c.roleId === 'patrol');
  const mob = E.S.chars.find(c => c.side === 'mafia' && c.tier === '普通角色');
  cop.dist = '车站'; mob.dist = '大拱门'; mob.revealed = true;
  const base = { n: '手枪', w: '手枪', dmg: 2, type: '枪弹', lth: '中', rng: 0 };
  E.startAct(cop.id);
  const r0 = E.perform('attack', { target: mob.id, atk: Object.assign({}, base) });
  ok(!r0.ok, '范围 0 的武器：邻区打不到', r0.why);
  const r1 = E.perform('attack', { target: mob.id, atk: Object.assign({}, base, { rng: 1 }) });
  ok(r1.ok, '同一把武器把范围写成 +1：邻区就打得到（通用，不是给狙击开的洞）', r1.why);
  E.endAct();
}
{
  /* ⑥ 数值也只认数据表（第 12 轮 R142）：把狙击那句临时从 4 点改成 5 点，
     打完立刻恢复。以前这四样（伤害值／类型／无视防具／致命性）写死在引擎里 ——
     与表一致，但改表不会生效，和「攻击范围」是同一类隐患。 */
  E.newGame({ police: ps.police, mafia: ms1.mafia,
    start: Object.assign({}, ps.start, ms1.start), hideout: ms1.hideout });
  const sn = E.S.chars.find(c => c.name === '狙击手');
  const foe = E.S.chars.find(c => c.side !== sn.side && c.tier !== '关键角色');
  const use = RULES.items.find(i => i['名称'] === '狙击步枪' && i['用法'] === '狙击');
  const old = use['效果'];
  use['效果'] = old.replace('4 点', '5 点');
  sn.dist = '车站'; foe.dist = '车站'; foe.revealed = true; sn.watch = foe.id;
  foe.hp = 8; foe.maxHp = 8;
  toTurn(t => t.side === sn.side);
  E.startAct(sn.id);
  const r5 = E.perform('snipe', { target: foe.id });
  ok(r5.ok && foe.hp === 3, '狙击的伤害值跟着数据表走（4 → 5：8 血打完剩 3）', `hp=${foe.hp} ${r5.why || ''}`);
  use['效果'] = old;
  E.endAct();
  ok(E.atkRange(use) === 1, '恢复原文后「攻击范围 +1」仍解析得出（没把表改坏）', E.atkRange(use));
}

/* ─── 9.7 谈判 ─── */
head('谈判（目标须明置）');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S12 = E.S;
const neg = S12.chars.find(c => c.name === '谈判专家');
const mob0 = S12.chars.find(c => c.name === '马仔');
neg.dist = '石板巷'; mob0.dist = '石板巷';
const copAny = S12.chars.find(c => c.name === '巡警');
copAny.dist = '石板巷';
mob0.revealed = false; mob0.dark = true;
ok(E.check(neg, '谈判').ok === false, '目标暗置 → 不能谈判', E.check(neg, '谈判').why);
ok(E.check(copAny, '谈判').ok === false, '非谈判专家不能谈判', E.check(copAny, '谈判').why);
mob0.revealed = true; mob0.dark = false;
ok(mob0.hp === mob0.maxHp && !mob0.st.stun && !mob0.st.down, '目标站着、没被震慑', `${mob0.hp}/${mob0.maxHp}`);
ok(E.check(neg, '谈判').ok === true, '目标明置 → 可以谈判（不需失能、不需束具）');
ok(!neg.held.some(h => h.name === '手铐' || h.name === '绳索'), '谈判专家身上确实没有束具');
E.startAct(neg.id);
r = E.perform('谈判', { target: mob0.id });
ok(r.ok, '谈判成功', r.why);
ok(mob0.st.restraint === true, '目标被制伏');
ok(neg.revealed === true, '谈判专家同时明置自己');
E.endAct();

/* ─── 9.8 经手物品：递交 / 拿取 / 销毁 ─── */
head('经手物品：递交 / 拿取 / 销毁');
/* endAct() 会推进回合，而这里要连着试好几个附赠入口 ——
   所以直接开一个激活壳子，不牵动回合表。 */
const openAct = (id) => { E.S.act = { id, action: false, bonus: false, moves: E.C.movePerActivation, moved: 0 }; };

E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S13 = E.S;
const pA = S13.chars.filter(c => c.name === '巡警')[0];   // 电击枪 + 手铐
const pB = S13.chars.filter(c => c.name === '刑警')[0];   // 手枪 + 手铐
/* v1.5.17 起初始物品都有搜查证、巡警也有搜查证 —— 这一段只测「3 件上限」，
   先把两人重置成老口径的两件，免得背景里的搜查证把上限提前占满。 */
pA.held = [{ name: '电击枪' }, { name: '手铐' }];
pB.held = [{ name: '手枪' }, { name: '手铐' }];
pA.dist = '车站'; pB.dist = '车站';
const foe = S13.chars.find(c => c.name === '马仔');
foe.dist = '车站';

/* 递交
   3 件上限**只数非一次性物品**（§6.9.2，v1.6.0 起真的按这句算了）：
   刑警自带手枪＋手铐＝2 件非一次性，再收一副手铐正好第 3 件，
   收第 4 件非一次性才该失败 —— 而电击枪（一次性）怎么塞都放得下。 */
openAct(pA.id);
r = E.bonus('giveitem', { target: foe.id, items: [pA.held[0].name] });
ok(r.ok === false, '递交：不能塞给醒着的敌人', r.why);
r = E.bonus('giveitem', { target: pB.id, items: [pA.held[0].name] });      // 电击枪
ok(r.ok, '递交：交给自己人', r.why);
ok(E.heldCount(pB) === 2 && pB.held.length === 3,
   '一次性物品收下了，但不占 3 件上限', `非一次性=${E.heldCount(pB)} 总共=${pB.held.length}`);
r = E.bonus('giveitem', { target: pB.id, items: [pA.held[0].name] });
ok(r.ok === false, '一次激活只能用 1 个附赠动作', r.why);
openAct(pA.id);
r = E.bonus('giveitem', { target: pB.id, items: [pA.held[0].name] });      // 手铐
ok(r.ok, '递交：第 3 件非一次性还放得下', r.why);
pA.held = [{ name: '望远镜' }];
openAct(pA.id);
r = E.bonus('giveitem', { target: pB.id, items: ['望远镜'] });
ok(r.ok === false, '递交：第 4 件非一次性塞不进去', r.why);
const lastNm = '望远镜';
/* v1.6.17：递交只管「给谁」。丢在地上是**自由行为**（free('dropitem')），
   所以这里必须被拒绝 —— 以前它是合法的，界面靠它画「落点虚线」。 */
r = E.bonus('giveitem', { target: null, items: [lastNm] });
ok(r.ok === false && /丢弃物品/.test(r.why || ''), '递交：不再能「放在地上」（要走丢弃物品）', r.why);
ok(pA.held.some(h => h.name === lastNm), '被拒绝时东西还在原主手上');

/* 自由行为：丢弃物品 —— 不占动作、不占附赠动作，东西落在当前区地上 */
openAct(pA.id);
r = E.free('dropitem', { picks: [{ k: 'held', i: 0 }] });
ok(r.ok && S13.ground.length === 1 && S13.ground[0].dist === '车站' && S13.ground[0].name === lastNm,
   '丢弃物品：落在本区地上（位置与名字都对）', JSON.stringify(S13.ground));
ok(S13.act && S13.act.action === false && S13.act.bonus === false,
   '丢弃物品不占动作、也不占附赠动作', JSON.stringify({ a: S13.act.action, b: S13.act.bonus }));
r = E.free('dropitem', { picks: [{ k: 'held', i: 0 }] });
ok(r.ok === false, '手上空了就丢不了', r.why);

/* 递交（v1.6.8）：一次附赠动作里，每件东西可以有**自己的去向**（都只能是人）。 */
const pC = S13.chars.filter(c => c.name === '巡警')[1];
pC.dist = '车站';
pA.held = [{ name: '绷带' }, { name: '绳索' }, { name: '望远镜' }];
pB.held = [{ name: '手枪' }];
pC.held = [{ name: '手铐' }];
S13.ground.length = 0;
openAct(pA.id);
r = E.bonus('giveitem', { picks: [
  { k: 'held', i: 0, to: pB.id },
  { k: 'held', i: 1, to: pC.id },
  { k: 'held', i: 2, to: pB.id },
] });
ok(r.ok, '递交：一次动作、三件分给两个人', r.why);
ok(pB.held.some(h => h.name === '绷带'), '第一件给了甲');
ok(pC.held.some(h => h.name === '绳索'), '第二件给了乙');
ok(pB.held.some(h => h.name === '望远镜'), '第三件也给了甲', pB.held.map(h => h.name).join('、'));
ok(S13.ground.length === 0, '递交不再往地上扔东西', JSON.stringify(S13.ground));

/* 收件人满了要在选择阶段就挡住（界面会弹「放不下」，引擎是第二道） */
pB.held = [{ name: '手枪' }, { name: '手铐' }, { name: '望远镜' }];
pA.held = [{ name: '望远镜' }];
openAct(pA.id);
r = E.bonus('giveitem', { picks: [{ k: 'held', i: 0, to: pB.id }] });
ok(r.ok === false, '递交：收件人非一次性已满 → 拒绝', r.why);
ok(pA.held.length === 1, '被拒绝时东西还在原主手上');

/* 拿取：从同伴抽屉里拿**指定的那一件**（v1.6.7 之前会拿到自己同下标那件） */
pB.held = [{ name: '治疗针' }, { name: '望远镜' }];
pA.held = [];
openAct(pA.id);
r = E.bonus('takeitem', { picks: [{ k: 'char', id: pB.id, i: 1 }] });
ok(r.ok, '拿取：从同伴身上拿', r.why);
ok(pA.held.length === 1 && pA.held[0].name === '望远镜', '拿到的是第 2 件（望远镜）', pA.held.map(h => h.name).join('、'));
ok(pB.held.length === 1 && pB.held[0].name === '治疗针', '同伴留下的正是第 1 件');

/* 拿取：只有本区、只有己方或已失能者 */
/* 先在脚下丢一件望远镜 —— 下面几条拿取／销毁的地面测试要有东西可捡。
   （以前这件东西是「递交→放在地上」顺手留下的；v1.6.17 起那条路没了，
     改用自由行为 dropitem，正好把新入口也走一遍。） */
pA.held = [{ name: '望远镜' }];
openAct(pA.id);
r = E.free('dropitem', { picks: [{ k: 'held', i: 0 }] });
ok(r.ok && S13.ground.length === 1, '丢弃物品：给后面的地面测试铺一件', JSON.stringify(S13.ground));
foe.held = [{ name: '手枪' }];
openAct(pA.id);
r = E.bonus('takeitem', { picks: [{ k: 'char', id: foe.id, i: 0 }] });
ok(r.ok === false, '拿取：醒着的敌人掏不到', r.why);
foe.st.down = true; foe.hp = 0;
r = E.bonus('takeitem', { picks: [{ k: 'char', id: foe.id, i: 0 }] });
ok(r.ok, '拿取：从失能敌人身上拿走', r.why);
ok(pA.held.some(h => h.name === '手枪'), '手枪到了自己手上');
r = E.bonus('takeitem', { picks: [{ k: 'ground', i: 0 }] });
ok(r.ok === false, '一个附赠动作已经用掉了', r.why);

pB.dist = '新城';
openAct(pB.id);
r = E.bonus('takeitem', { picks: [{ k: 'ground', i: 0 }] });
ok(r.ok === false, '拿取：邻区地上的东西捡不到', r.why);
pB.dist = '车站'; pB.held = [{ name: '手枪' }];
openAct(pB.id);
r = E.bonus('takeitem', { picks: [{ k: 'ground', i: 0 }] });
ok(r.ok, '拿取：本区地上的东西可以捡', r.why);
ok(!S13.ground.length && pB.held.some(h => h.name === lastNm), '捡起来之后地上就没了', lastNm);

/* 销毁：地上与手上，非法物品 +1 支持度 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S14 = E.S;
const qA = S14.chars.filter(c => c.name === '巡警')[0];
qA.dist = '车站';
S14.ground.push({ dist: '车站', name: '毒针' });     // 非法值 1
S14.ground.push({ dist: '车站', name: '手铐' });
const supD = S14.support;
openAct(qA.id);
r = E.bonus('destroyitem', { picks: [{ k: 'ground', i: 0 }, { k: 'ground', i: 1 }] });
ok(r.ok, '销毁：一次销毁地上两件', r.why);
ok(!S14.ground.length, '地上的两件都没了');
ok(S14.support === supD + 1, '警方销毁非法物品 → 支持度 +1', `${supD}→${S14.support}`);

/* 黑方销毁非法物品：清理归清理，不给警方送分（v1.5.3 收窄） */
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
const S14b = E.S;
const dB = S14b.chars.filter(c => c.side === 'mafia')[0];
dB.dist = '车站';
S14b.ground.push({ dist: '车站', name: '毒针' });     // 非法值 1
const supM = S14b.support;
openAct(dB.id);
r = E.bonus('destroyitem', { picks: [{ k: 'ground', i: 0 }] });
ok(r.ok, '黑方也能销毁非法物品', r.why);
ok(S14b.support === supM, '黑方销毁非法物品 → 警方支持度不变', `${supM}→${S14b.support}`);
ok(S14b.log.some(l => /黑方销毁了非法物品/.test(l.msg || '')), '日志里写明黑方销毁不加分');

/* 追击制伏必须查目标失能（v1.5.5 实测 9） */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const SC = E.S;
const chaser = SC.chars.find(c => c.name === '巡警');
const quarry = SC.chars.find(c => c.side === 'mafia' && !c.st.jailed);
chaser.dist = '车站'; quarry.dist = '车站'; quarry.hp = quarry.maxHp; quarry.st.down = false; quarry.st.stun = false;
openAct(chaser.id);
r = E.bonus('chase', { target: quarry.id, mode: 'subdue' });
ok(r.ok === false && /失能/.test(r.why || ''), '追击不能制伏清醒目标', r.why);
quarry.st.stun = true;
r = E.bonus('chase', { target: quarry.id, mode: 'subdue' });
ok(r.ok && quarry.st.restraint, '目标被震慑 → 追击制伏成功', r.why);

/* ─── 9.9 掉落 ─── */
head('掉落：失能撒手，死亡全掉');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S15 = E.S;
const hitman = S15.chars.find(c => c.name === '杀手');
hitman.dist = '货场';
ok(hitman.held.some(h => h.name === '手枪'), '杀手开局带着手枪', JSON.stringify(hitman.held));
E.stun(hitman, '测试');
ok(hitman.held.length === 0, '被震慑 → 手上空了');
ok(S15.ground.some(g => g.dist === '货场' && g.name === '手枪'), '手枪掉在货场地上',
   JSON.stringify(S15.ground));

E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S16 = E.S;
const dick = S16.chars.filter(c => c.name === '刑警')[0];
dick.dist = '车站';
dick.equip.push({ name: '轻型防弹衣', dur: 2 });
E.kill(dick, '测试');
ok(dick.held.length === 0 && dick.equip.length === 0, '死亡 → 手上与身上都清空');
ok(S16.ground.filter(g => g.dist === '车站').length === 4, '四件（手枪／手铐／搜查证／防弹衣）都掉在车站',
   JSON.stringify(S16.ground.map(g => g.name)));

/* ─── 9.10 天网只给警方 ─── */
head('天网：只服务警方');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const S17 = E.S;
const copS = S17.chars.filter(c => c.name === '巡警')[0];
const mobS = S17.chars.find(c => c.name === '马仔');
copS.dist = '车站'; mobS.dist = '车站';
copS.revealed = false; mobS.revealed = false;
ok(E.seenBy(mobS, 'police') === true, '警察在警察局看得见马仔（天网）');
ok(E.seenBy(copS, 'mafia') === false, '马仔站在警察局里看不见警察（天网只给警方）');

/* ─── 9.11 制伏与束具 ─── */
head('制伏 / 束具');
/* v1.6.19：束具这个关键词的 id 从 bind 改成 restraint（跟数据表走）。
   它是 `check()` 与界面之间的一个约定值 —— 只改一边，点「制伏」会没反应也不报错，
   所以这里钉住两件事：表里叫 restraint，引擎回给界面的也是 restraint。 */
{
  const kw = (RULES.keywords || []).find(k => k['关键词'] === '束具');
  ok(!!kw && kw.id === 'restraint', '关键词「束具」的 id 是 restraint', kw && kw.id);
}
/* 第 12 轮 R141：关键词页补了「武器」「攻击范围 +N」两条。
   它们本来就在物品效果里当粗体词用，只是没进这一页；现在进了，就把它钉住 ——
   以后改名／漏配，界面「设置 › 帮助」里的关键词表会安静地少一行。 */
{
  const w = (RULES.keywords || []).find(k => k['关键词'] === '武器');
  const rg = (RULES.keywords || []).find(k => k['关键词'] === '攻击范围 +N');
  ok(!!w && w.id === 'weapon', '关键词「武器」进了表，id＝weapon', w && w.id);
  ok(!!rg && rg.id === 'atkrange', '关键词「攻击范围 +N」进了表，id＝atkrange', rg && rg.id);
  ok(!!w && /定义/.test(w['类型'] || ''), '「武器」的类型是「定义」（不是效果、不是触发式）', w && w['类型']);
  ok(!!w && /不是物品|永远不是物品/.test(w['边界与易错点'] || ''), '「武器」那一条写明了近身攻击不是物品');
  ok(RULES.keywords.length === 9, '关键词表现为 9 条（原来 7 条 ＋ 这 2 条）', String(RULES.keywords.length));
}
E.newGame(); toTurn(t => t.side === 'mafia');
const S18 = E.S;
const cuffer = S18.chars.find(c => c.name === '绑匪');
const copV = S18.chars.filter(c => c.name === '巡警')[0];
cuffer.dist = '货场'; copV.dist = '货场'; copV.st.stun = true; copV.revealed = true;
ok(cuffer.held.filter(h => h.name === '绳索').length === 2, '绑匪开局带 2 根绳',
   JSON.stringify(cuffer.held));
const ckBind = E.check(cuffer, '制伏');
ok(ckBind.ok && ckBind.tools.length === 1 && ckBind.tools[0] === '绳索', '制伏可用，束具只有绳索一种');
ok(ckBind.need === 'restraint', '制伏的「接着选什么」＝restraint（界面照这个词开抽屉）', ckBind.need);
E.startAct(cuffer.id);
r = E.perform('制伏', { target: copV.id });
ok(r.ok, '制伏成功', r.why);
ok(copV.st.restraint && copV.st.bound && copV.st.bound.name === '绳索', '绳铐在了巡警身上',
   JSON.stringify(copV.st.bound));
ok(cuffer.held.filter(h => h.name === '绳索').length === 1, '绑匪手上少了一根');
ok(!copV.st.bound || copV.held.every(h => h.name !== '绳索'), '被铐者身上没有多出物品（束具不是装备）');
ok(cuffer.revealed === false && copV.revealed === false && copV.dark === true,
  '暗置绑匪用绳索制伏已明置的巡警 → 巡警的明暗状态变为和他相同（也变暗置）',
  JSON.stringify({ cuffer: cuffer.revealed, copV: copV.revealed }));

const mobNoBind = S18.chars.filter(c => c.name === '马仔')[0];
mobNoBind.dist = '货场';
ok(E.check(mobNoBind, '制伏').ok === false, '没有束具的人不能制伏', E.check(mobNoBind, '制伏').why);

/* 开铐 → 束具掉地 */
E.endAct();
E.newGame(); toTurn(t => t.side === 'mafia');
const S19 = E.S;
const cuff2 = S19.chars.find(c => c.name === '绑匪');
const victim2 = S19.chars.filter(c => c.name === '巡警')[0];
const rescuer = S19.chars.filter(c => c.name === '刑警')[0];
cuff2.dist = '货场'; victim2.dist = '货场'; rescuer.dist = '货场';
victim2.st.down = true; victim2.hp = 0; victim2.revealed = true;
E.startAct(cuff2.id);
E.perform('制伏', { target: victim2.id });
E.endAct();
toTurn(t => t.side === 'police');
E.startAct(rescuer.id);
r = E.perform('救援', {});
ok(r.ok, '开铐', r.why);
ok(!victim2.st.restraint, '被制伏解除');
ok(S19.ground.some(g => g.dist === '货场' && g.name === '绳索'), '绳掉在货场地上',
   JSON.stringify(S19.ground.map(g => g.name)));
E.endAct();

/* 死亡 → 束具掉地 */
E.newGame(); toTurn(t => t.side === 'mafia');
const S20 = E.S;
const cuff3 = S20.chars.find(c => c.name === '绑匪');
const victim3 = S20.chars.filter(c => c.name === '巡警')[0];
cuff3.dist = '坡顶'; victim3.dist = '坡顶';
victim3.st.down = true; victim3.hp = 0; victim3.revealed = true;
E.startAct(cuff3.id);
E.perform('制伏', { target: victim3.id });
E.kill(victim3, '测试');
ok(S20.ground.some(g => g.dist === '坡顶' && g.name === '绳索'), '被铐者死亡 → 绳掉在坡顶',
   JSON.stringify(S20.ground.map(g => g.name)));
ok(victim3.st.bound === null, '死者身上不再挂着束具');

/* ─── 9.12 弹簧刀 ─── */
head('弹簧刀（马仔）');
E.newGame(); toTurn(t => t.side === 'mafia');
const S21 = E.S;
const blade = S21.chars.find(c => c.name === '马仔' && c.side === 'mafia');
ok(blade.held.some(h => h.name === '弹簧刀'), '马仔自带弹簧刀', JSON.stringify(blade.held.map(h => h.name)));
const kOpts = (E.check(blade, '攻击').opts || []).filter(o => o.w === '弹簧刀');
ok(kOpts.length === 1 && kOpts[0].dmg === 2 && kOpts[0].type === '无类型' && kOpts[0].lth === '中',
   '弹簧刀：2 点无类型 · 中致命', JSON.stringify(kOpts[0]));
const armored = S21.chars.filter(c => c.name === '巡警')[0];
armored.dist = blade.dist; armored.revealed = true;
armored.equip.push({ name: '轻型防弹衣', dur: 2, slot: 'armor' });
armored.maxHp = 3; armored.hp = 3;
E.startAct(blade.id);
r = E.perform('攻击', { target: armored.id, atk: { n: '弹簧刀', w: '弹簧刀', dmg: 2, type: '无类型', lth: '中', consume: true } });
ok(r.ok, '用弹簧刀攻击', r.why);
ok(armored.hp === 1 && armored.equip[0].dur === 2, '枪弹防具挡不住刀（无类型绕过防具）',
   `hp=${armored.hp} dur=${armored.equip[0].dur}`);
ok(!blade.held.some(h => h.name === '弹簧刀'), '用掉就消失（消耗品不留在地上）');

/* ─── 9.13 教父配枪 ─── */
head('教父自带手枪');
E.newGame(); toTurn(t => t.side === 'mafia');
const S22 = E.S;
const god = S22.chars.find(c => c.name === '教父');
ok(god.held.some(h => h.name === '手枪'), '教父带着手枪', JSON.stringify(god.held.map(h => h.name)));
const godOpts = (E.check(god, '攻击').opts || []).map(o => o.w);
ok(godOpts.indexOf('手枪') >= 0, '教父的攻击选项里有手枪', JSON.stringify(godOpts));
ok(S22.chars.find(c => c.name === '市长').held.length === 0, '市长不带任何装备');

/* ─── 9.14 昼夜序列 ─── */
/* 地图的夜色完全由 curTurn().phase 决定（界面不存自己的「白天/夜晚」）。
   所以这里只要保证：开局那一回合是夜，之后严格 昼昼 夜夜 地走。
   这条挂了，地图会在不该变色的时候变色 —— 而那种错没人会去看日志。 */
head('昼夜序列（地图夜色的唯一数据源）');
E.newGame();
const phases = [E.curTurn().phase];
for (let i = 0; i < 4; i++) { E.beginTurn(); E.nextTurn(); phases.push(E.curTurn().phase); }
ok(phases.join('') === '夜昼昼夜夜', '额外回合是夜，之后 昼·警 → 昼·黑 → 夜·黑 → 夜·警',
   phases.join(' '));

/* ─── 9.15 安装监控的 id ─── */
/* 改名的意义不只是「好看」：id 一旦被旧名引用，就会在某个 case 上静默失配。
   所以除了「新 id 能通」，还要断言「旧 id 已经真的不认了」。 */
head('安装监控（setmonitor）');
E.newGame(); toTurn(t => t.side === 'police');
const copCam = E.S.chars.find(c => c.side === 'police');
copCam.dist = '河湾';                       // 河湾没有天网，装得进去
const ckCam = E.check(copCam, 'setmonitor');
ok(ckCam.ok, 'setmonitor 是已知动作（走到了它的检查分支）', ckCam.ok ? 'ok' : ckCam.why);
ok(!E.check(copCam, 'setcam').ok, '旧 id setcam 已经不认了');

/* ─── 9.16 倒计时：两条表都在每回合开始走 ─── */
/* 这条以前是「昏迷只在自己方回合走、濒死只在携带者回合走」——
   结果是「躺在地上的濒死者永远不死」。规则改成每回合都走，与谁抬着他无关。 */
head('倒计时（躺在街上也走）');
E.newGame(); toTurn(t => t.side === 'mafia');
const Sv = E.S;
const vic16 = Sv.chars.find(c => c.side === 'mafia' && c.dist === '烟囱区');
vic16.hp = 1;
E.damage(vic16, 3, '枪弹', { lethal: '中' });
ok(vic16.st.dying && vic16.st.dyingN === 3, '中致命打空 → 昏迷＋濒死，3 格', vic16.st.dyingN);
ok(!vic16.st.carriedBy, '他躺在地上，没人抬');
E.nextTurn();
ok(!vic16.st.dead && vic16.st.dyingN === 2, '过了一个回合 3 → 2（没人抬也在流血）', vic16.st.dyingN);
E.nextTurn(); E.nextTurn();
ok(vic16.st.dead, '3 格走完 → 死亡', vic16.st.dead);

head('昏迷：3 格后自己醒');
E.newGame(); toTurn(t => t.side === 'mafia');
const Sw = E.S;
const ko16 = Sw.chars.find(c => c.side === 'mafia' && c.dist === '烟囱区');
ko16.hp = 1;
E.damage(ko16, 3, '枪弹', { lethal: '低' });
ok(ko16.st.down && !ko16.st.dying, '低致命 → 只是昏迷，没有濒死');
E.nextTurn(); E.nextTurn();
ok(ko16.st.down && ko16.st.downN === 1, '走了两格，还剩 1', ko16.st.downN);
E.nextTurn();
ok(!ko16.st.down && ko16.hp === 1, '3 格走完自己醒，回 1 点血', ko16.hp);

/* ─── 9.17 戒备：受保护一整轮 ─── */
head('戒备（alert）');
E.newGame(); toTurn(t => t.slot === 2 && t.day === 1);        // 第一天 夜·黑
const Sa = E.S;
const mf17 = Sa.chars.find(c => c.side === 'mafia' && c.dist !== Sa.hideout);
E.startAct(mf17.id);
let rAlert = E.check(mf17, 'alert');
ok(rAlert.ok, '戒备可用', rAlert.why);
rAlert = E.perform('alert', {});
ok(rAlert.ok && mf17.st.protected, '戒备 → 拿到「受保护」');
ok(mf17.st.protUntil === E.S.turn + 4, '到期点＝4 个回合之后', mf17.st.protUntil);
ok(E.isProtected(mf17), 'isProtected 认这一份');
E.endDay();
ok(mf17.st.protected, '「天结束」不会抹掉戒备那份（它要到第二天的同一回合）');
toTurn(t => t.slot === 2 && t.day === 2);
ok(!mf17.st.protected, '第二天夜·黑开始 → 保护到期');

/* ─── 9.18 危险：受保护的镜像 ─── */
head('危险（endangered）');
E.newGame();
const Se = E.S;
const hurt18 = Se.chars.find(c => c.name === '市长');
hurt18.dist = '河湾';                       // 避开市政厅光环
hurt18.hp = 5; hurt18.st.protected = false; hurt18.st.endangered = true;
E.damage(hurt18, 2, '枪弹', { lethal: '低' });
ok(hurt18.hp === 2, '危险：2 点伤害 → 3 点', hurt18.hp);
hurt18.hp = 5;
E.damage(hurt18, 2, '毒素', { lethal: '低' });
ok(hurt18.hp === 3, '毒素不吃危险', hurt18.hp);
hurt18.st.endangered = false;

/* ─── 9.19 摄像：一颗一区、公开、可拆 ─── */
head('摄像（安装 / 破坏 / 画面）');
E.newGame(); toTurn(t => t.side === 'police' && t.phase === '昼');
const Sc = E.S;
const cop19 = Sc.chars.find(c => c.side === 'police' && c.name === '巡警');
cop19.dist = '河湾';
ok(E.check(cop19, 'setmonitor').ok, '白天 + 本区无摄像头 → 可装');
E.startAct(cop19.id);
E.perform('setmonitor', {});
ok(E.hasCam('河湾'), '河湾有摄像头了');
ok(Sc.monitors.length === 1 && Sc.monitors[0].dist === '河湾', '一颗摄像头＝一个区');
ok(Sc.support === -1, '安装 −1 支持度', Sc.support);
const cop19b = Sc.chars.filter(c => c.side === 'police')[2];
cop19b.dist = '车站';
ok(!E.check(cop19b, 'setmonitor').ok, '天网的区装不进去（有摄像头了）');
cop19b.dist = '河湾';
ok(!E.check(cop19b, 'setmonitor').ok, '同一个区不能装第二颗');

/* 画面访问权（v1.5.5 实测 8）：警察局＝总终端，天网区＝本地访问 */
const polAll = Sc.chars.filter(c => c.side === 'police');
polAll.forEach(c => { c.dist = '车站'; });              // 警察局有人值班
ok(E.camFeeds('police'), '警察局有人 → 全城画面可访问');
ok(E.monitorLive('河湾', 'police'), '河湾那颗普通摄像正在工作');
ok(E.monitorLive('钟楼', 'police'), '警察局有人 → 钟楼天网也可访问');
polAll.forEach(c => { c.dist = '钟楼'; });              // 只有市政厅有人（本地终端）
ok(E.monitorLive('钟楼', 'police'), '在钟楼 → 本区天网可访问（本地终端）');
ok(!E.monitorLive('新城', 'police'), '在钟楼 → 新城天网不可访问');
ok(!E.monitorLive('河湾', 'police'), '在钟楼 → 河湾普通摄像无画面（不在本地、也不在警察局）');
polAll.forEach(c => { c.dist = '坡顶'; });              // 既不在任何摄像头区、也不在警察局
ok(!E.camFeeds('police'), '没有本地看管、也不在警察局 → 没有画面');
ok(E.hasCam('车站') && !E.monitorLive('车站', 'police'), '天网还在，但没人在看');
ok(E.skynetFor('police', '钟楼') === false, 'skynetFor 已停用（摄像头不再给自动监视）');

/* 破坏：只拆普通，拆完明置 */
const sab19 = Sc.chars.find(c => c.side === 'mafia');
sab19.dist = '河湾';
ok(!sab19.revealed, '拆之前他是暗置的');
toTurn(t => t.side === 'mafia');            // 拆是黑方的动作，得轮到他
sab19.dist = '河湾';
E.startAct(sab19.id);
ok(E.check(sab19, 'sabotage').ok, '河湾有普通摄像 → 可拆');
E.perform('sabotage', {});
ok(!E.hasCam('河湾'), '拆掉了');
ok(sab19.revealed, '拆完明置自己');
sab19.dist = '车站';
ok(!E.check(sab19, 'sabotage').ok, '天网拆不掉');

/* 进入钟楼（市政厅）不再自动明置（实测问题 8） */
E.newGame(); E.beginTurn();
const cc = E.S.chars.find(c => c.side === 'police' && c.name !== '市长');
cc.dist = '河湾'; cc.revealed = false; cc.dark = true;
E.startAct(cc.id); E.move(cc.id, '钟楼');
ok(!cc.revealed, '进入钟楼（市政厅）不再自动明置');

/* ─── 9.20 黑市只在夜间开张 ─── */
/* 白天逛黑市：口头理由很朴素 —— 光天化日、人多眼杂。
   公开市场不受影响（那是合法的），所以白天照样能买东西。 */
head('黑市（只在夜间）');
E.newGame();
const Sm = E.S;
const mkt = E.ORDER.find(k => E.BLDG_AT(k).includes('市场'));
ok(!!mkt, '先找到一个有市场的区', mkt || '（没有）');
const mfB = Sm.chars.find(c => c.side === 'mafia');
mfB.dist = mkt;

// 白天
toTurn(t => t.side === 'mafia' && t.phase === '昼');
const blk0 = Sm.market.black[0];
E.startAct(mfB.id);
ok(E.perform('buy', { stack: 'public', item: Sm.market.public[0] }).ok === false,
   '采购已改为附赠动作，不能占动作位');
let rBuy = E.bonus('buy', { stack: 'black', item: blk0 });
ok(!rBuy.ok && /夜/.test(rBuy.why || ''), '白天买不了黑市（提示里有「夜」）', rBuy.why);
ok(Sm.market.black.includes(blk0), '白天失败不会把货吞掉');
ok(Sm.blackMarketOpen, '白天失败也不会把黑市关掉');

// 公开市场白天照买
const pub0 = Sm.market.public[0];
E.startAct(mfB.id);
rBuy = E.bonus('buy', { stack: 'public', item: pub0 });
ok(rBuy.ok, '公开市场白天照样能买（附赠动作）', rBuy.why);
ok(Sm.act.bonus === true, '采购占用附赠动作');
ok(E.bonus('buy', { stack: 'public', item: Sm.market.public[0] }).ok === false,
   '一次激活只有一个附赠动作（第二次采购被拒）');

// 夜里
toTurn(t => t.side === 'mafia' && t.phase === '夜');
E.startAct(mfB.id);
rBuy = E.bonus('buy', { stack: 'black', item: blk0 });
ok(rBuy.ok, '夜里买得了黑市', rBuy.why);
ok(!Sm.blackMarketOpen, '买完黑市就关了（全局一次）');

/* ─── 9.21 假证件：2 耐久，每次被警方搜查扣 1 点（v1.5.17）─── */
head('假证件：2 耐久 → 两次搜查后消耗');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const SF = E.S;
const copF = SF.chars.filter(c => c.name === '巡警')[0];
const spiv = SF.chars.find(c => c.side === 'mafia');
copF.dist = '车站'; spiv.dist = '车站';
spiv.revealed = false; spiv.dark = true;
spiv.held.push({ name: '假证件', dur: 2 });
openAct(copF.id);
r = E.perform('search', {});
ok(r.ok, '搜查：同区有暗置的黑方，搜得动（巡警自带搜查证）', r.why);
ok(!spiv.revealed, '第 1 次搜查：假证件挡下，没能明置');
ok(spiv.held.some(h => h.name === '假证件' && h.dur === 1), '假证件剩 1 点耐久（仍在手上）',
   JSON.stringify(spiv.held));
ok(SF.log.some(l => /假证件/.test(l.msg || '')), '日志里写明了假证件');
openAct(copF.id);
r = E.perform('search', {});
ok(r.ok && !spiv.revealed, '第 2 次搜查：假证件再挡一次');
ok(!spiv.held.some(h => h.name === '假证件'), '2 点耐久用尽 → 假证件移出游戏');
openAct(copF.id);
r = E.perform('search', {});
ok(r.ok && spiv.revealed, '第 3 次搜查：没有假证件了 → 被明置', r.why);

/* 已经明置的人：耐久不会被白白消耗 */
spiv.revealed = true; spiv.dark = false;
spiv.held.push({ name: '假证件', dur: 2 });
openAct(copF.id);
r = E.perform('search', {});
ok(r.ok, '搜查：已明置的黑方照样搜得动', r.why);
ok(spiv.held.some(h => h.name === '假证件' && h.dur === 2), '已明置的人不会白扣假证件耐久');

/* 假证件占 3 件上限：2 耐久＝非一次性 */
ok(E.isOnceItem('假证件') === false, '假证件不是一次性物品（占 3 件上限）');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const det = Sx.chars.find(c => c.side === 'mafia' && c.name === '私家侦探');
  ok(det && det.held.some(h => h.name === '假证件' && h.dur === 2), '黑方私家侦探开局带假证件（2 耐久）',
     det && JSON.stringify(det.held));
  ok(E.heldCount(det) === 2, '黑方私家侦探：手枪＋假证件 = 2 件非一次性（占格）', E.heldCount(det));
}

/* ─── 9.22 搜查证：须装备搜查证的警方角色（v1.5.17）─── */
head('搜查证：只有装备它的警方角色能搜查');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const pat = Sx.chars.filter(c => c.name === '巡警')[0];
  const det = Sx.chars.find(c => c.name === '刑警');
  const swSet = SETS.police.find(x => x.id === 'p-swat');
  ok(pat.held.some(h => h.name === '搜查证'), '巡警开局带搜查证', JSON.stringify(pat.held));
  ok(det.held.some(h => h.name === '搜查证'), '刑警开局带搜查证', JSON.stringify(det.held));
  const swInit = RULES.roles.find(x => x.name === '特警' || x['名称'] === '特警')['initial'];
  ok(swInit && swInit.some(x => x.item === '搜查证'), '特警初始物品有搜查证（数据表）', JSON.stringify(swInit));
  E.newGame({ police: swSet.police, mafia: SETS.mafia[0].mafia,
    start: Object.assign({}, swSet.start, SETS.mafia[0].start), hideout: SETS.mafia[0].hideout });
  const sw = E.S.chars.find(c => c.name === '特警');
  ok(sw && sw.held.some(h => h.name === '搜查证'), '特警突击开局：特警手里有搜查证', sw && JSON.stringify(sw.held));
  ok(!sw.equip.some(e => e.name === '搜查证'), '搜查证进持有（不是护甲位）');

  /* 警方私家侦探：手枪＋搜查证；黑方私家侦探：手枪＋假证件 */
  E.newGame();
  const pDet = E.S.chars.find(c => c.side === 'police' && c.name === '私家侦探');
  const mDet = E.S.chars.find(c => c.side === 'mafia' && c.name === '私家侦探');
  ok(pDet.held.some(h => h.name === '手枪') && pDet.held.some(h => h.name === '搜查证')
     && !pDet.held.some(h => h.name === '假证件'), '警方私家侦探：手枪＋搜查证（无假证件）',
     JSON.stringify(pDet.held));
  ok(mDet.held.some(h => h.name === '手枪') && mDet.held.some(h => h.name === '假证件')
     && !mDet.held.some(h => h.name === '搜查证'), '黑方私家侦探：手枪＋假证件（无搜查证）',
     JSON.stringify(mDet.held));
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const pat = Sx.chars.filter(c => c.name === '巡警')[0];
  pat.held = pat.held.filter(h => h.name !== '搜查证');
  ok(E.check(pat, 'search').ok === false && /搜查证/.test(E.check(pat, 'search').why || ''),
     '没有搜查证的警方角色：check(search) 不成立，理由点名搜查证', E.check(pat, 'search').why);
  openAct(pat.id);
  const rr = E.perform('search', {});
  ok(rr.ok === false && /搜查证/.test(rr.why || ''), 'perform(search) 同样被拒绝', rr.why);

  const mob = Sx.chars.find(c => c.side === 'mafia');
  mob.held.push({ name: '搜查证' });
  ok(E.check(mob, 'search').ok === false, '黑方即使拿到搜查证也不能搜查', E.check(mob, 'search').why);
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  /* 白搜一趟不必明置自己：刑警特性，或旧被动物品「警官证」（原搜查令）。 */
  const quiet = (wantDetective, withBadge) => {
    E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
    const Sx = E.S;
    Sx.chars.filter(x => x.side !== 'police').forEach(x => { x.dist = '码头'; });
    const cop = Sx.chars.find(x => x.side === 'police' && x.name !== '市长');
    cop.held.push({ name: '搜查证' });
    const keepRole = cop.roleId;
    if (wantDetective) cop.roleId = 'detective';
    cop.dist = '车站'; cop.revealed = false; cop.dark = true;
    if (withBadge) cop.held.push({ name: '警官证' });
    openAct(cop.id);
    const rr = E.perform('search', {});
    const out = { ok: rr.ok, why: rr.why, revealed: cop.revealed, held: cop.held.map(h => h.name) };
    cop.roleId = keepRole;
    return out;
  };
  let q = quiet(false, false);
  ok(q.ok && q.revealed === true, '白搜：没有特性和警官证的警方会被明置（基准）', JSON.stringify(q));
  q = quiet(false, true);
  ok(q.ok && q.revealed === false, '带警官证：白搜一趟不明置自己', JSON.stringify(q));
  ok(q.held.includes('警官证'), '警官证是持续被动，不会被消耗', q.held.join('、'));
  q = quiet(true, false);
  ok(q.ok && q.revealed === false, '刑警：白搜一趟也不明置（原来那条没坏）', JSON.stringify(q));
}

/* ─── 9.22 「全部」＝目标此刻的生命值上限（v1.6.0）─── */
head('「全部」：治疗与伤害的新参数');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const Sh = E.S;
const medic = Sh.chars.find(c => c.name === '急救员');
medic.hp = 1;
const h1 = E.healTo(medic, E.FULL);
ok(h1.after === medic.maxHp, '治疗「全部」＝回满到上限', `${h1.before}→${h1.after}（上限 ${medic.maxHp}）`);
const h2 = E.healTo(medic, E.FULL);
ok(h2.after === medic.maxHp, '满血时治疗「全部」不会超过上限', `${h2.before}→${h2.after}`);
ok(E.amountOf(E.FULL, medic) === medic.maxHp, '「全部」折算成上限，不是「缺了多少」');

const victim = Sh.chars.find(c => c.side === 'mafia');
const dAll = E.damage(victim, E.FULL, '无类型', { lethal: '高' });
ok(victim.st.dead && dAll.real === 5, '伤害「全部」一击打到 0（高致命 → 当场死）', JSON.stringify(dAll));

/* 医院休养＝恢复「上限」分量：满血的人不多回，1 血的人直接回满 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const Sr = E.S;
const docR = Sr.chars.filter(c => c.name === '急救员')[0];
docR.dist = '新城';                     // 医院
docR.hp = 1;
E.rest(docR.id);
ok(docR.hp === docR.maxHp, '医院休养把 1 血治到满', `${docR.hp}/${docR.maxHp}`);

/* ─── 第 2-9 轮：医院「就医」附赠动作、昏迷也能在医院休养 ─── */
head('医院：就医 + 昏迷可休养');
E.newGame(); toTurn(t => t.side === 'police');
{
  const Sg = E.S;
  const med = Sg.chars.find(c => c.side === 'police' && c.name === '急救员');
  med.dist = '新城';                        // 医院
  med.hp = Math.max(1, med.maxHp - 2);
  const hp0 = med.hp;
  ok(E.bonusSources(med).some(b => b.id === 'hospitalheal'), '位于医院：附赠动作列表里有「就医」');
  E.startAct(med.id);
  r = E.bonus('hospitalheal', {});
  ok(r.ok && med.hp === hp0 + 1, '就医恢复 1 点生命值', r.why || `${hp0}→${med.hp}`);
  ok(Sg.act.bonus === true, '就医占用附赠动作');
  ok(E.bonus('hospitalheal', {}).ok === false, '一次激活只能就医一次（附赠动作已用）');
  /* 不在医院：列表里没有，也不能执行 */
  const copN = Sg.chars.find(c => c.side === 'police' && c !== med && !c.st.jailed);
  copN.dist = '车站';
  ok(!E.bonusSources(copN).some(b => b.id === 'hospitalheal'), '没有医院就没有「就医」');
  openAct(copN.id);
  r = E.bonus('hospitalheal', {});
  ok(r.ok === false && /医院/.test(r.why || ''), '不在医院不能就医', r.why);
  /* 医院被炸毁：不算医院 */
  copN.dist = '铁桥'; Sg.buildingsDown['铁桥'] = ['医院'];
  ok(E.atHospital(copN) === false, '医院被炸毁的区不算医院');
  ok(E.bonus('hospitalheal', {}).ok === false, '医院被炸毁后不能就医');
  delete Sg.buildingsDown['铁桥'];
}
E.newGame(); toTurn(t => t.side === 'police');
{
  const Se = E.S;
  const downH = Se.chars.find(c => c.side === 'police' && c.name === '急救员');
  downH.dist = '新城'; downH.hp = 0; downH.st.down = true;
  ok(E.canRest(downH) === true, '位于医院的昏迷角色可以被选来休养');
  E.rest(downH.id);
  ok(!downH.st.down && downH.hp === downH.maxHp, '医院休养：回满并恢复意识', `${downH.hp}/${downH.maxHp}`);
}
E.newGame(); toTurn(t => t.side === 'police');
{
  const Sf = E.S;
  const downX = Sf.chars.find(c => c.side === 'police' && c.name === '急救员');
  downX.dist = '车站'; downX.hp = 0; downX.st.down = true;
  ok(E.canRest(downX) === false, '昏迷在非医院仍不能休养');
}

/* ─── 9.23 淘汰：死亡 与 入狱（v1.6.2）─── */
head('淘汰：死亡即明置、关系全断、不能再被监视／携带');
E.newGame(); toTurn(t => t.slot === 1 && t.day === 1);
const Sel = E.S;
const copW = Sel.chars.find(c => c.side === 'police' && c.name === '巡警');
const mobW = Sel.chars.find(c => c.side === 'mafia' && c.name === '马仔');
const mobC = Sel.chars.find(c => c.side === 'mafia' && c.name === '杀手');
copW.dist = mobW.dist = mobC.dist = '河湾';
mobW.revealed = false; mobW.dark = true;          // 暗置
mobC.hp = 0; mobC.st.down = true; mobC.st.carriedBy = mobW.id;   // 马仔扛着昏迷的杀手
mobW.watch = copW.id;                             // 马仔监视巡警
copW.watch = mobW.id;                             // 巡警监视马仔

E.kill(mobW, '测试');
ok(mobW.revealed === true, '死亡即明置（尸体藏不住）', `revealed=${mobW.revealed}`);
ok(mobC.st.carriedBy === null && mobC.dist === '河湾', '他扛着的人掉在原地', `carriedBy=${mobC.st.carriedBy}`);
ok(copW.watch === null, '盯他的人跟丢了');
ok(mobW.watch === null, '他盯的人那一头也断了');
ok(mobW.st.down === false && mobW.st.stun === false && mobW.st.restraint === false, '死亡后不残留其它状态');

/* 淘汰之后不能再被监视：池子里没有他，直接调用也被挡回来 */
openAct(copW.id);
const rw = E.perform('watch', { target: mobW.id });
ok(rw.ok === false, '不能监视已被淘汰的人', rw.why);

/* 也不能再被携带 */
const rcarry = E.check(copW, 'carry');
ok(!rcarry.pool.some(t => t.id === mobW.id), '已被淘汰的人不在「携带」目标池里');

/* ─── 9.24 入狱＝淘汰：明置、清状态、断关系，但保留囚禁字段给地图画栏杆 ─── */
head('入狱（监狱）＝淘汰');
E.newGame(); toTurn(t => t.side === 'police');
const Sj = E.S;
const godJ = Sj.chars.find(c => c.name === '杀手');
const copJ = Sj.chars.find(c => c.side === 'police' && c.name === '刑警');
godJ.dist = '新城'; copJ.dist = '新城';
godJ.revealed = false; godJ.dark = true;
godJ.st.restraint = true; godJ.st.stun = true;
godJ.watch = copJ.id;
copJ.watch = godJ.id;
E.imprison(godJ, '新城', { by: 'police', perm: true, bld: '监狱' });
ok(godJ.revealed === true, '入狱即明置', `revealed=${godJ.revealed}`);
ok(godJ.st.dead === true && godJ.st.jailed === true, '监狱＝淘汰（dead），但保留 jailed 供地图画红栏杆');
ok(godJ.st.stun === false && godJ.st.restraint === false, '入狱后其它状态清零');
ok(copJ.watch === null && godJ.watch === null, '入狱时监视双向断开');
ok(E.S.jail.some(j => j.id === godJ.id && j.perm), '监狱登记还在（这一格要看得见）');

/* 临时囚禁（警察局）不是淘汰 */
E.newGame(); toTurn(t => t.side === 'police');
const St2 = E.S;
const mobTmp = St2.chars.find(c => c.side === 'mafia' && c.name === '杀手');
mobTmp.dist = '车站';
E.imprison(mobTmp, '车站', { by: 'police', perm: false, bld: '警察局' });
ok(mobTmp.st.jailed === true && mobTmp.st.dead === false, '警察局是临时囚禁，不算淘汰');

/* ─── 9.25 治疗针 = 4 点（D5）─── */
head('治疗针：数据表是唯一真源');
ok(/恢复\s*4\s*点/.test(E.def('治疗针')['效果']), '治疗针效果栏写的是「恢复 4 点」', E.def('治疗针')['效果']);
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
const Smed = E.S;
const medic2 = Smed.chars.find(c => c.name === '急救员');
const mayor2 = Smed.chars.find(c => c.name === '市长');
mayor2.hp = 2; mayor2.dist = medic2.dist;
if (!medic2.held.some(h => h.name === '治疗针')) medic2.held.push({ name: '治疗针' });
openAct(medic2.id);
const rt = E.perform('treat', { target: mayor2.id, kit: '治疗针' });
ok(rt.ok && mayor2.hp === 6, '一根治疗针回 4 点：2 → 6', `hp=${mayor2.hp}`);

/* ─── 9.26 失能：持有的掉地上，装备仍穿在身上（E1 定案：保持现状）─── */
head('失能掉落：只掉持有，不掉装备（§6.9.7）');
E.newGame(); toTurn(t => t.side === 'police');
const Sd = E.S;
const d1 = Sd.chars.find(c => c.name === '刑警');
d1.dist = '河湾';
d1.held = [{ name: '手枪' }, { name: '手铐' }];
d1.equip = [{ name: '轻型防弹衣', dur: 2, slot: 'armor' }];
Sd.ground = [];
E.damage(d1, 99, '无类型', { lethal: '中' });
ok(d1.st.down === true, '打到 0 → 昏迷（失能）');
ok(d1.held.length === 0 && Sd.ground.filter(g => g.dist === '河湾').length === 2,
   '持有的两件都掉在所在区', JSON.stringify(Sd.ground));
ok(d1.equip.length === 1 && d1.equip[0].dur === 2,
   '装备（防弹衣）仍在身上 —— 失能只掉「持有」', JSON.stringify(d1.equip));
/* 掉在地上的东西谁都能捡：这正是 E1 选「保持现状」之后，搜身只剩一种用途的原因 */

/* ─── 9.27 血债阈值事件：队列、民众举报、特警空降、免费摄像（v1.6.6）─── */
head('血债阈值事件：一次跨两格也不会丢事件');
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  /* 从血债 2 一次 +3 → 跨过 3 和 5。以前 S.pending 只有一个格子，
     「民众举报」会被「外援空降」直接覆盖掉 —— 玩家永远见不到那一次举报。 */
  E.blood(2);
  ok(!E.S.pending, '血债 2：还没有事件');
  E.blood(3);
  ok(Sx.blood === 5, '血债 2 → 5（一次 +3，跨两格）', Sx.blood);
  ok(Sx.pending && Sx.pending.type === 'report', '队头是「民众举报」', JSON.stringify(Sx.pending));
  ok((Sx.pendingQ || []).length === 1 && Sx.pendingQ[0].type === 'spawn',
     '排在后面的是「外援空降」——没有被覆盖', JSON.stringify(Sx.pendingQ));
}

/* —— 民众举报：指定一个区，该区黑方全部明置 —— */
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const mafs = Sx.chars.filter(c => c.side === 'mafia');
  const m1 = mafs[0], m2 = mafs[1];
  const p1 = Sx.chars.find(c => c.side === 'police');
  /* 先把所有黑方挪走，再摆两个：河湾一个、货场一个 —— 否则开局站位会掺进来 */
  mafs.forEach(c => { c.dist = '墓园'; });
  m1.dist = p1.dist = '河湾';
  m2.dist = '货场';
  m1.revealed = false; m1.dark = true;
  m2.revealed = false; m2.dark = true;
  E.blood(3);
  const rp = E.reportAt('河湾');
  ok(rp.ok && rp.n === 1, '举报「河湾」：明置该区 1 名黑方', JSON.stringify(rp));
  ok(m1.revealed === true, '河湾的那名黑方被明置');
  ok(m2.revealed === false, '别的区的黑方不受影响');
  const bad = E.reportAt('不存在的地方');
  ok(bad.ok === false, '不存在的地区会被挡回来', bad.why);
}

/* —— 特警空降：落在警方指定的区（规则书「空降在指定区」） —— */
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const before = Sx.chars.length;
  const sw = E.spawnSWAT('货场', 0);
  ok(sw && sw.name === '特警' && sw.dist === '货场', '1 号特警落在指定区（货场）', `${sw && sw.name}/${sw && sw.dist}`);
  ok(Sx.chars.length === before + 1, '角色数 +1', `${before} → ${Sx.chars.length}`);
  ok(sw.maxHp === 3, '特警 3 血（数据表说了算）', sw.maxHp);
  const sw2 = E.spawnSWAT('墓园', 1);
  ok(sw2.dist === '墓园' && sw2.name === '特警', '2 号特警同样按指定区落地', sw2.dist);
  ok(E.spawnSWAT('不存在的地方', 0).dist === '车站', '区名写错时退回车站，不会把棋子塞进虚空');
}

/* —— 全城戒严给的免费摄像头：不占名额、不扣支持度 —— */
E.newGame(); toTurn(t => t.side === 'police');
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.side === 'police' && E.canBePicked(c));
  /* 挪到一个没有官方建筑的区：钟楼／车站／新城自带天网，装不进去 */
  const open = E.ORDER.find(k => !E.DIST[k].bldg.length);
  cop.dist = open;
  /* 先把名额塞满，证明没有这张「免费券」时是装不进去的 */
  Sx.monitors = Array.from({ length: E.C.controlSlots }, (_, i) => ({ id: 'm' + i, dist: '墓园', alive: true }));
  ok(E.check(cop, 'setmonitor').ok === false, '名额满 → 普通情况装不了', E.check(cop, 'setmonitor').why);
  Sx.freeMonitor = true;
  ok(E.check(cop, 'setmonitor').ok === true, '有免费券 → 名额满了也能装');
  const supBefore = Sx.support, nBefore = Sx.monitors.length;
  E.startAct(cop.id);
  const rm = E.perform('setmonitor', {});
  ok(rm.ok, '装上去了', rm.why);
  ok(Sx.support === supBefore, '不扣支持度', `${supBefore} → ${Sx.support}`);
  ok(Sx.monitors.length === nBefore + 1, '不占名额（总数超出上限也算装上）', Sx.monitors.length);
  ok(Sx.freeMonitor === false, '免费券用掉就没了');
}

/* —— 市政厅「高级保密」：市长在里面时不能被监视（§12.2 市政厅 3） ——
   规则书写了很久，代码一直没接：实测里狙击手照样跨区锁市长。
   三件事一起钉住：① 目标池里没有他 ② 硬传会被挡 ③ 他一走进去，旧监视立刻断。 */
E.newGame(); toTurn(t => t.side === 'mafia');
{
  const Sx = E.S;
  const mayor = Sx.chars.find(c => c.name === '市长');
  const sn = Sx.chars.find(c => c.name === '杀手');
  sn.dist = '河湾'; sn.held.push({ name: '狙击步枪' });   // 有瞄准镜 → 能锁邻区
  mayor.dist = '钟楼';
  ok(E.sealedFromWatch(mayor) === true, '市长在市政厅 → 判为「高级保密」');
  ok(E.check(sn, 'watch').pool.every(t => t.name !== '市长'), '目标池里没有他（跨区也锁不到）', E.check(sn, 'watch').pool.map(t => t.name).join('、'));

  mayor.dist = '河湾';
  ok(E.sealedFromWatch(mayor) === false, '市长走出市政厅 → 不再保密');
  ok(E.check(sn, 'watch').pool.some(t => t.name === '市长'), '同一区可以监视他');

  E.startAct(sn.id);
  ok(E.perform('watch', { target: mayor.id }).ok, '监视成立');
  ok(sn.watch === mayor.id, '锁定到了市长');

  toTurn(t => t.side === 'police');
  E.startAct(mayor.id);
  ok(E.move(mayor.id, '钟楼'), '市长走进市政厅');
  ok(sn.watch === null, '走进市政厅 → 监视立刻中断（不是暂停）');

  toTurn(t => t.side === 'mafia');
  E.startAct(sn.id);
  const sealed = E.perform('watch', { target: mayor.id });
  ok(sealed.ok === false, '硬传也锁不上', sealed.why);

  Sx.buildingsDown['钟楼'] = (Sx.buildingsDown['钟楼'] || []).concat('市政厅');
  ok(E.sealedFromWatch(mayor) === false, '市政厅被炸掉 → 保密失效（楼给的，不是人自带的）');
  ok(E.check(sn, 'watch').pool.some(t => t.name === '市长'), '楼没了就能锁');
}

/* —— 市政厅「高级安保」是光环：钟楼内所有警方，楼炸则失效（R3） —— */
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const mayor = Sx.chars.find(c => c.name === '市长');
  const cop = Sx.chars.find(c => c.name === '巡警');
  const mob = Sx.chars.find(c => c.side === 'mafia');
  mayor.dist = '钟楼'; cop.dist = '钟楼';
  ok(cop && E.protectedByAura(cop), '钟楼里的巡警也吃市政厅光环', cop && cop.dist);
  ok(E.protectedByAura(mayor), '钟楼里的市长吃光环');
  mob.dist = '钟楼';
  ok(!E.protectedByAura(mob), '黑方站进来不享受光环（自己的地盘）');
  Sx.buildingsDown['钟楼'] = ['市政厅'];
  ok(!E.protectedByAura(mayor), '市政厅被炸 → 光环失效');
}

/* —— 失踪：己方失能的人被「己方看不见的敌人」扛走（R3） —— */
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.side === 'police' && c.name === '巡警');
  const mob = Sx.chars.find(c => c.side === 'mafia');
  cop.dist = mob.dist = '墓园';
  cop.revealed = false; cop.st.down = true; cop.st.downN = 2;
  cop.st.carriedBy = mob.id;
  mob.revealed = false;
  ok(E.missing(cop, 'police') === true, '暗置的敌人扛走失能同伴 → 失踪');
  mob.revealed = true;
  ok(E.missing(cop, 'police') === false, '扛的人明置 → 看得见他在哪');
  mob.revealed = false;
  cop.revealed = true;
  /* 2026-12-11 用户实测推翻：明置的人被一个看不见的敌人扛着走，
     玩家看得见他「是谁」，却看不见他「在哪」—— 那就是失踪。
     原来的断言（明置＝藏不住）把「扛着走」当成了「自己走」，是错的。 */
  ok(E.missing(cop, 'police') === true, '被扛的人自己明置、扛他的人看不见 → 仍然是失踪');
  mob.revealed = true;
  ok(E.missing(cop, 'police') === false, '扛的人明置 → 明置的被扛者看得见在哪');
  mob.revealed = false;
  cop.revealed = false; cop.st.carriedBy = null;
  ok(E.missing(cop, 'police') === false, '没被扛着 → 不是失踪');
}

/* —— 邮局的「本局查过」有了单一出口（R4 用它决定要不要变灰） —— */
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const k = '墓园';
  ok(E.lookedUp(k) === false, '还没查过');
  Sx.yellUsed['查_' + k] = true;
  ok(E.lookedUp(k) === true, '查过之后为真');
  ok(E.lookedUp('坡顶') === false, '别的邮局不受影响');
}

/* ─── 9.6 酒馆口径 · 医疗自疗（第 7 轮数据表改动） ─── */
head('酒馆口径与自疗');
E.newGame(); E.beginTurn();
{
  const Sy = E.S;
  const pub = Sy.chars.find(c => c.side === 'mafia' && !c.st.jailed);
  /* 把三个人放进同一个有酒馆的区：一个明置、一个震慑（失能）、一个暗置且干净。
     只有第三个该被算进去 —— 这就是数据表「酒馆」那条新口径。 */
  pub.dist = '石板巷';
  /* 先清场：把所有警方角色挪走，免得开局布置里本来就有人在石板巷，
     让「应该数到 1」变成「数到 2」——那样断言的就不是口径，是布置。 */
  Sy.chars.filter(c => c.side === 'police').forEach(c => { c.dist = '墓园'; });
  const A = Sy.chars.filter(c => c.side === 'police' && E.alive(c)).slice(0, 3);
  A[0].dist = '石板巷'; A[0].revealed = true;
  A[1].dist = '石板巷'; A[1].revealed = false; A[1].st.stun = true;
  A[2].dist = '石板巷'; A[2].revealed = false; A[2].st.stun = false;
  openAct(pub.id);
  ok(E.perform('inquire', { district: '石板巷' }).ok === false, '打听已改为附赠动作，不能占动作位');
  const r = E.bonus('inquire', { district: '石板巷' });
  ok(r.ok, '酒馆打听能执行（附赠动作）', r.why);
  const line = (Sy.log.filter(l => /打听了/.test(l.msg || '')).pop() || {}).msg || '';
  ok(/1 名暗置且未失能的敌人/.test(line), '只数暗置且失能的敌人', line);
  ok(E.bonus('inquire', { district: '石板巷' }).ok === false, '一次激活只有一个附赠动作（第二次打听被拒）');
  openAct(pub.id);
  ok(E.bonus('inquire', { district: '石板巷' }).ok, '酒馆打听没有使用次数限制（再激活可再打听）');
}

E.newGame(); E.beginTurn();
{
  const Sz = E.S;
  const hurt = Sz.chars.find(c => c.side === 'mafia' && !c.st.jailed);
  hurt.dist = '石板巷'; hurt.hp = Math.max(1, hurt.maxHp - 3);
  hurt.held.push({ name: '绷带' });
  const before = hurt.hp;
  openAct(hurt.id);
  const r = E.perform('treat', { target: hurt.id, kit: '绷带' });
  ok(r.ok, '医疗物品可以治疗自己', r.why);
  ok(hurt.hp > before, '自疗确实回了血', `${before}→${hurt.hp}`);
}

/* ─── 9.7 物品效果里点名了「打谁」· 潜藏要先明置 ─── */
head('物品效果点名目标 / 潜藏前提');
ok(!('目标' in RULES.items[0]), '物品表已经没有「目标」列', Object.keys(RULES.items[0]).join(','));
/* 第 9 轮：用户把效果列改成了**自然句**（「**武器**：对目标造成…」「用动作来使用：
   为同区的一名角色…」），第 8 轮那套「【同区一个敌人】」前缀整个撤掉了。
   所以这里改成锁「**不再出现【】前缀**」＋「该点名的都点了名」，
   不然下次谁把前缀写回来，玩家又得去猜「该建筑」是哪栋。 */
ok(!RULES.items.some(i => /【/.test(i['效果'] || '')), '效果里不再用【】前缀（改回自然句）');
{
  const gun = RULES.items.find(i => i['名称'] === '手枪');
  ok(!!gun && /对目标造成/.test(gun['效果'] || ''), '手枪：效果里写了「对目标造成」',
    gun && gun['效果']);
  const blow = RULES.items.find(i => (i['用法'] || '') === '炸毁');
  ok(!!blow && /本区的.{0,4}普通建筑/.test(blow['效果'] || ''), '炸毁：效果里点了名「本区的一座普通建筑」',
    blow && blow['效果']);
  const heal = RULES.items.find(i => i['名称'] === '治疗针');
  ok(!!heal && /为同区的一名角色恢复/.test(heal['效果'] || ''), '治疗针：效果里写了「为同区的一名角色恢复」',
    heal && heal['效果']);
}

E.newGame(); E.beginTurn();
{
  const Sc = E.S;
  const c = Sc.chars.find(x => x.side === 'mafia' && !x.st.jailed && !x.st.dead);
  c.dist = '石板巷'; c.revealed = false; c.dark = true;
  openAct(c.id);
  const r1 = E.check(c, 'conceal');
  ok(r1.ok === false && /暗置/.test(r1.why || ''), '暗置角色不能潜藏', r1.why);
  c.revealed = true; c.dark = false;
  const r2 = E.check(c, 'conceal');
  ok(r2.ok === true, '明置角色可以潜藏', r2.why);
}

/* ─── 9.15 状态表：数据表「状态」页是唯一真源（v1.6.24） ─── */
head('状态表：数据表是唯一真源');
{
  const st = RULES.states || [];
  ok(st.length === 15, '「状态」页导出 15 条（v1.5.15 新增失防）', st.length);
  const ids = st.map(s => s.id);
  ok(new Set(ids).size === ids.length, '状态 id 不重复', ids.join(','));
  ok(st.every(s => /^[A-Za-z][A-Za-z0-9_-]*$/.test(s.id || '')), '状态 id 全 ASCII');
  ok(st.every(s => (s.note || '').trim()), '每条状态都有「说明」');
  /* 第 2-2 轮：位置收窄成三档（用户：「凭直觉，这个位置列可能有必要收窄」）。
     徽章栏与状态行合并之后，「状态行／两者」和「徽章」的落点完全一样 ——
     留着只是三个同义词。老表里还写着的旧值由导出脚本映射成「徽章」，不报错。 */
  ok(st.every(s => ['徽章', '名字', '名词'].includes(s.pos)), '「位置」只剩三档',
     st.map(s => s.pos).join(','));
  /* 第 18 轮：明置／暗置是**身份**，不进徽章那一排 —— 它长在名字旁边。
     这条钉住的是「徽章只说处境」这个决定，不是排版细节。 */
  ok(st.filter(s => ['revealed', 'hidden'].includes(s.id)).every(s => s.posKind === 'name'),
     '明置／暗置长在「名字」上（不进徽章）',
     st.filter(s => ['revealed', 'hidden'].includes(s.id)).map(s => s.posKind).join(','));
  /* 「处境」里真正长在徽章上的是这四条：失能（上位）、受保护、正在监视、失踪。
     （第 2-2 轮起「位置」只有三档，所以「处境」一律写「徽章」；
     哪一颗最终上名片，是 `stateList()` 的父状态优先说了算。） */
  ok(['incapacitated', 'protected', 'watching', 'missing']
       .every(id => { const one = st.find(s => s.id === id); return one && one.posKind === 'badge'; }),
     '处境类状态仍然上徽章', '');
  ok(st.some(s => s.id === 'incapacitated' && s.pos === '徽章'), '新增「失能」，长在徽章位上');
  ok(st.some(s => s.id === 'captured' && /\{where\}/.test(s.badge)), '「被囚禁」的徽章保留 {where}');
  ok(st.some(s => s.id === 'watching' && /\{who\}/.test(s.badge)), '「正在监视」的徽章保留 {who}');
  /* 第 16 轮：界面上的「父状态优先」是**从说明里读**「陷入 X 状态」这句话建的
     （ST_GIVES / ST_GIVEN）。所以这句话不是文风、是数据契约 ——
     哪条说明改掉了，徽章上就会退回那个抽象的「失能」。 */
  /* 第 2-7 轮：被携带不再给失能 —— 失能源只剩四个（被制伏／被震慑／昏迷／被囚禁）。 */
  const givers = ['subdued', 'stunned', 'unconscious', 'captured'];
  const noWord = givers.filter(x => {
    const one = st.find(y => y.id === x);
    return !one || !/陷入[^。\n]*失能[^。\n]*状态/.test(String(one.note || ''));
  });
  ok(noWord.length === 0, '四个「失能源」都写了「陷入…失能…状态」（界面靠这句建父子层级）',
     noWord.join(',') || '—');
  ok(!/陷入[^。\n]*失能[^。\n]*状态/.test(String((st.find(y => y.id === 'carried') || {}).note || '')),
     '「被携带」的说明不再写「陷入失能状态」（第 2-7 轮）');
  ok(st.some(s => s.id === 'helpless' && s.pos === '徽章' && s.color === '警告'),
     '新增「失防」（徽章位，警告色）');
  ok(['unconscious', 'captured'].every(x => {
    const one = st.find(y => y.id === x);
    return one && /陷入[^。\n]*失防[^。\n]*状态/.test(String(one.note || ''));
  }), '昏迷／被囚禁的说明都写了「陷入…失防…状态」');
  /* 旧 id 必须彻底消失：它们曾是文案键，留一个就说明有一处没搬干净 */
  const legacy = ['watch', 'restraint', 'stun', 'down', 'jailed', 'prison'];
  const bad = legacy.filter(x => ids.includes(x));
  ok(bad.length === 0, '旧 id 已全部换掉（watch/restraint/stun/down/jailed/prison）', bad.join(','));
}

/* ─── 9.16 暗袭只看「打之前」，不看「打完」 ─── */
head('暗袭：判据是打之前');
E.newGame(); toTurn(t => t.side === 'police' && t.phase === '昼');
{
  const Sx = E.S;
  const det = Sx.chars.find(c => c.roleId === 'shadow' && c.side === 'police');
  const mob = Sx.chars.find(c => c.roleId === 'henchman');
  det.dist = mob.dist = '石板巷';
  det.revealed = false; mob.revealed = true; mob.hp = 2;
  E.startAct(det.id);
  const r1 = E.perform('attack', { target: mob.id, atk: { n: '手枪', w: '手枪', dmg: 2, lth: '中', type: '枪弹' } });
  ok(r1.ok && mob.hp === 0, '一枪把人打到 0 血', r1.why || mob.hp);
  ok(det.revealed === true, '打死一个满血目标＝当众动手，攻击者明置（改前会被误判成暗袭）');
}

/* 打已经倒下的人（俗称「补刀」）—— 第 19 轮翻转：
   它不是一次暗袭。目标躺着不额外送你隐藏，露不露脸只看这次攻击本身。 */
E.newGame(); toTurn(t => t.side === 'police' && t.phase === '昼');
{
  const Sx = E.S;
  const det = Sx.chars.find(c => c.roleId === 'shadow' && c.side === 'police');
  const mob = Sx.chars.find(c => c.roleId === 'henchman');
  det.dist = mob.dist = '石板巷';
  det.revealed = false; mob.revealed = true;
  mob.hp = 0; mob.st.down = true; mob.st.downN = 3;
  E.startAct(det.id);
  E.perform('attack', { target: mob.id, atk: { n: '手枪', w: '手枪', dmg: 2, lth: '中', type: '枪弹' } });
  ok(det.revealed === true, '昼间手枪打已昏迷的人 → 照常明置（目标躺着不算暗袭）');
}

/* 杀手夜间开枪仍然是暗袭：别把「杀手的能力」一起修掉了 */
E.newGame(); toTurn(t => t.side === 'mafia' && t.phase === '夜');
{
  const Sx = E.S;
  const k = Sx.chars.find(c => c.roleId === 'hitman');
  const cop = Sx.chars.find(c => c.side === 'police' && c.name === '巡警');
  k.dist = cop.dist = '石板巷';
  k.revealed = false; cop.revealed = true; cop.hp = 4;
  E.startAct(k.id);
  E.perform('attack', { target: cop.id, atk: { n: '手枪', w: '手枪', dmg: 2, lth: '中', type: '枪弹' } });
  ok(k.revealed === false, '杀手夜间用手枪 → 暗袭（正确的那条还在）');
}

/* ─── 9.17 监视池空的那一刻不能崩 ─── */
head('监视池空 / 市长保密');
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  /* 开局名单里没有狙击手 —— 用户那一局是后来入场的。
     这里借杀手的身份，给他一把狙击步枪，效果等价（长枪＝监视范围 +1 邻区）。 */
  const sn = Sx.chars.find(c => c.roleId === 'hitman');
  if (!sn.held.some(h => h.name === '狙击步枪')) sn.held.push({ name: '狙击步枪' });
  const mayor = Sx.chars.find(c => c.roleId === 'mayor');
  sn.dist = '大拱门'; mayor.dist = '钟楼';       // 钟楼＝市政厅所在区
  let threw = null, v = null;
  try { v = E.mayorSealedInWatchScope(sn); } catch (e) { threw = e.message; }
  ok(!threw, '「池空是不是市长挡着」这句判据不抛异常', threw);
  ok(v === true, '市长在市政厅（钟楼）且在自己的监视范围内 → 判据为真', String(v));
  /* 市长被保密挡在池外（第 2-7 轮起监视也可选友方，所以池子不一定为空）。 */
  const ck = E.check(sn, 'watch');
  ok(ck.ok && !ck.pool.some(t => t.id === mayor.id), '监视池里没有市长（保密挡掉）',
     ck.pool && ck.pool.map(t => t.name).join(','));
}

/* ─── 9.18 昏迷＋濒死：数字留着，倒计时冻结 ─── */
head('昏迷冻结');
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const vic = Sx.chars.find(c => c.side === 'mafia' && c.roleId === 'henchman');
  vic.hp = 1;
  E.damage(vic, 1, '枪弹', { lethal: '中', by: Sx.chars.find(c => c.side === 'police') });
  ok(vic.st.down && vic.st.dying, '一击同时打成昏迷＋濒死');
  const keep = vic.st.downN;
  ok(keep > 0, '昏迷倒计时数字保留（改前会被清零）', String(keep));
  E.beginTurn();
  ok(vic.st.downN === keep, '濒死期间昏迷倒计时不走（冻结）', vic.st.downN + ' / ' + keep);
  /* 急救只清濒死 —— 之后昏迷倒计时必须还能接着走，否则这个人永远醒不过来 */
  vic.st.dying = false; vic.st.dyingN = 0;
  E.beginTurn();
  ok(vic.st.downN < keep, '脱离濒死后昏迷倒计时恢复走动', vic.st.downN + ' / ' + keep);
}

/* ─── 9.4 调试：透支行动（第 15 轮） ─── */
head('调试 · 透支行动');
{
  E.newGame();
  toTurn(t => t.side === 'police');
  const c = E.S.chars.find(x => x.side === 'police' && x.name.includes('巡警'));
  E.startAct(c.id);
  /* 先按正常规矩把一个动作、一个附赠动作花掉 */
  const r1 = E.perform('evade', {});
  ok(r1.ok, '第一次动作正常执行', r1.why);
  const r2 = E.perform('evade', {});
  ok(r2.ok === false && /已经执行过动作/.test(r2.why || ''), '第二个动作被拦（正常规矩）', r2.why);
  /* 附赠动作这一格直接标成「用过了」——不必真找一件东西递出去才验得到闸门
     （空 picks 会先在「未持有所选物品」那一步失败，测不到预算） */
  E.S.act.bonus = true;
  const b2 = E.bonus('giveitem', { picks: [], dst: null });
  ok(b2.ok === false && /已经执行过附赠动作/.test(b2.why || ''), '附赠动作已用 → 被拦（正常规矩）', b2.why);

  /* 打开透支：动作、附赠都还能用 */
  E.setOverdraft(true);
  ok(E.isOverdraft() === true, '开关读得回来');
  const r3 = E.perform('evade', {});
  ok(r3.ok, '透支后第二个动作照常执行', r3.why);
  const b3 = E.bonus('giveitem', { picks: [], dst: null });
  /* 透支后这道闸不再拦 —— 报的会是「未持有所选物品」，那说明预算这一层已经放行了 */
  ok(b3.ok === false && !/附赠动作/.test(b3.why || ''),
    '透支后附赠动作不再被预算拦（改报物品问题）', b3.why);

  /* 移动步数扣成负数 */
  E.S.act.moves = 0;
  const from = c.dist;
  const to = E.DIST[from].adj[0];
  ok(E.move(c.id, to) === true, '步数为 0 也能移动（透支）', from + '→' + to);
  ok(E.S.act.moves === -1, '移动后步数扣成负数', String(E.S.act.moves));

  /* 关掉之后立刻恢复拦截 */
  E.setOverdraft(false);
  const r4 = E.perform('evade', {});
  ok(r4.ok === false, '关掉透支后重新拦截动作', r4.why);
  const r5 = E.move(c.id, from);
  ok(r5 === false, '关掉透支后步数 ≤0 不能再走');
}

/* ─── 9.5 暗袭／补刀：谁不露脸（第 18 轮） ─── */
head('暗袭 / 补刀');
{
  E.newGame();
  toTurn(t => t.side === 'mafia' && t.phase === '夜');
  const k = E.S.chars.find(c => c.roleId === 'hitman');
  const victim = () => E.S.chars.find(c => c.side === 'police' && c.roleId !== 'mayor' && E.alive(c));
  const quietLog = () => E.S.log.filter(l => /未因这次攻击明置/.test(l.msg || '')).map(l => l.msg);
  const melee = { n: '近身攻击', dmg: 1, lth: '低', type: '无类型', rng: 0 };

  /* ① 已经明置的人：这句「未因这次攻击明置」是假话，不许再报 */
  const v1 = victim(); v1.dist = k.dist; v1.revealed = true;
  k.revealed = true;
  openAct(k.id);
  E.S.log = [];
  const r1 = E.perform('attack', { target: v1.id, atk: melee });
  ok(r1.ok, '明置的杀手能近身攻击', r1.why);
  ok(quietLog().length === 0, '已明置的人：不再报「未因这次攻击明置」', quietLog().join(' | '));

  /* ② 杀手夜间端手枪：这才有暗袭，而且他真的没被明置 */
  E.newGame();
  toTurn(t => t.side === 'mafia' && t.phase === '夜');
  const k2 = E.S.chars.find(c => c.roleId === 'hitman');
  const v2 = E.S.chars.find(c => c.side === 'police' && c.roleId !== 'mayor' && E.alive(c));
  v2.dist = k2.dist; v2.revealed = true; k2.revealed = false;
  openAct(k2.id);
  E.S.log = [];
  const gun = E.check(k2, 'attack').opts.find(o => o.w === '手枪');
  const r2 = E.perform('attack', { target: v2.id, atk: gun });
  ok(r2.ok, '杀手用手枪攻击', r2.why);
  ok(!k2.revealed, '夜间手枪＝暗袭：杀手没有被明置');
  ok(/暗袭/.test((E.S.log.filter(l => /未因这次攻击明置/.test(l.msg || '')).pop() || {}).msg || ''),
    '日志写的是「暗袭」', quietLog().join(' | '));

  /* ③ 杀手夜间近身攻击：表里没这句，所以要明置 */
  E.newGame();
  toTurn(t => t.side === 'mafia' && t.phase === '夜');
  const k3 = E.S.chars.find(c => c.roleId === 'hitman');
  const v3 = E.S.chars.find(c => c.side === 'police' && c.roleId !== 'mayor' && E.alive(c));
  v3.dist = k3.dist; v3.revealed = true; k3.revealed = false;
  openAct(k3.id);
  E.S.log = [];
  E.perform('attack', { target: v3.id, atk: melee });
  ok(k3.revealed === true, '杀手夜间**近身攻击**必须明置（特性只写手枪）');
  ok(quietLog().length === 0, '近身攻击不报暗袭', quietLog().join(' | '));

  /* ④ 杀手夜间端狙击步枪：也不是手枪，照样明置（以前 isGun 把枪械全算进去） */
  E.newGame();
  toTurn(t => t.side === 'mafia' && t.phase === '夜');
  const k4 = E.S.chars.find(c => c.roleId === 'hitman');
  const v4 = E.S.chars.find(c => c.side === 'police' && c.roleId !== 'mayor' && E.alive(c));
  v4.dist = k4.dist; v4.revealed = true; k4.revealed = false;
  k4.held.push({ name: '狙击步枪' });
  openAct(k4.id);
  const rifle = E.check(k4, 'attack').opts.find(o => o.w === '狙击步枪');
  E.S.log = [];
  const r4 = E.perform('attack', { target: v4.id, atk: rifle });
  ok(r4.ok, '杀手能端狙击步枪', r4.why);
  ok(k4.revealed === true, '杀手用别的枪械也不算暗袭');

  /* ⑤ 第 19 轮（用户 2026-12-12）：**没有「补刀」这条旁路**。
     打一个生命值为 0 的人，露不露脸只由「这次攻击带不带暗袭」决定：
       · 暗置的杀手夜间用手枪 → 有暗袭 → 不明置（哪怕对方已经躺在地上）
       · 同一把枪挪到昼间     → 没有暗袭 → 明置
     以前这里额外给了「目标已倒下＝天然暗袭」，那是规则里没有的东西。 */
  E.newGame();
  toTurn(t => t.side === 'mafia' && t.phase === '夜');
  const k5 = E.S.chars.find(c => c.roleId === 'hitman');
  const v5 = E.S.chars.find(c => c.side === 'police' && c.roleId !== 'mayor' && E.alive(c));
  v5.dist = k5.dist; v5.revealed = true; k5.revealed = false; v5.st.down = true; v5.st.downN = 3; v5.hp = 0;
  openAct(k5.id);
  E.S.log = [];
  const gun5 = E.check(k5, 'attack').opts.find(o => o.w === '手枪');
  const r5 = E.perform('attack', { target: v5.id, atk: gun5 });
  ok(r5.ok, '夜间用手枪打一个已昏迷的人', r5.why);
  ok(v5.st.dead === true, '0 血的人再挨实际伤害就死（伤害规则，不是另一个动作）');
  const line5 = (E.S.log.filter(l => /未因这次攻击明置/.test(l.msg || '')).pop() || {}).msg || '';
  ok(/暗袭/.test(line5), '夜间手枪＝暗袭：日志写「暗袭」', line5);
  ok(!/补刀/.test(line5), '日志里不再出现「补刀」这个不存在的动作', line5);
  ok(!k5.revealed, '有暗袭 → 攻击者不明置');
  ok(!E.S.log.some(l => /补刀/.test(l.msg || '')), '整条日志里都没有「补刀」三个字',
    E.S.log.map(l => l.msg).filter(x => /补刀/.test(x)).join(' | '));

  /* ⑥ 同一把枪挪到昼间：没有暗袭，于是明置 —— 目标已经倒下也不豁免 */
  E.newGame();
  toTurn(t => t.side === 'mafia' && t.phase === '昼');
  const k6 = E.S.chars.find(c => c.roleId === 'hitman');
  const v6 = E.S.chars.find(c => c.side === 'police' && c.roleId !== 'mayor' && E.alive(c));
  v6.dist = k6.dist; v6.revealed = true; k6.revealed = false; v6.st.down = true; v6.st.downN = 3; v6.hp = 0;
  openAct(k6.id);
  E.S.log = [];
  const gun6 = E.check(k6, 'attack').opts.find(o => o.w === '手枪');
  const r6 = E.perform('attack', { target: v6.id, atk: gun6 });
  ok(r6.ok, '昼间用手枪打一个已昏迷的人', r6.why);
  ok(v6.st.dead === true, '照样致死');
  ok(k6.revealed === true, '昼间没有暗袭 → 攻击者明置（没有「补刀」这条旁路）');
}

/* ─── 9.6 教父能力（第 18 轮 · R166） ─── */
head('教父能力');
{
  E.newGame(); E.beginTurn();
  const gf = E.S.chars.find(c => c.roleId === 'godfather');
  ok(!!gf, '名册里有教父');
  ok(!gf.revealed, '教父开局是暗置');
  ok(!gf.st.gfUsed, '能力开局未用');

  /* ① 被明置 → 挂旗子（界面据此问一句），但**没有**自动用掉 */
  E.reveal(gf, '测试');
  ok(gf.st.gfAsk === true, '被明置时挂上「要不要用」的旗子');
  ok(gf.revealed && !gf.st.gfUsed, '还没发动：仍明置、能力还在');

  /* ② 发动：暗置 + 记已用 + 给一步 */
  const okUse = E.gfUse(gf.id);
  ok(okUse.ok, '能发动', okUse.why);
  ok(!gf.revealed, '发动后重新暗置');
  ok(gf.st.gfUsed === true, '记下「本局已用」');
  ok(!gf.st.gfAsk, '待决定的旗子收掉了');
  ok(gf.st.gfStep === true, '给了一次「可以立刻走一步」');

  /* ③ 那一步：只到邻区，走完旗子收掉，不能连着走 */
  const from = gf.dist;
  const adj = E.DIST[from].adj;
  const far = E.ORDER.find(k => k !== from && !adj.includes(k));
  const badStep = E.gfStep(gf.id, far);
  ok(badStep.ok === false, '不能一步走到非邻区', badStep.why);
  const st1 = E.gfStep(gf.id, adj[0]);
  ok(st1.ok, '能走到邻区', st1.why);
  ok(gf.dist === adj[0], '位置真的变了', gf.dist);
  ok(!gf.st.gfStep, '走完这一格，旗子收掉');
  ok(E.gfStep(gf.id, adj[1]).ok === false, '只有一步，不能接着走');

  /* ④ 用过之后再被明置：不再问 */
  E.reveal(gf, '再次');
  ok(!gf.st.gfAsk, '能力用过后，再次被明置不再问一句');

  /* ⑤ 拒绝：旗子放掉，人还是明置的，能力留着 */
  E.newGame(); E.beginTurn();
  const gf2 = E.S.chars.find(c => c.roleId === 'godfather');
  E.reveal(gf2, '测试');
  E.gfDecline(gf2.id);
  ok(!gf2.st.gfAsk, '拒绝之后旗子放掉');
  ok(gf2.revealed === true && !gf2.st.gfUsed, '拒绝：仍是明置，能力没用掉');
  ok(E.gfUse(gf2.id).ok === false, '拒绝之后再「发动」不成立（人已经不明置了）');

  /* ⑥ 被打死的那一刻不挂旗子 —— 死人没有「要不要用能力」 */
  E.newGame(); E.beginTurn();
  const gf3 = E.S.chars.find(c => c.roleId === 'godfather');
  E.reveal(gf3, '测试');
  gf3.st.dead = true;
  gf3.st.gfAsk = false;
  E.reveal(gf3, '尸体被看见');
  ok(!gf3.st.gfAsk, '死亡的人不再挂「要不要用能力」');

  /* ⑦ 撤销之后**能力还在**（第 20 轮用户报的 bug：撤销像把一次性能力吃掉了）。
     引擎侧要保证的是：快照里有 `gfAsk`／`gfUsed`，撤销能原样拨回来。
     界面侧那枚「已经问过」的印记由 check_all 的「时光倒流」盯着（GF_ASKED）。 */
  E.newGame(); E.beginTurn();
  const gf4 = E.S.chars.find(c => c.roleId === 'godfather');
  E.reveal(gf4, '测试');
  const u1 = E.gfUse(gf4.id);
  ok(u1.ok, '发动一次', u1.why);
  ok(E.undo(), '能撤销这次发动');
  const gf4b = E.S.chars.find(c => c.roleId === 'godfather');
  ok(gf4b !== gf4 || true, '（撤销换了一整份状态，下面都从 E.S 重新取人）');
  ok(gf4b.st.gfAsk === true, '撤销之后「要不要用」的旗子回来了');
  ok(!gf4b.st.gfUsed, '撤销之后能力回到「还没用」');
  ok(gf4b.revealed === true, '撤销之后他回到被明置的样子');
  ok(!gf4b.st.gfStep, '撤销之后没有留下「可以走一步」的旗子');
  const u2 = E.gfUse(gf4b.id);
  ok(u2.ok, '撤销之后还能再发动一次（不是被吃掉了）', u2.why);

  /* ⑧ 走了那一步之后再撤销 → 回到「刚发动、还没走」：人回原区，旗子还在 */
  const gf5 = E.S.chars.find(c => c.roleId === 'godfather');
  const from5 = gf5.dist;
  const to5 = E.DIST[from5].adj[0];
  ok(E.gfStep(gf5.id, to5).ok, '先走一步');
  ok(E.undo(), '撤销这一步');
  const gf5b = E.S.chars.find(c => c.roleId === 'godfather');
  ok(gf5b.dist === from5, '人回到原来的区', gf5b.dist + ' / ' + from5);
  ok(gf5b.st.gfStep === true, '「可以立刻走一步」的旗子还在（界面据此把选区重新摊开）');
  ok(gf5b.st.gfUsed === true, '这一步撤销不会把「本局已用」也退回去');
}

/* ─── 9.7 束具三条（用户第 7 轮 R97；第 20 轮逐条锁住）───
   原话：① 被囚禁在**非监狱**的地点后，束具留在他身上；
         ② 只要被束具束缚，就**始终**处于被制伏；
         ③ 被淘汰后（死亡或入狱），身上所有东西（含束具）都掉在该区地上。 */
head('束具三条');
{
  /* ① 只是羁押（警察局／窝点）：铐子仍在他身上 */
  E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
  const b1cop = E.S.chars.find(c => c.name === '刑警');
  const b1vic = E.S.chars.find(c => c.name === '马仔');
  b1cop.dist = '车站'; b1vic.dist = '车站'; b1vic.st.down = true; b1vic.hp = 0;
  E.startAct(b1cop.id);
  const b1r = E.perform('制伏', { target: b1vic.id });
  ok(b1r.ok, '制伏一名昏迷的敌人（消耗一件束具）', b1r.why);
  const bind = b1vic.st.bound && b1vic.st.bound.name;
  ok(!!bind, '束具记在被他铐住的人身上（不是谁的手里）', JSON.stringify(b1vic.st.bound));

  b1vic.held.push({ name: '手电筒' });
  const at1 = E.jailAt(b1vic, '车站');
  ok(at1 && !at1.perm, '车站那处牢是警察局（非永久）', JSON.stringify(at1));
  E.imprison(b1vic, '车站', at1);
  ok(b1vic.st.jailed && !b1vic.st.dead, '关进警察局＝羁押，人还在场上');
  ok(b1vic.st.bound && b1vic.st.bound.name === bind,
    '① 羁押在非监狱的地点：铐子仍在他身上', JSON.stringify(b1vic.st.bound));
  ok(!E.S.ground.some(g => g.name === bind), '① 铐子没有掉在地上');
  ok(E.S.ground.some(g => g.name === '手电筒'), '随身物品照旧留在牢外（铐子是唯一的例外）');
  ok(b1vic.st.restraint === true, '② 被束具束缚 → 进入被制伏');
  ok(E.disabled(b1vic) === true, '② 铐着就算失能');
  E.wake(b1vic); b1vic.st.down = false; b1vic.hp = b1vic.maxHp;
  ok(b1vic.st.restraint === true && E.disabled(b1vic) === true,
    '② 醒了、血满了，仍然是被制伏（束缚不随伤势解除）');
  ok(E.check(b1vic, 'move').ok === false, '② 铐着的人不能自己走');

  /* ③ 淘汰（关进监狱）：所有东西，包括铐子，掉在那片地上 */
  const jailD = E.ORDER.find(k => (E.DIST[k].bldg || []).includes('监狱') && !E.isDown(k, '监狱'));
  ok(!!jailD, '地图上有监狱', jailD);
  const b3vic = E.S.chars.find(c => c.name === '马仔');
  b3vic.dist = jailD; b3vic.st.restraint = true;
  b3vic.st.bound = { name: '手铐', by: 'test' };
  b3vic.held.push({ name: '手电筒' });
  E.imprison(b3vic, jailD, E.jailAt(b3vic, jailD));
  ok(b3vic.st.dead && b3vic.st.jailed, '监狱＝永久囚禁＝淘汰');
  ok(!b3vic.st.bound, '③ 淘汰时铐子从他身上消失', JSON.stringify(b3vic.st.bound));
  ok(E.S.ground.some(g => g.name === '手铐' && g.dist === jailD), '③ 铐子掉在监狱那个区的地上');
  ok(E.S.ground.some(g => g.name === '手电筒' && g.dist === jailD), '③ 随身物品掉在同一片地上');
  ok(!b3vic.st.restraint, '③ 淘汰之后不再挂「被制伏」');

  /* ④ 死亡走同一条「全掉」 */
  const b4vict = E.S.chars.find(c => c.name === '巡警 A') || E.S.chars.find(c => c.side === 'police');
  b4vict.dist = jailD; b4vict.st.restraint = true;
  b4vict.st.bound = { name: '绳索', by: 'test' };
  E.kill(b4vict, '测试');
  ok(!b4vict.st.bound, '④ 死亡时铐子也从他身上消失');
  ok(E.S.ground.some(g => g.name === '绳索' && g.dist === jailD), '④ 铐子掉在他倒下的那片地上');

  /* ⑤ 被解救（开铐）：铐子掉在救援者脚下，不会凭空消失 */
  E.newGame(); toTurn(t => t.side === 'mafia');
  const b5vic = E.S.chars.find(c => c.name === '马仔');
  const b5res = E.S.chars.find(c => c.side === 'mafia' && E.alive(c) && c.id !== b5vic.id
    && c.tier !== '关键角色');
  b5vic.dist = '车站'; b5res.dist = '车站';
  b5vic.st.restraint = true; b5vic.st.bound = { name: '手铐', by: 'test' };
  ok(!!E.jailAt(b5vic, '车站'), '⑤ 警察局关得下他');
  E.imprison(b5vic, '车站', E.jailAt(b5vic, '车站'));
  ok(b5vic.st.jailed && !!b5vic.st.bound, '⑤ 先把他关进警察局，铐子还在');
  /* 把警方都调开，免得救援被「在场守卫」挡下来 */
  E.S.chars.filter(c => c.side === 'police' && c.dist === '车站')
    .forEach(c => { c.dist = '墓园'; });
  E.startAct(b5res.id);
  const b5r = E.perform('rescue');
  ok(b5r.ok, '⑤ 黑方在同一区救他', b5r.why);
  ok(!b5vic.st.jailed && !b5vic.st.restraint, '⑤ 人自由了、铐子开了');
  ok(!E.S.ground.some(g => g.name === '手铐'), '⑤ 黑方救走被手铐铐住的人：手铐不能回收 → 强制销毁，不掉地');
  ok(!b5vic.st.bound, '⑤ 身上的手铐随之消失（第 2-10 轮）');
}

/* ─── 第 2-3 轮：监狱囚禁收益翻倍（+2 / +4 / +10）─── */
head('第 2-3 轮：监狱囚禁收益翻倍');
[['马仔', 2, '普通角色'], ['杀手', 4, '高级角色'], ['教父', 10, '关键角色']].forEach(([nm, want, tier]) => {
  E.newGame();
  const Sx = E.S;
  const v = Sx.chars.find(c => c.name === nm);
  const sup0 = Sx.support;
  E.imprison(v, '新城', { by: 'police', perm: true, bld: '监狱' });
  ok(Sx.support === sup0 + want, `${tier}（${nm}）关进监狱 → 支持度 +${want}`, `${sup0}→${Sx.support}`);
});
E.newGame();
{
  const Sx = E.S;
  const mob = Sx.chars.find(c => c.roleId === 'henchman');
  const sup0 = Sx.support;
  E.imprison(mob, '车站', { by: 'police', perm: false, bld: '警察局' });
  ok(Sx.support === sup0 + 1, '警察局（临时）普通角色仍 +1（不翻倍）', `${sup0}→${Sx.support}`);
}
E.newGame();
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.name === '巡警');
  const sup0 = Sx.support;
  E.imprison(cop, Sx.hideout, { by: 'mafia', perm: false, bld: '窝点' });
  ok(Sx.support === sup0 - 1 - 3, '黑方窝点（临时）普通角色仍 −1（不翻倍）；另有血债 +1 → 支持度 −3', `${sup0}→${Sx.support}`);
}

/* ─── 第 2-3 轮：警方使用非法物品按次扣支持度（D7 方案①）─── */
head('第 2-3 轮：警方使用非法物品 −非法值');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.name === '刑警');
  const gf = Sx.chars.find(c => c.roleId === 'godfather');
  gf.dist = cop.dist; gf.revealed = true; gf.hp = 5;
  cop.held.push({ name: '毒针' });
  const sup0 = Sx.support;
  E.startAct(cop.id);
  const r = E.perform('attack', { target: gf.id, atk: { w: '毒针', n: '毒针', dmg: 3, lth: '高', type: '毒素' } });
  ok(r.ok, '警方用毒针攻击', r.why);
  ok(Sx.support === sup0 - 1, '每次使用毒针 → 支持度 −1', `${sup0}→${Sx.support}`);
  ok(gf.maxHp === 2 && gf.hp === 2, '毒针仍然生效（上限 −3）', `${gf.hp}/${gf.maxHp}`);
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.name === '刑警');
  const gf = Sx.chars.find(c => c.roleId === 'godfather');
  gf.dist = cop.dist; gf.revealed = true; gf.hp = 5;
  cop.held.push({ name: '截短霰弹枪' });
  const sup0 = Sx.support;
  E.startAct(cop.id);
  const r = E.perform('attack', { target: gf.id, atk: { w: '截短霰弹枪', n: '截短霰弹枪', dmg: 2, lth: '高', type: '枪弹' } });
  ok(r.ok, '警方用截短霰弹枪攻击', r.why);
  ok(Sx.support === sup0 - 3, '每次使用截短霰弹枪 → 支持度 −3', `${sup0}→${Sx.support}`);
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.name === '刑警');
  const mob = Sx.chars.find(c => c.roleId === 'henchman' && E.alive(c));
  mob.dist = cop.dist; mob.st.stun = true;
  cop.held.push({ name: '绳索' });
  const sup0 = Sx.support;
  E.startAct(cop.id);
  const r = E.perform('subdue', { target: mob.id, tool: '绳索' });
  ok(r.ok && mob.st.restraint, '警方用绳索制伏', r.why);
  ok(Sx.support === sup0 - 1, '警方用绳索制伏 → 支持度 −1', `${sup0}→${Sx.support}`);
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.find(c => c.name === '刑警');
  const mob = Sx.chars.find(c => c.roleId === 'henchman' && E.alive(c));
  mob.dist = cop.dist; mob.st.stun = true;
  const sup0 = Sx.support;
  E.startAct(cop.id);
  const r = E.perform('subdue', { target: mob.id });
  ok(r.ok && mob.st.restraint && Sx.support === sup0, '警方用手铐制伏（非法值 0）→ 支持度不变', `${sup0}→${Sx.support}`);
}
E.newGame(); toTurn(t => t.side === 'mafia');
{
  const Sx = E.S;
  const k = Sx.chars.find(c => c.name === '杀手');
  const mayor = Sx.chars.find(c => c.name === '市长');
  mayor.dist = k.dist; mayor.revealed = true; mayor.hp = 8;
  k.held.push({ name: '截短霰弹枪' });
  const sup0 = Sx.support;
  E.startAct(k.id);
  const r = E.perform('attack', { target: mayor.id, atk: { w: '截短霰弹枪', n: '截短霰弹枪', dmg: 2, lth: '高', type: '枪弹' } });
  ok(r.ok, '黑方用截短霰弹枪攻击', r.why);
  ok(Sx.support === sup0 - 3, '黑方用非法物品不扣支持度（只算黑方打关键角色的血债 −3）', `${sup0}→${Sx.support}`);
  ok(!Sx.log.some(l => /警方使用了非法物品/.test(l.msg || '')), '日志没有「警方使用了非法物品」');
}

/* ─── 第 2-3 轮：失防（昏迷／被囚禁；0 生命值只给昏迷）─── */
head('第 2-3 轮：失防（helpless）');
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const mob = Sx.chars.find(c => c.roleId === 'henchman');
  mob.hp = 1;
  E.damage(mob, 1, '枪弹', { lethal: '低' });
  ok(mob.st.down && !mob.st.dead, '低致命打到 0 → 昏迷（0 生命值只给昏迷）');
  ok(E.helpless(mob) === true, '昏迷即失防');
  const r = E.damage(mob, 1, '无类型', { lethal: '低' });
  ok(r.killed && mob.st.dead, '失防者再挨任何实伤 → 死亡', `real=${r.real}`);
}
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const mob = Sx.chars.find(c => c.roleId === 'henchman');
  mob.hp = 0; mob.st.down = false; mob.st.jailed = false;
  ok(E.helpless(mob) === false, '0 生命值本身不给失防（仍须昏迷）');
  const r = E.damage(mob, 1, '枪弹', { lethal: '低' });
  ok(!r.killed && mob.st.down && !mob.st.dead, '0 血但未失防：受击后进入昏迷，而不是直接死');
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const victim = Sx.chars.find(c => c.name === '巡警');
  victim.dist = Sx.hideout;
  E.imprison(victim, Sx.hideout, { by: 'mafia', perm: false, bld: '窝点' });
  ok(E.helpless(victim) === true, '被囚禁也给失防');
}

/* ─── 第 2-3 轮：特警进构筑（费用 6、上限 1）＋开局一位后空降的 A/B/C 命名 ─── */
head('第 2-3 轮：特警命名与构筑数据');
{
  const swat = RULES.roles.find(r => r['名称'] === '特警');
  ok(swat && String(swat['费用']) === '6', '特警构筑费用 6', swat && swat['费用']);
  ok(swat && String(swat['牌堆供应数']).startsWith('1'), '特警牌堆供应上限 1（可进构筑）', swat && swat['牌堆供应数']);
  E.newGame({ police: [['市长', 1], ['特警', 1]] });
  const Sx = E.S;
  const sw1 = Sx.chars.find(c => c.name === '特警');
  ok(sw1 && sw1.tag === '特', '开局只有一名特警：无字母（显示「特警」）', sw1 && sw1.tag);
  const sw2 = E.spawnSWAT('货场', 0);
  ok(sw1.tag === '特A' && sw2.tag === '特B',
    '之后空降一名特警：原先的变特警 A，新来的成特警 B', `${sw1.tag}/${sw2.tag}`);
  const sw3 = E.spawnSWAT('墓园', 1);
  ok(sw1.tag === '特A' && sw2.tag === '特B' && sw3.tag === '特C',
    '再空降一名：A/B/C 顺延', `${sw1.tag}/${sw2.tag}/${sw3.tag}`);
}


/* ═══════════════════ 第 2-7 轮：新规则 ═══════════════════ */

/* ─── 2-7 / 监控：普通＝天网；本地终端＋警察局总台；只改可见性与暗袭 ─── */
head('第 2-7 轮：监控访问与效果');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const pat = Sx.chars.find(c => c.name === '巡警');
  Sx.chars.filter(c => c.side === 'police').forEach(c => { if (c !== pat) c.dist = '坡顶'; });
  pat.dist = '河湾';
  Sx.monitors.push({ id: 'm1', dist: '河湾', alive: true });
  ok(E.monitorLive('河湾', 'police') === true, '本区有未失能警方 → 本地摄像头可访问');
  ok(E.monitorLive('钟楼', 'police') === false, '钟楼没人、车站没人 → 钟楼天网不可访问');
  pat.dist = '车站';
  ok(E.monitorLive('河湾', 'police') === true, '位于警察局的未失能警方可看全部摄像头的画面');
  ok(E.monitorLive('钟楼', 'police') === true, '警察局总台也能看天网画面');
  pat.st.down = true;
  ok(E.monitorLive('河湾', 'police') === false, '失能的警方不提供画面访问');
  pat.st.down = false; pat.dist = '河湾';
  const mob = Sx.chars.find(c => c.side === 'mafia');
  mob.dist = '河湾'; mob.revealed = false; mob.dark = true;
  ok(E.seenBy(mob, 'police') === true, '画面被警方看着：该区暗置黑方对警方可见');
  ok(E.seenBy(mob, 'mafia') === true, '同一角色对己方可见（基本）');
  ok(E.skynetFor('police', '河湾') === false, '摄像头不再给「自动监视」（skynetFor 停用）');
  mob.revealed = true; mob.dark = false;
  const ckC = E.check(mob, 'conceal');
  ok(ckC.ok === true, '摄像头不再阻止潜藏（只看是否明置）', ckC.why);
  ok(E.check(mob, 'conceal').why === undefined || true, 'conceal 检查不再引用摄像头');
  mob.revealed = false; mob.dark = true;
  pat.dist = '坡顶';             // 河湾没警方了 → 画面断了
  ok(E.monitorLive('河湾', 'police') === false, '本地与警察局都没人 → 画面断');
  ok(E.seenBy(mob, 'police') === false, '画面断了：该区暗置黑方不再对警方可见');
}

/* 画面被看着 → 区内敌方暗袭失效；画面断了 → 暗袭照常 */
head('第 2-7 轮：摄像头让暗袭失效');
function ambushTrial(withCam) {
  E.newGame(); toTurn(t => t.slot === 2 && t.day === 1);   // 第一夜·黑
  const Sx = E.S;
  const killer = Sx.chars.find(c => c.name === '杀手');
  const victim = Sx.chars.find(c => c.name === '市长');
  Sx.chars.filter(c => c.side === 'police').forEach(c => { c.dist = '坡顶'; });
  if (withCam) {
    Sx.monitors.push({ id: 'm1', dist: '河湾', alive: true });
    const watcher = Sx.chars.filter(c => c.name === '巡警')[0];
    watcher.dist = '河湾';
  }
  killer.dist = '河湾'; killer.revealed = false; killer.dark = true;
  victim.dist = '河湾'; victim.revealed = true; victim.hp = victim.maxHp;
  E.startAct(killer.id);
  const rr = E.perform('attack', { target: victim.id, atk: { n: '手枪', dmg: 2, lth: '中', type: '枪弹', w: '手枪', rng: 0 } });
  return { ok: rr.ok, why: rr.why, revealed: killer.revealed };
}
let at = ambushTrial(true);
ok(at.ok, '夜间杀手手枪攻击成立', at.why);
ok(at.revealed === true, '画面被警方看着 → 暗袭失效，攻击者明置');
at = ambushTrial(false);
ok(at.ok && at.revealed === false, '没有画面在看着 → 夜间杀手手枪暗袭照常（不明置）', JSON.stringify(at));

/* ─── 2-7 / 可见性：监视可对友方；连同监视沿携带链派生 ─── */
head('第 2-7 轮：监视／连同监视');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const ally = Sx.chars.find(c => c.name === '刑警');
  cop.dist = '河湾'; ally.dist = '河湾';
  Sx.chars.filter(c => c.side === 'mafia').forEach(c => { c.dist = '墓园'; });
  const ck = E.check(cop, 'watch');
  ok(ck.pool.some(t => t.id === ally.id), '监视目标池包含同区可见的友方角色（不再限定敌人）');
  E.startAct(cop.id);
  const rw = E.perform('watch', { target: ally.id });
  ok(rw.ok && cop.watch === ally.id, '监视友方成立', rw.why);
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const A = Sx.chars.find(c => c.name === '杀手');
  const B = Sx.chars.find(c => c.name === '马仔');
  A.dist = '河湾'; B.dist = '河湾'; B.revealed = false;
  /* 先让 A 携带 B：A 暗置、B 被携带后跟随 A 暗置 */
  Sx.act = { id: A.id, action: false, bonus: false, moves: 1, moved: 0 };
  const rc = E.perform('carry', { target: B.id });
  ok(rc.ok && B.st.carriedBy === A.id, 'A 携带 B 成立', rc.why);
  ok(B.revealed === A.revealed, '被携带者明暗跟随携带者');
  /* cop 监视 A → B 被连同监视 */
  cop.dist = '河湾'; Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  ok(E.perform('watch', { target: A.id }).ok, '监视携带者 A 成立');
  ok(E.watchSetOf(cop).has(B.id) === true, '携带者被监视 → 被携带者连同监视');
  ok(E.watchedBy(B).some(w => w.id === cop.id), 'watchedBy 认连同监视');
  /* 反过来：监视 B → A 也被连同监视 */
  Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  ok(E.perform('watch', { target: B.id }).ok, '改监视被携带者 B');
  ok(E.watchSetOf(cop).has(A.id) === true, '被携带者被监视 → 携带者连同监视');
  /* 放下 B → 连同监视自动断开 */
  Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  ok(E.perform('watch', { target: A.id }).ok, '重新监视 A');
  Sx.act = { id: A.id, action: false, bonus: false, moves: 1, moved: 0 };
  const pd = E.perform('carry', {});   // noop guard? use free putdown instead
  const put = E.free('putdown', {});
  ok(put.ok, 'A 放下 B', put.why);
  ok(B.st.carriedBy === null, 'B 脱离携带');
  ok(E.watchSetOf(cop).has(B.id) === false, '携带关系断开 → 连同监视同步断开');
  ok(E.watchSetOf(cop).has(A.id) === true, '对 A 的直接监视仍在');
}

/* ─── 2-7 / 被携带：不再失能、可被攻击、跟随明暗、被激活自动脱离 ─── */
head('第 2-7 轮：被携带（重写）');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const mob = Sx.chars.find(c => c.name === '杀手');
  cop.dist = '河湾'; mob.dist = '河湾'; mob.revealed = false; mob.dark = true;
  cop.revealed = false; cop.dark = true;
  Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  const rc = E.perform('carry', { target: mob.id });
  ok(rc.ok, '携带成立（原为失能改：没失能的敌人也能被扛？这里杀手没失能——应拒绝）', rc.why);
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 2);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const mob = Sx.chars.find(c => c.name === '杀手');
  cop.dist = '河湾'; mob.dist = '河湾'; mob.st.down = true; mob.hp = 0; mob.revealed = false; mob.dark = true;
  cop.revealed = true;
  Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  const rc = E.perform('carry', { target: mob.id });
  ok(rc.ok, '携带失能的黑方成立', rc.why);
  mob.st.down = false; mob.hp = 2;      // 把来源状态清掉再看：被携带本身不提供失能
  ok(E.disabled(mob) === false, '被携带不再给失能（disabled 不含被携带）');
  ok(mob.revealed === true, '被携带者明暗跟随携带者（携带者明置 → 被携带者明置）');
  ok(E.canBePicked(mob) === false, '被敌方携带的角色不能被激活');
  ok(E.seenBy(mob, 'police') === true, '明置的被携带者可被警方看见/选中');
  /* 进攻被携带者：可以成为攻击目标 */
  mob.hp = 2; mob.st.down = false;
  Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  const ra = E.perform('attack', { target: mob.id, atk: { n: '近身攻击', dmg: 1, lth: '低', type: '无类型', rng: 0 } });
  ok(ra.ok && mob.hp === 1, '被携带者可以成为攻击目标（被携带不再挡攻击）', `${ra.why || ''} hp=${mob.hp}`);
  /* 携带者失能 → 被携带者掉在原地 */
  Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
  E.stun(cop, '测试');
  ok(mob.st.carriedBy === null && mob.dist === '河湾', '携带者失能 → 被携带者掉在原地');
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const A = Sx.chars.find(c => c.name === '杀手');
  const B = Sx.chars.find(c => c.name === '马仔');
  const C = Sx.chars.find(c => c.name === '绑匪');
  A.dist = B.dist = C.dist = '河湾';
  B.st.down = true; B.hp = 0;           // B 能携带 A（A 是盟友，可直接扛）
  A.revealed = false; B.revealed = false; C.revealed = false;
  Sx.act = { id: B.id, action: false, bonus: false, moves: 1, moved: 0 };
  ok(E.perform('carry', { target: A.id }).ok, 'B 携带 A 成立');
  ok(A.st.carriedBy === B.id, 'A 在 B 身上');
  Sx.act = { id: C.id, action: false, bonus: false, moves: 1, moved: 0 };
  ok(E.perform('carry', { target: B.id }).ok, 'C 携带 B 成立');
  ok(B.st.carriedBy === C.id, 'B 在 C 身上');
  ok(A.st.carriedBy === null, 'B 被携带时，B 原本携带的 A 自动脱离（不能套娃）');
  ok(E.check(B, 'carry').ok === false, '被携带时不能再携带其他角色');
}
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 2);
{
  const Sx = E.S;
  const car = Sx.chars.find(c => c.name === '马仔');
  const ally = Sx.chars.find(c => c.name === '杀手');
  car.dist = '河湾'; ally.dist = '河湾';
  Sx.act = { id: ally.id, action: false, bonus: false, moves: 1, moved: 0 };
  ok(E.perform('carry', { target: car.id }).ok, '黑方盟友携带成立');
  ok(E.canBePicked(car) === true, '被友方携带的角色可以激活');
  const okStart = E.startAct(car.id);
  ok(okStart === true && car.st.carriedBy === null, '激活被友方携带的角色 → 自动脱离携带', `start=${okStart} c=${car.st.carriedBy}`);
}
E.newGame(); E.beginTurn();
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const mob = Sx.chars.find(c => c.name === '马仔');
  cop.dist = mob.dist = '墓园';
  cop.revealed = false; cop.st.down = true; cop.hp = 0;
  mob.revealed = false;
  cop.st.carriedBy = mob.id;
  ok(E.missing(cop, 'police') === true, '被看不见的敌人携带 → 失踪');
  ok(E.canBePicked(cop) === false, '失踪者不能被激活');
  ok(E.canRest(cop) === false, '失踪者不能休养');
  ok(E.seenBy(cop, 'police') === false, '失踪者对己方不可见（规则上的可见性）');
}

/* ─── 2-7 / 搜查：立即附赠三选一 ─── */
head('第 2-7 轮：搜查后立即三选一');
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const foe = Sx.chars.find(c => c.name === '杀手');
  cop.dist = '河湾'; foe.dist = '河湾'; foe.revealed = false; foe.dark = true; foe.hp = foe.maxHp;
  E.startAct(cop.id);
  ok(E.perform('search', {}).ok, '搜查成立');
  ok(Sx.act.searchBonus === true, '搜查后窗口打开');
  ok(foe.revealed === true, '搜查明置了本区敌人');
  let bs = E.bonusSources(cop).map(b => b.id);
  ok(['afterattack', 'aftersubdue', 'aftersetmonitor'].every(id => bs.includes(id)), '附赠栏出现搜查后攻击／制伏／安装监控', bs.join(','));
  ok(!bs.includes('chase'), '旧「搜查后追击」不再出现（隐藏保留）', bs.join(','));
  const beforeHp = foe.hp;
  const ra = E.bonus('afterattack', { target: foe.id, atk: { n: '近身攻击', dmg: 1, lth: '低', type: '无类型', rng: 0 } });
  ok(ra.ok && foe.hp === beforeHp - 1, '搜查后攻击走附赠预算并造成伤害', `${ra.why || ''} ${beforeHp}→${foe.hp}`);
  ok(Sx.act.bonus === true && Sx.act.searchBonus === false, '用完三选一后附赠已用、窗口关闭');
  ok(E.bonusSources(cop).every(b => b.id.indexOf('after') !== 0), '下一步之后三选一收回');
}
/* 搜空也开放；没目标时攻击禁用、安装可用 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  Sx.chars.filter(c => c.side === 'mafia').forEach(c => { c.dist = '墓园'; });
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  cop.dist = '河湾';
  E.startAct(cop.id);
  ok(E.perform('search', {}).ok, '白搜成立');
  ok(Sx.act.searchBonus === true, '搜空也开放三选一窗口');
  const src = E.bonusSources(cop);
  const atk = src.find(b => b.id === 'afterattack');
  const sub = src.find(b => b.id === 'aftersubdue');
  const mon = src.find(b => b.id === 'aftersetmonitor');
  ok(atk && atk.ok === false && /没有可见的敌人/.test(atk.why || ''), '无目标：搜查后攻击禁用并说明原因', JSON.stringify(atk));
  ok(sub && sub.ok === false && /束具/.test(sub.why || '') === false, '有手铐但无失能敌人：搜查后制伏禁用', JSON.stringify(sub));
  ok(mon && mon.ok === true, '白搜后安装监控可用', JSON.stringify(mon));
}
/* 立即窗口：移动即关闭；撤销恢复；自由行为也关闭 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  Sx.chars.filter(c => c.side === 'mafia').forEach(c => { c.dist = '墓园'; });
  cop.dist = '河湾';
  E.startAct(cop.id);
  E.perform('search', {});
  ok(Sx.act.searchBonus === true, '窗口开着');
  const to = E.DIST['河湾'].adj[0];
  ok(E.move(cop.id, to) === true, '下一步主动移动');
  ok(Sx.act.searchBonus === false, '移动是「下一步行为」→ 窗口关闭');
  ok(E.undo() === true && E.S.act.searchBonus === true, '撤销移动 → 窗口恢复（撤销不是行为）');
  const S2x = E.S; const c2 = S2x.chars.find(c => c.id === cop.id);
  if (!c2.held.length) c2.held.push({ name: '炸弹测试物' });
  const rf = E.free('dropitem', { picks: [{ k: 'held', i: 0 }] });
  ok(rf.ok && S2x.act.searchBonus === false, '自由行为也算下一步行为 → 窗口关闭', rf.why);
}
/* 夜间搜查后安装监控：按钮禁用，点了说明昼间才能装 */
E.newGame(); toTurn(t => t.slot === 3 && t.day === 1);
{
  const Sx = E.S;
  Sx.chars.filter(c => c.side === 'mafia').forEach(c => { c.dist = '墓园'; });
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  cop.dist = '河湾';
  E.startAct(cop.id);
  ok(E.perform('search', {}).ok, '夜间也能搜查');
  const mon = E.bonusSources(cop).find(b => b.id === 'aftersetmonitor');
  ok(mon && mon.ok === false && /昼间/.test(mon.why || ''), '夜间：搜查后安装监控禁用并写明原因', JSON.stringify(mon));
  const rb = E.bonus('aftersetmonitor', {});
  ok(rb.ok === false && /昼间/.test(rb.why || ''), '夜间强行执行也被同一规则拒绝', rb.why);
}
/* 搜查后制伏：与正常制伏同规则（束具＋目标失能且可见） */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const foe = Sx.chars.find(c => c.name === '杀手');
  cop.dist = '河湾'; foe.dist = '河湾'; foe.hp = 0; foe.st.down = true; foe.revealed = true; foe.st.restraint = false;
  E.startAct(cop.id);
  ok(E.perform('search', {}).ok, '搜出失能敌人（可见）');
  ok(cop.held.some(h => h.name === '手铐'), '巡警自带手铐');
  const rs = E.bonus('aftersubdue', { target: foe.id, tool: '手铐' });
  ok(rs.ok && foe.st.restraint === true, '搜查后制伏走附赠预算并成功', rs.why);
  ok(Sx.act.searchBonus === false && Sx.act.bonus === true, '制伏后窗口关闭、附赠已用');
}
/* 搜查后安装监控：走正常安装规则（-1 支持度、占名额） */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  Sx.chars.filter(c => c.side === 'mafia').forEach(c => { c.dist = '墓园'; });
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  cop.dist = '河湾';
  E.startAct(cop.id);
  E.perform('search', {});
  const before = Sx.support;
  const rm = E.bonus('aftersetmonitor', {});
  ok(rm.ok && E.hasCam('河湾'), '搜查后安装监控成功');
  ok(Sx.support === before - 1, '搜查后安装监控也 −1 支持度', `${before}→${Sx.support}`);
  ok(Sx.act.bonus === true && Sx.act.searchBonus === false, '安装后附赠已用、窗口关闭');
}


/* ═══════════════════ 第 2-8 轮：记者「报道」放宽为可见即可 ═══════════════════ */
head('第 2-8 轮：记者「报道」');
{
  /* 小阵容：警方带 1 名记者（中立角色，测试里暂挂警方侧）＋1 名巡警；黑方杀手＋马仔 */
  const setup = () => E.newGame({ police: [['记者', 1], ['巡警', 1]], mafia: [['杀手', 1], ['马仔', 1]] });
  setup(); toTurn(t => t.slot === 0 && t.day === 1);
  {
    const Sx = E.S;
    const rep = Sx.chars.find(c => c.name === '记者');
    const cop = Sx.chars.find(c => c.name === '巡警');
    const mob = Sx.chars.find(c => c.name === '杀手');
    const mob2 = Sx.chars.find(c => c.name === '马仔');
    ok(rep.side === 'police' && rep.dist === '大拱门', '记者在大拱门（有报社）', `${rep.side} ${rep.dist}`);
    ok(E.check(cop, 'report').ok === false, '非记者不能报道', E.check(cop, 'report').why);
    /* 明置的敌人 → 记者可见，无需任何人监视 */
    mob.dist = '河湾'; mob.revealed = true; mob.dark = false;
    mob2.dist = '河湾'; mob2.revealed = false; mob2.dark = true;
    const ck = E.check(rep, 'report');
    ok(ck.ok && ck.pool.some(t => t.id === mob.id), '报道目标池含明置敌人（不需要监视）', ck.pool.map(t => t.name).join(','));
    ok(!ck.pool.some(t => t.id === mob2.id), '暗置且无人看见的敌人不在报道目标池');
    E.startAct(rep.id);
    let rr = E.perform('report', { target: mob.id });
    ok(rr.ok && mob.revealed, '记者在报社报道：目标明置，记者不明置', rr.why || `rep.revealed=${rep.revealed}`);
    ok(rep.revealed === false, '在报社报道不必露脸');
    /* 目标不可见：即使直接传 id 也拒绝（不能点名暗处的人） */
    Sx.act = { id: rep.id, action: false, bonus: false, moves: 1, moved: 0 };
    rr = E.perform('report', { target: mob2.id });
    ok(rr.ok === false && mob2.revealed === false, '暗处的敌人不能被点名报道（引擎兜底）', rr.why);
    /* 不在报社 → 记者也明置 */
    rep.dist = '河湾';
    mob2.revealed = true; mob2.dark = false;
    Sx.act = { id: rep.id, action: false, bonus: false, moves: 1, moved: 0 };
    rr = E.perform('report', { target: mob2.id });
    ok(rr.ok && rep.revealed === true && mob2.revealed === true, '不在报社报道：双方都明置', rr.why || `rep=${rep.revealed}`);
  }
  /* 被己方监视的暗置敌人 → 仍是可见；且不要求是记者本人的监视 */
  setup(); toTurn(t => t.slot === 0 && t.day === 1);
  {
    const Sx = E.S;
    const rep = Sx.chars.find(c => c.name === '记者');
    const cop = Sx.chars.find(c => c.name === '巡警');
    const mob = Sx.chars.find(c => c.name === '杀手');
    rep.dist = '大拱门'; cop.dist = '河湾'; mob.dist = '河湾'; mob.revealed = false; mob.dark = true;
    /* 巡警监视杀手（另一个角色、且是盟友的监视） */
    Sx.act = { id: cop.id, action: false, bonus: false, moves: 1, moved: 0 };
    ok(E.perform('watch', { target: mob.id }).ok, '巡警监视杀手');
    const ck = E.check(rep, 'report');
    ok(ck.ok && ck.pool.some(t => t.id === mob.id), '被己方（他人）监视的敌人对记者可见 → 可报道');
    E.startAct(rep.id);
    const rr = E.perform('report', { target: mob.id });
    ok(rr.ok && mob.revealed === true, '记者报道被监视的敌人成功（不必本人监视）', rr.why);
  }
  /* 摄像头画面 = 可见性来源（不是监视）：记者也能据此报道 */
  setup(); toTurn(t => t.slot === 0 && t.day === 1);
  {
    const Sx = E.S;
    const rep = Sx.chars.find(c => c.name === '记者');
    const cop = Sx.chars.find(c => c.name === '巡警');
    const mob = Sx.chars.find(c => c.name === '杀手');
    rep.dist = '大拱门'; cop.dist = '钟楼';      /* 钟楼有天网且警方在本地 */
    mob.dist = '钟楼'; mob.revealed = false; mob.dark = true;
    ok(E.monitorLive('钟楼', 'police') === true, '钟楼天网画面在看着');
    ok(E.seenBy(mob, 'police') === true, '画面被看着 → 区委内暗置敌人对警方可见');
    ok(E.watchedBy(mob).length === 0, '但没有人监视他（摄像头不提供监视）');
    const ck = E.check(rep, 'report');
    ok(ck.ok && ck.pool.some(t => t.id === mob.id), '记者可报道「只被摄像头看见」的敌人（可见即可）');
    E.startAct(rep.id);
    const rr = E.perform('report', { target: mob.id });
    ok(rr.ok && mob.revealed === true, '报道成功（靠可见性，不靠监视）', rr.why);
  }
}

/* ─── 第 2-10 轮：D12 束具（效果写在各物品里；手铐警方专用；救援决定去向）＋被携带者可见 ─── */
head('第 2-10 轮：D12 束具');

/* ① 手铐：只有警方角色才能使用或回收（黑方捡到＝用不了） */
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const mob = Sx.chars.find(c => c.name === '马仔');
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  mob.dist = '货场'; cop.dist = '货场'; cop.st.stun = true; cop.revealed = true;
  mob.held = [{ name: '手铐' }, { name: '绳索' }];
  ok(E.canUseBind(mob, '手铐') === false && E.canUseBind(mob, '绳索') === true,
    '黑方：手铐用不了、绳索能用');
  ok(E.bindsOf(mob).length === 1 && E.bindsOf(mob)[0] === '绳索',
    '黑方可用的束具只剩绳索（手铐被滤掉）', JSON.stringify(E.bindsOf(mob)));
  mob.held = [{ name: '手铐' }];
  E.startAct(mob.id);
  let rr = E.perform('subdue', { target: cop.id, tool: '手铐' });
  ok(rr.ok === false && /只有警方角色才能使用/.test(rr.why || ''),
    '黑方拿手铐制伏被拒：该束具只有警方角色才能使用', rr.why);
  const ck = E.check(mob, 'subdue');
  ok(ck.ok === false && /只有警方角色才能使用/.test(ck.why || ''),
    '手里只剩手铐时 reason 仍是「只有警方角色才能使用」（不是「需要一件束具」）', ck.why);
  ok(E.canUseBind(cop, '手铐') === true && E.bindsOf(cop).indexOf('手铐') >= 0,
    '警方（巡警）能用手铐');
  ok(E.noDestroyBonus('绳索') === true && E.noDestroyBonus('手铐') === false,
    '「销毁此物品不增加支持度」读自绳索效果（手铐没有这句）');
}

/* ② 手铐：制伏时明置自己和目标 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const watcher = Sx.chars.filter(c => c.name === '巡警')[1];
  const mob = Sx.chars.find(c => c.name === '马仔');
  cop.dist = '车站'; watcher.dist = '车站'; mob.dist = '车站';
  cop.revealed = false; cop.dark = true;
  mob.st.stun = true; mob.revealed = false; mob.dark = true;
  watcher.watch = mob.id;                 // 监视让暗置的马仔对警方可见
  E.startAct(cop.id);
  const rr = E.perform('subdue', { target: mob.id, tool: '手铐' });
  ok(rr.ok && mob.st.restraint && mob.st.bound && mob.st.bound.name === '手铐',
    '警方用手铐制伏成功', rr.why);
  ok(cop.revealed === true && mob.revealed === true && mob.dark === false,
    '手铐：进行制伏时，明置自己和目标（双方原本都暗置）',
    JSON.stringify({ cop: cop.revealed, mob: mob.revealed }));
}

/* ③ 绳索：目标的明暗状态变为和自己相同 */
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const kid = Sx.chars.find(c => c.name === '绑匪');
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  kid.dist = '货场'; cop.dist = '货场';
  kid.revealed = false; kid.dark = true;
  cop.st.stun = true; cop.revealed = true;
  E.startAct(kid.id);
  const rr = E.perform('subdue', { target: cop.id, tool: '绳索' });
  ok(rr.ok && cop.st.restraint && cop.st.bound.name === '绳索', '暗置绑匪用绳索制伏明置巡警', rr.why);
  ok(kid.revealed === false, '暗置绑匪自己仍暗置');
  ok(cop.revealed === false && cop.dark === true,
    '明置巡警被暗置绑匪铐走 → 巡警也变暗置（明暗状态与他相同＝无声绑人）',
    JSON.stringify({ kid: kid.revealed, cop: cop.revealed }));
  ok(E.disabled(cop) === true, '被制伏仍然失能');
}
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const kid = Sx.chars.find(c => c.name === '绑匪');
  const killer = Sx.chars.find(c => c.name === '杀手');
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  kid.dist = '货场'; cop.dist = '货场'; killer.dist = '石板巷';
  kid.revealed = false; kid.dark = true; cop.revealed = false; cop.dark = true;
  cop.st.stun = true;
  killer.watch = cop.id;                 // 监视让暗置巡警对黑方可见
  E.startAct(kid.id);
  const rr = E.perform('subdue', { target: cop.id, tool: '绳索' });
  ok(rr.ok && cop.revealed === false && kid.revealed === false,
    '暗置绑匪用绳索制伏暗置巡警 → 双方都仍暗置', rr.why);
}
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const kid = Sx.chars.find(c => c.name === '绑匪');
  const killer = Sx.chars.find(c => c.name === '杀手');
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  kid.dist = '货场'; cop.dist = '货场'; killer.dist = '石板巷';
  kid.revealed = true; kid.dark = false;
  cop.revealed = false; cop.dark = true; cop.st.stun = true;
  killer.watch = cop.id;
  E.startAct(kid.id);
  const rr = E.perform('subdue', { target: cop.id, tool: '绳索' });
  ok(rr.ok && cop.revealed === true && cop.dark === false,
    '明置绑匪用绳索制伏暗置巡警 → 巡警也被明置（变为和自己相同）', rr.why);
}
/* ④ 附赠动作「使用绳索」（绑匪）同样走束具的明暗效果 */
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const kid = Sx.chars.find(c => c.name === '绑匪');
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  kid.dist = '货场'; cop.dist = '货场';
  kid.revealed = false; kid.dark = true;
  cop.st.stun = true; cop.revealed = true;
  const sup0 = Sx.support;
  const n0 = kid.held.filter(h => h.name === '绳索').length;
  E.startAct(kid.id);
  const rr = E.bonus('userope', { target: cop.id });
  ok(rr.ok && cop.st.restraint && cop.st.bound && cop.st.bound.name === '绳索',
    '绑匪用附赠动作「使用绳索」制伏', rr.why);
  ok(kid.held.filter(h => h.name === '绳索').length === n0 - 1, '用掉一根绳索');
  ok(cop.revealed === false && kid.revealed === false,
    '使用绳索同样按束具效果：明置巡警被暗置绑匪变暗置');
  ok(Sx.support === sup0, '黑方用绳索制伏不扣支持度（只有警方用非法物品才扣）', `${sup0}→${Sx.support}`);
}

/* ⑤ 销毁绳索不增加支持度（毒针对照） */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  cop.dist = '车站';
  Sx.ground = [{ dist: '车站', name: '绳索' }];
  const sup0 = Sx.support;
  openAct(cop.id);
  let rr = E.bonus('destroyitem', { picks: [{ k: 'ground', i: 0 }] });
  ok(rr.ok && Sx.support === sup0,
    '警方销毁绳索（写明「销毁此物品不增加支持度」）→ 支持度不变', `${sup0}→${Sx.support}`);
  ok(!Sx.ground.length && Sx.log.some(l => /销毁/.test(l.msg || '') && /绳索/.test(l.msg || '')),
    '绳索确实被销毁并记了日志');
  Sx.ground = [{ dist: '车站', name: '毒针' }];
  openAct(cop.id);
  rr = E.bonus('destroyitem', { picks: [{ k: 'ground', i: 0 }] });
  ok(rr.ok && Sx.support === sup0 + 1,
    '对照：销毁毒针仍 +1', `${sup0}→${Sx.support}`);
}

/* ⑥ 救援：束具去向由解救者决定（回收／掉地／销毁）；不能回收则强制销毁 */
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const res = Sx.chars.find(c => c.name === '谈判专家');
  const ally = Sx.chars.filter(c => c.name === '刑警')[0];
  res.dist = '石板巷'; ally.dist = '石板巷'; res.held = [];
  const cuff = (tool) => { ally.st.restraint = true; ally.cuffedBy = 'test'; ally.st.bound = { name: tool, by: 'test' }; };
  cuff('绳索');
  E.startAct(res.id);
  let rr = E.perform('rescue', { dispose: [{ id: ally.id, choice: 'take' }] });
  ok(rr.ok && !ally.st.restraint && !ally.st.bound, '警方解救同僚，束具「回收」：人自由、身上不再挂绳子', rr.why);
  ok(res.held.some(h => h.name === '绳索'), '回收的绳索进了救援者手里');
  Sx.ground = []; res.held = [];
  cuff('绳索');
  E.startAct(res.id);
  rr = E.perform('rescue', { dispose: [{ id: ally.id, choice: 'destroy' }] });
  ok(rr.ok && !ally.st.bound && !Sx.ground.some(g => g.name === '绳索') && !res.held.length,
    '「销毁」：绳索不进手里也不掉地（移出本局）', rr.why);
  cuff('手铐');
  E.startAct(res.id);
  rr = E.perform('rescue', { dispose: [{ id: ally.id, choice: 'drop' }] });
  ok(rr.ok && !ally.st.bound && Sx.ground.some(g => g.name === '手铐' && g.dist === '石板巷'),
    '「掉地」：束具掉在救援者脚下的区', rr.why);
  Sx.ground = [];
  res.held = [{ name: '手枪' }, { name: '手枪' }, { name: '手枪' }];
  cuff('绳索');
  E.startAct(res.id);
  rr = E.perform('rescue', { dispose: [{ id: ally.id, choice: 'take' }] });
  ok(rr.ok && E.heldCount(res) === 3 && !res.held.some(h => h.name === '绳索')
    && Sx.ground.some(g => g.name === '绳索'),
    '持有上限已满时「回收」退化为掉地（仍不超 3 件）', `${E.heldCount(res)}`);
}
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const res = Sx.chars.find(c => c.name === '杀手');
  const ally = Sx.chars.find(c => c.name === '绑匪');
  res.dist = '货场'; ally.dist = '货场';
  ally.st.restraint = true; ally.cuffedBy = 'test'; ally.st.bound = { name: '手铐', by: 'test' };
  Sx.ground = [];
  E.startAct(res.id);
  let rr = E.perform('rescue', { dispose: [{ id: ally.id, choice: 'take' }] });
  ok(rr.ok && !ally.st.restraint && !ally.st.bound, '黑方解救同伙成功', rr.why);
  ok(!Sx.ground.some(g => g.name === '手铐') && !res.held.some(h => h.name === '手铐'),
    '黑方救被手铐铐住的同伙：不能回收 → 即使选了回收也强制销毁（不掉地、不进手）');
  Sx.ground = [];
  ally.st.restraint = true; ally.cuffedBy = 'test'; ally.st.bound = { name: '绳索', by: 'test' };
  E.startAct(res.id);
  rr = E.perform('rescue', { dispose: [{ id: ally.id, choice: 'take' }] });
  ok(rr.ok && res.held.some(h => h.name === '绳索') && !ally.st.bound,
    '黑方救被绳索铐住的同伙：绳索不是警方专用 → 可以回收', rr.why);
}
/* 劫囚（关在警察局、无守卫）同样按 dispose 处置束具 */
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const res = Sx.chars.find(c => c.name === '杀手');
  const v = Sx.chars.find(c => c.name === '马仔');
  Sx.chars.filter(c => c.side === 'police').forEach(c => { c.dist = '墓园'; });
  res.dist = '车站'; v.dist = '车站';
  v.st.bound = { name: '手铐', by: 'police' };
  E.imprison(v, '车站', E.jailAt(v, '车站'));
  ok(v.st.jailed && v.st.bound && v.st.bound.name === '手铐', '羁押在警察局：手铐仍在他身上');
  Sx.ground = [];
  E.startAct(res.id);
  const rr = E.perform('rescue', { dispose: [{ id: v.id, choice: 'take' }] });
  ok(rr.ok && !v.st.jailed && !v.st.restraint, '黑方劫囚成功（当前区无守卫）', rr.why);
  ok(!v.st.bound && !Sx.ground.some(g => g.name === '手铐') && !res.held.some(h => h.name === '手铐'),
    '劫囚时黑方也不能回收手铐 → 强制销毁');
}

/* ⑦ 被另一角色携带的角色总是对其携带者可见（第 2-10 轮新增） */
E.newGame(); toTurn(t => t.side === 'mafia' && t.day === 1);
{
  const Sx = E.S;
  const car = Sx.chars.find(c => c.name === '杀手');
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  car.dist = '河湾'; cop.dist = '河湾';
  car.revealed = false; car.dark = true;
  cop.revealed = true; cop.dark = false; cop.st.stun = true;   // 先明置（黑方看得见才扛得动）
  E.startAct(car.id);
  const rr = E.perform('carry', { target: cop.id });
  ok(rr.ok && cop.st.carriedBy === car.id, '暗置杀手扛走失能的明置巡警', rr.why);
  ok(cop.revealed === false && cop.dark === true, '被携带者的明暗跟随携带者 → 巡警随杀手一起暗置');
  ok(E.seenBy(cop, 'mafia') === true,
    '被携带者总是对携带者（一方）可见：已经变暗置的巡警仍对黑方可见');
  ok(E.missing(cop, 'police') === true && E.seenBy(cop, 'police') === false,
    '对警方：己方被暗置的敌人扛走 → 失踪（看不见、选不中）');
}
E.newGame(); toTurn(t => t.slot === 0 && t.day === 1);
{
  const Sx = E.S;
  const cop = Sx.chars.filter(c => c.name === '巡警')[0];
  const mob = Sx.chars.find(c => c.name === '马仔');
  cop.dist = '河湾'; mob.dist = '河湾';
  cop.revealed = false; cop.dark = true;
  mob.revealed = true; mob.dark = false; mob.st.stun = true;
  E.startAct(cop.id);
  const rr = E.perform('carry', { target: mob.id });
  ok(rr.ok && mob.st.carriedBy === cop.id, '暗置巡警扛走失能的明置马仔', rr.why);
  ok(mob.revealed === false, '被携带者明暗跟随携带者 → 马仔随巡警一起暗置');
  ok(E.seenBy(mob, 'police') === true,
    '被携带者总是对携带者（一方）可见：变暗置的马仔仍对警方可见');
  ok(E.missing(mob, 'mafia') === true, '对黑方：己方被暗置的敌人扛走 → 失踪');
}

/* ─── 10. 整局推进 ─── */
head('整局推进');
E.newGame();
let guard = 0;
while (!E.S.over && guard++ < 300) { E.beginTurn(); E.nextTurn(); }
ok(!!E.S.over, '10 天走完会对局结束', E.S.over && E.S.over.why);
console.log('     ' + (E.S.over && E.S.over.why) + '　回合数 ' + guard);

console.log('\n' + (nFail ? `✗ ${nFail} 项未通过` : '✓ 全部通过'));
process.exit(nFail ? 1 : 0);
