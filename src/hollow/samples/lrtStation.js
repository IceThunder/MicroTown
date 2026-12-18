// Hollow walk-in elevated LRT stations (HOLLOW.md 3.3, rolled out city-wide).
// The geometry builder lives in src/hollow/city/lrt.js (parametric, rotated / mirrored local frame, generalised from the S2 sample
// "Kitamachi"); this file keeps the sample's exported hooks (used by roads/transit/stations.js, buildings/entrances.js,
// interior/open/manager.js, buildings/landmarks/transit.js) and the pure planning step that decides, for every station, which
// line / orientation / concourse position is used.
//   - isHollowLrtAt(x, z, axis?)  the railway renderer asks: is the platform at this path sample the hollow one? (skip old platform + tower)
//   - hollowLrtDoorIds(plan)      plan door ids of the hollow stations' own (kiosk) entrances: open doorway, no E prompt / scene cut
//   - isHollowLrtLandmark(L)      the station landmark keeps only paving / lawn / trees (the concourse is hollow)
// S4 East Central (own hollow complex in samples/metroStation.js) is excluded. Stations whose lines cross at right angles keep the
// old platform for the line that is not the one facing the station lot -- except crossing interchanges, where the upper line (grade separation,
// roads/transit/path.js) gets its own hollow platforms on the upper deck (lay.cross), so both old platforms are skipped.
import { getPlan } from '../../plan/cityPlan.js';
import { buildPath, roadInfo } from '../../roads/transit/path.js';

export const LRT_HOLLOW = { id: 'S2', x: 292, z: -480, rec: new Map() };   // rec: stationId -> { x, z, h, rh } (filled by roads/transit/stations.js)
/** the sample station is built by the city-wide builder now (src/hollow/city/lrt.js); kept so hollow/index.js keeps working */
export function buildLrtStation() {}

const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const SKIP = new Set(['S4']);

/** axis ('x' | 'z') the guideway runs along at path sample i (also valid at terminals where the tangent is 0) */
export function lrtSampleAxis(P, i) {
  const N = P.N, a = (i + 3) % N, b = (i - 3 + N) % N;
  const dx = Math.max(Math.abs(P.x[a] - P.x[i]), Math.abs(P.x[b] - P.x[i])), dz = Math.max(Math.abs(P.z[a] - P.z[i]), Math.abs(P.z[b] - P.z[i]));
  return dx >= dz ? 'x' : 'z';
}

const cache = new WeakMap();
/** pure plan -> { byId: Map(stationId -> layout), failed: [{id, why}] } ; layout fields documented in city/lrt.js */
export function lrtLayouts(plan) {
  let r = cache.get(plan);
  if (r) return r;
  r = { byId: new Map(), failed: [] };
  cache.set(plan, r);
  const tr = plan.transit;
  if (!tr || !tr.lines) return r;
  const road = roadInfo(plan), center = plan.center || { x: 0, z: -60 };
  const stById = new Map(tr.stations.map(s => [s.id, s]));
  const cands = new Map();
  for (const line of tr.lines) {
    if (line.mode === 'metro') continue;
    const sts = (line.stationIds || []).map(id => stById.get(id)).filter(Boolean);
    const P = buildPath(line.path, !!line.loop, sts, center, road);
    sts.forEach((st, k) => {
      const i = P.stIdx[k];
      if (!cands.has(st.id)) cands.set(st.id, []);
      cands.get(st.id).push({ line, P, i, axis: lrtSampleAxis(P, i), x: P.x[i], z: P.z[i], h: P.h[i], rh: P.rh[i] || 0 });
    });
  }
  const lmById = new Map(plan.landmarks.map(l => [l.id, l]));
  for (const st of tr.stations) {
    if (SKIP.has(st.id) || (st.mode !== 'lrt' && st.mode !== 'interchange')) continue;
    const cs = cands.get(st.id) || [], LM = lmById.get(st.landmarkId);
    const fail = (why) => r.failed.push({ id: st.id, why });
    if (!LM || !FACE[LM.faces]) { fail('no landmark / faces'); continue; }
    // crossing interchange (a lower line at +9 m and an upper line at H_UP, see roads/transit/path.js): the lower line is the main structure
    // (concourse + footbridge in the lot), the upper line gets its own platforms on top plus stairs down to the lower platform
    const lowC = cs.find(q => q.h >= 5 && q.h < 12), upC = cs.find(q => q.h >= 12);
    let c, f, axis;
    if (lowC && upC && lowC.axis !== upC.axis) {
      c = lowC; axis = c.axis;
      const side = axis === 'x' ? ((LM.minZ + LM.maxZ) / 2 > c.z) : ((LM.minX + LM.maxX) / 2 > c.x);   // lot on the +z / +x side of the track
      f = axis === 'x' ? [0, side ? -1 : 1] : [side ? -1 : 1, 0];
    } else {
      if (!FACE[LM.faces]) { fail('no faces'); continue; }
      f = FACE[LM.faces]; axis = f[0] === 0 ? 'x' : 'z';        // track runs along x when the lot faces N/S
      c = cs.find(q => q.axis === axis && q.h >= 5);
    }
    if (!c) { fail(cs.length ? 'no elevated line along the lot front' : 'no line'); continue; }
    const lay = layoutFor(st, LM, c, f, axis);
    if (lay.fail) { fail(lay.fail); continue; }
    // upper crossing line (other axis, e.g. L5 over L1): hollow platforms at its own deck level, stairs down to the lower platform
    const c2 = upC && upC.axis !== axis ? upC : null;
    if (c2) lay.cross = { line: c2.line, axis: c2.axis, Oa: c2.axis === 'x' ? c2.x : c2.z, Oc: c2.axis === 'x' ? c2.z : c2.x, ds: lay.sb, h: c2.h };
    lay.lineIds = (st.lineIds || []).filter(id => tr.lines.find(l => l.id === id && l.mode !== 'metro'));
    r.byId.set(st.id, lay);
  }
  return r;
}

