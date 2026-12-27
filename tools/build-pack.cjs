const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname,"..","web","app.js"),"utf8");
const code = source.slice(0,source.indexOf("async function audition")) +
  source.slice(source.indexOf("function wav("),source.indexOf("async function exportMix"));
const sandbox = vm.createContext({Blob,console});
vm.runInContext(code,sandbox);
const sounds = vm.runInContext("sounds",sandbox);
const context = {
  sampleRate:44100,
  createBuffer(channels,length,sampleRate){
    const data=new Float32Array(length);
    return {sampleRate,getChannelData:()=>data};
  }
};
async function build(){
  const dir=path.join(__dirname,"..","dist","starter-pack");
  fs.mkdirSync(dir,{recursive:true});
  for(const sound of sounds){
    sandbox.context=context;sandbox.sound=sound;
    const buffer=vm.runInContext("bufferFor(context,sound)",sandbox);
    sandbox.buffer=buffer;
    const blob=vm.runInContext("wav(buffer)",sandbox);
    fs.writeFileSync(path.join(dir,sound.id+".wav"),Buffer.from(await blob.arrayBuffer()));
  }
  console.log("Exported "+sounds.length+" WAV files to "+dir);
}
build().catch(e=>{console.error(e);process.exitCode=1});
