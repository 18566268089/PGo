let playing=false,mini=false,currentItem=null,section='discover',toastTimer;
const queue=[];
function highlight(id){
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.id===id));
}
function notify(text){
 const toast=$('#toast');toast.hidden=false;toast.textContent=text;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.hidden=true,2400);
}
function showList(){
 const queued=section==='queue';
 const personal=['recent','favorites'].includes(section);$('#personal').hidden=!personal;if(personal)renderPersonal();
 $('#feed').hidden=queued||personal;$('#queuePage').hidden=!queued;
 $('#library').hidden=true;
 if(queued)renderQueue();
 highlight(section);
 if(homeNeedsReload&&!queued&&!personal&&!query&&!activeFilter)load('',1,sort.value,null,personalized);
}
function startPlayback(item){
 $('#downloadVideo').hidden=!platform.downloads||!item?.page||!sites.get(item.site).capabilities.download;
 $('#cinema').hidden=false;
 currentItem=item;$('#starNow').hidden=!item;if($('#likeNow'))$('#likeNow').hidden=!item||prefs.private;if(item)remember(item);playing=true;showRail(item&&section!=='queue');$('#minimize').hidden=false;
 $('#miniName').textContent=item?.title||'本地播放';syncButtons();
}
function restoreScroll(y=savedY){
 const target=Math.max(0,Number(y)||0);
 window.scrollTo(0,target);
 if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>window.scrollTo(0,target));
}
function setMini(value){
 if(!playing)return;
 if(value)cinema(false);
 mini=value;$('#viewer').className=mini?'mini':'';
 $('#miniBar').hidden=!mini;
 if(mini){showList();placeMini();restoreScroll(savedY)}
 else{
  savedY=scrollY;
  if(currentItem&&sites.get(currentItem.site).capabilities.localRanking&&!$('#relatedPanel').hidden)renderPortalRelated(currentItem);
  $('#personal').hidden=true;$('#feed').hidden=$('#library').hidden=$('#queuePage').hidden=true;
  highlight(currentItem?'embed':'local');
  window.scrollTo(0,0);
 }
}
function stopPlayback(){
 if(window.pgoVertical?.inWebFeed?.())return window.pgoVertical.exit();
 const target=mini?scrollY:savedY;
 playing=false;clear('discover');showList();restoreScroll(target);
}
$('#minimize').onclick=()=>setMini(true);
$('#expand').onclick=()=>setMini(false);
$('#closeMini').onclick=stopPlayback;
function indexOfItem(item){return queue.findIndex(i=>assetKey(i)===assetKey(item))}
// Disabled sources stay in the queue. Navigation skips them without reordering it.
function queueStep(from,step){
 for(let i=from+step;i>=0&&i<queue.length;i+=step){
  if(sites.allowed(queue[i].site||'ph'))return i;
 }
 return -1;
}
function setAdd(btn,item){
 const exists=indexOfItem(item)>=0;
 btn.item=item;btn.textContent=exists?'✓':'＋';
 btn.title=exists?'移出播放队列':'加入播放队列';
 btn.className=exists?'add saved':'add';
}
function syncButtons(){
 window.pgoWarm?.sync();
 $('#count').textContent=queue.length;renderRail();
 $('#save').hidden=!currentItem;
 $('#save').textContent=indexOfItem(currentItem)<0?'＋ 加入队列':'✓ 移出队列';
 if($('#likeNow')){
  const likedNow=!!(currentItem&&window.pgoRecs?.isLiked?.(currentItem.page));
  $('#likeNow').hidden=!currentItem||prefs.private||!sites.belongs(currentItem)||!!sites.get(currentItem.site).capabilities.localDemo;
  $('#likeNow').textContent=likedNow?'♥ 已喜欢':'♡ 喜欢';
  $('#likeNow').classList.toggle('liked',likedNow);
 }
 const index=indexOfItem(currentItem);
 $('#previousVideo').hidden=!playing||queueStep(index,-1)<0;
 const more=queueStep(index,1)>=0;
 $('#nextVideo').hidden=$('#miniNext').hidden=!more;
 document.querySelectorAll('.add').forEach(b=>setAdd(b,b.item));
}
function toggleQueue(item){
 if(!item)return;
 const i=indexOfItem(item);
 if(i>=0)queue.splice(i,1);else queue.push(item);
 persist();notify(i>=0?'已移出播放队列':'已加入播放队列');
 syncButtons();if(section==='queue')renderQueue();
}
function playAt(n){
 const item=queue[n];if(!item)return;
 if(!sites.allowed(item.site||'ph'))return notify('来源已停用，可在设置中重新启用');
 openInput(item.page,{...item.raw,uid:item.uid,site:item.site||'ph'});
}
function renderQueue(){
 $('#queueGrid').replaceChildren(...queue.map(assetCard));
 $('#queueHint').textContent=queue.length?'共 '+queue.length+' 部 · 按加入顺序排列，使用“下一部”切换。':'点击视频封面右上角的 ＋，把想看的视频放到这里。';
 $('#emptyQueue').disabled=!queue.length;
 $('#playFirst').disabled=queueStep(-1,1)<0;
}
$('#queue').onclick=()=>{section='queue';clear('discover');showList();window.scrollTo(0,0)};
$('#save').onclick=()=>toggleQueue(currentItem);
if($('#likeNow'))$('#likeNow').onclick=()=>{
 if(!currentItem||!sites.belongs(currentItem)||!window.pgoRecs?.toggleLike)return;
 const on=window.pgoRecs.toggleLike(currentItem);
 syncButtons();notify(on?'已喜欢 · 将提高此类内容推荐权重':'已取消喜欢');
};
$('#previousVideo').onclick=()=>playAt(queueStep(indexOfItem(currentItem),-1));
$('#playFirst').onclick=()=>playAt(queueStep(-1,1));
$('#miniNext').onclick=$('#nextVideo').onclick=()=>{
 const small=mini,y=scrollY;
 playAt(queueStep(indexOfItem(currentItem),1));
 if(small){setMini(true);window.scrollTo(0,y)}
};
$('#emptyQueue').onclick=()=>{
 if(queue.length&&window.confirm('清空已保存的播放队列？正在播放的视频会保留。')){
  queue.length=0;held=held.filter(x=>x.scope!=='queue');persist();syncButtons();renderQueue();
 }
};
platform.heartbeat();

