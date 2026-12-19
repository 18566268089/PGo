// Synthetic contract only. No XV addresses, content or network calls.
// Keep S3's local identifier so test installs retain their site preferences.
const id='sample';
{
 const cases=['空结果','结构变化','字段缺失','部分缺失','重复分页','来源故障'];
 const base='about:blank',prefix=base+'#sample-';
 function identity(siteId){
  if(typeof siteId!=='string'||!/^[1-9]\d{0,5}$/.test(siteId))throw Error('离线编号无效');
  return {site:id,siteId,uid:id+':'+siteId,page:prefix+siteId};
 }
 function route(text){
  if(text.startsWith(prefix))return identity(text.slice(prefix.length));
  if(!text.trim()||/^(?:[a-z][\w+.-]*:|\/\/)/i.test(text))throw Error('离线样例仅支持本地条目');
  return {search:base};
 }
 function parse(payload){
  if(!Array.isArray(payload?.entries))throw Error('离线样例列表结构变化，请检查解析器');
  const videos=[],seen=new Set();
  for(const entry of payload.entries){
   if(typeof entry?.key!=='string'||!/^[1-9]\d{0,5}$/.test(entry.key)||seen.has(entry.key))continue;
   seen.add(entry.key);
   videos.push({...identity(entry.key),title:entry.title||'未命名样例',tags:entry.tags||[]});
  }
  if(payload.entries.length&&!videos.length)throw Error('离线样例缺少有效视频编号');
  return {site:id,videos,hasMore:payload.more===true,skipped:payload.entries.length-videos.length};
 }
 async function rows(args,signal){
  const q=args.q||args.value||'离线样例',page=Number(args.page)||1;
  if(signal?.aborted)throw new DOMException('已取消','AbortError');
  if(!sites.allowed(id))throw Error('离线样例已停用');
  if(q==='来源故障')throw Error('离线模拟来源暂时不可用');
  if(q==='结构变化')return parse({changed:[]});
  if(q==='字段缺失')return parse({entries:[{},null,{key:'bad'}]});
  if(q==='空结果')return parse({entries:[]});
  const n=q==='重复分页'?1:page;
  const entries=Array.from({length:24},(_,i)=>{
   const key=String((n-1)*24+i+1);
   return {key,title:q+' · '+key,tags:['城市','自然']};
  });
  if(q==='部分缺失')entries.splice(0,3,null,{key:entries[3].key},{key:'1'});
  return parse({entries:page<=3?entries:[],more:page<3});
 }
 const covers=()=>({urls:[],hosts:[],previews:[]});
 function normalize(data){
  return data.videos.map(v=>{
   const ref=identity(v.siteId);
   if(v.site!==id||v.uid!==ref.uid||v.url&&v.url!==ref.page)throw Error('离线条目来源不匹配');
   const raw={...ref,title:String(v.title||'未命名样例'),tags:Array.isArray(v.tags)?v.tags.filter(t=>typeof t==='string'):[]};
   return {...raw,raw,covers:covers()};
  });
 }
 registered.set(id,Object.freeze({
  id,displayName:'XV · 离线样例',shortName:'XV',base,hotTags:cases,
  capabilities:{localDemo:true,search:true,categories:true,tags:true,download:false},
  searchUrl:()=>base,getHome:rows,search:rows,route,normalize,
  names:(raw,kind)=>raw[kind.replace('[]','')]||[],owner:()=>null,
  getCategories:async()=>({site:id,categories:['城市','自然',...cases]}),
  getTags:async()=>({site:id,tags:['街景','山川']}),
  profileRef:()=>null,searchPeople:async()=>[],videoKey:s=>route(s).siteId,
  coverSources:covers,previewVideoUrl:()=>''
 }));
}
