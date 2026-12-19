// LRT guideway: deck, ballast, rails, parapets, piers (with colliders), river truss, catenary.
import { fbox, frameAt } from './tiles.js';
import { distToRiver, RIVER, getPlan } from '../../plan/cityPlan.js';
import { getRoadQuery } from '../../plan/roadQuery.js';
import { HOLLOW_S4_KEEPOUT } from '../../hollow/samples/metroStationInfo.js';
import { metroEntranceRects } from '../../hollow/city/metro.js';

// metro street-stair trenches: a pier column never stands in one (the column is omitted, the cross-head and the deck stay; plan.transit.piers
// keeps listing the position, which only makes the shops' lane dodging more conservative)
let keep = null;
const inTrench = (x, z, r) => {
  if (!keep) { keep = [...HOLLOW_S4_KEEPOUT]; try { keep.push(...metroEntranceRects(getPlan())); } catch (e) { /* metro rects unavailable */ } }
  return keep.some(q => q.x0 < x + r && q.x1 > x - r && q.z0 < z + r && q.z1 > z - r);
};

// roadsV2 (RFC 0001 P5): a column that would stand inside a new elevated road deck / ramp embankment is omitted (cross-head and deck stay)
const inRoadDeck = (x, z, r) => {
  const P = getPlan(); if (!P.roadsV2) return false;
  const rq = getRoadQuery(P);
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) for (const o of rq.surfacesAt(x + dx, z + dz)) if (o.structure !== 'grade') return true;
  return false;
};

