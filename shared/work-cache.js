// Device-local publisher credits. Never include this file in library, sync or backup snapshots.
function createWorkCache(){
 const entries=new Map(),encoder=new TextEncoder(),maxBytes=4*1024*1024;
 let reading,revision,dirty=false,timer,writes=Promise.resolve(true),warned=false;
 const enabled=!!(platform.readWorkCache&&platform.saveWorkCache);
 function warn(){
  if(!warned&&!prefs.private)notify('作品缓存暂时不可用，收藏和关注不受影响');
  warned=true;
 }
 async function ready(){
  if(!enabled)return false;
  if(!reading)reading=(async()=>{
   try{
    const res=await platform.readWorkCache();
    if(!res?.revision||!res.data||res.data.v!=null&&res.data.v!==1)throw Error();
    revision=res.revision;
    const rows=Array.isArray(res.data.authors)?res.data.authors:[];
    for(const row of rows.slice(-128)){
     const f=normalizeSiteFollow(row);
     if(!f?.author||!Array.isArray(row.items))continue;
     entries.set(personKey(f),row);
    }
    return true;
   }catch{reading=null;warn();return false}
  })();
  return reading;
 }
 function encode(){
  // Evict older authors first. A truncated list cannot serve as proof of a completed scan.
  let rows=[...entries.values()],body;
  for(;;){
   body=JSON.stringify({v:1,authors:rows});
   const size=encoder.encode(body).length;
   if(size<=maxBytes)return body;
   if(rows.length>1){
    const count=Math.max(1,Math.ceil(rows.length*(1-maxBytes/size)));
    for(const row of rows.splice(0,count))entries.delete(personKey(row));
   }else{
    const row=rows[0];
    row.items.length=Math.floor(row.items.length*maxBytes/size);
    delete row.search;
   }
  }
 }
 function flush(){
  clearTimeout(timer);timer=null;
  if(!dirty||!revision)return writes;
  dirty=false;
  const body=encode();
  writes=writes.then(async()=>{
   try{
    const res=await platform.saveWorkCache(revision,body);
    if(!res?.revision)throw Error();
    revision=res.revision;warned=false;return true;
   }catch{dirty=true;warn();return false}
  });
  return writes;
 }
 function changed(){
  dirty=true;
  if(!timer)timer=setTimeout(flush,3000);
 }
 function find(f){
  const key=personKey(f);
  const entry=entries.get(key)||[...entries.values()].find(e=>matchesSiteFollow(e,f));
  return entry&&matchesSiteFollow(entry,f)?entry:null;
 }
 function read(f){
  if(!f?.author||prefs.private||!sites.allowed(f.site))return;
  const entry=find(f);
  if(!entry)return;
  const items=unpack(entry.items).filter(it=>it.site===f.site&&matchesSiteFollow(sites.get(f.site).owner(it.raw),f));
  const search=entry.search;
  return {items,search:Number.isInteger(search?.next)&&search.next>=0&&search.next<=999&&
   Array.isArray(search.head)&&search.head.length<=64&&
   search.head.every(uid=>typeof uid==='string'&&uid.startsWith(f.site+':')&&uid.length<=100)?search:null};
 }
 function put(f,items,search){
  if(!revision||!f?.author||prefs.private||!sites.allowed(f.site)||!items.length&&!search)return;
  const old=find(f),byId=new Map();
  for(const it of items){
   if(it.site!==f.site||!matchesSiteFollow(sites.get(f.site).owner(it.raw),f))continue;
   const {at,watch,position,...row}=pack(it);
   byId.set(it.uid,row);
  }
  for(const row of old?.items||[])if(row?.uid&&!byId.has(row.uid))byId.set(row.uid,row);
  const {site,role,profile,personId}=f;
  const entry={site,role,profile,personId:personId||old?.personId,items:[...byId.values()],search:search??old?.search};
  if(old)entries.delete(personKey(old));
  entries.set(personKey(entry),entry);
  if(entries.size>128)entries.delete(entries.keys().next().value);
  changed();
 }
 async function forget(f){
  if(!f?.author||!await ready())return;
  for(const [key,entry] of entries)if(matchesSiteFollow(entry,f)){entries.delete(key);changed()}
  return flush();
 }
 async function clear(){
  if(!await ready())return false;
  entries.clear();changed();return flush();
 }
 async function purgeEp(removed){
  if(!removed.size||!await ready())return;
  for(const entry of entries.values())if(entry.site==='eporner'){
   const kept=entry.items.filter(it=>!removed.has(it?.siteId));
   if(kept.length!==entry.items.length){entry.items=kept;changed()}
  }
  return flush();
 }
 async function epIds(){
  if(prefs.private||!await ready())return [];
  const ids=new Set();
  for(const entry of entries.values())if(entry.site==='eporner'){
   for(const it of read(normalizeSiteFollow(entry))?.items||[])ids.add(it.siteId);
  }
  return [...ids];
 }
 return {enabled,ready,read,put,flush,forget,clear,purgeEp,epIds};
}
