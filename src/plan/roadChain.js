// =====================================================================
//  roadChain - road graph builder for the roadsV2 plan (RFC 0001 B.6, phase P1)
//  Pure functions / classes, no three.js, Node-safe. Used by riverRoads.js and interchanges.js.
//
//  A "chain" is a curve stored as straight chord segments joined by degree-2 shape nodes. Every chord is an ordinary
//  plan.roads entry (kind / structure / ya / yb / chainId ...). Nothing here draws random numbers.
// =====================================================================

// ---- road classes added by roadsV2 (RFC 0001 B.4 / B.5 / B.3, decision D4 = boulevard 3+3) -----------------------------
export const ROAD_SPECS_V2 = {
  // riverside boulevard: 3+3 lanes (4.5 m) + 3 m median, 5 m sidewalks -> 40 m right of way
  boulevard: { width: 40, carriageway: 30, lanes: 6, median: 3, sidewalk: 5, speed: 14 },
  // one-way ramp: 1 lane + shoulders
  ramp: { width: 8, carriageway: 8, lanes: 1, median: 0, sidewalk: 0, speed: 9 },
  // B4 (z = 0) 8-lane bridge + approaches: 8 x 3.75 m + 3 m median + 2 x 0.5 m shoulders
  arterial8: { width: 44, carriageway: 34, lanes: 8, median: 3, sidewalk: 5, speed: 16 },
};

export const DECK_HIGH = 6.5;          // main bridge deck above the boulevard (RFC B.5)
export const MAX_GRADE = 0.045;        // ramp / approach grade limit
export const GRADE_LEN = (DECK_HIGH - 0.06) / MAX_GRADE; // 143.1 m from deck level to grade

// ---- small vector / polyline helpers ---------------------------------------------------------------------------------
export const hyp = Math.hypot;
export function polyCum(poly) {
  const c = [0];
  for (let i = 1; i < poly.length; i++) c.push(c[i - 1] + hyp(poly[i].x - poly[i - 1].x, poly[i].z - poly[i - 1].z));
  return c;
}
/** point + unit tangent at arclength s */
export function polyAt(poly, cum, s) {
  const n = poly.length;
  if (s <= 0) s = 0;
  if (s >= cum[n - 1]) s = cum[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const a = poly[lo], b = poly[hi], L = cum[hi] - cum[lo] || 1, t = (s - cum[lo]) / L;
  const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
  const o = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: dx, tz: dz };
  if (a.y !== undefined && b.y !== undefined) o.y = a.y + (b.y - a.y) * t;
  return o;
}
/** nearest point of a polyline: {s, d, x, z, tx, tz} */
export function polyProject(poly, cum, x, z, hint) {
  let best = null;
  const n = poly.length;
  for (let i = 0; i < n - 1; i++) {
    const a = poly[i], b = poly[i + 1];
    if (hint !== undefined && (Math.abs(a.x - x) > hint || Math.abs(a.z - z) > hint) && (Math.abs(b.x - x) > hint || Math.abs(b.z - z) > hint)) continue;
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / l2; t = Math.max(0, Math.min(1, t));
    const px = a.x + dx * t, pz = a.z + dz * t, d = hyp(x - px, z - pz);
    if (!best || d < best.d) { const L = Math.sqrt(l2); best = { s: cum[i] + t * L, d, x: px, z: pz, tx: dx / L, tz: dz / L }; }
  }
  return best;
}
/** min turning radius along a polyline (3-point circles over `step` metres) */
export function minRadius(poly, step = 30) {
  const cum = polyCum(poly), L = cum[cum.length - 1];
  if (L < 2 * step) return Infinity;
  let minR = Infinity;
  for (let s = step; s <= L - step; s += step / 3) {
    const a = polyAt(poly, cum, s - step), b = polyAt(poly, cum, s), c = polyAt(poly, cum, s + step);
    const ab = hyp(b.x - a.x, b.z - a.z), bc = hyp(c.x - b.x, c.z - b.z), ac = hyp(c.x - a.x, c.z - a.z);
    const cr = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
    if (cr < 1e-9) continue;
    const R = (ab * bc * ac) / (2 * cr);
    if (R < minR) minR = R;
  }
  return minR;
}
export const polyLength = (poly) => { const c = polyCum(poly); return c[c.length - 1]; };

