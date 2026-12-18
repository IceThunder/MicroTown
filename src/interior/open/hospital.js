// Hospital lobby: reception, waiting rows, pharmacy counter, elevators, central corridor with wards.
import { VolumeBuilder } from './builder.js';

export function buildHospital(W, D) {
  const H = 4.6, b = new VolumeBuilder(W, D, H);
  const wallHex = 0xd4e6f4;   // hospital white (cool, not cream)
  b.shell({ floorHex: 0xaec8d6, wallHex, winEvery: 7 });   // light blue-grey vinyl floor
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const lobbyZ = z1 - 26;
  // wards along the sides, accessed from a 6 m central/side corridors
  const ward = (bb, r) => {
    for (let k = 0; k < 2; k++) {
      bb.boxA(r.axis, r.a - 1.4 + k * 2.8, r.p + r.dir * (r.depth - 1.5), 1.0, 2.0, 0.0, 0.55, 0xd9e9f3, { c: true });
      bb.boxA(r.axis, r.a - 1.4 + k * 2.8, r.p + r.dir * (r.depth - 2.4), 0.9, 0.5, 0.55, 0.15, 0x6fb7c8);
    }
    bb.panel(...(r.axis === 'x' ? [r.a, r.p + r.dir * r.depth / 2] : [r.p + r.dir * r.depth / 2, r.a]), 1, 1);
  };
  const RD = 8;
  b.roomStrip({ axis: 'z', a0: z0, a1: lobbyZ, p: x0 + RD, dir: -1, depth: RD - 0.9, width: 8, wallHex, fill: ward });
  b.roomStrip({ axis: 'z', a0: z0, a1: lobbyZ, p: x1 - RD, dir: 1, depth: RD - 0.9, width: 8, wallHex, fill: ward });
  // middle block (labs / imaging) with two openings, leaving two corridors
  b.box(0, (z0 + lobbyZ) / 2, W - 2 * (RD + 6) - 8, lobbyZ - z0 - 16, 0, H, 0xdbeaf4, { c: true });
  b.box(0, z0 + 6, 4, 0.2, 0, 2.4, 0x2a4f7a);
  // lobby: reception counter, waiting chair rows, pharmacy counter, elevators, green cross
  b.box(-8, lobbyZ + 8, 12, 1.4, 0, 1.1, 0x2a6f8a, { c: true });
  b.sign(-8, 2.8, lobbyZ + 8.7, 8, 0.9, 0.12, 0xe8fff0, 1.6);
  b.box(18, lobbyZ + 9, 10, 1.2, 0, 1.1, 0x4a8a5a, { c: true });
  b.sign(18, 2.8, lobbyZ + 9.7, 5, 0.8, 0.12, 0x70ff90, 2);
  for (let r = 0; r < 3; r++) for (const s of [-1, 1])
    b.box(s * 14 - (s > 0 ? 3 : 0) + (s < 0 ? 3 : 0), z1 - 6 - r * 3.4, 10, 0.8, 0, 0.9, 0x3b6e8f, { c: true });
  for (const s of [-1, 1]) { b.box(s * 5, lobbyZ + 0.6, 3.2, 0.6, 0, 2.4, 0xc3d3db, { c: true }); b.box(s * 5, lobbyZ + 0.95, 1.2, 0.05, 0, 2.2, 0x222a30); }
  b.sign(0, 3.4, lobbyZ + 0.4, 1.8, 1.8, 0.1, 0x40ff80, 2.2); b.sign(0, 4.0, lobbyZ + 0.4, 0.6, 0.6, 0.1, 0xffffff, 2);
  b.lightGridRect(x0 + 3, x1 - 3, lobbyZ + 2, z1 - 2, 8, 4, 0.8, 0xf3f8ff);
  for (let z = z0 + 6; z < lobbyZ - 2; z += 9) { b.panel(-(RD + 3), z, 0.7, 4, 0xf4fbff); b.panel(RD + 3, z, 0.7, 4, 0xf4fbff); }
  return b;
}
