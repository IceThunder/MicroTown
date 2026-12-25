// Detailed vehicle bodies (CC0 models converted by scripts/assets/vehicles.mjs): geometry, materials and lamp positions.
// Three levels per model: hi (own textures, only a few metres around the camera), mid and far (one shared atlas).
// Paint: alpha 0.5 in the colour textures = "paint", multiplied by the instance colour; alpha 1 keeps the texture colour.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getRegion } from '../core/region.js';
import glbUrl from '../assets/vehicles/vehicles.glb?url';
import farUrl from '../assets/vehicles/far.webp?url';

const TEX = import.meta.glob('../assets/vehicles/*.webp', { eager: true, query: '?url', import: 'default' });
// lamp: where the light quads sit: head / tail lamp height (y, ty) and distance from the centre (z, tz) in m; w, tw = spread and width of the pair relative to the body width
// roofY: height of the roof light, where the body is taller than the box body
export const VEHICLE_MODELS = {
  sedan: { rough: 0.32, metal: 0.25, lamp: { y: 0.69, z: 2.25, w: 0.97, ty: 0.93, tz: 2.23, tw: 0.98 } },
  suv: { rough: 0.32, metal: 0.25, lamp: { y: 0.97, z: 2.32, w: 1.0, ty: 1.18, tz: 2.33, tw: 1.0 } },
  suvEv: { rough: 0.3, metal: 0.3, lamp: { y: 0.93, z: 2.35, w: 1.0, ty: 1.14, tz: 2.32, tw: 1.0 } },
  kei: { rough: 0.35, metal: 0.15, lamp: { y: 0.71, z: 1.61, w: 1.0, ty: 0.86, tz: 1.57, tw: 1.0 } },
  bus: { rough: 0.45, metal: 0.05, lamp: { y: 0.72, z: 5.05, w: 1.15, ty: 1.0, tz: 5.26, tw: 1.05 }, mirror: true },   // door side follows the driving side
  courier: { rough: 0.5, metal: 0.05, lamp: { y: 1.06, z: 0.5, w: 0.22, ty: 0.74, tz: 0.81, tw: 0.25 } },
  mpv: { rough: 0.3, metal: 0.25, lamp: { y: 1.03, z: 2.42, w: 0.75, ty: 1.6, tz: 2.33, tw: 0.8 }, roofY: 2.16 },
  cargoVan: { rough: 0.4, metal: 0.1, lamp: { y: 1.18, z: 2.36, w: 0.8, ty: 1.35, tz: 2.32, tw: 0.85 } },
  parcel: { rough: 0.4, metal: 0.1, lamp: { y: 0.99, z: 2.62, w: 0.72, ty: 1, tz: 2.7, tw: 0.85 }, roofY: 2.92 },
  boxTruck: { rough: 0.45, metal: 0.1, lamp: { y: 0.98, z: 3.44, w: 0.77, ty: 0.75, tz: 3.46, tw: 0.95 } },
  drinkTruck: { rough: 0.4, metal: 0.15, lamp: { y: 1.2, z: 3.42, w: 0.85, ty: 1, tz: 3.45, tw: 0.95 } },
  miniTruck: { rough: 0.4, metal: 0.1, lamp: { y: 1.06, z: 2.47, w: 0.71, ty: 0.95, tz: 2.51, tw: 0.75 } },
  semi: { rough: 0.5, metal: 0.1, lamp: { y: 0.85, z: 6.08, w: 1.05, ty: 0.95, tz: 6.04, tw: 0.95 } },
  ebike: { rough: 0.5, metal: 0.05, lamp: { y: 1.1, z: 0.53, w: 0.2, ty: 0.55, tz: 0.86, tw: 0.25 } },
  ebikeB: { rough: 0.5, metal: 0.05, lamp: { y: 1.1, z: 0.53, w: 0.2, ty: 0.55, tz: 0.86, tw: 0.25 } },
  cityBike: { rough: 0.6, metal: 0.05, lamp: { y: 0.72, z: 0.82, w: 0.12, ty: 0.6, tz: 0.86, tw: 0.12 } },
  roadBike: { rough: 0.55, metal: 0.05, lamp: { y: 0.72, z: 0.62, w: 0.12, ty: 0.6, tz: 0.7, tw: 0.12 } },
  trike: { rough: 0.5, metal: 0.2, lamp: { y: 0.98, z: 0.95, w: 0.12, ty: 0.55, tz: 1.31, tw: 0.8 } },
  garbage: { rough: 0.5, metal: 0.1, lamp: { y: 0.93, z: 3.69, w: 0.95, ty: 0.9, tz: 3.65, tw: 0.95 }, roofY: 3.52 },
  sweeper: { rough: 0.45, metal: 0.1, lamp: { y: 1.05, z: 2.34, w: 0.8, ty: 0.9, tz: 2.95, tw: 0.85 }, roofY: 2.9 },
  // parked: not part of the traffic simulation, see parkedVehicles.js
  police: { parked: true, rough: 0.32, metal: 0.2, lamp: { y: 0.77, z: 2.2, w: 0.97, ty: 0.87, tz: 2.35, tw: 0.95 } },
  ambulance: { parked: true, rough: 0.45, metal: 0.05, lamp: { y: 1.12, z: 2.5, w: 0.88, ty: 0.98, tz: 2.45, tw: 0.95 } },
  fireEngine: { parked: true, rough: 0.35, metal: 0.15, lamp: { y: 1.42, z: 4.05, w: 0.85, ty: 1.1, tz: 4.1, tw: 0.95 } },
  coach: { parked: true, rough: 0.35, metal: 0.1, lamp: { y: 0.76, z: 5.62, w: 0.9, ty: 1.2, tz: 5.8, tw: 1.0 }, mirror: true },
  forklift: { parked: true, rough: 0.55, metal: 0.05, lamp: { y: 2.0, z: 0.6, w: 1.0, ty: 1.2, tz: 1.68, tw: 0.8 } },
  // two-wheelers without a rider (racks, sheds); the player rides off on the model with a rider
  scooterP: { parked: true, rough: 0.4, metal: 0.15, lamp: { y: 0.9, z: 0.6, w: 0.1, ty: 0.7, tz: 0.8, tw: 0.1 } },
  bikeP: { parked: true, rough: 0.5, metal: 0.2, lamp: { y: 0.8, z: 0.7, w: 0.1, ty: 0.6, tz: 0.8, tw: 0.1 } },
  ebikeP: { parked: true, rough: 0.45, metal: 0.25, lamp: { y: 0.8, z: 0.7, w: 0.1, ty: 0.6, tz: 0.8, tw: 0.1 } },
};

