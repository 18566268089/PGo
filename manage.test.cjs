// Run with node manage.test.cjs. Uses in-memory controls and a local mock of the sync bridge.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const noop=()=>{};
const controls=new Map();
function control(id){
 if(!controls.has(id))controls.set(id,{
  hidden:['#syncCopyHost','#syncStopHost'].includes(id),disabled:false,textContent:'',value:'',
  addEventListener(type,fn){this['on'+type]=fn},classList:{add:noop,remove:noop},append:noop
 });
 return controls.get(id);
}
let persisted=0;
const env={
 URL,URLSearchParams,held:[],TextEncoder,TextDecoder,btoa,atob,Uint8Array,Uint32Array,DataView,Array,Set,Map,JSON,Date,Math,Promise,Error,
 setTimeout,clearTimeout,setInterval,clearInterval,
 crypto:crypto.webcrypto,
 window:{prompt:()=>null,confirm:()=>false,get crypto(){return env.crypto}},
 document:{body:{classList:{add:noop,remove:noop}},addEventListener:noop,hidden:false},
 $:control,node:()=>({append:noop,replaceChildren:noop,remove:noop}),
 platform:{mobile:false},
 prefs:{lockHash:'',lockSalt:'',lockBio:false,lockTimeout:60},
 folders:[{name:'默认收藏',items:[{page:'https://www.pornhub.com/view_video.php?viewkey=a001',title:'A'}]}],
 following:[{author:true,value:'Creator1',label:'作者'}],
 recent:[{page:'https://www.pornhub.com/view_video.php?viewkey=r001',title:'R1',at:100,watch:{ms:5000,views:1,ratio:0.5,skips:0}}],
 queue:[{page:'https://www.pornhub.com/view_video.php?viewkey=q001',title:'Q1'}],
 searches:['alpha'],
 personKey:f=>(f.author?'author:':'star:')+f.value.toLowerCase(),
 unpack:arr=>(arr||[]).map(x=>({page:x.url||x.page,title:x.title||'',at:x.at,position:x.position,watch:x.watch})),
 snapshot:()=>'{}',
 restore:noop,persist:()=>{persisted++},syncButtons:noop,applyPrefs:noop,renderPersonal:noop,savePrefs:noop,notify:noop
};
env.followingBySite={ph:env.following,eporner:[]};
for(const name of [...require('./shared/modules.json').sites,'manage'])
 vm.runInNewContext(fs.readFileSync('shared/'+name+'.js','utf8'),env);
