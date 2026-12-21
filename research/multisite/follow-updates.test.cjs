// node research/multisite/follow-updates.test.cjs. No external requests.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const run=async()=>{
 let now=1700000000000,epoch=1,pending=0,writes=0,answer;
 const followed=Array.from({length:9},(_,i)=>({site:'xv',profile:'profiles/p'+i,role:'author',value:'alias'+i}));
 const calls=[];
 const site={id:'xv',matchesPublisher:(item,f)=>item.by===f.profile,
  async publisherPage(person,page,signal,trace,options){
   assert(options.listingOnly);assert.equal(page,1);assert.equal(pending,0);
   pending++;calls.push(person.profile);
   try{return await answer(person,signal)}finally{pending--}
  }};
 const sites={capture(){const token=epoch;return ()=>token===epoch},get:()=>site,belongs:f=>f.site===site.id,track:()=>()=>{}};
 const env={prefs:{},sites,window:{},section:'following',document:{hidden:false},playing:false,
  following:followed,AbortController,DOMException,clearTimeout,setTimeout,Date:{now:()=>now},
  personKey:f=>f.site+':'+f.role+':profile:'+f.profile,persist(){writes++}};
 const factory=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../android/follow-updates.js'),'utf8')+'\ncreateFollowActivity',env);
 const updates=factory({allowed:id=>id===site.id&&!env.prefs.private,visibleWork:i=>!i.hidden,linked(){},hasWorks:()=>true});
 const result=(f,id)=>({items:[{uid:'xv:'+id,site:'xv',by:f.profile},{uid:'xv:'+id,site:'xv',by:f.profile},
  {uid:'xv:hidden',site:'xv',by:f.profile,hidden:true},{uid:'xv:other',site:'xv',by:'profiles/other'},
  {uid:'ph:bad',site:'ph',by:f.profile}],hasMore:false,source:'search'});
 const tick=()=>{now+=updates.limits.cooldown+100;calls.length=0};
 answer=async f=>result(f,'first');
 await updates.check();assert.equal(calls.length,0);
 updates.enable('xv',true);
 await updates.check();
 assert.equal(calls.length,6);assert.equal(updates.summary().count,0);
 assert(Object.values(env.prefs.followChecks.xv.heads).every(a=>a.join()==='xv:first'));
 await updates.check();assert.equal(calls.length,6);
 tick();answer=async f=>result(f,'new');
 await updates.check();
 assert.equal(calls[0],followed[6].profile);assert.equal(updates.summary().count,1);
 assert.equal(updates.unseen(followed[6]).length,0);
 assert.equal(updates.unseen(followed[0]).length,1);
 const backup=JSON.parse(JSON.stringify(env.prefs.followChecks));
 backup.xv.heads['eporner:namesake']=['xv:wrong'];
 const key=env.personKey(followed[0]);
 backup.xv.heads[key].push('ph:invalid');
 env.prefs.followChecks=updates.clean(backup);
 assert.equal(env.prefs.followChecks.xv.heads[key].join(),'xv:first');
 assert(!env.prefs.followChecks.xv.heads['eporner:namesake']);
 tick();answer=async()=>{throw Error('HTTP 429')};
 await updates.check();assert.equal(calls.length,1);assert.match(updates.summary().hint,/暂停/);
 tick();answer=async f=>{if(calls.length===1)throw Error('offline');return result(f,'later')};
 await updates.check();assert.equal(calls.length,6);assert.match(updates.summary().hint,/1 位失败/);
 const saved=writes;
 for(const cancel of [()=>epoch++,()=>env.section='mine',()=>env.prefs.private=true,()=>env.document.hidden=true]){
  tick();
  let finish,signal;
  answer=(f,s)=>new Promise(resolve=>{signal=s;finish=()=>resolve(result(f,'stale'))});
  const request=updates.check();assert.equal(calls.length,1);
  cancel();updates.sync();finish();await request;
  assert.equal(writes,saved);assert.equal(calls.length,1);
  if(env.section==='mine'||env.document.hidden||env.prefs.private)assert(signal.aborted);
  env.prefs.private=false;env.section='following';env.document.hidden=false;
 }
 updates.forget(followed[0]);assert(!env.prefs.followChecks.xv.heads[key]);
 console.log('PASS S11 opt-in, rotation, per-account baselines, partial failures, throttle, site and privacy cancellation');
};
run().catch(e=>{console.error(e);process.exitCode=1});
