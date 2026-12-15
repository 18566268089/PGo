from pathlib import Path
from html import escape

base_code = Path('design/make_design.py').read_text(encoding='utf8').split('home();player();')[0]
ns = {}
exec(base_code, ns)
for k, v in ns.items():
    if k not in ('__builtins__',):
        globals()[k] = v

out = Path('design')
rose = '#ff6b8b'

def mid(x,y,s,n=14,c=white,b=500):
    t(x,y,s,n,c,b,'middle')

def pill_tag(x,y,w,h,s,bg_c,fg_c,stroke='none',z=11):
    rect(x,y,w,h,bg_c,h/2,stroke)
    mid(x+w/2,y+h/2+4,s,z,fg_c,600)

# 1. Android Vertical Mode 3-Screen Flow (Vertical Play / Swipe-Right Creator / Entry & Gestures)
def build_vertical_mobile():
    ns['A'] = []
    ns['seq'] = 0
    globals()['A'] = ns['A']
    add('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1344" height="1040" viewBox="0 0 1344 1040" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>PGo v0.19.0 · Android 竖屏沉浸模式与喜欢功能</title><defs>')
    grad('bottom',[('#05050a',0),('#05050a',.88)])
    grad('top',[('#05050a',.62),('#05050a',0)])
    grad('vfade',[('#0b0c12',0),('#0b0c12',.5),('#0b0c12',.92)])
    for i in range(6):
        artwork(i, False)
    artwork(0, True)
    add('</defs>')
    rect(0,0,1344,1040,'#1b1d24')
    t(48,56,'PGo',32,white,800); t(124,56,'v0.19.0 · Android 竖屏沉浸模式',26,accent,600)
    t(1296,52,'上下滑切视频 · 右滑进作者主页 · 左滑回播放 · 双击/侧栏点喜欢',14,mut,500,'end')

    def status_bar():
        t(22,23,'9:41',13,white,700)
        rect(343,11,21,11,white,3); rect(365,14,2,5,white,1)
        rect(134,833,122,4,white,2)

    headers = ['01  竖屏沉浸播放（上下滑切视频 · 双击喜欢）','02  右滑 → 作者主页作品集（左滑返回）','03  普通模式入口 + 卡片喜欢/不感兴趣对称设计']

    for p, htitle in enumerate(headers):
        px = 48 + p*429
        py = 132
        t(px, py-18, htitle, 15.5, white, 600)
        group(f'translate({px} {py})')
        add(f'<clipPath id="vscr{p}"><rect width="390" height="844" rx="28"/></clipPath><g clip-path="url(#vscr{p})">')
        rect(0,0,390,844,'#07080c')

        if p == 0:
            # Full-bleed dark immersive video canvas
            pic(0, -140, 0, 670, 844, 0)
            rect(0, 0, 390, 140, url('top'))
            rect(0, 500, 390, 344, url('vfade'))

            # Top floating bar: Exit vertical + Feed tabs + Quality
            cir(34, 62, 18, '#101115', .62); ic('back', 34, 62, 19, white)
            mid(156, 67, '为你推荐', 16, white, 700); rect(144, 76, 24, 3, accent, 1.5)
            mid(236, 67, '热门', 15, '#c6c8d4', 500)
            pill_tag(312, 48, 62, 26, '1080p', '#10111599', white, '#ffffff30', 11)

            # Gesture hint pill (subtle floating guide)
            rect(112, 108, 166, 26, '#101115b8', 13, '#ffffff24')
            mid(195, 125, '↑↓ 切视频  ·  → 作者主页', 11, '#e5e7f0', 500)

            # Right-side vertical action rail
            rx = 348
            # Creator avatar + follow badge
            cir(rx, 430, 24, white); avatar(0, rx, 430, 22)
            cir(rx, 454, 10, accent); ic('plus', rx, 454, 12, dark)

            # Like button (active rose heart!)
            cir(rx, 504, 22, '#2d1620', .88); rect(rx-22, 482, 44, 44, 'none', 22, rose, op=.7)
            ic('heart', rx, 504, 21, rose, True)
            mid(rx, 540, '已喜欢', 11, rose, 600)

            # Favorite star
            cir(rx, 578, 22, '#101115', .68); ic('star', rx, 578, 20, accent, True)
            mid(rx, 613, '收藏', 11, white, 500)

            # Not interested (symmetric negative feedback)
            cir(rx, 650, 22, '#101115', .68); ic('close', rx, 650, 18, '#ff9b82')
            mid(rx, 685, '不感兴趣', 10.5, '#d5d7e2', 500)

            # Download / More
            cir(rx, 722, 22, '#101115', .68); ic('down', rx, 722, 19, white)
            mid(rx, 756, '下载', 11, white, 500)

            # Bottom-left video info overlay
            t(18, 672, '@山野放映室', 16, white, 700)
            pill_tag(126, 656, 74, 22, '右滑看作品 ›', '#ffffff1f', '#f0f1f6', 'none', 10.5)
            t(18, 702, '暮色富士山 · 沉浸式 4K 实拍', 15, '#f2f3f8', 600)
            t(18, 724, '从日落到入夜，感受山脚下最后一束微光', 12.5, '#c2c5d4')
            pill_tag(18, 740, 64, 22, '#自然风光', '#ffffff1c', accent, 'none', 10.5)
            pill_tag(88, 740, 56, 22, '#4K高清', '#ffffff1c', '#d9dbe6', 'none', 10.5)
            pill_tag(150, 740, 74, 22, '观看兴趣', '#392b21', accent, 'none', 10.5)

            # Bottom sleek seekbar + time + speed
            t(18, 792, '04:18 / 18:42', 11.5, '#d2d4df', 600)
            t(372, 792, '1.0×  ·  全屏', 11.5, '#d2d4df', 600, 'end')
            rect(18, 804, 354, 4, '#ffffff', 2, op=.25)
            rect(18, 804, 118, 4, accent, 2)
            cir(136, 806, 5.5, accent)

        elif p == 1:
            # Swipe-right Creator Profile drawer/page
            rect(0, 0, 390, 844, bg)
            pic(0, 0, 0, 390, 178, 0, True); rect(0, 0, 390, 178, url('top'))
            # Top swipe-left back hint bar
            rect(16, 44, 176, 32, '#101115cc', 16, accent)
            ic('back', 34, 60, 16, accent); t(48, 65, '← 左滑返回竖屏播放', 12, accent, 600)
            cir(356, 60, 16, '#101115b8'); ic('more', 356, 60, 18, white)

            # Creator header
            cir(56, 178, 38, bg); avatar(0, 56, 178, 33)
            pill_tag(282, 188, 92, 32, '＋ 关注', accent, dark, 'none', 13)
            t(18, 246, '山野放映室', 21, white, 700)
            t(18, 270, '上传者 · 86 部公开作品 · 1,629 万次播放', 12.5, mut)

            # Tabs
            t(18, 312, '上传作品', 15, accent, 700); rect(18, 320, 46, 3, accent, 1.5)
            t(108, 312, '主页视频', 14.5, mut, 500)
            t(194, 312, '出演作品', 14.5, mut, 500)
            ln(16, 324, 374, 324, line)

            # Works grid (item 0 highlighted as "正在播放")
            for j in range(6):
                cx = 16 + (j%2)*184
                cy = 340 + (j//2)*156
                pic(j, cx, cy, 174, 96, 10)
                if j == 0:
                    rect(cx, cy, 174, 96, 'none', 10, accent)
                    pill_tag(cx+6, cy+6, 60, 18, '正在播放', accent, dark, 'none', 10)
                rect(cx+132, cy+75, 36, 16, '#080912', 4, op=.82); mid(cx+150, cy+86, dur[j], 10, white, 600)
                t(cx+1, cy+115, titles[j][:9], 13, accent if j==0 else white, 600)
                t(cx+1, cy+133, views[j]+' 播放', 11, mut)

            # Left-edge swipe indicator pill
            rect(0, 390, 8, 64, accent, 4, op=.7)

        else:
            # Entry point in Normal Mode + Symmetric Like / Not Interested UI
            rect(0, 0, 390, 844, bg)
            # Top bar with new "竖屏" quick button
            rect(16, 42, 28, 28, accent, 8); ic('play', 30, 56, 14, dark, True); t(52, 63, 'PGo', 21, white, 800)
            pill_tag(194, 43, 86, 28, '▶ 竖屏刷', '#392b21', accent, accent, 12)
            ic('history', 310, 56, 21, white); ic('eye', 358, 56, 21, white)

            # Dimmed feed behind sheet
            for j in range(4):
                cx = 16 + (j%2)*184; cy = 96 + (j//2)*166
                pic(j, cx, cy, 174, 96, 10)
                if j == 0:
                    rect(cx+6, cy+6, 18, 18, '#2d1620', 6, rose); ic('heart', cx+15, cy+15, 11, rose, True)
                t(cx+1, cy+115, titles[j][:9], 13, white, 600)
            rect(0, 0, 390, 844, '#05060a', 0, op=.64)

            # Updated Bottom Action Sheet with symmetric Like + Not Interested
            sy = 336
            rect(0, sy, 390, 508, '#181a22', 24, '#2f3240')
            rect(175, sy+10, 40, 4, '#4b4f61', 2)
            pic(0, 20, sy+26, 84, 47, 8)
            t(116, sy+46, titles[0], 15, white, 700)
            t(116, sy+66, '山野放映室 · 18:42 · 128.6万播放', 11.5, mut)
            ln(20, sy+88, 370, sy+88, line)

            # Row 1: Symmetric Recommendation Feedback (喜欢 vs 不感兴趣)
            t(20, sy+110, '推荐反馈（影响「为你推荐」权重）', 12, accent, 600)
            rect(20, sy+122, 168, 52, '#2d1620', 13, rose)
            ic('heart', 54, sy+148, 20, rose, True); t(74, sy+145, '喜欢此类', 14, rose, 700); t(74, sy+163, '权重 +6 · 强正向', 10.5, '#e8a4b5')
            rect(202, sy+122, 168, 52, '#281e21', 13, '#52343b')
            ic('close', 234, sy+148, 18, '#ff9b82'); t(252, sy+145, '不感兴趣', 14, '#ff9b82', 700); t(252, sy+163, '隐藏并降权同类', 10.5, mut)

            # Row 2: Media actions (收藏 / 队列 / 下载 / 竖屏播放)
            t(20, sy+200, '媒体操作', 12, dim, 600)
            for k,(ico,lbl,col) in enumerate([('star','收藏',accent),('queue','队列',white),('down','下载',white),('play','竖屏看',accent)]):
                bx = 20 + k*89; by = sy+212
                rect(bx, by, 81, 66, soft, 12, '#323542')
                ic(ico, bx+40.5, by+25, 19, col, ico in ('star','play'))
                mid(bx+40.5, by+52, lbl, 11.5, col, 600)

            # Row 3: Block
            t(20, sy+304, '屏蔽规则', 12, dim, 600)
            rect(20, sy+316, 350, 44, soft, 11, '#2e313d')
            ic('shield', 42, sy+338, 17, '#ff9b82'); t(62, sy+343, '屏蔽作者 · 山野放映室', 13, '#ff9b82', 600)
            rect(20, sy+368, 350, 44, soft, 11, '#2e313d')
            ic('filter', 42, sy+390, 17, white); t(62, sy+395, '屏蔽标签 · 自然风光', 13, white, 500)
            rect(20, sy+424, 350, 40, '#232631', 11); mid(195, sy+449, '取消', 13.5, mut, 600)

        status_bar()
        end(); end()

    add('</svg>')
    (out / 'PGo-v019-01-Vertical-Mode-Mobile.svg').write_text(''.join(ns['A']), encoding='utf8')

# 2. Cross-Platform "Like" Integration + Recommendation 3.0 Signal Overview (1440x760)
def build_like_overview():
    ns['A'] = []
    ns['seq'] = 0
    globals()['A'] = ns['A']
    add('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1440" height="760" viewBox="0 0 1440 760" font-family="Segoe UI, Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>PGo v0.19.0 · 喜欢功能与推荐反馈闭环</title><defs>')
    for i in range(4):
        artwork(i, False)
    add('</defs>')
    rect(0,0,1440,760,bg)
    rect(0,0,1440,72,rail); ln(0,72,1440,72,line)
    rect(32,20,32,32,accent,9); ic('play',48,36,16,dark,True)
    t(74,44,'PGo v0.19.0 · 「喜欢」功能（双端通用）与推荐正向反馈设计',22,white,700)
    t(1408,43,'交互逻辑与「不感兴趣」完全对称 · 实时计入推荐权重',14,mut,400,'end')

    # Left panel: Windows Player Bar with Like + Not Interested
    rect(40,104,670,300,panel,16,line)
    t(64,138,'一、播放详情页工具栏（Windows & Android 通用）',16,accent,700)
    pic(0,64,156,622,164,12)
    rect(64,296,622,24,'#080912cc',0)
    t(78,312,'06:14 / 18:42 · 内置播放器',12,white,500)
    # Action bar with Like button highlighted!
    by = 336
    rect(64,by,108,40,'#2d1620',10,rose); ic('heart',88,by+20,17,rose,True); t(106,by+25,'已喜欢',14,rose,700)
    btn(182,by,98,'收藏','star',False,40)
    btn(290,by,108,'加入队列','plus',False,40)
    btn(408,by,104,'下载视频','down',True,40)
    rect(522,by,104,40,soft,10,'#493036'); ic('close',542,by+20,15,'#ff9b82'); t(558,by+25,'不感兴趣',13,'#ff9b82',600)

    # Right panel: Normal Mode Card + Symmetric Menu
    rect(734,104,666,300,panel,16,line)
    t(758,138,'二、普通列表卡片（双端对称交互）',16,accent,700)
    cx, cy = 758, 160
    pic(1,cx,cy,260,146,11)
    rect(cx+8,cy+8,20,20,'#2d1620e0',6,rose); ic('heart',cx+18,cy+18,12,rose,True)
    rect(cx+210,cy+122,42,18,'#080912cc',5); mid(cx+231,cy+134,dur[1],10.5,white,600)
    t(cx,cy+168,titles[1],15,white,600)
    t(cx,cy+188,authors[1]+' · '+views[1]+'播放',12,mut)
    pill_tag(cx,cy+198,64,19,'喜欢相似','#2d1620',rose,'none',10.5)
    # Side menu
    mx, my = 1044, 160
    rect(mx,my,332,220,'#1e2029',13,'#383c4c')
    t(mx+16,my+28,'推荐反馈（与「不感兴趣」完全对称）',12,mut,600)
    rect(mx+16,my+42,144,48,'#2d1620',11,rose); ic('heart',mx+40,my+66,18,rose,True); t(mx+56,my+71,'喜欢此类',13.5,rose,700)
    rect(mx+172,my+42,144,48,'#2a1f22',11,'#513339'); ic('close',mx+196,my+66,16,'#ff9b82'); t(mx+212,my+71,'不感兴趣',13.5,'#ff9b82',700)
    t(mx+16,my+114,'• 再次点击「喜欢」可取消；点「不感兴趣」自动取消喜欢',12,'#cfd1dd')
    t(mx+16,my+138,'• 喜欢记录独立持久化（最近 200 条），支持备份与局域网同步',12,'#cfd1dd')
    t(mx+16,my+162,'• 设置页「隐私与历史」提供一键「清空喜欢记录」',12,'#cfd1dd')
    t(mx+16,my+186,'• 隐私模式下自动隐藏红心微标并暂停喜欢记录',12,mut)

    # Bottom panel: Recommendation Signal Balance
    rect(40,428,1360,292,panel,16,line)
    t(64,462,'三、「喜欢」接入推荐算法权重模型',16,accent,700)
    cols_info = [
        ('♥ 显式喜欢（新增）', '+6 分 / 视频', rose, '#2d1620', ['直接提取标签、分类、出演者与作者', '作为最高优先级正向兴趣信号', '即使未开启观看历史也可精准推荐']),
        ('★ 收藏夹（强化）', '+4 分 / 视频', accent, '#32261c', ['代表用户主动留存的高意向内容', '支持提取出演者与上传者特征']),
        ('▶ 观看行为（优化）', '按完播比例动态算分', green, '#1c2f29', ['完播 ≥60% 给强正分（带 30 天衰减）', '仅看 <20s 且完播 <15% 不再给正分']),
        ('✕ 不感兴趣（负向）', '-3 倍惩罚 + 隐藏', '#ff9b82', '#2a1f22', ['立即移出当前列表并持久屏蔽该片', '对应标签在推荐打分中按 3 倍扣分']),
    ]
    for k,(ht,wt,col,bgc,bullets) in enumerate(cols_info):
        bx = 64 + k*332; by = 484
        rect(bx,by,314,212,bgc,14,col)
        t(bx+18,by+34,ht,15.5,col,700)
        pill_tag(bx+18,by+48,136,24,wt,'#101115b0',white,'none',11.5)
        for j,btxt in enumerate(bullets):
            t(bx+18,by+104+j*30,'• '+btxt,12.5,'#e2e4ee')

    add('</svg>')
    (out / 'PGo-v019-02-Like-Feature-CrossPlatform.svg').write_text(''.join(ns['A']), encoding='utf8')

def build_preview():
    html = """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PGo v0.19.0 · 竖屏模式与喜欢功能设计预览</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#08090b;color:#fff;font:14px "Segoe UI","Microsoft YaHei",sans-serif}
nav{display:flex;gap:8px;align-items:center;justify-content:center;height:64px;padding:0 16px}
button{border:0;border-radius:9px;color:#bdbecc;background:#1a1b21;padding:10px 16px;font:inherit;cursor:pointer}
button.active{color:#201208;background:#ffad59;font-weight:700}
main{width:min(96vw,1440px);margin:8px auto 24px;box-shadow:0 0 0 1px #33343d;border-radius:14px;overflow:hidden;background:#101115}
img{display:block;width:100%;height:auto}
footer{text-align:center;font-size:13px;color:#9ea2b0;padding-bottom:20px}
</style>
<nav></nav><main><img id="view" alt="PGo v0.19.0"></main>
<footer>PGo v0.19.0 设计稿预览 · ← → 方向键切换</footer>
<script>
const pages=[
 ['Android · 竖屏沉浸模式（上下滑切视频 / 右滑作者 / 左滑返回）','PGo-v019-01-Vertical-Mode-Mobile.svg'],
 ['双端 · 「喜欢」功能对称交互与推荐算法权重模型','PGo-v019-02-Like-Feature-CrossPlatform.svg']
];
let cur=0;const nav=document.querySelector('nav'),img=document.querySelector('#view');
pages.forEach(([label],i)=>{const b=document.createElement('button');b.textContent=label;b.onclick=()=>show(i);nav.append(b)});
function show(i){
 cur=(i+pages.length)%pages.length;
 img.src=pages[cur][1];document.title='PGo v0.19.0 · '+pages[cur][0];
 [...nav.children].forEach((b,j)=>b.classList.toggle('active',j===cur));
}
document.onkeydown=e=>{if(e.key==='ArrowRight')show(cur+1);if(e.key==='ArrowLeft')show(cur-1)};
show(0);
</script></html>"""
    (out / 'Preview-v019.html').write_text(html, encoding='utf8')

if __name__ == '__main__':
    build_vertical_mobile()
    build_like_overview()
    build_preview()
    print('Generated v0.19.0 vertical mode & like SVGs + Preview-v019.html')
