// Parks, riverside lawns, lake park (promenade, pier, swan boats, lanterns), trees, benches, playgrounds.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { distToRiver } from '../plan/cityPlan.js';
import { mulberry32, hash2 } from '../core/rng.js';
import { getRoadGreen, GREENWAY_D } from './roadGreen.js';
import { Acc, grassTex, pavingTex, gravelTex } from './common.js';
import { makeGlowMaterial } from '../buildings/landmarks/fx.js';

const GRASS_Y = 0.06, PATH_Y = 0.09, PLAZA_Y = 0.12;
const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);

// ---- primitive helpers (vertex coloured, merged later) ----
function prim(geo, color, m) {
  if (m) geo.applyMatrix4(m);
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const mat4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) =>
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).clone();
const box = (w, h, d, color, x, y, z, ry = 0, rx = 0, rz = 0) => prim(new THREE.BoxGeometry(w, h, d), color, mat4(x, y, z, ry, 1, 1, 1, rx, rz));
const cyl = (rt, rb, h, seg, color, x, y, z, open = false) => prim(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), color, mat4(x, y, z));

function leafy(geo, base, light, dark) {
  // per-vertex colour: darker at the bottom, lighter on top, slight noise
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const y = g.attributes.position.getY(i), t = (y - min.y) / (max.y - min.y || 1);
    c.copy(dark).lerp(light, t).lerp(base, 0.35);
    const k = 0.92 + 0.16 * hash2(Math.floor(g.attributes.position.getX(i) * 7), Math.floor(g.attributes.position.getZ(i) * 7) + i % 3, 5);
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function buildParks(ctx) {
  const { plan, scene } = ctx;
  const { LEVELS, HALF } = plan;
  const LAKE = plan.lake;
  const root = new THREE.Group();
  const grass = new Acc(), gravel = new Acc(), paving = new Acc(), solidAcc = new Acc();
  const solids = [];            // merged vertex-coloured geometry
  const benches = [], lanterns = [], trees = { dec: [], sakura: [], pine: [] };
  const rng = mulberry32(777);
  const rg = getRoadGreen(ctx);                 // roadsV2 only (null with the flag off => legacy behaviour untouched)
  const GY = rg ? 0.03 : GRASS_Y;               // park lawns sit 0.03 m under the road (0.06) so they can never z-fight with it
  const extraLamps = [], keepOut = [];
  const inKeepOut = (x, z) => keepOut.some(k => { const dx = x - k.x, dz = z - k.z; return Math.abs(dx * k.tx + dz * k.tz) < k.ha + 2 && Math.abs(dx * k.nx + dz * k.nz) < k.hd + 2; });
  const lakeN = (x, z) => Math.hypot((x - LAKE.cx) / LAKE.rx, (z - LAKE.cz) / LAKE.rz);
  // 480 m tiles: instancing, LOD and per-tile merges for playgrounds
  const TREE_TILE = 480, PROP_TILE = 960;
  const tileOf = (x, z, ts = TREE_TILE) => {
    const n = Math.ceil(2 * HALF / ts);
    const i = Math.min(n - 1, Math.max(0, Math.floor((x + HALF) / ts)));
    const j = Math.min(n - 1, Math.max(0, Math.floor((z + HALF) / ts)));
    return i + j * n;
  };
  const pgTiles = new Map();
  const pgBucket = (x, z) => { const k = tileOf(x, z, PROP_TILE); if (!pgTiles.has(k)) pgTiles.set(k, []); return pgTiles.get(k); };
  const pathSegs = []; // [ax, az, bx, bz, width, okFn] for path lamps

  // ----- road hit test (for river bank benches) -----
  const roadHit = (x, z, m = 3) => {
    if (rg) return rg.nearRoad(x, z, m);
    for (const r of plan.roads) {
      const hw = r.width / 2 + m;
      if (r.axis === 'x') { if (Math.abs(z - r.a.z) < hw && x > Math.min(r.a.x, r.b.x) - hw && x < Math.max(r.a.x, r.b.x) + hw) return true; }
      else if (Math.abs(x - r.a.x) < hw && z > Math.min(r.a.z, r.b.z) - hw && z < Math.max(r.a.z, r.b.z) + hw) return true;
    }
    return false;
  };

  // ----- geometry helpers -----
  const rectQuad = (acc, x0, z0, x1, z1, y, col, uvs = 1 / 6) => {
    const a = acc.v(x0, y, z0, x0 * uvs, z0 * uvs, col), b = acc.v(x0, y, z1, x0 * uvs, z1 * uvs, col),
      c = acc.v(x1, y, z1, x1 * uvs, z1 * uvs, col), d = acc.v(x1, y, z0, x1 * uvs, z0 * uvs, col);
    acc.quad(a, b, c, d);
  };
  /** oriented strip from (ax,az) to (bx,bz); split into short pieces filtered by ok(x,z). */
  const pathStrip = (acc, ax, az, bx, bz, w, y, col, ok = null, uvs = 1 / 5) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 4));
    const dx = (bx - ax) / L, dz = (bz - az) / L, nx = -dz * w / 2, nz = dx * w / 2;
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      if (ok && !(ok(x0 + nx, z0 + nz) && ok(x0 - nx, z0 - nz) && ok(x1 + nx, z1 + nz) && ok(x1 - nx, z1 - nz))) continue;
      const a = acc.v(x0 + nx, y, z0 + nz, (x0 + nx) * uvs, (z0 + nz) * uvs, col), b = acc.v(x0 - nx, y, z0 - nz, (x0 - nx) * uvs, (z0 - nz) * uvs, col),
        c = acc.v(x1 - nx, y, z1 - nz, (x1 - nx) * uvs, (z1 - nz) * uvs, col), d = acc.v(x1 + nx, y, z1 + nz, (x1 + nx) * uvs, (z1 + nz) * uvs, col);
      acc.quadN(a, b, c, d);
    }
  };
  const disc = (acc, cx, cz, r, y, col, seg = 28, uvs = 1 / 5) => {
    const c0 = acc.v(cx, y, cz, cx * uvs, cz * uvs, col); let prev = -1, first = -1;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg * Math.PI * 2, x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r;
      const v = acc.v(x, y, z, x * uvs, z * uvs, col);
      if (k > 0) acc.tri(c0, v, prev); // ccw from above
      prev = v;
    }
  };
  /** elliptical annulus lnA..lnB around lake at height y (flat). */
  const lakeRing = (acc, lnA, lnB, y, col, seg = 160, uvs = 1 / 5) => {
    let p0 = -1, p1 = -1;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
      const xa = LAKE.cx + cs * LAKE.rx * lnA, za = LAKE.cz + sn * LAKE.rz * lnA, xb = LAKE.cx + cs * LAKE.rx * lnB, zb = LAKE.cz + sn * LAKE.rz * lnB;
      const a = acc.v(xa, y, za, xa * uvs, za * uvs, col), b = acc.v(xb, y, zb, xb * uvs, zb * uvs, col);
      if (k > 0) { acc.tri(p0, a, b); acc.tri(p0, b, p1); }
      p0 = a; p1 = b;
    }
  };
  const treeAt = (type, x, z, s = 1) => {
    if (rg && (rg.nearRoad(x, z, 4.5) || inKeepOut(x, z))) return;   // never on / under any carriageway, median, sidewalk, deck or ramp
    trees[type].push([x, 0.05, z, rng() * 6.28, s * (0.8 + rng() * 0.7)]);
  };
  // roadsV2: a prop of height h standing on the ground must not touch any carriageway (any layer, incl. ramp / viaduct decks lower than h)
  // within 0.5 m of its footprint [x0..x1]x[z0..z1]. Flag off: never called.
  const onRoadBox = (x0, z0, x1, z1, h) => {
    const n = Math.max(2, Math.ceil(Math.max(x1 - x0, z1 - z0) / 1.5));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const x = x0 - 0.5 + (x1 - x0 + 1) * i / n, z = z0 - 0.5 + (z1 - z0 + 1) * j / n;
      for (const o of ctx.roadQuery.surfacesAt(x, z)) if (o.type === 'carriageway' && o.y < h) return true;
    }
    return false;
  };
  const benchAt = (x, z, fx, fz, y = PATH_Y) => { if (rg && (rg.nearRoad(x, z, 1.5) || (inKeepOut(x, z) && y < 0.2 && !extraBench))) return; benches.push([x, y, z, Math.atan2(fx, fz)]); };
  let extraBench = false;

  // ----- playground -----
  function playground(x0, z0, x1, z1) {
    const pgCur = pgBucket(x0, z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const y = GRASS_Y;
    // rubber surface
    rectQuad(gravel, x0, z0, x1, z1, PATH_Y, C(0xb9694a), 1 / 5);
    // sandbox
    const sx = x0 + 5, sz = z0 + 5;
    const sandOn = rg && onRoadBox(sx - 3, sz - 3, sx + 3, sz + 3, 1.0), slideOn = rg && onRoadBox(x1 - 7, z0 + 5, x1 - 5, z0 + 10.6, 3.0), swingOn = rg && onRoadBox(cx - 2.8, z1 - 5.9, cx + 2.8, z1 - 4.1, 2.8);
    if (!sandOn) pgCur.push(box(6, 0.3, 0.2, C(0x8a6a44), sx, 0.25, sz - 3), box(6, 0.3, 0.2, C(0x8a6a44), sx, 0.25, sz + 3),
      box(0.2, 0.3, 6, C(0x8a6a44), sx - 3, 0.25, sz), box(0.2, 0.3, 6, C(0x8a6a44), sx + 3, 0.25, sz),
      box(5.8, 0.1, 5.8, C(0xe3cf9a), sx, 0.2, sz));
    // slide
    const bx = x1 - 6, bz = z0 + 6;
    if (!slideOn) pgCur.push(box(1.6, 0.12, 1.6, C(0xe0b030), bx, 1.7, bz), ...[[-.75, -.75], [.75, -.75], [-.75, .75], [.75, .75]].map(([a, b]) => box(0.1, 1.7, 0.1, C(0x3a6ec8), bx + a, 0.9, bz + b)),
      box(1.0, 0.08, 3.4, C(0xdadde0), bx, 0.95, bz + 2.9, 0, 0.5), box(0.1, 0.35, 3.4, C(0xc83a3a), bx - 0.55, 1.1, bz + 2.9, 0, 0.5), box(0.1, 0.35, 3.4, C(0xc83a3a), bx + 0.55, 1.1, bz + 2.9, 0, 0.5),
      box(0.9, 0.08, 0.1, C(0x3a6ec8), bx, 0.5, bz - 0.9), box(0.9, 0.08, 0.1, C(0x3a6ec8), bx, 1.1, bz - 0.9));
    // swings
    const wx = cx, wz = z1 - 5;
    if (!swingOn) pgCur.push(box(0.14, 2.6, 0.14, C(0xc83a3a), wx - 2.6, 1.3, wz - 0.9, 0, 0, 0.22), box(0.14, 2.6, 0.14, C(0xc83a3a), wx - 2.6, 1.3, wz + 0.9, 0, 0, 0.22),
      box(0.14, 2.6, 0.14, C(0xc83a3a), wx + 2.6, 1.3, wz - 0.9, 0, 0, -0.22), box(0.14, 2.6, 0.14, C(0xc83a3a), wx + 2.6, 1.3, wz + 0.9, 0, 0, -0.22),
      box(5.4, 0.14, 0.14, C(0xc83a3a), wx, 2.55, wz));
    if (!swingOn) for (const dx of [-1, 1]) pgCur.push(box(0.8, 0.07, 0.3, C(0x2a2a2a), wx + dx, 0.65, wz), box(0.03, 1.95, 0.03, C(0x777777), wx + dx - 0.35, 1.6, wz), box(0.03, 1.95, 0.03, C(0x777777), wx + dx + 0.35, 1.6, wz));
    // spring rider-ish bench
    benchAt(cx + 3, z0 + 2, 0, 1); benchAt(cx - 5, z0 + 2, 0, 1);
    return [x0 - 2, z0 - 2, x1 + 2, z1 + 2];
  }

  // =====================================================================
  //  Block parks (zone park / riverside)
  // =====================================================================
  const grassCols = [C(0x7aa84b), C(0x73a04a), C(0x82ad52)];
  const noise = (x, z) => 0.5 + 0.25 * Math.sin(x * 0.043 + 1.3) * Math.cos(z * 0.051) + 0.25 * Math.sin((x + z) * 0.029 + 2.0);
  for (const b of plan.blocks) {
    if (b.zone !== 'park' && b.zone !== 'riverside') continue;
    const riverside = b.zone === 'riverside';
    const gc = grassCols[(b.i + b.j) % 3];
    const nearRiver = distToRiver(b.cx, b.cz) < 100 + b.w;
    const inB = b.poly ? (x, z) => pointInPoly(b.poly, x, z) : null;
    const okBase = riverside ? (x, z) => distToRiver(x, z) >= 58 : null;
    const okPath = rg ? (x, z) => (!okBase || okBase(x, z)) && (!inB || inB(x, z)) && !rg.lowRoad(x, z) : okBase;
    // --- grass ---
    if (rg) {
      // roadsV2: lawn clipped to the block polygon, cut out wherever a road surface is (3 m cells, 1 m at the edges)
      const okc = (x, z) => (!inB || inB(x, z)) && !rg.lowRoad(x, z) && (!nearRiver || distToRiver(x, z) >= GREENWAY_D);
      const cell = 3;
      const emitG = (x0, z0, x1, z1) => rectQuad(grass, x0, z0, x1, z1, GY, gc, 1 / 14);
      for (let x = b.minX; x < b.maxX - 1e-6; x += cell) for (let z = b.minZ; z < b.maxZ - 1e-6; z += cell) {
        const x1 = Math.min(x + cell, b.maxX), z1 = Math.min(z + cell, b.maxZ);
        const c0 = okc(x + 0.01, z + 0.01), c1 = okc(x1 - 0.01, z + 0.01), c2 = okc(x + 0.01, z1 - 0.01), c3 = okc(x1 - 0.01, z1 - 0.01), cc = okc((x + x1) / 2, (z + z1) / 2);
        if (c0 && c1 && c2 && c3 && cc) { emitG(x, z, x1, z1); continue; }
        if (!c0 && !c1 && !c2 && !c3 && !cc) continue;
        for (let fx = x; fx < x1 - 1e-6; fx += 1) for (let fz = z; fz < z1 - 1e-6; fz += 1) if (okc(fx + 0.5, fz + 0.5)) emitG(fx, fz, Math.min(fx + 1, x1), Math.min(fz + 1, z1));
      }
    } else if (!nearRiver) rectQuad(grass, b.minX, b.minZ, b.maxX, b.maxZ, GRASS_Y, gc, 1 / 14);
    else {
      const N = Math.ceil(b.w / 3), M = Math.ceil(b.d / 3), dx = b.w / N, dz = b.d / M;
      const dist = new Float32Array((N + 1) * (M + 1));
      for (let m = 0; m <= M; m++) for (let n = 0; n <= N; n++) dist[m * (N + 1) + n] = distToRiver(b.minX + n * dx, b.minZ + m * dz);
      const ids = new Int32Array((N + 1) * (M + 1)).fill(-1);
      const vid = (n, m) => {
        const k = m * (N + 1) + n; if (ids[k] >= 0) return ids[k];
        const x = b.minX + n * dx, z = b.minZ + m * dz, t = Math.min(1, Math.max(0, (dist[k] - 54) / 2.5));
        return (ids[k] = grass.v(x, 0.03 + 0.03 * t, z, x / 14, z / 14, gc));
      };
      for (let m = 0; m < M; m++) for (let n = 0; n < N; n++) {
        if (dist[m * (N + 1) + n] < 54 || dist[m * (N + 1) + n + 1] < 54 || dist[(m + 1) * (N + 1) + n] < 54 || dist[(m + 1) * (N + 1) + n + 1] < 54) continue;
        grass.quad(vid(n, m), vid(n, m + 1), vid(n + 1, m + 1), vid(n + 1, m));
      }
    }
    // --- paths ---
    const gravC = C(0xd8cdb0), inset = 5, w = 3;
    const x0 = b.minX + inset, x1 = b.maxX - inset, z0 = b.minZ + inset, z1 = b.maxZ - inset;
    const pathsL = [];
    const addPath = (ax, az, bx, bz, ww = w) => { pathStrip(gravel, ax, az, bx, bz, ww, PATH_Y, gravC, okPath); pathsL.push([ax, az, bx, bz, ww]); pathSegs.push([ax, az, bx, bz, ww, okPath]); };
    if (riverside) { // cross paths only
      addPath(b.minX, b.cz, b.maxX, b.cz, 3.5); addPath(b.cx, b.minZ, b.cx, b.maxZ, 3.5);
    } else {
      addPath(x0, z0, x1, z0); addPath(x1, z0, x1, z1); addPath(x1, z1, x0, z1); addPath(x0, z1, x0, z0);
      addPath(b.minX, b.cz, b.maxX, b.cz, 3.5); addPath(b.cx, b.minZ, b.cx, b.maxZ, 3.5);
    }
    const plazaOk = (!riverside || distToRiver(b.cx, b.cz) >= 66) && (!rg || (okPath(b.cx, b.cz) && [[9, 0], [-9, 0], [0, 9], [0, -9]].every(([dx, dz]) => okPath(b.cx + dx, b.cz + dz))));
    if (plazaOk) {
      disc(paving, b.cx, b.cz, 7, PLAZA_Y, C(0xd2cbbd), 32);
      for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + 0.78; benchAt(b.cx + Math.cos(t) * 8.4, b.cz + Math.sin(t) * 8.4, -Math.cos(t), -Math.sin(t), GY); }
      // central feature: tiny pavilion / clock post
      solids.push(cyl(0.6, 0.8, 0.5, 8, C(0xaaa89c), b.cx, PLAZA_Y + 0.25, b.cz), cyl(0.18, 0.18, 4, 6, C(0x55585c), b.cx, PLAZA_Y + 2.3, b.cz));
    }
    // --- playground ---
    let pg = null;
    const wantPg = !riverside || hash2(b.i, b.j, 41) < 0.2;
    if (wantPg) {
      const qs = [[b.minX + 12, b.minZ + 12], [b.maxX - 36, b.minZ + 12], [b.minX + 12, b.maxZ - 32], [b.maxX - 36, b.maxZ - 32]];
      let best = null, bd = -1;
      for (const q of qs) { const d = riverside ? distToRiver(q[0] + 12, q[1] + 10) : 1; if (d > bd && (!riverside || d >= 75)) { bd = d; best = q; } }
      if (best && rg && ![[0, 0], [24, 0], [0, 20], [24, 20], [12, 10]].every(([dx, dz]) => okPath(best[0] + dx, best[1] + dz))) best = null;
      if (best) pg = playground(best[0], best[1], best[0] + 24, best[1] + 20);
    }
    // --- benches along perimeter path ---
    if (!riverside) for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8, px = b.minX + inset + t * (b.w - 2 * inset);
      benchAt(px, z0 + 2.4, 0, -1); benchAt(px, z1 - 2.4, 0, 1);
    }
    // --- trees ---
    const sp = riverside ? 12 : 10;
    const inPath = (x, z) => pathsL.some(([ax, az, bx, bz, ww]) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      return Math.hypot(x - ax - dx * t, z - az - dz * t) < ww / 2 + 2.2;
    });
    const treeOk = (x, z) => {
      if (plazaOk && Math.hypot(x - b.cx, z - b.cz) < 10) return false;
      if (pg && x > pg[0] && x < pg[2] && z > pg[1] && z < pg[3]) return false;
      if (riverside && distToRiver(x, z) < 60) return false;
      return !inPath(x, z);
    };
    const pickType = (x, z) => {
      const r = rng();
      if (riverside) { const d = distToRiver(x, z); if (d < 90 && r < 0.5) return 'sakura'; return r < 0.35 ? 'sakura' : r < 0.8 ? 'dec' : 'pine'; }
      return r < 0.2 ? 'sakura' : r < 0.7 ? 'dec' : 'pine';
    };
    for (let gx = b.minX + 4; gx < b.maxX - 3; gx += sp) for (let gz = b.minZ + 4; gz < b.maxZ - 3; gz += sp) {
      const x = gx + (rng() - 0.5) * sp * 0.8, z = gz + (rng() - 0.5) * sp * 0.8;
      const edge = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z) < 9;
      if (rng() > (edge ? 0.85 : noise(x, z) * 0.85 + 0.1)) continue;
      if (x < b.minX + 2 || x > b.maxX - 2 || z < b.minZ + 2 || z > b.maxZ - 2) continue;
      if (!treeOk(x, z)) continue;
      treeAt(pickType(x, z), x, z);
    }
  }

  // =====================================================================
  //  roadsV2: grass + trees on interchange blocks and inside ramp loops; waterfront viewing platforms
  // =====================================================================
  if (rg) {
    const gcI = [C(0x7aa84b), C(0x73a04a), C(0x82ad52)];
    for (const r of rg.greenRects) rectQuad(grass, r.x0, r.z0, r.x1, r.z1, GY, gcI[(Math.floor(r.x0 / 40) + Math.floor(r.z0 / 40) + 99) % 3], 1 / 14);
    const rngG = mulberry32(5151), SP = 11;
    const seen = new Set();
    for (const [x0, z0, x1, z1] of rg.greenBoxes) {
      for (let gx = Math.floor(x0 / SP) * SP; gx < x1; gx += SP) for (let gz = Math.floor(z0 / SP) * SP; gz < z1; gz += SP) {
        const key = gx * 100003 + gz; if (seen.has(key)) continue; seen.add(key);
        const x = gx + (rngG() - 0.5) * SP * 0.8, z = gz + (rngG() - 0.5) * SP * 0.8, r = rngG(), r2 = rngG();
        if (r > 0.42 + 0.28 * noise(x, z)) continue;
        if (!rg.isGreen(x, z) || distToRiver(x, z) < 62) continue;
        treeAt(r2 < 0.2 ? 'sakura' : r2 < 0.75 ? 'dec' : 'pine', x, z, 0.85);
      }
    }
    // viewing platforms
    const stone = C(0xcfc9ba), kerbC = C(0xa9a69a), woodC = C(0x7a5a3c);
    for (const sp of rg.spots) {
      const P = (a, d, y) => [sp.x + sp.tx * a + sp.nx * d, y, sp.z + sp.tz * a + sp.nz * d];
      const q = [P(-sp.ha, -sp.hd, PATH_Y), P(-sp.ha, sp.hd, PATH_Y), P(sp.ha, sp.hd, PATH_Y), P(sp.ha, -sp.hd, PATH_Y)].map(p => paving.v(p[0], p[1], p[2], p[0] / 5, p[2] / 5, stone));
      paving.quadN(q[0], q[1], q[2], q[3]);
      // water-side parapet (box strip) and two benches facing the river, two lamps
      const pc = P(0, -sp.hd + 0.25, 0);
      solids.push(box(0.5, 0.9, sp.ha * 2, kerbC, pc[0], 0.5, pc[2], Math.atan2(sp.tx, sp.tz)));
      solids.push(box(0.7, 0.1, sp.ha * 2, C(0xe0ddd2), pc[0], 1.0, pc[2], Math.atan2(sp.tx, sp.tz)));
      extraBench = true;
      for (const a of [-4, 4]) { const b = P(a, -sp.hd + 1.8, 0); benchAt(b[0], b[2], -sp.nx, -sp.nz, PATH_Y); }
      extraBench = false;
      for (const a of [-sp.ha + 1, sp.ha - 1]) { const l = P(a, -sp.hd + 1.2, PATH_Y); extraLamps.push([l[0], PATH_Y, l[2], 0]); }
      void woodC;
      keepOut.push({ x: sp.x, z: sp.z, tx: sp.tx, tz: sp.tz, nx: sp.nx, nz: sp.nz, ha: sp.ha, hd: sp.hd });
    }
  }

  // =====================================================================
  //  Lake park
  // =====================================================================
  {
    const R = LAKE.park, INS = 16;
    const x0 = R.minX + INS, x1 = R.maxX - INS, z0 = R.minZ + INS, z1 = R.maxZ - INS;
    const gc = C(0x78a84a), cell = 4;
    const N = Math.ceil((x1 - x0) / cell), M = Math.ceil((z1 - z0) / cell), dx = (x1 - x0) / N, dz = (z1 - z0) / M;
    const ln = new Float32Array((N + 1) * (M + 1));
    for (let m = 0; m <= M; m++) for (let n = 0; n <= N; n++) ln[m * (N + 1) + n] = lakeN(x0 + n * dx, z0 + m * dz);
    const ids = new Int32Array((N + 1) * (M + 1)).fill(-1);
    const vid = (n, m) => { const k = m * (N + 1) + n; if (ids[k] >= 0) return ids[k]; const x = x0 + n * dx, z = z0 + m * dz; return (ids[k] = grass.v(x, GRASS_Y, z, x / 14, z / 14, gc)); };
    const LN_G = 1.10;
    for (let m = 0; m < M; m++) for (let n = 0; n < N; n++) {
      if (Math.min(ln[m * (N + 1) + n], ln[m * (N + 1) + n + 1], ln[(m + 1) * (N + 1) + n], ln[(m + 1) * (N + 1) + n + 1]) < LN_G) continue;
      grass.quad(vid(n, m), vid(n, m + 1), vid(n + 1, m + 1), vid(n + 1, m));
    }
    // promenade ring + low stone kerb
    const stone = C(0xd4cfc2);
    lakeRing(paving, 1.012, 1.15, PATH_Y, stone, 192);
    {
      const SEG = 192, wallC = C(0x9b988c), topC = C(0xb3b0a4);
      const pierAng = Math.PI / 2; // pier at +z (south) side
      let pa = null;
      for (let k = 0; k <= SEG; k++) {
        const t = k / SEG * Math.PI * 2;
        const skip = Math.abs(Math.atan2(Math.sin(t - pierAng), Math.cos(t - pierAng))) < 0.045;
        const cs = Math.cos(t), sn = Math.sin(t);
        const P = (n, y) => [LAKE.cx + cs * LAKE.rx * n, y, LAKE.cz + sn * LAKE.rz * n];
        const rowTop = [P(1.0, 0.42), P(1.018, 0.42)];
        const rowWall = [P(1.018, 0.42), P(1.018, PATH_Y)];
        const cur = { t: [], w: [] };
        rowTop.forEach(p => cur.t.push(solidAcc.v(p[0], p[1], p[2], p[0] / 3, p[2] / 3, topC)));
        rowWall.forEach(p => cur.w.push(solidAcc.v(p[0], p[1], p[2], p[0] / 3, p[2] / 3, wallC)));
        const rowIn = [P(1.0, 0.42), P(1.0, -0.6)];
        cur.i = rowIn.map(p => solidAcc.v(p[0], p[1], p[2], p[0] / 3, p[2] / 3, wallC));
        if (pa && !skip && !pa.skip) {
          { // collision data only: the lake kerb (0.42 m wall) is a solid barrier for walkers and vehicles
            const q = [P(1.0, 0), P(1.018, 0), pa.p[0], pa.p[1]];
            (ctx.colliders ??= []).push({ minX: Math.min(...q.map(a => a[0])) - 0.05, maxX: Math.max(...q.map(a => a[0])) + 0.05,
              minZ: Math.min(...q.map(a => a[2])) - 0.05, maxZ: Math.max(...q.map(a => a[2])) + 0.05, y0: -0.6, y1: 1.0, role: 'lakeKerb' });
          }
          solidAcc.quadN(pa.t[0], pa.t[1], cur.t[1], cur.t[0], [0, 1, 0]);
          solidAcc.quadN(pa.w[0], pa.w[1], cur.w[1], cur.w[0], [cs, 0, sn]);
          solidAcc.quadN(pa.i[0], pa.i[1], cur.i[1], cur.i[0], [-cs, 0, -sn]);
        }
        pa = { ...cur, skip, p: [P(1.0, 0), P(1.018, 0)] };
      }
    }
    // axis paths (paved) from the ring to the superblock edges, plus outer loop
    const pv = C(0xdad5c8), pw = 5;
    const okOut = (x, z) => lakeN(x, z) >= 1.14;
    const pathsL = [];
    const P = (ax, az, bx, bz, w = pw) => { pathStrip(paving, ax, az, bx, bz, w, PATH_Y, pv, okOut); pathsL.push([ax, az, bx, bz, w]); pathSegs.push([ax, az, bx, bz, w, okOut]); };
    P(x0, LAKE.cz, x1, LAKE.cz, 6); P(LAKE.cx, z0, LAKE.cx, z1, 6);
    P(x0 + 12, z0 + 12, x1 - 12, z0 + 12, 4); P(x1 - 12, z0 + 12, x1 - 12, z1 - 12, 4); P(x1 - 12, z1 - 12, x0 + 12, z1 - 12, 4); P(x0 + 12, z1 - 12, x0 + 12, z0 + 12, 4);
    P(x0 + 12, z0 + 12, LAKE.cx - LAKE.rx * 1.12 * 0.7, LAKE.cz - LAKE.rz * 1.12 * 0.7, 4); P(x1 - 12, z0 + 12, LAKE.cx + LAKE.rx * 1.12 * 0.7, LAKE.cz - LAKE.rz * 1.12 * 0.7, 4);
    P(x0 + 12, z1 - 12, LAKE.cx - LAKE.rx * 1.12 * 0.7, LAKE.cz + LAKE.rz * 1.12 * 0.7, 4); P(x1 - 12, z1 - 12, LAKE.cx + LAKE.rx * 1.12 * 0.7, LAKE.cz + LAKE.rz * 1.12 * 0.7, 4);
    // corner plazas
    for (const [px, pz] of [[x0 + 12, z0 + 12], [x1 - 12, z0 + 12], [x0 + 12, z1 - 12], [x1 - 12, z1 - 12]]) disc(paving, px, pz, 9, PLAZA_Y, C(0xd2cbbd), 32);

    // Japanese garden: raked gravel court NE of the lake
    const gx0 = LAKE.cx + 105, gz0 = LAKE.cz - 165, gx1 = gx0 + 70, gz1 = gz0 + 45;
    const garden = [gx0 - 4, gz0 - 4, gx1 + 4, gz1 + 4];
    rectQuad(gravel, gx0, gz0, gx1, gz1, PATH_Y, C(0xe6e2d4), 1 / 4);
    for (let k = 0; k < 9; k++) { // rocks
      const rx = gx0 + 6 + rng() * 58, rz = gz0 + 5 + rng() * 35, rs = 0.6 + rng() * 1.3;
      solids.push(prim(new THREE.IcosahedronGeometry(1, 0), C(0x77766e, 0.85 + rng() * 0.3), mat4(rx, PATH_Y + rs * 0.3, rz, rng() * 6, rs * 1.2, rs * 0.7, rs)));
    }
    for (let k = 0; k < 5; k++) { // garden pines & maples
      treeAt('pine', gx0 + 8 + k * 13, gz0 + 4 + (k % 2) * 36, 0.9); }
    treeAt('sakura', gx0 + 35, gz0 + 22, 1.1); treeAt('sakura', gx0 + 12, gz0 + 25, 0.9);
    for (const [lx, lz] of [[gx0 + 4, gz0 + 4], [gx1 - 5, gz1 - 4], [gx0 + 36, gz0 - 1]]) lanterns.push([lx, PATH_Y, lz, rng() * 3]);
    // small playground SW corner
    const pgR = playground(x0 + 40, z1 - 62, x0 + 64, z1 - 42);

    // lanterns on the promenade
    for (let k = 0; k < 14; k++) {
      const t = k / 14 * Math.PI * 2 + 0.2;
      if (Math.abs(Math.atan2(Math.sin(t - 1.5708), Math.cos(t - 1.5708))) < 0.12) continue;
      lanterns.push([LAKE.cx + Math.cos(t) * LAKE.rx * 1.06, PATH_Y, LAKE.cz + Math.sin(t) * LAKE.rz * 1.06, t]);
    }
    // benches on the promenade facing the water
    for (let k = 0; k < 26; k++) {
      const t = k / 26 * Math.PI * 2 + 0.08;
      if (Math.abs(Math.atan2(Math.sin(t - 1.5708), Math.cos(t - 1.5708))) < 0.15) continue;
      const cs = Math.cos(t), sn = Math.sin(t);
      const bx = LAKE.cx + cs * LAKE.rx * 1.1, bz = LAKE.cz + sn * LAKE.rz * 1.1;
      const fx = -cs / LAKE.rx, fz = -sn / LAKE.rz, fl = Math.hypot(fx, fz);
      benchAt(bx, bz, fx / fl, fz / fl);
    }
    // sakura ring just outside the promenade, other trees scattered
    for (let k = 0; k < 64; k++) {
      const t = k / 64 * Math.PI * 2 + 0.03, n = 1.2 + (k % 2) * 0.04;
      const x = LAKE.cx + Math.cos(t) * LAKE.rx * n, z = LAKE.cz + Math.sin(t) * LAKE.rz * n;
      if (Math.abs(Math.atan2(Math.sin(t - 1.5708), Math.cos(t - 1.5708))) < 0.12) continue;
      if (x < x0 + 2 || x > x1 - 2 || z < z0 + 2 || z > z1 - 2) continue;
      if (pathsL.some(([ax, az, bx, bz, w]) => segNear(x, z, ax, az, bx, bz, w / 2 + 2.5))) continue;
      treeAt('sakura', x, z, 1.0);
    }
    const sp = 11;
    for (let gx = x0 + 4; gx < x1 - 3; gx += sp) for (let gz = z0 + 4; gz < z1 - 3; gz += sp) {
      const x = gx + (rng() - 0.5) * sp * 0.8, z = gz + (rng() - 0.5) * sp * 0.8;
      if (x < x0 + 3 || x > x1 - 3 || z < z0 + 3 || z > z1 - 3) continue;
      if (lakeN(x, z) < 1.2) continue;
      if (rng() > noise(x, z) * 0.9 + 0.05) continue;
      if (pathsL.some(([ax, az, bx, bz, w]) => segNear(x, z, ax, az, bx, bz, w / 2 + 2.5))) continue;
      if (x > garden[0] && x < garden[2] && z > garden[1] && z < garden[3]) continue;
      if (x > pgR[0] && x < pgR[2] && z > pgR[1] && z < pgR[3]) continue;
      if (Math.hypot(x - (x0 + 12), z - (z0 + 12)) < 11 || Math.hypot(x - (x1 - 12), z - (z0 + 12)) < 11 || Math.hypot(x - (x0 + 12), z - (z1 - 12)) < 11 || Math.hypot(x - (x1 - 12), z - (z1 - 12)) < 11) continue;
      const r = rng(); treeAt(r < 0.3 ? 'sakura' : r < 0.75 ? 'dec' : 'pine', x, z);
    }

    // pier (south side) ----
    {
      const wood = C(0x7a5a3c), woodD = C(0x5d4429), px = LAKE.cx, zA = LAKE.cz + LAKE.rz * 1.1, zB = LAKE.cz + LAKE.rz * 0.42;
      const len = zA - zB, deckY = 0.35;
      solids.push(box(3.6, 0.2, len, wood, px, deckY, (zA + zB) / 2), box(11, 0.2, 7, wood, px, deckY, zB - 1));
      for (let z = zB + 2; z < zA; z += 5) for (const sx of [-1.6, 1.6]) solids.push(cyl(0.16, 0.16, 3.2, 6, woodD, px + sx, deckY - 1.6, z));
      for (const sx of [-5.2, 5.2]) for (const dz of [-3.4, 2.2]) solids.push(cyl(0.18, 0.18, 3.2, 6, woodD, px + sx, deckY - 1.6, zB - 1 + dz));
      for (const sx of [-1.75, 1.75]) solids.push(box(0.08, 0.08, len, woodD, px + sx, deckY + 0.95, (zA + zB) / 2), box(0.08, 0.9, 0.08, woodD, px + sx, deckY + 0.5, zA - 0.5), box(0.08, 0.9, 0.08, woodD, px + sx, deckY + 0.5, zB + 3));
      solids.push(box(11, 0.08, 0.08, woodD, px, deckY + 0.95, zB - 4.5), box(0.08, 0.08, 7, woodD, px - 5.5, deckY + 0.95, zB - 1), box(0.08, 0.08, 7, woodD, px + 5.5, deckY + 0.95, zB - 1));
      { // collision data only: pier rails, T-head rails and end posts are solid (deck itself is not walkable: over water)
        const C2 = (ctx.colliders ??= []), rb = (x0, x1, z0, z1, y0, y1, role) => C2.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role });
        for (const sx of [-1.75, 1.75]) rb(px + sx - 0.1, px + sx + 0.1, zB, zA, deckY, deckY + 1.05, 'pierRail');
        rb(px - 5.6, px + 5.6, zB - 4.6, zB - 4.4, deckY, deckY + 1.05, 'pierRail');
        for (const sx of [-5.5, 5.5]) rb(px + sx - 0.1, px + sx + 0.1, zB - 4.5, zB + 2.5, deckY, deckY + 1.05, 'pierRail');
      }
      // ramp from promenade (y 0.09) to deck at the shore end
      solids.push(box(3.6, 0.2, 4, wood, px, 0.2, zA + 1.5, 0, 0.07));
      lanterns.push([px - 1.9, deckY + 0.1, zB + 2, 0], [px + 1.9, deckY + 0.1, zB + 2, 0]);
      benchAt(px - 4, zB - 1.5, 0, -1, deckY + 0.1); benchAt(px + 4, zB - 1.5, 0, -1, deckY + 0.1);
    }
  }
  function segNear(x, z, ax, az, bx, bz, r) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < r;
  }

  // =====================================================================
  //  River bank: benches along the riverside path, sakura on lawns beside it
  // =====================================================================
  {
    const P = plan.river.points; let acc = 0;
    for (let i = 1; i < P.length - 1; i++) {
      acc += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
      if (acc < 55) continue; acc = 0;
      const a = P[i - 1], c = P[i + 1]; let tx = c.x - a.x, tz = c.z - a.z; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      for (const side of [1, -1]) {
        const x = P[i].x + nx * side * 50, z = P[i].z + nz * side * 50;
        if (Math.abs(x) > HALF - 6 || Math.abs(z) > HALF - 6 || roadHit(x, z, 4)) continue;
        benchAt(x, z, -nx * side, -nz * side, 0.03);
      }
    }
  }

  // =====================================================================
  //  Build meshes
  // =====================================================================
  // path lamps every ~30 m along paths (one side alternating); pools of light at night
  const lampsL = [], glowsL = [];
  for (const [ax, az, bx, bz, ww, ok] of pathSegs) {
    const len = Math.hypot(bx - ax, bz - az); if (len < 2) continue;
    const n = Math.floor(len / 30), ux = (bx - ax) / len, uz = (bz - az) / len;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, side = k % 2 ? 1 : -1, o = ww / 2 + 0.9;
      const px = ax + (bx - ax) * t - uz * side * o, pz = az + (bz - az) * t + ux * side * o;
      if (ok && !ok(px, pz)) continue;
      if (rg && onRoadBox(px, pz, px, pz, 3.2)) continue;
      lampsL.push([px, PATH_Y, pz, 0]);
      glowsL.push([px, 0.22, pz, 0, 6]);
    }
  }
  for (const l of extraLamps) { lampsL.push(l); glowsL.push([l[0], 0.22, l[2], 0, 6]); }
  // lake promenade / garden / pier lanterns: warm pools at night
  for (const [x, , z] of lanterns) glowsL.push([x, 0.22, z, 0, 8]);

  const lit = (acc, tex, name, cast = false) => {
    const g = acc.geo(); if (!g) return null;
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, map: tex, vertexColors: true }));
    m.receiveShadow = true; m.castShadow = cast; m.name = name; m.matrixAutoUpdate = false; root.add(m); return m;
  };
  lit(grass, grassTex(), 'parkGrass');
  lit(gravel, gravelTex(), 'parkGravel');
  lit(paving, pavingTex(), 'parkPaving');
  solids.push(solidAcc.geo());
  {
    const clean = solids.filter(Boolean).map(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; });
    const m = new THREE.Mesh(mergeGeometries(clean), new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }));
    m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'parkProps'; root.add(m);
  }

  // instanced props split per 480 m tile (one InstancedMesh per tile) and registered with LOD
  const inst = (geo, mat, list, name, far, ts, cast = true, colorFn = null) => {
    const groups = new Map();
    for (const t of list) { const k = tileOf(t[0], t[2], ts); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
    for (const [k, L] of groups) {
      const im = new THREE.InstancedMesh(geo, mat, L.length);
      const col = new THREE.Color();
      L.forEach((t, i) => {
        im.setMatrixAt(i, mat4(t[0], t[1] ?? 0, t[2], t[3] ?? 0, t[4] ?? 1, t[4] ?? 1, t[4] ?? 1));
        if (colorFn) im.setColorAt(i, colorFn(col, t));
      });
      im.castShadow = cast; im.receiveShadow = false; im.name = `${name}_${k}`; im.matrixAutoUpdate = false;
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      root.add(im); ctx.lod.register(im, { far });
    }
  };
  // playgrounds: one merged mesh per tile
  const pgMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  for (const [k, arr] of pgTiles) {
    const clean = arr.filter(Boolean).map(g => { for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a); return g.index ? g.toNonIndexed() : g; });
    const m = new THREE.Mesh(mergeGeometries(clean), pgMat);
    m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = `playground_${k}`;
    root.add(m); ctx.lod.register(m, { far: 700 });
  }
  const treeMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  // tree prototypes
  const trunkC = C(0x6b4a30), trunkS = C(0x5a4034);
  const crown = (r, y, sx, sy, sz, ox, oz, base, light, dark, detail = 1) =>
    leafy(new THREE.IcosahedronGeometry(r, detail).applyMatrix4(mat4(ox, y, oz, 0, sx, sy, sz)), base, light, dark);
  const decGeo = mergeGeometries([
    prim(new THREE.CylinderGeometry(0.22, 0.34, 3.4, 6), trunkC, mat4(0, 1.7, 0)),
    crown(2.9, 5.2, 1, 0.9, 1, 0, 0, C(0x4f8a3a), C(0x86b64e), C(0x2f5e2b)),
    crown(1.9, 6.2, 1, 0.9, 1, 1.4, 0.7, C(0x4f8a3a), C(0x9bc457), C(0x356a2e), 0),
  ].map(g => { g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }));
  const sakGeo = mergeGeometries([
    prim(new THREE.CylinderGeometry(0.2, 0.32, 3.0, 6), trunkS, mat4(0, 1.5, 0)),
    crown(3.1, 4.9, 1.1, 0.8, 1.1, 0, 0, C(0xf1a9c0), C(0xffd9e5), C(0xd88aa8)),
    crown(2.0, 5.9, 1, 0.85, 1, -1.5, 0.8, C(0xf4b5c8), C(0xffe3ec), C(0xdc93b0), 0),
  ].map(g => { g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }));
  const pineParts = [prim(new THREE.CylinderGeometry(0.2, 0.3, 2.2, 6), trunkC, mat4(0, 1.1, 0))];
  [[2.7, 3.2, 3.0], [2.1, 3.0, 4.9], [1.4, 2.8, 6.6]].forEach(([r, h, y], k) => {
    const g = new THREE.ConeGeometry(r, h, 8, 1, true).applyMatrix4(mat4(0, y, 0));
    pineParts.push(leafy(g, C(0x2f6b3c), C(0x4a8c4e), C(0x1f4a2c)));
  });
  const pineGeo = mergeGeometries(pineParts.map(g => { g = g.index ? g.toNonIndexed() : g; if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }));
  const jitter = (c, t) => c.setScalar(0.88 + 0.22 * hash2(Math.round(t[0] * 3), Math.round(t[2] * 3), 9));
  inst(decGeo, treeMat, trees.dec, 'treesDeciduous', 1600, TREE_TILE, true, jitter);
  inst(sakGeo, treeMat, trees.sakura, 'treesSakura', 1600, TREE_TILE, true, jitter);
  inst(pineGeo, treeMat, trees.pine, 'treesConifer', 1600, TREE_TILE, true, jitter);

  // benches
  const bw = C(0x8a6540), bm = C(0x3b3f44);
  const benchGeo = mergeGeometries([
    box(1.7, 0.07, 0.5, bw, 0, 0.45, 0), box(1.7, 0.4, 0.06, bw, 0, 0.72, -0.22, 0, -0.12),
    box(0.07, 0.45, 0.45, bm, -0.75, 0.22, 0), box(0.07, 0.45, 0.45, bm, 0.75, 0.22, 0),
  ].map(g => g.index ? g.toNonIndexed() : g));
  inst(benchGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), benches, 'benches', 700, PROP_TILE, false);

  // stone lanterns
  const st = C(0x9a978c), stL = C(0xb4b1a4);
  const lanGeo = mergeGeometries([
    cyl(0.35, 0.42, 0.25, 8, st, 0, 0.12, 0), cyl(0.12, 0.14, 0.9, 8, st, 0, 0.7, 0), cyl(0.3, 0.2, 0.15, 8, stL, 0, 1.2, 0),
    box(0.46, 0.42, 0.46, stL, 0, 1.48, 0), box(0.18, 0.2, 0.5, C(0x3a3a36), 0, 1.5, 0),
    prim(new THREE.ConeGeometry(0.55, 0.35, 4), st, mat4(0, 1.87, 0, Math.PI / 4)), prim(new THREE.SphereGeometry(0.1, 6, 4), stL, mat4(0, 2.1, 0)),
  ].map(g => g.index ? g.toNonIndexed() : g));
  inst(lanGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), lanterns, 'stoneLanterns', 700, PROP_TILE, true);

  // path lamps (emissive heads, brightened at night) and light pools
  const lampGeo = mergeGeometries([
    cyl(0.04, 0.05, 3.0, 5, C(0x2a2c30), 0, 1.5, 0),
    prim(new THREE.SphereGeometry(0.2, 6, 4), C(0xfff0c8), mat4(0, 3.1, 0)),
  ]);
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glowMat = makeGlowMaterial(); glowMat.color.set(0xffd08a);
  inst(lampGeo, lampMat, lampsL, 'pathLamps', 700, PROP_TILE, false);
  inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat, glowsL, 'lightPools', 700, PROP_TILE, false);
  ctx.onTimeChange(c => {
    const nf = c.nightFactor;
    lampMat.color.setScalar(0.85 + 2.8 * nf);
    glowMat.opacity = 0.7 * nf;
  });

  // swan boats
  const wh = C(0xf6f6f2), bk = C(0xf0a030), pink = C(0xf3c2cc);
  const swanGeo = mergeGeometries([
    prim(new THREE.SphereGeometry(1, 10, 6), wh, mat4(0, 0.45, 0, 0, 1.9, 0.7, 1.0)),
    prim(new THREE.SphereGeometry(1, 8, 5), wh, mat4(-1.7, 0.95, 0, 0, 0.8, 0.5, 0.5, 0, 0.5)),
    prim(new THREE.CylinderGeometry(0.2, 0.3, 1.6, 6), wh, mat4(1.65, 1.3, 0, 0, 1, 1, 1, 0, -0.25)),
    prim(new THREE.SphereGeometry(0.34, 8, 6), wh, mat4(1.85, 2.15, 0)),
    prim(new THREE.ConeGeometry(0.12, 0.4, 5), bk, mat4(2.25, 2.1, 0, 0, 1, 1, 1, 0, -Math.PI / 2)),
    box(1.1, 0.12, 1.3, pink, 0, 0.9, 0), box(0.5, 0.35, 0.9, pink, -0.5, 1.15, 0),
  ].map(g => g.index ? g.toNonIndexed() : g));
  const boats = [];
  const swan = new THREE.InstancedMesh(swanGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), 9);
  swan.castShadow = true; swan.name = 'swanBoats';
  swan.userData.noCollide = true; // animated, on the water: never a static collider
  for (let k = 0; k < 6; k++) boats.push({ orbit: true, a: k * 1.05, n: 0.3 + (k % 3) * 0.17, sp: (k % 2 ? 1 : -1) * (0.02 + k * 0.004), ph: k * 1.7 });
  [[-9, 1.2, 0.2], [-12.5, 1.0, -0.15], [14, 0.9, 3.0]].forEach(([dx, dz, yaw], k) => boats.push({ orbit: false, x: LAKE.cx + dx, z: LAKE.cz + LAKE.rz * 0.42 + dz + 4, yaw: Math.PI / 2 + yaw * 0.3, ph: 5 + k }));
  root.add(swan);
  const bpos = new THREE.Object3D();
  ctx.onUpdate((dt, el) => {
    boats.forEach((b, k) => {
      let x, z, yaw;
      if (b.orbit) {
        b.a += b.sp * dt;
        x = LAKE.cx + Math.cos(b.a) * LAKE.rx * b.n; z = LAKE.cz + Math.sin(b.a) * LAKE.rz * b.n;
        const dx = -Math.sin(b.a) * LAKE.rx * Math.sign(b.sp), dz = Math.cos(b.a) * LAKE.rz * Math.sign(b.sp);
        yaw = Math.atan2(-dz, dx);
      } else { x = b.x; z = b.z; yaw = b.yaw; }
      bpos.position.set(x, LEVELS.lakeWater - 0.05 + Math.sin(el * 1.4 + b.ph) * 0.05, z);
      bpos.rotation.set(Math.sin(el * 1.1 + b.ph) * 0.03, yaw, Math.sin(el * 0.9 + b.ph * 2) * 0.03);
      bpos.updateMatrix(); swan.setMatrixAt(k, bpos.matrix);
    });
    swan.count = boats.length; swan.instanceMatrix.needsUpdate = true;
  });
  swan.frustumCulled = false;

  ctx.addLayer('parks', root);
}

/** convex polygon containment (block.poly) */
function pointInPoly(poly, x, z) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], c = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    if (c !== 0) { const q = c > 0 ? 1 : -1; if (s && q !== s) return false; s = q; }
  }
  return true;
}
