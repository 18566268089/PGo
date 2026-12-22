// node research/multisite/work-cache.test.cjs
// Use the shipped identity adapters and serializers. Only the native disk and UI are simulated.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const script=new vm.Script([
 ...['sites/eporner','sites/xv',...require('../../shared/modules.json').sites,'data','discovery','work-cache'].map(read),
 read('collection').split('function libraryNotice(')[0], // pack and snapshot, without starting the application
 '({cache:createWorkCache(),follow:normalizeSiteFollow,normalize,pack,snapshot})'
].join('\n'));
const limit=4*1024*1024;
function disk(data={}){
 const store={revision:'0',body:JSON.stringify(data),reads:0,saves:[]};
 store.bridge={
  async readWorkCache(){
   store.reads++;
   return {revision:store.revision,data:JSON.parse(store.body)};
  },
  async saveWorkCache(rev,body){
   store.saves.push(rev);
   if(rev!==store.revision)return {error:'conflict'};
   if(Buffer.byteLength(body)>limit)return {error:'size'};
   store.body=body;store.revision=String(Number(rev)+1);
   return {revision:store.revision};
  }
 };
 return store;
}
function boot(store){
 const prefs={private:false},warnings=[];
 const api=script.runInNewContext({URL,URLSearchParams,TextEncoder,DOMException,prefs,queue:[],platform:store.bridge,
  $:()=>({}),window:{},document:{addEventListener(){}},notify:msg=>warnings.push(msg),
  setInterval(){},setTimeout(){return 1},clearTimeout(){}});
 function video(f,id){
  const url=f.site==='xv'?'https://www.xvideos.com/video.'+id+'/demo':'https://www.eporner.com/video-'+id+'/demo/';
  const [item]=api.normalize({site:f.site,videos:[{site:f.site,id,url,author:f,title:'cache-only '+id}]});
  assert.equal(item?.author?.profile,f.profile);
  return item;
 }
 return {...api,prefs,warnings,video};
}
const ids=result=>Array.from(result.items,i=>i.uid);
async function roundTrip(){
 const store=disk(),app=boot(store),{cache,follow,video}=app;
 const who={value:'Same name',personId:'101'};
 const xv=follow({...who,site:'xv',profile:'profiles/example'});
 const ep=follow({...who,site:'eporner',profile:'profile/example'});
 const other=follow({...who,personId:'102',site:'xv',profile:'profiles/second'});
 const channel=follow({...who,site:'xv',profile:'channels/example'});
 const a=video(xv,'same01'),b=video(ep,'same01'),c=video(other,'other01'),d=video(channel,'studio01');
 const marker={scope:JSON.stringify([xv.profile,'all',false,false]),head:[a.uid],next:0};
 assert.deepEqual(await Promise.all([cache.ready(),cache.ready()]),[true,true]);
 assert.equal(store.reads,1);
 cache.put({...xv,value:'private alias',links:[c]},[a,b,c,d,{...a,position:1000,at:30,watch:{views:1}}],marker);
 cache.put(ep,[b,video(ep,'ep002')]);
 cache.put(other,[c],{head:[c.uid],next:12});cache.put(channel,[d]);
 assert.equal(store.saves.length,0);
 const pending=cache.flush();
 cache.put(xv,[video(xv,'fresh01'),a]);
 assert.deepEqual(await Promise.all([pending,cache.flush()]),[true,true]);
 assert.deepEqual(store.saves,['0','1'],'writes must use the revision returned by the last save');
 assert.doesNotMatch(store.body,/private alias|"links"|"position"|"watch"|"at":30/);
 assert.doesNotMatch(app.snapshot()+app.snapshot(true),/cache-only|fresh01/);

 const restart=boot(store),saved=restart.cache;
 assert(await saved.ready());
 assert.deepEqual(ids(saved.read(xv)),['xv:fresh01','xv:same01']);
 assert.deepEqual(Array.from(saved.read(xv).search.head),marker.head);
 assert.equal(saved.read(xv).search.next,0);
 assert.equal(saved.read(xv).search.scope,marker.scope);
 assert.deepEqual(ids(saved.read(ep)),['eporner:same01','eporner:ep002']);
 assert.deepEqual(ids(saved.read(other)),['xv:other01']);
 assert.equal(saved.read(other).search.next,12);
 assert.deepEqual(ids(saved.read(channel)),['xv:studio01']);
 assert(!saved.read({...xv,personId:'900'}),'different explicit IDs must not match the same profile');
 assert(!saved.read({...xv,personId:undefined,profile:'profiles/unknown'}));
 assert.deepEqual(ids(saved.read({...xv,personId:undefined})),ids(saved.read(xv)));
 const before=store.saves.length;
 restart.prefs.private=true;
 assert.equal((await saved.epIds()).length,0);
 assert(!saved.read(xv));saved.put(xv,[video(xv,'private01')]);
 restart.prefs.private=false;restart.prefs.enabledSites=['eporner'];
 assert(!saved.read(xv));saved.put(xv,[video(xv,'disabled01')]);
 await saved.flush();assert.equal(store.saves.length,before);
 restart.prefs.enabledSites=['xv','eporner'];
 assert.deepEqual(ids(saved.read(xv)),['xv:fresh01','xv:same01']);
 await saved.purgeEp(new Set(['same01']));
 assert.deepEqual(Array.from(await saved.epIds()),['ep002']);
 await saved.forget(other);
 const cleaned=boot(store).cache;assert(await cleaned.ready());
 assert.deepEqual(ids(cleaned.read(ep)),['eporner:ep002']);
 assert.deepEqual(ids(cleaned.read(xv)),['xv:fresh01','xv:same01']);
 assert(!cleaned.read(other));
 assert(await cleaned.clear());
 const empty=boot(store).cache;assert(await empty.ready());
 assert(!empty.read(xv)&&!empty.read(ep)&&!empty.read(channel));
}
async function badData(){
 const {follow,video,pack}=boot(disk());
 const f=follow({site:'xv',profile:'profiles/studio',value:'Studio'});
 const a=pack(video(f,'good01')),wrong=pack(video(follow({...f,url:undefined,profile:'profiles/another'}),'wrong01'));
 const ep=follow({site:'eporner',profile:'profile/studio',value:'Studio'});
 const epItem=pack(video(ep,'valid01'));
 const unrelated=pack(video(follow({site:'eporner',profile:'profile/another',value:'Studio'}),'wrong02'));
 const store=disk({v:1,authors:[null,{site:'ph',items:[]},{site:'xv',profile:'../oops',items:[]},
  {...ep,items:[epItem,epItem,null,a,unrelated,{...epItem,siteId:'bad01'}]},
  {...f,items:[null,{},a,a,wrong,{...a,uid:'xv:bad'},{...a,url:'https://invalid.test/'},{...a,author:undefined}],
   search:{head:['eporner:foreign'],next:0}}]});
 const {cache}=boot(store);
 assert(await cache.ready());
 assert.deepEqual(ids(cache.read(f)),['xv:good01']);
 assert.deepEqual(Array.from(await cache.epIds()),['valid01'],'EP status checks only include distinct verified EP video IDs');
 assert(!cache.read(f).search,'reject invalid checkpoint');
 const future=disk({v:2,authors:[]}),app=boot(future);
 assert.equal(await app.cache.ready(),false);
 app.cache.put(f,[video(f,'fresh01')]);await app.cache.flush();
 assert.equal(future.saves.length,0,'do not overwrite an unsupported format');
 assert.equal(app.warnings.length,1);
 const absent=boot({bridge:{}}).cache;
 assert(!absent.enabled&&!await absent.ready());
 const stale=boot(store);assert(await stale.cache.ready());
 cache.put(f,[video(f,'first01')]);assert(await cache.flush());
 const latest=store.body;
 stale.cache.put(f,[video(f,'second01')]);assert.equal(await stale.cache.flush(),false);
 assert.equal(store.body,latest,'a stale writer cannot erase another window’s cache');
}
async function capacity(){
 const store=disk(),{cache,follow,video}=boot(store);
 assert(await cache.ready());
 const authors=Array.from({length:129},(_,i)=>follow({site:'eporner',profile:'profile/member'+i}));
 for(const f of authors)cache.put(f,[video(f,'clip01')]);
 assert(await cache.flush());
 assert.equal(JSON.parse(store.body).authors.length,128);
 assert(!cache.read(authors[0])&&cache.read(authors[1]));
 // Multibyte titles exercise the native byte limit, not just JS string length.
 const f=authors.at(-1),title='样'.repeat(1536);
 const many=Array.from({length:1024},(_,i)=>({...video(f,'item'+i),title}));
 cache.put(f,many,{head:[many[0].uid],next:0});
 assert(await cache.flush());
 assert(Buffer.byteLength(store.body)<=limit);
 const restart=boot(store).cache;assert(await restart.ready());
 assert(!restart.read(authors[1]));
 const latest=restart.read(f);
 assert(latest.items.length>0&&latest.items.length<many.length);
 assert.equal(latest.items[0].uid,many[0].uid);
 assert(!latest.search,'truncated works must not count as a completed search');
}
(async()=>{
 await roundTrip();await badData();await capacity();
 console.log('PASS work cache bridge, restart, publisher identity, privacy, removals, conflicts, clear and capacity');
})().catch(e=>{console.error(e);process.exitCode=1});
