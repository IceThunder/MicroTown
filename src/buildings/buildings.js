// =====================================================================
//  Generic buildings (all GENERIC_USES lots). Geometry is written directly into
//  per-chunk / per-material growable buffers (no per-building Mesh objects).
// =====================================================================
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';
import { GENERIC_USES } from '../plan/cityPlan.js';
import { hollowShopLots, layoutShopRow, shellTileKey, SHOP_TOP } from '../hollow/lots.js';
import { metroStreetLayout } from '../hollow/city/metro.js';
import { carveRects } from '../hollow/city/undergroundLinks.js';

const CHUNK = 480;
let NIGHT = [0.3, 0.6]; // per-building [lit density, warmth] (window shader)
const BASE = 0.15;

// ---------- growable buffers ----------
class Buf {
  constructor(T, n) { this.T = T; this.a = new T(n); this.n = 0; }
  push(v) {
    if (this.n >= this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  }
}
class Batch {
  constructor() {
    this.pos = new Buf(Float32Array, 3000); this.nor = new Buf(Float32Array, 3000);
    this.uv = new Buf(Float32Array, 2000); this.col = new Buf(Float32Array, 3000);
    this.idx = new Buf(Uint32Array, 3000); this.nt = new Buf(Float32Array, 2000); this.nv = 0;
  }
  vert(x, y, z, nx, ny, nz, u, v, c) {
    this.pos.push(x); this.pos.push(y); this.pos.push(z);
    this.nor.push(nx); this.nor.push(ny); this.nor.push(nz);
    this.uv.push(u); this.uv.push(v);
    this.col.push(c[0]); this.col.push(c[1]); this.col.push(c[2]);
    this.nt.push(NIGHT[0]); this.nt.push(NIGHT[1]);
    return this.nv++;
  }
  get tris() { return this.idx.n / 3; }
}

// ---------- colour helpers ----------
const _c = new THREE.Color();
const ccache = new Map();
function C(hex) {
  let v = ccache.get(hex);
  if (!v) { _c.setHex(hex); v = [_c.r, _c.g, _c.b]; ccache.set(hex, v); }
  return v;
}
function shade(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
const pick = (r, a) => a[Math.floor(r() * a.length)];

// ---------- primitive emitters (world space) ----------
let REF = [0, 0, 0];
function quad(B, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, col, u0 = 0, v0 = 0, u1 = 0, v1 = 0) {
  let ux = bx - ax, uy = by - ay, uz = bz - az, wx = dx - ax, wy = dy - ay, wz = dz - az;
  let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const mx = (ax + cx) / 2 - REF[0], my = (ay + cy) / 2 - REF[1], mz = (az + cz) / 2 - REF[2];
  const base = B.nv;
  if (nx * mx + ny * my + nz * mz >= 0) {
    B.vert(ax, ay, az, nx, ny, nz, u0, v0, col); B.vert(bx, by, bz, nx, ny, nz, u1, v0, col);
    B.vert(cx, cy, cz, nx, ny, nz, u1, v1, col); B.vert(dx, dy, dz, nx, ny, nz, u0, v1, col);
  } else {
    nx = -nx; ny = -ny; nz = -nz;
    B.vert(ax, ay, az, nx, ny, nz, u0, v0, col); B.vert(dx, dy, dz, nx, ny, nz, u0, v1, col);
    B.vert(cx, cy, cz, nx, ny, nz, u1, v1, col); B.vert(bx, by, bz, nx, ny, nz, u1, v0, col);
  }
  const I = B.idx; I.push(base); I.push(base + 1); I.push(base + 2); I.push(base); I.push(base + 2); I.push(base + 3);
}
function tri(B, ax, ay, az, bx, by, bz, cx, cy, cz, col) {
  let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const mx = (ax + bx + cx) / 3 - REF[0], my = (ay + by + cy) / 3 - REF[1], mz = (az + bz + cz) / 3 - REF[2];
  const base = B.nv;
  if (nx * mx + ny * my + nz * mz >= 0) {
    B.vert(ax, ay, az, nx, ny, nz, 0, 0, col); B.vert(bx, by, bz, nx, ny, nz, 0, 0, col); B.vert(cx, cy, cz, nx, ny, nz, 0, 0, col);
  } else {
    B.vert(ax, ay, az, -nx, -ny, -nz, 0, 0, col); B.vert(cx, cy, cz, -nx, -ny, -nz, 0, 0, col); B.vert(bx, by, bz, -nx, -ny, -nz, 0, 0, col);
  }
  const I = B.idx; I.push(base); I.push(base + 1); I.push(base + 2);
}

// ---------- local frame (lot centre + rotation so that local +z faces the street) ----------
let FX = 0, FZ = 0, ROT = 0;
function setFrame(x, z, frontage) { FX = x; FZ = z; ROT = frontage === 'north' ? 1 : frontage === 'east' ? 2 : frontage === 'west' ? 3 : 0; }
const wx = (lx, lz) => FX + (ROT === 0 ? lx : ROT === 1 ? -lx : ROT === 2 ? lz : -lz);
const wz = (lx, lz) => FZ + (ROT === 0 ? lz : ROT === 1 ? -lz : ROT === 2 ? -lx : lx);

/** axis-aligned box in local coords. win = {bw, fh, uo, vo} textures side walls (into Bw) */
function box(Bw, Bt, lx0, lz0, lx1, lz1, y0, y1, col, topCol, win) {
  const ax = wx(lx0, lz0), az = wz(lx0, lz0), bx = wx(lx1, lz1), bz = wz(lx1, lz1);
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
  REF = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  let uz0 = 0, uz1 = 0, ux0 = 0, ux1 = 0, v0 = 0, v1 = 0;
  if (win) {
    const lx = x1 - x0, lz = z1 - z0;
    ux1 = Math.max(1, Math.round(lx / win.bw)) / 8; uz1 = Math.max(1, Math.round(lz / win.bw)) / 8;
    ux0 = uz0 = win.uo; ux1 += win.uo; uz1 += win.uo;
    v0 = win.vo; v1 = win.vo + Math.max(1, Math.round((y1 - y0) / win.fh)) / 8;
  }
  quad(Bw, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, col, ux0, v0, ux1, v1);
  quad(Bw, x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, col, ux0, v0, ux1, v1);
  quad(Bw, x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, col, uz0, v0, uz1, v1);
  quad(Bw, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, col, uz0, v0, uz1, v1);
  quad(Bt, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, topCol || col);
}
/** thin walls etc: no top on solid? keep full box (solid) */
function sbox(B, lx0, lz0, lx1, lz1, y0, y1, col, topCol) { box(B, B, lx0, lz0, lx1, lz1, y0, y1, col, topCol); }
/** flat upward quad in local coords */
function flat(B, lx0, lz0, lx1, lz1, y, col) {
  const ax = wx(lx0, lz0), az = wz(lx0, lz0), bx = wx(lx1, lz1), bz = wz(lx1, lz1);
  REF = [0, y - 1, 0];
  quad(B, ax, y, az, bx, y, az, bx, y, bz, ax, y, bz, col);
}
/** roof frustum: eave rect (with overhang o) at y, top rect inset to (ix..) at y+rise. Gable ends optional via ridge */
function frustum(B, lx0, lz0, lx1, lz1, y, rise, itx0, itz0, itx1, itz1, col) {
  REF = [wx((lx0 + lx1) / 2, (lz0 + lz1) / 2), y - 0.5, wz((lx0 + lx1) / 2, (lz0 + lz1) / 2)];
  const P = (lx, lz, yy) => [wx(lx, lz), yy, wz(lx, lz)];
  const e00 = P(lx0, lz0, y), e10 = P(lx1, lz0, y), e11 = P(lx1, lz1, y), e01 = P(lx0, lz1, y);
  const t00 = P(itx0, itz0, y + rise), t10 = P(itx1, itz0, y + rise), t11 = P(itx1, itz1, y + rise), t01 = P(itx0, itz1, y + rise);
  const q = (a, b, c, d) => quad(B, ...a, ...b, ...c, ...d, col);
  q(e00, e10, t10, t00); q(e10, e11, t11, t10); q(e11, e01, t01, t11); q(e01, e00, t00, t01);
}
function roofGable(B, Bs, lx0, lz0, lx1, lz1, y, rise, o, ridgeX, col, endCol) {
  const x0 = lx0 - o, x1 = lx1 + o, z0 = lz0 - o, z1 = lz1 + o;
  const mx = (lx0 + lx1) / 2, mz = (lz0 + lz1) / 2;
  if (ridgeX) {
    frustum(B, x0, z0, x1, z1, y, rise, x0, mz, x1, mz, col);
    REF = [wx(mx, mz), y - 0.5, wz(mx, mz)];
    for (const xx of [lx0, lx1]) tri(Bs, wx(xx, lz0), y, wz(xx, lz0), wx(xx, lz1), y, wz(xx, lz1), wx(xx, mz), y + rise, wz(xx, mz), endCol);
  } else {
    frustum(B, x0, z0, x1, z1, y, rise, mx, z0, mx, z1, col);
    REF = [wx(mx, mz), y - 0.5, wz(mx, mz)];
    for (const zz of [lz0, lz1]) tri(Bs, wx(lx0, zz), y, wz(lx0, zz), wx(lx1, zz), y, wz(lx1, zz), wx(mx, zz), y + rise, wz(mx, zz), endCol);
  }
}
function roofHip(B, lx0, lz0, lx1, lz1, y, rise, o, col) {
  const x0 = lx0 - o, x1 = lx1 + o, z0 = lz0 - o, z1 = lz1 + o;
  const w = x1 - x0, d = z1 - z0, s = Math.min(w, d) / 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  if (w >= d) frustum(B, x0, z0, x1, z1, y, rise, x0 + s, mz, x1 - s, mz, col);
  else frustum(B, x0, z0, x1, z1, y, rise, mx, z0 + s, mx, z1 - s, col);
}
function cyl(B, lx, lz, r, y0, y1, col, topCol, seg = 8) {
  const cx = wx(lx, lz), cz = wz(lx, lz);
  REF = [cx, (y0 + y1) / 2, cz];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r, x1 = cx + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
    quad(B, x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y1, z0, col);
    tri(B, x0, y1, z0, x1, y1, z1, cx, y1, cz, topCol || col);
  }
}

// ---------- registry (world-space AABBs of main masses) ----------
let ENT = null;
function rb(role, lx0, lz0, lx1, lz1, y0, y1) {
  const ax = wx(lx0, lz0), az = wz(lx0, lz0), bx = wx(lx1, lz1), bz = wz(lx1, lz1);
  ENT.boxes.push({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), y0, y1, role });
}

// garden wall / fence collision data (separate role: not used for signage / door snapping, see ctx.colliders)
let FENCES = null;
function fenceC(lx0, lz0, lx1, lz1, h) {
  if (!FENCES) return;
  const ax = wx(lx0, lz0), az = wz(lx0, lz0), bx = wx(lx1, lz1), bz = wz(lx1, lz1);
  FENCES.push({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), y0: 0, y1: h + 0.4, role: 'fence' });
}

// ---------- palettes ----------
const WALLS = [0xf2efe6, 0xe8e2d4, 0xdcd6c8, 0xf5f5f2, 0xd9d2c0, 0xe9dcc9, 0xc9c4b8, 0xede6da, 0xa59f94, 0xcfc3ad, 0xf0e8d8].map(C);
const ROOFS = [0x3a3d42, 0x2b3445, 0x4a3f3a, 0x555a5f, 0x303338, 0x37483f, 0x6a3a30, 0x2e3a52].map(C);
const FENCE = [0xb8b4aa, 0x8d8a82, 0xa8a49a, 0xcfcac0].map(C);
const CONC = [0x9b9d9c, 0x8a8d8f, 0xa9aaa6, 0x7d8f86].map(C);
const GLASS_T = [0x8fb8dc, 0x6fb4b8, 0xc3ccd2, 0x5a82ad, 0x7aa6c4, 0x9ec6d0, 0x4f7f9c, 0xaab8c4, 0x6b9fb6].map(h => mix(C(h), [1, 1, 1], 0.38));
const APT_T = [0xffffff, 0xf3ecdd, 0xe8dcc4, 0xf6f1e7, 0xd9cdb6, 0xe6e6e1, 0xd8ccb4, 0xe7c9b0].map(C);
const BRIGHT = [0xe8372c, 0xf2b01e, 0x1f7fd1, 0x2eaa4a, 0xe8572c, 0xf2f2f2, 0xd0207a, 0x6a3fb5, 0x16b3b3, 0xfaee3a].map(C);
const CARS = [0xf2f2f2, 0x20242a, 0xb8bcc2, 0xc42d2d, 0x2c4c8a, 0x7a8590, 0xe8e1c8].map(C);
const STEEL = C(0xc7ccd0), DARK = C(0x2a2f36), WHITE = C(0xf4f4f0), GREEN = C(0x6d9650);

