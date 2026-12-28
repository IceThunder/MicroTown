// Ground of the four blocks and the open spaces: paving, amphitheatre, fountain, café court, water court, diamond court, planting, lamps.
import { PAVILIONS, PLAZA, AMPHI, FOUNTAIN, CAFE_COURT, DIAMOND_COURT, GROUND } from './layout.js';
import { C, lit_ } from './geo.js';

// paving layers, >= 0.035 apart: base 0.18, overlays 0.215, inlaid lines 0.25
const Y0 = GROUND, Y1 = GROUND + 0.035, Y2 = GROUND + 0.07;

export function buildPlaza(K) {
  paving(K); amphitheatre(K); fountain(K); cafeCourt(K); waterCourt(K); diamondCourt(K); planting(K);
}

function paving(K) {
  const { far, solid, glow, col, rng, plan, blocks } = K;
  for (const id of blocks) {
    const b = plan.blocks[id], south = (b.minZ + b.maxZ) / 2 > -120;
    col(b.minX, b.maxX, b.minZ, b.maxZ, 0, GROUND, 'floor');
    if (south) {
      // warm granite setts in broad diagonal bands
      const nx = 36, nz = 36, dx = (b.maxX - b.minX) / nx, dz = (b.maxZ - b.minZ) / nz, tone = [0xcfc7b8, 0xc4bcae, 0xd8d0c0], band = [0x9d968c, 0x8f8980];
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const s = (i + j * 2) % 17, hex = s < 3 ? band[s % 2] : s === 9 ? 0xd9b98a : tone[Math.floor(rng() * 3)];
        far.flat(b.minX + i * dx, b.minX + (i + 1) * dx, b.minZ + j * dz, b.minZ + (j + 1) * dz, Y0, C(hex));
      }
    } else {
      // long dark stone planks
      const nz = 64, dz = (b.maxZ - b.minZ) / nz, tone = [0x85807a, 0x77736d, 0x928c83, 0x6c6964];
      for (let j = 0; j < nz; j++) for (let x = b.minX, n = 0; x < b.maxX - 0.01; n++) {
        const x2 = Math.min(b.maxX, x + (n === 0 ? 2 + rng() * 6 : 7 + rng() * 5));
        far.flat(x, x2, b.minZ + j * dz, b.minZ + (j + 1) * dz, Y0, C(tone[(j * 3 + n) % 4])); x = x2;
      }
      for (let z = b.minZ + 12.9; z < b.maxZ - 6; z += 25.8) far.flat(b.minX + 1, b.maxX - 1, z, z + 0.18, Y1, C(0xc4a46c));
    }
    // drains along the sidewalk edges and an inlaid light line just inside them
    for (const [x0, x1, z0, z1] of [[b.minX + 0.5, b.maxX - 0.5, b.minZ + 0.5, b.minZ + 0.85], [b.minX + 0.5, b.maxX - 0.5, b.maxZ - 0.85, b.maxZ - 0.5], [b.minX + 0.5, b.minX + 0.85, b.minZ + 1, b.maxZ - 1], [b.maxX - 0.85, b.maxX - 0.5, b.minZ + 1, b.maxZ - 1]]) solid.flat(x0, x1, z0, z1, Y1, C(0x35373a));
    const i = 1.3;
    for (const [x0, x1, z0, z1] of [[b.minX + i, b.maxX - i, b.minZ + i, b.minZ + i + 0.1], [b.minX + i, b.maxX - i, b.maxZ - i - 0.1, b.maxZ - i], [b.minX + i, b.minX + i + 0.1, b.minZ + i + 0.1, b.maxZ - i - 0.1], [b.maxX - i - 0.1, b.maxX - i, b.minZ + i + 0.1, b.maxZ - i - 0.1]]) glow.flat(x0, x1, z0, z1, Y2, C(south ? 0xffc56a : 0xffdcaa, 0.5));
  }
  // light lines leading from the gate to the plaza and across the café court
  for (const x of [1259.6, 1272.4]) glow.flat(x - 0.08, x + 0.08, -40, -17, Y2, C(0xffc56a, 0.6));
  far.flat(1259.8, 1272.2, -42, -17, Y1, C(0xb5654a)); for (let z = -40; z < -18; z += 2.4) far.flat(1259.8, 1272.2, z, z + 0.3, Y2, C(0xd9c9ac));
  // plaza field: a calmer disc of rings round the fountain
  const { x, z } = FOUNTAIN;
  for (const [r0, r1, hex] of [[11.5, 12.6, 0x8f8980], [14.6, 15.2, 0xa9a297]]) for (let i = 0; i < 48; i++) {
    const a = i / 48 * Math.PI * 2, b = (i + 1) / 48 * Math.PI * 2, P = (t, r) => [x + Math.cos(t) * r, Y1, z + Math.sin(t) * r];
    const q = [P(a, r0), P(b, r0), P(b, r1), P(a, r1)];
    if (q.every(v => v[0] > PLAZA.x0 + 9 && v[0] < 1289)) far.quad(...q, C(hex), 0, 1, 0);
  }
}

