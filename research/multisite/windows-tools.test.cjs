// Full desktop UI with synthetic engine reports. No installers or network calls.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const cmd=process.argv.includes('--release')?
 '$a=[Reflection.Assembly]::LoadFile((Resolve-Path dist/PGo.exe).Path);[IO.StreamReader]::new($a.GetManifestResourceStream("page")).ReadToEnd()':
 '. ./bundle.ps1; Get-PGoPage Windows';
const source=execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; '+cmd],{encoding:'utf8',maxBuffer:4000000});
function mock(){
 if(location.search==='?native'){
  window.pgoMediaBase='http://127.0.0.1/mock/media/';
  window.chrome??={};window.chrome.webview={};
 }
 window.calls=[];window.replies=[];
 return {mobile:false,name:'Tools test',relay:()=>false,heartbeat(){},
  read:async()=>({revision:'0',data:{prefs:{enabledSites:['ph'],activeSite:'ph',epChecked:Date.now(),infinite:false}}}),
  save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),
  feed:async()=>({videos:[{video_id:'ph001',title:'Demo',author:'Demo'}]}),
  downloads:{request:async p=>{
   const a=Object.fromEntries(p);
   if(a.op==='sites')return {};
   calls.push(a);
   return {phase:'idle',message:'ready',files:[],engine:false,canInstall:true,pending:[],...replies.shift()};
  }}
 };
}
async function checks(){
 const wait=(ms=75)=>new Promise(resolve=>setTimeout(resolve,ms));
 const ok=(v,msg)=>{if(!v)throw Error(msg+' '+JSON.stringify(calls)+' '+$('#dlError').textContent)};
 const edge=!location.search;
 const good={ok:true,text:'9.1'},absent={ok:false,text:'未安装'};
 const missing={tools:{yt:absent,ffmpeg:good,ffprobe:absent,mpv:absent}};
 const ready={engine:true,ffmpeg:true,tools:{yt:good,ffmpeg:good,ffprobe:good,mpv:good}};
 await wait();replies.push({toolsChecking:true},missing);
 await $('#downloadCenter').onclick();
 ok(calls.at(-1).op==='inspect'&&$('#dlRefresh').disabled,'automatic detection');
 await wait(650);
 const panel=$('#enginePanel');
 ok(calls.at(-1).op==='status'&&panel.offsetWidth&&panel.textContent.includes('ffprobe 未安装'),'missing component expanded');
 ok(!!$('.toolEdge a').offsetWidth===edge&&$('.toolEdge a').hostname==='developer.microsoft.com','Edge hint');
 ok(document.documentElement.scrollWidth<=innerWidth+1,'page overflow');
 ok([...panel.querySelectorAll('.toolRow')].every(el=>el.scrollWidth<=el.clientWidth+1),'component overflow');
 const [yt,ff,mpv]=panel.querySelectorAll('.toolRow button');
 window.confirm=()=>false;const before=calls.length;
 yt.click();ff.click();ok(calls.length===before,'cancel');
 window.confirm=()=>true;
 replies.push({...missing,busy:true,phase:'install',installing:'ffmpeg',message:'55%'},{...missing,toolsError:'校验失败'});
 ff.click();await wait();
 ok(calls.at(-1).op==='install'&&calls.at(-1).tool==='ffmpeg'&&ff.disabled&&mpv.disabled&&$('.toolNotice').textContent.includes('55%'),'progress and busy guard');
 await wait(1100);
 ok(!ff.disabled&&$('.toolNotice').textContent.includes('校验失败'),'recover from failure');
 replies.push(missing);yt.click();await wait();
 ok(calls.at(-1).op==='install'&&!calls.at(-1).tool,'yt install');
 replies.push(ready);mpv.click();await wait();
 ok(calls.at(-1).tool==='mpv'&&mpv.hidden&&yt.textContent.includes('更新')&&ff.textContent.includes('更新'),'repair and update');
 replies.push(ready);$('#dlRefresh').click();await wait();
 ok(calls.at(-1).op==='inspect','refresh detection');
 $('#dlClose').click();replies.push(ready);await $('#downloadCenter').onclick();
 ok(!!panel.offsetWidth===edge,'collapse if ready');
 $('#dlEnvironment').click();ok(!!panel.offsetWidth!==edge,'toggle panel');
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-tools-'));
try{
 const html=source.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
  .replace('const platform=(()=>{',()=> 'const platform=('+mock+')();const unusedPlatform=(()=>{return platform;')
  .replace('<script>',()=>'<script>window.onerror=(s,f,n)=>parent.postMessage("FAIL "+s+" line "+n,"*");window.onunhandledrejection=e=>parent.postMessage("FAIL "+e.reason.stack,"*")</script><script>')
  .replace('</script></html>',()=>'</script><script>('+checks+')().then(()=>parent.postMessage("PASS "+innerWidth,"*"),e=>parent.postMessage("FAIL "+e.stack,"*"))</script></html>');
 fs.writeFileSync(path.join(dir,'child.html'),html);
 for(const [width,mode] of [[740,''],[1100,'?native']]){
  const file=path.join(dir,'test.html');
  fs.writeFileSync(file,'<body><iframe width="'+width+'" height="840" src="child.html'+mode+'"></iframe><script>onmessage=e=>{if(!document.body.textContent.startsWith("FAIL"))document.body.textContent=e.data}</script></body>');
  const out=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=7500','--dump-dom',pathToFileURL(file).href],{timeout:18000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
  const msg=out.match(/<body>([^<]+)/)?.[1];
  console.log('desktop tools',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
