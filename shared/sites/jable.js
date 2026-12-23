// Parse Jable.tv HTML listings inside an inert template. No remote markup enters the DOM.
function createJableSite(){
 const id='jable',base='https://jable.tv/';
 const categoryRoutes=new Map();
 function indexCategories(categories){
  categoryRoutes.clear();
  for(const [slug,label] of categories){
   const key=label.toLowerCase();
   categoryRoutes.set(key,categoryRoutes.has(key)?null:slug);
  }
 }
 const searchUrl=q=>q?base+'search/'+encodeURIComponent(q)+'/':base;
 function route(text){
  const s=String(text||'').trim();
  if(!s)throw Error('请输入关键词或链接');
  if(!/^(?:[a-z][\w+.-]*:|\/\/|www\.)/i.test(s))return {search:searchUrl(s)};
  const ref=jableIdentity(s);
  return {...ref,url:''};
 }
 function coverSources(v){
  const urls=[];
  for(const value of [v.thumb,...(Array.isArray(v.altThumbs)?v.altThumbs.slice(0,4):[])]){
   const url=jableCoverUrl(value);
   if(url&&!urls.includes(url))urls.push(url);
  }
  return {urls,hosts:[...new Set(urls.map(x=>new URL(x).hostname))],previews:[]};
 }
 function performers(raw){
  if(!Array.isArray(raw?.performers))return [];
  const rows=new Map();
  for(const entry of raw.performers.slice(0,32)){
   if(entry?.site!==id||entry.role!=='performer')continue;
   const f=normalizeSiteFollow(entry);
   if(f&&!rows.has(f.profile))rows.set(f.profile,f);
  }
  return [...rows.values()];
 }
 function matchesPerformer(item,person){
  if(person?.role!=='performer'||person.site!==id)return false;
  const target=normalizeSiteFollow(person);
  return !!target&&performers(item?.raw||item).some(f=>matchesSiteFollow(f,target));
 }
 function normalize(data){
  const items=[];
  for(const row of data.videos||[]){
   try{
    const ref=identifyVideo(row);
    if(ref.site!==id)continue;
    const title=String(row.title||'').trim().slice(0,300)||'Jable · '+ref.siteId;
    const covers=coverSources(row),thumb=covers.urls[0]||'';
    const duration=String(row.duration||'').slice(0,30);
    const views=Number.isFinite(row.views)?row.views:undefined;
    const raw={...ref,title,url:ref.page,thumb,duration,views};
    const cached=typeof window!=='undefined'?window.pgoJavMetaCache?.get?.(ref.uid):null;
    const pubDate=row.publish_date||cached?.d;
    if(typeof pubDate==='string'&&/^\d{4}-\d{2}-\d{2}/.test(pubDate))raw.publish_date=pubDate.slice(0,10);
    const rowTags=Array.isArray(row.tags)&&row.tags.length?row.tags:cached?.t;
    if(Array.isArray(rowTags)&&rowTags.length)raw.tags=rowTags.slice(0,24);
    if(Array.isArray(row.categories)&&row.categories.length)raw.categories=row.categories.slice(0,12);
    const cast=performers(row.performers?.length?row:{performers:cached?.p});
    if(cast.length)raw.performers=cast;
    items.push({...raw,raw,covers});
   }catch{}
  }
  return items;
 }
 function parseViews(text){
  if(!text)return undefined;
  const s=text.replace(/[\s,]/g,'');
  const m=s.match(/(\d+(?:\.\d+)?)([kKmMwW万])?/);
  if(!m)return undefined;
  let n=parseFloat(m[1]);
  const unit=(m[2]||'').toLowerCase();
  if(unit==='k')n*=1000;
  else if(unit==='w'||unit==='万')n*=10000;
  else if(unit==='m')n*=1000000;
  return Number.isFinite(n)?Math.round(n):undefined;
 }
 const clean=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim():'';
 function parseTemplate(html){
  if(typeof html!=='string'||!html.trim())throw Error('Jable 返回空页面');
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const titleText=clean(root.querySelector('title')?.textContent);
  const gate=root.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*="challenges.cloudflare.com"]')||
   /^(?:just a moment|attention required|access denied|请稍候)/i.test(titleText);
  if(gate)throw Error('Jable 触发 Cloudflare 验证，请检查网络节点或稍后重试');
  return root;
 }
 function parse(html,kind,page,trace){
  const root=parseTemplate(html);
  const categories=new Map();
  for(const a of root.querySelectorAll('a[href*="/categories/"]')){
   const href=a.getAttribute('href')||'';
   const m=href.match(/^(?:https?:\/\/(?:www\.)?jable\.tv)?\/categories\/([a-zA-Z0-9_-]{1,80})\/?(?:[?#].*)?$/i);
   if(!m)continue;
   const slug=m[1];
   const label=clean(a.querySelector('h4,h3,.title')?.textContent||a.textContent).replace(/\d+\s*部影片.*$/,'').trim();
   if(slug&&!categories.has(slug))categories.set(slug,(label||slug).slice(0,70));
  }
  if(categories.size)indexCategories(categories);
  if(kind==='categories'){
   if(!categories.size)throw Error('Jable 未识别到分类列表，请检查网络状态');
   return {site:id,categories:[...categories.keys()],labels:Object.fromEntries(categories)};
  }
  const seen=new Set(),videos=[];
  const baseOf=sid=>sid.replace(/(\d)-(?:c|u|ch|cn|uncensored|chinese-subtitle)$/i,'$1');
  const cards=root.querySelectorAll('.video-img-box,.col-6.col-sm-4,.col-6.col-md-4,.col-lg-3');
  for(const card of cards){
   const linkEl=card.querySelector('a[href*="/videos/"]');
   if(!linkEl)continue;
   let ref;
   try{ref=jableIdentity(new URL(linkEl.getAttribute('href'),base).href)}catch{continue}
   const dk=baseOf(ref.siteId);
   if(seen.has(dk))continue;
   seen.add(dk);
   const img=card.querySelector('img');
   const thumb=jableCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||img?.getAttribute('data-original')||'');
   const title=clean(card.querySelector('.title a,.title,h6 a,h6')?.textContent||linkEl.getAttribute('title')||img?.getAttribute('alt')||'')||('Jable · '+ref.siteId);
   const duration=clean(card.querySelector('.label,.duration,.video-duration')?.textContent||'');
   const subEl=card.querySelector('.sub-title');
   const firstNumText=subEl?([...subEl.childNodes].find(n=>n.nodeType===3&&/\d/.test(n.textContent))?.textContent||clean(subEl.textContent)):'';
   const views=parseViews(firstNumText);
   videos.push({...ref,title,url:ref.page,thumb:thumb||'',duration,views});
  }
  if(!videos.length){
   for(const a of root.querySelectorAll('a[href*="/videos/"]')){
    let ref;
    try{ref=jableIdentity(new URL(a.getAttribute('href'),base).href)}catch{continue}
    const dk=baseOf(ref.siteId);
    if(seen.has(dk))continue;
    seen.add(dk);
    const img=a.querySelector('img');
    const thumb=jableCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||'');
    const title=clean(a.getAttribute('title')||a.textContent||img?.getAttribute('alt')||'')||('Jable · '+ref.siteId);
    videos.push({...ref,title,url:ref.page,thumb:thumb||'',duration:''});
   }
  }
  trace.push('Jable 解析 '+videos.length+' 条 · 分类 '+categories.size);
  if(!videos.length){
   const empty=/没有找到|找不到|no videos|0 部影片/i.test(root.textContent||'');
   if(!empty)throw Error('Jable 未识别到视频列表，可能触发访问限制');
  }
  const hasMore=!!videos.length&&!!(root.querySelector('.pagination .page-item:not(.disabled) a[data-parameters],.pagination a.next,.pagination a[rel="next"]')||
   [...root.querySelectorAll('.pagination a')].some(a=>Number(clean(a.textContent))>page||/下一|next|›|»/i.test(a.textContent)));
  return {site:id,videos,hasMore,categoryKeywords:[...categories.values()]};
 }
 function pickModelName(a,card){
  const list=[];
  const push=v=>{
   const s=clean(v).replace(/\d+\s*部影片.*$/,'').trim();
   if(s&&!/^[0-9a-f]{16,}$/i.test(s))list.push(s);
  };
  for(const el of [a,...a.querySelectorAll('[data-original-title],[data-bs-title],[data-title],[title],img')]){
   push(el.getAttribute('data-original-title'));
   push(el.getAttribute('data-bs-title'));
   push(el.getAttribute('data-title'));
   push(el.getAttribute('title'));
   push(el.getAttribute('aria-label'));
   push(el.getAttribute('alt'));
  }
  if(card){
   for(const el of card.querySelectorAll('h6,h5,h4,.title'))push(el.textContent);
  }
  if(!list.length)push(a.textContent);
  else{
   const txt=clean(a.textContent).replace(/\d+\s*部影片.*$/,'').trim();
   if(txt.length>1)push(txt);
  }
  return list.sort((x,y)=>y.length-x.length)[0]||'';
 }
 function parseModels(html,page){
  const root=parseTemplate(html);
  const people=new Map();
  for(const a of root.querySelectorAll('a[href*="/models/"]')){
   if(a.closest('header,nav,footer'))continue;
   const href=a.getAttribute('href')||'';
   let abs;
   try{abs=new URL(href,base).href}catch{continue}
   const baseCheck=normalizeSiteFollow({site:id,role:'performer',url:abs});
   if(!baseCheck)continue;
   const card=a.closest('.horizontal-img-box,.col-6,.col-sm-4,.col-md-3,.model-item')||a.parentElement||a;
   const img=a.querySelector('img')||card.querySelector('img');
   const avatar=jableCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||img?.getAttribute('data-original')||'');
   const name=pickModelName(a,card);
   const f=normalizeSiteFollow({site:id,role:'performer',url:abs,value:name||baseCheck.value,avatar:avatar||undefined});
   if(!f)continue;
   const prev=people.get(f.profile);
   if(!prev||(!prev.avatar&&f.avatar)||(f.value.length>prev.value.length))people.set(f.profile,f);
  }
  const hasMore=!!people.size&&[...root.querySelectorAll('.pagination a')].some(a=>Number(clean(a.textContent))>page||/下一|next|›|»/i.test(a.textContent));
  return {items:[...people.values()],hasMore,source:'directory'};
 }
 function parseVideoMeta(html){
  const root=parseTemplate(html);
  const cast=new Map(),tags=new Set();
  const infoScope=root.querySelector('section.video-info,.video-info,main')||root;
  for(const a of infoScope.querySelectorAll('a[href*="/models/"]')){
   if(a.closest('header,nav,footer,.video-img-box'))continue;
   let abs;
   try{abs=new URL(a.getAttribute('href'),base).href}catch{continue}
   const img=a.querySelector('img');
   const avatar=jableCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||'');
   const name=pickModelName(a,null);
   const f=normalizeSiteFollow({site:id,role:'performer',url:abs,value:name||undefined,avatar:avatar||undefined});
   if(!f)continue;
   const prev=cast.get(f.profile);
   if(!prev||(!prev.avatar&&f.avatar)||(f.value.length>prev.value.length))cast.set(f.profile,f);
  }
  for(const a of infoScope.querySelectorAll('a[href*="/tags/"],a[href*="/categories/"]')){
   const t=clean(a.textContent);
   if(t&&t.length<=40)tags.add(t);
  }
  const text=clean(infoScope.textContent);
  const dm=text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  return {performers:[...cast.values()],tags:[...tags].slice(0,16),publish_date:dm?dm[1]:''};
 }
 async function feedCall(kind,page,value,signal,trace=[]){
  if(!sites.allowed(id)||signal?.aborted)throw Error('Jable 已停用或请求已取消');
  const params=new URLSearchParams({site:id,kind,page:page||1,value:value||''});
  const data=await platform.feed(params,signal);
  if(!sites.allowed(id)||signal?.aborted)throw new DOMException('已取消','AbortError');
  if(data.trace)trace.push(data.trace);
  if(data.error){
   trace.push('Jable '+kind+' '+data.error);
   throw Object.assign(Error(data.error),{retryAfter:data.retryAfter});
  }
  if(data.site!==id)throw Error('Jable 响应来源不一致');
  trace.push('Jable '+kind+' HTML '+(data.html?.length||0)+' 字符'+(data.cached?' (缓存)':''));
  return data;
 }
 async function list(a,signal,trace=[]){
  const kind=a.kind==='categories'?'categories':a.kind==='categories[]'?'category':a.q||a.kind==='tags[]'?'search':a.sort==='newest'?'newest':a.sort==='featured'?'hot':'home';
  const page=a.page||1;
  const data=await feedCall(kind,page,a.value||a.q||'',signal,trace);
  return parse(data.html,kind,page,trace);
 }
 async function publisherDirectory(role='all',page=1,signal,trace=[],query=''){
  if(role==='author'||role==='channel')return {items:[],hasMore:false,source:'directory'};
  const data=await feedCall('models',page,'',signal,trace);
  const parsed=parseModels(data.html,page);
  const term=clean(query).toLowerCase();
  const items=term?parsed.items.filter(f=>f.value.toLowerCase().includes(term)||f.profile.toLowerCase().includes(term)):parsed.items;
  return {items,hasMore:parsed.hasMore,source:'directory'};
 }
 async function publisherPage(person,page=1,signal,trace=[]){
  const f=normalizeSiteFollow({...person,site:id});
  if(!f)throw Error('Jable 女优主页无效');
  const slug=f.profile.split('/').pop();
  const data=await feedCall('model',page,slug,signal,trace);
  const parsed=parse(data.html,'model',page,trace);
  const items=normalize(parsed).map(item=>{
   const raw={...item.raw,performers:[f]};
   return {...item,raw,performers:[f]};
  });
  return {items,hasMore:parsed.hasMore&&page<999,source:'profile'};
 }
 async function searchPeople(q,signal){
  const res=await publisherDirectory('performer',1,signal,[],q);
  return res.items.map(f=>({ref:f,name:f.value,avatar:f.avatar||'',meta:'Jable 女优'}));
 }
 async function getVideoMeta(siteId,signal){
  const data=await feedCall('detail',1,siteId,signal,[]);
  return parseVideoMeta(data.html);
 }
 return Object.freeze({id,base,displayName:'Jable',shortName:'JB',hotTags:[],
  capabilities:{directEmbed:false,webBrowse:false,search:true,categories:true,embed:false,nativePlayback:true,download:true,profiles:false,verticalFeed:true,personalized:true,localRanking:true},
  route,normalize,coverSources,searchUrl,videoKey:text=>route(text).siteId,
  getHome:list,search:list,getCategories:signal=>list({kind:'categories'},signal),
  categorySlug:label=>categoryRoutes.get(label.toLowerCase()),
  names:(raw,k)=>k==='categories[]'&&Array.isArray(raw.categories)?raw.categories:k==='tags[]'&&Array.isArray(raw.tags)?raw.tags:[],
  owner:()=>null,matchesPublisher:()=>false,performers,matchesPerformer,publisherDirectory,publisherPage,searchPeople,getVideoMeta,
  clearCache:()=>{},profileRef:()=>null,previewVideoUrl:()=>''
 });
}
