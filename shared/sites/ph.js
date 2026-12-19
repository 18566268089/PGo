function createPhSite(transport,allowWeeklyFallback=()=>true){
 const id='ph',base='https://www.pornhub.com/';
 const capabilities=Object.freeze({personalized:true,search:true,categories:true,tags:true,profiles:true,
  nativePlayback:true,embed:true,download:true,verticalFeed:true});
 const searchUrl=q=>q?base+'video/search?search='+encodeURIComponent(q):base;
 const profileUrl=path=>base+path;
 const profileVideosUrl=ref=>ref.url+'/videos'+(ref.tab==='uploads'?'/upload':'');
 function feed(params,signal){
  if(params.getAll('site').some(site=>site!==id))throw Error('视频来源不匹配');
  params.set('site',id);
  return transport(params,signal);
 }
 const profiles=createPhProfiles({feed,route,normalize,videoRows,matchUrl,cardAuthor:(box,ref)=>credits.cardAuthor(box,ref)});
 const {profileRef,readWeeklyPage}=profiles;
 const credits=Object.freeze(createPhCredits({base,route,profileRef,coverSources}));
 function videoKey(text){
  const page=route(text.trim()).page;
  if(!page)throw Error('请粘贴有效的视频详情页链接');
  return new URL(page).searchParams.get('viewkey');
 }
 function matchUrl(u){
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/(^|\.)pornhub\.com$/.test(u.hostname);
 }
 function route(s){
  s=String(s??'').trim();
  if(!s)throw Error('请输入关键词或视频链接');
  if(/^(?:[a-z0-9-]+\.)*pornhub\.com\//i.test(s))s='https://'+s;
  if(!/^[a-z][a-z0-9+.-]*:|^\/\//i.test(s)){
   if(/^(?:[a-z0-9-]+\.)+[a-z]{2,}\//i.test(s))throw Error('不支持的站点链接');
   return {search:searchUrl(s)};
  }
  const u=new URL(s);
  if(!matchUrl(u))throw Error('仅支持 Pornhub 的 HTTPS 视频链接');
  const key=u.pathname==='/view_video.php'?u.searchParams.get('viewkey'):u.pathname.match(/^\/embed\/([\w-]+)\/?$/)?.[1];
  if(!key||!/^[-\w]{4,100}$/.test(key))throw Error('请复制含 viewkey 的视频详情页链接或 embed 链接');
  return {site:id,siteId:key,uid:id+':'+key,url:'https://www.pornhub.com/embed/'+key,page:'https://www.pornhub.com/view_video.php?viewkey='+key};
 }
 function normalize(data){
  const rows=videoRows(data);
  const items=[],seen=new Set();
  for(const entry of rows){
   try{
    const v=entry?.video&&typeof entry.video==='object'?entry.video:entry;
    if((entry.site!==undefined&&entry.site!==id)||(v.site!==undefined&&v.site!==id))continue;
    const key=String(v.video_id??v.viewkey??'');
    let link=v.url||v.video_url||(/^[-\w]{4,100}$/.test(key)?'https://www.pornhub.com/embed/'+key:'');
    if(/^\/(view_video\.php\?|embed\/)/.test(link))link='https://www.pornhub.com'+link;
    const r=route(link.replace(/^http:/i,'https:'));
    if(!r.page||seen.has(r.page))continue;
    if([entry,v].some(x=>(x.siteId!==undefined&&x.siteId!==r.siteId)||(x.uid!==undefined&&x.uid!==r.uid)))continue;
    seen.add(r.page);
    const covers=coverSources(v),thumb=covers.urls[0]||'';
    items.push({site:id,siteId:r.siteId,uid:r.uid,raw:v,covers,page:r.page,title:String(v.title||'未命名视频'),thumb,previewVideo:previewVideoUrl(v),duration:String(v.duration||''),views:Number(v.views)});
   }catch{}
  }
  if(rows.length&&!items.length)throw Error('接口返回的视频链接无法识别。');
  return items;
 }
 function names(v,kind){
  const [list,field]=({'categories[]':['categories','category'],'tags[]':['tags','tag_name'],'stars[]':['pornstars','pornstar_name']})[kind];
  const a=v[list]||[];
  return [...new Set((Array.isArray(a)?a:[]).map(x=>typeof x==='string'?x:x?.[field]||x?.star_name||x?.name||x?.tag?.tag_name||x?.tag).filter(x=>typeof x==='string'&&x.trim()&&x.length<=200).map(x=>x.trim()))];
 }
 function responseShape(data){
  if(Array.isArray(data))return '数组';
  if(!data||typeof data!=='object')return '非对象';
  const keys=['videos','video','data','results','items','response','result','list','total','count','error','errors','message','status','code','success','detail','reason'];
  const fields=keys.filter(k=>Object.hasOwn(data,k)).map(k=>{
   const v=data[k];return k+'='+(Array.isArray(v)?'array':v===null?'null':typeof v);
  });
  return fields.join(', ')||('其他字段 '+Object.keys(data).length+' 个');
 }
 function videoRows(data){
  const info=data?.error||data?.errors?.[0]||data?.message||data?.detail||data?.reason;
  const code=data?.error?.code??data?.code??data?.status;
  const text=[info?.message,typeof info==='string'?info:'',data?.message,code].join(' ');
  const numeric=String(code??'').match(/^[1-5]\d\d$/)?.[0];
  const diag='（'+responseShape(data)+(numeric?' · '+numeric:'')+'）';
  const reasons={NameResolutionFailure:'接口域名解析失败',Timeout:'接口请求超时',format:'接口返回了非 JSON 内容',input:'请求参数无效',busy:'请求繁忙',network:'连接接口失败',size:'接口响应过大',TrustFailure:'接口证书验证失败',SecureChannelFailure:'无法建立安全连接',ConnectFailure:'无法连接接口'};
  const error=typeof data?.error==='string'?data.error:'';
  if(error==='verification')throw Error('来源要求验证或拒绝访问，请在官网检查访问状态。');
  if(error==='format'){
   const types={empty:'空响应',html:'HTML 网页',json:'损坏的 JSON',text:'非 JSON 文本'};
   const detail=Object.hasOwn(types,data.shape)?types[data.shape]:'非 JSON 内容';
   const e=Error('接口返回了'+detail);
   e.schema=true;throw e;
  }
  if(Object.hasOwn(reasons,error))throw Error(reasons[error]);
  const http=error.match(/^HTTP (\d{3})$/)?.[1]||numeric;
  if(http==='429'||/too many|rate.limit/i.test(text))throw Error('接口限流，请稍后再试'+(http?' · HTTP '+http:''));
  if(['401','403','451'].includes(http)||/blocked|forbidden|denied|unauthori|captcha|verif|restricted|not available in/i.test(text))throw Error('接口要求验证或拒绝访问'+(http?' · HTTP '+http:'')+diag);
  if(http&&Number(http)>=300)throw Error('接口请求失败 · HTTP '+http+diag);
  if(/invalid (?:parameter|argument)|missing parameter/i.test(text))throw Error('接口参数无效'+diag);
  if(/maintenance|unavailable/i.test(text))throw Error('接口暂不可用'+diag);
  let empty=/no (?:videos?|results?) (?:were )?found/i.test(text);
  if(empty)return [];
  if(data?.error||data?.errors?.length||data?.success===false||/^(error|failed|failure)$/i.test(String(data?.status)))throw Error('接口返回错误'+diag);
  for(const obj of [data,data?.data,data?.response,data?.result]){
   if(Array.isArray(obj))return obj;
   if(!obj||typeof obj!=='object')continue;
   for(const key of ['videos','results','items','list']){
    const v=obj[key];
    if(Array.isArray(v)){if(v.length)return v;empty=true;continue}
    if(Array.isArray(v?.items))return v.items;
    if(Array.isArray(v?.data))return v.data;
    if(v&&typeof v==='object'&&Object.keys(v).length&&Object.keys(v).every(k=>/^\d+$/.test(k)))return Object.values(v);
   }
   if([obj.total,obj.count,obj.total_videos].some(x=>x===0||x==='0'))empty=true;
  }
  if(empty)return [];
  if(info)throw Error('接口返回提示，未提供列表'+diag);
  const e=Error('无法识别列表结构'+diag);e.schema=true;throw e;
 }
 async function readList(args,signal,trace=[]){
  for(const simple of [false,true]){
   const params=new URLSearchParams(args);
   if(simple)params.set('simple','1');
   const data=await feed(params,signal);
   if(signal?.aborted)throw Error('请求已取消');
   const step=args.sort+(simple?' 精简':'')+' ['+responseShape(data)+']';
   try{
    const videos=videoRows(data);
    trace.push(step+' → '+videos.length+' 条');
    return {videos,simple};
   }
   catch(e){
    trace.push(step+' → '+(data?.error==='format'?(data.status===200?'HTTP 200 · ':'')+e.message:'异常'));
    if(simple){
     if(e.schema&&allowWeeklyFallback()&&args.sort==='weekly'&&!args.q&&!args.kind){
      return readWeeklyPage(args.page,signal,trace);
     }
     throw Error('精简请求仍失败 · '+e.message);
    }
    if(!e.schema)throw e;
   }
  }
 }

 function coverSources(v){
  const urls=new Set(),hosts=new Set();
  let rejected=0;
  function add(value,depth=0){
   if(!value||depth>3||urls.size>=14)return;
   if(Array.isArray(value)){for(const x of value.slice(0,16))add(x,depth+1);return}
   if(typeof value==='object'){
    for(const key of ['src','url','thumb','thumbnail','medium','small','large','default','webp'])add(value[key],depth+1);
    return;
   }
   if(typeof value!=='string'||!value.trim())return;
   try{
    let s=value.trim().replace(/&amp;/gi,'&').replace(/^http:/i,'https:');
    if(s.startsWith('//'))s='https:'+s;
    if(s.startsWith('/pics/'))s='https://www.pornhub.com'+s;
    const u=new URL(s);
    if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)(phncdn\.com|pornhub\.com|phprcdn\.com)$/.test(u.hostname)){rejected++;return}
    hosts.add(u.hostname.split('.').slice(-2).join('.'));urls.add(u.href);
   }catch{rejected++}
  }
  for(const field of ['default_thumb','thumb','thumbnail','thumbnail_url','thumb_url','thumb_medium','thumb_large','poster','image','thumbs','thumbnails'])add(v[field]);
  const all=[...urls],first=all[0],other=all.find(x=>new URL(x).host!==new URL(first).host);
  return {urls:[...new Set([first,other,...all].filter(Boolean))].slice(0,3),previews:all.slice(0,10),hosts:[...hosts],rejected};
 }
 function previewVideoUrl(v){
  if(!v||typeof v!=='object')return '';
  for(const key of ['mediabook','preview_video','previewVideo','preview_url','previewUrl','video_preview','preview']){
   const raw=v[key];
   if(typeof raw!=='string'||!raw.trim())continue;
   try{
    let s=raw.trim().replace(/&amp;/gi,'&').replace(/^http:/i,'https:');
    if(s.startsWith('//'))s='https:'+s;
    const u=new URL(s);
    if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&/(^|\.)(phncdn\.com|pornhub\.com|phprcdn\.com)$/.test(u.hostname)&&/\.(?:webm|mp4)(?:$|\?)/i.test(u.pathname+u.search))return u.href;
   }catch{}
  }
  return '';
 }
 function getDetail(value,signal){return feed(new URLSearchParams({kind:'detail',value}),signal)}
 function detailVideo(data,page,requireMetadata=false){
  const video=data?.video?.video||data?.video||data?.videos?.[0]?.video||data?.videos?.[0]||data?.data?.video;
  if(!video||typeof video!=='object')return;
  if(requireMetadata&&!(video.title||video.url||video.video_id))return;
  if((data.site!==undefined&&data.site!==id)||(video.site!==undefined&&video.site!==id))throw Error('视频来源不匹配');
  const expected=route(page);
  if((video.uid!==undefined&&video.uid!==expected.uid)||(video.siteId!==undefined&&video.siteId!==expected.siteId))throw Error('视频编号不符');
  if(video.url&&route(video.url.replace(/^http:/i,'https:')).page!==page)throw Error('视频编号不符');
  return video;
 }
 function getCreatorPage(value,signal){return feed(new URLSearchParams({kind:'creatorPage',value}),signal)}
 function getCategories(signal){return feed(new URLSearchParams({kind:'categories'}),signal)}
 function getTags(value,offset=0,signal){return feed(new URLSearchParams({kind:'tags',value,offset}),signal)}
 return Object.freeze({id,base,capabilities,shortName:'PH',displayName:'Pornhub',
  hotTags:['4K','HD','POV','Amateur','Japanese','Asian','Solo','Massage','Outdoor'],matchUrl,route,videoKey,normalize,names,owner:credits.read,
  coverSources,previewVideoUrl,searchUrl,profileUrl,profileVideosUrl,...profiles,credits,
  getHome:readList,search:readList,getDetail,detailVideo,getCreatorPage,getCategories,getTags});
}