export const TRACK_OFF = 1.9;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function buildGuideway(P, tiles, colls, wirePts, stRange) {
  const { N, ds } = P;
  const tPos = (i, lat, y) => { const [nx, nz] = P.nrm(i); return [P.x[i] + nx * lat, P.h[i] + y, P.z[i] + nz * lat]; };
  const seg = (buf, i, lat0, lat1, y0, y1, noBottom = true) => {
    const j = (i + 1) % N, c = (lat0 + lat1) / 2, yc = (y0 + y1) / 2;
    buf.obox(tPos(i, c, yc), tPos(j, c, yc), lat1 - lat0, y1 - y0, [0, 1, 0], noBottom);
  };
  for (let i = 0; i < N; i++) {
    const h = P.h[i], e = clamp((h - 0.2) / 4, 0, 1), W = 3.6 + 2.0 * e, th = 0.15 + 1.25 * e;
    const T = tiles.get('v', P.x[i], P.z[i]);
    T.conc.rgb(0.74, 0.74, 0.72);
    seg(T.conc, i, -W, W, -th, 0, e < 0.1);
    if (e > 0.3 && !stRange[i]) {
      T.conc.rgb(0.62, 0.62, 0.6);
      seg(T.conc, i, -W, -W + 0.3, 0, 0.95); seg(T.conc, i, W - 0.3, W, 0, 0.95);
    }
    if (e < 0.1) { T.steel.rgb(0.4, 0.5, 0.36); seg(T.steel, i, -W - 0.4, W + 0.4, -0.05, 0.02); }
    T.steel.rgb(0.42, 0.4, 0.38); seg(T.steel, i, -3.5, 3.5, 0, 0.25);
    T.steel.rgb(0.6, 0.58, 0.55);
    for (const c of [-TRACK_OFF, TRACK_OFF]) for (const o of [-0.7175, 0.7175]) seg(T.steel, i, c + o - 0.05, c + o + 0.05, 0.25, 0.45);
    // contact wire (one line object for everything)
    const j = (i + 1) % N;
    for (const c of [-TRACK_OFF, TRACK_OFF]) {
      const a = tPos(i, c, 5.4), b = tPos(j, c, 5.4);
      wirePts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
  }
  // piers + poles every ~30 m
  const hw = RIVER.halfWidth;
  const heavy = new Set();
  for (const [sL, sR] of P.spans) { heavy.add(sL); heavy.add(sR); }
  let since = 1e9;
  // Pier columns stand >= 2 m outside the carriageway (portal frame: columns on the sidewalks, cross-head over the road);
  // where the path is on no road (curves) a single centre column is used. Returns false when a column would land on asphalt.
  const colsAt = (i, hv) => P.rh[i] > 0 ? [-(P.rh[i] + 3), P.rh[i] + 3] : [0];
  const pierOk = (i) => {
    if (P.nearCross && P.nearCross(i, 12)) return false;   // keep clear of the lower line's deck / platforms / stairs
    if (!P.road) return true;
    const [nx, nz] = P.nrm(i);
    return colsAt(i).every(l => P.road.clear(P.x[i] + nx * l, P.z[i] + nz * l, 2.4));
  };
  const pier = (i, hv) => {
    const h = P.h[i], T = tiles.get('v', P.x[i], P.z[i]);
    const F = frameAt(P.x[i], P.z[i], P.tx[i], P.tz[i], 0);
    const w = hv ? 1.5 : 0.85, hd = hv ? 2.4 : 1.6;
    const cols = colsAt(i, hv), [nx, nz] = P.nrm(i);
    for (const l of cols) {
      const r = w * 1.05, cx = P.x[i] + nx * l, cz = P.z[i] + nz * l;
      if (inTrench(cx, cz, r + 0.3) || inRoadDeck(cx, cz, r)) continue;
      T.conc.rgb(0.7, 0.7, 0.68);
      fbox(T.conc, F, -w, w, l - w, l + w, 0.0, h - 1.4);
      colls.push({ minX: cx - r, maxX: cx + r, minZ: cz - r, maxZ: cz + r, y0: 0, y1: h - 1.4, role: 'lrtPier' });
    }
    T.conc.rgb(0.64, 0.64, 0.62);
    const ext = cols.length > 1 ? Math.abs(cols[1]) + w : 5.0;
    fbox(T.conc, F, -hd, hd, -ext, ext, h - 2.6, h - 1.4, false);
  };
  const pole = (i) => {
    const h = P.h[i], T = tiles.get('v', P.x[i], P.z[i]);
    const F = frameAt(P.x[i], P.z[i], P.tx[i], P.tz[i], h);
    T.steel.rgb(0.55, 0.57, 0.6);
    for (const sg of [-1, 1]) fbox(T.steel, F, -0.12, 0.12, sg * 4.6 - 0.12, sg * 4.6 + 0.12, 0.2, 6.4);
    fbox(T.steel, F, -0.1, 0.1, -4.7, 4.7, 5.9, 6.2);
  };
  for (let i = 0; i < N; i++) {
    since += ds;
    if (P.span[i] && !heavy.has(i)) continue;
    const dr = distToRiver(P.x[i], P.z[i]);
    if (dr < hw + 2 && !heavy.has(i)) continue;
    if (heavy.has(i)) {   // river-span end pier: never on asphalt - slide along the track to the nearest free spot, else omit
      for (let d = 0; d <= 8; d++) {
        const j = [(i + d) % N, (i - d + N) % N].find(q => pierOk(q));
        if (j !== undefined) { pier(j, true); break; }
      }
      since = 0; continue;
    }
    let nearHeavy = false;
    for (const s of heavy) { const d = Math.min(Math.abs(s - i), N - Math.abs(s - i)) * ds; if (d < 18) { nearHeavy = true; break; } }
    if (since >= 30 && !nearHeavy) {
      since = 0;
      if (P.h[i] > 3 && !pierOk(i)) { since = 1e9; continue; }
      if (P.h[i] > 3) pier(i, false);
      if (!stRange[i]) pole(i);
    }
  }
  // truss over river spans
  for (const [sL, sR] of P.spans) {
    const idx = []; for (let q = sL; ; q = (q + 1) % N) { idx.push(q); if (q === sR) break; }
    const n = Math.max(4, Math.round(idx.length * ds / 12)), step = (idx.length - 1) / n;
    const yB = -0.7, yT = 8.4, lat = 5.9;
    const pt = (f, y, l) => { const q = idx[Math.min(idx.length - 1, Math.round(f * step))]; return tPos(q, l, y); };
    const Tt = tiles.get('v', P.x[idx[idx.length >> 1]], P.z[idx[idx.length >> 1]]);
    Tt.steel.rgb(0.42, 0.5, 0.58);
    for (const sg of [-1, 1]) {
      const l = sg * lat;
      for (let k = 0; k < idx.length - 1; k++) {
        Tt.steel.obox(tPos(idx[k], l, yB), tPos(idx[k + 1], l, yB), 0.7, 0.9);
        if (k >= 2 && k < idx.length - 3) Tt.steel.obox(tPos(idx[k], l, yT), tPos(idx[k + 1], l, yT), 0.7, 0.9);
      }
      Tt.steel.obox(tPos(idx[0], l, yB), tPos(idx[2], l, yT), 0.6, 0.6);
      Tt.steel.obox(tPos(idx[idx.length - 1], l, yB), tPos(idx[idx.length - 3], l, yT), 0.6, 0.6);
      for (let i2 = 1; i2 < n; i2++) {
        Tt.steel.obox(pt(i2, yB, l), pt(i2, yT, l), 0.45, 0.45);
        if (i2 < n - 1) { if (i2 % 2) Tt.steel.obox(pt(i2, yT, l), pt(i2 + 1, yB, l), 0.4, 0.4); else Tt.steel.obox(pt(i2, yB, l), pt(i2 + 1, yT, l), 0.4, 0.4); }
      }
    }
    for (let i2 = 1; i2 < n; i2++) Tt.steel.obox(pt(i2, yT, -lat), pt(i2, yT, lat), 0.5, 0.6);
  }
}
