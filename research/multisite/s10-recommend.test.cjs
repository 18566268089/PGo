// Offline S10 ranking regressions. Use the production identity codecs, adapters and feature keys.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const modulesList=require('../../shared/modules.json');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const script=[read('sites/eporner').split('const epMaintenance=')[0],read('sites/xv'),
 ...modulesList.sites.map(read),read('discovery').split('function saveSiteFollow')[0],
 read('settings').slice(read('settings').indexOf('const weightKeys='),read('settings').indexOf('let prefs=')),
 read('portal-candidates'),read('recommend')].join('\n');
function make(site){
 const prefs={private:false,mode:'all'},recent=[],folders=[],calls=[],window={};
 const app=new Function('window','platform','prefs','recent','folders','node','$',script+
  '\nlet recording=true,homeCache=null;function hiddenByPreference(){return false}\n'+
  'return {sites,normalize,unpack,setRecording:v=>{recording=v;window.pgoRecs.privacy()},'+
  'respond:f=>{readList=f},setFollows:list=>{following=list}};'
 )(window,{mobile:true},prefs,recent,folders,()=>({}),()=>({after(){}}));
 const api=window.pgoRecs;
 app.sites.select(site);api.privacy();
 function row(id,tags=[],extra={},origin=site){
  const url={ph:'https://www.pornhub.com/embed/'+id,eporner:'https://www.eporner.com/video-'+id+'/sample/',xv:'https://www.xvideos.com/video.'+id}[origin];
  return {id,siteId:id,site:origin,url,tags,title:'',...extra};
 }
 const item=(...args)=>app.unpack([row(...args)])[0];
 const reply=f=>app.respond(async (args,signal)=>{
  calls.push(args);
  return {site,videos:await f(args,signal)};
 });
 const batch=(opts={})=>api.batch({order:'weekly',n:1,personal:true,action:'refresh',q:'',trace:[],signal:new AbortController().signal,...opts});
 return {api,prefs,row,item,reply,batch,calls,recent,folders,...app};
}
const now=Date.now(),month=30*86400000;
const full={ms:90000,ratio:1,views:1,skips:0,at:now};
async function ranking(site){
 const {api,prefs,row,item,reply,batch,calls,recent,folders,setRecording}=make(site);
 const foreign=site==='ph'?'xv':'ph';
 for(const [tag,watch] of [
  ['opened',null],['completion',full],['replayed',{...full,views:3}],['old',{...full,at:now-month}],
  ['short',{...full,ms:3000,ratio:0.02,views:0,skips:1}],['partial',{...full,ratio:0.4}],
  ['longform',{...full,ms:20000,ratio:0.05,views:1}]
 ])recent.push({...item(tag==='old'?'old1':tag,[tag]),at:now,watch});
 recent.push({...item('shared1',['foreign'],{},foreign),watch:full,at:now});
 folders.push({items:[item('saved1',['forest']),item('saved1',['forest']),item('shared1',['foreign'],{},foreign)]});
 const profile=()=>Object.fromEntries(api.getProfile().topTags.map(t=>[t.value,t.weight]));
 const weights=profile();
 assert(!weights.opened&&!weights.short&&!weights.foreign);
 assert(weights.replayed>weights.completion&&weights.completion>weights.partial&&weights.longform>0);
 assert(Math.abs(weights.old*2-weights.completion)<0.01);
 assert.equal(weights.forest,4);
 api.toggleLike(item('liked1',['lake']));
 api.dislike(item('notwant',['valley']));
 api.addBlock('tags','denied');
 api.addBlock('keywords','unwanted');
 const all=[row('opened'),row('completion'),row('liked1'),row('saved1'),row('notwant'),row('badtag',['denied']),
  row('badtitle',[],{title:'unwanted'}),row('skipped',['short']),row('lowrank',['valley']),
  row('shared1',['river']),row('newlike',['lake']),row('newwatch',['completion']),row('newsave',['forest'])];
 reply(()=>all);
 const trace=[],first=await batch({trace});
 assert.equal(first.all.length,6);
 assert.deepEqual(first.all.slice(-2).map(x=>x.siteId).sort(),['lowrank','skipped']);
 assert.match(first.all.find(x=>x.siteId==='newlike').reason,/喜欢/);
 assert.match(first.all.find(x=>x.siteId==='newwatch').reason,/观看兴趣/);
 assert.match(first.all.find(x=>x.siteId==='newsave').reason,/收藏/);
 assert(first.all.every(x=>x.site===site&&!x.reason.includes('最近浏览')));
 assert(calls.every(a=>(!a.site||a.site===site)&&!['opened','foreign','short'].includes(a.value||a.q)));
 if(site!=='ph')assert(calls.length<=3);
 assert(!trace.join('').includes('completion'));
 await assert.rejects(batch(),/没有符合条件/);
 const snap=api.snapshotV2(),negative=api.snapshot();
 api.reset();api.restore(negative);api.restoreV2(snap);
 reply(()=>[...all,row('another')]);
 assert.deepEqual((await batch()).all.map(x=>x.siteId),['another']);
 setRecording(false);
 assert(!profile().completion&&profile().forest&&profile().lake);
 prefs.recWeights={history:0,saved:0,follow:0,related:0,explore:8};
 setRecording(true);
 assert(!profile().completion&&!profile().forest);
 api.clearSessions();calls.length=0;
 reply(()=>[row('neutral')]);
 await batch();assert(calls.every(a=>!a.value&&!a.q));
 prefs.private=true;api.privacy();
 assert.equal(api.getProfile().topTags.length,0);
 calls.length=0;
 await assert.rejects(batch(),{name:'AbortError'});
 assert.equal(calls.length,0);
 api.leaveSite();
}
async function privacyAndFailure(site){
 const {api,prefs,sites,row,item,batch,reply,calls}=make(site);
 const other=site==='ph'?'xv':'ph';
 const foreign=item('identical',['wrongsite'],{},other),good=item('identical',['localtag']);
 api.restore([{page:foreign.page,keys:['tags[]localtag']}]);
 api.restoreV2({liked:[{page:foreign.page,tags:['wrongsite']},{page:good.page,tags:['localtag']},{page:good.page,tags:['localtag']}],seen:[other+':unseen']});
 assert.equal(api.likedCount(),1);assert.deepEqual(api.getProfile().topTags.map(t=>t.value),['localtag']);
 assert.equal(api.seenCount(),0);
 reply(a=>{if(a.q||a.value)throw Error('offline');return [row('unseen')]});
 assert.equal((await batch()).all[0].siteId,'unseen');
 const exposed=api.seenCount();
 for(const cancel of [()=>{prefs.private=true;api.privacy()},()=>sites.select(other)]){
  prefs.private=false;api.privacy();
  const pending=[];
  reply(()=>new Promise(resolve=>pending.push(resolve)));
  const p=batch();assert(pending.length);
  cancel();for(const resolve of pending)resolve([row('late1')]);
  await assert.rejects(p,{name:'AbortError'});
  assert.equal(api.seenCount(),exposed);
 }
 sites.select(site);calls.length=0;
 reply(()=>{throw Error('HTTP 429')});
 await assert.rejects(batch(),/429/);assert(calls.length<=(site==='eporner'?1:3));
 api.leaveSite();
}
async function restart(site){
 const a=make(site);
 const routes=list=>list.map(q=>q.sort+'/'+q.page);
 a.reply(()=>[a.row('first1')]);await a.batch();
 const old=routes(a.calls);
 a.api.leaveSite();
 const b=make(site);
 b.api.restoreV2(JSON.parse(JSON.stringify(a.api.snapshotV2())));
 b.reply(()=>[b.row('first1'),b.row('second1')]);
 assert.deepEqual((await b.batch()).all.map(i=>i.siteId),['second1']);
 assert(routes(b.calls).every(route=>!old.includes(route)),'Resume exploration after restart');
 b.api.leaveSite();
}
async function privateFollow(){
 const {api,prefs,setFollows,reply,calls}=make('ph');
 setFollows(['one','two','three'].map(value=>({site:'ph',author:true,value})));
 const pending=[];
 reply((a,signal)=>new Promise(resolve=>pending.push({signal,resolve})));
 const checking=api.checkFollowingUpdates();
 assert.equal(pending.length,2);
 prefs.private=true;api.privacy();
 for(const {signal,resolve} of pending){assert(signal.aborted);resolve([])}
 assert.equal((await checking).items.length,0);
 assert.equal(calls.length,2);assert.deepEqual(api.snapshotV2().followSeen,{});
}
async function sparse(){
 const {api,row,item,reply,batch,calls}=make('xv');
 api.toggleLike(item('liked1',[],{title:'Silent mountains'}));
 reply(()=>[row('other1',[],{title:'Waves'}),row('match1',[],{title:'Silent day'})]);
 const first=await batch();
 assert.equal(first.all[0].siteId,'match1');assert.equal(first.all[0].reason,'标题相似');
 assert(!calls.some(a=>a.q||a.value));
 api.addCustomTag('nature');
 reply(()=>[row('other2',[],{title:'Waves'}),row('topic1',[],{title:'Nature film'})]);
 assert.match((await batch()).all[0].reason,/自选兴趣/);
 assert(calls.some(a=>a.q==='nature'));
 api.dislike(item('down1',['nature']));api.dislike(item('down2',['nature']));
 calls.length=0;reply(()=>[row('other3')]);await batch();
 assert(!calls.some(a=>a.q==='nature'));
 api.leaveSite();
}
async function diversity(){
 const {api,row,reply,batch}=make('xv');
 const cards=Array.from({length:80},(_,i)=>{
  const author=i<24?1:i%16+2;
  return row('video'+i,['topic'+(i<24?1:i%12+2)],{author:{site:'xv',role:'author',profile:'profiles/creator'+author,value:'Creator '+author}});
 });
 reply(()=>cards);
 const result=(await batch()).all;
 assert.equal(result.length,24);
 for(const [getKey,max] of [[x=>x.author.profile,2],[x=>x.tags[0],3]]){
  const keys=result.map(getKey);
  assert(keys.every((k,i)=>!i||keys[i-1]!==k));
  for(const k of new Set(keys))assert(keys.filter(x=>x===k).length<=max);
 }
 api.leaveSite();
}
(async()=>{
 for(const site of ['ph','eporner','xv']){await ranking(site);await privacyAndFailure(site)}
 await restart('eporner');await restart('xv');await privateFollow();await sparse();await diversity();
 console.log('PASS S10 PH/EP/XV ranking, decay, feedback, exposure, sparse metadata, privacy, cancellation, fallback and diversity');
})().catch(e=>{console.error(e);process.exitCode=1});
