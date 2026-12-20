// =====================================================================
//  junctions - roadsV2 junction surfaces (RFC 0001 P2, issue #49): oblique T mouths where grid roads / connectors meet the
//  riverside boulevard, merge / diverge gore noses, plus the roads.js hook that drives ribbon.js.
//
//  prepareRoadsV2(plan, lay, at, rightHand) -> { skipRoad, setback, skipNode, emit }
//    skipRoad(r)       the road is drawn here (ribbon) or by P2b (ramp / viaduct decks): roads.js must not draw it
//    setback(r, end)   {d, cross} override of the old intersection set-back for a non-chained road end at a V2 node, or null
//    skipNode(ix)      V2 junction nodes (tee / merge / diverge / shape / gate / grade) are not drawn by the old intersection code
//    emit(LV)          write all geometry into the shared tile buffers (at(x,z) -> {asph,pave,dash,zebra})
//
//  T mouth (all curves are the real mitred offset curves of the boulevard, so the pieces share exact edges):
//   - the boulevard sidewalk on that side is cut for [Smin, Smax] (gap)
//   - A  = asphalt of the arm from its cross-section to the boulevard carriageway edge
//   - two sidewalk fills = region between the arm edge, the carriageway edge curve, the gap ends and the ROW edge curve
//  Everything at the road / sidewalk levels, edges shared => no overlap, no z-fighting.
// =====================================================================
import { Curve, buildRuns, finalizeRun, emitRibbon, emitMarkings, WHITE, YELLOW, KERB, PAVE } from './ribbon.js';
import { segSegIntersect } from '../plan/roadChain.js';

const UP = [0, 1, 0];
const isGridNode = (n) => !n.kind || n.kind === 'grid' || n.kind === 'dead';
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];

