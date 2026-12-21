function createPhProfiles({feed,route,normalize,videoRows,matchUrl,cardAuthor}){
 function profileRef(text){
  try{
   const u=new URL(text.replace(/^((?:[a-z0-9-]+\.)*pornhub\.com\/)/i,'https://$1'));
   if(!matchUrl(u))return null;
   const m=decodeURIComponent(u.pathname).match(/^\/(model|users|pornstar|channels)\/([\p{L}\p{N}_-]{1,150})(?:\/(videos(?:\/upload)?))?\/?$/u);
   if(!m)return null;
   return makeProfile(m[1],m[2],m[3]==='videos'?'videos':m[3]?'uploads':null);
  }catch{return null}
 }
 function makeProfile(type,slug,tab){
  const profile=type+'/'+slug;
  return {site:'ph',profile,author:true,value:slug.replace(/[-_]+/g,' '),label:({model:'作者',users:'用户',channels:'频道',pornstar:'出演者主页'})[type],
   url:'https://www.pornhub.com/'+profile,tab:tab||(['channels','pornstar'].includes(type)?'videos':'uploads')};
 }
 async function readWeeklyPage(page,signal,trace){
  const data=await feed(new URLSearchParams({kind:'weeklyPage',page}),signal);
  if(signal?.aborted)throw Error('请求已取消');
  if(!data.html){
   trace.push('公开周榜 → 未返回网页');
   return {videos:videoRows(data),simple:false};
  }
  const ref={tab:'weekly',url:'https://www.pornhub.com/video?o=mv&t=w&page='+page};
  const {items}=parseProfile(data.html,ref);
  trace.push('公开周榜 → '+items.length+' 条');
  return {videos:items.map(i=>i.raw),simple:false,weeklyPage:true};
 }
 function parseProfile(html,ref){
  // Parse only the detached template. Never attach remote nodes or execute remote scripts.
  const tpl=document.createElement('template');
  tpl.innerHTML=html;
  const root=tpl.content;
  const canonicalLink=root.querySelector('link[rel="canonical"]')?.getAttribute('href');
  const target=canonicalLink&&profileRef(new URL(canonicalLink,ref.url).href);
  const sameSlug=target&&ref.profile&&target.profile.split('/')[1]===ref.profile.split('/')[1]&&/^(model|pornstar)\//.test(target.profile)&&/^(model|pornstar)\//.test(ref.profile);
  if(target&&target.profile!==ref.profile&&!sameSlug)throw Error('主页地址不匹配，请粘贴官网实际链接。');
  const weekly=ref.tab==='weekly';
  const excluded=weekly?/recommend|related|suggest|sponsor|sidebar|recentlyViewed|advertisement/i:
   /recommend|related|suggest|playlist|popular|similar|featured|recentlyViewed|sponsor|favorite|watchLater|sidebar|trending|likedVideos|megaMenu|mainMenu|topMenu|adContainer|liveCam|watchedNow|beingWatched/i;
  function blocked(el){
   for(let p=el;p;p=p.parentElement){
    const tag=(p.tagName||'').toUpperCase();
    if(tag==='BODY'||tag==='HTML')break;
    if(tag==='HEADER'||tag==='NAV'||tag==='FOOTER'||tag==='ASIDE')return true;
    // 'uploadContainer' ends with 'adContainer'; it is a legitimate profile wrapper.
    const name=(p.id+' '+p.className).replace(/uploadContainer/ig,'upload');
    if(excluded.test(name))return true;
   }
   return false;
  }
  const videoSelector='a[href*="view_video.php"],[data-video-vkey],[data-viewkey],a[href*="/embed/"]';
  const lists=[...root.querySelectorAll('ul,ol,section,[data-video-list],div[id],div.videoList,div.video-list,div.videoGrid,div.videosList,div.profileVideos,div.videoUList,div.modelVideos,div.channelVideos,div.userVideos,div.uploadContainer,div.profileUploadContainer,div.videoUploadContainer')].filter(el=>{
   const name=el.id+' '+el.className;
   if(blocked(el)||!(/video|upload/i.test(name)||el.hasAttribute('data-video-list')||weekly&&/mostViewed|popular|trending/i.test(name)))return false;
   if(ref.tab==='overview'&&!/upload|profileVideos|videoUList|videosList|channelVideos|modelVideos|userVideos/i.test(name))return false;
   return el.querySelector(videoSelector);
  });
  const rows=new Map(),seen=new Set();
  const isPersonalModel=!weekly&&ref.profile&&/^(model|users)\//.test(ref.profile);
  const targetSlug=isPersonalModel?ref.profile.split('/')[1].toLowerCase():'';
  // Unknown list layout: accept only explicit links to the requested uploader.
  // Disable cardAuthor's implicit attribution from the uploads tab on this path.
  const unwrapped=!weekly&&!lists.length;
  const sources=unwrapped?[root]:lists;
  let total=null;
  for(const list of sources){
   const count=list.getAttribute?.('data-total');
   if(/^\d+$/.test(count))total=Math.max(total||0,Number(count));
   const batch=[];
   for(const a of list.querySelectorAll(videoSelector)){
    if(seen.has(a)||blocked(a))continue;
    seen.add(a);
    try{
     const key=a.getAttribute('data-video-vkey')||a.getAttribute('data-viewkey');
     const href=a.getAttribute('href');
     const url=href?route(new URL(href,ref.url).href).page:key&&/^[-\w]{4,100}$/.test(key)?route('https://www.pornhub.com/embed/'+key).page:null;
     if(!url)continue;
     const box=a.closest('li,[data-video-vkey],[data-viewkey],.videoBox')||a;
     const images=[...(box.querySelectorAll?.('img,source')||[])].filter(el=>!el.closest('.avatar,.usernameWrap,.userInfo,.userAvatar'));
     const img=images[0]||box.querySelector('img');
     const title=box.querySelector('.title a')?.textContent.trim()||a.getAttribute('title')||img?.getAttribute('alt')||a.textContent?.trim();
     const thumbs=[];
     for(const el of [...images,box,a]){
      for(const key of ['data-mediumthumb','data-thumb_url','data-thumb-url','data-src','data-thumb','data-original','data-lazy-src','data-poster','poster','data-image','src']){
       const value=el.getAttribute(key);
       if(value&&!/(?:placeholder|transparent|blank|spacer|default-avatar)\.(?:gif|png|jpg|webp)/i.test(value))thumbs.push(value);
      }
      for(const key of ['data-srcset','srcset']){
       const value=el.getAttribute(key);
       if(value)for(const part of value.split(/,\s+(?=https?:|\/)/))thumbs.push(part.trim().split(/\s+/)[0]);
      }
     }
     const mediabook=box.querySelector('[data-mediabook]')?.getAttribute('data-mediabook')||img?.getAttribute('data-mediabook')||a.getAttribute('data-mediabook')||'';
     const author=cardAuthor(box,unwrapped?{...ref,tab:'overview'}:ref);
     if(unwrapped&&(!author?.url||profileRef(author.url)?.profile!==ref.profile))continue;
     const when=box.querySelector('time[datetime]:not([datetime^="PT"]),[itemprop="uploadDate"],[itemprop="datePublished"]');
     const publish_date=when?.getAttribute?.('datetime')||when?.getAttribute?.('content')||box.getAttribute('data-publish-date');
     const quality=box.getAttribute('data-quality')||box.querySelector('.quality,.video-quality')?.textContent?.trim()||
      (box.querySelector('.isHD,.hd-mark,.video-hd-mark')?'HD':'');
     const clock=box.querySelector('.duration')||box.querySelector('time[datetime^="PT"]');
     const duration=clock?.getAttribute?.('datetime')||clock?.textContent?.trim()||box.getAttribute('data-duration');
     const entry={url,title,author,duration,quality,publish_date,mediabook,thumbs};
     if(isPersonalModel&&author){
      const aUrl=typeof author==='object'?author.url:'';
      const aRef=aUrl&&profileRef(aUrl);
      const aSlug=aRef?aRef.profile.split('/')[1].toLowerCase():'';
      if(aSlug&&aSlug!==targetSlug)continue;
     }
     batch.push(entry);
    }catch{}
   }
   for(const item of batch){
    const old=rows.get(item.url);
    rows.set(item.url,{url:item.url,title:old?.title||item.title,author:old?.author||item.author,duration:old?.duration||item.duration,
     quality:old?.quality||item.quality,publish_date:old?.publish_date||item.publish_date,
     mediabook:old?.mediabook||item.mediabook,thumbs:[...new Set([...(old?.thumbs||[]),...item.thumbs])]});
   }
  }
  if(!rows.size){
   if(weekly)throw Error('公开周榜没有可识别的视频，请检查官网访问状态。');
   if(root.querySelector('form[action*="captcha"],iframe[src*="captcha"],#challenge-form,form[action*="ageverification"],#age-verification-container'))
    throw Error('主页需要验证，请在官网核对访问状态。');
   const links=root.querySelectorAll(videoSelector).length;
   const type=target?'主页标记':canonicalLink?'其他页面':'无主页标记';
   const counts=type+' · 视频节点 '+links+' · 进入解析 '+seen.size;
   // A small document without a canonical profile or any video nodes isn't an empty tab.
   if(!canonicalLink&&!links&&html.length<4096&&/^\s*</.test(html)){
    const signals=[];
    if(root.querySelector('script'))signals.push('脚本');
    if(root.querySelector('meta[http-equiv="refresh" i]'))signals.push('跳转');
    if(root.querySelector('form'))signals.push('表单');
    throw Object.assign(Error('站点返回的页面不含作品列表。可打开官网主页，或稍后实时刷新。'),{
     code:'SHORT_PROFILE',counts:counts+' · 短页'+(signals.length?'（'+signals.join('、')+'）':'')
    });
   }
   const message=links?'未识别到可归属此作者的公开作品。':'未识别到公开作品，返回页面没有视频链接。';
   throw Object.assign(Error(message),{code:'NO_PROFILE_LIST',sections:lists.length,counts});
  }
  const marked=root.querySelector('[data-total-videos]')?.getAttribute('data-total-videos');
  if(/^\d+$/.test(marked))total=Math.max(total||0,Number(marked));
  if(!total){
   const counter=root.querySelector('.showingCounter,.showingInfo,.videosCounter')?.textContent||'';
   const cm=counter.match(/\bof\s+([\d,]+)/i)||counter.match(/共\s*([\d,]+)/);
   if(cm){const n=Number(cm[1].replace(/,/g,''));if(Number.isFinite(n)&&n>0)total=n}
  }
  const hasNextLink=!!root.querySelector('.page_next:not(.disabled) a,a.orangeButton[href*="page="],link[rel="next"],.pagination3 .page_next a');
  const items=normalize({videos:[...rows.values()]});
  const hasMore=hasNextLink||(total!=null?items.length<total:items.length>=20);
  const pickImg=el=>{
   if(!el)return '';
   for(const k of ['data-src','data-thumb_url','data-thumb-url','data-original','data-lazy-src','src','content']){
    const u=el.getAttribute?.(k);
    if(u&&/^https?:\/\//i.test(u)&&!/(?:placeholder|transparent|blank|spacer|default-avatar|no-avatar|no_avatar)\.(?:gif|png|jpg|webp)/i.test(u))return u;
   }
   const st=el.getAttribute?.('style')||'';
   const bm=st.match(/url\((['"]?)(https?:\/\/[^'")]+)\1\)/i);
   if(bm&&!/(?:placeholder|transparent|blank|spacer)/i.test(bm[2]))return bm[2];
   return '';
  };
  const avatarEl=root.querySelector('#getAvatar,.avatarPosition img,.profileUserAvatar img,.userAvatar img,.avatar img,.thumbImage img,img.avatar');
  const avatar=pickImg(avatarEl);
  const bannerEl=root.querySelector('#coverPictureDefault,.coverImage img,.profileCover img,.bannerImage img,.channelCover img,.coverWrapper img,.coverImage,.profileCover,.coverWrapper');
  let banner=pickImg(bannerEl);
  if(!banner){
   const og=pickImg(root.querySelector('meta[property="og:image"]'));
   if(og&&og!==avatar)banner=og;
  }
  return {items,total,hasMore,avatar,banner,sections:lists.length,alias:target?.tab==='videos'&&/\/videos\/?(?:\?|$)/.test(canonicalLink),resolvedProfile:sameSlug?target.profile:null};
 }
 async function getProfilePage(ref,n,signal,trace=[]){
  const personal=/^(model|users)\//.test(ref.profile);
  const tab=['uploads','videos','overview'].includes(ref.tab)?ref.tab:(personal?'uploads':'videos');
  const tabs=[tab];
  if(n===1&&tab!=='overview'){
   if(tab==='uploads')tabs.push('videos');
   else if(personal)tabs.push('uploads');
   tabs.push('overview');
  }
  for(const next of tabs){
   if(signal?.aborted)throw new DOMException('已取消','AbortError');
   try{
    const page=await readProfilePage({...ref,tab:next},n,signal,trace);
    if(next==='overview')return {...page,tab:'videos',overview:true,hasMore:false};
    return {...page,switched:next!==tab};
   }catch(e){
    if(e.code==='SHORT_PROFILE')trace.push(next+' · '+e.counts+' · 停止补查');
    if(e.code==='NO_PROFILE_LIST')trace.push(next+' 作品区 '+e.sections+' · '+e.counts);
    if(!['NO_PROFILE_LIST','PROFILE_404'].includes(e.code)||next===tabs[tabs.length-1])throw e;
   }
  }
 }
 async function readProfilePage(ref,n,signal,trace,retry=0){
  const params=new URLSearchParams({kind:'profile',value:ref.profile,tab:ref.tab,page:n,...(retry?{reconnect:'1'}:{})});
  const result=await feed(params,signal);
  if(result.error==='verification'){
   trace.push(ref.tab+' · 访问验证');
   throw Error('官网要求验证或限制访问，请在官网核对。');
  }
  if(result.error){
   const safe=/^(HTTP \d{3}|Timeout|NameResolutionFailure|network|busy|size)$/.test(result.error)?result.error:'请求失败';
   if((safe==='network'||safe==='Timeout')&&retry===0&&!signal?.aborted){
    trace.push(safe+' → 重连');
    return readProfilePage(ref,n,signal,trace,1);
   }
   trace.push(ref.tab+' '+safe);
   if(safe==='HTTP 404')throw Object.assign(Error('官网未找到此作品页，请核对主页链接。'),{code:'PROFILE_404'});
   throw Error('公开主页读取失败 · '+safe+'。可打开官网核对链接或改查出演作品。');
  }
  const html=result.html||'';
  const shape=/^\s*</.test(html)?'HTML':/^\s*[[{]/.test(html)?'JSON':html?'文本':'空';
  trace.push(ref.tab+' '+shape+' '+html.length+' 字符'+(result.redirected===true?' · 已重定向':''));
  if(result.redirected&&['uploads','videos','overview'].includes(result.finalTab)){
   const status=[301,302,303,307,308].includes(result.redirectStatus)?result.redirectStatus:'跳转';
   trace.push(status+' → '+result.finalTab+(result.sameProfile?' · 同一主页':' · 主页路径改变'));
  }
  if(!html||result.nonHtml===true)throw Error('主页没有返回可读取的网页，请检查网络和官网访问状态。');
  if(/<title[^>]*>[^<]*(just a moment|access denied|verify your age|age verification|captcha|验证年龄|访问受限)/i.test(html))
   throw Error('官网要求验证或限制访问，请在官网核对。');
  // A redirect to the general videos page must not imply uploader attribution.
  const actual=['uploads','videos','overview'].includes(result.finalTab)?result.finalTab:ref.tab;
  const parsed=parseProfile(result.html,{...ref,tab:actual});
  trace.push(ref.tab+(parsed.sections?' 作品区 '+parsed.sections:' 按卡片主页核对')+' · 去重 '+parsed.items.length);
  return {...parsed,tab:parsed.alias?'videos':result.tab||ref.tab};
 }
 function parsePeopleResults(html,baseUrl){
  const tpl=document.createElement('template');
  tpl.innerHTML=html;
  const root=tpl.content;
  const map=new Map();
  const noise=/^(videos?|photos?|gifs?|about|subscribe|subscribed|view profile|see all|more|next|prev|all|\d+[\d.,kmb\s]*)$/i;
  for(const a of root.querySelectorAll('a[href*="/model/"],a[href*="/pornstar/"],a[href*="/channels/"],a[href*="/users/"]')){
   if(a.closest('header,nav,footer,#header,#footer,.mainMenu,.dropdown,.sidebar,.adContainer,.networkBar'))continue;
   const href=a.getAttribute('href');if(!href)continue;
   let ref;
   try{ref=profileRef(new URL(href,baseUrl).href)}catch{}
   if(!ref)continue;
   const box=a.closest('li,.pornstarLi,.modelLi,.channelWrapper,.channelBox,.wrap,.thumbnail-info-wrapper,.performerCard')||a.parentElement;
   const img=box?.querySelector('img')||a.querySelector('img');
   let avatar='';
   if(img){
    for(const k of ['data-thumb_url','data-thumb-url','data-src','data-original','data-lazy-src','src']){
     const u=img.getAttribute(k);
     if(u&&/^https?:\/\//i.test(u)&&!/(?:placeholder|transparent|blank|spacer|default-avatar)\.(?:gif|png|jpg|webp)/i.test(u)){avatar=u;break}
    }
   }
   const candidates=[
    box?.querySelector('.pornStarName,.modelName,.channelName,.performerName,.username,.title a,span.title,[data-mxptext]')?.textContent,
    a.getAttribute('title'),
    img?.getAttribute('alt'),
    a.textContent
   ].map(s=>(s||'').replace(/\s+/g,' ').trim()).filter(s=>s&&s.length<=120&&!noise.test(s));
   const name=candidates[0]||ref.value;
   const stats=[...(box?.querySelectorAll('.videosNumber,.viewsNumber,.videoCount,.subCount,.channelStats,.videos,.views')||[])]
    .map(el=>el.textContent.replace(/\s+/g,' ').trim()).filter(s=>s&&s.length<=40);
   const meta=[...new Set(stats)].slice(0,2).join(' · ');
   const prev=map.get(ref.profile);
   if(!prev||(!prev.avatar&&avatar)||(!prev.meta&&meta)||(prev.name===ref.value&&name!==ref.value)){
    map.set(ref.profile,{ref:{...ref,value:name,avatar:avatar||prev?.avatar},name:name||prev?.name||ref.value,avatar:avatar||prev?.avatar||'',meta:meta||prev?.meta||''});
   }
  }
  return [...map.values()];
 }
 async function searchPeople(q,signal){
   const results=[];
   const [pRes,cRes]=await Promise.allSettled([
    feed(new URLSearchParams({kind:'searchPeople',value:q}),signal),
    feed(new URLSearchParams({kind:'searchChannels',value:q}),signal)
   ]);
   if(signal?.aborted)return [];
   if(pRes.status==='fulfilled'&&pRes.value?.html){
    for(const item of parsePeopleResults(pRes.value.html,'https://www.pornhub.com/pornstars/search'))results.push(item);
   }
   if(cRes.status==='fulfilled'&&cRes.value?.html){
    for(const item of parsePeopleResults(cRes.value.html,'https://www.pornhub.com/channels/search'))results.push(item);
   }
   return results;
 }
 return {profileRef,makeProfile,readWeeklyPage,parseProfile,getProfilePage,searchPeople};
}
