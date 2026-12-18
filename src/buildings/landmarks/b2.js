import { t as tx } from '../../core/i18n.js';
const POSTMARK = tx('sg.post');
import { PAD, ASPH, PAINT, C, pad, fence, fenceRect, treeRow, treeRect, bays, flagPole, lamp, AC, noRec, hollowMass } from './helpers.js';

// ---------------- Schools ----------------
export function school(k, L) {
  const { w, d } = L;
  const kind = L.type;
  const floors = kind === 'schoolElementary' ? 3 : kind === 'schoolJunior' ? 3 : 4;
  const wall = kind === 'schoolHigh' ? 0xe6e8ee : kind === 'schoolJunior' ? 0xf0ece0 : 0xf6f3ea;
  const gate = kind === 'schoolHigh' ? 'navy' : kind === 'schoolJunior' ? 'green' : 'blue';
  pad(k, L, 0xc9c5b8);
  const HO = L.hollow;   // hollow (walk-in) school: the main mass, gym and stair tower are the shell + interior (src/hollow/city/public.js)
  let sx = -4, sw = w - 40, sz = d / 2 - 28, sd = 44, pz = -d / 2 + 70 < d / 2 - 12 ? -d / 2 + 66 : 22;
  if (HO) {
    const ry = HO.yb + HO.Htot, rz = HO.zc;   // roof level
    hollowMass(k, L);
    noRec(k, () => {
      if (kind === 'schoolElementary') { // clock tower on the roof (front face towards the yard)
        k.fbox('A', -HO.cfg.W / 2 + 10, ry, rz - 8, 6, 6, 2, 3.4, wall, 0x8a8e92);
        k.box(-HO.cfg.W / 2 + 10, ry + 6.8, rz - 4.9, 2.6, 2.6, 0.2, 0xffffff);
      }
      for (let i = 0; i < 4; i++) AC(k, -10 + i * 6, ry, rz - 12, 0.9);
    });
    const zs0 = HO.zf + 3, zs1 = d / 2 - 6;      // sports ground fills the yard between the building and the front trees
    sd = zs1 - zs0; sz = (zs0 + zs1) / 2; pz = HO.zf + 14;
  } else {
  // L-shaped main building along the back (north) and west side
  k.fbox('B', 0, PAD, -d / 2 + 14, w - 22, 12, floors, 3.8, wall, 0x8a8e92);
  k.fbox('B', -w / 2 + 16, PAD, -d / 2 + 34, 12, 36, floors, 3.8, wall, 0x8a8e92);
  k.box(w / 2 - 22, PAD, -d / 2 + 23, 6, floors * 3.8 + 1, 3.5, 0xdfe0e2);  // stair tower
  if (kind === 'schoolElementary') { // clock tower
    k.fbox('A', -w / 2 + 16, PAD + floors * 3.8, -d / 2 + 14, 6, 6, 2, 3.4, wall, 0x8a8e92);
    k.box(-w / 2 + 16, PAD + floors * 3.8 + 6.8, -d / 2 + 11, 2.6, 2.6, 0.2, 0xffffff);
  }
  // gym with arched roof
  const gx = w / 2 - 20, gz = -d / 2 + 38;
  k.box(gx, PAD, gz, 20, 8, 32, 0xd8dcd6, 0);
  k.barrel(gx, PAD + 8, gz, 20, 32, 3.5, 0x9ea7a2);
  k.box(gx, PAD + 3.5, gz + 16.05, 12, 0.6, 0.1, 0x3d7a5a);
  }
  // pool (25 x 13)
  const px = w / 2 - 17;
  k.flat(px, pz, 28, 16, PAD + 0.02, 0xbdbdb0);
  k.flat(px, pz, 25, 13, PAD + 0.06, 0x38a0d0);
  for (let i = 1; i < 6; i++) k.flat(px, pz - 6.5 + i * 13 / 6, 25, 0.08, PAD + 0.1, 0xffffff);
  fenceRect(k, px - 14, pz - 8, px + 14, pz + 8, 0, 0x4f7a60, 1.8);
  // sports ground
  k.flat(sx + 6, sz, sw - 6, sd, PAD + 0.03, 0xc5a578);
  k.ring(sx + 6, sz, sw / 2 - 8, sd / 2 - 5, 0.16, PAD + 0.07, 0xf5f2ea, 36);
  k.ring(sx + 6, sz, sw / 2 - 12, sd / 2 - 9, 0.16, PAD + 0.07, 0xf5f2ea, 36);
  k.flat(sx + 6, sz, sw / 2 - 12, sd / 2 - 9, PAD + 0.05, 0xb59a6a);
  k.box(sx + 6 - sw / 2 + 12, PAD, sz, 0.12, 2.4, 3.2, 0xffffff); k.box(sx + 6 + sw / 2 - 6, PAD, sz, 0.12, 2.4, 3.2, 0xffffff);
  if (HO) k.flat(0, (HO.zf + d / 2) / 2, 6, d / 2 - HO.zf, PAD + 0.12, 0xd8d3c7);   // paved approach: gate -> entrance
  // floodlight masts at the sports ground corners (night: emissive heads + light pools)
  for (const [fx, fz] of [[sx + 6 - sw / 2 + 4, sz - sd / 2 + 3], [sx + 6 + sw / 2 - 4, sz - sd / 2 + 3], [sx + 6 - sw / 2 + 4, sz + sd / 2 - 3], [sx + 6 + sw / 2 - 4, sz + sd / 2 - 3]]) {
    k.cyl(fx, PAD, fz, 0.18, 12, 0xc8c8c8, 6, 0.3);
    k.box(fx, PAD + 12, fz, 2.4, 0.9, 0.6, 0x555a60);
    k.box(fx, PAD + 11.6, fz + 0.32, 2.2, 0.5, 0.05, 0xfff6d0, 0, null, 'neon');
    k.pool(fx, fz, 16, 0xfff0d0);
  }
  // bike park / entrance
  k.flat(-w / 2 + 12, d / 2 - 12, 16, 8, PAD + 0.04, 0x6e7074);
  k.flat(0, d / 2 - 2.5, 12, 5, PAD + 0.04, 0xd8d3c7);
  // fence with front gate + trees
  fenceRect(k, -w / 2 + 2, -d / 2 + 2, w / 2 - 2, d / 2 - 2, 10, 0x5f7a6c, 1.8);
  k.box(-5.5, PAD, d / 2 - 2, 0.9, 2.2, 0.9, 0xc8c8c8); k.box(5.5, PAD, d / 2 - 2, 0.9, 2.2, 0.9, 0xc8c8c8);
  k.sign(L.jp, L.en.split('#')[0].trim().toUpperCase(), gate, 0, 3.5, d / 2 - 1.8, 11, 1.4, 0, true);
  treeRow(k, -w / 2 + 5, d / 2 - 5, w / 2 - 5, d / 2 - 5, 7, 0.8);
  treeRow(k, -w / 2 + 5, -d / 2 + 5, -w / 2 + 5, d / 2 - 8, 7, 0.8);
  treeRow(k, w / 2 - 5, -d / 2 + 52, w / 2 - 5, d / 2 - 8, 7, 0.8);
  k.cyl(-w / 2 + 6, PAD, d / 2 - 22, 0.1, 9, 0xdddddd, 6); // flag pole
  if (!HO) for (let i = 0; i < 4; i++) AC(k, -10 + i * 6, PAD + floors * 3.8 + 0.9, -d / 2 + 14, 0.9);
}

