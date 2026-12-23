(()=>{
const paths={
 "home": "M3 10L12 3L21 10V21H15V14H9V21H3Z",
 "compass": "M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M16 8L13.5 13.5L8 16L10.5 10.5Z",
 "heart": "M12 21C9 18 2 14 2 8A5.5 5.5 0 0 1 12 5A5.5 5.5 0 0 1 22 8C22 14 15 18 12 21Z",
 "grid": "M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z",
 "people": "M15 8a4 4 0 1 1-8 0a4 4 0 1 1 8 0M3 21V19Q3 14 11 14T19 19V21M18 5Q23 8 18 11M20 14Q23 16 22 20",
 "star": "M12 2L15 8.5L22 9.5L17 14.5L18 21.5L12 18L6 21.5L7 14.5L2 9.5L9 8.5Z",
 "history": "M3 5V10H8M3 10A9 9 0 1 1 4 17M12 7V12L16 15",
 "queue": "M3 5H21M3 11H13M3 17H10M16 14L22 18L16 22Z",
 "link": "M9 15L15 9M7 11L4 14A4.3 4.3 0 0 0 10 20L13 17M11 7L14 4A4.3 4.3 0 0 1 20 10L17 13",
 "down": "M12 3V15M7 10L12 15L17 10M3 15V20H21V15",
 "folder": "M3 5H10L12 7H21V20H3ZM3 10H21",
 "set": "M3 7H7M11 7H21M3 17H13M17 17H21M11 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
 "menu": "M3 5H21V19H3ZM9 5V19",
 "search": "M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15L21 21",
 "eye": "M3 3L21 21M9 5Q17 3 22 12L19 16M15 19Q7 21 2 12L5 8M9 9A4 4 0 0 0 15 15",
 "bell": "M4 17H20L18 14V9A6 6 0 0 0 6 9V14ZM10 20Q12 22 14 20",
 "chev": "M6 9L12 15L18 9",
 "right": "M9 6L15 12L9 18",
 "back": "M20 12H4M11 5L4 12L11 19",
 "play": "M6 3L21 12L6 21Z",
 "pause": "M6 4H10V20H6ZM14 4H18V20H14Z",
 "next": "M5 5L16 12L5 19ZM19 5V19",
 "vol": "M3 9H7L12 5V19L7 15H3ZM16 8Q20 12 16 16M19 5Q25 12 19 19",
 "expand": "M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15",
 "mini": "M3 4H21V20H3ZM12 11H19V17H12Z",
 "wide": "M2 5H22V19H2Z",
 "plus": "M4 12H20M12 4V20",
 "check": "M4 12L10 18L20 6",
 "refresh": "M20 4V10H14M4 20V14H10M20 10A8 8 0 0 0 5 7M4 14A8 8 0 0 0 19 17",
 "external": "M14 3H21V10M21 3L10 14M10 5H4V20H19V14",
 "close": "M5 5L19 19M19 5L5 19",
 "max": "M5 5H19V19H5Z",
 "min": "M5 12H19",
 "more": "M5 12h.1M12 12h.1M19 12h.1",
 "speed": "M3 18A10 10 0 1 1 21 18M12 14L17 8M13 14a1 1 0 1 1-2 0a1 1 0 1 1 2 0",
 "photo": "M3 4H21V20H3ZM3 16L9 10L16 17L19 14L21 16M17 8a1 1 0 1 1-2 0a1 1 0 1 1 2 0",
 "shield": "M12 2L21 6V12Q20 19 12 22Q4 19 3 12V6ZM8 12L11 15L16 9",
 "info": "M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 11V16M12 7V7.2",
 "monitor": "M3 4H21V17H3ZM12 17V21M8 21H16",
 "moon": "M20 15A9 9 0 0 1 9 3A9.5 9.5 0 1 0 20 15Z",
 "list": "M3 5H5V7H3ZM3 11H5V13H3ZM3 17H5V19H3ZM9 6H21M9 12H21M9 18H21",
 "pin": "M15 3L21 9L17 10L13 15V19L5 11H9L14 6ZM9 15L3 21",
 "filter": "M3 5H21L14 13V19L10 21V13Z",
 "feed": "M7 3H17A2 2 0 0 1 19 5V19A2 2 0 0 1 17 21H7A2 2 0 0 1 5 19V5A2 2 0 0 1 7 3ZM10.5 9.2L15 12L10.5 14.8Z"
};
const nav=$('nav'),header=$('header'),settings=$('#preferences'),dl=downloadDialog,body=document.body;
function icon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const path=document.createElementNS(svg.namespaceURI,'path');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('glyph');
 path.setAttribute('d',paths[name]);if(name==='play'||name==='pause')path.setAttribute('fill','currentColor');
 svg.append(path);return svg;
}
function action(label,fn,k='',only=false){
 const b=node('button','',only?'':label);b.type='button';b.title=label;b.setAttribute('aria-label',label);
 if(k)b.prepend(icon(k));b.onclick=fn;return b;
}
function box(cls,...kids){const d=node('div',cls,'');d.append(...kids);return d}
function wrap(id,first,last){
 const a=$(first),b=$(last),area=box('group');area.id=id;a.before(area);
 while(area.nextElementSibling){const el=area.nextElementSibling;area.append(el);if(el===b)break}
 return area;
}
const command=key=>platform.windowAction?.(key).catch(()=>notify('窗口操作未完成'));
const fold=action('折叠或展开侧栏',()=>{prefs.folded=!prefs.folded;savePrefs()},'menu',true);
fold.id='fold';$('nav strong').append(fold);
const count=node('span','dlCount','');$('#downloadCenter').append(count);
for(const b of nav.querySelectorAll('button:not(#fold)'))b.title=b.firstChild.nextSibling?.textContent||b.textContent;
$('#probe').before($('#embed'));
$('#discover').before($('#forYou'));
const openHome=$('#discover').onclick;
$('#discover').onclick=()=>{
 if((section==='forYou'||window.pgoCustomTabs?.active())&&!query&&!activeFilter&&(!playing||mini)){
  input.value='';return portal.openOrdinaryHome();
 }
 return openHome();
};
$('nav .version').replaceChildren(node('b','','本地用户'),node('span','deskVerLine','Windows  ·  0.61.1'));
const search=$('header form');search.prepend(icon('search'));input.placeholder='搜索视频、作者或粘贴链接';
const keyHint=node('kbd','','Ctrl + K');search.append(keyHint);
for(const [id,k] of [['pastSearch','history'],['retry','refresh'],['minimize','mini'],['playerReport','info'],['back','back'],['cinema','wide']]){
 const b=$('#'+id);b.title=b.textContent;b.setAttribute('aria-label',b.title);b.classList.add('iconOnly');
 const mark=icon(k);b.prepend(mark);
 if(id==='cinema')new MutationObserver(()=>{if(!b.contains(mark)){b.title=b.textContent;b.prepend(mark)}}).observe(b,{childList:true});
}
$('#downloadVideo').replaceChildren(icon('down'),'下载');
$('header a').replaceChildren(icon('external'),'官网');
const topBack=action('返回',()=>{if(dl.open||settings.open)closePage();else if(playing&&!mini)$('#back').click();else if(!window.pgoDesktopFollows?.back())$('#discover').click()},'back',true);
header.prepend(topBack);
function showShortcuts(){
 window.pgoDialog?.ask({
  title:'桌面快捷键速查',
  message:'播放控制：\nSpace / K：播放 / 暂停　·　← / →：快退 / 快进 10 秒\nShift + ← / →：快退 / 快进 30 秒　·　↑ / ↓：音量 ±10%\n[ / ]：倍速 -0.25× / +0.25×　·　0：恢复 1.0×　·　V：静音\n\n画面与互动：\nF：全屏　·　T：影院模式　·　M / I：迷你悬浮窗　·　P：画中画\nN / Shift + N：下一部 / 上一部　·　L：喜欢　·　S：收藏\n\n全局导航：\nCtrl + K：聚焦搜索框　·　F5 / Ctrl + R：刷新列表\nEsc：关闭设置/下载或退出影院　·　?：打开快捷键速查',
  confirmText:'知道了',cancelText:''
 });
}
const topFeedBtn=action('沉浸连刷模式',()=>window.desktopFeed?.enterFromCurrent?.(),'feed',true);topFeedBtn.id='deskTopFeedBtn';
const helpBtn=action('快捷键说明 (?)',showShortcuts,'info',true);helpBtn.id='shortcutHelp';
$('#pastSearch').before(topFeedBtn,helpBtn);
if(platform.windowAction){
 const bar=box('frameButtons');
 for(const [key,title] of [['min','最小化'],['max','最大化或还原'],['close','关闭']])bar.append(action(title,()=>command(key),key,true));
 header.append(bar);
 for(const el of [header,$('nav strong')]){
  el.onmousedown=e=>{if(!e.button&&!e.target.closest('button,a,input,form,select')){e.preventDefault();command(e.detail===2?'max':'drag')}};
 }
}
let previousY=0,lastPage;
function closePage(){
 if(!lastPage)return;
 const p=lastPage;lastPage=null;p.close();body.removeAttribute('data-page');
 window.scrollTo(0,previousY);highlight(playing&&!mini?currentItem?'embed':'local':section);
}
function showPage(p){
 if(wide)cinema(false);
 if(!lastPage)previousY=scrollY;
 if(lastPage&&p!==lastPage)lastPage.close();
 lastPage=p;body.dataset.page=p.id;
 if(!p.open)p.show();
 highlight(p===dl?'downloadCenter':'settings');window.scrollTo(0,0);
}
for(const dialog of [settings,dl])dialog.addEventListener('close',()=>{if(!dialog.open&&lastPage===dialog)closePage()});
nav.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(b&&!['downloadCenter','settings','fold','deskSource'].includes(b.id))closePage();
},true);
search.addEventListener('submit',closePage,true);$('#reset').addEventListener('click',closePage,true);
let hudTimer=0;
const hud=node('div','deskHud','');hud.hidden=true;
function showHud(text){
 if(!text)return;
 // A native video surface sits above the browser. Put its feedback in the control strip.
 const parent=$('#stage video[data-mpv]')?$('#controls'):$('#stage');
 if(parent&&!parent.contains(hud))parent.append(hud);
 hud.textContent=text;hud.hidden=false;hud.classList.add('show');
 clearTimeout(hudTimer);
 hudTimer=setTimeout(()=>{hud.classList.remove('show');setTimeout(()=>{if(!hud.classList.contains('show'))hud.hidden=true},180)},900);
}
function fmtClock(sec){
 const s=Math.max(0,Math.floor(sec||0));
 const m=Math.floor(s/60),r=s%60;
 return String(m).padStart(2,'0')+':'+String(r).padStart(2,'0');
}
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog:modal'))return;
 if(e.key==='Escape'&&body.classList.contains('mpvFull')){
  e.preventDefault();window.pgoVideo?.exitFull();return;
 }
 if(body.classList.contains('locked'))return;
 if(e.ctrlKey&&e.code==='KeyK'){e.preventDefault();input.focus();input.select();return}
 const typing=!!e.target.closest('input,textarea,select,[contenteditable]');
 if((e.key==='F5'||(e.ctrlKey&&e.code==='KeyR'))&&!typing&&!lastPage&&!$('#feed').hidden&&(!playing||mini)){
  e.preventDefault();$('#retry').click();return;
 }
 if(e.key==='?'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!typing){e.preventDefault();showShortcuts();return}
 if(e.key==='Escape'&&body.classList.contains('deskFeedMode')){e.preventDefault();window.desktopFeed?.handleEsc?.();return}
 if(e.key==='Escape'&&lastPage){e.preventDefault();closePage();return}
 if(typing||lastPage||!playing||e.ctrlKey||e.altKey||e.metaKey)return;
 const inDeskFeed=body.classList.contains('deskFeedMode');
 const v=$('#stage video');
 const k=e.key.toLowerCase();
 if(inDeskFeed&&body.classList.contains('dfClean')){
  body.classList.remove('dfClean');
  if(k==='i'){e.preventDefault();return}
 }
 if(inDeskFeed&&!e.shiftKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){
  e.preventDefault();window.desktopFeed?.step?.(e.key==='ArrowDown'?1:-1);return;
 }
 if(inDeskFeed&&k==='a'){e.preventDefault();window.desktopFeed?.togglePortfolio?.();return}
 if(inDeskFeed&&k==='i'){e.preventDefault();window.desktopFeed?.toggleClean?.();return}
 if(e.code==='Space'||k==='k'){
  e.preventDefault();
  if(v){if(v.paused){v.play().catch(()=>{});showHud('▶ 继续播放')}else{v.pause();showHud('⏸ 已暂停')}}
  else if(!$('#controls').hidden){$('#toggle')?.click();showHud('⏯ 切换播放')}
  return;
 }
 if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&v&&Number.isFinite(v.duration)){
  e.preventDefault();
  const delta=(e.shiftKey?30:10)*(e.key==='ArrowRight'?1:-1);
  v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+delta));
  showHud((delta>0?'⏩ +':'⏪ ')+delta+'s · '+fmtClock(v.currentTime));
  return;
 }
 if((e.key==='ArrowUp'||e.key==='ArrowDown')&&v&&(!inDeskFeed||e.shiftKey)){
  e.preventDefault();
  v.muted=false;
  v.volume=Math.max(0,Math.min(1,Math.round((v.volume+(e.key==='ArrowUp'?0.1:-0.1))*10)/10));
  showHud('🔊 音量 '+Math.round(v.volume*100)+'%');
  return;
 }
 if(k==='v'&&v){
  e.preventDefault();v.muted=!v.muted;
  showHud(v.muted?'🔇 已静音':'🔊 恢复声音 ('+Math.round(v.volume*100)+'%)');
  return;
 }
 if((e.key==='['||e.key===']'||e.key==='0')&&v){
  e.preventDefault();
  const next=e.key==='0'?1:Math.max(0.5,Math.min(2,Math.round((v.playbackRate+(e.key===']'?0.25:-0.25))*100)/100));
  v.playbackRate=next;
  if($('#speed')&&['0.5','1','1.5','2'].includes(String(next)))$('#speed').value=String(next);
  showHud('⏩ 倍速 '+next+'×');
  return;
 }
 if(k==='f'){e.preventDefault();$('#full')?.click();showHud('⛶ 切换全屏');return}
 if(k==='t'&&!mini){e.preventDefault();$('#cinema')?.click();showHud(body.classList.contains('cinema')?'⛶ 影院模式':'退出影院');return}
 if(k==='m'||k==='i'||k==='p'&&v?.dataset.mpv){
  e.preventDefault();window.pgoVideo?.exitFull?.();
  if(inDeskFeed)window.desktopFeed?.exit();
  if(mini)$('#expand')?.click();else $('#minimize')?.click();
  showHud(mini?'迷你悬浮窗':'展开播放页');return;
 }
 if(k==='p'){e.preventDefault();$('#pip')?.click();showHud('画中画');return}
 if(k==='n'){e.preventDefault();if(e.shiftKey){$('#previousVideo')?.click();showHud('⏮ 上一部')}else{$('#nextVideo')?.click();showHud('⏭ 下一部')}return}
 if(k==='l'&&!$('#likeNow').hidden){e.preventDefault();$('#likeNow')?.click();showHud($('#likeNow').classList.contains('liked')?'♥ 已喜欢':'♡ 取消喜欢');return}
 if(k==='s'&&!$('#starNow').hidden){e.preventDefault();$('#starNow')?.click();return}
},true);
new MutationObserver(()=>$('#retry').classList.toggle('spinning',!$('#loading').hidden)).observe($('#loading'),{attributes:true,attributeFilter:['hidden']});
const hero=box('spotlight'),art=box('heroArt'),heading=node('h1','',''),byline=node('div','byline',''),dots=box('heroDots');
hero.hidden=true;
let picks=[],picked;
const watch=action('立即播放',()=>picked&&openInput(picked.page,picked.raw),'play');
watch.className='primary';
hero.append(art,box('heroCopy',node('b','tag','今日精选'),heading,byline,box('row',watch,action('添加收藏',()=>choose(picked),'star',true))),dots);
$('#feed').prepend(hero);
function selectPick(i){
 picked=picks[i];if(!picked)return;
 heading.textContent=picked.title;heading.title=picked.title;
 byline.textContent=[owner(picked.raw)?.value,Number.isFinite(picked.views)?formatViews(picked.views)+' 次播放':'',picked.duration].filter(Boolean).join('   ·   ');
 const shot=box('heroImage');art.replaceChildren(shot);
 mountCover(shot,picked,true);
 dots.replaceChildren(...picks.map((item,n)=>{
  const b=action('第 '+(n+1)+' 部',()=>selectPick(n),'',true);b.setAttribute('aria-pressed',String(n===i));return b;
 }));
}
const sorts=box('sortTabs');
$('#heading').after(sorts);
const deskSortMap={};
for(const [key,label] of [['featured','精选'],['weekly','本周热门'],['newest','最新发布']]){
 const b=action(label,()=>{
  if(!personalized&&!window.pgoCustomTabs?.active()&&sort.value===key)return refreshCurrentList();
  portal.openOrdinaryHome(key);
 });b.dataset.key=key;deskSortMap[key]=b;sorts.append(b);
}
const deskTabAdd=action('添加或管理自定义标签',()=>window.pgoCustomTabs?.manage(),'plus',true);
deskTabAdd.id='deskTabAdd';sorts.append(deskTabAdd);
const deskCustomBtns=[];
function syncDeskCustomTabs(){
 const order=(window.pgoCustomTabs?.builtinOrder?.()||['featured','weekly','newest']).filter(k=>deskSortMap[k]);
 const hiddenSet=new Set(window.pgoCustomTabs?.builtinHidden?.()||[]);
 for(const k of order){
  const btn=deskSortMap[k];
  btn.hidden=hiddenSet.has(k);
  deskTabAdd.before(btn);
 }
 for(const b of deskCustomBtns)b.remove();
 deskCustomBtns.length=0;
 const cur=window.pgoCustomTabs?.active()||'';
 for(const entry of window.pgoCustomTabs?.list()||[]){
  const text=entry.type==='person'?'★ '+entry.label:entry.label;
  const b=action(text,()=>window.pgoCustomTabs.open(entry.id));
  b.dataset.topic=entry.id;b.className='deskCustomTab';
  b.setAttribute('aria-pressed',String(cur===entry.id));
  deskTabAdd.before(b);
  deskCustomBtns.push(b);
 }
}
window.pgoCustomTabs?.onChange(()=>{syncDeskCustomTabs();syncSort()});
syncDeskCustomTabs();
function syncSort(){
 const home=!query&&!activeFilter&&['discover','forYou'].includes(section);
 sorts.hidden=!home;
 sort.hidden=!!activeFilter?.profile||section==='followingFeed';
 const curTopic=window.pgoCustomTabs?.active()||'';
 for(const b of sorts.children){
  if(b.dataset.key)b.setAttribute('aria-pressed',String(!personalized&&!curTopic&&b.dataset.key===sort.value));
  else if(b.dataset.topic)b.setAttribute('aria-pressed',String(curTopic===b.dataset.topic));
 }
 syncDiscoveryControls();
}
function paintResumeBars(){
 if(prefs.private||!Array.isArray(recent)||!recent.length)return;
 const posMap=new Map();
 for(const r of recent){
  if(r?.page&&r.position>=5000){
   const ratio=r.watch?.ratio||0;
   if(ratio>0&&ratio<0.95)posMap.set(r.page,Math.max(0.06,Math.min(0.95,ratio)));
   else if(!ratio)posMap.set(r.page,0.35);
  }
 }
 if(!posMap.size)return;
 for(const tile of grid.querySelectorAll('.tile')){
  const link=tile.querySelector('a[href]');
  const poster=tile.querySelector('.poster');
  if(!link||!poster)continue;
  const pct=posMap.get(link.href);
  let bar=poster.querySelector('.deskResumeBar');
  if(!pct){bar?.remove();continue}
  if(!bar){bar=node('div','deskResumeBar','');bar.append(node('i','',''));poster.append(bar)}
  bar.firstChild.style.width=Math.round(pct*100)+'%';
 }
}
new MutationObserver(paintResumeBars).observe(grid,{childList:true});
function renderHome(items){
 if(!items.length&&!activeFilter?.profile)banner.replaceChildren();
 picks=items.slice(0,4);syncSort();
 hero.hidden=!picks.length||page!==1||!!query||!!activeFilter;
 if(!hero.hidden){
  const curEntry=window.pgoCustomTabs?.activeEntry?.();
  const tagEl=hero.querySelector('.tag');if(tagEl)tagEl.textContent=curEntry?(curEntry.label+(curEntry.type==='person'?' · 钉选主页':' · 专属推荐')):personalized?'为你精选':'今日精选';
  selectPick(0);$('#heading').textContent=curEntry?curEntry.label:personalized?'为你推荐':'首页推荐';
 }
 else{art.replaceChildren();picked=null}
 setTimeout(paintResumeBars,0);
}
const watchSort=new MutationObserver(syncSort);
watchSort.observe($('#heading'),{childList:true});watchSort.observe(grid,{childList:true});
const banner=box('authorBanner');
$('#profile').before(banner);$('#followPerson').before($('#profileLink'));
function profile(f){
 for(const b of $('#profileActions').children)b.setAttribute('aria-pressed',String(b.id===(f.tab==='uploads'?'profileUploads':'profileVideos')));
 const image=box('bannerImage');banner.replaceChildren(image);
 const first=profileItems.find(it=>it.thumb);
 if(first&&!prefs.private)mountCover(image,first,true);
}
const titleBox=box('watchTitle',$('#title'),$('#meta'));
const deskFeedEntry=action('沉浸连刷模式',()=>window.desktopFeed?.enterFromCurrent?.(),'feed',true);
deskFeedEntry.id='deskFeedEntry';deskFeedEntry.classList.add('iconOnly');
const moreWrap=box('deskMoreWrap');
const moreBtn=action('更多操作',e=>{
 e.stopPropagation();
 moreMenu.hidden=!moreMenu.hidden;
 if(!moreMenu.hidden)syncMoreMenu();
},'more',true);
moreBtn.id='deskMoreBtn';moreBtn.classList.add('iconOnly');
const moreMenu=box('deskMoreMenu');moreMenu.hidden=true;
function syncMoreMenu(){
 moreMenu.replaceChildren();
 const add=(lbl,fn)=>{const b=node('button','',lbl);b.type='button';b.onclick=()=>{moreMenu.hidden=true;fn()};moreMenu.append(b)};
 if(!$('#previousVideo').hidden)add('⏮  上一部 (Shift+N)',()=>$('#previousVideo').click());
 if(!$('#nextVideo').hidden)add('⏭  下一部 (N)',()=>$('#nextVideo').click());
 if(currentItem?.page)add('🔗  复制视频链接',()=>{navigator.clipboard?.writeText(currentItem.page).then(()=>notify('已复制视频链接')).catch(()=>notify(currentItem.page))});
 if(!$('#original').hidden&&$('#original').href)add('↗  打开官网原页',()=>$('#original').click());
 add('ⓘ  复制诊断信息',()=>$('#playerReport').click());
}
document.addEventListener('click',e=>{if(!moreMenu.hidden&&!moreWrap.contains(e.target))moreMenu.hidden=true});
moreWrap.append(moreBtn,moreMenu);
const deskLoopBtn=node('button','deskLoopBtn','⏭ 连播');deskLoopBtn.type='button';deskLoopBtn.id='deskLoopBtn';deskLoopBtn.title='切换播完连播 / 单曲循环';
let deskLoopMode=false;
function setDeskLoop(on){
 deskLoopMode=!!on;
 deskLoopBtn.textContent=deskLoopMode?'↻ 循环':'⏭ 连播';
 deskLoopBtn.classList.toggle('on',deskLoopMode);
 window.desktopFeed?.syncLoop?.(deskLoopMode);
}
deskLoopBtn.onclick=()=>{setDeskLoop(!deskLoopMode);showHud(deskLoopMode?'↻ 单曲循环':'⏭ 播完自动连播')};
const actPrimary=box('deskActPrimary',$('#likeNow'),$('#starNow'),$('#save'),$('#downloadVideo'));
const actSecondary=box('deskActSecondary',deskLoopBtn,deskFeedEntry,$('#cinema'),$('#minimize'),moreWrap);
const actBar=box('deskActionBar',actPrimary,actSecondary);
$('#playerbar').prepend(titleBox,actBar);
const clockEl=$('#clock');
if(clockEl){
 new MutationObserver(()=>{
  const m=clockEl.textContent.match(/^(\d+)s(?:\s*\/\s*(\d+)s)?$/);
  if(m)clockEl.textContent=fmtClock(Number(m[1]))+(m[2]?' / '+fmtClock(Number(m[2])):'');
 }).observe(clockEl,{childList:true,characterData:true,subtree:true});
}
const authorLine=box('authorLine'),desc=node('p','description','');
$('#details').before(authorLine);$('#details').prepend(node('h3','','视频简介'),desc);
function creator(v){
 const who=owner(v);authorLine.replaceChildren();
 desc.textContent=typeof v.description==='string'?v.description.slice(0,800):'';
 if((v.site||currentItem?.site||'ph')!=='ph'){
  window.desktopFeed?.syncMeta?.();return;
 }
 credit(who);
 window.desktopFeed?.syncMeta?.();
}
function credit(who){
 authorLine.replaceChildren();if(!who)return;
 const author=who.url&&sites.get('ph').profileRef(who.url)||who;
 const name=action(who.value,()=>sites.get().id==='ph'?openProfile(who.url||who.value,who.label==='频道'?'channels':'model'):notify('请切回 PH 查看作者主页'));
 const follow=action('',()=>{toggleFollow(author);sync()});
 function sync(){follow.disabled=sites.get().id!=='ph';follow.textContent=follow.disabled?'请切回 PH':following.some(x=>personKey(x)===personKey(author))?'取消关注':'＋ 关注'}
 sync();follow.className='followWatch';const face=window.pgoCredits.avatar(who);face.className='face';authorLine.append(face,name);if(!prefs.private)authorLine.append(follow);
}
$('#controls').after($('#playerbar'));
const prefTop=$('#prefTitle').parentElement;
const look=wrap('lookPane','#downloadPrefs + h3','#themes');
const mode=wrap('modePane','#lookPane + h3','#customOptions + small');
const historyLast=$('#searchPref').parentElement.nextElementSibling;
historyLast.id='historyLast';$('#motionPref').parentElement.nextElementSibling.id='privacyHeading';
const privacy=wrap('privacyPane','#privacyHeading','#historyLast');
const dataSec=box('group',$('#dataManagePrefs'));
const foldPref=node('input','','');foldPref.type='checkbox';foldPref.onchange=()=>fold.click();
const foldLabel=node('label','','折叠侧边栏');foldLabel.append(foldPref);
const tray=node('input','','');tray.type='checkbox';tray.onchange=()=>{prefs.tray=tray.checked;savePrefs()};
const trayLabel=node('label','','关闭窗口时最小化到托盘');trayLabel.append(tray);trayLabel.hidden=!platform.windowAction;
const sys=box('group',node('h3','','窗口与系统'),trayLabel,node('small','',platform.windowAction?'双击托盘图标恢复窗口。右键菜单可退出应用。':'当前使用 Edge 兼容模式，系统窗口由浏览器管理。'));
const hostInfoEl=$('#hostInfo');if(hostInfoEl)hostInfoEl.hidden=true;
const about=box('group',node('h3','','关于 PGo'),hostInfoEl,$('#appUpdateBox'),node('p','','非官方客户端 · 仅限达到当地法定年龄的用户使用。'),action('运行播放自检',()=>$('#probe').click(),'speed'));
const speedDefault=$('#speed').cloneNode(true);speedDefault.id='speedDefault';speedDefault.onchange=()=>{prefs.rate=speedDefault.value;savePrefs()};
const speedLabel=node('label','','内置播放器默认倍速');speedLabel.append(speedDefault);
const shortcutBtn=action('查看全套桌面快捷键 (?)',showShortcuts,'info');
const playback=box('group',node('h3','','播放与快捷键'),speedLabel,node('small','','支持 Space/K 播放暂停、←/→ 快进退、↑/↓ 音量、[ / ] 倍速、F 全屏、T 影院、M 迷你窗、L 喜欢、S 收藏。'),shortcutBtn);
for(const sel of ['#vTapSeekPref','#vDblSeekPref','#bgPlayPref','#bgMaskPref','#bgNoisyPausePref','#bgAudioFocusPref','#autoPipPref']){
 const lbl=$(sel)?.closest('label');
 if(lbl){
  if(lbl.nextElementSibling?.tagName==='SMALL')lbl.nextElementSibling.hidden=true;
  lbl.hidden=true;
 }
}
if($('#bgBatteryRow'))$('#bgBatteryRow').hidden=true;
mode.append($('#recV2Prefs'));
look.append($('#compactPref').parentElement,$('#colsPref').parentElement,$('#infinitePref').parentElement,$('#previewModePref').parentElement,$('#motionPref').parentElement,foldLabel,$('#resetLook'));
const sourceRows=box('deskSourceRows');
const sourcePane=box('group',node('h3','','启用的站点'),node('p','','首页、搜索、关注和推荐按站点保存。停用后保留个人数据，至少启用一个站点。'),sourceRows,node('small','','检测会请求该站首页，结果仅表示当前列表能否加载。'));
const panes=[look,mode,playback,$('#downloadPrefs'),privacy,dataSec,sys,about,sourcePane];
const prefNav=box('prefNav'),prefContent=box('prefContent'),prefHeading=node('h2','','');
prefContent.append(prefHeading,...panes);settings.append(box('prefLayout',prefNav,prefContent));
prefTop.insertBefore($('#prefState'),$('#closePrefs'));
const labels=['外观与布局','推荐偏好','播放','下载','隐私与历史','数据与安全','系统与窗口','关于 PGo','站点管理'];
function switchPrefs(index){
 panes.forEach((el,i)=>{el.hidden=i!==index;prefNav.children[i].setAttribute('aria-pressed',String(index===i))});
 prefHeading.textContent=labels[index];prefContent.scrollTop=0;if(index===3)folderRequest('location');
}
labels.forEach((label,i)=>prefNav.append(action(label,()=>switchPrefs(i),['photo','compass','play','down','eye','shield','monitor','info','grid'][i])));
function openSettings(i){
 applyPrefs();$('#prefState').textContent=$('#disk').textContent||'更改后自动保存';
 showPage(settings);switchPrefs(i);
}
$('#settings').onclick=()=>openSettings(0);
$('#closePrefs').onclick=$('#dlClose').onclick=closePage;
const sourceMenu=node('dialog','deskSourceMenu','');
sourceMenu.id='deskSourceMenu';sourceMenu.setAttribute('aria-label','切换站点');
const brandLabel=node('span','deskBrand','P'),sourceMark=node('b','deskSourceMark','PH');
brandLabel.append(node('b','','Go'));
const sourceBtn=action('切换站点',()=>{
 if(body.classList.contains('deskFeedMode'))return notify('请先退出沉浸浏览');
 renderSources();sourceMenu.showModal();sourceBtn.setAttribute('aria-expanded','true');
 sourceMenu.querySelector('[aria-pressed=true]')?.focus();
});
sourceBtn.id='deskSource';sourceBtn.setAttribute('aria-expanded','false');sourceBtn.setAttribute('aria-haspopup','dialog');
sourceBtn.setAttribute('aria-controls',sourceMenu.id);
sourceBtn.replaceChildren(brandLabel,sourceMark,icon('chev'));
$('nav strong').replaceChildren(sourceBtn,fold);body.append(sourceMenu);
sourceMenu.onclose=()=>sourceBtn.setAttribute('aria-expanded','false');
sourceMenu.onclick=e=>{
 const r=sourceMenu.getBoundingClientRect();
 if(e.target===sourceMenu&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))sourceMenu.close();
};
function renderSources(){
 const current=sites.get(),enabled=prefs.enabledSites;
 sourceMark.textContent=current.shortName;
 sourceBtn.title='切换站点 · '+current.displayName;sourceBtn.setAttribute('aria-label',sourceBtn.title);
 sourceMenu.replaceChildren(box('deskSourceHeading',node('b','','切换站点'),action('关闭',()=>sourceMenu.close(),'close',true)));
 sourceRows.replaceChildren();
 for(const id of sites.ids){
  const site=sites.get(id),on=enabled.includes(id),selected=current===site;
  const mark=()=>{const b=node('b','deskSourceMark',site.shortName);b.dataset.site=id;return b};
  const info=()=>box('deskSourceInfo',mark(),node('span','',site.displayName));
  if(on){
   const pick=action(site.displayName,()=>{
    sourceMenu.close();if(selected)return;
    closePage();portal.switchSite(id);
   });
   pick.dataset.site=id;pick.className='deskSourcePick';pick.setAttribute('aria-pressed',String(selected));
   pick.replaceChildren(info(),icon(selected?'check':'right'));sourceMenu.append(pick);
  }
  const toggle=document.createElement('input');
  toggle.type='checkbox';toggle.checked=on;toggle.disabled=on&&enabled.length===1;
  toggle.setAttribute('aria-label','启用 '+site.displayName);
  toggle.onchange=()=>{if(!portal.setEnabled(id,toggle.checked))toggle.checked=on};
  const status=portal.status(id);
  const test=action(status==='检测失败'?'重试':'检测',()=>portal.check(id));
  test.disabled=!on||status==='检测中…';
  const statCls=!on?'off':status.startsWith('正常')||status.includes('可用')?'ok':status==='检测中…'?'busy':status==='检测失败'?'err':'idle';
  const statEl=node('small','deskSourceStat '+statCls,on?status:'已停用');
  const row=box('deskSourceRow'+(selected?' active':'')+(on?'':' disabled'),info(),statEl,test,toggle);
  row.dataset.site=id;sourceRows.append(row);
 }
 const manage=action('站点管理',()=>{sourceMenu.close();openSettings(panes.indexOf(sourcePane))},'set');
 manage.id='deskSourceManage';sourceMenu.append(manage);
}
function syncSite(changed=false){
 const site=sites.get(),xv=site.id==='xv',ep=site.id==='eporner';
 renderSources();
 input.placeholder='搜索 '+site.shortName+' 或粘贴视频链接';
 $('#officialSite').href=site.base;
 $('#tags').textContent=site.capabilities.localRanking?'本站关键词':'按首字母查标签';
 const sortLabels=xv?['热门','首页','最新发布']:ep?['评分最高','本周热门','最新发布']:['精选','本周热门','最新发布'];
 [...sorts.children].filter(b=>b.dataset.key).forEach((btn,i)=>{
  btn.textContent=btn.title=sortLabels[i];btn.setAttribute('aria-label',btn.title);
 });
 if(changed){
  renderHome([]);renderRecV2Controls();
  if(playing&&currentItem){
   if((currentItem.site||'ph')==='ph')credit(sites.get('ph').owner(currentItem.raw));
   else window.pgoSiteFollows?.renderCreators(currentItem);
  }
 }
 syncSort();window.pgoDesktopFollows?.sync(changed);
}
window.siteUI={sync:syncSite,refreshFollows:()=>window.pgoDesktopFollows?.refresh(),
 openXvHome:()=>{if(sites.allowed('xv'))window.open(sites.get('xv').base,'_blank','noopener')}};
