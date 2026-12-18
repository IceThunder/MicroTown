// University (大学): 2 walkable floors. Ground: lobby with two staircases, a big lecture hall with raked (stepped,
// walkable) seating, lounge, classroom wings. Upper floor: seminar-room wings; the lecture hall is a double-height void.
import { VolumeBuilder } from './builder.js';
import { classroom } from './school.js';

export function buildUniversity(W, D) {
  const H = 5.0, b = new VolumeBuilder(W, D, H, 2);
  const wallHex = 0xe6e3dc;
  b.shell({ floorHex: 0xc9c5ba, wallHex, winEvery: 7 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const RD = Math.min(9, W * 0.12), zf = z1 - 16;
  const hw = Math.min(44, W - 2 * (RD + 10)), hx0 = -hw / 2, hx1 = hw / 2, zh1 = z0 + Math.min(30, (zf - z0) * 0.5);

  // wings (ground)
  b.roomStrip({ axis: 'z', a0: z0, a1: zf, p: x0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: (bb, r) => classroom(bb, r) });
  b.roomStrip({ axis: 'z', a0: z0, a1: zf, p: x1 - RD, dir: 1, depth: RD - 0.9, wallHex, fill: (bb, r) => classroom(bb, r) });

  // lecture hall: walls with two doorways on the lobby side, stage, 14 stepped tiers (walkable, 0.18 m rise each)
  b.wallA('x', zh1, hx0, hx1, [[hx0 + 5, 3], [hx1 - 5, 3]], wallHex, b.H);
  b.wallA('z', hx0, z0, zh1, [], wallHex, b.H); b.wallA('z', hx1, z0, zh1, [], wallHex, b.H);
  b.box(0, zh1 - 1.6, Math.min(20, hw - 8), 3, 0, 0.35, 0x7a4f36, { c: false });
  b.walk.push({ minX: -Math.min(20, hw - 8) / 2, maxX: Math.min(20, hw - 8) / 2, minZ: zh1 - 3.1, maxZ: zh1 - 0.1, y0: 0, y1: 0.35 });
  const rows = Math.max(6, Math.min(14, Math.floor((zh1 - z0 - 6) / 1.1)));
  const SEAT = [0x2d5a8a, 0x8a3a3a];
  for (let k = 0; k < rows; k++) {
    const zc = zh1 - 5 - k * 1.1, top = (k + 1) * 0.18, tw = hw - 1.6;
    b.box(0, zc, tw, 1.1, 0, top, 0xcfc9bb, { skip: 'd' });
    b.walk.push({ minX: -tw / 2, maxX: tw / 2, minZ: zc - 0.55, maxZ: zc + 0.55, y0: 0, y1: top });
    for (const s of [-1, 1]) {
      const w = tw / 2 - 2.2;
      b.box(s * (1.4 + w / 2 + 0.2), zc + 0.1, w, 0.5, top, 0.45, SEAT[(k >> 2) & 1], { skip: 'd' });
      b.box(s * (1.4 + w / 2 + 0.2), zc - 0.3, w, 0.1, top + 0.45, 0.5, SEAT[(k >> 2) & 1], { skip: 'ud' });
    }
  }
  // blackboards + projection screen on the stage side
  b.sign(0, 1.6, zh1 - 0.3, 14, 2.6, 0.1, 0xf4f8ff, 1.2);
  for (let x = hx0 + 7; x < hx1 - 4; x += 12) for (let z = z0 + 6; z < zh1 - 3; z += 9) b.box(x, z, 4, 0.8, b.H - 0.08, 0.06, 0xfff2d8, { k: 'light', m: 2.4, skip: 'u' });

  // lobby + lounge (ground)
  b.box(0, z1 - 7, 8, 1.2, 0, 1.1, 0x2a4f7a, { c: true });
  b.sign(0, 3.0, z1 - 7.6, 6, 0.8, 0.1, 0xfff6d8, 1.6);
  for (let x = hx0 - 4; x >= x0 + RD + 6; x -= 8) for (const s of [-1, 1]) { b.box(s * (-x), zh1 + 8, 3, 1.4, 0, 0.75, 0xb48a5a, { c: true }); b.box(s * (-x), zh1 + 11, 3, 0.5, 0, 0.45, 0x5a6f86); }
  b.tree(-(x1 - RD - 5), zf - 3, 3, 0x4a8f4a); b.tree((x1 - RD - 5), zf - 3, 3, 0x4a8f4a);
  const holes = [-1, 1].map(s => b.stairs({ axis: 'z', a0: z1 - 3, dir: -1, p: s * (x1 - RD - 8), w: 3.4, level: 0 }));
  b.lightGridRect(x0 + RD + 2, x1 - RD - 2, zh1 + 2, z1 - 2, 9, 3, 0.8);
  for (let z = z0 + 6; z < zf; z += 10) { b.panel(x0 + RD + 1.5, z, 0.7, 4); b.panel(x1 - RD - 1.5, z, 0.7, 4); }

  // upper floor
  holes.push({ x0: hx0, x1: hx1, z0: z0, z1: zh1 });
  b.slab(1, holes);
  b.at(1, () => {
    const lite = (bb, r) => classroom(bb, r, true);
    b.roomStrip({ axis: 'z', a0: z0, a1: zf - 4, p: x0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: lite });
    b.roomStrip({ axis: 'z', a0: z0, a1: zf - 4, p: x1 - RD, dir: 1, depth: RD - 0.9, wallHex, fill: lite });
    for (let z = z0 + 6; z < zf - 4; z += 10) { b.panel(x0 + RD + 1.5, z, 0.7, 4); b.panel(x1 - RD - 1.5, z, 0.7, 4); }
    for (let x = x0 + RD + 6; x < x1 - RD - 4; x += 12) b.box(x, zh1 + 6, 4, 1.2, 0, 0.75, 0xb48a5a, { c: true });
    b.lightGridRect(x0 + RD + 2, x1 - RD - 2, zh1 + 2, z1 - 2, 9, 3, 0.8);
  });
  return b;
}
