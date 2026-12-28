// CUBE (glass flagship, walk-in from the west, stair to a mezzanine), DIAMOND (folded-glass atrium, walk-in from the south),
// the 三里屯 gate and the 三里屯太古里 name stone.
import { PAVILIONS, GATE, MONUMENT, GROUND, L2 } from './layout.js';
import { C, rect, edgesOf, at, ebox, equad, cap, lit_ } from './geo.js';
import { titleSign } from './signs.js';

export function buildLandmarks(K) { cube(K); diamond(K); gate(K); monument(K); }

function cube(K) {
  const { far, glass, glow, solid, lit, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.id === 'CUBE'), { x0, x1, z0, z1 } = p, top = p.h;
  const cz = (z0 + z1) / 2, door = 2.5, doorH = 3.6;
  const white = C(0xf2f4f5), steel = C(0xaeb6bd), E = edgesOf(rect(x0, x1, z0, z1));
  // floor, thin roof plane, luminous ceiling
  lit_(far, 0.5, () => far.flat(x0, x1, z0, z1, GROUND + 0.04, C(0xe4e1da)));
  for (let x = x0 + 2.4; x < x1; x += 2.4) solid.flat(x - 0.015, x + 0.015, z0, z1, GROUND + 0.075, C(0xbdb9b0));
  lit_(far, 0.42, () => far.box(x0 - 0.35, x1 + 0.35, top, top + 0.28, z0 - 0.35, z1 + 0.35, white));
  // roof lantern: a grid of lit panes, the brightest thing on the plaza seen from above
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) glow.flat(x0 + 0.5 + i * 5.3, x0 + 4.9 + i * 5.3, z0 + 0.4 + j * 5.1, z0 + 4.9 + j * 5.1, top + 0.32, C(0xfff4e2, 0.5));
  lit_(far, 0.7, () => far.flat(x0, x1, z0, z1, top - 0.02, C(0xcfd3d6), -1));
  const nx = 4, nz = 5, dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) glow.flat(x0 + i * dx + 0.3, x0 + (i + 1) * dx - 0.3, z0 + j * dz + 0.3, z0 + (j + 1) * dz - 0.3, top - 0.05, C(0xfff6e8, 0.48), -1);
  // curtain wall: clear panes, slim grid
  E.forEach((e) => {
    const west = e.nx < -0.5, n = Math.round(e.len / 2.6), du = e.len / n;
    const panes = (a, b, y0, y1) => equad(glass, e, a, b, y0, y1, 0, C(0xd6f1fb));
    // milk of light in the glass (additive, night only): strong at the floor, thinning upwards
    const sheet = (a, b, y0, y1, k0) => K.pools.quad(at(e, a, y0, 0.012), at(e, b, y0, 0.012), at(e, b, y1, 0.012), at(e, a, y1, 0.012), C(0xffeccc, k0), e.nx, 0, e.nz, [0.5, 0.5, 0.5, 0.74]);
    if (west) { sheet(0, e.len / 2 - door, GROUND, doorH, 0.3); sheet(e.len / 2 + door, e.len, GROUND, doorH, 0.3); sheet(0, e.len, doorH, top, 0.24); }
    else sheet(0, e.len, GROUND, top, 0.28);
    if (west) { panes(0, e.len / 2 - door, GROUND, doorH); panes(e.len / 2 + door, e.len, GROUND, doorH); panes(0, e.len, doorH, top); }
    else panes(0, e.len, GROUND, top);
    for (let i = 0; i <= n; i++) {
      const u = i * du, inDoor = west && Math.abs(u - e.len / 2) < door - 0.05;
      lit_(far, 0.55, () => ebox(far, e, Math.max(0, u - 0.05), Math.min(e.len, u + 0.05), inDoor ? doorH : GROUND, top, -0.09, 0.05, steel, { top: false, bottom: false }));
    }
    for (const y of [doorH, L2 + 0.0, 8.5, top - 0.1]) ebox(far, e, 0, e.len, y - 0.04, y + 0.04, -0.07, 0.04, steel, { sides: false });
    ebox(glow, e, 0, e.len, GROUND + 0.02, GROUND + 0.1, 0.02, 0.07, C(0xbfe8ff, 0.6), { sides: false });
    ebox(glow, e, -0.35, e.len + 0.35, top + 0.1, top + 0.18, 0.35, 0.4, C(0xdff4ff, 0.8), { sides: false });
  });
  // door portal
  const west = E.find(e => e.nx < -0.5), m = west.len / 2;
  for (const s of [-1, 1]) ebox(solid, west, m + s * door - 0.12, m + s * door + 0.12, GROUND, doorH, -0.12, 0.1, C(0xc8d0d6));
  ebox(far, west, m - door - 0.12, m + door + 0.12, doorH, doorH + 0.14, -0.25, 0.9, C(0xe8ecef));
  // walls: thin, with the 5 m opening on the west
  const t = 0.14;
  col(x0 - t, x0 + t, z0, cz - door, GROUND, top, 'wall'); col(x0 - t, x0 + t, cz + door, z1, GROUND, top, 'wall');
  col(x1 - t, x1 + t, z0, z1, GROUND, top, 'wall'); col(x0, x1, z0 - t, z0 + t, GROUND, top, 'wall'); col(x0, x1, z1 - t, z1 + t, GROUND, top, 'wall');
  // mezzanine over the east third, glass stair up the north wall
  const mx = x1 - 8;
  col(mx, x1, z0, z1, L2 - 0.3, L2, 'floor');
  lit_(far, 0.6, () => far.box(mx, x1 - 0.1, L2 - 0.28, L2, z0 + 0.1, z1 - 0.1, white, true));
  glow.box(mx - 0.04, mx, L2 - 0.2, L2 - 0.12, z0 + 0.2, z1 - 0.2, C(0xbfe8ff, 0.6));
  const sw = 2.0, sz0 = z0 + 0.5, sz1 = sz0 + sw, n = Math.ceil((L2 - GROUND) / 0.2), rise = (L2 - GROUND) / n, run = 0.34, sx = mx - n * run;
  for (let i = 0; i < n; i++) {
    const x = sx + i * run, y = GROUND + (i + 1) * rise;
    col(x, x + run, sz0, sz1, Math.max(GROUND, y - 0.5), y, 'stair');
    far.box(x, x + run * 0.94, y - 0.07, y, sz0, sz1, C(0xcfeef6), true);
  }
  for (const z of [sz0, sz1]) {
    far.beam([sx, GROUND - 0.1, z], [mx, L2 - 0.15, z], 0.12, steel);
    glass.quad([sx, GROUND + 0.2, z], [mx, L2 + 0.0, z], [mx, L2 + 1.05, z], [sx, GROUND + 1.25, z], C(0xd6f1fb), 0, 0, 1);
    far.beam([sx, GROUND + 1.27, z], [mx, L2 + 1.07, z], 0.06, steel);
    for (let i = 0; i < n; i += 2) col(sx + i * run, sx + (i + 2) * run, z - 0.05, z + 0.05, GROUND + i * rise, GROUND + (i + 2) * rise + 1.1, 'rail');
  }
  equad(glass, edgesOf(rect(mx, x1, z0, z1))[3], 0, z1 - sz1, L2, L2 + 1.05, 0, C(0xd6f1fb));
  far.beam([mx, L2 + 1.07, sz1], [mx, L2 + 1.07, z1], 0.07, steel);
  col(mx - 0.08, mx + 0.04, sz1, z1, L2, L2 + 1.1, 'rail');
  // display tables with slim devices, both levels
  const table = (x, z, y) => {
    lit.shaded(x - 1.3, x + 1.3, y + 0.82, y + 0.9, z - 0.55, z + 0.55, C(0xc79e72));
    for (const s of [-1, 1]) lit.shaded(x + s * 1.1 - 0.06, x + s * 1.1 + 0.06, y, y + 0.82, z - 0.45, z + 0.45, C(0xb48a60));
    for (let k = -2; k <= 2; k++) {
      const u = x + k * 0.5;
      solid.box(u - 0.14, u + 0.14, y + 0.9, y + 0.93, z - 0.12, z + 0.12, C(0x2c3036));
      lit.quad([u - 0.13, y + 0.94, z - 0.02], [u + 0.13, y + 0.94, z - 0.02], [u + 0.13, y + 1.14, z - 0.09], [u - 0.13, y + 1.14, z - 0.09], C([0x8fd0ff, 0xffc890, 0xb8f0c8][(k + 2) % 3], 0.8), 0, 0.3, 1);
    }
    col(x - 1.3, x + 1.3, z - 0.55, z + 0.55, y, y + 0.95, 'prop');
  };
  for (const x of [x0 + 5, x0 + 10]) for (const z of [cz - 4.6, cz + 4.6]) table(x, z, GROUND);
  for (const z of [cz - 4, cz + 4]) table(x1 - 4, z, L2);
  // back wall displays
  for (let z = z0 + 2; z < z1 - 3; z += 4.4) {
    lit.quad([x1 - 0.25, 1.3, z], [x1 - 0.25, 1.3, z + 3.4], [x1 - 0.25, 3.7, z + 3.4], [x1 - 0.25, 3.7, z], C([0x6aa8e8, 0xf2a25c, 0x8fd8b0, 0xd88ad0][Math.floor(rng() * 4)], 0.7), -1, 0, 0);
    solid.box(x1 - 0.9, x1 - 0.2, GROUND, 0.95, z, z + 3.4, C(0xe9e6df));
  }
  pool(x0 - 2.5, cz, 6, 9, 0xffedd2, 0.75); pool((x0 + x1) / 2, cz, 9, 11, 0xfff0d8, 0.5); pool((x0 + x1) / 2, z0 - 1.5, 13, 4, 0xffedd2, 0.5); pool((x0 + x1) / 2, z1 + 1.5, 13, 4, 0xffedd2, 0.5);
}

