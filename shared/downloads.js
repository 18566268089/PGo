const downloadDialog=$('#downloads');
let dlTimer,dlGeneration=0,qualityKey='',fileSignature='';
let activeToken='',jobSignature='',lastBusy=false;
const jobTitles=new Map();
const downloadRights='仅下载您有权保存且获站点许可的公开、无保护视频。';
let rightsShown=false;
function downloadNotice(items){
 if(rightsShown||!items.some(it=>it?.site==='eporner'||it?.site==='xv'))return '';
 rightsShown=true;
 return ' · '+downloadRights;
}
function downloadRef(job){
 let ref;
 try{ref=job?{site:job.site??'ph',siteId:job.id}:storedIdentity($('#dlUrl').value.trim())}
 catch{throw Error('请粘贴有效的视频详情页或嵌入页链接')}
 const source=sites.get(ref.site);
 if(!sites.allowed(ref.site))throw Error('来源已停用');
 if(!source.capabilities.download)throw Error('此来源不支持下载');
 const valid=ref.site==='ph'?/^[-\w]{4,100}$/:ref.site==='eporner'?/^[a-zA-Z0-9]{1,80}$/:(ref.site==='jable'||ref.site==='missav')?/^[a-zA-Z0-9_-]{2,80}$/:/^[a-z0-9]{1,80}$/;
 if(typeof ref.siteId!=='string'||!valid.test(ref.siteId))throw Error('视频编号无效');
 if(source.removed?.has(ref.siteId))throw Error('视频已下架');
 return {site:ref.site,id:ref.siteId,uid:ref.site+':'+ref.siteId};
}
function downloadItemRef(item){
 const ref=identifyVideo(item);
 return downloadRef({site:ref.site,id:ref.siteId});
}
function canDownloadItem(item){
 if(!platform.downloads||!item?.page)return false;
 try{downloadItemRef(item);return true}catch{return false}
}
function downloadSource(site){
 return site&&sites.ids.includes(site)?sites.get(site).shortName+' · ':'';
}
function qualityLabel(q){return q==='best'?'最佳':q+'p'}
function jobLabel(job,i){
 const title=prefs.private||job.private?'视频 '+i:jobTitles.get((job.site??'ph')+':'+job.id)||job.title||job.id;
 return downloadSource(job.site)+title+' · '+qualityLabel(job.limit);
}
function renderJobs(data){
 const waiting=data.pending||[],failed=data.failed||[],actives=data.actives||[];
 activeToken=data.active?.token||'';lastBusy=data.busy||data.toolsChecking;
 if(actives.length>1){
  $('#dlActive').textContent='正在同时下载 '+actives.length+' 个任务 · '+jobLabel(actives[0],1);
 }else{
  $('#dlActive').textContent=data.active?(data.phase==='probe'?'检测中 · ':'下载中 · ')+jobLabel(data.active,1):'';
 }
 if(data.concurrency&&$('#dlConcurrency'))$('#dlConcurrency').value=String(data.concurrency);
 const extraActives=actives.slice(1);
 const sig=JSON.stringify([prefs.private,prefs.enabledSites,extraActives,waiting,failed]);
 if(sig===jobSignature)return;
 jobSignature=sig;
 $('#waitingTitle').textContent='等待下载 · '+waiting.length;
 $('#clearWaiting').disabled=!waiting.length;
 function activeRow(job,i){
  const r=node('div','row',''),cancel=node('button','','取消');
  window.desktopUI?.job(r,job,i);
  r.append(node('span','','[下载中] '+jobLabel(job,i+2)),node('small','',job.message||'正在下载…'));
  cancel.onclick=()=>dlRequest('cancel',job);
  r.append(cancel);return r;
 }
 function row(job,i){
  const r=node('div','row',''),remove=node('button','','移除');
  window.desktopUI?.job(r,job,i);
  const enabled=sites.allowed(job.site??'ph');
  r.append(node('span','',jobLabel(job,i+1)+(enabled?'':' · 来源已停用')));
  if(job.reason){
   const retry=node('button','','重试');
   retry.disabled=!enabled;
   retry.onclick=()=>dlRequest('start',job);
   r.append(node('small','',job.reason),retry);
  }
  remove.onclick=()=>dlRequest('remove',job);r.append(remove);return r;
 }
 $('#waitingList').replaceChildren(...extraActives.map(activeRow),...waiting.map(row));
 $('#failedList').replaceChildren(...(failed.length?[node('h3','','下载失败 · '+failed.length),...failed.map(row)]:[]));
}
async function folderRequest(op){
 const target=$('#folderValue');
 $('#chooseFolder').disabled=$('#resetFolder').disabled=true;
 try{
  const result=await platform.downloads.request(new URLSearchParams({op}));
  target.textContent=result.error||result.folder;
 }catch{target.textContent='下载目录读取失败，请重新打开设置。'}
 finally{$('#chooseFolder').disabled=$('#resetFolder').disabled=false}
}
$('#chooseFolder').onclick=()=>folderRequest('choose');
$('#resetFolder').onclick=()=>folderRequest('resetFolder');
$('#clearWaiting').onclick=()=>{if(window.confirm('清空等待任务？当前下载将继续。'))return dlRequest('clear')};
function renderDownloads(data){
 renderJobs(data);
 $('#dlEngine').textContent='yt-dlp '+(data.engine?'已找到':'未安装')+'　·　FFmpeg '+(data.ffmpeg?'已找到':'未找到，仅尝试音视频一体格式');
 if(platform.mobile){
  $('#dlEngine').textContent='PH · 原生下载　EP / XV · yt-dlp '+(data.ytDlp===false?'不可用':'已就绪');
  $('#dlPause').hidden=!data.active||data.phase==='probe';
 }
 $('#dlInstall').textContent=data.engine?'更新引擎':'安装引擎';
 $('#dlResume').hidden=!data.paused;
 $('#dlResume').disabled=!!data.busy||!data.engine;
 $('#dlInstall').hidden=$('#dlTools').hidden=data.canInstall===false;
 $('#dlMessage').textContent=data.paused&&!data.busy&&data.phase!=='error'?(platform.mobile?'队列已暂停，点击“继续队列”恢复。':'队列已恢复，点击“继续队列”开始下载。'):data.message;
 if(!data.engine&&!data.busy&&data.phase==='idle'&&!data.toolsChecking)$('#dlMessage').textContent='请先安装或修复 yt-dlp 引擎。';
 $('#dlPath').textContent=data.folder;
 const progress=$('#dlBar');
 progress.hidden=!data.busy;
 const percent=data.message.match(/([\d.]+)%/);
 if(percent)progress.value=Number(percent[1]);else progress.removeAttribute('value');
 for(const id of ['dlInstall','dlProbe'])$('#'+id).disabled=!!data.busy;
 $('#dlStart').disabled=data.phase==='install'&&data.busy;
 $('#dlCancel').disabled=!data.busy||data.phase==='install';
 if(platform.mobile)$('#dlCancel').disabled=!data.active;
 window.desktopUI?.downloads(data);
 let ref;
 try{ref=downloadRef()}catch{}
 const heights=ref&&data.key===ref.id&&(data.keySite??'ph')===ref.site&&Array.isArray(data.heights)?data.heights:[];
 const sig=(ref?.uid||'')+'|'+heights.join(',')+'|'+prefs.quality;
 if(sig!==qualityKey){
  qualityKey=sig;
  const values=heights.length?[...heights]:qualityOptions.slice(1).map(Number);
  const bestFit=values.find(h=>h<=Number(prefs.quality));
  if(prefs.quality!=='best'&&!bestFit)values.push(Number(prefs.quality));
  $('#dlQuality').replaceChildren(...['best',...values].map(v=>{
   const opt=node('option','',v==='best'?'最佳可用':'不高于 '+v+'p');opt.value=String(v);return opt;
  }));
  $('#dlQuality').value=prefs.quality==='best'?'best':String(bestFit||prefs.quality);
 }
 const search=$('#dlFileSearch');
 if(search){
  search.hidden=!!prefs.private;
  if(prefs.private)search.value='';
  // A local search must not supersede an in-flight download command.
  search.oninput=()=>renderCompletedFiles(data);
 }
 renderCompletedFiles(data);
}
function renderCompletedFiles(data){
 const files=data.files||[];
 const searchQ=prefs.private?'':($('#dlFileSearch')?.value||'').trim().toLowerCase();
 const visible=searchQ?files.filter(f=>(f.private?'本地视频':downloadSource(f.site)+(f.name||'')).toLowerCase().includes(searchQ)):files;
 const listKey=JSON.stringify([prefs.private,searchQ,files]);
 if(listKey!==fileSignature){
  fileSignature=listKey;
  const selectedTokens=new Set();
  const batchBtn=$('#dlBatchDelete');
  const syncBatch=()=>{if(batchBtn){batchBtn.hidden=!platform.mobile||selectedTokens.size===0;batchBtn.textContent='删除所选 ('+selectedTokens.size+')'}};
  if(batchBtn){
   batchBtn.onclick=()=>{
    if(!selectedTokens.size)return;
    if(window.confirm('永久删除所选的 '+selectedTokens.size+' 个离线文件？')){
     dlRequest('deleteMany',{tokens:[...selectedTokens].join(',')});
     selectedTokens.clear();syncBatch();
    }
   };
   syncBatch();
  }
  $('#dlFiles').replaceChildren(...visible.map((file,i)=>{
   const row=node('div','row','');
   if(platform.mobile&&file.token){
    const chk=node('input','dlSelect','');chk.type='checkbox';
    chk.onchange=()=>{if(chk.checked)selectedTokens.add(file.token);else selectedTokens.delete(file.token);syncBatch()};
    row.append(chk);
    if(!prefs.private&&!file.private){
     const th=new Image();th.className='offlineThumb';th.alt='';th.loading='lazy';
     th.src='offlineThumb?token='+encodeURIComponent(file.token);th.onerror=()=>th.remove();
     row.append(th);
    }
   }
   const title=node('span','',prefs.private||file.private?'本地视频 '+(i+1):downloadSource(file.site)+file.name);
   const button=node('button','','播放');
   button.onclick=()=>{
    if(platform.mobile){dlRequest('play',file);return}
    downloadDialog.close();
    const v=player('local');v.src=platform.downloads.media(file.name);
    $('#miniName').textContent=prefs.private?'离线播放':file.name;
   };
   row.append(title,node('small','',(file.size/1048576).toFixed(1)+' MB'),button);
   if(platform.mobile){
    const del=node('button','','删除');
    del.onclick=()=>{if(window.confirm('永久删除此离线文件？'))dlRequest('delete',file)};
    row.append(del);
   }
   return row;
  }));
  if(!visible.length)$('#dlFiles').textContent=searchQ?'没有匹配的已下载文件':'暂无已完成的下载';
 }
 window.mobileDlUI?.sync?.({...data,files:visible});
 window.desktopUI?.completedCount?.(visible.length);
}
async function dlRequest(op='status',job=null){
 clearTimeout(dlTimer);const seq=++dlGeneration;
 const args=new URLSearchParams({op});
 const multi=platform.mobile||sites.ids.length>1;
 $('#dlError').textContent='';
 try{
  if(op==='install'&&job?.tool)args.set('tool',job.tool);
  if(multi&&op==='resume'){
   const state=await platform.downloads.request(new URLSearchParams({op:'status'}));
   if(state.error)throw Error(state.error);
   if(state.pending?.length&&state.pending.every(row=>!sites.allowed(row.site??'ph')))throw Error('请先启用暂停任务所属的来源');
  }
  if(multi&&['start','probe','resume'].includes(op))args.set('enabledSites',enabledDownloadSites());
  if(op==='cancel'||op==='pause')args.set('token',job?.token||activeToken);
  if(['remove','play','delete'].includes(op))args.set('token',job.token);
  if(op==='deleteMany')args.set('tokens',job?.tokens||'');
  if(op==='start'||op==='probe'){
   const {site,id,uid}=downloadRef(job);
   if(multi)args.set('site',site);
   const hidden=prefs.private||job?.private;
   if(hidden){
    jobTitles.delete(uid);
    if(multi)args.set('private','1');
   }else if(currentItem&&assetKey(currentItem)===uid){
    jobTitles.set(uid,currentItem.title);window.desktopUI?.rememberJob(uid,currentItem);
   }
   args.set('id',id);
   args.set('quality',job?.limit||$('#dlQuality').value||prefs.quality);
   const title=job?.title||jobTitles.get(uid);
   if(op==='start'&&!hidden&&title)args.set('title',String(title).slice(0,180));
  }
  const data=await platform.downloads.request(args);if(seq!==dlGeneration)return data;
  if(data.error)throw Error(data.error);
  renderDownloads(data);
  if(op==='start'){window.desktopUI?.added();window.mobileDlUI?.added?.()}
  if(op==='start'&&!data.paused)$('#dlMessage').textContent='已加入下载队列 · '+data.message;
  if((data.busy||data.toolsChecking)&&downloadDialog.open)dlTimer=setTimeout(()=>dlRequest(),data.toolsChecking?500:1000);
  return data;
 }catch(e){
  if(seq===dlGeneration&&lastBusy&&downloadDialog.open)dlTimer=setTimeout(()=>dlRequest(),2500);
  if(seq===dlGeneration)$('#dlError').textContent=e instanceof TypeError?'无法连接本地下载服务，请重新启动 PGo。':e.message;
  return {error:e.message||'下载请求失败'};
 }
}
async function quickDownload(item=currentItem,quiet=false){
 let ref;
 try{ref=downloadItemRef(item)}catch(e){
  const error=e.message||'无法识别当前视频链接';
  if(!quiet)notify(error);
  return {error,skipped:true};
 }
 if(!quiet&&!prefs.private&&!downloadDialog.open)$('#dlUrl').value=item.page;
 const limit=prefs.quality||'best';
 const label=limit==='best'?'最佳可用':'不高于 '+limit+'p';
 const res=await dlRequest('start',{site:ref.site,id:ref.id,limit,title:item.title});
 if(quiet)return res;
 if(res?.error){
  notify('下载失败：'+res.error);
  if(/引擎|yt-dlp/i.test(res.error))showDownloads(item);
  return res;
 }
 notify('已加入下载队列 · '+label+downloadNotice([item]));
 return res;
}
function showDownloads(item=null){
 qualityKey='';renderQualityDefaults();
 const video=item||((!platform.mobile||!mini)&&currentItem);
 if(video?.page&&canDownloadItem(video)){
  $('#dlUrl').value=video.page;
  if(!prefs.private)jobTitles.set(assetKey(video),video.title);
 }else if(platform.mobile)$('#dlUrl').value='';
 window.mobileDlUI?.openTask(!!item);
 if(window.desktopUI){window.desktopUI.openDownloads();return dlRequest('inspect')}
 downloadDialog.showModal();return dlRequest();
}
$('#downloadCenter').onclick=()=>showDownloads();
$('#downloadVideo').onclick=()=>quickDownload(currentItem);
$('#dlClose').onclick=()=>downloadDialog.close();
downloadDialog.onclose=()=>{if(downloadDialog.open)return;clearTimeout(dlTimer);dlGeneration++};
$('#dlUrl').oninput=()=>{renderQualityDefaults();try{qualityKey=downloadRef().uid+'||'+prefs.quality}catch{qualityKey=''}};
function renderQualityDefaults(){
 $('#dlQuality').replaceChildren(...qualityOptions.map(v=>{
  const opt=node('option','',v==='best'?'最佳可用':'不高于 '+v+'p');opt.value=v;return opt;
 }));
 $('#dlQuality').value=prefs.quality;
}
$('#dlInstall').onclick=()=>{
 if(window.confirm('从 yt-dlp 官方 GitHub 下载并校验 Windows 引擎？'))return dlRequest('install');
};
$('#dlRefresh').onclick=()=>dlRequest(window.desktopUI?'inspect':'status');
for(const [id,op] of Object.entries({dlResume:'resume',dlTools:'tools',dlProbe:'probe',dlStart:'start',dlCancel:'cancel',dlFolder:'folder'})){
 $('#'+id).onclick=()=>dlRequest(op);
}
