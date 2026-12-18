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
const vertIconSvg='<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 9.2 15 12l-4.5 2.8Z" fill="currentColor" stroke="none"/></svg>';
const vEntry=button('',()=>window.pgoVertical?.enterFromCurrent?.());
vEntry.id='verticalEntry';vEntry.setAttribute('aria-label','竖屏播放');vEntry.innerHTML=vertIconSvg;
const catCount=node('span','catCountBadge','');catCount.id='catCountBadge';catCount.hidden=true;
const catSearchBtn=button('',()=>{
 const open=body.classList.toggle('catSearchOpen');
 sync();
 if(open)setTimeout(()=>input.focus(),40);
 else input.blur();
});
new MutationObserver(()=>{if(body.classList.contains('catFeed')){const cnt=listCache?.all?.length||grid.children.length;catCount.hidden=!(cnt>0);if(cnt>0)catCount.textContent=String(cnt)}}).observe(grid,{childList:true});
catSearchBtn.id='catSearchBtn';catSearchBtn.hidden=true;catSearchBtn.setAttribute('aria-label','搜索');
catSearchBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
let followSearchOpen=false,followQuery='',followRole='all';
const followSearchBtn=button('',()=>{
 followSearchOpen=!followSearchOpen;
 if(!followSearchOpen)followQuery='';
 followSearchBtn.classList.toggle('on',followSearchOpen);
 renderShelf();
 if(followSearchOpen)setTimeout(()=>$('#followFilterInput')?.focus(),40);
});
followSearchBtn.id='followSearchBtn';followSearchBtn.hidden=true;followSearchBtn.setAttribute('aria-label','筛选已关注作者');
followSearchBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
const followAddBtn=button('',()=>{$('#people').click()});
followAddBtn.id='followAddBtn';followAddBtn.hidden=true;followAddBtn.setAttribute('aria-label','搜索发现新作者');
followAddBtn.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
top.append(back,brand,heading,catCount,vEntry,catSearchBtn,followSearchBtn,followAddBtn,history,past,privacy,settings);
const retryBtn=$('#retry');
if(retryBtn){
 retryBtn.innerHTML='<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>';
 retryBtn.setAttribute('aria-label','刷新');
}
const form=$('form'),submit=$('form button');
submit.classList.remove('primary');
submit.replaceChildren($('#discover svg').cloneNode(true));
submit.firstChild.innerHTML='<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>';
submit.setAttribute('aria-label','搜索或播放');
form.prepend(submit);
const link=button('',()=>{if(input.value.trim())form.requestSubmit();else input.focus()},'embed');link.setAttribute('aria-label','输入或打开链接');form.append(link);
form.addEventListener('submit',()=>{input.blur();body.classList.remove('catSearchOpen')});
const destinations=['discover','browse','following','mine'];
function panel(id){
 activeFilter=null;query='';
 section=id;clear('discover');showList();window.scrollTo(0,0);
}
['首页','发现','关注','我的'].forEach((label,i)=>{
 const id=destinations[i];
 dock.append(button(label,i<2?click(id):()=>panel(id),['discover','browse','following','people'][i]));
});
const tabButtons=['为你推荐','推荐','热门','最新'].map((s,i)=>button(s,()=>{
 input.value='';load('',1,['weekly','featured','weekly','newest'][i],null,i===0);
}));
tabs.append(...tabButtons);
const categoryTabs=block('categoryTabs',$('#catalog'));
let category=0;
['分类','标签','作者与频道'].forEach((s,i)=>categoryTabs.append(button(s,()=>$('#'+['cats','tags','people'][i]).click())));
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
let followItemDlg=null;
function openFollowMenu(f){
 if(!followItemDlg){
  followItemDlg=node('dialog','sheetDialog','');followItemDlg.id='followItemMenu';
  followItemDlg.onclick=e=>{if(e.target===followItemDlg)followItemDlg.close()};
  body.append(followItemDlg);
 }
 const box=node('div','sheetMenuBox','');
 box.append(node('div','sheetMenuTitle',f.value),node('small','sheetMenuSub',(f.label||'作者')+(f.profile?' · '+f.profile:'')));
 const addAct=(lbl,cls,fn)=>{
  const b=button(lbl,()=>{followItemDlg.close();fn()});
  if(cls)b.className=cls;
  box.append(b);
 };
 addAct('进入作者主页','',()=>{
  if(f.profile)loadProfile({...profileRef('https://www.pornhub.com/'+f.profile),...f},1,false);
  else selectFilter(f);
 });
 addAct('搜索该作者相关视频','accent',()=>{input.value=f.value;$('header form').requestSubmit()});
 addAct('取消关注','danger',()=>{toggleFollow(f);renderShelf();sync();notify('已取消关注 '+f.value)});
 addAct('取消','',()=>{});
 followItemDlg.replaceChildren(box);
 followItemDlg.showModal();
}
function followCategoryOf(f){
 const p=String(f.profile||''),lbl=String(f.label||'');
 if(p.startsWith('channels/')||lbl==='频道')return 'channel';
 if(p.startsWith('pornstar/')||lbl.includes('出演者')||f.kind==='stars[]')return 'star';
 return 'author';
}
function renderShelf(){
 shelf.replaceChildren();
 if(section==='following'){
  if(prefs.private||!following.length){
   const empty=node('div','followEmptyCard','');
   const ico=node('div','followEmptyIcon','');
   ico.innerHTML=prefs.private?'<svg viewBox="0 0 24 24"><path d="M3 3l18 18M9 5Q17 3 22 12l-3 4M15 19Q7 21 2 12l3-4"/></svg>':'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z"/></svg>';
   const ttl=node('b','',prefs.private?'隐私模式已隐藏关注列表':'还没有关注任何作者');
   const desc=node('small','',prefs.private?'退出隐私模式后即可查看关注作者与最新动态':'关注喜欢的作者、出演者或频道，随时聚合查看最新作品与竖屏连刷');
   const cta=button(prefs.private?'退出隐私模式':'＋ 去搜索发现作者',prefs.private?click('privacy'):click('people'));
   cta.className='primary followEmptyCta';
   empty.append(ico,ttl,desc,cta);
   shelf.append(empty);
   return;
  }
  if(followSearchOpen){
   const sRow=node('div','followSearchRow','');
   const inp=document.createElement('input');
   inp.id='followFilterInput';inp.type='search';inp.placeholder='筛选已关注的作者或频道…';inp.value=followQuery;
   inp.oninput=()=>{followQuery=inp.value;renderShelf();setTimeout(()=>{const el=$('#followFilterInput');if(el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}},0)};
   const clr=button('×',()=>{followQuery='';followSearchOpen=false;followSearchBtn.classList.remove('on');renderShelf()});
   clr.className='followSearchClear';
   sRow.append(inp,clr);
   shelf.append(sRow);
  }
  const hero=node('button','followHeroBanner','');hero.type='button';hero.onclick=()=>openFollowingUpdates();
  const hIcon=node('span','followHeroIcon','');
  hIcon.innerHTML='<svg viewBox="0 0 24 24"><path d="M8 5.5 19 12 8 18.5Z" fill="currentColor" stroke="none"/></svg>';
  const hTxt=node('span','followHeroText','');
  hTxt.append(node('b','','关注作者最新动态'),node('small','','汇总 '+following.length+' 位关注新作 · 支持竖屏连刷'));
  const hCta=node('span','followHeroCta','查看 ›');
  hero.append(hIcon,hTxt,hCta);
  shelf.append(hero);

  const counts={all:following.length,author:0,star:0,channel:0};
  for(const f of following)counts[followCategoryOf(f)]++;
  const roleRow=node('div','followRoleRow','');
  for(const [key,lbl] of [['all','全部'],['author','作者'],['star','出演者'],['channel','频道']]){
   if(key!=='all'&&!counts[key])continue;
   const pill=button(lbl+' '+counts[key],()=>{followRole=key;renderShelf()});
   pill.className='followRolePill'+(followRole===key?' on':'');
   roleRow.append(pill);
  }
  if(roleRow.children.length>1)shelf.append(roleRow);

  const q=followQuery.trim().toLowerCase();
  const filtered=following.filter(f=>{
   if(followRole!=='all'&&followCategoryOf(f)!==followRole)return false;
   if(q&&!String(f.value||'').toLowerCase().includes(q)&&!String(f.profile||'').toLowerCase().includes(q))return false;
   return true;
  });
  if(!filtered.length){
   shelf.append(node('p','followNoMatch','没有匹配「'+followQuery+'」的关注作者'));
   return;
  }
  for(const f of filtered){
   const cat=followCategoryOf(f);
   const row=node('div','person followCard','');
   const go=button('',()=>{
    if(f.profile)loadProfile({...profileRef('https://www.pornhub.com/'+f.profile),...f},1,false);
    else selectFilter(f);
   });
   const meta=node('span','personMeta','');
   const topLine=node('span','followNameRow','');
   const nameEl=node('strong','followName',f.value);
   const roleTag=node('i','followRoleTag '+cat,cat==='channel'?'频道':cat==='star'?'出演者':'作者');
   topLine.append(nameEl,roleTag);
   const subTxt=f.profile?'@'+f.profile.split('/').pop():'按名称聚合作品';
   meta.append(topLine,node('small','',subTxt));
   go.append(window.pgoCredits.avatar(f),meta);
   const moreBtn=button('',e=>{e.stopPropagation();openFollowMenu(f)});
   moreBtn.className='followMoreBtn';moreBtn.setAttribute('aria-label','更多操作');
   moreBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>';
   row.append(go,moreBtn);shelf.append(row);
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
let feedOrigin=null,wasCatalogOpen=false,wasCategory=0,wasFollowing=false,lastOriginY=0;
window.addEventListener('scroll',()=>{if(wasCatalogOpen||wasFollowing)lastOriginY=scrollY},{passive:true});
dock.addEventListener('click',()=>{feedOrigin=null});
function sync(){
 const suspended=!!window.pgoVideo?.isSuspended?.();
 const watch=playing&&!mini&&!suspended,own=['mine','following'].includes(section),catalogOpen=!$('#library').hidden&&!watch;
 const home=['discover','forYou'].includes(section)&&!query&&!activeFilter;
 const personal=['queue','favorites','recent'].includes(section);
 if(!watch&&!catalogOpen&&!own&&!home&&!personal){
  if(wasCatalogOpen)feedOrigin={type:'library',tab:wasCategory,y:lastOriginY};
  else if(wasFollowing)feedOrigin={type:'following',y:lastOriginY};
 }else if(home||own||catalogOpen){
  feedOrigin=null;
 }
 const followFeed=!watch&&section==='followingFeed';
 const searchFeed=!watch&&!home&&!own&&!personal&&!catalogOpen&&!activeFilter&&!!query;
 const catFeed=!watch&&!home&&!own&&!personal&&!catalogOpen&&(followFeed||searchFeed||(!!activeFilter&&!activeFilter.profile&&!activeFilter.author));
 body.classList.toggle('watching',watch);body.classList.toggle('docked',mini);
 body.classList.toggle('homeFeed',home);body.classList.toggle('catalogOpen',catalogOpen);
 const followHub=!watch&&section==='following';
 const profileFeed=!watch&&!own&&!personal&&!catalogOpen&&!!activeFilter?.profile;
 body.classList.toggle('catFeed',catFeed);
 body.classList.toggle('followFeed',followFeed);
 body.classList.toggle('followHub',followHub);
 body.classList.toggle('profileFeed',profileFeed);
 body.classList.toggle('personalFeed',personal&&!watch);
 if(!catFeed&&!home)body.classList.remove('catSearchOpen');
 if(!followHub&&followSearchOpen){followSearchOpen=false;followQuery='';followSearchBtn.classList.remove('on')}
 dock.hidden=top.hidden=watch;
 header.hidden=watch||own||personal||catalogOpen||profileFeed||((catFeed||home)&&!body.classList.contains('catSearchOpen'));
 tabs.hidden=watch||!home;shelf.hidden=watch||!own;
 if(!watch)$('#feed').hidden=own||personal||catalogOpen;
 if(watch&&currentItem)$('#starNow').textContent=folders.some(f=>contains(f,currentItem))?'★ 已收藏':'☆ 收藏';
 const index=section==='following'||section==='followingFeed'?2:personal||section==='mine'?3:catalogOpen||['browse','people'].includes(section)?1:0;
 [...dock.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
 const hasFeed=!watch&&!own&&!catalogOpen;
 brand.hidden=!home;heading.hidden=home;
 vEntry.hidden=!hasFeed;
 catSearchBtn.hidden=!(catFeed||home);
 followSearchBtn.hidden=!(followHub&&!prefs.private&&following.length>0);
 followAddBtn.hidden=!followHub;
 const personalCnt=section==='favorites'?(folders[selected]?.items?.length||0):section==='recent'?recent.length:section==='queue'?queue.length:0;
 const cnt=catFeed?(listCache?.all?.length||grid.children.length):followHub&&!prefs.private?following.length:personal&&!watch?personalCnt:0;
 catCount.hidden=!((catFeed||followHub||(personal&&!watch))&&cnt>0);
 if(cnt>0)catCount.textContent=String(cnt);
 const pMore=$('#profileMoreBtn');if(pMore)pMore.hidden=!profileFeed;
 history.hidden=true;
 privacy.hidden=!(home||section==='mine');
 privacy.setAttribute('aria-pressed',String(prefs.private));
 settings.hidden=section!=='mine';
 past.hidden=!(catalogOpen&&!prefs.private);
 back.hidden=home||own||catalogOpen;
 heading.textContent=followFeed?'关注动态':searchFeed?query:profileFeed?(activeFilter?.value||'作者主页'):catFeed?(activeFilter?.value||'分类'):
  ({mine:'我的',following:'我的关注',followingFeed:'关注动态',queue:'播放队列',favorites:'收藏夹',recent:'观看历史'})[section]||
  (catalogOpen?'发现':section==='people'?'作者主页':query?'搜索结果':'分类');
 tabButtons[0].disabled=prefs.private;
 tabButtons.forEach((b,i)=>b.classList.toggle('chosen',i===(personalized?0:sort.value==='newest'?3:sort.value==='featured'?1:2)));
 if(profileFeed){
  const isUp=activeFilter?.tab==='uploads';
  $('#profileUploads')?.classList.toggle('on',isUp);
  $('#profileVideos')?.classList.toggle('on',!isUp);
 }
 if(!shelf.hidden)renderShelf();
 if(catalogOpen){
  [...categoryTabs.children].forEach((b,i)=>b.classList.toggle('chosen',i===category));
  $('#catalog').hidden=category!==1; suggestions();
 }
 wasCatalogOpen=catalogOpen;wasCategory=category;wasFollowing=!watch&&section==='following'&&!shelf.hidden;
}
window.mobileBack=()=>{
 if($('#preferences')?.open){
  if(window.mobilePrefUI?.back?.())return true;
  $('#preferences').close();return true;
 }
 if($('#downloads')?.open){
  if(window.mobileDlUI?.back?.())return true;
  $('#downloads').close();return true;
 }
 if(window.pgoVertical?.inPortfolio?.()){window.pgoVertical.portfolioAction('exit');return true}
 if(body.classList.contains('verticalMode')){window.pgoVertical?.exit();return true}
 if(window.pgoVertical?.inAuthorReturn?.()){window.pgoVertical.resumeFromAuthor();return true}
 if(playing&&!mini){$('#minimize').click();return true}
 if(section==='followingFeed'){feedOrigin=null;panel('following');return true}
 if(['recent','queue','favorites'].includes(section)){feedOrigin=null;panel('mine');return true}
 if($('#library').hidden&&feedOrigin?.type==='library'){
  const orig=feedOrigin;feedOrigin=null;
  controller?.abort();activeFilter=null;query='';
  category=orig.tab;section=category===2?'people':'browse';
  $('#library').hidden=false;$('#feed').hidden=true;
  $('#catalog').hidden=category!==1;$('#peopleSearch').hidden=category!==2;
  $('#chips').classList.toggle('peopleResults',category===2);
  sync();
  if(category<2&&!$('#chips').children.length)catalog(category===1);
  else window.scrollTo(0,orig.y||0);
  return true;
 }
 if($('#library').hidden&&feedOrigin?.type==='following'){
  const y=feedOrigin.y||0;feedOrigin=null;
  panel('following');window.scrollTo(0,y);return true;
 }
 if(section!=='discover'||query||activeFilter||page>1){$('#discover').click();return true}
 if(mini){stopPlayback();return true}
 return false;
};
const vDiagBtn=button('复制竖屏诊断日志',async()=>{
 const res=await window.pgoVideo?.vdiag?.().catch(()=>({}));
 const report=[
  'PGo 竖屏加载诊断 · '+($('#hostInfo')?.textContent||'Android'),
  '隐私模式: '+(prefs.private?'开（隐私模式下不预加载）':'关'),
  res?.report||'原生播放器未返回诊断日志'
 ].join('\n');
 try{await navigator.clipboard.writeText(report);notify('已复制竖屏诊断信息')}
 catch{window.prompt('复制竖屏诊断信息',report)}
});
vDiagBtn.className='primary';
const probeBtn=button('运行播放自检',()=>{$('#preferences').close();probe()});
const manageSearchBtn=button('管理搜索历史',()=>{
 if(prefs.private)return notify('请先退出隐私模式');
 $('#preferences').close();savedDialog(false);
});
$('#preferences').addEventListener('close',sync);
$('#privacy').addEventListener('click',sync);
$('#picker').addEventListener('close',sync);

// --- Mobile Settings Hub + 6 Subpages ---
window.mobilePrefUI=(()=>{
 const dlg=$('#preferences');
 const topRow=dlg.querySelector(':scope>.row:first-child');
 const backBtn=button('‹ 设置',()=>openPage('home'));
 backBtn.id='prefBackBtn';backBtn.hidden=true;
 const titleEl=$('#prefTitle');
 const verBadge=node('span','prefVerBadge',($('#hostInfo')?.textContent||'').replace(/^PGo\s+/,'').split(' · ')[0]||'');
 topRow.prepend(backBtn);
 titleEl.after(verBadge);

 const prefSvgs={
  eye:'<svg viewBox="0 0 24 24"><path d="M2.5 12S6.5 5.5 12 5.5 21.5 12 21.5 12 17.5 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  appearance:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg>',
  recommend:'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z"/></svg>',
  download:'<svg viewBox="0 0 24 24"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14"/></svg>',
  privacy:'<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  sync:'<svg viewBox="0 0 24 24"><path d="M4 9h14l-3.5-3.5M20 15H6l3.5 3.5"/></svg>',
  tools:'<svg viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>'
 };
 const home=node('div','prefHome','');home.id='prefHome';
 const quickCard=node('label','prefQuickCard','');
 const qIcon=node('span','prefIcon prefIconPurple','');qIcon.innerHTML=prefSvgs.eye;
 const qText=node('span','prefRowText','');
 qText.append(node('b','','隐私模式'),node('small','','隐藏封面标题并暂停历史记录'));
 const qToggle=document.createElement('input');qToggle.type='checkbox';qToggle.id='quickPrivateToggle';
 qToggle.onchange=()=>{const p=$('#privatePref');if(p&&p.checked!==qToggle.checked){p.checked=qToggle.checked;p.dispatchEvent(new Event('change'))}};
 quickCard.append(qIcon,qText,qToggle);
 home.append(quickCard);

 const subs={};
 const subTitles={
  appearance:'外观与浏览',recommend:'推荐算法与屏蔽',download:'下载与缓存',
  privacy:'隐私与安全锁',sync:'备份与双端同步',tools:'诊断与工具'
 };
 const summaries={};
 function makeGroup(heading,rows){
  home.append(node('div','prefGroupTitle',heading));
  const card=node('div','prefGroupCard','');
  for(const [id,color,label,desc] of rows){
   const b=button('',()=>openPage(id));b.className='prefEntry';
   const ic=node('span','prefIcon '+color,'');ic.innerHTML=prefSvgs[id]||'';
   const txt=node('span','prefRowText','');
   const sub=node('small','',desc);summaries[id]=sub;
   txt.append(node('b','',label),sub);
   b.append(ic,txt,node('i','prefChev','›'));
   card.append(b);
  }
  home.append(card);
 }
 makeGroup('通用与体验',[
  ['appearance','prefIconAmber','外观与浏览','主题 · 列数 · 无限滚动 · 动态预览'],
  ['recommend','prefIconPink','推荐算法与屏蔽','推荐偏好 · 权重 · 兴趣画像 · 屏蔽词'],
  ['download','prefIconMint','下载与缓存','清晰度 · 并发数 · 目录 · 封面缓存']
 ]);
 makeGroup('安全、数据与诊断',[
  ['privacy','prefIconPurple','隐私与安全锁','隐私模式 · 历史记录 · 应用密码锁'],
  ['sync','prefIconBlue','备份与双端同步','加密 JSON 备份 · 局域网双端互传'],
  ['tools','prefIconAmber','诊断与工具','复制列表/竖屏诊断 · 播放自检 · 版本']
 ]);

 for(const id of Object.keys(subTitles)){
  const p=node('section','prefSubPage','');p.dataset.sub=id;p.hidden=true;
  subs[id]=p;
 }
 // Distribute existing controls into the 6 subpages (preserving every original ID & listener)
 const move=(target,...nodes)=>{for(const n of nodes)if(n)target.append(n)};
 const labelOf=sel=>$(sel)?.closest('label');
 const nextSmall=el=>el?.nextElementSibling?.tagName==='SMALL'?el.nextElementSibling:null;

 // 1. Appearance & Browse
 const themesEl=$('#themes');
 const bgPlayLabel=labelOf('#bgPlayPref'),bgPlayHint=nextSmall(bgPlayLabel);
 const autoPipLabel=labelOf('#autoPipPref'),autoPipHint=nextSmall(autoPipLabel);
 move(subs.appearance,node('div','prefGroupTitle','主题风格'),themesEl,
  node('div','prefGroupTitle','列表与浏览体验'),
  labelOf('#compactPref'),labelOf('#colsPref'),labelOf('#infinitePref'),labelOf('#previewModePref'),labelOf('#motionPref'),
  node('div','prefGroupTitle','后台播放与画中画'),
  bgPlayLabel,bgPlayHint,
  labelOf('#bgMaskPref'),labelOf('#bgNoisyPausePref'),labelOf('#bgAudioFocusPref'),
  autoPipLabel,autoPipHint,
  $('#bgBatteryRow'),
  node('div','prefGroupTitle','竖屏手势快进'),
  labelOf('#vTapSeekPref'),labelOf('#vDblSeekPref'),
  $('#resetLook')?.closest('.row')||$('#resetLook')
 );

 // 2. Recommendation & Blocklist (4-Card Modern Redesign)
 const prefModeEl=$('#prefMode'),prefModeLabel=labelOf('#prefMode');
 const customOpts=$('#customOptions');
 const modeHint=nextSmall(customOpts);
 const recV2=$('#recV2Prefs');

 // Card 1: Content Orientation Preference (3x2 Pill Grid + Toggles)
 const cardPref=node('div','prefSectionCard recCard','');
 const modeGrid=node('div','recModeGrid','');
 const modeBtns=[
  ['custom','自定义筛选'],['straight','异性恋'],['all','全部'],
  ['gay','男同'],['lesbian','女同'],['transgender','跨性别']
 ].map(([val,lbl])=>{
  const b=button(lbl,()=>{
   if(!prefModeEl)return;
   prefModeEl.value=val;
   prefModeEl.dispatchEvent(new Event('change'));
   syncRecUI();
  });
  b.dataset.mode=val;b.className='recModePill';
  modeGrid.append(b);return b;
 });
 if(prefModeLabel)prefModeLabel.hidden=true;
 cardPref.append(modeGrid,prefModeLabel,customOpts,modeHint);

 // Card 2: Recommendation Weights (4-Segment Presets + Badge Sliders)
 const cardWeights=node('div','prefSectionCard recCard','');
 const wPresets=$('#weightPresets'),wSliders=$('#weightSliders');
 if(wPresets){
  wPresets.classList.add('recSeg4');
  wPresets.addEventListener('click',()=>setTimeout(syncRecUI,0));
 }
 cardWeights.append(wPresets,wSliders);

 // Card 3: Interest Profile (Header + Clear Likes + Chips + Embedded Input Pill)
 const cardProfile=node('div','prefSectionCard recCard','');
 const profHead=node('div','recCardHead','');
 profHead.append(node('span','recCardHint','点击标签上的 × 可即时移除跑偏兴趣'));
 const clearLikes=$('#clearLikesBtn');
 if(clearLikes){clearLikes.classList.add('recTextDanger');profHead.append(clearLikes)}
 const customAddRow=node('div','recInputPill','');
 const customInp=$('#customTagInput'),customAdd=$('#customTagAdd');
 if(customAdd){customAdd.textContent='＋ 添加';customAdd.classList.add('primary')}
 move(customAddRow,customInp,customAdd);
 cardProfile.append(profHead,$('#profileTags'),customAddRow);

 // Card 4: Blocklist Manager (3-Segment Kind + Embedded Input Pill + Chips)
 const cardBlock=node('div','prefSectionCard recCard','');
 const blockKindEl=$('#blockKind');
 if(blockKindEl)blockKindEl.hidden=true;
 const blockSeg=node('div','recSeg3','');
 const blockMeta=[['authors','作者','输入要屏蔽的作者名…'],['tags','标签','输入要屏蔽的标签…'],['keywords','关键词','输入要屏蔽的标题关键词…']];
 const blockSegBtns=blockMeta.map(([k,lbl,ph])=>{
  const b=button(lbl,()=>{
   if(blockKindEl)blockKindEl.value=k;
   if($('#blockInput'))$('#blockInput').placeholder=ph;
   syncRecUI();
  });
  b.dataset.kind=k;blockSeg.append(b);return b;
 });
 const blockInputRow=node('div','recInputPill','');
 const blockAddBtn=$('#blockAdd');
 if(blockAddBtn){blockAddBtn.textContent='屏蔽';blockAddBtn.classList.add('recDangerPill')}
 move(blockInputRow,$('#blockInput'),blockAddBtn);
 cardBlock.append(blockKindEl,blockSeg,blockInputRow,$('#blockChips'));

 if(recV2){
  recV2.replaceChildren(
   node('div','prefGroupTitle','推荐权重（实时影响「为你推荐」）'),cardWeights,
   node('div','prefGroupTitle','我的兴趣画像'),cardProfile,
   node('div','prefGroupTitle','屏蔽作者、标签与关键词'),cardBlock
  );
 }
 move(subs.recommend,node('div','prefGroupTitle','内容偏好（首页与为你推荐）'),cardPref,recV2);

 function syncRecUI(){
  const curMode=prefModeEl?.value||'custom';
  modeBtns.forEach(b=>b.classList.toggle('on',b.dataset.mode===curMode));
  const curKind=blockKindEl?.value||'authors';
  const blocks=window.pgoRecs?.getBlocks?.()||{authors:[],tags:[],keywords:[]};
  blockSegBtns.forEach((b,i)=>{
   const k=blockMeta[i][0],cnt=blocks[k]?.length||0;
   b.textContent=blockMeta[i][1]+(cnt?' ('+cnt+')':'');
   b.classList.toggle('on',k===curKind);
  });
  if(wPresets&&typeof weightPresets==='object'){
   const rw=prefs.recWeights||{};
   [...wPresets.children].forEach(b=>{
    const p=weightPresets[b.dataset?.preset];
    const match=p&&Object.keys(p).every(k=>Number(rw[k])===Number(p[k]));
    b.classList.toggle('on',!!match);
   });
  }
 }
 $('#blockAdd')?.addEventListener('click',()=>setTimeout(syncRecUI,0));
 $('#blockChips')?.addEventListener('click',()=>setTimeout(syncRecUI,0));

 // 3. Download & Cache
 const diskLabel=labelOf('#diskCovers'),diskHint=nextSmall(diskLabel);
 const warmLabel=labelOf('#warmNext'),warmHint=nextSmall(warmLabel);
 move(subs.download,$('#downloadPrefs'),node('div','prefGroupTitle','缓存与预加载'),
  diskLabel,diskHint,$('#clearCovers'),warmLabel,warmHint
 );

 // 4. Privacy & Security Lock
 const privLabel=labelOf('#privatePref'),privHint=nextSmall(privLabel);
 const histLabel=labelOf('#historyPref');
 const searchLabel=labelOf('#searchPref'),searchHint=nextSmall(searchLabel);
 const lockCard=node('div','prefSectionCard','');
 move(lockCard,node('h3','','应用安全锁'),$('#lockToggleBtn')?.closest('.row'),$('#bioPrefRow'),$('#lockAutoRow'),$('#lockStatusHint'));
 move(subs.privacy,node('div','prefGroupTitle','隐私与记录'),privLabel,privHint,histLabel,$('#historyHint'),searchLabel,searchHint,manageSearchBtn,lockCard);

 // 5. Backup & LAN Sync
 const backupCard=node('div','prefSectionCard','');
 const backupRow=$('#backupExport')?.closest('.row');
 const backupHint=nextSmall(backupRow);
 move(backupCard,node('h3','','数据备份与恢复'),backupRow,backupHint);
 const syncCard=node('div','prefSectionCard','');
 move(syncCard,node('h3','','局域网双端同步'),$('#lanSyncBox'));
 move(subs.sync,backupCard,syncCard);

 // 6. Diagnostics & Tools
 const diagCard=node('div','prefSectionCard','');
 const listDiagBtn=button('复制列表与网络诊断信息',()=>$('#diagnose')?.click());
 diagCard.append(node('h3','','竖屏与网络排障'),node('small','','导出竖屏预加载时间线、列表网络状态诊断，或运行本地播放自检。'),vDiagBtn,listDiagBtn,probeBtn);
 const envCard=node('div','prefSectionCard','');
 envCard.append(node('h3','','环境与版本'),$('#hostInfo'),$('#prefState'));
 move(subs.tools,diagCard,envCard);

 // Remove leftover empty headings/containers in #preferences
 for(const el of [...dlg.children]){
  if(el===topRow)continue;
  el.remove();
 }
 dlg.append(home,...Object.values(subs));

 let curPage='home';
 function refreshSummaries(){
  qToggle.checked=!!prefs.private;
  const cols=prefs.cols?prefs.cols+' 列':'自动列数';
  summaries.appearance.textContent=cols+' · '+(prefs.infinite!==false?'无限滚动开':'分页模式')+' · 动效'+(prefs.motion!==false?'开':'关');
  const blockedCount=(window.pgoRecs?.getBlocked?.()?.authors?.length||0)+(window.pgoRecs?.getBlocked?.()?.tags?.length||0)+(window.pgoRecs?.getBlocked?.()?.keywords?.length||0);
  summaries.recommend.textContent='偏好: '+($('#prefMode')?.selectedOptions?.[0]?.textContent||'自定义')+(blockedCount?' · 已屏蔽 '+blockedCount+' 项':'');
  syncRecUI();
  const qLbl=prefs.quality==='best'?'最佳可用':prefs.quality+'p';
  summaries.download.textContent='清晰度 '+qLbl+' · '+($('#dlConcurrency')?.value||'1')+' 并发 · 封面缓存'+(prefs.diskCovers?'开':'关');
  summaries.privacy.textContent='隐私模式'+(prefs.private?'开':'关')+' · 历史记录'+(recording?'开':'关');
 }
 function openPage(id){
  curPage=id;
  const isHome=id==='home';
  home.hidden=!isHome;
  backBtn.hidden=isHome;
  verBadge.hidden=!isHome;
  titleEl.textContent=isHome?'设置':(subTitles[id]||'设置');
  for(const [k,el] of Object.entries(subs))el.hidden=k!==id;
  if(isHome)refreshSummaries();
  dlg.scrollTop=0;
 }
 new MutationObserver(()=>{if(dlg.open&&curPage==='home')refreshSummaries()}).observe(dlg,{attributes:true,attributeFilter:['open']});
 dlg.addEventListener('close',()=>{curPage='home';openPage('home')});
 return {openPage,back:()=>{if(curPage!=='home'){openPage('home');return true}return false}};
})();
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
$('#dlFolder').textContent='目录';
$('#dlFolder').onclick=()=>{downloadDialog.close();$('#settings').click();window.mobilePrefUI?.openPage?.('download')};
$('#dlHelp').textContent='支持后台下载。暂停后能否续传取决于视频来源。';
$('#downloads #dlBox').previousElementSibling.textContent='仅下载有权保存的视频。隐私模式不会隐藏磁盘文件。';
$('#downloadPrefs small:last-child').textContent='新目录仅用于新任务。应用内文件会随卸载删除，选定目录中的文件会保留。';
$('#dlInstall').hidden=$('#dlTools').hidden=true;
$('#dlQuality').setAttribute('aria-label','下载清晰度上限');
$('#dlUrl').setAttribute('autocomplete','off');
$('#dlUrl').setAttribute('autocapitalize','off');
$('#dlUrl').setAttribute('spellcheck','false');

// --- Mobile Downloads Redesign: 2 Tabs (Active / Completed) + Slide-out New Task Sheet ---
window.mobileDlUI=(()=>{
 const dlg=$('#downloads');
 const headRow=dlg.querySelector(':scope>.row:first-child');
 const enginePill=button('● 引擎就绪',()=>{engineDrawer.hidden=!engineDrawer.hidden});
 enginePill.className='dlEnginePill';
 const newBtn=button('＋ 新建',()=>toggleNewSheet(newSheet.hidden));
 newBtn.className='dlNewBtn';
 $('#dlClose').textContent='×';$('#dlClose').className='dlCloseIcon';
 headRow.replaceChildren($('#dlTitle'),enginePill,newBtn,$('#dlClose'));

 const engineDrawer=node('div','dlEngineDrawer','');engineDrawer.hidden=true;
 const engineActions=$('#dlRefresh').closest('.row');
 engineDrawer.append($('#dlEngine'),engineActions,$('#dlHelp'));

 const seg=node('div','dlSegTabs','');
 const tabActiveBtn=button('下载中',()=>switchTab('active'));
 const tabDoneBtn=button('已完成',()=>switchTab('done'));
 seg.append(tabActiveBtn,tabDoneBtn);

 const tabActive=node('section','dlTabPane','');
 const dlBox=$('#dlBox');
 const boxActions=node('div','dlBoxActions','');
 boxActions.append($('#dlPause'),$('#dlCancel'));
 dlBox.append(boxActions);
 const waitHead=$('#waitingTitle').closest('.row');
 tabActive.append(dlBox,waitHead,$('#waitingList'),$('#failedList'));

 const tabDone=node('section','dlTabPane','');tabDone.hidden=true;
 const doneHead=$('#dlFileSearch').closest('.row');
 doneHead.querySelector('h3')?.remove();
 const playAllBtn=button('▶ 连播',()=>{
  const first=lastDoneFiles[0];
  if(!first)return notify('暂无已下载的离线视频');
  dlRequest('play',first);
 });
 playAllBtn.className='dlPlayAllBtn';playAllBtn.hidden=true;
 doneHead.append(playAllBtn);
 tabDone.append(doneHead,$('#dlFiles'),$('#dlPath'));

 const newSheet=node('section','dlNewSheet','');newSheet.hidden=true;
 const nsHead=node('div','dlNewHead','');
 const nsClose=button('收起',()=>toggleNewSheet(false));
 nsHead.append(node('b','','新建下载任务'),nsClose);
 const probeRow=$('#dlProbe').closest('.row');
 const legalNote=dlg.querySelector(':scope>small');
 newSheet.append(nsHead,$('#dlUrl'),probeRow,legalNote||node('small','','仅下载已获授权内容，文件保存在本机。'));

 for(const el of [...dlg.children]){
  if(el===headRow)continue;
  el.remove();
 }
 dlg.append(engineDrawer,seg,newSheet,tabActive,tabDone);

 let curTab='active',lastDoneFiles=[];
 function switchTab(t){
  curTab=t;
  tabActiveBtn.classList.toggle('on',t==='active');
  tabDoneBtn.classList.toggle('on',t==='done');
  tabActive.hidden=t!=='active';
  tabDone.hidden=t!=='done';
 }
 function toggleNewSheet(show){
  newSheet.hidden=!show;
  newBtn.classList.toggle('on',show);
 }
 switchTab('active');
 return {
  sync(data){
   lastDoneFiles=Array.isArray(data.files)?data.files:[];
   playAllBtn.hidden=!lastDoneFiles.length;
   const activeCount=(Array.isArray(data.actives)?data.actives.length:(data.active?1:0))+(data.waiting?.length||0)+(data.failed?.length||0);
   const doneCount=lastDoneFiles.length;
   tabActiveBtn.textContent=activeCount?'下载中 ('+activeCount+')':'下载中';
   tabDoneBtn.textContent=doneCount?'已完成 ('+doneCount+')':'已完成';
   enginePill.textContent=data.engine?'● 引擎就绪':'● 需检查引擎';
   enginePill.classList.toggle('warn',!data.engine);
   if(!data.engine)engineDrawer.hidden=false;
  },
  added(){toggleNewSheet(false);switchTab('active')},
  back(){if(!newSheet.hidden){toggleNewSheet(false);return true}return false}
 };
})();
// --- Redesigned Mobile Player Page: Top Nav + Single-Row 5-Column Pure SVG Icon Bar ---
(()=>{
 const topNav=node('div','playerTopNav','');topNav.id='playerTopNav';
 $('#minimize').textContent='‹ 收起';
 $('#nextVideo').textContent='⏭';$('#nextVideo').setAttribute('aria-label','下一部');
 $('#back').textContent='×';$('#back').setAttribute('aria-label','关闭播放器');
 topNav.append($('#minimize'),$('#status'),$('#nextVideo'),$('#back'));
 $('#stage').before(topNav);

 const svgs={
  like:'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z"/></svg>',
  liked:'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z" fill="currentColor"/></svg>',
  star:'<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z"/></svg>',
  starred:'<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z" fill="currentColor"/></svg>',
  vert:'<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 9.2 15 12l-4.5 2.8Z" fill="currentColor" stroke="none"/></svg>',
  down:'<svg viewBox="0 0 24 24"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14"/></svg>',
  more:'<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>',
  queue:'<svg viewBox="0 0 24 24"><path d="M4 6h14M4 11h10M4 16h8M17 14v6m-3-3h6"/></svg>',
  queued:'<svg viewBox="0 0 24 24"><path d="M4 6h14M4 11h10M4 16h7M14.5 16.5l2 2 4-4"/></svg>',
  prev:'<svg viewBox="0 0 24 24"><path d="M6 6v12M18 6l-8 6 8 6Z"/></svg>',
  next:'<svg viewBox="0 0 24 24"><path d="M18 6v12M6 6l8 6-8 6Z"/></svg>',
  link:'<svg viewBox="0 0 24 24"><path d="M9.5 14.5 14.5 9.5M10.5 6.5l1.8-1.8a4.5 4.5 0 0 1 6.4 6.4l-1.8 1.8M13.5 17.5l-1.8 1.8a4.5 4.5 0 0 1-6.4-6.4l1.8-1.8"/></svg>',
  ext:'<svg viewBox="0 0 24 24"><path d="M14 5h5v5M19 5l-9 9M17 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/></svg>'
 };

 const toVertBtn=button('',()=>{
  if(!currentItem)return;
  window.pgoVertical?.openItem?.(currentItem);
 });
 toVertBtn.id='toVerticalBtn';toVertBtn.setAttribute('aria-label','竖屏播放');

 const moreDlg=node('dialog','sheetDialog','');moreDlg.id='playerMoreDlg';
 const moreBox=node('div','actionSheet','');moreDlg.append(moreBox);
 moreDlg.onclick=e=>{if(e.target===moreDlg)moreDlg.close()};
 body.append(moreDlg);

 const moreBtn=button('',()=>{
  moreBox.replaceChildren();
  moreBox.append(node('div','actionSheetHandle',''),node('div','actionSheetTitle','更多操作'));
  const gridEl=node('div','actionSheetGrid','');
  const addTile=(svg,lbl,fn,accent=false)=>{
   const b=button('',()=>{moreDlg.close();fn()});
   b.className='actionTile'+(accent?' accent':'');
   const ic=node('span','actionTileIcon','');ic.innerHTML=svg;
   b.append(ic,node('span','actionTileLabel',lbl));
   gridEl.append(b);
  };
  const inQ=currentItem&&indexOfItem(currentItem)>=0;
  addTile(inQ?svgs.queued:svgs.queue,inQ?'移出队列':'加入队列',()=>$('#save').click(),inQ);
  if(!$('#previousVideo').hidden)addTile(svgs.prev,'上一部',()=>$('#previousVideo').click());
  addTile(svgs.next,'下一部',()=>$('#nextVideo').click());
  if(currentItem)addTile(svgs.link,'复制链接',()=>copy.click());
  if($('#original')?.href&&!$('#original').hidden)addTile(svgs.ext,'打开原页',()=>window.open($('#original').href,'_blank','noopener'));
  const cancelBtn=button('取消',()=>moreDlg.close());cancelBtn.className='actionSheetCancel';
  moreBox.append(gridEl,cancelBtn);
  moreDlg.showModal();
 });
 moreBtn.id='playerMoreBtn';moreBtn.setAttribute('aria-label','更多操作');

 $('#save').hidden=true;copy.hidden=true;
 $('#playerbar').replaceChildren($('#likeNow'),$('#starNow'),toVertBtn,$('#downloadVideo'),moreBtn,$('#save'),copy,$('#previousVideo'),$('#original'),$('#cinema'),$('#playerReport'));
 $('#details').after($('#playerbar'));
 function setIconBtn(el,key,label){
  if(!el)return;
  el.setAttribute('aria-label',label);
  if(el.dataset.svgKey===key&&el.querySelector('svg'))return;
  el.dataset.svgKey=key;
  el.innerHTML=svgs[key]||'';
 }
 function syncPlayerIcons(){
  const liked=!!(currentItem&&window.pgoRecs?.isLiked?.(currentItem.page));
  const hideLike=!!prefs.private||!currentItem;
  if($('#likeNow').hidden!==hideLike)$('#likeNow').hidden=hideLike;
  $('#likeNow').classList.toggle('liked',liked);
  setIconBtn($('#likeNow'),liked?'liked':'like',liked?'已喜欢':'喜欢');
  const starred=!!(currentItem&&folders.some(f=>contains(f,currentItem)));
  $('#starNow').classList.toggle('on',starred);
  setIconBtn($('#starNow'),starred?'starred':'star',starred?'已收藏':'收藏');
  setIconBtn(toVertBtn,'vert','竖屏播放');
  setIconBtn($('#downloadVideo'),'down','下载视频');
  setIconBtn(moreBtn,'more','更多操作');
 }
 $('#likeNow').addEventListener('click',()=>setTimeout(syncPlayerIcons,20));
 $('#starNow').addEventListener('click',()=>setTimeout(syncPlayerIcons,20));
 $('#picker').addEventListener('close',syncPlayerIcons);
 const origSync=sync;
 sync=()=>{origSync();syncPlayerIcons()};
 if(typeof refreshSaved==='function'){const origRS=refreshSaved;refreshSaved=item=>{origRS(item);syncPlayerIcons()}}
 syncPlayerIcons();
})();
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

// --- Anti-mistouch overflow drawer & single-row tabs for author profile page ---
(()=>{
 const moreBtn=button('',()=>openProfileMenu());
 moreBtn.id='profileMoreBtn';moreBtn.hidden=true;moreBtn.setAttribute('aria-label','更多作者操作');
 moreBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>';
 vEntry.after(moreBtn);
 const pUp=$('#profileUploads'),pVid=$('#profileVideos'),ft=$('#feedTools');
 if(pUp&&pVid&&ft){
  pUp.textContent='上传';pVid.textContent='全部';
  const pTabs=node('div','profileInlineTabs','');pTabs.id='profileInlineTabs';
  pTabs.append(pUp,pVid);
  ft.prepend(pTabs);
 }
 const dlg=node('dialog','sheetDialog','');dlg.id='profileOverflow';
 const box=node('div','sheetMenuBox','');dlg.append(box);
 dlg.onclick=e=>{if(e.target===dlg)dlg.close()};
 body.append(dlg);
 function openProfileMenu(){
  box.replaceChildren();
  const title=node('div','sheetMenuTitle',($('#personName').textContent||'作者主页')+' · 更多选项');
  box.append(title);
  const addItem=(lbl,fn,accent=false)=>{
   const b=button(lbl,()=>{dlg.close();fn()});
   if(accent)b.className='accent';
   box.append(b);
  };
  const link=$('#profileLink');
  if(link&&!link.hidden&&link.href)addItem('在浏览器打开官网个人页 ↗',()=>window.open(link.href,'_blank','noopener'),true);
  for(const id of ['profileUploads','profileVideos','starProfile','profileStar','profileSearch','lookupProfile','matchedTab','relatedTab','lookupStar']){
   const el=$('#'+id);
   if(el&&!el.hidden&&el.parentElement&&!el.parentElement.hidden)addItem(el.textContent,()=>el.click());
  }
  const diag=$('#diagnose');
  if(diag)addItem('复制诊断信息',()=>diag.click());
  addItem('取消',()=>{});
  dlg.showModal();
 }
})();

// --- Android Vertical Immersive Mode (0-Tab + Floating Portfolio Sheet) ---
window.pgoVertical=(()=>{
 let active=false,vList=[],vIndex=0,vBusy=false,authorReturn=null,authorFetching=false;
 let vOrder='weekly',vPersonal=false,vQuery='',vFilter=null,vPage=1,vSource='home';
 let portfolioState=0; // 0=normal vertical, 1=portfolio expanded, 2=portfolio collapsed
 let portCreator=null,portRef=null,portTab='all',portCols=2,portPage=1,portHasMore=false,portBusy=false;
 let portAll=[],portRel=[];
 const creatorCache=new Map(),creatorInFlight=new Map();
 function cacheCreator(vk,creator){
  if(!vk)return;
  if(creatorCache.size>120){const first=creatorCache.keys().next().value;if(first)creatorCache.delete(first)}
  creatorCache.set(vk,creator||null);
 }
 function applyCreator(item,creator){
  if(!item||!creator||!window.pgoCredits)return;
  const packed=window.pgoCredits.pack(creator);
  item.raw={...(item.raw||{}),uploader:packed};
  const idx=vList.findIndex(x=>x.page===item.page);
  if(idx>=0)vList[idx].raw={...(vList[idx].raw||{}),uploader:packed};
  if(currentItem?.page===item.page)currentItem.raw={...(currentItem.raw||{}),uploader:packed};
 }
 function ensureCreator(item){
  if(!item?.page)return Promise.resolve(null);
  const existing=owner(item.raw||{});
  const vk=videoKey(item.page);
  if(existing){if(vk)cacheCreator(vk,existing);return Promise.resolve(existing)}
  if(!vk||!window.pgoCredits)return Promise.resolve(null);
  if(creatorCache.has(vk)){
   const cached=creatorCache.get(vk);
   if(cached)applyCreator(item,cached);
   return Promise.resolve(cached);
  }
  if(creatorInFlight.has(vk))return creatorInFlight.get(vk);
  const p=(async()=>{
   const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),8000);
   try{
    const res=await platform.feed(new URLSearchParams({kind:'creatorPage',value:vk}),ctrl.signal);
    clearTimeout(tm);
    if(res?.html){
     const parsed=window.pgoCredits.parse(res.html,item.page)||null;
     cacheCreator(vk,parsed);
     if(parsed)applyCreator(item,parsed);
     if(active&&activeItem()?.page===item.page)paintMeta();
     return parsed;
    }
   }catch{}
   finally{clearTimeout(tm);creatorInFlight.delete(vk)}
   return null;
  })();
  creatorInFlight.set(vk,p);
  return p;
 }

 const topBar=node('div','vTopBar',''),info=node('div','vInfo','');
 const exitBtn=button('‹',()=>exit());
 exitBtn.className='vExitBtn';exitBtn.setAttribute('aria-label','退出竖屏');

 const portTop=node('div','vPortfolioTop','');portTop.hidden=true;
 const portAvatar=node('span','vPortAvatar','A');
 const portTitle=node('span','vPortTitle','作者作品集');
 const portExpand=node('span','vPortExpand','展开 ⌄');portExpand.hidden=true;
 const portFollow=button('+ 关注',e=>{e.stopPropagation();togglePortFollow()});portFollow.className='vPortFollow';
 const portMore=button('···',e=>{e.stopPropagation();openPortMenu()});portMore.className='vPortMore';
 portTop.append(portAvatar,portTitle,portExpand,portFollow,portMore);
 portTop.onclick=()=>{if(portfolioState===2)setPortfolioState(1)};
 topBar.append(exitBtn,portTop);

 const vAuthorName=node('button','vAuthorName',''),vTitle=node('div','vTitle',''),vTags=node('div','vTags',''),vHint=node('small','vHint','↑↓ 切视频 · ← 左滑作品集 · 双击喜欢');
 info.append(vAuthorName,vTitle,vTags,vHint);

 // Floating Portfolio Bottom Sheet (overlaying bottom 62% while video keeps playing on top)
 const sheet=node('section','vPortfolioSheet','');sheet.id='vPortfolioSheet';sheet.hidden=true;
 const handleBar=node('div','vSheetHandle','');handleBar.onclick=()=>setPortfolioState(2);
 const sheetBar=node('div','vSheetBar','');
 const segWrap=node('div','vSheetSeg','');
 const segAll=button('全部作品',()=>switchPortTab('all'));
 const segRel=button('相关作品',()=>switchPortTab('related'));
 segWrap.append(segAll,segRel);
 const colBtn=button('2 列 ▾',()=>{
  portCols=portCols===2?3:2;
  colBtn.textContent=portCols+' 列 ▾';
  sheetGrid.dataset.cols=String(portCols);
 });
 colBtn.className='vSheetCol';
 sheetBar.append(segWrap,colBtn);
 const sheetStatus=node('div','vSheetStatus','');
 const sheetGrid=node('div','vSheetGrid','');sheetGrid.dataset.cols='2';
 const sheetMore=button('加载更多作品',()=>loadPortMore());sheetMore.className='vSheetMore';sheetMore.hidden=true;
 const sheetBody=node('div','vSheetBody','');
 sheetBody.append(sheetStatus,sheetGrid,sheetMore);
 sheet.append(handleBar,sheetBar,sheetBody);

 const portMenu=node('dialog','sheetDialog','');portMenu.id='vPortfolioMenu';
 const portMenuBox=node('div','sheetMenuBox','');portMenu.append(portMenuBox);
 portMenu.onclick=e=>{if(e.target===portMenu)portMenu.close()};
 body.append(portMenu);

 topBar.hidden=info.hidden=true;
 $('#viewer').append(topBar,info,sheet);

 const returnBar=button('→ 右滑或点击返回竖屏播放',()=>resumeFromAuthor());
 returnBar.id='verticalReturnBar';returnBar.hidden=true;
 $('#profile').before(returnBar);

 function syncTabs(){}
 function syncPortFollow(){
  if(!portRef||prefs.private){portFollow.hidden=true;return}
  portFollow.hidden=portfolioState!==1;
  const on=following.some(x=>personKey(x)===personKey(portRef));
  portFollow.textContent=on?'✓ 已关注':'+ 关注';
  portFollow.classList.toggle('on',on);
 }
 function togglePortFollow(){
  if(!portRef||prefs.private)return;
  toggleFollow(portRef);
  syncPortFollow();
  const on=following.some(x=>personKey(x)===personKey(portRef));
  notify(on?'已关注 '+portRef.value:'已取消关注');
 }
 function openPortMenu(){
  portMenuBox.replaceChildren();
  portMenuBox.append(node('div','sheetMenuTitle',(portCreator?.value||'作者')+' 作品集 · 更多'));
  const addItem=(lbl,fn,accent=false)=>{
   const b=button(lbl,()=>{portMenu.close();fn()});
   if(accent)b.className='accent';
   portMenuBox.append(b);
  };
  if(portRef?.url)addItem('在浏览器打开官网个人页 ↗',()=>window.open(portRef.url,'_blank','noopener'),true);
  if(portCreator)addItem('进入完整作者主页',()=>openFullAuthorPage());
  if(portCreator?.value)addItem('按关键词搜索相关视频',()=>{exit();input.value=portCreator.value;$('header form').requestSubmit()});
  addItem('返回正常竖屏播放',()=>setPortfolioState(0));
  addItem('取消',()=>{});
  portMenu.showModal();
 }
 function openFullAuthorPage(){
  const it=activeItem();if(!it||!portCreator)return;
  setPortfolioState(0);
  authorReturn={list:[...vList],index:vIndex,order:vOrder,personal:vPersonal,query:vQuery,filter:vFilter,page:vPage,pageUrl:it.page};
  active=false;
  body.classList.remove('verticalMode');
  topBar.hidden=info.hidden=true;
  if(window.pgoVideo?.suspend){viewer.hidden=true;window.pgoVideo.suspend();sync()}
  else stopPlayback();
  returnBar.hidden=false;
  if(portCreator.url&&profileRef(portCreator.url))openProfile(portCreator.url);
  else openProfile(portCreator.value,portCreator.label==='频道'?'channels':'model');
 }
 function setPortfolioState(st){
  portfolioState=st;
  body.classList.toggle('vPortfolioOpen',st===1);
  body.classList.toggle('vPortfolioCollapsed',st===2);
  exitBtn.hidden=st!==0;
  portTop.hidden=st===0;
  sheet.hidden=st!==1;
  portExpand.hidden=st!==2;
  portMore.hidden=st!==1;
  syncPortFollow();
  window.pgoVideo?.layout?.();
  setTimeout(()=>window.pgoVideo?.layout?.(),60);
 }
 function switchPortTab(tab){
  portTab=tab;
  segAll.classList.toggle('on',tab==='all');
  segRel.classList.toggle('on',tab==='related');
  if(tab==='related'&&!portRel.length)loadPortRelated();
  else renderPortGrid();
 }
 function renderPortGrid(){
  const items=portTab==='all'?portAll:portRel;
  const curPage=activeItem()?.page||'';
  segAll.textContent=portAll.length?'全部作品 ('+portAll.length+')':'全部作品';
  segAll.classList.toggle('on',portTab==='all');
  segRel.classList.toggle('on',portTab==='related');
  sheetMore.hidden=!(portTab==='all'&&portHasMore);
  sheetMore.disabled=portBusy;
  if(!items.length){
   sheetGrid.replaceChildren();
   sheetStatus.textContent=portBusy?'正在加载作品集…':(portTab==='all'?'暂未获取到公开作品':'暂无相关作品');
   sheetStatus.hidden=false;
   return;
  }
  sheetStatus.hidden=true;
  sheetGrid.replaceChildren(...items.map(item=>{
   const cardEl=node('button','vSheetCard','');
   const isNow=item.page===curPage;
   if(isNow)cardEl.classList.add('playing');
   const poster=node('div','vSheetPoster','');
   if(!prefs.private)mountCover(poster,item);
   if(isNow)poster.append(node('i','vNowBadge','播放中'));
   if(item.duration)poster.append(node('span','vDurBadge',item.duration));
   const ttl=node('div','vSheetTitle',prefs.private?'已隐藏标题':(item.title||'未命名视频'));
   const sub=node('div','vSheetSub',[item.views?item.views+'次播放':'',item.date||''].filter(Boolean).join(' · '));
   cardEl.append(poster,ttl,sub);
   cardEl.onclick=()=>playFromPortfolio(item);
   return cardEl;
  }));
 }
 function playFromPortfolio(item){
  if(activeItem()?.page===item.page){setPortfolioState(2);return}
  const idx=vList.findIndex(x=>x.page===item.page);
  if(idx>=0){vIndex=idx}
  else{vList.splice(vIndex+1,0,item);vIndex++}
  openInput(item.page,item.raw);
  paintMeta();
  renderPortGrid();
  preloadNext();
  window.pgoVideo?.layout?.();
 }
 async function loadPortMore(){
  if(!portRef||portBusy)return;
  portBusy=true;sheetMore.disabled=true;
  if(!portAll.length){sheetStatus.textContent='正在加载作品集…';sheetStatus.hidden=false}
  try{
   const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),12000);
   const res=await getProfilePage(portRef,portPage,ctrl.signal,[]);
   clearTimeout(tm);
   const seen=new Set(portAll.map(x=>x.page));
   const fresh=(res.items||[]).filter(x=>!seen.has(x.page));
   portAll.push(...fresh);
   portHasMore=(res.hasMore!==false)&&fresh.length>0;
   if(fresh.length)portPage++;
  }catch{
   if(!portAll.length)notify('加载作品集失败，可切换相关作品查看');
  }finally{
   portBusy=false;renderPortGrid();
  }
 }
 async function loadPortRelated(){
  if(!portCreator?.value||portBusy)return;
  portBusy=true;sheetStatus.textContent='正在加载相关作品…';sheetStatus.hidden=false;
  try{
   const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),10000);
   const data=await readList({q:portCreator.value,page:1,sort:'mostviewed'},ctrl.signal,[]);
   clearTimeout(tm);
   portRel=normalize(data);
  }catch{portRel=[]}
  finally{portBusy=false;renderPortGrid()}
 }
 function cur(){return vList[vIndex]}
 function activeItem(){
  const it=cur();if(!it)return null;
  return currentItem?.page===it.page?currentItem:it;
 }
 function paintMeta(){
  const it=activeItem();if(!it)return;
  const raw=it.raw||{};
  const vk=videoKey(it.page);
  let creator=owner(raw);
  if(!creator&&vk&&creatorCache.has(vk)){
   creator=creatorCache.get(vk);
   if(creator)applyCreator(it,creator);
  }
  const missing=vk&&creatorCache.has(vk)&&!creator;
  const cName=creator?.value||(missing?'未标注作者':'正在获取作者…');
  const authorLine=creator?('@'+cName+'  ›'):cName;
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
  const found=owner(updated.raw||{});
  if(found)cacheCreator(videoKey(updated.page),found);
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
  else if(act==='download')quickDownload(it);
 }
 async function fetchMore(playFirst=false){
  if(vBusy||vSource==='static')return;vBusy=true;
  try{
   const seen=new Set(vList.map(x=>x.page));
   let added=[];
   const requestQ=vSource==='home'&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:vQuery;
   if(vSource==='home'&&window.pgoRecs){
    const res=await window.pgoRecs.batch({order:vOrder,n:vPage,personal:vPersonal&&!prefs.private,q:requestQ,period:advFilter.time,action:vPage===1?'open':'next',previous:vList.length?{all:vList}:null,signal:new AbortController().signal,trace:[]});
    added=res.all.filter(x=>!seen.has(x.page)&&!hiddenByPreference(x.raw)&&!hiddenByAdvancedFilter(x));
    if(added.length){
     if(homeCache&&homeCache.order===vOrder&&homeCache.personal===(vPersonal&&!prefs.private)){
      const hSeen=new Set(homeCache.all.map(x=>x.page));
      homeCache.all.push(...added.filter(x=>!hSeen.has(x.page)));
     }
    }
   }else if(vSource==='profile'&&vFilter?.profile){
    const res=await getProfilePage(vFilter,vPage,new AbortController().signal,[]);
    added=res.items.filter(x=>!seen.has(x.page));
   }else if(vSource==='filter'||vSource==='search'){
    const args={q:requestQ,page:vPage,sort:vOrder,...(advFilter.time?{period:advFilter.time}:{}),...(vFilter?.kind?{kind:vFilter.kind,value:vFilter.value}:{})};
    const data=await readList(args,new AbortController().signal,[]);
    let items=normalize(data);
    if(vFilter){const matched=items.filter(x=>matches(x.raw,vFilter));if(matched.length||vFilter.author)items=matched}
    added=items.filter(x=>!seen.has(x.page)&&!hiddenByAdvancedFilter(x));
   }
   if(added.length){vList.push(...added);vPage++}
  }catch{if(!vList.length)notify('加载视频失败，请重试')}
  finally{vBusy=false}
  if(playFirst&&vList.length)playCurrent();
  else if(active)preloadNext();
 }
 function preloadNext(){
  if(!active)return;
  // Prefetch author metadata for current + next 2 items in parallel (non-blocking)
  for(const item of vList.slice(vIndex,vIndex+3))ensureCreator(item);
  if(prefs.private)return;
  const ids=vList.slice(vIndex+1,vIndex+4).map(x=>videoKey(x.page)).filter(Boolean);
  if(ids.length)try{window.pgoVideo?.preload?.(ids)}catch{}
 }
 function playCurrent(){
  const it=cur();if(!it)return;
  body.classList.add('verticalMode');
  openInput(it.page,it.raw);
  topBar.hidden=info.hidden=false;
  paintMeta();
  ensureCreator(it);
  window.pgoVideo?.layout?.();
  if(vIndex+3>=vList.length)fetchMore(false);
  preloadNext();
 }
 function currentFeedPool(){
  if(section==='favorites')return typeof orderedFolderItems==='function'?orderedFolderItems(folders[selected]):[...(folders[selected]?.items||[])];
  if(section==='recent')return [...recent];
  if(section==='queue')return [...queue];
  if(activeFilter?.profile&&profileItems.length)return [...profileItems];
  if(homeCache?.all?.length)return homeCache.all.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
  if(listCache?.all?.length)return listCache.all.filter(i=>!hiddenByAdvancedFilter(i));
  return [];
 }
 function enterFromCurrent(){
  const pool=currentFeedPool();
  if(pool.length){enter(pool,0);return}
  const inHome=['discover','forYou'].includes(section)&&!query&&!activeFilter;
  if(inHome){enter();return}
  notify('当前列表暂无可播放视频');
 }
 function detectSource(){
  if(['favorites','recent','queue','followingFeed'].includes(section))return 'static';
  if(activeFilter?.profile)return 'profile';
  if(activeFilter?.kind||activeFilter?.author)return 'filter';
  if(query)return 'search';
  return 'home';
 }
 function enter(seedItems,startIdx=0){
  authorReturn=null;returnBar.hidden=true;
  active=true;
  vSource=detectSource();
  vOrder=sort.value||'weekly';vPersonal=vSource==='home'&&!!personalized&&!prefs.private;
  vQuery=vSource==='search'?query:'';
  vFilter=(vSource==='profile'||vSource==='filter')?activeFilter:null;
  vPage=Math.max(1,page)+1;
  try{window.pgoVideo?.preload?.([])}catch{}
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
  setPortfolioState(0);
  active=false;authorReturn=null;returnBar.hidden=true;
  body.classList.remove('verticalMode');
  topBar.hidden=info.hidden=true;
  stopPlayback();
  if(homeCache)refreshHome();
 }
 async function openAuthor(){
  const it=activeItem();if(!it||authorFetching)return;
  let creator=owner(it.raw||{});
  if(!creator){
   const vk=videoKey(it.page);
   if(vk&&creatorCache.has(vk)){
    creator=creatorCache.get(vk);
    if(creator){applyCreator(it,creator);paintMeta()}
   }else{
    authorFetching=true;notify('正在读取作者信息…');
    try{creator=await ensureCreator(it)}
    finally{authorFetching=false}
   }
  }
  if(!creator){notify('该视频未提供公开作者作品集');return}
  const sameAuthor=portCreator&&portCreator.value===creator.value&&portAll.length>0;
  portCreator=creator;
  let ref=creator.url&&profileRef(creator.url);
  if(!ref){
   const slug=creator.value.normalize('NFKC').toLowerCase().replace(/^@/,'').replace(/\s+/g,'-');
   ref=makeProfile(creator.label==='频道'?'channels':'model',slug);
   ref.value=creator.value;
  }
  portRef=ref;
  portAvatar.textContent=Array.from(creator.value||'P')[0];
  portTitle.textContent=creator.value+' 作品集';
  setPortfolioState(1);
  if(!sameAuthor){
   portAll=[];portRel=[];portPage=1;portHasMore=false;portTab='all';
   renderPortGrid();
   loadPortMore();
  }else{
   renderPortGrid();
  }
 }
 function portfolioAction(act){
  if(!active)return;
  if(act==='collapse'&&portfolioState===1)setPortfolioState(2);
  else if(act==='expand'&&portfolioState===2)setPortfolioState(1);
  else if(act==='exit'&&portfolioState>0)setPortfolioState(0);
 }
 function resumeFromAuthor(){
  if(!authorReturn)return;
  const saved=authorReturn;authorReturn=null;returnBar.hidden=true;
  active=true;vList=saved.list;vIndex=saved.index;
  vOrder=saved.order;vPersonal=saved.personal;vQuery=saved.query;vFilter=saved.filter;vPage=saved.page;
  syncTabs();
  if(window.pgoVideo?.isSuspended?.()&&currentItem?.page===saved.pageUrl){
   viewer.hidden=false;
   body.classList.add('verticalMode');
   topBar.hidden=false;
   window.pgoVideo.resume();
   sync();
   paintMeta();
  }else{
   playCurrent();
  }
 }
 function abandonSuspended(){
  if(!authorReturn)return;
  authorReturn=null;returnBar.hidden=true;
  if(window.pgoVideo?.isSuspended?.())stopPlayback();
 }
 dock.addEventListener('click',abandonSuspended);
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
   if(portfolioState>0){
    if(Math.abs(dx)>Math.abs(dy)&&dx>65)setPortfolioState(0);
   }else{
    if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>58)swipe(dy<0?'next':'prev');
    else if(Math.abs(dx)>Math.abs(dy)&&dx<-65)swipe('author');
   }
  }else if(authorReturn&&!$('#feed').hidden&&Math.abs(dx)>Math.abs(dy)&&dx>65){
   resumeFromAuthor();
  }
 },{passive:true});
 return {enter,enterFromCurrent,openItem,exit,swipe,action,portfolioAction,inPortfolio:()=>active&&portfolioState>0,onMetaUpdated,doubleLike:()=>toggleCurrentLike(false),resumeFromAuthor,abandonSuspended,inAuthorReturn:()=>!!authorReturn};
})();
})();
