# -*- coding: utf-8 -*-
import json, math, os, sys
BASE=os.path.dirname(os.path.abspath(__file__))
ROOT=os.path.dirname(BASE)
sys.path.insert(0, BASE)
from _theme import TYPE as _TYPE      # 字体只从 _theme.py 出，两图共用一套

CELLS = json.load(open(os.path.join(BASE,'_cells.json'), encoding='utf-8'))
ADJ   = json.load(open(os.path.join(BASE,'_adj.json'), encoding='utf-8'))

RIVER_VISIBLE = False   # ← 河流开关：改 True 即显示
DENSE='密集'; MID='一般'; THIN='稀疏'
SHORT = {}   # 全称显示，不再用简称

META = {
 '钟楼':   dict(dense=DENSE, bldg=['市政厅','邮局'],
   one='老城区的中心。三百年来，这口铜钟依然准时又洪亮。',
   why='市政厅就在这里。**六条街在此交汇，到任何一区最多 3 步**——它在正中央，所以六个方向都能来人。市长在这里，而这里没有一条能守住的街。'),
 '石板巷': dict(dense=MID, bldg=['酒馆'],
   one='老城里最窄的一片巷子。',
   why='四条路全通向老城要害：北去墓园、西去坡顶与烟囱区、东去大拱门、南去钟楼。**旧城的一切调动都要经过这里**，而它只是一条巷子。'),
 '大拱门': dict(dense=MID, bldg=['报社'],
   one='老城墙唯一还立着的那道门。',
   why='报社在此，所以它是**全城最快把一个人钉在报纸上的地方**。五条街穿过它，东西向的车马都走这道门。'),
 '坡顶':   dict(dense=MID, bldg=['旅馆','邮局'],
   one='山坡上的住宅，往下看得到半个城。',
   why='西部的制高点，坡顶那座邮局替整片住宅区投递。往南一步是烟囱区，往东一步是钟楼——**它是从西边摸进市中心的必经之路**。'),
 '车站':   dict(dense=DENSE, bldg=['警察局','报社'],
   one='铁路总站，人来人往。',
   why='警察局在这里，警方每次出击都要从这儿出发、也随时可能被堵在这儿。**四条街，其中一条直通新城（监狱）**。'),
 '新城':   dict(dense=MID, bldg=['医院','监狱'],
   one='新开发的住宅区，路修得很直。',
   why='**监狱在这里。** 教父一旦被押到这儿，警方立刻获胜——所以从这里到钟楼的三步，是全局最贵的三步。它只有三个出口，是地图的边缘。'),
 '烟囱区': dict(dense=THIN, bldg=['市场'],
   one='工厂与高炉，白烟不断。',
   why='荒、远、没人。离市中心三步，是黑方最外围的落脚点——但它的四条路里有一条直通钟楼，所以也最容易被顺路撞见。'),
 '河湾':   dict(dense=THIN, bldg=['市场'],
   one='河道拐弯处的荒滩。',
   why='西南的死角。四条窄路，其中三条通向别人家的地盘。**这里不生产价值，只转移价值。**'),
 '铁桥':   dict(dense=MID, bldg=['医院'],
   one='跨过河口的那座桥。',
   why='南北向唯一的咽喉，医院也在桥头。**六条街在这里打结**——谁想从北边下到南岸，几乎都要过桥。'),
 '码头':   dict(dense=DENSE, bldg=['市场','旅馆'],
   one='装卸工、货船、吊机。',
   why='南岸枢纽，旅馆与市场都在这儿。人多、货多、路多——**黑方最容易混进去的地方，也是警方最容易白跑一趟的地方**。'),
 '渔市':   dict(dense=DENSE, bldg=['酒馆'],
   one='清晨最吵的地方。',
   why='白天人挤人，天一黑就空了。四条路把南岸串起来，**是南岸唯一能换乘的位置**。'),
 '货场':   dict(dense=THIN, bldg=['市场'],
   one='铁路货运场，夜里一个人也没有。',
   why='**六条街在这里碰头，却是全城最安静的地方之一。** 本图最矛盾的一格：交通价值最高，目击者最少。'),
 '滨海道': dict(dense=MID, bldg=['酒馆','旅馆'],
   one='沿海那条长街。',
   why='东南的长街，东接新城（监狱）、西接码头。三条路，其中一条直接通向监狱。**押送教父的最后一程多半走这里。**'),
 '墓园':   dict(dense=THIN, bldg=['邮局'],
   one='城西的坟地，围墙很高。',
   why='只有两条路进出，是全图度数最低的区。**它是个口袋**——适合藏东西，不适合跑。坟地旁边那座邮局只有一个人当班，队永远最短。'),
}
ORDER=['墓园','坡顶','石板巷','大拱门','车站','新城','烟囱区','钟楼','河湾','铁桥','货场','码头','渔市','滨海道']
CAPB={DENSE:3, MID:2, THIN:1}          # 人口 -> 舆论容量
def capacity(k):
    n=CAPB[META[k]['dense']]
    if '报社' in META[k]['bldg']: n+=1  # 报社是扩音器
    return n

