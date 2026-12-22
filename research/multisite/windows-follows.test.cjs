// Desktop bundle in an isolated browser profile, synthetic feed and storage only.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{execFileSync}=require('node:child_process');
const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const cmd=process.argv.includes('--release')?
 '$assembly=[Reflection.Assembly]::LoadFile((Resolve-Path dist/PGo.exe).Path); $reader=[IO.StreamReader]::new($assembly.GetManifestResourceStream("page")); $reader.ReadToEnd()':
 '. ./bundle.ps1; Get-PGoPage Windows';
const source=execFileSync('pwsh',['-NoProfile','-Command','[Console]::OutputEncoding=[Text.Encoding]::UTF8; '+cmd],{encoding:'utf8',maxBuffer:4000000});
function mock(){
 window.calls=[];
 return {mobile:false,name:'Windows mock',relay:()=>false,heartbeat(){},read:async()=>({revision:'0',data:{prefs:{
  enabledSites:['ph','xv','eporner'],activeSite:location.search.slice(1)||'xv',mode:'all',infinite:false,epChecked:Date.now()
 }}}),save:async()=>({revision:'1'}),cover:async()=>({ok:false,headers:{get:()=>''}}),
 downloads:{request:async()=>({files:[],engine:true,pending:[]})},feed:async p=>{
  const a=Object.fromEntries(p);calls.push(a);
  if(a.kind==='removed')return {removed:[],has_more:false};
  if(a.kind==='categories')return {categories:[]};
  if(a.kind==='performers')return {page:1,total_pages:1,pornstars:[{name:'Cast',url:'/pornstar/cast/',id:334}]};
  const page=Number(a.page),work=a.kind==='publisher',key=work?'work'+page:'demo'+page;
  if(window.creditSearch&&a.value==='demo'&&a.kind===(a.site==='xv'?'search':'list'))return window.creditSearch(page);
  if(a.site==='xv'){
   const row='<div class="thumb-block"><a href="/video.'+key+'/slug">Demo</a><p class="metadata"><a href="/profiles/demo"><span class="name">Studio</span></a></p></div>';
   const next=page===1?'<div class="pagination"><a href="/profiles/demo/videos/1" rel="next">Next</a></div>':'';
   return {site:a.site,html:work?'<link rel="canonical" href="https://www.xvideos.com/profiles/demo"><main><div class="profile-videos">'+row+'</div>'+next+'</main>':row};
  }
  if(a.site==='eporner'){
   const row='<div class="mb" data-video-id="'+key+'"><a href="/video-'+key+'/demo/">Demo</a><a class="uploader" href="/profile/demo/">Studio</a></div>';
   const next=page===1?'<a href="/profile/demo/videos/2/" rel="next">2</a>':'';
   if(work)return {site:a.site,profile:a.value,page,path:a.path,html:'<link rel="canonical" href="https://www.eporner.com/profile/demo/"><section id="uploads">'+row+next+'</section>'};
   return {site:a.site,page,total_pages:1,videos:[{id:key,title:'Demo',url:'https://www.eporner.com/video-'+key+'/demo/',uploader:{name:'Studio',url:'/profile/demo/'}}]};
  }
  return {videos:[{video_id:'ph001',title:'Demo',author:'PH Studio'}]};
 }};
}
async function checks(){
 const wait=(ms=55)=>new Promise(resolve=>setTimeout(resolve,ms));
 const ok=(v,label)=>{if(!v)throw Error(sites.get().id+' '+label+' · '+section+' · '+note.textContent)};
 const shown=sel=>!!$(sel)?.getClientRects().length;
 const ranked=site=>sites.get().id===site&&section==='forYou'&&personalized&&homeCache?.batch&&
  !!$('#forYou.on')&&!$('#discover.on');
 const click=sel=>{ok(shown(sel)&&!$(sel).disabled,sel+' not available');$(sel).click()};
 const type=(sel,word)=>{const field=$(sel);field.focus();field.value=word;field.dispatchEvent(new Event('input'));return field};
 const byline='#grid .siteByline',people='#siteFollowSheet .siteDirectory .sitePersonName';
 const shelf='#deskFollows',field='.deskFollowFilters input',update='.deskFollowUpdates button';
 async function checkCredits(site){
  const lookup='.siteFindPublished',pages=[],lastPage=site==='xv'?12:3;
  const ids=()=>[...grid.children].map(t=>t._pgoItem.siteId);
  const label=()=>$(lookup).textContent;
  const until=async(test,message)=>{
   for(let n=0;n<200&&!test();n++)await wait();
   ok(test(),message+' · '+pages.join(',')+' · '+label());
  };
  let repeat=false,fail=false;
  window.creditSearch=page=>{
   pages.push(page);
   if(fail&&page===2)return {error:'HTTP 503'};
   const rows=repeat?[['loop001','demo'],['loop002','demo']]:
    page===1?[['proof01','demo'],['wrong01','other']]:
    page<lastPage?[['wrong'+page,'other']]:[['proof01','demo'],['proof03','demo'],['work2','demo']];
   const last=repeat?5:lastPage;
   if(site==='xv'){
    const cards=rows.map(([id,slug])=>'<div class="thumb-block"><a href="/video.'+id+'/clip">Demo</a><p class="metadata"><a href="/profiles/'+slug+'"><span class="name">Studio</span></a></p></div>');
    const next=page<last?'<a href="/?k=demo&p='+page+'" rel="next">Next</a>':'<a href="/?k=demo">1</a>';
    return {site,html:cards.join('')+'<div class="pagination">'+next+'</div>'};
   }
   return {site,page,total_pages:last,videos:rows.map(([id,slug])=>({id,title:'Demo',url:'https://www.eporner.com/video-'+id+'/demo/',uploader:{name:'Studio',url:'/profile/'+slug+'/'}}))};
  };
  const firstTile=grid.firstElementChild;
  click(lookup);
  await until(()=>label().includes('重新'),'automatic credit search reaches last page');
  const listed=ids();
  ok(pages.length===lastPage&&pages.every((p,i)=>p===i+1)&&listed.includes('proof01')&&listed.includes('proof03')&&listed.includes('work2'),'continue through pages without matching credits');
  ok(grid.firstElementChild===firstTile&&note.textContent.includes('已核对 '+lastPage+' 页')&&note.textContent.includes('新增 2 部'),'keep loaded covers and count new matches only');
  ok(!listed.some(id=>id.startsWith('wrong'))&&new Set(listed).size===listed.length,'exclude namesake and deduplicate pages');
  pages.length=0;repeat=fail=true;
  click(lookup);await wait();
  ok(label().includes('暂停')&&pages.join(',')==='1','pause offered between credit pages');
  click(lookup);await wait(1200);
  ok(label().includes('继续')&&pages.join(',')==='1'&&ids().includes('loop001'),'pause keeps results and cancels scheduled request');
  click(lookup);
  await until(()=>label().includes('重试'),'failed credit page offers retry');
  ok(pages.join(',')==='1,2'&&ids().includes('loop001'),'resume at next page, retain earlier matches on failure');
  fail=false;click(lookup);
  await until(()=>pages.length>=3&&!label().includes('暂停'),'repeated results stop automatic paging');
  await wait(1200);
  ok(pages.join(',')==='1,2,2'&&ids().filter(id=>id==='loop001').length===1,'retry only failed page and stop on repeat');
  delete window.creditSearch;
 }
 await wait();
 const boot=location.search.slice(1)||'xv';
 ok(ranked(boot)&&shown('#grid .reason')&&calls.length<=3&&calls.every(c=>c.site===boot),'cold start recommendations '+boot);
 if(boot==='eporner'){
  click('#discover');await wait();
  ok(!personalized&&$('#discover.on')&&shown('#grid .tile'),'ordinary EP home');
  portal.switchSite('xv');await wait();
  ok(ranked('xv')&&shown('#grid .tile'),'switch opens XV rankings');
  portal.switchSite('eporner');await wait();
  ok(ranked('eporner')&&shown('#grid .tile'),'ordinary EP home does not override ranked switch');
  click('#privacy');await wait();
  const before=calls.length;
  portal.switchSite('xv');await wait();
  ok(prefs.private&&!personalized&&!homeCache.batch&&$('#forYou').disabled&&calls.length===before+1&&calls.at(-1).kind==='home','private switch uses ordinary feed only');
  return;
 }
 ok($('#deskSource .deskSourceMark').textContent==='XV'&&$('#officialSite').href===sites.get('xv').base,'restored site');
 click('#fold');click('#deskSource');
 ok(shown('#deskSourceMenu [data-site=xv]')&&$('#deskSource').scrollWidth<=$('#deskSource').clientWidth+1,'folded logo');
 click('#deskSourceManage');await wait();
 ok(shown('.deskSourceRow[data-site=eporner]')&&$('.deskSourceRows').children.length===3,'source preferences');
 click('.deskSourceRow[data-site=eporner] input');
 ok(!sites.allowed('eporner')&&!$('#deskSourceMenu [data-site=eporner]'),'disabled site not offered');
 click('.deskSourceRow[data-site=eporner] input');click('#closePrefs');click('#fold');await wait();
 ok(sites.allowed('eporner')&&$('#deskSourceMenu [data-site=eporner]'),'enabled site available');
 ok(document.documentElement.scrollWidth<=innerWidth+2&&$('#deskSource').getBoundingClientRect().right<=$('#fold').getBoundingClientRect().left+1,'logo fit '+innerWidth);
 click('#forYou');await wait();
 ok(personalized&&section==='forYou','local recommendations');
 click('#discover');await wait();
 ok(!personalized&&section==='discover','back to ordinary home');
 for(const site of ['xv','eporner']){
  if(site!==sites.get().id){portal.switchSite(site);await wait();ok(ranked(site),'ranked switch')}
  ok(!following.length,'follows isolated');
  const current=grid.firstElementChild._pgoItem;
  clear('embed');startPlayback(current);$('#details').hidden=false;
  window.pgoSiteFollows.renderCreators(current);await wait();
  ok(shown('#deskSiteCreatorRow .sitePersonName')&&!shown('.authorLine'),'desktop publisher renderer');
  stopPlayback();await wait();
  click(byline);click('#siteFollowSheet .siteToggle');click('#siteFollowSheet .siteClose');await wait();
  ok(following.length===1&&following[0].site===site,'follow via byline');
  click('#following');await wait();
  ok(shown(shelf)&&!shown('#feed')&&shown('.deskFollowCards .sitePersonName')&&!shown('#deskTopFeedBtn'),'follow shelf');
  click('#settings');await wait();ok(!shown(shelf),'settings cover shelf');
  click('#following');await wait();ok(shown(shelf)&&!shown('#preferences'),'return from settings');
  const input=type(field,'@demo');
  click('.deskFollowFilters [data-role="author"]');
  ok(shown('.deskFollowCards .sitePersonName'),'role and keyword');
  type(field,'missing');ok(!shown('.deskFollowCards .sitePersonName'),'zero results');
  type(field,'Studio');window.siteUI.refreshFollows();
  ok(document.activeElement===input&&shown('.deskFollowCards .sitePersonName'),'refresh retains search');
  const old=calls.length;
  click('.deskFollowUpdates input');await wait();
  ok(calls.length>old&&window.pgoSiteFollows.activity.summary().enabled,'activity opt-in');
  click(update);await wait();
  ok(window.pgoSiteFollows.active()&&shown('#grid .tile')&&!shown(shelf)&&!shown('.sortTabs'),'activity');
  click('.deskFollowBack');await wait();
  click('.deskFollowCards .sitePersonName');await wait();
  ok(listCache.all.some(item=>item.siteId==='work1')&&shown('.siteWorksMore'),'verified works');
  click('.siteWorksMore');await wait();
  ok(listCache.all.some(item=>item.siteId==='work2'),'next works');
  await checkCredits(site);
  click('#people');await wait();
  type('.sitePeopleQuery','Studio');click('.sitePeopleRoles [data-role="author"]');
  click(people);await wait();click('.deskFollowBack');await wait();
  ok(shown(people)&&$('.sitePeopleQuery').value==='Studio','directory back');
  click('#siteFollowSheet .siteClose');await wait();
  click('#following');await wait();
  click('.deskFollowHead .primary');type('#siteFollowUrl','https://invalid.example/user');
  click('#siteFollowSheet .siteConfirm');
  ok(following.length===1&&shown('#siteFollowUrl'),'reject invalid profile');
  type('#siteFollowUrl',site==='xv'?'https://www.xvideos.com/channels/demo-group':'https://www.eporner.com/channel/demo-group/');
  click('#siteFollowSheet .siteConfirm');await wait();
  ok(following.length===2,'new channel');
  type(field,'');click('.deskFollowFilters [data-role="channel"]');
  ok(document.querySelectorAll('.deskFollowCards .sitePerson').length===1,'channel filter');
  click('.deskFollowCards button[aria-label]');click('#siteFollowSheet .danger');await wait();
  ok(following.length===1&&shown('.deskFollowCards .sitePersonName'),'unfollow and role fallback');
  click('#privacy');await wait();
  ok(!shown('.deskFollowCards .sitePersonName')&&!shown(update)&&$('#people').disabled,'privacy');
  click('#privacy');await wait();
  ok(shown('.deskFollowCards .sitePersonName'),'privacy restore');
  click('#queue');await wait();ok(!shown(shelf)&&shown('#queuePage'),'leave shelf');
  click('#following');await wait();
  if(site==='eporner'){
   click('#people');click('.sitePeopleActions button:last-child');await wait();
   ok(shown(people)&&$(people).textContent.includes('Cast'),'cast directory');
   click('.siteClose');await wait();
  }
  ok(document.documentElement.scrollWidth<=innerWidth+1,'no overflow');
 }
 portal.switchSite('ph');await wait();
 toggleFollow({author:true,value:'PH Studio',label:'作者'});
 click('#following');await wait();
 ok(following.length===1&&shown('.deskFollowCards .sitePersonName')&&!shown('.deskFollowUpdates input'),'PH independent shelf');
 click(update);await wait();
 ok(section==='followingFeed'&&shown('#grid .tile')&&shown('#filterToggle')&&!shown('.sortTabs'),'PH follow updates');
 click('#privacy');await wait();
 ok(!shown('#grid .tile')&&!shown(update)&&section==='following','hide PH updates in private mode');
 click('#privacy');await wait();
 click('.deskFollowCards .sitePersonName');await wait();
 ok(section==='people'&&activeFilter.author&&!activeFilter.profile&&shown('#matchedTab'),'PH name search');
 click('.deskFollowBack');await wait();click('#people');await wait();
 ok(shown('#peopleSearch')&&!shown(shelf),'PH people still available');
 click('#following');await wait();click('#discover');await wait();
 ok(!shown(shelf)&&shown('#feed'),'return home');
 portal.switchSite('xv');await wait();
 click('#following');await wait();
 ok(following.length===1&&following[0].site==='xv'&&$(field).value==='','restore separate XV shelf');
 click('#people');await wait();portal.switchSite('eporner');await wait();
 ok(!shown('#siteFollowSheet')&&!shown(shelf)&&shown('#feed'),'site switch dismisses directory');
}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-windows-follow-'));
try{
 const html=source.replace('<meta name="viewport"', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'"><meta name="viewport"')
  .replace('const platform=(()=>{',()=> 'const platform=('+mock+')();const unusedPlatform=(()=>{return platform;')
  .replace('<script>',()=>'<script>window.onerror=(s,f,n)=>parent.postMessage("FAIL "+s+" line "+n,"*");window.onunhandledrejection=e=>parent.postMessage("FAIL "+e.reason.stack,"*")</script><script>')
  .replace('</script></html>',()=>'</script><script>('+checks+')().then(()=>parent.postMessage("PASS "+innerWidth,"*"),e=>parent.postMessage("FAIL "+e.stack,"*"))</script></html>');
 fs.writeFileSync(path.join(dir,'child.html'),html);
 for(const [width,boot=''] of [[980],[1440],[1200,'?eporner']]){
  const file=path.join(dir,'test.html');
  fs.writeFileSync(file,'<body><iframe width="'+width+'" height="840" src="child.html'+boot+'"></iframe><script>onmessage=e=>{if(!document.body.textContent.startsWith("FAIL"))document.body.textContent=e.data}</script></body>');
  const out=execFileSync(chrome,['--headless','--no-first-run','--disable-gpu','--disable-background-networking','--user-data-dir='+path.join(dir,'chrome'),'--virtual-time-budget=25000','--dump-dom',pathToFileURL(file).href],{timeout:18000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});
  const msg=out.match(/<body>([^<]+)/)?.[1];
  console.log('desktop follows',width,msg||'incomplete');
  if(msg!=='PASS '+width)process.exitCode=1;
 }
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
