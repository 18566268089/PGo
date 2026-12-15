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
 "filter": "M3 5H21L14 13V19L10 21V13Z"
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
$('nav .version').replaceChildren(node('b','','本地用户'),node('span','','Windows  ·  0.18.3'));
const search=$('header form');search.prepend(icon('search'));input.placeholder='搜索视频、作者或粘贴链接';
const keyHint=node('kbd','','Ctrl + K');search.append(keyHint);
for(const [id,k] of [['pastSearch','history'],['retry','refresh'],['minimize','mini'],['playerReport','info'],['back','back'],['cinema','wide']]){
 const b=$('#'+id);b.title=b.textContent;b.setAttribute('aria-label',b.title);b.classList.add('iconOnly');
 const mark=icon(k);b.prepend(mark);
 if(id==='cinema')new MutationObserver(()=>{if(!b.contains(mark)){b.title=b.textContent;b.prepend(mark)}}).observe(b,{childList:true});
}
$('#downloadVideo').replaceChildren(icon('down'),'下载');
$('header a').replaceChildren(icon('external'),'官网');
const topBack=action('返回',()=>{if(dl.open||settings.open)closePage();else if(playing&&!mini)$('#back').click();else $('#discover').click()},'back',true);
header.prepend(topBack);
function showShortcuts(){
 window.pgoDialog?.ask({
  title:'快捷键速查',
  message:'Ctrl + K：聚焦搜索框\nF5 / Ctrl + R：刷新或换一批\nSpace：播放 / 暂停（内置播放器）\n← / →：快退 / 快进 10 秒\nT：切换影院模式　·　M：迷你播放器\nEsc：关闭设置、下载页或退出影院\n?：打开本快捷键说明',
  confirmText:'知道了',cancelText:''
 });
}
const helpBtn=action('快捷键说明 (?)',showShortcuts,'info',true);helpBtn.id='shortcutHelp';
$('#pastSearch').before(helpBtn);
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
 if(b&&!['downloadCenter','settings','fold','following'].includes(b.id))closePage();
},true);
search.addEventListener('submit',closePage,true);$('#reset').addEventListener('click',closePage,true);
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog:modal'))return;
 if(e.ctrlKey&&e.code==='KeyK'){e.preventDefault();input.focus();input.select()}
 if((e.key==='F5'||(e.ctrlKey&&e.code==='KeyR'))&&!e.target.closest('input,textarea,select,[contenteditable]')&&!lastPage&&!$('#feed').hidden&&(!playing||mini)){
  e.preventDefault();$('#retry').click();
 }
 if(e.key==='?'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target.closest('input,textarea,select,[contenteditable]')){e.preventDefault();showShortcuts()}
 if(e.key==='Escape'&&lastPage){e.preventDefault();closePage()}
},true);
new MutationObserver(()=>$('#retry').classList.toggle('spinning',!$('#loading').hidden)).observe($('#loading'),{attributes:true,attributeFilter:['hidden']});
const hero=box('spotlight'),art=box('heroArt'),heading=node('h1','',''),byline=node('div','byline',''),dots=box('heroDots');
hero.hidden=true;
let picks=[],picked;
const watch=action('立即播放',()=>openInput(picked.page,picked.raw),'play');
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
for(const [key,label] of [['featured','精选'],['weekly','本周热门'],['newest','最新发布']]){
 const b=action(label,()=>{sort.value=key;sort.onchange()});b.dataset.key=key;sorts.append(b);
}
function syncSort(){
 const home=!query&&!activeFilter;
 sorts.hidden=!home||personalized;
 for(const b of sorts.children)b.setAttribute('aria-pressed',String(b.dataset.key===sort.value));
}
function renderHome(items){
 if(!items.length&&!activeFilter?.profile)banner.replaceChildren();
 picks=items.slice(0,4);syncSort();
 hero.hidden=!picks.length||page!==1||personalized||!!query||!!activeFilter;
 if(!hero.hidden){selectPick(0);$('#heading').textContent='首页推荐'}
 else{art.replaceChildren();picked=null}
}
new MutationObserver(syncSort).observe($('#heading'),{childList:true});
const banner=box('authorBanner');
$('#profile').before(banner);$('#followPerson').before($('#profileLink'));
function profile(f){
 for(const b of $('#profileActions').children)b.setAttribute('aria-pressed',String(b.id===(f.tab==='uploads'?'profileUploads':'profileVideos')));
 const image=box('bannerImage');banner.replaceChildren(image);
 const first=profileItems.find(it=>it.thumb);
 if(first&&!prefs.private)mountCover(image,first,true);
}
const titleBox=box('watchTitle',$('#title'),$('#meta'));
$('#playerbar').prepend(titleBox);
const authorLine=box('authorLine'),desc=node('p','description','');
$('#details').before(authorLine);$('#details').prepend(node('h3','','视频简介'),desc);
function creator(v){
 const who=owner(v);authorLine.replaceChildren();
 desc.textContent=typeof v.description==='string'?v.description.slice(0,800):'';
 credit(who);
}
function credit(who){
 authorLine.replaceChildren();if(!who)return;
 const author=who.url&&profileRef(who.url)||who;
 const name=action(who.value,()=>openProfile(who.url||who.value,who.label==='频道'?'channels':'model'));
 const follow=action('',()=>{toggleFollow(author);sync()});
 function sync(){follow.textContent=following.some(x=>personKey(x)===personKey(author))?'取消关注':'＋ 关注'}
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
const about=box('group',node('h3','','关于 PGo'),$('#hostInfo'),node('p','','非官方客户端 · 仅限达到当地法定年龄的用户使用。'),action('运行播放自检',()=>$('#probe').click(),'speed'));
const speedDefault=$('#speed').cloneNode(true);speedDefault.id='speedDefault';speedDefault.onchange=()=>{prefs.rate=speedDefault.value;savePrefs()};
const speedLabel=node('label','','内置播放器默认倍速');speedLabel.append(speedDefault);
const playback=box('group',node('h3','','播放'),speedLabel,node('small','','在线嵌入视频的倍速和清晰度由网页播放器控制。'));
mode.append($('#recV2Prefs'));
look.append($('#compactPref').parentElement,$('#colsPref').parentElement,$('#infinitePref').parentElement,$('#previewModePref').parentElement,$('#motionPref').parentElement,foldLabel,$('#resetLook'));
const panes=[look,mode,playback,$('#downloadPrefs'),privacy,dataSec,sys,about];
const prefNav=box('prefNav'),prefContent=box('prefContent'),prefHeading=node('h2','','');
prefContent.append(prefHeading,...panes);settings.append(box('prefLayout',prefNav,prefContent));
prefTop.insertBefore($('#prefState'),$('#closePrefs'));
const labels=['外观与布局','推荐偏好','播放','下载','隐私与历史','数据与安全','系统与窗口','关于 PGo'];
function switchPrefs(index){
 panes.forEach((el,i)=>{el.hidden=i!==index;prefNav.children[i].setAttribute('aria-pressed',String(index===i))});
 prefHeading.textContent=labels[index];if(index===3)folderRequest('location');
}
labels.forEach((label,i)=>prefNav.append(action(label,()=>switchPrefs(i),['photo','compass','play','down','eye','shield','monitor','info'][i])));
function openSettings(i){
 applyPrefs();$('#prefState').textContent=$('#disk').textContent||'更改后自动保存';
 showPage(settings);switchPrefs(i);
}
$('#settings').onclick=()=>openSettings(0);
$('#closePrefs').onclick=$('#dlClose').onclick=closePage;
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
$('#dlBox').previousElementSibling.id='newTaskEnd';
const formPanel=wrap('newTask','#enginePanel + h3','#newTaskEnd');
const waitTitle=$('#waitingTitle').parentElement,finishedTitle=$('#dlFolder').parentElement;
const tasks=box('taskList',$('#dlBox'),waitTitle,$('#waitingList'));
const failed=$('#failedList'),complete=$('#dlFiles'),dlTabs=box('dlTabs');
const free=node('small','',''),folderBar=box('folderBar',icon('folder'),box('folderPath',node('b','','保存位置'),$('#dlPath')),free,action('下载设置',()=>openSettings(3),'set'));
dlHeader.insertBefore($('#dlFolder'),$('#dlClose'));
finishedTitle.remove();
const create=action('新建下载',()=>{formPanel.hidden=!formPanel.hidden;if(!formPanel.hidden)$('#dlUrl').focus()},'plus');
create.className='primary';dlHeader.insertBefore(create,$('#dlClose'));
dl.append(formPanel,dlTabs,tasks,complete,failed,folderBar,enginePanel);
const dlPanels=[tasks,complete,failed],dlNames=['下载中','已完成','失败'];
function switchDL(idx){
 dlPanels.forEach((p,i)=>{p.hidden=i!==idx;dlTabs.children[i].setAttribute('aria-pressed',String(idx===i))});
}
dlNames.forEach((v,i)=>dlTabs.append(action(v,()=>switchDL(i))));
const pause=action('全部暂停',()=>dlRequest('pause'),'pause');
dlTabs.append(pause);
const taskInfo=box('taskInfo',$('#dlActive'),$('#dlMessage'),$('#dlBar'));
const taskImage=box('taskImage');
dlTabs.before($('#dlError'));
$('#dlBox').append(taskImage,taskInfo,$('#dlCancel'));
const toolsToggle=action('下载引擎',()=>enginePanel.hidden=!enginePanel.hidden,'set');
folderBar.append(toolsToggle);
let fromPlayer=false;
$('#downloadVideo').onclick=()=>{fromPlayer=true;return showDownloads()};
function openDownloads(){
 formPanel.hidden=!fromPlayer;fromPlayer=false;enginePanel.hidden=true;
 switchDL(0);showPage(dl);
}
function job(r,j,i){
 r.prepend(node('small','jobIndex',String(i+1).padStart(2,'0')));
 const pic=box('jobPic');paintJob(pic,j);r.append(pic);
}
const known=new Map();
function paintJob(el,j){
 const item=known.get(j?.id);
 if(item&&!prefs.private){el.replaceChildren();mountCover(el,item,true)}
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
 if(!data.engine)enginePanel.hidden=false;
 free.textContent=data.total>0?'可用 '+(data.free/1073741824).toFixed(1)+' GB / '+(data.total/1073741824).toFixed(1)+' GB':'';
}
function added(){formPanel.hidden=true;switchDL(0);
}
function rememberJob(id,item){
 if(!item||prefs.private)return;
 known.set(id,{thumb:item.thumb,raw:item.raw,covers:item.covers});
 if(known.size>101)known.delete(known.keys().next().value);
}
window.desktopUI={home:renderHome,profile,creator,credit,prefs:renderPrefs,swatch,job,downloads,added,openDownloads,rememberJob};
syncSort();
})();