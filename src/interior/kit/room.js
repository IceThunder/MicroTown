// =====================================================================
//  createKitRoom(): per-room instance collector.
//   Structure  -> THREE.InstancedMesh per module type (wall1/2/3, door, window, glass door, head, corner, floor/ceiling tiles,
//                 glass pane) - geometry shared from the kit cache, only instance matrices belong to the room.
//   Furniture  -> every prefab placement goes into ONE THREE.BatchedMesh per group (world / ceiling): all prefab geometries
//                 are packed once per room into the batch buffers so the whole furniture set is a single draw call.
//   finish()   -> builds the meshes; dispose() frees instance data + room materials, never the shared geometries.
// =====================================================================
import * as THREE from 'three';
import { moduleGeometry, paneGeometry, floorTileGeometry, ceilTileGeometry, OPENING, WALL_H } from './structure.js';
import { prefabGeometry, prefabInfo } from './prefabs.js';
import { createKitMaterial, createFloorMaterial, createGlassMaterial } from './material.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const mat = (x, y, z, rot, sx = 1, sy = 1, sz = 1) => { _q.setFromEuler(_e.set(0, rot, 0)); return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)).clone(); };
const HALF_PI = Math.PI / 2;

export function createKitRoom({ tier = 'mid', palette = {}, wallH = WALL_H } = {}) {
  const km = createKitMaterial(tier, palette);
  const mats = [km.material];
  const colliders = [], windows = [];
  const inst = new Map();        // 'group|module' -> {name, geo, material, list:[Matrix4], group}
  const items = new Map();       // group -> [{name, m, alts}]
  const groups = {};
  const out = new THREE.Group(); out.name = 'kitRoom';
  const getGroup = (g) => g === 'world' ? out : (groups[g] ||= Object.assign(new THREE.Group(), { name: g }));
  const instOf = (group, key, geo, material) => { const k = group + '|' + key; let r = inst.get(k); if (!r) { r = { name: key, geo, material, group, list: [] }; inst.set(k, r); } return r; };
  const track = (m) => { mats.push(m); return m; };
  let floorMats = {}, glassMat = null;
  const floorMat = (v) => floorMats[v] ||= track(createFloorMaterial(v));

  const R = {
    group: out, kitMaterial: km, colliders, windows, get floorMats() { return floorMats; },
    /** raw module instance (kit material) */
    module(name, x, y, z, rot = 0, sx = 1, sy = 1, sz = 1, group = 'world') {
      instOf(group, name, moduleGeometry(name), km.material).list.push(mat(x, y, z, rot, sx, sy, sz)); return R;
    },
    pane(x, y, z, rot, w, h) {
      glassMat ||= track(createGlassMaterial());
      instOf('world', 'pane', paneGeometry(), glassMat).list.push(mat(x, y, z, rot, w, h, 1)); return R;
    },
    /** floor rectangle made of 1 m tiles (partial edge tiles are scaled); variant: wood|tile|concrete|stone */
    floor(variant, x0, z0, x1, z1, y = 0) {
      const mt = floorMat(variant), g = floorTileGeometry(), r = instOf('world', 'floor_' + variant, g, mt);
      for (let x = x0; x < x1 - 1e-6; x += 1) for (let z = z0; z < z1 - 1e-6; z += 1) r.list.push(mat(x, y, z, 0, Math.min(1, x1 - x), 1, Math.min(1, z1 - z)));
      return R;
    },
    ceiling(x0, z0, x1, z1, y = wallH) {
      const r = instOf('ceiling', 'ceilTile', ceilTileGeometry(), km.material);
      for (let x = x0; x < x1 - 1e-6; x += 1) for (let z = z0; z < z1 - 1e-6; z += 1) r.list.push(mat(x, y, z, 0, Math.min(1, x1 - x), 1, Math.min(1, z1 - z)));
      return R;
    },
    /** solid fill s0..s1 with 3/2/1 m modules (+ one scaled remainder) */
    solidRun(axis, fixed, s0, s1, t, y = 0, sy = 1) {
      const rot = axis === 'x' ? 0 : -HALF_PI; let cur = s0;
      const at = (len, name) => { const [x, z] = axis === 'x' ? [cur, fixed] : [fixed, cur]; R.module(name, x, y, z, rot, len / MOD[name], sy, t); cur += len; };
      const MOD = { wall3: 3, wall2: 2, wall1: 1 };
      while (s1 - cur > 3 - 1e-6) at(3, 'wall3');
      if (s1 - cur > 2 - 1e-6) at(2, 'wall2');
      if (s1 - cur > 1 - 1e-6) at(1, 'wall1');
      if (s1 - cur > 1e-3) at(s1 - cur, 'wall1');
    },
    /**
     * Wall run (axis 'x' runs along x at z=fixed, 'z' along z at x=fixed) from a to b.
     * openings: [{a,b,type:'door'|'window'|'glassDoor'|'arch'}] - the opening module is scaled to a..b.
     * Records colliders (solid pieces, window sills) and windows[] exactly like the old builder.
     */
    wallRun(axis, fixed, a, b, { t = 0.12, h = wallH, openings = [] } = {}) {
      const ops = [...openings].sort((p, q) => p.a - q.a), rot = axis === 'x' ? 0 : -HALF_PI;
      const box = (s0, s1) => axis === 'x' ? { minX: s0, maxX: s1, minZ: fixed - t / 2, maxZ: fixed + t / 2 } : { minX: fixed - t / 2, maxX: fixed + t / 2, minZ: s0, maxZ: s1 };
      const solid = (s0, s1) => { if (s1 - s0 < 1e-3) return; R.solidRun(axis, fixed, s0, s1, t); colliders.push(box(s0, s1)); };
      let cur = a;
      for (const o of ops) {
        const spec = OPENING[o.type || 'door']; solid(cur, o.a);
        const n = o.type === 'glassDoor' ? Math.max(1, Math.round((o.b - o.a) / spec.len)) : 1, w = (o.b - o.a) / n;
        for (let i = 0; i < n; i++) { const s = o.a + i * w; R.module(spec.mod, axis === 'x' ? s : fixed, 0, axis === 'x' ? fixed : s, rot, w / spec.len, 1, t); }
        let wc = null;
        if (spec.y0 > 0.05) { wc = box(o.a, o.b); colliders.push(wc); }
        if (o.type === 'window' || o.type === 'glassDoor') {
          const [x, z] = axis === 'x' ? [o.a + 0.05, fixed] : [fixed, o.a + 0.05];
          R.pane(x, spec.y0 + 0.05, z, rot, o.b - o.a - 0.1, spec.y1 - spec.y0 - 0.1);
          windows.push({ axis, fixed, a: o.a, b: o.b, y0: spec.y0, y1: spec.y1, t, rect: wc });   // read by variation.js
        }
        cur = o.b;
      }
      solid(cur, b);
      return R;
    },
    corner(x, z, t) { R.module('corner', x, 0, z, 0, t, 1, t); colliders.push({ minX: x - t / 2, maxX: x + t / 2, minZ: z - t / 2, maxZ: z + t / 2 }); return R; },
    /**
     * Place a prefab. rot in radians (multiples of PI/2 keep the collider exact), opts: y, sx/sy/sz scale, group ('world'|'ceiling'),
     * collide (default true), alts: other prefab names it may be swapped with (variation families; same footprint).
     */
    place(name, x, z, rot = 0, { y = 0, sx = 1, sy = 1, sz = 1, group = 'world', collide = true, alts = null } = {}) {
      const info = prefabInfo(name);
      (items.get(group) || items.set(group, []).get(group)).push({ name, m: mat(x, y, z, rot, sx, sy, sz), alts });
      if (collide) {
        const c = Math.cos(rot), s = Math.sin(rot);
        for (const [x0, z0, x1, z1] of info.col) {
          const xs = [], zs = [];
          for (const [lx, lz] of [[x0 * sx, z0 * sz], [x1 * sx, z0 * sz], [x0 * sx, z1 * sz], [x1 * sx, z1 * sz]]) { xs.push(x + lx * c + lz * s); zs.push(z - lx * s + lz * c); }
          colliders.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
        }
      }
      return items.get(group).length - 1;
    },
    /** build the meshes. Returns {root, instanced:[...], batches:[...]} */
    finish() {
      const instanced = [], batches = [], variantIds = [];
      for (const r of inst.values()) {
        const mesh = new THREE.InstancedMesh(r.geo, r.material, r.list.length);
        r.list.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.instanceMatrix.needsUpdate = true;
        mesh.name = r.name.startsWith('floor_') ? (r.name === 'floor_wood' ? 'floorWood' : r.name === 'floor_tile' ? 'floorTile' : r.name) : 'kit_' + r.name;
        mesh.matrixAutoUpdate = false; mesh.userData.kit = r.name;
        if (r.material === km.material) mesh.onBeforeRender = km.sync;
        getGroup(r.group).add(mesh); instanced.push(mesh);
      }
      for (const [group, list] of items) {
        const names = new Set(); for (const it of list) { names.add(it.name); it.alts?.forEach(a => names.add(a)); }
        let nv = 0, ni = 0; for (const n of names) { const g = prefabGeometry(n); nv += g.attributes.position.count; ni += g.index.count; }
        const b = new THREE.BatchedMesh(list.length, nv, ni, km.material);
        b.name = 'kit_furniture_' + group; b.perObjectFrustumCulled = false; b.sortObjects = false; b.frustumCulled = false;
        const gid = {}; for (const n of names) gid[n] = b.addGeometry(prefabGeometry(n));
        list.forEach((it, i) => { const id = b.addInstance(gid[it.name]); b.setMatrixAt(id, it.m); if (it.alts) variantIds.push({ id, name: it.name, alts: it.alts }); });
        const obr = b.onBeforeRender; b.onBeforeRender = function (...a) { km.sync(); obr.apply(this, a); }; b.userData.gid = gid;   // BatchedMesh needs its own hook
        getGroup(group).add(b); batches.push(b);
      }
      for (const p of km.proxies) out.add(p);
      R.batches = batches; R.instanced = instanced; R.variantSlots = variantIds;
      const ceiling = groups.ceiling || null;
      return { root: out, ceiling, instanced, batches };
    },
    /** swap each registered variant slot to a family member chosen by pick(list)->name (same footprint). */
    applyVariants(pick) {
      const b = R.batches?.find(x => x.name === 'kit_furniture_world'); if (!b) return;
      for (const v of R.variantSlots) { const n = pick([v.name, ...v.alts]); b.setGeometryIdAt(v.id, b.userData.gid[n]); }
    },
    /** frees this room's instance data + materials. Shared geometries stay in the kit cache. */
    dispose() {
      for (const m of R.instanced || []) m.dispose();
      for (const b of R.batches || []) b.dispose();
      for (const m of mats) m.dispose();
      km.dispose(); inst.clear(); items.clear(); colliders.length = 0;
    },
  };
  return R;
}
