// Building-surroundings detail (SAMPLE): one residential compound block + one commercial block beside a station.
// Everything else in the city is untouched, except that the sample hides the few compound-renderer details it replaces
// (old car ramp / bike shed / trees and lamps that sit inside the new lanes) by collapsing their triangles and
// removing their shared-model objects (ctx.assets.removeIn).
import * as THREE from 'three';
import { addBusStop, drawBusStops } from '../../props/busStops.js';
import { emit, inter } from './kit.js';
import { pickCompound, planCompoundSurroundings } from './compound.js';
import { pickShopBlock, planShops } from './shops.js';

/** props the street layer / compound renderer already put on the ground, as a 0.5 m occupancy grid (vertices 0.3..3 m above ground) */
function makeOccupancy(root, areas, extraPts = []) {
  const cells = new Set(), K = (x, z) => Math.floor(x * 2) * 100003 + Math.floor(z * 2);
  const inArea = (x, z) => areas.some(a => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1);
  const m = new THREE.Matrix4(), w = new THREE.Matrix4(), v = new THREE.Vector3();
  const scan = (geo, mw) => {
    const pa = geo.attributes.position.array, n = pa.length / 3;
    for (let i = 0; i < n; i++) {
      v.set(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]); if (mw) v.applyMatrix4(mw);
      if (v.y > 0.3 && v.y < 3 && inArea(v.x, v.z)) cells.add(K(v.x, v.z));
    }
  };
  if (root) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); const e = m.elements;
          if (!areas.some(a => e[12] > a.x0 - 8 && e[12] < a.x1 + 8 && e[14] > a.z0 - 8 && e[14] < a.z1 + 8)) continue;
          w.multiplyMatrices(o.matrixWorld, m); scan(o.geometry, w);
        }
      } else scan(o.geometry, o.matrixWorld.equals(new THREE.Matrix4()) ? null : o.matrixWorld);
    });
  }
  for (const [x, z] of extraPts) for (let dx = -0.5; dx <= 0.5; dx += 0.5) for (let dz = -0.5; dz <= 0.5; dz += 0.5) cells.add(K(x + dx, z + dz));
  return (r) => { for (let x = r.x0; x <= r.x1 + 0.25; x += 0.25) for (let z = r.z0; z <= r.z1 + 0.25; z += 0.25) if (cells.has(K(x, z))) return true; return false; };
}

/** remove compound-renderer details (merged boxes / colliders, shared-model trees / benches / lamps) that sit inside the cull rects */
function cullCompound(ctx, idx, cullRects, bounds, block) {
  const root = ctx.layers.get('compounds'); if (!root) return { tris: 0, trees: 0, props: 0, cols: 0 };
  const grpMain = root.children[idx * 2], grpDet = root.children[idx * 2 + 1], out = { tris: 0, trees: 0, props: 0, cols: 0 };
  const inR = (x, z, c) => { const m = c.m ?? 0; return x >= c.r.x0 - m && x <= c.r.x1 + m && z >= c.r.z0 - m && z <= c.r.z1 + m; };
  const meshes = [];
  for (const g of [grpMain, grpDet]) if (g) g.traverse(o => { if (o.isMesh) meshes.push(o); });
  // trees / furniture: only inside the compound's own block (street trees on the sidewalk stay)
  const drop = (c, m, cls) => ctx.assets.removeIn(Math.max(c.r.x0 - m, block.minX), Math.min(c.r.x1 + m, block.maxX), Math.max(c.r.z0 - m, block.minZ), Math.min(c.r.z1 + m, block.maxZ), cls);
  for (const c of cullRects) { out.trees += drop(c, 0.8, 'tree'); out.props += drop(c, c.m ?? 0, 'prop'); }
  for (const o of meshes) {
    const geo = o.geometry;
    if (!geo.attributes.aGlow || geo.index) continue;           // solid meshes only (not the facade mesh)
    const pa = geo.attributes.position.array, n = pa.length / 9;
    for (let t = 0; t < n; t++) {
      const b = t * 9; const x0 = pa[b], y0 = pa[b + 1], z0 = pa[b + 2], x1 = pa[b + 3], y1 = pa[b + 4], z1 = pa[b + 5], x2 = pa[b + 6], y2 = pa[b + 7], z2 = pa[b + 8];
      if (x0 === x1 && x1 === x2 && z0 === z1 && z1 === z2) continue;
      const ym = Math.max(y0, y1, y2);
      for (const c of cullRects) {
        if (ym > c.ymax || Math.min(y0, y1, y2) < 0) continue;
        if (inR(x0, z0, c) && inR(x1, z1, c) && inR(x2, z2, c)) { pa[b + 3] = pa[b + 6] = x0; pa[b + 4] = pa[b + 7] = y0; pa[b + 5] = pa[b + 8] = z0; out.tris++; break; }
      }
    }
    geo.attributes.position.needsUpdate = true;
  }
  const cols = ctx.colliders;
  for (let i = cols.length - 1; i >= 0; i--) {
    const c = cols[i]; if (c.maxX - c.minX > 14 || c.maxZ - c.minZ > 14 || c.y1 > 4.6) continue;
    const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2;
    if (x < bounds.x0 || x > bounds.x1 || z < bounds.z0 || z > bounds.z1) continue;
    if (cullRects.some(r => inR(x, z, { r: r.r, m: 0.3 }))) { cols.splice(i, 1); out.cols++; }
  }
  return out;
}

