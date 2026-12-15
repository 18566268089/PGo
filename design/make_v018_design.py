from pathlib import Path
from html import escape

base_code = Path('design/make_design.py').read_text(encoding='utf8').split('home();player();')[0]
ns = {}
exec(base_code, ns)

# Re-bind helpers from make_design.py into module globals
for k, v in ns.items():
    if k not in ('__builtins__',):
        globals()[k] = v

out = Path('design')

def add_svg(s):
    ns['A'].append(s)

def sync_ns():
    ns['A'] = globals()['A']

def begin_desktop(title, nav_idx, with_art=True):
    ns['A'] = []
    ns['seq'] = 0
    globals()['A'] = ns['A']
    add(f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1440" height="960" viewBox="0 0 1440 960" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>{escape(title)}</title><defs>')
    grad('left',[('#0d0d19',.96),('#171322',.75),('#271d32',.19),('#181321',0)],True)
    grad('bottom',[('#05050a',0),('#05050a',.86)])
    grad('top',[('#05050a',.58),('#05050a',0)])
    grad('active',['#412e20','#30251f'],True)
    if with_art:
        artwork(0, True)
        for i in range(9):
            artwork(i, False)
    add('</defs>')
    rect(0,0,1440,960,bg)
    # Sidebar
    add('<g id="navigation">')
    rect(0,0,206,960,rail); ln(206,0,206,960,'#25262e')
    rect(24,20,34,32,accent,10); ic('play',41,36,18,dark,True)
    t(68,45,'P',29,white,800); t(86,45,'Go',29,accent,800)
    ic('menu',174,36,19)
    for yy,cap in [(98,'发现'),(386,'我的媒体'),(674,'工具')]:
        t(26,yy,cap,12,dim,600,spacing=1)
    nav_items = [
        ('home','首页推荐'),('compass','为你推荐'),('heart','我的关注'),('grid','分类与标签'),('people','作者与出演者'),
        ('star','收藏夹'),('history','观看历史'),('queue','播放队列'),('down','下载管理'),('folder','本地视频'),
        ('link','链接播放'),('speed','播放自检'),('set','设置')
    ]
    for idx,(k,v) in enumerate(nav_items):
        y = 134+idx*47+(53 if idx>=5 else 0)+(53 if idx>=10 else 0)
        on = idx == nav_idx
        if on:
            rect(13,y-21,180,42,url('active'),9); rect(13,y-9,3,18,accent,1.5)
        ic(k,36,y,19,accent if on else '#bbbcc8')
        t(59,y+5,v,15,accent if on else '#d4d5df',600 if on else 400)
        if idx in (7,8):
            t(171,y+5,6 if idx==7 else 2,13,accent if idx==8 else dim,600,'middle')
    ln(22,864,184,864)
    avatar(1,39,910,17); t(68,906,'本地用户',14,white,600); t(68,927,'Windows · v0.18.0',12,dim)
    end()
    # Header
    add('<g id="titlebar">')
    rect(206,0,1234,72,'#131419'); ln(206,72,1440,72,'#24252c')
    ic('back',246,36,21,white if nav_idx else '#696c7a')
    rect(282,15,530,42,'#21232b',12,'#30323c'); ic('search',306,36,19)
    t(326,41,'搜索视频、作者或粘贴链接',14,dim)
    rect(738,25,60,22,'#292b33',5,'#40414b'); t(768,41,'Ctrl + K',12,mut,500,'middle')
    rect(922,19,34,34,'#21232b',9,'#30323c'); t(939,41,'?',15,mut,700,'middle')
    ic('eye',996,36,20); t(1015,41,'隐私模式',14,mut)
    ic('external',1111,36,18); t(1128,41,'官网',14,mut)
    ln(1200,24,1200,48,'#353741')
    for j,k in enumerate(['min','max','close']):
        ic(k,1245+j*56,36,18,'#d6d7df')
    end()
    add('<g id="content">')

def save_svg(filename):
    end()
    add('</svg>')
    (out / filename).write_text(''.join(ns['A']), encoding='utf8')

def pill_chip(x,y,w,h,label,active=False):
    rect(x,y,w,h,'#392b21' if active else soft,h/2,accent if active else '#363842')
    t(x+w/2,y+h/2+5,label,13,accent if active else '#d6d7e2',600 if active else 400,'middle')

# 1. Windows Home UX (Filters, Columns, Preview Scrubbing, Card Menu, Back-to-Top)
def build_home_ux():
    begin_desktop('PGo v0.18.0 · 首页浏览交互精修', 0, True)
    # Compact spotlight
    pic(0,238,94,1168,186,16,True); rect(238,94,1168,186,url('left'),16)
    rect(268,116,80,24,'#493128',7); t(308,133,'今日精选',12,accent,600,'middle')
    t(268,178,'暮色富士山 · 4K 沉浸版',30,white,700)
    t(270,206,'山野放映室   ·   128.6 万次播放   ·   18:42',13,'#dfdce1')
    btn(268,224,122,'立即播放','play',True,38)
    rect(400,224,40,38,'#ffffff',9,op=.13); ic('star',420,243,18,white)
    dots(1297,252,4)

    # Streamlined feed toolbar (no redundant density button)
    t(238,326,'首页推荐',22,white,700)
    for j,v in enumerate(['精选','本周热门','最新发布']):
        x = 356+j*94
        if j==1: rect(x,300,84,34,'#392b20',17)
        t(x+42,322,v,14,accent if j==1 else mut,600 if j==1 else 400,'middle')
    sel(992,300,118,'自定义筛选')
    btn(1120,300,104,'筛选 · 2','filter',h=34,on=True)
    sel(1234,300,92,'⊞ 4 列')
    rect(1336,300,36,34,soft,9,'#363842'); ic('refresh',1354,317,17,accent)
    rect(1380,300,26,34,'none',9); t(1393,322,'⋮',17,mut,700,'middle')

    # Advanced Filter Bar
    rect(238,346,1168,50,panel,12,line)
    t(258,376,'高级筛选',13,accent,600)
    sel(332,353,128,'时间：本周')
    sel(472,353,152,'时长：15–30 分钟')
    sel(636,353,136,'清晰度：仅高清')
    pill_chip(788,356,88,30,'清除筛选',False)
    t(1388,376,'已自动补拉 1 页 · 共 24 条符合条件',12,mut,400,'end')

    # 8 video cards (4x2)
    ids = [1,2,3,4,5,6,7,8]
    for j,i in enumerate(ids):
        x = 238 + (j%4)*296
        y = 416 + (j//4)*246
        if j == 1:
            # Card 2: Dynamic cover preview + horizontal scrubbing bar
            pic(i,x,y,280,157,12)
            rect(x,y,280,157,'#000000',12,op=.12)
            rect(x+10,y+10,82,22,'#101115',6,accent,op=.9)
            cir(x+23,y+21,4,accent)
            t(x+33,y+25,'预览 6/10',11,white,600)
            rect(x+221,y+128,51,21,'#080912',5,op=.85); t(x+246.5,y+143,dur[i],12,white,600,'middle')
            # Scrubbing progress bar + cursor indicator
            rect(x,y+153,280,4,'#000000',2,op=.6)
            rect(x,y+153,168,4,accent,2)
            cir(x+168,y+155,5,white)
            t(x+1,y+182,titles[i],15,accent,600)
            t(x+1,y+206,authors[i]+' · '+views[i]+' 播放',12.5,mut)
            t(x+279,y+182,'⋯',18,mut,700,'end')
        else:
            cover(i,x,y,280,157,12,0)
            t(x+1,y+182,titles[i],15,white,600)
            t(x+1,y+206,authors[i]+' · '+views[i]+' 播放',12.5,mut)
            if j == 0:
                rect(x+1,y+216,74,20,'#2b221a',6); t(x+38,y+230,'观看兴趣',11,accent,600,'middle')
            rect(x+252,y+168,28,24,'#252731' if j==2 else 'none',7)
            t(x+266,y+184,'⋯',17,accent if j==2 else mut,700,'middle')

    # Card 3 popup context menu (clean replacement for crowded buttons)
    mx, my = 890, 608
    rect(mx,my,186,162,'#20222b',12,'#3f4250')
    menu_rows = [('eye','不感兴趣',white),('shield','屏蔽作者 · '+authors[3],'#ff9b82'),('filter','屏蔽主标签','white'),('down','加入下载队列',accent)]
    for k,(ico,lbl,col) in enumerate(menu_rows):
        ry = my+10+k*36
        if k==1: rect(mx+8,ry,170,32,'#2d2528',8)
        ic(ico,mx+26,ry+16,15,col)
        t(mx+44,ry+21,lbl,13,col,500)

    # Infinite scroll footer + Back-to-Top FAB
    t(822,928,'下滑自动加载下一批 · 已展示 24 / 240 条',13,mut,400,'middle')
    # Back-to-top floating button
    cir(1382,896,24,panel); path('M1382 905V887M1374 895L1382 887L1390 895','none',accent,2.2)
    rect(1358,872,48,48,'none',24,accent,op=.55)

    save_svg('PGo-v018-01-Home-UX.svg')

# 2. Windows Settings: Dedicated "Data & Security" Tab + Unified Dark Modal Dialog
def build_settings_security():
    begin_desktop('PGo v0.18.0 · 设置（数据与安全 + 统一弹窗）', 12, False)
    t(238,122,'设置',26,white,700)
    t(1310,118,'更改后自动保存',13,mut,400,'end')
    btn(1330,96,76,'完成',h=36)

    # Left settings nav (new "数据与安全" category)
    cats = [('photo','外观与布局'),('compass','推荐偏好'),('play','播放'),('down','下载'),('eye','隐私与历史'),('shield','数据与安全'),('monitor','系统与窗口'),('info','关于 PGo')]
    for idx,(ico,lbl) in enumerate(cats):
        y = 166 + idx*50
        on = idx == 5
        if on: rect(238,y-18,196,42,'#392b21',10)
        ic(ico,262,y+3,18,accent if on else mut)
        t(286,y+8,lbl,15,accent if on else '#cfd1dc',600 if on else 400)
    ln(452,152,452,900,line)

    # Right content: Data & Security
    t(482,174,'数据与安全',21,white,700)

    # Card 1: Backup & Restore
    rect(482,196,924,146,panel,15,line)
    t(508,230,'收藏、关注与历史备份',16,white,600)
    t(508,256,'导出包含收藏夹、关注列表、观看历史、队列、屏蔽词与推荐权重。支持 PBKDF2 + AES-GCM 口令加密。',13,mut)
    btn(508,280,156,'导出加密备份','down',True,38)
    btn(678,280,132,'导入恢复','folder',False,38)
    t(830,304,'上次导出：2026-12-16 00:55',12.5,dim)

    # Card 2: LAN Encrypted Sync
    rect(482,362,924,202,panel,15,line)
    t(508,396,'Windows ↔ Android 局域网加密同步',16,white,600)
    rect(780,378,128,24,'#1d332c',12,green,op=.9); t(844,394,'AES-GCM 端到端加密',11.5,green,600,'middle')
    t(508,422,'同一 Wi-Fi 下直连双向合并，不经过任何云端服务器，5 分钟后自动关闭端口。',13,mut)
    rect(508,444,536,96,'#14161c',12,'#303340')
    t(530,474,'电脑端同步地址',12,dim); t(530,504,'192.168.1.5:48123',19,white,700)
    ln(748,458,748,526,line)
    t(772,474,'6 位配对码（剩余 04:32）',12,dim); t(772,506,'482  910',22,accent,800,spacing=2)
    btn(1066,468,146,'关闭同步服务','close',False,38)
    t(1066,528,'等待安卓端连接…',12.5,accent)

    # Card 3: App Lock
    rect(482,584,924,166,panel,15,line)
    t(508,618,'应用密码锁',16,white,600)
    rect(606,600,66,24,'#392b21',12); t(639,616,'已开启',12,accent,600,'middle')
    t(508,644,'启动应用及切后台超时返回时需验证密码（仅保存加盐 SHA-256 哈希）。',13,mut)
    btn(508,672,116,'修改密码','shield',False,36)
    btn(636,672,116,'关闭密码锁','',False,36)
    btn(764,672,106,'立即锁定','',False,36)
    t(920,695,'切后台自动锁定',13.5,mut); sel(1038,672,140,'1 分钟后')

    # Overlay showcase: Unified Dark Modal Dialog (replacing window.prompt)
    rect(874,698,510,236,'#1f212b',16,accent)
    t(902,734,'统一内置深色弹窗示范（替换原生 prompt）',12,accent,600)
    t(902,764,'导入备份恢复',18,white,700)
    t(902,790,'检测到加密备份文件，请输入口令并选择恢复方式：',13,mut)
    rect(902,806,454,40,'#13141a',10,'#3b3e4c')
    t(918,832,'• • • • • • • •',18,white,700,spacing=3)
    ic('eye',1334,826,18,mut)
    btn(902,866,144,'合并到当前数据','check',True,40)
    btn(1058,866,134,'覆盖当前数据','',False,40)
    btn(1280,866,76,'取消','',False,40)

    save_svg('PGo-v018-02-Settings-Security.svg')

# 3. Windows Concurrent Downloads
def build_downloads_concurrent():
    begin_desktop('PGo v0.18.0 · 多任务并发下载管理', 8, True)
    t(238,122,'下载管理',26,white,700)
    btn(1032,96,122,'打开目录','folder',False,38)
    btn(1166,96,122,'新建下载','plus',True,38)
    btn(1300,96,106,'下载设置','set',False,38)

    # Tabs + concurrency control
    tabs(238,176,['下载中  5','已完成  12','失败  0'],0,126)
    t(968,176,'最大并发',13.5,mut)
    sel(1036,152,118,'2 个任务')
    btn(1166,152,112,'全部暂停','pause',False,36)
    btn(1290,152,116,'引擎正常','check',False,36)
    ln(238,198,1406,198,line)

    # Active concurrent tasks (2 running in parallel)
    t(238,234,'正在下载 · 2 路并发进行中',14,accent,600)
    active_data = [
        (0,'暮色富士山 · 4K 沉浸版','1080p · 64.2%  |  14.8 MB/s  |  ETA 00:32',0.642),
        (1,'东京夜色电车 · 完整实录','720p · 28.5%  |  11.2 MB/s  |  ETA 01:14',0.285),
    ]
    for idx,(pic_i,name,stat,pct) in enumerate(active_data):
        y = 252 + idx*128
        rect(238,y,1168,112,panel,14,line)
        pic(pic_i,258,y+16,142,80,9)
        rect(266,y+24,52,20,'#101115',5,accent,op=.9); t(292,y+38,f'路 #{idx+1}',11,accent,700,'middle')
        t(420,y+40,name,17,white,600)
        t(420,y+66,stat,13,mut)
        rect(420,y+82,790,9,'#2c2e38',4.5)
        rect(420,y+82,int(790*pct),9,accent,4.5)
        btn(1242,y+38,140,'取消此任务','close',False,36)

    # Waiting queue
    t(238,546,'等待下载 · 3',15,white,600)
    btn(1306,522,100,'清空等待','',False,32)
    for j,(pic_i,q) in enumerate([(2,'1080p'),(3,'最佳'),(4,'720p')]):
        y = 566 + j*78
        rect(238,y,1168,66,panel,12,line)
        t(266,y+39,f'0{j+1}',14,dim,700)
        pic(pic_i,304,y+11,78,44,7)
        t(402,y+39,titles[pic_i]+'   ·   '+q,15,white,500)
        btn(1312,y+16,74,'移除','',False,34)

    # Storage bar
    rect(238,832,1168,78,panel,14,line)
    ic('folder',272,871,22,accent)
    t(300,865,'保存位置：D:\\Videos\\PGo',15,white,600)
    t(300,889,'支持断点续传 · 可用 218.4 GB / 512.0 GB',12.5,mut)
    btn(1264,852,120,'下载引擎','set',False,38)

    save_svg('PGo-v018-03-Downloads-Concurrent.svg')

# 4. Android v0.18.0 Multi-Screen Showcase (3 phones: Home UX / Follow Updates / Biometric Lock)
def build_android_ux():
    ns['A'] = []
    ns['seq'] = 0
    globals()['A'] = ns['A']
    add('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1344" height="1040" viewBox="0 0 1344 1040" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>PGo v0.18.0 · Android 交互精修</title><defs>')
    grad('bottom',[('#05050a',0),('#05050a',.86)])
    grad('top',[('#05050a',.58),('#05050a',0)])
    for i in range(6):
        artwork(i, False)
    add('</defs>')
    rect(0,0,1344,1040,'#20222a')
    t(48,58,'PGo',34,white,800); t(128,58,'Android v0.18.0',28,accent,600)
    t(1296,54,'移动端交互精修 · 下拉刷新 / 长按预览 / 关注动态 / 指纹锁屏',15,mut,500,'end')

    def mid(x,y,s,n=14,c=white,b=500): t(x,y,s,n,c,b,'middle')
    def phone_nav(k):
        rect(0,761,390,83,rail); ln(0,761,390,761)
        for j,(s,i) in enumerate(zip(['首页','发现','关注','我的'],['home','compass','heart','people'])):
            x = 48+j*98; c = accent if j==k else mut
            ic(i,x,784,22,c,j==k and j in (0,2)); mid(x,811,s,12,c,600)
    def status_bar():
        t(22,23,'9:41',13,white,700)
        rect(343,11,21,11,white,3); rect(365,14,2,5,white,1)
        rect(134,833,122,4,white,2)

    screens = ['01  首页：下拉刷新 + 长按预览 + 卡片菜单','02  关注动态 + 局域网同步入口','03  应用安全锁 + 原生指纹解锁']
    for p, title in enumerate(screens):
        px = 48 + p*429
        py = 132
        t(px, py-18, title, 16, white, 600)
        group(f'translate({px} {py})')
        add(f'<clipPath id="mscr{p}"><rect width="390" height="844" rx="28"/></clipPath><g clip-path="url(#mscr{p})">')
        rect(0,0,390,844,bg)

        if p == 0:
            # Top bar
            rect(16,42,28,28,accent,8); ic('play',30,56,14,dark,True); t(52,63,'PGo',21,white,800)
            ic('history',310,56,21,white); ic('eye',358,56,21,white)
            # Pull-to-refresh indicator
            rect(16,80,358,36,'#1d2029',12,accent,op=.9)
            ic('refresh',148,98,15,accent); t(164,103,'松手换一批',13,accent,600)
            # Compact tools row
            t(16,146,'首页推荐',17,white,700)
            pill_chip(206,126,76,28,'筛选 · 1',True)
            pill_chip(290,126,84,28,'⊞ 2 列',False)
            # 2-col grid
            # Card 0: Long-press dynamic preview active
            pic(0,16,170,173,98,10)
            rect(24,178,66,20,'#101115',5,accent,op=.92); cir(34,188,3.5,accent); t(42,192,'预览中',10.5,white,600)
            rect(16,264,173,4,'#000000',2,op=.6); rect(16,264,112,4,accent,2)
            t(16,288,titles[0],13.5,accent,600); t(16,308,authors[0]+' · 18:42',11.5,mut)
            # Card 1
            cover(1,201,170,173,98,10); t(201,288,titles[1],13.5,white,600); t(201,308,authors[1],11.5,mut)
            t(364,288,'⋯',16,accent,700,'end')
            # Card 2 & 3
            cover(2,16,334,173,98,10); t(16,452,titles[2],13.5,white,600); t(16,472,authors[2],11.5,mut)
            cover(3,201,334,173,98,10); t(201,452,titles[3],13.5,white,600); t(201,472,authors[3],11.5,mut)
            # Back-to-top FAB
            cir(354,520,20,panel); path('M354 527V513M348 519L354 513L360 519','none',accent,2)
            rect(334,500,40,40,'none',20,accent,op=.6)
            # Bottom Action Sheet (for card ⋯)
            rect(0,552,390,210,'#1c1e26',20,line)
            rect(175,562,40,4,'#4a4d5c',2)
            t(20,594,'更多操作 · '+titles[1],14,white,600)
            for k,(ico,lbl,col) in enumerate([('eye','不感兴趣',white),('shield','屏蔽作者 · '+authors[1],'#ff9b82'),('down','加入下载队列',accent)]):
                ry = 612 + k*46
                rect(16,ry,358,38,soft,10); ic(ico,38,ry+19,16,col); t(58,ry+24,lbl,13.5,col,500)
            phone_nav(0)

        elif p == 1:
            t(16,66,'我的关注',22,white,700)
            btn(16,86,358,'检查关注作者更新动态','refresh',True,42)
            t(16,154,'最新动态 · 2 条新发布',14,accent,600)
            for j,(pi,is_new) in enumerate([(0,True),(2,True),(4,False)]):
                y = 172 + j*108
                rect(16,y,358,96,panel,12,accent if is_new else line)
                cover(pi,26,y+11,132,74,8)
                if is_new:
                    rect(32,y+17,46,18,accent,5); t(55,y+30,'新发布',10.5,dark,700,'middle')
                t(170,y+32,titles[pi],14,white,600)
                t(170,y+56,authors[pi]+' · 刚刚更新',12,accent if is_new else mut)
                t(170,y+78,views[pi]+' 次播放',11.5,dim)
            # Quick LAN sync card
            t(16,522,'与电脑端同步',15,white,700)
            rect(16,538,358,196,panel,14,line)
            t(32,566,'局域网双向同步（AES-GCM 加密）',13.5,accent,600)
            rect(32,582,326,38,'#13141a',9,'#353846'); t(46,606,'192.168.1.5:48123',13.5,white)
            rect(32,630,196,38,'#13141a',9,'#353846'); t(46,654,'482910',14,accent,700,spacing=2)
            btn(238,630,120,'开始同步','refresh',True,38)
            t(32,698,'上次同步：刚刚 · 已合并 3 个收藏夹',12,green)
            phone_nav(2)

        else:
            # Blurred background hint
            pic(0,16,80,358,190,14); rect(0,0,390,844,'#0d0e13',0,op=.9)
            # Center lock card
            rect(26,184,338,442,panel,22,line)
            rect(169,218,52,52,accent,15); ic('play',195,244,24,dark,True)
            mid(195,302,'PGo 已锁定',21,white,700)
            mid(195,328,'验证指纹或输入应用密码解锁',13,mut)
            # Masked PIN box
            rect(54,354,282,46,'#121319',12,accent)
            mid(195,384,'•  •  •  •  •  •',20,white,700)
            btn(54,418,282,'密码解锁','',True,44)
            # Biometric fingerprint circle button
            cir(195,526,36,'#2b241d'); rect(159,490,72,72,'none',36,accent,op=.7)
            ic('shield',195,526,28,accent)
            mid(195,586,'点击验证指纹 / 生物识别',13.5,accent,600)
            mid(195,786,'隐私数据受 Android Keystore AES-GCM 保护',11.5,dim)

        status_bar()
        end(); end()

    add('</svg>')
    (out / 'PGo-v018-04-Android-UX.svg').write_text(''.join(ns['A']), encoding='utf8')

def build_preview_html():
    html = """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PGo v0.18.0 · UI 精修设计稿预览</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#08090b;color:#fff;font:14px "Segoe UI","Microsoft YaHei",sans-serif}
nav{display:flex;gap:8px;align-items:center;justify-content:center;height:64px;padding:0 16px;overflow:auto;white-space:nowrap}
button{border:0;border-radius:9px;color:#bdbecc;background:#1a1b21;padding:10px 16px;font:inherit;cursor:pointer}
button.active{color:#201208;background:#ffad59;font-weight:700}
main{width:min(96vw,1440px);margin:8px auto 24px;box-shadow:0 0 0 1px #33343d;border-radius:14px;overflow:hidden;background:#101115}
img{display:block;width:100%;height:auto}
footer{text-align:center;font-size:13px;color:#9ea2b0;padding-bottom:20px}
</style>
<nav></nav><main><img id="view" alt="PGo v0.18.0 UI"></main>
<footer>PGo v0.18.0 设计稿预览 · ← → 方向键切换页面</footer>
<script>
const pages=[
 ['Windows · 首页浏览与卡片交互','PGo-v018-01-Home-UX.svg'],
 ['Windows · 数据与安全 + 统一弹窗','PGo-v018-02-Settings-Security.svg'],
 ['Windows · 多任务并发下载','PGo-v018-03-Downloads-Concurrent.svg'],
 ['Android · 下拉刷新 / 预览 / 关注动态 / 指纹锁','PGo-v018-04-Android-UX.svg']
];
let cur=0;const nav=document.querySelector('nav'),img=document.querySelector('#view');
pages.forEach(([label],i)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>show(i);nav.append(b)});
function show(i){
 cur=(i+pages.length)%pages.length;
 img.src=pages[cur][1];document.title='PGo v0.18.0 · '+pages[cur][0];
 [...nav.children].forEach((b,j)=>b.classList.toggle('active',j===cur));
}
document.onkeydown=e=>{if(e.key==='ArrowRight')show(cur+1);if(e.key==='ArrowLeft')show(cur-1)};
show(0);
</script></html>"""
    (out / 'Preview-v018.html').write_text(html, encoding='utf8')

if __name__ == '__main__':
    build_home_ux()
    build_settings_security()
    build_downloads_concurrent()
    build_android_ux()
    build_preview_html()
    print('Generated 4 v0.18.0 SVG mockups + Preview-v018.html')
