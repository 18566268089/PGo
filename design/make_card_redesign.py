from pathlib import Path
from html import escape

base_code = Path('design/make_design.py').read_text(encoding='utf8').split('home();player();')[0]
ns = {}
exec(base_code, ns)
for k, v in ns.items():
    if k not in ('__builtins__',):
        globals()[k] = v

out = Path('design')

def mid(x,y,s,n=14,c=white,b=500):
    t(x,y,s,n,c,b,'middle')

def pill_tag(x,y,w,h,s,bg_c,fg_c,stroke='none',z=11):
    rect(x,y,w,h,bg_c,h/2,stroke)
    mid(x+w/2,y+h/2+4,s,z,fg_c,600)

# 1. Mobile 3-screen comparison: 2-Col Clean / 3-Col Adaptive / Bottom Action Sheet
def build_mobile_card_redesign():
    ns['A'] = []
    ns['seq'] = 0
    globals()['A'] = ns['A']
    add('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1344" height="1040" viewBox="0 0 1344 1040" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>PGo · 移动端视频卡片与操作区重设计</title><defs>')
    grad('bottom',[('#05050a',0),('#05050a',.85)])
    for i in range(9):
        artwork(i, False)
    add('</defs>')
    rect(0,0,1344,1040,'#1d1f26')
    t(48,56,'PGo',32,white,800); t(124,56,'卡片与操作区重设计（Android）',26,accent,600)
    t(1296,52,'封面零大按钮遮挡 · 2列 / 3列自适应缩放 · 统一底部动作面板',14.5,mut,500,'end')

    def status_bar():
        t(22,23,'9:41',13,white,700)
        rect(343,11,21,11,white,3); rect(365,14,2,5,white,1)
        rect(134,833,122,4,white,2)

    def phone_nav(k=0):
        rect(0,761,390,83,rail); ln(0,761,390,761)
        for j,(s,i) in enumerate(zip(['首页','发现','关注','我的'],['home','compass','heart','people'])):
            x = 48+j*98; c = accent if j==k else mut
            ic(i,x,784,22,c,j==k); mid(x,811,s,12,c,600)

    def top_header(col_label):
        rect(16,42,28,28,accent,8); ic('play',30,56,14,dark,True); t(52,63,'PGo',21,white,800)
        ic('history',310,56,21,white); ic('eye',358,56,21,white)
        t(16,104,'首页推荐',17,white,700)
        pill_tag(212,86,68,26,'筛选',soft,mut,'#353844',12)
        pill_tag(288,86,86,26,col_label,'#392b21',accent,accent,12)

    titles_s = ['暮色富士山','东京夜色电车','海边日出微风','红叶古寺小径','极光与雪原','林间薄雾清晨','星轨守夜人','海岸线公路','雨后石板街']
    headers = ['01  2 列视图：纯净封面 + 极微状态标 + 底部 ⋯','02  3 列视图：自适应缩小，零大图标挤占','03  点击 ⋯：新版收藏 / 队列 / 不感兴趣面板']

    for p, htitle in enumerate(headers):
        px = 48 + p*429
        py = 132
        t(px, py-18, htitle, 15.5, white, 600)
        group(f'translate({px} {py})')
        add(f'<clipPath id="cscr{p}"><rect width="390" height="844" rx="28"/></clipPath><g clip-path="url(#cscr{p})">')
        rect(0,0,390,844,bg)

        if p == 0:
            top_header('⊞ 2 列')
            # 2-column grid (6 cards)
            for j in range(6):
                cx = 16 + (j%2)*184
                cy = 126 + (j//2)*192
                cw, ch = 174, 98
                pic(j, cx, cy, cw, ch, 10)
                # Duration pill (compact)
                rect(cx+cw-42, cy+ch-21, 36, 16, '#080912', 4, op=.82)
                mid(cx+cw-24, cy+ch-10, dur[j], 10.5, white, 600)
                # Subtle micro indicator ONLY when already favorited or queued (18x18 frosted badge, non-intrusive!)
                if j == 0:
                    rect(cx+6, cy+6, 18, 18, '#101115', 6, op=.78); ic('star', cx+15, cy+15, 11, accent, True)
                if j == 1:
                    rect(cx+cw-24, cy+6, 18, 18, '#101115', 6, op=.78); ic('check', cx+cw-15, cy+15, 11, accent)
                # Clean title + metadata + subtle ⋯ button (no bulky "不感兴趣" button underneath!)
                t(cx+1, cy+117, titles_s[j], 13.5, white, 600)
                t(cx+1, cy+136, authors[j]+' · '+views[j], 11, mut)
                if j == 0:
                    pill_tag(cx+1, cy+146, 56, 17, '观看兴趣', '#2a221b', accent, 'none', 10)
                # Clean micro ⋯ trigger at bottom right
                rect(cx+cw-26, cy+142, 26, 22, 'none', 6)
                mid(cx+cw-13, cy+157, '⋯', 16, mut, 700)
            # Callout annotation pill
            rect(16, 704, 358, 44, '#1b1f29', 10, '#363b4b')
            t(30, 723, '封面默认无遮挡按钮，仅已收藏/入队显示 18px 微标', 11.5, accent, 600)
            t(30, 740, '取消突兀的「不感兴趣」大按钮，所有操作收进 ⋯ 面板', 11, mut)
            phone_nav(0)

        elif p == 1:
            top_header('⊞ 3 列')
            # 3-column grid (9 cards): 112x63 thumbnails!
            for j in range(9):
                cx = 16 + (j%3)*122
                cy = 126 + (j//3)*142
                cw, ch = 114, 64
                pic(j, cx, cy, cw, ch, 8)
                # Tiny 9.5px duration badge adapted for 3-col
                rect(cx+cw-34, cy+ch-17, 30, 13, '#080912', 3.5, op=.82)
                mid(cx+cw-19, cy+ch-8, dur[j], 9, white, 600)
                # Ultra-tiny 14px dot/star indicator only if saved, ZERO big buttons!
                if j == 0:
                    cir(cx+10, cy+10, 6.5, '#101115', .8); ic('star', cx+10, cy+10, 8, accent, True)
                if j == 2:
                    cir(cx+cw-10, cy+10, 6.5, '#101115', .8); ic('check', cx+cw-10, cy+10, 8, accent)
                t(cx+1, cy+80, titles_s[j][:6], 11.5, white, 600)
                t(cx+1, cy+96, authors[j][:5], 10, mut)
                mid(cx+cw-8, cy+96, '⋯', 13, dim, 700)
            # Comparison callout box
            rect(16, 574, 358, 168, panel, 14, line)
            t(30, 600, '3 列模式自适应规则', 14, accent, 700)
            ln(30, 612, 358, 612, line)
            notes = [
                '• 缩略图仅 114×64px：彻底隐藏左上/右上操作方块',
                '• 已收藏/已入队仅显示 13px 极微圆形角标，不抢画面',
                '• 时长胶囊同步缩至 9px 字号，圆角 8px',
                '• 标题 11.5px 紧凑排版，操作统一由右下 ⋯ 呼出',
                '• 长按封面依然直接触发动态预览（震动反馈）'
            ]
            for idx, line_txt in enumerate(notes):
                t(30, 634 + idx*21, line_txt, 11.5, '#d2d4df')
            phone_nav(0)

        else:
            # Dimmed background grid
            top_header('⊞ 2 列')
            for j in range(4):
                cx = 16 + (j%2)*184; cy = 126 + (j//2)*192
                pic(j, cx, cy, 174, 98, 10)
                t(cx+1, cy+117, titles_s[j], 13.5, white, 600)
            rect(0, 0, 390, 844, '#05060a', 0, op=.68)

            # Redesigned Bottom Action Sheet (收藏 / 加入队列 / 下载 / 不感兴趣 + 屏蔽)
            sy = 378
            rect(0, sy, 390, 466, '#181a22', 24, '#2f3240')
            rect(175, sy+10, 40, 4, '#4b4f61', 2)
            # Mini video header preview inside sheet
            pic(1, 20, sy+28, 86, 48, 8)
            t(118, sy+48, titles_s[1], 15, white, 700)
            t(118, sy+68, authors[1]+'  ·  '+dur[1]+'  ·  '+views[1]+'播放', 12, mut)
            ln(20, sy+90, 370, sy+90, line)

            # Row 1: 4 Visual Icon Action Tiles (收藏 / 队列 / 下载 / 不感兴趣)
            t(20, sy+112, '快捷操作', 12, dim, 600)
            tiles_4 = [
                ('star', '收藏', accent, '#32261c', True),
                ('queue', '加入队列', white, soft, False),
                ('down', '下载视频', white, soft, False),
                ('eye', '不感兴趣', '#ff9b82', '#2c2023', False),
            ]
            for k, (ico, lbl, col, bgc, filled) in enumerate(tiles_4):
                bx = 20 + k*89
                by = sy + 124
                rect(bx, by, 81, 74, bgc, 14, accent if k==0 else '#323542')
                ic(ico, bx+40.5, by+28, 21, col, filled)
                mid(bx+40.5, by+58, lbl, 12, col, 600)

            # Row 2: Shield / Block list actions
            t(20, sy+224, '减少此类推荐', 12, dim, 600)
            block_rows = [
                ('shield', '屏蔽作者 · '+authors[1], '不再展示该上传者的视频', '#ff9b82'),
                ('filter', '屏蔽标签 · 城市夜景', '从首页和为你推荐中过滤此标签', white),
            ]
            for k, (ico, main_t, sub_t, col) in enumerate(block_rows):
                ry = sy + 236 + k*62
                rect(20, ry, 350, 52, soft, 12, '#2e313d')
                ic(ico, 44, ry+26, 18, col)
                t(66, ry+23, main_t, 13.5, col, 600)
                t(66, ry+41, sub_t, 11, mut)

            # Cancel pill
            rect(20, sy+374, 350, 42, '#232631', 12)
            mid(195, sy+400, '取消', 14, mut, 600)

        status_bar()
        end(); end()

    add('</svg>')
    (out / 'PGo-v0181-01-Card-Redesign-Mobile.svg').write_text(''.join(ns['A']), encoding='utf8')

# 2. Desktop Card Redesign (Before vs After + 4-Col Hover Pill + 6-Col Compact + Clean Popover)
def build_desktop_card_redesign():
    ns['A'] = []
    ns['seq'] = 0
    globals()['A'] = ns['A']
    add('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1440" height="960" viewBox="0 0 1440 960" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>PGo · Windows 卡片微图标与操作区重设计</title><defs>')
    for i in range(9):
        artwork(i, False)
    add('</defs>')
    rect(0,0,1440,960,bg)

    # Top title banner
    rect(0,0,1440,74,rail); ln(0,74,1440,74,line)
    rect(32,21,32,32,accent,9); ic('play',48,37,16,dark,True)
    t(74,45,'PGo Windows · 缩略图微图标 & 卡片操作区重设计方案',22,white,700)
    t(1408,44,'缩略图零扎眼方块 · 随列数自适应缩小 · 统一收纳操作',14,mut,400,'end')

    # Section A: Before vs After comparison (top half)
    t(40, 116, '一、单卡对比：旧版 vs 新版（4 列标准宽度 280px）', 17, accent, 700)

    # Old card (left)
    rect(40, 134, 410, 290, panel, 16, '#4a2b2b')
    pill_tag(60, 150, 88, 24, '旧版痛点', '#4a2626', '#ff9b82', 'none', 12)
    t(158, 167, '32px 方块按钮太大、遮挡画面，底部按钮突兀', 12.5, mut)
    ox, oy = 60, 188
    pic(0, ox, oy, 280, 157, 12)
    # Old huge 32x32 buttons
    rect(ox+238, oy+8, 32, 32, '#101115', 9, '#ffffff44', op=.9); mid(ox+254, oy+30, '＋', 20, white, 700)
    rect(ox+238, oy+48, 32, 32, '#101115', 9, '#ffffff44', op=.9); mid(ox+254, oy+70, '☆', 20, accent, 700)
    rect(ox+220, oy+128, 52, 21, '#080912', 5, op=.85); mid(ox+246, oy+143, dur[0], 12, white, 600)
    t(ox, oy+180, titles[0], 15, white, 600)
    t(ox, oy+201, authors[0]+' · 128.6万次播放', 12, mut)
    rect(ox+206, oy+206, 74, 24, 'none', 12, line); mid(ox+243, oy+222, '不感兴趣', 11.5, mut, 400)

    # New card - default state (middle)
    rect(474, 134, 444, 290, panel, 16, line)
    pill_tag(494, 150, 108, 24, '新版 · 默认态', '#20312b', green, 'none', 12)
    t(612, 167, '封面极致纯净，底部精简元信息 + ⋯', 12.5, mut)
    nx, ny = 494, 188
    pic(0, nx, ny, 280, 157, 12)
    # Only subtle 20px micro badge if already favorited
    rect(nx+8, ny+8, 20, 20, '#101115', 6, op=.72); ic('star', nx+18, ny+18, 12, accent, True)
    rect(nx+226, ny+131, 46, 19, '#080912', 5, op=.82); mid(nx+249, ny+144, dur[0], 11, white, 600)
    t(nx, ny+180, titles[0], 15, white, 600)
    t(nx, ny+201, authors[0]+' · 128.6万次播放', 12, mut)
    pill_tag(nx, ny+210, 62, 18, '观看兴趣', '#2a221b', accent, 'none', 10.5)
    rect(nx+252, ny+198, 28, 24, soft, 7); mid(nx+266, ny+214, '⋯', 16, mut, 700)

    # New card - hover state (right)
    rect(942, 134, 458, 290, panel, 16, accent)
    pill_tag(962, 150, 108, 24, '新版 · 悬停态', '#392b21', accent, 'none', 12)
    t(1080, 167, '右上角浮现 24px 合并毛玻璃微胶囊', 12.5, mut)
    hx, hy = 962, 188
    pic(0, hx, hy, 280, 157, 12)
    # Compact single frosted capsule (54x24) with two 14px icons instead of two 32x32 squares!
    rect(hx+218, hy+8, 54, 24, '#101115', 12, '#ffffff28', op=.82)
    ic('star', hx+233, hy+20, 13, accent)
    ln(hx+245, hy+13, hx+245, hy+27, '#ffffff28', 1)
    ic('plus', hx+258, hy+20, 13, white)
    # Dynamic preview bar
    rect(hx, hy+153, 280, 4, '#000000', 2, op=.6); rect(hx, hy+153, 150, 4, accent, 2)
    rect(hx+8, hy+8, 66, 20, '#101115', 6, accent, op=.85); mid(hx+41, hy+22, '预览 5/10', 10.5, white, 600)
    rect(hx+226, hy+128, 46, 19, '#080912', 5, op=.82); mid(hx+249, hy+141, dur[0], 11, white, 600)
    t(hx, hy+180, titles[0], 15, accent, 600)
    t(hx, hy+201, authors[0]+' · 128.6万次播放', 12, mut)
    # Clean compact action popover on the right
    px, py = 1254, 188
    rect(px, py, 134, 188, '#20222c', 12, '#3c4050')
    for k, (ico, lbl, col) in enumerate([('star','收藏到…',accent),('queue','加入队列',white),('down','下载视频',white),('eye','不感兴趣','#ff9b82'),('shield','屏蔽作者','#ff9b82')]):
        ry = py + 8 + k*34
        if k==3: rect(px+6, ry, 122, 30, '#2c2225', 7)
        ic(ico, px+22, ry+15, 14, col)
        t(px+38, ry+20, lbl, 12.5, col, 500)

    # Section B: Multi-column Adaptive Scaling (6 columns showcase!)
    t(40, 468, '二、多列自适应缩放示范（切换至 6 列紧凑视图：胶囊自动缩至 20px / 时长 10px / 零拥挤）', 17, accent, 700)
    rect(40, 486, 1360, 434, panel, 16, line)
    for j in range(6):
        cx = 64 + j*222
        cy = 514
        cw, ch = 206, 116
        pic(j, cx, cy, cw, ch, 9)
        rect(cx+cw-40, cy+ch-19, 35, 15, '#080912', 4, op=.82); mid(cx+cw-22.5, cy+ch-9, dur[j], 10, white, 600)
        if j == 1:
            # Hover state in 6-col: ultra-compact 44x20 frosted pill!
            rect(cx+cw-50, cy+6, 44, 20, '#101115', 10, '#ffffff28', op=.82)
            ic('star', cx+cw-38, cy+16, 11, accent)
            ic('plus', cx+cw-18, cy+16, 11, white)
        elif j == 0:
            rect(cx+6, cy+6, 16, 16, '#101115', 5, op=.72); ic('star', cx+14, cy+14, 10, accent, True)
        t(cx, cy+135, titles[j][:10], 13.5, accent if j==1 else white, 600)
        t(cx, cy+153, authors[j], 11.5, mut)
        mid(cx+cw-8, cy+153, '⋯', 14, dim, 700)

    # Bottom spec summary table
    ln(64, 700, 1376, 700, line)
    t(64, 732, '响应式微图标缩放规范（按列数自动调整，不再固定 32×32px）', 15, white, 700)
    specs = [
        ('1–2 列（手机标准）', '封面无常驻按钮 · 已收藏/入队显示 18px 微标 · 底部 ⋯ 呼出新版 4 格动作面板'),
        ('3 列（手机紧凑）', '封面隐藏操作按钮 · 已收藏/入队缩至 13px 微圆标 · 时长缩至 9.5px · 标题 12px'),
        ('2–4 列（桌面标准）', '默认纯净封面 · 悬停右上角浮现 24px 合并毛玻璃胶囊（收藏+队列）· 底部 ⋯ 菜单'),
        ('5–6 列（桌面高密）', '悬停胶囊自动缩至 20px · 时长缩至 10px · 标题 13.5px · 零遮挡、不挤占'),
    ]
    for idx, (col_t, desc_t) in enumerate(specs):
        ry = 762 + idx*36
        rect(64, ry-16, 176, 26, '#262934', 7); mid(152, ry+1, col_t, 12.5, accent, 600)
        t(258, ry+2, desc_t, 13.5, '#d4d6e2')

    add('</svg>')
    (out / 'PGo-v0181-02-Card-Redesign-Desktop.svg').write_text(''.join(ns['A']), encoding='utf8')

def build_preview():
    html = """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PGo · 卡片微图标与操作区重设计预览</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#08090b;color:#fff;font:14px "Segoe UI","Microsoft YaHei",sans-serif}
nav{display:flex;gap:8px;align-items:center;justify-content:center;height:64px;padding:0 16px}
button{border:0;border-radius:9px;color:#bdbecc;background:#1a1b21;padding:10px 16px;font:inherit;cursor:pointer}
button.active{color:#201208;background:#ffad59;font-weight:700}
main{width:min(96vw,1440px);margin:8px auto 24px;box-shadow:0 0 0 1px #33343d;border-radius:14px;overflow:hidden;background:#101115}
img{display:block;width:100%;height:auto}
footer{text-align:center;font-size:13px;color:#9ea2b0;padding-bottom:20px}
</style>
<nav></nav><main><img id="view" alt="PGo Card Redesign"></main>
<footer>卡片与操作区重设计预览 · ← → 方向键切换</footer>
<script>
const pages=[
 ['Android · 2列 / 3列自适应 + 新版底部动作面板','PGo-v0181-01-Card-Redesign-Mobile.svg'],
 ['Windows · 旧版vs新版对比 + 悬停微胶囊 + 6列缩放','PGo-v0181-02-Card-Redesign-Desktop.svg']
];
let cur=0;const nav=document.querySelector('nav'),img=document.querySelector('#view');
pages.forEach(([label],i)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>show(i);nav.append(b)});
function show(i){
 cur=(i+pages.length)%pages.length;
 img.src=pages[cur][1];document.title='PGo · '+pages[cur][0];
 [...nav.children].forEach((b,j)=>b.classList.toggle('active',j===cur));
}
document.onkeydown=e=>{if(e.key==='ArrowRight')show(cur+1);if(e.key==='ArrowLeft')show(cur-1)};
show(0);
</script></html>"""
    (out / 'Preview-CardRedesign.html').write_text(html, encoding='utf8')

if __name__ == '__main__':
    build_mobile_card_redesign()
    build_desktop_card_redesign()
    build_preview()
    print('Generated card redesign SVGs + Preview-CardRedesign.html')
