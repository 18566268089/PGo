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
 function owner(raw){
  if(!raw?.author||raw.author.site!==id)return null;
  const f=normalizeSiteFollow(raw.author);
  return f?.role==='channel'?f:null;
 }
 function matchesPublisher(item,follow){
  const a=owner(item?.raw||item),t=normalizeSiteFollow(follow);
  return !!a&&!!t&&matchesSiteFollow(a,t);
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
    const title=String(row.title||'').trim().slice(0,300)||ref.siteId.toUpperCase();
    const covers=coverSources(row),thumb=covers.urls[0]||'';
    const duration=String(row.duration||'').slice(0,30);
    const views=Number.isFinite(row.views)?row.views:undefined;
    const raw={...ref,title,url:ref.page,thumb,duration,views};
    const cached=typeof window!=='undefined'?window.pgoJavMetaCache?.get?.(ref.uid):null;
    const pubDate=row.publish_date||cached?.d;
    if(typeof pubDate==='string'&&/^\d{4}-\d{2}-\d{2}/.test(pubDate))raw.publish_date=pubDate.slice(0,10);
    if(typeof row.quality==='string'&&row.quality)raw.quality=row.quality.slice(0,24);
    if(typeof row.maVerifiedVersion==='string'&&row.maVerifiedVersion)raw.maVerifiedVersion=row.maVerifiedVersion;
    const rowTags=Array.isArray(row.tags)&&row.tags.length?row.tags:cached?.t;
    if(Array.isArray(rowTags)&&rowTags.length)raw.tags=rowTags.slice(0,24);
    if(Array.isArray(row.categories)&&row.categories.length)raw.categories=row.categories.slice(0,12);
    const maker=owner(row);
    if(maker)raw.author=maker;
    const cast=performers(row.performers?.length?row:{performers:cached?.p});
    if(cast.length)raw.performers=cast;
    items.push({...raw,raw,covers});
   }catch{}
  }
  return items;
 }
 function pickImgUrl(img,origin){
  if(!img)return '';
  const candidates=[
   img.getAttribute('data-src'),
   img.getAttribute('data-original'),
   img.getAttribute('data-lazy-src'),
   img.getAttribute('data-bg'),
   (img.getAttribute('data-srcset')||img.getAttribute('srcset')||'').split(',')[0]?.trim().split(/\s+/)[0],
   img.getAttribute('src')
  ];
  for(const raw of candidates){
   if(!raw)continue;
   const s=raw.trim();
   if(!s||/^data:/i.test(s)||/\/(?:assets|images)\/(?:logo|icon|loading|placeholder|blank)/i.test(s))continue;
   try{
    const abs=new URL(s,origin).href;
    const ok=missavCoverUrl(abs);
    if(ok)return ok;
   }catch{}
  }
  return '';
 }
 function parseViews(text){
  if(!text)return undefined;
  const m=String(text).replace(/,/g,'').match(/(\d+(?:\.\d+)?)\s*([kKmMwW万])?\s*(?:次观看|次播放|觀看|views?)/i);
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
  if(typeof html!=='string'||!html.trim())throw Error('MissAV 返回空页面');
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const titleText=clean(root.querySelector('title')?.textContent);
  const gate=root.querySelector('#challenge-form,#cf-challenge-running,.cf-browser-verification,iframe[src*="challenges.cloudflare.com"]')||
   /^(?:just a moment|attention required|access denied|请稍候)/i.test(titleText);
  if(gate)throw Error('MissAV 触发 Cloudflare 验证，请检查网络节点或稍后重试');
  return root;
 }
 function parse(html,kind,page,trace,host){
  const origin=host?'https://'+host+'/':base;
  const root=parseTemplate(html);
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
  const durationRx=/^\d{1,2}:\d{2}(?::\d{2})?$/;
  const badgeRx=/^(?:HD|4K|VR|中文字幕|中文|無碼|无码|無碼流出|无码流出|無修正|无修正|獨家|独家|馬賽克破壞|马赛克破坏|英文字幕|SUB|UNCENSORED|LEAK|破解)$/i;
  const isUsefulTitle=s=>!!s&&s.length>=3&&!durationRx.test(s)&&!badgeRx.test(s);
  const entries=new Map();
  const findCard=el=>{
   let cur=el;
   for(let i=0;i<5&&cur?.parentElement;i++){
    cur=cur.parentElement;
    if(cur.matches?.('.thumbnail,.group,[class*="thumbnail"]'))return cur;
    if(cur.parentElement?.classList?.contains?.('grid'))return cur;
   }
   return el.parentElement||el;
  };
  for(const a of root.querySelectorAll('a[href]')){
   if(a.closest('header,nav,footer,aside,[role="navigation"],[role="banner"],[role="contentinfo"]'))continue;
   const href=a.getAttribute('href')||'';
   if(!href||href.startsWith('#')||href.startsWith('javascript:'))continue;
   let abs;
   try{abs=new URL(href,origin).href}catch{continue}
   let ref;
   try{ref=missavIdentity(abs)}catch{continue}
   let row=entries.get(ref.siteId);
   if(!row){
    row={...ref,title:'',thumb:'',altThumbs:[],hasRealThumb:false,duration:'',views:undefined,publish_date:'',quality:'',tags:new Set(),cards:new Set()};
    entries.set(ref.siteId,row);
   }
   const card=findCard(a);
   if(card)row.cards.add(card);
   const img=a.querySelector('img')||card?.querySelector('img');
   if(img){
    const cover=pickImgUrl(img,origin);
    if(cover){
     if(!row.thumb){row.thumb=cover;row.hasRealThumb=true}
     else if(row.thumb!==cover&&!row.altThumbs.includes(cover))row.altThumbs.push(cover);
    }
   }
   const candidates=[
    clean(a.getAttribute('title')),
    clean(a.getAttribute('alt')),
    clean(img?.getAttribute('alt')),
    clean(img?.getAttribute('title')),
    clean(a.textContent)
   ];
   for(const cand of candidates){
    if(durationRx.test(cand)){if(!row.duration)row.duration=cand;continue}
    if(badgeRx.test(cand)){row.tags.add(cand);if(/^(?:4K|HD)$/i.test(cand))row.quality=cand.toUpperCase();continue}
    if(isUsefulTitle(cand)&&cand.length>row.title.length)row.title=cand;
   }
  }
  const byCode=new Map();
  const wantVer=typeof advFilter!=='undefined'?(advFilter.version||''):'';
  const wantCast=typeof advFilter!=='undefined'?(advFilter.cast||''):'';
  const dedicatedVer=!wantCast&&['home','newest','hot','filter'].includes(kind)&&wantVer?wantVer:'';
  const variantRank=sid=>{
   if(wantVer==='uncensored-leak')return /-uncensored(?:-leak)?$/i.test(sid)?4:/-chinese-subtitle$/i.test(sid)?2:/-english-subtitle$/i.test(sid)?0:1;
   return /-chinese-subtitle$/i.test(sid)?3:/-uncensored(?:-leak)?$/i.test(sid)?2:/-english-subtitle$/i.test(sid)?0:1;
  };
  let withThumb=0,withTitle=0;
  for(const row of entries.values()){
   for(const card of row.cards){
    if(!row.thumb){
     for(const img of card.querySelectorAll('img')){
      const cover=pickImgUrl(img,origin);
      if(cover){row.thumb=cover;row.hasRealThumb=true;break}
     }
    }
    if(!row.duration){
     for(const el of card.querySelectorAll('span,a,div')){
      if(el.children.length)continue;
      const t=clean(el.textContent);
      if(durationRx.test(t)){row.duration=t;break}
     }
    }
    const cardText=clean(card.textContent);
    if(!row.publish_date){
     const dm=cardText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
     if(dm)row.publish_date=dm[1];
    }
    if(!Number.isFinite(row.views)){
     const v=parseViews(cardText);
     if(Number.isFinite(v))row.views=v;
    }
    for(const el of card.querySelectorAll('span,a,div')){
     if(el.querySelector('img'))continue;
     if(el.tagName!=='A'&&el.querySelector('a'))continue;
     const href=el.tagName==='A'?(el.getAttribute('href')||''):'';
     if(/\/uncensored-leak(?:[/?#]|$)/i.test(href))row.tags.add('无码流出');
     if(/\/chinese-subtitle(?:[/?#]|$)/i.test(href))row.tags.add('中文字幕');
     const t=clean(el.textContent);
     if(t&&t.length<=16&&badgeRx.test(t)){row.tags.add(t);if(/^(?:4K|HD)$/i.test(t))row.quality=t.toUpperCase()}
    }
   }
   if(!row.hasRealThumb&&!row.duration)continue;
   const code=row.siteId.replace(/-(?:chinese-subtitle|uncensored-leak|english-subtitle|uncensored|sub|cn|en)$/i,'');
   for(const fallback of ['https://fourhoi.com/'+row.siteId+'/cover-t.jpg','https://fivetiu.com/'+row.siteId+'/cover-t.jpg',
    code!==row.siteId?'https://fourhoi.com/'+code+'/cover-t.jpg':''].filter(Boolean)){
    if(!row.thumb)row.thumb=fallback;
    else if(row.thumb!==fallback&&!row.altThumbs.includes(fallback))row.altThumbs.push(fallback);
   }
   if(row.thumb)withThumb++;
   if(row.title)withTitle++;
   const finalTitle=row.title||code.toUpperCase();
   const tags=[...row.tags].slice(0,12);
   const candidate={
    site:row.site,siteId:row.siteId,uid:row.uid,page:row.page,url:row.page,
    title:finalTitle,thumb:row.thumb,altThumbs:row.altThumbs.slice(0,3),
    duration:row.duration,views:row.views,
    publish_date:row.publish_date||undefined,
    quality:row.quality||undefined,
    tags:tags.length?tags:undefined,
    maVerifiedVersion:dedicatedVer||undefined
   };
   const prev=byCode.get(code);
   if(!prev){byCode.set(code,candidate);continue}
   const scoreOf=v=>variantRank(v.siteId)*10+(v.duration?2:0)+(v.title.length>code.length+4?1:0);
   if(scoreOf(candidate)>scoreOf(prev))byCode.set(code,candidate);
  }
  const videos=[...byCode.values()];
  const sampleHost=videos.find(v=>v.thumb)?.thumb?(()=>{try{return new URL(videos.find(v=>v.thumb).thumb).hostname}catch{return ''}})():'';
  trace.push('MissAV 解析 '+videos.length+' 条 · 标题 '+withTitle+' · 封面 '+withThumb+(sampleHost?' ('+sampleHost+')':'')+' · 分类 '+categories.size+(host?' · '+host:''));
  if(!videos.length){
   const empty=/没有找到|找不到|no videos|0 个结果|no results/i.test(root.textContent||'');
   if(!empty)throw Error('MissAV 未识别到视频列表，可能触发访问限制');
  }
  const hasMore=!!videos.length&&!!(root.querySelector('a[rel="next"],nav[role="navigation"] a[href*="page="]')&&
   [...root.querySelectorAll('a[rel="next"],nav a[href*="page="],.pagination a')].some(a=>a.getAttribute('rel')==='next'||Number(clean(a.textContent))>page||/下一|next|›|»/i.test(a.textContent)));
  return {site:id,videos,hasMore,categoryKeywords:[...categories.values()]};
 }
 function parsePeople(html,role,page,host){
  const origin=host?'https://'+host+'/':base;
  const root=parseTemplate(html);
  const seg=role==='channel'?'/makers/':'/actresses/';
  const people=new Map();
  for(const a of root.querySelectorAll('a[href*="'+seg+'"]')){
   if(a.closest('header,nav,footer,aside,[role="navigation"],[role="banner"],[role="contentinfo"]'))continue;
   const href=a.getAttribute('href')||'';
   let abs;
   try{abs=new URL(href,origin).href}catch{continue}
   const baseCheck=normalizeSiteFollow({site:id,role,url:abs});
   if(!baseCheck)continue;
   const card=a.closest('li,.space-y-2,.group,div')||a.parentElement||a;
   const img=a.querySelector('img')||card.querySelector('img');
   const avatar=pickImgUrl(img,origin);
   const name=clean(card.querySelector('h4,h3,h5,.truncate')?.textContent||a.getAttribute('title')||img?.getAttribute('alt')||a.textContent).replace(/\d[\d,]*\s*(?:部影片|部|videos?).*$/i,'').trim();
   const f=normalizeSiteFollow({site:id,role,url:abs,value:name||baseCheck.value,avatar:avatar||undefined});
   if(!f)continue;
   const prev=people.get(f.profile);
   if(!prev||(!prev.avatar&&f.avatar)||(f.value.length>prev.value.length))people.set(f.profile,f);
  }
  const hasMore=!!people.size&&[...root.querySelectorAll('a[rel="next"],nav a[href*="page="],.pagination a')].some(a=>a.getAttribute('rel')==='next'||Number(clean(a.textContent))>page||/下一|next|›|»/i.test(a.textContent));
  return {items:[...people.values()],hasMore,source:'directory'};
 }
 function parseVideoMeta(html,host){
  const origin=host?'https://'+host+'/':base;
  const root=parseTemplate(html);
  const cast=new Map(),tags=new Set();
  let maker=null;
  const skipNav=el=>!!el.closest('header,nav,footer,aside,[role="navigation"],[role="banner"],[role="contentinfo"],.thumbnail,[class*="thumbnail"]');
  const mainScope=root.querySelector('main')||root;
  const pickLinkName=a=>{
   const img=a.querySelector('img');
   const list=[a.getAttribute('data-original-title'),a.getAttribute('title'),img?.getAttribute('title'),img?.getAttribute('alt'),a.textContent]
    .map(v=>clean(v).replace(/\d[\d,]*\s*(?:部影片|部|videos?).*$/i,'').trim()).filter(Boolean);
   return list.sort((x,y)=>y.length-x.length)[0]||'';
  };
  for(const a of mainScope.querySelectorAll('a[href*="/actresses/"]')){
   if(skipNav(a))continue;
   let abs;
   try{abs=new URL(a.getAttribute('href'),origin).href}catch{continue}
   const img=a.querySelector('img');
   const avatar=pickImgUrl(img,origin);
   const name=pickLinkName(a);
   const f=normalizeSiteFollow({site:id,role:'performer',url:abs,value:name||undefined,avatar:avatar||undefined});
   if(!f)continue;
   const prev=cast.get(f.profile);
   if(!prev||(!prev.avatar&&f.avatar)||(f.value.length>prev.value.length))cast.set(f.profile,f);
  }
  for(const a of mainScope.querySelectorAll('a[href*="/makers/"]')){
   if(skipNav(a))continue;
   let abs;
   try{abs=new URL(a.getAttribute('href'),origin).href}catch{continue}
   const name=pickLinkName(a);
   const f=normalizeSiteFollow({site:id,role:'channel',url:abs,value:name||undefined});
   if(f){maker=f;break}
  }
  for(const a of mainScope.querySelectorAll('a[href*="/genres/"],a[href*="/tags/"]')){
   if(skipNav(a))continue;
   const t=clean(a.textContent);
   if(t&&t.length<=40)tags.add(t);
  }
  const detailBlock=[...mainScope.querySelectorAll('[x-show*="video_details"],.space-y-2')].find(el=>!skipNav(el)&&/\b20\d{2}-\d{2}-\d{2}\b/.test(el.textContent||''))||mainScope;
  const dm=clean(detailBlock.textContent).match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  return {author:maker,performers:[...cast.values()],tags:[...tags].slice(0,16),publish_date:dm?dm[1]:''};
 }
 async function feedCall(kind,page,value,signal,trace=[]){
  if(!sites.allowed(id)||signal?.aborted)throw Error('MissAV 已停用或请求已取消');
  const params=new URLSearchParams({site:id,kind,page:page||1,value:value||''});
  if(!['detail','categories','actresses','makers'].includes(kind)&&typeof advFilter!=='undefined'){
   if(advFilter.cast==='individual'||advFilter.cast==='multiple')params.set('castFilter',advFilter.cast);
   if(advFilter.version==='chinese-subtitle'||advFilter.version==='uncensored-leak')params.set('versionFilter',advFilter.version);
  }
  const data=await platform.feed(params,signal);
  if(!sites.allowed(id)||signal?.aborted)throw new DOMException('已取消','AbortError');
  if(data.trace)trace.push(data.trace);
  if(data.error){
   trace.push('MissAV '+kind+' '+data.error);
   throw Object.assign(Error(data.error),{retryAfter:data.retryAfter});
  }
  if(data.site!==id)throw Error('MissAV 响应来源不一致');
  trace.push('MissAV '+kind+(data.path?' '+data.path:'')+' HTML '+(data.html?.length||0)+' 字符'+(data.cached?' (缓存)':''));
  return data;
 }
 async function list(a,signal,trace=[]){
  const kind=a.kind==='filter'?'filter':a.kind==='categories'?'categories':a.kind==='categories[]'?'category':a.q||a.kind==='tags[]'?'search':a.sort==='newest'?'newest':a.sort==='featured'?'hot':'home';
  const page=a.page||1;
  const data=await feedCall(kind,page,a.value||a.q||'',signal,trace);
  return parse(data.html,kind,page,trace,data.host);
 }
 async function publisherDirectory(role='all',page=1,signal,trace=[],query=''){
  if(role==='author')return {items:[],hasMore:false,source:'directory'};
  const targetRole=role==='channel'?'channel':'performer';
  const kind=targetRole==='channel'?'makers':'actresses';
  const data=await feedCall(kind,page,'',signal,trace);
  const parsed=parsePeople(data.html,targetRole,page,data.host);
  const term=clean(query).toLowerCase();
  const items=term?parsed.items.filter(f=>f.value.toLowerCase().includes(term)||f.profile.toLowerCase().includes(term)):parsed.items;
  return {items,hasMore:parsed.hasMore,source:'directory'};
 }
 async function publisherPage(person,page=1,signal,trace=[]){
  const f=normalizeSiteFollow({...person,site:id});
  if(!f)throw Error('MissAV 主页身份无效');
  const isMaker=f.role==='channel';
  const slug=f.profile.split('/').pop();
  const data=await feedCall(isMaker?'maker':'actress',page,slug,signal,trace);
  const parsed=parse(data.html,isMaker?'maker':'actress',page,trace,data.host);
  const items=normalize(parsed).map(item=>{
   const raw={...item.raw,...(isMaker?{author:f}:{performers:[f]})};
   return {...item,raw,...(isMaker?{author:f}:{performers:[f]})};
  });
  return {items,hasMore:parsed.hasMore&&page<999,source:'profile'};
 }
 async function searchPeople(q,signal){
  const res=await publisherDirectory('performer',1,signal,[],q);
  return res.items.map(f=>({ref:f,name:f.value,avatar:f.avatar||'',meta:'MissAV 女优'}));
 }
 async function getVideoMeta(siteId,signal){
  const data=await feedCall('detail',1,siteId,signal,[]);
  return parseVideoMeta(data.html,data.host);
 }
 return Object.freeze({id,base,displayName:'MissAV',shortName:'MA',hotTags:[],
  capabilities:{directEmbed:false,webBrowse:false,search:true,categories:true,embed:false,nativePlayback:true,download:true,profiles:false,verticalFeed:true,personalized:true,localRanking:true},
  route,normalize,coverSources,searchUrl,videoKey:text=>route(text).siteId,
  getHome:list,search:list,getCategories:signal=>list({kind:'categories'},signal),
  categorySlug:label=>categoryRoutes.get(label.toLowerCase()),
  names:(raw,k)=>k==='categories[]'&&Array.isArray(raw.categories)?raw.categories:k==='tags[]'&&Array.isArray(raw.tags)?raw.tags:[],
  owner,matchesPublisher,performers,matchesPerformer,publisherDirectory,publisherPage,searchPeople,getVideoMeta,
  clearCache:()=>{},profileRef:()=>null,previewVideoUrl:()=>''
 });
}
