// Shared by Android and Windows. PH continues to use the existing profile reader.
window.pgoSiteFollows=(()=>{
 const supported=()=>['eporner','xv','jable','missav'].includes(sites.get().id);
 const allowed=id=>supported()&&id===sites.get().id&&sites.allowed(id)&&!prefs.private&&!document.body.classList.contains('locked');
 const existing=f=>following.find(x=>matchesSiteFollow(x,f));
 const performer=p=>normalizeSiteFollow({site:'eporner',role:'performer',value:p.name,personId:p.id,url:p.url});
 const hasWorks=f=>!!f?.profile&&f.role!=='legacy'&&
  (['xv','jable','missav'].includes(f.site)||f.site==='eporner'&&(f.author||f.role==='performer'&&!!f.personId));
 const activity=createFollowActivity({allowed,hasWorks,visibleWork,linked:xvLinked});
 const workCache=createWorkCache();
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
  return !sites.get().removed?.has(item.siteId)&&!hiddenByPreference(item.raw)&&!window.pgoRecs?.isBlocked?.(item)&&!(typeof hiddenByMissavVersion==='function'&&hiddenByMissavVersion(item));
 }
 function changed(message){
  if(currentItem&&sites.belongs(currentItem))renderCreators(currentItem);
  if(active()){
   const state=feed;
   state.targets=targetsFor(state.person);
   if(state.person){
    profileBar(state);
    drawWorks(state);
   }else{
    suspend();
    state.results.clear();state.fresh.clear();state.extra.clear();
    drawWorks(state);loadWorks(false);
   }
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
  const sid=sites.get().id,ep=sid==='eporner',jav=sid==='jable'||sid==='missav';
  const box=node('div','followEmptyCard','');
  if(jav){
   const isMa=sid==='missav';
   box.append(node('b','',isMa?'关注 MissAV 女优或片商':'关注 Jable 女优'),
    node('small','',isMa?'浏览公开女优与片商目录，或在播放详情页点击女优/片商一键关注。':'浏览公开女优目录，或在播放详情页点击女优一键关注。'),
    button(isMa?'浏览女优与片商目录':'浏览女优目录',()=>discover(),'primary followEmptyCta'),
    button('粘贴主页链接',()=>add(),'siteSubAction'));
   shelf.append(box);return;
  }
  const xvHint=platform.mobile?'粘贴主页链接，或在 XV 官网打开主页后点「关注」。播放时可关联视频。':
   '粘贴发布者或频道的主页链接，或从视频署名中添加关注。';
  box.append(node('b','',ep?'关注 EP 出演者或主页':'关注 XV 发布者或频道'),
   node('small','',ep?'从出演者目录中选择，或粘贴会员、频道和出演者主页。':xvHint),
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
 // Search the displayed handle, label and account ID without changing stored identities.
 function personFilter(query){
  const fold=s=>canonical(String(s).normalize('NFKC').replace(/^\s*@/,'')).trim();
  const term=fold(query);
  return f=>!term||[f.value,f.profile,f.legacyProfile,f.personId].some(s=>s&&fold(s).includes(term));
 }
 // Opening the directory is local. Only the explicit lookup button sends a query.
 // The cursor and returned identities stay with the originating sheet, never in a backup.
 function discover({query='',role='all',directoryState=null,limit=30,offset=0,castDirectory=null}={}){
  const site=sites.get();
  if(!allowed(site.id))return;
  if(castDirectory&&site.id==='eporner')return directory(castDirectory.origin,castDirectory);
  const jav=site.id==='jable'||site.id==='missav';
  const {box,valid,signal}=sheet(site.id==='jable'?'JB 女优目录':site.id==='missav'?'MA 女优与片商':site.shortName+' 作者与频道');
  const data=directoryState?.site===site.id?directoryState:{site:site.id,people:[],pages:new Map()};
  const rows=[];
  for(const item of localItems()){
   if(!visibleWork(item))continue;
   const f=site.owner(item.raw);
   if(f)upsertSiteFollow(rows,f);
   if(['xv','jable','missav'].includes(site.id))for(const cast of site.performers?.(item.raw)||[])upsertSiteFollow(rows,cast);
   if(site.id==='eporner')for(const p of item.raw?.pornstars||[]){
    const cast=performer(p);
    if(cast?.personId)upsertSiteFollow(rows,cast);
   }
  }
  for(const prior of following){
   const f=normalizeSiteFollow(prior);
   if(f?.site===site.id)upsertSiteFollow(rows,f);
  }
  for(const f of data.people)upsertSiteFollow(rows,{...f});
  const search=node('input','sitePeopleQuery','');search.type='search';search.value=query;
  search.placeholder='搜索姓名、主页路径或编号';search.setAttribute('aria-label',search.placeholder);
  const tabs=node('div','sitePeopleRoles',''),results=node('div','siteDirectory','');
  const status=node('small','siteTip','');
  status.setAttribute('role','status');
  const filters=site.id==='jable'?[['performer','女优']]:
   site.id==='missav'?[['performer','女优'],['channel','片商']]:
   [['all','全部'],['author','发布者'],['channel','频道'],['performer','出演者']];
  if(!filters.some(([k])=>k===role))role=filters[0][0];
  const origin=()=>({query:search.value,role,directoryState:data,limit,offset});
  const lookupTerm=()=>search.value.normalize('NFKC').trim().replace(/^@/,'').trim();
  const key=()=>role+':'+lookupTerm().toLowerCase();
  let request=null,problem='';
  function cancel(){
   request?.abort();request=null;
  }
  signal.addEventListener('abort',cancel,{once:true});
  function filter(){
   cancel();problem='';offset=0;limit=30;draw();
  }
  function draw(){
   if(!valid())return;
   const term=lookupTerm(),match=personFilter(term);
   const matches=rows.filter(f=>(role==='all'||role===f.role)&&match(f));
   for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.role===role));
   results.replaceChildren(...matches.slice(0,limit).map(f=>personRow(f,()=>changed(),()=>works(f,origin()))));
   results.scrollTop=offset;
   more.hidden=matches.length<=limit;
   const page=data.pages.get(key()),next=(page?.number||0)+1;
   const cast=site.id==='eporner'&&role==='performer';
   const localOnly=term.length>80||/[\\/:?#&]/.test(term);
   lookup.hidden=cast||!site.publisherDirectory||localOnly||page?.hasMore===false;
   lookup.disabled=!!request;
   lookup.textContent=request?'正在查找…':problem?'重试第 '+next+' 页':page?'查找第 '+next+' 页':term?'站内查找署名':'加载站内署名';
   const count=matches.length?'匹配 '+matches.length+' 位':'暂无匹配';
   const source=page?'已查 '+page.number+' 页'+(page.hasMore?'':'，已到末页'):
    data.people.length?'已加载的署名及关注':'本机署名及关注';
   const hint=localOnly&&!cast?'站内查找请输入姓名或主页末段，最多 80 字':
    page?.source==='directory'?'公开目录':page||data.people.length?'署名汇总，非完整目录':'';
   status.textContent=[count,request?'正在查找第 '+next+' 页':problem||source,hint].filter(Boolean).join(' · ');
  }
  async function loadPeople(){
   if(!valid()||request||lookup.hidden)return;
   const cursor=key(),number=(data.pages.get(cursor)?.number||0)+1;
   const ctrl=request=new AbortController();
   const live=()=>valid()&&request===ctrl&&!ctrl.signal.aborted&&cursor===key();
   problem='';draw();
   try{
    const page=await site.publisherDirectory(role,number,ctrl.signal,[],lookupTerm());
    if(!live())return;
    for(const row of page.items){
     const f=normalizeSiteFollow({...row,links:undefined});
     if(f?.site!==site.id||role!=='all'&&f.role!==role)continue;
     upsertSiteFollow(data.people,f);
     upsertSiteFollow(rows,{...f});
    }
    data.pages.set(cursor,{number,source:page.source,hasMore:!!page.hasMore&&number<999});
   }catch(e){
    if(live())problem=e.retryAfter?'站点限流，请稍后再试':'加载失败，已保留结果';
   }finally{
    if(live()){request=null;draw()}
   }
  }
  for(const [key,label] of filters){
   const tab=button(label,()=>{if(key!==role){role=key;filter()}});
   tab.dataset.role=key;tabs.append(tab);
  }
  const more=button('显示更多已加载结果',()=>{limit+=30;draw()},'accent');
  const actions=node('div','sitePeopleActions',''),lookup=button('',loadPeople,'sitePeopleLoad accent');
  actions.append(lookup);
  if(site.id==='eporner')actions.append(button('浏览 EP 出演者目录',()=>directory(origin()),'accent'));
  search.oninput=filter;
  results.onscroll=()=>{offset=results.scrollTop};
  box.append(search,tabs,actions,status,results,more);
  box.append(button('粘贴主页链接',()=>add(),'siteSubAction'));
  draw();
  if(jav&&!data.pages.has(key())&&!lookup.hidden)loadPeople();
 }
 function directory(origin=null,view={origin,page:0,persons:new Map(),query:origin?.query||'',offset:0,hasMore:true}){
  if(!allowed('eporner'))return;
  const state=sheet('EP 出演者目录'),box=state.box;
  const search=node('input','','');search.type='search';search.placeholder='筛选已加载的出演者';
  search.value=view.query;
  search.setAttribute('aria-label',search.placeholder);
  const results=node('div','siteDirectory',''),message=node('small','siteTip','');
  const {persons}=view;
  const back=origin?{castDirectory:view}:null;
  function draw(){
   const q=search.value.trim();
   const list=[...persons.values()].filter(personFilter(q));
   results.replaceChildren(...list.map(f=>personRow(f,()=>changed(),()=>works(f,back))));
   if(!list.length&&q)results.append(node('small','siteTip',view.hasMore?'暂无匹配，可继续加载。':'暂无匹配，已到末页。'));
   results.scrollTop=view.offset;
   next.hidden=!view.hasMore;
   if(!next.disabled)message.textContent='已加载 '+persons.size+' 位 · 点姓名查看参演作品';
  }
  const next=button('加载更多',async()=>{
   if(!state.valid()||next.disabled||!view.hasMore)return;
   next.disabled=true;message.textContent='正在加载目录…';
   try{
    const data=await sites.get('eporner').performerDirectory(view.page+1,state.signal);
    if(!state.valid())return;
    view.page++;view.hasMore=data.hasMore;
    for(const p of data.items){const f=performer(p);if(f?.personId)persons.set(f.personId,f)}
    next.disabled=false;draw();
   }catch(e){if(state.valid())message.textContent=e.message+'，请稍后重试。'}
   finally{next.disabled=false}
  },'accent');
  search.oninput=()=>{view.query=search.value;view.offset=0;draw()};
  results.onscroll=()=>{view.offset=results.scrollTop};
  if(origin)box.append(button('‹ 返回作者与频道',()=>discover(origin),'siteSubAction'));
  box.append(search,message,results,next);
  if(view.page)draw();else next.click();
 }
 function menu(f){
  if(!allowed(f.site))return;
  const {box}=sheet(f.value);
  box.append(node('small','siteTip',subtitle(f)));
  if(hasWorks(f))box.append(button(f.role==='performer'?'查看参演作品':'查看发布作品',()=>{close();works(f)},'accent'));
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
  const jb=site==='jable',ma=site==='missav';
  const state=sheet(item?'关联发布者':ep?'添加 EP 关注':jb?'添加 JB 女优关注':ma?'添加 MA 关注':'添加 XV 关注'),box=state.box;
  if(ep)box.append(button('从出演者目录选择',()=>directory(),'accent'));
  const url=node('input','','');url.id='siteFollowUrl';url.type='url';url.maxLength=2048;url.value=initial;
  url.placeholder=ep?'粘贴 EP 会员、频道或出演者主页':jb?'粘贴 Jable 女优主页链接（如 jable.tv/models/...）':ma?'粘贴 MissAV 女优或片商主页链接':'粘贴 XV 发布者或频道主页';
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
  if(!['eporner','xv','jable','missav'].includes(item.site))return '';
  if(item.site==='jable'||item.site==='missav'){
   const models=sites.get(item.site).performers?.(item.raw);
   return models?.length?'女优 · '+models[0].value+(models.length>1?' 等 '+models.length+' 人':''):'';
  }
  const author=sites.get(item.site).owner(item.raw);
  if(author)return (author.role==='channel'?'频道':'发布')+' · '+author.value;
  const cast=item.site==='eporner'&&item.raw?.pornstars;
  if(cast?.length)return '出演 · '+cast[0].name+(cast.length>1?' 等 '+cast.length+' 人':'');
  const models=item.site==='xv'&&sites.get('xv').performers?.(item.raw);
  if(models?.length)return '出演 · '+models[0].value+(models.length>1?' 等 '+models.length+' 人':'');
  return '';
 }
 // The video and the byline are separate, independently focusable buttons.
 function bindByline(tile,item){
  if(!['eporner','xv','jable','missav'].includes(item.site))return;
  const info=tile.querySelector('.hasByline');
  if(!info)return;
  const action=button('',()=>showPeople(item),'cardAuthor siteByline');
  action.append(node('span','',info.textContent));
  action.setAttribute('aria-label','查看视频署名与关注，'+info.textContent);
  if(typeof info.replaceWith==='function')info.replaceWith(action);
  else{info.remove();tile.append(action)}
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
  if(item.site==='jable'||item.site==='missav'){
   for(const f of sites.get(item.site).performers?.(item.raw)||[])stack.append(personRow(f,()=>changed(),()=>works(f,null,item)));
   if(!stack.children.length)stack.append(node('small','',item.raw?._metaLoaded?'本视频未标注女优信息':'正在从播放页提取女优信息…'));
   return stack;
  }
  const author=sites.get(item.site).owner(item.raw),linked=xvLinked(item);
  if(linked)stack.append(publisherRow(linked,item,true));
  if(author&&!matchesSiteFollow(author,linked))stack.append(publisherRow(author,item,false));
  if(item.site==='eporner'){
   for(const p of item.raw?.pornstars||[]){
    const f=performer(p);
    if(f)stack.append(personRow(f,()=>changed(),()=>works(f,null,item)));
   }
   if(!stack.children.length)stack.append(node('small','','EP 未提供发布者或出演者'),button('添加主页',()=>{if(allowed(item.site))add()},'siteSubAction'));
  }else{
   for(const f of sites.get('xv').performers?.(item.raw)||[])stack.append(personRow(f,()=>changed(),()=>works(f,null,item)));
   if(!linked&&!author)stack.append(button('＋ 关联发布者或频道',()=>add(item),'siteSubAction'));
  }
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
  const row=$(platform.mobile?'#creatorRow':'#deskSiteCreatorRow');
  if(!row||!item||!['eporner','xv','jable','missav'].includes(item.site))return;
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
    if(item.site==='xv'&&(f.role==='performer'?site.matchesPerformer?.(item,f):site.matchesPublisher(item,f)&&!xvLinked(item)))result.push(item);
   }
  }
  return result.sort((a,b)=>(b.at||0)-(a.at||0));
 }
 function javKnown(site,targets){
  const local=localItems(),result=[];
  for(const f of targets){
   for(const item of local){
    if(item.site===site.id&&(f.role==='performer'?site.matchesPerformer?.(item,f):site.matchesPublisher?.(item,f)))result.push(item);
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
 const retry=button('重试',()=>loadWorks(true,true),'siteWorksMore siteRetry');
 bar.hidden=more.hidden=retry.hidden=true;$('#note').before(bar);grid.after(more,retry);
 function targetsFor(person){
  if(!person){
   const rows=activity.eligible(),unread=new Set(rows.filter(f=>activity.unseen(f).length));
   return rows.sort((a,b)=>Number(unread.has(b))-Number(unread.has(a)));
  }
  const prior=existing(person);
  return [prior&&(!person.personId||prior.personId)?prior:person];
 }
 function profileBar(state){
  const f=state.person,ep=state.site.id==='eporner';
  const hint=f?.role==='performer'&&ep?(f.personId?'按 EP 出演者 ID 核对参演作品':'暂无可核对的出演者 ID'):
   f?'仅展示可核实的作品'+(ep?'':'，手动关联另行标注'):'按本站公开署名核对关注动态';
  bar.classList.toggle('siteProfile',!!f);
  bar.replaceChildren();
  if(!f){
   bar.append(node('span','',hint),button('刷新动态',()=>loadWorks(false),'siteRefresh'));
   return;
  }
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
  actions.append(node('span','',hint));
  if(hasWorks(f))actions.append(button('刷新',()=>loadWorks(false),'siteRefresh'));
  if(f.site==='missav'&&typeof advFilter!=='undefined'){
   const castLabels={'':'人数：全部',individual:'单人作品',multiple:'多人作品'};
   const castOrder=['','individual','multiple'];
   const castBtn=button(castLabels[advFilter.cast||'']||'人数：全部',()=>{
    const next=castOrder[(castOrder.indexOf(advFilter.cast||'')+1)%castOrder.length];
    advFilter.cast=next;
    castBtn.textContent=castLabels[next];
    window.pgoSyncMaQuick?.();
    window.pgoCustomTabs?.sync?.();
    loadWorks(false);
   },'siteRefresh');
   actions.append(castBtn);
  }
  if(f.profile&&window.pgoCustomTabs){
   const pinBtn=button(window.pgoCustomTabs.isPinned(f)?'已钉选顶部':'钉选到顶部',()=>{
    window.pgoCustomTabs.togglePerson(f);
    pinBtn.textContent=window.pgoCustomTabs.isPinned(f)?'已钉选顶部':'钉选到顶部';
   },'siteRefresh');
   actions.append(pinBtn);
  }
  actions.append(external(f,'官网主页 ↗'));
  bar.append(row,actions);
  if(f.author&&f.profile&&!['jable','missav'].includes(f.site)){
   // A saved display name can be a private alias. Search only the public slug
   // shown on the button and require identity evidence on every returned card.
   const term=f.profile.split('/').pop().replace(/[-_]+/g,' ').trim();
   if(term&&term.length<=200){
    state.scan??={term,status:'ready'};
    bar.append(button('',()=>{
     if(state!==feed||!active())return;
     if(state.scan.ctrl)pauseSearch(state);
     else findPublished(state);
    },'siteFindPublished'));
    updateWorkButtons(state);
   }
  }
 }
 function updateWorkButtons(state){
  more.disabled=retry.disabled=state.busy;
  const refresh=bar.querySelector('.siteRefresh'),lookup=bar.querySelector('.siteFindPublished');
  if(refresh)refresh.disabled=state.busy;
  if(!lookup)return;
  const scan=state.scan;
  lookup.disabled=state.busy&&!scan.ctrl;
  lookup.textContent=scan.ctrl?'暂停核对':scan.status==='paused'?'继续核对第 '+scan.page+' 页':
   scan.status==='failed'?'重试第 '+scan.page+' 页':scan.status==='done'?'重新核对全部署名':
   '站内搜索「'+scan.term+'」并核对全部署名';
 }
 function searchProgress(scan){
  return '已核对 '+scan.pages.size+' 页 · '+(scan.incremental?'新增 '+scan.added+' 部 · 本机缓存 '+scan.cached+' 部':
   '明确署名 '+scan.matches.size+' 部 · 新增 '+scan.added+' 部');
 }
 function finishSearch(state,status,message){
  const scan=state.scan;
  scan.ctrl=null;state.ctrl=null;state.busy=false;scan.status=status;
  workCache.flush();
  updateWorkButtons(state);
  if(active())note.textContent=message+' · '+searchProgress(scan)+' · 非完整作品目录';
 }
 function pauseSearch(state){
  state.scan.ctrl.abort();
  finishSearch(state,'paused','已暂停，保留已核实的作品');
 }
 // Compare whole search pages before filtering by author. A page with no
 // matching byline can still have a valid continuation.
 function acceptSearchPage(state,rows){
  const scan=state.scan,person=state.targets[0];
  const signature=rows.map(item=>item.uid).sort().join('|');
  if(scan.pages.has(signature))return false;
  scan.pages.add(signature);
  const tiles=[],verified=[],added=[];
  if(scan.page===1)scan.head=rows.slice(0,64).map(item=>item.uid);
  for(const item of rows){
   if(scan.boundary?.has(item.uid))scan.overlap.add(item.uid);
   if(scan.incremental&&state.stored.has(item.uid))continue;
   if(!visibleWork(item)||!matchesSiteFollow(state.site.owner(item.raw),person))continue;
   const manual=item.site==='xv'&&xvLinked(item);
   if(manual&&!matchesSiteFollow(manual,person))continue;
   scan.matches.add(item.uid);
   verified.push(item);
   if(!scan.known.has(item.uid)){state.known.push(item);scan.known.add(item.uid)}
   state.extra.set(item.uid,item);
   if(state.items.has(item.uid))continue;
   // Keep current cards, scroll position and loaded covers intact while scanning.
   tiles.push(workTile(item,state.items.size,false));
   state.items.set(item.uid,item);added.push(item);scan.added++;
  }
  if(tiles.length){
   if(scan.incremental){
    listCache.all.splice(scan.inserted,0,...added);
    const before=grid.children[scan.inserted];
    if(before)before.before(...tiles);else grid.append(...tiles);
    scan.inserted+=tiles.length;
   }else{
    grid.append(...tiles);listCache.all.push(...added);
   }
  }
  if(!state.skipCache)workCache.put(person,verified);
  return true;
 }
 function searchScope(state){
  return JSON.stringify([state.person.profile,prefs.mode,!!prefs.hideMM,!!prefs.hideFF]);
 }
 function saveBoundary(state,next=0){
  if(state.skipCache||!state.cacheReady)return;
  const scan=state.scan;
  state.checkpoint={scope:scan.scope,head:scan.head,next};
  workCache.put(state.targets[0],[],state.checkpoint);
 }
 async function findPublished(state,incremental=false,firstSearch=null){
  if(state.busy||!state.person?.author||document.hidden)return;
  const scan=state.scan;
  if(scan.status==='ready'||scan.status==='done'){
   scan.page=1;scan.pages=new Set();scan.matches=new Set();scan.added=0;
   scan.known=new Set(state.known.map(item=>item.uid));
   scan.scope=searchScope(state);scan.incremental=incremental;
   scan.inserted=0;scan.cached=state.stored.size;
   if(incremental){
    const profile=state.results.get(personKey(state.targets[0]));
    for(const uid of profile?.items.keys()||[])if(!state.stored.has(uid))scan.added++;
   }
   scan.boundary=incremental?new Set(state.checkpoint.head):null;
   scan.overlap=new Set();
   scan.resume=incremental?state.checkpoint.next:0;
  }
  controller?.abort();
  const ctrl=controller=new AbortController(),untrack=sites.track(ctrl);
  const current=()=>state===feed&&active()&&controller===ctrl&&scan.ctrl===ctrl;
  state.ctrl=scan.ctrl=ctrl;state.busy=true;
  updateWorkButtons(state);
  let timeout,timedOut=false;
  try{
   while(current()&&!ctrl.signal.aborted){
    const page=scan.page;
    note.textContent=(scan.incremental?'正在检查新增作品':'正在核对署名')+' · 第 '+page+' 页'+
     (page>1?' · '+searchProgress(scan):scan.cached?' · 已载入本机缓存 '+scan.cached+' 部':'');
    timeout=setTimeout(()=>{timedOut=true;ctrl.abort()},activity.limits.timeout);
    const data=page===1&&firstSearch||await readList({site:state.site.id,q:scan.term,sort:'newest',page,checkCredits:true},ctrl.signal,[]);
    clearTimeout(timeout);
    if(!current()||ctrl.signal.aborted)return;
    if(!acceptSearchPage(state,normalizePage(data))){
     // Do not keep retrying an unreachable continuation every time this author opens.
     if(!scan.incremental||state.checkpoint.next)saveBoundary(state);
     return finishSearch(state,'done','第 '+page+' 页重复，已停止核对');
    }
    // Match the previous search head, including unrelated results. Never stop
    // just because a page has no credits, or because one pinned video repeats.
    const overlap=scan.boundary?.size&&scan.overlap.size>=Math.min(2,scan.boundary.size);
    if(!data.hasMore||overlap&&!scan.resume){
     saveBoundary(state);
     return finishSearch(state,'done',scan.incremental?'新增检查完成':'署名核对完成');
    }
    if(page>=999){
     saveBoundary(state);
     return finishSearch(state,'done','已达站点分页上限');
    }
    scan.page=overlap&&scan.resume?Math.max(page+1,scan.resume):page+1;
    if(overlap){scan.boundary=null;scan.resume=0}
    // A failed incremental pass must not advance a completed checkpoint.
    if(!state.checkpoint||state.checkpoint.next&&!scan.resume)saveBoundary(state,scan.page);
    note.textContent=searchProgress(scan)+' · 将继续第 '+scan.page+' 页';
    await new Promise(resolve=>setTimeout(resolve,700));
   }
  }catch(e){
   if(!current())return;
   const reason=timedOut?'核对超时':activity.limited(e)?'站点限流或需验证，请稍后重试':'暂时无法核对署名';
   finishSearch(state,'failed','第 '+scan.page+' 页'+reason+' · 已保留原列表');
  }finally{
   clearTimeout(timeout);untrack();
   if(state===feed&&scan.ctrl===ctrl&&active())finishSearch(state,'paused','已暂停');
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
  activity.cancel();
  const known=(feed?.known||listCache?.all||[]).filter(i=>i.site===site.id);
  if(source?.site===site.id&&!known.includes(source))known.push(source);
  if(document.body.classList.contains('verticalMode'))window.pgoVertical?.exit();
  portal.rememberPosition();
  controller?.abort();window.pgoInfinite?.reset?.();
  resetProfileUI();homeCache=null;homeNeedsReload=false;listCache=null;activeFilter=null;query='';personalized=false;
  feed={site,person,targets,known,origin,items:new Map(),stored:new Map(),next:[],live:sites.capture(),busy:false,
   extra:new Map(),results:new Map(),fresh:new Map(),failed:[]};
  window.desktopUI?.home([]);
  section='followingFeed';clear('discover');scrollTopNow();highlight('following');
  $('#heading').textContent=person?.value||'关注动态';
  $('#homeMode').hidden=$('#profile').hidden=$('#authorTabs').hidden=$('#advFilters').hidden=true;
  $('#filterToggle').setAttribute('aria-expanded','false');
  $('#diagnose').hidden=$('#reportPreview').hidden=$('#profileLink').hidden=true;
  $('#prev').disabled=$('#next').disabled=true;$('#page').textContent='';
  $('#match').textContent='';$('#scrollSentinel').hidden=true;
  grid.setAttribute('aria-busy','false');$('#loading').hidden=true;
  bar.hidden=false;more.hidden=retry.hidden=true;
  drawWorks(feed);
  if(person?.author&&workCache.enabled)openCachedWorks(feed);
  else loadWorks(false);
 }
 async function openCachedWorks(state){
  const ready=await workCache.ready();
  if(feed!==state||!active()||state.opened)return;
  state.cacheReady=ready&&!state.skipCache;
  if(state.cacheReady)restoreCredits(state);
  if(state.stored.size)drawWorks(state);
  loadWorks(false);
 }
 function restoreCredits(state){
  const saved=workCache.read(state.targets[0]);
  state.stored.clear();state.checkpoint=null;
  if(saved){
   for(const item of saved.items){
    const manual=xvLinked(item);
    if(visibleWork(item)&&(!manual||matchesSiteFollow(manual,state.targets[0])))state.stored.set(item.uid,item);
   }
   if(saved.search?.scope===searchScope(state))state.checkpoint=saved.search;
  }
 }
 function backToDirectory(prepare){
  if(!active()||!feed.origin)return false;
  const {origin,known}=feed;
  reset();
  listCache={all:known};
  if(prepare)prepare();
  else{
   section='browse';highlight('browse');
   $('#library').hidden=false;$('#feed').hidden=true;
  }
  window.siteUI?.refreshFollows();
  discover(origin);
  return true;
 }
 function workTile(it,i,unread){
  const manual=it.site==='xv'&&xvLinked(it),tile=card(it,i<4);
  if(unread){
   tile.classList.add('newRelease');
   tile.append(node('small','reason','新发现'));
  }
  if(manual)tile.querySelector('.card').append(node('small','cardInfo','手动关联 · '+manual.value));
  return attachCardMenu(tile,it);
 }
 function drawWorks(state){
  const items=new Map(),unread=new Set();
  const collect=rows=>{for(const item of rows)if(visibleWork(item))items.set(item.uid,item)};
  for(const f of state.targets){
   const key=personKey(f);
   for(const uid of state.fresh.get(key)||[])unread.add(uid);
   collect(state.results.get(key)?.items.values()||[]);
  }
  collect(state.extra.values());
  for(const item of state.stored.values()){
   const manual=xvLinked(item);
   if(!items.has(item.uid)&&visibleWork(item)&&(!manual||matchesSiteFollow(manual,state.person)))items.set(item.uid,item);
  }
  const known=state.site.id==='eporner'?epKnown(state.targets):state.site.id==='xv'?xvWorks(state.targets):javKnown(state.site,state.targets);
  for(const item of known)if(!items.has(item.uid)&&visibleWork(item))items.set(item.uid,item);
  state.items=items;
  const date=i=>Date.parse(String(i.raw?.publish_date||'').replace(' ','T'))||0;
  const rows=[...items.values()].sort((a,b)=>Number(unread.has(b.uid))-Number(unread.has(a.uid))||date(b)-date(a));
  listCache={all:rows};
  grid.replaceChildren(...rows.map((it,i)=>workTile(it,i,unread.has(it.uid))));
  syncButtons();
  return rows.length;
 }
 function active(){
  return !!feed&&section==='followingFeed'&&feed.live()&&allowed(feed.site.id);
 }
 function showProgress(state,count){
  const failed=state.failed.length;
  const pending=state.next.filter(t=>t.page===1).length;
  const sources=new Set([...state.results.values()].map(r=>r.source));
  const scope=sources.has('profile')?'公开主页已核实作品':sources.has('search')?'按署名核对，可能不完整':
   sources.has('cast')?'按出演者 ID 核对':'本机已知作品';
  const fresh=new Set([...state.fresh.values()].flatMap(ids=>[...ids]).filter(id=>state.items.has(id))).size;
  const status=count?'共 '+count+' 部'+(fresh?' · 新发现 '+fresh+' 部':''):'尚未找到可核实的作品';
  const errors=failed?' · '+failed+' 项读取失败'+(state.problem?'（'+state.problem+'）':'')+(count?' · 已保留列表':''):'';
  note.textContent=status+' · '+scope+(state.stored.size?' · 已载入本机缓存 '+state.stored.size+' 部':'')+(pending?' · 还有 '+pending+' 位未查':'')+errors;
  if(state.person&&!hasWorks(state.person))note.textContent='缺少可核实的出演者 ID，请从目录确认身份或前往官网。';
  more.hidden=!state.next.length&&!failed;
  more.textContent=state.limited||!state.next.length&&failed?'重试':pending?'继续检查关注':'加载更多作品';
  retry.hidden=!failed||!state.next.length||state.limited;
  retry.textContent='重试失败的 '+failed+' 项';
 }
 function acceptPage(state,task,res){
  const {person,page}=task,key=personKey(person);
  let group=state.results.get(key);
  if(!group||page===1)group={items:new Map(),pages:new Set(),source:res.source};
  group.source=res.source;
  const signature=res.items.map(i=>i.uid).sort().join('|');
  const repeated=signature&&group.pages.has(signature);
  if(signature)group.pages.add(signature);
  for(const item of res.items)group.items.set(item.uid,item);
  if(state.person?.author&&state.cacheReady&&!state.skipCache)workCache.put(person,res.items);
  state.results.set(key,group);
  if(!state.person&&page===1){
   activity.store(person,res);
   state.fresh.set(key,activity.unseen(person).map(i=>i.uid));
   activity.remember(person,res.items.map(i=>i.uid));
  }else if(state.person&&existing(person)){
   const fresh=activity.unseen(person).filter(i=>group.items.has(i.uid)).map(i=>i.uid);
   if(fresh.length){
    state.fresh.set(key,[...(state.fresh.get(key)||[]),...fresh]);
    activity.remember(person,fresh);persist();
   }
  }
  if(res.hasMore&&!repeated)state.next.push({person,page:page+1});
 }
 async function loadWorks(append,failedOnly=false){
  if(!active()||feed.busy)return;
  const state=feed,firstOpen=!state.opened;
  state.opened=true;
  if(!append){
   state.targets=targetsFor(state.person);
   if(!firstOpen&&state.cacheReady&&!state.skipCache)restoreCredits(state);
   profileBar(state);
   state.failed=[];state.limited=false;
   state.next=state.targets.filter(hasWorks).map(person=>({person,page:1}));
   state.fresh.clear();
  }
  const retrying=failedOnly||state.limited||!state.next.length&&state.failed.length;
  const queue=retrying?state.failed:state.next;
  const tasks=queue.splice(0,activity.limits.turn);
  state.limited=false;
  const started=Date.now(),log=state.log=listTrace=[];
  listElapsed=null;
  if(!tasks.length){showProgress(state,drawWorks(state));return}
  controller?.abort();const ctrl=controller=new AbortController(),untrack=sites.track(ctrl);
  const valid=()=>state===feed&&active()&&controller===ctrl&&!ctrl.signal.aborted;
  state.ctrl=ctrl;state.busy=true;updateWorkButtons(state);
  let saved=false,firstSearch=null;
  try{
   for(let i=0;i<tasks.length;i++){
    if(!valid())return;
    const task=tasks[i],{person,page}=task;
    if(!state.person&&!following.includes(person))continue;
    note.textContent=state.person?(state.stored.size?'已载入本机缓存 '+state.stored.size+' 部 · ':'')+'正在读取作品 · 第 '+page+' 页':'正在核对关注动态 · '+(i+1)+' / '+tasks.length;
    try{
     const cached=firstOpen&&!state.person&&page===1&&activity.cached(person);
     // The profile fallback may have already fetched the same newest search page.
     // Reuse the whole page (including unrelated results) only for the exact query.
     const reuse=!append&&page===1&&state.checkpoint&&state.scan?
      (term,data)=>{if(term===state.scan.term)firstSearch=data}:undefined;
     const res=cached?.fromShelf?cached:await activity.read(state.site,person,page,ctrl.signal,!state.person,reuse);
     if(!valid())return;
     if(!state.person&&!following.includes(person))continue;
     log.push((res.source==='profile'?'主页':res.source==='cast'?'出演者':'发布署名')+'第 '+page+' 页 · 核实 '+res.items.length+' 部'+(cached?.fromShelf?' · 本次检查缓存':''));
     acceptPage(state,task,res);
     if(!state.person&&page===1)saved=true;
     if(!state.person&&i===0&&tasks.length>1)drawWorks(state);
    }catch(e){
     if(!valid())return;
     const status=e.message?.match(/HTTP \d{3}/)?.[0];
     state.problem=status||(/超时/.test(e.message)?'超时':activity.limited(e)?'限流或验证':/身份|账号|来源/.test(e.message)?'身份不符':'请重试');
     log.push('第 '+page+' 页核对失败 · '+state.problem);
     state.failed.push(task);
     if(activity.limited(e)){
      state.limited=true;
      queue.unshift(...tasks.slice(i+1));break;
     }
    }
   }
   if(!valid())return;
   listElapsed=Date.now()-started;
   if(saved)persist();
   showProgress(state,drawWorks(state));
  }finally{
   untrack();
   if(state===feed&&state.ctrl===ctrl){
    state.busy=false;updateWorkButtons(state);
   }
  }
  workCache.flush();
  if(!append&&valid()&&state.checkpoint&&state.scan&&!state.failed.length&&
     ['ready','done'].includes(state.scan.status)&&state.checkpoint.scope===searchScope(state)){
   findPublished(state,true,firstSearch);
  }
 }
 function suspend(){
  activity.cancel();
  if(feed?.scan?.ctrl)return pauseSearch(feed);
  if(feed?.busy){
   feed.ctrl?.abort();feed.ctrl=null;feed.busy=false;
   more.hidden=retry.hidden=true;
   for(const btn of bar.querySelectorAll('button'))btn.disabled=false;
   note.textContent='作品检查已暂停，可刷新重试。';
  }
 }
 function reset(){
  close();suspend();
  workCache.flush();
  // PH uses the same section but no site-specific feed object.
  if(section==='followingFeed'&&prefs.private){
   section='following';listCache=null;grid.replaceChildren();note.textContent='';
   $('#loading').hidden=true;grid.setAttribute('aria-busy','false');
  }
  if(feed?.log&&listTrace===feed.log)listTrace=[];
  feed=null;bar.hidden=more.hidden=retry.hidden=true;bar.replaceChildren();
  document.body.classList.remove('siteFollowFeed');
  if(prefs.private&&currentItem===creatorItem&&creatorItem)renderCreators(currentItem);
 }
 function sync(){
  activity.sync();
  if(prefs.private)close();
  if(feed&&!active()&&!document.body.classList.contains('locked'))reset();
  if(feed?.scan?.ctrl&&(playing&&!mini||document.body.dataset.page))pauseSearch(feed);
  if(creatorItem!==currentItem)creatorItem=null;
  if(creatorItem&&creatorVisible!==allowed(creatorItem.site))renderCreators(creatorItem);
  document.body.classList.toggle('siteFollowFeed',active());
 }
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return;
  activity.cancel();
  if(feed?.scan?.ctrl)pauseSearch(feed);
  workCache.flush();
 });
 function forgetWorks(person){
  if(feed?.person&&(!person||matchesSiteFollow(person,feed.person))){
   if(feed.scan?.ctrl)pauseSearch(feed);
   feed.skipCache=true;feed.checkpoint=null;feed.stored.clear();
   if(active())drawWorks(feed);
  }
  return person?workCache.forget(person):workCache.clear();
 }
 return {supported,empty,add,hasWorks,menu,subtitle,works,renderCreators,reset,sync,active,close,activity,suspend,workCache,forgetWorks,
  byline,bindByline,canShowPeople,showPeople,discover,backToDirectory,personFilter,
  fromDirectory:()=>active()&&!!feed.origin,
  title:()=>active()?(feed.person?.value||'关注动态'):'',
  diagnostic:()=>active()?(feed.person?'作者主页':'关注动态'):'',
  refresh:()=>loadWorks(false)};
})();
