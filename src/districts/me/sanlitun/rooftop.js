// Life on the open corner terrace at L3 (layout l3Corner: timber deck, café tables, parasols, planters, blue lounge chairs) and in the
// open roof lounge of S8 at L4 (bar with a violet under-light against the stair house, projection screen on the wing's end wall, sofas, violet
// and white flowers, closed parasols, zigzag strings of bulbs, a dark cloth skirt on the south edge). Floors and rails: decks.js; walls, café
// front, stair core and bar name: chevron.js.
// Positions are relative to the layout outlines. Kept clear: on L3 the covered way south of the terrace and the way to the café door in the
// middle of its north side; on L4 the way south from door4 of the stair house and the way east to the corner over the café.
import { L3, L4, UPPER, S8_CORE, S8_TOP } from './layout.js';
import { C, at, cap, ebox, edgesOf, equad, lit_ } from './geo.js';
import { person } from './rooms.js';

export function buildRooftop(K) {
  terraceL3(K);
  loungeL4(K);
}

const VIOLET = 0x9a5ad8, PALE = 0xf4f0f8, CREAM = 0xe9e0d0, WOOD = [0xa2774e, 0x946a44, 0xad845a];

/** convex polygon [[x,z]] cut to k * (z - v) >= 0 */
function cutZ(poly, v, k) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = (a[1] - v) * k, fb = (b[1] - v) * k;
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
/** additive pool of light on an upper floor */
const glowPool = (K, x, y, z, rx, rz, hex, k) => K.pools.quad([x - rx, y + 0.05, z - rz], [x + rx, y + 0.05, z - rz], [x + rx, y + 0.05, z + rz], [x - rx, y + 0.05, z + rz], C(hex, k), 0, 1, 0, [0, 0, 1, 1]);
const prop = (K, x0, x1, z0, z1, y, h) => K.col(x0, x1, z0, z1, y, y + h, 'prop');
/** an 8-sided parasol, open: canopy with its underside; shut: a slim furled cone */
function parasol(K, x, y, z, hex, open) {
  const { solid } = K;
  solid.prism(x, z, y, y + (open ? 2.5 : 2.6), 0.035, 0.035, 4, C(0x8d9299), false);
  if (!open) { solid.prism(x, z, y + 1.15, y + 2.45, 0.2, 0.06, 6, C(hex), false); solid.prism(x, z, y + 0.95, y + 1.15, 0.07, 0.2, 6, C(hex), false); }
  else {
    solid.prism(x, z, y + 2.25, y + 2.65, 1.3, 0.05, 8, C(hex), false);
    const p = (i) => [x + Math.cos(i * Math.PI / 4) * 1.3, y + 2.25, z + Math.sin(i * Math.PI / 4) * 1.3];
    lit_(solid, -0.25, () => { for (let i = 0; i < 8; i++) solid.tri([x, y + 2.5, z], p(i), p(i + 1), C(hex, 0.7), 0, -1, 0); });
  }
  prop(K, x - 0.12, x + 0.12, z - 0.12, z + 0.12, y, 2.3);
}
/** seat box with a back on the side (bx, bz) */
function seat(K, x0, x1, z0, z1, y, bx, bz, hex, back = 0.85) {
  const { solid } = K;
  solid.box(x0, x1, y + 0.08, y + 0.42, z0, z1, C(hex));
  solid.box(x0 + 0.08, x1 - 0.08, y, y + 0.08, z0 + 0.08, z1 - 0.08, C(0x2a2a30));
  solid.box(bx > 0 ? x1 - 0.18 : x0, bx < 0 ? x0 + 0.18 : x1, y + 0.42, y + back, bz > 0 ? z1 - 0.18 : z0, bz < 0 ? z0 + 0.18 : z1, C(hex, 0.8));
  prop(K, x0, x1, z0, z1, y, back);
}
/** a small mound of blooms */
function blooms(K, x, y, z, i) {
  K.solid.prism(x, z, y, y + 0.14, 0.24, 0.17, 5, C(0x3f6a38), true, i);
  for (let k = 0; k < 3; k++) K.lit.prism(x + Math.cos(k * 2.1 + i) * 0.13, z + Math.sin(k * 2.1 + i) * 0.13, y + 0.12, y + 0.27 + K.rng() * 0.08, 0.09, 0.03, 4, C((i + k) % 3 ? VIOLET : PALE, 0.72), true, k);
}

