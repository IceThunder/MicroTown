// Per-type facility builders. Local frame: +z is the front, y=0 is ground level (the lot pad top is B).
const B = 0.14, P0 = 0.21;                 // pad top, painted-line height on lot asphalt
const CONC = 0xc6c2b8, ASPH = 0x3b3d41, WHITE = 0xf2f1ec, RED = 0xc4161c, LINE = 0xf2f2f0;
const LED = [0x55ff99, 0x44ccff, 0xffd24a, 0xff7a55];
const rnd = (k, a, b) => a + k.rng() * (b - a);

const slab = (k, L, hex = CONC, m = 0) => { if (L.free) k.box(0, 0, 0, L.w - m, B, L.d - m, hex); };
const asphPatch = (k, L, w, d, x = 0, z = 0) => k.box(x, L.free ? B : 0.14, z, w, L.free ? 0.03 : 0.075, d, ASPH);
function lamp(k, x, z, h = 5.5, face = 1) {
  k.cyl(x, 0, z, 0.09, h, 0x555a60); k.box(x, h, z, 0.3, 0.1, 1.0 * face, 0x555a60); k.box(x, h - 0.05, z + 0.4 * face, 0.28, 0.06, 0.4, 0xfff0c0, { glow: true });
}
function canopy(k, x, z, w, d, y, hex = 0xe8e8e4, band = null) {
  k.box(x, y, z, w, 0.28, d, hex);
  k.box(x, y - 0.03, z, w - 0.5, 0.03, d - 0.5, 0xfff2cc, { glow: true });
  if (band != null) { k.box(x, y + 0.02, z + d / 2, w, 0.42, 0.1, band); k.box(x, y + 0.02, z - d / 2, w, 0.42, 0.1, band); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(x + sx * (w / 2 - 0.35), 0, z + sz * (d / 2 - 0.35), 0.28, y, 0.28, 0xd8d8d4);
}
function lines(k, x0, cols, z, pitch, dz, y) { // bay dividers for one row (centre z)
  for (let c = 0; c <= cols; c++) k.box(x0 + (c - 0.5) * pitch, y, z, 0.12, 0.02, dz, LINE);
}
function pylonSign(k, cell, x, z, h = 7, w = 3.6, hh = 1.8) { k.cyl(x, 0, z, 0.14, h, 0x666a70); k.sign(cell, x, h, z, w, hh); }

// ------------------------------------------------------------------ 1 surface parking
export function parkingSurface(k, L) {
  const { w, d } = L, cols = Math.floor((w - 6) / 2.5), x0 = -(cols - 1) * 1.25;
  let bays = 0;
  for (let z = -d / 2 + 13; z + 10.4 <= d / 2 - 9; z += 16.4) {
    k.box(0, 0.19, z + 5.2, cols * 2.5, 0.03, 10.6, ASPH);
    for (const [zr, ry] of [[z + 2.6, Math.PI], [z + 7.8, 0]]) { lines(k, x0, cols, zr, 2.5, 4.8, 0.2); /* parked cars: live, drawn by src/traffic/parking.js */ bays += cols; }
    k.box(0, 0.2, z + 5.2, cols * 2.5, 0.02, 0.12, LINE); k.box(0, 0.2, z, cols * 2.5, 0.02, 0.12, LINE); k.box(0, 0.2, z + 10.4, cols * 2.5, 0.02, 0.12, LINE);
  }
  // booth + barrier arm across the aisle
  const bx = -w / 2 + 2.3;
  k.box(bx, 0.14, 3.6, 1.9, 2.5, 1.9, 0xe9e7df); k.box(bx, 2.6, 3.6, 2.4, 0.15, 2.4, 0x2a4f94);
  k.box(bx + 0.96, 1.3, 3.6, 0.04, 0.9, 1.4, 0xffe9a8, { glow: true });
  k.box(bx + 2.2, 0.14, -2.4, 0.3, 1.1, 0.3, 0x444a50);
  for (let i = 0; i < 4; i++) k.box(bx + 2.2, 1.15, -2.0 + i * 1.1 + 0.55, 0.1, 0.1, 1.1, i % 2 ? WHITE : RED);
  k.sign('P', bx, 2.8, 3.6, 1.8, 0.9);
  const n = Math.max(2, Math.round(w / 22));
  for (let i = 0; i < n; i++) lamp(k, -w / 2 + 6 + (w - 12) * (n === 1 ? 0.5 : i / (n - 1)), 0.4, 5.8, i % 2 ? -1 : 1);
  return bays;
}

// 2 multi-storey car parks: src/buildings/carPark.js

// 3 two-wheeler sheds: bikeShed.js

// 4-7 charging, battery swap, filling stations: energy.js

// ------------------------------------------------------------------ 8 express point
export function expressPoint(k, L, wallOnly = false) {
  const { w, d } = L; slab(k, L, 0xd6d1c5, 0.2);
  const y = L.free ? B : 0.14, colsC = [0xf2c230, 0x2a74c8, 0xe0701a, 0x3cb371, 0xf2f2ee, 0xd94a4a];
  const wall = (x, z, cols, rows) => {
    k.box(x, y, z, cols * 0.82 + 0.2, rows * 0.54 + 0.3, 0.55, 0x2f353b);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      k.box(x - (cols - 1) * 0.41 + c * 0.82, y + 0.15 + r * 0.54, z + 0.285, 0.74, 0.46, 0.03, colsC[(r * 3 + c * 5) % 6], { glow: true });
    }
    k.box(x, y + rows * 0.54 + 0.3, z, cols * 0.82 + 0.3, 0.1, 0.7, 0x20252a);
  };
  if (wallOnly) { const z = d / 2 - 1.2; wall(0, z, 6, 4); k.sign('express', 0, y + 2.7, z, 3.4, 0.85); return; }
  k.box(-1.0, y, -0.8, 3.6, 3.2, 3.2, 0xf3efe4); k.box(-1.0, 3.3, -0.8, 3.9, 0.25, 3.5, 0xf2b705);
  k.box(-1.0, y + 0.7, 0.82, 3.0, 1.5, 0.05, 0xffe7a0, { glow: true }); k.box(-1.0, 2.55, 1.35, 3.8, 0.1, 1.2, 0xf2b705, { ry: 0, rx: 0.2 });
  wall(1.9, -1.2, 3, 5); k.sign('express', -1.0, 3.55, -0.8, 3.4, 0.85);
  k.inst('bike', 0.5, y, 1.7, Math.PI / 2 + 0.3);
}

