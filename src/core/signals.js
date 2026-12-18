// =====================================================================
//  Shared traffic-signal timing. Single source of truth:
//  props/streetProps.js RENDERS it, traffic/traffic.js OBEYS it.
//  Time base: ctx.signals.time = simulation seconds (real seconds since start;
//  traffic and signals share it, independent of the day/night clock).
// =====================================================================
import { hash2 } from './rng.js';

export const CYCLE = 36;            // seconds per full cycle (was 44: red waits were ~26 s)
const GREEN = 14, YELLOW = 3, ALLRED = 1; // per axis: 14 + 3 + 1 = 18 = CYCLE / 2

/** Does this intersection get traffic lights? */
export function hasSignal(ix, plan) {
  if (ix.inWater) return false;
  const roads = ix.roads.map(id => plan.roads[id]);
  const hasX = roads.some(r => r.axis === 'x'), hasZ = roads.some(r => r.axis === 'z');
  if (!hasX || !hasZ || roads.length < 3) return false;
  const major = (t) => t === 'arterial' || t === 'avenue';
  return major(ix.typeX) || major(ix.typeZ);
}

/** Per-intersection offset: a mild "green wave" along arterials + jitter. */
export function signalOffset(ix) {
  return (ix.i * 3.1 + ix.j * 1.7 + hash2(ix.i, ix.j, 99) * 6) % CYCLE;
}

/**
 * State of the lights for traffic travelling along `axis` through intersection.
 * axis 'z' = north-south movement (along a road with axis 'z'), 'x' = east-west.
 * returns 'green' | 'yellow' | 'red'
 */
export function axisState(ix, axis, t) {
  let u = (t + signalOffset(ix)) % CYCLE;
  if (u < 0) u += CYCLE;
  // first half: N-S has right of way; second half: E-W
  const half = CYCLE / 2;
  const mine = axis === 'z' ? u : (u + half) % CYCLE;
  if (mine < GREEN) return 'green';
  if (mine < GREEN + YELLOW) return 'yellow';
  return 'red'; // includes all-red clearance (ALLRED) and the other axis' phase
}
void ALLRED;

/** Seconds until this axis turns green (0 if green now). */
export function timeToGreen(ix, axis, t) {
  let u = (t + signalOffset(ix)) % CYCLE;
  if (u < 0) u += CYCLE;
  const mine = axis === 'z' ? u : (u + CYCLE / 2) % CYCLE;
  return mine < GREEN ? 0 : CYCLE - mine;
}

/** Build ctx.signals (called by main.js before modules build). */
export function createSignals(plan) {
  const ids = new Set();
  for (const ix of plan.intersections) if (hasSignal(ix, plan)) ids.add(ix.id);
  const sig = {
    CYCLE, ids, time: 0,
    has: (ixId) => ids.has(ixId),
    /** 'green'|'yellow'|'red' for movement along axis; uncontrolled intersections are always 'green' */
    state: (ixId, axis) => (ids.has(ixId) ? axisState(plan.intersections[ixId], axis, sig.time) : 'green'),
    timeToGreen: (ixId, axis) => (ids.has(ixId) ? timeToGreen(plan.intersections[ixId], axis, sig.time) : 0),
  };
  return sig;
}
