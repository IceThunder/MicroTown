// 3.3 潮流中心: a fashion block of five floors (55 x 70 m) with a bold white grid over coloured bays, one LED media facade wrapping the south-east
// corner, its name on the lane side and towards the forecourt, and two big entrances (east to 3.3 潮街, south to the forecourt).
import { PAVILIONS, GROUND, L2, FLOOR_H } from './layout.js';
import { C, edgesOf, inset, ebox, equad, cap, lit_ } from './geo.js';
import { footprint, polyColliders, ledScreen } from './common.js';
import { shopSign, HUB_NAME } from './signs.js';

const BAYS = [0xd8325a, 0x2a2f38, 0x2a2f38, 0x6a3fd0, 0x1f8fb0, 0x2a2f38, 0xf08a2c, 0x2a2f38];
const WHITE = 0xf1efe8;

export function buildHub(K) {
  const { far, gloss, glow, solid, lit, signs, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.skin === 'hub'), poly = footprint(p), E = edgesOf(poly), top = p.h - 0.6;
  polyColliders(col, poly, GROUND, p.h);
  K.groundFloor(p, poly, { tones: [0xd8325a, 0x6a3fd0, 0x1f8fb0, 0xf08a2c], core: 0x2a2f38, frame: 0x2a2f38, led: 0xff5f8a }, false);
  cap(far, poly, L2 - 0.5, C(0x2a2f38), -1);
  E.forEach((e) => {
    const n = Math.round(e.len / 6.5), du = e.len / n;
    for (let f = 0; f < p.floors - 1; f++) {
      const y = L2 + f * FLOOR_H, y1 = y + FLOOR_H;
      for (let i = 0; i < n; i++) {
        const u = i * du, hex = BAYS[Math.floor(rng() * BAYS.length)];
        lit_(far, 0.55, () => equad(far, e, u, u + du, y, y1, -0.5, C(hex)));
        equad(gloss, e, u + 0.55, u + du - 0.55, y + 0.6, y1 - 0.4, -0.42, C(0x3d6072));
        if (rng() < 0.4) {
          const warm = rng() < 0.6 ? 0xf0cf96 : 0xd9e8ff;
          lit_(far, 2.0, () => equad(far, e, u + 0.8, u + du - 0.8, y + 0.85, y1 - 0.65, -0.39, C(warm, 0.55)));
          equad(lit, e, u + 0.8, u + du - 0.8, y + 0.85, y1 - 0.65, -0.37, C(warm, 0.6));
        }
      }
    }
    // the grid itself
    for (let i = 0; i <= n; i++) lit_(far, 0.3, () => ebox(far, e, Math.max(0, i * du - 0.3), Math.min(e.len, i * du + 0.3), L2 - 0.5, p.h, -0.5, 0.35, C(WHITE), { bottom: false }));
    for (let y = L2; y <= top + 0.01; y += FLOOR_H) { lit_(far, 0.3, () => ebox(far, e, 0, e.len, y - 0.3, y + 0.3, -0.5, 0.3, C(WHITE))); ebox(glow, e, 0.1, e.len - 0.1, y - 0.36, y - 0.3, 0.1, 0.28, C(0xff5f8a, 0.55), { sides: false, top: false }); }
    ebox(far, e, 0, e.len, top, p.h, -0.5, 0.2, C(WHITE));
  });
  const east = E.find(e => e.nx > 0.99), south = E.find(e => e.nz > 0.99);
  // the media facade: one screen folded round the south-east corner (u runs south on the east face, west on the south face)
  const y0 = L2 + 0.6, y1 = top - 4.6;
  ledScreen(K, east, east.len * 0.6, east.len - 0.9, y0, y1, 0.62, 4);
  ledScreen(K, south, 0.9, south.len * 0.4, y0, y1, 0.62, 7);
  for (const [e, u] of [[east, east.len * 0.4], [south, south.len * 0.62]]) {
    ebox(far, e, u - 9.5, u + 9.5, top - 4.0, top - 1.2, -0.3, 0.55, C(0x17191d));
    shopSign(signs, e, u, top - 3.75, 2.3, HUB_NAME, 0.6, 0xffffff);
    ebox(glow, e, u - 9.5, u + 9.5, top - 4.1, top - 4.0, 0.3, 0.6, C(0xff5f8a, 0.95), { sides: false });
    // entrance: a deep black portal with a lit soffit
    const v = e === east ? u : e.len * 0.5;
    for (const s of [-4, 4]) ebox(far, e, v + s - 0.35, v + s + 0.35, GROUND, 5.0, -0.2, 0.9, C(0x17191d));
    ebox(far, e, v - 4.35, v + 4.35, 4.55, 5.2, -0.2, 1.8, C(0x17191d));
    ebox(glow, e, v - 3.8, v + 3.8, 4.48, 4.55, 0.3, 1.6, C(0xfff0d8, 0.85), { sides: false, top: false });
    ebox(glow, e, v - 4.35, v + 4.35, 4.85, 4.95, 1.8, 1.85, C(0xff5f8a, 0.95), { sides: false });
    for (const s of [-4, 4]) { const a = e.ax + e.tx * (v + s) + e.nx * 0.45, b = e.az + e.tz * (v + s) + e.nz * 0.45; col(a - 0.45, a + 0.45, b - 0.45, b + 0.45, GROUND, 4.5, 'wall'); }
  }
  // roof: a court of plant and a lit frame crown
  cap(far, inset(poly, 0.5), top + 0.02, C(0x55575c));
  const W = p.x1 - p.x0, D = p.z1 - p.z0;
  for (let i = 0; i < 12; i++) { const x = p.x0 + 4 + (i % 4) * (W - 4) / 4, z = p.z0 + 6 + Math.floor(i / 4) * (D - 12) / 3; far.box(x, x + 7.5, top, top + 1.2 + rng(), z, z + 12, C(0x8d8f92)); }
  for (const x of [p.x0 + 14.6, p.x0 + 27.4, p.x0 + 40.2]) glow.flat(x - 0.2, x + 0.2, p.z0 + 5, p.z1 - 5, top + 0.08, C(0xfff0d8, 0.6));
  for (let x = p.x0 + 4; x < p.x1 - 3; x += 3.2) solid.prism(x, p.z1 - 3, top, top + 1.2, 0.7, 0.25, 6, C(0x5f8a3a), true, rng());
  pool(p.x1 + 3, p.z1 - D * 0.3, 6, 18, 0xff9fc0, 0.5); pool((p.x0 + p.x1) / 2, p.z1 + 3, 16, 5, 0xffd9c0, 0.45);
}
