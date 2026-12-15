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
 window.pgoPreview=(poster,item)=>{
  const frames=item.covers?.previews;
  if(!Array.isArray(frames)||frames.length<2)return;
  let holdTimer=0,stepTimer=0,ctrl=null,frameImg=null,bar=null,fill=null,blobUrl='',idx=0,running=false,suppressClick=false,touchStart=null;
  function stop(){
   clearTimeout(holdTimer);clearTimeout(stepTimer);holdTimer=stepTimer=0;
   ctrl?.abort();ctrl=null;
   if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=''}
   frameImg?.remove();frameImg=null;
   bar?.remove();bar=fill=null;
   poster.classList.remove('previewing');
   running=false;
  }
  async function showFrame(url){
   if(!running||!poster.isConnected||prefs.private){stop();return}
   ctrl?.abort();const cur=ctrl=new AbortController();
   let nextBlob='';
   try{
    let src=url;
    if(platform.relay()&&typeof URL.createObjectURL==='function'){
     const res=await platform.cover(url,cur.signal,false);
     if(!res.ok||cur.signal.aborted)return;
     nextBlob=URL.createObjectURL(await res.blob());
     src=nextBlob;
    }
    const ok=await new Promise(resolve=>{
     const probe=new Image();
     cur.signal.onabort=probe.onerror=()=>resolve(false);
     probe.onload=()=>resolve(probe.naturalWidth>=16&&probe.naturalHeight>=16);
     probe.src=src;
    });
    if(!ok||cur.signal.aborted||!running||!poster.isConnected){
     if(nextBlob)URL.revokeObjectURL(nextBlob);return;
    }
    if(blobUrl)URL.revokeObjectURL(blobUrl);
    blobUrl=nextBlob;
    if(!frameImg){frameImg=new Image();frameImg.alt='';frameImg.className='previewFrame';poster.append(frameImg)}
    frameImg.src=src;
    if(fill)fill.style.width=((idx+1)/frames.length*100)+'%';
   }catch{if(nextBlob)URL.revokeObjectURL(nextBlob)}
  }
  function start(){
   if(running||prefs.private||!poster.isConnected)return;
   running=true;idx=0;
   poster.classList.add('previewing');
   bar=node('div','previewBar','');fill=node('i','','');bar.append(fill);poster.append(bar);
   const tick=()=>{
    if(!running||!poster.isConnected||prefs.private){stop();return}
    showFrame(frames[idx]);
    idx=(idx+1)%frames.length;
    stepTimer=setTimeout(tick,550);
   };
   tick();
  }
  poster.addEventListener('pointerenter',e=>{
   if(e.pointerType!=='mouse'||prefs.private)return;
   clearTimeout(holdTimer);holdTimer=setTimeout(start,320);
  });
  poster.addEventListener('pointerleave',stop);
  poster.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')stop()});
  poster.addEventListener('touchstart',e=>{
   if(e.touches.length!==1||prefs.private)return;
   const t=e.touches[0];touchStart=[t.clientX,t.clientY];suppressClick=false;
   clearTimeout(holdTimer);
   holdTimer=setTimeout(()=>{suppressClick=true;start()},420);
  },{passive:true});
  poster.addEventListener('touchmove',e=>{
   if(!touchStart||!e.touches.length)return;
   const t=e.touches[0];
   if(Math.hypot(t.clientX-touchStart[0],t.clientY-touchStart[1])>10){touchStart=null;stop()}
  },{passive:true});
  poster.addEventListener('touchend',()=>{touchStart=null;stop()});
  poster.addEventListener('touchcancel',()=>{touchStart=null;suppressClick=false;stop()});
  poster.addEventListener('click',e=>{
   if(suppressClick){suppressClick=false;e.preventDefault();e.stopPropagation()}
  },true);
 };
})();
