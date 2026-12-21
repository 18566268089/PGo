const watchLog=(()=>{
 const saved=new Map();
 function progress(token,value,played,covered,duration,closing){
  if(!recording||prefs.private){saved.clear();return}
  const entry=saved.get(token);
  if(!entry)return;
  if(closing)saved.delete(token);
  if(!Number.isSafeInteger(value)||value<0)return;
  const item=recent.find(i=>assetKey(i)===entry.uid);
  if(!item){saved.delete(token);return}
  // Both native bridges report cumulative counters for one open. A seek
  // changes the position, not elapsed time or the portion actually played.
  if(played!==undefined&&(!Number.isSafeInteger(played)||played<=0||played<entry.played))return;
  if(item.position===value&&entry.played===played&&!closing)return;
  item.position=value;
  if(played>0&&Number.isSafeInteger(covered)&&covered>0&&Number.isSafeInteger(duration)&&duration>0){
   const m=item.watch||={ms:0,views:0,ratio:0,skips:0};
   if(played>entry.played){
    m.ms+=played-entry.played;
    m.at=Date.now();
   }
   const ratio=Math.min(1,covered/duration);
   m.ratio=Math.max(m.ratio,ratio);
   if(!entry.counted&&(played>=15000||ratio>=0.7)){m.views++;entry.counted=true}
   if(closing&&played<8000&&ratio<0.2)m.skips++;
   entry.played=played;
  }
  persist();
 }

 function begin(token,page){
  saved.delete(token-2);
  if(!recording||prefs.private)return 0;
  const uid=assetKey({page});
  const entry=recent.find(i=>assetKey(i)===uid);
  if(!entry)return 0;
  saved.set(token,{uid,played:0});
  const pos=entry.position||0;
  if(pos<5000||(entry.watch?.ratio||0)>=0.95)return 0;
  return pos;
 }
 return {begin,progress,forget:()=>saved.clear()};
})();
