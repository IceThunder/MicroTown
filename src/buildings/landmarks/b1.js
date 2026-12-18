import { bi } from '../../core/i18n.js';
import { PAD, ASPH, PAINT, C, pad, fence, fenceRect, treeRow, treeRect, bays, flagPole, lamp, AC, noRec, hollowMass } from './helpers.js';

// ---------------- Train station ----------------
// 'hub' (中央站) and 'coach' (客运站) are hollow public buildings (src/hollow/city/public.js); the old solid station (?nopub) stays as the fallback.
export function trainStation(k, L) {
  if (L.hollow && L.hollow.role === 'coach') return coachStation(k, L);
  if (L.hollow) return hubStation(k, L);
  return trainStationSolid(k, L);
}

// ---- hub: the hall (shell + interior), flanking towers, bus rotary and plaza in front, no skywalk (the link to S36 goes underground)
function hubStation(k, L) {
  const { w, d } = L, HO = L.hollow;
  pad(k, L, 0xcfcbc0);
  k.flat(0, -d / 2 + 7, w - 4, 12, ASPH, C.asph); // rear service road / taxi
  hollowMass(k, L);
  const ry = HO.yb + HO.Htot;
  noRec(k, () => {   // clock tower on the roof
    k.fbox('A', 0, ry, HO.zc - 4, 6, 6, 3, 3.6, 0xe9e6dc, 0x8a8c8e);
    k.cyl(0, ry + 10.8, HO.zc - 4, 0.1, 6, 0x444444, 5);
    k.box(0, ry + 8, HO.zc - 0.9, 3.2, 3.2, 0.2, 0xffffff);
  });
  k.box(0, PAD + 7.95, HO.zf + 3.1, 2 * (HO.cfg.gate / 2 + 2.2), 0.2, 0.2, 0xffa040, 0, null, 'neon');   // lit canopy edge
  for (let i = -2; i <= 2; i++) k.pool(i * 8, HO.zf + 4, 7, 0xffc878);
  // freestanding LED totem on the plaza
  k.box(-46, PAD, 18, 0.6, 3.2, 0.6, 0x3a3e44); k.box(-34, PAD, 18, 0.6, 3.2, 0.6, 0x3a3e44);
  k.box(-40, PAD + 3.2, 18, 14.6, 6.6, 0.5, 0x202428);
  k.screen(-40, PAD + 6.5, 18.3, 13.6, 5.8, 0, 0.15, 0.85);
  k.fbox('A', -w / 2 + 9, PAD, HO.zc - 6, 14, 18, 12, 3.6, 0xd6c8b0, 0x8a8c8e);
  k.fbox('C', w / 2 - 9, PAD, HO.zc - 6, 14, 18, 8, 3.8, 0xdfe6ea, 0x8a8c8e);
  k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, 8.6, HO.zf + 0.3, 34, 4.25, 0, false);
  k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, ry + 2.4, HO.zf - 0.2, 30, 3.75, 0, true);
  // bus rotary in front
  const rz = 40;
  k.disc(0, rz, 28, 8.5, ASPH, C.asph, 0.03, 36);
  k.disc(0, rz, 15, 3.8, 0.27, 0x8bbd5a, 0.06, 30);
  for (const [tx, tz] of [[-8, rz], [0, rz], [8, rz]]) k.tree(tx, tz, 0.9);
  k.ring(0, rz, 27.2, 8.0, 0.2, PAINT, 0xf2f2f2, 40);
  for (let i = 0; i < 3; i++) k.car(-18 + i * 18, rz + 6.5, Math.PI / 2 * (i % 2 ? 1 : -1) + Math.PI / 2, 0xffffff, 'bus');
  k.car(20, rz - 6, 0, 0xe8c84a); k.car(25, rz - 6, 0, 0xe8c84a); k.car(-24, rz - 6, 0, 0x222428);
  for (const sx of [-34, 34]) { // bus shelters
    k.box(sx, 2.6, 46, 9, 0.2, 2.4, 0x6e8294); k.box(sx - 4, PAD, 46, 0.15, 2.6, 0.15, 0x555a60); k.box(sx + 4, PAD, 46, 0.15, 2.6, 0.15, 0x555a60);
  }
  k.sign(bi('公交站', 'BUS', 'のりば')[0], 'BUS', 'blue', -34, 3.4, 47.3, 6, 0.75, 0);
  k.sign(bi('公交站', 'BUS', 'のりば')[0], 'BUS', 'blue', 34, 3.4, 47.3, 6, 0.75, 0);
  for (let i = -4; i <= 4; i++) if (Math.abs(i) > 1) k.tree(i * 11, 33, 0.8);
  treeRow(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, -d / 2 + 3, 9, 0.9);
  for (let i = 0; i < 3; i++) bays(k, -40 + i * 9, -43, 3, 1, 2.5, 5, 0.6, 0, { asph: false });
  for (let i = -6; i < 6; i++) lamp(k, i * 8 + 4, 33, 7);
}

