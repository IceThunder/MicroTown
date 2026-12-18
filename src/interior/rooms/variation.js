// =====================================================================
//  Per-door variation (every door is a different room, deterministic from door.id).
//  The shell (walls / floor / windows / base furniture) is cached per layoutId by the manager.
//  decorate(api, door) is called on every enter and returns a handle with dispose():
//   1. re-tints the shared shell materials from the tier palette (walls, accent, sofa, bedding, rug, wood, pots, floor tone);
//   2. builds ONE small vertex-coloured mesh per storey (curtains + furniture pieces + personal items + wall art),
//      <= 2 draw calls, placed only on free wall-adjacent spots that keep >= 0.9 m walkways (grid flood-fill check)
//      and stay clear of interaction spots. High tier stays decluttered (<= 1 prop + 1 art per room, no personal clutter).
//  Needs api.decor = { W, D, H, tier, bounds, interactables, storeys: [{ colliders, windows, parent, dy, rooms }] } (local frame).
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng.js';
import { hashStr } from './parts.js';

const pick = (r, a) => a[Math.floor(r() * a.length)];
const shuffle = (r, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------------------------------------------------------------- palettes (per tier)
const PAL = {
  high: {
    wall: [0xf3eee4, 0xefeae0, 0xf5f2ea, 0xece9e4, 0xf0ede8, 0xeeeae6], accent: [0x34495a, 0x7a6a50, 0x4a5a48, 0x5a3a40, 0x3a3f4a, 0x6a5a6a],
    sofa: [0xc9c1b2, 0x8f9a94, 0xb59a7e, 0xa8a49c, 0x2f4a5f, 0x3a4a3a, 0x9a8a7a], bed: [0xe9e5dc, 0xe2dccf, 0xe8e2d6, 0xd8dde2, 0xe6e0e4],
    wood: [0x6a4a31, 0x4b3a2a, 0x7a5a3a, 0x5a4030, 0x83603f], rug: [0xd8cfbd, 0xc8c8c4, 0xd0c4b0, 0xbfc4cc, 0xdcd4c8],
    curtain: [0xe8e2d6, 0xd8d4cc, 0xc8ccd4, 0xd6c8b8], pot: [0xe8e4dc, 0x3a3a3e, 0xb5603c, 0x8a8a86], floor: [0.92, 1.0], hue: 0.02,
  },
  mid: {
    wall: [0xf1e9da, 0xeee8dc, 0xf2ebdf, 0xe8eee4, 0xeee6e6, 0xe4ebf0, 0xf0e6cc, 0xe9e4ee], accent: [0xd9b48f, 0xc9d3c4, 0xe3c9c0, 0xb8c9d8, 0xd8c9e0, 0xe0d09a, 0xa9c4b0, 0xe6b8a0],
    sofa: [0x7d8f7a, 0xb5835a, 0x6f86a0, 0x8a7a9a, 0xa85a50, 0x5a6a70, 0xc4a878, 0x4f6f7f], bed: [0xe9e2d4, 0xdfe6ee, 0xf0e4d0, 0xe6d8e0, 0xd8e8dc, 0xf4ecc8],
    wood: [0xa97c50, 0x9a7048, 0x8c6a46, 0xc29a6a, 0x7a5a3a, 0xb89066], rug: [0xcfc3ad, 0xb8c4b0, 0xd0b8a8, 0xa8b8c8, 0xd8c8a0, 0xc0b0c4],
    curtain: [0xe4d8c0, 0xb8c9b0, 0xd0a8a0, 0x9ab0c8, 0xe0c878, 0xc8b8d4, 0xf0ece0], pot: [0xb5603c, 0xe8e4dc, 0x6a8a9a, 0xc89048, 0x7a6a8a], floor: [0.85, 1.05], hue: 0.04,
  },
  low: {
    wall: [0xc9bfa6, 0xcfc6ae, 0xc4b9a0, 0xc2c0a8, 0xcbbfae, 0xbdb8a0], accent: [0x9aa28a, 0x8f9a9a, 0xa89a7a, 0x9a8f80, 0x8a9486],
    sofa: [0x8a5a4a, 0x5f6a5a, 0x7a6a5a, 0x6a6a5a, 0x50606a, 0x7a5a50], bed: [0xb8b2a0, 0xc2b9a4, 0xbab29a, 0xaaa898, 0xc0b4a8],
    wood: [0x8a6a48, 0x7a5e44, 0x806248, 0x6e5a44, 0x947454], rug: [0x7a6a58, 0x6a6a5a, 0x806858, 0x5a6258, 0x8a7a64],
    curtain: [0x9a9078, 0x8a8a7a, 0xa89a80, 0x7a8078], pot: [0x8a4a30, 0x6a6a62, 0x9a7a50], floor: [0.82, 0.98], hue: 0.015,
  },
};
const GREENS = [0x4f7a45, 0x3f6a3a, 0x5f8a4a, 0x6a8f50, 0x2f5a3a];
const BOOKS = [0xc9553a, 0x3f6f8f, 0xd9b44a, 0x4f7a45, 0x7a4a6a, 0xe8e0cc, 0x2f3a4a, 0xb88a5a];
const FRAMES = [0x2a2a2e, 0xe9e5dc, 0x8a6a48, 0xb8a888, 0x1e1e22];

// ---------------------------------------------------------------- shell tint
function tintShell(api, tier, r) {
  const P = PAL[tier] || PAL.mid, mats = new Map();
  api.root.traverse(o => { if (o.isMesh && o.name && o.material && !o.material.isShaderMaterial) mats.set(o.name, o.material); });
  const changed = [];
  const setC = (key, hex, jit = true) => {
    const m = mats.get(key); if (!m) return;
    if (!m.userData.base0) m.userData.base0 = m.color.clone();
    const c = new THREE.Color(hex);
    if (jit) { const hsl = {}; c.getHSL(hsl); c.setHSL((hsl.h + (r() - 0.5) * P.hue + 1) % 1, hsl.s, THREE.MathUtils.clamp(hsl.l + (r() - 0.5) * 0.04, 0, 1)); }
    m.color.copy(c); changed.push(m);
  };
  const pal = {
    wall: pick(r, P.wall), accent: pick(r, P.accent), fabric: pick(r, P.sofa), fabric2: pick(r, P.sofa), bedding: pick(r, P.bed),
    wood: pick(r, P.wood), rug: pick(r, P.rug), pot: pick(r, P.pot), plant: pick(r, GREENS), curtain: pick(r, P.curtain),
  };
  if (pal.fabric2 === pal.fabric) pal.fabric2 = pick(r, P.sofa);
  for (const k of ['wall', 'accent', 'fabric', 'fabric2', 'bedding', 'wood', 'rug', 'pot', 'plant']) setC(k, pal[k], k !== 'plant');
  const fw = mats.get('floorWood');
  if (fw) { if (!fw.userData.base0) fw.userData.base0 = fw.color.clone(); const v = P.floor[0] + r() * (P.floor[1] - P.floor[0]); fw.color.setRGB(v, v * (0.97 + r() * 0.06), v * (0.94 + r() * 0.1)); changed.push(fw); }
  return { pal, restore() { for (const m of changed) if (m.userData.base0) m.color.copy(m.userData.base0); } };
}

// ---------------------------------------------------------------- vertex-coloured geometry bucket
function makeBucket(dy) {
  const geos = [];
  const add = (g, hex) => {
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(g.translate(0, dy, 0));
  };
  return {
    geos,
    box(hex, x0, y0, z0, x1, y1, z1) { if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return; add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex); },
    cyl(hex, x, y0, z, r, h, seg = 10, rTop = r) { add(new THREE.CylinderGeometry(rTop, r, h, seg).translate(x, y0 + h / 2, z), hex); },
    sphere(hex, x, y, z, r) { add(new THREE.SphereGeometry(r, 8, 6).translate(x, y, z), hex); },
    torus(hex, x, y, z, R, t, rotY) { add(new THREE.TorusGeometry(R, t, 6, 16).rotateY(rotY).translate(x, y, z), hex); },
    build(mat) {
      if (!geos.length) return null;
      const g = mergeGeometries(geos, false); geos.forEach(q => q.dispose());
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.name = 'decor'; return m;
    },
  };
}

