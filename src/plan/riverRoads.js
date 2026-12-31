// =====================================================================
//  riverRoads - roadsV2 road network generator (RFC 0001 B.1 - B.5, phase P1)
//
//  buildRoadsV2(ctx)  replaces the legacy grid road graph:
//    1. riverside boulevards (3+3 lanes, 40 m ROW) offset from the river centre line, local detours around protected sites
//    2. the 12 arterial bridges become one continuous bridge each (no node in water), the 11 avenue bridges are gone
//    3. interchanges (interchanges.js) at every bridge x boulevard crossing, approaches ramp up to +6.5 m (grade <= 4.5 %)
//    4. grid hook-up: T junctions on land, curved last stretch for 35-60 deg, cut below 35 deg, tap spacing, RIRO flags
//    5. B4 (z = 0) 8 lanes over bridge + approaches
//  clipBlocksAndLots(ctx, net)  then clips blocks (poly) and lots against the boulevard ROW and ramp footprints.
//  No random numbers are drawn anywhere in here.
// =====================================================================
import { RoadNet, ROAD_SPECS_V2, DECK_HIGH, GRADE_LEN, hyp, polyCum, polyAt, polyProject, minRadius, polyLength,
  rectPolyDist, segSegIntersect, clipHalfPlane, polyArea, pointInConvex } from './roadChain.js';
import { planInterchange, approachY, NOSE_T } from './interchanges.js';
import { CLOSED_STREETS } from './relocate.js';

export const BLVD = { D0: 80, DMIN: 68, HALF_ROW: 20, SETBACK: 2, CHORD: 30 };   // offset d = 46 water + 14 greenway + 20 half ROW
const TAP_MIN_GAP = 60, TAP_RIRO = 120, UNDER_CLEAR = 5.7;
const SKEW_BRIDGES = new Set([0, 6]);   // B0, B12 (type A', issue #71)

const rectDistPt = (r, x, z) => hyp(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------------------------------------------------
//  A. boulevard centre lines
// ---------------------------------------------------------------------------------------------------------------------
function buildBoulevardLines(ctx, protectedRects) {
  const { riverPoints: pts, HALF } = ctx;
  const n = pts.length;
  const tan = [], nrm = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const L = hyp(b.x - a.x, b.z - a.z);
    tan.push({ x: (b.x - a.x) / L, z: (b.z - a.z) / L });
    nrm.push({ x: -(b.z - a.z) / L, z: (b.x - a.x) / L });          // right-hand normal of the river direction: bank +1 side
  }
  const banks = [];
  for (const sgn of [1, -1]) {
    const P = (i, d) => ({ x: pts[i].x + sgn * nrm[i].x * d, z: pts[i].z + sgn * nrm[i].z * d });
    const need = new Array(n).fill(false);
    const clearD = BLVD.HALF_ROW + BLVD.SETBACK;
    const sites = [];
    for (const rc of protectedRects) {
      let hit = false;
      for (let i = 0; i < n; i++) {
        const p = P(i, BLVD.D0);
        if (rectDistPt(rc, p.x, p.z) < clearD) { need[i] = true; hit = true; }
      }
      if (hit) sites.push(rc);
    }
    // d profile: DMIN around conflicts (+12 samples), linear taper back to D0 over 24 samples (slope 1:20)
    const dist = new Array(n).fill(Infinity);
    let last = -1e9;
    for (let i = 0; i < n; i++) { if (need[i]) last = i; dist[i] = i - last; }
    last = 1e9;
    for (let i = n - 1; i >= 0; i--) { if (need[i]) last = i; dist[i] = Math.min(dist[i], last - i); }
    let d = dist.map(k => (k <= 12 ? BLVD.DMIN : BLVD.D0 - (BLVD.D0 - BLVD.DMIN) * Math.max(0, 1 - (k - 12) / 24)));
    // low-pass (2 passes, +-3 samples) keeps the profile smooth; never closer than DMIN
    for (let pass = 0; pass < 2; pass++) {
      d = d.map((v, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) { const q = d[clamp(i + k, 0, n - 1)]; s += q; c++; } return s / c; });
    }
    d = d.map(v => clamp(v, BLVD.DMIN, BLVD.D0));
    // dense centre line, clipped to the world square (longest inside run, exact boundary points)
    const raw = d.map((dv, i) => ({ ...P(i, dv), i, d: dv }));
    const inside = (p) => Math.abs(p.x) <= HALF && Math.abs(p.z) <= HALF;
    let best = null, run = null;
    for (let i = 0; i < n; i++) {
      if (inside(raw[i])) { if (!run) run = [i, i]; run[1] = i; } else if (run) { if (!best || run[1] - run[0] > best[1] - best[0]) best = run; run = null; }
    }
    if (run && (!best || run[1] - run[0] > best[1] - best[0])) best = run;
    const poly = raw.slice(best[0], best[1] + 1).map(p => ({ x: p.x, z: p.z }));
    const dprof = raw.slice(best[0], best[1] + 1).map(p => p.d);
    const edge = (a, b) => {          // point where segment a->b leaves the world square
      let t = 1;
      for (const [ax, bx] of [[a.x, b.x], [a.z, b.z]]) for (const lim of [-HALF, HALF]) {
        if ((ax - lim) * (bx - lim) < 0) t = Math.min(t, (lim - ax) / (bx - ax));
      }
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    };
    const first = best[0], lastI = best[1];
    if (first > 0) poly.unshift(edge(poly[0], raw[first - 1]));
    if (lastI < n - 1) poly.push(edge(poly[poly.length - 1], raw[lastI + 1]));
    const cum = polyCum(poly);
    const offsetProfile = []; // [{s, d}] every ~100 m
    for (let k = 0; k < dprof.length; k += 10) offsetProfile.push({ s: +cum[Math.min(cum.length - 1, k + (first > 0 ? 1 : 0))].toFixed(1), d: +dprof[k].toFixed(2) });
    banks.push({ bank: sgn, idx: sgn === 1 ? 0 : 1, d, poly, cum, length: cum[cum.length - 1], offsetProfile, minR: minRadius(poly, 60), sites: sites.map(s => s.lotId ?? s.id) });
  }
  return banks;
}

// ---------------------------------------------------------------------------------------------------------------------
//  river lookup: nearest river vertex, distance, bank
// ---------------------------------------------------------------------------------------------------------------------
function makeRiverNear(pts) {
  const n = pts.length;
  return (x, z) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < n; i += 8) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    for (let i = Math.max(0, bi - 12); i <= Math.min(n - 1, bi + 12); i++) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    const a = pts[Math.max(0, bi - 1)], b = pts[Math.min(n - 1, bi + 1)];
    const side = ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) >= 0 ? 1 : -1;
    return { i: bi, side };
  };
}

