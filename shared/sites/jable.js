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
    if(Array.isArray(row.tags)&&row.tags.length)raw.tags=row.tags.slice(0,24);
    if(Array.isArray(row.categories)&&row.categories.length)raw.categories=row.categories.slice(0,12);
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
 function parse(html,kind,page,trace){
  if(typeof html!=='string'||!html.trim())throw Error('Jable 返回空页面');
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const clean=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim():'';
  const titleText=clean(root.querySelector('title')?.textContent);
  const gate=root.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*="challenges.cloudflare.com"]')||
   /^(?:just a moment|attention required|access denied|请稍候)/i.test(titleText);
  if(gate)throw Error('Jable 触发 Cloudflare 验证，请检查网络节点或稍后重试');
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
  const cards=root.querySelectorAll('.video-img-box,.col-6.col-sm-4,.col-6.col-md-4,.col-lg-3');
  for(const card of cards){
   const linkEl=card.querySelector('a[href*="/videos/"]');
   if(!linkEl)continue;
   let ref;
   try{ref=jableIdentity(new URL(linkEl.getAttribute('href'),base).href)}catch{continue}
   if(seen.has(ref.siteId))continue;
   seen.add(ref.siteId);
   const img=card.querySelector('img');
   const thumb=jableCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||img?.getAttribute('data-original')||'');
   const title=clean(card.querySelector('.title a,.title,h6 a,h6')?.textContent||linkEl.getAttribute('title')||img?.getAttribute('alt')||'')||('Jable · '+ref.siteId);
   const duration=clean(card.querySelector('.label,.duration,.video-duration')?.textContent||'');
   const sub=clean(card.querySelector('.sub-title')?.textContent||'');
   const views=parseViews(sub);
   videos.push({...ref,title,url:ref.page,thumb:thumb||'',duration,views});
  }
  if(!videos.length){
   for(const a of root.querySelectorAll('a[href*="/videos/"]')){
    let ref;
    try{ref=jableIdentity(new URL(a.getAttribute('href'),base).href)}catch{continue}
    if(seen.has(ref.siteId))continue;
    seen.add(ref.siteId);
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
 async function list(a,signal,trace=[]){
  const kind=a.kind==='categories'?'categories':a.kind==='categories[]'?'category':a.q||a.kind==='tags[]'?'search':a.sort==='newest'?'newest':a.sort==='featured'?'hot':'home';
  const page=a.page||1;
  if(!sites.allowed(id)||signal?.aborted)throw Error('Jable 已停用或请求已取消');
  const params=new URLSearchParams({site:id,kind,page,value:a.value||a.q||''});
  const data=await platform.feed(params,signal);
  if(!sites.allowed(id)||signal?.aborted)throw new DOMException('已取消','AbortError');
  if(data.trace)trace.push(data.trace);
  if(data.error){
   trace.push('Jable '+kind+' '+data.error);
   throw Object.assign(Error(data.error),{retryAfter:data.retryAfter});
  }
  if(data.site!==id)throw Error('Jable 响应来源不一致');
  trace.push('Jable '+kind+' HTML '+(data.html?.length||0)+' 字符');
  return parse(data.html,kind,page,trace);
 }
 return Object.freeze({id,base,displayName:'Jable',shortName:'JB',hotTags:[],
  capabilities:{directEmbed:false,webBrowse:false,search:true,categories:true,embed:false,nativePlayback:true,download:false,profiles:false,verticalFeed:true,personalized:true,localRanking:true},
  route,normalize,coverSources,searchUrl,videoKey:text=>route(text).siteId,
  getHome:list,search:list,getCategories:signal=>list({kind:'categories'},signal),
  categorySlug:label=>categoryRoutes.get(label.toLowerCase()),
  names:(raw,k)=>k==='categories[]'&&Array.isArray(raw.categories)?raw.categories:k==='tags[]'&&Array.isArray(raw.tags)?raw.tags:[],
  owner:()=>null,matchesPublisher:()=>false,performers:()=>[],matchesPerformer:()=>false,
  clearCache:()=>{},profileRef:()=>null,previewVideoUrl:()=>''
 });
}
