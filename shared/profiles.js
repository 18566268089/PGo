let profileItems=[],profileBusy=false,profileStats='';
function renderProfileItems(added){
 const visible=profileItems.filter(item=>!hiddenByAdvancedFilter(item));
 if(added){
  const fresh=new Set(added);
  grid.append(...visible.filter(item=>fresh.has(item)).map(item=>card(item,false)));
 }else grid.replaceChildren(...visible.map((item,i)=>card(item,i<4)));
 if(profileStats)$('#stats').textContent=profileStats+(visible.length!==profileItems.length?' · 筛选后 '+visible.length+' 条':'');
 syncButtons();window.pgoInfinite?.sync?.();
}
function openProfile(text,type='model',tab){
 text=text.trim();
 let ref=profileRef(text);
 if(!ref){
  const slug=text.normalize('NFKC').toLowerCase().replace(/^@/,'').replace(/\s+/g,'-');
  if(!/^[\p{L}\p{N}_-]{1,150}$/u.test(slug)){
   $('#catalogState').textContent='请输入名称或有效的官网主页链接。';notify('请检查主页地址');return;
  }
  ref=makeProfile(type,slug,tab);ref.guessed=true;ref.value=text;
 }
 if(tab)ref.tab=tab;
 input.value='';return loadProfile(ref,1,false);
}
function resetProfileUI(){
 profileBusy=false;profileItems=[];profileStats='';
 $('#profileActions').hidden=$('#moreProfiles').hidden=true;
 sort.hidden=false;
}
async function loadProfile(ref,n,append,refresh=false){
 if(append&&(profileBusy||n>999))return;
 portal.rememberPosition();const live=sites.capture();
 controller?.abort();const current=controller=new AbortController();
 const trace=listTrace=[];listStarted=Date.now();listElapsed=null;
 const timeout=setTimeout(()=>current.abort(),20000);
 activeFilter=ref;section='people';homeCache=listCache=null;homeNeedsReload=false;personalized=false;query='';
 profileBusy=true;
 window.desktopUI?.home([]);
 if(!append){
  window.pgoInfinite?.reset?.();
  clear('discover');profileItems=[];profileStats='';window.desktopUI?.profile(ref);page=n;grid.replaceChildren();window.scrollTo(0,0);
  $('#stats').textContent='正在读取公开作品页…';$('#loading').hidden=false;
 }
 $('#profile').hidden=$('#profileActions').hidden=$('#profileLink').hidden=$('#diagnose').hidden=false;
 $('#authorTabs').hidden=$('#homeMode').hidden=sort.hidden=$('#reportPreview').hidden=true;
 $('#profileLink').href=ref.url;$('#web').href=sites.get().profileVideosUrl(ref);
 $('#personName').textContent=ref.value;
 let roleBadge=$('#personRole');
 if(!roleBadge&&typeof document.createElement==='function'&&$('#personName')?.after){
  roleBadge=node('span','personRoleBadge','');roleBadge.id='personRole';
  $('#personName').after(roleBadge);
 }
 if(roleBadge)roleBadge.textContent=ref.label||'作者';
 $('#avatar').textContent=Array.from(ref.value)[0].toUpperCase();
 const applyProfileMedia=(avUrl,bnUrl,fallbackThumb)=>{
  const prof=$('#profile');
  if(!prof)return;
  if(prefs.private){
   prof.classList.remove('hasBanner','hasFallbackBanner');
   prof.style?.removeProperty?.('--profile-banner');
   return;
  }
  if(avUrl){
   const img=new Image();img.alt='';img.referrerPolicy='no-referrer';
   img.onload=()=>{if(controller===current&&!prefs.private)$('#avatar').replaceChildren(img)};
   img.src=avUrl;
  }
  const bgUrl=bnUrl||fallbackThumb||'';
  if(bgUrl){
   prof.style?.setProperty?.('--profile-banner','url("'+bgUrl.replace(/"/g,'\\"')+'")');
   prof.classList.toggle('hasBanner',!!bnUrl);
   prof.classList.toggle('hasFallbackBanner',!bnUrl&&!!fallbackThumb);
  }else{
   prof.classList.remove('hasBanner','hasFallbackBanner');
   prof.style?.removeProperty?.('--profile-banner');
  }
 };
 if(!append)applyProfileMedia(ref.avatar,ref.banner,'');
 $('#match').textContent=ref.guessed?'主页地址由名称推测，请通过「官网个人页」核对账号。':'已按官网主页地址查询。';
 $('#starProfile').hidden=ref.profile.startsWith('pornstar/');
 $('#heading').textContent=ref.tab==='uploads'?'上传作品':'主页视频';
 updateFollowButton(ref);
 $('#prev').disabled=$('#next').disabled=$('#moreProfiles').disabled=true;
 $('#moreProfiles').hidden=false;$('#page').textContent='第 '+page+' 页';
 note.textContent='正在加载第 '+n+' 页…';
 let more=false;
 try{
  const result=await getProfilePage(ref,n,current.signal,trace,refresh);
  if(!live()||controller!==current)return;
  let extra=0;
  if(n===1&&!result.stale&&!result.overview&&result.items.length===1&&result.total!==1){
   const ctrl=new AbortController(),stop=()=>ctrl.abort();
   current.signal.addEventListener('abort',stop,{once:true});
   const wait=setTimeout(stop,5500);
   try{
    const overview=await getProfilePage({...ref,tab:'overview'},1,ctrl.signal,trace,refresh);
    const moreItems=overview.items.filter(i=>i.page!==result.items[0].page);
    extra=moreItems.length;result.items.push(...moreItems);
    if(extra){
     result.tab='videos';
     result.cached||=overview.cached;
     result.stale||=overview.stale;
    }
   }catch{trace.push('个人页补查未取得可用列表')}
   finally{clearTimeout(wait);current.signal.removeEventListener('abort',stop)}
   if(!live()||controller!==current)return;
  }
  const bestAvatar=result.avatar||ref.avatar||'';
  const bestBanner=result.banner||ref.banner||'';
  activeFilter={...ref,...(result.resolvedProfile?{profile:result.resolvedProfile,url:sites.get().profileUrl(result.resolvedProfile)}:{}),...(bestAvatar?{avatar:bestAvatar}:{}),...(bestBanner?{banner:bestBanner}:{}),tab:result.tab};
  const ids=new Set(profileItems.map(i=>i.page));
  const added=result.items.filter(i=>!ids.has(i.page));
  trace.push('作品页 '+n+' · 解析 '+result.items.length+' · 新增 '+added.length);
  if(added.length){
   profileItems.push(...added);page=n;
   more=n<999&&(result.hasMore!==false);
  }
  if(!append)applyProfileMedia(bestAvatar,bestBanner,profileItems[0]?.thumb||'');
  if(bestAvatar&&Array.isArray(following)){
   const fi=following.findIndex(x=>personKey(x)===personKey(activeFilter));
   if(fi>=0&&!following[fi].avatar){following[fi].avatar=bestAvatar;persist()}
  }
  window.desktopUI?.profile(activeFilter);
  const uploads=result.tab==='uploads';
  $('#heading').textContent=uploads?'上传作品':'主页视频';
  $('#web').href=activeFilter.url+'/videos'+(uploads?'/upload':'');
  $('#stats').textContent='已加载 '+profileItems.length+' 条'+(result.total?' / 共约 '+result.total+' 条':more?'（下滑加载更多）':'');
  note.textContent=added.length?(uploads?'来自公开上传页。':'来自主页视频页，可能包含非本人上传的作品。')+' 已加载第 '+n+' 页，新增 '+added.length+' 条。':'没有更多可识别的新视频，已停止追加。';
  if(extra)note.textContent+=' 其中 '+extra+' 条来自个人页作品区。';
  if(n===1&&!result.overview&&result.items.length===1)note.textContent+=' 该页仅识别到 1 条，不代表作品总数。可切换「出演作品」查看署名视频。';
  if(result.switched)$('#stats').textContent=(uploads?'已切换至上传作品 · ':'已切换至主页视频 · ')+$('#stats').textContent;
  if(result.overview){
   $('#stats').textContent='个人页公开作品 · '+added.length+' 条（仅展示可见部分）';
   note.textContent='作品列表不可用，已显示该作者个人页的公开作品。';
   $('#web').href=activeFilter.url;
  }else if(!extra&&!uploads&&ref.tab==='uploads')note.textContent='上传页转到主页视频列表。'+note.textContent;
  if(platform.mobile&&!result.cached)$('#stats').textContent+=' · 实时加载';
  if(result.cached){
   const label=result.stale?'实时加载失败，显示缓存':'内存缓存 · 未实时刷新';
   $('#stats').textContent+=' · '+label;
   note.textContent+=' '+label+'。';
   if(result.stale)more=false;
  }
  profileStats=$('#stats').textContent;
  renderProfileItems(append?added:null);
 }catch(e){
  if(!live()||controller!==current)return;
  trace.push('作品页 '+n+' 读取失败');
  more=append;
  note.textContent=e.name==='AbortError'?'主页请求超时，请稍后重试。':e instanceof TypeError?'主页响应无法解析，请核对地址。':e.message;
  $('#stats').textContent=(append?'已加载 '+profileItems.length+' 条 · ':'')+note.textContent;
  profileStats=append?$('#stats').textContent:'';
  if(!append&&platform.mobile){
   const actions=node('span','profileRecovery','');
   const official=node('a','','打开官网主页 ↗');
   official.href=sites.get(ref.site).profileUrl(ref.profile);
   official.target='_blank';official.rel='noopener noreferrer';
   actions.append(official);
   if(['SHORT_PROFILE','NO_PROFILE_LIST'].includes(e.code)){
    const search=node('button','', '按作者名称搜索');
    search.type='button';
    search.onclick=()=>$('#profileSearch').click();
    actions.append(search);
   }
   $('#stats').append(actions);
  }
 }finally{
  clearTimeout(timeout);
  if(current===controller){
   profileBusy=false;listElapsed=Date.now()-listStarted;$('#loading').hidden=true;
   $('#prev').disabled=page<=1;$('#next').disabled=$('#moreProfiles').disabled=!more;
   $('#page').textContent='第 '+page+' 页';
   window.pgoInfinite?.sync?.();
  }
 }
}
let peopleSearchCtrl=null;
async function searchPeopleList(rawQuery){
 const q=(rawQuery||'').trim();
 if(!q){$('#catalogState').textContent='请输入作者、出演者或频道名称，或粘贴官网主页链接';return}
 if(profileRef(q))return openProfile(q);
 if($('#library').hidden||$('#peopleSearch').hidden)showPanel(true);
 $('#authorName').value=q;
 const id=++catalogId;
 peopleSearchCtrl?.abort();
 const ctrl=peopleSearchCtrl=new AbortController();
 const timer=setTimeout(()=>ctrl.abort(),12000);
 const state=$('#catalogState'),list=$('#chips');
 list.classList.add('peopleResults');
 list.replaceChildren();
 state.textContent='正在模糊搜索「'+q+'」…';
 const cq=canonical(q);
 const pool=new Map();
 const add=(entry,followed=false)=>{
  if(!entry?.ref)return;
  const key=entry.ref.profile||((entry.ref.kind||'author')+':'+canonical(entry.name));
  const prev=pool.get(key);
  if(!prev){pool.set(key,{...entry,followed})}
  else{
   if(followed)prev.followed=true;
   if(!prev.avatar&&entry.avatar){prev.avatar=entry.avatar;prev.ref.avatar=entry.avatar}
   if(!prev.meta&&entry.meta)prev.meta=entry.meta;
  }
 };
 if(!prefs.private&&Array.isArray(following)){
  for(const f of following){
   if(canonical(f.value||'').includes(cq)){
    add({ref:f,name:f.value,avatar:f.avatar||'',meta:'已关注'},true);
   }
  }
 }
 try{
  const activeSite=sites.get();
  const results=typeof activeSite.searchPeople==='function'?await activeSite.searchPeople(q,ctrl.signal):[];
  if(id!==catalogId||ctrl.signal.aborted)return;
  for(const item of results)add(item);
  if(pool.size<5){
   try{
    const data=await readList({q,page:1,sort:'relevance'},ctrl.signal,[]);
    if(id!==catalogId||ctrl.signal.aborted)return;
    for(const v of normalize(data)){
     const up=owner(v.raw||{});
     if(up&&canonical(up.value).includes(cq)){
      const r=up.url&&profileRef(up.url);
      add({ref:r?{...r,value:up.value,avatar:up.avatar}:up,name:up.value,avatar:up.avatar||'',meta:'来自视频上传者'});
     }
     for(const st of names(v.raw||{},'stars[]')){
      if(canonical(st).includes(cq)){
       const slug=st.normalize('NFKC').toLowerCase().replace(/\s+/g,'-');
       const r=/^[\p{L}\p{N}_-]{1,150}$/u.test(slug)?makeProfile('pornstar',slug):null;
       add({ref:r?{...r,value:st}:{kind:'stars[]',value:st,label:'出演者'},name:st,avatar:'',meta:'出演者'});
      }
     }
    }
   }catch{}
  }
  if(id!==catalogId)return;
  const score=it=>{
   const cn=canonical(it.name);
   let s=0;
   if(it.followed)s+=50;
   if(cn===cq)s+=40;
   else if(cn.startsWith(cq))s+=25;
   else if(cn.includes(cq))s+=15;
   if(it.avatar)s+=5;
   if(it.ref.profile)s+=4;
   return s;
  };
  const ranked=[...pool.values()].sort((a,b)=>score(b)-score(a)).slice(0,40);
  list.replaceChildren();
  if(ranked.length){
   state.textContent='找到 '+ranked.length+' 位相关作者/出演者/频道，点击进入主页：';
   for(const item of ranked){
    const cardBtn=node('button','personCard','');cardBtn.type='button';
    const av=node('span','personAvatar',Array.from(item.name||'?')[0].toUpperCase());
    if(item.avatar&&!prefs.private){
     const im=new Image();im.alt='';im.referrerPolicy='no-referrer';im.loading='lazy';
     im.onload=()=>av.replaceChildren(im);im.src=item.avatar;
    }
    const info=node('span','personInfo','');
    const top=node('span','personTop','');
    top.append(node('b','',item.name),node('i','personBadge'+(item.followed?' followed':''),item.followed?'已关注':(item.ref.label||'作者')));
    const sub=node('small','',item.meta||(item.ref.profile?item.ref.profile:'按出演者筛选作品'));
    info.append(top,sub);
    cardBtn.append(av,info,node('span','personGo','›'));
    cardBtn.onclick=()=>{
     if(item.ref.profile)loadProfile(item.ref,1,false);
     else selectFilter(item.ref);
    };
    list.append(cardBtn);
   }
  }else{
   state.textContent='未找到「'+q+'」的候选作者，可尝试下方兜底方式：';
  }
  const fallbackRow=node('div','peopleFallback','');
  const tryModel=node('button','','按名称直达主页');tryModel.type='button';tryModel.onclick=()=>openProfile(q,'model');
  const tryChan=node('button','','按名称直达频道');tryChan.type='button';tryChan.onclick=()=>openProfile(q,'channels');
  const tryVid=node('button','','搜「'+q+'」相关视频');tryVid.type='button';tryVid.onclick=()=>selectFilter({author:true,value:q,label:'作者'});
  fallbackRow.append(tryModel,tryChan,tryVid);
  list.append(fallbackRow);
 }catch(e){
  if(id===catalogId)state.textContent='搜索失败 · '+(e.name==='AbortError'?'请求超时，请重试':e.message);
 }finally{
  clearTimeout(timer);
 }
}
$('#searchPeopleBtn')?.addEventListener('click',()=>searchPeopleList($('#authorName').value));
$('#findProfile').onclick=()=>openProfile($('#authorName').value);
$('#findChannel').onclick=()=>openProfile($('#authorName').value,'channels');
$('#profileUploads').onclick=()=>loadProfile({...activeFilter,tab:'uploads'},1,false);
$('#profileVideos').onclick=()=>loadProfile({...activeFilter,tab:'videos'},1,false);
$('#starProfile').onclick=()=>openProfile(activeFilter.value,'pornstar');
$('#profileStar').onclick=()=>selectFilter({kind:'stars[]',label:'出演者',value:activeFilter.value});
$('#profileSearch').onclick=()=>selectFilter({author:true,label:'作者',value:activeFilter.value});
$('#moreProfiles').onclick=()=>loadProfile(activeFilter,page+1,true);
