// Desktop navigation around the shared site directory, activity reader and identity rules.
window.pgoDesktopFollows=(()=>{
 const follows=window.pgoSiteFollows,activity=follows.activity;
 const phPeople=$('#people').onclick,body=document.body;
 const panel=node('section','','');panel.id='deskFollows';panel.hidden=true;
 $('#personal').after(panel);
 // The desktop PH renderer owns .authorLine. Keep its delayed credits separate.
 const creators=node('div','','');creators.id='deskSiteCreatorRow';$('#facets').before(creators);
 const btn=(text,run,cls='')=>{
  const b=node('button',cls,text);b.type='button';b.onclick=run;return b;
 };
 const top=node('div','deskFollowHead',''),title=node('h2','','我的关注');
 const find=btn('作者与频道',discover),add=btn('＋ 添加主页',()=>follows.add(),'primary');
 top.append(title,find,add);
 const updates=node('div','deskFollowUpdates','');
 const view=btn('查看关注动态',()=>follows.supported()?follows.works():openFollowingUpdates(),'primary');
 const info=node('small','','');info.setAttribute('role','status');
 const opt=node('label','',''),check=node('input','','');check.type='checkbox';
 const explanation=node('span','','进入关注页时检查更新');
 explanation.append(node('small','','按公开主页名搜索并核对署名，每轮最多 '+activity.limits.turn+' 位'));
 opt.append(check,explanation);
 check.onchange=()=>{
  activity.enable(sites.get().id,check.checked);refresh();
  if(check.checked)activity.check();
 };
 updates.append(view,info,opt);
 const filters=node('div','deskFollowFilters',''),search=node('input','','');
 search.type='search';search.placeholder='筛选姓名、主页或编号';search.setAttribute('aria-label',search.placeholder);
 search.oninput=draw;
 const cards=node('div','deskFollowCards',''),empty=node('div','deskFollowEmpty','');
 const roles=[['all','全部'],['author','作者'],['performer','出演者'],['channel','频道']];
 let role='all',lastSite='',lastPrivate=false,fromShelf=false;
 for(const [key,name] of roles){
  const b=btn(name,()=>{role=key;draw()});
  b.dataset.role=key;filters.append(b);
 }
 filters.append(search);panel.append(top,updates,filters,cards,empty);
 function category(f){
  if(f.role==='legacy')return 'author';
  if(f.role)return f.role;
  if(f.profile?.startsWith('channels/')||f.label==='频道')return 'channel';
  return f.profile?.startsWith('pornstar/')||f.kind==='stars[]'?'performer':'author';
 }
 function discover(){
  if(!follows.supported())return phPeople();
  if(!prefs.private)follows.discover();
 }
 function show(f){
  if(!following.includes(f)||prefs.private)return;
  if(follows.supported())return follows.hasWorks(f)?follows.works(f):follows.menu(f);
  fromShelf=true;
  if(f.profile){
   const ref=followedProfile(f);
   return ref?loadProfile(ref,1,false):notify('无法识别作者主页');
  }
  selectFilter(f);
 }
 function cardFor(f){
  const local=follows.supported(),row=node('div','sitePerson','');
  const go=btn('',()=>show(f),'sitePersonName'),meta=node('span','','');
  const hint=local?follows.subtitle(f):f.profile||'按名称聚合作品';
  meta.append(node('strong','',f.value),node('small','',f.label+' · '+hint));
  go.append(window.pgoCredits.avatar(f),meta);row.append(go);
  if(local&&activity.unseen(f).length)row.append(node('i','deskUnread','新'));
  if(local){
   const menu=btn('•••',()=>follows.menu(f));menu.setAttribute('aria-label','管理 '+f.value);row.append(menu);
  }else{
   const pair=matchingFollowPair(f);
   if(pair&&pair.named===f)row.append(btn('合并同名',async()=>{
    const choice=await window.pgoDialog.ask({title:'合并同名关注',message:'确认属于同一位作者？将保留 '+pair.profile.profile+' 的主页关注，移除名称聚合。',confirmText:'合并'});
    if(choice.choice==='ok'&&!prefs.private&&mergeFollowPair(pair))refresh();
   }));
   row.append(btn('取消关注',()=>{if(following.includes(f)){toggleFollow(f);refresh()}}));
  }
  return row;
 }
 function draw(){
  const rows=following.filter(follows.personFilter(search.value));
  for(const [index,[id,name]] of roles.entries()){
   const b=filters.children[index],matches=id==='all'?rows:rows.filter(f=>category(f)===id);
   const sid=sites.get().id;
   const lbl=id==='author'&&sid==='eporner'?'会员':id==='performer'&&(sid==='jable'||sid==='missav')?'女优':id==='channel'&&sid==='missav'?'片商':name;
   b.textContent=lbl+' '+matches.length;
   b.setAttribute('aria-pressed',String(role===id));
   b.hidden=id!=='all'&&!following.some(f=>category(f)===id);
  }
  const selected=role==='all'?rows:rows.filter(f=>category(f)===role);
  cards.replaceChildren(...selected.map(cardFor));
  if(!selected.length&&following.length)cards.append(node('p','','没有符合条件的关注对象，试试其他名称或角色。'));
 }
 function refresh(){
  if(panel.hidden||prefs.private||section!=='following')return;
  const site=sites.get(),local=follows.supported(),any=!!following.length;
  title.textContent=site.shortName+' · 我的关注 '+following.length;
  find.textContent=site.id==='jable'?'女优目录':site.id==='missav'?'女优与片商':local?'作者与频道':'搜索作者';
  add.hidden=!local;
  updates.hidden=filters.hidden=cards.hidden=!any;empty.hidden=any;
  empty.replaceChildren();
  if(!any){
   cards.replaceChildren();
   if(local)follows.empty(empty);
   else empty.append(node('p','','尚未关注作者。打开作者主页即可添加关注。'),btn('查找作者',discover,'primary'));
   return;
  }
  opt.hidden=!local;
  const summary=local?activity.summary():null;
  check.checked=!!summary?.enabled;
  view.disabled=local&&!summary.total;
  view.textContent='查看关注动态'+(summary?.count?' · 新发现 '+summary.count+' 部':'');
  info.textContent=summary?.checking?'正在核对本站署名…':summary?.hint||
   (local?'可核对 '+summary.total+' 位关注的公开署名':'查看关注作者的最新作品');
  if(role!=='all'&&!following.some(f=>category(f)===role))role='all';
  draw();
 }
 function open(autoCheck=true){
  if(prefs.private||body.classList.contains('locked'))return;
  portal.rememberPosition();follows.reset();controller?.abort();window.pgoInfinite?.reset();
  peopleSearchCtrl?.abort();++catalogId;
  resetProfileUI();query='';activeFilter=null;personalized=false;homeNeedsReload=false;
  fromShelf=false;section='following';clear('discover');highlight('following');
  $('#feed').hidden=true;$('#loading').hidden=true;grid.setAttribute('aria-busy','false');
  const wasOpen=!panel.hidden;scrollTopNow();sync();if(wasOpen)refresh();
  if(autoCheck&&follows.supported())activity.check();
 }
 function back(){
  if(playing&&!mini||body.dataset.page)return false;
  if(follows.backToDirectory(()=>open(false)))return true;
  if(section!=='followingFeed'&&!(section==='people'&&fromShelf))return false;
  open();return true;
 }
 const backBtn=btn('‹ 我的关注',back,'deskFollowBack');backBtn.hidden=true;
 $('#feedTools').before(backBtn);
 function sync(){
  const site=sites.get().id,local=follows.supported(),locked=body.classList.contains('locked');
  if(lastSite!==site||lastPrivate!==prefs.private){
   lastSite=site;lastPrivate=prefs.private;fromShelf=false;
   search.value='';role='all';cards.replaceChildren();empty.replaceChildren();
  }
  follows.sync();
  if(creators.childElementCount&&(!currentItem||(currentItem.site||'ph')==='ph'||prefs.private))creators.replaceChildren();
  const hidden=section!=='following'||playing&&!mini||locked||!!body.dataset.page;
  if(hidden)activity.cancel();
  if(panel.hidden!==hidden){
   panel.hidden=hidden;
   if(!hidden)refresh();
  }
  if(!hidden){
   if(!$('#feed').hidden)$('#feed').hidden=true;
   if(prefs.private){
    updates.hidden=filters.hidden=cards.hidden=add.hidden=true;
    empty.hidden=false;empty.textContent='退出隐私模式后可查看本站关注。';
    title.textContent='我的关注';find.hidden=true;
   }else if(find.hidden){find.hidden=false;refresh()}
  }
  if(!['following','followingFeed','people'].includes(section))fromShelf=false;
  const works=section==='followingFeed';
  body.classList.toggle('deskWorks',works);
  backBtn.hidden=!works&&!(section==='people'&&fromShelf);
  const backLabel=follows.fromDirectory()?'‹ 返回作者目录':'‹ 我的关注';
  if(backBtn.textContent!==backLabel)backBtn.textContent=backLabel;
  if($('#people').disabled!==(local&&prefs.private))$('#people').disabled=local&&prefs.private;
 }
 $('#people').onclick=discover;
 $('#following').onclick=()=>open();
 // Shared navigation toggles the list and player independently, including mini mode.
 const observer=new MutationObserver(sync);
 for(const element of [$('#feed'),$('#viewer'),$('#library'),$('#personal'),$('#queuePage'),$('#following')]){
  observer.observe(element,{attributes:true,attributeFilter:['hidden','disabled','class']});
 }
 observer.observe(body,{attributes:true,attributeFilter:['class','data-page']});
 sync();
 return {sync,refresh,open,back,discover,works:f=>follows.works(f)};
})();
