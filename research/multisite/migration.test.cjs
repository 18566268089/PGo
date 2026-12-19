// No network, device storage or real user data. Reboot from the bytes sent to platform.save.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const legacy=require('./samples/legacy.json');
const noop=()=>{},modulesList=require('../../shared/modules.json');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const code=[...modulesList.sites,'data','discovery','collection','manage'].map(read).join('\n');
const mobileAdapters=read('sites/eporner').split('const epMaintenance=')[0]+'\n'+read('sites/xv')+'\n';
async function boot(data,revision='old',mobile=false){
 const saved=[],fields=new Map(),window={},requests=[];
 const $=key=>{
  if(!fields.has(key))fields.set(key,{hidden:true,value:'',textContent:'',classList:{add:noop,remove:noop},addEventListener(name,fn){this[name]=fn}});
  return fields.get(key);
 };
 const ctx=vm.createContext({
  URL,URLSearchParams,TextEncoder,TextDecoder,crypto:require('node:crypto').webcrypto,btoa,atob,setTimeout,clearTimeout,setInterval,clearInterval,
  $,window,document:{body:{classList:{remove:noop}},addEventListener:noop},
  platform:{read:async()=>({revision,data}),save:async(rev,body)=>{
   assert.equal(rev,revision);
   saved.push(JSON.parse(body));return {revision:revision+='+'};
  },sync:async args=>{requests.push(args);return {remote:ctx.remote??args.snapshot}}},
  prefs:{activeSite:'ph',syncPin:'123456',lockHash:'local'},queue:[],load:noop,restorePrefs:p=>Object.assign(ctx.prefs,mobile?p:{},{lastSyncAddr:undefined,lastSyncCode:undefined}),savePrefs:noop,
  notify:noop,applyPrefs:noop,syncButtons:noop,renderPersonal:noop
 });
 vm.runInContext((mobile?mobileAdapters:'')+code,ctx);
 // The data-only harness omits the browser. portal.test.cjs covers page replacement.
 vm.runInContext('portal.afterReplace=()=>{}',ctx);
 await new Promise(resolve=>setImmediate(resolve));
 return {saved,requests,ctx,$,snap:(sync=false)=>JSON.parse(ctx.snapshot(sync)),...window.pgoBackup};
}
async function verifySiteFollows(){
 const app=await boot({schemaVersion:2},'new',true);
 const {ctx,snap}=app;
 const select=site=>vm.runInContext("prefs.activeSite='"+site+"';portal.restore({})",ctx);
 const xv={site:'xv',role:'channel',value:'Same',url:'https://www.xvideos.com/studio/?track=private#fragment'};
 const clip={site:'xv',title:'Clip',url:'https://www.xvideos.com/video.abc/title',at:100};
 const ep={site:'eporner',role:'performer',value:'Same',profile:'pornstar/same'};
 const cast=[{id:7,name:'Same',url:'https://www.eporner.com/pornstar/same/'}];
 const video={site:'xv',url:clip.url,title:clip.title,author:xv};
 const appearance={site:'eporner',url:'https://www.eporner.com/video-a1b2c3d4e5f/demo/',pornstars:cast};
 for(const url of ['http://www.xvideos.com/studio','https://www.xvideos.com.evil.test/studio',
  'https://user@www.xvideos.com/studio','https://www.xvideos.com:99/studio','https://www.xvideos.com/new',
  'https://www.xvideos.com/video123','https://www.xvideos.com/embedframe/abc',
  'https://www.xvideos.com/profiles/name%2ffake','https://www.xvideos.com/../fake',
  'https://www.eporner.com/profile/same/']){
  assert.equal(ctx.normalizeSiteFollow({...xv,url}),null);
 }
 assert.equal(ctx.normalizeSiteFollow({...ep,url:'https://www.eporner.com/pornstar/another/'}),null);
 assert.equal(ctx.normalizeSiteFollow({...ep,profile:'channel/same'}),null);
 assert.equal(ctx.normalizeSiteFollow({...ep,personId:'7x'}),null);
 const alt=ctx.normalizeSiteFollow({site:'xv',url:'https://www.xvideos.com/profiles/studio'});
 assert.equal(alt.role,'author');
 select('xv');
 assert.equal(ctx.saveSiteFollow(ep),null);
 ctx.prefs.private=true;
 assert.equal(ctx.saveSiteFollow(xv),null);
 ctx.prefs.private=false;
 ctx.saveSiteFollow({...xv,links:[clip,{...clip,url:appearance.url},{...clip,site:'ph'}]});
 ctx.saveSiteFollow({...xv,personId:7});
 ctx.saveSiteFollow({...alt,value:'Same',personId:'7'});
 assert.equal(snap().followingBySite.xv.length,2);
 ctx.toggleFollow(alt);
 assert.equal(snap().followingBySite.xv.length,1);
 select('eporner');
 ctx.saveSiteFollow(ep);
 ctx.saveSiteFollow({...ep,personId:'7'});
 ctx.saveSiteFollow({...ep,personId:'8',profile:'pornstar/other'});
 ctx.saveSiteFollow({...ep,personId:'8',profile:'pornstar/renamed'});
 assert.equal(snap().followingBySite.eporner.length,2);
 assert.equal(vm.runInContext('following.length',ctx),2);
 const quarantine={scope:'following:xv',reason:'invalid',record:{site:'xv',profile:'profiles/recovered',value:'Recovered'}};
 const invalid={...quarantine,record:{site:'ph',profile:'profiles/invalid',value:'Bad'}};
 const incoming={schemaVersion:2,held:[quarantine,invalid],queue:[video,appearance],followingBySite:{
  xv:[{...xv,links:[{...clip,url:'https://www.xvideos.com/embedframe/abc',at:200},{...clip,url:'https://www.xvideos.com/video.def'}]}],
  eporner:[{value:'Legacy',author:true,profile:'model/old'}]
 }};
 app.mergeData(incoming);
 app.mergeData(incoming);
 await ctx.persist();
 const state=app.saved.at(-1);
 const rows=state.followingBySite;
 assert.equal(rows.ph.length,0);
 assert.equal(rows.xv.length,2);
 assert.equal(rows.xv[0].url,'https://www.xvideos.com/studio');
 assert.equal(rows.xv[0].personId,'7');
 assert.deepEqual(rows.xv[0].links.map(i=>i.at),[200,100]);
 assert.deepEqual(rows.xv[0].links.map(i=>i.url),['https://www.xvideos.com/video.abc','https://www.xvideos.com/video.def']);
 assert.equal(rows.eporner.find(f=>f.role==='legacy').profile,undefined);
 assert.equal(rows.eporner.length,3);
 assert.equal(state.queue[0].author.site,'xv');
 assert.equal(state.queue[0].author.links,undefined);
 assert.deepEqual(state.queue[1].pornstars,cast);
 assert.deepEqual(state.held,[invalid]);
 const restarted=await boot(state,'new',true);
 assert.deepEqual(restarted.snap(),state);
 restarted.mergeData(state);
 assert.deepEqual(restarted.snap(),state);
 const desktop=await boot(snap(true));
 assert.deepEqual(desktop.snap(true).followingBySite,rows);
 assert.equal(desktop.snap(true).held.length,2);
 const restored=await boot(desktop.snap(true),'roundtrip',true);
 assert.deepEqual(restored.snap(true).followingBySite,rows);
 assert.deepEqual(restored.snap(true).queue,state.queue);
 restored.mergeData({queue:[{url:clip.url,at:999},{url:appearance.url,at:999}]});
 assert.equal(restored.snap().queue[0].author.profile,'studio');
 assert.deepEqual(restored.snap().queue[1].pornstars,cast);
 const differentId={...ep,personId:'9'};
 assert.equal(ctx.matchesSiteFollow({...ep,personId:'7'},differentId),false);
 assert.equal(ctx.matchesSiteFollow({...ep,personId:'7'},ep),true);
 console.log('PASS F0 cross-site follows, ID matching, XV links, legacy records, malformed URLs, restart and sync round-trip');
}
(async()=>{
 const before=JSON.stringify(legacy);
 const first=await boot(legacy);
 assert.equal(first.saved.length,1);
 const state=first.saved[0];
 assert.equal(state.schemaVersion,2);
 assert.equal(state.folders[0].items[0].uid,'ph:item01');
 assert.equal(state.queue[0].uid,'ph:item02');
 assert.deepEqual(state.searches,legacy.searches);
 assert.equal(state.recording,true);
 assert.equal(state.saveSearch,true);
 assert.equal(state.followingBySite.ph[0].site,'ph');
 for(const k of ['at','position','watch'])assert.deepEqual(state.recent[0][k],legacy.recent[0][k]);
 assert.equal(JSON.stringify(legacy),before);
 const ph={url:'https://pornhub.com/embed/item01',position:0,at:1800000000000,watch:{skips:2,ms:0}};
 const ep={url:'https://www.eporner.com/video-item01/title/',site:'eporner',at:9,position:8100};
 const rows=[ph,ep,{url:'https://www.eporner.com/embed/item01/'},{url:'https://pornhub.com/embed/Item01'},
  {...ph,site:'unknown'},{...ph,uid:'ph:wrong'},{...ph,siteId:'wrong'},{...ph,page:ep.url},{url:'https://invalid.test/embed/item01'}];
 const incoming={folders:[{name:'S0',items:rows}],recent:rows,queue:rows,followingBySite:{
  ph:legacy.following,eporner:[{...legacy.following[0],site:'eporner'}],unknown:[{value:'Demo Studio'}]}};
 first.mergeData(incoming);
 const merged=first.snap();
 assert.deepEqual(merged.recent.map(i=>i.uid),['ph:item01','ph:Item01']);
 assert.equal(merged.recent[0].position,0);
 assert.deepEqual(merged.recent[0].watch,{...legacy.recent[0].watch,skips:2});
 assert.equal(merged.held.filter(x=>x.reason==='disabled'&&x.record.uid==='eporner:item01').length,3);
 assert.equal(merged.held.filter(x=>x.reason==='invalid').length,16);
 for(const site of ['ph','eporner'])assert.equal(merged.followingBySite[site].length,1);
 const again=await boot(merged);
 assert.equal(again.saved.length,0);
 assert.equal(vm.runInContext('following.length',again.ctx),1);
 again.mergeData(incoming);again.mergeData(merged);
 assert.deepEqual(again.snap(),merged);
 assert.throws(()=>again.mergeData({schemaVersion:3,folders:[]},'replace'),/升级/);
 assert.deepEqual(again.snap(),merged);
 const lan=again.snap(true);
 assert(!('prefs' in lan));assert.equal(lan.held.length,3);
 const addr=again.$('#syncAddr'),pin=again.$('#syncCode');
 addr.value='192.168.1.2:12345';pin.value='123456';
 const connect=again.$('#syncConnect').click;
 await connect();
 const cipher=JSON.parse(again.requests.at(-1).snapshot);
 const remote=await again.decryptBackup(cipher,'pgo-lan:123456');
 assert.deepEqual(JSON.parse(JSON.stringify(remote)),lan);
 const paired=again.snap();
 assert.deepEqual({...paired,prefs:merged.prefs},merged);
 assert.equal(paired.prefs.lastSyncCode,'123456');
 again.ctx.remote=await again.encryptBackup(before,'pgo-lan:123456');
 await connect();
 assert.match(again.$('#syncStatus').textContent,/升级/);
 assert.deepEqual(again.snap(),paired);
 again.ctx.window.pgoDialog.ask=async()=>({choice:'alt'});
 await again.importBackupText(JSON.stringify({format:'pgo-backup-v1',data:legacy}));
 assert.deepEqual(again.snap(),state);
 const large=JSON.stringify({schemaVersion:2,text:'a'.repeat(300000)});
 const enc=await again.encryptBackup(large,'sample');
 assert.equal(JSON.stringify(await again.decryptBackup(JSON.parse(enc),'sample')),large);
 const duplicates=await boot({following:[...legacy.following,{value:'Demo Studio',author:true}]});
 const pair=vm.runInContext('matchingFollowPair(following[0])',duplicates.ctx);
 assert.equal(duplicates.snap().followingBySite.ph.length,2);
 assert.equal(duplicates.ctx.mergeFollowPair(pair),true);
 assert.equal(duplicates.ctx.mergeFollowPair(pair),false);
 assert.equal(duplicates.snap().followingBySite.ph.length,1);
 assert.equal(duplicates.snap().followingBySite.ph[0].profile,'model/demo-studio');
 const ambiguous=await boot({following:[...legacy.following,{value:'Demo Studio',author:true},{value:'Demo Studio',profile:'users/another',author:true}]});
 assert.equal(vm.runInContext('matchingFollowPair(following[0])',ambiguous.ctx),undefined);
 const future=await boot({schemaVersion:3});
 await future.ctx.persist();assert.equal(future.saved.length,0);
 await verifySiteFollows();
 console.log('PASS S2 migration, isolated sources, repeat merge, encrypted sync, incompatible peer and v1 restore');
})().catch(e=>{console.error(e);process.exitCode=1});
