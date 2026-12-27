/* Local audio analysis and processing. Shared with the Node test suite. */
(function(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StudioDSP = api;
})(globalThis, function() {
  "use strict";
  function fft(real, imag, inverse = false) {
    const n = real.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [real[i], real[j]] = [real[j], real[i]];
        [imag[i], imag[j]] = [imag[j], imag[i]];
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const angle = (inverse ? 2 : -2) * Math.PI / size;
      for (let j = 0; j < size / 2; j++) {
        const wr = Math.cos(angle * j), wi = Math.sin(angle * j);
        for (let i = j; i < n; i += size) {
          const k = i + size / 2;
          const r = real[k] * wr - imag[k] * wi, m = real[k] * wi + imag[k] * wr;
          real[k] = real[i] - r; imag[k] = imag[i] - m;
          real[i] += r; imag[i] += m;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { real[i] /= n; imag[i] /= n; }
  }
  function denoise(input, rate, amount) {
    const size = 2048, hop = 512, pad = size, length = input.length;
    const window = Float64Array.from({length:size}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / size));
    const real = new Float64Array(size), imag = new Float64Array(size);
    const noise = new Float64Array(size / 2 + 1), output = new Float64Array(length + 2 * pad);
    const weights = new Float64Array(output.length);
    function frame(start) {
      for (let i = 0; i < size; i++) {
        real[i] = (input[start + i - pad] || 0) * window[i]; imag[i] = 0;
      }
      fft(real, imag);
    }
    const profiles = Math.max(1, Math.min(24, Math.floor(Math.min(length, rate * .2) / hop)));
    for (let f = 0; f < profiles; f++) {
      frame(pad + f * hop);
      for (let k = 0; k < noise.length; k++) noise[k] += Math.hypot(real[k], imag[k]) / profiles;
    }
    for (let start = 0; start + size <= output.length; start += hop) {
      frame(start);
      for (let k = 0; k <= size / 2; k++) {
        const magnitude = Math.hypot(real[k], imag[k]);
        const gain = Math.max(1 - amount * .95, 1 - amount * 1.7 * noise[k] / (magnitude + 1e-9));
        real[k] *= gain; imag[k] *= gain;
        if (k > 0 && k < size / 2) { real[size-k] *= gain; imag[size-k] *= gain; }
      }
      fft(real, imag, true);
      for (let i = 0; i < size; i++) {
        output[start+i] += real[i] * window[i]; weights[start+i] += window[i] ** 2;
      }
    }
    return Float32Array.from({length}, (_, i) => output[i+pad] / Math.max(1e-8, weights[i+pad]));
  }
  function gate(input, rate, amount, deess = false) {
    const output = new Float32Array(input.length);
    const attack = Math.exp(-1 / (rate * .005)), release = Math.exp(-1 / (rate * .08));
    let envelope = 0, low = 0;
    const coefficient = 1 - Math.exp(-2 * Math.PI * 4500 / rate);
    const threshold = deess ? .035 + .12 * (1 - amount) : .002 + .07 * amount;
    for (let i = 0; i < input.length; i++) {
      const x = input[i]; low += coefficient * (x - low);
      const band = deess ? x - low : x, level = Math.abs(band);
      const smoothing = level > envelope ? attack : release;
      envelope = smoothing * envelope + (1 - smoothing) * level;
      const gain = deess ? Math.min(1, threshold / Math.max(threshold, envelope))
        : Math.min(1, (envelope / threshold) ** 2);
      output[i] = deess ? low + band * gain : x * gain;
    }
    return output;
  }
  // Two crossfaded read heads shift pitch while preserving the clip length.
  function pitchShift(input, rate, semitones) {
    if (Math.abs(semitones) < .01) return Float32Array.from(input);
    const output = new Float32Array(input.length), ratio = 2 ** (semitones / 12);
    const size = Math.max(256, Math.round(rate * .055));
    let phase = 0;
    function read(pos) {
      const a = Math.floor(pos), f = pos - a;
      return (input[a] || 0) * (1-f) + (input[a+1] || 0) * f;
    }
    for (let i = 0; i < input.length; i++) {
      const other = (phase + .5) % 1, w = Math.sin(Math.PI*phase) ** 2;
      output[i] = w * read(i + (phase-.5)*size) +
        (1-w) * read(i + (other-.5)*size);
      phase = (phase + (ratio-1)/size + 1) % 1;
    }
    return output;
  }
  // Windowed overlap-add with a local waveform search for time stretching.
  function stretch(channels, factor) {
    if (Math.abs(factor-1) < .001) return channels.map(x=>Float32Array.from(x));
    const input = channels[0], size = 1024, hop = 256, search = 96;
    const length = Math.max(1, Math.round(input.length*factor));
    const output = channels.map(()=>new Float32Array(length+size));
    const weight = new Float32Array(length+size);
    const win = Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
    for(let pos=0;pos<length;pos+=hop) {
      const expected = Math.min(input.length-1,Math.max(0,Math.round(pos/factor)));
      let best = expected, bestScore = -Infinity;
      if(pos>0) for(let candidate=Math.max(0,expected-search);
        candidate<=Math.min(input.length-1,expected+search);candidate+=4) {
        let cross=0, a=0, b=0;
        for(let j=0;j<size-hop && candidate+j<input.length;j+=8) {
          const w=weight[pos+j]; if(w<.01)continue;
          const x=output[0][pos+j]/w, y=input[candidate+j];
          cross+=x*y;a+=x*x;b+=y*y;
        }
        const score=cross/Math.sqrt(a*b+1e-12)-Math.abs(candidate-expected)*.0001;
        if(score>bestScore){bestScore=score;best=candidate}
      }
      for(let j=0;j<size && pos+j<length+size;j++) {
        const w=win[j];weight[pos+j]+=w;
        for(let c=0;c<channels.length;c++) output[c][pos+j]+=(channels[c][best+j]||0)*w;
      }
    }
    return output.map(ch=>Float32Array.from({length},(_,i)=>ch[i]/Math.max(.001,weight[i])));
  }
  function analyze(samples, rate) {
    const size = 2048, hop = 512, real = new Float64Array(size), imag = new Float64Array(size);
    const chroma = new Float64Array(12), onsets = [];
    let previous = new Float64Array(size / 2), peak = 0, energy = 0;
    for (const x of samples) { peak = Math.max(peak, Math.abs(x)); energy += x*x; }
    for (let start = 0; start + size <= samples.length; start += hop) {
      for (let i = 0; i < size; i++) {
        real[i] = samples[start+i] * (.5 - .5*Math.cos(2*Math.PI*i/size)); imag[i] = 0;
      }
      fft(real, imag);
      let flux = 0;
      for (let k = 1; k < size/2; k++) {
        const mag = Math.hypot(real[k], imag[k]);
        flux += Math.max(0, mag - previous[k]); previous[k] = mag;
        const hz = k * rate / size;
        if (hz >= 65 && hz <= 2000) {
          const note = Math.round(69 + 12*Math.log2(hz/440));
          chroma[((note % 12)+12)%12] += mag;
        }
      }
      onsets.push(flux);
    }
    let bestLag = 0, bestScore = 0;
    for (let lag = Math.ceil(60*rate/(hop*200)); lag <= Math.floor(60*rate/(hop*60)); lag++) {
      let score = 0;
      for (let i = lag; i < onsets.length; i++) score += onsets[i]*onsets[i-lag];
      if (score > bestScore) { bestScore = score; bestLag = lag; }
    }
    const names = ["C","C♯","D","E♭","E","F","F♯","G","A♭","A","B♭","B"];
    const major = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
    const minor = [6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
    let key = "Undetermined", score = -Infinity;
    if (chroma.some(x => x > 0)) for (let root = 0; root < 12; root++) {
      for (const [profile, mode] of [[major,"major"],[minor,"minor"]]) {
        let value = 0;
        for (let i = 0; i < 12; i++) value += chroma[(i+root)%12] * profile[i];
        if (value > score) { score = value; key = names[root] + " " + mode; }
      }
    }
    return {peak, rms: Math.sqrt(energy / Math.max(1, samples.length)),
      bpm: bestLag ? Math.round(60*rate/(hop*bestLag)) : null, key};
  }
  function midi(notes, drums, bpm) {
    const events = [], ticks = 120;
    function note(t, duration, pitch, channel) {
      events.push([t,0x90|channel,pitch,100],[t+duration,0x80|channel,pitch,0]);
    }
    notes.forEach((row,p)=>row.forEach((length,step)=>{
      if(length)note(step*ticks,Math.min(length,16-step)*ticks,60+p,0);
    }));
    const drumPitches=[36,38,42,39];
    drums.forEach((row,p)=>row.forEach((on,step)=>{
      if(on && drumPitches[p])note(step*ticks,60,drumPitches[p],9);
    }));
    events.sort((a,b)=>a[0]-b[0] || (a[1]&0xf0)-(b[1]&0xf0));
    const track=[], tempo=Math.round(60000000/Math.max(40,Math.min(240,bpm)));
    track.push(0,0xff,0x51,3,(tempo>>16)&255,(tempo>>8)&255,tempo&255);
    function variable(value){
      const bytes=[value&127];while((value>>=7)>0)bytes.unshift((value&127)|128);
      track.push(...bytes);
    }
    let last=0;
    for(const [time,status,pitch,velocity] of events){
      variable(time-last);track.push(status,pitch,velocity);last=time;
    }
    track.push(0,0xff,0x2f,0);
    const be32=n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];
    return Uint8Array.from([0x4d,0x54,0x68,0x64,...be32(6),0,0,0,1,1,0xe0,
      0x4d,0x54,0x72,0x6b,...be32(track.length),...track]);
  }
  return {fft, denoise, gate, analyze, pitchShift, stretch, midi};
});
