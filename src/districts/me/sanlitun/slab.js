// S11, the long bar along 工体北路: a low white part (S11A), a higher white part (S11B) and the long dark amber part (S11C) with the walkable
// sports court on its roof. Continuous sunshade slabs on every floor; two large athletic murals round the east end (speed lines, a shoe, a
// runner: invented shapes, no marks) and a large shop sign.
import * as THREE from 'three';
import { PAVILIONS, UPPER, L2, L4, FLOOR_H } from './layout.js';
import { bounds } from './poly.js';
import { C, edgesOf, at, ebox, equad, lit_ } from './geo.js';
import { openEdge } from './common.js';
import { shopSign, POMELO } from './signs.js';

const Y0 = 5.6, Y1 = 12.4, D = 0.2;                             // the murals: over the shop sign band, under the big sign
const MURAL = { south: 17, east: 12 };                          // their lengths along the south face (at its east end) and the east end

/** the stretch of edge e of S11C that the murals cover above the ground, or null */
function muralOn(p, e) {
  if (p.id !== 'S11C') return null;
  if (e.nx > 0.8) return [(e.len - MURAL.east) / 2, (e.len + MURAL.east) / 2];
  if (e.nz > 0.8) { const east = e.tx > 0 ? [e.len - MURAL.south, e.len - 0.4] : [0.4, MURAL.south]; return east; }
  return null;
}
/** [a, b] stretches of edge e left free by the mural (heights where it hangs) */
function freeOf(p, e) {
  const m = muralOn(p, e);
  return !m ? [[0, e.len]] : [[0, m[0] - 0.2], [m[1] + 0.2, e.len]].filter(([a, b]) => b - a > 0.5);
}

/** one upper floor of one face: white cladding with ribbon windows (A, B) or dark glass with a warm lit band (C).
 *  Called by facades.js per open edge and floor. */
export function warmFacade(K, p, e, band, rng) {
  const { far, gloss, glow, lit } = K;
  const white = p.skin === 'white', mullion = C(white ? 0xf4f3ee : 0x14181d), top = band.y1 - 0.14, y = band.y0;
  const open = openEdge(e), lo = y + (white ? 1.5 : 0.7), hi = Math.min(top - 0.3, y + (white ? 3.1 : 2.9));
  for (const [a, b] of y < Y1 - 1 ? freeOf(p, e) : [[0, e.len]]) {
    // the wall behind: smoky glass, or white panels
    if (white) lit_(far, 0.25, () => equad(far, e, a, b, y, top, -0.45, C(0xf8f8f4)));
    else equad(far, e, a, b, y, top, -0.45, C(0x26323c));
    if (!open) continue;
    const n = Math.max(1, Math.round((b - a) / 3.5)), du = (b - a) / n, tones = white ? [0xbfd6e2, 0x8fb0c2, 0xd8e6ec, 0x7d9cb0, 0xffe9c4] : [0xf6cf8c, 0xeab06a, 0xffe2b4, 0xd89a58, 0xf1c178];
    for (let k = 0; k < n; k++) {
      const u0 = a + k * du, u1 = u0 + du, hex = tones[Math.floor(rng() * 5)], own = 0.6 + rng() * 0.6;
      lit_(far, (white ? 1.1 : 1.9) * own, () => equad(far, e, u0, u1, lo, hi, -0.4, C(hex, 0.55)));
      equad(lit, e, u0 + 0.06, u1 - 0.06, lo + 0.1, hi - 0.1, -0.36, C(hex, 0.45 * own + 0.2));
      if (rng() < 0.35) equad(lit, e, u0 + 0.3, u0 + du * (0.4 + rng() * 0.4), lo + 0.1, lo + 0.5 + rng() * 0.6, -0.32, C(0x6d4a30, 0.7));
      equad(far, e, u0 - 0.05, u0 + 0.05, y, top, -0.08, mullion);
    }
    if (!white) equad(gloss, e, a, b, hi + 0.15, top, -0.3, C([0x66808f, 0x728c9b, 0x5b7382][Math.round(y) % 3]));
    ebox(glow, e, a + 0.1, b - 0.1, hi, hi + 0.09, -0.3, -0.22, C(0xfff0d6, 0.55), { sides: false, top: false, bottom: false });
  }
}

