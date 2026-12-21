// node research/multisite/s11-xv.test.cjs. Synthetic HTML, no remote requests or browser data.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const source=['library','sites/xv'].map(name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8')).join('\n');
const browser=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-xv-s11-'));
async function run(){
 const {site,calls,prefs,reply,select}=window.app;
 const expect=(ok,name)=>{if(!ok)throw Error(name)};
 async function rejects(fn,test){
  try{await fn()}catch(e){if(test.test(e.message))return;throw e}
  throw Error('Missing rejection '+test);
 }
 const author={site:'xv',role:'author',profile:'profiles/creator',value:'Private alias',personId:'45'};
 const channel={site:'xv',role:'channel',profile:'studio-name',value:'Private studio'};
 const actor={site:'xv',role:'performer',profile:'models/cast',value:'Private actor'};
 const link=(profile,id)=>'<a href="/'+profile+'"'+(id?' data-user-id="'+id+'"':'')+'><span class="name">Public Label</span></a>';
 const card=(key,byline='',channel=false)=>'<div class="thumb-block" '+(channel?'data-is-channel="1"':'')+'><a href="/video.'+key+'/slug">Demo</a><p class="metadata">'+byline+'</p></div>';
 const cast='<span class="cast">'+link(actor.profile)+'</span>';
 const pub=link(author.profile,'45');
 const works=card('good1',pub+cast)+card('good1',pub)+card('anonymous')+card('bad1',link('profiles/other'))+
  card('bad2',link(author.profile,'67'))+card('bad3',pub+link('profiles/other'))+card('wrongrole',link('channels/creator'))+
  '<div class="recommendations">'+card('notpublished',pub)+'</div>';
 const pagination='<div class="pagination"><a href="/profiles/other/videos/1" rel="next">2</a><a href="/profiles/creator/videos/1" rel="next">2</a></div>';
 const profile=(f,items,more='')=>'<link rel="canonical" href="https://www.xvideos.com/'+f.profile+'"><main><div class="profile-videos">'+items+'</div>'+more+
  '</main><aside>'+card('sidebar',pub)+'</aside><div class="related">'+card('sibling',pub)+'</div>';
 const trace=[],ids=res=>res.items.map(row=>row.siteId).join(',');
 reply(a=>a.page==='1'?profile(author,works,pagination):profile(author,card('good2',pub)));
 const first=await site.publisherPage(author,1,null,trace);
 expect(first.source==='profile'&&ids(first)==='good1'&&first.hasMore,'strict profile attribution');
 expect(site.matchesPublisher(first.items[0],author)&&site.matchesPerformer(first.items[0],actor),'publisher and cast separated');
 expect(!site.matchesPublisher(first.items[0],actor),'performer cannot become owner');
 expect(!site.matchesPerformer({...first.items[0],uid:'xv:other'},actor),'conflicting identities');
 expect(calls.length===1&&calls[0].value===author.profile&&calls[0].strictPage==='1','first route');
 const second=await site.publisherPage(author,2,null,trace);
 expect(calls.at(-1).suffix==='/videos/1'&&!second.hasMore&&ids(second)==='good2','next route from observed pagination');
 await rejects(()=>site.publisherPage(author,3),/分页/);
 const tabs=['https://outside.invalid/profiles/creator/videos','/profiles/other/uploads','/profiles/creator/videos?private',
  '/profiles/creator/videos/1','/profiles/creator/uploads/','/profiles/creator/videos'].map(h=>'<a href="'+h+'">Works</a>').join('');
 const start=calls.length;
 reply(a=>a.suffix?profile(author,card('fromtab',pub),pagination):profile(author,'',tabs));
 expect(ids(await site.publisherPage(author,1))==='fromtab'&&calls.length===start+2&&calls.at(-1).suffix==='/uploads/','one verified works tab');
 reply(a=>a.kind==='search'?card('fromsearch',pub):profile(author,'',tabs));
 expect(ids(await site.publisherPage(author,1))==='fromsearch'&&calls.length===start+5,'empty tab cannot trigger another tab');
 reply(a=>a.kind==='search'?card('trusted',pub):tabs+'<div class="profile-videos">'+card('unverified',pub)+'</div>');
 expect(ids(await site.publisherPage(author,1))==='trusted'&&calls.length===start+7,'missing canonical cannot supply tab or videos');
 reply(()=>profile(channel,card('film1',link(channel.profile),true)+card('film2',pub)));
 expect(ids(await site.publisherPage(channel,1))==='film1','single-segment channel role');
 reply(()=>profile(actor,card('scene1',pub+cast)+card('scene2',pub+link(actor.profile))));
 expect(ids(await site.publisherPage(actor,1))==='scene1','explicit cast only');
 const count=calls.length;
 reply(()=>profile({...author,profile:'profiles/same-name'},works));
 await rejects(()=>site.publisherPage(author,1),/身份不一致/);
 reply(()=>'<div class="profile-header" data-user-id="100"></div>'+profile(author,works));
 await rejects(()=>site.publisherPage(author,1),/编号不一致/);
 reply(()=>'<div id="challenge-form"></div>'+profile(author,works));
 await rejects(()=>site.publisherPage(author,1),/验证/);
 reply(()=>'<meta http-equiv="refresh" content="0;url=/other">'+profile(author,works));
 await rejects(()=>site.publisherPage(author,1),/验证/);
 expect(calls.length===count+4,'conflict and verification stop retrieval');
 reply(a=>a.kind==='publisher'?'<main>No published list</main>':works);
 const alt=await site.publisherPage(author,1,null,trace);
 expect(alt.source==='search'&&ids(alt)==='good1'&&calls.at(-1).kind==='search'&&calls.at(-1).value==='creator','slug fallback');
 const before=calls.length;
 const grouped=await site.publisherPage(author,1,null,trace,{listingOnly:true});
 expect(ids(grouped)==='good1'&&calls.length===before+1&&calls.at(-1).kind==='search','aggregate only searches');
 reply(()=>card('credit1',pub+cast)+card('credit2',pub)+card('credit3',link(channel.profile),true)+'<aside>'+card('credit4',link('profiles/other'))+'</aside>');
 const directory=await site.publisherDirectory('all',1,null,trace);
 expect(directory.source==='listing'&&directory.items.map(x=>x.profile).join()==='profiles/creator,models/cast,studio-name','dedup and role separation');
 const searched=await site.publisherDirectory('channel',1,null,trace,'Studio Name');
 expect(searched.source==='search'&&searched.items.length===1&&searched.items[0].profile===channel.profile,'channel search');
 expect((await site.publisherDirectory('performer',1)).items[0].profile===actor.profile,'cast directory');
 expect(!JSON.stringify(calls).includes('Private')&&!JSON.stringify(trace).includes('creator'),'query privacy');
 const last=calls.length;
 await rejects(()=>site.publisherPage({...author,profile:'profiles/../escape'},1),/身份无效/);
 await rejects(()=>site.publisherDirectory('all',1000),/页码/);
 prefs.private=true;
 await rejects(()=>site.publisherDirectory('author',1),/已取消/);
 prefs.private=false;
 const ctrl=new AbortController();ctrl.abort();
 await rejects(()=>site.publisherPage(channel,1,ctrl.signal),/已取消/);
 expect(calls.length===last,'no private, invalid, or cancelled requests');
 reply(()=>{select('ph');return profile(author,works)});
 await rejects(()=>site.publisherPage(author,1),/已取消/);
 document.body.textContent='PASS XV public profile, cast, channel, paging, directory, strict attribution, fallback, privacy and cancellation';
}
try{
 const file=path.join(dir,'index.html');
 const stub='let current="xv",respond;const prefs={private:false},calls=[],sites={get:()=>({id:current}),allowed:()=>true,capture:()=>()=>current==="xv"},platform={feed:async params=>{const a=Object.fromEntries(params);calls.push(a);return {site:"xv",html:respond(a)}}};window.app={site:createXvSite(),calls,prefs,reply:fn=>respond=fn,select:id=>current=id};';
 fs.writeFileSync(file,'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'"><body><script>'+source+'\n'+stub+'\n('+run+')().catch(e=>document.body.textContent="FAIL "+e.message)</script>');
 const html=execFileSync(browser,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:25000,windowsHide:true,stdio:['ignore','pipe','ignore']});
 const result=html.match(/<body>([^<]+)<\/body>/)?.[1];
 console.log(result||'DOM checks did not finish');
 if(!result?.startsWith('PASS'))process.exitCode=1;
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
