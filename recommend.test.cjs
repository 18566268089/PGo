// Run with node recommend.test.cjs. No network or account data required.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const video=id=>({page:id,raw:{tags:['shared'],author:id}});
const list=prefix=>Array.from({length:32},(_,i)=>video(prefix+i));
let reply=args=>list(args.sort+args.page);
const env={
 sites:{belongs:i=>!i.site||i.site==="ph",get:()=>({id:"ph"}),capture:()=>()=>true,track:()=>()=>{}},
 storedIdentity:page=>({uid:"ph:"+page}),videoKey:page=>page,AbortController,setTimeout,clearTimeout,window:{},node:()=>({}),$:()=>({after(){}}),prefs:{mode:'all'},recording:true,
 names:(v,k)=>k==='tags[]'?v.tags||[]:k==='stars[]'?v.stars||[]:[],canonical:s=>s.toLowerCase(),owner:v=>({value:v.author}),
 matches:()=>true,hiddenByPreference:v=>!!v.filtered,normalize:data=>data,readList:args=>reply(args),
 recent:[],folders:[],following:[],DOMException
};
vm.runInNewContext(fs.readFileSync('shared/recommend.js','utf8'),env);
const api=env.window.pgoRecs;
const batch=(overrides={})=>api.batch({order:'weekly',n:1,action:'refresh',q:'',personal:false,trace:[],signal:new AbortController().signal,...overrides});
(async()=>{
 for(const order of ['weekly','featured','newest']){
  const a=await batch({order});
  reply=args=>[...a.all,{page:'filtered',raw:{filtered:true}},video('fresh'+order+args.page)];
  const b=await batch({order});
  assert.equal(b.all.length,1);
  assert.equal(b.all[0].page,'fresh'+order+'2');
  reply=()=>a.all;
  await assert.rejects(batch({order}),/没有符合条件/);
  reply=args=>list(args.sort+args.page);
 }
 api.reset();
 const old=await batch();
 const next=await batch({n:2,action:'next'});
 assert.notEqual(old.all[0].page,next.all[0].page);
 assert.equal(await batch({action:'prev'}),old);
 const abort=new AbortController();abort.abort();
 await assert.rejects(batch({signal:abort.signal}),{name:'AbortError'});
 env.recent=[{page:'watched',at:Date.now(),raw:{tags:['lake']},watch:{ms:90000,ratio:1,views:2,skips:0}},
  {page:'skipped',at:Date.now(),raw:{tags:['skip']},watch:{ms:3000,ratio:0.01,views:0,skips:1}}];
 env.folders=[{items:[{page:'saved',raw:{tags:['forest','river']}}]}];
 env.following=[{author:true,value:'author'}];
 api.restore([{page:'muted',keys:[]}]);
 const requested=[];
 reply=a=>{requested.push(a);return [video('muted'),video('watched'),video('saved'),...list((a.q||a.value||a.sort)+a.page)]};
 const p=await batch({personal:true});
 assert.equal(p.all.length,24);
 assert.equal(new Set(p.all.map(i=>i.page)).size,24);
 assert.equal(new Set(p.all.map(i=>i.reason)).size,5);
 assert(!requested.some(a=>a.value==='skip'));
 assert(!p.all.some(i=>['muted','watched','saved'].includes(i.page)));
 requested.length=0;env.recording=false;
 await batch({personal:true});
 assert(!requested.some(a=>a.value==='lake'));
 // Recommendation 2.0 tests: cross-session dedup, blocklist, custom weights, diversity, following updates
 api.reset();
 env.recording=true;
 env.personKey=f=>'author:'+f.value.toLowerCase();
 env.prefs={mode:'all',recWeights:{history:6,saved:6,follow:6,related:0,explore:6}};
 const snapBefore=await batch({order:'weekly'});
 const savedV2=api.snapshotV2();
 assert(savedV2.seen.length>0,'Cross-session seen recorded');
 api.reset();
 api.restoreV2(savedV2);
 reply=args=>[...snapBefore.all,video('brandnew'+args.page)];
 const afterRestart=await batch({order:'weekly'});
 assert(!afterRestart.all.some(i=>snapBefore.all.some(old=>old.page===i.page)),'Cross-session dedup filters old items');
 assert.equal(afterRestart.all[0].page,'brandnew1');
 // When ALL returned videos are already in priorSeen, gracefully fall back instead of blank error
 api.reset();
 api.restoreV2(savedV2);
 reply=()=>snapBefore.all;
 const fallbackBatch=await batch({order:'weekly'});
 assert(fallbackBatch.all.length>0,'Gracefully falls back when all items were previously seen');
 // Blocklist: author, tag, keyword
 api.addBlock('authors','badcreator');
 api.addBlock('tags','badtag');
 api.addBlock('keywords','spamword');
 assert(api.isBlocked({page:'x1',title:'ok',raw:{author:'BadCreator',tags:['good']}}));
 assert(api.isBlocked({page:'x2',title:'ok',raw:{author:'good',tags:['BadTag']}}));
 assert(api.isBlocked({page:'x3',title:'Hello SpamWord world',raw:{author:'good',tags:['good']}}));
 assert(!api.isBlocked({page:'x4',title:'Clean Video',raw:{author:'good',tags:['good']}}));
 // Following updates
 env.following=[{author:true,value:'CreatorA'}];
 reply=()=>[{page:'https://www.pornhub.com/view_video.php?viewkey=vid001',title:'Old',raw:{author:'CreatorA'}}];
 const firstCheck=await api.checkFollowingUpdates();
 assert.equal(firstCheck.checked,1);assert.equal(firstCheck.newCount,0);
 reply=()=>[
  {page:'https://www.pornhub.com/view_video.php?viewkey=vid002',title:'Fresh',raw:{author:'CreatorA'}},
  {page:'https://www.pornhub.com/view_video.php?viewkey=vid001',title:'Old',raw:{author:'CreatorA'}}
 ];
 const secondCheck=await api.checkFollowingUpdates();
 assert.equal(secondCheck.newCount,1);
 assert(secondCheck.items[0].isNew&&secondCheck.items[0].reason.startsWith('新发布'));
 assert(!secondCheck.items[1].isNew);
 // Recommendation 3.0 tests: Like signal, generic tag dampening, custom interest tag, profile editing
 const likeItem={page:'https://www.pornhub.com/view_video.php?viewkey=like01',title:'Liked',raw:{tags:['pawg','niche-art'],stars:['StarX']}};
 assert.equal(api.toggleLike(likeItem),true);
 assert.equal(api.isLiked(likeItem.page),true);
 const prof=api.getProfile();
 const nicheScore=prof.topTags.find(t=>t.value==='niche-art')?.weight||0;
 const genericScore=prof.topTags.find(t=>t.value==='pawg')?.weight||0;
 assert(nicheScore>genericScore*3,'Generic tag pawg is dampened vs niche tag');
 assert(prof.topStars.some(s=>s.value==='StarX'),'Performer learned from like');
 assert.equal(api.addCustomTag('cyberpunk'),true);
 assert(api.getProfile().customTags.includes('cyberpunk'));
 api.muteProfileTag('tags[]pawg');
 assert(!api.getProfile().topTags.some(t=>t.value==='pawg'),'Muted profile tag excluded');
 assert.equal(api.toggleLike(likeItem),false);
 console.log('PASS home rotation, duplicates, empty, navigation, abort, five sources, history, feedback, Rec 2.0 & Rec 3.0');
})().catch(e=>{console.error(e);process.exitCode=1});
