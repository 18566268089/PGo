// Synthetic native callbacks only. Keep the production adapters, history and backup codec.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const modulesList=require('../../shared/modules.json');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const script=[read('sites/eporner').split('const epMaintenance=')[0],read('sites/xv'),
 ...[...modulesList.sites,'data','discovery','collection','watch'].map(read)].join('\n');
const noop=()=>{},window={},prefs={activeSite:'ph',private:false},saved=[];
const platform={mobile:true,read:async()=>({revision:'0',data:{schemaVersion:2,recording:true}}),
 save:async(rev,body)=>{saved.push(JSON.parse(body));return {revision:String(saved.length)}}};
const app=new Function('window','document','$','platform','prefs','load','restorePrefs','syncButtons','queue',
 script+`
 window.pgoVideo={forget:watchLog.forget};
 return {sites,watchLog,restore,remember,refreshSaved,unpack,mergeVideos,pack,
  snapshot:()=>JSON.parse(snapshot()),setRecording:v=>recording=v,writes:()=>writes};
 `)(window,{body:{classList:{remove:noop}}},()=>({hidden:true}),platform,prefs,noop,noop,noop,[]);
const {sites,watchLog:log,remember,refreshSaved,unpack,mergeVideos,pack,snapshot,restore}=app;
const find=site=>snapshot().recent.find(x=>x.site===site);
const media=[
 {site:'ph',url:'https://www.pornhub.com/embed/same123',author:{name:'Demo',url:'/model/demo'}},
 {site:'eporner',url:'https://www.eporner.com/video-same123/demo/',author:{site:'eporner',url:'/profile/demo/',name:'Demo',id:7},
  pornstars:[{id:8,name:'Cast',url:'/pornstar/cast/'}]},
 {site:'xv',url:'https://www.xvideos.com/video.same123/demo',
  author:{site:'xv',value:'Demo',role:'author',profile:'profiles/demo',personId:'9'}}
];
(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 let token=0;
 for(const row of media){
  const {site,url}=row;
  const [item]=unpack([{...row,tags:[site+' tag'],categories:['Demo'],duration:'1:00',views:123}]);
  // Open from another site's home. The same video ID occurs on all three.
  sites.select(site==='ph'?'xv':'ph');
  remember(item);
  assert.equal(log.begin(++token,url),0);
  log.progress(token,0,0,0,60000,true);
  assert.equal(find(site).watch,undefined);
  assert.equal(log.begin(++token,url),0);
  log.progress(token,53000,2000,2000,60000,true);
  log.progress(token,53000,2000,2000,60000,true);
  const skip=find(site).watch;
  assert.ok(skip.at>0);
  assert.deepEqual(skip,{ms:2000,ratio:2/60,views:0,skips:1,at:skip.at});
  assert.equal(log.begin(++token,url),53000);
  log.progress(token,15000,15000,30000,60000,false);
  log.progress(token,15000,15000,30000,60000,false);
  log.progress(token,3000,3000,3000,60000,false);
  assert.equal(find(site).watch.ms,17000);
  assert.equal(find(site).position,15000);
  log.progress(token,0,30000,60000,60000,true);
  assert.equal(log.begin(++token,url),0);
  log.progress(token,0,60000,60000,60000,true);
  const watched=find(site);
  assert.deepEqual(watched.watch,{ms:92000,ratio:1,views:2,skips:1,at:watched.watch.at});
  assert.equal(watched.position,0);
  assert.ok(watched.author.url.includes('/demo'));
  const sparse=unpack([{url}])[0];
  remember(sparse);
  assert.equal(find(site).duration,'1:00');
  assert.equal(find(site).views,123);
  assert.deepEqual(find(site).pornstars,watched.pornstars);
  refreshSaved(sparse);
  for(const field of ['watch','author','tags','categories'])assert.deepEqual(find(site)[field],watched[field]);
  restore(snapshot());
  assert.deepEqual(find(site).watch,watched.watch);
  assert.deepEqual(find(site).author,watched.author);
 }
 assert.equal(snapshot().recent.length,3);
 for(const row of media)assert.equal(find(row.site).watch.views,2);
 const legacy={...media[1],at:12345,position:22000,watch:{ms:22000,ratio:0.2,views:1,skips:0}};
 restore({schemaVersion:2,recording:true,recent:[legacy]});
 const [ep]=unpack([legacy]);
 remember(ep);
 assert.equal(find('eporner').watch.at,legacy.at);
 assert.equal(log.begin(++token,ep.page),22000);
 const checkpoint=snapshot();
 restore(checkpoint);
 log.progress(token,0,50000,50000,60000,true);
 assert.deepEqual(snapshot(),checkpoint);
 assert.equal(log.begin(++token,ep.page),22000);
 log.progress(token,0,0,0,60000,true);
 assert.deepEqual(snapshot(),checkpoint);
 for(const privacy of [true,false]){
  assert.equal(log.begin(++token,ep.page),22000);
  if(privacy)prefs.private=true;else app.setRecording(false);
  remember(unpack([media[0]])[0]);
  refreshSaved({...ep,title:'Ignored'});
  log.progress(token,0,90000,90000,90000,false);
  assert.equal(log.begin(token+1,ep.page),0);
  prefs.private=false;app.setRecording(true);
  log.progress(token,0,90000,90000,90000,true);
  log.progress(++token,0,90000,90000,90000,true);
  assert.deepEqual(snapshot(),checkpoint);
 }
 const [invalid]=unpack([{...legacy,position:-1,watch:{ms:'40000',views:-1,ratio:2,skips:Infinity}}]);
 assert.equal(invalid.watch,undefined);
 assert.equal(invalid.position,undefined);
 const [merged]=mergeVideos([ep],unpack([{url:ep.page,at:99999}]));
 assert.equal(pack(merged).watch.at,legacy.at);
 const [again]=mergeVideos([merged],[merged]);
 assert.deepEqual(pack(again),pack(merged));
 await app.writes();
 assert.deepEqual(saved.at(-1).recent,checkpoint.recent);
 console.log('PASS S10 watch signals, site isolation, seek/skip/replay, privacy, restore and metadata');
})().catch(error=>{console.error(error);process.exitCode=1});