def centroid(p):
    A=cx=cy=0
    for i in range(len(p)):
        x0,y0=p[i]; x1,y1=p[(i+1)%len(p)]
        f=x0*y1-x1*y0; A+=f; cx+=(x0+x1)*f; cy+=(y0+y1)*f
    A*=0.5
    return (cx/(6*A), cy/(6*A)) if abs(A)>1e-6 else p[0]
def inside(pt,poly):
    x,y=pt;c=False;n=len(poly)
    for i in range(n):
        x0,y0=poly[i];x1,y1=poly[(i+1)%n]
        if ((y0>y)!=(y1>y)) and (x<(x1-x0)*(y-y0)/(y1-y0)+x0): c=not c
    return c
def dedge(pt,poly):
    x,y=pt;best=1e9
    for i in range(len(poly)):
        x0,y0=poly[i];x1,y1=poly[(i+1)%len(poly)]
        dx,dy=x1-x0,y1-y0;L2=dx*dx+dy*dy
        t=0 if L2==0 else max(0,min(1,((x-x0)*dx+(y-y0)*dy)/L2))
        best=min(best,math.hypot(x-(x0+t*dx),y-(y0+t*dy)))
    return best
def pole(poly):
    c=centroid(poly)
    xs=[q[0] for q in poly];ys=[q[1] for q in poly]
    best=None;bd=-1
    for gx in range(int(min(xs)),int(max(xs))+1,5):
        for gy in range(int(min(ys)),int(max(ys))+1,5):
            if not inside((gx,gy),poly):continue
            d=dedge((gx,gy),poly)
            if d>bd: bd=d;best=(gx,gy)
    if best is None: best=c;bd=20
    return (best[0]*0.70+c[0]*0.30, best[1]*0.70+c[1]*0.30, bd)
def rounded(poly,r=24):
    n=len(poly);d=[]
    for i in range(n):
        px,py=poly[i-1];vx,vy=poly[i];nx,ny=poly[(i+1)%n]
        l1=math.dist((px,py),(vx,vy));l2=math.dist((vx,vy),(nx,ny))
        rr=max(0.0,min(r,0.42*l1,0.42*l2))
        if rr<3: d.append(('L' if d else 'M')+f'{vx:.1f},{vy:.1f}')
        else:
            a1=(vx+(px-vx)*rr/l1,vy+(py-vy)*rr/l1);a2=(vx+(nx-vx)*rr/l2,vy+(ny-vy)*rr/l2)
            d.append(('L' if d else 'M')+f'{a1[0]:.1f},{a1[1]:.1f}')
            d.append(f'Q{vx:.1f},{vy:.1f} {a2[0]:.1f},{a2[1]:.1f}')
    return ' '.join(d)+' Z'

POLES={k:pole(CELLS[k]) for k in CELLS}

def shared_gate(A,B):
    """返回 A、B 共享边的中点与方向。

    从长到短试每一段重合边：门朝两边各伸 30，两头必须分别落进各自的区里才算数。
    城界边上那种「只碰了十来像素」的接缝不画门——否则门会有一条腿伸到城外去。
    """
    cands=[]
    for i in range(len(A)):
        p1=A[i];p2=A[(i+1)%len(A)]
        for j in range(len(B)):
            q1=B[j];q2=B[(j+1)%len(B)]
            ok=lambda p,q:(p[0]-q[0])**2+(p[1]-q[1])**2<1.2
            if (ok(p1,q1) and ok(p2,q2)) or (ok(p1,q2) and ok(p2,q1)):
                cands.append((math.dist(p1,p2),p1,p2))
    cands.sort(key=lambda t:-t[0])
    for L,p1,p2 in cands:
        if L<6: break
        mx,my=(p1[0]+p2[0])/2,(p1[1]+p2[1])/2
        dx,dy=p2[0]-p1[0],p2[1]-p1[1];n=math.hypot(dx,dy) or 1
        ux,uy=dx/n,dy/n; nx,ny=-uy,ux
        e1=(mx+nx*24,my+ny*24);e2=(mx-nx*24,my-ny*24)
        if (inside(e1,A) and inside(e2,B)) or (inside(e1,B) and inside(e2,A)):
            return mx,my,ux,uy
    return None

