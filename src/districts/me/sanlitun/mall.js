// 太古里西区: one crisp white mass of 58 x 124 m with rounded southern corners: broad white blocks of fine vertical louvres alternating with
// dark glass strips, stepped upper volumes set back along the east side of the roof, a tall glazed atrium on the south above the west plaza, doors
// onto the west terrace, big fictional shop names, long skylight strips, plant and planting on the western roof.
import { PAVILIONS, GROUND, L2, FLOOR_H } from './layout.js';
import { C, edgesOf, inset, rect, at, ebox, equad, cap, lit_ } from './geo.js';
import { footprint, polyColliders, openEdge } from './common.js';
import { shopSign, destSign } from './signs.js';

const STONE = 0xffffff, STONE_D = 0xd5d9dc, BACK = 0xdfe3e7, GLASS = [0x34495a, 0x2b3e4e, 0x40586a, 0x27333f];
// upper volumes on the roof, set back from the east face, from north to south: [inset from the west, from the east, share of the depth from, to, top];
// they show behind the flagship seen from the fountain plaza
const UPPER = [[40, 3, 0.07, 0.22, 24.4], [37, 6, 0.27, 0.33, 22.6], [38, 3.5, 0.38, 0.62, 26.8], [42, 5, 0.66, 0.72, 23.2], [36, 2.5, 0.76, 0.9, 25]];

