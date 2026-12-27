// Exercise actual Chromium scroll anchoring and IntersectionObserver with local
// replies. Virtual timers alone do not guarantee that a frame has been painted.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {execFileSync,spawn}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const release=process.argv.includes('--release');
function bundle(target){
 if(release&&target==='Android')return fs.readFileSync('build/generated/pgo/index.html','utf8');
 const cmd=release?'$asm=[Reflection.Assembly]::LoadFile((Resolve-Path dist/PGo.exe).Path); ([IO.StreamReader]::new($asm.GetManifestResourceStream("page"))).ReadToEnd()':
  '. ./bundle.ps1; Get-PGoPage '+target;
 return execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; '+cmd],{encoding:'utf8',maxBuffer:4000000});
}
function mock(mobile){
 return {mobile,name:'offline',relay:()=>false,heartbeat(){},
  read:async()=>({revision:'0',data:{prefs:{mode:'all',infinite:false,motion:false,enabledSites:['ph'],activeSite:'ph'}}}),
  save:async()=>({revision:'1'}),playback:async()=>({}),cover:async()=>({ok:false,headers:{get:()=>''}}),
  downloads:{request:async()=>({files:[],engine:true,pending:[]})},
  feed:async params=>{
   const args=Object.fromEntries(params),n=Number(args.page)||1;
   if(args.kind==='categories')return {categories:[{category:'Cosplay'}]};
   if(args.kind==='categories[]'&&args.value==='Cosplay'){
    const videos=Array.from({length:48},(_,i)=>({video_id:'topic'+n+'x'+i,
     title:i<24?'Cosplay '+i:'Portrait '+i,duration:'03:00',tags:['studio']}));
    return {videos};
   }
   if((args.q==='scroll'||args.kind==='profile')&&n>1)await new Promise(resolve=>window.releasePage=resolve);
   const videos=Array.from({length:24},(_,i)=>({video_id:'clip'+n+'x'+i,title:'Video '+n+' / '+i,duration:'03:00'}));
   if(args.kind==='profile')return {html:'<ul id="uploads">'+videos.map(v=>'<li data-viewkey="'+v.video_id+'">'+v.title+'</li>').join('')+'</ul>'};
   return {videos};
  }};
}
async function check(){
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 const settle=async()=>{await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));await wait(65)};
 const until=async (condition,msg)=>{
  for(let i=0;i<100&&!condition();i++)await wait(25);
  if(!condition())throw Error(msg+' '+note.textContent);
 };
 await until(()=>grid.children.length&&!document.body.classList.contains('starting'),'startup');
 async function append(n,label){
  window.scrollTo(0,document.documentElement.scrollHeight);
  await until(()=>window.releasePage,label+' automatic page '+n);
  if(n===3)window.scrollBy(0,-360); // Move while the network reply is pending.
  await settle();
  const count=grid.children.length,old=grid.children[count-1],top=old.getBoundingClientRect().top;
  const y=scrollY;
  window.releasePage();window.releasePage=null;
  await until(()=>grid.children.length===count+24,'append '+n);
  await settle();
  const shift=old.getBoundingClientRect().top-top;
  if(page!==n||grid.children[count-1]!==old||Math.abs(shift)>1||scrollY<1||
   grid.children[count].getBoundingClientRect().bottom<=0||document.documentElement.scrollHeight-scrollY-innerHeight<400)
   throw Error(label+' page '+page+' scroll '+y+' -> '+scrollY+' old tile moved '+shift+'px');
 }
 await load('scroll',1,'relevance');
 prefs.infinite=true;pgoInfinite.sync();await settle();
 if(grid.children.length!==24)throw Error('initial count '+grid.children.length);
 for(let n=2;n<=4;n++)await append(n,'search');
 await openProfile('offline-artist');await settle();
 await append(2,'profile');
 // Click through the real tab manager and its normal infinite-scroll consumer.
 const topic=pgoCustomTabs.add('角色扮演','Costume');
 if(!topic.ok)throw Error('create topic');
 await pgoCustomTabs.open(topic.entry.id);
 await settle();
 if(grid.children.length!==24||homeCache.topic!=='角色扮演'||!homeCache.all.every(i=>i.title.startsWith('Cosplay')))
  throw Error('topic category '+note.textContent);
 const first=grid.children[0];
 await pgoInfinite.more();await settle();
 if(page!==2||grid.children.length!==48||grid.children[0]!==first||
   homeCache.all.slice(24).some(i=>!i.title.startsWith('Portrait'))||new Set(homeCache.all.map(i=>i.uid)).size!==48)
  throw Error('topic overflow '+page+' / '+grid.children.length);
 await pgoCustomTabs.open(topic.entry.id);await settle();
 if(!homeCache.all.every(i=>i.siteId.startsWith('topic2x')))throw Error('topic refresh did not advance source page');
 window.pgoRecs={...window.pgoRecs,batch:async ({n})=>{
  const data=await platform.feed(new URLSearchParams({q:'scroll',page:n}));
  return {batch:true,all:normalize(data),hasMore:true};
 }};
 await load('',1,'weekly',null,true);await settle();
 await append(2,'ranked');
}
async function run(target,width){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-scroll-'));
 const source=bundle(target).replace('const platform=(()=>{',()=> 'const platform=('+mock+')('+(target==='Android')+');const unusedPlatform=(()=>{return platform;')
  .replace('</script></html>',()=>'</script><script>('+check+')().then(()=>parent.postMessage("PASS","*"),e=>parent.postMessage("FAIL "+e.message,"*"))</script></html>');
 let barrier,result;
 const server=http.createServer((req,res)=>{
  if(req.url==='/wait'){barrier=res;if(result)res.end();return}
  if(req.url.startsWith('/done?')){result=decodeURIComponent(req.url.slice(6));res.end();barrier?.end();return}
  if(req.url!=='/'&&req.url!=='/app'){res.writeHead(404);res.end();return}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  if(req.url==='/app'){
   res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
   res.end(source);return;
  }
  res.end('<script>onmessage=e=>fetch("/done?"+encodeURIComponent(e.data))</script><iframe src="/app" width="'+width+'" height="800"></iframe><img src="/wait">');
 });
 try{
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const job=spawn(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+dir,
   '--window-size=1460,980','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{stdio:'ignore',windowsHide:true,timeout:16000});
  await new Promise((resolve,reject)=>{job.once('error',reject);job.once('close',resolve)});
  console.log(target,width,result||'no result');
  if(result!=='PASS')process.exitCode=1;
 }finally{
  server.close();server.closeAllConnections();
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
}
Promise.all([run('Windows',1280),run('Android',390)]).catch(e=>{console.error(e);process.exitCode=1});
