// Free-ground analysis for the block-interior fill (issue #36): every fillable block is rasterised on a 2 m grid.
// occ = 1 where something is in the way (building masses + margin, colliders, hollow shells, door lanes, parking driveways,
// facilities, metro entrances, non-fillable lots, block-edge ring ...), then a chamfer distance field (metres to the nearest
// blocked cell) tells the recipes where lawns / trees / props may go.
import { getColliders } from '../../core/colliders.js';
import { metroEntranceRects } from '../../hollow/city/metro.js';
import { createTerrainProbe } from '../dry.js';

export const GAP = -2;                                 // lotOf value of unclaimed block ground
export const CS = 2;                                    // cell size (m)
const GENERIC = new Set(['office', 'hotel', 'residentialTower', 'commercial', 'mixed', 'apartment', 'apartmentLow', 'house', 'factory', 'warehouse']);
const FAC_SIZE = { ebike_parking: [10, 4], ev_charging: [14, 6], battery_swap: [6, 5], ev_swap: [18, 10], express_point: [6, 5], express_hub: [30, 22], logistics_hub: [60, 34], waste_station: [22, 16], cleaning_depot: [26, 18], fuel_station: [28, 18], parking_garage: [50, 50], parking_surface: [40, 40] };
const SIDE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const G = 40;
/** block-scale public landmarks whose grounds the fill dresses (src/districts/fill/landmarks.js) */
export const PUBLIC_GROUNDS = new Set(['cityHall', 'government', 'policeHQ', 'fireStation', 'hospital', 'library', 'museum', 'stadium', 'university',
  'schoolElementary', 'schoolJunior', 'schoolHigh', 'parkHouse', 'communityHall']);
const PAD_Y = 0.155;      // landmark builders paint the lot pad at y 0.14; anything above that is their own ground detail / props

