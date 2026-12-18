// LRT platforms (2-car sized, both sides) and metro surface entrances.
import { fbox, frameAt } from './tiles.js';
import { LRT_HOLLOW, hollowLrtStationAt, lrtSampleAxis } from '../../hollow/samples/lrtStation.js';
import { HOLLOW_S4_KEEPOUT } from '../../hollow/samples/metroStationInfo.js';
import { metroEntranceRects } from '../../hollow/city/metro.js';
import { getPlan } from '../../plan/cityPlan.js';

// metro street-stair trenches (hollow metro stations): an old LRT stair tower must stay clear of them
let keepRects = null;
const keepHit = (x0, x1, z0, z1) => {
  if (!keepRects) { keepRects = [...HOLLOW_S4_KEEPOUT]; try { keepRects.push(...metroEntranceRects(getPlan())); } catch (e) { /* metro rects unavailable */ } }
  return keepRects.some(r => r.x0 < x1 + 0.5 && r.x1 > x0 - 0.5 && r.z0 < z1 + 0.5 && r.z1 > z0 - 0.5);
};

export const PLAT_LEN = 52;

/** platform + canopy + shelter + sign at path sample i; elevated stations get stair towers */
export function buildPlatform(P, i, line, tiles, colls) {
  // elevated LRT stations are hollow walk-in buildings (src/hollow/city/lrt.js, planned in samples/lrtStation.js): their platform, stair tower
  // and bridge live there. Only the line facing the station lot is replaced (a crossing line keeps this platform).
  const hid = hollowLrtStationAt(P.x[i], P.z[i], lrtSampleAxis(P, i));
  if (hid) { LRT_HOLLOW.rec.set(hid, { x: P.x[i], z: P.z[i], h: P.h[i], rh: P.rh[i] || 0 }); return; }
  const T = tiles.get('s', P.x[i], P.z[i]);
  const h = P.h[i], el = h > 3;
  const F = frameAt(P.x[i], P.z[i], P.tx[i], P.tz[i], h);
  const hl = PLAT_LEN / 2, base = el ? -1.4 : -0.2, top = 0.95;
  const lc = line.colorRGB;
  T.conc.rgb(0.8, 0.78, 0.74);
  for (const sg of [-1, 1]) {
    const a = sg > 0 ? 3.6 : -7.6, b = sg > 0 ? 7.6 : -3.6;
    fbox(T.conc, F, -hl, hl, a, b, base, top - 0.05, !el);
    T.steel.rgb(0.95, 0.8, 0.1);
    fbox(T.steel, F, -hl, hl, sg > 0 ? 3.6 : -4.1, sg > 0 ? 4.1 : -3.6, top - 0.05, top);
    T.steel.rgb(0.8, 0.8, 0.78);
    fbox(T.steel, F, -hl, hl, sg > 0 ? 4.1 : -7.6, sg > 0 ? 7.6 : -4.1, top - 0.05, top - 0.04);
    // canopy
    T.steel.rgb(0.93, 0.94, 0.95);
    fbox(T.steel, F, -hl + 4, hl - 4, sg * 3.9 - (sg > 0 ? 0 : 4.3), sg * 3.9 + (sg > 0 ? 4.3 : 0), top + 3.4, top + 3.65, false);
    T.steel.rgb(lc[0], lc[1], lc[2]);
    fbox(T.steel, F, -hl + 4, hl - 4, sg * 8.1 - 0.15, sg * 8.1 + 0.15, top + 3.2, top + 3.65, false);
    T.steel.rgb(0.45, 0.5, 0.55);
    for (let u = -hl + 6; u <= hl - 5.9; u += 8) fbox(T.steel, F, u - 0.12, u + 0.12, sg * 7.3 - 0.12, sg * 7.3 + 0.12, top, top + 3.4);
    T.lamp.rgb(1, 1, 1);
    for (let u = -hl + 8; u <= hl - 7; u += 8) fbox(T.lamp, F, u - 1.2, u + 1.2, sg * 5.8 - 0.15, sg * 5.8 + 0.15, top + 3.3, top + 3.4);
    // shelter + bench
    T.glass.rgb(1, 1, 1);
    fbox(T.glass, F, -5, 5, sg * 7.45 - 0.04, sg * 7.45 + 0.04, top, top + 2.5, false);
    for (const u of [-5, 0, 5]) { T.steel.rgb(0.35, 0.38, 0.42); fbox(T.steel, F, u - 0.06, u + 0.06, sg * 7.45 - 0.07, sg * 7.45 + 0.07, top, top + 2.5); }
    T.steel.rgb(0.5, 0.35, 0.2);
    fbox(T.steel, F, -3, 3, sg * 6.7 - 0.25, sg * 6.7 + 0.25, top + 0.4, top + 0.5);
    T.steel.rgb(0.3, 0.3, 0.32); fbox(T.steel, F, -2.8, -2.6, sg * 6.7 - 0.2, sg * 6.7 + 0.2, top, top + 0.4); fbox(T.steel, F, 2.6, 2.8, sg * 6.7 - 0.2, sg * 6.7 + 0.2, top, top + 0.4);
    // station sign column
    const su = -hl + 3, sv = sg * 4.9;
    T.steel.rgb(0.3, 0.32, 0.36); fbox(T.steel, F, su - 0.15, su + 0.15, sv - 0.15, sv + 0.15, top, top + 3.2);
    T.steel.rgb(lc[0], lc[1], lc[2]); fbox(T.steel, F, su - 0.9, su + 0.9, sv - 0.12, sv + 0.12, top + 3.2, top + 4.4, false);
    T.lamp.rgb(1, 1, 1); fbox(T.lamp, F, su - 0.65, su + 0.65, sv - 0.14, sv + 0.14, top + 3.45, top + 4.15, false);
    // stair tower
    if (el) {
      // stair tower stands on the footway, beyond the carriageway edge (never in a traffic lane); a concourse bridge links it to the platform
      // slide the tower along the platform until its footprint is clear of every carriageway / intersection square (>= 0.8 m)
      const eg = Math.max(7.6, (P.rh[i] || 0) + 1.0), A2 = sg > 0 ? eg : -eg - 4.4, B2 = sg > 0 ? eg + 4.4 : -eg;
      let du = null;
      for (let k = 0; k <= 46 && du === null; k++) for (const s2 of k ? [1, -1] : [1]) {
        const d = s2 * k * 0.5, c = [[-3.2, A2], [3.2, A2], [-3.2, B2], [3.2, B2]].map(([u, v]) => [P.x[i] + P.tx[i] * (u + d) - P.tz[i] * v, P.z[i] + P.tz[i] * (u + d) + P.tx[i] * v]);
        const xs = c.map(q => q[0]), zs = c.map(q => q[1]);
        if ((!P.road || P.road.clearRect(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 0.8)) && !keepHit(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs))) { du = d; break; }
      }
      if (du === null) continue;   // no free spot on this side: omit the tower
      const F = frameAt(P.x[i] + P.tx[i] * du, P.z[i] + P.tz[i] * du, P.tx[i], P.tz[i], h);
      const edge = Math.max(7.6, (P.rh[i] || 0) + 1.0), a2 = sg > 0 ? edge : -edge - 4.4, b2 = sg > 0 ? edge + 4.4 : -edge;
      if (edge > 7.7) {
        T.conc.rgb(0.78, 0.78, 0.76);
        fbox(T.conc, F, -1.6, 1.6, sg > 0 ? 7.6 : -edge, sg > 0 ? edge : -7.6, base, top - 0.05, false);
        T.glass.rgb(1, 1, 1);
        for (const e of [-1.6, 1.6]) fbox(T.glass, F, e - 0.03, e + 0.03, sg > 0 ? 7.6 : -edge, sg > 0 ? edge : -7.6, top, top + 2.3, false);
        T.steel.rgb(lc[0], lc[1], lc[2]);
        fbox(T.steel, F, -1.7, 1.7, sg > 0 ? 7.6 : -edge, sg > 0 ? edge : -7.6, top + 2.3, top + 2.5, false);
      }
      T.conc.rgb(0.82, 0.82, 0.8);
      fbox(T.conc, F, -3.2, 3.2, a2, b2, -h + 0.0, top + 2.6, false);
      T.glass.rgb(1, 1, 1);
      fbox(T.glass, F, -3.3, 3.3, sg > 0 ? 7.7 : -7.7 - 0.02, sg > 0 ? 7.72 : -7.7, top + 0.3, top + 2.3, false);
      T.steel.rgb(lc[0], lc[1], lc[2]); fbox(T.steel, F, -3.3, 3.3, a2 - 0.05, b2 + 0.05, top + 2.6, top + 2.9, false);
      T.steel.rgb(0.2, 0.3, 0.4); fbox(T.steel, F, -1.1, 1.1, sg > 0 ? b2 : a2 - 0.03, sg > 0 ? b2 + 0.03 : a2, 0.0, 2.5);
      const cs = [[-3.2, a2], [3.2, a2], [-3.2, b2], [3.2, b2]].map(([u, v]) => [F.x + F.tx * u - F.tz * v, F.z + F.tz * u + F.tx * v]);
      colls.push({ minX: Math.min(...cs.map(c => c[0])), maxX: Math.max(...cs.map(c => c[0])), minZ: Math.min(...cs.map(c => c[1])), maxZ: Math.max(...cs.map(c => c[1])), y0: 0, y1: h + 3, role: 'lrtStairTower' });
    }
  }
}