// ---------- rooftop gear ----------
function roofGear(r, x0, z0, x1, z1, y, n, big) {
  const B = cur.solid;
  const w = x1 - x0, d = z1 - z0;
  if (w < 4 || d < 4) return;
  for (let i = 0; i < n; i++) {
    const k = r();
    const px = x0 + 1.5 + r() * (w - 3), pz = z0 + 1.5 + r() * (d - 3);
    if (k < 0.3) cyl(B, px, pz, 1 + r() * 0.8, y, y + 2 + r() * 1.5, C(0xb9bdc0), C(0x9da2a6), 8);
    else if (k < 0.55) { const s = big ? 4 : 2.6; sbox(B, px - s / 2, pz - s / 2, px + s / 2, pz + s / 2, y, y + (big ? 3.5 : 2.6), C(0xd2d1cb), C(0xaaaaa5)); }
    else {
      const sx = 1.2 + r() * 1.2, sz = 0.9 + r() * 0.8, nn = 1 + Math.floor(r() * 3);
      for (let j = 0; j < nn; j++) sbox(B, px + j * (sx + 0.3), pz, px + j * (sx + 0.3) + sx, pz + sz, y, y + 1.1, C(0xb4b8bb), C(0xd8dadb));
    }
  }
}
function waterTank(r, x, z, y) {
  const B = cur.solid;
  cyl(B, x, z, 1.6, y + 1.4, y + 4, C(0xc9cdd0), C(0xaeb3b7), 8);
  sbox(B, x - 1.5, z - 1.5, x - 1.2, z - 1.2, y, y + 1.4, STEEL); sbox(B, x + 1.2, z + 1.2, x + 1.5, z + 1.5, y, y + 1.4, STEEL);
  sbox(B, x - 1.5, z + 1.2, x - 1.2, z + 1.5, y, y + 1.4, STEEL); sbox(B, x + 1.2, z - 1.5, x + 1.5, z - 1.2, y, y + 1.4, STEEL);
}
function helipad(x, z, y) {
  const B = cur.solid;
  cyl(B, x, z, 7, y, y + 0.25, C(0x4f5a5c), C(0x4f5a5c), 12);
  const t = y + 0.3;
  sbox(B, x - 2.3, z - 3, x - 1.7, z + 3, t, t + 0.05, WHITE); sbox(B, x + 1.7, z - 3, x + 2.3, z + 3, t, t + 0.05, WHITE);
  sbox(B, x - 2, z - 0.3, x + 2, z + 0.3, t, t + 0.05, WHITE);
}
// ---------- hollow shop plinths ----------
// Lots whose ground floor is a streamed hollow shop row (src/hollow/city/shops.js) keep a CHEAP CLOSED ground floor ("plinth"): the old shop
// base, written to separate per-tile (hollow SHELL_TILE grid) meshes. The hollow framework hides a tile's plinth while that tile's real shells
// are live (ctx.hollowPlinth: tileKey -> Mesh). The solid mass above starts at SHOP_TOP; registry boxes / colliders start there too.
let HSL = null, pch = null, PIERS = [];
// ---------- office basement links: lobby cut ----------
// Lots with a basement link (src/hollow/city/undergroundLayout.js / undergroundLinks.js) get a walk-in lobby in their ground floor: the solid ground
// floor (0 .. LK.G.cut) is NOT drawn here any more (src/hollow/city/undergroundStreets.js builds the solid pieces around the lobby + the lobby itself);
// the registry gets the solid pieces (role 'podium', y 0..cut) instead of one full-footprint box, and the mass above starts at the cut.
let LKS = null, LK = null;
function lkReg() {
  for (const q of LK.carve) ENT.boxes.push({ minX: q.x0, maxX: q.x1, minZ: q.z0, maxZ: q.z1, y0: 0, y1: LK.G.cut, role: 'podium' });
  ENT.lobbyLink = true; ENT.shopfront = false;
}
function plinthFor(x, z) {
  const k = shellTileKey(x, z);
  let c = pch.get(k);
  if (!c) { const b = new Batch(); pch.set(k, c = { solid: b, sign: b }); }   // one batch: the lit glass is plain vertex colour here
  return c;
}
function gfBox(lx0, lz0, lx1, lz1, y1) {
  const ax = wx(lx0, lz0), az = wz(lx0, lz0), bx = wx(lx1, lz1), bz = wz(lx1, lz1);
  return { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), y0: 0, y1, role: 'podium' };
}
// ---------- chunking ----------
const NCH = Math.ceil(3840 / CHUNK);
let chunks, cur;
const KEYS = ['glass', 'apt', 'house', 'fact', 'solid', 'sign', 'prox'];
function newChunk() { const c = {}; for (const key of KEYS) c[key] = new Batch(); return c; }
function chunkFor(x, z) {
  const i = Math.min(NCH - 1, Math.max(0, Math.floor((x + 1920) / CHUNK)));
  const j = Math.min(NCH - 1, Math.max(0, Math.floor((z + 1920) / CHUNK)));
  const k = j * NCH + i;
  return chunks[k] || (chunks[k] = newChunk());
}
const winOf = (r, bw, fh) => ({ bw, fh, uo: Math.floor(r() * 8) / 8, vo: Math.floor(r() * 8) / 8 });
const LIGHT_GLASS = [C(0xcfe6ee), C(0xdcecf0), C(0xc4dbe6)];

// ---------- small details ----------
/** wall-mounted AC outdoor unit (box + grille) at local (lx, lz) on y, facing local +z (or -z when dir<0) */
function acUnit(lx, lz, y, dir = 1) {
  const S = cur.solid;
  sbox(S, lx - 0.4, dir > 0 ? lz : lz - 0.32, lx + 0.4, dir > 0 ? lz + 0.32 : lz, y, y + 0.55, C(0xdadad6), C(0xbfc0bc));
  const gz = dir > 0 ? lz + 0.32 : lz - 0.34;
  sbox(S, lx - 0.25, Math.min(gz, gz + 0.02 * dir), lx + 0.25, Math.max(gz, gz + 0.02 * dir), y + 0.1, y + 0.45, C(0x5f6468));
}
/** balcony slab + (glass) railing along local x on the +z side of a wall at lz */
function balcony(lx0, lx1, lz, y, depth, railC, ac, r) {
  const S = cur.solid;
  sbox(S, lx0, lz, lx1, lz + depth, y - 0.18, y, C(0xcfcfca), C(0xb8b9b5));
  sbox(S, lx0, lz + depth - 0.06, lx1, lz + depth, y, y + 1.05, railC);
  if (ac && r() < 0.7) acUnit(lx1 - 0.9, lz + 0.2, y, 1);
}

// ---------- building generators (local coords: front = +z) ----------
function genHouse(lot, LW, LD, r) {
  const S = cur.solid, H = cur.house;
  const wall = pick(r, WALLS), roof = pick(r, ROOFS);
  const storeys = lot.height >= 8 ? 3 : 2, h = storeys * 3.0;
  const gap = 1 + r() * 1, fd = 4 + r() * 3.5, back = 1.2 + r();
  const carport = r() < 0.6;
  const side = r() < 0.5 ? -1 : 1; // carport side
  let x0 = -LW / 2 + gap, x1 = LW / 2 - gap;
  const z1 = LD / 2 - fd, z0 = Math.max(-LD / 2 + back, z1 - (8 + r() * 3.5));
  let cx0 = 0, cx1 = 0;
  if (carport) {
    const cw = 3.2 + r() * 0.6;
    if (side < 0) { cx0 = x0; cx1 = x0 + cw; x0 = cx1 + 0.4; } else { cx1 = x1; cx0 = x1 - cw; x1 = cx0 - 0.4; }
  }
  const win = winOf(r, 3.2, 3.0);
  const var_ = r();
  rb('main', x0, z0, x1, z1, 0, h); ENT.roofY = h; ENT.pc = wall; ENT.rc = roof; ENT.bw = 3.2; ENT.fh = 3.0;
  if (var_ < 0.4 || var_ >= 0.8 && storeys === 3) {
    box(H, S, x0, z0, x1, z1, 0, h, wall, roof, win);
    roofGable(S, S, x0, z0, x1, z1, h, (Math.min(x1 - x0, z1 - z0) / 2) * (0.35 + r() * 0.2) + 0.4, 0.45, r() < 0.5, roof, wall);
  } else if (var_ < 0.58) {
    box(H, S, x0, z0, x1, z1, 0, h, wall, roof, win);
    roofHip(S, x0, z0, x1, z1, h, 1.4 + r() * 0.8, 0.45, roof);
  } else if (var_ < 0.7) {
    // mono-pitch (shed) roof, high at the back
    box(H, S, x0, z0, x1, z1, 0, h, wall, roof, win);
    const rise = 1.3 + r() * 0.8, o = 0.4;
    const P = (lx, lz, yy) => [wx(lx, lz), yy, wz(lx, lz)];
    REF = [wx((x0 + x1) / 2, (z0 + z1) / 2), h - 1, wz((x0 + x1) / 2, (z0 + z1) / 2)];
    quad(S, ...P(x0 - o, z1 + o, h + 0.2), ...P(x1 + o, z1 + o, h + 0.2), ...P(x1 + o, z0 - o, h + rise), ...P(x0 - o, z0 - o, h + rise), roof);
    for (const xx of [x0, x1]) tri(S, ...P(xx, z1, h), ...P(xx, z0, h), ...P(xx, z0, h + rise), wall);
    quad(S, ...P(x0, z0, h), ...P(x1, z0, h), ...P(x1, z0, h + rise), ...P(x0, z0, h + rise), wall);
  } else {
    // modern: ground floor + offset upper volume, flat roofs with parapet
    const wd = x1 - x0, uw = wd * (0.6 + r() * 0.2), sx0 = r() < 0.5 ? x0 : x1 - uw, sx1 = sx0 + uw;
    const up = wall === WALLS[8] ? pick(r, [WALLS[0], WALLS[3]]) : pick(r, [WALLS[3], C(0x6d6f72), WALLS[2]]);
    box(H, S, x0, z0, x1, z1, 0, 3, wall, C(0x8e9193), win);
    box(H, S, sx0, z0 + 0.2, sx1, z1 - 0.3, 3, h, up, roof, winOf(r, 3.2, 3.0));
    sbox(S, sx0 - 0.1, z0, sx1 + 0.1, z0 + 0.15, h, h + 0.25, STEEL);
    sbox(S, sx0 - 0.1, z1 - 0.45, sx1 + 0.1, z1 - 0.3, h, h + 0.25, STEEL);
    ENT.pc = up;
  }
  if (r() < 0.35 && var_ >= 0.4) {
    const sx = (x0 + x1) / 2 + (r() - 0.5) * 2;
    if (var_ >= 0.7) sbox(S, sx - 1, z0 + 1, sx + 1, z0 + 2.2, h, h + 0.6, C(0x22344f), C(0x2c4468));
  }
  // veranda / balcony on the upper storey
  if (storeys >= 2 && r() < 0.45) {
    const bx0 = x0 + 0.6, bx1 = x1 - 0.6 - (r() < 0.5 ? (x1 - x0) * 0.35 : 0);
    sbox(S, bx0, z1, bx1, z1 + 1.3, 2.85, 3.0, C(0xc9c9c4), C(0xb4b5b0));
    sbox(S, bx0, z1 + 1.22, bx1, z1 + 1.3, 3.0, 4.0, pick(r, [C(0xdadcd8), C(0x6a7278), C(0xcfe0e6)]));
    if (r() < 0.6) acUnit(bx1 - 1, z1 + 0.15, 3.0, 1);
  } else if (r() < 0.5) acUnit(x0 + 1.5 + r() * 2, z1, 0.4, 1);
  // entrance porch
  sbox(S, x0 + 1, z1, x0 + 2.8, z1 + 1.1, 2.4, 2.55, C(0x777a7c));
  // garden
  flat(S, -LW / 2 + 0.3, z1, LW / 2 - 0.3, LD / 2 - 0.3, BASE + 0.03, mix(GREEN, C(0x9a9484), r() * 0.5));
  if (carport) {
    flat(S, cx0, z1 - 5, cx1, LD / 2 - 0.3, BASE + 0.06, C(0x9a9a98));
    const cz0 = z1 - 4.5, cz1 = z1 + 1.2;
    for (const [px, pz] of [[cx0, cz0], [cx1 - 0.2, cz0], [cx0, cz1 - 0.2], [cx1 - 0.2, cz1 - 0.2]]) sbox(S, px, pz, px + 0.2, pz + 0.2, 0, 2.5, C(0x6a6e72));
    sbox(S, cx0 - 0.2, cz0 - 0.2, cx1 + 0.2, cz1 + 0.2, 2.5, 2.7, pick(r, [C(0xd8dadb), C(0x6a6e72), roof]));
    if (r() < 0.8) {
      const cc = pick(r, CARS), mx = (cx0 + cx1) / 2;
      sbox(S, mx - 0.85, cz0 + 0.4, mx + 0.85, cz1 - 0.8, 0.2, 0.95, cc);
      sbox(S, mx - 0.75, cz0 + 1.0, mx + 0.75, cz1 - 1.8, 0.95, 1.45, C(0x25303a), cc);
    }
  } else if (r() < 0.5) {
    sbox(S, -LW / 2 + gap, LD / 2 - 2, -LW / 2 + gap + 1.1, LD / 2 - 1.2, 0, 1.1, C(0xcfd6d9)); // bicycle / planter
  }
  // wall + gate
  const wh = 0.8 + r() * 0.5, fc = pick(r, FENCE), zf = LD / 2 - 0.25;
  const gx = carport ? (cx0 + cx1) / 2 : x0 + 2, gw = carport ? (cx1 - cx0) : 1.4;
  const fx0 = -LW / 2 + 0.15, fx1 = LW / 2 - 0.15;
  if (gx - gw / 2 > fx0 + 0.3) { sbox(S, fx0, zf, gx - gw / 2, zf + 0.2, 0, wh, fc, C(0xd0ccc4)); fenceC(fx0, zf, gx - gw / 2, zf + 0.2, wh); }
  if (gx + gw / 2 < fx1 - 0.3) { sbox(S, gx + gw / 2, zf, fx1, zf + 0.2, 0, wh, fc, C(0xd0ccc4)); fenceC(gx + gw / 2, zf, fx1, zf + 0.2, wh); }
  if (r() < 0.6) {
    sbox(S, fx0, z0 - 0.3, fx0 + 0.15, zf, 0, 1.0, fc); sbox(S, fx1 - 0.15, z0 - 0.3, fx1, zf, 0, 1.0, fc);
    fenceC(fx0, z0 - 0.3, fx0 + 0.15, zf, 1.0); fenceC(fx1 - 0.15, z0 - 0.3, fx1, zf, 1.0);
  }
  if (r() < 0.5) { const tx = pick(r, [-1, 1]) * (LW / 2 - 2); cyl(S, tx, LD / 2 - 2.5, 0.9 + r() * 0.5, 0, 1.4 + r(), C(0x4f8a45), C(0x5c9a50), 6); }
}

