// Run offline with node --test research/multisite/topic-tabs.test.cjs.
// Exercise the shared batch API and production identity/normalization code.
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const modulesList=require('../../shared/modules.json');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const urls={
 ph:id=>'https://www.pornhub.com/embed/'+id,
 eporner:id=>'https://www.eporner.com/video-'+id+'/sample/',
 xv:id=>'https://www.xvideos.com/video.'+id,
 jable:id=>'https://jable.tv/videos/'+id+'/',
 missav:id=>'https://missav.ws/cn/'+id
};
const script=[
 read('sites/eporner').split('const epMaintenance=')[0],read('sites/xv'),read('sites/jable'),read('sites/missav'),
 'createXvSite=fixture(createXvSite);createJableSite=fixture(createJableSite);createMissavSite=fixture(createMissavSite);',
 ...modulesList.sites.map(read),read('discovery').split('function saveSiteFollow')[0],
 read('settings').slice(read('settings').indexOf('const weightKeys='),read('settings').indexOf('let prefs=')),
 read('portal-candidates'),read('topic-sources'),read('recommend'),
 'let recording=true,homeCache=null;function hiddenByPreference(){return false}',
 'return {sites,normalize,respond:f=>{readList=f}};'
].join('\n');
const boot=new Function('window','platform','prefs','recent','folders','node','$','fixture',script);
function setup(site,category='cosplay',phCategories=[]){
 const prefs={private:false,mode:'all'},window={},recent=[],folders=[],calls=[];
 // Supply the category index an adapter would obtain from the site's navigation.
 const fixture=create=>(...args)=>({...create(...args),
  getCategories:async()=>({categories:[]}),categorySlug:name=>name.toLowerCase()===category?'tab-slug':undefined
 });
 const platform={mobile:true,feed:async params=>{
  assert.equal(params.get('kind'),'categories');
  return {categories:phCategories};
 }};
 const {sites,normalize,respond}=boot(window,platform,prefs,recent,folders,()=>({}),()=>({after(){}}),fixture);
 const api=window.pgoRecs;
 sites.select(site);api.privacy();
 function row(n,title='Gallery',tags=[]){
  const id='item'+n;
  return {site,siteId:id,id,url:urls[site](id),title,tags};
 }
 const reply=fn=>respond(async(args,signal)=>{
  calls.push(args);
  return {site,videos:await fn(args,signal)};
 });
 const batch=(opts={})=>api.batch({order:'weekly',n:1,personal:false,topic:'cosplay',action:'open',
  q:'',trace:[],signal:new AbortController().signal,...opts});
 const item=(...args)=>normalize({site,videos:[row(...args)]})[0];
 return {api,prefs,row,item,reply,batch,calls,recent,folders,sites,window};
}
const ids=result=>result.all.map(v=>v.siteId);
for(const site of Object.keys(urls)){
 test(site+' retains matches without a title keyword alongside four title hits and respects blocks',async()=>{
  const {api,batch,calls,row,reply}=setup(site);
  const rows=[1,2,3,4].map(n=>row(n,'Cosplay '+n));
  rows.push(row(5,'Character portrait'),row(6,'A look',['cosplay']),row(7,'Cosplay',['hidden']),row(5));
  api.addBlock('tags','hidden');
  reply(()=>rows);
  const result=await batch();
  assert.equal(calls[0].site,site);
  if(site==='ph')assert.equal(calls[0].kind,'tags[]');
  else if(site==='eporner')assert.equal(calls[0].q.toLowerCase(),'cosplay');
  else assert.equal(calls[0].value,'tab-slug');
  assert.deepEqual(ids(result).sort(),['item1','item2','item3','item4','item5','item6']);
 });
 test(site+' ranks distinct multilingual aliases above unrelated words',async()=>{
  const {batch,row,reply}=setup(site,'');
  reply(()=>[row(1,'Cost report'),row(2,'角色扮演'),row(3,'コスプレ'),row(4,'COS portrait'),row(5,'Series',['Cosplay'])]);
  const result=await batch();
  assert.deepEqual(ids(result).slice(0,4).sort(),['item2','item3','item4','item5']);
  assert.equal(ids(result).at(-1),'item1');
 });
 test(site+' preserves large-page overflow, refreshes without duplicates and can revisit a cached page',async()=>{
  const {batch,row,reply,calls}=setup(site);
  const firstPage=Array.from({length:30},(_,i)=>row(i+1,i<24?'Cosplay '+i:'Character '+i));
  reply(a=>a.page===1?firstPage:[row(2,'Cosplay 1'),row(31+a.page,'Cosplay new '+a.page)]);
  const first=await batch();
  assert.equal(first.all.length,24);
  const next=await batch({n:2,action:'next',previous:first});
  const combined=[...ids(first),...ids(next)];
  assert.equal(new Set(combined).size,combined.length);
  for(const it of firstPage)assert.ok(combined.includes(it.siteId),'lost '+it.siteId+' from large page');
  const count=calls.length;
  assert.deepEqual(ids(await batch({action:'prev'})),ids(first));
  assert.equal(calls.length,count);
  const refreshed=await batch({action:'refresh',previous:first});
  assert.ok(refreshed.all.length&&ids(refreshed).every(id=>!combined.includes(id)));
 });
 test(site+' ranks using only local preferences and skips them in private mode',async()=>{
  const {api,prefs,batch,item,row,recent,folders,reply,calls}=setup(site);
  const likes='locallike',watch='localwatch',saved='localsave';
  api.toggleLike(item(20,'Prior selection',[likes]));
  recent.push({...item(21,'Playback',[watch]),at:Date.now(),watch:{ms:90000,ratio:1,views:1,skips:0,at:Date.now()}});
  folders.push({items:[item(22,'Saved',[saved])]});
  reply(()=>['plain',likes,watch,saved].map((tag,i)=>row(i+1,'Cosplay gallery '+i,[tag])));
  assert.deepEqual(ids(await batch()).slice(0,3).sort(),['item2','item3','item4']);
  prefs.private=true;api.privacy();
  assert.deepEqual(ids(await batch()),['item1','item2','item3','item4']);
  assert.ok(calls.every(a=>!JSON.stringify(a).includes('local')));
  assert.equal(api.seenCount(),0);
 });
}
test('PH prefers a known official category over the corresponding tag',async()=>{
 const {batch,row,reply,calls}=setup('ph','',[{category:'Cosplay'}]);
 reply(()=>[row(1,'Portrait')]);
 assert.deepEqual(ids(await batch()),['item1']);
 assert.equal(calls[0].kind,'categories[]');
 assert.equal(calls[0].value.toLowerCase(),'cosplay');
});
test('a multilingual alias can resolve an existing category without a generic keyword request',async()=>{
 const {batch,row,reply,calls}=setup('jable','コスプレ');
 reply(()=>[row(1,'Portrait')]);
 assert.deepEqual(ids(await batch({topic:'角色扮演'})),['item1']);
 assert.equal(calls[0].value,'tab-slug');
 assert.ok(calls.every(a=>!a.q));
});
test('a custom topic with no aliases keeps the user-supplied query',async()=>{
 const {batch,row,reply,calls}=setup('eporner');
 reply(()=>[row(1,'Gallery')]);
 const topic='星光夜景';
 assert.deepEqual(ids(await batch({topic})),['item1']);
 assert.ok(calls.length&&calls.every(a=>a.q===topic));
});
test('switching sites discards a pending topic response',async()=>{
 const {batch,row,reply,sites}=setup('eporner');
 let release,begin;
 const gate=new Promise(resolve=>{release=resolve});
 const started=new Promise(resolve=>{begin=resolve});
 reply(async()=>{begin();await gate;return [row(1,'Cosplay')]});
 const pending=batch();
 await started;
 sites.select('xv');release();
 await assert.rejects(pending,{name:'AbortError'});
});
test('rate limiting stops alias retries',async()=>{
 const {batch,reply,calls}=setup('eporner');
 reply(()=>{throw Error('HTTP 429')});
 await assert.rejects(batch(),/429/);
 assert.equal(calls.length,1);
});
test('search terms have independent cursors, with no short COS search',async()=>{
 const {batch,row,reply,calls}=setup('eporner');
 reply(a=>[row(calls.length,'Portrait')]);
 for(let n=1;n<=4;n++)await batch({n,topic:'COS',action:n===1?'open':'next'});
 assert.deepEqual(calls.map(a=>[a.q,a.page]),[['cosplay',1],['コスプレ',1],['cosplay',2],['角色扮演',1]]);
});
test('an empty official category falls back to search, without leaking into home',async()=>{
 const {batch,row,reply,calls}=setup('xv');
 reply(a=>a.kind?[]:[row(1,'Portrait')]);
 assert.deepEqual(ids(await batch()),['item1']);
 assert.deepEqual(calls.map(a=>a.kind||a.q),['categories[]','cosplay']);
});
test('a repeated category falls back to keyword page one and keeps its own next page',async()=>{
 const {batch,row,reply,calls}=setup('missav');
 reply(a=>a.kind?[row(a.page===3?3:1)]:[row(2)]);
 const first=await batch();
 const next=await batch({n:2,action:'next',previous:first});
 assert.deepEqual(ids(next),['item2']);
 assert.deepEqual(ids(await batch({n:3,action:'next',previous:next})),['item3']);
 assert.deepEqual(calls.map(a=>[a.kind||a.q,a.page]),[['categories[]',1],['categories[]',2],['cosplay',1],['categories[]',3]]);
});
test('cached details rescore the overflow and reapply blocks without moving visible items',async()=>{
 const {api,window,batch,row,reply}=setup('ph');
 api.addBlock('tags','blocked');
 const scheduled=[];
 let enriched=false;
 window.pgoTopicMeta={
  enrich(site,items){
   return items.map(i=>{
    if(!enriched||!['item25','item27'].includes(i.siteId))return i;
    return {...i,raw:{...i.raw,tags:[i.siteId==='item25'?'blocked':'コスプレ']}};
   });
  },
  schedule(site,items){scheduled.push(items[0].siteId);enriched=true}
 };
 reply(a=>a.page===1?Array.from({length:27},(_,i)=>row(i+1,i<24?'Cosplay':'Portrait')):[]);
 const first=await batch(),before=ids(first);
 assert.deepEqual(scheduled,['item25']);
 const next=await batch({n:2,action:'next',previous:first});
 assert.deepEqual(ids(first),before);
 assert.deepEqual(ids(next),['item27','item26']);
});
