// Ground and open spaces: paving of the two car-free pieces, the south piazza (round pattern about the flush dry-deck fountain, light columns,
// two big trees, a small dining court), the lanes' stone runners, the entrance plaza at the south-east corner with its own small circle, the
// west plaza with its kiosk, the two planted forecourts, the two crossings, the 3.3 street, forecourt, shade lane and pocket park, the north axis,
// the north court with its pool and diamond forecourt, then street trees along the outer edges and lamps wherever nothing is in the way.
import { PIECES, ZONES, PLAZA, FOUNTAIN, DINING_COURT, WEST_PLAZA, SOUTH_GREEN, NORTH_COURT, POOL, CAFE_CORNER, HUB_PLAZA, POCKET_PARK, SHADE_LANE, CROSSINGS,
  NORTH_GREEN,
  LANES, TOTEMS, ENTRY_WATER, ENTRANCE, PAVILIONS, DECKS, LIGHT_BOLLARDS, PLAZA_TREES, PROMENADE_TREES, S7_STEPS, SLABS, ROUTES, LG_PORTALS, CANOPY, WEST_LANE, AXIS, GROUND } from './layout.js';
import { polyOf, laneQuad, polyHit, rectPoly } from './poly.js';
import * as THREE from 'three';
import { mulberry32 } from '../../../core/rng.js';
import { C, lit_ } from './geo.js';
import { LANE_QUADS, STAIR_QUADS, DOORS, insideAny, inRect, nearAny, polyDist } from './common.js';
import { destSign, shopSign } from './signs.js';
import { getRoadQuery } from '../../../plan/roadQuery.js';

// paving layers, >= 0.035 apart: base 0.18, overlays 0.215, inlaid lines 0.25
const Y0 = GROUND, Y1 = GROUND + 0.035, Y2 = GROUND + 0.07, Y3 = GROUND + 0.105;
const WOOD = [0x9b7350, 0x8c6746, 0xa87f58];

export const SETT_TILE = 8;                             // metres covered by one repeat of the sett texture
/** light grey, blue-grey and pinkish small setts in staggered rows running north-south; own seed, no Math.random */
export function makeSettTexture() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rng = mulberry32(0x5e77), ROWS = 24, rw = S / ROWS, LEN = S / 10;
  const TONES = ['#d3d0ca', '#c8c6c1', '#d9d6cf', '#aab1ba', '#b6bcc3', '#d6c0ba', '#cdb5b0', '#c4bfb8'];
  g.fillStyle = '#8f8b85'; g.fillRect(0, 0, S, S);
  for (let r = 0; r < ROWS; r++) {
    const off = (r % 2) * LEN / 2 + (r % 3) * 5;
    for (let k = 0; k < 10; k++) {
      g.fillStyle = TONES[Math.floor(rng() * TONES.length)];
      const y = (off + k * LEN) % S;
      g.fillRect(r * rw + 0.7, y + 0.7, rw - 1.4, LEN - 1.4);
      if (y + LEN > S) g.fillRect(r * rw + 0.7, y - S + 0.7, rw - 1.4, LEN - 1.4);        // wraps round
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  return tex;
}

export function buildPlaza(K) {
  paving(K); piazzaRound(K); runners(K); entrance(K); entryWater(K); fountain(K); southPlaza(K); avenue(K); westPlaza(K); mallNorth(K); greenBelt(K); northGreen(K);
  CROSSINGS.forEach((c) => crossing(K, c)); quarter33(K); pocketPark(K); northAxis(K); northCourt(K); diamondCourt(K); streetEdges(K); planting(K);
}

// the two citywalks stay free when walked as straight lines from point to point (they cut some corners)
const ROUTE_QUADS = ROUTES.flatMap(r => r.pts.slice(1).map((q, i) => laneQuad(r.pts[i], q, 0.8)));
// the fountain piazza with S7's steps stays open: only what the layout puts there
const KEEP = [PLAZA, S7_STEPS, { x0: 1388, x1: 1396, z0: -106, z1: -94 }];             // the last: the foot of the escalators between the wings of S8
/** is (x,z) free for an object of radius r: not in a volume, lane, stair, under a deck, before a shop door or on a fitting */
const clear = (x, z, r = 0.6) => !insideAny(x, z, r) && !nearAny(LANE_QUADS, x, z, r) && !nearAny(STAIR_QUADS, x, z, r) && !nearAny(ROUTE_QUADS, x, z, r) && !DECKS.some(q => inRect(x, z, q, r)) && !SLABS.some(q => polyDist(x, z, q.poly) <= r)
  && !DOORS.some(([u, v]) => Math.hypot(x - u, z - v) < r + 1) && !TOTEMS.some(t => Math.hypot(x - t.at[0], z - t.at[1]) < r + 0.8)
  && !KEEP.some(q => inRect(x, z, q, r)) && !LG_PORTALS.some(q => inRect(x, z, q, r + 0.6)) && !CANOPY.cols.some(([u, v]) => Math.hypot(x - u, z - v) < r + 0.6) && ![...LIGHT_BOLLARDS, ...PLAZA_TREES, ...PROMENADE_TREES].some(([u, v]) => Math.hypot(x - u, z - v) < r + 1.5);
/** the open entrance plaza of the south-east corner and the promenade from it into the piazza, along the walls of S9C / S11C and S10W / S10 */
const ENTRY = [[1378.2, -50], [1394, -50], [1394, -43.2], [1412.2, -39.8], [1419.2, -64], [1423.4, -64], [1423.4, -16.9], [1376.6, -16.9], [1378.4, -28.4]];
const inEntry = (x, z) => ENTRY.reduce((c, a, i) => { const b = ENTRY[(i + 1) % ENTRY.length]; return (a[1] > z) !== (b[1] > z) && x < a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) ? !c : c; }, false);
/** keeps the views open: fountain -> S7's door, and from the court's west side over the pool to the diamond */
function inSight(x, z, r) {
  const s7 = PAVILIONS.find(p => p.skin === 'cube');
  const t = (x - FOUNTAIN.x) / (s7.x1 - FOUNTAIN.x);
  if (t > 0 && t < 1 && z > FOUNTAIN.z + (s7.z0 - FOUNTAIN.z) * t - r && z < FOUNTAIN.z + (s7.z1 - FOUNTAIN.z) * t + r) return true;
  return x > NORTH_COURT.x0 - 6 && x < POOL.x1 + 6 && Math.abs(z - (POOL.z0 + POOL.z1) / 2) < 10 + r;
}
const fur = (K) => ({
  lamp(x, z) { if (!clear(x, z, 0.4) || inEntry(x, z) || DECKS.some(d => x > d.x0 - 0.8 && x < d.x1 + 0.8 && z > d.z0 - 0.8 && z < d.z1 + 0.8)) return; K.asset('lampPark', x, GROUND, z, { h: 4.4, pool: false }); K.col(x - 0.18, x + 0.18, z - 0.18, z + 0.18, GROUND, 3, 'prop'); K.pool(x, z, 4, 4, 0xffd29a, 0.6); },
  tree(kind, x, z, h, tint) { if (!clear(x, z, 1) || inSight(x, z, 2.4) || inEntry(x, z)) return; K.asset(kind, x, GROUND, z, { h, tint, ry: K.rng() * 6 }); K.col(x - 0.22, x + 0.22, z - 0.22, z + 0.22, GROUND, 3, 'prop'); K.pool(x, z, 3, 3, 0xffc270, 0.4); },
  bench(x, z, ry) { K.asset('bench', x, GROUND, z, { ry, s: 1.5 }); const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = 0.9 * c + 0.4 * s, hz = 0.9 * s + 0.4 * c; K.col(x - hx, x + hx, z - hz, z + hz, GROUND, 1.0, 'prop'); },
  bed(x0, x1, z0, z1, tree, tint) {
    const { far, solid, glow, col, rng, asset, pool } = K;
    far.box(x0, x1, GROUND, GROUND + 0.42, z0, z1, C(0x8d877c));
    solid.flat(x0 + 0.15, x1 - 0.15, z0 + 0.15, z1 - 0.15, GROUND + 0.455, C(0x4d5a2e));
    glow.box(x0 + 0.1, x1 - 0.1, GROUND + 0.06, GROUND + 0.1, z1 + 0.005, z1 + 0.03, C(0xffc56a, 0.55));
    col(x0, x1, z0, z1, GROUND, GROUND + 0.9, 'prop');
    for (let x = x0 + 0.6; x < x1 - 0.3; x += 1.6) for (let z = z0 + 0.6; z < z1 - 0.3; z += 1.3) asset(rng() < 0.6 ? 'grassTall' : ['flowerA', 'flowerB', 'flowerC'][Math.floor(rng() * 3)], x, GROUND + 0.42, z, { s: 1 + rng() * 0.5, ry: rng() * 6 });
    if (tree) { asset(tree, (x0 + x1) / 2, GROUND + 0.4, (z0 + z1) / 2, { h: 6.4, tint, ry: rng() * 6 }); pool((x0 + x1) / 2, (z0 + z1) / 2, 3.2, 3.2, 0xffc270, 0.4); }
  },
  parasol(x, z, hex) {
    const { far, solid, lit, col, pool, asset } = K;
    solid.prism(x, z, GROUND, 2.7, 0.05, 0.05, 6, C(0x5a5e63), false);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, b = (i + 1) / 8 * Math.PI * 2, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r], c = C(i % 2 ? hex : 0xf4efe4);
      far.tri([x, 2.95, z], P(a, 1.7, 2.35), P(b, 1.7, 2.35), c, Math.cos((a + b) / 2), 1, Math.sin((a + b) / 2));
      solid.tri([x, 2.9, z], P(a, 1.68, 2.33), P(b, 1.68, 2.33), c, 0, -1, 0);
      solid.quad(P(a, 1.7, 2.35), P(b, 1.7, 2.35), P(b, 1.7, 2.17), P(a, 1.7, 2.17), c, Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2));
    }
    for (const s of [-1, 1]) asset('cafeSet', x + s * 0.95, Y1, z, { ry: s > 0 ? 0 : Math.PI, s: 1.05 });
    col(x - 1.45, x + 1.45, z - 0.85, z + 0.85, GROUND, 1.0, 'prop');
    pool(x, z, 3, 3, 0xffc47a, 0.45);
    lit.prism(x, z, 2.12, 2.2, 0.16, 0.16, 8, C(0xffe0b0, 0.85));
  },
});
const HUES = [0xe2533f, 0x2f8f86, 0xf2a51c, 0x3c5a9a];
/** tiles of roughly w x d over a rectangle, colour from f(i, j) */
function tiles(far, x0, x1, z0, z1, w, d, y, f, gap = 0) {
  const nx = Math.max(1, Math.round((x1 - x0) / w)), nz = Math.max(1, Math.round((z1 - z0) / d)), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) far.flat(x0 + i * dx, x0 + (i + 1) * dx - gap, z0 + j * dz, z0 + (j + 1) * dz - gap, y, C(f(i, j)));
}
/** flat convex polygon [[x,z]...] */
function fan(g, pts, y, col_) { for (let i = 1; i < pts.length - 1; i++) g.tri([pts[0][0], y, pts[0][1]], [pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], col_, 0, 1, 0); }
/** a rectangle wholly under one volume needs no paving */
const hidden = (x0, x1, z0, z1) => PAVILIONS.some(p => { const P = polyOf(p); return polyDist(x0, z0, P) === 0 && polyDist(x1, z0, P) === 0 && polyDist(x1, z1, P) === 0 && polyDist(x0, z1, P) === 0; });
const mid_ = (r) => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
/** base paving of a zone: tiles, leaving out what a volume or another pattern covers */
function base(far, r, w, d, f, skip = [], y = Y0) {
  const nx = Math.max(1, Math.round((r.x1 - r.x0) / w)), nz = Math.max(1, Math.round((r.z1 - r.z0) / d)), dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
    if (hidden(x0, x1, z0, z1) || skip.some(q => x0 >= q.x0 - 0.01 && x1 <= q.x1 + 0.01 && z0 >= q.z0 - 0.01 && z1 <= q.z1 + 0.01)) continue;
    far.flat(x0, x1, z0, z1, y, C(f(i, j)));
  }
}