// ------------------------------------------------------------------ 9/10 hub (express_hub / logistics_hub / free)
export function hub(k, L, logistics = false) {
  const { w, d } = L; slab(k, L, 0xaaa7a0);
  const bw = Math.min(logistics ? 56 : 34, w - 4), bd = Math.min(logistics ? 20 : 14, d * 0.42), bz = -d / 2 + 2 + bd / 2, hgt = logistics ? 11 : 9, y = B;
  k.box(0, y, bz, bw, hgt, bd, logistics ? 0xe1e3e4 : 0xe8e4d8);
  k.box(0, y + hgt - 1.6, bz + bd / 2 + 0.03, bw + 0.1, 0.5, 0.06, logistics ? 0x1b3b6b : 0xe0891a); k.box(0, y + hgt, bz, bw + 0.5, 0.3, bd + 0.5, 0x8d9094);
  for (let i = 0; i < 3; i++) k.box(-bw / 3 + i * bw / 3, y + hgt + 0.3, bz, 2.4, 1.0, 1.6, 0xb4b8bc);
  const nd = Math.max(3, Math.min(logistics ? 8 : 6, Math.floor((bw - 4) / 5))), zf = bz + bd / 2;
  k.box(0, y, zf + 0.7, bw - 1, 1.1, 1.4, 0xb8b5ac);                         // dock platform
  canopy(k, 0, zf + 2.2, bw - 1, 3.6, 5.0, 0xcfd3d6);
  for (let i = 0; i < nd; i++) {
    const x = -(nd - 1) * 2.5 + i * 5, lit = k.rng() < 0.6;
    k.box(x, y + 1.1, zf + 0.04, 3.2, 3.6, 0.1, 0x7e8b94); k.box(x, y + 4.0, zf + 0.1, 3.3, 0.14, 0.14, 0xffb02e, { glow: true });
    k.box(x, y + 1.1, zf + 0.15, 2.4, 0.4, 0.02, lit ? 0xffb02e : 0x4a525a, { glow: lit });
    if (k.rng() < 0.55) k.inst(logistics ? 'truck' : 'van', x, y + 0.0, zf + (logistics ? 8.5 : 5.2), Math.PI);
  }
  k.sign(logistics ? 'logi' : 'hub', 0, y + hgt - 4.0, zf + 0.12, Math.min(8, bw * 0.3), 2.0);
  const yz = zf + 6;
  if (!logistics) { for (let i = 0, nv = Math.min(8, Math.floor((w - 4) / 3.3)); i < nv; i++) if (k.rng() < 0.8) k.inst('van', -(nv - 1) * 1.65 + i * 3.3, y, Math.min(yz + 4.2, d / 2 - 3.5), (k.rng() < 0.5 ? 0 : Math.PI)); }
  else for (let i = 0; i < 5; i++) { const x = -bw / 2 + 4 + i * 7; for (let s = 0; s < 1 + (i % 3); s++) k.inst('container', x, y + s * 2.6, Math.min(yz + 4, d / 2 - 4), Math.PI / 2 + 0 , null); }
}
// logistics hub drawn onto an existing warehouse lot: yard strip along the front edge
export function logisticsYard(k, L) {
  const { w, d } = L, z = d / 2 - 3.4, n = Math.floor((w - 8) / 7.5);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 5 + i * 7.5;
    if (i < n * 0.6) { const st = 1 + Math.floor(k.rng() * 3); for (let s = 0; s < st; s++) k.inst('container', x, 0.14 + s * 2.6, z, Math.PI / 2); }
    else if (i % 2 === 0) k.inst('truck', x + 3, 0.14, z + 0.2, Math.PI / 2);
  }
  pylonSign(k, 'logi', w / 2 - 3, d / 2 - 1.4, 7, 4.2, 2.1);
}