// ---------------------------------------------------------------- items (local frame: u along wall, v away from wall)
// w,d footprint, h height, wall:true = hangs on the wall (thin), tall = needs a clear wall (no window behind)
const ITEMS = {
  plant: { w: 0.5, d: 0.5, h: 1.2, build(P, c) { const s = 0.8 + c.r() * 0.5; P.cyl(c.pal.pot, 0, 0, 0.25, 0.2 * s, 0.35 * s, 10, 0.15 * s); P.sphere(c.green, 0, 0.75 * s, 0.25, 0.3 * s); if (s > 1.1) P.sphere(c.green, 0, 1.15 * s, 0.25, 0.22 * s); } },
  bookshelf: { w: 1.0, d: 0.3, h: 1.8, tall: true, build(P, c) {
    const h = c.hi > 0.5 ? 1.8 : 1.05, w = c.hi > 0.5 ? 0.9 : 1.2; P.box(c.pal.wood, -w / 2, 0, 0, w / 2, h, 0.3);
    const rows = Math.floor(h / 0.35);
    for (let i = 0; i < rows; i++) { let u = -w / 2 + 0.05; const y = 0.1 + i * (h - 0.2) / rows;
      P.box(0x1a1a1a, -w / 2 + 0.03, y, 0.02, w / 2 - 0.03, y + (h - 0.2) / rows - 0.04, 0.2);
      while (u < w / 2 - 0.1) { const bw = 0.03 + c.r() * 0.04; if (c.r() < 0.8) P.box(pick(c.r, BOOKS), u, y + 0.01, 0.04, u + bw, y + 0.2 + c.r() * 0.08, 0.27); u += bw + 0.005; } } } },
  floorlamp: { w: 0.4, d: 0.4, h: 1.55, build(P, c) { P.cyl(0x2a2a2e, 0, 0, 0.2, 0.14, 0.03); P.cyl(0x2a2a2e, 0, 0, 0.2, 0.012, 1.4); P.cyl(pick(c.r, [0xf0e6c8, 0xe8d8b0, 0xd8c8a8]), 0, 1.3, 0.2, 0.2, 0.26, 12, 0.12); } },
  sidetable: { w: 0.5, d: 0.5, h: 0.85, build(P, c) { P.cyl(c.pal.wood, 0, 0.45, 0.25, 0.25, 0.04, 14); P.cyl(c.pal.wood, 0, 0, 0.25, 0.03, 0.45); P.cyl(c.pal.wood, 0, 0, 0.25, 0.15, 0.03);
    P.cyl(0xe8e4dc, 0, 0.49, 0.25, 0.07, 0.12, 8); P.cyl(pick(c.r, [0xf0e6c8, 0xf0d8c0]), 0, 0.61, 0.25, 0.15, 0.2, 12, 0.08); } },
  ottoman: { w: 0.6, d: 0.6, h: 0.4, build(P, c) { if (c.r() < 0.5) P.cyl(c.pal.fabric, 0, 0, 0.3, 0.27, 0.38, 14); else { P.box(c.pal.fabric2, -0.27, 0, 0.03, 0.27, 0.4, 0.57); P.box(c.pal.bedding, -0.27, 0.4, 0.03, 0.27, 0.43, 0.57); } } },
  catbed: { w: 0.6, d: 0.55, h: 0.3, build(P, c) { P.cyl(pick(c.r, [0xb88a6a, 0x9a8a9a, 0xc08a8a, 0x7a9aa8]), 0, 0, 0.3, 0.27, 0.12, 14); P.cyl(0xe8e0d0, 0, 0.02, 0.3, 0.2, 0.1, 14);
    if (c.r() < 0.7) { const cc = pick(c.r, [0x2a2a2a, 0xd8883a, 0xe8e4dc, 0x8a8a8a]); P.box(cc, -0.13, 0.1, 0.2, 0.13, 0.22, 0.4); P.sphere(cc, 0.12, 0.2, 0.2, 0.08); P.box(cc, -0.15, 0.16, 0.38, -0.12, 0.3, 0.42); } } },
  guitar: { w: 0.4, d: 0.22, h: 1.0, tall: true, build(P, c) { const b = pick(c.r, [0xb5703a, 0x7a3a2a, 0xd0a060, 0x2a2a2e]);
    P.box(b, -0.16, 0.0, 0.0, 0.16, 0.22, 0.1); P.box(b, -0.12, 0.22, 0.0, 0.12, 0.42, 0.1); P.box(0x1a1a1a, -0.05, 0.14, 0.1, 0.05, 0.24, 0.105);
    P.box(0x3a2a20, -0.025, 0.42, 0.0, 0.025, 1.0, 0.07); P.box(0x3a2a20, -0.04, 1.0, 0.0, 0.04, 1.12, 0.07); } },
  console: { w: 0.9, d: 0.45, h: 0.5, build(P, c) { P.box(c.pal.wood, -0.45, 0.28, 0, 0.45, 0.32, 0.45); for (const u of [-0.42, 0.4]) P.box(c.pal.wood, u, 0, 0.02, u + 0.03, 0.28, 0.05), P.box(c.pal.wood, u, 0, 0.4, u + 0.03, 0.28, 0.43);
    P.box(0xe8e8ec, -0.3, 0.32, 0.1, 0.0, 0.37, 0.35); P.box(0x2a6ad0, -0.25, 0.37, 0.2, -0.2, 0.375, 0.24); P.box(0x1a1a1e, 0.1, 0.32, 0.15, 0.22, 0.345, 0.27); P.box(0xd04040, 0.28, 0.32, 0.2, 0.36, 0.345, 0.28); } },
  bookpile: { w: 0.4, d: 0.3, h: 0.3, build(P, c) { let y = 0; for (let i = 0; i < 3 + Math.floor(c.r() * 3); i++) { const o = (c.r() - 0.5) * 0.06; P.box(pick(c.r, BOOKS), -0.17 + o, y, 0.04, 0.17 + o, y + 0.05, 0.28); y += 0.05; } } },
  bike: { w: 1.75, d: 0.5, h: 1.0, tall: true, build(P, c) { const col = pick(c.r, [0xd04040, 0x2a5a9a, 0x2a8a5a, 0xe0a030, 0x303034]);
    for (const u of [-0.55, 0.55]) P.torus(0x1a1a1a, u, 0.33, 0.25, 0.31, 0.025, c.rot);
    P.box(col, -0.55, 0.32, 0.23, 0.0, 0.35, 0.27); P.box(col, -0.02, 0.32, 0.23, 0.02, 0.72, 0.27); P.box(col, -0.03, 0.7, 0.23, 0.5, 0.74, 0.27); P.box(col, 0.46, 0.32, 0.23, 0.5, 0.95, 0.27);
    P.box(0x1a1a1a, -0.14, 0.76, 0.2, 0.05, 0.8, 0.3); P.box(0x1a1a1a, 0.4, 0.95, 0.12, 0.44, 0.99, 0.38); } },
  umbrella: { w: 0.4, d: 0.4, h: 0.9, build(P, c) { P.cyl(0x4a4a50, 0, 0, 0.2, 0.12, 0.45); for (let i = 0; i < 3; i++) P.cyl(pick(c.r, [0x2a3a5a, 0xa03030, 0x1a1a1a, 0x3a6a4a]), (i - 1) * 0.06, 0.4, 0.2 + (c.r() - 0.5) * 0.06, 0.02, 0.5); } },
  basket: { w: 0.5, d: 0.45, h: 0.5, build(P, c) { P.cyl(pick(c.r, [0xe8e0d0, 0x7a9aa8, 0xc8a878, 0xa8b8a0]), 0, 0, 0.23, 0.22, 0.5, 12); P.box(pick(c.r, [0xf0f0e8, 0x8aa0c0, 0xd8a0a0]), -0.1, 0.48, 0.15, 0.1, 0.55, 0.3); } },
  sideboard: { w: 1.3, d: 0.42, h: 0.8, build(P, c) { P.box(c.pal.wood, -0.65, 0.08, 0, 0.65, 0.8, 0.42); P.box(0x2a2a2a, -0.62, 0, 0.02, 0.62, 0.08, 0.38);
    for (const u of [-0.32, 0.32]) P.box(0x2a2018, u - 0.005, 0.12, 0.42, u + 0.005, 0.76, 0.425); P.cyl(pick(c.r, [0xe8e4dc, 0x6a8a9a]), -0.4, 0.8, 0.2, 0.07, 0.2, 8, 0.05); } },
  stool: { w: 0.4, d: 0.4, h: 0.5, build(P, c) { P.cyl(c.pal.wood, 0, 0.44, 0.2, 0.17, 0.04, 10); for (const [u, v] of [[-0.1, 0.1], [0.1, 0.1], [-0.1, 0.3], [0.1, 0.3]]) P.cyl(c.pal.wood, u, 0, v, 0.015, 0.44, 5); } },
  bin: { w: 0.35, d: 0.35, h: 0.4, build(P) { P.cyl(0x6a6a70, 0, 0, 0.18, 0.15, 0.38, 10, 0.17); } },
  zabuton: { w: 0.9, d: 0.6, h: 0.2, build(P, c) { for (let i = 0; i < 2; i++) P.box(pick(c.r, [0x7a3a4a, 0x3a5a7a, 0x8a7a3a, 0x4a6a4a]), -0.42 + i * 0.45, 0, 0.05 + i * 0.1, -0.05 + i * 0.45, 0.07, 0.45 + i * 0.1); } },
  // wall pieces
  art: { w: 0.8, d: 0.1, h: 0.7, wall: true, build(P, c) { const w = 0.5 + c.r() * 0.6, h = 0.4 + c.r() * 0.4, y = 1.25 + c.r() * 0.25, f = pick(c.r, FRAMES);
    P.box(f, -w / 2, y, 0.0, w / 2, y + h, 0.04); P.box(pick(c.r, [0xe8e0cc, 0xd8dce0, 0xe0c8b0, 0x2a3a4a]), -w / 2 + 0.04, y + 0.04, 0.04, w / 2 - 0.04, y + h - 0.04, 0.05);
    for (let i = 0; i < 3; i++) { const a = -w / 2 + 0.08 + c.r() * (w - 0.3), b = y + 0.08 + c.r() * (h - 0.3); P.box(pick(c.r, [0xc9553a, 0x3f6f8f, 0xd9b44a, 0x4f7a45, 0x1a1a1e]), a, b, 0.05, a + 0.08 + c.r() * 0.14, b + 0.08 + c.r() * 0.14, 0.055); } } },
  photo: { w: 0.5, d: 0.1, h: 0.45, wall: true, build(P, c) { const y = 1.25 + c.r() * 0.2, f = pick(c.r, FRAMES), pw = 0.18 + c.r() * 0.1;
    for (const [u, k] of [[-pw - 0.03, 0], [pw + 0.03, 1]].slice(0, 1 + (c.r() < 0.5 ? 1 : 0))) { P.box(f, u - pw, y, 0.0, u + pw, y + 0.3, 0.035); P.box(0x9ac0e0, u - pw + 0.03, y + 0.03, 0.035, u + pw - 0.03, y + 0.27, 0.04);
      P.box(0x6a9a5a, u - pw + 0.03, y + 0.03, 0.04, u + pw - 0.03, y + 0.1, 0.045); for (let i = 0; i < 3 + k; i++) { P.sphere(0xe8c8a0, u - pw * 0.6 + i * pw * 0.45, y + 0.19, 0.05, 0.025); P.box(pick(c.r, [0xc04040, 0x4060a0, 0xe0c040, 0x404040]), u - pw * 0.6 + i * pw * 0.45 - 0.02, y + 0.1, 0.045, u - pw * 0.6 + i * pw * 0.45 + 0.02, y + 0.17, 0.05); } } } },
};

