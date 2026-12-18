// =====================================================================
//  Kit geometry core: material SLOTS (a per-vertex float attribute `aSlot` that the kit shader maps to the room's
//  palette), a tiny primitive DSL, and the global geometry cache. Every geometry is built ONCE per page and shared by
//  all rooms; rooms only own instance matrices.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** palette slots. The first block (role slots) is driven by the room/tier palette and by variation.js tints. */
export const SLOT = {
  wall: 0, accent: 1, frame: 2, wood: 3, darkWood: 4, fabric: 5, fabric2: 6, bedding: 7, rug: 8, white: 9, steel: 10,
  black: 11, plant: 12, pot: 13, ceil: 14, lamp: 15, screen: 16, paper: 17, art1: 18, art2: 19, art3: 20, mirror: 21,
  ceramic: 22, skin: 23,
};
export const SLOT_COUNT = 24;

export const stats = { geometryBuilds: 0, cached: 0 };
const cache = new Map();
/** build-once cache: cached('prefab:sofa3', () => geometry) */
export function cached(key, make) {
  let g = cache.get(key);
  if (!g) { g = make(); g.userData.kitKey = key; cache.set(key, g); stats.geometryBuilds++; stats.cached = cache.size; }
  return g;
}
export const cacheKeys = () => [...cache.keys()];

function tag(g, slot) {
  const n = g.attributes.position.count;
  g.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(n).fill(SLOT[slot] ?? slot), 1));
  return g;
}

/** primitive collector -> ONE merged geometry with aSlot. */
export function geoBuilder() {
  const parts = [];
  const add = (g, slot) => { parts.push(tag(g, slot)); return P; };
  const P = {
    box(slot, x0, y0, z0, x1, y1, z1) {
      if (x1 - x0 < 1e-5 || y1 - y0 < 1e-5 || z1 - z0 < 1e-5) return P;
      return add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), slot);
    },
    cyl(slot, x, y0, z, r, h, seg = 12, rTop = r) { return add(new THREE.CylinderGeometry(rTop, r, h, seg).translate(x, y0 + h / 2, z), slot); },
    sphere(slot, x, y, z, r) { return add(new THREE.SphereGeometry(r, 10, 8).translate(x, y, z), slot); },
    torus(slot, x, y, z, R, t, rotY = 0) { return add(new THREE.TorusGeometry(R, t, 6, 16).rotateY(rotY).translate(x, y, z), slot); },
    plane(slot, g) { return add(g, slot); },
    build() {
      const m = mergeGeometries(parts, false); parts.forEach(g => g.dispose());
      m.computeBoundingBox(); m.computeBoundingSphere(); return m;
    },
  };
  return P;
}