function paving(K) {
  const { far, solid, col, rng } = K;
  for (const z of Object.values(PIECES)) {
    col(z.x0, z.x1, z.z0, z.z1, 0, GROUND, 'floor');
    for (const [x0, x1, z0, z1] of [[z.x0 + 0.5, z.x1 - 0.5, z.z0 + 0.5, z.z0 + 0.85], [z.x0 + 0.5, z.x1 - 0.5, z.z1 - 0.85, z.z1 - 0.5], [z.x0 + 0.5, z.x0 + 0.85, z.z0 + 1, z.z1 - 1], [z.x1 - 0.85, z.x1 - 0.5, z.z0 + 1, z.z1 - 1]]) solid.flat(x0, x1, z0, z1, Y2 + 0.035, C(0x35373a));
  }
  // west: broad pale stone; south: grey-beige granite setts in long bands; 3.3: concrete slabs; north: long dark planks
  const W = ZONES.west, S = ZONES.south, F = ZONES.fashion, N = ZONES.north;
  base(far, W, 4.8, 4.8, (i, j) => [0xd4d0c6, 0xcbc6bb, 0xdcd8ce][(i * 7 + j * 3) % 3], [WEST_PLAZA]);
  // the piazza: small staggered setts drawn in a texture (two triangles) over the whole PLAZA, on under its walks; broad plain bands round it
  const P = { x0: S7_STEPS.x1, x1: 1394, z0: PLAZA.z0 - 3.4, z1: PLAZA.z1 + 4.4 }, T = SETT_TILE;
  K.setts.quad([P.x0, Y0, P.z0], [P.x1, Y0, P.z0], [P.x1, Y0, P.z1], [P.x0, Y0, P.z1], C(0xffffff), 0, 1, 0, [P.x0 / T, -P.z0 / T, P.x1 / T, -P.z1 / T]);
  const SETT = [0xbdb8b0, 0xb4b1ac, 0xc4bdb4, 0xaeadab, 0xc0b4ac];
  const setts = (x0, x1, z0, z1) => { for (let x = x0, i = 0; x < x1 - 0.05; x += 2.2, i++) for (let z = z0 - (i % 3) * 4.3, j = 0; z < z1 - 0.05; z += 13, j++) { const za = Math.max(z0, z), zb = Math.min(z1, z + 12.97), xb = Math.min(x1, x + 2.18); if (zb - za > 0.05 && !hidden(x, xb, za, zb)) far.flat(x, xb, za, zb, Y0, C(SETT[(i * 3 + j) % 5])); } };
  setts(S.x0, P.x0, S.z0, S.z1); setts(P.x1, S.x1, S.z0, S.z1); setts(P.x0, P.x1, S.z0, P.z0); setts(P.x0, P.x1, P.z1, S.z1);
  base(far, F, 6.2, 3.2, (i, j) => [0x9b9a97, 0x8c8b89, 0xa8a6a0, 0x93918c][(i * 3 + j * 5) % 4]);
  base(far, N, 9.4, 2.2, (i, j) => [0x85807a, 0x77736d, 0x928c83, 0x6c6964][(j * 3 + i + (j % 3)) % 4]);
}