// room type -> { must: furniture-choice pool (one is always placed), opt: optional pieces with their chance }
const ROOM_PLAN = {
  living: { must: ['bookshelf', 'sidetable', 'ottoman', 'floorlamp', 'sideboard'], opt: [['plant', 0.55], ['catbed', 0.4], ['guitar', 0.35], ['console', 0.4], ['bookpile', 0.4], ['art', 0.5], ['photo', 0.5]] },
  bed: { must: ['basket', 'bookshelf', 'sidetable'], opt: [['plant', 0.5], ['catbed', 0.35], ['guitar', 0.3], ['bookpile', 0.45], ['art', 0.5], ['photo', 0.55]] },
  bed2: null, study: null, loft: null, tatami: { must: ['zabuton'], opt: [['floorlamp', 0.5], ['bookpile', 0.4], ['plant', 0.4], ['art', 0.4]] },
  dining: { must: ['sideboard', 'plant'], opt: [['art', 0.5], ['photo', 0.4], ['stool', 0.3]] },
  kitchen: { must: ['stool', 'bin'], opt: [['plant', 0.35], ['art', 0.3]] },
  genkan: { must: ['umbrella', 'plant'], opt: [['bike', 0.4], ['art', 0.3], ['photo', 0.3]] },
  hall: { must: ['plant', 'sideboard'], opt: [['bike', 0.3], ['art', 0.5], ['photo', 0.5]] },
  landing: { must: ['plant'], opt: [['art', 0.5], ['bookshelf', 0.4]] },
  terrace: { must: ['plant'], opt: [['plant', 0.6]] },
};
ROOM_PLAN.bed2 = ROOM_PLAN.study = ROOM_PLAN.bed; ROOM_PLAN.loft = { ...ROOM_PLAN.living, must: ['bookshelf', 'ottoman', 'floorlamp'] };
const LOW_BAN = new Set(['console', 'sidetable', 'sideboard']);          // low tier: no smart pieces
const HIGH_OK = new Set(['plant', 'art', 'floorlamp', 'sideboard', 'sidetable']);   // high tier stays decluttered

