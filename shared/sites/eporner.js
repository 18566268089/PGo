// Android only. All API addresses are constructed by EpFeed, never by imported data.
function createEpSite(){
 const id='eporner',base='https://www.eporner.com/',removed=new Set();
 function route(text){
  const s=String(text||'').trim();
  if(!s)throw Error('请输入关键词或链接');
  if(!/^(?:[a-z][\w+.-]*:|\/\/)/i.test(s))return {search:base+'search/'+encodeURIComponent(s)+'/'};
  const ref=storedIdentity(s);
  if(ref.site!==id||removed.has(ref.siteId))throw Error('EP 视频无效或已下架');
  return {...ref,url:base+'embed/'+ref.siteId+'/'};
 }
 // Queue before crossing the bridge so a cancelled or disabled page never starts a new request.
 const cache=new Map();
 let tail=Promise.resolve(),generation=0;
 function clearCache(){cache.clear();generation++}
 function call(kind,args={},signal){
  const pending=tail.then(()=>request(kind,args,signal));
  tail=pending.catch(()=>{});
  return pending;
 }
 async function request(kind,args,signal){
  if(!sites.allowed(id))throw Error('EP 已停用');
  if(signal?.aborted)throw new DOMException('已取消','AbortError');
  if(prefs.private)clearCache();
  const params=new URLSearchParams({...args,site:id,kind});
  const key=params.toString(),version=generation,canCache=!prefs.private&&['list','detail','performers','categories'].includes(kind);
  const hit=canCache&&cache.get(key);
  if(hit&&hit.expires>Date.now())return hit.data;
  const data=await platform.feed(params,signal);
  if(!sites.allowed(id)||signal?.aborted)throw new DOMException('已取消','AbortError');
  if(data.error)throw Object.assign(Error(data.error),{retryAfter:data.retryAfter});
  if(data.site&&data.site!==id)throw Error('EP 响应来源不一致');
  const result={...data,site:id};
  if((kind==='removed'&&data.removed?.length)||(kind==='status'&&data.videos?.some(v=>v.status==='removed')))clearCache();
  if(canCache&&!prefs.private&&version===generation&&Number.isFinite(data.cacheSeconds)&&data.cacheSeconds>0){
   cache.delete(key);
   cache.set(key,{data:result,expires:Date.now()+Math.min(3600,data.cacheSeconds)*1000});
   if(cache.size>16)cache.delete(cache.keys().next().value);
  }
  return result;
 }
 async function list(a,signal,trace){
  const mode=prefs.mode,gay=mode==='gay'?2:mode==='all'||mode==='custom'&&!prefs.hideMM?1:0;
  const data=await call('list',{value:a.value||a.q||'all',sort:a.sort,page:a.page,gay},signal);
  if(!Array.isArray(data.videos)||Number(data.page)!==Number(a.page))throw Error('EP 分页响应无效');
  if(trace){
   const rows=normalize(data),total=rows.length;
   trace.push('EP 发布者 '+rows.filter(i=>i.author).length+'/'+total+' · 出演标注 '+rows.filter(i=>i.pornstars.length).length+'/'+total);
  }
  return {...data,hasMore:Number(data.total_pages)>Number(a.page)};
 }
 function coverSources(v){
  function valid(value){
   try{
    const u=new URL(value);
    if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&u.hostname.endsWith('.eporner.com')&&u.pathname.startsWith('/thumbs/'))return u.href;
   }catch{}
  }
  const urls=[valid(v.default_thumb?.src||v.thumb)].filter(Boolean);
  const previews=Array.isArray(v.thumbs)?[...new Set(v.thumbs.slice(0,15).map(t=>valid(t?.src)).filter(Boolean))]:[];
  return {urls,hosts:urls.map(x=>new URL(x).hostname),previews};
 }
 function performers(rows){
  const byId=new Map();
  if(!Array.isArray(rows))return [];
  for(const row of rows){
   if(!row||row.site&&row.site!==id||typeof row.name!=='string'||!row.name.trim()||typeof row.url!=='string')continue;
   const url=row.url.startsWith('/')?base+row.url.slice(1):row.url;
   const f=normalizeSiteFollow({site:id,role:'performer',personId:row.id,value:row.name,url});
   if(!f?.personId||byId.has(f.personId))continue;
   const n=Number(f.personId);
   byId.set(f.personId,{id:Number.isSafeInteger(n)?n:f.personId,name:f.value,url:f.url});
  }
  return [...byId.values()];
 }
 // The optional cast is independent of the publisher. Only a publisher field
 // with an explicit member/channel link on this video can supply its owner.
 function owner(raw){
  if(!raw||raw.site!=null&&raw.site!==id)return null;
  let found=null;
  for(const key of ['uploader','uploaded_by','author','publisher','channel']){
   const entry=raw[key];
   if(Array.isArray(entry))continue;
   const person=entry&&typeof entry==='object'?entry:{};
   if(person.site!=null&&person.site!==id||person.author===false||
      person.role!=null&&!['author','channel'].includes(person.role))continue;
   const href=person.url??person.profile_url??raw[key+'_url']??raw[key+'_profile_url']??entry;
   if(typeof href!=='string'||!href.trim())continue;
   const url=href.startsWith('/')?base+href.slice(1):href;
   const value=[person.value,person.name,person.username,entry,raw[key+'_name']].find(s=>
    typeof s==='string'&&s.trim()&&!/^(?:https?:|\/|(?:null|undefined|unknown)$)/i.test(s.trim()));
   const f=normalizeSiteFollow({site:id,role:person.role,profile:person.profile,url,value,
    personId:person.personId??person.id??raw[key+'_id']});
   if(!f?.author||key==='channel'&&f.role!=='channel')continue;
   if(found&&!matchesSiteFollow(found,f))return null;
   if(!found||!found.personId&&f.personId)found=f;
  }
  if(!found)return null;
  try{
   const video=identifyVideo(raw);
   if(video.site!==id||raw.id!=null&&String(raw.id)!==video.siteId)return null;
   return found;
  }catch{return null}
 }
 function normalize(data){
  const items=[];
  for(const v of data.videos||[]){
   try{
    const r=route(v.url);
    if(!r.siteId||v.site&&v.site!==id||String(v.id??v.siteId)!==r.siteId||v.embed&&v.embed!==r.url)continue;
    const covers=coverSources(v),thumb=covers.urls[0]||'',title=String(v.title||'EP 视频');
    const tags=typeof v.keywords==='string'?v.keywords.split(',').map(x=>x.trim()).filter(Boolean):names(v,'tags[]');
    const duration=v.length_min||v.duration||'',views=Number(v.views);
    const raw={site:id,siteId:r.siteId,uid:r.uid,url:r.page,title,tags,categories:names(v,'categories[]'),thumb,duration,views,rating:v.rate??v.rating,publish_date:v.added||v.publish_date,pornstars:performers(v.pornstars)};
    if(v.hd!=null||v.is_hd!=null)raw.hd=v.hd??v.is_hd;
    const quality=v.quality?.max??v.max_quality??v.quality;
    if(typeof quality==='string'||typeof quality==='number')raw.quality=String(quality).slice(0,32);
    else if(Array.isArray(v.quality?.available))raw.quality=v.quality.available.filter(q=>typeof q==='string').slice(0,12).join(' ').slice(0,96);
    const author=owner(v);
    if(author)raw.author=author;
    items.push({...raw,page:r.page,raw,covers});
   }catch{}
  }
  return items;
 }
 async function lookup(key,signal){
  const data=await call('detail',{value:key},signal);
  const item=normalize({videos:[data]})[0];
  if(!item||item.siteId!==key||data.embed!==route(item.page).url)throw Error('EP 未提供有效的官方播放器');
  return item;
 }
 async function performerDirectory(page=1,signal){
  if(!Number.isInteger(page)||page<1||page>100000)throw Error('EP 出演者目录页码无效');
  const data=await call('performers',{page},signal);
  if(!Array.isArray(data.pornstars)||Number(data.page)!==page)throw Error('EP 出演者目录响应无效');
  const items=performers(data.pornstars);
  if(data.pornstars.length&&!items.length)throw Error('EP 未识别到有效的出演者资料');
  return {items,hasMore:Number(data.total_pages)>page};
 }
 async function performerPage(f,page=1,signal){
  if(!Number.isInteger(page)||page<1||page>999)throw Error('EP 出演者作品页码无效');
  const person=normalizeSiteFollow(f);
  if(person?.site!==id||person.role!=='performer'||!person.personId)throw Error('EP 出演者资料无效');
  const data=await list({q:person.value,sort:'newest',page},signal);
  // Names only identify candidates. Include a video solely when the official cast confirms its ID.
  const matches=new Map();
  for(const item of normalize(data)){
   if(item.pornstars.some(p=>String(p.id)===person.personId))matches.set(item.uid,item);
  }
  return {items:[...matches.values()],hasMore:page<999&&data.hasMore};
 }
 const names=(v,k)=>{const rows=v[k.replace('[]','')];return Array.isArray(rows)?rows.map(x=>typeof x==='string'?x:x?.name).filter(x=>typeof x==='string'):[]};
 return Object.freeze({id,base,displayName:'Eporner',shortName:'EP',hotTags:[],
  capabilities:{search:true,categories:true,embed:true,nativePlayback:false,download:false,profiles:false,performers:true,verticalFeed:true,personalized:true,localRanking:true},
  route,searchUrl:q=>q?base+'search/'+encodeURIComponent(q)+'/':base,normalize,names,coverSources,lookup,call,removed,
  performerPage,performerDirectory,clearCache,
  videoKey:s=>route(s).siteId,profileRef:()=>null,owner,previewVideoUrl:()=>'',
  getHome:list,search:list,getCategories:signal=>call('categories',{},signal),
  getDetail:async(key,signal)=>({site:id,video:(await lookup(key,signal)).raw}),
  detailVideo:data=>data.video});
}

