// Windows desktop JS, synthetic media elements and local download bridge. No network.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=file=>fs.readFileSync(path.join(__dirname,'../..',file),'utf8');
const elements=new Map(),opened=[],videos=[],jobs=[],known=[];
function node(tag,cls='',textContent=''){
 return {tag,cls,textContent,value:'',src:'',children:[],currentTime:0,
  append(...els){this.children.push(...els)},replaceChildren(...els){this.children=els},
  removeAttribute(k){this[k]=''},addEventListener(){},load(){},pause(){},play:async()=>{}};
}
const $=id=>{if(!elements.has(id))elements.set(id,node(id));return elements.get(id)};
const prefs={private:false,enabledSites:['ph','eporner','xv'],quality:'best'};
const media=(site,id='same123')=>({site,siteId:id,page:site+'/'+id,title:site+' demo',uid:site+':'+id});
const handlers={};
for(const id of prefs.enabledSites)handlers[id]={id,shortName:id,videoKey:page=>page.split('/')[1],capabilities:{download:true}};
const stage=node('stage'),sites={ids:Object.keys(handlers),get:id=>handlers[id],allowed:id=>prefs.enabledSites.includes(id)};
const bridge={mobile:false,downloads:{async request(args){
 const command=Object.fromEntries(args);jobs.push(command);
 return {phase:'idle',engine:true,message:'ready',key:command.id,keySite:command.site,heights:[720],files:[]};
}}};
const screen={window:{pgoMediaBase:'http://127.0.0.1/mock/media/',addEventListener(){},
 desktopUI:{downloads(){},added(){},rememberJob:k=>known.push(k)}},
 document:{hidden:false,createElement(tag){const v=node(tag);videos.push(v);return v}},
 URLSearchParams,performance,setTimeout,clearTimeout,stage,sites,prefs,platform:bridge,
 node,$,currentItem:null,qualityOptions:['best','1080','720'],msg:node('msg'),lastPlayer:'',
 webPlayer:r=>opened.push(r.uid),parseDurationSec:()=>null,controls(){},watchLog:{begin:()=>0,progress(){},forget(){}},
 assetKey:i=>i.uid,identifyVideo:i=>i,storedIdentity:p=>media(...p.split('/')),enabledDownloadSites:()=>prefs.enabledSites.join(',')};
vm.runInNewContext(source('windows/playback.js')+'\n'+source('shared/downloads.js'),screen);
const player=screen.window.pgoVideo;
async function run(){
 const ep=media('eporner'),xv=media('xv'),ph=media('ph');
 let resolve;
 handlers.eporner.lookup=()=>new Promise(done=>resolve=done);
 const warming=player.warm(ep.siteId,ep.site);
 const waiting=videos.at(-1);
 assert.equal(waiting.src,'');
 await player.warm(xv.siteId,xv.site);
 const prepared=videos.at(-1);
 resolve();await warming;
 assert.equal(waiting.src,'','a cancelled EP lookup must not start playback');
 assert.match(prepared.src,/\/live\/mp4\/xv\/same123$/);
 screen.currentItem=xv;player.open(xv);
 assert.equal(stage.children[0],prepared);
 const stale=prepared.onerror;
 screen.currentItem=ep;player.open(ep);
 assert.match(stage.children[0].src,/\/live\/mp4\/eporner\/same123$/);
 stale();assert.equal(opened.length,0);
 stage.children[0].onerror();
 assert.deepEqual(opened,[ep.uid]);assert.equal(player.isNative(),false);
 prefs.private=true;screen.currentItem=xv;player.open(xv);
 assert.match(stage.children[0].src,/\/live\/private\/xv\/same123$/);
 await player.warm(ep.siteId,ep.site);
 prefs.enabledSites=['ph','eporner'];stage.children[0].onerror();
 assert.deepEqual(opened,[ep.uid],'disabled source cannot fall back');
 prefs.private=false;prefs.enabledSites.push('xv');screen.currentItem=ph;player.open(ph);
 assert.match(stage.children[0].src,/\/live\/mp4\/same123$/);
 player.close();
 for(const item of [ph,ep,xv]){
  screen.currentItem=item;$('#dlUrl').value=item.page;
  const answer=await screen.quickDownload(item,true);
  assert.equal(answer.error,undefined);
  assert.deepEqual(jobs.at(-1),{op:'start',enabledSites:'ph,eporner,xv',site:item.site,id:'same123',quality:'best',title:item.title});
  assert.equal(known.at(-1),item.uid);
 }
 prefs.private=true;
 await screen.quickDownload(ep,true);
 assert.equal(jobs.at(-1).private,'1');assert.equal(jobs.at(-1).title,undefined);
 prefs.enabledSites=['ph'];const count=jobs.length;
 assert.ok((await screen.quickDownload(ep,true)).error);assert.equal(jobs.length,count);
 console.log('PASS desktop media namespace, prepared source, fallback, privacy and cross-site downloads');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{player.close();player.warm('')});
