window.pgoCloudSync=(()=>{
 const CFG_KEY='pgo_gh_sync_cfg_v1';
 const META_KEY='pgo_gh_sync_meta_v1';
 const TOMBSTONE_TTL_MS=30*24*60*60*1000;
 const MAX_SNAPSHOTS=5;
 const DEBOUNCE_PUSH_MS=60*1000;
 const MIN_AUTO_PULL_MS=60*1000;
 const MIN_AUTO_PUSH_MS=180*1000;

 let busy=false,dirty=false,pushTimer=null,lastPullAt=0,lastPushAt=0,suppressDirty=false,started=false;

 function readJson(key,fallback){
  try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw):fallback}catch{return fallback}
 }
 function writeJson(key,val){
  try{localStorage.setItem(key,JSON.stringify(val))}catch{}
 }

 function getCfg(){
  const c=readJson(CFG_KEY,{});
  return {
   repo:typeof c.repo==='string'?c.repo.trim():'',
   branch:typeof c.branch==='string'?c.branch.trim():'',
   path:typeof c.path==='string'&&c.path.trim()?c.path.trim():'pgo-sync.enc.json',
   token:typeof c.token==='string'?c.token.trim():'',
   passphrase:typeof c.passphrase==='string'?c.passphrase:'',
   autoSync:c.autoSync===true,
   weeklySnapshot:c.weeklySnapshot!==false
  };
 }
 function saveCfg(patch){
  const next={...getCfg(),...patch};
  writeJson(CFG_KEY,next);
  return next;
 }

 function getMeta(){
  const m=readJson(META_KEY,{});
  return {
   sha:typeof m.sha==='string'?m.sha:'',
   etag:typeof m.etag==='string'?m.etag:'',
   lastSyncAt:Number(m.lastSyncAt)||0,
   lastSnapshotWeek:typeof m.lastSnapshotWeek==='string'?m.lastSnapshotWeek:'',
   tombstones:m.tombstones&&typeof m.tombstones==='object'?m.tombstones:{following:{},folders:{}}
  };
 }
 function saveMeta(patch){
  const next={...getMeta(),...patch};
  writeJson(META_KEY,next);
  return next;
 }

 function pruneTombstones(t){
  const now=Date.now(),out={following:{},folders:{}};
  for(const kind of ['following','folders']){
   const src=t?.[kind];
   if(!src||typeof src!=='object')continue;
   for(const [k,ts] of Object.entries(src)){
    const n=Number(ts)||0;
    if(n>0&&now-n<TOMBSTONE_TTL_MS)out[kind][k]=n;
   }
  }
  return out;
 }

 function mergeTombstones(a,b){
  const pa=pruneTombstones(a),pb=pruneTombstones(b);
  const out={following:{...pa.following},folders:{...pa.folders}};
  for(const kind of ['following','folders']){
   for(const [k,ts] of Object.entries(pb[kind])){
    if(!out[kind][k]||ts>out[kind][k])out[kind][k]=ts;
   }
  }
  return out;
 }

 function recordDelete(kind,key){
  if(!['following','folders'].includes(kind)||!key)return;
  const meta=getMeta();
  const t=pruneTombstones(meta.tombstones);
  t[kind][String(key)]=Date.now();
  saveMeta({tombstones:t});
 }

 function weekId(date=new Date()){
  const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  const day=d.getUTCDay()||7;
  d.setUTCDate(d.getUTCDate()+4-day);
  const yearStart=new Date(Date.UTC(d.getUTCFullYear(),0,1));
  const wk=Math.ceil((((d-yearStart)/86400000)+1)/7);
  return d.getUTCFullYear()+'-W'+String(wk).padStart(2,'0');
 }

 function sanitizeDataForCloud(raw){
  const data=JSON.parse(JSON.stringify(raw||{}));
  if(data.prefs&&typeof data.prefs==='object'){
   // Keep device-local / sensitive fields out of cloud backup
   for(const k of ['syncPin','lastSyncAddr','lastSyncCode','autoHostSync','autoSync','updateProxy','lockHash','lockSalt','lockBio','cols','folded','tray','lastUpdateCheck','ignoredUpdateVersion']){
    delete data.prefs[k];
   }
  }
  return data;
 }

 function isDataEmpty(data){
  if(!data||typeof data!=='object')return true;
  const folders=Array.isArray(data.folders)?data.folders.reduce((s,f)=>s+(Array.isArray(f?.items)?f.items.length:0),0):0;
  const fol=Array.isArray(data.following)?data.following.length:0;
  const folSites=data.followingBySite&&typeof data.followingBySite==='object'
   ?Object.values(data.followingBySite).reduce((s,a)=>s+(Array.isArray(a)?a.length:0),0):0;
  const recent=Array.isArray(data.recent)?data.recent.length:0;
  const queue=Array.isArray(data.queue)?data.queue.length:0;
  return folders===0&&fol===0&&folSites===0&&recent===0&&queue===0;
 }

 function setStatus(text){
  const el=$('#ghSyncStatus');
  if(el)el.textContent=text||'';
 }

 function setPill(text,cls=''){
  const el=$('#ghSyncPill');
  if(!el)return;
  el.textContent=text;
  el.className='ghPill'+(cls?' '+cls:'');
 }

 function updateLastTimeText(ts){
  const el=$('#ghSyncLastTime');
  if(!el)return;
  el.textContent=ts?('上次同步：'+fmtTime(ts)):'端到端加密 · 多设备异步合并';
 }

 function fmtTime(ts){
  if(!ts)return '从未同步';
  const d=new Date(ts);
  const pad=n=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes());
 }

 function configured(cfg){
  return !!(cfg.repo&&cfg.token&&cfg.passphrase.trim());
 }

 async function buildEncryptedPayload(tombstones){
  const raw=JSON.parse(snapshot());
  const clean=sanitizeDataForCloud(raw);
  const payload=JSON.stringify({
   format:'pgo-backup-v2',
   exportedAt:Date.now(),
   device:platform.mobile?'Android':'Windows',
   tombstones:pruneTombstones(tombstones),
   data:clean
  });
  return window.pgoBackup.encryptBackup(payload,getCfg().passphrase.trim());
 }

 async function decryptCloudPayload(text,passphrase){
  const parsed=JSON.parse(text);
  if(parsed?.format==='pgo-backup-enc-v1'){
   return window.pgoBackup.decryptBackup(parsed,passphrase.trim());
  }
  return parsed;
 }

 async function maybeWriteWeeklySnapshot(cfg,meta,encryptedText){
  if(!cfg.weeklySnapshot)return;
  const wk=weekId();
  if(meta.lastSnapshotWeek===wk)return;
  const snapPath='snapshots/'+wk+'.enc.json';
  const pullExisting=await platform.cloudSync({op:'pull',repo:cfg.repo,token:cfg.token,branch:cfg.branch,path:snapPath});
  const pushRes=await platform.cloudSync({
   op:'push',repo:cfg.repo,token:cfg.token,branch:cfg.branch,path:snapPath,
   content:encryptedText,sha:pullExisting?.sha||'',
   message:'snapshot('+(platform.mobile?'Android':'Windows')+'): '+wk
  });
  if(pushRes?.ok){
   saveMeta({lastSnapshotWeek:wk});
   const list=await platform.cloudSync({op:'listSnapshots',repo:cfg.repo,token:cfg.token,branch:cfg.branch,dir:'snapshots'});
   if(list?.ok&&Array.isArray(list.files)&&list.files.length>MAX_SNAPSHOTS){
    const sorted=list.files.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name)));
    const toDelete=sorted.slice(0,sorted.length-MAX_SNAPSHOTS);
    for(const f of toDelete){
     await platform.cloudSync({
      op:'deleteFile',repo:cfg.repo,token:cfg.token,branch:cfg.branch,
      path:f.path,sha:f.sha,message:'snapshot: prune '+f.name
     }).catch(()=>{});
    }
   }
  }
 }

 async function testConnection(){
  if(!platform.cloudSync){setStatus('当前环境不支持 GitHub 云同步');return}
  const cfg=readInputsAndSave();
  if(!cfg.repo||!cfg.token){setStatus('请先填写私有仓库名和 GitHub Token');return}
  setPill('检测中','busy');
  setStatus('正在检测仓库连接与权限…');
  const res=await platform.cloudSync({op:'test',repo:cfg.repo,token:cfg.token,branch:cfg.branch,path:cfg.path});
  if(!res||!res.ok){
   setPill('连接失败','err');
   setStatus(res?.error||'连接测试失败');
   return;
  }
  setPill(res.privateRepo?'已连接 · 私有':'⚠️ 公开仓库',res.privateRepo?'ok':'err');
  const privTip=res.privateRepo?'私有仓库 ✓':'⚠️ 公开仓库（强烈建议改用私有仓库！）';
  const fileTip=res.exists?('已存在云端备份（'+Math.max(1,Math.round((res.size||0)/1024))+' KB）'):'尚无云端备份（首次同步将自动创建）';
  setStatus(privTip+' · 分支 '+(res.defaultBranch||'main')+' · '+fileTip);
  if(!res.privateRepo)notify('警告：当前仓库为公开仓库，请更换为私有仓库以保护隐私');
 }

 async function sync(mode='merge',silent=false){
  if(!platform.cloudSync||busy)return null;
  const cfg=silent?getCfg():readInputsAndSave();
  if(!configured(cfg)){
   if(!silent)setStatus('请完整填写仓库名、GitHub Token 和端到端加密口令');
   return null;
  }
  if(!window.pgoBackup?.encryptBackup||!window.pgoBackup?.decryptBackup){
   if(!silent)setStatus('当前环境不支持加密备份模块');
   return null;
  }
  busy=true;
  const nowBtn=$('#ghSyncNowBtn');
  if(nowBtn)nowBtn.disabled=true;
  setPill('同步中…','busy');
  if(!silent)setStatus(mode==='pull_replace'?'正在拉取云端备份并恢复…':mode==='push_force'?'正在加密并强制推送到云端…':'正在执行双向智能同步…');
  try{
   const meta=getMeta();
   // Up to 3 attempts on 409 SHA optimistic-lock conflict
   for(let attempt=0;attempt<3;attempt++){
    const useEtag=mode==='merge'&&!dirty&&attempt===0?meta.etag:'';
    const pulled=await platform.cloudSync({
     op:'pull',repo:cfg.repo,token:cfg.token,branch:cfg.branch,path:cfg.path,etag:useEtag
    });
    if(!pulled||!pulled.ok){
     setPill('同步失败','err');
     if(!silent)setStatus(pulled?.error||'拉取云端失败');
     return pulled;
    }
    lastPullAt=Date.now();
    if(pulled.notModified&&mode==='merge'&&!dirty){
     const ts=Date.now();
     saveMeta({lastSyncAt:ts});
     setPill('已是最新','ok');updateLastTimeText(ts);
     if(!silent)setStatus('云端无新变化，当前已是最新');
     return {ok:true,notModified:true};
    }

    let remoteSha=pulled.sha||'';
    let mergedTombstones=pruneTombstones(meta.tombstones);

    if(mode==='pull_replace'){
     if(pulled.notFound){
      setStatus('云端尚无备份文件，无法恢复');
      return {ok:false,error:'云端无备份'};
     }
     let parsed;
     try{parsed=await decryptCloudPayload(pulled.content,cfg.passphrase)}
     catch{setStatus('解密失败：同步口令错误或云端文件已损坏');return {ok:false}}
     suppressDirty=true;
     try{
      const r=window.pgoBackup.mergeData(parsed.data||parsed,'replace');
      mergedTombstones=pruneTombstones(parsed.tombstones);
      saveMeta({sha:remoteSha,etag:pulled.etag||'',lastSyncAt:Date.now(),tombstones:mergedTombstones});
      dirty=false;
      setStatus('已以云端覆盖恢复 · '+r.folders+' 收藏夹 / '+r.following+' 关注 / '+r.recent+' 历史');
      notify('已从 GitHub 云端恢复数据');
     }finally{suppressDirty=false}
     return {ok:true};
    }

    if(mode==='push_force'){
     const localSnap=JSON.parse(snapshot());
     if(isDataEmpty(localSnap)&&!pulled.notFound){
      setStatus('已拦截：本地数据为空，禁止覆盖非空云端备份（如需恢复请点「以云端覆盖本地」）');
      return {ok:false};
     }
     const enc=await buildEncryptedPayload(mergedTombstones);
     const pushed=await platform.cloudSync({
      op:'push',repo:cfg.repo,token:cfg.token,branch:cfg.branch,path:cfg.path,
      content:enc,sha:remoteSha,
      message:'sync('+(platform.mobile?'Android':'Windows')+'): force push '+fmtTime(Date.now())
     });
     if(pushed?.conflict&&attempt<2)continue;
     if(!pushed||!pushed.ok){setStatus(pushed?.error||'推送失败');return pushed}
     lastPushAt=Date.now();dirty=false;
     saveMeta({sha:pushed.sha||remoteSha,etag:pushed.etag||'',lastSyncAt:Date.now(),tombstones:mergedTombstones});
     maybeWriteWeeklySnapshot(cfg,getMeta(),enc).catch(()=>{});
     setStatus('已加密强制推送到云端 · '+fmtTime(Date.now()));
     notify('已强制推送到 GitHub 私有仓库');
     return {ok:true};
    }

    // Default: bidirectional smart merge
    let mergeSummary=null;
    if(!pulled.notFound&&pulled.content){
     let parsed;
     try{parsed=await decryptCloudPayload(pulled.content,cfg.passphrase)}
     catch{
      if(!silent)setStatus('解密云端失败：请检查各设备加密口令是否一致');
      return {ok:false};
     }
     mergedTombstones=mergeTombstones(meta.tombstones,parsed.tombstones);
     suppressDirty=true;
     try{
      mergeSummary=window.pgoBackup.mergeData(parsed.data||parsed,'merge');
     }finally{suppressDirty=false}
    }

    const localSnap=JSON.parse(snapshot());
    if(pulled.notFound&&isDataEmpty(localSnap)){
     if(!silent)setStatus('云端和本地均暂无数据，无需上传');
     return {ok:true};
    }

    const enc=await buildEncryptedPayload(mergedTombstones);
    const pushed=await platform.cloudSync({
     op:'push',repo:cfg.repo,token:cfg.token,branch:cfg.branch,path:cfg.path,
     content:enc,sha:remoteSha,
     message:'sync('+(platform.mobile?'Android':'Windows')+'): '+fmtTime(Date.now())
    });
    if(pushed?.conflict){
     if(attempt<2)continue;
     if(!silent)setStatus('云端持续并发修改，请稍后重试');
     return pushed;
    }
    if(!pushed||!pushed.ok){
     if(!silent)setStatus(pushed?.error||'云端推送失败');
     return pushed;
    }
    lastPushAt=Date.now();dirty=false;
    const doneAt=Date.now();
    saveMeta({sha:pushed.sha||remoteSha,etag:pushed.etag||'',lastSyncAt:doneAt,tombstones:mergedTombstones});
    maybeWriteWeeklySnapshot(cfg,getMeta(),enc).catch(()=>{});
    setPill('已同步','ok');updateLastTimeText(doneAt);
    const detail=mergeSummary?(' · '+mergeSummary.folders+' 收藏夹 / '+mergeSummary.following+' 关注 / '+mergeSummary.recent+' 历史'):'';
    setStatus('云端双向同步完成'+detail);
    if(!silent)notify('GitHub 云同步完成');
    return {ok:true};
   }
  }catch(e){
   setPill('同步异常','err');
   if(!silent)setStatus('云同步异常：'+(e?.message||'请检查网络'));
   return {ok:false};
  }finally{
   busy=false;
   if($('#ghSyncNowBtn'))$('#ghSyncNowBtn').disabled=false;
  }
 }

 function readInputsAndSave(){
  return saveCfg({
   repo:($('#ghSyncRepo')?.value||'').trim(),
   branch:($('#ghSyncBranch')?.value||'').trim(),
   path:($('#ghSyncPath')?.value||'').trim()||'pgo-sync.enc.json',
   token:($('#ghSyncToken')?.value||'').trim(),
   passphrase:$('#ghSyncPass')?.value||'',
   autoSync:!!$('#ghSyncAuto')?.checked,
   weeklySnapshot:$('#ghSyncSnap')?!!$('#ghSyncSnap').checked:true
  });
 }

 function renderInputs(){
  const cfg=getCfg(),meta=getMeta();
  if($('#ghSyncRepo')&&document.activeElement!==$('#ghSyncRepo'))$('#ghSyncRepo').value=cfg.repo;
  if($('#ghSyncBranch')&&document.activeElement!==$('#ghSyncBranch'))$('#ghSyncBranch').value=cfg.branch;
  if($('#ghSyncPath')&&document.activeElement!==$('#ghSyncPath'))$('#ghSyncPath').value=cfg.path;
  if($('#ghSyncToken')&&document.activeElement!==$('#ghSyncToken'))$('#ghSyncToken').value=cfg.token;
  if($('#ghSyncPass')&&document.activeElement!==$('#ghSyncPass'))$('#ghSyncPass').value=cfg.passphrase;
  if($('#ghSyncAuto'))$('#ghSyncAuto').checked=cfg.autoSync;
  if($('#ghSyncSnap'))$('#ghSyncSnap').checked=cfg.weeklySnapshot;
  updateLastTimeText(meta.lastSyncAt);
  setPill(configured(cfg)?(meta.lastSyncAt?'已同步':'已配置'):'未配置',configured(cfg)?'ok':'');
  if($('#ghSyncStatus')&&!$('#ghSyncStatus').textContent){
   $('#ghSyncStatus').textContent=meta.lastSyncAt?('上次同步：'+fmtTime(meta.lastSyncAt)):'填入私有仓库、Token 与加密口令后即可跨设备同步。';
  }
 }

 function markDirty(){
  if(suppressDirty||prefs.private)return;
  dirty=true;
  const cfg=getCfg();
  if(!cfg.autoSync||!configured(cfg))return;
  if(pushTimer)clearTimeout(pushTimer);
  pushTimer=setTimeout(()=>{
   pushTimer=null;
   if(!dirty||prefs.private||busy)return;
   if(Date.now()-lastPushAt<MIN_AUTO_PUSH_MS){
    markDirty();
    return;
   }
   sync('merge',true);
  },DEBOUNCE_PUSH_MS);
 }

 function triggerAutoPull(){
  if(prefs.private||busy)return;
  const cfg=getCfg();
  if(!cfg.autoSync||!configured(cfg))return;
  if(Date.now()-lastPullAt<MIN_AUTO_PULL_MS)return;
  sync('merge',true);
 }

 function bindUI(){
  for(const id of ['#ghSyncRepo','#ghSyncBranch','#ghSyncPath','#ghSyncToken','#ghSyncPass','#ghSyncAuto','#ghSyncSnap']){
   const el=$(id);
   if(el)el.addEventListener('change',()=>{const c=readInputsAndSave();setPill(configured(c)?'已配置':'未配置',configured(c)?'ok':'')});
  }
  for(const btn of document.querySelectorAll('.ghEyeBtn')){
   btn.addEventListener('click',()=>{
    const target=$('#'+btn.dataset.eye);
    if(!target)return;
    target.type=target.type==='password'?'text':'password';
    btn.style.opacity=target.type==='text'?'1':'.72';
   });
  }
  $('#ghSyncTestBtn')?.addEventListener('click',()=>testConnection());
  $('#ghSyncNowBtn')?.addEventListener('click',()=>sync('merge',false));
  $('#ghSyncPullBtn')?.addEventListener('click',async()=>{
   const ok=await pgoDialog.ask({title:'以云端覆盖本地',message:'将使用 GitHub 私有仓库中的备份替换当前设备所有收藏、关注与历史，确定继续？',confirmText:'覆盖本地',cancelText:'取消'});
   if(ok.choice==='ok')sync('pull_replace',false);
  });
  $('#ghSyncPushBtn')?.addEventListener('click',async()=>{
   const ok=await pgoDialog.ask({title:'以本地强制推送',message:'将用当前设备的数据直接覆盖云端主备份文件，确定继续？',confirmText:'覆盖云端',cancelText:'取消'});
   if(ok.choice==='ok')sync('push_force',false);
  });
  document.addEventListener('visibilitychange',()=>{
   if(document.visibilityState==='visible')triggerAutoPull();
  });
  renderInputs();
 }

 function onPrefsRestored(){
  renderInputs();
  if(started)return;
  started=true;
  setTimeout(()=>triggerAutoPull(),5000);
 }

 if(typeof document!=='undefined')bindUI();
 return {sync,testConnection,markDirty,recordDelete,onPrefsRestored};
})();