function genApartment(lot, LW, LD, r) {
  const A = cur.apt, S = cur.solid;
  const tint = pick(r, APT_T), roofc = pick(r, CONC), Hh = lot.height;
  const fh = 3.1;
  const mx = 3 + r() * 3, mz = 5 + r() * 3;
  let x0 = -LW / 2 + mx, x1 = LW / 2 - mx, z0 = -LD / 2 + mz, z1 = LD / 2 - mz - 1;
  if (LK) { const g = LK.G.gfL; x0 = g.x0; x1 = g.x1; z0 = g.z0; z1 = g.z1; lkReg(); }   // lobby cut: ground floor is built by undergroundStreets.js
  const yb = LK ? LK.G.cut : 0;
  box(A, S, x0, z0, x1, z1, yb, Hh, tint, roofc, winOf(r, 3.0, fh));
  rb('main', x0, z0, x1, z1, yb, Hh); ENT.roofY = Hh; ENT.pc = tint; ENT.rc = roofc; ENT.bw = 3.0; ENT.fh = fh;
  // entrance / ground floor base strip
  if (!LK) sbox(S, x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, 0, 2.2, shade(tint, 0.75), shade(tint, 0.75));
  // core protrusion
  const cxm = x0 + (x1 - x0) * (0.3 + r() * 0.4);
  box(S, S, cxm - 1.8, z0 - 1.8, cxm + 1.8, z0, 0, Hh + 2.6, shade(tint, 0.9), roofc);
  // L extension for some
  if (r() < 0.35 && Hh > 20) {
    const ex = r() < 0.5 ? x0 : x1 - 10;
    box(A, S, ex, z1, ex + 10, z1 + 4, 0, Hh * 0.6, tint, roofc, winOf(r, 3.0, fh));
  }
  // balconies with glass / metal railings + AC units on the street face and rear
  const railC = pick(r, [C(0xbfe0e8), C(0xd4dee2), C(0x7c8890), C(0xe8ecec)]);
  const nSeg = Math.max(2, Math.round((x1 - x0) / 7)), sw = (x1 - x0) / nSeg;
  const skipEvery = r() < 0.4 ? 2 : 1;
  for (let k = 1; k * fh < Hh - 2; k += skipEvery) {
    const y = k * fh;
    for (let i = 0; i < nSeg; i++) {
      const a = x0 + i * sw + 0.7, b = x0 + (i + 1) * sw - 0.7;
      balcony(a, b, z1, y, 1.3, railC, true, r);
      if (r() < 0.5) acUnit(a + 1.2, z0, y - 2.6, -1);
    }
  }
  // parapet
  const p = pick(r, [C(0xc0c0bb), shade(tint, 0.85)]);
  sbox(S, x0, z1 - 0.2, x1, z1, Hh, Hh + 0.8, p); sbox(S, x0, z0, x1, z0 + 0.2, Hh, Hh + 0.8, p);
  sbox(S, x0, z0, x0 + 0.2, z1, Hh, Hh + 0.8, p); sbox(S, x1 - 0.2, z0, x1, z1, Hh, Hh + 0.8, p);
  sbox(S, cxm - 2, z0 + 1, cxm + 2, z0 + 4, Hh, Hh + 3.2, C(0xd0cec6), C(0xaaa9a3)); // stair housing
  sbox(S, cxm - 0.6, z0 + 1.2, cxm + 0.6, z0 + 1.25, Hh + 0.3, Hh + 2.2, C(0x5a6b7a));
  waterTank(r, x1 - 4, (z0 + z1) / 2, Hh);
  if (r() < 0.5) waterTank(r, x0 + 4, (z0 + z1) / 2 + 1, Hh);
  roofGear(r, x0, z0, x1, z1, Hh, 3, false);
  flat(S, -LW / 2 + 1, z1 + 0.2, LW / 2 - 1, LD / 2 - 0.5, BASE + 0.03, mix(GREEN, C(0xa09a8c), 0.3));
}

function genApartmentLow(lot, LW, LD, r) {
  const S = cur.solid, A = cur.apt;
  const f = Math.round(lot.height / 3), h = f * 3.0;
  const wallc = pick(r, [C(0xece6d6), C(0xd9e2e6), C(0xe4d8c0), C(0xd2dbc8), C(0xe9d1c4), C(0xf4f4f0)]);
  const roofc = pick(r, CONC);
  const x0 = -LW / 2 + 2, x1 = LW / 2 - 2, z0 = -LD / 2 + 4.8, z1 = LD / 2 - 5;
  box(A, S, x0, z0, x1, z1, 0, h, wallc, roofc, winOf(r, 3.0, 3.0));
  rb('main', x0, z0, x1, z1, 0, h); ENT.roofY = h; ENT.pc = wallc; ENT.rc = roofc; ENT.bw = 3.0; ENT.fh = 3.0;
  const rail = pick(r, [C(0xdcdcd8), C(0x8a9398), C(0x4a5a66)]);
  for (let k = 1; k < f; k++) {
    const y = k * 3;
    sbox(S, x0, z0 - 1.5, x1, z0, y - 0.15, y, C(0xb4b6b4), C(0xc4c6c4));
    sbox(S, x0, z0 - 1.5, x1, z0 - 1.38, y, y + 1.05, rail, rail);
    sbox(S, x0 + 0.5, z1, x1 - 0.5, z1 + 1.2, y - 0.15, y, C(0xb4b6b4), C(0xc4c6c4));
    sbox(S, x0 + 0.5, z1 + 1.08, x1 - 0.5, z1 + 1.2, y, y + 1.0, rail, rail);
    if (r() < 0.8) acUnit(x0 + 1.2 + r() * (x1 - x0 - 3), z1 + 0.1, y, 1);
    if (r() < 0.5) acUnit(x0 + 1.2 + r() * (x1 - x0 - 3), z1 + 0.1, y, 1);
  }
  sbox(S, x0, z0 - 1.5, x1, z0 - 1.38, h, h + 0.7, rail);
  const sx = r() < 0.5 ? x0 - 0.2 : x1 - 2.6;
  box(S, S, sx, z0 - 3, sx + 2.8, z0 - 1.5, 0, h + 0.4, shade(wallc, 0.85), shade(wallc, 0.7));
  for (let k = 0; k < f; k++) sbox(S, sx + 0.9, z0 - 3.04, sx + 1.9, z0 - 3.0, k * 3 + 0.8, k * 3 + 2.4, C(0x5a6b7a));
  sbox(S, x0, z0, x1, z0 + 0.2, h, h + 0.6, shade(wallc, 0.85)); sbox(S, x0, z1 - 0.2, x1, z1, h, h + 0.6, shade(wallc, 0.85));
  waterTank(r, x1 - 3, (z0 + z1) / 2, h);
  flat(S, -LW / 2 + 0.5, z1 + 1.3, LW / 2 - 0.5, LD / 2 - 0.3, BASE + 0.04, C(0x9a9a98));
  sbox(S, x0, LD / 2 - 1.6, x0 + 5, LD / 2 - 0.7, 0, 1.6, C(0x6a8a9a), C(0x5a7a8a));
}

/**
 * Ground-floor shops with recessed glazing, flush plain fascia band (top 1.2 m, left clear for signage)
 * and awning strips. Occupies the box (x0..x1, z0..z1) from 0 to shopH; front face stays at z1.
 */
function shopBase(r, x0, z0, x1, z1, shopH, wallCol) {
  const S = cur.solid, SG = cur.sign;
  const rec = 0.7, fasc = 1.2;
  sbox(S, x0, z0, x1, z1 - rec, 0, shopH, wallCol, C(0x9b9d9c));
  sbox(S, x0, z1 - rec, x1, z1, shopH - fasc, shopH, shade(wallCol, 1.0), C(0x9b9d9c)); // plain fascia
  const wlen = x1 - x0, nUnit = Math.max(1, Math.round(wlen / 6.5)), uw = wlen / nUnit;
  const glassC = [C(0xfff0c8), C(0xd8ecf2), C(0xffe2b0), C(0xf2f6f8)];
  const pil = shade(wallCol, 0.8);
  for (let i = 0; i <= nUnit; i++) {
    const a = x0 + i * uw;
    sbox(S, Math.max(x0, a - 0.2), z1 - rec, Math.min(x1, a + 0.2), z1, 0, shopH - fasc, pil, pil);
  }
  for (let i = 0; i < nUnit; i++) {
    const a = x0 + i * uw, b = a + uw, gc = pick(r, glassC);
    sbox(S, a + 0.2, z1 - rec, b - 0.2, z1 - rec + 0.15, 0, 0.55, C(0x6f7377)); // stall riser
    sbox(SG, a + 0.2, z1 - rec + 0.15, b - 0.2, z1 - rec + 0.2, 0.55, shopH - fasc - 0.1, gc); // lit glass
    sbox(S, (a + b) / 2 - 0.04, z1 - rec + 0.1, (a + b) / 2 + 0.04, z1 - rec + 0.3, 0.55, shopH - fasc - 0.1, C(0x3a3f44)); // mullion
    sbox(S, a + 0.2, z1 - rec + 0.1, b - 0.2, z1 - rec + 0.3, shopH - fasc - 0.18, shopH - fasc - 0.1, C(0x3a3f44)); // transom
    if (r() < 0.65) { // awning strip under the fascia
      const ac = pick(r, [C(0xc33a2d), C(0x23508c), C(0x2d7a4f), C(0x3b3e44), C(0xd9a22b), C(0xf0eee6)]);
      const yy = shopH - fasc;
      REF = [wx((a + b) / 2, z1 + 0.4), yy - 1, wz((a + b) / 2, z1 + 0.4)];
      const P = (lx, lz, y) => [wx(lx, lz), y, wz(lx, lz)];
      quad(S, ...P(a + 0.25, z1, yy), ...P(b - 0.25, z1, yy), ...P(b - 0.25, z1 + 0.95, yy - 0.5), ...P(a + 0.25, z1 + 0.95, yy - 0.5), ac);
      quad(S, ...P(a + 0.25, z1 + 0.95, yy - 0.5), ...P(b - 0.25, z1 + 0.95, yy - 0.5), ...P(b - 0.25, z1 + 0.95, yy - 0.68), ...P(a + 0.25, z1 + 0.95, yy - 0.68), shade(ac, 0.8));
    }
  }
}

