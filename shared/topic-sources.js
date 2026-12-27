// Public topic names only. Never send history, likes, follows or a renamed tab label.
window.pgoTopicSources=(()=>{
 // English, Chinese and Japanese search terms, followed by local spelling variants.
 // Match the whole topic so e.g. "outdoor cosplay" never expands to "outdoor".
 const groups=[
  ['cosplay','角色扮演','コスプレ','cos play','cos','cosplayer','コスプレイヤー'],
  ['uniform','制服','制服','uniforms'],
  ['black stockings','黑丝','黒ストッキング','黑絲','黑色丝袜','黑色絲襪','黒スト'],
  ['stockings','丝袜','ストッキング','絲襪'],
  ['maid','女仆','メイド','女僕'],
  ['kimono','和服','着物'],
  ['swimsuit','泳装','水着','泳裝','泳衣','swimwear'],
  ['glasses','眼镜','メガネ','眼鏡','めがね'],
  ['outdoor','户外','屋外','戶外','outdoors'],
  ['massage','按摩','マッサージ'],
  ['pov','第一视角','主観','第一視角','point of view'],
  ['amateur','素人','素人','amateurs'],
  ['japanese','日本','日本人','日系'],
  ['asian','亚洲','アジア','亞洲'],
  ['solo','单人','ソロ','單人'],
  ['dance','舞蹈','ダンス','dancing','跳舞'],
  ['fitness','健身','フィットネス']
 ];
 const norm=s=>canonical(String(s||'').normalize('NFKC'));
 const aliases=new Map(groups.flatMap(group=>group.map(name=>[norm(name),group])));
 // Short Latin names must be independent words. COS should not match "cost".
 function contains(text,word){
  if(!word)return false;
  if(!/^[a-z0-9]{1,3}$/.test(word))return text.includes(word);
  return text.split(/[^a-z0-9]+/).includes(word);
 }
 function describe(site,term){
  const needle=norm(term),group=aliases.get(needle);
  const terms=[...new Set([needle,...(group||[]).map(norm)])];
  const jp=site.id==='jable'||site.id==='missav';
  const queries=[term];
  if(group){
   if(needle==='cos')queries[0]=group[0];
   for(const i of (jp?[2,1,0]:[0,2,1])){
    if(!queries.some(q=>norm(q)===norm(group[i])))queries.push(group[i]);
   }
  }
  const tokens=needle.split(/\s+/).filter(t=>t.length>=2);
  function match(title,tags){
   const text=norm(title),labels=tags.map(norm).filter(Boolean);
   const exact=labels.some(label=>terms.includes(label));
   const partial=!exact&&labels.some(label=>terms.some(t=>contains(label,t)));
   const inTitle=terms.some(t=>contains(text,t));
   const hits=tokens.length>1?tokens.filter(t=>contains(text,t)||labels.some(label=>contains(label,t))).length:0;
   return {exact,partial,inTitle,hits};
  }
  return {terms,queries,match,tag:group?.[0]||term,sort:jp||site.id==='eporner'?'newest':'relevance'};
 }

 const catalogs=new Map();
 function category(site,topic){
  if(site.id==='eporner')return '';
  const index=catalogs.get(site.id);
  for(const term of topic.terms){
   if(index?.has(term)){
    if(index.get(term))return index.get(term);
    continue;
   }
   const slug=site.categorySlug?.(term);
   if(slug)return slug;
  }
  return '';
 }
 function indexCatalog(site,data){
  // Route values are supplied by the official directory, never guessed from labels.
  if(!data||data.site&&data.site!==site.id)return;
  const entries=site.id==='ph'?site.names(data,'categories[]').map(name=>[name,name]):Object.entries(data.labels||{});
  const index=new Map();
  for(const [slug,label] of entries){
   if(!slug||typeof label!=='string')continue;
   for(const name of [norm(label),norm(slug)]){
    if(name)index.set(name,index.has(name)&&index.get(name)!==slug?null:slug);
   }
  }
  if(index.size)catalogs.set(site.id,index);
 }
 async function resolve(site,topic,fetchCatalog){
  if(site.id==='eporner'||!site.getCategories)return '';
  const slug=category(site,topic);
  if(slug||catalogs.has(site.id))return slug;
  const data=await fetchCatalog();
  if(data)indexCatalog(site,data);
  return category(site,topic);
 }
 function plan(site,topic,slug){
  const routes=[];
  if(slug)routes.push({kind:'categories[]',value:slug});
  if(site.id==='ph'&&/^[a-z0-9][a-z0-9 _-]{0,40}$/i.test(topic.tag))
   routes.push({kind:'tags[]',value:topic.tag.toLowerCase()});
  for(const q of topic.queries)routes.push({q});
  return routes.map(args=>({args,page:1}));
 }
 // Keep page numbers per source. Give official categories and tags priority.
 // Alternate the original search and its translations without fanning out in parallel.
 function next(routes,turn,tried){
  const active=r=>r.page<=999&&!tried.has(r);
  const direct=routes.find(r=>r.args.kind&&active(r));
  if(direct)return direct;
  const words=routes.filter(r=>r.args.q);
  const preferred=turn%2&&words.length>1?words[1+Math.floor(turn/2)%(words.length-1)]:words[0];
  return active(preferred)?preferred:words.find(active);
 }
 return {describe,resolve,plan,next,clear:()=>catalogs.clear()};
})();