// ---- coach (客运站): hall near the street, 8 sawtooth bays with a canopy behind it, parked 12 m coaches
function coachStation(k, L) {
  const { w, d } = L, HO = L.hollow, ry = HO.yb + HO.Htot;
  pad(k, L, 0xcfcbc0);
  hollowMass(k, L);
  k.sign(L.jp, L.en.toUpperCase(), 'blue', 0, ry - 1.0, HO.zf + 0.3, 24, 3, 0, false);
  k.sign(L.jp, '', 'blue', 0, ry + 1.8, HO.zf - 0.3, 22, 2.75, 0, true);
  k.box(0, PAD + 7.95 - 3.2, HO.zf + 0.1, 2 * (HO.cfg.gate / 2 + 2.2), 0.2, 0.2, 0xffa040, 0, null, 'neon');
  for (let i = -2; i <= 2; i++) k.pool(i * 6, HO.zf + 4, 6, 0xffc878);
  // forecourt: paved drop-off lane, taxi bay, trees, lamps
  k.flat(0, (HO.zf + d / 2) / 2 + 1, w - 10, d / 2 - HO.zf - 2, PAD + 0.04, 0xdedad0);
  k.flat(0, d / 2 - 5, w - 6, 6, ASPH, C.asph);
  for (let i = -3; i <= 3; i++) if (Math.abs(i) > 0) k.tree(i * 12, HO.zf + 6, 0.8);
  for (let i = -4; i <= 4; i++) lamp(k, i * 10, d / 2 - 9, 6);
  // apron behind the hall: asphalt, paved boarding lane, 8 sawtooth bays under a canopy
  const zb = HO.zbk, lane = 7.5, bayD = 13, aw = w - 6;
  k.flat(0, (zb - 0.3 + (-d / 2 + 3)) / 2, aw, zb - 0.3 + d / 2 - 3, ASPH, C.asph);
  k.flat(0, zb - lane / 2 - 0.3, 5.4 * 8 + 2, lane, ASPH + 0.03, 0xcfcbc0);                       // boarding lane (paved)
  const hb = zb - lane - 0.3, shear = 4.6;
  for (let i = 0; i <= 8; i++) {                                                                  // bay lines
    const x = (i - 4) * 5.4;
    k.line(x, hb, x + shear, hb - bayD, 0.15, ASPH + 0.05, 0xf2f2f2);
  }
  k.line(-21.6, hb, 21.6, hb, 0.2, ASPH + 0.05, 0xf2f2f2);
  const cy = 4.6, cz0 = zb - 0.3, cz1 = hb - 3.5;                                                 // canopy over the lane and the bay heads
  k.box(0, PAD + cy, (cz0 + cz1) / 2, 5.4 * 8 + 3, 0.35, cz0 - cz1, 0xdfe3e6, 0, 0x9aa3a8);
  k.box(0, PAD + cy + 0.35, (cz0 + cz1) / 2, 5.4 * 8 + 3, 0.12, cz0 - cz1 + 0.2, 0x4a4f57);
  for (let i = 0; i <= 8; i++) {
    const x = (i - 4) * 5.4;
    k.box(x, PAD, cz1 + 0.8, 0.9, cy, 0.9, 0xc9c6bf);                                              // canopy column
    if (k.rec) k._rec(x, cz1 + 0.8, 1.0, 1.0, cy);                                                 // ... collidable
  }
  for (let i = 0; i < 8; i++) k.sign(String(i + 1), '', 'blue', (i - 3.5) * 5.4 + 0.0, PAD + cy - 0.6, cz0 - 0.2 - (i % 2) * 0, 1.2, 0.8, 0, true);
  // parked coaches (static instances, 12 m long: the bus mesh is 10.5 m)
  const ang = Math.atan2(shear, -bayD);
  for (let i = 0; i < 8; i++) {
    if (i % 3 === 1) continue;
    const x = (i - 3.5) * 5.4 + shear / 2 - 0.6, z = hb - bayD / 2 - 0.5;
    k._inst(k.inst.bus, x, 0.18, z, ang, 1, 1, 1.15, [0xffffff, 0x2f7a4a, 0x2f4f8f, 0xe8c84a, 0xa02828][i % 5]);
  }
  k.tree(-w / 2 + 3, -d / 2 + 3, 0.8); k.tree(w / 2 - 3, -d / 2 + 3, 0.8);
  treeRow(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, -d / 2 + 3, 9, 0.9);
}

