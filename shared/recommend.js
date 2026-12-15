// Session-only batches. Persist only explicit feedback and opt-in playback metrics.
window.pgoRecs=(()=>{
 const sessions=new Map(),size=24;
 let muted=[],lastPrivate=false;
 const labels=v=>['tags[]','categories[]'].flatMap(kind=>names(v,kind).slice(0,8).map(value=>({kind,value,key:kind+canonical(value)})));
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
  function topic(map,reason,quota){
   const tag=pick(new Map([...map].filter(([key])=>(ctx.related.get(key)?.weight||0)>0)),used);
   if(tag)jobs.push({args:{kind:tag.kind,value:tag.value,sort:'relevance',page:1+index%10,...p},reason:reason+' · '+tag.value,quota});
  }
  topic(ctx.history,'观看兴趣',7);
  topic(ctx.saved,'收藏相似',6);
  if(following.length){
   const f=following[index%following.length];
   const page=1+Math.floor(index/(following.length*3))%10;
   const args=f.author?{q:f.value}:{kind:'stars[]',value:f.value};
   jobs.push({ref:f.profile?f:null,args:{...args,sort:'newest',page,...p},author:f,reason:'关注 · '+f.value,quota:5});
  }
  topic(ctx.related,'相关主题',4);
  jobs.push({args:{q,sort:['weekly','newest','featured'][index%3],page:1+Math.floor(index/3)%50,...p},reason:'探索',quota:2});
  return jobs;
 }
 function mix(groups,ctx){
  const used=new Set(),out=[],authors=new Map();
  for(const group of groups){
   group.pool=group.items.map(item=>{
    let score=0;
    for(const {key} of labels(item.raw))score+=(ctx.related.get(key)?.weight||0)-(ctx.avoided.get(key)||0)*3;
    const author=canonical(owner(item.raw)?.value||'');
    return {item,author,score:score+Math.random()*2};
   }).sort((a,b)=>b.score-a.score);
   group.taken=0;
  }
  // Weighted interleaving redistributes slots when a source runs out.
  for(const relaxed of [false,true]){
   while(out.length<size){
    let best=null,choice;
    for(const g of groups){
     const candidate=g.pool.find(c=>!used.has(c.item.page)&&(relaxed||!c.author||(authors.get(c.author)||0)<5));
     if(candidate&&(!best||(g.taken+1)/g.quota<(best.taken+1)/best.quota)){best=g;choice=candidate}
    }
    if(!best)break;
    best.taken++;used.add(choice.item.page);
    if(choice.author)authors.set(choice.author,(authors.get(choice.author)||0)+1);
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
  for(const i of previous?.all||[])blocked.add(i.page);
  if(!prefs.private)for(const m of muted)blocked.add(m.page);
  const ctx=personal?interests():null;
  const start=state.cursor;
  let error,limited=false,received=false,advance=1;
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
    group.items=items.filter(i=>!blocked.has(i.page)&&!ctx?.seen.has(i.page)&&!hiddenByPreference(i.raw)&&!(typeof hiddenByAdvancedFilter==='function'&&hiddenByAdvancedFilter(i)));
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
  if(signal.aborted)throw new DOMException('请求超时','AbortError');
  if(!items.length&&!received&&error)throw error;
  state.cursor+=advance;
  if(!items.length){
   if(error)throw error;
   throw Error('暂时没有符合条件的新视频，请稍后再试');
  }
  state.history.push(items.map(i=>i.page));if(state.history.length>12)state.history.shift();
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
  muted=[];sessions.clear();persist();notify('已清空');
 };
 function privacy(){
  reset.hidden=prefs.private;
  if(prefs.private||!recording)window.pgoVideo?.forget();
  if(lastPrivate!==prefs.private){sessions.clear();lastPrivate=prefs.private}
 }
 return {batch,decorate,privacy,reset:()=>sessions.clear(),snapshot:()=>muted,
  restore:data=>{muted=Array.isArray(data)?data.filter(m=>m?.page&&Array.isArray(m.keys)).slice(0,200):[]}};
})();
