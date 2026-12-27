(()=>{
const body=document.body, main=$('main'), header=$('header');
const click=id=>()=>$('#'+id).click();
function button(text,action,icon){
 const b=node('button','',text);b.type='button';b.onclick=action;
 if(icon)b.prepend($('#'+icon+' svg').cloneNode(true));
 return b;
}
function block(id,before){
 const box=node('div','', '');box.id=id;before.before(box);return box;
}
async function xvBrowse(kind,value=''){
 if(sites.get().id!=='xv'||!sites.allowed('xv')||body.classList.contains('locked'))return;
 try{
  const result=await platform.xvBrowse({kind,value,allowFollow:!prefs.private});
  if(!result.opened)throw Error();
 }catch{notify('无法打开 XV 官网，请稍后重试')}
}
function xvSelect(id){
 if(sites.get().id!=='xv'||!sites.allowed('xv')||body.classList.contains('locked')||!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return;
 openInput('https://www.xvideos.com/video.'+id,{site:'xv'});
}
const dock=block('dock',main),top=block('mobileTop',header),tabs=block('mobileTabs',$('#feed')),
 shelf=block('shelf',$('#personal')), extra=block('suggestions',$('#catalogState'));
const sourceSheet=node('dialog','sheetDialog','');sourceSheet.id='sourceSheet';
sourceSheet.setAttribute('aria-labelledby','sourceTitle');body.append(sourceSheet);
const sourceSettings=node('div','sourceSettings','');
const sourceCode=node('span','sourceCode','PH');
const brand=button('',()=>{
 renderSources();sourceSheet.showModal();
});
brand.id='siteBrand';brand.setAttribute('aria-haspopup','dialog');
brand.append(node('i','','▶'),node('b','','PGo'),sourceCode,node('span','siteCaret','▾'));
sourceSheet.onclick=e=>{if(e.target===sourceSheet){
 const box=sourceSheet.getBoundingClientRect();
 if(e.clientY<box.top||e.clientX<box.left||e.clientX>box.right)sourceSheet.close();
}};
function healthClass(text,on){
 if(!on)return 'off';
 if(text.startsWith('正常')||text.includes('可用'))return 'ok';
 if(text==='检测中…')return 'busy';
 if(text==='检测失败')return 'err';
 return 'idle';
}
function siteCaps(site){
 const cap=site.capabilities,jav=site.id==='jable'||site.id==='missav';
 return [cap.nativePlayback?'原生播放':cap.embed?'官方播放器':'',cap.verticalFeed&&'竖屏',jav?(site.id==='jable'?'女优目录':'女优与片商'):(cap.profiles||cap.localRanking)&&'作者主页',cap.categories&&'分类',cap.download&&'下载',cap.localDemo&&'仅本地模拟'].filter(Boolean);
}
function siteMark(site){
 const m=node('span','sourceMark',site.shortName);
 m.dataset.site=site.id;
 return m;
}
function siteInfo(site,active=false){
 const box=node('span','sourceText','');
 const titleRow=node('span','sourceTitleRow','');
 titleRow.append(node('b','',site.displayName));
 if(active)titleRow.append(node('i','sourceActivePill','当前'));
 box.append(titleRow,node('small','sourceCaps',siteCaps(site).join(' · ')));
 return box;
}
function renderSources(){
 const current=sites.get(),enabled=prefs.enabledSites;
 $('#officialSite').href=current.base;
 sourceCode.textContent=current.shortName;
 brand.setAttribute('aria-label','切换片源站点，当前 '+current.displayName);
 const h=node('h2','','切换片源站点');h.id='sourceTitle';
 const close=button('×',()=>sourceSheet.close());close.setAttribute('aria-label','关闭');
 h.append(close);
 sourceSheet.replaceChildren(node('div','sheetGrip',''),h,node('small','siteHint','首页、分类、关注与自定义标签各站独立，收藏与历史共用。'));
 const summary=node('div','sourceSummaryBar','');
 const summaryTxt=node('div','sourceSummaryText','');
 summaryTxt.append(node('strong','','已启用 '+enabled.length+' / '+sites.ids.length+' 个站点'),node('small','','停用后保留本地数据，至少保留一个站点。'));
 const checkAll=button('全部检测',()=>{for(const id of enabled)portal.check(id)});
 checkAll.className='sourceCheckAll';
 checkAll.disabled=enabled.every(id=>portal.status(id)==='检测中…');
 summary.append(summaryTxt,checkAll);
 const cardList=node('div','sourceCardList','');
 sourceSettings.replaceChildren(summary,cardList);
 for(const id of sites.ids){
  const site=sites.get(id),active=site===current,on=enabled.includes(id);
  const health=on?portal.status(id):'已停用',hCls=healthClass(health,on);
  if(on){
   const b=button('',()=>{sourceSheet.close();
    if(!active)portal.switchSite(id)});
   b.className='sourceOption';b.dataset.site=id;b.setAttribute('aria-pressed',String(active));
   const info=siteInfo(site,active);
   const hEl=node('small','sourceHealthBadge '+hCls,'');
   hEl.append(node('i','healthDot',''),node('span','',health));
   info.append(hEl);
   b.append(siteMark(site),info,node('span','siteCheck',active?'✓':'›'));
   sourceSheet.append(b);
  }
  const card=node('div','sourceCard'+(active?' active':'')+(on?'':' disabled'),'');
  card.dataset.site=id;
  const topRow=node('div','sourceCardTop','');
  const toggle=document.createElement('input');
  toggle.type='checkbox';toggle.checked=on;toggle.disabled=on&&enabled.length===1;
  toggle.setAttribute('aria-label','启用 '+site.displayName);
  toggle.onchange=()=>{if(!portal.setEnabled(id,toggle.checked))toggle.checked=true};
  topRow.append(siteMark(site),siteInfo(site,active),toggle);
  const footRow=node('div','sourceCardFoot','');
  const statusEl=node('span','sourceHealthBadge '+hCls,'');
  statusEl.append(node('i','healthDot',''),node('span','',health));
  const acts=node('div','sourceCardActs','');
  if(on&&!active){
   const go=button('切换',()=>{
    if($('#preferences')?.open)$('#preferences').close();
    portal.switchSite(id);
   });
   go.className='sourceActBtn accent';
   acts.append(go);
  }
  const check=button(health==='检测失败'?'重试':health==='检测中…'?'检测中':'检测',()=>portal.check(id));
  check.className='sourceActBtn';
  check.disabled=!on||health==='检测中…';
  acts.append(check);
  footRow.append(statusEl,acts);
  card.append(topRow,footRow);
  cardList.append(card);
 }
 const manage=button('管理站点与连接检测',()=>{
  sourceSheet.close();$('#settings').click();window.mobilePrefUI.openPage('sources');
 });
 manage.className='sourceManage';sourceSheet.append(manage);
}
const siteFollows=window.pgoSiteFollows;
window.siteUI={xvSelect,refreshFollows:()=>sync(),openXvHome:()=>xvBrowse('home'),xvFollow(url){
 if(sites.get().id==='xv')siteFollows.add(null,url);
},xvHub(){
 if(sites.get().id!=='xv'||!sites.allowed('xv')||body.classList.contains('locked'))return;
 $('#browse').click();
},sync(changed=false){
 $('#batchSelectBtn').hidden=sites.get().capabilities.sourceMedia===false;
 renderSources();
 if(changed){
  feedOrigin=null;wasCatalogOpen=wasFollowing=false;lastOriginY=0;category=0;
  followQuery='';followRole='all';followSearchOpen=false;
  followSearchBtn.classList.remove('on');clearPull();
  body.classList.remove('catSearchOpen');
  sync();
 }
}};
const heading=node('strong','',''),back=button('‹',()=>window.mobileBack());
back.setAttribute('aria-label','返回');
const history=button('',click('recent'),'recent'),privacy=button('',click('privacy'),'probe'),
 settings=button('',click('settings'),'settings'),past=button('',click('pastSearch'),'recent');
privacy.innerHTML='<svg viewBox="0 0 24 24"><path d="M3 3l18 18M9 5Q17 3 22 12l-3 4M15 19Q7 21 2 12l3-4M10 10a3 3 0 0 0 4 4"/></svg>';
[history,privacy,settings,past].forEach((b,i)=>b.setAttribute('aria-label',['观看历史','隐私模式','设置','搜索历史'][i]));
const vertIconSvg='<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 9.2 15 12l-4.5 2.8Z" fill="currentColor" stroke="none"/></svg>';
const vEntry=button('',()=>window.pgoVertical?.enterFromCurrent?.());
vEntry.id='verticalEntry';vEntry.setAttribute('aria-label','竖屏播放');vEntry.innerHTML=vertIconSvg;
const catCount=node('span','catCountBadge','');catCount.id='catCountBadge';catCount.hidden=true;
const copyDiag=button('',()=>$('#diagnose').onclick());
copyDiag.id='copyHomeDiagnostic';copyDiag.hidden=true;
copyDiag.title='复制诊断信息';copyDiag.setAttribute('aria-label',copyDiag.title);
copyDiag.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="2" width="8" height="5" rx="2"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M7 14h2l2-4 2 7 2-3h2"/></svg>';
const catSearchBtn=button('',()=>{
 const open=body.classList.toggle('catSearchOpen');
 sync();
 if(open)setTimeout(()=>input.focus(),40);
 else input.blur();
});
new MutationObserver(()=>{if(body.classList.contains('catFeed')){const cnt=listCache?.all?.length||grid.children.length;catCount.hidden=!(cnt>0);if(cnt>0)catCount.textContent=String(cnt)}}).observe(grid,{childList:true});
catSearchBtn.id='catSearchBtn';catSearchBtn.hidden=true;catSearchBtn.setAttribute('aria-label','搜索');
catSearchBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
let followSearchOpen=false,followQuery='',followRole='all';
const followSearchBtn=button('',()=>{
 followSearchOpen=!followSearchOpen;
 if(!followSearchOpen)followQuery='';
 followSearchBtn.classList.toggle('on',followSearchOpen);
 renderShelf();
 if(followSearchOpen)setTimeout(()=>$('#followFilterInput')?.focus(),40);
});
followSearchBtn.id='followSearchBtn';followSearchBtn.hidden=true;followSearchBtn.setAttribute('aria-label','筛选已关注作者');
followSearchBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
const followAddBtn=button('',()=>siteFollows.supported()?siteFollows.add():$('#people').click());
followAddBtn.id='followAddBtn';followAddBtn.hidden=true;followAddBtn.setAttribute('aria-label','搜索发现新作者');
followAddBtn.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
top.append(back,brand,heading,catCount,vEntry,copyDiag,catSearchBtn,followSearchBtn,followAddBtn,history,past,privacy,settings);
const retryBtn=$('#retry');
if(retryBtn){
 retryBtn.innerHTML='<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>';
 retryBtn.setAttribute('aria-label','刷新');
}
const form=$('form'),submit=$('form button');
submit.classList.remove('primary');
submit.replaceChildren($('#discover svg').cloneNode(true));
submit.firstChild.innerHTML='<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>';
submit.setAttribute('aria-label','搜索或播放');
form.prepend(submit);
const link=button('',()=>{if(input.value.trim())form.requestSubmit();else input.focus()},'embed');link.setAttribute('aria-label','输入或打开链接');form.append(link);
form.addEventListener('submit',()=>{input.blur();body.classList.remove('catSearchOpen')});
const destinations=['discover','browse','following','mine'];
function panel(id){
 portal.rememberPosition();
 if(section==='followingFeed')siteFollows.reset();
 activeFilter=null;query='';
 section=id;clear('discover');showList();window.scrollTo(0,0);
 if(id==='following'&&siteFollows.supported()&&!prefs.private)siteFollows.activity.check();
}
['首页','发现','关注','我的'].forEach((label,i)=>{
 const id=destinations[i];
 dock.append(button(label,i<2?click(id):()=>panel(id),['discover','browse','following','people'][i]));
});
const tabKeys=['forYou','featured','weekly','newest'];
const tabButtons=['为你推荐','推荐','热门','最新'].map((s,i)=>{
 const b=button(s,()=>{
  input.value='';
  const order=['weekly','featured','weekly','newest'][i];
  if(!window.pgoCustomTabs?.active()&&(i===0||sites.get().capabilities.localRanking)&&section===(i===0?'forYou':'discover')&&!query&&!activeFilter&&sort.value===order)return refreshCurrentList();
  if(i===0)load('',1,order,null,true);
  else portal.openOrdinaryHome(order);
 });
 b.dataset.builtin=tabKeys[i];
 return b;
});
const tabByKey=Object.fromEntries(tabKeys.map((k,i)=>[k,tabButtons[i]]));
const xvWeb=button('官网',()=>xvBrowse('home'));xvWeb.hidden=true;
const tabAddBtn=button('',()=>window.pgoCustomTabs?.manage());
tabAddBtn.id='mobileTabAdd';tabAddBtn.setAttribute('aria-label','添加或管理自定义标签');
tabAddBtn.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
const customTabBtns=[];
function syncMobileCustomTabs(){
 const order=window.pgoCustomTabs?.builtinOrder?.()||tabKeys;
 const hiddenSet=new Set(window.pgoCustomTabs?.builtinHidden?.()||[]);
 for(const k of order){
  const btn=tabByKey[k];
  if(!btn)continue;
  btn.hidden=(k==='forYou'?!sites.get().capabilities.personalized:false)||hiddenSet.has(k);
  xvWeb.before(btn);
 }
 for(const b of customTabBtns)b.remove();
 customTabBtns.length=0;
 const cur=window.pgoCustomTabs?.active()||'';
 for(const entry of window.pgoCustomTabs?.list()||[]){
  const text=entry.type==='person'?'★ '+entry.label:entry.label;
  const b=button(text,()=>window.pgoCustomTabs.open(entry.id));
  b.className='customTabBtn'+(entry.type==='person'?' isPersonTab':'');
  b.classList.toggle('chosen',cur===entry.id);
  tabAddBtn.before(b);
  customTabBtns.push(b);
 }
}
tabs.append(...tabButtons,xvWeb,tabAddBtn);
window.pgoCustomTabs?.onChange(syncMobileCustomTabs);
syncMobileCustomTabs();
const categoryTabs=block('categoryTabs',$('#catalog'));
let category=0;
['分类','标签','作者与频道'].forEach((s,i)=>categoryTabs.append(button(s,()=>{
 if(i===2&&siteFollows.supported())return siteFollows.discover();
 $('#'+['cats','tags','people'][i]).click();
})));
for(const [i,id] of ['cats','tags','people'].entries()){
 $('#'+id).addEventListener('click',()=>{category=i;sync()});
}
$('#browse').addEventListener('click',()=>{category=0;sync()});
function title(parent,text,more,action){
 const h=node('h2','',text);if(more)h.append(button(more+' ›',action));parent.append(h);
}
function suggestions(){
 extra.replaceChildren();if(prefs.private)return;
 const items=homeCache?.all.filter(i=>!hiddenByPreference(i.raw))||[];
 const topics=[...new Set(items.flatMap(i=>names(i.raw,'tags[]')))].slice(0,6);
 const authors=new Map();
 for(const i of items){const f=owner(i.raw);if(f)authors.set(f.value,f)}
 if(topics.length&&(!localDiscovery()||category===0)){
  title(extra,localDiscovery()?'本页关键词':'热门标签');
  const list=node('div','topics','');
  topics.forEach((s,i)=>list.append(button((i+1)+'   '+s,()=>selectFilter({kind:'tags[]',value:s,label:'标签'}))));
  extra.append(list);
 }
 if(authors.size&&!siteFollows.supported()){
  title(extra,'推荐作者');const list=node('div','authors','');
  for(const [name,f] of [...authors].slice(0,6)){
   const b=button(name,()=>selectFilter(f));b.prepend(node('b','',Array.from(name)[0]));list.append(b);
  }
  extra.append(list);
 }
}
function openMobileFollow(f){
 if(siteFollows.supported())return f.profile&&f.role!=='legacy'?siteFollows.works(f):siteFollows.menu(f);
 if(!f.profile)return selectFilter(f);
 const ref=followedProfile(f);
 if(!ref)return notify('无法识别作者主页地址');
 return loadProfile(ref,1,false);
}
let followItemDlg=null;
function openFollowMenu(f){
 if(siteFollows.supported())return siteFollows.menu(f);
 if(!followItemDlg){
  followItemDlg=node('dialog','sheetDialog','');followItemDlg.id='followItemMenu';
  followItemDlg.onclick=e=>{if(e.target===followItemDlg)followItemDlg.close()};
  body.append(followItemDlg);
 }
 const box=node('div','sheetMenuBox','');
 box.append(node('div','sheetMenuTitle',f.value),node('small','sheetMenuSub',(f.label||'作者')+(f.profile?' · '+f.profile:'')));
 const addAct=(lbl,cls,fn)=>{
  const b=button(lbl,()=>{followItemDlg.close();fn()});
  if(cls)b.className=cls;
  box.append(b);
 };
 addAct(f.profile?'进入作者主页':'按名称查看作品','',()=>{
  openMobileFollow(f);
 });
 addAct('搜索该作者相关视频','accent',()=>{input.value=f.value;$('header form').requestSubmit()});
 const pair=matchingFollowPair(f);
 if(pair)addAct('合并同名关注','',async()=>{
  const answer=await window.pgoDialog.ask({title:'合并同名关注',message:'确认是同一位作者吗？将保留 '+pair.profile.profile+' 的主页关注，移除「'+pair.named.value+'」的名称聚合。',confirmText:'保留主页关注'});
  if(answer.choice!=='ok'||!mergeFollowPair(pair))return;
  renderShelf();sync();notify('已保留主页关注');
 });
 addAct('取消关注','danger',()=>{toggleFollow(f);renderShelf();sync();notify('已取消关注 '+f.value)});
 addAct('取消','',()=>{});
 followItemDlg.replaceChildren(box);
 followItemDlg.showModal();
}
function followCategoryOf(f){
 if(f.role==='legacy')return 'author';
 if(f.role==='performer')return 'star';
 if(f.role==='channel')return 'channel';
 if(f.role==='author')return 'author';
 const p=String(f.profile||''),lbl=String(f.label||'');
 if(p.startsWith('channels/')||p.startsWith('channel/')||lbl==='频道')return 'channel';
 if(p.startsWith('pornstar/')||lbl.includes('出演者')||f.kind==='stars[]')return 'star';
 return 'author';
}
function renderShelf(){
 // Keep a live WebView input through background follow checks and IME composition.
 const keepSearch=section==='following'&&followSearchOpen&&!prefs.private&&following.length&&shelf.querySelector('.followSearchRow');
 const scroll=shelf.querySelector('.followRoleRow')?.scrollLeft||0;
 if(keepSearch){
  while(keepSearch.nextSibling)keepSearch.nextSibling.remove();
 }else shelf.replaceChildren();
 if(section==='following'){
  if(sites.get().capabilities.localDemo){shelf.append(node('div','followEmptyCard','离线样例不提供作者关注'));return}
  const local=siteFollows.supported(),ep=sites.get().id==='eporner';
  if(local&&!prefs.private&&!following.length)return siteFollows.empty(shelf);
  if(prefs.private||!following.length){
   const empty=node('div','followEmptyCard','');
   const ico=node('div','followEmptyIcon','');
   ico.innerHTML=prefs.private?'<svg viewBox="0 0 24 24"><path d="M3 3l18 18M9 5Q17 3 22 12l-3 4M15 19Q7 21 2 12l3-4"/></svg>':'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z"/></svg>';
   const ttl=node('b','',prefs.private?'隐私模式已隐藏关注列表':'还没有关注任何作者');
   const desc=node('small','',prefs.private?'退出隐私模式后即可查看关注作者与最新动态':'关注喜欢的作者、出演者或频道，随时聚合查看最新作品与竖屏连刷');
   const cta=button(prefs.private?'退出隐私模式':'＋ 去搜索发现作者',prefs.private?click('privacy'):click('people'));
   cta.className='primary followEmptyCta';
   empty.append(ico,ttl,desc,cta);
   shelf.append(empty);
   return;
  }
  if(followSearchOpen&&!keepSearch){
   const sRow=node('div','followSearchRow','');
   const inp=document.createElement('input');
   inp.id='followFilterInput';inp.type='search';inp.placeholder='筛选姓名、主页或编号…';inp.value=followQuery;
   inp.setAttribute('aria-label',inp.placeholder);
   const clr=button('×',()=>{followQuery='';followSearchOpen=false;followSearchBtn.classList.remove('on');renderShelf()});
   clr.className='followSearchClear';
   sRow.append(inp,clr);
   shelf.append(sRow);
  }
  const hero=node('button','followHeroBanner','');hero.type='button';
  hero.onclick=()=>local?siteFollows.works():openFollowingUpdates();
  const hIcon=node('span','followHeroIcon','');
  hIcon.innerHTML='<svg viewBox="0 0 24 24"><path d="M8 5.5 19 12 8 18.5Z" fill="currentColor" stroke="none"/></svg>';
  const hTxt=node('span','followHeroText','');
  const updates=local?siteFollows.activity.summary():null;
  hTxt.append(node('b','',local?'关注动态'+(updates.count?' · 新发现 '+updates.count+' 部':''):'关注作者最新动态'),node('small','',local?
   (updates.checking?'正在核对本站署名…':updates.hint||'汇总 '+updates.total+' 位关注对象的已核实作品'):
   '汇总 '+following.length+' 位关注新作 · 支持竖屏连刷'));
  const hCta=node('span','followHeroCta','查看 ›');
  hero.append(hIcon,hTxt,hCta);
  if(!local||updates.total)shelf.append(hero);
  else shelf.append(node('small','siteFollowTip','暂无可检查的关注对象，请先确认主页身份或检查屏蔽设置。'));
  if(local&&updates.total){
   const row=node('label','siteCheckToggle',''),input=node('input','','');
   const id=sites.get().id;
   input.type='checkbox';input.checked=updates.enabled;
   input.onchange=()=>{
    siteFollows.activity.enable(id,input.checked);
    if(input.checked)siteFollows.activity.check();
    renderShelf();
   };
   const detail=node('span','','');
   detail.append(node('strong','','进入关注页时检查更新'),node('small','','用公开主页名在本站搜索，仅核对明确署名。每次最多 '+siteFollows.activity.limits.turn+' 位。'));
   row.append(detail,input);shelf.append(row);
  }

  const counts={all:following.length,author:0,star:0,channel:0};
  for(const f of following)counts[followCategoryOf(f)]++;
  if(!counts[followRole])followRole='all';
  const roleRow=node('div','followRoleRow','');
  const sid=sites.get().id,jb=sid==='jable',ma=sid==='missav';
  for(const [key,lbl] of [['all','全部'],['author',ep?'会员':'作者'],['star',jb||ma?'女优':'出演者'],['channel',ma?'片商':'频道']]){
   if(key!=='all'&&!counts[key])continue;
   const pill=button(lbl+' '+counts[key],()=>{followRole=key;drawMatches()});
   pill.dataset.role=key;pill.dataset.label=lbl;
   pill.className='followRolePill';
   roleRow.append(pill);
  }
  if(roleRow.children.length>1){shelf.append(roleRow);roleRow.scrollLeft=scroll}
  if(followSearchOpen)$('#followFilterInput').oninput=e=>{followQuery=e.target.value;drawMatches()};
  function drawMatches(){
   const matches=followQuery?following.filter(siteFollows.personFilter(followQuery)):following;
   const totals={all:matches.length,author:0,star:0,channel:0};
   for(const f of matches)totals[followCategoryOf(f)]++;
   for(const pill of roleRow.children){
    const selected=pill.dataset.role===followRole;
    pill.classList.toggle('on',selected);
    pill.setAttribute('aria-pressed',String(selected));
    pill.textContent=pill.dataset.label+' '+totals[pill.dataset.role];
   }
   for(const node of shelf.querySelectorAll('.followCard,.followNoMatch'))node.remove();
   const visible=followRole==='all'?matches:matches.filter(f=>followCategoryOf(f)===followRole);
   if(!visible.length)shelf.append(node('p','followNoMatch','当前分类中没有匹配「'+followQuery+'」的关注对象'));
   for(const f of visible)addFollowCard(f);
  }
  function addFollowCard(f){
   const cat=followCategoryOf(f);
   const row=node('div','person followCard','');
   const go=button('',()=>openMobileFollow(f));
   const meta=node('span','personMeta','');
   const topLine=node('span','followNameRow','');
   const nameEl=node('strong','followName',f.value);
   const roleTag=node('i','followRoleTag '+cat,local?f.label:cat==='channel'?(ma?'片商':'频道'):cat==='star'?(jb||ma?'女优':'出演者'):'作者');
   topLine.append(nameEl,roleTag);
   if(local&&siteFollows.activity.unseen(f).length)topLine.append(node('i','siteUnread','新'));
   const subTxt=local?siteFollows.subtitle(f):f.profile?'@'+f.profile.split('/').pop():'按名称聚合作品';
   meta.append(topLine,node('small','',subTxt));
   go.append(window.pgoCredits.avatar(f),meta);
   const moreBtn=button('',e=>{e.stopPropagation();openFollowMenu(f)});
   moreBtn.className='followMoreBtn';moreBtn.setAttribute('aria-label','更多操作');
   moreBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>';
   row.append(go,moreBtn);shelf.append(row);
  }
  drawMatches();
  return;
 }
 const links=node('div','quick','');
 ['recent','queue','local','embed'].forEach((id,i)=>links.append(button(['观看历史','播放队列','本地视频','链接播放'][i],i===3?()=>{
  $('#discover').click();catSearchBtn.click();input.focus();
 }:click(id),id)));
 const downloads=button('下载管理',click('downloadCenter'),'downloadCenter');
 downloads.className='offlineEntry';
 shelf.append(links,downloads);title(shelf,'收藏夹','管理',click('favorites'));
 const strip=node('div','folderStrip','');
 folders.forEach((f,i)=>{
  const b=button(f.name,()=>{selected=i;$('#favorites').click()});
  const poster=node('div','poster',''),item=coverFor(f)||f.items[0];
  if(item&&!prefs.private)mountCover(poster,item);
  else poster.append($('#favorites svg').cloneNode(true));
  poster.append(node('span','',f.items.length+' 部'));b.prepend(poster);strip.append(b);
 });
 shelf.append(strip);title(shelf,'最近观看','全部历史',click('recent'));
 if(!prefs.private&&recent.length){
  const list=node('div','historyList','');list.append(...recent.slice(0,5).map(assetCard));shelf.append(list);
 }else shelf.append(node('small','',prefs.private?'隐私模式下已隐藏历史':recording?'暂无观看记录':'观看历史已暂停，可在设置中开启。'));
}
// Shared navigation sets the section before updating the visible panels.
const oldHighlight=highlight;
highlight=id=>{oldHighlight(id);queueMicrotask(sync)};
let feedOrigin=null,wasCatalogOpen=false,wasCategory=0,wasFollowing=false,lastOriginY=0;
window.addEventListener('scroll',()=>{portal.rememberPosition();if(wasCatalogOpen||wasFollowing)lastOriginY=scrollY},{passive:true});
dock.addEventListener('click',()=>{feedOrigin=null});
function sync(){
 const suspended=!!window.pgoVideo?.isSuspended?.();
 const watch=playing&&!mini&&!suspended,own=['mine','following'].includes(section),catalogOpen=!$('#library').hidden&&!watch;
 const home=(['discover','forYou'].includes(section))&&!query&&!activeFilter;
 const personal=['queue','favorites','recent'].includes(section);
 if(!watch&&!catalogOpen&&!own&&!home&&!personal){
  if(wasCatalogOpen)feedOrigin={type:'library',tab:wasCategory,y:lastOriginY};
  else if(wasFollowing)feedOrigin={type:'following',y:lastOriginY};
 }else if(home||own||catalogOpen){
  feedOrigin=null;
 }
 const followFeed=!watch&&section==='followingFeed';
 siteFollows.sync();
 const searchFeed=!watch&&!home&&!own&&!personal&&!catalogOpen&&!activeFilter&&!!query;
 const catFeed=!watch&&!home&&!own&&!personal&&!catalogOpen&&(followFeed||searchFeed||(!!activeFilter&&!activeFilter.profile&&!activeFilter.author));
 body.classList.toggle('watching',watch);body.classList.toggle('docked',mini);
 body.classList.toggle('homeFeed',home);body.classList.toggle('catalogOpen',catalogOpen);
 const followHub=!watch&&section==='following';
 const profileFeed=!watch&&!own&&!personal&&!catalogOpen&&!!activeFilter?.profile;
 body.classList.toggle('catFeed',catFeed);
 body.classList.toggle('followFeed',followFeed);
 body.classList.toggle('followHub',followHub);
 body.classList.toggle('profileFeed',profileFeed);
 body.classList.toggle('personalFeed',personal&&!watch);
 if(!catFeed&&!home)body.classList.remove('catSearchOpen');
 if(!followHub&&followSearchOpen){followSearchOpen=false;followQuery='';followSearchBtn.classList.remove('on')}
 dock.hidden=top.hidden=watch;
 header.hidden=watch||own||personal||catalogOpen||profileFeed||((catFeed||home)&&!body.classList.contains('catSearchOpen'));
 const xv=sites.get().id==='xv';
 tabs.hidden=watch||!home;xvWeb.hidden=!xv;shelf.hidden=watch||!own;
 if(!watch)$('#feed').hidden=own||personal||catalogOpen;
 if(watch&&currentItem)$('#starNow').textContent=folders.some(f=>contains(f,currentItem))?'★ 已收藏':'☆ 收藏';
 const index=section==='following'||section==='followingFeed'?2:personal||section==='mine'?3:catalogOpen||['browse','people'].includes(section)?1:0;
 [...dock.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
 const hasFeed=!watch&&!own&&!catalogOpen;
 brand.classList.toggle('compactBrand',!home);heading.hidden=home;
 vEntry.hidden=!hasFeed||!sites.get().capabilities.verticalFeed;
 copyDiag.hidden=!home&&!(followFeed&&siteFollows.active());
 catSearchBtn.hidden=!(catFeed||home);
 followSearchBtn.hidden=!(followHub&&!prefs.private&&following.length>0);
 followAddBtn.hidden=!followHub;
 const personalCnt=section==='favorites'?(folders[selected]?.items?.length||0):section==='recent'?recent.length:section==='queue'?queue.length:0;
 const cnt=catFeed?(listCache?.all?.length||grid.children.length):followHub&&!prefs.private?following.length:personal&&!watch?personalCnt:0;
 catCount.hidden=!((catFeed||followHub||(personal&&!watch))&&cnt>0);
 if(cnt>0)catCount.textContent=String(cnt);
 const pMore=$('#profileMoreBtn');if(pMore)pMore.hidden=!profileFeed;
 history.hidden=true;
 privacy.hidden=!(home||section==='mine');
 privacy.setAttribute('aria-pressed',String(prefs.private));
 settings.hidden=section!=='mine';
 past.hidden=!(catalogOpen&&!prefs.private);
 back.hidden=home||own||catalogOpen;
 heading.textContent=followFeed?siteFollows.title()||'关注动态':searchFeed?query:profileFeed?(activeFilter?.value||'作者主页'):catFeed?(activeFilter?.value||'分类'):
  ({mine:'我的',following:'我的关注',followingFeed:'关注动态',queue:'播放队列',favorites:'收藏夹',recent:'观看历史'})[section]||
  (catalogOpen?'发现':section==='people'?'作者主页':query?'搜索结果':'分类');
 const sid=sites.get().id,ep=sid==='eporner',jb=sid==='jable',ma=sid==='missav';
 followAddBtn.setAttribute('aria-label',siteFollows.supported()?'添加本站关注':'搜索发现新作者');
 const featured=xv?'热门':ep?'高分':'推荐';
 if(tabButtons[2].textContent!==(xv?'首页':'热门'))tabButtons[2].textContent=xv?'首页':'热门';
 if(tabButtons[1].textContent!==featured)tabButtons[1].textContent=featured;
 const label=ep||xv||jb||ma?'关键词':'标签';
 body.classList.toggle('siteDiscovery',ep||xv||jb||ma);
 if(categoryTabs.children[1].textContent!==label)categoryTabs.children[1].textContent=label;
 const peopleLabel=jb?'女优':ma?'女优与片商':'作者与频道';
 if(categoryTabs.children[2].textContent!==peopleLabel)categoryTabs.children[2].textContent=peopleLabel;
 syncDiscoveryControls();
 tabButtons[0].hidden=!sites.get().capabilities.personalized;
 tabButtons[0].disabled=prefs.private;
 categoryTabs.children[2].hidden=siteFollows.supported()?prefs.private:!sites.get().capabilities.profiles;
 followAddBtn.hidden||=prefs.private||(!sites.get().capabilities.profiles&&!siteFollows.supported());
 const curTopic=window.pgoCustomTabs?.active()||'';
 tabButtons.forEach((b,i)=>b.classList.toggle('chosen',!curTopic&&i===(personalized?0:sort.value==='newest'?3:sort.value==='featured'?1:2)));
 syncMobileCustomTabs();
 if(profileFeed){
  const isUp=activeFilter?.tab==='uploads';
  $('#profileUploads')?.classList.toggle('on',isUp);
  $('#profileVideos')?.classList.toggle('on',!isUp);
 }
 if(!shelf.hidden)renderShelf();
 if(catalogOpen){
  [...categoryTabs.children].forEach((b,i)=>b.classList.toggle('chosen',i===category));
  $('#catalog').hidden=category!==1; suggestions();
 }
 wasCatalogOpen=catalogOpen;wasCategory=category;wasFollowing=!watch&&section==='following'&&!shelf.hidden;
}
window.mobileBack=()=>{
 if($('#customTabDialog')?.open){$('#customTabDialog').close();return true}
 if($('#preferences')?.open){
  if(window.mobilePrefUI?.back?.())return true;
  $('#preferences').close();return true;
 }
 if($('#downloads')?.open){
  if(window.mobileDlUI?.back?.())return true;
  $('#downloads').close();return true;
 }
 if(window.pgoVertical?.inPortfolio?.()){window.pgoVertical.portfolioAction('exit');return true}
 if(body.classList.contains('verticalMode')){window.pgoVertical?.exit();return true}
 if(window.pgoVertical?.inAuthorReturn?.()){window.pgoVertical.resumeFromAuthor();return true}
 if(playing&&!mini){$('#minimize').click();return true}
 if(section==='followingFeed'){feedOrigin=null;if(!siteFollows.backToDirectory())panel('following');return true}
 if(['recent','queue','favorites'].includes(section)){feedOrigin=null;panel('mine');return true}
 if($('#library').hidden&&feedOrigin?.type==='library'){
  const orig=feedOrigin;feedOrigin=null;
  controller?.abort();activeFilter=null;query='';
  category=orig.tab;section=category===2?'people':'browse';
  $('#library').hidden=false;$('#feed').hidden=true;
  $('#catalog').hidden=category!==1;$('#peopleSearch').hidden=category!==2;
  $('#chips').classList.toggle('peopleResults',category===2);
  sync();
  if(category<2&&!$('#chips').children.length)catalog(category===1);
  else window.scrollTo(0,orig.y||0);
  return true;
 }
 if($('#library').hidden&&feedOrigin?.type==='following'){
  const y=feedOrigin.y||0;feedOrigin=null;
  panel('following');window.scrollTo(0,y);return true;
 }
 if(['discover','forYou'].includes(section)&&!query&&!activeFilter&&page>1&&(personalized||sites.get().capabilities.localRanking)){
  load('',1,sort.value,null,personalized,'prev');return true;
 }
 if(section!=='discover'||query||activeFilter||page>1){$('#discover').click();return true}
 if(mini){stopPlayback();return true}
 return false;
};
const vDiagBtn=button('复制竖屏诊断日志',async()=>{
 const res=await window.pgoVideo?.vdiag?.().catch(()=>({}));
 const report=[
  'PGo 竖屏加载诊断 · '+($('#hostInfo')?.textContent||'Android'),
  '隐私模式: '+(prefs.private?'开（隐私模式下不预加载）':'关'),
  res?.report||'原生播放器未返回诊断日志'
 ].join('\n');
 try{await navigator.clipboard.writeText(report);notify('已复制竖屏诊断信息')}
 catch{window.prompt('复制竖屏诊断信息',report)}
});
vDiagBtn.className='primary';
const probeBtn=button('运行播放自检',()=>{$('#preferences').close();probe()});
const manageSearchBtn=button('管理搜索历史',()=>{
 if(prefs.private)return notify('请先退出隐私模式');
 $('#preferences').close();savedDialog(false);
});
$('#preferences').addEventListener('close',sync);
$('#privacy').addEventListener('click',sync);
$('#picker').addEventListener('close',sync);

// --- Mobile Settings Hub + 6 Subpages ---
window.mobilePrefUI=(()=>{
 const dlg=$('#preferences');
 const topRow=dlg.querySelector(':scope>.row:first-child');
 const backBtn=button('‹ 设置',()=>openPage('home'));
 backBtn.id='prefBackBtn';backBtn.hidden=true;
 const titleEl=$('#prefTitle');
 const verBadge=node('span','prefVerBadge',($('#hostInfo')?.textContent||'').replace(/^PGo\s+/,'').split(' · ')[0]||'');
 topRow.prepend(backBtn);
 titleEl.after(verBadge);

 const prefSvgs={
  eye:'<svg viewBox="0 0 24 24"><path d="M2.5 12S6.5 5.5 12 5.5 21.5 12 21.5 12 17.5 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  appearance:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/></svg>',
  recommend:'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z"/></svg>',
  download:'<svg viewBox="0 0 24 24"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14"/></svg>',
  privacy:'<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  sync:'<svg viewBox="0 0 24 24"><path d="M4 9h14l-3.5-3.5M20 15H6l3.5 3.5"/></svg>',
  tools:'<svg viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>'
 };
 const home=node('div','prefHome','');home.id='prefHome';
 const quickCard=node('label','prefQuickCard','');
 const qIcon=node('span','prefIcon prefIconPurple','');qIcon.innerHTML=prefSvgs.eye;
 const qText=node('span','prefRowText','');
 qText.append(node('b','','隐私模式'),node('small','','隐藏封面标题并暂停历史记录'));
 const qToggle=document.createElement('input');qToggle.type='checkbox';qToggle.id='quickPrivateToggle';
 qToggle.onchange=()=>{const p=$('#privatePref');if(p&&p.checked!==qToggle.checked){p.checked=qToggle.checked;p.dispatchEvent(new Event('change'))}};
 quickCard.append(qIcon,qText,qToggle);
 home.append(quickCard);

 const subs={};
 const subTitles={
  sources:'站点来源',appearance:'外观与浏览',recommend:'推荐算法与屏蔽',download:'下载与缓存',
  privacy:'隐私与安全锁',sync:'备份与云同步',tools:'诊断与工具'
 };
 const summaries={};
 function makeGroup(heading,rows){
  home.append(node('div','prefGroupTitle',heading));
  const card=node('div','prefGroupCard','');
  for(const [id,color,label,desc] of rows){
   const b=button('',()=>openPage(id));b.className='prefEntry';
   const ic=node('span','prefIcon '+color,'');ic.innerHTML=prefSvgs[id==='sources'?'tools':id]||'';
   const txt=node('span','prefRowText','');
   const sub=node('small','',desc);summaries[id]=sub;
   txt.append(node('b','',label),sub);
   b.append(ic,txt,node('i','prefChev','›'));
   card.append(b);
  }
  home.append(card);
 }
 makeGroup('通用与体验',[
  ['sources','prefIconBlue','站点来源','切换来源 · 启停与连接检测'],
  ['appearance','prefIconAmber','外观与浏览','主题 · 列数 · 无限滚动 · 动态预览'],
  ['recommend','prefIconPink','推荐算法与屏蔽','推荐偏好 · 权重 · 兴趣画像 · 屏蔽词'],
  ['download','prefIconMint','下载与缓存','清晰度 · 并发数 · 目录 · 封面缓存']
 ]);
 makeGroup('安全、数据与诊断',[
  ['privacy','prefIconPurple','隐私与安全锁','隐私模式 · 历史记录 · 应用密码锁'],
  ['sync','prefIconBlue','备份与云同步','加密 JSON 备份 · GitHub 私有云同步'],
  ['tools','prefIconAmber','诊断与工具','复制列表/竖屏诊断 · 播放自检 · 版本']
 ]);

 for(const id of Object.keys(subTitles)){
  const p=node('section','prefSubPage','');p.dataset.sub=id;p.hidden=true;
  subs[id]=p;
 }
 // Distribute existing controls into the 6 subpages (preserving every original ID & listener)
 const move=(target,...nodes)=>{for(const n of nodes)if(n)target.append(n)};
 const labelOf=sel=>$(sel)?.closest('label');
 const nextSmall=el=>el?.nextElementSibling?.tagName==='SMALL'?el.nextElementSibling:null;

 subs.sources.append(sourceSettings);
 // 1. Appearance & Browse
 const themesEl=$('#themes');
 const bgPlayLabel=labelOf('#bgPlayPref'),bgPlayHint=nextSmall(bgPlayLabel);
 const autoPipLabel=labelOf('#autoPipPref'),autoPipHint=nextSmall(autoPipLabel);
 move(subs.appearance,node('div','prefGroupTitle','主题风格'),themesEl,
  node('div','prefGroupTitle','列表与浏览体验'),
  labelOf('#compactPref'),labelOf('#colsPref'),labelOf('#infinitePref'),labelOf('#previewModePref'),labelOf('#motionPref'),
  node('div','prefGroupTitle','后台播放与画中画'),
  bgPlayLabel,bgPlayHint,
  labelOf('#bgMaskPref'),labelOf('#bgNoisyPausePref'),labelOf('#bgAudioFocusPref'),
  autoPipLabel,autoPipHint,
  $('#bgBatteryRow'),
  node('div','prefGroupTitle','竖屏手势快进'),
  labelOf('#vTapSeekPref'),labelOf('#vDblSeekPref'),
  $('#resetLook')?.closest('.row')||$('#resetLook')
 );

 // 2. Recommendation & Blocklist (4-Card Modern Redesign)
 const prefModeEl=$('#prefMode'),prefModeLabel=labelOf('#prefMode');
 const customOpts=$('#customOptions');
 const modeHint=nextSmall(customOpts);
 const recV2=$('#recV2Prefs');

 // Card 1: Content Orientation Preference (3x2 Pill Grid + Toggles)
 const cardPref=node('div','prefSectionCard recCard','');
 const modeGrid=node('div','recModeGrid','');
 const modeBtns=[
  ['custom','自定义筛选'],['straight','异性恋'],['all','全部'],
  ['gay','男同'],['lesbian','女同'],['transgender','跨性别']
 ].map(([val,lbl])=>{
  const b=button(lbl,()=>{
   if(!prefModeEl)return;
   prefModeEl.value=val;
   prefModeEl.dispatchEvent(new Event('change'));
   syncRecUI();
  });
  b.dataset.mode=val;b.className='recModePill';
  modeGrid.append(b);return b;
 });
 if(prefModeLabel)prefModeLabel.hidden=true;
 cardPref.append(modeGrid,prefModeLabel,customOpts,modeHint);

 // Card 2: Recommendation Weights (4-Segment Presets + Badge Sliders)
 const cardWeights=node('div','prefSectionCard recCard','');
 const wPresets=$('#weightPresets'),wSliders=$('#weightSliders');
 if(wPresets){
  wPresets.classList.add('recSeg4');
  wPresets.addEventListener('click',()=>setTimeout(syncRecUI,0));
  wSliders?.addEventListener('change',()=>setTimeout(syncRecUI,0));
 }
 const recNotice=node('small','recCardHint','在 EP 和 XV，「为你推荐」会用相关标签、自选词或公开主页名向当前站点搜索视频。标题中的词只在本机匹配。');
 cardWeights.append(wPresets,wSliders,recNotice);

 // Card 3: Interest Profile (Header + Clear Likes + Chips + Embedded Input Pill)
 const cardProfile=node('div','prefSectionCard recCard','');
 const profHead=node('div','recCardHead','');
 profHead.append(node('span','recCardHint','点击标签上的 × 可即时移除跑偏兴趣'));
 const clearLikes=$('#clearLikesBtn');
 if(clearLikes){clearLikes.classList.add('recTextDanger');profHead.append(clearLikes)}
 const customAddRow=node('div','recInputPill','');
 const customInp=$('#customTagInput'),customAdd=$('#customTagAdd');
 if(customAdd){customAdd.textContent='＋ 添加';customAdd.classList.add('primary')}
 move(customAddRow,customInp,customAdd);
 cardProfile.append(profHead,$('#profileTags'),customAddRow);

 // Card 4: Blocklist Manager (3-Segment Kind + Embedded Input Pill + Chips)
 const cardBlock=node('div','prefSectionCard recCard','');
 const blockKindEl=$('#blockKind');
 if(blockKindEl)blockKindEl.hidden=true;
 const blockSeg=node('div','recSeg3','');
 const blockMeta=[['authors','作者','输入要屏蔽的作者名…'],['tags','标签','输入要屏蔽的标签…'],['keywords','关键词','输入要屏蔽的标题关键词…']];
 const blockSegBtns=blockMeta.map(([k,lbl,ph])=>{
  const b=button(lbl,()=>{
   if(blockKindEl){blockKindEl.value=k;blockKindEl.dispatchEvent(new Event('change'))}
   if($('#blockInput'))$('#blockInput').placeholder=ph;
   syncRecUI();
  });
  b.dataset.kind=k;blockSeg.append(b);return b;
 });
 const blockInputRow=node('div','recInputPill','');
 const blockAddBtn=$('#blockAdd');
 if(blockAddBtn){blockAddBtn.textContent='屏蔽';blockAddBtn.classList.add('recDangerPill')}
 move(blockInputRow,$('#blockInput'),blockAddBtn);
 cardBlock.append(blockKindEl,blockSeg,blockInputRow,$('#blockChips'));

 if(recV2){
  recV2.replaceChildren(
   node('div','prefGroupTitle','推荐权重（下批推荐生效）'),cardWeights,
   node('div','prefGroupTitle','我的兴趣画像'),cardProfile,
   node('div','prefGroupTitle','屏蔽作者、标签与关键词'),cardBlock
  );
 }
 move(subs.recommend,node('div','prefGroupTitle','内容偏好（首页与为你推荐）'),cardPref,recV2);

 function syncRecUI(){
  const curMode=prefModeEl?.value||'custom';
  modeBtns.forEach(b=>b.classList.toggle('on',b.dataset.mode===curMode));
  const curKind=blockKindEl?.value||'authors';
  const blocks=window.pgoRecs?.getBlocks?.()||{authors:[],tags:[],keywords:[]};
  blockSegBtns.forEach((b,i)=>{
   const k=blockMeta[i][0],cnt=(blocks[k]?.length||0)+(k==='authors'?blocks.profiles?.length||0:0);
   b.textContent=blockMeta[i][1]+(cnt?' ('+cnt+')':'');
   b.classList.toggle('on',k===curKind);
  });
  if(wPresets&&typeof weightPresets==='object'){
   const rw=prefs.recWeights||{};
   [...wPresets.children].forEach(b=>{
    const p=weightPresets[b.dataset?.preset];
    const match=p&&Object.keys(p).every(k=>Number(rw[k])===Number(p[k]));
    b.classList.toggle('on',!!match);
   });
  }
 }
 $('#blockAdd')?.addEventListener('click',()=>setTimeout(syncRecUI,0));
 $('#blockChips')?.addEventListener('click',()=>setTimeout(syncRecUI,0));

 // 3. Download & Cache
 const diskLabel=labelOf('#diskCovers'),diskHint=nextSmall(diskLabel);
 const warmLabel=labelOf('#warmNext'),warmHint=nextSmall(warmLabel);
 if(warmLabel?.firstChild?.nodeType===3)warmLabel.firstChild.textContent='预加载下一部';
 if(warmHint)warmHint.textContent='队列和竖屏播放可提前缓冲下一部，竖屏最多预解析同站后 3 条。可能使用移动数据，隐私模式下暂停。';
 move(subs.download,$('#downloadPrefs'),node('div','prefGroupTitle','缓存与预加载'),
  diskLabel,diskHint,$('#clearCovers'),$('#clearWorkCache'),$('#workCacheHint'),warmLabel,warmHint
 );

 // 4. Privacy & Security Lock
 const privLabel=labelOf('#privatePref'),privHint=nextSmall(privLabel);
 const histLabel=labelOf('#historyPref');
 const searchLabel=labelOf('#searchPref'),searchHint=nextSmall(searchLabel);
 const lockCard=node('div','prefSectionCard','');
 move(lockCard,node('h3','','应用安全锁'),$('#lockToggleBtn')?.closest('.row'),$('#bioPrefRow'),$('#lockAutoRow'),$('#lockStatusHint'));
 move(subs.privacy,node('div','prefGroupTitle','隐私与记录'),privLabel,privHint,histLabel,$('#historyHint'),searchLabel,searchHint,manageSearchBtn,lockCard);

 // 5. Backup & LAN Sync
 const backupCard=node('div','prefSectionCard','');
 const backupRow=$('#backupExport')?.closest('.row');
 const backupHint=nextSmall(backupRow);
 move(backupCard,node('h3','','数据备份与恢复'),backupRow,backupHint);
 const syncCard=node('div','prefSectionCard','');
 move(syncCard,node('h3','','局域网双端同步'),$('#lanSyncBox'));
 move(subs.sync,node('div','prefSectionCard',''),backupCard,$('#lanSyncBox'));
 if($('#lanSyncBox'))$('#lanSyncBox').hidden=true;
 const ghCard=subs.sync.children[0];
 move(ghCard,$('#ghSyncBox'));

 // 6. Diagnostics & Tools
 const diagCard=node('div','prefSectionCard','');
 const listDiagBtn=button('复制列表与网络诊断信息',()=>$('#diagnose')?.click());
 diagCard.append(node('h3','','竖屏与网络排障'),node('small','','导出竖屏预加载时间线、列表网络状态诊断，或运行本地播放自检。'),vDiagBtn,listDiagBtn,probeBtn);
 const envCard=node('div','prefSectionCard','');
 const hostEl=$('#hostInfo');if(hostEl)hostEl.hidden=true;
 move(envCard,node('h3','','环境与版本'),hostEl,$('#appUpdateBox'),$('#prefState'));
 move(subs.tools,diagCard,envCard);

 // Remove leftover empty headings/containers in #preferences
 for(const el of [...dlg.children]){
  if(el===topRow)continue;
  el.remove();
 }
 dlg.append(home,...Object.values(subs));

 let curPage='home';
 function refreshSummaries(){
  summaries.sources.textContent=sites.get().displayName+' · 已启用 '+prefs.enabledSites.length+' 个来源';
  qToggle.checked=!!prefs.private;
  const cols=prefs.cols?prefs.cols+' 列':'自动列数';
  summaries.appearance.textContent=cols+' · '+(prefs.infinite!==false?'无限滚动开':'分页模式')+' · 动效'+(prefs.motion!==false?'开':'关');
  const blockedCount=Object.values(window.pgoRecs?.getBlocks?.()||{}).reduce((sum,items)=>sum+items.length,0);
  summaries.recommend.textContent='偏好: '+($('#prefMode')?.selectedOptions?.[0]?.textContent||'自定义')+(blockedCount?' · 已屏蔽 '+blockedCount+' 项':'');
  syncRecUI();
  const qLbl=prefs.quality==='best'?'最佳可用':prefs.quality+'p';
  summaries.download.textContent='清晰度 '+qLbl+' · '+($('#dlConcurrency')?.value||'1')+' 并发 · 封面缓存'+(prefs.diskCovers?'开':'关');
  summaries.privacy.textContent='隐私模式'+(prefs.private?'开':'关')+' · 历史记录'+(recording?'开':'关');
 }
 function openPage(id){
  curPage=id;
  if(id==='sources')renderSources();
  const isHome=id==='home';
  home.hidden=!isHome;
  backBtn.hidden=isHome;
  verBadge.hidden=!isHome;
  titleEl.textContent=isHome?'设置':(subTitles[id]||'设置');
  for(const [k,el] of Object.entries(subs))el.hidden=k!==id;
  if(isHome)refreshSummaries();
  dlg.scrollTop=0;
 }
 new MutationObserver(()=>{if(dlg.open&&curPage==='home')refreshSummaries()}).observe(dlg,{attributes:true,attributeFilter:['open']});
 dlg.addEventListener('close',()=>{curPage='home';openPage('home')});
 return {openPage,back:()=>{if(curPage!=='home'){openPage('home');return true}return false}};
})();
const authorRow=block('creatorRow',$('#facets'));
const detailsToggle=button('⌄',()=>{
 const show=!body.classList.contains('moreInfo');
 body.classList.toggle('moreInfo',show);
 detailsToggle.textContent=show?'⌃':'⌄';
 detailsToggle.setAttribute('aria-expanded',String(show));
});
detailsToggle.id='showDetails';detailsToggle.setAttribute('aria-label','视频信息和标签');
$('#title').before(detailsToggle);
const copy=button('复制链接',async()=>{
 try{await navigator.clipboard.writeText(currentItem.page);notify('已复制链接')}
 catch{window.prompt('复制视频链接',currentItem.page)}
});
copy.id='copyLink';
$('#downloadVideo').textContent='↓ 下载';
const pauseDownload=button('暂停',()=>dlRequest('pause'));
pauseDownload.id='dlPause';pauseDownload.hidden=true;
$('#dlCancel').before(pauseDownload);
$('#dlFolder').textContent='目录';
$('#dlFolder').onclick=()=>{downloadDialog.close();$('#settings').click();window.mobilePrefUI?.openPage?.('download')};
$('#dlHelp').textContent='支持后台下载，能否续传取决于来源。EP 和 XV 仅支持音视频一体的 MP4，画质未知时请选择“最佳可用”。EP API 禁止下载，XV 自动下载需书面许可。';
$('#downloads #dlBox').previousElementSibling.textContent=downloadRights+'隐私模式不会隐藏磁盘文件。';
$('#downloadPrefs small:last-child').textContent='新目录仅用于新任务。应用内文件会随卸载删除，选定目录中的文件会保留。';
$('#dlInstall').hidden=$('#dlTools').hidden=true;
$('#dlQuality').setAttribute('aria-label','下载清晰度上限');
$('#dlUrl').setAttribute('autocomplete','off');
$('#dlUrl').setAttribute('autocapitalize','off');
$('#dlUrl').setAttribute('spellcheck','false');
$('#dlUrl').placeholder='粘贴 PH、EP 或 XV 视频链接';

// --- Mobile Downloads Redesign: 2 Tabs (Active / Completed) + Slide-out New Task Sheet ---
window.mobileDlUI=(()=>{
 const dlg=$('#downloads');
 const headRow=dlg.querySelector(':scope>.row:first-child');
 const enginePill=button('● 引擎就绪',()=>{engineDrawer.hidden=!engineDrawer.hidden});
 enginePill.className='dlEnginePill';
 const newBtn=button('＋ 新建',()=>toggleNewSheet(newSheet.hidden));
 newBtn.className='dlNewBtn';
 $('#dlClose').textContent='×';$('#dlClose').className='dlCloseIcon';
 headRow.replaceChildren($('#dlTitle'),enginePill,newBtn,$('#dlClose'));

 const engineDrawer=node('div','dlEngineDrawer','');engineDrawer.hidden=true;
 const engineActions=$('#dlRefresh').closest('.row');
 engineDrawer.append($('#dlEngine'),engineActions,$('#dlHelp'));

 const seg=node('div','dlSegTabs','');
 const tabActiveBtn=button('下载中',()=>switchTab('active'));
 const tabDoneBtn=button('已完成',()=>switchTab('done'));
 seg.append(tabActiveBtn,tabDoneBtn);

 const tabActive=node('section','dlTabPane','');
 const dlBox=$('#dlBox');
 const boxActions=node('div','dlBoxActions','');
 boxActions.append($('#dlPause'),$('#dlCancel'));
 dlBox.append(boxActions);
 const waitHead=$('#waitingTitle').closest('.row');
 tabActive.append(dlBox,waitHead,$('#waitingList'),$('#failedList'));

 const tabDone=node('section','dlTabPane','');tabDone.hidden=true;
 const doneHead=$('#dlFileSearch').closest('.row');
 doneHead.querySelector('h3')?.remove();
 const playAllBtn=button('▶ 连播',()=>{
  const first=lastDoneFiles[0];
  if(!first)return notify('暂无已下载的离线视频');
  dlRequest('play',first);
 });
 playAllBtn.className='dlPlayAllBtn';playAllBtn.hidden=true;
 doneHead.append(playAllBtn);
 tabDone.append(doneHead,$('#dlFiles'),$('#dlPath'));

 const newSheet=node('section','dlNewSheet','');newSheet.hidden=true;
 const nsHead=node('div','dlNewHead','');
 const nsClose=button('收起',()=>toggleNewSheet(false));
 nsHead.append(node('b','','新建下载任务'),nsClose);
 const probeRow=$('#dlProbe').closest('.row');
 const legalNote=dlg.querySelector(':scope>small');
 newSheet.append(nsHead,$('#dlUrl'),probeRow,legalNote||node('small','','仅下载已获授权内容，文件保存在本机。'));

 for(const el of [...dlg.children]){
  if(el===headRow)continue;
  el.remove();
 }
 dlg.append(engineDrawer,seg,newSheet,tabActive,tabDone);

 let curTab='active',lastDoneFiles=[];
 function switchTab(t){
  curTab=t;
  tabActiveBtn.classList.toggle('on',t==='active');
  tabDoneBtn.classList.toggle('on',t==='done');
  tabActive.hidden=t!=='active';
  tabDone.hidden=t!=='done';
 }
 function toggleNewSheet(show){
  newSheet.hidden=!show;
  newBtn.classList.toggle('on',show);
 }
 switchTab('active');
 return {
  openTask(show){switchTab('active');toggleNewSheet(show)},
  sync(data){
   lastDoneFiles=Array.isArray(data.files)?data.files:[];
   playAllBtn.hidden=!lastDoneFiles.length;
   const activeCount=(Array.isArray(data.actives)?data.actives.length:(data.active?1:0))+(data.pending?.length||0)+(data.failed?.length||0);
   const doneCount=lastDoneFiles.length;
   tabActiveBtn.textContent=activeCount?'下载中 ('+activeCount+')':'下载中';
   tabDoneBtn.textContent=doneCount?'已完成 ('+doneCount+')':'已完成';
   const ready=data.engine&&data.ytDlp!==false;
   enginePill.textContent=ready?'● 引擎就绪':'● 需检查引擎';
   enginePill.classList.toggle('warn',!ready);
   if(!ready)engineDrawer.hidden=false;
  },
  added(){toggleNewSheet(false);switchTab('active')},
  back(){if(!newSheet.hidden){toggleNewSheet(false);return true}return false}
 };
})();
// --- Redesigned Mobile Player Page: Top Nav + Single-Row 5-Column Pure SVG Icon Bar ---
(()=>{
 const topNav=node('div','playerTopNav','');topNav.id='playerTopNav';
 $('#minimize').textContent='‹ 收起';
 $('#nextVideo').textContent='⏭';$('#nextVideo').setAttribute('aria-label','下一部');
 $('#back').textContent='×';$('#back').setAttribute('aria-label','关闭播放器');
 topNav.append($('#minimize'),$('#status'),$('#nextVideo'),$('#back'));
 $('#stage').before(topNav);

 const svgs={
  like:'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z"/></svg>',
  liked:'<svg viewBox="0 0 24 24"><path d="M12 20.5 4.3 13a5.2 5.2 0 0 1 7.4-7.3L12 6l.3-.3a5.2 5.2 0 0 1 7.4 7.3Z" fill="currentColor"/></svg>',
  star:'<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z"/></svg>',
  starred:'<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z" fill="currentColor"/></svg>',
  vert:'<svg viewBox="0 0 24 24"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 9.2 15 12l-4.5 2.8Z" fill="currentColor" stroke="none"/></svg>',
  down:'<svg viewBox="0 0 24 24"><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14"/></svg>',
  more:'<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>',
  queue:'<svg viewBox="0 0 24 24"><path d="M4 6h14M4 11h10M4 16h8M17 14v6m-3-3h6"/></svg>',
  queued:'<svg viewBox="0 0 24 24"><path d="M4 6h14M4 11h10M4 16h7M14.5 16.5l2 2 4-4"/></svg>',
  prev:'<svg viewBox="0 0 24 24"><path d="M6 6v12M18 6l-8 6 8 6Z"/></svg>',
  next:'<svg viewBox="0 0 24 24"><path d="M18 6v12M6 6l8 6-8 6Z"/></svg>',
  link:'<svg viewBox="0 0 24 24"><path d="M9.5 14.5 14.5 9.5M10.5 6.5l1.8-1.8a4.5 4.5 0 0 1 6.4 6.4l-1.8 1.8M13.5 17.5l-1.8 1.8a4.5 4.5 0 0 1-6.4-6.4l1.8-1.8"/></svg>',
  ext:'<svg viewBox="0 0 24 24"><path d="M14 5h5v5M19 5l-9 9M17 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/></svg>'
 };

 const toVertBtn=button('',()=>{
  if(!currentItem)return;
  window.pgoVertical?.openItem?.(currentItem);
 });
 toVertBtn.id='toVerticalBtn';toVertBtn.setAttribute('aria-label','竖屏播放');

 const moreDlg=node('dialog','sheetDialog','');moreDlg.id='playerMoreDlg';
 const moreBox=node('div','actionSheet','');moreDlg.append(moreBox);
 moreDlg.onclick=e=>{if(e.target===moreDlg)moreDlg.close()};
 body.append(moreDlg);

 const moreBtn=button('',()=>{
  moreBox.replaceChildren();
  moreBox.append(node('div','actionSheetHandle',''),node('div','actionSheetTitle','更多操作'));
  const gridEl=node('div','actionSheetGrid','');
  const addTile=(svg,lbl,fn,accent=false)=>{
   const b=button('',()=>{moreDlg.close();fn()});
   b.className='actionTile'+(accent?' accent':'');
   const ic=node('span','actionTileIcon','');ic.innerHTML=svg;
   b.append(ic,node('span','actionTileLabel',lbl));
   gridEl.append(b);
  };
  const inQ=currentItem&&indexOfItem(currentItem)>=0;
  addTile(inQ?svgs.queued:svgs.queue,inQ?'移出队列':'加入队列',()=>$('#save').click(),inQ);
  if(!$('#previousVideo').hidden)addTile(svgs.prev,'上一部',()=>$('#previousVideo').click());
  if(!$('#nextVideo').hidden)addTile(svgs.next,'下一部',()=>$('#nextVideo').click());
  if(currentItem)addTile(svgs.link,'复制链接',()=>copy.click());
  if($('#original')?.href&&!$('#original').hidden)addTile(svgs.ext,'打开原页',()=>window.open($('#original').href,'_blank','noopener'));
  const cancelBtn=button('取消',()=>moreDlg.close());cancelBtn.className='actionSheetCancel';
  moreBox.append(gridEl,cancelBtn);
  moreDlg.showModal();
 });
 moreBtn.id='playerMoreBtn';moreBtn.setAttribute('aria-label','更多操作');

 $('#save').hidden=true;copy.hidden=true;
 $('#playerbar').replaceChildren($('#likeNow'),$('#starNow'),toVertBtn,$('#downloadVideo'),moreBtn,$('#save'),copy,$('#previousVideo'),$('#original'),$('#cinema'),$('#playerReport'));
 $('#details').after($('#playerbar'));
 function setIconBtn(el,key,label){
  if(!el)return;
  el.setAttribute('aria-label',label);
  if(el.dataset.svgKey===key&&el.querySelector('svg'))return;
  el.dataset.svgKey=key;
  el.innerHTML=svgs[key]||'';
 }
 function syncPlayerIcons(){
  const liked=!!(currentItem&&window.pgoRecs?.isLiked?.(currentItem.page));
  const sameSite=!!currentItem&&sites.belongs(currentItem);
  const cap=currentItem&&sites.get(currentItem.site||'ph').capabilities;
  const enabled=!!currentItem&&sites.allowed(currentItem.site||'ph');
  const hideLike=!!prefs.private||!enabled||!sameSite||!!cap?.localDemo;
  const hideVertical=!enabled||(!sameSite&&!cap.localRanking)||!cap.verticalFeed;
  const hideDownload=!enabled||!canDownloadItem(currentItem);
  if(toVertBtn.hidden!==hideVertical)toVertBtn.hidden=hideVertical;
  if($('#downloadVideo').hidden!==hideDownload)$('#downloadVideo').hidden=hideDownload;
  if($('#likeNow').hidden!==hideLike)$('#likeNow').hidden=hideLike;
  $('#likeNow').classList.toggle('liked',liked);
  setIconBtn($('#likeNow'),liked?'liked':'like',liked?'已喜欢':'喜欢');
  const starred=!!(currentItem&&folders.some(f=>contains(f,currentItem)));
  $('#starNow').classList.toggle('on',starred);
  setIconBtn($('#starNow'),starred?'starred':'star',starred?'已收藏':'收藏');
  setIconBtn(toVertBtn,'vert','竖屏播放');
  setIconBtn($('#downloadVideo'),'down','下载视频');
  setIconBtn(moreBtn,'more','更多操作');
 }
 $('#likeNow').addEventListener('click',()=>setTimeout(syncPlayerIcons,20));
 $('#starNow').addEventListener('click',()=>setTimeout(syncPlayerIcons,20));
 $('#picker').addEventListener('close',syncPlayerIcons);
 const origSync=sync;
 sync=()=>{origSync();syncPlayerIcons()};
 if(typeof refreshSaved==='function'){const origRS=refreshSaved;refreshSaved=item=>{origRS(item);syncPlayerIcons()}}
 syncPlayerIcons();
})();
$('#expand').textContent='展开';handle.onpointerdown=handle.onpointermove=handle.ondblclick=null;
handle.onclick=click('expand');
stage.addEventListener('click',()=>{if(mini)setMini(false)});
handle.setAttribute('role','button');handle.tabIndex=0;handle.title='展开播放';
handle.onkeydown=e=>{if(e.key==='Enter')setMini(false)};
const playIconSvg='<svg viewBox="0 0 24 24"><path d="M7 4.5L19.5 12L7 19.5Z" fill="currentColor" stroke="none"/></svg>';
const pauseIconSvg='<svg viewBox="0 0 24 24"><path d="M6.5 4.5H10.5V19.5H6.5ZM13.5 4.5H17.5V19.5H13.5Z" fill="currentColor" stroke="none"/></svg>';
const miniToggle=button('',click('toggle'));miniToggle.className='miniIconBtn';$('#miniNext').before(miniToggle);
function configurePlayer(){
 body.classList.remove('moreInfo');detailsToggle.textContent='⌄';detailsToggle.setAttribute('aria-expanded','false');
 const v=stage.querySelector('video');
 viewer.toggleAttribute('data-web-player',['eporner','xv'].includes(currentItem?.site));
 miniToggle.hidden=!v;copy.hidden=!currentItem;
 if(!v)return;
 const update=()=>{miniToggle.innerHTML=v.paused?playIconSvg:pauseIconSvg;miniToggle.setAttribute('aria-label',v.paused?'播放':'暂停')};
 v.onplay=v.onpause=update;update();
 let hold,rate,last=0,start;
 function reset(){
  clearTimeout(hold);
  if(rate!=null){v.playbackRate=rate;rate=null;$('#toast').hidden=true}
  start=null;
 }
 v.oncontextmenu=e=>e.preventDefault();
 v.onpointerdown=e=>{
  reset();if(mini||!e.isPrimary||e.offsetY>v.clientHeight-46)return;
  start=[e.clientX,e.clientY];v.setPointerCapture(e.pointerId);
  hold=setTimeout(()=>{rate=v.playbackRate;v.playbackRate=2;notify('2× 快进中')},450);
 };
 v.onpointermove=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>12)reset()};
 v.onpointerup=()=>{
  if(start&&rate==null){
   const now=Date.now();
   if(now-last<320){$('#toggle').click();last=0}else last=now;
  }else last=0;
  reset();
 };
 v.onpointercancel=v.onlostpointercapture=reset;
}
new MutationObserver(configurePlayer).observe(stage,{childList:true});
new MutationObserver(sync).observe(viewer,{attributes:true,attributeFilter:['class','hidden']});
const pull=node('div','','');pull.id='pullIndicator';
$('#mobileTop').after(pull);
let pullStart=null,pullDist=0,pullReady=false,pullResetTimer=0;
function clearPull(){
 pullStart=null;pullDist=0;pullReady=false;
 pull.style.height='0px';pull.classList.remove('ready','active');pull.textContent='';
}
main.addEventListener('touchstart',e=>{
 if(e.touches.length!==1||scrollY>2||$('#feed').hidden||(playing&&!mini)||document.querySelector('dialog[open]'))return;
 clearTimeout(pullResetTimer);
 pullStart=e.touches[0].clientY;pullDist=0;pullReady=false;
},{passive:true});
main.addEventListener('touchmove',e=>{
 if(pullStart===null||e.touches.length!==1)return;
 if(scrollY>2){clearPull();return}
 const dy=e.touches[0].clientY-pullStart;
 if(dy<=6){if(pullDist>0)clearPull();return}
 pullDist=Math.min(84,dy*0.45);
 const wasReady=pullReady;
 pullReady=pullDist>=50;
 if(pullReady&&!wasReady)navigator.vibrate?.(12);
 pull.style.height=Math.round(pullDist)+'px';
 pull.classList.add('active');
 pull.classList.toggle('ready',pullReady);
 pull.textContent=pullReady?'↑ 松手换一批':'↓ 下拉刷新';
},{passive:true});
main.addEventListener('touchend',()=>{
 if(pullStart===null)return;
 const trigger=pullReady;pullStart=null;
 if(trigger){
  pull.style.height='42px';pull.textContent='↻ 正在刷新…';
  $('#retry').click();
  pullResetTimer=setTimeout(clearPull,900);
 }else clearPull();
},{passive:true});
main.addEventListener('touchcancel',clearPull,{passive:true});

// --- Anti-mistouch overflow drawer & single-row tabs for author profile page ---
(()=>{
 const moreBtn=button('',()=>openProfileMenu());
 moreBtn.id='profileMoreBtn';moreBtn.hidden=true;moreBtn.setAttribute('aria-label','更多作者操作');
 moreBtn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.7" fill="currentColor" stroke="none"/></svg>';
 vEntry.after(moreBtn);
 const pUp=$('#profileUploads'),pVid=$('#profileVideos'),ft=$('#feedTools');
 if(pUp&&pVid&&ft){
  pUp.textContent='上传';pVid.textContent='全部';
  const pTabs=node('div','profileInlineTabs','');pTabs.id='profileInlineTabs';
  pTabs.append(pUp,pVid);
  ft.prepend(pTabs);
 }
 const dlg=node('dialog','sheetDialog','');dlg.id='profileOverflow';
 const box=node('div','sheetMenuBox','');dlg.append(box);
 dlg.onclick=e=>{if(e.target===dlg)dlg.close()};
 body.append(dlg);
 function openProfileMenu(){
  box.replaceChildren();
  const title=node('div','sheetMenuTitle',($('#personName').textContent||'作者主页')+' · 更多选项');
  box.append(title);
  const addItem=(lbl,fn,accent=false)=>{
   const b=button(lbl,()=>{dlg.close();fn()});
   if(accent)b.className='accent';
   box.append(b);
  };
  if(activeFilter?.profile&&!profileBusy)addItem('实时刷新（不使用缓存）',()=>loadProfile(activeFilter,1,false,true));
  const link=$('#profileLink');
  if(link&&!link.hidden&&link.href)addItem('在浏览器打开官网个人页 ↗',()=>window.open(link.href,'_blank','noopener'),true);
  for(const id of ['profileUploads','profileVideos','starProfile','profileStar','profileSearch','lookupProfile','matchedTab','relatedTab','lookupStar']){
   const el=$('#'+id);
   if(el?.parentElement?.id==='profileInlineTabs'&&!activeFilter?.profile)continue;
   if(el&&!el.disabled&&!el.hidden&&el.parentElement&&!el.parentElement.hidden)addItem(el.textContent,()=>el.click());
  }
  const diag=$('#diagnose');
  if(diag)addItem('复制诊断信息',()=>diag.click());
  addItem('取消',()=>{});
  dlg.showModal();
 }
})();

// --- Android Vertical Immersive Mode (0-Tab + Floating Portfolio Sheet) ---
window.pgoVertical=(()=>{
 let active=false,vList=[],vIndex=0,nativeRequest=null,authorReturn=null,authorFetching=false;
 let vOrder='weekly',vPersonal=false,vCustom=null,vQuery='',vFilter=null,vPage=1,vSource='home';
 let webRequest=null,webEnd=false,webSeen=new Set();
 // Feed ownership stays with the source, even when a native session falls back to the web.
 const isPortal=it=>it?.site==='eporner'||it?.site==='xv';
 let preloadKey='';
 function playable(it){
  if(!it?.page)return false;
  const id=it.site||'ph',site=sites.get(id);
  return sites.allowed(id)&&site.capabilities.verticalFeed&&!site.removed?.has(it.siteId)&&(sites.belongs(it)||isPortal(it));
 }
 let portfolioState=0; // 0=normal vertical, 1=portfolio expanded, 2=portfolio collapsed
 let portCreator=null,portRef=null,portTab='all',portCols=2,portPage=1,portHasMore=false,portBusy=false;
 let portAll=[],portRel=[];
 const creatorCache=new Map(),creatorInFlight=new Map();
 function cacheCreator(vk,creator){
  if(!vk)return;
  if(creatorCache.size>120){const first=creatorCache.keys().next().value;if(first)creatorCache.delete(first)}
  creatorCache.set(vk,creator||null);
 }
 function applyCreator(item,creator){
  if(!item||!creator||!window.pgoCredits)return;
  const packed=window.pgoCredits.pack(creator);
  item.raw={...(item.raw||{}),uploader:packed};
  const idx=vList.findIndex(x=>x.page===item.page);
  if(idx>=0)vList[idx].raw={...(vList[idx].raw||{}),uploader:packed};
  if(currentItem?.page===item.page)currentItem.raw={...(currentItem.raw||{}),uploader:packed};
 }
 function ensureCreator(item){
  if(!item?.page||isPortal(item))return Promise.resolve(null);
  const existing=owner(item.raw||{});
  const vk=sites.get(item.site||'ph').videoKey(item.page);
  if(existing){if(vk)cacheCreator(vk,existing);return Promise.resolve(existing)}
  if(!vk||!window.pgoCredits)return Promise.resolve(null);
  if(creatorCache.has(vk)){
   const cached=creatorCache.get(vk);
   if(cached)applyCreator(item,cached);
   return Promise.resolve(cached);
  }
  if(creatorInFlight.has(vk))return creatorInFlight.get(vk);
  const p=(async()=>{
   const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),8000);
   try{
    const res=await sites.get(item.site).getCreatorPage(vk,ctrl.signal);
    clearTimeout(tm);
    if(res?.html){
     const parsed=window.pgoCredits.parse(res.html,item.page)||null;
     cacheCreator(vk,parsed);
     if(parsed)applyCreator(item,parsed);
     if(active&&activeItem()?.page===item.page)paintMeta();
     return parsed;
    }
   }catch{}
   finally{clearTimeout(tm);creatorInFlight.delete(vk)}
   return null;
  })();
  creatorInFlight.set(vk,p);
  return p;
 }

 const topBar=node('div','vTopBar',''),info=node('div','vInfo','');
 const exitBtn=button('‹',()=>exit());
 exitBtn.className='vExitBtn';exitBtn.setAttribute('aria-label','退出竖屏');

 const portTop=node('div','vPortfolioTop','');portTop.hidden=true;
 const portAvatar=node('span','vPortAvatar','A');
 const portTitle=node('span','vPortTitle','作者作品集');
 const portExpand=node('span','vPortExpand','展开 ⌄');portExpand.hidden=true;
 const portFollow=button('+ 关注',e=>{e.stopPropagation();togglePortFollow()});portFollow.className='vPortFollow';
 const portMore=button('···',e=>{e.stopPropagation();openPortMenu()});portMore.className='vPortMore';
 portTop.append(portAvatar,portTitle,portExpand,portFollow,portMore);
 portTop.onclick=()=>{if(portfolioState===2)setPortfolioState(1)};
 topBar.append(exitBtn,portTop);

 const vAuthorName=node('button','vAuthorName',''),vTitle=node('div','vTitle',''),vTags=node('div','vTags',''),vHint=node('small','vHint','↑↓ 切视频 · ← 左滑作品集 · 双击喜欢');
 const webCredits=node('div','vWebCredits',''),webNope=button('不感兴趣',()=>action('nope'));
 webNope.hidden=true;webCredits.append(vAuthorName,webNope);
 info.append(webCredits,vTitle,vTags,vHint);

 // Official players own the entire frame. Controls and gestures stay outside it.
 const webHead=node('div','vWebHead',''),webCount=node('span','','');
 const webLink=node('a','','');webLink.target='_blank';webLink.rel='noopener noreferrer';
 const webRetry=button('重载',()=>{if(active&&isPortal(cur()))playCurrent()});
 webRetry.setAttribute('aria-label','重新加载播放器');
 webHead.append(webCount,webRetry,webLink);webHead.hidden=true;topBar.append(webHead);
 const webActions=node('div','vWebActions','');
 const webPrev=button('上一部',()=>swipe('prev')),webNext=button('下一部',()=>swipe('next'));
 const webStar=button('收藏',()=>action('star')),webLike=button('喜欢',()=>action('like'));
 const webQueue=button('队列',()=>{
  const it=activeItem();
  if(active&&isPortal(it)){toggleQueue(it);paintMeta()}
 });
 const webDownload=button('下载',()=>action('download'));
 webDownload.className='vWebDownload';
 webActions.append(webPrev,webLike,webStar,webQueue,webDownload,webNext);
 webActions.hidden=true;info.append(webActions);

 // Floating Portfolio Bottom Sheet (overlaying bottom 62% while video keeps playing on top)
 const sheet=node('section','vPortfolioSheet','');sheet.id='vPortfolioSheet';sheet.hidden=true;
 const handleBar=node('div','vSheetHandle','');handleBar.onclick=()=>setPortfolioState(2);
 const sheetBar=node('div','vSheetBar','');
 const segWrap=node('div','vSheetSeg','');
 const segAll=button('全部作品',()=>switchPortTab('all'));
 const segRel=button('相关作品',()=>switchPortTab('related'));
 segWrap.append(segAll,segRel);
 const colBtn=button('2 列 ▾',()=>{
  portCols=portCols===2?3:2;
  colBtn.textContent=portCols+' 列 ▾';
  sheetGrid.dataset.cols=String(portCols);
 });
 colBtn.className='vSheetCol';
 sheetBar.append(segWrap,colBtn);
 const sheetStatus=node('div','vSheetStatus','');
 const sheetGrid=node('div','vSheetGrid','');sheetGrid.dataset.cols='2';
 const sheetMore=button('加载更多作品',()=>loadPortMore());sheetMore.className='vSheetMore';sheetMore.hidden=true;
 const sheetBody=node('div','vSheetBody','');
 sheetBody.append(sheetStatus,sheetGrid,sheetMore);
 sheet.append(handleBar,sheetBar,sheetBody);

 const portMenu=node('dialog','sheetDialog','');portMenu.id='vPortfolioMenu';
 const portMenuBox=node('div','sheetMenuBox','');portMenu.append(portMenuBox);
 portMenu.onclick=e=>{if(e.target===portMenu)portMenu.close()};
 body.append(portMenu);

 topBar.hidden=info.hidden=true;
 $('#viewer').append(topBar,info,sheet);

 const returnBar=button('→ 右滑或点击返回竖屏播放',()=>resumeFromAuthor());
 returnBar.id='verticalReturnBar';returnBar.hidden=true;
 $('#profile').before(returnBar);

 function syncTabs(){}
 function syncPortFollow(){
  if(!portRef||prefs.private){portFollow.hidden=true;return}
  portFollow.hidden=portfolioState!==1;
  const on=following.some(x=>personKey(x)===personKey(portRef));
  portFollow.textContent=on?'✓ 已关注':'+ 关注';
  portFollow.classList.toggle('on',on);
 }
 function togglePortFollow(){
  if(!portRef||prefs.private)return;
  toggleFollow(portRef);
  syncPortFollow();
  const on=following.some(x=>personKey(x)===personKey(portRef));
  notify(on?'已关注 '+portRef.value:'已取消关注');
 }
 function openPortMenu(){
  portMenuBox.replaceChildren();
  portMenuBox.append(node('div','sheetMenuTitle',(portCreator?.value||'作者')+' 作品集 · 更多'));
  const addItem=(lbl,fn,accent=false)=>{
   const b=button(lbl,()=>{portMenu.close();fn()});
   if(accent)b.className='accent';
   portMenuBox.append(b);
  };
  if(portRef?.url)addItem('在浏览器打开官网个人页 ↗',()=>window.open(portRef.url,'_blank','noopener'),true);
  if(portCreator)addItem('进入完整作者主页',()=>openFullAuthorPage());
  if(portCreator?.value)addItem('按关键词搜索相关视频',()=>{exit();input.value=portCreator.value;$('header form').requestSubmit()});
  addItem('返回正常竖屏播放',()=>setPortfolioState(0));
  addItem('取消',()=>{});
  portMenu.showModal();
 }
 function openFullAuthorPage(){
  const it=activeItem();if(!it||!portCreator)return;
  setPortfolioState(0);
  authorReturn={list:[...vList],index:vIndex,order:vOrder,personal:vPersonal,query:vQuery,filter:vFilter,page:vPage,pageUrl:it.page};
  active=false;
  body.classList.remove('verticalMode');
  topBar.hidden=info.hidden=true;
  if(window.pgoVideo?.suspend){viewer.hidden=true;window.pgoVideo.suspend();sync()}
  else stopPlayback();
  returnBar.hidden=false;
  if(portCreator.url&&profileRef(portCreator.url))openProfile(portCreator.url);
  else openProfile(portCreator.value,portCreator.label==='频道'?'channels':'model');
 }
 function setPortfolioState(st){
  portfolioState=st;
  body.classList.toggle('vPortfolioOpen',st===1);
  body.classList.toggle('vPortfolioCollapsed',st===2);
  exitBtn.hidden=st!==0;
  portTop.hidden=st===0;
  sheet.hidden=st!==1;
  portExpand.hidden=st!==2;
  portMore.hidden=st!==1;
  syncPortFollow();
  window.pgoVideo?.layout?.();
  setTimeout(()=>window.pgoVideo?.layout?.(),60);
 }
 function switchPortTab(tab){
  portTab=tab;
  segAll.classList.toggle('on',tab==='all');
  segRel.classList.toggle('on',tab==='related');
  if(tab==='related'&&!portRel.length)loadPortRelated();
  else renderPortGrid();
 }
 function renderPortGrid(){
  const items=portTab==='all'?portAll:portRel;
  const curPage=activeItem()?.page||'';
  segAll.textContent=portAll.length?'全部作品 ('+portAll.length+')':'全部作品';
  segAll.classList.toggle('on',portTab==='all');
  segRel.classList.toggle('on',portTab==='related');
  sheetMore.hidden=!(portTab==='all'&&portHasMore);
  sheetMore.disabled=portBusy;
  if(!items.length){
   sheetGrid.replaceChildren();
   sheetStatus.textContent=portBusy?'正在加载作品集…':(portTab==='all'?'暂未获取到公开作品':'暂无相关作品');
   sheetStatus.hidden=false;
   return;
  }
  sheetStatus.hidden=true;
  sheetGrid.replaceChildren(...items.map(item=>{
   const cardEl=node('button','vSheetCard','');
   const isNow=item.page===curPage;
   if(isNow)cardEl.classList.add('playing');
   const poster=node('div','vSheetPoster','');
   if(!prefs.private)mountCover(poster,item);
   if(isNow)poster.append(node('i','vNowBadge','播放中'));
   if(item.duration)poster.append(node('span','vDurBadge',item.duration));
   const ttl=node('div','vSheetTitle',prefs.private?'已隐藏标题':(item.title||'未命名视频'));
   const sub=node('div','vSheetSub',[item.views?item.views+'次播放':'',item.date||''].filter(Boolean).join(' · '));
   cardEl.append(poster,ttl,sub);
   cardEl.onclick=()=>playFromPortfolio(item);
   return cardEl;
  }));
 }
 function playFromPortfolio(item){
  if(activeItem()?.page===item.page){setPortfolioState(2);return}
  const idx=vList.findIndex(x=>x.page===item.page);
  if(idx>=0){vIndex=idx}
  else{vList.splice(vIndex+1,0,item);vIndex++}
  openInput(item.page,{...item.raw,site:item.site});
  paintMeta();
  renderPortGrid();
  preloadNext();
  window.pgoVideo?.layout?.();
 }
 async function loadPortMore(){
  if(!portRef||portBusy)return;
  portBusy=true;sheetMore.disabled=true;
  if(!portAll.length){sheetStatus.textContent='正在加载作品集…';sheetStatus.hidden=false}
  try{
   const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),12000);
   const res=await getProfilePage(portRef,portPage,ctrl.signal,[]);
   clearTimeout(tm);
   const seen=new Set(portAll.map(x=>x.page));
   const fresh=(res.items||[]).filter(x=>!seen.has(x.page));
   portAll.push(...fresh);
   portHasMore=(res.hasMore!==false)&&fresh.length>0;
   if(fresh.length)portPage++;
  }catch{
   if(!portAll.length)notify('加载作品集失败，可切换相关作品查看');
  }finally{
   portBusy=false;renderPortGrid();
  }
 }
 async function loadPortRelated(){
  if(!portCreator?.value||portBusy)return;
  portBusy=true;sheetStatus.textContent='正在加载相关作品…';sheetStatus.hidden=false;
  try{
   const ctrl=new AbortController(),tm=setTimeout(()=>ctrl.abort(),10000);
   const data=await readList({q:portCreator.value,page:1,sort:'mostviewed'},ctrl.signal,[]);
   clearTimeout(tm);
   portRel=normalize(data);
  }catch{portRel=[]}
  finally{portBusy=false;renderPortGrid()}
 }
 function cur(){return vList[vIndex]}
 function activeItem(){
  const it=cur();if(!it)return null;
  return currentItem&&assetKey(currentItem)===assetKey(it)?currentItem:it;
 }
 function setWebMode(enabled){
  body.classList.toggle('vWebMode',enabled);
  webHead.hidden=webActions.hidden=!enabled;
  if(!enabled)webNope.hidden=true;
  if(enabled)body.classList.remove('vImmersive');
 }
 function switchPlayer(uid,web){
  if(!active||!isPortal(cur())||assetKey(cur())!==uid)return;
  setWebMode(web);paintMeta();
 }
 function paintWeb(it){
  const site=sites.get(it.site);
  webCount.textContent=site.shortName+' · '+(vIndex+1)+' / '+vList.length;
  webLink.textContent=site.displayName+' 原页 ↗';webLink.href=site.route(it.page).page;
  const canShow=siteFollows.canShowPeople(it);
  vAuthorName.hidden=!canShow;
  vAuthorName.textContent=canShow?(siteFollows.byline(it)||'查看署名与关注')+'  ›':'';
  vAuthorName.onclick=()=>openAuthor();
  vTitle.textContent=prefs.private?'视频标题已隐藏':it.title||'链接视频';
  vTags.replaceChildren();
  vHint.textContent='在此上下滑动切换 · 未起播可轻点画面';
  webNope.hidden=webLike.hidden=!!prefs.private||!sites.belongs(it)||!window.pgoRecs;
  webDownload.hidden=!canDownloadItem(it);
  webQueue.setAttribute('aria-label',indexOfItem(it)>=0?'移出队列':'加入队列');
  for(const [b,on,yes,no] of [
   [webLike,window.pgoRecs?.isLiked?.(it.page),'已喜欢','喜欢'],
   [webStar,folders.some(f=>contains(f,it)),'已收藏','收藏'],
   [webQueue,indexOfItem(it)>=0,'移出','加队列']
  ]){
   b.setAttribute('aria-pressed',String(!!on));b.textContent=on?yes:no;
  }
  webPrev.disabled=vIndex===0;
  const last=vIndex===vList.length-1;
  webNext.disabled=last&&(webEnd||!!webRequest);
  webNext.textContent=!last?'下一部':webEnd?'已到底':webRequest?'加载中':'下一部';
 }
 function paintMeta(){
  const it=activeItem();if(!it)return;
  if(isPortal(it)){
   if(body.classList.contains('vWebMode')){paintWeb(it);return}
   if(!window.pgoVideo?.isNative?.())return;
   const label=sites.get(it.site).shortName;
   const byline=siteFollows.canShowPeople(it)?siteFollows.byline(it)||'查看署名与关注':'';
   window.pgoVideo.vmeta({
    author:byline?Array.from(byline)[0]:label,authorLine:byline?byline+'  ›':label,
    title:prefs.private?'视频标题已隐藏':it.title||'链接视频',tags:'',
    liked:!!window.pgoRecs?.isLiked?.(it.page),starred:folders.some(f=>contains(f,it)),
    private:!!prefs.private||!sites.belongs(it)
   });
   return;
  }
  vAuthorName.hidden=false;vHint.textContent='↑↓ 切视频 · ← 左滑作品集 · 双击喜欢';
  const raw=it.raw||{};
  const vk=sites.get(it.site||'ph').videoKey(it.page);
  let creator=owner(raw);
  if(!creator&&vk&&creatorCache.has(vk)){
   creator=creatorCache.get(vk);
   if(creator)applyCreator(it,creator);
  }
  const missing=vk&&creatorCache.has(vk)&&!creator;
  const cName=creator?.value||(missing?'未标注作者':'正在获取作者…');
  const authorLine=creator?('@'+cName+'  ›'):cName;
  const titleText=prefs.private?'视频标题已隐藏':(it.title||'');
  const tagList=names(raw,'tags[]').slice(0,3);
  vAuthorName.textContent=authorLine;
  vAuthorName.onclick=()=>openAuthor();
  vTitle.textContent=titleText;
  vTags.replaceChildren(...tagList.map(tg=>node('span','vTag','#'+tg)));
  const likedNow=!!window.pgoRecs?.isLiked?.(it.page);
  const starred=folders.some(f=>contains(f,it));
  window.pgoVideo?.vmeta?.({
   author:creator?Array.from(creator.value)[0]:'?',
   authorLine,title:titleText,tags:tagList.map(tg=>'#'+tg).join('  '),
   liked:likedNow,starred,private:!!prefs.private
  });
 }
 function onMetaUpdated(updated){
  if(!active||!updated?.page)return;
  if(isPortal(updated)){
   if(cur()&&assetKey(cur())===assetKey(updated)){vList[vIndex]=updated;paintMeta()}
   return;
  }
  const found=owner(updated.raw||{});
  if(found)cacheCreator(sites.get(updated.site||'ph').videoKey(updated.page),found);
  const it=cur();
  if(it&&it.page===updated.page){
   vList[vIndex]=updated;
   paintMeta();
  }
 }
 function toggleCurrentLike(forceOn){
  const it=activeItem();if(!it||!window.pgoRecs?.toggleLike)return;
  if(prefs.private||!sites.belongs(it))return;
  if(forceOn&&window.pgoRecs.isLiked(it.page)){paintMeta();return}
  const on=window.pgoRecs.toggleLike(it);
  navigator.vibrate?.(12);
  paintMeta();notify(on?'♥ 已喜欢':'已取消喜欢');
 }
 function markNotInterested(){
  const it=activeItem();if(!it||prefs.private||!sites.belongs(it)||!window.pgoRecs?.dislike)return;
  window.pgoRecs.dislike(it);
  notify('已标记不感兴趣');
  if(isPortal(it)&&listCache){
   if(vSource==='search'||vSource==='filter')renderFilteredList();
   else if(section==='followingFeed')for(const tile of [...grid.children]){
    if(assetKey(tile._pgoItem)===assetKey(it))tile.remove();
   }
  }
  vList.splice(vIndex,1);
  if(vIndex>=vList.length)vIndex=Math.max(0,vList.length-1);
  if(vList.length)playCurrent();else if(isPortal(it)||vSource==='static')exit();else fetchMore(true);
 }
 function action(act){
  const it=activeItem();if(!it)return;
  if(act==='author')openAuthor();
  else if(act==='like')toggleCurrentLike(false);
  else if(act==='star'){choose(it);const d=$('#picker');if(d)d.addEventListener('close',paintMeta,{once:true})}
  else if(act==='nope')markNotInterested();
  else if(act==='download'&&sites.get(it.site).capabilities.download)quickDownload(it);
 }
 function cancelWebPage(){
  webRequest?.abort();webRequest=null;
 }
 function verticalBatch(q,signal){
  return window.pgoRecs.batch({order:vOrder,n:vPage,personal:vPersonal,q,period:advFilter.time,
   topic:vCustom?.query||'',personTab:vCustom?.person||null,backgroundDetails:false,
   action:vPage===1?'open':'next',previous:vList.length?{all:vList}:null,signal,trace:[]});
 }
 // Only request another list page when the user advances past the last item.
 // No hidden players, speculative detail requests, or changes to the home cursor.
 async function advanceWeb(){
  if(webEnd||webRequest||!sites.belongs(cur())||!playable(cur())||vPersonal&&prefs.private)return;
  const ctrl=webRequest=new AbortController(),live=sites.capture();
  const id=cur().site;
  const ranked=!!(vPersonal||vCustom);
  const untrack=sites.track(ctrl),timer=setTimeout(()=>ctrl.abort(),['jable','missav'].includes(id)?95000:24000);
  const requestQ=vSource==='home'&&id!=='xv'&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:vQuery;
  const args={site:id,q:requestQ,sort:vOrder,...(advFilter.time?{period:advFilter.time}:{}),
   ...(vFilter?.kind?{kind:vFilter.kind,value:vFilter.value}:{})};
  paintMeta();
  try{
   // A ranked feed owns its source cursors. Never append a generic home page to it.
   for(let attempt=0;attempt<(vPersonal?1:3)&&!webEnd;attempt++){
    const data=ranked?await verticalBatch(requestQ,ctrl.signal):await readList({...args,page:vPage},ctrl.signal,[]);
    if(!active||!live()||webRequest!==ctrl||ctrl.signal.aborted||!sites.allowed(id)||body.classList.contains('locked')||vPersonal&&prefs.private)return;
    const rows=(ranked?data.all:normalizePage(data)).filter(i=>i.site===id&&playable(i)&&!webSeen.has(assetKey(i))
     &&(vSource!=='home'||!hiddenByPreference(i.raw))&&!hiddenByAdvancedFilter(i));
    if(data.usedLatest)args.sort=vOrder='newest';
    webEnd=data.hasMore===false||vPage>=999;vPage++;
    if(!rows.length)continue;
    for(const item of rows)webSeen.add(assetKey(item));
    vIndex=vList.length;vList.push(...rows);
    webRequest=null;playCurrent();return;
   }
   notify(webEnd?'已经是最后一部了':'暂时没有新视频，可再次尝试');
  }catch(e){
   if(active&&live()&&webRequest===ctrl)notify(vPersonal&&e.name==='Error'?e.message:'下一页加载失败，请重试');
  }finally{
   clearTimeout(timer);untrack();
   if(webRequest===ctrl){webRequest=null;if(active)paintMeta()}
  }
 }
 async function fetchMore(playFirst=false){
  if(nativeRequest||vSource==='static'||sites.get().id!=='ph'||vPersonal&&prefs.private)return;
  if(vCustom&&webEnd){if(playFirst)notify('已经是最后一部了');return}
  const ctrl=nativeRequest=new AbortController();
  const live=()=>active&&nativeRequest===ctrl&&!ctrl.signal.aborted;
  try{
   const seen=new Set(vList.map(x=>x.page));
   let added=[];
   const requestQ=vSource==='home'&&['gay','lesbian','transgender'].includes(prefs.mode)?prefs.mode:vQuery;
   if(vSource==='home'&&window.pgoRecs){
    for(let attempt=0;attempt<(vCustom?3:1);attempt++){
     const res=await verticalBatch(requestQ,ctrl.signal);
     if(!live()||vPersonal&&prefs.private)return;
     added=res.all.filter(x=>!seen.has(x.page)&&!hiddenByPreference(x.raw)&&!hiddenByAdvancedFilter(x));
     if(!vCustom)break;
     webEnd=res.hasMore===false||vPage>=999;
     if(added.length||webEnd)break;
     vPage++; // All rows on this cached page were hidden by advanced filters.
    }
    if(vCustom&&!added.length&&playFirst)notify(webEnd?'已经是最后一部了':'本批均被筛选，可继续上滑');
    if(added.length){
     if(!vPersonal&&!vCustom&&homeCache&&homeCache.order===vOrder&&!homeCache.personal){
      const hSeen=new Set(homeCache.all.map(x=>x.page));
      homeCache.all.push(...added.filter(x=>!hSeen.has(x.page)));
     }
    }
   }else if(vSource==='profile'&&vFilter?.profile){
    const res=await getProfilePage(vFilter,vPage,ctrl.signal,[]);
    if(!live())return;
    added=res.items.filter(x=>!seen.has(x.page)&&!hiddenByAdvancedFilter(x));
   }else if(vSource==='filter'||vSource==='search'){
    const args={q:requestQ,page:vPage,sort:vOrder,...(advFilter.time?{period:advFilter.time}:{}),...(vFilter?.kind?{kind:vFilter.kind,value:vFilter.value}:{})};
    const data=await readList(args,ctrl.signal,[]);
    if(!live())return;
    let items=normalize(data);
    if(vFilter){const matched=items.filter(x=>matches(x.raw,vFilter));if(matched.length||vFilter.author)items=matched}
    added=items.filter(x=>!seen.has(x.page)&&!hiddenByAdvancedFilter(x));
   }
   if(added.length){vList.push(...added);vPage++}
  }catch(e){if(!live())return;if(!vList.length||playFirst)notify(vPersonal&&e.name==='Error'?e.message:'加载视频失败，请重试')}
  finally{if(nativeRequest===ctrl)nativeRequest=null}
  if(playFirst&&vList.length)playCurrent();
  else if(active)preloadNext();
 }
 function preloadNext(){
  if(!active||prefs.private||prefs.warmNext===false||document.hidden||body.classList.contains('locked')||body.classList.contains('vWebMode'))return;
  if(isPortal(cur())&&!window.pgoVideo?.isRunning?.())return;
  // Prefetch author metadata for current + next 2 items in parallel (non-blocking)
  const site=sites.get(activeItem()?.site);
  if(!sites.allowed(site.id)||!site.capabilities.nativePlayback)return;
  if(site.id==='ph')for(const item of vList.slice(vIndex,vIndex+3))ensureCreator(item);
  const ids=[];
  for(const item of vList.slice(vIndex+1,vIndex+4)){
   if(item.site!==site.id||!playable(item))break;
   const id=site.videoKey(item.page);
   if(id)ids.push(id);
  }
  const key=JSON.stringify([assetKey(cur()),ids]);
  if(!ids.length||key===preloadKey)return;
  preloadKey=key;
  window.pgoVideo?.preload?.(ids,site.id);
  // Reuse only details cached according to the EP response's cache policy.
  if(site.lookup)site.lookup(ids[0]).catch(()=>{});
 }
 function playCurrent(reuse=false){
  const it=cur();if(!it)return;
  cancelWebPage();preloadKey='';
  if(!playable(it)){notify('此视频暂不可播放');exit();return}
  body.classList.add('verticalMode');
  const same=reuse&&isPortal(it)&&playing&&assetKey(currentItem)===assetKey(it);
  const reuseWeb=!!(same&&stage.querySelector('iframe'));
  setWebMode(reuseWeb);
  if(reuseWeb||same&&window.pgoVideo?.isNative?.()){
   if(mini)setMini(false);
   window.pgoWarm?.stop();
  }else openInput(it.page,{...it.raw,site:it.site});
  topBar.hidden=info.hidden=false;
  paintMeta();
  if(isPortal(it)){
   window.pgoVideo?.layout?.();
   preloadNext();return;
  }
  ensureCreator(it);
  window.pgoVideo?.layout?.();
  if(vIndex+3>=vList.length)fetchMore(false);
  preloadNext();
 }
 function currentFeedPool(){
  if(section==='favorites')return typeof orderedFolderItems==='function'?orderedFolderItems(folders[selected]):[...(folders[selected]?.items||[])];
  if(section==='recent')return [...recent];
  if(section==='queue')return [...queue];
  // Keep the rendered site order, including personal ranking and followed works.
  if(siteFollows.supported())
   return [...grid.children].map(tile=>tile._pgoItem).filter(it=>it&&sites.belongs(it));
  if(activeFilter?.profile)return profileItems.filter(i=>!hiddenByAdvancedFilter(i));
  if(homeCache?.all?.length)return homeCache.all.filter(i=>!hiddenByPreference(i.raw)&&!hiddenByAdvancedFilter(i));
  if(listCache?.all?.length)return listCache.all.filter(i=>!hiddenByAdvancedFilter(i));
  return [];
 }
 function enterFromCurrent(){
  const pool=currentFeedPool();
  if(pool.length){enter(pool,0);return}
  const inHome=['discover','forYou'].includes(section)&&!query&&!activeFilter;
  if(inHome&&sites.get().id==='ph'){enter();return}
  notify('当前列表暂无可播放视频');
 }
 function detectSource(){
  if(['favorites','recent','queue','followingFeed'].includes(section))return 'static';
  if(activeFilter?.profile)return 'profile';
  if(activeFilter?.author&&listCache?.render)return 'static';
  if(activeFilter?.kind||activeFilter?.author)return 'filter';
  if(query)return 'search';
  return 'home';
 }
 function enter(seedItems,startIdx=0){
  const source=Array.isArray(seedItems)&&seedItems.length?seedItems:currentFeedPool();
  const target=source[startIdx],pool=source.filter(playable);
  const emptyHome=!source.length&&sites.get().id==='ph'&&detectSource()==='home';
  if(!pool.length&&!emptyHome){notify('当前列表暂无可竖屏播放的视频');return}
  const returnY=playing&&!mini?savedY:scrollY;
  nativeRequest?.abort();nativeRequest=null;cancelWebPage();
  authorReturn=null;returnBar.hidden=true;
  active=true;
  vSource=!target||sites.belongs(target)?detectSource():'static';
  vOrder=sort.value||'weekly';vPersonal=vSource==='home'&&!!personalized&&!prefs.private;
  vCustom=vSource==='home'&&section==='forYou'?window.pgoCustomTabs?.activeEntry?.():null;
  if(vPersonal||vCustom)window.pgoInfinite?.reset();
  vQuery=vSource==='search'?query:'';
  vFilter=(vSource==='profile'||vSource==='filter')?activeFilter:null;
  vPage=vSource==='home'&&homeCache?.nextPull?.from===page?homeCache.nextPull.next:Math.max(1,page)+1;
  webEnd=vSource==='static'||vPage>999||$('#next').disabled;
  webSeen=new Set(vSource==='home'?homeCache?.pullSeen:[]);
  for(const row of pool)webSeen.add(assetKey(row));
  vList=pool;vIndex=Math.max(0,pool.indexOf(target));
  if(!isPortal(cur()))try{window.pgoVideo?.preload?.([])}catch{}
  syncTabs();
  if(emptyHome){
   vPage=1;webEnd=false;body.classList.add('verticalMode');topBar.hidden=info.hidden=false;fetchMore(true);
  }else playCurrent(true);
  savedY=returnY;
 }
 function openItem(item){
  if(!playable(item)){notify('此视频暂不支持竖屏播放');return}
  const pool=!sites.belongs(item)&&!['favorites','queue','recent'].includes(section)?(indexOfItem(item)>=0?[...queue]:[]):currentFeedPool();
  const idx=pool.findIndex(x=>assetKey(x)===assetKey(item));
  if(idx>=0)enter(pool,idx);else enter([item,...pool],0);
 }
 function exit(){
  nativeRequest?.abort();nativeRequest=null;cancelWebPage();setWebMode(false);
  setPortfolioState(0);
  active=false;authorReturn=null;returnBar.hidden=true;
  body.classList.remove('verticalMode');
  topBar.hidden=info.hidden=true;
  webSeen.clear();vList=[];
  stopPlayback();
  if(homeCache&&vSource==='home')refreshHome();
 }
 async function openAuthor(){
  const it=activeItem();if(!it||authorFetching)return;
  if(isPortal(it)){siteFollows.showPeople(it);return}
  let creator=owner(it.raw||{});
  if(!creator){
   const vk=sites.get(it.site||'ph').videoKey(it.page);
   if(vk&&creatorCache.has(vk)){
    creator=creatorCache.get(vk);
    if(creator){applyCreator(it,creator);paintMeta()}
   }else{
    authorFetching=true;notify('正在读取作者信息…');
    try{creator=await ensureCreator(it)}
    finally{authorFetching=false}
   }
  }
  if(!creator){notify('该视频未提供公开作者作品集');return}
  const sameAuthor=portCreator&&portCreator.value===creator.value&&portAll.length>0;
  portCreator=creator;
  let ref=creator.url&&profileRef(creator.url);
  if(!ref){
   const slug=creator.value.normalize('NFKC').toLowerCase().replace(/^@/,'').replace(/\s+/g,'-');
   ref=makeProfile(creator.label==='频道'?'channels':'model',slug);
   ref.value=creator.value;
  }
  portRef=ref;
  portAvatar.textContent=Array.from(creator.value||'P')[0];
  portTitle.textContent=creator.value+' 作品集';
  setPortfolioState(1);
  if(!sameAuthor){
   portAll=[];portRel=[];portPage=1;portHasMore=false;portTab='all';
   renderPortGrid();
   loadPortMore();
  }else{
   renderPortGrid();
  }
 }
 function portfolioAction(act){
  if(!active)return;
  if(act==='collapse'&&portfolioState===1)setPortfolioState(2);
  else if(act==='expand'&&portfolioState===2)setPortfolioState(1);
  else if(act==='exit'&&portfolioState>0)setPortfolioState(0);
 }
 function resumeFromAuthor(){
  if(!authorReturn)return;
  const saved=authorReturn;authorReturn=null;returnBar.hidden=true;
  active=true;vList=saved.list;vIndex=saved.index;
  vOrder=saved.order;vPersonal=saved.personal;vQuery=saved.query;vFilter=saved.filter;vPage=saved.page;
  syncTabs();
  if(window.pgoVideo?.isSuspended?.()&&currentItem?.page===saved.pageUrl){
   viewer.hidden=false;
   body.classList.add('verticalMode');
   topBar.hidden=false;
   window.pgoVideo.resume();
   sync();
   paintMeta();
  }else{
   playCurrent();
  }
 }
 function abandonSuspended(){
  if(!authorReturn)return;
  authorReturn=null;returnBar.hidden=true;
  if(window.pgoVideo?.isSuspended?.())stopPlayback();
 }
 dock.addEventListener('click',abandonSuspended);
 function swipe(dir){
  if(!active||body.classList.contains('locked'))return;
  if(dir==='next'){
   if(vIndex+1<vList.length){vIndex++;playCurrent()}
   else if(isPortal(cur())||vCustom&&sites.get().id!=='ph')advanceWeb();
   else{notify('正在加载更多…');fetchMore(true)}
  }else if(dir==='prev'){
   if(vIndex>0){vIndex--;playCurrent()}
   else notify('已经是第一部了');
  }else if(dir==='author'){
   openAuthor();
  }
 }
 let sx=0,sy=0,st=0;
 document.addEventListener('touchstart',e=>{
  if(e.touches.length!==1)return;
  sx=e.touches[0].clientX;sy=e.touches[0].clientY;st=Date.now();
 },{passive:true});
 document.addEventListener('touchend',e=>{
  if(!st||!e.changedTouches.length)return;
  const dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy,dt=Date.now()-st;st=0;
  if(dt>700)return;
  if(active&&!document.querySelector('dialog[open]')){
   if(portfolioState>0){
    if(Math.abs(dx)>Math.abs(dy)&&dx>65)setPortfolioState(0);
   }else{
    if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>58)swipe(dy<0?'next':'prev');
    else if(Math.abs(dx)>Math.abs(dy)&&dx<-65)swipe('author');
   }
  }else if(authorReturn&&!$('#feed').hidden&&Math.abs(dx)>Math.abs(dy)&&dx>65){
   resumeFromAuthor();
  }
 },{passive:true});
 return {enter,enterFromCurrent,openItem,exit,swipe,action,portfolioAction,inWebFeed:()=>active&&isPortal(cur()),inPortfolio:()=>active&&portfolioState>0,onMetaUpdated,doubleLike:()=>toggleCurrentLike(false),resumeFromAuthor,abandonSuspended,inAuthorReturn:()=>!!authorReturn,
  useNative:uid=>switchPlayer(uid,false),useWeb:uid=>switchPlayer(uid,true),
  onPlaying:uid=>{if(active&&isPortal(cur())&&assetKey(cur())===uid)preloadNext()}};
})();
})();