function trainStationSolid(k, L) {
  const { w, d } = L;
  pad(k, L, 0xcfcbc0);
  k.flat(0, -d / 2 + 7, w - 4, 12, ASPH, C.asph); // rear service road / taxi
  const HO = L.hollow;   // hollow (walk-in) station hall: concourse + platform mezzanine = shell + interior (src/hollow/city/public.js)
  if (HO) {
    hollowMass(k, L);
    noRec(k, () => {   // clock tower on the roof
      const ry = HO.yb + HO.Htot;
      k.fbox('A', 0, ry, HO.zc - 4, 6, 6, 3, 3.6, 0xe9e6dc, 0x8a8c8e);
      k.cyl(0, ry + 10.8, HO.zc - 4, 0.1, 6, 0x444444, 5);
      k.box(0, ry + 8, HO.zc - 0.9, 3.2, 3.2, 0.2, 0xffffff);
    });
    k.box(0, PAD + 7.95, HO.zf + 3.1, 2 * (HO.cfg.gate / 2 + 2.2), 0.2, 0.2, 0xffa040, 0, null, 'neon');   // lit canopy edge
    for (let i = -2; i <= 2; i++) k.pool(i * 8, HO.zf + 4, 7, 0xffc878);
  } else {
  // concourse building (3 floors)
  const bw = w - 16;
  k.fbox('C', 0, PAD, -14, bw, 34, 3, 5.4, 0xe4e9ec, 0xa0a4a8);
  k.box(0, PAD + 16.2, -14, bw + 3, 0.6, 38, 0xf1f1ee); // wide roof slab
  // front hall with big glass and canopy
  k.fbox('C', 0, PAD, 8, 58, 14, 1, 8, 0xd8e2e8, 0xe8e8e5, { par: false });
  k.box(0, PAD + 8.2, 10, 64, 0.5, 18, 0xf1f1ee);
  k.box(0, PAD + 7.95, 18.9, 62, 0.2, 0.2, 0xffa040, 0, null, 'neon'); // lit canopy edge
  for (let i = -3; i <= 3; i++) k.pool(i * 9.5, 19, 7, 0xffc878);
  for (let i = -3; i <= 3; i++) k.box(i * 9.5, PAD, 18.4, 0.7, 8.2, 0.7, 0xdedede);
  }
  // second-floor pedestrian deck
  k.box(0, 5.0, 24, w - 12, 0.6, 10, 0xd9d6cf);
  k.box(0, 5.6, 29, w - 12, 1.0, 0.12, 0x9aa3a8); // rail
  for (let i = -4; i <= 4; i++) k.box(i * 11, PAD, 27.5, 0.8, 4.9, 0.8, 0xc9c6bf);
  // stairs from deck to plaza
  for (let s = 0; s < 8; s++) k.box(-34, PAD, 29 + s * 1.2, 8, 5.0 * (1 - s / 8), 1.2, 0xbdbab2);
  for (let s = 0; s < 8; s++) k.box(34, PAD, 29 + s * 1.2, 8, 5.0 * (1 - s / 8), 1.2, 0xbdbab2);
  // covered skywalk toward railway platform
  noRec(k, () => k.fbox('B', 0, 5.6, 38.5, 7, 21, 1, 3.4, 0xd8dde0, 0xb0b4b8, { par: false }));   // elevated (y 5.6..9): must not become a ground-to-roof wall (blocked the walk to the door)
  k.box(-2.8, PAD, 49, 0.8, 5.5, 0.8, 0xc9c6bf); k.box(2.8, PAD, 49, 0.8, 5.5, 0.8, 0xc9c6bf);
  // freestanding LED totem on the plaza
  k.box(-46, PAD, 18, 0.6, 3.2, 0.6, 0x3a3e44); k.box(-34, PAD, 18, 0.6, 3.2, 0.6, 0x3a3e44);
  k.box(-40, PAD + 3.2, 18, 14.6, 6.6, 0.5, 0x202428);
  k.screen(-40, PAD + 6.5, 18.3, 13.6, 5.8, 0, 0.15, 0.85);
  // rear tower (hotel / commercial)
  if (HO) {   // flanking towers beside the hall (the old rear positions are inside the new footprint)
    k.fbox('A', -w / 2 + 9, PAD, HO.zc - 6, 14, 18, 12, 3.6, 0xd6c8b0, 0x8a8c8e);
    k.fbox('C', w / 2 - 9, PAD, HO.zc - 6, 14, 18, 8, 3.8, 0xdfe6ea, 0x8a8c8e);
    k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, 8.6, HO.zf + 0.3, 34, 4.25, 0, false);
    k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, HO.yb + HO.Htot + 2.4, HO.zf - 0.2, 30, 3.75, 0, true);
  } else {
  k.fbox('A', -w / 2 + 17, PAD, -34, 22, 20, 12, 3.6, 0xd6c8b0, 0x8a8c8e);
  k.fbox('C', w / 2 - 15, PAD, -35, 18, 18, 8, 3.8, 0xdfe6ea, 0x8a8c8e);
  // clock tower
  k.fbox('A', 0, PAD + 16.8, -14, 6, 6, 3, 3.6, 0xe9e6dc, 0x8a8c8e);
  k.cyl(0, PAD + 27.6, -14, 0.1, 6, 0x444444, 5);
  k.box(0, PAD + 25, -11, 3.2, 3.2, 0.2, 0xffffff);
  // signage
  k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, 12.5, 2.6, 34, 4.25, 0, false);
  k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, 16.5 + 3.0, -14 + 19.5, 40, 5, 0, true);
  }
  // bus rotary
  const rz = 40;
  k.disc(0, rz, 28, 8.5, ASPH, C.asph, 0.03, 36);
  k.disc(0, rz, 15, 3.8, 0.27, 0x8bbd5a, 0.06, 30);
  for (const [tx, tz] of [[-8, rz], [0, rz], [8, rz]]) k.tree(tx, tz, 0.9);
  k.ring(0, rz, 27.2, 8.0, 0.2, PAINT, 0xf2f2f2, 40);
  for (let i = 0; i < 3; i++) k.car(-18 + i * 18, rz + 6.5, Math.PI / 2 * (i % 2 ? 1 : -1) + Math.PI / 2, 0xffffff, 'bus');
  k.car(20, rz - 6, 0, 0xe8c84a); k.car(25, rz - 6, 0, 0xe8c84a); k.car(-24, rz - 6, 0, 0x222428);
  for (const sx of [-34, 34]) { // bus shelters
    k.box(sx, 2.6, 46, 9, 0.2, 2.4, 0x6e8294); k.box(sx - 4, PAD, 46, 0.15, 2.6, 0.15, 0x555a60); k.box(sx + 4, PAD, 46, 0.15, 2.6, 0.15, 0x555a60);
  }
  k.sign(bi('公交站', 'BUS', 'のりば')[0], 'BUS', 'blue', -34, 3.4, 47.3, 6, 0.75, 0);
  k.sign(bi('公交站', 'BUS', 'のりば')[0], 'BUS', 'blue', 34, 3.4, 47.3, 6, 0.75, 0);
  // planters & trees
  for (let i = -4; i <= 4; i++) if (Math.abs(i) > 1) k.tree(i * 11, 33, 0.8);
  treeRow(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, -d / 2 + 3, 9, 0.9);
  for (let i = 0; i < 3; i++) bays(k, -40 + i * 9, -43, 3, 1, 2.5, 5, 0.6, 0, { asph: false });
  for (let i = -6; i < 6; i++) lamp(k, i * 8 + 4, 33, 7);
}

