// District SC 南川区 (southRiver): the south bank of the river — a red jogging strip with 150 m distance markers along the
// riverside path, benches / bins / bollard lamps on the lawn side, timber fishing decks (only on solid ground above the revetment
// lip), partial hedge borders around the riverside parks, and small paved plazas at the heads of the existing ARTERIAL bridges.
// Avenue bridges are intentionally left alone (they will be removed by the planned road redesign): nothing is placed within
// AVENUE_MARGIN of an avenue bridge, so the strip simply stops short of them.
// One merged vertex-coloured mesh (+ sign atlas) and one instanced glow mesh => 2 draw calls.
import * as THREE from 'three';
import { riverSide } from '../plan/cityPlan.js';
import { Acc, makeSignAtlas, cellUV, MARK_COUNT, WHITE_UV } from './sc/geo.js';

const TRI_BUDGET = 120000, AVENUE_MARGIN = 38, ARTERIAL_MARGIN = 26;
const C = {
  strip: 0xb5533c, dash: 0xf3ead8, wood: 0x9b7a52, woodD: 0x6f5238, post: 0x4a5258, white: 0xf4f4ee, red: 0xc4553a, hedgeA: 0x3b7a37, hedgeB: 0x52954a,
  bin: 0x3d7a58, stone: 0xd9d2c0, stoneB: 0xc2b89f, brick: 0xb5a58a, bench: 0x9b7a52, blue: 0x2f6fb0, sakura: 0xf1a9c0, green: [0x5aa845, 0x3f8a3c, 0x7ccb52], trunk: 0x6f5a40, grey: 0x9aa0a6,
};

