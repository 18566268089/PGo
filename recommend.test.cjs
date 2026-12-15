// Run with node recommend.test.cjs. No network or account data required.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const video=id=>({page:id,raw:{tags:['shared'],author:id}});
const list=prefix=>Array.from({length:32},(_,i)=>video(prefix+i));
let reply=args=>list(args.sort+args.page);
const env={
 AbortController,setTimeout,clearTimeout,window:{},node:()=>({}),$:()=>({after(){}}),prefs:{mode:'all'},recording:true,
 names:(v,k)=>k==='tags[]'?v.tags||[]:[],canonical:s=>s.toLowerCase(),owner:v=>({value:v.author}),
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
 console.log('PASS home rotation, duplicates, empty, navigation, abort, five sources, history and feedback');
})().catch(e=>{console.error(e);process.exitCode=1});
