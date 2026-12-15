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

// --- Android Vertical Immersive Mode (shares main recommendation/feed stream + native floating rail) ---
window.pgoVertical=(()=>{
 let active=false,vList=[],vIndex=0,vBusy=false,authorReturn=null,authorFetching=false;
 let vOrder='weekly',vPersonal=false,vQuery='',vFilter=null,vPage=1;
 const topBar=node('div','vTopBar',''),info=node('div','vInfo','');
 const exitBtn=button('‹ 退出',()=>exit());
 const vTabs=[['推荐','featured',false],['为你推荐','weekly',true],['热门','weekly',false],['最新','newest',false]].map(([lbl,ord,pers])=>{
  const b=button(lbl,()=>switchSource(ord,pers));b.dataset.ord=ord;b.dataset.pers=pers?'1':'0';return b;
 });
 topBar.append(exitBtn,...vTabs);
 const vAuthorName=node('button','vAuthorName',''),vTitle=node('div','vTitle',''),vTags=node('div','vTags',''),vHint=node('small','vHint','↑↓ 切视频 · ← 左滑作者主页 · 双击喜欢');
 info.append(vAuthorName,vTitle,vTags,vHint);
 topBar.hidden=info.hidden=true;
 $('#viewer').append(topBar,info);

 const returnBar=button('→ 右滑或点击返回竖屏播放',()=>resumeFromAuthor());
 returnBar.id='verticalReturnBar';returnBar.hidden=true;
 $('#profile').before(returnBar);

 function syncTabs(){
  for(const b of vTabs){
   const isPers=b.dataset.pers==='1';
   b.disabled=isPers&&prefs.private;
   b.classList.toggle('on',!vQuery&&!vFilter&&(isPers?vPersonal:(!vPersonal&&b.dataset.ord===vOrder)));
  }
 }
 async function switchSource(ord,pers){
  if(prefs.private&&pers){notify('隐私模式下不可用为你推荐');return}
  vOrder=ord;vPersonal=pers;vQuery='';vFilter=null;vPage=1;
  sort.value=ord;personalized=pers;syncTabs();
  vList=[];vIndex=0;await fetchMore(true);
 }
 function cur(){return vList[vIndex]}
 function activeItem(){
  const it=cur();if(!it)return null;
  return currentItem?.page===it.page?currentItem:it;
 }
 function paintMeta(){
  const it=activeItem();if(!it)return;
  const raw=it.raw||{};
  const creator=owner(raw);
  const cName=creator?.value||'正在获取作者…';
  const authorLine='@'+cName+(creator?'  ›':'');
  const titleText=prefs.private?'视频标题已隐藏':(it.title||'');
  const tagList=names(raw,'tags[]').slice(0,3);
  vAuthorName.textContent=authorLine;
  vAuthorName.onclick=()=>openAuthor();
  vTitle.textContent=titleText;
  vTags.replaceChildren(...tagList.map(tg=>node('span','vTag','#'+tg)));
  const likedNow=!!window.pgoRecs?.isLiked?.(it.page);
  const starred=folders.some(f=>contains(f,it));
  window.pgoVideo?.vmeta?.({
   author:creator?Array.from(creator.value)[0]:'?',
   authorLine,title:titleText,tags:tagList.map(tg=>'#'+tg).join('  '),
   liked:likedNow,starred,private:!!prefs.private
  });
 }
 function onMetaUpdated(updated){
  if(!active||!updated?.page)return;
  const it=cur();
  if(it&&it.page===updated.page){
   vList[vIndex]=updated;
   paintMeta();
  }
 }
 function toggleCurrentLike(forceOn){
  const it=activeItem();if(!it||!window.pgoRecs?.toggleLike)return;
  if(forceOn&&window.pgoRecs.isLiked(it.page)){paintMeta();return}
  const on=window.pgoRecs.toggleLike(it);
  navigator.vibrate?.(12);
  paintMeta();notify(on?'♥ 已喜欢':'已取消喜欢');
 }
 function markNotInterested(){
  const it=activeItem();if(!it)return;
  if(!prefs.private&&window.pgoRecs){
   const raw=it.raw||{};
   const keys=['tags[]','categories[]'].flatMap(k=>names(raw,k).slice(0,8).map(v=>k+canonical(v)));
   const curMuted=window.pgoRecs.snapshot();
   window.pgoRecs.restore([{page:it.page,keys},...curMuted.filter(m=>m.page!==it.page)].slice(0,200));
   if(homeCache)homeCache.all=homeCache.all.filter(x=>x.page!==it.page);
   persist();notify('已标记不感兴趣');
  }
  vList.splice(vIndex,1);
  if(vIndex>=vList.length)vIndex=Math.max(0,vList.length-1);
  if(vList.length)playCurrent();else fetchMore(true);
 }
 function action(act){
  const it=activeItem();if(!it)return;
  if(act==='author')openAuthor();
  else if(act==='like')toggleCurrentLike(false);
  else if(act==='star'){choose(it);const d=$('#picker');if(d)d.addEventListener('close',paintMeta,{once:true})}
  else if(act==='nope')markNotInterested();
  else if(act==='download'){$('#dlUrl').value=it.page;showDownloads()}
 }
 async function fetchMore(playFirst=false){
  if(vBusy)return;vBusy=true;
  try{
   const seen=new Set(vList.map(x=>x.page));
   let added=[];
   const requestQ=!vQuery&&!vFilter&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:vQuery;
   if(!vQuery&&!vFilter&&window.pgoRecs){
    const res=await window.pgoRecs.batch({order:vOrder,n:vPage,personal:vPersonal&&!prefs.private,q:requestQ,period:advFilter.time,action:vPage===1?'open':'next',previous:vList.length?{all:vList}:null,signal:new AbortController().signal,trace:[]});
    added=res.all.filter(x=>!seen.has(x.page)&&!hiddenByPreference(x.raw)&&!hiddenByAdvancedFilter(x));
    if(added.length){
     if(homeCache&&homeCache.order===vOrder&&homeCache.personal===(vPersonal&&!prefs.private)){
      const hSeen=new Set(homeCache.all.map(x=>x.page));
      homeCache.all.push(...added.filter(x=>!hSeen.has(x.page)));
     }
    }
   }else if(vFilter?.profile){
    const res=await getProfilePage(vFilter,vPage,new AbortController().signal,[]);
    added=res.items.filter(x=>!seen.has(x.page));
   }else{
    const args={q:requestQ,page:vPage,sort:vOrder,...(advFilter.time?{period:advFilter.time}:{}),...(vFilter?.kind?{kind:vFilter.kind,value:vFilter.value}:{})};
    const data=await readList(args,new AbortController().signal,[]);
    let items=normalize(data);
    if(vFilter)items=items.filter(x=>matches(x.raw,vFilter));
    added=items.filter(x=>!seen.has(x.page)&&!hiddenByAdvancedFilter(x));
   }
   if(added.length){vList.push(...added);vPage++}
  }catch{if(!vList.length)notify('加载视频失败，请重试')}
  finally{vBusy=false}
  if(playFirst&&vList.length)playCurrent();
  else if(active)preloadNext();
 }
 function preloadNext(){
  if(!active||prefs.private)return;
  const ids=vList.slice(vIndex+1,vIndex+4).map(x=>videoKey(x.page)).filter(Boolean);
  if(ids.length)try{window.pgoVideo?.preload?.(ids)}catch{}
 }
 function playCurrent(){
  const it=cur();if(!it)return;
  openInput(it.page,it.raw);
  body.classList.add('verticalMode');
  topBar.hidden=info.hidden=false;
  paintMeta();
  window.pgoVideo?.layout?.();
  if(vIndex+3>=vList.length)fetchMore(false);
  preloadNext();
 }
 function currentFeedPool(){
  if(activeFilter?.profile&&profileItems.length)return [...profileItems];
  const src=homeCache?.all||listCache?.all||[];
  return src.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
 }
 function enter(seedItems,startIdx=0){
  authorReturn=null;returnBar.hidden=true;
  active=true;
  vOrder=sort.value||'weekly';vPersonal=!!personalized&&!prefs.private;
  vQuery=query||'';vFilter=activeFilter||null;vPage=Math.max(1,page)+1;
  syncTabs();
  if(Array.isArray(seedItems)&&seedItems.length){
   vList=[...seedItems];vIndex=Math.max(0,Math.min(startIdx,vList.length-1));
   playCurrent();
  }else{
   const pool=currentFeedPool();
   if(pool.length){vList=pool;vIndex=0;playCurrent()}
   else{vPage=1;body.classList.add('verticalMode');topBar.hidden=info.hidden=false;fetchMore(true)}
  }
 }
 function openItem(item){
  const pool=currentFeedPool();
  const idx=pool.findIndex(x=>x.page===item.page);
  if(idx>=0)enter(pool,idx);else enter([item,...pool],0);
 }
 function exit(){
  active=false;authorReturn=null;returnBar.hidden=true;
  body.classList.remove('verticalMode');
  topBar.hidden=info.hidden=true;
  stopPlayback();
  if(homeCache)refreshHome();
 }
 async function openAuthor(){
  const it=activeItem();if(!it||authorFetching)return;
  let creator=owner(it.raw||{});
  if(!creator&&window.pgoCredits){
   authorFetching=true;notify('正在读取作者主页…');
   try{
    const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),8000);
    const res=await platform.feed(new URLSearchParams({kind:'creatorPage',value:videoKey(it.page)}),ctrl.signal);
    clearTimeout(tm);
    if(res?.html)creator=window.pgoCredits.parse(res.html,it.page);
    if(creator){
     it.raw={...(it.raw||{}),uploader:window.pgoCredits.pack(creator)};
     vList[vIndex]=it;
    }
   }catch{}
   finally{authorFetching=false}
  }
  if(!creator){notify('该视频未提供公开作者主页');return}
  authorReturn={list:[...vList],index:vIndex,order:vOrder,personal:vPersonal,query:vQuery,filter:vFilter,page:vPage};
  active=false;
  body.classList.remove('verticalMode');
  topBar.hidden=info.hidden=true;
  stopPlayback();
  returnBar.hidden=false;
  if(creator.url&&profileRef(creator.url))openProfile(creator.url);
  else openProfile(creator.value,creator.label==='频道'?'channels':'model');
 }
 function resumeFromAuthor(){
  if(!authorReturn)return;
  const saved=authorReturn;authorReturn=null;returnBar.hidden=true;
  active=true;vList=saved.list;vIndex=saved.index;
  vOrder=saved.order;vPersonal=saved.personal;vQuery=saved.query;vFilter=saved.filter;vPage=saved.page;
  syncTabs();playCurrent();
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
   else if(Math.abs(dx)>Math.abs(dy)&&dx<-65)swipe('author');
  }else if(authorReturn&&!$('#feed').hidden&&Math.abs(dx)>Math.abs(dy)&&dx>65){
   resumeFromAuthor();
  }
 },{passive:true});
 return {enter,openItem,exit,swipe,action,onMetaUpdated,doubleLike:()=>toggleCurrentLike(true),resumeFromAuthor,inAuthorReturn:()=>!!authorReturn};
})();
})();