function terraceL3(K) {
  const { far, solid, lit, asset, col } = K, Y = L3;
  const corner = UPPER.find(f => f.id === 'l3Corner').poly, [nw, ne, se, sw] = corner;
  const N = nw[1], S = se[1], door = (nw[0] + ne[0]) / 2;   // the café door: middle of the north front
  const westAt = (z) => nw[0] + (sw[0] - nw[0]) * (z - N) / (S - N);
  // timber deck: boards running east-west
  for (let z = N, i = 0; z < S - 0.02; z += 0.62, i++) {
    const q = cutZ(cutZ(corner, z, 1), z + 0.59, -1);
    if (q.length >= 3) cap(far, q, Y, C(WOOD[(i * 2) % 3]));
  }
  // planters along the slanted west edge, over the escalators
  for (const d of [2, 4.2, 6.4]) {
    const z = N + d, x = westAt(z) + 0.75;
    solid.box(x - 0.32, x + 0.32, Y, Y + 0.55, z - 0.7, z + 0.7, C(0x3a3d44));
    prop(K, x - 0.32, x + 0.32, z - 0.7, z + 0.7, Y, 0.95);
    for (const o of [-0.35, 0.35]) asset('bush', x, Y + 0.5, z + o, { h: 0.55, ry: z + o, tint: 0x6f9a48 });
  }
  // café tables, parasols over three
  const z0 = N + 3.2;
  for (const [x, z, hex, side] of [[door - 7, z0, CREAM, 0.6], [door - 3.4, z0 - 0.1, null], [door + 2.8, z0, 0xc9694a, 0.6], [door + 5.4, z0 + 2.6, null]]) {
    asset('cafeSet', x, Y, z, { s: 1, ry: 0 });
    col(x - 0.5, x + 0.5, z - 0.95, z + 0.95, Y, Y + 1.0, 'prop');
    if (hex) parasol(K, x + side, Y, z, hex, true);
    glowPool(K, x, Y, z, 1.8, 1.6, 0xffc27a, 0.4);
  }
  parasol(K, door + 5.4, Y, z0 + 1, CREAM, true);
  // blue lounge chairs round low tables, along the south side of the terrace
  const BLUE = 0x2b55b8, zc = S - 2.6;
  for (const [u, dz, bx, bz] of [[-8.1, 0, -1, 0], [-6.3, 0, 1, 0], [-7.2, -1.1, 0, -1], [-4.7, 0, -1, 0], [-2.9, 0, 1, 0], [1.6, 0, -1, 0], [3.4, 0, 1, 0], [4.9, 0, 0, 1]]) seat(K, door + u, door + u + 0.75, zc + dz, zc + dz + 0.75, Y, bx, bz, BLUE);
  for (const u of [-6.8, -3.4, 2.9]) {
    const x = door + u, z = zc + 0.4;
    solid.prism(x, z, Y, Y + 0.42, 0.05, 0.05, 4, C(0x2a2a30), false); solid.prism(x, z, Y + 0.42, Y + 0.48, 0.28, 0.28, 8, C(0xe8e4da));
    lit.prism(x, z, Y + 0.48, Y + 0.62, 0.05, 0.04, 4, C(0xffc478, 1.2));
    prop(K, x - 0.28, x + 0.28, z - 0.28, z + 0.28, Y, 0.5);
    glowPool(K, x, Y, z, 1.5, 1.4, 0xffb866, 0.4);
  }
  person(K, door - 6, Y - 0.35, zc + 0.35, 0xd8584a); person(K, door + 1.9, Y - 0.35, zc + 0.35, 0x3f7fa8); person(K, door - 2.4, Y, N + 1.6, 0xe7b23c);
}