ICON = {
 '市政厅':'<path d="M3 11 L12 4.6 L21 11"/><path d="M5.5 11 V18.4"/><path d="M12 11 V18.4"/><path d="M18.5 11 V18.4"/><path d="M3 19 H21"/>',
 '警察局':'<path d="M12 3.6 L19.4 6.4 V11.6 C19.4 16.2 15.9 19.2 12 20.6 C8.1 19.2 4.6 16.2 4.6 11.6 V6.4 Z"/><path d="M9.4 11.6 L11.4 13.6 L15 9.8"/>',
 '监狱':'<path d="M5 3.4 V20.6"/><path d="M10 3.4 V20.6"/><path d="M15 3.4 V20.6"/><path d="M20 3.4 V20.6"/><path d="M3.4 8.2 H21.6"/><path d="M3.4 15.6 H21.6"/>',
 '医院':'<path d="M12 4.2 V19.8"/><path d="M4.2 12 H19.8"/>',
 '邮局':'<path d="M4.5 7.2 H19.5 V16.8 H4.5 Z"/><path d="M4.5 7.2 L12 12.6 L19.5 7.2"/>',
 '报社':'<path d="M4.4 5.2 H17.4 V19.2 H4.4 Z"/><path d="M7.2 9 H14.6"/><path d="M7.2 12.2 H14.6"/><path d="M7.2 15.4 H11.8"/><path d="M17.4 8.6 H20 V17.4 A1.8 1.8 0 0 1 18.2 19.2"/>',
 '酒馆':'<path d="M5.2 10 H14.4 V16.8 A3.2 3.2 0 0 1 11.2 20 H8.4 A3.2 3.2 0 0 1 5.2 16.8 Z"/><path d="M14.4 11.8 H17 A2.1 2.1 0 0 1 17 16 H14.4"/><path d="M5.2 10 A2 2 0 0 1 7.3 8.6 A2.3 2.3 0 0 1 9.8 7 A2.3 2.3 0 0 1 12.3 8.6 A2 2 0 0 1 14.4 10"/>',
 '市场':'<path d="M4.6 9.4 L6.8 4.6 H17.2 L19.4 9.4"/><path d="M3.8 9.4 Q5.9 12.2 8 9.4 Q10.1 12.2 12.2 9.4 Q14.3 12.2 16.4 9.4 Q18.3 12.2 20.2 9.4"/><path d="M5.6 9.6 V19.8"/><path d="M18.4 9.6 V19.8"/><path d="M5.6 15.4 H18.4"/>',
 '旅馆':'<path d="M3.4 19.4 V10.2"/><path d="M3.4 15.4 H20.6 V19.4"/><path d="M6.4 15.4 V12.2 H10.8 V15.4"/>',
}
def icon(kind,x,y,s=1.0,special=False,cls='bldg',interactive=True,district=''):
    """建筑图标。data-cx/cy 供运行时绕中心缩放；hit 是无形的触摸命中区。"""
    w=31*s
    body=(f'<g transform="translate({x:.1f},{y:.1f}) scale({s:.3f}) translate(-12,-12)">'
          + ICON[kind].replace('<path','<path stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"')
          + '</g>')
    attrs=' click' if interactive else ''
    db=f' data-b="{kind}"' if interactive else ''
    dd=f' data-d="{district}"' if district else ''
    hit=''
    if interactive:
        # 命中区比图标大一圈；移动端靠它才点得准
        hr=30*s
        hit=(f'<rect class="hit" x="{x-hr:.1f}" y="{y-hr:.1f}" width="{hr*2:.1f}" height="{hr*2:.1f}"/>')
    return (f'<g class="{cls}{" sp" if special else ""}{attrs}"{db}{dd} '
            f'data-cx="{x:.1f}" data-cy="{y:.1f}">'
            f'<rect class="box" x="{x-w/2:.1f}" y="{y-w/2:.1f}" width="{w:.1f}" height="{w:.1f}" rx="{5.5*s:.1f}"/>'
            f'{body}{hit}</g>')

# ---------------- build ----------------
fills=[];seams=[];gates=[];labels=[];blds=[]
for k in ORDER:
    fills.append(f'<path class="fill f-{META[k]["dense"]}" d="{rounded(CELLS[k])}" data-id="{k}"/>')
    seams.append(f'<path class="seam-g" d="{rounded(CELLS[k])}"/><path class="seam-l" d="{rounded(CELLS[k])}"/>')

edge_set=set()
for a in ADJ:
    for b in ADJ[a]:
        if a<b: edge_set.add((a,b))
