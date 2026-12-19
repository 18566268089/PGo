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
   const first=sample('demo1','7 min','7K views','<span class="tags"><a href="/tags/winter">Winter</a></span><span class="video-hd-mark">HD</span><time datetime="'+new Date().toISOString()+'"></time>')+
    sample('demo2','1:59','10K views','<time datetime="2000-01-01"></time>')+sample('demo3','','');
   return {site:'xv',html:'<nav><a href="/c/Mountains">Mountains</a></nav>'+(a.page==='2'?sample('demo4','PT8M','5M views'):first)};
  }
  if(a.site==='eporner'){
   if(a.kind==='categories')return {categories:[{name:'Travel'}]};
   if(a.kind==='removed')return {removed:[]};
   return {page:+a.page,total_pages:1,videos:['one','two'].map((id,i)=>({
    id,url:'https://www.eporner.com/video-'+id+'/sample/',title:'EP '+id,keywords:i?'Blue, HD':'Spring, Forest',length_min:'4:31',
    added:i?'2000-05-01':new Date().toISOString(),quality:i?{max:'480p'}:{max:'1080p',available:['720p','1080p']},
    categories:[{id:5,name:'Studio',slug:'studio'}]
   }))};
  }
  return {videos:[{video_id:'phdemo',title:'PH',tags:['ph-only']}]};
 }};
}
async function test(){
 const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
 const ok=(v,label)=>{if(!v)throw Error(label+' · '+note.textContent+' · '+$('#catalogState').textContent)};
 const ids=()=>[...grid.children].map(t=>t._pgoItem.siteId).join(',');
 const change=(sel,v)=>{const el=$(sel);el.value=v;el.dispatchEvent(new Event('change'))};
 const keyword=word=>[...$('#chips').children].find(b=>b.textContent===word);
 await tick();
 ok(sites.get().id==='xv'&&ids()==='demo1,demo2,demo3','XV listing '+ids());
 ok(!$('#filterQuality').disabled&&!$('#filterTime').disabled,'XV metadata');
 change('#filterQuality','hd');ok(ids()==='demo1','XV explicit HD only');
 $('#filterReset').click();change('#filterTime','daily');ok(ids()==='demo1','XV date missing or expired');
 $('#filterReset').click();change('#filterDuration','medium');ok(ids()==='demo1','XV minutes');
 $('#filterReset').click();await tick();
 input.dispatchEvent(new Event('focus'));
 ok($('#searchSuggest').textContent.includes('Winter')&&$('#searchSuggest').textContent.includes('Mountains'),'XV suggestions');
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
 prefs.infinite=true;await window.pgoInfinite.more();prefs.infinite=false;await tick();
 ok(ids()==='demo2,demo1,demo4,demo3','XV appended and sorted '+ids());
 change('#sort','relevance');ok(ids()==='demo1,demo2,demo3,demo4','XV original order');
 $('#browse').click();await tick();keyword('Mountains').click();await tick();
 ok(requests.at(-1).kind==='category','XV category route');
 change('#sort','views');ok(ids()==='demo2,demo1,demo3','XV category local sorting');
 await load('unknown',1,'relevance');await tick();
 ok($('#filterTime').disabled&&$('#filterDuration').disabled&&$('#filterQuality').disabled,'missing filter metadata');
 ok(sort.querySelector('[value="views"]').disabled&&sort.querySelector('[value="longest"]').disabled,'unavailable sort data');
 portal.switchSite('eporner');await tick();
 ok(ids()==='one,two'&&!sort.options[1].hidden&&sort.options[3].textContent==='评分最高','EP order '+ids());
 change('#filterTime','daily');ok(ids()==='one','EP date');
 $('#filterReset').click();change('#filterQuality','hd');ok(ids()==='one','EP quality');
 $('#filterReset').click();$('#browse').click();await tick();$('#categoryTabs').children[1].click();await tick();
 ok(keyword('Travel')&&keyword('Forest')&&keyword('Studio')&&!keyword('Winter'),'EP keywords isolated');
 keyword('Forest').click();await tick();
 ok(requests.at(-1).kind==='list'&&requests.at(-1).value==='Forest'&&requests.at(-1).sort==='newest','EP keyword search');
 ok($('#feedTools').scrollWidth<=$('#feedTools').clientWidth+1,'EP tools fit '+innerWidth);
 portal.switchSite('ph');await tick();
 ok(sort.options[0].textContent==='相关度'&&sort.options[3].textContent==='精选'&&sort.querySelector('[value="views"]').hidden,'PH sorting restored');
 ok($('#categoryTabs').children[1].textContent==='标签'&&$('#localFilterHint').hidden&&!$('#filterTime').disabled,'PH controls restored');
 ok($('#letter').value==='a'&&$('#letter').querySelector('[value="*"]').hidden,'PH letter restored');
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
