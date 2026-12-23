// WebView2 hosts an HWND for libmpv. Edge and missing native runtimes use HTML media.
window.pgoVideo=(()=>{
 let serial=0,active,prepared;
 let sequence=0,nativeToken=0,volume=1,muted=false;
 const base=(window.pgoMediaBase||new URL('media/',location.href).href)+'live/';
 const mediaKey=(site,id)=>site==='ph'?id:site+'/'+id;
 function durationHint(site,id){
  const item=currentItem;
  if(item?.uid!==site+':'+id||item.site!==site||item.siteId!==id)return 0;
  const seconds=parseDurationSec(item.duration)||parseDurationSec(item.raw?.duration);
  return seconds>0&&seconds<=31536000?seconds:0;
 }
 // Use a source-less video as a layout slot and a media event adapter. The existing
 // controls, hotkeys, watch statistics, feed and queue all follow the same events.
 function nativeSurface(v,source,failed,carry){
  const token=++nativeToken,body=document.body,viewer=$('#viewer');
  const audio=node('input','mpvVolume',''),badge=node('span','mpvBadge','libmpv');
  let closed=false,opened=false,ready=false,paused=carry.paused,ended=false,waiting=false,running=false;
  let position=source.start,duration=source.duration||NaN,rate=1,pollTimer,raf,previousRect,seekable=true;
  const seek=$('#seek'),clock=$('#clock');
  const seekGraceMs=1400;
  let drag=carry.drag,explicitSeek=carry.explicitSeek,nativeSeeking=false;
  let pendingSeek=explicitSeek?{target:position,deadline:performance.now()+seekGraceMs}:null;
  let knownDuration=source.duration,reportedDuration=false;
  let queued=Promise.resolve(),rectPending=false,playResolve,revision=0;
  const latest={};
  const loaded=new Promise(resolve=>playResolve=resolve);
  v.dataset.mpv=source.mode;
  v.controls=false;
  const emit=type=>v.dispatchEvent(new Event(type));
  const rpc=args=>platform.mpv({...args,token,seq:++sequence});
  const level=()=>muted?0:Math.round(volume*100);
  function timeLabel(time){
   const seconds=Math.max(0,Math.floor(time)),h=Math.floor(seconds/3600);
   const pad=n=>String(n).padStart(2,'0');
   return (h?h+':':'')+pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60);
  }
  // The preview belongs to this surface. Polls still measure actual watch time,
  // but never write a new slider value while a pointer is moving the thumb.
  function progress(){
   if(closed)return;
   const reason=!(duration>0)?'正在获取时长':!seekable?'当前流不支持跳转':'';
   seek.disabled=!!reason;
   if(!drag&&duration>0)seek.value=Math.round(position/duration*1000);
   const shown=drag?drag.target:position;
   const locating=!drag&&!reason&&(nativeSeeking||pendingSeek);
   const text=timeLabel(shown)+(duration>0?' / '+timeLabel(duration):'');
   // Keep the time label the same width during a drag so the track does not
   // shrink underneath the pointer as the preview is shown.
   clock.textContent=text+(reason?' · '+reason:locating?' · 定位中':'');
   seek.title=reason||text+(drag?' · 松开跳转':'');
   seek.setAttribute('aria-valuetext',seek.title);
   v.dataset.seekReason=reason;
  }
  function preview(){
   if(closed||seek.disabled)return;
   const target=duration*seek.value/1000;
   if(!drag){v.currentTime=target;return}
   drag.target=target;drag.changed=true;progress();
  }
  function finishDrag(commit,e){
   if(!drag||e?.pointerId!=null&&drag.id!==e.pointerId)return;
   const {target,changed}=drag;drag=null;
   if(commit&&changed&&!closed&&!seek.disabled)v.currentTime=target;
   else progress();
  }
  function rect(){
   const {x,y,width:w,height:h}=v.getBoundingClientRect(),vw=innerWidth,vh=innerHeight;
   const full=body.classList.contains('mpvFull'),mini=viewer.classList.contains('mini');
   const underHeader=!full&&!mini&&!body.classList.contains('deskFeedMode');
   const clipTop=Math.max(0,(underHeader?$('header').getBoundingClientRect().bottom:0)-y);
   const hidden=document.hidden||body.classList.contains('locked')||!!$('dialog:modal');
   let visible=ready&&!hidden&&v.isConnected&&w>0&&h>clipTop&&x<vw&&y<vh&&x+w>0&&y+h>0;
   // A child HWND would otherwise cover popovers, including search suggestions.
   if(visible&&!full){
    for(const el of document.querySelectorAll('#searchSuggest:not([hidden]),.deskMoreMenu:not([hidden]),.cardMenu:not([hidden])')){
     const r=el.getBoundingClientRect();
     if(r.width&&r.height&&r.left<x+w&&r.right>x&&r.top<y+h&&r.bottom>y){visible=false;break}
    }
   }
   return {x,y,w,h,vw,vh,visible,clipTop,full};
  }
  function send(action,value){
   // WebView2 dispatches work on a thread pool. Serialize controls and state reads,
   // so a late poll cannot revert a seek, mute or pause. Stop always takes priority.
   if(!opened||closed)return;
   const replace=action==='seek'||action==='speed'||action==='volume';
   const ticket=replace?(latest[action]=++revision):null;
   queued=queued.then(async()=>{
    if(closed||replace&&latest[action]!==ticket)return;
    const args={action,value};
    // A link can acquire a duration after its detail request completes. Use the
    // same serialized, per-token poll instead of racing a separate metadata RPC.
    if(action==='poll'){
     const hint=durationHint(source.site,source.id);
     args.duration=hint;
     if(hint&&hint!==knownDuration){
      knownDuration=hint;
      if(!reportedDuration){duration=hint;progress()}
     }
    }
    if(action==='rect'||action==='poll'){
     args.rect=rect();
     const key=JSON.stringify(args.rect);
     if(action==='rect'&&previousRect===key)return;
     previousRect=key;
    }
    const reading=revision,result=await rpc(args);
    if(closed)return;
    if(!result?.ok){failed(result?.error||'unavailable');return}
    if(action==='seek'&&ticket===latest.seek&&pendingSeek)pendingSeek.deadline=performance.now()+seekGraceMs;
    if(action==='poll'){
     if(reading===revision)apply(result);
     else if(result.click)click(result.click);
    }
   }).catch(()=>{if(!closed)failed('unavailable')});
   return queued;
  }
  function reposition(){
   if(closed||raf||rectPending||!opened)return;
   raf=requestAnimationFrame(()=>{
    raf=0;if(closed)return;
    rectPending=true;
    send('rect').finally(()=>{rectPending=false});
   });
  }
  function full(on){
   if(on&&viewer.classList.contains('mini'))setMini(false);
   body.classList.toggle('mpvFull',on);
   $('#full').textContent=on?'退出全屏':'全屏';
   reposition();
  }
  function click(action){
   if(action==='toggle'){
    if(body.classList.contains('dfClean')){body.classList.remove('dfClean');return}
    if(paused||ended)v.play();else v.pause();
   }else if(action==='fullscreen')full(!body.classList.contains('mpvFull'));
   else if(action==='wheelDown'||action==='wheelUp'){
    const deltaY=action==='wheelDown'?110:-110;
    if(body.classList.contains('deskFeedMode'))viewer.dispatchEvent(new WheelEvent('wheel',{deltaY,cancelable:true}));
    else if(!body.classList.contains('mpvFull'))window.scrollBy(0,deltaY);
   }
  }
  function apply(state){
   if(state.click)click(state.click);
   if(closed)return;
   if(state.seekMiss){
    pendingSeek=null;
    notify('暂时无法定位到该时间，已恢复当前播放进度');
   }
   nativeSeeking=!!state.seeking;
   if(pendingSeek&&(!ready||!state.ready||nativeSeeking))pendingSeek.deadline=performance.now()+seekGraceMs;
   if(nativeSeeking&&(running||waiting)){
    running=waiting=false;emit('seeking');
   }
   if(state.duration>0&&Number.isFinite(state.duration)){
    duration=state.duration;reportedDuration=true;
   }
   if(!state.ready){progress();return}
   const first=!ready;
   ready=true;
   v.dataset.route=state.route||(source.mode!=='mux'?'mp4':source.site==='ph'?'pipe':'hls');
   v.dataset.cacheOnly=state.cacheOnly||v.dataset.route==='pipe'?'1':'0';
   v.dataset.rebuilt=state.rebuilt?'1':'0';
   // A seek has been accepted before the decoder reports its new timestamp.
   // Ignore stale samples while reopening a pipe, and briefly after it is ready.
   if(pendingSeek&&!state.seeking&&(
    Math.abs(state.time-pendingSeek.target)<1.5||performance.now()>=pendingSeek.deadline
   ))pendingSeek=null;
   if(!state.seeking&&!pendingSeek&&!drag&&typeof state.seekable==='boolean')seekable=state.seekable;
   if(!pendingSeek&&!state.seeking&&Number.isFinite(state.time))position=Math.max(0,state.time);
   v.dataset.hw=state.hw?'1':'0';
   const label=state.hw?'libmpv · 硬解':'libmpv · 软解';
   if(badge.textContent!==label)badge.textContent=label;
   if(first){v.dataset.ready='1';emit('loadedmetadata');playResolve();reposition()}
   if(state.ended&&!pendingSeek&&!state.seeking&&!drag){
    if(!ended){running=false;ended=paused=true;emit('timeupdate');emit('ended')}
    return;
   }
   // Cache fills and pipe reconnects are bounded by the native seek operation.
   // Only ordinary playback starvation should arm the shorter stall timeout.
   if(!paused&&!ended&&!v.seeking){
    if(state.buffering&&!waiting){waiting=true;running=false;emit('waiting')}
    else if(!state.buffering&&!state.paused&&!running){waiting=false;running=true;emit('canplay');emit('playing')}
   }
   emit('timeupdate');
  }
  function changeVolume(){
   audio.value=String(level());audio.title='音量 '+audio.value+'%';
   send('volume',level());
  }
  Object.defineProperties(v,{
   pgoProgress:{value:progress},
   seeking:{get:()=>!!pendingSeek||nativeSeeking},
   duration:{get:()=>duration},readyState:{get:()=>ready?4:0},
   paused:{get:()=>paused},ended:{get:()=>ended},
   currentTime:{get:()=>position,set:t=>{
    if(!Number.isFinite(t)||closed||!seekable)return;
    explicitSeek=true;
    position=Math.max(0,Math.min(t,duration||Infinity));ended=running=waiting=false;
    pendingSeek={target:position,deadline:performance.now()+seekGraceMs};
    emit('seeking');send('seek',position);emit('timeupdate');
   }},
   playbackRate:{get:()=>rate,set:n=>{
    if(!Number.isFinite(n)||rate===n||closed)return;
    rate=n;send('speed',rate);emit('ratechange');
   }},
   volume:{get:()=>volume,set:n=>{if(!closed&&Number.isFinite(n)){volume=Math.min(1,Math.max(0,n));changeVolume()}}},
   muted:{get:()=>muted,set:n=>{if(!closed&&muted!==!!n){muted=!!n;changeVolume()}}},
   play:{value:()=>{
    if(!closed&&(paused||ended)){
     if(ended)v.currentTime=0;
     paused=false;send('pause',false);emit('play');
    }
    return loaded;
   }},
   pause:{value:()=>{
    if(closed||paused)return;
    running=waiting=false;paused=true;send('pause',true);emit('pause');
   }},
   requestFullscreen:{value:async()=>{if(!closed)full(!body.classList.contains('mpvFull'))}},
   requestPictureInPicture:{value:undefined}
  });
  const events=new AbortController(),opts={signal:events.signal,capture:true};
  const observer=new MutationObserver(reposition),size=new ResizeObserver(reposition);
  function start(){
   $('#pip').hidden=true;
   audio.type='range';audio.min=0;audio.max=100;audio.setAttribute('aria-label','音量');
   audio.oninput=()=>{muted=false;v.volume=Number(audio.value)/100};
   changeVolume();
   $('#full').before(audio);$('#toggle').before(badge);
   seek.oninput=preview;
   seek.addEventListener('pointerdown',e=>{
    if(drag||seek.disabled||e.button!==0)return;
    drag={id:e.pointerId,target:position,changed:false};
   },opts);
   window.addEventListener('pointerup',e=>finishDrag(true,e),opts);
   seek.addEventListener('change',()=>finishDrag(true),opts);
   window.addEventListener('pointercancel',e=>finishDrag(false,e),opts);
   window.addEventListener('blur',()=>finishDrag(false),{signal:events.signal});
   seek.addEventListener('keydown',e=>{
    if(seek.disabled||drag||e.altKey||e.ctrlKey||e.metaKey)return;
    const step=e.shiftKey?30:10;
    const target={ArrowLeft:position-step,ArrowRight:position+step,Home:0,End:duration}[e.key];
    if(!Number.isFinite(target))return;
    e.preventDefault();v.currentTime=target;
   },opts);
   if(drag&&duration>0)seek.value=Math.round(drag.target/duration*1000);
   progress();
   $('#toggle').textContent=paused?'播放':'暂停';
   size.observe(v);
   observer.observe(body,{subtree:true,attributes:true,attributeFilter:['class','open','style','hidden','data-page']});
   window.addEventListener('scroll',reposition,opts);
   window.addEventListener('resize',reposition,opts);
   document.addEventListener('visibilitychange',()=>send('rect'),opts);
   // Capture the initial mute/speed before the first native frame.
   queueMicrotask(async()=>{
    if(closed)return;
    opened=true;
    try{
     const reading=revision,args={...source,action:'open',start:position,explicitSeek,speed:rate,volume:level(),paused,rect:rect()};
     queued=rpc(args).then(state=>{
      if(closed)return;
      if(!state?.ok)failed(state?.error||'unavailable');else if(reading===revision)apply(state);
     }).catch(()=>{if(!closed)failed('unavailable')});
     await queued;
     const poll=async()=>{
      if(closed)return;
      await send('poll');
      if(!closed)pollTimer=setTimeout(poll,180);
     };
     if(!closed)poll();
    }catch{if(!closed)failed('unavailable')}
   });
  }
  function destroy(){
   if(closed)return;
   closed=true;clearTimeout(pollTimer);cancelAnimationFrame(raf);
   drag=pendingSeek=null;
   if(seek.oninput===preview){seek.oninput=null;seek.removeAttribute('title');seek.removeAttribute('aria-valuetext')}
   events.abort();observer.disconnect();size.disconnect();playResolve();
   if(opened)rpc({action:'stop'}).catch(()=>{});
   audio.remove();badge.remove();$('#pip').hidden=false;
   if(body.classList.contains('mpvFull'))full(false);
  }
  return {start,destroy,full,reposition,snapshot:()=>({paused,explicitSeek,drag})};
 }
 async function warm(id,site='ph'){
  if(prepared){
   clearTimeout(prepared.timer);prepared.video.removeAttribute('src');prepared.video.load();prepared=null;
  }
  if(!id||!sites.allowed(site)||prefs.private||prefs.warmNext===false||document.hidden)return;
  const adapter=sites.get(site),key=mediaKey(site,id);
  const video=document.createElement('video');video.preload='metadata';
  const next=prepared={key,video,timer:setTimeout(()=>warm(''),60000)};
  try{
   if(site==='jable'||site==='missav'){
   if(typeof adapter.getVideoMeta==='function')await adapter.getVideoMeta(id);
   return;
  }
  if(adapter.lookup)await adapter.lookup(id);
   if(next!==prepared||!sites.allowed(site)||adapter.removed?.has(id)||prefs.private||document.hidden)return;
   video.src=base+'mp4/'+key;
  }catch{if(next===prepared)warm('')}
 }
 function take(key){
  if(!prefs.private&&prepared?.key===key&&prepared.video.src&&!prepared.video.error){
   const {video,timer}=prepared;clearTimeout(timer);prepared=null;return video;
  }
  warm('');return document.createElement('video');
 }
 function close(keepWarm=false){
  const s=active;if(!s)return;
  window.pgoWarm?.stop(keepWarm);s.save?.(true);active=null;clearTimeout(s.timer);clearTimeout(s.stall);
  if(s.native)s.native.destroy();
  else if(s.video){s.video.pause();s.video.removeAttribute('src');s.video.load()}
 }
 function open(r,requestedAt=Date.now()){
  close();
  const token=++serial;let resume=watchLog.begin(token,r.page)/1000;
  const s=active={token};
  const site=sites.get(r.site||'ph'),id=site.videoKey(r.page);
  const key=mediaKey(site.id,id),portal=site.id!=='ph';
  const alive=()=>active===s;
  let duration=durationHint(site.id,id),carry={paused:false,explicitSeek:false,drag:null};
  let played=0,covered=0,since=null,speed=1,last=0;
  function sample(){
   if(since===null)return;
   const now=performance.now(),delta=now-since;
   played+=delta;covered+=delta*speed;since=now;
  }
  function play(mode,native=!!platform.mpv){
   // A prepared HTML element has already warmed the host's source cache.
   // Keep its src off the native surface to avoid a second media pipeline.
   if(native&&prepared)warm('');
   const v=s.video=!native&&mode==='mp4'?take(key):document.createElement('video');
   let startedMs,reported;
   const current=()=>alive()&&s.video===v;
   const streamMode=prefs.private&&mode!=='mux'?'private':mode;
   if(native){
    duration=durationHint(site.id,id)||duration;
    s.native=nativeSurface(v,{mode:streamMode,site:site.id,id,private:!!prefs.private,start:resume,
     duration},failed,carry);
   }else{v.controls=true;v.autoplay=true;v.playsInline=true}
   stage.replaceChildren(v);controls(v,true);
   speed=v.playbackRate||1;
   msg.textContent=lastPlayer=(native?'libmpv · ':'HTML5 · ')+(mode==='mp4'?'正在解析直接播放地址…':mode==='retry'?'正在重新连接…':'正在尝试分段播放…');
   const save=s.save=closing=>{
    if(!current()||!played&&since===null)return;
    sample();last=played;
    const length=Number.isFinite(v.duration)?v.duration:duration||parseDurationSec(currentItem?.duration)||0;
    const pos=v.ended||length&&v.currentTime>=length-4?0:v.currentTime;
    watchLog.progress(token,Math.round(pos*1000),Math.round(played),Math.round(covered),Math.round(length*1000),closing);
   };
   const suspend=()=>{if(current()){sample();since=null}};
   for(const event of ['waiting','seeking','pause','ended'])v.addEventListener(event,suspend);
   if(native)v.addEventListener('seeking',()=>{if(current())clearTimeout(s.stall)});
   v.onpause=()=>{if(current()){clearTimeout(s.stall);window.pgoWarm?.pause();save(false)}};
   v.onended=()=>{if(current()){clearTimeout(s.stall);window.pgoWarm?.pause();save(false)}};
   v.onwaiting=()=>{if(current()&&!v.paused&&v.readyState>=1){clearTimeout(s.stall);s.stall=setTimeout(failed,18000)}};
   v.oncanplay=()=>{if(current())clearTimeout(s.stall)};
   v.onratechange=()=>{if(current()){sample();speed=v.playbackRate}};
   function report(){
    const engine=native?'libmpv · '+(v.dataset.hw==='1'?'硬件解码':'软件解码'):'内置播放器';
    const route=native?' · '+(v.dataset.route==='pipe'?'管道分段流':v.dataset.rebuilt==='1'?'HLS · 本地重建索引':v.dataset.route==='hls'?'HLS':'MP4')+
     ' · '+(v.dataset.seekReason||(v.dataset.cacheOnly==='1'?'缓存跳转 · 未缓存位置需等待':'支持跳转')):
     mode!=='mux'?' · MP4':' · 分段流，跳转可能受限';
    if(reported===engine+route)return;
    reported=engine+route;
    msg.textContent=lastPlayer=reported+' · 起播 '+startedMs+'ms';
    if(portal)$('#detailState').textContent=site.shortName+' · '+lastPlayer;
   }
   v.ontimeupdate=()=>{
    if(!current())return;
    if(native&&startedMs!=null)report();
    sample();if(played-last>=5000)save(false);
   };
   v.onplaying=()=>{
    if(!current())return;
    clearTimeout(s.stall);window.pgoWarm?.playing();clearTimeout(s.timer);since=performance.now();speed=v.playbackRate;
    startedMs??=Math.max(0,Date.now()-requestedAt);
    report();
   };
   v.onloadedmetadata=()=>{
    if(!current())return;
    clearTimeout(s.timer);
    if(native)return;
    if(mode!=='mux'&&resume>2&&resume<v.duration-4)v.currentTime=resume;
    v.play().catch(()=>{if(current())msg.textContent='点击播放继续'});
   };
   function failed(reason){
    if(!current())return;
    clearTimeout(s.stall);clearTimeout(s.timer);suspend();save(false);s.video=null;
    window.pgoWarm?.pause();
    if(native){
     // An explicit rewind to 0 must replace a saved watch position, including
     // when the initial MP4 fails before the host has acknowledged the seek.
     resume=v.currentTime;
     carry=s.native.snapshot();
     if(v.duration>0&&v.duration<=31536000)duration=v.duration;
    }else if(v.currentTime>0)resume=v.currentTime;
    // A first decoded frame (e.g. while restoring a saved position) can precede
    // the first non-buffering sample. It still proves the direct stream worked.
    const decoded=played>0||native&&v.readyState>=1;
    const reconnect=decoded||!native&&(!v.error||v.error.code===2);
    if(native){s.native.destroy();s.native=null}
    else{v.removeAttribute('src');v.load()}
    if(!sites.allowed(site.id))return close();
    if(native&&reason==='unavailable'&&!(portal&&mode==='mux')){play(mode,false);return}
    if(portal){
     if(site.id==='jable'||site.id==='missav'){
      close();stage.replaceChildren();$('#controls').hidden=true;
      if(!sites.allowed(site.id)||currentItem?.uid!==r.uid)return;
      msg.textContent=lastPlayer=site.shortName+' · 播放失败，请检查网络或打开原页';
      $('#detailState').textContent=lastPlayer;
      const box=node('div','playbackError',''),retry=node('button','primary','重新播放');
      retry.onclick=()=>open(r);
      box.append(node('p','',site.displayName+' 原生流播放失败（可能触发 Cloudflare 或网络受限）。'),retry);
      stage.replaceChildren(box);return;
     }
     if(mode==='mp4'&&decoded){play('retry',native);return}
     if(native&&mode!=='mux'){play('mux',true);return}
     close();stage.replaceChildren();$('#controls').hidden=true;
     if(!sites.allowed(site.id)||currentItem?.uid!==r.uid)return;
     $('#detailState').textContent=site.shortName+' · 内置播放不可用，正在切换到官方播放器';
     webPlayer(r,true,native?'已切换官网 · libmpv 播放失败 · ':'内置播放不可用 · ');return;
    }
    if(mode==='mp4'&&reconnect){play('retry',native);return}
    if(mode!=='mux'&&(native||!played)){play('mux',native);return}
    $('#controls').hidden=true;
    msg.textContent=lastPlayer=(native?'libmpv':'HTML5')+' · 内置播放不可用';
    const box=node('div','playbackError',''),retry=node('button','primary','重新播放'),web=node('button','','网页播放（可能有广告）');
    retry.onclick=()=>open(r);web.onclick=()=>{close();stage.replaceChildren();webPlayer(r)};
    box.append(node('p','','未能直接播放。分段流需要 yt-dlp 和 FFmpeg，可在下载中心检查。'),retry,web);
    stage.replaceChildren(box);
   }
   v.onerror=failed;s.timer=setTimeout(failed,mode==='mux'?46000:21000);
   if(native)s.native.start();
   else if(!v.src)v.src=base+streamMode+'/'+key;
   else if(v.readyState>=1)v.onloadedmetadata();
  }
  play(site.id==='jable'||site.id==='missav'?'mux':'mp4');
 }
 window.addEventListener('pagehide',()=>close());
 return {open,close,warm,isNative:()=>!!active?.video,exitFull:()=>active?.native?.full(false),
  suspend(){if(active?.video){active.video.pause();active.native?.reposition()}},
  resume(){active?.native?.reposition()},
  forget:()=>{watchLog.forget();warm('')}};
})();
