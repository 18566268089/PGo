// Offline Android WebView checks. Uses the real bundle with a synthetic platform bridge.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const source=process.argv.includes('--release')?fs.readFileSync('build/generated/pgo/index.html','utf8'):
 execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; . ./bundle.ps1; Get-PGoPage Android'],{encoding:'utf8',maxBuffer:3000000});
function mockPlatform(){
 window.requests=[];window.fileOps=[];
 const files=[{token:'a',site:'ph',name:'Alpha',size:1},{token:'b',site:'xv',name:'Beta',size:2},{token:'c',private:true,name:'Hidden',size:3}];
 window.sampleVideos=[{video_id:'demo1',title:'Neutral'},{video_id:'demo2',title:'Marked',orientation:'gay',duration:'08:10',views:30},
  {video_id:'demo3',title:'Flagged',orientation:'lesbian',duration:'01:45',views:10}];
 return {mobile:true,name:'offline',relay:()=>false,heartbeat(){},read:async()=>({revision:'0',data:{prefs:{
  enabledSites:['ph','xv','eporner'],activeSite:'ph',mode:'custom',hideMM:true,hideFF:true,infinite:false,epChecked:Date.now()
 }}}),save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),playback:async()=>({}),
 downloads:{request:async p=>{fileOps.push(Object.fromEntries(p));return {files,engine:true,pending:[],message:'',folder:'',phase:'idle'}}},
 feed:async p=>{
  const a=Object.fromEntries(p);requests.push(a);
  if(a.site==='eporner'){
   const ids=a.gay==='2'?['marked']:a.gay==='1'?['neutral','marked','fresh']:['neutral'];
   return {page:+a.page,total_pages:1,videos:ids.map(id=>({
    id,url:'https://www.eporner.com/video-'+id+'/sample/',title:id==='neutral'?'Neutral':'Gay',length_min:'02:55'
   }))};
  }
  return {videos:sampleVideos};
 }};
}
async function test(){
 const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
 const failures=[];
 const ok=(v,label)=>{if(!v)failures.push(label)};
 const listCalls=()=>requests.filter(p=>p.kind!=='detail').length;
 const ids=(el=grid)=>[...el.children].map(t=>t._pgoItem.siteId).join(',');
 const change=(sel,v,ev='change')=>{const el=$(sel);el.value=v;el.dispatchEvent(new Event(ev,{bubbles:true}))};
 await tick();
 await showDownloads();
 const done=$('.dlSegTabs button:nth-child(2)');done.click();
 const fileCalls=fileOps.length;
 change('#dlFileSearch','bEt','input');await tick();
 ok(fileOps.length===fileCalls,'filter does not cancel status or commands');
 ok($('#dlFiles').children.length===1&&$('#dlFiles').textContent.includes('Beta'),'filter files');
 ok(done.textContent.includes('(1)'),'filtered count');
 $('.dlPlayAllBtn').click();await tick();
 ok(fileOps.find(p=>p.op==='play')?.token==='b','play filtered');
 change('#dlFileSearch','Hidden','input');await tick();
 ok(!$('#dlFiles').children.length&&$('.dlPlayAllBtn').hidden,'masked name and no play for empty results');
 change('#dlFileSearch','XV','input');
 ok($('#dlFiles').children.length===1&&$('#dlFiles').textContent.includes('Beta'),'source label');
 change('#dlFileSearch','','input');await tick();
 ok($('#dlFiles').children.length===3&&done.textContent.includes('(3)'),'clear file filter');
 change('#dlFileSearch','Beta','input');downloadDialog.close();
 prefs.private=true;await showDownloads();done.click();
 ok($('#dlFileSearch').hidden&&!$('#dlFileSearch').value&&!$('#dlFiles').textContent.includes('Beta'),'private download search');
 downloadDialog.close();prefs.private=false;await showDownloads();done.click();
 ok(!$('#dlFileSearch').hidden&&$('#dlFiles').children.length===3,'public search restored');
 downloadDialog.close();

 const items=sites.get('ph').normalize({videos:sampleVideos});
 folders=[{name:'Saved',items}];section='favorites';renderPersonal();
 for(const [mode,expected] of [['durAsc','demo3,demo2,demo1'],['durDesc','demo2,demo3,demo1'],['views','demo2,demo3,demo1'],['default','demo1,demo2,demo3']]){
  change('#favSort',mode);
  ok(ids($('#personalGrid'))===expected,'favorites '+mode+' '+ids($('#personalGrid')));
 }
 recent=items;section='recent';renderPersonal();
 ok($('#favSort').hidden&&ids($('#personalGrid'))==='demo1,demo2,demo3','history');

 recent=[];folders[0].items=[];
 window.pgoRecs.reset();await load('',1,'weekly',null,true);
 ok(homeCache?.batch&&ids()==='demo1','ranked home '+ids()+' '+note.textContent);
 $('#hideMM').click();await tick();
 ok(ids().includes('demo2')&&!ids().includes('demo3'),'restore MM from ranked home '+ids());
 await load('demo',1,'weekly');
 const before=listCalls();
 $('#hideFF').click();await tick();
 ok(query==='demo'&&listCalls()===before&&!savedHome,'defer changes from search');
 $('#discover').click();await tick();
 ok(ids().includes('demo3')&&listCalls()>before,'return from search '+ids());
 $('#dock button:nth-child(4)').click();$('#settings').click();await tick();
 const pending=listCalls();
 $('.recModePill[data-mode="gay"]').click();await tick();
 ok(section==='mine'&&!savedHome&&listCalls()===pending&&prefs.mode==='gay','defer changes from settings');
 $('#weightPresets button[data-preset="explore"]').click();await tick();
 ok($('#weightPresets .on')?.dataset.preset==='explore','weight preset');
 change('#weightSliders input','2');await tick();
 ok(!$('#weightPresets .on'),'custom weight clears preset');
 const kind=k=>$('.recSeg3 [data-kind="'+k+'"]').click();
 for(const k of ['authors','tags','keywords']){
  kind(k);$('#blockInput').value=k+' example';$('#blockAdd').click();await tick();
 }
 for(const k of ['authors','tags','keywords']){
  kind(k);await tick();
  ok($('#blockChips').children.length===1&&$('#blockChips').textContent.includes(k),'block type '+k);
 }
 $('#blockChips .blockChip').click();await tick();
 ok(!$('#blockChips .blockChip')&&window.pgoRecs.getBlocks().authors.length===1,'block remove in category');
 sampleVideos.push({video_id:'demo4',title:'Fresh',orientation:'gay'});
 $('#closePrefs').click();$('#dock button:first-child').click();await tick();
 ok(ids().includes('demo4')&&!ids().includes('demo1')&&!ids().includes('demo3'),'mode after returning from settings '+ids()+' '+note.textContent);
 portal.switchSite('eporner');await tick();
 const epLists=()=>requests.filter(r=>r.site==='eporner'&&r.kind==='list');
 ok(epLists().at(-1)?.gay==='2'&&ids()==='marked','EP mode '+ids());
 portal.switchSite('ph');await tick();
 $('#dock button:nth-child(4)').click();$('#settings').click();
 $('.recModePill[data-mode="custom"]').click();$('#hideMM').click();$('#closePrefs').click();
 portal.switchSite('eporner');await tick();
 ok(epLists().at(-1)?.gay==='0'&&ids()==='neutral','EP cache invalidation '+ids());
 $('#hideMM').click();await tick();
 // The first two samples were already shown on For You. Ordinary home still includes both.
 ok(epLists().at(-1)?.gay==='1'&&personalized&&ids()==='fresh','EP ranked request after relaxing filter '+ids());
 $('#mobileTabs button:nth-child(3)').click();await tick();
 $('#hideMM').click();await tick();
 ok(!personalized&&epLists().at(-1)?.gay==='0'&&ids()==='neutral','EP ordinary filter '+ids());
 $('#hideMM').click();await tick();
 ok(epLists().at(-1)?.gay==='1'&&ids().includes('marked'),'EP request after relaxing filter '+ids());
 if(failures.length)throw Error(failures.join(' | '));
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-personal-'));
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
  console.log('personal',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
