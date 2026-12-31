// S10W: the sharp glass wedge leaning on the corner tower (S10), a walk-in outdoor store with a café counter: in at the second floor from the hub
// (north), down the stair inside, out to the promenade (south). Blue-grey reflective curtain wall above clear shop glazing, one folded roof rising
// to a knife-sharp apex beside the tower, a turquoise beam and a pale pink pylon. The wall towards the tower is a closed party wall.
import { GROUND, L2, L3, WEDGE_UPPER_DOOR, WEDGE_LOWER_DOOR, WEDGE_STAIR } from './layout.js';
import { C, edgesOf, at, ebox, equad, cap, lit_ } from './geo.js';
import { shopSign, numberSign, arrowSign } from './signs.js';
import { polyColliders } from './common.js';

const EAVE = 5.2, UPPER = 10.2, DOOR_H = 3, PARTY = 1;        // ceiling of the second floor; index of the party-wall edge
/** roof height at each corner of layout's S10W outline: nw, ne, se (the apex, beside the tower), sw */
const TOP = [12.8, 16.6, 19, 11.8];
const PANES = [0x6f93ae, 0x88a8c0, 0x5a7d9a, 0x9db9cc, 0x4d6c88, 0x7b9bb4];
const STORE = 15;                                              // sign cell of the fictional outdoor store 叠峰户外

