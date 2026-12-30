// S7, the glass flagship facing the fountain: a wide thin cantilevered roof with a timber soffit, two thick sandstone walls, a
// double-height glass front on the east behind three broad steps, inside a mezzanine over the west with its stair along the north wall
// and a door through the west wall (S7_BACK_DOOR) to the deck behind. Only an abstract ring of light as emblem.
import { PAVILIONS, GROUND, L2, S7_FLOOR, S7_STEPS, S7_BACK_DOOR, AXIS } from './layout.js';
import { C, rect, edgesOf, at, ebox, equad, lit_ } from './geo.js';
import { numberPlaque } from './common.js';

const WALL = 1.5;                                       // the stone side walls
const SOFFIT = 10.7;                                    // timber ceiling, inside and out
const TRAVERTINE = [0xecd3b9, 0xe1c2a3, 0xefdac2, 0xdebd9f, 0xe7caae];

/** coursed stone on an edge: a dark joint plane with blocks 3 cm proud of it, leaving an optional hole {u0,u1,y0,y1} */
export function stone(g, e, u0, u1, y0, y1, k = 1, seed = 0, hole = null, joint = true) {
  const H = 0.62, L = 2.4;
  const pieces = (a, b, lo, hi, f) => {
    if (!hole || hi <= hole.y0 || lo >= hole.y1 || b <= hole.u0 || a >= hole.u1) { f(a, b, lo, hi); return; }
    if (a < hole.u0) f(a, hole.u0, lo, hi);
    if (b > hole.u1) f(hole.u1, b, lo, hi);
    const c = Math.max(a, hole.u0), d = Math.min(b, hole.u1);
    if (lo < hole.y0) f(c, d, lo, hole.y0);
    if (hi > hole.y1) f(c, d, hole.y1, hi);
  };
  if (joint) pieces(u0, u1, y0, y1, (a, b, lo, hi) => equad(g, e, a, b, lo, hi, -0.03, C(0xb49c84, k)));
  for (let y = y0, row = 0; y < y1 - 0.05; y += H, row++) {
    const hi = Math.min(y1, y + H - 0.025), shift = ((row * 0.37 + seed * 0.21) % 1) * L;
    for (let u = u0 - shift, i = 0; u < u1; u += L, i++) {
      const a = Math.max(u0, u), b = Math.min(u1, u + L - 0.02);
      if (b - a > 0.05) pieces(a, b, y, hi, (p, q, r, s) => equad(g, e, p, q, r, s, 0, C(TRAVERTINE[(i * 3 + row * 2 + seed) % 5], k)));
    }
  }
}

