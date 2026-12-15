const $=s=>document.querySelector(s), stage=$('#stage'),intro=$('#intro'),msg=$('#status'),original=$('#original'),input=$('form input');
let blob,stream,anim,timer;
function clear(mode){
 if(mode==='discover'&&playing){setMini(true);return}
 window.pgoVideo?.close();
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
function card(item,priority=false){
 const el=node('button','card',''),poster=node('div','poster','▶');
 mountCover(poster,item,priority===true);
 if(item.duration)poster.append(node('span','',item.duration));
 el.append(poster,node('div','name',item.title));
 const creator=owner(item.raw||{})?.value;
 const info=[creator,Number.isFinite(item.views)?formatViews(item.views)+' 次播放':'',String(item.raw?.publish_date||'').slice(0,10)].filter(Boolean);
 if(info.length)el.append(node('small','cardInfo',info.join('  ·  ')));
 el.onclick=()=>openInput(item.page,item.raw);
 const wrap=node('div','tile',''),add=node('button','add','');
 wrap.append(el,add,starButton(item));add.onclick=()=>toggleQueue(item);setAdd(add,item);
 if(item.reason)wrap.append(node('small','reason',item.reason));
 return wrap;
}
let listTrace=[],homeCache=null,homeNeedsReload=false;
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
 let shown=all.filter(i=>!hiddenByPreference(i.raw));
 const removed=all.length-shown.length;
 if(personalized&&!homeCache.batch)shown=rankLocal(shown);
 if(homeCache.batch)$('#match').textContent=personalized?'按兴趣混排 · '+(recording?'使用观看记录、收藏与关注':'开启观看历史后可结合播放时长推荐'):'';
 window.desktopUI?.home(shown);
 grid.replaceChildren(...shown.map((item,i)=>{
  const tile=card(item,i<4);
  if(homeCache.batch)window.pgoRecs.decorate(tile,item);
  return tile;
 }));syncButtons();
 $('#next').disabled=page>=999;
 const prefix=fallback?'本周热门为空，已切换至最新发布 · ':weeklyPage?'公开周榜 · ':'';
 note.textContent=prefix+(shown.length?'本页 '+shown.length+' 个视频'+(removed?' · 已筛除 '+removed+' 条':''):
 '本页 '+removed+' 条视频均被筛除，可翻到下一页或调整内容筛选。')+(simple?' · 已使用精简请求':'');
 if(prefs.mode==='straight')note.textContent+=' · 包含未标注类型的视频';
 $('#reportPreview').hidden=true;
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
 homeNeedsReload=false;homeCache=null;$('#homeMode').hidden=!!q||!!filter;
 const requestQ=!q&&!filter&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:q;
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
 clear('discover');window.scrollTo(0,0);grid.replaceChildren();
 $('#heading').textContent=personalized?'为你推荐':isPerson?'作品列表':filter?filter.label+' · '+filter.value:q?'搜索 · '+q:'推荐';
 $('#web').href=q?'https://www.pornhub.com/video/search?search='+encodeURIComponent(q):'https://www.pornhub.com/';
 $('#prev').disabled=n===1;$('#next').disabled=true;$('#page').textContent='第 '+n+' 页';
 listStarted=Date.now();listElapsed=null;
 const trace=listTrace=[];
 $('#reportPreview').hidden=true;$('#diagnose').hidden=false;$('#loading').hidden=false;grid.setAttribute('aria-busy','true');note.textContent='正在加载…';
 const timeout=setTimeout(()=>current.abort(),batch?30000:20000);
 try{
  if(batch){
   const result=await window.pgoRecs.batch({order,n,personal:personalized,q:requestQ,action,previous,signal:current.signal,trace});
   if(current!==controller)return;
   homeCache=result;refreshHome();return;
  }
  let data=await readList({q:requestQ,page:n,sort:order,...(filter?.kind?{kind:filter.kind,value:filter.value}:{})},current.signal,trace);
  if(current!==controller)return;
  const fallback=!q&&!filter&&n===1&&order==='weekly'&&!data.videos.length;
  if(fallback){
   note.textContent='本周热门返回 0 条，正在尝试最新发布…';
   data=await readList({q:requestQ,page:1,sort:'newest'},current.signal,trace);
   if(current!==controller)return;
   if(data.videos.length)sort.value='newest';
  }
  let items=normalize(data);
  trace.push('解析 '+items.length+' 条');
  if(filter){
   const count=items.length;
   const verified=items.filter(i=>matches(i.raw,filter));
   const all=items;
   items=verified;
   if(!filter.author){
    $('#match').textContent='返回 '+count+' 条，元数据匹配 '+verified.length+' 条。仅展示匹配结果。';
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
   homeCache={all:items,fallback,simple:data.simple,weeklyPage:data.weeklyPage};refreshHome();return
  }
  grid.replaceChildren(...items.map((item,i)=>card(item,i<4)));syncButtons();
  note.textContent=items.length?'本页 '+items.length+' 个视频':n>1?'本页没有结果，请返回上一页。':'没有找到视频，请尝试其他关键词或排序。';
  if(fallback)note.textContent=items.length?'本周热门为空，已切换至最新发布 · '+items.length+' 个视频':'本周热门和最新发布均返回 0 条，首页暂时没有可显示的视频。';
  else if(!items.length&&filter&&data.videos.length)note.textContent='接口返回了视频，但没有符合当前筛选条件的项目。';
  else if(!items.length&&!q&&!filter&&n===1)note.textContent='当前排序返回 0 条，可换一种排序重试。';
  if(data.simple)note.textContent+=" · 已使用精简请求";
  if(!filter)$('#next').disabled=!items.length||n>=999;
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
$('#back').onclick=()=>{stopPlayback();window.scrollTo(0,savedY)};
$('#discover').onclick=()=>{input.value='';load('',1,'weekly')};
$('#retry').onclick=()=>load(query,page,sort.value,activeFilter,personalized,'refresh');
$('#prev').onclick=()=>load(query,page-1,sort.value,activeFilter,personalized,'prev');
$('#next').onclick=()=>load(query,page+1,sort.value,activeFilter,personalized,'next');
sort.onchange=()=>load(query,1,sort.value,activeFilter,personalized);
let detailId=0, catalogId=0, activeFilter=null;
function selectFilter(f){
 if(f.author&&f.url&&profileRef(f.url))return openProfile(f.url);
 input.value='';load(f.author?f.value:'',1,'relevance',f);
}
function chip(where,f){
 const btn=node('button','',f.label+' · '+f.value);
 btn.onclick=()=>selectFilter(f);where.append(btn);
}
for(const l of 'abcdefghijklmnopqrstuvwxyz0'){
 const opt=node('option','',l==='0'?'其他':l.toUpperCase());opt.value=l;$('#letter').append(opt);
}
function showPanel(people){
 section=people?'people':'browse';clear('discover');++catalogId;
 $('#library').hidden=false;$('#catalog').hidden=people;$('#peopleSearch').hidden=!people;
 $('#chips').replaceChildren();$('#catalogState').textContent=people?'查主页优先读取公开作品页。名称可能对应多个账号，建议粘贴官网主页链接。':'';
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
$('#authorName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('#findProfile').onclick()};

$('#diagnose').onclick=async()=>{
 const report=['PGo 0.15.0',platform.name,'列表',activeFilter?.profile?'主页':activeFilter?.kind||(activeFilter?.author?'作者':query?'搜索':'首页'),sort.value,'第'+page+'页',...listTrace,note.textContent,mediaReport()].join(' · ');
 try{await navigator.clipboard.writeText(report);notify('诊断信息已复制')}catch{window.prompt('复制诊断信息',report)}
};

$('#playerReport').onclick=()=>$('#diagnose').onclick();
