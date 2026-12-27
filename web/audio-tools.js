"use strict";
(() => {
  const el=id=>$(id), SR=44100, MAX=300, MAX_TRACKS=8;
  let tracks=[], currentTrack=null, currentClip=null, serial=0, selection=[0,0], clipboard=null;
  let undo=[],redo=[],sources=[],animation=0,playing=false,recording=null;
  let autosaveTimer=0, database=null;
  function openStore(){
    return new Promise((resolve,reject)=>{
      if(!window.indexedDB){reject(Error("Storage unavailable"));return}
      const request=indexedDB.open("soundscape-studio",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("projects");
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  function stored(mode,operation){
    return new Promise((resolve,reject)=>{
      const tx=database.transaction("projects",mode),request=operation(tx.objectStore("projects"));
      tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  }
  function scheduleAutosave(){
    clearTimeout(autosaveTimer);
    if(!database)return;
    autosaveTimer=setTimeout(async()=>{
      try{
        if(!tracks.length)return;
        let bytes=0;
        const data=tracks.map(t=>({...t,clips:t.clips.map(c=>{
          bytes+=c.buffer.length*c.buffer.numberOfChannels*4;
          return {...c,buffer:{rate:c.buffer.sampleRate,channels:Array.from(
            {length:c.buffer.numberOfChannels},(_,i)=>c.buffer.getChannelData(i).slice())}};
        })}));
        if(bytes>240000000)throw Error("Project exceeds recovery storage limit.");
        await stored("readwrite",s=>s.put({tracks:data,master:el("masterPreset").value,date:Date.now()},"recovery"));
        el("recoverProject").disabled=false;
        el("recoveryStatus").textContent="Recovery copy saved.";
      }catch(e){el("recoveryStatus").textContent="Recovery save unavailable. Save a project file."}
    },2500);
  }
  openStore().then(async db=>{
    database=db;
    const saved=await stored("readonly",s=>s.get("recovery"));
    el("recoverProject").disabled=!saved;
    if(saved)el("recoveryStatus").textContent="A previous recovery copy is available.";
  }).catch(()=>{el("recoveryStatus").textContent="Recovery storage unavailable."});
  el("recoverProject").onclick=guarded(async()=>{
    if(!database)throw Error("Recovery storage unavailable.");
    const saved=await stored("readonly",s=>s.get("recovery"));
    if(!saved)throw Error("No recovery copy found.");
    const restored=saved.tracks.map(t=>({...t,id:uid(),clips:t.clips.map(c=>{
      const b=audioContext().createBuffer(c.buffer.channels.length,c.buffer.channels[0].length,c.buffer.rate);
      c.buffer.channels.forEach((x,i)=>b.getChannelData(i).set(x));return {...c,id:uid(),buffer:b};
    })}));
    checkpoint();tracks=restored;currentTrack=tracks[0]?.id||null;currentClip=tracks[0]?.clips[0]?.id||null;
    selection=[0,clip()?.buffer.duration||0];
    el("masterPreset").value=["clean","warm","bright","loud"].includes(saved.master)?saved.master:"clean";
    msg("Recovery copy restored.");
  });
  const uid=()=>++serial;
  const msg=s=>el("dawStatus").textContent=s;
  const track=()=>tracks.find(t=>t.id===currentTrack);
  const clip=()=>track()?.clips.find(c=>c.id===currentClip);
  const copyTracks=()=>tracks.map(t=>({...t,clips:t.clips.map(c=>({...c}))}));
  const snapshot=()=>({tracks:copyTracks(),currentTrack,currentClip,selection:[...selection]});
  function checkpoint(){
    undo.push(snapshot());if(undo.length>8)undo.shift();redo=[];stopPlayback();
    scheduleAutosave();
  }
  function restore(s){tracks=s.tracks;currentTrack=s.currentTrack;currentClip=s.currentClip;selection=s.selection;stopPlayback();render()}
  function activeTracks(){const solo=tracks.some(t=>t.solo);return tracks.filter(t=>!t.mute&&(!solo||t.solo))}
  function duration(ts=tracks){return Math.max(0,...ts.flatMap(t=>t.clips.map(c=>c.start+c.buffer.duration)))}
  function makeBuffer(channels,seconds,rate=SR){
    return audioContext().createBuffer(channels,Math.max(1,Math.ceil(seconds*rate)),rate);
  }
  function slice(buf,a,b){
    const first=Math.max(0,Math.floor(a*buf.sampleRate)),last=Math.min(buf.length,Math.ceil(b*buf.sampleRate));
    const out=audioContext().createBuffer(buf.numberOfChannels,Math.max(1,last-first),buf.sampleRate);
    for(let ch=0;ch<buf.numberOfChannels;ch++)out.getChannelData(ch).set(buf.getChannelData(ch).subarray(first,last));
    return out;
  }
  async function concatenate(buffers){
    const length=buffers.reduce((n,b)=>n+b.duration,0);
    if(length>MAX)throw Error("Result exceeds five minutes.");
    const off=new OfflineAudioContext(2,Math.max(1,Math.ceil(length*SR)),SR);
    let time=0;
    for(const b of buffers){const s=off.createBufferSource();s.buffer=b;s.connect(off.destination);s.start(time);time+=b.duration}
    return off.startRendering();
  }
  function addTrack(buffer,name,start=0){
    if(tracks.length>=MAX_TRACKS)throw Error("The studio supports eight tracks.");
    if(start+buffer.duration>MAX)throw Error("Projects are limited to five minutes.");
    const c={id:uid(),name,buffer,start},t={id:uid(),name,volume:1,pan:0,mute:false,solo:false,automation:[],clips:[c]};
    tracks.push(t);currentTrack=t.id;currentClip=c.id;selection=[0,buffer.duration];
  }
  async function mix(ts=activeTracks(),mastering=false){
    const end=duration(ts);if(!end)throw Error("There is no audio to mix.");
    const off=new OfflineAudioContext(2,Math.ceil(end*SR),SR);
    let output=off.destination;
    const preset=mastering?el("masterPreset").value:"clean";
    if(preset!=="clean"){
      const eq=off.createBiquadFilter(),comp=off.createDynamicsCompressor();
      eq.type=preset==="warm"?"lowshelf":"highshelf";
      eq.frequency.value=preset==="warm"?250:3500;
      eq.gain.value=preset==="warm"?2:preset==="bright"?2.5:0;
      comp.threshold.value=preset==="loud"?-20:-14;
      comp.ratio.value=preset==="loud"?4:2;
      eq.connect(comp).connect(off.destination);output=eq;
    }
    for(const t of ts){
      const gain=off.createGain(),pan=off.createStereoPanner();gain.gain.value=t.volume;pan.pan.value=t.pan;
      if(t.automation?.length){
        const points=[...t.automation].sort((a,b)=>a.time-b.time);
        gain.gain.setValueAtTime(t.volume*(points[0].time===0?points[0].level:1),0);
        for(const p of points)if(p.time>0)gain.gain.linearRampToValueAtTime(t.volume*p.level,p.time);
      }
      gain.connect(pan).connect(output);
      for(const c of t.clips){const s=off.createBufferSource();s.buffer=c.buffer;s.connect(gain);s.start(c.start)}
    }
    const result=await off.startRendering();
    let peak=0;for(let ch=0;ch<result.numberOfChannels;ch++)for(const x of result.getChannelData(ch))peak=Math.max(peak,Math.abs(x));
    if(peak>.98)for(let ch=0;ch<result.numberOfChannels;ch++){
      const data=result.getChannelData(ch);for(let i=0;i<data.length;i++)data[i]*=.98/peak;
    }
    return result;
  }
  function wavStereo(buf,float=false){
    const channels=buf.numberOfChannels,n=buf.length,bytesPerSample=float?4:2,bytes=n*channels*bytesPerSample;
    const out=new ArrayBuffer(44+bytes),v=new DataView(out);
    const str=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i))};
    str(0,"RIFF");v.setUint32(4,36+bytes,true);str(8,"WAVE");str(12,"fmt ");v.setUint32(16,16,true);
    v.setUint16(20,float?3:1,true);v.setUint16(22,channels,true);v.setUint32(24,buf.sampleRate,true);
    v.setUint32(28,buf.sampleRate*channels*bytesPerSample,true);v.setUint16(32,channels*bytesPerSample,true);v.setUint16(34,bytesPerSample*8,true);
    str(36,"data");v.setUint32(40,bytes,true);
    const data=Array.from({length:channels},(_,i)=>buf.getChannelData(i));
    let p=44;for(let i=0;i<n;i++)for(let ch=0;ch<channels;ch++){
      const x=data[ch][i];
      if(float)v.setFloat32(p,x,true);
      else{const y=Math.max(-1,Math.min(1,x));v.setInt16(p,y<0?y*32768:y*32767,true)}
      p+=bytesPerSample;
    }
    return new Blob([out],{type:"audio/wav"});
  }
  function select(t,c){
    currentTrack=t.id;currentClip=c.id;selection=[0,c.buffer.duration];render();
  }
  function renderTracks(){
    const root=el("dawTracks");root.replaceChildren();
    if(!tracks.length){const p=document.createElement("p");p.className="muted";p.textContent="Import or record audio, or add a beat track.";root.append(p);return}
    const horizon=Math.min(MAX,Math.max(10,Math.ceil(duration()/10)*10));
    for(const t of tracks){
      const box=document.createElement("div");box.className="daw-track";
      const controls=document.createElement("div");controls.className="track-controls";
      const title=document.createElement("strong");title.textContent=t.name;controls.append(title);
      const remove=document.createElement("button");remove.textContent="Remove track";
      remove.onclick=()=>{checkpoint();tracks=tracks.filter(x=>x.id!==t.id);
        if(currentTrack===t.id){currentTrack=tracks[0]?.id||null;currentClip=tracks[0]?.clips[0]?.id||null;selection=[0,clip()?.buffer.duration||0]}
        render();msg("Track removed.")};controls.append(remove);
      for(const [key,label] of [["mute","Mute"],["solo","Solo"]]){
        const button=document.createElement("button");button.textContent=label;button.setAttribute("aria-pressed",String(t[key]));
        button.className=t[key]?"primary":"";
        button.onclick=()=>{checkpoint();t[key]=!t[key];renderTracks()};controls.append(button);
      }
      for(const [key,label,min,max,step] of [["volume","Vol",0,2,.01],["pan","Pan",-1,1,.01]]){
        const l=document.createElement("label");l.textContent=label;
        const input=document.createElement("input");input.type="range";input.min=min;input.max=max;input.step=step;input.value=t[key];
        input.setAttribute("aria-label",t.name+" "+label);
        input.onpointerdown=()=>checkpoint();
        input.onchange=()=>{t[key]=Number(input.value);scheduleAutosave()};
        input.oninput=()=>{t[key]=Number(input.value)};
        l.append(input);controls.append(l);
      }
      box.append(controls);
      const lane=document.createElement("div");lane.className="track-lane";
      for(const c of t.clips){
        const b=document.createElement("button");b.className="daw-clip"+(c.id===currentClip?" active":"");
        const preview=document.createElement("canvas");preview.width=200;preview.height=34;preview.setAttribute("aria-hidden","true");
        const pen=preview.getContext("2d"),samples=c.buffer.getChannelData(0),stride=samples.length/200;
        pen.fillStyle="#a8f5dc";
        for(let x=0;x<200;x++){
          let peak=0;
          for(let k=0;k<32;k++){
            const index=Math.floor((x+k/32)*stride);
            peak=Math.max(peak,Math.abs(samples[index]||0));
          }
          const h=Math.max(1,Math.min(32,peak*32));pen.fillRect(x,17-h/2,1,h);
        }
        const label=document.createElement("span");label.textContent=c.name;
        b.append(preview,label);
        b.title=c.name+" · "+c.start.toFixed(2)+" s";b.style.left=c.start/horizon*100+"%";
        b.style.width=Math.max(1,c.buffer.duration/horizon*100)+"%";
        let drag=null;
        b.onpointerdown=e=>{drag={x:e.clientX,start:c.start,moved:false};b.setPointerCapture(e.pointerId)};
        b.onpointermove=e=>{
          if(!drag)return;
          const delta=(e.clientX-drag.x)/lane.getBoundingClientRect().width*horizon;
          if(Math.abs(e.clientX-drag.x)>3)drag.moved=true;
          if(drag.moved){
            let pos=drag.start+delta;
            if(el("snapBeat").checked){const beat=60/tempo();pos=Math.round(pos/beat)*beat}
            drag.next=Math.max(0,Math.min(Math.min(MAX,horizon)-c.buffer.duration,pos));
            b.style.left=drag.next/horizon*100+"%";
          }
        };
        b.onpointerup=()=>{
          if(!drag)return;
          if(drag.moved){checkpoint();c.start=drag.next??c.start;currentTrack=t.id;currentClip=c.id;selection=[0,c.buffer.duration];render();msg("Clip moved.")}
          else select(t,c);
          drag=null;
        };
        b.onpointercancel=()=>{drag=null;render()};
        b.onclick=e=>{if(e.detail===0)select(t,c)};
        lane.append(b);
      }
      box.append(lane);root.append(box);
    }
  }
  function drawWave(){
    const canvas=el("waveCanvas"),g=canvas.getContext("2d"),w=canvas.width,h=canvas.height,c=clip();
    g.fillStyle="#0b1019";g.fillRect(0,0,w,h);
    g.strokeStyle="#263547";g.lineWidth=1;
    for(let x=0;x<w;x+=50){g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke()}
    g.beginPath();g.moveTo(0,h/2);g.lineTo(w,h/2);g.stroke();
    if(!c)return;
    const d=c.buffer.duration,a=selection[0]/d*w,b=selection[1]/d*w;
    g.fillStyle="#245b53";g.fillRect(a,0,Math.max(1,b-a),h);
    const channels=Array.from({length:c.buffer.numberOfChannels},(_,i)=>c.buffer.getChannelData(i));
    const stride=Math.max(1,Math.floor(c.buffer.length/w));
    g.strokeStyle="#79e4c6";g.beginPath();
    for(let x=0;x<w;x++){
      let peak=0;const start=Math.floor(x*c.buffer.length/w),end=Math.min(c.buffer.length,start+stride);
      for(const data of channels)for(let i=start;i<end;i+=Math.max(1,Math.floor(stride/100)))peak=Math.max(peak,Math.abs(data[i]));
      g.moveTo(x,h/2-peak*h*.46);g.lineTo(x,h/2+peak*h*.46);
    }g.stroke();
  }
  function updateRange(){
    const c=clip(),d=c?.buffer.duration||0;
    selection=[Math.max(0,Math.min(d,selection[0])),Math.max(0,Math.min(d,selection[1]))];
    if(selection[1]<selection[0])selection.reverse();
    el("selStart").value=selection[0].toFixed(2);el("selEnd").value=selection[1].toFixed(2);
    el("clipPosition").value=(c?.start||0).toFixed(2);
    el("clipTitle").textContent=c?c.name+" · "+d.toFixed(2)+" s":"No clip selected";
    drawWave();
  }
  function renderAutomation(){
    const root=el("autoPoints"),t=track();root.replaceChildren();
    el("autoAdd").disabled=!t;el("autoClear").disabled=!t;
    for(const p of t?.automation||[]){
      const row=document.createElement("div");row.className="toolbar";
      const label=document.createElement("span");label.textContent=p.time.toFixed(2)+" s · "+Math.round(p.level*100)+"%";
      const remove=document.createElement("button");remove.textContent="Remove";
      remove.onclick=()=>{checkpoint();t.automation=t.automation.filter(x=>x!==p);renderAutomation()};
      row.append(label,remove);root.append(row);
    }
  }
  function render(){renderTracks();updateRange();renderAutomation();el("dawUndo").disabled=!undo.length;el("dawRedo").disabled=!redo.length}
  function stopPlayback(){
    playing=false;for(const s of sources){try{s.stop()}catch{}}sources=[];cancelAnimationFrame(animation);
    el("dawTime").textContent="0.00 s";
  }
  async function playBuffer(buf){
    stopPlayback();const ctx=audioContext();await ctx.resume();
    const s=ctx.createBufferSource();s.buffer=buf;s.connect(ctx.destination);s.start();sources=[s];playing=true;
    const begin=ctx.currentTime;
    s.onended=()=>{if(sources.includes(s)){stopPlayback();msg("Playback finished.")}};
    function tick(){if(!playing)return;el("dawTime").textContent=(ctx.currentTime-begin).toFixed(2)+" s";animation=requestAnimationFrame(tick)}
    tick();
  }
  async function importFiles(files){
    for(const f of files){
      if(f.size>30000000)throw Error("Each audio file must be under 30 MB.");
      const b=await audioContext().decodeAudioData(await f.arrayBuffer());
      if(b.duration>MAX)throw Error("Audio must be at most five minutes.");
      if(b.numberOfChannels>2)throw Error("Import mono or stereo audio.");
      checkpoint();addTrack(b,f.name.replace(/\.[^.]+$/,"").slice(0,40)||"Audio");render();
    }msg("Audio imported.");
  }
  function guarded(fn){return async()=>{try{await fn()}catch(e){msg(e.message||"Operation failed")};render()}}
  async function edit(action){
    const c=clip(),t=track();
    if(action==="merge"){
      const b=await mix();checkpoint();tracks=[];addTrack(b,"Merged mix");msg("Audible tracks merged.");return;
    }
    if(!c||!t)throw Error("Select a clip first.");
    const [a,b]=selection,d=c.buffer.duration,has=b-a>.005;
    if(action==="copy"){if(!has)throw Error("Select a range first.");clipboard=slice(c.buffer,a,b);msg("Selection copied.");return}
    if(action==="join"){
      if(t.clips.length<2)throw Error("This track needs at least two clips.");
      const sorted=[...t.clips].sort((x,y)=>x.start-y.start),joined=await concatenate(sorted.map(x=>x.buffer));
      checkpoint();const n={id:uid(),name:t.name+" joined",start:sorted[0].start,buffer:joined};
      t.clips=[n];select(t,n);msg("Track clips joined in order.");return;
    }
    if(action==="paste"){
      if(!clipboard)throw Error("Copy or cut audio first.");
      if(duration()+clipboard.duration>MAX)throw Error("Project would exceed five minutes.");
      checkpoint();const pos=c.start+a,old=c.buffer;
      for(const other of t.clips)if(other.id!==c.id&&other.start>=pos)other.start+=clipboard.duration;
      t.clips=t.clips.filter(x=>x.id!==c.id);
      if(a>.005)t.clips.push({id:uid(),name:c.name,start:c.start,buffer:slice(old,0,a)});
      if(d-a>.005)t.clips.push({id:uid(),name:c.name,start:pos+clipboard.duration,buffer:slice(old,a,d)});
      const n={id:uid(),name:"Pasted audio",start:pos,buffer:clipboard};t.clips.push(n);select(t,n);msg("Audio pasted.");return;
    }
    if(action==="delete"){checkpoint();t.clips=t.clips.filter(x=>x.id!==c.id);currentClip=t.clips[0]?.id||null;selection=[0,t.clips[0]?.buffer.duration||0];msg("Clip deleted.");return}
    if(action==="split"){
      const p=a;if(p<.005||d-p<.005)throw Error("Place the selection start inside the clip.");
      checkpoint();const right={id:uid(),name:c.name,start:c.start+p,buffer:slice(c.buffer,p,d)};
      c.buffer=slice(c.buffer,0,p);t.clips.push(right);select(t,right);msg("Clip split.");return;
    }
    if(!has)throw Error("Select a range first.");
    if(action==="trim"){checkpoint();c.buffer=slice(c.buffer,a,b);c.start+=a;selection=[0,c.buffer.duration];msg("Trimmed to selection.");return}
    if(action==="cut"){
      const pieces=[];if(a>.005)pieces.push(slice(c.buffer,0,a));if(d-b>.005)pieces.push(slice(c.buffer,b,d));
      const result=pieces.length?await concatenate(pieces):null;
      checkpoint();clipboard=slice(c.buffer,a,b);
      if(result)c.buffer=result;else{t.clips=t.clips.filter(x=>x.id!==c.id);currentClip=t.clips[0]?.id||null}
      selection=[0,result?.duration||0];msg("Selection cut to clipboard.");return;
    }
  }
  async function effect(buf,type,amount){
    const n=buf.length,rate=buf.sampleRate,ch=buf.numberOfChannels;
    if(type==="pitch"||type==="stretch"){
      if(buf.duration>30)throw Error("Select up to 30 seconds for pitch or time processing.");
      const channels=Array.from({length:ch},(_,c)=>buf.getChannelData(c));
      const processed=type==="pitch"
        ? channels.map(x=>StudioDSP.pitchShift(x,rate,Math.round((amount-.5)*24)))
        : StudioDSP.stretch(channels,.75+amount*.75);
      const out=audioContext().createBuffer(ch,processed[0].length,rate);
      processed.forEach((x,c)=>out.getChannelData(c).set(x));return out;
    }
    if(["denoise","gate","deess","width","limiter"].includes(type)){
      if(type==="denoise" && buf.duration>30)throw Error("Select up to 30 seconds for spectral noise reduction.");
      const out=audioContext().createBuffer(ch,n,rate);
      for(let c=0;c<ch;c++){
        const src=buf.getChannelData(c),dst=out.getChannelData(c);
        if(type==="denoise")dst.set(StudioDSP.denoise(src,rate,amount));
        else if(type==="gate"||type==="deess")dst.set(StudioDSP.gate(src,rate,amount,type==="deess"));
        else for(let i=0;i<n;i++){
          if(type==="width"&&ch===2){
            const other=buf.getChannelData(1-c)[i],mid=(src[i]+other)/2;
            dst[i]=mid+(src[i]-mid)*amount*2;
          }else if(type==="limiter"){
            const ceiling=1-amount*.4;dst[i]=Math.max(-ceiling,Math.min(ceiling,src[i]));
          }else dst[i]=src[i];
        }
      }return out;
    }
    if(["normalize","reverse","fadein","fadeout","gain","silence","bitcrush"].includes(type)){
      const out=audioContext().createBuffer(ch,n,rate);
      let peak=0;for(let c=0;c<ch;c++)for(const x of buf.getChannelData(c))peak=Math.max(peak,Math.abs(x));
      for(let c=0;c<ch;c++){
        const src=buf.getChannelData(c),dst=out.getChannelData(c);
        for(let i=0;i<n;i++){
          let x=src[i];
          if(type==="reverse")x=src[n-1-i];
          if(type==="normalize")x*=peak?(.98/peak):1;
          if(type==="gain")x*=amount*2;
          if(type==="silence")x=0;
          if(type==="bitcrush"){const levels=Math.pow(2,Math.round(2+(1-amount)*14));x=Math.round(x*levels)/levels}
          if(type==="fadein")x*=Math.min(1,i/Math.max(1,n*amount));
          if(type==="fadeout")x*=Math.min(1,(n-1-i)/Math.max(1,n*amount));
          dst[i]=x;
        }
      }return out;
    }
    const speed=type==="rate"?.5+amount*1.5:1;
    const off=new OfflineAudioContext(ch,Math.max(1,Math.ceil(n/speed)),rate);
    const src=off.createBufferSource();src.buffer=buf;src.playbackRate.value=speed;
    if(["lowpass","highpass","eq"].includes(type)){
      const f=off.createBiquadFilter();f.type=type==="eq"?"peaking":type;
      f.frequency.value=type==="eq"?2500:type==="lowpass"?200+amount*18000:20+amount*1800;
      if(type==="eq"){f.Q.value=1;f.gain.value=(amount-.5)*24}
      src.connect(f).connect(off.destination);
    }else if(type==="compressor"){
      const f=off.createDynamicsCompressor();f.threshold.value=-8-amount*35;f.ratio.value=2+amount*10;
      src.connect(f).connect(off.destination);
    }else if(type==="tremolo"){
      const gain=off.createGain(),lfo=off.createOscillator(),depth=off.createGain();
      gain.gain.value=1-amount/2;depth.gain.value=amount/2;lfo.frequency.value=1+amount*14;
      lfo.connect(depth).connect(gain.gain);src.connect(gain).connect(off.destination);lfo.start();
    }else if(type==="distortion"){
      const shaper=off.createWaveShaper(),curve=new Float32Array(2048),drive=1+amount*30;
      for(let i=0;i<curve.length;i++)curve[i]=Math.tanh((i*2/(curve.length-1)-1)*drive)/Math.tanh(drive);
      shaper.curve=curve;shaper.oversample="4x";src.connect(shaper).connect(off.destination);
    }else if(type==="echo"||type==="chorus"||type==="flanger"){
      const dry=off.createGain(),wet=off.createGain(),delay=off.createDelay(2);
      dry.gain.value=1;wet.gain.value=amount*.7;delay.delayTime.value=type==="echo"?.28:type==="flanger"?.005:.018;
      src.connect(dry).connect(off.destination);src.connect(delay).connect(wet).connect(off.destination);
      if(type==="echo"||type==="flanger"){const fb=off.createGain();fb.gain.value=amount*.5;delay.connect(fb).connect(delay)}
      else{
        const lfo=off.createOscillator(),depth=off.createGain();lfo.frequency.value=.7;
        depth.gain.value=.002+amount*.006;lfo.connect(depth).connect(delay.delayTime);lfo.start();
      }
    }else if(type==="reverb"){
      const conv=off.createConvolver(),wet=off.createGain();
      const len=Math.floor(rate*(.3+amount*2)),imp=off.createBuffer(ch,len,rate);
      let seed=42;
      for(let c=0;c<ch;c++){const d=imp.getChannelData(c);for(let i=0;i<len;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;d[i]=(seed/2147483648-1)*Math.pow(1-i/len,3);
      }}
      conv.buffer=imp;wet.gain.value=amount*.7;
      src.connect(off.destination);src.connect(conv).connect(wet).connect(off.destination);
    }else src.connect(off.destination);
    src.start();return off.startRendering();
  }
  async function applyEffects(chain){
    const c=clip();if(!c)throw Error("Select a clip first.");
    const [a,b]=selection,d=c.buffer.duration;
    if(b-a<.005)throw Error("Select a waveform range first.");
    let middle=slice(c.buffer,a,b);
    for(const [type,amount] of chain)middle=await effect(middle,type,amount);
    const parts=[];if(a>.005)parts.push(slice(c.buffer,0,a));parts.push(middle);
    if(d-b>.005)parts.push(slice(c.buffer,b,d));
    const result=await concatenate(parts);
    if(c.start+result.duration>MAX)throw Error("Effect would exceed the project limit.");
    checkpoint();c.buffer=result;selection=[a,a+middle.duration];msg("Effect applied to selection.");
  }
  el("toggleTools").onclick=()=>{
    const hidden=el("dawBody").classList.toggle("tools-hidden");
    el("toggleTools").setAttribute("aria-expanded",String(!hidden));
  };
  el("dawImport").onclick=()=>el("dawFiles").click();
  el("dawSoundboard").onclick=guarded(async()=>{
    if(!clips.length)throw Error("Add sounds to the soundboard timeline first.");
    const end=Math.max(...clips.map(c=>c.start+findSound(c.id).dur));
    const off=new OfflineAudioContext(2,Math.ceil((end+.05)*SR),SR);
    for(const c of clips){
      const src=off.createBufferSource(),gain=off.createGain();
      src.buffer=bufferFor(off,findSound(c.id));gain.gain.value=c.volume/100;
      src.connect(gain).connect(off.destination);src.start(c.start);
    }
    const b=await off.startRendering();checkpoint();addTrack(b,"Soundboard mix");msg("Soundboard mix added.");
  });
  window.addEventListener("soundscape-narration",e=>{
    try{checkpoint();addTrack(e.detail,"AI narration");render();msg("Narration added.")}
    catch(err){msg(err.message)}
  });
  el("dawFiles").onchange=guarded(async()=>{
    try{await importFiles(el("dawFiles").files)}finally{el("dawFiles").value=""}
  });
  document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=guarded(()=>edit(b.dataset.edit)));
  document.querySelectorAll("[data-preset]").forEach(b=>b.onclick=guarded(()=>{
    const presets={vocal:[["highpass",.08],["eq",.65],["compressor",.45]],
      space:[["echo",.4],["reverb",.5]],pulse:[["tremolo",.7]],
      podcast:[["highpass",.05],["gate",.18],["deess",.6],["compressor",.35]],
      telephone:[["highpass",.2],["lowpass",.18],["compressor",.3]],
      wide:[["width",.75]]};
    return applyEffects(presets[b.dataset.preset]);
  }));
  function showFxAmount(){
    const value=Number(el("fxAmount").value),type=el("fxType").value;
    el("fxValue").textContent=type==="pitch"?(Math.round((value/100-.5)*24)+" semitones"):
      type==="stretch"?(.75+value/100*.75).toFixed(2)+"× duration":value+"%";
  }
  el("fxAmount").oninput=showFxAmount;el("fxType").onchange=showFxAmount;
  el("applyFx").onclick=guarded(()=>applyEffects([[el("fxType").value,Number(el("fxAmount").value)/100]]));
  el("analyzeClip").onclick=guarded(()=>{
    const c=clip();if(!c)throw Error("Select a clip first.");
    const [a,b]=selection,buf=b-a>.01?slice(c.buffer,a,Math.min(b,a+30)):slice(c.buffer,0,Math.min(30,c.buffer.duration));
    const result=StudioDSP.analyze(buf.getChannelData(0),buf.sampleRate);
    const db=x=>x>0?(20*Math.log10(x)).toFixed(1)+" dBFS":"−∞ dBFS";
    el("analysisResult").textContent="Peak "+db(result.peak)+" · RMS "+db(result.rms)+" · Estimated tempo "+
      (result.bpm?result.bpm+" BPM":"undetermined")+" · Estimated key "+result.key;
    msg("Analysis complete.");
  });
  el("dawUndo").onclick=guarded(()=>{if(undo.length){redo.push(snapshot());restore(undo.pop());msg("Undone.")}});
  el("dawRedo").onclick=guarded(()=>{if(redo.length){undo.push(snapshot());restore(redo.pop());msg("Redone.")}});
  for(const id of ["selStart","selEnd"])el(id).onchange=()=>{
    selection=[Number(el("selStart").value)||0,Number(el("selEnd").value)||0];updateRange();
  };
  el("clipPosition").onchange=guarded(()=>{
    const c=clip();if(!c)return;
    const pos=Math.max(0,Number(el("clipPosition").value)||0);
    if(pos+c.buffer.duration>MAX)throw Error("Clip exceeds the project limit.");
    checkpoint();c.start=pos;msg("Clip moved.");
  });
  let anchor=null;
  function waveTime(e){
    const r=el("waveCanvas").getBoundingClientRect();
    return Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*(clip()?.buffer.duration||0);
  }
  el("waveCanvas").onpointerdown=e=>{
    if(!clip())return;anchor=waveTime(e);selection=[anchor,anchor];
    el("waveCanvas").setPointerCapture(e.pointerId);updateRange();
  };
  el("waveCanvas").onpointermove=e=>{
    if(anchor===null)return;const t=waveTime(e);selection=[Math.min(anchor,t),Math.max(anchor,t)];updateRange();
  };
  el("waveCanvas").onpointerup=el("waveCanvas").onpointercancel=()=>{anchor=null};
  el("dawPlay").onclick=guarded(async()=>{
    stop();const b=await mix(activeTracks(),true);await playBuffer(b);msg("Playing multitrack mix.");
  });
  el("dawStop").onclick=()=>{stopPlayback();msg("Stopped.")};
  el("playSelection").onclick=guarded(async()=>{
    const c=clip();if(!c||selection[1]-selection[0]<.005)throw Error("Select a waveform range first.");
    await playBuffer(slice(c.buffer,selection[0],selection[1]));msg("Playing selection.");
  });
  el("autoAdd").onclick=guarded(()=>{
    const t=track();if(!t)throw Error("Select a track first.");
    const time=Number(el("autoTime").value),level=Number(el("autoLevel").value)/100;
    if(!Number.isFinite(time)||time<0||time>MAX||!Number.isFinite(level)||level<0||level>2)throw Error("Invalid automation point.");
    checkpoint();t.automation=[...(t.automation||[]).filter(p=>p.time!==time),{time,level}].sort((a,b)=>a.time-b.time);
    msg("Volume automation point added.");
  });
  el("autoClear").onclick=guarded(()=>{const t=track();if(t){checkpoint();t.automation=[];msg("Automation cleared.")}});
  el("dawExport").onclick=guarded(async()=>{const b=await mix(activeTracks(),true);download(wavStereo(b),"soundscape-production.wav");msg("Mix exported.")});
  el("masterPreset").onchange=scheduleAutosave;
  el("exportTrack").onclick=guarded(async()=>{
    const t=track();if(!t)throw Error("Select a track first.");
    const b=await mix([t]);download(wavStereo(b),"soundscape-track-"+t.id+".wav");msg("Selected track exported.");
  });
  el("recordAudio").onclick=guarded(async()=>{
    if(recording){recording.stop();return}
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("Microphone recording requires a supported browser on localhost or HTTPS.");
    if(tracks.length>=MAX_TRACKS)throw Error("The studio supports eight tracks.");
    const stream=await navigator.mediaDevices.getUserMedia({audio:true}),chunks=[];
    try{recording=new MediaRecorder(stream)}catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
    const rec=recording;rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    rec.onstop=async()=>{
      stream.getTracks().forEach(t=>t.stop());recording=null;el("recordAudio").textContent="● Record mic";
      try{
        const b=await audioContext().decodeAudioData(await new Blob(chunks,{type:rec.mimeType}).arrayBuffer());
        if(b.duration>MAX)throw Error("Recording exceeds five minutes.");
        checkpoint();addTrack(b,"Microphone");render();msg("Recording added.");
      }catch(e){msg(e.message)}
    };
    rec.start();el("recordAudio").textContent="■ Finish recording";msg("Recording microphone.");
  });
  async function encodeBuffer(buffer){
    const bytes=new Uint8Array(await wavStereo(buffer,true).arrayBuffer());let binary="";
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(binary);
  }
  async function exportProject(){
    const estimate=tracks.flatMap(t=>t.clips).reduce((n,c)=>n+c.buffer.length*c.buffer.numberOfChannels*4*4/3+1000,0);
    if(estimate>240000000)throw Error("Project is too large to save as JSON. Export a mix or shorten the clips.");
    const saved=[];
    for(const t of tracks){
      const clips=[];
      for(const c of t.clips)clips.push({name:c.name,start:c.start,audio:await encodeBuffer(c.buffer)});
      saved.push({name:t.name,volume:t.volume,pan:t.pan,mute:t.mute,solo:t.solo,automation:t.automation||[],clips});
    }
    return {version:1,tracks:saved,beat:steps,bpm:tempo(),notes,master:el("masterPreset").value,wave:el("synthWave").value,vibrato:Number(el("synthVibrato").value)};
  }
  el("dawSave").onclick=guarded(async()=>{
    download(new Blob([JSON.stringify(await exportProject())],{type:"application/json"}),"soundscape-production.json");
    msg("Project saved with embedded audio.");
  });
  el("dawLoad").onclick=()=>el("dawProject").click();
  async function restoreProject(p){
      if(p.version!==1||!Array.isArray(p.tracks)||p.tracks.length>MAX_TRACKS)throw Error("Invalid project.");
      const loaded=[];
      for(const t of p.tracks){
        if(!Array.isArray(t.clips)||t.clips.length>100)throw Error("Invalid track.");
        const clips=[];
        for(const c of t.clips){
          if(typeof c.audio!=="string"||!Number.isFinite(c.start)||c.start<0)throw Error("Invalid clip.");
          const bytes=Uint8Array.from(atob(c.audio),x=>x.charCodeAt(0));
          const buffer=await audioContext().decodeAudioData(bytes.buffer);
          if(c.start+buffer.duration>MAX+.01)throw Error("Clip exceeds project limit.");
          clips.push({id:uid(),name:String(c.name||"Audio").slice(0,40),start:c.start,buffer});
        }
        loaded.push({id:uid(),name:String(t.name||"Track").slice(0,40),clips,
          volume:Math.max(0,Math.min(2,Number(t.volume)||0)),pan:Math.max(-1,Math.min(1,Number(t.pan)||0)),
          mute:!!t.mute,solo:!!t.solo,automation:Array.isArray(t.automation)?t.automation.slice(0,100)
            .filter(p=>Number.isFinite(p.time)&&p.time>=0&&p.time<=MAX&&Number.isFinite(p.level)&&p.level>=0&&p.level<=2)
            .sort((a,b)=>a.time-b.time):[]});
      }
      checkpoint();tracks=loaded;currentTrack=tracks[0]?.id||null;currentClip=tracks[0]?.clips[0]?.id||null;
      selection=[0,clip()?.buffer.duration||0];
      if(Array.isArray(p.beat)&&p.beat.length===4&&p.beat.every(r=>Array.isArray(r)&&r.length===16))
        steps=p.beat.map(r=>r.map(Boolean));
      if(Number.isFinite(p.bpm))el("bpm").value=Math.max(40,Math.min(240,p.bpm));
      if(Array.isArray(p.notes)&&p.notes.length===13&&p.notes.every(r=>Array.isArray(r)&&r.length===16&&r.every(n=>[0,1,2,4].includes(n))))notes=p.notes;
      if(["sine","triangle","square"].includes(p.wave))el("synthWave").value=p.wave;
      el("masterPreset").value=["clean","warm","bright","loud"].includes(p.master)?p.master:"clean";
      if(Number.isFinite(p.vibrato))el("synthVibrato").value=Math.max(0,Math.min(100,p.vibrato));
      el("vibratoValue").textContent=el("synthVibrato").value+"%";renderPiano();
      renderBeat();msg("Project loaded.");
  }
  el("dawProject").onchange=guarded(async()=>{
    try{
      const f=el("dawProject").files[0];if(!f)return;
      if(f.size>250000000)throw Error("Project file must be under 250 MB.");
      await restoreProject(JSON.parse(await f.text()));
    }finally{el("dawProject").value=""}
  });
  window.soundscapeProjects={export:exportProject,load:async p=>{await restoreProject(p);render()}};
  const drumNames=["Kick","Snare","Hat","Clap"];
  let steps=drumNames.map(()=>Array(16).fill(false));
  function tempo(){return Math.max(40,Math.min(240,Number(el("bpm").value)||100))}
  function renderBeat(){
    const root=el("beatGrid");root.replaceChildren();
    steps.forEach((row,r)=>{
      const line=document.createElement("div");line.className="beat-row";
      const name=document.createElement("span");name.textContent=drumNames[r];line.append(name);
      row.forEach((on,i)=>{
        const b=document.createElement("button");b.className=on?"on":"";
        b.setAttribute("aria-label",drumNames[r]+" step "+(i+1));b.setAttribute("aria-pressed",String(on));
        b.onclick=()=>{steps[r][i]=!steps[r][i];renderBeat()};line.append(b);
      });root.append(line);
    });
  }
  function beatBuffer(){
    const step=60/tempo()/4,buf=makeBuffer(1,step*16+.25),data=buf.getChannelData(0);
    let seed=4231;
    for(let r=0;r<4;r++)for(let k=0;k<16;k++)if(steps[r][k]){
      const start=Math.floor(k*step*SR),len=Math.min(data.length-start,Math.floor(SR*[.24,.18,.06,.16][r]));
      let phase=0,last=0;
      for(let i=0;i<len;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/2147483648-1,t=i/SR;
        const high=noise-last;last=noise;
        let x=0;
        if(r===0){phase+=2*Math.PI*(48+95*Math.exp(-35*t))/SR;x=Math.sin(phase)*Math.exp(-19*t)*.8}
        if(r===1)x=(noise*.65+Math.sin(2*Math.PI*170*t)*.25)*Math.exp(-26*t);
        if(r===2)x=high*.24*Math.exp(-65*t);
        if(r===3)x=noise*.55*Math.exp(-25*t)*(.5+.5*Math.cos(2*Math.PI*75*t));
        data[start+i]+=x*Math.min(1,i/30,(len-1-i)/100);
      }
    }return buf;
  }
  function hasBeat(){if(!steps.some(r=>r.some(Boolean)))throw Error("Select some beat steps first.")}
  el("beatPreview").onclick=guarded(async()=>{hasBeat();await playBuffer(beatBuffer());msg("Previewing beat.")});
  el("beatAdd").onclick=guarded(()=>{hasBeat();checkpoint();addTrack(beatBuffer(),"Beat · "+tempo()+" BPM");msg("Beat added as an audio track.")});
  el("beatClear").onclick=()=>{steps=drumNames.map(()=>Array(16).fill(false));renderBeat()};
  const pitchNames=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B","C"];
  let notes=Array.from({length:13},()=>Array(16).fill(0));
  function renderPiano(){
    const root=el("pianoRoll");root.replaceChildren();
    for(let r=12;r>=0;r--){
      const row=document.createElement("div");row.className="piano-row"+(pitchNames[r].includes("♯")?" accidental":"");
      const label=document.createElement("span");label.textContent=pitchNames[r]+(r===12?"5":"4");row.append(label);
      for(let k=0;k<16;k++){
        const b=document.createElement("button");b.className=notes[r][k]?"on":"";
        b.setAttribute("aria-label",label.textContent+" step "+(k+1));b.setAttribute("aria-pressed",String(!!notes[r][k]));
        if(notes[r][k])b.title=notes[r][k]+" step note";
        b.onclick=()=>{notes[r][k]=notes[r][k]?0:Number(el("synthLength").value);renderPiano()};row.append(b);
      }root.append(row);
    }
  }
  async function synthBuffer(){
    if(!notes.some(r=>r.some(Boolean)))throw Error("Select notes on the piano roll first.");
    const step=60/tempo()/4,off=new OfflineAudioContext(1,Math.ceil((step*20+.2)*SR),SR);
    const vibrato=Number(el("synthVibrato").value)/100,wave=el("synthWave").value;
    for(let r=0;r<13;r++)for(let k=0;k<16;k++)if(notes[r][k]){
      const start=k*step,end=start+notes[r][k]*step,osc=off.createOscillator(),env=off.createGain();
      osc.type=wave;osc.frequency.value=440*Math.pow(2,(60+r-69)/12);
      const attack=Math.min(.015,(end-start)/3),release=.07;
      env.gain.setValueAtTime(0,start);env.gain.linearRampToValueAtTime(.13,start+attack);
      env.gain.setValueAtTime(.10,end);env.gain.linearRampToValueAtTime(0,end+release);
      osc.connect(env).connect(off.destination);
      if(vibrato){
        const lfo=off.createOscillator(),depth=off.createGain();lfo.frequency.value=5;
        depth.gain.value=vibrato*35;lfo.connect(depth).connect(osc.detune);
        lfo.start(start);lfo.stop(end+release);
      }
      osc.start(start);osc.stop(end+release);
    }
    const buf=await off.startRendering();
    const data=buf.getChannelData(0);let peak=0;for(const x of data)peak=Math.max(peak,Math.abs(x));
    if(peak>.98)for(let i=0;i<data.length;i++)data[i]*=.98/peak;
    return buf;
  }
  el("synthVibrato").oninput=()=>el("vibratoValue").textContent=el("synthVibrato").value+"%";
  el("synthPreview").onclick=guarded(async()=>{await playBuffer(await synthBuffer());msg("Previewing synth.")});
  el("synthAdd").onclick=guarded(async()=>{const b=await synthBuffer();checkpoint();addTrack(b,"Synth · "+tempo()+" BPM");msg("Synth added as an audio track.")});
  el("synthClear").onclick=()=>{notes=Array.from({length:13},()=>Array(16).fill(0));renderPiano()};
  el("exportMidi").onclick=()=>{
    download(new Blob([StudioDSP.midi(notes,steps,tempo())],{type:"audio/midi"}),"soundscape-pattern.mid");
    msg("MIDI pattern exported.");
  };
  document.addEventListener("keydown",e=>{
    if(document.querySelector('[data-view="production"]').hidden ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable)return;
    let action=null;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z")action=e.shiftKey?"dawRedo":"dawUndo";
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y")action="dawRedo";
    else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s")action="dawSave";
    else if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==="s"){
      e.preventDefault();guarded(()=>edit("split"))();return;
    }else if(e.code==="Space" && !/^(BUTTON|A)$/.test(e.target.tagName))action=playing?"dawStop":"dawPlay";
    if(action){e.preventDefault();el(action).click()}
  });
  renderBeat();renderPiano();render();
})();
