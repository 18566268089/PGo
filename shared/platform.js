// A native host may provide the same async request and local playback contract.
const downloadHost=window.PGoDownloads?{
 async request(params){
  const result=await window.PGoDownloads.request(JSON.stringify(Object.fromEntries(params)));
  return typeof result==='string'?JSON.parse(result):result;
 },
 media(name){return window.PGoDownloads.media(name)}
}:{
 async request(params){
  const response=await fetch('dl?'+params,{method:'POST',headers:{'X-PGo-Download':'1'}});
  if(response.ok===false)throw Error('下载服务不可用');
  return response.json();
 },
 media(name){return 'media/'+encodeURIComponent(name)}
};

// Only the local Android main document receives the native message port.
function nativeTransport(desktop){
 let port,serial=0;
 const jobs=new Map();
 if(desktop){
  port=window.chrome.webview;
  port.addEventListener('message',e=>{
   const {id,result}=JSON.parse(e.data);
   jobs.get(id)?.finish(result);
  });
 }else window.addEventListener('message',e=>{
  if(port||(e.source&&e.source!==window)||e.data!=='pgo-v1'||!e.ports?.length)return;
  port=e.ports[0];
  port.onmessage=event=>{
   const {id,result}=JSON.parse(event.data);
   jobs.get(id)?.finish(result);
  };
  for(const job of jobs.values())port.postMessage(job.payload);
 });
 return (op,args,signal)=>new Promise((resolve,reject)=>{
  const id=++serial,payload=JSON.stringify({id,op,args});
  const abort=()=>finish(null,new DOMException('已取消','AbortError'));
  const javFeed=op==='feed'&&(args?.site==='jable'||args?.site==='missav');
  const timeout=setTimeout(()=>finish(null,Error('本地服务响应超时')),op==='download'?180000:javFeed?95000:op==='cloudSync'?35000:args.kind==='tags'?60000:18000);
  function finish(value,error){
   clearTimeout(timeout);jobs.delete(id);signal?.removeEventListener('abort',abort);
   if(error)reject(error);else resolve(value);
  }
  if(signal?.aborted)return abort();
  signal?.addEventListener('abort',abort,{once:true});
  jobs.set(id,{payload,finish});port?.postMessage(payload);
 });
}
const platform=(()=>{
 const mobile=typeof location!=='undefined'&&location.origin==='https://pgo.invalid';
 const desktop=!!window.chrome?.webview&&!!window.pgoMediaBase;
 const rpc=mobile||desktop?nativeTransport(desktop):null;
 const nativeDownloads={
  request:params=>rpc('download',Object.fromEntries(params)),
  media:name=>window.pgoMediaBase+encodeURIComponent(name)
 };
 const json=async(path,options)=>{
  const res=await fetch(path,options);
  if(res.ok===false)throw Error('本地服务 HTTP '+res.status);
  return res.json();
 };
 async function feed(params,signal){
  const send=p=>rpc?rpc('feed',Object.fromEntries(p),signal):json('feed?'+p,{signal});
  if(!rpc&&typeof location==='undefined')return send(params);
  for(let attempt=0;;attempt++){
   if(signal?.aborted)throw new DOMException('已取消','AbortError');
   let result;
   try{result=await send(params)}
   catch(e){
    if(e.name==='AbortError'||attempt||!(e instanceof TypeError))throw e;
    result={error:'network'};
   }
   if(attempt||!/^(network|busy|Timeout|ConnectFailure|NameResolutionFailure|ConnectionClosed|ReceiveFailure|HTTP (408|500|502|503|504))$/.test(result?.error))return result;
   await new Promise((resolve,reject)=>{
    const done=()=>{signal?.removeEventListener('abort',abort);resolve()};
    const timer=setTimeout(done,350+Math.random()*300);
    const abort=()=>{clearTimeout(timer);reject(new DOMException('已取消','AbortError'))};
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
   });
   params=new URLSearchParams(params);params.set('reconnect','1');
  }
 }

 return Object.freeze({
  playback:mobile?args=>rpc('playback',args):null,
  mpv:desktop&&!mobile?args=>rpc('mpv',args):null,
  copyDiagnostic:mobile?report=>rpc('copyDiagnostic',{report}):null,
  xvBrowse:mobile?args=>rpc('xvBrowse',args):null,
  battery:mobile?args=>rpc('battery',args):null,
  biometric:mobile?args=>rpc('biometric',args):null,
  exportFile:mobile?(name,content)=>rpc('exportFile',{name,content}):null,
  sync:args=>rpc?rpc('sync',args):json('sync',{method:'POST',headers:{'Content-Type':'application/json','X-PGo-Sync':'1'},body:JSON.stringify(args)}),
  update:args=>rpc?rpc('update',args):json('update',{method:'POST',headers:{'Content-Type':'application/json','X-PGo-Update':'1'},body:JSON.stringify(args)}),
  cloudSync:args=>rpc?rpc('cloudSync',args):json('cloudSync',{method:'POST',headers:{'Content-Type':'application/json','X-PGo-CloudSync':'1'},body:JSON.stringify(args)}),
  windowAction:desktop?action=>rpc('window',{action}):null,
  name:mobile?'Android · WebView':desktop?'Windows · WebView2':'Windows · Edge 兼容模式',
  mobile,downloads:mobile||desktop?nativeDownloads:downloadHost,
  feed,
  clearCovers:()=>rpc?rpc('clearCovers',{}):json('clearCovers',{method:'POST',headers:{'X-PGo-Cover':'1'}}),
  read:()=>rpc?rpc('read',{}):json('state'),
  save:(revision,body)=>rpc?rpc('save',{revision,body}):json('state',{method:'POST',headers:{'X-PGo-Version':revision,'Content-Type':'application/json'},body}),
  readWorkCache:()=>rpc?rpc('readWorkCache',{}):json('work-cache',{headers:{'X-PGo-Work-Cache':'1'}}),
  saveWorkCache:(revision,body)=>rpc?rpc('saveWorkCache',{revision,body}):json('work-cache',{method:'POST',headers:{'X-PGo-Work-Cache':'1','X-PGo-Version':revision,'Content-Type':'application/json'},body}),
  relay:()=>mobile||desktop||typeof location!=='undefined'&&location.hostname==='127.0.0.1',
  cover:async(url,signal,disk=false)=>{
   if(desktop){
    const image=await rpc('cover',disk?{url,disk:true}:{url},signal);
    if(image.error)return {ok:false,headers:{get:()=>image.error}};
    return {ok:true,blob:()=>new Blob([Uint8Array.from(atob(image.data),c=>c.charCodeAt(0))],{type:image.type})};
   }
   return fetch('cover?'+new URLSearchParams(disk?{url,disk:1}:{url}),{signal,headers:{'X-PGo-Cover':'1'}});
  },
  heartbeat:()=>{if(!rpc){const ping=()=>fetch('ping').catch(()=>{});if(typeof location!=='undefined')ping();setInterval(ping,30000)}}
 });
})();
if(platform.mobile){
 document.documentElement.classList.add('mobile');
 document.addEventListener('click',e=>{
  const a=e.target.closest('a[target="_blank"]');
  if(a){e.preventDefault();location.assign(a.href)}
 });
}
