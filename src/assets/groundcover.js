// Grass tufts and flowers on lawns close to the camera. Nothing is stored per tuft: positions come from a hash of the 1 m cell,
// so the same lawn always looks the same. Where grass may grow:
//   - block interiors: the ground raster of src/districts/fill (lawn, flower bed, shrub cells)
//   - parks: a 1 m raster of the parkGrass mesh minus everything flat that lies on it (paths, paving, playgrounds)
import * as THREE from 'three';
import { hash2 } from '../core/rng.js';
import { T } from '../districts/fill/themes.js';
import { LEVEL } from '../districts/fill/recipes.js';
import { CS as cs } from '../districts/fill/world.js';

const R_FULL = 16, R_OUT = 42, MAX_Y = 26, STEP = 3;            // full density inside R_FULL, thinned to R_OUT, off above MAX_Y
const KINDS = ['grassTuft', 'flowerA', 'flowerB', 'flowerC'], MAX = [2600, 260, 260, 260];
const GRASS = 1, FLOWER = 2, SHRUB = 3;

/** 1 m raster of the park lawns: 0 = no grass, else grass; built once from the merged park meshes */
function rasterParks(ctx) {
  const root = ctx.layers.get('parks'); if (!root) return null;
  const HALF = ctx.plan.HALF, N = HALF * 2, g = new Uint8Array(N * N);
  const paint = (mesh, val, yMax) => {
    const p = mesh.geometry.attributes.position.array, ix = mesh.geometry.index?.array, n = ix ? ix.length : p.length / 3;
    for (let t = 0; t < n; t += 3) {
      const a = (ix ? ix[t] : t) * 3, b = (ix ? ix[t + 1] : t + 1) * 3, c = (ix ? ix[t + 2] : t + 2) * 3;
      if (p[a + 1] > yMax || p[b + 1] > yMax || p[c + 1] > yMax || p[a + 1] < -0.1) continue;
      const ax = p[a] + HALF, az = p[a + 2] + HALF, bx = p[b] + HALF, bz = p[b + 2] + HALF, cx = p[c] + HALF, cz = p[c + 2] + HALF;
      const A = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(A) < 1e-6) continue;
      // lawns: cell centre inside; things on the lawn: grown by ~0.4 m so tufts stay clear of the edge
      const e = val ? 0 : 0.4, s = 1 / A, tol = val ? 0 : -0.4 * Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz)) / Math.abs(A);
      for (let z = Math.max(0, Math.floor(Math.min(az, bz, cz) - e)); z <= Math.min(N - 1, Math.floor(Math.max(az, bz, cz) + e)); z++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - e)); x <= Math.min(N - 1, Math.floor(Math.max(ax, bx, cx) + e)); x++) {
        const px = x + 0.5 - ax, pz = z + 0.5 - az, u = (px * (cz - az) - (cx - ax) * pz) * s, v = ((bx - ax) * pz - px * (bz - az)) * s;
        if (u >= tol && v >= tol && u + v <= 1 - tol) g[z * N + x] = val;
      }
    }
  };
  const over = [];
  root.traverse(o => { if (!o.isMesh || o.isInstancedMesh) return; if (o.name === 'parkGrass') paint(o, 1, 1); else if (/^(parkGravel|parkPaving|parkProps|playground)/.test(o.name)) over.push(o); });
  for (const o of over) paint(o, 0, 0.6);
  return { g, N, HALF };
}