function genCommercial(lot, LW, LD, r, mixed) {
  const S = cur.solid, Hh = lot.height;
  const x0 = -LW / 2 + 0.8, x1 = LW / 2 - 0.8, z0 = -LD / 2 + 1.5, z1 = LD / 2 - 1.2;
  const shopH = SHOP_TOP;
  const tint = mixed ? pick(r, APT_T) : (r() < 0.5 ? pick(r, GLASS_T) : pick(r, [C(0xe8e4da), C(0xc9d3d8), C(0xd9c9b0), C(0xf2f0ea)]));
  const useApt = mixed || r() < 0.5;
  const mat = useApt ? cur.apt : cur.glass;
  const fh = mixed ? 3.4 : 4.2;
  const HS = HSL && HSL.has(lot.id);
  if (LK) { /* ground floor: lobby + solid pieces (undergroundStreets.js) */ }
  else if (HS) { const keep = cur; cur = plinthFor(lot.x, lot.z); shopBase(r, x0, z0, x1, z1, shopH, C(0xcfcfca)); cur = keep; }
  else shopBase(r, x0, z0, x1, z1, shopH, C(0xcfcfca));
  const roofc = pick(r, CONC);
  box(mat, S, x0, z0, x1, z1, shopH, Hh, tint, roofc, winOf(r, mixed ? 3.0 : 3.2, fh));
  if (LK) lkReg();
  else if (HS) { // hollow shop row below: ENT.gf = ground-floor footprint (signage / door snapping), no solid podium box (it would be a wall inside the shops)
    ENT.gf = gfBox(x0, z0, x1, z1, shopH);
    ENT.shopRow = layoutShopRow(ENT.gf, ENT.front, HSL.get(lot.id), PIERS);
  } else rb('podium', x0, z0, x1, z1, 0, shopH);
  rb('main', x0, z0, x1, z1, shopH, Hh);
  ENT.roofY = Hh; ENT.shopfront = !LK; ENT.pc = tint; ENT.rc = roofc; ENT.bw = mixed ? 3.0 : 3.2; ENT.fh = fh;
  // balconies + AC on mixed buildings
  if (mixed) {
    const railC = pick(r, [C(0xbfe0e8), C(0xd4dee2), C(0x7c8890)]);
    const nSeg = Math.max(2, Math.round((x1 - x0) / 7)), sw = (x1 - x0) / nSeg;
    for (let k = Math.ceil(shopH / fh) + 1; k * fh < Hh - 2; k++)
      for (let i = 0; i < nSeg; i++) balcony(x0 + i * sw + 0.8, x0 + (i + 1) * sw - 0.8, z1, k * fh, 1.2, railC, true, r);
  } else if (r() < 0.5) { // vertical fins on office-like commercial
    const n = Math.round((x1 - x0) / 3);
    for (let i = 0; i <= n; i++) { const fx = x0 + (x1 - x0 - 0.3) * i / n; sbox(S, fx, z1, fx + 0.3, z1 + 0.35, shopH, Hh, shade(tint, 0.7)); }
  }
  // parapet + roof
  sbox(S, x0, z1 - 0.25, x1, z1, Hh, Hh + 0.9, shade(roofc, 1.1)); sbox(S, x0, z0, x1, z0 + 0.25, Hh, Hh + 0.9, shade(roofc, 1.1));
  sbox(S, x0, z0, x0 + 0.25, z1, Hh, Hh + 0.9, shade(roofc, 1.1)); sbox(S, x1 - 0.25, z0, x1, z1, Hh, Hh + 0.9, shade(roofc, 1.1));
  sbox(S, x0 + 3, z0 + 2, x0 + 8, z0 + 6, Hh, Hh + 3, C(0xd0cec6), C(0xaaa9a3)); // stair / machine housing
  waterTank(r, x1 - 5, z0 + 5, Hh);
  roofGear(r, x0, z0, x1, z1, Hh, 3, true);
}

const SKY_FH = { office: 4.0, hotel: 3.6, residentialTower: 3.3, commercial: 4.2, mixed: 3.4 };
function genTower(lot, LW, LD, r) {
  const S = cur.solid;
  const H = lot.height, res = lot.use === 'residentialTower', hotel = lot.use === 'hotel';
  const fh = SKY_FH[lot.use];
  const tint = res ? pick(r, APT_T) : pick(r, GLASS_T);
  const mat = res ? cur.apt : cur.glass;
  const pm = 1.5 + r() * 2;
  let x0 = -LW / 2 + pm, x1 = LW / 2 - pm, z0 = -LD / 2 + pm, z1 = LD / 2 - pm;
  if (LK) { const g = LK.G.gfL; x0 = g.x0; x1 = g.x1; z0 = g.z0; z1 = g.z1; lkReg(); }   // ground floor footprint of the lobby cut (= the mass footprint)
  const ph = H > 40 ? Math.round(Math.min(18, H * 0.2) / 4.5) * 4.5 : 0;
  const podTint = pick(r, [C(0xcfcac0), C(0xb9b5ac), tint, C(0xe2ded6)]);
  ENT.pc = tint; ENT.rc = C(0x8e9294); ENT.bw = res ? 3.0 : 2.8; ENT.fh = fh;
  if (ph > 0) {
    rb('podium', x0, z0, x1, z1, LK ? LK.G.cut : 0, ph);
    const shops = !LK && (lot.use === 'commercial' || lot.use === 'mixed' || (lot.use === 'office' && r() < 0.5));
    if (LK) { /* ground floor: lobby + solid pieces */ }
    else if (shops) { shopBase(r, x0, z0, x1, z1, 4.5, C(0xc8c6c0)); ENT.shopfront = true; }
    else {
      box(S, S, x0, z0, x1, z1, 0, 4.5, C(0xc8c6c0), C(0xa0a09c));
      // recessed lit lobby glazing, plain band above
      sbox(cur.sign, x0 + 3, z1 + 0.02, x1 - 3, z1 + 0.1, 0.3, 3.3, hotel ? C(0xffe2b0) : C(0xd8ecf2));
      sbox(S, x0 + 2.5, z1 + 0.02, x0 + 3, z1 + 0.5, 0, 3.6, STEEL); sbox(S, x1 - 3, z1 + 0.02, x1 - 2.5, z1 + 0.5, 0, 3.6, STEEL);
      sbox(S, x0 + 2.5, z1 + 0.02, x1 - 2.5, z1 + 1.2, 3.6, 3.75, STEEL);
    }
    box(r() < 0.5 ? cur.glass : mat, S, x0, z0, x1, z1, 4.5, ph, podTint, C(0x9fa2a3), winOf(r, 3.0, fh));
    sbox(S, x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, ph, ph + 0.5, STEEL);
  }
  const R = H - ph;
  const tiers = H > 130 ? 3 : H > 75 ? 2 : 1;
  const frac = tiers === 3 ? [0.55, 0.28, 0.17] : tiers === 2 ? [0.65, 0.35] : [1];
  const finStyle = !res && r() < 0.45 ? (r() < 0.5 ? 'fin' : 'band') : null;
  let y = LK ? Math.max(ph, LK.G.cut) : ph, last = { x0, x1, z0, z1 };
  for (let t = 0; t < tiers; t++) {
    const sh = () => 2.5 + r() * 4;
    let { x0: a0, x1: a1, z0: b0, z1: b1 } = last;
    if (ph > 0 && t === 0) { a0 += 2 + r() * 3; a1 -= 2 + r() * 3; b0 += 2 + r() * 3; b1 -= 2 + r() * 3; }
    else if (t > 0) { if (r() < 0.6) a0 += sh(); if (r() < 0.6) a1 -= sh(); if (r() < 0.6) b0 += sh(); if (r() < 0.6) b1 -= sh(); }
    if (a1 - a0 < 14) { a0 = last.x0; a1 = last.x1; }
    if (b1 - b0 < 14) { b0 = last.z0; b1 = last.z1; }
    const th = Math.max(fh * 2, Math.round((R * frac[t]) / fh) * fh);
    const y1 = t === tiers - 1 ? H : Math.min(H - fh, y + th);
    const tt = shade(tint, 0.9 + r() * 0.2);
    box(mat, S, a0, b0, a1, b1, y, y1, tt, C(0x8e9294), winOf(r, res ? 3.0 : 2.8, fh));
    rb(tiers === 1 && ph === 0 ? 'main' : t === 0 ? 'tower' : 'tier', a0, b0, a1, b1, y, y1);
    if (!res) for (const [px, pz] of [[a0, b0], [a1 - 0.7, b0], [a0, b1 - 0.7], [a1 - 0.7, b1 - 0.7]]) sbox(S, px, pz, px + 0.7, pz + 0.7, y, y1, STEEL);
    else for (const [px, pz] of [[a0, b0], [a1 - 0.6, b0], [a0, b1 - 0.6], [a1 - 0.6, b1 - 0.6]]) sbox(S, px, pz, px + 0.6, pz + 0.6, y, y1 + 0.2, shade(tint, 0.8));
    if (finStyle === 'fin') { // vertical mullion fins on the front + back faces
      const fc = shade(tint, 0.62), n = Math.max(3, Math.round((a1 - a0) / 2.8));
      for (let i = 1; i < n; i++) { const fx = a0 + (a1 - a0) * i / n; sbox(S, fx - 0.12, b1, fx + 0.12, b1 + 0.45, y, y1, fc); sbox(S, fx - 0.12, b0 - 0.45, fx + 0.12, b0, y, y1, fc); }
    } else if (finStyle === 'band') { // horizontal spandrel ribs
      for (let yy = y + fh * 3; yy < y1 - 1; yy += fh * 3) sbox(S, a0 - 0.25, b0 - 0.25, a1 + 0.25, b1 + 0.25, yy, yy + 0.35, STEEL);
    }
    if (res) { // balconies on residential towers: front face, every other floor
      for (let yy = Math.max(y, fh * 2) + 0; yy < y1 - 2; yy += fh * 2) {
        const nS = Math.max(2, Math.round((a1 - a0) / 8)), sw = (a1 - a0) / nS;
        for (let i = 0; i < nS; i++) balcony(a0 + i * sw + 0.9, a0 + (i + 1) * sw - 0.9, b1, yy, 1.2, C(0xcfe0e6), true, r);
      }
    }
    if (t < tiers - 1) sbox(S, a0 - 0.2, b0 - 0.2, a1 + 0.2, b1 + 0.2, y1, y1 + 0.6, STEEL);
    y = y1; last = { x0: a0, x1: a1, z0: b0, z1: b1 };
  }
  ENT.roofY = H;
  const { x0: a0, x1: a1, z0: b0, z1: b1 } = last;
  sbox(S, a0 - 0.2, b0 - 0.2, a1 + 0.2, b1 + 0.2, H, H + 1.2, STEEL);
  const mw = (a1 - a0) * 0.45, md = (b1 - b0) * 0.45, mcx = (a0 + a1) / 2, mcz = (b0 + b1) / 2;
  const hp = !res && r() < 0.35 && a1 - a0 > 22 && b1 - b0 > 22;
  const k = r();
  // rooftop screen (louvred crown) on some office towers
  if (!res && r() < 0.5) {
    const sc = shade(tint, 0.55), sy = H + 1.2;
    for (let i = 0; i < 3; i++) { const o = 0.4 + i * 0.5; sbox(S, a0 + o, b0 + o, a1 - o, b0 + o + 0.2, sy, sy + 4.5 - i * 1.2, sc); sbox(S, a0 + o, b1 - o - 0.2, a1 - o, b1 - o, sy, sy + 4.5 - i * 1.2, sc); }
  }
  if (hp) {
    helipad(a0 + 9, b0 + 9, H + 1.2);
    sbox(S, a1 - mw - 3, b1 - md - 3, a1 - 3, b1 - 3, H + 1.2, H + 5, C(0xaeb3b6), C(0x8e9396));
  } else {
    sbox(S, mcx - mw / 2, mcz - md / 2, mcx + mw / 2, mcz + md / 2, H + 1.2, H + 5 + r() * 4, C(0xaeb3b6), C(0x8e9396));
    roofGear(r, a0, b0, a1, b1, H + 1.2, 3, true);
    if (k < 0.7) { const ah = 10 + r() * 20; sbox(S, mcx - 0.25, mcz - 0.25, mcx + 0.25, mcz + 0.25, H + 5, H + 5 + ah, C(0xd8d8d8)); sbox(cur.sign, mcx - 0.15, mcz - 0.15, mcx + 0.15, mcz + 0.15, H + 5 + ah, H + 6 + ah, C(0xff3030)); }
  }
  if (hotel) sbox(cur.sign, a0 + 2, b1 + 0.02, a1 - 2, b1 + 0.1, H - 3.0, H - 1.6, C(0xffc860));
  if (res) { waterTank(r, a1 - 5, b0 + 5, H + 1.2); }
}

