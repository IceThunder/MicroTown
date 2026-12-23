// =====================================================================
//  ribbon - continuous road surfaces for roadsV2 chord chains (RFC 0001 P2, issue #49)
//
//  A chain (plan.roads[].chainId) is a curve stored as short straight chords. Drawing every chord as its own rectangle leaves
//  wedge gaps / overlaps at the joints, so grade-level chains are joined here into a "run" = one polyline whose offset curves are
//  mitred at every vertex: asphalt, raised median, kerbs and sidewalks are strips between consecutive stations of the same
//  mitred curves (no gap, no overlap), and lane markings are quads along the same stations with the dash phase running on
//  the cumulative arclength (dashes stay continuous across joints).
//
//  Exports used elsewhere:
//    Curve                 polyline with mitred lateral offsets (lat > 0 = right-hand side of travel, like roadQuery)
//    buildRuns(plan, lay)  grade chains -> runs (roads.js hook, via junctions.js)
//    emitRibbon(run, o)    surfaces of one run
//    emitMarkings(curve, spec, o)   lane / median / edge lines for ANY ribbon (P2b viaducts.js may call this for deck markings)
// =====================================================================

import { runsOf } from './rampLines.js';
export const WHITE = [0.93, 0.93, 0.9], YELLOW = [0.95, 0.72, 0.08], KERB = [0.92, 0.92, 0.9], PAVE = [0.72, 0.72, 0.7], MEDIAN = [0.55, 0.66, 0.46];
const UP = [0, 1, 0];
const EPS = 1e-6;

/** polyline with mitred lateral offsets. pts: [{x, z, y?, node?}] */
export class Curve {
  constructor(pts) {
    this.pts = pts;
    const n = pts.length;
    this.cum = [0]; this.tx = []; this.tz = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z, L = Math.hypot(dx, dz) || 1e-6;
      this.cum.push(this.cum[i] + L); this.tx.push(dx / L); this.tz.push(dz / L);
    }
    this.len = this.cum[n - 1];
    // mitre vectors: offset by `lat` = P + m * lat, |m . chordNormal| = 1 on both adjacent chords
    this.mx = []; this.mz = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 2, i);
      const n1x = -this.tz[a], n1z = this.tx[a], n2x = -this.tz[b], n2z = this.tx[b];
      const k = 1 / Math.max(1 + n1x * n2x + n1z * n2z, 0.4);
      this.mx.push((n1x + n2x) * k); this.mz.push((n1z + n2z) * k);
    }
  }
  seg(S) {
    const c = this.cum; let lo = 0, hi = c.length - 1;
    if (S <= 0) return 0;
    if (S >= this.len) return hi - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= S) lo = m; else hi = m; }
    return lo;
  }
  /** [x, y, z] at arclength S and lateral offset lat (+ dy) */
  point(S, lat = 0, dy = 0) {
    const k = this.seg(S), f = Math.max(0, Math.min(1, (S - this.cum[k]) / ((this.cum[k + 1] - this.cum[k]) || 1)));
    const a = this.pts[k], b = this.pts[k + 1];
    const mx = this.mx[k] + (this.mx[k + 1] - this.mx[k]) * f, mz = this.mz[k] + (this.mz[k + 1] - this.mz[k]) * f;
    const y = (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * f;
    return [a.x + (b.x - a.x) * f + mx * lat, y + dy, a.z + (b.z - a.z) * f + mz * lat];
  }
  tangent(S) { const k = this.seg(S); return [this.tx[k], this.tz[k]]; }
  /** index of the vertex at arclength S (within tol) or -1 */
  vertexAt(S, tol = 0.02) { for (let i = 0; i < this.cum.length; i++) if (Math.abs(this.cum[i] - S) < tol) return i; return -1; }
  /** sorted station arclengths in [S0, S1]: both ends, every vertex between, plus `extra` */
  stations(S0, S1, extra) {
    const out = [S0];
    const mid = [];
    for (let i = 1; i < this.cum.length - 1; i++) if (this.cum[i] > S0 + EPS && this.cum[i] < S1 - EPS) mid.push(this.cum[i]);
    if (extra) for (const s of extra) if (s > S0 + EPS && s < S1 - EPS) mid.push(s);
    mid.sort((p, q) => p - q);
    for (const s of mid) if (s - out[out.length - 1] > EPS) out.push(s);
    if (S1 - out[out.length - 1] > EPS) out.push(S1);
    return out;
  }
  /** polyline of one offset curve between S0 and S1 (vertices strictly between + both ends) */
  offsetPoly(lat, S0, S1, dy = 0) {
    const sg = S1 >= S0 ? 1 : -1, lo = Math.min(S0, S1), hi = Math.max(S0, S1);
    const ss = this.stations(lo, hi);
    if (sg < 0) ss.reverse();
    return ss.map(s => this.point(s, lat, dy));
  }
  /** project a world point: {S, lat, dist} (nearest chord; lat > 0 right of travel) */
  project(x, z) {
    let best = null;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], L = this.cum[i + 1] - this.cum[i];
      const dx = x - a.x, dz = z - a.z, s = Math.max(0, Math.min(L, dx * this.tx[i] + dz * this.tz[i]));
      const lat = dx * -this.tz[i] + dz * this.tx[i], lonErr = dx * this.tx[i] + dz * this.tz[i] - s;
      const d = Math.hypot(lonErr, lat);
      if (!best || d < best.dist) best = { S: this.cum[i] + s, lat, dist: d };
    }
    return best;
  }
}

