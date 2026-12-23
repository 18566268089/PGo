// Offline identity checks never register or enable a playback adapter.
function xvIdentity(link){
 link=link.trim().replace(/^https:\/\/(?:www\.)?xvideos2?\.com(?=\/)/i,'https://www.xvideos.com').replace(/^https:\/\/www\.xvideos\.com\/video([0-9]{1,20})(?=\/|$|[?#])/,'https://www.xvideos.com/video.$1');
 const m=link.match(/^https:\/\/www\.xvideos\.com\/(?:video\.([a-zA-Z0-9_-]{1,80})(?:\/[^/?#\\\s]+)?\/?(?:[?#][^\s]*)?|embedframe\/([a-zA-Z0-9_-]{1,80})\/?)$/);
 if(!m)throw Error('请粘贴 www.xvideos.com 的 HTTPS 视频详情页或嵌入链接');
 const siteId=m[1]||m[2];
 return {site:'xv',siteId,uid:'xv:'+siteId,page:'https://www.xvideos.com/video.'+siteId};
}
// Remain usable when restoring a mobile backup on a build without an XV adapter.
// Keep the static image path rule in sync with Android Covers.kt.
const xvFramePath=/^\/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}\/[0-9]{1,3}\/xv_[0-9]{1,3}_t\.jpg$/;
function xvCoverUrl(value){
 if(typeof value!=='string'||!value||value.length>4096)return null;
 try{
  const u=new URL(value,'https://www.xvideos.com/');
  if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.endsWith('.xvideos-cdn.com')||u.href.length>4096)return null;
  return u.pathname.startsWith('/videos/thumbs')||xvFramePath.test(u.pathname)?u.href:null;
 }catch{return null}
}
function jableIdentity(link){
 const m=String(link||'').trim().match(/^https:\/\/(?:www\.)?jable\.tv\/videos\/([a-zA-Z0-9_-]{2,80})\/?(?:[?#][^\s]*)?$/i);
 if(!m)throw Error('请粘贴 jable.tv 的 HTTPS 视频详情页链接');
 const siteId=m[1].toLowerCase();
 return {site:'jable',siteId,uid:'jable:'+siteId,page:'https://jable.tv/videos/'+siteId+'/'};
}
function isPublicHttpsHost(host){
 const h=String(host||'').toLowerCase();
 if(!h||h==='localhost'||h.endsWith('.local')||h.endsWith('.internal')||!h.includes('.'))return false;
 if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)||h.includes(':'))return false;
 return /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(h);
}
function jableCoverUrl(value){
 if(typeof value!=='string'||!value||value.length>4096||/^data:/i.test(value.trim()))return null;
 try{
  const u=new URL(value.trim(),'https://jable.tv/');
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||!isPublicHttpsHost(u.hostname))return null;
  if(/(?:^|\.)(?:jable\.tv|mushroomtrack\.com|saawsedge\.com)$/i.test(u.hostname))return u.href;
  return /\.(?:jpe?g|webp|png|avif)(?:$|[?#])/i.test(u.pathname)?u.href:null;
 }catch{return null}
}
const missavReserved=/^(?:new|release|today-hot|weekly-hot|monthly-hot|genres|actresses|makers|tags|search|uncensored-leak|uncensored|chinese-subtitle|english-subtitle|amateur|siro|luxu|gana|maan|scute|ara|fc2|1pondo|10musume|naughty4610|naughty0930|h4610|h0930|c0930|av9898|91porny|51cg|caribbeancom|caribbeancompr|tokyo-hot|heyzo|pacopacomama|muramura|gachinco|xxx-av|madou|klive|avjoy|twav|furuke|korean-live|hongkongdoll|series|labels|directors|saved|history|playlists|notifications|settings|profile|vip|premium|about|help|faq|support|blog|news|app|download|vr|3d|4k|hd|dm\d+|cn|en|ja|ko|th|vi|id|ms|de|fr|es|pt|ru|login|register|account|dmca|terms|privacy|contact|sitemap|feed|rss|api)$/i;
function missavIdentity(link){
 let u;
 try{u=new URL(String(link||'').trim())}catch{throw Error('请粘贴 MissAV 的 HTTPS 视频详情页链接')}
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('请粘贴 MissAV 的 HTTPS 视频详情页链接');
 if(!/^(?:www\.)?missav[a-z0-9-]*\.[a-z]{2,6}$/i.test(u.hostname))throw Error('请粘贴 MissAV 的 HTTPS 视频详情页链接');
 const parts=u.pathname.split('/').filter(Boolean);
 while(parts.length&&/^(?:dm\d+|cn|en|ja|ko|th|vi|id|ms|de|fr|es|pt|ru)$/i.test(parts[0]))parts.shift();
 if(parts.length!==1||missavReserved.test(parts[0])||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,79}$/.test(parts[0])||!/\d/.test(parts[0]))
  throw Error('请粘贴 MissAV 的 HTTPS 视频详情页链接');
 const siteId=parts[0].toLowerCase();
 return {site:'missav',siteId,uid:'missav:'+siteId,page:'https://missav.ws/cn/'+siteId};
}
function missavCoverUrl(value){
 if(typeof value!=='string'||!value||value.length>4096||/^data:/i.test(value.trim()))return null;
 try{
  const u=new URL(value.trim(),'https://missav.ws/');
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>4096||!isPublicHttpsHost(u.hostname))return null;
  if(/(?:^|\.)(?:fourhoi\.com|fivetiu\.com|sixyik\.com|surrit\.com|missav[a-z0-9-]*\.[a-z]{2,6}|cloudfront\.net|b-cdn\.net)$/i.test(u.hostname))return u.href;
  return /\.(?:jpe?g|webp|png|avif)(?:$|[?#])/i.test(u.pathname)?u.href:null;
 }catch{return null}
}
function followBuckets(){return {ph:[],eporner:[],xv:[],jable:[],missav:[]}}
function xvFollowLinks(...lists){
 const unique=new Map();
 for(const list of lists)for(const row of Array.isArray(list)?list:[]){
  try{
   const ref=xvIdentity(row.url);
   if(identifyVideo(row).uid!==ref.uid)continue;
   const at=Number.isSafeInteger(row.at)&&row.at>0?row.at:0;
   if(unique.has(ref.uid)&&unique.get(ref.uid).at>=at)continue;
   const title=typeof row.title==='string'?row.title.trim().slice(0,300):'';
   unique.set(ref.uid,{site:'xv',url:ref.page,title:title||'XV · '+ref.siteId,thumb:xvCoverUrl(row.thumb)||'',at});
  }catch{}
 }
 return [...unique.values()].sort((a,b)=>b.at-a.at);
}
// Single-segment XV channel names share the URL namespace with site navigation.
const xvReserved=/^(?:videos?(?:[0-9_-].*)?|new|best|search(?:-video)?|embed(?:frame)?|channel[s]?|profiles?(?:list)?|models?|pornstars?(?:-index)?|categories|verified|tags?|c|home|account|login|logout|register|signup|premium|live|playlists?|upload|uploads|favorites|favourites|videos-i-like|subscriptions|settings|users?|members?|api|support|help|terms|legal|privacy|redirect|report|contact|about|rss|feed|index)$/i;
function normalizeSiteFollow(f){
 const site=f?.site;
 if(!['eporner','xv','jable','missav'].includes(site))return null;
 if(site==='jable'||site==='missav'){
  const jb=site==='jable';
  let profile='';
  if(f.url!=null&&f.url!==''){
   if(typeof f.url!=='string'||f.url.length>2048)return null;
   try{
    const u=new URL(f.url.trim());
    if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
    if(jb){
     if(!/^(?:www\.)?jable\.tv$/i.test(u.hostname))return null;
     const m=u.pathname.match(/^\/models\/([a-zA-Z0-9_-]{1,120})\/?$/i);
     if(!m)return null;
     profile='models/'+m[1];
    }else{
     if(!/^(?:www\.)?missav[a-z0-9-]*\.[a-z]{2,6}$/i.test(u.hostname))return null;
     const parts=u.pathname.split('/').filter(Boolean);
     while(parts.length&&/^(?:dm\d+|cn|en|ja|ko|th|vi|id|ms|de|fr|es|pt|ru)$/i.test(parts[0]))parts.shift();
     if(parts.length!==2||!['actresses','makers'].includes(parts[0].toLowerCase()))return null;
     let slug;
     try{slug=decodeURIComponent(parts[1])}catch{slug=parts[1]}
     if(!slug||slug.length>120||/[\\/]/.test(slug)||/^(?:ranking|all|new|hot|top)$/i.test(slug))return null;
     profile=parts[0].toLowerCase()+'/'+slug;
    }
   }catch{return null}
  }
  if(f.profile!=null&&f.profile!==''){
   if(typeof f.profile!=='string')return null;
   const path=f.profile.replace(/^\/|\/$/g,'');
   if(profile&&path!==profile)return null;
   profile=path;
  }
  const slash=profile.indexOf('/');
  if(slash<=0)return null;
  const prefix=profile.slice(0,slash).toLowerCase(),slug=profile.slice(slash+1);
  if(!slug||slug.length>120||/[\\/]/.test(slug))return null;
  const role=jb?(prefix==='models'?'performer':null):(prefix==='actresses'?'performer':prefix==='makers'?'channel':null);
  if(!role||f.role&&f.role!=='bookmark'&&f.role!==role)return null;
  const value=typeof f.value==='string'&&f.value.trim()?f.value.trim().slice(0,160):slug;
  const label=role==='channel'?'片商':'女优';
  const url=jb?'https://jable.tv/models/'+encodeURIComponent(slug)+'/':'https://missav.ws/cn/'+prefix+'/'+encodeURIComponent(slug);
  const result={site,role,profile:prefix+'/'+slug,url,value,label,author:role==='channel',kind:role==='performer'?'stars[]':''};
  const avatar=jb?jableCoverUrl(f.avatar):missavCoverUrl(f.avatar);
  if(avatar)result.avatar=avatar;
  return result;
 }
 const ep=site==='eporner',domain=ep?'eporner.com':'xvideos.com';
 const base='https://www.'+domain+'/';
 let profile='';
 if(f.url!=null&&f.url!==''){
  if(typeof f.url!=='string'||f.url.length>2048)return null;
  const match=f.url.trim().match(/^https:\/\/(?:www\.)?([a-z0-9.]+)(?::443)?\/([a-z0-9_-]+(?:\/[a-z0-9_-]+)?)\/?(?:[?#][^\s\\]*)?$/i);
  if(!match||match[1].toLowerCase()!==domain)return null;
  profile=match[2];
 }
 if(f.profile!=null&&f.profile!==''){
  if(typeof f.profile!=='string')return null;
  const path=f.profile.replace(/^\/|\/$/g,'');
  if(profile&&path!==profile)return null;
  profile=path;
 }
 const match=profile.match(/^(?:([a-z]+)\/)?([a-zA-Z0-9_-]{1,128})$/);
 if(!match)return null;
 const [,prefix,slug]=match;
 let role;
 if(ep)role=prefix==='profile'?'author':prefix==='channel'?'channel':prefix==='pornstar'?'performer':null;
 else role=prefix==='profiles'?'author':prefix==='channels'?'channel':prefix==='models'?'performer':
   !prefix&&!xvReserved.test(slug)&&/[a-z]/i.test(slug)?'channel':null;
 if(!role||f.role&&f.role!=='bookmark'&&f.role!==role)return null;
 const value=typeof f.value==='string'&&f.value.trim()?f.value.trim().slice(0,160):slug;
 const label=role==='performer'?'出演者':role==='channel'?'频道':ep?'会员':'作者';
 const result={site,role,profile,url:base+profile+(ep?'/':''),value,label,author:role!=='performer',kind:role==='performer'?'stars[]':''};
 if(f.personId!=null&&f.personId!==''){
  if(typeof f.personId!=='string'&&!Number.isSafeInteger(f.personId)||!/^[1-9]\d{0,19}$/.test(f.personId))return null;
  result.personId=String(f.personId);
 }
 if(!ep&&result.author&&Array.isArray(f.links))result.links=xvFollowLinks(f.links);
 return result;
}
function matchesSiteFollow(a,b){
 if(!a||!b||a.site!==b.site||a.role!==b.role)return false;
 if(a.personId&&b.personId)return String(a.personId)===String(b.personId);
 return !!a.profile&&a.profile===b.profile;
}
function upsertSiteFollow(list,f,front=false){
 const existing=list.find(row=>matchesSiteFollow(row,f));
 if(!existing){
  if(front)list.unshift(f);else list.push(f);
  return f;
 }
 const links=existing.links||f.links?xvFollowLinks(existing.links,f.links):null;
 // Upgrade an exact bookmark match to a verified identity. Never merge by name.
 if(f.personId&&!existing.personId)Object.assign(existing,f);
 if(links)existing.links=links;
 return existing;
}
function storedIdentity(link){
 if(typeof link!=='string')throw Error();
 if(/^https:\/\/(?:www\.)?xvideos2?\.com\//i.test(link.trim()))return xvIdentity(link);
 if(/^https:\/\/(?:www\.)?jable\.tv\//i.test(link.trim()))return jableIdentity(link);
 if(/^https:\/\/(?:www\.)?missav[a-z0-9-]*\.[a-z]{2,6}\//i.test(link.trim()))return missavIdentity(link);
 if(link.startsWith('about:blank#')&&sites.ids){
  for(const key of sites.ids){
   const source=sites.get(key);
   if(source.capabilities.localDemo)return source.route(link);
  }
  throw Error();
 }
 if(/^\/(view_video\.php\?|embed\/)/.test(link))link='https://www.pornhub.com'+link;
 if(/^https:\/\/(?:www\.)?eporner\.com\//i.test(link)){
  const u=new URL(link);
  const m=u.pathname.match(/^\/(?:video-([a-zA-Z0-9]+)(?:\/[^/]+)?|embed\/([a-zA-Z0-9]+))\/?$/);
  if(!m)throw Error();
  const siteId=m[1]||m[2];
  return {site:'eporner',siteId,uid:'eporner:'+siteId,page:'https://www.eporner.com'+u.pathname};
 }
 const {site,siteId,uid,page}=sites.get('ph').route(link.replace(/^http:/i,'https:'));
 if(!page)throw Error();
 return {site,siteId,uid,page};
}
function identifyVideo(row){
 const links=[row.url,row.page,row.video_url].filter(v=>v!=null&&v!=='');
 if(!links.length)throw Error();
 const id=storedIdentity(links[0]);
 if(row.video||row.author?.site!==undefined&&row.author.site!==id.site)throw Error();
 if(links.slice(1).some(link=>storedIdentity(link).uid!==id.uid)||
    ['site','siteId','uid'].some(k=>row[k]!==undefined&&row[k]!==id[k])||
    (row.viewkey!==undefined&&String(row.viewkey)!==id.siteId))throw Error();
 return id;
}
function assetKey(item){
 if(item?.uid)return item.uid;
 try{return storedIdentity(item?.page).uid}catch{return item?.page}
}
function videoDedupKey(item){
 const key=assetKey(item);
 if(typeof key!=='string')return key;
 if(key.startsWith('missav:'))return 'missav:'+key.slice(7).replace(/-(?:chinese-subtitle|uncensored-leak|english-subtitle|uncensored|sub|cn|en)$/i,'');
 if(key.startsWith('jable:'))return 'jable:'+key.slice(6).replace(/(\d)-(?:c|u|ch|cn|uncensored|chinese-subtitle)$/i,'$1');
 return key;
}
if(typeof window!=='undefined'){
 window.pgoJavMetaCache=(()=>{
  const KEY='pgo_jav_meta_v1',MAX=600;
  let store=null;
  function load(){
   if(store)return store;
   store={};
   try{
    const raw=window.localStorage?.getItem(KEY);
    if(raw){const parsed=JSON.parse(raw);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))store=parsed}
   }catch{}
   return store;
  }
  function save(){
   try{
    const keys=Object.keys(store||{});
    if(keys.length>MAX)for(const k of keys.slice(0,keys.length-MAX))delete store[k];
    window.localStorage?.setItem(KEY,JSON.stringify(store));
   }catch{}
  }
  return {
   get(uid){
    if(!uid||typeof prefs!=='undefined'&&prefs?.private)return null;
    const hit=load()[uid];
    return hit&&typeof hit==='object'?hit:null;
   },
   put(uid,meta){
    if(!uid||!meta||typeof prefs!=='undefined'&&prefs?.private)return;
    const p=Array.isArray(meta.performers)?meta.performers.slice(0,8).map(f=>({site:f.site,role:f.role||'performer',profile:f.profile,url:f.url,value:f.value})).filter(f=>f.profile&&f.value):[];
    const d=typeof meta.publish_date==='string'&&/^\d{4}-\d{2}-\d{2}/.test(meta.publish_date)?meta.publish_date.slice(0,10):'';
    const t=Array.isArray(meta.tags)?meta.tags.filter(x=>typeof x==='string'&&x.trim()).slice(0,12):[];
    if(!p.length&&!d&&!t.length)return;
    const map=load();
    delete map[uid];
    map[uid]={...(p.length?{p}:{}),...(d?{d}:{}),...(t.length?{t}:{})};
    save();
   }
  };
 })();
}
function preserveVideoPeople(item,previous,merging=false){
 // A link, sparse listing or older backup can omit previously verified
 // metadata for this same video. Keep the adapter's own field shapes.
 if(!['ph','eporner','xv','jable','missav'].includes(item.site))return item;
 const source=previous.raw||previous,current=item.raw||item;
 const keep={};
 if(item.site==='ph'){
  const {read,pack}=sites.get('ph').credits;
  const prior=read(source);
  if(prior&&!read(current))keep.author=pack(prior);
 }else if(source.author&&!current.author)keep.author=source.author;
 else if(source.author?.personId&&!current.author?.personId&&matchesSiteFollow(source.author,current.author))
  keep.author={...current.author,personId:source.author.personId};
 for(const key of ['tags','categories','pornstars','performers']){
  if(key==='performers'&&!['xv','jable','missav'].includes(item.site))continue;
  if(key==='pornstars'&&item.site==='eporner'&&!merging&&current.pornstars!==undefined)continue;
  if(Array.isArray(source[key])&&source[key].length&&!current[key]?.length)keep[key]=source[key];
 }
 if(!Object.keys(keep).length)return item;
 item={...item,...keep};
 if(item.raw)item.raw={...item.raw,...keep};
 return item;
}
function storedWatch(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return;
 const count=n=>Number.isSafeInteger(n)&&n>0?n:0;
 const ms=count(value.ms),views=count(value.views),skips=count(value.skips);
 const ratio=Number.isFinite(value.ratio)&&value.ratio>0&&value.ratio<=1?value.ratio:0;
 if(!ms&&!views&&!skips&&!ratio)return;
 const watch={ms,views,ratio,skips};
 if(count(value.at))watch.at=value.at;
 return watch;
}
function mergeVideo(a,b){
 if(!a)return b;
 const [latest,other]=(b.at||0)>(a.at||0)?[b,a]:[a,b];
 const result=preserveVideoPeople({...latest,position:latest.position??other.position},other,true);
 if(a.watch||b.watch){
  result.watch={...other.watch,...latest.watch};
  for(const k of ['ms','views','ratio','skips','at']){
   if(k in result.watch)result.watch[k]=Math.max(a.watch?.[k]||0,b.watch?.[k]||0);
  }
  if(!latest.watch&&!result.watch.at&&Number.isSafeInteger(other.at)&&other.at>0)result.watch.at=other.at;
 }
 return result;
}
function mergeVideos(...lists){
 const items=new Map();
 for(const list of lists)for(const item of list){
  const key=assetKey(item);
  items.set(key,mergeVideo(items.get(key),item));
 }
 return [...items.values()];
}
function mergeHeld(...lists){
 const unique=new Map();
 for(const list of lists)for(const entry of list){
  if(typeof entry?.scope!=='string'||!['invalid','disabled'].includes(entry.reason)||!('record' in entry))throw Error('隔离数据格式无效');
  let key=JSON.stringify(entry);
  if(entry?.reason==='disabled'){
   const id=identifyVideo(entry.record);
   if(!['eporner','xv','jable','missav'].includes(id.site))throw Error('隔离记录无效');
   key=JSON.stringify([entry.scope,id.uid]);
   unique.set(key,{...entry,record:mergeVideo(unique.get(key)?.record,entry.record)});
  }else unique.set(key,entry);
 }
 return [...unique.values()];
}
function unpack(rows=[],held=[],scope='video'){
 if(!Array.isArray(rows))throw Error('视频列表格式无效');
 const active=[];
 for(const record of rows){
  try{
   const id=identifyVideo(record);
   const row={...record,...id,url:id.page};
   if(['eporner','xv','jable','missav'].includes(id.site)&&!sites.ids.includes(id.site)){
    held.push({scope,reason:'disabled',record:row});
    continue;
   }
   const [item]=normalize({site:id.site,videos:[row]});
   if(item?.uid!==id.uid)throw Error();
   const position=Number.isSafeInteger(row.position)&&row.position>=0?row.position:undefined;
   active.push({...item,at:row.at,position,watch:storedWatch(row.watch)});
  }catch{held.push({scope,reason:'invalid',record})}
 }
 return mergeVideos(active);
}
function mergePeople(target,source){
 for(const site of Object.keys(target)){
  const seen=new Set(target[site].map(personKey));
  for(const f of source[site]||[]){
   if(['eporner','xv','jable','missav'].includes(site)&&f.profile){
    upsertSiteFollow(target[site],f);
    continue;
   }
   const key=personKey(f);
   if(!seen.has(key)){seen.add(key);target[site].push(f)}
  }
 }
}
function restoredFollow(site,f){
 if(!f||typeof f!=='object'||(f.site!==undefined&&f.site!==site))return null;
 if(['xv','eporner','jable','missav'].includes(site)){
  const record=normalizeSiteFollow({...f,site});
  if(record)return record;
  // Preserve unsupported old EP name-only references without inventing a URL.
  const old=f.legacyProfile||f.profile;
  if(site==='eporner'&&!f.url&&!f.personId&&(!f.role||f.role==='legacy')&&
     typeof f.value==='string'&&f.value.trim()&&(!old||typeof old==='string'&&/^[\w-]+(?:\/[\w-]+)?$/.test(old))){
   return {site,role:'legacy',label:'旧关注',value:f.value.trim(),author:!!f.author,legacyProfile:old||undefined};
  }
  return null;
 }
 if(site!=='ph'||typeof f.value!=='string'||!f.value.trim())return null;
 const ph=sites.get('ph');
 if(f.profile&&(typeof f.profile!=='string'||ph.profileRef('https://www.pornhub.com/'+f.profile)?.profile!==f.profile))return null;
 if(f.url&&ph.profileRef(f.url)?.profile!==(f.profile||''))return null;
 return {...f,site};
}
function decodeLibrary(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('备份数据格式无效');
 if(data.schemaVersion!==undefined&&![1,2].includes(data.schemaVersion))throw Error('数据版本不兼容，请升级 PGo');
 for(const key of ['folders','recent','queue','following','held','searches']){
  if(data[key]!==undefined&&!Array.isArray(data[key]))throw Error('数据列表格式无效');
 }
 const held=[],people=followBuckets();
 const groups=data.followingBySite??{};
 if(typeof groups!=='object'||Array.isArray(groups))throw Error('关注数据格式无效');
 for(const [bucket,rows] of [[null,data.following||[]],...Object.entries(groups)]){
  if(!Array.isArray(rows))throw Error('关注列表格式无效');
  for(const f of rows){
   const site=bucket??f?.site??'ph';
   const record=restoredFollow(site,f);
   if(record)people[site].push(record);
   else held.push({scope:'following:'+site,reason:'invalid',record:f});
  }
 }
 // Old builds quarantined every XV follow, including valid same-site records.
 for(const entry of data.held||[]){
  const recovered=entry?.scope==='following:xv'&&entry.reason==='invalid'&&restoredFollow('xv',entry.record);
  if(recovered)people.xv.push(recovered);else held.push(entry);
 }
 const followingBySite=followBuckets();
 mergePeople(followingBySite,people);
 const folders=(data.folders||[]).map(f=>{
  if(typeof f?.name!=='string'||!f.name.trim())throw Error('收藏夹格式无效');
  const items=unpack(f.items,held,'folder:'+f.name);
  let cover;
  if(f.cover)try{cover=items.find(i=>i.uid===storedIdentity(f.cover).uid)?.page}catch{}
  return {name:f.name,cover,items};
 });
 if(sites.ids.includes('eporner')||sites.ids.includes('xv')||sites.ids.includes('jable')||sites.ids.includes('missav')){
  // Restore disabled videos in their original queue order after a desktop sync.
  for(let i=0;i<held.length;i++){
   const e=held[i];
   if(e?.reason!=='disabled')continue;
   const items=unpack([e.record]);
   if(!['eporner','xv','jable','missav'].includes(items[0]?.site))continue;
   if(e.scope==='recent'||e.scope==='queue')data={...data,[e.scope]:[...(data[e.scope]||[]),e.record]};
   else{
    const folder=folders.find(f=>'folder:'+f.name===e.scope);
    if(!folder)continue;
    folder.items=mergeVideos(folder.items,items);
   }
   held.splice(i--,1);
  }
 }
 const recent=unpack(data.recent,held,'recent'),queue=unpack(data.queue,held,'queue');
 return {...data,folders,followingBySite,recent,queue,held:mergeHeld(held),
  searches:(data.searches||[]).filter(x=>typeof x==='string')};
}
