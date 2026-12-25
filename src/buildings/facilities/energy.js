// Filling stations, car battery-swap stations, charging bays, scooter battery cabinets. Local frame: +z = street side, y 0 = ground, lots are paved to G.
// L.drive(x, halfWidth) paints a driveway from the lot to the kerb and keeps it free; k.prop() places detailed props (stationProps.js).
const G = 0.2, ASPH = 0x3b3d41, CONC = 0xc3c0b7, WHITE = 0xf3f3ef, LINE = 0xf2f2f0, STEEL = 0x9aa2a8, DARK = 0x2c3137, ORANGE = 0xf07a1a, NAVY = 0x17325c, TEAL = 0x12806a, GREEN = 0x2f7f5c;
const GOODS = [0xd8433b, 0xf0b429, 0x3a8fd0, 0x45a35c, 0xf2efe6, 0xe87f3a, 0x8a5fb0, 0x5fc0c8], LIT = 0xfff4da;

const pave = (k, w, d) => { k.box(0, 0.14, 0, w, G - 0.14, d, ASPH); k.solid(0, 0, 0, w, G, d, 'floor'); };
const post = (k, x, z, h, s = 0.24, y = 0) => { k.box(x, y, z, s, h, s, WHITE); k.solid(x, 0, z, s + 0.06, h, s + 0.06); };
function hedge(k, x0, x1, z) {
  if (x1 - x0 < 1.5) return; k.box((x0 + x1) / 2, 0.14, z, x1 - x0, 0.26, 1.1, CONC); k.solid((x0 + x1) / 2, 0, z, x1 - x0, 0.7, 1.1);
  for (let x = x0 + 0.7; x < x1 - 0.4; x += 1.25) { const [a, b] = k.world(x, z); k.assets?.add('bushSmall', a, k.y0 + 0.36, b, { ry: k.rng() * 6, h: 0.75 + k.rng() * 0.2, tint: k.rng() < 0.5 ? 0x5f8f45 : 0x6f9c4e, solid: false }); }
}
function bollard(k, x, z) { k.cyl(x, G, z, 0.09, 0.85, 0xf2c230); k.cyl(x, G + 0.5, z, 0.095, 0.14, DARK); k.solid(x, 0, z, 0.24, 1, 0.24); }
/** paved lot with two driveways and a hedge between them */
function forecourt(k, L) {
  const { w, d } = L, dx = w / 2 - 6.5; pave(k, w - 0.8, d - 0.8);
  L.drive(-dx, 3.8); L.drive(dx, 3.8); hedge(k, -dx + 5, dx - 5, d / 2 - 1.1);
  for (const s of [-1, 1]) { const x = s * (w / 2 - 1), z = -d / 2 + 1; k.cyl(x, G, z, 0.09, 6.4, 0x555a60); k.box(x - s * 0.8, G + 6.4, z + 0.4, 1.8, 0.1, 0.3, 0x555a60); k.box(x - s * 1.4, G + 6.34, z + 0.4, 0.6, 0.06, 0.26, LIT, { glow: true }); }
}
/** double-sided shelf along x with goods */
function gondola(k, x, z, len) {
  k.box(x, G, z, len, 0.14, 0.9, 0x8d9298, { glow: true }); k.box(x, G, z, len, 1.45, 0.06, 0xb9bcbd, { glow: true });
  for (let r = 0; r < 3; r++) for (const s of [-1, 1]) {
    const y = G + 0.16 + r * 0.44; k.box(x, y, z + s * 0.24, len, 0.03, 0.4, 0xa8adb0, { glow: true });
    for (let u = -len / 2 + 0.14; u < len / 2 - 0.1; u += 0.27) { const q = k.rng(); if (q > 0.08) k.box(x + u, y + 0.03, z + s * 0.24, 0.2, 0.16 + 0.18 * q, 0.26, GOODS[Math.floor(q * 97) % 8], { glow: true }); }
  }
  k.solid(x, 0, z, len, 1.6, 0.9);
}
/** walk-in shop: glass front on +z with an open double door */
function shop(k, x, z, w, d, sign) {
  const h = 3.3, zf = z + d / 2, zb = z - d / 2, door = x + w * 0.18, wall = 0xeceae3;
  k.box(x, 0.14, z, w, 0.08, d, 0xcfcac0); k.box(x, G + 0.03, z, w - 0.3, 0.01, d - 0.3, 0xb7b2a6, { glow: true });
  for (const s of [-1, 1]) { k.box(x + s * (w / 2 - 0.1), 0.14, z, 0.2, h, d, wall); k.box(x + s * (w / 2 - 0.22), G, z, 0.03, h - 0.1, d - 0.4, 0xd2cbbb, { glow: true }); k.solid(x + s * (w / 2 - 0.1), 0, z, 0.24, h, d, 'wall'); }
  k.box(x, 0.14, zb + 0.1, w, h, 0.2, wall); k.solid(x, 0, zb + 0.1, w, h, 0.24, 'wall');
  k.box(x, 0.14 + h, z, w + 0.6, 0.3, d + 0.6, 0xb8bab8); k.box(x, h + 0.1, z, w - 0.4, 0.03, d - 0.4, 0xe9e4d6, { glow: true });
  for (let i = 0; i < 3; i++) k.box(x, h + 0.04, zb + d * (i + 0.5) / 3, w - 1.6, 0.05, 0.18, 0xffffff, { glow: true });
  k.box(x, h - 0.15, zf + 0.35, w + 0.6, 0.95, 0.5, ORANGE); k.box(x, h - 0.2, zf + 0.35, w + 0.6, 0.08, 0.52, NAVY); k.sign(sign, x, h - 0.02, zf + 0.64, Math.min(w * 0.7, 7), 0.72);
  // glass front
  const dl = door - 1.1, dr = door + 1.1;
  for (const [a, b] of [[x - w / 2 + 0.2, dl], [dr, x + w / 2 - 0.2]]) {
    const c = (a + b) / 2, l = b - a; k.pane(c, G + 0.1, zf - 0.1, l, h - 0.45, 0.04); k.box(c, G, zf - 0.1, l, 0.12, 0.1, DARK); k.box(c, h - 0.2, zf - 0.1, l, 0.08, 0.1, DARK); k.solid(c, 0, zf - 0.1, l, h, 0.14, 'wall');
    const n = Math.max(1, Math.round(l / 2)); for (let i = 0; i <= n; i++) k.box(a + l * i / n, G, zf - 0.1, 0.07, h - 0.4, 0.1, DARK);
  }
  k.box(door, h - 0.6, zf - 0.1, 2.2, 0.42, 0.1, DARK); for (const s of [-1, 1]) k.pane(door + s * 1.55, G + 0.05, zf - 0.2, 1, 2.45, 0.04);      // door leaves slid open
  // drinks along the back wall
  const fw = w * 0.62, fx = x - w / 2 + 0.4 + fw / 2; k.box(fx, G, zb + 0.5, fw, 2.2, 0.6, DARK); k.box(fx, G + 0.2, zb + 0.78, fw - 0.1, 1.85, 0.06, 0xdfeef2, { glow: true }); k.solid(fx, 0, zb + 0.5, fw, 2.2, 0.64);
  for (let r = 0; r < 4; r++) for (let u = -fw / 2 + 0.2; u < fw / 2 - 0.1; u += 0.2) k.box(fx + u, G + 0.27 + r * 0.45, zb + 0.83, 0.11, 0.3, 0.06, GOODS[Math.floor(k.rng() * 8)], { glow: true });
  for (let i = 0; i <= Math.round(fw / 0.9); i++) k.box(fx - fw / 2 + fw * i / Math.round(fw / 0.9), G + 0.15, zb + 0.88, 0.05, 1.95, 0.05, 0x7b848a);
  const rows = d > 8 ? 2 : 1; for (let r = 0; r < rows; r++) gondola(k, x - w * 0.16, zb + 2.75 + r * 2.2, w * 0.42);
  // counter with till, coffee corner behind it
  const cx = x + w / 2 - 2.1, cz = zb + 2.3; k.box(cx, G, cz, 0.7, 1, 2.6, 0x9a6b42, { glow: true }); k.box(cx, G + 1, cz, 0.8, 0.05, 2.7, 0xdedad0, { glow: true }); k.solid(cx, 0, cz, 0.8, 1.2, 2.7);
  k.box(cx, G + 1.05, cz + 0.6, 0.34, 0.1, 0.4, DARK); k.box(cx + 0.05, G + 1.15, cz + 0.6, 0.05, 0.28, 0.4, 0x66d6ff, { glow: true }); k.box(cx, G + 1.05, cz - 0.6, 0.35, 0.45, 0.5, 0x7d2f2a, { glow: true });
  k.box(x + w / 2 - 0.55, G, cz, 0.5, 2.1, 2.6, 0x7a5a3c, { glow: true }); for (let r = 0; r < 3; r++) for (let u = -1.1; u < 1.2; u += 0.3) k.box(x + w / 2 - 0.82, G + 0.9 + r * 0.38, cz + u, 0.08, 0.26, 0.2, GOODS[Math.floor(k.rng() * 8)], { glow: true });
}
/** row of charging bays; heads at z, cars stand towards dir. xs = first bay centre */
function chargeRow(k, L, x0, n, pitch, z, dir, { paint = true, cars = 0 } = {}) {
  for (let i = 0; i < n; i++) {
    const x = x0 + i * pitch; k.box(x, G, z + dir * 2.6, pitch - 0.14, 0.04, 5, i % 2 ? GREEN : 0x38906a);
    L.serve('charge', x, z + dir * 3, 1.5); k.box(x, G, z + dir * 0.75, 1.7, 0.11, 0.16, 0xf2c230);
    if (paint) k.box(x - pitch / 2, G, z + dir * 2.6, 0.1, 0.07, 5, LINE);
    if (i % 2 === 0) { const cx = x + (i + 1 < n ? pitch / 2 : 0); k.prop('charger', cx, G, z + dir * 0.12, dir > 0 ? 0 : Math.PI); k.solid(cx, 0, z + dir * 0.12, 0.5, 2, 0.5); }
    if (cars && k.rng() < cars) k.inst('car', x, G + 0.02, z + dir * 3.2, dir > 0 ? 0 : Math.PI);
  }
  if (paint) k.box(x0 + (n - 0.5) * pitch, G, z + dir * 2.6, 0.1, 0.07, 5, LINE);
}
/** roof of solar panels on a line of posts at z; sides: +1 / -1 the bays it covers */
function solarRoof(k, xc, len, z, sides) {
  const n = Math.max(2, Math.round(len / 5.2)), H = 3.1, tilt = 0.13, D = 5.3;
  for (let i = 0; i < n; i++) { const x = xc - len / 2 + len * (i + 0.5) / n; post(k, x, z, H, 0.22, G); for (const s of sides) k.box(x, H + 0.16, z + s * D / 2, 0.14, 0.18, D, STEEL, { rx: -s * tilt }); }
  for (const s of sides) {
    const zc = z + s * D / 2, y = H + 0.38; k.box(xc, y, zc, len, 0.07, D, 0xd5dadc, { rx: -s * tilt }); k.box(xc, y - 0.04, zc, len - 0.2, 0.03, D - 0.2, 0x7c7c74, { glow: true, rx: -s * tilt });
    const m = Math.round(len / 1.7); for (let i = 0; i < m; i++) for (const q of [-1, 1]) k.box(xc - len / 2 + len * (i + 0.5) / m, y + 0.075 - q * s * tilt * -D / 4, zc + q * D / 4, len / m - 0.08, 0.03, D / 2 - 0.1, 0x14284a, { rx: -s * tilt });
    k.box(xc, H + 0.2, z + s * D * 0.36, len - 0.6, 0.05, 0.14, LIT, { glow: true });
  }
}
function powerCabinet(k, x, z, n = 2) {
  for (let i = 0; i < n; i++) { const a = x + i * 1.5; k.box(a, G - 0.06, z, 1.4, 0.14, 1.1, CONC); k.box(a, G + 0.08, z, 1.3, 1.9, 0.9, 0xe7eaea); k.box(a, G + 1.98, z, 1.36, 0.06, 0.96, TEAL); for (let q = 0; q < 5; q++) k.box(a, G + 0.5 + q * 0.14, z + 0.46, 0.9, 0.05, 0.02, 0x8b9498); k.box(a + 0.4, G + 1.55, z + 0.46, 0.1, 0.06, 0.02, 0x55ff99, { glow: true }); }
  k.solid(x + (n - 1) * 0.75, 0, z, n * 1.5, 2.2, 1);
}

