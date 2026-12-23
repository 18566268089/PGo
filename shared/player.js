function openInput(link,summary){
 try{
 if(!link&&profileRef(input.value.trim()))return openProfile(input.value.trim());
 const target=link||input.value.trim();
 if(sites.get().id==='xv'&&!summary){
  const cat=target.match(/^https:\/\/www\.xvideos\.com\/c\/([a-zA-Z0-9_-]{1,80})\/?$/);
  if(cat)return selectFilter({kind:'categories[]',value:cat[1],label:'分类'});
 }
 const site=sites.get(summary?.site??(/^https?:\/\//i.test(target)?storedIdentity(target).site:undefined));
 if(!sites.allowed(site.id))throw Error('来源已停用');
 const r=site.route(link||input.value.trim());
 if(r.search){rememberSearch(input.value.trim());load(input.value.trim(),1,'relevance');return}
 const native=site.capabilities.nativePlayback&&window.pgoVideo;
 const requestedAt=Date.now();
 const portalNative=!site.capabilities.directEmbed&&!site.lookup&&!site.capabilities.embed&&site.capabilities.nativePlayback;
 if(site.capabilities.directEmbed||portalNative)summary={...summary,title:summary?.title||site.shortName+' · '+r.siteId};
 if(!native&&!site.capabilities.localDemo&&(!site.capabilities.embed||!r.url))throw Error('此来源暂无可用播放器');
 if(summary&&(summary.uid!==undefined&&summary.uid!==r.uid||summary.siteId!==undefined&&summary.siteId!==r.siteId))throw Error('视频来源不匹配');
 summary={title:'链接视频',...summary,site:r.site,siteId:r.siteId,uid:r.uid,url:r.page};
 if(stage.hidden||mini)savedY=scrollY;
 window.scrollTo(0,0);
 clear('embed',r.page);startPlayback({site:r.site,siteId:r.siteId,uid:r.uid,page:r.page,raw:summary,thumb:summary.thumb||'',title:summary.title});
 if(site.capabilities.localDemo){
  const v=document.createElement('video');v.autoplay=true;v.muted=true;v.controls=true;
  stage.append(v);msg.textContent='本地模拟播放 · 无远程媒体';
  drawProbe(v,currentItem.title);return;
 }
 original.href=r.page;original.hidden=false;
 if(site.capabilities.localRanking)window.desktopUI?.creator(summary);
 if(site.capabilities.directEmbed||portalNative){
  $('#details').hidden=false;$('#title').textContent=currentItem.title;
  $('#meta').textContent=[summary.duration,Number.isFinite(summary.views)?formatViews(summary.views)+' 次播放':'',summary.publish_date,summary.quality].filter(Boolean).join(' · ');
  $(platform.mobile?'#creatorRow':'#deskSiteCreatorRow')?.replaceChildren();$('#facets').replaceChildren();
  for(const kind of ['categories[]','tags[]'])for(const value of site.names(summary,kind).slice(0,10)){
   chip($('#facets'),{site:site.id,kind,label:labels[kind],value});
  }
  $('#detailState').textContent=site.shortName+' · 正在请求自动播放';
  window.pgoSiteFollows?.renderCreators(currentItem);
  if(native)window.pgoVideo.open(r,requestedAt);else webPlayer(r);
  if(portalNative&&typeof site.getVideoMeta==='function')hydratePortalMeta(site,r,detailId);
  return;
 }
 if(site.lookup){openOfficial(site,r,requestedAt);return}
 if(native){window.pgoVideo.open(r);details(r,summary);return}
 webPlayer(r);details(r,summary);
 }catch(e){notify(e.message)}
}
async function hydratePortalMeta(site,r,serial){
 const live=()=>serial===detailId&&currentItem?.uid===r.uid;
 for(let i=0;i<40;i++){
  if(!live())return;
  if(!/正在(?:请求自动播放|准备原生播放)/.test($('#detailState').textContent||''))break;
  await new Promise(res=>setTimeout(res,400));
 }
 if(!live())return;
 try{
  const meta=await site.getVideoMeta(r.siteId);
  if(!live()||!meta)return;
  const raw={...currentItem.raw,_metaLoaded:true};
  if(meta.title&&(!raw.title||raw.title.startsWith(site.shortName+' · ')))raw.title=meta.title;
  if(meta.author)raw.author=meta.author;
  if(meta.authorUrl)raw.authorUrl=meta.authorUrl;
  if(Array.isArray(meta.performers)&&meta.performers.length)raw.performers=meta.performers;
  if(meta.publish_date&&!raw.publish_date)raw.publish_date=meta.publish_date;
  if(Array.isArray(meta.tags)&&meta.tags.length&&!(raw.tags&&raw.tags.length))raw.tags=meta.tags;
  const updated=preserveVideoPeople({...currentItem,title:raw.title||currentItem.title,raw},currentItem,true);
  currentItem=updated;
  window.pgoJavMetaCache?.put?.(updated.uid,{performers:updated.raw?.performers,publish_date:updated.raw?.publish_date,tags:updated.raw?.tags});
  $('#title').textContent=$('#miniName').textContent=updated.title;
  $('#meta').textContent=[updated.duration||raw.duration,Number.isFinite(raw.views)?formatViews(raw.views)+' 次播放':'',raw.publish_date,raw.quality].filter(Boolean).join(' · ');
  $('#facets').replaceChildren();
  for(const kind of ['categories[]','tags[]'])for(const value of site.names(raw,kind).slice(0,10)){
   chip($('#facets'),{site:site.id,kind,label:labels[kind],value});
  }
  window.pgoSiteFollows?.renderCreators(updated);
  window.desktopUI?.creator?.(raw);
  window.pgoVertical?.onMetaUpdated?.(updated);
  const idx=indexOfItem(updated);if(idx>=0)queue[idx]=updated;
  refreshSaved(updated);
 }catch{}
}
async function openOfficial(site,r,requestedAt){
 const serial=detailId,live=()=>serial===detailId&&currentItem?.uid===r.uid;
 lastPlayer='EP 核对视频状态中';
 const back=node('a','epBack','Eporner 原页 ↗');back.href=r.page;back.target='_blank';back.rel='noopener noreferrer';
 stage.after(back);
 const status=node('div','epLoading','正在核对 EP 视频状态…');stage.replaceChildren(status);
 $('#details').hidden=false;$('#title').textContent=currentItem.title;
 $('#meta').textContent='';$('#facets').replaceChildren();$('#related').replaceChildren();
 $('#detailState').textContent='';$('#relatedState').textContent='';
 $(platform.mobile?'#creatorRow':'#deskSiteCreatorRow')?.replaceChildren();
 try{
  const detail=await site.lookup(r.siteId);
  if(!live())return;
  // Optional credits can be missing from the detail reply for the same video.
  const item=detail.uid===currentItem.uid?preserveVideoPeople(detail,currentItem,true):detail;
  currentItem=item;back.href=original.href=item.page;
  window.desktopUI?.creator(item.raw);
  window.pgoVertical?.onMetaUpdated?.(item);
  $('#title').textContent=$('#miniName').textContent=item.title;
  $('#meta').textContent=[item.duration,Number.isFinite(item.views)?item.views+' 次播放':'',item.raw.rating?'评分 '+item.raw.rating+' / 5':'',item.raw.publish_date,item.raw.quality].filter(Boolean).join(' · ');
  $('#detailState').textContent='EP · 正在请求自动播放';
  window.pgoSiteFollows?.renderCreators(item);
  for(const value of site.names(item.raw,'categories[]').slice(0,6))chip($('#facets'),{site:site.id,kind:'categories[]',label:'分类',value});
  for(const value of site.names(item.raw,'tags[]').slice(0,10))chip($('#facets'),{site:site.id,kind:'tags[]',label:'关键词',value});
  const idx=indexOfItem(item);if(idx>=0)queue[idx]=item;
  refreshSaved(item);syncButtons();stage.replaceChildren();
  const route=site.route(item.page);
  if(site.capabilities.nativePlayback&&window.pgoVideo){
   if(document.hidden||document.body.classList.contains('locked')){showEmbedRetry('已暂停');return}
   window.pgoVideo.open(route,requestedAt);
  }else webPlayer(route);
  if(!$('#relatedPanel').hidden)renderPortalRelated(item);
 }catch{
  if(!live())return;
  window.pgoVideo?.close();
  lastPlayer='EP 视频状态核对失败';
  window.pgoVertical?.useWeb?.(r.uid);
  epMaintenance.checkOne(r.siteId);
  status.textContent='无法核对 EP 视频，可能已下架或网络不可用。';
  const retry=node('button','primary','重试');retry.onclick=()=>{if(live())openInput(r.page,currentItem.raw)};
  status.append(retry);
 }
}
function showEmbedRetry(reason,fallback=''){
 const item=currentItem;
 window.pgoVideo?.close();
 window.pgoVertical?.useWeb?.(item.uid);
 const label=sites.get(item.site).shortName;
 const retry=node('button','primary','重新加载');
 retry.onclick=()=>{if(currentItem===item)openInput(item.page,item.raw)};
 const error=node('div','epLoading',label+' 嵌入页 '+reason+' ');
 error.append(retry);stage.replaceChildren(error);msg.textContent=$('#detailState').textContent=label+' · '+reason;
 lastPlayer=fallback+reason;
}
window.embedBackground=()=>{
 if(!playing||!['eporner','xv'].includes(currentItem?.site)||window.pgoVideo?.isNative?.())return;
 // Invalidate even a pending EP lookup so a late reply cannot start in the background.
 ++detailId;clearTimeout(timer);showEmbedRetry('已在后台停止');
};
window.embedFailure=(url,reason)=>{
 const frame=stage.querySelector('iframe');
 if(!['eporner','xv'].includes(currentItem?.site)||!frame||frame.src!==url)return;
 clearTimeout(timer);frame.onload=null;
 // Retry the canonical URL once on a rejected parameter, never on a denial or a rate limit.
 if(frame.pgoAuto&&/^HTTP (400|404|422)$/.test(reason)){
  const route=sites.get(currentItem.site).route(currentItem.page);
  stage.replaceChildren();webPlayer(route,false,frame.pgoFallback);return;
 }
 showEmbedRetry(reason,frame.pgoFallback);
};
function webPlayer(r,requestAuto=true,fallback=''){
 const site=sites.get(r.site);
 if(!sites.allowed(site.id)||!site.capabilities.embed||!r.url||site.route(r.page).url!==r.url){msg.textContent='此来源暂无可用嵌入播放器';return}
 const portalEmbed=r.site==='eporner'||r.site==='xv';
 if(portalEmbed)window.pgoVertical?.useWeb?.(r.uid);
 if(portalEmbed&&(document.hidden||document.body.classList.contains('locked'))){showEmbedRetry('已暂停',fallback);return}
 const openedAt=Date.now();lastPlayer=fallback+'加载中';
 const f=document.createElement('iframe');f.loading='eager';f.fetchPriority='high';f.title='官方嵌入播放器';f.allow='fullscreen; picture-in-picture';f.allowFullscreen=true;
 f.pgoFallback=fallback;
 msg.textContent='正在请求官方播放器…';
 timer=setTimeout(()=>{lastPlayer=fallback+'超过15秒';if(site.capabilities.directEmbed){$('#detailState').textContent='加载已超过 15 秒，请检查网络或返回重试'}msg.textContent='嵌入页加载已超过 15 秒，可打开原页对比。'},15000);
 f.onload=()=>{if(f.isConnected){
  clearTimeout(timer);
  lastPlayer=fallback+(Date.now()-openedAt)+'ms'+(portalEmbed?(f.pgoAuto?' · 已请求自动播放':' · 原地址重试'):'');
  if(portalEmbed)$('#detailState').textContent=site.shortName+' 官方播放器 · '+(f.pgoAuto?'若未自动播放，请轻点画面':'请轻点画面播放');
  msg.textContent='嵌入页响应 '+lastPlayer+' · 不含视频缓冲时间';
 }};
 if(site.lookup){f.allow='fullscreen; xr-spatial-tracking';f.scrolling='no'}
 if(site.capabilities.directEmbed)f.referrerPolicy='no-referrer';
 // Keep input, API validation and saved URLs canonical. Only add a fixed hint
 // to a validated embed, never pass through user-provided parameters.
 f.pgoAuto=portalEmbed&&requestAuto;
 if(f.pgoAuto)f.allow="autoplay 'src'; "+f.allow;
 f.src=r.url+(f.pgoAuto?'?autoplay=1':'');
 stage.append(f);if(!site.lookup&&!site.capabilities.directEmbed)controls(f,false);
}
$('form').onsubmit=e=>{e.preventDefault();openInput()};
$('#embed').onclick=()=>{if(playing)setMini(false);else home();input.focus()};
$('#local').onclick=()=>{const p=$('#pick');p.value='';p.click()};
function player(mode){
 clear(mode);startPlayback(null);const v=document.createElement('video');v.controls=true;v.autoplay=true;stage.append(v);controls(v,true);
 msg.textContent='准备播放…';
 v.onerror=()=>{if(v.isConnected)msg.textContent='无法播放，请检查媒体格式或编码支持'};
 v.onplaying=()=>{if(v.isConnected)msg.textContent=mode==='local'?'本地视频播放中':'自检中，等待画面更新…'};
 return v;
}
$('#pick').onchange=e=>{const file=e.target.files[0];if(file)player('local').src=blob=URL.createObjectURL(file)};
function probe(){
 const v=player('probe');v.muted=true;drawProbe(v);
}
function drawProbe(v,label){
 const c=document.createElement('canvas');c.width=960;c.height=480;
 const ctx=c.getContext('2d'),start=performance.now();
 function draw(t){
 const time=(t-start)/1000;
 ctx.fillStyle='#17191f';ctx.fillRect(0,0,960,480);
 ctx.fillStyle='#ffac54';ctx.fillRect(200,290,560*(time%5)/5,5);
 ctx.textAlign='center';ctx.font='bold 52px Segoe UI';ctx.fillText((label||'PGo')+'   /   '+time.toFixed(2)+' s',480,235,900);
 anim=requestAnimationFrame(draw);
 }
 draw(start);stream=c.captureStream(24);v.srcObject=stream;
 if(label)return;
 v.ontimeupdate=()=>{if(v.isConnected&&v.currentTime>0.1&&v.videoWidth===960){msg.textContent='本地动态图像播放通过 · 未测试网络、声音和远程视频编码';document.body.dataset.media='ok'}};
}
$('#demo').onclick=$('#probe').onclick=probe;

async function details(r,summary){
 const id=detailId, status=$('#detailState'),rel=$('#relatedState');
 const inVertical=!!document.body?.classList?.contains?.('verticalMode');
 if(inVertical&&summary&&(owner(summary)||summary.title!=='链接视频'))return;
 $('#details').hidden=false;$('#title').textContent=summary?.title||'视频详情';
 $('#facets').replaceChildren();$('#related').replaceChildren();$('#meta').textContent='';
 status.textContent='正在查询详情…';rel.textContent='等待视频信息';
 window.desktopUI?.creator(summary||{});
 window.pgoCredits?.render(owner(summary||{}),true);
 let v=summary,info='详情接口已返回';
 try{
  const site=sites.get(r.site);
  const data=await request({site:r.site,kind:'detail',value:site.videoKey(r.page)});
  const d=site.detailVideo(data,r.page,true);
  if(!d)throw Error('没有视频信息');
  v={...summary,...d};
  if(window.pgoCredits)v=window.pgoCredits.merge(summary,d);
 }catch(e){info='详情读取失败 · '+e.message+(summary?'，使用列表信息':'')}
 if(id!==detailId)return;
 if(v)v={...v,site:r.site};
 if(window.pgoCredits&&!v)v={title:currentItem.title,url:r.page};
 if(!v){status.textContent=info;rel.textContent='暂无可匹配的数据';return}
 $('#title').textContent=v.title||'视频详情';
 currentItem=normalize({site:r.site,videos:[{...v,site:r.site,url:r.page}]})[0]||currentItem;
 window.pgoVertical?.onMetaUpdated?.(currentItem);
 if(inVertical)return;
 $('#miniName').textContent=currentItem.title;refreshSaved(currentItem);
 const position=indexOfItem(currentItem);
 if(position>=0){queue[position]=currentItem;renderRail();if(section==='queue')renderQueue()}
 $('#meta').textContent=[v.duration,v.publish_date,v.views!=null?v.views+' 次播放':'',v.rating!=null?'评分 '+v.rating:''].filter(Boolean).join('  ·  ');
 window.desktopUI?.creator(v);
 const creator=owner(v);
 status.textContent=info+(creator?'':' · 未返回作者信息');
 if(window.pgoCredits)window.pgoCredits.complete(r.page,id,creator,info);
 else if(creator)chip($('#facets'),creator);
 for(const kind of ['stars[]','categories[]','tags[]'])
  for(const value of names(v,kind))chip($('#facets'),{site:r.site,kind,value,label:labels[kind]});
 const kind=names(v,'tags[]').length?'tags[]':'categories[]',value=names(v,kind)[0];
 if(!value){rel.textContent='缺少标签和分类，无法匹配';return}
 const basis='按'+labels[kind]+'「'+value+'」匹配';
 rel.textContent=basis+'…';
 try{
  const data=await request({site:r.site,kind,value,page:1,sort:'relevance'});
  if(id!==detailId)return;
  const list=normalize({...data,site:r.site}).filter(i=>i.page!==r.page&&matches({...i.raw,site:r.site},{site:r.site,kind,value})).slice(0,12);
  rel.textContent=basis+' · '+list.length+' 条';
  $('#related').replaceChildren(...list.map(card));
 }catch(e){if(id===detailId)rel.textContent='相关推荐请求失败 · '+e.message}
}
function controls(v,local){
 const state=$('#mediaState'),seek=$('#seek'),speed=$('#speed'),clock=$('#clock');
 $('#controls').className=local?'':'external';$('#controls').hidden=false;speed.value=local?prefs.rate||'1':'1';if(local)v.playbackRate=Number(speed.value);seek.value=0;clock.textContent='';
 for(const id of ['#toggle','#speed','#pip','#seek'])$(id).disabled=!local;
 $('#full').onclick=async()=>{try{await v.requestFullscreen()}catch{state.textContent='窗口不支持全屏'}};
 state.textContent=local?'等待媒体载入':'官方嵌入页 · 可测试全屏，播放控制请使用内置按钮';
 if(!local){
  v.addEventListener('load',()=>{
   if(!v.isConnected)return;
   const media=v.contentDocument?.querySelector('video');
   if(media)controls(media,true);
   else state.textContent='未检测到可直接控制的视频元素。跨域播放器请使用内置按钮，可测试外部全屏。';
  });return;
 }
 seek.disabled=true;
 const update=()=>{
  if(!v.isConnected)return;
  const valid=Number.isFinite(v.duration)&&v.duration>0;
  if(v.pgoProgress)v.pgoProgress();
  else{
   seek.disabled=!valid;
   if(valid)seek.value=Math.round(v.currentTime/v.duration*1000);
   clock.textContent=Math.floor(v.currentTime)+'s'+(valid?' / '+Math.floor(v.duration)+'s':'');
  }
  $('#toggle').textContent=v.paused?'播放':'暂停';
  state.textContent='可读取进度 · '+v.playbackRate+' 倍速 · '+(valid?'支持跳转':'直播流或时长未知');
 };
 for(const event of ['timeupdate','play','pause','ratechange','loadedmetadata'])v.addEventListener(event,update);
 $('#toggle').onclick=async()=>{try{if(v.paused)await v.play();else v.pause()}catch{state.textContent='无法播放此媒体'}};
 seek.oninput=()=>{if(Number.isFinite(v.duration))v.currentTime=v.duration*seek.value/1000};
 speed.onchange=()=>v.playbackRate=Number(speed.value);
 $('#pip').disabled=!document.pictureInPictureEnabled||!v.requestPictureInPicture;
 $('#pip').onclick=async()=>{try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture()}catch{state.textContent='画中画不可用'}};
}

