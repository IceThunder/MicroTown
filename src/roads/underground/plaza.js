// Plazas (下沉広場) of underground stations. S4's is the hollow recessed pit (terrain/park ground discarded inside its rect by a shader patch);
// every other plan plaza is drawn flush with the street (see buildSunkenPlazas).
import { Buf, rgb } from './geo.js';
import { HOLLOW_STATION_ID, HOLLOW_PLAZA } from '../../hollow/samples/metroStationInfo.js';

const MAXH = 16;

export function plazaRects(plan) {
  // the hollow interchange (src/hollow/samples/metroStation.js) owns its own, bigger plaza: same terrain cut, no old plaza geometry
  const hp = HOLLOW_PLAZA;
  return (plan.transit?.underground?.stations || []).map((u) => (u.stationId === HOLLOW_STATION_ID ? { x: (hp.x0 + hp.x1) / 2, z: (hp.z0 + hp.z1) / 2, w: hp.x1 - hp.x0, d: hp.z1 - hp.z0, hollow: true } : u.sunkenPlaza)).filter(Boolean)
    .map((p) => ({ p, x0: p.x - p.w / 2, x1: p.x + p.w / 2, z0: p.z - p.d / 2, z1: p.z + p.d / 2 }));
}

/** discard fragments of `mat` inside any rect (world xz) */
export function patchHoles(THREE, mat, rects) {
  if (mat.userData.__holes) return;
  mat.userData.__holes = true;
  const arr = Array.from({ length: MAXH }, (_, i) => rects[i] ? new THREE.Vector4(rects[i].x0, rects[i].z0, rects[i].x1, rects[i].z1) : new THREE.Vector4());
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.uHoles = { value: arr };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vHW;\nuniform vec4 uHoles[${MAXH}];`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      for (int i = 0; i < ${MAXH}; i++) { vec4 h = uHoles[i]; if (vHW.x > h.x && vHW.x < h.z && vHW.z > h.y && vHW.z < h.w) discard; }`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : '') + '|holes';
  mat.needsUpdate = true;
}

export function patchSurface(ctx, rects) {
  const { THREE } = ctx;
  let n = 0;
  for (const name of ['terrain', 'parks']) {
    const layer = ctx.layers.get(name); if (!layer) continue;
    layer.updateMatrixWorld(true);
    layer.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || !o.material || o.material.isMeshBasicMaterial || o.material.isShaderMaterial) return;
      const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (!rects.some((r) => bb.max.x > r.x0 - 1 && bb.min.x < r.x1 + 1 && bb.max.z > r.z0 - 1 && bb.min.z < r.z1 + 1)) return;
      for (const m of [].concat(o.material)) { patchHoles(THREE, m, rects); n++; }
    });
  }
  return n;
}

/** Plazas (下沉広場) of the plan. Only S4's (hollow, src/hollow/samples/metroStation.js) is a real recessed, walkable pit. The others have no hollow
 *  connection to their station (the plan's plaza <-> concourse link only exists in the visual underground layer), so they are NOT recessed:
 *  the terrain is not cut and no pit geometry is drawn. They become flush paved plazas (stone slab 0.06 m over the block pad, planters with trees,
 *  two water basins, a glass skylight kiosk) with simple prop colliders on the planters / basins, so there is no pit to walk over. */