// ---------------- University ----------------
export function university(k, L) {
  const { w, d } = L;
  const HO = L.hollow;   // hollow (walk-in) university: main hall + wings = shell + interior (src/hollow/city/public.js)
  pad(k, L, 0xcdc9bd);
  const brick = 0xb9856a, cream = 0xe9dcc2;
  const zf = HO ? HO.zf : 0, lz = HO ? zf + 26 : 8;   // quad lawn centre
  // quad lawn
  k.flat(0, lz, 28, 30, PAD + 0.03, 0x78a85a);
  k.flat(0, lz, 3, 30, PAD + 0.07, 0xdcd3bd); k.flat(0, lz, 28, 3, PAD + 0.07, 0xdcd3bd);
  k.disc(0, lz, 5, 5, PAD + 0.3, 0xc9c5b8, 0.25, 20); k.disc(0, lz, 4, 4, PAD + 0.33, 0x6fa8d0, 0.05, 20);
  if (HO) {
    const ry = HO.yb + HO.Htot, tz = HO.zc;
    hollowMass(k, L);
    noRec(k, () => {   // clock tower on the roof, clock on its front face
      k.fbox('A', 0, ry, tz + 6, 10, 10, 4, 3.6, cream, 0x6a5a50);
      k.gable(0, ry + 14.4, tz + 6, 10, 10, 6, 0x4a5a58, true, 0.6);
      k.box(0, ry + 7, tz + 11.1, 3.2, 3.2, 0.2, 0xffffff);
    });
    k.sign(L.jp, 'UNIVERSITY', 'wood', 0, 6.2, zf + 0.3, 24, 3, 0, false);
  } else {
  // main hall + clock tower
  k.fbox('A', 0, PAD, -34, 60, 18, 4, 4.0, brick, 0x6a5a50);
  k.fbox('A', 0, PAD + 16, -34, 10, 10, 4, 3.6, cream, 0x6a5a50);
  k.gable(0, PAD + 30.4, -34, 10, 10, 6, 0x4a5a58, true, 0.6);
  k.box(0, PAD + 20, -28.9, 3.2, 3.2, 0.2, 0xffffff);
  k.sign(L.jp, 'UNIVERSITY', 'wood', 0, 12, -24.9, 24, 3, 0, false);
  // wings
  k.fbox('A', -39, PAD, -4, 16, 50, 5, 3.9, brick, 0x6a5a50);
  k.fbox('A', 39, PAD, -4, 16, 50, 5, 3.9, brick, 0x6a5a50);
  }
  // library (rotunda), lecture halls, science block
  k.cyl(-24, PAD, 30, 11, 14, cream, 20); k.geo(K_SPH(), -24, PAD + 14, 30, 11, 6, 11, 0, 0x8aa89c);
  k.fbox('C', 26, PAD, 34, 30, 18, 4, 4.0, 0xdfe8ee, 0x80858a);
  if (!HO) k.fbox('B', -2, PAD, 38, 16, 12, 2, 4.0, cream, 0x80858a);   // (would stand on the walk-in approach)
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 7, 0.9);
  if (!HO) for (let i = -2; i <= 2; i++) { k.tree(i * 11, 8 - 19, 0.9); k.tree(i * 11, 8 + 19, 0.9); }
  bays(k, -46, -d / 2 + 3.2, 2, 1, 2.5, 5, 0.5, 0, { asph: false });
  // entrance gate
  k.box(-5, PAD, d / 2 - 2, 1.2, 4.5, 1.2, 0x9a8b78); k.box(5, PAD, d / 2 - 2, 1.2, 4.5, 1.2, 0x9a8b78);
  k.box(0, PAD + 4.5, d / 2 - 2, 11.4, 0.8, 0.9, 0x9a8b78);
  k.sign(L.jp, 'MICROTOWN UNIV.', 'wood', 0, PAD + 5.6, d / 2 - 1.6, 12, 1.5, 0, true);
  if (HO) k.flat(0, (zf + d / 2) / 2, 5, d / 2 - zf, PAD + 0.12, 0xd8d3c7);   // paved approach
}
import { T } from './kit.js';
function K_SPH() { return T.sphere(); }