export function buildFlagship(K) {
  const { far, glass, glow, solid, lit, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.skin === 'cube'), { x0, x1, z0, z1 } = p, top = p.h;
  const F = S7_FLOOR, xw = x1 + 0.35, cz = (z0 + z1) / 2, mx = x0 + 10, zi0 = z0 + WALL, zi1 = z1 - WALL, gx = x1 - 0.3;
  const E = edgesOf(rect(x0, x1 + 0.35, z0, z1)), side = (nx, nz) => E.find(e => e.nx * nx + e.nz * nz > 0.5);
  const north = side(0, -1), south = side(0, 1), east = side(1, 0), west = side(-1, 0);
  const bronze = C(0x3b342b), white = C(0xeef0ee), bd = S7_BACK_DOOR, bz0 = bd.z - bd.w / 2, bz1 = bd.z + bd.w / 2, doorTop = L2 + 2.7;

  // ---------- stone walls ----------
  const wg = far.g;
  far.g = (y) => -(0.33 + 0.18 * Math.exp(-(y - GROUND) / 2.5));
  stone(far, north, 0, north.len, GROUND, SOFFIT, 1, 1);
  stone(far, south, 0, south.len, GROUND, SOFFIT, 1, 3);
  const wu = (z) => (west.az - z) / -west.tz;                             // position along the west edge of a world z
  const hu = [wu(bz0), wu(bz1)].sort((a, b) => a - b);
  stone(far, west, 0, west.len, GROUND, SOFFIT, 1, 4, { u0: hu[0], u1: hu[1], y0: L2, y1: doorTop });
  for (const [a, b] of [[0, WALL], [east.len - WALL, east.len]]) stone(far, east, a, b, GROUND, SOFFIT, 1, 2);
  far.g = wg;
  // inner faces, warm under the shop light
  const inner = (ax, az, bx, bz, nx, nz) => ({ ax, az, tx: (bx - ax) / Math.hypot(bx - ax, bz - az), tz: (bz - az) / Math.hypot(bx - ax, bz - az), nx, nz, len: Math.hypot(bx - ax, bz - az) });
  const sg = solid.g; solid.g = -0.38;
  stone(solid, inner(x0 + 0.4, zi0, xw, zi0, 0, 1), 0, xw - x0 - 0.4, F, SOFFIT, 1, 2);
  stone(solid, inner(x0 + 0.4, zi1, xw, zi1, 0, -1), 0, xw - x0 - 0.4, F, SOFFIT, 1, 0);
  stone(solid, inner(x0 + 0.4, zi0, x0 + 0.4, zi1, 1, 0), 0, zi1 - zi0, F, SOFFIT, 0.92, 1, { u0: bz0 - zi0, u1: bz1 - zi0, y0: L2, y1: doorTop });
  solid.g = sg;
  // the back door: reveal and bronze frame
  for (const z of [bz0, bz1]) far.box(x0 - 0.04, x0 + 0.44, L2, doorTop, z - 0.06, z + 0.06, bronze);
  far.box(x0 - 0.04, x0 + 0.44, doorTop, doorTop + 0.14, bz0 - 0.06, bz1 + 0.06, bronze, true);
  col(x0, xw, z0, zi0, GROUND, top, 'wall'); col(x0, xw, zi1, z1, GROUND, top, 'wall');
  col(x0, x0 + 0.4, zi0, bz0, GROUND, top, 'wall'); col(x0, x0 + 0.4, bz1, zi1, GROUND, top, 'wall');
  col(x0, x0 + 0.4, bz0, bz1, GROUND, L2 - 0.3, 'wall'); col(x0, x0 + 0.4, bz0, bz1, doorTop, top, 'wall');

  // ---------- roof: thin rim, tapered underside, wide overhang ----------
  const R = { x0: x0 - 1, x1: x1 + 5, z0: z0 - 2.5, z1: z1 + 2.5 }, T = 1.3, rim = top - 0.28;
  const o = [[R.x0, R.z0], [R.x1, R.z0], [R.x1, R.z1], [R.x0, R.z1]], inn = [[R.x0 + 0.6, R.z0 + T], [R.x1 - T, R.z0 + T], [R.x1 - T, R.z1 - T], [R.x0 + 0.6, R.z1 - T]];
  for (let i = 0; i < 4; i++) {
    const a = o[i], b = o[(i + 1) % 4], c = inn[(i + 1) % 4], d = inn[i], nx = [0, 1, 0, -1][i], nz = [-1, 0, 1, 0][i];
    lit_(far, -0.45, () => far.quad([a[0], rim, a[1]], [b[0], rim, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], C(0xf7f7f4), nx, 0, nz));
    lit_(far, -0.6, () => far.quad([a[0], rim, a[1]], [b[0], rim, b[1]], [c[0], SOFFIT - 0.04, c[1]], [d[0], SOFFIT - 0.04, d[1]], C(0xe6e7e3), nx * 0.2, -1, nz * 0.2));
  }
  // from above: a pale overhang round a gravel roof with three rows of skylights, a screened plant yard at the back and planters
  far.flat(R.x0, R.x1, R.z0, R.z1, top, C(0xd9dad6));
  const f = { x0: x0 + 2.5, x1: x1 - 2, z0: z0 + 1.5, z1: z1 - 1.5 };
  far.flat(f.x0 - 0.4, f.x1 + 0.4, f.z0 - 0.4, f.z1 + 0.4, top + 0.04, C(0x9da2a4));
  far.flat(f.x0, f.x1, f.z0, f.z1, top + 0.08, C(0xbab6aa));
  for (const [a, b, c, d] of [[f.x0, f.x1, f.z0 - 0.3, f.z0 - 0.15], [f.x0, f.x1, f.z1 + 0.15, f.z1 + 0.3]]) glow.flat(a, b, c, d, top + 0.12, C(0xffe3b8, 0.6));
  // skylights over the hall (the east half): raised pale frames, blue glass in two panes, warm at night
  for (const z of [cz - 9.5, cz, cz + 9.5]) {
    const a = x0 + 17, b = x1 - 4;
    far.box(a, b, top + 0.08, top + 0.5, z - 2, z + 2, C(0xe6e7e2));
    far.flat(a + 0.3, b - 0.3, z - 1.7, z + 1.7, top + 0.54, C(0x41606f));
    for (let x = a + 0.3 + (b - a - 0.6) / 6, i = 0; i < 5; x += (b - a - 0.6) / 6, i++) far.flat(x - 0.05, x + 0.05, z - 1.7, z + 1.7, top + 0.58, C(0xd9dcd8));
    glow.flat(a + 1, b - 1, z - 0.06, z + 0.06, top + 0.62, C(0xffdca8, 0.45));
  }
  // the plant yard over the mezzanine: a louvred screen with units inside
  { const a = x0 + 4.5, b = x0 + 13.5, c = cz - 8, d = cz + 8;
    for (const [p0, p1, q0, q1] of [[a, b, c, c + 0.2], [a, b, d - 0.2, d], [a, a + 0.2, c + 0.2, d - 0.2], [b - 0.2, b, c + 0.2, d - 0.2]]) far.box(p0, p1, top + 0.08, top + 1.5, q0, q1, C(0x4a4f55));
    for (let z = c + 0.5; z < d - 0.4; z += 0.9) for (const x of [a - 0.05, b + 0.05]) solid.box(x - 0.05, x + 0.05, top + 0.15, top + 1.6, z - 0.1, z + 0.1, C(0xc9ccc8));
    for (let x = a + 0.6; x < b - 0.4; x += 0.9) for (const z of [c - 0.05, d + 0.05]) solid.box(x - 0.1, x + 0.1, top + 0.15, top + 1.6, z - 0.05, z + 0.05, C(0xc9ccc8));
    for (const z of [cz - 5, cz, cz + 5]) far.box(a + 1.5, b - 1.5, top + 0.08, top + 1.1, z - 1.4, z + 1.4, C(0x8d9196));
    for (const z of [cz - 5, cz, cz + 5]) solid.prism((a + b) / 2, z, top + 1.1, top + 1.2, 1, 1, 8, C(0x2c3036));
  }
  // planter strips along both long edges
  for (const z of [f.z0 + 0.7, f.z1 - 0.7]) for (let x = x0 + 6; x < x1 - 8; x += 7) {
    far.box(x, x + 4.5, top + 0.08, top + 0.45, z - 0.45, z + 0.45, C(0x6a5a48));
    for (let k = 0; k < 4; k++) far.prism(x + 0.6 + k * 1.1, z, top + 0.45, top + 1, 0.45, 0.14, 5, C(k % 2 ? 0x5f8a3a : 0x76a046));
  }
  ebox(glow, east, -2.5, east.len + 2.5, rim + 0.03, rim + 0.08, 5.0, 5.03, C(0xffdcae, 0.55), { sides: false });
  // timber soffit: narrow boards running east-west, from inside out under the overhang
  const sx0 = inn[0][0], sx1 = inn[1][0], sz0 = inn[0][1], sz1 = inn[2][1], WOODS = [0xdca86c, 0xcf985c, 0xe6b67c, 0xd6a066];
  lit_(solid, -0.4, () => solid.flat(sx0, sx1, sz0, sz1, SOFFIT, C(0x8a6440), -1));
  lit_(solid, -0.55, () => { for (let z = sz0, i = 0; z < sz1 - 0.05; z += 0.34, i++) solid.flat(sx0, sx1, z, Math.min(sz1, z + 0.3), SOFFIT - 0.035, C(WOODS[(i * 3 + (i >> 2)) % 4]), -1); });
  for (let x = sx0 + 1.6; x < sx1 - 0.6; x += 3.1) for (let z = sz0 + 1.3; z < sz1 - 0.6; z += 3.4) glow.flat(x - 0.09, x + 0.09, z - 0.09, z + 0.09, SOFFIT - 0.07, C(0xfff0d8, 1), -1);

  // ---------- plinth, floor and the three broad steps ----------
  far.box(x0 + 0.4, x1, GROUND, F - 0.035, zi0, zi1, C(0xbdb29c));
  for (let x = x0 + 0.4, i = 0; x < x1 - 0.01; x += 2.4, i++) for (let z = zi0, j = 0; z < zi1 - 0.01; z += 3, j++) lit_(solid, -0.3, () => solid.flat(x, Math.min(x1, x + 2.37), z, Math.min(zi1, z + 2.97), F, C([0xead7ba, 0xe2cdae, 0xefdfc4][(i + j) % 3])));
  col(x0, x1, zi0, zi1, GROUND, F, 'floor');
  const st = S7_STEPS, run = (st.x1 - st.x0) / st.n, rise = (F - GROUND) / st.n;
  for (let k = 0; k < st.n; k++) {
    const xb = st.x1 - k * run, xa = xb - run, y = GROUND + (k + 1) * rise;
    far.box(xa, xb, GROUND, y, st.z0, st.z1, C(k % 2 ? 0xc9c2b4 : 0xd8d1c2));
    glow.quad([xb + 0.035, y - 0.11, st.z0 + 0.2], [xb + 0.035, y - 0.11, st.z1 - 0.2], [xb + 0.035, y - 0.06, st.z1 - 0.2], [xb + 0.035, y - 0.06, st.z0 + 0.2], C(0xffcf90, 0.6), 1, 0, 0);
    col(xa, xb, st.z0, st.z1, GROUND, y, k === st.n - 1 ? 'floor' : 'stair');
  }

  // ---------- the glass front ----------
  const half = 2.7, d0 = cz - half, d1 = cz + half, head = F + 3.5;
  const pane = (a, b, y0, y1) => glass.quad([gx, y0, a], [gx, y0, b], [gx, y1, b], [gx, y1, a], C(0xd8eef4), 1, 0, 0);
  pane(zi0, d0, F, SOFFIT); pane(d1, zi1, F, SOFFIT); pane(d0, d1, head, SOFFIT);
  const mull = [zi0 + 0.05, zi1 - 0.05];
  for (let i = 1; i < 3; i++) mull.push(zi0 + (d0 - zi0) * i / 3, d1 + (zi1 - d1) * i / 3);
  for (const z of mull) far.box(gx - 0.07, gx + 0.07, F, SOFFIT, z - 0.035, z + 0.035, bronze);
  for (const z of [d0, d1]) far.box(gx - 0.1, gx + 0.1, F, SOFFIT, z - 0.06, z + 0.06, bronze);
  far.box(gx - 0.05, gx + 0.05, head, SOFFIT, cz - 0.03, cz + 0.03, bronze);
  far.box(gx - 0.1, gx + 0.1, head - 0.06, head + 0.06, zi0, zi1, bronze, true);
  for (const [a, b] of [[zi0, d0], [d1, zi1]]) far.box(gx - 0.08, gx + 0.08, F, F + 0.07, a, b, bronze);
  for (const [z, s] of [[d0, 1], [d1, -1]]) {                       // the two door leaves, swung in against the jambs
    glass.quad([gx - 1.5, F, z + s * 0.1], [gx - 0.1, F, z + s * 0.1], [gx - 0.1, head - 0.1, z + s * 0.1], [gx - 1.5, head - 0.1, z + s * 0.1], C(0xd8eef4), 0, 0, s);
    far.box(gx - 1.55, gx - 1.47, F, head - 0.1, z + s * 0.1 - 0.03, z + s * 0.1 + 0.03, bronze);
    col(gx - 1.55, gx, z + s * 0.1 - 0.05, z + s * 0.1 + 0.05, F, head, 'wall');
  }
  col(gx - 0.1, gx + 0.1, zi0, d0, GROUND, top, 'wall'); col(gx - 0.1, gx + 0.1, d1, zi1, GROUND, top, 'wall'); col(gx - 0.1, gx + 0.1, d0, d1, head, top, 'wall');
  // emblem: a slim ring of light hung behind the upper glass
  const ring = (i) => { const a = i / 28 * Math.PI * 2; return [gx - 0.5, 9.95 + Math.sin(a) * 0.55, cz + Math.cos(a) * 0.55]; };
  for (let i = 0; i < 28; i++) glow.beam(ring(i), ring(i + 1), 0.09, C(0xffffff, 0.95));
  solid.beam([gx - 0.5, 10.5, cz], [gx - 0.5, SOFFIT, cz], 0.02, C(0x55585c));

  // ---------- mezzanine ----------
  col(x0, mx, zi0, zi1, L2 - 0.3, L2, 'floor');
  far.box(x0 + 0.4, mx, L2 - 0.3, L2 - 0.035, zi0, zi1, C(0xe7e2d6), true);
  for (let x = x0 + 0.4, i = 0; x < mx - 0.01; x += 1.2, i++) lit_(solid, -0.38, () => solid.flat(x, Math.min(mx, x + 1.17), zi0, zi1, L2, C(i % 2 ? 0xd8ac7a : 0xcb9e6c)));
  lit_(solid, -0.48, () => solid.flat(x0 + 0.5, mx - 0.1, zi0 + 0.1, zi1 - 0.1, L2 - 0.335, C(0xe8c9a0), -1));
  // the slab edge: one clean pale band from wall to wall
  lit_(solid, -0.7, () => solid.quad([mx + 0.035, L2 - 0.36, zi0], [mx + 0.035, L2 - 0.36, zi1], [mx + 0.035, L2 + 0.03, zi1], [mx + 0.035, L2 + 0.03, zi0], C(0xf6f2ea), 1, 0, 0));
  for (let x = x0 + 2; x < mx - 1; x += 2.8) for (let z = zi0 + 2; z < zi1 - 1; z += 3.2) glow.flat(x - 0.12, x + 0.12, z - 0.12, z + 0.12, L2 - 0.37, C(0xfff0d8, 0.95), -1);
  glow.box(mx + 0.04, mx + 0.07, L2 - 0.44, L2 - 0.37, zi0 + 0.1, zi1 - 0.1, C(0xffe6c0, 0.8));

  // ---------- interior stair along the north wall, rising west ----------
  const w0 = zi0 + 0.15, w1 = w0 + 1.8, n = Math.ceil((L2 - F) / 0.2), r = (L2 - F) / n, t = 0.31, foot = mx + n * t;
  for (let i = 0; i < n; i++) {
    const x = foot - (i + 1) * t, y = F + (i + 1) * r;
    col(x, x + t, zi0, w1, Math.max(F, y - 0.5), y, 'stair');
    lit.shaded(x, x + t + 0.03, y - 0.09, y, w0, w1, C(0xe4d5ba, 0.85));
  }
  far.beam([foot, F - 0.05, w1 - 0.12], [mx, L2 - 0.2, w1 - 0.12], 0.14, bronze); far.beam([foot, F - 0.05, w0 + 0.12], [mx, L2 - 0.2, w0 + 0.12], 0.14, bronze);
  glass.quad([foot, F + 0.1, w1], [mx, L2, w1], [mx, L2 + 1.05, w1], [foot, F + 1.15, w1], C(0xd8eef4), 0, 0, 1);
  far.beam([foot, F + 1.17, w1], [mx, L2 + 1.07, w1], 0.06, bronze);
  for (let i = 0; i < n; i += 2) col(foot - Math.min(n, i + 2) * t, foot - i * t, w1 - 0.05, w1 + 0.05, F + i * r, F + (i + 2) * r + 1.1, 'rail');
  // balustrade along the mezzanine edge, open at the stair head
  glass.quad([mx - 0.04, L2, w1], [mx - 0.04, L2, zi1], [mx - 0.04, L2 + 1.05, zi1], [mx - 0.04, L2 + 1.05, w1], C(0xd8eef4), 1, 0, 0);
  far.beam([mx - 0.04, L2 + 1.07, w1], [mx - 0.04, L2 + 1.07, zi1], 0.07, bronze);
  col(mx - 0.1, mx, w1, zi1, L2, L2 + 1.1, 'rail');

  // ---------- long tables with devices, people, the screen on the back wall ----------
  const table = (x, za, zb, y) => {
    lit.shaded(x - 0.55, x + 0.55, y + 0.84, y + 0.94, za, zb, C(0xf0c48c, 1));
    for (const z of [za + 0.12, zb - 0.24]) lit.shaded(x - 0.45, x + 0.45, y, y + 0.84, z, z + 0.12, C(0xb48a60, 0.8));
    for (let z = za + 0.45, i = 0; z < zb - 0.3; z += 0.7, i++) {
      const dx = i % 2 ? 0.22 : -0.22;
      lit.quad([x + dx, y + 0.97, z - 0.13], [x + dx, y + 0.97, z + 0.13], [x + dx - 0.07, y + 1.17, z + 0.13], [x + dx - 0.07, y + 1.17, z - 0.13], C([0x8fd0ff, 0xffd8a8, 0xc4f0d4][i % 3], 0.75), 1, 0.3, 0);
    }
    col(x - 0.55, x + 0.55, za, zb, y, y + 0.95, 'prop');
  };
  for (const x of [x1 - 5, x1 - 10.5]) { table(x, cz - 6, cz - 2, F); table(x, cz + 2, cz + 6, F); }
  table(x0 + 6.2, cz - 4.6, cz - 1.4, L2); table(x0 + 6.2, cz - 0.4, cz + 2.4, L2);
  const person = (x, z, y, k) => {
    const c = C([0x2e3440, 0x5a3b33, 0x2f4a48, 0x6a6258, 0x39323f][k % 5]);
    solid.box(x - 0.11, x + 0.11, y, y + 0.82, z - 0.15, z + 0.15, C(0x23252b));
    solid.prism(x, z, y + 0.82, y + 1.48, 0.25, 0.19, 5, c);
    solid.prism(x, z, y + 1.52, y + 1.8, 0.13, 0.11, 5, C(0x7a5a48));
  };
  [[x1 - 3.6, cz - 4], [x1 - 6.3, cz + 3.1], [x1 - 9, cz - 3.3], [x1 - 11.8, cz + 4.6], [x1 - 4.2, cz + 6.4], [x1 - 7.5, cz + 0.9]].forEach(([x, z], i) => { person(x, z, F, i); col(x - 0.2, x + 0.2, z - 0.2, z + 0.2, F, F + 1.8, 'prop'); });
  [[x0 + 8, cz - 3.4], [x0 + 7.6, cz + 3.6], [x0 + 4.6, cz - 2.2], [x0 + 9.2, cz + 6.3]].forEach(([x, z], i) => person(x, z, L2, i + 2));
  const sa = cz - 6.6, sb = cz + 2.4, HUES = [0x5a3fd0, 0xc2387e, 0xe8625a, 0xf29c48, 0xf2c86a, 0x58b8c8];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) {
    const z = sa + (sb - sa) * i / 12, y = 7 + j * 0.62, k = Math.floor(i * 0.42 + Math.sin(i * 0.7 + j * 1.3) + 1.2 + rng() * 0.4) % HUES.length;
    lit.quad([x0 + 0.47, y, z], [x0 + 0.47, y, z + (sb - sa) / 12], [x0 + 0.47, y + 0.62, z + (sb - sa) / 12], [x0 + 0.47, y + 0.62, z], C(HUES[k], 0.66), 1, 0, 0);
  }
  // two product walls under the mezzanine: lit niches with shelves of small things
  for (const za of [zi0 + 1.6, zi1 - 5.6]) for (const y of [1.3, 2.2, 3.1]) {
    lit.quad([x0 + 0.47, y, za], [x0 + 0.47, y, za + 4], [x0 + 0.47, y + 0.62, za + 4], [x0 + 0.47, y + 0.62, za], C(0xf6e2c0, 0.62), 1, 0, 0);
    for (let k = 0; k < 6; k++) lit.quad([x0 + 0.51, y + 0.08, za + 0.3 + k * 0.62], [x0 + 0.51, y + 0.08, za + 0.62 + k * 0.62], [x0 + 0.51, y + 0.42, za + 0.62 + k * 0.62], [x0 + 0.51, y + 0.42, za + 0.3 + k * 0.62], C(HUES[(k + y * 10 | 0) % 6], 0.42), 1, 0, 0);
  }
  // warm wall washers behind the glass
  for (const z of [zi0 + 0.05, zi1 - 0.05]) for (const x of [x0 + 12, x0 + 17, x0 + 22]) glow.box(x - 0.05, x + 0.05, 6.4, 9.8, z - 0.02, z + 0.02, C(0xffdcae, 0.7));

  numberPlaque(K, east, 0.75, p.no, 2.15, 0.08); numberPlaque(K, east, east.len - 0.75, p.no, 2.15, 0.08);
  pool(st.x1 + 3, cz, 5, 12, 0xffd9a8, 0.6); pool(Math.min(st.x1 + 8, AXIS), cz, 6, 8, 0xffd9a8, 0.25);
  pool(x0 + 12, z0 - 1.5, 13, 3, 0xffd9a8, 0.35); pool(x0 + 12, z1 + 1.5, 13, 3, 0xffd9a8, 0.35);
}
