import { PAD, ASPH, C, gardenLamp } from './helpers.js';
import { isHollowLrtLandmark } from '../../hollow/samples/lrtStation.js';

// Transit station block landmark (type 'transitStation'): concourse building (lrt 3F, interchange 4F) with canopy,
// sign band, bus loop plaza, bike parking and trees; metro stations get a small glass pavilion instead.
const PAVE = 0xd6d1c5, PLAZA = 0xe9e4d6, TEAL = 0x1e8a92, WHITE = 0xf3f1ea, GLASS = 0x6fb4c4, GLASSL = 0x9fd6e6, CONC = 0xc9c6bd;
const LAWN = [0x7aa84b, 0x73a04a, 0x82ad52];
const WARM = 0xffd890;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));

function toLocal(k, wx, wz) {
  const dx = wx - k.cx, dz = wz - k.cz;
  return [dx * k.cs - dz * k.sn, dx * k.sn + dz * k.cs];
}
function bikeRack(k, x, z, n = 12) {
  k.flat(x, z, n * 1.1 + 2, 6, PAD + 0.04, 0x6e7074);
  k.box(x, PAD + 2.3, z, n * 1.1 + 2.4, 0.2, 6.6, TEAL);
  for (const sx of [-1, 1]) for (const sz of [-3, 3]) k.box(x + sx * (n * 0.55 + 1), PAD, z + sz, 0.2, 2.3, 0.2, 0x777b80, 0, null, 'small');
  for (let i = 0; i < n; i++) {
    k.box(x - n * 0.55 + 0.55 + i * 1.1, PAD + 0.05, z - 1.5, 0.12, 0.95, 1.7, i % 3 ? 0x3a3d42 : 0xb04a3a, 0, null, 'small');
    k.box(x - n * 0.55 + 0.55 + i * 1.1, PAD + 0.05, z + 1.5, 0.12, 0.95, 1.7, i % 4 ? 0x3a3d42 : 0x3a6ab0, 0, null, 'small');
  }
}
function lawnTree(k, x, z, s = 1.1) { k.tree(x, z, s, null, PAD + 0.04); }
function gate(k, e, doorX, doorZ, inside) {
  // street-side entrance marker at the lot edge: small canopy + warm light, and a walkway to the door
  const [gx, gz] = e;
  k.box(gx, PAD + 3.1, gz, 3.6, 0.25, 3.6, TEAL);
  for (const s of [-1, 1]) k.box(gx + s * 1.6, PAD, gz + s * 1.6, 0.2, 3.1, 0.2, WHITE, 0, null, 'small');
  k.box(gx, PAD + 2.9, gz, 2.4, 0.15, 2.4, WARM, 0, null, 'neon');
  k.pool(gx, gz, 4);
  if (!inside) {
    k.flat((gx + doorX) / 2, gz, Math.abs(doorX - gx) + 3, 3, PAD + 0.05, PLAZA);
    k.flat(doorX, (gz + doorZ) / 2, 3, Math.abs(doorZ - gz) + 3, PAD + 0.05, PLAZA);
  }
}