export function createFillWorld(ctx) {
  const { plan } = ctx, col = getColliders(ctx); col.ensure();
  // metroEntranceRects returns {x0,x1,z0,z1}: normalise (the old code read minX… and never matched, found via #87)
  let keepOut = []; try { keepOut = (metroEntranceRects(plan) || []).map(q => ('minX' in q ? q : { minX: Math.min(q.x0, q.x1), maxX: Math.max(q.x0, q.x1), minZ: Math.min(q.z0, q.z1), maxZ: Math.max(q.z0, q.z1) })); } catch { /* no metro layout */ }
  const bucket = (map, q, item) => { for (let i = Math.floor(q.minX / G); i <= Math.floor(q.maxX / G); i++) for (let j = Math.floor(q.minZ / G); j <= Math.floor(q.maxZ / G); j++) { const k = i + ',' + j; (map.get(k) || map.set(k, []).get(k)).push(item); } };
  // walk-in shells (surface part only)
  const hollow = new Map();
  if (ctx.hollow) for (const e of ctx.hollow.entries.values()) { const q = e.bounds; if (q && q.y1 > 0.5) bucket(hollow, q, q); }
  const isPublicLot = (lot) => !!lot && lot.landmarkId != null && PUBLIC_GROUNDS.has(lot.use) && plan.landmarks[lot.landmarkId]?.scale === 'block';
  // ground-floor door lanes (runtime positions: hollow modules may have moved them)
  const doors = new Map();
  for (const d of plan.doors || []) {
    if ((d.floor || 0) !== 0 || d.lobbyGhost) continue;
    const f = SIDE[d.facing] || [0, 1], pub = isPublicLot(plan.lots[d.lotId]);
    const hw = d.kind === 'room' ? 2.4 : pub ? 4 : 3.2;
    const q = { x: d.x, z: d.z, fx: f[0], fz: f[1], hw, out: pub ? 16 : d.type === 'shop' || d.type === 'mall' ? 7 : 6 };
    // lane rect (axis aligned): outward `out` m, 1.5 m behind the door, +-hw across
    const ax = f[0] !== 0;
    q.minX = ax ? Math.min(d.x - f[0] * 1.5, d.x + f[0] * q.out) : d.x - hw; q.maxX = ax ? Math.max(d.x - f[0] * 1.5, d.x + f[0] * q.out) : d.x + hw;
    q.minZ = ax ? d.z - hw : Math.min(d.z - f[1] * 1.5, d.z + f[1] * q.out); q.maxZ = ax ? d.z + hw : Math.max(d.z - f[1] * 1.5, d.z + f[1] * q.out);
    bucket(doors, q, q);
  }
  // traffic parking: driveway corridor from the kerb mouth into the site (all kinds)
  const drives = [];
  for (const s of ctx.traffic?.parking?.sites || []) {
    if (s.mx === undefined) continue;
    const L = 20, hw = 4.5, nx = s.nx || 0, nz = s.nz || 0;
    const x1 = s.mx + nx * L, z1 = s.mz + nz * L;
    drives.push({ minX: Math.min(s.mx, x1) - (nx ? 0 : hw), maxX: Math.max(s.mx, x1) + (nx ? 0 : hw), minZ: Math.min(s.mz, z1) - (nz ? 0 : hw), maxZ: Math.max(s.mz, z1) + (nz ? 0 : hw) });
    for (const p of s.portal || []) drives.push(p.rect);
    if (s.ix !== undefined) drives.push({ minX: s.ix - hw, maxX: s.ix + hw, minZ: s.iz - hw, maxZ: s.iz + hw });
  }
  // facilities standing on generic lots / free ground
  const facRects = [], facLots = new Set();
  for (const f of plan.facilities || []) {
    const lot = f.lotId != null ? plan.lots[f.lotId] : null;
    if (lot && !GENERIC.has(lot.use)) continue;
    if (lot && f.type === 'logistics_hub') { facLots.add(lot.id); continue; }
    const sz = FAC_SIZE[f.type] || [10, 6], ew = f.facing === 'east' || f.facing === 'west', w = (ew ? sz[1] : sz[0]) / 2 + 3, d = (ew ? sz[0] : sz[1]) / 2 + 3;
    const r = lot ? Math.max(w, d) : 0;
    facRects.push(lot ? { minX: lot.x - lot.w / 2, maxX: lot.x + lot.w / 2, minZ: lot.z - lot.d / 2, maxZ: lot.z + lot.d / 2, soft: true, fx: f.x, fz: f.z, r }
      : { minX: f.x - Math.max(w, d), maxX: f.x + Math.max(w, d), minZ: f.z - Math.max(w, d), maxZ: f.z + Math.max(w, d) });
  }
  // generic building masses by lot
  const reg = new Map();
  for (const e of ctx.buildingRegistry || []) reg.set(e.lotId, e);
  const skipRects = [];
  const fr = ctx.frontage;     // hand-built frontage demo blocks (compound surroundings / shop street): leave alone
  if (fr) for (const c of [fr.compound, fr.shops]) if (c && c.x !== undefined) skipRects.push({ minX: c.x - 62, maxX: c.x + 62, minZ: c.z - 62, maxZ: c.z + 62 });

  const probe = createTerrainProbe(ctx);
  const hit = (a, b, m = 0) => a.minX < b.maxX + m && a.maxX > b.minX - m && a.minZ < b.maxZ + m && a.maxZ > b.minZ - m;

  /** rasterise one block -> { b, x0, z0, nx, nz, occ, lotOf, dist, taken, gt } or null (not fillable) */
  function rasterBlock(b) {
    if (skipRects.some(r => hit(r, b))) return null;
    const nx = Math.floor(b.w / CS), nz = Math.floor(b.d / CS);
    if (nx < 8 || nz < 8) return null;
    const x0 = b.minX, z0 = b.minZ, N = nx * nz;
    const occ = new Uint8Array(N), lotOf = new Int32Array(N).fill(-1);
    const mark = (q, m = 0, v = 1) => {
      const i0 = Math.max(0, Math.floor((q.minX - m - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((q.maxX + m - x0) / CS) - 1);
      const j0 = Math.max(0, Math.floor((q.minZ - m - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((q.maxZ + m - z0) / CS) - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) occ[j * nx + i] = v;
    };
    let fillable = 0;
    const lots = b.lots.map(id => plan.lots[id]);
    for (const lot of lots) {
      const q = { minX: lot.minX, maxX: lot.maxX, minZ: lot.minZ, maxZ: lot.maxZ };
      if (isPublicLot(lot)) {      // public grounds: claim the lot; what the landmark builder drew on it is blocked further down
        const i0 = Math.max(0, Math.floor((q.minX - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((q.maxX - x0) / CS) - 1);
        const j0 = Math.max(0, Math.floor((q.minZ - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((q.maxZ - z0) / CS) - 1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * nx + i; if (lotOf[c] < 0) { lotOf[c] = lot.id; fillable++; } }
        continue;
      }
      if (!GENERIC.has(lot.use) || lot.landmarkId != null || facLots.has(lot.id)) { mark(q); continue; }
      const i0 = Math.max(0, Math.floor((q.minX - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((q.maxX - x0) / CS) - 1);
      const j0 = Math.max(0, Math.floor((q.minZ - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((q.maxZ - z0) / CS) - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * nx + i; if (lotOf[c] < 0) { lotOf[c] = lot.id; fillable++; } }
    }
    let gap = 0;
    for (let c = 0; c < N; c++) if (lotOf[c] < 0) { lotOf[c] = GAP; gap++; }     // ground no lot claims: block open space
    if (!fillable && !gap) return null;
    // block-edge ring (sidewalk props, street trees, kerbs)
    for (let i = 0; i < nx; i++) { occ[i] = 1; occ[(nz - 1) * nx + i] = 1; }
    for (let j = 0; j < nz; j++) { occ[j * nx] = 1; occ[j * nx + nx - 1] = 1; }
    // building masses
    for (const lot of lots) {
      const e = reg.get(lot.id); if (!e) continue;
      const sf = e.shopfront || e.gf, fv = SIDE[e.front] || [0, 1];
      for (const bx of e.gf ? [e.gf, ...e.boxes] : e.boxes) {
        if (bx.y0 > 4) continue;
        let m = 1.0;
        mark(bx, m, 2);
        // extra clearance in front of shops (awnings, tables, door queues)
        if (sf) mark({ minX: bx.minX + (fv[0] < 0 ? -4 : 0), maxX: bx.maxX + (fv[0] > 0 ? 4 : 0), minZ: bx.minZ + (fv[1] < 0 ? -4 : 0), maxZ: bx.maxZ + (fv[1] > 0 ? 4 : 0) }, 0, 9);
      }
    }
    // colliders (fences, garden walls, props, pillars ...) touching the block
    const seen = new Set();
    for (let i = Math.floor(b.minX / G); i <= Math.floor(b.maxX / G); i++) for (let j = Math.floor(b.minZ / G); j <= Math.floor(b.maxZ / G); j++) {
      const a = col.cell(i, j); if (!a) continue;
      for (const bx of a) {
        if (seen.has(bx)) continue; seen.add(bx);
        if (bx.y0 > 2.5 || bx.y1 < 0.3 || !hit(bx, b)) continue;
        if (bx.maxX - bx.minX > 80 && bx.maxZ - bx.minZ > 80) continue;
        mark(bx, 0.6, 3);
      }
    }
    for (const k of new Set([...gridKeys(b, hollow)])) for (const q of hollow.get(k) || []) if (hit(q, b)) mark(q, 1, 4);
    for (const k of gridKeys(b, doors)) for (const q of doors.get(k) || []) if (hit(q, b)) mark(q, 0, 5);
    for (const q of drives) if (hit(q, b)) mark(q, 0, 6);
    for (const q of facRects) if (hit(q, b)) { if (q.soft) { if (q.fx > b.minX - 4 && q.fx < b.maxX + 4 && q.fz > b.minZ - 4 && q.fz < b.maxZ + 4) mark({ minX: q.fx - q.r, maxX: q.fx + q.r, minZ: q.fz - q.r, maxZ: q.fz + q.r }, 0, 7); } else mark(q, 0, 7); }
    for (const q of keepOut) if (hit(q, b)) mark(q, 3, 8);
    if (lots.some(isPublicLot)) for (const q of paintedOf(b)) mark(q, q.m, 10);
    // ground that is not flat ground (river banks, basins)
    const sample = probe;
    let near = false;
    for (let a = 0; a <= 2 && !near; a++) for (let c = 0; c <= 2; c++) if (Math.abs(sample(b.minX + b.w * a / 2, b.minZ + b.d * c / 2)) > 0.05) { near = true; break; }
    // (terrain holes of the hollow modules always lie inside their hollow bounds / metro rects, which are blocked above; verified: no free cell is in a hole)
    if (near) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i; if (!occ[c] && Math.abs(sample(x0 + (i + 0.5) * CS, z0 + (j + 0.5) * CS)) > 0.3) occ[c] = 1;
    }
    // (refs #114) cells on, or within 0.5 m of, the asphalt / sidewalk of an elevated (non-grade) road, below 3.5 m above ground,
    // are not fill ground (placement checks occ). Only blocks with such a road in their rect are tested.
    if (ctx.roadQuery) markElevatedRoads(b, occ, nx, nz, x0, z0);
    const dist = chamfer(occ, nx, nz);
    return { b, x0, z0, nx, nz, occ, lotOf, dist, gap, taken: new Uint8Array(N), gt: new Uint8Array(N) };
  }
  // elevated (structure !== 'grade') carriageway / sidewalk surfaces below 3.5 m above ground block the cells they sit on
  // or within 0.5 m of (3 x 3 samples per cell, split layers so a deck above or beside a ramp is seen separately)
  function markElevatedRoads(b, occ, nx, nz, x0, z0) {
    const rq = ctx.roadQuery, ids = rq.roadsInRect(b.minX - 1, b.maxX + 1, b.minZ - 1, b.maxZ + 1).filter(id => plan.roads[id].structure && plan.roads[id].structure !== 'grade');
    if (!ids.length) return;
    const step = (CS + 1) / 2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i; if (occ[c]) continue;
      const cx = x0 + i * CS, cz = z0 + j * CS;
      hit: for (let a = 0; a < 3; a++) for (let d = 0; d < 3; d++) {
        const x = cx - 0.5 + a * step, z = cz - 0.5 + d * step;
        for (const o of rq.surfacesAt(x, z, true)) if (o.structure !== 'grade' && (o.type === 'carriageway' || o.type === 'sidewalk') && o.y < 3.5 + 3 && o.y - Math.max(0, ctx.terrainHeight(x, z)) < 3.5) { occ[c] = 1; break hit; }
      }
    }
  }
  function gridKeys(b, map) {
    const out = [];
    for (let i = Math.floor(b.minX / G); i <= Math.floor(b.maxX / G); i++) for (let j = Math.floor(b.minZ / G); j <= Math.floor(b.maxZ / G); j++) out.push(i + ',' + j);
    return out;
  }
  // ---- what the landmark builders drew on the public lots (fences, poles, trees, cars, courts, tracks, plazas, parking ...) ----
  let painted = null;
  function scanPainted() {
    painted = new Map();
    const lots = plan.lots.filter(isPublicLot), gs = new Map(), gk = (i, j) => (i + 64) * 256 + (j + 64);
    for (const l of lots) for (let i = Math.floor(l.minX / 100); i <= Math.floor(l.maxX / 100); i++) for (let j = Math.floor(l.minZ / 100); j <= Math.floor(l.maxZ / 100); j++) { const k = gk(i, j); (gs.get(k) || gs.set(k, []).get(k)).push(l); }
    const add = (x0, x1, z0, z1, m) => {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, l = (gs.get(gk(Math.floor(cx / 100), Math.floor(cz / 100))) || []).find((q) => cx > q.minX && cx < q.maxX && cz > q.minZ && cz < q.maxZ);
      if (!l) return;
      (painted.get(l.blockId) || painted.set(l.blockId, []).get(l.blockId)).push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, m });
    };
    for (const q of ctx.parkedVehicles?.items || []) add(q.x - q.ex, q.x + q.ex, q.z - q.ez, q.z + q.ez, 0.1);
    const root = ctx.layers?.get('landmarks'); if (!root) return;
    const v = { x: 0, y: 0, z: 0 };
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry || o.material?.blending === 2) return;     // additive light pools: not solid
      const g = o.geometry, pos = g.attributes.position, idx = g.index, col = g.attributes.color;
      if (o.isInstancedMesh) {
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox, M = o.instanceMatrix.array, ex = Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z);
        for (let n = 0; n < o.count; n++) {
          const sx = Math.hypot(M[n * 16], M[n * 16 + 2]), r = ex * sx, px = M[n * 16 + 12], pz = M[n * 16 + 14];
          add(px - r, px + r, pz - r, pz + r, 0.1);
        }
        return;
      }
      const n = idx ? idx.count : pos.count, raw = !pos.isInterleavedBufferAttribute && pos.itemSize === 3 && pos.array instanceof Float32Array, pa = pos.array, ia = idx ? idx.array : null;
      const cr = col && !col.isInterleavedBufferAttribute && col.itemSize >= 3 ? col.array : null, cs = col ? col.itemSize : 3;
      for (let t = 0; t < n; t += 3) {
        let a, b, c;
        if (ia) { a = ia[t]; b = ia[t + 1]; c = ia[t + 2]; } else { a = t; b = t + 1; c = t + 2; }
        let ya, yb, yc, xa, xb, xc, za, zb, zc;
        if (raw) { xa = pa[a * 3]; ya = pa[a * 3 + 1]; za = pa[a * 3 + 2]; xb = pa[b * 3]; yb = pa[b * 3 + 1]; zb = pa[b * 3 + 2]; xc = pa[c * 3]; yc = pa[c * 3 + 1]; zc = pa[c * 3 + 2]; }
        else { xa = pos.getX(a); ya = pos.getY(a); za = pos.getZ(a); xb = pos.getX(b); yb = pos.getY(b); zb = pos.getZ(b); xc = pos.getX(c); yc = pos.getY(c); zc = pos.getZ(c); }
        const yMax = Math.max(ya, yb, yc), yMin = Math.min(ya, yb, yc);
        if (yMax <= PAD_Y || yMin > 2.6) continue;
        const x0 = Math.min(xa, xb, xc), x1 = Math.max(xa, xb, xc), z0 = Math.min(za, zb, zc), z1 = Math.max(za, zb, zc);
        if (x1 - x0 > 60 && z1 - z0 > 60) continue;
        if (yMax - yMin < 0.002 && yMax <= 0.21) {      // flat ground paint: skip painted lines and pale plaza paving (the fill re-dresses those)
          if (Math.min(x1 - x0, z1 - z0) < 0.4) continue;
          if (yMax <= 0.2 && col) {
            const r = cr ? cr[a * cs] : col.getX(a), g = cr ? cr[a * cs + 1] : col.getY(a), bl = cr ? cr[a * cs + 2] : col.getZ(a);
            if ((0.3 * r + 0.59 * g + 0.11 * bl) > 0.62) continue;
          }
        }
        add(x0, x1, z0, z1, yMax - yMin > 0.5 ? 0.2 : 0);
      }
    });
  }
  const paintedOf = (b) => { if (!painted) scanPainted(); return painted.get(b.id) || []; };
  return { rasterBlock, col, generic: GENERIC, isPublicLot };
}

/** metres from every free cell centre to the nearest blocked cell centre (3-4 chamfer, 0 for blocked) */
function chamfer(occ, nx, nz) {
  const INF = 60000, d = new Uint16Array(nx * nz);
  for (let c = 0; c < d.length; c++) d[c] = occ[c] ? 0 : INF;
  for (let j = 0; j < nz; j++) for (let i = 0, c = j * nx; i < nx; i++, c++) {
    let v = d[c]; if (!v) continue;
    if (i > 0) { const q = d[c - 1] + 3; if (q < v) v = q; }
    if (j > 0) {
      let q = d[c - nx] + 3; if (q < v) v = q;
      if (i > 0) { q = d[c - nx - 1] + 4; if (q < v) v = q; }
      if (i < nx - 1) { q = d[c - nx + 1] + 4; if (q < v) v = q; }
    }
    d[c] = v;
  }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1, c = j * nx + nx - 1; i >= 0; i--, c--) {
    let v = d[c]; if (!v) continue;
    if (i < nx - 1) { const q = d[c + 1] + 3; if (q < v) v = q; }
    if (j < nz - 1) {
      let q = d[c + nx] + 3; if (q < v) v = q;
      if (i < nx - 1) { q = d[c + nx + 1] + 4; if (q < v) v = q; }
      if (i > 0) { q = d[c + nx - 1] + 4; if (q < v) v = q; }
    }
    d[c] = v;
  }
  const out = new Float32Array(d.length), k = CS / 3;
  for (let c = 0; c < d.length; c++) out[c] = d[c] >= INF ? 99 : d[c] * k;
  return out;
}
