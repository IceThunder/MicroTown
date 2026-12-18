// Street shop (door type 'shop', tiers high / mid / low): one walkable floor, ~9 x 13 m. Shopfront at +z (glass + sill + gate),
// counter with register at the back, wall shelves / gondolas (or glass-frame display cabinets for 'high'), a few
// shoppers' baskets, emissive ceiling panels. Everything varies per door seed (palette, counter side, shelf layout).
//   tier high: wood plank floor, display cabinets, warm lights
//   tier mid : checker tile floor, shelves + gondolas, standard lights
//   tier low : bare concrete, fewer shelves, dim flickering light (entry.flicker)
import { VolumeBuilder } from './builder.js';
import { mulberry32 } from '../../core/rng.js';

const GOODS = [0xd9534f, 0x4f8fd9, 0xe3b341, 0x56b06e, 0xb06ac9, 0xe07a3c, 0xf2f2f2, 0x3fb7b0];
const WALLS = { high: [0xf0e6d6, 0xe8dccb, 0xdfe6dc, 0xf2e0dc], mid: [0xf1efe8, 0xe9eef2, 0xf3ecd9, 0xe6f0e4], low: [0xb9b6ae, 0xa9aaa6, 0xc2bba8] };
const SHELF = { high: 0x6a4a30, mid: 0xcfd3d6, low: 0x7d848a };