/** flat ring sector pieces about (cx, cz): r0..r1 in n parts, colour from f(i) */
function ring(g, cx, cz, r0, r1, n, y, f) {
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, P = (t, r) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
    g.quad(P(a, r0), P(a, r1), P(b, r1), P(b, r0), f(i), 0, 1, 0);
  }
}
/** the round piazza of the plan: rings of stone about the fountain's square, a fine line of light, spokes of darker stone outside */
function piazzaRound(K) {
  const { far, glow } = K, { x, z, w } = FOUNTAIN, inner = Math.hypot(w / 2 + 0.3, w / 2 + 0.3);
  ring(far, x, z, inner, inner + 0.7, 64, Y1, (i) => C(i % 2 ? 0x5d5f63 : 0x66686c));
  ring(far, x, z, inner + 0.7, inner + 1.35, 64, Y1, (i) => C([0xe6e0d4, 0xdcd5c8, 0xece7dc][i % 3]));
  ring(far, x, z, inner + 1.35, inner + 1.55, 64, Y1, () => C(0x4a4c50));
  ring(glow, x, z, inner + 0.66, inner + 0.74, 64, Y2, () => C(0xffd9a0, 0.55));
  // the four segments between the wet square and the inner ring
  const h = w / 2 + 0.25, n = 16;
  for (let side = 0; side < 4; side++) {
    const c = Math.cos(side * Math.PI / 2), s = Math.sin(side * Math.PI / 2), P = (u, v) => [x + u * c - v * s, Y1, z + u * s + v * c];
    const arc = (k) => { const v = -h + 2 * h * k / n; return [Math.sqrt(inner * inner - v * v), v]; };
    for (let k = 0; k < n; k++) { const [u0, v0] = arc(k), [u1, v1] = arc(k + 1); far.quad(P(h, v0), P(u0, v0), P(u1, v1), P(h, v1), C(k % 2 ? 0xb9b2a6 : 0xc6bfb2), 0, 1, 0); }
  }
}

/** every walking line of the south piece is paved differently: pale runners with joints down the north-south ways, fine granite edges and
 *  cross bars on the lanes running east-west (at another height: they cross the runners). Paint only */
function runners(K) {
  const { far } = K;
  const along = (a, b) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); return [len, (v) => [a[0] + (b[0] - a[0]) * v / len, a[1] + (b[1] - a[1]) * v / len]]; };
  for (const [id, half] of [['spine', 1.5], ['midNorth', 0.9], ['diagonal', 2], ['eastNorth', 0.9], ['eastMid', 0.7], ['s9Gap', 0.8], ['s11Gap', 1.3], ['westStreet', 1.8]]) {
    const l = LANES.find(q => q.id === id);
    for (let i = 1; i < l.pts.length; i++) {
      const [len, q] = along(l.pts[i - 1], l.pts[i]);
      fan(far, laneQuad(l.pts[i - 1], l.pts[i], half), Y1, C(id === 'westStreet' ? 0xb9b4ab : 0xd3c6ae));
      for (let u = 1.5; u < len - 0.5; u += 3.6) fan(far, laneQuad(q(u), q(u + 0.25), half), Y2, C(0x9d8f78));
    }
  }
  for (const id of ['lane1', 'lane2', 'lane3', 'lane4', 'lane5', 'eastLane']) {
    const l = LANES.find(q => q.id === id);
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], [len, q] = along(a, b), nx = -(b[1] - a[1]) / len * (l.half - 0.25), nz = (b[0] - a[0]) / len * (l.half - 0.25);
      for (const s of [-1, 1]) fan(far, laneQuad([a[0] + nx * s, a[1] + nz * s], [b[0] + nx * s, b[1] + nz * s], 0.14), Y3, C(0x6e6a64));
      for (let u = 2; u < len - 1; u += 4.4) fan(far, laneQuad(q(u), q(u + 0.5), l.half - 0.4), Y3, C(0xcfc3ad));
    }
  }
}

/** the entrance: light grey setts with warm bands running along the diagonal, and a small paving circle where the three ways meet */
function entrance(K) {
  const { far, glow, pool } = K;
  const [a, b] = [[1388, -18], [1380, -59.6]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
  const at = (u, v) => [a[0] + tx * u - tz * v, a[1] + tz * u + tx * v], D = 1.5, grey = [0xcbcbc8, 0xd5d5d1, 0xc2c3c1], warm = [0xc6b095, 0xb7a085];
  const O = { x: ENTRANCE.x - 0.6, z: ENTRANCE.z + 8 }, R = 3.6;
  for (let i = -16; i < 26; i++) for (let j = -26; j < 28; j++) {
    const u0 = i * D, v0 = j * D, q = [at(u0, v0), at(u0 + D - 0.05, v0), at(u0 + D - 0.05, v0 + D - 0.05), at(u0, v0 + D - 0.05)];
    if (!q.every(p => inEntry(...p)) || q.some(p => Math.hypot(p[0] - O.x, p[1] - O.z) < R + 0.05)) continue;
    const band = (j + 30) % 3 === 0 && (i + j * 5 + 200) % 11 > 1;
    fan(far, q, Y1, C(band ? warm[(i + 200) % 2] : grey[(i * 2 + j * 7 + 500) % 3]));
  }
  ring(far, O.x, O.z, 0, 1.1, 32, Y1, () => C(0xb7a085));
  ring(far, O.x, O.z, 1.1, 2.6, 32, Y1, (i) => C(i % 2 ? 0xe4ded2 : 0xd7d0c3));
  ring(far, O.x, O.z, 2.6, 3.15, 32, Y1, (i) => C(i % 2 ? 0x5d5f63 : 0x66686c));
  ring(far, O.x, O.z, 3.15, R, 32, Y1, () => C(0xe9e4da));
  ring(glow, O.x, O.z, 1.08, 1.16, 32, Y2, () => C(0xffd9a0, 0.7));
  pool(O.x, O.z, 6, 6, 0xffd0a0, 0.45);
  for (const u of [14, 26]) { const [x, z] = at(u, 0); pool(x, z, 4, 4, 0xffd0a0, 0.3); }
}

/** low dark basin crowded with thin stems carrying small glass spheres */
function entryWater(K) {
  const { far, solid, lit, water, glow, col, pool, rng } = K, w = ENTRY_WATER;
  far.box(w.x0, w.x1, GROUND, GROUND + 0.22, w.z0, w.z1, C(0x24272c));
  water.flat(w.x0 + 0.15, w.x1 - 0.15, w.z0 + 0.15, w.z1 - 0.15, GROUND + 0.26, C(0x22404a));
  glow.box(w.x0 + 0.2, w.x1 - 0.2, GROUND + 0.04, GROUND + 0.08, w.z1 + 0.005, w.z1 + 0.03, C(0xbfe8ff, 0.6));
  for (let x = w.x0 + 0.45, i = 0; x < w.x1 - 0.3; x += 0.5, i++) for (let z = w.z0 + 0.4 + (i % 2) * 0.22; z < w.z1 - 0.3; z += 0.5) {
    const px = x + (rng() - 0.5) * 0.2, pz = z + (rng() - 0.5) * 0.2, h = 0.75 + rng() * 0.55, r = 0.08 + rng() * 0.05, y = GROUND + h;
    solid.prism(px, pz, GROUND + 0.22, y, 0.015, 0.012, 3, C(0xa9adb2), false);
    lit.prism(px, pz, y, y + r, r * 0.35, r, 5, C(0xaebfca, 0.8), false); lit.prism(px, pz, y + r, y + r * 2, r, r * 0.3, 5, C(0xe8f2f8, 0.8), true);
  }
  col(w.x0, w.x1, w.z0, w.z1, GROUND, 1.3, 'prop');
  pool((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2, 6, 3.5, 0xcfe8ff, 0.5);
}

/** flush dry-deck fountain: a slightly darker wet field in the paving, round grates and rows of low and middle jets; nothing to bump into */
function fountain(K) {
  const { far, gloss, glow, solid, jets, pool } = K;
  const { x, z, w, d } = FOUNTAIN, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  for (let a = x0, i = 0; a < x1 - 0.05; a += w / 5, i++) for (let b = z0, j = 0; b < z1 - 0.05; b += d / 4, j++)
    gloss.flat(a, a + w / 5 - 0.02, b, b + d / 4 - 0.02, Y1, C([0x6a675f, 0x716d65, 0x63615a][(i + j * 2) % 3]));
  far.flat(x0 - 0.25, x1 + 0.25, z0 - 0.25, z1 + 0.25, Y1 - 0.02, C(0x8a857b));
  for (const zz of [z0 + 0.3, z1 - 0.3]) solid.flat(x0 + 0.4, x1 - 0.4, zz - 0.07, zz + 0.07, Y2, C(0x2a2c2e));       // drain slots
  // jets mesh is built around y = 0 = paving level, position jetAt
  const jet = (px, pz, h, r) => { jets.prism(px - x, pz - z, 0, h * 0.72, r, r * 0.6, 5, C(0xe9fbff), false); jets.prism(px - x, pz - z, h * 0.72, h, r * 0.6, r * 1.7, 5, C(0xffffff), false); };
  const disc = (px, pz, r, y, c, g) => { for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, b = (k + 1) / 8 * Math.PI * 2; g.tri([px, y, pz], [px + Math.cos(a) * r, y, pz + Math.sin(a) * r], [px + Math.cos(b) * r, y, pz + Math.sin(b) * r], c, 0, 1, 0); } };
  for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) {
    const px = x0 + 1.7 + i * (w - 3.4) / 4, pz = z0 + 1.1 + j * (d - 2.2) / 6;
    const h = 0.5 + 1.5 * Math.max(0, 1 - Math.hypot((i - 2) / 2.6, (j - 3) / 3.4)) * ((i + j) % 2 ? 0.75 : 1);
    jet(px, pz, h, 0.072);
    disc(px, pz, 0.2, Y2, C(0x3a3e42), solid);
    disc(px, pz, 0.075, Y2 + 0.035, C(0x9fe0ff, 0.7), glow);
    pool(px, pz, 0.65, 0.65, 0x8fdcff, 0.55);
  }
  K.jetAt.set(x, Y2, z);
  pool(x, z, 9, 8, 0x70d0ff, 0.22);
}