// Catch up on launch, foreground, import and re-enable. EpRemovalJob handles idle periods.
const epMaintenance=(()=>{
 let running=false,again=false,last=0;
 const day=86400000;
 function purge(site){
  const gone=i=>i?.site===site.id&&site.removed.has(i.siteId);
  let changed=false;
  for(const rows of [recent,queue,...folders.map(f=>f.items)]){
   for(let i=rows.length-1;i>=0;i--)if(gone(rows[i])){rows.splice(i,1);changed=true}
  }
  if(gone(currentItem))stopPlayback();
  for(const tile of document.querySelectorAll('.tile'))if(gone(tile._pgoItem))tile.remove();
  if(site.removed.size)portal.invalidateEp();
  if(changed){
   for(const f of folders)if(f.cover&&!f.items.some(i=>i.page===f.cover))delete f.cover;
   persist();syncButtons();
   if(!$('#personal').hidden)renderPersonal();
   if(section==='queue')renderQueue();
  }
 }
 async function run(force=false){
  if(!sites.allowed('eporner')||!revision||prefs.private)return;
  const site=sites.get('eporner'),now=Date.now();
  if(!force&&now>=last&&now-last<day)return;
  if(running){again=true;return}
  running=true;
  try{
   if(now<(prefs.epChecked||0)||now-(prefs.epChecked||0)>=day){
    portal.invalidateEp();
    let args={since:Math.floor((prefs.epChecked&&prefs.epChecked<=now?prefs.epChecked:now-day)/1000)};
    const cursors=new Set();
    for(;;){
     if(prefs.private||!sites.allowed(site.id))return;
     const data=await site.call('removed',args);
     if(prefs.private||!sites.allowed(site.id))return;
     if(!Array.isArray(data.removed)||typeof data.has_more!=='boolean')throw Error();
     const known=new Set([...queue.map(i=>i.siteId),...recent.map(i=>i.siteId),...folders.flatMap(f=>f.items.map(i=>i.siteId)),currentItem?.siteId,...(homeCache?.all||[]).map(i=>i.siteId),...(listCache?.all||[]).map(i=>i.siteId)]);
     for(const row of data.removed)if(known.has(row.id))site.removed.add(row.id);
     purge(site);
     if(!data.has_more)break;
     if(!data.next||cursors.has(data.next))throw Error();
     cursors.add(data.next);args={after:data.next};
    }
    prefs.epChecked=now;persist();
   }
   last=prefs.epChecked||0;
  }catch{last=0}
  finally{running=false;if(again){again=false;run(true)}}
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)run()});
 setInterval(()=>{if(!document.hidden)run()},3600000);
 async function checkOne(key){
  if(prefs.private||!sites.allowed('eporner'))return;
  const site=sites.get('eporner');
  try{
   const data=await site.call('status',{value:key});
   if(data.videos?.some(v=>v.id===key&&v.status==='removed')){
    site.removed.add(key);purge(site);notify('EP 已下架此视频，已从个人列表移除');
   }
  }catch{}
 }
 return {run,checkOne};
})();
