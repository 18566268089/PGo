// Only topic tabs schedule detail reads. Cached labels are used on a later rank,
// never to move cards in a list that is already visible.
if(typeof window!=='undefined')window.pgoTopicMeta=(()=>{
 const limits={perBatch:4,gapMs:1200,timeoutMs:10000,cacheEntries:300,ttlMs:3600000,retryMs:600000};
 const cache=new Map(),attempted=new Map(),cooldown=new Map();
 let job=null;
 function keep(map,key,value){
  map.delete(key);map.set(key,value);
  if(map.size>limits.cacheEntries)map.delete(map.keys().next().value);
 }
 function allowed(site){
  return !!site&&typeof prefs!=='undefined'&&!prefs.private&&typeof sites!=='undefined'&&
   sites.get().id===site.id&&sites.allowed(site.id)&&!window.document?.hidden&&!window.document?.body?.classList?.contains('locked');
 }
 function matches(site,item){
  if(item?.site!==site.id||!item.siteId||item.uid!==site.id+':'+item.siteId||site.removed?.has(item.siteId))return false;
  try{return site.route(item.page).uid===item.uid}catch{return false}
 }
 function labels(site,raw,field){
  return site.names(raw||{},field+'[]').filter(x=>typeof x==='string'&&x.trim()&&x.length<=100).slice(0,32);
 }
 function saved(site,item){
  if(site.cachedTopicMeta)return site.cachedTopicMeta(item.siteId);
  if(site.getVideoMeta){
   const stored=window.pgoJavMetaCache?.get(item.uid);
   if(stored?.t?.length)return {tags:stored.t};
  }
  const hit=cache.get(item.uid);
  if(hit?.expires>Date.now())return hit;
 }
 function enrich(site,items){
  if(!allowed(site))return items;
  return items.map(item=>{
   try{
    if(!matches(site,item))return item;
    const hit=saved(site,item);
    if(!hit)return item;
    const raw={...item.raw};
    for(const field of ['tags','categories']){
     if(hit[field]?.length)raw[field]=[...new Set([...labels(site,raw,field),...labels(site,hit,field)])];
    }
    return {...item,raw};
   }catch{return item}
  });
 }
 async function detail(site,item,signal){
  if(site.getTopicMeta)return site.getTopicMeta(item.siteId,signal);
  if(site.getVideoMeta)return site.getVideoMeta(item.siteId,signal);
  const data=await site.getDetail(item.siteId,signal);
  if(data?.error)throw Object.assign(Error(data.error),{retryAfter:data.retryAfter});
  return site.detailVideo(data,item.page,true);
 }
 function remember(site,item,meta){
  // EP's adapter checks its own HTTP expiry/no-store rules.
  if(!meta||site.cachedTopicMeta)return;
  const tags=labels(site,meta,'tags'),categories=labels(site,meta,'categories');
  if(!tags.length&&!categories.length)return;
  if(site.getVideoMeta&&window.pgoJavMetaCache){
   const old=window.pgoJavMetaCache.get(item.uid);
   window.pgoJavMetaCache.put(item.uid,{tags,performers:old?.p,publish_date:old?.d});
  }else keep(cache,item.uid,{tags,categories,expires:Date.now()+limits.ttlMs});
 }
 function cancel(){job?.abort()}
 function clear(){cancel();cache.clear();attempted.clear()}
 function schedule(site,items,signal){
  cancel();
  if(signal?.aborted||!allowed(site)||cooldown.get(site.id)>Date.now()||
     typeof playing!=='undefined'&&playing&&!mini||typeof section!=='undefined'&&section!=='forYou')return;
  const queue=new Map();
  for(const item of items){
   try{
    if(!matches(site,item)||attempted.get(item.uid)>Date.now()||saved(site,item))continue;
    if(labels(site,item.raw,'tags').length)continue;
    queue.set(item.uid,item);
    if(queue.size>=limits.perBatch)break;
   }catch{}
  }
  if(!queue.size)return;
  const ctrl=job=new AbortController(),untrack=sites.track(ctrl),live=sites.capture();
  let timer;
  const stop=()=>ctrl.abort();
  signal?.addEventListener('abort',stop,{once:true});
  ctrl.signal.addEventListener('abort',()=>{
   clearTimeout(timer);untrack();signal?.removeEventListener('abort',stop);
   if(job===ctrl)job=null;
  },{once:true});
  const current=()=>!ctrl.signal.aborted&&live()&&allowed(site);
  const pending=queue.values();
  async function next(){
   if(!current())return stop();
   const item=pending.next().value;
   if(!item)return stop();
   keep(attempted,item.uid,Date.now()+limits.retryMs);
   timer=setTimeout(stop,limits.timeoutMs);
   try{
    const result=await detail(site,item,ctrl.signal);
    if(current())remember(site,item,result);
   }catch(e){
    if(current()&&(e.retryAfter||/429|503|限流|验证|拒绝访问/.test(e.message))){
     cooldown.set(site.id,Date.now()+Math.min(86400,Math.max(1,Number(e.retryAfter)||60))*1000);
     return stop();
    }
   }finally{clearTimeout(timer)}
   if(current())timer=setTimeout(run,limits.gapMs);
   else stop();
  }
  function run(){next().catch(stop)}
  timer=setTimeout(run,limits.gapMs);
 }
 window.addEventListener?.('pagehide',cancel);
 window.document?.addEventListener?.('visibilitychange',()=>{if(window.document.hidden)cancel()});
 return {enrich,schedule,cancel,clear};
})();