/** the plaza's furniture: two rows of tall light columns, one big tree on a round seat at each side of S7, café tables behind low hedges */
function southPlaza(K) {
  const { far, solid, glow, col, pool, asset, rng } = K, d = DINING_COURT;
  const bronze = C(0x3a3027);
  for (const [x, z] of LIGHT_BOLLARDS) {
    far.box(x - 0.13, x + 0.13, GROUND, 1.3, z - 0.13, z + 0.13, bronze);
    far.box(x - 0.1, x + 0.1, 1.3, 3.6, z - 0.1, z + 0.1, bronze);
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const P = (v, y) => [x + ux * 0.135 - uz * v, y, z + uz * 0.135 + ux * v];
      K.lit.quad(P(-0.085, 1.36), P(0.085, 1.36), P(0.085, 3.54), P(-0.085, 3.54), C(0xffeacb, 0.93), ux, 0, uz);
    }
    far.box(x - 0.14, x + 0.14, 3.6, 3.7, z - 0.14, z + 0.14, bronze, true);
    col(x - 0.14, x + 0.14, z - 0.14, z + 0.14, GROUND, 3.7, 'prop');
    pool(x, z, 2.2, 2.2, 0xffc47e, 0.55);
  }
  for (const [x, z] of PLAZA_TREES) {
    far.prism(x, z, GROUND, 0.58, 1.5, 1.5, 14, C(0x9d978b), false);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, b = (i + 1) / 14 * Math.PI * 2, P = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      solid.quad(P(a, 1.05, 0.65), P(b, 1.05, 0.65), P(b, 1.62, 0.65), P(a, 1.62, 0.65), C(0xa2774e, i % 2 ? 1 : 0.85), 0, 1, 0);
      solid.tri([x, 0.62, z], P(a, 1.05, 0.62), P(b, 1.05, 0.62), C(0x3c3a28), 0, 1, 0);
      glow.quad(P(a, 1.53, 0.45), P(b, 1.53, 0.45), P(b, 1.53, 0.5), P(a, 1.53, 0.5), C(0xffc56a, 0.55), Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2));
    }
    asset('broadA', x, 0.6, z, { h: 6.8, tint: 0x86a84a, ry: rng() * 6 });
    col(x - 1.2, x + 1.2, z - 1.2, z + 1.2, GROUND, 0.65, 'prop'); col(x - 0.25, x + 0.25, z - 0.25, z + 0.25, GROUND, 3, 'prop');
    pool(x, z, 3.6, 3.6, 0xffc270, 0.5);
  }
  // dining court: a row of tables, a low hedge on the plaza side with gaps to walk through
  const tables = Math.floor((d.x1 - d.x0) / 3.6), step = (d.x1 - d.x0) / tables;
  for (let i = 0; i < tables; i++) {
    const x = d.x0 + (i + 0.5) * step, z = d.z0 + 1.9;
    asset('cafeSet', x, GROUND, z, { ry: Math.PI / 2, s: 1.05 });
    col(x - 1, x + 1, z - 0.5, z + 0.5, GROUND, 1.0, 'prop');
    pool(x, z, 2, 2, 0xffc47a, 0.55);
    far.box(x - 1.05, x + 1.05, GROUND, 0.5, d.z0, d.z0 + 0.4, C(0x6d675d));
    for (let k = 0; k < 5; k++) solid.prism(x - 0.84 + k * 0.42, d.z0 + 0.2, 0.5, 0.82, 0.24, 0.14, 5, C(k % 2 ? 0x55713a : 0x46632f));
    col(x - 1.05, x + 1.05, d.z0, d.z0 + 0.4, GROUND, 0.8, 'prop');
  }
}

/** the tree-lined promenade: medium trees in small flush grates with an uplight */
function avenue(K) {
  const { solid, glow, col, pool, asset, rng } = K;
  PROMENADE_TREES.forEach(([x, z], i) => {
    solid.prism(x, z, GROUND, Y2, 0.75, 0.75, 10, C(0x3b3d3f));
    for (const [dx, dz] of [[0.48, 0], [-0.48, 0], [0, 0.48], [0, -0.48]]) glow.flat(x + dx - 0.07, x + dx + 0.07, z + dz - 0.07, z + dz + 0.07, Y2 + 0.035, C(0xffd9a0, 0.9));
    asset(i % 2 ? 'broadA' : 'maple', x, GROUND, z, { h: 5.6, tint: i % 2 ? 0x86a84a : 0xa6b84e, ry: rng() * 6 });
    col(x - 0.22, x + 0.22, z - 0.22, z + 0.22, GROUND, 3, 'prop');
    pool(x, z, 2.6, 2.6, 0xffc270, 0.7);
  });
}

/** a planter rim wide enough to sit on: timber boards round a bed */
function seatBed(K, x0, x1, z0, z1, tree, tint) {
  fur(K).bed(x0, x1, z0, z1, tree, tint);
  for (const [a, b, c, d] of [[x0 - 0.2, x1 + 0.2, z0 - 0.2, z0 + 0.25], [x0 - 0.2, x1 + 0.2, z1 - 0.25, z1 + 0.2], [x0 - 0.2, x0 + 0.25, z0 + 0.25, z1 - 0.25], [x1 - 0.25, x1 + 0.2, z0 + 0.25, z1 - 0.25]]) K.solid.box(a, b, GROUND + 0.42, GROUND + 0.49, c, d, C(0x9b7350));
  K.col(x0 - 0.2, x1 + 0.2, z0 - 0.2, z1 + 0.2, GROUND, GROUND + 0.49, 'prop');
}

