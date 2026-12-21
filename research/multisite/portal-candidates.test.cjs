// node research/multisite/portal-candidates.test.cjs
// Offline routing through the real adapters, with synthetic records and a fake bridge.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const calls=[];
const platform={feed:async params=>{
 const args=Object.fromEntries(params);calls.push(args);
 return args.site==='eporner'?{site:args.site,page:+args.page,total_pages:99,videos:[]}:{site:args.site,html:'mock'};
}};
const categories=[['/c/city-life','City Life'],['/c/a','Double'],['/c/b','Double'],['/c/invalid/slug','Invalid']];
const document={addEventListener(){},createElement:()=>({content:{
 querySelector:q=>q.startsWith('.no-results')?{}:null,
 querySelectorAll:q=>q==='a[href*="/c/"]'?categories.map(([href,textContent])=>({textContent,getAttribute:()=>href})):[]
}})};
const scripts=['library','sites/eporner','sites/xv','portal-candidates'].map(read);
const {ep,xv,plan,fallback}=vm.runInNewContext(scripts.join('\n')+'\n({ep:createEpSite(),xv:createXvSite(),plan:planPortalCandidates,fallback:portalFallback})',
 {platform,document,URL,URLSearchParams,DOMException,setInterval(){},sites:{allowed:()=>true},prefs:{mode:'all'},canonical:v=>v.trim().toLowerCase().replace(/[ _-]+/g,' ')});
const weights={history:7,saved:6,related:4,follow:5,explore:2};
const batch=(site,options={})=>plan({site,weights,...options});
const topics=(...rows)=>new Map(rows.map(([value,weight,kind='tags[]'])=>[value,{key:value,value,weight,kind}]));
const route=({args:a})=>[a.site,a.q||a.value||a.sort,a.page].join('/');
const requests=jobs=>Array.from(jobs.filter(j=>!j.explore),j=>j.args.q||j.args.value);
const first=jobs=>jobs.find(j=>!j.explore);
const author={site:'xv',role:'author',profile:'profiles/studio_a',value:'Private alias',personId:'12'};
const cast={site:'eporner',role:'performer',profile:'pornstar/actor-a',value:'Private alias',personId:'91'};
const channel={site:'eporner',role:'channel',profile:'channel/demo',personId:'100'};
const ctx={
 history:topics(['Private title',91,'words[]'],['https://example.com',12],['ignored',8],['city',7],['Hills',-3]),
 saved:topics(['CITY',10],['Coast',3]),related:topics(['ignored',-2],['Blue',4],['city',4]),
 people:new Map([['x',{person:author,weight:4}],['y',{person:cast,weight:4}]]),
 words:topics(['Private title',999]),seen:new Set(['Secret watch ID'])
};

