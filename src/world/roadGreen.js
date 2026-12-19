// roadsV2 ground cover shared by terrain.js and parks.js (RFC 0001 phase P2c). Everything here is inert unless plan.roadsV2.
//
//  getRoadGreen(ctx) -> null (flag off) | {
//    lowRoad(x,z)        any road surface lower than 0.5 m here (carriageway / median / sidewalk at grade, ramp toes)
//    nearRoad(x,z,m)     any road surface of ANY layer (decks, ramps, viaducts) within m: keep trees / props out
//    affected(b)         block is paved by `padRects` (has b.poly or a ramp footprint) instead of the legacy rect pad
//    padRects            [{x0,z0,x1,z1,b}] paving of clipped / ramp-affected buildable blocks (road-free)
//    greenRects          [{x0,z0,x1,z1}]   grass of 'interchange' zone blocks and of ramp loops (road-free)
//    greenBoxes          [[x0,z0,x1,z1]]   regions to scatter trees in
//    isGreen(x,z)        point is in the green cover (re-evaluated, exact)
//    spots               viewing platforms where a removed avenue bridge used to reach the bank
//  }
import { distToRiver, lakeNorm } from '../plan/cityPlan.js';
import { pointInConvex } from '../plan/roadChain.js';

const memo = new WeakMap();
const PAD_ZONES = new Set(['cbd', 'commercial', 'resHigh', 'resLow', 'industrial', 'civic']);
const COARSE = 4, FINE = 1;
export const GREENWAY_D = 56;   // closer than this to the river centre line the terrain ribbon (revetment, path, lawn) owns the ground

export function getRoadGreen(ctx) {
  const { plan } = ctx;
  if (!plan.roadsV2) return null;
  let g = memo.get(plan);
  if (!g) memo.set(plan, g = build(ctx));
  return g;
}

function inPoly(poly, x, z) { return pointInConvex(poly, x, z, 0); }

