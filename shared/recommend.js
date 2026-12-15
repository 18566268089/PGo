// Session-only batches. Persist only explicit feedback and opt-in playback metrics.
window.pgoRecs=(()=>{
 const sessions=new Map(),size=24;
 let muted=[],seenRecs=[],priorSeen=new Set(),blocks={authors:[],tags:[],keywords:[]},followSeen={},lastPrivate=false,saveSeenTimer=0;
 const keyOf=page=>{try{return new URL(page).searchParams.get('viewkey')||page}catch{return page}};
 const labels=v=>['tags[]','categories[]'].flatMap(kind=>names(v,kind).slice(0,8).map(value=>({kind,value,key:kind+canonical(value)})));
 function isBlocked(item){
  if(prefs.private||!item)return false;
  const raw=item.raw||{};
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
  if(!['authors','tags','keywords'].includes(kind))return;
  blocks[kind]=blocks[kind].filter(x=>x!==val);
  sessions.clear();
  if(typeof persist==='function')persist();
 }
 function interests(){
  const saved=new Map(),history=new Map(),related=new Map(),avoided=new Map(),seen=new Set();
  function add(map,raw,weight){
   for(const t of labels(raw)){
    const prev=map.get(t.key)?.weight||0;
    map.set(t.key,{...t,weight:prev+weight});
   }
  }
  for(const folder of folders)for(const item of folder.items){
   if(seen.has(item.page))continue;
   seen.add(item.page);add(saved,item.raw,1);
  }
  if(recording)for(const item of recent){
   seen.add(item.page);
   const m=item.watch;
   if(!m)continue;
   const decay=2**(-Math.max(0,Date.now()-item.at)/2592000000);
   const weight=Math.min(m.ms/60000,4)+3*m.ratio+Math.min(3,m.views)-2*m.skips;
   add(history,item.raw,weight*decay);
  }
  for(const m of muted)for(const key of m.keys)avoided.set(key,(avoided.get(key)||0)+1);
  for(const t of [...saved.values(),...history.values()]){
   const weight=(saved.get(t.key)?.weight||0)+(history.get(t.key)?.weight||0)-2*(avoided.get(t.key)||0);
   related.set(t.key,{...t,weight});
  }
  return {saved,history,related,avoided,seen};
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
  function topic(map,reason,quota){
   if(quota<=0)return;
   const filtered=new Map([...map].filter(([key,t])=>(ctx.related.get(key)?.weight||0)>0&&!blocks.tags.includes(canonical(t.value))));
   const tag=pick(filtered,used);
   if(tag)jobs.push({args:{kind:tag.kind,value:tag.value,sort:'relevance',page:1+index%10,...p},reason:reason+' · '+tag.value,quota});
  }
  topic(ctx.history,'观看兴趣',qOf('history',7));
  topic(ctx.saved,'收藏相似',qOf('saved',6));
  const followQ=qOf('follow',5);
  const allowedFollow=following.filter(f=>!blocks.authors.includes(canonical(f.value)));
  if(followQ>0&&allowedFollow.length){
   const f=allowedFollow[index%allowedFollow.length];
   const page=1+Math.floor(index/(allowedFollow.length*3))%10;
   const args=f.author?{q:f.value}:{kind:'stars[]',value:f.value};
   jobs.push({ref:f.profile?f:null,args:{...args,sort:'newest',page,...p},author:f,reason:'关注 · '+f.value,quota:followQ});
  }
  topic(ctx.related,'相关主题',qOf('related',4));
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
  for(const group of groups){
   group.pool=group.items.map(item=>{
    let score=0;
    const itemLabels=labels(item.raw);
    for(const {key} of itemLabels)score+=(ctx.related.get(key)?.weight||0)-(ctx.avoided.get(key)||0)*3;
    const author=canonical(owner(item.raw)?.value||'');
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
  const key=JSON.stringify([personal?'personal':order,prefs.mode,prefs.hideMM,prefs.hideFF,prefs.private,period]);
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
     const ref=profileRef('https://www.pornhub.com/'+job.ref.profile);
     if(!ref)return group;
     items=(await getProfilePage(ref,job.args.page,signal,trace)).items;
    }else{
     const data=await readList(job.args,signal,trace);
     items=normalize(data);
     if(job.author)items=items.filter(i=>matches(i.raw,job.author));
    }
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
  if(signal.aborted)throw new DOMException('请求超时','AbortError');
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
   muted=[{page:item.page,keys:labels(item.raw).map(t=>t.key)},...muted.filter(m=>m.page!==item.page)].slice(0,200);
   for(const state of sessions.values())for(const p of state.pages.values())p.all=p.all.filter(i=>i.page!==item.page);
   if(homeCache)homeCache.all=homeCache.all.filter(i=>i.page!==item.page);
   tile.remove();window.desktopUI?.home(homeCache?.all||[]);persist();notify('已隐藏，可在设置中清空不感兴趣记录');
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
  const ctrl=new AbortController();
  for(let i=0;i<targets.length&&!limited;i+=2){
   const wave=targets.slice(i,i+2);
   await Promise.all(wave.map(async f=>{
    const pk=personKey(f),prevLatest=followSeen[pk]||'';
    try{
     let list=[];
     if(f.profile){
      const ref=profileRef('https://www.pornhub.com/'+f.profile);
      if(ref)list=(await getProfilePage(ref,1,ctrl.signal,[])).items;
     }else{
      const args=f.author?{q:f.value,sort:'newest',page:1}:{kind:'stars[]',value:f.value,sort:'newest',page:1};
      const data=await readList(args,ctrl.signal,[]);
      list=normalize(data).filter(x=>matches(x.raw,f));
     }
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
    onProgress?.(checked,targets.length);
   }));
   if(i+2<targets.length&&!limited)await new Promise(r=>setTimeout(r,350));
  }
  out.sort((a,b)=>(b.isNew?1:0)-(a.isNew?1:0));
  if(typeof persist==='function')persist();
  return {items:out,newCount,checked,limited};
 }
 function privacy(){
  reset.hidden=prefs.private;
  if(prefs.private||!recording)window.pgoVideo?.forget();
  if(lastPrivate!==prefs.private){sessions.clear();lastPrivate=prefs.private}
 }
 return {batch,decorate,privacy,reset:()=>{sessions.clear();seenRecs=[];priorSeen.clear()},snapshot:()=>muted,
  isBlocked,addBlock,removeBlock,getBlocks:()=>({authors:[...blocks.authors],tags:[...blocks.tags],keywords:[...blocks.keywords]}),
  seenCount:()=>seenRecs.length,checkFollowingUpdates,
  snapshotV2:()=>({seen:seenRecs.slice(0,500),blocks,followSeen}),
  restoreV2:data=>{
   seenRecs=Array.isArray(data?.seen)?data.seen.filter(s=>typeof s==='string'&&s.length<=120).slice(0,500):[];
   priorSeen=new Set(seenRecs);
   const cleanList=a=>Array.isArray(a)?[...new Set(a.filter(s=>typeof s==='string'&&s.trim()&&s.length<=80).map(s=>s.trim()))].slice(0,100):[];
   blocks={authors:cleanList(data?.blocks?.authors),tags:cleanList(data?.blocks?.tags),keywords:cleanList(data?.blocks?.keywords)};
   followSeen=data?.followSeen&&typeof data.followSeen==='object'&&!Array.isArray(data.followSeen)?{...data.followSeen}:{};
  },
  restore:data=>{muted=Array.isArray(data)?data.filter(m=>m?.page&&Array.isArray(m.keys)).slice(0,200):[]}};
})();
