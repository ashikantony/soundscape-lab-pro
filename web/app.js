"use strict";
const $ = id => document.getElementById(id);
const sounds = [
  {id:"rain",name:"Rainfall",icon:"☂",dur:5},
  {id:"wind",name:"Soft wind",icon:"≈",dur:5},
  {id:"impact",name:"Low impact",icon:"●",dur:1.2},
  {id:"sweep",name:"Air sweep",icon:"↗",dur:2},
  {id:"click",name:"Interface click",icon:"◆",dur:.35},
  {id:"crackle",name:"Fire crackle",icon:"♨",dur:5},
  {id:"bubble",name:"Water drops",icon:"◉",dur:2.5},
  {id:"pulse",name:"Signal pulse",icon:"◌",dur:1.5}
];
const LENGTH=30, LANES=4;
let clips=[], selected=null, serial=0, ctx=null, playing=[], frame=0, cache=new Map(), preview=null;
const findSound=id=>sounds.find(s=>s.id===id);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function status(s){$("status").textContent=s}
function audioContext(){if(!ctx)ctx=new AudioContext();return ctx}
function bufferFor(context,sound){
  if(sound.audioBuffer)return sound.audioBuffer;
  const key=context.sampleRate+":"+sound.id;
  if(cache.has(key))return cache.get(key);
  const rate=context.sampleRate,n=Math.floor(sound.dur*rate);
  const buffer=context.createBuffer(1,n,rate), data=buffer.getChannelData(0);
  let seed=12345,low=0,slow=0,phase=0,drop=0,dropPhase=0;
  for(let i=0;i<n;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const rand=seed/4294967296, noise=rand*2-1,t=i/rate,p=i/n;
    low+=.035*(noise-low);slow+=.003*(noise-slow);
    let x=0;
    switch(sound.id){
      case "rain":x=(noise-low)*.24+low*.7;break;
      case "wind":x=(low*2+slow*5)*(.65+.35*Math.sin(2*Math.PI*.37*t));break;
      case "impact":x=(Math.sin(2*Math.PI*(55*t+38*(1-Math.exp(-15*t))/15))*.72+noise*Math.exp(-35*t)*.3)*Math.exp(-4*t);break;
      case "sweep":x=(noise-low)*Math.sin(Math.PI*p)*.45;break;
      case "click":x=(Math.sin(2*Math.PI*850*t)+.3*noise)*Math.exp(-35*t)*.48;break;
      case "crackle":if(rand>.998)drop=.8;drop*=.975;x=low*.8+noise*drop;break;
      case "bubble":
        if(rand>.9992){drop=1;dropPhase=0}
        dropPhase+=2*Math.PI*(500+700*drop)/rate; x=Math.sin(dropPhase)*drop*.55;drop*=.9984;break;
      case "pulse":phase+=2*Math.PI*440/rate;x=Math.sin(phase)*Math.exp(-8*(t%.38))*.38;break;
    }
    const fade=Math.min(1,i/(rate*.012),(n-1-i)/(rate*.035));
    data[i]=clamp(x*fade,-.95,.95);
  }
  cache.set(key,buffer);return buffer;
}
async function audition(id){
  const c=audioContext();await c.resume();
  if(preview){try{preview.stop()}catch{}}
  const src=c.createBufferSource();src.buffer=bufferFor(c,findSound(id));src.connect(c.destination);src.start();preview=src;
  status("Previewing "+findSound(id).name);
}
function add(id,lane=0,start=0){
  const s=findSound(id);if(!s)return;
  const clip={key:++serial,id,lane:clamp(lane,0,LANES-1),start:Math.round(clamp(start,0,LENGTH-s.dur)*10)/10,volume:75};
  clips.push(clip);selected=clip.key;render();status("Clip added");
}
function current(){return clips.find(c=>c.key===selected)}
function renderLibrary(){
  $("count").textContent=sounds.length+" sounds";
  for(const s of sounds){
    const el=document.createElement("div");el.className="sound";el.draggable=true;
    el.innerHTML='<span class="icon">'+s.icon+'</span><span class="name">'+s.name+'<small>'+s.dur+' sec</small></span><button title="Preview sound" aria-label="Preview '+s.name+'">▶</button><button title="Add to timeline" aria-label="Add '+s.name+'">+</button>';
    el.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain","sound:"+s.id);e.dataTransfer.effectAllowed="copy"});
    const buttons=el.querySelectorAll("button");
    buttons[0].onclick=()=>audition(s.id).catch(e=>status(e.message));
    buttons[1].onclick=()=>{
      let lane=0,start=0,found=false;
      for(let l=0;l<LANES&&!found;l++)for(let t=0;t<=LENGTH-s.dur;t+=.5){
        if(!clips.some(c=>c.lane===l&&t<c.start+findSound(c.id).dur&&t+s.dur>c.start)){lane=l;start=t;found=true;break}
      }
      if(!found){status("Timeline is full. Move or remove a clip.");return}add(s.id,lane,start);
    };
    $("library").append(el);
  }
}
function render(){
  $("lanes").replaceChildren();
  for(let l=0;l<LANES;l++){
    const lane=document.createElement("div");lane.className="lane";
    lane.innerHTML='<span class="lane-label">Lane '+(l+1)+'</span>';
    lane.ondragover=e=>{e.preventDefault()};
    lane.ondrop=e=>{
      e.preventDefault();const r=lane.getBoundingClientRect(),t=clamp((e.clientX-r.left)/r.width*LENGTH,0,LENGTH);
      const [kind,id]=e.dataTransfer.getData("text/plain").split(":");
      if(kind==="sound")add(id,l,t);
      if(kind==="clip"){
        const c=clips.find(x=>x.key===Number(id));if(!c)return;
        c.lane=l;c.start=Math.round(clamp(t,0,LENGTH-findSound(c.id).dur)*10)/10;selected=c.key;render();
      }
    };
    for(const c of clips.filter(x=>x.lane===l)){
      const s=findSound(c.id),el=document.createElement("button");
      el.className="clip"+(selected===c.key?" selected":"");el.textContent=s.name;
      el.style.left=c.start/LENGTH*100+"%";el.style.width=s.dur/LENGTH*100+"%";
      el.title=s.name+" at "+c.start+" seconds";el.draggable=true;
      el.onclick=()=>{selected=c.key;render()};
      el.ondragstart=e=>e.dataTransfer.setData("text/plain","clip:"+c.key);
      lane.append(el);
    }
    $("lanes").append(lane);
  }
  const c=current();$("empty").hidden=!!c;$("fields").hidden=!c;
  if(c){$("start").max=LENGTH-findSound(c.id).dur;$("start").value=c.start;$("volume").value=c.volume;$("volumeLabel").textContent=c.volume+"%"}
}
function stop(){
  for(const s of playing){try{s.stop()}catch{}}playing=[];
  if(preview){try{preview.stop()}catch{}preview=null}
  cancelAnimationFrame(frame);$("playhead").style.display="none";
}
async function play(){
  stop();if(!clips.length){status("Add a sound first");return}
  const c=audioContext();await c.resume();const begin=c.currentTime+.06;
  let end=0;
  for(const clip of clips){
    const src=c.createBufferSource(),gain=c.createGain();
    src.buffer=bufferFor(c,findSound(clip.id));gain.gain.value=clip.volume/100;
    src.connect(gain).connect(c.destination);src.start(begin+clip.start);playing.push(src);
    end=Math.max(end,clip.start+findSound(clip.id).dur);
  }
  $("playhead").style.display="block";status("Playing mix");
  function tick(){
    const t=Math.max(0,c.currentTime-begin);
    $("playhead").style.left=t/LENGTH*100+"%";
    if(t<end)frame=requestAnimationFrame(tick);else{stop();status("Playback finished")}
  }tick();
}
function download(blob,name){
  if(window.nativeSaveBlob){window.nativeSaveBlob(blob,name);return}
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function wav(buffer){
  const samples=buffer.getChannelData(0),out=new ArrayBuffer(44+samples.length*2),v=new DataView(out);
  function str(pos,s){for(let i=0;i<s.length;i++)v.setUint8(pos+i,s.charCodeAt(i))}
  str(0,"RIFF");v.setUint32(4,36+samples.length*2,true);str(8,"WAVE");str(12,"fmt ");
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,buffer.sampleRate,true);v.setUint32(28,buffer.sampleRate*2,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,"data");v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++){const x=clamp(samples[i],-1,1);v.setInt16(44+i*2,x<0?x*32768:x*32767,true)}
  return new Blob([out],{type:"audio/wav"});
}
async function exportMix(){
  if(!clips.length){status("Add a sound first");return}
  status("Rendering WAV…");
  const end=Math.max(...clips.map(c=>c.start+findSound(c.id).dur)),rate=44100;
  const off=new OfflineAudioContext(1,Math.ceil((end+.05)*rate),rate);
  for(const clip of clips){
    const src=off.createBufferSource(),gain=off.createGain();src.buffer=bufferFor(off,findSound(clip.id));gain.gain.value=clip.volume/100;
    src.connect(gain).connect(off.destination);src.start(clip.start);
  }
  const rendered=await off.startRendering();
  const data=rendered.getChannelData(0);let peak=0;
  for(const x of data)peak=Math.max(peak,Math.abs(x));
  if(peak>.98)for(let i=0;i<data.length;i++)data[i]*=.98/peak;
  download(wav(rendered),"soundscape-mix.wav");status("WAV exported");
}
$("play").onclick=()=>play().catch(e=>status(e.message));
$("stop").onclick=()=>{stop();status("Stopped")};
$("export").onclick=()=>exportMix().catch(e=>status(e.message));
$("clear").onclick=()=>{stop();clips=[];selected=null;render();status("Timeline cleared")};
$("start").onchange=()=>{const c=current();if(!c)return;c.start=Math.round(clamp(Number($("start").value)||0,0,LENGTH-findSound(c.id).dur)*10)/10;render()};
$("volume").oninput=()=>{const c=current();if(c){c.volume=Number($("volume").value);$("volumeLabel").textContent=c.volume+"%"}};
$("remove").onclick=()=>{clips=clips.filter(c=>c.key!==selected);selected=null;render();status("Clip removed")};
$("save").onclick=()=>download(new Blob([JSON.stringify({version:1,clips,voiceAssets:sounds.filter(s=>s.audioData && clips.some(c=>c.id===s.id)).map(s=>({id:s.id,name:s.name,dur:s.dur,audioData:s.audioData}))},null,2)],{type:"application/json"}),"soundscape-session.json");
$("load").onclick=()=>$("file").click();
$("file").onchange=async()=>{
  try{
    const file=$("file").files[0];if(!file)return;
    const obj=JSON.parse(await file.text());
    if(obj.version!==1||!Array.isArray(obj.clips)||obj.clips.length>200)throw Error("Invalid session");
    const assets=[];
    if(obj.voiceAssets!==undefined){
      if(!Array.isArray(obj.voiceAssets)||obj.voiceAssets.length>50)throw Error("Invalid voice assets");
      for(const a of obj.voiceAssets){
        if(!/^voice-[a-zA-Z0-9-]+$/.test(a.id)||typeof a.name!=="string"||typeof a.audioData!=="string"||a.audioData.length>12000000||assets.some(x=>x.id===a.id))throw Error("Invalid voice asset");
        const bytes=Uint8Array.from(atob(a.audioData),ch=>ch.charCodeAt(0));
        const audioBuffer=await audioContext().decodeAudioData(bytes.buffer);
        if(audioBuffer.duration<.1||audioBuffer.duration>30)throw Error("Invalid voice duration");
        assets.push({id:a.id,name:a.name.slice(0,40),dur:audioBuffer.duration,audioData:a.audioData,audioBuffer});
      }
    }
    const next=obj.clips.map(c=>{
      const s=assets.find(a=>a.id===c.id)||findSound(c.id);if(!s||!Number.isFinite(c.start)||!Number.isFinite(c.volume)||!Number.isInteger(c.lane)||c.lane<0||c.lane>=LANES||c.start<0||c.start>LENGTH-s.dur)throw Error("Invalid clip");
      return {key:++serial,id:c.id,lane:c.lane,start:c.start,volume:clamp(c.volume,0,100)};
    });
    stop();for(const a of assets){const i=sounds.findIndex(s=>s.id===a.id);if(i>=0)sounds.splice(i,1);sounds.push(a)}clips=next;selected=null;render();status("Session loaded");
  }catch(e){status("Could not load session: "+e.message)}
  finally{$("file").value=""}
};
$("uploadAudio").onclick=()=>$("audioFile").click();
$("audioFile").onchange=async()=>{
  try{
    const file=$("audioFile").files[0];if(!file)return;
    if(file.size>8000000)throw Error("Choose an audio file under 8 MB.");
    status("Decoding audio locally…");
    const bytes=new Uint8Array(await file.arrayBuffer());
    const audioBuffer=await audioContext().decodeAudioData(bytes.buffer.slice(0));
    if(audioBuffer.duration<.1||audioBuffer.duration>LENGTH)throw Error("Audio must be between 0.1 and 30 seconds.");
    let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const id="voice-upload-"+Date.now()+"-"+(++serial);
    const name=file.name.replace(/\.[^.]+$/,"").slice(0,40)||"Uploaded audio";
    sounds.push({id,name,dur:audioBuffer.duration,audioBuffer,audioData:btoa(binary)});
    add(id,3,0);status("Audio added to lane 4. Select the clip to edit it.");
  }catch(e){status("Upload failed: "+e.message)}
  finally{$("audioFile").value=""}
};
for(let t=0;t<=30;t+=5){const el=document.createElement("span");el.textContent=t+"s";$("ruler").append(el)}
renderLibrary();
add("rain",0,0);add("sweep",1,2);add("impact",2,4);
selected=null;render();status("Example mix loaded");
