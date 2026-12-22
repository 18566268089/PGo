// Offline Android WebView checks. Uses the real bundle with a synthetic platform bridge.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const source=process.argv.includes('--release')?fs.readFileSync('build/generated/pgo/index.html','utf8'):
 execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; . ./bundle.ps1; Get-PGoPage Android'],{encoding:'utf8',maxBuffer:3000000});
function mockPlatform(){
 window.requests=[];
 return {mobile:true,name:'offline',relay:()=>false,heartbeat(){},read:async()=>({revision:'0',data:{prefs:{
  enabledSites:['ph'],activeSite:'ph',mode:'all',infinite:false
 }}}),save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),playback:async()=>({}),
 downloads:{request:async()=>({files:[],engine:true,pending:[]})},feed:async p=>{
  const a=Object.fromEntries(p);
  // Background metadata lookups are independent of reloading or paging the feed.
  if(a.kind==='removed')return {removed:[]};
  if(a.kind==='detail')return {videos:[]};
  requests.push(a);
  if(a.kind==='profile'){
   const row=(id,duration,meta='')=>'<li><a href="/model/demo">Demo</a><a href="/view_video.php?viewkey='+id+'">Work '+id+'</a><span class="duration">'+duration+'</span>'+meta+'</li>';
   const meta=(date,quality)=>'<time datetime="'+date+'"></time><span class="quality">'+quality+'</span>';
   const first=a.page==='1';
   return {html:'<ul class="videoUList">'+(first?row('short101','2:24')+row('long101','16:00'):
    row('long101','16:00')+row('short102','4:00',meta(new Date().toISOString(),'480p'))+
    row('long102','23:45',meta('2000-01-01','1080p')))+'</ul>'+
    (first?'<a class="orangeButton" href="?page=2">Next</a>':''),tab:a.tab,finalTab:a.tab};
  }
  if(a.q==='Demo'){
   const now=new Date().toISOString(),old='2000-01-01';
   const row=(video_id,author,duration,hd,publish_date)=>({video_id,title:video_id,author,duration,hd,publish_date});
   return {videos:[row('match101','Demo','2:31',1,now),row('match102','Demo','17:00',0,old),
    row('match103','Demo','7:00',0),row('match104','Demo','7:01',0,'2099-01-01'),
    row('other101','Other','3:00',1,old),row('other102','Other','24:00',0,now)]};
  }
  return {videos:[{video_id:a.q?'stale101':'home101',title:'PH',duration:'1:23',hd:1,publish_date:new Date().toISOString()}]};
 }};
}
async function test(){
 const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
 const ids=()=>[...grid.children].map(t=>t._pgoItem?.siteId).join(',');
 const failures=[];
 const ok=(v,label)=>{if(!v)failures.push(label+' ['+section+' p'+page+' '+ids()+']')};
 const visible=el=>!!el?.getClientRects().length;
 async function change(sel,value){
  const el=$(sel);
  ok(visible(el)&&!el.disabled,sel+' available');
  el.value=value;el.dispatchEvent(new Event('change'));await tick();
 }
 async function reset(){
  const el=$('#filterReset');
  ok(visible(el)&&!el.disabled,'reset available');
  el.click();await tick();
  ok(!$('#filterTime').value&&!$('#filterDuration').value&&!$('#filterQuality').value&&el.disabled,'cleared controls');
 }
 function toolsFit(label){
  const tools=$('#feedTools');
  ok(visible(tools)&&tools.scrollWidth<=tools.clientWidth+1,label+' tools overflow '+tools.scrollWidth+'/'+tools.clientWidth);
  const retry=$('#retry'),r=retry.getBoundingClientRect();
  ok(visible(retry)&&retry.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),label+' refresh target');
 }
 async function expand(){
  if(!visible($('#advFilters')))$('#filterToggle').click();
  await tick();
  ok(visible($('#filterToggle'))&&visible($('#filterDuration'))&&!$('#filterDuration').disabled,'filter controls');
 }
 function missing(){
  ok($('#filterTime').disabled&&$('#filterQuality').disabled,'missing fields disabled');
  const hint=$('#localFilterHint');
  ok(visible(hint)&&hint.textContent.includes('日期')&&hint.textContent.includes('高清'),'missing fields explained');
 }
 await tick();
 // A stale search cache must not replace profile works when the duration changes.
 await load('old',1,'relevance');await tick();
 ok(ids()==='stale101','search fixture');
 toolsFit('search');
 await expand();await change('#filterDuration','short');toolsFit('filtered search');
 await reset();
 await openProfile('https://www.pornhub.com/model/demo','model','videos');await tick();
 ok(ids()==='short101,long101','profile fixture');
 toolsFit('profile');await expand();missing();
 const more=$('#moreProfiles');
 let count=requests.length;
 await change('#filterDuration','xl');
 ok(!ids()&&visible(more)&&!more.disabled,'profile empty filter retains more');
 await change('#filterDuration','short');
 ok(ids()==='short101'&&page===1&&activeFilter?.profile==='model/demo','profile duration');
 toolsFit('filtered profile');
 ok(visible(more)&&!more.disabled&&!$('#next').disabled&&requests.length===count,'more available');
 more.click();await tick();
 ok(ids()==='short101,short102'&&page===2&&requests.length===count+1,'filtered append');
 await reset();
 ok(ids()==='short101,long101,short102,long102'&&page===2&&more.disabled&&$('#next').disabled&&!$('#prev').disabled,'profile reset and end');
 ok(visible($('#filterTime'))&&!$('#filterTime').disabled&&visible($('#filterQuality'))&&!$('#filterQuality').disabled,'profile page two metadata enables filters');
 await change('#filterTime','daily');
 ok(ids()==='short102'&&page===2,'profile date excludes missing and old dates');
 await reset();await change('#filterQuality','hd');
 ok(ids()==='long102'&&page===2,'profile HD excludes missing quality and 480p');
 await reset();
 ok(requests.length===count+1&&activeFilter?.tab==='videos','profile reset local');
 // The two name-search tabs have independent result sets and must retain their explanation.
 const author={site:'ph',author:true,value:'Demo',label:'作者'};
 await load('Demo',2,'newest',author);await tick();
 const matched='match101,match102,match103,match104';
 ok(ids()===matched&&$('#matchedTab').classList.contains('primary'),'matched fixture');
 await expand();count=requests.length;
 await change('#filterDuration','short');
 ok(ids()==='match101','matched duration');
 $('#relatedTab').click();await tick();
 ok(ids()==='other101'&&grid.querySelector('.reason'),'related duration and reason');
 await reset();
 ok(ids()==='other101,other102'&&$('#relatedTab').classList.contains('primary')&&page===2,'related tab and page retained');
 await change('#filterTime','daily');
 ok(ids()==='other102'&&$('#relatedTab').classList.contains('primary')&&page===2,'related date');
 $('#matchedTab').click();await tick();
 ok(ids()==='match101','matched date');
 await reset();await change('#filterQuality','hd');
 ok(ids()==='match101'&&page===2,'matched HD');
 await reset();
 ok(ids()===matched&&requests.length===count&&page===2,'matched reset local');
 // Exercise the actual follow refresh path, with and without dates.
 following.splice(0,following.length,author);
 await openFollowingUpdates();await tick();
 ok(ids()===matched&&section==='followingFeed','follow fixture');
 await expand();count=requests.length;
 await change('#filterTime','daily');
 ok(ids()==='match101'&&section==='followingFeed','follow date');
 await reset();await change('#filterDuration','long');
 ok(ids()==='match102'&&section==='followingFeed','follow duration');
 await reset();await change('#filterQuality','hd');
 ok(ids()==='match101'&&section==='followingFeed','follow HD');
 await reset();
 ok(ids()===matched&&section==='followingFeed'&&requests.length===count,'follow reset local');
 following.splice(0,following.length,profileRef('https://www.pornhub.com/model/demo'));
 await openFollowingUpdates();await tick();
 ok(ids()==='short101,long101'&&section==='followingFeed','profile follow fixture');
 await expand();missing();
 await change('#filterDuration','short');
 ok(ids()==='short101'&&section==='followingFeed','profile follow duration');
 await reset();
 ok(ids()==='short101,long101'&&section==='followingFeed','profile follow reset');
 $('#privacy').click();await tick();
 ok(!ids()&&!listCache&&section==='following'&&prefs.private,'private mode clears PH follow results');
 if(failures.length)throw Error(failures.join(' / '));
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-profile-filters-'));
try{
 const html=source.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
  .replace('const platform=(()=>{',()=> 'const platform=('+mockPlatform+')();const unusedPlatform=(()=>{return platform;')
  .replace('<script>',()=>'<script>window.onerror=(s,f,n)=>parent.postMessage("FAIL "+s+" line "+n,"*");window.onunhandledrejection=e=>parent.postMessage("FAIL "+e.reason.stack,"*")</script><script>')
  .replace('</script></html>',()=>'</script><script>('+test+')().then(()=>parent.postMessage("PASS "+innerWidth,"*"),e=>parent.postMessage("FAIL "+e.stack,"*"))</script></html>');
 fs.writeFileSync(path.join(dir,'child.html'),html);
 for(const width of [320,390]){
  const file=path.join(dir,'test.html');
  fs.writeFileSync(file,'<body><iframe width="'+width+'" height="800" src="child.html"></iframe><script>onmessage=e=>{if(!document.body.textContent.startsWith("FAIL"))document.body.textContent=e.data}</script></body>');
  const out=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=10000','--dump-dom',pathToFileURL(file).href],{timeout:18000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
  const msg=out.match(/<body>([^<]+)/)?.[1];
  console.log('profile-filters',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
