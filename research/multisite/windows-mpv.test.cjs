// Real Windows document with a local WebView2 message mock. All remote access
// is disabled by CSP. The native executable tests libmpv separately with test-clip.mp4.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const cmd=process.argv.includes('--release')?
 '$assembly=[Reflection.Assembly]::LoadFile((Resolve-Path dist/PGo.exe).Path); $reader=[IO.StreamReader]::new($assembly.GetManifestResourceStream("page")); $reader.ReadToEnd()':
 '. ./bundle.ps1; Get-PGoPage Windows';
const source=execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; '+cmd],{encoding:'utf8',maxBuffer:4000000});
function mock(){
 window.pgoMediaBase='http://127.0.0.1/mock/media/';
 window.nativeCalls=[];
 const bridge=new EventTarget();
 const status={ok:true,ready:true,time:5,duration:180,paused:false,hw:true};
 window.nativeStatus=status;
 function handle(op,a){
  if(op==='mpv'){
   nativeCalls.push(a);
   if(a.action==='open'){
    if(window.unavailable)return {ok:false,error:'unavailable'};
    if(window.fail==='all'||window.fail==='direct'&&a.mode!=='mux')return {ok:false,error:'media'};
    Object.assign(status,{paused:a.paused,time:a.explicitSeek?a.start:a.start||5,ended:false,click:''});
   }else if(a.action==='seek'){
    if(window.deferSeek){status.seeking=true;status.seekable=false}
    else status.time=a.value;
   }
   else if(a.action==='pause')status.paused=a.value;
   const snapshot=a.action==='poll'?{...status}:{ok:true};
   if(a.action==='poll')status.click='';
   return snapshot;
  }
  if(op==='read')return {revision:'0',data:{prefs:{mode:'all',enabledSites:['ph','xv','eporner'],activeSite:'ph',infinite:false,epChecked:Date.now()}}};
  if(op==='save')return {revision:'1'};
  if(op==='download')return {files:[],engine:true,pending:[]};
  if(op==='feed'){
   if(a.kind==='removed')return {removed:[],has_more:false};
   if(a.kind==='detail'&&a.value==='late001')return {video:{video_id:a.value,title:'Details',duration:'04:00'}};
   if(a.site==='eporner'&&a.kind==='detail')return {id:a.value,title:'EP fixture',url:'https://www.eporner.com/video-'+a.value+'/demo/',embed:'https://www.eporner.com/embed/'+a.value+'/'};
   return {videos:[{video_id:'mock001',title:'Demo'},{video_id:'mock002',title:'Other'}]};
  }
  if(op==='readWorkCache')return {revision:'0',data:{}};
  return {};
 }
 bridge.postMessage=raw=>{
  const {op,args,id}=JSON.parse(raw),result=handle(op,args);
  const delay=window.slow&&op==='mpv'&&args.action==='open'||op==='feed'&&args.value==='late001'?450:0;
  setTimeout(()=>bridge.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({id,result})})),delay);
 };
 window.chrome??={};window.chrome.webview=bridge;
 window.onerror=(s,f,n)=>parent.postMessage('FAIL '+s+' line '+n,'*');
 window.onunhandledrejection=e=>parent.postMessage('FAIL '+e.reason.stack,'*');
}
async function checks(){
 const wait=(ms=70)=>new Promise(resolve=>setTimeout(resolve,ms));
 const ok=(v,label)=>{if(!v)throw Error(label+' · '+lastPlayer+' · '+JSON.stringify(nativeCalls.slice(-3)))};
 const video=()=>stage.querySelector('video'),last=action=>nativeCalls.findLast(a=>a.action===action);
 const play=(site,id='mock001',duration='03:00')=>{
  const link=site==='ph'?'https://www.pornhub.com/view_video.php?viewkey='+id:site==='eporner'?'https://www.eporner.com/video-'+id+'/demo/':'https://www.xvideos.com/video.'+id+'/demo';
  openInput(link,{site,title:'Demo',duration});
 };
 await wait(250);
 ok(platform.mpv&&lastPlaybackSummary()==='最近播放 未打开','native transport and unopened diagnostic');
 for(const site of ['ph','eporner','xv']){
  play(site);await wait(240);
  const v=video(),open=last('open');
  ok(v?.dataset.ready==='1'&&!v.src&&open.site===site&&open.id==='mock001'&&open.mode==='mp4'&&!open.paused,'direct '+site);
  ok(!JSON.stringify(open).includes('https://')&&mediaReport().includes('最近原生播放 libmpv · 硬件解码')&&mediaReport().includes('起播'),'typed source and native report');
  ok(last('poll').rect.visible&&v.duration===180&&v.currentTime===5,'layout and clock');
  ok(document.documentElement.scrollWidth<=innerWidth+2,'controls fit');
  $('#toggle').click();$('#speed').value='1.5';$('#speed').onchange();
  $('#seek').value='500';$('#seek').oninput();
  $('.mpvVolume').value='30';$('.mpvVolume').oninput();
  await wait(90);
  ok(v.paused&&last('pause').value&&last('speed').value===1.5&&last('seek').value===90&&last('volume').value===30,'pause/speed/seek/volume');
  await v.play();await wait(220);
  ok(v.currentTime===90&&!v.paused&&!last('pause').value,'resume');
  $('#full').click();await wait(240);
  ok(last('poll').rect.full&&v.getBoundingClientRect().width>innerWidth-25,'full screen');
  document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  await wait(220);
  ok(!last('poll').rect.full,'escape leaves full screen');
  setMini(true);await wait(240);
  ok(last('poll').rect.visible&&last('poll').rect.w<550,'mini');
  const dialog=document.createElement('dialog');document.body.append(dialog);dialog.showModal();await wait(250);
  ok(!last('poll').rect.visible,'modal hides native surface');
  dialog.close();dialog.remove();setMini(false);
  nativeStatus.click='toggle';await wait(230);ok(v.paused,'click pauses');
  stopPlayback();await wait();
  ok(last('stop').token===open.token&&!$('.mpvBadge')&&!$('.mpvVolume'),'release '+site);
 }
 const demos=['mock001','mock002'].map(video_id=>sites.get('ph').normalize({videos:[{video_id,title:'Demo'}]})[0]);
 queue.push(...demos);play('ph');await wait(240);
 nativeStatus.ended=true;await wait(390);
 ok(last('open').id==='mock002'&&video()?.dataset.ready==='1','end starts next queued video');
 window.desktopFeed.enterFromCurrent();await wait(240);
 const stageBox=video().getBoundingClientRect();
 ok(stageBox.top>=$('.dfTopBar').getBoundingClientRect().bottom&&stageBox.right<=$('.dfRail').getBoundingClientRect().left&&
    stageBox.bottom<=$('.dfBottomInfo').getBoundingClientRect().top,'native video never covers feed controls');
 window.desktopFeed.exit();stopPlayback();queue.length=0;
 const slider=$('#seek'),clock=$('#clock');
 const pointer=(type,id=1)=>slider.dispatchEvent(new PointerEvent(type,{pointerId:id,bubbles:true,button:0}));
 const slide=value=>{slider.value=value;slider.dispatchEvent(new Event('input',{bubbles:true}))};
 const seeks=()=>nativeCalls.filter(a=>a.action==='seek').length;
 // The first pointer input can precede even the microtask which opens libmpv.
 Object.assign(nativeStatus,{route:'hls',ready:false,duration:0,seekable:false});
 window.slow=true;window.fail='direct';
 play('ph');
 ok(!slider.disabled&&clock.textContent.includes('03:00'),'full timeline available from the listing before open');
 slide(1000);video().pause();await wait(100);
 ok(last('open').start===180&&last('open').explicitSeek&&last('open').paused,'exact end selected before open');
 slide(700);slide(0);window.slow=false;await wait(460);
 ok(last('open').mode==='mux'&&last('open').explicitSeek&&last('open').start===0&&last('open').paused,'zero and pause retained through failed MP4 open');
 ok(!slider.disabled&&clock.textContent.includes('03:00')&&clock.textContent.includes('定位中'),'keep total while locating');
 slide(550);slide(1000);await wait(230);
 ok(last('seek').value===180&&slider.value==='1000'&&video().readyState===0,'new end target while waiting for first frame');
 Object.assign(nativeStatus,{time:0,ready:true,seekable:true});await wait(230);
 ok(video().paused&&video().currentTime===180&&slider.value==='1000','ignore stale first timestamp');
 nativeStatus.time=179.96;await wait(220);ok(!video().seeking,'accepted target on last frame');
 stopPlayback();window.fail='';nativeStatus.ready=false;
 play('ph','late001','');await wait(250);
 ok(slider.disabled&&clock.textContent.includes('正在获取时长')&&!last('poll').duration,'wait for duration');
 await wait(430);
 ok(last('poll').duration===240&&!slider.disabled&&video().duration===240&&clock.textContent.includes('04:00'),'late detail duration reaches poll and preview');
 currentItem={...currentItem,uid:'xv:late001',site:'xv',duration:'10:00'};await wait(220);
 ok(last('poll').duration===0&&video().duration===240,'same ID on another site cannot contaminate this stream');
 stopPlayback();nativeStatus.ready=true;
 // PH may have a duration only on the listing and reconnect a pipe for each seek.
 window.fail='direct';nativeStatus.route='pipe';nativeStatus.duration=0;nativeStatus.seekable=true;
 play('ph');await wait(280);
 const before=seeks();
 ok(last('open').mode==='mux'&&last('open').duration===180&&video().duration===180&&!slider.disabled&&
  lastPlayer.includes('管道')&&lastPlayer.includes('缓存跳转 · 未缓存位置需等待'),'PH pipe uses listing duration and reports time-based seek');
 video().pause();await wait();
 pointer('pointerdown');slide(250);slide(650);slide(750);
 nativeStatus.time=9;await wait(410);
 ok(slider.value==='750'&&clock.textContent.includes('02:15')&&seeks()===before,'preview survives polls without native seeks');
 window.deferSeek=true;
 pointer('pointerup');slider.dispatchEvent(new Event('change'));await wait(430);
 ok(seeks()===before+1&&last('seek').value===135&&video().paused&&video().currentTime===135&&slider.value==='750'&&!slider.disabled&&clock.textContent.includes('定位中'),'single paused jump ignores old time while reopening');
 nativeStatus.seeking=false;nativeStatus.seekable=true;await wait(210);
 ok(slider.value==='750','ignore stale sample after reconnect');
 nativeStatus.time=135;window.deferSeek=false;await wait(240);
 slider.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',cancelable:true,bubbles:true}));await wait(230);
 ok(seeks()===before+2&&last('seek').value===125&&video().paused&&video().currentTime===125,'focused keyboard jump retains pause');
 pointer('pointerdown');slide(100);pointer('pointercancel');await wait(230);
 ok(seeks()===before+2&&slider.value===String(Math.round(125/180*1000)),'cancelled gesture restored');
 const pipe=video();
 await pipe.play();nativeStatus.buffering=true;await wait(250);
 window.deferSeek=true;pipe.currentTime=155;await wait(18600);
 ok(pipe===video()&&pipe.seeking&&slider.value==='861'&&clock.textContent.includes('定位中'),'long pipe seek does not trip earlier playback stall timer');
 nativeStatus.seeking=false;nativeStatus.seekable=true;nativeStatus.buffering=false;
 nativeStatus.time=155;window.deferSeek=false;await wait(300);
 ok(!pipe.seeking&&!clock.textContent.includes('定位中')&&pipe.currentTime===155,'seek status clears after new position is ready');
 pointer('pointerdown');slide(333);
 nativeStatus.route='hls';nativeStatus.duration=120;
 play('ph','mock002');await wait(270);pointer('pointerup');await wait();
 ok(seeks()===before+3&&lastPlayer.includes('HLS')&&video().duration===120&&!slider.disabled,'gesture cannot leak to next video');
 window.fail='';delete nativeStatus.route;nativeStatus.duration=180;
 nativeStatus.buffering=true;nativeStatus.seekable=false;
 play('ph');await wait(250);
 ok($('#seek').disabled&&clock.textContent.includes('不支持跳转'),'non-seekable stream disables controls with reason');
 nativeStatus.buffering=false;nativeStatus.seekable=true;
 video().onerror();await wait(230);
 ok(last('open').mode==='retry'&&last('open').start===5&&!$('#seek').disabled,'reconnect after a decoded frame while buffering');
 window.fail='direct';prefs.private=true;
 play('xv');await wait(300);
 ok(video()?.dataset.mpv==='mux'&&last('open').private&&nativeCalls.filter(a=>a.action==='open').at(-2).mode==='private'&&lastPlaybackSummary().includes('HLS'),'private stream fallback');
 prefs.private=false;window.fail='all';play('xv');await wait(300);
 ok(stage.querySelector('iframe')&&lastPlaybackSummary().startsWith('最近嵌入页'),'embed fallback');
 window.fail='';window.slow=true;play('xv');await wait();
 window.slow=false;play('ph','mock002');await wait(540);
 ok(video()?.dataset.ready==='1'&&last('open').id==='mock002'&&last('poll').token===last('open').token,'stale open ignored');
 const stale=video();window.pgoVideo.suspend();await wait();
 ok(stale.paused,'lock pauses playback');
 stopPlayback();await wait();
 ok(nativeCalls.every((a,i,arr)=>!i||a.seq>arr[i-1].seq),'ordered RPC');
 window.unavailable=true;
 Object.defineProperty(HTMLMediaElement.prototype,'src',{get(){return this.dataset.src||''},set(url){this.dataset.src=url}});
 play('ph');await wait();
 ok(!video().dataset.mpv&&video().src.includes('/live/mp4/mock001'),'missing library falls back to HTML5');
 video().onplaying();
 ok(lastPlaybackSummary().startsWith('最近内置播放'),'HTML5 is not an iframe');
 stopPlayback();
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-windows-mpv-'));
try{
 const html=source.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
  .replace('<script>',()=>'<script>('+mock+')()</script><script>')
  .replace('</script></html>',()=>'</script><script>('+checks+')().then(()=>parent.postMessage("PASS "+innerWidth,"*"),e=>parent.postMessage("FAIL "+e.stack,"*"))</script></html>');
 fs.writeFileSync(path.join(dir,'child.html'),html);
 for(const width of [660,1280]){
  const file=path.join(dir,'test.html');
  fs.writeFileSync(file,'<body><iframe width="'+width+'" height="840" src="child.html"></iframe><script>onmessage=e=>{if(!document.body.textContent.startsWith("FAIL"))document.body.textContent=e.data}</script></body>');
  const out=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=43000','--dump-dom',pathToFileURL(file).href],{timeout:18000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
  const msg=out.match(/<body>([^<]+)/)?.[1];
  console.log('desktop libmpv',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