// ---------------- Library ----------------
export function library(k, L) {
  const { w, d } = L;
  const HO = L.hollow;   // hollow (walk-in) library: main mass = shell + interior (src/hollow/city/public.js)
  pad(k, L, 0xd0ccc0);
  k.flat(0, 28, w - 8, 36, PAD + 0.03, 0xe0dccf);
  if (HO) {
    const ry = HO.yb + HO.Htot, zf = HO.zf;
    hollowMass(k, L);
    k.box(0, ry, HO.zc, HO.cfg.W + 1.5, 0.5, HO.cfg.D + 1.5, 0xb0825a);          // timber-look roof plate (eaves)
    k.sign(L.jp, 'CITY LIBRARY', 'wood', 0, ry - 1.6, zf + 0.25, 22, 2.75, 0, false);
    k.flat(0, (zf + d / 2) / 2, 7, d / 2 - zf, PAD + 0.12, 0xd8d3c7);             // paved approach
  } else {
  k.fbox('C', 0, PAD, -10, 56, 40, 3, 4.6, 0xdce6ec, 0x8c9096);
  k.fbox('B', 0, PAD + 13.8, -10, 30, 40, 1, 4.0, 0xc9a77a, 0x8c9096, {});
  k.box(0, PAD + 17.9, -10, 62, 0.8, 46, 0xb0825a); // timber-look roof plate
  k.fbox('A', 36, PAD, -12, 18, 36, 2, 4.2, 0xe8e0d0, 0x8c9096);
  k.box(0, PAD + 5, 14.5, 36, 0.6, 9, 0xb0825a);
  for (let i = -2; i <= 2; i++) k.box(i * 8, PAD, 18.2, 0.6, 5.1, 0.6, 0xe8e0d0);
  k.sign(L.jp, 'CITY LIBRARY', 'wood', 0, 8.8, 10.4, 22, 2.75, 0, false);
  }
  k.disc(-20, 30, 7, 7, PAD + 0.4, 0xa0a8a0, 0.35, 20); k.disc(-20, 30, 6.2, 6.2, PAD + 0.45, 0x78a85a, 0.05, 20);
  k.tree(-20, 30, 1.2);
  for (let i = 0; i < 4; i++) k.box(20 + (i % 2) * 3, PAD, 30 + Math.floor(i / 2) * 3, 2.4, 0.5, 0.7, 0x9a6a3a);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 8, 0.9);
  bays(k, 30, -d / 2 + 4, 6, 1, 2.5, 5, 0.6, 0, { asph: true });
}