/** distance between two segments' AABB-free: point to segment */
export function distPtSeg(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
  let t = ((px - a.x) * dx + (pz - a.z) * dz) / l2; t = Math.max(0, Math.min(1, t));
  return hyp(px - a.x - dx * t, pz - a.z - dz * t);
}
/** distance from an axis-aligned rect to a polyline (0 if they overlap) */
export function rectPolyDist(r, poly, hint = Infinity) {
  let best = Infinity;
  const cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2, hx = (r.maxX - r.minX) / 2, hz = (r.maxZ - r.minZ) / 2;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1];
    if (Math.min(a.x, b.x) - hint > r.maxX || Math.max(a.x, b.x) + hint < r.minX || Math.min(a.z, b.z) - hint > r.maxZ || Math.max(a.z, b.z) + hint < r.minZ) continue;
    // segment vs rect distance: inside test, then 4 edges, then endpoints
    const inside = (p) => p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ;
    if (inside(a) || inside(b)) return 0;
    const corners = [{ x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ }];
    let d = Infinity;
    for (let k = 0; k < 4; k++) {
      const c0 = corners[k], c1 = corners[(k + 1) % 4];
      if (segSegIntersect(a, b, c0, c1)) return 0;
      d = Math.min(d, distPtSeg(a.x, a.z, c0, c1), distPtSeg(b.x, b.z, c0, c1), distPtSeg(c0.x, c0.z, a, b));
    }
    if (d < best) best = d;
  }
  void cx; void cz; void hx; void hz;
  return best;
}
export function segSegIntersect(p, q, r, s) {
  const d1x = q.x - p.x, d1z = q.z - p.z, d2x = s.x - r.x, d2z = s.z - r.z;
  const den = d1x * d2z - d1z * d2x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((r.x - p.x) * d2z - (r.z - p.z) * d2x) / den, u = ((r.x - p.x) * d1z - (r.z - p.z) * d1x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: p.x + d1x * t, z: p.z + d1z * t };
}
/** convex polygon (array of {x,z}) clipped by the half-plane (p - o) . n >= 0 (Sutherland-Hodgman) */
export function clipHalfPlane(poly, ox, oz, nx, nz) {
  const out = [];
  const f = (p) => (p.x - ox) * nx + (p.z - oz) * nz;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }); }
  }
  return out;
}
export function polyArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.z - q.x * p.z; }
  return Math.abs(a) / 2;
}
export function pointInConvex(poly, x, z, tol = 0) {
  let sgn = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    const L = hyp(b.x - a.x, b.z - a.z) || 1;
    if (Math.abs(c) / L <= tol) continue;
    const s = c > 0 ? 1 : -1;
    if (sgn && s !== sgn) return false;
    sgn = s;
  }
  return true;
}

// ---- the road net ---------------------------------------------------------------------------------------------------
/**
 * Mutable road graph on top of plan.intersections (grid nodes keep their ids; new nodes are appended).
 * Roads are held as records until finalize(), which gives them dense ids (no tombstones) and fills node.roads.
 */
