// Library (図書館): 2 walkable floors. Ground: circulation desk, shelf rows, reading tables with lamps, children's corner; a straight stair on the
// west side leads to the upper floor (stacks + study carrels around the stairwell).
import { VolumeBuilder } from './builder.js';

const BOOK = [0xb5483a, 0x3f6e9a, 0xd9a441, 0x4d8a5c, 0x8a5aa0, 0xc9c1b0, 0x2f5a6a];

export function buildLibrary(W, D) {
  const H = 4.6, b = new VolumeBuilder(W, D, H, 2);
  b.shell({ floorHex: 0xc8baa2, wallHex: 0xf0ebdf, winEvery: 7 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const kidsW = Math.min(26, W * 0.28), xs1 = x1 - kidsW - 2;          // stacks / reading zone ends here
  const zDesk = z1 - 9, zRead0 = z1 - 30, zStack1 = Math.max(z0 + 10, zRead0 - 3);

  // circulation desk + self-checkout kiosks + sign
  b.box(0, zDesk, 10, 1.4, 0, 1.1, 0x7a4f36, { c: true });
  b.box(0, zDesk - 0.9, 8, 0.5, 1.1, 0.9, 0x5c3b27);
  b.sign(0, 3.4, zDesk - 1.5, 6, 0.8, 0.1, 0xfff0c8, 1.6);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) b.box(s * (9 + k * 2.4), zDesk, 1.0, 0.8, 0, 1.3, 0x3a6ea5, { c: true });

  // shelf rows (double sided), broken in the middle by a cross aisle
  let ri = 0;
  for (let x = x0 + 4; x < xs1; x += 3.4, ri++) {
    const segs = zStack1 - (z0 + 4) > 22 ? [[z0 + 4, (z0 + zStack1) / 2 - 1.5], [(z0 + zStack1) / 2 + 1.5, zStack1]] : [[z0 + 4, zStack1]];
    for (const [za, zb] of segs) {
      const zc = (za + zb) / 2, len = zb - za;
      b.box(x, zc, 0.6, len, 0, 2.4, 0x8a6a45, { c: true });
      b.box(x, zc, 0.66, len - 0.5, 0.3, 1.9, BOOK[ri % BOOK.length], { skip: 'ud' });
    }
  }
  // reading zone: tables + benches + lamps
  let ti = 0;
  for (let z = zRead0 + 2; z < zDesk - 6; z += 6.5) for (let x = x0 + 6; x < xs1 - 3; x += 8, ti++) {
    b.box(x, z, 4.2, 1.5, 0, 0.78, 0xb48a5a, { c: true });
    for (const s of [-1, 1]) b.box(x, z + s * 1.3, 3.8, 0.5, 0, 0.45, 0x5a6f86);
    b.box(x, z, 0.5, 0.4, 0.78, 0.35, 0xfff0c0, { k: 'light', m: 1.8 });
  }
  // children's corner: carpet, low shelves, soft blocks, tree, story steps
  const kx = x1 - kidsW / 2 - 0.5, kz0 = z1 - 34, kz1 = z1 - 6, kzc = (kz0 + kz1) / 2;
  b.box(kx, kzc, kidsW - 1, kz1 - kz0, 0, 0.03, 0xf2b99a, { skip: 'd' });
  b.box(kx, kzc, kidsW * 0.5, (kz1 - kz0) * 0.5, 0.03, 0.02, 0x8ec5e8, { skip: 'd' });
  for (let z = kz0 + 2; z < kz1 - 2; z += 4) b.box(x1 - 0.6, z, 0.5, 3.4, 0, 1.0, BOOK[(z | 0) % BOOK.length & 7 ? 1 : 3], { c: true });
  for (let x = kx - kidsW / 2 + 3; x < kx + kidsW / 2 - 3; x += 5) b.box(x, kz0 + 1, 3.6, 0.5, 0, 1.0, BOOK[((x | 0) + 9) % BOOK.length], { c: true });
  const BL = [0xe45b4a, 0xf2c14e, 0x4fa3d9, 0x6cc28a];
  for (let k = 0; k < 8; k++) b.box(kx - 6 + (k % 4) * 3.6, kzc + (k < 4 ? -2 : 3), 1.4 + (k % 3) * 0.3, 1.4, 0, 0.5 + (k % 2) * 0.2, BL[k % 4], { c: true });
  b.tree(kx + 5, kzc - 5, 3.2, 0x58b36a);
  for (let s = 0; s < 3; s++) b.box(kx, kz1 - 3 - s * 0.9, 6 - s, 0.9, 0, 0.25 * (s + 1) * 0.8, 0xe9d3a0, { c: true });
  b.sign(kx, 3.2, z1 - 0.6, 7, 0.8, 0.1, 0xffd0a0, 1.6);
  // lights
  b.lightGridRect(x0 + 4, x1 - 4, z0 + 4, z1 - 3, 11, 4, 0.7);

  // ---- stair (west side of the entrance hall) + upper floor ----
  const hole = b.stairs({ axis: 'z', a0: z1 - 3, dir: -1, p: x0 + 4.5, w: 3, level: 0 });
  b.slab(1, [hole]);
  b.at(1, () => {
    // stacks along the back, double sided rows with a cross aisle in the middle
    for (let x = x0 + 5, ri = 0; x < x1 - 4; x += 4.4, ri++) {
      const zA = z0 + 4, zB = z0 + 19;
      for (const [za, zb] of [[zA, zA + 6.5], [zA + 8.5, zB]]) {
        b.box(x, (za + zb) / 2, 0.6, zb - za, 0, 2.4, 0x8a6a45, { c: true });
        b.box(x, (za + zb) / 2, 0.66, zb - za - 0.5, 0.3, 1.9, BOOK[(ri + 3) % BOOK.length], { skip: 'ud' });
      }
    }
    // study carrels + lamps in the front half (the stair landing at the west end stays clear)
    for (let x = x0 + 13, ti = 0; x < x1 - 5; x += 7.5, ti++) for (const z of [z0 + 25, z0 + 31.5]) {
      b.box(x, z, 4.2, 1.4, 0, 0.78, 0xb48a5a, { c: true });
      for (const s of [-1, 1]) b.box(x, z + s * 1.25, 3.6, 0.5, 0, 0.45, 0x5a6f86);
      b.box(x, z, 0.5, 0.4, 0.78, 0.35, 0xfff0c0, { k: 'light', m: 1.8 });
    }
    b.box(x1 - 5, z1 - 4, 6, 0.8, 0, 0.45, 0x7a5a3a, { c: true });          // window bench
    b.sign(0, 2.9, z0 + 1.6, 7, 0.8, 0.1, 0xfff0c8, 1.6);
    b.lightGridRect(x0 + 4, x1 - 4, z0 + 4, z1 - 3, 11, 4, 0.7);
  });
  return b;
}