/** soft sky / horizon / ground picture reflected by paint and glass (no scene environment map exists) */
function skyTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64);
  for (const [s, k] of [[0, '#7fa9d6'], [0.38, '#c9dcec'], [0.48, '#f4f3ec'], [0.5, '#8d8c88'], [0.56, '#5a5a5a'], [1, '#3c3c3d']]) g.addColorStop(s, k);
  x.fillStyle = g; x.fillRect(0, 0, 128, 64); x.fillStyle = '#6f7780';
  for (let i = 0; i < 16; i++) { const h = 3 + (i * 7 % 5) * 2; x.fillRect(i * 8, 32 - h, 5 + i % 3, h); }           // skyline
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function paintable(mat) {
  mat.onBeforeCompile = (sh) => {
    // the instance colour must only reach the painted parts, so three's own multiplication is replaced
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
      float paint = smoothstep(0.0, 0.2, 1.0 - diffuseColor.a);        // steep: filtered edges count as paint, no pale outline
      #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
        diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, paint);
      #endif
      diffuseColor.a = 1.0;`);
  };
  mat.customProgramCacheKey = () => 'vehiclePaint';
  return mat;
}
/** -> { sedan: { hi: {geo, mat}, mid, far, lamp }, ... , setNight(f) }, or null when the files cannot be loaded (the caller keeps its box bodies) */
export async function loadVehicleModels(maxAniso = 4) {
  try {
    const tl = new THREE.TextureLoader(), tex = async (u, srgb) => { const t = await tl.loadAsync(u); t.flipY = false; t.anisotropy = maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const names = Object.keys(VEHICLE_MODELS), url = (n) => TEX[`../assets/vehicles/${n}.webp`];
    const [gltf, far, ...maps] = await Promise.all([new GLTFLoader().loadAsync(glbUrl), tex(farUrl, true), ...names.flatMap(n => [tex(url(n), true), tex(url(n + '_n'), false)])]);
    const geos = {}; gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => { if (o.isMesh) geos[o.name] = dequantize(o.geometry, o.scale.x); });
    const env = skyTexture(), all = [], out = {};
    const farMat = paintable(new THREE.MeshStandardMaterial({ map: far, roughness: 0.4, metalness: 0.1, envMap: env })); all.push(farMat);
    names.forEach((n, i) => {
      const K = VEHICLE_MODELS[n], mat = paintable(new THREE.MeshStandardMaterial({ map: maps[i * 2], normalMap: maps[i * 2 + 1], roughness: K.rough, metalness: K.metal, envMap: env })); all.push(mat);
      const g = ['hi', 'mid', 'far'].map(l => geos[`${n}_${l}`]);
      if (K.mirror && getRegion().drivingSide === 'right') g.forEach(mirrorX);
      out[n] = { hi: { geo: g[0], mat }, mid: { geo: g[1], mat: farMat }, far: { geo: g[2], mat: farMat }, lamp: K.lamp };
    });
    out.setNight = (f) => { for (const m of all) m.envMapIntensity = 0.75 - 0.65 * f; };
    out.setNight(0);
    return out;
  } catch (e) { console.error('[vehicles] detailed models unavailable, using box bodies', e); return null; }
}
/** quantised attributes -> plain metres, so instance matrices need no extra scale */
function dequantize(g, s) {
  const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { a[i * 3] = p.getX(i) * s; a[i * 3 + 1] = p.getY(i) * s; a[i * 3 + 2] = p.getZ(i) * s; }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.boundingBox = g.boundingSphere = null; return g;
}
function mirrorX(g) {
  const p = g.attributes.position, n = g.attributes.normal, I = g.index.array;
  for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); }
  for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; }
}
