// Sports & park landmarks: stadium, parkHouse.
import { bi } from "../../core/i18n.js";
import { PAD, ASPH, PAINT, C, pad, fence, fenceRect, treeRow, treeRect, bays, flagPole, lamp, AC, noRec, hollowMass } from "./helpers.js";

// ---------------- Stadium (sports park) ----------------
export function stadium(k, L) {
  const { w, d } = L;
  pad(k, L, 0xc6c2b6);
  const A = 33, B = 24;
  k.disc(0, 0, A + 1.5, B + 1.5, PAD + 0.06, 0xb5563a, 0.04, 40);
  k.disc(0, 0, 25, 16, PAD + 0.1, 0x5c9c4a, 0.04, 40);
  for (const [a, b] of [[27, 18], [29, 20], [31, 22], [33, 24]]) k.ring(0, 0, a, b, 0.12, PAD + 0.14, 0xf4f0e8, 40);
  k.flat(0, 0, 42, 22, PAD + 0.15, 0x68a856);
  for (let i = -2; i <= 2; i++) k.flat(i * 8.4, 0, 4.2, 22, PAD + 0.155, 0x5c9c4a);
  k.flat(0, 0, 0.2, 22, PAD + 0.18, 0xffffff); k.flat(0, -11, 42, 0.2, PAD + 0.18, 0xffffff); k.flat(0, 11, 42, 0.2, PAD + 0.18, 0xffffff);
  k.flat(-21, 0, 0.2, 22, PAD + 0.18, 0xffffff); k.flat(21, 0, 0.2, 22, PAD + 0.18, 0xffffff);
  k.ring(0, 0, 4, 4, 0.2, PAD + 0.18, 0xffffff, 16);
  // bowl
  const a0 = 37, b0 = 28, N = 40, T_ = 5;
  for (let t = 0; t < T_; t++) {
    for (let i = 0; i < N; i++) {
      const th = (i + 0.5) / N * Math.PI * 2;
      const off = t * 2.0;
      const ex = (a0 + off) * Math.cos(th), ez = (b0 + off) * Math.sin(th);
      const dx = -(a0 + off) * Math.sin(th), dz = (b0 + off) * Math.cos(th);
      const len = Math.hypot(dx, dz) * (Math.PI * 2 / N) * 1.12;
      const col = (i + t) % 7 === 0 ? 0xe8e8e8 : (i % 4 < 2 ? 0x3a5aa0 : 0x4a68b0);
      if (i % 10 === 0 && t === 0) continue; // entrances
      k.box(ex, PAD, ez, len, 1.1 * (t + 1), 2.1, col, Math.atan2(-dz, dx), 0xb8b8b0);
    }
  }
  // roof over the south (front) stand
  k.box(0, PAD + 10.5, 33, 64, 0.5, 12, 0xf2f2ef);
  for (let i = -3; i <= 3; i++) k.box(i * 10, PAD, 40.5, 0.7, 10.5, 0.7, 0xdedede);
  // floodlights
  for (const [sx, sz] of [[-40, -33], [40, -33], [-40, 33], [40, 33]]) {
    k.cyl(sx, PAD, sz, 0.35, 26, 0xc8c8c8, 6, 0.6); k.box(sx, PAD + 26, sz, 5, 2.2, 0.8, 0x3a3c40);
    k.box(sx, PAD + 26, sz + 0.42, 4.4, 1.8, 0.05, 0xfff6d0, 0, null, 'neon');
    k.pool(sx * 0.55, sz * 0.55, 26, 0xfff2d8);
  }
  k.sign(L.jp, 'SPORTS PARK', 'blue', 0, 9, 39.5, 20, 2.5, 0, false);
  k.pool(0, 0, 30, 0xfff2d8);
  // tennis courts & trees in the corners
  for (const sx of [-1, 1]) {
    k.flat(sx * 34, d / 2 - 8, 22, 10.5, PAD + 0.05, 0x3a7a9a);
    k.flat(sx * 34, d / 2 - 8, 18, 0.1, PAD + 0.09, 0xf4f0e8); k.flat(sx * 34, d / 2 - 8, 0.1, 10.5, PAD + 0.09, 0xf4f0e8);
    k.ring(sx * 34, -d / 2 + 8, 0.01, 0.01, 0.01, PAD, 0xffffff, 3);
  }
  for (let i = 0; i < 26; i++) {
    const x = (k.rng() - 0.5) * (w - 8), z = (k.rng() - 0.5) * (d - 8);
    if ((x / 48) ** 2 + (z / 39) ** 2 < 1) continue;
    if (z > d / 2 - 15) continue;
    k.tree(x, z, 0.9 + k.rng() * 0.4);
  }
}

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
