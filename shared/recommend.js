// Session-only batches. Persist only explicit feedback and opt-in playback metrics.
window.pgoRecs=(()=>{
 const sessions=new Map(),size=24;
 const GENERIC_TAGS=new Set(['hd','hd porn','60fps','4k','babe','amateur','verified amateurs','verified models','exclusive','popular with women','big ass','pawg','big tits','brunette','blonde','pornstar','female friendly','vertical video','compilation','couple','solo','rough']);
 let muted=[],liked=[],customTags=[],mutedTags=[],seenRecs=[],priorSeen=new Set(),blocks={authors:[],tags:[],keywords:[],profiles:[]},followSeen={},lastPrivate=false,saveSeenTimer=0;
 const keyOf=page=>{try{return storedIdentity(page).uid}catch{return page}};
 const tagFactor=val=>GENERIC_TAGS.has(canonical(val))?0.22:1;
 const labels=v=>['tags[]','categories[]'].flatMap(kind=>names(v,kind).slice(0,8).map(value=>({kind,value,key:kind+canonical(value)})));
 function isLiked(page){return !prefs.private&&!!page&&liked.some(x=>x.page===page)}
 function profileBlock(key){
  if(typeof key!=='string'||key.length>190)return null;
  const [site,role,profile,personId,extra]=key.split(':');
  if(extra!=null||site!==sites.get().id||!sites.get().capabilities?.localRanking)return null;
  return normalizeSiteFollow({site,role,profile,personId});
 }
 function blockPerson(f){
  if(prefs.private||!f||!sites.belongs(f))return false;
  const key=[f.site,f.role,f.profile,f.personId||''].join(':');
  if(!profileBlock(key)||blocks.profiles.some(v=>matchesSiteFollow(f,profileBlock(v))))return false;
  blocks.profiles=[key,...blocks.profiles].slice(0,100);
  if(typeof persist==='function')persist();
  return true;
 }
 function portalPeople(item){
  const raw=item.raw||{},creator=owner(raw),people=creator?[creator]:[];
  if(item.site==='eporner')for(const p of raw.pornstars||[]){
   const f=p.id&&normalizeSiteFollow({site:item.site,role:'performer',personId:p.id,url:p.url,value:p.name});
   if(f)people.push(f);
  }
  return people;
 }
 // Local ranking uses only the selected site's current page and explicit signals.
 // Words are weak similarity hints. They never supply a publisher or a cast ID.
 function portalKeys(item){
  const raw=item.raw||{},keys=new Set(labels(raw).map(t=>t.key));
  for(const f of portalPeople(item))keys.add(personKey(f));
  const words=canonical(String(item.title||raw.title||'')).match(/[\p{L}\p{N}]{3,}/gu)||[];
  for(const word of words.slice(0,18)){
   if(!/^(?:the|and|with|from|for|video|videos|full|part|xvideos|eporner|\d+|\d+p)$/.test(word))keys.add('word:'+word);
  }
  return [...keys];
 }
 function dislike(item){
  if(prefs.private||!item?.page||!sites.belongs(item))return;
  const keys=sites.get().capabilities?.localRanking?portalKeys(item):labels(item.raw).map(t=>t.key);
  muted=[{page:item.page,keys},...muted.filter(m=>m.page!==item.page)].slice(0,200);
  liked=liked.filter(l=>l.page!==item.page);
  for(const state of sessions.values())for(const p of state.pages.values())p.all=p.all.filter(i=>i.page!==item.page);
  if(homeCache)homeCache.all=homeCache.all.filter(i=>i.page!==item.page);
  if(typeof persist==='function')persist();
 }
 function rankPortal(items){
  if(prefs.private||!sites.get().capabilities?.localRanking)return items;
  const scores=new Map(),known=new Set(),weights=prefs.recWeights||{};
  const weight=(k,def)=>Number.isFinite(weights[k])?Math.max(0,Math.min(10,weights[k])):def;
  function add(keys,points,reason){
   for(const k of keys){
    if(typeof k!=='string'||mutedTags.includes(k))continue;
    const prev=scores.get(k),value=points*(k.startsWith('word:')?0.25:1);
    scores.set(k,{points:(prev?.points||0)+value,reason:prev?.reason||reason});
   }
  }
  for(const entry of liked){
   known.add(entry.page);if(Array.isArray(entry.keys))add(entry.keys,6,'与你喜欢的作品相似');
  }
  for(const folder of folders)for(const item of folder.items){
   if(!sites.belongs(item)||known.has(item.page))continue;
   known.add(item.page);add(portalKeys(item),weight('saved',6),'与你收藏的作品相似');
  }
  if(recording)for(const item of recent){
   if(!sites.belongs(item)||known.has(item.page))continue;
   known.add(item.page);add(portalKeys(item),weight('history',7)*0.25,'最近浏览');
  }
  for(const entry of muted)add(entry.keys,-6,'');
  const follows=following.filter(f=>f.site===sites.get().id);
  const topics=customTags.map(canonical).filter(Boolean);
  const ranked=items.filter(i=>sites.belongs(i)&&!isBlocked(i)).map(item=>{
   let score=0,best=0,reason='';
   const followed=portalPeople(item).find(p=>follows.some(f=>matchesSiteFollow(p,f)));
   if(followed&&weight('follow',5)){best=score=weight('follow',5)*2;reason='已关注 · '+followed.value}
   const keys=portalKeys(item);
   for(const key of keys){
    const signal=scores.get(key);
    if(!signal)continue;
    score+=signal.points;
    if(signal.points>best){best=signal.points;reason=signal.reason}
   }
   const title=canonical(item.title||'');
   const topic=topics.find(t=>title.includes(t)||keys.includes('tags[]'+t)||keys.includes('categories[]'+t));
   if(topic&&weight('related',4)){score+=weight('related',4)*2;reason='自选兴趣 · '+topic}
   if(known.has(item.page)||priorSeen.has(keyOf(item.page)))score-=1000;
   return {score,item:{...item,reason}};
  });
  return ranked.sort((a,b)=>b.score-a.score).map(x=>x.item);
 }
 function relatedPortal(item,candidates){
  const keys=new Set(portalKeys(item)),site=sites.get(item.site);
  const seen=new Set([assetKey(item)]),rows=[];
  for(const candidate of candidates){
   if(candidate?.site!==site.id||site.removed?.has(candidate.siteId)||seen.has(assetKey(candidate)))continue;
   if(hiddenByPreference(candidate.raw)||isBlocked(candidate))continue;
   seen.add(assetKey(candidate));
   let score=0,reason='';
   for(const key of portalKeys(candidate)){
    if(!keys.has(key))continue;
    if(key.startsWith(site.id+':')){score+=20;reason=key.includes(':performer:')?'相同出演者':'相同发布者'}
    else if(key.startsWith('word:')){score++;reason||='标题相似'}
    else{score+=5;if(!reason||reason==='标题相似')reason='相同主题'}
   }
   if(score)rows.push({score,item:{...candidate,reason}});
  }
  return rows.sort((a,b)=>b.score-a.score).slice(0,12).map(x=>x.item);
 }
 function toggleLike(item){
  if(prefs.private||!item?.page||!sites.belongs(item))return false;
  const idx=liked.findIndex(x=>x.page===item.page);
  if(idx>=0){
   liked.splice(idx,1);
   sessions.clear();if(typeof persist==='function')persist();
   return false;
  }
  const raw=item.raw||{};
  const entry={page:item.page,keys:labels(raw).map(t=>t.key),tags:names(raw,'tags[]').slice(0,8),stars:names(raw,'stars[]').slice(0,4),author:owner(raw)?.value||''};
  if(sites.get().capabilities?.localRanking)entry.keys=portalKeys(item);
  liked=[entry,...liked].slice(0,200);
  muted=muted.filter(m=>m.page!==item.page);
  sessions.clear();if(typeof persist==='function')persist();
  return true;
 }
 function isBlocked(item){
  if(prefs.private||!item)return false;
  const raw=item.raw||{};
  if(!sites.belongs(item))return false;
  if(sites.get().capabilities?.localRanking&&muted.some(m=>m.page===item.page))return true;
  if(blocks.profiles.length&&portalPeople(item).some(f=>blocks.profiles.some(key=>matchesSiteFollow(f,profileBlock(key)))))return true;
  if(blocks.authors.length){
   const people=[owner(raw)?.value||'',...names(raw,'stars[]')].map(canonical).filter(Boolean);
   if(people.some(p=>blocks.authors.includes(p)))return true;
  }
  if(blocks.tags.length){
   const ts=[...names(raw,'tags[]'),...names(raw,'categories[]')].map(canonical);
   if(ts.some(t=>blocks.tags.includes(t)))return true;
  }
  if(blocks.keywords.length){
   const title=String(item.title||raw.title||'').toLowerCase();
   if(title&&blocks.keywords.some(k=>title.includes(k)))return true;
  }
  return false;
 }
 function addBlock(kind,raw){
  if(!['authors','tags','keywords'].includes(kind))return false;
  const val=kind==='keywords'?String(raw||'').trim().toLowerCase():canonical(String(raw||''));
  if(!val||val.length>80||blocks[kind].includes(val))return false;
  blocks[kind]=[val,...blocks[kind]].slice(0,100);
  sessions.clear();
  if(typeof persist==='function')persist();
  return true;
 }
 function removeBlock(kind,val){
  if(!['authors','tags','keywords','profiles'].includes(kind))return;
  blocks[kind]=blocks[kind].filter(x=>x!==val);
  sessions.clear();
  if(typeof persist==='function')persist();
 }
 function interests(){
  const saved=new Map(),history=new Map(),related=new Map(),avoided=new Map(),stars=new Map(),seen=new Set();
  function add(map,raw,weight){
   for(const t of labels(raw)){
    if(mutedTags.includes(t.key)||blocks.tags.includes(canonical(t.value)))continue;
    const prev=map.get(t.key)?.weight||0;
    map.set(t.key,{...t,weight:prev+weight*tagFactor(t.value)});
   }
  }
  function addStars(raw,weight){
   for(const s of names(raw,'stars[]').slice(0,4)){
    const key='stars[]'+canonical(s);
    if(blocks.authors.includes(canonical(s))||mutedTags.includes(key))continue;
    stars.set(key,{kind:'stars[]',value:s,key,weight:(stars.get(key)?.weight||0)+weight});
   }
  }
  // Explicit likes: strongest positive signal (+6)
  for(const l of liked){
   seen.add(l.page);
   for(const v of (l.tags||[])){
    const key='tags[]'+canonical(v);
    if(mutedTags.includes(key)||blocks.tags.includes(canonical(v)))continue;
    const w=6*tagFactor(v);
    history.set(key,{kind:'tags[]',value:v,key,weight:(history.get(key)?.weight||0)+w});
   }
   for(const s of (l.stars||[])){
    const key='stars[]'+canonical(s);
    if(!blocks.authors.includes(canonical(s)))stars.set(key,{kind:'stars[]',value:s,key,weight:(stars.get(key)?.weight||0)+6});
   }
  }
  // User-defined custom interest tags (+10)
  for(const ct of customTags){
   const key='tags[]'+canonical(ct);
   if(!blocks.tags.includes(canonical(ct)))related.set(key,{kind:'tags[]',value:ct,key,weight:10});
  }
  // Favorites (+4)
  for(const folder of folders)for(const item of folder.items){
   if(!sites.belongs(item)||seen.has(item.page))continue;
   seen.add(item.page);add(saved,item.raw,4);addStars(item.raw,4);
  }
  // Watch history with 30-day decay & bounce penalty
  if(recording)for(const item of recent){
   if(!sites.belongs(item))continue;
   seen.add(item.page);
   const m=item.watch;
   if(!m)continue;
   const decay=2**(-Math.max(0,Date.now()-item.at)/2592000000);
   const bounced=m.ms<25000&&m.ratio<0.15;
   const weight=bounced?-1.0:(Math.min(m.ms/60000,4)+(m.ratio>=0.6?5*m.ratio:2*m.ratio)+Math.min(3,m.views)-2.5*m.skips);
   add(history,item.raw,weight*decay);
   if(weight>2)addStars(item.raw,weight*decay*0.6);
  }
  for(const m of muted)for(const key of m.keys)avoided.set(key,(avoided.get(key)||0)+1);
  for(const t of [...saved.values(),...history.values()]){
   const base=related.get(t.key)?.weight||0;
   const weight=base+(saved.get(t.key)?.weight||0)+(history.get(t.key)?.weight||0)-2*(avoided.get(t.key)||0);
   related.set(t.key,{...t,weight});
  }
  return {saved,history,related,avoided,stars,seen};
 }
 function pick(map,used){
  const top=[...map.values()].filter(t=>t.weight>0&&!used.has(t.key)).sort((a,b)=>b.weight-a.weight).slice(0,12);
  let r=Math.random()*top.reduce((s,t)=>s+t.weight,0);
  const tag=top.find(t=>(r-=t.weight)<=0);
  if(tag)used.add(tag.key);
  return tag;
 }
 function plan(ctx,index,q,period=''){
  const used=new Set(),jobs=[],p=period?{period}:{};
  const w=prefs.recWeights||{history:7,saved:6,follow:5,related:4,explore:2};
  const qOf=(k,def)=>Number.isFinite(Number(w[k]))?Math.max(0,Math.min(10,Math.round(Number(w[k])))):def;
  const freshSorts=['weekly','newest','featured','relevance'];
  function topic(map,reason,quota,salt=0){
   if(quota<=0)return;
   const filtered=new Map([...map].filter(([key,t])=>(ctx.related.get(key)?.weight??t.weight??0)>0&&!blocks.tags.includes(canonical(t.value))));
   const tag=pick(filtered,used);
   if(tag)jobs.push({args:{kind:tag.kind,value:tag.value,sort:freshSorts[(index+salt)%freshSorts.length],page:1+index%10,...p},reason:reason+' · '+tag.value,quota});
  }
  const histQ=qOf('history',7);
  if(histQ>=4){
   topic(ctx.history,'观看兴趣',Math.ceil(histQ/2),0);
   topic(ctx.history,'观看兴趣',Math.floor(histQ/2),1);
  }else topic(ctx.history,'观看兴趣',histQ,0);
  topic(ctx.saved,'收藏相似',qOf('saved',6),2);
  const followQ=qOf('follow',5);
  const allowedFollow=following.filter(f=>!blocks.authors.includes(canonical(f.value)));
  if(followQ>0&&allowedFollow.length){
   const f=allowedFollow[index%allowedFollow.length];
   const page=1+Math.floor(index/(allowedFollow.length*3))%10;
   const args=f.author?{q:f.value}:{kind:'stars[]',value:f.value};
   jobs.push({ref:f.profile?f:null,args:{...args,sort:'newest',page,...p},author:f,reason:'关注 · '+f.value,quota:followQ});
  }
  const relQ=qOf('related',4);
  if(relQ>0&&ctx.stars?.size&&index%2===0){
   const star=pick(ctx.stars,used);
   if(star)jobs.push({args:{kind:'stars[]',value:star.value,sort:'newest',page:1+index%8,...p},reason:'出演者 · '+star.value,quota:relQ});
   else topic(ctx.related,'相关主题',relQ,3);
  }else topic(ctx.related,'相关主题',relQ,3);
  const exploreQ=qOf('explore',2);
  if(exploreQ>0||!jobs.length){
   const exploreIndex=index+Math.floor(seenRecs.length/size);
   jobs.push({args:{q,sort:['weekly','newest','featured'][exploreIndex%3],page:1+Math.floor(exploreIndex/3)%50,...p},reason:'探索',quota:exploreQ||2});
  }
  return jobs;
 }
 function mix(groups,ctx){
  const used=new Set(),out=[],authors=new Map(),tagCounts=new Map();
  let lastAuthor='',lastTag='';
  const now=Date.now();
  for(const group of groups){
   group.pool=group.items.map(item=>{
    let score=0;
    const raw=item.raw||{};
    const itemLabels=labels(raw);
    for(const {key} of itemLabels)score+=(ctx.related.get(key)?.weight||0)-(ctx.avoided.get(key)||0)*3;
    for(const s of names(raw,'stars[]'))score+=(ctx.stars?.get('stars[]'+canonical(s))?.weight||0)*0.8;
    // Freshness & quality bonus (prefers recent high-rated videos over stale ones)
    if(raw.publish_date){
     const dt=Date.parse(String(raw.publish_date).replace(' ','T'));
     if(Number.isFinite(dt)){
      const days=(now-dt)/86400000;
      if(days<=365)score+=2.5;else if(days<=730)score+=1.0;
     }
    }
    if(Number(raw.rating)>=85)score+=1.5;
    const author=canonical(owner(raw)?.value||'');
    const primaryTag=itemLabels[0]?.key||'';
    return {item,author,primaryTag,score:score+Math.random()*2};
   }).sort((a,b)=>b.score-a.score);
   group.taken=0;
  }
  // Weighted interleaving with author & tag frequency caps and adjacent de-clustering.
  for(const relaxed of [false,true]){
   while(out.length<size){
    let best=null,choice;
    for(const g of groups){
     const candidate=g.pool.find(c=>{
      if(used.has(c.item.page))return false;
      if(relaxed)return true;
      if(c.author&&(authors.get(c.author)||0)>=2)return false;
      if(c.primaryTag&&(tagCounts.get(c.primaryTag)||0)>=3)return false;
      if((c.author&&c.author===lastAuthor)||(c.primaryTag&&c.primaryTag===lastTag))return false;
      return true;
     })||(!relaxed?g.pool.find(c=>!used.has(c.item.page)&&(!c.author||(authors.get(c.author)||0)<2)&&(!c.primaryTag||(tagCounts.get(c.primaryTag)||0)<3)):null);
     if(candidate&&(!best||(g.taken+1)/g.quota<(best.taken+1)/best.quota)){best=g;choice=candidate}
    }
    if(!best)break;
    best.taken++;used.add(choice.item.page);
    if(choice.author)authors.set(choice.author,(authors.get(choice.author)||0)+1);
    if(choice.primaryTag)tagCounts.set(choice.primaryTag,(tagCounts.get(choice.primaryTag)||0)+1);
    lastAuthor=choice.author;lastTag=choice.primaryTag;
    out.push({...choice.item,reason:best.reason});
   }
  }
  return out;
 }
 async function batch({order,n,personal,q,period='',action,previous,signal,trace}){
  const live=sites.capture();
  const key=JSON.stringify([sites.get().id,personal?'personal':order,prefs.mode,prefs.hideMM,prefs.hideFF,prefs.private,period]);
  let state=sessions.get(key);
  if(!state){
   if(sessions.size>=6)sessions.delete(sessions.keys().next().value);
   state={cursor:0,history:[],pages:new Map()};sessions.set(key,state);
  }
  const old=state.pages.get(n);
  if(old&&(action==='prev'||action==='next'))return old;
  const blocked=new Set(state.history.flat());
  const blockedKeys=prefs.private?new Set():priorSeen;
  for(const i of previous?.all||[])blocked.add(i.page);
  if(!prefs.private)for(const m of muted)blocked.add(m.page);
  const ctx=personal?interests():null;
  const start=state.cursor;
  let error,limited=false,received=false,advance=1;
  const seenFallback=[];
  const deadline=Date.now()+24000;
  async function fetchGroup(job){
   if(!personal)return readGroup(job,signal);
   const ctrl=new AbortController(),abort=()=>ctrl.abort();
   if(signal.aborted||limited||Date.now()>=deadline)return {...job,items:[]};
   signal.addEventListener('abort',abort);
   const timer=setTimeout(abort,Math.min(8500,deadline-Date.now()));
   try{return await readGroup(job,ctrl.signal)}
   finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  }
  async function readGroup(job,signal){
   const group={...job,items:[]};
   if(signal.aborted||limited||personal&&prefs.private)return group;
   try{
    let items;
    if(job.ref){
     const ref=followedProfile(job.ref);
     if(!ref)return group;
     items=(await getProfilePage(ref,job.args.page,signal,trace)).items;
    }else{
     const data=await readList(job.args,signal,trace);
     items=normalize(data);
     if(job.author)items=items.filter(i=>matches(i.raw,job.author));
    }
    if(!live()||signal.aborted)return group;
    received=true;
    const eligible=items.filter(i=>!blocked.has(i.page)&&!ctx?.seen.has(i.page)&&!hiddenByPreference(i.raw)&&!isBlocked(i)&&!(typeof hiddenByAdvancedFilter==='function'&&hiddenByAdvancedFilter(i)));
    const fresh=eligible.filter(i=>!blockedKeys.has(keyOf(i.page)));
    if(!fresh.length&&eligible.length&&seenFallback.length<size){
     for(const it of eligible){
      if(!seenFallback.some(x=>x.page===it.page))seenFallback.push(it);
      if(seenFallback.length>=size)break;
     }
    }
    group.items=fresh;
   }catch(e){error=e;if(/429|限流|拒绝访问|验证/.test(e.message))limited=true}
   return group;
  }
  let items=[];
  const p=period?{period}:{};
  if(personal){
   const jobs=plan(ctx,start,q,period),groups=[];
   // Start the general feed in the first wave so slow interest lookups cannot block it.
   jobs.unshift(jobs.pop());
   for(let i=0;i<jobs.length;i+=3){
    groups.push(...await Promise.all(jobs.slice(i,i+3).map(fetchGroup)));
   }
   items=mix(groups,ctx);
   if(items.length<size&&!limited&&!signal.aborted){
    groups.push(await fetchGroup({args:{q,sort:start%3===1?'weekly':'newest',page:1+start%50,...p},reason:'探索',quota:2}));
    items=mix(groups,ctx);
   }
  }else{
   for(let i=0;i<3&&!items.length&&!limited;i++){
    advance=i+1;
    const page=1+(start+i)%999;
    const group=await fetchGroup({args:{q,sort:order,page,...p}});
    items=group.items;
    if(!received&&error)break;
   }
   if(!items.length&&order==='weekly'&&received&&!limited){
    items=(await fetchGroup({args:{q,sort:'newest',page:1+start%50,...p}})).items;
    if(items.length)trace.push('切换至最新发布');
   }
  }
  if(!items.length&&seenFallback.length){
   items=seenFallback.slice(0,size);
   trace.push('已放宽历史去重');
  }
  if(!live()||signal.aborted)throw new DOMException('请求超时','AbortError');
  if(!items.length&&!received&&error)throw error;
  state.cursor+=advance;
  if(!items.length){
   if(error)throw error;
   throw Error('暂时没有符合条件的新视频，请稍后再试');
  }
  state.history.push(items.map(i=>i.page));if(state.history.length>12)state.history.shift();
  if(!prefs.private){
   const freshKeys=items.map(i=>keyOf(i.page));
   seenRecs=[...new Set([...freshKeys,...seenRecs])].slice(0,500);
   clearTimeout(saveSeenTimer);
   saveSeenTimer=setTimeout(()=>{if(typeof persist==='function')persist()},1500);
  }
  const result={all:items,batch:true,personal,n,order,fallback:trace.includes('切换至最新发布')};
  if(action==='refresh'||action==='open')for(const k of state.pages.keys())if(k>n)state.pages.delete(k);
  state.pages.set(n,result);
  if(state.pages.size>8)state.pages.delete(state.pages.keys().next().value);
  return result;
 }
 function decorate(tile,item){
  if(prefs.private)return;
  const button=node('button','lessLike','不感兴趣');
  button.onclick=()=>{
   if(prefs.private)return;
   if(!sites.belongs(item))return;
   dislike(item);
   tile.remove();window.desktopUI?.home(homeCache?.all||[]);notify('已隐藏，可在设置中清空不感兴趣记录');
   note.textContent='本批剩余 '+grid.children.length+' 个视频';
  };
  tile.append(button);
 }
 const reset=node('button','','清空不感兴趣记录');
 $('#historyHint').after(reset);
 reset.onclick=()=>{
  if(prefs.private||!window.confirm('清空不感兴趣记录？'))return;
  muted=[];seenRecs=[];priorSeen.clear();sessions.clear();persist();notify('已清空');
 };
 async function checkFollowingUpdates(onProgress){
  if(prefs.private||!following.length)return {items:[],newCount:0,checked:0,limited:false};
  const targets=following.filter(f=>!blocks.authors.includes(canonical(f.value))).slice(0,8);
  const out=[],seen=new Set();
  let checked=0,newCount=0,limited=false;
  const ctrl=new AbortController(),live=sites.capture(),release=sites.track(ctrl);
  try{
  for(let i=0;i<targets.length&&!limited&&live();i+=2){
   const wave=targets.slice(i,i+2);
   await Promise.all(wave.map(async f=>{
    const pk=personKey(f),prevLatest=followSeen[pk]||'';
    try{
     let list=[];
     if(f.profile){
      const ref=followedProfile(f);
      if(ref)list=(await getProfilePage(ref,1,ctrl.signal,[])).items;
     }else{
      const args=f.author?{q:f.value,sort:'newest',page:1}:{kind:'stars[]',value:f.value,sort:'newest',page:1};
      const data=await readList(args,ctrl.signal,[]);
      list=normalize(data).filter(x=>matches(x.raw,f));
     }
     if(!live())return;
     checked++;
     list=list.filter(x=>!isBlocked(x)&&!hiddenByPreference(x.raw)).slice(0,4);
     if(list.length){
      const firstKey=keyOf(list[0].page);
      const prevIdx=prevLatest?list.findIndex(x=>keyOf(x.page)===prevLatest):-1;
      list.forEach((item,idx)=>{
       if(seen.has(item.page))return;
       seen.add(item.page);
       const isNew=!!prevLatest&&(prevIdx<0?idx===0:idx<prevIdx);
       if(isNew)newCount++;
       out.push({...item,isNew,reason:(isNew?'新发布 · ':'关注 · ')+f.value});
      });
      followSeen[pk]=firstKey;
     }
    }catch(e){if(/429|限流|拒绝访问|验证/.test(e?.message||''))limited=true}
    if(live())onProgress?.(checked,targets.length);
   }));
   if(i+2<targets.length&&!limited)await new Promise(r=>setTimeout(r,350));
  }
  if(!live())return {items:[],newCount:0,checked:0,limited:false};
  out.sort((a,b)=>(b.isNew?1:0)-(a.isNew?1:0));
  if(typeof persist==='function')persist();
  return {items:out,newCount,checked,limited};
  }finally{release()}
 }
 function privacy(){
  reset.hidden=prefs.private;
  if(prefs.private||!recording)window.pgoVideo?.forget();
  if(lastPrivate!==prefs.private){sessions.clear();lastPrivate=prefs.private}
 }
 return {batch,decorate,privacy,clearSessions:()=>sessions.clear(),leaveSite(){clearTimeout(saveSeenTimer)},reset:()=>{sessions.clear();seenRecs=[];priorSeen.clear()},snapshot:()=>muted,
  isLiked,toggleLike,dislike,rankPortal,relatedPortal,likedCount:()=>liked.length,clearLikes:()=>{liked=[];sessions.clear();if(typeof persist==='function')persist()},
  getProfile:()=>{
   const ctx=interests();
   const topTags=[...ctx.related.values()].filter(t=>t.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,14);
   const topStars=[...ctx.stars.values()].filter(t=>t.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,6);
   return {topTags,topStars,customTags:[...customTags]};
  },
  muteProfileTag:key=>{if(key&&!mutedTags.includes(key)){mutedTags=[key,...mutedTags].slice(0,100);sessions.clear();if(typeof persist==='function')persist()}},
  addCustomTag:val=>{const s=String(val||'').trim();if(!s||s.length>60||customTags.some(x=>canonical(x)===canonical(s)))return false;customTags=[s,...customTags].slice(0,30);sessions.clear();if(typeof persist==='function')persist();return true},
  removeCustomTag:val=>{customTags=customTags.filter(x=>x!==val);sessions.clear();if(typeof persist==='function')persist()},
  isBlocked,addBlock,removeBlock,blockPerson,profileBlock,portalPeople,getBlocks:()=>({authors:[...blocks.authors],tags:[...blocks.tags],keywords:[...blocks.keywords],profiles:[...blocks.profiles]}),
  seenCount:()=>seenRecs.length,checkFollowingUpdates,
  snapshotV2:()=>({seen:seenRecs.slice(0,500),blocks,followSeen,liked:liked.slice(0,200),customTags:customTags.slice(0,30),mutedTags:mutedTags.slice(0,100)}),
  restoreV2:data=>{
   seenRecs=Array.isArray(data?.seen)?data.seen.filter(s=>typeof s==='string'&&s.length<=120).slice(0,500):[];
   const legacyKey=k=>typeof k==='string'&&/^[-\w]{4,100}$/.test(k)?'ph:'+k:k;
   seenRecs=[...new Set(seenRecs.map(legacyKey))];
   priorSeen=new Set(seenRecs);
   const cleanList=a=>Array.isArray(a)?[...new Set(a.filter(s=>typeof s==='string'&&s.trim()&&s.length<=80).map(s=>s.trim()))].slice(0,100):[];
   const profiles=Array.isArray(data?.blocks?.profiles)?[...new Set(data.blocks.profiles.filter(profileBlock))].slice(0,100):[];
   blocks={authors:cleanList(data?.blocks?.authors),tags:cleanList(data?.blocks?.tags),keywords:cleanList(data?.blocks?.keywords),profiles};
   followSeen=data?.followSeen&&typeof data.followSeen==='object'&&!Array.isArray(data.followSeen)?{...data.followSeen}:{};
   followSeen=Object.fromEntries(Object.entries(followSeen).map(([k,v])=>[/^(profile|author|star):/.test(k)?'ph:'+k:k,legacyKey(v)]));
   liked=Array.isArray(data?.liked)?data.liked.filter(x=>x&&typeof x.page==='string').slice(0,200):[];
   customTags=cleanList(data?.customTags).slice(0,30);
   mutedTags=cleanList(data?.mutedTags).slice(0,100);
  },
  restore:data=>{muted=Array.isArray(data)?data.filter(m=>m?.page&&Array.isArray(m.keys)).slice(0,200):[]}};
})();