export function fuelStation(k, L) {
  const { w, d } = L, big = w > 60, np = big ? 3 : 2, rows = d > 34 ? 3 : 2, gap = 6.6; forecourt(k, L);
  const sw = big ? 17 : 13, sd = big ? 9 : 7; shop(k, -w / 2 + sw / 2 + 1.6, -d / 2 + sd / 2 + 1, sw, sd, 'oilshop');
  const cw = np * 7.4 + 4.4, cd = rows * gap + 1.6, cx = big ? 0 : 3.5, cz = Math.min(d / 2 - 4.5 - cd / 2, big ? 3 : 2.6), H = 5.5;
  k.box(cx, H, cz, cw, 0.95, cd, WHITE); k.box(cx, H + 0.28, cz, cw + 0.08, 0.34, cd + 0.08, ORANGE); k.box(cx, H + 0.1, cz, cw + 0.06, 0.1, cd + 0.06, NAVY); k.box(cx, H - 0.02, cz, cw - 0.3, 0.02, cd - 0.3, 0x8f8f86, { glow: true });
  k.sign('oil', cx - cw / 2 + 4, H + 0.06, cz + cd / 2 + 0.08, 6, 0.84); k.sign('oil', cx, H + 0.06, cz - cd / 2 - 0.08, 6, 0.84);
  for (let r = 0; r < rows; r++) {
    const z = cz + (r - (rows - 1) / 2) * gap, len = np * 7.4 - 2; k.box(cx, G, z, len, 0.18, 1.3, 0xb5b2a9); k.solid(cx, 0, z, len, G + 0.18, 1.3, 'floor');
    for (const s of [-1, 1]) { for (let q = 0; q < 3; q++) k.box(cx + s * (len / 2 - 0.12 - q * 0.24), G + 0.01, z, 0.24, 0.18, 1.32, q % 2 ? DARK : 0xf2c230); bollard(k, cx + s * (len / 2 + 0.35), z); }
    for (let p = 0; p < np; p++) {
      const x = cx + (p - (np - 1) / 2) * 7.4; for (const s of [-1, 1]) { k.prop('pump', x, G + 0.18, z + s * 0.29, s > 0 ? 0 : Math.PI); L.serve('fuel', x, z + s * 2, 2.4); } k.solid(x, 0, z, 1.5, 2.3, 1.25);
      k.sign('n' + (r * np + p + 1), x, G + 2.3, z, 0.62, 0.42); k.cyl(x, G + 2.1, z, 0.03, 0.25, STEEL);
      for (const s of [-1, 1]) k.box(x, H - 0.05, z + s * gap * 0.26, 1.7, 0.05, 0.9, LIT, { glow: true });
      if (p) { post(k, x - 3.7, z, H, 0.42, G); k.box(x - 3.2, G + 0.18, z, 0.34, 0.75, 0.34, 0x4b6b57); k.cyl(x - 4.2, G + 0.18, z, 0.09, 0.55, 0xc4231c); }
      if (k.rng() < 0.42) k.inst('car', x + 0.2, G + 0.02, z + (k.rng() < 0.5 ? -1.95 : 1.95), Math.PI / 2 * (k.rng() < 0.5 ? 1 : -1));
    }
  }
  // price tower at the kerb
  const px = w / 2 - 13, pz = d / 2 - 1.1; k.box(px, 0.3, pz, 2.5, 6.4, 0.5, 0xe9ebea); k.box(px - 1.32, 0.3, pz, 0.16, 6.6, 0.56, ORANGE); k.sign('oilp', px, 5.3, pz + 0.28, 2.3, 1.15); k.sign('oilp', px, 5.3, pz - 0.28, 2.3, 1.15); k.sign('price', px, 1.7, pz + 0.28, 2.3, 3.4); k.sign('price', px, 1.7, pz - 0.28, 2.3, 3.4); k.solid(px, 0, pz, 2.7, 6, 0.6);
  // tank lids, vents, air and water, drinks
  for (let i = 0; i < 3; i++) { k.cyl(w / 2 - 6 + i * 1.6, G, -d / 2 + 9.5, 0.45, 0.035, 0x8d9296); k.cyl(w / 2 - 2.2 - i * 0.4, G, -d / 2 + 1.2, 0.05, 4.4, STEEL); }
  k.box(w / 2 - 1.6, G, 1, 0.5, 1.35, 0.5, 0x2a74c8); k.sign('air', w / 2 - 1.6, G + 1.4, 1, 0.9, 0.45, Math.PI / 2); k.solid(w / 2 - 1.6, 0, 1, 0.5, 1.8, 0.5);
  const vx = -w / 2 + sw + 2.6; for (let i = 0; i < 2; i++) { k.prop('vending', vx + i * 1.2, G, -d / 2 + 1.6, 0); } k.solid(vx + 0.6, 0, -d / 2 + 1.6, 2.4, 2, 1.1);
  if (big) carWash(k, w / 2 - 5, -2, 13);
  // bays next to the shop
  const bx = vx + 4, nb = Math.min(big ? 8 : 5, Math.floor(((big ? w / 2 - 10 : w / 2 - 9) - bx) / 2.6)); for (let i = 0; i <= nb; i++) k.box(bx + i * 2.6 - 1.3, G, -d / 2 + 3.6, 0.1, 0.035, 5, LINE);
  for (let i = 0; i < nb; i++) if (k.rng() < 0.4) k.inst('car', bx + i * 2.6, G + 0.02, -d / 2 + 3.7, 0);
  L.light(cx, cz, cw * 1.7, cd * 1.9); L.light(-w / 2 + sw / 2 + 1.6, -d / 2 + sd + 2.5, sw * 1.4, 7);
}
/** drive-through wash along z */
function carWash(k, x, z, len) {
  const W = 5.4, H = 4; for (const s of [-1, 1]) { k.box(x + s * (W / 2), G, z, 0.25, H, len, 0xe4e8ea); k.box(x + s * (W / 2 - 0.14), G + 0.3, z, 0.03, H - 0.6, len - 0.4, 0x8fc4dd, { glow: true }); k.solid(x + s * W / 2, 0, z, 0.3, H, len, 'wall'); }
  k.box(x, G + H, z, W + 0.6, 0.35, len + 0.5, NAVY); k.box(x, G + H - 0.06, z, 0.25, 0.05, len - 1, LIT, { glow: true });
  for (const f of [-1, 1]) { k.box(x, G + H - 0.6, z + f * (len / 2 + 0.12), W + 0.3, 0.95, 0.12, 0x2a9bd0); k.sign('wash', x, G + H - 0.52, z + f * (len / 2 + 0.22), 3.4, 0.8); }
  for (const q of [-0.22, 0.2]) { for (const s of [-1, 1]) { k.cyl(x + s * 1.9, G + 0.1, z + q * len, 0.42, 2.5, 0x2f6fd0); k.cyl(x + s * 1.9, G + 0.9, z + q * len, 0.44, 0.5, 0xf07a1a); } k.box(x, G + 3.15, z + q * len, W - 0.7, 0.55, 0.55, 0x2f6fd0); }
}