function amphitheatre(K) {
  const { far, solid, glow, col, pool } = K;
  const A = AMPHI, depth = (A.x1 - A.x0) / A.tiers;
  const stone = [C(0xd3ccbd), C(0xc8c0b0)], wood = C(0xa2774e);
  for (let i = 0; i < A.tiers; i++) {
    const x1 = A.x1 - i * depth, x0 = x1 - depth, y = GROUND + (i + 1) * A.rise;
    far.box(x0, x1, GROUND, y, A.z0, A.z1, stone[i % 2]);
    col(x0, x1, A.z0, A.z1, GROUND, y, 'stair');
    // timber seat boards between the aisles, a light strip under the nosing
    const cuts = [A.z0, ...A.aisles.flatMap(z => [z - A.aisleW / 2, z + A.aisleW / 2]), A.z1];
    for (let k = 0; k < cuts.length; k += 2) {
      solid.box(x1 - 0.62, x1 - 0.02, y, y + 0.05, cuts[k] + 0.15, cuts[k + 1] - 0.15, wood);
      glow.box(x1 + 0.005, x1 + 0.04, y - 0.11, y - 0.07, cuts[k] + 0.15, cuts[k + 1] - 0.15, C(0xffc56a, 0.6));
    }
    for (const z of A.aisles) {                               // half-height step in front of each tier
      const a = x1, b = x1 + depth / 2, hy = y - A.rise / 2;
      solid.box(a, b, y - A.rise, hy, z - A.aisleW / 2, z + A.aisleW / 2, C(0xb9b1a2));
      col(a, b, z - A.aisleW / 2, z + A.aisleW / 2, GROUND, hy, 'stair');
    }
  }
  const top = GROUND + A.tiers * A.rise;
  far.box(A.x0 - 0.25, A.x0, GROUND, top + 1.0, A.z0, A.z1, C(0x8d877c));
  col(A.x0 - 0.25, A.x0, A.z0, A.z1, GROUND, top + 1.0, 'wall');
  pool((A.x0 + A.x1) / 2 + 3, (A.z0 + A.z1) / 2, 7, 15, 0xffc080, 0.3);
}

