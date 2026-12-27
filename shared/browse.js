const $=s=>document.querySelector(s), stage=$('#stage'),intro=$('#intro'),msg=$('#status'),original=$('#original'),input=$('form input');
let blob,stream,anim,timer,topicController;
$('#officialSite').href=sites.get().base;
function scrollTopNow(){
 window.scrollTo?.(0,0);
 if(document.documentElement)document.documentElement.scrollTop=0;
 if(document.body)document.body.scrollTop=0;
 const m=$('main');if(m)m.scrollTop=0;
}
function clear(mode,nextPage){
 window.pgoTopicMeta?.cancel();
 if(topicController&&topicController===controller&&section!=='forYou'){
  topicController.abort();controller=null;
  window.pgoInfinite?.reset();
  $('#loading').hidden=true;grid.setAttribute('aria-busy','false');
 }
 // A late personal response must not replace the home snapshot with the newly opened panel.
 if(mode==='discover'&&personalized&&section!=='forYou'){
  controller?.abort();controller=null;window.pgoInfinite?.reset();
  $('#loading').hidden=true;grid.setAttribute('aria-busy','false');
 }
 if(mode==='discover'&&playing){if(mini)showList();else setMini(true);return}
 $('.epBack')?.remove?.();
 window.pgoVideo?.close(mode==='embed'&&(!!document.body?.classList?.contains?.('verticalMode')||!!window.pgoWarm?.prepared?.(nextPage)));
 window.pgoCredits?.cancel();
 $('#downloadVideo').hidden=true;$('#watchRail').hidden=true;cinema(false);$('#previousVideo').hidden=$('#cinema').hidden=true;$('#personal').hidden=true;playing=false;currentItem=null;mini=false;
 $('#viewer').hidden=mode==='discover';$('#viewer').className='';$('#miniBar').hidden=true;
 $('#queuePage').hidden=true;
 ++detailId;$('#details').hidden=true;$('#controls').hidden=true;$('#library').hidden=true;
 stage.hidden=mode==='discover';$('#playerbar').hidden=stage.hidden;$('#feed').hidden=!stage.hidden;
 clearTimeout(timer);cancelAnimationFrame(anim);
 if(stream)stream.getTracks().forEach(t=>t.stop());
 if(blob)URL.revokeObjectURL(blob);
 stage.replaceChildren();original.hidden=true;original.removeAttribute('href');
 highlight(mode==='discover'?section:mode);
}
function home(){clear('embed');$('#starNow').hidden=$('#minimize').hidden=$('#save').hidden=$('#nextVideo').hidden=true;stage.append(intro);msg.textContent='等待输入视频链接';input.focus()}
$('#reset').onclick=()=>{input.value='';$('#pick').value='';stopPlayback();load('',1,'weekly')};
let query='',page=1,controller,savedY=0;
const grid=$('#grid'),note=$('#note'),sort=$('#sort');
function node(tag,cls,text){
 const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
}
function formatCardDate(raw){
 const s=String(raw||'').trim();
 if(!s)return '';
 const m=s.match(/^(\d{4})-(\d{2})(?:-\d{2})?/);
 if(m)return m[1]+'-'+m[2];
 return s.slice(0,10);
}
function playStatIcon(){
 const el=document.createElement('span');
 el.className='cardStatIcon';
 el.setAttribute('aria-hidden','true');
 el.innerHTML='<svg viewBox="0 0 16 14" width="12" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="1.5" width="14" height="11" rx="2.6"/><path d="M6.4 4.6L10.6 7L6.4 9.4Z" fill="currentColor" stroke="none"/></svg>';
 return el;
}
function buildCardRows(item){
 const source=sites.get(item.site||'ph');
 const metaRow=node('div','cardMetaRow','');
 const stats=node('span','cardStats','');
 const hasViews=Number.isFinite(item.views);
 const dateText=formatCardDate(item.raw?.publish_date);
 if(hasViews){
  stats.append(playStatIcon(),node('span','cardStatText',formatViews(item.views)+(dateText?' · '+dateText:'')));
 }else if(dateText){
  stats.append(node('span','cardStatText',dateText));
 }else if(item.site==='missav'){
  const hint=[...(Array.isArray(item.raw?.tags)?item.raw.tags.slice(0,2):[]),item.raw?.quality].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
  if(hint)stats.append(node('span','cardStatText',hint));
 }
 const credit=window.pgoSiteFollows?.byline(item);
 const fallbackCode=item.site==='missav'&&!credit&&!source.owner(item.raw||{})?.value?String(item.siteId||'').replace(/-(?:chinese-subtitle|uncensored-leak|english-subtitle)$/i,'').toUpperCase():'';
 const authorText=credit||source.owner(item.raw||{})?.value||fallbackCode;
 const authorEl=node('span',credit?'cardAuthor hasByline':'cardAuthor',authorText);
 metaRow.append(stats,authorEl);
 const footRow=node('div','cardFootRow','');
 const hasReason=!!(item.reason&&!prefs.private);
 const sourceLabel=hasReason?item.reason:source.displayName;
 const reasonEl=node('small',hasReason?'reason':'reason isSiteFallback',sourceLabel);
 footRow.append(reasonEl);
 return {metaRow,footRow};
}
function attachCardMenu(wrap,item){
 if(sites.get(item.site||'ph').capabilities.sourceMedia===false)return wrap;
 if(!wrap.querySelector?.('.cardMetaRow')){
  const {metaRow,footRow}=buildCardRows(item);
  wrap.append(metaRow,footRow);
 }
 window.pgoSiteFollows?.bindByline(wrap,item);
 const more=node('button','cardMore','⋯');more.type='button';more.title='更多操作';more.setAttribute('aria-label','更多操作');
 more.onclick=e=>{e?.stopPropagation?.();openCardMenu(item,wrap)};
 if(window.pgoRecs?.isLiked?.(item.page))wrap.classList.add('liked');
 const foot=wrap.querySelector?.('.cardFootRow');
 if(foot)foot.append(more);else wrap.append(more);
 return wrap;
}
function card(item,priority=false){
 const el=node('button','card',''),poster=node('div','poster','▶');
 const source=sites.get(item.site||'ph');
 const available=sites.allowed(source.id);
 if(available&&source.capabilities.sourceMedia!==false){
  if(source.capabilities.directEmbed&&!item.thumb)poster.textContent='XV · '+item.siteId;
  else if(source.capabilities.localDemo)poster.textContent='本地样例 · '+item.siteId;
  else{mountCover(poster,item,priority===true);window.pgoPreview?.(poster,item)}
 }else poster.textContent=available?source.shortName:'来源已停用';
 if(item.duration)poster.append(node('span','',item.duration));
 el.append(poster,node('div','name',item.title));
 el.onclick=()=>available&&source.capabilities.sourceMedia!==false?openInput(item.page,{...item.raw,site:source.id}):notify(available?'该来源仅供浏览测试':'请先启用此来源');
 const wrap=node('div','tile',''),add=node('button','add','');
 wrap._pgoItem=item;
 if(source.capabilities.sourceMedia===false){wrap.append(el);return wrap}
 wrap.append(el,add,starButton(item));
 add.onclick=()=>toggleQueue(item);setAdd(add,item);
 return wrap;
}
function assetCard(item){
 const tile=card(item);
 tile.children[0].append(node('small','assetSource',sites.get(item.site||'ph').shortName));
 return tile;
}
function openCardMenu(item,tile){
 const dlg=$('#cardMenu'),list=$('#cardMenuList');
 if(!dlg||!list||typeof dlg.showModal!=='function')return;
 $('#cardMenuTitle').textContent='操作';
 list.replaceChildren();
 const creator=sites.get(item.site||'ph').owner(item.raw||{})?.value;
 const firstTag=names(item.raw||{},'tags[]')[0]||names(item.raw||{},'categories[]')[0];
 const head=node('div','cardMenuHead',''),thumbBox=node('div','cardMenuThumb','▶'),metaBox=node('div','cardMenuMeta','');
 if(!prefs.private&&item.thumb){
  const im=new Image();im.alt='';im.referrerPolicy='no-referrer';im.src=item.thumb;im.onerror=()=>im.remove();
  thumbBox.replaceChildren(im);
 }
 metaBox.append(node('b','',prefs.private?'视频标题已隐藏':item.title||'未命名视频'),
  node('small','',[prefs.private?'':creator,item.duration,Number.isFinite(item.views)?formatViews(item.views)+' 播放':''].filter(Boolean).join(' · ')));
 head.append(thumbBox,metaBox);
 list.append(head);

 const starred=folders.some(f=>contains(f,item));
 const queued=indexOfItem(item)>=0;
 const likedNow=!!window.pgoRecs?.isLiked?.(item.page);
 const lessBtn=tile?.querySelector?.('.lessLike');
 if(!prefs.private&&sites.belongs(item)&&window.pgoRecs?.toggleLike){
  const fbTitle=node('div','menuSectionTitle','推荐反馈（下批推荐生效）');
  const fbRow=node('div','menuFbRow','');
  const likeBtn=node('button','menuFbBtn like'+(likedNow?' on':''),'');likeBtn.type='button';
  likeBtn.append(node('b','',likedNow?'♥ 已喜欢':'♡ 喜欢此类'),node('small','',likedNow?'点击取消喜欢':'增加同类推荐'));
  likeBtn.onclick=()=>{
   dlg.close();
   const on=window.pgoRecs.toggleLike(item);
   tile?.classList?.toggle('liked',on);
   syncButtons();notify(on?'已喜欢 · 将优先推荐同类内容':'已取消喜欢');
  };
  fbRow.append(likeBtn);
  if(lessBtn){
   const noBtn=node('button','menuFbBtn nope','');noBtn.type='button';
   noBtn.append(node('b','','✕ 不感兴趣'),node('small','','立即隐藏并降权同类'));
   noBtn.onclick=()=>{dlg.close();lessBtn.click()};
   fbRow.append(noBtn);
  }
  list.append(fbTitle,fbRow);
 }
 const quickTitle=node('div','menuSectionTitle','媒体操作');
 const grid4=node('div','menuGrid4','');
 function makeTile(iconTxt,label,cls,fn,isSvg=false){
  const b=node('button','menuTile'+(cls?' '+cls:''),'');b.type='button';
  const ic=node('i','',isSvg?'':iconTxt);
  if(isSvg)ic.innerHTML=iconTxt;
  b.append(ic,node('span','',label));
  b.onclick=()=>{dlg.close();fn()};
  return b;
 }
 grid4.append(
  makeTile(starred?'★':'☆',starred?'已收藏':'收藏',starred?'on':'',()=>choose(item)),
  makeTile(queued?'✓':'＋',queued?'移出队列':'加入队列',queued?'on':'',()=>toggleQueue(item))
 );
 if(window.pgoSiteFollows?.canShowPeople(item)){
  grid4.append(makeTile('◎','视频署名','peopleAction',()=>window.pgoSiteFollows.showPeople(item)));
 }
 if(canDownloadItem(item)){
  grid4.append(makeTile('↓','下载视频','',()=>showDownloads(item)));
 }
 if(platform.mobile&&sites.get(item.site).capabilities.verticalFeed&&window.pgoVertical?.openItem){
  grid4.append(makeTile('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 9.2 15 12l-4.5 2.8Z" fill="currentColor" stroke="none"/></svg>','竖屏看','on',()=>window.pgoVertical.openItem(item),true));
 }
 list.append(quickTitle,grid4);

 const blockList=node('div','menuBlockList','');
 if(!prefs.private&&sites.belongs(item)&&sites.get().capabilities.localRanking&&window.pgoRecs?.portalPeople){
  for(const f of window.pgoRecs.portalPeople(item)){
   const b=node('button','menuBlockBtn danger','');b.type='button';
   b.append(node('b','','屏蔽'+f.label+' · '+f.value),node('small','',f.profile));
   b.onclick=()=>{
    dlg.close();
    if(!window.pgoRecs.blockPerson(f)){notify('该主页已在屏蔽列表中');return}
    tile?.remove();
    if(homeCache)refreshHome();else if(listCache)renderFilteredList();
    notify('已屏蔽 · '+f.value);
   };
   blockList.append(b);
  }
 }else if(!prefs.private&&sites.belongs(item)&&window.pgoRecs?.addBlock&&creator){
  const b=node('button','menuBlockBtn danger','');b.type='button';
  b.append(node('b','','屏蔽作者 · '+creator),node('small','','不再在首页与推荐中展示该上传者的视频'));
  b.onclick=()=>{
   dlg.close();
   if(window.pgoRecs.addBlock('authors',creator)){
    tile?.remove();if(homeCache)refreshHome();else if(listCache)renderFilteredList();
    notify('已屏蔽作者：'+creator);
   }else notify('该作者已在屏蔽列表中');
  };
  blockList.append(b);
 }
 if(!prefs.private&&sites.belongs(item)&&window.pgoRecs?.addBlock&&firstTag){
  const b=node('button','menuBlockBtn','');b.type='button';
  b.append(node('b','','屏蔽标签 · '+firstTag),node('small','','从首页与为你推荐中过滤此标签内容'));
  b.onclick=()=>{
   dlg.close();
   if(window.pgoRecs.addBlock('tags',firstTag)){
    tile?.remove();if(homeCache)refreshHome();else if(listCache)renderFilteredList();
    notify('已屏蔽标签：'+firstTag);
   }else notify('该标签已在屏蔽列表中');
  };
  blockList.append(b);
 }
 if(blockList.children.length){
  list.append(node('div','menuSectionTitle','减少此类推荐'),blockList);
 }
 dlg.onclick=e=>{if(e.target===dlg)dlg.close()};
 dlg.showModal();
}
$('#cardMenuClose')?.addEventListener('click',()=>$('#cardMenu')?.close?.());
const backTopBtn=$('#backTop');
if(backTopBtn&&typeof window.addEventListener==='function'){
 const syncBackTop=()=>{backTopBtn.hidden=(typeof scrollY==='number'?scrollY:0)<560||(playing&&!mini)};
 window.addEventListener('scroll',syncBackTop,{passive:true});
 backTopBtn.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
}
let listTrace=[],homeCache=null,savedHome=null,homeNeedsReload=false,listCache=null;
const advFilter={time:'',duration:'',quality:'',version:'',cast:''};
const localDiscovery=()=>['eporner','xv','jable','missav'].includes(sites.get().id);
const localFilters=()=>localDiscovery()||!!activeFilter?.profile||!!activeFilter?.author||section==='followingFeed';
const xvResults=()=>sites.get().id==='xv'&&!!(query||activeFilter?.kind);
const localOrders={views:'播放量↓',shortest:'时长↑',longest:'时长↓'};
function sortedXvItems(source,key){
 const direction=key==='shortest'?1:-1;
 return source.map(item=>({item,n:key==='views'?item.views:parseDurationSec(item.duration)}))
  .sort((a,b)=>Number.isFinite(a.n)&&Number.isFinite(b.n)?direction*(a.n-b.n):Number.isFinite(b.n)-Number.isFinite(a.n))
  .map(entry=>entry.item);
}
function orderXvResults(){
 if(!xvResults()||!listCache)return;
 const key=sort.value,source=listCache.source||listCache.all;
 if(!localOrders[key]){listCache.all=source;delete listCache.source;return}
 // An explicit change sorts all loaded pages. Keep their original order for reset.
 listCache.source=source;
 listCache.all=sortedXvItems(source,key);
}
function parseDurationSec(text){
 if(typeof text!=='string'&&typeof text!=='number')return null;
 const s=String(text).trim().normalize('NFKC');
 if(/^\d+(?:\.\d+)?$/.test(s))return +s>0&&Number.isFinite(+s)?+s:null;
 const unit=s.match(/^(?:PT)?(?:(\d+)\s*(?:h(?:ours?)?|小时|时)\s*)?(?:(\d+)\s*(?:m(?:in(?:ute)?s?)?|分钟|分)\s*)?(?:(\d+(?:\.\d+)?)\s*(?:s(?:ec(?:ond)?s?)?|秒))?$/i);
 if(unit)return (+unit[1]||0)*3600+(+unit[2]||0)*60+(+unit[3]||0)||null;
 if(!/^\d+(?::[0-5]?\d){1,2}$/.test(s))return null;
 return s.split(':').reduce((a,b)=>a*60+Number(b),0)||null;
}
function hdStatus(v){
 if(!v||typeof v!=='object')return null;
 const hd=/(?:^|\b|[x×])(?:(?:720|1080|1440|2160|4320)(?:p(?:\d{2,3})?)?|[248]k|[fu]?hd)\b|高清/i;
 const q=String(v.quality?.max??v.max_quality??v.quality?.available??v.quality??'');
 if(hd.test(q))return true;
 if(/\b(?:(?:144|240|360|480|540|576)p?|sd)\b|标清/i.test(q))return false;
 for(const flag of [v.hd,v.is_hd,v.video_hd]){
  if([true,1,'1','true'].includes(flag))return true;
  if([false,0,'0','false'].includes(flag))return false;
 }
 if(names(v,'tags[]').some(tag=>hd.test(tag)))return true;
 if(!['xv','eporner','jable','missav'].includes(v.site)&&hd.test([v.title,...names(v,'categories[]')].join(' ')))return true;
 return null;
}
function publishedMillis(raw){
 const value=raw?.publish_date||raw?.datePublished||raw?.uploadDate||raw?.added;
 if(!value)return NaN;
 if(/^\d{10}(?:\d{3})?$/.test(value))return +value*(String(value).length===10?1000:1);
 return Date.parse(String(value).replace(/^(\d{4}-\d\d-\d\d) /,'$1T'));
}
function syncDiscoveryControls(){
 const local=localDiscovery(),xv=xvResults(),site=sites.get(),filterLocal=localFilters();
 const rows=activeFilter?.profile?profileItems:(homeCache||listCache)?.all||[];
 const time=$('#filterTime'),quality=$('#filterQuality'),duration=$('#filterDuration');
 const setLabel=(opt,text)=>{if(opt.textContent!==text)opt.textContent=text};
 const letter=$('#letter');
 if(local&&!letter.querySelector('option[value="*"]')){
  const all=node('option','','全部首字母');all.value='*';letter.prepend(all);
 }
 if(letter.options[0]?.value==='*')letter.options[0].hidden=!local;
 if(!local&&(!letter.value||letter.value==='*'))letter.value='a';
 if(xv&&!sort.querySelector('option[value="views"]')){
  for(const [value,label] of Object.entries(localOrders)){
   const opt=node('option','',label);opt.value=value;sort.append(opt);
  }
 }
 setLabel(sort.options[0],xv?'站点顺序':'相关度');
 setLabel(sort.options[3],site.id==='eporner'?'评分最高':'精选');
 for(const opt of [...sort.options].slice(1)){
  const sourceOrder=!localOrders[opt.value];
  opt.hidden=sourceOrder?xv:!xv;
  opt.disabled=opt.hidden||(!sourceOrder&&!rows.some(i=>Number.isFinite(opt.value==='views'?i.views:parseDurationSec(i.duration))));
 }
 sort.setAttribute('aria-label',xv?'当前列表排序':'排序');
 const timeLabels=['全部时间','近 24 小时','近 7 天','近 30 天'];
 timeLabels.forEach((s,i)=>setLabel(time.options[i],s));
 time.options[4].hidden=filterLocal&&advFilter.time!=='alltime';
 quality.hidden=!!site.capabilities.localDemo;
 let hint=$('#localFilterHint');
 if(!filterLocal){
  if(hint)hint.hidden=true;
  time.disabled=duration.disabled=quality.disabled=false;return;
 }
 if(!hint){
  hint=node('small','','');hint.id='localFilterHint';hint.style.flexBasis='100%';$('#advFilters').append(hint);
 }
 hint.hidden=false;
 time.disabled=!advFilter.time&&!rows.some(i=>Number.isFinite(publishedMillis(i.raw)));
 duration.disabled=!advFilter.duration&&!rows.some(i=>parseDurationSec(i.duration)!=null);
 quality.disabled=!advFilter.quality&&!rows.some(i=>hdStatus(i.raw)!=null);
 const unavailable=[time.disabled?'日期':'',duration.disabled?'时长':'',quality.disabled?'高清':''].filter(Boolean);
 setLabel(hint,'仅筛选已加载的视频，缺少标注的项目会被排除。'+
  (unavailable.length?'当前列表无可用的'+unavailable.join('、')+'标注。':''));
}
if(platform.mobile&&window.MutationObserver)new MutationObserver(syncDiscoveryControls).observe(grid,{childList:true});
function matchesMissavVersion(item,ver){
 if(!ver||item?.site!=='missav')return true;
 const raw=item.raw||item,sid=String(item.siteId||raw.siteId||'');
 if(raw.maVerifiedVersion===ver)return true;
 const tags=Array.isArray(raw.tags)?raw.tags:[];
 const title=String(item.title||raw.title||'');
 if(ver==='uncensored-leak'){
  if(/-uncensored(?:-leak)?$/i.test(sid))return true;
  if(/^(?:fc2(?:-ppv)?-|1pondo[-_]|carib|10musume[-_]|pacopacomama[-_]|heyzo[-_]|tokyo-hot[-_]|kin8|smbd[-_]|cwpbd[-_]|lafbd[-_]|mkbd[-_]|gachi[-_]|mydv[-_]|rhj[-_]|sky[-_]|cw3d|s2mbd|laforgirl|mesubuta|nyoshin|unkotare)/i.test(sid))return true;
  if(/^\d{6}[-_]\d{2,3}(?:[-_]|$)/.test(sid)||/^[nk]\d{4}(?:$|[-_])/i.test(sid))return true;
  if(tags.some(t=>/无码|無碼|无修正|無修正|马赛克破坏|馬賽克破壞|uncensored|leak|破解/i.test(t)))return true;
  if(/无码|無碼|无修正|無修正|马赛克破坏|馬賽克破壞|uncensored|流出|破解/i.test(title))return true;
  return false;
 }
 if(ver==='chinese-subtitle'){
  if(/-chinese-subtitle$/i.test(sid))return true;
  if(tags.some(t=>/中文字幕|中文/i.test(t)))return true;
  if(/中文字幕/i.test(title))return true;
  return false;
 }
 return true;
}
function hiddenByMissavVersion(item){
 if(item?.site!=='missav'||!advFilter.version)return false;
 return !matchesMissavVersion(item,advFilter.version);
}
function hiddenByAdvancedFilter(item){
 if(window.pgoRecs?.isBlocked?.(item)&&!activeFilter?.profile)return true;
 if(hiddenByMissavVersion(item))return true;
 if(advFilter.duration){
  const sec=parseDurationSec(item.duration);
  if(sec==null)return true;
  if(advFilter.duration==='short'&&sec>=300)return true;
  if(advFilter.duration==='medium'&&(sec<300||sec>=900))return true;
  if(advFilter.duration==='long'&&(sec<900||sec>=1800))return true;
  if(advFilter.duration==='xl'&&sec<1800)return true;
 }
 if(advFilter.quality==='hd'&&!hdStatus(item.raw))return true;
 if(advFilter.time&&advFilter.time!=='alltime'){
  const t=publishedMillis(item.raw),age=Date.now()-t;
  if(!Number.isFinite(t))return localFilters();
  return age<0||age>({daily:1,weekly:7,monthly:30}[advFilter.time])*86400000;
 }
 return false;
}
function updateFilterBadge(){
 const isMa=sites.get().id==='missav';
 const maVer=isMa&&advFilter.version?(advFilter.version==='chinese-subtitle'?'中文字幕':'无码流出'):'';
 const maCast=isMa&&advFilter.cast?(advFilter.cast==='individual'?'单人作品':'多人作品'):'';
 const count=[advFilter.time,advFilter.duration,advFilter.quality].filter(Boolean).length+(maVer?1:0)+(maCast?1:0);
 const combo=count===2&&maVer&&maCast?(maVer.slice(0,2)+'/'+maCast.slice(0,2)):'';
 const singleLabel=maCast||maVer;
 $('#filterToggle').textContent=combo?'筛选 · '+combo:count===1&&singleLabel?'筛选 · '+singleLabel:count?'筛选 · '+count:'筛选';
 $('#filterToggle').classList.toggle('activeFilter',count>0);
 $('#filterReset').disabled=!count;
}
function renderFilteredList(){
 if(!listCache)return;
 if(listCache.render)return listCache.render();
 const all=listCache.all,shown=all.filter(i=>!hiddenByAdvancedFilter(i));
 const removed=all.length-shown.length;
 grid.replaceChildren(...shown.map((item,i)=>attachCardMenu(card(item,i<4),item)));syncButtons();
 note.textContent=shown.length?'本页 '+shown.length+' 个视频'+(removed?' · 高级筛选已隐藏 '+removed+' 条':''):
  removed?'本页 '+removed+' 条视频均不符合当前高级筛选条件，可翻页或调整筛选。':
  page>1?'本页没有结果，请返回上一页。':'没有找到视频，请尝试其他关键词或排序。';
 if(listCache.simple)note.textContent+=' · 已使用精简请求';
 if(listCache.source)note.textContent+=' · 新加载的每页单独排序';
 window.pgoInfinite?.sync?.();
}
function hiddenByPreference(v){
 if(prefs.mode==='all'||(prefs.mode==='custom'&&!prefs.hideMM&&!prefs.hideFF))return false;
 const text=[v.title,v.orientation,v.sexual_orientation,v.sexualOrientation,v.category,v.content_type,...names(v,'tags[]'),...names(v,'categories[]'),
  typeof v.tags==='string'?v.tags:'',typeof v.categories==='string'?v.categories:'']
  .filter(x=>typeof x==='string').join(' | ').normalize('NFKC').toLowerCase().replace(/[_-]+/g,' ');
 const ff=/\b(?:lesbians?|lesbo|girl on girl|woman on woman|f4f|wlw)\b|女同(?!学|事|桌|伴|行)|百合向|レズビアン/.test(text);
 const mm=/\b(?:gays?|man on man|male on male|boy on boy|m4m|mlm)\b|男同(?!学|事|桌|伴|行)|ゲイ/.test(text);
 const marked=val=>[true,1,'1','true'].includes(val);
 const gay=mm||marked(v.is_gay);
 const lesbian=ff||marked(v.is_lesbian);
 const trans=/\b(?:transgender|trans|transsexual|transwoman|transman|mtf|ftm)\b|跨性[别別]|トランスジェンダー/.test(text)||marked(v.is_transgender)||marked(v.is_trans);
 switch(prefs.mode){
  case 'straight':return gay||lesbian||trans;
  case 'gay':return !gay;
  case 'lesbian':return !lesbian;
  case 'transgender':return !trans;
  default:return (prefs.hideMM&&gay)||(prefs.hideFF&&lesbian);
 }
}
function homeTile(item,eager=false){
 const tile=attachCardMenu(card(item,eager),item);
 if(homeCache?.batch||sites.get().capabilities.localRanking)window.pgoRecs?.decorate(tile,item);
 return tile;
}
function refreshHome(){
 if(!homeCache)return;
 const {all,fallback,simple,weeklyPage}=homeCache;
 let shown=all.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
 const removed=all.length-shown.length;
 $('#match').textContent=personalized?'按本站兴趣推荐 · '+(platform.mobile?'下拉刷新可换一批':'刷新可换一批'):'';
 if(personalized&&!homeCache.batch)shown=rankLocal(shown);
 if(homeCache.batch&&!homeCache.topic&&!homeCache.personId)window.pgoRecs?.rememberShown?.(shown);
 window.desktopUI?.home(shown);
 grid.replaceChildren(...shown.map((item,i)=>homeTile(item,i<4)));syncButtons();
 $('#next').disabled=homeCache.hasMore===false||page>=999;
 const prefix=homeCache.categoryOnly?'XV 首页只有分类入口，已显示最新发布 · ':homeCache.usedLatest?'XV 首页跳转循环，已显示最新发布 · ':fallback?'本周热门为空，已切换至最新发布 · ':weeklyPage?'公开周榜 · ':'';
 note.textContent=prefix+(shown.length?'本页 '+shown.length+' 个视频'+(removed?' · 已筛除 '+removed+' 条':''):
 '本页 '+removed+' 条视频均被筛除，可翻到下一页或调整内容筛选。')+(simple?' · 已使用精简请求':'');
 if(prefs.mode==='straight')note.textContent+=' · 包含未标注类型的视频';
 $('#reportPreview').hidden=true;
 window.pgoInfinite?.sync?.();
 if(!localDiscovery()&&!shown.length&&removed>0&&(advFilter.duration||advFilter.quality||advFilter.time)&&prefs.infinite!==false){
  const live=sites.capture(),cache=homeCache;setTimeout(()=>{if(live()&&cache===homeCache&&!grid.children.length)window.pgoInfinite?.more?.()},120);
 }
}
function authorResults(all,verified,filter,trace,simple){
 const exact=new Set(verified);
 const others=all.filter(i=>!exact.has(i));
 const missing=others.filter(i=>!owner(i.raw)).length;
 const counts='作者名匹配 '+verified.length+' 条 · 缺少作者信息 '+missing+' 条 · 作者名不同 '+(others.length-missing)+' 条';
 trace.push(counts);
 $('#match').textContent=counts;
 const yes=$('#matchedTab'),no=$('#relatedTab');
 $('#authorTabs').hidden=false;
 yes.textContent='作者匹配 · '+verified.length;
 no.textContent='相关结果 · '+others.length;
 yes.disabled=!verified.length;no.disabled=!others.length;
 function display(matched){
  const rows=matched?verified:others;
  listCache={all:rows,render:()=>display(matched)};
  const shown=rows.filter(i=>!hiddenByAdvancedFilter(i));
  yes.className=matched?'primary':'';no.className=matched?'':'primary';
  $('#heading').textContent=matched?'作者匹配':'相关搜索结果';
  grid.replaceChildren(...shown.map(item=>{
   const tile=card(item);
   if(!matched)tile.append(node('small','reason',owner(item.raw)?'作者名不同':'作者信息缺失'));
   return tile;
  }));
  syncButtons();
  note.textContent=(matched?'本页有 '+shown.length+' 条作者名称匹配的结果。':
   (verified.length?'':'本页没有作者名匹配的作品。')+'以下 '+shown.length+' 条仅为关键词相关结果，不能确认属于该作者。')+(simple?' · 已使用精简请求':'');
  if(shown.length!==rows.length)note.textContent+=' · 已筛除 '+(rows.length-shown.length)+' 条';
 }
 yes.onclick=()=>display(true);no.onclick=()=>display(false);
 $('#lookupProfile').onclick=()=>openProfile(filter.url||filter.value,filter.label==='频道'?'channels':'model');
 $('#lookupStar').onclick=()=>selectFilter({kind:'stars[]',value:filter.value,label:'出演者'});
 display(verified.length>0);
}
function normalizePage(data){
 const items=normalize(data);
 if(data.videos?.length&&!items.length)throw Error('来源返回了记录，但未识别到有效视频，请检查来源格式。');
 const seen=new Set();
 return items.filter(item=>{
  const key=assetKey(item);
  if(seen.has(key))return false;
  seen.add(key);return true;
 });
}
// A home batch can span several pages after infinite scroll. Only commit a
// new cursor once the request still belongs to the current site and view.
async function nextHomeBatch(cache,from,args,signal,trace){
 const site=sites.get(),ep=site.id==='eporner';
 const seen=new Set(cache.pullSeen);
 for(const item of cache.all)seen.add(assetKey(item));
 const cursor=cache.nextPull;
 let n=cursor?.from===from?cursor.next:from+1;
 // EP supplies total_pages. XV can omit next links even when more rows exist.
 if(ep&&(cache.hasMore===false||n>999))return {end:true};
 if(n>999)n=1;
 const limit=ep||args.sort==='weekly'?3:2;
 let filtered=false;
 for(let attempt=1;attempt<=limit;attempt++,n++){
  const data=await readList({...args,page:n},signal,trace);
  if(signal.aborted)throw new DOMException('已取消','AbortError');
  if(data.usedLatest)args.sort='newest';
  const rows=normalizePage(data);
  const items=rows.filter(item=>!seen.has(assetKey(item)));
  const visible=items.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i)).length;
  trace.push(site.shortName+' 换一批 '+args.sort+' 第 '+n+' 页 · 已见 '+(rows.length-items.length)+' 条 · 新增可见 '+visible+' 条');
  if(visible)return {data,items,seen,page:n,order:args.sort};
  if(items.length&&(advFilter.duration||advFilter.time||advFilter.quality))filtered=true;
  if(n>=999||data.hasMore===false||attempt===limit){
   return {end:ep&&(n>=999||data.hasMore===false),next:n>=999?1:n+1,filtered};
  }
 }
}
function recordEmptyBatch(cache,from,result){
 if(result.filtered)cache.skippedByFilters=true;
 if(result.end){
  cache.hasMore=false;delete cache.nextPull;
  return cache.skippedByFilters?'后续页面没有符合当前筛选条件的视频':'已到最后一页';
 }
 cache.nextPull={from,next:result.next};
 return '本次没有新的可显示视频';
}
function offerFirstBatch(){
 const restart=node('button','epRestart','从第 1 页重新浏览');
 restart.type='button';
 restart.onclick=()=>load('',1,sort.value,null,personalized);
 note.append(' ',restart);
}
async function load(q,n,order,filter=null,personal=false,action='open',customTab=''){
 if(sites.get().id==='eporner'&&order==='relevance')order='newest';
 if(sites.get().id==='xv'){
  if(q||filter){if(!localOrders[order])order='relevance'}
  else if(localOrders[order]||order==='relevance')order='weekly';
 }
 portal.rememberPosition();
 const live=sites.capture();
 const toTop=()=>{if(live()&&controller===current)scrollTopNow()};
 if(q.length>200){(stage.hidden||mini?note:msg).textContent='关键词请限制在 200 个字符以内';return}
 if(filter?.profile)return loadProfile(filter,n,false);
 const {id,capabilities}=sites.get(),ep=id==='eporner';
 const rawTab=!q&&!filter?customTab:'';
 const customEntry=rawTab?window.pgoCustomTabs?.resolve?.(rawTab):null;
 const topicTab=customEntry?(customEntry.type==='topic'?customEntry.query:''):(typeof rawTab==='string'?rawTab.trim():'');
 const personTab=customEntry?.type==='person'?customEntry.person:null;
 const customId=customEntry?.id||(topicTab?'topic:'+topicTab.toLowerCase():'');
 const customLabel=customEntry?.label||topicTab;
 const wantPersonal=!!(personal&&capabilities.personalized&&!prefs.private&&!q&&!filter&&!customId);
 const batch=window.pgoRecs&&!q&&!filter&&(!!customId||capabilities.personalized&&(!capabilities.localRanking||wantPersonal));
 // Only normal portal feeds rotate raw source pages. Ranked batches own their own cursor.
 const sameHome=ep?homeCache?.epOrder===order:sites.get().id==='xv'&&savedHome?.cache===homeCache&&savedHome?.order===order;
 const previousHome=!batch&&!homeCache?.batch&&['rotate','next'].includes(action)&&!q&&!filter&&sameHome&&homeCache?.all.length
  ?{cache:homeCache,page,order}:null;
 const rotate=(action==='rotate'||ep)?previousHome:null;
 if(rotate)n=rotate.page;
 const prior=!rotate&&action==='next'&&page+1===n&&query===q&&activeFilter===filter?(homeCache||listCache):null;
 const lastHome=batch&&!query&&!activeFilter&&!homeNeedsReload&&!(prefs.private&&savedHome?.personal)&&['discover','forYou'].includes(section)
  ?savedHome:null;
 const curMaFilter=id==='missav'?((advFilter.version||'')+'|'+(advFilter.cast||'')):'';
 const previous=lastHome?.cache?.batch&&lastHome.order===order&&lastHome.personal===wantPersonal&&(lastHome.customTab||'')===customId&&(lastHome.maFilter||'')===curMaFilter?lastHome.cache:null;
 window.desktopUI?.home([]);
 resetProfileUI();
 homeNeedsReload=false;homeCache=null;listCache=null;$('#homeMode').hidden=!!q||!!filter;
 window.pgoInfinite?.reset?.();
 const requestQ=!q&&!filter&&!customId&&!['xv','jable','missav'].includes(sites.get().id)&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:q;
 const periodArg=advFilter.time&&!filter?.author&&!localDiscovery()?{period:advFilter.time}:{};
 controller?.abort();const current=controller=new AbortController();
 section=filter?.author||filter?.kind==='stars[]'?'people':filter?'browse':'discover';
 personalized=wantPersonal;
 activeCustomTab=customId;
 if(personalized||customId)section='forYou';
 $('#authorTabs').hidden=true;activeFilter=filter;
 window.pgoCustomTabs?.sync?.();
 const isPerson=filter?.author||filter?.kind==='stars[]';
 $('#profile').hidden=!isPerson;
 if(isPerson){
  updateFollowButton(filter);
  $('#avatar').textContent=Array.from(filter.value)[0].toUpperCase();
  $('#personName').textContent=filter.label+' · '+filter.value;
  $('#stats').textContent='正在核对作品信息…';
 }
 $('#profileLink').hidden=true;$('#match').textContent='';
 if(filter?.url){$('#profileLink').href=filter.url;$('#profileLink').hidden=false}
 query=q;page=n;sort.value=order;sort.options[0].hidden=sites.get().id==='eporner'||!q&&!filter;
 clear('discover');scrollTopNow();if(!rotate&&!previous)grid.replaceChildren();
 topicController=topicTab?current:null;
 $('#heading').textContent=customLabel?customLabel:personalized?'为你推荐':isPerson?'作品列表':filter?filter.label+' · '+filter.value:q?'搜索 · '+q:'推荐';
 $('#web').href=sites.get().searchUrl(q);
 $('#prev').disabled=n===1;$('#next').disabled=true;$('#page').textContent='第 '+n+' 页';
 listStarted=Date.now();listElapsed=null;
 const trace=listTrace=[];
 $('#reportPreview').hidden=true;$('#diagnose').hidden=false;$('#loading').hidden=false;grid.setAttribute('aria-busy','true');note.textContent='正在加载…';
 function keepBatch(message){
  homeCache=previousHome.cache;page=previousHome.page;sort.value=previousHome.order;
  $('#page').textContent='第 '+page+' 页';$('#prev').disabled=page===1;
  refreshHome();note.textContent=message+' · 已保留原列表';
 }
 const javSite=sites.get().id==='jable'||sites.get().id==='missav';
 const timeout=setTimeout(()=>current.abort(),javSite?95000:batch?30000:20000);
 try{
  if(batch){
   const result=await window.pgoRecs.batch({order,n,personal:wantPersonal,topic:topicTab,personTab,q:requestQ,period:advFilter.time,action,previous,signal:current.signal,trace});
   if(!live()||current!==controller)return;
   if(current.signal.aborted)throw new DOMException('请求超时','AbortError');
   // Infinite scroll and vertical playback append locally. Keep the engine's page immutable.
   homeCache={...result,all:[...result.all]};
   savedHome={cache:homeCache,page,order:sort.value||'weekly',personal:wantPersonal,customTab:customId,maFilter:curMaFilter,section};
   if(!customId)portal.rememberRanked(savedHome);
   refreshHome();scrollTopNow();window.requestAnimationFrame?.(toTop);return;
  }
  const request={q:requestQ,page:n,sort:order,...periodArg,...(filter?.kind?{kind:filter.kind,value:filter.value}:{})};
  const turn=rotate?await nextHomeBatch(rotate.cache,rotate.page,request,current.signal,trace):null;
  if(!live()||current!==controller)return;
  if(turn&&!turn.data){
   const message=recordEmptyBatch(rotate.cache,rotate.page,turn);
   trace.push(sites.get().shortName+' 换一批 · '+message);
   keepBatch(message);
   if(turn.end)offerFirstBatch();
   return;
  }
  if(turn){
   page=n=turn.page;sort.value=order=turn.order;
   $('#page').textContent='第 '+page+' 页';$('#prev').disabled=page===1;
  }
  let data=turn?.data||await readList(request,current.signal,trace);
  if(!live()||current!==controller)return;
  if(data.usedLatest)sort.value=order='newest';
  const fallback=!turn&&!q&&!filter&&n===1&&order==='weekly'&&!data.videos.length;
  if(fallback){
   note.textContent='本周热门返回 0 条，正在尝试最新发布…';
   data=await readList({q:requestQ,page:1,sort:'newest',...periodArg},current.signal,trace);
   if(!live()||current!==controller)return;
   if(data.videos.length)sort.value=order='newest';
  }
  let items=turn?.items||normalizePage(data);
  if(!turn&&sites.get().id==='missav'&&advFilter.version&&items.length&&data.hasMore!==false){
   const seenTop=new Set(items.map(assetKey));
   const countMatched=arr=>arr.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i)).length;
   let matchedNow=countMatched(items);
   for(let extra=1;extra<=2&&matchedNow<6&&data.hasMore!==false&&n+extra<=999&&!current.signal.aborted;extra++){
    try{
     const moreData=await readList({...request,page:n+extra},current.signal,trace);
     if(!live()||current!==controller)return;
     data={...moreData,videos:data.videos};
     const moreItems=normalizePage(moreData);
     let addedAny=false;
     for(const it of moreItems){
      const ak=assetKey(it);
      if(seenTop.has(ak))continue;
      seenTop.add(ak);items.push(it);addedAny=true;
     }
     page=n+extra;$('#page').textContent='第 '+page+' 页';$('#prev').disabled=page===1;
     matchedNow=countMatched(items);
     if(!addedAny)break;
    }catch{break}
   }
  }
  if(prior&&items.length){
   const seen=new Set(prior.all.map(assetKey));
   if(items.every(item=>seen.has(assetKey(item)))){
    page=n-1;$('#page').textContent='第 '+page+' 页';$('#prev').disabled=page===1;
    if(q||filter){listCache=prior;renderFilteredList()}
    else{homeCache=prior;homeCache.hasMore=false;refreshHome()}
    $('#next').disabled=true;note.textContent='来源重复返回上一页，已停止翻页并保留当前列表。';
    window.pgoInfinite?.sync();return;
   }
  }
  trace.push('解析 '+items.length+' 条');
  if(filter){
   const count=items.length;
   const verified=['eporner','xv','jable','missav'].includes(data.site)?items:items.filter(i=>matches(i.raw,filter));
   const all=items;
   const relaxed=!filter.author&&!verified.length&&count>0;
   items=relaxed?all:verified;
   if(!filter.author){
    if(localDiscovery()){
     const mode=['xv','jable','missav'].includes(data.site)&&filter.kind==='categories[]'?'分类':'关键词检索';
     $('#match').textContent=sites.get().shortName+' '+mode+' · '+count+' 条';
    }else $('#match').textContent=relaxed?'接口返回 '+count+' 条（元数据未精确标注，已展示全部结果）。':'返回 '+count+' 条，元数据匹配 '+verified.length+' 条。仅展示匹配结果。';
   }
   if(isPerson){
    const known=items.filter(x=>Number.isFinite(x.views));
    $('#stats').textContent='本页匹配 '+items.length+' 部作品'+(known.length?' · 已知播放量合计 '+known.reduce((sum,x)=>sum+x.views,0).toLocaleString('zh-CN'):'');
    const profile=filter.author&&items.map(x=>owner(x.raw)?.url).find(Boolean);
    if(profile){$('#profileLink').href=profile;$('#profileLink').hidden=false}
   }
   $('#next').disabled=data.hasMore===false||!count||n>=999;
   if(filter.author&&count){authorResults(all,verified,filter,trace,data.simple);return}
  }
  if(!q&&!filter&&items.length){
   homeCache={all:items,hasMore:data.hasMore,categoryOnly:data.categoryOnly,usedLatest:data.usedLatest,fallback,simple:data.simple,weeklyPage:data.weeklyPage};
   if(ep)homeCache.epOrder=order;
   if(data.categoryKeywords)homeCache.categoryKeywords=data.categoryKeywords;
   if(turn)homeCache.pullSeen=turn.seen;
   savedHome={cache:homeCache,page,order:sort.value||'weekly',personal:personalized,maFilter:curMaFilter,section};refreshHome();scrollTopNow();window.requestAnimationFrame?.(toTop);return
  }
  listCache={all:items,simple:data.simple,categoryKeywords:data.categoryKeywords};
  orderXvResults();
  const filtered=listCache.all.filter(i=>!hiddenByAdvancedFilter(i));
  const hiddenCount=items.length-filtered.length;
  grid.replaceChildren(...filtered.map((item,i)=>attachCardMenu(card(item,i<4),item)));syncButtons();scrollTopNow();window.requestAnimationFrame?.(toTop);
  note.textContent=filtered.length?'本页 '+filtered.length+' 个视频'+(hiddenCount?' · 高级筛选已隐藏 '+hiddenCount+' 条':''):
   hiddenCount?'本页 '+hiddenCount+' 条视频均不符合当前高级筛选条件，可翻页或调整筛选。':
   n>1?'本页没有结果，请返回上一页。':'没有找到视频，请尝试其他关键词或排序。';
  if(fallback)note.textContent=filtered.length?'本周热门为空，已切换至最新发布 · '+filtered.length+' 个视频':'本周热门和最新发布均返回 0 条，首页暂时没有可显示的视频。';
  else if(!items.length&&filter&&data.videos.length)note.textContent='接口返回了视频，但没有符合当前筛选条件的项目。';
  else if(!items.length&&!q&&!filter&&n===1)note.textContent='当前排序返回 0 条，可换一种排序重试。';
  if(data.skipped)note.textContent+=' · 已跳过 '+data.skipped+' 条无效或重复记录';
  if(data.simple)note.textContent+=" · 已使用精简请求";
  if(listCache.source)note.textContent+=' · 按当前列表排序，未标注的排在最后';
  if(!filter||['xv','jable','missav'].includes(data.site))$('#next').disabled=data.hasMore===false||!items.length||n>=999;
  window.pgoInfinite?.sync?.();
 }catch(e){
  if(current===controller)trace.push('请求未完成');
  if(current===controller&&isPerson)$('#stats').textContent='作品信息不可用';
  if(current===controller)note.textContent=e.name==='AbortError'?(wantPersonal&&!current.signal.aborted?'推荐偏好已更新，请刷新后重试。':'请求超时，请重试。'):e instanceof TypeError?'本地服务连接失败，请重新启动 PGo。':e.message;
  if(current===controller&&previousHome&&live())keepBatch(note.textContent);
  if(current===controller&&live()&&lastHome?.cache&&lastHome===savedHome&&(previous||wantPersonal)){
   const failure=note.textContent;
   listElapsed=Date.now()-listStarted;
   restoreHome();
   note.textContent=failure+' · 已保留原列表';
   $('#reportPreview').textContent=trace.join(' · ');$('#reportPreview').hidden=false;
  }
 }finally{clearTimeout(timeout);if(current===controller){listElapsed=Date.now()-listStarted;$('#loading').hidden=true;grid.setAttribute('aria-busy','false');
   if(!grid.children.length&&!homeCache&&!listCache?.all.length){
    const hint=platform.mobile&&!q&&!filter?'点击搜索左侧的剪贴板图标复制完整诊断信息。':'可点击上方「复制诊断信息」。';
    $('#reportPreview').textContent=sites.get().id==='xv'&&!q&&!filter?
     '可点「官网」核对访问状态。'+hint:(trace.length?trace.join(' · ')+'。':'')+hint;
    $('#reportPreview').hidden=false;
   }}}
}
$('#back').onclick=()=>stopPlayback();
function restoreHome(){
  window.pgoTopicMeta?.cancel();
  controller?.abort();controller=null;
  window.pgoInfinite?.reset();
  if(playing&&!mini)setMini(true);
  resetProfileUI();
  query='';activeFilter=null;listCache=null;
  homeCache=savedHome.cache;
  page=savedHome.page||1;
  sort.value=savedHome.order||'weekly';
  personalized=!!savedHome.personal;
  activeCustomTab=savedHome.customTab||'';
  section=savedHome.section||(personalized||activeCustomTab?'forYou':'discover');
  $('#homeMode').hidden=false;
  $('#heading').textContent=activeCustomTab?(window.pgoCustomTabs?.resolve?.(activeCustomTab)?.label||activeCustomTab):personalized?'为你推荐':'推荐';
  window.pgoCustomTabs?.sync?.();
  $('#page').textContent='第 '+page+' 页';
  $('#prev').disabled=page===1;
  $('#loading').hidden=true;
  showList();
  $('#authorTabs').hidden=$('#profile').hidden=true;
  $('#web').href=sites.get().base;
  grid.setAttribute('aria-busy','false');
  refreshHome();
  const live=sites.capture(),saved=savedHome,y=saved.y||0;
  const position=()=>{if(live()&&homeCache===saved.cache&&!$('#feed').hidden)window.scrollTo(0,y)};
  position();window.requestAnimationFrame?.(position);

  return;
}
function refreshCurrentList(){
 const rotate=!personalized&&!activeCustomTab&&['eporner','xv'].includes(sites.get().id)&&!query&&!activeFilter;
 if((rotate||personalized||activeCustomTab)&&!$('#loading').hidden)return;
 return load(query,1,sort.value||'weekly',activeFilter,personalized,rotate?'rotate':'refresh',activeCustomTab);
}
$('#discover').onclick=()=>{
 input.value='';
 const onHome=['discover','forYou'].includes(section)&&!query&&!activeFilter&&!$('#feed').hidden&&!(playing&&!mini);
 if(onHome){
  refreshCurrentList();
  return;
 }
 if(savedHome?.cache&&!homeNeedsReload&&!(prefs.private&&savedHome.personal))return restoreHome();
 load('',1,sort.value||'weekly',null,!prefs.private&&(personalized||section==='forYou'||!homeCache&&!sites.get().capabilities.localRanking));
};
$('#retry').onclick=()=>{
 if(window.pgoSiteFollows?.active())return window.pgoSiteFollows.refresh();
 if(section==='followingFeed'&&sites.get().id==='ph'&&typeof openFollowingUpdates==='function')return openFollowingUpdates();
 return refreshCurrentList();
};
// EP/XV expose category names and some per-video keywords, not a global tags index.
// Keep suggestions tied to the currently loaded site, never the user's other lists.
function discoveryKeywords(categories=[]){
 const counts=new Map(),seen=new Set();
 function add(s){
  if(typeof s!=='string')return;
  const value=s.replace(/\s+/g,' ').trim();
  if(!value||value.length>80||/^(?:[a-z][\w+.-]*:|\/\/|www\.)/i.test(value))return;
  const key=value.normalize('NFKC').toLowerCase();
  const term=counts.get(key)||{value,n:0};term.n++;counts.set(key,term);
 }
 for(const cache of new Set([listCache,homeCache,savedHome?.cache])){
  if(!cache)continue;
  for(const item of cache.all){
   if(!sites.belongs(item)||seen.has(item.uid)||hiddenByPreference(item.raw)||window.pgoRecs?.isBlocked?.(item))continue;
   seen.add(item.uid);
   for(const term of [...names(item.raw,'tags[]'),...names(item.raw,'categories[]')])add(term);
  }
  for(const value of cache.categoryKeywords||[])add(value);
 }
 for(const value of categories)add(value);
 return [...counts.values()].sort((a,b)=>b.n-a.n).map(t=>t.value);
}
// --- Search Focus Quick Suggestions (pinned history + hot tags) ---
(()=>{
 const form=$('header form');
 if(!form?.after||!input||typeof document.createElement!=='function')return;
 const bar=node('div','searchSuggest','');bar.id='searchSuggest';bar.hidden=true;
 form.after(bar);

 function renderSuggest(){
  const q=input.value.trim().toLowerCase();
  const hist=(!prefs.private&&Array.isArray(searches))?searches.filter(s=>!q||s.toLowerCase().includes(q)).slice(0,5):[];
  const topics=localDiscovery()?discoveryKeywords():sites.get().hotTags||[];
  const tags=topics.filter(t=>(!q||t.toLowerCase().includes(q))&&!hist.some(h=>h.toLowerCase()===t.toLowerCase())).slice(0,6);
  if(!hist.length&&!tags.length){bar.hidden=true;return}
  bar.replaceChildren(
   ...hist.map(h=>{const b=node('button','sgChip sgHist','🕒 '+h);b.type='button';b.onmousedown=e=>{e.preventDefault();input.value=h;bar.hidden=true;form.requestSubmit()};return b}),
   ...tags.map(t=>{const b=node('button','sgChip','#'+t);b.type='button';b.onmousedown=e=>{e.preventDefault();input.value=t;bar.hidden=true;form.requestSubmit()};return b})
  );
  bar.hidden=false;
 }
 input.addEventListener?.('focus',renderSuggest);
 input.addEventListener?.('input',renderSuggest);
 input.addEventListener?.('blur',()=>setTimeout(()=>{bar.hidden=true},140));
})();
$('#prev').onclick=()=>load(query,page-1,sort.value,activeFilter,personalized,'prev',activeCustomTab);
$('#next').onclick=()=>load(query,page+1,sort.value,activeFilter,personalized,'next',activeCustomTab);
sort.onchange=()=>{
 if(!xvResults()||!listCache)return load(query,1,sort.value,activeFilter,personalized,'open',activeCustomTab);
 orderXvResults();renderFilteredList();scrollTopNow();
};
$('#filterToggle').onclick=()=>{
 const box=$('#advFilters');box.hidden=!box.hidden;
 $('#filterToggle').setAttribute('aria-expanded',String(!box.hidden));
 if(!box.hidden)window.pgoSyncMaQuick?.();
};
function applyAdvancedFilters(periodChanged){
 updateFilterBadge();
 // A probe that found only hidden rows is not a permanent end of pagination.
 const cache=homeCache||savedHome?.cache;
 if(cache?.skippedByFilters){
  delete cache.nextPull;delete cache.skippedByFilters;cache.hasMore=true;
  if(cache===homeCache)window.pgoInfinite?.reset();
 }
 if(periodChanged&&!localDiscovery()&&!homeCache)savedHome=null;
 if(activeFilter?.profile)return renderProfileItems();
 if(periodChanged&&!localFilters())return load(query,1,sort.value,activeFilter,personalized,'refresh',activeCustomTab);
 if(homeCache)refreshHome();else if(listCache)renderFilteredList();
}
for(const key of ['time','duration','quality']){
 $('#filter'+key[0].toUpperCase()+key.slice(1)).onchange=e=>{
  advFilter[key]=e.target.value;
  return applyAdvancedFilters(key==='time');
 };
}
$('#filterReset').onclick=()=>{
 const periodChanged=!!advFilter.time;
 const isMa=sites.get().id==='missav';
 const hadMa=isMa&&(!!advFilter.version||!!advFilter.cast);
 advFilter.time=advFilter.duration=advFilter.quality=advFilter.version=advFilter.cast='';
 $('#filterTime').value=$('#filterDuration').value=$('#filterQuality').value='';
 window.pgoSyncMaQuick?.();
 if(hadMa){
  updateFilterBadge();
  if(window.pgoSiteFollows?.active?.())return window.pgoSiteFollows.refresh();
  return load(query,1,sort.value||'weekly',activeFilter,personalized,'refresh',activeCustomTab);
 }
 return applyAdvancedFilters(periodChanged);
};
updateFilterBadge();
window.pgoInfinite=(()=>{
 const MAX_ITEMS=240;
 let busy=false,exhausted=false,moreCtrl=null;
 const sentinel=$('#scrollSentinel');
 function canLoad(){
  if(prefs.infinite===false||busy||exhausted||$('#feed').hidden||(playing&&!mini)||!$('#loading').hidden)return false;
  if(activeFilter?.author&&!activeFilter?.profile)return false;
  if($('#next').disabled||page>=999)return false;
  if(!grid.children.length&&!homeCache&&!listCache&&!activeFilter?.profile)return false;
  if(grid.children.length>=MAX_ITEMS)return false;
  return true;
 }
 function sync(){
  if(!sentinel)return;
  const active=prefs.infinite!==false&&!$('#feed').hidden&&!$('#next').disabled&&page<999&&grid.children.length>0&&!(activeFilter?.author&&!activeFilter?.profile);
  if(grid.children.length>=MAX_ITEMS&&active){
   sentinel.hidden=false;sentinel.textContent='已加载 '+grid.children.length+' 个视频，可点击下方「下一页」继续';
   return;
  }
  sentinel.hidden=!active||exhausted;
  if(!busy&&!sentinel.hidden)sentinel.textContent='下滑加载更多…';
 }
 async function more(){
  if(!canLoad())return;
  const live=sites.capture();
  if(activeFilter?.profile){
   busy=true;sentinel.hidden=false;sentinel.textContent='正在加载第 '+(page+1)+' 页…';
   try{await loadProfile(activeFilter,page+1,true)}
   finally{if(live()){busy=false;sync()}}
   return;
  }
  busy=true;sentinel.hidden=false;sentinel.textContent='正在加载下一批…';
  moreCtrl?.abort();const ctrl=moreCtrl=new AbortController();
  const nextPage=page+1,reqOrder=sort.value,reqQuery=query,reqFilter=activeFilter,reqPersonal=personalized,reqTopic=activeCustomTab;
  let reached=nextPage;
  const requestQ=!reqQuery&&!reqFilter&&!reqTopic&&!['xv','jable','missav'].includes(sites.get().id)&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:reqQuery;
  const seen=new Set();
  for(const item of [...(homeCache?.all||[]),...(listCache?.all||[])]){
   seen.add(assetKey(item));
   if(typeof videoDedupKey==='function')seen.add(videoDedupKey(item));
  }
  const acceptNew=rows=>{
   const out=[];
   for(const item of rows){
    const ak=assetKey(item),dk=typeof videoDedupKey==='function'?videoDedupKey(item):ak;
    if(seen.has(ak)||seen.has(dk))continue;
    seen.add(ak);seen.add(dk);out.push(item);
   }
   return out;
  };
  if(homeCache?.pullSeen)for(const key of homeCache.pullSeen)seen.add(key);
  const timer=setTimeout(()=>ctrl.abort(),sites.get().id==='jable'||sites.get().id==='missav'?95000:24000);
  try{
   let added=[];
   if(homeCache?.batch&&window.pgoRecs){
    const entry=reqTopic?window.pgoCustomTabs?.resolve?.(reqTopic):null;
    const result=await window.pgoRecs.batch({order:reqOrder,n:nextPage,personal:reqPersonal,topic:entry?.type==='topic'?entry.query:(!entry?reqTopic:''),personTab:entry?.type==='person'?entry.person:null,q:requestQ,period:advFilter.time,action:'next',previous:homeCache,signal:ctrl.signal,trace:listTrace});
    if(!live()||moreCtrl!==ctrl||query!==reqQuery||activeFilter!==reqFilter||personalized!==reqPersonal||activeCustomTab!==reqTopic)return;
    if(ctrl.signal.aborted)throw new DOMException('请求超时','AbortError');
    added=acceptNew(result.all);
    if(result.hasMore===false){$('#next').disabled=true;homeCache.hasMore=false}
    if(added.length){
     homeCache.all.push(...added);
     const shown=added.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
     grid.append(...shown.map(item=>homeTile(item)));
    }
   }else{
    const args={q:requestQ,page:nextPage,sort:reqOrder,...(advFilter.time?{period:advFilter.time}:{}),...(reqFilter?.kind?{kind:reqFilter.kind,value:reqFilter.value}:{})};
    const epHome=homeCache?.epOrder===reqOrder&&!reqQuery&&!reqFilter&&sites.get().id==='eporner';
    const turn=epHome?await nextHomeBatch(homeCache,page,args,ctrl.signal,listTrace):null;
    const data=turn?turn.data:await readList(args,ctrl.signal,listTrace);
    if(!live()||moreCtrl!==ctrl||query!==reqQuery||activeFilter!==reqFilter||personalized!==reqPersonal)return;
    if(turn&&!data){
     exhausted=true;
     note.textContent=recordEmptyBatch(homeCache,page,turn)+' · 已保留原列表';
     if(turn.end){$('#next').disabled=true;offerFirstBatch()}
     return;
    }
    if(turn){reached=turn.page;delete homeCache.nextPull;delete homeCache.skippedByFilters}
    if(data.hasMore===false){$('#next').disabled=true;if(homeCache)homeCache.hasMore=false}
    let items=turn?.items||normalizePage(data);
    if(reqFilter&&!['eporner','xv','jable','missav'].includes(data.site)){const matched=items.filter(i=>matches(i.raw,reqFilter));if(matched.length||reqFilter.author)items=matched}
    added=acceptNew(items);
    if(items.length&&!added.length){
     exhausted=true;$('#next').disabled=true;if(homeCache)homeCache.hasMore=false;
     note.textContent='来源重复返回已加载内容，已停止自动翻页。';return;
    }
    if(added.length){
     if(homeCache){
      homeCache.all.push(...added);
      const shown=added.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
      grid.append(...shown.map(item=>homeTile(item)));
     }else{
      // New results must not overtake cards the user has already scrolled past.
      if(listCache?.source){
       listCache.source.push(...added);
       added=sortedXvItems(added,sort.value);
      }
      if(listCache)listCache.all.push(...added);
      const shown=added.filter(i=>!hiddenByAdvancedFilter(i));
      grid.append(...shown.map(item=>attachCardMenu(card(item,false),item)));
     }
    }
   }
   if(added.length){
    page=reached;if(homeCache&&savedHome?.cache===homeCache)savedHome.page=page;$('#page').textContent='第 '+page+' 页';$('#prev').disabled=page<=1;
    syncButtons();
    note.textContent='已加载至第 '+page+' 页 · 共 '+grid.children.length+' 个视频'+(listCache?.source?' · 新加载的每页单独排序':'');
   }else{
    exhausted=true;sentinel.textContent='没有更多新视频了';
   }
  }catch(e){
   if(moreCtrl===ctrl){
    exhausted=true;
    note.textContent=e.name==='AbortError'?'加载超时，请稍后重试':'加载更多失败，已保留列表。'+e.message;
   }
  }finally{
   clearTimeout(timer);
   if(moreCtrl===ctrl){busy=false;sync()}
  }
 }
 if(typeof IntersectionObserver!=='undefined'&&sentinel){
  new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting))more();
  },{rootMargin:'420px'}).observe(sentinel);
 }
 return {sync,more,reset(){moreCtrl?.abort();moreCtrl=null;busy=false;exhausted=false;sync()}};
})();
let detailId=0, catalogId=0, activeFilter=null, activeCustomTab='';
window.pgoCustomTabs=(()=>{
 const listeners=new Set();
 let dlg=null;
 const currentSite=()=>sites.get().id;
 function list(siteId=currentSite()){
  const arr=prefs.customTabs?.[siteId];
  return Array.isArray(arr)?arr.map(x=>normalizeCustomTabEntry(x,siteId)).filter(Boolean):[];
 }
 function resolve(idOrEntry,siteId=currentSite()){
  if(!idOrEntry)return null;
  if(typeof idOrEntry==='object'&&idOrEntry.id)return idOrEntry;
  const key=String(idOrEntry);
  return list(siteId).find(x=>x.id===key||x.query===key||x.label===key)||null;
 }
 function write(siteId,next){
  prefs.customTabs={...(prefs.customTabs||{}),[siteId]:next};
  if(!next.length)delete prefs.customTabs[siteId];
  savePrefs();
  sync();
 }
 function layoutOf(siteId=currentSite()){
  const cfg=prefs.tabLayout?.[siteId];
  const order=[];
  for(const k of Array.isArray(cfg?.order)?cfg.order:[])if(BUILTIN_TABS.includes(k)&&!order.includes(k))order.push(k);
  for(const k of BUILTIN_TABS)if(!order.includes(k))order.push(k);
  const hidden=[...new Set((Array.isArray(cfg?.hidden)?cfg.hidden:[]).filter(k=>BUILTIN_TABS.includes(k)))];
  return {order,hidden};
 }
 function writeLayout(siteId,next){
  prefs.tabLayout={...(prefs.tabLayout||{}),[siteId]:next};
  savePrefs();
  sync();
 }
 function toggleBuiltin(key,siteId=currentSite()){
  if(!BUILTIN_TABS.includes(key))return false;
  const cur=layoutOf(siteId);
  const has=cur.hidden.includes(key);
  if(!has&&cur.hidden.length>=BUILTIN_TABS.length-1)return false;
  const hidden=has?cur.hidden.filter(k=>k!==key):[...cur.hidden,key];
  writeLayout(siteId,{...cur,hidden});
  return true;
 }
 function moveBuiltin(key,delta,siteId=currentSite()){
  const cur=layoutOf(siteId),idx=cur.order.indexOf(key),target=idx+delta;
  if(idx<0||target<0||target>=cur.order.length)return false;
  const order=[...cur.order];
  [order[idx],order[target]]=[order[target],order[idx]];
  writeLayout(siteId,{...cur,order});
  return true;
 }
 function sync(){
  for(const fn of listeners)try{fn()}catch{}
 }
 function add(raw,customLabel='',siteId=currentSite()){
  const q=String(raw||'').replace(/\s+/g,' ').trim().slice(0,24);
  if(!q)return {ok:false,reason:'请输入主题关键词'};
  const cur=list(siteId),id='topic:'+q.toLowerCase();
  if(cur.some(x=>x.id===id))return {ok:false,reason:'该标签已存在'};
  if(cur.length>=20)return {ok:false,reason:'当前站点最多添加 20 个自定义标签'};
  const label=String(customLabel||q).replace(/\s+/g,' ').trim().slice(0,24)||q;
  const entry={id,type:'topic',label,query:q};
  write(siteId,[...cur,entry]);
  return {ok:true,entry};
 }
 function addPerson(person,siteId=currentSite()){
  if(!person?.profile||!person?.value)return {ok:false,reason:'缺少主页信息'};
  const pSite=person.site||siteId;
  const cur=list(pSite),id='person:'+person.profile;
  if(cur.some(x=>x.id===id))return {ok:false,reason:'已在顶部栏中'};
  if(cur.length>=20)return {ok:false,reason:'当前站点最多添加 20 个自定义标签'};
  const entry=normalizeCustomTabEntry({type:'person',label:person.value,person:{...person,site:pSite}},pSite);
  if(!entry)return {ok:false,reason:'主页信息无效'};
  write(pSite,[...cur,entry]);
  return {ok:true,entry};
 }
 function isPinned(person){
  if(!person?.profile)return false;
  return list(person.site||currentSite()).some(x=>x.id==='person:'+person.profile);
 }
 function togglePerson(person){
  if(!person?.profile)return false;
  const s=person.site||currentSite(),id='person:'+person.profile;
  if(isPinned(person)){remove(id,s);notify('已从顶部栏取消钉选');return false}
  const r=addPerson(person,s);
  if(r.ok){notify('已将「'+r.entry.label+'」钉选到顶部栏');return true}
  notify(r.reason||'无法钉选');return false;
 }
 function rename(id,nextLabel,siteId=currentSite()){
  const label=String(nextLabel||'').replace(/\s+/g,' ').trim().slice(0,24);
  if(!label)return false;
  const cur=list(siteId),idx=cur.findIndex(x=>x.id===id);
  if(idx<0)return false;
  const next=[...cur];
  next[idx]={...next[idx],label};
  write(siteId,next);
  if(siteId===currentSite()&&activeCustomTab===id)$('#heading').textContent=label;
  return true;
 }
 function remove(id,siteId=currentSite()){
  const cur=list(siteId),next=cur.filter(x=>x.id!==id&&x.label!==id);
  if(next.length===cur.length)return false;
  write(siteId,next);
  if(siteId===currentSite()&&(activeCustomTab===id||!resolve(activeCustomTab,siteId)))portal.openDefaultHome();
  return true;
 }
 function move(index,delta,siteId=currentSite()){
  const cur=list(siteId),target=index+delta;
  if(index<0||target<0||target>=cur.length)return false;
  const next=[...cur];
  [next[index],next[target]]=[next[target],next[index]];
  write(siteId,next);
  return true;
 }
 function open(idOrEntry){
  const entry=resolve(idOrEntry);
  const key=entry?.id||String(idOrEntry||'').trim();
  if(!key)return;
  input.value='';
  if(activeCustomTab===key&&!query&&!activeFilter&&['discover','forYou'].includes(section))return refreshCurrentList();
  return load('',1,'weekly',null,false,'open',key);
 }
 function builtinLabel(siteId,key){
  if(key==='forYou')return '为你推荐';
  if(key==='featured')return siteId==='xv'?'热门':siteId==='eporner'?'高分':'推荐';
  if(key==='weekly')return siteId==='xv'?'首页':'热门';
  return '最新';
 }
 function manage(){
  if(typeof document.createElement!=='function')return;
  if(!dlg){
   dlg=node('dialog','sheetDialog customTabDialog','');dlg.id='customTabDialog';
   dlg.onclick=e=>{if(e.target===dlg)dlg.close()};
   document.body.append(dlg);
  }
  const site=sites.get(),siteId=site.id;
  let editingId='';
  function render(){
   const cur=list(siteId),layout=layoutOf(siteId);
   const box=node('div','sheetMenuBox customTabBox','');
   const head=node('div','customTabHead','');
   const titleWrap=node('div','','');
   titleWrap.append(node('h3','',site.shortName+' · 管理顶部标签'),node('small','customTabSub','主题优先匹配本站分类，支持常用中英日同义词。可钉选已关注的人，也可调整内置标签。'));
   const closeBtn=node('button','siteClose','关闭');closeBtn.type='button';closeBtn.onclick=()=>dlg.close();
   head.append(titleWrap,closeBtn);
   const form=document.createElement('form');form.className='customTabForm';
   const inp=document.createElement('input');
   inp.type='text';inp.maxLength=24;inp.placeholder='输入主题，如 cosplay、制服、黑丝…';inp.setAttribute('aria-label',inp.placeholder);
   const addBtn=node('button','primary','添加');addBtn.type='submit';
   form.append(inp,addBtn);
   const tip=node('small','customTabTip','');
   form.onsubmit=e=>{
    e.preventDefault();
    const res=add(inp.value,'',siteId);
    if(!res.ok){tip.textContent=res.reason;inp.focus();return}
    inp.value='';tip.textContent='已添加「'+res.entry.label+'」';
    render();
   };
   box.append(head,form,tip);
   const pool=[...(localDiscovery()?discoveryKeywords():sites.get().hotTags||[]),...((!prefs.private&&Array.isArray(searches))?searches:[])];
   const picks=[];
   for(const t of pool){
    const s=String(t||'').trim();
    if(!s||s.length>18||cur.some(x=>x.id==='topic:'+s.toLowerCase())||picks.some(x=>x.toLowerCase()===s.toLowerCase()))continue;
    picks.push(s);if(picks.length>=8)break;
   }
   if(picks.length){
    box.append(node('small','customTabLabel','快速添加主题'));
    const sugRow=node('div','customTabSugs','');
    for(const term of picks){
     const chipBtn=node('button','customTabChip','＋ '+term);chipBtn.type='button';
     chipBtn.onclick=()=>{const r=add(term,'',siteId);if(r.ok)render()};
     sugRow.append(chipBtn);
    }
    box.append(sugRow);
   }
   const follows=!prefs.private?following.filter(f=>f?.profile&&f?.value&&(f.site||siteId)===siteId).slice(0,12):[];
   if(follows.length){
    box.append(node('small','customTabLabel','钉选关注到顶部栏'));
    const pinRow=node('div','customTabSugs','');
    for(const f of follows){
     const pinned=isPinned(f);
     const pb=node('button','customTabChip'+(pinned?' on':''),(pinned?'★ ':'＋ ')+f.value);pb.type='button';
     pb.onclick=()=>{togglePerson(f);render()};
     pinRow.append(pb);
    }
    box.append(pinRow);
   }
   box.append(node('small','customTabLabel','自定义标签（'+cur.length+'/20 · 支持改名与排序）'));
   const rows=node('div','customTabList','');
   if(!cur.length){
    rows.append(node('p','customTabEmpty','还没有自定义标签。添加主题或钉选关注后将显示在顶部栏。'));
   }else{
    cur.forEach((entry,i)=>{
     const row=node('div','customTabRow'+(activeCustomTab===entry.id?' on':''),'');
     if(editingId===entry.id){
      const editInp=document.createElement('input');
      editInp.type='text';editInp.maxLength=24;editInp.value=entry.label;editInp.className='customTabEditInp';
      const saveBtn=node('button','primary','保存');saveBtn.type='button';
      const commit=()=>{if(rename(entry.id,editInp.value,siteId)){editingId='';render()}};
      saveBtn.onclick=commit;
      editInp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit()}else if(e.key==='Escape'){editingId='';render()}};
      const cancelBtn=node('button','','取消');cancelBtn.type='button';cancelBtn.onclick=()=>{editingId='';render()};
      const acts=node('span','customTabActs','');acts.append(saveBtn,cancelBtn);
      row.append(editInp,acts);
      setTimeout(()=>{editInp.focus();editInp.select()},0);
     }else{
      const prefix=entry.type==='person'?'★ ':'# ';
      const sub=entry.type==='topic'&&entry.label!==entry.query?' ('+entry.query+')':'';
      const go=node('button','customTabName',prefix+entry.label+sub);go.type='button';
      go.onclick=()=>{dlg.close();open(entry.id)};
      const acts=node('span','customTabActs','');
      const ren=node('button','','改名');ren.type='button';ren.onclick=()=>{editingId=entry.id;render()};
      const up=node('button','','↑');up.type='button';up.title='上移';up.disabled=i===0;up.onclick=()=>{if(move(i,-1,siteId))render()};
      const dn=node('button','','↓');dn.type='button';dn.title='下移';dn.disabled=i===cur.length-1;dn.onclick=()=>{if(move(i,1,siteId))render()};
      const del=node('button','danger','删除');del.type='button';del.onclick=()=>{if(remove(entry.id,siteId))render()};
      acts.append(ren,up,dn,del);row.append(go,acts);
     }
     rows.append(row);
    });
   }
   box.append(rows);
   box.append(node('small','customTabLabel','内置标签显隐与排序'));
   const builtList=node('div','customTabList','');
   layout.order.forEach((k,i)=>{
    if(k==='forYou'&&!site.capabilities.personalized)return;
    const isHidden=layout.hidden.includes(k);
    const row=node('div','customTabRow'+(isHidden?' dimmed':''),'');
    const lbl=node('span','customTabBuiltName',builtinLabel(siteId,k)+(isHidden?'（已隐藏）':''));
    const acts=node('span','customTabActs','');
    const up=node('button','','↑');up.type='button';up.disabled=i===0;up.onclick=()=>{if(moveBuiltin(k,-1,siteId))render()};
    const dn=node('button','','↓');dn.type='button';dn.disabled=i===layout.order.length-1;dn.onclick=()=>{if(moveBuiltin(k,1,siteId))render()};
    const vis=node('button',isHidden?'':'accent',isHidden?'显示':'隐藏');vis.type='button';
    vis.disabled=!isHidden&&layout.hidden.length>=BUILTIN_TABS.length-1;
    vis.onclick=()=>{if(toggleBuiltin(k,siteId))render()};
    acts.append(up,dn,vis);row.append(lbl,acts);builtList.append(row);
   });
   box.append(builtList);
   dlg.replaceChildren(box);
  }
  render();
  if(!dlg.open)dlg.showModal();
 }
 return {list,resolve,active:()=>activeCustomTab,activeEntry:()=>resolve(activeCustomTab),add,addPerson,isPinned,togglePerson,rename,remove,move,open,manage,sync,
  builtinOrder:siteId=>layoutOf(siteId).order,builtinHidden:siteId=>layoutOf(siteId).hidden,onChange:fn=>listeners.add(fn)};
})();
(()=>{
 const adv=$('#advFilters');
 if(!adv?.prepend||typeof document.createElement!=='function')return;
 const bar=node('div','missavQuickBar','');bar.id='missavQuickBar';bar.hidden=true;
 const verRow=node('div','maQuickRow','');
 verRow.append(node('span','maQuickLbl','版本'));
 for(const [val,lbl] of [['','全部'],['chinese-subtitle','中文字幕'],['uncensored-leak','无码流出']]){
  const b=node('button','maQuickPill',lbl);b.type='button';b.dataset.ver=val;
  b.onclick=()=>{
   if((advFilter.version||'')===val)return;
   advFilter.version=val;
   syncMaQuick();
   if(window.pgoSiteFollows?.active?.())return window.pgoSiteFollows.refresh();
   load(query,1,sort.value||'weekly',activeFilter,personalized,'refresh',activeCustomTab);
  };
  verRow.append(b);
 }
 const castRow=node('div','maQuickRow','');
 castRow.append(node('span','maQuickLbl','人数'));
 for(const [val,lbl] of [['','全部'],['individual','单人作品'],['multiple','多人作品']]){
  const b=node('button','maQuickPill',lbl);b.type='button';b.dataset.cast=val;
  b.onclick=()=>{
   if((advFilter.cast||'')===val)return;
   advFilter.cast=val;
   syncMaQuick();
   if(window.pgoSiteFollows?.active?.())return window.pgoSiteFollows.refresh();
   load(query,1,sort.value||'weekly',activeFilter,personalized,'refresh',activeCustomTab);
  };
  castRow.append(b);
 }
 bar.append(verRow,castRow);
 adv.prepend(bar);
 function syncMaQuick(){
  const isMa=sites.get().id==='missav';
  bar.hidden=!isMa;
  updateFilterBadge();
  if(!isMa)return;
  const curVer=advFilter.version||'';
  for(const b of verRow.querySelectorAll('.maQuickPill'))b.classList.toggle('on',b.dataset.ver===curVer);
  const curCast=advFilter.cast||'';
  for(const b of castRow.querySelectorAll('.maQuickPill'))b.classList.toggle('on',b.dataset.cast===curCast);
 }
 window.pgoSyncMaQuick=syncMaQuick;
 window.pgoCustomTabs?.onChange(syncMaQuick);
 syncMaQuick();
})();
function selectFilter(f){
 if(f.profile)return openProfile(sites.get().profileUrl(f.profile),f.label==='频道'?'channels':'model',f.tab);
 if(f.author&&f.url&&profileRef(f.url))return openProfile(f.url);
 input.value='';load(f.author?f.value:'',1,'relevance',f);
}
function chip(where,f){
 const clean=where===$('#chips')&&(f.kind==='categories[]'||f.kind==='tags[]');
 const btn=node('button','',clean?f.value:f.label+' · '+f.value);
 btn.onclick=()=>f.site&&!sites.belongs(f)?notify('请先切到视频所属站点查看'):selectFilter(f);where.append(btn);return btn;
}
for(const l of 'abcdefghijklmnopqrstuvwxyz0'){
 const opt=node('option','',l==='0'?'其他':l.toUpperCase());opt.value=l;$('#letter').append(opt);
}
function showPanel(people){
 portal.rememberPosition();
 section=people?'people':'browse';clear('discover');++catalogId;
 $('#library').hidden=false;$('#catalog').hidden=people;$('#peopleSearch').hidden=!people;
 $('#chips').classList.toggle('peopleResults',!!people);
 $('#chips').replaceChildren();$('#catalogState').textContent=people?'支持按名称模糊搜索作者、出演者与频道，也可直接粘贴官网主页链接。':'';
 window.scrollTo(0,0);
}
async function catalog(tags,offset=0){
 showPanel(false);const id=catalogId,state=$('#catalogState'),live=sites.capture();
 const letter=$('#letter').value;
 state.textContent='加载中…';
 try{
  const keywords=tags&&localDiscovery();
  let data;
  try{data=await portal.catalog(tags&&!keywords,tags&&!keywords?letter:'',keywords?0:offset)}
  catch(e){if(!keywords||!discoveryKeywords().length)throw e}
  if(!live()||id!==catalogId)return;
  if(localDiscovery()){
   const categories=data?names(data,'categories[]').map(k=>data.labels?.[k]||k):[];
   const cache=listCache||homeCache;
   if(cache&&categories.length)cache.categoryKeywords=categories;
   if(keywords){
    const terms=discoveryKeywords(categories).filter(s=>!letter||letter==='*'||(letter==='0'?!/^[a-z]/i.test(s):s[0].toLowerCase()===letter));
    const pageSize=100;
    data={site:sites.get().id,tags:terms.slice(offset,offset+pageSize),total:terms.length,pageSize};
   }
  }
  const kind=tags?'tags[]':'categories[]',list=names(data,kind);
  state.textContent=keywords?(list.length?'从本站视频和分类提取 '+data.total+' 个关键词，点击搜索。':'暂无匹配关键词，请尝试其他首字母。'):
   list.length?(data.usedLatest?'从最新页读取分类 · ':data.site==='eporner'?'按分类名称检索 · ':'')+'共 '+list.length+' 项，点击查看视频。':'未返回可识别的项目。';
  if(tags&&list.length&&(data.total>list.length||data.partial)){
   if(!keywords)state.textContent=(data.partial?'已读取 ':'共 ')+data.total+' 项'+(data.partial?'，仅显示部分标签':'');
   const pages=node('div','tagPages',''),end=offset+list.length;
   const prev=node('button','','上一页'),next=node('button','','下一页');
   prev.disabled=!offset;next.disabled=end>=data.total;
   prev.onclick=()=>catalog(true,Math.max(0,offset-data.pageSize));
   next.onclick=()=>catalog(true,end);
   pages.append(prev,node('span','',(offset+1)+' – '+end),next);state.append(pages);
  }
  for(const value of list){
   const btn=chip($('#chips'),{kind,value,label:keywords?'关键词':labels[kind],site:sites.get().id});
   if(['xv','jable','missav'].includes(data.site)&&data.labels?.[value])btn.textContent=data.labels[value];
  }
  if(tags)$('#chips').scrollTop=0;
 }catch(e){
  if(!live()||id!==catalogId)return;
  const reason=({size:'目录过大',format:'目录格式异常',network:'网络连接失败',Timeout:'请求超时',AbortError:'请求超时'})[e.name==='AbortError'?e.name:e.message];
  state.textContent='目录读取失败 · '+(reason||e.message);
  if(tags){
   const retry=node('button','','重试');retry.onclick=()=>catalog(true,offset);state.append(retry);
  }
 }
}
$('#browse').onclick=$('#cats').onclick=()=>catalog(false);
$('#tags').onclick=()=>{if(localDiscovery())$('#letter').value='*';return catalog(true)};
$('#letter').onchange=()=>catalog(true);
$('#people').onclick=()=>{showPanel(true);$('#authorName').focus()};
function person(author){
 const value=$('#authorName').value.trim();
 if(!value){$('#catalogState').textContent='请输入名称';return}
 const ref=profileRef(value);if(ref){if(author)return openProfile(value);return selectFilter({kind:'stars[]',value:ref.value,label:'出演者'})}
 selectFilter(author?{author,value,label:'作者'}:{kind:'stars[]',value,label:'出演者'});
}
$('#findAuthor').onclick=()=>person(true);$('#findStar').onclick=()=>person(false);
$('#authorName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)(typeof searchPeopleList==='function'?searchPeopleList($('#authorName').value):$('#findProfile').onclick())};

$('#diagnose').onclick=async()=>{
 const follow=window.pgoSiteFollows?.diagnostic?.();
 const source=follow?[follow]:[activeFilter?.profile?'主页':activeFilter?.kind||(activeFilter?.author?'作者':query?'搜索':'首页'),sort.value,'第'+page+'页'];
 const report=['PGo 0.62.0',platform.name,sites.get().shortName,'列表',...source,...listTrace,note.textContent,mediaReport()].join(' · ');
 try{
  if(platform.copyDiagnostic){
   const result=await platform.copyDiagnostic(report);
   if(!result?.copied)throw Error();
  }else await navigator.clipboard.writeText(report);
  notify('诊断信息已复制');
 }catch{
  try{await navigator.clipboard.writeText(report);notify('诊断信息已复制')}
  catch{window.prompt('复制诊断信息',report)}
 }
};

$('#playerReport').onclick=()=>$('#diagnose').onclick();

if(typeof document!=='undefined'&&document.addEventListener&&$('#batchSelectBtn')&&$('#batchActionBar')){
 window.pgoBatch=(()=>{
  let active=false,dragging=false,dragVal=true,dragMoved=false,touchTimer=0,touchStart=null;
  const selected=new Map();
  const btn=$('#batchSelectBtn'),bar=$('#batchActionBar'),cnt=$('#batchCount'),allBtn=$('#batchAll');
  function visibleTiles(){return [...grid.querySelectorAll('.tile')].filter(t=>t._pgoItem)}
  function syncUI(){
   const n=selected.size,tiles=visibleTiles();
   document.body.classList.toggle('batchMode',active);
   btn.classList.toggle('on',active);
   btn.setAttribute('aria-pressed',String(active));
   bar.hidden=!active;
   cnt.textContent='已选 '+n+' 项';
   allBtn.textContent=tiles.length&&n>=tiles.length?'取消全选':'全选';
   for(const t of tiles){
    if(active&&!t.querySelector('.batchCheck')){
     const p=t.querySelector('.poster');
     if(p)p.append(node('span','batchCheck','✓'));
    }
    t.classList.toggle('batchPicked',selected.has(t._pgoItem.page));
   }
   const dis=!n;
   for(const id of ['#batchLike','#batchNope','#batchStar','#batchQueue','#batchDownload']){
    const b=$(id);if(b)b.disabled=dis;
   }
   if($('#batchLike'))$('#batchLike').hidden=!!prefs.private;
   if($('#batchNope'))$('#batchNope').hidden=!!prefs.private;
   if($('#batchDownload'))$('#batchDownload').hidden=!platform.downloads||!sites.get().capabilities.download;
  }
  function setTile(tile,val){
   const it=tile?._pgoItem;if(!it?.page)return;
   if(val)selected.set(it.page,it);else selected.delete(it.page);
   tile.classList.toggle('batchPicked',val);
  }
  function enter(){active=true;selected.clear();syncUI();notify('多选模式：点击或拖动勾选视频')}
  function exit(){active=false;dragging=false;dragMoved=false;selected.clear();syncUI()}
  btn.onclick=()=>{if(active)exit();else enter()};
  $('#batchDone').onclick=exit;
  allBtn.onclick=()=>{
   const tiles=visibleTiles();
   const allPicked=tiles.length&&selected.size>=tiles.length;
   selected.clear();
   if(!allPicked)for(const t of tiles)selected.set(t._pgoItem.page,t._pgoItem);
   syncUI();
  };
  grid.addEventListener('click',e=>{
   if(!active)return;
   const tile=e.target.closest?.('.tile');
   if(!tile||!tile._pgoItem)return;
   e.preventDefault();e.stopPropagation();
   if(dragMoved){dragMoved=false;return}
   setTile(tile,!selected.has(tile._pgoItem.page));
   syncUI();
  },true);
  grid.addEventListener('pointerdown',e=>{
   if(!active||e.pointerType!=='mouse'||e.button!==0)return;
   const tile=e.target.closest?.('.tile');
   if(!tile||!tile._pgoItem)return;
   dragging=true;dragMoved=false;dragVal=!selected.has(tile._pgoItem.page);
   setTile(tile,dragVal);syncUI();
  });
  document.addEventListener('pointermove',e=>{
   if(!active||!dragging||e.pointerType!=='mouse')return;
   const tile=document.elementFromPoint?.(e.clientX,e.clientY)?.closest?.('.tile');
   if(tile&&tile._pgoItem){
    dragMoved=true;
    if(selected.has(tile._pgoItem.page)!==dragVal){setTile(tile,dragVal);syncUI()}
   }
  });
  document.addEventListener('pointerup',()=>{if(dragging){dragging=false;setTimeout(()=>{dragMoved=false},40)}});
  grid.addEventListener('touchstart',e=>{
   if(!active||e.touches.length!==1)return;
   const t=e.touches[0],tile=e.target.closest?.('.tile');
   if(!tile||!tile._pgoItem)return;
   touchStart={x:t.clientX,y:t.clientY,tile};
   clearTimeout(touchTimer);
   touchTimer=setTimeout(()=>{
    if(!touchStart)return;
    dragging=true;dragMoved=true;dragVal=!selected.has(tile._pgoItem.page);
    setTile(tile,dragVal);syncUI();
   },180);
  },{passive:true});
  grid.addEventListener('touchmove',e=>{
   if(!active||!touchStart||e.touches.length!==1)return;
   const t=e.touches[0],dx=Math.abs(t.clientX-touchStart.x),dy=Math.abs(t.clientY-touchStart.y);
   if(!dragging){
    if(dx>16&&dx>dy*1.2){
     clearTimeout(touchTimer);dragging=true;dragMoved=true;
     dragVal=!selected.has(touchStart.tile._pgoItem.page);
     setTile(touchStart.tile,dragVal);syncUI();
    }else if(dy>14){clearTimeout(touchTimer);touchStart=null;return}
   }
   if(dragging){
    e.preventDefault();
    const tile=document.elementFromPoint?.(t.clientX,t.clientY)?.closest?.('.tile');
    if(tile&&tile._pgoItem&&selected.has(tile._pgoItem.page)!==dragVal){setTile(tile,dragVal);syncUI()}
   }
  },{passive:false});
  grid.addEventListener('touchend',()=>{clearTimeout(touchTimer);touchStart=null;if(dragging){dragging=false;setTimeout(()=>{dragMoved=false},60)}});
  grid.addEventListener('touchcancel',()=>{clearTimeout(touchTimer);touchStart=null;dragging=false;dragMoved=false});

  $('#batchLike').onclick=()=>{
   if(!selected.size||prefs.private)return;
   let added=0;
   for(const it of selected.values()){
    if(!window.pgoRecs?.isLiked?.(it.page)){window.pgoRecs?.toggleLike?.(it);added++}
   }
   for(const t of visibleTiles())if(selected.has(t._pgoItem.page))t.classList.add('liked');
   syncButtons();notify('已批量喜欢 '+(added||selected.size)+' 部视频');exit();
  };
  $('#batchNope').onclick=()=>{
   if(!selected.size||prefs.private)return;
   const pages=new Set(selected.keys());
   for(const it of selected.values())window.pgoRecs?.dislike?.(it);
   if(homeCache?.all)homeCache.all=homeCache.all.filter(i=>!pages.has(i.page));
   if(listCache?.all)listCache.all=listCache.all.filter(i=>!pages.has(i.page));
   for(const t of visibleTiles())if(pages.has(t._pgoItem.page))t.remove();
   persist();notify('已标记不感兴趣并隐藏 '+pages.size+' 部视频');exit();
  };
  $('#batchQueue').onclick=()=>{
   if(!selected.size)return;
   let added=0;
   for(const it of selected.values()){
    if(indexOfItem(it)<0){queue.push(it);added++}
   }
   syncButtons();persist();notify(added?'已加入播放队列 '+added+' 部视频':'所选视频均已在队列中');exit();
  };
  $('#batchStar').onclick=()=>{
   if(!selected.size)return;
   const items=[...selected.values()];
   const dlg=$('#picker'),box=$('#choices');
   if(!dlg||!box)return;
   const render=()=>{
    box.replaceChildren(...folders.map(f=>{
     const b=node('button','',f.name+'（'+f.items.length+'）');
     b.onclick=()=>{
      let added=0;
      for(const it of items)if(!contains(f,it)){f.items.unshift(it);if(!f.cover&&it.thumb)f.cover=it.page;added++}
      persist();syncButtons();dlg.close();notify('已批量收藏 '+added+' 部到「'+f.name+'」');exit();
     };
     return b;
    }));
   };
   render();dlg.showModal();
  };
  $('#batchDownload').onclick=async()=>{
   if(!selected.size||!platform.downloads)return;
   const items=[...selected.values()];
   exit();
   let ok=0,skipped=0;
   for(const it of items){
    const result=await quickDownload(it,true);
    if(result?.skipped)skipped++;
    else if(result&&!result.error)ok++;
   }
   const failed=items.length-ok-skipped;
   notify('已加入下载队列 '+ok+' 部'+(skipped?' · 跳过 '+skipped+' 部':'')+(failed?' · 失败 '+failed+' 部':'')+downloadNotice(items));
  };
  return {exit,sync:syncUI,isActive:()=>active};
 })();
}