// ---------------------------------------------------------------- walkability grid
const CELL = 0.1;
function makeGrid(bounds, colliders, spawn) {
  const x0 = bounds.minX, z0 = bounds.minZ, nx = Math.ceil((bounds.maxX - x0) / CELL), nz = Math.ceil((bounds.maxZ - z0) / CELL);
  const blocked = new Uint8Array(nx * nz);
  const stamp = (arr, c, m, v = 1) => {
    // cells whose CENTRE lies inside the inflated rect (matches how the player's circle sees the gap; no conservative over-blocking)
    const i0 = Math.max(0, Math.floor((c.minX - m - x0) / CELL - 0.5) + 1), i1 = Math.min(nx - 1, Math.ceil((c.maxX + m - x0) / CELL - 0.5) - 1);
    const j0 = Math.max(0, Math.floor((c.minZ - m - z0) / CELL - 0.5) + 1), j1 = Math.min(nz - 1, Math.ceil((c.maxZ + m - z0) / CELL - 0.5) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) arr[j * nx + i] = v;
  };
  for (const c of colliders) stamp(blocked, c, 0.3);
  const stack = new Int32Array(nx * nz);
  const reach = (bl, seed) => {
    const out = new Uint8Array(nx * nz); if (bl[seed]) return { out, n: 0 };
    let sp = 0, n = 0; stack[sp++] = seed; out[seed] = 1;
    while (sp) {
      const k = stack[--sp]; n++; const i = k % nx;
      if (i > 0 && !out[k - 1] && !bl[k - 1]) { out[k - 1] = 1; stack[sp++] = k - 1; }
      if (i < nx - 1 && !out[k + 1] && !bl[k + 1]) { out[k + 1] = 1; stack[sp++] = k + 1; }
      if (k >= nx && !out[k - nx] && !bl[k - nx]) { out[k - nx] = 1; stack[sp++] = k - nx; }
      if (k < nx * (nz - 1) && !out[k + nx] && !bl[k + nx]) { out[k + nx] = 1; stack[sp++] = k + nx; }
    }
    return { out, n };
  };
  // largest free component
  let best = { n: 0, seed: -1 }; const seen = new Uint8Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) if (!blocked[k] && !seen[k]) { const r = reach(blocked, k); for (let q = 0; q < r.out.length; q++) if (r.out[q]) seen[q] = 1; if (r.n > best.n) best = { n: r.n, seed: k }; }
  const sk = spawn ? Math.floor((spawn.z - z0) / CELL) * nx + Math.floor((spawn.x - x0) / CELL) : -1;
  if (sk >= 0 && sk < blocked.length && !blocked[sk]) best.seed = sk;     // reachability is measured from the entry, not the largest pocket
  const G = { blocked, stamp, reach, nx, nz, x0, z0, seed: best.seed, R0: best.seed >= 0 ? reach(blocked, best.seed) : { out: new Uint8Array(nx * nz), n: 0 } };
  /** would adding rect (inflated by 0.6 => 0.9 m walkways) cut off any previously reachable area? */
  G.keepsWalkable = (rc) => {
    if (G.seed < 0) return true;
    const test = blocked.slice(); stamp(test, rc, 0.6);
    let covered = 0;
    const tmp = new Uint8Array(nx * nz); stamp(tmp, rc, 0.6);
    let seed = G.seed;
    for (let k = 0; k < tmp.length; k++) if (tmp[k] && G.R0.out[k]) covered++;
    if (test[seed]) { seed = -1; for (let k = 0; k < tmp.length; k++) if (G.R0.out[k] && !test[k]) { seed = k; break; } if (seed < 0) return false; }
    return reach(test, seed).n >= G.R0.n - covered;
  };
  G.commit = (rc) => {
    stamp(blocked, rc, 0.3);
    if (blocked[G.seed]) { G.seed = -1; for (let k = 0; k < G.R0.out.length; k++) if (G.R0.out[k] && !blocked[k]) { G.seed = k; break; } }
    if (G.seed >= 0) G.R0 = reach(blocked, G.seed);
  };
  return G;
}