export function buildMall(K) {
  const { far, gloss, glass, glow, solid, lit, signs, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.skin === 'mall'), poly = footprint(p), E = edgesOf(poly), top = p.h - 0.6;
  polyColliders(col, poly, GROUND, p.h);
  K.groundFloor(p, poly, { tones: [0xe8dfcc, 0xd9c9a8, 0x39434b, 0xbfa077], core: STONE_D, frame: STONE, led: 0xbfe8ff }, false);
  cap(far, poly, L2 - 0.5, C(STONE), -1);

  /** white louvre block on a face: recessed backing and fine vertical fins (sides and front only) */
  const louvres = (e, u0, u1, y0, y1, out, spacing = 1.0) => {
    lit_(far, 0.24, () => {
      equad(far, e, u0, u1, y0, y1, out - 0.3, C(BACK));
      const n = Math.max(1, Math.round((u1 - u0) / spacing)), du = (u1 - u0) / n;
      for (let i = 0; i < n; i++) ebox(far, e, u0 + (i + 0.5) * du - 0.11, u0 + (i + 0.5) * du + 0.11, y0, y1, out - 0.3, out, C(STONE), { top: false, bottom: false });
      for (const y of [y0, y1 - 0.3]) ebox(far, e, u0, u1, y, y + 0.3, out - 0.3, out + 0.05, C(STONE));
    });
  };
  /** dark glass strip with floor lines and a few lit rooms */
  const strip = (e, u0, u1, y0, y1, out = -0.22) => {
    equad(gloss, e, u0, u1, y0, y1, out, C(GLASS[Math.floor(rng() * 4)]));
    for (let y = y0; y < y1 - 1.5; y += FLOOR_H) {
      if (rng() < 0.55) {
        const warm = rng() < 0.75 ? 0xf0cf96 : 0xcfe6f2, h = Math.min(y1 - 0.3, y + 3.6);
        lit_(far, 2.0, () => equad(far, e, u0 + 0.2, u1 - 0.2, y + 0.5, h, out + 0.035, C(warm, 0.5)));
        equad(lit, e, u0 + 0.2, u1 - 0.2, y + 0.5, h, out + 0.065, C(warm, 0.55));
      }
      ebox(far, e, u0, u1, y, y + 0.12, out - 0.05, out + 0.12, C(0x9aa3ab), { sides: false, bottom: false });
    }
  };

  // ---------- upper floors: white louvre blocks stepping in height and depth, dark glass between them ----------
  let nameI = 7, k = 0;
  E.forEach((e) => {
    const curve = e.len < 5, y0 = L2 + 0.35;
    ebox(far, e, -0.05, e.len + 0.05, L2 - 0.5, y0, -0.4, 0.12, C(STONE));
    if (curve) louvres(e, 0, e.len, y0, top + 0.5, 0.1);
    else {
      const n = Math.max(1, Math.round(e.len / 13.5)), bay = e.len / n, gw = Math.min(3.2, bay * 0.3);
      for (let i = 0; i < n; i++, k++) {
        const u = i * bay, rise = [1.2, 0.2, 1.9, 0.6][k % 4], out = k % 2 ? 0.45 : 0.12;
        strip(e, u, u + gw, y0, top);
        louvres(e, u + gw, u + bay, y0, top + rise, out);
        ebox(far, e, u + gw, u + bay, top + rise, top + rise + 0.12, -0.6, out + 0.08, C(STONE));
      }
    }
    ebox(far, e, -0.05, e.len + 0.05, top - 0.15, top + 0.25, -0.4, -0.05, C(STONE_D));
    ebox(glow, e, 0, e.len, L2 - 0.12, L2 - 0.02, 0.12, 0.17, C(0xffd9a6, 0.6), { sides: false });
    // big shop names on the faces that look onto walkways, on dark boards so that they read against the white
    if (e.len > 30 && openEdge(e)) for (const u of e.nz > 0.99 ? [5.6, e.len - 5.6] : e.len > 80 ? [e.len * 0.14, e.len * 0.5, e.len * 0.86] : [e.len * 0.2, e.len * 0.8]) {
      ebox(far, e, u - 4.6, u + 4.6, L2 + FLOOR_H * 2 - 1.4, L2 + FLOOR_H * 2 + 0.4, 0.2, 0.55, C(0x23262b));
      shopSign(signs, e, u, L2 + FLOOR_H * 2 - 1.2, 1.3, nameI += 3, 0.6, 0xffffff);
    }
  });

  // ---------- stepped upper volumes along the east side of the roof ----------
  const D = p.z1 - p.z0, W = p.x1 - p.x0;
  for (const [a, b, c, d, h] of UPPER) {
    const x0 = p.x0 + a, x1 = p.x1 - b, z0 = p.z0 + c * D, z1 = p.z0 + d * D;
    cap(far, rect(x0, x1, z0, z1), h - 0.02, C(0xb9bfc4));
    edgesOf(rect(x0, x1, z0, z1)).forEach((e, i) => {
      const gw = Math.min(3, e.len * 0.28), a = i % 2 ? e.len * 0.55 : e.len * 0.18;
      strip(e, a, a + gw, top, h - 0.5, -0.18);
      louvres(e, 0, a, top, h, 0.05, 1.25);
      louvres(e, a + gw, e.len, top, h, 0.05, 1.25);
      ebox(far, e, 0, e.len, h - 0.02, h + 0.3, -0.4, 0.12, C(STONE));
      ebox(glow, e, 0.1, e.len - 0.1, h + 0.04, h + 0.12, 0.1, 0.16, C(0xbfe8ff, 0.8), { sides: false });
      if (e.nx > 0.99 && e.len > 25) ebox(far, e, 0, e.len, h - 3.1, h - 2.6, -0.1, 0.2, C(0x4a525a));
    });
  }

  // ---------- tall glazed atrium on the south side ----------
  const longest = (f) => E.filter(f).sort((a, b) => b.len - a.len)[0];   // the arcs have nearly-south segments too
  const south = longest(e => e.nz > 0.99), m = south.len / 2;
  lit_(far, 1.5, () => equad(far, south, m - 6, m + 6, L2 + 0.4, top - 0.2, 0.05, C(0xf2dcae, 0.6)));
  for (let y = L2 + 0.4; y < top - 1; y += FLOOR_H) { equad(lit, south, m - 6, m + 6, y + 0.1, y + 0.25, 0.08, C(0x6d5a40, 0.9)); for (let u = m - 5; u < m + 5; u += 1.6) equad(lit, south, u, u + 0.5, y + 0.25, y + 1.2 + rng() * 0.6, 0.08, C([0x4a4440, 0x8a3b32, 0x39434b][Math.floor(rng() * 3)], 0.8)); }
  equad(glass, south, m - 6, m + 6, L2 + 0.4, top - 0.2, 0.55, C(0xd6f1fb));
  for (let u = m - 6; u <= m + 6.01; u += 2) ebox(solid, south, u - 0.05, u + 0.05, L2 + 0.4, top - 0.2, 0.5, 0.62, C(0xc8d0d6), { top: false, bottom: false });
  for (const u of [m - 6.5, m + 6.5]) {
    lit_(far, 0.7, () => ebox(far, south, u - 0.5, u + 0.5, GROUND, p.h + 1.4, -0.3, 1.0, C(STONE)));
    const [x, , z] = at(south, u, 0, 0.5); col(x - 0.5, x + 0.5, z - 0.5, z + 0.5, GROUND, p.h, 'wall');
  }
  lit_(far, 0.7, () => ebox(far, south, m - 7, m + 7, top - 0.2, p.h + 1.4, -0.3, 1.0, C(STONE)));
  ebox(solid, south, m - 5.4, m + 5.4, top - 0.35, top + 1.65, 0.9, 1.02, C(0x1d2024));               // dark board: the name reads by day and night
  destSign(signs, south, m, top - 0.2, 1.7, 'west', 1.06, 0xffe9c0);
  ebox(glow, south, m - 6, m + 6, top - 0.3, top - 0.2, 0.6, 0.95, C(0xffe6c0, 0.9), { sides: false });
  // L2 doors beside the west terrace
  const east = longest(e => e.nx > 0.99);
  for (let u = 4; u < east.len - 4; u += 7.5) {
    lit_(far, 1.8, () => equad(far, east, u, u + 2.4, L2 + 0.02, L2 + 3.1, 0.02, C(0xf0cf96, 0.7)));
    for (const v of [u, u + 1.2, u + 2.4]) ebox(solid, east, v - 0.06, v + 0.06, L2, L2 + 3.15, -0.1, 0.12, C(0x2b2d30), { top: false, bottom: false });
    ebox(solid, east, u - 0.3, u + 2.7, L2 + 3.15, L2 + 3.35, -0.2, 0.7, C(0x2b2d30));
  }

  // ---------- roof: stone deck, three runs of skylights in two lengths each, plant rooms and planting on the western half ----------
  const y = top, zm = p.z0 + D * 0.5;
  cap(far, inset(poly, 0.35), y + 0.05, C(0xb9b2a5));
  for (const x of [p.x0 + 8, p.x0 + 17, p.x0 + 26]) for (const [z0, z1] of [[p.z0 + 9, zm - 4], [zm + 4, p.z1 - 14]]) {
    far.box(x - 1.6, x + 1.6, y + 0.05, y + 0.65, z0, z1, C(0x3f474f));
    lit_(far, 1.2, () => far.flat(x - 1.3, x + 1.3, z0 + 0.3, z1 - 0.3, y + 0.69, C(0x7fa8b8, 0.8)));
    for (const dx of [-1.55, 1.45]) glow.flat(x + dx, x + dx + 0.1, z0, z1, y + 0.8, C(0x8fe4ff, 0.6));
    for (let z = z0 + 3; z < z1; z += 4) far.box(x - 1.65, x + 1.65, y + 0.65, y + 0.78, z, z + 0.14, C(0xd6dade));
  }
  const bed = (x0, x1, z0, z1) => {
    far.box(x0, x1, y, y + 0.6, z0, z1, C(0x8d877c));
    for (let x = x0 + 0.8; x < x1 - 0.5; x += 2.1) for (let z = z0 + 0.8; z < z1 - 0.3; z += 2.1) { const r = 0.55 + rng() * 0.5; solid.prism(x, z, y + 0.6, y + 0.6 + r * 1.4, r, r * 0.35, 6, C([0x5f8a3a, 0x76a046, 0x4a7332][Math.floor(rng() * 3)]), true, rng()); }
  };
  bed(p.x0 + 4, p.x0 + W * 0.55, p.z1 - 9, p.z1 - 6);
  bed(p.x0 + 4, p.x0 + W * 0.55, zm - 2.2, zm + 2.2);
  bed(p.x0 + 31, p.x0 + 33.5, p.z0 + 9, zm - 4); bed(p.x0 + 31, p.x0 + 33.5, zm + 4, p.z1 - 14);
  for (const x of [p.x0 + 10, p.x0 + 27, p.x0 + 44]) far.box(x - 4.5, x + 4.5, y, y + 1.8, p.z0 + 2, p.z0 + 5.5, C(0x8d8f92));
  for (let z = p.z0 + 16; z < p.z1 - 18; z += 21) far.box(p.x0 + 1.2, p.x0 + 3.6, y, y + 1.3, z, z + 7, C(0x9a9ca0));

  pool(at(south, m, 0, 3)[0], p.z1 + 3, 10, 5, 0xffe6c0, 0.7);
  pool(p.x0 + 29, p.z1 + 2, 30, 4, 0xffd9a0, 0.25);
}
