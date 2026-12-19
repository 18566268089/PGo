// PH uploader metadata, separate from cast and related video cards.
function createPhCredits({base,route,profileRef,coverSources}){
 const clean=s=>typeof s==='string'&&s.trim().length<=200&&!/^(?:(?:null|undefined|unknown|匿名|未知)$|https?:\/\/)/i.test(s.trim())?s.trim():'';
 function person(name,link,image,channel=false){
  let ref;
  if(typeof link==='string'&&link.trim()){
   try{ref=profileRef(new URL(link,base).href)}catch{}
  }
  if(ref?.profile.startsWith('pornstar/'))return;
  const value=clean(name)||ref?.value;
  if(!value)return;
  const avatar=coverSources({image}).urls.find(url=>url.length<=1024);
  return {...ref,site:'ph',value,author:true,label:ref?.profile.startsWith('channels/')||channel?'频道':'上传者',avatar};
 }
 function read(v={}){
  for(const key of ['uploader','uploaded_by','uploadedBy','author','user','username','channel','model']){
   const raw=v[key],obj=Array.isArray(raw)?raw[0]:raw;
   const name=[obj?.display_name,obj?.displayName,obj?.name,obj?.username,obj?.user_name,obj?.[key+'_name'],obj,v[key+'_name'],v[key+'Name']].map(clean).find(Boolean);
   const link=obj?.url||obj?.profile_url||obj?.profileUrl||obj?.link||v[key+'_url']||v[key+'Url']||v[key+'_profile_url'];
   const image=obj?.avatar||obj?.avatar_url||obj?.avatarUrl||obj?.image||obj?.photo||obj?.thumb||v[key+'_avatar']||v[key+'_thumb'];
   const f=person(name,link,image,key==='channel'||obj?.role==='channel');
   if(f)return f;
  }
 }
 function pack(f){return {site:'ph',name:f.value,url:f.url,avatar:f.avatar,role:f.label==='频道'?'channel':'author'}}
 function combine(first,other){
  if(!first)return other;
  if(!other)return first;
  if(first.label==='频道'&&other.label!=='频道')return other;
  if(first.profile&&other.profile&&first.profile!==other.profile)return first;
  if(canonical(first.value)!==canonical(other.value)&&!(first.profile&&first.profile===other.profile))return first;
  return {...other,...first,value:first.value,url:first.url||other.url,avatar:first.avatar||other.avatar};
 }
 function merge(summary,d){
  const merged={...summary,...d};
  const f=combine(read(d),read(summary));
  if(f)merged.uploader=pack(f);
  return merged;
 }
 function fromLink(a,scope){
  if(!a)return;
  const href=a.getAttribute('href')||a.getAttribute('content');
  let ref;
  try{ref=href&&profileRef(new URL(href,base).href)}catch{}
  if(!ref||ref.profile.startsWith('pornstar/'))return;
  const img=a.querySelector('img')||scope?.querySelector('.userImage img,.avatar img,img.avatar,.userAvatar img,[itemprop="image"]');
  const image=['data-src','data-thumb_url','data-original','src','content'].map(k=>img?.getAttribute(k)).filter(Boolean);
  const name=a.querySelector('[itemprop="name"],.name,.username')?.textContent?.trim()||a.textContent?.trim()||img?.getAttribute('alt')||a.title;
  return person(name,ref.url,image);
 }
 function cardAuthor(box,ref){
  const f=fromLink(box.querySelector('.usernameWrap a,.username a,a[rel="author"],a[href*="/model/"],a[href*="/channels/"],a[href*="/users/"]'),box);
  if(f)return pack(f);
  if(ref.tab==='uploads'&&!ref.guessed&&!ref.profile?.startsWith('pornstar/'))return pack(ref);
 }
 function parse(html,page){
  const tpl=document.createElement('template');tpl.innerHTML=html;
  const root=tpl.content;
  const canonicalUrl=root.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if(canonicalUrl&&route(new URL(canonicalUrl,page).href).page!==page)return;
  let found;
  for(const area of root.querySelectorAll('.videoUploaderBlock,.video-uploader-block,.videoUploader,.userInfoWrapper,.video-info-row,.video-info-block,.video-info,[itemprop="author"],[itemprop="creator"],.video-actions-container,.video-wrapper .usernameWrap,#player + .usernameWrap')){
   if(area.closest('li,.videoBox,.relatedVideos,aside,.comments,#comments,.pornstarsWrapper'))continue;
   if(area.matches('a[href]'))found=combine(found,fromLink(area,area));
   for(const a of area.querySelectorAll('.usernameWrap a,.username a,.userInfo a,a[rel="author"],a[itemprop="url"],a[href*="/model/"],a[href*="/users/"],a[href*="/channels/"]')){
    if(a.closest('.tagsWrapper,.pornstarsWrapper,.videoBox,.relatedVideos'))continue;
    found=combine(found,fromLink(a,area));
   }
  }
  for(const script of root.querySelectorAll('script[type="application/ld+json"]')){
   try{
    const data=JSON.parse(script.textContent);
    for(const video of [data].flat().flatMap(o=>o?.['@graph']||[o])){
     if(![video?.['@type']].flat().includes('VideoObject'))continue;
     const link=video.url||video.embedUrl;
     if(typeof link==='string'&&route(new URL(link,page).href).page!==page)continue;
     found=combine(found,read({author:video.author||video.creator||video.uploader}));
    }
   }catch{}
  }
  return found;
 }
 return {read,pack,combine,merge,cardAuthor,parse};
}
