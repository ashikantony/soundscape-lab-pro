const test = require("node:test");
const assert = require("node:assert/strict");
const dsp = require("../web/studio-dsp.js");
const rate = 44100;
const tone = Float32Array.from({length:rate},(_,i)=>.3*Math.sin(2*Math.PI*440*i/rate));
test("FFT round trip",()=>{
  const real=Float64Array.from([1,2,3,4,5,6,7,8]), original=real.slice(), imag=new Float64Array(8);
  dsp.fft(real,imag);dsp.fft(real,imag,true);
  real.forEach((x,i)=>assert.ok(Math.abs(x-original[i])<1e-9));
});
test("analysis reports level and pitch class",()=>{
  const result=dsp.analyze(tone,rate);
  assert.ok(result.peak>.29 && result.peak<.31);
  assert.ok(result.rms>.20 && result.rms<.22);
  assert.match(result.key,/^A /);
});
test("processing returns finite samples and expected lengths",()=>{
  for(const data of [dsp.denoise(tone,rate,.5),dsp.gate(tone,rate,.2),
    dsp.gate(tone,rate,.5,true),dsp.pitchShift(tone,rate,7),dsp.stretch([tone],1.25)[0]]) {
    assert.ok(data.every(Number.isFinite));
    assert.ok(data.some(x=>Math.abs(x)>.001));
  }
  assert.equal(dsp.stretch([tone],1.25)[0].length,Math.round(rate*1.25));
  assert.equal(dsp.pitchShift(tone,rate,7).length,rate);
});
test("MIDI export contains a valid header and track",()=>{
  const notes=Array.from({length:13},()=>Array(16).fill(0));notes[0][0]=2;
  const drums=Array.from({length:4},()=>Array(16).fill(false));drums[0][4]=true;
  const bytes=Buffer.from(dsp.midi(notes,drums,120));
  assert.equal(bytes.toString("ascii",0,4),"MThd");
  assert.equal(bytes.toString("ascii",14,18),"MTrk");
  assert.equal(bytes.readUInt32BE(18),bytes.length-22);
  assert.ok(bytes.includes(Buffer.from([0x90,60,100])));
  assert.ok(bytes.includes(Buffer.from([0x99,36,100])));
});