window.addEventListener('scroll',()=>{if(!lastPage)portal.rememberPosition()},{passive:true});
syncSite();
let sentTray;
function renderPrefs(){
 body.classList.toggle('folded',!!prefs.folded);foldPref.checked=!!prefs.folded;tray.checked=!!prefs.tray;
 speedDefault.value=prefs.rate||'1';
 if(sentTray!==tray.checked){sentTray=tray.checked;command(sentTray?'trayOn':'trayOff')}
}
function swatch(b,bg,panel){
 b.style.setProperty('--tone',panel);b.style.setProperty('--base',bg);
 b.prepend(box('sample',node('i','',''),node('i','',''),node('i','',''),node('i','',''),node('i','','')));
}
const dlHeader=$('#dlTitle').parentElement;
const enginePanel=wrap('enginePanel','#dlEngine','#dlHelp');
$('#dlHelp').textContent='组件只安装到 PGo 的本机目录。网络安装会核对发布方的 SHA-256，手动安装后请刷新检测。';
$('#dlBox').previousElementSibling.id='newTaskEnd';
const formPanel=wrap('newTask','#enginePanel + h3','#newTaskEnd');
const waitTitle=$('#waitingTitle').parentElement,finishedTitle=$('#dlFolder').parentElement;
const tasks=box('taskList',$('#dlBox'),waitTitle,$('#waitingList'));
const failed=$('#failedList'),complete=$('#dlFiles'),dlTabs=box('dlTabs');
const free=node('small','',''),folderBar=box('folderBar',icon('folder'),box('folderPath',node('b','','保存位置'),$('#dlPath')),free,action('下载设置',()=>openSettings(3),'set'));
dlHeader.insertBefore($('#dlFolder'),$('#dlClose'));
$('#dlFileSearch').placeholder='按文件名或站点搜索';
const fileSearch=box('deskFileSearch',$('#dlFileSearch'));
finishedTitle.remove();
const create=action('新建下载',()=>{formPanel.hidden=!formPanel.hidden;if(!formPanel.hidden)$('#dlUrl').focus()},'plus');
create.className='primary';dlHeader.insertBefore(create,$('#dlClose'));
dl.append(enginePanel,formPanel,dlTabs,tasks,fileSearch,complete,failed,folderBar);
const dlPanels=[tasks,complete,failed],dlNames=['下载中','已完成','失败'];
function switchDL(idx){
 fileSearch.hidden=idx!==1;
 dlPanels.forEach((p,i)=>{p.hidden=i!==idx;dlTabs.children[i].setAttribute('aria-pressed',String(idx===i))});
}
dlNames.forEach((v,i)=>dlTabs.append(action(v,()=>switchDL(i))));
const pause=action('全部暂停',()=>dlRequest('pause'),'pause');
dlTabs.append(pause);
const taskInfo=box('taskInfo',$('#dlActive'),$('#dlMessage'),$('#dlBar'));
const taskImage=box('taskImage');
dlTabs.before($('#dlError'));
$('#dlBox').append(taskImage,taskInfo,$('#dlCancel'));
let toolsChoice=null;
function expandTools(open){
 enginePanel.hidden=!open;
 toolsToggle.setAttribute('aria-expanded',String(open));
}
const toolsToggle=action('环境检测',()=>expandTools(toolsChoice=enginePanel.hidden),'set');
toolsToggle.id='dlEnvironment';toolsToggle.setAttribute('aria-controls','enginePanel');
const toolsBadge=node('span','','');toolsToggle.append(toolsBadge);
dlHeader.insertBefore(toolsToggle,create);
const toolInfo=node('span','',''),toolNotice=node('small','toolNotice','');
toolNotice.setAttribute('role','status');
const toolHead=box('toolHead',node('b','','下载与播放环境'),toolInfo,$('#dlTools'),$('#dlRefresh'));
function makeTool(title,hint,button){
 const status=node('span','toolStatus','');
 const row=box('toolRow',box('toolDescription',node('b','',title),node('small','',hint)),status,button);
 return {row,button,status};
}
const ytTool=makeTool('yt-dlp','三站下载和在线视频解析',$('#dlInstall'));
const ffTool=makeTool('FFmpeg 和 ffprobe','PH 分段流和分离音视频合并，两个程序需放在同一目录',action('安装组件',()=>{
 if(window.confirm('从 Gyan.dev 下载 FFmpeg Windows 发行版并校验，安装 FFmpeg 和 ffprobe？'))return dlRequest('install',{tool:'ffmpeg'});
}));
const mpvTool=makeTool('libmpv','内置原生播放器，使用随包文件修复',action('修复播放器',()=>dlRequest('install',{tool:'mpv'})));
const edgeMode=!window.chrome?.webview||!window.pgoMediaBase;
const edgeHint=box('toolEdge',node('span','','正在使用 Edge 兼容模式，原生播放需要 WebView2。'));
const edgeLink=node('a','','下载 WebView2 运行时 ↗');
edgeLink.href='https://developer.microsoft.com/microsoft-edge/webview2/';edgeLink.target='_blank';edgeLink.rel='noopener noreferrer';
edgeHint.append(edgeLink);edgeHint.hidden=!edgeMode;
$('#dlEngine').hidden=true;
enginePanel.replaceChildren($('#dlEngine'),toolHead,edgeHint,ytTool.row,ffTool.row,mpvTool.row,toolNotice,$('#dlHelp'));
function renderTools(data){
 const checking=!!data.toolsChecking,report=data.tools||{},installing=data.installing;
 const yt=report.yt?.ok??!!data.engine,pair=report.ffmpeg&&report.ffprobe?report.ffmpeg.ok&&report.ffprobe.ok:!!data.ffmpeg;
 const mpv=report.mpv?.ok??false;
 const problems=Number(!yt)+Number(!pair)+Number(!mpv)+Number(edgeMode);
 const summary=checking?'检测中':installing?'安装中':data.toolsError?'请检查':problems?problems+' 项待处理':'已就绪';
 const blocked=!!data.busy||checking||data.canInstall===false;
 toolsBadge.textContent=summary;toolInfo.textContent=summary;
 toolsToggle.classList.toggle('toolAlert',!checking&&!!(problems||data.toolsError));
 $('#dlRefresh').disabled=checking||!!installing;
 function status(tool,id,ok,label){
  tool.row.classList.toggle('toolAlert',!ok&&!checking);
  tool.status.textContent=installing===id?'处理中…':checking?'正在检测…':label;
  tool.button.disabled=blocked;
  tool.button.classList.toggle('primary',!ok&&!checking);
 }
 status(ytTool,'yt',yt,report.yt?.text||(yt?'已找到':'未安装'));
 status(ffTool,'ffmpeg',pair,report.ffmpeg?'FFmpeg '+report.ffmpeg.text+' · ffprobe '+report.ffprobe.text:pair?'已找到':'未安装');
 status(mpvTool,'mpv',mpv,report.mpv?.text||'待检测');
 ytTool.button.textContent=yt?'更新引擎':'安装引擎';
 ffTool.button.textContent=pair?'更新组件':'安装组件';
 ffTool.button.title=ffTool.button.textContent+' · FFmpeg 和 ffprobe';
 ffTool.button.setAttribute('aria-label',ffTool.button.title);
 if(!yt){$('#dlProbe').disabled=true;$('#dlStart').disabled=true}
 mpvTool.button.hidden=mpv||checking;
 const notice=data.toolsError||(installing?data.message:checking?'正在验证本机组件，首次检测可能需要几秒。':data.busy?'任务结束后可安装或更新组件。':'');
 toolNotice.textContent=notice;toolNotice.hidden=!notice;
 if(toolsChoice===null&&!checking&&(problems||installing||data.toolsError))expandTools(true);
}
let fromPlayer=false;
$('#downloadVideo').onclick=()=>quickDownload(currentItem);
function openDownloads(){
 formPanel.hidden=!fromPlayer;fromPlayer=false;toolsChoice=null;expandTools(false);
 toolsBadge.textContent='检测中';toolsToggle.classList.remove('toolAlert');
 switchDL(0);showPage(dl);
}
function job(r,j,i){
 r.prepend(node('small','jobIndex',String(i+1).padStart(2,'0')));
 const pic=box('jobPic');paintJob(pic,j);r.append(pic);
}
const known=new Map();
function paintJob(el,j){
 const item=known.get((j?.site??'ph')+':'+j?.id);
 if(item&&!prefs.private&&!j?.private){el.replaceChildren();mountCover(el,item,true)}
 else el.replaceChildren(icon('down'));
}
function downloads(data){
 const activeCount=Array.isArray(data.actives)?data.actives.length:(data.phase==='start'?1:0);
 const counts=[(data.pending?.length||0)+activeCount,data.files?.length||0,data.failed?.length||0];
 count.textContent=counts[0]||'';
 counts.forEach((n,i)=>dlTabs.children[i].textContent=dlNames[i]+'  '+n);
 pause.hidden=data.phase!=='start'||!data.busy;
 const key=(data.active?.token||'-')+prefs.private;
 if(taskImage.dataset.key!==key){paintJob(taskImage,data.active);taskImage.dataset.key=key}
 renderTools(data);
 free.textContent=data.total>0?'可用 '+(data.free/1073741824).toFixed(1)+' GB / '+(data.total/1073741824).toFixed(1)+' GB':'';
}
function added(){formPanel.hidden=true;switchDL(0);
}
function rememberJob(id,item){
 if(!item||prefs.private)return;
 known.set(id,{thumb:item.thumb,raw:item.raw,covers:item.covers});
 if(known.size>101)known.delete(known.keys().next().value);
}
function completedCount(n){dlTabs.children[1].textContent=dlNames[1]+'  '+n}
window.desktopUI={home:renderHome,profile,creator,credit,prefs:renderPrefs,swatch,job,downloads,completedCount,added,openDownloads,rememberJob};
syncSort();