function fountain(K) {
  const { far, gloss, glow, water, jets, col, pool } = K;
  const { x, z, w, d } = FOUNTAIN, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, rim = 0.5;
  const stone = C(0xbdb6a8), top = 0.62;
  for (const [a, b, c, e] of [[x0, x1, z0, z0 + rim], [x0, x1, z1 - rim, z1], [x0, x0 + rim, z0 + rim, z1 - rim], [x1 - rim, x1, z0 + rim, z1 - rim]]) far.box(a, b, GROUND, top, c, e, stone);
  // water lit from inside: brightest mid-basin, fading to the walls (far twin on the floor of the basin)
  const nW = 6, nD = 4, iw = (w - 2 * rim) / nW, id = (d - 2 * rim) / nD;
  for (let i = 0; i < nW; i++) for (let j = 0; j < nD; j++) {
    const ax = x0 + rim + i * iw, az = z0 + rim + j * id, side = i === 0 || i === nW - 1 || j === 0 || j === nD - 1;
    lit_(water, side ? 0.55 : 1.25, () => water.flat(ax, ax + iw, az, az + id, top - 0.14, C(0x55b4cc)));
    lit_(far, side ? 0.5 : 1.1, () => far.flat(ax, ax + iw, az, az + id, GROUND + 0.05, C(0x4a9cb2)));
  }
  col(x0, x1, z0, z1, GROUND, 1.0, 'prop');
  for (const [a, b, c, e] of [[x0 + rim, x1 - rim, z0 + rim, z0 + rim + 0.08], [x0 + rim, x1 - rim, z1 - rim - 0.08, z1 - rim], [x0 + rim, x0 + rim + 0.08, z0 + rim, z1 - rim], [x1 - rim - 0.08, x1 - rim, z0 + rim, z1 - rim]]) glow.flat(a, b, c, e, top - 0.11, C(0x66d8ff, 0.7));
  // nozzles and jets: a centre plume, a ring, two rows of arcs (jets mesh is built around y = 0 = water level)
  const jet = (px, pz, h, r) => { jets.prism(px - x, pz - z, 0, h * 0.75, r, r * 0.55, 6, C(0xe9fbff), false); jets.prism(px - x, pz - z, h * 0.75, h, r * 0.55, r * 1.5, 6, C(0xffffff), false); };
  jet(x, z, 3.6, 0.16);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, px = x + Math.cos(a) * 3.4, pz = z + Math.sin(a) * 3.4; jet(px, pz, 1.7, 0.07); far.prism(px, pz, top - 0.16, top - 0.08, 0.22, 0.18, 6, C(0x70757a)); glow.prism(px, pz, top - 0.135, top - 0.12, 0.42, 0.42, 8, C(0x7fdcff, 0.55)); }
  for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) jet(x + s * 6.6, z + i * 2.1, 0.9 + (i & 1) * 0.35, 0.05);
  K.jetAt.set(x, top - 0.14, z);
  pool(x, z, 12, 9, 0x70d0ff, 0.35);
}

