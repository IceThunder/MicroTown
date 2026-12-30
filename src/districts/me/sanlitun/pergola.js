// The star-shaped canopy (layout.CANOPY) over the east side of the piazza: folded triangular glass planes on thin steel ribs, standing on two
// slim branching columns, and two sails reaching towards the corner of S8E above the escalators. Light glass: the piazza shows through it.
import { CANOPY, GROUND, L4 } from './layout.js';
import { C } from './geo.js';

const STEEL = 0x50575f, PALE = 0xd9e0e4;
/** heights of the folds: the outline's corners and the middle of its long north and south edges, alternately high and low */
const HIGH = 2.1, LOW = 0.1, HUB = [1374.5, -91, 1.15];
const RING = [[0, HIGH], [0.5, LOW + 0.2], [1, HIGH - 0.4], [2, LOW], [3, HIGH], [4, LOW + 0.2], [4.5, HIGH - 0.3], [5, LOW]];
/** sails [a, b, tip] as [x, y, z] */
const SAILS = [
  [[1388.8, 18.5, -96], [1383.2, 16.7, -88.4], [1398, 17.3, -93]],
  [[1382.5, 16.5, -100.6], [1388.8, 18.5, -96], [1395.6, 17.9, -101]],
];

export function buildPergola(K) {
  const { far, glass, solid, col, pool, pools } = K;
  const { y, poly, cols } = CANOPY, steel = C(STEEL);
  const ring = RING.map(([i, h]) => {
    const a = poly[Math.floor(i)], b = poly[Math.ceil(i) % poly.length], t = i % 1;
    return [a[0] + (b[0] - a[0]) * t, y + h, a[1] + (b[1] - a[1]) * t];
  });
  const hub = [HUB[0], y + HUB[2], HUB[1]];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const up = (p, d) => [p[0], p[1] + d, p[2]];
  /** soft light on the underside, at night only (the pools' material fades with the day) */
  const wash = (a, b, c, k) => pools.quad(up(a, -0.04), up(b, -0.04), up(c, -0.04), up(c, -0.04), C(0xffd9a8, k), 0, -1, 0, [0.5, 0.5, 0.5, 0.5]);
  /** one folded plane: glass, the lattice in it, its light */
  const plane = (a, b, c, k) => {
    glass.tri(a, b, c, C(k % 2 ? 0xe4f4fb : 0x9fcbe0), 0, 1, 0);
    if (!(k % 2)) glass.tri(up(a, 0.03), up(b, 0.03), up(c, 0.03), C(0x9fcbe0), 0, 1, 0);      // every other fold reads a shade deeper
    const m = mix(a, b, 0.5), am = mix(a, c, 0.5), bm = mix(b, c, 0.5);
    solid.beam(am, bm, 0.05, steel); solid.beam(m, c, 0.05, steel); solid.beam(am, m, 0.035, steel); solid.beam(m, bm, 0.035, steel);
    wash(a, b, c, 0.09 + 0.05 * (k % 2));
  };
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length];
    plane(a, b, hub, k);
    far.beam(a, b, 0.24, C(PALE));                              // edge of the star
    far.beam(hub, a, 0.16, k % 2 ? steel : C(PALE));            // fold lines
    solid.prism(a[0], a[2], a[1] - 0.1, a[1] + 0.1, 0.13, 0.13, 6, C(PALE));
  });
  SAILS.forEach(([a, b, tip], k) => {
    plane(a, b, tip, k + 1);
    far.beam(a, tip, 0.14, steel); far.beam(b, tip, 0.12, steel);
    solid.beam(tip, [tip[0], L4, tip[2]], 0.08, steel);         // the tip is held from S8E's roof edge
    col(tip[0] - 0.08, tip[0] + 0.08, tip[2] - 0.08, tip[2] + 0.08, L4, tip[1], 'prop');
  });

  // ---------- the two branching columns ----------
  /** height of the glass at (x, z): the fan triangle that holds the point */
  const roofAt = (x, z) => {
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length], d = (b[2] - hub[2]) * (a[0] - hub[0]) + (hub[0] - b[0]) * (a[2] - hub[2]);
      const u = ((b[2] - hub[2]) * (x - hub[0]) + (hub[0] - b[0]) * (z - hub[2])) / d, v = ((hub[2] - a[2]) * (x - hub[0]) + (a[0] - hub[0]) * (z - hub[2])) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return hub[1] + u * (a[1] - hub[1]) + v * (b[1] - hub[1]);
    }
    return y;
  };
  const FORK = 11.6, white = C(PALE);
  cols.forEach(([x, z], i) => {
    far.prism(x, z, GROUND, FORK, 0.22, 0.15, 8, white, false);
    solid.prism(x, z, GROUND, GROUND + 0.14, 0.36, 0.33, 8, C(0x8d9298));
    col(x - 0.22, x + 0.22, z - 0.22, z + 0.22, GROUND, FORK, 'prop');
    for (let n = 0; n < 4; n++) {                               // branches, each to a point under the glass
      const a = i * 0.9 + n * Math.PI / 2 + 0.5, bx = x + Math.cos(a) * 2.6, bz = z + Math.sin(a) * 1.9;
      const end = [bx, roofAt(bx, bz) - 0.08, bz];
      far.beam([x, FORK - 0.1, z], end, 0.13, white);
      const mid = mix([x, FORK, z], end, 0.55);
      solid.beam(mid, [bx + Math.cos(a + 1.3) * 0.9, roofAt(bx + Math.cos(a + 1.3) * 0.9, bz + Math.sin(a + 1.3) * 0.9) - 0.08, bz + Math.sin(a + 1.3) * 0.9], 0.07, white);
    }
    pool(x, z, 2.2, 2.2, 0xffe6c4, 0.45);
  });
  pool(HUB[0], HUB[1], 11, 9, 0xffd9a8, 0.22);
}
