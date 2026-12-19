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
  // roadsV2 junctions (RFC 0001 B.7): the plan may state it (`ix.signal`); merge / diverge / shape / gate nodes never have lights;
  // a boulevard T-junction is signalised when an arterial / avenue joins it (streets yield instead). Grid nodes keep the legacy rule below.
  if (ix.signal !== undefined && ix.signal !== null) return !!ix.signal;
  if (ix.kind === 'merge' || ix.kind === 'diverge' || ix.kind === 'shape' || ix.kind === 'gate' || ix.kind === 'dead') return false;
  if (ix.kind === 'tee') return roads.length === 3 && roads.some(r => r.kind !== 'boulevard' && (r.type === 'arterial' || r.type === 'avenue'));
  const hasX = roads.some(r => r.axis === 'x'), hasZ = roads.some(r => r.axis === 'z');
  if (!hasX || !hasZ || roads.length < 3) return false;
  const major = (t) => t === 'arterial' || t === 'avenue';
  return major(ix.typeX) || major(ix.typeZ);
}

/** Per-intersection offset: a mild "green wave" along arterials + jitter. */
export function signalOffset(ix) {
  if (ix.i == null || ix.j == null) return (ix.id * 3.1 + hash2(ix.id, 7, 99) * 6) % CYCLE;   // roadsV2 nodes without grid indices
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

/** phase axis ('x' | 'z') of the approach on road `road` (id or object). */
function approachAxis(plan, road) {
  const r = typeof road === 'number' ? plan.roads[road] : road;
  if (r.axis === 'x' || r.axis === 'z') return r.axis;
  const d = r.dir || { x: r.b.x - r.a.x, z: r.b.z - r.a.z };
  return Math.abs(d.x) >= Math.abs(d.z) ? 'x' : 'z';
}

/**
 * roadsV2 T-junctions (kind 'tee', boulevard through + one side road): 2 phases. The boulevard legs share the phase of their dominant
 * heading, the side road gets the other one, even if its own heading would round to the same axis (oblique boulevards). Map roadId -> axis.
 */
function teePhases(plan, ix) {
  const m = new Map();
  const roads = ix.roads.map(id => plan.roads[id]);
  const blv = roads.filter(r => r.kind === 'boulevard');
  if (!blv.length) return m;
  const A = approachAxis(plan, blv[0]), B = A === 'x' ? 'z' : 'x';
  for (const r of roads) m.set(r.id, r.kind === 'boulevard' ? A : B);
  return m;
}

/** Build ctx.signals (called by main.js before modules build). */
export function createSignals(plan) {
  const ids = new Set();
  for (const ix of plan.intersections) if (hasSignal(ix, plan)) ids.add(ix.id);
  const phases = new Map();   // ixId -> Map(roadId -> axis) for junctions whose phases are not simply "dominant heading"
  for (const id of ids) { const ix = plan.intersections[id]; if (ix.kind === 'tee') { const m = teePhases(plan, ix); if (m.size) phases.set(id, m); } }
  const axisOf = (ixId, road) => { const pm = phases.get(ixId); const id = typeof road === 'number' ? road : road.id; return (pm && pm.get(id)) || approachAxis(plan, road); };
  const sig = {
    CYCLE, ids, time: 0,
    has: (ixId) => ids.has(ixId),
    /** 'green'|'yellow'|'red' for movement along axis; uncontrolled intersections are always 'green' */
    state: (ixId, axis) => (ids.has(ixId) ? axisState(plan.intersections[ixId], axis, sig.time) : 'green'),
    timeToGreen: (ixId, axis) => (ids.has(ixId) ? timeToGreen(plan.intersections[ixId], axis, sig.time) : 0),
    /** per-approach state (RFC 0001 B.7): `road` = road id (or road object) of the leg the vehicle enters on. Axis-aligned legs
     *  use their axis phase; oblique legs (axis null, boulevard / ramp T-junctions, P1+) use the dominant heading. Same phases as state(). */
    stateApproach: (ixId, road) => (ids.has(ixId) ? axisState(plan.intersections[ixId], axisOf(ixId, road), sig.time) : 'green'),
    timeToGreenApproach: (ixId, road) => (ids.has(ixId) ? timeToGreen(plan.intersections[ixId], axisOf(ixId, road), sig.time) : 0),
    /** phase axis ('x' | 'z') of the leg `road` at junction ixId (tees: boulevard vs side road; everything else: dominant heading) */
    phaseAxis: (ixId, road) => axisOf(ixId, road),
  };
  return sig;
}
