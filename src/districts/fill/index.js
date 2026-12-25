// Block-interior fill (issue #36): turns the grey block-pad paving that no building covers into lawns, gardens, plazas, yards and
// parking, with trees and props, picked per lot use / zone / district theme (plan.districts[].theme).
//   phase 1  buildFill(ctx)   - runs BEFORE the per-district refine modules: raster the free ground, place the solid props
//                               (one merged mesh per 960 m tile + lod) and register their colliders, so kit.placeable() sees them.
//   phase 2  fill.finalize()  - runs AFTER the refine modules: ground that those painted is carved out, then the flat ground
//                               cover is greedy-merged into 4 big tile meshes (y = pad + 0.03 .. lot-flat + 0.03).
// Budget: <= 16 solid tiles + 4 cover tiles (+ 0 extra for lamps: their glow is a vertex attribute), lod far 1300 for the solids.
import * as THREE from 'three';
import { mulberry32 } from '../../core/rng.js';
import { createFillWorld, CS, GAP } from './world.js';
import { Acc, makeFillMaterial, rgb } from './geo.js';
import { themeOf, coverColors } from './themes.js';
import { fillLot, LEVEL } from './recipes.js';
import { fillPublicLot } from './landmarks.js';
import { useAssets } from './props.js';
import { parkedVehicles } from '../../traffic/parkedVehicles.js';

const PAD_ZONES = new Set(['cbd', 'commercial', 'resHigh', 'resLow', 'industrial', 'civic']);
const _X = new Float64Array(3), _Y = new Float64Array(3), _Z = new Float64Array(3);
const SOLID_TILE = 960, COVER_TILE = 1920, MAX_TRIS = 1000000;

