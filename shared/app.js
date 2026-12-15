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
 $('#downloadVideo').hidden=!platform.downloads||!item?.page;
 $('#cinema').hidden=false;
 currentItem=item;$('#starNow').hidden=!item;if(item)remember(item);playing=true;showRail(item&&section!=='queue');$('#minimize').hidden=false;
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
  $('#personal').hidden=true;$('#feed').hidden=$('#library').hidden=$('#queuePage').hidden=true;
  highlight(currentItem?'embed':'local');
  window.scrollTo(0,0);
 }
}
function stopPlayback(){
 playing=false;clear('discover');showList();restoreScroll(savedY);
}
$('#minimize').onclick=()=>setMini(true);
$('#expand').onclick=()=>setMini(false);
$('#closeMini').onclick=stopPlayback;
function indexOfItem(item){return queue.findIndex(i=>i.page===item?.page)}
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
 $('#previousVideo').hidden=!playing||indexOfItem(currentItem)<1;
 const more=indexOfItem(currentItem)+1<queue.length;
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
 const item=queue[n];if(item)openInput(item.page,item.raw);
}
function renderQueue(){
 $('#queueGrid').replaceChildren(...queue.map(card));
 $('#queueHint').textContent=queue.length?'共 '+queue.length+' 部 · 按加入顺序排列，使用“下一部”切换。':'点击视频封面右上角的 ＋，把想看的视频放到这里。';
 $('#emptyQueue').disabled=$('#playFirst').disabled=!queue.length;
}
$('#queue').onclick=()=>{section='queue';clear('discover');showList();window.scrollTo(0,0)};
$('#save').onclick=()=>toggleQueue(currentItem);
$('#previousVideo').onclick=()=>playAt(indexOfItem(currentItem)-1);
$('#playFirst').onclick=()=>playAt(0);
$('#miniNext').onclick=$('#nextVideo').onclick=()=>{
 const small=mini,y=scrollY;
 playAt(indexOfItem(currentItem)+1);
 if(small){setMini(true);window.scrollTo(0,y)}
};
$('#emptyQueue').onclick=()=>{
 if(queue.length&&window.confirm('清空已保存的播放队列？正在播放的视频会保留。')){
  queue.length=0;persist();syncButtons();renderQueue();
 }
};
platform.heartbeat();