export function buildSunkenPlazas(ctx) {
  const { THREE } = ctx;
  const rects = plazaRects(ctx.plan).slice(0, MAXH);
  const root = new THREE.Group();
  const patchRects = rects.filter((r) => r.p.hollow);
  const patch = () => (patchRects.length ? patchSurface(ctx, patchRects) : 0);
  const B = new Buf(), W = new Buf();
  const stone = rgb('#b9b4a8'), stone2 = rgb('#a39e92'), floor = rgb('#cfc8b8'), tile = rgb('#bdb6a4');
  const glass = rgb('#9fc6d6'), trunk = rgb('#6b4a2e'), leaf = rgb('#3f8a3c'), leaf2 = rgb('#56a04a'), water = rgb('#3c8fb8'), planter = rgb('#7c9a5a');
  const Y0 = 0.1, Y1 = 0.135;            // block pad top (terrain.js PAD_Y) -> plaza paving top
  const cols = (ctx.colliders ??= []);
  const prop = (x0, x1, z0, z1, y1) => cols.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: 0, y1, role: 'prop' });
  for (const { p, x0, x1, z0, z1 } of rects) {
    if (p.hollow) continue;
    const cx = p.x, cz = p.z, hx = p.w / 2, hz = p.d / 2;
    const ringZ = Math.min(4, hz * 0.4), fx = hx - 3, fz = hz - ringZ;
    B.box(x0, x1, Y0 - 0.02, Y1, z0, z1, floor);
    // tile bands every 4 m
    for (let x = x0 + 4; x < x1 - 1; x += 4) B.box(x - 0.05, x + 0.05, Y1, Y1 + 0.012, z0 + 0.3, z1 - 0.3, tile, false);
    // coping line round the edge
    B.box(x0, x1, Y1, Y1 + 0.03, z0, z0 + 0.25, stone2); B.box(x0, x1, Y1, Y1 + 0.03, z1 - 0.25, z1, stone2);
    B.box(x0, x0 + 0.25, Y1, Y1 + 0.03, z0, z1, stone2); B.box(x1 - 0.25, x1, Y1, Y1 + 0.03, z0, z1, stone2);
    // central glass skylight kiosk (visual + collider)
    const px = Math.min(2.6, fx * 0.4), pz = Math.min(2.0, fz * 0.6);
    B.box(cx - px, cx + px, Y1, Y1 + 0.5, cz - pz, cz + pz, stone2);
    W.box(cx - px, cx + px, Y1 + 0.5, Y1 + 0.9, cz - pz, cz + pz, glass);
    prop(cx - px, cx + px, cz - pz, cz + pz, 0.9);
    if (fx >= 5) for (const sx of [-1, 1]) {
      const wx0 = cx + sx * (px + 0.9), wx1 = cx + sx * (fx - 1.0);
      const a = Math.min(wx0, wx1) - 0.25, b = Math.max(wx0, wx1) + 0.25;
      B.box(a, b, Y1, Y1 + 0.45, cz - 1.7, cz + 1.7, stone);
      W.box(a + 0.25, b - 0.25, Y1 + 0.4, Y1 + 0.42, cz - 1.45, cz + 1.45, water, false);
      prop(a, b, cz - 1.7, cz + 1.7, 0.45);
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) {
      if (sx === 0 && fx < 5) continue;
      const tx = cx + sx * (fx - 1.2), tz = cz + sz * (fz - 0.9);
      B.box(tx - 0.9, tx + 0.9, Y1, Y1 + 0.5, tz - 0.9, tz + 0.9, planter);
      B.box(tx - 0.14, tx + 0.14, Y1 + 0.5, Y1 + 2.6, tz - 0.14, tz + 0.14, trunk);
      B.box(tx - 1.3, tx + 1.3, Y1 + 2.4, Y1 + 3.8, tz - 1.3, tz + 1.3, leaf);
      B.box(tx - 0.8, tx + 0.8, Y1 + 3.8, Y1 + 4.8, tz - 0.8, tz + 0.8, leaf2);
      prop(tx - 0.9, tx + 0.9, tz - 0.9, tz + 0.9, 0.5); prop(tx - 0.2, tx + 0.2, tz - 0.2, tz + 0.2, 2.6);
    }
  }
  const bg = B.geometry(), wg = W.geometry();
  if (bg) {
    const m = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ vertexColors: true })); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false;
    root.add(m);
  }
  if (wg) {
    const wm = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false }));
    wm.matrixAutoUpdate = false; wm.renderOrder = 3; root.add(wm);
  }
  ctx.addLayer('sunkenPlazas', root, true);
  return { rects, patch };
}