// --- Windows Desktop Immersive Feed / Vertical Swipe Mode ---
window.desktopFeed=(()=>{
 let active=false,pool=[],idx=0,sourceLabel='推荐',loopMode=false,portfolioOpen=false,wheelAt=0,portfolioAuthorKey='',portfolioItems=[];
 const topBar=box('dfTopBar'),rail=box('dfRail'),bottomInfo=box('dfBottomInfo'),drawer=box('dfPortfolio');
 topBar.hidden=rail.hidden=bottomInfo.hidden=drawer.hidden=true;
 const exitBtn=action('退出 Esc',()=>exit(),'back');exitBtn.className='dfPill';
 const srcBadge=node('span','dfPill dfSrcBadge','沉浸连刷');
 const loopBtn=node('button','dfPill','⏭ 自动连播');loopBtn.type='button';
 loopBtn.onclick=()=>{
  setDeskLoop(!deskLoopMode);
  showHud(deskLoopMode?'↻ 单曲循环':'⏭ 播完自动连播');
 };
 function syncLoop(on){loopMode=!!on;loopBtn.textContent=loopMode?'↻ 单曲循环':'⏭ 自动连播'}
 const cleanBtn=node('button','dfPill','清屏 (I)');cleanBtn.type='button';
 cleanBtn.onclick=()=>toggleClean();
 topBar.append(exitBtn,srcBadge,box('dfTopRight',loopBtn,cleanBtn));

 const rAvatar=node('button','dfAvatarBtn','P');rAvatar.type='button';rAvatar.title='作者作品集 (A)';
 rAvatar.onclick=()=>togglePortfolio();
 function railItem(sym,lbl,cls,fn){
  const w=box('dfRailItem'),b=node('button','dfCircle '+cls,sym);b.type='button';b.onclick=fn;
  w.append(b,node('span','',lbl));return {w,b};
 }
 const rLike=railItem('♡','喜欢','dfLikeBtn',()=>{
  if(!currentItem||prefs.private)return;
  const liked=window.pgoRecs?.toggleLike?.(currentItem);
  syncMeta();showHud(liked?'♥ 已喜欢':'♡ 取消喜欢');
 });
 const rStar=railItem('☆','收藏','',()=>{if(currentItem)choose(currentItem)});
 const rNope=railItem('✕','不感兴趣','',()=>{
  if(!currentItem||prefs.private)return;
  window.pgoRecs?.dislike?.(currentItem);
  showHud('已减少类似推荐');
  pool.splice(idx,1);
  if(pool.length){if(idx>=pool.length)idx=0;playIndex(idx)}else exit();
 });
 const rDown=railItem('↓','下载','',()=>{if(currentItem)quickDownload(currentItem)});
 const navPill=box('dfNavPill');
 const prevBtn=node('button','','↑');prevBtn.type='button';prevBtn.title='上一部 (↑)';prevBtn.onclick=()=>step(-1);
 const nextBtn=node('button','','↓');nextBtn.type='button';nextBtn.title='下一部 (↓)';nextBtn.onclick=()=>step(1);
 navPill.append(prevBtn,nextBtn);
 rail.append(rAvatar,rLike.w,rStar.w,rNope.w,rDown.w,navPill);

 const bAuthor=node('button','dfAuthorLink','');bAuthor.type='button';bAuthor.onclick=()=>togglePortfolio();
 const bTitle=node('div','dfTitle','');
 const bMeta=node('div','dfMeta','');
 bottomInfo.append(bAuthor,bTitle,bMeta);

 const dHead=box('dfDrawerHead');
 const dTitle=node('b','','作者作品集'),dSub=node('small','','');
 const dClose=action('收起作品集',()=>setPortfolio(false),'close',true);
 dHead.append(box('dfDrawerTitles',dTitle,dSub),dClose);
 const dGrid=box('dfDrawerGrid');
 const dFootBtn=node('button','dfDrawerFootBtn','进入作者完整主页 ›');dFootBtn.type='button';
 dFootBtn.onclick=()=>{
  const who=currentItem&&owner(currentItem.raw);
  if(!who)return;
  if(!sites.belongs(currentItem))return notify('请先退出沉浸浏览并切回视频所属站点');
  exit();
  if(sites.get().capabilities.localRanking)return window.pgoDesktopFollows.works(who);
  openProfile(who.url||who.value,who.label==='频道'?'channels':'model');
 };
 drawer.append(dHead,dGrid,dFootBtn);
 $('#viewer').append(topBar,rail,bottomInfo,drawer);

 function buildPool(){
  const allowed=item=>item?.page&&sites.allowed(item.site||'ph');
  let items=[],label='当前列表';
  if(section==='queue'){label='播放队列';items=queue}
  else if(section==='recent'){label='观看历史';items=recent}
  else if(section==='favorites'){label='收藏夹';items=orderedFolderItems(folders[selected])}
  else{
   // Respect the rendered filters, author tab and local sort, including the appended pages.
   items=[...grid.children].map(tile=>tile._pgoItem).filter(item=>item&&sites.belongs(item));
   label=activeFilter?.value||$('#heading').textContent||label;
  }
  items=items.filter(allowed);
  if(allowed(currentItem)&&!items.some(it=>assetKey(it)===assetKey(currentItem))){
   if(!sites.belongs(currentItem)){label='正在播放';items=[]}
   items.unshift(currentItem);
  }
  return {label,items};
 }
 function syncMeta(){
  if(!active||!currentItem)return;
  const who=owner(currentItem.raw);
  const name=who?.value||'未知作者';
  srcBadge.textContent=sourceLabel+' · '+(idx+1)+' / '+pool.length;
  rAvatar.textContent=Array.from(name)[0]||'P';
  bAuthor.textContent='@'+name+' · 作品集 ›';
  bTitle.textContent=prefs.private?'视频 '+(idx+1):(currentItem.title||'视频');
  const tags=prefs.private?[]:names(currentItem.raw,'tags[]').slice(0,4).map(t=>'#'+t);
  bMeta.textContent=[...tags,currentItem.duration].filter(Boolean).join('  ·  ');
  const liked=!!window.pgoRecs?.isLiked?.(currentItem.page);
  rLike.b.textContent=liked?'♥':'♡';
  rLike.b.classList.toggle('on',liked);
  const starred=typeof isSaved==='function'&&isSaved(currentItem.page);
  rStar.b.textContent=starred?'★':'☆';
  rStar.b.classList.toggle('on',starred);
  rLike.w.hidden=rNope.w.hidden=!!prefs.private||!sites.belongs(currentItem);
  rDown.w.hidden=!canDownloadItem(currentItem);
  dFootBtn.hidden=!who||!sites.belongs(currentItem);
  if(portfolioOpen)loadPortfolioForCurrent();
 }
 function playIndex(n){
  if(!pool.length)return;
  idx=(n+pool.length)%pool.length;
  const it=pool[idx];
  if(!it?.page)return;
  openInput(it.page,{...it.raw,site:it.site||'ph'});
  syncMeta();
 }
 function step(delta){
  if(!active||pool.length<2)return;
  playIndex(idx+delta);
  showHud(delta>0?'↓ 下一部 ('+(idx+1)+'/'+pool.length+')':'↑ 上一部 ('+(idx+1)+'/'+pool.length+')');
 }
 function setPortfolio(on){
  portfolioOpen=!!on;
  drawer.hidden=!portfolioOpen;
  body.classList.toggle('dfPortfolioOpen',portfolioOpen);
  if(portfolioOpen)loadPortfolioForCurrent();
 }
 function togglePortfolio(){setPortfolio(!portfolioOpen)}
 function toggleClean(){
  const on=body.classList.toggle('dfClean');
  if(on)showHud('沉浸清屏 · 按任意键恢复');
 }
 let portfolioRequest=null;
 async function loadPortfolioForCurrent(){
  const who=currentItem&&owner(currentItem.raw);
  if(!who||!sites.belongs(currentItem)){
   portfolioRequest?.abort();portfolioAuthorKey='';portfolioItems=[];
   dTitle.textContent='作者作品集';dSub.textContent=who?'切回视频所属站点可查看作品':'暂无作者信息';dGrid.replaceChildren();return;
  }
  const key=personKey(who);
  dTitle.textContent=who.value+' 作品集';
  if(portfolioAuthorKey===key&&portfolioItems.length){renderPortfolioGrid();return}
  portfolioRequest?.abort();const ctrl=portfolioRequest=new AbortController(),live=sites.capture();
  portfolioAuthorKey=key;
  const localSame=pool.filter(it=>{
   const other=sites.belongs(it)&&owner(it.raw);
   return other&&personKey(other)===key;
  });
  portfolioItems=localSame;
  dSub.textContent='正在加载作者作品…';
  renderPortfolioGrid();
  try{
   const site=sites.get();
   const ref=site.capabilities.localRanking?who:who.url?profileRef(who.url):profileRef(site.profileUrl('model/'+encodeURIComponent(who.value.toLowerCase().replace(/\s+/g,'-'))));
   if(ref){
    const parsed=site.capabilities.localRanking?await site.publisherPage(ref,1,ctrl.signal):await getProfilePage(ref,1,ctrl.signal);
    if(!live()||ctrl.signal.aborted||portfolioAuthorKey!==key)return;
    if(parsed?.items?.length){
     portfolioItems=parsed.items.filter(item=>!hiddenByAdvancedFilter(item));
     dSub.textContent='已加载 '+portfolioItems.length+' 部 · 点击即切播';
     renderPortfolioGrid();
     return;
    }
   }
  }catch{}
  if(live()&&!ctrl.signal.aborted&&portfolioAuthorKey===key)dSub.textContent=portfolioItems.length?'当前列表同作者 '+portfolioItems.length+' 部':'点击下方进入作者完整主页';
 }
 function renderPortfolioGrid(){
  dGrid.replaceChildren(...portfolioItems.slice(0,40).map(it=>{
   const c=node('button','dfPortCard','');c.type='button';
   const cur=currentItem&&it.page===currentItem.page;
   if(cur)c.classList.add('current');
   const pic=box('dfPortPic');
   if(!prefs.private)mountCover(pic,it,true);
   if(cur)pic.append(node('span','dfPortNow','播放中'));
   c.append(pic,node('span','dfPortName',prefs.private?'视频':(it.title||'')));
   c.onclick=()=>{
    const found=pool.findIndex(x=>x.page===it.page);
    if(found>=0)playIndex(found);
    else{pool.splice(idx+1,0,it);playIndex(idx+1)}
   };
   return c;
  }));
 }
 function enterFromCurrent(){
  if(lastPage)closePage();
  const built=buildPool();
  if(!built.items.length){notify('当前列表暂无可播放视频');return}
  pool=built.items;sourceLabel=built.label;
  const startIdx=currentItem?pool.findIndex(x=>x.page===currentItem.page):-1;
  idx=startIdx>=0?startIdx:0;
  active=true;portfolioOpen=false;portfolioAuthorKey='';portfolioItems=[];
  if(mini)setMini(false);
  body.classList.add('deskFeedMode');body.classList.remove('dfClean','dfPortfolioOpen');
  topBar.hidden=rail.hidden=bottomInfo.hidden=false;drawer.hidden=true;
  if(!playing||!currentItem||currentItem.page!==pool[idx].page)playIndex(idx);
  else syncMeta();
  showHud('沉浸连刷 · 滚轮 / ↑↓ 切集');
 }
 function exit(){
  if(!active)return;
  portfolioRequest?.abort();portfolioRequest=null;pool=[];portfolioItems=[];dGrid.replaceChildren();
  active=false;portfolioOpen=false;
  body.classList.remove('deskFeedMode','dfClean','dfPortfolioOpen');
  topBar.hidden=rail.hidden=bottomInfo.hidden=drawer.hidden=true;
 }
 function handleEsc(){
  if(portfolioOpen){setPortfolio(false);return}
  exit();
 }
 $('#viewer').addEventListener('wheel',e=>{
  if(!active||e.target.closest('.dfPortfolio'))return;
  e.preventDefault();
  const now=Date.now();
  if(now-wheelAt<420||Math.abs(e.deltaY)<24)return;
  wheelAt=now;
  step(e.deltaY>0?1:-1);
 },{passive:false});
 $('#viewer').addEventListener('click',e=>{
  if(active&&body.classList.contains('dfClean')&&!e.target.closest('button'))body.classList.remove('dfClean');
 });
 new MutationObserver(()=>{
  const v=$('#stage video');
  if(v&&!v.dataset.dfBound){
   v.dataset.dfBound='1';
   v.addEventListener('ended',()=>{
    if(active){
     if(loopMode){v.currentTime=0;v.play().catch(()=>{})}
     else step(1);
     return;
    }
    if(deskLoopMode){v.currentTime=0;v.play().catch(()=>{})}
    else if(!$('#nextVideo').hidden){$('#nextVideo').click()}
    else{
     const relFirst=$('#related .card');
     if(relFirst)relFirst.click();
    }
   });
  }
 }).observe($('#stage'),{childList:true,subtree:true});
 return {enterFromCurrent,exit,step,togglePortfolio,toggleClean,handleEsc,syncMeta,syncLoop};
})();
})();
