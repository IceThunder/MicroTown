// Museum (美術館): 2 walkable floors. Ground: lobby (desk, grand staircase) + gallery rooms split by partition walls
// with doorways, framed pictures, plinths. Upper floor: more galleries; staircase opening is railed.
import { VolumeBuilder } from './builder.js';

const ART = [0xc9503c, 0x3c6fb0, 0xe0b040, 0x4a9a6a, 0x8c5aa8, 0xe8e0d0, 0xd9803c, 0x2f4f6a];

export function buildMuseum(W, D) {
  const H = 5.0, b = new VolumeBuilder(W, D, H, 2);
  const wallHex = 0xf4f1ea;
  b.shell({ floorHex: 0xd4cfc4, wallHex, winEvery: 9 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const zg = z1 - 14;                                             // lobby / gallery boundary
  const nc = Math.max(1, Math.round((x1 - x0) / 22)), nr = Math.max(1, Math.round((zg - z0) / 22));
  const cw = (x1 - x0) / nc, rh = (zg - z0) / nr;

  const picture = (axis, p, a, side, k, lvl) => {      // framed picture on a wall running along `axis` at p, offset side=+1/-1
    const q = p + side * 0.2, col = ART[(k * 3 + lvl * 2) % ART.length];
    b.boxA(axis, a, q, 1.9, 0.08, 1.3, 1.5, 0x4a3524, { skip: 'd' });
    b.boxA(axis, a, q + side * 0.05, 1.5, 0.05, 1.5, 1.1, col, { k: 'light', m: 1.15, skip: 'ud' });
  };
  const gallery = (lvl) => {
    // partitions: x-walls between columns, z-walls between rows (doorways at the room centres), front wall to lobby
    const dz = [], dx = [];
    for (let j = 0; j < nr; j++) dz.push([z0 + (j + 0.5) * rh, 4]);
    for (let i = 0; i < nc; i++) dx.push([x0 + (i + 0.5) * cw, 4]);
    for (let i = 1; i < nc; i++) b.wallA('z', x0 + i * cw, z0, zg, dz, wallHex);
    for (let j = 1; j < nr; j++) b.wallA('x', z0 + j * rh, x0, x1, dx, wallHex);
    b.wallA('x', zg, x0, x1, [[0, 6]], wallHex);
    for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) {
      const cx = x0 + (i + 0.5) * cw, cz = z0 + (j + 0.5) * rh, k = i + j * nc, off = Math.min(5.5, cw / 2 - 3);
      // pictures on the room's north / south walls (offset from the doorway)
      for (const s of [-1, 1]) {
        picture('x', z0 + j * rh + (j === 0 ? 0.05 : 0), cx + s * off, +1, k + s, lvl);
        if (lvl === 0 || k % 2) picture('x', z0 + (j + 1) * rh, cx + s * off, -1, k + s + 4, lvl);
      }
      // plinth with a sculpture, small bench
      b.box(cx, cz, 1.4, 1.4, 0, 1.0, 0xe8e4da, { c: true });
      b.box(cx, cz, 0.7, 0.7, 1.0, 0.8 + (k % 3) * 0.3, ART[(k + 2) % ART.length]);
      if (k % 2 === 0) b.box(cx + 4, cz + 3, 2.4, 0.7, 0, 0.45, 0x5a4a3a, { c: true });
      b.panel(cx, cz, 4, 0.8, 0xfff2d8, 2.2);
    }
  };
  // ground floor
  gallery(0);
  b.box(-11, z1 - 6, 6, 1.2, 0, 1.1, 0x2a4f7a, { c: true });                       // info desk
  b.sign(-11, 2.6, z1 - 6.6, 5, 0.8, 0.1, 0xfff6d8, 1.6);
  b.box(11, z1 - 6, 6, 1.2, 0, 1.1, 0x7a4f36, { c: true });                         // ticket / shop counter
  for (const s of [-1, 1]) b.box(s * 18, z1 - 9, 2.4, 2.4, 0, 0.5, 0x7a5a3a, { c: true });
  b.lightGridRect(x0 + 6, x1 - 6, zg + 2, z1 - 2, 10, 3, 0.8);
  const hole = b.stairs({ axis: 'z', a0: z1 - 3, dir: -1, p: 0, w: 4.5, level: 0 });
  b.slab(1, [hole]);
  b.at(1, () => {
    gallery(1);
    b.box(-11, z1 - 6, 8, 0.7, 0, 0.9, 0x7a5a3a, { c: true });
    b.box(11, z1 - 6, 8, 0.7, 0, 0.9, 0x7a5a3a, { c: true });
    b.lightGridRect(x0 + 6, x1 - 6, zg + 2, z1 - 2, 10, 3, 0.8);
  });
  return b;
}
