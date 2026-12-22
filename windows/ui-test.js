// Loaded only by --integration-test with mock services.
(async()=>{
 const send=status=>window.chrome.webview.postMessage(JSON.stringify({id:0,op:'test',args:{status}}));
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const sleep=ms=>new Promise(done=>setTimeout(done,ms));
 async function surface(visible,full=false){
  let state;
  for(let n=0;n<38;n++){
   state=await platform.mpv({action:'inspect'});
   if(state.visible===visible&&state.full===full&&(!visible||state.width>60&&state.height>50))return state;
   await sleep(55);
  }
  throw Error('Host video window expected visible='+visible+', full='+full+' '+JSON.stringify(state));
 }
 async function waitFor(test,label){
  for(let i=0;i<180&&!test();i++)await sleep(35);
  check(test(),label+' · '+note.textContent);
 }
 const change=(id,value)=>{const el=$('#'+id);el.value=value;el.dispatchEvent(new Event('change'))};
 async function chooseSite(id){
  $('#deskSource').click();
  check($('#deskSourceMenu').open&&$('#deskSourceMenu [data-site="'+id+'"]'),'Logo '+id);
  $('#deskSourceMenu [data-site="'+id+'"]').click();
  await waitFor(()=>sites.get().id===id&&homeCache?.all?.length&&$('#loading').hidden,'switch '+id);
 }
 try{
  for(let i=0;i<80&&!grid.childElementCount;i++)await sleep(35);
  check(grid.childElementCount===2&&window.desktopUI,'Desktop startup '+grid.childElementCount+' '+note.textContent+' '+$('#disk').textContent);
  check($('.spotlight').offsetHeight>100,'Featured area');
  const firstHero=$('.spotlight h1').textContent;
  $('.heroDots button:last-child').click();
  check($('.spotlight h1').textContent!==firstHero&&['Sunset','Lake'].includes($('.spotlight h1').textContent),'Featured navigation');
  $('#privacy').click();check(!$('.spotlight').offsetHeight,'Private mode');$('#privacy').click();
  $('#fold').click();check(document.body.classList.contains('folded'),'Fold navigation');$('#fold').click();
  $('#settings').click();
  check($('#preferences').open&&$('#themes').children.length===10,'Settings');
  check(window.isSecureContext&&window.crypto?.subtle,'Web Crypto unavailable on '+location.protocol+' secure='+window.isSecureContext+' subtle='+!!window.crypto?.subtle);
  for(let j=0;j<9;j++){
   $('.prefNav').children[j].click();
   check($('.prefContent').children[j+1].offsetHeight>0,'Panel '+j);
  }
  $('.prefNav').children[5].click();
  const host=$('#syncStartHost'),stop=$('#syncStopHost'),client=$('#syncConnect');
  const hostNote=$('#syncHostStatus'),clientNote=$('#syncStatus');
  check(host.offsetWidth&&client.offsetWidth&&location.hostname==='127.0.0.1'&&window.pgoMediaBase,'Sync panel and WebView2 bridge');
  change('syncPinPref','001234');
  host.click();
  check(host.disabled&&hostNote.offsetHeight,'Sync startup feedback');
  await waitFor(()=>!host.disabled,'Sync host response');
  check(host.hidden&&!stop.hidden&&$('#syncPairSlot .pin strong')?.textContent==='001 234','Sync host pairing');
  check($('#syncPairSlot').textContent.includes('127.0.0.1:')&&hostNote.textContent.includes('5 分钟'),'Temporary host on loopback');
  $('#syncDiscoverBtn').click();
  await waitFor(()=>!client.disabled&&$('#syncAddr').value==='127.0.0.1:45678','Simulated peer discovery');
  change('syncCode','123');
  client.click();
  check(!client.disabled&&clientNote.offsetHeight&&clientNote.textContent.includes('6 位'),'Inline client validation');
  change('syncCode','001 234');
  client.click();
  check(client.disabled&&clientNote.offsetHeight,'Sync client feedback');
  await waitFor(()=>!client.disabled,'Encrypted sync response');
  check(clientNote.textContent.includes('双向加密同步成功')&&hostNote.textContent.includes('已开启'),'Encrypted sync round trip');
  stop.click();
  await waitFor(()=>!host.disabled&&!host.hidden&&!$('#syncPairSlot').childElementCount,'Stop sync host');
  $('#autoHostSyncPref').click();
  await waitFor(()=>host.hidden&&hostNote.textContent.includes('常驻在线'),'Persistent sync host');
  stop.click();
  await waitFor(()=>!host.hidden&&!host.disabled,'Stop persistent host');
  $('#autoHostSyncPref').click();
  $('#closePrefs').click();
  await $('#downloadCenter').onclick();
  check($('#downloads').open&&$('#dlBox').offsetHeight,'Downloads');
  $('.dlTabs').children[1].click();check(!$('#dlFiles').hidden&&$('#dlFileSearch').offsetWidth,'Completed');
  renderDownloads({engine:true,message:'ready',folder:'Test',files:[{name:'Demo.mp4',site:'eporner',size:1234},{name:'Sample.mp4',site:'xv',size:2222}]});
  $('#dlFileSearch').value='XV';$('#dlFileSearch').dispatchEvent(new Event('input'));
  check($('#dlFiles').childElementCount===1&&$('#dlFiles').textContent.includes('Sample')&&$('.dlTabs').children[1].textContent.endsWith('1'),'Desktop download filter');
  $('#dlFileSearch').value='';
  $('#dlClose').click();check(!document.body.dataset.page,'Close page');
  clear('embed');startPlayback({page:'https://www.pornhub.com/view_video.php?viewkey=item01',title:'Demo',raw:{}});
  $('#details').hidden=false;window.desktopUI.creator({author:'Studio'});
  check($('#downloadVideo').offsetWidth&&$('.authorLine').offsetHeight,'Player');
  await $('#downloadVideo').onclick();
  check(!$('#downloads').open&&$('#dlUrl').value.includes('item01'),'Quick download directly enqueued');
  await $('#downloadCenter').onclick();
  check($('#downloads').open&&$('#dlUrl').value.includes('item01'),'Open downloads panel');
  renderDownloads({engine:true,busy:true,message:'50%',phase:'start',active:{id:'item02',token:'demo',limit:'720'},folder:'Test'});
  $('#dlClose').click();
  $('.authorLine button').click();
  for(let i=0;i<50&&profileBusy;i++)await sleep(40);
  check(!$('.spotlight').offsetHeight&&grid.childElementCount===2&&$('#personName').textContent.includes('Studio'),'Author works');
  check($('.authorBanner').offsetHeight>0,'Profile');
  const avatar=$('#avatar'),fallback=[...avatar.childNodes],portrait=new Image();
  portrait.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="100%" height="100%" fill="teal"/></svg>');
  await portrait.decode();
  avatar.replaceChildren(portrait);
  try{
   const frame=avatar.getBoundingClientRect(),photo=portrait.getBoundingClientRect(),name=$('#personName').getBoundingClientRect();
   check(photo.width>0&&photo.height>0&&photo.left>=frame.left&&photo.top>=frame.top&&photo.right<=frame.right&&photo.bottom<=frame.bottom,'Profile photo fits avatar');
   check(name.width>0&&name.height>0&&(photo.right<=name.left||photo.bottom<=name.top),'Profile photo clear of author name');
  }finally{avatar.replaceChildren(...fallback)}
  check(document.documentElement.scrollWidth<=innerWidth+2,'Horizontal overflow');
  check(window.pgoRecs&&window.pgoCredits&&window.pgoCovers,'Shared modules');
  recording=true;
  const testPage='https://www.pornhub.com/view_video.php?viewkey=item01';
  openInput(testPage,{title:'Demo',duration:'00:16'});
  const video=stage.querySelector('video');
  check(video?.dataset.mpv==='mp4'&&!video.src&&!stage.querySelector('iframe'),'Native PH surface');
  video.muted=true;
  await waitFor(()=>video.dataset.ready==='1'&&video.currentTime>0,'Native PH decode '+lastPlayer);
  check(video.duration>15&&lastPlayer.includes('libmpv'),'Native local MP4 '+lastPlayer);
  const normal=await surface(true);
  $('#full').click();await surface(true,true);
  $('#full').click();await surface(true,false);
  const overlay=document.createElement('dialog');document.body.append(overlay);
  overlay.showModal();await surface(false);
  overlay.close();overlay.remove();await surface(true);
  video.pause();await sleep(350);
  const held=video.currentTime;
  await sleep(370);check(Math.abs(video.currentTime-held)<0.12,'Native pause');
  video.playbackRate=1.5;await video.play();
  await waitFor(()=>video.currentTime>held,'Native resume');
  video.playbackRate=1;
  window.pgoVideo.warm('item02');
  video.currentTime=7;await sleep(550);video.pause();stopPlayback();
  check(recent[0].position>=6900&&recent[0].watch.ms<4000&&recent[0].watch.ms>0,'Seek tracking '+JSON.stringify([recent[0].position,recent[0].watch,video.currentTime]));
  openInput(testPage,{title:'Demo'});
  const again=stage.querySelector('video');again.muted=true;
  await waitFor(()=>again.dataset.ready==='1'&&again.currentTime>6,'Native seek after restart');
  const resumed=again.currentTime;
  await waitFor(()=>again.currentTime>resumed+.18,'Native frames after seek');
  again.onerror();
  const recovery=stage.querySelector('video');recovery.muted=true;
  check(recovery.dataset.mpv==='retry','Retry mode '+recovery.dataset.mpv+' '+lastPlayer);
  await waitFor(()=>recovery!==again&&recovery.dataset.mpv==='retry'&&recovery.currentTime>6&&recovery.dataset.ready==='1','Native reconnect while playing');
  stopPlayback();
  window.pgoRecs.reset();
  await load('',1,'weekly',null,true);
  check(grid.querySelector('.lessLike')&&grid.querySelector('.reason'),'Recommendation feedback');
  const mutedTitle=grid.querySelector('.tile .name')?.textContent||'';
  grid.querySelector('.lessLike').click();
  check(window.pgoRecs.snapshot().length===1,'Feedback persisted');
  await load('',1,'newest');
  check(homeCache.all.length===1&&homeCache.all[0].title!==mutedTitle,'Feedback excludes muted videos');
  await $('#retry').onclick();
  check(homeCache.all.length===1&&homeCache.all[0].title==='Sky','Fresh batch excludes repeats');
  const ph=homeCache;
  const staged=[];
  for(const [id,key] of [['eporner','epdemo1'],['xv','xvdemo1']]){
   await chooseSite(id);
   check(personalized&&section==='forYou'&&homeCache.batch&&$('#forYou.on')&&grid.querySelector('.reason'),'ranked site default '+id);
   $('#discover').click();
   await waitFor(()=>!personalized&&homeCache?.all?.length&&$('#loading').hidden&&$('#discover.on'),'ordinary home '+id);
   check(grid.children.length===2&&grid.firstChild._pgoItem.siteId===key,'listing '+id);
   check(!following.length,'follow list isolated '+id);
   const first=grid.firstChild._pgoItem;
   staged.push(first);toggleQueue(first);
   const author=owner(first.raw);
   check(author?.value==='Demo'&&saveSiteFollow(author)&&following.length===1,'author '+id);
   check($('#officialSite').href===sites.get().base,'official '+id);
   change('filterDuration','long');
   check(grid.children.length===1&&grid.firstChild._pgoItem.duration==='17:00','duration '+id);
   $('#filterReset').click();change('filterQuality','hd');
   check(grid.children.length===1&&grid.firstChild._pgoItem.siteId===key,'HD '+id);
   grid.querySelector('.card').click();
   await waitFor(()=>stage.querySelector('video')?.dataset.mpv==='mp4'&&stage.querySelector('video')?.currentTime>0,'video '+id);
   const clip=stage.querySelector('video');clip.muted=true;
   check(clip.dataset.ready==='1'&&!clip.src&&lastPlayer.includes('libmpv'),'Native playback '+id);
   await surface(true);
   check(clip.currentTime>0&&downloadItemRef(currentItem).uid===id+':'+key,'playback and download '+id);
   window.desktopFeed.enterFromCurrent();
   check($('.dfSrcBadge').textContent.includes('1 / 1')&&!portal.switchSite('ph'),'filtered immersive mode '+id);
   window.desktopFeed.exit();
   setMini(true);
   await sleep(340);const small=await surface(true);
   check(small.width<normal.width,'Native mini video layout '+JSON.stringify(small));
   await chooseSite('ph');
   check(mini&&currentItem.site===id&&homeCache===ph&&!advFilter.quality,'cross-site mini '+id);
   stopPlayback();await chooseSite(id);
   check(personalized&&section==='forYou'&&homeCache.batch&&$('#forYou.on'),'ranked after ordinary home '+id);
   check(advFilter.quality==='hd'&&following.length===1&&grid.childElementCount===1,'restore '+id);
   $('#filterReset').click();
   await load('Travel',1,'relevance');
   check(grid.childElementCount===2,'search '+id);
   if(id==='xv'){
    change('sort','longest');check(grid.firstChild._pgoItem.duration==='17:00','XV sort');
   }
   await catalog(false);
   check($('#chips button')?.textContent==='Travel','categories '+id);
   $('#chips button').click();await waitFor(()=>activeFilter?.kind==='categories[]'&&grid.childElementCount===2,'category results '+id);
   await chooseSite('ph');
  }
  const syncData=JSON.parse(snapshot(true));
  const roundTrip=decodeLibrary(syncData);
  check(!syncData.prefs&&roundTrip.followingBySite.eporner.length===1&&roundTrip.followingBySite.xv.length===1,'sync preserves separate authors');
  window.pgoBackup.mergeData(syncData,'merge');
  check(staged.every(row=>queue.filter(q=>assetKey(q)===assetKey(row)).length===1)&&sites.get().id==='ph','mixed-site merge preserves queue order and browsing site');
  check(queue.at(-2).site==='eporner'&&queue.at(-1).site==='xv','mixed queue order');
  playAt(queue.length-1);
  await waitFor(()=>stage.querySelector('video')?.dataset.mpv==='mp4'&&stage.querySelector('video')?.dataset.ready==='1','cross-site queue');
  check(currentItem.site==='xv'&&sites.get().id==='ph','queue keeps PH');
  setMini(true);
  check(portal.setEnabled('xv',false)&&portal.setEnabled('eporner',false)&&!portal.setEnabled('ph',false),'last site');
  check(!playing&&queueStep(-1,1)<0&&staged.every(row=>indexOfItem(row)>=0),'disabled source stops playing but keeps queue');
  check(!$('#deskSourceMenu [data-site="xv"]')&&followingBySite.xv.length===1,'disable preserves data');
  check(document.documentElement.scrollWidth<=innerWidth+2,'portal horizontal overflow');
  await load('scroll-test',1,'relevance');await sleep(150);
  prefs.infinite=true;window.pgoInfinite.sync();await sleep(100);
  const lastTile=grid.lastElementChild;
  window.scrollTo(0,document.documentElement.scrollHeight);
  const lastTop=lastTile.getBoundingClientRect().top;
  await waitFor(()=>grid.childElementCount===72,'scroll to load next page');
  await sleep(160);
  check(scrollY>0&&grid.children[35]===lastTile&&Math.abs(lastTile.getBoundingClientRect().top-lastTop)<=1,'infinite scroll moved the previous row');
  prefs.infinite=false;window.pgoInfinite.sync();
  async function dragSeek(value){
   const slider=$('#seek');
   check(!slider.disabled,'PH seek disabled '+lastPlayer);
   slider.dispatchEvent(new PointerEvent('pointerdown',{pointerId:5,button:0,bubbles:true}));
   slider.value=value;slider.dispatchEvent(new Event('input',{bubbles:true}));
   await sleep(450);
   check(Number(slider.value)===value,'Polling overwrote seek preview');
   slider.dispatchEvent(new PointerEvent('pointerup',{pointerId:5,button:0,bubbles:true}));
  }
  async function decoded(expected,paused){
   let state;
   for(let i=0;i<100;i++){
    state=await platform.mpv({action:'inspectSeek'});
    if(!state.cacheSeek&&state.paused===paused&&Math.abs(state.at-expected)<.55)return;
    await sleep(65);
   }
   throw Error('Decoder failed to reach '+expected+'s '+JSON.stringify(state)+' '+lastPlayer);
  }
  for(const route of ['hls','mp4','pipe']){
   openInput('https://www.pornhub.com/view_video.php?viewkey=seekdemo'+route,{title:'Seek',duration:'00:16'});
   const slider=$('#seek');
   check(!slider.disabled&&$('#clock').textContent.includes('/ 00:16'),'Missing whole duration on open '+route);
   if(route!=='pipe'){
    // Select the last two seconds before open is dispatched. The first MP4
    // request will fail. Both indexed alternatives must inherit the seek and pause.
    stage.querySelector('video').pause();
    slider.value=875;slider.dispatchEvent(new Event('input',{bubbles:true}));
    check($('#clock').textContent.includes('00:14 / 00:16'),'Full timeline lost during initial seek');
   }
   await waitFor(()=>stage.querySelector('video')?.dataset.route===route&&!$('#seek').disabled,'PH '+route+' seek control');
   const v=stage.querySelector('video');
   if(route!=='pipe')await decoded(14,true);
   v.pause();await sleep(200);
   const before=await platform.mpv({action:'inspectSeek'});
   check(before.paused&&before.route===route,'PH route '+JSON.stringify(before));
   if(route==='pipe')check(before.limit<12&&Math.abs(v.duration-16)<.2,'Test should start with incomplete buffer '+JSON.stringify(before));
   await dragSeek(750);await decoded(12,true);
   await sleep(300);await v.play();
   await waitFor(()=>v.currentTime>12.25&&!v.paused,'Play after forward seek '+route);
   await dragSeek(187);await decoded(3,false);
   check(!$('#seek').disabled,'Remain seekable '+route);
   stopPlayback();
  }
  openInput('https://www.pornhub.com/view_video.php?viewkey=seekdemolate',{title:'Seek'});
  await waitFor(()=>stage.querySelector('video')?.dataset.route==='pipe','PH late duration');
  const late=stage.querySelector('video');
  late.pause();
  check(!Number.isFinite(late.duration)&&$('#seek').disabled,'Partial pipe length must not become the track length');
  currentItem.duration='00:16';
  await waitFor(()=>!$('#seek').disabled&&late.duration===16,'No full timeline after late detail');
  const filled=await platform.mpv({action:'inspectSeek'});
  check(filled.limit<12&&filled.duration===16,'Late duration not propagated '+JSON.stringify(filled));
  await dragSeek(750);await decoded(12,true);
  stopPlayback();
  openInput('https://www.pornhub.com/view_video.php?viewkey=seekdemoskip',{title:'Skip',duration:'02:00'});
  await waitFor(()=>stage.querySelector('video')?.dataset.route==='mp4'&&!$('#seek').disabled,'Sequential MP4 ready');
  const blocked=stage.querySelector('video');
  blocked.pause();
  const initial=await platform.mpv({action:'inspectSeek'});
  check(initial.limit<8&&blocked.duration===120,'Must seek out of initial buffer '+JSON.stringify(initial));
  await dragSeek(900);await decoded(108,true);
  await blocked.play();
  await waitFor(()=>blocked.currentTime>108.25&&!blocked.seeking,'Decode after skipping unavailable segments');
  const jumped=await platform.mpv({action:'inspectSeek'});
  check(jumped.rebuilt&&jumped.skipped&&jumped.target&&jumped.at>108&&jumped.route==='hls','Missing indexed jump '+JSON.stringify(jumped));
  check(lastPlayer.includes('本地重建索引'),'Missing index diagnostic '+lastPlayer);
  stopPlayback();
  send('ok');
 }catch(e){send(e.message+' '+e.stack)}
})();