/** a coffee kiosk: dark timber box, lit serving window and striped awning towards +x */
function kiosk(K, x, z) {
  const { far, solid, lit, signs, col, pool } = K;
  far.box(x - 2, x + 2, GROUND, 2.95, z - 2.6, z + 2.6, C(0x4a382a));
  far.box(x - 2.3, x + 2.3, 2.95, 3.2, z - 2.9, z + 2.9, C(0x2b2e33), true);
  lit.quad([x + 2.04, 1.25, z - 1.9], [x + 2.04, 1.25, z + 1.9], [x + 2.04, 2.45, z + 1.9], [x + 2.04, 2.45, z - 1.9], C(0xffd9a0, 0.9), 1, 0, 0);
  solid.box(x + 2, x + 2.45, 1.12, 1.22, z - 2, z + 2, C(0x9b7350), true);
  for (let i = 0; i < 8; i++) { const a = z - 2.4 + i * 0.6, c = C(i % 2 ? 0x2f8f86 : 0xf4efe4); far.quad([x + 2, 2.9, a], [x + 3.2, 2.55, a], [x + 3.2, 2.55, a + 0.6], [x + 2, 2.9, a + 0.6], c, 0.3, 1, 0); solid.quad([x + 2, 2.88, a], [x + 3.2, 2.53, a], [x + 3.2, 2.53, a + 0.6], [x + 2, 2.88, a + 0.6], c, -0.3, -1, 0); }
  shopSign(signs, { ax: x - 1.9, az: z + 2.6, tx: 1, tz: 0, nx: 0, nz: 1, len: 3.8 }, 1.9, 2.1, 0.6, 5, 0.04, 0xffffff);
  col(x - 2, x + 2.45, z - 2.6, z + 2.6, GROUND, 2.95, 'wall');
  pool(x + 3.5, z, 3, 4, 0xffc47a, 0.55);
}

/** 太古里西区 plaza: banded pale stone, a round event floor in the middle on the axis of the mall's atrium, four timber-rimmed planters with trees,
 *  café seating on both sides with a kiosk, benches round the floor, trees along the edges and the title stele */
function westPlaza(K) {
  const { far, glow, signs, col, pool } = K, f = fur(K), w = WEST_PLAZA, [cx] = mid_(w), cz = -44;
  base(far, w, 5, 3, (i, j) => (j % 3 === 2 ? [0x9a948a, 0x8f8a81][i % 2] : [0xd4d0c6, 0xcbc6bb, 0xdcd8ce][(i * 7 + j * 3) % 3]), [], Y1);
  ring(far, cx, cz, 0, 2.2, 32, Y2, () => C(0xb7a085));
  ring(far, cx, cz, 2.2, 7.4, 32, Y2, (i) => C(i % 2 ? 0xe9e2d4 : 0xc4b49a));
  ring(far, cx, cz, 7.4, 8.6, 48, Y2, (i) => C(i % 2 ? 0x57595e : 0x626469));
  ring(far, cx, cz, 9.6, 10.2, 48, Y2, () => C(0x8d877c));
  for (const r of [2.2, 8.6]) ring(glow, cx, cz, r - 0.05, r + 0.05, 48, Y3, () => C(0xbfe8ff, 0.7));
  pool(cx, cz, 11, 11, 0xffe6c0, 0.35);
  seatBed(K, 1221, 1228, -60, -56, 'broadA', 0x86a84a); seatBed(K, 1256, 1263, -60, -56, 'maple', 0xa6b84e);
  seatBed(K, 1224, 1231, -33, -29, 'maple', 0xc4663a); seatBed(K, 1253, 1260, -33, -29, 'broadB', 0x86a64c);
  for (const a of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) { const x = cx + Math.cos(a) * 11.6, z = cz + Math.sin(a) * 11.6; f.bench(x, z, Math.atan2(cx - x, cz - z)); }
  kiosk(K, 1219.5, -44);
  [[1226.5, -48], [1226.5, -40], [1262, -48], [1262, -40]].forEach(([x, z], i) => f.parasol(x, z, HUES[(i + 1) % 4]));
  for (let x = w.x0 + 4; x < w.x1 - 2; x += 8.5) if (Math.abs(x - cx) > 6) f.tree('maple', x, -19.4, 5.6, 0x9bbd55);
  for (const z of [-68, -54, -36, -27]) { f.tree('birch', 1215.5, z, 6, 0xa6b84e); f.tree('birch', 1269.5, z, 6, 0xa6b84e); }
  for (const x of [1221, 1230, 1254, 1263]) f.tree(x < cx ? 'broadA' : 'birch', x, -68, 6.2, 0x86a84a);
  const x = 1262, z = -24.5;
  far.box(x - 3.6, x + 3.6, GROUND, GROUND + 0.2, z - 0.6, z + 0.6, C(0x6d6a64));
  far.box(x - 3.3, x + 3.3, GROUND + 0.2, 1.7, z - 0.25, z + 0.25, C(0x2b2e33));
  glow.box(x - 3.1, x + 3.1, GROUND + 0.22, GROUND + 0.28, z + 0.27, z + 0.34, C(0xbfe8ff, 0.8));
  destSign(signs, { ax: x - 3.3, az: z, tx: 1, tz: 0, nx: 0, nz: 1, len: 6.6 }, 3.3, 0.55, 0.82, 'west', 0.28, 0xf5f2ea);
  col(x - 3.6, x + 3.6, z - 0.6, z + 0.6, GROUND, 1.7, 'prop');
  pool(x, z + 1.5, 4, 2, 0xfff0d8, 0.4);
  for (const [px, pz] of [[1218, -24], [1234, -24], [1249, -24], [1233, -56], [1251, -56], [1268, -46]]) f.lamp(px, pz);
}

/** the mall's north forecourt, towards the street: two rows of planters either side of the middle way */
function mallNorth(K) {
  const { far, pool } = K, f = fur(K), cx = mid_(WEST_PLAZA)[0];
  for (let z = -224; z <= -204; z += 5) far.flat(1214, 1270, z, z + 0.3, Y1, C(0x8d877c));
  for (const [x, tree, tint] of [[1220, 'broadA', 0x86a84a], [1231, 'birch', 0xa6b84e], [1253, 'birch', 0xa6b84e], [1264, 'broadA', 0x86a84a]]) seatBed(K, x - 3, x + 3, -218, -213, tree, tint);
  for (const x of [1226, 1258]) { f.bench(x, -207, Math.PI); f.lamp(x, -222); }
  pool(cx, -214, 6, 9, 0xffd9a0, 0.3);
}

/** the tree belt before S11: a long planter with trees, broken where a lane passes */
function greenBelt(K) {
  const { far, col, pool, asset, rng } = K, g = SOUTH_GREEN, slabs = PAVILIONS.filter(p => p.no === 'S11').map(polyOf);
  let n = 0;
  for (let x = g.x0; x < g.x1 - 0.1; x += 2) {
    const x1 = Math.min(g.x1, x + 2);
    if (LANE_QUADS.some(q => polyHit(q, rectPoly({ x0: x, x1, z0: g.z0, z1: g.z1 })))) continue;
    let z0 = g.z0;
    while (z0 < g.z1 - 0.6 && slabs.some(P => polyDist(x, z0, P) < 0.25 || polyDist(x1, z0, P) < 0.25)) z0 += 0.2;
    far.box(x, x1, GROUND, GROUND + 0.3, z0, g.z1, C(0x8d877c));
    far.flat(x + 0.02, x1 - 0.02, z0 + 0.1, g.z1 - 0.1, GROUND + 0.335, C(Math.round(x / 2) % 2 ? 0x6f8f4a : 0x7a9a52));
    col(x, x1, z0, g.z1, GROUND, GROUND + 0.8, 'prop');
    for (let u = x + 0.4; u < x1 - 0.2; u += 1) asset(rng() < 0.7 ? 'grassTall' : 'flowerA', u, GROUND + 0.3, g.z1 - 1 - rng() * 2.5, { s: 0.8 + rng() * 0.3, ry: rng() * 6 });
    if (n++ % 4 === 1) { asset('broadA', x + 1, GROUND + 0.3, g.z1 - 4.5, { h: 5.4, tint: 0x86a84a, ry: rng() * 6 }); pool(x + 1, g.z1 - 1, 3, 2, 0xffc270, 0.5); }
  }
}

