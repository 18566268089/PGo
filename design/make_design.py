from pathlib import Path
from html import escape
from math import *
import random
out=Path('design');out.mkdir(exist_ok=True)
bg='#101115';rail='#16171d';panel='#1b1d24';line='#2c2e37';mut='#a2a5b3';dim='#858998';white='#f6f6f8';accent='#ffad59';dark='#1b120b';soft='#252731';green='#6adbb5'
def add(s): A.append(s)
def rect(x,y,w,h,c,r=0,stroke='none',op=1):add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}" stroke="{stroke}" opacity="{op}"/>')
def cir(x,y,r,c,op=1):add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" opacity="{op}"/>')
def path(d,c='none',s='none',w=1,o=1):add(f'<path d="{d}" fill="{c}" stroke="{s}" stroke-width="{w}" opacity="{o}" stroke-linejoin="round" stroke-linecap="round"/>')
def ln(x,y,X,Y,c=line,w=1,o=1):path(f'M{x} {y}L{X} {Y}','none',c,w,o)
def t(x,y,v,z=15,c=white,b=400,a='start',spacing=0):
 add(f'<text x="{x}" y="{y}" fill="{c}" font-size="{z}" font-weight="{b}" text-anchor="{a}" letter-spacing="{spacing}">{escape(str(v))}</text>')
def group(tr='',op=1):add(f'<g transform="{tr}" opacity="{op}">')
def end():add('</g>')
def grad(k,cs,hor=False,rad=False):
 typ='radialGradient' if rad else 'linearGradient'
 direction='' if hor or rad else 'x1="0" y1="0" x2="0" y2="1"'
 add(f'<{typ} id="{k}" {direction}>')
 for i,v in enumerate(cs):
  col,o=v if type(v)==tuple else (v,1)
  add(f'<stop offset="{round(i/(len(cs)-1),3)}" stop-color="{col}" stop-opacity="{o}"/>')
 add(f'</{typ}>')
def url(i):return 'url(#'+i+')'
def poly(pts,c,o=1):path('M'+'L'.join(f'{round(x,1)} {round(y,1)}' for x,y in pts)+'Z',c,o=o)
icons={
'home':'M3 10L12 3L21 10V21H15V14H9V21H3Z',
'compass':'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M16 8L13.5 13.5L8 16L10.5 10.5Z',
'heart':'M12 21C9 18 2 14 2 8A5.5 5.5 0 0 1 12 5A5.5 5.5 0 0 1 22 8C22 14 15 18 12 21Z',
'grid':'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z',
'people':'M15 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0M3 21V19Q3 14 11 14T19 19V21M18 5Q23 8 18 11M20 14Q23 16 22 20',
'star':'M12 2L15 8.5L22 9.5L17 14.5L18 21.5L12 18L6 21.5L7 14.5L2 9.5L9 8.5Z',
'history':'M3 5V10H8M3 10A9 9 0 1 1 4 17M12 7V12L16 15',
'queue':'M3 5H21M3 11H13M3 17H10M16 14L22 18L16 22Z',
'link':'M9 15L15 9M7 11L4 14A4.3 4.3 0 0 0 10 20L13 17M11 7L14 4A4.3 4.3 0 0 1 20 10L17 13',
'down':'M12 3V15M7 10L12 15L17 10M3 15V20H21V15',
'folder':'M3 5H10L12 7H21V20H3ZM3 10H21',
'set':'M3 7H7M11 7H21M3 17H13M17 17H21M11 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
'menu':'M3 5H21V19H3ZM9 5V19','search':'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15L21 21',
'eye':'M3 3L21 21M9 5Q17 3 22 12L19 16M15 19Q7 21 2 12L5 8M9 9A4 4 0 0 0 15 15',
'bell':'M4 17H20L18 14V9A6 6 0 0 0 6 9V14ZM10 20Q12 22 14 20',
'chev':'M6 9L12 15L18 9','right':'M9 6L15 12L9 18','back':'M20 12H4M11 5L4 12L11 19',
'play':'M6 3L21 12L6 21Z','pause':'M6 4H10V20H6ZM14 4H18V20H14Z','next':'M5 5L16 12L5 19ZM19 5V19',
'vol':'M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19',
'expand':'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15',
'mini':'M3 4H21V20H3ZM12 11H19V17H12Z','wide':'M2 5H22V19H2Z',
'plus':'M4 12H20M12 4V20','check':'M4 12L10 18L20 6',
'refresh':'M20 4V10H14M4 20V14H10M20 10A8 8 0 0 0 5 7M4 14A8 8 0 0 0 19 17',
'external':'M14 3H21V10M21 3L10 14M10 5H4V20H19V14',
'close':'M5 5L19 19M19 5L5 19','max':'M5 5H19V19H5Z','min':'M5 12H19',
'more':'M5 12h.1M12 12h.1M19 12h.1','speed':'M3 18A10 10 0 1 1 21 18M12 14L17 8M13 14a1 1 0 1 1-2 0a1 1 0 1 1 2 0',
'photo':'M3 4H21V20H3ZM3 16L9 10L16 17L19 14L21 16M17 8a1 1 0 1 1-2 0a1 1 0 1 1 2 0',
'shield':'M12 2L21 6V12Q20 19 12 22Q4 19 3 12V6ZM8 12L11 15L16 9',
'info':'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11V16M12 7V7.2',
'monitor':'M3 4H21V17H3ZM12 17V21M8 21H16','moon':'M20 15A9 9 0 0 1 9 3A9.5 9.5 0 1 0 20 15Z',
'list':'M3 5H5V7H3ZM3 11H5V13H3ZM3 17H5V19H3ZM9 6H21M9 12H21M9 18H21',
'pin':'M15 3L21 9L17 10L13 15V19L5 11H9L14 6ZM9 15L3 21',
'filter':'M3 5H21L14 13V19L10 21V13Z'}
def ic(k,x,y,n=20,c=mut,fill=False):
 group(f'translate({x-n/2} {y-n/2}) scale({n/24})')
 path(icons[k],c if fill else 'none',c,3.8 if k=='more' else 1.8)
 end()