function loungeL4(K) {
  const { solid, lit, glow } = K, Y = L4;
  const poly = UPPER.find(f => f.id === 'l4Lounge').poly, [nw, ne, se, sw] = poly;
  const south = edgesOf(poly)[2];                                       // the south edge, se -> sw
  const N = nw[1], S = se[1], wall = { ax: nw[0], az: N, tx: 1, tz: 0, nx: 0, nz: 1, len: ne[0] - nw[0] }, U = (x) => x - nw[0];
  const n = (d) => N + d, s = (d) => S - d, x0 = nw[0];

  // ---------- the bar on its dais along the stair house (door4 at u 14..16 stays free) ----------
  solid.box(x0 + 1.2, x0 + 9.6, Y, Y + 0.09, N, n(2.6), C(0x2c2833));
  ebox(glow, wall, 1.2, 9.6, Y + 0.02, Y + 0.07, 2.6, 2.62, C(0xa45cff, 0.9), { sides: false, top: false });
  solid.box(x0 + 2, x0 + 8.8, Y, Y + 1.05, n(1.8), n(2.25), C(0x1e1b24));
  lit_(solid, -0.35, () => solid.box(x0 + 1.85, x0 + 8.95, Y + 1.05, Y + 1.13, n(1.7), n(2.38), C(CREAM)));
  for (const [y, h] of [[0.16, 0.12], [0.93, 0.07]]) ebox(glow, wall, 2, 8.8, Y + y, Y + y + h, 2.25, 2.27, C(0x9b4dff, 1.3), { sides: false, top: false });
  for (let u = 2.4; u < 8.7; u += 0.42) for (const y of [1.3, 1.75]) equad(lit, wall, u, u + 0.14, Y + y, Y + y + 0.22 + K.rng() * 0.12, 0.1, C([0x6fd0c0, 0xe7b23c, 0xc86ad8, 0xf4f0f8][Math.floor(K.rng() * 4)], 0.75));
  for (const y of [1.26, 1.71]) ebox(solid, wall, 2.2, 8.8, Y + y, Y + y + 0.04, 0, 0.2, C(0x8d969c), { sides: false });
  for (let x = x0 + 2.8; x < x0 + 8.5; x += 1.2) { solid.prism(x, n(2.75), Y, Y + 0.7, 0.04, 0.04, 4, C(0x8d969c), false); solid.prism(x, n(2.75), Y + 0.7, Y + 0.78, 0.2, 0.2, 7, C(VIOLET)); }
  prop(K, x0 + 1.85, x0 + 8.95, N, n(2.95), Y, 1.15);
  person(K, x0 + 4.5, Y + 0.09, n(1.2), 0x2e2e33); person(K, x0 + 7.6, Y + 0.09, n(1.2), 0xe7e2d6);

  // ---------- the projection screen with an abstract picture, on the end wall of the street wing ----------
  const [tx0, tz] = S8_TOP[1][3], end = { ax: tx0, az: tz, tx: 1, tz: 0, nx: 0, nz: 1, len: S8_TOP[1][2][0] - tx0 };
  const s0 = 0.45, s1 = end.len - 0.45;
  ebox(solid, end, s0 - 0.1, s1 + 0.1, Y + 0.75, Y + 3.05, 0, 0.1, C(0x1b1d22));
  equad(lit, end, s0, s1, Y + 0.85, Y + 2.95, 0.14, C(0xe8e6f0, 1.15));
  const Q = (u, y) => at(end, s0 + u, Y + 0.85 + y * 0.78, 0.17);
  for (const [a, b, c, hex] of [[[0.2, 0.2], [2.7, 0.35], [1.1, 2.2], 0x8a5ad8], [[1.8, 0.5], [4.6, 1.1], [3.0, 2.45], 0xe86a9a], [[3.3, 0.2], [4.8, 0.25], [4.3, 1.9], 0x3fb8c0], [[0.5, 1.7], [1.9, 2.5], [0.4, 2.5], 0xf2b84a]]) lit.tri(Q(...a), Q(...b), Q(...c), C(hex, 0.75), 0, 0, 1);

  // ---------- sofas and low tables: facing the screen, beside the bar, a group in the middle and a row along the south edge ----------
  const table = (x, z) => {
    solid.box(x - 0.55, x + 0.55, Y + 0.34, Y + 0.42, z - 0.28, z + 0.28, C(0xe8e4da)); solid.box(x - 0.1, x + 0.1, Y, Y + 0.34, z - 0.1, z + 0.1, C(0x2a2a30));
    lit.prism(x, z, Y + 0.42, Y + 0.56, 0.05, 0.04, 4, C(0xffc478, 1));
    prop(K, x - 0.55, x + 0.55, z - 0.28, z + 0.28, Y, 0.45);
    glowPool(K, x, Y, z, 1.6, 1.2, 0xffb866, 0.4);
  };
  const PLUM = 0x6e4aa8;
  seat(K, x0 + 10, x0 + 12.2, n(0.7), n(1.35), Y, 0, -1, CREAM); table(x0 + 11.1, n(2.3));
  for (const [x, hex] of [[tx0 + 0.6, PLUM], [tx0 + 3.2, CREAM]]) seat(K, x, x + 2, s(1.5), s(0.85), Y, 0, 1, hex);
  table(tx0 + 2.9, s(2.6));
  // middle: two facing pairs
  for (const [x, hex] of [[x0 + 4.4, PLUM], [x0 + 10.4, CREAM]]) {
    seat(K, x, x + 2.2, n(5.6), n(6.25), Y, 0, -1, hex); seat(K, x, x + 2.2, n(8.2), n(8.85), Y, 0, 1, hex); table(x + 1.1, n(7.2));
  }
  // along the south edge, below the way
  for (const [x, hex] of [[x0 + 5, PLUM], [x0 + 9.8, CREAM], [x0 + 14.6, PLUM]]) { seat(K, x, x + 2, s(1.35), s(0.7), Y, 0, 1, hex); table(x + 1, s(2.2)); }
  for (const [x, z] of [[x0 + 8.4, s(1.5)], [x0 + 13.2, s(1.5)], [x0 + 8.4, n(7.2)]]) {          // small round tables with stools
    solid.prism(x, z, Y, Y + 0.72, 0.05, 0.05, 4, C(0x2a2a30), false); solid.prism(x, z, Y + 0.72, Y + 0.77, 0.3, 0.3, 8, C(PALE));
    lit.prism(x, z, Y + 0.77, Y + 0.95, 0.07, 0.04, 4, C(0xffc478, 1.4));
    for (const d of [-0.46, 0.46]) solid.prism(x + d, z, Y, Y + 0.5, 0.15, 0.17, 6, C(PLUM));
    prop(K, x - 0.6, x + 0.6, z - 0.28, z + 0.28, Y, 0.75);
    glowPool(K, x, Y, z, 1.3, 1.1, 0xc070ff, 0.6);
  }
  person(K, x0 + 11, Y - 0.26, n(1.05), 0x3f7fa8); person(K, tx0 + 1.6, Y - 0.26, s(1.2), 0xe7b23c); person(K, x0 + 6, Y - 0.26, s(1.05), 0xd8584a); person(K, x0 + 11, Y - 0.26, s(1.05), 0x8a5a9a);
  person(K, x0 + 5.4, Y - 0.26, n(5.9), 0xe7e2d6); person(K, x0 + 11.4, Y - 0.26, n(8.5), 0xd8584a);

  // ---------- flowers along the south edge and round the dais, shut parasols ----------
  const pot = (x, z, h, i) => { solid.prism(x, z, Y, Y + h, 0.19, 0.25, 7, C(0x33303a)); blooms(K, x, Y + h, z, i); prop(K, x - 0.23, x + 0.23, z - 0.23, z + 0.23, Y, 0.75); };
  for (let x = sw[0] + 0.6, i = 0; x < se[0] - 0.3; x += 1.15, i++) pot(x, S - 0.32, 0.45, i);
  [[x0 + 0.5, n(0.6)], [x0 + 0.9, n(3.2)], [x0 + 9.5, n(0.5)], [x0 + 12.8, n(0.5)], [x0 + 17.4, n(0.6)], [x0 + 17.4, n(2.4)], [x0 + 2.2, n(5.4)], [S8_TOP[1][2][0] - 0.5, S - 0.4]].forEach(([x, z], i) => pot(x, z, 0.5, i * 3 + 1));
  for (const [x, z] of [[x0 + 0.8, n(1.8)], [x0 + 9.4, n(3.6)], [x0 + 17.3, n(4.4)], [x0 + 4, s(1.3)], [x0 + 17.4, s(1.3)]]) parasol(K, x, Y, z, PALE, false);

  // ---------- strings of lamps zigzagging both ways over the whole terrace between slim posts ----------
  const north = [0.5, 3.8, 7.2, 10.6, 12.8, S8_CORE.door4.x - x0 + 2.3].map(u => [x0 + u, N + 0.2]),       // none in front of door4
        low = [0, 1, 2, 3, 4, 5].map(i => [sw[0] + 0.12 + i * (se[0] - sw[0] - 0.22) / 5, S - 0.12]);
  const HY = Y + 3.4;
  for (const [x, z] of [...north, ...low]) { solid.prism(x, z, Y, HY + 0.05, 0.045, 0.035, 4, C(0x23252c), false); prop(K, x - 0.05, x + 0.05, z - 0.05, z + 0.05, Y, 2); }
  const strings = [];
  for (let i = 0; i + 1 < north.length; i++) strings.push(i % 2 ? [low[i], north[i + 1]] : [north[i], low[i + 1]], i % 2 ? [north[i], low[i + 1]] : [low[i], north[i + 1]]);
  strings.push([low[0], low[low.length - 1]]);
  for (const [a, b] of strings) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(len / 0.75), sag = Math.min(0.55, len * 0.06);
    const P = (t) => [a[0] + (b[0] - a[0]) * t, HY - 4 * sag * t * (1 - t), a[1] + (b[1] - a[1]) * t];
    for (let k = 0; k < 3; k++) lit.beam(P(k / 3), P((k + 1) / 3), 0.035, C(0xc8944c, 0.7));
    for (let k = 0; k < n; k++) { const q = P((k + 0.5) / n); lit.prism(q[0], q[2], q[1] - 0.21, q[1] - 0.02, 0.05, 0.105, 4, C(0xffcf7a, 2), true); }
  }

  // ---------- the dark cloth skirt over the south edge ----------
  for (let u = 0, i = 0; u < south.len - 0.01; u += 0.42, i++) {
    const v = Math.min(south.len, u + 0.42), a = i % 2 ? 0.2 : 0.11, b = i % 2 ? 0.11 : 0.2;
    solid.quad(at(south, u, Y - 1.55, a), at(south, v, Y - 1.55, b), at(south, v, Y + 0.34, b), at(south, u, Y + 0.34, a), C(i % 2 ? 0x1a1722 : 0x241f30), south.nx, 0, south.nz);
  }
  for (const [u, d] of [[4, 3.2], [8, 3.6], [12, 4.6], [15, 9], [6, 1.6], [15, 2.4]]) glowPool(K, x0 + u, Y, n(d), 2.6, 1.8, 0x9a4cff, 1.1);
  for (const [x, z] of [[x0 + 6.5, s(1.8)], [x0 + 12, n(10)], [ne[0] + 2.5, s(2.4)]]) glowPool(K, x, Y, z, 2.8, 1.8, 0xffb45a, 0.9);
  // violet wash up the wall behind the bar
  for (const x of [x0 + 2.8, x0 + 5.5, x0 + 8.2]) K.pools.quad([x - 1.8, Y, N + 0.12], [x + 1.8, Y, N + 0.12], [x + 1.8, Y + 3.1, N + 0.12], [x - 1.8, Y + 3.1, N + 0.12], C(0x9a3cff, 0.8), 0, 0, 1, [0, 0, 1, 1]);
}