// ---------------- City hall ----------------
export function cityHall(k, L) {
  const { w, d } = L;
  pad(k, L, 0xd2cec3);
  // plaza (front)
  k.flat(0, 24, w - 6, 44, PAD + 0.03, 0xe2ded2);
  for (let i = -4; i <= 4; i++) k.flat(i * 10, 24, 0.15, 44, PAINT, 0xc8c3b6);
  k.disc(0, 28, 8.5, 8.5, PAD + 0.45, 0xb6b9bd, 0.45, 28); k.disc(0, 28, 7.2, 7.2, PAD + 0.55, 0x6fa8d0, 0.05, 28);
  k.cyl(0, PAD + 0.5, 28, 0.6, 3.5, 0xd8dadc, 8, 0.5);
  for (let i = 0; i < 5; i++) flagPole(k, -22 + i * 11, 40, 14);
  // podium + tower
  k.fbox('H', 0, PAD, -12, 76, 26, 3, 4.2, 0xe9e6dd, 0x8a8c8e);
  k.fbox('C', -14, PAD + 12.6, -16, 30, 20, 17, 3.9, 0xdfe7ec, 0x7b8086);
  k.fbox('C', 22, PAD + 12.6, -14, 18, 18, 6, 3.9, 0xdfe7ec, 0x7b8086);
  // council dome
  k.cyl(32, PAD, 10, 11, 9, 0xe6e3da, 20);
  k.geo(T_SPH(), 32, PAD + 9, 10, 11, 7, 11, 0, 0x93b0a4);
  // roof crown + antenna
  const th = PAD + 12.6 + 17 * 3.9;
  k.box(-14, th, -16, 20, 3, 12, 0xc0c4c8); k.cyl(-14, th + 3, -16, 0.2, 14, 0xd0d0d0, 6);
  k.box(-14, th + 0.4, -6, 0.6, 1, 0.6, 0xff3030);
  k.sign(L.jp, L.en.toUpperCase(), 'dark', 0, 11.5, 1.35, 34, 4.25, 0, false);
  k.sign(L.jp, L.en.toUpperCase(), 'dark', -14, th - 4, -5.9, 24, 3, 0, false);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, 3, 8, 0.9);
  for (let i = -3; i <= 3; i++) { k.tree(i * 14, 46, 0.7); }
}
const _sph = { g: null };
import { T } from './kit.js';
function T_SPH() { return T.sphere(); }

