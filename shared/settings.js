$('#hostInfo').textContent='PGo '+'0.61.0'+' · '+platform.name;
const themes=[
 ['琥珀','#ffad59','#101115','#191b22'],
 ['海盐','#7dcaff','#0b1521','#152639'],
 ['薄荷','#68e2bd','#0b1817','#152b28'],
 ['紫藤','#bfabff','#161320','#252037'],
 ['蔷薇','#ff9cb7','#1c1219','#311f2a'],
 ['青瓷','#99d8dc','#10191c','#1c2b31'],
 ['青柠','#bedc78','#14190f','#222c1d'],
 ['珊瑚','#ff927c','#1b1412','#31201b'],
 ['月光','#c8d2ea','#13161d','#222833'],
 ['曜黑','#f3f3f3','#030303','#151515']
];
const modes=['custom','straight','gay','lesbian','transgender','all'];
const qualityOptions=['best','2160','1440','1080','720','480','360'];
const colChoices=platform.mobile?[0,1,2,3]:[0,2,3,4,5,6];
const previewModes=['auto','frames','off'];
const vTapSeekChoices=[5,10,15,20,30];
const vDblSeekChoices=[15,20,30,45,60];
const bgMaskChoices=['follow','always','off'];
const weightKeys=[['history','观看兴趣',7],['saved','收藏相似',6],['follow','关注作者',5],['related','相关主题',4],['explore','探索发现',2]];
const weightPresets={
 balanced:{history:7,saved:6,follow:5,related:4,explore:2},
 interest:{history:9,saved:7,follow:3,related:4,explore:1},
 follow:{history:4,saved:4,follow:10,related:2,explore:2},
 explore:{history:3,saved:3,follow:3,related:4,explore:10}
};
function normalizeWeights(w){
 const out={};
 for(const [k,,def] of weightKeys){
  const v=Number(w?.[k]);
  out[k]=Number.isFinite(v)?Math.max(0,Math.min(10,Math.round(v))):def;
 }
 return out;
}
const BUILTIN_TABS=['forYou','featured','weekly','newest'];
function normalizeCustomTabEntry(item,siteId){
 if(typeof item==='string'){
  const q=item.replace(/\s+/g,' ').trim().slice(0,24);
  return q?{id:'topic:'+q.toLowerCase(),type:'topic',label:q,query:q}:null;
 }
 if(!item||typeof item!=='object')return null;
 if(item.type==='person'&&item.person&&typeof item.person==='object'){
  const p=item.person;
  const profile=typeof p.profile==='string'?p.profile.trim().slice(0,160):'';
  const val=typeof p.value==='string'?p.value.replace(/\s+/g,' ').trim().slice(0,40):'';
  if(!profile||!val)return null;
  const label=(typeof item.label==='string'?item.label:val).replace(/\s+/g,' ').trim().slice(0,24)||val.slice(0,24);
  return {id:'person:'+profile,type:'person',label,person:{site:p.site||siteId,role:p.role||'performer',profile,url:typeof p.url==='string'?p.url.slice(0,512):'',value:val,label:typeof p.label==='string'?p.label.slice(0,16):'女优',personId:typeof p.personId==='string'?p.personId.slice(0,32):undefined,author:!!p.author}};
 }
 const q=typeof item.query==='string'?item.query.replace(/\s+/g,' ').trim().slice(0,24):'';
 if(!q)return null;
 const label=(typeof item.label==='string'?item.label:q).replace(/\s+/g,' ').trim().slice(0,24)||q;
 return {id:'topic:'+q.toLowerCase(),type:'topic',label,query:q};
}
function normalizeCustomTabs(raw){
 const out={};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 for(const [id,arr] of Object.entries(raw)){
  if(!/^[a-z][a-z0-9_-]{0,31}$/.test(id)||!Array.isArray(arr))continue;
  const seen=new Set(),clean=[];
  for(const item of arr){
   const entry=normalizeCustomTabEntry(item,id);
   if(!entry||seen.has(entry.id))continue;
   seen.add(entry.id);clean.push(entry);
   if(clean.length>=20)break;
  }
  if(clean.length)out[id]=clean;
 }
 return out;
}
function normalizeTabLayout(raw){
 const out={};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 for(const [id,cfg] of Object.entries(raw)){
  if(!/^[a-z][a-z0-9_-]{0,31}$/.test(id)||!cfg||typeof cfg!=='object')continue;
  const order=[];
  for(const k of Array.isArray(cfg.order)?cfg.order:[])if(BUILTIN_TABS.includes(k)&&!order.includes(k))order.push(k);
  for(const k of BUILTIN_TABS)if(!order.includes(k))order.push(k);
  let hidden=[...new Set((Array.isArray(cfg.hidden)?cfg.hidden:[]).filter(k=>BUILTIN_TABS.includes(k)))];
  if(hidden.length>=BUILTIN_TABS.length)hidden=hidden.slice(0,BUILTIN_TABS.length-1);
  out[id]={order,hidden};
 }
 return out;
}
let prefs={activeSite:'ph',enabledSites:['ph'],customTabs:{},tabLayout:{},quality:'best',dlConcurrency:2,mode:'custom',hideMM:true,hideFF:true,theme:0,compact:false,cols:0,infinite:true,previewMode:'auto',vTapSeek:10,vDblSeek:30,bgPlay:false,bgMask:'follow',bgNoisyPause:true,bgAudioFocus:true,autoPip:false,lastSyncAddr:'',lastSyncCode:'',syncPin:'',autoHostSync:false,autoSync:false,recWeights:normalizeWeights(),lockHash:'',lockSalt:'',lockBio:false,lockTimeout:60,autoCheckUpdate:true,updatePrerelease:false,updateProxy:'',ignoredUpdateVersion:'',lastUpdateCheck:0,motion:true,private:false};
function fillColSelect(sel){
 if(!sel)return;
 sel.replaceChildren(...colChoices.map(n=>{
  const opt=node('option','',n?n+' 列':'自动列数');opt.value=String(n);return opt;
 }));
}
fillColSelect($('#colsPref'));fillColSelect($('#colsQuick'));
function coverFor(f){
 return f.items.find(i=>i.page===f.cover&&i.thumb)||f.items.find(i=>i.thumb);
}
function restorePrefs(p){
 profileReader.clear();
 const cols=Number.isInteger(p?.cols)&&colChoices.includes(p.cols)?p.cols:0;
 const previewMode=previewModes.includes(p?.previewMode)?p.previewMode:'auto';
 const dlConcurrency=[1,2,3].includes(Number(p?.dlConcurrency))?Number(p.dlConcurrency):2;
 const vTapSeek=vTapSeekChoices.includes(Number(p?.vTapSeek))?Number(p.vTapSeek):10;
 const vDblSeek=vDblSeekChoices.includes(Number(p?.vDblSeek))?Number(p.vDblSeek):30;
 const bgMask=bgMaskChoices.includes(p?.bgMask)?p.bgMask:'follow';
 const lastSyncAddr=typeof p?.lastSyncAddr==='string'?p.lastSyncAddr.slice(0,64):'';
 const lastSyncCode=typeof p?.lastSyncCode==='string'&&/^\d{6}$/.test(p.lastSyncCode)?p.lastSyncCode:'';
 const syncPin=typeof p?.syncPin==='string'&&/^\d{6}$/.test(p.syncPin)?p.syncPin:'';
 const lockTimeout=[-1,0,60,300].includes(Number(p?.lockTimeout))?Number(p.lockTimeout):60;
 const enabledSites=sites.enabled(p?.enabledSites);
 if(sites.ids.includes('eporner')&&p?.epChecked===undefined&&!enabledSites.includes('eporner'))enabledSites.push('eporner');
 if(sites.ids.includes('xv')&&p?.xvConfigured!==true&&!enabledSites.includes('xv'))enabledSites.push('xv');
 const activeSite=enabledSites.includes(p?.activeSite)?p.activeSite:enabledSites[0];
 const updateProxy=typeof p?.updateProxy==='string'&&/^https:\/\//i.test(p.updateProxy.trim())?p.updateProxy.trim().slice(0,120):'';
 const ignoredUpdateVersion=typeof p?.ignoredUpdateVersion==='string'?p.ignoredUpdateVersion.slice(0,32):'';
 const lastUpdateCheck=Number.isSafeInteger(p?.lastUpdateCheck)&&p.lastUpdateCheck>0?p.lastUpdateCheck:0;
 prefs={activeSite,enabledSites,customTabs:normalizeCustomTabs(p?.customTabs),tabLayout:normalizeTabLayout(p?.tabLayout),xvConfigured:true,epChecked:Number.isSafeInteger(p?.epChecked)&&p.epChecked>0&&p.epChecked<=Date.now()?p.epChecked:0,diskCovers:p?.diskCovers!==false,warmNext:p?.warmNext!==false,rate:['0.5','1','1.5','2'].includes(p?.rate)?p.rate:'1',folded:p?.folded===true,tray:p?.tray===true,quality:qualityOptions.includes(p?.quality)?p.quality:'best',dlConcurrency,mode:modes.includes(p?.mode)?p.mode:'custom',hideMM:p?.hideMM!==false,hideFF:p?.hideFF!==false,theme:Number.isInteger(p?.theme)&&themes[p.theme]?p.theme:0,compact:p?.compact===true,cols,infinite:p?.infinite!==false,previewMode,vTapSeek,vDblSeek,bgPlay:p?.bgPlay===true,bgMask,bgNoisyPause:p?.bgNoisyPause!==false,bgAudioFocus:p?.bgAudioFocus!==false,autoPip:p?.autoPip===true,lastSyncAddr,lastSyncCode,syncPin,autoHostSync:p?.autoHostSync===true,autoSync:p?.autoSync===true,recWeights:normalizeWeights(p?.recWeights),lockHash:typeof p?.lockHash==='string'?p.lockHash:'',lockSalt:typeof p?.lockSalt==='string'?p.lockSalt:'',lockBio:p?.lockBio===true,lockTimeout,autoCheckUpdate:p?.autoCheckUpdate!==false,updatePrerelease:p?.updatePrerelease===true,updateProxy,ignoredUpdateVersion,lastUpdateCheck,motion:p?.motion!==false,private:p?.private===true};
 if(window.pgoSiteFollows?.activity)prefs.followChecks=window.pgoSiteFollows.activity.clean(p?.followChecks);
 applyPrefs();refreshHome();window.pgoCustomTabs?.sync?.();
 if(dlConcurrency!==2&&platform.downloads)platform.downloads.request(new URLSearchParams({op:'concurrency',value:String(dlConcurrency)})).catch(()=>{});
 window.pgoLock?.onPrefsRestored?.();
 window.pgoLanSync?.onPrefsRestored?.();
 window.pgoUpdater?.onPrefsRestored?.();
 window.pgoCloudSync?.onPrefsRestored?.();
}
function applyPrefs(){
 if(prefs.private){profileReader.clear();portal.clearHomes()}
 $('#defaultQuality').value=prefs.quality;
 if($('#dlConcurrency'))$('#dlConcurrency').value=String(prefs.dlConcurrency||2);
 for(const k of ['hideMM','hideFF'])$('#'+k).checked=prefs[k];
 $('#prefMode').value=$('#homeMode').value=prefs.mode;
 $('#customOptions').hidden=prefs.mode!=='custom';
 const body=document.body,[,accent,bg,panel]=themes[prefs.theme];
 for(const [prop,value] of Object.entries({accent,bg,panel}))body.style.setProperty('--'+prop,value);
 for(const key of ['diskCovers','warmNext']){
  $('#'+key).disabled=prefs.private;
  $('#'+key).checked=!prefs.private&&prefs[key]!==false;
 }
 window.pgoWarm?.sync();
 window.pgoRecs?.privacy();
 if(playing&&currentItem&&sites.get(currentItem.site).capabilities.localRanking&&!$('#relatedPanel').hidden)renderPortalRelated(currentItem);
 window.desktopUI?.prefs();
 body.classList.toggle('compact',prefs.compact);
 body.classList.toggle('customCols',prefs.cols>0);
 body.setAttribute('data-cols',prefs.cols>0?String(prefs.cols):'');
 if(prefs.cols>0)body.style.setProperty('--cols',String(prefs.cols));
 else body.style.removeProperty?.('--cols');
 $('#colsPref').value=$('#colsQuick').value=String(prefs.cols);
 $('#infinitePref').checked=prefs.infinite!==false;
 $('#previewModePref').value=prefs.previewMode||'auto';
 if($('#vTapSeekPref'))$('#vTapSeekPref').value=String(prefs.vTapSeek||10);
 if($('#vDblSeekPref'))$('#vDblSeekPref').value=String(prefs.vDblSeek||30);
 if($('#bgPlayPref'))$('#bgPlayPref').checked=!!prefs.bgPlay;
 if($('#bgMaskPref'))$('#bgMaskPref').value=prefs.bgMask||'follow';
 if($('#bgNoisyPausePref'))$('#bgNoisyPausePref').checked=prefs.bgNoisyPause!==false;
 if($('#bgAudioFocusPref'))$('#bgAudioFocusPref').checked=prefs.bgAudioFocus!==false;
 if($('#autoPipPref'))$('#autoPipPref').checked=!!prefs.autoPip;
 if($('#syncAddr')&&!$('#syncAddr').value&&prefs.lastSyncAddr)$('#syncAddr').value=prefs.lastSyncAddr;
 if($('#syncCode')&&!$('#syncCode').value&&(prefs.syncPin||prefs.lastSyncCode))$('#syncCode').value=prefs.syncPin||prefs.lastSyncCode;
 if($('#syncPinPref')&&document.activeElement!==$('#syncPinPref'))$('#syncPinPref').value=prefs.syncPin||'';
 if($('#autoHostSyncPref'))$('#autoHostSyncPref').checked=!!prefs.autoHostSync;
 if($('#autoSyncPref'))$('#autoSyncPref').checked=!!prefs.autoSync;
 window.pgoUpdater?.syncPrefs?.();
 if($('#bgBatteryRow'))$('#bgBatteryRow').hidden=!platform.battery;
 window.pgoVideo?.vprefs?.({tapSeekSec:prefs.vTapSeek||10,dblSeekSec:prefs.vDblSeek||30,bgPlay:!!prefs.bgPlay,bgMask:prefs.bgMask||'follow',bgNoisyPause:prefs.bgNoisyPause!==false,bgAudioFocus:prefs.bgAudioFocus!==false,autoPip:!!prefs.autoPip,private:!!prefs.private});
 renderRecV2Controls();
 window.pgoInfinite?.sync?.();
 body.classList.toggle('private',prefs.private);
 body.classList.toggle('motion',prefs.motion);
 $('#density').textContent=prefs.compact?'标准布局':'紧凑布局';
 $('#privacy').textContent=prefs.private?'退出隐私':'隐私模式';
 $('#privacy').setAttribute('aria-pressed',String(prefs.private));
 for(const key of ['compact','private','motion'])$('#'+key+'Pref').checked=prefs[key];
 $('#searchPref').disabled=$('#following').disabled=$('#pastSearch').disabled=$('#forYou').disabled=prefs.private;
 $('#searchPref').checked=saveSearch&&!prefs.private;
 $('#historyPref').disabled=prefs.private;
 $('#historyPref').checked=recording&&!prefs.private;
 $('#historyHint').textContent=prefs.private?'退出隐私模式后恢复之前的记录设置。':window.pgoRecs?'保留最近 200 条。记录原生播放进度，按站点推荐。网页播放仅记录打开的作品。':'只保存最近 200 个打开过的在线视频页面。';
 $('#themes').replaceChildren(...themes.map(([name,color,bg,panel],i)=>{
  const b=node('button','swatch',name);
  window.desktopUI?.swatch(b,bg,panel);
  b.style.background='linear-gradient(120deg,'+bg+','+panel+')';
  b.style.setProperty('--sample',color);b.setAttribute('aria-pressed',String(i===prefs.theme));
  b.onclick=()=>{prefs.theme=i;savePrefs()};return b;
 }));
}
function savePrefs(change){
 if(typeof epMaintenance!=='undefined'&&!prefs.private)queueMicrotask(()=>epMaintenance.run());
 const privacyChange=change==='private'||prefs.private&&personalized;
 const historyChange=change==='history'&&personalized;
 if(privacyChange||historyChange)window.pgoInfinite?.reset();
 if(privacyChange&&!prefs.private)portal.clearHomes();
 if(activeFilter?.author||activeFilter?.kind==='stars[]')updateFollowButton(activeFilter);
 // privacy() invalidates the old sessions. Start the replacement only after that.
 applyPrefs();
 const home=!query&&!activeFilter&&['discover','forYou'].includes(section);
 if(privacyChange){
  if(home&&(!playing||mini)&&(personalized||window.pgoRecs)){
   load('',1,personalized?'weekly':sort.value||'weekly');
  }else if(personalized||homeCache?.batch){
   controller?.abort();controller=null;personalized=false;homeCache=null;
   if(home){section='discover';homeNeedsReload=true}
   grid.replaceChildren();$('#match').textContent='';
  }
 }else if(historyChange&&home&&!$('#loading').hidden){
  load('',1,sort.value||'weekly',null,true,'refresh');
 }
 $('#prefState').textContent=revision?'保存中…':'本次修改不会保存';
 if(!$('#personal').hidden)renderPersonal();
 persist();
}
$('#settings').onclick=()=>{applyPrefs();$('#prefState').textContent=$('#disk').textContent;$('#preferences').showModal();if(platform.downloads)folderRequest('location')};
$('#closePrefs').onclick=()=>$('#preferences').close();
$('#resetLook').onclick=()=>{Object.assign(prefs,{theme:0,motion:true,compact:false,cols:0,infinite:true,previewMode:'auto'});savePrefs()};
$('#colsPref').onchange=$('#colsQuick').onchange=e=>{
 const n=Number(e.target.value);
 if(colChoices.includes(n)){prefs.cols=n;savePrefs()}
};
$('#infinitePref').onchange=e=>{prefs.infinite=e.target.checked;savePrefs()};
$('#previewModePref').onchange=e=>{if(previewModes.includes(e.target.value)){prefs.previewMode=e.target.value;savePrefs()}};
if($('#vTapSeekPref'))$('#vTapSeekPref').onchange=e=>{const n=Number(e.target.value);if(vTapSeekChoices.includes(n)){prefs.vTapSeek=n;savePrefs()}};
if($('#vDblSeekPref'))$('#vDblSeekPref').onchange=e=>{const n=Number(e.target.value);if(vDblSeekChoices.includes(n)){prefs.vDblSeek=n;savePrefs()}};
if($('#bgPlayPref'))$('#bgPlayPref').onchange=e=>{prefs.bgPlay=e.target.checked;savePrefs()};
if($('#bgMaskPref'))$('#bgMaskPref').onchange=e=>{if(bgMaskChoices.includes(e.target.value)){prefs.bgMask=e.target.value;savePrefs()}};
if($('#bgNoisyPausePref'))$('#bgNoisyPausePref').onchange=e=>{prefs.bgNoisyPause=e.target.checked;savePrefs()};
if($('#bgAudioFocusPref'))$('#bgAudioFocusPref').onchange=e=>{prefs.bgAudioFocus=e.target.checked;savePrefs()};
if($('#autoPipPref'))$('#autoPipPref').onchange=e=>{prefs.autoPip=e.target.checked;savePrefs()};
if($('#syncPinPref'))$('#syncPinPref').onchange=e=>{
 const v=e.target.value.replace(/\D/g,'').slice(0,6);
 e.target.value=v;
 if(!v||v.length===6){
  prefs.syncPin=v;savePrefs();
  if(!$('#syncStopHost')?.hidden)window.pgoLanSync?.startHost?.();
 }
 else notify('固定配对码需为 6 位数字或留空');
};
if($('#autoHostSyncPref'))$('#autoHostSyncPref').onchange=e=>{
 prefs.autoHostSync=e.target.checked;savePrefs();
 if(prefs.autoHostSync)window.pgoLanSync?.startHost?.();
};
if($('#autoSyncPref'))$('#autoSyncPref').onchange=e=>{
 prefs.autoSync=e.target.checked;savePrefs();
 if(prefs.autoSync)window.pgoLanSync?.autoSyncNow?.(false);
};
async function refreshBatteryStatus(){
 if(!platform.battery||!$('#bgBatteryHint'))return;
 try{
  const r=await platform.battery({op:'status'});
  $('#bgBatteryHint').textContent=r?.ignoring?'已允许后台无限制运行':'当前受系统省电限制，建议放行';
 }catch{}
}
if($('#bgBatteryBtn'))$('#bgBatteryBtn').onclick=async()=>{
 if(!platform.battery)return;
 try{await platform.battery({op:'open'});setTimeout(refreshBatteryStatus,1200)}catch{}
};
if(platform.battery)setTimeout(refreshBatteryStatus,800);
function renderRecV2Controls(){
 const box=$('#recV2Prefs');if(!box)return;
 box.hidden=prefs.private;
 const sliders=$('#weightSliders');
 if(sliders){
  sliders.replaceChildren(...weightKeys.map(([k,label])=>{
   const row=node('label','weightRow',label),val=node('span','',String(prefs.recWeights[k]));
   const rng=node('input','','');rng.type='range';rng.min='0';rng.max='10';rng.value=String(prefs.recWeights[k]);
   rng.oninput=()=>{val.textContent=rng.value};
   rng.onchange=()=>{prefs.recWeights[k]=Number(rng.value);window.pgoRecs?.clearSessions?.();savePrefs()};
   row.append(rng,val);return row;
  }));
 }
 const pTags=$('#profileTags');
 if(pTags&&window.pgoRecs?.getProfile){
  const {topTags,topStars,customTags}=window.pgoRecs.getProfile();
  const els=[];
  for(const ct of customTags){
   const b=node('button','blockChip customTag','★ '+ct+' ×');b.type='button';
   b.onclick=()=>{window.pgoRecs.removeCustomTag(ct);renderRecV2Controls();notify('已移除自定义兴趣')};
   els.push(b);
  }
  for(const st of topStars){
   const b=node('button','blockChip','出演 · '+st.value+' ('+st.weight.toFixed(1)+') ×');b.type='button';
   b.onclick=()=>{window.pgoRecs.muteProfileTag(st.key);renderRecV2Controls();notify('已从兴趣画像移除：'+st.value)};
   els.push(b);
  }
  for(const tg of topTags){
   const b=node('button','blockChip',tg.value+' ('+tg.weight.toFixed(1)+') ×');b.type='button';
   b.onclick=()=>{window.pgoRecs.muteProfileTag(tg.key);renderRecV2Controls();notify('已从兴趣画像移除：'+tg.value)};
   els.push(b);
  }
  pTags.replaceChildren(...(els.length?els:[node('small','','暂无兴趣画像，点「喜欢」或收藏视频后自动生成')]));
 }
 if($('#clearLikesBtn')&&window.pgoRecs?.likedCount){
  $('#clearLikesBtn').textContent='清空喜欢 ('+window.pgoRecs.likedCount()+')';
 }
 const chips=$('#blockChips');
 if(chips&&window.pgoRecs?.getBlocks){
  const b=window.pgoRecs.getBlocks();
  const namesMap={authors:'作者',tags:'标签',keywords:'关键词'};
  const selectedKind=$('#blockKind')?.value;
  const kinds=selectedKind?(selectedKind==='authors'?['authors','profiles']:[selectedKind]):['authors','profiles','tags','keywords'];
  const list=kinds.flatMap(kind=>(b[kind]||[]).map(v=>{
   const person=kind==='profiles'&&window.pgoRecs.profileBlock(v);
   const label=person?person.label+' · '+person.profile:namesMap[kind]+' · '+v;
   const btn=node('button','blockChip',label+' ×');btn.type='button';
   btn.onclick=()=>{window.pgoRecs.removeBlock(kind,v);renderRecV2Controls();refreshBlockResults(true)};
   return btn;
  }));
  chips.replaceChildren(...(list.length?list:[node('small','',selectedKind?'此分类暂无屏蔽规则':'暂无屏蔽规则')]));
 }
}
$('#weightPresets').onclick=e=>{
 const p=e.target?.dataset?.preset;
 if(!p||!weightPresets[p])return;
 prefs.recWeights={...weightPresets[p]};
 window.pgoRecs?.clearSessions?.();savePrefs();
};
function refreshBlockResults(removed){
 if(removed)updateHomePreferences(false);
 else if(!query&&!activeFilter&&['discover','forYou'].includes(section))refreshHome();
 if((query||activeFilter)&&listCache&&!$('#feed').hidden)renderFilteredList();
}
if($('#blockKind'))$('#blockKind').onchange=renderRecV2Controls;
$('#blockAdd').onclick=()=>{
 const kind=$('#blockKind').value,val=$('#blockInput').value.trim();
 if(!val)return;
 if(window.pgoRecs?.addBlock?.(kind,val)){
  $('#blockInput').value='';renderRecV2Controls();refreshBlockResults(false);notify('已添加屏蔽规则');
 }else notify('规则已存在或无效');
};
if($('#customTagAdd'))$('#customTagAdd').onclick=()=>{
 const val=$('#customTagInput').value.trim();
 if(!val)return;
 if(window.pgoRecs?.addCustomTag?.(val)){
  $('#customTagInput').value='';renderRecV2Controls();notify('已添加兴趣主题：'+val);
 }else notify('该兴趣已存在或无效');
};
if($('#clearLikesBtn'))$('#clearLikesBtn').onclick=()=>{
 if(!window.pgoRecs?.likedCount?.())return;
 window.pgoRecs.clearLikes();renderRecV2Controls();notify('已清空喜欢记录');
};
$('#privacy').onclick=()=>{prefs.private=!prefs.private;savePrefs('private')};
$('#density').onclick=()=>{prefs.compact=!prefs.compact;savePrefs()};
for(const k of ['compact','motion','private'])$('#'+k+'Pref').onchange=e=>{prefs[k]=e.target.checked;savePrefs(k)};
$('#historyPref').onchange=e=>{if(!prefs.private){recording=e.target.checked;savePrefs('history')}};

