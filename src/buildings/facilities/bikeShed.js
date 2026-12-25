// Shed for bicycles and electric scooters: curved roof on steel frames, hoop racks, charging points. Local frame: +z is the open front.
// The two-wheelers are parked vehicles (src/traffic/parkedVehicles.js): the player can ride off on each of them.
const STEEL = 0x8f979d, DARK = 0x3a4046, BLUE = 0x2a74c8, PANEL = 0xbfd3dd, LAMP = 0xfff3d8, LED = [0x55ff99, 0x55ff99, 0xffd24a], PITCH = 0.82;

export function bikeShed(k, L) {
  const { w, d } = L, y = 0.12, len = w - 0.8, zb = -d / 2 + 0.35, zf = d / 2 - 0.75;
  if (L.free) k.box(0, 0, 0, w, y, d, 0xb9bab6);
  k.box(0, y, -0.45, len, 0.02, 2.5, 0x5f7f96); k.box(0, y, 0.85, len, 0.025, 0.1, 0xf0efe9);                // parking strip, front line
  // roof: an arch rising towards the front, one frame every ~3 m
  const N = 7, roof = (t) => [zb - 0.25 + (zf - zb + 0.75) * t, 2.35 + 0.62 * Math.sin(Math.PI * (0.12 + 0.62 * t))], frames = Math.max(2, Math.round(len / 3));
  for (let i = 0; i < N; i++) {
    const [z0, h0] = roof(i / N), [z1, h1] = roof((i + 1) / N), l = Math.hypot(z1 - z0, h1 - h0) + 0.02, rx = -Math.atan2(h1 - h0, z1 - z0), zc = (z0 + z1) / 2, hc = (h0 + h1) / 2;
    k.box(0, y + hc, zc, len + 0.5, 0.05, l, i % 2 ? PANEL : 0xcddde5, { rx });
    for (let f = 0; f <= frames; f++) k.box(-len / 2 + len * f / frames, y + hc - 0.09, zc, 0.09, 0.09, l, STEEL, { rx });
  }
  const [ze, he] = roof(1); k.box(0, y + he - 0.12, ze, len + 0.5, 0.2, 0.06, BLUE);
  for (let f = 0; f <= frames; f++) {
    const x = -len / 2 + len * f / frames, h = roof(0.12)[1] - 0.05; k.box(x, y, zb, 0.1, h, 0.1, STEEL); k.box(x, y, zb, 0.26, 0.04, 0.26, DARK); k.solid(x, 0, zb, 0.2, 2.4, 0.2);
    const t = 1 / N * 3, [bz, bh] = roof(t), a = Math.atan2(bh - 0.1 - 1.75, bz - zb); k.box(x, y + (1.75 + bh - 0.1) / 2, (zb + bz) / 2, 0.06, 0.06, Math.hypot(bh - 1.85, bz - zb), STEEL, { rx: -a });      // brace
  }
  // back wall: slatted lower part, charging rail with sockets above
  for (const h of [0.25, 0.5, 0.75]) k.box(0, y + h, zb - 0.02, len, 0.14, 0.04, 0xd6dcdf);
  k.box(0, y + 1.12, zb + 0.06, len - 0.2, 0.1, 0.08, 0x6b747b); k.solid(0, 0, zb, len, 1.3, 0.16);
  { const [lz, lh] = roof(0.5); k.box(0, y + lh - 0.17, lz, len - 0.3, 0.05, 0.16, LAMP, { glow: true }); }      // light strip under the frames
  // racks: one hoop between two places
  const n = Math.floor((len - 1.6) / PITCH), x0 = -len / 2 + 0.55, z = -0.42;
  for (let c = 0; c <= n; c++) {
    const x = x0 + c * PITCH; for (const s of [-0.38, 0.38]) k.box(x, y, z - 0.35 + s, 0.05, 0.72, 0.05, STEEL); k.box(x, y + 0.72, z - 0.35, 0.05, 0.05, 0.81, STEEL); k.box(x, y + 0.36, z - 0.35, 0.04, 0.04, 0.76, STEEL);
  }
  for (let c = 0; c < n; c++) {
    const x = x0 + (c + 0.5) * PITCH, q = k.rng(), r = k.rng(), kind = q < 0.55 ? 'scooter' : q < 0.8 ? 'ebike' : 'bike', used = r < 0.76;
    k.box(x, y + 1.16, zb + 0.13, 0.13, 0.12, 0.04, 0xe9edef); k.box(x, y + 1.25, zb + 0.15, 0.05, 0.03, 0.03, used && kind !== 'bike' ? LED[c % 3] : 0x4a90ff, { glow: true });
    if (!used) continue;
    k.inst(kind, x + (r - 0.38) * 0.08, y + 0.02, z + (q - 0.5) * 0.12, r < 0.62 ? Math.PI : 0);
    if (kind !== 'bike' && r < 0.45) k.box(x + 0.06, y + 0.72, zb + 0.36, 0.025, 0.5, 0.025, 0x202225, { rx: 0.5 });      // charging lead
  }
  // cabinet with the payment screen, extinguisher
  const cx = len / 2 - 0.42; k.box(cx, y, zb + 0.32, 0.62, 1.75, 0.42, 0xeef1f1); k.box(cx, y + 1.75, zb + 0.32, 0.66, 0.06, 0.46, BLUE); k.box(cx, y + 1.12, zb + 0.54, 0.4, 0.3, 0.02, 0x66d6ff, { glow: true });
  k.box(cx, y + 0.6, zb + 0.54, 0.3, 0.12, 0.02, DARK); k.solid(cx, 0, zb + 0.32, 0.62, 1.8, 0.42); k.cyl(cx, y, zb + 0.72, 0.08, 0.5, 0xc4231c);
  k.sign('ebike', 0, y + he + 0.1, ze - 0.05, 2.4, 0.95);
}
