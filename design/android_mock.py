from pathlib import Path
exec(Path('design/make_design.py').read_text(encoding='utf8').split('home();player();')[0])
start(0)
A=A[:A.index('</defs>')+1]
A[0]=A[0].replace('1440','1344').replace('960','1980').replace('首页推荐','Android')
rect(0,0,1344,1980,'#272931')
t(48,60,'PGo',34,white,750);t(130,60,'Android',32,accent,600);t(1296,56,'移动端界面设计    /    390 × 844     ·     01',16,mut,500,'end')
def mid(x,y,s,n=14,c=white,b=500):t(x,y,s,n,c,b,'middle')
def pill(x,y,w,s,on=False):
 rect(x,y,w,32,accent if on else soft,16);mid(x+w/2,y+21,s,13,dark if on else white,600)
def head(s):
 ic('back',26,61,23,white);t(56,68,s,20,white,700)
def section(y,s,more=''):
 t(16,y,s,18,white,700)
 if more:t(351,y-1,more,13,mut,400,'end');ic('right',366,y-6,16)
def grid(y,ids):
 for j,i in enumerate(ids):
  x=16+j%2*185;Y=y+j//2*159
  cover(i,x,Y,173,98,10);t(x,Y+119,titles[i],14,white,600);t(x,Y+140,authors[i]+' · '+views[i]+'次',11.5,mut)
def rows(y,ids):
 for j,i in enumerate(ids):
  Y=y+j*90;cover(i,16,Y,132,74,9);t(161,Y+19,titles[i],14,white,600);t(161,Y+43,authors[i],12,mut);t(161,Y+64,views[i]+'次播放 · '+dates[i],12,mut);ic('more',360,Y+55,19)
def search(y,w=358):
 rect(16,y,w,42,soft,21);ic('search',39,y+21,19);t(58,y+26,'搜索视频或粘贴链接',14,mut);ic('link',w-7,y+21,18)
def tabs2(y,labels):
 x=16
 for j,s in enumerate(labels):
  t(x,y,s,17 if not j else 15,white if not j else mut,650);w=len(s)*16
  if not j:rect(x+w/2-10,y+9,21,3,accent,2)
  x+=w+25
def nav(k):
 rect(0,761,390,83,rail);ln(0,761,390,761)
 for j,(s,i) in enumerate(zip(['首页','发现','关注','我的'],['home','compass','heart','people'])):
  x=48+j*98;c=accent if j==k else mut
  ic(i,x,784,23,c,j==k and j in [0,2]);mid(x,811,s,12,c,600)
def follow(y):
 avatar(0,36,y,20);t(68,y+6,authors[0],16,white,650);pill(287,y-16,86,'＋ 关注',True)
def mini(y):
 rect(10,y,370,62,'#292b35',14,line);pic(0,18,y+8,80,46,7);t(109,y+25,titles[0],13,white,600);t(109,y+45,'06:14  /  18:42',12,mut);ic('pause',306,y+31,21,white,True);ic('close',354,y+31,20);rect(26,y+60,112,2,accent,1)