// ---------------------------------------------------------------------------------------------------------------------
//  B. the road network
// ---------------------------------------------------------------------------------------------------------------------
export function buildRoadsV2(ctx) {
  const { intersections, groups, lines, ixId, ROAD_TYPES, LEVELS, HALF, N_CELLS, CELL, RIVER, LAKE, riverPoints, distToRiver, lakeNorm, inRect,
    roadTypeForIndex, drivingSide, protectedRects } = ctx;
  installRoadTypes(ROAD_TYPES);
  const sg = drivingSide === 'left' ? -1 : 1;
  const net = new RoadNet(intersections, LEVELS, ROAD_TYPES);
  const riverNear = makeRiverNear(riverPoints);
  const banks = buildBoulevardLines(ctx, protectedRects);
  const BANK = (side) => banks[side === 1 ? 0 : 1];

  /** signed distance of p from its boulevard centre line, positive on the LAND side; also the bank */
  const latOf = (x, z) => {
    const rn = riverNear(x, z), bk = BANK(rn.side);
    return distToRiver(x, z) - bk.d[rn.i];
  };
  const lakeWet = (x, z) => lakeNorm(x, z) < 1;
  const CORR = BLVD.HALF_ROW + BLVD.SETBACK;      // 22 m: land side edge of the boulevard ROW + setback

  // ----- bridges (arterial groups only; avenue bridges are removed) -----
  const arterialGroups = groups.filter(g => g[0].type === 'arterial');
  const bridgeInfos = arterialGroups.map((g, k) => {
    const A = g[0].a, B = g[g.length - 1].b, axis = g[0].axis;
    const c = axis === 'x' ? A.z : A.x;
    return { k, axis, c, A, B, tA: axis === 'x' ? A.x : A.z, tB: axis === 'x' ? B.x : B.z, hasRail: axis === 'x' && A.z === 0, origRoads: g.length,
      e: axis === 'x' ? { x: 1, z: 0 } : { x: 0, z: 1 }, P: axis === 'x' ? (t) => ({ x: t, z: c }) : (t) => ({ x: c, z: t }) };
  });

  // crossing of a bridge line with the boulevard centre line, per bank (k: 0 = A side, 1 = B side)
  const crossing = (br, side) => {
    const sgnU = side === 0 ? -1 : 1;                                     // landward direction along +t
    const t0 = side === 0 ? br.tA : br.tB;
    const f = (t) => { const p = br.P(t); return latOf(p.x, p.z); };
    let t = t0, ft = f(t);
    const stepOut = -sgnU;                                                // towards the river = the bridge interior
    if (ft <= 0) { while (f(t) <= 0 && Math.abs(t - t0) < 400) t += sgnU; }  // node already beyond the centre line: walk outwards first
    // walk towards the river until lat <= 0
    let tt = t;
    for (let n = 0; n < 2000 && f(tt) > 0; n++) tt += stepOut * 0.5;
    let lo = tt - stepOut * 0.5, hi = tt;                                 // f(lo) > 0 >= f(hi)
    for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    const tx = (lo + hi) / 2, p = br.P(tx);
    return { t: tx, x: p.x, z: p.z, sgnU };
  };

  // ----- interchange selection -----
  const lakeInfo = { norm: lakeNorm, inPark: (x, z) => inRect(x, z, LAKE.park, -10) };
  const rects = protectedRects;
  // ----- A' skew bridges (RFC 0001 B.5 type A', issue #71): B0 and B12 cross the river at 31-40 deg on the grid line. They become one straight
  // oblique line between two grid nodes (slope 1:2 .. 1:3 or 1:1), found by a deterministic search, so the crossing with the river AND the
  // boulevard is >= 60 deg and the interchanges regain their ramps. The old grid line on both banks stays as ordinary grid hooked to the boulevard.
  const skewReport = [], skewChosen = [];
  const otherBridgeSegs = bridgeInfos.filter(b => !SKEW_BRIDGES.has(b.k)).map(b => ({ k: b.k, A: b.P(b.tA), B: b.P(b.tB) }));
  const otherBridgeApproaches = bridgeInfos.filter(b => !SKEW_BRIDGES.has(b.k)).map(b => {
    const x0 = crossing(b, 0).t, x1 = crossing(b, 1).t;
    return { k: b.k, A: b.P(Math.min(x0, x1) - GRADE_LEN - 40), B: b.P(Math.max(x0, x1) + GRADE_LEN + 40) };
  });
  const searchSkew = (br) => {
    const orig = { axis: br.axis, c: br.c, lo: Math.min(br.tA, br.tB), hi: Math.max(br.tA, br.tB) };
    const mid = { x: (br.A.x + br.B.x) / 2, z: (br.A.z + br.B.z) / 2 };
    const sin60 = Math.sin(60 * Math.PI / 180);
    const DIRS = [[1, 1], [1, -1], [2, 1], [2, -1], [1, 2], [1, -2]];
    const cands = [];
    for (let j = 0; j <= N_CELLS; j++) for (let i = 0; i <= N_CELLS; i++) {
      const W0 = intersections[ixId(i, j)];
      if (hyp(W0.x - mid.x, W0.z - mid.z) > 760) continue;
      for (const [a, b] of DIRS) for (let m = 1; m <= 12; m++) {
        const i2 = i + a * m, j2 = j + b * m;
        if (i2 > N_CELLS || j2 < 0 || j2 > N_CELLS) continue;
        const E0 = intersections[ixId(i2, j2)];
        // A = end with the smaller coordinate along the original axis
        const [W, E] = (orig.axis === 'x' ? W0.x <= E0.x : W0.z <= E0.z) ? [W0, E0] : [E0, W0];
        const Ls = hyp(E.x - W.x, E.z - W.z), e = { x: (E.x - W.x) / Ls, z: (E.z - W.z) / Ls };
        let hit = null, nHit = 0;
        for (let r = 0; r < riverPoints.length - 1; r++) { const h = segSegIntersect(W, E, riverPoints[r], riverPoints[r + 1]); if (h) { hit = { ...h, r }; nHit++; } }
        if (nHit !== 1) continue;
        const rd = { x: riverPoints[hit.r + 1].x - riverPoints[hit.r].x, z: riverPoints[hit.r + 1].z - riverPoints[hit.r].z }, rl = hyp(rd.x, rd.z);
        if (Math.abs(e.x * rd.z - e.z * rd.x) / rl < Math.sin(61 * Math.PI / 180)) continue;
        const dW = hyp(W.x - hit.x, W.z - hit.z), dE = hyp(E.x - hit.x, E.z - hit.z);
        if (dW < 225 || dE < 225 || dW > 620 || dE > 620) continue;
        if (hyp(hit.x - mid.x, hit.z - mid.z) > (br.k === 6 ? 900 : 520)) continue;
        if (latOf(W.x, W.z) < 60 || latOf(E.x, E.z) < 60 || W.inWater || E.inWater) continue;
        let bad = false;
        for (let t = 0; t <= Ls && !bad; t += 10) { const x = W.x + e.x * t, z = W.z + e.z * t; if (lakeWet(x, z) || inRect(x, z, LAKE.park, 12)) bad = true; }
        if (bad) continue;
        for (const rc of rects) if (rectPolyDist(rc, [W, E], 40) < 16 + 0) { bad = true; break; }
        if (bad) continue;
        if (br.k === 6) {      // B12: the L2 light rail stays on the old centre line (x = -960): do not cross it
          const A0 = orig.axis === 'x' ? { x: orig.lo, z: orig.c } : { x: orig.c, z: orig.lo }, B0 = orig.axis === 'x' ? { x: orig.hi, z: orig.c } : { x: orig.c, z: orig.hi };
          if (segSegIntersect(W, E, A0, B0) || rectPolyDist({ minX: Math.min(A0.x, B0.x) - 25, maxX: Math.max(A0.x, B0.x) + 25, minZ: Math.min(A0.z, B0.z) - 25, maxZ: Math.max(A0.z, B0.z) + 25 }, [W, E]) < 1) continue;
        }
        if (otherBridgeSegs.some(o => o.k !== br.k && (segSegIntersect(W, E, o.A, o.B) || Math.min(distSegPoint(W, o.A, o.B), distSegPoint(E, o.A, o.B), distSegPoint(o.A, W, E), distSegPoint(o.B, W, E)) < 90))) continue;
        if (otherBridgeApproaches.some(o => o.k !== br.k && Math.min(distSegPoint(W, o.A, o.B), distSegPoint(E, o.A, o.B)) < 60)) continue;
        if (skewChosen.some(o => segSegIntersect(W, E, o.W, o.E) || Math.min(distSegPoint(W, o.W, o.E), distSegPoint(E, o.W, o.E), distSegPoint(o.W, W, E), distSegPoint(o.E, W, E)) < 100)) continue;
        cands.push({ W, E, Ls, e, q: hit, shift: hyp(hit.x - mid.x, hit.z - mid.z) });
      }
    }
    const scored = [];
    for (const cd of cands) {
      const b2 = { ...br, skew: true, axisOrig: br.axis, axis: null, c: null, A: cd.W, B: cd.E, tA: 0, tB: cd.Ls, e: cd.e, P: (t) => ({ x: cd.W.x + cd.e.x * t, z: cd.W.z + cd.e.z * t }) };
      let total = 0, okAll = true, sides = [];
      for (const side of [0, 1]) {
        const X = crossing(b2, side);
        const uDir = { x: b2.e.x * X.sgnU, z: b2.e.z * X.sgnU };
        const bk = BANK(riverNear(X.x, X.z).side);
        const rpj = polyProject(bk.poly, bk.cum, X.x, X.z);
        const sinT = Math.abs(uDir.x * rpj.tz - uDir.z * rpj.tx);
        if (sinT < sin60 - 0.002) { okAll = false; break; }
        let pick = null;
        for (const type of ['A', 'B', 'M']) {
          const pl = planIx({ X, u: uDir, bl: { poly: bk.poly, cum: bk.cum }, sg, type, lanes: 1, distToRiver, world: { half: HALF }, rects, lake: lakeInfo });
          const room = side === 0 ? X.t : cd.Ls - X.t;           // metres of line between X and the end node
          for (const rp of pl.all) if (rp.lam !== undefined && rp.lam > room - 6 && !rp.invalid.length) rp.invalid.push('offLine');
          for (const rp of pl.all) if (!rp.invalid.length && nearPlaced(rp, br.k, side)) rp.invalid.push('otherInterchange');
          if (pl.ug > room + 2) pl.all.forEach(rp => rp.invalid.push('noRoom'));
          const valid = pl.all.filter(q => !q.invalid.length).length;
          if (!pick || valid > pick.valid) pick = { type, valid, n: pl.all.length, sinT, ug: pl.ug, room };
          if (valid === pl.all.length) break;
        }
        sides.push(pick); total += pick.valid;
      }
      if (!okAll) continue;
      const score = total * 1000 - cd.shift - cd.Ls * 0.2;
      scored.push({ cd, b2, sides, score, total, tried: cands.length });
    }
    return scored.sort((p, q) => q.score - p.score).slice(0, 5);
  };
  // The same interchange is planned again and again by the searches below: cache the geometry, hand out copies (callers add flags / nodes).
  const planCache = new Map();
  const planIx = (o) => {
    const key = [o.X.x, o.X.z, o.u.x, o.u.z, o.type, o.lanes, o.bl.poly === banks[0].poly ? 0 : 1].join();
    let pl = planCache.get(key);
    if (!pl) planCache.set(key, pl = planInterchange(o));
    const all = pl.all.map(rp => ({ ...rp, from: { ...rp.from }, to: { ...rp.to }, invalid: rp.invalid.slice() }));
    return pl.finish({ ...pl, X: o.X, u: o.u, ramps: all, all, conflicts: pl.conflicts.slice() });
  };
  const boxOf = (pts) => ({ x0: Math.min(...pts.map(p => p.x)) - 10, x1: Math.max(...pts.map(p => p.x)) + 10, z0: Math.min(...pts.map(p => p.z)) - 10, z1: Math.max(...pts.map(p => p.z)) + 10 });
  const placedRamps = [];        // {pts, ix} of chosen interchanges (pairwise conflicts)
  const interchanges = [];
  const ladder = (req, edge) => (edge ? ['C'] : req === 'B' ? ['B', 'M'] : ['A', 'B', 'M']);
  // ids follow (bridge, side); planning order puts the well-crossing (near 90 deg) interchanges first so the skew ones degrade
  const apCache = new Map();
  const approachSeg = (b) => {     // raised part of a bridging line
    const key = `${b.A.x},${b.A.z},${b.B.x},${b.B.z}`;
    let q = apCache.get(key);
    if (!q) { const t = [crossing(b, 0).t, crossing(b, 1).t]; apCache.set(key, q = { A: b.P(Math.min(...t) - GRADE_LEN - 15), B: b.P(Math.max(...t) + GRADE_LEN + 15) }); }
    return q;
  };
  const nearPlaced = (rp, kSelf, side) => {
    for (const b of bridgeInfos) {   // a loop never runs through the approach of another bridge (slip roads may pass under its deck)
      if (b.k === kSelf || rp.name[0] !== 'L') continue;
      const { A, B } = approachSeg(b), w = (b.hasRail ? 22 : 16) + 6;
      if (rp.pts.some(q => distSegPoint(q, A, B) < w)) return true;
    }
    for (const pl of placedRamps) {
      if (pl.br === kSelf && pl.side === side) continue;
      for (const q of rp.pts) if (q.x > pl.box.x0 && q.x < pl.box.x1 && q.z > pl.box.z0 && q.z < pl.box.z1) for (let m = 0; m < pl.pts.length - 1; m++) if (distSegPoint(q, pl.pts[m], pl.pts[m + 1]) < 10) return true;
    }
    return false;
  };
  const mkTasks = (br) => {
    br.ix = [];
    return [0, 1].map((side) => {
      const X = crossing(br, side);
      const uDir = { x: br.e.x * X.sgnU, z: br.e.z * X.sgnU };
      const bk = BANK(riverNear(X.x, X.z).side);
      const rpj = polyProject(bk.poly, bk.cum, X.x, X.z);
      const sinT = Math.abs(uDir.x * rpj.tz - uDir.z * rpj.tx);
      return { id: br.k * 2 + side, br, side, X, uDir, bk, sinT };
    });
  };
  const planTask = (tk) => {
    const { br, side, X, uDir, bk } = tk;
    const edge = Math.abs(br.c) >= HALF - 1;
    const wide = br.hasRail;
    let chosen = null;
    const tried = [], plans = [];
    const request = edge ? 'C' : (br.reqType || 'A');
    for (const type of ladder(request, edge)) {
      const plan = planIx({ X, u: uDir, bl: { poly: bk.poly, cum: bk.cum }, sg, type, lanes: wide ? 2 : 1, distToRiver, world: { half: HALF }, rects, lake: lakeInfo });
      for (const rp of plan.all) if (nearPlaced(rp, br.k, side)) { rp.invalid.push('otherInterchange'); plan.conflicts.push(`${rp.name}:otherInterchange`); }
      plan.finish(plan);
      tried.push({ type, ok: plan.ok, conflicts: [...plan.conflicts] });
      plans.push(plan);
      if (plan.ok) { chosen = plan; break; }
    }
    // nothing fits completely, or a richer type keeps more ramps even with gaps: keep the candidate with the most valid ramps, drop the rest (degraded interchange, reported)
    const valid = (pl) => pl.all.filter(q => !q.invalid.length);
    if (!chosen || plans.some(pl => valid(pl).length > chosen.all.length)) {
      const best = plans.reduce((m, pl) => (valid(pl).length > valid(m).length ? pl : m), plans[0]);
      chosen = { ...best, ramps: valid(best), forced: true };
    }
    interchanges[tk.id] = { id: tk.id, bridgeIdx: br.k, side, bank: bk.bank, bankIdx: bk.idx, X, uDir, plan: chosen, tried, request, wide };
    for (const rp of chosen.ramps) placedRamps.push({ pts: rp.pts, box: boxOf(rp.pts), br: br.k, side, name: rp.name });
  };
  // ids follow (bridge, side); planning order puts the well-crossing (near 90 deg) interchanges first so the skew ones degrade.
  // The oblique A' bridges are searched and planned last, against the ramps already placed, so they never take ramps from a neighbour.
  const straightBr = bridgeInfos.filter(b => !SKEW_BRIDGES.has(b.k)), skewBr = bridgeInfos.filter(b => SKEW_BRIDGES.has(b.k));
  const bySin = (p, q) => q.sinT - p.sinT || p.id - q.id;
  const planStraight = () => { for (const tk of straightBr.flatMap(mkTasks).sort(bySin)) planTask(tk); };
  const finalPass = (late = new Set(), compact = new Set()) => {
    for (const br of skewBr) br.reqType = compact.has(br.k) ? 'B' : 'A';             // the new bridges first (full ramp sets), then the neighbours (they degrade if they must); `late`: oblique bridges planned after them
    placedRamps.length = 0; interchanges.length = 0;
    for (const br of skewBr) if (!late.has(br.k)) for (const tk of mkTasks(br).sort(bySin)) planTask(tk);
    planStraight();
    for (const br of skewBr) if (late.has(br.k)) for (const tk of mkTasks(br).sort(bySin)) planTask(tk);
  };
  const quality = () => { let q = 0; for (const ix of interchanges) { const n = ix.plan.ramps.length; q += n - (n < 3 ? (3 - n) * 60 : 0); } return q; };
  planStraight();                                        // probe pass: where do the straight interchanges put their ramps?
  const snap0 = skewBr.map(b => ({ ...b }));
  const restore = (n) => { for (let q = n; q < skewBr.length; q++) { Object.assign(skewBr[q], snap0[q], { skew: undefined, axisOrig: undefined }); skewChosen.length = Math.min(skewChosen.length, n); } };
  // exhaustive over the (few) candidates of each oblique bridge: keep the combination that leaves every interchange with the most ramps
  let bestCombo = null;
  const rec = (n, picks) => {
    if (n === skewBr.length) {
      const ks = skewBr.map(b => b.k);
      const variants = [[new Set(), new Set()], [new Set(), new Set(ks)], [new Set(), new Set(ks.slice(1))], [new Set(ks.slice(1)), new Set()], [new Set(ks.slice(1)), new Set(ks.slice(1))]];
      for (const [late, compact] of variants) {
        finalPass(late, compact);
        const q = quality();
        if (!bestCombo || q > bestCombo.q) bestCombo = { q, picks: picks.slice(), late, compact };
      }
      return;
    }
    const br = skewBr[n];
    restore(n);
    placedRamps.length = 0; interchanges.length = 0; planStraight();    // straight-only state: the candidates are scored against it
    const cs = searchSkew(br);
    if (!cs.length) { rec(n + 1, [...picks, null]); return; }
    for (const c of cs) {
      restore(n);
      Object.assign(br, c.b2); skewChosen.length = n; skewChosen.push({ W: c.cd.W, E: c.cd.E });
      rec(n + 1, [...picks, c]);
    }
  };
  rec(0, []);
  // re-apply the winner
  skewChosen.length = 0;
  skewBr.forEach((br, n) => {
    restore(n);
    const c = bestCombo.picks[n];
    if (c) {
      Object.assign(br, c.b2); skewChosen.push({ W: c.cd.W, E: c.cd.E });
      skewReport.push({ k: br.k, ok: true, tried: c.tried, W: [c.cd.W.x, c.cd.W.z], E: [c.cd.E.x, c.cd.E.z], len: +c.cd.Ls.toFixed(0), shift: +c.cd.shift.toFixed(0), sides: c.sides });
    } else skewReport.push({ k: br.k, ok: false });
  });
  finalPass(bestCombo.late, bestCombo.compact);
  // River-side slip roads squeezed between quay and boulevard run right beside the lanes, so their last ~28 m must already be level (the
  // others are down in time, see landHeights). Lengthen only those, only by what is missing and only where nothing is in the way.
  // Done after the choice of the interchanges, so it never costs a neighbour a ramp (issue #114).
  for (const ix of interchanges) for (const rp of ix.plan.ramps) {
    if (!rp.extend) continue;
    const bk = banks[ix.bankIdx], rc = polyCum(rp.pts), L = rc[rc.length - 1], fromB = rp.from.on === 'bridge';
    const g = polyAt(rp.pts, rc, fromB ? L - 42 : 42), lat = polyProject(bk.poly, bk.cum, g.x, g.z).d;   // where the grade ends
    const need = Math.ceil(30 * Math.min(1, 5.5 / Math.max(0.1, lat - 13.5)) - 12) - 2;
    const pl = placedRamps.find(q => q.br === ix.bridgeIdx && q.side === ix.side && q.name === rp.name);
    if (need > 3) for (const f of [1, 0.75, 0.5, 0.25]) {
      const q = rp.extend(need * f);
      if (!q || nearPlaced({ name: rp.name, pts: q.pts }, ix.bridgeIdx, ix.side)) continue;
      rp.pts = q.pts; rp.prof = q.prof; rp.len = polyCum(q.pts).at(-1);
      Object.assign(fromB ? rp.to : rp.from, q.end);
      if (pl) { pl.pts = q.pts; pl.box = boxOf(q.pts); }
      break;
    }
  }
  for (const ix of interchanges) bridgeInfos[ix.bridgeIdx].ix.push(ix);   // (array is indexed by id = 2 * bridge + side: ascending)

  // ----- bridging lines: grade points, consumed ranges -----
  for (const br of bridgeInfos) {
    const [ia, ib] = br.ix;
    br.tXA = ia.X.t; br.tXB = ib.X.t;
    const ugA = ia.plan.ug, ugB = ib.plan.ug;
    const snap = (tg, dirOut) => {           // tg: ideal grade point, dirOut -1 (A side) / +1 (B side): first grid line at or beyond tg, snapped if within 40 m
      const idx = dirOut < 0 ? Math.floor((tg + HALF) / CELL + 1e-9) : Math.ceil((tg + HALF) / CELL - 1e-9);
      const tn = clamp(idx, 0, N_CELLS) * CELL - HALF;
      return { tn, snapped: Math.abs(tn - tg) <= 40 };
    };
    if (br.skew) {                          // oblique line between two grid nodes: the end nodes are the grade points, nothing of the grid is consumed
      br.tGA = br.tA; br.tGB = br.tB; br.gSnapA = br.gSnapB = true; br.tNA = br.tA; br.tNB = br.tB; br.consumedLo = br.consumedHi = 0;
      continue;
    }
    const gA = snap(br.tXA - ugA, -1), gB = snap(br.tXB + ugB, 1);
    br.tGA = gA.snapped ? gA.tn : br.tXA - ugA; br.tGB = gB.snapped ? gB.tn : br.tXB + ugB;
    br.gSnapA = gA.snapped; br.gSnapB = gB.snapped; br.tNA = gA.tn; br.tNB = gB.tn;
    br.consumedLo = br.tGA; br.consumedHi = br.tGB;
  }
  const bridgeLineKey = (axis, c) => `${axis}:${c}`;
  const consumedByLine = new Map();
  for (const br of bridgeInfos) if (!br.skew) consumedByLine.set(bridgeLineKey(br.axis, br.c), br);

  // ----- nodes: grid nodes are the existing intersections; mark their kind -----
  for (const n of intersections) { n.kind = 'grid'; n.y = LEVELS.road; }

  // ----- boulevard taps ---------------------------------------------------------------------------------------------------
  // tap = {bankIdx, s, node, kind, ...}; chain per bank is built last from the sorted taps
  const taps = [[], []];
  const addTap = (bankIdx, s, props) => { const t = { bankIdx, s, ...props }; taps[bankIdx].push(t); return t; };
  const tapNear = (bankIdx, s, gap) => taps[bankIdx].find(t => Math.abs(t.s - s) < gap);

  // ----- bridge node + ramps emission --------------------------------------------------------------------------------------
  const bridgeRoads = [], rampRoads = [];
  const spec8 = ROAD_SPECS_V2.arterial8;
  const streetsCut = new Map(); // interchangeId -> count (filled later)
  const bridgeRecords = [];
  const approachY_ = (br, t) => {      // deck level of the bridging line at coordinate t
    const [ia, ib] = br.ix;
    const mid = (br.tXA + br.tXB) / 2;
    return t <= mid ? approachY(br.tXA - t, ia.plan.uc) : approachY(t - br.tXB, ib.plan.uc);
  };
  const nodeAtLine = new Map();   // `${axis}:${c}:${t.toFixed(1)}` -> node
  const lineNode = (br, t, kind) => {
    const key = `${br.axis}:${br.c}:${t.toFixed(1)}:${br.k}`;
    let nd = nodeAtLine.get(key);
    if (!nd && br.skew) {
      const p = br.P(t), gi = Math.round((p.x + HALF) / CELL), gj = Math.round((p.z + HALF) / CELL);
      if (gi >= 0 && gi <= N_CELLS && gj >= 0 && gj <= N_CELLS && hyp(gi * CELL - HALF - p.x, gj * CELL - HALF - p.z) < 0.5) nd = intersections[ixId(gi, gj)];
    }
    if (!nd) {
      // reuse an existing grid node when t falls on a grid line
      const idx = Math.round((t + HALF) / CELL);
      if (!br.skew && Math.abs(idx * CELL - HALF - t) < 0.5 && idx >= 0 && idx <= N_CELLS) nd = br.axis === 'x' ? intersections[ixId(idx, Math.round((br.c + HALF) / CELL))] : intersections[ixId(Math.round((br.c + HALF) / CELL), idx)];
      else { const p = br.P(t); nd = net.node(p.x, p.z, kind, { y: approachY_(br, t) }); }
      nodeAtLine.set(key, nd);
    }
    if (nd.kind === 'grid' || nd.kind === 'shape') nd.kind = nd.kind === 'grid' && kind === 'grade' ? 'grid' : kind;
    return nd;
  };
  // ---- emit every bridge
  for (const br of bridgeInfos) {
    const [ia, ib] = br.ix;
    // nodes along the line (t, node)
    const list = [];
    const gA = lineNode(br, br.tGA, 'grade'), gB = lineNode(br, br.tGB, 'grade');
    gA.y = gB.y = LEVELS.road;
    list.push({ t: br.tGA, node: gA }, { t: br.tGB, node: gB });
    const attach = new Map(); // ramp attach point -> node
    for (const ix of br.ix) {
      const sgnU = ix.X.sgnU;
      for (const rp of ix.plan.ramps) {
        for (const end of ['from', 'to']) {
          const a = rp[end];
          if (a.on !== 'bridge') continue;
          const t = ix.X.t + sgnU * a.lam;
          // snap to an existing node within 14 m
          let ex = list.find(q => Math.abs(q.t - t) < 14 && q.node !== gA && q.node !== gB);
          if (!ex) { const nd = lineNode(br, +t.toFixed(2), end === 'from' ? 'diverge' : 'merge'); ex = { t, node: nd }; list.push(ex); } else if (ex.node.kind !== 'diverge' && ex.node.kind !== 'merge') ex.node.kind = end === 'from' ? 'diverge' : 'merge';
          a.node = ex.node;
          a.t = ex.t;
        }
      }
    }
    if (br.skew) {          // 45 deg lines pass exactly through grid nodes: the ones at ground level become junctions of the chain
      for (let t = 0; t <= br.tB; t += 1) {
        if (approachY_(br, t) > 0.5) continue;
        const pq = br.P(t), gi = Math.round((pq.x + HALF) / CELL), gj = Math.round((pq.z + HALF) / CELL);
        if (hyp(gi * CELL - HALF - pq.x, gj * CELL - HALF - pq.z) < 0.5 && !list.some(q => Math.abs(q.t - t) < 14)) list.push({ t, node: lineNode(br, +t.toFixed(2), 'grade') });
      }
    }
    list.sort((p, q) => p.t - q.t);
    // drop duplicates
    const uniq = [];
    for (const q of list) if (!uniq.length || uniq[uniq.length - 1].node !== q.node) uniq.push(q);
    // roads between consecutive nodes
    const wide = br.hasRail;
    const roadIds = [];
    const chainId = net.chainId();
    br.chainId = chainId;
    let mainFrom = null, mainTo = null, mainRoad = null;
    for (let k = 0; k < uniq.length - 1; k++) {
      const p = uniq[k], q = uniq[k + 1];
      const a = br.P(p.t), b = br.P(q.t), len = hyp(b.x - a.x, b.z - a.z);
      const ya = approachY_(br, p.t), yb = approachY_(br, q.t);
      // breakpoints of the height profile inside the chord: deck flat part ends at uc
      const prof = [{ s: 0, y: ya }];
      for (const [ix, tc] of [[ia, br.tXA - ia.plan.uc], [ib, br.tXB + ib.plan.uc]]) if (tc > Math.min(p.t, q.t) + 1 && tc < Math.max(p.t, q.t) - 1) prof.push({ s: Math.abs(tc - p.t), y: DECK_HIGH });
      prof.sort((m, n2) => m.s - n2.s);
      prof.push({ s: len, y: yb });
      const midT = (p.t + q.t) / 2, midP = br.P(midT);
      const water = distToRiver(midP.x, midP.z) < RIVER.halfWidth + 4 || (p.t <= br.tXA + 1e-6 && q.t >= br.tXB - 1e-6) || (Math.min(ya, yb) > DECK_HIGH - 0.7 && Math.max(ya, yb) >= DECK_HIGH - 0.01 && (midT > br.tXA - 1e-6 && midT < br.tXB + 1e-6));
      const overX = (p.t < br.tXA + 1e-6 && q.t > br.tXA - 1e-6) || (p.t < br.tXB + 1e-6 && q.t > br.tXB - 1e-6);
      const isMain = water || overX || (ya >= DECK_HIGH - 0.01 && yb >= DECK_HIGH - 0.01);
      const hi = Math.max(ya, yb);
      const rec = net.road({
        type: 'arterial', axis: br.axis, from: p.node, to: q.node, ya, yb, profile: prof.length > 2 ? prof : null,
        kind: isMain ? 'bridge' : hi > 0.65 ? 'approach' : 'grid', structure: isMain ? 'bridge' : hi > 0.65 ? 'viaduct' : 'grade',
        isBridge: isMain, hasRailAbove: br.hasRail, chainId,
        ...(wide ? { width: spec8.width, carriageway: spec8.carriageway, lanes: 8, lanesF: 4, lanesB: 4, median: spec8.median, sidewalk: spec8.sidewalk } : {}),
      });
      roadIds.push(rec);
      if (isMain) { bridgeRoads.push(rec); (mainRoad ||= []).push(rec); }
    }
    br.recs = roadIds; br.mainRecs = mainRoad || [];
    br.nodeList = uniq;
    // partial grid pieces beyond the grade points (when the grade point is not a grid node)
    for (const [side, tG, tN, snapped] of [[0, br.tGA, br.tNA, br.gSnapA], [1, br.tGB, br.tNB, br.gSnapB]]) {
      if (snapped) continue;
      const nNode = lineNode(br, tN, 'grid');
      const gNode = side === 0 ? gA : gB;
      if (Math.abs(tN - tG) < 8) continue;
      const wideSpec = wide ? { width: spec8.width, carriageway: spec8.carriageway, lanes: 8, lanesF: 4, lanesB: 4, median: spec8.median, sidewalk: spec8.sidewalk } : {};
      const [pn, qn, ta] = side === 0 ? [nNode, gNode, tN] : [gNode, nNode, tG];
      void ta;
      net.road({ type: 'arterial', axis: br.axis, from: pn, to: qn, hasRailAbove: br.hasRail, kind: 'grid', structure: 'grade', ...wideSpec });
    }
  }

  // ----- ramp emission (chords) ---------------------------------------------------------------------------------------------
  const resample = (pts, maxChord) => {
    const cum = polyCum(pts), L = cum[cum.length - 1], n = Math.max(1, Math.ceil(L / maxChord));
    const out = [];
    for (let k = 0; k <= n; k++) { const q = polyAt(pts, cum, L * k / n); out.push({ x: q.x, z: q.z, y: q.y }); }
    return out;
  };
  const attachNodes = new Map();
  const lineT = (br, p) => { const O = br.P(0); return (p.x - O.x) * br.e.x + (p.z - O.z) * br.e.z; };
  /**
   * Heights of a ramp (issue #114): level with the deck while inside its footprint, at ground level while over the boulevard
   * carriageway, one even grade in between. A loop crosses the diagonal ramp of its quadrant next to both ends (weave): there it takes the
   * height of that ramp (`others`, already final), so the two are one surface. Inserts the two grade points into pts (or moves a point that is within 9 m).
   */
  const landHeights = (pts, br, bk, wide, others, loops = [], slip = null) => {      // slip: river-side slip road, { fromBridge }
    const half = wide && !slip ? 6 : 4, zBr = (wide ? 22 : 16) + half + 0.5, zBl = 15 + half + 1, O = br.P(0);
    const latB = (p) => Math.abs((p.x - O.x) * br.e.z - (p.z - O.z) * br.e.x), latL = (p) => polyProject(bk.poly, bk.cum, p.x, p.z, 200)?.d ?? Infinity;
    const cum = polyCum(pts), L = cum[cum.length - 1], fromBridge = slip ? slip.fromBridge : latB(pts[0]) < latB(pts[pts.length - 1]) && latL(pts[0]) > 14.5;
    const P = (m) => polyAt(pts, cum, fromBridge ? m : L - m);                      // m = metres from the bridge end
    const oc = others.map(polyCum), wv = 2 * half + 0.5;
    const weave = (p) => { let y = null, d = wv; others.forEach((o, i) => { const q = polyProject(o, oc[i], p.x, p.z, 60); if (q && q.d < d) { d = q.d; y = polyAt(o, oc[i], q.s).y; } }); return y; };
    const deck = (p) => approachY_(br, lineT(br, p));
    // target height every STEP m from the bridge end: fixed on the deck / over the carriageway, the partner's height in a weave, else open
    const STEP = 0.5, N = Math.max(2, Math.round(L / STEP)), y = new Array(N + 1).fill(null), hard = new Uint8Array(N + 1), knots = [];
    let kB = 0, kL = N;
    const at = Array.from({ length: N + 1 }, (_, k) => P(L * k / N));
    while (kB < N && latB(at[kB]) < zBr) { y[kB] = deck(at[kB]); hard[kB++] = 1; }
    while (kL > kB && latL(at[kL]) < zBl) { y[kL] = LEVELS.road; hard[kL--] = 1; }
    // a diagonal stays on the ground until it is clear of the loop that starts / ends beside it (else its embankment wall stands in the
    // loop's lane), as far as the grade limit allows
    if (loops.length && kL < N) {
      const near = (p) => latL(p) < zBl + 24 && loops.some(l => { const q = polyProject(l, polyCum(l), p.x, p.z, 40); return q && q.d < 2 * half + 0.5; });
      const drop = (kB ? y[kB - 1] : deck(at[0])) - LEVELS.road;
let k1 = kL;                                     // highest point still beside the loop
      for (let k = kL; k > kB; k--) if (near(at[k])) k1 = k;
      k1 = Math.max(k1 - 1, kB + Math.ceil(drop / (0.0442 * L / N)));
      while (kL > k1) { y[kL] = LEVELS.road; hard[kL--] = 1; }
    }
    if (slip) while (kL < N && (deck(at[Math.max(0, kB - 1)]) - LEVELS.road) > 0.0439 * (L / N) * (kL + 1 - Math.max(0, kB - 1))) { y[++kL] = null; hard[kL] = 0; }   // no room: touch down a little later rather than steeper
    if (others.length) for (let k = kB; k <= kL; k++) if (k < N * 0.4 || k > N * 0.6) y[k] = weave(at[k]);
    if (y[0] === null) y[0] = deck(at[0]);
    if (y[N] === null) y[N] = LEVELS.road;
    for (let k = 1, p0 = 0; k <= N; k++) {              // even grade across the open stretches
      if (y[k] === null) continue;
      if (k - p0 > 1) { knots.push(p0, k); for (let q = p0 + 1; q < k; q++) y[q] = y[p0] + (y[k] - y[p0]) * (q - p0) / (k - p0); }
      p0 = k;
    }
    // grade limit (only the weaves can exceed it): stay reachable from the fixed ends, then cut the peaks
    const g = 0.0445 * L / N, lo = y.map((v, k) => (hard[k] ? v : -Infinity));
    for (let k = 1; k <= N; k++) lo[k] = Math.max(lo[k], lo[k - 1] - g);
    for (let k = N - 1; k >= 0; k--) lo[k] = Math.max(lo[k], lo[k + 1] - g);
    if (others.length) {
      for (let k = 0; k <= N; k++) if (!hard[k]) y[k] = Math.max(y[k], lo[k]);
      for (let k = 1; k <= N; k++) if (!hard[k]) y[k] = Math.min(y[k], y[k - 1] + g);
      for (let k = N - 1; k >= 0; k--) if (!hard[k]) y[k] = Math.min(y[k], y[k + 1] + g);
    }
    const fixed = new Set();
    for (const k of knots) {
      const s = fromBridge ? L * k / N : L - L * k / N;
      const near = cum.findIndex(c => Math.abs(c - s) < 9);           // no very short chords: move a close neighbour instead
      if (near === 0 || near === pts.length - 1 || L - s < 9) continue;
      if (near > 0) { if (!fixed.has(pts[near])) { pts[near] = { x: at[k].x, z: at[k].z, y: 0 }; cum[near] = s; fixed.add(pts[near]); } continue; }
      const i = cum.findIndex(c => c > s);
      const q = { x: at[k].x, z: at[k].z, y: 0 };
      pts.splice(i, 0, q); cum.splice(i, 0, s); fixed.add(q);
    }
    pts.forEach((p, i) => { p.y = y[Math.round((fromBridge ? cum[i] : L - cum[i]) / L * N)]; });
  };
  for (const ix of interchanges) {
    const br = bridgeInfos[ix.bridgeIdx];
    const bk = banks[ix.bankIdx];
    ix.rampRecs = [];
    for (const rp of ix.plan.ramps) {
      // end nodes
      const nodeOf = (a) => {
        if (a.on === 'bridge') return a.node;
        const s = a.s;
        let tp = tapNear(bk.idx, s, 12);
        if (!tp) {
          const q = polyAt(bk.poly, bk.cum, s);
          tp = addTap(bk.idx, s, { kind: rp.name === 'x' ? 'x' : (a === rp.from ? 'diverge' : 'merge'), node: net.node(q.x, q.z, a === rp.from ? 'diverge' : 'merge', { y: LEVELS.road }), ramp: true, ix: ix.id });
        }
        return tp.node;
      };
      const from = nodeOf(rp.from), to = nodeOf(rp.to);
      const chord = rp.prof ? 22 : clamp(rp.R * 0.26, 13, 30);      // ~15 deg per chord
      const pts = rp.prof ? resample(rp.pts, chord) : [{}, ...resample(rp.arc, chord), {}];
      pts[0] = { x: from.x, z: from.z, y: rp.y0 }; pts[pts.length - 1] = { x: to.x, z: to.z, y: rp.y1 };
      // river-side slip road: points at both ends of the designed grade. The final heights of all ramps come from landHeights() once the end
      // points are final (attach() replaces the last ~28 m, so the heights set here would not be down at the boulevard lanes).
      const cum = polyCum(pts), L = cum[cum.length - 1] || 1;
      if (rp.prof) {
        const { mFlat, mDesc } = rp.prof, fl = L / rp.prof.total, bEnd = rp.from.on === 'bridge' ? 0 : 1;
        for (const m of [mFlat, mDesc]) {                       // exact grade points
          const s = (bEnd === 0 ? m : rp.prof.total - m) * fl, near = cum.findIndex(c => Math.abs(c - s) < 9);
          if (near > 0 && near < pts.length - 1) { pts[near] = polyAt(pts, cum, s); cum[near] = s; } else if (near < 0) { const i = cum.findIndex(c => c > s); pts.splice(i, 0, polyAt(pts, cum, s)); cum.splice(i, 0, s); }
        }
        pts.forEach((q, i) => {
          const m = (bEnd === 0 ? cum[i] : L - cum[i]) / fl;
          q.y = m <= mFlat ? DECK_HIGH : m <= mDesc ? DECK_HIGH - (DECK_HIGH - 0.06) * (m - mFlat) / (mDesc - mFlat) : 0.06;
        });
      }
      // P1c: the ramp ends at the OUTER lane edge of the main carriageway (right side of the travel direction, mirrored for left-hand traffic),
      // not on its centre line: the last ~28 m are replaced by a short one-way taper link that runs from / to the main-road node.
      const lanes = ix.wide && !rp.prof ? 2 : 1;             // the river-side slip roads stay single-lane: there is no room between quay and boulevard for two
      const attach = (end) => {
        const a = end === 0 ? rp.from : rp.to, M = end === 0 ? from : to;
        const onBridge = a.on === 'bridge';
        const n = pts.length;
        const tg = end === 0 ? { x: pts[1].x - pts[0].x, z: pts[1].z - pts[0].z } : { x: pts[n - 1].x - pts[n - 2].x, z: pts[n - 1].z - pts[n - 2].z };
        let h;
        if (onBridge && rp.prof) h = rp.name === 'R1' ? ix.uDir : { x: -ix.uDir.x, z: -ix.uDir.z };
        else {
          const m = onBridge ? br.e : (() => { const q = polyAt(bk.poly, bk.cum, a.s); return { x: q.tx, z: q.tz }; })();
          h = (m.x * tg.x + m.z * tg.z) >= 0 ? m : { x: -m.x, z: -m.z };
        }
        const half = onBridge ? (ix.wide ? 17 : 11) : 15, w = half - 1.5;
        const T = onBridge && rp.prof ? 10 : NOSE_T;
        const nx = -sg * h.z, nz = sg * h.x;
        const sgnT = end === 0 ? 1 : -1;
        const O = { x: M.x + h.x * T * sgnT + nx * w, z: M.z + h.z * T * sgnT + nz * w };
        // drop the ramp points inside the taper, keep the rest
        let keep = end === 0 ? 1 : n - 2;
        const behind = (q) => ((q.x - O.x) * h.x + (q.z - O.z) * h.z) * sgnT < 10;      // the node may have been snapped a few metres along the road
        while (keep > 0 && keep < n - 1 && (rp.prof ? hyp(pts[keep].x - M.x, pts[keep].z - M.z) < T * 0.9 || hyp(pts[keep].x - O.x, pts[keep].z - O.z) < 14 : behind(pts[keep]))) keep += end === 0 ? 1 : -1;
        const yM = onBridge ? approachY_(br, a.t) : LEVELS.road;
        const yO = onBridge ? approachY_(br, lineT(br, O)) : LEVELS.road;           // flush with the road it leaves / joins
        if (end === 0) pts.splice(0, keep, { x: O.x, z: O.z, y: yO }); else pts.splice(keep + 1, n - keep - 1, { x: O.x, z: O.z, y: yO });
        const key = `${M.id}:${end}:${Math.round(h.x * 10)},${Math.round(h.z * 10)}`;
        let On = attachNodes.get(key);
        if (!On) {
          On = net.node(O.x, O.z, 'shape', { y: yO, rampEnd: true, mainNode: M.id, off: +w.toFixed(2) });
          attachNodes.set(key, On);
          const link = end === 0 ? [M, On] : [On, M];
          const lk = net.road({ type: 'ramp', from: link[0], to: link[1], kind: 'ramp', structure: 'ramp', oneway: 1, lanes, lanesF: lanes, lanesB: 0, speed: 9, width: lanes === 2 ? 12 : 8, carriageway: lanes === 2 ? 12 : 8, sidewalk: 0, median: 0, ya: end === 0 ? yM : yO, yb: end === 0 ? yO : yM, interchangeId: ix.id, tag: 'attach' });
          ix.rampRecs.push(lk); rampRoads.push(lk);
        }
        return On;
      };
      const fromO = attach(0), toO = attach(1);
      pts[0] = { x: fromO.x, z: fromO.z, y: fromO.y }; pts[pts.length - 1] = { x: toO.x, z: toO.z, y: toO.y };
      if (rp.prof) landHeights(pts, br, bk, ix.wide, [], [], { fromBridge: rp.from.on === 'bridge' });
      else landHeights(pts, br, bk, ix.wide, rp.name[0] === 'L' ? ix.plan.ramps.filter(q => q.name[0] === 'D' && q.final).map(q => q.final) : [],
        rp.name[0] === 'D' ? ix.plan.ramps.filter(q => q.name[0] === 'L' && q.arc?.length > 1).map(q => q.arc) : []);
      for (let k = 1; k < pts.length - 1;) {                       // merge very short chords (vehicles are ~5-12 m long)
        const d0 = hyp(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z), d1 = hyp(pts[k + 1].x - pts[k].x, pts[k + 1].z - pts[k].z);
        if (d0 < 8 || (d1 < 8 && k === pts.length - 2)) pts.splice(k, 1); else k++;
      }
      rp.final = pts;
      const recs = net.chain(pts, fromO, toO, {
        type: 'ramp', kind: 'ramp', structure: 'ramp', oneway: 1, lanes, lanesF: lanes, lanesB: 0, speed: rp.R === 50 || rp.name[0] === 'R' ? 8 : 9,
        width: lanes === 2 ? 12 : 8, carriageway: lanes === 2 ? 12 : 8, sidewalk: 0, median: 0, interchangeId: ix.id, tag: rp.name,
      });
      rp.recs = recs; ix.rampRecs.push(...recs); rampRoads.push(...recs);
    }
  }

  // ----- grid segments --------------------------------------------------------------------------------------------------------
  const gridRecs = [];           // records of the grid pieces (for cut tests)
  const stubs = [];              // candidate T hook-ups
  const consumed = (axis, c, t0, t1) => {
    const br = consumedByLine.get(bridgeLineKey(axis, c));
    if (!br) return false;
    const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
    return hi > br.consumedLo + 1e-6 && lo < br.consumedHi - 1e-6 && !(lo >= br.consumedHi - 1e-6) && !(hi <= br.consumedLo + 1e-6);
  };
  const addGrid = (type, axis, from, to, extra = {}) => {
    const rec = net.road({ type, axis, from, to, kind: 'grid', structure: 'grade', hasRailAbove: axis === 'x' && from.z === 0 && to.z === 0, ...extra });
    gridRecs.push(rec);
    return rec;
  };
  const dirOf = (a, b) => { const L = hyp(b.x - a.x, b.z - a.z); return { x: (b.x - a.x) / L, z: (b.z - a.z) / L }; };

  const handle = (axis, i, j, i2, j2, type) => {
    const a = intersections[ixId(i, j)], b = intersections[ixId(i2, j2)];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if (inRect(mx, mz, LAKE.park, 1)) return;
    const c = axis === 'x' ? a.z : a.x, ta = axis === 'x' ? a.x : a.z, tb = axis === 'x' ? b.x : b.z;
    if (consumed(axis, c, ta, tb)) return;
    // quick accept far from the river
    const dm = Math.min(distToRiver(a.x, a.z), distToRiver(mx, mz), distToRiver(b.x, b.z));
    if (dm > 320) { addGrid(type, axis, a, b); return; }
    const L = Math.abs(tb - ta), dirSgn = 1;
    const P = (t) => (axis === 'x' ? { x: t, z: c } : { x: c, z: t });
    const land = (t) => { const p = P(t); return latOf(p.x, p.z) > CORR && !lakeWet(p.x, p.z); };
    const step = 2;
    const nS = Math.ceil(L / step);
    const samples = [];
    for (let k = 0; k <= nS; k++) { const t = ta + (tb - ta) * k / nS; samples.push(land(t)); }
    if (samples.every(Boolean)) { addGrid(type, axis, a, b); return; }
    if (samples.every(v => !v)) return;
    // stubs from each end that is land
    const dirU = (tb - ta) >= 0 ? 1 : -1;
    void dirSgn;
    const stubFrom = (nodeEnd, endIsA) => {
      const arr = endIsA ? samples : [...samples].reverse();
      if (!arr[0]) return;
      let k = 0; while (k + 1 < arr.length && arr[k + 1]) k++;
      if (k >= arr.length - 1) return;                       // fully land handled above
      const dir = endIsA ? dirU : -dirU;                      // travelling from the node towards the river
      const t0 = endIsA ? ta : tb;
      const tCut = t0 + dir * (k * L / nS);
      // root of latOf = 0 beyond the cut
      let t = tCut, ft = latOf(P(t).x, P(t).z);
      let found = false;
      for (let m = 0; m < 400; m++) {
        const tn = t + dir * 0.5, fn = latOf(P(tn).x, P(tn).z);
        if (fn <= 0) { let lo = t, hi = tn; for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (latOf(P(mid).x, P(mid).z) > 0) lo = mid; else hi = mid; } t = (lo + hi) / 2; found = true; break; }
        t = tn; ft = fn;
      }
      void ft;
      if (!found) return;
      const root = P(t);
      const rn = riverNear(root.x, root.z), bk = BANK(rn.side);
      const pr = polyProject(bk.poly, bk.cum, root.x, root.z, 200);
      if (!pr || pr.d > 6) return;                           // beyond the end of the boulevard (world edge)
      const gd = axis === 'x' ? { x: dir, z: 0 } : { x: 0, z: dir };
      const theta = Math.asin(Math.min(1, Math.abs(gd.x * pr.tz - gd.z * pr.tx))) * 180 / Math.PI;
      stubs.push({ axis, type, nodeEnd, a, b, endIsA, dir: gd, bank: bk, s: pr.s, root: { x: pr.x, z: pr.z }, theta, P, tRoot: t, t0, ta, tb });
    };
    stubFrom(a, true); stubFrom(b, false);
  };
  for (let j = 0; j <= N_CELLS; j++) for (let i = 0; i < N_CELLS; i++) handle('x', i, j, i + 1, j, roadTypeForIndex(j));
  for (let i = 0; i <= N_CELLS; i++) for (let j = 0; j < N_CELLS; j++) handle('z', i, j, i, j + 1, roadTypeForIndex(i));

  // ----- resolve taps: angle rule, spacing, interchange noses ----------------------------------------------------------------
  const rank = { arterial: 3, avenue: 2, street: 1 };
  const rampTaps = taps.map(t => t.filter(q => q.ramp));
  let cutAngle = 0, cutSpacing = 0, cutNose = 0, curved = 0, riro = 0, tees = 0, bridgeStubs = 0;
  // candidates sorted by (bank, s)
  const cand = stubs.filter(s => {
    if (s.theta < 35) { cutAngle++; return false; }
    // a stub whose grid node is inside a bridging line's consumed range is part of the bridge approach: drop
    return true;
  }).sort((p, q) => p.bank.idx - q.bank.idx || p.s - q.s || rank[q.type] - rank[p.type]);
  const accepted = [];
  for (const s of cand) {
    const nose = rampTaps[s.bank.idx].reduce((m, q) => Math.min(m, Math.abs(q.s - s.s)), Infinity);
    if (nose < 35) { cutNose++; s.rejected = 'nose'; continue; }
    // spacing vs accepted taps (keep higher class)
    const clash = accepted.filter(q => q.bank === s.bank && Math.abs(q.s - s.s) < TAP_MIN_GAP);
    if (clash.length) {
      const best = clash.reduce((m, q) => (rank[q.type] > rank[m.type] ? q : m), clash[0]);
      if (rank[s.type] > rank[best.type] && clash.length === 1) { best.rejected = 'spacing'; accepted.splice(accepted.indexOf(best), 1); cutSpacing++; }
      else { s.rejected = 'spacing'; cutSpacing++; continue; }
    }
    s.riro = nose < TAP_RIRO;
    accepted.push(s);
  }
  // curved last stretch (35-60 deg) and straight T (>= 60)
  for (const s of accepted) {
    const { a, b, endIsA, type, axis } = s;
    const nodeEnd = s.nodeEnd;
    const q = polyAt(s.bank.poly, s.bank.cum, s.s);
    let tn = tapNear(s.bank.idx, s.s, 8);
    // end point on boulevard
    let E = { x: q.x, z: q.z }, curve = null;
    if (s.theta < 60) {
      // S-curve over the last 55 m: Hermite from P_start (on the grid line) to E' on the boulevard, arriving perpendicular
      const tau = { x: q.tx, z: q.tz };
      const sgnAlong = (s.dir.x * tau.x + s.dir.z * tau.z) >= 0 ? 1 : -1;
      const phiRad = (90 - s.theta) * Math.PI / 180;
      const sE = s.s - sgnAlong * 0.5 * 55 * Math.sin(phiRad);       // arrive part-way back: the curve turns towards the boulevard normal
      if (sE > 0 && sE < s.bank.cum[s.bank.cum.length - 1]) {
        const e2 = polyAt(s.bank.poly, s.bank.cum, sE);
        // river-ward normal of the boulevard at e2 (arrival heading)
        let nrm = { x: -e2.tz, z: e2.tx };
        const toRiver = (() => { const rn = riverNear(e2.x, e2.z); const rp = riverPoints[rn.i]; return (rp.x - e2.x) * nrm.x + (rp.z - e2.z) * nrm.z; })();
        if (toRiver < 0) nrm = { x: -nrm.x, z: -nrm.z };
        const back = Math.min(55, Math.abs(s.tRoot - s.t0));           // never start behind the grid node: the road would fold back on itself
        const startT = s.tRoot - (s.tRoot - s.t0 > 0 ? 1 : -1) * back;
        const P0 = s.P(startT);
        const ch = hyp(e2.x - P0.x, e2.z - P0.z);
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, t2 = t * t, t3 = t2 * t;
          const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
          pts.push({ x: h00 * P0.x + h10 * ch * 0.9 * s.dir.x + h01 * e2.x + h11 * ch * 0.9 * nrm.x, z: h00 * P0.z + h10 * ch * 0.9 * s.dir.z + h01 * e2.z + h11 * ch * 0.9 * nrm.z });
        }
        const mr = minRadius(pts, 10);
        if (mr >= 60) { curve = { pts, e2, sE, startT }; E = { x: e2.x, z: e2.z }; }
      }
      if (!curve) { cutAngle++; s.rejected = 'curve'; continue; }
    }
    if (curve) curved++;
    // tap node on the boulevard
    const sTap = curve ? curve.sE : s.s;
    let tap = tapNear(s.bank.idx, sTap, 20);
    if (tap && !tap.ramp) tap = null;
    if (!tap) tap = addTap(s.bank.idx, sTap, { kind: 'tee', node: net.node(E.x, E.z, 'tee', { y: LEVELS.road }), type, riro: s.riro, ramp: false });
    const T = tap.node;
    if (type !== 'street' && !s.riro) T.signal = true;
    if (s.riro) { T.riro = true; riro++; }
    if (tap.type === undefined || rank[type] > rank[tap.type]) tap.type = type;
    tees++;
    // grid road from the grid node to the start of the curve / the tap
    if (curve) {
      const startP = s.P(curve.startT);
      const nS = net.node(startP.x, startP.z, 'shape', { y: LEVELS.road });
      // keep the straight part only if it is long enough
      const dStraight = Math.abs(curve.startT - s.t0);
      let straightNode = nodeEnd;
      if (dStraight > 6 && (curve.startT - s.t0) * (s.tRoot - s.t0) > 0) {
        const r1 = endIsA ? addGrid(type, axis, nodeEnd, nS) : addGrid(type, axis, nS, nodeEnd);
        void r1; straightNode = nS;
      } else straightNode = nodeEnd;
      const rawPts = curve.pts.map(p => ({ x: p.x, z: p.z, y: LEVELS.road }));
      rawPts[0] = { x: straightNode.x, z: straightNode.z, y: LEVELS.road }; rawPts[rawPts.length - 1] = { x: T.x, z: T.z, y: LEVELS.road };
      const cCum = polyCum(rawPts), cLen = cCum[cCum.length - 1];
      const nSeg = Math.max(1, Math.floor(cLen / 12));
      const pts = [];
      for (let m = 0; m <= nSeg; m++) { const q = polyAt(rawPts, cCum, cLen * m / nSeg); pts.push({ x: q.x, z: q.z, y: LEVELS.road }); }
      pts[0] = { x: straightNode.x, z: straightNode.z, y: LEVELS.road }; pts[pts.length - 1] = { x: T.x, z: T.z, y: LEVELS.road };
      // from node to the tap: record direction a->b = along a (west/north) -> b for grid semantics only when straight; curves run node -> tap
      net.chain(pts, straightNode, T, { type, kind: 'connector', structure: 'grade', axis: null });
    } else {
      const rr = addGrid(type, axis, nodeEnd, T);
      // keep the "a is west / north of b" convention of grid roads
      const aN = rr.from, bN = rr.to;
      if ((axis === 'x' && aN.x > bN.x) || (axis === 'z' && aN.z > bN.z)) { rr.from = bN; rr.to = aN; }
    }
    void a; void b; void tn;
  }

  // ----- dead nodes / cross streets under approaches ---------------------------------------------------------------------------------
  // cross streets of a consumed node (inside a bridging line's [G_A, G_B]) are cut when the deck is lower than 5.7 m there
  const cut = [];
  const markCut = (rec, why) => { if (!rec.dead) { net.remove(rec); cut.push({ rec, why, info: { type: rec.type, a: { x: rec.from.x, z: rec.from.z }, b: { x: rec.to.x, z: rec.to.z } } }); } };
  const liveGrid = () => gridRecs.filter(r => !r.dead);
  for (const br of bridgeInfos) {
    for (const rec of liveGrid()) {
      if (rec.axis === br.axis) continue;
      // cross segment touching the bridging line: one end within the consumed range on the line
      for (const nd of [rec.from, rec.to]) {
        const onLine = br.axis === 'x' ? Math.abs(nd.z - br.c) < 0.5 : Math.abs(nd.x - br.c) < 0.5;
        if (!onLine) continue;
        const t = br.axis === 'x' ? nd.x : nd.z;
        if (t > br.consumedLo + 1e-6 && t < br.consumedHi - 1e-6) {
          if (approachY_(br, t) < UNDER_CLEAR) markCut(rec, `bridge${br.k}`);
        }
      }
    }
  }
  // ramps / approaches over grid pieces: cut when the structure is lower than 5.7 m at the crossing
  const rampLines = [];
  for (const ix of interchanges) for (const rp of ix.plan.ramps) rampLines.push({ ix, rp });
  for (const br of bridgeInfos) if (br.skew) {        // the oblique bridge as a pseudo ramp: pieces under it are cut, pieces at its ground junctions stay
    const pts = [];
    for (let t = 0; t < br.tB; t += 15) { const q = br.P(t); pts.push({ x: q.x, z: q.z, y: approachY_(br, t) }); }
    const q = br.P(br.tB); pts.push({ x: q.x, z: q.z, y: approachY_(br, br.tB) });
    rampLines.push({ ix: br.ix[0], rp: { pts }, chain: new Set(br.nodeList.map(q => q.node)) });
  }
  for (const { ix, rp, chain } of rampLines) {
    const pts = rp.final || rp.pts;
    for (const rec of liveGrid()) {
      const A = rec.from, B = rec.to;
      const bx0 = Math.min(A.x, B.x) - 8, bx1 = Math.max(A.x, B.x) + 8, bz0 = Math.min(A.z, B.z) - 8, bz1 = Math.max(A.z, B.z) + 8;
      for (let m = 0; m < pts.length - 1; m++) {
        const p = pts[m], q = pts[m + 1];
        if (Math.max(p.x, q.x) < bx0 || Math.min(p.x, q.x) > bx1 || Math.max(p.z, q.z) < bz0 || Math.min(p.z, q.z) > bz1) continue;
        // closest approach between the two segments within half widths
        const hit = segSegIntersect(p, q, A, B);
        let near = !!hit;
        if (!near) {
          const dd = Math.min(distSegPoint(p, A, B), distSegPoint(q, A, B), distSegPoint(A, p, q), distSegPoint(B, p, q));
          near = dd < (rec.width / 2 + 5);
        }
        if (!near) continue;
        const y = hit ? p.y + (q.y - p.y) * hit.t : Math.min(p.y, q.y);
        if (y < UNDER_CLEAR && !(chain && y < 0.5 && (chain.has(rec.from) || chain.has(rec.to)))) { markCut(rec, `ix${ix.id}`); break; }
      }
      if (rec.dead) continue;
    }
  }
  // also the deck over grid pieces on the bridging lines' approach chains (parallel streets crossing the approach between nodes cannot happen: grid)

  // ----- no five-way junctions (issue #114): an oblique bridge lands on a crossing that already has four arms. The bridge takes the place of the
  // arm next to it (smallest angle, then the lower class), so the junction stays a crossroads; the traffic of that arm uses the next streets.
  for (const br of bridgeInfos) if (br.skew) for (const rec of [br.recs[0], br.recs[br.recs.length - 1]]) {
    const nd = br.nodeList[rec === br.recs[0] ? 0 : br.nodeList.length - 1].node;
    const arms = net.recs.filter(r => !r.dead && (r.from === nd || r.to === nd));
    if (arms.length < 5) continue;
    const head = (r) => { const o = r.from === nd ? r.to : r.from; return dirOf(nd, o); };
    const h = head(rec), dot = (r) => { const q = head(r); return +(q.x * h.x + q.z * h.z).toFixed(3); };
    const arm = arms.filter(r => gridRecs.includes(r)).sort((p, q) => dot(q) - dot(p) || rank[p.type] - rank[q.type])[0];
    if (arm) markCut(arm, 'fiveway');
  }

  // ----- dangling street stubs (issue #71 item 4): a grid street piece whose far end is a node with no other road is removed cleanly ------------
  {
    let again = true;
    while (again) {
      again = false;
      const deg = new Map();
      for (const r of net.recs) if (!r.dead) { deg.set(r.from, (deg.get(r.from) || 0) + 1); deg.set(r.to, (deg.get(r.to) || 0) + 1); }
      for (const r of liveGrid()) {
        if (r.type !== 'street') continue;
        const gridEnd = (nd) => nd.kind === 'grid' && deg.get(nd) === 1;
        if (gridEnd(r.from) || gridEnd(r.to)) { markCut(r, 'stub'); again = true; break; }
      }
    }
  }

  // ----- boulevard chains ---------------------------------------------------------------------------------------------------------
  const boulevards = [];
  const BL = ROAD_SPECS_V2.boulevard;
  for (const bk of banks) {
    const sList = taps[bk.idx].filter(t => !t.node.deadTap).sort((p, q) => p.s - q.s);
    const total = bk.cum[bk.cum.length - 1];
    const startP = polyAt(bk.poly, bk.cum, 0), endP = polyAt(bk.poly, bk.cum, total);
    const n0 = net.node(startP.x, startP.z, 'gate', { y: LEVELS.road, gateway: true }), n1 = net.node(endP.x, endP.z, 'gate', { y: LEVELS.road, gateway: true });
    const seq = [{ s: 0, node: n0 }, ...sList.filter(t => t.s > 10 && t.s < total - 10).map(t => ({ s: t.s, node: t.node })), { s: total, node: n1 }];
    const chainIds = [];
    const bRecs = [];
    const cid = net.chainId();
    for (let k = 0; k < seq.length - 1; k++) {
      const p = seq[k], q = seq[k + 1];
      const L = q.s - p.s;
      const nC = Math.max(1, Math.round(L / BLVD.CHORD));
      const pts = [];
      for (let m = 0; m <= nC; m++) { const r = polyAt(bk.poly, bk.cum, p.s + L * m / nC); pts.push({ x: r.x, z: r.z, y: LEVELS.road }); }
      pts[0] = { x: p.node.x, z: p.node.z, y: LEVELS.road }; pts[nC] = { x: q.node.x, z: q.node.z, y: LEVELS.road };
      const recs = net.chain(pts, p.node, q.node, { type: 'boulevard', kind: 'boulevard', structure: 'grade', lanes: BL.lanes, lanesF: 3, lanesB: 3, median: BL.median, chainId: cid });
      bRecs.push(...recs);
    }
    chainIds.push(cid);
    boulevards.push({ id: boulevards.length, bank: bk.bank, chainIds, offsetProfile: bk.offsetProfile, length: +total.toFixed(1), minRadius: +bk.minR.toFixed(0), roadRecs: bRecs, gates: [n0.id, n1.id], protectedSites: bk.sites });
  }

  // ----- pedestrianised streets (relocate.js): plain grid pieces inside a car-free district ---------------------------------------------
  for (const c of CLOSED_STREETS) for (const r of liveGrid()) {
    if (r.type === 'street' && [r.from, r.to].every(n => n.x >= c.x0 && n.x <= c.x1 && n.z >= c.z0 && n.z <= c.z1)) net.close(r);
  }

  // ----- finalize ---------------------------------------------------------------------------------------------------------------------
  const roads = net.finalize();
  for (const n of intersections) {
    if (n.kind === 'grid') { n.dead = n.roads.length === 0; if (n.dead) n.kind = 'dead'; }
  }
  const gridDead = intersections.filter(n => n.kind === 'dead').length;

  // ----- bridges[] --------------------------------------------------------------------------------------------------------------------
  const bridges = bridgeInfos.map((br, id) => ({
    id, type: 'arterial', axis: br.skew ? br.axisOrig : br.axis, width: br.hasRail ? spec8.width : ROAD_TYPES.arterial.width,
    a: { x: br.P(br.nodeList.find(q => q.node.kind !== 'grade' || true).t).x, z: 0 }, b: { x: 0, z: 0 },
    roadIds: br.mainRecs.map(r => r.id), approachIds: br.recs.filter(r => r.kind === 'approach' || r.kind === 'grid').map(r => r.id), hasRailAbove: br.hasRail,
    interchangeIds: br.ix.map(q => q.id), origRoads: br.origRoads,
  }));
  bridgeInfos.forEach((br, id) => {
    const m = br.mainRecs;
    bridges[id].a = { x: m[0].from.x, z: m[0].from.z };
    bridges[id].b = { x: m[m.length - 1].to.x, z: m[m.length - 1].to.z };
  });

  return { net, roads, banks, boulevards, interchanges, bridgeInfos, bridges, skewReport, stats: { cutAngle, cutSpacing, cutNose, curved, riro, tees, gridDead }, cuts: cut, rampRecs: rampRoads, taps, sg, riverNear, latOf, CORR };
}
function distSegPoint(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2, 0, 1);
  return hyp(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

/** road classes of roadsV2, readable by consumers (`ROAD_TYPES[r.type]`) without changing the plan JSON (non-enumerable) */
export const ROADS_V2_TYPES = { boulevard: ROAD_SPECS_V2.boulevard, ramp: ROAD_SPECS_V2.ramp };
export function installRoadTypes(RT) {
  for (const [k, v] of Object.entries(ROADS_V2_TYPES)) if (!Object.prototype.hasOwnProperty.call(RT, k)) Object.defineProperty(RT, k, { value: v, enumerable: false, configurable: true, writable: true });
}

// ---------------------------------------------------------------------------------------------------------------------
//  per-segment block widths: B4 (z = 0, x -840 .. -360, 8 lanes, ROW 44 m) widens the blocks beside it (RFC 0001 B.3 / D1)
// ---------------------------------------------------------------------------------------------------------------------
export function widenB4Blocks(blocks, { lines, N_CELLS }) {
  const zi = Math.round((0 - lines[0]) / (lines[1] - lines[0]));          // grid line index of z = 0
  const hw = ROAD_SPECS_V2.arterial8.width / 2;
  for (const b of blocks) {
    if (b.i < 9 || b.i > 12) continue;
    if (b.j === zi - 1) b.maxZ = lines[zi] - hw;
    else if (b.j === zi) b.minZ = lines[zi] + hw;
    else continue;
    b.cz = (b.minZ + b.maxZ) / 2; b.d = b.maxZ - b.minZ; b.b4 = true;
  }
  void N_CELLS;
}

// ---------------------------------------------------------------------------------------------------------------------
//  C. block poly + lot clipping
// ---------------------------------------------------------------------------------------------------------------------
const hull = (pts) => {
  const p = [...pts].sort((a, b) => a.x - b.x || a.z - b.z);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
};


/** a compound whose lot was trimmed by the boulevard: drop towers that no longer fit, clip the flat items (greenery, play, bikes, podium) to the new rect */
function fitCompound(c, lot, r, rec) {
  const inside = (t, m = 0.5) => t.x - t.w / 2 >= r.minX - m && t.x + t.w / 2 <= r.maxX + m && t.z - t.d / 2 >= r.minZ - m && t.z + t.d / 2 <= r.maxZ + m;
  // towers that stick out of the trimmed rect are moved to the nearest free spot inside it (>= 8 m gap to the others); only what cannot be placed is dropped
  const mine = c.towers.filter(t => t.lotId === lot.id);
  const clash = (t, o) => Math.abs(t.x - o.x) < (t.w + o.w) / 2 + 8 && Math.abs(t.z - o.z) < (t.d + o.d) / 2 + 8;
  const placed = mine.filter(t => inside(t));
  for (const t of mine.filter(q => !inside(q)).sort((p, q) => q.w * q.d - p.w * p.d)) {
    let best = null;
    for (let x = r.minX + t.w / 2 + 1; x <= r.maxX - t.w / 2 - 1; x += 2) for (let z = r.minZ + t.d / 2 + 1; z <= r.maxZ - t.d / 2 - 1; z += 2) {
      const q = { x, z, w: t.w, d: t.d };
      if (placed.some(o => clash(q, o))) continue;
      const dd = (x - t.x) ** 2 + (z - t.z) ** 2;
      if (!best || dd < best.dd) best = { x, z, dd };
    }
    if (best) { t.x = +best.x.toFixed(1); t.z = +best.z.toFixed(1); t.moved = true; placed.push(t); rec.violations.push(`compound ${c.id}: a tower was moved ${Math.sqrt(best.dd).toFixed(0)} m inside the trimmed lot`); }
  }
  const dropped = c.towers.filter(t => t.lotId === lot.id && !inside(t));
  if (dropped.length) {
    rec.residentsRemoved += dropped.reduce((q, t) => q + t.residents, 0);
    c.towers = c.towers.filter(t => !dropped.includes(t));
    rec.violations.push(`compound ${c.id}: ${dropped.length} tower(s) removed (lot trimmed by the boulevard)`);
  }
  const clipItem = (it) => {
    if (!it || it.w === undefined) return it;
    const x0 = Math.max(it.x - it.w / 2, r.minX + 1), x1 = Math.min(it.x + it.w / 2, r.maxX - 1), z0 = Math.max(it.z - it.d / 2, r.minZ + 1), z1 = Math.min(it.z + it.d / 2, r.maxZ - 1);
    if (x1 - x0 < 3 || z1 - z0 < 3) return null;
    if (x1 - x0 >= it.w - 0.01 && z1 - z0 >= it.d - 0.01) return it;
    const out = { ...it, x: +((x0 + x1) / 2).toFixed(1), z: +((z0 + z1) / 2).toFixed(1), w: +(x1 - x0).toFixed(1), d: +(z1 - z0).toFixed(1) };
    if (it.shops) out.shops = Math.max(2, Math.round(it.shops * Math.max(out.w, out.d) / Math.max(it.w, it.d)));
    return out;
  };
  for (const k of ['greenery', 'bikes']) c[k] = c[k].map(clipItem).filter(Boolean);
  if (c.play) c.play = clipItem(c.play) || c.play;
  if (c.annexPlay) c.annexPlay = clipItem(c.annexPlay) || c.annexPlay;
  if (c.podium) { const pd = clipItem(c.podium); if (pd) { c.podium = pd; if (lot.shopUnits !== undefined) lot.shopUnits = pd.shops; } }
  c.residents = c.towers.reduce((q, t) => q + t.residents, 0);
  const units = c.towers.reduce((q, t) => q + t.units, 0) || 1;
  c.vacancy = +(c.towers.reduce((q, t) => q + t.vacancy * t.units, 0) / units).toFixed(3);
  c.parking = { ...c.parking, spaces: Math.round(c.residents * 0.45) };
  lot.towerCount = c.towers.filter(t => t.lotId === lot.id).length;
}

export function clipBlocksAndLots(ctx, v2) {
  const { blocks, lots, landmarks, compounds, riverPoints, distToRiver, shopUnitsOf, residentsOfLot } = ctx;
  const CORR = BLVD.HALF_ROW + BLVD.SETBACK;
  const lotRemoved = new Map();            // lotId -> reason
  const lotReports = new Map(v2.interchanges.map(ix => [ix.id, []]));
  const rec = { blocksClipped: 0, blocksToRiverside: 0, blocksToInterchange: 0, lotsTrimmed: 0, lotsRemoved: 0, residentsRemoved: 0, violations: [] };
  const rectOf = (o) => ({ minX: o.minX, maxX: o.maxX, minZ: o.minZ, maxZ: o.maxZ });
  const riverIdx = (x, z) => { let bi = 0, bd = Infinity; for (let i = 0; i < riverPoints.length; i += 4) { const d = (riverPoints[i].x - x) ** 2 + (riverPoints[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };

  // corridor chords (all banks) and ramp buffers
  const chords = [];
  for (const bk of v2.banks) for (let i = 0; i < bk.poly.length - 1; i++) chords.push({ a: bk.poly[i], b: bk.poly[i + 1], bank: bk.idx, hw: CORR });
  // 8-lane B4 (44 m ROW): the blocks beside it were widened a priori, but the approach ends a little east of the widened blocks
  for (const rd of v2.roads) if ((rd.width === ROAD_SPECS_V2.arterial8.width && rd.kind !== 'bridge') || rd.kind === 'connector') chords.push({ a: rd.a, b: rd.b, bank: -1, hw: rd.width / 2 });
  // oblique A' bridges (issue #71): their ground / approach chords cut across blocks (ROW + 2 m setback)
  const skewChains = new Set(v2.bridgeInfos.filter(b => b.skew).map(b => b.chainId));
  const skewChords = v2.roads.filter(rd => skewChains.has(rd.chainId) && rd.kind !== 'bridge').map(rd => ({ a: rd.a, b: rd.b, bank: -1, hw: rd.width / 2 + 2 }));
  chords.push(...skewChords);
  const ramps = [];
  for (const ix of v2.interchanges) for (const rp of ix.plan.ramps) ramps.push({ ix, pts: rp.pts, cum: polyCum(rp.pts), half: (ix.wide ? 6 : 4) + 3 });
  const nearChords = (r, m) => chords.filter(c => Math.min(c.a.x, c.b.x) - m - c.hw <= r.maxX && Math.max(c.a.x, c.b.x) + m + c.hw >= r.minX && Math.min(c.a.z, c.b.z) - m - c.hw <= r.maxZ && Math.max(c.a.z, c.b.z) + m + c.hw >= r.minZ);
  // an axis-aligned chord (the widened B4 approach) ends square: its ROW is a box, not a capsule (the capsule cap trimmed the station lot beside x = -840)
  const hitChord = (r, c) => {
    if (c.bank < 0 && (Math.abs(c.a.z - c.b.z) < 1e-6 || Math.abs(c.a.x - c.b.x) < 1e-6)) {
      const bx0 = Math.min(c.a.x, c.b.x) - (Math.abs(c.a.x - c.b.x) < 1e-6 ? c.hw : 0), bx1 = Math.max(c.a.x, c.b.x) + (Math.abs(c.a.x - c.b.x) < 1e-6 ? c.hw : 0);
      const bz0 = Math.min(c.a.z, c.b.z) - (Math.abs(c.a.z - c.b.z) < 1e-6 ? c.hw : 0), bz1 = Math.max(c.a.z, c.b.z) + (Math.abs(c.a.z - c.b.z) < 1e-6 ? c.hw : 0);
      return r.minX < bx1 && r.maxX > bx0 && r.minZ < bz1 && r.maxZ > bz0;
    }
    return rectPolyDist(r, [c.a, c.b], c.hw + 1) < c.hw;
  };
  const hitsCorr = (r, cs) => cs.some(c => hitChord(r, c));
  const rampHit = (r) => ramps.filter(q => rectPolyDist(r, q.pts, q.half + 2) < q.half);
  // Blocks / lots near the river are always checked; further inland only those that really stand in the ROW of an oblique approach
  // or on a ramp (issue #114): the setbacks do not apply there.
  const INLAND = 330;
  const inApproach = (o) => skewChords.some(c => hitChord(o, { ...c, hw: c.hw - 2 }));
  const builtRamps = v2.roads.filter(rd => rd.kind === 'ramp');   // the drawn segments: short links leave the planned curve (`ramps`)
  const onRamp = (o) => builtRamps.some(rd => rectPolyDist(o, [rd.a, rd.b], rd.width / 2 + 1) < rd.width / 2);

  // ---- blocks: poly against the corridor, occupancy by ramps ----
  const blockInfo = [];
  for (const b of blocks) {
    const r = rectOf(b);
    if (distToRiver(b.cx, b.cz) > INLAND && !inApproach(r)) continue;
    const cs = nearChords(r, CORR);
    const rh = rampHit(r);
    if (!cs.length && !rh.length) continue;
    let poly = [{ x: b.minX, z: b.minZ }, { x: b.maxX, z: b.minZ }, { x: b.maxX, z: b.maxZ }, { x: b.minX, z: b.maxZ }];
    const area0 = polyArea(poly);
    const touching = cs.filter(c => hitChord(r, c));
    if (touching.length) {
      // keep the side that holds the block centre (larger side when the centre is inside the ROW)
      const half = (side) => {
        let q = poly;
        for (const c of touching) {
          const mx = (c.a.x + c.b.x) / 2, mz = (c.a.z + c.b.z) / 2, L = hyp(c.b.x - c.a.x, c.b.z - c.a.z);
          let nx = -(c.b.z - c.a.z) / L, nz = (c.b.x - c.a.x) / L;
          if (c.bank < 0) { if ((b.cx - mx) * nx + (b.cz - mz) * nz < 0) { nx = -nx; nz = -nz; } }   // widened road: keep the block's own side
          else { const ri = riverPoints[riverIdx(mx, mz)]; if ((mx - ri.x) * nx + (mz - ri.z) * nz < 0) { nx = -nx; nz = -nz; } }   // land side normal
          const k = c.bank < 0 ? 1 : side;
          q = clipHalfPlane(q, mx + nx * c.hw * k, mz + nz * c.hw * k, nx * k, nz * k);
          if (q.length < 3) return [];
        }
        return q;
      };
      const land = half(1), riverSide_ = half(-1);
      poly = polyArea(land) >= polyArea(riverSide_) ? land : riverSide_;
      b.landSide = poly === land;
    }
    if (poly.length < 3) poly = [];
    const frac = poly.length ? polyArea(poly) / area0 : 0;
    blockInfo.push({ b, poly, frac, rh });
    if (touching.length) {
      b.poly = poly.map(p => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) }));
      b.clipFrac = +frac.toFixed(3);
      rec.blocksClipped++;
    }
  }
  // ---- ramp footprints per interchange: blocks used ----
  const blocksUsed = new Map(v2.interchanges.map(ix => [ix.id, []]));
  for (const info of blockInfo) {
    const { b, rh } = info;
    if (!rh.length) continue;
    let occ = 0, n = 0;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = b.minX + (i + 0.5) * (b.maxX - b.minX) / 8, z = b.minZ + (j + 0.5) * (b.maxZ - b.minZ) / 8;
      n++;
      if (rh.some(q => polyProject(q.pts, q.cum, x, z).d < q.half + 10)) occ++;
    }
    info.occ = occ / n;
    for (const q of new Set(rh.map(q => q.ix.id))) blocksUsed.get(q).push(b.id);
  }
  // zone changes (never touch civic blocks)
  for (const info of blockInfo) {
    const { b } = info;
    if (b.zone === 'civic' || b.zone === 'lakePark') continue;
    const wasBuildable = ['cbd', 'commercial', 'resHigh', 'resLow', 'industrial'].includes(b.zone);
    if (info.occ !== undefined && info.occ >= 0.45 && wasBuildable) { b.zone = 'interchange'; rec.blocksToInterchange++;
      const ixId_ = info.rh[0].ix.id;
      for (const lid of b.lots) { const L = lots[lid]; lotRemoved.set(lid, `ix${ixId_}`); lotReports.get(ixId_).push({ use: L.use, x: L.x, z: L.z, zone: true }); }
      continue; }
    if (b.clipFrac !== undefined && b.clipFrac < 0.4 && wasBuildable) { b.zone = 'riverside'; rec.blocksToRiverside++; for (const lid of b.lots) lotRemoved.set(lid, 'zone'); }
  }

  // ---- lots ----
  const tryTrim = (lot, cs, soft) => {
    const r0 = rectOf(lot);
    const w0 = r0.maxX - r0.minX, d0 = r0.maxZ - r0.minZ;
    const horizFront = lot.frontage === 'north' || lot.frontage === 'south';
    const minW = (soft ? 0.45 : horizFront ? 0.6 : 0.7) * w0, minD = (soft ? 0.45 : horizFront ? 0.7 : 0.6) * d0;
    const ok = (r) => r.maxX - r.minX >= minW && r.maxZ - r.minZ >= minD && !hitsCorr(r, cs);
    let best = null;
    const consider = (r) => { if (ok(r)) { const a = (r.maxX - r.minX) * (r.maxZ - r.minZ); if (!best || a > best.a) best = { r, a }; } };
    for (let k = 1; k <= 70; k++) {
      const dx = k * w0 / 100, dz = k * d0 / 100;
      consider({ ...r0, minX: r0.minX + dx }); consider({ ...r0, maxX: r0.maxX - dx });
      consider({ ...r0, minZ: r0.minZ + dz }); consider({ ...r0, maxZ: r0.maxZ - dz });
    }
    if (!best) {
      for (let kx = 2; kx <= 50; kx += 2) for (let kz = 2; kz <= 50; kz += 2) {
        const dx = kx * w0 / 100, dz = kz * d0 / 100;
        for (const [ax, az] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
          consider({ minX: r0.minX + (ax ? 0 : dx), maxX: r0.maxX - (ax ? dx : 0), minZ: r0.minZ + (az ? 0 : dz), maxZ: r0.maxZ - (az ? dz : 0) });
        }
      }
    }
    return best && best.r;
  };
  const setRect = (lot, r) => {
    lot.minX = +r.minX.toFixed(2); lot.maxX = +r.maxX.toFixed(2); lot.minZ = +r.minZ.toFixed(2); lot.maxZ = +r.maxZ.toFixed(2);
    lot.w = +(lot.maxX - lot.minX).toFixed(2); lot.d = +(lot.maxZ - lot.minZ).toFixed(2); lot.x = +((lot.minX + lot.maxX) / 2).toFixed(2); lot.z = +((lot.minZ + lot.maxZ) / 2).toFixed(2);
    lot.clipped = true;
  };
  const BUILDABLE_RELOC = new Set(['cbd', 'commercial', 'resHigh', 'resLow', 'industrial']);
  const relocateBlockLandmark = (lot, lm) => {
    const bOld = blocks[lot.blockId];
    let best = null;
    for (const b of blocks) {
      if (b.id === bOld.id || b.landmark !== null || !BUILDABLE_RELOC.has(b.zone) || b.clipFrac !== undefined) continue;
      if (b.w < lot.w - 0.5 || b.d < lot.d - 0.5) continue;
      const dist = hyp(b.cx - bOld.cx, b.cz - bOld.cz);
      if (dist > 300) continue;
      if (b.lots.some(id => lotRemoved.has(id) || lots[id].landmarkId !== null || lots[id].use === 'compound')) continue;
      const br = rectOf(b);
      if (rampHit(br).length || hitsCorr(br, nearChords(br, CORR))) continue;
      const score = dist + (Math.abs(b.w - lot.w) + Math.abs(b.d - lot.d)) * 10;
      if (!best || score < best.score || (score === best.score && b.id < best.b.id)) best = { b, score };
    }
    if (!best) return false;
    const bNew = best.b;
    for (const lid of bNew.lots) lotRemoved.set(lid, 'relocate');
    bOld.landmark = null;
    bOld.zone = 'riverside';
    rec.blocksToRiverside++;
    bNew.zone = 'civic';
    bNew.landmark = lm.id;
    lot.blockId = bNew.id;
    lot.minX = bNew.minX; lot.maxX = bNew.maxX; lot.minZ = bNew.minZ; lot.maxZ = bNew.maxZ;
    lot.w = bNew.w; lot.d = bNew.d; lot.x = bNew.cx; lot.z = bNew.cz;
    Object.assign(lm, { blockId: bNew.id, x: lot.x, z: lot.z, w: lot.w, d: lot.d, minX: lot.minX, maxX: lot.maxX, minZ: lot.minZ, maxZ: lot.maxZ });
    rec.violations.push(`relocated ${lot.use} (lm ${lm.id}) from block ${bOld.id} to ${bNew.id} (${lot.w}x${lot.d} m)`);
    return true;
  };
  const boulevardLots = [], keepKey = new Set();   // keepKey: lots removed by the #114 checks (see drawKey in cityPlan.js)
  const relevant = lots.filter(l => !lotRemoved.has(l.id) && (distToRiver(l.x, l.z) < INLAND || inApproach(l) || onRamp(l)));
  for (const lot of relevant) {
    if (lotRemoved.has(lot.id)) continue;
    const r = rectOf(lot);
    const protectedLot = lot.landmarkId !== null || lot.use === 'compound';
    const lm = lot.landmarkId !== null ? landmarks[lot.landmarkId] : null;
    const canRelocate = !!(lm && lm.scale === 'block' && !lm.stationId);
    const rh = rampHit(r);
    if (!rh.length && !protectedLot && onRamp(r)) { lotRemoved.set(lot.id, 'ramp'); keepKey.add(lot.id); continue; }
    if (rh.length) {
      if (canRelocate && relocateBlockLandmark(lot, lm)) continue;
      if (protectedLot) { rec.violations.push(`lot ${lot.id} (${lot.use}) under ramp of interchange ${rh[0].ix.id}`); }
      else { lotRemoved.set(lot.id, `ix${rh[0].ix.id}`); lotReports.get(rh[0].ix.id).push({ use: lot.use, x: lot.x, z: lot.z }); continue; }
    }
    const cs = nearChords(r, CORR);
    if (!cs.length || !hitsCorr(r, cs)) continue;
    const trimmed = tryTrim(lot, cs, protectedLot);
    const trimmedFrac = trimmed ? ((trimmed.maxX - trimmed.minX) * (trimmed.maxZ - trimmed.minZ)) / (lot.w * lot.d) : 0;
    if (canRelocate && trimmedFrac < 0.85 && relocateBlockLandmark(lot, lm)) continue;
    if (trimmed && lot.use === 'compound') fitCompound(compounds[lot.compoundId - 1], lot, trimmed, rec);
    if (trimmed) {
      const w0 = lot.w, d0 = lot.d; setRect(lot, trimmed); rec.lotsTrimmed++; boulevardLots.push({ id: lot.id, how: 'trimmed', use: lot.use, protectedLot, from: [+w0.toFixed(1), +d0.toFixed(1)], to: [lot.w, lot.d] });
      if (lot.shopUnits && shopUnitsOf) lot.shopUnits = shopUnitsOf(lot.use, lot);
      if (lm) Object.assign(lm, { x: lot.x, z: lot.z, w: lot.w, d: lot.d, minX: lot.minX, maxX: lot.maxX, minZ: lot.minZ, maxZ: lot.maxZ });
    } else if (protectedLot) { rec.violations.push(`lot ${lot.id} (${lot.use}) still touches the boulevard ROW`); }
    else { lotRemoved.set(lot.id, 'boulevard'); if (distToRiver(lot.x, lot.z) >= INLAND) keepKey.add(lot.id); boulevardLots.push({ id: lot.id, how: 'removed', use: lot.use }); }
  }
  for (const l of lots) if (lotRemoved.has(l.id)) { l.drop = true; l.keepKey = keepKey.has(l.id); rec.lotsRemoved++; rec.residentsRemoved += residentsOfLot(l); }
  // ---- per-interchange street cuts ----
  const cutsBy = new Map();
  for (const c of v2.cuts) {
    let key = c.why;
    if (key.startsWith('bridge')) { const br = v2.bridgeInfos[+key.slice(6)]; key = `ix${br.ix[0].id}`; }
    (cutsBy.get(key) || cutsBy.set(key, []).get(key)).push(c.info);
  }
  const removedBy = {};
  for (const why of lotRemoved.values()) { const k = why.startsWith('ix') ? 'interchange' : why; removedBy[k] = (removedBy[k] || 0) + 1; }
  rec.removedBy = removedBy;
  v2.clip = { ...rec, lotRemovedBy: lotRemoved, boulevardLots, lotReports, blocksUsed, cutsBy };
  return v2.clip;
}