def btn(x,y,w,label,icon='',main=False,h=38,on=False):
 c=dark if main else accent if on else white
 rect(x,y,w,h,accent if main else '#392b21' if on else soft,9,'none' if main or on else '#363842')
 if icon:ic(icon,x+21,y+h/2,17,c,icon in ['play','pause'])
 t(x+w/2+(11 if icon else 0),y+h/2+5,label,14,c,600 if main else 500,'middle')
def sel(x,y,w,v):
 rect(x,y,w,36,soft,8,'#373943');t(x+14,y+23,v,14);ic('chev',x+w-18,y+18,15)
def dots(x,y,n=4):
 for i in range(n):rect(x+(0 if i==0 else 14+i*13),y,21 if not i else 6,6,accent if not i else '#ffffff',3,op=1 if not i else .48)
pal=[
('#43335e','#d26173','#ffb769','#a6526b','#572d55','#211d39','#100f24','#ffefae'),
('#19193c','#4334a0','#ef6698','#762f87','#392259','#211744','#0c1027','#ffb580'),
('#125375','#2e9bb0','#c8eece','#367886','#224f68','#11304d','#081a31','#fff9c9'),
('#472437','#bf5944','#ffd078','#dd854b','#af4231','#672430','#341524','#ffe8af'),
('#051636','#154d72','#36cbac','#2b6885','#103451','#10253e','#06182c','#dcfff6'),
('#71538a','#e28e9c','#ffe0a3','#9f637f','#623f69','#37254a','#1d1736','#fff6c7'),
('#130e30','#342561','#cc6096','#814388','#391e5b','#221438','#0d0b22','#f7c4ff'),
('#433c41','#c47e5c','#ffdb8a','#a45c50','#654a48','#323137','#191c25','#ffebae'),
('#092542','#2e659c','#ffa98c','#42659c','#283959','#192843','#0b1329','#ffdaa2')]
def pine(x,y,h,c):
 group(f'translate({x} {y}) scale({round(h/100,3)})')
 path('M0 -100L-10 -70L-5 -72L-17 -48L-9 -51L-22 -26L-12 -30L-26 -8L-3 -12V0H3V-12L26 -8L12 -30L22 -26L9 -51L17 -48L5 -72L10 -70Z',c);end()