function genFactory(lot, LW, LD, r) {
  const S = cur.solid, F = cur.fact;
  const h = Math.max(6, lot.height), wallc = pick(r, [C(0xdfe3e6), C(0xc3cdd4), C(0xd8d4c4), C(0xa9b7c2), C(0xcdd8cc)]);
  const roofc = pick(r, [C(0x8f98a0), C(0x6a7f94), C(0x7f8c7f), C(0xa5aaae)]);
  flat(S, -LW / 2 + 0.5, -LD / 2 + 0.5, LW / 2 - 0.5, LD / 2 - 0.5, BASE + 0.03, C(0x8d8f8e));
  const hx0 = -LW / 2 + 3, hx1 = LW / 2 - 3 - (r() < 0.5 ? 8 : 0), hz0 = -LD / 2 + 3, hz1 = hz0 + (LD * (0.5 + r() * 0.2));
  box(F, S, hx0, hz0, hx1, hz1, 0, h, wallc, roofc, winOf(r, 3.0, 6.0));
  rb('main', hx0, hz0, hx1, hz1, 0, h); ENT.roofY = h;
  // saw-tooth roof along z
  const P = 8, nT = Math.max(1, Math.floor((hx1 - hx0) / P)), rise = 2.6, ss = (hx1 - hx0) / nT;
  const gl = cur.sign;
  REF = [wx((hx0 + hx1) / 2, (hz0 + hz1) / 2), h - 1, wz((hx0 + hx1) / 2, (hz0 + hz1) / 2)];
  for (let i = 0; i < nT; i++) {
    const a = hx0 + i * ss, b = a + ss;
    const w = (lx, lz, yy) => [wx(lx, lz), yy, wz(lx, lz)];
    const p0 = w(a, hz0, h), p1 = w(a, hz1, h), p2 = w(b, hz1, h + rise), p3 = w(b, hz0, h + rise);
    quad(S, ...p0, ...p1, ...p2, ...p3, roofc);
    const q0 = w(b, hz0, h), q1 = w(b, hz1, h), q2 = w(b, hz1, h + rise), q3 = w(b, hz0, h + rise);
    REF = [wx(a, (hz0 + hz1) / 2), h + rise / 2, wz(a, (hz0 + hz1) / 2)];
    quad(gl, ...q0, ...q1, ...q2, ...q3, C(0xa8c4d4));
    for (const zz of [hz0, hz1]) { REF = [wx(a, (hz0 + hz1) / 2), h + 0.2, wz(a, (hz0 + hz1) / 2)]; tri(S, wx(a, zz), h, wz(a, zz), wx(b, zz), h, wz(b, zz), wx(b, zz), h + rise, wz(b, zz), wallc); }
    REF = [wx((hx0 + hx1) / 2, (hz0 + hz1) / 2), h - 1, wz((hx0 + hx1) / 2, (hz0 + hz1) / 2)];
  }
  // office block at front
  const ow = 12 + r() * 8, ox0 = hx0 + r() * (hx1 - hx0 - ow);
  box(cur.apt, S, ox0, hz1, ox0 + ow, hz1 + 7, 0, 7, C(0xe8e8e2), C(0xa0a2a0), winOf(r, 3.0, 3.5));
  // loading docks
  const nd = 2 + Math.floor(r() * 3);
  for (let i = 0; i < nd; i++) { const dx = hx0 + 3 + i * 5; if (dx + 3 < ox0 || dx > ox0 + ow) sbox(S, dx, hz1 - 0.05, dx + 3, hz1 + 0.15, 0, 3.8, pick(r, [C(0x3a4a5a), C(0xc86a1e), C(0x555a5f)])); }
  // tanks
  const nt = 1 + Math.floor(r() * 3), tr = 2.5 + r() * 2, th = 7 + r() * 8;
  const tx = hx1 + 3 < LW / 2 - 3 ? (hx1 + LW / 2) / 2 : hx0 + 4;
  for (let i = 0; i < nt; i++) {
    const tz = hz0 + tr + i * (tr * 2 + 1.5);
    if (tz + tr < LD / 2 - 1 && hx1 + tr + 2 < LW / 2) cyl(S, tx, tz, tr, 0, th, C(0xe4e6e8), C(0xbfc3c6), 10);
  }
  // chimney
  if (r() < 0.6) {
    const cx = hx0 + 4, cz = hz0 + 4, ch = 25 + r() * 15;
    cyl(S, cx, cz, 1.4, 0, ch * 0.6, C(0xd8d6d0), C(0xd8d6d0), 8);
    cyl(S, cx, cz, 1.1, ch * 0.6, ch * 0.8, C(0xd0442c), C(0xd0442c), 8);
    cyl(S, cx, cz, 1.0, ch * 0.8, ch, C(0xe8e8e8), C(0x555555), 8);
  }
  // pipes / equipment
  sbox(S, hx0, hz0 - 1.2, hx1, hz0 - 0.8, 5, 5.3, C(0x6a7480));
  roofGear(r, hx0 + 2, hz0 + 2, hx1 - 2, hz1 - 2, h + rise, 2, true);
  if (r() < 0.4) { // truck
    const tzz = LD / 2 - 3, tcx = -LW / 2 + 8;
    sbox(S, tcx, tzz, tcx + 2.4, tzz + 6, 0.5, 3.2, C(0xf0f0f0)); sbox(S, tcx, tzz + 6.1, tcx + 2.4, tzz + 7.6, 0.5, 2.4, pick(r, [C(0x2c4c8a), C(0xc42d2d), C(0x2a8a4a)]));
  }
}

function genWarehouse(lot, LW, LD, r) {
  const S = cur.solid, F = cur.fact;
  const h = Math.max(7, lot.height);
  const wallc = pick(r, [C(0xe2e6e8), C(0xbfc9cf), C(0xcfd3c4), C(0x9fb0bf), C(0xd8d2c2)]);
  const roofc = pick(r, [C(0x9fa8ae), C(0x4f6e8e), C(0x6f8a76), C(0xb4b8ba)]);
  flat(S, -LW / 2 + 0.5, -LD / 2 + 0.5, LW / 2 - 0.5, LD / 2 - 0.5, BASE + 0.03, C(0x90918f));
  const x0 = -LW / 2 + 3, x1 = LW / 2 - 3, z0 = -LD / 2 + 3, z1 = LD / 2 - 10 - r() * 4;
  box(F, S, x0, z0, x1, z1, 0, h, wallc, roofc, winOf(r, 3.0, 6.0));
  rb('main', x0, z0, x1, z1, 0, h); ENT.roofY = h;
  roofGable(S, S, x0, z0, x1, z1, h, 2 + r() * 1.5, 0.3, r() < 0.5, roofc, wallc);
  const nd = Math.max(2, Math.floor((x1 - x0) / 7));
  const dc = pick(r, [C(0x3a4a5a), C(0xc86a1e), C(0x2a6a4a), C(0x555a5f)]);
  for (let i = 0; i < nd; i++) {
    const dx = x0 + 2 + i * ((x1 - x0 - 4) / nd);
    sbox(S, dx, z1 - 0.05, dx + 3.2, z1 + 0.2, 0, 4.2, dc);
    sbox(S, dx - 0.4, z1 + 0.2, dx + 3.6, z1 + 2.6, 4.3, 4.45, C(0xa0a4a6));
    if (r() < 0.4) { sbox(S, dx + 0.3, z1 + 3.5, dx + 2.9, z1 + 12, 0.5, 3.3, C(0xf0f0f0)); sbox(S, dx + 0.3, z1 + 12.1, dx + 2.9, z1 + 13.5, 0.5, 2.5, pick(r, [C(0x2c4c8a), C(0xc42d2d)])); }
  }
  if (r() < 0.5) cyl(S, x1 + 0.5, z0 + 3, 1.6, 0, 9, C(0xe8eaec), C(0xc0c4c6), 8);
  roofGear(r, x0 + 2, z0 + 2, x1 - 2, z1 - 2, h + 1.5, 2, true);
}

// ---------- supertall towers (original designs) ----------
/** chamfered-rectangle ring (8 pts, CCW seen from above) */
function ringCh(cx, cz, hw, hd, ch) {
  ch = Math.min(ch, hw * 0.9, hd * 0.9);
  return [[cx - hw + ch, cz - hd], [cx + hw - ch, cz - hd], [cx + hw, cz - hd + ch], [cx + hw, cz + hd - ch],
    [cx + hw - ch, cz + hd], [cx - hw + ch, cz + hd], [cx - hw, cz + hd - ch], [cx - hw, cz - hd + ch]];
}
/**
 * Loft a skin between two equal-length rings. Edges whose index is in `accent` use accentCol (and accentB batch).
 * Window uv continues in v with absolute height so floor lines align between stages.
 */
