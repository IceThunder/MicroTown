// Spatial grid over ctx.buildingRegistry boxes + ground-surface helpers for the player.
import { distToRiver, lakeNorm } from '../plan/cityPlan.js';
import { getColliders } from '../core/colliders.js';

const GCELL = 40;

export function createWorldQuery(ctx) {
  const { plan, terrainHeight } = ctx;
  const L = plan.LEVELS, HALF = plan.HALF, CELL = plan.CELL;
  const RT = plan.ROAD_TYPES;
  const typeFor = (i) => (i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street');
  const col = getColliders(ctx);
  let stamp = 0;

  // bridge rectangles (decks stay walkable over water)
  const bridgeRects = [];
  for (const r of plan.roads) {
    if (!r.isBridge) continue;
    const h = r.width / 2;
    bridgeRects.push({ minX: Math.min(r.a.x, r.b.x) - (r.axis === 'x' ? 0 : h), maxX: Math.max(r.a.x, r.b.x) + (r.axis === 'x' ? 0 : h),
      minZ: Math.min(r.a.z, r.b.z) - (r.axis === 'z' ? 0 : h), maxZ: Math.max(r.a.z, r.b.z) + (r.axis === 'z' ? 0 : h) });
  }
  for (const ix of plan.intersections) if (ix.inWater) bridgeRects.push({ minX: ix.x - 17, maxX: ix.x + 17, minZ: ix.z - 17, maxZ: ix.z + 17 });

  const ensure = () => col.ensure();

  function onBridge(x, z) {
    for (const r of bridgeRects) if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true;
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
    if (onBridge(x, z)) return L.bridgeDeck;
    const t = terrainHeight(x, z);
    if (t < -0.05) return t;
    const ii = Math.round((x + HALF) / CELL), jj = Math.round((z + HALF) / CELL);
    let best = Infinity;
    if (ii >= 0 && ii <= plan.N_CELLS) {
      const d = Math.abs(x - (-HALF + ii * CELL)), s = RT[typeFor(ii)];
      if (d <= s.carriageway / 2) best = L.road; else if (d <= s.width / 2) best = L.sidewalk;
    }
    if (jj >= 0 && jj <= plan.N_CELLS) {
      const d = Math.abs(z - (-HALF + jj * CELL)), s = RT[typeFor(jj)];
      const h = d <= s.carriageway / 2 ? L.road : d <= s.width / 2 ? L.sidewalk : Infinity;
      if (h < best) best = h;
    }
    if (best === Infinity) best = L.ground;
    return best;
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
