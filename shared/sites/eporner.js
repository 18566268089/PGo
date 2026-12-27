// Both hosts construct API addresses from typed parameters, never from imported URLs.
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
 const cache=new Map(),pendingDetail=new Map(),publisherLinks=new Map();
 let tail=Promise.resolve(),generation=0;
 function clearCache(){cache.clear();pendingDetail.clear();publisherLinks.clear();generation++}
 function call(kind,args={},signal,check){
  const pending=tail.then(()=>request(kind,args,signal,check));
  tail=pending.catch(()=>{});
  return pending;
 }
 async function request(kind,args,signal,check){
  check?.();
  if(!sites.allowed(id))throw Error('EP 已停用');
  if(signal?.aborted)throw new DOMException('已取消','AbortError');
  if(prefs.private)clearCache();
  const params=new URLSearchParams({...args,site:id,kind});
  const key=params.toString(),version=generation,canCache=!prefs.private&&['list','detail','performers','categories'].includes(kind);
  const hit=canCache&&cache.get(key);
  if(hit&&hit.expires>Date.now())return hit.data;
  const data=await platform.feed(params,signal);
  check?.();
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
 async function list(a,signal,trace,check){
  const mode=prefs.mode,gay=mode==='gay'?2:mode==='all'||mode==='custom'&&!prefs.hideMM?1:0;
  const data=await call('list',{value:a.value||a.q||'all',sort:a.sort,page:a.page,gay},signal,check);
  check?.();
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
    const sec=Number(v.length_sec);
    const duration=Number.isSafeInteger(sec)&&sec>0?Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'):v.length_min||v.duration||'',views=Number(v.views);
    const raw={site:id,siteId:r.siteId,uid:r.uid,url:r.page,title,tags,categories:names(v,'categories[]'),thumb,duration,views,rating:v.rate??v.rating,publish_date:v.added||v.publish_date||v.uploadDate||v.datePublished,pornstars:performers(v.pornstars)};
    if(v.hd!=null||v.is_hd!=null)raw.hd=v.hd??v.is_hd;
    const quality=v.quality?.max??v.max_quality??v.quality;
    if(typeof quality==='string'||typeof quality==='number')raw.quality=String(quality).slice(0,32);
    else if(Array.isArray(quality?.available??quality))raw.quality=(quality.available??quality).filter(q=>typeof q==='string'||typeof q==='number').slice(0,12).join(' ').slice(0,96);
    const author=owner(v);
    if(author)raw.author=author;
    items.push({...raw,page:r.page,raw,covers});
   }catch{}
  }
  return items;
 }
 // A swipe may arrive while the same EP status check is still in flight.
 // Share only the pending result. Server cache directives still control reuse.
 function lookup(key,signal){
  if(signal||prefs.private)return readDetail(key,signal);
  if(pendingDetail.has(key))return pendingDetail.get(key);
  const pending=readDetail(key).finally(()=>{if(pendingDetail.get(key)===pending)pendingDetail.delete(key)});
  pendingDetail.set(key,pending);
  return pending;
 }
 async function readDetail(key,signal){
  const data=await call('detail',{value:key},signal);
  return verifiedDetail(data,key);
 }
 function verifiedDetail(data,key){
  const item=normalize({videos:[data]})[0];
  if(!item||item.siteId!==key||data.embed!==route(item.page).url)throw Error('EP 未提供有效的官方播放器');
  return item;
 }
 // Never copy EP details into a longer-lived cache or override a no-store response.
 function cachedTopicMeta(key){
  if(prefs.private||removed.has(key)||!sites.allowed(id))return;
  const hit=cache.get(new URLSearchParams({value:key,site:id,kind:'detail'}).toString());
  if(hit&&hit.expires>Date.now())return verifiedDetail(hit.data,key).raw;
 }
 function followRequest(signal){
  const live=sites.capture?.();
  return ()=>{
   if(!sites.allowed(id))throw Error('EP 已停用');
   if(prefs.private||signal?.aborted||live&&!live()||sites.belongs&&!sites.belongs({site:id})||
      typeof document!=='undefined'&&document.body?.classList?.contains('locked'))
    throw new DOMException('已取消','AbortError');
  };
 }
 function publicName(person){
  // Only the slug of the public link is safe to send. A saved label may be private.
  const value=person.profile.split('/').pop().replace(/[-_]+/g,' ').trim();
  if(!value||value.toLowerCase()==='all')throw Error('EP 主页名无法用于搜索');
  return value;
 }
 async function performerDirectory(page=1,signal){
  if(!Number.isInteger(page)||page<1||page>100000)throw Error('EP 出演者目录页码无效');
  const data=await call('performers',{page},signal,followRequest(signal));
  if(!Array.isArray(data.pornstars)||Number(data.page)!==page)throw Error('EP 出演者目录响应无效');
  const items=performers(data.pornstars);
  if(data.pornstars.length&&!items.length)throw Error('EP 未识别到有效的出演者资料');
  return {items,hasMore:Number(data.total_pages)>page};
 }
 async function performerPage(f,page=1,signal){
  if(!Number.isInteger(page)||page<1||page>999)throw Error('EP 出演者作品页码无效');
  const person=normalizeSiteFollow(f);
  if(person?.site!==id||person.role!=='performer'||!person.personId)throw Error('EP 出演者资料无效');
  const data=await list({q:publicName(person),sort:'newest',page},signal,undefined,followRequest(signal));
  // Names only identify candidates. Include a video solely when the official cast confirms its ID.
  const matches=new Map();
  for(const item of normalize(data)){
   if(item.pornstars.some(p=>String(p.id)===person.personId))matches.set(item.uid,item);
  }
  return {items:[...matches.values()],hasMore:page<999&&data.hasMore,source:'search'};
 }
 // A directory of observed publisher credits, not an account-name index.
 // The site's performer catalogue and the two publisher roles stay disjoint.
 async function publisherDirectory(role='all',page=1,signal,trace=[],query=''){
  if(!['author','channel','all'].includes(role)||!Number.isInteger(page)||page<1||page>999)
   throw Error('EP 发布者目录参数无效');
  if(typeof query!=='string'||query.length>80||/[\\/:?#&]/.test(query))throw Error('EP 检索词无效');
  const term=query.trim(),clean=s=>s.normalize('NFKC').toLowerCase().replace(/[-_\s]+/g,' ').trim();
  if(term&&!clean(term))throw Error('EP 检索词无效');
  const data=await list({q:term,sort:'newest',page},signal,trace,followRequest(signal));
  const items=[];
  for(const item of normalize(data)){
   const f=item.raw.author;
   if(!f||role!=='all'&&f.role!==role)continue;
   if(term&&![f.value,f.profile.split('/')[1]].some(s=>clean(s).includes(clean(term))))continue;
   upsertSiteFollow(items,f);
  }
  trace.push('EP 发布者目录 · 已核对 '+items.length+' 位');
  return {items,hasMore:page<999&&data.hasMore,source:term?'search':'credits'};
 }
 // Keep DOM inspection detached. A matching title, a cast link or an upload
 // section alone never establishes that a particular video belongs to a member.
 function parsePublisher(data,person,page,path,trace){
  if(typeof data.html!=='string')return null;
  if(data.profile!==person.profile||Number(data.page)!==page||data.path!==path)throw Error('EP 主页来源不一致');
  const template=document.createElement('template');
  template.innerHTML=data.html;
  const root=template.content;
  if(root.querySelector('#challenge-form,#login-required,.login-required,form[action*="captcha" i],iframe[src*="captcha" i],#age-verification-container,form[action*="age-verification" i],meta[http-equiv="refresh" i]'))
   throw Error('EP 主页要求验证，请到官网核对访问状态');
  const current=person.url+path;
  function link(href){
   if(!href||/[\\\s]/.test(href))return;
   try{
    const u=new URL(href,current);
    if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&['eporner.com','www.eporner.com'].includes(u.hostname))return u;
   }catch{}
  }
  const prefix='/'+person.profile+'/';
  const markers=root.querySelectorAll('link[rel~="canonical" i],meta[property="og:url" i]');
  for(const marker of markers){
   const u=link(marker.getAttribute('href')||marker.getAttribute('content'));
   if(!u||![prefix.slice(0,-1),prefix,prefix+path.split('?')[0]].includes(u.pathname))
    throw Error('EP 返回的主页与目标账号不符');
  }
  if(!markers.length)return null;
  function excluded(el){
   for(let p=el;p;p=p.parentElement){
    if(/^(ASIDE|HEADER|FOOTER|NAV)$/.test(p.tagName))return true;
    const name=[p.id,p.className,p.getAttribute('data-section'),p.getAttribute('aria-label')].join(' ');
    if(/recommend|related|suggest|similar|sidebar|playlist|favou?rite|liked|popular|trending|recently[-_ ]?viewed|sponsor|advertis|comments|watch[-_ ]?later/i.test(name))return true;
   }
   return false;
  }
  const cards=new Map();
  for(const a of root.querySelectorAll('a[href*="/video-"]')){
   if(excluded(a))continue;
   const box=a.closest('.mb,.video-card,.video-item,[data-video-id],article,li');
   if(!box||cards.has(box))continue;
   const section=box.closest('#uploads,.uploads,#videos,.profile-videos,.channel-videos,#profile-videos,#channel-videos,#uploaded-videos,.uploaded-videos,[data-section="uploads"],[data-section="videos"]');
   if(!section)continue;
   const u=link(a.getAttribute('href'));
   const key=u?.pathname.match(/^\/video-([a-zA-Z0-9]{1,80})(?:\/[^/]+)?\/?$/)?.[1];
   if(!key||removed.has(key)||box.hasAttribute('data-video-id')&&box.getAttribute('data-video-id')!==key)continue;
   if([...box.querySelectorAll('a[href*="/video-"]')].some(video=>link(video.getAttribute('href'))?.pathname.split('/')[1]!=='video-'+key))continue;
   let author,conflict=false;
   for(const by of box.querySelectorAll('a[href*="/profile/"],a[href*="/channel/"]')){
    const signature=by.closest('[rel~="author"],[itemprop="author"],.mbuser,.mbchannel,.author,.publisher,.uploader,.channel,[data-role="uploader"]');
    if(excluded(by)||!signature||!box.contains(signature))continue;
    const ref=link(by.getAttribute('href'));
    const f=ref&&normalizeSiteFollow({site:id,url:ref.href,value:by.textContent.trim(),
     personId:by.getAttribute('data-publisher-id')||by.getAttribute(person.role==='channel'?'data-channel-id':'data-user-id')});
    if(!f||f.profile!==person.profile||!matchesSiteFollow(f,person)||author&&!matchesSiteFollow(author,f)){conflict=true;break}
    if(!author||f.personId)author=f;
   }
   if(!author||conflict)continue;
   const img=box.querySelector('img');
   const thumb=img?.getAttribute('data-src')||img?.getAttribute('src')||'';
   const date=box.querySelector('time[datetime]')?.getAttribute('datetime');
   const title=a.getAttribute('title')||img?.getAttribute('alt')||box.querySelector('.mbtit,.title')?.textContent||a.textContent;
   cards.set(box,{id:key,url:base+u.pathname.slice(1),title:title.trim().slice(0,300),author,
    thumb:thumb.startsWith('//')?'https:'+thumb:thumb,
    duration:box.querySelector('.mbtim,.duration')?.textContent.trim().slice(0,20),
    publish_date:date&&Number.isFinite(Date.parse(date))?date:undefined});
  }
  const checked=new Map();
  for(const item of normalize({videos:[...cards.values()]})){
   if(matchesSiteFollow(item.raw.author,person))checked.set(item.uid,item);
  }
  trace.push('EP 主页 · 明确署名 '+checked.size+' 部');
  // Some overview pages only link to the uploads tab. Follow exactly one
  // such link, and only if both the overview and target identify this profile.
  if(!checked.size&&!path){
   for(const a of root.querySelectorAll('[role="tab"][href],.tabs a[href],.profile-tabs a[href],.channel-tabs a[href],nav a[href]')){
    const u=link(a.getAttribute('href'));
    if(!u||u.search||u.hash||!u.pathname.startsWith(prefix)||a.closest('aside,footer'))continue;
    const tab=u.pathname.slice(prefix.length);
    if(/^(?:videos|uploads|uploaded-videos)\/$/.test(tab))return {tab};
   }
  }
  let next='';
  if(page<999)for(const a of root.querySelectorAll('a[rel~="next"],link[rel~="next"],.pagination a,.pager a,.pages a')){
   const u=link(a.getAttribute('href'));
   if(!u||!u.pathname.startsWith(prefix)||u.hash||a.closest('aside,footer'))continue;
   const suffix=u.pathname.slice(prefix.length)+u.search;
   const m=suffix.match(/^(?:(?:videos|uploads|uploaded-videos)\/)?(?:([1-9]\d{0,2})\/?|\?(?:p|page)=([1-9]\d{0,2}))$/);
   if(m&&Number(m[1]||m[2])===page+1){next=suffix;break}
  }
  return checked.size||next||page>1?{items:[...checked.values()],next}:null;
 }
 async function publisherPage(f,page=1,signal,trace=[],{listingOnly=false,onSearch}={}){
  const person=normalizeSiteFollow(f);
  if(person?.site!==id||!person.author||!Number.isInteger(page)||page<1||page>999)throw Error('EP 发布者或页码无效');
  const check=followRequest(signal);
  check();
  const key=person.profile+':'+(person.personId||'');
  const previous=publisherLinks.get(key);
  if(!listingOnly&&page>1&&previous?.page!==page)throw Error('EP 主页分页已失效，请刷新后再试');
  const path=page===1?'':previous?.path;
  function complete(items,source,hasMore,suffix){
   check();
   if(!listingOnly){
    publisherLinks.delete(key);
    if(hasMore){
     if(publisherLinks.size>=16)publisherLinks.delete(publisherLinks.keys().next().value);
     publisherLinks.set(key,{page:page+1,path:suffix});
    }
   }
   return {items,hasMore,source};
  }
  if(!listingOnly&&path!=null){
   const load=async suffix=>{
    const data=await call('publisher',{value:person.profile,page,path:suffix},signal,check);
    check();
    return parsePublisher(data,person,page,suffix,trace);
   };
   const first=await load(path);
   const result=first?.tab?await load(first.tab):first;
   if(result)return complete(result.items,'profile',!!result.next,result.next);
   if(page>1)throw Error('EP 未识别到同一发布者的作品页');
   trace.push('EP 未识别公开作品区 · 改为核对列表署名');
  }
  const term=publicName(person);
  const data=await list({q:term,sort:'newest',page},signal,trace,check);
  onSearch?.(term,data);
  const rows=new Map();
  for(const item of normalize(data)){
   if(item.raw.author?.profile===person.profile&&matchesSiteFollow(item.raw.author,person))rows.set(item.uid,item);
  }
  trace.push('EP 发布作品 · 明确署名 '+rows.size+' 部');
  return complete([...rows.values()],'search',page<999&&data.hasMore);
 }
 const names=(v,k)=>{const rows=v[k.replace('[]','')];return Array.isArray(rows)?rows.map(x=>typeof x==='string'?x:x?.name).filter(x=>typeof x==='string'):[]};
 return Object.freeze({id,base,displayName:'Eporner',shortName:'EP',hotTags:[],
  capabilities:{search:true,categories:true,embed:true,nativePlayback:true,download:true,profiles:false,performers:true,verticalFeed:true,personalized:true,localRanking:true},
  route,searchUrl:q=>q?base+'search/'+encodeURIComponent(q)+'/':base,normalize,names,coverSources,lookup,call,removed,
  performerPage,performerDirectory,publisherPage,publisherDirectory,clearCache,cachedTopicMeta,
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
  if(site.removed.size){
   portal.invalidateEp();
   globalThis.window?.pgoSiteFollows?.workCache?.purgeEp(site.removed);
  }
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
     if(data.removed.length){
      const cached=await globalThis.window?.pgoSiteFollows?.workCache?.epIds();
      if(prefs.private||!sites.allowed(site.id))return;
      for(const key of cached||[])known.add(key);
     }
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