/** ear clipping of a simple polygon given as [[x,z],..]; returns index triples */
function earClip(P) {
  const n = P.length; if (n < 3) return [];
  let area = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const idx = [...Array(n).keys()]; if (area < 0) idx.reverse();
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cr(a, b, p) >= -1e-9 && cr(b, c, p) >= -1e-9 && cr(c, a, p) >= -1e-9;
  const out = []; let guard = 0;
  while (idx.length > 3 && guard++ < 1000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = P[ia], b = P[ib], c = P[ic];
      if (cr(a, b, c) <= 1e-9) continue;
      let ok = true;
      for (const j of idx) { if (j === ia || j === ib || j === ic) continue; if (inTri(P[j], a, b, c)) { ok = false; break; } }
      if (!ok) continue;
      out.push([ia, ib, ic]); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) { out.push([idx[0], idx[1], idx[2]]); idx.splice(1, 1); }   // degenerate (collinear) leftovers: just drop a vertex
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

export function prepareRoadsV2(plan, lay, at, rightHand = true) {
  const RL = plan.roads, nodes = plan.intersections, LV = plan.LEVELS;
  const { runs, handled } = buildRuns(plan, lay);
  const live = [];
  for (const run of runs) if (finalizeRun(run)) live.push(run);
  const runOfRoad = new Map(); for (const run of runs) for (const e of run.roads) runOfRoad.set(e.r.id, run);
  const nodeRun = new Map();   // interior node -> run
  for (const run of live) run.curve.pts.forEach((p, i) => { if (p.node !== undefined && i > 0 && i < run.curve.pts.length - 1) nodeRun.set(p.node, run); });
  const armCut = new Map();    // 'roadId:nodeId' -> distance removed from a non-chained road end
  const mouths = [], gores = [];

  // ------------------------------------------------------------------ T mouths
  for (const nd of nodes) {
    if (nd.kind !== 'tee') continue;
    const rs = nd.roads.map(i => RL[i]);
    const bl = rs.filter(r => r.kind === 'boulevard'), arm = rs.find(r => r.kind !== 'boulevard');
    const brun = nodeRun.get(nd.id);
    if (bl.length !== 2 || !arm || !brun) continue;
    const bc = brun.curve, Sn = brun.nodeS.get(nd.id), vi = bc.vertexAt(Sn);
    if (vi < 0) continue;
    const ml = Math.hypot(bc.mx[vi], bc.mz[vi]), nb = [bc.mx[vi] / ml, bc.mz[vi] / ml];   // right-hand normal of the boulevard at the node
    const Lc = brun.spec.carriageway / 2, Lw = brun.spec.width / 2;
    const N = [nd.x, nd.z];
    const hw = arm.width / 2, cwh = arm.carriageway / 2;
    let P, e;   // cross-section centre and unit heading toward the node
    const armRun = runOfRoad.get(arm.id);
    if (armRun && armRun.curve) {
      const atStart = armRun.pts[0].node === nd.id;
      const c0 = new Curve(armRun.pts), len0 = c0.len;
      const cutNow = atStart ? armRun.cut0 : armRun.cut1;
      // walk away from the node until both outer corners clear the boulevard ROW (+ margin)
      let found = null;
      for (let d = Math.max(cutNow, 0) + 2; d < len0 - 1; d += 0.5) {
        const S = atStart ? d : len0 - d, [tx, tz] = c0.tangent(S), p = c0.point(S, 0);
        const rx = -tz, rz = tx;
        const s1 = Math.sign((p[0] - N[0]) * nb[0] + (p[2] - N[1]) * nb[1]);
        const m1 = s1 * ((p[0] + rx * hw - N[0]) * nb[0] + (p[2] + rz * hw - N[1]) * nb[1]), m2 = s1 * ((p[0] - rx * hw - N[0]) * nb[0] + (p[2] - rz * hw - N[1]) * nb[1]);
        if (m1 >= Lw + 0.8 && m2 >= Lw + 0.8) { found = d; break; }
      }
      if (found === null) continue;
      if (atStart) armRun.cut0 = found; else armRun.cut1 = found;
      if (!finalizeRun(armRun)) { armRun.curve = null; continue; }
      const ac = armRun.curve, S = atStart ? 0 : ac.len, tt = ac.tangent(S);
      const p = ac.point(S, 0);
      P = [p[0], p[2]]; e = atStart ? [-tt[0], -tt[1]] : [tt[0], tt[1]];
    } else {
      const sg = arm.from === nd.id ? 1 : -1, d = [sg * arm.dir.x, sg * arm.dir.z];
      const dn = Math.max(Math.abs(dot2(d, nb)), 0.3), na = [-d[1], d[0]], nn = Math.abs(dot2(na, nb));
      const sB = (Lw + 0.8 + hw * nn) / dn;
      const otherId = sg === 1 ? arm.to : arm.from, other = nodes[otherId];
      let setb = 0;
      if (isGridNode(other)) { const L = lay.get(otherId); if (L) setb = (Math.abs(arm.dir.x) > 0.5 ? L.Wx : L.Wz) / 2; }
      const avail = arm.length - setb;
      if (avail <= 1) { armCut.set(arm.id + ':' + nd.id, arm.length); continue; }
      const sFar = Math.min(sB, avail);
      P = [N[0] + d[0] * sFar, N[1] + d[1] * sFar]; e = [-d[0], -d[1]];
      armCut.set(arm.id + ':' + nd.id, sFar);
    }
    const dArm = [-e[0], -e[1]];
    const ls = Math.sign(dot2(dArm, nb)) || 1;     // boulevard side the arm joins (lat sign)
    const re = [-e[1], e[0]];                       // right-hand normal of the heading e
    const F = (u) => [P[0] + re[0] * u, P[1] + re[1] * u];
    const hits = (u, lat) => {
      const f = F(u);
      const fLat = ls * ((f[0] - N[0]) * nb[0] + (f[1] - N[1]) * nb[1]);
      if (fLat <= Math.abs(lat) + 0.05) {
        const pr = bc.project(f[0], f[1]);
        return { t: 0, x: f[0], z: f[1], S: pr.S, clamped: true };
      }
      const lo = Math.max(0, Sn - 80), hi = Math.min(bc.len, Sn + 80), ss = bc.stations(lo, hi);
      const q = ss.map(s => bc.point(s, lat));
      let best = null;
      for (let i = 0; i < q.length - 1; i++) {
        const h = segSegIntersect({ x: f[0], z: f[1] }, { x: f[0] + e[0] * 90, z: f[1] + e[1] * 90 }, { x: q[i][0], z: q[i][2] }, { x: q[i + 1][0], z: q[i + 1][2] });
        if (h && (!best || h.t < best.t)) best = { t: h.t, x: h.x, z: h.z, S: ss[i] + h.u * (ss[i + 1] - ss[i]) };
      }
      if (best) return best;
      // fallback: straight model through the node (never project backward past P into the adjacent grid junction)
      const lam = ls * lat, den = ls * dot2(e, nb);
      const tt = den > 1e-3 ? Math.max(0, (lam - fLat) / den) : 0;
      const x = f[0] + e[0] * tt, z = f[1] + e[1] * tt, pr = bc.project(x, z);
      return { t: tt / 90, x, z, S: pr.S, clamped: tt === 0 };
    };
    const us = [-hw, -cwh, cwh, hw], h15 = {}, h20 = {};
    for (const u of us) { h15[u] = hits(u, ls * Lc); h20[u] = hits(u, ls * Lw); }
    let Smin = Infinity, Smax = -Infinity;
    for (const u of us) for (const h of [h15[u], h20[u]]) { Smin = Math.min(Smin, h.S); Smax = Math.max(Smax, h.S); }
    brun.gaps = brun.gaps || []; brun.gaps.push({ side: ls, S0: Smin, S1: Smax });
    mouths.push({ run: brun, ls, P, e, re, hw, cwh, h15, h20, Smin, Smax, arm, y: nd.y ?? LV.road, nb });
  }

  // ------------------------------------------------------------------ gore noses
  const rampPts = (nd, r) => {   // points along the ramp chain leaving / entering nd
    const pts = []; let cur = r, node = nd.id, dist = 0;
    for (let g = 0; g < 12 && cur; g++) {
      const far = cur.from === node ? cur.to : cur.from; dist += cur.length;
      pts.push({ x: nodes[far].x, z: nodes[far].z, dist });
      if (dist > 45) break;
      node = far;
      cur = nodes[far].roads.map(i => RL[i]).find(q => q.id !== cur.id && q.chainId === cur.chainId && q.kind === 'ramp');
    }
    return pts;
  };
  for (const nd of nodes) {
    if (nd.kind !== 'merge' && nd.kind !== 'diverge') continue;
    const brun = nodeRun.get(nd.id); if (!brun) continue;
    const bc = brun.curve, Sn = brun.nodeS.get(nd.id), vi = bc.vertexAt(Sn); if (vi < 0) continue;
    const ml = Math.hypot(bc.mx[vi], bc.mz[vi]), nb = [bc.mx[vi] / ml, bc.mz[vi] / ml], t = [nb[1], -nb[0]];
    for (const r of nd.roads.map(i => RL[i])) {
      if (r.kind !== 'ramp') continue;
      const pts = rampPts(nd, r); if (!pts.length) continue;
      const q = pts.find(p => p.dist >= 40) || pts[pts.length - 1];
      const lat = (q.x - nd.x) * nb[0] + (q.z - nd.z) * nb[1];
      const eps = Math.abs(lat) > 0.5 ? Math.sign(lat) : (rightHand ? 1 : -1);
      const sg = Math.sign(r.dir.x * t[0] + r.dir.z * t[1]) || 1;
      const diverge = r.from === nd.id;
      gores.push({ run: brun, Sn, eps, dirS: diverge ? -sg : sg, diverge });
    }
  }

  // ------------------------------------------------------------------ emit
  function emitGore(g) {
    const c = g.run.curve, spec = g.run.spec, edge = spec.carriageway / 2 - 0.45, W = 3.4, L = 45;
    const dy = 0.04, S0 = g.Sn, S1 = g.Sn + g.dirS * L;
    if (S1 < 3 || S1 > c.len - 3 || S0 < 3 || S0 > c.len - 3) return;
    const mp = c.point(S0, 0), B = at(mp[0], mp[2]);
    const lat0 = g.eps * edge, lat1 = g.eps * (edge - W);
    const bar = (a, b, w, u) => {
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2;
      B.dash.rgb(...WHITE);
      B.dash.quad([a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz], [b[0] - nx, b[1], b[2] - nz], [a[0] - nx, a[1], a[2] - nz], UP, [[u, 0], [u, 0], [u, 1], [u, 1]]);
    };
    // inner edge of the wedge: apex on the edge line -> full width at the node; base line across
    const apex = c.point(S1, lat0, dy), base0 = c.point(S0, lat0, dy), base1 = c.point(S0, lat1, dy);
    bar(apex, base1, 0.2, 0.15); bar(base1, base0, 0.2, 0.15);
    const n = 14;
    for (let i = 1; i < n; i++) {
      const f = i / n, S = S0 + (S1 - S0) * f, w = W * (1 - f);
      bar(c.point(S, lat0, dy), c.point(S - g.dirS * Math.min(2.4, 2.4), lat0 - g.eps * w, dy), 0.35, 0.15);
    }
  }

  function emitMouth(m) {
    const { run, ls, P, e, re, hw, cwh, h15, h20, Smin, Smax } = m, c = run.curve;
    const ry = LV.road, sy = LV.sidewalk;
    const B = at(P[0], P[1]);
    const F = (u) => [P[0] + re[0] * u, P[1] + re[1] * u];
    const pt = (x, z, y) => [x, y, z];
    const lat15 = ls * run.spec.carriageway / 2, lat20 = ls * run.spec.width / 2;
    const polyFill = (buf, poly2, y, rgb) => {
      buf.rgb(...rgb);
      for (const [i, j, k] of earClip(poly2)) buf.quad(pt(...poly2[i], y), pt(...poly2[j], y), pt(...poly2[k], y), pt(...poly2[k], y), UP);
    };
    // asphalt: cross-section -> boulevard carriageway edge (skip if both arm edges are already inside the boulevard carriageway)
    if (!(h15[-cwh].clamped && h15[cwh].clamped)) {
      const sA = h15[cwh].S, sB = h15[-cwh].S;
      const edge15 = c.offsetPoly(lat15, sA, sB).map(p => [p[0], p[2]]);
      edge15[0] = [h15[cwh].x, h15[cwh].z]; edge15[edge15.length - 1] = [h15[-cwh].x, h15[-cwh].z];
      const A = [F(-cwh), F(cwh), ...edge15];
      B.asph.rgb(1, 1, 1);
      for (const [i, j, k] of earClip(A)) {
        const p = [A[i], A[j], A[k]].map(q => pt(q[0], q[1], ry));
        B.asph.quad(p[0], p[1], p[2], p[2], UP, p.concat([p[2]]).map(q => [q[0] / 8, q[2] / 8]));
      }
    }
    // sidewalk fills (+ kerb faces towards the asphalt)
    const hiSide = h15[cwh].S > h15[-cwh].S ? 1 : -1;     // arm side (sign of u) whose gap end is Smax
    for (const sgn of [-1, 1]) {
      const ui = sgn * cwh, uo = sgn * hw, end = sgn === hiSide ? Smax : Smin;
      if (h15[ui].clamped) continue;   // short stub arm already inside boulevard carriageway: no protruding sidewalk overlap
      const poly = [F(ui), ...c.offsetPoly(lat15, h15[ui].S, end).map(p => [p[0], p[2]]), ...c.offsetPoly(lat20, end, h20[uo].S).map(p => [p[0], p[2]]), F(uo)];
      poly[1] = [h15[ui].x, h15[ui].z]; poly[poly.length - 2] = [h20[uo].x, h20[uo].z];
      polyFill(B.pave, poly, sy, PAVE);
      // kerb faces: arm edge F(ui) -> h15 and h15 -> gap end along the carriageway edge curve
      B.pave.rgb(...KERB);
      const face = (a, b, hint) => B.pave.quad([a[0], ry, a[1]], [b[0], ry, b[1]], [b[0], sy, b[1]], [a[0], sy, a[1]], hint);
      face(F(ui), [h15[ui].x, h15[ui].z], [-sgn * re[0], 0, -sgn * re[1]]);
      const ke = c.offsetPoly(lat15, h15[ui].S, end);
      for (let i = 0; i < ke.length - 1; i++) {
        const [tx, tz] = c.tangent((h15[ui].S + end) / 2);
        face([ke[i][0], ke[i][2]], [ke[i + 1][0], ke[i + 1][2]], [ls * tz, 0, -ls * tx]);   // towards the boulevard centre line
      }
    }
    // markings on the arm: signed forward distance along e so short stubs never draw stop lines inside the boulevard carriageway
    const mid = [(h15[cwh].x + h15[-cwh].x) / 2, (h15[cwh].z + h15[-cwh].z) / 2];
    const dist = (mid[0] - P[0]) * e[0] + (mid[1] - P[1]) * e[1], ts = dist - 2.0, dy = ry + 0.04;
    if (dist > 3.5 && ts > 1.5) {
      const Q = (t, u) => [P[0] + e[0] * t + re[0] * u, dy, P[1] + e[1] * t + re[1] * u];
      B.dash.rgb(...YELLOW);
      if (m.arm.type !== 'street') B.dash.quad(Q(0, -0.075), Q(ts, -0.075), Q(ts, 0.075), Q(0, 0.075), UP, [[0, 0], [ts / 8, 0], [ts / 8, 1], [0, 1]]);
      const side = rightHand ? 1 : -1, u0 = side * 0.3, u1 = side * (cwh - 0.25);
      B.dash.rgb(...WHITE);
      B.dash.quad(Q(ts, Math.min(u0, u1)), Q(ts + 0.5, Math.min(u0, u1)), Q(ts + 0.5, Math.max(u0, u1)), Q(ts, Math.max(u0, u1)), UP, [[0.15, 0], [0.15, 0], [0.15, 1], [0.15, 1]]);
    }
  }

  const rhs = rightHand;
  return {
    skipRoad(r) { return handled.has(r.id) || (r.structure || 'grade') !== 'grade'; },
    setback(r, end) {   // end: 'a' | 'b'
      const nd = nodes[end === 'a' ? r.from : r.to];
      if (isGridNode(nd)) return null;
      return { d: armCut.get(r.id + ':' + nd.id) ?? 0, cross: false };
    },
    skipNode(ix) { return !isGridNode(ix); },
    emit() {
      for (const run of live) {
        if (!run.curve) continue;
        const spec = { ...run.spec, lanes: run.roads[0].r.lanes, laneList: run.lanes };
        emitRibbon(run.curve, run.spec, { at, LV, gaps: run.gaps });
        emitMarkings(run.curve, spec, { at, rightHand: rhs, cross0: run.cross0, cross1: run.cross1, gaps: run.gaps });
      }
      for (const m of mouths) emitMouth(m);
      for (const g of gores) emitGore(g);
    },
    stats: { runs: live.length, mouths: mouths.length, gores: gores.length },
  };
}
