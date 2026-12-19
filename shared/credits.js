// Keep the uploader separate from cast, tags and related video cards.
window.pgoCredits=(()=>{
 const {read,pack,combine,merge,parse,cardAuthor}=sites.get().credits;
 function avatar(f){
  const el=node('b','',Array.from(f.value)[0]);
  if(f.avatar&&!prefs.private){
   const img=new Image();img.alt='';img.referrerPolicy='no-referrer';
   img.onload=()=>el.replaceChildren(img);img.src=f.avatar;
  }
  return el;
 }
 function render(f,pending=false){
  const row=$('#creatorRow');if(!row){window.desktopUI?.credit(f);return}
  row.replaceChildren();
  if(!f){row.append(node('small','',pending?'正在查询上传者…':'未识别到上传者'));return}
  const go=node('button','',''),text=node('span','',f.value);
  text.append(node('small','',f.label+(f.profile?' · 查看主页':' · 搜索作品')));
  go.append(avatar(f),text);
  go.onclick=()=>!sites.belongs(currentItem)?notify('请先切到视频所属站点查看作者'):f.profile?loadProfile(f,1,false):f.author?openProfile(f.value,f.label==='频道'?'channels':'model'):selectFilter(f);
  row.append(go);
  if(!prefs.private&&sites.belongs(currentItem)){
   const follow=node('button','','');
   const update=()=>follow.textContent=following.some(x=>personKey(x)===personKey(f))?'已关注':'＋ 关注';
   follow.onclick=()=>{if(!sites.belongs(currentItem))return notify("请先切到视频所属站点关注");toggleFollow(f);update()};update();row.append(follow);
  }
 }
 let controller;
 async function complete(page,id,initial,info){
  controller?.abort();render(initial,true);
  if(initial?.profile&&initial.avatar)return;
  const ctrl=controller=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
  let f=initial,diagnostic='官网未提供可识别的上传者';
  try{
   const result=await sites.get('ph').getCreatorPage(sites.get('ph').videoKey(page),ctrl.signal);
   if(!result.html)throw Error();
   const extra=parse(result.html,page);
   if(extra){
    f=combine(initial,extra);
    diagnostic='已核对官网上传者';
   }
  }catch{diagnostic='官网上传者信息读取失败'}
  finally{clearTimeout(timer)}
  if(id!==detailId||currentItem?.page!==page||controller!==ctrl)return;
  render(f);$('#detailState').textContent=info+' · '+diagnostic;
  if(!f)return;
  currentItem.raw={...currentItem.raw,uploader:pack(f)};
  window.pgoVertical?.onMetaUpdated?.(currentItem);
  refreshSaved(currentItem);
  const idx=indexOfItem(currentItem);
  if(idx>=0){queue[idx]=currentItem;renderRail();if(section==='queue')renderQueue()}
 }
 return {read,pack,merge,parse,render,complete,cardAuthor,avatar,cancel:()=>controller?.abort()};
})();
