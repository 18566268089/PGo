let folders=[{name:'默认收藏',items:[]}],recent=[],recording=false,selected=0,picking=null;
let revision=null,writes=Promise.resolve();
function pack(i){
 return {...signals(i.raw),url:i.page,title:i.title,thumb:i.thumb,thumbs:i.covers?.urls.filter(x=>x!==i.thumb).slice(0,1),duration:i.duration,views:Number.isFinite(i.views)?i.views:undefined,at:i.at,position:i.position,watch:i.watch};
}
function snapshot(){
 return JSON.stringify({muted:window.pgoRecs?.snapshot(),recV2:window.pgoRecs?.snapshotV2?.(),prefs,following,searches,saveSearch,folders:folders.map(f=>({name:f.name,cover:f.cover,items:f.items.map(pack)})),recent:recent.map(pack),queue:queue.map(pack),recording});
}
function unpack(videos=[]){
 return normalize({videos}).map(i=>({...i,at:i.raw.at,position:i.raw.position,watch:i.raw.watch}));
}
function restore(data){
 const list=data.folders?.map(f=>({name:f.name,cover:f.cover,items:unpack(f.items)}));
 if(list?.length)folders=list;
 following=data.following||[];searches=data.searches||[];saveSearch=data.saveSearch===true;
 window.pgoRecs?.restore(data.muted);
 window.pgoRecs?.restoreV2?.(data.recV2);
 restorePrefs(data.prefs);
 selected=0;recent=unpack(data.recent);recording=data.recording===true;
 queue.splice(0,queue.length,...unpack(data.queue));syncButtons();
}
async function initStore(){
 try{
  const result=await platform.read();
  if(!result.revision)throw Error();
  restore(result.data);revision=result.revision;
 }catch{$('#disk').textContent='本地数据读取失败，本次修改不会保存。请重启重试。'}
}
function persist(){
 if(!revision)return;
 const body=snapshot();
 writes=writes.then(async()=>{
  try{
   const result=await platform.save(revision,body);
   if(!result.revision)throw Error(result.error);
   revision=result.revision;$('#disk').textContent='';$('#prefState').textContent='已保存';
  }catch(e){
   $('#prefState').textContent='保存失败，请检查页面提示';
   $('#disk').textContent=e.message==='conflict'?'另一窗口已更新数据，本次修改未保存。请重新加载。':e.message==='size'?'数据超过 4 MB，未保存。请减少收藏或队列条目。':'本地保存失败，下一次修改时会重试。';
  }
 });
 return writes;
}
function remember(item){
 if(!recording||prefs.private)return;
 const {position,watch}=recent.find(x=>x.page===item.page)||{};
 recent=[{...item,position,watch,at:Date.now()},...recent.filter(x=>x.page!==item.page)].slice(0,200);persist();
}
function refreshSaved(item){
 if(prefs.private)return;
 let changed=false;
 for(const list of [queue,recent,...folders.map(f=>f.items)]){
  const i=list.findIndex(x=>x.page===item.page);
  if(i>=0){list[i]={...item,at:list[i].at,position:list[i].position,watch:list[i].watch};changed=true}
 }
 if(changed){persist();if(!$('#personal').hidden)renderPersonal()}
}
function contains(f,item){return f.items.some(i=>i.page===item.page)}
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
 if(contains(f,item)){f.items=f.items.filter(x=>x.page!==item.page);if(f.cover===item.page)delete f.cover}
 else f.items.unshift(item);
 changed();
}
function editFolder(rename=false){
 const name=window.prompt('收藏夹名称（最多 30 字）',rename?folders[selected].name:'')?.trim();
 if(!name)return;
 if(name.length>30||folders.some((f,i)=>f.name===name&&(!rename||i!==selected))){window.alert('名称过长或已存在');return}
 if(rename)folders[selected].name=name;
 else selected=folders.push({name,items:[]})-1;
 changed();return true;
}
function renderPersonal(){
 const history=section==='recent',items=history?recent:folders[selected].items;
 $('#personalTitle').textContent=history?'观看历史':'我的收藏';
 for(const id of ['createFolder','renameFolder','deleteFolder','folders'])$('#'+id).hidden=history;
 $('#deleteFolder').disabled=folders.length===1;
 $('#record').hidden=$('#wipe').hidden=!history;
 $('#record').disabled=prefs.private;
 $('#record').textContent=prefs.private?'隐私模式中':recording?'暂停记录':'开启记录';
 $('#wipe').disabled=!recent.length;
 $('#folders').replaceChildren(...folders.map((f,i)=>{
  const b=node('button',i===selected?'primary':'',f.name+' · '+f.items.length);
  const cover=coverFor(f);
  if(cover){
   const img=new Image();img.alt='';img.loading='lazy';img.src=cover.thumb;img.onerror=()=>img.remove();b.append(img);
  }
  b.onclick=()=>{selected=i;renderPersonal()};return b;
 }));
 $('#description').textContent=history?(prefs.private?'隐私模式已暂停记录':recording?'正在记录':'已暂停记录')+(window.pgoRecs?' · 最近 200 条，含原生播放进度和观看偏好。':' · 仅记录最近打开的 200 个在线视频页面，不记录播放进度。'):items.length?'点击星标可同时收藏到多个文件夹。':'点击视频封面左上角的 ☆ 添加收藏。';
 $('#personalGrid').replaceChildren(...items.map(i=>{
  const el=card(i);
  if(!history&&i.thumb){
   const f=folders[selected],pin=node('button','pin',f.cover===i.page?'恢复自动封面':'设为封面');
   pin.onclick=()=>{if(f.cover===i.page)delete f.cover;else f.cover=i.page;changed()};
   el.append(pin);
  }
  if(history){
   const b=node('button','removeHistory','删除');
   b.onclick=()=>{recent=recent.filter(x=>x.page!==i.page);changed()};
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
  folders.splice(selected,1);selected=0;changed();
 }
};
$('#record').onclick=()=>{recording=!recording;window.pgoRecs?.privacy();changed()};
$('#wipe').onclick=()=>{if(window.confirm('清空 PGo 观看历史？')){recent=[];window.pgoVideo?.forget();window.pgoRecs?.reset();changed()}};
$('main').inert=$('nav').inert=true;
initStore().finally(()=>{$('main').inert=$('nav').inert=false;document.body.classList.remove('starting');load('',1,'weekly',null,!!platform.mobile&&!prefs.private)});


