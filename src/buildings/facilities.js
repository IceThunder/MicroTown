// Transport / municipal / logistics facilities (plan.facilities), drawn as merged chunks + instanced vehicles.
import { parkedVehicles } from '../traffic/parkedVehicles.js';
import * as THREE from 'three';
import { getRegion } from '../core/region.js';
import { FKit, CH, INST_GEO, signAtlas } from './facilities/kit.js';
import * as F from './facilities/builders.js';
import * as E from './facilities/energy.js';
import { loadStationProps, drawStationProps } from './facilities/stationProps.js';
import { bikeShed } from './facilities/bikeShed.js';
import { carParkLayout, buildCarPark, carParkNight } from './carPark.js';

const FRONT_ROT = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const SIZE = { ebike_parking: [10, 4], ev_charging: [14, 6], battery_swap: [6, 5], ev_swap: [18, 10], express_point: [6, 5],
  express_hub: [30, 22], logistics_hub: [60, 34], waste_station: [22, 16], cleaning_depot: [26, 18], fuel_station: [28, 18], parking_garage: [50, 50], parking_surface: [40, 40] };
const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const LOD_BUILD = 1800, LOD_VEH = 1200;

/** lane of a car park ramp that goes up: +1 = the one on the +v side. Drivers keep to their side: the right of +u is n = (-uz, ux) */
function driveUpSide({ F }) { const right = -F.uz * F.vx + F.ux * F.vz > 0 ? 1 : -1; return getRegion().drivingSide === 'left' ? -right : right; }

/** driveway from the street side of a lot to the kerb; the strip is kept free of trees, lamps and garage entrances (ctx.driveways) */
function driveway(ctx, k, L, x, half) {
  let reach = 15; const z = L.d / 2;
  for (const o of [-half, 0, half]) { let q = 0; for (; q < 15; q += 0.25) { const [a, b] = k.world(x + o, z + q); if (ctx.roadQuery.onCarriageway(a, b, 0)) break; } reach = Math.min(reach, q); }
  if (reach >= 15) return;
  k.box(x, 0.14, z + reach / 2 - 0.4, half * 2, 0.07, reach + 0.6, 0x4a4d52); k.solid(x, 0, z + reach / 2 - 0.4, half * 2, 0.21, reach + 0.6, 'floor'); for (const s of [-1, 1]) k.box(x + s * half, 0.14, z + reach / 2 - 0.4, 0.14, 0.09, reach + 0.6, 0xb9b6ad);
  const p = k.world(x - half - 0.4, z - 5), q = k.world(x + half + 0.4, z + reach), g = { minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minZ: Math.min(p[1], q[1]), maxZ: Math.max(p[1], q[1]) };
  (ctx.driveways ||= []).push(g); ctx.assets?.removeIn(g.minX, g.maxX, g.minZ, g.maxZ);
}

/** light of station roofs and two-wheeler sheds on the ground at night (one draw call). at: [x, y, z, size x, size z] */
function groundLights(ctx, at) {
  const { THREE } = ctx, c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 3, 32, 32, 32); q.addColorStop(0, '#cbbf9c'); q.addColorStop(0.5, '#6a6350'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), at.length), M = new THREE.Matrix4();
  at.forEach(([x, y, z, sx, sz], i) => m.setMatrixAt(i, M.makeScale(sx, 1, sz).setPosition(x, y + 0.2, z))); m.computeBoundingSphere(); m.userData.noCollide = true; m.matrixAutoUpdate = false; return m;
}

