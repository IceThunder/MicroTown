// N1, the emerald gateway beside the crossing: a warm timber core wrapped in translucent-looking emerald glass louvres of shifting tone and
// angle (the gaps let the core glow through at night), a cut corner towards the crossing and a timber entrance facing the spine.
import { PAVILIONS, GROUND, L2 } from './layout.js';
import { C, edgesOf, inset, at, ebox, equad, cap, lit_ } from './geo.js';
import { footprint, polyColliders, numberPlaque } from './common.js';
import { numberSign } from './signs.js';

const TONES = [0x0b6b55, 0x12856a, 0x1fa782, 0x46c79f, 0x8fe3c4, 0x2a9a93];
const TIMBER = [0xc8884a, 0xb5763c, 0xd89a58];

export function buildEmerald(K) {
  const { far, gloss, glass, glow, solid, lit, col, pool, rng } = K;
  const p = PAVILIONS.find(q => q.skin === 'emerald'), poly = footprint(p), E = edgesOf(poly), top = p.h;
  const core = inset(poly, 1.5), CE = edgesOf(core);
  polyColliders(col, poly, GROUND, top);

  // travertine plinth, timber core: battens over lit rooms
  cap(far, poly, GROUND + 0.04, C(0xd9c9a8));
  CE.forEach((e) => {
    lit_(far, 1.6, () => equad(far, e, 0, e.len, GROUND, 4.9, 0, C(0xe0a860, 0.7)));
    equad(glass, e, 0, e.len, GROUND, 4.9, 1.2, C(0xbfe6d6));
    lit_(far, (y) => 0.45 + 0.9 * Math.exp(-Math.max(0, y - L2) / 5), () => {
      for (let y = L2 - 0.4; y < top - 1; y += 5) for (let u = 0, i = 0; u < e.len - 0.05; u += 0.9, i++) equad(far, e, u, Math.min(e.len, u + 0.9), y, Math.min(top, y + 5), 0, C(TIMBER[(i * 7 + Math.round(y)) % 3]));
    });
    for (let y = L2 + 0.6; y < top - 2; y += 5) for (let u = 0.6; u < e.len - 2; u += 2.7) if (rng() < 0.7) {
      equad(lit, e, u, u + 1.8, y, y + 2.8, 0.05, C(rng() < 0.6 ? 0xffd28a : 0xf2b266, 0.8));
      ebox(solid, e, u + 0.85, u + 0.95, y, y + 2.8, 0.05, 0.1, C(0x5a3c22), { top: false, bottom: false, sides: false });
    }
    for (let u = 0.3; u < e.len; u += 0.9) ebox(solid, e, u - 0.05, u + 0.05, L2, top - 0.6, 0, 0.16, C(0x7a4e28), { top: false, bottom: false });
    for (let u = 1.2; u < e.len - 0.5; u += 3.2) ebox(solid, e, u - 0.09, u + 0.09, GROUND, 4.9, 1.14, 1.3, C(0x8a5a30), { top: false, bottom: false });
  });

  // louvre blades: angle and tone follow two slow waves, every floor shifted
  const floors = [[5.05, 10.45], [10.75, top + 0.5]];
  E.forEach((e, ei) => floors.forEach(([y0, y1], f) => {
    for (let u = 0.15; u < e.len - 0.45; u += 0.78) {
      const w1 = Math.sin(u * 0.23 + f * 2.2 + ei * 1.7), w2 = Math.sin(u * 0.61 - f * 1.3 + ei);
      const a = 0.45 + 0.42 * w1, w = 0.62, du = w * Math.cos(a), dd = w * Math.sin(a) * 0.9;
      const tone = TONES[Math.max(0, Math.min(5, Math.floor((w1 + w2 * 0.8 + 1.8) * 1.67)))];
      const lift = f ? Math.max(0, 1 - Math.hypot(at(e, u, 0)[0] - p.x0, at(e, u, 0)[2] - p.z1) / 16) * 2.2 : 0;   // crown rises at the cut corner
      const q = [at(e, u, y0, 0.05), at(e, u + du, y0, 0.05 - dd), at(e, u + du, y1 + lift, 0.05 - dd), at(e, u, y1 + lift, 0.05)];
      const nx = e.nx * Math.cos(a) + e.tx * Math.sin(a), nz = e.nz * Math.cos(a) + e.tz * Math.sin(a);
      gloss.g = 0.2 + 0.25 * (w2 + 1) / 2;
      gloss.quad(...q, C(tone), nx, 0, nz); gloss.quad(...q, C(tone, 0.8), -nx, 0, -nz);
      gloss.g = 0;
      equad(glow, e, u, u + 0.05, y0, y1 + lift, 0.09, C(0x9ff5d0, 0.16 + 0.14 * (w1 + 1)));
      if (f) glow.quad(at(e, u, y1 + lift + 0.02, 0.05), at(e, u + du, y1 + lift + 0.02, 0.05 - dd), at(e, u + du, y1 + lift + 0.02, -0.12 - dd), at(e, u, y1 + lift + 0.02, -0.12), C(0x8ff0c8, 0.6), 0, 1, 0);
    }
  }));
  for (const y of [4.95, 10.6]) {
    for (const e of E) { ebox(far, e, -0.05, e.len + 0.05, y - 0.12, y + 0.12, -1.5, 0.14, C(0xe4d6b4)); ebox(glow, e, 0.05, e.len - 0.05, y - 0.19, y - 0.13, 0.02, 0.16, C(0x8ff0c8, 0.75), { sides: false }); }
    cap(far, poly, y - 0.14, C(0x9a6a3c), -1);
  }
  // roof: deck, garden, a timber pavilion lantern
  cap(far, inset(poly, 0.6), top - 0.55, C(0x8a6a48));
  for (const e of E) ebox(far, e, 0, e.len, top - 0.9, top - 0.45, -1.5, -0.3, C(0x3b3a34));
  for (let i = 0; i < 20; i++) { const x = p.x0 + 4 + rng() * (p.x1 - p.x0 - 8), z = p.z0 + 3 + rng() * (p.z1 - p.z0 - 9), r = 0.5 + rng() * 0.7; solid.prism(x, z, top - 0.55, top - 0.55 + r * 1.5, r, r * 0.35, 6, C([0x4f8a4a, 0x6fa558, 0x3c7446][i % 3]), true, rng()); }
  for (const e of edgesOf(inset(poly, 2.6))) ebox(glow, e, 0, e.len, top - 0.52, top - 0.42, -0.12, 0, C(0xffc478, 0.65), { sides: false });
  const lx = p.x1 - 14, lz = (p.z0 + p.z1) / 2;
  lit_(far, 1.1, () => far.box(lx - 4, lx + 4, top - 0.55, top + 1.6, lz - 3, lz + 3, C(0xc8884a, 0.8)));
  far.box(lx - 5, lx + 5, top + 1.6, top + 1.85, lz - 4, lz + 4, C(0x2e4a40), true);
  glow.box(lx - 4.05, lx + 4.05, top + 1.3, top + 1.55, lz - 3.05, lz + 3.05, C(0xffc478, 0.6));

  // entrance on the west side: deep timber portal, canopy with a slatted soffit, glowing doors
  const west = E.find(e => e.nx < -0.99), m = ((p.z0 + p.z1) / 2 - west.az) * west.tz;   // centred on the block, not on the face the cut corner shortens
  for (const s of [-1, 1]) {
    lit_(far, 0.8, () => ebox(far, west, m + s * 3.2 - 0.3, m + s * 3.2 + 0.3, GROUND, 4.6, -1.4, 1.2, C(0xb5763c)));
    const a = at(west, m + s * 3.2 - 0.3, 0, 0), b = at(west, m + s * 3.2 + 0.3, 0, 1.2);
    col(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), GROUND, 4.6, 'wall');
  }
  lit_(far, 0.6, () => ebox(far, west, m - 3.9, m + 3.9, 4.6, 5.05, -1.4, 2.4, C(0xc8884a)));
  for (let u = m - 3.6; u <= m + 3.6; u += 0.6) ebox(glow, west, u - 0.05, u + 0.05, 4.54, 4.6, -1.3, 2.3, C(0xffc478, 0.55), { sides: false, top: false });
  equad(lit, west, m - 2.9, m + 2.9, GROUND, 4.0, -1.42, C(0xffd9a0, 0.9));
  for (const u of [-2.9, -1.45, 0, 1.45, 2.9]) ebox(solid, west, m + u - 0.05, m + u + 0.05, GROUND, 4.0, -1.42, -1.34, C(0x6a4426), { top: false, bottom: false });
  ebox(solid, west, m - 2.9, m + 2.9, 4.0, 4.55, -1.42, -1.3, C(0x2b2018));
  numberSign(K.signs, west, m, 4.02, 0.5, p.no, -1.27, 0xffe2b0);
  numberSign(K.signs, west, m, 5.45, 1.5, p.no, 0.35, 0xffffff);
  numberPlaque(K, west, m - 5.2, p.no);
  const south = E.find(e => e.nz > 0.99);
  numberPlaque(K, south, south.len / 2, p.no);
  const cut = E.find(e => e.nx < -0.5 && e.nz > 0.5);
  if (cut) { equad(glow, cut, 0.4, cut.len - 0.4, 1.0, 1.08, -0.05, C(0x8ff0c8, 0.7)); numberPlaque(K, cut, cut.len / 2, p.no, 2.15, 0.1); }
  // light on the paving
  pool(p.x0 - 3, (p.z0 + p.z1) / 2 - 2, 5, 7, 0xffc280, 0.8);
  pool(p.x0 + 1, p.z1 + 1, 8, 6, 0x6fe8b8, 0.45);
  for (let x = p.x0 + 12; x < p.x1; x += 11) pool(x, p.z1 + 1.2, 6, 2.6, 0x8ff0c8, 0.35);
}
