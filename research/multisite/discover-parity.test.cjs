// Offline Android WebView checks. Uses the real bundle with a synthetic platform bridge.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const source=process.argv.includes('--release')?fs.readFileSync('build/generated/pgo/index.html','utf8'):
 execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; . ./bundle.ps1; Get-PGoPage Android'],{encoding:'utf8',maxBuffer:3000000});
function mockPlatform(){
 window.requests=[];
 return {mobile:true,name:'offline',relay:()=>false,heartbeat(){},read:async()=>({revision:'0',data:{prefs:{
  enabledSites:['ph','xv','eporner'],activeSite:'xv',mode:'all',infinite:false,epChecked:Date.now()
 }}}),save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),playback:async()=>({}),
 downloads:{request:async()=>({files:[],engine:true,pending:[]})},feed:async p=>{
  const a=Object.fromEntries(p);requests.push(a);
  if(a.site==='xv'){
   const sample=(key,time,views,extra='')=>'<article><a href="/video.'+key+'/demo">HD in title '+key+'</a><span class="duration">'+time+'</span><span class="metadata">'+views+'</span>'+extra+'</article>';
   if(a.value==='unknown')return {site:'xv',html:sample('missing','','')};
   if(a.value==='markers')return {site:'xv',html:
    '<article><a href="/video.mixed1/demo">One</a><time datetime="PT15M">15 minutes</time><i class="video-hd-mark"></i><time datetime="'+new Date().toISOString()+'"></time></article>'+
    sample('mixed2','4 分钟 59 秒','', '<span class="quality">480p</span>')+
    sample('mixed3','300','', '<span class="quality">1080p60</span>')};
   const first=sample('demo1','7 min','7K views','<span class="tags"><a href="/tags/winter">Winter</a></span><span class="video-hd-mark">HD</span><time datetime="'+new Date().toISOString()+'"></time>')+
    sample('demo2','1:59','10K views','<time datetime="2000-01-01"></time>')+sample('demo3','','');
   const second=sample('demo4','PT8M','5M views')+sample('demo5','PT1M','1M views');
   return {site:'xv',html:'<nav><a href="/c/Mountains">Mountains</a></nav>'+(a.page==='2'?second:first)};
  }
  if(a.site==='eporner'){
   if(a.kind==='categories')return {categories:[{name:'Travel'}]};
   if(a.kind==='removed')return {removed:[]};
   if(a.value==='seconds')return {page:+a.page,total_pages:1,videos:[299,300,900,1800].map((sec,i)=>({
    id:'ep'+i,url:'https://www.eporner.com/video-ep'+i+'/sample/',title:'Demo '+i,length_sec:sec,
    added:Math.floor(Date.now()/1000)-(i*6+1)*86400,quality:i?{max:'480p'}:{available:[360,720]}
   }))};
   return {page:+a.page,total_pages:1,videos:['one','two'].map((id,i)=>({
    id,url:'https://www.eporner.com/video-'+id+'/sample/',title:'EP '+id,keywords:i?'Blue, HD':'Spring, Forest',length_min:'4:31',
    added:i?'2000-05-01':new Date().toISOString(),quality:i?{max:'480p'}:{max:'1080p',available:['720p','1080p']},
    categories:[{id:5,name:'Studio',slug:'studio'}]
   }))};
  }
  return {videos:[{video_id:'phdemo',title:'PH',tags:['ph-only'],duration:180,quality:'1080p',publish_date:new Date().toISOString()},
   {video_id:'phdemo2',title:'HD',duration:'15:00',quality:'480p',publish_date:new Date(Date.now()-36*3600000).toISOString()}]};
 }};
}
async function test(){
 const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
 const ok=(v,label)=>{if(!v)throw Error(label+' · '+note.textContent+' · '+$('#catalogState').textContent)};
 const ids=()=>[...grid.children].map(t=>t._pgoItem.siteId).join(',');
 const change=(sel,v)=>{const el=$(sel);el.value=v;el.dispatchEvent(new Event('change'))};
 const keyword=word=>[...$('#chips').children].find(b=>b.textContent===word);
 function checkSuggestions(mode){
  input.dispatchEvent(new Event('focus'));
  const text=$('#searchSuggest').textContent;
  ok(!$('#searchSuggest').hidden&&text.includes('Winter')&&text.includes('Mountains'),'XV '+mode+' suggestions '+text);
 }
 async function checkTabs(site){
  for(const [index,order,kind] of [[1,'featured','best'],[3,'newest','fresh'],[2,'weekly','home']]){
   $('#mobileTabs').children[index].click();await tick();
   ok(sort.value===order&&$('#mobileTabs').children[index].classList.contains('chosen'),site+' selected '+order);
   if(site==='xv')ok(requests.at(-1).kind===kind,site+' request '+kind);
   if(site==='eporner')ok(requests.at(-1).sort===order,site+' request '+order);
  }
 }
 await tick();
 ok(sites.get().id==='xv'&&ids()==='demo1,demo2,demo3','XV listing '+ids());
 ok(!$('#filterQuality').disabled&&!$('#filterTime').disabled,'XV metadata');
 change('#filterQuality','hd');ok(ids()==='demo1','XV explicit HD only');
 $('#filterReset').click();change('#filterTime','daily');ok(ids()==='demo1','XV date missing or expired');
 $('#filterReset').click();change('#filterDuration','medium');ok(ids()==='demo1','XV minutes');
 $('#filterReset').click();await tick();
 ok(personalized&&homeCache.batch&&$('#mobileTabs .chosen')===$('#mobileTabs button:first-child'),'XV ranked start');
 checkSuggestions('ranked');
 $('#mobileTabs').children[2].click();await tick();
 ok(!personalized&&!homeCache.batch,'XV ordinary home');
 checkSuggestions('ordinary');
 $('#browse').click();await tick();
 ok(keyword('Mountains'),'XV categories');$('#categoryTabs').children[1].click();await tick();
 ok(keyword('Winter')&&keyword('Mountains'),'XV keyword discovery');
 change('#letter','w');await tick();ok(keyword('Winter')&&!keyword('Mountains'),'XV letter');
 keyword('Winter').click();await tick();
 ok(requests.at(-1).kind==='search'&&requests.at(-1).value==='Winter','XV keyword routed to search');
 ok(sort.value==='relevance'&&sort.options[1].hidden&&sort.options[0].textContent==='站点顺序','XV local modes');
 ok($('#feedTools').scrollWidth<=$('#feedTools').clientWidth+1,'feed tools fit '+innerWidth);
 const count=requests.length;
 change('#sort','views');ok(ids()==='demo2,demo1,demo3','XV views');
 change('#sort','longest');ok(ids()==='demo1,demo2,demo3','XV duration');
 change('#sort','shortest');ok(ids()==='demo2,demo1,demo3'&&requests.length===count,'XV local sorting');
 const priorTiles=[...grid.children];
 prefs.infinite=true;await window.pgoInfinite.more();prefs.infinite=false;await tick();
 ok(priorTiles.every((tile,i)=>grid.children[i]===tile)&&ids()==='demo2,demo1,demo3,demo5,demo4','XV sorts only new tiles on scroll '+ids());
 change('#sort','longest');ok(ids()==='demo4,demo1,demo2,demo5,demo3','XV explicit sort across all loaded pages');
 change('#sort','relevance');ok(ids()==='demo1,demo2,demo3,demo4,demo5','XV original order');
 $('#browse').click();await tick();keyword('Mountains').click();await tick();
 ok(requests.at(-1).kind==='category','XV category route');
 change('#sort','views');ok(ids()==='demo2,demo1,demo3','XV category local sorting');
 await load('unknown',1,'relevance');await tick();
 ok($('#filterTime').disabled&&$('#filterDuration').disabled&&$('#filterQuality').disabled,'missing filter metadata');
 ok(sort.querySelector('[value="views"]').disabled&&sort.querySelector('[value="longest"]').disabled,'unavailable sort data');
 await load('markers',1,'relevance');await tick();
 change('#filterQuality','hd');ok(ids()==='mixed1,mixed3','XV badge and fps suffix '+ids());
 change('#filterTime','daily');ok(ids()==='mixed1','XV duration and date in two time elements');
 $('#filterReset').click();change('#filterDuration','short');ok(ids()==='mixed2','XV minute and second units');
 $('#filterReset').click();await checkTabs('xv');
 portal.switchSite('eporner');await tick();
 ok(ids()==='one,two'&&!sort.options[1].hidden&&sort.options[3].textContent==='评分最高','EP order '+ids());
 input.dispatchEvent(new Event('focus'));
 const suggestions=$('#searchSuggest').textContent;
 ok(personalized&&suggestions.includes('Spring')&&!suggestions.includes('Winter')&&!suggestions.includes('Mountains'),'EP ranked suggestions isolated '+suggestions);
 change('#filterTime','daily');ok(ids()==='one','EP date');
 $('#filterReset').click();change('#filterQuality','hd');ok(ids()==='one','EP quality');
 $('#filterReset').click();$('#browse').click();await tick();$('#categoryTabs').children[1].click();await tick();
 ok(keyword('Travel')&&keyword('Forest')&&keyword('Studio')&&!keyword('Winter'),'EP keywords isolated');
 keyword('Forest').click();await tick();
 ok(requests.at(-1).kind==='list'&&requests.at(-1).value==='Forest'&&requests.at(-1).sort==='newest','EP keyword search');
 ok($('#feedTools').scrollWidth<=$('#feedTools').clientWidth+1,'EP tools fit '+innerWidth);
 await load('seconds',1,'newest');await tick();
 for(const [i,d] of ['short','medium','long','xl'].entries()){
  change('#filterDuration',d);ok(ids()==='ep'+i,'EP duration boundary '+d+' '+ids());
 }
 $('#filterReset').click();change('#filterQuality','hd');ok(ids()==='ep0','EP available resolutions');
 $('#filterReset').click();change('#filterTime','weekly');ok(ids()==='ep0','EP numeric date');
 $('#filterReset').click();await checkTabs('eporner');
 portal.switchSite('ph');await tick();
 ok(sort.options[0].textContent==='相关度'&&sort.options[3].textContent==='精选'&&sort.querySelector('[value="views"]').hidden,'PH sorting restored');
 ok($('#categoryTabs').children[1].textContent==='标签'&&$('#localFilterHint').hidden&&!$('#filterTime').disabled,'PH controls restored');
 ok($('#letter').value==='a'&&$('#letter').querySelector('[value="*"]').hidden,'PH letter restored');
 await load('search',2,'relevance');await tick();
 change('#filterQuality','hd');ok(ids()==='phdemo','PH 1080p and explicit SD');
 const beforeReset=requests.length;
 $('#filterReset').click();await tick();
 ok(page===2&&ids()==='phdemo,phdemo2'&&requests.length===beforeReset,'PH clear local filters retains page');
 change('#filterTime','daily');await tick();
 ok(ids()==='phdemo'&&requests.at(-1).period==='daily','PH daily cut-off');
 $('#filterReset').click();await tick();
 ok(ids()==='phdemo,phdemo2'&&!requests.at(-1).period,'PH clear period');
 change('#filterDuration','short');await load('',1,'featured');await tick();
 ok(ids()==='phdemo','PH active filter before ranked fetch');
 const beforeClear=requests.length;
 $('#filterReset').click();await tick();
 ok(ids()==='phdemo,phdemo2'&&requests.length===beforeClear,'PH complete ranked batch after reset '+ids());
 await checkTabs('ph');
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-discovery-'));
try{
 const html=source.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
  .replace('const platform=(()=>{',()=> 'const platform=('+mockPlatform+')();const unusedPlatform=(()=>{return platform;')
  .replace('<script>',()=>'<script>window.onerror=(s,f,n)=>parent.postMessage("FAIL "+s+" line "+n,"*");window.onunhandledrejection=e=>parent.postMessage("FAIL "+e.reason.stack,"*")</script><script>')
  .replace('</script></html>',()=>'</script><script>('+test+')().then(()=>parent.postMessage("PASS "+innerWidth,"*"),e=>parent.postMessage("FAIL "+e.stack,"*"))</script></html>');
 fs.writeFileSync(path.join(dir,'child.html'),html);
 for(const width of [320,390]){
  const file=path.join(dir,'test.html');
  fs.writeFileSync(file,'<body><iframe width="'+width+'" height="800" src="child.html"></iframe><script>onmessage=e=>{if(!document.body.textContent.startsWith("FAIL"))document.body.textContent=e.data}</script></body>');
  const out=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=5000','--dump-dom',pathToFileURL(file).href],{timeout:18000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
  const msg=out.match(/<body>([^<]+)/)?.[1];
  console.log('discover',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