function cafeCourt(K) {
  const { far, solid, glow, lit, col, pool, asset, rng } = K;
  const cf = CAFE_COURT;
  // timber deck field
  for (let z = cf.z0 + 2, i = 0; z < cf.z1 - 2; z += 0.9, i++) far.flat(cf.x0 + 2, cf.x1 - 2, z, Math.min(cf.z1 - 2, z + 0.86), Y1, C([0x9b7350, 0x8c6746, 0xa87f58][i % 3]));
  const parasol = (x, z, hex) => {
    solid.prism(x, z, GROUND, 2.7, 0.05, 0.05, 6, C(0x5a5e63), false);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, b = (i + 1) / 8 * Math.PI * 2, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r], c = C(i % 2 ? hex : 0xf4efe4);
      far.tri([x, 2.95, z], P(a, 1.7, 2.35), P(b, 1.7, 2.35), c, Math.cos((a + b) / 2), 1, Math.sin((a + b) / 2));
      solid.tri([x, 2.9, z], P(a, 1.68, 2.33), P(b, 1.68, 2.33), c, 0, -1, 0);
      solid.quad(P(a, 1.7, 2.35), P(b, 1.7, 2.35), P(b, 1.7, 2.17), P(a, 1.7, 2.17), c, Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2));
    }
  };
  const HUES = [0xe2533f, 0x2f8f86, 0xf2a51c, 0x3c5a9a];
  let n = 0;
  for (const x of [1359, 1366.5, 1383, 1389.5]) for (const z of [-76, -67, -54]) {
    parasol(x, z, HUES[n++ % 4]);
    for (const s of [-1, 1]) asset('cafeSet', x + s * 0.95, Y1, z, { ry: s > 0 ? 0 : Math.PI, s: 1.05 });
    col(x - 1.45, x + 1.45, z - 0.95, z + 0.95, GROUND, 1.0, 'prop');
    pool(x, z, 3, 3, 0xffc47a, 0.45);
    lit.prism(x, z, 2.12, 2.2, 0.16, 0.16, 8, C(0xffe0b0, 0.85));
  }
  // festoon lights strung across the court
  for (const x of [1362.7, 1370.7, 1379, 1386.2]) {
    for (const z of [-79, -50]) { solid.prism(x, z, GROUND, 3.9, 0.05, 0.05, 5, C(0x3a3d41), false); col(x - 0.08, x + 0.08, z - 0.08, z + 0.08, GROUND, 3, 'prop'); }
    let prev = [x, 3.9, -79];
    for (let i = 1; i <= 24; i++) {
      const t = i / 24, p = [x, 3.9 - Math.sin(t * Math.PI) * 0.55, -79 + 29 * t];
      solid.beam(prev, p, 0.025, C(0x2b2d30)); prev = p;
      lit.shaded(x - 0.055, x + 0.055, p[1] - 0.14, p[1] - 0.03, p[2] - 0.055, p[2] + 0.055, C(0xffe2ac, 1.1));
    }
    for (const z of [-72, -64.5, -57]) pool(x, z, 4.4, 4.4, 0xffbe70, 0.32);
  }
  // modern sculpture: interlocking tilted rings on a plinth
  const x = 1374.5, z = -64;
  far.prism(x, z, GROUND, 0.75, 2.1, 1.9, 12, C(0x34363a));
  glow.prism(x, z, 0.75, 0.8, 1.5, 1.5, 12, C(0xffd9a6, 0.4));
  const ring = (cy, R, tilt, spin, hex) => {
    const P = (i) => {
      const a = i / 28 * Math.PI * 2, u = Math.cos(a) * R, v = Math.sin(a) * R, y = v * Math.cos(tilt), w = v * Math.sin(tilt);
      return [x + u * Math.cos(spin) - w * Math.sin(spin), cy + y, z + u * Math.sin(spin) + w * Math.cos(spin)];
    };
    for (let i = 0; i < 28; i++) far.beam(P(i), P(i + 1), 0.3, C(hex));
  };
  ring(2.9, 2.0, 0.25, 0.3, 0xd9402f); ring(3.5, 1.5, 0.9, 1.7, 0xc9a25a); ring(4.2, 1.0, -0.5, 2.6, 0xdfe4e8);
  col(x - 2.1, x + 2.1, z - 2.1, z + 2.1, GROUND, 2.0, 'prop');
  pool(x, z, 4.5, 4.5, 0xffb870, 0.5);
}