// ---------------------------------------------------------------- curtains
function addCurtains(DB, st, dec, P, tier) {
  const r = P.r;
  const L = { x: dec.W, z: dec.D };
  for (const w of st.windows) {
    const n = w.axis === 'x' ? dec.D : dec.W; let sign = 0;
    if (w.fixed < 0.5) sign = 1; else if (w.fixed > n - 0.5) sign = -1;
    if (!sign || w.b - w.a < 0.6 || r() < (tier === 'low' ? 0.5 : 0.25)) continue;
    const lo = 0.16, hi = L[w.axis] - 0.16, col = r() < 0.7 ? P.pal.curtain : pick(r, PAL[tier].curtain);
    const o0 = w.fixed + sign * 0.15, o1 = w.fixed + sign * 0.19, lo_ = Math.min(o0, o1), hi_ = Math.max(o0, o1);
    const yb = w.y0 < 0.3 ? 0.03 : Math.max(0.03, w.y0 - 0.12), yt = Math.min(w.y1 + 0.18, dec.H - 0.1);
    const seg = (a, b, y0, y1, hex) => { a = Math.max(lo, a); b = Math.min(hi, b); if (b - a < 0.02) return;
      if (w.axis === 'x') DB.box(hex, a, y0, lo_, b, y1, hi_); else DB.box(hex, lo_, y0, a, hi_, y1, b); };
    const closed = r() < 0.2, span = w.b - w.a, pw = closed ? span * 0.5 + 0.1 : 0.3;
    seg(w.a - 0.2, w.a - 0.2 + pw + 0.2, yb, yt, col); seg(w.b + 0.2 - pw - 0.2, w.b + 0.2, yb, yt, col);
    seg(w.a - 0.25, w.b + 0.25, yt - 0.03, yt, 0x3a3a3e);
  }
}