/** metro surface entrance: stair/escalator box, glass canopy, sign column */
export function buildEntrance(en0, color, tiles, colls, road) {
  let dx, dz;
  const en = { ...en0 };
  const f = en.facing;
  if (typeof f === 'number') { dx = Math.sin(f); dz = Math.cos(f); }
  else { const s = String(f || 'S').toUpperCase()[0]; dx = s === 'E' ? 1 : s === 'W' ? -1 : 0; dz = s === 'S' ? 1 : s === 'N' ? -1 : 0; if (!dx && !dz) dz = 1; }
  // footprint (stairs + canopy + sign) must stay >= 0.8 m off every carriageway / intersection square: nudge it to the nearest free spot
  if (road) {
    const fits = (x, z) => {
      const c = [[-1.4, -2.6], [5.8, -2.6], [-1.4, 3.5], [5.8, 3.5]].map(([u, v]) => [x + dx * u - dz * v, z + dz * u + dx * v]);
      const xs = c.map(q => q[0]), zs = c.map(q => q[1]);
      return road.clearRect(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 0.8);
    };
    if (!fits(en.x, en.z)) {
      let best = null;
      for (let ox = -14; ox <= 14; ox += 0.5) for (let oz = -14; oz <= 14; oz += 0.5) {
        const d = ox * ox + oz * oz; if ((best && d >= best[0]) || !fits(en.x + ox, en.z + oz)) continue;
        best = [d, ox, oz];
      }
      if (!best) return;   // no free spot: entrance omitted
      en.x += best[1]; en.z += best[2];
    }
  }
  const T = tiles.get('s', en.x, en.z);
  const F = frameAt(en.x, en.z, dx, dz, 0.18);
  T.conc.rgb(0.78, 0.78, 0.76);
  fbox(T.conc, F, 0, 5.6, -2.0, 2.0, 0, 0.9, false);
  T.steel.rgb(0.1, 0.11, 0.13); fbox(T.steel, F, 0.9, 5.0, -1.4, 1.4, 0.9, 0.96);
  T.steel.rgb(0.75, 0.77, 0.8);
  for (const sg of [-1, 1]) fbox(T.steel, F, 0.9, 5.0, sg * 1.5 - 0.04, sg * 1.5 + 0.04, 0.9, 1.9);
  // stairs hint: stripes
  T.steel.rgb(0.4, 0.42, 0.45);
  for (let u = 1.2; u < 5; u += 0.7) fbox(T.steel, F, u, u + 0.06, -1.4, 1.4, 0.96, 0.99);
  // glass canopy
  T.steel.rgb(0.9, 0.92, 0.94);
  for (const u of [0.1, 5.5]) for (const sg of [-1, 1]) fbox(T.steel, F, u - 0.1, u + 0.1, sg * 2.4 - 0.1, sg * 2.4 + 0.1, 0.9, 3.4);
  fbox(T.steel, F, -0.2, 5.8, -2.6, 2.6, 3.4, 3.5, false);
  T.glass.rgb(1, 1, 1);
  fbox(T.glass, F, 0, 5.6, -2.4, 2.4, 3.5, 3.56, false);
  for (const sg of [-1, 1]) fbox(T.glass, F, 0, 5.6, sg * 2.4 - 0.03, sg * 2.4 + 0.03, 0.9, 3.4, false);
  T.lamp.rgb(1, 1, 1); fbox(T.lamp, F, 1.2, 4.4, -0.2, 0.2, 3.3, 3.4);
  // sign column
  T.steel.rgb(0.3, 0.32, 0.36); fbox(T.steel, F, -0.9, -0.5, 2.9, 3.3, 0, 4.0);
  T.steel.rgb(color[0], color[1], color[2]); fbox(T.steel, F, -1.4, 0.0, 2.7, 3.5, 4.0, 5.2, false);
  T.lamp.rgb(1, 1, 1); fbox(T.lamp, F, -1.3, -0.1, 2.65, 3.55, 4.15, 5.05, false);
  const cx = en.x + dx * -0.7 + (-dz) * 3.1, cz = en.z + dz * -0.7 + dx * 3.1;
  colls.push({ minX: cx - 0.3, maxX: cx + 0.3, minZ: cz - 0.3, maxZ: cz + 0.3, y0: 0, y1: 5, role: 'metroSign' });
}
