// =====================================================================
//  Shared parts for the parametric dwellings (dwelling.js):
//  tier-driven materials, extra procedural textures, a rotated "room frame"
//  and per-room-type furnishers. Furnishers work in a local frame where the
//  room's door/clear side is v = d (south), the back wall is v = 0, u runs left->right.
// =====================================================================
import * as THREE from 'three';
import { canvasTex, woodTexture, tileTexture } from './common.js';
import { mulberry32 } from '../../core/rng.js';

export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------- textures ----------------
function marbleTex(base = '#ece8e0') {
  return canvasTex(256, (g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    const r = mulberry32(21);
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = `rgba(110,110,120,${0.08 + r() * 0.14})`; g.lineWidth = 0.6 + r() * 1.4; g.beginPath();
      let x = r() * s, y = r() * s; g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (r() - 0.3) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = 'rgba(80,80,80,0.5)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s); g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  });
}
function linoTex(base = '#9a9a82') {
  return canvasTex(128, (g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    const r = mulberry32(5);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${(r() * 0.12).toFixed(3)})`; g.fillRect(r() * s, r() * s, 1 + r() * 3, 1 + r() * 2); }
    g.fillStyle = 'rgba(40,30,20,0.18)'; g.beginPath(); g.ellipse(s * 0.3, s * 0.65, 22, 10, 0.4, 0, 7); g.fill();
  });
}
function tatamiTex() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#c4c28a'; g.fillRect(0, 0, s, s);
    const r = mulberry32(9);
    for (let m = 0; m < 2; m++) {
      const x0 = m * s / 2;
      g.fillStyle = m ? '#bdbb82' : '#c9c78f'; g.fillRect(x0, 0, s / 2, s);
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(90,90,40,${r() * 0.12})`; g.fillRect(x0 + r() * s / 2, 0, 1, s); }
      g.fillStyle = '#2b3a2c'; g.fillRect(x0, 0, 5, s); g.fillRect(x0 + s / 2 - 5, 0, 5, s);
    }
  });
}
function grassTex() {
  return canvasTex(128, (g, s) => {
    g.fillStyle = '#5e8a47'; g.fillRect(0, 0, s, s);
    const r = mulberry32(4);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '30,70,20' : '120,160,70'},0.35)`; g.fillRect(r() * s, r() * s, 1, 2 + r() * 3); }
  }, 1);
}

// ---------------- palettes (per tier x variant) ----------------
const PAL = {
  high: [
    { wall: 0xf3eee4, accent: 0x34495a, sofa: 0xc9c1b2, sofa2: 0x2f4a5f, bed: 0xe9e5dc, wood: 0x6a4a31, floor: '#8a5d3a' },
    { wall: 0xefeae0, accent: 0x7a6a50, sofa: 0x8f9a94, sofa2: 0xb4553a, bed: 0xe2dccf, wood: 0x4b3a2a, floor: '#6f4a2c' },
    { wall: 0xf5f2ea, accent: 0x4a5a48, sofa: 0xb59a7e, sofa2: 0x3a4a3a, bed: 0xe8e2d6, wood: 0x7a5a3a, floor: '#a47a52' },
  ],
  mid: [
    { wall: 0xf1e9da, accent: 0xd9b48f, sofa: 0x7d8f7a, sofa2: 0xb5835a, bed: 0xe9e2d4, wood: 0xa97c50, floor: '#b98b5a' },
    { wall: 0xeee8dc, accent: 0xc9d3c4, sofa: 0xb5835a, sofa2: 0x6f86a0, bed: 0xdfe6ee, wood: 0x9a7048, floor: '#c29866' },
    { wall: 0xf2ebdf, accent: 0xe3c9c0, sofa: 0x6f86a0, sofa2: 0x7d8f7a, bed: 0xf0e4d0, wood: 0x8c6a46, floor: '#a97f55' },
  ],
  low: [
    { wall: 0xc9bfa6, accent: 0x9aa28a, sofa: 0x8a5a4a, sofa2: 0x6a6a5a, bed: 0xb8b2a0, wood: 0x8a6a48, floor: '#9a9a82' },
    { wall: 0xcfc6ae, accent: 0x8f9a9a, sofa: 0x5f6a5a, sofa2: 0x8a6a50, bed: 0xc2b9a4, wood: 0x7a5e44, floor: '#a39b84' },
    { wall: 0xc4b9a0, accent: 0xa89a7a, sofa: 0x7a6a5a, sofa2: 0x50606a, bed: 0xbab29a, wood: 0x806248, floor: '#8f9078' },
  ],
};

export function makeMats(tier, variant) {
  const p = PAL[tier][variant];
  const low = tier === 'low', high = tier === 'high';
  const L = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0, ...o });
  const mats = {
    wall: L(p.wall), accent: L(p.accent), ceil: L(low ? 0xd2cbb6 : 0xfaf6ee),
    floorWood: L(0xffffff, { map: woodTexture(p.floor, low ? 0.2 : 0.12), roughness: high ? 0.35 : 0.55 }),
    floorTile: L(0xffffff, { map: tileTexture(low ? '#a9a590' : high ? '#8d8f93' : '#dcd9cf', low ? '#5f5b50' : '#8c897f', low ? 3 : 4), roughness: high ? 0.3 : 0.5 }),
    floorMain: high ? L(0xffffff, { map: marbleTex(), roughness: 0.18, metalness: 0.05 }) : low ? L(0xffffff, { map: linoTex(p.floor), roughness: 0.7 }) : null,
    floorTatami: L(0xffffff, { map: tatamiTex(), roughness: 0.95 }),
    grass: L(0xffffff, { map: grassTex() }),
    concrete: L(0x9a9a98), stone: L(0x8a8780, { roughness: 0.9 }), deck: L(0x8a6a48),
    wood: L(p.wood, { roughness: 0.6 }), darkWood: L(0x54392a, { roughness: 0.55 }),
    fabric: L(p.sofa), fabric2: L(p.sofa2), bedding: L(p.bed), rug: L(high ? 0xd8cfbd : low ? 0x7a6a58 : 0xcfc3ad),
    white: L(0xf4f4f0, { roughness: 0.35 }), steel: L(0xb9bec4, { roughness: 0.3, metalness: 0.7 }), black: L(0x1a1c20, { roughness: 0.4 }),
    frame: L(high ? 0x2a2c30 : 0xe9e9e6, { roughness: 0.5 }), plant: L(0x4f7a45), pot: L(0xb5603c), paper: L(0xece4cc, { roughness: 1 }),
    art1: L(0xc9553a), art2: L(0x3f6f8f), art3: L(0xd9b44a),
    stain: L(0x3a2a1a, { transparent: true, opacity: 0.45, depthWrite: false }),
    cardboard: L(0xa88a5a, { roughness: 1 }), 
    glass: new THREE.MeshStandardMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }),
    screen: new THREE.MeshBasicMaterial({ color: 0x1e3550 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.6, 1.2) }),
  };
  if (!mats.floorMain) mats.floorMain = mats.floorWood;
  return mats;
}

/** which floor material a room type gets */
export function floorKey(type, tier) {
  switch (type) {
    case 'tatami': return 'floorTatami';
    case 'garden': return 'grass';
    case 'terrace': return tier === 'high' ? 'deck' : 'floorTile';
    case 'kitchen': case 'bath': case 'genkan': return 'floorTile';
    case 'living': case 'dining': case 'hall': case 'landing': case 'loft': return tier === 'mid' ? 'floorWood' : 'floorMain';
    default: return tier === 'low' ? 'floorMain' : 'floorWood';
  }
}

// ---------------- room frame ----------------
export function frame(B, rect, side, rnd, tier, H) {
  const [x0, z0, x1, z1] = rect;
  const W = x1 - x0, Dd = z1 - z0;
  let w = W, d = Dd, mp;
  switch (side) {
    case 'n': mp = (u, v) => [x1 - u, z1 - v]; break;
    case 'e': w = Dd; d = W; mp = (u, v) => [x0 + v, z0 + u]; break;
    case 'w': w = Dd; d = W; mp = (u, v) => [x1 - v, z1 - u]; break;
    default: mp = (u, v) => [x0 + u, z0 + v];
  }
  const F = {
    w, d, rnd, tier, H, low: tier === 'low', high: tier === 'high', m: 0.14, mp,
    box(key, u0, y0, v0, u1, y1, v1, col = false) {
      const [xa, za] = mp(u0, v0), [xb, zb] = mp(u1, v1);
      B.box(key, Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), col); return F;
    },
    cyl(key, u, y0, v, r, h, seg = 12, rTop = r) { const [x, z] = mp(u, v); B.cyl(key, x, y0, z, r, h, seg, rTop); return F; },
    sphere(key, u, y, v, r) { const [x, z] = mp(u, v); B.sphere(key, x, y, z, r); return F; },
    pick: (a) => a[Math.floor(rnd() * a.length)],
    rr: (a, b) => a + (b - a) * rnd(),
  };
  return F;
}

// ---------------- small reusable items ----------------
const plant = (F, u, v, s = 1) => { if (F.high) s = Math.min(s, 1.15); F.cyl('pot', u, 0, v, 0.2 * s, 0.35 * s, 10, 0.15 * s); F.sphere('plant', u, 0.8 * s, v, 0.3 * s); if (s > 1.2) F.sphere('plant', u, 1.25 * s, v, 0.24 * s); };
const art = (F, u, y, w, h, key, v = 0.0) => { F.box('frame', u - w / 2, y, v + 0.12, u + w / 2, y + h, v + 0.16); F.box(key, u - w / 2 + 0.05, y + 0.05, v + 0.16, u + w / 2 - 0.05, y + h - 0.05, v + 0.17); };
const shelf = (F, u0, u1, v0, v1, h, rows = 5) => { // bookcase along a wall (u or v extent decides); books in bands
  F.box('wood', u0, 0, v0, u1, h, v1, true);
  const alongU = (u1 - u0) > (v1 - v0);
  for (let i = 0; i < rows; i++) { const y = 0.35 + i * (h - 0.5) / rows; const k = ['art1', 'art2', 'art3'][i % 3];
    if (alongU) F.box(k, u0 + 0.05, y, v0 + (v1 - v0) * 0.5, u1 - 0.05, y + 0.22, v1 + 0.01); else F.box(k, u0 + (u1 - u0) * 0.5, y, v0 + 0.05, u1 + 0.01, y + 0.22, v1 - 0.05); }
};
function mess(F, n) { // low tier clutter + stains on the floor
  const { w, d } = F;
  for (let i = 0; i < n; i++) {
    const u = F.rr(0.3, w - 0.8), v = F.rr(0.4, d - 1.2), s = F.rr(0.25, 0.55);
    if (i % 3 === 2) F.box('stain', u, 0.012, v, u + s * 1.6, 0.016, v + s * 1.2);
    else F.box('cardboard', u, 0, v, u + s, F.rr(0.2, 0.5), v + s * 0.8);
  }
}
const tvUnit = (F, cx, big) => {
  const tw = big ? 2.4 : F.low ? 1.1 : 1.6, m = F.m;
  F.box('darkWood', cx - tw / 2, 0, m, cx + tw / 2, 0.5, m + 0.4, true);
  const sw = big ? 1.1 : F.low ? 0.45 : 0.7;
  F.box('black', cx - sw, 0.5, m + 0.1, cx + sw, 0.5 + sw * 0.6 + 0.12, m + 0.16);
  F.box('screen', cx - sw + 0.03, 0.53, m + 0.16, cx + sw - 0.03, 0.5 + sw * 0.6 + 0.09, m + 0.165);
};

// ---------------- furnishers ----------------
export const FURN = {
  living(F) {
    const { w, d, m } = F, cx = w / 2, hi = F.high, lo = F.low;
    const sv = Math.max(1.9, Math.min(d - 1.5, hi ? 3.4 : 3.0));
    const rw = Math.min(w - 1.0, hi ? 3.6 : 2.6);
    F.box('rug', cx - rw / 2, 0.01, sv - 1.9, cx + rw / 2, 0.03, sv + 0.9);
    tvUnit(F, cx, hi);
    if (hi) art(F, cx, 1.5, 1.8, 0.9, F.pick(['art1', 'art2', 'art3']));
    const sw = lo ? 1.0 : hi ? 1.15 : 1.1, type = hi ? 'L' : F.pick(['two', 'L', 'chair']);
    // sofa faces the TV (back wall): back rest toward the door side
    F.box('fabric', cx - sw - 0.1, 0, sv, cx + sw + 0.1, 0.42, sv + 0.95, true);
    F.box('fabric', cx - sw - 0.1, 0.42, sv + 0.75, cx + sw + 0.1, 0.88, sv + 0.95);
    F.box('fabric', cx - sw - 0.1, 0.42, sv, cx - sw + 0.1, 0.62, sv + 0.75); F.box('fabric', cx + sw - 0.1, 0.42, sv, cx + sw + 0.1, 0.62, sv + 0.75);
    if (!hi) F.box('bedding', cx - 0.6, 0.42, sv + 0.2, cx - 0.2, 0.7, sv + 0.6);
    if (type === 'L' && !lo && !hi) { F.box('fabric', cx + sw + 0.1, 0, sv - 0.9, cx + sw + 0.95, 0.42, sv + 0.95, true); F.box('fabric', cx + sw + 0.75, 0.42, sv - 0.9, cx + sw + 0.95, 0.88, sv + 0.95); }
    if (type === 'chair' || hi) { const ux = hi ? cx - 1.9 : cx - sw - 1.0; F.box('fabric2', ux - 0.4, 0, sv - 1.5, ux + 0.4, 0.42, sv - 0.7, true); F.box('fabric2', ux - 0.4, 0.42, sv - 0.7 - 0.0, ux + 0.4, 0.85, sv - 0.62); }
    F.box('wood', cx - 0.6, 0, sv - 1.3, cx + 0.6, hi ? 0.34 : 0.4, sv - 0.55, true);
    if (hi) { /* clean low table top, no clutter */ }
    else F.box('white', cx - 0.3, 0.4, sv - 1.1, cx - 0.05, 0.44, sv - 0.8);
    if (!hi) { F.cyl('black', m + 0.3, 0, d - 1.2 < sv + 1.0 ? sv + 0.9 : d - 1.2, 0.04, 1.5); F.cyl('lamp', m + 0.3, 1.5, d - 1.2 < sv + 1.0 ? sv + 0.9 : d - 1.2, 0.17, 0.2, 12); }
    plant(F, w - m - 0.35, m + 0.35, 1);
    if (hi) { /* one feature plant + art only */ }
    else if (!lo && F.rnd() < 0.6) plant(F, m + 0.3, m + 0.3);
    if (lo) mess(F, 4);
  },
  dining(F) {
    const { w, d } = F, cx = w / 2, cz = Math.min(d / 2, d - 2.0), hi = F.high, lo = F.low;
    const tl = hi ? 2.3 : lo ? 1.4 : 1.8, tw = hi ? 0.95 : lo ? 0.8 : 0.95, vertical = w < tl + 2.2;
    const [a, b] = vertical ? [tw, tl] : [tl, tw];
    F.box('wood', cx - a / 2, 0.72, cz - b / 2, cx + a / 2, 0.77, cz + b / 2, true);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box('wood', cx + sx * (a / 2 - 0.06) - 0.03, 0, cz + sz * (b / 2 - 0.06) - 0.03, cx + sx * (a / 2 - 0.06) + 0.03, 0.72, cz + sz * (b / 2 - 0.06) + 0.03);
    const n = hi ? 2 : lo ? 1 : 2;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = (i - (n - 1) / 2) * (vertical ? b : a) / (n) * 0.9;
      const cu = vertical ? cx + s * (a / 2 + 0.28) : cx + t, cv = vertical ? cz + t : cz + s * (b / 2 + 0.28);
      F.box('fabric2', cu - 0.2, 0, cv - 0.2, cu + 0.2, 0.45, cv + 0.2);
      if (vertical) F.box('wood', s > 0 ? cu + 0.16 : cu - 0.2, 0.45, cv - 0.2, s > 0 ? cu + 0.2 : cu - 0.16, 0.9, cv + 0.2);
      else F.box('wood', cu - 0.2, 0.45, s > 0 ? cv + 0.16 : cv - 0.2, cu + 0.2, 0.9, s > 0 ? cv + 0.2 : cv - 0.16);
    }
    if (hi) { F.box('darkWood', m0(F), 0, F.m, m0(F) + 1.4, 0.8, F.m + 0.42, true); }
    if (lo) mess(F, 2);
  },
  kitchen(F) {
    const { w, d, m } = F, hi = F.high, lo = F.low, len = Math.min(w - 2 * m, hi ? 4.2 : 3.4);
    const u0 = m + (w - 2 * m - len) / 2 + (hi ? 0.0 : 0);
    F.box('white', u0, 0, m, u0 + len, 0.88, m + 0.62, true);
    F.box(hi ? 'black' : 'steel', u0, 0.88, m, u0 + len, 0.92, m + 0.64);
    if (!hi) F.box('black', u0 + len * 0.55, 0.925, m + 0.1, u0 + len * 0.55 + 0.6, 0.935, m + 0.52);
    F.box('steel', u0 + len * 0.2, 0.9, m + 0.15, u0 + len * 0.2 + 0.4, 0.93, m + 0.5);
    if (!lo) F.box('white', u0 + len - (hi ? 0.9 : 1.2), 1.55, m, u0 + len, hi ? 2.0 : 2.15, m + 0.4); else F.box('white', u0 + len - 0.8, 1.6, m, u0 + len, 2.0, m + 0.35);
    // fridge in the corner on the side wall
    F.box(lo ? 'white' : 'steel', m, 0, m + 0.7, m + 0.7, hi ? 2.0 : lo ? 1.5 : 1.8, m + 1.4, true);
    if (d > 2.6 && !hi) F.box('white', w - m - 0.62, 0, m + 0.62, w - m, 0.88, Math.min(d - 1.2, m + 2.0), true), F.box(hi ? 'black' : 'steel', w - m - 0.64, 0.88, m + 0.62, w - m, 0.92, Math.min(d - 1.2, m + 2.0));
    if (hi && w > 3.4 && d > 3.4) { // island with stools
      const iu = w / 2 - 1.0, iv = Math.min(d - 1.4, 2.0);
      F.box('white', iu, 0, iv, iu + 2.0, 0.9, iv + 0.8, true); F.box('black', iu - 0.03, 0.9, iv - 0.03, iu + 2.03, 0.94, iv + 0.83);
      for (const k of [0.5, 1.5]) { F.cyl('black', iu + k, 0, iv + 1.1, 0.03, 0.62); F.cyl('fabric2', iu + k, 0.62, iv + 1.1, 0.17, 0.08); }
    }
    if (lo) { F.box('stain', m + 0.3, 0.012, m + 1.6, m + 1.0, 0.016, m + 2.3); mess(F, 2); }
  },
  bed(F) {
    const { w, d, m } = F, hi = F.high, lo = F.low;
    const bw = hi ? 1.9 : lo ? 1.3 : 1.6, bl = hi ? 2.15 : 2.0;
    const wardrobeW = w >= bw + 2.6 ? 0.62 : 0;
    const u0 = w - m - bw - (wardrobeW ? 0.5 : 0.5) - (w > bw + 2.6 ? 0.0 : 0); const bu = Math.max(m + 0.5 + wardrobeW, Math.min(u0, w - m - bw - 0.5));
    F.box('darkWood', bu, 0, m, bu + bw, 0.35, m + bl, true);
    F.box('bedding', bu + 0.05, 0.35, m + 0.05, bu + bw - 0.05, lo ? 0.5 : 0.58, m + bl - 0.05);
    F.box('darkWood', bu - 0.03, 0.35, m, bu + bw + 0.03, hi ? 1.25 : 1.0, m + 0.1);
    F.box('white', bu + 0.15, 0.58, m + 0.15, bu + bw / 2 - 0.05, 0.7, m + 0.65); if (!lo && !hi) F.box('white', bu + bw / 2 + 0.05, 0.58, m + 0.15, bu + bw - 0.15, 0.7, m + 0.65);
    if (!lo && !hi) F.box('fabric2', bu, 0.58, m + bl - 0.7, bu + bw, 0.62, m + bl - 0.1);
    for (const nu of hi ? [bu - 0.5] : [bu - 0.5, bu + bw + 0.02]) if (nu > m && nu + 0.48 < w - m) { F.box('wood', nu, 0, m, nu + 0.48, 0.5, m + 0.4, true); if (!lo || nu > bu) F.cyl('lamp', nu + 0.24, 0.5, m + 0.2, 0.07, 0.25, 8); }
    if (wardrobeW) { F.box('wood', m, 0, 1.0, m + wardrobeW, hi ? 2.05 : 2.2, Math.min(d - 1.0, 3.4), true); F.box('darkWood', m + wardrobeW - 0.01, 0.1, 1.0 + 0.02, m + wardrobeW + 0.01, 2.1, 1.02); }
    else if (d > m + bl + 1.6) F.box('wood', w - m - 0.5, 0, m + bl + 0.15, w - m, 2.1, d - 0.9, true);
    F.box('rug', bu + 0.2, 0.01, m + bl * 0.55, bu + bw + 0.7 > w ? w - m : bu + bw + 0.7, 0.03, m + bl + 0.8);
    if (hi) art(F, bu + bw / 2, 1.4, 1.5, 0.8, 'art2');
    if (lo) mess(F, 3);
  },
  bed2(F) {
    const { w, d, m } = F, lo = F.low, hi = F.high;
    F.box('wood', m, 0, m, m + 0.95, 0.32, m + 1.95, true);
    F.box('bedding', m + 0.04, 0.32, m + 0.04, m + 0.91, 0.5, m + 1.91); F.box('white', m + 0.15, 0.5, m + 0.1, m + 0.8, 0.62, m + 0.6);
    if (hi) { F.box('wood', m + 1.1, 0, m, m + 1.55, 0.5, m + 0.4, true); F.cyl('lamp', m + 1.325, 0.5, m + 0.2, 0.07, 0.25, 8); F.box('wood', w - m - 0.55, 0, Math.min(d - 1.8, m + 1.4), w - m, 2.0, d - 1.0, true); return; }
    const du = Math.max(m + 1.3, w - m - 1.5);
    F.box('wood', du, 0.72, m, w - m, 0.76, m + 0.6, true); F.box('wood', du, 0, m, du + 0.05, 0.72, m + 0.6); F.box('wood', w - m - 0.05, 0, m, w - m, 0.72, m + 0.6);
    F.box('black', du + 0.4, 0.76, m + 0.25, du + 0.85, 1.05, m + 0.3); F.box('screen', du + 0.42, 0.78, m + 0.24, du + 0.83, 1.03, m + 0.25);
    F.box('fabric2', du + 0.4, 0, m + 0.7, du + 0.85, 0.45, m + 1.15);
    F.box('wood', w - m - 0.55, 0, Math.min(d - 1.8, m + 1.4), w - m, 2.0, d - 1.0, true);
    if (lo) mess(F, 3);
  },
  study(F) {
    const { w, d, m } = F, hi = F.high, lo = F.low;
    F.box('darkWood', m + 0.2, 0.72, m, Math.min(w - m, m + 1.9), 0.77, m + 0.75, true);
    F.box('darkWood', m + 0.2, 0, m, m + 0.26, 0.72, m + 0.75); F.box('darkWood', Math.min(w - m, m + 1.9) - 0.06, 0, m, Math.min(w - m, m + 1.9), 0.72, m + 0.75);
    F.box('black', m + 0.7, 0.77, m + 0.35, m + 1.3, 1.1, m + 0.4); F.box('screen', m + 0.72, 0.79, m + 0.34, m + 1.28, 1.08, m + 0.35);
    F.box('fabric2', m + 0.75, 0, m + 0.9, m + 1.25, 0.46, m + 1.4); F.box('fabric2', m + 0.75, 0.46, m + 1.3, m + 1.25, 0.95, m + 1.4);
    if (w > 3.0 && !hi) shelf(F, w - m - 0.35, w - m, m + 0.1, Math.max(m + 1.4, d - 1.2), 2.2);
    if (hi) art(F, w / 2, 1.5, 0.9, 0.7, 'art3');
    else if (!lo) F.box('rug', 0.5, 0.01, 1.2, Math.min(w - 0.4, 2.2), 0.03, 2.4);
    if (lo) mess(F, 4);
  },
  bath(F, o = {}) {
    const { w, d, m } = F, hi = F.high, lo = F.low;
    const tl = hi ? 1.9 : 1.55;
    F.box('white', m, 0, m, m + 0.8, 0.55, m + tl, true); F.box('steel', m + 0.06, 0.55, m + 0.06, m + 0.74, 0.57, m + tl - 0.06);
    if (hi) F.box('glass', m + 0.82, 0, m, m + 0.86, 2.0, m + tl);
    const bu = Math.max(m + 1.0, w - m - 0.6);
    F.box('white', bu - 0.3, 0.8, m, bu + 0.3, 0.85, m + 0.45, true); F.box('wood', bu - 0.3, 0, m, bu + 0.3, 0.8, m + 0.45);
    F.box('glass', bu - 0.25, 1.1, m, bu + 0.25, 1.8, m + 0.02);
    if (false) { const b2 = bu - 0.8; F.box('white', b2 - 0.3, 0.8, m, b2 + 0.3, 0.85, m + 0.45, true); F.box('wood', b2 - 0.3, 0, m, b2 + 0.3, 0.8, m + 0.45); }
    const tu = w - m - 0.5, tv = Math.min(d - 0.9, m + tl + 0.6);
    F.box('white', tu, 0, tv, tu + 0.4, 0.4, tv + 0.5, true); F.box('white', tu, 0.4, tv + 0.35, tu + 0.4, 0.9, tv + 0.5);
    if (w > 2.0 && !hi) F.box('white', m, 0, Math.min(d - 1.0, m + tl + 0.2), m + 0.6, 0.9, Math.min(d - 0.3, m + tl + 0.85), true); // washer
    if (!hi) F.box('rug', w / 2 - 0.3, 0.03, d - 1.1, w / 2 + 0.3, 0.05, d - 0.6);
    if (lo) { F.box('stain', m + 0.9, 0.032, m + 0.3, m + 1.5, 0.036, m + 0.9); F.box('stain', w / 2, 0.03, d / 2, w / 2 + 0.5, 0.034, d / 2 + 0.4); }
  },
  toilet(F) {
    const { w, d, m } = F;
    F.box('white', w / 2 - 0.2, 0, m, w / 2 + 0.2, 0.4, m + 0.55, true); F.box('white', w / 2 - 0.2, 0.4, m, w / 2 + 0.2, 0.9, m + 0.2);
    if (w > 1.4) F.box('white', w - m - 0.4, 0.8, m + 0.4, w - m, 0.85, m + 0.9, true);
    if (F.low) { F.box('stain', 0.2, 0.012, d - 1.0, 0.9, 0.016, d - 0.4); F.box('cardboard', m, 0, d - 0.8, m + 0.5, 0.4, d - 0.3); }
  },
  hall(F) {
    const { w, d, m } = F;
    if (F.high) F.box('wood', m, 0.9, m, Math.min(w - m, m + 1.2), 0.96, m + 0.3); // wall-mounted shelf: keeps the kitchen->bath passage open
    else F.box('wood', m, 0, m, Math.min(w - m, m + 1.4), 0.85, m + 0.38, true);
    if (F.high) art(F, m + 0.7, 1.2, 0.8, 1.2, 'art3');
    else if (!F.low && w > 2.5) plant(F, m + 1.9, m + 0.35);
    else if (F.low) mess(F, 2);
  },
  genkan(F) { // door wall = v 0 here is irrelevant; shoe cabinet along the right wall
    const { w, d, m } = F;
    F.box('wood', w - m - 0.4, 0, 0.8, w - m, F.high ? 1.1 : 0.95, Math.max(1.6, d - 0.5), true);
    F.box('wood', m, 0.0, 0.0, w - 0.6, 0.18, 0.6); // raised step toward the interior
    for (let i = 0; i < (F.low ? 4 : F.high ? 0 : 2); i++) { const u = F.rr(m + 0.2, w - 1.0), v = F.rr(1.2, d - 0.6); F.box(i % 2 ? 'black' : 'fabric2', u, 0.02, v, u + 0.12, 0.08, v + 0.28); }
    if (F.low) F.box('cardboard', m, 0, d - 0.9, m + 0.45, 0.4, d - 0.4);
    if (!F.high) F.cyl('steel', w - m - 0.9, 0, 0.6, 0.1, 0.5, 8);
  },
  tatami(F) {
    const { w, d, m } = F, hi = F.high, lo = F.low;
    const cx = w / 2, cz = d / 2;
    F.box('wood', cx - 0.5, 0.0, cz - 0.5, cx + 0.5, 0.32, cz + 0.5, true);
    F.box('wood', cx - 0.55, 0.32, cz - 0.55, cx + 0.55, 0.36, cz + 0.55);
    if (!lo) F.box('fabric2', cx - 0.7, 0.36, cz - 0.7, cx + 0.7, 0.4, cz + 0.7);
    for (const [a, b] of hi ? [[-0.9, 0], [0.9, 0]] : [[-0.9, 0], [0.9, 0], [0, 0.9]]) F.box('fabric', cx + a - 0.25, 0.0, cz + b - 0.25, cx + a + 0.25, 0.07, cz + b + 0.25);
    F.box('darkWood', m, 0, m, Math.min(w - m, m + 1.2), 1.1, m + 0.45, true);              // tansu
    if (hi && w > 3.2) { // tokonoma alcove with scroll + ikebana
      F.box('darkWood', w - m - 1.4, 0, m, w - m, 0.14, m + 0.6); F.box('paper', w - m - 1.2, 1.0, m, w - m - 0.4, 2.0, m + 0.02);
      F.box('frame', w - m - 0.85, 0.14, m + 0.2, w - m - 0.75, 0.55, m + 0.3); F.sphere('plant', w - m - 0.8, 0.7, m + 0.25, 0.2);
    } else if (lo) { F.box('black', w - m - 0.6, 0, m, w - m, 0.9, m + 0.35); F.box('stain', cx + 1.0, 0.012, cz - 1.4, cx + 1.8, 0.016, cz - 0.7); }
    if (lo) mess(F, 2);
  },
  terrace(F) {
    const { w, d, m } = F;
    F.box('glass', 0, 0, 0.02, w, 1.1, 0.04); F.box('steel', 0, 1.1, 0.0, w, 1.14, 0.06);   // railing on the far edge (v = 0)
    F.box('wood', 0.8, 0, d / 2 - 0.5, 1.5, 0.4, d / 2 + 0.5, true);
    if (w > 4) { F.box('wood', w - 2.2, 0.72, 0.5, w - 1.2, 0.76, 1.4, true); for (const [a, b] of F.high ? [[-0.3, 0.95], [1.3, 0.95]] : [[-0.3, 0.95], [1.3, 0.95], [0.5, 1.7]]) F.box('fabric2', w - 1.7 + a - 0.2, 0, b - 0.2, w - 1.7 + a + 0.2, 0.45, b + 0.2); }
    plant(F, w - 0.4, 0.3 + 0.35, 1.6); plant(F, 0.5, 0.45, 1.2);
  },
  garden(F, o = {}) {
    const { w, d } = F; const pu = o.pathU ?? w / 2; // garden is south of the house: v = 0 is the house wall, v = d the gate
    F.box('stone', pu - 0.6, 0.0, 0, pu + 0.6, 0.04, d, false);
    for (let i = 0; i < 5; i++) F.box('concrete', pu - 0.6 - 0.02, 0.04, 0.3 + i * (d - 0.6) / 5, pu + 0.62, 0.05, 0.3 + i * (d - 0.6) / 5 + 0.05);
    F.box('plant', 0.0, 0, 0.0, 0.5, 0.9, d); F.box('plant', w - 0.5, 0, 0.0, w, 0.9, d);
    F.box('stone', 0, 0, d - 0.1, pu - 0.9, 1.1, d); F.box('stone', pu + 0.9, 0, d - 0.1, w, 1.1, d);
    F.box('darkWood', pu - 0.9, 0, d - 0.12, pu - 0.8, 1.6, d - 0.02); F.box('darkWood', pu + 0.8, 0, d - 0.12, pu + 0.9, 1.6, d - 0.02);
    for (const [u, v, s] of [[pu + 2.6, 1.4, 1.0], [w - 1.2, 2.2, 0.8], [pu + 3.6, d - 1.5, 0.7]]) { F.cyl('darkWood', u, 0, v, 0.1 * s + 0.05, 2.0 * s + 0.6, 7); F.sphere('plant', u, 2.4 * s + 0.6, v, 0.9 * s + 0.4); F.sphere('plant', u + 0.3, 2.0 * s + 0.5, v - 0.2, 0.6 * s + 0.3); }
    F.box('stone', w - 2.2, 0, d - 1.4, w - 1.9, 0.9, d - 1.1); F.sphere('lamp', w - 2.05, 1.0, d - 1.25, 0.14);
    F.box('stone', pu + 1.2, 0, 1.4, pu + 2.6, 0.12, 2.6);
    F.cyl('stone', pu + 4.2, 0, 3.0, 0.5, 0.2, 12);
  },
  loft(F) {
    const { w, d, m } = F, hi = F.high;
    const cx = w / 2;
    F.box('rug', cx - 1.2, 0.01, d - 3.6, cx + 1.2, 0.03, d - 1.4);
    F.box('fabric', cx - 1.1, 0, d - 1.4, cx + 1.1, 0.42, d - 0.5, true); F.box('fabric', cx - 1.1, 0.42, d - 0.7, cx + 1.1, 0.85, d - 0.5);
    F.box('wood', cx - 0.6, 0, d - 2.7, cx + 0.6, 0.4, d - 2.0, true);
    tvUnit(F, cx, hi);
    if (!hi) { F.box('darkWood', m, 0.72, 1.0, m + 0.65, 0.76, Math.min(d - 3.8, 2.4) < 1.6 ? 1.8 : 2.4, true); F.box('fabric2', m + 0.7, 0, 1.3, m + 1.15, 0.45, 1.75); }
    plant(F, w - m - 0.35, m + 0.4, hi ? 1.4 : 1);
    if (hi) art(F, cx, 1.6, 1.5, 0.8, 'art1');
  },
  landing(F) {
    const { w, d, m } = F;
    F.box('wood', m + 0.2, 0, d - 0.7, m + 1.6, 0.45, d - 0.25, true); plant(F, w - 1.2, m + 0.4, F.high ? 1.5 : 1);
    if (F.high) art(F, w / 2, 1.3, 1.2, 0.8, 'art2');
  },
};
// FURN.dining helper (bench-free chair back placement kept simple)
function m0(F) { return F.w - F.m - 1.6 > 0.5 ? F.w - F.m - 1.6 : F.m; }