/** the planted forecourt between S1 / S2 and the street: a row of tree planters along the kerb, a row of low flower beds before the shop fronts, a
 *  walk with benches between them; open where the crossing lands and under the skybridge */
function northGreen(K) {
  const { far, glow, asset, rng, pool } = K, f = fur(K), g = NORTH_GREEN;
  const open = CROSSINGS[0], segs = [[g.x0 + 1, open.x0 - 2], [open.x1 + 3, g.x1 - 1]];
  segs.forEach(([a, b]) => {
    const n = Math.round((b - a) / 13.5), d = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const x0 = a + i * d + 0.4, x1 = a + (i + 1) * d - 2.2, cx = (x0 + x1) / 2;
      seatBed(K, x0, x1, g.z0 + 1.2, g.z0 + 6, i % 2 ? 'broadA' : 'maple', i % 2 ? 0x86a84a : 0xa6b84e);
      f.bed(x0, x1, g.z1 - 3, g.z1 - 1, null);
      for (const s of [-1, 1]) asset('birch', cx + s * d * 0.24, GROUND + 0.4, g.z0 + 3.4, { h: 5.2, tint: 0x9cb45a, ry: rng() * 6 });
      if (i % 2) f.bench(cx, g.z0 + 7.2, 0); else f.lamp(a + (i + 1) * d - 1, g.z0 + 8.6);
    }
    glow.flat(a, b, g.z1 - 4.6, g.z1 - 4.5, Y1, C(0xffd9a0, 0.6));
  });
  // where the crossing lands: warm bands leading on to the spine and the skybridge's columns
  for (let z = g.z0; z < g.z1; z += 2.6) far.flat(open.x0 - 1, open.x1 + 2, z, z + 1.1, Y1, C(0xc6b095));
  pool((open.x0 + open.x1) / 2, (g.z0 + g.z1) / 2, 12, 8, 0xffe6c0, 0.3);
}

/** paint only: coloured setts and zebra bars over the street, bollards and dropped kerbs on the sidewalks */
function crossing(K, c) {
  const { far, solid, glow, col, pool, plan, ctx } = K;
  const rq = ctx.roadQuery || getRoadQuery(plan), cx = (c.x0 + c.x1) / 2, half = (c.x1 - c.x0) / 2, mid = (c.z0 + c.z1) / 2;
  let a = mid, b = mid;                                       // extent of the asphalt on the axis
  while (a > c.z0 - 2 && rq.onCarriageway(cx, a - 0.1, 0)) a -= 0.1;
  while (b < c.z1 + 2 && rq.onCarriageway(cx, b + 0.1, 0)) b += 0.1;
  const road = 0.1, paint = road + 0.035;
  tiles(far, c.x0, c.x1, a, b, 1, 1.2, road, (i, j) => [0xb5654a, 0xa85a42, 0xbd7052][(i * 2 + j) % 3]);
  const wide = half > 6;
  for (let z = a + 0.35; z < b - 0.5; z += 1.1) for (const [x0, x1] of wide ? [[c.x0 + 0.5, cx - 2.6], [cx + 2.6, c.x1 - 0.5]] : [[c.x0 + 0.8, c.x1 - 0.8]]) lit_(far, 0.25, () => far.flat(x0, x1, z, z + 0.55, paint, C(0xf4f1ea)));
  if (wide) for (const x of [cx - 2.1, cx + 2.1]) lit_(far, 0.8, () => far.flat(x - 0.12, x + 0.12, a, b, paint, C(0xf2c14e)));
  for (const [edge, end, s] of [[a, c.z0, -1], [b, c.z1, 1]]) {
    far.quad([c.x0, road, edge], [c.x1, road, edge], [c.x1, GROUND + 0.035, edge + s * 0.6], [c.x0, GROUND + 0.035, edge + s * 0.6], C(0xd9c9ac), 0, 1, 0);
    far.flat(c.x0, c.x1, Math.min(edge + s * 0.6, end), Math.max(edge + s * 0.6, end), GROUND + 0.035, C(0xcbbba0));
    const z = edge + s * 0.75;
    for (let o = wide ? 2.2 : 1.1; o <= half - 1.2; o += 2.2) for (const x of [cx - o, cx + o]) {    // a gap on the axis, and none on a citywalk
      if (ROUTES.some(r => r.pts.slice(1).some((q, i) => polyHit(laneQuad(r.pts[i], q, 1), rectPoly({ x0: x - 0.15, x1: x + 0.15, z0: z - 0.15, z1: z + 0.15 }))))) continue;
      solid.prism(x, z, GROUND, 1.02, 0.15, 0.13, 8, C(0x2f333a));
      glow.prism(x, z, 0.86, 0.94, 0.16, 0.16, 8, C(0xffd9a0, 0.8), false);
      col(x - 0.15, x + 0.15, z - 0.15, z + 0.15, GROUND, 1.02, 'prop');
    }
    pool(cx, edge + s * 1.2, half, 2, 0xffd9a0, 0.45);
  }
  pool(cx, mid, half, 5, 0xfff0d8, 0.25);
}

