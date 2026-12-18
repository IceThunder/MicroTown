// Park house (公園館): glass-roofed indoor garden hall: pond, beds, trees, boardwalk path, cafe counter + terrace.
import { VolumeBuilder } from './builder.js';

export function buildParkHouse(W, D) {
  const H = 9, b = new VolumeBuilder(W, D, H);
  b.shell({ floorHex: 0xb9c7a6, wallHex: 0xeef0e8, winEvery: 8, roofGlass: true });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  // central boardwalk from the gate to the cafe
  b.box(0, (z0 + z1) / 2, 4, z1 - z0 - 2, 0, 0.04, 0xcfb892, { skip: 'd' });
  b.box(0, z0 + 14, 18, 3, 0, 0.04, 0xcfb892, { skip: 'd' });
  // pond with curb (left-centre)
  const px = x0 + W * 0.27, pz = (z0 + z1) / 2 - 4, pw = Math.min(22, W * 0.28), pd = Math.min(16, D * 0.2);
  b.box(px, pz, pw, pd, 0, 0.1, 0x5aa6c8, { k: 'light', m: 0.8, skip: 'd' });
  for (const [dx, dz, w, d] of [[0, -pd / 2, pw + 0.6, 0.6], [0, pd / 2, pw + 0.6, 0.6], [-pw / 2, 0, 0.6, pd], [pw / 2, 0, 0.6, pd]]) b.box(px + dx, pz + dz, w, d, 0, 0.5, 0xa59c8a, { c: true });
  b.box(px, pz, 3, 3, 0.1, 0.5, 0x9a9a92); b.box(px, pz, 1.4, 1.4, 0.6, 0.8, 0x9a9a92);   // fountain
  // flower beds (right) in colour rows
  const FL = [0xe4577a, 0xf2c14e, 0xb06ac9, 0xf08a4b, 0xffffff];
  for (let i = 0; i < 6; i++) {
    const bx = x1 - 10 - (i % 2) * 0, bz = z0 + 8 + i * 6;
    b.box(bx, bz, 9, 3.4, 0, 0.45, 0x6b4a2f, { c: true });
    b.box(bx, bz, 8.4, 2.8, 0.45, 0.25, FL[i % FL.length], { skip: 'd' });
  }
  // trees + bushes
  const T = [[x0 + 8, z0 + 8, 6], [x0 + 8, z1 - 20, 5], [px + pw / 2 + 6, pz - 8, 7], [px - pw / 2 - 5, pz + 10, 5.5], [x0 + 6, pz, 7], [-12, z0 + 6, 6.5], [12, z0 + 6, 6.5], [-14, z1 - 14, 4.5], [14, z1 - 14, 4.5]];
  for (const [x, z, h] of T) b.tree(x, z, h, 0x3f8a4a);
  for (let i = 0; i < 6; i++) { const hx = x0 + 3 + i * 4.2; if (Math.abs(hx) > 3.6) b.box(hx, z1 - 3, 3, 1.2, 0, 1.0, 0x356f3c, { c: true }); }   // hedges; keep the gate axis clear
  // benches along the boardwalk
  for (let z = z0 + 24; z < z1 - 12; z += 11) for (const s of [-1, 1]) b.box(s * 3.4, z, 0.7, 2.6, 0, 0.5, 0x7a5a3a, { c: true });
  // cafe: counter, back shelves, menu sign, terrace tables with parasols
  const cx = x1 - 14, cz = z1 - 12;
  b.box(cx, cz, 12, 1.4, 0, 1.1, 0x7a4f36, { c: true });
  b.box(cx + 6, cz + 2.5, 1.4, 5, 0, 1.1, 0x7a4f36, { c: true });
  b.box(cx, cz + 5.2, 12, 0.6, 0, 2.2, 0xdac9a6, { c: true });
  b.sign(cx, 3.0, cz + 5.0, 8, 0.9, 0.1, 0xffe8b0, 1.8);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const tx = cx - 14 - i * 7, tz = cz - 2 + j * 7;
    b.box(tx, tz, 1.6, 1.6, 0, 0.75, 0xffffff, { c: true });
    b.box(tx, tz, 0.15, 0.15, 0.75, 2.2, 0x888888);
    b.box(tx, tz, 3.6, 3.6, 2.9, 0.12, [0xe45b4a, 0x4fa3d9, 0xf2c14e][(i + j) % 3], { skip: 'd' });
  }
  // lamp posts
  for (let z = z0 + 8; z < z1 - 4; z += 12) for (const s of [-1, 1]) {
    b.box(s * 2.6, z, 0.12, 0.12, 0, 3.0, 0x444444);
    b.box(s * 2.6, z, 0.5, 0.5, 3.0, 0.4, 0xfff0c0, { k: 'light', m: 2 });
  }
  b.sign(0, 4.6, z1 - 0.4, 10, 1.0, 0.1, 0xd8ffd0, 1.5);
  return b;
}