for p,label in enumerate(['首页推荐','发现与搜索','视频播放','作者主页','我的媒体库','设置与隐私']):
 x=48+p%3*429;y=128+p//3*955
 t(x,y-17,'0'+str(p+1),15,accent,700);t(x+34,y-17,label,17,white,600)
 group(f'translate({x} {y})');add(f'<clipPath id="screen{p}"><rect width="390" height="844" rx="26"/></clipPath><g clip-path="url(#screen{p})">')
 rect(0,0,390,844,bg)
 if p==0:
  rect(16,42,30,30,accent,9);ic('play',31,57,16,dark,True);t(54,65,'PGo',23,white,750);ic('history',308,57,22,white);ic('eye',360,57,22,white)
  search(87);tabs2(165,['推荐','为你推荐','热门','最新']);ic('filter',358,159,20)
  pic(0,16,191,358,199,14);rect(16,191,358,199,url('bottom'),14);t(32,344,titles[0],20,white,700);t(32,370,'山野放映室  ·  18:42',13);cir(337,351,21,accent);ic('play',337,351,19,dark,True)
  section(426,'精选视频','换一批');grid(443,[1,2,4,3]);nav(0)
 if p==1:
  section(66,'发现');ic('history',357,60,22);search(88);tabs2(169,['分类','标签','作者与出演者'])
  for j,s in enumerate(['风景','城市','旅行','自然','夜景','航拍']):
   X=16+j%3*122;Y=199+j//3*82;pic([0,1,5,2,4,8][j],X,Y,114,72,10);rect(X,Y,114,72,'#070812',10,op=.4);mid(X+57,Y+42,s,16,white,700)
  section(392,'热门搜索','换一批')
  for j,s in enumerate(['富士山','东京夜景','极光','旅行纪录片','日落','星空']):
   X=16+j%2*184;Y=429+j//2*40;t(X,Y,str(j+1).zfill(2),14,accent if j<3 else dim,700);t(X+32,Y,s,15)
  section(562,'推荐作者','查看全部')
  for j,i in enumerate([0,1,4,3]):
   X=58+91*j;avatar(i,X,618,27);mid(X,672,authors[i],13)
  mini(689);nav(1)
 if p==2:
  pic(0,0,33,390,220,0);rect(0,33,390,220,url('bottom'));rect(0,33,390,72,url('top'));ic('chev',26,58,25,white);ic('mini',310,58,21,white);ic('more',360,58,21,white)
  cir(195,143,27,'#101115',.65);ic('pause',195,143,23,white,True);t(16,218,'06:14  /  18:42',13);t(259,218,'1.0×',13);ic('expand',360,213,20,white);rect(16,234,358,3,mut,2);rect(16,234,119,3,accent,2);cir(135,235,5,accent)
  t(16,291,titles[0],21,white,700);ic('chev',358,285);t(16,317,'128.6 万次播放  ·  3 天前',13,mut);follow(356)
  for j,(i,s) in enumerate(zip(['star','queue','link'],['已收藏','加入队列','复制链接'])):
   X=16+j*122;rect(X,395,114,43,soft,12);c=accent if not j else white;ic(i,X+23,416,18,c,not j);t(X+42,421,s,13,c)
  tabs2(482,['相关推荐','播放队列  3']);rows(514,[2,5,8]);mid(195,809,"查看更多",13,mut)
 if p==3:
  pic(0,0,0,390,205,0,True);rect(0,0,390,205,url('top'));ic('back',28,61,24,white);ic('more',357,61,22,white);cir(58,202,41,bg);avatar(0,58,202,36);pill(284,220,90,'＋ 关注',True);t(18,278,authors[0],23,white,700);t(18,305,'42 部作品    ·    128.6 万次播放',14,mut)
  tabs2(353,['最新作品','最多播放']);grid(385,[0,2,5,8]);mini(696);nav(2)
 if p==4:
  t(16,69,'我的',24,white,700);ic('set',358,62,24,white)
  for j,(i,s) in enumerate(zip(['history','queue','folder','link'],['观看历史','播放队列','本地视频','链接播放'])):
   X=56+93*j;rect(X-23,97,46,46,soft,15);ic(i,X,120,23,accent);mid(X,167,s,13)
  section(220,'收藏夹','管理')
  for j,s in enumerate(['默认收藏','旅行灵感','夜色']):
   X=16+j*122;pic([0,5,1][j],X,246,114,85,10);rect(X,246,114,85,url('bottom'),10);t(X+10,318,str([16,8,5][j])+' 部',12);t(X,354,s,14)
  section(409,'最近观看');rows(432,[0,2,4]);mid(195,729,"查看全部历史",13,mut);nav(3)
 if p==5:
  head('设置')
  for Y,title,items in [(121,'外观',[('主题','深色 · 暖橙'),('紧凑布局',False),('界面动效',True)]),(362,'浏览与隐私',[('推荐内容偏好','自定义'),('隐私模式',False),('记录搜索历史',True),('清空搜索记录','')]),(661,'应用',[('播放自检',''),('关于 PGo','Android')])]:
   t(19,Y,title,14,accent,600);rect(16,Y+15,358,len(items)*56,panel,16)
   for j,(s,v) in enumerate(items):
    Y1=Y+43+j*56;t(32,Y1+6,s,15)
    if j:ln(32,Y1-28,358,Y1-28)
    if type(v)==bool:toggle(314,Y1-12,v)
    else:t(331,Y1+5,v,13,mut,400,'end');ic('right',350,Y1,17)
 t(22,23,'9:41',13,white,700);path('M305 21L316 10V21Z M321 13Q329 7 337 13L329 22Z',white);rect(343,11,21,11,white,3);rect(365,14,2,5,white,1);rect(134,833,122,4,white,2)
 end();end()
add('</svg>')
(out/'PGo-Android.svg').write_text(''.join(A),encoding='utf8')

