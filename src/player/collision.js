// Spatial grid over ctx.buildingRegistry boxes + ground-surface helpers for the player.
import { distToRiver, lakeNorm } from '../plan/cityPlan.js';
import { getColliders } from '../core/colliders.js';
import { createRoadQuery } from '../plan/roadQuery.js';

const GCELL = 40;

export function createWorldQuery(ctx) {
  const { plan, terrainHeight } = ctx;
  const HALF = plan.HALF;
  const rq = ctx.roadQuery || createRoadQuery(plan, { terrainHeight });
  const col = getColliders(ctx);
  let stamp = 0;

  const ensure = () => col.ensure();

  /** a bridge deck (any non-grade surface) covers (x,z) */
  function onBridge(x, z) {
    for (const o of rq.surfacesAt(x, z)) if (o.structure !== 'grade') return true;
    return false;
  }
  function waterAt(x, z) {
    if (Math.abs(x) > HALF || Math.abs(z) > HALF) return true; // world edge
    if (lakeNorm(x, z) >= 1 && distToRiver(x, z) >= plan.river.halfWidth) return false;
    return !onBridge(x, z);
  }
  /** terrain + road/sidewalk/bridge level (no buildings) */
  function groundY(x, z) {
    const ov = ctx.groundOverride && ctx.groundOverride(x, z);   // underground stations (open interior): the interior boxes are the only floors
    if (ov !== undefined && ov !== null) return ov;
    if (col.hasHoles) { const h = col.inHole(x, z); if (h) return h.y ?? -40; }   // hollow-building terrain hole: only standable colliders count
    return rq.groundY(x, z);   // paved level (road / sidewalk / ground) incl. bridge decks, terrain below -0.05 wins
  }
  /** highest building top that can be stood on at (x,z) given feet height */
  function supportY(x, z, feetY, step) {
    ensure();
    const a = col.cell(Math.floor(x / GCELL), Math.floor(z / GCELL));
    let best = -Infinity;
    if (a) for (const b of a) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.y1 <= feetY + step && b.y1 > best && !(ctx.interiorOnly && b.role !== 'interior')) best = b.y1;
    return best;
  }
  /** does a circle (x,z,r) with feet at feetY / height h hit a box? returns the box or null */
  function hitBox(x, z, r, feetY, h, step) {
    ensure();
    const i0 = Math.floor((x - r) / GCELL), i1 = Math.floor((x + r) / GCELL);
    const j0 = Math.floor((z - r) / GCELL), j1 = Math.floor((z + r) / GCELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = col.cell(i, j); if (!a) continue;
      for (const b of a) {
        if (ctx.interiorOnly && b.role !== 'interior') continue;   // inside a station interior only its own boxes count
        if (feetY >= b.y1 - step || feetY + h <= b.y0) continue;
        if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) return b;
      }
    }
    return null;
  }
  /** push a point out of any box it is inside (used by teleport) */
  function pushOut(p, r) {
    for (let n = 0; n < 12; n++) {
      const b = hitBox(p.x, p.z, r, 0, 1.8, 0.6); if (!b) return;
      const dl = p.x - (b.minX - r), dr = b.maxX + r - p.x, dn = p.z - (b.minZ - r), ds = b.maxZ + r - p.z;
      const m = Math.min(dl, dr, dn, ds);
      if (m === dl) p.x = b.minX - r - 0.05; else if (m === dr) p.x = b.maxX + r + 0.05;
      else if (m === dn) p.z = b.minZ - r - 0.05; else p.z = b.maxZ + r + 0.05;
    }
    // still wedged between several colliders: spiral out to the nearest free spot
    if (hitBox(p.x, p.z, r, 0, 1.8, 0.6)) {
      const x0 = p.x, z0 = p.z;
      for (let rad = 1; rad < 80; rad += 1) for (let a = 0; a < 16; a++) {
        const qx = x0 + Math.cos(a / 16 * 6.2832) * rad, qz = z0 + Math.sin(a / 16 * 6.2832) * rad;
        if (!hitBox(qx, qz, r, 0, 1.8, 0.6) && !waterAt(qx, qz)) { p.x = qx; p.z = qz; return; }
      }
    }
  }
  /** first hit distance of ray (o, unit d) against boxes within maxT, or Infinity */
  function rayBoxes(ox, oy, oz, dx, dy, dz, maxT) {
    ensure();
    stamp++;
    let best = Infinity;
    const n = Math.ceil(maxT / (GCELL * 0.5));
    for (let s = 0; s <= n; s++) {
      const t = Math.min(maxT, (s / n) * maxT);
      const a = col.cell(Math.floor((ox + dx * t) / GCELL), Math.floor((oz + dz * t) / GCELL));
      if (!a) continue;
      for (const b of a) {
        if (b._st === stamp) continue; b._st = stamp;
        let t0 = 0, t1 = maxT;
        const sl = (o, d, lo, hi) => {
          if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
          let a1 = (lo - o) / d, a2 = (hi - o) / d; if (a1 > a2) { const q = a1; a1 = a2; a2 = q; }
          if (a1 > t0) t0 = a1; if (a2 < t1) t1 = a2; return t0 <= t1;
        };
        if (sl(ox, dx, b.minX, b.maxX) && sl(oy, dy, b.y0, b.y1) && sl(oz, dz, b.minZ, b.maxZ) && t0 > 0 && t0 < best) best = t0;
      }
    }
    return best;
  }
  /** lowest the camera / fly mode may go: terrain, or the hole floor inside a hollow-building terrain hole */
  function floorY(x, z) {
    if (col.hasHoles) { const h = col.inHole(x, z); if (h) return h.y ?? -40; }
    return terrainHeight(x, z);
  }
  return { ensure, waterAt, groundY, floorY, supportY, hitBox, pushOut, rayBoxes, onBridge };
}
