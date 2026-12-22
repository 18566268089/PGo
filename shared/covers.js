;(()=>{
 const pending=[],known=new Map(),running=new Set(),previews=new Set(),cropCache=new Map();
 let active=0,pauseDetails=0,cropCanvas=null,cropCtx=null;
 function detectLetterbox(img,url){
  if(cropCache.has(url))return cropCache.get(url);
  let box=null;
  try{
   const w=img.naturalWidth,h=img.naturalHeight;
   if(w>=32&&h>=24&&typeof document!=='undefined'&&document.createElement){
    const sw=64,sh=Math.max(24,Math.min(64,Math.round(64*h/w)));
    if(!cropCanvas){cropCanvas=document.createElement('canvas');cropCtx=cropCanvas.getContext?.('2d',{willReadFrequently:true})}
    if(cropCtx){
     cropCanvas.width=sw;cropCanvas.height=sh;
     cropCtx.drawImage(img,0,0,sw,sh);
     const data=cropCtx.getImageData(0,0,sw,sh).data;
     const isDark=(x,y)=>{const i=(y*sw+x)*4;return data[i]<=16&&data[i+1]<=16&&data[i+2]<=16};
     const rowDark=y=>{
      const x0=Math.floor(sw*0.1),x1=Math.ceil(sw*0.9);let dark=0,total=0;
      for(let x=x0;x<x1;x++){total++;if(isDark(x,y))dark++}
      return total>0&&dark/total>=0.94;
     };
     const colDark=x=>{
      const y0=Math.floor(sh*0.1),y1=Math.ceil(sh*0.9);let dark=0,total=0;
      for(let y=y0;y<y1;y++){total++;if(isDark(x,y))dark++}
      return total>0&&dark/total>=0.94;
     };
     const maxY=Math.floor(sh*0.30),maxX=Math.floor(sw*0.26);
     let top=0,bottom=sh-1,left=0,right=sw-1;
     while(top<maxY&&rowDark(top))top++;
     while(bottom>sh-1-maxY&&rowDark(bottom))bottom--;
     while(left<maxX&&colDark(left))left++;
     while(right>sw-1-maxX&&colDark(right))right--;
     const hasV=top>0||bottom<sh-1,hasH=left>0||right<sw-1;
     if(hasV||hasH){
      const y0=top>0?(top+1)/sh:0;
      const y1=bottom<sh-1?bottom/sh:1;
      const x0=left>0?(left+1)/sw:0;
      const x1=right<sw-1?right/sw:1;
      const cw=x1-x0,ch=y1-y0;
      if(cw>=0.48&&ch>=0.45&&(1-cw>=0.04||1-ch>=0.04)){
       let lit=0,samples=0;
       for(let y=Math.max(0,top+1);y<=Math.min(sh-1,bottom-1);y+=3){
        for(let x=Math.max(0,left+1);x<=Math.min(sw-1,right-1);x+=4){
         samples++;if(!isDark(x,y))lit++;
        }
       }
       if(samples>0&&lit/samples>=0.12)box={x0,y0,x1,y1};
      }
     }
    }
   }
  }catch{box=null}
  cropCache.set(url,box);
  if(cropCache.size>512)cropCache.delete(cropCache.keys().next().value);
  return box;
 }
 function fitCoverImage(img,poster,url){
  const box=detectLetterbox(img,url);
  if(!box)return;
  const rImg=img.naturalWidth/img.naturalHeight;
  const rBox=poster.clientWidth>0&&poster.clientHeight>0?poster.clientWidth/poster.clientHeight:16/9;
  const cw=box.x1-box.x0,ch=box.y1-box.y0;
  const rContent=rImg*(cw/ch);
  let wPct,hPct,leftPct,topPct;
  if(rContent>=rBox){
   hPct=100/ch;
   wPct=hPct*(rImg/rBox);
   topPct=-box.y0*hPct;
   leftPct=50-((box.x0+box.x1)/2)*wPct;
  }else{
   wPct=100/cw;
   hPct=wPct*(rBox/rImg);
   leftPct=-box.x0*wPct;
   topPct=50-((box.y0+box.y1)/2)*hPct;
  }
  img.style.objectFit='fill';
  img.style.maxWidth='none';
  img.style.width=wPct.toFixed(3)+'%';
  img.style.height=hPct.toFixed(3)+'%';
  img.style.left=leftPct.toFixed(3)+'%';
  img.style.top=topPct.toFixed(3)+'%';
  img.style.right='auto';
  img.style.bottom='auto';
 }
 function pump(){
  while(active<4&&pending.length){
   const job=pending.shift();
   if(!job.poster.isConnected)continue;
   active++;
   load(job).finally(()=>{active--;pump()});
  }
 }
 window.pgoCovers=(poster,item,source,stat)=>{
  if(sites.allowed(item.site||'ph')){pending.push({poster,item,source,stat});pump()}
 };
 window.pgoCovers.cancelBrowse=()=>{
  pending.length=0;
  for(const ctrl of running)ctrl.abort();
  running.clear();
  for(const stop of previews)stop();
 };
 async function load({poster,item,source,stat}){
  const started=Date.now(),ctrl=new AbortController(),signal=ctrl.signal;
  running.add(ctrl);poster.cancelCover=()=>ctrl.abort();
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
     const res=await platform.cover(url,task.signal,item.site!=='eporner'&&!prefs.private&&prefs.diskCovers!==false);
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
    fitCoverImage(img,poster,url);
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
   if(item.site==='eporner'||item.site==='jable'||item.site==='missav')return;
   if(item.site!=='xv'&&urls.length&&stat.relay!=='HTTP429'&&await attempt(urls[0],false))return;
   if(item.site!=='xv'&&!signal.aborted&&Date.now()>=pauseDetails&&stat.relay!=='HTTP429'){
    const timeout=setTimeout(()=>ctrl.abort(),8500);
    let data;
    try{data=await sites.get(item.site).getDetail(sites.get(item.site).videoKey(item.page),signal)}
    finally{clearTimeout(timeout)}
    if(signal.aborted)return;
    if(/429/.test(data.error))pauseDetails=Date.now()+60000;
    const d=sites.get(item.site).detailVideo(data,item.page);
    if(d){
     const fresh=coverSources(d);
     stat.hosts=[...new Set([...stat.hosts,...fresh.hosts])];
     for(const url of fresh.urls){
      if(!urls.includes(url)&&await attempt(url))return;
      if(stat.relay==='HTTP429')break;
     }
    }
   }
  }catch{stat.relay||='详情失败'}
  finally{running.delete(ctrl);stat.elapsed=Date.now()-started;poster.cancelCover=null}
  if(!poster.isConnected||signal.aborted)return;
  stat.state='失败';poster.title=stat.relay||'无可用封面';
  const retry=node('b','coverRetry','封面加载失败 · 重试');
  retry.onclick=e=>{
   e.stopPropagation();retry.remove();stat.relay='';stat.state='等待';
   window.pgoCovers(poster,item,source,stat);
  };
  poster.append(retry);
 }
 const previewCache=new Map();
 window.pgoPreview=(poster,item)=>{
  if((item.site==='xv'||item.site==='jable'||item.site==='missav')&&!(item.covers?.previews?.length>=2))return;
  if(!item?.page)return;
  let holdTimer=0,stepTimer=0,ctrl=null,frameImg=null,previewVid=null,bar=null,fill=null,badge=null,blobUrl='',idx=0,running=false,scrubbing=false,suppressClick=false,touchStart=null,sessionId=0;
  function getFrames(){
   const cached=previewCache.get(item.page);
   const list=cached?.frames||item.covers?.previews||[];
   return Array.isArray(list)?list:[];
  }
  function getVideo(){
   if(item.site==='eporner'||item.site==='xv'||item.site==='jable'||item.site==='missav')return '';
   const cached=previewCache.get(item.page);
   return cached?.video||item.previewVideo||'';
  }
  function stop(){
   previews.delete(stop);sessionId++;
   clearTimeout(holdTimer);clearTimeout(stepTimer);holdTimer=stepTimer=0;
   ctrl?.abort();ctrl=null;
   if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=''}
   frameImg?.remove();frameImg=null;
   if(previewVid){previewVid.pause();previewVid.removeAttribute('src');previewVid.load();previewVid.remove();previewVid=null}
   bar?.remove();bar=fill=null;
   badge?.remove();badge=null;
   poster.classList.remove('previewing');
   running=false;scrubbing=false;
  }
  async function ensureFrames(sid){
   let frames=getFrames();
   if(frames.length>=2||previewCache.has(item.page))return frames;
   if(Date.now()<pauseDetails||prefs.private)return frames;
   const fetchCtrl=new AbortController();
   ctrl=fetchCtrl;
   const t=setTimeout(()=>fetchCtrl.abort(),6000);
   try{
    if(item.site==='eporner'){
     // Request detail only after a deliberate hold, never on every list card.
     const detail=await sites.get(item.site).lookup(item.siteId,fetchCtrl.signal);
     if(fetchCtrl.signal.aborted||sid!==sessionId||prefs.private||!sites.allowed(item.site))return [];
     const result=detail.covers?.previews||[];
     if(item.covers)item.covers.previews=result;
     return result;
    }
    const data=await sites.get(item.site).getDetail(sites.get(item.site).videoKey(item.page),fetchCtrl.signal);
    if(fetchCtrl.signal.aborted||sid!==sessionId)return [];
    if(/429/.test(data?.error||''))pauseDetails=Date.now()+60000;
    const d=sites.get(item.site).detailVideo(data,item.page);
    if(d){
     const fresh=coverSources(d),vid=previewVideoUrl(d);
     frames=fresh.previews?.length>=2?fresh.previews:frames;
     previewCache.set(item.page,{frames,video:vid});
     if(previewCache.size>120)previewCache.delete(previewCache.keys().next().value);
     if(item.covers&&frames.length>1)item.covers.previews=frames;
     if(vid&&!item.previewVideo)item.previewVideo=vid;
    }else previewCache.set(item.page,{frames,video:''});
   }catch{}
   finally{clearTimeout(t);if(ctrl===fetchCtrl)ctrl=null}
   return sid===sessionId?frames:[];
  }
  async function showFrame(url,sid,frameIndex,total){
   if(!running||sid!==sessionId||!poster.isConnected||prefs.private)return false;
   ctrl?.abort();const cur=ctrl=new AbortController();
   const limit=setTimeout(()=>cur.abort(),5000);
   let nextBlob='';
   try{
    let src=url;
    if(platform.relay()&&typeof URL.createObjectURL==='function'){
     const res=await platform.cover(url,cur.signal,false);
     if(!res.ok||cur.signal.aborted||sid!==sessionId)return false;
     nextBlob=URL.createObjectURL(await res.blob());
     src=nextBlob;
    }
    const ok=await new Promise(resolve=>{
     const probe=new Image();
     cur.signal.onabort=probe.onerror=()=>resolve(false);
     probe.onload=()=>resolve(probe.naturalWidth>=16&&probe.naturalHeight>=16);
     probe.src=src;
    });
    if(!ok||cur.signal.aborted||!running||sid!==sessionId||!poster.isConnected){
     if(nextBlob)URL.revokeObjectURL(nextBlob);return false;
    }
    if(blobUrl)URL.revokeObjectURL(blobUrl);
    blobUrl=nextBlob;
    if(!frameImg){frameImg=new Image();frameImg.alt='';frameImg.className='previewFrame';poster.append(frameImg)}
    frameImg.src=src;
    if(fill&&total>0)fill.style.width=((frameIndex+1)/total*100)+'%';
    if(badge&&total>0)badge.textContent='预览 '+(frameIndex+1)+'/'+total;
    return true;
   }catch{if(nextBlob)URL.revokeObjectURL(nextBlob);return false}
   finally{clearTimeout(limit);if(ctrl===cur)ctrl=null}
  }
  function startFrames(sid,frames){
   if(!running||sid!==sessionId||frames.length<2){stop();return}
   idx=0;
   const loop=async()=>{
    if(!running||sid!==sessionId||!poster.isConnected||prefs.private){stop();return}
    if(!scrubbing){
     const curIdx=idx;
     idx=(idx+1)%frames.length;
     await showFrame(frames[curIdx],sid,curIdx,frames.length);
    }
    if(!running||sid!==sessionId)return;
    stepTimer=setTimeout(loop,520);
   };
   loop();
  }
  function tryVideo(sid,videoUrl,fallback){
   const v=previewVid=document.createElement('video');
   v.className='previewVideo';v.muted=true;v.loop=true;v.playsInline=true;v.autoplay=true;v.preload='auto';
   v.setAttribute('muted','');v.setAttribute('playsinline','');
   let settled=false;
   const fail=()=>{
    if(settled)return;settled=true;clearTimeout(wait);
    if(previewVid===v){v.pause();v.removeAttribute('src');v.load();v.remove();previewVid=null}
    if(running&&sid===sessionId)fallback();
   };
   const wait=setTimeout(fail,2800);
   v.onplaying=()=>{if(!settled&&sid===sessionId){settled=true;clearTimeout(wait);if(fill)fill.style.width='100%';if(badge)badge.textContent='动态预览'}};
   v.onerror=fail;
   v.ontimeupdate=()=>{if(fill&&Number.isFinite(v.duration)&&v.duration>0)fill.style.width=(v.currentTime/v.duration*100)+'%'};
   poster.append(v);
   v.src=videoUrl;
   v.play().catch(fail);
  }
  async function start(){
   if(running||prefs.private||prefs.previewMode==='off'||!poster.isConnected||!sites.allowed(item.site||'ph'))return;
   previews.add(stop);
   const sid=++sessionId;
   running=true;
   poster.classList.add('previewing');
   bar=node('div','previewBar','');fill=node('i','','');bar.append(fill);
   badge=node('b','previewBadge','预览加载中…');
   poster.append(bar,badge);
   let videoUrl=getVideo();
   let frames=getFrames();
   if(!videoUrl&&frames.length<2){
    frames=await ensureFrames(sid);
    videoUrl=getVideo();
   }
   if(!running||sid!==sessionId)return;
   if(videoUrl&&prefs.previewMode!=='frames'){
    tryVideo(sid,videoUrl,()=>startFrames(sid,getFrames()));
    return;
   }
   startFrames(sid,frames);
  }
  poster.addEventListener('contextmenu',e=>{if(!prefs.private&&prefs.previewMode!=='off')e.preventDefault()});
  poster.addEventListener('pointerenter',e=>{
   if(e.pointerType!=='mouse'||prefs.private||prefs.previewMode==='off')return;
   clearTimeout(holdTimer);holdTimer=setTimeout(start,300);
  });
  poster.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse'||!running||previewVid)return;
   const frames=getFrames();
   if(frames.length<2)return;
   const rect=poster.getBoundingClientRect();
   if(rect.width<=0)return;
   const ratio=Math.max(0,Math.min(0.999,(e.clientX-rect.left)/rect.width));
   const target=Math.floor(ratio*frames.length);
   scrubbing=true;
   if(target!==idx){idx=target;showFrame(frames[target],sessionId,target,frames.length)}
  });
  poster.addEventListener('pointerleave',stop);
  poster.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')stop()});
  poster.addEventListener('touchstart',e=>{
   if(e.touches.length!==1||prefs.private||prefs.previewMode==='off')return;
   const t=e.touches[0];touchStart=[t.clientX,t.clientY];suppressClick=false;
   clearTimeout(holdTimer);
   holdTimer=setTimeout(()=>{suppressClick=true;navigator.vibrate?.(12);start()},380);
  },{passive:true});
  poster.addEventListener('touchmove',e=>{
   if(!touchStart||!e.touches.length)return;
   const t=e.touches[0];
   if(Math.hypot(t.clientX-touchStart[0],t.clientY-touchStart[1])>18){touchStart=null;stop()}
  },{passive:true});
  poster.addEventListener('touchend',()=>{touchStart=null;if(running)stop();else clearTimeout(holdTimer)});
  poster.addEventListener('touchcancel',()=>{touchStart=null;clearTimeout(holdTimer);if(running)stop()});
  poster.addEventListener('click',e=>{
   if(suppressClick){suppressClick=false;e.preventDefault();e.stopPropagation()}
  },true);
 };
})();