function loftSkin(Bw, ra, rb_, ya, yb, col, o) {
  const n = ra.length;
  const cx = ra.reduce((s, p) => s + p[0], 0) / n, cz = ra.reduce((s, p) => s + p[1], 0) / n;
  REF = [cx, (ya + yb) / 2, cz];
  const va = o.vo + ya / o.fh / 8, vb = o.vo + yb / o.fh / 8;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const len = (Math.hypot(ra[j][0] - ra[i][0], ra[j][1] - ra[i][1]) + Math.hypot(rb_[j][0] - rb_[i][0], rb_[j][1] - rb_[i][1])) / 2;
    const nu = Math.max(1, Math.round(len / o.bw)) / 8;
    const isAcc = o.accent && o.accent.includes(i);
    const B = isAcc && o.accentB ? o.accentB : Bw;
    if (o.cut && o.cut.edge === i && o.cut.y0 === ya) {   // grand lobby: the glass front of the lobby replaces the skin below its ceiling (equal rings only)
      const pa = ra[i], pb = ra[j], alongX = Math.abs(pb[0] - pa[0]) > Math.abs(pb[1] - pa[1]), c0 = alongX ? pa[0] : pa[1], c1 = alongX ? pb[0] : pb[1];
      const k0 = Math.min(1, Math.max(0, (o.cut.s0 - c0) / (c1 - c0))), k1 = Math.min(1, Math.max(0, (o.cut.s1 - c0) / (c1 - c0))), ta = Math.min(k0, k1), tb = Math.max(k0, k1);
      const seg = (u0, u1, y0) => {
        if (u1 - u0 < 1e-4) return;
        const p0 = [pa[0] + (pb[0] - pa[0]) * u0, pa[1] + (pb[1] - pa[1]) * u0], p1 = [pa[0] + (pb[0] - pa[0]) * u1, pa[1] + (pb[1] - pa[1]) * u1];
        quad(B, p0[0], y0, p0[1], p1[0], y0, p1[1], p1[0], yb, p1[1], p0[0], yb, p0[1], isAcc ? o.accentCol : col, o.uo + nu * u0, o.vo + y0 / o.fh / 8, o.uo + nu * u1, vb);
      };
      seg(0, ta, ya); seg(tb, 1, ya); seg(ta, tb, Math.max(ya, o.cut.top));
      continue;
    }
    quad(B, ra[i][0], ya, ra[i][1], ra[j][0], ya, ra[j][1], rb_[j][0], yb, rb_[j][1], rb_[i][0], yb, rb_[i][1],
      isAcc ? o.accentCol : col, o.uo, va, o.uo + nu, vb);
  }
}
function capRing(B, ring, y, col) {
  const n = ring.length;
  const cx = ring.reduce((s, p) => s + p[0], 0) / n, cz = ring.reduce((s, p) => s + p[1], 0) / n;
  REF = [cx, y - 1, cz];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(B, ring[i][0], y, ring[i][1], ring[j][0], y, ring[j][1], cx, y, cz, col); }
}
const lerpRing = (a, b, t) => a.map((p, i) => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);
function ringBox(ring) {
  let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
  for (const [x, z] of ring) { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); }
  return [mnx, mnz, mxx, mxz];
}
/** world-space axis-aligned box helper (no lot frame) */
function wbox(B, x0, z0, x1, z1, y0, y1, col, topCol) {
  setFrame(0, 0, 'south'); box(B, B, x0, z0, x1, z1, y0, y1, col, topCol);
}
function regW(role, x0, z0, x1, z1, y0, y1) { ENT.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role }); }
/** supertall with a grand lobby (LK): ring-skin cut option for the lobby face, and the base mass registered as pieces around the lobby + the mass above its ceiling */
const SUPER_EDGE = { north: 0, east: 2, south: 4, west: 6 };
function superCut(y0) {
  if (!LK) return null;
  const R = LK.G.cutR, ew = LK.G.F.fr === 'east' || LK.G.F.fr === 'west';
  return { edge: SUPER_EDGE[LK.G.F.fr], s0: ew ? R.z0 : R.x0, s1: ew ? R.z1 : R.x1, top: LK.G.cut, y0 };
}
function regSuperBase(role, y0, y1, x0, z0, x1, z1) {
  if (!LK) { regW(role, x0, z0, x1, z1, y0, y1); return; }
  const G = LK.G;
  for (const q of carveRects(G)) regW('podium', q.x0, q.z0, q.x1, q.z1, y0, y1);
  regW(role, G.cutR.x0, G.cutR.z0, G.cutR.x1, G.cutR.z1, Math.max(y0, G.cut), y1);
}
/** vertical torus (ring) with axis along world X (ring in the Z-Y plane) */
function torusX(B, cx, cy, cz, R, rr, col, nu = 28, nv = 8) {
  const P = (u, v) => {
    const a = (u / nu) * Math.PI * 2, b = (v / nv) * Math.PI * 2;
    const rad = R + rr * Math.cos(b);
    return [cx + rr * Math.sin(b), cy + rad * Math.cos(a), cz + rad * Math.sin(a)];
  };
  for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) {
    const a = (u + 0.5) / nu * Math.PI * 2;
    REF = [cx, cy + R * Math.cos(a), cz + R * Math.sin(a)];
    quad(B, ...P(u, v), ...P(u + 1, v), ...P(u + 1, v + 1), ...P(u, v + 1), col);
  }
}

/** #1  "Meridian" 472 m: tapering chamfered shaft, sky-lobby bands, petal crown + spire */
function superMeridian(lot, r) {
  const G = cur.glass, S = cur.solid, SG = cur.sign;
  const cx = lot.x, cz = lot.z, tint = C(0xeaf5fc), edge = shade(tint, 0.6), band = C(0x4b5560);
  const o = { bw: 2.8, fh: 4.0, uo: 0, vo: 0, accentB: G, accentCol: edge };
  const lv = [[0, 21, 5], [24, 20, 5.5], [160, 16.6, 7], [300, 13.6, 6.5], [400, 9.5, 5.2]]; // [y, half-width, chamfer]
  const ringAt = (i) => ringCh(cx, cz, lv[i][1], lv[i][1], lv[i][2]);
  // podium (two floors of lobby + glass)
  const rp0 = ringAt(0);
  setFrame(lot.x, lot.z, 'south');
  loftSkin(G, rp0, rp0, 0, 24, tint, { ...o, accent: [1, 3, 5, 7], cut: superCut(0) });
  capRing(S, rp0, 24, C(0xb8bcbf));
  wbox(SG, cx - 14, cz + 21 - 0.1, cx + 14, cz + 21 + 0.1, 0.3, 7, C(0xfff0cc)); // lit lobby glazing (front)
  wbox(S, cx - 16, cz + 21, cx + 16, cz + 24, 7.2, 7.5, C(0xc8cacc));
  regSuperBase('podium', 0, 24, cx - 21, cz - 21, cx + 21, cz + 21);
  // shaft in 4 stages; mech/sky-lobby band between
  const shaft = [];
  for (const [i0, i1, ya, yb] of [[1, 2, 24, 160], [2, 3, 168, 300], [3, 4, 308, 400]]) {
    const A = ringAt(i0), B_ = ringAt(i1);
    const t0 = (ya - lv[i0][0]) / (lv[i1][0] - lv[i0][0]), t1 = (yb - lv[i0][0]) / (lv[i1][0] - lv[i0][0]);
    const ra = lerpRing(A, B_, t0), rb2 = lerpRing(A, B_, t1);
    loftSkin(G, ra, rb2, ya, yb, tint, { ...o, accent: [1, 3, 5, 7], vo: 0 });
    capRing(S, rb2, yb, C(0x9da3a8));
    shaft.push([ringBox(ra), ringBox(rb2), ya, yb]);
    // sky-lobby / mechanical band (solid dark louvre) above each stage
    if (yb < 400) {
      const rr = lerpRing(A, B_, t1), rt = lerpRing(A, B_, t1 + 8 / (lv[i1][0] - lv[i0][0]));
      const grow = rr.map((p) => [cx + (p[0] - cx) * 1.012, cz + (p[1] - cz) * 1.012]);
      loftSkin(S, grow, grow, yb, yb + 8, band, { ...o, accent: null, bw: 3, fh: 4 });
      capRing(S, grow, yb + 8, C(0xb8bcc0));
    }
  }
  // crown: four petal blades leaning in to a lantern core, then spire
  const hw = 9.5, yb0 = 400;
  wbox(S, cx - hw - 0.4, cz - hw - 0.4, cx + hw + 0.4, cz + hw + 0.4, yb0, yb0 + 1.2, C(0xb8bcc0));
  const core = ringCh(cx, cz, 4.2, 4.2, 1.2);
  loftSkin(SG, core, core, yb0 + 1, yb0 + 44, C(0xdfeaff), { ...o, accent: null, accentB: null });
  for (let k = 0; k < 4; k++) { // blades
    const ang = k * Math.PI / 2, ux = Math.cos(ang), uz = Math.sin(ang), px = -uz, pz = ux;
    const bw0 = 6.5, bw1 = 0.6;
    const P = (d, w, y) => [cx + ux * d + px * w, y, cz + uz * d + pz * w];
    const base = hw - 0.5, tipD = 1.2, tipY = yb0 + 58;
    REF = [cx, yb0 + 20, cz];
    // outer face
    quad(G, ...P(base, -bw0, yb0 + 1.2), ...P(base, bw0, yb0 + 1.2), ...P(tipD, bw1, tipY), ...P(tipD, -bw1, tipY), edge, 0, 0, 0.5, 0.5);
    // inner face (so it reads as a thin blade)
    quad(G, ...P(base - 1.1, -bw0 + 0.6, yb0 + 1.2), ...P(base - 1.1, bw0 - 0.6, yb0 + 1.2), ...P(tipD - 0.4, bw1, tipY), ...P(tipD - 0.4, -bw1, tipY), tint, 0, 0, 0.5, 0.5);
    for (const sgn of [-1, 1]) { // side edges
      tri(S, ...P(base, sgn * bw0, yb0 + 1.2), ...P(base - 1.1, sgn * (bw0 - 0.6), yb0 + 1.2), ...P(tipD, sgn * bw1, tipY), C(0xdfe6ea));
    }
  }
  // spire (lit tip)
  const sp = (y0, y1, w0, w1, c) => { const a = ringCh(cx, cz, w0, w0, w0 * 0.4), b = ringCh(cx, cz, w1, w1, w1 * 0.4); loftSkin(S, a, b, y0, y1, c, { ...o, accent: null }); };
  sp(yb0 + 44, yb0 + 62, 1.6, 1.0, C(0xe6e9ec));
  sp(yb0 + 62, 472, 0.9, 0.12, C(0xe6e9ec));
  wbox(SG, cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, yb0 + 62, yb0 + 70, C(0xffb060));
  // registry
  if (!LK) regW('tier', ...ringBox(rp0), 0, 24);   // (with a lobby the pieces above cover the same footprint)
  for (const [bA, bB, ya, yb] of shaft) regW(ya < 30 ? 'tower' : 'tier', Math.min(bA[0], bB[0]), Math.min(bA[1], bB[1]), Math.max(bA[2], bB[2]), Math.max(bA[3], bB[3]), ya, yb);
  ENT.roofY = 400 + 44;
  ENT.pc = tint;
}

/** #2  "Terraces" 368 m: stepped warm-glass tower, planted sky-gardens on every setback, canted crown + mast */
function superTerraces(lot, r) {
  const G = cur.glass, S = cur.solid;
  const cx = lot.x, cz = lot.z, tint = C(0xfff0d4), ribs = C(0xf1efe8), green = C(0x5f9a4c), green2 = C(0x7fb05a);
  // [y0, y1, cx offset, cz offset, half w, half d]
  const sec = [
    [0, 38, 0, 0, 22, 22], [38, 100, -2, 1.5, 20, 19], [100, 160, 2.5, -1.5, 17.5, 17], [160, 214, -2, 2, 15.5, 15],
    [214, 262, 1.5, -2, 13.5, 13], [262, 304, -1.5, 1.5, 11.5, 11.5], [304, 340, 1, 0, 9.5, 9.5],
  ];
  const o = { bw: 2.8, fh: 4.0, uo: 0, vo: 0 };
  setFrame(0, 0, 'south');
  let prev = null;
  sec.forEach((s, i) => {
    const [y0, y1, ox, oz, hw, hd] = s, x0 = cx + ox - hw, x1 = cx + ox + hw, z0 = cz + oz - hd, z1 = cz + oz + hd;
    const ring = ringCh(cx + ox, cz + oz, hw, hd, i === 0 ? 3 : 1.2);
    loftSkin(G, ring, ring, y0, y1, i % 2 ? shade(tint, 0.94) : tint, { ...o, vo: 0.125 * (i % 3), accent: [1, 3, 5, 7], accentB: S, accentCol: ribs, cut: i === 0 ? superCut(0) : null });
    // horizontal white slab edges every 3 floors
    for (let yy = y0 + 12; yy < y1 - 2; yy += 12) wbox(S, x0 - 0.15, z0 - 0.15, x1 + 0.15, z1 + 0.15, yy, yy + 0.35, ribs);
    wbox(S, x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25, y1, y1 + 0.6, ribs);
    if (i === 0) regSuperBase('tower', y0, y1, x0, z0, x1, z1); else regW('tier', x0, z0, x1, z1, y0, y1);
    if (prev) { // sky garden on the exposed part of the previous roof (everything of prev not covered by this section)
      const [py0, py1, pox, poz, phw, phd] = prev;
      const px0 = cx + pox - phw, px1 = cx + pox + phw, pz0 = cz + poz - phd, pz1 = cz + poz + phd;
      const gy = py1 + 0.62;
      wbox(S, px0 + 0.3, pz0 + 0.3, px1 - 0.3, pz1 - 0.3, py1 + 0.6, py1 + 0.7, i % 2 ? green : green2);
      // glass railing round the terrace and planters + trees
      const rc = C(0xdcecf0);
      wbox(S, px0, pz1 - 0.15, px1, pz1, py1 + 0.6, py1 + 1.8, rc); wbox(S, px0, pz0, px1, pz0 + 0.15, py1 + 0.6, py1 + 1.8, rc);
      wbox(S, px0, pz0, px0 + 0.15, pz1, py1 + 0.6, py1 + 1.8, rc); wbox(S, px1 - 0.15, pz0, px1, pz1, py1 + 0.6, py1 + 1.8, rc);
      const nT = 6 + Math.floor(r() * 5);
      for (let k = 0; k < nT; k++) {
        const tx = px0 + 1.5 + r() * (px1 - px0 - 3), tz = pz0 + 1.5 + r() * (pz1 - pz0 - 3);
        if (tx > x0 - 1 && tx < x1 + 1 && tz > z0 - 1 && tz < z1 + 1) continue;
        const th = 2 + r() * 2.5;
        cyl(S, tx, tz, 0.15, py1 + 0.7, py1 + 0.7 + th * 0.4, C(0x6a4a30), C(0x6a4a30), 4);
        cyl(S, tx, tz, 1.1 + r() * 0.9, py1 + 0.7 + th * 0.35, py1 + 0.7 + th, pick(r, [green, green2, C(0x4f8a45)]), pick(r, [green2, green]), 6);
      }
    }
    prev = s;
  });
  // crown: canted sail roof + mast
  const [y0, y1, ox, oz, hw, hd] = sec[sec.length - 1];
  const x0 = cx + ox - hw, x1 = cx + ox + hw, z0 = cz + oz - hd, z1 = cz + oz + hd;
  REF = [cx + ox, y1 + 0.5, cz + oz];
  quad(G, x0, y1, z1, x1, y1, z1, x1, y1 + 14, z0, x0, y1 + 14, z0, C(0xb7d3df));
  for (const xx of [x0, x1]) tri(S, xx, y1, z1, xx, y1, z0, xx, y1 + 14, z0, ribs);
  quad(G, x0, y1, z0, x1, y1, z0, x1, y1 + 14, z0, x0, y1 + 14, z0, C(0xb7d3df));
  wbox(S, cx + ox - 0.6, cz + oz - 5.5, cx + ox + 0.6, cz + oz - 4.3, y1 + 14, y1 + 28, C(0xeceeee));
  wbox(cur.sign, cx + ox - 0.3, cz + oz - 5.2, cx + ox + 0.3, cz + oz - 4.6, y1 + 28, y1 + 28 + 0.1 + 0, C(0xff4040));
  wbox(S, cx + ox - 0.12, cz + oz - 5.1, cx + ox + 0.12, cz + oz - 4.7, y1 + 28, 368, C(0xeceeee));
  wbox(cur.sign, cx + ox - 0.2, cz + oz - 5.2, cx + ox + 0.2, cz + oz - 4.6, 366, 368, C(0xff5040));
  ENT.roofY = y1 + 14;
  ENT.pc = tint;
}

