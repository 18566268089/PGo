// Synthetic, pre-labelled records only. This test has no DOM, network or device storage.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const sources=['sites/xv',...require('../../shared/modules.json').sites,'data'].map(read);
const {site,matches}=vm.runInNewContext([...sources,"({site:sites.get('xv'),matches})"].join('\n'),{URL});
const base='https://www.xvideos.com/';
const author={site:'xv',role:'author',value:'Example',profile:'profiles/creator-a',personId:'701'};
const channel={site:'xv',role:'channel',value:'Example',profile:'studio-a'};
const performer={site:'xv',role:'performer',value:'Example',profile:'models/model-a',personId:'701'};
const row=(key,publisher)=>({site:'xv',url:base+'video.'+key+'/sample',title:'Example',author:publisher});
const normalize=videos=>site.normalize({site:'xv',videos});

// A local association uses the same static thumbnail filter as an ordinary listing.
const thumb='//cdn1-pic.xvideos-cdn.com/videos/thumbs/test.jpg';
const source=site.coverSources({thumb,altThumbs:[thumb,base+'preview.mp4','https://invalid.test/videos/thumbs/test.jpg']});
assert.deepEqual([...source.urls],['https:'+thumb]);

// A local user association survives a saved-video round trip, without embedded follow lists.
const local={...author,url:base+author.profile+'?tracking=ignored',links:[row('another',channel)]};
const [saved]=normalize([row('local',local)]);
assert.equal(saved.author,saved.raw.author);
assert.equal(saved.author.url,base+author.profile);
assert.equal(saved.author.personId,author.personId);
assert.ok(!saved.author.links);
const [restored]=normalize([JSON.parse(JSON.stringify(saved.raw))]);
assert.equal(site.owner(restored.raw).role,'author');
assert.ok(site.matchesPublisher(restored,author));
assert.ok(site.matchesPublisher(restored.raw,author));
assert.ok(matches(restored.raw,{...author,author:true,value:'Different label'}));
assert.ok(!matches(restored.raw,{...author,author:true,personId:'702'}));
assert.ok(!matches(restored.raw,{site:'xv',author:true,value:author.value}));
assert.ok(!matches(restored.raw,{...channel,author:true}));
assert.ok(!matches(restored.raw,{...author,author:true,site:'ph'}));
assert.ok(!site.matchesPublisher(restored,channel));
assert.ok(!site.matchesPublisher(restored,performer));
assert.ok(!site.matchesPublisher(restored,{...author,site:'eporner'}));
assert.ok(!site.matchesPublisher(restored,{...author,personId:'702'}));
assert.ok(!site.matchesPublisher({...restored,uid:'xv:other'},author));
assert.ok(!site.matchesPublisher({...restored,author:channel},author));

// Neither a display name, a cast list, nor a role inconsistent with a profile proves ownership.
for(const invalid of [null,'Example',{site:'xv',role:'author',value:'Example'},performer,
 {...author,role:'channel'},{...author,profile:'models/model-a'},
 {...author,url:'https://www.xvideos.com.invalid/profiles/creator-a'},
 {...author,url:base+'profiles/creator-b'}, {...channel,profile:'new'}]){
 const [item]=normalize([{...row('unknown',invalid),pornstars:[author],model:author,channel:author}]);
 assert.ok(item&&!item.author);
 assert.equal(site.owner(item.raw),null);
 assert.ok(!site.matchesPublisher(item,author));
}
assert.equal(site.owner({site:'xv',author}),null);
assert.equal(site.owner(row('cross',{...author,site:'ph'})),null);
assert.equal(normalize([row('cross',{...author,site:'eporner'})]).length,0);
assert.equal(normalize([{...row('invalid',author),page:base+'video.other'}]).length,0);

// The same name occurs on several accounts. Only confirmed IDs or exact canonical profiles match.
const pages=[
 [row('one',author),row('studio1',channel),row('cast',performer)],
 [row('other',{...author,profile:'profiles/creator-b',personId:'702'}),
  row('two',{...author,value:'Renamed',profile:'profiles/creator-renamed'}),
  row('studio2',{...channel,value:'New label'}),row('elsewhere',{...channel,profile:'studio-b'})]
].map(normalize);
const published=f=>pages.flatMap(items=>items.filter(v=>site.matchesPublisher(v,f)).map(v=>v.siteId));
assert.deepEqual(published(author),['one','two']);
assert.deepEqual(published(channel),['studio1','studio2']);
assert.deepEqual(published(performer),[]);
assert.ok(site.matchesPublisher(restored,{...author,personId:undefined,value:'Local alias'}));
console.log('PASS XV local publisher, round trip, explicit roles, identity conflicts and multi-page attribution');