/** sub-polyline of pts between arclengths [s0, s1] (new end points interpolated) */
export function trimPts(pts, s0, s1) {
  const c = new Curve(pts);
  if (s1 - s0 < 0.5) return null;
  const at = (S) => { const [x, y, z] = c.point(S, 0); return { x, y, z }; };
  const out = [{ ...at(s0), node: s0 <= EPS ? pts[0].node : undefined }];
  for (let i = 1; i < pts.length - 1; i++) if (c.cum[i] > s0 + 0.05 && c.cum[i] < s1 - 0.05) out.push(pts[i]);
  out.push({ ...at(s1), node: s1 >= c.len - EPS ? pts[pts.length - 1].node : undefined });
  return out;
}

// -------------------------------------------------------------------------------------------------------------------------
//  runs: grade-level chained roads, split at grid intersections (those stay with the old intersection code)
// -------------------------------------------------------------------------------------------------------------------------
const isGridNode = (n) => !n.kind || n.kind === 'grid' || n.kind === 'dead';

/**
 * Collect the runs the ribbon renderer owns: structure 'grade' roads that carry a chainId, joined along from->to and split at
 * grid / dead nodes. A 'shape' node joining the chain to a plain grid road pulls that road into the run (so the bend is mitred).
 * run = { id, chainId, roads:[{r, rev}], pts:[{x,z,y,node}], spec, nodeS: Map nodeId -> S (filled by finalizeRun) }
 */
export function buildRuns(plan, lay) {
  const RL = plan.roads, nodes = plan.intersections;
  const groups = new Map();
  for (const r of RL) {
    if (r.chainId == null || (r.structure || 'grade') !== 'grade') continue;
    (groups.get(r.chainId) || groups.set(r.chainId, []).get(r.chainId)).push(r);
  }
  const runs = [];
  const taken = new Set();
  for (const [chainId, list] of groups) {
    const byFrom = new Map(), toSet = new Set();
    for (const r of list) { byFrom.set(r.from, r); toSet.add(r.to); }
    const starts = list.filter(r => !toSet.has(r.from));
    for (const first of starts) {
      let cur = first, seq = [];
      const flush = () => { if (seq.length) runs.push({ id: runs.length, chainId, roads: seq.map(r => ({ r, rev: false })) }); seq = []; };
      while (cur && !taken.has(cur.id)) {
        taken.add(cur.id); seq.push(cur);
        const nxt = byFrom.get(cur.to);
        if (isGridNode(nodes[cur.to])) { flush(); cur = nxt; continue; }
        cur = nxt;
      }
      flush();
    }
  }
  // pull plain grid roads into runs at shape nodes
  const handled = new Set(); for (const run of runs) for (const e of run.roads) handled.add(e.r.id);
  for (const run of runs) {
    for (const end of ['start', 'end']) {
      const e = end === 'start' ? run.roads[0] : run.roads[run.roads.length - 1];
      const nodeId = end === 'start' ? (e.rev ? e.r.to : e.r.from) : (e.rev ? e.r.from : e.r.to), nd = nodes[nodeId];
      if (nd.kind !== 'shape' || nd.roads.length !== 2) continue;
      const oid = nd.roads.find(i => i !== e.r.id), o = RL[oid];
      if (!o || handled.has(o.id) || o.chainId != null || (o.structure || 'grade') !== 'grade') continue;
      handled.add(o.id);
      if (end === 'start') run.roads.unshift({ r: o, rev: o.from === nodeId });   // o must end at nodeId; reversed if it starts there
      else run.roads.push({ r: o, rev: o.to === nodeId });
    }
  }
  // geometry
  for (const run of runs) {
    const pts = [];
    run.roads.forEach((e, i) => {
      const r = e.r, na = nodes[e.rev ? r.to : r.from], nb = nodes[e.rev ? r.from : r.to];
      const ya = e.rev ? r.yb : r.ya, yb = e.rev ? r.ya : r.yb;
      if (i === 0) pts.push({ x: na.x, z: na.z, y: ya ?? plan.LEVELS.road, node: na.id });
      pts.push({ x: nb.x, z: nb.z, y: yb ?? plan.LEVELS.road, node: nb.id });
    });
    run.pts = pts;
    const r0 = run.roads[0].r;
    run.spec = { type: r0.type, width: r0.width, carriageway: r0.carriageway, sidewalk: r0.sidewalk, median: r0.median || 0 };
    run.nodeS = new Map();
    run.startNode = nodes[pts[0].node]; run.endNode = nodes[pts[pts.length - 1].node];
    // grid-node ends: same set-back as the old intersection code (half the cross road's width)
    const setback = (nd, tx, tz) => {
      if (!isGridNode(nd)) return { cut: 0, cross: false };
      const L = lay.get(nd.id); if (!L) return { cut: 0, cross: false };
      const W = Math.abs(tx) > Math.abs(tz) ? L.Wx : L.Wz;
      return { cut: W / 2, cross: W > 0 };
    };
    const c0 = new Curve(pts);
    const a = setback(run.startNode, c0.tx[0], c0.tz[0]), b = setback(run.endNode, c0.tx[c0.tx.length - 1], c0.tz[c0.tz.length - 1]);
    run.cross0 = a.cross; run.cross1 = b.cross;
    run.cut0 = a.cut; run.cut1 = b.cut;
  }
  return { runs, handled };
}

