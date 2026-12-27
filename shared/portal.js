function enabledDownloadSites(){
 return sites.ids.filter(id=>sites.allowed(id)&&sites.get(id).capabilities.download).join(',');
}
function enabledPlaybackSites(){
 return sites.ids.filter(id=>sites.allowed(id)&&sites.get(id).capabilities.nativePlayback).join(',');
}
async function syncDownloadSites(){
 if(!platform.downloads||(!platform.mobile&&sites.ids.length===1))return;
 try{
  const data=await platform.downloads.request(new URLSearchParams({op:'sites',enabledSites:enabledDownloadSites(),playbackSites:enabledPlaybackSites()}));
  if(data?.error)throw Error();
 }catch{notify('下载来源同步失败，请重新打开应用')}
}
// Keep the original PH fields for v2 backup and sync compatibility.
const portal=(()=>{
 const homes=new Map(),rankedHomes=new Map(),catalogs=new Map(),checks=new Map(),pending=new Map();
 let buckets={};
 function saveBucket(){
  buckets[sites.get().id]={searches,muted:window.pgoRecs?.snapshot(),recV2:window.pgoRecs?.snapshotV2?.()};
 }
 function activate(){
  const id=sites.get().id,data=buckets[id]||{};
  window.pgoVideo?.prime?.();
  following=followingBySite[id]??=[];
  searches=Array.isArray(data.searches)?data.searches.filter(s=>typeof s==='string').slice(0,30):[];
  window.pgoRecs?.restore(data.muted);
  window.pgoRecs?.restoreV2?.(data.recV2);
 }
 function snapshot(){
  saveBucket();
  const {ph,...siteData}=buckets;
  return {...ph,siteData};
 }
 function unpackBuckets(data){
  return {...data.siteData,ph:{searches:data.searches,muted:data.muted,recV2:data.recV2}};
 }
 function restore(data){
  clearHomes();
  sites.select(prefs.activeSite||'ph');
  buckets=unpackBuckets(data);activate();
  syncDownloadSites();
  window.siteUI?.sync();window.pgoCustomTabs?.sync?.();
 }
 function merge(data,combine){
  saveBucket();
  for(const [id,next] of Object.entries(unpackBuckets(data))){
   if(!/^[a-z][a-z0-9_-]*$/.test(id)||Object.prototype.hasOwnProperty.call(Object.prototype,id))continue;
   buckets[id]=combine(buckets[id]||{},next||{});
  }
  activate();
  if(typeof epMaintenance!=='undefined')queueMicrotask(()=>epMaintenance.run(true));
 }
 function clearHomes(){
  window.pgoTopicMeta?.clear();
  window.pgoTopicSources?.clear();
  window.pgoSiteFollows?.activity?.clear();
  homes.clear();rankedHomes.clear();catalogs.clear();profileReader.clear();
  if(sites.ids.includes('eporner'))sites.get('eporner').clearCache?.();
  window.pgoSiteFollows?.reset();
  if(typeof savedHome!=='undefined')savedHome=null;
 }
 function rememberPosition(){
  if(savedHome&&homeCache===savedHome.cache&&!query&&!activeFilter&&
   ['discover','forYou'].includes(section)&&!$('#feed').hidden&&!prefs.private)
   savedHome.y=window.scrollY||0;
 }
 function rememberRanked(home){
  const site=sites.get();
  if(home.personal&&site.capabilities.localRanking&&!prefs.private)rankedHomes.set(site.id,home);
 }
 function openDefaultHome(){
  return load('',1,'weekly',null,!prefs.private&&!!sites.get().capabilities.personalized);
 }
 function openOrdinaryHome(order){
  // Returning to EP/XV opens For You. The previously active ordinary tab
  // can still resume its own page, deduplication cursor and scroll position.
  const site=sites.get(),state=homes.get(site.id),ordinary=state?.savedHome;
  const curMa=site.id==='missav'&&typeof advFilter!=='undefined'?((advFilter.version||'')+'|'+(advFilter.cast||'')):'';
  if(site.capabilities.localRanking&&personalized&&!prefs.private&&ordinary?.cache&&!ordinary.personal&&(ordinary.maFilter||'')===curMa){
   state.savedHome=null;
   if(!order||ordinary.order===order){
    rememberPosition();savedHome=ordinary;
    return restoreHome();
   }
  }
  return load('',1,order||'weekly');
 }
 async function catalog(tags,letter,offset){
  const live=sites.capture(),id=sites.get().id,key=JSON.stringify([id,tags,letter,offset]);
  if(!prefs.private&&catalogs.has(key))return catalogs.get(key);
  const data=await request(tags?{kind:'tags',value:letter,offset}:{kind:'categories'});
  if(!live())throw new DOMException('已切换站点','AbortError');
  if(!prefs.private){
   if(catalogs.size>=24)catalogs.delete(catalogs.keys().next().value);
   catalogs.set(key,data);
  }
  return data;
 }
 function cancelBrowse(){
  window.pgoSiteFollows?.reset();
  controller?.abort();controller=null;if(!playing)window.pgoCredits?.cancel?.();
  peopleSearchCtrl?.abort();++catalogId;if(!playing)++detailId;
  window.pgoInfinite?.reset();if(!playing)window.pgoWarm?.stop();window.pgoBatch?.exit();
  window.pgoCovers?.cancelBrowse?.();window.pgoRecs?.leaveSite?.();
  favPicked.clear();favBatchMode=false;
  if(document.body.classList.contains?.('verticalMode'))window.pgoVertical?.exit();
 }
 function switchSite(next){
  if(!prefs.enabledSites.includes(next)||next===sites.get().id)return false;
  if(inImmersiveView()){notify('请先退出沉浸浏览');return false}
  sites.get(next);rememberPosition();
  if(!prefs.private)homes.set(sites.get().id,{savedHome:homeNeedsReload?null:savedHome,filters:{...advFilter},letter:$('#letter').value});
  saveBucket();cancelBrowse();sites.select(next);
  prefs.activeSite=next;activate();
  showHome(next);
  persist();
  return true;
 }
 function showHome(next){
  const state=homes.get(next);
  savedHome=(sites.get().capabilities.localRanking?rankedHomes.get(next):state?.savedHome)||null;
  Object.assign(advFilter,{time:'',duration:'',quality:'',version:'',cast:''},state?.filters);
  $('#filterTime').value=advFilter.time;$('#filterDuration').value=advFilter.duration;$('#filterQuality').value=advFilter.quality;updateFilterBadge();window.pgoSyncMaQuick?.();
  $('#letter').value=state?.letter||'';
  $('#chips').replaceChildren();$('#catalogState').textContent='';$('#authorName').value=input.value='';
  $('#advFilters').hidden=true;$('#filterToggle').setAttribute('aria-expanded','false');
  if($('#searchSuggest'))$('#searchSuggest').hidden=true;
  resetProfileUI();query='';activeFilter=null;if(typeof activeCustomTab!=='undefined')activeCustomTab='';homeCache=listCache=null;homeNeedsReload=false;
  listTrace=[];listElapsed=null;$('#reportPreview').hidden=true;
  $('#authorTabs').hidden=$('#profile').hidden=$('#profileLink').hidden=true;
  section='discover';personalized=false;page=1;sort.value=savedHome?.order||'weekly';
  if(!mini)clear('discover');
  showList();grid.replaceChildren();scrollTopNow();
  $('#web').href=sites.get().base;$('#officialSite').href=sites.get().base;
  syncButtons();window.siteUI?.sync(true);window.pgoCustomTabs?.sync?.();
  if(savedHome?.cache&&!prefs.private)restoreHome();
  else openDefaultHome();
 }
 function afterReplace(){
  window.pgoSiteFollows?.activity?.clear();
  cancelBrowse();window.pgoRecs?.clearSessions?.();
  for(const ctrl of pending.values())ctrl.abort();
  pending.clear();checks.clear();
  showHome(sites.get().id);
 }
 function inImmersiveView(){
  return document.body.classList.contains?.('verticalMode')||document.body.classList.contains?.('deskFeedMode')||window.pgoVertical?.inAuthorReturn?.();
 }
 function setEnabled(id,on){
  sites.get(id);
  if(!on&&id===sites.get().id&&inImmersiveView()){notify('请先退出沉浸浏览');return false}
  const enabled=new Set(prefs.enabledSites);
  if(on&&id==='eporner')queueMicrotask(()=>epMaintenance.run(true));
  if(on)enabled.add(id);else enabled.delete(id);
  if(!enabled.size)return false;
  prefs.enabledSites=sites.ids.filter(key=>enabled.has(key));
  syncDownloadSites();
  if(!on){
   window.pgoSiteFollows?.activity?.clear();
   sites.get(id).clearCache?.();
   if(currentItem?.site===id&&sites.get(id).capabilities.nativePlayback)stopPlayback();
   window.pgoWarm?.sync();
   if(currentItem?.site===id){$('#downloadVideo').hidden=true;window.pgoCredits?.cancel?.()}
   pending.get(id)?.abort();pending.delete(id);checks.delete(id);
   window.pgoCovers?.cancelBrowse?.();
   if(section==='queue')renderQueue();
   if(section==='favorites'||section==='recent')renderPersonal();
  }
  if(!enabled.has(sites.get().id))switchSite(prefs.enabledSites[0]);
  else {window.pgoVideo?.prime?.();persist()}
  window.siteUI?.sync();
  syncButtons();
  if(currentItem?.site===id)$('#downloadVideo').hidden=!canDownloadItem(currentItem);
  return true;
 }
 async function check(id){
  if(!prefs.enabledSites.includes(id)||pending.has(id))return;
  const site=sites.get(id),ctrl=new AbortController(),started=Date.now();
  pending.set(id,ctrl);window.siteUI?.sync();
  const timer=setTimeout(()=>ctrl.abort(),10000);
  try{
   const result=await site.getHome({site:id,page:1,sort:'newest'},ctrl.signal,[]);
   if(!site.normalize(result).length||ctrl.signal.aborted)throw Error();
   if(pending.get(id)===ctrl)checks.set(id,site.capabilities.localDemo?'本地样例可用':'正常 · '+(Date.now()-started)+' ms');
  }catch{if(pending.get(id)===ctrl)checks.set(id,'检测失败')}
  finally{
   clearTimeout(timer);
   if(pending.get(id)===ctrl){pending.delete(id);window.siteUI?.sync()}
  }
 }
 return {invalidateHomePreferences(){
  // Other sites may have cached batches built with the previous content preferences.
  rankedHomes.clear();
  for(const state of homes.values())state.savedHome=null;
 },invalidateEp(){
  homes.delete('eporner');rankedHomes.delete('eporner');
  if(sites.get().id==='eporner'){
   const removed=sites.get().removed;
   for(const cache of [homeCache,listCache,savedHome?.cache])if(cache?.all)cache.all=cache.all.filter(i=>!removed.has(i.siteId));
  }
 },snapshot,restore,afterReplace,merge,clearHomes,rememberPosition,rememberRanked,openDefaultHome,openOrdinaryHome,catalog,switchSite,setEnabled,check,
  status:id=>pending.has(id)?'检测中…':checks.get(id)||'未检测'};
})();