export function evSwap(k, L) {
  const { w, d } = L, big = w > 60, houses = big ? 2 : 1, W = 7.4, D = 6.6, H = 4; forecourt(k, L);
  for (let i = 0; i < houses; i++) {
    const x = -w / 2 + 6.5 + i * 9.5, z = -d / 2 + D / 2 + 1, zf = z + D / 2;      // garage the car reverses into; robots change the battery from below
    for (const s of [-1, 1]) { k.box(x + s * (W / 2 - 0.85), G, z, 1.7, H, D, WHITE); k.solid(x + s * (W / 2 - 0.85), 0, z, 1.7, H, D, 'wall'); k.box(x + s * (W / 2 - 1.72), G + 0.2, z, 0.03, 2.6, D - 0.4, 0x9fc9c0, { glow: true }); }
    k.box(x, G, z - D / 2 + 0.2, W, H, 0.4, WHITE); k.solid(x, 0, z - D / 2 + 0.2, W, H, 0.4, 'wall'); k.box(x, G + 3, z, W, H - 3, D, WHITE); k.box(x, G + H, z, W + 0.3, 0.25, D + 0.3, 0xc9d0d2);
    L.serve('swap', x, z + 0.4, 1.8); k.box(x, G + 2.96, z, 3.6, 0.03, D - 0.6, 0xdff5ee, { glow: true }); k.box(x, G, z + 0.2, 3.4, 0.05, D - 0.8, 0x565d63); for (const s of [-1, 1]) k.box(x + s * 0.85, G + 0.05, z + 0.2, 0.35, 0.05, D - 1.2, 0xf2c230);
    for (let r = 0; r < 4; r++) for (const s of [-1, 0, 1]) { k.box(x + s * 1.1, G + 0.4 + r * 0.6, z - D / 2 + 0.44, 0.95, 0.46, 0.06, 0x2a3138); k.box(x + s * 1.1 + 0.3, G + 0.55 + r * 0.6, z - D / 2 + 0.48, 0.12, 0.06, 0.03, k.rng() < 0.7 ? 0x55ff99 : 0xffd24a, { glow: true }); }
    k.box(x, G + 3, zf + 0.03, W, 0.12, 0.06, TEAL); for (const s of [-1, 1]) k.box(x + s * 1.86, G, zf + 0.03, 0.12, 3, 0.05, 0x55f0c0, { glow: true });
    k.sign('evswap', x, G + 3.14, zf + 0.08, 3.6, 0.8); k.box(x + 2.8, G + 1.2, zf + 0.04, 0.6, 0.8, 0.05, 0x66d6ff, { glow: true });
    for (const s of [-1, 1]) k.box(x + s * 1.7, G, zf + 2.8, 0.12, 0.035, 5.4, LINE); if (i) k.inst('car', x, G + 0.06, z + 0.4, 0);      // the first one stays free
  }
  const x0 = -w / 2 + 6.5 + houses * 9.5 - 1.2, n = Math.min(12, Math.floor((w / 2 - 4 - x0) / 2.7)), z = -d / 2 + 1.7, xc = x0 + (n - 1) * 1.35;
  chargeRow(k, L, x0, n, 2.7, z, 1, { cars: 0.45 }); solarRoof(k, xc, n * 2.7 + 0.4, z - 0.5, [1]); k.sign('evq', xc, 3.86, z + 4.9, 5, 0.9);
  powerCabinet(k, w / 2 - 2.6, 0.5, 1); const vx = -w / 2 + 2.2; k.prop('vending', vx, G, 2.4, Math.PI / 2); k.solid(vx, 0, 2.4, 1.1, 2, 1.2);
  { const [a, b] = k.world(vx, 5.2); k.assets?.add('bench', a, k.y0 + G, b, { ry: k.rot + Math.PI / 2, s: 1.2, solid: false }); k.solid(vx, 0, 5.2, 0.7, 0.9, 1.9); }
  L.light(xc, z + 3.4, n * 4.2, 13); L.light(-w / 2 + 6.5 + (houses - 1) * 4.75, -d / 2 + D + 3.5, 11 * houses, 9);
}