function build(ctx) {
  const { plan, roadQuery: rq } = ctx;
  const { HALF, CELL, blocks, lots } = plan;
  const lowRoad = (x, z) => {
    const a = rq.surfacesAt(x, z);
    for (let i = 0; i < a.length; i++) if (a[i].y < 0.5) return true;
    return false;
  };
  const anyRoad = (x, z) => rq.surfacesAt(x, z).length > 0;
  const RING = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]];
  const nearRoad = (x, z, m) => {
    if (anyRoad(x, z)) return true;
    for (const [dx, dz] of RING) if (anyRoad(x + dx * m, z + dz * m)) return true;
    if (m > 3) for (const [dx, dz] of RING) if (anyRoad(x + dx * m * 0.5, z + dz * m * 0.5)) return true;
    return false;
  };

  // ---- block lookup + which blocks are repaved ----
  const byIJ = new Map();
  for (const b of blocks) byIJ.set(b.i * 256 + b.j, b);
  const blockAt = (x, z) => {
    const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
    const b = byIJ.get(i * 256 + j);
    return b && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ ? b : null;
  };
  const hulls = plan.interchanges.map(ix => ix.footprint).filter(f => f && f.length >= 3);
  const used = new Set();
  for (const ix of plan.interchanges) for (const id of ix.report.blocksUsed) used.add(id);
  const affected = (b) => PAD_ZONES.has(b.zone) && (!!b.poly || used.has(b.id));

  // surviving lots near the river (green never covers a building plot)
  const lotBuckets = new Map();
  const LB = 64, lk = (i, j) => i * 4096 + j;
  for (const l of lots) {
    if (l.drop) continue;
    if (distToRiver(l.x, l.z) > 420) continue;
    for (let i = Math.floor((l.minX - 3) / LB); i <= Math.floor((l.maxX + 3) / LB); i++)
      for (let j = Math.floor((l.minZ - 3) / LB); j <= Math.floor((l.maxZ + 3) / LB); j++) {
        const k = lk(i, j); let a = lotBuckets.get(k); if (!a) lotBuckets.set(k, a = []); a.push(l);
      }
  }
  const inLot = (x, z) => {
    const a = lotBuckets.get(lk(Math.floor(x / LB), Math.floor(z / LB)));
    if (a) for (const l of a) if (x >= l.minX - 2 && x <= l.maxX + 2 && z >= l.minZ - 2 && z <= l.maxZ + 2) return true;
    return false;
  };
  const inHull = (x, z) => { for (const h of hulls) if (pointInConvex(h, x, z, 0)) return true; return false; };

  /** -1 grass, 0 nothing (road, water, greenway, untouched block), >0 block id + 1 (paving) */
  const classify = (x, z) => {
    if (Math.abs(x) > HALF - 1 || Math.abs(z) > HALF - 1) return 0;
    if (lowRoad(x, z)) return 0;
    const b = blockAt(x, z);
    let hull = false;
    if (b) {
      if (b.zone === 'interchange') { if (b.poly && !inPoly(b.poly, x, z)) return 0; }
      else if (affected(b)) { if (b.poly && !inPoly(b.poly, x, z)) return 0; }
      else return 0;
      if (b.zone !== 'interchange') { hull = inHull(x, z); if (hull && inLot(x, z)) hull = false; }
    } else hull = inHull(x, z);
    const green = (b && b.zone === 'interchange') || hull;
    if (!green && !b) return 0;
    if (distToRiver(x, z) < GREENWAY_D) return 0;
    if (lakeNorm(x, z) < 1.3) return 0;
    return green ? -1 : b.id + 1;
  };

  // ---- rasterise: 4 m coarse cells, split to 1 m where the class changes ----
  const boxes = [];
  const addBox = (x0, z0, x1, z1) => boxes.push([Math.max(-HALF, x0), Math.max(-HALF, z0), Math.min(HALF, x1), Math.min(HALF, z1)]);
  for (const b of blocks) if (affected(b) || b.zone === 'interchange') addBox(b.minX, b.minZ, b.maxX, b.maxZ);
  const greenBoxes = [];
  for (const h of hulls) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of h) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    addBox(x0 - 2, z0 - 2, x1 + 2, z1 + 2); greenBoxes.push([x0, z0, x1, z1]);
  }
  for (const b of blocks) if (b.zone === 'interchange') greenBoxes.push([b.minX, b.minZ, b.maxX, b.maxZ]);

  const seen = new Set();
  const cells = [];
  for (const [x0, z0, x1, z1] of boxes) {
    for (let i = Math.floor(x0 / COARSE); i < Math.ceil(x1 / COARSE); i++)
      for (let j = Math.floor(z0 / COARSE); j < Math.ceil(z1 / COARSE); j++) {
        const key = i * 4096 + j; if (seen.has(key)) continue; seen.add(key);
        cells.push(i, j);
      }
  }
  const padRaw = [], greenRaw = [];
  const emit = (c, x0, z0, x1, z1) => { if (c === 0) return; if (c < 0) greenRaw.push({ x0, z0, x1, z1 }); else padRaw.push({ x0, z0, x1, z1, bi: c - 1 }); };
  for (let n = 0; n < cells.length; n += 2) {
    const x0 = cells[n] * COARSE, z0 = cells[n + 1] * COARSE, x1 = x0 + COARSE, z1 = z0 + COARSE;
    const c = classify((x0 + x1) / 2, (z0 + z1) / 2);
    const same = classify(x0 + 0.01, z0 + 0.01) === c && classify(x1 - 0.01, z0 + 0.01) === c && classify(x0 + 0.01, z1 - 0.01) === c && classify(x1 - 0.01, z1 - 0.01) === c;
    if (same) { emit(c, x0, z0, x1, z1); continue; }
    for (let a = 0; a < COARSE; a += FINE) for (let d = 0; d < COARSE; d += FINE) {
      const fx = x0 + a, fz = z0 + d;
      emit(classify(fx + FINE / 2, fz + FINE / 2), fx, fz, fx + FINE, fz + FINE);
    }
  }
  // merge runs along x (same row, same class)
  const merge = (list, keyOf) => {
    list.sort((p, q) => p.z0 - q.z0 || p.x0 - q.x0 || (p.x1 - p.x0) - (q.x1 - q.x0));
    const out = [];
    for (const r of list) {
      const l = out[out.length - 1];
      if (l && l.z0 === r.z0 && l.z1 === r.z1 && Math.abs(l.x1 - r.x0) < 1e-6 && keyOf(l) === keyOf(r)) l.x1 = r.x1; else out.push({ ...r });
    }
    return out;
  };
  const padRects = merge(padRaw, r => r.bi).map(r => ({ ...r, b: blocks[r.bi] }));
  const greenRects = merge(greenRaw, () => 0);
  const isGreen = (x, z) => classify(x, z) === -1;

  return { lowRoad, nearRoad, anyRoad, affected, padRects, greenRects, greenBoxes, isGreen, spots: viewingSpots(ctx, nearRoad, lowRoad) };
}

