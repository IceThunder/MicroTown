// School: 2 walkable floors. Ground: front lobby with shoe lockers + two staircases, U of classroom wings around a
// double-height gym hall. Upper floor: classroom wings + corridors (gym hall is a void with railings).
import { VolumeBuilder } from './builder.js';

/** classroom fill for roomStrip; lite = fewer props (upper floors / budget) */
export const classroom = (bb, r, lite = false) => {
  const far = r.p + r.dir * (r.depth - 0.4);
  bb.boxA(r.axis, r.a, far, Math.min(5, r.w - 2), 0.1, 1.0, 1.1, 0x2f5a42);
  bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth - 1.6), 1.6, 0.7, 0, 0.75, 0x8a6a45, { c: true });
  for (let k = 0; k < (lite ? 2 : 3); k++) bb.boxA(r.axis, r.a, r.p + r.dir * (2.4 + k * 2.2), r.w - 3, 0.9, 0, 0.72, 0xb99a6b, { skip: 'd' });
  bb.panel(...(r.axis === 'x' ? [r.a, r.p + r.dir * r.depth / 2] : [r.p + r.dir * r.depth / 2, r.a]),
    r.axis === 'x' ? r.w * 0.5 : 0.7, r.axis === 'x' ? 0.7 : r.w * 0.5);
};

export function buildSchool(W, D, floors = 3, kind = 'schoolElementary') {
  const H = 4.2, b = new VolumeBuilder(W, D, H, 2);
  const wallHex = kind === 'schoolHigh' ? 0xe3e6ec : 0xf1ede0;
  b.shell({ floorHex: 0xc9c2ae, wallHex });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const RD = 9, CW = 3, zf = z1 - 16;   // room depth, corridor width, lobby start

  // back wing + two side wings
  b.roomStrip({ axis: 'x', a0: x0, a1: x1, p: z0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: (bb, r) => classroom(bb, r) });
  b.roomStrip({ axis: 'z', a0: z0 + RD + CW, a1: z1, p: x0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: (bb, r) => classroom(bb, r) });
  b.roomStrip({ axis: 'z', a0: z0 + RD + CW, a1: z1, p: x1 - RD, dir: 1, depth: RD - 0.9, wallHex, fill: (bb, r) => classroom(bb, r) });
  // wall closing the corridor region of the back wing at the wing corners is provided by the strips
  // corridor lights
  for (let x = x0 + 8; x < x1 - 4; x += 9) b.panel(x, z0 + RD + 1.5, 1.0, 5, 0xfff2d8, 2.4);
  for (let z = z0 + RD + CW + 6; z < zf; z += 9) { b.panel(x0 + RD + 1.5, z, 0.7, 5); b.panel(x1 - RD - 1.5, z, 0.7, 5); }

  // gym hall (centre): court, hoops, stage
  const hx0 = x0 + RD + CW, hx1 = x1 - RD - CW, hz0 = z0 + RD + CW, hz1 = zf;
  const hcx = (hx0 + hx1) / 2, hcz = (hz0 + hz1) / 2;
  b.box(hcx, hcz, hx1 - hx0 - 2, hz1 - hz0 - 6, 0.0, 0.02, 0xd9a35c, { skip: 'd' });
  b.box(hcx, hcz, hx1 - hx0 - 2.6, 0.18, 0.02, 0.01, 0xffffff);
  b.box(hcx, hcz, 0.18, hz1 - hz0 - 6.6, 0.02, 0.01, 0xffffff);
  b.box(hcx, hz0 + 1.3, Math.min(18, hx1 - hx0 - 6), 2.2, 0, 0.9, 0x7a4f36, { c: true });          // stage
  for (const s of [-1, 1]) { b.box(hcx, hcz + s * ((hz1 - hz0) / 2 - 4), 0.1, 1.6, 2.8, 0.9, 0xffffff); b.box(hcx, hcz + s * ((hz1 - hz0) / 2 - 3.9), 0.12, 0.12, 0.0, 3.1, 0x888888); }
  for (let x = hx0 + 6; x < hx1 - 4; x += 12) for (let z = hz0 + 8; z < hz1 - 4; z += 12) b.box(x, z, 4, 0.8, b.H - 0.08, 0.06, 0xfff2d8, { k: 'light', m: 2.6, skip: 'u' });

  // lobby: shoe lockers (getabako) rows, stairs on both sides, info board, bench
  const lx0 = x0 + RD, lx1 = x1 - RD;
  for (let r = 0; r < 2; r++) for (const sx of [-1, 1])
    b.box(sx * 8, z1 - 5 - r * 3.4, 8, 0.7, 0, 1.7, 0x9fb0b8, { c: true });
  b.box(0, zf + 1.2, 7, 0.4, 1.1, 1.1, 0x2a4f7a);
  b.sign(0, 2.4, zf + 0.9, 6, 0.9, 0.1, 0xfff6d8, 1.6);
  const holes = [];
  for (const sx of [-1, 1]) holes.push(b.stairs({ axis: 'z', a0: z1 - 3, dir: -1, p: sx * (lx1 - 5), w: 3, level: 0 }));
  b.lightGridRect(lx0 + 2, lx1 - 2, zf + 2, z1 - 1, 7, 3, 0.8);

  // ---- upper floor: slab with stairwell + gym voids, classroom wings, corridor lights ----
  holes.push({ x0: hx0, x1: hx1, z0: hz0, z1: hz1 });
  b.slab(1, holes);
  b.at(1, () => {
    const lite = (bb, r) => classroom(bb, r, true);
    b.roomStrip({ axis: 'x', a0: x0, a1: x1, p: z0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: lite });
    b.roomStrip({ axis: 'z', a0: z0 + RD + CW, a1: z1 - 14, p: x0 + RD, dir: -1, depth: RD - 0.9, wallHex, fill: lite });
    b.roomStrip({ axis: 'z', a0: z0 + RD + CW, a1: z1 - 14, p: x1 - RD, dir: 1, depth: RD - 0.9, wallHex, fill: lite });
    for (let x = x0 + 8; x < x1 - 4; x += 9) b.panel(x, z0 + RD + 1.5, 1.0, 5, 0xfff2d8, 2.4);
    for (let z = z0 + RD + CW + 6; z < zf; z += 9) { b.panel(x0 + RD + 1.5, z, 0.7, 5); b.panel(x1 - RD - 1.5, z, 0.7, 5); }
    b.lightGridRect(lx0 + 2, lx1 - 2, zf + 2, z1 - 1, 9, 3, 0.8);
    b.box(0, zf + 3, 8, 0.7, 0, 0.9, 0x7a5a3a, { c: true });   // bench on the landing
  });
  return b;
}
