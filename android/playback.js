// The native player occupies the WebView's stage; only send position and video IDs.
(()=>{
 let serial=0,session,raf=0,previous='',suspended=false;
 let firstAt=0,frameLabel='',lastPrime='',running=false,heldWarm=false;
 const send=(action,extra={})=>platform.playback({action,serial,...extra});
 function prime(){
  const data={site:sites.get().id,enabledSites:sites.ids.filter(id=>sites.allowed(id)&&sites.get(id).capabilities.nativePlayback),
   private:!!prefs.private,warmNext:prefs.warmNext!==false};
  const signature=JSON.stringify(data);
  if(signature===lastPrime)return;
  lastPrime=signature;
  send('prime',data).catch(()=>{if(signature===lastPrime)lastPrime=''});
 }
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&!document.body.classList.contains('locked')){lastPrime='';prime()}
 });
 function layout(){
  raf=0;if(!session)return;
  const r=stage.getBoundingClientRect();
  const cl=document.body?.classList;
  const portfolio=cl?.contains?.('vPortfolioOpen')?1:cl?.contains?.('vPortfolioCollapsed')?2:0;
  const box={x:r.left,y:r.top,w:r.width,h:r.height,viewport:innerWidth,mini,vertical:!!cl?.contains?.('verticalMode'),portfolio,
    visible:!document.querySelector('dialog[open]')&&r.bottom>0&&r.top<innerHeight&&r.width>0};
  const key=JSON.stringify(box);
  if(key!==previous){previous=key;send('layout',box).catch(()=>{previous=''})}
 }
 function schedule(){if(session&&!raf)raf=requestAnimationFrame(layout)}
 window.addEventListener('scroll',schedule,{passive:true});
 window.addEventListener('resize',schedule);
 document.addEventListener('visibilitychange',schedule);
 new ResizeObserver(schedule).observe(stage);
 new MutationObserver(schedule).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','class','hidden']});
 const toggle=node('button','miniIconBtn','');
 const playSvg='<svg viewBox="0 0 24 24"><path d="M7 4.5L19.5 12L7 19.5Z" fill="currentColor" stroke="none"/></svg>';
 const pauseSvg='<svg viewBox="0 0 24 24"><path d="M6.5 4.5H10.5V19.5H6.5ZM13.5 4.5H17.5V19.5H13.5Z" fill="currentColor" stroke="none"/></svg>';
 function setToggleIcon(playingNow){
  toggle.innerHTML=playingNow?pauseSvg:playSvg;
  toggle.setAttribute('aria-label',playingNow?'暂停':'播放');
 }
 setToggleIcon(true);
 $('#miniNext').before(toggle);toggle.hidden=true;
 toggle.onclick=()=>send('toggle');
 function close(keepWarm){
  if(!session){
   // The previous player may have stopped before the EP status check completed.
   if(heldWarm&&!keepWarm){heldWarm=false;send('close').catch(()=>{})}
   return;
  }
  heldWarm=!!keepWarm;
  window.pgoWarm?.stop(keepWarm);session=null;suspended=false;toggle.hidden=true;previous='';send('close',keepWarm?{keepWarm:true}:{}).catch(()=>{});
 }
 function open(r,requestedAt=Date.now()){
  close(true);suspended=false;serial++;session=r;lastPlayer='原生解析中';
  firstAt=requestedAt;frameLabel='';running=heldWarm=false;
  if(['eporner','xv','jable','missav'].includes(r.site)){
   $('#detailState').textContent=sites.get(r.site).shortName+' · 正在准备原生播放';
  }
  stage.replaceChildren(node('small','','正在解析视频…'));msg.textContent=lastPlayer;
  const token=serial;
  const position=watchLog.begin(token,r.page);
  const vertical=!!document.body?.classList?.contains?.('verticalMode');
  const isPriv=typeof prefs!=='undefined'&&!!prefs?.private;
  const cover=!isPriv&&typeof currentItem!=='undefined'&&currentItem?.page===r.page?(currentItem.thumb||currentItem.cover||''):'';
  const publicItem=!isPriv&&typeof currentItem!=='undefined'&&currentItem?.page===r.page?currentItem:null;
  const title=publicItem?.title||'';
  const author=typeof publicItem?.author==='string'?publicItem.author:publicItem?.author?.value||'';
  const tapSeekSec=typeof prefs!=='undefined'&&Number(prefs?.vTapSeek)||10;
  const dblSeekSec=typeof prefs!=='undefined'&&Number(prefs?.vDblSeek)||30;
  const bgPlay=typeof prefs!=='undefined'&&!!prefs?.bgPlay;
  const bgMask=typeof prefs!=='undefined'&&prefs?.bgMask||'follow';
  const bgNoisyPause=typeof prefs==='undefined'||prefs?.bgNoisyPause!==false;
  const bgAudioFocus=typeof prefs==='undefined'||prefs?.bgAudioFocus!==false;
  const autoPip=typeof prefs!=='undefined'&&!!prefs?.autoPip;
  send('open',{site:r.site||'ph',id:r.site?sites.get(r.site).videoKey(r.page):videoKey(r.page),position,vertical,private:isPriv,cover,title,author,tapSeekSec,dblSeekSec,bgPlay,bgMask,bgNoisyPause,bgAudioFocus,autoPip}).then(result=>{
   if(result.error)failed(token,'open');
  }).catch(()=>failed(token,'bridge'));
  if(['eporner','xv','jable','missav'].includes(r.site))window.pgoVertical?.useNative?.(r.uid);
  layout();
 }
 function failed(token,reason){
  if(!session||token!==serial)return;
  const r=session;close();
  lastPlayer='原生播放失败';msg.textContent=lastPlayer;
  if(r.site==='eporner'||r.site==='xv'){
   const site=sites.get(r.site);
   if(!playing||currentItem?.uid!==r.uid||!sites.allowed(r.site)||site.removed?.has(r.siteId))return;
   const code=typeof reason==='string'&&/^[a-z0-9_-]{1,40}$/i.test(reason)?' ('+reason+')':'';
   const fallback=site.shortName+' 原生失败'+code+'，回退网页 · ';
   stage.replaceChildren();
   webPlayer(r,true,fallback);
   return;
  }
  const box=node('div','playbackError','');
  box.append(node('div','','原生播放失败，请重试或选择网页播放。'));
  const retry=node('button','primary','重试'),web=node('button','','网页播放（可能有广告）');
  retry.onclick=()=>{if(!r.site||sites.allowed(r.site))open(r)};web.onclick=()=>{stage.replaceChildren();webPlayer(r)};
  box.append(retry);
  if(!r.site||sites.allowed(r.site)&&sites.get(r.site).capabilities.embed&&r.url)box.append(web);
  else box.children[0].textContent='原生播放失败，暂无可用网页播放器。';
  if(r.site&&!sites.allowed(r.site))retry.disabled=true;
  stage.replaceChildren(box);
 }
 function firstFrame(token,totalMs,mode){
  if(!session||token!==serial||frameLabel||!Number.isFinite(totalMs))return;
  const path=({prebuffer:'预缓冲',warm:'预解析',resolve:'实时解析',cache:'地址缓存'})[mode]||'原生';
  const label=sites.get(session.site||'ph').shortName;
  frameLabel=label+' Media3 · 首帧 '+Math.max(0,Date.now()-firstAt)+'ms · 原生耗时 '+Math.max(0,Math.round(totalMs))+'ms · '+path;
  lastPlayer=frameLabel;
  if(['eporner','xv','jable','missav'].includes(session.site))$('#detailState').textContent=label+' · 原生播放';
 }
 function state(token,on){
  if(!session||token!==serial)return;
  lastPlayer=frameLabel||'Media3';msg.textContent='原生播放 · Media3';
  toggle.hidden=false;setToggleIcon(on);
 }
 function suspend(){
  if(!session)return;
  suspended=true;send('suspend').catch(()=>{});
 }
 function resume(){
  if(!session)return;
  suspended=false;previous='';send('resume').catch(()=>{});layout();
 }
 window.pgoVideo={prime,firstFrame,isNative:()=>!!session,isRunning:()=>!!session&&running,
  warm:(id,site='ph')=>send('warm',{id,site}).catch(()=>{}),
  preload:(ids,site='ph')=>send('preload',{ids,site}).catch(()=>{}),
  suspend,resume,isSuspended:()=>!!session&&suspended,
  running:(token,on)=>{
   if(!session||token!==serial)return;
   running=!!on;
   if(!on){window.pgoWarm?.pause();return}
   if(document.body?.classList?.contains?.('verticalMode'))window.pgoVertical?.onPlaying?.(session.uid);
   else window.pgoWarm?.playing();
  },
  forget:watchLog.forget,open,close,failed,state,progress:watchLog.progress,expand:()=>setMini(false),layout,
  vmeta:meta=>send('vmeta',meta).catch(()=>{}),
  vprefs:p=>{prime();return send('vprefs',p).catch(()=>{})},
  vdiag:()=>send('vdiag').catch(()=>({})),
  verticalAction:act=>window.pgoVertical?.action?.(act),
  verticalPortfolio:act=>window.pgoVertical?.portfolioAction?.(act),
  verticalImmersive:on=>{document.body?.classList?.toggle?.('vImmersive',!!on)},
  verticalExit:()=>window.pgoVertical?.exit?.(),
  verticalSwipe:dir=>window.pgoVertical?.swipe?.(dir),
  verticalLike:()=>window.pgoVertical?.doubleLike?.(),
  mediaNav:dir=>{
   if(document.body?.classList?.contains?.('verticalMode')){window.pgoVertical?.swipe?.(dir==='prev'?'prev':'next');return}
   if(dir==='prev')$('#previousVideo')?.click();
   else $('#nextVideo')?.click();
  }};
})();