// ---------------- Museum ----------------
export function museum(k, L) {
  const { w, d } = L;
  const HO = L.hollow;   // hollow (walk-in) museum: the stacked volumes are the shell + interior (src/hollow/city/public.js)
  pad(k, L, 0xd6d2c6);
  k.flat(0, 30, w - 10, 34, PAD + 0.03, 0xe6e2d6);
  k.flat(0, 28, 22, 12, PAD + 0.07, 0x7fb4d8);
  if (HO) {
    const ry = HO.yb + HO.Htot, zf = HO.zf;
    hollowMass(k, L);
    noRec(k, () => {   // stacked-volume accents on the roof + name sign
      k.box(-10, ry, HO.zc - 6, 30, 3.4, 20, 0xe9e7e1);
      k.box(-10, ry + 3.4, HO.zc - 6, 32, 0.6, 22, 0x8a8e92);
    });
    k.sign(L.jp, 'ART MUSEUM', 'dark', 0, 7.2, zf + 0.3, 24, 3, 0, false);
    k.flat(0, (zf + 28) / 2, 6, 28 - zf, PAD + 0.12, 0xd8d3c7);
  } else {
  // stacked offset volumes
  k.fbox('C', -6, PAD, -20, 40, 26, 2, 5.0, 0xcfd6dc, 0x6a6e72);
  k.box(14, PAD + 3, -18, 44, 8, 22, 0x6e7378, 0, 0x7b8086);
  k.box(-12, PAD + 10, -22, 52, 6, 20, 0xe9e7e1);
  k.box(-12, PAD + 16, -22, 54, 0.8, 22, 0x8a8e92);
  k.fbox('C', 0, PAD, 2, 24, 14, 1, 7, 0xe2eef5, 0x80858a);
  k.box(0, PAD + 7, 2, 28, 0.6, 18, 0xe9e7e1);
  k.box(0, PAD, 11.2, 0.8, 7, 0.8, 0xdddddd); k.box(-12, PAD, 11.2, 0.8, 7, 0.8, 0xdddddd); k.box(12, PAD, 11.2, 0.8, 7, 0.8, 0xdddddd);
  k.sign(L.jp, 'ART MUSEUM', 'dark', -12, 13.5, -11.9, 24, 3, 0, false);
  }
  // sculpture
  k.cyl(24, PAD, 32, 2.2, 0.5, 0xb8b8b8, 8); k.geo(T_ICO(), 24, PAD + 3, 32, 2.2, 2.8, 2.2, 0.5, 0xd24a2a);
  k.geo(T_ICO(), -26, PAD + 2, 36, 1.6, 2.0, 1.6, 0.2, 0x2a6ac4);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 8, 0.9);
}
import { T as TT } from './kit.js';
function T_ICO() { return TT.ico(); }

