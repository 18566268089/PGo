// Session-only batches. Persist only explicit feedback and opt-in playback metrics.
window.pgoRecs=(()=>{
 const sessions=new Map(),personalRequests=new Set(),size=24;
 const GENERIC_TAGS=new Set(['hd','hd porn','60fps','4k','babe','amateur','verified amateurs','verified models','exclusive','popular with women','big ass','pawg','big tits','brunette','blonde','pornstar','female friendly','vertical video','compilation','couple','solo','rough']);
 let muted=[],liked=[],customTags=[],mutedTags=[],seenRecs=[],priorSeen=new Set(),blocks={authors:[],tags:[],keywords:[],profiles:[]},followSeen={},lastPrivate=false,saveSeenTimer=0;
 const keyOf=page=>{try{return storedIdentity(page).uid}catch{return page}};
 const dedupOf=item=>typeof videoDedupKey==='function'?videoDedupKey(item):keyOf(item?.page);
 let mutedIds=new Set(),likedIds=new Set(),lastRecording,exploreStep=0;
 function setLiked(rows){
  liked=rows;
  likedIds=new Set(rows.map(row=>keyOf(row.page)));
 }
 function setMuted(rows){
  muted=rows;
  mutedIds=new Set(rows.map(m=>keyOf(m.page)));
 }
 function restoreFeedback(rows,negative){
  const seen=new Set(),result=[];
  for(const row of Array.isArray(rows)?rows:[]){
   if(typeof row?.page!=='string'||negative&&!Array.isArray(row.keys))continue;
   let ref;
   try{ref=storedIdentity(row.page)}catch{continue}
   if(!sites.belongs(ref)||seen.has(ref.uid)||!negative&&mutedIds.has(ref.uid))continue;
   seen.add(ref.uid);
   const keys=Array.isArray(row.keys)?row.keys.filter(k=>typeof k==='string'&&k.length<=220).slice(0,64):[];
   result.push({...row,keys});
   if(result.length===200)break;
  }
  return result;
 }
 const tagFactor=val=>GENERIC_TAGS.has(canonical(val))?0.22:1;
 const labels=v=>['tags[]','categories[]'].flatMap(kind=>names(v,kind).slice(0,8).map(value=>({kind,value,key:kind+canonical(value)})));
 function isLiked(page){return !prefs.private&&!!page&&likedIds.has(keyOf(page))}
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
  blocks.profiles=[key,...blocks.profiles].slice(0,100);sessions.clear();
  if(typeof persist==='function')persist();
  return true;
 }
 function portalPeople(item){
  const raw=item.raw||{},creator=owner(raw),people=creator?[creator]:[];
  if(['xv','jable','missav'].includes(item.site))people.push(...(sites.get(item.site).performers?.(raw)||[]));
  if(item.site==='eporner')for(const p of raw.pornstars||[]){
   const f=p.id&&normalizeSiteFollow({site:item.site,role:'performer',personId:p.id,url:p.url,value:p.name});
   if(f)people.push(f);
  }
  return people;
 }
 // Title words are weak local hints, never public queries or identity evidence.
 function features(item){
  const raw=item.raw||{},out=labels(raw);
  if(sites.get().capabilities?.localRanking){
   for(const person of portalPeople(item))out.push({person,key:personKey(person),value:person.value});
  }else{
   for(const value of names(raw,'stars[]').slice(0,4))out.push({kind:'stars[]',value,key:'stars[]'+canonical(value)});
   const creator=owner(raw);
   if(creator?.value)out.push({key:creator.profile?'ph:profile:'+creator.profile:'ph:author:'+canonical(creator.value),value:creator.value});
  }
  const words=canonical(String(item.title||raw.title||'')).match(/[\p{L}\p{N}]{3,}/gu)||[];
  for(const word of words.slice(0,18)){
   if(!/^(?:the|and|with|from|for|video|videos|full|part|xvideos|eporner|pornhub|\d+|\d+p)$/.test(word))out.push({key:'word:'+word,value:word});
  }
  return [...new Map(out.map(t=>[t.key,t])).values()];
 }
 function portalKeys(item){return features(item).map(t=>t.key)}
 // Likes store small features only. Validate any restored public profile before retrieval.
 function likeFeatures(entry){
  const out=new Map();
  for(const key of Array.isArray(entry.keys)?entry.keys:[]){
   if(typeof key!=='string'||key.length>220)continue;
   const kind=['tags[]','categories[]','stars[]'].find(prefix=>key.startsWith(prefix));
   if(kind)out.set(key,{key,kind,value:key.slice(kind.length)});
   else if(key.startsWith('word:')||key.startsWith(sites.get().id+':'))out.set(key,{key,value:''});
  }
  for(const [kind,list] of [['tags[]',entry.tags],['categories[]',entry.categories],['stars[]',entry.stars]]){
   if(!Array.isArray(list))continue;
   for(const value of list.slice(0,8)){
    if(typeof value!=='string'||!value.trim()||value.length>200)continue;
    const key=kind+canonical(value);
    out.set(key,{kind,value,key});
   }
  }
  if(sites.get().capabilities?.localRanking&&Array.isArray(entry.people)){
   for(const row of entry.people.slice(0,8)){
    const person=normalizeSiteFollow(row);
    if(!person||!sites.belongs(person))continue;
    const key=personKey(person);
    out.set(key,{person,key,value:person.value});
   }
  }
  return [...out.values()];
 }
 function dislike(item){
  if(prefs.private||!item?.page||!sites.belongs(item))return;
  const keys=portalKeys(item),id=keyOf(item.page);
  setMuted([{page:item.page,keys},...muted.filter(m=>keyOf(m.page)!==id)].slice(0,200));
  if(likedIds.has(id))setLiked(liked.filter(l=>keyOf(l.page)!==id));
  sessions.clear();
  if(typeof homeCache!=='undefined'&&homeCache)homeCache.all=homeCache.all.filter(i=>keyOf(i.page)!==id);
  if(typeof persist==='function')persist();
 }
 function relatedPortal(item,candidates){
  const keys=new Set(portalKeys(item)),site=sites.get(item.site);
  const seen=new Set([assetKey(item)]),rows=[];
  if(recording&&!prefs.private)for(const row of recent)if(sites.belongs(row))seen.add(assetKey(row));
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
  const id=keyOf(item.page);
  if(likedIds.has(id)){
   setLiked(liked.filter(l=>keyOf(l.page)!==id));
   sessions.clear();if(typeof persist==='function')persist();
   return false;
  }
  const raw=item.raw||{};
  const entry={page:item.page,keys:portalKeys(item),tags:names(raw,'tags[]').slice(0,8),categories:names(raw,'categories[]').slice(0,8)};
  if(sites.get().capabilities?.localRanking){
   entry.people=portalPeople(item).slice(0,8).map(({site,role,profile,personId,value})=>({site,role,profile,personId,value}));
  }else entry.stars=names(raw,'stars[]').slice(0,4);
  setLiked([entry,...liked].slice(0,200));
  if(mutedIds.has(id))setMuted(muted.filter(m=>keyOf(m.page)!==id));
  sessions.clear();if(typeof persist==='function')persist();
  return true;
 }
 function isBlocked(item){
  if(prefs.private||!item)return false;
  const raw=item.raw||{};
  if(!sites.belongs(item))return false;
  if(mutedIds.has(keyOf(item.page)))return true;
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
 // Time is accumulated by the player. Opening an item, seeking and preloading
 // must not teach the model that the user likes its tags.
 function watchPoints(item,now){
  const m=item.watch;
  if(!m||!(m.ms>0))return 0;
  const ratio=Math.max(0,Math.min(1,Number(m.ratio)||0));
  const at=Number(m.at||item.at);
  if(!Number.isFinite(at)||at<=0)return 0;
  const decay=2**(-Math.max(0,now-at)/(30*86400000));
  if(!m.views&&m.ms<15000&&ratio<0.15)return -decay;
  const duration=Math.min(m.ms/60000,4),completion=ratio*(ratio>=0.6?5:2);
  const replays=Math.min(3,Number(m.views)||0),skips=Math.min(4,Number(m.skips)||0);
  return (duration+completion+replays-2.5*skips)*decay;
 }
 function weightsForBatch(){
  if(typeof normalizeWeights==='function')return normalizeWeights(prefs.recWeights);
  return {history:7,saved:6,follow:5,related:4,explore:2,...prefs.recWeights};
 }
 function interests(){
  const now=Date.now(),weights=weightsForBatch(),signals=new Map(),seen=new Set();
  const history=new Map(),saved=new Map(),related=new Map(),stars=new Map(),people=new Map();
  const allowedPerson=f=>sites.belongs(f)&&!blocks.authors.includes(canonical(f.value||''))&&
   !blocks.profiles.some(key=>matchesSiteFollow(f,profileBlock(key)));
  const follows=weights.follow?following.filter(allowedPerson):[];
  const topics=weights.related?customTags.filter(t=>!blocks.tags.includes(canonical(t))&&
   !mutedTags.includes('tags[]'+canonical(t))&&!blocks.keywords.some(k=>t.toLowerCase().includes(k))):[];
  function add(rows,points,source,reason){
   if(!points)return;
   for(const t of rows){
    const {key,value,kind,person}=t;
    if(mutedTags.includes(key)||person&&!allowedPerson(person))continue;
    const word=key.startsWith('word:'),topic=kind==='categories[]'||kind==='tags[]';
    if(topic?blocks.tags.includes(canonical(value)):!word&&blocks.authors.includes(canonical(value)))continue;
    const delta=points*(word?0.2:topic?tagFactor(value):1);
    const s=signals.get(key)||{...t,weight:0,history:0,saved:0,best:0};
    s.weight+=delta;
    if(source)s[source]+=delta;
    if(delta>s.best){
     s.best=delta;
     s.reason=word?'标题相似':reason;
     if(value)s.value=value;
     if(person)s.person=person;
    }
    signals.set(key,s);
   }
  }
  for(const item of liked){
   seen.add(keyOf(item.page));
   add(likeFeatures(item),6,'history','与你喜欢的作品相似');
  }
  for(const folder of folders)for(const item of folder.items){
   if(!sites.belongs(item)||seen.has(keyOf(item.page)))continue;
   seen.add(keyOf(item.page));
   if(!isBlocked(item))add(features(item),4*weights.saved/6,'saved','与你收藏的作品相似');
  }
  if(recording)for(const item of recent){
   if(!sites.belongs(item))continue;
   seen.add(keyOf(item.page));
   const points=watchPoints(item,now)*weights.history/7;
   if(points&&!isBlocked(item))add(features(item),points,'history','观看兴趣');
  }
  for(const value of topics)add([{key:'tags[]'+canonical(value),kind:'tags[]',value}],10*weights.related/4,null,'自选兴趣');
  for(const m of muted){
   seen.add(keyOf(m.page));
   for(const key of m.keys){
    if(typeof key!=='string')continue;
    const s=signals.get(key)||{key,weight:0};
    s.weight-=key.startsWith('word:')?1.2:6;
    signals.set(key,s);
   }
  }
  // Aggregate exactly once per feature. Negative evidence affects local scores
  // and topics with no remaining positive interest never seed remote requests.
  for(const s of signals.values()){
   if(s.weight<=0)continue;
   const {kind,value,key,weight,person}=s,t={kind,value,key,weight,reason:s.reason};
   if(kind==='tags[]'||kind==='categories[]'){
    related.set(key,t);
    if(s.history>0)history.set(key,{...t,weight:Math.min(weight,s.history)});
    if(s.saved>0)saved.set(key,{...t,weight:Math.min(weight,s.saved)});
   }else if(kind==='stars[]')stars.set(key,t);
   if(person)people.set(key,{person,weight});
  }
  return {saved,history,related,stars,people,signals,seen,follows,weights,
   topics:topics.filter(value=>related.has('tags[]'+canonical(value)))};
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
  const w=ctx.weights;
  const qOf=(k,def)=>Number.isFinite(Number(w[k]))?Math.max(0,Math.min(10,Math.round(Number(w[k])))):def;
  const freshSorts=['weekly','newest','featured','relevance'];
  function topic(map,reason,quota,salt=0){
   if(quota<=0)return;
   const filtered=new Map([...map].filter(([key,t])=>(ctx.related.get(key)?.weight??t.weight??0)>0&&!blocks.tags.includes(canonical(t.value))));
   const tag=pick(filtered,used);
   if(tag)jobs.push({args:{kind:tag.kind,value:tag.value,sort:freshSorts[(index+salt)%freshSorts.length],page:1+index%10,...p},reason:(tag.reason||reason)+' · '+tag.value,quota});
  }
  const histQ=qOf('history',7);
  if(histQ>=4){
   topic(ctx.history,'观看兴趣',Math.ceil(histQ/2),0);
   topic(ctx.history,'观看兴趣',Math.floor(histQ/2),1);
  }else topic(ctx.history,'观看兴趣',histQ,0);
  topic(ctx.saved,'收藏相似',qOf('saved',6),2);
  const followQ=qOf('follow',5);
  const allowedFollow=ctx.follows;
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
   jobs.push({args:{q,sort:['weekly','newest','featured'][exploreIndex%3],page:1+Math.floor(exploreIndex/3)%50,...p},reason:'探索新内容',quota:exploreQ||2,explore:true});
  }
  return jobs;
 }
 function scoreItem(item,ctx,now){
  const raw=item.raw||{},rows=features(item);
  const source=owner(raw);
  const person=rows.find(t=>t.person?.author);
  const author=person?.key||source?.profile||canonical(source?.value||'');
  const primaryTag=rows.find(t=>t.kind==='tags[]'||t.kind==='categories[]')?.key||'';
  let score=0,best=0,reason='',wordScore=0;
  for(const {key,kind,value} of rows){
   const signal=ctx.signals.get(key);
   if(!signal)continue;
   if(key.startsWith('word:')){wordScore+=signal.weight;continue}
   const points=signal.weight;
   score+=points;
   if(points>best){
    best=points;
    const detail=kind==='stars[]'||signal.reason==='观看兴趣'||signal.reason==='自选兴趣';
    reason=signal.reason+(detail&&value?' · '+value:'');
   }
  }
  // Several overlapping words must not outweigh explicit feedback by themselves.
  score+=Math.max(-3,Math.min(3,wordScore));
  if(!reason&&wordScore>0)reason='标题相似';
  const title=canonical(item.title||'');
  const topic=ctx.topics.find(t=>title.includes(canonical(t))||rows.some(r=>r.kind&&canonical(r.value)===canonical(t)));
  if(topic){
   if(!rows.some(r=>r.key==='tags[]'+canonical(topic)))score+=ctx.weights.related*2;
   reason='自选兴趣 · '+topic;
  }
  const followed=ctx.follows.find(f=>{
   if(sites.get().capabilities?.localRanking)return rows.some(t=>t.person&&matchesSiteFollow(t.person,f));
   if(f.profile)return f.profile===source?.profile;
   return f.author?canonical(f.value)===canonical(source?.value||''):rows.some(r=>r.kind==='stars[]'&&canonical(r.value)===canonical(f.value));
  });
  if(followed){
   score+=ctx.weights.follow*2;
   reason='已关注 · '+followed.value;
  }
  const affinity=score,negative=score<0;
  const age=(now-Date.parse(String(raw.publish_date||'').replace(' ','T')))/86400000;
  if(age>=0&&age<=730)score+=age<=365?2.5:1;
  if(Number(raw.rating)>=85)score+=1.5;
  return {item,id:keyOf(item.page),dk:dedupOf(item),author,primaryTag,score,affinity,negative,reason:negative?'':reason};
 }
 function mix(groups,ctx){
  const used=new Set(),out=[],authors=new Map(),tagCounts=new Map();
  const now=Date.now();
  let lastAuthor='',lastTag='';
  for(const group of groups){
   group.pool=group.items.map(i=>scoreItem(i,ctx,now)).sort((a,b)=>b.score-a.score);
   group.taken=0;
  }
  // Prefer non-adjacent, diverse candidates across ALL lanes. Relax the caps
  // only to fill an otherwise sparse batch. A downranked match comes last.
  while(out.length<size){
   let best=null,choice;
   for(let pass=0;pass<5&&!best;pass++){
    for(const g of groups){
     const candidate=g.pool.find(c=>{
      if(used.has(c.id)||used.has(c.dk)||pass<4&&c.negative)return false;
      if(pass<2&&((authors.get(c.author)||0)>=2||(tagCounts.get(c.primaryTag)||0)>=3))return false;
      if(pass%2===0&&pass<4&&(c.author&&c.author===lastAuthor||c.primaryTag&&c.primaryTag===lastTag))return false;
      return true;
     });
     if(!candidate)continue;
     const priority=(g.taken+1)/g.quota,prev=best&&(best.taken+1)/best.quota;
     if(!best||priority<prev||priority===prev&&candidate.score>choice.score){best=g;choice=candidate}
    }
   }
   if(!best)break;
   best.taken++;used.add(choice.id);used.add(choice.dk);
   if(choice.author)authors.set(choice.author,(authors.get(choice.author)||0)+1);
   if(choice.primaryTag)tagCounts.set(choice.primaryTag,(tagCounts.get(choice.primaryTag)||0)+1);
   lastAuthor=choice.author;lastTag=choice.primaryTag;
   out.push({...choice.item,reason:choice.reason||best.reason});
  }
  return out;
 }
 // A listing is already scoped to the requested category, tag or search.
 // Sparse card metadata is a reason to look up details, never to drop a result.
 const topicWeights={tag:14,partial:9,title:10,token:3,interestCap:6};
 function rankTopicItems(rawItems,topic,ctx){
  const now=Date.now();
  const w=topicWeights;
  const pool=rawItems.map((item,idx)=>{
   const raw=item.raw||{};
   const match=topic.match(item.title,[...names(raw,'tags[]'),...names(raw,'categories[]')]);
   let score=(match.exact?w.tag:match.partial?w.partial:0)+(match.inTitle?w.title:0)+match.hits*w.token;
   if(ctx){
    const {affinity}=scoreItem(item,ctx,now);
    score+=w.interestCap*affinity/(w.interestCap+Math.abs(affinity));
   }
   const age=(now-Date.parse(String(raw.publish_date||'').replace(' ','T')))/86400000;
   if(age>=0&&age<=730)score+=age<=180?2:age<=365?1.2:0.5;
   if(Number(raw.rating)>=85)score+=1.2;
   if(Number.isFinite(item.views)&&item.views>0)score+=Math.min(1.5,Math.log10(item.views+1)*0.25);
   const author=canonical(owner(raw)?.value||'');
   return {item,score,idx,author};
  });
  pool.sort((a,b)=>b.score-a.score||a.idx-b.idx);
  const out=[];
  let lastAuthor='';
  while(pool.length&&out.length<size){
   const idx=pool.findIndex(c=>!c.author||c.author!==lastAuthor);
   const [pick]=pool.splice(Math.max(idx,0),1);
   lastAuthor=pick.author;
   out.push(pick.item);
  }
  return {selected:out,pending:pool.map(c=>c.item)};
 }
 function rememberShown(items){
  if(prefs.private)return;
  const fresh=items.map(i=>keyOf(i.page)).filter(id=>!seenRecs.includes(id));
  if(!fresh.length)return;
  seenRecs=[...new Set([...fresh,...seenRecs])].slice(0,500);
  clearTimeout(saveSeenTimer);
  saveSeenTimer=setTimeout(()=>{if(typeof persist==='function')persist()},1500);
 }
 async function batch({order,n,personal,topic='',personTab=null,q,period='',action,previous,signal,trace=[],backgroundDetails=true}){
  const live=sites.capture(),site=sites.get(),local=!!site.capabilities?.localRanking;
  const jav=site.id==='jable'||site.id==='missav';
  const topicTerm=typeof topic==='string'?topic.trim():'';
  const pinnedPerson=personTab&&personTab.profile&&(personTab.site||site.id)===site.id?personTab:null;
  const customMode=!!(topicTerm||pinnedPerson);
  const wasRecording=recording,wasPrivate=prefs.private;
  const maFilter=site.id==='missav'&&typeof advFilter!=='undefined'?((advFilter.version||'')+'|'+(advFilter.cast||'')):'';
  const key=JSON.stringify([site.id,pinnedPerson?'person:'+pinnedPerson.profile:topicTerm?'topic:'+topicTerm.toLowerCase():personal?'personal':order,prefs.mode,prefs.hideMM,prefs.hideFF,prefs.private,local?'':period,maFilter,(personal||customMode)&&recording]);
  if(signal.aborted||personal&&!customMode&&wasPrivate)throw new DOMException('已取消','AbortError');
  let state=sessions.get(key);
  if(!state){
   if(sessions.size>=12)sessions.delete(sessions.keys().next().value);
   state={cursor:0,history:[],pages:new Map()};sessions.set(key,state);
  }
  const old=state.pages.get(n);
  if(old&&(action==='prev'||action==='next'))return old;
  const start=state.cursor;
  const current=()=>live()&&!signal.aborted&&sessions.get(key)===state&&state.cursor===start&&prefs.private===wasPrivate&&
   (!personal||wasRecording===recording)&&(typeof sites.allowed!=='function'||sites.allowed(site.id));
  const blocked=new Set(state.history.flat());
  const blockedKeys=wasPrivate||customMode?new Set():personal?new Set(seenRecs):priorSeen;
  for(const i of previous?.all||[]){blocked.add(keyOf(i.page));blocked.add(dedupOf(i))}
  if(!wasPrivate)for(const id of mutedIds)blocked.add(id);
  const ctx=!wasPrivate&&(personal&&!customMode||topicTerm&&!pinnedPerson)?interests():null;
  let error,limited=false,received=false,advance=1,requests=0,filtered=0;
  const seenFallback=[],categoryKeywords=new Set();
  const deadline=Date.now()+(jav?90000:24000);
  async function fetchGroup(job){
   if(!personal&&!customMode)return readGroup(job,signal);
   const ctrl=new AbortController(),abort=()=>ctrl.abort();
   if(!current()||limited||Date.now()>=deadline)return {...job,items:[]};
   personalRequests.add(ctrl);
   signal.addEventListener('abort',abort);
   const timer=setTimeout(abort,Math.min(job.catalog?4500:jav?45000:8500,deadline-Date.now()));
   try{return await readGroup(job,ctrl.signal)}
   finally{personalRequests.delete(ctrl);clearTimeout(timer);signal.removeEventListener('abort',abort)}
  }
  async function readGroup(job,signal){
   const group={...job,items:[]};
   if(!current()||signal.aborted||limited)return group;
   try{
    let items;
    requests++;
    if(job.catalog){
     const data=await site.getCategories(signal);
     if(data?.error)throw Error(String(data.error));
     if(current()&&!signal.aborted)group.data=data;
     return group;
    }else if(job.publisher&&typeof site.publisherPage==='function'){
     items=(await site.publisherPage(job.publisher,job.args.page||1,signal,trace)).items;
    }else if(job.ref){
     const ref=followedProfile(job.ref);
     if(!ref)return group;
     items=(await getProfilePage(ref,job.args.page,signal,trace)).items;
    }else{
     const data=await readList(job.args,signal,trace);
     if(!current()||signal.aborted)return group;
     items=normalize(data);
     if(topicTerm){
      group.count=items.length;
      group.hasMore=data.hasMore;
      if(!wasPrivate&&window.pgoTopicMeta)items=window.pgoTopicMeta.enrich(site,items);
     }
     // Keep listing-level categories with this batch, separate from per-video tags.
     if(local&&Array.isArray(data.categoryKeywords))for(const label of data.categoryKeywords)categoryKeywords.add(label);
    }
    if(!current()||signal.aborted)return group;
    received=true;
    const unique=new Set();
    for(const item of items){
     if(!item?.page||!sites.belongs(item)||site.removed?.has(item.siteId))continue;
     if(job.accept&&!job.accept(item)||job.author&&!job.ref&&!matches(item.raw,job.author))continue;
     const id=keyOf(item.page),dk=dedupOf(item);
     if(unique.has(id)||unique.has(dk)||blocked.has(id)||blocked.has(dk)||(!customMode&&ctx?.seen.has(id))){filtered++;continue}
     unique.add(id);unique.add(dk);
     // Keep the ranked page intact. Duration, date and HD can change without a new request.
     if(hiddenByPreference(item.raw)||isBlocked(item)||(typeof hiddenByMissavVersion==='function'&&hiddenByMissavVersion(item)))continue;
     if(blockedKeys.has(id)){
      filtered++;
      // Normal PH browsing may revisit older pages. Personal recommendations never pad with them.
      if(!personal&&seenFallback.length<size&&!seenFallback.some(x=>keyOf(x.page)===id))seenFallback.push(item);
     }else group.items.push(item);
    }
   }catch(e){
    if(/429|限流|拒绝访问|验证/.test(e.message))limited=true;
    if(!job.catalog||limited)error=e;
   }
   return group;
  }
  let items=[],nextTopic;
  const p=period?{period}:{};
  if(pinnedPerson){
   const pg=1+start%999;
   const reason=(pinnedPerson.label||'关注')+' · '+pinnedPerson.value;
   let group={items:[],reason};
   if(site.id==='ph'){
    group=await fetchGroup({ref:pinnedPerson,args:{site:site.id,page:pg},reason,quota:size});
   }else if(site.id==='eporner'&&pinnedPerson.role==='performer'&&typeof site.performerPage==='function'){
    try{
     requests++;
     const res=await site.performerPage(pinnedPerson,pg,signal,trace);
     if(current()&&!signal.aborted){received=true;group.items=(res.items||[]).filter(i=>!blocked.has(keyOf(i.page))&&!blocked.has(dedupOf(i))&&!hiddenByPreference(i.raw)&&!isBlocked(i))}
    }catch(e){error=e}
   }else{
    group=await fetchGroup({publisher:pinnedPerson,args:{site:site.id,page:pg},reason,quota:size});
   }
   if(!current())throw new DOMException('已取消','AbortError');
   const seenDk=new Set();
   items=[];
   for(const it of group.items){
    const dk=dedupOf(it);
    if(seenDk.has(dk))continue;
    seenDk.add(dk);
    items.push({...it,reason});
    if(items.length>=size)break;
   }
   trace.push('钉选主页「'+pinnedPerson.value+'」· 出选 '+items.length+' 条');
  }else if(topicTerm){
   const sources=window.pgoTopicSources,topic=sources.describe(site,topicTerm);
   let routes=state.topic?.routes.map(r=>({...r})),turn=state.topic?.turn||0;
   if(!routes||!state.topic.pending.length&&routes.every(r=>r.page>999)&&['open','refresh'].includes(action)){
    const slug=await sources.resolve(site,topic,async()=>(await fetchGroup({catalog:true})).data);
    routes=sources.plan(site,topic,slug);
    turn=0;
   }
   // Drain the tail of the previous source page first. Otherwise popular results
   // from every new page could indefinitely displace cards with sparse metadata.
   let pending=state.topic?.pending||[];
   if(!wasPrivate&&window.pgoTopicMeta)pending=window.pgoTopicMeta.enrich(site,pending);
   pending=pending.filter(item=>{
    const id=keyOf(item.page),dk=dedupOf(item);
    if(blocked.has(id)||blocked.has(dk)||!sites.belongs(item)||site.removed?.has(item.siteId)||
       hiddenByPreference(item.raw)||isBlocked(item)||typeof hiddenByMissavVersion==='function'&&hiddenByMissavVersion(item))return false;
    blocked.add(id);blocked.add(dk);
    return true;
   });
   const prior=rankTopicItems(pending,topic,ctx);
   const tried=new Set();
   let fresh=[];
   const attempts=jav?2:3;
   for(let i=0;prior.selected.length<size&&!fresh.length&&i<attempts&&!limited&&current();i++){
    const route=sources.next(routes,turn,tried);
    if(!route)break;
    const args={site:site.id,...route.args,page:route.page,sort:topic.sort,...p};
    const group=await fetchGroup({args});
    if(!current())throw new DOMException('已取消','AbortError');
    const source=args.kind==='categories[]'?'分类':args.kind?'标签':args.q===topicTerm?'关键词':'同义词';
    trace.push('主题'+source+' 第 '+args.page+' 页 · 可用 '+group.items.length+' 条');
    // A full page of duplicates can otherwise consume the entire retry budget.
    if(group.count===undefined){tried.add(route);continue}
    if(!group.items.length&&routes.some(r=>r!==route&&r.page<=999&&!tried.has(r)))tried.add(route);
    route.page=group.hasMore===false||!group.count&&group.hasMore!==true?1000:route.page+1;
    if(args.q)turn++;
    fresh=group.items;
   }
   if(!current())throw new DOMException('已取消','AbortError');
   const ranked=rankTopicItems(fresh,topic,ctx);
   const space=size-prior.selected.length;
   items=[...prior.selected,...ranked.selected.slice(0,space)].map(item=>({...item,reason:'主题 · '+topicTerm}));
   nextTopic={routes,turn,pending:[...prior.pending,...ranked.selected.slice(space),...ranked.pending]};
   trace.push('主题排序 · 上批续接 '+prior.selected.length+' 条 · 本批 '+items.length+' 条 · 待展示 '+nextTopic.pending.length+' 条');
  }else if(personal){
   const index=start;
   const jobs=local?planPortalCandidates({site,ctx,index,exploreStep,weights:ctx.weights,following:ctx.follows,customTags:ctx.topics}):plan(ctx,index,q,period);
   const groups=[];
   if(!local&&jobs.at(-1)?.explore)jobs.unshift(jobs.pop());
   // EP, Jable and MissAV serialize requests to avoid Cloudflare / rate limits.
   const width=['eporner','jable','missav'].includes(site.id)?1:3;
   for(let i=0;i<jobs.length&&current()&&!limited;i+=width){
    groups.push(...await Promise.all(jobs.slice(i,i+width).map(fetchGroup)));
   }
   const available=new Set(groups.flatMap(g=>g.items.map(item=>keyOf(item.page))));
   if(available.size<size&&!limited&&current()){
    const fallback=local?(jobs.length<3&&portalFallback({site,index,exploreStep,jobs,weights:ctx.weights})):
     (ctx.weights.explore&&{args:{q,sort:start%3===1?'weekly':'newest',page:1+start%50,...p},reason:'探索新内容',quota:ctx.weights.explore});
    if(fallback)groups.push(await fetchGroup(fallback));
   }
   if(!current())throw new DOMException('已取消','AbortError');
   items=mix(groups,ctx);
   if(local&&received&&!limited)exploreStep=(exploreStep+groups.filter(g=>g.explore).length)%(site.id==='xv'?1999:2997);
   trace.push('智能推荐 '+requests+' 路 · 命中 '+groups.filter(g=>g.items.length).length+' 路 · 已看或重复 '+filtered+' 次 · 出选 '+items.length+' 条');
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
  if(!current())throw new DOMException('已取消','AbortError');
  if(!items.length&&!received&&error)throw error;
  if(nextTopic){
   state.topic=nextTopic;
   if(backgroundDetails&&!wasPrivate&&!limited&&items.length)window.pgoTopicMeta?.schedule(site,[...nextTopic.pending,...items],signal);
  }
  state.cursor+=advance;
  if(!items.length){
   if(error&&(!received||limited))throw error;
   throw Error('暂时没有符合条件的新视频，请稍后再试');
  }
  const freshKeys=[...new Set(items.flatMap(i=>[keyOf(i.page),dedupOf(i)]))];
  state.history.push(freshKeys);if(state.history.length>12)state.history.shift();
  if(!customMode)rememberShown(typeof hiddenByAdvancedFilter==='function'?items.filter(i=>!hiddenByAdvancedFilter(i)):items);
  const result={all:items,batch:true,personal,topic:topicTerm||'',personId:pinnedPerson?.profile||'',n,order,hasMore:true,fallback:trace.includes('切换至最新发布')};
  if(nextTopic)result.hasMore=!!nextTopic.pending.length||nextTopic.routes.some(route=>route.page<=999);
  if(categoryKeywords.size)result.categoryKeywords=[...categoryKeywords];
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
  setMuted([]);sessions.clear();persist();notify('已清空');
 };
 async function checkFollowingUpdates(onProgress){
  if(prefs.private||!following.length)return {items:[],newCount:0,checked:0,limited:false};
  const targets=following.filter(f=>!blocks.authors.includes(canonical(f.value))).slice(0,8);
  const out=[],seen=new Set();
  let checked=0,newCount=0,limited=false;
  const ctrl=new AbortController(),sameSite=sites.capture(),release=sites.track(ctrl);
  const live=()=>sameSite()&&!prefs.private&&!ctrl.signal.aborted;
  personalRequests.add(ctrl);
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
  if(!live())return {items:[],newCount:0,checked:0,limited:false};
  out.sort((a,b)=>(b.isNew?1:0)-(a.isNew?1:0));
  if(typeof persist==='function')persist();
  return {items:out,newCount,checked,limited};
  }finally{personalRequests.delete(ctrl);release()}
 }
 function privacy(){
  reset.hidden=prefs.private;
  if(prefs.private||!recording)window.pgoVideo?.forget();
  if(lastPrivate!==prefs.private||lastRecording!==undefined&&lastRecording!==recording){
   sessions.clear();
   window.pgoTopicMeta?.clear();
   window.pgoTopicSources?.clear();
   for(const ctrl of personalRequests)ctrl.abort();
  }
  lastPrivate=prefs.private;lastRecording=recording;
 }
 return {batch,decorate,privacy,clearSessions:()=>sessions.clear(),leaveSite(){clearTimeout(saveSeenTimer);window.pgoTopicMeta?.cancel()},reset:()=>{sessions.clear();window.pgoTopicMeta?.clear();seenRecs=[];priorSeen.clear();exploreStep=0},snapshot:()=>muted,
  isLiked,toggleLike,dislike,relatedPortal,likedCount:()=>liked.length,clearLikes:()=>{setLiked([]);sessions.clear();if(typeof persist==='function')persist()},
  getProfile:()=>{
   if(prefs.private)return {topTags:[],topStars:[],customTags:[]};
   const ctx=interests();
   const topTags=[...ctx.related.values()].filter(t=>t.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,14);
   const topStars=[...ctx.stars.values()].filter(t=>t.weight>0).sort((a,b)=>b.weight-a.weight).slice(0,6);
   return {topTags,topStars,customTags:[...customTags]};
  },
  muteProfileTag:key=>{if(key&&!mutedTags.includes(key)){mutedTags=[key,...mutedTags].slice(0,100);sessions.clear();if(typeof persist==='function')persist()}},
  addCustomTag:val=>{const s=String(val||'').trim();if(!s||s.length>60||customTags.some(x=>canonical(x)===canonical(s)))return false;customTags=[s,...customTags].slice(0,30);sessions.clear();if(typeof persist==='function')persist();return true},
  removeCustomTag:val=>{customTags=customTags.filter(x=>x!==val);sessions.clear();if(typeof persist==='function')persist()},
  isBlocked,addBlock,removeBlock,blockPerson,profileBlock,portalPeople,getBlocks:()=>({authors:[...blocks.authors],tags:[...blocks.tags],keywords:[...blocks.keywords],profiles:[...blocks.profiles]}),
  seenCount:()=>seenRecs.length,rememberShown,checkFollowingUpdates,
  snapshotV2:()=>({seen:seenRecs.slice(0,500),exploreStep,blocks,followSeen,liked:liked.slice(0,200),customTags:customTags.slice(0,30),mutedTags:mutedTags.slice(0,100)}),
  restoreV2:data=>{
   exploreStep=Number.isInteger(data?.exploreStep)&&data.exploreStep>=0&&data.exploreStep<2997?data.exploreStep:0;
   seenRecs=Array.isArray(data?.seen)?data.seen.filter(s=>typeof s==='string'&&s.length<=120).slice(0,500):[];
   const legacyKey=k=>typeof k==='string'&&/^[-\w]{4,100}$/.test(k)?'ph:'+k:k;
   seenRecs=[...new Set(seenRecs.map(legacyKey).filter(k=>k.startsWith(sites.get().id+':')))];
   priorSeen=new Set(seenRecs);
   const cleanList=a=>Array.isArray(a)?[...new Set(a.filter(s=>typeof s==='string'&&s.trim()&&s.length<=80).map(s=>s.trim()))].slice(0,100):[];
   const profiles=Array.isArray(data?.blocks?.profiles)?[...new Set(data.blocks.profiles.filter(profileBlock))].slice(0,100):[];
   blocks={authors:cleanList(data?.blocks?.authors),tags:cleanList(data?.blocks?.tags),keywords:cleanList(data?.blocks?.keywords),profiles};
   followSeen=data?.followSeen&&typeof data.followSeen==='object'&&!Array.isArray(data.followSeen)?{...data.followSeen}:{};
   followSeen=Object.fromEntries(Object.entries(followSeen).map(([k,v])=>[/^(profile|author|star):/.test(k)?'ph:'+k:k,legacyKey(v)]));
   setLiked(restoreFeedback(data?.liked,false));
   customTags=cleanList(data?.customTags).slice(0,30);
   mutedTags=cleanList(data?.mutedTags).slice(0,100);
  },
  restore:data=>setMuted(restoreFeedback(data,true))};
})();