/** (re)build run.curve from run.pts trimmed by cut0 / cut1; returns false if nothing is left */
export function finalizeRun(run) {
  const c0 = new Curve(run.pts);
  const p = trimPts(run.pts, run.cut0, c0.len - run.cut1);
  if (!p) { run.curve = null; return false; }
  run.curve = new Curve(p);
  run.nodeS.clear();
  p.forEach((q, i) => { if (q.node !== undefined) run.nodeS.set(q.node, run.curve.cum[i]); });
  // per-chord lane counts [right-hand side of the run, left-hand side] (F lanes run a->b)
  run.lanes = [];
  for (let i = 0; i < p.length - 1; i++) {
    const mid = (run.curve.cum[i] + run.curve.cum[i + 1]) / 2 + run.cut0;
    let acc = 0, e = run.roads[run.roads.length - 1];
    for (const q of run.roads) { acc += q.r.length; if (acc >= mid - 1e-6) { e = q; break; } }
    const f = e.r.lanesF ?? (e.r.lanes ?? 2) / 2, b = e.r.lanesB ?? (e.r.lanes ?? 2) / 2;
    run.lanes.push(e.rev ? [b, f] : [f, b]);   // [lanesF, lanesB] along the run direction
  }
  return true;
}

// -------------------------------------------------------------------------------------------------------------------------
//  surfaces
// -------------------------------------------------------------------------------------------------------------------------
/**
 * o = { at(x,z) -> {asph,pave,dash}, LV, gaps?: [{side: +1|-1, S0, S1}] }   (sidewalk gaps = T-junction mouths, see junctions.js)
 */