// ---------------- Post office ----------------
export function postOffice(k, L) {
  const { w, d } = L;
  const fl = Math.max(2, Math.min(4, L.floors || 2));
  pad(k, L, 0xc2beb3);
  const bw = Math.min(w - 4, 46), bd = Math.min(d - 12, 24);
  k.fbox('B', 0, PAD, -d / 2 + bd / 2 + 2, bw, bd, fl, 3.8, 0xefe7d2, 0x8e9094);
  k.box(0, PAD + fl * 3.8 - 1.2, -d / 2 + bd + 2.2, bw + 0.2, 1.2, 0.2, 0xd9101c);
  k.sign(POSTMARK, L.en.toUpperCase().slice(0, 22), 'post', 0, PAD + fl * 3.8 + 2.4, -d / 2 + bd + 2, Math.min(bw, 16), Math.min(bw, 16) / 8, 0, true);
  k.sign(POSTMARK + ' ' + L.jp, 'POST OFFICE', 'post', 0, 3.4, -d / 2 + bd + 2.15, Math.min(bw, 14), Math.min(bw, 14) / 8, 0, false);
  k.flat(0, d / 2 - 5, w - 4, 10, ASPH, C.asph);
  k.box(-w / 2 + 4, PAD, d / 2 - 11, 0.9, 1.4, 0.9, 0xd9101c);
  k.car(w / 2 - 6, d / 2 - 5, Math.PI / 2, 0xf2f2f2); k.car(w / 2 - 12, d / 2 - 5, Math.PI / 2, 0xd9101c);
  k.tree(-w / 2 + 3, -d / 2 + 3, 0.7);
}

// ---------------- Bank ----------------
export function bank(k, L) {
  const { w, d } = L;
  const fl = Math.max(3, L.floors || 4);
  pad(k, L, 0xc6c2b8);
  const bw = Math.min(w - 4, 40), bd = Math.min(d - 8, 36);
  const z0 = -d / 2 + bd / 2 + 2;
  k.box(0, PAD, z0, bw, 5, bd, 0x8c8478, 0, 0x6c675d);             // stone base
  k.fbox('C', 0, PAD + 5, z0, bw - 2, bd - 2, Math.max(1, fl - 1), 3.9, 0xd9e4eb, 0x7a7f84);
  k.box(0, PAD, z0 + bd / 2 + 0.5, bw - 6, 3.6, 0.3, 0x2c3a46);   // ground glass
  for (let i = -2; i <= 2; i++) k.cyl(i * (bw - 8) / 4, PAD, z0 + bd / 2 + 1.2, 0.35, 5, 0xd8d3c6, 8);
  k.box(0, PAD + 4.9, z0 + bd / 2 + 1.2, bw - 4, 0.5, 2.2, 0xd8d3c6);
  k.sign(L.jp, L.en.toUpperCase().slice(0, 20), 'dark', 0, PAD + 6.6, z0 + bd / 2 + 1.0, Math.min(bw - 6, 16), Math.min(bw - 6, 16) / 8, 0, false);
  k.sign(L.jp, '', 'dark', 0, PAD + 5 + (fl - 1) * 3.9 + 2.6, z0 + bd / 2 - 1, 11, 1.4, 0, true);
  k.flat(0, d / 2 - 3, w - 2, 5, PAD + 0.03, 0xdad6ca);
  k.car(-w / 4, d / 2 - 2.5, Math.PI / 2, 0x222428); k.tree(w / 2 - 3, d / 2 - 3, 0.6); k.tree(-w / 2 + 3, d / 2 - 3, 0.6);
}
