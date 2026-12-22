// Run with Node on Windows. The Android bundle is tested with a local mock bridge and no network.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const browser=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-s3-'));
const release=process.argv.includes('--release');
const source=release&&!process.argv.includes('--source')?fs.readFileSync('build/generated/pgo/index.html','utf8'):execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; . ./bundle.ps1; Get-PGoPage Android'+(release?'':' -SiteTest')],{encoding:'utf8',maxBuffer:3000000});
function mockPlatform(){
 window.media=[];window.jobs=[];window.calls=[];window.lag=null;window.results=[];
 const start=location.search.slice(1);
 if(start)window.rankedRows=Array.from({length:20},(_,i)=>'cold'+(100+i));
 const prefs={epChecked:start?Date.now():0,enabledSites:start?['ph','eporner','xv']:['ph','sample'],activeSite:start||'missing',infinite:false,mode:'all'};
 window.xvCalls=[];return {copyDiagnostic:async report=>{window.copiedReport=report;return {copied:true}},xvBrowse:async args=>{xvCalls.push(args);return {opened:true}},heartbeat(){},mobile:true,name:'Android test',read:async()=>({revision:'0',data:{prefs,saveSearch:true}}),
 save:async(r,data)=>{window.last=JSON.parse(data);return {revision:'1'}},playback:async a=>{
  media.push(a);
  if(window.forcePortalFallback&&a.action==='open'&&['xv','eporner'].includes(a.site))return {error:'offline'};
  return {};
 },relay:()=>false,downloads:{request:async params=>{jobs.push(Object.fromEntries(params));return {message:'OK',files:[],engine:true,pending:window.pausedJobs||[]}}},
 cover:async url=>{
  if(!url.includes('.xvideos-cdn.com/'))return {ok:false,headers:{get:()=>'HTTP404'}};
  if(url.endsWith('xv_23_t.jpg'))return {ok:false,headers:{get:()=>'HTTP404'}};
  return {ok:true,blob:()=>new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="64" height="36"></svg>'],{type:'image/svg+xml'})};
 },
 feed:async params=>{
  const a=Object.fromEntries(params);calls.push(a);
  if(a.kind==='publisher'){
   if(window.authorFail)return {error:'HTTP 503'};
   if(a.site==='xv')return {site:'xv',html:window.xvProfiles?.[a.page]||'<main></main>'};
   if(a.site==='eporner')return {site:a.site,profile:a.value,page:Number(a.page),path:a.path||'',html:window.epProfiles?.[a.page]||'<main></main>'};
  }
  if(window.rankedRows&&a.site==='xv'&&['home','best','fresh','search'].includes(a.kind)){
   return {site:'xv',html:rankedRows.map(id=>'<article><a href="/video.'+id+'/sample">Demo '+id+'</a></article>').join('')};
  }
  if(window.rankedRows&&a.site==='eporner'&&a.kind==='list'){
   return {page:Number(a.page),total_pages:10,videos:rankedRows.map(id=>({id,title:'Demo '+id,length_min:'2:30',
    url:'https://www.eporner.com/video-'+id+'/sample/',embed:'https://www.eporner.com/embed/'+id+'/'}))};
  }
  if(a.site==='xv'){
   if(a.kind==='search'&&window.signedSearch)return window.signedSearch;
   if(window.xvBatches&&['home','best','fresh'].includes(a.kind)){
    if(window.xvPageError)return {error:'XV HTTP '+window.xvPageError,trace:'XV 最新编号 3 HTTP '+window.xvPageError};
    const rows=window.xvBatches[a.page];
    if(!rows)return {error:'XV HTTP 503'};
    return {site:'xv',html:rows.map(id=>'<article><a href="/video.item'+id+'/demo">Demo '+id+'</a></article>').join('')+'<div class="pagination"><a class="next">Next</a></div>'};
   }
   if(window.xvFixture&&a.kind==='home')return {site:'xv',html:window.xvFixture};
   if(window.xvLoop)return {error:'XV 首页跳转循环 · 最新页也未能加载 · XV HTTP 301',trace:'XV 客户端 WebView + PGo · www.xvideos.com/首页 HTTP 301 180ms → HTTP www.xvideos.com/首页 · www.xvideos.com/最新 HTTP 301 125ms → HTTP www.xvideos.com/首页'};
   if(a.value==='empty')return {site:'xv',html:'<main class="no-results"></main>'};
   if(a.value==='broken')return {site:'xv',html:'<html>unexpected</html>'};
   const video='<div class="thumb-block" data-id="123"><div class="thumb"><a href="/video.demo123/title"><img data-src="//cdn1-pic.xvideos-cdn.com/videos/thumbs/demo.jpg" onerror="window.injection=true"></a></div><p class="title"><a>Demo &amp; Test<span class="duration">12:30</span></a></p><p class="metadata">1.5M views</p></div>';
   return {site:'xv',usedLatest:window.latestFallback&&['home','categories'].includes(a.kind),redirects:1,upgrades:1,host:'www.xvideos2.com',html:'<a href="https://www.xvideos2.com/c/Demo-23">Example</a>'+(a.kind==='search'&&a.page==='2'?video.replace('demo123','second123'):video+video)+'<div class="pagination"><a>1</a><a>2</a>'+(window.latestFallback&&a.kind==='home'?'<a href="/new/2">3</a>':'')+'</div>'};
  }
  if(a.site==='eporner'){
   if(a.kind==='list'&&window.signedSearch)return window.signedSearch;
   const v={id:'same123',url:'https://www.eporner.com/video-same123/demo/',embed:'https://www.eporner.com/embed/same123/',title:'EP Demo',keywords:'City, Travel',views:120,length_min:'2:30'};
   if(a.kind==='removed')return a.after?{has_more:false,removed:window.expired?[{id:'old123'}]:[]}:{has_more:true,next:'cursor',removed:[]};
   if(a.kind==='status')return {videos:a.value.split(',').map(id=>({id,status:window.removeEp?'removed':'active'}))};
   if(a.value==='badFields')return {page:1,total_pages:1,videos:[{title:'bad'}]};
   if(window.epOffline)return {error:'EP unavailable'};
   if(a.kind==='detail'&&a.value?.startsWith('warm')){
    const result={...v,id:a.value,url:'https://www.eporner.com/video-'+a.value+'/test/',embed:'https://www.eporner.com/embed/'+a.value+'/'};
    if(window.holdEp===a.value)return new Promise(resolve=>window.releaseEp=()=>resolve(result));
    return result;
   }
   if(window.epBatches&&a.kind==='list'){
    const rows=window.epBatches[Number(a.page)-1];
    if(!rows)return {error:'EP HTTP 503',retryAfter:60};
    return {page:Number(a.page),total_pages:epBatches.length,cacheSeconds:300,videos:rows.map(id=>({
     ...v,id,title:'EP '+id,url:'https://www.eporner.com/video-'+id+'/sample/',embed:'https://www.eporner.com/embed/'+id+'/',
     length_min:id==='long01'?'22:00':'2:30'
    }))};
   }
   if(window.followFixtures){
    const actors=[{id:7,name:'Demo',url:'https://www.eporner.com/pornstar/sample-one/'},{id:8,name:'Demo',url:'https://www.eporner.com/pornstar/sample-two/'}];
    if(window.epPublisherFixture){
     if(a.kind==='detail')return v;
     if(a.kind==='list')return {page:1,total_pages:1,videos:[{...v,pornstars:actors,uploader:{url:'/profile/my-site/?test=secret',name:'EP Studio'}}]};
    }
    if(a.kind==='performers')return {page:Number(a.page),total_pages:1,pornstars:actors};
    if(a.kind==='detail')return {...v,pornstars:actors};
    if(a.kind==='list'){
     const id=a.page==='2'&&window.followFixtures!=='rank'?'more123':'same123';
     return {page:Number(a.page),total_pages:2,videos:[{...v,id,url:'https://www.eporner.com/video-'+id+'/demo/',embed:'https://www.eporner.com/embed/'+id+'/',pornstars:actors},{...v,id:'unrelated',url:'https://www.eporner.com/video-unrelated/demo/',embed:'https://www.eporner.com/embed/unrelated/',pornstars:[{...actors[0],id:77}]}]};
    }
   }
   if(a.kind==='categories')return {categories:[{name:'Travel'}]};
   if(a.kind==='detail')return v;
   return {videos:[v],page:Number(a.page),total_pages:2};
  }
  if(window.lagHome){window.lagHome=false;return new Promise(resolve=>window.releaseHome=resolve)}
  if(a.q==='delay')return new Promise(resolve=>window.lag=resolve);
  if(a.kind==='detail')return {};
  if(window.offline)return {error:'network'};
  return {videos:Array.from({length:30},(_,i)=>({title:'PH '+(a.q||'home')+' '+i,video_id:'abcd'+calls.length+'_'+i,tags:['demo']}))};
 }};
}
async function test(release){
 const wait=()=>new Promise(resolve=>setTimeout(resolve,60));
 const ok=(b,name)=>{if(!b)throw Error(name);results.push(name)};
 const click=s=>{const el=document.querySelector(s);if(!el)throw Error('missing '+s);el.click()};
 const choose=id=>{click('#siteBrand');click('#sourceSheet [data-site="'+id+'"]')};
 const ranked=id=>sites.get().id===id&&section==='forYou'&&personalized&&homeCache?.batch&&
  $('#mobileTabs .chosen')===$('#mobileTabs button:first-child')&&!$('#mobileTabs .chosen').disabled;
 await wait();
 if(window.testResult?.startsWith('FAIL'))return;
 if(location.search){
  const site=location.search.slice(1),other=site==='eporner'?'xv':'eporner';
  ok(ranked(site)&&grid.children.length&&!!$('#grid .reason'),'cold start ranked '+site);
  ok(calls.length<=3&&calls.every(c=>c.site===site),'no extra ordinary startup fetch');
  const cached=homeCache;
  window.scrollTo(0,260);await wait();
  const y=scrollY;
  ok(y>0,'scrolled ranked feed');
  click('#mobileTabs button:nth-child(3)');await wait();
  ok(!personalized&&section==='discover'&&grid.children.length&&!homeCache.batch,'manual ordinary home');
  choose(other);await wait();ok(ranked(other),'switch selects ranked '+other);
  const before=calls.length;
  choose(site);await wait();
  ok(ranked(site)&&grid.children.length&&homeCache===cached&&calls.length===before,'switch from ordinary restores recommendations');
  ok(Math.abs(scrollY-y)<3,'ranked scroll independent of ordinary tab '+scrollY+'/'+y);
  click('#privacy');await wait();
  const prior=calls.length;
  choose(other);await wait();
  ok(sites.get().id===other&&prefs.private&&!personalized&&!homeCache.batch&&$('#mobileTabs button').disabled&&
   calls.length===prior+1&&calls.at(-1).site===other,'private switch skips ranking');
  if(!window.testResult)window.testResult='PASS width='+innerWidth+' | '+results.join(' | ');
  return;
 }
 ok(sites.get().id==='ph'&&grid.children.length>0,'startup fallback '+sites.get().id+' '+calls.length+' '+$('#disk')?.textContent+' '+note?.textContent);
 results.push('width='+innerWidth);ok($('#mobileTop').scrollWidth<=$('#mobileTop').clientWidth+1,'home width');
 const siteBox=$('#siteBrand').getBoundingClientRect();
 ok([...$('#siteBrand').children].every(el=>el.getBoundingClientRect().bottom<=siteBox.bottom+1),'brand fits');
 const icon=$('#copyHomeDiagnostic'),searchBtn=$('#catSearchBtn');
 ok(icon.offsetWidth>=32&&icon.nextElementSibling===searchBtn&&icon.getBoundingClientRect().right<=searchBtn.getBoundingClientRect().left+1,'copy icon left of search');
 click('#copyHomeDiagnostic');await wait();
 ok(window.copiedReport.includes('PH')&&window.copiedReport.includes('列表耗时')&&window.copiedReport.includes('最近播放 未打开'),'PH full diagnostic');
 if(release){
  ok(!sites.ids.includes('sample')&&sites.allowed('xv'),'release sources');
  ok(jobs.find(j=>j.op==='sites')?.enabledSites==='ph,xv','download site initialization from saved prefs');
  choose('xv');await wait();
  ok(ranked('xv')&&!!$('#grid .reason'),'XV switch opens ranked tab');
  click('#mobileTabs button:nth-child(3)');await wait();
  ok(!xvCalls.length&&calls.at(-1).kind==='home','XV auto feed');
  const warmed=media.findLast(m=>m.action==='prime');
  ok(warmed?.site==='xv'&&warmed.enabledSites.includes('xv')&&!warmed.private&&!media.some(m=>m.action==='open'||m.action==='preload'),'XV prime without grid prefetch');
  ok(storedIdentity('https://www.xvideos2.com/video.demo123/title').uid==='xv:demo123','XV redirected identity');
  ok(listTrace.some(x=>x.includes('XV 跳转 1 次')&&x.includes('HTTPS 升级 1 次')),'XV redirect trace');
  const first=grid.children[0]?._pgoItem;
  ok(grid.children.length===1&&first?.title==='Demo & Test'&&first.duration==='12:30'&&first.views===1500000&&first.thumb.endsWith('demo.jpg')&&!window.injection,'XV parse / dedup '+note.textContent);
  click('#grid .tile:first-child .cardMore');
  [...document.querySelectorAll('#cardMenu .menuTile')].find(b=>b.textContent.includes('下载视频')).click();await wait();
  ok($('#downloads').open&&!$('.dlNewSheet').hidden&&$('#dlUrl').value===first.page&&$('.dlNewSheet').textContent.includes('站点许可'),'XV card opens prefilled task');
  click('#dlProbe');await wait();
  const probe=jobs.at(-1);
  ok(probe.op==='probe'&&probe.site==='xv'&&probe.id===first.siteId&&probe.enabledSites==='ph,xv','XV probe by identity');
  const state={message:'OK',files:[],engine:true,key:first.siteId,keySite:'xv',heights:[720,360]};
  renderDownloads(state);
  ok($('#dlQuality').options.length===3,'XV quality probe');
  $('#dlQuality').value='360';click('#dlStart');await wait();
  ok(jobs.at(-1).quality==='360'&&jobs.at(-1).site==='xv'&&jobs.at(-1).title===first.title,'XV card quality and title');
  click('.dlNewBtn');
  const paste=link=>{$('#dlUrl').value=link;$('#dlUrl').oninput()};
  paste('https://www.pornhub.com/embed/'+first.siteId);renderDownloads(state);
  ok($('#dlQuality').options.length===qualityOptions.length,'same id does not reuse XV qualities on PH');
  paste('https://www.xvideos2.com/video.demo123/title?share=1');
  click('#dlStart');await wait();
  ok(jobs.at(-1).op==='start'&&jobs.at(-1).site==='xv'&&jobs.at(-1).id==='demo123'&&!JSON.stringify(jobs.at(-1)).includes('share'),'XV pasted link sends no query or URL');
  const nJobs=jobs.length;
  paste('https://www.eporner.com/embed/AbC123/');
  ok((await dlRequest('probe')).error&&jobs.length===nJobs,'disabled EP probe denied');
  paste('https://www.xvideos.com/video.invalid-id/title');
  ok((await dlRequest('start')).error&&jobs.length===nJobs,'invalid XV id denied');
  click('#dlClose');await wait();
  const request=platform.downloads.request;
  platform.downloads.request=async p=>p.get('op')==='start'?{error:'已在下载队列'}:request(p);
  click('#batchSelectBtn');click('#batchAll');click('#batchDownload');await wait();
  platform.downloads.request=request;
  ok($('#toast').textContent.includes('失败 1 部')&&$('#toast').textContent.includes('已加入下载队列 0 部'),'rejected batch not counted as queued');
  click('#next');await wait();
  ok(calls.at(-1).page==='2'&&page===1&&grid.children.length===1&&$('#next').disabled,'XV duplicate page '+note.textContent);
  const pullBatch=async()=>{
   window.scrollTo(0,0);
   for(const [type,y] of [['touchstart',10],['touchmove',160],['touchend',160]]){
    const ev=new Event(type,{bubbles:true});
    Object.defineProperty(ev,'touches',{value:type==='touchend'?[]:[{clientY:y}]});
    Object.defineProperty(ev,'changedTouches',{value:[{clientX:120,clientY:y}]});
    $('main').dispatchEvent(ev);
   }
   await wait();
  };
  window.xvBatches={1:Array.from({length:48},(_,i)=>i),2:[47,48,49],3:[0,1,48,49],4:[2,48,50]};
  await load('',1,'weekly');await wait();
  ok(grid.children.length===48,'XV initial pull fixture');
  await pullBatch();
  ok(page===2&&grid.children.length===2&&grid.children[0]._pgoItem.siteId==='item48','XV pull skips overlap '+page+' '+note.textContent);
  await pullBatch();
  ok(page===4&&grid.children.length===1&&grid.children[0]._pgoItem.siteId==='item50','XV pull skips prior batches, page='+page+' '+note.textContent);
  await pullBatch();
  ok(page===4&&calls.at(-1).page==='5'&&grid.children[0]._pgoItem.siteId==='item50'&&note.textContent.includes('503'),'XV pull preserves batch on failure');
  window.xvBatches[5]=window.xvBatches[6]=window.xvBatches[7]=[50];
  const beforeRepeat=calls.length;
  await pullBatch();
  ok(page===4&&calls.length===beforeRepeat+3&&sort.value==='weekly'&&grid.children[0]._pgoItem.siteId==='item50'&&note.textContent.includes('保留'),'XV duplicate retry bounded');
  window.xvBatches[8]=[51];
  await pullBatch();
  ok(page===8&&calls.at(-1).page==='8'&&grid.children[0]._pgoItem.siteId==='item51','XV next pull advances past repeated pages');
  homeCache.hasMore=false;
  window.xvBatches[9]=[0,1,48,49,50,51,52];
  await pullBatch();
  ok(page===9&&grid.children.length===1&&grid.children[0]._pgoItem.siteId==='item52','XV missing next link does not reset to page one');
  window.xvBatches[10]=[0,48,50,52];
  window.xvBatches[11]=[0,1,49,51,53];
  await pullBatch();
  ok(page===11&&grid.children.length===1&&grid.children[0]._pgoItem.siteId==='item53','XV remembers earlier pages through consecutive pulls');
  for(const [order,kind] of [['featured','best'],['newest','fresh']]){
   await load('',1,order);await wait();await pullBatch();
   ok(page===2&&calls.at(-1).kind===kind&&grid.children.length===2,'XV pull keeps sort '+order);
  }
  window.xvBatches[3]=window.xvBatches[4]=[48,49];
  window.xvBatches[5]=[1,48,60];
  window.xvBatches[6]=[49,60,61];
  await load('',1,'weekly');await wait();await pullBatch();
  const offset=calls.length;
  await pullBatch();
  ok(calls.slice(offset).map(a=>a.kind+a.page).join(',')==='home3,home4,home5','XV consecutive offsets, no duplicate fresh request');
  ok(sort.value==='weekly'&&page===5&&grid.children.length===1&&grid.children[0]._pgoItem.siteId==='item60','XV escapes repeated pages without resetting home');
  await pullBatch();
  ok(calls.at(-1).kind==='home'&&page===6&&grid.children.length===1&&grid.children[0]._pgoItem.siteId==='item61','XV continues after repeated pages');
  window.xvBatches[7]=[0,48,60,61,62];
  prefs.infinite=true;
  await window.pgoInfinite.more();
  prefs.infinite=false;
  ok(page===7&&grid.children.length===2&&grid.children[1]._pgoItem.siteId==='item62','XV scroll skips previous batches');
  await load('',3,'weekly');await wait();
  window.xvPageError=302;
  await pullBatch();
  ok(page===3&&grid.children.length===2&&note.textContent.includes('302')&&note.textContent.includes('保留'),'XV redirect preserves grid');
  window.xvPageError=404;
  click('#next');await wait();
  ok(page===3&&grid.children.length===2&&note.textContent.includes('404')&&note.textContent.includes('保留'),'XV next failure preserves grid');
  window.xvPageError=null;
  window.xvBatches=null;
  const fixture=async html=>{
   window.xvFixture=html;
   await load('',1,'weekly');await wait();
  };
  const xvAuthor=(url,name='Sample uploader')=>'<a href="'+url+'"><span class="name">'+name+'</span></a>';
  const xvCard=(id,html,channel=false)=>'<div class="frame-block thumb-block" data-eid="'+id+'"'+(channel?' data-is-channel="1"':'')+'><div class="thumb-inside"><div class="thumb"><a href="/video.'+id+'/sample">Poster</a></div></div><div class="thumb-under"><p class="title"><a href="/video.'+id+'/sample">Title</a></p><p class="metadata"><span class="bg"><span>'+html+'</span></span></p></div></div>';
  const beforePeople=calls.length;
  await fixture([
   xvCard('s001',xvAuthor('/studio-demo?tracking=secret#fragment','Sample channel'),true),
   xvCard('s002',xvAuthor('/profiles/demo-one')),
   xvCard('s003',xvAuthor('/profiles/demo-one')+xvAuthor('/profiles/demo-two')),
   xvCard('s004',xvAuthor('/profiles/demo-one')),xvCard('s004',xvAuthor('/profiles/demo-two')),
   xvCard('s005',xvAuthor('/models/demo')+'<span class="related">'+xvAuthor('/profiles/related')+'</span>'),
   xvCard('s006',xvAuthor('https://www.xvideos.com.invalid/profiles/demo')),
   xvCard('s007','<span class="cast">'+xvAuthor('/profiles/cast')+'</span><span class="name">Text only</span>'),
   xvCard('s008',xvAuthor('/profiles/wrong')+'<a href="/video.s009/test">other</a>')
  ].join(''));
  const xvPeople=[...grid.children].map(tile=>tile._pgoItem);
  ok(xvPeople.length===9&&xvPeople.slice(2).every(it=>!it.raw.author)&&listTrace.includes('XV 发布者 2/9'),'XV byline isolation and conflicts '+listTrace.join(' '));
  ok(xvPeople[0].author?.url==='https://www.xvideos.com/studio-demo'&&xvPeople[0].author.role==='channel'&&xvPeople[1].author?.role==='author','XV scoped channel and account metadata');
  ok(!/secret|demo-one|Sample channel/.test(listTrace.join(''))&&calls.length===beforePeople+1,'XV redacted totals and no profile fetch');
  const bannerLine=$('#grid .tile:first-child .siteByline');
  ok(bannerLine?.textContent.includes('频道 · Sample channel')&&bannerLine.offsetWidth>0&&bannerLine.parentElement===grid.children[0]&&grid.scrollWidth<=grid.clientWidth+1,'XV clickable homepage byline fits');
  click('#grid .tile:nth-child(2) .siteByline');
  ok(!playing&&$('#siteFollowSheet .publisher').textContent.includes('profiles/demo-one'),'XV home author sheet without playback');
  click('#siteFollowSheet .siteToggle');click('.siteClose');await wait();
  ok(following[0]?.profile==='profiles/demo-one'&&calls.length===beforePeople+1,'XV follow from homepage');
  toggleQueue(xvPeople[1]);
  ok(decodeLibrary(JSON.parse(snapshot())).queue.some(v=>v.raw.author?.profile==='profiles/demo-one'),'XV published queue restores account');
  toggleQueue(xvPeople[1]);
  click('#grid .tile:nth-child(2) .card');await wait();
  ok($('#creatorRow .publisher .siteToggle')?.textContent==='已关注','XV playback uses homepage account');
  click('#creatorRow .publisher .siteToggle');click('#siteFollowSheet .danger');stopPlayback();await wait();
  ok(!following.length,'XV unfollow from playback');
  click('#grid .tile:first-child .cardMore');click('#cardMenu .peopleAction');
  ok($('#siteFollowSheet .publisher').textContent.includes('发布频道'),'XV author via overflow menu');click('.siteClose');
  // This is the first category load. The later category assertion reuses its cache.
  window.latestFallback=true;click('#browse');await wait();window.latestFallback=false;click('#categoryTabs button:nth-child(3)');
  const knownStart=calls.length;
  ok(document.querySelectorAll('#siteFollowSheet .sitePerson').length===2,'XV directory excludes ambiguous bylines');
  const filterPeople=$('.sitePeopleQuery');filterPeople.value='demo-one';filterPeople.dispatchEvent(new Event('input'));
  ok(document.querySelectorAll('#siteFollowSheet .sitePerson').length===1,'XV directory search');
  const mockProfile=(id,next)=>'<link rel="canonical" href="https://www.xvideos.com/profiles/demo-one"><main><div class="profile-videos">'+xvCard(id,xvAuthor('/profiles/demo-one'))+xvCard('other333',xvAuthor('/profiles/other'))+'</div><aside>'+xvCard('aside111',xvAuthor('/profiles/demo-one'))+'</aside>'+(next?'<div class="pagination"><a href="/profiles/demo-one/videos/1" rel="next">2</a></div>':'')+'</main>';
  window.xvProfiles={1:mockProfile('remote01',true),2:mockProfile('remote02',false)};
  click('.siteDirectory .sitePersonName');await wait();
  const workIds=()=>[...grid.children].map(t=>t._pgoItem.siteId).sort().join(',');
  ok(!following.length&&$('.siteProfile .siteOfficial')?.href.endsWith('/profiles/demo-one')&&workIds()==='remote01,s002'&&calls.length===knownStart+1&&calls.at(-1).kind==='publisher','XV explicit profile combines local and confirmed remote works '+workIds()+' '+note.textContent);
  click('.siteWorksMore');await wait();
  ok(workIds()==='remote01,remote02,s002'&&$('.siteWorksMore').hidden,'XV page 2 confirmed, excludes other profiles');
  click('#copyHomeDiagnostic');await wait();
  ok(copiedReport.includes('作者主页')&&copiedReport.includes('主页第 2 页')&&!/demo-one|remote02|Sample uploader/.test(copiedReport),'XV redacted profile diagnostic');
  window.authorFail=true;click('.siteRefresh');await wait();
  ok(grid.children.length===3&&note.textContent.includes('保留'),'XV failed refresh retains pages');
  window.authorFail=false;click('.siteWorksMore');await wait();
  ok(workIds()==='remote01,s002','XV retry replaces old pages');
  // Resolve a request after the user has paused, even if its signal was aborted.
  let releaseSigned;
  window.signedSearch=new Promise(resolve=>{releaseSigned=resolve});
  click('.siteFindPublished');await wait();
  ok(calls.at(-1).value==='demo one'&&$('.siteFindPublished').textContent.includes('暂停'),'XV in-flight signed search can pause');
  click('.siteFindPublished');await wait();
  releaseSigned({site:'xv',html:xvCard('late123',xvAuthor('/profiles/demo-one'))});await wait();
  ok(workIds()==='remote01,s002'&&$('.siteFindPublished').textContent.includes('继续'),'XV paused lookup rejects late results');
  window.signedSearch={site:'xv',html:xvCard('match123',xvAuthor('/profiles/demo-one'))+xvCard('wrong123',xvAuthor('/profiles/other'))+xvCard('unsigned123','Sample uploader')+'<div class="pagination"><a>1</a></div>'};
  click('.siteFindPublished');await wait();
  ok(calls.at(-1).value==='demo one'&&workIds()==='match123,remote01,s002','XV user search requires matching publisher, not name');
  window.signedSearch={error:'XV HTTP 503'};click('.siteFindPublished');await wait();
  ok(grid.children.length===3&&note.textContent.includes('保留')&&!$('.siteFindPublished').disabled,'XV signed search failure keeps works');
  window.xvProfiles=null;
  window.signedSearch=null;
  click('.siteProfile .siteToggle');await wait();ok(following.length===1,'XV follow from profile');
  click('.siteProfile .siteToggle');click('#siteFollowSheet .danger');await wait();
  window.mobileBack();await wait();ok(!following.length&&$('.sitePeopleQuery')?.value==='demo-one','XV directory restored');click('.siteClose');
  await fixture('<main class="mozaique"><div><a href="/video.testA/slug"><img alt="Demo A" data-src="//cdn1-pic.xvideos-cdn.com/videos/thumbs/a.jpg"></a><a href="/video.testA/slug">Demo A</a></div><article><a href="https://www.xvideos.com/video123/title">Demo B</a></article><a class="thumb-link" href="https://bad.invalid/video.bad/slug">ignore</a></main>');
  ok(grid.children.length===2&&grid.children[0]._pgoItem.thumb.endsWith('/a.jpg')&&grid.children[1]._pgoItem.siteId==='123','XV independent links');
  await fixture('<div class="thumb-block video" data-eid="xyz"><a href="/search-video/opaque">Search item</a></div><div data-video="{&quot;url&quot;:&quot;/video.card2/title&quot;,&quot;title&quot;:&quot;Card B&quot;}"></div><div class="thumb-block thumb-ad" data-eid="ad"><a href="/video.ad/title">ignore</a></div>');
  ok(grid.children.length===2&&grid.children[0]._pgoItem.siteId==='xyz'&&grid.children[1]._pgoItem.title==='Card B','XV card metadata');
  const path='/12345678-1234-4abc-8123-abcdef123456/6/';
  const cdn='https://thumb-cdn77.xvideos-cdn.com'+path;
  const alt='https://thumbs-gcore.xvideos-cdn.com'+path;
  const cards48=Array.from({length:48},(_,i)=>{
   const href=['/en/video.item'+i+'/name','//m.xvideos.com/video.item'+i+'/title/extra','/video%2Eitem'+i+'/title','/video.item'+i+'/name'][i%4];
   const src=(i%3?cdn:alt)+'xv_'+(i<7?'THUMBNUM':i%30+1)+'_t.jpg';
   const safe=i%2?' data-sfwthumb="'+alt+'xv_23_t.jpg"':'';
   const publisher=i<45?'/studio-'+i:i===45?'https://www.xvideos2.com/en/profiles/account-45':'/profiles/account-'+i;
   return '<div class="frame-block thumb-block video"'+(i<45?' data-is-channel="1"':'')+'><a class="thumb-link" href="'+href+'"><img src="https://assets-cdn77.xvideos-cdn.com/img/lightbox/lightbox-blank.gif" data-src="'+src+'"'+safe+'></a><div class="thumb-under"><p class="title"><a href="'+href+'">Item '+i+'</a></p><p class="metadata"><span class="bg"><span>'+xvAuthor(publisher,'Owner '+i)+'</span></span></p></div></div>';
  }).join('');
  await fixture('<div data-ad-slot="layout">'+cards48+'</div>'+'<a href="/videos">menu</a>'.repeat(4));
  ok(grid.children.length===48&&listTrace.some(s=>s.includes('候选链接 100'))&&listTrace.some(s=>s.includes('有效直链 96')),'XV 48 cards / 100 links');
  const thumbs=[...grid.children].map(t=>t._pgoItem.covers.urls[0]);
  ok(thumbs.filter(x=>x&&!x.includes('THUMBNUM')).length===48,'XV modern covers '+thumbs.filter(Boolean).length+'/48');
  ok(thumbs[0]===alt+'xv_1_t.jpg'&&thumbs[1]===alt+'xv_23_t.jpg'&&thumbs[8]===cdn+'xv_9_t.jpg','XV placeholder and explicit frames');
  const blocked=[cdn+'preview.mp4',cdn+'mozaique_listing.jpg',cdn+'xv_THUMBNUM_t.jpg',cdn+'../xv_3_t.jpg',cdn.replace('https:','http:')+'xv_1_t.jpg',cdn.replace('.com/','.com.evil.test/')+'xv_1_t.jpg',cdn.replace('https://','https://user@')+'xv_1_t.jpg'];
  ok(blocked.every(thumb=>!sites.get().coverSources({thumb}).urls.length),'XV reject non-cover paths and hosts');
  ok(listTrace.includes('XV 封面地址 48/48'),'XV cover counts');
  ok(listTrace.includes('XV 发布者 48/48')&&[...grid.children].every((tile,i)=>tile._pgoItem.raw.author?.value==='Owner '+i&&tile._pgoItem.author.role===(i<45?'channel':'author')&&tile.querySelector('.siteByline')?.textContent.includes('Owner '+i)),'XV 48/48 bound bylines and distinct accounts');
  const poster=grid.children[1].querySelector('.poster');
  if(poster.startCover){coverObserver?.unobserve(poster);poster.startCover();poster.startCover=null}
  for(let i=0;i<8&&!poster.querySelector('img');i++)await wait();
  ok(poster.querySelector('img')?.naturalWidth===64&&poster.coverStat.tries===2,'XV cover mounted after fallback '+JSON.stringify(poster.coverStat));
  await fixture('<article><a href="/video.badcover/demo"><img data-src="'+cdn+'xv_23_t.jpg"></a></article>');
  const missing=grid.querySelector('.poster');
  if(missing.startCover){coverObserver?.unobserve(missing);missing.startCover();missing.startCover=null}
  await wait();
  ok(missing.coverStat.state==='失败'&&missing.querySelector('.coverRetry'),'XV cover failure allows retry');

  await fixture('<div class="thumb-block video" data-eid="alt123"><a href="/video.%2Fnot-an-id/other">A</a></div><div id="video_234567" data-id="234567" class="thumb-block"><a href="/video./name">B</a></div><div class="thumb-block" data-id="123"><a href="/videos">menu</a></div>');
  ok(grid.children.length===2&&grid.children[0]._pgoItem.siteId==='alt123'&&grid.children[1]._pgoItem.siteId==='234567','XV IDs after invalid links');
  await fixture('<div class="thumb-block" data-eid="bad"><a href="https://www.xvideos.com.invalid/video.bad/title">foreign</a></div><div class="thumb-block thumb-ad"><a href="/video.ad/name">ad</a></div><div class="thumb-block"><a href="/video.%2Fsecret/slug">text</a></div>');
  click('#copyHomeDiagnostic');await wait();
  ok(!grid.children.length&&copiedReport.includes('非本站域名 1')&&copiedReport.includes('广告节点 1')&&copiedReport.includes('编号格式不符 1')&&copiedReport.includes('标准链接自检 通过')&&copiedReport.includes('路径分布')&&!copiedReport.includes('secret'),'XV redacted rejection counts');
  await fixture('<script type="application/ld+json">'+JSON.stringify({'@type':'ItemList',author:{url:'/profiles/not-the-uploader'},itemListElement:[{item:{url:'/video.json1/slug',name:'JSON demo',author:{name:'Owner',url:'/profiles/sample-json'}}},{item:{url:'https://outside.invalid/video.bad/slug'}}]})+'<'+'/script>');
  ok(grid.children.length===1&&grid.children[0]._pgoItem.title==='JSON demo'&&grid.children[0]._pgoItem.author?.profile==='profiles/sample-json','XV JSON item-specific byline');
  await fixture('<div class="mozaique"><a href="/c/Example-1">Example</a></div>');
  ok(sort.value==='newest'&&note.textContent.includes('只有分类入口')&&calls.at(-1).kind==='fresh','XV category-only home');
  const gateCalls=calls.length;
  await fixture('<form id="challenge-form"></form><article><a href="/video.demo/name">sample</a></article>');
  ok(!grid.children.length&&note.textContent.includes('验证')&&calls.length===gateCalls+1,'XV verification page stops');
  await fixture('<div class="thumb-block"><a href="https://www.xvideos.com.invalid/video.redacted/hidden">private-title</a></div>');
  click('#copyHomeDiagnostic');await wait();
  ok(!grid.children.length&&window.copiedReport.includes('候选链接 1')&&window.copiedReport.includes('有效直链 0')&&!/private-title|redacted|hidden/.test(window.copiedReport),'XV structural diagnostics');
  window.xvFixture=null;
  window.xvLoop=true;
  await load('',1,'weekly');await wait();click('#copyHomeDiagnostic');await wait();
  ok(window.copiedReport.includes('XV')&&window.copiedReport.includes('HTTP 301 180ms')&&window.copiedReport.includes('HTTP 301 125ms')&&window.copiedReport.includes('请求未完成')&&window.copiedReport.includes('列表封面'),'XV loop clipboard');
  window.xvLoop=false;
  window.latestFallback=true;
  await load('',1,'weekly');await wait();
  ok(sort.value==='newest'&&note.textContent.includes('已显示最新发布')&&savedHome.order==='newest','XV latest fallback');
  click('#next');await wait();
  ok(calls.at(-1).kind==='fresh'&&calls.at(-1).page==='2','XV latest pagination');
  await load('',1,'featured');ok(calls.at(-1).kind==='best','XV best');
  await load('',1,'newest');ok(calls.at(-1).kind==='fresh'&&$('#next').disabled,'XV latest listing page 2 is not its own next page');
  input.value='demo & #中文';openInput();await wait();
  ok(calls.at(-1).kind==='search'&&calls.at(-1).value==='demo & #中文','XV search');
  await load('demo & #中文',2,'relevance');await wait();
  ok(grid.children[0]?._pgoItem.uid==='xv:second123'&&$('#next').disabled,'XV second page');
  await load('empty',1,'relevance');ok(!grid.children.length&&!note.textContent.includes('未识别'),'XV empty');
  await load('broken',1,'relevance');ok(note.textContent.includes('未识别'),'XV invalid HTML');
  await catalog(false);await wait();
  ok($('#catalogState').textContent.includes('从最新页读取分类'),'XV category fallback');
  ok($('#chips button')?.textContent==='Example','XV category list '+$('#catalogState').textContent);
  click('#chips button');await wait();
  ok(calls.at(-1).kind==='category'&&calls.at(-1).value==='Demo-23','XV category results');
  click('#grid .card');await wait();
  ok(currentItem?.title==='Demo & Test','XV title retained');
  const native=media.findLast(m=>m.action==='open');
  ok(currentItem?.uid==='xv:demo123'&&!stage.querySelector('iframe')&&native.site==='xv'&&native.id==='demo123','XV native opens directly');
  window.embedBackground();
  ok(window.pgoVideo.isNative()&&!stage.textContent.includes('后台'),'XV embed lifecycle leaves native playback alone');
  window.pgoVideo.firstFrame(native.serial,305,'resolve');
  window.pgoVideo.state(native.serial,true);
  ok(mediaReport().includes('XV Media3 · 首帧')&&mediaReport().includes('305ms · 实时解析'),'XV native first frame survives state update');
  window.pgoVideo.failed(native.serial,'format');await wait();
  ok(!!stage.querySelector('iframe')&&mediaReport().includes('原生失败 (format)')&&media.findLast(m=>m.action==='close').serial===native.serial,'XV closes native before web fallback');
  ok(stage.querySelector('iframe').allow.includes("autoplay 'src'")&&stage.querySelector('iframe').src.endsWith('?autoplay=1'),'XV autoplay requested on tap');
  window.embedBackground();await wait();
  ok(!stage.querySelector('iframe')&&stage.textContent.includes('后台'),'XV background');
  click('#stage button');await wait();
  ok(!stage.querySelector('iframe')&&window.pgoVideo.isNative(),'XV restart retries native');
  window.pgoVideo.failed(native.serial,'network');
  ok(!stage.querySelector('iframe')&&window.pgoVideo.isNative(),'XV stale failure cannot replace new player');
  stopPlayback();await wait();ok(!playing,'XV return');
  // These tests only use local identities, an inert player and a fake native bridge.
  const hub=async()=>{click('#dock button:nth-child(3)');await wait()};
  const fit=el=>el.scrollWidth<=el.clientWidth+1;
  const visible=el=>el&&el.offsetWidth>0&&el.offsetHeight>0;
  window.latestFallback=false;
  await hub();
  ok(visible($('#followAddBtn'))&&visible($('#shelf .followEmptyCta')),'XV add entry');
  click('#followAddBtn');await wait();
  ok(fit($('#siteFollowSheet')),'XV sheet fits');
  $('#siteFollowUrl').value='https://www.eporner.com/profile/sample/';click('.siteConfirm');
  ok($('#siteFollowSheet').open&&!following.length,'reject other site');
  $('#siteFollowUrl').value='https://www.xvideos.com/profiles/sample?private-query';$('#siteFollowName').value='Demo';click('.siteConfirm');await wait();
  ok(following.length===1&&following[0].url==='https://www.xvideos.com/profiles/sample'&&fit($('#shelf')),'XV confirmed local profile');
  window.siteUI.xvFollow('https://www.xvideos.com/profiles/sample');click('.siteConfirm');await wait();
  ok(following.length===1,'XV native user-selected URL dedup');
  const beforeAuto=calls.length;
  window.signedSearch={site:'xv',html:xvCard('first011',xvAuthor('/profiles/sample'))+xvCard('fake011',xvAuthor('/profiles/different'))};
  ok(!$('.siteCheckToggle input').checked&&fit($('#shelf')),'XV automatic checks off by default');
  click('.siteCheckToggle input');await wait();
  ok(calls.length===beforeAuto+1&&calls.at(-1).kind==='search'&&calls.at(-1).value==='sample'&&!$('.siteUnread'),'XV silent baseline uses public slug');
  const storedSettings=JSON.parse(snapshot()).prefs.followChecks;
  ok(storedSettings.xv.enabled&&!storedSettings.eporner.enabled&&JSON.stringify(storedSettings.xv.heads).includes('first011')&&!JSON.stringify(storedSettings.xv.heads).includes('fake011')&&!JSON.parse(snapshot(true)).prefs,'XV checks are local, verified and site-specific');
  await hub();ok(calls.length===beforeAuto+1,'XV repeated entry throttled');
  window.signedSearch={site:'xv',html:xvCard('first011',xvAuthor('/profiles/sample'))+xvCard('next011',xvAuthor('/profiles/sample'))};
  pgoSiteFollows.activity.clear();await hub();
  ok($('.siteUnread')&&$('.followHeroText').textContent.includes('新发现 1'),'XV new work notification');
  const checkedAt=calls.length;click('.followHeroBanner');await wait();
  ok(calls.length===checkedAt&&workIds()==='first011,next011'&&$('.newRelease')?._pgoItem.siteId==='next011','XV reuses check, new works first');
  click('#copyHomeDiagnostic');await wait();
  ok(copiedReport.includes('关注动态')&&!/first011|next011|sample/i.test(copiedReport),'safe automatic update diagnostic');
  window.mobileBack();await wait();
  ok(!$('.siteUnread'),'XV seen works clear new badge');
  click('.siteCheckToggle input');await wait();window.signedSearch=null;
  pgoSiteFollows.activity.clear();
  click('#shelf .followMoreBtn');
  ok($('.siteOfficial').getAttribute('target')==='_blank'&&$('.siteOfficial').href===following[0].url,'official subscription in browser');
  click('.siteClose');
  await load('',1,'weekly');await wait();click('#grid .card');await wait();
  ok(visible($('#creatorRow .siteSubAction')),'XV publisher association on video');
  click('#creatorRow .siteSubAction');click('.siteDirectory button');await wait();
  ok(following[0].links?.[0]?.url===currentItem.page&&$('#creatorRow').textContent.includes('已关联'),'XV saved explicit video link');
  stopPlayback();await hub();
  click('.followHeroBanner');await wait();
  ok(section==='followingFeed'&&grid.children.length===1&&grid.children[0]._pgoItem.page===following[0].links[0].url,'XV associated works');
  const linkedItem=grid.children[0]._pgoItem;
  toggleQueue(linkedItem);
  ok(!linkedItem.raw.author&&!linkedItem.author,'XV manual link is not publisher metadata');
  click('#grid .card');await wait();
  click('#creatorRow .siteToggle');click('#siteFollowSheet .danger');await wait();
  ok(following[0].links.length===0&&!grid.children.length&&pgoSiteFollows.hasWorks(following[0]),'XV removes association even with queued video and keeps online lookup');
  toggleQueue(linkedItem);
  stopPlayback();await wait();window.mobileBack();await wait();
  click('#shelf .followMoreBtn');[...document.querySelectorAll('#siteFollowSheet button')].find(b=>b.textContent.includes('粘贴视频')).click();
  const linkField=$('#siteFollowSheet input');
  linkField.value='https://www.xvideos.com/video.demo123/sample';click('#siteFollowSheet .accent');await wait();
  ok(following[0].links.length===1,'XV pasted association');
  window.signedSearch={site:'xv',html:xvCard('feed011',xvAuthor('/profiles/sample'))+xvCard('guest011',xvAuthor('/profiles/not-sample'))};
  click('.followHeroBanner');await wait();
  ok(workIds()==='demo123,feed011','XV combines manual links with verified online credits '+workIds()+' '+note.textContent);
  window.mobileBack();await wait();window.signedSearch=null;
  click('#dock button:first-child');await wait();
  window.followFixtures=true;portal.setEnabled('eporner',true);await wait();
  window.rankedRows=['epstart'];
  choose('eporner');await wait();
  window.rankedRows=null;
  ok(ranked('eporner')&&!!$('#grid .reason'),'EP switch opens ranked tab');
  const epIds=()=>[...grid.children].map(t=>t._pgoItem.siteId).join(',');
  const epPages=since=>calls.slice(since).filter(a=>a.site==='eporner'&&a.kind==='list').map(a=>a.page).join(',');
  window.epBatches=[['v001','v002'],['v002','v003'],['v003','v001'],['v001','v004'],['v002','v005'],['v001','v004','v006'],null,['v008']];
  await load('',1,'weekly');await wait();
  const epStart=calls.length;
  await pullBatch();
  ok(page===2&&epIds()==='v003'&&epPages(epStart)==='2','EP pull skips cached first page and overlaps '+page+' '+epIds());
  await pullBatch();
  ok(page===4&&epIds()==='v004'&&epPages(epStart)==='2,3,4'&&listTrace.some(t=>t.includes('EP 换一批')),'EP skips fully repeated page');
  choose('ph');await wait();choose('eporner');await wait();
  ok(ranked('eporner'),'EP ordinary home does not override ranked default on switch');
  const beforeRestore=calls.length;
  click('#mobileTabs button:nth-child(3)');await wait();
  ok(!personalized&&page===4&&epIds()==='v004'&&calls.length===beforeRestore,'EP manual ordinary tab restores previous page without requery');
  click('#next');await wait();
  ok(page===5&&epIds()==='v005','EP next after switch preserves seen');
  prefs.infinite=true;await pgoInfinite.more();prefs.infinite=false;
  ok(page===6&&epIds()==='v005,v006','EP infinite scroll skips previously rotated IDs '+epIds());
  await pullBatch();
  ok(page===6&&epIds()==='v005,v006'&&note.textContent.includes('503')&&note.textContent.includes('保留'),'EP failed pull retains rows and page');
  epBatches[6]=['v003','v007'];
  click('#mobileTabs .chosen');await wait();
  ok(page===7&&epIds()==='v007','EP retry from selected sort uses failed page');
  click('#discover');await wait();
  ok(page===8&&epIds()==='v008'&&$('#next').disabled,'EP dock home advances to last page');
  const endCount=calls.length;
  await pullBatch();
  ok(calls.length===endCount&&page===8&&epIds()==='v008'&&note.textContent.includes('最后一页'),'EP no request beyond total_pages');
  window.mobileBack();await wait();
  ok(page===1&&epIds()==='v001,v002','EP back returns to first page');
  for(const order of ['featured','newest']){
   await load('',1,order);await wait();await pullBatch();
   ok(page===2&&epIds()==='v003'&&calls.at(-1).sort===order,'EP rotate within '+order);
  }
  sites.get().clearCache();
  window.epBatches=[['v001'],['v001'],['long01'],['v001'],['v005'],['v006']];
  $('#filterDuration').value='short';$('#filterDuration').dispatchEvent(new Event('change'));
  await load('',1,'weekly');await wait();
  const limited=calls.length;
  await pullBatch();
  ok(page===1&&epIds()==='v001'&&epPages(limited)==='2,3,4'&&note.textContent.includes('保留'),'EP bounded duplicate and filtered probes');
  await pullBatch();
  ok(page===5&&epIds()==='v005'&&epPages(limited)==='2,3,4,5','EP pull continues after bounded probes');
  sites.get().clearCache();window.epBatches=[['v001'],['long01']];
  await load('',1,'weekly');await wait();
  prefs.infinite=true;await pgoInfinite.more();prefs.infinite=false;
  ok(page===1&&epIds()==='v001'&&$('#next').disabled,'EP filters can temporarily exhaust an otherwise valid page');
  click('#filterReset');await wait();
  ok(!$('#next').disabled,'EP clearing filters reopens the skipped pages');
  prefs.infinite=true;await pgoInfinite.more();prefs.infinite=false;
  ok(page===2&&epIds()==='v001,long01','EP infinite continues after clearing filters');
  sites.get().clearCache();
  window.epBatches=[['v001'],['v001'],['v001','v002'],['v002','v004']];
  await load('',1,'weekly');await wait();
  prefs.infinite=true;await pgoInfinite.more();prefs.infinite=false;
  ok(page===3&&savedHome.page===3&&epIds()==='v001,v002','EP infinite skips duplicate page and commits actual page');
  await pullBatch();
  ok(page===4&&epIds()==='v004','EP pull continues after scroll without repeating');
  await pullBatch();click('#note .epRestart');await wait();
  ok(page===1&&epIds()==='v001'&&!$('#next').disabled,'EP first page requires explicit restart');
  const savedMode=prefs.mode; prefs.mode='gay';sites.get().clearCache();
  window.epBatches=[['v001'],['v001'],['v003']];
  const modeStart=calls.length;
  await load('',1,'weekly');await wait();await pullBatch();
  const modeCalls=calls.slice(modeStart).filter(c=>c.kind==='list');
  ok(modeCalls.length===3&&modeCalls.every(c=>c.value==='gay'&&c.gay==='2'),'EP pull preserves content mode on every probe');
  prefs.mode=savedMode;sites.get().clearCache();
  await load('city',1,'weekly');await wait();await pullBatch();
  ok(page===1&&query==='city'&&epIds()==='v001','EP search refresh stays on query page one');
  window.epBatches=null;sites.get().clearCache();await load('',1,'weekly');await wait();
  ok($('#grid .siteByline')?.textContent.includes('出演 · Demo 等 2 人')&&!grid.children[0]._pgoItem.raw.author,'EP cast-only homepage credit');
  click('#grid .siteByline');
  ok(document.querySelectorAll('#siteFollowSheet .sitePerson').length===2&&!$('#siteFollowSheet .publisher'),'EP cast not treated as uploader');
  click('.siteClose');
  window.epPublisherFixture=true;
  await load('',1,'weekly');await wait();
  ok($('#grid .siteByline')?.textContent.includes('发布 · EP Studio')&&listTrace.some(t=>t.includes('EP 发布者 1/1')),'EP publisher priority and diagnostic '+listTrace.join(' '));
  click('#grid .siteByline');click('#siteFollowSheet .publisher .siteToggle');click('.siteClose');await wait();
  ok(following[0]?.profile==='profile/my-site'&&following[0].role==='author','EP member follow from homepage');
  click('#grid .card');await wait();
  ok($('#creatorRow .publisher .siteToggle')?.textContent==='已关注'&&document.querySelectorAll('#creatorRow .sitePerson').length===3,'EP missing detail preserves author and cast');
  click('#creatorRow .publisher .siteToggle');click('#siteFollowSheet .danger');stopPlayback();await wait();
  click('#browse');await wait();click('#categoryTabs button:nth-child(3)');click('.sitePeopleRoles [data-role="performer"]');
  ok(document.querySelectorAll('#siteFollowSheet .sitePerson').length===2&&!$('.siteDirectory').textContent.includes('EP Studio'),'EP local directory separates cast and publisher');click('.siteClose');
  const epProfile=id=>'<link rel="canonical" href="https://www.eporner.com/profile/my-site/"><section id="uploads"><div class="mb"><a href="/video-'+id+'/demo/" title="Demo">Demo</a><a class="uploader" href="/profile/my-site/">EP Studio</a></div><a rel="next" href="/profile/my-site/2/">2</a></section>';
  window.epProfiles={1:epProfile('remotep1'),2:epProfile('remotep2')};
  click('#categoryTabs button:nth-child(3)');click('.sitePeopleRoles [data-role="author"]');click('.siteDirectory .sitePersonName');await wait();
  ok(workIds()==='remotep1,same123'&&calls.at(-1).value==='profile/my-site','EP verified publisher page '+workIds()+' '+note.textContent);
  click('.siteWorksMore');await wait();
  ok(workIds()==='remotep1,remotep2,same123'&&calls.at(-1).path==='2/','EP author page 2');
  window.epProfiles=null;
  const proof=(name,i)=>({url:'https://www.eporner.com/video-proof'+i+'/demo/',id:'proof'+i,title:'Demo',uploader:{url:'/profile/'+name+'/',name:'EP Studio'}});
  const searchStart=calls.length;
  const signedPages=()=>calls.slice(searchStart).filter(a=>a.site==='eporner'&&a.kind==='list'&&a.value==='my site').map(a=>a.page).join(',');
  window.signedSearch={page:1,total_pages:2,videos:['my-site','someone-else'].map(proof)};
  click('.siteFindPublished');await wait();
  ok(calls.at(-1).value==='my site'&&workIds()==='proof0,remotep1,remotep2,same123','EP user search excludes namesake and cast-only candidates');
  window.signedSearch={error:'EP HTTP 502'};
  for(let n=0;n<35&&!$('.siteFindPublished').textContent.includes('重试');n++)await wait();
  ok(signedPages()==='1,2'&&$('.siteFindPublished').textContent.includes('重试')&&workIds()==='proof0,remotep1,remotep2,same123','EP automatic second page failure retains verified works');
  window.signedSearch={page:2,total_pages:2,videos:[proof('my-site',2)]};
  click('.siteFindPublished');await wait();
  ok(signedPages()==='1,2,2'&&$('.siteFindPublished').textContent.includes('重新')&&workIds()==='proof0,proof2,remotep1,remotep2,same123','EP retries failed page only and completes');
  window.signedSearch=new Promise(resolve=>{releaseSigned=resolve});
  click('.siteFindPublished');await wait();
  ok(signedPages()==='1,2,2,1','EP restart begins on page one');
  window.mobileBack();await wait();
  releaseSigned({page:1,total_pages:2,videos:[proof('my-site',3)]});await wait();
  ok($('#siteFollowSheet .siteDirectory')&&!listCache.all.some(item=>item.siteId==='proof3')&&!workIds().includes('proof3'),'EP directory ignores late signed results after leaving profile');
  window.signedSearch=null;click('.siteClose');
  window.epPublisherFixture=false;
  await load('',1,'weekly');await wait();await hub();
  ok(following.length===0&&followingBySite.xv.length===1,'EP XV shelf isolation');
  click('#shelf .followEmptyCta');await wait();
  ok($('#siteFollowSheet .siteDirectory')?.children.length===2&&fit($('#siteFollowSheet')),'EP directory fits multiple identities');
  click('.siteDirectory .siteToggle');click('.siteClose');await wait();
  ok(following.length===1&&following[0].personId==='7','EP directory follow');
  click('#dock button:first-child');await wait();click('#grid .card');await wait();
  ok(visible($('#creatorRow .siteToggle'))&&$('#creatorRow .siteToggle').textContent==='已关注'&&$('#creatorRow').querySelectorAll('.sitePerson').length===2&&fit($('#creatorRow')),'EP detail cast and follow state');
  click('#creatorRow .sitePerson:nth-child(2) .siteToggle');await wait();
  ok(following.length===2&&following[0].personId==='8','EP distinct same name');
  setMini(true);await wait();choose('xv');await wait();
  ok(currentItem.site==='eporner'&&mini&&!$('#creatorRow').children.length,'EP mini hides controls on XV');
  choose('eporner');await wait();setMini(false);await wait();
  ok($('#creatorRow .siteToggle')?.textContent==='已关注','EP mini restores original author controls');
  stopPlayback();await hub();
  click('.followHeroBanner');await wait();
  ok(grid.children.length===1&&grid.children[0]._pgoItem.siteId==='same123'&&section==='followingFeed','EP verified feed dedup '+note.textContent);
  click('.siteWorksMore');await wait();
  ok(grid.children.length===2&&grid.children[1]._pgoItem.siteId==='more123','EP verified second page '+note.textContent);
  window.epOffline=true;click('#retry');await wait();
  ok(grid.children.length===2&&note.textContent.includes('保留'),'EP failed refresh retains works');
  window.epOffline=false;
  click('.siteWorksMore');await wait();
  ok(grid.children.length===1&&grid.children[0]._pgoItem.siteId==='same123','EP retry replaces stale pages');
  click('#grid .card');await wait();const beforeUnfollow=calls.length;
  click('#creatorRow .sitePerson:nth-child(2) .siteToggle');await wait();
  ok(following.length===1&&calls.slice(beforeUnfollow).filter(c=>c.kind==='list').length===1,'EP recalculates targets after unfollow');
  click('#creatorRow .sitePerson:nth-child(2) .siteToggle');await wait();stopPlayback();await wait();
  window.mobileBack();await wait();click('#shelf .followMoreBtn');click('#siteFollowSheet .danger');await wait();
  ok(following.length===1&&following[0].personId==='7'&&document.querySelectorAll('#shelf .followCard').length===1,'EP unfollow identity and immediate redraw');
  const restored=decodeLibrary(JSON.parse(snapshot()));
  ok(restored.followingBySite.eporner[0].personId==='7'&&restored.followingBySite.xv[0].links.length===1,'EP XV backup roundtrip');
  click('#privacy');await wait();
  ok($('#followAddBtn').hidden&&!$('#shelf .followCard')&&!$('#shelf').textContent.includes('Demo'),'EP private hides follows');
  click('#privacy');await wait();click('#dock button:first-child');await wait();
  choose('ph');await wait();
  ok(!following.length&&followingBySite.eporner.length===1&&followingBySite.xv.length===1,'PH follows untouched');
  choose('xv');await wait();await hub();click('#followAddBtn');
  prefs.lockSalt='sample';prefs.lockHash=await pgoLock.hashPin('1234',prefs.lockSalt);click('#lockNowBtn');await wait();
  ok(!$('#siteFollowSheet')&&!$('#lockOverlay').hidden,'lock closes follow dialog');
  $('#lockPinInput').value='1234';click('#lockUnlock');await wait();
  ok($('#lockOverlay').hidden,'unlock after follow dialog');
  click('#privacy');await wait();await siteUI.openXvHome();
  ok(xvCalls.at(-1).allowFollow===false,'private XV browser hides follow');
  click('#privacy');await wait();click('#dock button:first-child');await wait();choose('ph');await wait();
  ok(sites.get().id==='ph','PH return');
  // Keep the upcoming affinity fixtures unseen until the explicit ranking request.
  window.rankedRows=['xvstart'];choose('xv');await wait();window.rankedRows=null;
  window.xvFixture=[
   xvCard('a100',xvAuthor('/profiles/other','Lake')).replace('>Title<','>Lake<'),
   xvCard('a101',xvAuthor('/profiles/shared','Tree')).replace('>Title<','>Birch<'),
   xvCard('a102',xvAuthor('/profiles/shared','Tree')).replace('>Title<','>Pine<')
  ].join('');
  await load('',1,'weekly');await wait();
  ok(!$('#mobileTabs button').hidden&&!$('#verticalEntry').hidden,'XV recommendation and vertical entries');
  click('#grid .tile:nth-child(3) .card');await wait();
  ok(!$('#likeNow').hidden&&!$('#showRelated').hidden&&$('#related .tile')?._pgoItem?.siteId==='a101'&&$('#related').children.length===1,'XV publisher related excludes self');
  click('#likeNow');await wait();ok(pgoRecs.isLiked(currentItem.page),'XV likes on playback');
  stopPlayback();await wait();const beforeRank=calls.length;
  window.signedSearch={site:'xv',html:window.xvFixture};
  click('#mobileTabs button:first-child');await wait();
  window.signedSearch=null;
  const xvRankCalls=calls.slice(beforeRank),similar=[...grid.children].find(t=>t._pgoItem.siteId==='a101');
  ok(personalized&&homeCache?.batch&&similar?.querySelector('.reason')?.textContent&&!epIds().includes('a102')
   &&xvRankCalls.some(c=>c.kind==='search')&&xvRankCalls.every(c=>c.site==='xv'&&['home','best','fresh','search'].includes(c.kind)),
   'XV multi-source batch uses publisher affinity, excludes liked video and makes no detail calls '+epIds()+' '+note.textContent);
  similar.querySelector('.cardMore').click();click('#cardMenu .nope');await wait();
  await load('',1,'weekly');
  ok(grid.children.length===2&&![...grid.children].some(t=>t._pgoItem.siteId==='a101'),'XV dislike persists across reload');
  window.xvFixture=null;window.rankedRows=['epstart2'];choose('eporner');await wait();window.rankedRows=null;
  // All recommendation lanes return the same pair of actor identities here,
  // independent of the exploration page advanced by the initial ranked batch.
  window.followFixtures='rank';
  await load('',1,'weekly');await wait();
  ok(!pgoRecs.likedCount()&&!pgoRecs.snapshot().length,'EP feedback independent from XV');
  const beforeEpRank=calls.length;
  click('#mobileTabs button:first-child');await wait();
  ok(personalized&&homeCache?.batch&&grid.firstElementChild._pgoItem.siteId==='same123'&&grid.firstElementChild._pgoItem.reason?.includes('关注')
   &&calls.slice(beforeEpRank).some(c=>c.site==='eporner'&&c.kind==='list'&&c.value==='sample one'),
   'EP follows use public slug for retrieval and explicit cast ID for matching '+epIds()+' '+note.textContent);
  click('#grid .card');await wait();
  ok(!$('#likeNow').hidden&&!$('#showRelated').hidden&&$('#related .tile')?._pgoItem?.siteId==='unrelated','EP recommendations by keywords');
  click('#likeNow');await wait();stopPlayback();await wait();
  ok(pgoRecs.likedCount()===1,'EP likes on playback');
  click('#grid .tile:first-child .cardMore');click('#cardMenu .menuBlockBtn.danger');await wait();
  const blockedProfile=pgoRecs.getBlocks().profiles[0];
  ok(pgoRecs.profileBlock(blockedProfile)?.personId==='7'&&grid.children.length===1&&grid.firstElementChild._pgoItem.siteId==='unrelated','EP block by identity does not hide namesake performer');
  ok(JSON.parse(snapshot()).siteData.eporner.recV2.blocks.profiles[0]===blockedProfile,'EP exact block in site backup');
  click('#privacy');await wait();
  ok(!personalized&&$('#mobileTabs button').disabled&&!$('#grid .lessLike')&&!$('#grid .tile.liked'),'EP private feed without feedback');
  click('#privacy');await wait();choose('xv');await wait();
  ok(pgoRecs.likedCount()===1&&pgoRecs.snapshot().length===1,'XV restores feedback');
  ok(!pgoRecs.getBlocks().profiles.length,'EP block excludes XV');
  choose('eporner');await wait();ok(pgoRecs.getBlocks().profiles[0]===blockedProfile,'EP block restore');
  click('#mobileTabs button:nth-child(3)');await wait();
  ok(!personalized&&grid.children.length===1&&grid.firstElementChild._pgoItem.siteId==='unrelated','block applies on ordinary EP tab');
  pgoRecs.removeBlock('profiles',blockedProfile);refreshHome();
  ok(grid.children.length===2,'EP unblocking restores matches');
  // All routes in a turn deliberately overlap, including the two sites' video IDs.
  // The bridge sends one new record each turn, plus a duplicate of the prior turn.
  for(const id of ['eporner','xv']){
   if(sites.get().id!==id){choose(id);await wait()}
   sites.get().clearCache?.();
   window.rankedRows=['test101'];
   const begin=calls.length;
   await load('',1,'weekly');
   ok(!personalized&&!homeCache.batch&&calls.length===begin+1&&epIds()==='test101',id+' ordinary home uses a single source');
   click('#mobileTabs button:first-child');await wait();
   ok(personalized&&homeCache?.batch&&epIds()==='test101'&&!!$('#grid .reason'),id+' first ranked page and reason');
   window.rankedRows=['test101','test102'];
   await pullBatch();
   ok(personalized&&page===1&&epIds()==='test102',id+' personal refresh excludes previous page');
   window.rankedRows=['test102','test103'];
   prefs.infinite=true;await pgoInfinite.more();prefs.infinite=false;
   ok(page===2&&savedHome.page===2&&epIds()==='test102,test103',id+' ranked infinite paging appends only unseen items');
   click('#prev');await wait();
   ok(page===1&&epIds()==='test102',id+' previous page unmodified by infinite append');
   click('#next');await wait();
   ok(page===2&&epIds()==='test103',id+' next restores cached second page');
   await pullBatch();
   ok(personalized&&page===2&&epIds()==='test103'&&note.textContent.includes('保留'),id+' repeated results keep previous batch and cursor');
   const here=calls.length;
   choose('ph');await wait();choose(id);await wait();
   ok(personalized&&page===2&&epIds()==='test103'&&!calls.slice(here).some(c=>c.site===id),id+' site switch restores personal feed without requery');
   click('#prev');await wait();
   ok(page===1&&epIds()==='test102',id+' site switch retains previous page');
   click('#next');await wait();
   const filterStart=calls.length;
   prefs.infinite=true;
   $('#filterDuration').value='long';$('#filterDuration').dispatchEvent(new Event('change'));
   await new Promise(resolve=>setTimeout(resolve,180));
   prefs.infinite=false;
   ok(!grid.children.length&&calls.length===filterStart,id+' local duration filter has no extra recommendation calls');
   click('#filterReset');await wait();
   ok(page===2&&epIds()==='test103'&&calls.length===filterStart,id+' clearing filters restores existing ranked page');
   if(id==='xv'){
    window.rankedRows=['test103','test104'];
    click('#verticalEntry');await wait();
    const vstart=calls.length;
    pgoVideo.verticalSwipe('next');await wait();
    ok(currentItem?.siteId==='test104'&&calls.slice(vstart).some(c=>c.kind==='search')&&page===2&&homeCache.all[0].siteId==='test103',
     'XV vertical end uses ranked batch, leaves home position intact');
    pgoVideo.verticalExit();await wait();
   }
   const exposed=pgoRecs.seenCount();
   click('#weightPresets button[data-preset="balanced"]');await wait();
   ok(exposed>0&&pgoRecs.seenCount()===exposed,id+' weight changes keep exposure history');
   const priv=calls.length;
   click('#privacy');await wait();
   ok(!personalized&&!homeCache.batch&&$('#mobileTabs button').disabled&&!$('#grid .reason')&&calls.slice(priv).length===1&&
    (id==='xv'?calls.at(-1).kind==='home':calls.at(-1).value==='all'),id+' private mode makes only ordinary request');
   click('#privacy');await wait();
   ok(!personalized&&!!$('#grid .lessLike')&&!$('#grid .reason'),id+' leaving private mode restores feedback on ordinary home');
   const searchStart=calls.length;
   await load('city',1,'weekly');
   ok(!personalized&&query==='city'&&calls.length===searchStart+1&&calls.at(-1).value==='city',id+' explicit searches remain isolated');
   window.rankedRows=null;
  }
  const epFrames=sites.get('eporner').coverSources({thumbs:[{src:'https://static.eporner.com/thumbs/a.jpg'},{src:'https://invalid.test/thumbs/b.jpg'},{src:'https://static.eporner.com/thumbs/c.jpg'}]});
  const xvFrames=sites.get('xv').coverSources({thumbnailUrl:['//cdn1-pic.xvideos-cdn.com/videos/thumbs/a.jpg','//bad.test/videos/thumbs/b.jpg','//cdn1-pic.xvideos-cdn.com/videos/thumbs/c.jpg']});
  ok(epFrames.previews.length===2&&xvFrames.previews.length===2,'EP XV preview frames reject unrelated hosts');
  choose('ph');await wait();
  click('#historyPref');await wait();
  window.lagHome=true;
  const pendingRec=load('',1,'weekly',null,true,'refresh');await wait();
  ok(recording&&!!window.releaseHome,'PH personalized refresh in flight');
  click('#historyPref');await wait();
  const pausedIds=epIds();
  releaseHome({videos:[{video_id:'late321',title:'delayed'}]});await pendingRec;await wait();
  ok(!recording&&personalized&&pausedIds&&pausedIds===epIds()&&$('#loading').hidden,'PH pausing history cancels stale personal request');
  window.lagHome=true;window.releaseHome=null;
  const hiddenRec=load('',1,'weekly',null,true,'refresh');await wait();
  const beforeHide=pgoRecs.seenCount();
  click('#dock button:last-child');await wait();
  releaseHome({videos:[{video_id:'late432',title:'delayed'}]});await hiddenRec;await wait();
  click('#dock button:first-child');await wait();
  ok(section==='forYou'&&epIds()===pausedIds&&beforeHide===pgoRecs.seenCount(),'PH opening a panel cancels hidden recommendations and preserves the existing home');
  window.lagHome=true;window.releaseHome=null;
  const pendingPrivate=load('',1,'weekly',null,true,'refresh');await wait();
  ok(!!window.releaseHome,'PH delayed request before private transition');
  const phSeen=pgoRecs.seenCount();
  click('#privacy');await wait();
  const privateIds=epIds();
  releaseHome({videos:[{video_id:'late654',title:'delayed'}]});await pendingPrivate;await wait();
  ok(privateIds&&privateIds===epIds()&&!personalized&&!homeCache.personal&&$('#loading').hidden&&!$('#grid .reason')&&
   pgoRecs.seenCount()===phSeen,'PH private ordinary batch survives session reset without old requests');
  click('#privacy');await wait();
  ok(!personalized&&!!grid.children.length&&!!$('#grid .lessLike'),'PH ordinary after leaving private mode');
  await testVerticalEmbed(wait,ok,click,choose);
  if(!window.testResult)window.testResult='PASS '+results.join(' | ');return;
 }
 const count=calls.length;
 click('#siteBrand');ok($('#sourceSheet').open&&$('#sourceSheet').scrollWidth<=$('#sourceSheet').clientWidth+1,'sheet width');
 $('#sourceSheet').close();await wait();ok(count===calls.length,'cancel');
 window.scrollTo(0,260);await wait();
 const y=scrollY;ok(y>0,'scroll');
 rememberSearch('alpha');window.pgoRecs.addCustomTag('alpha');window.pgoRecs.addBlock('authors','demo');
 choose('sample');await wait();
 ok(sites.get().id==='sample'&&grid.children[0]._pgoItem.site==='sample'&&!searches.length,'switch');
 ok(!window.pgoRecs.getBlocks().authors.length,'block isolation');ok(!window.pgoRecs.snapshotV2().customTags.includes('alpha'),'interest isolation');
 rememberSearch('beta');window.pgoRecs.addCustomTag('beta');
 choose('ph');await wait();
 ok(window.pgoRecs.getBlocks().authors.length===1,'block restore');ok(searches.join()==='alpha'&&window.pgoRecs.snapshotV2().customTags.join()==='alpha','restore interests');
 ok(Math.abs(scrollY-y)<3,'scroll restore '+scrollY+'/'+y);
 const old=load('delay',1,'relevance');await wait();
 ok(!!lag,'delayed response');choose('sample');await wait();choose('ph');await wait();
 const gridIds=()=>Array.from(grid.children,t=>t._pgoItem?.uid).join('|');
 const before=gridIds();ok(!!before,'restored grid');
 lag({videos:[{video_id:'late123',title:'late-response'}]});await old;await wait();
 ok(gridIds()===before&&!grid.textContent.includes('late-response'),'A-B-A');
 window.lagHome=true;
 const stale=load('',1,'newest',null,false,'refresh');await wait();
 ok(!!window.releaseHome,'delayed recommendation');
 choose('sample');await wait();choose('ph');await wait();
 const currentGrid=gridIds(),rec=JSON.stringify(window.pgoRecs.snapshotV2());
 releaseHome({videos:[{video_id:'late456',title:'late-home'}]});await stale;await wait();
 ok(currentGrid===gridIds()&&rec===JSON.stringify(window.pgoRecs.snapshotV2()),'recommendation A-B-A');
 click('#browse');await wait();
 ok(!$('#siteBrand').hidden&&$('#siteBrand').getBoundingClientRect().width>0,'secondary logo');
 choose('sample');await wait();
 ok(searches.join()==='beta'&&last.siteData.sample.searches.join()==='beta'&&last.searches.join()==='alpha','separate storage');
 click('#siteBrand');click('.sourceManage');await wait();
 ok($('#preferences').open&&!document.querySelector('[data-sub="sources"]').hidden,'source settings');
 window.offline=true;await portal.check('ph');ok(portal.status('ph')==='检测失败','manual failure');
 window.offline=false;await portal.check('ph');ok(portal.status('ph').includes('正常'),'retry');
 ok(sites.allowed('xv'),'XV migration');portal.setEnabled('xv',false);
 portal.setEnabled('sample',false);await wait();
 ok(sites.get().id==='ph'&&!portal.setEnabled('ph',false),'last source');
 portal.setEnabled('sample',true);$('#preferences').close();await wait();
 window.offline=true;choose('sample');await wait();
 ok(searches.join()==='beta','offline switch and retained data');
 portal.setEnabled('ph',false);await wait();
 const n=calls.length;
 await portal.check('ph');
 let rejected=false;
 try{await sites.get('ph').getHome({page:1},new AbortController().signal,[])}catch{rejected=true}
 ok(rejected&&calls.length===n,'disabled requests');
 portal.setEnabled('ph',true);
 const saved=JSON.parse(snapshot());
 saved.followingBySite.ph=[{site:'ph',profile:'model/test',value:'Test',author:true}];
 restore(saved);await wait();
 ok(sites.get().id==='sample'&&searches.join()==='beta','restart');
 ok(!following.length&&followingBySite.ph.length===1,'follow isolation');
 window.pgoBackup.mergeData({searches:['fromPH'],siteData:{sample:{searches:['fromSample']}}});
 ok(searches.join()==='beta,fromSample'&&JSON.parse(snapshot(true)).searches.join()==='alpha,fromPH','merge');
 window.offline=false;saved.prefs.activeSite='ph';
 window.pgoBackup.mergeData(saved,'replace');await wait();
 ok(sites.get().id==='ph'&&grid.children[0]?._pgoItem.site==='ph'&&following.length===1,'replace');
 const [one,two]=normalize({site:'ph',videos:[{title:'One',video_id:'same123'},{title:'Two',video_id:'next123'}]});
 queue.push(one,two);recording=true;
 recent.push({...one,position:8200},{site:'sample',siteId:one.siteId,uid:'sample:'+one.siteId,page:'about:blank#same123',position:31000});
 choose('sample');await wait();
 const sampleItem=grid.children[0]._pgoItem;
 queue.push(sampleItem);
 playAt(0);await wait();
 ok($('#likeNow').hidden&&!$('#downloadVideo').hidden,'cross-site controls');
 const opened=media.find(a=>a.action==='open');
 ok(opened?.site==='ph'&&opened.id===one.siteId&&opened.position===8200&&sites.get().id==='sample','cross-site queue');
 window.pgoVideo.progress(opened.serial,9000);
 ok(recent.find(x=>x.uid===one.uid).position===9000&&recent.find(x=>x.site==='sample').position===31000,'resume isolation');
 window.pgoVideo.running(opened.serial,true);
 await new Promise(resolve=>setTimeout(resolve,3600));
 ok(media.some(a=>a.action==='warm'&&a.site==='ph'&&a.id===two.siteId),'queue warm');
 setMini(true);const mark=media.length;
 await quickDownload(one);
 ok(jobs.some(j=>j.op==='start'&&j.id===one.siteId&&j.site==='ph'),'cross-site download');
 choose('ph');await wait();choose('sample');await wait();
 ok(mini&&playing&&currentItem.uid===one.uid&&!media.slice(mark).some(a=>a.action==='close')&&!jobs.some(j=>j.op==='cancel'||j.op==='pause'),'mini continues');
 click('#miniNext');await wait();
 ok(mini&&currentItem.uid===two.uid&&sites.get().id==='sample','mini next');
 const opens=media.filter(a=>a.action==='open').length;
 playAt(2);await wait();
 ok(media.filter(a=>a.action==='open').length===opens&&currentItem.uid===sampleItem.uid&&$('#stage video')?.srcObject,'local playback');
 const retry=await dlRequest('start',{id:'legacy123',limit:'best'});
 ok(!retry.error&&jobs.at(-1).site==='ph','legacy download');
 const blocked=await dlRequest('start',{site:'sample',id:'legacy123'});
 ok(blocked.error&&jobs.at(-1).site==='ph','unsupported download');
 stopPlayback();queue.length=0;recent.length=0;
 window.pausedJobs=[{site:'ph',id:one.siteId}];
 portal.setEnabled('ph',false);await wait();
 ok((await dlRequest('resume')).error&&!jobs.some(j=>j.op==='resume'),'disabled resume');
 ok(jobs.filter(j=>j.op==='sites').at(-1).enabledSites==='','demo site cannot enable native downloads');
 window.pausedJobs.push({site:'eporner',id:'AbC123'});
 portal.setEnabled('ph',true);await dlRequest('resume');
 ok(jobs.at(-1).op==='resume'&&jobs.at(-1).enabledSites==='ph','resume only enabled subset of mixed queue');
 window.pausedJobs=[];
 document.body.classList.add('verticalMode');
 ok(!portal.switchSite('ph')&&sites.get().id==='sample','immersive switch guard');
 document.body.classList.remove('verticalMode');
 portal.setEnabled('eporner',true);await wait();
 $('#dlUrl').value='https://www.eporner.com/video-AbC123/title/';await dlRequest('probe');
 ok(jobs.at(-1).site==='eporner'&&jobs.at(-1).id==='AbC123'&&jobs.at(-1).op==='probe','EP preserves case on paste');
 renderDownloads({message:'OK',files:[],engine:true,failed:[{site:'eporner',id:'AbC123',limit:'720',reason:'offline',private:true,title:'Hidden'}]});
 ok(!$('#failedList').textContent.includes('Hidden'),'private failed title remains hidden');
 click('#failedList button');await wait();
 ok(jobs.at(-1).site==='eporner'&&jobs.at(-1).op==='start'&&jobs.at(-1).quality==='720'&&jobs.at(-1).private==='1'&&!jobs.at(-1).title,'private EP retry');
 choose('eporner');await wait();
 ok(sites.get().id==='eporner'&&grid.children[0]?._pgoItem.uid==='eporner:same123','EP home');
 ok(calls.some(c=>c.kind==='removed'&&c.after==='cursor'),'EP removals cursor');
 await load('city',2,'relevance');await wait();
 ok(sort.value==='newest'&&$('#next').disabled&&calls.some(c=>c.site==='eporner'&&c.value==='city'&&c.sort==='newest'),'EP page and order');
 await catalog(false);await wait();
 ok($('#chips').textContent.includes('Travel'),'EP categories');
 click('#chips button');await wait();
 ok(calls.some(c=>c.site==='eporner'&&c.value==='Travel'),'EP category search');
 const ep=grid.children[0]._pgoItem;
 queue.push(ep);folders[0].items.push(ep);
 const legacy=JSON.parse(snapshot());
 legacy.queue=[];legacy.held=[{scope:'queue',reason:'disabled',record:pack(ep)}];
 window.rankedRows=[ep.siteId,'fresh777'];
 window.pgoBackup.mergeData(legacy,'replace');await wait();
 window.rankedRows=null;
 ok(queue[0]?.uid===ep.uid&&!held.length&&folders[0].items[0]?.uid===ep.uid,'EP restore');
 ok(ranked('eporner')&&gridIds()==='eporner:fresh777','EP restore excludes saved items from ranked feed');
 choose('ph');await wait();
 const delayedPh=load('delay',1,'relevance');await wait();
 choose('eporner');await wait();choose('ph');await wait();
 const originalGrid=gridIds();
 lag({videos:[{video_id:'late999',title:'late-PH'}]});await delayedPh;await wait();
 ok(!!originalGrid&&originalGrid===gridIds()&&!gridIds().includes('late999'),'PH-EP-PH');
 ok(!calls.some(a=>a.site==='eporner'&&a.value==='alpha'),'EP independent interests');
 for(const target of ['sample','eporner','sample','ph','eporner','ph']){
  const from=sites.get().id;
  choose(target);await wait();
  ok(sites.get().id===target&&grid.children.length&&Array.from(grid.children).every(t=>t._pgoItem?.site===target),from+' to '+target);
 }
 choose('eporner');await wait();await load('badFields',1,'newest');
 ok(note.textContent.includes('未识别到有效视频')&&!grid.children.length,'bad EP metadata');
 choose('ph');await wait();
 const beforeLocal=calls.length;
 choose('sample');await wait();
 const expectCase=async(q,pattern,n)=>{
  await load(q,1,'newest');await wait();
  ok(pattern.test(note.textContent)&&grid.children.length===n,q+' '+note.textContent);
 };
 await expectCase('空结果',/没有找到视频/,0);
 await expectCase('结构变化',/结构变化/,0);
 await expectCase('字段缺失',/缺少有效视频编号/,0);
 await expectCase('部分缺失',/跳过/,22);
 await expectCase('重复分页',/视频/,24);
 await load('重复分页',2,'newest',null,false,'next');
 ok(page===1&&grid.children.length===24&&$('#next').disabled&&note.textContent.includes('重复'),'duplicate page');
 await load('重复分页',1,'newest');
 prefs.infinite=true;await window.pgoInfinite.more();prefs.infinite=false;
 ok(page===1&&$('#next').disabled&&grid.children.length===24&&note.textContent.includes('重复'),'duplicate infinite');
 await expectCase('来源故障',/不可用/,0);
 ok(calls.length===beforeLocal&&queue[0].uid===ep.uid&&folders[0].items[0].uid===ep.uid,'failure isolation');
 queue.push(sampleItem,one);
 const localBackup=JSON.parse(snapshot());
 ok(!JSON.parse(snapshot(true)).queue.some(i=>i.site==='sample'),'local only');
 portal.setEnabled('sample',false);await wait();
 ok(queue.some(i=>i.uid===sampleItem.uid)&&sites.get().id==='ph','disabled local asset');
 window.pgoBackup.mergeData(localBackup,'replace');await wait();
 ok(queue[1]?.uid===sampleItem.uid,'three source restore');
 choose('eporner');await wait();choose('ph');await wait();
 playAt(2);await wait();playAt(1);await wait();
 ok(currentItem.uid===sampleItem.uid&&sites.get().id==='ph','PH to local queue');
 queue.splice(1);recent.length=0;
 const countNative=media.filter(a=>a.action==='open').length;
 playAt(0);await wait();
 const nativeEp=media.findLast(m=>m.action==='open');
 ok(nativeEp?.site==='eporner'&&nativeEp.id===ep.siteId&&sites.get().id==='ph'&&!$('#stage iframe')&&$('.epBack')?.href===ep.page,'EP native after lookup on PH home');
 window.pgoVideo.firstFrame(nativeEp.serial,82,'prebuffer');
 ok(mediaReport().includes('EP Media3 · 首帧')&&mediaReport().includes('82ms · 预缓冲'),'EP native first frame diagnostic');
 window.pgoVideo.failed(nativeEp.serial,'format');await wait();
 ok(sites.get().id==='ph'&&$('#stage iframe')?.src==='https://www.eporner.com/embed/same123/?autoplay=1'&&$('.epBack')?.href===ep.page,'official player and backlink');
 ok($('#stage iframe').allow.includes("autoplay 'src'")&&$('#stage iframe').allow.includes('xr-spatial-tracking'),'EP grants scoped autoplay');
 window.embedFailure($('#stage iframe').src,'HTTP 400');
 ok($('#stage iframe')?.src==='https://www.eporner.com/embed/same123/'&&!$('#stage iframe').allow.includes('autoplay'),'EP retry original URL once');
 window.embedBackground();await wait();ok(!$('#stage iframe')&&stage.textContent.includes('后台'),'EP release on background');
 click('#stage button');await wait();ok(!$('#stage iframe')&&window.pgoVideo.isNative(),'EP foreground manual retry starts native');
 ok(!$('#downloadVideo').hidden&&!$('#toVerticalBtn').hidden&&media.filter(a=>a.action==='open').length===countNative+2,'EP native download and vertical entry');
 click('#downloadVideo');await wait();
 ok(jobs.at(-1).site==='eporner'&&jobs.at(-1).id===ep.siteId&&jobs.at(-1).op==='start'&&sites.get().id==='ph','EP player download on PH home');
 stopPlayback();window.epOffline=true;playAt(0);await wait();
 ok(!$('#stage iframe')&&$('#stage').textContent.includes('无法核对')&&media.filter(a=>a.action==='open').length===countNative+2,'EP unavailable stops before native playback');
 stopPlayback();window.epOffline=false;ok(!calls.some(a=>a.kind==='status'&&a.value.includes(',')),'no bulk submission');
 window.removeEp=true;await epMaintenance.checkOne(ep.siteId);
 ok(!queue.length&&!folders[0].items.length&&!recent.some(x=>x.uid===ep.uid),'EP purge');
 ok(!canDownloadItem(ep)&&(await dlRequest('start',{site:'eporner',id:ep.siteId})).error,'removed EP item cannot start');
 const expired=sites.get('eporner').normalize({videos:[{url:'https://www.eporner.com/video-old123/demo/',id:'old123'}]})[0];
 queue.push(expired);window.expired=true;prefs.epChecked=0;await epMaintenance.run(true);
 ok(!queue.length&&prefs.epChecked>0,'cursor purge');
 await load('',1,'weekly');await wait();
 ok(grid.children[0]?._pgoItem.site==='ph','PH still works');
 const ph=sites.get('eporner');
 ok(!ph.normalize({videos:[{url:'https://www.eporner.com.invalid/video-abcde/x/',id:'abcde'}]}).length,'forged domain');
 ok(!ph.normalize({videos:[{url:'https://www.eporner.com/video-abcde/x/',id:'abcde',embed:'https://example.invalid/embed/abcde/'}]}).length,'foreign embed');
 portal.setEnabled('xv',true);await wait();
 choose('xv');await wait();
 ok(ranked('xv')&&grid.children.length===1,'XV ranked default with sample sites');
 const beforeXV=calls.length;click('#mobileTabs button:nth-child(3)');await wait();
 ok(grid.children.length===1&&calls.length===beforeXV+1&&!xvCalls.length,'XV local home');
 const xv=sites.get('xv');
 for(const bad of ['https://www.xvideos.com.invalid/video.demo/abc','https://www.xvideos.com/embedframe/demo?token=1','https://www.xvideos.com/video.foo/bar/baz']){
  let invalid=false;try{xv.route(bad)}catch{invalid=true}ok(invalid,'XV rejected');
 }
 input.value='https://www.xvideos.com/video.demo123/title?share=test';
 openInput();await wait();
 const nativeXV=media.findLast(m=>m.action==='open');
 ok(nativeXV.site==='xv'&&nativeXV.id==='demo123'&&!stage.querySelector('iframe'),'XV link uses native id');
 window.pgoVideo.failed(nativeXV.serial,'format');await wait();
 ok(currentItem?.uid==='xv:demo123'&&stage.querySelector('iframe')?.src==='https://www.xvideos.com/embedframe/demo123?autoplay=1'&&!$('#downloadVideo').hidden&&calls.length===beforeXV+1,'XV embed and download');
 window.embedFailure('https://www.xvideos.com/embedframe/other','HTTP 404');
 ok(!!stage.querySelector('iframe'),'XV stale error');
 window.embedFailure(stage.querySelector('iframe').src,'HTTP 404');
 ok(stage.querySelector('iframe')?.src==='https://www.xvideos.com/embedframe/demo123','XV retry without autoplay hint');
 window.embedFailure(stage.querySelector('iframe').src,'HTTP 404');
 ok(stage.textContent.includes('404')&&!stage.querySelector('iframe'),'XV error');
 click('#stage button');await wait();ok(window.pgoVideo.isNative()&&!stage.querySelector('iframe'),'XV native retry');
 const savedXV=unpack([pack(currentItem)])[0];
 ok(savedXV.uid===currentItem.uid&&!savedXV.page.includes('share'),'XV round trip');
 setMini(true);choose('ph');await wait();
 ok(mini&&currentItem.site==='xv'&&sites.get().id==='ph','XV mini');
 portal.setEnabled('xv',false);await wait();
 ok(!playing&&!stage.querySelector('iframe')&&!sites.allowed('xv')&&!window.pgoVideo.isNative()&&!media.findLast(m=>m.action==='prime').enabledSites.includes('xv'),'XV disabled stops native and clears permissions');
 prefs.private=true;applyPrefs();rememberSearch('private');
 ok(!searches.includes('private'),'private');
 await writes;await wait();if(window.testResult?.startsWith('FAIL'))return;
 if(!window.testResult)window.testResult='PASS '+results.join(' | ');
}
try{
 const file=path.join(dir,'check.html');
 const html=source.replace('<head>','').replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src blob:; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
 .replace('const platform=(()=>{',()=> 'const platform=('+mockPlatform+')();const unusedPlatform=(()=>{return platform;')
 .replace('<script>',()=>'<script>setInterval(()=>{const msg=window.testResult;if(/^(PASS|FAIL)/.test(msg))parent.postMessage(msg,"*")},40);window.onerror=(msg,url,line)=>{window.testResult="FAIL "+msg+" "+line};window.onunhandledrejection=e=>window.testResult="FAIL "+e.reason.stack</script><script>')
 .replace('</script></html>',()=>'</script><script>const testVerticalEmbed='+require('./vertical-embed.cjs')+';('+test+')('+release+').catch(e=>window.testResult="FAIL "+e.message+" "+e.stack.slice(0,150)+" "+results.join(" "))</script></html>');
 for(const [width,boot=''] of [[320],[390],...(release?[[320,'?eporner'],[390,'?xv']]:[])]){
  fs.writeFileSync(file,`<body><iframe width="${width}" height="800" src="child.html${boot}"></iframe><script>onmessage=e=>document.body.textContent=e.data</script></body>`);
  fs.writeFileSync(path.join(dir,'child.html'),width===320?html.replace('</style>','body{font-size:20px!important}</style>'):html);
  const out=execFileSync(browser,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--window-size='+width+',840','--virtual-time-budget=24000','--dump-dom',pathToFileURL(file).href],{timeout:30000,encoding:'utf8',maxBuffer:4000000,windowsHide:true,stdio:['ignore','pipe','ignore']});
  const status=out.match(/<body[^>]*>(PASS|FAIL)[^<]*/)?.[0];
  console.log(width,status||'incomplete');
  if(!status?.includes('PASS')||!status.includes('width='+width+' |'))process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