// ---------------- Government complex ----------------
export function government(k, L) {
  const { w, d } = L;
  pad(k, L, 0xcfcbc0);
  k.flat(0, 34, w - 8, 26, PAD + 0.03, 0xe0dccf);
  k.fbox('H', -26, PAD, -18, 30, 40, 9, 3.9, 0xe4dccb, 0x8a8c8e);
  k.fbox('H', 26, PAD, -18, 30, 40, 9, 3.9, 0xe4dccb, 0x8a8c8e);
  k.fbox('C', 0, PAD, -30, 28, 20, 12, 3.9, 0xdce5ea, 0x80858a);
  k.fbox('H', 0, PAD, -4, 22, 14, 4, 3.9, 0xe4dccb, 0x8a8c8e);
  k.box(0, PAD, 6, 20, 5, 3, 0xcfc8b8);
  for (let i = -4; i <= 4; i++) k.cyl(i * 2.3, PAD, 8.5, 0.35, 5, 0xe9e5da, 8);
  k.box(0, PAD + 5, 7.5, 21, 0.6, 5, 0xcfc8b8);
  for (let i = 0; i < 3; i++) flagPole(k, -12 + i * 12, 30, 12);
  k.sign(L.jp, L.en.toUpperCase(), 'navy', 0, 17.5, 7.6, 24, 3, 0, false);
  k.cyl(-26, PAD + 35.1 + 0.0, -18, 0.2, 10, 0xcccccc, 6);
  for (let i = 0; i < 4; i++) AC(k, -34 + i * 5, PAD + 35.1, -8 + (i % 2) * 5);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 8, 0.9);
  for (let i = 0; i < 2; i++) bays(k, 24 + i * 16, 38, 6, 1, 2.5, 5, 0.6, 0, { asph: i === 0 });
}

