let profileItems=[],profileBusy=false;
function profileRef(text){
 try{
  const u=new URL(text.replace(/^((?:[a-z0-9-]+\.)*pornhub\.com\/)/i,'https://$1'));
  if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)pornhub\.com$/.test(u.hostname))return null;
  const m=decodeURIComponent(u.pathname).match(/^\/(model|users|pornstar|channels)\/([\p{L}\p{N}_-]{1,150})(?:\/(videos(?:\/upload)?))?\/?$/u);
  if(!m)return null;
  return makeProfile(m[1],m[2],m[3]==='videos'?'videos':m[3]?'uploads':null);
 }catch{return null}
}
function makeProfile(type,slug,tab){
 const profile=type+'/'+slug;
 return {profile,author:true,value:slug.replace(/[-_]+/g,' '),label:({model:'作者',users:'用户',channels:'频道',pornstar:'出演者主页'})[type],
  url:'https://www.pornhub.com/'+profile,tab:tab||(['channels','pornstar'].includes(type)?'videos':'uploads')};
}
function openProfile(text,type='model',tab){
 text=text.trim();
 let ref=profileRef(text);
 if(!ref){
  const slug=text.normalize('NFKC').toLowerCase().replace(/^@/,'').replace(/\s+/g,'-');
  if(!/^[\p{L}\p{N}_-]{1,150}$/u.test(slug)){
   $('#catalogState').textContent='请输入名称或有效的官网主页链接。';notify('请检查主页地址');return;
  }
  ref=makeProfile(type,slug,tab);ref.guessed=true;ref.value=text;
 }
 if(tab)ref.tab=tab;
 input.value='';return loadProfile(ref,1,false);
}
function resetProfileUI(){
 profileBusy=false;profileItems=[];
 $('#profileActions').hidden=$('#moreProfiles').hidden=true;
 sort.hidden=false;
}
async function readWeeklyPage(page,signal,trace){
 const data=await platform.feed(new URLSearchParams({kind:'weeklyPage',page}),signal);
 if(signal.aborted)throw Error('请求已取消');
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
   if(excluded.test(p.id+' '+p.className))return true;
  }
  return false;
 }
 const lists=[...root.querySelectorAll('ul,ol,section,[data-video-list],div[id],div.videoList,div.video-list,div.videoGrid')].filter(el=>{
  const name=el.id+' '+el.className;
  if(blocked(el)||!(/video|upload/i.test(name)||el.hasAttribute('data-video-list')||weekly&&/mostViewed|popular|trending/i.test(name)))return false;
  if(ref.tab==='overview'&&!/upload|profileVideos|videoUList|videosList|channelVideos|modelVideos|userVideos/i.test(name))return false;
  return el.querySelector('a[href*="view_video.php"],[data-video-vkey],[data-viewkey],a[href*="/embed/"]');
 });
 const rows=new Map(),fallbackRows=new Map(),seen=new Set();
 const isPersonalModel=!weekly&&ref.profile&&/^(model|users)\//.test(ref.profile);
 const targetSlug=isPersonalModel?ref.profile.split('/')[1].toLowerCase():'';
 let total=null;
 for(const list of lists){
  const count=list.getAttribute('data-total');
  if(/^\d+$/.test(count))total=Math.max(total||0,Number(count));
  const batch=[],allBatch=[];
  let foreignCount=0,knownCount=0;
  for(const a of list.querySelectorAll('a[href*="view_video.php"],[data-video-vkey],[data-viewkey],a[href*="/embed/"]')){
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
    const author=window.pgoCredits?window.pgoCredits.cardAuthor(box,ref):
      weekly?box.querySelector('.usernameWrap a,.username a,a[href*="/model/"],a[href*="/channels/"]')?.textContent.trim():undefined;
    const entry={url,title,author,duration:box.querySelector('.duration')?.textContent.trim(),mediabook,thumbs};
    allBatch.push(entry);
    if(isPersonalModel&&author){
     const aUrl=typeof author==='object'?author.url:'';
     const aRef=aUrl&&profileRef(aUrl);
     const aSlug=aRef?aRef.profile.split('/')[1].toLowerCase():'';
     if(aSlug){
      knownCount++;
      if(aSlug!==targetSlug){foreignCount++;continue}
     }
    }
    batch.push(entry);
   }catch{}
  }
  for(const item of allBatch){
   const old=fallbackRows.get(item.url);
   fallbackRows.set(item.url,{url:item.url,title:old?.title||item.title,author:old?.author||item.author,duration:old?.duration||item.duration,
    mediabook:old?.mediabook||item.mediabook,thumbs:[...new Set([...(old?.thumbs||[]),...item.thumbs])]});
  }
  if(isPersonalModel&&knownCount>=3&&foreignCount/knownCount>=0.6)continue;
  for(const item of batch){
   const old=rows.get(item.url);
   rows.set(item.url,{url:item.url,title:old?.title||item.title,author:old?.author||item.author,duration:old?.duration||item.duration,
    mediabook:old?.mediabook||item.mediabook,thumbs:[...new Set([...(old?.thumbs||[]),...item.thumbs])]});
  }
 }
 const finalRows=rows.size?rows:fallbackRows;
 if(!finalRows.size)throw Error(weekly?'公开周榜没有可识别的视频，请检查官网访问状态。':'没有识别到公开作品列表，请核对主页链接或检查官网访问状态。');
 const marked=root.querySelector('[data-total-videos]')?.getAttribute('data-total-videos');
 if(/^\d+$/.test(marked))total=Math.max(total||0,Number(marked));
 if(!total){
  const counter=root.querySelector('.showingCounter,.showingInfo,.videosCounter')?.textContent||'';
  const cm=counter.match(/\bof\s+([\d,]+)/i)||counter.match(/共\s*([\d,]+)/);
  if(cm){const n=Number(cm[1].replace(/,/g,''));if(Number.isFinite(n)&&n>0)total=n}
 }
 const hasNextLink=!!root.querySelector('.page_next:not(.disabled) a,a.orangeButton[href*="page="],link[rel="next"],.pagination3 .page_next a');
 const items=normalize({videos:[...finalRows.values()]});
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
async function getProfilePage(ref,n,signal,trace,retry=0){
 const params=new URLSearchParams({kind:'profile',value:ref.profile,tab:ref.tab,page:n,...(retry?{reconnect:'1'}:{})});
 const result=await platform.feed(params,signal);
 if(result.error){
  const safe=/^(HTTP \d{3}|Timeout|NameResolutionFailure|network|busy|size)$/.test(result.error)?result.error:'请求失败';
  if((safe==='network'||safe==='Timeout')&&retry===0&&!signal?.aborted){
   trace.push(safe+' → 重连');
   return getProfilePage(ref,n,signal,trace,1);
  }
  trace.push(safe);
  if(safe==='HTTP 404'&&ref.tab==='uploads'&&n===1)return getProfilePage({...ref,tab:'videos'},n,signal,trace,0);
  throw Error('公开主页读取失败 · '+safe+'。可打开官网核对链接或改查出演作品。');
 }
 if(!result.html)throw Error('主页没有返回可读取的页面。');
 const parsed=parseProfile(result.html,ref);
 trace.push(ref.tab+' 作品区 '+parsed.sections+' · 去重 '+parsed.items.length);
 return {...parsed,tab:parsed.alias?'videos':result.tab||ref.tab};
}
async function loadProfile(ref,n,append){
 if(append&&(profileBusy||n>999))return;
 controller?.abort();const current=controller=new AbortController();
 const trace=listTrace=[];listStarted=Date.now();listElapsed=null;
 const timeout=setTimeout(()=>current.abort(),20000);
 activeFilter=ref;section='people';homeCache=null;homeNeedsReload=false;personalized=false;query='';
 profileBusy=true;
 window.desktopUI?.home([]);
 if(!append){
  window.pgoInfinite?.reset?.();
  clear('discover');profileItems=[];window.desktopUI?.profile(ref);page=n;grid.replaceChildren();window.scrollTo(0,0);
  $('#stats').textContent='正在读取公开作品页…';$('#loading').hidden=false;
 }
 $('#profile').hidden=$('#profileActions').hidden=$('#profileLink').hidden=$('#diagnose').hidden=false;
 $('#authorTabs').hidden=$('#homeMode').hidden=sort.hidden=$('#reportPreview').hidden=true;
 $('#profileLink').href=ref.url;$('#web').href=ref.url+'/videos'+(ref.tab==='uploads'?'/upload':'');
 $('#personName').textContent=ref.value;
 let roleBadge=$('#personRole');
 if(!roleBadge&&typeof document.createElement==='function'&&$('#personName')?.after){
  roleBadge=node('span','personRoleBadge','');roleBadge.id='personRole';
  $('#personName').after(roleBadge);
 }
 if(roleBadge)roleBadge.textContent=ref.label||'作者';
 $('#avatar').textContent=Array.from(ref.value)[0].toUpperCase();
 const applyProfileMedia=(avUrl,bnUrl,fallbackThumb)=>{
  const prof=$('#profile');
  if(!prof)return;
  if(prefs.private){
   prof.classList.remove('hasBanner','hasFallbackBanner');
   prof.style?.removeProperty?.('--profile-banner');
   return;
  }
  if(avUrl){
   const img=new Image();img.alt='';img.referrerPolicy='no-referrer';
   img.onload=()=>{if(controller===current&&!prefs.private)$('#avatar').replaceChildren(img)};
   img.src=avUrl;
  }
  const bgUrl=bnUrl||fallbackThumb||'';
  if(bgUrl){
   prof.style?.setProperty?.('--profile-banner','url("'+bgUrl.replace(/"/g,'\\"')+'")');
   prof.classList.toggle('hasBanner',!!bnUrl);
   prof.classList.toggle('hasFallbackBanner',!bnUrl&&!!fallbackThumb);
  }else{
   prof.classList.remove('hasBanner','hasFallbackBanner');
   prof.style?.removeProperty?.('--profile-banner');
  }
 };
 if(!append)applyProfileMedia(ref.avatar,ref.banner,'');
 $('#match').textContent=ref.guessed?'主页地址由名称推测，请通过「官网个人页」核对账号。':'已按官网主页地址查询。';
 $('#starProfile').hidden=ref.profile.startsWith('pornstar/');
 $('#heading').textContent=ref.tab==='uploads'?'上传作品':'主页视频';
 updateFollowButton(ref);
 $('#prev').disabled=$('#next').disabled=$('#moreProfiles').disabled=true;
 $('#moreProfiles').hidden=false;$('#page').textContent='第 '+page+' 页';
 note.textContent='正在加载第 '+n+' 页…';
 let more=false;
 try{
  const result=await getProfilePage(ref,n,current.signal,trace);
  if(controller!==current)return;
  let extra=0;
  if(n===1&&result.items.length===1&&result.total!==1){
   const ctrl=new AbortController(),stop=()=>ctrl.abort();
   current.signal.addEventListener('abort',stop,{once:true});
   const wait=setTimeout(stop,5500);
   try{
    const overview=await getProfilePage({...ref,tab:'overview'},1,ctrl.signal,trace);
    const moreItems=overview.items.filter(i=>i.page!==result.items[0].page);
    extra=moreItems.length;result.items.push(...moreItems);
    if(extra)result.tab='videos';
   }catch{trace.push('个人页补查未取得可用列表')}
   finally{clearTimeout(wait);current.signal.removeEventListener('abort',stop)}
   if(controller!==current)return;
  }
  const bestAvatar=result.avatar||ref.avatar||'';
  const bestBanner=result.banner||ref.banner||'';
  activeFilter={...ref,...(result.resolvedProfile?{profile:result.resolvedProfile,url:'https://www.pornhub.com/'+result.resolvedProfile}:{}),...(bestAvatar?{avatar:bestAvatar}:{}),...(bestBanner?{banner:bestBanner}:{}),tab:result.tab};
  const ids=new Set(profileItems.map(i=>i.page));
  const added=result.items.filter(i=>!ids.has(i.page));
  trace.push('作品页 '+n+' · 解析 '+result.items.length+' · 新增 '+added.length);
  if(added.length){
   profileItems.push(...added);page=n;
   grid.append(...added.map((item,i)=>card(item,!append&&i<4)));syncButtons();
   more=n<999&&(result.hasMore!==false);
  }
  if(!append)applyProfileMedia(bestAvatar,bestBanner,profileItems[0]?.thumb||'');
  if(bestAvatar&&Array.isArray(following)){
   const fi=following.findIndex(x=>personKey(x)===personKey(activeFilter));
   if(fi>=0&&!following[fi].avatar){following[fi].avatar=bestAvatar;persist()}
  }
  window.desktopUI?.profile(activeFilter);
  const uploads=result.tab==='uploads';
  $('#heading').textContent=uploads?'上传作品':'主页视频';
  $('#web').href=activeFilter.url+'/videos'+(uploads?'/upload':'');
  $('#stats').textContent='已加载 '+profileItems.length+' 条'+(result.total?' / 共约 '+result.total+' 条':more?'（下滑加载更多）':'');
  note.textContent=added.length?(uploads?'来自公开上传页。':'来自主页视频页，可能包含非本人上传的作品。')+' 已加载第 '+n+' 页，新增 '+added.length+' 条。':'没有更多可识别的新视频，已停止追加。';
  if(extra)note.textContent+=' 其中 '+extra+' 条来自个人页作品区。';
  if(n===1&&result.items.length===1)note.textContent+=' 该页仅识别到 1 条，不代表作品总数。可切换「出演作品」查看署名视频。';
  if(!extra&&!uploads&&ref.tab==='uploads')note.textContent='上传页转到主页视频列表。'+note.textContent;
 }catch(e){
  if(controller!==current)return;
  trace.push('作品页 '+n+' 读取失败');
  if(!append)$('#stats').textContent='暂时无法读取此主页';
  more=append;
  note.textContent=e.name==='AbortError'?'主页请求超时，请稍后重试。':e instanceof TypeError?'主页响应无法解析，请核对地址。':e.message;
 }finally{
  clearTimeout(timeout);
  if(current===controller){
   profileBusy=false;listElapsed=Date.now()-listStarted;$('#loading').hidden=true;
   $('#prev').disabled=page<=1;$('#next').disabled=$('#moreProfiles').disabled=!more;
   $('#page').textContent='第 '+page+' 页';
   window.pgoInfinite?.sync?.();
  }
 }
}
let peopleSearchCtrl=null;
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
async function searchPeopleList(rawQuery){
 const q=(rawQuery||'').trim();
 if(!q){$('#catalogState').textContent='请输入作者、出演者或频道名称，或粘贴官网主页链接';return}
 if(profileRef(q))return openProfile(q);
 if($('#library').hidden||$('#peopleSearch').hidden)showPanel(true);
 $('#authorName').value=q;
 const id=++catalogId;
 peopleSearchCtrl?.abort();
 const ctrl=peopleSearchCtrl=new AbortController();
 const timer=setTimeout(()=>ctrl.abort(),12000);
 const state=$('#catalogState'),list=$('#chips');
 list.classList.add('peopleResults');
 list.replaceChildren();
 state.textContent='正在模糊搜索「'+q+'」…';
 const cq=canonical(q);
 const pool=new Map();
 const add=(entry,followed=false)=>{
  if(!entry?.ref)return;
  const key=entry.ref.profile||((entry.ref.kind||'author')+':'+canonical(entry.name));
  const prev=pool.get(key);
  if(!prev){pool.set(key,{...entry,followed})}
  else{
   if(followed)prev.followed=true;
   if(!prev.avatar&&entry.avatar){prev.avatar=entry.avatar;prev.ref.avatar=entry.avatar}
   if(!prev.meta&&entry.meta)prev.meta=entry.meta;
  }
 };
 if(!prefs.private&&Array.isArray(following)){
  for(const f of following){
   if(canonical(f.value||'').includes(cq)){
    add({ref:f,name:f.value,avatar:f.avatar||'',meta:'已关注'},true);
   }
  }
 }
 try{
  const [pRes,cRes]=await Promise.allSettled([
   platform.feed(new URLSearchParams({kind:'searchPeople',value:q}),ctrl.signal),
   platform.feed(new URLSearchParams({kind:'searchChannels',value:q}),ctrl.signal)
  ]);
  if(id!==catalogId||ctrl.signal.aborted)return;
  if(pRes.status==='fulfilled'&&pRes.value?.html){
   for(const item of parsePeopleResults(pRes.value.html,'https://www.pornhub.com/pornstars/search'))add(item);
  }
  if(cRes.status==='fulfilled'&&cRes.value?.html){
   for(const item of parsePeopleResults(cRes.value.html,'https://www.pornhub.com/channels/search'))add(item);
  }
  if(pool.size<5){
   try{
    const data=await readList({q,page:1,sort:'relevance'},ctrl.signal,[]);
    if(id!==catalogId||ctrl.signal.aborted)return;
    for(const v of normalize(data)){
     const up=owner(v.raw||{});
     if(up&&canonical(up.value).includes(cq)){
      const r=up.url&&profileRef(up.url);
      add({ref:r?{...r,value:up.value,avatar:up.avatar}:up,name:up.value,avatar:up.avatar||'',meta:'来自视频上传者'});
     }
     for(const st of names(v.raw||{},'stars[]')){
      if(canonical(st).includes(cq)){
       const slug=st.normalize('NFKC').toLowerCase().replace(/\s+/g,'-');
       const r=/^[\p{L}\p{N}_-]{1,150}$/u.test(slug)?makeProfile('pornstar',slug):null;
       add({ref:r?{...r,value:st}:{kind:'stars[]',value:st,label:'出演者'},name:st,avatar:'',meta:'出演者'});
      }
     }
    }
   }catch{}
  }
  if(id!==catalogId)return;
  const score=it=>{
   const cn=canonical(it.name);
   let s=0;
   if(it.followed)s+=50;
   if(cn===cq)s+=40;
   else if(cn.startsWith(cq))s+=25;
   else if(cn.includes(cq))s+=15;
   if(it.avatar)s+=5;
   if(it.ref.profile)s+=4;
   return s;
  };
  const ranked=[...pool.values()].sort((a,b)=>score(b)-score(a)).slice(0,40);
  list.replaceChildren();
  if(ranked.length){
   state.textContent='找到 '+ranked.length+' 位相关作者/出演者/频道，点击进入主页：';
   for(const item of ranked){
    const cardBtn=node('button','personCard','');cardBtn.type='button';
    const av=node('span','personAvatar',Array.from(item.name||'?')[0].toUpperCase());
    if(item.avatar&&!prefs.private){
     const im=new Image();im.alt='';im.referrerPolicy='no-referrer';im.loading='lazy';
     im.onload=()=>av.replaceChildren(im);im.src=item.avatar;
    }
    const info=node('span','personInfo','');
    const top=node('span','personTop','');
    top.append(node('b','',item.name),node('i','personBadge'+(item.followed?' followed':''),item.followed?'已关注':(item.ref.label||'作者')));
    const sub=node('small','',item.meta||(item.ref.profile?item.ref.profile:'按出演者筛选作品'));
    info.append(top,sub);
    cardBtn.append(av,info,node('span','personGo','›'));
    cardBtn.onclick=()=>{
     if(item.ref.profile)loadProfile(item.ref,1,false);
     else selectFilter(item.ref);
    };
    list.append(cardBtn);
   }
  }else{
   state.textContent='未找到「'+q+'」的候选作者，可尝试下方兜底方式：';
  }
  const fallbackRow=node('div','peopleFallback','');
  const tryModel=node('button','','按名称直达主页');tryModel.type='button';tryModel.onclick=()=>openProfile(q,'model');
  const tryChan=node('button','','按名称直达频道');tryChan.type='button';tryChan.onclick=()=>openProfile(q,'channels');
  const tryVid=node('button','','搜「'+q+'」相关视频');tryVid.type='button';tryVid.onclick=()=>selectFilter({author:true,value:q,label:'作者'});
  fallbackRow.append(tryModel,tryChan,tryVid);
  list.append(fallbackRow);
 }catch(e){
  if(id===catalogId)state.textContent='搜索失败 · '+(e.name==='AbortError'?'请求超时，请重试':e.message);
 }finally{
  clearTimeout(timer);
 }
}
$('#searchPeopleBtn')?.addEventListener('click',()=>searchPeopleList($('#authorName').value));
$('#findProfile').onclick=()=>openProfile($('#authorName').value);
$('#findChannel').onclick=()=>openProfile($('#authorName').value,'channels');
$('#profileUploads').onclick=()=>loadProfile({...activeFilter,tab:'uploads'},1,false);
$('#profileVideos').onclick=()=>loadProfile({...activeFilter,tab:'videos'},1,false);
$('#starProfile').onclick=()=>openProfile(activeFilter.value,'pornstar');
$('#profileStar').onclick=()=>selectFilter({kind:'stars[]',label:'出演者',value:activeFilter.value});
$('#profileSearch').onclick=()=>selectFilter({author:true,label:'作者',value:activeFilter.value});
$('#moreProfiles').onclick=()=>loadProfile(activeFilter,page+1,true);