function updateHomePreferences(reload){
 portal.invalidateHomePreferences?.();
 const home=!query&&!activeFilter&&['discover','forYou'].includes(section);
 // A plain unranked page still has the unfiltered list. S10 batches and EP
 // requests may have removed items before the page was stored.
 if(home&&!reload&&homeCache&&!homeCache.batch&&sites.get().id!=='eporner'){
  refreshHome();return;
 }
 savedHome=null;homeCache=null;
 homeNeedsReload=home;
 if(home&&!$('#feed').hidden&&(!playing||mini))load('',1,sort.value||'weekly',null,personalized);
}
function changeMode(mode){
 if(!modes.includes(mode)||mode===prefs.mode)return;
 prefs.mode=mode;
 savePrefs();
 updateHomePreferences(true);
}
$('#prefMode').onchange=$('#homeMode').onchange=e=>changeMode(e.target.value);
for(const key of ['hideMM','hideFF'])$('#'+key).onchange=e=>{
 if(prefs[key]===e.target.checked)return;
 prefs[key]=e.target.checked;savePrefs();
 if(prefs.mode==='custom')updateHomePreferences(false);
};

$('#defaultQuality').onchange=e=>{if(qualityOptions.includes(e.target.value)){prefs.quality=e.target.value;savePrefs()}};
if($('#dlConcurrency'))$('#dlConcurrency').onchange=e=>{
 const n=Number(e.target.value);
 if([1,2,3].includes(n)){
  prefs.dlConcurrency=n;savePrefs();
  if(platform.downloads)platform.downloads.request(new URLSearchParams({op:'concurrency',value:String(n)})).catch(()=>{});
 }
};

for(const key of ['diskCovers','warmNext'])$('#'+key).onchange=e=>{prefs[key]=e.target.checked;savePrefs()};
$('#clearCovers').onclick=async()=>{
 const b=$('#clearCovers');b.disabled=true;
 try{
  const r=await platform.clearCovers();
  b.textContent=r.ok?'已清空封面缓存':'清理未完成，点击重试';
 }catch{b.textContent='清理失败，点击重试'}
 finally{b.disabled=false;setTimeout(()=>b.textContent='清空封面缓存',3000)}
};
$('#clearWorkCache').onclick=async()=>{
 const b=$('#clearWorkCache');
 b.disabled=true;
 try{
  const ok=await window.pgoSiteFollows.forgetWorks();
  b.textContent=ok?'已清空署名作品缓存':'未能清空，请稍后重试';
 }finally{b.disabled=false;setTimeout(()=>b.textContent='清空署名作品缓存',3000)}
};
