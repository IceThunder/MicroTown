import { mulberry32 } from '../core/rng.js';

// A shared noise sample gives each report a short dry crack and a street echo.
export function createEffects() {
  let ctx, noise, master;
  function enable() {
    if (ctx || !window.AudioContext) return;
    ctx = new AudioContext();
    master = ctx.createDynamicsCompressor();
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const samples = noise.getChannelData(0), rng = mulberry32(182);
    for (let i=0;i<samples.length;i++) samples[i] = rng()*2-1;
  }
  function burst(cutoff,volume,length,delay=0) {
    if (!ctx) return;
    const now = ctx.currentTime+delay;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = noise;
    filter.frequency.setValueAtTime(cutoff,now);
    filter.frequency.exponentialRampToValueAtTime(110,now+length);
    gain.gain.setValueAtTime(volume,now);
    gain.gain.exponentialRampToValueAtTime(.001,now+length);
    src.connect(filter).connect(gain).connect(master);
    src.start(now); src.stop(now+length);
  }
  function thump(hz,volume,length,end=36) {
    if (!ctx) return;
    const now = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.setValueAtTime(hz,now);
    osc.frequency.exponentialRampToValueAtTime(end,now+length);
    gain.gain.setValueAtTime(volume,now);
    gain.gain.exponentialRampToValueAtTime(.001,now+length);
    osc.connect(gain).connect(master);
    osc.start(); osc.stop(now+length);
  }
  function fire(id) {
    const duration = [.24,.16,.46][id];
    burst([6900,8500,4200][id],.72,duration);
    burst(1300,.28,duration+.2,.083);
    thump([180,250,125][id],.32,duration);
    if (id===2) { burst(2900,.21,.13,.39); burst(4400,.24,.11,.55); }
  }
  function click() { burst(4100,.22,.09); burst(2200,.17,.08,.12); }
  function blast(frag,dist) {
    const level = 1/(1+dist*.07);
    burst(frag ? 2500 : 7900,1.1*level,frag ? .93 : .28);
    if (frag) thump(145,.65*level,.95);
    else thump(2600,.03*level,.85,2200);
  }
  return { enable,fire,click,blast,burst,thump,dispose() { ctx?.close(); } };
}
