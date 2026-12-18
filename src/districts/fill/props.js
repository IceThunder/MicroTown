// Prop builders for the block-interior fill. Every builder draws into the tile accumulator `a` (geo.js Acc) and registers
// solid colliders through `col(minX, maxX, minZ, maxZ, y0, y1)`. y = ground level of the lot. Rotation is by swapping axes (`ew`).
import { TREE_COL } from './themes.js';

const CAR = [0xd9dcdf, 0x2f3338, 0xb8bcc2, 0x9a2d2d, 0x2e4d7a, 0xe8e6df, 0x58606a, 0xc9a24a, 0x3b6e57];
const CONT = [0xc0392b, 0x2f6fb0, 0xd9822b, 0x3d8a4f, 0x8a8f95, 0xe8e6df, 0x7a4a8a, 0xb5322b, 0x2a7d8c];
const UMB = [0xe8505b, 0xf2b134, 0x3a9ad9, 0x5cbf6a, 0xf08a4b, 0xb36bd1];
const CLOTH = [0xf2f2ee, 0x7fb4e0, 0xf0a0b0, 0xf2d067, 0x9fd4a0, 0xd8d8dc, 0xe07a5a];
const DARK = 0x3a3d42;

export function tree(a, col, x, z, y, sp, s, r) {
  const hex = TREE_COL[sp];
  if (sp === 4) {
    a.cyl(x, y, z, 0.13 * s, 1.0 * s, 4, 0x5a4636, null, 0, false); a.cone(x, y + 0.8 * s, z, 1.35 * s, 4.6 * s, 7, hex);
  } else {
    const th = (1.9 + r * 0.6) * s;
    a.cyl(x, y, z, 0.14 * s, th + 0.5 * s, 4, 0x6b5440, null, 0, false);
    const rx = (1.55 + r * 0.5) * s;
    a.ico(x, y + th + rx * 0.35, z, rx, rx * (sp === 3 ? 1.25 : 0.95), hex);
  }
  col(x - 0.22, x + 0.22, z - 0.22, z + 0.22, y, y + 3.2);
}
export function lamp(a, col, x, z, y) {
  a.cyl(x, y, z, 0.055, 3.0, 4, DARK, null, 0, false); a.lamp(x, y + 3.0, z, 0.42, 0xffe2a8);
  col(x - 0.15, x + 0.15, z - 0.15, z + 0.15, y, y + 3.3);
}
export function bench(a, col, x, z, y, ew) {
  const w = ew ? 0.5 : 1.7, d = ew ? 1.7 : 0.5;
  a.box(x, y, z, w, 0.42, d, 0x6b5a48, 0, 0xa08462);
  a.box(x + (ew ? 0.22 : 0), y + 0.42, z + (ew ? 0 : 0.22), ew ? 0.08 : 1.7, 0.45, ew ? 1.7 : 0.08, 0x6b5a48);
  col(x - w / 2 - 0.1, x + w / 2 + 0.1, z - d / 2 - 0.1, z + d / 2 + 0.1, y, y + 0.9);
}
export function planter(a, col, x, z, y, ew, len = 2.2) {
  const w = ew ? 0.9 : len, d = ew ? len : 0.9;
  a.box(x, y, z, w, 0.55, d, 0xb9b4a8, 0, 0x4f8f3e); a.ico(x, y + 0.75, z, Math.min(w, d) * 0.45, 0.4, 0x4f9a44);
  col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + 0.8);
}
/** open bike shelter 6 x 2.6 (ew: runs along z) */
export function bikeShed(a, col, x, z, y, ew, r) {
  const w = ew ? 2.6 : 6, d = ew ? 6 : 2.6, roof = [0x3a7ab8, 0x4a9a6a, 0xb8b8bc, 0xd9a03a][Math.floor(r * 4)];
  a.box(x, y + 2.15, z, w + 0.3, 0.12, d + 0.3, roof);
  a.box(x + (ew ? 1.2 : 0), y, z + (ew ? 0 : 1.2), ew ? 0.1 : w, 2.15, ew ? d : 0.1, 0xc4c6c8);
  for (let i = 0; i < 8; i++) { const t = (i - 3.5) * 0.7; a.box(x + (ew ? -0.2 : t), y, z + (ew ? t : -0.2), ew ? 1.7 : 0.06, 0.95, ew ? 0.06 : 1.7, i % 3 ? 0x2c3036 : 0xd04a3a); }
  col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + 2.3);
}
export function playground(a, col, x, z, y, r) {
  // slide tower + slide, swing frame, spring toy, sand box
  a.box(x - 2.5, y, z - 2, 1.2, 1.7, 1.2, 0xe8b53a, 0, 0x3a7ab8); a.box(x - 2.5, y + 0.9, z - 0.2, 0.7, 0.12, 2.6, 0xd9503e);
  col(x - 3.1, x - 1.9, z - 2.6, z - 1.4, y, y + 1.8);
  for (const dz of [-1.5, 1.5]) a.box(x + 2.3, y, z + 2 + dz * 0.0, 0.1, 2.3, 0.1, 0x3a7ab8);
  a.box(x + 2.3, y + 2.2, z + 2, 0.1, 0.1, 3.4, 0x3a7ab8); a.box(x + 2.3, y, z + 0.3, 0.1, 2.3, 0.1, 0x3a7ab8); a.box(x + 2.3, y, z + 3.7, 0.1, 2.3, 0.1, 0x3a7ab8);
  a.box(x + 2.3, y + 0.5, z + 1.3, 0.4, 0.06, 0.4, 0xd9503e); a.box(x + 2.3, y + 0.5, z + 2.7, 0.4, 0.06, 0.4, 0xf2b134);
  col(x + 2.1, x + 2.5, z + 0.1, z + 3.9, y, y + 2.3);
  a.box(x + 1.8, y, z - 2.2, 2.4, 0.25, 2.4, 0xe8d9a8); col(x + 0.6, x + 3.0, z - 3.4, z - 1.0, y, y + 0.3);
  a.cyl(x - 1, y, z + 3, 0.18, 0.7, 5, 0xf0a030, 0xe8505b); col(x - 1.25, x - 0.75, z + 2.75, z + 3.25, y, y + 0.8);
}
export function dryingRack(a, col, x, z, y, ew, r) {
  const L = 5.6;
  for (const s of [-1, 1]) {
    const px = ew ? x : x + s * L / 2, pz = ew ? z + s * L / 2 : z;
    a.box(px, y, pz, 0.1, 2.3, 0.1, 0x8d9094); col(px - 0.1, px + 0.1, pz - 0.1, pz + 0.1, y, y + 2.3);
  }
  for (const off of [-0.5, 0.5]) a.box(x + (ew ? off : 0), y + 2.1, z + (ew ? 0 : off), ew ? 0.05 : L, 0.05, ew ? L : 0.05, 0x8d9094);
  for (let i = 0; i < 7; i++) {
    const t = (i - 3) * 0.75, row = i % 2 ? 0.5 : -0.5, c = CLOTH[(i * 3 + Math.floor(r * 7)) % 7];
    a.box(x + (ew ? row : t), y + 1.15, z + (ew ? t : row), ew ? 0.04 : 0.55, 0.95, ew ? 0.55 : 0.04, c);
  }
}
/** one row of n bays (2.5 x 5.5) starting at (x0,z0), bays along +x (ew=false) or +z. Returns painted marks + draws cars. */
export function parkingRow(a, col, marks, x0, z0, y, n, ew, r, fill = 0.55) {
  const px = 2.5, pd = 5.5;
  for (let i = 0; i <= n; i++) {
    const t = i * px;
    marks.push(ew ? [x0 + 0.0, z0 + t - 0.06, x0 + pd, z0 + t + 0.06] : [x0 + t - 0.06, z0, x0 + t + 0.06, z0 + pd]);
  }
  for (let i = 0; i < n; i++) {
    const h = ((r * 977 + i * 131) % 1000) / 1000; if (h > fill) continue;
    const t = (i + 0.5) * px, cx = ew ? x0 + pd / 2 : x0 + t, cz = ew ? z0 + t : z0 + pd / 2, c = CAR[Math.floor(h * 997) % CAR.length];
    const w = ew ? 4.3 : 1.78, d = ew ? 1.78 : 4.3;
    a.box(cx, y + 0.22, cz, w, 0.62, d, c); a.box(cx - (ew ? 0.2 : 0), y + 0.84, cz - (ew ? 0 : 0.2), ew ? 2.3 : 1.55, 0.55, ew ? 1.55 : 2.3, 0x25303a, 0, c);
    col(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2, y, y + 1.4);
  }
}
export function umbrellaSet(a, col, x, z, y, r) {
  const c = UMB[Math.floor(r * 6)];
  a.box(x, y, z, 0.9, 0.72, 0.9, 0xcfcac0, 0, 0xe9e5dc); a.cyl(x, y + 0.72, z, 0.04, 1.5, 4, 0x8d9094, null, 0, false); a.pyramid(x, y + 2.1, z, 2.8, 2.8, 0.55, c);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) a.box(x + dx * 0.85, y, z + dz * 0.85, 0.42, 0.45, 0.42, 0x4a4f55, 0, 0xd9d4c8);
  col(x - 1.2, x + 1.2, z - 1.2, z + 1.2, y, y + 1.2);
}
export function fountainRing(a, col, x0, z0, x1, z1, y) {
  const t = 0.4, h = 0.38, c = 0xcfcbc2;
  a.box((x0 + x1) / 2, y, z0 + t / 2, x1 - x0, h, t, c); a.box((x0 + x1) / 2, y, z1 - t / 2, x1 - x0, h, t, c);
  a.box(x0 + t / 2, y, (z0 + z1) / 2, t, h, z1 - z0 - 2 * t, c); a.box(x1 - t / 2, y, (z0 + z1) / 2, t, h, z1 - z0 - 2 * t, c);
  col(x0, x1, z0, z0 + t, y, y + h + 0.1); col(x0, x1, z1 - t, z1, y, y + h + 0.1); col(x0, x0 + t, z0, z1, y, y + h + 0.1); col(x1 - t, x1, z0, z1, y, y + h + 0.1);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  a.cyl(cx, y, cz, 0.45, 0.7, 6, 0xb9b4a8); a.cyl(cx, y + 0.7, cz, 0.08, 1.8, 4, 0xe8f4ff, null, 0, false);
  col(cx - 0.5, cx + 0.5, cz - 0.5, cz + 0.5, y, y + 1.2);
}
export function hoopPair(a, col, x, z, y, ew, L) {
  for (const s of [-1, 1]) {
    const px = ew ? x + s * L / 2 : x, pz = ew ? z : z + s * L / 2;
    a.box(px, y, pz, 0.12, 3.0, 0.12, 0x8d9094); a.box(px + (ew ? -s * 0.4 : 0), y + 2.6, pz + (ew ? 0 : -s * 0.4), ew ? 0.06 : 1.2, 0.8, ew ? 1.2 : 0.06, 0xf2f2ee);
    col(px - 0.1, px + 0.1, pz - 0.1, pz + 0.1, y, y + 3);
  }
}
/** stack of containers: cols x (12 m) boxes, `lv` high; ew: long axis along z */
export function containerStack(a, col, x, z, y, cols, lv, ew, r) {
  const w = ew ? cols * 2.6 : 12.2, d = ew ? 12.2 : cols * 2.6;
  for (let c = 0; c < cols; c++) for (let k = 0; k < lv; k++) {
    const hh = ((r * 7919 + c * 31 + k * 17) % 997) / 997, hex = CONT[Math.floor(hh * 9) % 9];
    const ox = ew ? (c - (cols - 1) / 2) * 2.6 : 0, oz = ew ? 0 : (c - (cols - 1) / 2) * 2.6;
    a.box(x + ox, y + k * 2.6, z + oz, ew ? 2.44 : 12, 2.6, ew ? 12 : 2.44, hex, 0, 0xcfd2d4);
  }
  col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + lv * 2.6);
}
export function pallets(a, col, x, z, y, r, ew) {
  const n = 2 + Math.floor(r * 4);
  for (let i = 0; i < n; i++) {
    const ox = (i % 3 - 1) * 1.4, oz = (Math.floor(i / 3) - 0.5) * 1.4, gh = 0.8 + ((r * 13 + i * 7) % 10) / 10 * 0.7;
    a.box(x + ox, y, z + oz, 1.2, 0.15, 1.0, 0x9c7a4a); a.box(x + ox, y + 0.15, z + oz, 1.1, gh, 0.95, i % 2 ? 0xe9edf0 : 0xb9a07a, 0, 0xf4f6f7);
  }
  col(x - 2.1, x + 2.1, z - 1.5, z + 1.5, y, y + 1.8);
}
export function forklift(a, col, x, z, y, ew) {
  const w = ew ? 1.2 : 2.3, d = ew ? 2.3 : 1.2;
  a.box(x, y + 0.2, z, w, 0.9, d, 0xf2b61e); a.box(x, y + 2.0, z, ew ? 1.0 : 1.2, 0.06, ew ? 1.2 : 1.0, 0x2c3036);
  a.box(x + (ew ? 0 : 1.2), y, z + (ew ? 1.2 : 0), ew ? 0.9 : 0.1, 2.0, ew ? 0.1 : 0.9, 0x3a3d42);
  col(x - w / 2 - 0.2, x + w / 2 + 0.3, z - d / 2 - 0.2, z + d / 2 + 0.3, y, y + 2.1);
}
/** semi truck (cab + trailer) parked along z (ew=false) or x */
export function truck(a, col, x, z, y, ew, r) {
  const L = 13.5, cab = 0xd0d4d8, tr = [0xf2f2ee, 0x2f6fb0, 0xc0392b, 0xe8e6df][Math.floor(r * 4)];
  const ox = ew ? 1 : 0, oz = ew ? 0 : 1;
  a.box(x - ox * (L / 2 - 1.5), y + 0.4, z - oz * (L / 2 - 1.5), ew ? 3 : 2.5, 2.6, ew ? 2.5 : 3, cab, 0, 0xe8ecef);
  a.box(x + ox * 1.5, y + 0.9, z + oz * 1.5, ew ? 10.2 : 2.5, 2.9, ew ? 2.5 : 10.2, tr, 0, 0xe8ecef);
  a.box(x + ox * 1.5, y + 0.4, z + oz * 1.5, ew ? 9.5 : 2.2, 0.5, ew ? 2.2 : 9.5, DARK);
  col(ew ? x - L / 2 : x - 1.3, ew ? x + L / 2 : x + 1.3, ew ? z - 1.3 : z - L / 2, ew ? z + 1.3 : z + L / 2, y, y + 3.8);
}
export function pipeRack(a, col, x, z, y, len, ew) {
  const n = Math.floor(len / 6) + 1;
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + i * (len / (n - 1 || 1)), px = ew ? x : x + t, pz = ew ? z + t : z;
    a.box(px, y, pz, 0.3, 4.6, 0.3, 0x6a7078); a.box(px, y + 3.6, pz, ew ? 2.2 : 0.3, 0.2, ew ? 0.3 : 2.2, 0x6a7078);
    col(px - 0.2, px + 0.2, pz - 0.2, pz + 0.2, y, y + 4.6);
  }
  for (const [dy, dd, hex] of [[3.85, -0.7, 0xc9822b], [3.85, 0.0, 0x8f979d], [3.85, 0.7, 0x4f86b0], [4.2, -0.35, 0xc9d0d4], [4.2, 0.35, 0xb84a3a]]) {
    a.box(x + (ew ? dd : 0), y + dy, z + (ew ? 0 : dd), ew ? 0.28 : len, 0.28, ew ? len : 0.28, hex);
  }
}
export function tank(a, col, x, z, y, r) {
  const rr = 3 + r * 1.5, h = 6 + r * 3;
  a.cyl(x, y, z, rr, h, 12, 0xe4e7e9, 0xc9cdd0); a.cyl(x, y + h, z, rr * 0.9, 0.5, 12, 0x9aa1a6); col(x - rr, x + rr, z - rr, z + rr, y, y + h + 0.5);
}
/** flag pole with a small flag (public plazas: set of three) */
export function flagPole(a, col, x, z, y, h = 11, flag = 0xffffff, red = true) {
  a.cyl(x, y, z, 0.2, 0.3, 6, 0xb9b4a8); a.cyl(x, y + 0.3, z, 0.07, h, 5, 0xe8eaec, null, 0, false);
  a.box(x + 0.85, y + h - 1.9, z, 1.6, 1.1, 0.04, flag); if (red) a.box(x + 0.85, y + h - 1.65, z, 0.55, 0.55, 0.06, 0xc4161c);
  col(x - 0.25, x + 0.25, z - 0.25, z + 0.25, y, y + h);
}
