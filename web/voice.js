"use strict";
(() => {
  const el=id=>$(id), synth=window.speechSynthesis;
  let deviceVoices=[], cloud=null, baseVoices=[], blends=[], audio=null, generated=null, generatedBuffer=null;
  let segments=[], speechRun=0;
  const emotions=["neutral","happy","sad","angry","excited","calm","serious"];
  const rates={neutral:1,happy:1.06,sad:.88,angry:1.08,excited:1.14,calm:.92,serious:.94};
  // Lightweight multilingual cues. Every prediction can be edited.
  const cues=[
    ["angry",/angry|furious|hate|enojad|furios|colère|furieux|怒|生气|憤怒|गुस्सा|arrabbiat|zangad/iu],
    ["sad",/sad|cry|grief|sorry|triste|llor|chagrin|悲|难过|難過|दुख|sadness|piang/iu],
    ["calm",/calm|relax|peaceful|tranquil|calma|paisible|穏やか|平静|शांत|rilass/iu],
    ["excited",/excited|amazing|wow|incredible|emocionad|increíble|incroyable|すごい|太棒|उत्साह|incrível/iu],
    ["happy",/happy|joy|glad|smile|feliz|heureux|嬉しい|开心|खुश|felice|alegre/iu],
    ["serious",/serious|warning|urgent|serio|aviso|attention|注意|警告|गंभीर|avvert/iu]
  ];
  function inferEmotion(text){
    for(const [tag,pattern] of cues)if(pattern.test(text))return tag;
    return /[!！]/u.test(text)?"excited":"neutral";
  }
  function tagScript(){
    const text=el("ttsText").value;
    segments=[];
    let voice="", emotion="", cursor=0;
    function addText(chunk){
      const pieces=(chunk.match(/[^.!?。！？\n]+[.!?。！？]*|[.!?。！？]+/gu)||[]).map(x=>x.trim()).filter(Boolean);
      for(const text of pieces)segments.push({text,emotion:emotion||inferEmotion(text),voice});
    }
    const tags=/\[(neutral|happy|sad|angry|excited|calm|serious|pause:\d+(?:ms|s)|voice:[a-z0-9_,]+)\]/giu;
    for(const match of text.matchAll(tags)){
      addText(text.slice(cursor,match.index));cursor=match.index+match[0].length;
      const tag=match[1].toLowerCase();
      if(emotions.includes(tag))emotion=tag;
      else if(tag.startsWith("voice:"))voice=tag.slice(6);
      else{
        const amount=tag.slice(6), ms=amount.endsWith("ms")?parseInt(amount):parseInt(amount)*1000;
        segments.push({type:"pause",ms:Math.min(5000,ms)});
      }
    }
    addText(text.slice(cursor));
    const root=el("emotionSegments");root.replaceChildren();
    if(!segments.length){const hint=document.createElement("p");hint.className="muted";hint.textContent="Paste a script to see suggested tags.";root.append(hint);return}
    segments.forEach((segment,i)=>{
      const row=document.createElement("div");row.className="emotion-row";
      if(segment.type==="pause"){
        const label=document.createElement("span");label.textContent="Pause";
        const input=document.createElement("input");input.type="number";input.min=0;input.max=5000;input.value=segment.ms;
        input.setAttribute("aria-label","Pause in milliseconds");
        input.onchange=()=>{segment.ms=Math.max(0,Math.min(5000,Number(input.value)||0));input.value=segment.ms;resetAudio()};
        row.append(label,input);root.append(row);return;
      }
      const text=document.createElement("span");text.textContent=segment.text;
      const select=document.createElement("select");select.setAttribute("aria-label","Emotion for sentence "+(i+1));
      for(const tag of emotions)select.append(option(tag,tag[0].toUpperCase()+tag.slice(1)));
      select.value=segment.emotion;select.onchange=()=>{segment.emotion=select.value;stopVoice();resetAudio()};
      row.append(text,select);
      if(cloud && el("ttsEngine").value==="cloud"){
        const speaker=document.createElement("select");speaker.setAttribute("aria-label","Speaker for sentence "+(i+1));
        speaker.append(option("","Project voice"));
        for(const v of cloud.voices)speaker.append(option(v.id,v.id+" · "+v.language));
        speaker.value=segment.voice||"";
        speaker.onchange=()=>{segment.voice=speaker.value;resetAudio()};
        row.append(speaker);
      }
      root.append(row);
    });
  }
  const languageName=code=>{
    try{return new Intl.DisplayNames([navigator.language || "en"],{type:"language"}).of(code)||code}
    catch{return code}
  };
  function message(s){el("ttsStatus").textContent=s}
  function option(value,label){const o=document.createElement("option");o.value=value;o.textContent=label;return o}
  function resetAudio(){
    if(audio){audio.pause();audio=null}
    generated=null;generatedBuffer=null;
    el("ttsDownload").disabled=true;el("ttsAdd").disabled=true;el("ttsShare").disabled=true;el("ttsProduction").disabled=true;
  }
  function stopVoice(){speechRun++;if(synth)synth.cancel();if(audio)audio.pause()}
  function voicesForLanguage(){
    const isCloud=el("ttsEngine").value==="cloud", lang=el("ttsLanguage").value;
    const list=el("ttsVoice");list.replaceChildren();
    const query=el("voiceSearch").value.trim().toLowerCase();
    const style=el("voiceStyle").value;
    el("voiceStyle").disabled=!isCloud;
    if(isCloud){
      for(const v of cloud.voices.filter(v=>v.language===lang && v.name.toLowerCase().includes(query)
        && (style==="all" || (style==="blend"?v.id.includes(","):!v.id.includes(",") && v.id[1]===style))))list.append(option(v.id,v.name));
    }else{
      for(const v of deviceVoices.filter(v=>v.lang.split("-")[0].toLowerCase()===lang && v.name.toLowerCase().includes(query)))
        list.append(option(v.voiceURI,v.name+" · "+v.lang));
    }
    el("voiceDesigner").hidden=!isCloud;
    if(isCloud){
      const a=el("blendA"),b=el("blendB");a.replaceChildren();b.replaceChildren();
      for(const v of baseVoices.filter(v=>v.language===lang)){
        a.append(option(v.id,v.id));b.append(option(v.id,v.id));
      }
      if(b.options.length>1)b.selectedIndex=1;
    }
  }
  function refreshBlends(){
    if(!cloud)return;
    cloud.voices=[...baseVoices,...blends.filter(b=>baseVoices.some(v=>v.id===b.a && v.language===b.language)
      && baseVoices.some(v=>v.id===b.b && v.language===b.language)).map(b=>({
        id:b.a+","+b.b,name:b.name+" · blend",language:b.language
      }))];
  }
  function languages(){
    const isCloud=el("ttsEngine").value==="cloud", list=el("ttsLanguage"), old=list.value;
    list.replaceChildren();
    const codes=isCloud?cloud.languages:[...new Set(deviceVoices.map(v=>v.lang.split("-")[0].toLowerCase()))];
    for(const code of [...codes].sort((a,b)=>languageName(a).localeCompare(languageName(b))))
      list.append(option(code,languageName(code)+" ("+code+")"));
    if(codes.includes(old))list.value=old;
    else if(codes.includes("en"))list.value="en";
    voicesForLanguage();
    if(!isCloud)message(codes.length?"Device voices ready. Available languages depend on your browser and operating system.":"No device voices available yet. Try Chrome or Edge and install system speech voices.");
  }
  function updateDevice(){
    deviceVoices=synth?synth.getVoices():[];
    if(el("ttsEngine").value==="browser")languages();
  }
  if(window.studioSpeech){
    (async()=>{
      for(let attempt=0;attempt<20;attempt++){
        try{
          const result=await window.studioSpeech.voices();
          deviceVoices=result.voices.map(v=>({...v,voiceURI:v.id}));
          if(el("ttsEngine").value==="browser")languages();
          return;
        }catch{await new Promise(r=>setTimeout(r,500))}
      }
      message("Android speech engine is unavailable. Install a system text-to-speech engine.");
    })();
  }else if(synth){synth.addEventListener("voiceschanged",updateDevice);updateDevice()}
  else message("This browser does not support device speech synthesis.");
  // The local server exposes this endpoint only when configured.
  if(["http:","https:"].includes(location.protocol)){
    fetch("/api/tts/config").then(async r=>{
      if(!r.ok){
        if(r.status===500){const e=await r.json().catch(()=>({}));message(e.error||"Cloud voice configuration failed.")}
        return null;
      }
      return r.json();
    }).then(data=>{
      if(data && data.voices?.length && data.languages?.length){
        cloud=data;baseVoices=[...data.voices];
        try{blends=JSON.parse(localStorage.getItem("soundscape-blends")||"[]");if(!Array.isArray(blends))blends=[]}catch{blends=[]}
        refreshBlends();el("ttsEngine").querySelector('[value="cloud"]').disabled=false;
        el("ttsEngine").value="cloud";el("ttsEngine").onchange();
      }
    }).catch(()=>{});
  }
  el("ttsEngine").onchange=()=>{stopVoice();resetAudio();languages();tagScript();if(el("ttsEngine").value==="cloud")message("Kokoro generates audio on your local server. Enter text in the selected language.")};
  el("ttsLanguage").onchange=()=>{stopVoice();resetAudio();voicesForLanguage()};
  el("ttsVoice").onchange=()=>{stopVoice();resetAudio()};
  el("voiceSearch").oninput=()=>{stopVoice();resetAudio();voicesForLanguage()};
  el("voiceStyle").onchange=()=>{stopVoice();resetAudio();voicesForLanguage()};
  el("ttsSpeed").oninput=()=>{stopVoice();resetAudio();el("speedValue").textContent=Number(el("ttsSpeed").value).toFixed(2)+"×"};
  el("ttsVolume").oninput=()=>{stopVoice();resetAudio();el("ttsVolumeValue").textContent=el("ttsVolume").value+"%"};
  el("voiceDesigner").hidden=true;
  el("blendSave").onclick=()=>{
    if(!cloud)return;
    const a=el("blendA").value,b=el("blendB").value,name=el("blendName").value.trim();
    if(!a||!b||a===b||!name){message("Choose two different voices and enter a preset name.");return}
    if(blends.length>=20){message("Delete a blend before saving another.");return}
    const id=a+","+b, language=el("ttsLanguage").value;
    blends=blends.filter(x=>x.a+","+x.b!==id);blends.push({a,b,name,language});
    try{localStorage.setItem("soundscape-blends",JSON.stringify(blends))}catch{message("Browser storage is unavailable.");return}
    refreshBlends();el("voiceSearch").value="";el("voiceStyle").value="all";voicesForLanguage();el("ttsVoice").value=id;
    el("blendName").value="";resetAudio();tagScript();message("Custom blend saved.");
  };
  el("blendDelete").onclick=()=>{
    const id=el("ttsVoice").value;
    if(!id.includes(",")){message("Select a saved blend in the Voice menu first.");return}
    blends=blends.filter(b=>b.a+","+b.b!==id);
    try{localStorage.setItem("soundscape-blends",JSON.stringify(blends))}catch{}
    refreshBlends();voicesForLanguage();resetAudio();tagScript();message("Blend deleted.");
  };
  el("ttsText").oninput=()=>{stopVoice();resetAudio();tagScript()};
  tagScript();
  el("ttsStop").onclick=()=>{stopVoice();if(window.studioSpeech)window.studioSpeech.stop().catch(()=>{});message("Voice stopped.")};
  el("ttsSpeak").onclick=async()=>{
    const text=el("ttsText").value.trim(), isCloud=el("ttsEngine").value==="cloud";
    if(!text){message("Enter a script first.");return}
    if(!el("ttsVoice").value){message("No voice available for this selection.");return}
    if(!segments.some(s=>s.type!=="pause")){message("Add spoken text.");return}
    if(segments.length>200){message("Use at most 200 speech and pause segments per generation.");return}
    const speed=Number(el("ttsSpeed").value), volume=Number(el("ttsVolume").value)/100;
    stopVoice();resetAudio();
    if(!isCloud&&!window.studioSpeech){
      if(!synth){message("Device speech is unavailable.");return}
      const run=++speechRun, voice=deviceVoices.find(v=>v.voiceURI===el("ttsVoice").value);
      const speak=i=>{
        if(run!==speechRun)return;
        if(i>=segments.length){message("Device playback finished.");return}
        if(segments[i].type==="pause"){setTimeout(()=>speak(i+1),segments[i].ms);return}
        const u=new SpeechSynthesisUtterance(segments[i].text);
        u.voice=voice;if(voice)u.lang=voice.lang;u.rate=Math.max(.1,Math.min(10,speed*(rates[segments[i].emotion]||1)));u.volume=volume;
        u.onend=()=>speak(i+1);u.onerror=()=>{if(run===speechRun)message("Device playback failed.")};
        synth.speak(u);
      };
      speak(0);message("Speaking with device voice. Device audio cannot be exported here.");return;
    }
    const button=el("ttsSpeak");button.disabled=true;
    const controls=["ttsEngine","ttsLanguage","ttsVoice","ttsText","ttsSpeed","ttsVolume","voiceSearch"];
    controls.forEach(id=>el(id).disabled=true);
    try{
      if(window.studioSpeech&&!isCloud){
        const run=++speechRun, parts=[], ctx=audioContext(), voice=el("ttsVoice").value;
        message("Generating with Android speech…");
        for(const segment of segments){
          if(run!==speechRun)throw Error("Generation stopped.");
          if(segment.type==="pause"){parts.push({pause:segment.ms});continue}
          const result=await window.studioSpeech.render({text:segment.text,voice,
            rate:Math.max(.5,Math.min(2,speed*(rates[segment.emotion]||1)))});
          const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
          parts.push(await ctx.decodeAudioData(bytes.buffer));
        }
        if(run!==speechRun)throw Error("Generation stopped.");
        const length=parts.reduce((n,p)=>n+(p.pause!==undefined?Math.round(p.pause*ctx.sampleRate/1000):p.length),0);
        if(!length||length>ctx.sampleRate*300)throw Error("Narration exceeds the five-minute limit.");
        const out=ctx.createBuffer(1,length,ctx.sampleRate), dest=out.getChannelData(0);
        let pos=0;
        for(const p of parts){
          if(p.pause!==undefined){pos+=Math.round(p.pause*ctx.sampleRate/1000);continue}
          const data=p.getChannelData(0);for(let i=0;i<data.length;i++)dest[pos+i]=data[i]*volume;
          pos+=p.length;
        }
        generated=wav(out);
      }else{
        message("Generating locally… The first request may download the model.");
        const r=await fetch("/api/tts/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text,segments,speed,volume,voiceId:el("ttsVoice").value,language:el("ttsLanguage").value})});
        if(!r.ok){const err=await r.json().catch(()=>({}));throw Error(err.error||"Generation failed")}
        generated=await r.blob();
      }
      try{generatedBuffer=await audioContext().decodeAudioData(await generated.arrayBuffer())}catch{}
      const url=URL.createObjectURL(generated);
      audio=new Audio(url);
      audio.onended=()=>{URL.revokeObjectURL(url);message("Narration ready to download.")};
      el("ttsDownload").disabled=false;
      el("ttsShare").disabled=false;
      el("ttsProduction").disabled=!(generatedBuffer && generatedBuffer.duration<=300);
      el("ttsAdd").disabled=!(generatedBuffer && generatedBuffer.duration>=.1 && generatedBuffer.duration<=LENGTH);
      message(generatedBuffer && generatedBuffer.duration<=LENGTH?"Narration ready. Add it to the timeline or download WAV.":"Narration ready to download. Timeline clips must be at most 30 seconds.");
      await audio.play().catch(()=>{});
    }catch(e){message(e.message)}
    finally{button.disabled=false;controls.forEach(id=>el(id).disabled=false)}
  };
  el("ttsDownload").onclick=()=>{if(generated)download(generated,"narration.wav")};
  el("ttsProduction").onclick=()=>{
    if(generatedBuffer)window.dispatchEvent(new CustomEvent("soundscape-narration",{detail:generatedBuffer}));
  };
  el("ttsShare").onclick=async()=>{
    if(!generated)return;
    const file=new File([generated],"narration.wav",{type:"audio/wav"});
    if(navigator.canShare?.({files:[file]})){
      try{await navigator.share({files:[file],title:"Soundscape narration"})}
      catch(e){if(e.name!=="AbortError")message("Sharing failed. Download the WAV instead.")}
    }else{download(generated,"narration.wav");message("Sharing is unavailable here. WAV downloaded.")}
  };
  el("ttsAdd").onclick=async()=>{
    if(!generated || !generatedBuffer || generatedBuffer.duration>LENGTH)return;
    const bytes=new Uint8Array(await generated.arrayBuffer());
    let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    const id="voice-"+Date.now()+"-"+Math.floor(Math.random()*100000);
    const sound={id,name:"AI narration",dur:generatedBuffer.duration,audioBuffer:generatedBuffer,audioData:btoa(binary)};
    sounds.push(sound);add(id,3,0);message("Narration added to lane 4. Save the session to keep it.");
  };
})();