export class RoadNet {
  constructor(intersections, LEVELS, ROAD_TYPES) {
    this.nodes = intersections;
    this.L = LEVELS;
    this.RT = ROAD_TYPES;
    this.recs = [];
    this.nextChain = 0;
  }
  node(x, z, kind = 'shape', props = {}) {
    const n = { id: this.nodes.length, i: null, j: null, x: +x.toFixed(3), z: +z.toFixed(3), inWater: false, roads: [], typeX: null, typeZ: null, kind, y: this.L.road, ...props };
    this.nodes.push(n);
    return n;
  }
  chainId() { return this.nextChain++; }
  /** spec: {type, from:node, to:node, kind, structure, ya, yb, profile, width, carriageway, lanes, lanesF, lanesB, median, sidewalk, speed, oneway, axis, isBridge, hasRailAbove, chainId, interchangeId, ax,az,bx,bz} */
  road(spec) {
    const base = this.RT[spec.type] || ROAD_SPECS_V2[spec.type] || ROAD_SPECS_V2.ramp;
    const a = spec.from, b = spec.to;
    const rec = {
      type: spec.type, axis: spec.axis === undefined ? null : spec.axis,
      from: a, to: b,
      width: spec.width ?? base.width, carriageway: spec.carriageway ?? base.carriageway, lanes: spec.lanes ?? base.lanes,
      sidewalk: spec.sidewalk ?? base.sidewalk,
      isBridge: !!spec.isBridge, hasRailAbove: !!spec.hasRailAbove,
      kind: spec.kind || 'grid', structure: spec.structure || 'grade',
      ya: spec.ya ?? this.L.road, yb: spec.yb ?? this.L.road, profile: spec.profile || null,
      lanesF: spec.lanesF, lanesB: spec.lanesB, median: spec.median ?? base.median ?? 0, speed: spec.speed ?? base.speed,
      oneway: spec.oneway ? 1 : 0, chainId: spec.chainId ?? null, interchangeId: spec.interchangeId ?? null,
      dead: false, tag: spec.tag || null,
    };
    if (rec.lanesF === undefined) rec.lanesF = rec.oneway ? rec.lanes : rec.lanes / 2;
    if (rec.lanesB === undefined) rec.lanesB = rec.oneway ? 0 : rec.lanes / 2;
    this.recs.push(rec);
    return rec;
  }
  /**
   * pts: [{x,z,y?}] from `from` node to `to` node (first / last point = the nodes). Intermediate points become shape nodes.
   * yOf(i) default: p.y or ya..yb. Returns the road records.
   */
  chain(pts, from, to, spec) {
    const cid = spec.chainId ?? this.chainId();
    const out = [];
    let prev = from;
    for (let k = 1; k < pts.length; k++) {
      const last = k === pts.length - 1;
      const nd = last ? to : this.node(pts[k].x, pts[k].z, 'shape', { y: pts[k].y ?? this.L.road });
      const ya = pts[k - 1].y ?? spec.ya ?? this.L.road, yb = pts[k].y ?? spec.yb ?? this.L.road;
      const r = this.road({ ...spec, from: prev, to: nd, ya, yb, chainId: cid });
      out.push(r);
      prev = nd;
    }
    return out;
  }
  remove(rec) { rec.dead = true; }
  /** Pedestrianise a street: removed like any cut, but it keeps its number in `seedId`, so the hashes of all later roads stay as they were. */
  close(rec) { rec.dead = true; rec.closed = true; }
  /** dense ids, node.roads, geometry fields. Returns the plan.roads array. */
  finalize() {
    const live = this.recs.filter(r => !r.dead);
    let seedId = 0;
    for (const r of this.recs) if (!r.dead || r.closed) r.seedId = seedId++;
    const roads = [];
    for (const n of this.nodes) n.roads = [];
    live.forEach((r, id) => {
      const a = r.from, b = r.to;
      const len = hyp(b.x - a.x, b.z - a.z) || 1e-6;
      const road = {
        id, seedId: r.seedId, type: r.type, axis: r.axis,
        a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z },
        from: a.id, to: b.id,
        width: r.width, carriageway: r.carriageway, lanes: r.lanes, sidewalk: r.sidewalk,
        length: len, isBridge: r.isBridge, hasRailAbove: r.hasRailAbove,
        dir: { x: (b.x - a.x) / len, z: (b.z - a.z) / len },
        kind: r.kind, ya: r.ya, yb: r.yb, lanesF: r.lanesF, lanesB: r.lanesB, median: r.median, speed: r.speed,
        oneway: r.oneway, structure: r.structure, chainId: r.chainId, interchangeId: r.interchangeId,
      };
      if (r.profile) road.profile = r.profile;
      r.id = id;
      roads.push(road);
      a.roads.push(id); b.roads.push(id);
    });
    return roads;
  }
}