/** 3.3 潮街: the street's painted slashes, the hub's forecourt, planters in the cross strips, the tree-lined shade lane and the café terrace beside N2 */
function quarter33(K) {
  const { far, glow, pool, rng } = K, f = fur(K), h = HUB_PLAZA, c = CAFE_CORNER, TINTS = [0xd8325a, 0x6a3fd0, 0x1f8fb0, 0xf08a2c];
  for (let z = -456, i = 0; z < -256; z += 6.4, i++) fan(far, laneQuad([WEST_LANE - 3, z + 1.6], [WEST_LANE + 3, z - 1.6], 0.3), Y1, C(TINTS[i % 4]));
  for (const x of [WEST_LANE - 3.8, WEST_LANE + 3.8]) glow.flat(x - 0.05, x + 0.05, -461, -252, Y2, C(0xff5f8a, 0.5));
  for (let x = h.x0 + 3, i = 0; x < h.x1 - 3; x += 4.6, i++) { fan(far, laneQuad([x, h.z1 - 0.8], [x + 5, h.z0 + 0.8], 0.35), Y1, C(TINTS[i % 4])); if (i % 3 === 1) glow.beam([x, Y3, h.z1 - 0.8], [x + 5, Y3, h.z0 + 0.8], 0.09, C(0xff5f8a, 0.7)); }
  for (const [x, z] of [[1217, -263], [1224, -263], [1257, -263], [1264, -263]]) seatBed(K, x - 2, x + 2, z - 1.5, z + 1.5, x === 1217 || x === 1264 ? 'broadB' : null, 0x86a64c);
  for (const x of [1214, 1230, 1251, 1268]) f.lamp(x, -256);
  // the strips south and north of F6 / F7
  for (const z of [-401, -359]) for (const x of [1221, 1241, 1260]) { seatBed(K, x - 2.5, x + 2.5, z - 1, z + 1, 'birch', 0x9cb45a); f.bench(x + 6, z, 0); }
  // shade lane: two rows of trees with a lit line between
  const s = SHADE_LANE, mx = (s.x0 + s.x1) / 2;
  for (let z = s.z0 + 4, i = 0; z < s.z1 - 2; z += 8.2, i++) for (const x of [s.x0 + 1.7, s.x1 - 1.7]) f.tree((i + (x > mx)) % 2 ? 'broadA' : 'birch', x, z, 6.2, (i + (x > mx)) % 2 ? 0x7fa046 : 0xa6b84e);
  glow.flat(mx - 0.07, mx + 0.07, s.z0 + 1, s.z1 - 1, Y2, C(0xffd9a0, 0.6));
  for (let z = s.z0 + 8; z < s.z1; z += 18) pool(mx, z, 4, 5, 0xffc880, 0.45);
  // café corner: a timber floor with parasols
  for (let x = c.x0, i = 0; x < c.x1 - 0.2; x += 1.4, i++) far.flat(x, Math.min(c.x1, x + 1.36), c.z0, c.z1, Y1, C(WOOD[i % 3]));
  [[3.4, 4], [10, 6], [3.6, 12.5], [10.2, 15], [3.4, 21], [10, 24]].forEach(([dx, dz], i) => f.parasol(c.x0 + dx, c.z0 + dz, HUES[(i + 2) % 4]));
  for (const z of [-291, -255]) seatBed(K, 1289, 1302, z - 0.8, z + 0.8, null);
  pool((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2, 7, 14, 0xffc47a, 0.2);
}

/** the shaded pocket park: four lawns about two crossing paths, a round seat under a big tree in the middle, a timber pergola with tables, flower
 *  beds and clumps of trees */
function pocketPark(K) {
  const { far, solid, glow, col, pool, asset, rng } = K, f = fur(K), p = POCKET_PARK, [cx, cz] = mid_(p);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const xa = cx + sx * 2.4, xb = sx < 0 ? p.x0 + 2 : p.x1 - 2, za = cz + sz * 2.4, zb = sz < 0 ? p.z0 + 2 : p.z1 - 2;
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
    far.flat(x0 - 0.25, x1 + 0.25, z0 - 0.25, z1 + 0.25, Y1, C(0xbdb4a2));
    far.flat(x0, x1, z0, z1, Y2, C((sx + sz) ? 0x6f8f4a : 0x7a9a52));
    for (let k = 0; k < 22; k++) asset(k % 5 ? 'grassTall' : k % 2 ? 'flowerB' : 'flowerC', x0 + 0.8 + rng() * (x1 - x0 - 1.6), Y2, z0 + 0.8 + rng() * (z1 - z0 - 1.6), { s: 0.9 + rng() * 0.5, ry: rng() * 6 });
    const clump = [[13, 16, 'broadA', 6.8], [21, 7, 'birch', 6.2], [23, 19, 'maple', 5.6], [8, 22, 'birch', 5.8], [18, 23.5, 'broadB', 6]];
    clump.forEach(([dx, dz, kind, h]) => { if (sx > 0 && sz < 0 && dx < 20 && dz < 20) return; f.tree(kind, cx + sx * dx, cz + sz * dz, h, kind === 'maple' ? 0xc4663a : 0x86a84a); });
    if (!(sx > 0 && sz < 0)) seatBed(K, cx + sx * 16 - 2.5, cx + sx * 16 + 2.5, cz + sz * 5.5 - 1.2, cz + sz * 5.5 + 1.2, null);
  }
  ring(far, cx, cz, 0, 7.6, 40, Y3, (i) => C(i % 2 ? 0xd9d0bd : 0xcfc5b0));
  ring(glow, cx, cz, 7.5, 7.62, 40, Y3 + 0.035, () => C(0xffd9a0, 0.6));
  far.prism(cx, cz, GROUND, 0.62, 2.2, 2.2, 16, C(0x9d978b), false);
  ring(solid, cx, cz, 1.4, 2.35, 16, 0.67, (i) => C(0xa2774e, i % 2 ? 1 : 0.85));
  ring(solid, cx, cz, 0, 1.4, 16, 0.64, () => C(0x3c3a28));
  col(cx - 1.75, cx + 1.75, cz - 1.75, cz + 1.75, GROUND, 0.67, 'prop'); col(cx - 0.3, cx + 0.3, cz - 0.3, cz + 0.3, GROUND, 3, 'prop');
  asset('broadA', cx, 0.64, cz, { h: 8.5, tint: 0x7fa046, ry: rng() * 6 });
  for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) f.bench(cx + dx * 4.1, cz + dz * 4.1, Math.atan2(-dx, -dz));
  for (const d of [11, 22]) for (const [x, z] of [[cx + d, cz + 1.9], [cx - d, cz - 1.9], [cx + 1.9, cz - d], [cx - 1.9, cz + d]]) f.lamp(x, z);
  // pergola in the north-east lawn
  const x = cx + 12, z = cz - 12;
  far.flat(x - 5, x + 5, z - 4, z + 4, Y3, C(0x9b7350));
  for (const [dx, dz] of [[-4.6, -3.6], [4.6, -3.6], [-4.6, 3.6], [4.6, 3.6]]) { far.box(x + dx - 0.14, x + dx + 0.14, GROUND, 3.1, z + dz - 0.14, z + dz + 0.14, C(0x6b4a32)); col(x + dx - 0.14, x + dx + 0.14, z + dz - 0.14, z + dz + 0.14, GROUND, 3.1, 'prop'); }
  for (const dz of [-3.6, 3.6]) far.box(x - 5.2, x + 5.2, 3.1, 3.3, z + dz - 0.12, z + dz + 0.12, C(0x6b4a32), true);
  for (let u = -4.8; u <= 4.81; u += 0.8) far.box(x + u - 0.1, x + u + 0.1, 3.3, 3.42, z - 4.2, z + 4.2, C(0xa87f58), true);
  for (const dx of [-2.2, 2.2]) { asset('cafeSet', x + dx, Y3, z, { ry: Math.PI / 2, s: 1.05 }); col(x + dx - 1, x + dx + 1, z - 0.5, z + 0.5, GROUND, 1.0, 'prop'); }
  pool(x, z, 6, 5, 0xffc47a, 0.55); pool(cx, cz, 9, 9, 0xffc880, 0.45);
}

/** the north axis from the crossing to the court: a pale walk framed by dark granite and two fine lines of light */
function northAxis(K) {
  const { far, glow, pool } = K, z0 = NORTH_COURT.z1, z1 = PIECES.north.z1;
  far.flat(AXIS - 4.6, AXIS + 4.6, z0, z1, Y1, C(0xcfc6b3));
  for (const s of [-1, 1]) { far.flat(AXIS + s * 4.6 - 0.35, AXIS + s * 4.6 + 0.35, z0, z1, Y2, C(0x4a4c50)); glow.flat(AXIS + s * 3.7 - 0.05, AXIS + s * 3.7 + 0.05, z0 + 0.5, z1 - 0.5, Y2, C(0xffd9a0, 0.65)); }
  for (let z = z0 + 2; z < z1 - 1; z += 4) far.flat(AXIS - 3.4, AXIS + 3.4, z, z + 0.35, Y2, C(0x9d8f78));
  for (let z = z0 + 8; z < z1; z += 14) pool(AXIS, z, 5, 4, 0xffd9a0, 0.3);
}

/** 北区中央庭院: travertine court, trees in a grid with benches north and south of the dark mirror pool, stepping stones running west -> east to the
 *  diamond's door */
