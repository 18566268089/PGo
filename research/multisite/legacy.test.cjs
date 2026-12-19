const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../shared',name+'.js'),'utf8');
const data=require('./samples/legacy.json');
const modulesList=require('../../shared/modules.json');
const script=[...modulesList.sites,'data','discovery','collection'].map(read).join('\n');
const {pack,unpack}=new Function('window','document','$','platform','prefs','load',
 script+'\nreturn {pack,unpack}')({},{body:{classList:{remove(){}}}},()=>({}),
 {read:async()=>({revision:null})},{},()=>{});
for(const rows of [data.folders[0].items,data.recent,data.queue]){
  const restored=unpack(unpack(rows).map(pack));
  assert.equal(restored.length,rows.length);
  for(const [i,item] of restored.entries()){
    assert.equal(item.page,rows[i].url);
    for(const key of ['title','at','position','watch'])assert.deepEqual(item[key],rows[i][key]);
  }
}
console.log('PASS legacy pack/unpack: folder, history, queue');