export function transitStation(k, L) {
  const { w, d } = L;
  const metro = L.mode === 'metro';
  const lawn = LAWN[L.seed % 3];
  const jp = L.jp, sub = L.en || '';
  const ents = (L.entrances || []).map(e => toLocal(k, e.x, e.z));
  k.flat(0, 0, w, d, PAD, PAVE);
  if (metro) return metroPavilion(k, L, ents, lawn, sub);
  if (isHollowLrtLandmark(L)) {   // the concourse is a hollow walk-in building (src/hollow/samples/lrtStation.js): keep only paving, lawn and trees
    k.flat(0, -d / 2 + 22, w, 44, PAD + 0.03, lawn);
    for (let x = -w / 2 + 6; x <= w / 2 - 5; x += 8) lawnTree(k, x, -d / 2 + 5, 1.1);
    for (const s of [-1, 1]) for (const z of [-d / 2 + 18, -d / 2 + 30]) lawnTree(k, s * (w / 2 - 6), z, 1.0);
    return;
  }

  const floors = L.mode === 'interchange' ? 4 : 3, fh = 4.4, H = floors * fh;
  const bw = Math.min(w - 22, 72), bd = 34, backZ = -d / 2 + 9, bz = backZ + bd / 2, fz = backZ + bd;
  // lawn: rear strip + side strips
  k.flat(0, -d / 2 + 4.5, w, 9, PAD + 0.03, lawn);
  for (const s of [-1, 1]) k.flat(s * (w / 2 - 5.5), (backZ + d / 2) / 2, 11, d / 2 - backZ, PAD + 0.03, lawn);
  // concourse: glass-and-concrete mass
  k.fbox('C', 0, PAD, bz, bw, bd, floors, fh, 0xdfeaec, 0xb8bcbf);
  // concrete fins + floor bands on the front facade
  const nf = Math.floor(bw / 8);
  for (let i = 0; i <= nf; i++) k.box(-bw / 2 + 0.5 + i * (bw - 1) / nf, PAD, fz + 0.25, 0.9, H, 0.6, CONC);
  for (let f = 1; f <= floors; f++) k.box(0, PAD + f * fh - 0.3, fz + 0.2, bw, 0.6, 0.5, f === floors ? TEAL : WHITE);
  // glazed ground-floor atrium
  k.box(0, PAD, fz + 0.1, bw - 2, fh * 1.25, 0.3, GLASS);
  // sign band with the station name
  k.box(0, PAD + H - fh * 0.9, fz + 0.45, 30, 3.4, 0.5, TEAL);
  k.sign(jp, sub, 'green', 0, PAD + H - fh * 0.9 + 1.7, fz + 0.75, 28, 3.0, 0, false);
  // rooftop plant
  k.box(-bw / 4, PAD + H, bz - 4, 14, 2.2, 8, 0xb4b8bc);
  // large entrance canopy
  const cw = Math.min(bw * 0.6, 38), cp = 11;
  k.box(0, PAD + 6.4, fz + cp / 2, cw, 0.5, cp, WHITE);
  k.box(0, PAD + 6.4, fz + cp, cw, 0.9, 0.4, TEAL);
  for (const s of [-1, 1]) for (const z of [fz + 3.5, fz + cp - 1]) k.box(s * (cw / 2 - 1), PAD, z, 0.5, 6.4, 0.5, WHITE);
  for (let i = -2; i <= 2; i++) k.box(i * cw / 5, PAD + 6.35, fz + cp / 2, 0.3, 0.1, cp - 1, WARM, 0, null, 'neon');
  k.pool(0, fz + cp / 2, 12);
  // entrances
  const door = (x) => cl(x, -bw / 2 + 4, bw / 2 - 4);
  const doors = ents.length ? ents.map(e => door(e[0])) : [-8, 8];
  const used = [];
  ents.forEach((e, i) => {
    const dx = doors[i];
    gate(k, [cl(e[0], -w / 2 + 2, w / 2 - 2), cl(e[1], -d / 2 + 2, d / 2 - 2)], dx, fz + 4, Math.abs(e[0]) <= w / 2 && Math.abs(e[1]) <= d / 2);
  });
  for (const dx of (ents.length ? doors : [-8, 8])) {
    if (used.some(u => Math.abs(u - dx) < 5)) continue;
    used.push(dx);
    k.box(dx, PAD, fz + 0.4, 4.6, 3.4, 0.3, 0x2b6674);
    k.box(dx, PAD + 3.5, fz + 1.8, 6, 0.3, 3.6, TEAL);
    k.box(dx, PAD + 3.3, fz + 1.8, 4.4, 0.12, 2.8, WARM, 0, null, 'neon');
    k.pool(dx, fz + 2, 3.5);
    k.flat(dx, fz + 12, 4, 24, PAD + 0.05, PLAZA);
  }
  // plaza + bus loop in front
  const pz0 = fz + cp + 2, pd = d / 2 - pz0, pcz = pz0 + pd / 2;
  const a = Math.min(w / 2 - 20, 34), b = Math.max(5, pd / 2 - 3);
  k.flat(0, (fz + d / 2) / 2, w - 22, d / 2 - fz, PAD + 0.03, PLAZA);
  k.ring(0, pcz, a, b, 6.5, PAD + 0.06, 0x3b3d41, 40);
  for (let i = 0; i < 24; i++) { const t = i / 24 * 6.2832; k.flat(Math.cos(t) * a * 0.999, pcz + Math.sin(t) * b, 0.15, 0.15, PAD + 0.08, 0xf2f2f2); }
  k.disc(0, pcz, a - 4.5, b - 4.5, PAD + 0.1, lawn, 0.06, 28);
  for (const [tx, tz] of [[-a * 0.5, pcz], [a * 0.5, pcz], [0, pcz - b * 0.3]]) lawnTree(k, tx, tz, 1.15);
  k.car(-a, pcz, Math.PI, 0xe8eef0, 'bus', PAD + 0.1); k.car(a, pcz - 3, 0, 0x1e8a92, 'bus', PAD + 0.1);
  // bus / tram shelters on the plaza side of the loop
  for (const s of [-1, 1]) {
    const sx = s * (a - 5.5);
    k.box(sx, PAD + 2.6, pcz + b * 0.6 - 0.6, 7, 0.2, 2.4, TEAL);
    for (const px of [-3.3, 3.3]) k.box(sx + px, PAD + 0.04, pcz + b * 0.6 - 0.6, 0.15, 2.6, 0.15, 0x777b80, 0, null, 'small');
    k.box(sx, PAD + 0.9, pcz + b * 0.6 - 0.6, 5, 1.6, 0.06, GLASSL, 0, null, 'small');
  }
  // bicycle parking
  bikeRack(k, -w / 2 + 22, fz + 10, 14);
  bikeRack(k, w / 2 - 22, fz + 10, 14);
  // trees on the ground: edges, rear, front corners
  for (let x = -w / 2 + 5; x <= w / 2 - 4; x += 8) { lawnTree(k, x, -d / 2 + 4.5, 1.1); }
  for (let z = backZ + 6; z < d / 2 - 4; z += 9) { lawnTree(k, -w / 2 + 5.5, z, 1.0); lawnTree(k, w / 2 - 5.5, z, 1.0); }
  for (const s of [-1, 1]) lawnTree(k, s * (w / 2 - 12), d / 2 - 5, 1.0);
  for (const s of [-1, 1]) for (const z of [fz + 6, d / 2 - 4]) gardenLamp(k, s * (a + 7), z);
}