export function emitRibbon(curve, spec, o) {
  const { LV } = o, dH = LV.sidewalk - LV.road;
  const W = spec.width, cw = spec.carriageway, med = spec.median || 0;
  const gaps = o.gaps || [];
  const inGap = (side, a, b) => { const m = (a + b) / 2; for (const g of gaps) if (g.side === side && m > g.S0 && m < g.S1) return true; return false; };
  const extra = []; for (const g of gaps) extra.push(g.S0, g.S1);
  const ss = curve.stations(0, curve.len, extra);
  const k8 = 1 / 8;
  for (let i = 0; i < ss.length - 1; i++) {
    const a = ss[i], b = ss[i + 1];
    const mp = curve.point((a + b) / 2, 0), B = o.at(mp[0], mp[2]);
    const P = (S, lat, dy = 0) => curve.point(S, lat, dy);
    const [tx, tz] = curve.tangent((a + b) / 2), nx = -tz, nz = tx;
    const asphalt = (l0, l1) => {
      const p0 = P(a, l0), p1 = P(b, l0), p2 = P(b, l1), p3 = P(a, l1);
      B.asph.rgb(1, 1, 1);
      B.asph.quad(p0, p1, p2, p3, UP, [p0, p1, p2, p3].map(p => [p[0] * k8, p[2] * k8]));
    };
    const top = (buf, l0, l1, dy, rgb) => { buf.rgb(...rgb); buf.quad(P(a, l0, dy), P(b, l0, dy), P(b, l1, dy), P(a, l1, dy), UP); };
    const face = (buf, lat, dy0, dy1, rgb, outward) => {
      buf.rgb(...rgb);
      buf.quad(P(a, lat, dy0), P(b, lat, dy0), P(b, lat, dy1), P(a, lat, dy1), [nx * outward, 0, nz * outward]);
    };
    if (med > 0) {
      asphalt(-cw / 2, -med / 2); asphalt(med / 2, cw / 2);
      top(B.pave, -med / 2, med / 2, dH, MEDIAN);
      face(B.pave, -med / 2, 0, dH, KERB, 1); face(B.pave, med / 2, 0, dH, KERB, -1);
    } else asphalt(-cw / 2, cw / 2);
    for (const sg of [-1, 1]) {
      if (inGap(sg, a, b)) continue;
      const i0 = sg * cw / 2, k1 = sg * (cw / 2 + 0.3), o1 = sg * W / 2;
      top(B.pave, Math.min(i0, k1), Math.max(i0, k1), dH, KERB);
      top(B.pave, Math.min(k1, o1), Math.max(k1, o1), dH, PAVE);
      face(B.pave, i0, 0, dH, KERB, -sg);
      face(B.pave, o1, 0, dH, PAVE, sg);
    }
  }
}

// -------------------------------------------------------------------------------------------------------------------------
//  markings
// -------------------------------------------------------------------------------------------------------------------------
/**
 * Lane / median / edge lines of one ribbon. Works for any structure (P2b may call it for deck markings).
 *   curve : Curve of the ribbon centre line (pts carry the surface y)
 *   spec  : { type, carriageway, median, lanes (total, default 2), laneList?: [[lanesF, lanesB] per chord] }   lanes along the curve direction
 *   o     : { at(x,z) -> {dash}, rightHand = true, cross0, cross1 (stop lines / earlier end at crossings), gaps?: edge-line breaks [{side,S0,S1}], dy = 0.04, stopLines = true, mouth?: (x,y,z) => true where a ramp crosses the edge line (drawn as short dashes) }
 */
