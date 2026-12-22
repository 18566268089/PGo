// Registration is fixed at build time. Device preferences can only select registered sites.
const sites=(()=>{
 const ph=createPhSite((params,signal)=>{
  if(!allowed('ph'))throw Error('来源已停用');
  return platform.feed(params,signal);
 },()=>platform.mobile||!!window.pgoRecs);
 const registered=new Map([[ph.id,ph]]);
 if(typeof createEpSite==='function')registered.set('eporner',createEpSite());
 if(typeof createXvSite==='function')registered.set('xv',createXvSite());
 if(typeof createJableSite==='function')registered.set('jable',createJableSite());
 if(typeof createMissavSite==='function')registered.set('missav',createMissavSite());
 /* SITE_TEST_REGISTRATION */
 let active=ph.id,epoch=0;
 const requests=new Set();
 function get(id=active){
  const site=registered.get(id);
  if(!site)throw Error('未启用的视频来源');
  return site;
 }
 function select(id){
  get(id);
  epoch++;active=id;
  for(const ctrl of requests)ctrl.abort();
  requests.clear();
 }
 function capture(){
  const id=active,serial=epoch;
  return ()=>active===id&&epoch===serial;
 }
 function track(ctrl){
  requests.add(ctrl);
  return ()=>requests.delete(ctrl);
 }
 function enabled(list){
  const ids=[...registered.keys()].filter(id=>Array.isArray(list)&&list.includes(id));
  return ids.length?ids:!Array.isArray(list)?[...registered.keys()]:[ph.id];
 }
 function allowed(id){
  return typeof prefs==='undefined'||!Array.isArray(prefs.enabledSites)||prefs.enabledSites.includes(id);
 }
 function belongs(item){return (item?.site||'ph')===active}
 return Object.freeze({get,ids:Object.freeze([...registered.keys()]),select,capture,track,enabled,belongs,allowed});
})();

function route(text){return sites.get().route(text)}
function normalize(data){return sites.get(data?.site).normalize(data)}
function videoKey(text){return sites.get().videoKey(text)}
function profileRef(text){return sites.get().profileRef(text)}
function makeProfile(type,slug,tab){return sites.get().makeProfile(type,slug,tab)}
// The PH model upload route may redirect to /videos. Use the public videos tab
// for Android follows, preserving an explicit tab selection inside the profile.
function followedProfile(f){
 const site=sites.get(f.site);
 const ref=site.profileRef(site.profileUrl(f.profile));
 if(!ref||ref.profile!==f.profile)return null;
 const tab=platform.mobile&&site.id==='ph'&&f.profile.startsWith('model/')?'videos':f.tab||ref.tab;
 return {...f,...ref,tab,value:f.value||ref.value,label:f.label||ref.label};
}
// Keep parsed first pages in memory only. The caller may append overview items.
function createProfileReader(now=Date.now){
 const pages=new Map(),paused=new Map();
 const freshFor=5*60000,expireAfter=30*60000;
 let generation=0;
 function clear(){generation++;pages.clear();paused.clear()}
 function keep(map,key,value){
  map.delete(key);map.set(key,value);
  if(map.size>12)map.delete(map.keys().next().value);
 }
 async function read(ref,n,signal,trace=[],refresh=false){
  const site=sites.get(ref.site);
  const request=()=>site.getProfilePage(ref,n,signal,trace);
  if(!platform.mobile||prefs.private||site.id!=='ph'||n!==1)return request();
  if(signal?.aborted)throw new DOMException('已取消','AbortError');
  const version=generation,live=sites.capture();
  const author=site.id+':'+ref.profile;
  const key=author+':'+(ref.tab||'default')+':'+!!ref.guessed;
  const time=now();
  for(const [id,entry] of pages)if(time-entry.at>=expireAfter)pages.delete(id);
  const hit=pages.get(key);
  function cached(stale){
   const age=Math.max(0,Math.floor((now()-hit.at)/1000));
   trace.push('主页内存缓存 '+age+' 秒'+(stale?' · 更新未成功':''));
   return {...hit.page,items:hit.page.items.slice(),cached:true,stale};
  }
  if(!refresh&&hit&&time-hit.at<freshFor)return cached(paused.get(author)>time);
  if(refresh){trace.push('手动刷新 · 不使用缓存');paused.delete(author)}
  if(!refresh&&paused.get(author)>time){
   const seconds=Math.ceil((paused.get(author)-time)/1000);
   trace.push('短页冷却 · 未发请求 · 剩余 '+seconds+' 秒');
   if(hit)return cached(true);
   throw Object.assign(Error('请求已暂停，'+seconds+' 秒后可刷新。'),{code:'SHORT_PROFILE'});
  }
  try{
   const result=await request();
   if(live()&&version===generation&&!prefs.private&&!signal?.aborted&&result.items.length&&result.items.length<=100){
    paused.delete(author);
    const entry={at:now(),page:{...result,items:result.items.slice()}};
    keep(pages,key,entry);
    if(!result.overview&&result.tab&&ref.tab!==result.tab)
     keep(pages,author+':'+result.tab+':'+!!ref.guessed,{...entry,page:{...entry.page,switched:false}});
   }
   return result;
  }catch(e){
   if(live()&&version===generation&&!prefs.private&&!signal?.aborted){
    if(e.code==='SHORT_PROFILE'){
     keep(paused,author,now()+8000);
     if(!refresh&&hit&&now()-hit.at<expireAfter)return cached(true);
    }else{
     for(const id of pages.keys())if(id.startsWith(author+':'))pages.delete(id);
    }
   }
   throw e;
  }
 }
 return {read,clear};
}
const profileReader=createProfileReader();
function getProfilePage(...args){return profileReader.read(...args)}
function coverSources(raw){return sites.get(raw?.site).coverSources(raw)}
function previewVideoUrl(raw){return sites.get(raw?.site).previewVideoUrl(raw)}
function names(raw,kind){return sites.get(raw?.site).names(raw,kind)}
function owner(raw){return sites.get(raw?.site).owner(raw)}
function readList(args,signal,trace){
 const site=sites.get(args.site);
 const live=sites.capture();
 if(!sites.allowed(site.id))throw Error('来源已停用');
 const task=args.q||args.kind?site.search(args,signal,trace):site.getHome(args,signal,trace);
 return Promise.resolve(task).then(data=>{
  if(!live()||signal?.aborted)throw new DOMException('已切换站点','AbortError');
  return data;
 });
}
