// Exercise the five production adapters with a local-only, synthetic feed bridge.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const browser=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const modules=['sites/ph-credits','sites/ph-profiles','sites/ph','sites/eporner','sites/xv','sites/jable','sites/missav','sites','library','topic-metadata'];
const code=modules.map(name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8')).join('\n');
async function run(){
 const requests=[],api=window.pgoTopicMeta;
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
 const make=(site,id='demo123')=>{
  const page={ph:'https://www.pornhub.com/view_video.php?viewkey='+id,eporner:'https://www.eporner.com/video-'+id+'/',
   xv:'https://www.xvideos.com/video.'+id,jable:'https://jable.tv/videos/'+id+'/',missav:'https://missav.ws/cn/'+id}[site];
  return {...sites.get(site).route(page),raw:{title:'A sample'}};
 };
 let lag=0;
 platform.feed=async(params,signal)=>{
  const {site,kind,value:key,strictPage}=Object.fromEntries(params);
  requests.push({site,key,kind,strictPage,signal});
  if(lag)await wait(lag);
  if(key==='limit123')return {error:'HTTP 429',retryAfter:60};
  if(site==='ph')return {site,video:{url:make(site,key).page,tags:[{tag_name:'Travel'}],categories:[{category:'City'}]}};
  if(site==='eporner')return {site,id:key,url:make(site,key).page,embed:make(site,key).url,keywords:'Travel',cacheSeconds:key==='empty123'?0:60};
  if(site==='xv'){
   const canonical=make(site,key==='wrong123'?'other123':key).page;
   return {site,html:'<link rel="canonical" href="'+canonical+'"><meta name="keywords" content="Travel,City">'+
    '<div id="video-tags"><a href="/c/holiday">Holiday</a></div><nav><a href="/c/other">Unrelated</a></nav>'};
  }
  return {site,html:'<main><a href="/tags/travel/">Travel</a></main>'};
 };
 for(const id of sites.ids){
  sites.select(id);
  const site=sites.get(),row=make(id),before=requests.length;
  const tagged={...make(id,'tagged12'),raw:{tags:['Known']}};
  api.schedule(site,[row,row,tagged,{...row,siteId:'not-the-same'}]);
  assert(requests.length===before,id+' should return without waiting');
  await wait(1500);
  const checked=api.enrich(site,[row])[0];
  assert(requests.length===before+1&&requests.at(-1).kind==='detail',id+' dedup and sparse only');
  assert(!row.raw.tags&&checked.raw.tags?.includes('Travel'),id+' immutable enrichment');
  if(id==='xv')assert(checked.raw.categories?.join()==='Holiday'&&requests.at(-1).strictPage==='1','XV verified page scope');
  api.schedule(site,[row]);await wait(1300);
  assert(requests.length===before+1,id+' no duplicate read');
  prefs.private=true;
  assert(!api.enrich(site,[row])[0].raw.tags,id+' private cache isolation');
  api.schedule(site,[make(id,'other123')]);await wait(1300);
  assert(requests.length===before+1,id+' private network isolation');
  prefs.private=false;
 }
 for(const [id,key] of [['eporner','empty123'],['xv','wrong123']]){
  sites.select(id);
  const row=make(id,key);
  api.schedule(sites.get(),[row]);await wait(1500);
  assert(!api.enrich(sites.get(),[row])[0].raw.tags,id+' no-store or mismatched identity');
 }
 sites.select('ph');
 const site=sites.get(),row=make('ph','slow123'),ctrl=new AbortController();
 let before=requests.length;
 api.schedule(site,[row],ctrl.signal);ctrl.abort();await wait(1400);
 assert(requests.length===before,'navigation discards queued work');
 api.schedule(site,[row]);prefs.enabledSites=['xv'];await wait(1400);
 assert(requests.length===before,'disabled site skipped');
 delete prefs.enabledSites;
 lag=900;api.schedule(site,[row]);await wait(1350);sites.select('xv');await wait(1100);sites.select('ph');lag=0;
 assert(requests.length===before+1&&requests.at(-1).signal.aborted&&!api.enrich(site,[row])[0].raw.tags,'switched sites while loading');
 before=requests.length;
 api.schedule(site,Array.from({length:10},(_,i)=>make('ph','busy'+i)));await wait(7000);
 assert(requests.length===before+4,'bounded queue');
 before=requests.length;
 api.schedule(site,[make('ph','limit123'),make('ph','last123')]);await wait(3000);
 api.schedule(site,[make('ph','last123')]);await wait(1600);
 assert(requests.length===before+1,'retry-after pauses later requests');
 api.clear();
 assert(!api.enrich(site,[make('ph')])[0].raw.tags,'clear transient labels');
 return 'PASS five sites, tags, no-store, privacy, cancellation, dedup, limits';
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-meta-'));
try{
 const file=path.join(dir,'check.html');
 const script='const prefs={private:false},platform={};\n'+code+'\n;('+run+')().then(s=>document.body.textContent=s).catch(e=>document.body.textContent="FAIL "+e.message+" "+e.stack)';
 fs.writeFileSync(file,'<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'unsafe-inline\'"><body><script>'+script.replace(/<\/script/gi,'<\\/script')+'</script>');
 const html=execFileSync(browser,['--headless','--no-first-run','--disable-gpu','--disable-background-networking',
  '--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=50000','--dump-dom',pathToFileURL(file).href],
  {windowsHide:true,timeout:30000,encoding:'utf8',stdio:['ignore','pipe','ignore']});
 const result=html.match(/<body>(PASS|FAIL)[^<]*/)?.[0].slice(6);
 if(!result?.startsWith('PASS'))throw Error(result||'Browser did not complete the fixture');
 console.log(result);
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
