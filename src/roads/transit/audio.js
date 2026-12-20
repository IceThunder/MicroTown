// Procedural Web Audio soundscape for LRT & Metro waiting, doors, and riding.
// Zero external audio files; safely degrades to a no-op if Web Audio is unavailable.

export function createTransitAudio() {
  let ac = null;
  let muted = false;
  let humOsc = null;
  let humOsc2 = null;
  let humGain = null;
  let humFilter = null;
  let clickTimer = 0;

  function ensureContext() {
    if (muted) return null;
    if (ac) {
      if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
      }
      return ac;
    }
    const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!Ctor) return null;
    try {
      ac = new Ctor();
      return ac;
    } catch {
      return null;
    }
  }

  function tone(freq, startOffset, dur, gainPeak, type = 'sine') {
    const c = ensureContext();
    if (!c) return;
    try {
      const now = c.currentTime + startOffset;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    } catch {
      // Ignore autoplay blocks
    }
  }

  function playArrivalChime(isMetro = false) {
    if (muted) return;
    if (isMetro) {
      // Metro: calm 3-note chime (C5 -> E5 -> G5)
      tone(523.25, 0.00, 0.34, 0.075, 'triangle');
      tone(659.25, 0.16, 0.34, 0.075, 'triangle');
      tone(783.99, 0.32, 0.50, 0.085, 'sine');
    } else {
      // LRT: bright 2-note chime (E5 -> A5)
      tone(659.25, 0.00, 0.32, 0.075, 'sine');
      tone(880.00, 0.18, 0.48, 0.080, 'sine');
    }
  }

  function playDoorCloseBeep() {
    if (muted) return;
    tone(988, 0.00, 0.14, 0.055, 'sine');
    tone(988, 0.22, 0.14, 0.055, 'sine');
    tone(988, 0.44, 0.16, 0.055, 'sine');
  }

  function playDoorSlide() {
    const c = ensureContext();
    if (!c) return;
    try {
      const dur = 0.65;
      const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
      const data = buf.getChannelData(0);
      // Deterministic lightweight noise via linear congruential generator
      let s = 1357911;
      for (let i = 0; i < data.length; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        data[i] = (s / 4294967296) * 2 - 1;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(900, c.currentTime);
      filter.Q.setValueAtTime(1.8, c.currentTime);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(0.032, c.currentTime + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(c.destination);
      src.start();
    } catch {
      // Ignore autoplay blocks
    }
  }

  function playRailJoint(isMetro) {
    const c = ensureContext();
    if (!c) return;
    try {
      const now = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isMetro ? 72 : 88, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.07);
      g.gain.setValueAtTime(isMetro ? 0.045 : 0.030, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {
      // Ignore
    }
  }

  function ensureHum() {
    const c = ensureContext();
    if (!c) return false;
    if (humGain) return true;
    try {
      humOsc = c.createOscillator();
      humOsc2 = c.createOscillator();
      humFilter = c.createBiquadFilter();
      humGain = c.createGain();

      humOsc.type = 'sawtooth';
      humOsc2.type = 'sine';
      humOsc.frequency.value = 55;
      humOsc2.frequency.value = 110;

      humFilter.type = 'lowpass';
      humFilter.frequency.value = 180;

      humGain.gain.value = 0.0001;

      humOsc.connect(humFilter);
      humOsc2.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(c.destination);

      humOsc.start();
      humOsc2.start();
      return true;
    } catch {
      return false;
    }
  }

  function updateRideHum(speed, active, isMetro, dt) {
    if (!active || muted || speed < 0.3) {
      if (humGain && ac) {
        humGain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.12);
      }
      clickTimer = 0;
      return;
    }
    if (!ensureHum() || !ac) return;
    const norm = Math.min(1, speed / 18);
    const baseFreq = isMetro ? (48 + norm * 110) : (60 + norm * 145);
    humOsc.frequency.setTargetAtTime(baseFreq, ac.currentTime, 0.08);
    humOsc2.frequency.setTargetAtTime(baseFreq * 2.02, ac.currentTime, 0.08);
    humFilter.frequency.setTargetAtTime(isMetro ? (140 + norm * 240) : (180 + norm * 320), ac.currentTime, 0.08);
    const targetGain = (isMetro ? 0.034 : 0.022) * (0.25 + 0.75 * norm);
    humGain.gain.setTargetAtTime(targetGain, ac.currentTime, 0.1);

    // Subtle rhythmic rail joint pulse every ~25 m
    if (speed > 3.5) {
      clickTimer += speed * dt;
      if (clickTimer >= 25) {
        clickTimer %= 25;
        playRailJoint(isMetro);
      }
    }
  }

  return {
    playArrivalChime,
    playDoorCloseBeep,
    playDoorSlide,
    updateRideHum,
    setMuted(v) {
      muted = !!v;
      if (muted && humGain && ac) {
        humGain.gain.setTargetAtTime(0.0001, ac.currentTime, 0.05);
      }
    },
    isMuted() { return muted; },
  };
}