export async function buildFill(ctx) {
  const t0 = performance.now(), { plan } = ctx, HALF = plan.HALF;
  if (typeof location !== 'undefined' && /[?&]nofill\b/.test(location.search)) return null;
  useAssets(ctx.assets, parkedVehicles(ctx));
  const world = createFillWorld(ctx), nopublic = typeof location !== 'undefined' && /[?&]nopublic\b/.test(location.search);   // ?nopublic: before/after screenshots
  const nT = Math.ceil(HALF * 2 / SOLID_TILE), tiles = new Array(nT * nT).fill(null);
  const boxes = [];
  const S = {
    trees: 0, maxTrees: 24000, lamps: 0, maxLamps: 12000,
    acc(x, z) {
      const i = Math.min(nT - 1, Math.max(0, Math.floor((x + HALF) / SOLID_TILE))), j = Math.min(nT - 1, Math.max(0, Math.floor((z + HALF) / SOLID_TILE))), k = j * nT + i;
      return tiles[k] || (tiles[k] = new Acc(1 << 16));
    },
    pool(x, z, y) {          // additive warm light pool under a garden lamp (night only)
      const a = pools, n = 10; a._grow(n + 1, n * 3);
      const c0 = rgb(0xe6b060), c1 = [0, 0, 0], ct = a.v(x, y, z, 0, 1, 0, c0), r = 6;
      let first = -1, prev = -1;
      for (let k = 0; k < n; k++) { const t = k / n * Math.PI * 2, v = a.v(x + Math.cos(t) * r, y, z + Math.sin(t) * r, 0, 1, 0, c1); if (prev >= 0) a.tri(ct, v, prev); else first = v; prev = v; }
      a.tri(ct, first, prev);
    },
    col(minX, maxX, minZ, maxZ, y0, y1) { boxes.push({ minX, maxX, minZ, maxZ, y0, y1, role: 'prop' }); },
  };
  let tRaster = 0, tFill = 0;
  const pools = new Acc(4096);
  const blocks = [], stats = { blocks: 0, lots: 0, gaps: 0 };
  for (const b of plan.blocks) {
    if (!PAD_ZONES.has(b.zone)) continue;
    const tr0 = performance.now(); const bd = world.rasterBlock(b); tRaster += performance.now() - tr0; if (!bd) continue;
    bd.lv = new Uint8Array(bd.nx * bd.nz); bd.marks = [];
    const th = themeOf(plan.districts?.[b.districtId]), tf0 = performance.now();
    const rng = mulberry32(Math.imul(b.id + 1, 2654435761) ^ 0x1f33a5);
    for (const id of b.lots) {
      const lot = plan.lots[id];
      if (world.isPublicLot(lot)) { if (!nopublic && fillPublicLot(bd, lot, th, rng, S)) stats.public = (stats.public || 0) + 1; continue; }
      if (!world.generic.has(lot.use) || lot.landmarkId != null) continue;
      fillLot(bd, lot, th, rng, S, b.zone); stats.lots++;
    }
    if (bd.gap > 8) { fillLot(bd, { id: GAP, use: 'gap', minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ }, th, rng, S, b.zone); stats.gaps++; }
    tFill += performance.now() - tf0; bd.th = th; blocks.push(bd); stats.blocks++;
  }
  // ---- solid tiles (trees, props, lamps) ----
  const tg0 = performance.now();
  const group = new THREE.Group(); group.name = 'fill';
  const mat = makeFillMaterial(THREE);
  let tris = 0, calls = 0;
  tiles.forEach((a) => {
    if (!a || !a.n) return;
    const g = a.geometry(), m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; m.name = 'fillSolid';
    group.add(m); tris += a.tris; calls++;
  });
  const tGeo = performance.now() - tg0;
  if (pools.n) {
    const pm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(pools.geometry(), pm); mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true; mesh.frustumCulled = true; mesh.name = 'fillPools'; mesh.renderOrder = 2; mesh.visible = false;
    group.add(mesh); tris += pools.tris; calls++;
    ctx.onTimeChange?.((c) => { pm.color.setScalar(Math.min(1, c.nightFactor * 0.9)); mesh.visible = c.nightFactor > 0.05; });
  }
  ctx.addLayer('fill', group);
  const _bc = new THREE.Vector3(), _bs = new THREE.Vector3();   // lod bounds straight from the (identity-placed) geometry box: same numbers as setFromObject, without the vertex walk
  for (const m of group.children) if (m.name !== 'fillPools') {
    const bb = m.geometry.boundingBox;
    ctx.lod?.register(m, { far: 1300, center: bb.getCenter(_bc).clone(), radius: bb.getSize(_bs).length() / 2 });
  }
  ctx.onTimeChange?.((c) => { mat.userData.glow.value = c.nightFactor; });
  const tm0 = performance.now(); world.col.addSet('fill', boxes); const tAdd = performance.now() - tm0;
  const covMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const covGroup = new THREE.Group(); covGroup.name = 'fillCover';
  const report = { blocks: stats.blocks, lots: stats.lots, publicLots: stats.public || 0, gaps: stats.gaps, trees: S.trees, lamps: S.lamps, colliders: boxes.length, solidTris: tris, solidCalls: calls, addSetMs: +tAdd.toFixed(1), geoMs: +tGeo.toFixed(1), fillMs: +tFill.toFixed(1), rasterMs: +tRaster.toFixed(1), phase1Ms: +(performance.now() - t0).toFixed(1) };

  function* finalizeSteps() {
    let t1 = performance.now(), busy = 0;
    // ground that refine modules (MC plazas, MW paving ...) painted at pad level: no cover there
    const rects = [], RG = 40, rg = new Map();
    const addRect = (r) => { for (let i = Math.floor(r.minX / RG); i <= Math.floor(r.maxX / RG); i++) for (let j = Math.floor(r.minZ / RG); j <= Math.floor(r.maxZ / RG); j++) { const k = i + ',' + j; (rg.get(k) || rg.set(k, []).get(k)).push(r); } rects.push(r); };
    const _v = new THREE.Vector3(), _m = new THREE.Matrix4();
    for (const q of parkedVehicles(ctx).items) if (q.y < 0.5) addRect({ minX: q.x - q.ex, maxX: q.x + q.ex, minZ: q.z - q.ez, maxZ: q.z + q.ez });
    const scan = (root) => root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      o.updateWorldMatrix(true, false);
      const g = o.geometry;
      if (o.isInstancedMesh) {
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        for (let n = 0; n < o.count; n++) {
          o.getMatrixAt(n, _m); _m.premultiply(o.matrixWorld);
          let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9;
          for (let c = 0; c < 8; c++) { _v.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(_m); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); z0 = Math.min(z0, _v.z); z1 = Math.max(z1, _v.z); y0 = Math.min(y0, _v.y); }
          if (y0 < 0.5) addRect({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
        }
        return;
      }
      const pos = g.attributes.position, idx = g.index, e = o.matrixWorld.elements, n = idx ? idx.count : pos.count;
      const id = e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0;
      const affine = e[3] === 0 && e[7] === 0 && e[11] === 0 && e[15] === 1;
      const raw = !pos.isInterleavedBufferAttribute && pos.itemSize === 3 && pos.array instanceof Float32Array && (id || affine), pa = pos.array, ia = idx ? idx.array : null;
      const X = _X, Y = _Y, Z = _Z;
      for (let t = 0; t < n; t += 3) {
        for (let k = 0; k < 3; k++) {
          const v = ia ? ia[t + k] : t + k;
          if (raw) {
            const x = pa[v * 3], y = pa[v * 3 + 1], z = pa[v * 3 + 2];
            if (id) { X[k] = x; Y[k] = y; Z[k] = z; }
            else { X[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; Y[k] = e[1] * x + e[5] * y + e[9] * z + e[13]; Z[k] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
          } else if (id) { X[k] = pos.getX(v); Y[k] = pos.getY(v); Z[k] = pos.getZ(v); }
          else { _v.set(pos.getX(v), pos.getY(v), pos.getZ(v)).applyMatrix4(o.matrixWorld); X[k] = _v.x; Y[k] = _v.y; Z[k] = _v.z; }
        }
        if (Math.max(Y[0], Y[1], Y[2]) > 0.45 || Math.min(Y[0], Y[1], Y[2]) < 0.07) continue;
        addRect({ minX: Math.min(X[0], X[1], X[2]), maxX: Math.max(X[0], X[1], X[2]), minZ: Math.min(Z[0], Z[1], Z[2]), maxZ: Math.max(Z[0], Z[1], Z[2]) });
      }
    });
    for (const [name, obj] of ctx.layers || []) if (name.startsWith('district:')) scan(obj);
    const tScan = performance.now() - t1; let carved = 0;
    busy += performance.now() - t1; yield; t1 = performance.now();
    const cov = [null, null, null, null], nC = 2;
    const cacc = (x, z) => { const i = x < 0 ? 0 : 1, j = z < 0 ? 0 : 1, k = j * nC + i; return cov[k] || (cov[k] = new Acc(1 << 17)); };
    const cc = coverColors, themeColors = new Map();
    let covTris = 0;
    let bi = 0;
    for (const bd of blocks) {
      if ((bi++ & 15) === 15) { busy += performance.now() - t1; yield; t1 = performance.now(); }
      const { nx, nz, x0, z0, gt, occ, lv, b } = bd;
      const rr = new Set();
      for (let i = Math.floor(b.minX / RG); i <= Math.floor(b.maxX / RG); i++) for (let j = Math.floor(b.minZ / RG); j <= Math.floor(b.maxZ / RG); j++) for (const r of rg.get(i + ',' + j) || []) rr.add(r);
      for (const r of rr) {
        const i0 = Math.max(0, Math.floor((r.minX - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((r.maxX - x0) / CS) - 1), j0 = Math.max(0, Math.floor((r.minZ - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((r.maxZ - z0) / CS) - 1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * nx + i; if (gt[c]) { gt[c] = 0; carved++; } }
      }
      let col = themeColors.get(bd.th); if (!col) themeColors.set(bd.th, col = cc(bd.th).map((h) => (h === undefined ? null : h)));
      const done = new Uint8Array(nx * nz), a = cacc(b.cx, b.cz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const c = j * nx + i, t = gt[c];
        if (!t || occ[c] || done[c]) continue;
        const l = lv[c], same = (q) => gt[q] === t && lv[q] === l && !occ[q] && !done[q];
        let w = 1; while (i + w < nx && same(c + w)) w++;
        let h = 1; for (; j + h < nz; h++) { let ok = true; for (let k = 0; k < w; k++) if (!same(c + h * nx + k)) { ok = false; break; } if (!ok) break; }
        for (let jj = 0; jj < h; jj++) for (let ii = 0; ii < w; ii++) done[c + jj * nx + ii] = 1;
        a.flat(x0 + i * CS, z0 + j * CS, x0 + (i + w) * CS, z0 + (j + h) * CS, LEVEL[l], col[t]);
      }
      for (const m of bd.marks) {   // painted lines (parking bays, courts): only where cover survived
        const ci = Math.floor(((m[0] + m[2]) / 2 - x0) / CS), cj = Math.floor(((m[1] + m[3]) / 2 - z0) / CS);
        if (ci < 0 || cj < 0 || ci >= nx || cj >= nz || !gt[cj * nx + ci]) continue;
        a.flat(m[0], m[1], m[2], m[3], m[4], m[5]);
      }
    }
    cov.forEach((a, k) => {
      if (!a || !a.n) return;
      const m = new THREE.Mesh(a.geometry(), covMat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; m.name = 'fillCover';
      covGroup.add(m); covTris += a.tris;
    });
    ctx.addLayer('fillCover', covGroup);
    Object.assign(report, { carvedCells: carved, coverTris: covTris, coverCalls: covGroup.children.length, scanMs: +tScan.toFixed(1), rects: rects.length, phase2Ms: +(busy + performance.now() - t1).toFixed(1) });
    return report;
  }
  function finalize() { const it = finalizeSteps(); let r; while (!(r = it.next()).done); return r.value; }
  /** same work, paced: ~6 ms slices between timers so the first frames are not blocked (resolves with the report) */
  function finalizeLater() {
    return new Promise((resolve) => {
      const it = finalizeSteps();
      const tick = () => { const t = performance.now(); let r; do r = it.next(); while (!r.done && performance.now() - t < 6); if (r.done) resolve(r.value); else setTimeout(tick, 0); };
      const start = () => (window.__ready ? setTimeout(tick, 50) : requestAnimationFrame(start));
      start();
    });
  }
  ctx.fillReport = report;
  ctx._fillBlocks = blocks; ctx._fillBoxes = boxes;   // debug handles (probe scripts)
  return { finalize, finalizeLater, report };
}
