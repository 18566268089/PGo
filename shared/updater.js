window.pgoUpdater=(()=>{
 const CHECK_INTERVAL_MS=6*60*60*1000;
 const LAST_CHECK_KEY='pgo_last_update_check';
 let latestInfo=null,pollTimer=null,checking=false,autoChecked=false;
 function readLastCheck(){
  try{return Number(localStorage.getItem(LAST_CHECK_KEY))||0}catch{return 0}
 }
 function writeLastCheck(ts){
  try{localStorage.setItem(LAST_CHECK_KEY,String(ts))}catch{}
 }

 function fmtSize(bytes){
  const n=Number(bytes)||0;
  if(n<=0)return '';
  if(n<1024*1024)return (n/1024).toFixed(0)+' KB';
  return (n/(1024*1024)).toFixed(1)+' MB';
 }

 function setProgress(pct,label){
  const wrap=$('#updateProgressWrap'),bar=$('#updateProgressBar'),txt=$('#updateProgressText');
  if(!wrap||!bar||!txt)return;
  if(pct==null){wrap.hidden=true;return}
  wrap.hidden=false;
  bar.style.width=Math.max(0,Math.min(100,pct))+'%';
  txt.textContent=label||'';
 }

 function setActions({download,cancel,install,releaseUrl}){
  const dl=$('#updateDownloadBtn'),can=$('#updateCancelBtn'),ins=$('#updateInstallBtn'),link=$('#updateReleaseLink'),row=$('#updateActionRow');
  if(dl)dl.hidden=!download;
  if(can)can.hidden=!cancel;
  if(ins)ins.hidden=!install;
  if(row)row.hidden=!(download||cancel||install);
  if(link){
   link.hidden=!releaseUrl;
   if(releaseUrl)link.href=releaseUrl;
  }
 }

 function setPill(text,isNew){
  const p=$('#updatePill');
  if(!p)return;
  p.hidden=!text;
  p.textContent=text||'';
  p.classList.toggle('hasNew',!!isNew);
 }

 function syncHeader(){
  const hostText=$('#hostInfo')?.textContent||'';
  const vm=hostText.match(/PGo\s+([0-9.]+)/);
  if(vm&&$('#updateVerBadge'))$('#updateVerBadge').textContent='v'+vm[1];
  if($('#updateEnvMeta'))$('#updateEnvMeta').textContent=platform.name||'';
 }

 function setStatus(text){
  const el=$('#updateStatus');
  if(el)el.textContent=text||'';
 }

 function stopPoll(){
  if(pollTimer){clearInterval(pollTimer);pollTimer=null}
 }

 async function refreshStatus(fromDownload){
  if(!platform.update)return null;
  try{
   const s=await platform.update({op:'status'});
   if(!s||s.ok===false)return s;
   if(s.state==='downloading'){
    const pct=Number(s.progress)||0;
    const sizeText=s.total>0?(fmtSize(s.downloaded)+' / '+fmtSize(s.total)):fmtSize(s.downloaded);
    setStatus('正在下载更新'+(s.version?' v'+s.version:'')+'…');
    setProgress(pct,pct+'%'+(sizeText?' · '+sizeText:''));
    setActions({cancel:true,releaseUrl:latestInfo?.htmlUrl});
   }else if(s.state==='verifying'){
    setStatus('正在校验安装包完整性 (SHA-256)…');
    setProgress(100,'校验中…');
    setActions({releaseUrl:latestInfo?.htmlUrl});
   }else if(s.state==='ready'){
    stopPoll();
    setStatus('新版本'+(s.version?' v'+s.version:'')+' 已就绪，点击下方按钮即可安装');
    setProgress(100,'已下载完成 · 点击立即安装');
    setActions({install:true,releaseUrl:latestInfo?.htmlUrl});
    if(fromDownload)notify('更新包已下载完成，可立即安装');
   }else if(s.state==='installing'){
    stopPoll();
    setStatus(platform.mobile?'正在拉起系统安装器…':'正在退出并替换为新版本，请稍候…');
    setProgress(100,'安装中…');
    setActions({});
   }else if(s.state==='error'){
    stopPoll();
    setStatus(s.error||'下载更新失败，可配置镜像前缀或前往发布页手动下载');
    setProgress(null);
    setActions({download:!!latestInfo?.assetUrl,releaseUrl:latestInfo?.htmlUrl});
   }else{
    stopPoll();
    setProgress(null);
    if(latestInfo?.hasUpdate){
     setActions({download:!!latestInfo.assetUrl,releaseUrl:latestInfo.htmlUrl});
    }
   }
   return s;
  }catch{
   return null;
  }
 }

 function openUpdateDialog(info){
  const dlg=$('#updateDialog');
  if(!dlg||!info)return;
  const title=$('#updateDlgTitle'),meta=$('#updateDlgMeta'),notes=$('#updateDlgNotes');
  if(title)title.textContent='发现新版本 v'+info.latest+(info.prerelease?'（测试版）':'');
  if(meta){
   const parts=['当前版本 v'+info.current];
   if(info.assetName)parts.push(info.assetName);
   if(info.assetSize>0)parts.push(fmtSize(info.assetSize));
   meta.textContent=parts.join(' · ');
  }
  if(notes)notes.textContent=(info.notes||'').trim()||'包含功能更新与体验优化。';
  const dlBtn=$('#updateDlgDownload'),openBtn=$('#updateDlgOpen');
  if(dlBtn)dlBtn.hidden=!info.assetUrl;
  if(openBtn){
   openBtn.hidden=!info.htmlUrl;
   if(info.htmlUrl)openBtn.href=info.htmlUrl;
  }
  if(!dlg.open)dlg.showModal();
 }

 async function check(silent=false){
  if(!platform.update||checking)return null;
  checking=true;
  const btn=$('#checkUpdateBtn');
  if(btn)btn.disabled=true;
  if(!silent)setStatus('正在检查 GitHub Releases 更新…');
  try{
   const res=await platform.update({
    op:'check',
    prerelease:!!prefs.updatePrerelease,
    proxy:prefs.updateProxy||''
   });
   if(!res||!res.ok){
    if(!silent)setStatus(res?.error||'检查更新失败，请检查网络或设置下载镜像前缀');
    return res;
   }
   latestInfo=res;
   if(!prefs.private)writeLastCheck(Date.now());
   if(res.hasUpdate){
    const sizeTip=res.assetSize>0?'（'+fmtSize(res.assetSize)+'）':'';
    setPill('新版本 v'+res.latest,true);
    setStatus('发现新版本 v'+res.latest+sizeTip+(res.prerelease?' · 测试版':''));
    setActions({download:!!res.assetUrl,releaseUrl:res.htmlUrl});
    if(!silent){
     openUpdateDialog(res);
    }else if(prefs.ignoredUpdateVersion!==res.latest){
     openUpdateDialog(res);
    }
   }else{
    setPill('已是最新',false);
    setStatus('当前已是最新版本（v'+res.current+'）');
    setProgress(null);
    setActions({releaseUrl:res.htmlUrl});
    if(!silent)notify('当前已是最新版本 v'+res.current);
   }
   return res;
  }catch(e){
   if(!silent)setStatus('检查更新失败：'+(e?.message||'网络异常'));
   return null;
  }finally{
   checking=false;
   if(btn)btn.disabled=false;
  }
 }

 async function download(){
  if(!platform.update||!latestInfo?.assetUrl){
   notify('当前发布页未找到适配本机的安装包');
   return;
  }
  const dlg=$('#updateDialog');
  if(dlg?.open)dlg.close();
  setStatus('正在连接下载服务器…');
  setProgress(0,'准备下载…');
  setActions({cancel:true,releaseUrl:latestInfo.htmlUrl});
  try{
   const res=await platform.update({
    op:'download',
    url:latestInfo.assetUrl,
    name:latestInfo.assetName,
    size:latestInfo.assetSize||0,
    sha256:latestInfo.sha256||'',
    version:latestInfo.latest||'',
    proxy:prefs.updateProxy||''
   });
   if(!res||res.ok===false){
    setStatus(res?.error||'无法启动下载');
    setProgress(null);
    setActions({download:true,releaseUrl:latestInfo.htmlUrl});
    return;
   }
   stopPoll();
   pollTimer=setInterval(()=>refreshStatus(true),350);
   refreshStatus(false);
  }catch(e){
   setStatus('启动下载失败：'+(e?.message||'网络异常'));
   setProgress(null);
   setActions({download:true,releaseUrl:latestInfo.htmlUrl});
  }
 }

 async function cancel(){
  if(!platform.update)return;
  stopPoll();
  await platform.update({op:'cancel'}).catch(()=>{});
  setStatus('已取消下载');
  setProgress(null);
  setActions({download:!!latestInfo?.assetUrl,releaseUrl:latestInfo?.htmlUrl});
 }

 async function install(){
  if(!platform.update)return;
  const res=await platform.update({op:'install'}).catch(e=>({ok:false,error:e?.message||'安装失败'}));
  if(!res||res.ok===false){
   setStatus(res?.error||'无法启动安装');
   notify(res?.error||'无法启动安装');
   return;
  }
  if(res.restarting){
   setStatus('正在关闭当前窗口并替换为新版本，请稍候…');
   notify('正在更新并重启 PGo…');
  }else{
   setStatus('已拉起系统安装器，请按提示完成更新');
  }
 }

 function bindUI(){
  const checkBtn=$('#checkUpdateBtn');
  if(checkBtn)checkBtn.onclick=()=>check(false);
  const dlBtn=$('#updateDownloadBtn');
  if(dlBtn)dlBtn.onclick=()=>download();
  const canBtn=$('#updateCancelBtn');
  if(canBtn)canBtn.onclick=()=>cancel();
  const insBtn=$('#updateInstallBtn');
  if(insBtn)insBtn.onclick=()=>install();

  const dlgDl=$('#updateDlgDownload');
  if(dlgDl)dlgDl.onclick=()=>download();
  const dlgLater=$('#updateDlgLater');
  if(dlgLater)dlgLater.onclick=()=>$('#updateDialog')?.close();
  const dlgSkip=$('#updateDlgSkip');
  if(dlgSkip)dlgSkip.onclick=()=>{
   if(latestInfo?.latest){
    prefs.ignoredUpdateVersion=latestInfo.latest;
    savePrefs();
    notify('已忽略 v'+latestInfo.latest+' 的自动提醒');
   }
   $('#updateDialog')?.close();
  };

  const autoChk=$('#autoCheckUpdatePref');
  if(autoChk)autoChk.onchange=e=>{prefs.autoCheckUpdate=e.target.checked;savePrefs()};
  const preChk=$('#updatePrereleasePref');
  if(preChk)preChk.onchange=e=>{prefs.updatePrerelease=e.target.checked;savePrefs()};
  const proxyIn=$('#updateProxyPref');
  if(proxyIn)proxyIn.onchange=e=>{
   const val=e.target.value.trim();
   if(val&&!/^https:\/\//i.test(val)){
    notify('镜像前缀必须以 https:// 开头');
    e.target.value=prefs.updateProxy||'';
    return;
   }
   prefs.updateProxy=val;
   savePrefs();
  };
 }

 function syncPrefs(){
  syncHeader();
  if($('#autoCheckUpdatePref'))$('#autoCheckUpdatePref').checked=prefs.autoCheckUpdate!==false;
  if($('#updatePrereleasePref'))$('#updatePrereleasePref').checked=!!prefs.updatePrerelease;
  if($('#updateProxyPref')&&document.activeElement!==$('#updateProxyPref'))$('#updateProxyPref').value=prefs.updateProxy||'';
 }

 function onPrefsRestored(){
  syncPrefs();
  if(autoChecked||!platform.update||prefs.private||prefs.autoCheckUpdate===false)return;
  autoChecked=true;
  const last=readLastCheck();
  if(Date.now()-last<CHECK_INTERVAL_MS)return;
  setTimeout(()=>{
   if(!prefs.private&&prefs.autoCheckUpdate!==false)check(true);
  },4000);
 }

 if(typeof document!=='undefined')bindUI();
 return {check,download,cancel,install,syncPrefs,onPrefsRestored};
})();
