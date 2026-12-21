// Run at repo root with Node 24 and Chrome. Only loopback HTTP listeners.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process'),assert=require('node:assert/strict');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo63-'));
const out='build/s63/assets';
fs.mkdirSync(out,{recursive:true});
const read=file=>fs.readFileSync(file,'utf8');
const source=read('shared/player.js');
const player=source.slice(source.indexOf('function webPlayer('),source.indexOf("$('form').onsubmit"));
assert(player.includes('stage.append(f)')&&!player.includes('function openInput'));
const host=read(path.join(__dirname,'host.html')).replace('/*PLAYER*/',()=>player);
const servers=[];
function serve(handle){
 const s=http.createServer(handle);servers.push(s);
 return new Promise(resolve=>s.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+s.address().port)));
}
const chrome=spawn(process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',
 ['--no-first-run','--headless','--disable-background-networking','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket,seq=0;
const waiting=new Map(),contexts=new Map();
const run=(method,params={})=>new Promise((resolve,reject)=>{
 const id=++seq;waiting.set(id,{resolve,reject});socket.send(JSON.stringify({method,params,id}));
});
async function evaluate(expression,contextId,userGesture=false){
 const r=await run('Runtime.evaluate',{expression,contextId,userGesture,awaitPromise:true,returnByValue:true});
 if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||'evaluation failed');
 return r.result.value;
}
async function until(fn){
 for(let i=0;i<100;i++){const v=await fn();if(v)return v;await delay(60)}
 for(const [origin,id] of contexts)console.log(origin,await evaluate("({text:document.body.innerText.slice(0,240),video:document.querySelector('video')?.readyState,error:document.querySelector('video')?.error?.message})",id).catch(()=>null));
 throw Error('Timed out: '+fn);
}
async function click(x,y){
 for(const type of ['mousePressed','mouseReleased'])await run('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
}
async function main(){
 const portFile=path.join(dir,'DevToolsActivePort');
 await until(()=>fs.existsSync(portFile));
 const port=Number(read(portFile).split('\n')[0]);
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise(resolve=>socket.onopen=resolve);
 socket.onmessage=e=>{
  const m=JSON.parse(e.data);
  if(m.method==='Runtime.exceptionThrown')console.log(m.params.exceptionDetails.exception?.description?.slice(0,220));
  if(m.method==='Runtime.executionContextCreated'){
   const c=m.params.context;if(c.auxData.isDefault)contexts.set(c.origin,c.id);
  }
  if(!waiting.has(m.id))return;
  const {resolve,reject}=waiting.get(m.id);waiting.delete(m.id);
  if(m.error)reject(Error(m.error.message));else resolve(m.result);
 };
 await run('Runtime.enable');await run('Page.enable');
 // Unlock only the recorder on about:blank. The test pages use real clicks.
 const media=await evaluate('('+read(path.join(__dirname,'generate.js'))+')()',undefined,true);
 assert(media.length>8000);
 const child=read(path.join(__dirname,'child.html')).replace('MEDIA_DATA',media);
 fs.writeFileSync(out+'/host.html',host);fs.writeFileSync(out+'/child.html',child);
 let denied=0;
 const mediaOrigin=await serve((req,res)=>{
  if(req.url==='/blocked'){denied++;res.setHeader('Content-Security-Policy',"frame-ancestors 'none'")}
  // The mock provider opts in only when the player URL requested it. No
  // interaction or script injection inside the frame starts the video.
  if(req.url.startsWith('/auto/')){
   res.setHeader('Content-Type','text/html;charset=utf-8');
   res.end(child.replace('loop muted',req.url.endsWith('?autoplay=1')?'loop autoplay':'loop')
    .replaceAll('https://pgo.invalid',parentOrigin));
   return;
  }
  res.setHeader('Content-Type','text/html;charset=utf-8');res.end(child.replaceAll('https://pgo.invalid',parentOrigin));
 });
 const parentOrigin=await serve((req,res)=>{
  res.setHeader('Permissions-Policy','autoplay=(self "'+mediaOrigin+'")');
  res.setHeader('Content-Type','text/html;charset=utf-8');res.end(host.replaceAll('https://media.invalid',mediaOrigin));
 });
 const results=[];
 for(const width of [320,390]){
  await run('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
  await run('Page.navigate',{url:parentOrigin+'/'+width});
  await until(()=>evaluate("document.querySelector('#state')?.textContent.includes('就绪 ·')"));
  assert(await evaluate('innerWidth==='+width+'&&document.documentElement.scrollWidth<=innerWidth&&document.querySelector("iframe").contentDocument===null'));
  const frame=contexts.get(mediaOrigin);assert(frame);
  const childEval=code=>evaluate(code,frame);
  const rect=await evaluate('document.querySelector("iframe").getBoundingClientRect().toJSON()');
  await click(rect.x+rect.width/2,rect.y+rect.height/2);
  await until(()=>childEval('v.currentTime>2 && !v.paused'));
  const frames=await childEval('v.getVideoPlaybackQuality().totalVideoFrames');
  assert(frames>10);
  const paused=await childEval('v.pause();v.currentTime');await delay(350);
  assert(Math.abs(await childEval('v.currentTime')-paused)<0.05);
  await childEval('v.play().then(()=>true)');
  await until(()=>childEval('v.currentTime>'+String(paused+0.6)));
  const button=await childEval('b.getBoundingClientRect().toJSON()');
  console.log('frame',width,frames,paused,'fullscreenEnabled',await childEval('document.fullscreenEnabled'));
  await click(rect.x+button.x+button.width/2,rect.y+button.y+button.height/2);
  const fullscreen=await until(()=>childEval("document.fullscreenElement===v?'entered':b.dataset.error"));
  if(fullscreen==='entered'){
   await childEval('document.exitFullscreen().then(()=>true)');
   await until(()=>evaluate('!document.fullscreenElement'));
  }else console.log('Fullscreen rejected:',fullscreen);
  // Top-level control: same click path, no iframe involved.
  await evaluate("document.querySelector('#deny').onclick=async()=>{try{await document.documentElement.requestFullscreen()}catch(e){window.parentError=e.message}};true");
  const top=await evaluate("document.querySelector('#deny').getBoundingClientRect().toJSON()");
  await click(top.x+top.width/2,top.y+top.height/2);
  const parentFullscreen=await until(()=>evaluate("document.fullscreenElement?'entered':window.parentError"));
  if(parentFullscreen==='entered'){
   await evaluate('document.exitFullscreen().then(()=>true)');
   await until(()=>evaluate('!document.fullscreenElement'));
  }
  const prev=denied;
  await evaluate("document.querySelector('#deny').onclick=()=>show(true);true");
  await evaluate("document.querySelector('#deny').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent.includes('未收到')"));
  assert(denied>prev&&await evaluate('!accepted'));
  await evaluate("document.querySelector('#normal').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent.includes('就绪 ·')"));
  const autoplay=[];
  for(const site of ['eporner','xv']){
   const previous=contexts.get(mediaOrigin);
   await evaluate(`document.querySelector('#normal').onclick=()=>{
    stage.replaceChildren();
    window.$=()=>statusLine;
    expected=originFrame+'/auto/${site}';
    webPlayer({site:'${site}',url:expected,page:expected});
   };true`);
   const card=await evaluate('document.querySelector("#normal").getBoundingClientRect().toJSON()');
   await click(card.x+card.width/2,card.y+card.height/2);
   await until(()=>contexts.get(mediaOrigin)!==previous);
   const id=contexts.get(mediaOrigin);
   await until(()=>evaluate('typeof v!=="undefined" && !v.paused && v.currentTime>0.7',id));
   assert(await evaluate('location.search==="?autoplay=1" && !v.muted && v.webkitAudioDecodedByteCount>0 && document.featurePolicy.allowsFeature("autoplay") && v.getVideoPlaybackQuality().totalVideoFrames>3',id));
   autoplay.push(site);
  }
  results.push({width,frames,pausedAt:paused,playResume:true,fullscreen,parentFullscreen,cspDenied:true,recovered:true,autoplay});
 }
 console.log(JSON.stringify(results));
 fs.writeFileSync('build/s63/results.json',JSON.stringify(results,null,2));
}
const watchdog=setTimeout(()=>{chrome.kill();process.exit(1)},55000);
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 clearTimeout(watchdog);socket?.close();servers.forEach(s=>s.close());chrome.kill();
 await delay(400);fs.rmSync(dir,{force:true,recursive:true,maxRetries:8,retryDelay:150});
});
