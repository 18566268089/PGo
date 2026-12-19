// WebView2 and Edge use the same media element and the host's loopback stream.
window.pgoVideo=(()=>{
 let serial=0,active,prepared;
 const base=(window.pgoMediaBase||new URL('media/',location.href).href)+'live/';
 function warm(id){
  if(prepared){
   clearTimeout(prepared.timer);prepared.video.removeAttribute('src');prepared.video.load();prepared=null;
  }
  if(!id)return;
  const video=document.createElement('video');video.preload='metadata';
  prepared={id,video,timer:setTimeout(()=>warm(''),90000)};
  video.src=base+'mp4/'+id;
 }
 function take(id){
  if(prepared?.id===id&&!prepared.video.error){
   const {video,timer}=prepared;clearTimeout(timer);prepared=null;return video;
  }
  warm('');return document.createElement('video');
 }
 function close(){
  const s=active;if(!s)return;
  window.pgoWarm?.stop();s.save?.(true);active=null;clearTimeout(s.timer);clearTimeout(s.stall);
  if(s.video){s.video.pause();s.video.removeAttribute('src');s.video.load()}
 }
 function open(r){
  close();
  const token=++serial;let resume=watchLog.begin(token,r.page)/1000;
  const s=active={token};
  const id=sites.get(r.site||'ph').videoKey(r.page);
  const alive=()=>active===s;
  const duration=(currentItem?.duration||'').split(':').reduce((a,b)=>a*60+Number(b),0);
  let played=0,covered=0,since=null,speed=1,last=0;
  function sample(){
   if(since===null)return;
   const now=performance.now(),delta=now-since;
   played+=delta;covered+=delta*speed;since=now;
  }
  function play(mode){
   const v=s.video=mode==='mp4'?take(id):document.createElement('video');
   const current=()=>alive()&&s.video===v;
   v.controls=true;v.autoplay=true;v.playsInline=true;
   stage.replaceChildren(v);controls(v,true);
   msg.textContent=lastPlayer=mode==='mp4'?'正在解析直接播放地址…':mode==='retry'?'正在重新连接…':'正在尝试分段播放…';
   const save=s.save=closing=>{
    if(!current()||!played&&since===null)return;
    sample();last=played;
    const length=Number.isFinite(v.duration)?v.duration:duration||currentItem?.duration?.split(':').reduce((a,b)=>a*60+Number(b),0)||0;
    const pos=v.ended||length&&v.currentTime>=length-4?0:v.currentTime;
    watchLog.progress(token,Math.round(pos*1000),Math.round(played),Math.round(covered),Math.round(length*1000),closing);
   };
   const suspend=()=>{if(current()){sample();since=null}};
   for(const event of ['waiting','seeking','pause','ended'])v.addEventListener(event,suspend);
   v.onpause=()=>{if(current()){clearTimeout(s.stall);window.pgoWarm?.pause();save(false)}};
   v.onended=()=>{if(current()){clearTimeout(s.stall);window.pgoWarm?.pause();save(false)}};
   v.onwaiting=()=>{if(current()&&!v.paused&&v.readyState>=1){clearTimeout(s.stall);s.stall=setTimeout(failed,18000)}};
   v.oncanplay=()=>{if(current())clearTimeout(s.stall)};
   v.onratechange=()=>{if(current()){sample();speed=v.playbackRate}};
   v.ontimeupdate=()=>{if(current()){sample();if(played-last>=5000)save(false)}};
   v.onplaying=()=>{
    if(!current())return;
    clearTimeout(s.stall);window.pgoWarm?.playing();clearTimeout(s.timer);since=performance.now();speed=v.playbackRate;
    msg.textContent=lastPlayer=mode!=='mux'?'内置播放器 · MP4':'内置播放器 · 分段流，跳转可能受限';
   };
   v.onloadedmetadata=()=>{
    if(!current())return;
    clearTimeout(s.timer);
    if(mode!=='mux'&&resume>2&&resume<v.duration-4)v.currentTime=resume;
    v.play().catch(()=>{if(current())msg.textContent='点击播放继续'});
   };
   function failed(){
    if(!current())return;
    clearTimeout(s.stall);clearTimeout(s.timer);suspend();save(false);s.video=null;
    window.pgoWarm?.pause();
    if(v.currentTime>0)resume=v.currentTime;
    const reconnect=played>0||!v.error||v.error.code===2;
    v.removeAttribute('src');v.load();
    if(mode==='mp4'&&reconnect){play('retry');return}
    if(mode!=='mux'&&!played){play('mux');return}
    $('#controls').hidden=true;
    msg.textContent=lastPlayer='内置播放不可用';
    const box=node('div','playbackError',''),retry=node('button','primary','重新播放'),web=node('button','','网页播放（可能有广告）');
    retry.onclick=()=>open(r);web.onclick=()=>{close();stage.replaceChildren();webPlayer(r)};
    box.append(node('p','','未能直接播放。分段流需要 yt-dlp 和 FFmpeg，可在下载中心检查。'),retry,web);
    stage.replaceChildren(box);
   }
   v.onerror=failed;s.timer=setTimeout(failed,mode==='mp4'?21000:46000);
   if(!v.src)v.src=base+mode+'/'+id;
   else if(v.readyState>=1)v.onloadedmetadata();
  }
  play('mp4');
 }
 window.addEventListener('pagehide',()=>active?.save?.(true));
 return {open,close,warm,forget:()=>{watchLog.forget();warm('')}};
})();
