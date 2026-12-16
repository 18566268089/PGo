function openInput(link,summary){
 try{
 if(!link&&profileRef(input.value.trim()))return openProfile(input.value.trim());
 const r=route(link||input.value.trim());
 if(r.search){rememberSearch(input.value.trim());load(input.value.trim(),1,'relevance');return}
 if(stage.hidden||mini)savedY=scrollY;
 window.scrollTo(0,0);
 clear('embed');startPlayback({page:r.page,raw:summary||{url:r.page,title:'链接视频'},title:summary?.title||'链接视频'});
 original.href=r.page;original.hidden=false;
 if(window.pgoVideo){window.pgoVideo.open(r);details(r,summary);return}
 webPlayer(r);details(r,summary);
 }catch(e){notify(e.message)}
}
function webPlayer(r){
 const openedAt=Date.now();lastPlayer='加载中';
 const f=document.createElement('iframe');f.loading='eager';f.fetchPriority='high';f.title='官方嵌入播放器';f.allow='fullscreen; picture-in-picture';f.allowFullscreen=true;
 msg.textContent='正在请求官方播放器…';
 timer=setTimeout(()=>{lastPlayer='超过15秒';msg.textContent='嵌入页加载已超过 15 秒，可打开原页对比。'},15000);
 f.onload=()=>{if(f.isConnected){clearTimeout(timer);lastPlayer=(Date.now()-openedAt)+'ms';msg.textContent='嵌入页响应 '+lastPlayer+' · 不含视频缓冲时间'}};
 f.src=r.url;stage.append(f);controls(f,false);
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
 const v=player('probe');v.muted=true;
 const c=document.createElement('canvas');c.width=960;c.height=480;
 const ctx=c.getContext('2d'),start=performance.now();
 function draw(t){
 const time=(t-start)/1000;
 ctx.fillStyle='#17191f';ctx.fillRect(0,0,960,480);
 ctx.fillStyle='#ffac54';ctx.fillRect(200,290,560*(time%5)/5,5);
 ctx.textAlign='center';ctx.font='bold 52px Segoe UI';ctx.fillText('PGo   /   '+time.toFixed(2)+' s',480,235);
 anim=requestAnimationFrame(draw);
 }
 draw(start);stream=c.captureStream(24);v.srcObject=stream;
 v.ontimeupdate=()=>{if(v.isConnected&&v.currentTime>0.1&&v.videoWidth===960){msg.textContent='本地动态图像播放通过 · 未测试网络、声音和远程视频编码';document.body.dataset.media='ok'}};
}
$('#demo').onclick=$('#probe').onclick=probe;

async function details(r,summary){
 const id=detailId, status=$('#detailState'),rel=$('#relatedState');
 const inVertical=!!document.body?.classList?.contains?.('verticalMode');
 if(inVertical&&summary&&(owner(summary)||summary.title))return;
 $('#details').hidden=false;$('#title').textContent=summary?.title||'视频详情';
 $('#facets').replaceChildren();$('#related').replaceChildren();$('#meta').textContent='';
 status.textContent='正在查询详情…';rel.textContent='等待视频信息';
 window.desktopUI?.creator(summary||{});
 window.pgoCredits?.render(owner(summary||{}),true);
 let v=summary,info='详情接口已返回';
 try{
  const data=await request({kind:'detail',value:new URL(r.page).searchParams.get('viewkey')});
  const d=data.video?.video||data.video||data.videos?.[0]?.video||data.videos?.[0]||data.data?.video;
  if(!d||typeof d!=='object'||!(d.title||d.url||d.video_id))throw Error('没有视频信息');
  if(d.url&&route(d.url.replace(/^http:/,'https:')).page!==r.page)throw Error('视频编号不符');
  v={...summary,...d};
  if(window.pgoCredits)v=window.pgoCredits.merge(summary,d);
 }catch(e){info='详情读取失败 · '+e.message+(summary?'，使用列表信息':'')}
 if(id!==detailId)return;
 if(window.pgoCredits&&!v)v={title:currentItem.title,url:r.page};
 if(!v){status.textContent=info;rel.textContent='暂无可匹配的数据';return}
 $('#title').textContent=v.title||'视频详情';
 currentItem=normalize({videos:[{...v,url:r.page}]})[0]||currentItem;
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
  for(const value of names(v,kind))chip($('#facets'),{kind,value,label:labels[kind]});
 const kind=names(v,'tags[]').length?'tags[]':'categories[]',value=names(v,kind)[0];
 if(!value){rel.textContent='缺少标签和分类，无法匹配';return}
 const basis='按'+labels[kind]+'「'+value+'」匹配';
 rel.textContent=basis+'…';
 try{
  const data=await request({kind,value,page:1,sort:'relevance'});
  if(id!==detailId)return;
  const list=normalize(data).filter(i=>i.page!==r.page&&matches(i.raw,{kind,value})).slice(0,12);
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
  seek.disabled=!valid;
  if(valid)seek.value=Math.round(v.currentTime/v.duration*1000);
  clock.textContent=Math.floor(v.currentTime)+'s'+(valid?' / '+Math.floor(v.duration)+'s':'');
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

