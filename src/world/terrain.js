// Ground, river channel with concrete revetment + riverside path, lake basin, block pads.
import * as THREE from 'three';
import { installRelief } from './relief.js';
import { addOutskirts } from './outskirts.js';
import { getRoadGreen } from './roadGreen.js';
import { Acc, extendedRiver, riverFrames, grassTex, pavingTex, revetTex } from './common.js';

const GROUND_Y = -0.04;   // grass plane (under everything)
const FLAT_Y = 0.0;       // lawn strips beside the river / lake
const PATH_Y = 0.03;      // riverside path
const PAD_Y = 0.1;        // block pads

export function buildTerrain(ctx) {
  installRelief(ctx);
  const { plan, terrainHeight } = ctx;
  const { LEVELS, HALF } = plan;
  const RIV = plan.river, LAKE = plan.lake;
  const hw = RIV.halfWidth, slopeRun = RIV.bankSlope;
  const W_KEEP = hw + 6;     // ground grid starts beyond this distance from the centre line
  const W_OUT = hw + 24;     // ribbon covers up to this distance
  const white = new THREE.Color(1, 1, 1);
  const col = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);

  const grass = new Acc(), paving = new Acc(), revet = new Acc();

  // ---------------- river centre line + bucket grid ----------------
  const pts = extendedRiver(plan);
  const BK = 64, DIL = 110;
  const buckets = new Map();
  const bkey = (i, j) => i * 100003 + j;
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s], b = pts[s + 1];
    const i0 = Math.floor((Math.min(a.x, b.x) - DIL) / BK), i1 = Math.floor((Math.max(a.x, b.x) + DIL) / BK);
    const j0 = Math.floor((Math.min(a.z, b.z) - DIL) / BK), j1 = Math.floor((Math.max(a.z, b.z) + DIL) / BK);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = bkey(i, j); let l = buckets.get(k); if (!l) buckets.set(k, l = []); l.push(s);
    }
  }
  const segDist = (x, z, a, b) => {
    const dx = b.x - a.x, dz = b.z - a.z; let t = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1);
    t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  };
  const riverDist = (x, z) => {
    const l = buckets.get(bkey(Math.floor(x / BK), Math.floor(z / BK)));
    if (!l) return Infinity;
    let best = Infinity; for (const s of l) { const d = segDist(x, z, pts[s], pts[s + 1]); if (d < best) best = d; }
    return best;
  };
  const riverNear = (x0, z0, x1, z1) => {
    const i0 = Math.floor(x0 / BK), i1 = Math.floor(x1 / BK), j0 = Math.floor(z0 / BK), j1 = Math.floor(z1 / BK);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (buckets.has(bkey(i, j))) return true;
    return false;
  };

  // ---------------- ground quadtree (flat grass with cut-outs) ----------------
  const rmin = Math.min(LAKE.rx, LAKE.rz);
  const lakeN = (x, z) => Math.hypot((x - LAKE.cx) / LAKE.rx, (z - LAKE.cz) / LAKE.rz);
  const LAKE_KEEP = 1.22;
  const gcol = col(0x86a05a);
  const UVS = 1 / 14;
  const groundQuad = (x0, z0, s) => {
    const x1 = x0 + s, z1 = z0 + s;
    const a = grass.v(x0, GROUND_Y, z0, x0 * UVS, z0 * UVS, gcol), b = grass.v(x0, GROUND_Y, z1, x0 * UVS, z1 * UVS, gcol),
      c = grass.v(x1, GROUND_Y, z1, x1 * UVS, z1 * UVS, gcol), d = grass.v(x1, GROUND_Y, z0, x1 * UVS, z0 * UVS, gcol);
    grass.quad(a, b, c, d);
  };
  const LEAF = 10, ROOT = LEAF * 2048, ORG = -ROOT / 2;
  const lkx0 = LAKE.cx - LAKE.rx * 1.6, lkx1 = LAKE.cx + LAKE.rx * 1.6, lkz0 = LAKE.cz - LAKE.rz * 1.6, lkz1 = LAKE.cz + LAKE.rz * 1.6;
  function node(x0, z0, s) {
    const h = s * Math.SQRT1_2, cx = x0 + s / 2, cz = z0 + s / 2;
    let keep = true, inside = false;
    if (riverNear(x0, z0, x0 + s, z0 + s)) {
      const d = riverDist(cx, cz);
      if (d === Infinity) keep = false; else { if (d - h < W_KEEP) keep = false; if (d + h < W_KEEP) inside = true; }
    }
    if (x0 < lkx1 && x0 + s > lkx0 && z0 < lkz1 && z0 + s > lkz0) {
      const n = lakeN(cx, cz);
      if (n - h / rmin < LAKE_KEEP) keep = false;
      if (n + h / rmin < LAKE_KEEP) inside = true;
    }
    if (keep) return groundQuad(x0, z0, s);
    if (inside || s <= LEAF) return;
    const hs = s / 2;
    node(x0, z0, hs); node(x0 + hs, z0, hs); node(x0, z0 + hs, hs); node(x0 + hs, z0 + hs, hs);
  }
  node(ORG, ORG, ROOT);

  // ---------------- river ribbon ----------------
  const frames = riverFrames(pts);
  // profile (d >= 0): [d, y, kind]  kind: 0 bed, 1 slope, 2 path, 3 lawn
  const bedC = col(0x5d5b50), slopeC = col(0xc9c9c4), slopeLowC = col(0x8d9088), pathC = col(0xc9bfa9), lawnC = gcol;
  const innerD = hw - slopeRun;
  const prof = [
    [0, LEVELS.riverBed, 0, bedC], [innerD - 4, LEVELS.riverBed, 0, bedC], [innerD, LEVELS.riverBed, 0, slopeLowC],
    [innerD + slopeRun * 0.34, LEVELS.riverBed * 0.66, 1, slopeLowC],
    [innerD + slopeRun * 0.37, LEVELS.riverBed * 0.66, 1, slopeC],
    [innerD + slopeRun * 0.70, LEVELS.riverBed * 0.30, 1, slopeC],
    [innerD + slopeRun * 0.73, LEVELS.riverBed * 0.30, 1, slopeC],
    [hw, PATH_Y, 1, slopeC],
    [hw, PATH_Y, 2, pathC], [hw + 8, PATH_Y, 2, pathC],
    [hw + 8, FLAT_Y, 3, lawnC], [W_OUT, FLAT_Y, 3, lawnC],
  ];
  // slope heights follow terrainHeight (linear): 0.34/0.37 etc. are terrain-consistent within a few cm
  for (const side of [1, -1]) {
    // vertex rows
    for (let k = 0; k < prof.length - 1; k++) {
      const [d0, y0, kind0, c0] = prof[k], [d1, y1, kind1, c1] = prof[k + 1];
      if (d0 === d1) continue;
      const kind = (kind0 === kind1) ? kind0 : Math.max(kind0, kind1);
      const acc = kind <= 1 ? revet : kind === 2 ? paving : grass;
      let prev0 = -1, prev1 = -1;
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        const x0 = f.x + f.nx * d0 * side, z0 = f.z + f.nz * d0 * side, x1 = f.x + f.nx * d1 * side, z1 = f.z + f.nz * d1 * side;
        let u0, v0, u1, v1;
        if (kind <= 1) { u0 = u1 = f.s / 10; v0 = d0 / 4 + y0 * 0.5; v1 = d1 / 4 + y1 * 0.5; if (kind === 0) { v0 = d0 / 10; v1 = d1 / 10; } }
        else if (kind === 2) { u0 = u1 = f.s / 4; v0 = d0 / 4; v1 = d1 / 4; }
        else { u0 = x0 * UVS; v0 = z0 * UVS; u1 = x1 * UVS; v1 = z1 * UVS; }
        const a = acc.v(x0, y0, z0, u0, v0, c0), b = acc.v(x1, y1, z1, u1, v1, c1);
        if (i > 0) {
          // +side: (a_prev, a, ... ) ccw from above requires flipped order, see derivation
          if (side === 1) { acc.tri(prev0, prev1, a); acc.tri(prev1, b, a); }
          else { acc.tri(prev0, a, prev1); acc.tri(prev1, a, b); }
        }
        prev0 = a; prev1 = b;
      }
    }
  }

  // ---------------- lake basin ----------------
  {
    const SEG = 96;
    const rings = [ // [ln, y, kind]
      [0.0, LEVELS.lakeBed, 0], [0.76, LEVELS.lakeBed, 0], [0.82, LEVELS.lakeBed, 1],
      [0.91, terrainHeight(LAKE.cx + LAKE.rx * 0.91, LAKE.cz), 1], [0.97, terrainHeight(LAKE.cx + LAKE.rx * 0.97, LAKE.cz), 1],
      [1.0, 0.0, 1], [1.0, FLAT_Y, 3], [1.5, FLAT_Y, 3],
    ];
    const stoneC = col(0xa8a69a), lakeBedC = col(0x6d6a58);
    for (let r = 0; r < rings.length - 1; r++) {
      const [n0, y0, k0] = rings[r], [n1, y1, k1] = rings[r + 1];
      if (n0 === n1) continue;
      const kind = Math.max(k0, k1), acc = kind <= 1 ? revet : grass;
      const cc = kind === 0 ? lakeBedC : kind === 1 ? stoneC : gcol;
      let prev0 = -1, prev1 = -1;
      for (let a = 0; a <= SEG; a++) {
        const t = a / SEG * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
        const mkv = (n, y) => {
          const x = LAKE.cx + cs * LAKE.rx * n, z = LAKE.cz + sn * LAKE.rz * n;
          return acc.v(x, y, z, kind <= 1 ? a / 6 : x * UVS, kind <= 1 ? n * 4 + y * 0.5 : z * UVS, cc);
        };
        const p0 = mkv(n0, y0), p1 = mkv(n1, y1);
        if (a > 0) { acc.tri(prev0, p0, p1); acc.tri(prev0, p1, prev1); }
        prev0 = p0; prev1 = p1;
      }
    }
  }

  // ---------------- block pads ----------------
  const ZONE_C = {
    cbd: 0xb4b7ba, commercial: 0xbdbbb4, resHigh: 0xd2d0c9, resLow: 0xddd8cb, industrial: 0x909293, civic: 0xc9c5b9,
  };
  const rg = getRoadGreen(ctx);   // clipped / ramp-affected blocks are paved road-free (src/world/roadGreen.js)
  for (const r of rg.padRects) {
    const b = r.b, k = 0.94 + ((b.i * 7 + b.j * 13) % 11) / 11 * 0.12, c = col(ZONE_C[b.zone], k);
    const a = paving.v(r.x0, PAD_Y, r.z0, r.x0 / 8, r.z0 / 8, c), bb = paving.v(r.x0, PAD_Y, r.z1, r.x0 / 8, r.z1 / 8, c),
      cc = paving.v(r.x1, PAD_Y, r.z1, r.x1 / 8, r.z1 / 8, c), d = paving.v(r.x1, PAD_Y, r.z0, r.x1 / 8, r.z0 / 8, c);
    paving.quad(a, bb, cc, d);
  }
  for (const b of plan.blocks) {
    const zc = ZONE_C[b.zone]; if (zc === undefined) continue;
    if (rg.affected(b)) continue;
    const k = 0.94 + ((b.i * 7 + b.j * 13) % 11) / 11 * 0.12;
    const c = col(zc, k);
    const u0 = b.minX / 8, u1 = b.maxX / 8, w0 = b.minZ / 8, w1 = b.maxZ / 8;
    const a = paving.v(b.minX, PAD_Y, b.minZ, u0, w0, c), bb = paving.v(b.minX, PAD_Y, b.maxZ, u0, w1, c),
      cc = paving.v(b.maxX, PAD_Y, b.maxZ, u1, w1, c), d = paving.v(b.maxX, PAD_Y, b.minZ, u1, w0, c);
    paving.quad(a, bb, cc, d);
  }

  // ---------------- meshes ----------------
  const root = new THREE.Group();
  const mk = (acc, tex, name) => {
    const g = acc.geo(); if (!g) return;
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, map: tex, vertexColors: true }));
    m.receiveShadow = true; m.name = name; m.matrixAutoUpdate = false; root.add(m);
  };
  mk(grass, grassTex(), 'ground');
  mk(paving, pavingTex(), 'paving');
  mk(revet, revetTex(), 'revetment');
  addOutskirts(ctx, root);
  ctx.addLayer('terrain', root);
}