/** continuous sunshade slabs at every floor, so that the three parts read as one long bar; a bright band over the shopfronts */
export function slabLines(K, p) {
  const { far, glow } = K, white = p.skin === 'white';
  edgesOf(p.poly).forEach((e) => {
    if (!openEdge(e)) return;
    equad(glow, e, 0.1, e.len - 0.1, 3.55, 3.7, -0.06, C(0xfff2d8, 0.8));
    for (let y = L2 + FLOOR_H; y < p.h - 2; y += FLOOR_H) for (const [a, b] of y < Y1 - 1 ? freeOf(p, e) : [[0, e.len]]) {
      ebox(far, e, a, b, y - 0.14, y + 0.14, -0.3, 0.45, C(white ? 0xf1f0ea : 0xb98a3c), { sides: false });
      ebox(glow, e, a + 0.1, b - 0.1, y - 0.2, y - 0.14, 0.14, 0.42, C(0xffc478, 0.7), { sides: false, top: false, bottom: false });
    }
  });
}

/** the sports court on S11C's roof (floor, collider and fence: decks.js): surface, basketball lines, two hoops, floodlights, benches.
 *  The strip along the west edge stays free: the way in from l4CourtLand. */
function court(K) {
  const { far, gloss, glow, solid, col, pool } = K, y = L4;
  const r = bounds(UPPER.find(f => f.id === 'l4Court').poly), x0 = r.x0 + 9, x1 = r.x1 - 7.5, z0 = r.z0 + 3, z1 = z0 + 15;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, white = C(0xf4f5f0), lw = 0.14;
  lit_(far, 0.4, () => {
    far.flat(x0 - 1.2, x1 + 1.2, z0 - 0.7, z1 + 0.7, y + 0.04, C(0xa8473c));
    far.flat(x0, x1, z0, z1, y + 0.075, C(0x2f8a5a));
    for (const [a, b] of [[x0, x0 + 5.8], [x1 - 5.8, x1]]) far.flat(a, b, cz - 2.4, cz + 2.4, y + 0.11, C(0x3f9fb0));
    for (const [a, b, c, d] of [[x0, x1, z0, z0 + lw], [x0, x1, z1 - lw, z1], [x0, x0 + lw, z0, z1], [x1 - lw, x1, z0, z1], [cx - lw / 2, cx + lw / 2, z0, z1]]) far.flat(a, b, c, d, y + 0.145, white);
    for (const [a, b] of [[x0, x0 + 5.8], [x1 - 5.8, x1]]) { for (const z of [cz - 2.4, cz + 2.4 - lw]) far.flat(a, b, z, z + lw, y + 0.145, white); }
    for (const x of [x0 + 5.8 - lw, x1 - 5.8]) far.flat(x, x + lw, cz - 2.4, cz + 2.4, y + 0.145, white);
    const arc = (ax, r, from, to, n) => {
      for (let i = 0; i < n; i++) {
        const P = (k, rr) => { const q = from + (to - from) * k / n; return [ax + Math.cos(q) * rr, y + 0.145, cz + Math.sin(q) * rr]; };
        far.quad(P(i, r), P(i + 1, r), P(i + 1, r + lw), P(i, r + lw), white, 0, 1, 0);
      }
    };
    arc(cx, 1.8, 0, Math.PI * 2, 20);
    arc(x0 + 1.5, 4.9, -1.35, 1.35, 14); arc(x1 - 1.5, 4.9, Math.PI - 1.35, Math.PI + 1.35, 14);      // three-point arcs
  });
  // hoops behind the base lines: post, arm, glass board, orange ring, net
  for (const [x, s] of [[x0 - 0.7, 1], [x1 + 0.7, -1]]) {
    far.box(x - 0.14, x + 0.14, y, y + 3.6, cz - 0.14, cz + 0.14, C(0x2a2f36));
    col(x - 0.18, x + 0.18, cz - 0.18, cz + 0.18, y, y + 3.6, 'prop');
    far.beam([x, y + 3.45, cz], [x + s * 0.9, y + 3.45, cz], 0.14, C(0x2a2f36));
    far.box(x + s * 0.9 - 0.05, x + s * 0.9 + 0.05, y + 2.9, y + 4.0, cz - 0.9, cz + 0.9, C(0xe8eef0), true);
    const rx = x + s * 1.3, ring = (k, r, yy) => [rx + Math.cos(k / 10 * Math.PI * 2) * r, yy, cz + Math.sin(k / 10 * Math.PI * 2) * r];
    for (let i = 0; i < 10; i++) {
      solid.beam(ring(i, 0.32, y + 3.05), ring(i + 1, 0.32, y + 3.05), 0.06, C(0xff7a2a));
      solid.beam(ring(i, 0.32, y + 3.05), ring(i + 0.5, 0.2, y + 2.6), 0.025, white);
    }
  }
  // four floodlight masts and their light on the court
  for (const x of [x0 - 2.6, x1 + 2.6]) for (const z of [z0 - 1.3, z1 + 1.3]) {
    far.box(x - 0.09, x + 0.09, y, y + 5.4, z - 0.09, z + 0.09, C(0x3a3f46));
    col(x - 0.14, x + 0.14, z - 0.14, z + 0.14, y, y + 5.4, 'prop');
    glow.box(x - 0.35, x + 0.35, y + 5.4, y + 5.65, z - 0.22, z + 0.22, C(0xfff6e0, 0.95));
  }
  for (const x of [cx - 8, cx + 8]) lit_(far, 0.5, () => far.flat(x - 0.01, x + 0.01, cz - 0.01, cz + 0.01, y + 0.15, white));
  // benches along the south edge, outside the lines
  const bz = z1 + 1.9;
  for (let x = x0 + 4; x < x1 - 2; x += 7) {
    solid.box(x - 1.1, x + 1.1, y + 0.4, y + 0.48, bz, bz + 0.45, C(0x9b7350), true);
    for (const u of [-0.9, 0.9]) solid.box(x + u - 0.06, x + u + 0.06, y, y + 0.4, bz + 0.05, bz + 0.4, C(0x2a2f36));
    col(x - 1.1, x + 1.1, bz, bz + 0.45, y, y + 0.48, 'prop');
  }
}

