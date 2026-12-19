// No browser, network or media. Check parent page behaviour with a stub DOM.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/host.html','utf8');
const elements=Object.fromEntries(['address','stage','start','stop','status','preview','a','b','c','pass','fail','clear','results'].map(k=>[k,{}]));
let created=0,timeout,frame;
const document={getElementById:k=>elements[k],createElement:tag=>{assert.equal(tag,'iframe');created++;return {}}};
const window={};
elements.stage.replaceChildren=f=>frame=f;
vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],{window,document,setTimeout:f=>timeout=f,clearTimeout:()=>{}});
const base='https://www.xvideos.com/embedframe/';
for(const bad of [base+'../demo',base+'demo?token=x',base+'demo#f',base.replace('https','http')+'demo',base.replace('.com','.com.invalid')+'demo','javascript:test']){
 elements.address.value=bad;elements.start.onclick();
}
const page='https://www.xvideos.com/video.';
for(const bad of [page+'/missing',page+'foo/one/two',page+'foo%2fbar',page.replace('.com','.com.invalid')+'foo/title']){
 elements.address.value=bad;elements.start.onclick();
 assert.match(elements.status.textContent,/尚未发送/);
}
assert.equal(created,0);
for(const suffix of ['/demo_title','/demo_title/?share=1#top','']){
 elements.address.value=page+'example123'+suffix;elements.address.oninput();
 assert.match(elements.preview.textContent,/embedframe\/example123$/);
 elements.start.onclick();assert.equal(frame.src,base+'example123');
 window.reportFailure('HTTP 404',base+'previous');assert.notEqual(elements.status.textContent,'HTTP 404');
 window.reportFailure('HTTP 404',frame.src);frame.onload();assert.equal(elements.status.textContent,'HTTP 404');
 elements.stop.onclick();
}
elements.address.value=base+'test123';elements.start.onclick();
assert.equal(frame.src,elements.address.value);assert(frame.allowFullscreen);
timeout();assert.match(elements.status.textContent,/15/);
window.reportFailure('HTTP 403');frame.onload();assert.equal(elements.status.textContent,'HTTP 403');
const old=frame;elements.stop.onclick();old.onload();assert.equal(elements.status.textContent,'等待手动加载');
elements.start.onclick();frame.onload();assert.match(elements.status.textContent,/手动确认/);
console.log('PASS explicit start, address restrictions, timeout, error precedence, close and retry');

assert.match(elements.results.textContent,/待人工确认/);
window.probeEvent('enter');window.probeEvent('exit');
elements.pass.onclick();
const previous=frame;
elements.b.onclick();
assert.equal(elements.stop.disabled,true);
assert.equal(elements.address.value,'');
elements.address.value=page+'second/title';elements.address.oninput();elements.start.onclick();
previous.onload();window.reportFailure('HTTP 404',previous.src);
assert.match(elements.status.textContent,/正在请求/);
window.probeEvent('stop');
assert.match(elements.results.textContent,/全屏进入 1 · 退出 1 · 后台关闭 1/);
assert.equal(elements.pass.disabled,true);
elements.start.onclick();frame.onload();elements.fail.onclick();
elements.c.onclick();elements.address.value=base+'third';elements.start.onclick();
window.reportFailure('HTTP 403',frame.src);elements.pass.onclick();
assert.match(elements.results.textContent,/A · 音画正常.*\nB · 手动标记异常.*\nC · HTTP 403/);
assert.doesNotMatch(elements.results.textContent,/xvideos|second|third/);
elements.a.onclick();assert.equal(elements.address.value,base+'test123');
elements.clear.onclick();assert.equal(elements.address.value,'');
assert.equal(elements.results.textContent.match(/未测/g).length,3);
console.log('PASS sample switching, manual results, lifecycle callbacks, reset');