function waterCourt(K) {
  const { far, gloss, water, glow, col, pool, asset } = K;
  const x0 = 1249, x1 = 1281, z0 = -196, z1 = -176, sx0 = 1263.2, sx1 = 1266.8;   // stepping-stone walk down the middle
  const edge = C(0x2b2a28);
  for (const [a, b] of [[x0, sx0], [sx1, x1]]) {
    lit_(far, 0.2, () => far.flat(a, b, z0, z1, GROUND + 0.04, C(0x35716c)));
    lit_(water, 0.22, () => water.flat(a, b, z0, z1, GROUND + 0.11, C(0x3f8a82)));
    for (const [c, d, e, f] of [[a, b, z0 - 0.3, z0], [a, b, z1, z1 + 0.3], [a - 0.3, a, z0 - 0.3, z1 + 0.3], [b, b + 0.3, z0 - 0.3, z1 + 0.3]]) far.box(c, d, GROUND, GROUND + 0.24, e, f, edge);
    glow.flat(a, b, z1 - 0.12, z1 - 0.04, GROUND + 0.15, C(0xffd9a0, 0.55)); glow.flat(a, b, z0 + 0.04, z0 + 0.12, GROUND + 0.15, C(0xffd9a0, 0.55));
    col(a, b, z0, z1, GROUND, 0.95, 'prop');
  }
  lit_(far, 0.2, () => far.flat(sx0 + 0.3, sx1 - 0.3, z0, z1, GROUND + 0.04, C(0x35716c)));
  lit_(water, 0.22, () => water.flat(sx0 + 0.3, sx1 - 0.3, z0, z1, GROUND + 0.09, C(0x3f8a82)));
  for (let z = z1 - 0.2, i = 0; z > z0 + 1; z -= 1.55, i++) {
    const w = 1.25 + (i % 3) * 0.15, x = 1265 + ((i % 2) - 0.5) * 0.35;
    far.box(x - w, x + w, GROUND, GROUND + 0.16, z - 1.25, z, C(i % 2 ? 0x8e8a82 : 0x9a968d));
  }
  for (const [x, z, kind] of [[1253, -201, 'birch'], [1260, -201.5, 'birch'], [1271, -201, 'maple'], [1278, -201.5, 'birch'], [1242, -193, 'maple'], [1242, -181, 'birch'], [1285, -181, 'maple'], [1284.5, -195, 'birch']]) {
    asset(kind, x, GROUND, z, { h: 6.2, tint: kind === 'maple' ? 0xc4663a : 0x9cb45a });
    col(x - 0.25, x + 0.25, z - 0.25, z + 0.25, GROUND, 3, 'prop');
  }
  // trees standing on round islands in the pool
  for (const [x, z] of [[1254, -186], [1275, -183], [1272, -191]]) { far.prism(x, z, GROUND, GROUND + 0.3, 1.3, 1.3, 12, edge); asset('broadB', x, GROUND + 0.3, z, { h: 5, tint: 0x86a64c }); pool(x, z, 3, 3, 0xffc880, 0.5); }
  pool(1265, -186, 12, 10, 0xffc890, 0.22);
}

function diamondCourt(K) {
  const { far, solid, glow, col, asset, pool } = K;
  const d = PAVILIONS.find(p => p.id === 'DIAMOND'), cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, c = DIAMOND_COURT;
  const clip = (x, z) => [Math.min(c.x1, Math.max(c.x0, x)), Math.min(c.z1, Math.max(c.z0, z))];
  // rays from the atrium: alternate stone wedges, thin light seams
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2, b = (i + 1) / 32 * Math.PI * 2;
    const P = (t, r) => { const [x, z] = clip(cx + Math.cos(t) * r, cz + Math.sin(t) * r); return [x, Y1, z]; };
    far.quad(P(a, 13.5), P(a, 27), P(b, 27), P(b, 13.5), C(i % 2 ? 0xb4b3b0 : 0x5e5f63), 0, 1, 0);
    if (i % 4 === 0) { const [x, z] = clip(cx + Math.cos(a) * 23, cz + Math.sin(a) * 23), [u, v] = clip(cx + Math.cos(a) * 14.5, cz + Math.sin(a) * 14.5); glow.quad([u - 0.05, Y2, v - 0.05], [x - 0.05, Y2, z - 0.05], [x + 0.05, Y2, z + 0.05], [u + 0.05, Y2, v + 0.05], C(0x9fdcff, 0.5), 0, 1, 0); }
  }
  for (const [x, z] of [[1358, -199], [1394, -199], [1394.5, -181], [1394, -164.5]]) { asset('lampPark', x, GROUND, z, { h: 4.2, pool: false }); col(x - 0.2, x + 0.2, z - 0.2, z + 0.2, GROUND, 3, 'prop'); pool(x, z, 4, 4, 0xffd9a0, 0.6); }
}