export function buildFrontage(ctx) {
  const t0 = performance.now(), plan = ctx.plan;
  if (!plan.compounds || !plan.compounds.length) return;
  ctx.colliders ??= [];
  const cp = pickCompound(plan), cIdx = plan.compounds.indexOf(cp);
  const shop = pickShopBlock(plan);
  const cb = plan.blocks[cp.blockIds[0]];
  const areas = [{ x0: cb.minX - 8, x1: cb.maxX + 8, z0: cb.minZ - 8, z1: cb.maxZ + 8 }, { x0: shop.b.minX - 8, x1: shop.b.maxX + 8, z0: shop.b.minZ - 8, z1: shop.b.maxZ + 8 }];
  // 1. plan the compound, hide what it replaces, then plan the shops against what is really on the ground
  const compoundPlan = planCompoundSurroundings(plan, cp);
  const culled = cullCompound(ctx, cIdx, compoundPlan.ops.cull, areas[0], cb);
  // shared-model objects are not in any layer: add their positions to the occupancy (before the frontage adds its own)
  const taken = ctx.assets.items.filter(i => !i.dead && i.y < 1 && areas.some(a => i.x > a.x0 && i.x < a.x1 && i.z > a.z0 && i.z < a.z1)).map(i => [i.x, i.z]);
  const occ = makeOccupancy(ctx.layers.get('props'), areas, taken);
  const cPlan = planCompoundSurroundings(plan, cp, occ);
  const sPlan = planShops(plan, shop, occ);
  const g1 = emit(THREE, cPlan.ops, ctx.colliders, 'frontage-compound', ctx.assets), g2 = emit(THREE, sPlan.ops, ctx.colliders, 'frontage-shops', ctx.assets);
  if (sPlan.info.busStop) { const q = sPlan.info.busStop; addBusStop(ctx, q.x, q.z, q.ix, q.iz); }
  drawBusStops(ctx);
  const root = new THREE.Group();
  root.add(g1.group, g2.group);
  ctx.addLayer('frontage', root);
  ctx.lod?.register(root, { far: 1500 });
  ctx.frontage = { compound: { id: cp.id, name: cp.name, x: cp.x, z: cp.z, ...cPlan.info }, shops: { x: shop.b.cx, z: shop.b.cz, ...sPlan.info }, culled };
  console.info(`[frontage] compound ${cp.id} ${cp.name} (block ${cb.id}), shops block ${shop.b.id} next to ${shop.s.id}: ${g1.stats.meshes + g2.stats.meshes} meshes, ${g1.stats.tris + g2.stats.tris} tris, culled ${JSON.stringify(culled)}, ${(performance.now() - t0).toFixed(0)} ms`);
}
export { inter };
