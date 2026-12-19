// Listing routes and markup reference: github.com/rodrigogs/xvideos (src/videos.ts).
// Parse inside inert template content. No remote markup is inserted into the PGo document.
function createXvSite(){
 const id='xv',base='https://www.xvideos.com/';
 const searchUrl=q=>q?base+'?k='+encodeURIComponent(q):base;
 function route(text){
  const s=String(text||'').trim();
  if(!s)throw Error('请输入关键词或链接');
  if(!/^(?:[a-z][\w+.-]*:|\/\/|www\.)/i.test(s))return {search:searchUrl(s)};
  const ref=xvIdentity(s);
  return {...ref,url:base+'embedframe/'+ref.siteId};
 }
 function coverSources(v){
  const urls=[];
  for(const value of [v.thumb,...(Array.isArray(v.altThumbs)?v.altThumbs.slice(0,6):[])]){
   const url=xvCoverUrl(value);
   if(url&&!urls.includes(url))urls.push(url);
  }
  const frames=Array.isArray(v.thumbnailUrl)?v.thumbnailUrl.slice(0,15):[];
  const previews=[...new Set(frames.map(value=>xvCoverUrl(value)).filter(Boolean))];
  return {urls,hosts:[...new Set(urls.map(x=>new URL(x).hostname))],previews};
 }
 // Only accept an explicit publisher attached to this video. A follow's associated
 // videos (links) must never be copied back inside each saved video.
 function publisher(f){
  if(f?.site!==id||!['author','channel'].includes(f.role))return null;
  const {site,role,profile,url,value,personId}=f;
  const result=normalizeSiteFollow({site,role,profile,url,value,personId});
  return result?.role===role?result:null;
 }
 function owner(raw){
  if(!raw?.author)return null;
  try{
   return identifyVideo(raw).site===id?publisher(raw.author):null;
  }catch{return null}
 }
 function matchesPublisher(item,follow){
  const author=owner(item?.raw||item);
  if(!author)return false;
  if(item.raw){
   try{if(identifyVideo(item).uid!==identifyVideo(item.raw).uid)return false}
   catch{return false}
   if(item.author&&item.author!==item.raw.author){
    const other=publisher(item.author);
    if(!other||!matchesSiteFollow(other,author))return false;
   }
  }
  const target=publisher(follow);
  return !!target&&matchesSiteFollow(author,target);
 }
 function terms(value){
  const entries=Array.isArray(value)?value:typeof value==='string'?value.split(','):[];
  return [...new Set(entries.map(v=>typeof v==='string'?v.trim():'').filter(v=>v&&v.length<=80))].slice(0,32);
 }
 function mergeFields(row,data){
  for(const key of ['tags','categories']){
   const labels=terms(data[key]??(key==='tags'?data.keywords:data.category));
   if(labels.length)row[key]=terms([...(row[key]||[]),...labels]);
  }
  const date=data.publish_date||data.uploadDate||data.datePublished;
  if(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(date)&&Number.isFinite(Date.parse(date)))row.publish_date??=date;
  const quality=data.quality??data.max_quality;
  if((typeof quality==='string'||typeof quality==='number')&&quality)row.quality??=String(quality).slice(0,32);
  if(data.hd!=null||data.is_hd!=null)row.hd??=data.hd??data.is_hd;
 }
 function normalize(data){
  const items=[];
  for(const row of data.videos||[]){
   try{
    const ref=identifyVideo(row);
    if(ref.site!==id)continue;
    const title=String(row.title||'').trim().slice(0,300)||'XV · '+ref.siteId;
    const covers=coverSources(row),thumb=covers.urls[0]||'';
    const duration=String(row.duration||'').slice(0,30);
    const views=Number.isFinite(row.views)?row.views:undefined;
    const raw={...ref,title,url:ref.page,thumb,duration,views};
    mergeFields(raw,row);
    const author=publisher(row.author);
    if(author)raw.author=author;
    items.push({...raw,raw,covers});
   }catch{}
  }
  return items;
 }
 // Accept only a validated XV identity. Never use the remote href as a playback URL.
 function listingUrl(value,skip=()=>null){
  if(typeof value!=='string'||!value||value.length>4096)return skip('空或过长');
  // Normalize JSON-style escaping before validating the complete URL.
  value=value.trim().replace(/\\u002f|\\\//gi,'/').replace(/\\u0026|&amp;/gi,'&');
  if(value.includes('\\')||/[\x00-\x1f]/.test(value))return skip('异常字符');
  let u;
  try{u=new URL(value,base)}catch{return skip('URL 解析异常')}
  if(u.username||u.password||u.port||!['https:','http:'].includes(u.protocol))return skip('协议或端口');
  if(!/^(?:(?:www|m|[a-z]{2})\.)?xvideos2?\.com$/i.test(u.hostname))return skip('非本站域名');
  return u;
 }
 function fromId(value){
  if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(value))return null;
  return xvIdentity(base+'video.'+value);
 }
 function videoRef(value,skip=()=>null){
  const u=listingUrl(value,skip);
  if(!u)return null;
  // Only the route and identifier matter. Slugs may contain extra path segments.
  const parts=u.pathname.split('/').filter(Boolean);
  if(/^[a-z]{2}(?:-[a-z]{2})?$/i.test(parts[0]))parts.shift();
  // A site-local listing may prefix the canonical video segment.
  if(!/^(?:video|embedframe$)/i.test(parts[0])){
   const at=parts.findIndex(s=>/^video(?:[.]|%2e|\d+$)/i.test(s));
   if(at>0)parts.splice(0,at);
  }
  let token;
  try{token=decodeURIComponent(parts[0]||'')}catch{return skip('路径编码异常')}
  let key;
  if(/^video\./i.test(token))key=token.slice(6);
  else if(/^video\d{1,20}$/i.test(token))key=token.slice(5);
  else if(/^video-[a-z0-9]{6,80}$/i.test(token)&&/\d/.test(token))key=token.slice(6);
  else if(/^(video|embedframe)$/i.test(token)){
   try{key=decodeURIComponent(parts[1]||'')}catch{return skip('编号编码异常')}
  }else return skip(/^video-/i.test(token)?'短横线路径':/^video/i.test(token)?'其他 video 路径':'非视频路径');
  if(!key)return skip('缺少编号');
  if(key.length>80)return skip('编号过长');
  return fromId(key)||skip('编号格式不符');
 }
 function parse(html,kind,page,trace){
  if(typeof html!=='string'||!html.trim())throw Error('XV 返回空页面');
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const clean=s=>typeof s==='string'?s.replace(/\s+/g,' ').trim():'';
  const categories=new Map();
  for(const a of root.querySelectorAll('a[href*="/c/"]')){
   const slug=a.getAttribute('href').match(/^(?:(?:https?:)?\/\/(?:www\.)?xvideos2?\.com)?\/c\/([\w-]{1,80})\/?([?#].*)?$/)?.[1];
   if(slug)categories.set(slug,clean(a.textContent).slice(0,70)||slug);
  }
  const gate=root.querySelector('#challenge-form,#cf-challenge-running,form[action*="/age-verification"],form[action*="/captcha"]')||
   /^(?:age verification|verify your age|just a moment|access denied|验证码|年龄验证)/i.test(clean(root.querySelector('title')?.textContent));
  const cards=root.querySelectorAll('.thumb-block,[data-eid],[data-video],[id^="video-thumb-"]');
  const anchors=root.querySelectorAll('a[href*="/video"],a[href*="/embedframe/"],a[href*="/search-video/"]');
  trace.push('卡片 '+cards.length+' · 候选链接 '+anchors.length+' · 分类 '+categories.size+' · 脚本 '+root.querySelectorAll('script').length);
  if(gate)throw Error('XV 返回验证或访问限制页面，请在官网核对访问状态');
  if(kind==='categories'){
   if(!categories.size)throw Error('XV 页面未识别到分类链接，请检查官网访问状态');
   return {site:id,categories:[...categories.keys()],labels:Object.fromEntries(categories)};
  }

  const found=new Map(),cardRows=new Map();
  let direct=0,encoded=0,byCard=0,byJson=0;
  const rejected=new Map();
  function skip(reason){rejected.set(reason,(rejected.get(reason)||0)+1);return null}
  // A parent layout with an ad slot does not make every nested card an ad.
  const adSelector='.thumb-nat-exo-ad,.thumb-ad,.advertisement,[data-ad-slot],[data-ad-id]';
  const cardSelector='.thumb-block,[data-eid],[data-video],[id^="video-thumb-"],.video-card,article,li,.mozaique > div,.video-listing > div';
  function isAd(el,block){
   const marker=el.closest(adSelector);
   return marker&&(!block||block.contains(marker));
  }
  // Read only the byline of the same card. A single-segment channel path
  // shares the site's navigation namespace, so the URL alone is insufficient.
  const byline='.uploader,.publisher,.author,.channel,[rel~="author"],[itemprop="author"],[itemprop="publisher"]';
  const unrelated='nav,[role="navigation"],.nav,.menu,.pagination,.title,.tags,.tag,[rel~="tag"],.categories,.category,'+
   '.cast,.performer,.performers,.model,.models,.pornstar,.pornstars,.related,.related-videos,.recommended,.recommendations,.suggestions';
  function listedPublisher(href,name){
   if(typeof href!=='string')return null;
   let url=href.trim();
   if(url.startsWith('//'))url='https:'+url;
   else if(url.startsWith('/'))url=base+url.slice(1);
   // As for the video link, ignore language/redirect aliases. Validate the
   // original path before URL normalization can discard dot segments.
   url=url.replace(/^https:\/\/(?:(?:www|m|[a-z]{2})\.)?xvideos2?\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/(?=(?:profiles|channels)\/))?/i,base);
   const author=normalizeSiteFollow({site:id,url,value:clean(name)});
   return author?.author?author:null;
  }
  function rememberPublisher(row,author){
   if(row.author===null)return;
   if(row.author&&!matchesSiteFollow(row.author,author))row.author=null;
   else row.author||=author;
  }
  function readPublisher(block,row){
   const channel=block.getAttribute('data-is-channel');
   for(const a of block.querySelectorAll('a[href]')){
    if(a.closest(cardSelector)!==block||a.closest(unrelated)||isAd(a,block))continue;
    const inside=selector=>block.contains(a.closest(selector));
    const name=a.querySelector('.name');
    const named=!!name||inside('.name');
    const metadata=inside('.metadata,.video-metadata');
    const explicit=inside(byline)||a.querySelector(byline);
    const namedUnder=named&&inside('.thumb-under');
    if(!explicit&&!metadata&&!namedUnder)continue;
    const author=listedPublisher(a.getAttribute('href'),(name||a).textContent);
    if(!author)continue;
    if(!author.profile.includes('/')&&!explicit&&!(metadata&&(channel==='1'||namedUnder)))continue;
    if((channel==='1'&&author.role!=='channel')||(channel==='0'&&author.role==='channel')){
     // Keep the conflict across duplicate cards, even if a third card agrees.
     row.author=null;
     return;
    }
    rememberPublisher(row,author);
   }
  }
  function add(ref,block,link,data={}){
   if(!ref)return;
   const titleLink=block?.querySelector('.title a,a.title,.thumb-under p:not(.metadata) a,h2 a,h3 a')||link;
   const label=titleLink?.cloneNode(true);
   label?.querySelector('.duration')?.remove();
   const img=link?.querySelector('img')||block?.querySelector('img');
   const title=clean(titleLink?.getAttribute('title'))||clean(label?.textContent)||clean(img?.getAttribute('alt'))||clean(data.title)||clean(data.name);
   const src=img?.getAttribute('data-src');
   const template=src?.includes('/xv_THUMBNUM_t.jpg');
   // Prefer an explicit frame from the card over the first frame of a template.
   const candidates=[template?null:src,img?.getAttribute('data-sfwthumb'),img?.getAttribute('data-original'),
    img?.getAttribute('data-srcset')?.trim().split(/[\s,]/)[0],img?.getAttribute('src'),
    data.thumb||data.thumbnail||data.thumb_url||(Array.isArray(data.thumbnailUrl)?data.thumbnailUrl[0]:data.thumbnailUrl),
    template?src.replace('/xv_THUMBNUM_t.jpg','/xv_1_t.jpg'):null].filter(Boolean);
   const clock=block?.querySelector('.duration,.video-duration,time[datetime^="PT"],time:not([datetime])')?.cloneNode(true);
   clock?.querySelectorAll('.video-hd-mark,.quality,.video-quality').forEach(el=>el.remove());
   const duration=clean(clock?.textContent)||clean(clock?.getAttribute('datetime'))||clean(data.duration);
   const match=clean(block?.querySelector('.video-metadata,.metadata,.views')?.textContent).match(/([\d,.]+)\s*([KMB]?)\s*views?\b/i);
   const views=match?Math.round(Number(match[1].replace(/,/g,''))*({K:1e3,M:1e6,B:1e9}[match[2].toUpperCase()]||1)):undefined;
   const row=found.get(ref.uid)||{...ref,url:ref.page};
   if(Array.isArray(data.thumbnailUrl))row.thumbnailUrl=data.thumbnailUrl.slice(0,15);
   mergeFields(row,data);
   // Only use a credit attached to this video object, never a page-wide label.
   if(!block){
    for(const entry of [data.author,data.uploader]){
     if(!entry||typeof entry!=='object'||entry.site&&entry.site!==id||entry.role==='performer')continue;
     const author=listedPublisher(entry.url,entry.name);
     if(author&&(!entry.role||entry.role===author.role))rememberPublisher(row,author);
    }
   }
   // Poster and title often share one row. Multiple IDs make this block ambiguous.
   if(block){
    const previous=cardRows.get(block);
    cardRows.set(block,previous===undefined||previous===row?row:null);
   }
   row.title||=title;row.duration||=duration;row.views??=views;
   if(!row.thumb&&candidates.length){
    const {urls}=coverSources({thumb:candidates[0],altThumbs:candidates.slice(1)});
    row.thumb=urls[0];
    if(urls.length>1)row.altThumbs=urls.slice(1);
   }
   found.set(ref.uid,row);
  }
  // Cards can be links themselves, or have separate links for the title and poster.
  for(const a of anchors){
   const block=a.closest(cardSelector);
   if(isAd(a,block)){skip('广告节点');continue}
   const href=a.getAttribute('href');
   if(href.includes('/search-video/')){encoded++;continue}
   const ref=videoRef(href,skip);
   if(!ref)continue;
   direct++;
   if(!block&&!a.querySelector('img')&&!a.matches('.thumb-link,.title a,[title]')&&!a.closest('main,.mozaique,.video-listing')){skip('非卡片位置');continue}
   add(ref,block,a);
  }
  let eidCount=0,rawCount=0,numberCount=0;
  for(const block of cards){
   if(cardRows.has(block)||isAd(block,block))continue;
   const raw=block.getAttribute('data-video');
   const number=block.getAttribute('data-id');
   if(raw)rawCount++;
   if(number)numberCount++;
   let data={};
   if(raw&&raw.length<65536&&raw.trimStart().startsWith('{')){
    try{data=JSON.parse(raw)}catch{skip('卡片 JSON 异常')}
   }
   const link=block.querySelector('a[href*="/video"],a[href*="/search-video/"],a[href*="/embedframe/"]');
   const eid=block.getAttribute('data-eid')||data.eid||data.video_id||data.videoId;
   if(eid)eidCount++;
   if(link&&(!listingUrl(link.getAttribute('href'))||isAd(link,block)))continue;
   let ref=videoRef(data.url)||videoRef(data.video_url)||videoRef(block.getAttribute('data-video-url'));
   // If a local card link was unrecognized, still try its independent video identifier.
   if(!ref&&(link||block.matches('.thumb-block.video,[id^="video-thumb-"]')||data.title)){
    ref=fromId(eid)||videoRef(raw);
    if(!ref&&link&&block.matches('.thumb-block,[id^="video-thumb-"]')){
     const thumbId=block.id.match(/^video-thumb-([\w-]{1,80})$/)?.[1];
     const explicit=block.getAttribute('data-video-id');
     ref=fromId(explicit)||fromId(thumbId);
     if(!ref&&block.matches('.thumb-block.video')&&/^(?=[\w-]*\d)[\w-]{6,80}$/.test(raw||''))ref=fromId(raw);
     // Legacy numeric IDs need independent confirmation. Do not use ordinal/ad IDs.
     const numbered=block.id==='video_'+number||block.matches('.thumb-block.video')&&block.querySelector('.thumb img')&&block.querySelector('.title a');
     if(!ref&&numbered&&/^[1-9]\d{0,19}$/.test(number))ref=fromId(number);
    }
   }
   if(ref){add(ref,block,link,data);byCard++}
  }
  for(const [block,row] of cardRows){
   if(!row)continue;
   if(row.author!==null)readPublisher(block,row);
   // Never lift navigation labels or a neighbouring video's badges onto this card.
   const within=selector=>[...block.querySelectorAll(selector)].filter(el=>
    el.closest(cardSelector)===block&&!el.closest('nav,.related,.recommended,.suggestions')&&!isAd(el,block));
   const when=within('time[datetime],[itemprop="datePublished"],[itemprop="uploadDate"]')[0];
   mergeFields(row,{
    tags:within('a[rel~="tag"],.tags a,a.tag').map(el=>clean(el.textContent)),
    categories:within('a[href*="/c/"]').filter(el=>listingUrl(el.getAttribute('href'))?.pathname.startsWith('/c/')).map(el=>clean(el.textContent)),
    quality:block.getAttribute('data-quality')||clean(within('.video-hd-mark,.quality,.video-quality')[0]?.textContent),
    hd:block.getAttribute('data-hd'),
    publish_date:when?.getAttribute('datetime')||when?.getAttribute('content')||block.getAttribute('data-publish-date')
   });
  }
  // Read declarative JSON only. Do not evaluate scripts or import page nodes.
  if(!found.size){
   function visit(value,depth=0){
    if(!value||typeof value!=='object'||depth>7||found.size>=200)return;
    if(Array.isArray(value)){for(const item of value.slice(0,200))visit(item,depth+1);return}
    const ref=videoRef(value.url)||videoRef(value.embedUrl)||videoRef(value.video_url)||videoRef(value.item);
    if(ref){add(ref,null,null,value);byJson++}
    for(const key of ['@graph','itemListElement','item','mainEntity','videos','items','video','results'])visit(value[key],depth+1);
   }
   for(const s of root.querySelectorAll('script[type="application/ld+json"],script[type="application/json"]')){
    let value;
    try{value=JSON.parse(s.textContent)}catch{continue}
    visit(value);
   }
  }
  const videos=[...found.values()];
  trace.push('有效直链 '+direct+' · 搜索跳转 '+encoded+' · 卡片数据 '+byCard+' · JSON '+byJson+' · 去重后 '+videos.length);
  if(videos.length)trace.push('XV 封面地址 '+videos.filter(row=>row.thumb).length+'/'+videos.length);
  if(videos.length)trace.push('XV 发布者 '+videos.filter(row=>row.author).length+'/'+videos.length);
  if(rejected.size)trace.push('候选排除 '+[...rejected].map(([key,n])=>key+' '+n).join(' / '));
  if(!videos.length){
   trace.push('卡片字段 eid '+eidCount+' · video '+rawCount+' · id '+numberCount);
   // Only structural buckets. Never log IDs, titles, raw hosts, query values or HTML.
   const shapes=new Map();
   for(const a of anchors){
    const u=listingUrl(a.getAttribute('href'));
    if(!u)continue;
    const path=u.pathname.split('/').filter(Boolean);
    const index=path.findIndex(x=>/^video|^embedframe$/i.test(x));
    const segment=path[index]||'';
    const kind=/^video\./i.test(segment)?'点号':/^video\d/.test(segment)?'数字':/^video-/.test(segment)?'短横线':segment==='video'?'斜杠':segment==='embedframe'?'嵌入':'其他';
    const shape=kind+'位置'+(index+1)+'/'+path.length+'段'+(segment.includes('%')?'编码':'');
    shapes.set(shape,(shapes.get(shape)||0)+1);
   }
   if(shapes.size)trace.push('路径分布 '+[...shapes].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,v])=>k+'×'+v).join(' '));
   trace.push('标准链接自检 '+(videoRef(base+'video.demo123/test')?'通过':'失败'));
   const empty=root.querySelector('.no-results,.no-result,#no-results')||/no (?:videos|results) (?:were )?found/i.test(root.querySelector('main h1,.page-title,h2')?.textContent||'');
   if(!empty){
    if(kind==='home'&&page===1&&!anchors.length&&categories.size&&root.querySelector('.mozaique a[href*="/c/"],.thumb-cat a[href*="/c/"]')){
     return {site:id,videos,hasMore:false,categoryOnly:true};
    }
    throw Error(anchors.length||cards.length?'XV 发现候选节点，但未识别到有效视频编号':'XV 未识别到视频节点，请在官网核对页面内容');
   }
  }
  const links=[...root.querySelectorAll('.pagination a')];
  // The first numbered URL (/new/1) is labelled 2 in the site's pagination.
  const listedPage=kind==='fresh'?page+1:page;
  const hasMore=!!videos.length&&(!links.length||links.some(a=>Number(clean(a.textContent))>listedPage||a.matches('.next,[rel="next"]')||/next|›|»/i.test(a.textContent)));
  return {site:id,videos,hasMore,categoryKeywords:[...categories.values()]};
 }
 async function list(a,signal,trace=[]){
  const kind=a.kind==='categories'?'categories':a.kind==='categories[]'?'category':a.q||a.kind==='tags[]'?'search':a.sort==='newest'?'fresh':a.sort==='featured'?'best':'home';
  const page=a.page||1;
  if(!sites.allowed(id)||signal?.aborted)throw Error('XV 已停用或请求已取消');
  const data=await platform.feed(new URLSearchParams({site:id,kind,page,value:a.value||a.q||''}),signal);
  if(!sites.allowed(id)||signal?.aborted)throw new DOMException('已取消','AbortError');
  if(data.trace)trace.push(data.trace);
  if(data.error){trace.push('XV '+kind+' '+data.error);throw Error(data.error)}
  if(data.redirects)trace.push('XV 跳转 '+data.redirects+' 次 · '+data.host+(data.upgrades?' · HTTPS 升级 '+data.upgrades+' 次':''));
  if(data.site!==id)throw Error('XV 响应来源不一致');
  trace.push('XV '+kind+' HTML '+(data.html?.length||0)+' 字符');
  const usedLatest=data.usedLatest===true&&page===1&&(kind==='home'||kind==='categories');
  if(usedLatest)trace.push('XV 首页跳转循环，改读最新页');
  try{
   const result=parse(data.html,usedLatest&&kind==='home'?'fresh':kind,page,trace);
   if(result.categoryOnly){
    if(usedLatest)throw Error('最新页仅返回分类入口');
    trace.push('XV 首页只有分类入口，改读最新页');
    const latest=await list({page:1,sort:'newest'},signal,trace);
    return {...latest,usedLatest:true,categoryOnly:true};
   }
   if(usedLatest)result.usedLatest=true;
   return result;
  }catch(error){
   if(usedLatest)throw Error('XV 首页跳转循环 · 最新页 · '+error.message);
   throw error;
  }
 }
 return Object.freeze({id,base,displayName:'XVideos',shortName:'XV',hotTags:[],
  capabilities:{directEmbed:true,webBrowse:true,search:true,categories:true,embed:true,nativePlayback:false,download:false,profiles:false,verticalFeed:true,personalized:true,localRanking:true},
  route,normalize,coverSources,searchUrl,videoKey:text=>route(text).siteId,
  getHome:list,search:list,getCategories:signal=>list({kind:'categories'},signal),
  names:(raw,k)=>k==='categories[]'&&Array.isArray(raw.categories)?raw.categories:k==='tags[]'&&Array.isArray(raw.tags)?raw.tags:[],
  owner,matchesPublisher,profileRef:()=>null,previewVideoUrl:()=>''
 });
}
