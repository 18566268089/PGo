// Only warm an explicit queue successor. Never prefetch the recommendation grid.
window.pgoWarm=(()=>{
 let started=false,requested='',timer;
 function sync(){
  clearTimeout(timer);
  const i=currentItem?indexOfItem(currentItem):-1;
  const item=queue[i+1],site=item&&sites.get(item.site||'ph');
  const next=site?.capabilities.nativePlayback&&sites.allowed(site.id)&&started&&!prefs.private&&prefs.warmNext!==false&&i>=0?queue[i+1]?.page:'';
  if((requested&&requested!==next)||prefs.private||prefs.warmNext===false){window.pgoVideo?.warm?.('');requested=''}
  if(!next||requested===next)return;
  timer=setTimeout(()=>{
   if(!sites.allowed(site.id)||!started||prefs.private||prefs.warmNext===false||queue[indexOfItem(currentItem)+1]?.page!==next)return;
   requested=next;window.pgoVideo?.warm?.(site.videoKey(next),site.id);
  },3500);
 }
 return {sync,playing(){started=true;sync()},pause(){started=false;clearTimeout(timer)},
  stop(){if(requested)window.pgoVideo?.warm?.('');started=false;requested='';clearTimeout(timer)}};
})();
