// Offline adapter tests. No live requests, profile names or device data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'../..',file),'utf8');
const performer=(id,slug='person-'+id)=>({id,name:'同名测试',url:'https://www.eporner.com/pornstar/'+slug+'/'});
const first=performer(17),other=performer(18);
const follow={site:'eporner',role:'performer',value:first.name,url:first.url,personId:String(first.id)};
const video=(id,cast)=>({id,title:'Demo',url:'https://www.eporner.com/video-'+id+'/demo/',embed:'https://www.eporner.com/embed/'+id+'/',pornstars:cast});
const duet=video('demoA',[first,other,first]),solo=video('demoB',[other]);
const member={name:first.name,id:17,url:'https://www.eporner.com/profile/member-a/?source=ignored'};
const published={...duet,uploader:member};
const channel={...solo,channel_name:first.name,channel_url:'/channel/demo/'};
const blocked=[null,'no-id',{name:first.name,url:first.url},performer(0),performer(-1),performer(1.1),
 {...first,name:' '},{...first,url:'https://www.eporner.com.invalid/pornstar/test/'},
 {...first,url:'https://www.eporner.com/profile/test/'},{...first,url:'https://www.eporner.com/pornstars/'}];
const calls=[];
let active=0,peak=0,enabled=true,clock=0;
const prefs={mode:'all',private:false};
const platform={feed:async params=>{
 const a=Object.fromEntries(params);
 calls.push(a);
 peak=Math.max(peak,++active);
 await new Promise(resolve=>setImmediate(resolve));
 --active;
 const common={site:'eporner',cacheSeconds:60,page:a.page?Number(a.page):undefined,total_pages:2};
 if(a.kind==='performers')return {...common,pornstars:[first,other,...blocked,first]};
 if(a.kind==='detail')return {...common,...published};
 if(a.kind==='status')return {videos:[{id:'demoA',status:'removed'}]};
 if(a.kind==='list'){
  if(a.page==='3')return {error:'EP HTTP 503',retryAfter:13};
  return {...common,videos:a.page==='1'?[published,channel,duet,video('demoC'),video('demoD',blocked),{...published,id:'wrong'}]:[solo]};
 }
 throw Error('Unexpected request');
}};
const ctx=vm.createContext({URL,URLSearchParams,DOMException,Date:{now:()=>clock},prefs,platform,sites:{allowed:site=>enabled&&site==='eporner'},
 document:{addEventListener(){}},setInterval(){}});
