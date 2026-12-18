// Shopping mall / department store: 2 walkable floors. Shop-bay rows, kiosks, food court, an up + a down escalator
// pair (walkable moving slopes) to a gallery floor with more shop bays.
import { VolumeBuilder } from './builder.js';

const SHOP = [0xd9534f, 0x4f8fd9, 0xe3b341, 0x56b06e, 0xb06ac9, 0xe07a3c];

export function buildMall(W, D, floors = 4, dept = false) {
  const H = dept ? 4.8 : 5.2, b = new VolumeBuilder(W, D, H, 2);
  b.shell({ floorHex: dept ? 0xd8d0c4 : 0xe0dcd2, wallHex: 0xf2efe8, winEvery: 8 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const bayD = dept ? Math.min(9, W * 0.2) : Math.min(13, W * 0.14);
  const zFront = z1 - 12, zFood = z0 + (dept ? 0 : 18);
  const sideC = x0 + bayD;                      // storefront wall x (west); east mirrored
  // shop bays along both sides (storefront wall with 5 m openings)
  const bay = (bb, r) => {
    const c = SHOP[(r.i * 2 + (r.dir > 0 ? 1 : 0)) % SHOP.length];
    const px = r.p + r.dir * (r.depth - 1);
    bb.boxA(r.axis, r.a, px, r.w - 1.5, 0.3, 0, 2.6, c, { c: true });                 // back-wall display
    bb.boxA(r.axis, r.a, r.p + r.dir * 1.2, r.w - 2.2, 0.15, 3.3, 0.8, c, { k: 'light', m: 1.5 });  // sign band
    if (dept) { for (let k = 0; k < 2; k++) bb.boxA(r.axis, r.a, r.p + r.dir * (3 + k * 3), r.w - 3, 1, 0, 1.4, 0xb9aa8f, { c: true }); }
    else bb.boxA(r.axis, r.a, r.p + r.dir * (r.depth / 2 + 1), r.w - 3.5, 1.1, 0, 1.0, 0xb9aa8f, { c: true });   // counter
  };
  const bays = (zs, ze) => {
    b.roomStrip({ axis: 'z', a0: zs, a1: ze, p: sideC, dir: -1, depth: bayD - 0.9, width: 9, doorW: 5, wallHex: 0xf2efe8, h: 4.5, fill: bay });
    b.roomStrip({ axis: 'z', a0: zs, a1: ze, p: -sideC, dir: 1, depth: bayD - 0.9, width: 9, doorW: 5, wallHex: 0xf2efe8, h: 4.5, fill: bay });
  };
  bays(zFood + 2, zFront);
  // inner island kiosk row
  const ix = x0 + bayD + (dept ? 5 : 14);   // island kiosk column (magnitude; negative x0: the dept store keeps them clear of the escalators at +-2)
  for (let z = zFood + 8; z < zFront - 6; z += 11) for (const s of [-1, 1]) {
    b.box(s * ix, z, 4, 6, 0, 1.2, SHOP[(Math.abs(Math.round(z)) + (s > 0 ? 1 : 0)) % SHOP.length], { c: true });
    b.box(s * ix, z, 4.2, 6.2, 2.6, 0.3, 0xffffff, { k: 'light', m: 1.3 });
    for (const [dx, dz] of [[-1.8, -2.8], [1.8, -2.8], [-1.8, 2.8], [1.8, 2.8]]) b.box(s * ix + dx, z + dz, 0.2, 0.2, 0, 2.6, 0x666666);
  }
  // escalator pair (same slope; one belt carries up, the other down) + upper floor
  const ez = (zFood + zFront) / 2, ex = dept ? 2.0 : 2.4;
  const eRun = (Math.ceil(b.S / 0.18) - 1) * 0.32, ea0 = ez - eRun / 2;
  const holes = [-1, 1].map(s => b.escalator({ axis: 'z', a0: ea0, dir: 1, p: s * ex, w: 1.6, level: 0, move: s < 0 ? 1 : -1 }));
  b.slab(1, holes);
  b.at(1, () => {
    bays(zFood + 2, zFront);
    for (let z = zFood + 8; z < zFront - 6; z += 14) for (const s of [-1, 1]) {
      b.box(s * ix, z, 4, 3, 0, 1.2, SHOP[(Math.abs(Math.round(z)) + (s > 0 ? 1 : 0) + 2) % SHOP.length], { c: true });
    }
    for (let i = 0; i < 3 && zFront - 8 - i * 12 > z0 + 4; i++) for (const s of [-1, 1]) b.box(s * 9, zFront - 8 - i * 12, 1.6, 4, 0, 0.5, 0x7a5a3a, { c: true });
    b.sign(0, 3.4, z0 + 0.7, 12, 1.0, 0.1, 0xffe9b0, 1.4);
    b.lightGridRect(-6, 6, z0 + 6, z1 - 3, 10, 2.2, 2.2, 0xffffff, 2.2);
    for (let z = z0 + 8; z < z1 - 4; z += 10) { b.panel(-ix + 6, z, 4, 0.8); b.panel(ix - 6, z, 4, 0.8); }
  });
  for (let i = 0; i < 4; i++) {
    const z = zFront - 6 - i * 10;
    if (z < zFood + 8) break;
    for (const s of [-1, 1]) b.box(s * 9, z, 1.6, 4, 0, 0.5, 0x7a5a3a, { c: true });
    b.box(0, z, 2.4, 2.4, 0, 1.0, 0x6f8f5a, { c: true }); b.box(0, z, 1.2, 1.2, 1.0, 1.4, 0x3f7a3f);
  }
  // food court at the back
  if (!dept) {
    b.box(0, z0 + 12, W - 2 * bayD - 6, 10, 0.0, 0.02, 0xe5cfa0, { skip: 'd' });
    for (let x = -18; x <= 18; x += 9) for (let z of [z0 + 9, z0 + 15]) {
      b.box(x, z, 2.2, 2.2, 0.72, 0.08, 0xffffff, { c: true }); b.box(x, z, 0.3, 0.3, 0, 0.72, 0x888888);
      b.box(x - 1.8, z, 0.8, 0.8, 0, 0.45, 0xd9534f); b.box(x + 1.8, z, 0.8, 0.8, 0, 0.45, 0x4f8fd9);
    }
    b.roomStrip({ axis: 'x', a0: -W / 2 + bayD + 2, a1: W / 2 - bayD - 2, p: z0 + 5, dir: -1, depth: 3.5, width: 9, doorW: 6, h: 3.5, wallHex: 0xf2efe8,
      fill: (bb, r) => bb.boxA(r.axis, r.a, r.p + r.dir * 1.8, r.w - 3, 0.9, 0, 1.1, SHOP[r.i % SHOP.length], { c: true }) });
  }
  // entrance lobby: info desk + gate canopy light, skylight emissive strips
  b.box(0, z1 - 7, 6, 1.2, 0, 1.1, 0x2a4f7a, { c: true });
  b.sign(0, 3.4, z0 + 0.7, 12, 1.0, 0.1, 0xffe9b0, 1.4);
  b.lightGridRect(-6, 6, z0 + 6, z1 - 3, 10, 2.2, 2.2, 0xffffff, 2.2);
  for (let z = z0 + 8; z < z1 - 4; z += 10) { b.panel(-ix + 6, z, 4, 0.8); b.panel(ix - 6, z, 4, 0.8); }
  return b;
}