function metroPavilion(k, L, ents, lawn, sub) {
  const { w, d } = L;
  const mx = ents.length ? cl(ents.reduce((s, e) => s + e[0], 0) / ents.length, -w / 4, w / 4) : 0;
  const pz = d / 2 - 22, pw = 18, pd = 9, ph = 4.2;
  // lawn over the back half; paved plaza in front
  k.flat(0, -d / 4 - 4, w, d / 2 - 8, PAD + 0.03, lawn);
  k.flat(0, d / 4 + 4, w - 16, d / 2 - 8, PAD + 0.03, PLAZA);
  // pavilion: concrete plinth, glass walls, teal roof slab
  k.box(mx, PAD, pz, pw + 1, 0.4, pd + 1, CONC);
  k.box(mx, PAD + 0.4, pz, pw, ph - 0.4, pd, GLASS);
  k.box(mx, PAD + ph, pz, pw + 2, 0.5, pd + 2, TEAL);
  k.box(mx, PAD + ph + 0.5, pz, pw - 2, 0.35, pd - 2, WHITE);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(mx + sx * (pw / 2), PAD, pz + sz * (pd / 2), 0.4, ph, 0.4, WHITE, 0, null, 'small');
  // stair openings facing front
  for (const dx of [-4, 4]) {
    k.box(mx + dx, PAD + 0.4, pz + pd / 2 + 0.05, 4, 3.3, 0.3, 0x24505a);
    k.box(mx + dx, PAD + ph - 0.15, pz + pd / 2 + 0.6, 4.4, 0.12, 1.4, WARM, 0, null, 'neon');
    k.pool(mx + dx, pz + pd / 2 + 2, 3.5);
  }
  // sign column
  const sx = mx + pw / 2 + 4;
  k.box(sx, PAD, pz, 0.6, 5.2, 0.6, 0x4a4e54);
  k.box(sx, PAD + 5.2, pz, 3.6, 3.0, 0.6, TEAL);
  k.sign(L.jp, sub, 'green', sx, PAD + 6.7, pz + 0.35, 3.4, 2.7, 0, true);
  // street-side gates for each entrance
  ents.forEach(e => gate(k, [cl(e[0], -w / 2 + 2, w / 2 - 2), cl(e[1], -d / 2 + 2, d / 2 - 2)], mx, pz + pd / 2 + 3, Math.abs(e[0]) <= w / 2 && Math.abs(e[1]) <= d / 2));
  k.flat(mx, (pz + pd / 2 + d / 2) / 2, 10, d / 2 - pz - pd / 2, PAD + 0.05, 0xf2eee2);
  bikeRack(k, -w / 4, d / 2 - 10, 14);
  bikeRack(k, w / 4 + 8, d / 2 - 10, 10);
  for (let x = -w / 2 + 6; x <= w / 2 - 5; x += 9) { lawnTree(k, x, -d / 2 + 6, 1.15); lawnTree(k, x + 4, -6, 1.05); }
  for (const s of [-1, 1]) for (const z of [pz - 10, pz + 12]) lawnTree(k, s * (w / 2 - 6), z, 1.0);
  gardenLamp(k, mx - 12, pz + 8); gardenLamp(k, mx + 12, pz + 8);
  void C; void ASPH;
}