const site=vm.runInContext(read('shared/library.js')+'\n'+read('shared/sites/eporner.js')+'\ncreateEpSite()',ctx);
Object.assign(ctx,{$:()=>({}),names:site.names,owner:site.owner,normalize:site.normalize});
ctx.sites.ids=['eporner'];
vm.runInContext(read('shared/discovery.js'),ctx);
const ids=items=>Array.from(items,p=>p.id);
function checkPublisher(){
 const [a,b,c]=site.normalize({videos:[published,channel,{...duet,author:{...member,id:18,url:'/profile/member-b/'}}]});
 assert.equal(a.author,a.raw.author);
 assert.equal(a.author.role,'author');
 assert.equal(a.author.personId,'17');
 assert.equal(a.author.profile,'profile/member-a');
 assert.equal(a.author.url,'https://www.eporner.com/profile/member-a/');
 assert.equal(a.author.value,b.author.value);
 assert.equal(b.author.role,'channel');
 assert.equal(b.author.url,'https://www.eporner.com/channel/demo/');
 assert.equal(site.owner(c.raw).value,a.author.value);
 assert.ok(!ctx.matchesSiteFollow(a.author,c.author));
 assert.ok(!ctx.matchesSiteFollow(a.author,b.author));
 assert.ok(!ctx.matchesSiteFollow(a.author,follow));
 assert.equal(site.owner({...a.raw,uid:'eporner:other'}),null);
 assert.equal(site.owner({...a.raw,site:'xv'}),null);
 assert.equal(site.owner({site:'eporner',author:a.author}),null);
 for(const uploader of [null,member.name,[member],first,{name:member.name,id:17},{...member,id:-1},
   {...member,site:'ph'},{...member,role:'performer'},{...member,profile:'profile/mismatch'},
   {...member,url:'http://www.eporner.com/profile/demo/'},{...member,url:'https://www.eporner.com.invalid/channel/demo/'},
   {...member,url:'//other.invalid/profile/demo/'},{...member,url:'/profile/'},{...member,url:'/channel/demo/videos/'}]){
  const [item]=site.normalize({videos:[{...duet,uploader}]});
  assert.ok(item&&!item.author);
  assert.equal(site.owner(item.raw),null);
  assert.deepEqual(ids(item.pornstars),[17,18]);
 }
 const [unnamed]=site.normalize({videos:[{...duet,publisher:'/profile/demo/'}]});
 assert.equal(unnamed.author.value,'demo');
 const [conflict]=site.normalize({videos:[{...duet,uploader:member,author:'/profile/conflicting/',pornstars:[{...first,url:'/pornstar/person-17/'}]}]});
 assert.equal(conflict.author,undefined);
 assert.deepEqual(ids(conflict.pornstars),[17]);
 // Use the actual saved signals and library reader. A sparse detail/older backup
 // must retain the independent cast and publisher, even when the names match.
 const saved=JSON.parse(JSON.stringify({...ctx.signals(a.raw),url:a.page,site:a.site,siteId:a.siteId}));
 const [restored]=ctx.unpack([saved]);
 assert.equal(restored.author.url,a.author.url);
 assert.deepEqual(ids(restored.raw.pornstars),[17,18]);
 const [legacy]=site.normalize({videos:[video('demoA')]});
 const merged=ctx.mergeVideo({...legacy,at:2},{...restored,at:1});
 assert.equal(merged.author,merged.raw.author);
 assert.equal(merged.author.personId,'17');
 assert.deepEqual(ids(merged.pornstars),[17,18]);
 assert.equal(merged.raw.pornstars,merged.pornstars);
 const changed=ctx.preserveVideoPeople(c,restored,true);
 assert.equal(changed.author.personId,'18');
 assert.equal(calls.length,0);
}
async function main(){
 checkPublisher();
 const [a,b,c]=site.normalize({videos:[duet,video('badCast',blocked),video('legacy',['Old Name'])]});
 assert.deepEqual(ids(a.pornstars),[17,18]);
 assert.deepEqual(ids(a.raw.pornstars),[17,18]);
 assert.deepEqual(ids(b.pornstars),[]);
 assert.deepEqual(ids(c.pornstars),[]);
 const [mixed]=site.normalize({videos:[video('typed',[first,performer('17'),performer('19'),performer('1e2'),performer('9007199254740993')])]});
 assert.deepEqual(ids(mixed.pornstars),[17,19,'9007199254740993']);
 assert.equal(site.owner(a.raw),null);
 const [dir,detail,results]=await Promise.all([site.performerDirectory(1),site.lookup('demoA'),site.performerPage(follow,1)]);
 assert.equal(peak,1);
 assert.deepEqual(ids(dir.items),[17,18]);
 assert.ok(dir.hasMore);
 assert.deepEqual(ids(detail.pornstars),[17,18]);
 assert.equal(site.owner(detail.raw).personId,'17');
 assert.equal(results.items.length,1);
 assert.equal(results.items[0].siteId,'demoA');
 assert.ok(results.hasMore);
 assert.equal(calls[2].value,'person 17');
 assert.equal(calls[2].sort,'newest');
 assert.equal(calls[2].page,'1');
 const trace=[];
 await site.getHome({q:'person 17',sort:'newest',page:1},undefined,trace);
 assert.deepEqual(trace,['EP 发布者 2/5 · 出演标注 3/5']);
 await site.performerDirectory(1);
 await site.lookup('demoA');
 await site.performerPage(follow,1);
 assert.equal(calls.length,3);
 clock+=61000;
 await site.performerPage(follow,1);
 assert.equal(calls.length,4);
 const next=await site.performerPage(follow,2);
 assert.equal(next.items.length,0);
 assert.equal(next.hasMore,false);
 await assert.rejects(site.performerPage(follow,3),e=>e.retryAfter===13&&e.message.includes('503'));
 assert.equal(calls.length,6);
 await assert.rejects(site.performerPage({...follow,personId:''},1),/资料无效/);
 await assert.rejects(site.performerPage({...follow,site:'xv'},1),/资料无效/);
 enabled=false;
 await assert.rejects(site.performerPage(follow,1),/停用/);
 enabled=true;
 const signal=AbortSignal.abort();
 await assert.rejects(site.performerPage(follow,1,signal),{name:'AbortError'});
 assert.equal(calls.length,6);
 prefs.private=true;
 await site.lookup('demoA');
 await site.lookup('demoA');
 assert.equal(calls.length,8);
 prefs.private=false;
 await site.performerPage(follow,1);
 site.removed.add('demoA');
 assert.equal((await site.performerPage(follow,1)).items.length,0);
 await site.call('status',{value:'demoA'});
 await site.performerPage(follow,1);
 assert.equal(calls.length,11);
 console.log('PASS EP publisher, cast separation, save/restore, diagnostics, directory, cast IDs, duplicates, serial requests, expiry, cancellation, privacy, removals and 503');
}
main().catch(e=>{console.error(e);process.exitCode=1});
