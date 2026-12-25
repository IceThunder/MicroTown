// Civic & public-service landmarks: cityHall, government, policeHQ, policeBox, fireStation, hospital, postOffice, communityHall.
import { bi, t as tx } from "../../core/i18n.js";
import { PAD, ASPH, PAINT, C, pad, fence, fenceRect, treeRow, treeRect, bays, flagPole, gardenLamp, AC, noRec, hollowMass } from "./helpers.js";
import { T } from "./kit.js";
const POSTMARK = tx("sg.post");
function T_SPH() { return T.sphere(); }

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
  for (let c = 0; c < 8; c++) { k.car(8 + c * 4.6, 40, 0, 0xffffff, 'police'); if (c < 6) k.car(8 + c * 4.6, 28, Math.PI, 0xffffff, 'police'); }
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
  k.flat(0, 8.5, 12, 3.5, ASPH, 0x6a6c70); k.car(5, 9, Math.PI / 2, 0xffffff, 'police');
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
    k.car(-22.5 + i * 15, 16 + (i % 2) * 3, 0, i === 3 ? 0xa01c20 : 0xffffff, i === 3 ? 'suv' : 'fireEngine');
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
  k.car(-8, 28, 0, 0xffffff, 'ambulance'); k.car(8, 28, 0, 0xffffff, 'ambulance');
  bays(k, -38, 34, 6, 2, 2.5, 5, 0.75, 0.3);
  bays(k, 26, 34, 8, 2, 2.5, 5, 0.75, 0.3);
  treeRect(k, -w / 2 + 3, -d / 2 + 3, w / 2 - 3, d / 2 - 3, 8, 0.9);
}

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
  k.car(w / 2 - 6, d / 2 - 5, Math.PI / 2, 0xf2f2f2, 'cargoVan'); k.car(w / 2 - 12, d / 2 - 5, Math.PI / 2, 0xd9101c, 'parcel');
  k.tree(-w / 2 + 3, -d / 2 + 3, 0.7);
}

// ---------------- Community hall (公民館): 3 storeys, white + beige tiers, flagpole, bike park, plaza ----------------
export function communityHall(k, L) {
  const { w, d } = L;
  pad(k, L, 0xd6d1c5);
  const white = 0xf4f2ec, beige = 0xe2d3b4, fh = 3.9;
  const HO = L.hollow;   // hollow (walk-in) community hall: the 3-tier building = shell + interior (src/hollow/city/public.js)
  const bz = HO ? HO.zc : -d / 2 + 24, zf = HO ? HO.zf : bz + 12;   // building centre / front face
  const pz = HO ? zf + 16 : bz + 32;                                  // plaza centre
  let bx = 22, bzz = bz + 20;                                         // bicycle rack
  if (HO) {
    const ry = HO.yb + HO.Htot;
    hollowMass(k, L);
    noRec(k, () => { for (let i = 0; i < 3; i++) AC(k, -14 + i * 7, ry, bz + 4, 0.8); });
    k.sign(L.jp, 'COMMUNITY HALL', 'blue', 0, 6.4, zf + 0.3, 12, 1.6, 0, false);
    bx = 38; bzz = zf + 8;
  } else {
  // tier 1: wide two-storey white base, tier 2: set-back beige third floor, tier 3: small rooftop hall
  k.fbox('H', 0, PAD, bz, 56, 24, 2, fh, white, 0x8d9094);
  k.fbox('H', -5, PAD + 2 * fh, bz - 1, 38, 18, 1, fh, beige, 0x8d9094);
  k.fbox('H', 14, PAD + 3 * fh, bz - 2, 12, 10, 1, 3.2, white, 0x8d9094);
  // beige horizontal band + projecting entrance block with portico
  k.box(0, PAD + 2 * fh - 0.5, bz + 12.25, 56.4, 0.8, 0.6, beige);
  k.box(0, PAD, bz + 15, 16, 2 * fh, 6, beige);
  k.box(0, PAD + 2 * fh, bz + 15, 17, 0.5, 7, white);
  for (const sx of [-6.5, -2.2, 2.2, 6.5]) k.cyl(sx, PAD, bz + 17.8, 0.45, 2 * fh, white, 8);
  k.sign(L.jp, 'COMMUNITY HALL', 'blue', 0, PAD + 2 * fh + 1.6, bz + 18.6, 12, 1.6, 0, false);
  }
  // entrance plaza: paving, circle, steps
  k.flat(0, pz, 40, 24, PAD + 0.04, 0xe9e4d6);
  k.disc(0, pz + 2, 7, 7, PAD + 0.06, 0xcfc6b0, 0.06, 24);
  k.disc(0, pz + 2, 3.5, 3.5, PAD + 0.12, 0x78a85a, 0.06, 20);
  if (!HO) k.box(0, PAD, bz + 18.8, 14, 0.3, 1.6, 0xcfc9bb);
  // flagpole (large) + banner pole
  flagPole(k, HO ? -36 : -17, HO ? zf + 6 : bz + 24, 15, 0xe8e8e8, 0xffffff, true);
  k.cyl(HO ? -40 : -22, PAD, HO ? zf + 6 : bz + 24, 0.1, 9, 0xe8e8e8, 6);
  // bicycle parking: covered rack with rows of bikes (small boxes)
  k.flat(bx, bzz, 14, 6, PAD + 0.04, 0x6e7074);
  k.box(bx, PAD + 2.3, bzz, 14.4, 0.2, 6.6, 0x5a7a9a);
  for (const sx of [-7, 7]) for (const sz of [-3, 3]) k.box(bx + sx, PAD, bzz + sz, 0.2, 2.3, 0.2, 0x777b80, 0, null, 'small');
  for (let i = 0; i < 12; i++) {
    k.box(bx - 6 + i * 1.1, PAD + 0.05, bzz - 1.5, 0.12, 0.95, 1.7, i % 3 ? 0x3a3d42 : 0xb04a3a, 0, null, 'small');
    k.box(bx - 6 + i * 1.1, PAD + 0.05, bzz + 1.5, 0.12, 0.95, 1.7, i % 4 ? 0x3a3d42 : 0x3a6ab0, 0, null, 'small');
  }
  // side car space, lamps, fence, trees
  bays(k, -w / 2 + 10, HO ? zf - 2 : bz + 22, 3, 1, 2.6, 5.2, 0.6, 0, { margin: 1 });
  gardenLamp(k, -10, HO ? zf + 32 : bz + 44); gardenLamp(k, 10, HO ? zf + 32 : bz + 44);
  fenceRect(k, -w / 2 + 2, -d / 2 + 2, w / 2 - 2, d / 2 - 2, 16, 0x8a8f8a, 1.1);
  treeRow(k, -w / 2 + 5, d / 2 - 5, w / 2 - 5, d / 2 - 5, 7, 0.9);
  treeRow(k, -w / 2 + 5, -d / 2 + 5, w / 2 - 5, -d / 2 + 5, 7, 1.0);
  treeRow(k, -w / 2 + 5, bz - 10, -w / 2 + 5, d / 2 - 8, 7, 0.9);
  treeRow(k, w / 2 - 5, bz - 10, w / 2 - 5, d / 2 - 8, 7, 0.9);
  if (!HO) for (let i = 0; i < 3; i++) AC(k, -14 + i * 7, PAD + 2 * fh + 0.1, bz + 4, 0.8);
  void C;
}
