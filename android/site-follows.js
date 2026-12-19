// Android site-specific follows. PH continues to use the existing profile reader.
window.pgoSiteFollows=(()=>{
 const supported=()=>['eporner','xv'].includes(sites.get().id);
 const allowed=id=>supported()&&id===sites.get().id&&sites.allowed(id)&&!prefs.private&&!document.body.classList.contains('locked');
 const existing=f=>following.find(x=>matchesSiteFollow(x,f));
 const performer=p=>normalizeSiteFollow({site:'eporner',role:'performer',value:p.name,personId:p.id,url:p.url});
 const hasWorks=f=>f.site==='eporner'?f.role==='performer'?!!f.personId:
  !!f.author&&!!f.profile&&localItems().some(i=>i.site===f.site&&matchesSiteFollow(sites.get(f.site).owner(i.raw),f)):
  f.site==='xv'&&['author','channel'].includes(f.role)&&!!(f.links?.length||localItems().some(item=>sites.get('xv').matchesPublisher(item,f)));
 const subtitle=f=>f.role==='legacy'?'旧记录 · 暂无可核对的主页':
  (f.site==='eporner'&&f.personId?'ID '+f.personId+' · ':'')+(f.profile||'')+(f.links?.length?' · 已关联 '+f.links.length+' 部':'');
 function button(text,run,cls=''){
  const b=node('button',cls,text);
  b.type='button';b.onclick=run;
  return b;
 }
 function external(f,text='去官网查看或订阅 ↗'){
  const valid=normalizeSiteFollow(f);
  if(!valid)return node('small','','主页地址无效');
  const a=node('a','siteOfficial',text);
  a.href=valid.url;a.target='_blank';a.rel='noopener noreferrer';
  a.onclick=e=>{if(!allowed(valid.site))e.preventDefault()};
  return a;
 }
 function localItems(){
  const visible=feed?.known||listCache?.all||[],id=sites.get().id;
  return [...visible,...(homeCache?.all||savedHome?.cache?.all||[]),...queue,...recent,
   ...folders.flatMap(folder=>folder.items),...(currentItem?[currentItem]:[])].filter(item=>item.site===id);
 }
 function visibleWork(item){
  return !sites.get().removed?.has(item.siteId)&&!hiddenByPreference(item.raw)&&!window.pgoRecs?.isBlocked?.(item);
 }
 function changed(message){
  if(currentItem&&sites.belongs(currentItem))renderCreators(currentItem);
  if(active()&&feed.person&&feed.site.id==='eporner')profileBar(feed);
  if(active()&&(!feed.person||feed.site.id==='xv')){
   if(feed.busy){feed.ctrl.abort();feed.busy=false}
   feed.targets=targetsFor(feed.person);
   feed.items.clear();feed.next=[];
   drawWorks(feed,feed.site.id==='eporner'?epKnown(feed.targets):[]);
   loadWorks(false);
  }
  window.siteUI?.refreshFollows();
  if(message)notify(message);
 }
 let modal=null,feed=null,creatorItem=null,creatorVisible=false;
 function close(){
  if(modal){modal.abort();modal=null}
 }
 function sheet(caption){
  close();
  const dlg=node('dialog','sheetDialog siteFollowDialog','');
  dlg.id='siteFollowSheet';dlg.setAttribute('aria-label',caption);
  const box=node('div','sheetMenuBox','');
  const title=node('h3','',caption);
  const ctrl=new AbortController(),live=sites.capture(),id=sites.get().id;
  const untrack=sites.track(ctrl);
  const state=modal={box,signal:ctrl.signal,valid:()=>live()&&allowed(id)&&dlg.open&&!ctrl.signal.aborted,
   abort(){ctrl.abort();untrack();dlg.close();dlg.remove()}};
  dlg.onclose=()=>{if(modal===state)close()};
  dlg.onclick=e=>{if(e.target===dlg)close()};
  const cancel=button('关闭',close,'siteClose');
  const row=node('div','siteSheetHead','');row.append(title,cancel);
  dlg.append(row,box);document.body.append(dlg);dlg.showModal();
  return state;
 }
 function empty(shelf){
  const ep=sites.get().id==='eporner';
  const box=node('div','followEmptyCard','');
  box.append(node('b','',ep?'关注 EP 出演者或主页':'关注 XV 发布者或频道'),
   node('small','',ep?'从出演者目录中选择，或粘贴会员、频道和出演者主页。':'粘贴主页链接，或在 XV 官网打开主页后点「关注」。播放时可关联视频。'),
   button(ep?'浏览出演者目录':'＋ 添加主页',()=>ep?directory():add(),'primary followEmptyCta'));
  if(ep)box.append(button('粘贴主页链接',()=>add(),'siteSubAction'));
  else box.append(button('浏览 XV 官网',()=>window.siteUI.openXvHome(),'siteSubAction'));
  shelf.append(box);
 }
 function personRow(f,onChange,open=()=>works(f)){
  const row=node('div','sitePerson','');
  const go=button('',()=>{if(allowed(f.site)){close();open()}},'sitePersonName');
  const meta=node('span','','');meta.append(node('strong','',f.value),node('small','',f.label+' · '+subtitle(f)));
  go.append(window.pgoCredits.avatar(f),meta);
  const toggle=button('',()=>{
   if(!allowed(f.site))return;
   const prior=existing(f);
   if(prior&&(!f.personId||f.author&&prior.personId))return menu(prior);
   if(prior?.personId)toggleFollow(prior);
   else saveSiteFollow(f);
   update();onChange();
  },'siteToggle');
  function update(){
   const prior=existing(f),saved=!!prior&&(!f.personId||!!prior.personId);
   toggle.textContent=saved?'已关注':prior?'确认身份':'＋ 关注';
   toggle.setAttribute('aria-pressed',String(saved));
  }
  update();row.append(go,toggle);return row;
 }
 // Never infer accounts from names. Include only the current site's verified bylines
 // and existing profile bookmarks. Manual XV video links stay on the bookmark.
 function discover({query='',role='all'}={}){
  const site=sites.get();
  if(!allowed(site.id))return;
  const {box,valid}=sheet(site.shortName+' 作者与频道');
  const rows=[];
  for(const item of localItems()){
   if(!visibleWork(item))continue;
   const f=site.owner(item.raw);
   if(f)upsertSiteFollow(rows,f);
   if(site.id==='eporner')for(const p of item.raw?.pornstars||[]){
    const cast=performer(p);
    if(cast?.personId)upsertSiteFollow(rows,cast);
   }
  }
  for(const prior of following){
   const f=normalizeSiteFollow(prior);
   if(f?.site===site.id)upsertSiteFollow(rows,f);
  }
  const search=node('input','sitePeopleQuery','');search.type='search';search.value=query;
  search.placeholder='搜索姓名、主页路径或编号';search.setAttribute('aria-label',search.placeholder);
  const tabs=node('div','sitePeopleRoles',''),results=node('div','siteDirectory','');
  const status=node('small','siteTip','');
  const filters=[['all','全部'],['author','发布者'],['channel','频道'],['performer','出演者']];
  const origin=()=>({query:search.value,role});
  let limit=30;
  function draw(){
   if(!valid())return;
   const q=search.value.trim().toLowerCase();
   const matches=rows.filter(f=>(role==='all'||role===f.role)&&[f.value,f.profile,f.personId].some(s=>s?.toLowerCase().includes(q)));
   for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.role===role));
   results.replaceChildren(...matches.slice(0,limit).map(f=>personRow(f,()=>changed(),()=>works(f,origin()))));
   status.textContent=matches.length?'本机已知 '+matches.length+' 位 · 来自本站署名和关注':
    rows.length?'未找到匹配的本站资料。':'暂无本站署名，请先浏览视频或添加主页。';
   more.hidden=matches.length<=limit;
  }
  for(const [key,label] of filters){
   if(key==='performer'&&site.id==='xv'&&!rows.some(f=>f.role===key))continue;
   const tab=button(label,()=>{role=key;limit=30;draw()});
   tab.dataset.role=key;tabs.append(tab);
  }
  const more=button('加载更多',()=>{limit+=30;draw()},'accent');
  search.oninput=()=>{limit=30;draw()};
  box.append(search,tabs,status,results,more);
  if(site.id==='eporner')box.append(button('浏览 EP 出演者目录',()=>directory(origin()),'accent'));
  box.append(button('粘贴主页链接',()=>add(),'siteSubAction'));
  draw();
 }
 function directory(origin=null){
  if(!allowed('eporner'))return;
  const state=sheet('EP 出演者目录'),box=state.box;
  const search=node('input','','');search.type='search';search.placeholder='筛选已加载的出演者';
  search.setAttribute('aria-label',search.placeholder);
  const results=node('div','siteDirectory',''),message=node('small','siteTip','');
  let page=0;
  const persons=new Map();
  function draw(){
   const q=search.value.trim().toLowerCase();
   const list=[...persons.values()].filter(f=>[f.value,f.profile,f.personId].some(s=>s.toLowerCase().includes(q)));
   results.replaceChildren(...list.map(f=>personRow(f,()=>changed(),()=>works(f,origin))));
   if(!list.length&&q)results.append(node('small','siteTip','本页没有匹配，可继续加载。'));
  }
  const next=button('加载更多',async()=>{
   if(!state.valid())return;
   next.disabled=true;message.textContent='正在加载目录…';
   try{
    const data=await sites.get('eporner').performerDirectory(page+1,state.signal);
    if(!state.valid())return;
    page++;
    for(const p of data.items){const f=performer(p);if(f)persons.set(f.personId,f)}
    draw();message.textContent='已加载 '+persons.size+' 位 · 点姓名查看参演作品';
    next.hidden=!data.hasMore;
   }catch(e){if(state.valid())message.textContent=e.message+'，请稍后重试。'}
   finally{next.disabled=false}
  },'accent');
  search.oninput=draw;
  box.append(search,message,results,next);next.click();
 }
 function menu(f){
  if(!allowed(f.site))return;
  const {box}=sheet(f.value);
  box.append(node('small','siteTip',subtitle(f)));
  if(hasWorks(f))box.append(button(f.role==='performer'?'查看参演作品':'查看关联作品',()=>{close();works(f)},'accent'));
  if(f.url)box.append(external(f));
  box.append(node('small','siteTip','关注保存在 PGo，官网订阅由你在浏览器中管理。'));
  if(f.role==='legacy')box.append(button('添加有效主页',()=>add()));
  if(!following.includes(f)){
   box.append(button('＋ 关注',()=>{if(saveSiteFollow(f)){close();changed('已关注发布者')}},'accent'));
   return;
  }
  if(f.site==='xv'&&f.author)box.append(button('粘贴视频链接关联',()=>linkVideo(f)));
  const remove=button('取消本地关注',()=>{
   if(!allowed(f.site)||!following.includes(f))return;
   if(f.links?.length&&!remove.dataset.confirm){
    remove.dataset.confirm='1';remove.textContent='确认移除关注及 '+f.links.length+' 条关联';return;
   }
   toggleFollow(f);close();changed('已取消本地关注');
  },'danger');
  box.append(remove);
 }
 function xvLinked(item){
  return item.site==='xv'&&following.find(f=>f.site==='xv'&&f.links?.some(link=>link.url===item.page));
 }
 function assign(item,f){
  if(!allowed('xv')||item?.site!=='xv'||!following.includes(f)||!f.author)return;
  const [link]=xvFollowLinks([{site:'xv',url:item.page,title:item.title,thumb:item.thumb,at:Date.now()}]);
  if(!link)return;
  const previous=xvLinked(item);
  if(previous&&previous!==f)return notify('请先从原发布者解除这条关联');
  f.links=xvFollowLinks([link],f.links);persist();close();changed('已关联到 '+f.value);
 }
 function linkVideo(f){
  const {box}=sheet('为 '+f.value+' 关联作品');
  const field=node('input','','');field.type='url';field.placeholder='粘贴 XV 视频链接';field.maxLength=2048;
  field.setAttribute('aria-label',field.placeholder);
  const tip=node('small','siteTip','请确认该视频由此账号发布。仅保存本地关联。');
  box.append(field,tip,button('确认关联',()=>{
   try{
    const ref=xvIdentity(field.value.trim());
    if(xvLinked(ref)){tip.textContent='该视频已关联发布者，请在播放页核对。';return}
    const known=localItems().find(it=>it.uid===ref.uid);
    if(known&&sites.get('xv').owner(known.raw)&&!sites.get('xv').matchesPublisher(known,f)){
     tip.textContent='这条视频已标注其他发布者，请核对视频链接。';return;
    }
    assign(known||ref,f);
   }catch{tip.textContent='请粘贴有效的 XV 视频详情或嵌入链接。'}
  },'accent'));
 }
 function add(item=null,initial=''){
  const site=sites.get().id,ep=site==='eporner';
  if(!allowed(site)||item&&(ep||item.site!=='xv'))return;
  const state=sheet(item?'关联发布者':(ep?'添加 EP 关注':'添加 XV 关注')),box=state.box;
  if(ep)box.append(button('从出演者目录选择',()=>directory(),'accent'));
  const url=node('input','','');url.id='siteFollowUrl';url.type='url';url.maxLength=2048;url.value=initial;
  url.placeholder=ep?'粘贴 EP 会员、频道或出演者主页':'粘贴 XV 发布者或频道主页';
  url.setAttribute('aria-label',url.placeholder);
  const label=node('input','','');label.id='siteFollowName';label.maxLength=160;label.placeholder='名称或备注（选填）';
  label.setAttribute('aria-label',label.placeholder);
  const hint=node('small','siteTip','');
  const submit=button(item?'关注并关联此视频':'保存到我的关注',()=>{
   if(!state.valid())return;
   const f=normalizeSiteFollow({site,url:url.value.trim(),value:label.value,role:'bookmark'});
   if(!f||item&&!f.author){hint.textContent='请核对本站的'+(item?'发布账号或频道':'个人或频道')+'主页链接。';url.focus();return}
   const prior=existing(f);
   const row=saveSiteFollow(f);
   if(!row)return;
   if(item)return assign(item,row);
   close();changed(prior?'该主页已在关注中':'已添加到本站关注');
  },'siteConfirm');
  function preview(){
   const f=normalizeSiteFollow({site,url:url.value.trim(),role:'bookmark'});
   hint.textContent=f?f.label+' · '+f.profile:'请确认主页归属。不会同步到官网账号。';
  }
  url.oninput=preview;preview();
  if(item){
   const linked=xvLinked(item);
   if(linked){
    box.append(node('small','siteTip','已关联到 '+linked.value+' · '+linked.profile),button('解除此视频的关联',()=>{
     if(!state.valid())return;
     linked.links=linked.links.filter(row=>row.url!==item.page);
     persist();close();changed('已解除关联，仍保留关注');
    },'danger'));return;
   }
   const rows=following.filter(f=>f.site==='xv'&&['channel','author'].includes(f.role));
   if(rows.length){
    const choices=node('div','siteDirectory','');
    for(const f of rows)choices.append(button(f.value+' · '+f.profile,()=>{if(state.valid())assign(item,f)}));
    box.append(node('small','siteTip','确认发布者后点选关联，或在下方添加新主页。'),choices);
   }
  }
  box.append(url,label,hint,submit);
 }
 const canShowPeople=item=>!!item&&allowed(item.site);
 function byline(item){
  if(!['eporner','xv'].includes(item.site))return '';
  const author=sites.get(item.site).owner(item.raw);
  if(author)return (author.role==='channel'?'频道':'发布')+' · '+author.value;
  const cast=item.site==='eporner'&&item.raw?.pornstars;
  if(cast?.length)return '出演 · '+cast[0].name+(cast.length>1?' 等 '+cast.length+' 人':'');
  return '';
 }
 // The video and the byline are separate, independently focusable buttons.
 function bindByline(tile,item){
  if(!['eporner','xv'].includes(item.site))return;
  const info=tile.querySelector('.card .hasByline');
  if(!info)return;
  const action=button('',()=>showPeople(item),'cardInfo siteByline');
  action.append(node('span','',info.textContent),node('i','','›'));
  action.setAttribute('aria-label','查看视频署名与关注，'+info.textContent);
  info.remove();tile.append(action);
 }
 function publisherRow(f,item,linked){
  const row=node('div','sitePerson publisher','');
  const go=button('',()=>{if(allowed(f.site)){close();works(f,null,item)}},'sitePersonName');
  const meta=node('span','','');
  const kind=linked?'手动关联':f.role==='channel'?'发布频道':'发布者';
  meta.append(node('strong','',f.value),node('small','',kind+' · '+f.profile));
  go.append(window.pgoCredits.avatar(f),meta);
  const edit=button('',()=>{
   if(!allowed(item.site))return;
   if(linked)return add(item);
   const prior=existing(f);
   if(prior)return menu(prior);
   if(saveSiteFollow(f)){update();changed('已关注发布者')}
  },'siteToggle');
  function update(){
   const saved=!!existing(f);
   edit.textContent=linked?'已关联':saved?'已关注':'＋ 关注';
   edit.setAttribute('aria-pressed',String(saved));
  }
  update();row.append(go,edit);
  return row;
 }
 function peopleRows(item){
  const stack=node('div','siteCreators','');
  const author=sites.get(item.site).owner(item.raw),linked=xvLinked(item);
  if(linked)stack.append(publisherRow(linked,item,true));
  if(author&&!matchesSiteFollow(author,linked))stack.append(publisherRow(author,item,false));
  if(item.site==='eporner'){
   for(const p of item.raw?.pornstars||[]){
    const f=performer(p);
    if(f)stack.append(personRow(f,()=>changed(),()=>works(f,null,item)));
   }
   if(!stack.children.length)stack.append(node('small','','EP 未提供发布者或出演者'),button('添加主页',()=>{if(allowed(item.site))add()},'siteSubAction'));
  }else if(!stack.children.length)stack.append(button('＋ 关联发布者或频道',()=>add(item),'siteSubAction'));
  return stack;
 }
 function showPeople(item){
  if(!canShowPeople(item))return;
  const {box}=sheet('视频署名');
  box.append(peopleRows(item));
  if(item.site==='eporner'&&item.raw?.pornstars?.length&&!item.raw.author)
   box.append(node('small','siteTip','EP 仅标注了出演者，未提供上传账号。'));
 }
 function renderCreators(item){
  const row=$('#creatorRow');
  if(!row||!item||!['eporner','xv'].includes(item.site))return;
  creatorItem=item;creatorVisible=allowed(item.site);
  row.replaceChildren();
  if(!creatorVisible)return;
  row.append(peopleRows(item));
 }
 function xvWorks(targets){
  const site=sites.get('xv'),result=[];
  const local=localItems();
  for(const f of targets){
   for(const row of f.links||[]){
    // Manual links live only on the follow, never in queue/history publisher metadata.
    const [item]=site.normalize({videos:[row]});
    if(item)result.push({...item,at:row.at});
   }
   for(const item of local){
    if(item.site==='xv'&&site.matchesPublisher(item,f)&&!xvLinked(item))result.push(item);
   }
  }
  return result.sort((a,b)=>(b.at||0)-(a.at||0));
 }
 function epKnown(targets){
  const ids=new Set(targets.filter(f=>f.role==='performer').map(f=>f.personId));
  const publishers=targets.filter(f=>f.author&&f.profile);
  return localItems().filter(item=>{
   if(item.site!=='eporner')return false;
   if(item.raw?.pornstars?.some(p=>ids.has(String(p.id))))return true;
   const author=publishers.length&&sites.get('eporner').owner(item.raw);
   return !!author&&publishers.some(f=>matchesSiteFollow(author,f));
  });
 }
 const bar=node('div','siteWorksBar',''),more=button('继续查看',()=>loadWorks(true),'siteWorksMore');
 bar.hidden=more.hidden=true;$('#note').before(bar);grid.after(more);
 function targetsFor(person){
  if(!person)return following.filter(hasWorks);
  const prior=existing(person);
  return [prior&&(!person.personId||prior.personId)?prior:person];
 }
 function profileBar(state){
  const f=state.person,ep=state.site.id==='eporner';
  const online=ep&&state.targets.some(t=>t.role==='performer'&&t.personId);
  const local=ep?'仅显示已核对的发布者署名':'已核对的发布作品与手动关联作品';
  const hint=online?(state.targets.some(t=>t.author)?'参演作品按出演者 ID 核对，发布作品来自本机署名':'按 EP 出演者 ID 核对参演作品'):
   f?.role==='performer'?'已记录出演者主页，暂无可核对的出演者 ID':local;
  bar.classList.toggle('siteProfile',!!f);
  bar.replaceChildren();
  if(!f){bar.append(node('span','',hint));return}
  const row=node('div','sitePerson',''),meta=node('div','sitePersonName','');
  const text=node('span','','');
  text.append(node('strong','',f.value),node('small','',f.label+' · '+subtitle(f)));
  meta.append(window.pgoCredits.avatar(f),text);
  const prior=existing(f),upgrade=prior&&!prior.personId&&f.personId;
  const toggle=button(upgrade?'确认身份':prior?'已关注':'＋ 关注',()=>{
   if(!active()||feed!==state)return;
   const saved=existing(f);
   if(saved&&!upgrade)return menu(saved);
   if(saveSiteFollow(f))changed(upgrade?'已确认身份':'已关注');
  },'siteToggle');
  toggle.setAttribute('aria-pressed',String(!!prior&&!upgrade));
  row.append(meta,toggle);
  const actions=node('div','siteProfileActions','');
  actions.append(node('span','',hint),external(f,'官网主页 ↗'));
  bar.append(row,actions);
  if(f.author&&f.profile){
   // A saved display name can be a private alias. Search only the public slug
   // shown on the button and require identity evidence on every returned card.
   const term=f.profile.split('/').pop().replace(/[-_]+/g,' ').trim();
   if(term&&term.length<=200){
    const lookup=button('站内搜索「'+term+'」并核对署名',()=>findPublished(state,term,lookup),'siteFindPublished');
    bar.append(lookup);
   }
  }
 }
 async function findPublished(state,term,lookup){
  if(!active()||state!==feed||state.busy||!state.person?.author)return;
  const person=state.targets[0],page=state.findPage||1;
  controller?.abort();
  const ctrl=controller=new AbortController(),untrack=sites.track(ctrl);
  const valid=()=>state===feed&&active()&&controller===ctrl;
  const timeout=setTimeout(()=>ctrl.abort(),18000);
  state.ctrl=ctrl;state.busy=true;lookup.disabled=true;
  note.textContent='正在核对第 '+page+' 页的发布者署名…';
  try{
   const data=await readList({site:state.site.id,q:term,sort:'newest',page},ctrl.signal,[]);
   if(!valid()||ctrl.signal.aborted)return;
   const checked=normalizePage(data).filter(item=>{
    if(!visibleWork(item)||!matchesSiteFollow(state.site.owner(item.raw),person))return false;
    const manual=item.site==='xv'&&xvLinked(item);
    return !manual||matchesSiteFollow(manual,person);
   });
   const known=new Set(state.known.map(i=>i.uid)),before=state.items.size;
   for(const item of checked)if(!known.has(item.uid))state.known.push(item);
   drawWorks(state,checked);
   note.textContent='第 '+page+' 页 · 明确署名 '+checked.length+' 部 · 新增 '+(state.items.size-before)+' 部 · 非完整作品目录';
   state.findPage=data.hasMore&&page<999?page+1:1;
   lookup.textContent=state.findPage===1?'重新搜索「'+term+'」并核对署名':'继续核对第 '+state.findPage+' 页署名';
  }catch(e){
   if(!valid())return;
   note.textContent=(ctrl.signal.aborted?'搜索超时':e.retryAfter?'站点限流，请稍后重试':'暂时无法核对署名')+' · 已保留原列表';
   lookup.textContent='重试第 '+page+' 页';
  }finally{
   clearTimeout(timeout);untrack();
   if(state.ctrl===ctrl){state.busy=false;lookup.disabled=false}
  }
 }
 function works(person=null,origin=null,source=currentItem){
  const site=sites.get();
  if(!allowed(site.id)||person&&person.site!==site.id)return;
  if(person){
   // Keep the identity only. Links must disappear immediately when removed.
   person=normalizeSiteFollow({...person,links:undefined});
   if(!person)return;
  }
  const targets=targetsFor(person);
  if(!targets.length)return;
  const ep=site.id==='eporner';
  const known=(feed?.known||listCache?.all||[]).filter(i=>i.site===site.id);
  if(source?.site===site.id&&!known.includes(source))known.push(source);
  if(document.body.classList.contains('verticalMode'))window.pgoVertical?.exit();
  portal.rememberPosition();
  controller?.abort();window.pgoInfinite?.reset?.();
  resetProfileUI();homeCache=null;homeNeedsReload=false;listCache=null;activeFilter=null;query='';personalized=false;
  feed={site,person,targets,known,origin,items:new Map(),next:[],live:sites.capture(),busy:false};
  section='followingFeed';clear('discover');scrollTopNow();highlight('following');
  $('#homeMode').hidden=$('#profile').hidden=$('#authorTabs').hidden=$('#advFilters').hidden=true;
  $('#diagnose').hidden=$('#reportPreview').hidden=$('#profileLink').hidden=true;
  $('#prev').disabled=$('#next').disabled=true;$('#page').textContent='';
  $('#match').textContent='';$('#scrollSentinel').hidden=true;
  grid.setAttribute('aria-busy','false');$('#loading').hidden=true;
  bar.hidden=false;more.hidden=true;
  if(ep)drawWorks(feed,epKnown(targets));
  loadWorks(false);
 }
 function backToDirectory(){
  if(!active()||!feed.origin)return false;
  const {origin,known}=feed;
  reset();
  listCache={all:known};
  section='browse';highlight('browse');
  $('#library').hidden=false;$('#feed').hidden=true;
  window.siteUI?.refreshFollows();
  discover(origin);
  return true;
 }
 function drawWorks(state,items){
  for(const item of items)state.items.set(item.uid,item);
  const rows=[...state.items.values()].filter(visibleWork);
  if(state.site.id==='eporner')rows.sort((a,b)=>String(b.raw.publish_date||'').localeCompare(String(a.raw.publish_date||'')));
  listCache={all:rows};
  grid.replaceChildren(...rows.map((it,i)=>{
   const tile=card(it,i<4),manual=it.site==='xv'&&xvLinked(it);
   if(manual)tile.querySelector('.card').append(node('small','cardInfo','手动关联 · '+manual.value));
   return attachCardMenu(tile,it);
  }));
  syncButtons();
  return rows.length;
 }
 function active(){
  return !!feed&&section==='followingFeed'&&feed.live()&&allowed(feed.site.id);
 }
 async function loadWorks(append){
  if(!active()||feed.busy)return;
  const state=feed;
  if(!append){
   state.targets=targetsFor(state.person);
   profileBar(state);
  }
  const xv=state.site.id==='xv';
  const tasks=append?state.next:state.targets.filter(f=>f.role==='performer'&&f.personId).map(person=>({person,page:1}));
  if(xv||!tasks.length){
   state.items.clear();
   const count=drawWorks(state,xv?xvWorks(state.targets):epKnown(state.targets));
   note.textContent=count?'本机已知 '+count+' 部作品 · 不含官网自动更新':
    xv&&state.person?.role!=='performer'?'暂无关联作品，可在播放页手动关联。':'暂无已知作品，可到官网主页查看。';
   more.hidden=true;
   return;
  }
  // Retain the previous pages until a complete refresh succeeds, including across retries.
  if(!append){
   state.pending=new Map(epKnown(state.targets).map(item=>[item.uid,item]));
   state.deferred=null;state.checkedIds=new Set();
  }
  const next=[];
  controller?.abort();const ctrl=controller=new AbortController(),untrack=sites.track(ctrl);
  const valid=()=>state===feed&&active()&&controller===ctrl&&!ctrl.signal.aborted;
  state.ctrl=ctrl;state.busy=true;more.disabled=true;
  try{
   let count=grid.children.length;
   for(let i=0;i<tasks.length;i++){
    if(!valid())return;
    const {person,page}=tasks[i];
    note.textContent='正在核对参演作品 · '+(i+1)+' / '+tasks.length;
    try{
     const res=await state.site.performerPage(person,page,ctrl.signal);
     if(!valid())return;
     for(const item of res.items)state.checkedIds.add(item.uid);
     if(state.pending){
      for(const item of res.items)state.pending.set(item.uid,item);
     }else count=drawWorks(state,res.items);
     if(res.hasMore&&page<999)next.push({person,page:page+1});
    }catch(e){
     if(!valid())return;
     state.next=tasks.slice(i);state.deferred=[...(state.deferred||[]),...next];
     if(state.pending?.size)count=drawWorks(state,state.pending.values());
     note.textContent=(e.retryAfter?'EP 暂时限流，请稍后再试':e.message||'作品暂时不可用')+(count?' · 已保留列表':'');
     more.textContent='重试';more.hidden=false;return;
    }
   }
   if(state.pending){state.items=state.pending;state.pending=null;count=drawWorks(state,[])}
   state.next=[...(state.deferred||[]),...next];state.deferred=null;more.hidden=!state.next.length;
   more.textContent=count?'加载更多参演作品':'继续核对下一页';
   const checked=listCache.all.filter(i=>state.checkedIds.has(i.uid)).length;
   note.textContent=count?'共 '+count+' 部 · 本次核对参演 '+checked+' 部'+(count>checked?' · 其余来自本机署名':''):'本次没有匹配的出演者 ID，可到官网查看。';
  }finally{untrack();if(state===feed&&state.ctrl===ctrl){state.busy=false;more.disabled=false}}
 }
 function reset(){
  close();
  if(feed&&feed.busy&&feed.ctrl===controller)controller?.abort();
  if(feed&&section==='followingFeed'&&prefs.private){
   section='following';listCache=null;grid.replaceChildren();note.textContent='';
  }
  feed=null;bar.hidden=more.hidden=true;bar.replaceChildren();
  document.body.classList.remove('siteFollowFeed');
  if(prefs.private&&currentItem===creatorItem&&creatorItem)renderCreators(currentItem);
 }
 function sync(){
  if(prefs.private)close();
  if(feed&&!active()&&!document.body.classList.contains('locked'))reset();
  if(creatorItem!==currentItem)creatorItem=null;
  if(creatorItem&&creatorVisible!==allowed(creatorItem.site))renderCreators(creatorItem);
  document.body.classList.toggle('siteFollowFeed',active());
 }
 return {supported,empty,add,hasWorks,menu,subtitle,works,renderCreators,reset,sync,active,close,
  byline,bindByline,canShowPeople,showPeople,discover,backToDirectory,
  title:()=>active()?(feed.person?.value||(feed.site.id==='xv'?'已关联的作品':feed.targets.some(f=>f.author)?'关注作品':'出演者动态')):'',
  refresh:()=>loadWorks(false)};
})();
