// Only warm an explicit queue successor. Never prefetch the recommendation grid.
window.pgoWarm=(()=>{
 let started=false,requested='',timer;
 function sync(){
  clearTimeout(timer);
  const i=currentItem?indexOfItem(currentItem):-1;
  const item=i>=0?queue[queueStep(i,1)]:null,site=item&&sites.get(item.site||'ph');
  const next=site?.capabilities.nativePlayback&&sites.allowed(site.id)&&site.id===(currentItem?.site||'ph')&&started&&!prefs.private&&prefs.warmNext!==false&&i>=0?item.page:'';
  if((requested&&requested!==next)||prefs.private||prefs.warmNext===false){window.pgoVideo?.warm?.('');requested=''}
  if(!next||requested===next)return;
  timer=setTimeout(()=>{
   if(!sites.allowed(site.id)||!started||prefs.private||prefs.warmNext===false||queue[queueStep(indexOfItem(currentItem),1)]?.page!==next||site.removed?.has(item.siteId))return;
   if(document.hidden||document.body?.classList?.contains?.('locked'))return;
   const id=site.videoKey(next);
   requested=next;window.pgoVideo?.warm?.(id,site.id);
   if(site.lookup)site.lookup(id).catch(()=>{});
  },3500);
 }
 return {sync,playing(){started=true;sync()},pause(){started=false;clearTimeout(timer)},
  prepared:page=>!!page&&requested===page,
  stop(keepWarm){if(requested&&!keepWarm)window.pgoVideo?.warm?.('');started=false;requested='';clearTimeout(timer)}};
})();
