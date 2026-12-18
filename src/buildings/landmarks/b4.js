import { PAD, C, pad, fenceRect, treeRow, bays, flagPole, lamp, AC, noRec, hollowMass } from './helpers.js';

// ---------------- Park house (公園館): glass-vaulted garden hall + roof-top cafe terrace + small car park ----------------
export function parkHouse(k, L) {
  const { w, d } = L;
  // park lawn over the whole lot (same greens as parks.js block lawns), replaces the paving pad;
  // sits at PAD (0.14), above the block paving (0.1) and under everything built on the lot;
  // tree bases use the same height so trunks stand on the lawn
  const lawnCols = [0x7aa84b, 0x73a04a, 0x82ad52];
  k.flat(0, 0, w, d, PAD, lawnCols[L.seed % 3]);
  const HO = L.hollow;   // hollow (walk-in) park house: glass-roofed hall = shell + interior (src/hollow/city/public.js)
  const bw = HO ? HO.cfg.W - 1 : 40, bd = HO ? HO.cfg.D - 1 : 38, bz = HO ? HO.zc : -d / 2 + 8 + bd / 2, fh = 4.2, H = 2 * fh;
  const glass = 0x9fd6e6, frame = 0xeceee8, fz = bz + bd / 2;
  // lawn around the hall
  k.flat(0, bz, bw + 14, bd + 14, PAD + 0.03, 0x78a85a);
  k.flat(0, bz, bw + 3, bd + 3, PAD + 0.05, 0xd8d3c7);
  if (HO) {
    hollowMass(k, L);
    k.sign(L.jp, 'PARK HOUSE', 'green', 0, 7.2, fz + 0.3, 14, 1.8, 0, false);
    k.flat(0, (fz + d / 2) / 2 + 1, 5, d / 2 - fz + 0.5, PAD + 0.12, 0xe6dfcf);
  } else {
  // two-storey hall: curtain-wall ground floor, light upper floor
  k.fbox('C', 0, PAD, bz, bw, bd, 2, fh, 0xdfeaec, 0xb8bcbf);
  // glass vault over the rear 26 m (steel ribs), flat cafe terrace on the front part
  const vz = bz - 6, vd = 26;
  k.barrel(0, PAD + H, vz, bw - 4, vd, 5.5, glass);
  for (let i = 0; i <= 6; i++) k.box(-(bw - 4) / 2 + 0.2 + i * (bw - 4.4) / 6, PAD + H, vz, 0.3, 0.4, vd + 0.2, frame, 0, null, 'small');
  k.box(0, PAD + H, vz - vd / 2, bw - 4, 0.5, 0.3, frame); k.box(0, PAD + H, vz + vd / 2, bw - 4, 0.5, 0.3, frame);
  // terrace: deck, railing, parasols and tables
  const tz = bz + bd / 2 - 6;
  k.flat(0, tz, bw - 4, 10, PAD + H + 0.05, 0xcfb892);
  k.box(0, PAD + H, bz + bd / 2 - 0.9, bw, 1.1, 0.25, 0xe8ecee);
  k.box(0, PAD + H + 1.1, bz + bd / 2 - 0.9, bw, 0.12, 0.3, 0x8c9094);
  for (let i = 0; i < 4; i++) {
    const px = -14 + i * 9.3;
    k.box(px, PAD + H, tz, 1.2, 0.75, 1.2, 0xffffff);
    k.cyl(px, PAD, tz, 0.08, 2.7, 0x888888, 5);
    k.box(px, PAD + H + 2.7, tz, 4, 0.14, 4, [0xe45b4a, 0x4fa3d9, 0xf2c14e, 0x78b86a][i]);
  }
  // entrance canopy + sign (front of hall faces +z)
  k.box(0, PAD + 3.6, fz + 2.2, 9, 0.35, 4.4, frame);
  k.box(-4.2, PAD, fz + 4, 0.35, 3.6, 0.35, frame); k.box(4.2, PAD, fz + 4, 0.35, 3.6, 0.35, frame);
  k.sign(L.jp, 'PARK HOUSE', 'green', 0, PAD + H - 1.2, fz + 0.15, 14, 1.8, 0, false);
  k.flat(0, (fz + d / 2) / 2 + 1, 5, d / 2 - fz + 0.5, PAD + 0.07, 0xe6dfcf);
  }
  // car park (front-right) with a few cars
  const px0 = -w / 2 + 9, pz0 = d / 2 - 28;
  bays(k, px0, pz0, 8, 2, 2.6, 5.2, 0.55, 5.5, { margin: 1.5 });
  k.flat(w / 2 - 14, d / 2 - 14, 5, 8, PAD + 0.07, 0x6e7074);
  lamp(k, -w / 2 + 6, pz0 - 4); lamp(k, w / 2 - 16, pz0 - 4);
  fenceRect(k, -w / 2 + 2, -d / 2 + 2, w / 2 - 2, d / 2 - 2, 14, 0x6e7d76, 1.2);
  treeRow(k, -w / 2 + 5, -d / 2 + 5, w / 2 - 5, -d / 2 + 5, 7, 1.1);
  treeRow(k, -w / 2 + 5, bz - bd / 2 - 2, -w / 2 + 5, bz + bd / 2 + 2, 7, 1.0);
  treeRow(k, w / 2 - 5, bz - bd / 2 - 2, w / 2 - 5, bz + bd / 2 + 2, 7, 1.0);
  if (!HO) for (let i = 0; i < 3; i++) AC(k, -8 + i * 8, PAD + H + 0.1, bz - bd / 2 + 4, 0.8);
  // park trees on the lawn, clear of the hall, car park and entrance path
  for (const [tx, tz] of [[-31, -12], [32, -16], [31, 10], [-14, 38], [16, 42]]) k.tree(tx, tz, 1.2);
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
  lamp(k, -10, HO ? zf + 32 : bz + 44); lamp(k, 10, HO ? zf + 32 : bz + 44);
  fenceRect(k, -w / 2 + 2, -d / 2 + 2, w / 2 - 2, d / 2 - 2, 16, 0x8a8f8a, 1.1);
  treeRow(k, -w / 2 + 5, d / 2 - 5, w / 2 - 5, d / 2 - 5, 7, 0.9);
  treeRow(k, -w / 2 + 5, -d / 2 + 5, w / 2 - 5, -d / 2 + 5, 7, 1.0);
  treeRow(k, -w / 2 + 5, bz - 10, -w / 2 + 5, d / 2 - 8, 7, 0.9);
  treeRow(k, w / 2 - 5, bz - 10, w / 2 - 5, d / 2 - 8, 7, 0.9);
  if (!HO) for (let i = 0; i < 3; i++) AC(k, -14 + i * 7, PAD + 2 * fh + 0.1, bz + 4, 0.8);
  void C;
}
