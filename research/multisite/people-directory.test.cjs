// Offline Android sheet; all requests finish against synthetic bridge fixtures.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const source=process.argv.includes('--release')?fs.readFileSync('build/generated/pgo/index.html','utf8'):
 execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; . ./bundle.ps1; Get-PGoPage Android'],{encoding:'utf8',maxBuffer:3000000});
function mockPlatform(){
 window.directoryCalls=[];
 return {mobile:true,name:'offline',relay:()=>false,heartbeat(){},read:async()=>({revision:'0',data:{prefs:{
  enabledSites:['ph','xv','eporner'],activeSite:'xv',mode:'all',infinite:false,epChecked:Date.now()
 }}}),save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),playback:async()=>({}),
 downloads:{request:async()=>({files:[],engine:true,pending:[]})},feed:async (params,signal)=>{
  const a=Object.fromEntries(params);directoryCalls.push(a);
  if(a.kind==='removed')return {removed:[],has_more:false};
  if(a.kind==='categories')return {categories:[]};
  if(a.kind==='performers')return {page:1,total_pages:1,pornstars:[{name:'Cast A',url:'/pornstar/cast-a/',id:334}]};
  if(window.deferOnce){
   window.deferOnce=false;
   await new Promise(resolve=>{window.directoryPending={resolve,signal}});
  }
  if(window.failOnce){window.failOnce=false;throw Error('offline')}
  const page=+a.page;
  const rows=a.value==='Ghost'||a.value==='Late'?[[a.value,a.value]]:
   !window.lookup?[]:page===2?[['orchid-one','Orchid'],['orchid-two','Orchid']]:
    [['orchid-one','Orchid'],['orchid-one','Orchid'],['orchid-group','Orchid Group',true]];
  if(!rows.length)rows.push([null,'Anonymous']);
  if(a.site==='xv'){
   const html=rows.map(([slug,label,channel],i)=>{
    const path=slug?(channel?'/channels/':'/profiles/')+slug:'';
    const link=path?'<a href="'+path+'"><span class="name">'+label+'</span></a>':'';
    const id='demo'+page+i;
    const cast=slug&&a.kind==='home'?'<span class="cast"><a href="/models/demo-cast">Demo Cast</a></span>':'';
    return '<div class="frame-block thumb-block" data-eid="'+id+'"><div class="thumb"><a href="/video.'+id+'/demo">Poster</a></div>'+
     '<p class="metadata"><span class="bg"><span>'+link+'</span></span></p>'+cast+'</div>';
   }).join('');
   return {site:'xv',html:html+'<div class="pagination"><a href="?p=2">2</a></div>'};
  }
  if(a.site==='eporner'){
   return {site:'eporner',page,total_pages:2,videos:rows.map(([slug,label,channel],i)=>{
    const id='demo'+page+i;
    return {id,title:'Offline fixture',url:'https://www.eporner.com/video-'+id+'/demo/',
     uploader:slug?{url:(channel?'/channel/':'/profile/')+slug+'/',name:label}:null};
   })};
  }
  return {videos:[]};
 }};
}
async function checks(){
 const wait=()=>new Promise(resolve=>setTimeout(resolve,40));
 const assert=(ok,name)=>{if(!ok)throw Error(sites.get().id+' '+name+' '+($('#siteFollowSheet .siteTip')?.textContent||'')+' '+JSON.stringify(directoryCalls.at(-1)))};
 const click=sel=>{const b=$(sel);assert(b&&!b.disabled&&!b.hidden,'missing '+sel);b.click()};
 const query=v=>{const input=$('.sitePeopleQuery');input.value=v;input.dispatchEvent(new Event('input'))};
 const names=()=>Array.from(document.querySelectorAll('.siteDirectory .sitePersonName strong'),b=>b.textContent);
 const role=key=>click('.sitePeopleRoles [data-role="'+key+'"]');
 const lookup=async()=>{click('.sitePeopleLoad');await wait()};
 const open=()=>click('#categoryTabs button:nth-child(3)');
 await wait();
 for(const site of ['xv','eporner']){
  window.lookup=false;
  if(sites.get().id!==site)portal.switchSite(site);
  await wait();click('#browse');await wait();
  const before=directoryCalls.length;open();await wait();
  assert(!names().length,'directory initially empty');
  query('https://example.invalid/?secret');assert($('.sitePeopleLoad').hidden,'no URL query');
  role('author');query('Orchid');
  assert(before===directoryCalls.length,'no background search');
  window.lookup=true;
  await lookup();
  assert(directoryCalls.at(-1).value==='Orchid'&&names().join()==='Orchid','first page and dedupe '+names());
  assert($('.siteTip').textContent.includes('非完整目录'),'describe coverage');
  assert($('#siteFollowSheet').scrollWidth<=$('#siteFollowSheet').clientWidth+1,'fits');
  window.failOnce=true;await lookup();
  assert(names().length===1&&$('.sitePeopleLoad').textContent.includes('重试'),'keep results on error');
  await lookup();
  assert(names().length===2&&directoryCalls.at(-1).page==='2'&&$('.sitePeopleLoad').hidden,'namesakes, retry end');
  click('.siteDirectory .siteToggle');await wait();
  assert(following.length===1&&following[0].profile.endsWith('/orchid-one'),'follow by profile');
  click('.siteDirectory .sitePersonName');await wait();
  assert(window.pgoSiteFollows.active(),'profile opens');
  window.mobileBack();await wait();
  assert($('.sitePeopleQuery').value==='Orchid'&&names().length===2&&$('.sitePeopleLoad').hidden,'restore search, page and role');
  role('channel');await lookup();
  assert(names().join()==='Orchid Group','channel only');
  role('all');query('');await lookup();
  assert(names().filter(s=>s==='Orchid').length===2,'merge local and remote profiles');
  if(site==='xv'){
   role('performer');assert(names().join()==='Demo Cast','explicit performer identity');role('all');
  }
  query('Ghost');window.deferOnce=true;
  click('.sitePeopleLoad');await wait();const p=window.directoryPending;
  assert(p&&$('.sitePeopleLoad').disabled,'busy');
  query('');assert(p.signal.aborted,'editing aborts request');p.resolve();await wait();
  assert(!names().includes('Ghost'),'ignore late results');
  if(site==='eporner'){
   role('performer');assert($('.sitePeopleLoad').hidden,'cast directory separate');
   query('@cast_a');
   click('.sitePeopleActions button:not([hidden])');await wait();
   assert($('#siteFollowSheet input').value==='@cast_a','performer filter transferred to catalog');
   assert(names().join()==='Cast A','performer directory still usable');
   const castSearch=$('#siteFollowSheet input');
   castSearch.value='334';castSearch.dispatchEvent(new Event('input'));
   click('.siteDirectory .sitePersonName');await wait();window.mobileBack();await wait();
   assert($('#siteFollowSheet input').value==='334'&&directoryCalls.filter(c=>c.kind==='performers').length===1,'restore performer list without reloading');
   click('#siteFollowSheet .siteSubAction');await wait();role('all');
  }
  query('Late');window.deferOnce=true;click('.sitePeopleLoad');await wait();
  const late=window.directoryPending;
  prefs.private=true;window.pgoSiteFollows.sync();
  assert(late.signal.aborted&&!$('#siteFollowSheet'),'privacy aborts');
  late.resolve();await wait();
  assert(!$('#siteFollowSheet'),'late completion remains hidden');
  prefs.private=false;
 }
 for(const site of ['xv','eporner','ph']){
  if(site!==sites.get().id)portal.switchSite(site);
  await wait();
  const profiles=site==='ph'?['model','pornstar','channels']:site==='xv'?['profiles','models','channels']:['profile','pornstar','channel'];
  const identities=['作者','出演者','频道'].map((label,i)=>{
   const base={site,profile:profiles[i]+'/studio-'+i,value:'名前 '+i,personId:String(12000+i),label,author:true};
   return site==='ph'?base:normalizeSiteFollow(base);
  });
  following.splice(0,following.length,...identities);
  click('#dock button:nth-child(3)');await wait();
  const cards=()=>Array.from(document.querySelectorAll('#shelf .followCard .followName'),el=>el.textContent).join();
  const pill=i=>document.querySelectorAll('#shelf .followRolePill')[i];
  const bar=$('#shelf .followRoleRow');bar.scrollLeft=bar.scrollWidth;
  const left=bar.scrollLeft;
  pill(3).click();
  assert(cards()==='名前 2','only channels');
  assert(bar===$('#shelf .followRoleRow')&&bar.scrollLeft===left,'role row retains scroll');
  pill(2).click();assert(cards()==='名前 1'&&pill(2).getAttribute('aria-pressed')==='true','only performers');
  pill(1).click();assert(cards()==='名前 0','only authors');
  pill(0).click();assert(cards()==='名前 0,名前 1,名前 2','all role reset');
  click('#followSearchBtn');await wait();
  const field=$('#followFilterInput');
  const send=value=>{field.focus();field.value=value;field.setSelectionRange(1,1);field.dispatchEvent(new Event('input'))};
  send('名前');await wait();
  assert(field===$('#followFilterInput')&&document.activeElement===field&&field.selectionStart===1,'typing preserves input, IME and cursor');
  send('@ＳＴＵＤＩＯ_２');
  assert(cards()==='名前 2','visible profile slug is searchable');
  pill(2).click();assert(!cards()&&$('.followNoMatch'),'search plus role');
  send('１２００１');assert(cards()==='名前 1','id search');
  window.siteUI.refreshFollows();
  assert(field===$('#followFilterInput')&&document.activeElement===field&&cards()==='名前 1','background refresh keeps search');
  click('.followSearchClear');assert(!$('#followFilterInput')&&cards()==='名前 1','clear text keeps role');
  pill(0).click();assert(cards()==='名前 0,名前 1,名前 2','all roles after reset');
 }
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-directory-'));
try{
 const html=source.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
  .replace('const platform=(()=>{',()=> 'const platform=('+mockPlatform+')();const unusedPlatform=(()=>{return platform;')
  .replace('<script>',()=>'<script>window.onerror=(s,f,n)=>parent.postMessage("FAIL "+s+" line "+n,"*");window.onunhandledrejection=e=>parent.postMessage("FAIL "+e.reason.stack,"*")</script><script>')
  .replace('</script></html>',()=>'</script><script>('+checks+')().then(()=>parent.postMessage("PASS "+innerWidth,"*"),e=>parent.postMessage("FAIL "+e.stack,"*"))</script></html>');
 for(const width of [320,390]){
  const file=path.join(dir,'test.html');
  fs.writeFileSync(path.join(dir,'child.html'),width===320?html.replace('</style>','body{font-size:20px!important}</style>'):html);
  fs.writeFileSync(file,'<body><iframe width="'+width+'" height="800" src="child.html"></iframe><script>onmessage=e=>{if(!document.body.textContent.startsWith("FAIL"))document.body.textContent=e.data}</script></body>');
  const out=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=7000','--dump-dom',pathToFileURL(file).href],{timeout:18000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
  const msg=out.match(/<body>([^<]+)/)?.[1];
  console.log('directory',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