export function buildShop(W, D, tier = 'mid', seed = 1) {
  const r = mulberry32((seed * 2654435761) >>> 0 ^ 0x9e3779b9);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const H = 3.4, b = new VolumeBuilder(W, D, H, 1);
  const ix = W / 2 - 1, iz = D / 2 - 1;                  // inner half extents
  const wallHex = pick(WALLS[tier] || WALLS.mid);
  const accent = pick(GOODS);
  const gate = Math.min(3.6, W - 2.5), th = 0.4;

  // ---- floor (top at y 0.03.. quads sit on a slab) ----
  b.box(0, 0, W - 1, D - 1, -0.2, 0.2, 0x555555, { skip: 'd' });
  const fq = (x0, x1, z0, z1, hex, s = 1) => {
    const c = [((hex >> 16) & 255) / 255 * 0.96 * s, ((hex >> 8) & 255) / 255 * 0.96 * s, (hex & 255) / 255 * 0.96 * s];
    b.solid.quad([x0, 0.01, z1], [x1, 0.01, z1], [x1, 0.01, z0], [x0, 0.01, z0], ...c);
  };
  if (tier === 'high') {
    const w1 = pick([0xa8764a, 0x9a6b42, 0xb98a5a]), w2 = pick([0x8f6038, 0x7d5230, 0xa57a50]);
    for (let x = -ix, i = 0; x < ix - 0.01; x += 0.7, i++) fq(x, Math.min(ix, x + 0.7), -iz, iz, i % 2 ? w1 : w2);
  } else if (tier === 'mid') {
    const t1 = pick([0xe4e0d6, 0xd9e2e6, 0xe8dcc4]), t2 = pick([0xb6bec4, 0xc2a98a, 0x9db39f]);
    for (let x = -ix, i = 0; x < ix - 0.01; x += 1.0, i++) for (let z = -iz, j = 0; z < iz - 0.01; z += 1.0, j++)
      fq(x, Math.min(ix, x + 1), z, Math.min(iz, z + 1), (i + j) % 2 ? t1 : t2);
  } else {
    fq(-ix, ix, -iz, iz, 0x8d8f8e);
    for (let k = 0; k < 6; k++) { const x = -ix + r() * (2 * ix - 1.6), z = -iz + r() * (2 * iz - 1.6); fq(x, x + 0.8 + r() * 0.8, z, z + 0.8 + r() * 1.2, 0x777a7a); }
    fq(-0.04, 0.04, -iz, iz, 0x6a6c6c);
  }
  // ---- ceiling + walls ----
  b.box(0, 0, W - 1, D - 1, H, 0.3, tier === 'low' ? 0x8a8a86 : 0xf1efe8, { skip: 'u' });
  b.box(0, -iz - th / 2, W - 1, th, 0, H, wallHex, { c: true });
  for (const s of [-1, 1]) b.box(s * (ix + th / 2), 0, th, D - 1, 0, H, wallHex, { c: true });
  // shopfront: sill + glass + header either side of the gate
  const fz = D / 2 - 0.7, fw = (W - 1 - gate) / 2;
  for (const s of [-1, 1]) {
    const cx = s * (gate / 2 + fw / 2);
    b.box(cx, fz, fw, th, 0, 0.9, wallHex, { c: true });
    b.pane('z', fz - 0.05, cx, fw - 0.2, 0.9, 1.9);
    b.box(cx, fz, fw, th, 2.8, H - 2.8, wallHex, { skip: 'u' });
    b.box(s * (gate / 2 + 0.05), fz, 0.1, th, 0.9, 1.9, 0xdddddd);   // mullion at the door jamb
  }
  b.box(0, fz, gate, th, 2.8, H - 2.8, wallHex, { skip: 'u' });
  b.box(0, fz - 0.3, 1.6, 0.3, 0, 0.03, 0x3a3a3a, { skip: 'd' });   // door mat
  b.sign(0, 2.8, fz - 0.25, Math.min(3, gate), 0.45, 0.06, accent, 1.6);     // inner 'open' sign band
  // side windows (high / mid)
  if (tier !== 'low') for (let z = -iz + 2.2; z < iz - 3; z += 3.6) { b.pane('x', -ix + 0.03, z, 2.2, 1.0, 1.4); b.pane('x', ix - 0.03, z, 2.2, 1.0, 1.4); }

  // ---- ceiling lights ----
  const lit = { high: [0xffd9a0, 2.4, 3], mid: [0xfff2d8, 2.6, 3], low: [0xdde6ff, 1.5, 1] }[tier] || [0xfff2d8, 2.6, 3];
  const nl = Math.max(2, Math.round((2 * iz) / (tier === 'low' ? 6 : 3.6)));
  for (let k = 0; k < nl; k++) {
    const z = -iz + (k + 0.5) * (2 * iz) / nl;
    if (tier === 'low' && k % 2) continue;
    b.panel(0, z, Math.min(lit[2], 2 * ix - 1), 0.5, lit[0], lit[1]);
    if (tier === 'high' && ix > 3) for (const s of [-1, 1]) b.panel(s * (ix - 1.4), z, 0.5, 0.5, lit[0], lit[1]);
  }

  // ---- counter + register (back, seeded side) ----
  const side = r() < 0.5 ? -1 : 1, cw = Math.min(3.2, ix * 1.1);
  const cx = side * (ix - cw / 2 - 0.2), cz = -iz + 2.4;
  b.box(cx, cz, cw, 0.9, 0, 1.0, tier === 'high' ? 0x4a2f1c : tier === 'mid' ? accent : 0x666b70, { c: true });
  b.box(cx, cz, cw + 0.1, 1.0, 1.0, 0.05, tier === 'high' ? 0xd8d2c4 : 0xe6e6e6);
  b.box(cx - side * (cw / 2 - 0.5), cz, 0.5, 0.4, 1.05, 0.25, 0x222222);                  // register
  b.box(cx - side * (cw / 2 - 0.5), cz - 0.12, 0.4, 0.06, 1.2, 0.25, 0x9fd8ff, { k: 'light', m: 1.4 });  // screen
  b.box(cx, cz + 0.9, 0.4, 0.4, 0, 0.02, 0x3a3a3a, { skip: 'd' });
  // back-wall shelves (skipping the counter zone)
  const goodsRow = (x, z, w, d, y0, n) => {
    const iw = w / n;
    for (let k = 0; k < n; k++) if (r() < 0.85) b.box(x - w / 2 + (k + 0.5) * iw, z, iw * 0.7, d * 0.7, y0, 0.28 + r() * 0.2, pick(GOODS));
  };
  const nTiers = tier === 'low' ? 2 : 3;
  const wallShelf = (x, z, w, d, along) => {   // along 'x' (back wall) | 'z' (side wall)
    const sx = along === 'x' ? w : d, sz = along === 'x' ? d : w;
    b.box(x, z, sx, sz, 0, 2.0, SHELF[tier], { c: true });
    for (let t = 0; t < nTiers; t++) {
      const y0 = 0.35 + t * 0.62;
      goodsRow(x, z + (along === 'x' ? 0.1 : 0), sx, sz, y0, Math.max(2, Math.round(w / 0.55)));
    }
  };
  const backX0 = side > 0 ? -ix : -ix + cw + 0.4, backX1 = side > 0 ? ix - cw - 0.4 : ix;
  if (backX1 - backX0 > 1.5 && tier !== 'low') wallShelf((backX0 + backX1) / 2, -iz + 0.3, backX1 - backX0 - 0.2, 0.5, 'x');
  else if (backX1 - backX0 > 1.5) wallShelf((backX0 + backX1) / 2, -iz + 0.3, Math.min(3, backX1 - backX0 - 0.2), 0.5, 'x');
  // side-wall shelving (along the wall opposite to the counter fully, partly on the counter side)
  const zA = -iz + 4.2, zB = iz - 2.4;
  const sideLen = zB - zA;
  if (tier === 'high') {
    // glass-frame display cabinets (posts + rim + emissive strip, goods inside)
    const cab = (x, z, w, d) => {
      const h = 1.1, y0 = 0.5;
      b.box(x, z, w, d, 0, y0, 0x3b2616, { c: true });
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(x + dx * (w / 2 - 0.04), z + dz * (d / 2 - 0.04), 0.06, 0.06, y0, h, 0xe8e8e8);
      b.box(x, z, w, d, y0 + h, 0.05, 0xe8e8e8);
      b.box(x, z, w - 0.2, d - 0.2, y0 + h - 0.06, 0.04, 0xffe3b0, { k: 'light', m: 2.0, skip: 'u' });
      goodsRow(x, z, w - 0.2, d - 0.2, y0, Math.max(2, Math.round(w / 0.4)));
    };
    const n = Math.max(1, Math.floor(sideLen / 2.2));
    for (let i = 0; i < n; i++) {
      const z = zA + (i + 0.5) * sideLen / n;
      cab(-(ix - 0.5), z, 0.8, 1.7);
      if (r() < 0.8 || side > 0) cab(ix - 0.5, z, 0.8, 1.7);
    }
    if (ix > 3) for (let i = 0; i < 2; i++) cab(0, zA + 1.6 + i * (sideLen - 3.2) * 0.7, 1.8, 0.9);
    wallShelf(-ix + 0.3, -iz + 2.2, 1.2, 0.5, 'z');
  } else {
    const sides = tier === 'low' ? [side > 0 ? -1 : 1] : [-1, 1];
    for (const s of sides) {
      const len = tier === 'low' ? sideLen * 0.55 : sideLen;
      const z0 = s === side ? zA + cw : zA;
      wallShelf(s * (ix - 0.3), (z0 + Math.min(zB, z0 + len)) / 2 + 0.2, Math.max(1, Math.min(zB, z0 + len) - z0 - 0.2), 0.5, 'z');
    }
    if (ix >= 3) {
      const n = tier === 'low' ? 1 : 2 + (r() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const z = zA + 0.9 + i * (sideLen - 2) / Math.max(1, n - 0.001 + (n === 1 ? 1 : 0));
        const x = (i % 2 ? 1 : -1) * Math.min(1.5, ix * 0.4);
        const len = 3.2;
        b.box(x, z, 0.7, len, 0, 1.5, SHELF[tier], { c: true });
        for (let t = 0; t < nTiers; t++) for (let k = 0; k < 5; k++) if (r() < 0.8) b.box(x + (t % 2 ? 0.12 : -0.12), z - len / 2 + 0.35 + k * 0.6, 0.4, 0.4, 0.3 + t * 0.4 + 0.05, 0.25, pick(GOODS));
      }
    }
  }
  // ---- shoppers' baskets / boxes on the floor ----
  const nb = tier === 'low' ? 1 : 2 + Math.floor(r() * 2);
  for (let k = 0; k < nb; k++) {
    const x = (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5) * Math.min(1.5, ix * 0.4), z = iz - 3.2 - r() * 4;
    if (Math.abs(x) < 0.7) continue;
    b.box(x, z, 0.5, 0.35, 0, 0.25, tier === 'high' ? 0x2a2a2a : pick(GOODS), { c: false });
    b.box(x, z, 0.38, 0.25, 0.25, 0.14, pick(GOODS));
  }
  // low tier: stacked cartons near the back
  if (tier === 'low') for (let k = 0; k < 3; k++) b.box(-side * (ix - 0.7), -iz + 1.0 + k * 0.7, 0.8, 0.6, 0, 0.5 + (k % 2) * 0.3, 0xa8865a, { c: true });
  b.flicker = tier === 'low';
  return b;
}