/** chargers in a public car park (on the bays laid out by src/traffic/parking.js) or on open ground */
export function evCharging(k, L) {
  const { w, d } = L, cap = L.cap || 12;
  if (L.free) {
    k.box(0, 0, 0, w, G - 0.01, d, CONC); k.solid(0, 0, 0, w, G, d, 'floor'); const n = 5; chargeRow(k, L, -5.4, n, 2.7, -d / 2 + 0.9, 1, { cars: 0.55 }); solarRoof(k, 0, 13.9, -d / 2 + 0.45, [1]); k.sign('evq', 0, 3.86, 2.75, 4.2, 0.75); L.light(0, 0.5, 21, 12); return;
  }
  const row = -d / 2 + 13, deep = row + 10.4 <= d / 2 - 9;      // same rule as layoutSurface(): one double row or more
  if (deep) {
    const cols = Math.floor((w - 6) / 2.5), n = Math.min(cols - 2, 2 * Math.round(cap / 3.2)) & ~1, x0 = -(cols - 1) * 1.25 + 2.5, z = row + 5.2, xc = x0 + (n - 1) * 1.25;
    for (const s of [-1, 1]) chargeRow(k, L, x0, n, 2.5, z, s, { paint: false }); solarRoof(k, xc, n * 2.5 + 0.3, z, [-1, 1]);
    for (const s of [-1, 1]) k.sign('evq', xc, 3.86, z + s * 5.3, 4.8, 0.85); powerCabinet(k, x0 + n * 2.5 + 0.4, z, 1); L.light(xc, z, n * 3.6, 19);
  } else {
    const cols = Math.floor((w - 3) / 2.5), n = Math.min(cols - 4, Math.round(cap / 2)) & ~1, x0 = -(n - 1) * 1.25 + ((cols - n) & 1 ? 1.25 : 0), z = -d / 2 + 1.6;
    chargeRow(k, L, x0, n, 2.5, z, 1, { paint: false, cars: 0.45 }); solarRoof(k, x0 + (n - 1) * 1.25, n * 2.5 + 0.3, z - 0.45, [1]); k.sign('evq', x0 + (n - 1) * 1.25, 3.86, z + 4.9, 4.8, 0.85); L.light(x0 + (n - 1) * 1.25, z + 3, n * 3.8, 12);
  }
}