export async function refine(kit) {
  const { ctx, plan, d, rng } = kit, rect = d.rect;
  const T0 = performance.now(), ph = {}, lap = (n) => { ph[n] = +(performance.now() - T0).toFixed(1); };
  const A = new Acc(THREE), glow = [];
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const HW = plan.river.halfWidth;
  const stats = { strip: 0, markers: 0, decks: 0, benches: 0, lamps: 0, hedges: 0, plazas: 0 };

  // ---- own overlap grid ----
  const mine = new Map(), OG = 8;
  const mineHit = (b, m = 0.2) => {
    for (let i = Math.floor((b.minX - m) / OG); i <= Math.floor((b.maxX + m) / OG); i++) for (let j = Math.floor((b.minZ - m) / OG); j <= Math.floor((b.maxZ + m) / OG); j++)
      for (const q of mine.get(i + ',' + j) || []) if (b.maxX + m > q.minX && b.minX - m < q.maxX && b.maxZ + m > q.minZ && b.minZ - m < q.maxZ) return true;
    return false;
  };
  const mineAdd = (b) => { for (let i = Math.floor(b.minX / OG); i <= Math.floor(b.maxX / OG); i++) for (let j = Math.floor(b.minZ / OG); j <= Math.floor(b.maxZ / OG); j++) (mine.get(i + ',' + j) || mine.set(i + ',' + j, []).get(i + ',' + j)).push(b); };
  const bb = (x, z, r) => ({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
  const solid = (b, h) => { mineAdd(b); kit.collider({ ...b, y0: 0, y1: h }); };

  // ---- bridge avoidance ----
  const segs = plan.bridges.map(b => ({ a: b.a, b: b.b, m: (b.type === 'avenue' ? AVENUE_MARGIN : ARTERIAL_MARGIN) }));
  const nearBridge = (x, z) => {
    for (const s of segs) {
      const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, L2 = dx * dx + dz * dz, t = L2 ? Math.max(0, Math.min(1, ((x - s.a.x) * dx + (z - s.a.z) * dz) / L2)) : 0;
      if (Math.hypot(x - (s.a.x + dx * t), z - (s.a.z + dz * t)) < s.m) return true;
    }
    return false;
  };
  const ok = (x, z, r) => kit.inside(x, z) && !nearBridge(x, z) && !mineHit(bb(x, z, r), 0.2) && kit.placeable(x, z, r);

  // ---- river frames on the south bank (+ normal pointing away from the water) ----
  const pts = plan.river.points, fr = [];
  let sgn = 0, arc = 0, prev = null;
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i];
    if (c.x < rect.minX - 60 || c.x > rect.maxX + 60 || c.z < rect.minZ - 60 || c.z > rect.maxZ + 60) continue;
    let tx = pts[i + 1].x - pts[i - 1].x, tz = pts[i + 1].z - pts[i - 1].z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    if (!sgn) sgn = riverSide(c.x - tz * 60, c.z + tx * 60) > 0 ? 1 : -1;
    const f = { cx: c.x, cz: c.z, tx, tz, nx: -tz * sgn, nz: tx * sgn };
    if (prev) arc += Math.hypot(c.x - prev.cx, c.z - prev.cz);
    f.s = arc; prev = f; fr.push(f);
  }
  const P = (f, D, o = 0) => [f.cx + f.nx * D + f.tx * o, f.cz + f.nz * D + f.tz * o];
  const okF = (f, D, r, o = 0) => { const [x, z] = P(f, D, o); return ok(x, z, r); };
  const cache = new Map();
  const stripOk = (i) => { if (!cache.has(i)) cache.set(i, okF(fr[i], 50.5, 1.2) && kit.inside(...P(fr[i], 50.5))); return cache.get(i); };
  lap('frames');

  // ================= 1. jogging strip =================
  for (let i = 0; i + 1 < fr.length; i++) {
    if (A.tris > TRI_BUDGET) break;
    if (!stripOk(i) || !stripOk(i + 1)) continue;
    const a = fr[i], b = fr[i + 1];
    A.flat(P(a, 49.4), P(a, 51.6), P(b, 51.6), P(b, 49.4), 0.075, C.strip);
    if (i % 2 === 0) { const [x0, z0] = P(a, 50.5), [x1, z1] = P(b, 50.5), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; A.flat([x0 - a.nx * 0.05, z0 - a.nz * 0.05], [x0 + a.nx * 0.05, z0 + a.nz * 0.05], [mx + a.nx * 0.05, mz + a.nz * 0.05], [mx - a.nx * 0.05, mz - a.nz * 0.05], 0.108, C.dash); }
    stats.strip++;
  }
  lap('strip');

  // ================= 2. markers, benches, bins, bollard lamps =================
  const tangent = (f) => [f.tx, f.tz];
  let nextMark = 150, mk = 0, nextBench = 20, nextLamp = 8, bi = 0, deckAt = 90;
  for (let i = 0; i < fr.length; i++) {
    const f = fr[i];
    if (f.s >= nextMark && mk < 24) {                                         // distance marker on the outer edge of the path
      const [x, z] = P(f, 53.8);
      if (ok(x, z, 0.5)) {
        A.obox(x, z, f.tx, f.tz, 0.1, 0.1, 0.18 - 0.1, 1.2, C.white); A.obox(x, z, f.tx, f.tz, 0.11, 0.11, 1.0, 1.1, C.red);
        const uv = cellUV(Math.min(mk, MARK_COUNT - 1));
        A.quadN(x - f.nx * 0.13, 1.5, z - f.nz * 0.13, 0.9, 0.45, -f.nx, -f.nz, uv); A.quadN(x + f.nx * 0.13, 1.5, z + f.nz * 0.13, 0.9, 0.45, f.nx, f.nz, uv);
        A.obox(x, z, f.tx, f.tz, 0.07, 0.07, 1.2, 1.28, C.post);
        solid(bb(x, z, 0.15), 1.6); mk++; nextMark += 150; stats.markers++;
      }
    }
    if (f.s >= nextBench) {                                                   // bench facing the river + bin
      const [x, z] = P(f, 55.6);
      if (ok(x, z, 1.0)) {
        const [tx, tz] = tangent(f);
        A.obox(x, z, tx, tz, 0.85, 0.24, 0.0, 0.1, C.post); A.obox(x, z, tx, tz, 0.9, 0.24, 0.42, 0.47, C.bench);
        A.obox(x + f.nx * 0.22, z + f.nz * 0.22, tx, tz, 0.9, 0.03, 0.47, 0.9, C.bench);
        for (const o of [-0.7, 0.7]) A.obox(x + tx * o, z + tz * o, tx, tz, 0.04, 0.2, 0.1, 0.42, C.post);
        solid(bb(x, z, 0.95), 0.9); stats.benches++;
        const [x2, z2] = P(f, 55.6, 1.9);
        if (ok(x2, z2, 0.3)) { A.obox(x2, z2, tx, tz, 0.22, 0.22, 0.0, 0.85, C.bin); A.obox(x2, z2, tx, tz, 0.25, 0.25, 0.85, 0.9, C.post); solid(bb(x2, z2, 0.28), 0.9); }
        nextBench = f.s + 36 + (bi++ % 3) * 12;
      }
    }
    if (f.s >= nextLamp) {                                                    // low bollard lamps along the lawn side of the path
      const [x, z] = P(f, 54.6);
      if (ok(x, z, 0.2)) { A.obox(x, z, f.tx, f.tz, 0.07, 0.07, 0.0, 1.0, C.post); A.obox(x, z, f.tx, f.tz, 0.12, 0.12, 1.0, 1.08, C.post); glow.push({ x, y: 0.98, z, s: 1.3 }); solid(bb(x, z, 0.1), 1.1); stats.lamps++; nextLamp = f.s + 22; }
    }
    // fishing deck: wooden platform on the land strip just above the revetment lip
    if (f.s >= deckAt && stats.decks < 7) {
      const D0 = 47.5, Dc = 49.2, ok5 = [[0, Dc], [-2.2, Dc], [2.2, Dc], [-2.2, D0 + 0.2], [2.2, D0 + 0.2], [0, 51]].every(([o, D]) => okF(f, D, 0.7, o));
      if (ok5) {
        const [cx, cz] = P(f, Dc), [tx, tz] = tangent(f), HU = 2.4, HV = 1.7;
        A.obox(cx, cz, tx, tz, HU, HV, 0.03, 0.15, C.wood);
        for (let k = -4; k <= 4; k++) { const [px, pz] = [cx + tx * k * 0.5, cz + tz * k * 0.5]; A.obox(px, pz, tx, tz, 0.012, HV - 0.05, 0.15, 0.158, C.woodD); }
        const rx = cx - f.nx * (HV - 0.06), rz = cz - f.nz * (HV - 0.06);                  // rail on the water side + short returns
        A.obox(rx, rz, tx, tz, HU, 0.04, 0.98, 1.06, C.post); A.obox(rx, rz, tx, tz, HU, 0.025, 0.55, 0.6, C.post);
        for (const o of [-HU + 0.06, 0, HU - 0.06]) A.obox(rx + tx * o, rz + tz * o, tx, tz, 0.05, 0.05, 0.15, 1.06, C.post);
        for (const sd of [-1, 1]) { const ex = cx + tx * sd * (HU - 0.06) - f.nx * 0.55, ez = cz + tz * sd * (HU - 0.06) - f.nz * 0.55; A.obox(ex, ez, f.nx, f.nz, 1.1, 0.04, 0.98, 1.06, C.post); }
        for (let k = -4; k <= 4; k++) solid(bb(rx + tx * k * 0.55, rz + tz * k * 0.55, 0.28), 1.1);
        for (const o of [-1.0, 1.1]) {                                                       // rods leaning on the rail + stools
          const sx = cx + tx * o + f.nx * 0.1, sz = cz + tz * o + f.nz * 0.1;
          A.obox(sx, sz, f.nx, f.nz, 0.18, 0.18, 0.15, 0.55, C.grey); A.obox(sx, sz, f.nx, f.nz, 0.2, 0.2, 0.55, 0.6, C.blue);
        }
        A.obox(cx + tx * 0.1, cz + tz * 0.1, tx, tz, 0.13, 0.13, 0.15, 0.4, C.red);        // bucket
        const [px, pz] = P(f, 51.2, 1.8);                                                     // sign board facing the path
        A.obox(px, pz, tx, tz, 0.5, 0.04, 0.0, 1.0, C.post); A.quadN(px + f.nx * 0.06, 1.55, pz + f.nz * 0.06, 1.25, 0.62, f.nx, f.nz, cellUV(10)); A.quadN(px - f.nx * 0.06, 1.55, pz - f.nz * 0.06, 1.25, 0.62, -f.nx, -f.nz, cellUV(10));
        solid(bb(px, pz, 0.55), 1.9);
        glow.push({ x: rx + tx * (HU - 0.06), y: 1.12, z: rz + tz * (HU - 0.06), s: 1.5 }); glow.push({ x: rx - tx * (HU - 0.06), y: 1.12, z: rz - tz * (HU - 0.06), s: 1.5 });
        mineAdd(bb(cx, cz, 2.6)); (stats.deckAt ||= []).push([+cx.toFixed(0), +cz.toFixed(0)]); stats.decks++; deckAt = f.s + 150;
      }
    }
  }
  lap('path furniture');

  // ================= 3. park-edge hedges around the riverside parks =================
  const hedgeRun = (x0, z0, x1, z1) => {
    const bx = { minX: Math.min(x0, x1) - 0.4, maxX: Math.max(x0, x1) + 0.4, minZ: Math.min(z0, z1) - 0.4, maxZ: Math.max(z0, z1) + 0.4 };
    A.box(bx.minX, bx.maxX, 0.0, 0.7, bx.minZ, bx.maxZ, C.hedgeA); A.box(bx.minX + 0.05, bx.maxX - 0.05, 0.7, 0.85, bx.minZ + 0.05, bx.maxZ - 0.05, C.hedgeB);
    mineAdd(bx); kit.collider({ ...bx, y0: 0, y1: 0.9 }); stats.hedges++;
  };
  for (const b of plan.blocks) {
    if (b.districtId !== d.id || (b.zone !== 'riverside' && b.zone !== 'park')) continue;
    const IN = 0.9;
    for (const [ax, fixed, lo, hi] of [['x', b.minZ + IN, b.minX, b.maxX], ['x', b.maxZ - IN, b.minX, b.maxX], ['z', b.minX + IN, b.minZ, b.maxZ], ['z', b.maxX - IN, b.minZ, b.maxZ]]) {
      let t = lo + 16 + rng() * 6;
      while (t < hi - 16) {
        const len = 6 + rng() * 4;
        let s0 = null, s1 = null;
        for (let u = t; u <= Math.min(t + len, hi - 16); u += 2) {
          const x = ax === 'x' ? u : fixed, z = ax === 'x' ? fixed : u;
          if (ok(x, z, 0.5)) { if (s0 === null) s0 = u; s1 = u; } else if (s0 !== null) { if (s1 - s0 > 1) ax === 'x' ? hedgeRun(s0, fixed, s1, fixed) : hedgeRun(fixed, s0, fixed, s1); s0 = null; }
        }
        if (s0 !== null && s1 - s0 > 1) ax === 'x' ? hedgeRun(s0, fixed, s1, fixed) : hedgeRun(fixed, s0, fixed, s1);
        t += len + 6 + rng() * 4;
      }
    }
    if (A.tris > TRI_BUDGET) break;
  }
  lap('hedges');

  // ================= 4. bridge-head plazas (ARTERIAL bridges only, south-bank end) =================
  const plazaAt = (cx, cz, hx, hz, nx, nz, sx) => {
    const Y = 0.22;
    A.box(cx - hx, cx + hx, 0, Y, cz - hz, cz + hz, C.stone);
    const long = hx >= hz;                                                          // stripe pattern along the long side
    for (let k = -3; k <= 3; k += 2) { if (long) A.box(cx + k * hx / 3.5 - hx / 7, cx + k * hx / 3.5 + hx / 7, Y, Y + 0.012, cz - hz + 0.5, cz + hz - 0.5, C.stoneB); else A.box(cx - hx + 0.5, cx + hx - 0.5, Y, Y + 0.012, cz + k * hz / 3.5 - hz / 7, cz + k * hz / 3.5 + hz / 7, C.stoneB); }
    for (const [sxn, szn] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {              // corner planters with trees
      const x = cx + sxn * (hx - 1.0), z = cz + szn * (hz - 1.0);
      A.box(x - 0.6, x + 0.6, Y, Y + 0.5, z - 0.6, z + 0.6, C.brick);
      A.box(x - 0.1, x + 0.1, Y + 0.5, Y + 2.2, z - 0.1, z + 0.1, C.trunk); A.mesh(ico, x, Y + 3.0, z, 1.25, 1.05, 1.25, (sxn + szn) === 0 ? C.sakura : C.green[(sxn > 0 ? 1 : 0) + (szn > 0 ? 1 : 0)]);
      solid(bb(x, z, 0.62), Y + 2.4);
    }
    // two benches along the long axis, facing the middle
    for (const s of [-1, 1]) {
      const bxm = long ? cx + s * hx * 0.45 : cx, bzm = long ? cz : cz + s * hz * 0.45, bl = 0.9, bw = 0.25;
      const hxm = long ? bl : bw, hzm = long ? bw : bl;
      A.box(bxm - hxm, bxm + hxm, Y, Y + 0.4, bzm - hzm, bzm + hzm, C.post); A.box(bxm - hxm - 0.02, bxm + hxm + 0.02, Y + 0.4, Y + 0.46, bzm - hzm - 0.02, bzm + hzm + 0.02, C.bench);
      solid({ minX: bxm - hxm, maxX: bxm + hxm, minZ: bzm - hzm, maxZ: bzm + hzm }, Y + 0.7);
    }
    // central stone planter with flowers
    A.box(cx - 0.9, cx + 0.9, Y, Y + 0.5, cz - 0.9, cz + 0.9, C.stoneB); A.box(cx - 0.75, cx + 0.75, Y + 0.5, Y + 0.56, cz - 0.75, cz + 0.75, 0x6b4a32);
    for (let k = 0; k < 5; k++) A.mesh(ico, cx - 0.5 + (k % 3) * 0.5, Y + 0.7, cz - 0.4 + Math.floor(k / 3) * 0.7, 0.22, 0.18, 0.22, [0xd9648a, 0xf0c640, 0xf4f4ee][k % 3]);
    solid(bb(cx, cz, 0.95), Y + 0.7);
    // lamps at the two road-side corners + sign facing the road
    const sw = nx === 0 ? [1, 0] : [0, 1], halfEdge = (nx === 0 ? hx : hz) - 0.6;
    for (const s of [-1, 1]) {
      const x = cx + nx * (hx - 0.4) + sw[0] * s * halfEdge, z = cz + nz * (hz - 0.4) + sw[1] * s * halfEdge;
      A.box(x - 0.05, x + 0.05, Y, Y + 3.6, z - 0.05, z + 0.05, C.post); A.box(x - 0.15, x + 0.15, Y + 3.6, Y + 3.7, z - 0.15, z + 0.15, C.post); glow.push({ x, y: Y + 3.55, z, s: 1.6 });
      solid(bb(x, z, 0.1), Y + 3.7);
    }
    const sxp = cx + nx * (hx - 0.3), szp = cz + nz * (hz - 0.3);
    for (const o of [-0.9, 0.9]) A.box(sxp + sw[0] * o - 0.05, sxp + sw[0] * o + 0.05, Y, Y + 1.5, szp + sw[1] * o - 0.05, szp + sw[1] * o + 0.05, C.post);
    A.quadN(sxp + nx * 0.07, Y + 1.2, szp + nz * 0.07, 2.0, 0.55, nx, nz, cellUV(11)); A.quadN(sxp - nx * 0.07, Y + 1.2, szp - nz * 0.07, 2.0, 0.55, -nx, -nz, cellUV(12));
    solid({ minX: sxp - 1.1 * (sw[0] || 0.2), maxX: sxp + 1.1 * (sw[0] || 0.2), minZ: szp - 1.1 * (sw[1] || 0.2), maxZ: szp + 1.1 * (sw[1] || 0.2) }, Y + 1.6);
    void sx;
  };
  for (const br of plan.bridges) {
    if (br.type !== 'arterial') continue;
    for (const [e, o] of [[br.a, br.b], [br.b, br.a]]) {
      if (riverSide(e.x, e.z) <= 0 || e.x < rect.minX - 40 || e.x > rect.maxX + 40 || e.z < rect.minZ - 40 || e.z > rect.maxZ + 40) continue;
      const zAxis = br.axis === 'z', dir = Math.sign(zAxis ? e.z - o.z : e.x - o.x);
      for (const side of [-1, 1]) {
        for (const Aoff of [22, 28, 34, 40, 48, 56, 66]) {
          const hxL = zAxis ? 5.5 : 7, hzL = zAxis ? 7 : 5.5;
          const cx = zAxis ? e.x + side * 23 : e.x + dir * (Aoff + 7), cz = zAxis ? e.z + dir * (Aoff + 7) : e.z + side * 23;
          // conservative single test with the half-diagonal-ish radius (square covers the whole footprint)
          if (!kit.placeable(cx, cz, 7.1) || mineHit(bb(cx, cz, 7.1), 0.5)) continue;
          const nx = zAxis ? -side : 0, nz = zAxis ? 0 : -side;
          (stats.plazaAt ||= []).push([cx, cz]); plazaAt(cx, cz, hxL, hzL, nx, nz, side); mineAdd(bb(cx, cz, 7.1)); stats.plazas++;
          break;
        }
      }
    }
  }
  lap('plazas');

  // ---- meshes ----
  const atlas = makeSignAtlas(THREE);
  const mat = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
  const mesh = new THREE.Mesh(A.geometry(), mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true; mesh.name = 'scDetail';
  kit.group.add(mesh);
  const gmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.76, 0.42), fog: false });
  const gm = glow.length ? kit.instanced(new THREE.IcosahedronGeometry(0.13, 1), gmat, glow, { cast: false }) : null;
  ctx.onTimeChange?.((c) => { const nf = c.nightFactor ?? 0; gmat.color.setRGB(1, 0.76, 0.42).multiplyScalar(nf * 1.7); if (gm) gm.visible = nf > 0.03; });
  void WHITE_UV;
  lap('end');
  ctx.scStats = { ...stats, tris: A.tris + glow.length * 80, glow: glow.length, ph, frames: fr.length };
}