// ---------------- Police HQ ----------------
export function policeHQ(k, L) {
  const { w, d } = L;
  pad(k, L, 0xc9c6bd);
  k.fbox('B', -8, PAD, -14, 56, 28, 8, 3.8, 0xdbe2e8, 0x7d8388);
  k.fbox('C', -8, PAD, 6, 30, 12, 3, 4.5, 0x2a4a8a, 0x2f3338);
  k.box(-8, PAD + 8.6, 6, 32, 0.5, 14, 0xe8e8e8);
  k.fbox('B', 30, PAD, 22, 24, 14, 2, 3.8, 0xdbe2e8, 0x7d8388); // garage wing
  // comm tower
  k.cyl(-30, PAD + 30.4, -22, 0.35, 28, 0xd22030, 6, 0.4);
  k.box(-30, PAD + 31.8, -22, 3, 0.2, 0.6, 0xd22030); k.box(-30, PAD + 44, -22, 3, 0.2, 0.6, 0xd22030);
  k.ball(-8, PAD + 6.6, 20, 0.7, 0xff2a2a); k.cyl(-8, PAD, 20, 0.12, 5.8, 0x444444, 5);
  k.sign(L.jp, 'POLICE', 'navy', -8, 6.6, 12.1, 24, 3, 0, false);
  k.sign(bi('公安', 'POLICE', '警察')[0], 'POLICE', 'navy', -8, 36.5, 0.2, 18, 2.2, 0, false);
  // patrol car lot
  k.flat(24, 42 - 12, 44, 22, ASPH, C.asph);
  for (let c = 0; c < 8; c++) { k.car(8 + c * 4.6, 40, 0, 0xffffff, 'patrol'); if (c < 6) k.car(8 + c * 4.6, 28, Math.PI, 0xffffff, 'patrol'); }
  bays(k, -38, 34, 7, 1, 2.5, 5, 0.7, 0);
  for (let i = 0; i < 3; i++) flagPole(k, -40 + i * 10, 20, 10);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 8, 0.9);
}