function northCourt(K) {
  const { far, water, glow, solid, col, pool } = K, f = fur(K), n = NORTH_COURT, p = POOL, mid = (p.z0 + p.z1) / 2;
  base(far, n, 5.4, 2, (i, j) => [0xd1c3a3, 0xccbd9d, 0xd5c8a9][(i * 2 + j) % 3], [], Y1);
  const edge = C(0x2b2a28), g0 = mid - 3, g1 = mid + 3;
  lit_(far, 0.05, () => far.flat(p.x0, p.x1, p.z0, p.z1, Y2, C(0x17363a)));
  for (const [a, b] of [[p.z0, g0], [g1, p.z1]]) {
    lit_(water, 0.08, () => water.flat(p.x0, p.x1, a, b, Y2 + 0.07, C(0x1f4a4e)));
    for (const x of [p.x0, p.x1]) far.box(x - 0.15, x + 0.15, GROUND, GROUND + 0.3, a, b, edge);
    const z = a === p.z0 ? a : b; far.box(p.x0 - 0.15, p.x1 + 0.15, GROUND, GROUND + 0.3, z - 0.15, z + 0.15, edge);
    for (const x of [p.x0 + 0.25, p.x1 - 0.33]) glow.flat(x, x + 0.08, a, b, Y2 + 0.11, C(0xffd9a0, 0.6));
    col(p.x0, p.x1, a, b, GROUND, 0.95, 'prop');
  }
  lit_(water, 0.08, () => water.flat(p.x0, p.x1, g0, g1, Y2 + 0.04, C(0x1f4a4e)));
  for (let x = p.x0 - 0.2, i = 0; x < p.x1 - 0.4; x += 1.55, i++) {
    const w = 1.5 + (i % 3) * 0.25, z = mid + ((i % 2) - 0.5) * 1.1;
    far.box(x, x + 1.22, GROUND, GROUND + 0.14, z - w, z + w, C(i % 2 ? 0xd9cdb4 : 0xc9bda4));
  }
  for (let x = p.x0 + 2.4; x < p.x1 - 1; x += 4.6) for (const z of [g0 + 0.12, g1 - 0.12]) {   // quiet knee-high posts
    solid.box(x - 0.09, x + 0.09, GROUND, 0.75, z - 0.09, z + 0.09, C(0x3a3428)); glow.box(x - 0.11, x + 0.11, 0.75, 0.84, z - 0.11, z + 0.11, C(0xffd29a, 0.75));
    col(x - 0.11, x + 0.11, z - 0.11, z + 0.11, GROUND, 0.85, 'prop'); pool(x, z, 1.8, 1.8, 0xffc890, 0.45);
  }
  // the grid: square stone settings, two groups of six by three
  const xs = [1348, 1356.5, 1365, 1377, 1386, 1395], rows = [[-343, -331, -319], [-419, -407, -395]];
  rows.forEach((zs, r) => {
    zs.forEach((z, j) => xs.forEach((x, i) => {
      far.flat(x - 1.3, x + 1.3, z - 1.3, z + 1.3, Y2, C(0x8d877c));
      f.tree((i + j) % 3 === 1 ? 'maple' : 'birch', x, z, 6.2, (i + j) % 3 === 1 ? 0xc4663a : 0x9cb45a);
    }));
    for (const x of [1352.3, 1360.8, 1381.5, 1390.5]) { const z = (zs[0] + zs[1]) / 2; f.bench(x, z, r ? 0 : Math.PI); pool(x, z, 3, 2, 0xffc890, 0.25); }
  });
  pool((p.x0 + p.x1) / 2, mid, 12, 16, 0xffc890, 0.2);
}

/** rays of stone and light round the diamond, towards its door on the west */
function diamondCourt(K) {
  const { far, glow } = K;
  const d = PAVILIONS.find(p => p.skin === 'diamond'), cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2, c = { x0: POOL.x1 + 1.2, x1: cx + 17, z0: cz - 17, z1: cz + 17 };
  const clip = (x, z) => [Math.min(c.x1, Math.max(c.x0, x)), Math.min(c.z1, Math.max(c.z0, z))];
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2, b = (i + 1) / 32 * Math.PI * 2;
    const P = (t, r) => { const [x, z] = clip(cx + Math.cos(t) * r, cz + Math.sin(t) * r); return [x, Y2, z]; };
    far.quad(P(a, 13.2), P(a, 19.5), P(b, 19.5), P(b, 13.2), C(i % 2 ? 0xb4b3b0 : 0x77787c), 0, 1, 0);
    if (i % 4 === 0) { const [x, z] = clip(cx + Math.cos(a) * 19, cz + Math.sin(a) * 19), [u, v] = clip(cx + Math.cos(a) * 14.5, cz + Math.sin(a) * 14.5); glow.quad([u - 0.05, Y3, v - 0.05], [x - 0.05, Y3, z - 0.05], [x + 0.05, Y3, z + 0.05], [u + 0.05, Y3, v + 0.05], C(0x9fdcff, 0.5), 0, 1, 0); }
  }
}

/** a spot on an outer pavement: clear of walls, walking lines, stairs, decks, doors, totems and crossings */
const edgeFree = (x, z) => !insideAny(x, z, 1.1) && !nearAny(LANE_QUADS, x, z, 0.6) && !nearAny(STAIR_QUADS, x, z, 1) && !nearAny(ROUTE_QUADS, x, z, 0.6)
  && !DECKS.some(q => inRect(x, z, q, 1)) && !SLABS.some(q => polyDist(x, z, q.poly) <= 1) && !DOORS.some(([u, v]) => Math.hypot(x - u, z - v) < 1.8)
  && !TOTEMS.some(t => Math.hypot(x - t.at[0], z - t.at[1]) < 2) && !CROSSINGS.some(c => inRect(x, z, c, 2));

/** street trees at even spacing along all outer edges of the two pieces, a lamp between every second pair */
function streetEdges(K) {
  const { asset, col, pool, rng } = K, STEP = 11;
  const tree = (x, z) => { if (!edgeFree(x, z)) return; asset('birch', x, GROUND, z, { h: 5.2, tint: 0xa6b84e, ry: rng() * 6 }); col(x - 0.2, x + 0.2, z - 0.2, z + 0.2, GROUND, 3, 'prop'); pool(x, z, 2.4, 2, 0xffc270, 0.4); };
  const lamp = (x, z) => { if (!edgeFree(x, z)) return; asset('lampPark', x, GROUND, z, { h: 4.4, pool: false }); col(x - 0.18, x + 0.18, z - 0.18, z + 0.18, GROUND, 3, 'prop'); pool(x, z, 3.5, 3.5, 0xffd29a, 0.55); };
  const row = (a, b, put) => { const n = Math.floor((b - a) / STEP), s = (b - a) / n; for (let i = 0; i <= n; i++) { put(tree, a + i * s); if (i % 2 === 0 && i < n) put(lamp, a + (i + 0.5) * s); } };
  for (const p of Object.values(PIECES)) {
    for (const x of [p.x0 + 1.4, p.x1 - 1.2]) row(p.z0 + 3, p.z1 - 4, (f, z) => f(x, z));
  }
  row(PIECES.south.x0 + 5, PIECES.south.x1 - 4, (f, x) => f(x, PIECES.south.z1 - 0.7));
  row(PIECES.north.x0 + 5, PIECES.north.x1 - 4, (f, x) => f(x, PIECES.north.z0 + 1.3));
  row(PIECES.north.x0 + 5, PIECES.north.x1 - 4, (f, x) => f(x, PIECES.north.z1 - 1.3));
  row(PIECES.south.x0 + 5, NORTH_GREEN.x0 - 4, (f, x) => f(x, PIECES.south.z0 + 1.3));
}

/** lamps beside every walking line (a spot is dropped if it would block something) */
function planting(K) {
  const f = fur(K), placed = [];
  for (const l of LANES) for (let s = 1; s < l.pts.length; s++) {
    const a = l.pts[s - 1], b = l.pts[s], len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
    for (let u = 6, i = 0; u < len - 3; u += 13, i++) for (const side of i % 2 ? [-1, 1] : [1, -1]) {
      const v = side * (l.half + 0.75), x = a[0] + tx * u - tz * v, z = a[1] + tz * u + tx * v;
      if (!clear(x, z, 0.4) || inSight(x, z, 0.5) || (x > SHADE_LANE.x0 - 1 && x < SHADE_LANE.x1 + 1 && z < SHADE_LANE.z1) || placed.some(([p, q]) => Math.hypot(x - p, z - q) < 11)) continue;
      placed.push([x, z]); f.lamp(x, z); break;
    }
  }
}