// ---------------------------------------------------------------------------------------------------------------------
//  plan fields produced by roadsV2 (merged into the plan object)
// ---------------------------------------------------------------------------------------------------------------------
export function roadsV2Plan(v2, LEVELS, ROAD_TYPES) {
  const clip = v2.clip;
  const interchanges = v2.interchanges.map(ix => {
    const pl = ix.plan;
    const rampIds = ix.rampRecs.map(r => r.id);
    const pts = [];
    for (const rp of pl.ramps) for (const p of rp.pts) pts.push({ x: p.x, z: p.z });
    const footprint = hull(pts).map(p => ({ x: +p.x.toFixed(1), z: +p.z.toFixed(1) }));
    const cuts = (clip.cutsBy.get(`ix${ix.id}`) || []).map(c => ({ type: c.type, a: c.a, b: c.b }));
    return {
      id: ix.id, bridgeId: ix.bridgeIdx, bank: ix.bank, type: pl.type, rampRoadIds: rampIds, footprint,
      report: {
        requested: ix.request, tried: ix.tried, forced: !!pl.forced, conflicts: pl.conflicts, crossingAngle: +pl.theta.toFixed(1),
        blocksUsed: clip.blocksUsed.get(ix.id) || [], streetsCut: cuts, lotsRemoved: clip.lotReports.get(ix.id) || [],
        ramps: pl.ramps.map(r => ({ name: r.name, lengthM: +r.len.toFixed(1), gradePct: +(r.grade * 100).toFixed(2), minRadiusM: +(r.minR === Infinity ? 0 : r.minR).toFixed(0), minRiverDistM: +r.minRiver.toFixed(1) })),
      },
    };
  });
  const RT = { ...ROAD_TYPES, ...ROADS_V2_TYPES };
  return {
    LEVELS: { ...LEVELS, bridgeDeckHigh: DECK_HIGH },
    ROAD_TYPES: RT,
    interchanges,
    skewBridges: v2.skewReport,
    roadsV2Stats: { ...v2.stats, clip: { blocksClipped: clip.blocksClipped, blocksToRiverside: clip.blocksToRiverside, blocksToInterchange: clip.blocksToInterchange, lotsTrimmed: clip.lotsTrimmed, lotsRemoved: clip.lotsRemoved, residentsRemoved: clip.residentsRemoved, removedBy: clip.removedBy, violations: clip.violations, protectedTrims: clip.boulevardLots.filter(q => q.protectedLot) }, streetsCut: v2.cuts.length },
    boulevards: v2.boulevards.map(b => ({ id: b.id, bank: b.bank, chainIds: b.chainIds, offsetProfile: b.offsetProfile, length: b.length, minRadius: b.minRadius, gates: b.gates, protectedSites: b.protectedSites })),
  };
}
