export const PAD = 0.14, ASPH = 0.17, PAINT = 0.2;
export const C = { asph: 0x3b3d41, conc: 0xc6c2b8, paving: 0xd6d1c5, white: 0xf3f1ea, grey: 0x9a9c9f, dgrey: 0x5a5d62, roof: 0x8d9094 };

export function pad(k, L, hex, inset = 0) { k.flat(0, 0, L.w - inset * 2, L.d - inset * 2, PAD, hex); }

export function fence(k, x1, z1, x2, z2, hex = 0x6e7d76, h = 1.7) {
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  if (len < 0.5) return;
  const ry = Math.atan2(-dz, dx), cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  k.box(cx, PAD + h * 0.95, cz, len, 0.07, 0.06, hex, ry);
  k.box(cx, PAD + h * 0.45, cz, len, 0.05, 0.05, hex, ry);
  const n = Math.max(1, Math.round(len / 6));
  for (let i = 0; i <= n; i++) k.box(x1 + dx * i / n, PAD, z1 + dz * i / n, 0.1, h, 0.1, hex);
}
export function fenceRect(k, x0, z0, x1, z1, gap = 0, hex, h) {
  const gx = gap / 2;
  fence(k, x0, z0, x1, z0, hex, h); fence(k, x0, z0, x0, z1, hex, h); fence(k, x1, z0, x1, z1, hex, h);
  if (gap) { fence(k, x0, z1, -gx, z1, hex, h); fence(k, gx, z1, x1, z1, hex, h); } else fence(k, x0, z1, x1, z1, hex, h);
}
export function treeRow(k, x1, z1, x2, z2, sp = 7, s = 1) {
  const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.floor(len / sp));
  for (let i = 0; i <= n; i++) {
    const t = i / n; k.tree(x1 + (x2 - x1) * t + (k.rng() - 0.5) * 1.5, z1 + (z2 - z1) * t + (k.rng() - 0.5) * 1.5, s * (0.8 + k.rng() * 0.5));
  }
}
export function treeRect(k, x0, z0, x1, z1, sp = 7, s = 1) {
  treeRow(k, x0, z0, x1, z0, sp, s); treeRow(k, x0, z1, x1, z1, sp, s);
  treeRow(k, x0, z0 + sp, x0, z1 - sp, sp, s); treeRow(k, x1, z0 + sp, x1, z1 - sp, sp, s);
}
// parking bays: cols x rows, first bay centre (x0,z0). Lines + cars. facing: 0 (+z) or PI
export function bays(k, x0, z0, cols, rows, dx = 2.5, dz = 5.2, fill = 0.7, rowGap = 0, o = {}) {
  const asph = o.asph !== false; const B = o.base || 0;
  const wx = (cols) * dx, wz = rows * dz + (rows - 1) * rowGap;
  if (asph) k.flat(x0 + (cols - 1) * dx / 2, z0 + (rows - 1) * (dz + rowGap) / 2, wx + (o.margin ?? 0), wz + (o.margin ?? 0), ASPH + B, C.asph);
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * (dz + rowGap);
    for (let c = 0; c <= cols; c++) k.flat(x0 + (c - 0.5) * dx, z, 0.12, dz - 0.3, PAINT + B, 0xf2f2f2);
    k.flat(x0 + (cols - 1) * dx / 2, z - dz / 2 + 0.06, wx, 0.12, PAINT + B, 0xf2f2f2);
    for (let c = 0; c < cols; c++) if (k.rng() < fill) {
      const flip = o.flip ?? (r % 2 === 1);
      k.car(x0 + c * dx + (k.rng() - 0.5) * 0.2, z + (k.rng() - 0.5) * 0.4, flip ? Math.PI : 0, null, 'car', (o.y ?? 0.18) + B);
    }
  }
}
export function flagPole(k, x, z, h = 14, hex = 0xf0f0f0, flag = 0xffffff, red = true) {
  k.cyl(x, PAD, z, 0.12, h, hex, 6);
  k.box(x + 1.1, PAD + h - 2.2, z, 2.0, 1.4, 0.04, flag);
  if (red) k.box(x + 1.1, PAD + h - 1.85, z, 0.7, 0.7, 0.07, 0xc4161c);
}
export function lamp(k, x, z, h = 6) { k.cyl(x, PAD, z, 0.08, h, 0x555a60, 5); k.box(x, PAD + h, z, 0.9, 0.12, 0.3, 0x555a60); }
/** low garden / plaza lamp (shared model, glows at night); tall functional poles stay `lamp` */
export function gardenLamp(k, x, z, h = 4) { k.prop('lampPark', x, z, { y: PAD, h }); }
export function nameParts(name) { const i = name.indexOf(' '); return i < 0 ? [name, ''] : [name.slice(0, i), name.slice(i + 1)]; }
export const AC = (k, x, y, z, s = 1) => { k.box(x, y, z, 1.6 * s, 1.0 * s, 1.0 * s, 0xb4b8bc); k.cyl(x + 0.4 * s, y + s, z, 0.35 * s, 0.1, 0x6a6e72, 8); };

// ---- hollow public buildings (src/hollow/city/public.js): the landmark keeps the grounds; the main mass is the walk-in shell ----
/** run fn with collision recording off (rooftop details of a hollow building must not become invisible walls inside it) */
export function noRec(k, fn) { const r = k.rec; k.rec = null; try { fn(); } finally { k.rec = r; } }
/** far proxy of a hollow building's mass: a facade box with the shell's footprint / height / colours (hidden by the hollow framework while the shell is live) */
export function hollowMass(k, L) {
  const H = L.hollow, c = H.cfg;
  k.beginProxy();
  k.fbox(c.face, 0, H.yb, H.zc, c.W - 1, c.D - 1, c.levels, H.S, c.wall, c.roof);
  k.endProxy(H.tile);
}