/** the two murals and the sports shop's big sign (fictional brand) over the south one */
function murals(K, p) {
  const { far, glow, signs, pool } = K, E = edgesOf(p.poly);
  const east = E.find(e => e.nx > 0.8), south = E.find(e => e.nz > 0.8);
  // ---------- murals ----------
  /** canvas over a face: s = 0..1 left to right for its viewer, t = 0..1 up the base wall */
  const canvas = (e, u0, u1) => {
    const right = e.nz * e.tx - e.nx * e.tz > 0;
    const pt = (s, t, k) => at(e, right ? u0 + (u1 - u0) * s : u1 - (u1 - u0) * s, Y0 + (Y1 - Y0) * t, D + 0.04 * k);
    const poly = (g, pts, k, col_) => {
      const v = pts.map(([s, t]) => new THREE.Vector2(s, t));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v, [])) g.tri(pt(...pts[a], k), pt(...pts[b], k), pt(...pts[c], k), col_, e.nx, 0, e.nz);
    };
    const shape = (pts, k, hex, glowK = 0.5) => lit_(far, glowK, () => poly(far, pts, k, C(hex)));
    /** tapering streak from (s0,t0) rising to (s1,t1) along a curve */
    const streak = (s0, t0, s1, t1, bend, w, k, hex) => {
      const f = (x) => [s0 + (s1 - s0) * x, t0 + (t1 - t0) * x + bend * Math.sin(x * Math.PI)];
      for (let i = 0; i < 10; i++) {
        const [a, b] = f(i / 10), [c, d] = f((i + 1) / 10), h0 = w * (i / 10), h1 = w * ((i + 1) / 10);
        shape([[a, b - h0 * 0.8], [c, d - h1 * 0.8], [c, d + h1 * 0.8], [a, b + h0 * 0.8 + 1e-4]], k, hex, 1.2);
      }
    };
    return { pt, shape, streak };
  };
  for (const [e] of [[south], [east]]) { const [a, b] = muralOn(p, e); lit_(far, 0.45, () => equad(far, e, a, b, Y0, Y1, 0.06, C(0x1c3a52))); }
  // south face: a big abstract running shoe on streaks of teal light
  const S = canvas(south, ...muralOn(p, south));
  [[0, 0.1, 0.72, 0.5, -0.06, 0.07, 0x1f9aa8], [0.02, 0.02, 0.98, 0.26, 0.05, 0.05, 0x2f6fd0], [0, 0.34, 0.5, 0.74, -0.04, 0.045, 0x46d0d8], [0.1, 0.0, 0.8, 0.14, 0.03, 0.03, 0x8ff0e8], [0, 0.56, 0.36, 0.8, -0.02, 0.025, 0x2f6fd0]]
    .forEach(([a, b, c, d, bend, w, hex], i) => S.streak(a, b, c, d, bend, w, 1 + (i % 2), hex));
  const shoe = (pts, k, hex) => S.shape(pts.map(([s, t]) => [0.29 + (s - 0.17) * 0.8, 0.07 + (t - 0.165) * 1.33]), k, hex);
  for (let x = 0.21; x < 0.8; x += 0.085) shoe([[x, 0.225], [x + 0.015, 0.165], [x + 0.055, 0.165], [x + 0.07, 0.225]], 3, 0x46d0d8);     // treads
  shoe([[0.18, 0.22], [0.42, 0.2], [0.62, 0.25], [0.8, 0.215], [0.93, 0.27], [0.97, 0.36], [0.9, 0.34], [0.19, 0.35]], 3, 0xe9f4f6);       // midsole, curled at the toe
  shoe([[0.19, 0.35], [0.9, 0.34], [0.95, 0.37], [0.86, 0.45], [0.7, 0.48], [0.56, 0.6], [0.52, 0.7], [0.45, 0.68], [0.39, 0.58], [0.29, 0.6], [0.22, 0.71], [0.16, 0.6]], 3, 0x2d5f8f);
  shoe([[0.19, 0.37], [0.46, 0.39], [0.62, 0.36], [0.4, 0.48], [0.27, 0.57], [0.19, 0.54]], 4, 0x46d0d8);                                   // heel counter
  shoe([[0.74, 0.36], [0.94, 0.37], [0.86, 0.44], [0.76, 0.45]], 4, 0xbfe9ee);                                                             // toe cap
  for (let i = 0; i < 4; i++) shoe([[0.47 + i * 0.055, 0.6 - i * 0.033], [0.57 + i * 0.055, 0.63 - i * 0.035], [0.565 + i * 0.055, 0.665 - i * 0.035], [0.465 + i * 0.055, 0.635 - i * 0.033]], 5, 0xf4fbfc);   // laces
  // east end, on the promenade: a runner in silhouette, leaning into the run towards the corner
  const R = canvas(east, ...muralOn(p, east));
  [[0, 0.18, 0.5, 0.36, 0.03, 0.06, 0x2f6fd0], [0, 0.42, 0.46, 0.58, -0.03, 0.05, 0x1f9aa8], [0, 0.66, 0.54, 0.72, 0.02, 0.03, 0x46d0d8], [0.05, 0.05, 0.9, 0.12, -0.02, 0.03, 0x8ff0e8], [0, 0.8, 0.4, 0.9, 0.02, 0.02, 0x2f6fd0]]
    .forEach(([a, b, c, d, bend, w, hex], i) => R.streak(a, b, c, d, bend, w, 1 + (i % 2), hex));
  const body = 0x9fe8ee;
  R.shape([[0.66, 0.8], [0.69, 0.87], [0.74, 0.9], [0.78, 0.85], [0.76, 0.78], [0.71, 0.76]], 4, body);          // head
  R.shape([[0.54, 0.46], [0.64, 0.74], [0.72, 0.73], [0.7, 0.62], [0.62, 0.44]], 4, body);                        // torso
  R.shape([[0.65, 0.72], [0.56, 0.65], [0.47, 0.7], [0.45, 0.66], [0.55, 0.59], [0.67, 0.66]], 5, 0x46d0d8);     // back arm
  R.shape([[0.69, 0.69], [0.76, 0.57], [0.86, 0.66], [0.88, 0.62], [0.76, 0.5], [0.67, 0.65]], 5, body);          // front arm
  R.shape([[0.56, 0.48], [0.72, 0.36], [0.68, 0.14], [0.75, 0.1], [0.73, 0.07], [0.63, 0.12], [0.65, 0.32], [0.53, 0.42]], 5, body);
  R.shape([[0.55, 0.47], [0.44, 0.3], [0.24, 0.26], [0.22, 0.34], [0.26, 0.34], [0.27, 0.3], [0.41, 0.35], [0.5, 0.52]], 3, 0x46d0d8);

  const [a, b] = muralOn(p, south), u = (a + b) / 2;
  ebox(far, south, u - 7, u + 7, Y1 + 0.2, Y1 + 2.5, -0.3, 0.7, C(0x12161c));
  ebox(glow, south, u - 6.9, u + 6.9, Y1 + 0.13, Y1 + 0.2, 0.55, 0.72, C(0x6fe0e8, 0.8), { sides: false });
  shopSign(signs, south, u, Y1 + 0.45, 1.75, POMELO, 0.74, 0xffffff);
  for (const [e, v] of [[south, u - 4], [south, u + 4], [east, east.len / 2]]) { const q = at(e, v, 0, 2.5); pool(q[0], q[2], 4.5, 3, 0x8fe0f0, 0.45); }
}

/** what S11 has of its own: the court and the murals (walls and floors: facades.js) */
export function buildSlab(K) {
  court(K);
  murals(K, PAVILIONS.find(p => p.id === 'S11C'));
}