export function buildGroundCover(ctx, root, geos, mat) {
  const t0 = performance.now(), parks = rasterParks(ctx), { camera } = ctx;
  const BG = 120, blocks = new Map();
  for (const bd of ctx._fillBlocks || []) for (let i = Math.floor(bd.x0 / BG); i <= Math.floor((bd.x0 + bd.nx * cs) / BG); i++) for (let j = Math.floor(bd.z0 / BG); j <= Math.floor((bd.z0 + bd.nz * cs) / BG); j++) { const k = i * 4096 + j; (blocks.get(k) || blocks.set(k, []).get(k)).push(bd); }
  let gy = 0;
  /** what grows at (x,z)? sets gy */
  const at = (x, z) => {
    const L = blocks.get(Math.floor(x / BG) * 4096 + Math.floor(z / BG));
    if (L) for (const bd of L) {
      const i = Math.floor((x - bd.x0) / cs), j = Math.floor((z - bd.z0) / cs); if (i < 0 || j < 0 || i >= bd.nx || j >= bd.nz) continue;
      const c = j * bd.nx + i, t = bd.gt[c]; if (!t || bd.occ[c]) return 0;
      gy = LEVEL[bd.lv[c]] ?? 0.13; return t === T.LAWN_A || t === T.LAWN_B ? GRASS : t === T.FLOWER_A || t === T.FLOWER_B ? FLOWER : t === T.SHRUB ? SHRUB : 0;
    }
    if (!parks) return 0;
    const px = Math.floor(x + parks.HALF), pz = Math.floor(z + parks.HALF);
    if (px < 0 || pz < 0 || px >= parks.N || pz >= parks.N || !parks.g[pz * parks.N + px]) return 0;
    gy = 0.06; return GRASS;
  };
  const im = KINDS.map((k, i) => {
    const m = new THREE.InstancedMesh(geos[k], mat, MAX[i]); m.count = 0; m.name = 'cover_' + k; m.frustumCulled = false; m.matrixAutoUpdate = false; m.userData.noCollide = true; m.castShadow = false;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX[i] * 3).fill(1), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); root.add(m); return m;
  });
  const put = (k, x, y, z, ry, s, sh) => {
    const m = im[k]; if (m.count >= MAX[k]) return;
    const e = m.instanceMatrix.array, o = m.count * 16, c = Math.cos(ry) * s, n = Math.sin(ry) * s;
    e[o] = c; e[o + 1] = 0; e[o + 2] = -n; e[o + 3] = 0; e[o + 4] = 0; e[o + 5] = s; e[o + 6] = 0; e[o + 7] = 0; e[o + 8] = n; e[o + 9] = 0; e[o + 10] = c; e[o + 11] = 0; e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    const a = m.instanceColor.array, q = m.count * 3; a[q] = k ? 1 : sh * 0.95; a[q + 1] = k ? 1 : sh * 1.25; a[q + 2] = k ? 1 : sh * 0.8; m.count++;
  };
  let dark = false;                                             // the light pools are additive quads, unlit tufts would be black cut-outs in them
  ctx.onTimeChange((c) => { const d = c.nightFactor > 0.6; if (d !== dark) { dark = d; for (const m of im) m.visible = m.count > 0 && !d; } });
  let lx = 1e9, lz = 1e9, lastOn = false;
  function refill() {
    const cx = camera.position.x, cz = camera.position.z, on = camera.position.y < MAX_Y;
    lx = cx; lz = cz; lastOn = on;
    for (const m of im) m.count = 0;
    if (on) for (let j = Math.floor(cz - R_OUT); j <= cz + R_OUT; j++) for (let i = Math.floor(cx - R_OUT); i <= cx + R_OUT; i++) {
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz); if (d > R_OUT) continue;
      const h = hash2(i, j, 501), fade = d < R_FULL ? 1 : 1 - (d - R_FULL) / (R_OUT - R_FULL);
      if (h > 0.12 + 0.8 * fade) continue;
      const x = i + 0.1 + 0.8 * hash2(i, j, 502), z = j + 0.1 + 0.8 * hash2(i, j, 503), t = at(x, z); if (!t) continue;
      const v = hash2(i, j, 504), s = Math.min(1, 0.35 + fade * 1.6);
      if (t === FLOWER) { put(1 + Math.floor(v * 3) % 3, x, gy, z, v * 6.283, s * (0.8 + 0.4 * h), 1); continue; }
      if (t === GRASS && v > 0.985) put(1 + Math.floor(h * 97) % 3, x, gy, z, v * 60, s * 0.6, 1);
      put(0, x, gy - 0.02, z, v * 6.283, s * (t === SHRUB ? 1.4 : 0.75 + 0.5 * v), 1.7 + 0.6 * hash2(i, j, 505));
    }
    for (const m of im) { m.visible = m.count > 0 && !dark; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
  ctx.onUpdate(() => { const dx = camera.position.x - lx, dz = camera.position.z - lz; if (dx * dx + dz * dz > STEP * STEP || (camera.position.y < MAX_Y) !== lastOn) refill(); });
  refill();
  return { ms: +(performance.now() - t0).toFixed(0), refill, counts: () => im.map(m => m.count) };
}
