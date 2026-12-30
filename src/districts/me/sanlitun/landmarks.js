// The S7 flagship (flagship.js) and the north court's diamond (folded-glass atrium, walk-in from the west).
import { PAVILIONS, GROUND } from './layout.js';
import { C, cap } from './geo.js';
import { buildFlagship } from './flagship.js';

export function buildLandmarks(K) { buildFlagship(K); diamond(K); }

function diamond(K) {
  const { far, glass, glow, solid, lit, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.skin === 'diamond'), cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
  const W = (x, z) => [cx - z, cz + x];                       // local (door towards +z) -> world (door towards -x)
  const V = (x, y, z) => [cx - z, y, cz + x];
  const box = (g, x0, x1, y0, y1, z0, z1, c, bottom) => g.box(cx - z1, cx - z0, y0, y1, cz + x0, cz + x1, c, bottom);
  const lcol = (x0, x1, z0, z1, y0, y1, role) => col(cx - z1, cx - z0, cz + x0, cz + x1, y0, y1, role);
  const steel = C(0xc9d2da), dark = C(0x59636e);
  // base ring (chamfered square, door in the south edge), a vertical lower storey, then folded facets
  const BASE = [[-7, 13], [-5, 13], [5, 13], [7, 13], [13, 7], [13, -7], [7, -13], [-7, -13], [-13, -7], [-13, 7]];
  const H0 = 4.4;
  const r0 = BASE.map(([x, z]) => V(x, GROUND, z)), r1 = BASE.map(([x, z]) => V(x, H0, z));
  const ring = (y, pts) => pts.map(([x, z]) => V(x, y, z));
  // crown: points alternate high / low so every facet tilts differently; the table sits off centre
  const polar = (list) => list.map(([deg, r, y]) => { const t = deg * Math.PI / 180; return V(Math.cos(t) * r, y, Math.sin(t) * r); });
  const r2 = polar([[0, 12.6, 7.2], [45, 14.6, 11.2], [90, 12.2, 6.4], [135, 14.4, 10], [180, 13.2, 12], [225, 13.6, 7.6], [270, 12.4, 11.6], [315, 14.8, 8.4]]);
  const r3 = polar([[22, 8.6, 16.2], [94, 6.8, 13.8], [160, 9.2, 17], [236, 7.8, 14.6], [308, 8, 17.4]]);
  const apex = V(-2.4, 19.6, -2.6);
  const edges = new Map();
  const edge = (a, b) => { const k = [a.join(), b.join()].sort().join('|'); if (!edges.has(k)) edges.set(k, [a, b]); };
  const tints = [0xcdeeff, 0x7fb8e8, 0xf0fbff, 0x8f9fe0, 0xa8e6e0];
  let f = 0;
  const facet = (a, b, c) => {
    const mx = (a[0] + b[0] + c[0]) / 3 - cx, mz = (a[2] + b[2] + c[2]) / 3 - cz, my = (a[1] + b[1] + c[1]) / 3;
    const hy = my > 14 ? 8 : my > 9 ? 3 : 1, k = f++;
    // a few cut faces high up are mirrored, never on the south or west side: the crystal must show across the pool and from the spine
    if (my > 9 && mz < 1 && mx > 1 && (k * 5) % 7 < 3) K.gloss.tri(a, b, c, C([0x6ea6d0, 0xc8e6f6, 0x8a98d8][(k * 5) % 7]), mx, hy, mz);
    else glass.tri(a, b, c, C(tints[(k * 3) % 5]), mx, hy, mz);
    edge(a, b); edge(b, c); edge(c, a);
  };
  // lower storey
  for (let i = 0; i < r0.length; i++) {
    const j = (i + 1) % r0.length;
    if (i !== 1) { const mx = (r0[i][0] + r0[j][0]) / 2 - cx, mz = (r0[i][2] + r0[j][2]) / 2 - cz; glass.quad(r0[i], r0[j], r1[j], r1[i], C(tints[i % 3]), mx, 0, mz); edge(r0[i], r0[j]); }
    edge(r1[i], r1[j]); edge(r0[i], r1[i]);
  }
  // stitch two rings by angle
  const stitch = (A, B) => {
    const ang = (p) => (Math.atan2(p[2] - cz, p[0] - cx) + Math.PI * 4) % (Math.PI * 2);
    const sa = [...A].sort((a, b) => ang(a) - ang(b)), sb = [...B].sort((a, b) => ang(a) - ang(b));
    let i = 0, j = 0;
    const na = sa.length, nb = sb.length, aa = (k) => ang(sa[k % na]) + (k >= na ? Math.PI * 2 : 0), bb = (k) => ang(sb[k % nb]) + (k >= nb ? Math.PI * 2 : 0);
    while (i < na || j < nb) {
      if (j >= nb || (i < na && aa(i + 1) < bb(j + 1))) { facet(sa[i % na], sa[(i + 1) % na], sb[j % nb]); i++; }
      else { facet(sb[j % nb], sb[(j + 1) % nb], sa[i % na]); j++; }
    }
  };
  stitch(r1, r2); stitch(r2, r3);
  for (let i = 0; i < r3.length; i++) facet(r3[i], r3[(i + 1) % r3.length], apex);
  for (const [a, b] of edges.values()) {
    const low = a[1] < H0 + 0.1 && b[1] < H0 + 0.1;
    far.beam(a, b, low ? 0.16 : 0.2, steel);
    if (a[1] > 4 && b[1] > 4) { const o = (q) => [q[0] + (q[0] - cx) * 0.012, q[1] + 0.06, q[2] + (q[2] - cz) * 0.012]; glow.beam(o(a), o(b), 0.09, C(0x9fdcff, 0.6)); }
  }
  // portal
  for (const s of [-5, 5]) box(solid, s - 0.1, s + 0.1, GROUND, H0, 12.85, 13.2, steel);
  box(far, -5.4, 5.4, H0 - 0.15, H0 + 0.12, 12.6, 14.4, steel, true);
  box(glow, -5.2, 5.2, H0 - 0.2, H0 - 0.15, 14.2, 14.35, C(0xbfe8ff, 0.7));
  // floor, glowing core: a floating faceted crystal over a lit plinth, ring galleries of light
  cap(far, BASE.map(([x, z]) => W(x, z)), GROUND + 0.04, C(0x2f3743));
  for (let i = 0; i < BASE.length; i++) { const [x, z] = BASE[i]; far.beam([cx, GROUND + 0.075, cz], V(x * 0.96, GROUND + 0.075, z * 0.96), 0.035, C(0x8fa6b8)); glow.beam(V(x * 0.25, GROUND + 0.1, z * 0.25), V(x * 0.93, GROUND + 0.1, z * 0.93), 0.03, C(0x7fd0ff, 0.5)); }
  const gem = (y0, y1, y2, r, n, rot, a, b) => {
    const pt = (i) => { const t = rot + i / n * Math.PI * 2; return V(Math.cos(t) * r, y1, Math.sin(t) * r); };
    for (let i = 0; i < n; i++) {
      const t = rot + (i + 0.5) / n * Math.PI * 2, col_ = C(i % 2 ? a : b, 0.78);
      glow.tri(V(0, y0, 0), pt(i), pt(i + 1), col_, Math.cos(t), -0.5, Math.sin(t)); glow.tri(V(0, y2, 0), pt(i), pt(i + 1), C(i % 2 ? b : a, 0.62), Math.cos(t), 0.5, Math.sin(t));
    }
  };
  gem(4.6, 9.2, 15.4, 2.6, 7, 0.2, 0x8fe0ff, 0x5a9cf0);
  gem(3.4, 4.4, 5.4, 0.8, 5, 0.6, 0xffd9a0, 0xffb070);
  for (const [y, r] of [[6.4, 4.4], [11.8, 4.8]]) for (let i = 0; i < 16; i++) { const t = (i) / 16 * Math.PI * 2, u = (i + 1) / 16 * Math.PI * 2; glow.beam(V(Math.cos(t) * r, y + Math.sin(t * 2) * 0.5, Math.sin(t) * r), V(Math.cos(u) * r, y + Math.sin(u * 2) * 0.5, Math.sin(u) * r), 0.11, C(0xdff4ff, 0.65)); }
  far.prism(cx, cz, GROUND, 1.0, 2.3, 2.0, 8, C(0x1f2630));
  glow.prism(cx, cz, 1.0, 1.06, 1.8, 1.8, 8, C(0x6fc8ff, 0.6));
  col(cx - 2.2, cx + 2.2, cz - 2.2, cz + 2.2, GROUND, 1.6, 'prop');
  // display islands
  for (const [x, z] of [[-7.5, 5], [7.5, 5], [-7.5, -5.5], [7.5, -5.5], [0, -9]]) {
    const [wx, wz] = W(x, z);
    solid.box(wx - 0.7, wx + 0.7, GROUND, 0.85, wz - 1.1, wz + 1.1, C(0xd9dee3));
    lit.flat(wx - 0.55, wx + 0.55, wz - 0.95, wz + 0.95, 0.87, C(0xcfeaff, 0.8));
    for (let k = -1; k <= 1; k++) solid.prism(wx, wz + k * 0.55, 0.87, 1.15 + rng() * 0.3, 0.16, 0.05, 5, C([0xb58cff, 0xffa46e, 0x6ee0c0][k + 1]));
    col(wx - 0.7, wx + 0.7, wz - 1.1, wz + 1.1, GROUND, 1.2, 'prop');
  }
  // walls: thin boxes along the base ring (diagonals stepped), open at the door
  for (let i = 0; i < BASE.length; i++) {
    if (i === 1) continue;
    const [ax, az] = BASE[i], [bx, bz] = BASE[(i + 1) % BASE.length];
    const straight = Math.abs(ax - bx) < 0.01 || Math.abs(az - bz) < 0.01, n = straight ? 1 : 10;
    for (let k = 0; k < n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, x2 = ax + (bx - ax) * (k + 1) / n, z2 = az + (bz - az) * (k + 1) / n;
      lcol(Math.min(x, x2) - 0.15, Math.max(x, x2) + 0.15, Math.min(z, z2) - 0.15, Math.max(z, z2) + 0.15, GROUND, H0, 'wall');
    }
  }
  pool(cx, cz, 14, 14, 0x8fc8ff, 0.4); pool(cx - 15, cz, 5, 7, 0xbfe0ff, 0.5);
}
