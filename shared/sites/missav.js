// Parse MissAV HTML listings inside an inert template. No remote markup enters the DOM.
function createMissavSite(){
 const id='missav',base='https://missav.ws/';
 const categoryRoutes=new Map();
 function indexCategories(categories){
  categoryRoutes.clear();
  for(const [slug,label] of categories){
   const key=label.toLowerCase();
   categoryRoutes.set(key,categoryRoutes.has(key)?null:slug);
  }
 }
 const searchUrl=q=>q?base+'cn/search/'+encodeURIComponent(q):base+'cn/new';
 function route(text){
  const s=String(text||'').trim();
  if(!s)throw Error('请输入关键词或链接');
  if(!/^(?:[a-z][\w+.-]*:|\/\/|www\.)/i.test(s))return {search:searchUrl(s)};
  const ref=missavIdentity(s);
  return {...ref,url:''};
 }
 function coverSources(v){
  const urls=[];
  for(const value of [v.thumb,...(Array.isArray(v.altThumbs)?v.altThumbs.slice(0,4):[])]){
   const url=missavCoverUrl(value);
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
    const title=String(row.title||'').trim().slice(0,300)||'MissAV · '+ref.siteId;
    const covers=coverSources(row),thumb=covers.urls[0]||'';
    const duration=String(row.duration||'').slice(0,30);
    const raw={...ref,title,url:ref.page,thumb,duration};
    if(Array.isArray(row.tags)&&row.tags.length)raw.tags=row.tags.slice(0,24);
    if(Array.isArray(row.categories)&&row.categories.length)raw.categories=row.categories.slice(0,12);
    items.push({...raw,raw,covers});
   }catch{}
  }
  return items;
 }
 function parse(html,kind,page,trace,host){
  if(typeof html!=='string'||!html.trim())throw Error('MissAV 返回空页面');
  const origin=host?'https://'+host+'/':base;
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const clean=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim():'';
  const titleText=clean(root.querySelector('title')?.textContent);
  const gate=root.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*="challenges.cloudflare.com"]')||
   /^(?:just a moment|attention required|access denied|请稍候)/i.test(titleText);
  if(gate)throw Error('MissAV 触发 Cloudflare 验证，请检查网络节点或稍后重试');
  const categories=new Map();
  for(const a of root.querySelectorAll('a[href*="/genres/"]')){
   const href=a.getAttribute('href')||'';
   let u;
   try{u=new URL(href,origin)}catch{continue}
   const m=u.pathname.match(/\/genres\/([^/?#]{1,80})\/?$/i);
   if(!m)continue;
   const slug=decodeURIComponent(m[1]);
   const label=clean(a.textContent).replace(/\d[\d,]*\s*$/,'').trim();
   if(slug&&!categories.has(slug))categories.set(slug,(label||slug).slice(0,70));
  }
  if(categories.size)indexCategories(categories);
  if(kind==='categories'){
   if(!categories.size)throw Error('MissAV 未识别到分类列表，请检查网络状态');
   return {site:id,categories:[...categories.keys()],labels:Object.fromEntries(categories)};
  }
  const seen=new Set(),videos=[];
  const thumbs=root.querySelectorAll('.thumbnail');
  const cards=thumbs.length?thumbs:root.querySelectorAll('.grid > div,.aspect-w-16');
  const extractFromCard=card=>{
   const links=[...card.querySelectorAll('a[href]')];
   let ref=null,titleEl=null;
   for(const a of links){
    const href=a.getAttribute('href')||'';
    if(!href||href.startsWith('#')||href.startsWith('javascript:'))continue;
    let abs;
    try{abs=new URL(href,origin).href}catch{continue}
    try{
     const parsed=missavIdentity(abs);
     if(!ref)ref=parsed;
     else if(parsed.siteId!==ref.siteId)continue;
     if(!titleEl&&clean(a.textContent).length>=3)titleEl=a;
    }catch{}
   }
   if(!ref||seen.has(ref.siteId))return;
   seen.add(ref.siteId);
   const img=card.querySelector('img');
   const thumb=missavCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||img?.getAttribute('data-original')||'');
   const title=clean(titleEl?.textContent||img?.getAttribute('alt')||card.querySelector('a[alt]')?.getAttribute('alt')||'')||('MissAV · '+ref.siteId);
   const duration=clean(card.querySelector('span.absolute.bottom-1.right-1,.duration,[class*="bottom-1"][class*="right-1"]')?.textContent||'');
   videos.push({...ref,title,url:ref.page,thumb:thumb||'',duration});
  };
  for(const card of cards)extractFromCard(card);
  if(!videos.length){
   for(const a of root.querySelectorAll('a[href]')){
    const href=a.getAttribute('href')||'';
    if(!href||href.startsWith('#'))continue;
    let ref;
    try{ref=missavIdentity(new URL(href,origin).href)}catch{continue}
    if(seen.has(ref.siteId))continue;
    const img=a.querySelector('img');
    if(!img&&clean(a.textContent).length<4)continue;
    seen.add(ref.siteId);
    const thumb=missavCoverUrl(img?.getAttribute('data-src')||img?.getAttribute('src')||'');
    const title=clean(a.textContent||img?.getAttribute('alt')||'')||('MissAV · '+ref.siteId);
    videos.push({...ref,title,url:ref.page,thumb:thumb||'',duration:''});
   }
  }
  trace.push('MissAV 解析 '+videos.length+' 条 · 分类 '+categories.size+(host?' · '+host:''));
  if(!videos.length){
   const empty=/没有找到|找不到|no videos|0 个结果|no results/i.test(root.textContent||'');
   if(!empty)throw Error('MissAV 未识别到视频列表，可能触发访问限制');
  }
  const hasMore=!!videos.length&&!!(root.querySelector('a[rel="next"],nav[role="navigation"] a[href*="page="]')&&
   [...root.querySelectorAll('a[rel="next"],nav a[href*="page="],.pagination a')].some(a=>a.getAttribute('rel')==='next'||Number(clean(a.textContent))>page||/下一|next|›|»/i.test(a.textContent)));
  return {site:id,videos,hasMore,categoryKeywords:[...categories.values()]};
 }
 async function list(a,signal,trace=[]){
  const kind=a.kind==='categories'?'categories':a.kind==='categories[]'?'category':a.q||a.kind==='tags[]'?'search':a.sort==='newest'?'newest':a.sort==='featured'?'hot':'home';
  const page=a.page||1;
  if(!sites.allowed(id)||signal?.aborted)throw Error('MissAV 已停用或请求已取消');
  const params=new URLSearchParams({site:id,kind,page,value:a.value||a.q||''});
  const data=await platform.feed(params,signal);
  if(!sites.allowed(id)||signal?.aborted)throw new DOMException('已取消','AbortError');
  if(data.trace)trace.push(data.trace);
  if(data.error){
   trace.push('MissAV '+kind+' '+data.error);
   throw Object.assign(Error(data.error),{retryAfter:data.retryAfter});
  }
  if(data.site!==id)throw Error('MissAV 响应来源不一致');
  trace.push('MissAV '+kind+' HTML '+(data.html?.length||0)+' 字符');
  return parse(data.html,kind,page,trace,data.host);
 }
 return Object.freeze({id,base,displayName:'MissAV',shortName:'MA',hotTags:[],
  capabilities:{directEmbed:false,webBrowse:false,search:true,categories:true,embed:false,nativePlayback:true,download:false,profiles:false,verticalFeed:true,personalized:true,localRanking:true},
  route,normalize,coverSources,searchUrl,videoKey:text=>route(text).siteId,
  getHome:list,search:list,getCategories:signal=>list({kind:'categories'},signal),
  categorySlug:label=>categoryRoutes.get(label.toLowerCase()),
  names:(raw,k)=>k==='categories[]'&&Array.isArray(raw.categories)?raw.categories:k==='tags[]'&&Array.isArray(raw.tags)?raw.tags:[],
  owner:()=>null,matchesPublisher:()=>false,performers:()=>[],matchesPerformer:()=>false,
  clearCache:()=>{},profileRef:()=>null,previewVideoUrl:()=>''
 });
}
