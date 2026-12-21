let folders=[{name:'默认收藏',items:[]}],recent=[],recording=false,selected=0,picking=null;
let favSortMode='default',favBatchMode=false;
const favPicked=new Set();
function favDurationSec(it){
 if(typeof parseDurationSec==='function')return parseDurationSec(it?.duration);
 const parts=String(it?.duration||'').trim().split(':').map(Number);
 return parts.length>=2&&parts.every(Number.isFinite)?parts.reduce((a,b)=>a*60+b,0):null;
}
function orderedFolderItems(folder){
 const list=[...(folder?.items||[])];
 if(favSortMode==='durDesc'||favSortMode==='durAsc'){
  const direction=favSortMode==='durAsc'?1:-1;
  return list.map(item=>({item,n:favDurationSec(item)}))
   .sort((a,b)=>Number.isFinite(a.n)&&Number.isFinite(b.n)?direction*(a.n-b.n):Number.isFinite(b.n)-Number.isFinite(a.n))
   .map(entry=>entry.item);
 }
 if(favSortMode==='views')return list.sort((a,b)=>(Number.isFinite(b.views)?b.views:-1)-(Number.isFinite(a.views)?a.views:-1));
 return list;
}
let held=[],revision=null,writes=Promise.resolve();
function pack(i){
 return {...signals({...i.raw,site:i.site||"ph"}),site:i.site,siteId:i.siteId,uid:i.uid,url:i.page,title:i.title,thumb:i.thumb,thumbs:i.covers?.urls.filter(x=>x!==i.thumb).slice(0,1),duration:i.duration,views:Number.isFinite(i.views)?i.views:undefined,at:i.at,position:i.position,watch:i.watch};
}
function snapshot(forSync=false){
 const local=forSync?sites.ids.filter(id=>sites.get(id).capabilities.localDemo):[];
 const browsing=portal.snapshot(),people={...followingBySite};
 for(const id of local){delete browsing.siteData[id];delete people[id]}
 const rows=items=>items.filter(item=>!local.includes(item.site)).map(pack);
 return JSON.stringify({
  schemaVersion:2,held:forSync?held.filter(x=>x.reason==='disabled'):held,
  ...browsing,
  prefs:forSync?undefined:prefs,followingBySite:people,saveSearch,
  folders:folders.map(f=>({name:f.name,cover:local.length&&f.cover?.startsWith('about:')?undefined:f.cover,items:rows(f.items)})),
  recent:rows(recent),queue:rows(queue),recording
 });
}
function libraryNotice(){
 return held.length?'已隔离 '+held.length+' 条来源未启用或信息不一致的记录，备份中保留原数据。':'';
}
function restore(raw){
 const data=decodeLibrary(raw);
 window.pgoVideo?.forget?.();
 folders=data.folders.length?data.folders:[{name:'默认收藏',items:[]}];
 held=data.held;
 followingBySite=data.followingBySite;saveSearch=data.saveSearch===true;
 selected=0;recent=data.recent;recording=data.recording===true;
 restorePrefs(data.prefs);
 portal.restore(data);
 if(typeof epMaintenance!=='undefined')queueMicrotask(()=>epMaintenance.run(true));
 queue.splice(0,queue.length,...data.queue);syncButtons();
}
async function initStore(){
 try{
  const result=await platform.read();
  if(!result.revision)throw Error();
  restore(result.data);revision=result.revision;
  $('#disk').textContent=libraryNotice();
  if(result.data.schemaVersion!==2&&result.revision!=='0')await persist();
 }catch(e){$('#disk').textContent=e.message?.includes('升级')?e.message:'本地数据读取失败，本次修改不会保存。请重启重试。'}
}
function persist(){
 if(!revision)return;
 const body=snapshot();
 writes=writes.then(async()=>{
  try{
   const result=await platform.save(revision,body);
   if(!result.revision)throw Error(result.error);
   revision=result.revision;$('#disk').textContent=libraryNotice();$('#prefState').textContent='已保存';
  }catch(e){
   $('#prefState').textContent='保存失败，请检查页面提示';
   $('#disk').textContent=e.message==='conflict'?'另一窗口已更新数据，本次修改未保存。请重新加载。':e.message==='size'?'数据超过 4 MB，未保存。请减少收藏或队列条目。':'本地保存失败，下一次修改时会重试。';
  }
 });
 return writes;
}
function remember(item){
 if(!recording||prefs.private)return;
 const previous=recent.find(x=>assetKey(x)===assetKey(item))||{};
 const {position}=previous;
 // Keep legacy feedback dated to the old play even if this new open fails.
 const watch=previous.watch&&!previous.watch.at&&Number.isSafeInteger(previous.at)&&previous.at>0?
  {...previous.watch,at:previous.at}:previous.watch;
 item=preserveVideoPeople(item,previous,true);
 const duration=item.duration||item.raw?.duration||previous.duration;
 const views=[item.views,item.raw?.views,previous.views].find(Number.isFinite);
 recent=[{...item,duration,views,position,watch,at:Date.now()},...recent.filter(x=>assetKey(x)!==assetKey(item))].slice(0,200);persist();
}
function refreshSaved(item){
 if(prefs.private)return;
 let changed=false;
 for(const list of [queue,recent,...folders.map(f=>f.items)]){
  if(list===recent&&!recording)continue;
  const i=list.findIndex(x=>assetKey(x)===assetKey(item));
  if(i>=0){list[i]=preserveVideoPeople({...item,at:list[i].at,position:list[i].position,watch:list[i].watch},list[i]);changed=true}
 }
 if(changed){persist();if(!$('#personal').hidden)renderPersonal()}
}
function contains(f,item){return f.items.some(i=>assetKey(i)===assetKey(item))}
function updateStar(b){
 const yes=folders.some(f=>contains(f,b.item));
 b.classList.toggle('marked',yes);b.textContent=yes?'★':'☆';b.title=yes?'管理收藏':'添加收藏';
}
function starButton(item){
 const b=node('button','star','');b.item=item;updateStar(b);b.onclick=()=>choose(item);return b;
}
function choose(item){
 if(!item)return;
 picking=item;choices();$('#picker').showModal();
}
function choices(){
 $('#choices').replaceChildren(...folders.map(f=>{
  const b=node('button','', (contains(f,picking)?'✓  ':'＋  ')+f.name+'  ·  '+f.items.length);
  b.onclick=()=>{toggleFavorite(f,picking);choices()};return b;
 }));
}
function changed(){
 persist();document.querySelectorAll('.star').forEach(updateStar);
 if(!$('#personal').hidden)renderPersonal();
}
function toggleFavorite(f,item){
 if(contains(f,item)){f.items=f.items.filter(x=>assetKey(x)!==assetKey(item));if(f.cover===item.page)delete f.cover}
 else f.items.unshift(item);
 changed();
}
function editFolder(rename=false){
 const name=window.prompt('收藏夹名称（最多 30 字）',rename?folders[selected].name:'')?.trim();
 if(!name)return;
 if(name.length>30||folders.some((f,i)=>f.name===name&&(!rename||i!==selected))){window.alert('名称过长或已存在');return}
 if(rename){
  const old='folder:'+folders[selected].name;
  for(const entry of held)if(entry.scope===old)entry.scope='folder:'+name;
  folders[selected].name=name;
 }
 else selected=folders.push({name,items:[]})-1;
 changed();return true;
}
function ensureFavTools(){
 if(typeof document.createElement!=='function')return null;
 let sortEl=$('#favSort'),batchBtn=$('#favBatchBtn'),batchBar=$('#favBatchBar');
 const headRow=$('#createFolder')?.parentElement;
 if(!sortEl&&headRow){
  sortEl=node('select','','');sortEl.id='favSort';sortEl.setAttribute('aria-label','收藏排序');
  for(const [v,t] of [['default','默认排序'],['durDesc','时长最长'],['durAsc','时长最短'],['views','播放最多']]){
   const o=node('option','',t);o.value=v;sortEl.append(o);
  }
  sortEl.onchange=()=>{favSortMode=sortEl.value;renderPersonal()};
  batchBtn=node('button','','批量管理');batchBtn.type='button';batchBtn.id='favBatchBtn';
  batchBtn.onclick=()=>{favBatchMode=!favBatchMode;favPicked.clear();renderPersonal()};
  headRow.append(sortEl,batchBtn);
 }
 if(!batchBar&&$('#folders')){
  batchBar=node('div','favBatchBar','');batchBar.id='favBatchBar';batchBar.hidden=true;
  const info=node('span','favBatchInfo','已选 0 部');info.id='favBatchInfo';
  const allBtn=node('button','','全选');allBtn.type='button';allBtn.id='favBatchAll';
  allBtn.onclick=()=>{
   const items=folders[selected]?.items||[];
   if(favPicked.size>=items.length)favPicked.clear();
   else items.forEach(x=>favPicked.add(assetKey(x)));
   renderPersonal();
  };
  const moveBtn=node('button','','移动到…');moveBtn.type='button';moveBtn.id='favBatchMove';
  moveBtn.onclick=()=>{
   if(!favPicked.size)return notify('请先选择视频');
   const targets=folders.map((f,i)=>({f,i})).filter(x=>x.i!==selected);
   if(!targets.length)return notify('请先新建其他收藏夹');
   let dlg=$('#favMoveDlg');
   if(!dlg){
    dlg=node('dialog','sheetDialog','');dlg.id='favMoveDlg';
    dlg.onclick=e=>{if(e.target===dlg)dlg.close()};
    document.body.append(dlg);
   }
   const box=node('div','sheetMenuBox','');
   box.append(node('div','sheetMenuTitle','将 '+favPicked.size+' 部视频移动到'));
   for(const {f} of targets){
    const b=node('button','',f.name+' ('+f.items.length+')');b.type='button';
    b.onclick=()=>{
     const src=folders[selected];
     const moving=src.items.filter(x=>favPicked.has(assetKey(x)));
     src.items=src.items.filter(x=>!favPicked.has(assetKey(x)));
     if(src.cover&&favPicked.has(assetKey({page:src.cover})))delete src.cover;
     for(const it of moving.reverse()){if(!contains(f,it))f.items.unshift(it)}
     favPicked.clear();favBatchMode=false;dlg.close();changed();
     notify('已移动 '+moving.length+' 部至「'+f.name+'」');
    };
    box.append(b);
   }
   const cancel=node('button','','取消');cancel.type='button';cancel.onclick=()=>dlg.close();
   box.append(cancel);dlg.replaceChildren(box);dlg.showModal();
  };
  const delBtn=node('button','danger','移出收藏');delBtn.type='button';delBtn.id='favBatchDel';
  delBtn.onclick=()=>{
   if(!favPicked.size)return notify('请先选择视频');
   const src=folders[selected];
   const n=favPicked.size;
   src.items=src.items.filter(x=>!favPicked.has(assetKey(x)));
   if(src.cover&&favPicked.has(assetKey({page:src.cover})))delete src.cover;
   favPicked.clear();favBatchMode=false;changed();
   notify('已移出 '+n+' 部收藏');
  };
  const doneBtn=node('button','primary','完成');doneBtn.type='button';
  doneBtn.onclick=()=>{favBatchMode=false;favPicked.clear();renderPersonal()};
  batchBar.append(info,allBtn,moveBtn,delBtn,doneBtn);
  $('#folders').after(batchBar);
 }
 return {sortEl,batchBtn,batchBar};
}
function renderPersonal(){
 const history=section==='recent';
 if(history&&favBatchMode){favBatchMode=false;favPicked.clear()}
 const items=history?recent:orderedFolderItems(folders[selected]);
 $('#personalTitle').textContent=history?'观看历史':'我的收藏';
 for(const id of ['createFolder','renameFolder','deleteFolder','folders'])$('#'+id).hidden=history;
 $('#deleteFolder').disabled=folders.length===1;
 $('#record').hidden=$('#wipe').hidden=!history;
 $('#record').disabled=prefs.private;
 $('#record').textContent=prefs.private?'隐私模式中':recording?'暂停记录':'开启记录';
 $('#wipe').disabled=!recent.length;
 const tools=ensureFavTools();
 if(tools?.sortEl){tools.sortEl.hidden=history||!items.length;tools.sortEl.value=favSortMode}
 if(tools?.batchBtn){
  tools.batchBtn.hidden=history||!items.length;
  tools.batchBtn.textContent=favBatchMode?'退出批量':'批量管理';
  tools.batchBtn.classList.toggle('primary',favBatchMode);
 }
 if(tools?.batchBar){
  tools.batchBar.hidden=history||!favBatchMode||!items.length;
  const info=$('#favBatchInfo');if(info)info.textContent='已选 '+favPicked.size+' 部';
  const allBtn=$('#favBatchAll');if(allBtn)allBtn.textContent=favPicked.size>=items.length&&items.length?'取消全选':'全选';
  const moveBtn=$('#favBatchMove');if(moveBtn)moveBtn.disabled=!favPicked.size||folders.length<2;
  const delBtn=$('#favBatchDel');if(delBtn)delBtn.disabled=!favPicked.size;
 }
 $('#folders').replaceChildren(...folders.map((f,i)=>{
  const b=node('button',i===selected?'primary':'',f.name+' · '+f.items.length);
  const cover=coverFor(f);
  if(cover&&sites.allowed(cover.site||'ph')){
   const img=new Image();img.alt='';img.loading='lazy';img.src=cover.thumb;img.onerror=()=>img.remove();b.append(img);
  }
  b.onclick=()=>{selected=i;favPicked.clear();renderPersonal()};return b;
 }));
 $('#description').textContent=history?(prefs.private?'隐私模式已暂停记录':recording?'正在记录':'已暂停记录')+(window.pgoRecs?' · 最近 200 条，含原生播放进度和观看偏好。':' · 仅记录最近打开的 200 个在线视频页面，不记录播放进度。'):items.length?(favBatchMode?'点击视频卡片勾选，支持批量移动到其他收藏夹或移出收藏。':'点击星标可同时收藏到多个文件夹。'):'点击视频封面左上角的 ☆ 添加收藏。';
 $('#personalGrid').replaceChildren(...items.map(i=>{
  const el=assetCard(i);
  if(!history&&favBatchMode){
   const on=favPicked.has(assetKey(i));
   el.classList.add('batchCard');el.classList.toggle('batchPicked',on);
   const badge=node('span','batchTick',on?'✓':'');
   el.append(badge);
   el.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();
    if(favPicked.has(assetKey(i)))favPicked.delete(assetKey(i));else favPicked.add(assetKey(i));
    renderPersonal();
   },true);
   return el;
  }
  if(!history&&i.thumb){
   const f=folders[selected],pin=node('button','pin',f.cover===i.page?'恢复自动封面':'设为封面');
   pin.onclick=()=>{if(f.cover===i.page)delete f.cover;else f.cover=i.page;changed()};
   el.append(pin);
  }
  if(history){
   const b=node('button','removeHistory','删除');
   b.onclick=()=>{recent=recent.filter(x=>assetKey(x)!==assetKey(i));changed()};
   el.append(node('small','',new Date(i.at).toLocaleString('zh-CN')),b);
  }
  return el;
 }));
}
for(const id of ['recent','favorites'])$('#'+id).onclick=()=>{
 section=id;clear('discover');showList();window.scrollTo(0,0);
};
$('#starNow').onclick=()=>choose(currentItem);
$('#done').onclick=()=>$('#picker').close();
$('#createHere').onclick=()=>{if(editFolder()){toggleFavorite(folders[selected],picking);choices()}};
$('#createFolder').onclick=()=>editFolder();
$('#renameFolder').onclick=()=>editFolder(true);
$('#deleteFolder').onclick=()=>{
 if(folders.length>1&&window.confirm('删除「'+folders[selected].name+'」及其中的收藏？其他收藏夹不受影响。')){
  held=held.filter(x=>x.scope!=='folder:'+folders[selected].name);
  folders.splice(selected,1);selected=0;changed();
 }
};
$('#record').onclick=()=>{recording=!recording;window.pgoRecs?.privacy();changed()};
$('#wipe').onclick=()=>{if(window.confirm('清空 PGo 观看历史？')){recent=[];held=held.filter(x=>x.scope!=='recent');window.pgoVideo?.forget();window.pgoRecs?.reset();changed()}};
$('main').inert=$('nav').inert=true;
initStore().finally(()=>{$('main').inert=$('nav').inert=false;document.body.classList.remove('starting');load('',1,'weekly',null,(!!platform.mobile||!!window.desktopUI)&&!prefs.private&&!!sites.get().capabilities.personalized&&!sites.get().capabilities.localRanking)});


