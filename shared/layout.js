function formatViews(n){
 if(n<10000)return n.toLocaleString('zh-CN');
 const unit=n>=1e8?1e8:1e4;
 return Number((n/unit).toFixed(1))+(unit===1e8?'亿':'万');
}
$('#loading').replaceChildren(...Array.from({length:8},()=>node('div','placeholder','')));
function showRail(related){
 const useRelated=Boolean(related&&currentItem);
 $('#watchRail').hidden=false;
 $('#showRelated').hidden=!currentItem;
 $('#showRelated').setAttribute('aria-pressed',String(useRelated));
 $('#showQueue').setAttribute('aria-pressed',String(!useRelated));
 $('#relatedPanel').hidden=!useRelated;
 $('#upNext').hidden=useRelated;
 if(!useRelated)renderRail();
 else if(sites.get(currentItem.site).capabilities.localRanking)renderPortalRelated(currentItem);
}
function renderPortalRelated(item){
 const target=$('#related'),state=$('#relatedState');
 target.replaceChildren();state.textContent='';
 if(document.body.classList.contains('verticalMode')||!sites.allowed(item.site))return;
 if(!sites.belongs(item)){state.textContent='切回视频所属站点可查看相关作品';return}
 // Keep the player's site separate from the browsing site. No outgoing queries,
 // and no history, queue or favorites in private mode.
 const candidates=[...(listCache?.all||[]),...(homeCache?.all||[]),...(savedHome?.cache?.all||[])];
 if(!prefs.private){
  candidates.push(...queue,...folders.flatMap(f=>f.items));
  if(recording)candidates.push(...recent);
 }
 const rows=window.pgoRecs?.relatedPortal(item,candidates)||[];
 state.textContent=rows.length?'本站已加载的相似作品 · '+rows.length:'本站已加载的作品中暂无匹配';
 target.replaceChildren(...rows.map(row=>attachCardMenu(card(row),row)));
}
function renderRail(){
 $('#showQueue').textContent='播放队列 · '+queue.length;
 if(!playing||$('#upNext').hidden)return;
 const index=indexOfItem(currentItem);
 $('#queueState').textContent=!queue.length?'点击视频卡片上的 ＋ 添加视频。':index<0?'点击任意视频开始播放':'正在播放第 '+(index+1)+' 部';
 $('#queueRail').replaceChildren(...queue.map((item,i)=>{
  const tile=assetCard(item);
  if(index===i){
   tile.className+=' activeVideo';
   tile.children[0].setAttribute('aria-current','true');
   tile.children[0].onclick=()=>notify('正在播放此视频');
  }else tile.children[0].onclick=()=>{playAt(i);showRail(false)};
  return tile;
 }));
}
$('#showRelated').onclick=()=>showRail(true);
$('#showQueue').onclick=()=>showRail(false);
const handle=$('#miniName'),viewer=$('#viewer');
let drag=null,anchor=null;
function clampMini(x,y,width,height,w,h){
 return {x:Math.max(0,Math.min(x,w-width)),y:Math.max(0,Math.min(y,h-height))};
}
function placeMini(){
 if(!mini||!anchor)return;
 const box=viewer.getBoundingClientRect();
 anchor=clampMini(anchor.x,anchor.y,box.width,box.height,window.innerWidth,window.innerHeight);
 viewer.style.setProperty('--miniX',anchor.x+'px');
 viewer.style.setProperty('--miniY',anchor.y+'px');
}
handle.onpointerdown=e=>{
 if(!mini||e.button!==0)return;
 const rect=viewer.getBoundingClientRect();
 drag={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};
 handle.setPointerCapture(e.pointerId);
};
handle.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return;
 anchor={x:e.clientX-drag.x,y:e.clientY-drag.y};placeMini();
};
handle.onlostpointercapture=handle.onpointercancel=handle.onpointerup=()=>{drag=null};
handle.ondblclick=()=>{
 anchor=null;
 viewer.style.removeProperty('--miniX');viewer.style.removeProperty('--miniY');
};
window.onresize=placeMini;
$('#miniSize').onclick=()=>{document.body.classList.toggle('largeMini');placeMini()};
