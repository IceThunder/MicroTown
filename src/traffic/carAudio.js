// =====================================================================
//  Procedural Web Audio synthesizer for driveable cars:
//  RPM-tracked engine hum, dual-tone horn, door thud, traffic-police chirp.
//  Zero external files; respects mute state.
// =====================================================================

export function createCarAudio() {
  let ac = null;
  let muted = false, base = 46, loud = 1;   // voice of the current vehicle; loud 0 = no engine (bicycles)
  let running = false;
  let osc1 = null, osc2 = null, filt = null, engGain = null;

  function ensure() {
    if (muted || typeof window === 'undefined') return null;
    if (!ac) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try { ac = new Ctor(); } catch (_) { return null; }
    }
    if (ac.state === 'suspended') {
      try { ac.resume(); } catch (_) {}
    }
    return ac;
  }

  function startEngine() {
    const ctx = ensure();
    if (!ctx || running || loud === 0) return;
    running = true;
    osc1 = ctx.createOscillator();
    osc2 = ctx.createOscillator();
    filt = ctx.createBiquadFilter();
    engGain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.value = 48;
    osc2.frequency.value = 96;

    filt.type = 'lowpass';
    filt.frequency.value = 180;
    filt.Q.value = 1.4;

    engGain.gain.value = 0.001;
    osc1.connect(filt);
    osc2.connect(filt);
    filt.connect(engGain);
    engGain.connect(ctx.destination);

    osc1.start();
    osc2.start();
    engGain.gain.setTargetAtTime(0.032 * loud, ctx.currentTime, 0.12);
  }

  function stopEngine() {
    if (!running) return;
    running = false;
    try {
      const t = ac ? ac.currentTime : 0;
      if (engGain && ac) engGain.gain.setTargetAtTime(0.0001, t, 0.06);
      const o1 = osc1, o2 = osc2;
      setTimeout(() => {
        try { o1 && o1.stop(); o1 && o1.disconnect(); } catch (_) {}
        try { o2 && o2.stop(); o2 && o2.disconnect(); } catch (_) {}
      }, 220);
    } catch (_) {}
    osc1 = osc2 = filt = engGain = null;
  }

  function updateEngine(speedAbs, throttle) {
    if (!running || !ac || muted || !osc1 || !osc2 || !filt || !engGain) return;
    const t = ac.currentTime;
    const norm = Math.min(1, speedAbs / 22);
    const freq = base * (1 + norm * 1.9) + (throttle ? 14 : 0);
    osc1.frequency.setTargetAtTime(freq, t, 0.08);
    osc2.frequency.setTargetAtTime(freq * 1.98, t, 0.08);
    filt.frequency.setTargetAtTime(160 + norm * 320 + (throttle ? 110 : 0), t, 0.08);
    engGain.gain.setTargetAtTime((0.022 + norm * 0.028 + (throttle ? 0.012 : 0)) * loud, t, 0.09);
  }

  function playDoor() {
    const ctx = ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(115, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.14);
  }

  function playHorn() {
    const ctx = ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.065, t + 0.02);
    g.gain.setValueAtTime(0.065, t + 0.24);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    f.connect(g);
    g.connect(ctx.destination);
    for (const hz of [392, 494]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.connect(f);
      o.start(t);
      o.stop(t + 0.36);
    }
  }

  function playPoliceChirp() {
    const ctx = ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(760, t);
    o.frequency.linearRampToValueAtTime(1120, t + 0.11);
    o.frequency.linearRampToValueAtTime(760, t + 0.22);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.27);
  }

  function setMuted(m) {
    muted = !!m;
    if (muted) stopEngine();
  }

  return {
    get muted() { return muted; },
    setMuted,
    /** voice: [idle Hz, loudness] or null for vehicles without an engine */
    setVoice(v) { base = v ? v[0] : 46; loud = v ? v[1] : 0; if (!v) stopEngine(); },
    startEngine,
    stopEngine,
    updateEngine,
    playDoor,
    playHorn,
    playPoliceChirp,
  };
}
