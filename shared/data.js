const labels={'categories[]':'分类','tags[]':'标签','stars[]':'出演者'};
function matches(v,f){
 const site=v.site??sites.get().id;
 if(site!==(f.site??sites.get().id))return false;
 if(site==='xv'&&(f.author||f.role==='author'||f.role==='channel')){
  return sites.ids.includes(site)&&sites.get(site).matchesPublisher(v,f);
 }
 if(site==='eporner'&&(f.author||f.role==='author'||f.role==='channel')){
  return sites.ids.includes(site)&&matchesSiteFollow(sites.get(site).owner(v.raw||v),f);
 }
 const key=s=>s.normalize('NFKC').trim().replace(/^@/,'').toLowerCase().replace(/[ _/+-]+/g,' ');
 if(f.author)return [owner(v)?.value||''].some(x=>key(x)===key(f.value));
 const target=key(f.value);
 const pool=f.kind==='categories[]'||f.kind==='tags[]'?[...names(v,'categories[]'),...names(v,'tags[]')]:names(v,f.kind);
 return pool.some(x=>key(x)===target);
}
async function request(args){
 const ctrl=new AbortController(),id=setTimeout(()=>ctrl.abort(),args.kind==='tags'?60000:18000);
 const untrack=args.kind==='detail'?()=>{}:sites.track(ctrl);
 try{
  if(args.page)return await readList(args,ctrl.signal);
  const site=sites.get(args.site);
  let data;
  switch(args.kind){
   case 'detail':data=await site.getDetail(args.value,ctrl.signal);break;
   case 'categories':data=await site.getCategories(ctrl.signal);break;
   case 'tags':data=await site.getTags(args.value,args.offset,ctrl.signal);break;
   default:throw Error('未知请求类型');
  }
  if(data.error)throw Error(String(data.error).slice(0,60));
  return data;
 }finally{untrack();clearTimeout(id)}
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
function lastPlaybackSummary(){
 if(lastPlayer==='未打开'||lastPlayer.startsWith('EP 核对视频状态')||lastPlayer.startsWith('EP 视频状态核对'))return '最近播放 '+lastPlayer;
 if(lastPlayer.includes('Media3')||lastPlayer.startsWith('原生')||lastPlayer.startsWith('libmpv'))return '最近原生播放 '+lastPlayer;
 if(lastPlayer.startsWith('内置播放器')||lastPlayer.startsWith('HTML5'))return '最近内置播放 '+lastPlayer;
 return '最近嵌入页 '+lastPlayer;
}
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
  lastPlaybackSummary()].join(' · ');
}
