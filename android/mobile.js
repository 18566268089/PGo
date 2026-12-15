(()=>{
const body=document.body, main=$('main'), header=$('header');
const click=id=>()=>$('#'+id).click();
function button(text,action,icon){
 const b=node('button','',text);b.type='button';b.onclick=action;
 if(icon)b.prepend($('#'+icon+' svg').cloneNode(true));
 return b;
}
function block(id,before){
 const box=node('div','', '');box.id=id;before.before(box);return box;
}
const dock=block('dock',main),top=block('mobileTop',header),tabs=block('mobileTabs',$('#feed')),
 shelf=block('shelf',$('#personal')), extra=block('suggestions',$('#catalogState'));
const brand=node('strong','','PGo'),logo=node('i','','▶');brand.prepend(logo);
const heading=node('strong','',''),back=button('‹',()=>window.mobileBack());
back.setAttribute('aria-label','返回');
const history=button('',click('recent'),'recent'),privacy=button('',click('privacy'),'probe'),
 settings=button('',click('settings'),'settings'),past=button('',click('pastSearch'),'recent');
privacy.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 3l18 18M9 5Q17 3 22 12l-3 4M15 19Q7 21 2 12l3-4M10 10a3 3 0 0 0 4 4"/></svg>';
[history,privacy,settings,past].forEach((b,i)=>b.setAttribute('aria-label',['观看历史','隐私模式','设置','搜索历史'][i]));
const vEntry=button('▶ 竖屏',()=>window.pgoVertical?.enter());vEntry.id='verticalEntry';
top.append(back,brand,heading,vEntry,history,past,privacy,settings);
const form=$('form'),submit=$('form button');
submit.classList.remove('primary');
submit.replaceChildren($('#discover svg').cloneNode(true));
submit.firstChild.innerHTML='<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>';
submit.setAttribute('aria-label','搜索或播放');
form.prepend(submit);
const link=button('',()=>{if(input.value.trim())form.requestSubmit();else input.focus()},'embed');link.setAttribute('aria-label','输入或打开链接');form.append(link);
form.addEventListener('submit',()=>input.blur());
const destinations=['discover','browse','following','mine'];
function panel(id){
 section=id;clear('discover');showList();window.scrollTo(0,0);
}
['首页','发现','关注','我的'].forEach((label,i)=>{
 const id=destinations[i];
 dock.append(button(label,i<2?click(id):()=>panel(id),['discover','browse','following','people'][i]));
});
const tabButtons=['推荐','为你推荐','热门','最新'].map((s,i)=>button(s,()=>{
 input.value='';load('',1,['featured','weekly','weekly','newest'][i],null,i===1);
}));
tabs.append(...tabButtons,button('',click('settings'),'settings'));
tabs.lastChild.setAttribute('aria-label','筛选偏好');
const categoryTabs=block('categoryTabs',$('#catalog'));
let category=0;
['分类','标签','作者与出演者'].forEach((s,i)=>categoryTabs.append(button(s,()=>$('#'+['cats','tags','people'][i]).click())));
for(const [i,id] of ['cats','tags','people'].entries()){
 $('#'+id).addEventListener('click',()=>{category=i;sync()});
}
$('#browse').addEventListener('click',()=>{category=0;sync()});
function title(parent,text,more,action){
 const h=node('h2','',text);if(more)h.append(button(more+' ›',action));parent.append(h);
}
function suggestions(){
 extra.replaceChildren();if(prefs.private)return;
 const items=homeCache?.all.filter(i=>!hiddenByPreference(i.raw))||[];
 const topics=[...new Set(items.flatMap(i=>names(i.raw,'tags[]')))].slice(0,6);
 const authors=new Map();
 for(const i of items){const f=owner(i.raw);if(f)authors.set(f.value,f)}
 if(topics.length){
  title(extra,'热门标签');
  const list=node('div','topics','');
  topics.forEach((s,i)=>list.append(button((i+1)+'   '+s,()=>selectFilter({kind:'tags[]',value:s,label:'标签'}))));
  extra.append(list);
 }
 if(authors.size){
  title(extra,'推荐作者');const list=node('div','authors','');
  for(const [name,f] of [...authors].slice(0,6)){
   const b=button(name,()=>selectFilter(f));b.prepend(node('b','',Array.from(name)[0]));list.append(b);
  }
  extra.append(list);
 }
}
function renderShelf(){
 shelf.replaceChildren();
 if(section==='following'){
  if(prefs.private||!following.length){
   shelf.append(node('p','',prefs.private?'隐私模式下已隐藏关注列表':'关注作者后，可以从这里查看作品。'),
    prefs.private?button('退出隐私模式',click('privacy')):button('查找作者',click('people')));return;
  }
  const updatesBtn=button('检查关注作者更新动态',()=>openFollowingUpdates());
  updatesBtn.className='primary followUpdatesBtn';
  shelf.append(updatesBtn);
  for(const f of following){
   const row=node('div','person',''),go=button(f.value,()=>{
    if(f.profile)loadProfile({...profileRef('https://www.pornhub.com/'+f.profile),...f},1,false);
    else selectFilter(f);
   });
   go.prepend(window.pgoCredits.avatar(f));
   row.append(go,button('取消关注',()=>{toggleFollow(f);renderShelf()}));shelf.append(row);
  }
  return;
 }
 const links=node('div','quick','');
 ['recent','queue','local','embed'].forEach((id,i)=>links.append(button(['观看历史','播放队列','本地视频','链接播放'][i],i===3?()=>{
  $('#discover').click();input.focus();
 }:click(id),id)));
 const downloads=button('下载管理',click('downloadCenter'),'downloadCenter');
 downloads.className='offlineEntry';
 shelf.append(links,downloads);title(shelf,'收藏夹','管理',click('favorites'));
 const strip=node('div','folderStrip','');
 folders.forEach((f,i)=>{
  const b=button(f.name,()=>{selected=i;$('#favorites').click()});
  const poster=node('div','poster',''),item=coverFor(f)||f.items[0];
  if(item&&!prefs.private)mountCover(poster,item);
  else poster.append($('#favorites svg').cloneNode(true));
  poster.append(node('span','',f.items.length+' 部'));b.prepend(poster);strip.append(b);
 });
 shelf.append(strip);title(shelf,'最近观看','全部历史',click('recent'));
 if(!prefs.private&&recent.length){
  const list=node('div','historyList','');list.append(...recent.slice(0,5).map(i=>card(i)));shelf.append(list);
 }else shelf.append(node('small','',prefs.private?'隐私模式下已隐藏历史':recording?'暂无观看记录':'观看历史已暂停，可在设置中开启。'));
}
// Shared navigation sets the section before updating the visible panels.
const oldHighlight=highlight;
highlight=id=>{oldHighlight(id);queueMicrotask(sync)};
function sync(){
 const watch=playing&&!mini,own=['mine','following'].includes(section),catalogOpen=!$('#library').hidden&&!watch;
 const home=['discover','forYou'].includes(section)&&!query&&!activeFilter;
 const personal=['queue','favorites','recent'].includes(section);
 body.classList.toggle('watching',watch);body.classList.toggle('docked',mini);
 body.classList.toggle('homeFeed',home);body.classList.toggle('catalogOpen',catalogOpen);
 dock.hidden=top.hidden=watch;header.hidden=watch||own||personal;
 tabs.hidden=watch||!home;shelf.hidden=watch||!own;
 if(!watch)$('#feed').hidden=own||personal||catalogOpen;
 if(watch&&currentItem)$('#starNow').textContent=folders.some(f=>contains(f,currentItem))?'★ 已收藏':'☆ 收藏';
 const index=section==='following'||section==='followingFeed'?2:personal||section==='mine'?3:catalogOpen||['browse','people'].includes(section)?1:0;
 [...dock.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
 brand.hidden=!home;heading.hidden=home;vEntry.hidden=!home;history.hidden=!home;privacy.hidden=!home;
 privacy.setAttribute('aria-pressed',String(prefs.private));
 settings.hidden=section!=='mine';past.hidden=header.hidden||home||prefs.private;
 back.hidden=home||own||catalogOpen;
 heading.textContent=({mine:'我的',following:'我的关注',followingFeed:'关注动态',queue:'播放队列',favorites:'收藏夹',recent:'观看历史'})[section]||
 (catalogOpen?'发现':section==='people'?'作者主页':query?'搜索结果':'分类');
 tabButtons[1].disabled=prefs.private;
 tabButtons.forEach((b,i)=>b.classList.toggle('chosen',i===(personalized?1:sort.value==='newest'?3:sort.value==='featured'?0:2)));
 if(!shelf.hidden)renderShelf();
 if(catalogOpen){
  [...categoryTabs.children].forEach((b,i)=>b.classList.toggle('chosen',i===category));
  $('#catalog').hidden=category!==1; suggestions();
 }
}
window.mobileBack=()=>{
 if(body.classList.contains('verticalMode')){window.pgoVertical?.exit();return true}
 if(window.pgoVertical?.inAuthorReturn?.()){window.pgoVertical.resumeFromAuthor();return true}
 if(playing&&!mini){$('#minimize').click();return true}
 if(section==='followingFeed'){panel('following');return true}
 if(['recent','queue','favorites'].includes(section)){panel('mine');return true}
 if(section!=='discover'||query||activeFilter||page>1){$('#discover').click();return true}
 if(mini){stopPlayback();return true}
 return false;
};
$('#preferences').append(button('播放自检',()=>{$('#preferences').close();probe()}),button('管理搜索历史',()=>{
 if(prefs.private)return notify('请先退出隐私模式');
 $('#preferences').close();savedDialog(false);
}));
$('#preferences').addEventListener('close',sync);
$('#privacy').addEventListener('click',sync);
$('#picker').addEventListener('close',sync);
const authorRow=block('creatorRow',$('#facets'));
const detailsToggle=button('⌄',()=>{
 const show=!body.classList.contains('moreInfo');
 body.classList.toggle('moreInfo',show);
 detailsToggle.textContent=show?'⌃':'⌄';
 detailsToggle.setAttribute('aria-expanded',String(show));
});
detailsToggle.id='showDetails';detailsToggle.setAttribute('aria-label','视频信息和标签');
$('#title').before(detailsToggle);
const copy=button('复制链接',async()=>{
 try{await navigator.clipboard.writeText(currentItem.page);notify('已复制链接')}
 catch{window.prompt('复制视频链接',currentItem.page)}
});
copy.id='copyLink';
$('#downloadVideo').textContent='↓ 下载';
const pauseDownload=button('暂停',()=>dlRequest('pause'));
pauseDownload.id='dlPause';pauseDownload.hidden=true;
$('#dlCancel').before(pauseDownload);
$('#dlFolder').textContent='下载设置';
$('#dlFolder').onclick=()=>{downloadDialog.close();$('#settings').click()};
$('#dlHelp').textContent='支持后台下载。暂停后能否续传取决于视频来源。';
$('#downloads #dlBox').previousElementSibling.textContent='仅下载有权保存的视频。隐私模式不会隐藏磁盘文件。';
$('#downloadPrefs small:last-child').textContent='新目录仅用于新任务。应用内文件会随卸载删除，选定目录中的文件会保留。';
$('#dlInstall').hidden=$('#dlTools').hidden=true;
$('#dlQuality').setAttribute('aria-label','下载清晰度上限');
$('#dlUrl').setAttribute('autocomplete','off');
$('#dlUrl').setAttribute('autocapitalize','off');
$('#dlUrl').setAttribute('spellcheck','false');
$('#save').after(copy);
$('#details').before($('#playerbar'));
$('#minimize').textContent='收起';$('#back').textContent='关闭';
$('#expand').textContent='展开';handle.onpointerdown=handle.onpointermove=handle.ondblclick=null;
handle.onclick=click('expand');
stage.addEventListener('click',()=>{if(mini)setMini(false)});
handle.setAttribute('role','button');handle.tabIndex=0;handle.title='展开播放';
handle.onkeydown=e=>{if(e.key==='Enter')setMini(false)};
const playIconSvg='<svg viewBox="0 0 24 24"><path d="M7 4.5L19.5 12L7 19.5Z" fill="currentColor" stroke="none"/></svg>';
const pauseIconSvg='<svg viewBox="0 0 24 24"><path d="M6.5 4.5H10.5V19.5H6.5ZM13.5 4.5H17.5V19.5H13.5Z" fill="currentColor" stroke="none"/></svg>';
const miniToggle=button('',click('toggle'));miniToggle.className='miniIconBtn';$('#miniNext').before(miniToggle);
function configurePlayer(){
 body.classList.remove('moreInfo');detailsToggle.textContent='⌄';detailsToggle.setAttribute('aria-expanded','false');
 const v=stage.querySelector('video');
 miniToggle.hidden=!v;copy.hidden=!currentItem;
 if(!v)return;
 const update=()=>{miniToggle.innerHTML=v.paused?playIconSvg:pauseIconSvg;miniToggle.setAttribute('aria-label',v.paused?'播放':'暂停')};
 v.onplay=v.onpause=update;update();
 let hold,rate,last=0,start;
 function reset(){
  clearTimeout(hold);
  if(rate!=null){v.playbackRate=rate;rate=null;$('#toast').hidden=true}
  start=null;
 }
 v.oncontextmenu=e=>e.preventDefault();
 v.onpointerdown=e=>{
  reset();if(mini||!e.isPrimary||e.offsetY>v.clientHeight-46)return;
  start=[e.clientX,e.clientY];v.setPointerCapture(e.pointerId);
  hold=setTimeout(()=>{rate=v.playbackRate;v.playbackRate=2;notify('2× 快进中')},450);
 };
 v.onpointermove=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>12)reset()};
 v.onpointerup=()=>{
  if(start&&rate==null){
   const now=Date.now();
   if(now-last<320){$('#toggle').click();last=0}else last=now;
  }else last=0;
  reset();
 };
 v.onpointercancel=v.onlostpointercapture=reset;
}
new MutationObserver(configurePlayer).observe(stage,{childList:true});
new MutationObserver(sync).observe(viewer,{attributes:true,attributeFilter:['class','hidden']});
const pull=node('div','','');pull.id='pullIndicator';
$('#mobileTop').after(pull);
let pullStart=null,pullDist=0,pullReady=false,pullResetTimer=0;
function clearPull(){
 pullStart=null;pullDist=0;pullReady=false;
 pull.style.height='0px';pull.classList.remove('ready','active');pull.textContent='';
}
main.addEventListener('touchstart',e=>{
 if(e.touches.length!==1||scrollY>2||$('#feed').hidden||(playing&&!mini)||document.querySelector('dialog[open]'))return;
 clearTimeout(pullResetTimer);
 pullStart=e.touches[0].clientY;pullDist=0;pullReady=false;
},{passive:true});
main.addEventListener('touchmove',e=>{
 if(pullStart===null||e.touches.length!==1)return;
 if(scrollY>2){clearPull();return}
 const dy=e.touches[0].clientY-pullStart;
 if(dy<=6){if(pullDist>0)clearPull();return}
 pullDist=Math.min(84,dy*0.45);
 const wasReady=pullReady;
 pullReady=pullDist>=50;
 if(pullReady&&!wasReady)navigator.vibrate?.(12);
 pull.style.height=Math.round(pullDist)+'px';
 pull.classList.add('active');
 pull.classList.toggle('ready',pullReady);
 pull.textContent=pullReady?'↑ 松手换一批':'↓ 下拉刷新';
},{passive:true});
main.addEventListener('touchend',()=>{
 if(pullStart===null)return;
 const trigger=pullReady;pullStart=null;
 if(trigger){
  pull.style.height='42px';pull.textContent='↻ 正在刷新…';
  $('#retry').click();
  pullResetTimer=setTimeout(clearPull,900);
 }else clearPull();
},{passive:true});
main.addEventListener('touchcancel',clearPull,{passive:true});

// --- Android Vertical Immersive Mode (TikTok-style swipe up/down, swipe right -> creator, swipe left -> back) ---
window.pgoVertical=(()=>{
 let active=false,vList=[],vIndex=0,vBusy=false,authorReturn=null;
 const topBar=node('div','vTopBar',''),rail=node('div','vRail',''),info=node('div','vInfo','');
 const exitBtn=button('‹ 退出',()=>exit());
 const tabRec=button('为你推荐',()=>switchSource(true)),tabHot=button('热门',()=>switchSource(false));
 topBar.append(exitBtn,tabRec,tabHot);
 const vAuthorAvatar=node('button','vAvatarBtn',''),vLike=node('button','vActionBtn',''),vStar=node('button','vActionBtn',''),vNope=node('button','vActionBtn',''),vDown=node('button','vActionBtn','');
 const vAuthorName=node('button','vAuthorName',''),vTitle=node('div','vTitle',''),vTags=node('div','vTags',''),vHint=node('small','vHint','↑↓ 滑动切换视频  ·  → 右滑查看作者作品');
 rail.append(vAuthorAvatar,vLike,vStar,vNope,vDown);
 info.append(vAuthorName,vTitle,vTags,vHint);
 topBar.hidden=rail.hidden=info.hidden=true;
 $('#viewer').append(topBar,rail,info);

 const returnBar=button('← 左滑或点击返回竖屏播放',()=>resumeFromAuthor());
 returnBar.id='verticalReturnBar';returnBar.hidden=true;
 $('#profile').before(returnBar);

 let usePersonal=true;
 function syncTabs(){
  tabRec.classList.toggle('on',usePersonal);tabHot.classList.toggle('on',!usePersonal);
 }
 async function switchSource(personal){
  if(prefs.private&&personal){notify('隐私模式下不可用为你推荐');return}
  usePersonal=personal;syncTabs();
  vList=[];vIndex=0;await fetchMore(true);
 }
 function cur(){return vList[vIndex]}
 function paintMeta(){
  const it=cur();if(!it)return;
  const creator=owner(it.raw||{});
  const cName=creator?.value||'未知作者';
  vAuthorAvatar.replaceChildren(node('b','',Array.from(cName)[0]||'P'),node('span','',following.some(x=>creator&&personKey(x)===personKey(creator))?'✓':'＋'));
  vAuthorAvatar.onclick=()=>{if(creator)openAuthor()};
  vAuthorName.textContent='@'+cName+'  ›';
  vAuthorName.onclick=()=>openAuthor();
  vTitle.textContent=prefs.private?'视频标题已隐藏':(it.title||'');
  const likedNow=!!window.pgoRecs?.isLiked?.(it.page);
  const starred=folders.some(f=>contains(f,it));
  vLike.className='vActionBtn'+(likedNow?' liked':'');
  vLike.replaceChildren(node('i','',likedNow?'♥':'♡'),node('span','',likedNow?'已喜欢':'喜欢'));
  vLike.onclick=()=>toggleCurrentLike(false);
  vStar.className='vActionBtn'+(starred?' on':'');
  vStar.replaceChildren(node('i','',starred?'★':'☆'),node('span','',starred?'已收藏':'收藏'));
  vStar.onclick=()=>{choose(it);setTimeout(paintMeta,300)};
  vNope.className='vActionBtn nope';
  vNope.replaceChildren(node('i','','✕'),node('span','','不感兴趣'));
  vNope.onclick=()=>{
   if(!prefs.private&&window.pgoRecs){
    const raw=it.raw||{};
    const keys=['tags[]','categories[]'].flatMap(k=>names(raw,k).slice(0,8).map(v=>k+canonical(v)));
    const curMuted=window.pgoRecs.snapshot();
    window.pgoRecs.restore([{page:it.page,keys},...curMuted.filter(m=>m.page!==it.page)].slice(0,200));
    persist();notify('已标记不感兴趣');
   }
   vList.splice(vIndex,1);
   if(vIndex>=vList.length)vIndex=Math.max(0,vList.length-1);
   if(vList.length)playCurrent();else fetchMore(true);
  };
  vDown.replaceChildren(node('i','','↓'),node('span','','下载'));
  vDown.onclick=()=>{$('#dlUrl').value=it.page;showDownloads()};
  vTags.replaceChildren(...names(it.raw||{},'tags[]').slice(0,3).map(tg=>node('span','vTag','#'+tg)));
 }
 function toggleCurrentLike(forceOn){
  const it=cur();if(!it||!window.pgoRecs?.toggleLike)return;
  if(forceOn&&window.pgoRecs.isLiked(it.page)){paintMeta();return}
  const on=window.pgoRecs.toggleLike(it);
  navigator.vibrate?.(12);
  paintMeta();notify(on?'♥ 已喜欢':'已取消喜欢');
 }
 async function fetchMore(playFirst=false){
  if(vBusy)return;vBusy=true;
  try{
   if(window.pgoRecs){
    const res=await window.pgoRecs.batch({order:usePersonal?'weekly':'weekly',n:1+Math.floor(vList.length/24),personal:usePersonal&&!prefs.private,q:'',action:'next',signal:new AbortController().signal,trace:[]});
    const seen=new Set(vList.map(x=>x.page));
    const added=res.all.filter(x=>!seen.has(x.page));
    vList.push(...added);
   }
  }catch{if(!vList.length)notify('加载竖屏视频失败，请重试')}
  finally{vBusy=false}
  if(playFirst&&vList.length)playCurrent();
 }
 function playCurrent(){
  const it=cur();if(!it)return;
  openInput(it.page,it.raw);
  body.classList.add('verticalMode');
  topBar.hidden=rail.hidden=info.hidden=false;
  paintMeta();
  window.pgoVideo?.layout?.();
  if(vIndex+3>=vList.length)fetchMore(false);
  const next=vList[vIndex+1];
  if(next&&!prefs.private)try{window.pgoVideo?.warm?.(videoKey(next.page))}catch{}
 }
 function enter(seedItems,startIdx=0){
  authorReturn=null;returnBar.hidden=true;
  active=true;usePersonal=!prefs.private;syncTabs();
  if(Array.isArray(seedItems)&&seedItems.length){
   vList=[...seedItems];vIndex=Math.max(0,Math.min(startIdx,vList.length-1));
   playCurrent();
  }else{
   const pool=(homeCache?.all||listCache?.all||[]).filter(i=>!hiddenByPreference(i.raw));
   if(pool.length){vList=[...pool];vIndex=0;playCurrent()}
   else{body.classList.add('verticalMode');topBar.hidden=rail.hidden=info.hidden=false;fetchMore(true)}
  }
 }
 function openItem(item){
  const pool=(homeCache?.all||listCache?.all||[]).filter(i=>!hiddenByPreference(i.raw));
  const idx=pool.findIndex(x=>x.page===item.page);
  if(idx>=0)enter(pool,idx);else enter([item,...pool],0);
 }
 function exit(){
  active=false;authorReturn=null;returnBar.hidden=true;
  body.classList.remove('verticalMode');
  topBar.hidden=rail.hidden=info.hidden=true;
  stopPlayback();
 }
 function openAuthor(){
  const it=cur();if(!it)return;
  const creator=owner(it.raw||{});
  if(!creator){notify('当前视频未返回作者信息');return}
  authorReturn={list:[...vList],index:vIndex};
  active=false;
  body.classList.remove('verticalMode');
  topBar.hidden=rail.hidden=info.hidden=true;
  stopPlayback();
  returnBar.hidden=false;
  if(creator.url&&profileRef(creator.url))openProfile(creator.url);
  else openProfile(creator.value,creator.label==='频道'?'channels':'model');
 }
 function resumeFromAuthor(){
  if(!authorReturn)return;
  const saved=authorReturn;authorReturn=null;returnBar.hidden=true;
  active=true;vList=saved.list;vIndex=saved.index;
  playCurrent();
 }
 function swipe(dir){
  if(!active)return;
  if(dir==='next'){
   if(vIndex+1<vList.length){vIndex++;playCurrent()}
   else{notify('正在加载更多…');fetchMore(true)}
  }else if(dir==='prev'){
   if(vIndex>0){vIndex--;playCurrent()}
   else notify('已经是第一部了');
  }else if(dir==='author'){
   openAuthor();
  }
 }
 // Web-layer swipe handling (for bottom/rail touches in vertical mode, and swipe-left on author profile to return)
 let sx=0,sy=0,st=0;
 document.addEventListener('touchstart',e=>{
  if(e.touches.length!==1)return;
  sx=e.touches[0].clientX;sy=e.touches[0].clientY;st=Date.now();
 },{passive:true});
 document.addEventListener('touchend',e=>{
  if(!st||!e.changedTouches.length)return;
  const dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy,dt=Date.now()-st;st=0;
  if(dt>700)return;
  if(active&&!document.querySelector('dialog[open]')){
   if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>58)swipe(dy<0?'next':'prev');
   else if(Math.abs(dx)>Math.abs(dy)&&dx>65)swipe('author');
  }else if(authorReturn&&!$('#feed').hidden&&Math.abs(dx)>Math.abs(dy)&&dx<-65){
   resumeFromAuthor();
  }
 },{passive:true});
 return {enter,openItem,exit,swipe,doubleLike:()=>toggleCurrentLike(true),resumeFromAuthor,inAuthorReturn:()=>!!authorReturn};
})();
})();