/** convex polygon [[x,z]] cut to the side k * (p[axis] - v) >= 0 */
function cut(poly, axis, v, k) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = (a[axis] - v) * k, fb = (b[axis] - v) * k;
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function buildPrism(K, p) {
  const { far, gloss, glass, glow, solid, signs, pools, rng, col } = K;
  // the store's inside is painted into the solid mesh with a gentle self-glow by day and night: the emissive mesh is turned
  // up after dark (for shop windows seen from outside) and a whole white room in it burns out
  const lit = new Proxy(solid, { get: (g, k) => typeof g[k] !== 'function' ? g[k] : (...a) => { const p = g.g; g.g = -0.42; try { return g[k](...a); } finally { g.g = p; } } });
  const poly = p.poly, E = edgesOf(poly);
  /** door opening on edge i as [u0, u1, y0, y1] */
  const doorOn = (i) => {
    const e = E[i], d = i === 0 ? { ...WEDGE_UPPER_DOOR, y: L2 } : i === 2 ? { ...WEDGE_LOWER_DOOR, y: GROUND } : null;
    if (!d) return null;
    const u = (d.x - e.ax) * e.tx + (d.z - e.az) * e.tz;
    return [u - d.w / 2, u + d.w / 2, d.y, d.y + DOOR_H];
  };

  // ---------- shell colliders: thin walls just inside the outline, open only at the two doors ----------
  const wall = (e, u0, u1, y0, y1) => {
    const n = Math.ceil((u1 - u0) / (Math.abs(e.tx) > 0.99 || Math.abs(e.tz) > 0.99 ? 40 : 0.4));
    for (let k = 0; k < n; k++) {
      const a = at(e, u0 + (u1 - u0) * k / n, 0, 0), b = at(e, u0 + (u1 - u0) * (k + 1) / n, 0, -0.24);
      col(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), y0, y1, 'wall');
    }
  };
  E.forEach((e, i) => {
    const d = doorOn(i);
    if (!d) { wall(e, 0, e.len, GROUND, p.h); return; }
    wall(e, 0, d[0], GROUND, p.h); wall(e, d[1], e.len, GROUND, p.h);
    if (d[2] > GROUND) wall(e, d[0], d[1], GROUND, d[2] - 0.3);
    wall(e, d[0], d[1], d[3], p.h);
  });

  // ---------- second floor with its stair well ----------
  const s = WEDGE_STAIR, x0 = s.from[0] - s.w / 2, x1 = s.from[0] + s.w / 2, zHead = s.to[1], zWell = s.from[1] - 4.4;                  // the floor covers the foot of the stair only as far as there is headroom
  const between = cut(cut(poly, 1, zHead, 1), 1, zWell, -1);
  const floors = [cut(poly, 1, zHead, -1), cut(poly, 1, zWell, 1), cut(between, 0, x0, -1), cut(between, 0, x1, 1)];
  for (const f of floors) {
    polyColliders(col, f, L2 - 0.3, L2, 'floor');
    cap(lit, f, L2 + 0.004, C(0xc9bca6, 0.62)); cap(lit, f, L2 - 0.3, C(0xf2eee4, 0.66), -1);
  }
  cap(lit, poly, GROUND + 0.07, C(0xbfb3a0, 0.62));                 // well above the promenade's paving strips
  cap(lit, poly, UPPER, C(0xf4f0e6, 0.66), -1);
  cap(far, poly, UPPER + 0.06, C(0xc9d0d6));
  // the well's cut edges and its glass guard (the north end is the stair head)
  for (const [ax, az, bx, bz, nx, nz] of [[x0, zHead, x0, zWell, 1, 0], [x1, zHead, x1, zWell, -1, 0], [x0, zWell, x1, zWell, 0, -1]]) {
    lit.quad([ax, L2 - 0.3, az], [bx, L2 - 0.3, bz], [bx, L2 + 0.004, bz], [ax, L2 + 0.004, az], C(0x3a3f46), nx, 0, nz);
    glass.quad([ax, L2, az], [bx, L2, bz], [bx, L2 + 1.05, bz], [ax, L2 + 1.05, az], C(0xd6eef6), nx, 0, nz);
    solid.beam([ax, L2 + 1.08, az], [bx, L2 + 1.08, bz], 0.07, C(0x8d969c));
    col(Math.min(ax, bx) - 0.05, Math.max(ax, bx) + 0.05, Math.min(az, bz) - 0.05, Math.max(az, bz) + 0.05, L2, L2 + 1.1, 'rail');
  }
  // the stair, climbing north
  const n = Math.ceil((L2 - GROUND) / 0.2), rise = (L2 - GROUND) / n, run = (s.from[1] - s.to[1]) / n;
  for (let i = 0; i < n; i++) {
    const y = GROUND + (i + 1) * rise, z1 = s.from[1] - i * run, z0 = z1 - run;
    col(x0, x1, z0, z1, Math.max(GROUND, y - 0.45), y, 'stair');
    lit.flat(x0, x1, z0, z1, y, C(i % 2 ? 0xb99a72 : 0xae8f68, 0.66));
    lit.quad([x0, y - rise, z1], [x1, y - rise, z1], [x1, y, z1], [x0, y, z1], C(0x5e4c3c, 0.6), 0, 0, 1);
  }
  // boxed in below: side walls under the pitch and a wall under the stair head, nothing to see or walk into
  for (const [x, nx] of [[x0, -1], [x1, 1]]) {
    lit.quad([x, GROUND, s.from[1]], [x, GROUND, zHead], [x, L2 - 0.3, zHead], [x, GROUND + rise, s.from[1]], C(0xe4dfd4, 0.55), nx, 0, 0);
    for (let i = 2; i < n; i += 2) col(x - 0.06, x + 0.06, s.from[1] - Math.min(n, i + 2) * run, s.from[1] - i * run, GROUND, GROUND + i * rise, 'wall');
  }
  lit.quad([x0, GROUND, zHead], [x1, GROUND, zHead], [x1, L2 - 0.3, zHead], [x0, L2 - 0.3, zHead], C(0xe4dfd4, 0.55), 0, 0, -1);
  col(x0, x1, zHead, zHead + 0.1, GROUND, L2 - 0.6, 'wall');
  for (const x of [x0 + 0.05, x1 - 0.05]) {
    glass.quad([x, GROUND + 0.1, s.from[1]], [x, L2 + 0.1, s.to[1]], [x, L2 + 1.05, s.to[1]], [x, GROUND + 1.05, s.from[1]], C(0xd6eef6), 1, 0, 0);
    solid.beam([x, GROUND + 1.08, s.from[1]], [x, L2 + 1.08, s.to[1]], 0.07, C(0x8d969c));
    for (let i = 0; i < n; i += 2) {
      const y = GROUND + i * rise;
      col(x - 0.06, x + 0.06, s.from[1] - Math.min(n, i + 2) * run, s.from[1] - i * run, y, y + 2 * rise + 1.1, 'rail');
    }
  }

  // ---------- the outside: clear shop glass below, reflective panes above, fine white grid ----------
  const white = C(0xe9eef0), dark = C(0x2c3a48);
  E.forEach((e, i) => {
    const h0 = TOP[i], h1 = TOP[(i + 1) % TOP.length], h = (u) => h0 + (h1 - h0) * u / e.len, d = doorOn(i);
    const P = (u, y, dd = 0) => at(e, u, y, dd);
    const m = Math.max(1, Math.round(e.len / 1.9)), du = e.len / m;
    for (let k = 0; k < m && i !== PARTY; k++) {               // the party side stands against the tower: nothing to see from there
      const u0 = k * du, u1 = u0 + du;
      gloss.g = 0.12 + rng() * 0.2;
      gloss.quad(P(u0, UPPER), P(u1, UPPER), P(u1, h(u1)), P(u0, h(u0)), C(PANES[Math.floor(rng() * PANES.length)], i === 2 ? 1.1 : 1.45), e.nx, 0, e.nz);
      gloss.g = 0;
      for (let y = UPPER + 0.4; y + 1.3 < Math.min(h(u0), h(u1)); y += 1.5) if (rng() < 0.3) pools.quad(P(u0 + 0.1, y, 0.02), P(u1 - 0.1, y, 0.02), P(u1 - 0.1, y + 1.2, 0.02), P(u0 + 0.1, y + 1.2, 0.02), C(0xffc47a, 0.25 + rng() * 0.3), e.nx, 0, e.nz, [0.5, 0.5, 0.5, 0.5]);
    }
    const inner = { ...e, nx: -e.nx, nz: -e.nz, ax: e.ax - e.nx * 0.2, az: e.az - e.nz * 0.2 };      // the same face seen from inside
    if (i !== PARTY) {
      // inner faces of sill and floor bands: no slit between glass, slab and ceiling
      for (const [lo, hi] of [[GROUND, GROUND + 0.2], [EAVE - 0.3, L2], [UPPER - 0.4, UPPER]]) for (const [a, b] of d && d[2] < hi - 0.05 && d[3] > lo + 0.05 ? [[0, d[0]], [d[1], e.len]] : [[0, e.len]]) equad(lit, inner, a, b, lo, hi, 0, C(0x3a4652, 0.7));
      // clear glazing of both floors, left open at the door
      const spans = (lo, hi) => (d && d[2] < hi && d[3] > lo ? [[0, d[0]], [d[1], e.len]] : [[0, e.len]]);
      for (const [lo, hi] of [[GROUND + 0.2, EAVE - 0.3], [L2, UPPER - 0.4]]) {
        for (const [a, b] of spans(lo, hi)) if (a < b - 0.1) equad(glass, e, a, b, lo, hi, -0.06, C(0xcfe6f2));
        if (d && d[3] + 0.9 < hi && d[3] > lo) equad(glass, e, d[0], d[1], d[3] + 0.9, hi, -0.06, C(0xcfe6f2));
        for (let k = 0; k <= m; k++) { const u = Math.min(e.len - 0.05, Math.max(0.05, k * du)); if (!(d && d[2] < hi && d[3] > lo && u > d[0] - 0.05 && u < d[1] + 0.05)) equad(solid, e, u - 0.04, u + 0.04, lo, hi, -0.02, dark); }
      }
      ebox(far, e, 0, e.len, EAVE - 0.3, L2 + 0.004, -0.2, i === 0 ? 0 : 0.03, dark, { sides: false, top: false, bottom: false });   // floor band
      ebox(far, e, 0, e.len, UPPER - 0.4, UPPER, -0.2, 0.03, dark, { sides: false, top: false, bottom: false });
    } else {
      // party wall: closed, and white inside with shelving on both floors
      for (const [lo, hi] of [[GROUND, L2 - 0.3], [L2, UPPER]]) {
        equad(lit, { ...e, nx: -e.nx, nz: -e.nz, ax: e.ax - e.nx * 0.26, az: e.az - e.nz * 0.26 }, 0, e.len, lo, hi, 0, C(0xf1ebdf, 0.66));
        for (let u = 1.2; u < e.len - 2.4; u += 3) {
          for (const y of [0.9, 1.9]) {
            ebox(lit, e, u, u + 2.4, lo + y, lo + y + 0.07, -0.7, -0.27, C(0x8b6b4a, 0.7), { bottom: false });
            for (let v = u + 0.2; v < u + 2.1; v += 0.55) equad(lit, { ...e, nx: -e.nx, nz: -e.nz }, v, v + 0.34, lo + y + 0.07, lo + y + 0.4 + rng() * 0.3, 0.5, C([0xe2533f, 0x2f8f86, 0xf2a51c, 0x3c5a9a, 0x3a3d40][Math.floor(rng() * 5)], 0.62));
          }
          const a = at(e, u, 0, -0.24), b = at(e, u + 2.4, 0, -0.75);
          col(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), lo, lo + 2, 'prop');
        }
      }
    }
    // fine white grid over the upper wall
    if (i !== PARTY) for (let k = 0; k <= m; k++) { const u = Math.min(e.len - 0.035, Math.max(0.035, k * du)); equad(solid, e, u - 0.035, u + 0.035, UPPER, h(u), 0.035, white); }
    for (let y = UPPER + 1.5; i !== PARTY && y < Math.max(h0, h1) - 0.2; y += 1.5) {
      let a = 0, b = e.len;                                    // only under the sloping edge
      if (h0 < y) a = e.len * (y - h0) / (h1 - h0); if (h1 < y) b = e.len * (y - h0) / (h1 - h0);
      if (b - a > 0.3) equad(solid, e, a, b, y - 0.03, y + 0.03, 0.04, white);
    }
    far.beam(P(0, h0, 0.02), P(e.len, h1, 0.02), 0.22, C(0xf4f7f8));                    // knife edge
    if (i !== PARTY) glow.quad(P(0, h0 - 0.22, 0.14), P(e.len, h1 - 0.22, 0.14), P(e.len, h1 - 0.16, 0.14), P(0, h0 - 0.16, 0.14), C(0xbfeaff, 0.6), e.nx, 0, e.nz);
    far.beam(P(0, GROUND, -0.02), P(0, h0, -0.02), 0.16, C(0xdfe5e9));
    if (d) {                                                   // door frame, the store's name over it, a light above
      for (const u of [d[0], d[1]]) ebox(solid, e, u - 0.08, u + 0.08, d[2], d[3], -0.2, i === 0 ? 0 : 0.08, dark, { bottom: false });
      ebox(solid, e, d[0] - 0.08, d[1] + 0.08, d[3], d[3] + 0.9, -0.2, i === 0 ? 0 : 0.09, dark, { sides: false });
      equad(lit, inner, d[0], d[1], d[3], d[3] + 0.9, 0.005, C(0x3a4652, 0.7));
      shopSign(signs, e, (d[0] + d[1]) / 2, d[3] + 0.14, 0.62, STORE, i === 0 ? 0.03 : 0.12, 0xfff3df);
      ebox(glow, e, d[0], d[1], d[3] - 0.06, d[3], -0.1, i === 0 ? 0 : 0.1, C(0x53d8d0, 0.8), { sides: false });
    }
  });
  thirdFloor(E[0]);
  /** the closed front at L3 towards the hub and S9's third-floor walk (layout l3Hub / l3S9), where the sloping roof leaves headroom: a lit
   *  café behind dark frames, its doors in front of the hub, the store's name on the fascia */
  function thirdFloor(e) {
    const h = (u) => TOP[0] + (TOP[1] - TOP[0]) * u / e.len, u1 = e.len - 0.3, y0 = L3, head = L3 + 2.6, sign = head + 0.75;
    const u0 = Math.max(0.3, (sign + 0.2 - TOP[0]) * e.len / (TOP[1] - TOP[0])), door = WEDGE_UPPER_DOOR.x - e.ax, dark3 = C(0x1d242c);
    if (u1 - u0 < 4 || h(u0) < sign) return;
    lit_(solid, -0.5, () => equad(solid, e, u0, u1, y0, head, 0.07, C(0xc79c6a, 0.6)));
    const n = Math.round((u1 - u0) / 2.2), w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) {                              // counters and hanging lamps behind the glass
      const u = u0 + (i + 0.5) * w;
      if (Math.abs(u - door) > 1.8) equad(solid, e, u - 0.6, u + 0.6, y0 + 0.05, y0 + 1.0, 0.1, C(0x6a4a34));
      lit_(solid, -0.9, () => equad(solid, e, u - 0.14, u + 0.14, head - 0.6, head - 0.45, 0.1, C(0xfff0d0)));
    }
    equad(glass, e, u0, u1, y0, head, 0.14, C(0xcfe6f2));
    for (let i = 0; i <= n; i++) { const u = u0 + i * w; if (Math.abs(u - door) > 1.25) ebox(solid, e, u - 0.05, u + 0.05, y0, head, 0.08, 0.18, dark3, { top: false, bottom: false }); }
    for (const du of [-1.1, 0, 1.1]) ebox(solid, e, door + du - 0.06, door + du + 0.06, y0, y0 + 2.4, 0.08, 0.2, dark3, { bottom: false });
    ebox(solid, e, door - 1.16, door + 1.16, y0 + 2.34, y0 + 2.46, 0.08, 0.2, dark3);
    ebox(far, e, u0 - 0.1, u1 + 0.1, head, sign, 0, 0.22, dark3);
    ebox(glow, e, u0, u1, head - 0.06, head, 0.14, 0.2, C(0x53d8d0, 0.8), { sides: false });
    shopSign(signs, e, Math.max(u0 + 2.2, door - 4.2), head + 0.08, 0.56, STORE, 0.25, 0xfff3df);
    const q = at(e, door, 0, 1.6); pools.quad([q[0] - 2.4, L3 + 0.05, q[2] - 1.5], [q[0] + 2.4, L3 + 0.05, q[2] - 1.5], [q[0] + 2.4, L3 + 0.05, q[2] + 1.5], [q[0] - 2.4, L3 + 0.05, q[2] + 1.5], C(0xffd29a, 0.6), 0, 1, 0, [0, 0, 1, 1]);
  }

  // the folded roof: a fan of facets from the apex
  const V = (i) => [poly[i][0], TOP[i] - 0.03, poly[i][1]];
  for (const [i, j, hex] of [[3, 0, 0x9db4c5], [0, 1, 0x68829a]]) {
    gloss.g = 0.1; gloss.tri(V(2), V(i), V(j), C(hex, 1.2), 0, 1, 0); gloss.g = 0;
    far.beam(V(2), V(i), 0.1, C(0xe9eef0));
  }
  far.beam(V(2), V(1), 0.1, C(0xe9eef0));
  // accents on the west side: a slim turquoise beam and a pale pink pylon (above the glazing: nothing on the ground)
  const w = E[3], L = w.len;                                   // south-west -> north-west
  lit_(far, 0.8, () => far.beam(at(w, -0.3, 11.5, 0.34), at(w, L + 0.6, 10.7, 0.34), 0.34, C(0x3fc9c0)));
  lit_(far, 0.55, () => ebox(far, w, -0.15, 0.45, EAVE, 13.6, -0.1, 0.6, C(0xf2c4cc)));
  { const q = at(w, 0.15, 0, 0.25); solid.prism(q[0], q[2], 13.6, 14.8, 0.05, 0.02, 4, C(0xf2c4cc), false); }

  // ---------- inside: tables, mannequins, ceiling lights, the way out ----------
  const table = (x, z, y) => {
    lit.shaded(x - 0.8, x + 0.8, y + 0.78, y + 0.86, z - 0.5, z + 0.5, C(0xc08a58));
    lit.shaded(x - 0.6, x + 0.6, y, y + 0.78, z - 0.34, z + 0.34, C(0x55504a));
    for (let k = -1; k <= 1; k++) lit.shaded(x + k * 0.45 - 0.14, x + k * 0.45 + 0.14, y + 0.86, y + 1.02 + rng() * 0.22, z - 0.14, z + 0.14, C([0xe2533f, 0x2f8f86, 0xf2a51c, 0x3c5a9a][Math.floor(rng() * 4)]));
    col(x - 0.8, x + 0.8, z - 0.5, z + 0.5, y, y + 0.9, 'prop');
  };
  const dummy = (x, z, y, hex) => {
    lit.prism(x, z, y, y + 0.1, 0.34, 0.34, 8, C(0xfff0d8, 0.8));
    lit.prism(x, z, y + 0.1, y + 0.9, 0.11, 0.14, 4, C(0x45454d, 0.7), false, 0.78);
    lit.prism(x, z, y + 0.9, y + 1.58, 0.17, 0.27, 5, C(hex, 0.7), true, 0.6);
    lit.prism(x, z, y + 1.62, y + 1.9, 0.1, 0.12, 5, C(0xe8ddd0, 0.75));
    col(x - 0.3, x + 0.3, z - 0.3, z + 0.3, y, y + 1.9, 'prop');
  };
  // second floor: café tables along the sloping west wall and a counter by the party wall; ground floor: the outdoor store. The way from door
  // to door (x 1388 .. 1391) stays free
  // (positions are metres south of the north wall; the west wall runs from the nw corner to the sw corner)
  const [nw, , , sw] = poly, N = nw[1], westAt = (z) => nw[0] + (sw[0] - nw[0]) * (z - N) / (sw[1] - N);
  for (const d of [3, 6.4, 9.8]) table(westAt(N + d) + 2.6, N + d, L2);
  table(westAt(N + 3.4) + 2.8, N + 3.4, GROUND); table(westAt(N + 8) + 2.6, N + 8, GROUND);
  dummy(westAt(N + 1.4) + 1.4, N + 1.4, GROUND, 0xe2533f); dummy(westAt(N + 4) + 7, N + 4, GROUND, 0x2f8f86); dummy(westAt(N + 11.6) + 2, N + 11.6, GROUND, 0xf2a51c); dummy(westAt(N + 1.6) + 7.5, N + 1.6, L2, 0x3c5a9a);
  { const x0 = 1392.6, x1 = 1393.35, z0 = N + 3.4, z1 = N + 7.6;                        // the café counter, a barista behind its end
    lit.shaded(x0, x1, L2, L2 + 1.02, z0, z1, C(0x8b6b4a)); lit.shaded(x0 - 0.08, x1 + 0.04, L2 + 1.02, L2 + 1.09, z0 - 0.08, z1 + 0.08, C(0xf4f1ea));
    for (let z = z0 + 0.5; z < z1 - 0.3; z += 0.8) lit.shaded(x0 + 0.2, x0 + 0.42, L2 + 1.09, L2 + 1.3 + rng() * 0.2, z - 0.1, z + 0.1, C([0x3a3d40, 0xf4f1ea, 0xe2533f][Math.floor(rng() * 3)]));
    col(x0 - 0.08, x1 + 0.04, z0 - 0.08, z1 + 0.08, L2, L2 + 1.1, 'prop');
    shopSign(signs, { ax: x1, az: z1, tx: 0, tz: -1, nx: -1, nz: 0, len: z1 - z0 }, (z1 - z0) / 2, L2 + 2.5, 0.5, 2, 0.02, 0x8b5a3a);
  }
  for (const y of [GROUND, L2]) {
    const top = y === GROUND ? L2 - 0.32 : UPPER - 0.02;
    for (const d of [2.4, 6.6, 10.8]) for (const x of [westAt(N + d + 0.2) + 1.6, 1387, 1392.4]) for (const z of [N + d]) lit.flat(x - 0.9, x + 0.9, z - 0.16, z + 0.16, top, C(0xfffaf0, 0.98), -1);
  }

  // hanging way-finding: down to 1F at the stair head, the way out above the foot of the stair
  const board = (z, y, floor, dir, nz) => {
    const e = { ax: nz > 0 ? s.from[0] - 1.2 : s.from[0] + 1.2, az: z, tx: nz > 0 ? 1 : -1, tz: 0, nx: 0, nz, len: 2.4 };
    ebox(solid, e, 0, 2.4, y, y + 0.66, -0.06, 0, C(0x17191d));
    equad(solid, { ...e, nz: -nz }, 0, 2.4, y, y + 0.66, 0.06, C(0x17191d));          // its back
    numberSign(signs, e, 0.8, y + 0.08, 0.52, floor, 0.02, 0xffffff);
    arrowSign(signs, e, 1.8, y + 0.1, 0.46, dir, 0.02, 0x53d8d0);
    for (const u of [0.2, 2.2]) solid.beam(at(e, u, y + 0.66, -0.03), at(e, u, y < L2 ? L2 - 0.3 : UPPER, -0.03), 0.03, C(0x3a3f46));
  };
  board(zHead + 0.1, L2 + 2.6, '1F', 2, -1);                  // read while coming in at the upper door
  board(s.from[1] + 1.1, 3.6, '1F', 0, -1);                             // under the ceiling: ahead to the lower door
  board(zWell - 0.1, L2 + 2.6, '2F', 0, 1);                   // coming from the south on the second floor
}