async function test(){
 for(const site of [ep,xv]){
  const seen=new Set();
  for(let index=0;index<15;index++){
   const cold=batch(site,{index});
   assert.equal(cold.length,2);
   for(const job of cold){
    assert.ok(job.explore);
    assert.ok(job.args.site===site.id&&job.args.page>=1&&job.args.page<=999);
    assert.ok(!seen.has(route(job)));
    seen.add(route(job));
    if(site===xv&&job.args.sort==='weekly')assert.equal(job.args.page,1);
   }
   const rescue=fallback({site,index,jobs:cold});
   assert.ok(rescue.explore&&!cold.some(j=>route(j)===route(rescue)));
   const jobs=batch(site,{index,ctx,following:[author,cast],customTags:['Focus','focus','http://example.test']});
   assert.equal(jobs.length,3);
   assert.ok(jobs[0].explore);
   assert.ok(!jobs.some(j=>j.args.site!==site.id||j.quota<=0));
   assert.equal(new Set(requests(jobs)).size,2);
   const wire=JSON.stringify(jobs.map(j=>j.args));
   assert.doesNotMatch(wire,/Private|Secret|http|Hills|ignored|personId|profile|word|weight|alias/);
   assert.equal(fallback({site,index,jobs,weights}),null);
  }
  const active={ctx,following:[author,cast],customTags:['Focus']};
  const all=Array.from({length:3},(_,index)=>requests(batch(site,{...active,index}))).flat();
  assert.deepEqual([...new Set(all)].sort(),['Focus','city','Coast','Blue',site===xv?'studio_a':'actor a'].sort());
  const noTopics={explore:1,follow:0,related:0,history:0,saved:0};
  assert.equal(requests(batch(site,{...active,weights:noTopics})).length,0);
  const samples={
   follow:{following:[site===xv?author:cast]},
   related:{customTags:['New Zealand']},
   saved:{ctx:{saved:topics(['New Zealand',3])}},
   history:{ctx:{history:topics(['New Zealand',3])}}
  };
  for(const [key,sample] of Object.entries(samples)){
   const targeted=first(batch(site,sample));
   assert.equal(targeted.quota,weights[key]);
   if(key!=='follow'){
    assert.equal(targeted.args.q,'New Zealand');
    assert.match(targeted.reason,/New Zealand/);
   }
   assert.ok(!first(batch(site,{...sample,weights:{...weights,[key]:0}})));
  }
  const single=batch(site,{ctx:{history:topics(['Coast',3])},index:2,weights:{...weights,explore:0}});
  assert.equal(single.length,1);assert.equal(single[0].args.page,3);
  assert.equal(single[0].quota,weights.history);
  assert.equal(fallback({site,index:2,jobs:single,weights:{...weights,explore:0}}),null);
  const cold=batch(site,{weights:{...noTopics,explore:0}});
  assert.ok(cold.every(job=>job.explore)&&cold.length>0);
  const pair=batch(site,{ctx:{history:topics(['Park',4],['Forest',9])}});
  assert.deepEqual(requests(pair),['Forest','Park']);
  assert.equal(pair[1].quota+pair[2].quota,weights.history);
 }
 const xvJob=first(batch(xv,{following:[author]}));
 const xvItem=(f)=>xv.normalize({videos:[{site:'xv',url:'https://www.xvideos.com/video.demo1',author:f,title:'studio_a'}]})[0];
 assert.ok(xvJob.accept(xvItem(author)));
 assert.ok(!xvJob.accept(xvItem(null)));
 assert.ok(!xvJob.accept(xvItem({...author,personId:'99'})));
 assert.ok(!xvJob.accept(xvItem({...author,role:'channel',profile:'channels/studio_a'})));
 const sameName={...author,role:'channel',profile:'channels/studio_a',personId:'34'};
 const merged=batch(xv,{following:[author,sameName]});
 assert.deepEqual(requests(merged),['studio_a']);
 assert.ok(first(merged).accept(xvItem(author)));
 assert.ok(first(merged).accept(xvItem(sameName)));
 assert.ok(!first(merged).accept(xvItem({...sameName,personId:'99'})));
 const many=Array.from({length:14},(_,i)=>({...author,profile:'profiles/studio_'+i,personId:String(i+1)}));
 assert.deepEqual(requests(batch(xv,{following:many,index:6})),['studio_12','studio_13']);
 const model={...author,role:'performer',profile:'models/studio_a'};
 const modelJob=first(batch(xv,{following:[cast,model]}));
 assert.ok(modelJob&&!modelJob.accept(xvItem(author)));
 const appearance=xv.normalize({videos:[{url:'https://www.xvideos.com/video.demo1',performers:[model]}]})[0];
 assert.ok(modelJob.accept(appearance)&&!xvJob.accept(appearance));
 assert.ok(!first(batch(xv,{following:[cast]})));
 const epItem=(id,publisher)=>ep.normalize({videos:[{id:'demo1',url:'https://www.eporner.com/video-demo1/test/',
  title:'actor a',pornstars:[{id,name:'Actor A',url:'/pornstar/actor-a/'}],publisher}]})[0];
 const castJob=first(batch(ep,{following:[cast]}));
 assert.ok(castJob.accept(epItem(91)));
 assert.ok(!castJob.accept(epItem(92)));
 assert.ok(!castJob.accept(xvItem(author)));
 assert.ok(!first(batch(ep,{following:[{...cast,personId:''},author]})));
 const channelJob=first(batch(ep,{following:[channel]}));
 const publisher={url:'/channel/demo/',id:'100'};
 assert.ok(channelJob.accept(epItem(92,publisher)));
 assert.ok(!channelJob.accept(epItem(91)));
 assert.ok(!channelJob.accept(epItem(91,{...publisher,id:'101'})));
 assert.ok(!channelJob.accept(epItem(91,{url:'/profile/demo/',id:'100'})));
 assert.ok(first(batch(ep,{ctx:{people:new Map([[1,{person:epItem(91).pornstars[0],weight:4}]])}})).accept(epItem(91)));
 await ep.search(castJob.args);
 assert.equal(calls.at(-1).value,'actor a');
 assert.equal(calls.at(-1).sort,'newest');
 await xv.getCategories();
 for(const [value,kind,query] of [['City Life','category','city-life'],['Double','search','Double'],['Invalid','search','Invalid']]){
  const job=first(batch(xv,{ctx:{history:topics([value,4,'categories[]'])}}));
  await xv.search(job.args);
  assert.equal(calls.at(-1).kind,kind);assert.equal(calls.at(-1).value,query);
 }
 assert.equal(batch({id:'ph'}).length,0);
 assert.equal(fallback({site:{id:'ph'},jobs:[]}),null);
 console.log('PASS portal candidates: rotation, privacy, quotas, fallback, EP cast and XV/EP publisher identity, XV routing');
}
test().catch(err=>{console.error(err);process.exitCode=1});
