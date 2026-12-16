function route(s){
 if(!s)throw Error('请输入关键词或视频链接');
 if(/^(?:[a-z0-9-]+\.)*pornhub\.com\//i.test(s))s='https://'+s;
 if(!/^[a-z][a-z0-9+.-]*:|^\/\//i.test(s))return {search:'https://www.pornhub.com/video/search?search='+encodeURIComponent(s)};
 const u=new URL(s);
 if(u.protocol!=='https:'||u.port||u.username||u.password||!/(^|\.)pornhub\.com$/.test(u.hostname))throw Error('仅支持 Pornhub 的 HTTPS 视频链接');
 const key=u.pathname==='/view_video.php'?u.searchParams.get('viewkey'):u.pathname.match(/^\/embed\/([\w-]+)\/?$/)?.[1];
 if(!key||!/^[-\w]{4,100}$/.test(key))throw Error('请复制含 viewkey 的视频详情页链接或 embed 链接');
 return {url:'https://www.pornhub.com/embed/'+key,page:'https://www.pornhub.com/view_video.php?viewkey='+key};
}
function normalize(data){
 const rows=videoRows(data);
 const items=[],seen=new Set();
 for(const entry of rows){
  try{
   const v=entry?.video&&typeof entry.video==='object'?entry.video:entry;
   const key=String(v.video_id??v.viewkey??'');
   let link=v.url||v.video_url||(/^[-\w]{4,100}$/.test(key)?'https://www.pornhub.com/embed/'+key:'');
   if(/^\/(view_video\.php\?|embed\/)/.test(link))link='https://www.pornhub.com'+link;
   const r=route(link.replace(/^http:/i,'https:'));
   if(!r.page||seen.has(r.page))continue;
   seen.add(r.page);
   const covers=coverSources(v),thumb=covers.urls[0]||'';
   items.push({raw:v,covers,page:r.page,title:String(v.title||'未命名视频'),thumb,previewVideo:previewVideoUrl(v),duration:String(v.duration||''),views:Number(v.views)});
  }catch{}
 }
 if(rows.length&&!items.length)throw Error('接口返回的视频链接无法识别。');
 return items;
}
const labels={'categories[]':'分类','tags[]':'标签','stars[]':'出演者'};
function names(v,kind){
 const [list,field]=({'categories[]':['categories','category'],'tags[]':['tags','tag_name'],'stars[]':['pornstars','pornstar_name']})[kind];
 const a=v[list]||[];
 return [...new Set((Array.isArray(a)?a:[]).map(x=>typeof x==='string'?x:x?.[field]||x?.star_name||x?.name||x?.tag?.tag_name||x?.tag).filter(x=>typeof x==='string'&&x.trim()&&x.length<=200).map(x=>x.trim()))];
}
function owner(v){
 if(window.pgoCredits)return window.pgoCredits.read(v);
 for(const k of ['author','uploader','channel','model','user','username','uploader_name','channel_name','author_name','user_name','model_name','uploaded_by','uploaderName','channelName','authorName']){
  const obj=v[k],name=typeof obj==='string'?obj:obj?.name||obj?.username||obj?.display_name||obj?.displayName||obj?.user_name||obj?.[k+"_name"];
  if(typeof name!=='string'||!name.trim()||name.length>200)continue;
  let url;
  try{
   const u=new URL(obj?.url||v[k+'_url'],'https://www.pornhub.com/');
   if(u.protocol==='https:'&&u.hostname==='www.pornhub.com'&&!u.username&&!u.password&&/^\/(users|model|channels|pornstar)\//.test(u.pathname))url=u.href;
  }catch{}
  return {value:name.trim(),author:true,label:k.startsWith('channel')?'频道':'作者',url};
 }
}
function matches(v,f){
 const key=s=>s.normalize('NFKC').trim().replace(/^@/,'').toLowerCase().replace(/[ _/+-]+/g,' ');
 if(f.author)return [owner(v)?.value||''].some(x=>key(x)===key(f.value));
 const target=key(f.value);
 const pool=f.kind==='categories[]'||f.kind==='tags[]'?[...names(v,'categories[]'),...names(v,'tags[]')]:names(v,f.kind);
 return pool.some(x=>key(x)===target);
}
async function request(args){
 const ctrl=new AbortController(),id=setTimeout(()=>ctrl.abort(),args.kind==='tags'?60000:18000);
 try{
  if(args.page)return await readList(args,ctrl.signal);
  const data=await platform.feed(new URLSearchParams(args),ctrl.signal);
  if(data.error)throw Error(String(data.error).slice(0,60));
  return data;
 }finally{clearTimeout(id)}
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
  const data=await platform.feed(params,signal);
  if(signal.aborted)throw Error('请求已取消');
  const step=args.sort+(simple?' 精简':'')+' ['+responseShape(data)+']';
  try{
   const videos=videoRows(data);
   trace.push(step+' → '+videos.length+' 条');
   return {videos,simple};
  }
  catch(e){
   trace.push(step+' → '+(data?.error==='format'?(data.status===200?'HTTP 200 · ':'')+e.message:'异常'));
   if(simple){
    if(e.schema&&(platform.mobile||window.pgoRecs)&&args.sort==='weekly'&&!args.q&&!args.kind){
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
let lastPlayer='未打开',listStarted=0,listElapsed=null;
function mountCover(poster,item,priority){
 const source=item.covers||coverSources(item.raw||{thumb:item.thumb});
 const stat=poster.coverStat={state:'等待',hosts:source.hosts,tries:0,elapsed:0};
 if(window.pgoCovers){
  poster.startCover=()=>window.pgoCovers(poster,item,source,stat);
  if(coverObserver)coverObserver.observe(poster);else queueMicrotask(poster.startCover);
  return;
 }
 if(!source.urls.length){
  stat.state=source.rejected?'地址不兼容':'无地址';
  poster.title=stat.state;
  return;
 }
 let started=0;
 const attempts=source.urls.map(url=>({url}));
 if(typeof URL.createObjectURL==='function'&&platform.relay()){
  attempts.splice(1,0,{url:source.urls[0],relay:true});
 }
 function attempt(){
  const {url,relay}=attempts[stat.tries++];
  if(!started)started=Date.now();
  stat.state='加载中';
  const img=new Image();
  img.alt='';img.decoding='async';img.fetchPriority=priority?'high':'auto';
  let done=false,objectUrl;
  const ctrl=relay?new AbortController():null;
  function finish(ok){
   if(done)return;
   done=true;clearTimeout(limit);img.onload=img.onerror=null;
   ctrl?.abort();
   if(objectUrl)URL.revokeObjectURL(objectUrl);
   if(relay)stat.relay=ok?'成功':stat.relay||'解码失败';
   stat.elapsed=Date.now()-started;
   if(ok){
    stat.state='成功';item.thumb=url;poster.title='';return;
   }
   img.remove();img.removeAttribute('src');
   if(!poster.isConnected)return;
   if(stat.tries<attempts.length){attempt();return}
   stat.state='失败';poster.title='封面加载失败 · '+(stat.relay||'直连失败')+'，点击视频仍可播放';
   poster.append(node('small','missingCover','封面加载失败'));
  }
  const limit=setTimeout(()=>{if(relay)stat.relay='超时';finish(false)},relay?10000:6500);
  img.onload=()=>finish(true);img.onerror=()=>finish(false);
  poster.append(img);
  if(!relay){img.src=url;return}
  platform.cover(url,ctrl.signal)
   .then(res=>{
    if(!res.ok){
     const code=res.headers.get('X-PGo-Cover')||'';
     stat.relay=/^(HTTP\d{3}|[a-zA-Z]{1,30})$/.test(code)?code:'请求失败';
     throw Error();
    }
    return res.blob();
   }).then(blob=>{
    if(done)return;
    objectUrl=URL.createObjectURL(blob);img.src=objectUrl;
   }).catch(()=>{if(!done){stat.relay||='连接失败';finish(false)}});
 }
 if(priority||typeof IntersectionObserver==='undefined'){attempt();return}
 poster.startCover=attempt;coverObserver.observe(poster);
}
const coverObserver=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
 for(const entry of entries){
  if(!entry.isIntersecting)continue;
  const p=entry.target;
  coverObserver.unobserve(p);
  if(p.isConnected)p.startCover?.();
  p.startCover=null;
 }
},{rootMargin:'220px'});
if(coverObserver)new MutationObserver(records=>{
 for(const rec of records)for(const el of rec.removedNodes){
  if(el.nodeType!==1||el.isConnected)continue;
  for(const p of [el,...el.querySelectorAll('.poster')]){
   if(p.coverStat){coverObserver.unobserve(p);p.cancelCover?.()}
  }
 }
}).observe(document.body,{childList:true,subtree:true});
function mediaReport(){
 const stats=Array.from(document.querySelectorAll('#grid .poster'),p=>p.coverStat).filter(Boolean);
 const counts={},hosts=new Set();
 for(const s of stats){
  counts[s.state]=(counts[s.state]||0)+1;
  for(const h of s.hosts)hosts.add(h);
 }
 const relay={};for(const s of stats)if(s.relay)relay[s.relay]=(relay[s.relay]||0)+1;
 const loaded=stats.filter(s=>s.state==='成功');
 const avg=loaded.length?Math.round(loaded.reduce((sum,s)=>sum+s.elapsed,0)/loaded.length)+'ms':'—';
 return ['列表耗时 '+(listElapsed??(Date.now()-listStarted))+'ms','隐私模式'+(prefs.private?'开':'关'),
  '列表封面 '+(Object.entries(counts).map(([k,v])=>k+v).join('/')||'无'),
  '本地重试 '+(Object.entries(relay).map(([k,v])=>k+'×'+v).join('/')||'无'),
  '使用备用 '+stats.filter(s=>s.tries>1).length,'成功平均 '+avg,'图片域 '+([...hosts].join(',')||'无'),
  '最近嵌入页 '+lastPlayer].join(' · ');
}
