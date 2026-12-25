// Transport / municipal / logistics facilities (plan.facilities), drawn as merged chunks + instanced vehicles.
import { parkedVehicles } from '../traffic/parkedVehicles.js';
import * as THREE from 'three';
import { FKit, CH, INST_GEO, signAtlas } from './facilities/kit.js';
import * as F from './facilities/builders.js';

const FRONT_ROT = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const SIZE = { ebike_parking: [10, 4], ev_charging: [14, 6], battery_swap: [6, 5], ev_swap: [18, 10], express_point: [6, 5],
  express_hub: [30, 22], logistics_hub: [60, 34], waste_station: [22, 16], cleaning_depot: [26, 18], fuel_station: [28, 18], parking_garage: [50, 50], parking_surface: [40, 40] };
const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const LOD_BUILD = 1800, LOD_VEH = 1200;

export function buildFacilities(ctx) {
  const { plan } = ctx, root = new THREE.Group(), kit = new FKit(mulberry(4242));
  kit.parked = parkedVehicles(ctx);
  let nBuilt = 0;
  for (const f of plan.facilities || []) {
    const lot = f.lotId != null ? plan.lots[f.lotId] : null;
    let L, rot, cx = f.x, cz = f.z;
    const k = kit;
    if (lot) {
      const lm = plan.landmarks?.[lot.landmarkId] || {};
      const face = lm.faces || lot.frontage || f.facing;
      rot = FRONT_ROT[face] ?? 0;
      if (lot.use === 'parkingLot' && !(lm.faces || lot.frontage)) rot = (lot.seed % 4) * Math.PI / 2;
      const swap = Math.abs(Math.sin(rot)) > 0.5;
      L = { w: swap ? lot.d : lot.w, d: swap ? lot.w : lot.d, use: lot.use, free: false };
      cx = lot.x; cz = lot.z;
    } else {
      const s = SIZE[f.type] || [10, 6];
      rot = (f.facing === 'north' || f.facing === 'west') ? Math.PI : 0;
      L = { w: s[0], d: s[1], use: 'free', free: true };
    }
    L.cap = f.capacity;
    k.rng = mulberry(Math.floor(f.x * 7 + f.z * 13) ^ 0x5bd1e995);
    k.setFrame(cx, cz, rot, L.free ? Math.max(0, ctx.terrainHeight(cx, cz)) : 0);
    try {
      const u = L.use;
      switch (f.type) {
        case 'parking_surface': F.parkingSurface(k, L); break;
        case 'parking_garage': F.garage(k, L, u !== 'parkingGarage'); break;
        case 'ebike_parking': F.ebikeParking(k, L); break;
        case 'ev_charging': F.evCharging(k, L, u === 'parkingGarage' ? 'ring' : 'centre'); break;
        case 'battery_swap': F.batterySwap(k, L); break;
        case 'ev_swap': F.evSwap(k, L); break;
        case 'fuel_station': F.fuelStation(k, L); break;
        case 'express_point': F.expressPoint(k, L, !L.free); break;
        case 'express_hub': F.hub(k, L, false); break;
        case 'logistics_hub': if (u === 'warehouse') F.logisticsYard(k, L); else F.hub(k, L, true); break;
        case 'waste_station': F.wasteStation(k, L); break;
        case 'cleaning_depot': F.cleaningDepot(k, L); break;
      }
      nBuilt++;
    } catch (e) { console.error('[facilities]', f.type, f.id, e); }
  }

  const atlas = signAtlas();
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const sign = new THREE.MeshBasicMaterial({ map: atlas });
  const inst = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 });
  const geos = {}; for (const key of Object.keys(INST_GEO)) geos[key] = INST_GEO[key]();
  const col = new THREE.Color();
  const add = (geo, mat, far, shadow) => {
    const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.castShadow = shadow; m.receiveShadow = true;
    root.add(m); ctx.lod.register(m, { far }); return m;
  };
  for (const ch of kit.chunks.values()) {
    if (ch.solid.p.length) add(ch.solid.geo(false), solid, LOD_BUILD, true);
    if (ch.glow.p.length) add(ch.glow.geo(false), glow, LOD_BUILD, false);
    if (ch.sign.p.length) add(ch.sign.geo(true), sign, LOD_BUILD, false);
    for (const [kind, items] of Object.entries(ch.inst)) {
      const im = new THREE.InstancedMesh(geos[kind], inst, items.length);
      items.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, col.set(it.hex)); });
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.castShadow = false; im.receiveShadow = true;
      im.computeBoundingSphere(); root.add(im); ctx.lod.register(im, { far: LOD_VEH, small: true });
    }
  }
  ctx.addLayer('facilities', root);
  ctx.onTimeChange(c => {
    const nf = c.nightFactor ?? 0;
    glow.color.setScalar(0.62 + 0.38 * nf);
    sign.color.setScalar(0.72 + 0.28 * nf);
  });
  console.info('[facilities] built', nBuilt, 'of', (plan.facilities || []).length, 'est. tris', Math.round(kit.tris), 'chunks', kit.chunks.size, 'meshes', root.children.length);
}
