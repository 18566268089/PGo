;(()=>{
 const pending=[],known=new Map();
 let active=0,pauseDetails=0;
 function pump(){
  while(active<4&&pending.length){
   const job=pending.shift();
   if(!job.poster.isConnected)continue;
   active++;
   load(job).finally(()=>{active--;pump()});
  }
 }
 window.pgoCovers=(poster,item,source,stat)=>{
  pending.push({poster,item,source,stat});pump();
 };
 async function load({poster,item,source,stat}){
  const started=Date.now(),ctrl=new AbortController(),signal=ctrl.signal;
  poster.cancelCover=()=>ctrl.abort();
  stat.state='加载中';stat.tries=0;
  const urls=[...new Set([known.get(item.page),...source.urls].filter(Boolean))];
  async function attempt(url,native=true){
   if(signal.aborted||!poster.isConnected)return false;
   stat.tries++;
   const img=new Image(),task=new AbortController(),cancel=()=>task.abort();
   signal.addEventListener('abort',cancel);
   const timer=setTimeout(cancel,native?9500:4800);
   let blob;
   try{
    if(native){
     const res=await platform.cover(url,task.signal,!prefs.private&&prefs.diskCovers!==false);
     if(!res.ok){
      const code=res.headers.get('X-PGo-Cover')||'';
      stat.relay=/^(HTTP\d{3}|[a-zA-Z]{1,30})$/.test(code)?code:'请求失败';
      return false;
     }
     blob=URL.createObjectURL(await res.blob());
    }
    if(task.signal.aborted)return false;
    const valid=await new Promise(resolve=>{
     task.signal.onabort=img.onerror=()=>resolve(false);
     img.onload=()=>resolve(img.naturalWidth>=16&&img.naturalHeight>=16);
     img.alt='';img.src=blob||url;
    });
    if(!valid||!poster.isConnected||signal.aborted){
     img.removeAttribute('src');if(native)stat.relay='解码失败';return false;
    }
    poster.append(img);poster.title='';item.thumb=url;
    if(native)stat.relay='成功';
    stat.state='成功';
    known.set(item.page,url);
    if(known.size>256)known.delete(known.keys().next().value);
    return true;
   }catch{if(native)stat.relay=task.signal.aborted?'超时':'连接失败';return false}
   finally{
    clearTimeout(timer);signal.removeEventListener('abort',cancel);
    if(blob)URL.revokeObjectURL(blob);
   }
  }
  try{
   for(const url of urls){
    if(await attempt(url))return;
    if(['HTTP429','dns','tls','超时','timeout'].includes(stat.relay))break;
   }
   if(urls.length&&stat.relay!=='HTTP429'&&await attempt(urls[0],false))return;
   if(!signal.aborted&&Date.now()>=pauseDetails&&stat.relay!=='HTTP429'){
    const timeout=setTimeout(()=>ctrl.abort(),8500);
    let data;
    try{data=await platform.feed(new URLSearchParams({kind:'detail',value:videoKey(item.page)}),signal)}
    finally{clearTimeout(timeout)}
    if(/429/.test(data.error))pauseDetails=Date.now()+60000;
    const d=data.video?.video||data.video||data.videos?.[0]?.video||data.videos?.[0]||data.data?.video;
    if(d&&(!d.url||route(d.url.replace(/^http:/,'https:')).page===item.page)){
     const fresh=coverSources(d);
     stat.hosts=[...new Set([...stat.hosts,...fresh.hosts])];
     for(const url of fresh.urls){
      if(!urls.includes(url)&&await attempt(url))return;
      if(stat.relay==='HTTP429')break;
     }
    }
   }
  }catch{stat.relay||='详情失败'}
  finally{stat.elapsed=Date.now()-started;poster.cancelCover=null}
  if(!poster.isConnected)return;
  stat.state='失败';poster.title=stat.relay||'无可用封面';
  const retry=node('b','coverRetry','封面加载失败 · 重试');
  retry.onclick=e=>{
   e.stopPropagation();retry.remove();stat.relay='';stat.state='等待';
   window.pgoCovers(poster,item,source,stat);
  };
  poster.append(retry);
 }
})();