function layoutFor(st, LM, c, f, axis) {
  const sb = axis === 'x' ? f[1] : f[0];                             // world direction of local +z (toward the street)
  const Oa = axis === 'x' ? c.x : c.z, Oc = axis === 'x' ? c.z : c.x;
  const a0 = axis === 'x' ? LM.minX : LM.minZ, a1 = axis === 'x' ? LM.maxX : LM.maxZ;
  const edge = axis === 'x' ? (sb > 0 ? LM.maxZ : LM.minZ) : (sb > 0 ? LM.maxX : LM.minX);
  const ZF = sb * (edge - Oc) - 2.3;
  const depth = axis === 'x' ? LM.maxZ - LM.minZ : LM.maxX - LM.minX;
  if (ZF > -9 || depth < 30) return { fail: 'lot too shallow / too close to the track' };
  const kiosk = (st.entrances || []).find(e => e.kind === 'kiosk');
  const enA = kiosk ? (axis === 'x' ? kiosk.x : kiosk.z) : null;
  const dcP = axis === 'x' ? sb : -sb;                               // direction that keeps the frame a pure rotation (S2: +1)
  let best = null;
  for (const dc of [dcP, -dcP]) for (const ds of [dc, -dc]) for (let cp = -10; cp <= 10; cp += 2.5) {
    const lo = dc > 0 ? a0 - Oa : -(a1 - Oa), hi = dc > 0 ? a1 - Oa : -(a0 - Oa);
    const pref = (enA === null ? 4.9 : dc * (enA - Oa)) - 22.5;
    const xs = new Set([pref]);
    for (let x = lo + 1; x <= hi - 47; x += 0.5) xs.add(x);
    for (const X0 of xs) {
      if (X0 < lo + 1 - 1e-6 || X0 > hi - 47 + 1e-6) continue;
      for (const q of [36.6, 32.6, 33.2, 33.8, 34.4, 35, 35.6, 36, 37.2]) {
        const w = dc * (X0 + q), bp = ds * (w - cp);                  // portal centre in platform coordinates
        if (bp < -21.5 - 1e-6 || bp > 19.05) continue;
        const cost = Math.abs(X0 - pref) + 3 * Math.abs(cp) + (dc !== dcP ? 4 : 0) + (ds !== dc ? 1.5 : 0) + Math.abs(q - 36.6) * 0.5;
        if (!best || cost < best.cost - 1e-9) best = { cost, dc, ds, cp, X0, q };
      }
    }
  }
  if (!best) return { fail: 'no concourse position reaches the platform (lot misaligned with the track)' };
  return { st, line: c.line, axis, Oa, Oc, sb, f, h: c.h, rh: c.rh, ZF, ...best, lot: [a0, a1], lotId: st.lotId };
}

/** station id when the path sample at (x, z) running along `axis` is the hollow platform of a station (else null) */
export function hollowLrtStationAt(x, z, axis) {
  for (const lay of lrtLayouts(getPlan()).byId.values()) {
    if (axis && axis !== lay.axis && !(lay.cross && axis === lay.cross.axis)) continue;
    if (Math.hypot(x - lay.st.x, z - lay.st.z) < 8) return lay.st.id;
  }
  return null;
}
/** the railway renderer asks: is the platform at this path sample the hollow one? (then it skips its own platform + stair tower) */
export const isHollowLrtAt = (x, z, axis) => hollowLrtStationAt(x, z, axis) !== null;
/** plan door ids of the hollow stations' own kiosk entrances (open doorway: no E prompt, no scene-cut interior) */
export function hollowLrtDoorIds(plan) {
  const out = new Set();
  for (const lay of lrtLayouts(plan).byId.values()) for (const e of lay.st.entrances || []) if (e.kind === 'kiosk') out.add(e.doorId);
  return out;
}
/** landmark block of a hollow station (the solid concourse building is not built) */
export function isHollowLrtLandmark(L) {
  if (L.mode === 'metro' || !L.entrances) return false;
  const by = lrtLayouts(getPlan()).byId;
  return L.entrances.some(e => by.has(String(e.id).replace(/E\d+$/, '')));
}