(async()=>{
 // 1. Bidirectional merge deduplication
 const res=env.window.pgoBackup.mergeData({
  folders:[
   {name:'默认收藏',items:[{url:'https://www.pornhub.com/view_video.php?viewkey=a001',title:'A'},{url:'https://www.pornhub.com/view_video.php?viewkey=a002',title:'B'}]},
   {name:'新建',items:[{url:'https://www.pornhub.com/view_video.php?viewkey=a003',title:'C'}]}
  ],
  following:[{author:true,value:'creator1',label:'作者'},{author:true,value:'Creator2',label:'作者'}],
  recent:[{url:'https://www.pornhub.com/view_video.php?viewkey=r001',title:'R1',at:200,watch:{ms:9000,views:2,ratio:0.9,skips:0}}],
  queue:[{url:'https://www.pornhub.com/view_video.php?viewkey=q002',title:'Q2'}],
  searches:['ALPHA','beta']
 },'merge');
 assert.equal(res.folders,2);
 assert.equal(env.folders[0].items.length,2);
 assert.equal(res.following,2);
 assert.equal(env.recent[0].at,200);
 assert.equal(env.recent[0].watch.ms,9000);
 assert.equal(env.queue.length,2);
 assert.equal(env.searches.length,2);
 assert(persisted>=1);

 // 2. AES-GCM backup encryption roundtrip & wrong passphrase rejection
 const encText=await env.window.pgoBackup.encryptBackup(JSON.stringify({ok:true,n:42}),'secret-pass');
 const encObj=JSON.parse(encText);
 assert.equal(encObj.format,'pgo-backup-enc-v1');
 const dec=await env.window.pgoBackup.decryptBackup(encObj,'secret-pass');
 assert.equal(dec.n,42);
 await assert.rejects(()=>env.window.pgoBackup.decryptBackup(encObj,'wrong-pass'));

 // 3. Lock PIN hashing
 const h1=await env.window.pgoLock.hashPin('123456','saltA');
 const h2=await env.window.pgoLock.hashPin('123456','saltA');
 const h3=await env.window.pgoLock.hashPin('123456','saltB');
 assert.equal(h1,h2);
 assert.notEqual(h1,h3);
 assert.equal(h1.length,64);

 // 4. Starting a host must publish an encrypted snapshot before showing pairing controls.
 const start=control('#syncStartHost'),stop=control('#syncStopHost'),copy=control('#syncCopyHost');
 const hostStatus=control('#syncHostStatus'),clientStatus=control('#syncStatus');
 const calls=[],pin='001234',addr='127.0.0.1:45678';
 let updateReply,poll,timer=0;
 env.setInterval=fn=>{poll=fn;return ++timer};
 env.clearInterval=()=>{poll=null};
 env.prefs.syncPin=pin;
 env.prefs.autoHostSync=true;
 env.snapshot=sync=>JSON.stringify({schemaVersion:2,sync});
 env.platform.sync=async req=>{
  calls.push(req);
  switch(req.op){
   case 'start':return {active:true,addr,code:req.code,persistent:req.persistent};
   case 'update':return updateReply;
   case 'status':return {active:false};
   case 'stop':return {active:false};
   default:throw Error('Unexpected sync operation '+req.op);
  }
 };
 env.crypto={}; // The old WebView2 about:blank document had no SubtleCrypto.
 assert.equal(await env.window.pgoLanSync.startHost(),false);
 assert.match(hostStatus.textContent,/加密/);
 assert.equal(clientStatus.textContent,'');
 const input=control('#syncAddr');
 input.value=addr+' '+pin;
 input.oninput({target:input});
 assert.equal(input.value,addr);
 assert.equal(control('#syncCode').value,pin);
 await control('#syncConnect').onclick();
 assert.match(clientStatus.textContent,/加密/);
 assert(!control('#syncConnect').disabled);
 assert.deepEqual(calls,[]);
 assert(!start.disabled&&!start.hidden);
 env.crypto=crypto.webcrypto;
 for(updateReply of [{active:false},{error:'写入失败'}]){
  hostStatus.textContent='';
  assert.equal(await env.window.pgoLanSync.startHost(),false);
  assert.deepEqual(calls.splice(0).map(r=>r.op),['start','update','stop']);
  assert.match(hostStatus.textContent,/失败/);
  assert(!poll);
  assert(!start.disabled&&!start.hidden&&stop.hidden&&copy.hidden);
 }
 updateReply={active:true};
 const pending=env.window.pgoLanSync.startHost();
 assert(start.disabled&&stop.hidden&&copy.hidden);
 assert.equal(await env.window.pgoLanSync.startHost(),false);
 assert.equal(await pending,true);
 assert.deepEqual(calls.map(r=>r.op),['start','update']);
 assert.equal(calls[0].code,pin);
 assert.equal(calls[0].persistent,true);
 const published=JSON.parse(calls[1].snapshot);
 assert.equal(published.format,'pgo-backup-enc-v1');
 assert.deepEqual(await env.window.pgoBackup.decryptBackup(published,'pgo-lan:'+pin),{schemaVersion:2,sync:true});
 assert(start.hidden&&!stop.hidden&&!copy.hidden&&poll);
 await stop.onclick();
 assert.equal(calls.at(-1).op,'stop');
 assert(!poll&&!start.disabled&&!start.hidden&&stop.hidden&&copy.hidden);
 // A timed-out host should also restore the button without another manual click.
 env.prefs.autoHostSync=false;
 await start.onclick();
 assert.equal(calls.at(-2).persistent,false);
 await poll();
 assert.equal(calls.at(-1).op,'status');
 assert(!poll&&!start.disabled&&!start.hidden&&stop.hidden&&copy.hidden);
 console.log('PASS backup merge, AES-GCM encryption, lock PIN hash and LAN host startup, rollback and retry');
})().catch(e=>{console.error(e);process.exitCode=1});