for a,b in sorted(edge_set):
    g=shared_gate(CELLS[a],CELLS[b])
    if not g: continue
    mx,my,ux,uy=g
    nx,ny=-uy,ux
    # 墙上开洞（沿边界方向的短矩形）
    ang=math.degrees(math.atan2(uy,ux))
    gates.append(f'<g class="gate">'
                 f'<path class="gcase" d="M{mx-nx*30:.1f},{my-ny*30:.1f} L{mx+nx*30:.1f},{my+ny*30:.1f}"/>'
                 f'<path class="groa" d="M{mx-nx*30:.1f},{my-ny*30:.1f} L{mx+nx*30:.1f},{my+ny*30:.1f}"/>'
                '</g>')

for k in ORDER:
    px,py,rad=POLES[k]
    m=META[k];bs=m['bldg'];den=m['dense'];cap=capacity(k)
    s=max(0.84,min(1.20, rad/62))
    nx_=min(27,26*s)
    labels.append(
      f'<g class="lg" data-id="{k}" style="pointer-events:none">'
      f'<text class="rn" x="{px:.1f}" y="{py-18*s:.1f}" style="font-size:{nx_/16:.4f}em">{k}</text>'
      f'<g class="dens" transform="translate({px:.1f},{py-2*s:.1f})">'
      + ''.join(f'<circle cx="{(i-(cap-1)/2)*11.4*s:.1f}" cy="0" r="{3.1*s:.1f}" class="on"/>'
                for i in range(cap))
      + '</g></g>')
    if len(bs)==1:
        blds.append(icon(bs[0],px,py+26*s,s,bs[0] in ('市政厅','警察局','监狱'),district=k))
        labels.append(f'<text class="bs" data-d="{k}" data-b="{bs[0]}" x="{px:.1f}" y="{py+56*s:.1f}" style="font-size:{13.4*s/16:.4f}em">{bs[0]}</text>')
    else:
        off=44*s
        for j,bn in enumerate(bs):
            bx=px+(-off if j==0 else off)
            blds.append(icon(bn,bx,py+26*s,s*0.94,bn in ('市政厅','警察局','监狱'),district=k))
            labels.append(f'<text class="bs" data-d="{k}" data-b="{bn}" x="{bx:.1f}" y="{py+55*s:.1f}" style="font-size:{12.6*s/16:.4f}em">{bn}</text>')

river=('<path class="river" d="M455,60 C505,240 555,330 598,430 C645,545 636,655 686,775 '
       'C724,868 756,975 786,1150"/>'
       '<path class="river2" d="M455,60 C505,240 555,330 598,430 C645,545 636,655 686,775 '
       'C724,868 756,975 786,1150"/>')
waves=''
for wx,wy,ww in [(1430,1085,120),(1190,1128,100),(950,1090,80),(690,1122,110),(420,1085,70),(200,1040,80)]:
    waves+=f'<path class="wave" d="M{wx},{wy} q{ww/4},-7 {ww/2},0 t{ww/2},0"/>'
LAND=('M-40,-40 L1640,-40 L1640,555 L1592,725 L1472,875 L1292,985 '
      'L1042,1068 L792,1108 L548,1088 L332,1012 L156,912 L-40,782 Z')

js={}
for k in ORDER:
    js[k]=dict(zh=k,dense=META[k]['dense'],cap=capacity(k),one=META[k]['one'],why=META[k]['why'],
               bldg=META[k]['bldg'],adj=ADJ[k],
               pos=[round(POLES[k][0]),round(POLES[k][1])],
               dpos=[round(POLES[k][0]),round(POLES[k][1]-48*max(0.84,min(1.20,POLES[k][2]/62)))])
DATA=json.dumps(js,ensure_ascii=False)

HTML=open(os.path.join(BASE,'_template.html'),encoding='utf-8').read()

HTML=(HTML.replace('@@SANS@@',_TYPE['sans']).replace('@@SERIF@@',_TYPE['serif'])
          .replace('@@LAND@@',LAND).replace('@@FILLS@@',''.join(fills))
          .replace('@@SEAMS@@',''.join(seams)).replace('@@RIVER@@',river).replace('@@RIVERD@@', 'block' if RIVER_VISIBLE else 'none')
          .replace('@@GATES@@',''.join(gates)).replace('@@BLDS@@',''.join(blds))
          .replace('@@LABELS@@',''.join(labels)).replace('@@WAVES@@',waves)
          .replace('@@DATA@@',DATA).replace('@@ORDER@@',json.dumps(ORDER,ensure_ascii=False))
          .replace('@@IB@@',icon('市场',13,13,0.82,False,'bldgi',False))
          .replace('@@IS@@',icon('警察局',13,13,0.82,True,'bldgi',False)))
os.makedirs(os.path.join(ROOT,'产出'), exist_ok=True)
open(os.path.join(ROOT,'产出','版图-梵托拉诺-城市区划图.html'),'w',encoding='utf-8').write(HTML)
print('ok',len(HTML),'gates',len(gates))