export async function buildFacilities(ctx) {
  const { plan } = ctx, root = new THREE.Group(), kit = new FKit(mulberry(4242));
  kit.parked = parkedVehicles(ctx); kit.assets = ctx.assets; const props = loadStationProps();
  let nBuilt = 0, nPark = 0; const parkMeshes = [], lights = [];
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
      if (f.type === 'ebike_parking') lights.push([cx, Math.max(0, ctx.terrainHeight(cx, cz)), cz, 14, 8]);
      L = { w: s[0], d: s[1], use: 'free', free: true };
    }
    L.cap = f.capacity;
    k.rng = mulberry(Math.floor(f.x * 7 + f.z * 13) ^ 0x5bd1e995);
    k.setFrame(cx, cz, rot, L.free ? Math.max(0, ctx.terrainHeight(cx, cz)) : 0);
    L.light = (x, z, w, d) => { const [a, b] = k.world(x, z), turn = Math.abs(Math.sin(rot)) > 0.5; lights.push([a, k.y0 + 0.05, b, turn ? d : w, turn ? w : d]); };
    L.serve = (kind, x, z, r) => { const [a, b] = k.world(x, z); (ctx.energyPoints ||= []).push({ kind, x: a, z: b, y: k.y0, r }); };      // where a car stops for it (src/traffic/services.js)
    L.drive = (x, half) => driveway(ctx, k, L, x, half);
    try {
      const u = L.use;
      switch (f.type) {
        case 'parking_surface': F.parkingSurface(k, L); break;
        case 'parking_garage': {
          const C = lot && carParkLayout(ctx, lot, plan.landmarks?.[lot.landmarkId]?.faces || lot.frontage || f.facing, u === 'parkingGarage' ? 5 : 4);
          if (!C) { console.warn('[facilities] no room for a car park on lot', f.lotId); break; }
          C.driveUp = driveUpSide(C); parkMeshes.push(buildCarPark(ctx, C, { rng: k.rng, parked: kit.parked, index: nPark++ }));
          break;
        }
        case 'ebike_parking': bikeShed(k, L); break;
        case 'ev_charging': if (u !== 'parkingGarage') E.evCharging(k, L); break;      // car parks have their own chargers inside
        case 'battery_swap': E.batterySwap(k, L); break;
        case 'ev_swap': E.evSwap(k, L); break;
        case 'fuel_station': E.fuelStation(k, L); break;
        case 'express_point': F.expressPoint(k, L, !L.free); break;
        case 'express_hub': F.hub(k, L, false); break;
        case 'logistics_hub': if (u === 'warehouse') F.logisticsYard(k, L); else F.hub(k, L, true); break;
        case 'waste_station': F.wasteStation(k, L); break;
        case 'cleaning_depot': F.cleaningDepot(k, L); break;
      }
      nBuilt++;
    } catch (e) { console.error('[facilities]', f.type, f.id, e); }
  }

  (ctx.colliders ||= []).push(...kit.colliders);
  const atlas = signAtlas();
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0 });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const sign = new THREE.MeshBasicMaterial({ map: atlas });
  const inst = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4cc, transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.3, depthWrite: false });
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
    if (ch.glass.p.length) add(ch.glass.geo(false), glass, 260, false);
    for (const [kind, items] of Object.entries(ch.inst)) {
      const im = new THREE.InstancedMesh(geos[kind], inst, items.length);
      items.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, col.set(it.hex)); });
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.castShadow = false; im.receiveShadow = true;
      im.computeBoundingSphere(); root.add(im); ctx.lod.register(im, { far: LOD_VEH, small: true });
    }
  }
  const groundLight = groundLights(ctx, lights); root.add(groundLight);
  drawStationProps(ctx, await props, kit.props, root);
  for (const m of parkMeshes) { root.add(m); ctx.lod.register(m, { far: 2200 }); }
  ctx.addLayer('facilities', root);
  // inside a car park at night the lamps light the cars as well: more ambient light while the camera is in there
  // (less under the roof of a filling or charging station)
  const pts = ctx.energyPoints || [], nearStation = (c) => { let d = 26; for (let i = 0; i < pts.length; i++) { const e = Math.hypot(c.x - pts[i].x, c.z - pts[i].z, (c.y - pts[i].y) * 1.5); if (e < d) d = e; } return Math.min(1, (26 - d) / 14); };
  let boost = 1, shown = 1;
  ctx.onUpdate((dt) => {
    const c = ctx.camera.position, a = ctx.decks?.areaAt(c.x, c.z), want = 1 + (a && c.y < a.roofY + 1 ? 1.4 : nearStation(c)) * (ctx.nightFactor || 0);
    boost += (want - boost) * (1 - Math.exp(-dt * 4)); if (Math.abs(boost - want) < 0.01) boost = want;
    if (boost !== shown) { ctx.hemi.intensity *= boost / shown; shown = boost; }
  });
  ctx.onTimeChange(() => { ctx.hemi.intensity *= shown; });
  ctx.onTimeChange(c => {
    const nf = c.nightFactor ?? 0; carParkNight(nf); groundLight.material.opacity = 0.75 * nf; groundLight.visible = nf > 0.05;
    glow.color.setScalar(0.62 + 0.38 * nf);
    sign.color.setScalar(0.72 + 0.28 * nf);
  });
  console.info('[facilities] built', nBuilt, 'of', (plan.facilities || []).length, 'est. tris', Math.round(kit.tris), 'chunks', kit.chunks.size, 'meshes', root.children.length);
}
