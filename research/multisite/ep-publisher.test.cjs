// node research/multisite/ep-publisher.test.cjs
// The WebView scripts run offline in a temporary browser with a synthetic bridge.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const browser=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const src=read('library')+'\n'+read('sites/eporner').split('const epMaintenance=')[0];

async function run(){
 const calls=[],site=createEpSite(),trace=[];
 let epoch=0,enabled=true,reply,blocked;
 const active=()=>{const n=epoch;return ()=>epoch===n};
 Object.assign(window,{prefs:{private:false,mode:'all'},sites:{ids:['eporner'],capture:active,allowed:()=>enabled,belongs:f=>f.site==='eporner'},
  platform:{feed:async p=>{const a=Object.fromEntries(p);calls.push(a);return reply(a)}}});
 const user={site:'eporner',profile:'profile/demo-studio',role:'author',personId:'53',value:'PRIVATE ALIAS'};
 const channel={...user,role:'channel',profile:'channel/demo-studio'};
 const card=(id,f=user)=>'<div class="mb" data-video-id="'+id+'"><a href="/video-'+id+'/demo/" title="Test '+id+'"><img src="https://thumb.example.invalid/no-network"></a>'+
  '<a href="/video-'+id+'/demo/">Test</a><span class="mbtim">3:21</span><time datetime="2025-01-02"></time>'+
  (f?'<a class="uploader" data-publisher-id="'+f.personId+'" href="/'+f.profile+'/">Studio</a>':'')+'</div>';
 const next='<a href="/profile/wrong/2/" rel="next">2</a><a href="/profile/demo-studio/videos/2/" rel="next">2</a>';
 const body=(f,html)=>'<link rel="canonical" href="https://www.eporner.com/'+f.profile+'/"><section id="uploads">'+html+'</section>';
 const response=(a,html)=>({site:'eporner',profile:a.value,page:Number(a.page),path:a.path,html});
 const video=(id,f=user)=>({id,url:'https://www.eporner.com/video-'+id+'/demo/',uploader:f?{name:'Public name',id:f.personId,url:'/'+f.profile+'/'}:undefined});
 const search=a=>({site:'eporner',page:Number(a.page),total_pages:2,videos:[video('m01'),video('m01'),video('m02',null),video('n01',channel),video('n02',{...user,profile:'profile/another',personId:'61'})]});
 const expect=(ok,label)=>{if(!ok)throw Error(label)};
 const reject=async (promise,re)=>{try{await promise}catch(e){if(re.test(e.message))return;throw e}throw Error('missing rejection '+re)};
 const page=(f=user,n=1,opts)=>site.publisherPage(f,n,undefined,trace,opts);
 const ids=res=>res.items.map(x=>x.siteId).join();
 const invalid=[card('noowner',null),card('other',channel),card('changed',{...user,personId:'54'}),
  card('badlink').replace('href="/profile/','href="https://invalid.example/profile/'),
  card('cast').replace('/profile/','/pornstar/'),card('wrong').replace('id="wrong"','id="different"'),
  '<aside>'+card('sidebar')+'</aside><div class="recommendations">'+card('ad')+'</div>'].join('');
 reply=a=>response(a,body(user,invalid+card('ok01')+card('ok01')+next)+card('outside'));
 const first=await page();
 expect(first.source==='profile'&&ids(first)==='ok01'&&first.hasMore,'profile identity and section');
 expect(first.items[0].raw.publish_date==='2025-01-02'&&first.items[0].duration==='3:21'&&!first.items[0].thumb,'safe metadata');
 expect(matchesSiteFollow(site.owner(first.items[0].raw),user),'caller can verify ownership');
 reply=a=>response(a,body(user,card('ok02')+'<a href="/profile/demo-studio/videos/3/?token=secret" rel="next">next</a>'));
 const second=await page(user,2);
 expect(ids(second)==='ok02'&&!second.hasMore&&calls.at(-1).path==='videos/2/','actual next link only');
 await reject(page(user,3),/分页已失效/);
 reply=a=>response(a,body(channel,card('cn01',channel)));
 expect(ids(await page(channel))==='cn01','channel ownership');
 const tabStart=calls.length;
 reply=a=>response(a,body(user,a.path==='videos/'?card('tab01'):
  '<nav><a href="https://invalid.example/profile/demo-studio/uploads/">Unsafe</a><a href="/profile/demo-studio/videos/">Videos</a></nav>'));
 expect(ids(await page())==='tab01'&&calls.length===tabStart+2&&calls.at(-1).path==='videos/','follow verified uploads tab only');
 for(const [html,re] of [[body(channel,card('wrong')),/账号/],[body(user,'<form id="challenge-form"></form>'+card('gate')),/访问状态/]]){
  const before=calls.length;reply=a=>response(a,html);
  await reject(page(),re);expect(calls.length===before+1,'no follow-up on denial');
 }
 const before=calls.length;
 reply=()=>({site:'eporner',error:'EP HTTP 503',retryAfter:42});
 try{await page();throw Error('missing limit')}catch(e){expect(e.retryAfter===42&&calls.length===before+1,'rate limit')}
 reply=a=>a.kind==='publisher'?response(a,body(user,invalid)):search(a);
 const fallback=await page();
 expect(fallback.source==='search'&&ids(fallback)==='m01'&&fallback.hasMore,'strict fallback');
 expect((await page(user,2)).source==='search'&&calls.at(-1).kind==='list','fallback continuation stays on search');
 const count=calls.length;
 expect(ids(await page(channel,1,{listingOnly:true}))==='n01'&&calls.length===count+1&&calls.at(-1).kind==='list','updates use list only');
 expect(calls.at(-1).value==='demo studio','public slug');
 site.removed.add('m01');
 expect(!ids(await page(user,1,{listingOnly:true})),'removed publisher works excluded');
 site.removed.clear();
 const dir=await site.publisherDirectory('all',1,undefined,trace);
 expect(dir.source==='credits'&&dir.items.length===3&&dir.hasMore,'credits directory de-duplicates video and publisher');
 const found=await site.publisherDirectory('author',2,undefined,trace,'demo-studio');
 expect(found.source==='search'&&found.items.length===1&&!found.hasMore&&found.items[0].personId==='53','role and term');
 expect(!JSON.stringify(calls).includes(user.value)&&!JSON.stringify(trace).includes('demo')&&!JSON.stringify(trace).includes(user.value),'redaction');
 const start=calls.length;
 await reject(page({...user,role:'performer'}),/无效/);
 await reject(page({...user,site:'xv'}),/无效/);
 await reject(page(user,1000),/无效/);
 await reject(site.publisherDirectory('performer'),/无效/);
 await reject(site.publisherDirectory('all',1,undefined,trace,'https://example.invalid/'),/无效/);
 await reject(site.publisherDirectory('all',1,AbortSignal.abort()),/取消/);
 prefs.private=true;await reject(page(),/取消/);prefs.private=false;
 enabled=false;await reject(page(),/停用/);enabled=true;
 expect(start===calls.length,'invalid calls stay local');
 reply=a=>new Promise(resolve=>{blocked=()=>resolve(response(a,body(user,card('late'))))});
 const delayed=page(),queued=site.publisherDirectory('all');
 while(!blocked)await Promise.resolve();
 epoch++;blocked();
 await reject(delayed,/取消/);await reject(queued,/取消/);
 expect(calls.length===start+1,'late and queued results are cancelled after switching');
 document.body.textContent='PASS EP publisher profile, linked pages, signed works, directory, private alias, challenge, limits and cancellation';
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-ep-publisher-'));
try{
 const file=path.join(dir,'check.html');
 fs.writeFileSync(file,'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'"><body><script>'+src+'\n('+run+')().catch(e=>{document.body.textContent="FAIL "+e.message+" "+e.stack})</script>');
 const html=execFileSync(browser,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:25000,windowsHide:true,stdio:['ignore','pipe','ignore']});
 const result=html.match(/<body>([^<]+)<\/body>/)?.[1]||'DOM checks did not finish';
 assert.match(result,/^PASS /);console.log(result);
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