/** #3  "Halo" 296 m: slender graphite shaft with white vertical ribs, crowned with an open ring */
function superHalo(lot, r) {
  const G = cur.glass, S = cur.solid, SG = cur.sign;
  const cx = lot.x, cz = lot.z, tint = C(0xb4cfe4), rib = C(0xf2f4f5), band = C(0x3c4650);
  const o = { bw: 2.8, fh: 4.0, uo: 0, vo: 0, accentB: G, accentCol: shade(tint, 0.55) };
  setFrame(0, 0, 'south');
  const prof = [[0, 17, 6], [30, 16, 6], [150, 14.2, 6.4], [250, 12.4, 6.4]]; // y, half-width, chamfer
  const R = (i) => ringCh(cx, cz, prof[i][1], prof[i][1], prof[i][2]);
  // base block
  const rb0 = ringCh(cx, cz, 22, 20, 3);
  loftSkin(G, rb0, rb0, 0, 16, C(0xdce8f0), { ...o, accent: null });
  capRing(S, rb0, 16, C(0xb0b4b6));
  wbox(SG, cx - 10, cz + 20 - 0.1, cx + 10, cz + 20 + 0.1, 0.3, 6.5, C(0xdff0ff));
  regW('podium', cx - 22, cz - 20, cx + 22, cz + 20, 0, 16);
  const shaftBoxes = [];
  for (let i = 0; i < 3; i++) {
    const a = R(i), b = R(i + 1), ya = Math.max(prof[i][0], 16), yb = prof[i + 1][0];
    const t0 = (ya - prof[i][0]) / (yb - prof[i][0]);
    const ra = lerpRing(a, b, t0);
    loftSkin(G, ra, b, ya, yb, tint, { ...o, accent: [1, 3, 5, 7] });
    capRing(S, b, yb, C(0xa0a6aa));
    shaftBoxes.push([ringBox(ra), ringBox(b), ya, yb]);
  }
  // sky-lobby bands
  for (const yy of [92, 176]) {
    const t = yy < 150 ? (yy - 30) / 120 : (yy - 150) / 100;
    const base = yy < 150 ? lerpRing(R(1), R(2), t) : lerpRing(R(2), R(3), t);
    const g = base.map((p) => [cx + (p[0] - cx) * 1.015, cz + (p[1] - cz) * 1.015]);
    loftSkin(S, g, g, yy, yy + 6, band, { ...o, accent: null, bw: 3, fh: 4 });
    capRing(S, g, yy + 6, C(0xb4b8bb));
  }
  // vertical ribs along the four main faces
  for (let k = -3; k <= 3; k++) {
    if (k === 0) continue;
    for (const [axis, sgn] of [['z', 1], ['z', -1], ['x', 1], ['x', -1]]) {
      const seg = [[30, 150], [150, 250]];
      for (const [ya, yb] of seg) {
        const hwA = ya < 150 ? 16 - (ya - 30) / 120 * 1.8 : 14.2 - (ya - 150) / 100 * 1.8;
        const hwB = ya < 150 ? 16 - (yb - 30) / 120 * 1.8 : 14.2 - (yb - 150) / 100 * 1.8;
        const off = k * (hwA * 0.28);
        const offB = k * (hwB * 0.28);
        REF = [cx, (ya + yb) / 2, cz];
        const P = (d, w, y) => axis === 'z' ? [cx + w, y, cz + sgn * d] : [cx + sgn * d, y, cz + w];
        const rw = 0.35;
        // thin standing blade, protrudes 0.5 m
        quad(S, ...P(hwA + 0.5, off - rw, ya), ...P(hwA + 0.5, off + rw, ya), ...P(hwB + 0.5, offB + rw, yb), ...P(hwB + 0.5, offB - rw, yb), rib);
        quad(S, ...P(hwA, off - rw, ya), ...P(hwA + 0.5, off - rw, ya), ...P(hwB + 0.5, offB - rw, yb), ...P(hwB, offB - rw, yb), rib);
        quad(S, ...P(hwA, off + rw, ya), ...P(hwA + 0.5, off + rw, ya), ...P(hwB + 0.5, offB + rw, yb), ...P(hwB, offB + rw, yb), rib);
      }
    }
  }
  // open ring crown (ring plane = Z-Y), lit rim
  const rc = 250;
  wbox(S, cx - 12.9, cz - 12.9, cx + 12.9, cz + 12.9, 250, 251.2, C(0xc4c8cb));
  const ringR = 23, ringY = rc + 22;
  torusX(S, cx, ringY, cz, ringR, 2.2, C(0xe9edf0), 30, 8);
  torusX(SG, cx, ringY, cz, ringR - 0.1, 0.9, C(0xcfe8ff), 30, 6);
  // two prongs lifting the ring from the shaft
  wbox(S, cx - 1.2, cz - 14, cx + 1.2, cz - 10, 251.2, ringY - ringR * 0.6, C(0xdfe3e6));
  wbox(S, cx - 1.2, cz + 10, cx + 1.2, cz + 14, 251.2, ringY - ringR * 0.6, C(0xdfe3e6));
  wbox(S, cx - 0.3, cz - 0.3, cx + 0.3, cz + 0.3, ringY + ringR + 0.2, 296, C(0xe6e9ec));
  wbox(SG, cx - 0.35, cz - 0.35, cx + 0.35, cz + 0.35, 292, 296, C(0xff5040));
  // a slim lit disc/finial inside the ring
  wbox(SG, cx - 0.5, cz - 4.5, cx + 0.5, cz + 4.5, ringY - 0.3, ringY + 0.3, C(0xbfe0ff));
  for (const [bA, bB, ya, yb] of shaftBoxes) regW(ya < 40 ? 'tower' : 'tier', Math.min(bA[0], bB[0]), Math.min(bA[1], bB[1]), Math.max(bA[2], bB[2]), Math.max(bA[3], bB[3]), ya, yb);
  ENT.roofY = 251;
  ENT.pc = tint;
}

// ---------- window textures ----------
// Emissive atlas: RGB = window light colour (white, a few coloured curtains), ALPHA = per-cell random 0.5..1.
// The shader lights a cell when its random value < the building's lit density (vertex attribute aNight.x).
function makeAtlas(style, seed) {
  const N = 512, S = 64, G = 8;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const ca = mk(), ce = mk(), a = ca.getContext('2d'), e = ce.getContext('2d');
  const r = mulberry32(seed);
  e.fillStyle = '#000'; e.fillRect(0, 0, N, N); // opaque black: frames/walls never emit, alpha 1 = never lit
  const curtains = ['#ff9fb4', '#9fe8b0', '#ffc27a', '#a4c8ff', '#ffe27a'];
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const x = gx * S, y = gy * S;
    let wr = null;
    if (style === 'glass') {
      a.fillStyle = '#eef3f6'; a.fillRect(x, y, S, S);
      const l = 150 + Math.floor(r() * 60);
      const gr = a.createLinearGradient(x, y, x + S, y + S); gr.addColorStop(0, `rgb(${l - 40},${l - 10},${l + 15})`); gr.addColorStop(1, `rgb(${l - 70},${l - 40},${l - 10})`);
      a.fillStyle = gr; a.fillRect(x + 2, y + 2, S - 3, 40);
      a.fillStyle = '#aeb8bf'; a.fillRect(x, y + 44, S, 20);
      a.fillStyle = '#f9fbfc'; a.fillRect(x, y, 2, S);
      wr = [x + 2, y + 2, S - 3, 40];
    } else if (style === 'apt') {
      a.fillStyle = '#f4f2ec'; a.fillRect(x, y, S, S);
      a.fillStyle = '#c9cac6'; a.fillRect(x, y + 46, S, 18);
      a.fillStyle = '#7b8a92'; a.fillRect(x, y + 44, S, 3);
      a.fillStyle = '#e8ecee'; a.fillRect(x + 2, y + 49, S - 4, 12);
      a.fillStyle = '#b5bcc0'; for (let i = 0; i < 12; i++) a.fillRect(x + 4 + i * 5, y + 49, 1, 12);
      a.fillStyle = '#d6d4cd'; a.fillRect(x, y, 6, 44); a.fillRect(x + S - 6, y, 6, 44);
      a.fillStyle = '#4b5d6e'; a.fillRect(x + 8, y + 6, S - 16, 38);
      a.fillStyle = r() < 0.35 ? '#c8bfa8' : '#5f7387'; a.fillRect(x + 10, y + 8, S - 20, 34);
      a.fillStyle = '#4b5d6e'; a.fillRect(x + S / 2 - 1, y + 6, 2, 38);
      wr = [x + 10, y + 8, S - 20, 34];
    } else if (style === 'house') {
      a.fillStyle = '#f5f3ee'; a.fillRect(x, y, S, S);
      a.fillStyle = '#e4e1da'; a.fillRect(x, y + 58, S, 6);
      a.fillStyle = '#6b7075'; a.fillRect(x + 14, y + 14, 36, 34);
      a.fillStyle = r() < 0.3 ? '#cfc7b2' : '#5a7288'; a.fillRect(x + 16, y + 16, 32, 30);
      a.fillStyle = '#6b7075'; a.fillRect(x + 31, y + 14, 2, 34);
      wr = [x + 16, y + 16, 32, 30];
    } else if (style === 'prox') {
      // cheap averaged facade for far tiles; cell (7,7) is a plain wall/roof cell
      a.fillStyle = '#f0f0ec'; a.fillRect(x, y, S, S);
      if (!(gx === 7 && gy === 7)) {
        a.fillStyle = '#7d8a96'; a.fillRect(x + 8, y + 10, S - 16, 30);
        wr = [x + 8, y + 10, S - 16, 30];
      }
    } else {
      a.fillStyle = '#e6e9eb'; a.fillRect(x, y, S, S);
      a.fillStyle = '#cfd4d8'; for (let i = 0; i < S; i += 4) a.fillRect(x + i, y, 2, S);
      a.fillStyle = '#566879'; a.fillRect(x + 5, y + 8, S - 10, 12);
      a.fillStyle = '#e6e9eb'; for (let i = 0; i < 4; i++) a.fillRect(x + 5 + i * 14, y + 8, 1.5, 12);
      wr = [x + 5, y + 8, S - 10, 12];
    }
    if (wr) {
      const rnd = r(), cu = r() < 0.07;
      const col = cu ? curtains[Math.floor(r() * curtains.length)] : (r() < 0.5 ? '#ffffff' : '#f4f6ff');
      const cc = new THREE.Color(col), im = e.createImageData(wr[2] - 4, wr[3] - 4);
      for (let q = 0; q < im.data.length; q += 4) { im.data[q] = cc.r * 255; im.data[q + 1] = cc.g * 255; im.data[q + 2] = cc.b * 255; im.data[q + 3] = Math.round(255 * (0.5 + 0.5 * rnd)); }
      e.putImageData(im, Math.round(wr[0] + 2), Math.round(wr[1] + 2));
    }
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(ca, true), em: tex(ce, true) };
}

