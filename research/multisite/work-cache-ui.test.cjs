// Reload the real page in a fresh frame per visit. Only the synthetic encrypted-store
// contract survives. No website, account, device or browser profile is used.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-credit-cache-'));
function mock(){
 const {site,step,mobile}=parent;
 window.pgoMediaBase='http://127.0.0.1/mock/media/';
 window.checked=[];
 return {mobile,name:'test',playback:async()=>({}),relay:()=>false,heartbeat(){},read:async()=>({revision:'0',data:{prefs:{
  enabledSites:['ph','xv','eporner'],activeSite:site,mode:'all',infinite:false,epChecked:Date.now()
 }}}),save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),
 readWorkCache:async()=>({revision:String(parent.rev),data:JSON.parse(parent.blob)}),
 saveWorkCache:async(revision,body)=>{
  if(revision!==String(parent.rev))return {error:'conflict'};
  parent.blob=body;return {revision:String(++parent.rev)};
 },
 downloads:{request:async()=>({files:[],engine:true,pending:[]})},feed:async p=>{
  const {kind,value,page}=Object.fromEntries(p),n=Number(page);
  if(kind==='removed')return {removed:[],has_more:false};
  if(kind==='categories')return {categories:[]};
  const work=kind==='publisher',search=value==='demo'&&kind===(site==='xv'?'search':'list');
  if(work&&step===1)await new Promise(resolve=>window.resumeProfile=resolve);
  if(work&&step===5)return {error:'offline'};
  if(work&&step===4)return {site,profile:value,page:n,path:'',html:site==='xv'?
   '<link rel="canonical" href="https://www.xvideos.com/profiles/demo"><main><div class="profile-videos"></div></main>':
   '<link rel="canonical" href="https://www.eporner.com/profile/demo/"><section id="uploads"></section>'};
  if(search)checked.push(n);
  const head=step===0?['old001','old002']:step===1?['fresh01','old001','old002']:
   step===4?['fresh05','fresh02','fresh03']:['fresh02','fresh03','fresh04'];
  const ids=work?['public1']:!search?['home'+n]:n===1?head:n===2&&step>=2?['fresh01','old001','old002']:['old003'];
  const last=search?(step===0?2:6):1;
  if(site==='xv'){
   const cards=ids.map(id=>'<div class="thumb-block"><a href="/video.'+id+'/clip">Demo</a><p class="metadata"><a href="/profiles/'+(work||search?'demo':'other')+'"><span class="name">Studio</span></a></p></div>').join('');
   const nav='<div class="pagination"><a>'+(n<last?last:1)+'</a></div>';
   return {site,html:work?'<link rel="canonical" href="https://www.xvideos.com/profiles/demo"><main><div class="profile-videos">'+cards+'</div></main>':cards+nav};
  }
  if(work)return {site,profile:value,page:n,path:'',html:'<link rel="canonical" href="https://www.eporner.com/profile/demo/"><section id="uploads"><div class="mb" data-video-id="public1"><a href="/video-public1/demo/">Demo</a><a class="uploader" href="/profile/demo/">Studio</a></div></section>'};
  return {site,page:n,total_pages:last,videos:ids.map(id=>({id,title:'Demo',url:'https://www.eporner.com/video-'+id+'/demo/',uploader:{name:'Studio',url:search?'/profile/demo/':'/profile/other/'}}))};
 }};
}
async function check(){
 const {site,step}=parent;
 const wait=()=>new Promise(resolve=>setTimeout(resolve,75));
 const ids=()=>[...grid.children].map(t=>t._pgoItem?.siteId).sort().join(',');
 const ok=(value,msg)=>{if(!value)throw Error('visit '+step+' '+msg+' '+sites.get().id+' '+ids()+' '+checked+' '+note.textContent+' '+$('#disk').textContent)};
 await wait();
 ok(sites.get().id===site&&personalized&&section==='forYou','default For You');
 const f=normalizeSiteFollow({site,profile:site==='xv'?'profiles/demo':'profile/demo',value:'Local alias'});
 window.pgoSiteFollows.works(f);await wait();
 if(step===0){
  ok(checked.length===0,'no unsolicited searches');
  $('.siteFindPublished').click();
 }else if(step===1){
  ok(ids()==='old001,old002,old003,public1'&&!checked.length,'cached before network');
  resumeProfile();
 }
 for(let n=0;n<45&&step<5&&!$('.siteFindPublished')?.textContent.includes('重新');n++)await wait();
 await window.pgoSiteFollows.workCache.flush();
 ok(!snapshot(true).includes('old003')&&!snapshot().includes('old003'),'cache excluded from backup and sync');
 if(step===0)ok(checked.join()==='1,2'&&ids()==='old001,old002,old003,public1','initial verification');
 if(step===1)ok(checked.join()==='1'&&ids()==='fresh01,old001,old002,old003,public1','incremental stop');
 if(step===2)ok(checked.join()==='1,2'&&grid.children.length===8,'multiple new pages');
 if(step===3)ok(checked.join()==='1'&&grid.children.length===8,'no new credits');
 if(step===4){
  ok(checked.join()==='1'&&grid.children.length===9&&note.textContent.includes('新增 1 部'),'reuse matching profile fallback once');
  $('.siteRefresh').click();await wait();
  ok(checked.join()==='1,1'&&grid.children.length===9&&note.textContent.includes('新增 0 部'),'refresh uses updated cache');
 }
 if(step===5){
  ok(!checked.length&&grid.children.length===9&&note.textContent.includes('保留'),'offline recovery');
  await $('#clearWorkCache').onclick();
  ok(!JSON.parse(parent.blob).authors.length,'clear cache');
 }
}
try{
 for(const mobile of [false,true]){
  const cmd=process.argv.includes('--release')?mobile?'Get-Content build/generated/pgo/index.html -Raw -Encoding UTF8':
   '$a=[Reflection.Assembly]::LoadFile((Resolve-Path dist/PGo.exe).Path);[IO.StreamReader]::new($a.GetManifestResourceStream("page")).ReadToEnd()':
   '. ./bundle.ps1; Get-PGoPage '+(mobile?'Android':'Windows');
  const src=execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; '+cmd],{encoding:'utf8',maxBuffer:4000000});
  const app=src.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
   .replace("}catch(e){$('#disk').textContent=e.message?.includes('升级')","}catch(e){parent.fail(e.stack);$('#disk').textContent=e.message?.includes('升级')")
   .replace('const platform=(()=>{',()=> 'const platform=('+mock+')();const unusedPlatform=(()=>{return platform;')
   .replace('<script>',()=>'<script>window.onerror=(msg,f,n)=>parent.fail(msg+" "+n);window.onunhandledrejection=e=>parent.fail(e.reason.stack)</script><script>')
   .replace('</script></html>',()=>'</script><script>('+check+')().then(()=>parent.done(),e=>parent.fail(e.stack))</script></html>');
  for(const site of ['xv','eporner']){
   const file=path.join(dir,'test.html');
   fs.writeFileSync(file,'<body><iframe width="'+(mobile?390:1200)+'" height="850"></iframe><script>'+
    'window.mobile='+mobile+';window.site="'+site+'";window.step=0;window.blob="{}";window.rev=0;const app='+JSON.stringify(app).replaceAll('<','\\u003c')+';'+
    'const frame=document.querySelector("iframe");let failed=false;function fail(e){failed=true;document.body.textContent="FAIL "+e}'+
    'function done(){if(failed)return;if(++step===6)document.body.textContent="PASS";else frame.srcdoc=app}frame.srcdoc=app;</script>');
   const dom=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=14000','--dump-dom',pathToFileURL(file).href],{timeout:20000,encoding:'utf8',maxBuffer:6000000,windowsHide:true,stdio:['ignore','pipe','ignore']});
   const msg=dom.match(/<body>([^<]+)/)?.[1]||'incomplete';
   console.log(mobile?'Android':'Windows',site,msg);
   if(msg!=='PASS')process.exitCode=1;
  }
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