function diamond(K) {
  const { far, glass, glow, solid, lit, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.id === 'DIAMOND'), cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
  const V = (x, y, z) => [cx + x, y, cz + z];
  const steel = C(0xc9d2da), dark = C(0x59636e);
  // base ring (chamfered square, door in the south edge), a vertical lower storey, then folded facets
  const BASE = [[-7, 13], [-3.2, 13], [3.2, 13], [7, 13], [13, 7], [13, -7], [7, -13], [-7, -13], [-13, -7], [-13, 7]];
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
    // a few cut faces high up are mirrored, the rest clear
    if (my > 9 && (k * 5) % 7 < 3) K.gloss.tri(a, b, c, C([0x6ea6d0, 0xc8e6f6, 0x8a98d8][(k * 5) % 7]), mx, hy, mz);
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
  for (const s of [-3.2, 3.2]) solid.box(cx + s - 0.1, cx + s + 0.1, GROUND, H0, cz + 12.85, cz + 13.2, steel);
  far.box(cx - 3.6, cx + 3.6, H0 - 0.15, H0 + 0.12, cz + 12.6, cz + 14.4, steel, true);
  glow.box(cx - 3.4, cx + 3.4, H0 - 0.2, H0 - 0.15, cz + 14.2, cz + 14.35, C(0xbfe8ff, 0.7));
  // floor, glowing core: a floating faceted crystal over a lit plinth, ring galleries of light
  cap(far, BASE.map(([x, z]) => [cx + x, cz + z]), GROUND + 0.04, C(0x2f3743));
  for (let i = 0; i < BASE.length; i++) { const [x, z] = BASE[i]; far.beam([cx, GROUND + 0.075, cz], [cx + x * 0.96, GROUND + 0.075, cz + z * 0.96], 0.035, C(0x8fa6b8)); glow.beam([cx + x * 0.25, GROUND + 0.1, cz + z * 0.25], [cx + x * 0.93, GROUND + 0.1, cz + z * 0.93], 0.03, C(0x7fd0ff, 0.5)); }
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
    solid.box(cx + x - 1.1, cx + x + 1.1, GROUND, 0.85, cz + z - 0.7, cz + z + 0.7, C(0xd9dee3));
    lit.flat(cx + x - 0.95, cx + x + 0.95, cz + z - 0.55, cz + z + 0.55, 0.87, C(0xcfeaff, 0.8));
    for (let k = -1; k <= 1; k++) solid.prism(cx + x + k * 0.55, cz + z, 0.87, 1.15 + rng() * 0.3, 0.16, 0.05, 5, C([0xb58cff, 0xffa46e, 0x6ee0c0][k + 1]));
    col(cx + x - 1.1, cx + x + 1.1, cz + z - 0.7, cz + z + 0.7, GROUND, 1.2, 'prop');
  }
  // walls: thin boxes along the base ring (diagonals stepped), open at the door
  for (let i = 0; i < BASE.length; i++) {
    if (i === 1) continue;
    const [ax, az] = BASE[i], [bx, bz] = BASE[(i + 1) % BASE.length];
    const straight = Math.abs(ax - bx) < 0.01 || Math.abs(az - bz) < 0.01, n = straight ? 1 : 10;
    for (let k = 0; k < n; k++) {
      const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, x2 = ax + (bx - ax) * (k + 1) / n, z2 = az + (bz - az) * (k + 1) / n;
      col(cx + Math.min(x, x2) - 0.15, cx + Math.max(x, x2) + 0.15, cz + Math.min(z, z2) - 0.15, cz + Math.max(z, z2) + 0.15, GROUND, H0, 'wall');
    }
  }
  pool(cx, cz, 14, 14, 0x8fc8ff, 0.4); pool(cx, cz + 15, 7, 5, 0xbfe0ff, 0.5);
}