// ------------------------------------------------------------------ 11 waste transfer station
export function wasteStation(k, L) {
  const { w, d } = L; slab(k, L, 0xaaa7a0);
  const bw = Math.min(14, w - 8), bd = Math.min(9, d * 0.5), bz = -d / 2 + 2.5 + bd / 2, y = L.free ? B : 0.14;
  k.box(-w / 2 + 3 + bw / 2, y, bz, bw, 5.4, bd, 0xb3b0a8); k.box(-w / 2 + 3 + bw / 2, y + 5.4, bz, bw + 0.6, 0.3, bd + 0.6, 0x5f6368);
  const dx = -w / 2 + 3 + bw / 2, zf = bz + bd / 2;
  k.box(dx, y, zf + 0.04, 4.2, 4.0, 0.1, 0x7a8791); k.box(dx, y + 3.6, zf + 0.1, 4.4, 0.5, 0.12, 0x4a4f54);
  for (let i = 0; i < 6; i++) k.box(dx, y + 0.5 + i * 0.6, zf + 0.1, 4.0, 0.04, 0.03, 0x606b74);
  k.box(dx + bw / 2 - 1.2, y + 5.7, bz, 0.9, 3.0, 0.9, 0x8d9094); k.cyl(dx - bw / 2 + 1.5, y + 5.7, bz, 0.5, 2.6, 0x8d9094);
  k.box(dx - bw / 2 + 0.05, y + 3.0, zf + 0.02, 0.1, 0.4, 0.04, 0x5f6368);
  k.sign('waste', dx, y + 4.15, zf + 0.15, 5.0, 1.25);
  // truck bay
  const bx = dx + bw / 2 + 5.5; canopy(k, bx, bz + 1.5, 9, bd + 3, 4.4, 0xcdd0d2, 0x3c6e47);
  k.box(bx, y, bz - bd / 2 + 0.2, 8.6, 3.0, 0.3, 0xa7a49c);
  k.inst('sweeper', bx, y, bz + 1.5, 0, 0xf2f2f0);
  for (let i = 0; i < 4; i++) k.inst('bin', dx - 3.6 + i * 2.5 + (i > 1 ? 0.5 : 0), y, zf + 3.2 + (i % 2) * 0.2, k.rng() * 0.3 - 0.15);
}

// ------------------------------------------------------------------ 12 cleaning depot
export function cleaningDepot(k, L) {
  const { w, d } = L; slab(k, L, 0xaaa7a0);
  const bw = Math.min(22, w - 4), bd = Math.min(8, d * 0.4), bz = -d / 2 + 2.3 + bd / 2, y = L.free ? B : 0.14, zf = bz + bd / 2, nd = Math.max(3, Math.min(5, Math.floor(bw / 4.4)));
  k.box(0, y, bz, bw, 6.2, bd, 0xe6e8e4); k.box(0, y + 5.1, zf + 0.04, bw, 0.9, 0.06, 0x2e7d4f); k.box(0, y + 6.2, bz, bw + 0.6, 0.3, bd + 0.6, 0x8d9094);
  for (let i = 0; i < nd; i++) {
    const x = -(nd - 1) * 2.2 + i * 4.4, open = i < 2 && k.rng() < 0.5;
    k.box(x, y, zf + 0.04, 3.6, 4.1, 0.1, open ? 0x2b3036 : 0xcdd2d6);
    if (!open) for (let r = 0; r < 5; r++) k.box(x, y + 0.5 + r * 0.7, zf + 0.1, 3.5, 0.03, 0.03, 0x8e969c);
    k.box(x, y + 4.15, zf + 0.12, 3.3, 0.14, 0.1, 0xfff0c0, { glow: true });
    k.inst('sweeper', x, y, zf + 5.0 + (i % 2) * 5.5, Math.PI + (k.rng() - 0.5) * 0.06, i % 2 ? 0x2f8a52 : 0xf2f2f0);
  }
  k.sign('clean', 0, y + 5.1, zf + 0.12, 5.2, 1.0);
}
