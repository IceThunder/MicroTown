// Community hall (公民館): lobby + notice boards, multipurpose hall with stage and chairs, meeting rooms,
// tatami room, cooking room, craft room.
import { VolumeBuilder } from './builder.js';

export function buildCommunityHall(W, D) {
  const H = 4.8, b = new VolumeBuilder(W, D, H);
  const wallHex = 0xf1ece0;
  b.shell({ floorHex: 0xc9c0ac, wallHex, winEvery: 6 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const RD = Math.min(9, W * 0.2), zf = z1 - 14;
  // lobby: reception, notice boards, benches, plants
  b.box(0, z1 - 7, 8, 1.2, 0, 1.1, 0x2a6f8a, { c: true });
  b.sign(0, 3.0, z1 - 7.6, 6, 0.8, 0.1, 0xe8fff0, 1.6);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) b.box(s * (x1 - 0.5 - 0.0) * 0.999, z1 - 6 - k * 3.4, 0.12, 2.4, 1.2, 1.2, [0xf2c14e, 0xe86a5a, 0x6cc28a][k], { k: 'light', m: 1.1 });
    b.box(s * 10, z1 - 10, 4, 0.8, 0, 0.5, 0x7a5a3a, { c: true });
    b.tree(s * 16, z1 - 4, 2.4, 0x4a8f4a);
  }
  // multipurpose hall (back-centre): stage + folding chairs
  const hw = Math.min(40, W - 2 * (RD + 4)), hd = Math.min(28, zf - z0 - 4), hz1 = z0 + hd;
  b.wallA('x', hz1, -hw / 2, hw / 2, [[-hw / 4, 4], [hw / 4, 4]], wallHex);
  b.wallA('z', -hw / 2, z0, hz1, [], wallHex); b.wallA('z', hw / 2, z0, hz1, [], wallHex);
  b.box(0, z0 + 2.5, Math.min(18, hw - 6), 4, 0, 0.9, 0x7a4f36, { c: true });
  b.box(0, z0 + 0.5, Math.min(18, hw - 6), 0.2, 0.9, 3.0, 0xb0302e);                 // curtain
  for (let r = 0; r < Math.floor((hd - 9) / 1.6); r++) for (const s of [-1, 1]) {
    b.box(s * (hw / 4 + 0.5), z0 + 7.5 + r * 1.6, hw / 2 - 3.5, 0.6, 0, 0.5, 0x3b5e8f, {});
  }
  for (let x = -hw / 2 + 6; x < hw / 2 - 4; x += 8) b.panel(x, z0 + hd / 2, 3, 0.8);
  b.panel(0, z0 + hd * 0.8, 3, 0.8);
  // meeting rooms (west), tatami / cooking / craft rooms (east)
  const meeting = (bb, r) => {
    bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth / 2), r.w - 4, 1.6, 0, 0.75, 0xb99a6b, { c: true });
    for (const s of [-1, 1]) bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth / 2) + s * 1.3, r.w - 4.5, 0.5, 0, 0.45, 0x5a6f86);
    bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth - 0.4), Math.min(4, r.w - 2), 0.1, 1.0, 1.0, 0xf4f4f0);
    bb.panel(...(r.axis === 'x' ? [r.a, r.p + r.dir * r.depth / 2] : [r.p + r.dir * r.depth / 2, r.a]), r.axis === 'x' ? r.w * 0.4 : 0.7, r.axis === 'x' ? 0.7 : r.w * 0.4);
  };
  const special = (bb, r) => {
    const k = r.i % 3, mid = r.p + r.dir * (r.depth / 2), pl = (bb2, ...a) => bb2.panel(...(r.axis === 'x' ? [r.a, mid] : [mid, r.a]), r.axis === 'x' ? r.w * 0.4 : 0.7, r.axis === 'x' ? 0.7 : r.w * 0.4);
    if (k === 0) {            // tatami room: green mats + low table
      bb.boxA(r.axis, r.a, mid, r.w - 2, r.depth - 2, 0, 0.06, 0x9bb06a, { skip: 'd' });
      bb.boxA(r.axis, r.a, mid, 0.14, r.depth - 2, 0.06, 0.01, 0x4a5a30); bb.boxA(r.axis, r.a, mid, r.w - 2, 0.14, 0.06, 0.01, 0x4a5a30);
      bb.boxA(r.axis, r.a, mid, 2.6, 1.4, 0.06, 0.38, 0x6b4a2f, { c: true });
    } else if (k === 1) {     // cooking room: counters + stoves
      for (let j = 0; j < 2; j++) bb.boxA(r.axis, r.a, r.p + r.dir * (3 + j * 2.8), r.w - 3, 1.0, 0, 0.9, 0xd9d9d4, { c: true });
      bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth - 0.9), r.w - 2, 0.7, 0, 0.9, 0x9aa7b1, { c: true });
      bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth - 0.9), r.w - 3, 0.7, 0.9, 0.05, 0x333333);
    } else {                  // craft room: big tables
      for (let j = 0; j < 2; j++) bb.boxA(r.axis, r.a, r.p + r.dir * (2.4 + j * 3), r.w - 3, 1.2, 0, 0.75, 0xc9a66b, { c: true });
    }
    pl(bb);
  };
  const wy0 = z0 + hd + 0.5;
  b.roomStrip({ axis: 'z', a0: wy0, a1: zf, p: x0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: meeting });
  b.roomStrip({ axis: 'z', a0: wy0, a1: zf, p: x1 - RD, dir: 1, depth: RD - 0.9, wallHex, fill: special });
  b.roomStrip({ axis: 'z', a0: z0, a1: hz1 - 0.5, p: x0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: meeting });
  b.roomStrip({ axis: 'z', a0: z0, a1: hz1 - 0.5, p: x1 - RD, dir: 1, depth: RD - 0.9, wallHex, fill: special });
  for (let z = z0 + 6; z < zf; z += 9) { b.panel(-(RD + 3 + 2) * 0 + (x0 + RD + 1.5), z, 0.7, 4); b.panel(x1 - RD - 1.5, z, 0.7, 4); }
  b.lightGridRect(x0 + 4, x1 - 4, zf, z1 - 2, 9, 4, 0.8);
  return b;
}