// ---------------- Koban ----------------
export function policeBox(k, L) {
  const { w, d } = L;
  pad(k, L, 0xbdb9ae);
  k.fbox('A', 0, PAD, 0, 8, 6.5, 2, 3.2, 0xf1ece0, 0x6b5a4a, { par: false });
  k.gable(0, PAD + 6.4, 0, 8, 6.5, 1.8, 0x4a4540, true, 0.5);
  k.box(0, PAD, 3.6, 7, 3, 0.5, 0x214a8a);
  k.cyl(-3.6, PAD, 4.2, 0.1, 4.2, 0x444444, 5); k.ball(-3.6, PAD + 4.5, 4.2, 0.55, 0xff2a1a);
  k.sign(bi('警务亭', 'POLICE', '交番')[0], 'POLICE', 'navy', 0, 5.5, 3.3, 5.6, 0.7, 0, false);
  k.flat(0, 8.5, 12, 3.5, ASPH, 0x6a6c70); k.car(5, 9, Math.PI / 2, 0xffffff, 'patrol');
  k.tree(-w / 2 + 3, -d / 2 + 3, 0.7); k.tree(w / 2 - 3, -d / 2 + 3, 0.7);
}

// ---------------- Fire station ----------------
export function fireStation(k, L) {
  const { w, d } = L;
  pad(k, L, 0xc7c4bb);
  k.flat(0, 28, w - 4, 38, ASPH, 0x55575c);
  k.flat(0, 12, w - 10, 0.25, PAINT, 0xf2f2f2);
  k.fbox('A', 0, PAD, -6, 66, 26, 2, 4.4, 0xf5f2ec, 0x8a8c8e);
  k.box(0, PAD + 8.8, 7.1, 66.4, 1.3, 0.3, 0xc4161c);
  k.box(0, PAD + 7.9, -6, 67, 0.9, 27, 0xc4161c);
  for (let i = 0; i < 4; i++) {
    k.box(-22.5 + i * 15, PAD, 7.1, 9.5, 5.2, 0.35, 0xd8d8d8); // bay shutter
    k.box(-22.5 + i * 15, PAD + 0.6, 7.3, 8.8, 0.15, 0.1, 0xb0b0b0); k.box(-22.5 + i * 15, PAD + 2.4, 7.3, 8.8, 0.15, 0.1, 0xb0b0b0);
    k.car(-22.5 + i * 15, 16 + (i % 2) * 3, 0, 0xffffff, i === 3 ? 'car' : 'truck');
  }
  // drill / hose tower with stripes
  for (let i = 0; i < 5; i++) k.box(-w / 2 + 12, PAD + i * 4.5, -26, 7, 4.5, 7, i % 2 ? 0xf5f2ec : 0xc4161c);
  k.box(-w / 2 + 12, PAD + 22.5, -26, 8, 0.5, 8, 0x8a8c8e);
  k.sign(L.jp, 'FIRE STATION', 'red', 0, 10.4, 7.3, 28, 3.5, 0, false);
  k.box(32, PAD, -8, 2.6, 9, 2.6, 0xc4161c); // siren pole
  k.box(32, PAD + 9, -8, 3, 0.8, 3, 0xe8e8e8);
  k.flat(30, -34, 30, 14, PAD + 0.03, 0xb8b5aa);
  treeRow(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, -d / 2 + 3, 8, 0.9);
  bays(k, 22, -38, 6, 1, 2.5, 5, 0.5, 0, { asph: true });
}