/** cabinet with charged scooter batteries */
export function batterySwap(k, L) {
  const { w, d } = L, y = 0.12, z = -d / 2 + 0.95, cols = 5, cw = cols * 0.82 + 0.5; k.box(0, 0, 0, w, y, d, 0xc4c1b7); k.solid(0, 0, 0, w, y, d, 'floor');
  k.box(0, y, z, cw, 2.15, 0.85, 0x323d49); k.solid(0, 0, z, cw, 2.3, 0.9); k.box(0, y + 2.15, z, cw + 0.05, 0.4, 0.9, ORANGE); k.sign('swap', 0, y + 2.6, z, 2.4, 0.7);
  for (let r = 0; r < 4; r++) for (let c = 0; c < cols; c++) {
    if (r > 1 && c === 2) continue; const x = (c - 2) * 0.82, yy = y + 0.12 + r * 0.5, q = k.rng(); k.box(x, yy, z + 0.43, 0.74, 0.43, 0.03, 0x46535f); k.box(x, yy + 0.16, z + 0.45, 0.2, 0.1, 0.02, 0x1b2127);
    k.box(x + 0.28, yy + 0.32, z + 0.45, 0.07, 0.05, 0.02, q < 0.65 ? 0x55ff99 : q < 0.9 ? 0xffd24a : 0xff5544, { glow: true });
  }
  k.box(0, y + 1.15, z + 0.44, 0.66, 0.85, 0.03, 0x10151a); k.box(0, y + 1.3, z + 0.46, 0.56, 0.62, 0.02, 0x66d6ff, { glow: true });
  for (const s of [-1, 1]) post(k, s * (cw / 2 + 0.1), z + 1.9, 2.75, 0.09); k.box(0, 2.78, z + 0.85, cw + 0.7, 0.08, 2.9, 0xd9dde0); k.box(0, 2.72, z + 0.9, cw - 0.4, 0.05, 0.14, LIT, { glow: true });
  k.box(0, y, z + 2.6, cw, 0.015, 1.9, 0x5f7f96); for (let i = 0; i < 4; i++) if (k.rng() < 0.62) k.inst('scooter', -1.6 + i * 1.05, y + 0.01, z + 2.6, Math.PI);
  L.light(0, 0.5, 9, 8);
}