/** archway "三里屯" on the arterial side: two clad towers and a deep lintel */
function gate(K) {
  const { far, glow, solid, signs, col, pool } = K;
  const { x, z, w, h } = GATE, x0 = x - w / 2, x1 = x + w / 2, dark = C(0x24262b), tones = [0xf2a51c, 0xf26a55, 0xb7d433, 0xf1f0ea, 0x3a3e45];
  for (const [a, b] of [[x0, x0 + 1.3], [x1 - 1.3, x1]]) {
    far.box(a, b, GROUND, h, z - 0.6, z + 0.6, dark);
    col(a, b, z - 0.6, z + 0.6, GROUND, h, 'wall');
    for (let y = GROUND, j = 0; y < 6.3; y += 0.62, j++) for (let i = 0; i < 2; i++) {
      const u = a + i * 0.65, c = C(tones[(j * 3 + i * 2 + (a > x ? 1 : 0)) % 5]);
      solid.box(u + 0.03, u + 0.62, y + 0.03, y + 0.59, z - 0.66 - ((i + j) % 3) * 0.04, z + 0.66 + ((i + j) % 3) * 0.04, c, true);
    }
  }
  far.box(x0, x1, 6.4, h, z - 0.55, z + 0.55, dark, true);
  for (const dz of [-0.57, 0.57]) { glow.box(x0 + 0.1, x1 - 0.1, 6.45, 6.55, z + dz - 0.02, z + dz + 0.02, C(0xffb24a, 0.7)); glow.box(x0 + 0.1, x1 - 0.1, h - 0.14, h - 0.05, z + dz - 0.02, z + dz + 0.02, C(0x7fe0ff, 0.7)); }
  const south = { ax: x0, az: z, tx: 1, tz: 0, nx: 0, nz: 1, len: w }, north = { ax: x1, az: z, tx: -1, tz: 0, nx: 0, nz: -1, len: w };
  for (const e of [south, north]) titleSign(signs, e, w / 2, 6.55, 2.3, 0, 0.6, 0xfff2d8);
  pool(x, z, 9, 5, 0xffc080, 0.5);
}

/** low name stone, lettering towards the south */
function monument(K) {
  const { far, glow, signs, col, pool } = K;
  const { x, z } = MONUMENT;
  far.box(x - 3.6, x + 3.6, GROUND, GROUND + 0.25, z - 0.7, z + 0.7, C(0x6d6a64));
  far.box(x - 3.2, x + 3.2, GROUND + 0.25, 1.75, z - 0.3, z + 0.3, C(0x3c3f44));
  far.box(x - 3.2, x + 3.2, 1.75, 1.83, z - 0.32, z + 0.32, C(0xb08d55));
  glow.box(x - 3.0, x + 3.0, GROUND + 0.27, GROUND + 0.32, z + 0.32, z + 0.4, C(0xffc978, 0.75));
  titleSign(signs, { ax: x - 3.2, az: z, tx: 1, tz: 0, nx: 0, nz: 1, len: 6.4 }, 3.2, 0.2, 1.75, 1, 0.33, 0xf0d089);
  col(x - 3.6, x + 3.6, z - 0.7, z + 0.7, GROUND, 1.85, 'prop');
  pool(x, z + 1.4, 4.5, 2, 0xffc878, 0.45);
}
