// Executed only by the local test harness. No remote media.
async function generate(){
 const canvas=document.createElement('canvas');
 canvas.width=640;canvas.height=360;
 const ctx=canvas.getContext('2d'),stream=canvas.captureStream(24);
 // Include a silent audio track so the autoplay fixture is not video-only.
 const ac=new AudioContext(),sound=ac.createMediaStreamDestination();
 await ac.resume();
 const source=ac.createConstantSource();source.offset.value=0;source.connect(sound);source.start();
 stream.addTrack(sound.stream.getAudioTracks()[0]);
 const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:360000});
 const chunks=[];
 rec.ondataavailable=e=>chunks.push(e.data);
 const done=new Promise(resolve=>rec.onstop=resolve);
 rec.start();
 const start=performance.now();
 await new Promise(resolve=>{
  function paint(t){
   const s=Math.max(0,(t-start)/1000);
   ctx.fillStyle='#171e2a';ctx.fillRect(0,0,640,360);
   ctx.fillStyle='#ffad58';ctx.fillRect(0,0,640*s/6,8);
   ctx.font='bold 23px sans-serif';ctx.fillText('PGo   /   LOCAL VIDEO',35,52);
   ctx.fillStyle='#e5eef8';ctx.font='bold 55px monospace';ctx.fillText(s.toFixed(2)+' s',35,177);
   ctx.fillStyle='#96e8c4';ctx.beginPath();ctx.arc(450+86*Math.cos(s*Math.PI/3),166+86*Math.sin(s*Math.PI/3),22,0,Math.PI*2);ctx.fill();
   if(s<6)requestAnimationFrame(paint);else resolve();
  }
  requestAnimationFrame(paint);
 });
 rec.stop();await done;stream.getTracks().forEach(t=>t.stop());await ac.close();
 return await new Promise(resolve=>{
  const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks));
 });
}
