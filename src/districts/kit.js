// Helpers handed to each district refinement module (DISTRICTS.md). Keeps every district self-contained:
// own seeded RNG, own layer, placement checks against the shared world, cheap instancing + colliders.
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';
import { getColliders } from '../core/colliders.js';
import { getRoadQuery } from '../plan/roadQuery.js';
import { metroEntranceRects } from '../hollow/city/metro.js';
import { createTerrainProbe } from './dry.js';

const normRect = (q) => ('minX' in q ? q : { minX: Math.min(q.x0, q.x1), maxX: Math.max(q.x0, q.x1), minZ: Math.min(q.z0, q.z1), maxZ: Math.max(q.z0, q.z1) });

export function createDistrictKit(ctx, d) {
  const { plan } = ctx;
  const group = new THREE.Group(); group.name = 'district:' + d.key;
  const col = getColliders(ctx); col.ensure();
  // metroEntranceRects returns {x0,x1,z0,z1}; normalise to min/max (the old code read minX… and never matched, found via #87)
  const keepOut = (() => { try { return (metroEntranceRects(plan) || []).map(normRect); } catch { return []; } })();
  const inRect = (x, z, r, q) => x + r > q.minX && x - r < q.maxX && z + r > q.minZ && z - r < q.maxZ;
  const boxes = [];
  let ground = null;                                      // groundUsed(): fill rasters and lots of this district, looked up on first use
  // walk-in buildings (hollow entries; shells may stream in later) bucketed in a 40 m grid, only those touching this district
  const HG = 40, hollowGrid = new Map();
  if (ctx.hollow) for (const e of ctx.hollow.entries.values()) {
    const q = e.bounds; if (!q || !inRect((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, Math.max(q.maxX - q.minX, q.maxZ - q.minZ), d.rect)) continue;
    for (let i = Math.floor(q.minX / HG); i <= Math.floor(q.maxX / HG); i++) for (let j = Math.floor(q.minZ / HG); j <= Math.floor(q.maxZ / HG); j++) {
      const k = i + ',' + j; (hollowGrid.get(k) || hollowGrid.set(k, []).get(k)).push(q);
    }
  }
  const heightAt = createTerrainProbe(ctx);
  const rq = ctx.roadQuery || getRoadQuery(plan), CELL = plan.CELL, HALF = plan.HALF;
  /** on a carriageway (cars drive here)? */
  const onCarriageway = (x, z, m = 0.5) => rq.onCarriageway(x, z, m);
  /** road along grid line idx: axis 'z' = N-S road at x = -HALF+idx*CELL, 'x' = E-W road at z. -> {type,width,carriageway,sidewalk} (cached;
   *  sampled at the middle of the district along the line via roadQuery.frontage, which falls back to the grid rule where the segment was dropped) */
  const lineMemo = new Map();
  function lineRoad(axis, idx) {
    const k = axis + idx; let v = lineMemo.get(k); if (v) return v;
    const c = -HALF + idx * CELL, m = axis === 'z' ? (d.rect.minZ + d.rect.maxZ) / 2 : (d.rect.minX + d.rect.maxX) / 2;
    v = axis === 'z' ? rq.frontage({ i: idx, minX: c + 1, cz: m }, 'west') : rq.frontage({ j: idx, minZ: c + 1, cx: m }, 'north');
    lineMemo.set(k, v); return v;
  }
  return {
    THREE, ctx, plan, d, group,
    rng: mulberry32(0x5eed ^ (d.id * 7919 + 17)),          // deterministic per district
    inside: (x, z) => inRect(x, z, 0, d.rect),
    onCarriageway, lineRoad, roadQuery: rq,
    /** free spot for an object of radius r standing on the ground: inside the district, off the carriageway, not in metro /
     *  underground entrances, not overlapping any existing collider (buildings, props, hollow shells, piers…) */
    placeable(x, z, r = 0.6) {
      if (!inRect(x, z, -r, d.rect) || onCarriageway(x, z) || Math.abs(heightAt(x, z)) > 0.3) return false;
      for (const q of keepOut) if (inRect(x, z, r + 1, q)) return false;
      if (col.hasHoles && col.inHole(x, z)) return false;
      for (const q of hollowGrid.get(Math.floor(x / HG) + ',' + Math.floor(z / HG)) || []) if (inRect(x, z, r + 0.5, q)) return false;
      return !hitBox(x, z, r);
    },
    /** ground already in use although nothing stands on it: a fill feature (court, playground, parking row, yard) or a parking / building lot
     *  within r of the point. placeable() only knows solid things, so ask this too before laying paving or picking a site. */
    groundUsed(x, z, r = 1) {
      ground ||= { fill: (ctx._fillBlocks || []).filter(b => inRect(b.b.cx, b.b.cz, 80, d.rect)), lots: plan.lots.filter(l => l.landmarkId == null && inRect(l.x, l.z, 80, d.rect)), fac: (plan.facilities || []).filter(f => f.lotId == null && inRect(f.x, f.z, 20, d.rect)) };
      for (const bd of ground.fill) {
        if (x + r < bd.x0 || z + r < bd.z0 || x - r > bd.x0 + bd.nx * 2 || z - r > bd.z0 + bd.nz * 2) continue;
        for (let j = Math.max(0, Math.floor((z - r - bd.z0) / 2)); j <= Math.min(bd.nz - 1, Math.floor((z + r - bd.z0) / 2)); j++)
          for (let i = Math.max(0, Math.floor((x - r - bd.x0) / 2)); i <= Math.min(bd.nx - 1, Math.floor((x + r - bd.x0) / 2)); i++) if (bd.taken[j * bd.nx + i] === 2) return true;
      }
      for (const l of ground.lots) if (inRect(x, z, r, l)) return true;
      for (const f of ground.fac) if (Math.abs(f.x - x) < r + 9 && Math.abs(f.z - z) < r + 9) return true;   // e-bike sheds, bins ... on open ground
      return false;
    },
    /** InstancedMesh from geometry + material + [{x,y,z,ry,s}] — one draw call; static */
    instanced(geo, mat, items, { cast = true, receive = false } = {}) {
      if (!items.length) return null;
      const m = new THREE.InstancedMesh(geo, mat, items.length), o = new THREE.Object3D();
      items.forEach((t, i) => { o.position.set(t.x, t.y ?? 0, t.z); o.rotation.set(0, t.ry || 0, 0); o.scale.setScalar(t.s || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.userData.noCollide = true;
      group.add(m); return m;
    },
    /** solid obstacle for player + vehicles (world AABB) */
    collider(b) { boxes.push({ role: 'prop', ...b }); },
    _finish() {
      if (boxes.length) col.addSet('district:' + d.key, boxes);
      if (group.children.length) {
        ctx.addLayer('district:' + d.key, group);
        ctx.lod?.register(group, { far: 1400, center: new THREE.Vector3(d.cx, 10, d.cz), radius: Math.hypot(d.rect.maxX - d.rect.minX, d.rect.maxZ - d.rect.minZ) / 2 });
      }
      return { meshes: group.children.length, colliders: boxes.length };
    },
  };
  function hitBox(x, z, r) {
    const G = 40;
    for (let i = Math.floor((x - r) / G); i <= Math.floor((x + r) / G); i++) for (let j = Math.floor((z - r) / G); j <= Math.floor((z + r) / G); j++) {
      const a = col.cell(i, j); if (!a) continue;
      for (const b of a) if (b.y0 < 2 && b.y1 > 0.3 && inRect(x, z, r, b)) return true;
    }
    return false;
  }
}
