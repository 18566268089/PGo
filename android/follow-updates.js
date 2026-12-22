// Foreground checks on both hosts. Persist only per-device first-page identities, never a
// second video library. Explicit profile navigation and list searches have separate cursors.
function createFollowActivity({allowed,hasWorks,visibleWork,linked}){
 const limits={turn:6,heads:64,people:200,cache:40,cooldown:300000,timeout:30000};
 const memory=new Map(),lastChecks=new Map(),nextStart=new Map();
 let auto=null;
 const clean=raw=>{
  const data={};
  for(const id of ['eporner','xv','jable','missav']){
   const row=raw?.[id],heads={};
   for(const [key,values] of Object.entries(row?.heads||{}).slice(0,limits.people)){
    if(!key.startsWith(id+':')||key.length>190||!Array.isArray(values))continue;
    heads[key]=[...new Set(values.filter(v=>typeof v==='string'&&v.startsWith(id+':')&&v.length<=100))].slice(0,limits.heads);
   }
   data[id]={enabled:row?.enabled===true,heads};
  }
  return data;
 };
 const data=id=>{const all=prefs.followChecks??=clean();return all[id]??={enabled:false,heads:{}}};
 function eligible(){
  const blocks=window.pgoRecs?.getBlocks(),people=blocks?.profiles.map(k=>window.pgoRecs.profileBlock(k))||[];
  return following.filter(f=>hasWorks(f)&&sites.belongs(f)&&!blocks?.authors.includes(canonical(f.value))&&
   !people.some(p=>matchesSiteFollow(p,f)));
 }
 function forget(f){
  const key=personKey(f);
  memory.delete(key);
  if(prefs.followChecks?.[f.site])delete prefs.followChecks[f.site].heads[key];
 }
 function cancel(){
  if(auto){auto.ctrl.abort();auto=null}
 }
 function clear(){
  cancel();memory.clear();lastChecks.clear();nextStart.clear();
 }
 function matches(site,f,item){
  if(item?.site!==site.id||!item.uid||site.removed?.has(item.siteId))return false;
  if(site.id==='xv'){
   if(f.role==='performer')return !!site.matchesPerformer?.(item,f);
   const manual=linked(item);
   return (!manual||matchesSiteFollow(manual,f))&&site.matchesPublisher(item,f);
  }
  if(site.id==='jable'||site.id==='missav'){
   if(f.role==='performer')return !!site.matchesPerformer?.(item,f);
   return !!site.matchesPublisher?.(item,f);
  }
  if(f.role==='performer')return !!f.personId&&item.raw?.pornstars?.some(row=>String(row.id)===f.personId);
  return matchesSiteFollow(site.owner(item.raw),f);
 }
 async function read(site,person,page,parent,listingOnly,onSearch){
  if(parent.aborted||!allowed(site.id)||!hasWorks(person)||person.site!==site.id)throw new DOMException('已取消','AbortError');
  const ctrl=new AbortController(),abort=()=>ctrl.abort();
  const timeout=setTimeout(abort,limits.timeout);
  parent.addEventListener('abort',abort,{once:true});
  try{
   const cast=site.id==='eporner'&&person.role==='performer';
   const res=cast?await site.performerPage(person,page,ctrl.signal):
    await site.publisherPage(person,page,ctrl.signal,[],{listingOnly,onSearch});
   if(ctrl.signal.aborted||!allowed(site.id))throw new DOMException('已取消','AbortError');
   const rows=new Map();
   for(const item of res.items)if(matches(site,person,item)&&visibleWork(item))rows.set(item.uid,item);
   return {items:[...rows.values()],source:cast?'cast':res.source,hasMore:page<999&&!!res.hasMore};
  }catch(e){
   if(ctrl.signal.aborted&&!parent.aborted)throw Error('核对超时');
   throw e;
  }finally{clearTimeout(timeout);parent.removeEventListener('abort',abort)}
 }
 const limited=e=>!!e?.retryAfter||/429|503|限流|验证|拒绝访问/.test(e?.message||'');
 function store(f,result,fromShelf=false){
  const key=personKey(f),heads=data(f.site).heads;
  // The first successful check establishes a baseline. Only explicitly viewed
  // activity advances it. Empty, failed or filtered responses never erase one.
  const ids=result.items.map(i=>i.uid);
  if(heads[key]===undefined&&ids.length)remember(f,ids);
  memory.delete(key);
  memory.set(key,{...result,fromShelf,at:Date.now()});
  if(memory.size>limits.cache)memory.delete(memory.keys().next().value);
 }
 function remember(f,ids){
  if(!ids.length)return;
  const heads=data(f.site).heads,key=personKey(f),old=heads[key]||[];
  delete heads[key];
  heads[key]=[...new Set([...ids,...old])].slice(0,limits.heads);
  if(Object.keys(heads).length>limits.people)delete heads[Object.keys(heads)[0]];
 }
 function cached(f){
  const hit=memory.get(personKey(f));
  return hit&&Date.now()-hit.at<limits.cooldown?hit:null;
 }
 function unseen(f){
  const hit=cached(f),seen=data(f.site).heads[personKey(f)];
  return hit&&seen?hit.items.filter(i=>!seen.includes(i.uid)&&visibleWork(i)):[];
 }
 function summary(){
  const targets=eligible(),ids=new Set();
  for(const person of targets)for(const item of unseen(person))ids.add(item.uid);
  const site=sites.get().id;
  return {total:targets.length,count:ids.size,checking:!!auto,enabled:data(site).enabled,hint:lastChecks.get(site)?.hint||''};
 }
 function enable(id,on){
  if(!allowed(id))return;
  if(!on)for(const key of memory.keys())if(key.startsWith(id+':'))memory.delete(key);
  data(id).enabled=on;lastChecks.delete(id);cancel();persist();
 }
 const foreground=()=>section==='following'&&!document.hidden&&(!playing||mini);
 async function check(){
  const site=sites.get(),id=site.id;
  if(auto||!foreground()||!allowed(id)||!data(id).enabled)return;
  if(Date.now()-(lastChecks.get(id)?.at||0)<limits.cooldown)return;
  const list=eligible();
  if(!list.length)return;
  const start=(nextStart.get(id)||0)%list.length;
  const tasks=list.slice(start).concat(list.slice(0,start)).slice(0,limits.turn);
  const live=sites.capture(),ctrl=new AbortController(),release=sites.track(ctrl);
  const valid=()=>live()&&allowed(id)&&foreground()&&!ctrl.signal.aborted&&auto?.ctrl===ctrl;
  auto={ctrl};window.siteUI?.refreshFollows();
  let failed=0,paused=false;
  const results=[];
  try{
   for(const f of tasks){
    if(!valid())return;
    if(!following.includes(f))continue;
    try{
     const result=await read(site,f,1,ctrl.signal,true);
     if(!valid())return;
     if(following.includes(f))results.push([f,result]);
    }catch(e){
     if(!valid())return;
     failed++;
     if(limited(e)){paused=true;break}
    }
   }
   if(!valid())return;
   const accepted=results.filter(([f])=>following.includes(f));
   for(const [f,result] of accepted)store(f,result,true);
   const checked=accepted.length;
   nextStart.set(id,start+checked+failed);
   const hint='已检查 '+checked+'/'+list.length+' 位'+(paused?' · 暂停查询':failed?' · '+failed+' 位失败':'');
   lastChecks.set(id,{at:Date.now(),hint});
   if(checked)persist();
  }finally{
   release();
   if(auto?.ctrl===ctrl){auto=null;if(live()&&foreground())window.siteUI?.refreshFollows()}
  }
 }
 return {limits,clean,clear,cancel,forget,eligible,read,limited,store,cached,remember,unseen,summary,enable,check,
  sync(){if(auto&&(!foreground()||!allowed(sites.get().id)))cancel()}};
}