/** planting beds, street-side trees, benches and lamps along the alleys and the plaza */
function planting(K) {
  const { far, solid, glow, col, asset, pool, rng } = K;
  const bed = (x0, x1, z0, z1, tree, tint) => {
    far.box(x0, x1, GROUND, GROUND + 0.42, z0, z1, C(0x8d877c));
    solid.flat(x0 + 0.15, x1 - 0.15, z0 + 0.15, z1 - 0.15, GROUND + 0.455, C(0x4d5a2e));
    glow.box(x0 + 0.1, x1 - 0.1, GROUND + 0.06, GROUND + 0.1, z1 + 0.005, z1 + 0.03, C(0xffc56a, 0.55));
    col(x0, x1, z0, z1, GROUND, GROUND + 0.9, 'prop');
    for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.85) for (let z = z0 + 0.5; z < z1 - 0.3; z += 0.85) asset(rng() < 0.6 ? 'grassTall' : ['flowerA', 'flowerB', 'flowerC'][Math.floor(rng() * 3)], x, GROUND + 0.42, z, { s: 1 + rng() * 0.5, ry: rng() * 6 });
    if (tree) { asset(tree, (x0 + x1) / 2, GROUND + 0.4, (z0 + z1) / 2, { h: 6.4, tint, ry: rng() * 6 }); pool((x0 + x1) / 2, (z0 + z1) / 2, 3.2, 3.2, 0xffc270, 0.4); }
  };
  const bench = (x, z, ry) => { asset('bench', x, GROUND, z, { ry, s: 1.5 }); const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = 0.9 * c + 0.4 * s, hz = 0.9 * s + 0.4 * c; col(x - hx, x + hx, z - hz, z + hz, GROUND, 1.0, 'prop'); };
  const lamp = (x, z) => { asset('lampPark', x, GROUND, z, { h: 4.4, pool: false }); col(x - 0.18, x + 0.18, z - 0.18, z + 0.18, GROUND, 3, 'prop'); pool(x, z, 4, 4, 0xffd29a, 0.6); };
  // plaza
  for (const [x, z] of [[1281, -79], [1281, -45], [1249, -45]]) { bed(x - 2, x + 2, z - 2, z + 2, 'broadA', 0x86a84a); bench(x, z + 2.6, 0); }
  bed(1281.5, 1285.5, -76, -72, null); bed(1281.5, 1285.5, -54, -50, null);
  for (const [x, z] of [[1249, -79], [1256, -74], [1278, -74], [1256, -50], [1278, -50], [1286, -41]]) lamp(x, z);
  for (const z of [-66, -58]) bench(1280.5, z, -Math.PI / 2);
  // gate approach
  for (const z of [-24, -33]) for (const x of [1259.3, 1272.7]) lamp(x, z);
  // south verge along the arterial and the outer edges: rows of trees
  for (const x of [1216, 1225, 1234, 1294, 1304, 1331, 1340, 1362, 1371, 1392, 1402, 1412]) { asset('maple', x, GROUND, -16.9, { h: 5.4, tint: x % 2 ? 0x9bbd55 : 0xd9a040 }); col(x - 0.2, x + 0.2, -17.1, -16.7, GROUND, 3, 'prop'); }
  for (const z of [-99, -68, -58, -33]) { asset('birch', 1422.8, GROUND, z, { h: 6, tint: 0xa6b84e }); col(1422.6, 1423, z - 0.2, z + 0.2, GROUND, 3, 'prop'); }
  // café court edges
  bed(1352, 1355, -76, -72, null); bed(1352, 1355, -58, -54, null);
  bed(1371, 1378, -46.6, -44.6, null); bed(1393, 1395.5, -73, -69, 'birch', 0xd9b042); bed(1393, 1395.5, -60, -56, 'birch', 0xd9b042);
  // lamps in the wider alleys (at one side, never mid-way)
  for (const [x, z] of [[1239.6, -103], [1291.6, -107], [1381.5, -103], [1239.6, -35], [1353.2, -33], [1384, -36], [1239.6, -215], [1285, -212], [1353.2, -215], [1395, -214], [1239.6, -140], [1381, -140], [1239.6, -171]]) lamp(x, z);
}
