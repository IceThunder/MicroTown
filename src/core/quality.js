// =====================================================================
//  Picture quality (ctx.quality): five steps from "smooth on a weak computer" to "everything".
//  A step sets: render resolution, shadow map size and how often it is redrawn, bloom, detail distances (ctx.lod.scale)
//  and how many full-precision models may stand near the camera (ctx.quality.near / .hiCars, read by assets and traffic).
//  Mode 'auto' (default) measures the frame rate and moves one step at a time; 'low' | 'medium' | 'high' are fixed.
//  URL: ?q=auto|low|medium|high|0..4. Test pages (?shot) stay on the fixed full step unless ?q= is given.
// =====================================================================
const PREF = 'mt.quality';
//               resolution cap, shadow map, every n-th frame, bloom by day / night, detail distance, near models, full-precision cars
const STEPS = [
  { pr: 0.65, shadow: 1024, every: 8, day: false, night: false, lod: 0.5, near: 0.4, cars: 2 },
  { pr: 0.85, shadow: 1024, every: 4, day: false, night: true, lod: 0.6, near: 0.55, cars: 5 },
  { pr: 1, shadow: 2048, every: 3, day: false, night: true, lod: 0.75, near: 0.7, cars: 8 },
  { pr: 1.5, shadow: 2048, every: 2, day: true, night: true, lod: 0.9, near: 0.85, cars: 12 },
  { pr: 2, shadow: 4096, every: 1, day: true, night: true, lod: 1, near: 1, cars: 16 },
];
const TOP = STEPS.length - 1;
const FIXED = { low: { step: 1 }, medium: { step: 3 }, high: { step: TOP, lod: 1.5 } };
const SLOW = 40, FAST = 56;                       // fps: below = one step down, above for a while = one step up

export function createQuality(ctx, { composer, bloom, params }) {
  const { renderer, sun, lod } = ctx;
  const q = { mode: 'auto', step: TOP, near: 1, hiCars: 16, version: 0, fps: 0, set, frame, steps: TOP + 1 };
  let every = 1, n = 0, day = true, night = true;

  function apply(step, lodScale) {
    const s = STEPS[step];
    q.step = step; q.near = s.near; q.hiCars = s.cars; q.version++;
    every = s.every; day = s.day; night = s.night;
    lod.scale = lodScale ?? s.lod;
    const pr = step === 0 ? s.pr : Math.min(window.devicePixelRatio || 1, 2) >= s.pr ? s.pr : step === 1 ? s.pr * (window.devicePixelRatio || 1) : window.devicePixelRatio || 1;
    if (Math.abs(renderer.getPixelRatio() - pr) > 1e-3) { renderer.setPixelRatio(pr); composer.setPixelRatio(pr); }
    if (sun.shadow.mapSize.x !== s.shadow) { sun.shadow.mapSize.set(s.shadow, s.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; n = 0; }
    lod.update();
  }
  /** 'auto' | 'low' | 'medium' | 'high' | step number */
  function set(mode, save = true) {
    q.mode = mode;
    if (FIXED[mode]) apply(FIXED[mode].step, FIXED[mode].lod);
    else if (mode === 'auto') { apply(Math.min(q.step, TOP)); reset(); }
    else { const k = Math.max(0, Math.min(TOP, Math.round(+mode) || 0)); q.mode = 'step'; apply(k); return; }
    if (save) try { localStorage.setItem(PREF, mode); } catch { /* private mode */ }
  }

  // ---- automatic: frame rate over windows of ~1 s
  let frames = 0, t0 = 0, last = 0, slow = 0, fast = 0, hold = 4, ceiling = TOP, from = null;
  function reset() { frames = 0; t0 = 0; slow = fast = 0; hold = 4; ceiling = TOP; from = null; }
  function measure(now) {
    if (now - last > 400) { frames = 0; t0 = now; last = now; return; }     // hidden tab, loading hitch, breakpoint: not a slow computer
    last = now; frames++;
    const dt = now - t0; if (dt < 1000) return;
    q.fps = frames * 1000 / dt; frames = 0; t0 = now;
    if (hold > 0) { hold--; return; }                                       // let a change (or the start) settle first
    slow = q.fps < SLOW ? slow + 1 : 0; fast = q.fps > FAST ? fast + 1 : 0;
    if (slow >= 2 && q.step > 0) {
      from ??= { step: q.step, fps: q.fps };
      if (q.step < ceiling) ceiling = q.step;                               // this step was too much: do not climb back to it ...
      ceiling = Math.max(0, Math.min(ceiling, q.step - 1));
      apply(q.step - 1); slow = 0; hold = 2;
    } else if (slow >= 4 && q.step === 0 && from && q.fps < from.fps * 1.15) {
      apply(Math.min(2, from.step)); ceiling = q.step; from = null; hold = 1e9;   // cheaper pictures did not help (frame rate capped, or the CPU is the limit): keep a decent picture
    } else if (fast >= 12 && q.step < ceiling) { apply(q.step + 1); fast = 0; hold = 2; }
    else if (fast >= 90 && ceiling < TOP) { ceiling++; fast = 12; }         // ... until it has run smoothly for a good while
    if (fast) from = null;
  }

  /** once per rendered frame, before rendering; `sunUp` = there are sun shadows at all */
  function frame(now, sunUp) {
    if (q.mode === 'auto' && window.__ready) measure(now);
    const sm = renderer.shadowMap;
    if (every > 1) { sm.autoUpdate = false; if (sunUp && n++ % every === 0) sm.needsUpdate = true; } else sm.autoUpdate = sunUp;
    bloom.enabled = ctx.nightFactor > 0.02 ? night : day;
  }

  let pref = 'auto';
  try { pref = localStorage.getItem(PREF) || 'auto'; } catch { /* private mode */ }
  if (!FIXED[pref]) pref = 'auto';
  if (params.has('q')) set(params.get('q'), false); else if (params.has('shot')) set(TOP); else set(pref, false);
  return q;
}