export function emitMarkings(curve, spec, o) {
  const dy = o.dy ?? 0.04, cw = spec.carriageway, med = spec.median || 0, rightHand = o.rightHand !== false;
  const gaps = o.gaps || [];
  const S0 = o.cross0 ? 2.2 : 0.3, S1 = curve.len - (o.cross1 ? 2.2 : 0.3);
  if (S1 - S0 < 1) return;
  const lanes = spec.laneList || [];
  const sideLanes = (chord, side) => {   // lanes on side (+1 = right of travel)
    const l = lanes[Math.min(chord, lanes.length - 1)] || [(spec.lanes ?? 2) / 2, (spec.lanes ?? 2) / 2];
    return side > 0 ? (rightHand ? l[0] : l[1]) : (rightHand ? l[1] : l[0]);
  };
  const line = (latFn, w, rgb, dashed, a0, a1, side, breakGaps) => {
    const extra = []; if (breakGaps) for (const g of gaps) if (g.side === side) extra.push(g.S0, g.S1);
    const ss = curve.stations(a0, a1, extra);
    if (breakGaps && o.mouth) {      // edge line: extra stations at both ends of a ramp mouth
      const add = [];
      for (let i = 0; i < ss.length - 1; i++) {
        const f = (u) => o.mouth(...curve.point(ss[i] + (ss[i + 1] - ss[i]) * u, latFn(ss[i])));
        for (const q of runsOf(ss[i + 1] - ss[i], f).slice(1)) add.push(ss[i] + (ss[i + 1] - ss[i]) * q[0]);
      }
      if (add.length) { ss.push(...add); ss.sort((p, q) => p - q); }
    }
    for (let i = 0; i < ss.length - 1; i++) {
      const a = ss[i], b = ss[i + 1], m = (a + b) / 2;
      if (breakGaps) { let cut = false; for (const g of gaps) if (g.side === side && m > g.S0 && m < g.S1) cut = true; if (cut) continue; }
      const la = latFn(a), lb = latFn(b), mp = curve.point(m, 0), B = o.at(mp[0], mp[2]);
      const p0 = curve.point(a, la - w / 2, dy), p1 = curve.point(b, lb - w / 2, dy), p2 = curve.point(b, lb + w / 2, dy), p3 = curve.point(a, la + w / 2, dy);
      const open = breakGaps && o.mouth && o.mouth(...curve.point(m, latFn(m)));
      const ua = open ? a / 3 : dashed ? a / 8 : 0.15, ub = open ? b / 3 : dashed ? b / 8 : 0.15;
      B.dash.rgb(...rgb);
      B.dash.quad(p0, p1, p2, p3, UP, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
    }
  };
  const edge = cw / 2 - 0.45;
  if (spec.type === 'street') { line(() => 0, 0.15, YELLOW, true, S0, S1, 0, false); }
  else {
    for (const side of [-1, 1]) line(() => side * edge, 0.15, WHITE, false, S0, S1, side, true);
    if (med > 0) {
      for (const side of [-1, 1]) line(() => side * (med / 2 + 0.25), 0.15, YELLOW, false, S0, S1, side, false);
      // lane dividers per side; chords with a different lane count get their own range, the divider that appears / disappears tapers to the edge line
      const nCh = curve.pts.length - 1;
      for (const side of [-1, 1]) {
        let k0 = 0;
        while (k0 < nCh) {
          const n = sideLanes(k0, side); let k1 = k0 + 1;
          while (k1 < nCh && sideLanes(k1, side) === n) k1++;
          const a0 = Math.max(S0, curve.cum[k0]), a1 = Math.min(S1, curve.cum[k1]);
          const half = cw / 2 - med / 2, w = half / Math.max(1, n);
          if (a1 > a0) for (let k = 1; k < n; k++) line(() => side * (med / 2 + k * w), 0.15, WHITE, true, a0, a1, side, false);
          // taper to the next range
          if (k1 < nCh) {
            const n2 = sideLanes(k1, side), seg = Math.min(35, curve.cum[k1] - curve.cum[k0]);
            if (n2 < n) {   // lane drop: outermost divider converges onto the edge line
              const sa = curve.cum[k1] - seg, pos = med / 2 + (n - 1) * w;
              line((S) => side * (pos + (edge - pos) * Math.max(0, Math.min(1, (S - sa) / seg))), 0.2, WHITE, false, Math.max(S0, sa), Math.min(S1, curve.cum[k1]), side, false);
            }
          }
          if (k0 > 0) {
            const nPrev = sideLanes(k0 - 1, side);
            if (n > nPrev) {   // lane gain: new divider diverges from the edge line
              const seg2 = Math.min(35, curve.cum[k1] - curve.cum[k0]), pos = med / 2 + (n - 1) * w;
              line((S) => side * (edge + (pos - edge) * Math.max(0, Math.min(1, (S - curve.cum[k0]) / seg2))), 0.2, WHITE, false, Math.max(S0, curve.cum[k0]), Math.min(S1, curve.cum[k0] + seg2), side, false);
            }
          }
          k0 = k1;
        }
      }
    } else {
      line(() => (spec.type === 'avenue' ? 0 : 0.2), spec.type === 'avenue' ? 0.15 : 0.14, YELLOW, spec.type === 'avenue', S0, S1, 0, false);
      if (spec.type !== 'avenue') line(() => -0.2, 0.14, YELLOW, false, S0, S1, 0, false);
      const nl = Math.max(1, (spec.lanes ?? 2) >> 1), lw = cw / (spec.lanes ?? 2);
      for (let k = 1; k < nl; k++) for (const side of [-1, 1]) line(() => side * k * lw, 0.15, WHITE, true, S0, S1, side, false);
    }
  }
  // stop lines on the approach (right-hand side of the approaching travel direction)
  if (o.stopLines !== false) {
    const stop = (S, atEnd) => {
      const heading = atEnd ? 1 : -1;                      // +1: travelling +S at this end
      const approachSide = (rightHand ? 1 : -1) * heading;  // lat sign of the approaching half
      const m = med > 0 ? med / 2 + 0.2 : 0.3, t0 = approachSide * m, t1 = approachSide * (cw / 2 - 0.25);
      const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      const sa = atEnd ? S - 0.9 : S + 0.4, sb = atEnd ? S - 0.4 : S + 0.9;
      const mp = curve.point(S, 0), B = o.at(mp[0], mp[2]);
      B.dash.rgb(...WHITE);
      B.dash.quad(curve.point(sa, lo, dy), curve.point(sb, lo, dy), curve.point(sb, hi, dy), curve.point(sa, hi, dy), UP, [[0.15, 0], [0.15, 0], [0.15, 1], [0.15, 1]]);
    };
    if (o.cross0) stop(0, false);
    if (o.cross1) stop(curve.len, true);
  }
}
