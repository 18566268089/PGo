// Loaded only by --integration-test with mock services.
(async()=>{
 const send=status=>window.chrome.webview.postMessage(JSON.stringify({id:0,op:'test',args:{status}}));
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const sleep=ms=>new Promise(done=>setTimeout(done,ms));
 try{
  for(let i=0;i<80&&!grid.childElementCount;i++)await sleep(35);
  check(grid.childElementCount===2&&window.desktopUI,'Desktop startup');
  check($('.spotlight').offsetHeight>100,'Featured area');
  $('.heroDots button:last-child').click();
  check($('.spotlight h1').textContent==='Lake','Featured navigation');
  $('#privacy').click();check(!$('.spotlight').offsetHeight,'Private mode');$('#privacy').click();
  $('#fold').click();check(document.body.classList.contains('folded'),'Fold navigation');$('#fold').click();
  $('#settings').click();
  check($('#preferences').open&&$('#themes').children.length===10,'Settings');
  for(let j=0;j<8;j++){
   $('.prefNav').children[j].click();
   check($('.prefContent').children[j+1].offsetHeight>0,'Panel '+j);
  }
  $('#closePrefs').click();
  await $('#downloadCenter').onclick();
  check($('#downloads').open&&$('#dlBox').offsetHeight,'Downloads');
  $('.dlTabs').children[1].click();check(!$('#dlFiles').hidden,'Completed');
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
  check(document.documentElement.scrollWidth<=innerWidth+2,'Horizontal overflow');
  check(window.pgoRecs&&window.pgoCredits&&window.pgoCovers,'Shared modules');
  recording=true;
  const testPage='https://www.pornhub.com/view_video.php?viewkey=item01';
  openInput(testPage,{title:'Demo',duration:'00:16'});
  const video=stage.querySelector('video');
  check(video&&!stage.querySelector('iframe'),'Direct video');
  video.muted=true;
  await video.play();await sleep(400);
  check(video.currentTime>0&&video.duration>15,'Local MP4');
  window.pgoVideo.warm('item02');
  video.currentTime=7;await sleep(350);video.pause();stopPlayback();
  check(recent[0].position>=6900&&recent[0].watch.ms<4000&&recent[0].watch.ms>0,'Seek tracking '+JSON.stringify([recent[0].position,recent[0].watch,video.currentTime]));
  openInput(testPage,{title:'Demo'});
  const again=stage.querySelector('video');again.muted=true;
  await again.play();await sleep(350);
  check(again.currentTime>6,'Resume');
  again.onerror();
  const recovery=stage.querySelector('video');recovery.muted=true;
  await recovery.play();await sleep(300);
  check(recovery!==again&&recovery.src.includes('/retry/')&&recovery.currentTime>6,'Reconnect while playing');
  stopPlayback();
  await load('',1,'weekly',null,true);
  check(grid.querySelector('.lessLike')&&grid.querySelector('.reason'),'Recommendation feedback');
  grid.querySelector('.lessLike').click();
  check(window.pgoRecs.snapshot().length===1,'Feedback persisted');
  await $('#retry').onclick();
  check(homeCache.all.length===1&&homeCache.all[0].title==='Sky','Fresh batch excludes repeats');
  send('ok');
 }catch(e){send(e.message+' '+e.stack)}
})();
