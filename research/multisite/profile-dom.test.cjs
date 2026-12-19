// Run with node research/multisite/profile-dom.test.cjs. Uses a temporary offline Chrome profile.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const browser=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pgo-dom-'));
const source=require('../../shared/modules.json').sites.map(name=>fs.readFileSync(path.join(__dirname,'../../shared/'+name+'.js'),'utf8')).join('\n');
async function checks(){
 const ph=sites.get(),ref=ph.makeProfile('model','demo');
 const card=(key,author='demo')=>'<li><a href="/model/'+author+'">Owner</a><a href="/view_video.php?viewkey='+key+'">Test</a></li>';
 const list=content=>'<ul class="videoUList">'+content+'</ul>';
 const area=(name,content)=>'<div class="'+name+'">'+content+'</div>';
 const tests=[];
 function check(name,html,expected){
  let got;
  try{got=ph.parseProfile(html,ref).items.map(x=>x.siteId).join(',')}
  catch(e){got=e.code||e.name}
  tests.push(name+' '+(got===expected?'OK':'FAIL '+got));
 }
 check('standard',list(card('demo1')),'demo1');
 check('upload-parent',area('profileUploadContainer',list(card('demo1'))),'demo1');
 check('sidebar',area('adContainer',list(card('demo1')))+area('recommendedVideos',list(card('demo2'))),'NO_PROFILE_LIST');
 check('direct-uploads',area('uploadContainer',card('demo1')),'demo1');
 check('author-match',area('newLayout',card('demo1')+card('demo2','other')),'demo1');
 check('no-attribution',area('newLayout','<li><a href="/view_video.php?viewkey=demo2">Test</a></li>'),'NO_PROFILE_LIST');
 check('unrelated',list(card('demo2','another')),'NO_PROFILE_LIST');
 const short='<html><body><script>/*'+'x'.repeat(1440)+'*/</scr'+'ipt></body></html>';
 const good=list(card('demo1')+card('demo2'));
 let time=1,calls=0,reply={html:good};
 const reader=createProfileReader(()=>time);
 window.prefs={private:false};
 window.platform={mobile:true,feed:async()=>{calls++;return reply}};
 const trace=[];
 const read=(r=ref,force=false)=>reader.read(r,1,new AbortController().signal,trace,force);
 const expect=(name,ok)=>tests.push(name+(ok?' OK':' FAIL'));
 const first=await read();
 first.items.push({siteId:'wrong'});
 reply={html:short,redirected:true};
 const again=await read();
 expect('reopen',calls===1&&again.cached&&again.items.length===2);
 let failed;
 try{await read(ref,true)}catch(e){failed=e.code}
 expect('live-refresh-no-cache',calls===2&&failed==='SHORT_PROFILE');
 const stale=await read();
 expect('single-short-request',calls===2&&stale.stale&&stale.items.length===2);
 try{await read({...ref,tab:'videos'});expect('cooldown',false)}catch(e){expect('cooldown',calls===2&&e.message.includes('8 秒'))}
 expect('short-signal',trace.join(' ').includes('短页')&&!trace.join(' ').includes('xxxx'));
 const denied=async r=>{try{await read(r);return false}catch(e){return e.code==='SHORT_PROFILE'}};
 expect('tab-isolation',await denied({...ref,tab:'videos'})&&calls===2);
 expect('author-isolation',await denied(ph.makeProfile('model','other'))&&calls===3);
 time+=6*60000;
 expect('expired-refresh',(await read()).stale&&calls===4);
 time+=31000;reply={html:list(card('demo3'))};
 expect('recovered',(await read()).items[0].siteId==='demo3'&&calls===5);
 time+=31*60000;reply={html:short};
 expect('hard-expiry',await denied(ref)&&calls===6);
 const beforeRetry=calls;
 reply={html:good};
 expect('manual-retry',(await read(ref,true)).items.length===2&&calls===beforeRetry+1);
 reader.clear();reply={html:good};await read();
 reply={error:'verification'};
 try{await read(ref,true);expect('verification',false)}catch(e){expect('verification',/验证/.test(e.message))}
 reply={html:short};expect('cache-evicted',await denied(ref));
 reader.clear();prefs.private=true;reply={html:good};await read();
 prefs.private=false;reply={html:short};expect('private',await denied(ref));
 reader.clear();
 const requests=[];
 platform.feed=async params=>{requests.push(params.get('tab'));return reply};
 const model=followedProfile({site:'ph',profile:'model/demo',value:'Demo',tab:'uploads'});
 expect('follow-route',model.tab==='videos'&&model.url==='https://www.pornhub.com/model/demo');
 expect('user-route',followedProfile({profile:'users/demo'}).tab==='uploads');
 reply={html:good,tab:'videos',finalTab:'videos'};
 const live=await read(model);
 expect('live-model',!live.cached&&live.items.length===2&&requests.join()==='videos');
 reply={html:short};
 try{await read(model,true);expect('live-short',false)}catch(e){
  expect('live-short',e.code==='SHORT_PROFILE'&&requests.join()==='videos,videos');
 }
 time+=31000;reply={html:list(card('new123')),tab:'videos',finalTab:'videos'};
 const updated=await read(model,true);
 expect('live-updated',!updated.cached&&updated.items[0].siteId==='new123');
 reply={html:list('<li><a href="/view_video.php?viewkey=demo2">Test</a></li>'),tab:'videos',redirected:true,redirectStatus:301,sameProfile:true,finalTab:'videos'};
 const explicit=await read(ref,true);
 expect('explicit-upload',requests.at(-1)==='uploads'&&!explicit.items[0].raw.author&&trace.join(' ').includes('301 → videos'));
 document.body.textContent=tests.join(' | ');
}
try{
 const file=path.join(dir,'index.html');
 fs.writeFileSync(file,'<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'"><body><script>'+source+'\n('+checks+')().catch(e=>document.body.textContent="FAIL "+e.message)</script>');
 const html=execFileSync(browser,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+path.join(dir,'chrome'),'--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:25000,windowsHide:true,stdio:['ignore','pipe','ignore']});
 const result=html.match(/<body>([^<]+)<\/body>/)?.[1];
 console.log(result||'DOM checks did not finish');
 if(!result||result.includes('FAIL'))process.exitCode=1;
}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200})}
