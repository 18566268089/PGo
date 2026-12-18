const $=s=>document.querySelector(s), stage=$('#stage'),intro=$('#intro'),msg=$('#status'),original=$('#original'),input=$('form input');
let blob,stream,anim,timer;
function scrollTopNow(){
 window.scrollTo?.(0,0);
 if(document.documentElement)document.documentElement.scrollTop=0;
 if(document.body)document.body.scrollTop=0;
 const m=$('main');if(m)m.scrollTop=0;
}
function clear(mode){
 if(mode==='discover'&&playing){setMini(true);return}
 window.pgoVideo?.close(mode==='embed'&&!!document.body?.classList?.contains?.('verticalMode'));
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
function attachCardMenu(wrap,item){
 const more=node('button','cardMore','⋯');more.type='button';more.title='更多操作';more.setAttribute('aria-label','更多操作');
 more.onclick=e=>{e?.stopPropagation?.();openCardMenu(item,wrap)};
 if(window.pgoRecs?.isLiked?.(item.page))wrap.classList.add('liked');
 wrap.append(more);
 return wrap;
}
function card(item,priority=false){
 const el=node('button','card',''),poster=node('div','poster','▶');
 mountCover(poster,item,priority===true);
 window.pgoPreview?.(poster,item);
 if(item.duration)poster.append(node('span','',item.duration));
 el.append(poster,node('div','name',item.title));
 const creator=owner(item.raw||{})?.value;
 const info=[creator,Number.isFinite(item.views)?formatViews(item.views)+' 次播放':'',String(item.raw?.publish_date||'').slice(0,10)].filter(Boolean);
 if(info.length)el.append(node('small','cardInfo',info.join('  ·  ')));
 el.onclick=()=>openInput(item.page,item.raw);
 const wrap=node('div','tile',''),add=node('button','add','');
 wrap._pgoItem=item;
 wrap.append(el,add,starButton(item));add.onclick=()=>toggleQueue(item);setAdd(add,item);
 if(item.reason)wrap.append(node('small','reason',item.reason));
 return wrap;
}
function openCardMenu(item,tile){
 const dlg=$('#cardMenu'),list=$('#cardMenuList');
 if(!dlg||!list||typeof dlg.showModal!=='function')return;
 $('#cardMenuTitle').textContent='操作';
 list.replaceChildren();
 const creator=owner(item.raw||{})?.value;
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
 if(!prefs.private&&window.pgoRecs?.toggleLike){
  const fbTitle=node('div','menuSectionTitle','推荐反馈（实时影响「为你推荐」）');
  const fbRow=node('div','menuFbRow','');
  const likeBtn=node('button','menuFbBtn like'+(likedNow?' on':''),'');likeBtn.type='button';
  likeBtn.append(node('b','',likedNow?'♥ 已喜欢':'♡ 喜欢此类'),node('small','',likedNow?'点击取消喜欢':'权重 +6 · 强正向反馈'));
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
 if(platform.downloads&&item.page){
  grid4.append(makeTile('↓','下载视频','',()=>{$('#dlUrl').value=item.page;showDownloads()}));
 }
 if(platform.mobile&&window.pgoVertical?.openItem){
  grid4.append(makeTile('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 9.2 15 12l-4.5 2.8Z" fill="currentColor" stroke="none"/></svg>','竖屏看','on',()=>window.pgoVertical.openItem(item),true));
 }
 list.append(quickTitle,grid4);

 const blockList=node('div','menuBlockList','');
 if(!prefs.private&&window.pgoRecs?.addBlock&&creator){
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
 if(!prefs.private&&window.pgoRecs?.addBlock&&firstTag){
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
const advFilter={time:'',duration:'',quality:''};
function parseDurationSec(text){
 if(!text||typeof text!=='string')return null;
 const parts=text.trim().split(':').map(Number);
 if(parts.length<2||parts.length>3||parts.some(n=>!Number.isFinite(n)||n<0))return null;
 return parts.reduce((a,b)=>a*60+b,0);
}
function isHdVideo(v){
 if(!v||typeof v!=='object')return false;
 if([true,1,'1','true'].includes(v.hd)||[true,1,'1','true'].includes(v.is_hd)||[true,1,'1','true'].includes(v.video_hd))return true;
 const q=String(v.quality||v.max_quality||'').toLowerCase();
 if(/\b(720|1080|1440|2160|4k|hd|uhd)\b/.test(q))return true;
 const meta=[v.title,...names(v,'tags[]'),...names(v,'categories[]')].join(' ');
 return /\b(hd|4k|1080p|2160p|60fps|uhd)\b|高清/i.test(meta);
}
function hiddenByAdvancedFilter(item){
 if(window.pgoRecs?.isBlocked?.(item)&&!activeFilter?.profile)return true;
 if(advFilter.duration){
  const sec=parseDurationSec(item.duration);
  if(sec==null)return true;
  if(advFilter.duration==='short'&&sec>=300)return true;
  if(advFilter.duration==='medium'&&(sec<300||sec>=900))return true;
  if(advFilter.duration==='long'&&(sec<900||sec>=1800))return true;
  if(advFilter.duration==='xl'&&sec<1800)return true;
 }
 if(advFilter.quality==='hd'&&!isHdVideo(item.raw))return true;
 if(advFilter.time&&advFilter.time!=='alltime'&&item.raw?.publish_date){
  const t=Date.parse(String(item.raw.publish_date).replace(' ','T'));
  if(Number.isFinite(t)){
   const ageDays=(Date.now()-t)/86400000;
   if(advFilter.time==='daily'&&ageDays>2)return true;
   if(advFilter.time==='weekly'&&ageDays>9)return true;
   if(advFilter.time==='monthly'&&ageDays>35)return true;
  }
 }
 return false;
}
function updateFilterBadge(){
 const count=[advFilter.time,advFilter.duration,advFilter.quality].filter(Boolean).length;
 $('#filterToggle').textContent=count?'筛选 · '+count:'筛选';
 $('#filterToggle').classList.toggle('activeFilter',count>0);
 $('#filterReset').disabled=!count;
}
function renderFilteredList(){
 if(!listCache)return;
 const all=listCache.all,shown=all.filter(i=>!hiddenByAdvancedFilter(i));
 const removed=all.length-shown.length;
 grid.replaceChildren(...shown.map((item,i)=>attachCardMenu(card(item,i<4),item)));syncButtons();
 note.textContent=shown.length?'本页 '+shown.length+' 个视频'+(removed?' · 高级筛选已隐藏 '+removed+' 条':''):
  removed?'本页 '+removed+' 条视频均不符合当前高级筛选条件，可翻页或调整筛选。':
  page>1?'本页没有结果，请返回上一页。':'没有找到视频，请尝试其他关键词或排序。';
 if(listCache.simple)note.textContent+=' · 已使用精简请求';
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
function refreshHome(){
 if(!homeCache)return;
 const {all,fallback,simple,weeklyPage}=homeCache;
 let shown=all.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
 const removed=all.length-shown.length;
 if(personalized&&!homeCache.batch)shown=rankLocal(shown);
 if(homeCache.batch)$('#match').textContent=personalized?'按兴趣混排 · '+(recording?'使用观看记录、收藏与关注':'开启观看历史后可结合播放时长推荐'):'';
 window.desktopUI?.home(shown);
 grid.replaceChildren(...shown.map((item,i)=>{
  const tile=attachCardMenu(card(item,i<4),item);
  if(homeCache.batch)window.pgoRecs.decorate(tile,item);
  return tile;
 }));syncButtons();
 $('#next').disabled=page>=999;
 const prefix=fallback?'本周热门为空，已切换至最新发布 · ':weeklyPage?'公开周榜 · ':'';
 note.textContent=prefix+(shown.length?'本页 '+shown.length+' 个视频'+(removed?' · 已筛除 '+removed+' 条':''):
 '本页 '+removed+' 条视频均被筛除，可翻到下一页或调整内容筛选。')+(simple?' · 已使用精简请求':'');
 if(prefs.mode==='straight')note.textContent+=' · 包含未标注类型的视频';
 $('#reportPreview').hidden=true;
 window.pgoInfinite?.sync?.();
 if(!shown.length&&removed>0&&(advFilter.duration||advFilter.quality||advFilter.time)&&prefs.infinite!==false){
  setTimeout(()=>window.pgoInfinite?.more?.(),120);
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
  const shown=matched?verified:others;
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
 }
 yes.onclick=()=>display(true);no.onclick=()=>display(false);
 $('#lookupProfile').onclick=()=>openProfile(filter.url||filter.value,filter.label==='频道'?'channels':'model');
 $('#lookupStar').onclick=()=>selectFilter({kind:'stars[]',value:filter.value,label:'出演者'});
 display(verified.length>0);
}
async function load(q,n,order,filter=null,personal=false,action='open'){
 if(q.length>200){(stage.hidden||mini?note:msg).textContent='关键词请限制在 200 个字符以内';return}
 if(filter?.profile)return loadProfile(filter,n,false);
 const batch=window.pgoRecs&&!q&&!filter;
 const previous=batch&&homeCache?.batch&&homeCache.order===order&&homeCache.personal===(personal&&!prefs.private)
  ?homeCache:null;
 window.desktopUI?.home([]);
 resetProfileUI();
 homeNeedsReload=false;homeCache=null;listCache=null;$('#homeMode').hidden=!!q||!!filter;
 window.pgoInfinite?.reset?.();
 const requestQ=!q&&!filter&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:q;
 const periodArg=advFilter.time?{period:advFilter.time}:{};
 controller?.abort();const current=controller=new AbortController();
 section=filter?.author||filter?.kind==='stars[]'?'people':filter?'browse':'discover';
 personalized=personal&&!prefs.private&&!q&&!filter;
 if(personalized)section='forYou';
 $('#authorTabs').hidden=true;activeFilter=filter;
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
 query=q;page=n;sort.value=order;sort.options[0].hidden=!q&&!filter;
 clear('discover');scrollTopNow();grid.replaceChildren();
 $('#heading').textContent=personalized?'为你推荐':isPerson?'作品列表':filter?filter.label+' · '+filter.value:q?'搜索 · '+q:'推荐';
 $('#web').href=q?'https://www.pornhub.com/video/search?search='+encodeURIComponent(q):'https://www.pornhub.com/';
 $('#prev').disabled=n===1;$('#next').disabled=true;$('#page').textContent='第 '+n+' 页';
 listStarted=Date.now();listElapsed=null;
 const trace=listTrace=[];
 $('#reportPreview').hidden=true;$('#diagnose').hidden=false;$('#loading').hidden=false;grid.setAttribute('aria-busy','true');note.textContent='正在加载…';
 const timeout=setTimeout(()=>current.abort(),batch?30000:20000);
 try{
  if(batch){
   const result=await window.pgoRecs.batch({order,n,personal:personalized,q:requestQ,period:advFilter.time,action,previous,signal:current.signal,trace});
   if(current!==controller)return;
   homeCache=result;savedHome={cache:homeCache,page,order:sort.value||'weekly',personal:personalized,section};refreshHome();scrollTopNow();window.requestAnimationFrame?.(scrollTopNow);return;
  }
  let data=await readList({q:requestQ,page:n,sort:order,...periodArg,...(filter?.kind?{kind:filter.kind,value:filter.value}:{})},current.signal,trace);
  if(current!==controller)return;
  const fallback=!q&&!filter&&n===1&&order==='weekly'&&!data.videos.length;
  if(fallback){
   note.textContent='本周热门返回 0 条，正在尝试最新发布…';
   data=await readList({q:requestQ,page:1,sort:'newest',...periodArg},current.signal,trace);
   if(current!==controller)return;
   if(data.videos.length)sort.value='newest';
  }
  let items=normalize(data);
  trace.push('解析 '+items.length+' 条');
  if(filter){
   const count=items.length;
   const verified=items.filter(i=>matches(i.raw,filter));
   const all=items;
   const relaxed=!filter.author&&!verified.length&&count>0;
   items=relaxed?all:verified;
   if(!filter.author){
    $('#match').textContent=relaxed?'接口返回 '+count+' 条（元数据未精确标注，已展示全部结果）。':'返回 '+count+' 条，元数据匹配 '+verified.length+' 条。仅展示匹配结果。';
   }
   if(isPerson){
    const known=items.filter(x=>Number.isFinite(x.views));
    $('#stats').textContent='本页匹配 '+items.length+' 部作品'+(known.length?' · 已知播放量合计 '+known.reduce((sum,x)=>sum+x.views,0).toLocaleString('zh-CN'):'');
    const profile=filter.author&&items.map(x=>owner(x.raw)?.url).find(Boolean);
    if(profile){$('#profileLink').href=profile;$('#profileLink').hidden=false}
   }
   $('#next').disabled=!count||n>=999;
   if(filter.author&&count){authorResults(all,verified,filter,trace,data.simple);return}
  }
  if(!q&&!filter&&items.length){
   homeCache={all:items,fallback,simple:data.simple,weeklyPage:data.weeklyPage};savedHome={cache:homeCache,page,order:sort.value||'weekly',personal:personalized,section};refreshHome();scrollTopNow();window.requestAnimationFrame?.(scrollTopNow);return
  }
  listCache={all:items,simple:data.simple};
  const filtered=items.filter(i=>!hiddenByAdvancedFilter(i));
  const hiddenCount=items.length-filtered.length;
  grid.replaceChildren(...filtered.map((item,i)=>attachCardMenu(card(item,i<4),item)));syncButtons();scrollTopNow();window.requestAnimationFrame?.(scrollTopNow);
  note.textContent=filtered.length?'本页 '+filtered.length+' 个视频'+(hiddenCount?' · 高级筛选已隐藏 '+hiddenCount+' 条':''):
   hiddenCount?'本页 '+hiddenCount+' 条视频均不符合当前高级筛选条件，可翻页或调整筛选。':
   n>1?'本页没有结果，请返回上一页。':'没有找到视频，请尝试其他关键词或排序。';
  if(fallback)note.textContent=filtered.length?'本周热门为空，已切换至最新发布 · '+filtered.length+' 个视频':'本周热门和最新发布均返回 0 条，首页暂时没有可显示的视频。';
  else if(!items.length&&filter&&data.videos.length)note.textContent='接口返回了视频，但没有符合当前筛选条件的项目。';
  else if(!items.length&&!q&&!filter&&n===1)note.textContent='当前排序返回 0 条，可换一种排序重试。';
  if(data.simple)note.textContent+=" · 已使用精简请求";
  if(!filter)$('#next').disabled=!items.length||n>=999;
  window.pgoInfinite?.sync?.();
 }catch(e){
  if(current===controller)trace.push('请求未完成');
  if(current===controller&&isPerson)$('#stats').textContent='作品信息不可用';
  if(current===controller)note.textContent=e.name==='AbortError'?'请求超时，请重试。':e instanceof TypeError?'本地服务连接失败，请重新启动 PGo。':e.message;
  if(current===controller&&previous){
   const failure=note.textContent;homeCache=previous;
   if(previous.batch){page=previous.n;$('#page').textContent='第 '+page+' 页';$('#prev').disabled=page===1}
   refreshHome();
   note.textContent=failure+' · 刷新失败，保留上次结果';
   $('#reportPreview').textContent=trace.join(' · ');$('#reportPreview').hidden=false;
  }
 }finally{clearTimeout(timeout);if(current===controller){listElapsed=Date.now()-listStarted;$('#loading').hidden=true;grid.setAttribute('aria-busy','false');
   if(!grid.children.length&&!homeCache){
    $('#reportPreview').textContent=(trace.length?trace.join(' · ')+'。':'')+'可点击上方「复制诊断信息」。';
    $('#reportPreview').hidden=false;
   }}}
}
$('#back').onclick=()=>stopPlayback();
$('#discover').onclick=()=>{
 input.value='';
 const onHome=['discover','forYou'].includes(section)&&!query&&!activeFilter&&!$('#feed').hidden&&!(playing&&!mini);
 if(onHome){
  load('',1,sort.value||'weekly',null,personalized,'refresh');
  return;
 }
 if(savedHome?.cache&&!homeNeedsReload&&!(prefs.private&&savedHome.personal)){
  controller?.abort();
  if(playing&&!mini)setMini(true);
  resetProfileUI();
  query='';activeFilter=null;listCache=null;
  homeCache=savedHome.cache;
  page=savedHome.page||1;
  sort.value=savedHome.order||'weekly';
  personalized=!!savedHome.personal;
  section=savedHome.section||(personalized?'forYou':'discover');
  $('#homeMode').hidden=false;
  $('#heading').textContent=personalized?'为你推荐':'推荐';
  $('#page').textContent='第 '+page+' 页';
  $('#prev').disabled=page===1;
  $('#loading').hidden=true;
  showList();
  refreshHome();
  return;
 }
 load('',1,sort.value||'weekly',null,!prefs.private&&(personalized||section==='forYou'||!homeCache));
};
$('#retry').onclick=()=>{if(section==='followingFeed'&&typeof openFollowingUpdates==='function')return openFollowingUpdates();return load(query,1,sort.value,activeFilter,personalized,'refresh')};
// --- Search Focus Quick Suggestions (pinned history + hot tags) ---
(()=>{
 const form=$('header form');
 if(!form?.after||!input||typeof document.createElement!=='function')return;
 const bar=node('div','searchSuggest','');bar.id='searchSuggest';bar.hidden=true;
 form.after(bar);
 const hotTags=['4K','HD','POV','Amateur','Japanese','Asian','Solo','Massage','Outdoor'];
 function renderSuggest(){
  const q=input.value.trim().toLowerCase();
  const hist=(!prefs.private&&Array.isArray(searches))?searches.filter(s=>!q||s.toLowerCase().includes(q)).slice(0,5):[];
  const tags=hotTags.filter(t=>(!q||t.toLowerCase().includes(q))&&!hist.some(h=>h.toLowerCase()===t.toLowerCase())).slice(0,6);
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
$('#prev').onclick=()=>load(query,page-1,sort.value,activeFilter,personalized,'prev');
$('#next').onclick=()=>load(query,page+1,sort.value,activeFilter,personalized,'next');
sort.onchange=()=>load(query,1,sort.value,activeFilter,personalized);
$('#filterToggle').onclick=()=>{
 const box=$('#advFilters');box.hidden=!box.hidden;
 $('#filterToggle').setAttribute('aria-expanded',String(!box.hidden));
};
$('#filterTime').onchange=e=>{
 advFilter.time=e.target.value;updateFilterBadge();
 if(!activeFilter?.profile)load(query,1,sort.value,activeFilter,personalized,'refresh');
};
$('#filterDuration').onchange=e=>{
 advFilter.duration=e.target.value;updateFilterBadge();
 if(homeCache)refreshHome();else if(listCache)renderFilteredList();
};
$('#filterQuality').onchange=e=>{
 advFilter.quality=e.target.value;updateFilterBadge();
 if(homeCache)refreshHome();else if(listCache)renderFilteredList();
};
$('#filterReset').onclick=()=>{
 advFilter.time=advFilter.duration=advFilter.quality='';
 $('#filterTime').value=$('#filterDuration').value=$('#filterQuality').value='';
 updateFilterBadge();
 if(!activeFilter?.profile)load(query,1,sort.value,activeFilter,personalized,'refresh');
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
  if(activeFilter?.profile){
   busy=true;sentinel.hidden=false;sentinel.textContent='正在加载第 '+(page+1)+' 页…';
   try{await loadProfile(activeFilter,page+1,true)}
   finally{busy=false;sync()}
   return;
  }
  busy=true;sentinel.hidden=false;sentinel.textContent='正在加载下一批…';
  moreCtrl?.abort();const ctrl=moreCtrl=new AbortController();
  const nextPage=page+1,reqOrder=sort.value,reqQuery=query,reqFilter=activeFilter,reqPersonal=personalized;
  const requestQ=!reqQuery&&!reqFilter&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:reqQuery;
  const seen=new Set([...(homeCache?.all||[]),...(listCache?.all||[])].map(i=>i.page));
  const timer=setTimeout(()=>ctrl.abort(),24000);
  try{
   let added=[];
   if(homeCache?.batch&&window.pgoRecs){
    const result=await window.pgoRecs.batch({order:reqOrder,n:nextPage,personal:reqPersonal,q:requestQ,period:advFilter.time,action:'next',previous:homeCache,signal:ctrl.signal,trace:listTrace});
    if(moreCtrl!==ctrl||query!==reqQuery||activeFilter!==reqFilter||personalized!==reqPersonal)return;
    added=result.all.filter(i=>!seen.has(i.page));
    if(added.length){
     homeCache.all.push(...added);
     const shown=added.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
     grid.append(...shown.map(item=>{const tile=attachCardMenu(card(item,false),item);window.pgoRecs.decorate(tile,item);return tile}));
    }
   }else{
    const args={q:requestQ,page:nextPage,sort:reqOrder,...(advFilter.time?{period:advFilter.time}:{}),...(reqFilter?.kind?{kind:reqFilter.kind,value:reqFilter.value}:{})};
    const data=await readList(args,ctrl.signal,listTrace);
    if(moreCtrl!==ctrl||query!==reqQuery||activeFilter!==reqFilter||personalized!==reqPersonal)return;
    let items=normalize(data);
    if(reqFilter){const matched=items.filter(i=>matches(i.raw,reqFilter));if(matched.length||reqFilter.author)items=matched}
    added=items.filter(i=>!seen.has(i.page));
    if(added.length){
     if(homeCache){
      homeCache.all.push(...added);
      const shown=added.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
      grid.append(...shown.map(item=>card(item,false)));
     }else{
      if(listCache)listCache.all.push(...added);
      const shown=added.filter(i=>!hiddenByAdvancedFilter(i));
      grid.append(...shown.map(item=>card(item,false)));
     }
    }
   }
   if(added.length){
    page=nextPage;$('#page').textContent='第 '+page+' 页';$('#prev').disabled=page<=1;
    syncButtons();
    note.textContent='已加载至第 '+page+' 页 · 共 '+grid.children.length+' 个视频';
   }else{
    exhausted=true;sentinel.textContent='没有更多新视频了';
   }
  }catch(e){
   if(moreCtrl===ctrl)sentinel.textContent=e.name==='AbortError'?'加载超时，请稍后重试':'加载更多失败，可点击「下一页」重试';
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
let detailId=0, catalogId=0, activeFilter=null;
function selectFilter(f){
 if(f.profile)return openProfile('https://www.pornhub.com/'+f.profile,f.label==='频道'?'channels':'model',f.tab);
 if(f.author&&f.url&&profileRef(f.url))return openProfile(f.url);
 input.value='';load(f.author?f.value:'',1,'relevance',f);
}
function chip(where,f){
 const clean=where===$('#chips')&&(f.kind==='categories[]'||f.kind==='tags[]');
 const btn=node('button','',clean?f.value:f.label+' · '+f.value);
 btn.onclick=()=>selectFilter(f);where.append(btn);
}
for(const l of 'abcdefghijklmnopqrstuvwxyz0'){
 const opt=node('option','',l==='0'?'其他':l.toUpperCase());opt.value=l;$('#letter').append(opt);
}
function showPanel(people){
 section=people?'people':'browse';clear('discover');++catalogId;
 $('#library').hidden=false;$('#catalog').hidden=people;$('#peopleSearch').hidden=!people;
 $('#chips').classList.toggle('peopleResults',!!people);
 $('#chips').replaceChildren();$('#catalogState').textContent=people?'支持按名称模糊搜索作者、出演者与频道，也可直接粘贴官网主页链接。':'';
 window.scrollTo(0,0);
}
async function catalog(tags,offset=0){
 showPanel(false);const id=catalogId,state=$('#catalogState');
 const letter=$('#letter').value;
 state.textContent='加载中…';
 try{
  const data=await request(tags?{kind:'tags',value:letter,offset}:{kind:'categories'});
  if(id!==catalogId)return;
  const kind=tags?'tags[]':'categories[]',list=names(data,kind);
  state.textContent=list.length?'共 '+list.length+' 项，点击查看视频。':'未返回可识别的项目。';
  if(tags&&list.length&&(data.total>list.length||data.partial)){
   state.textContent=(data.partial?'已读取 ':'共 ')+data.total+' 项'+(data.partial?'，仅显示部分标签':'');
   const pages=node('div','tagPages',''),end=offset+list.length;
   const prev=node('button','','上一页'),next=node('button','','下一页');
   prev.disabled=!offset;next.disabled=end>=data.total;
   prev.onclick=()=>catalog(true,Math.max(0,offset-data.pageSize));
   next.onclick=()=>catalog(true,end);
   pages.append(prev,node('span','',(offset+1)+' – '+end),next);state.append(pages);
  }
  for(const value of list)chip($('#chips'),{kind,value,label:labels[kind]});
  if(tags)$('#chips').scrollTop=0;
 }catch(e){
  if(id!==catalogId)return;
  const reason=({size:'目录过大',format:'目录格式异常',network:'网络连接失败',Timeout:'请求超时',AbortError:'请求超时'})[e.name==='AbortError'?e.name:e.message];
  state.textContent='目录读取失败 · '+(reason||e.message);
  if(tags){
   const retry=node('button','','重试');retry.onclick=()=>catalog(true,offset);state.append(retry);
  }
 }
}
$('#browse').onclick=$('#cats').onclick=()=>catalog(false);
$('#tags').onclick=$('#letter').onchange=()=>catalog(true);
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
 const report=['PGo 0.36.1',platform.name,'列表',activeFilter?.profile?'主页':activeFilter?.kind||(activeFilter?.author?'作者':query?'搜索':'首页'),sort.value,'第'+page+'页',...listTrace,note.textContent,mediaReport()].join(' · ');
 try{await navigator.clipboard.writeText(report);notify('诊断信息已复制')}catch{window.prompt('复制诊断信息',report)}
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
   if($('#batchDownload'))$('#batchDownload').hidden=!platform.downloads;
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
   let ok=0;
   for(const it of items){
    try{
     if(typeof quickDownload==='function'){await quickDownload(it);ok++}
    }catch{}
   }
   notify('已批量加入下载队列 '+ok+' 部视频');
  };
  return {exit,sync:syncUI,isActive:()=>active};
 })();
}
