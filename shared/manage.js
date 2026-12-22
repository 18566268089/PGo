// Backup/restore, bidirectional LAN sync, and app lock (PIN + Android biometrics).
(()=>{
 const enc=new TextEncoder(),dec=new TextDecoder();
 const toB64=buf=>{
  const bytes=new Uint8Array(buf);
  let binary='';
  for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(binary);
 };
 const fromB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));

 // Pure-JS SHA-256 fallback for insecure HTTP contexts (e.g. Edge loopback mode).
 function sha256Fallback(str){
  const bytes=enc.encode(str);
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const bitLen=bytes.length*8,padLen=((bytes.length+9+63)&~63),buf=new Uint8Array(padLen);
  buf.set(bytes);buf[bytes.length]=0x80;
  const dv=new DataView(buf.buffer);
  dv.setUint32(padLen-8,Math.floor(bitLen/0x100000000));dv.setUint32(padLen-4,bitLen>>>0);
  const w=new Uint32Array(64),rotr=(x,n)=>(x>>>n)|(x<<(32-n));
  for(let i=0;i<padLen;i+=64){
   for(let j=0;j<16;j++)w[j]=dv.getUint32(i+j*4);
   for(let j=16;j<64;j++){
    const s0=rotr(w[j-15],7)^rotr(w[j-15],18)^(w[j-15]>>>3);
    const s1=rotr(w[j-2],17)^rotr(w[j-2],19)^(w[j-2]>>>10);
    w[j]=(w[j-16]+s0+w[j-7]+s1)>>>0;
   }
   let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
   for(let j=0;j<64;j++){
    const S1=rotr(e,6)^rotr(e,11)^rotr(e,25),ch=(e&f)^(~e&g),t1=(h+S1+ch+K[j]+w[j])>>>0;
    const S0=rotr(a,2)^rotr(a,13)^rotr(a,22),maj=(a&b)^(a&c)^(b&c),t2=(S0+maj)>>>0;
    h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
   }
   h0=(h0+a)>>>0;h1=(h1+b)>>>0;h2=(h2+c)>>>0;h3=(h3+d)>>>0;h4=(h4+e)>>>0;h5=(h5+f)>>>0;h6=(h6+g)>>>0;h7=(h7+h)>>>0;
  }
  return [h0,h1,h2,h3,h4,h5,h6,h7].map(x=>x.toString(16).padStart(8,'0')).join('');
 }
 async function hashPin(pin,salt){
  const text=salt+':pgo-lock-v1:'+pin;
  if(typeof crypto!=='undefined'&&crypto.subtle){
   const digest=await crypto.subtle.digest('SHA-256',enc.encode(text));
   return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  }
  return sha256Fallback(text);
 }
 function randomHex(bytes=16){
  const arr=new Uint8Array(bytes);
  if(typeof crypto!=='undefined'&&crypto.getRandomValues)crypto.getRandomValues(arr);
  else for(let i=0;i<bytes;i++)arr[i]=Math.floor(Math.random()*256);
  return Array.from(arr,b=>b.toString(16).padStart(2,'0')).join('');
 }

 // --- 0. Unified Theme Modal Dialog (replaces native prompt/confirm) ---
 const pgoDialog=(()=>{
  const dlg=$('#pgoModal'),titleEl=$('#modalTitle'),msgEl=$('#modalMsg'),field=$('#modalField'),inp=$('#modalInput'),eye=$('#modalEye'),ok=$('#modalOk'),alt=$('#modalAlt'),cancel=$('#modalCancel');
  function ask({title='提示',message='',input=false,password=false,placeholder='',defaultValue='',confirmText='确定',altText='',cancelText='取消'}={}){
   if(!dlg||typeof dlg.showModal!=='function'){
    if(input){const v=window.prompt(message||title,defaultValue);return Promise.resolve(v===null?{choice:'cancel',value:''}:{choice:'ok',value:v})}
    return Promise.resolve({choice:window.confirm(message||title)?'ok':'cancel',value:''});
   }
   return new Promise(resolve=>{
    let settled=false;
    const finish=(choice,value='')=>{if(settled)return;settled=true;if(dlg.open)dlg.close();resolve({choice,value})};
    titleEl.textContent=title;
    msgEl.textContent=message;msgEl.hidden=!message;
    field.hidden=!input;
    inp.type=password?'password':'text';
    inp.placeholder=placeholder;inp.value=defaultValue;
    eye.hidden=!password;
    ok.textContent=confirmText;
    alt.hidden=!altText;alt.textContent=altText;
    cancel.hidden=!cancelText;cancel.textContent=cancelText;
    eye.onclick=()=>{inp.type=inp.type==='password'?'text':'password';inp.focus()};
    ok.onclick=()=>finish('ok',inp.value);
    alt.onclick=()=>finish('alt',inp.value);
    cancel.onclick=()=>finish('cancel','');
    dlg.oncancel=e=>{e.preventDefault();finish('cancel','')};
    inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();finish('ok',inp.value)}};
    dlg.showModal();
    if(input)setTimeout(()=>inp.focus(),40);
   });
  }
  return {ask};
 })();
 window.pgoDialog=pgoDialog;

 // --- 1. Backup, Restore & Bidirectional Merge ---
 function mergeBrowsing(current,incoming){
  const searches=Array.isArray(current.searches)?current.searches.filter(s=>typeof s==='string'):[];
  const sSeen=new Set(searches.map(s=>s.toLowerCase()));
  for(const s of Array.isArray(incoming.searches)?incoming.searches:[]){
   if(typeof s==='string'&&s.trim()&&!sSeen.has(s.toLowerCase())){sSeen.add(s.toLowerCase());searches.push(s)}
  }
  const result={searches:searches.slice(0,30)};
  if(!current.recV2&&!incoming.recV2&&!current.muted&&!incoming.muted)return result;
  const mMap=new Map((Array.isArray(current.muted)?current.muted:[]).filter(m=>m?.page).map(m=>[m.page,m]));
  for(const m of Array.isArray(incoming.muted)?incoming.muted:[])if(m?.page&&Array.isArray(m.keys)&&!mMap.has(m.page))mMap.set(m.page,m);
  result.muted=[...mMap.values()].slice(0,200);
  const curV2=current.recV2||{};
   const incV2=incoming.recV2||{};
   const uniq=(a,b,max)=>[...new Set([...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])])].slice(0,max);
   const likedMap=new Map((Array.isArray(curV2.liked)?curV2.liked:[]).map(x=>[x.page,x]));
   for(const l of Array.isArray(incV2.liked)?incV2.liked:[])if(l?.page&&!likedMap.has(l.page))likedMap.set(l.page,l);
   result.recV2={
    exploreStep:curV2.exploreStep??incV2.exploreStep,
    seen:uniq(curV2.seen,incV2.seen,500),
    blocks:{
     authors:uniq(curV2.blocks?.authors,incV2.blocks?.authors,100),
     profiles:uniq(curV2.blocks?.profiles,incV2.blocks?.profiles,100),
     tags:uniq(curV2.blocks?.tags,incV2.blocks?.tags,100),
     keywords:uniq(curV2.blocks?.keywords,incV2.blocks?.keywords,100)
    },
    followSeen:{...(curV2.followSeen||{}),...(incV2.followSeen||{})},
    liked:[...likedMap.values()].slice(0,200),
    customTags:uniq(curV2.customTags,incV2.customTags,30),
    mutedTags:uniq(curV2.mutedTags,incV2.mutedTags,100)
   };
  return result;
 }
 function mergeData(incoming,mode='merge'){
  if(!incoming||typeof incoming!=='object')throw Error('备份数据格式无效');
  if(mode==='replace'){
   restore(incoming);
   portal.afterReplace();
   persist();
   if(!$('#personal').hidden)renderPersonal();
   return {folders:folders.length,following:following.length,recent:recent.length};
  }
  incoming=decodeLibrary(incoming);
  held=mergeHeld(held,incoming.held);
  for(const f of incoming.folders){
   let target=folders.find(x=>x.name===f.name);
   if(!target){folders.push(f);continue}
   target.items=mergeVideos(target.items,f.items);
   if(!target.cover&&f.cover)target.cover=f.cover;
  }
  mergePeople(followingBySite,incoming.followingBySite);
  recent=mergeVideos(recent,incoming.recent).sort((a,b)=>(b.at||0)-(a.at||0)).slice(0,200);
  queue.splice(0,queue.length,...mergeVideos(queue,incoming.queue));
  portal.merge(incoming,mergeBrowsing);
  syncButtons();applyPrefs();persist();
  window.siteUI?.refreshFollows?.();
  if(!$('#personal').hidden)renderPersonal();
  return {folders:folders.length,following:following.length,recent:recent.length};
 }

 async function encryptBackup(jsonText,passphrase){
  if(!crypto?.subtle)throw Error('当前浏览器环境不支持加密导出，请留空口令导出明文 JSON');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const baseKey=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:100000,hash:'SHA-256'},baseKey,{name:'AES-GCM',length:256},false,['encrypt']);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(jsonText));
  return JSON.stringify({format:'pgo-backup-enc-v1',salt:toB64(salt),iv:toB64(iv),cipher:toB64(cipher)});
 }
 async function decryptBackup(obj,passphrase){
  if(!crypto?.subtle)throw Error('当前浏览器环境不支持解密');
  const salt=fromB64(obj.salt),iv=fromB64(obj.iv),cipher=fromB64(obj.cipher);
  const baseKey=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:100000,hash:'SHA-256'},baseKey,{name:'AES-GCM',length:256},false,['decrypt']);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,cipher);
  return JSON.parse(dec.decode(plain));
 }

 async function exportBackup(){
  const res=await pgoDialog.ask({title:'导出数据备份',message:'可选：设置口令用 AES-GCM 加密备份文件（留空则导出明文 JSON）。',input:true,password:true,placeholder:'留空不加密，或输入加密口令',confirmText:'导出备份'});
  if(res.choice!=='ok')return;
  const pass=res.value;
  const payload=JSON.stringify({format:'pgo-backup-v2',exportedAt:Date.now(),data:JSON.parse(snapshot())},null,2);
  let output=payload;
  if(pass.trim()){
   try{output=await encryptBackup(payload,pass.trim())}
   catch(e){notify(e.message);return}
  }
  const stamp=new Date().toISOString().slice(0,10).replace(/-/g,'');
  const name='PGo-backup-'+stamp+'.json';
  if(platform.exportFile){
   const r=await platform.exportFile(name,output);
   notify(r?.ok?'备份已保存':'导出取消或失败');
   return;
  }
  const blob=new Blob([output],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  notify('已导出备份文件 '+name);
 }

 async function importBackupText(text){
  let parsed=JSON.parse(text);
  if(parsed?.format==='pgo-backup-enc-v1'){
   const pw=await pgoDialog.ask({title:'解密备份文件',message:'该备份已使用口令加密，请输入解密口令：',input:true,password:true,placeholder:'输入解密口令',confirmText:'解密'});
   if(pw.choice!=='ok'||!pw.value)return;
   try{parsed=await decryptBackup(parsed,pw.value.trim())}
   catch{notify('口令错误或备份文件已损坏');return}
  }
  if(parsed?.format&&!['pgo-backup-v1','pgo-backup-v2'].includes(parsed.format))throw Error('备份版本不兼容，请升级 PGo');
  const data=parsed?.format?parsed.data:parsed;
  if(!data||typeof data!=='object'||(!data.folders&&!data.following&&!data.followingBySite&&!data.queue&&!data.recent&&!data.prefs)){
   notify('无法识别的 PGo 备份文件');return;
  }
  const modePick=await pgoDialog.ask({title:'选择恢复方式',message:'合并恢复会保留双方收藏、关注与历史并自动去重；覆盖恢复将替换当前数据。',confirmText:'合并到当前数据',altText:'覆盖当前数据',cancelText:'取消'});
  if(modePick.choice==='ok'){
   const res=mergeData(data,'merge');
   notify('已合并恢复 · '+res.folders+' 个收藏夹 / '+res.following+' 关注 / '+res.recent+' 历史');
  }else if(modePick.choice==='alt'){
   const res=mergeData(data,'replace');
   notify('已覆盖恢复 · '+res.folders+' 个收藏夹 / '+res.following+' 关注 / '+res.recent+' 历史');
  }
 }
 $('#backupExport')?.addEventListener('click',exportBackup);
 $('#backupImport')?.addEventListener('click',()=>{const p=$('#pickBackup');if(p){p.value='';p.click()}});
 $('#pickBackup')?.addEventListener('change',async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{await importBackupText(await file.text())}
  catch(e){notify(e.message.includes('升级')?e.message:'备份文件读取失败')}
 });

 // --- 2. Cross-Device LAN Sync (Windows <-> Phone <-> Tablet + Auto Sync) ---
 const syncHostRow=$('#syncHostRow'),syncClientRow=$('#syncClientRow'),syncStatus=$('#syncStatus');
 const hostStatus=$('#syncHostStatus'),startBtn=$('#syncStartHost'),stopBtn=$('#syncStopHost'),copyBtn=$('#syncCopyHost');
 const connectBtn=$('#syncConnect'),discoverBtn=$('#syncDiscoverBtn');
 if(syncHostRow)syncHostRow.hidden=false;
 if(syncClientRow)syncClientRow.hidden=false;
 let syncPoll=0,hostCode='',hostAddr='',lastAutoSyncAt=0,autoSyncBusy=false,hostStartedOnce=false;
 let hostBusy=false,polling=false;
 function requireSyncCrypto(){
  if(typeof crypto==='undefined'||!crypto?.subtle)throw Error('当前环境不支持加密同步，请更新应用和系统 WebView');
 }
 let syncPairCard=null;
 function renderSyncPairCard(addr,code,persistent){
  if(!addr||!code){syncPairCard?.remove();syncPairCard=null;return}
  if(!syncPairCard){
   syncPairCard=node('div','syncPairCard','');
   const slot=$('#syncPairSlot');
   if(slot)slot.append(syncPairCard);else syncStatus?.before(syncPairCard);
  }
  const pinFmt=String(code).replace(/^(\d{3})(\d{3})$/,'$1 $2');
  const b1=node('div','syncPairBox',''),b2=node('div','syncPairBox pin','');
  b1.append(node('small','','本机局域网地址（另一台设备点「扫描发现设备」自动获取）'),node('strong','',addr));
  b2.append(node('small','','6 位配对码（AES-GCM 加密 · '+(persistent?'常驻在线':'5 分钟有效')+'）'),node('strong','',pinFmt));
  syncPairCard.replaceChildren(b1,b2);
 }
 async function packSync(text,code){
  requireSyncCrypto();
  if(!code)throw Error('缺少配对码');
  let encrypted;
  try{encrypted=await encryptBackup(text,'pgo-lan:'+code)}
  catch{throw Error('本机无法加密同步数据，请重试或更新系统 WebView')}
  if(encrypted.length>4194304)throw Error('加密同步数据超过 4 MB，请减少条目');
  return encrypted;
 }
 async function unpackSync(text,code){
  const obj=JSON.parse(text);
  if(obj?.format!=='pgo-backup-enc-v1')throw Error('同步版本不兼容，请升级两端 PGo');
  let data;
  try{data=await decryptBackup(obj,'pgo-lan:'+code)}
  catch{throw Error('无法解密对方的数据，请核对配对码后重试')}
  if(data?.schemaVersion!==2)throw Error('同步版本不兼容，请升级两端 PGo');
  return data;
 }
 function clearHost(){
  clearInterval(syncPoll);syncPoll=0;hostCode='';hostAddr='';
  renderSyncPairCard('','');
  startBtn.hidden=false;stopBtn.hidden=true;copyBtn.hidden=true;
 }
 function hostPending(busy){
  hostBusy=busy;
  for(const el of [startBtn,stopBtn,copyBtn,$('#syncPinPref'),$('#autoHostSyncPref')])if(el)el.disabled=busy;
 }
 async function publishSync(code,session){
  const data=await packSync(snapshot(true),code);
  if(session!==syncPoll)return;
  const res=await platform.sync({op:'update',snapshot:data});
  if(res?.error||res?.active!==true)throw Error(res?.error||'同步主机未能保存加密数据，请重试');
 }
 async function pollHostSync(){
  if(polling||!syncPoll)return;
  const session=syncPoll;
  polling=true;
  try{
   const res=await platform.sync({op:'status'});
   if(session!==syncPoll)return;
   if(res?.error)throw Error(res.error);
   if(!res?.active){
    clearHost();
    hostStatus.textContent='同步服务已关闭，如需继续配对请重新开启';
    return;
   }
   if(res.legacyPeer)hostStatus.textContent='已拒绝旧版同步请求，请升级对方的 PGo';
   if(res.incoming){
    const remote=await unpackSync(res.incoming,hostCode);
    if(session!==syncPoll)return;
    const merged=mergeData(remote,'merge');
    await publishSync(hostCode,session);
    if(session!==syncPoll)return;
    hostStatus.textContent='加密同步完成！已合并 '+merged.folders+' 个收藏夹 / '+merged.following+' 关注 / '+merged.recent+' 历史';
    notify('局域网同步完成');
   }
  }catch(e){if(session===syncPoll)hostStatus.textContent='同步失败：'+e.message}
  finally{polling=false}
 }
 async function startHost(){
  if(hostBusy)return false;
  hostPending(true);
  clearHost();
  startBtn.textContent='正在开启…';
  hostStatus.textContent='正在准备加密同步数据…';
  let started=false;
  try{
   requireSyncCrypto();
   const pin=(typeof prefs!=='undefined'&&/^\d{6}$/.test(prefs.syncPin||''))?prefs.syncPin:'';
   const persistent=!!(typeof prefs!=='undefined'&&prefs.autoHostSync);
   const res=await platform.sync({op:'start',snapshot:'{}',code:pin,persistent});
   if(res?.error)throw Error(res.error);
   started=true;
   if(res?.active!==true||!res.addr||!/^\d{6}$/.test(res.code))throw Error('未收到有效的主机地址和配对码');
   await publishSync(res.code,syncPoll);
   hostCode=res.code;hostAddr=res.addr;
   startBtn.hidden=true;stopBtn.hidden=false;copyBtn.hidden=false;
   renderSyncPairCard(res.addr,res.code,res.persistent);
   hostStatus.textContent='同步主机已开启 · '+(res.persistent?'常驻在线':'5 分钟有效');
   syncPoll=setInterval(pollHostSync,2500);
   return true;
  }catch(e){
   hostStatus.textContent='启动失败：'+e.message;
   if(started)try{await platform.sync({op:'stop'})}catch{}
   clearHost();
   return false;
  }finally{startBtn.textContent='开启本机同步主机';hostPending(false)}
 }
 startBtn?.addEventListener('click',startHost);
 copyBtn?.addEventListener('click',async()=>{
  if(!hostAddr||!hostCode)return;
  const text=hostAddr+' '+hostCode;
  try{await navigator.clipboard.writeText(text);notify('已复制地址与配对码')}
  catch{notify(text)}
 });
 stopBtn?.addEventListener('click',async()=>{
  if(hostBusy)return;
  hostPending(true);
  clearInterval(syncPoll);syncPoll=0;
  hostStatus.textContent='正在关闭同步主机…';
  try{
   const res=await platform.sync({op:'stop'});
   if(res?.active!==false)throw Error(res?.error||'请重试');
   clearHost();
   hostStatus.textContent='同步服务已关闭';
  }catch(e){
   hostStatus.textContent='关闭失败：'+e.message;
   syncPoll=setInterval(pollHostSync,2500);
  }finally{hostPending(false)}
 });
 function parseSyncPaste(raw){
  const addrM=raw.match(/\b((?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01])|127\.0)\.\d{1,3}\.\d{1,3}:\d{4,5})\b/);
  const codeM=raw.match(/(?:^|\D)(\d{6})(?:\D|$)/);
  if(addrM&&codeM){
   if($('#syncAddr'))$('#syncAddr').value=addrM[1];
   if($('#syncCode'))$('#syncCode').value=codeM[1];
   return true;
  }
  return false;
 }
 $('#syncAddr')?.addEventListener('input',e=>{parseSyncPaste(e.target.value)});
 discoverBtn?.addEventListener('click',async()=>{
  discoverBtn.disabled=connectBtn.disabled=true;
  discoverBtn.textContent='正在扫描…';
  syncStatus.textContent='正在扫描局域网内已开启同步的电脑/手机/平板…';
  try{
   const res=await platform.sync({op:'discover'});
   if(res?.error){syncStatus.textContent=res.error;return}
   if(res?.addr){
    $('#syncAddr').value=res.addr;
    if(typeof prefs!=='undefined'){prefs.lastSyncAddr=res.addr;savePrefs()}
    syncStatus.textContent='已发现设备「'+(res.host||'局域网设备')+'」('+res.addr+')，请输入 6 位配对码';
    $('#syncCode')?.focus();
   }else syncStatus.textContent='未发现其他设备，请确认对方已开启同步主机';
  }catch{syncStatus.textContent='局域网扫描失败，请手动输入对方地址'}
  finally{discoverBtn.disabled=connectBtn.disabled=false;discoverBtn.textContent='扫描发现设备'}
 });
 async function pushToHost(addr,code,silent=false){
  const body=await packSync(snapshot(true),code);
  const res=await platform.sync({op:'push',addr,code,snapshot:body});
  if(res?.error)return {ok:false,error:res.error};
  if(res?.remote){
   const remote=await unpackSync(res.remote,code);
   const merged=mergeData(remote,'merge');
   if(typeof prefs!=='undefined'&&(prefs.lastSyncAddr!==addr||prefs.lastSyncCode!==code)){
    prefs.lastSyncAddr=addr;prefs.lastSyncCode=code;savePrefs();
   }
   lastAutoSyncAt=Date.now();
   if(!silent||!connectBtn.disabled)syncStatus.textContent='双向加密同步成功！当前共 '+merged.folders+' 个收藏夹 / '+merged.following+' 关注 / '+merged.recent+' 历史';
   if(!silent)notify('局域网同步成功');
   else notify('已自动同步局域网数据');
   return {ok:true,merged};
  }
  return {ok:false,error:'对方未返回数据'};
 }
 connectBtn?.addEventListener('click',async()=>{
  parseSyncPaste($('#syncAddr').value||'');
  const addr=$('#syncAddr').value.trim(),code=$('#syncCode').value.replace(/\s/g,'');
  if(!addr||!/^\d{6}$/.test(code)){syncStatus.textContent='请输入对方地址和 6 位数字配对码';return}
  syncStatus.textContent='正在与目标设备加密同步…';
  connectBtn.disabled=discoverBtn.disabled=true;
  connectBtn.textContent='正在同步…';
  try{
   const r=await pushToHost(addr,code,false);
   if(!r.ok)syncStatus.textContent='同步失败：'+r.error;
  }catch(e){syncStatus.textContent=/升级|4 MB|加密同步|无法解密|响应超时/.test(e.message)?e.message:'同步失败，请检查同一 Wi-Fi 下的对方设备是否已开启同步主机'}
  finally{connectBtn.disabled=discoverBtn.disabled=false;connectBtn.textContent='开始同步'}
 });
 async function autoSyncNow(silent=true){
  if(autoSyncBusy||connectBtn?.disabled||typeof prefs==='undefined'||!prefs.autoSync)return;
  const code=prefs.syncPin||prefs.lastSyncCode||'';
  if(!/^\d{6}$/.test(code))return;
  if(silent&&Date.now()-lastAutoSyncAt<5*60*1000)return;
  autoSyncBusy=true;
  try{
   let target=prefs.lastSyncAddr||'';
   if(target){
    const r=await pushToHost(target,code,true).catch(()=>({ok:false}));
    if(r.ok)return;
   }
   const disc=await platform.sync({op:'discover'}).catch(()=>null);
   if(disc?.addr&&disc.addr!==hostAddr){
    await pushToHost(disc.addr,code,true).catch(()=>{});
   }
  }finally{autoSyncBusy=false}
 }
 document.addEventListener?.('visibilitychange',()=>{
  if(document.visibilityState==='visible')setTimeout(()=>autoSyncNow(true),1200);
 });
 window.pgoLanSync={
  startHost,autoSyncNow,
  onPrefsRestored(){
   if(hostStartedOnce)return;
   hostStartedOnce=true;
   if(prefs.autoHostSync)setTimeout(()=>{if(prefs.autoHostSync&&!hostCode&&!hostBusy)startHost()},1200);
   if(prefs.autoSync)setTimeout(()=>autoSyncNow(true),2200);
  }
 };

 // --- 3. App Lock (PIN + Android Biometric) ---
 let bioAvailable=false,unlocked=true,leftAt=0,initialCheckDone=false;
 const overlay=$('#lockOverlay'),pinInput=$('#lockPinInput'),lockErr=$('#lockErr'),bioBtn=$('#lockBio');
 function lockEnabled(){return Boolean(prefs.lockHash&&prefs.lockSalt)}
 function renderLockSettings(){
  const on=lockEnabled();
  if($('#lockToggleBtn'))$('#lockToggleBtn').textContent=on?'关闭应用密码':'设置应用密码';
  if($('#lockChangeBtn'))$('#lockChangeBtn').hidden=!on;
  if($('#lockNowBtn'))$('#lockNowBtn').hidden=!on;
  if($('#lockAutoRow'))$('#lockAutoRow').hidden=!on;
  if($('#lockTimeout'))$('#lockTimeout').value=String(prefs.lockTimeout??60);
  if($('#bioPrefRow'))$('#bioPrefRow').hidden=!on||!bioAvailable;
  if($('#bioPref'))$('#bioPref').checked=!!prefs.lockBio;
  if($('#lockStatusHint'))$('#lockStatusHint').textContent=on?'已开启应用密码锁'+(bioAvailable&&prefs.lockBio?'（含生物识别）':''):'未设置密码锁。开启后启动应用及从后台返回需验证密码。';
 }
 function showLock(triggerBio=true){
  if(!lockEnabled()||!overlay)return;
  unlocked=false;
  window.pgoSiteFollows?.close();
  window.pgoSiteFollows?.suspend?.();
  window.pgoVideo?.suspend?.();
  document.body.classList.add('locked');
  overlay.hidden=false;lockErr.textContent='';pinInput.value='';
  bioBtn.hidden=!(bioAvailable&&prefs.lockBio);
  if(triggerBio&&bioAvailable&&prefs.lockBio)tryBiometric();
  else setTimeout(()=>pinInput.focus(),60);
 }
 function hideLock(){
  unlocked=true;
  document.body.classList.remove('locked');
  if(overlay)overlay.hidden=true;
  if(pinInput)pinInput.value='';
  if(lockErr)lockErr.textContent='';
  window.pgoVideo?.resume?.();
  window.siteUI?.refreshFollows?.();
 }
 async function verifyPin(input){
  if(!lockEnabled())return true;
  return (await hashPin(input,prefs.lockSalt))===prefs.lockHash;
 }
 async function tryBiometric(){
  if(!platform.biometric||!bioAvailable)return;
  lockErr.textContent='等待指纹 / 生物识别验证…';
  try{
   const res=await platform.biometric({op:'auth'});
   if(res?.ok){hideLock();return}
   lockErr.textContent=res?.error||'生物识别未通过，请使用密码解锁';
  }catch{lockErr.textContent='生物识别不可用，请使用密码解锁'}
 }
 $('#lockUnlock')?.addEventListener('click',async()=>{
  if(await verifyPin(pinInput.value))hideLock();
  else{lockErr.textContent='密码错误，请重试';pinInput.select()}
 });
 pinInput?.addEventListener('keydown',e=>{if(e.key==='Enter')$('#lockUnlock').click()});
 bioBtn?.addEventListener('click',tryBiometric);
 $('#lockNowBtn')?.addEventListener('click',()=>{$('#preferences')?.close?.();showLock(false)});
 $('#lockToggleBtn')?.addEventListener('click',async()=>{
  if(lockEnabled()){
   const cur=await pgoDialog.ask({title:'关闭应用密码锁',message:'请输入当前应用密码进行验证：',input:true,password:true,placeholder:'输入当前密码',confirmText:'验证并关闭'});
   if(cur.choice!=='ok')return;
   if(!(await verifyPin(cur.value))){notify('原密码错误');return}
   prefs.lockHash='';prefs.lockSalt='';prefs.lockBio=false;
   savePrefs();renderLockSettings();notify('已关闭应用密码锁');
  }else{
   const first=await pgoDialog.ask({title:'设置应用密码',message:'请输入 4–32 位应用锁密码：',input:true,password:true,placeholder:'至少 4 位',confirmText:'下一步'});
   if(first.choice!=='ok')return;
   if(!first.value||first.value.length<4){notify('密码至少 4 位');return}
   const second=await pgoDialog.ask({title:'确认应用密码',message:'请再次输入密码以确认：',input:true,password:true,placeholder:'再次输入密码',confirmText:'开启密码锁'});
   if(second.choice!=='ok')return;
   if(second.value!==first.value){notify('两次输入的密码不一致');return}
   const salt=randomHex(16);
   prefs.lockSalt=salt;prefs.lockHash=await hashPin(first.value,salt);
   savePrefs();renderLockSettings();notify('已开启应用密码锁');
  }
 });
 $('#lockChangeBtn')?.addEventListener('click',async()=>{
  if(!lockEnabled())return;
  const cur=await pgoDialog.ask({title:'修改应用密码',message:'请输入当前密码：',input:true,password:true,placeholder:'当前密码',confirmText:'下一步'});
  if(cur.choice!=='ok')return;
  if(!(await verifyPin(cur.value))){notify('原密码错误');return}
  const next=await pgoDialog.ask({title:'设置新密码',message:'请输入 4–32 位新密码：',input:true,password:true,placeholder:'新密码',confirmText:'下一步'});
  if(next.choice!=='ok')return;
  if(!next.value||next.value.length<4){notify('密码至少 4 位');return}
  const confirm=await pgoDialog.ask({title:'确认新密码',message:'请再次输入新密码：',input:true,password:true,placeholder:'再次输入新密码',confirmText:'保存新密码'});
  if(confirm.choice!=='ok')return;
  if(confirm.value!==next.value){notify('两次输入的密码不一致');return}
  const salt=randomHex(16);
  prefs.lockSalt=salt;prefs.lockHash=await hashPin(next.value,salt);
  savePrefs();renderLockSettings();notify('应用密码已更新');
 });
 $('#bioPref')?.addEventListener('change',e=>{prefs.lockBio=e.target.checked;savePrefs();renderLockSettings()});
 $('#lockTimeout')?.addEventListener('change',e=>{prefs.lockTimeout=Number(e.target.value);savePrefs()});
 document.addEventListener('visibilitychange',()=>{
  if(!lockEnabled())return;
  if(document.hidden){leftAt=Date.now()}
  else if(unlocked&&leftAt&&prefs.lockTimeout>=0&&(Date.now()-leftAt)>=prefs.lockTimeout*1000){
   leftAt=0;showLock(true);
  }
 });
 if(platform.biometric){
  platform.biometric({op:'available'}).then(r=>{bioAvailable=!!r?.available;renderLockSettings()}).catch(()=>{});
 }
 window.pgoBackup={mergeData,encryptBackup,decryptBackup,exportBackup,importBackupText};
 window.pgoLock={
  hashPin,
  onPrefsRestored(){
   renderLockSettings();
   if(!initialCheckDone&&lockEnabled()){initialCheckDone=true;showLock(true)}
   else initialCheckDone=true;
  },
  onBackground(){if(lockEnabled())leftAt=Date.now()},
  onForeground(){
   if(lockEnabled()&&unlocked&&leftAt&&prefs.lockTimeout>=0&&(Date.now()-leftAt)>=prefs.lockTimeout*1000){
    leftAt=0;showLock(true);
   }
  }
 };
 renderLockSettings();
})();