/** window material: emissive map gated per building by aNight = (lit density, warmth) */
function windowMaterial(atlas, glass, haze) {
  const m = new THREE.MeshStandardMaterial({
    map: atlas.map, emissiveMap: atlas.em, emissive: 0xffffff, emissiveIntensity: 0,
    vertexColors: true, roughness: glass ? 0.21 : 0.8, metalness: glass ? 0.35 : 0.0,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'attribute vec2 aNight;\nvarying vec2 vNight;\nvoid main() {\n  vNight = aNight;')
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'varying vec2 vNight;\nvoid main() {')
      .replace('#include <emissivemap_fragment>', `
        vec4 emTex = texture2D( emissiveMap, vEmissiveMapUv );
        float cellRnd = ( emTex.a - 0.5 ) * 2.0;
        float cellsPerPx = max( length( dFdx( vEmissiveMapUv ) ), length( dFdy( vEmissiveMapUv ) ) ) / 0.125;
        float mipK = smoothstep( 0.35, 1.1, cellsPerPx );
        float lit = mix( step( cellRnd, vNight.x ), vNight.x, mipK );
        vec3 nTint = mix( vec3( 0.74, 0.88, 1.0 ), vec3( 1.0, 0.70, 0.36 ), vNight.y );
        float cellB = mix( 0.55, 1.0, fract( cellRnd * 13.7 ) );
        totalEmissiveRadiance *= emTex.rgb * nTint * lit * mix( cellB, 0.8, mipK );`);
    if (glass) {
      // Only the window mask reflects the sky. Preserve mullions and night emission.
      sh.uniforms.cityHaze = { value: haze };
      sh.fragmentShader = 'uniform vec3 cityHaze;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 V = normalize(vViewPosition);
        vec3 reflected = inverseTransformDirection(reflect(-V, normal), viewMatrix);
        float fresnel = pow(1.0 - clamp(dot(normal, V), 0.0, 1.0), 4.0);
        float pane = smoothstep(0.03, 0.5, emTex.r);
        float skyMix = smoothstep(-0.32, 0.32, reflected.y);
        vec3 env = cityHaze * mix(vec3(0.09,0.13,0.18), vec3(0.84,0.96,1.0), skyMix);
        outgoingLight += env * pane * (0.24 + 0.56 * fresnel);
        #include <opaque_fragment>`);
    }
  };
  m.customProgramCacheKey = () => glass ? 'city-glass' : 'city-wall';
  return m;
}

// ---------- LOD proxies ----------
/** world-space box with window uv (for the proxy atlas) */
function pbox(B, x0, z0, x1, z1, y0, y1, col, topCol, bw, fh, uo, vo) {
  REF = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const ux = Math.max(1, Math.round((x1 - x0) / bw)) / 8, uz = Math.max(1, Math.round((z1 - z0) / bw)) / 8;
  const v0 = vo, v1 = vo + Math.max(1, Math.round((y1 - y0) / fh)) / 8;
  quad(B, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, col, uo, v0, uo + ux, v1);
  quad(B, x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, col, uo, v0, uo + ux, v1);
  quad(B, x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0, col, uo, v0, uo + uz, v1);
  quad(B, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, col, uo, v0, uo + uz, v1);
  quad(B, x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1, topCol, 0.94, 0.94, 0.94, 0.94);
}
function emitProxy(ent, B) {
  const col = ent.pc || WALLS[0], top = ent.rc || CONC[0];
  const bw = ent.bw || 3.0, fh = ent.fh || 3.2;
  const rr = mulberry32(ent.lotId * 977 + 13);
  const uo = Math.floor(rr() * 7) / 8, vo = Math.floor(rr() * 7) / 8;
  for (const b of ent.boxes) {
    if (b.y1 - b.y0 < 0.5) continue;
    pbox(B, b.minX, b.minZ, b.maxX, b.maxZ, b.y0, b.y1, col, shade(top, 0.95), bw, fh, uo, vo);
  }
  if (ent.gf) pbox(B, ent.gf.minX, ent.gf.minZ, ent.gf.maxX, ent.gf.maxZ, 0, ent.gf.y1, C(0xcfcfca), shade(top, 0.95), bw, fh, uo, vo);   // closed ground floor of a hollow shop row
}

const NIGHT_BY_USE = { // [base lit density, warmth]
  office: [0.11, 0.06], hotel: [0.3, 0.8], residentialTower: [0.3, 0.9], commercial: [0.2, 0.35], mixed: [0.26, 0.65],
  apartment: [0.28, 0.9], apartmentLow: [0.27, 0.95], house: [0.2, 1.0], factory: [0.05, 0.2], warehouse: [0.03, 0.15],
};

// ---------- main ----------
export function buildBuildings(ctx) {
  chunks = new Array(NCH * NCH);
  const sup = newChunk();
  const plan = ctx.plan;
  FENCES = (ctx.colliders ??= []);
  try { LKS = metroStreetLayout(plan).linkByLot; } catch (e) { console.warn('[buildings] basement links', e); LKS = null; }
  HSL = hollowShopLots(plan); pch = new Map();
  PIERS = (plan.transit && plan.transit.piers) || [];
  const generic = new Set(GENERIC_USES);
  let count = 0;
  for (const lot of plan.lots) {
    if (lot.use === 'compound' || !generic.has(lot.use)) continue; // compounds: src/buildings/compounds.js
    const r = mulberry32(lot.seed);
    const isSuper = !!lot.supertall;
    cur = isSuper ? sup : chunkFor(lot.x, lot.z);
    const fr = lot.frontage || 'south';
    setFrame(lot.x, lot.z, fr);
    LK = (LKS && LKS.get(lot.id)) || null;   // (supertall: grand lobby in the glass base, see superCut)
    ENT = { lotId: lot.id, use: lot.use, zone: plan.blocks[lot.blockId].zone, front: fr, shopfront: lot.use === 'mixed', roofY: lot.height, supertall: lot.supertall || 0, boxes: [] };
    ctx.buildingRegistry.push(ENT);
    const nb = NIGHT_BY_USE[lot.use];
    const rn = mulberry32(lot.seed ^ 0x5bd1e995);
    NIGHT = [Math.min(0.95, nb[0] * (0.45 + rn() * 1.2)), Math.min(1, Math.max(0, nb[1] + (rn() - 0.5) * 0.3))];
    const ew = fr === 'east' || fr === 'west';
    const LW = ew ? lot.d : lot.w, LD = ew ? lot.w : lot.d;
    if (isSuper) {
      NIGHT = [[0, 0.3, 0.5, 0.28][lot.supertall], [0, 0.12, 0.6, 0.05][lot.supertall]];
      [null, superMeridian, superTerraces, superHalo][lot.supertall](lot, r);
      LK = null; count++; continue;
    }
    switch (lot.use) {
      case 'house': genHouse(lot, LW, LD, r); break;
      case 'apartmentLow': genApartmentLow(lot, LW, LD, r); break;
      case 'apartment': genApartment(lot, LW, LD, r); break;
      case 'commercial': if (lot.height > 55) genTower(lot, LW, LD, r); else genCommercial(lot, LW, LD, r, false); break;
      case 'mixed': if (lot.height > 55) genTower(lot, LW, LD, r); else genCommercial(lot, LW, LD, r, true); break;
      case 'office': case 'hotel': case 'residentialTower': genTower(lot, LW, LD, r); break;
      case 'factory': genFactory(lot, LW, LD, r); break;
      case 'warehouse': genWarehouse(lot, LW, LD, r); break;
    }
    if (!ENT.pc && ENT.boxes.length) { ENT.pc = lot.use === 'factory' ? C(0xd4d8da) : C(0xd8d4c8); ENT.rc = C(0x9a9d9e); ENT.bw = 3.5; ENT.fh = 5; }
    LK = null;
    emitProxy(ENT, cur.prox);
    count++;
  }

  // materials
  const atlases = { glass: makeAtlas('glass', 11), apt: makeAtlas('apt', 22), house: makeAtlas('house', 33), fact: makeAtlas('fact', 44), prox: makeAtlas('prox', 55) };
  const mats = {};
  const winMats = [];
  for (const k of ['glass', 'apt', 'house', 'fact', 'prox']) {
    const m = windowMaterial(atlases[k], k === 'glass', ctx.scene.fog.color);
    mats[k] = m; winMats.push(m);
  }
  mats.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0 });
  // lit glass / signs: emissive = vertex colour, driven by night factor
  mats.sign = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0 });
  mats.sign.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
  };

  const NIGHT_KEYS = new Set(['glass', 'apt', 'house', 'fact', 'prox']);
  const makeMeshes = (c, group, keys) => {
    let tris = 0;
    for (const key of keys) {
      const b = c[key];
      if (!b.nv) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.pos.a.slice(0, b.pos.n), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.nor.a.slice(0, b.nor.n), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(b.uv.a.slice(0, b.uv.n), 2));
      g.setAttribute('color', new THREE.BufferAttribute(b.col.a.slice(0, b.col.n), 3));
      if (NIGHT_KEYS.has(key)) g.setAttribute('aNight', new THREE.BufferAttribute(b.nt.a.slice(0, b.nt.n), 2));
      g.setIndex(new THREE.BufferAttribute(b.idx.a.slice(0, b.idx.n), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, mats[key]);
      m.castShadow = key !== 'prox'; m.receiveShadow = key !== 'prox';
      m.matrixAutoUpdate = false; m.updateMatrix();
      group.add(m);
      tris += b.tris;
      for (const k of Object.keys(b)) delete b[k];
    }
    return tris;
  };

  const root = new THREE.Group();
  const DETAIL = ['glass', 'apt', 'house', 'fact', 'solid', 'sign'];
  let detailTris = 0, proxTris = 0, nDetail = 0, nProx = 0;
  const FAR = 1100;
  for (const c of chunks) {
    if (!c) continue;
    const gd = new THREE.Group(), gp = new THREE.Group();
    detailTris += makeMeshes(c, gd, DETAIL);
    proxTris += makeMeshes(c, gp, ['prox']);
    if (gd.children.length) { root.add(gd); ctx.lod.register(gd, { far: FAR }); nDetail += gd.children.length; }
    if (gp.children.length) { root.add(gp); ctx.lod.register(gp, { near: FAR }); nProx += gp.children.length; }
  }
  // hollow-shop plinths: one plain mesh per SHELL_TILE, hidden by the hollow framework while the tile's real shells are live
  ctx.hollowPlinth = new Map();
  let plinthTris = 0;
  for (const [key, c] of pch) {
    const g = new THREE.Group(); g.name = 'plinth:' + key;
    plinthTris += makeMeshes(c, g, ['solid']);
    for (const m of g.children) m.castShadow = false;   // the mass above casts the building's shadow; saves a shadow-pass draw per tile
    if (g.children.length) { root.add(g); ctx.lod.register(g, { far: FAR }); ctx.hollowPlinth.set(key, g.children[0]); }
  }
  pch = null;
  const gs = new THREE.Group(); // supertalls: always visible
  const supTris = makeMeshes(sup, gs, DETAIL);
  root.add(gs);
  chunks = null; cur = null; ENT = null;
  ctx.addLayer('buildings', root);
  ctx.onTimeChange((cx) => {
    const n = cx.nightFactor;
    const ei = n < 0.05 ? 0 : 1.05 * n;
    for (const m of winMats) m.emissiveIntensity = ei;
    mats.sign.emissiveIntensity = n < 0.05 ? 0 : 1.5 * n;
  });
  console.info(`[buildings] ${count} buildings; detail ${nDetail} meshes ${detailTris} tris; proxy ${nProx} meshes ${proxTris} tris; supertall ${gs.children.length} meshes ${supTris} tris; hollow-shop plinths ${ctx.hollowPlinth.size} tiles ${plinthTris} tris`);
}