// ---------------------------------------------------------------------------------------------------------------------
//  waterfront viewing platforms: where an avenue bridge was removed, its dead-end stub is turned into a terrace on each bank
// ---------------------------------------------------------------------------------------------------------------------
function viewingSpots(ctx, nearRoad, lowRoad) {
  const { plan, roadQuery: rq } = ctx;
  const { HALF, lines, N_CELLS } = plan;
  const hw = plan.river.halfWidth;
  const pts = plan.river.points;
  // river tangent at the point nearest to (x,z)
  const frameAt = (x, z) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < pts.length; i += 2) { const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    const a = pts[Math.max(0, bi - 2)], b = pts[Math.min(pts.length - 1, bi + 2)];
    const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { px: pts[bi].x, pz: pts[bi].z, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L };
  };
  const out = [];
  const D0 = 46.6, D1 = 56.8, ALONG = 16;          // terrace spans d = 46.6 .. 57.5 from the river centre line, 16 m along the bank
  for (let k = 1; k < N_CELLS; k++) {
    if (k % 4 !== 2) continue;                       // avenue lines (the removed single-lane bridges)
    const c = lines[k];
    for (const axis of ['x', 'z']) {
      const P = (s) => axis === 'x' ? { x: s, z: c } : { x: c, z: s };
      let inRun = false, s0 = 0, bridge = false;
      for (let s = -HALF; s <= HALF; s += 2) {
        const p = P(s), w = distToRiver(p.x, p.z) < hw;
        if (w && !inRun) { inRun = true; s0 = s; bridge = false; }
        if (w) { const sf = rq.surfacesAt(p.x, p.z); if (sf.some(q => q.structure !== 'grade')) bridge = true; }
        if ((!w || s >= HALF) && inRun) {
          inRun = false;
          if (bridge) continue;
          const s1 = s;
          for (const [sEdge, dirSgn] of [[s0, -1], [s1, 1]]) {
            // walk landward along the grid line to d = (D0 + D1) / 2 from the centre line
            let sp = sEdge;
            for (let q = 0; q < 60; q++) { const p = P(sp); if (distToRiver(p.x, p.z) >= (D0 + D1) / 2) break; sp += dirSgn * 1; }
            const p = P(sp), f = frameAt(p.x, p.z);
            const dx = p.x - f.px, dz = p.z - f.pz, dl = Math.hypot(dx, dz) || 1;
            // bank normal pointing away from the water, bank tangent
            const nx = dx / dl, nz = dz / dl, tx = -nz, tz = nx;
            const dc = (D0 + D1) / 2, hd = (D1 - D0) / 2, ha = ALONG / 2;
            // the terrace may slide along the bank (up to 36 m) to clear bridge approaches and ramps; every sample must be road-free
            let cx = 0, cz = 0, ok = false;
            for (const sh of [0, 12, -12, 24, -24, 36, -36]) {
              cx = f.px + nx * dc + tx * sh; cz = f.pz + nz * dc + tz * sh;
              if (Math.abs(cx) > HALF - 30 || Math.abs(cz) > HALF - 30) continue;
              ok = true;
              for (let a = -ha - 1; ok && a <= ha + 1; a += 1.5) for (let d = -hd - 1; d <= hd + 1; d += 1.5) {
                const x = cx + tx * a + nx * d, z = cz + tz * a + nz * d;
                if (nearRoad(x, z, 0.5) || lowRoad(x, z) || (Math.abs(d) <= hd && distToRiver(x, z) < hw - 1.2)) { ok = false; break; }
              }
              if (ok) break;
            }
            if (!ok) continue;
            if (out.some(o => Math.hypot(o.x - cx, o.z - cz) < 40)) continue;
            out.push({ x: cx, z: cz, nx, nz, tx, tz, hd, ha, line: `${axis}${k}` });
          }
        }
      }
    }
  }
  return out;
}
