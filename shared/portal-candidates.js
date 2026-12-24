// EP and XV share a small request budget. All I/O still goes through readList
// so cancellation, disabled sites and the native route checks apply as usual.
function portalExplore(site,step,quota){
 const xv=site.id==='xv';
 // XV weekly page n+1 and newest page n resolve to the same /new/n.
 // Use its root once and then alternate the two distinct numbered routes.
 const sort=xv?(step===0?'weekly':step%2?'featured':'newest'):['weekly','newest','featured'][step%3];
 const page=xv?(step===0?1:1+Math.floor((step-1)/2)%999):1+Math.floor(step/3)%999;
 const reason={weekly:'首页探索',newest:'最新发现',featured:'精选探索'}[sort];
 return {args:{site:site.id,sort,page},quota,reason,explore:true};
}

function planPortalCandidates({site,ctx={},index=0,exploreStep,weights,following=[],customTags=[]}){
 const id=site.id;
 if(!['xv','eporner','jable','missav'].includes(id))return [];
 const lanes=[],used=new Set();
 // Only explicit short labels, public profile slugs and user-chosen terms
 // may leave the device. Titles and word fragments are local ranking signals.
 function term(value){
  if(typeof value!=='string')return '';
  const q=value.normalize('NFKC').trim().replace(/ +/g,' ');
  if(!q||q.length>80||!/\p{L}/u.test(q)||/[^\p{L}\p{M}\p{N} _+'’-]/u.test(q))return '';
  return id==='eporner'&&q.toLowerCase()==='all'?'':q;
 }
 function lane(weight,rows,make,{limit=12,sharedReason}={}){
  if(!weight)return;
  const entries=[],people=new Map();
  for(const row of rows){
   const entry=make(row);
   if(!entry)continue;
   const key=canonical(entry.query);
   // A channel and a profile may have the same slug. A single search can
   // cover both, but its result must match one of the actual identities.
   if(entry.accept&&people.has(key)){
    const {target,checks}=people.get(key);
    checks.push(entry.accept);
    target.accept=item=>checks.some(test=>test(item));
    target.reason=sharedReason;
    continue;
   }
   if(used.has(key))continue;
   if(entry.accept)people.set(key,{target:entry,checks:[entry.accept]});
   used.add(key);entries.push(entry);
   if(entries.length===limit)break;
  }
  if(entries.length)lanes.push({weight,entries});
 }
 function topic(value,reason,kind){
  const query=term(value);
  if(!query)return;
  const slug=kind==='categories[]'&&['xv','jable','missav'].includes(id)&&site.categorySlug?.(query);
  const args=slug?{kind:'categories[]',value:slug}:{q:query};
  return {query,args,reason:reason+' · '+query};
 }
 const jav=id==='jable'||id==='missav';
 function person(row,follow){
  if(!row)return;
  const f=normalizeSiteFollow(id==='eporner'&&!row.site&&row.id!=null?
   {site:id,role:'performer',personId:row.id,url:row.url,value:row.name}:{...row,links:undefined});
  if(!f||f.site!==id)return;
  const cast=f.role==='performer';
  if(cast&&(id==='eporner'?!f.personId:!site.matchesPerformer))return;
  const reason=(follow?'关注':cast?(jav?'女优':'出演者'):'发布者')+' · '+f.value;
  if(jav){
   const accept=item=>item?.site===id&&(cast?site.matchesPerformer(item,f):site.matchesPublisher(item,f));
   return {query:f.profile,publisher:f,args:{site:id},reason,accept};
  }
  // A follow's display name can be a private alias, unrelated to the public profile.
  const slug=f.profile.split('/').pop();
  const query=term(cast?slug.replace(/[-_]/g,' '):slug);
  if(!query)return;
  function accept(item){
   if(item?.site!==id)return false;
   const raw=item.raw||item;
   if(cast)return id==='xv'?site.matchesPerformer(item,f):Array.isArray(raw.pornstars)&&raw.pornstars.some(p=>String(p.id)===f.personId);
   return id==='xv'?site.matchesPublisher(item,f):matchesSiteFollow(site.owner(raw),f);
  }
  return {query,args:{q:query},reason,accept};
 }
 const positive=map=>[...map?.values()||[]].filter(t=>t.weight>0).sort((a,b)=>b.weight-a.weight);
 lane(weights.related,customTags,value=>topic(value,'自选兴趣'),{limit:customTags.length});
 lane(weights.follow,following,f=>person(f,true),{limit:following.length,sharedReason:'关注'});
 for(const [key,label] of [['history','观看兴趣'],['saved','收藏相似'],['related','相关主题']]){
  lane(weights[key],positive(ctx[key]),t=>{
   if(t.site&&t.site!==id||t.kind!=='tags[]'&&t.kind!=='categories[]'||ctx.related?.get(t.key)?.weight<=0)return;
   return topic(t.value,t.reason||label,t.kind);
  });
 }
 lane(weights.related,positive(ctx.people),t=>person(t.person,false),{sharedReason:'相关人物'});

 // Rotate sources first and terms within each source second. A sparse
 // interest gets its first page even when first chosen on a later refresh.
 const jobs=[];
 if(!lanes.length){
  if(jav)return [portalExplore(site,exploreStep??index,weights.explore||1)];
  return [0,1].map(i=>portalExplore(site,(exploreStep??index*2)+i,weights.explore||1));
 }
 if(weights.explore)jobs.push(portalExplore(site,exploreStep??index,weights.explore));
 const count=jav?(weights.explore?1:Math.min(2,used.size)):Math.min(2,used.size);
 for(let i=0;i<count;i++){
  const cursor=index*count+i;
  const {weight,entries}=lanes[cursor%lanes.length];
  const turn=Math.floor(cursor/lanes.length);
  const {args,accept,reason,publisher}=entries[turn%entries.length];
  const page=1+Math.floor(turn/entries.length)%999;
  const quota=lanes.length===1?weight/count:weight;
  jobs.push({args:{site:id,...args,page,sort:'newest'},quota,reason,accept,publisher});
 }
 return jobs;
}

function portalFallback({site,index=0,exploreStep,jobs,weights}){
 const maVer=site.id==='missav'&&typeof advFilter!=='undefined'&&!!advFilter.version;
 if(jobs.length>=3||(site.id!=='eporner'&&site.id!=='xv'&&!maVer))return null;
 if(weights?.explore===0&&jobs.some(job=>!job.explore))return null;
 const used=jobs.filter(job=>job.explore);
 const step=exploreStep??index*Math.max(1,used.length);
 for(let i=0;i<=used.length;i++){
  const job=portalExplore(site,step+i,1);
  if(!used.some(({args})=>args.sort===job.args.sort&&args.page===job.args.page))return job;
 }
 return null;
}