// ---------------- Hospital ----------------
export function hospital(k, L) {
  const { w, d } = L;
  const HO = L.hollow;   // hollow (walk-in) hospital: main mass = shell + interior (src/hollow/city/public.js)
  pad(k, L, 0xcfccc2);
  if (HO) {
    const ry = HO.yb + HO.Htot, zf = HO.zf, zc = HO.zc;
    hollowMass(k, L);
    noRec(k, () => {
      k.sign(L.jp, L.en.toUpperCase(), 'blue', 0, 6.3, zf + 0.3, 24, 3, 0, false);
      // red cross on the front facade above the entrance
      k.box(0, ry - 8.2, zf + 0.1, 7, 7, 0.15, 0xffffff);
      k.box(0, ry - 8.2 + 1.2, zf + 0.2, 1.9, 4.6, 0.2, 0xd8161c); k.box(0, ry - 8.2 + 2.55, zf + 0.2, 4.6, 1.9, 0.2, 0xd8161c);
      // helipad on the roof (east half)
      k.box(22, ry, zc, 16, 0.4, 16, 0xb8bcc0);
      k.disc(22, zc, 7, 7, ry + 0.46, 0x3c6aa8, 0.05, 28);
      k.box(19.8, ry + 0.5, zc, 0.8, 0.05, 6, 0xffffff); k.box(24.2, ry + 0.5, zc, 0.8, 0.05, 6, 0xffffff); k.box(22, ry + 0.5, zc, 4.6, 0.05, 0.8, 0xffffff);
      for (let i = 0; i < 4; i++) AC(k, -34 + i * 4, ry, zc - 14 + (i % 2) * 6);
    });
  } else {
  k.fbox('H', 0, PAD, -22, 84, 22, 7, 3.8, 0xf6f6f4, 0x8e9296);
  k.fbox('H', -34, PAD, 0, 20, 26, 7, 3.8, 0xf6f6f4, 0x8e9296);
  k.fbox('H', 34, PAD, 0, 20, 26, 5, 3.8, 0xf6f6f4, 0x8e9296);
  k.fbox('C', 0, PAD, 2, 36, 12, 2, 5.0, 0xe2eef5, 0x8e9296);
  k.box(0, PAD + 6.4, 2, 40, 0.5, 18, 0xf6f6f4); // porte-cochere roof
  k.box(-12, PAD, 9, 0.6, 6.4, 0.6, 0xe8e8e8); k.box(12, PAD, 9, 0.6, 6.4, 0.6, 0xe8e8e8);
  // red cross on facade and roof
  k.box(0, PAD + 16.5 + 0, -10.8, 7, 7, 0.15, 0xffffff);
  k.box(0, PAD + 17.7, -10.7, 1.9, 4.6, 0.2, 0xd8161c); k.box(0, PAD + 17.7 + 1.35, -10.7, 4.6, 1.9, 0.2, 0xd8161c);
  k.sign(L.jp, L.en.toUpperCase(), 'blue', 0, 7.6, 8.3, 24, 3, 0, false);
  // helipad on east wing
  const hy = PAD + 5 * 3.8 + 0.4;
  k.box(34, hy - 0.4, 0, 16, 0.4, 16, 0xb8bcc0);
  k.disc(34, 0, 7, 7, hy + 0.06, 0x3c6aa8, 0.05, 28);
  k.box(31.8, hy + 0.1, 0, 0.8, 0.05, 6, 0xffffff); k.box(36.2, hy + 0.1, 0, 0.8, 0.05, 6, 0xffffff); k.box(34, hy + 0.1, 0, 4.6, 0.05, 0.8, 0xffffff);
  for (let i = 0; i < 4; i++) AC(k, -40 + i * 4, PAD + 26.6, -6 + (i % 2) * 6);
  }
  // ambulance bay & parking
  k.flat(0, 26, 40, 12, ASPH, C.asph);
  k.car(-8, 28, 0, 0xffffff); k.car(8, 28, 0, 0xffffff, 'car');
  bays(k, -38, 34, 6, 2, 2.5, 5, 0.75, 0.3);
  bays(k, 26, 34, 8, 2, 2.5, 5, 0.75, 0.3);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 8, 0.9);
}
