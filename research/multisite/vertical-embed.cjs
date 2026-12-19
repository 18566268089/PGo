// Executed inside portal.test.cjs's offline mock WebView. Its CSP blocks real frames.
module.exports=async function testVerticalEmbed(wait,ok,click,choose){
 const [ph,ph2]=[...grid.children].map(tile=>tile._pgoItem);
 window.xvBatches={1:[771,772],2:[771,772],3:[772,773]};
 window.xvPageError=null;
 choose('xv');await wait();
 await load('',1,'weekly');await wait();
 const [a,b]=[...grid.children].map(tile=>tile._pgoItem);
 const opens=()=>media.filter(e=>e.action==='open').length,before=opens();
 const frame=()=>stage.querySelector('iframe');
 const next=()=>click('.vWebActions button:last-child');
 const prev=()=>click('.vWebActions button:first-child');
 click('#grid .card');await wait();
 const first=frame();
 click('#minimize');await wait();
 ok(mini&&getComputedStyle(first).pointerEvents==='auto'&&$('#expand').offsetWidth>0&&$('#closeMini').offsetWidth>0&&
  $('#miniBar').scrollWidth<=$('#miniBar').clientWidth+1,'XV mini keeps controls accessible');
 click('#expand');await wait();
 click('#toVerticalBtn');await wait();
 ok(first&&first===frame()&&bodyInWeb(),'XV keeps active frame');
 function bodyInWeb(){return document.body.classList.contains('vWebMode')&&window.pgoVertical.inWebFeed()}
 const top=$('.vTopBar').getBoundingClientRect(),screen=first.getBoundingClientRect(),info=$('.vInfo').getBoundingClientRect();
 ok(top.bottom<=screen.top+1&&screen.bottom<=info.top+1&&info.height>0&&screen.height>150&&
  $('.vWebActions').scrollWidth<=$('.vWebActions').clientWidth+1&&$('.vTopBar').scrollWidth<=innerWidth+1,'XV controls outside frame');
 next();await wait();
 ok(!first.isConnected&&stage.querySelectorAll('iframe').length===1&&currentItem.uid===b.uid,'XV replaces single frame');
 next();await wait();
 ok(currentItem.siteId==='item773'&&page===1&&homeCache.all.length===2,'XV vertical skips repeated page without changing home');
 prev();await wait();
 ok(currentItem.uid===b.uid,'XV vertical previous');
 window.xvFailure(frame().src,'HTTP 404');
 click('.vWebHead button');await wait();
 ok(frame()?.src.endsWith('/embedframe/item772'),'XV vertical retry');
 window.xvBackground();
 ok(!frame()&&stage.textContent.includes('后台停止'),'XV vertical background stops frame');
 click('#stage button');await wait();
 ok(bodyInWeb()&&frame()?.src.endsWith('/embedframe/item772'),'XV vertical foreground manual retry');
 click('.vWebActions button:nth-child(2)');
 ok(window.pgoRecs.isLiked(currentItem.page),'XV vertical like');
 click('.vWebCredits button:last-child');await wait();
 ok(!window.pgoRecs.isLiked(b.page)&&window.pgoRecs.isBlocked(b)&&currentItem.siteId==='item773','XV vertical dislike cancels like and advances');
 window.mobileBack();await wait();
 ok(!bodyInWeb()&&!frame()&&!playing&&!$('#feed').hidden&&sites.get().id==='xv','XV vertical exit');
 window.xvBatches=null;

 const [ep]=sites.get('eporner').normalize({videos:[{id:'same123',title:'EP Demo',url:'https://www.eporner.com/video-same123/demo/'}]});
 portal.setEnabled('ph',false);
 queue.splice(0,queue.length,ph,a,ph2,ep,b);
 click('#queue');await wait();click('#playFirst');await wait();
 ok(currentItem.uid===a.uid&&$('#previousVideo').hidden,'queue skips disabled first item');
 click('#nextVideo');await wait();
 ok(currentItem.uid===ep.uid&&sites.get().id==='xv','queue skips disabled middle item');
 click('#previousVideo');await wait();
 ok(currentItem.uid===a.uid,'queue previous skips disabled item');
 click('#toVerticalBtn');await wait();next();await wait();
 ok(bodyInWeb()&&frame()?.src.endsWith('/embed/same123/')&&$('.vWebHead a').href===currentItem.page&&$('.vAuthorName').hidden,'EP vertical backlink and site boundary');
 next();await wait();
 ok(currentItem.uid===b.uid&&$('.vWebActions button:last-child').disabled&&opens()===before,'mixed vertical queue stops at end without native playback');
 prev();await wait();
 portal.setEnabled('eporner',false);await wait();
 ok(!bodyInWeb()&&!frame()&&!playing&&section==='queue'&&queue.length===5,'disabled source closes frame and preserves queue');
 portal.setEnabled('eporner',true);portal.setEnabled('ph',true);
 click('#dock button:first-child');await wait();choose('eporner');await wait();
 click('#privacy');await wait();
 const n=recent.length;
 window.pgoVertical.openItem(ep);await wait();
 ok(bodyInWeb()&&frame()&&$('.vAuthorName').hidden&&$('.vTitle').textContent.includes('隐藏')&&
  $('.vWebActions button:nth-child(2)').hidden&&recent.length===n,'EP vertical private');
 window.mobileBack();await wait();click('#privacy');await wait();choose('ph');await wait();
};