// ---------------------------------------------------------------- main
export function decorate(api, door) {
  const t0 = performance.now();
  const dec = api.decor, tier = (dec && dec.tier) || api.tier || 'mid';
  const seed = hashStr('door:' + (door && door.id != null ? door.id : '0'));
  const rT = mulberry32(seed), rI = mulberry32(seed ^ 0x9e3779b9);
  const shell = tintShell(api, tier, rT);
  const handle = { drawCalls: 0, items: 0, ms: 0, palette: shell.pal, dispose() { shell.restore(); for (const m of handle.meshes) { m.parent?.remove(m); m.geometry.dispose(); } handle.mat?.dispose(); handle.meshes.length = 0; } };
  handle.meshes = []; handle.footprints = [];  // footprints: solid decor rects placed (local frame)
  if (!dec) return handle;
  const P = { pal: shell.pal, r: rI };
  const mat = handle.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  const high = tier === 'high', low = tier === 'low';

  dec.storeys.forEach((st) => {
    const DB = makeBucket(st.dy);
    const winSet = new Set(st.windows.map(w => w.rect).filter(Boolean));
    const solids = st.colliders.filter(c => !winSet.has(c));
    const all = st.colliders.slice();           // + placed items
    const grid = makeGrid(dec.bounds, st.colliders, dec.spawn);
    const hit = (a, b, m = 0.02) => a.minX < b.maxX + m && a.maxX > b.minX - m && a.minZ < b.maxZ + m && a.maxZ > b.minZ - m;
    const inter = (dec.interactables || []).map(i => i.position);
    const appr = (dec.interactables || []).filter(i => i.approach).map(i => i.approach);

    if (!high || rI() < 0.7) addCurtains(DB, st, dec, P, tier);

    for (const rc of st.rooms) {
      const type = rc[4], plan = ROOM_PLAN[type]; if (!plan) continue;
      const maxItems = high ? 1 : 3;
      let count = 0, art = 0;
      const jobs = [];
      const must = plan.must.filter(k => !(low && LOW_BAN.has(k)) && (!high || HIGH_OK.has(k)));
      if (must.length && (!high || rI() < 0.5)) jobs.push([pick(rI, must), 1]);
      for (const [k, p] of shuffle(rI, plan.opt)) {
        if (high && !HIGH_OK.has(k)) continue;
        if (low && LOW_BAN.has(k)) continue;
        jobs.push([k, high ? p * 0.5 : p]);
      }
      for (const [key, p] of jobs) {
        if (count >= maxItems + (high ? 1 : 0)) break;
        if (key === 'art' || key === 'photo') { if (high && art) continue; }
        else if (high && count - art >= 1) continue;
        if (p < 1 && rI() > p) continue;
        const it = ITEMS[key], ctx = { pal: shell.pal, r: rI, green: pick(rI, GREENS), hi: rI(), rot: 0 };
        const [rx0, rz0, rx1, rz1] = rc;
        // candidate spots along the four walls of the room rectangle
        const cands = [];
        for (const side of ['N', 'S', 'W', 'E']) {
          const alongX = side === 'N' || side === 'S', a0 = (alongX ? rx0 : rz0) + 0.12 + it.w / 2, a1 = (alongX ? rx1 : rz1) - 0.12 - it.w / 2;
          for (let a = a0; a <= a1 + 1e-6; a += 0.25) cands.push([side, a]);
        }
        let placed = false;
        for (const [side, a] of shuffle(rI, cands).slice(0, 40)) {
          const ox = side === 'W' ? rx0 + 0.12 : side === 'E' ? rx1 - 0.12 : a, oz = side === 'N' ? rz0 + 0.12 : side === 'S' ? rz1 - 0.12 : a;
          const map = (u, v) => side === 'N' ? [ox + u, oz + v] : side === 'S' ? [ox - u, oz - v] : side === 'W' ? [ox + v, oz + u] : [ox - v, oz - u];
          const bb = (u0, v0, u1, v1) => { const p = map(u0, v0), q = map(u1, v1); return { minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minZ: Math.min(p[1], q[1]), maxZ: Math.max(p[1], q[1]) }; };
          const d = it.d, fp = bb(-it.w / 2, 0, it.w / 2, d), room = { minX: rx0, maxX: rx1, minZ: rz0, maxZ: rz1 };
          if (fp.minX < room.minX || fp.maxX > room.maxX || fp.minZ < room.minZ || fp.maxZ > room.maxZ) continue;
          if (all.some(c => hit(fp, c))) continue;
          const back = bb(-it.w / 2, -0.14, it.w / 2, 0);
          const needWall = type !== 'terrace';
          if (needWall && !st.colliders.some(c => hit(back, c, 0))) continue;
          if (it.wall || it.tall) {
            if (st.windows.some(w => w.rect && hit(back, w.rect, 0.1))) continue;
            let ok = true; for (let k = 0; k <= 4 && ok; k++) { const [px, pz] = map(-it.w / 2 + 0.04 + (it.w - 0.08) * k / 4, -0.06); ok = solids.some(c => px >= c.minX && px <= c.maxX && pz >= c.minZ && pz <= c.maxZ); }
            if (!ok) continue;
          }
          const [cx, cz] = map(0, d / 2);
          if (inter.some(p => Math.hypot(p[0] - cx, p[2] - cz) < 1.0)) continue;
          if (!it.wall && appr.some(([ax, az]) => ax > fp.minX - 0.7 && ax < fp.maxX + 0.7 && az > fp.minZ - 0.7 && az < fp.maxZ + 0.7)) continue;   // keep interaction approach points free
          if (!it.wall && !grid.keepsWalkable(fp)) continue;
          // accept: build the piece through the (u,v) -> world mapper
          const rot = side === 'W' || side === 'E' ? Math.PI / 2 : 0; ctx.rot = rot;
          const M = {
            box(hex, u0, y0, v0, u1, y1, v1) { const p = map(u0, v0), q = map(u1, v1); DB.box(hex, Math.min(p[0], q[0]), y0, Math.min(p[1], q[1]), Math.max(p[0], q[0]), y1, Math.max(p[1], q[1])); },
            cyl(hex, u, y0, v, r_, h, seg, rt) { const p = map(u, v); DB.cyl(hex, p[0], y0, p[1], r_, h, seg, rt); },
            sphere(hex, u, y, v, r_) { const p = map(u, v); DB.sphere(hex, p[0], y, p[1], r_); },
            torus(hex, u, y, v, R, t, rt) { const p = map(u, v); DB.torus(hex, p[0], y, p[1], R, t, rt); },
          };
          it.build(M, ctx);
          if (!it.wall) { all.push(fp); grid.commit(fp); handle.footprints.push(fp); }
          else all.push(fp);
          count++; if (key === 'art' || key === 'photo') art++;
          handle.items++; placed = true; break;
        }
        void placed;
      }
    }
    const mesh = DB.build(mat);
    if (mesh) { st.parent.add(mesh); handle.meshes.push(mesh); handle.drawCalls++; }
  });
  handle.ms = performance.now() - t0;
  return handle;
}
