// Run with node manage.test.cjs. Verifies backup encryption, mergeData, and lock PIN hashing.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const noop=()=>{};
let persisted=0;
const env={
 URL,URLSearchParams,held:[],TextEncoder,TextDecoder,btoa,atob,Uint8Array,Uint32Array,DataView,Array,Set,Map,JSON,Date,Math,Promise,Error,
 setTimeout,clearTimeout,setInterval,clearInterval,
 crypto:crypto.webcrypto,
 window:{prompt:()=>null,confirm:()=>false},
 document:{body:{classList:{add:noop,remove:noop}},addEventListener:noop,hidden:false},
 $:()=>({hidden:false,textContent:'',value:'',addEventListener:noop,classList:{add:noop,remove:noop}}),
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
 console.log('PASS backup merge, AES-GCM encryption, and lock PIN hash');
})().catch(e=>{console.error(e);process.exitCode=1});