def temple(x,y,h,c,light):
 group(f'translate({x} {y}) scale({h/250})')
 ln(0,-185,0,-250,c,3)
 for i in range(7):cir(0,-201-5*i,5-i*.45,c)
 for i in range(5):
  a=68-i*6;Y=-36-i*36
  rect(-a*.59,Y,a*1.18,38,c)
  for j in range(-3,4):rect(j*a/7-2,Y+4,4,10,light,op=.77 if j%3 else .36)
  path(f'M{-a} {Y-9} Q{-a+14} {Y+2} 0 {Y-33} Q{a-14} {Y+2} {a} {Y-9} L{a-13} {Y+2}H{-a+13}Z',c)
  ln(-a*.74,Y+21,a*.74,Y+21,c,4)
 end()
def artwork(i,wide):
 R=random.Random(i+123+int(wide));U=R.uniform
 W,H=(1600,370) if wide else (800,450)
 k=str(i)+('w' if wide else 's')
 top,mid,low,far,ridge,near,ink,sun=pal[i]
 grad('sky'+k,[top,mid,low]);grad('sea'+k,[far,near,ink]);grad('glow'+k,[(sun,.67),(sun,.2),(sun,0)],rad=True)
 add(f'<g id="scene{k}">')
 rect(0,0,W,H,url('sky'+k))
 sx,sy= (1070,133) if wide else [(515,137),(540,145),(207,135),(529,150),(588,90),(280,147),(453,141),(553,142),(226,133)][i]
 horizon=round(H*.657)
 if i in [1,4,6,8]:
  for _ in range(136):cir(round(U(0,W)),round(U(0,225)),round(U(.4,2),1),white,round(U(.1,.85),2))
 if i==4:
  grad('aurora',[('#55ffee',0),('#54ffd3',.3),('#77ffaf',.8)])
  path('M-10 230 Q165 85 380 132T830 21V-15H-10Z',url('aurora'))
  for j in range(82):
   x=j*10;y=150+55*cos(x/123+.3)
   path(f'M{x} {y}l45 -160h4Z','#6ffee6',o=.16)
 r=87 if i in [6,3] else 61 if i!=4 else 28
 cir(sx,sy,r*3.5,url('glow'+k));cir(sx,sy,r,sun)
 if i==6:
  cir(sx+3,sy-3,r-1,top);ln(65,170,280,56,'#ffcddd',2,.6);cir(65,170,4,sun)
 for _ in range(28 if wide else 14):
  x=round(U(-90,W));y=round(U(22,horizon-40));w=round(U(65,250))
  path(f'M{x} {y}q{w*.2} -5 {w*.3} -5q{w*.3} -19 {w*.4} -5l{w*.3} 6Z',sun,o=round(U(.035,.19),2))
 if i in [0,2,4,6,8]:
  mx=888 if wide else 398 if i==0 else 482 if i==2 else 355
  my=76 if wide else 105 if i==0 else 66
  group(f'translate({mx} {my}) scale({1.3 if wide else 1} {(horizon-my)/195})')
  path('M-450 205Q-166 147 -38 0L28 0Q177 147 446 205Z',ridge)
  path('M-38 0L28 0Q177 147 446 205L104 190L62 127L91 143L-3 14L-110 154L-67 73L-121 125Z',far)
  path('M-38 0L-22 -3L-10 0L12 -2L28 0Q71 46 134 91L78 61L89 80L32 40L56 78L13 34L21 61L-9 22L-38 64L-34 40L-90 92L-68 54L-145 111L-118 81Z',sun,o=.96)
  path('M-38 0L-13 1L-38 33L-34 21L-106 77Z',white,o=.8)
  end()
 for j,c in enumerate([far,ridge,near]):
  pts=[]
  for x in range(-20,W+25,20):
   y=horizon-26+j*15+(18+j*3)*sin(x/80+j*4)+U(-12,10)-max(0,abs(x-W*.52)-W*.25)*.21
   pts.append((x,y))
  poly(pts+[(W,H),(0,H)],c,.82)
 if i in [1,7]:
  for level,c in enumerate([ridge,near,ink]):
   x=0
   while x<W:
    w=R.randint(16,58);y=R.randint(78+level*48,255+level*12)
    if abs(x-sx)<115:y=max(222,y)
    rect(x,y,w,340-y,c)
    if R.random()<.4:ln(x+w//2,y,x+w//2,y-28,c,3)
    if R.random()<.36:rect(x+3,y,3,308-y,mid if level else sun,op=.8)
    for wy in range(y+9,300,13):
     for wx in range(x+6,x+w-3,10):
      if R.random()<.27:rect(wx,wy,5,3,R.choice([sun,low,'#90daff']),op=round(U(.35,1),1))
    x+=w+R.randint(1,7)
  for y,w in [(142,4),(194,9),(277,24)]:ln(306,y,306,305,ink,w)
  ln(306,32,306,162,ink,3);rect(286,121,40,12,ink,4);rect(288,124,36,3,low)
 if i!=3:
  rect(0,horizon,W,H-horizon,url('sea'+k))
  for j in range(200):
   x=round(U(0,W));y=round(U(horizon,H))
   ln(x,y,x+round(U(4,90)),y,low if j%2 else sun,round(U(.6,2.6),1),round(U(.06,.28),2))
  for j in range(44):
   y=round(U(horizon,H));x=round(sx+U(-1,1)*(y-horizon+32)*.49)
   ln(x,y,x+round(U(4,49)),y,sun,round(U(1,4),1),round(U(.17,.66),2))
 if i==0:
  tx=W-250 if wide else 661
  poly([(tx-196,H),(tx-140,horizon+21),(tx-70,horizon-8),(tx+20,horizon-9),(W,horizon-66),(W,H)],ink)
  temple(tx,horizon-4,217 if wide else 215,ink,sun)
  for j in range(36):
   x=round(U(tx+55,W));pine(x,horizon-6-(x-tx)*.19,U(32,144),ink)
 if i==2:
  poly([(0,240),(94,288),(215,352),(530,450),(0,450)],near)
  for x in range(0,246,7):pine(x,275+x*.48,U(32,172),ink)
  path('M487 372h106l-24 9h-62Z',ink);path('M542 368V281L499 368Z',sun);path('M549 368V304L581 368Z',white)
 if i==3:
  for j,c in enumerate([far,ridge,near,ink]):
   y=220+56*j
   path(f'M0 {y}Q170 {y-90+45*j} 380 {y+12}T800 {y-6}V450H0Z',c)
  for x,y,h in [(260,275,110),(203,273,71),(630,330,62)]:
   group(f'translate({x} {y}) scale({h/100})')
   path('M-4 0L-7 -85Q0 -98 6 -85L7 0M0 -49Q-26 -45 -21 -72M0 -26Q26 -23 23 -55',ink,ink,9);end()
 if i==5:
  for x,y,r,col in [(511,128,66,ridge),(650,199,29,near),(388,190,20,far)]:
   group(f'translate({x} {y}) scale({r/60})')
   path('M-12 72C-115 -35 -32 -65 0 -65S115 -35 12 72Z',col)
   path('M-5 72C-57 -24 -20 -65 0 -65S57 -24 5 72Z',low)
   path('M-1 72Q-21 -45 0 -65Q21 -45 1 72Z',col)
   rect(-9,80,18,12,near,2);end()
 if i==8:
  for x in [215,605]:
   rect(x-6,92,12,250,ink);ln(x-13,130,x+13,130,ink,4)
  path('M0 231Q135 213 215 97Q405 313 605 97Q719 228 800 231','none',ink,5)
  for x in range(220,604,16):ln(x,100+107*(1-((x-410)/195)**2),x,251,ink,1.6)
  ln(0,251,800,251,ink,17);ln(0,245,800,245,sun,2)
 if i in [4,6,7,1,5,8,0]:
  for side in range(2):
   if i==0 and side==1:continue
   group(f'translate({W if side else 0} 0) scale({-1 if side else 1} 1)')
   path(f'M0 {H-142}Q114 {H-62} 374 {H}H0Z',ink)
   if i not in [7,1,8]:
    for x in range(0,260,9):pine(x,H-111+x*.427,U(30,152)*(1-x/355),ink)
   end()
 if i not in [1,4,6]:
  for j in range(5):
   x=round(sx-(365 if wide else 205 if i==0 else 125)+U(-70,24));y=round(sy+U(-65,22))
   path(f'M{x} {y}q7 0 10 5q4 -7 12 -9','none',near,2.1)
 end()
def pic(i,x,y,w,h,r=12,wide=False):
 global seq
 seq+=1;cid='mask'+str(seq)
 add(f'<clipPath id="{cid}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/></clipPath>')
 W,H=(1600,370) if wide else (800,450)
 sc=max(w/W,h/H)
 add(f'<g clip-path="url(#{cid})"><use xlink:href="#scene{i}{"w" if wide else "s"}" transform="translate({x+(w-W*sc)/2} {y+(h-H*sc)/2}) scale({sc})"/></g>')
names=['首页推荐','视频播放','作者主页','下载管理','设置']
files=['01-Home','02-Player','03-Creator','04-Downloads','05-Settings']
titles=['暮色富士山 · 日落时分','夜行东京，霓虹与晚风','在湖畔等一场风','穿越沙海的黄昏','极光之下，万籁俱寂','乘热气球飞过云端','月蚀 · 另一个星球','城市余晖与归途','海湾大桥的蓝调时刻']
authors=['山野放映室','光影手记','山野放映室','旷野计划','北境漫游','山野放映室','天穹实验室','南方旅人','山野放映室']
dur=['18:42','12:36','08:17','24:05','16:29','10:54','06:28','21:15','14:32']
views=['128.6 万','46.2 万','82.5 万','31.7 万','65.8 万','23.9 万','18.4 万','56.1 万','39.2 万']
dates=['3 天前','2 小时前','昨天','3 天前','5 天前','6 天前','1 周前','2 周前','3 周前']
def avatar(i,x,y,r=11):
 if i in [0,2,5,8]:i=0
 cir(x,y,r,[accent,'#baa2fa','#87cce6','#e59a76','#76d9bc','#ffaf77','#db99e5','#f2c67c','#80cfe8'][i])
 group(f'translate({x} {y}) scale({r/18})')
 if i==0:
  path('M-14 7L-4 -10L0 -3L4 -9L14 7Z',dark);path('M-8 7L-3 0L1 7Z',accent);cir(9,-8,2.5,dark)
 elif i%2:ic('moon',0,0,21,dark,True)
 else:ic('compass',0,0,23,dark)
 end()
def start(p):
 global A,seq
 A=[];seq=0
 add(f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1440" height="960" viewBox="0 0 1440 960" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>PGo · {names[p]}</title><defs>')
 grad('left',[('#0d0d19',.96),('#171322',.75),('#271d32',.19),('#181321',0)],True)
 grad('bottom',[('#05050a',0),('#05050a',.84)])
 grad('top',[('#05050a',.58),('#05050a',0)])
 grad('active',['#412e20','#30251f'],True)
 if p in (0,2):artwork(0,True)
 if p in (0,1,2,3):
  for i in ([0,1,2] if p==3 else range(9)):artwork(i,False)
 add('</defs>')
 rect(0,0,1440,960,bg)
 add('<g id="navigation">')
 rect(0,0,206,960,rail);ln(206,0,206,960,'#25262e')
 rect(24,20,34,32,accent,10);ic('play',41,36,18,dark,True)
 t(68,45,'P',29,white,800);t(86,45,'Go',29,accent,800)
 ic('menu',174,36,19)
 for yy,cap in [(98,'发现'),(386,'我的媒体'),(674,'工具')]:t(26,yy,cap,12,dim,600,spacing=1)
 for idx,(k,v) in enumerate([('home','首页推荐'),('compass','为你推荐'),('heart','我的关注'),('grid','分类与标签'),('people','作者与出演者'),('star','收藏夹'),('history','观看历史'),('queue','播放队列'),('down','下载管理'),('folder','本地视频'),('link','链接播放'),('speed','播放自检'),('set','设置')]):
  y=134+idx*47+(53 if idx>=5 else 0)+(53 if idx>=10 else 0)
  on=idx==[0,10,4,8,12][p]
  if on:rect(13,y-21,180,42,url('active'),9);rect(13,y-9,3,18,accent,1.5)
  ic(k,36,y,19,accent if on else '#bbbcc8')
  t(59,y+5,v,15,accent if on else '#d4d5df',600 if on else 400)
  if idx in (7,8):t(171,y+5,6 if idx==7 else 3,13,accent if idx==8 else dim,500,'middle')
 ln(22,864,184,864)
 avatar(1,39,910,17);t(68,906,'本地用户',14,white,600);t(68,927,'Windows',12,dim);ic('more',174,911,21)
 end()
 add('<g id="titlebar">')
 rect(206,0,1234,72,'#131419');ln(206,72,1440,72,'#24252c')
 ic('back',246,36,21,white if p else '#696c7a');ic('right',283,36,19,'#656977')
 rect(316,15,515,42,'#21232b',12,'#30323c');ic('search',340,36,19)
 t(359,41,'搜索视频、作者或粘贴链接',14,dim)
 rect(757,25,60,22,'#292b33',5,'#40414b');t(787,41,'Ctrl + K',12,mut,500,'middle')
 ic('eye',1015,36,20);t(1034,41,'隐私模式',14,mut)
 ic('external',1131,36,18);t(1148,41,'官网',14,mut)
 ic('bell',1221,36,20);cir(1228,28,4,accent)
 ln(1255,24,1255,48,'#353741')
 for j,k in enumerate(['min','max','close']):ic(k,1295+j*56,36,18,'#d6d7df')
 end()
 add('<g id="content">')
def finish(p):
 end();add('</svg>')
 (out/('PGo-'+files[p]+'.svg')).write_text(''.join(A),encoding='utf8')
def cover(i,x,y,w,h,rad=11,progress=0):
 pic(i,x,y,w,h,rad)
 rect(x+w-59,y+h-29,51,21,'#080912',5,op=.83);t(x+w-33.5,y+h-14,dur[i],12,white,600,'middle')
 if progress:
  rect(x+6,y+h-4,w-12,3,'#ffffff',1.5,op=.26);rect(x+6,y+h-4,(w-12)*progress,3,accent,1.5)
def tile(i,x,y,author=False,hover=False):
 cover(i,x,y,280,157,12,.42 if i==2 and not author else 0)
 if hover:
  rect(x,y,280,157,'#070813',12,op=.24)
  for j,k in enumerate(['star','plus']):
   rect(x+237,y+10+j*37,32,32,'#11121d',8,op=.89);ic(k,x+253,y+26+j*37,17,white)
  cir(x+140,y+79,23,'#11111a',.65);ic('play',x+141,y+79,20,white,True)
 t(x+1,y+184,titles[i],16,accent if hover else white,600)
 ic('more',x+269,y+179,18)
 if author:t(x+1,y+211,views[i]+' 次播放   ·   '+dates[i],13,mut)
 else:
  avatar(i,x+11,y+208,10);t(x+29,y+213,authors[i],13,mut)
  t(x+279,y+213,views[i]+' 播放',13,mut,400,'end')
def tiles(ids,y,author=False):
 for j,i in enumerate(ids):tile(i,238+j%4*296,y+j//4*244,author,j==1 and not author)
def hero(y,h):
 pic(0,238,y,1168,h,17,True);rect(238,y,1168,h,url('left'),17)
def tabs(x,y,labels,ix,step=110):
 for j,v in enumerate(labels):
  t(x+j*step,y,v,16,accent if j==ix else mut,600 if j==ix else 400)
  if j==ix:rect(x+j*step,y+13,32,3,accent,1.5)
def home():
 start(0);hero(98,256)
 rect(270,126,83,26,'#493128',7);t(311,144,'今日精选',13,accent,600,'middle')
 t(269,206,'暮色富士山',38,white,700,spacing=1)
 t(271,238,'山野放映室    ·    128.6 万次播放    ·    18:42',14,'#dfdce1')
 btn(270,270,130,'立即播放','play',True,43)
 rect(411,270,44,43,'#ffffff',10,op=.13);ic('star',433,291,20,white)
 dots(1297,322,4)
 t(238,412,'首页推荐',24,white,700)
 for j,v in enumerate(['综合推荐','本周热门','最新发布']):
  x=375+j*99
  if j==1:rect(x,384,88,36,'#392b20',18)
  t(x+44,407,v,14,accent if j==1 else mut,600 if j==1 else 400,'middle')
 sel(1084,384,134,'全部类型')
 btn(1230,384,88,'筛选','filter',h=36)
 ic('grid',1346,402,18,accent);ic('refresh',1394,402,19)
 tiles([1,2,3,4,5,6,7,8],444)
 finish(0)
def player():
 start(1)
 pic(0,238,101,822,462,14)
 rect(238,101,822,85,url('top'),14);rect(238,435,822,128,url('bottom'),14)
 ic('back',268,132,20,white);t(290,138,'返回列表',14,white,500)
 ic('more',1028,132,21,white)
 rect(260,495,778,4,'#ffffff',2,op=.25);rect(260,495,457,4,'#e0d5d7',2,op=.46);rect(260,495,322,4,accent,2);cir(582,497,6,accent)
 for x,k in [(273,'pause'),(314,'next'),(356,'vol'),(935,'mini'),(980,'wide'),(1025,'expand')]:ic(k,x,531,21,white,k in ['pause','next'])
 t(384,536,'07:44  /  18:42',14,white,500);t(776,536,'1080P',14,white,600);t(855,536,'1.0×',15,white,600)
 t(238,608,titles[0],25,white,700);t(239,636,'128.6 万次播放   ·   3 天前发布',14,mut)
 btn(835,584,100,'收藏','star');btn(948,584,112,'下载','down',True)
 ln(238,660,1060,660);avatar(0,264,714,26);t(307,710,'山野放映室',18,white,600);t(307,734,'86 部作品   ·   12.8 万关注',13,mut)
 btn(950,695,110,'关注','plus',on=True)
 rect(238,766,822,140,panel,13)
 t(260,800,'视频简介',16,white,600);t(260,831,'从日落到入夜，在山脚下看最后一束光落进湖面。建议佩戴耳机，听听远处的风声。',15,'#c4c6d0')
 for j,v in enumerate(['自然风光','旅行','沉浸式','日落']):
  x=[260,362,436,526][j];w=[92,64,80,64][j];rect(x,851,w,30,soft,8);t(x+w/2,871,v,13,mut,500,'middle')
 tabs(1090,128,['相关推荐','播放队列  6'],0,112);ic('list',1393,123,20)
 ln(1090,151,1406,151)
 for j,i in enumerate([2,4,3,5,1,6,7]):
  y=172+108*j
  cover(i,1090,y,145,82,9)
  t(1249,y+18,titles[i],14,white,600)
  t(1249,y+48,authors[i],13,mut)
  t(1249,y+73,views[i]+'播放',12,dim);ic('more',1392,y+68,16)
 finish(1)
def creator():
 start(2);hero(98,207)
 cir(321,300,58,bg);avatar(0,321,300,52)
 t(402,343,'山野放映室',25,white,700);t(403,374,'86 部作品    ·    12.8 万关注    ·    1,629 万次播放',14,mut)
 btn(1129,323,144,'官网个人页','external');btn(1285,323,121,'关注','plus',True)
 tabs(238,432,['上传作品','主页视频','出演作品','关键词相关'],0,120)
 sel(1266,406,140,'最新发布')
 ln(238,452,1406,452)
 tiles([0,2,5,8,3,6,4,1],475,True)
 finish(2)
def downloads():
 start(3)
 t(238,137,'下载管理',27,white,700)
 btn(1127,104,138,'打开目录','folder')
 btn(1277,104,129,'新建下载','plus',True)
 tabs(238,197,['下载中  3','已完成  12','失败  1'],0,120);ln(238,218,1406,218)
 ic('speed',1157,191,18,green);t(1176,196,'8.6 MB/s',14,green,600);btn(1277,172,129,'全部暂停','pause')
 rect(238,245,1168,182,panel,14,'#36333a')
 pic(0,258,265,251,141,9)
 t(533,289,titles[0],19,white,600);t(534,318,'山野放映室    ·    1080P    ·    MP4',14,mut)
 t(534,358,'628 MB / 980 MB',14,white,500);t(702,358,'剩余 41 秒',14,mut)
 t(1182,358,'64.1%',16,accent,600,'end')
 rect(534,377,648,6,'#393b45',3);rect(534,377,415,6,accent,3)
 for j,k in enumerate(['pause','close']):
  rect(1270+j*56,314,42,42,soft,10,'#393c46');ic(k,1291+j*56,335,18,white,k=='pause')
 t(238,484,'等待下载',20,white,600);t(342,484,'2',16,mut);t(1406,482,'清空等待',14,mut,500,'end')
 for j,i in enumerate([1,2]):
  y=507+j*112
  rect(238,y,1168,100,panel,12)
  t(264,y+56,'0'+str(j+1),15,dim,500)
  pic(i,304,y+14,128,72,7)
  t(455,y+42,titles[i],16,white,600);t(455,y+68,authors[i]+'    ·    '+dur[i],13,mut)
  t(884,y+55,['1080P','720P'][j],14,mut);t(1007,y+55,'MP4',14,mut)
  cir(1133,y+50,3,dim);t(1146,y+55,'等待中',14,mut)
  ic('play',1302,y+50,17,white);ic('close',1362,y+50,18)
 rect(238,799,1168,118,panel,13)
 ic('folder',274,835,22,accent);t(300,840,'保存位置',16,white,600);t(300,876,r'D:\Videos\PGo',15,mut)
 ln(639,823,639,891)
 t(673,840,'磁盘可用空间',14,mut);t(673,876,'126.8 GB / 512 GB',16,white,600)
 rect(875,865,224,6,'#383b46',3);rect(875,865,168,6,'#8b91a3',3)
 btn(1244,839,138,'下载设置','set')
 finish(3)
def toggle(x,y,on):
 rect(x,y,42,24,accent if on else '#444752',12)
 cir(x+(30 if on else 12),y+12,9,dark if on else '#ecedf4')
def settings():
 start(4)
 t(238,136,'设置',27,white,700)
 ic('check',1314,126,16,green);t(1330,131,'已自动保存',14,mut)
 for j,(k,v) in enumerate([('photo','外观与布局'),('compass','推荐偏好'),('play','播放'),('down','下载'),('shield','隐私与历史'),('monitor','系统与窗口'),('info','关于 PGo')]):
  y=192+j*54
  if j==0:rect(238,y-22,192,44,'#362a21',10)
  ic(k,262,y,19,accent if j==0 else mut);t(284,y+5,v,15,accent if j==0 else '#d4d5df',600 if j==0 else 400)
 ln(452,169,452,910)
 t(484,196,'外观与布局',21,white,600);t(1404,195,'恢复默认外观',14,mut,500,'end')
 rect(484,221,922,403,panel,15)
 t(510,260,'主题配色',17,white,600)
 colors=[('琥珀',accent,'#101115','#24262e'),('海盐','#7dcaff','#0b1521','#1a2c42'),('薄荷','#68e2bd','#0b1817','#19352d'),('紫藤','#bfabff','#161320','#302843'),('蔷薇','#ff9cb7','#1c1219','#412232'),('青瓷','#99d8dc','#10191c','#20383e'),('青柠','#bedc78','#14190f','#2b3720'),('珊瑚','#ff927c','#1b1412','#432925'),('月光','#c8d2ea','#13161d','#2d3545'),('曜黑','#f3f3f3','#030303','#1c1c1d')]
 for j,(name,col,base,tone) in enumerate(colors):
  x=511+j%5*177;y=287+j//5*161
  if j==0:rect(x-4,y-4,168,110,col,12);rect(x-2,y-2,164,106,panel,10)
  rect(x,y,160,102,base,9,'#393a43')
  rect(x+9,y+10,32,82,tone,5);rect(x+14,y+19,21,5,col,2)
  for l in range(4):rect(x+14,y+34+12*l,19,3,col,1,op=.25)
  rect(x+50,y+11,87,7,tone,3)
  rect(x+50,y+27,100,35,tone,5)
  cir(x+67,y+44,10,col);ic('play',x+67,y+44,9,dark,True)
  rect(x+84,y+39,48,4,col,2,op=.9);rect(x+84,y+48,33,3,col,1.5,op=.44)
  for l in range(3):rect(x+50+l*35,y+70,30,21,tone,3)
  t(x+80,y+129,name,14,col if j==0 else '#d0d1db',500,'middle')
  if j==0:cir(x+147,y+11,11,col);ic('check',x+147,y+11,14,dark)
 rect(484,644,922,266,panel,15)
 for j,(v,desc) in enumerate([('视频卡片密度','调整首页、搜索结果和作者主页的卡片大小'),('界面动效','切换页面和悬停时使用过渡动画'),('启动时折叠侧边栏','收起导航文字，为视频列表留出更多空间')]):
  y=644+88*j
  if j:ln(510,y,1380,y)
  t(510,y+38,v,16,white,600);t(510,y+64,desc,13,mut)
  if j:toggle(1335,y+32,j==1)
  else:sel(1244,y+25,133,'标准布局')
 finish(4)
home();player();creator();downloads();settings()
