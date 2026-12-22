let followingBySite=followBuckets(),following=followingBySite.ph,searches=[],saveSearch=false,personalized=false,wide=false;
const canonical=s=>s.trim().toLowerCase().replace(/[ _-]+/g,' ');
function personKey(f){
 const site=f.site??sites.get().id;
 if((site==='eporner'||site==='xv')&&f.role){
  if(f.role==='legacy')return site+':legacy:'+(f.legacyProfile||canonical(f.value))+':'+!!f.author;
  return site+':'+f.role+':'+(f.personId?'id:'+f.personId:'profile:'+f.profile);
 }
 return site+':'+(f.profile?'profile:'+f.profile:(f.author?'author:':'star:')+canonical(f.value));
}
function saveSiteFollow(f){
 if(prefs.private||!f||f.site!==sites.get().id||!sites.allowed(f.site))return null;
 const record=normalizeSiteFollow(f);
 if(!record)return null;
 const result=upsertSiteFollow(following,record,true);
 persist();
 return result;
}
// A matching display name is a suggestion only. Never discard a follow without confirmation.
function matchingFollowPair(f){
 if(prefs.private||!f.author||!following.includes(f))return;
 const matches=following.filter(x=>x.author&&(x.site??'ph')===(f.site??'ph')&&canonical(x.value)===canonical(f.value));
 if(matches.length!==2)return;
 const profile=matches.find(x=>x.profile),named=matches.find(x=>!x.profile);
 if(!profile||!named||!/^(model|users)\//.test(profile.profile)||named.label==='频道')return;
 return {profile,named};
}
function mergeFollowPair({profile,named}){
 if(matchingFollowPair(named)?.profile!==profile)return false;
 following.splice(following.indexOf(named),1);
 persist();return true;
}
function updateFollowButton(f){
 const button=$('#followPerson');
 button.hidden=prefs.private;
 const on=following.some(x=>personKey(x)===personKey(f));
 button.textContent=on?'✓ 已关注':'＋ 关注';
 button.classList.toggle('followed',on);
}
function toggleFollow(f){
 if(!f||(f.site&&f.site!==sites.get().id)||prefs.private)return;
 if(['eporner','xv'].includes(sites.get().id)){
  if(!sites.allowed(sites.get().id))return;
  const record=normalizeSiteFollow(f);
  const n=record?following.findIndex(x=>matchesSiteFollow(x,record)):following.indexOf(f);
  if(n<0)return saveSiteFollow(record);
  window.pgoSiteFollows?.activity?.forget(following[n]);
  window.pgoSiteFollows?.forgetWorks?.(following[n]);
  following.splice(n,1);persist();return;
 }
 if(!(f.author||f.kind==='stars[]'))return;
 const n=following.findIndex(x=>personKey(x)===personKey(f));
 if(n<0)following.unshift({site:sites.get().id,profile:f.profile,tab:f.tab,value:f.value,label:f.label,avatar:f.avatar,author:!!f.author,kind:f.author?'':'stars[]'});
 else following.splice(n,1);
 if(activeFilter?.author||activeFilter?.kind==='stars[]')updateFollowButton(activeFilter);
 persist();
}
$('#followPerson').onclick=()=>toggleFollow(activeFilter);
function rememberSearch(q){
 if(prefs.private||!saveSearch||!q||q.length>200)return;
 searches=[q,...searches.filter(x=>x.toLowerCase()!==q.toLowerCase())].slice(0,30);
 persist();
}
async function openFollowingUpdates(){
 if(prefs.private||!following.length||!window.pgoRecs?.checkFollowingUpdates)return;
 controller?.abort();window.pgoInfinite?.reset?.();
 resetProfileUI();homeCache=null;listCache=null;activeFilter=null;query='';personalized=false;
 window.desktopUI?.home([]);
 section='followingFeed';clear('discover');window.scrollTo(0,0);grid.replaceChildren();
 highlight('following');
 $('#homeMode').hidden=true;$('#authorTabs').hidden=true;$('#profile').hidden=true;
 $('#heading').textContent='关注动态';$('#page').textContent='';$('#prev').disabled=$('#next').disabled=true;
 $('#loading').hidden=false;note.textContent='正在检查关注作者的最新作品…';
 const live=sites.capture();
 const res=await window.pgoRecs.checkFollowingUpdates((done,total)=>{
  note.textContent='正在检查关注更新（'+done+' / '+total+'）…';
 });
 if(!live()||section!=='followingFeed')return;
 $('#loading').hidden=true;
 const summary=res.items.length?'已检查 '+res.checked+' 位关注作者 · 共 '+res.items.length+' 条作品'+(res.newCount?' · 其中 '+res.newCount+' 条新发布':'')+(res.limited?'（触发限流，已暂停后续检查）':''):
  '暂未获取到关注作者的最新作品'+(res.limited?'（源站限流，请稍后再试）':'');
 listCache={all:res.items,render(){
  const shown=res.items.filter(item=>!hiddenByAdvancedFilter(item));
  grid.replaceChildren(...shown.map((item,i)=>{
   const tile=card(item,i<4);
   if(item.isNew)tile.classList.add('newRelease');
   return tile;
  }));
  syncButtons();
  note.textContent=summary+(shown.length!==res.items.length?' · 筛选后 '+shown.length+' 条':'');
 }};
 renderFilteredList();
}
function savedDialog(people){
 if(prefs.private)return;
 const dialog=$('#savedList');
 $('#listHeading').textContent=people?'我的关注':'搜索历史';
 $('#listHint').textContent=people?'主页关注按账号地址保存，关键词和出演者关注按名称保存。':
 saveSearch?'最近 30 个关键词，点击重新搜索。':'记录已暂停。已保存的关键词可单独删除或清空。';
 $('#enableSearch').hidden=$('#wipeSearch').hidden=people;
 $('#wipeSearch').disabled=!searches.length;
 $('#enableSearch').textContent=saveSearch?'暂停记录':'开启记录';
 const rows=[];
 if(people&&following.length&&window.pgoRecs?.checkFollowingUpdates){
  const checkBtn=node('button','primary','检查关注更新动态');
  checkBtn.onclick=()=>{dialog.close();openFollowingUpdates()};
  rows.push(checkBtn);
 }
 $('#listEntries').replaceChildren(...rows,...(people?following:searches).map((entry,i)=>{
  const row=node('div','row',''),go=node('button','entry',people?entry.label+' · '+entry.value:entry);
  const remove=node('button','',people?'取消关注':'删除');
  go.onclick=()=>{
   dialog.close();
   if(people&&(entry.profile||entry.author)){
    openProfile(entry.profile?sites.get().profileUrl(entry.profile):entry.value,entry.label==='频道'?'channels':'model',entry.tab);
    return;
   }
   if(people){input.value='';load('',1,'newest',entry)}
   else{input.value=entry;openInput()}
  };
  remove.onclick=()=>{
   if(people)toggleFollow(entry);
   else{searches.splice(i,1);persist()}
   savedDialog(people);
  };
  row.append(go,remove);return row;
 }));
 if(!dialog.open)dialog.showModal();
}
$('#following').onclick=()=>savedDialog(true);
$('#pastSearch').onclick=()=>savedDialog(false);
$('#listClose').onclick=()=>$('#savedList').close();
$('#searchPref').onchange=e=>{if(!prefs.private){saveSearch=e.target.checked;savePrefs()}};
$('#enableSearch').onclick=()=>{saveSearch=!saveSearch;persist();savedDialog(false)};
$('#wipeSearch').onclick=()=>{if(window.confirm('清空所有搜索记录？')){searches=[];persist();savedDialog(false)}};
function signals(raw={}){
 const short=k=>names(raw,k).slice(0,8).map(s=>s.slice(0,72));
 if(raw.site==='eporner'){
  const pornstars=Array.isArray(raw.pornstars)?raw.pornstars.filter(p=>p?.id&&p.name&&p.url).map(({id,name,url})=>({id,name,url})):undefined;
  return {tags:short('tags[]'),categories:short('categories[]'),author:owner(raw)||undefined,pornstars,publish_date:raw.publish_date,rating:raw.rating,quality:raw.quality,hd:raw.hd};
 }
 if(raw.site==='xv'){
  const author=raw.author?.site==='xv'?normalizeSiteFollow({...raw.author,links:undefined}):null;
  const cast=raw.performers?.length&&sites.get('xv').performers?.(raw);
  return {tags:short('tags[]'),categories:short('categories[]'),author:author?.author?author:undefined,performers:cast?.length?cast:undefined,publish_date:raw.publish_date,quality:raw.quality,hd:raw.hd};
 }
 const f=owner(raw);
 return {tags:short('tags[]'),categories:short('categories[]'),pornstars:short('stars[]'),author:f?sites.get('ph').credits.pack(f):undefined};
}
function rankLocal(items){
 if(prefs.private)return items;
 const weights=new Map(),saved=new Set(),watched=new Set(recent.filter(sites.belongs).map(i=>i.page));
 const labelsFor=v=>[...names(v,'tags[]').map(t=>'标签 · '+canonical(t)),...names(v,'categories[]').map(c=>'分类 · '+canonical(c))];
 for(const f of folders)for(const i of f.items){
  if(!sites.belongs(i)||saved.has(i.page))continue;
  saved.add(i.page);
  for(const label of labelsFor(i.raw))weights.set(label,(weights.get(label)||0)+1);
 }
 const byName=new Map(following.map(f=>[personKey(f),f]));
 let matched=0;
 const scored=items.map(i=>{
  const author=owner(i.raw);
  const person=(author&&byName.get(personKey(author)))||names(i.raw,'stars[]').map(value=>byName.get(personKey({value}))).find(Boolean);
  const overlap=labelsFor(i.raw).filter(t=>weights.has(t)).sort((a,b)=>weights.get(b)-weights.get(a));
  const reason=person?'已关注 · '+person.value:overlap[0];
  if(reason)matched++;
  const points=(person?100:0)+Math.min(50,overlap.reduce((n,t)=>n+weights.get(t),0));
  return {item:{...i,reason},score:points-(saved.has(i.page)||watched.has(i.page)?200:0)};
 });
 $('#match').textContent=matched?'本页有 '+matched+' 部匹配关注或收藏偏好，已收藏和浏览过的作品排在后面。':'本页暂无匹配，沿用当前排序并降低已收藏或浏览作品的优先级。';
 return scored.sort((a,b)=>b.score-a.score).map(x=>x.item);
}
$('#forYou').onclick=()=>{input.value='';load('',1,'weekly',null,true)};
function cinema(on){
 wide=on;document.body.classList.toggle('cinema',on);
 $('#cinema').textContent=on?'退出影院':'影院模式';
}
$('#cinema').onclick=()=>cinema(!wide);
document.onkeydown=e=>{
 if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.repeat||
    e.target.closest('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return;
 if(!playing||mini)return;
 if(e.key==='Escape'&&wide){cinema(false);return}
 if(e.code==='KeyT'){cinema(!wide);return}
 if(e.code==='KeyM'){$('#minimize').click();return}
 const v=stage.querySelector('video');
 if(!v)return;
 if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();$('#toggle').click()}
 if(Number.isFinite(v.duration)&&['ArrowLeft','ArrowRight'].includes(e.key)){
  e.preventDefault();v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+(e.key==='ArrowRight'?10:-10)));
 }
};
