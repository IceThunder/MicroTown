// Community places on the empty blocks of the districts (issue #128): shared by ME and MW.
// Blocks are picked from plan data (district + resLow zone): on a 6 m grid inside the 4 m edge inset, at least half must be free. Up to two
// free rectangles per block (30 x 24 to 60 x 42 m, clear of lots, courts, parking rows and sheds: kit.groundUsed) get different places,
// taken in turn from the district's list: sports, allotment, picnic, oldGreen (chess tables, round tree seat, drying racks), orchard.
// One merged vertex-coloured mesh per district + shared ctx.assets; no per-frame work.
import * as THREE from 'three';
import { Builder } from './builder.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const TORUS = new THREE.TorusGeometry(0.23, 0.022, 6, 12);
const BASE = 0.14, LINE = 0.17, SOIL = 0.24;

const COL = {
  courtG: '#2f6b4f', courtR: '#9a4638', line: '#f2f2ee', steel: '#8b9298', dark: '#3a3f44', board: '#eef0f2', rim: '#e06a2c',
  wood: '#a47a52', woodD: '#755638', woodL: '#c49a6c', soil: '#5a4632', gravel: '#c8bca6', pave: '#d4cbb8',
  fence: '#6f7f78', picket: '#d9d2c0', shedW: '#b8a88a', shedR: '#6b5a4a', shedD: '#7a6a55', butt: '#5f7f8c',
  brick: '#9a5a44', grill: '#30353a', table: '#b48a5c', seat: '#9a7448',
};
const CROPS = ['#4f8a3a', '#6fa84a', '#3f7a35', '#86b85a'];

// ---------------- geometry helpers ----------------
function box(B, x, y0, z, sx, h, sz, col, ry = 0) {
  B.add(BOX, x, y0 + h / 2, z, col, 0, ry, 0, sx, h, sz);
}
function flat(B, x0, x1, z0, z1, top, col) {
  if (x1 - x0 < 0.02 || z1 - z0 < 0.02) return;
  const h = 0.02;
  B.add(BOX, (x0 + x1) / 2, top - h / 2, (z0 + z1) / 2, col, 0, 0, 0, x1 - x0, h, z1 - z0);
}
function cyl(B, x, y0, z, r, h, col) {
  B.add(CYL, x, y0 + h / 2, z, col, 0, 0, 0, r, h, r);
}

// ---------------- local frame of the chosen rectangle ----------------
// u = long axis (0..L), v = short axis (0..S); world mapping swaps axes when the rectangle is taller than wide.
function makeFrame(R) {
  const rw = R.maxX - R.minX, rd = R.maxZ - R.minZ, alongX = rw >= rd;
  const L = alongX ? rw : rd, S = alongX ? rd : rw;
  const map = (u, v) => alongX ? [R.minX + u, R.minZ + v] : [R.minX + v, R.minZ + u];
  const size = (su, sv) => alongX ? [su, sv] : [sv, su];
  const aabb = (u0, u1, v0, v1) => alongX
    ? { minX: R.minX + Math.min(u0, u1), maxX: R.minX + Math.max(u0, u1), minZ: R.minZ + Math.min(v0, v1), maxZ: R.minZ + Math.max(v0, v1) }
    : { minX: R.minX + Math.min(v0, v1), maxX: R.minX + Math.max(v0, v1), minZ: R.minZ + Math.min(u0, u1), maxZ: R.minZ + Math.max(u0, u1) };
  const dir = (du, dv) => alongX ? [du, dv] : [dv, du];
  const ry = (du, dv) => { const [fx, fz] = dir(du, dv); return Math.atan2(fx, fz); };
  return { R, alongX, L, S, map, size, aabb, dir, ry };
}
function lbox(B, F, u, v, y0, su, h, sv, col) {
  const [x, z] = F.map(u, v), [sx, sz] = F.size(su, sv);
  B.add(BOX, x, y0 + h / 2, z, col, 0, 0, 0, sx, h, sz);
}
function lflat(B, F, u0, u1, v0, v1, top, col) {
  const [x0, z0] = F.map(Math.min(u0, u1), Math.min(v0, v1));
  const [x1, z1] = F.map(Math.max(u0, u1), Math.max(v0, v1));
  flat(B, Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), top, col);
}
/** thin white line between two local points (top at yTop) */
function lineSeg(B, F, u0, v0, u1, v1, width, yTop, col) {
  const [x0, z0] = F.map(u0, v0), [x1, z1] = F.map(u1, v1);
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  if (len < 0.02) return;
  B.add(BOX, (x0 + x1) / 2, yTop - 0.015, (z0 + z1) / 2, col, 0, Math.atan2(dx, dz), 0, width, 0.03, len);
}

// ---------------- placement checks ----------------
function freeFrac(kit, bb, r = 0.45, step = 3) {
  const nx = Math.max(1, Math.ceil((bb.maxX - bb.minX) / step)), nz = Math.max(1, Math.ceil((bb.maxZ - bb.minZ) / step));
  let free = 0, total = 0;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = bb.minX + (bb.maxX - bb.minX) * i / nx, z = bb.minZ + (bb.maxZ - bb.minZ) * j / nz;
    total++; if (kit.placeable(x, z, r)) free++;
  }
  return total ? free / total : 0;
}
function samplesFree(kit, bb, step = 1.6, r = 0.3) {
  const nx = Math.max(1, Math.ceil((bb.maxX - bb.minX) / step)), nz = Math.max(1, Math.ceil((bb.maxZ - bb.minZ) / step));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = bb.minX + (bb.maxX - bb.minX) * i / nx, z = bb.minZ + (bb.maxZ - bb.minZ) * j / nz;
    if (!kit.placeable(x, z, r)) return false;
  }
  return true;
}
function hitsPlaced(placed, bb, m = 0.08) {
  for (const q of placed) if (bb.maxX + m > q.minX && bb.minX - m < q.maxX && bb.maxZ + m > q.minZ && bb.minZ - m < q.maxZ) return true;
  return false;
}
function nearDoor(doors, bb, lim = 3.5) {
  for (const o of doors) if (o.x > bb.minX - lim && o.x < bb.maxX + lim && o.z > bb.minZ - lim && o.z < bb.maxZ + lim) return true;
  return false;
}
function pointsFree(kit, bb, r = 0.3) {
  const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
  return kit.placeable(bb.minX, bb.minZ, r) && kit.placeable(bb.maxX, bb.minZ, r) &&
    kit.placeable(bb.minX, bb.maxZ, r) && kit.placeable(bb.maxX, bb.maxZ, r) && kit.placeable(cx, cz, r);
}
function canStand(kit, doors, placed, bb, r = 0.3, step = 0) {
  if (hitsPlaced(placed, bb) || nearDoor(doors, bb, 3.5)) return false;
  return step ? samplesFree(kit, bb, step, r) : pointsFree(kit, bb, r);
}
function canCenter(kit, doors, placed, bb, r = 0.35) {
  if (hitsPlaced(placed, bb) || nearDoor(doors, bb, 3.5)) return false;
  return kit.placeable((bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2, r);
}
function addSolid(kit, placed, bb, y0, y1) {
  placed.push(bb);
  kit.collider({ minX: bb.minX, maxX: bb.maxX, minZ: bb.minZ, maxZ: bb.maxZ, y0, y1 });
}

// ---------------- site selection ----------------
const STEP = 6, INSET = 4, MAXU = 60, MAXV = 42;
/** free cells of a block on a 6 m grid; cells on a lot or on a court / parking row of the fill are taken */
function siteGrid(kit, b) {
  const nx = Math.floor((b.w - 2 * INSET) / STEP), nz = Math.floor((b.d - 2 * INSET) / STEP);
  if (nx < 5 || nz < 4) return null;
  const x0 = b.minX + INSET, z0 = b.minZ + INSET, free = new Uint8Array(nx * nz);
  let nFree = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * STEP, z = z0 + (j + 0.5) * STEP;
    if (kit.groundUsed(x, z, 3.5)) { free[j * nx + i] = 2; continue; }   // never inside a site
    if (kit.placeable(x, z, 2.8)) { free[j * nx + i] = 1; nFree++; }
  }
  return { nx, nz, x0, z0, free, frac: nFree / (nx * nz) };
}
/** largest rectangle (up to 60 x 42 m) with at least minFrac free cells and no lot cell */
function largestRect(G, minFrac) {
  const { nx, nz, free } = G, W = nx + 1, sum = new Int32Array(W * (nz + 1)), bad = new Int32Array(W * (nz + 1));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = (j + 1) * W + i + 1, f = free[j * nx + i];
    sum[k] = sum[k - 1] + sum[k - W] - sum[k - W - 1] + (f === 1 ? 1 : 0); bad[k] = bad[k - 1] + bad[k - W] - bad[k - W - 1] + (f === 2 ? 1 : 0);
  }
  const q = (A, i, j, w, h) => A[(j + h) * W + i + w] - A[j * W + i + w] - A[(j + h) * W + i] + A[j * W + i];
  let best = null;
  for (let w = 4; w <= nx; w++) for (let h = 4; h <= nz; h++) {
    const lo = Math.max(w, h) * STEP, sh = Math.min(w, h) * STEP;
    if (lo < 30 || lo > MAXU || sh > MAXV || (best && w * h <= best.w * best.h)) continue;
    for (let j = 0; j + h <= nz && !(best && best.w === w && best.h === h); j++) for (let i = 0; i + w <= nx; i++) {
      if (q(bad, i, j, w, h) || q(sum, i, j, w, h) < minFrac * w * h) continue;
      best = { i, j, w, h }; break;
    }
  }
  if (!best) return null;
  return { cells: best, minX: G.x0 + best.i * STEP, maxX: G.x0 + (best.i + best.w) * STEP, minZ: G.z0 + best.j * STEP, maxZ: G.z0 + (best.j + best.h) * STEP };
}

// ---------------- connector path to the nearest block edge ----------------
function connectorCandidates(F, block, target) {
  const { alongX, R, L, S } = F;
  const bu0 = alongX ? block.minX - R.minX : block.minZ - R.minZ;
  const bu1 = (alongX ? block.maxX - R.maxX : block.maxZ - R.maxZ) + L;
  const bv0 = alongX ? block.minZ - R.minZ : block.minX - R.minX;
  const bv1 = (alongX ? block.maxZ - R.maxZ : block.maxX - R.maxX) + S;
  const mu = L / 2, mv = S / 2, hw = 1.2;
  return [
    { side: 'u0', alongU: false, gap: -bu0, u0: bu0, u1: target.u0, v0: mv - hw, v1: mv + hw },
    { side: 'u1', alongU: false, gap: bu1 - L, u0: target.u1, u1: bu1, v0: mv - hw, v1: mv + hw },
    { side: 'v0', alongU: true, gap: -bv0, u0: mu - hw, u1: mu + hw, v0: bv0, v1: target.v0 },
    { side: 'v1', alongU: true, gap: bv1 - S, u0: mu - hw, u1: mu + hw, v0: target.v1, v1: bv1 },
  ].sort((a, b) => a.gap - b.gap);
}
function buildConnector(kit, B, F, block, target) {
  for (const c of connectorCandidates(F, block, target)) {
    const bb = F.aabb(c.u0, c.u1, c.v0, c.v1);
    if (freeFrac(kit, bb, 0.45, 3) < 0.85 || kit.groundUsed((bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2, Math.max(1, Math.min(c.gap / 2, 6)))) continue;
    lflat(B, F, c.u0, c.u1, c.v0, c.v1, BASE, COL.pave);
    return c;
  }
  return null;
}
function connectorLamps(kit, ctx, F, doors, placed, c, stats) {
  if (!c) return;
  const u0 = c.alongU ? c.u0 : (c.u0 + c.u1) / 2, u1 = c.alongU ? c.u1 : (c.u0 + c.u1) / 2;
  const v0 = c.alongU ? (c.v0 + c.v1) / 2 : c.v0, v1 = c.alongU ? (c.v0 + c.v1) / 2 : c.v1;
  const len = Math.hypot(u1 - u0, v1 - v0);
  if (len < 10) return;
  const n = Math.max(1, Math.floor(len / 16));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
    const side = i % 2 ? 1 : -1;
    if (c.alongU) tryLamp(kit, ctx, F, doors, placed, u, v + side * 1.55, stats);
    else tryLamp(kit, ctx, F, doors, placed, u + side * 1.55, v, stats);
  }
}

// ---------------- shared props ----------------
function tryLamp(kit, ctx, F, doors, placed, u, v, stats) {
  const [x, z] = F.map(u, v);
  const bb = F.aabb(u - 0.17, u + 0.17, v - 0.17, v + 0.17);
  if (!canStand(kit, doors, placed, bb, 0.35, 0.4)) return false;
  ctx.assets?.add?.('lampPark', x, BASE, z, { ry: kit.rng() * Math.PI * 2, h: 3.7, solid: false });
  addSolid(kit, placed, bb, BASE, BASE + 3.8);
  stats.props++;
  return true;
}
function tryBench(kit, ctx, F, doors, placed, u, v, faceU, faceV, stats) {
  const [x, z] = F.map(u, v), ry = F.ry(faceU, faceV);
  const bb = F.aabb(u - 0.66, u + 0.66, v - 0.34, v + 0.34);
  if (!canStand(kit, doors, placed, bb, 0.3, 0.8)) return false;
  ctx.assets?.add?.('bench', x, BASE, z, { ry, solid: false });
  addSolid(kit, placed, bb, BASE, BASE + 0.95);
  stats.props++;
  return true;
}
function tryTree(kit, ctx, F, doors, placed, u, v, kind, h, stats, tint = kind === 'maple' ? 0x7ba044 : kind === 'birch' ? 0x8fae49 : 0x6f9f45) {
  const [x, z] = F.map(u, v);
  const bb = F.aabb(u - 0.2, u + 0.2, v - 0.2, v + 0.2);
  if (!canStand(kit, doors, placed, bb, 0.65, 0.5)) return false;
  ctx.assets?.add?.(kind, x, BASE, z, { ry: kit.rng() * Math.PI * 2, h, tint, solid: false });
  addSolid(kit, placed, bb, BASE, BASE + 2.7);
  stats.props++;
  return true;
}
function tryFlower(kit, ctx, F, doors, placed, u, v, kind, stats) {
  const [x, z] = F.map(u, v);
  const bb = F.aabb(u - 0.16, u + 0.16, v - 0.16, v + 0.16);
  if (!canStand(kit, doors, placed, bb, 0.25, 0.35)) return false;
  ctx.assets?.add?.(kind, x, BASE, z, { ry: kit.rng() * Math.PI * 2, s: 1 + kit.rng() * 0.25, solid: false });
  placed.push(bb);
  stats.props++;
  return true;
}
function placeLampsPerimeter(kit, ctx, F, doors, placed, u0, v0, u1, v1, spacing, stats) {
  const pts = [], seen = new Set();
  const addLine = (au, av, bu, bv) => {
    const len = Math.hypot(bu - au, bv - av), n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = au + (bu - au) * t, v = av + (bv - av) * t;
      const k = Math.round(u * 2) + ',' + Math.round(v * 2);
      if (seen.has(k)) continue;
      seen.add(k); pts.push([u, v]);
    }
  };
  addLine(u0, v0, u1, v0); addLine(u1, v0, u1, v1); addLine(u1, v1, u0, v1); addLine(u0, v1, u0, v0);
  for (const [u, v] of pts) tryLamp(kit, ctx, F, doors, placed, u, v, stats);
}

// ---------------- 0. community sports ground ----------------
function buildSports(kit, ctx, B, F, block, doors, placed, stats) {
  const { L, S } = F;
  const cw = 28, cd = 15;
  if (L < cw + 0.4 || S < cd + 4) return false;
  const cu0 = (L - cw) / 2, cu1 = cu0 + cw, cv0 = (S - cd) / 2, cv1 = cv0 + cd;
  const fv0 = cv0 - 0.35, fv1 = cv1 + 0.35, uMid = (cu0 + cu1) / 2, vMid = (cv0 + cv1) / 2;
  const target = { u0: cu0, u1: cu1, v0: fv0, v1: fv1 };
  const courtBB = F.aabb(cu0, cu1, cv0, cv1);
  if (freeFrac(kit, courtBB, 0.5, 3) < 0.85) return false;
  const con = buildConnector(kit, B, F, block, target);

  // court + white lines (top 0.14 / 0.17)
  lflat(B, F, cu0, cu1, cv0, cv1, BASE, (block.id & 1) ? COL.courtG : COL.courtR);
  const lw = 0.08, ins = 0.14;
  lineSeg(B, F, cu0 + ins, cv0 + ins, cu1 - ins, cv0 + ins, lw, LINE, COL.line);
  lineSeg(B, F, cu0 + ins, cv1 - ins, cu1 - ins, cv1 - ins, lw, LINE, COL.line);
  lineSeg(B, F, cu0 + ins, cv0 + ins, cu0 + ins, cv1 - ins, lw, LINE, COL.line);
  lineSeg(B, F, cu1 - ins, cv0 + ins, cu1 - ins, cv1 - ins, lw, LINE, COL.line);
  lineSeg(B, F, uMid, cv0 + ins, uMid, cv1 - ins, lw, LINE, COL.line);
  for (let i = 0; i < 14; i++) {
    const a0 = i / 14 * Math.PI * 2, a1 = (i + 1) / 14 * Math.PI * 2;
    lineSeg(B, F, uMid + Math.cos(a0) * 1.8, vMid + Math.sin(a0) * 1.8, uMid + Math.cos(a1) * 1.8, vMid + Math.sin(a1) * 1.8, lw, LINE, COL.line);
  }
  for (const end of [-1, 1]) {
    const ub = end < 0 ? cu0 + ins : cu1 - ins, uk = ub + end * 5.8, va = vMid - 2.45, vb = vMid + 2.45;
    lineSeg(B, F, uk, va, uk, vb, lw, LINE, COL.line);
    lineSeg(B, F, ub, va, uk, va, lw, LINE, COL.line);
    lineSeg(B, F, ub, vb, uk, vb, lw, LINE, COL.line);
  }

  // two hoops: post, arm, backboard, ring
  for (const end of [-1, 1]) {
    const uPost = end < 0 ? cu0 - 0.9 : cu1 + 0.9;
    const uBoard = end < 0 ? cu0 - 0.15 : cu1 + 0.15;
    const uRing = end < 0 ? cu0 + 0.15 : cu1 - 0.15;
    const pbb = F.aabb(uPost - 0.12, uPost + 0.12, vMid - 0.12, vMid + 0.12);
    if (!canStand(kit, doors, placed, pbb, 0.25, 0.35)) continue;
    lbox(B, F, uPost, vMid, BASE, 0.14, 3.2, 0.14, COL.dark);
    lbox(B, F, (uPost + uBoard) / 2, vMid, 3.10, Math.abs(uBoard - uPost) + 0.2, 0.08, 0.08, COL.steel);
    lbox(B, F, uBoard, vMid, 2.90, 0.06, 1.05, 1.8, COL.board);
    const [rx, rz] = F.map(uRing, vMid);
    B.add(TORUS, rx, 3.05, rz, COL.rim, Math.PI / 2, 0, 0, 1, 1, 1);
    addSolid(kit, placed, pbb, BASE, BASE + 3.4);
    stats.props++;
  }

  // 3 m fence on the two long sides, posts every 4 m + 3 rails, 3 m gap in the middle
  for (const fv of [fv0, fv1]) for (const [a0, a1] of [[cu0, uMid - 1.5], [uMid + 1.5, cu1]]) {
    const runLen = a1 - a0;
    const bb = F.aabb(a0, a1, fv - 0.08, fv + 0.08);
    if (!canStand(kit, doors, placed, bb, 0.2, 2)) continue;
    const np = Math.max(1, Math.round(runLen / 4));
    for (let i = 0; i <= np; i++) lbox(B, F, a0 + runLen * i / np, fv, BASE, 0.1, 3.0, 0.1, COL.fence);
    for (const ry of [0.95, 1.95, 2.90]) lbox(B, F, (a0 + a1) / 2, fv, ry, runLen, 0.05, 0.05, COL.fence);
    addSolid(kit, placed, bb, BASE, BASE + 3.1);
    stats.props++;
  }

  // two benches on each long side outside the fence
  for (const [fv, face] of [[fv0, 1], [fv1, -1]]) {
    const bv = fv - face * 0.58;
    for (const bu of [uMid - 6.5, uMid + 6.5]) tryBench(kit, ctx, F, doors, placed, bu, bv, 0, face, stats);
  }

  // four corner lamps just outside the fenced court + connector path lamps (~16 m)
  for (const u of [cu0 - 0.7, cu1 + 0.7]) for (const v of [fv0 - 0.7, fv1 + 0.7]) tryLamp(kit, ctx, F, doors, placed, u, v, stats);
  connectorLamps(kit, ctx, F, doors, placed, con, stats);
  return true;
}

// ---------------- 1. allotment gardens ----------------
function buildAllotment(kit, ctx, B, F, block, doors, placed, stats) {
  const { L, S } = F;
  const tu = (bc) => bc * 5 + (bc + 1) * 1.6 + 0.8;
  const tv = (br) => br * 3 + (br + 1) * 1.6 + 0.8;
  let bc = 0, br = 0;
  while (bc + 2 <= 10 && tu(bc + 2) <= L - 0.4) bc += 2;
  while (br + 2 <= 6 && tv(br + 2) <= S - 0.4) br += 2;
  if (bc < 2 || br < 2) return false;

  const con = buildConnector(kit, B, F, block, { u0: 0, u1: L, v0: 0, v1: S });
  const Tu = tu(bc), Tv = tv(br), gu0 = (L - Tu) / 2, gv0 = (S - Tv) / 2;

  // gravel floor over the fenced rectangle (paths between beds, margins for benches/lamps)
  if (freeFrac(kit, F.R, 0.45, 3) >= 0.85) lflat(B, F, 0, L, 0, S, BASE, COL.gravel);

  const us = [], vs = [];
  for (let c = 0, u = gu0 + 1.6; c < bc; c++) { us.push(u); u += 5 + (c === bc / 2 - 1 ? 2.4 : 1.6); }
  for (let r = 0, v = gv0 + 1.6; r < br; r++) { vs.push(v); v += 3 + (r === br / 2 - 1 ? 2.4 : 1.6); }
  const shedC = bc - 1, shedR = br - 1;

  // beds: 5 x 3 m, 0.3 m wooden edging, soil at 0.24, 4 crop rows
  for (let c = 0; c < bc; c++) for (let r = 0; r < br; r++) {
    if (c === shedC && r === shedR) continue;
    const u = us[c], v = vs[r], bb = F.aabb(u, u + 5, v, v + 3);
    if (!canStand(kit, doors, placed, bb, 0.3, 1.5)) continue;
    lbox(B, F, u + 2.5, v + 0.04, BASE, 5.0, 0.3, 0.08, COL.woodD);
    lbox(B, F, u + 2.5, v + 2.96, BASE, 5.0, 0.3, 0.08, COL.woodD);
    lbox(B, F, u + 0.04, v + 1.5, BASE, 0.08, 0.3, 2.84, COL.woodD);
    lbox(B, F, u + 4.96, v + 1.5, BASE, 0.08, 0.3, 2.84, COL.woodD);
    lbox(B, F, u + 2.5, v + 1.5, BASE, 4.84, SOIL - BASE, 2.84, COL.soil);
    const ch = 0.2 + kit.rng() * 0.5, cc = CROPS[Math.floor(kit.rng() * CROPS.length)];
    for (let i = 0; i < 4; i++) lbox(B, F, u + 2.5, v + 0.375 + i * 0.75, SOIL, 4.5, ch, 0.5, cc);
    addSolid(kit, placed, bb, BASE, 0.45);
    stats.props++;
  }

  // tool shed 3 x 2.4 x 2.3 m with sloped roof + two water butts in the reserved corner slot
  const su = us[shedC], sv = vs[shedR];
  const shu0 = su + 1.0, shu1 = shu0 + 3.0, shv0 = sv + 0.3, shv1 = shv0 + 2.4;
  const sbb = F.aabb(shu0 - 0.1, shu1 + 0.1, shv0 - 0.1, shv1 + 0.1);
  if (canStand(kit, doors, placed, sbb, 0.3, 1.0)) {
    lbox(B, F, shu0 + 1.5, shv0 + 1.2, BASE, 3.1, 0.06, 2.5, '#b8b4aa');
    lbox(B, F, shu0 + 1.5, shv0 + 0.05, 0.20, 3.0, 1.95, 0.10, COL.shedW);
    lbox(B, F, shu0 + 1.5, shv1 - 0.05, 0.20, 3.0, 1.65, 0.10, COL.shedW);
    lbox(B, F, shu0 + 0.05, shv0 + 1.2, 0.20, 0.10, 1.70, 2.4, COL.shedW);
    lbox(B, F, shu1 - 0.05, shv0 + 1.2, 0.20, 0.10, 1.70, 2.4, COL.shedW);
    lbox(B, F, shu0 + 1.5, shv1 - 0.02, 0.20, 0.9, 1.45, 0.04, COL.shedD);
    const pitch = Math.atan2(0.30, 2.4), [rx, rz] = F.map(shu0 + 1.5, shv0 + 1.2);
    if (F.alongX) B.add(BOX, rx, 2.08, rz, COL.shedR, pitch, 0, 0, 3.4, 0.10, 2.8);
    else B.add(BOX, rx, 2.08, rz, COL.shedR, 0, 0, -pitch, 2.8, 0.10, 3.4);
    addSolid(kit, placed, sbb, BASE, 2.30);
    stats.props++;
  }
  for (const bv of [shv0 + 0.7, shv0 + 1.7]) {
    const bu = su + 0.5, bb = F.aabb(bu - 0.3, bu + 0.3, bv - 0.3, bv + 0.3);
    if (!canStand(kit, doors, placed, bb, 0.3, 0.5)) continue;
    const [x, z] = F.map(bu, bv);
    cyl(B, x, BASE, z, 0.28, 1.1, COL.butt);
    addSolid(kit, placed, bb, BASE, BASE + 1.25);
    stats.props++;
  }

  // low picket fence around the rectangle, 2.4 m opening in the middle of each side
  const fx0 = 0.16, fx1 = L - 0.16, fv0 = 0.16, fv1 = S - 0.16, mu = L / 2, mv = S / 2, gap = 1.2;
  const run = (alongU, a0, a1, fixed) => {
    const bb = alongU ? F.aabb(a0, a1, fixed - 0.08, fixed + 0.08) : F.aabb(fixed - 0.08, fixed + 0.08, a0, a1);
    if (!canStand(kit, doors, placed, bb, 0.18, 2)) return;
    const len = a1 - a0, np = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= np; i++) {
      const t = a0 + len * i / np;
      if (alongU) lbox(B, F, t, fixed, BASE, 0.11, 1.0, 0.11, COL.fence);
      else lbox(B, F, fixed, t, BASE, 0.11, 1.0, 0.11, COL.fence);
    }
    for (const y of [0.44, 0.86]) {
      if (alongU) lbox(B, F, (a0 + a1) / 2, fixed, y, len, 0.05, 0.04, COL.fence);
      else lbox(B, F, fixed, (a0 + a1) / 2, y, 0.04, 0.05, len, COL.fence);
    }
    const nPick = Math.max(1, Math.round(len / 0.75));
    for (let i = 0; i <= nPick; i++) {
      const t = a0 + len * i / nPick;
      if (alongU) lbox(B, F, t, fixed, BASE + 0.18, 0.1, 0.72, 0.035, COL.picket);
      else lbox(B, F, fixed, t, BASE + 0.18, 0.035, 0.72, 0.1, COL.picket);
    }
    addSolid(kit, placed, bb, BASE, BASE + 1.05);
    stats.props++;
  };
  run(true, fx0, mu - gap, fv0); run(true, mu + gap, fx1, fv0);
  run(true, fx0, mu - gap, fv1); run(true, mu + gap, fx1, fv1);
  run(false, fv0, mv - gap, fx0); run(false, mv + gap, fv1, fx0);
  run(false, fv0, mv - gap, fx1); run(false, mv + gap, fv1, fx1);

  // benches inside the fence in the margin along the long sides
  for (const [v, face] of [[0.64, 1], [S - 0.64, -1]]) {
    for (const u of [L * 0.25, L * 0.75]) tryBench(kit, ctx, F, doors, placed, u, v, 0, face, stats);
  }
  placeLampsPerimeter(kit, ctx, F, doors, placed, 0.55, 0.55, L - 0.55, S - 0.55, 16, stats);
  connectorLamps(kit, ctx, F, doors, placed, con, stats);
  return true;
}

// ---------------- 2. picnic green ----------------
function tryTable(kit, B, F, doors, placed, u, v, stats) {
  const bb = F.aabb(u - 0.95, u + 0.95, v - 0.84, v + 0.84);
  if (!canStand(kit, doors, placed, bb, 0.35, 1.2)) return false;
  lbox(B, F, u, v, 0.72, 1.8, 0.06, 0.75, COL.table);
  for (const s of [-1, 1]) {
    lbox(B, F, u, v + s * 0.62, 0.41, 1.8, 0.05, 0.30, COL.seat);
    for (const e of [-1, 1]) {
      lbox(B, F, u + e * 0.75, v + s * 0.28, BASE, 0.08, 0.58, 0.08, COL.dark);
      lbox(B, F, u + e * 0.75, v + s * 0.62, BASE, 0.06, 0.27, 0.06, COL.dark);
    }
  }
  addSolid(kit, placed, bb, BASE, BASE + 0.66);
  stats.props++;
  return true;
}
function tryPergola(kit, ctx, B, F, doors, placed, u0, v0, stats) {
  const posts = [[u0 + 0.14, v0 + 0.14], [u0 + 5.86, v0 + 0.14], [u0 + 0.14, v0 + 2.86], [u0 + 5.86, v0 + 2.86]];
  const bbs = posts.map(([u, v]) => F.aabb(u - 0.11, u + 0.11, v - 0.11, v + 0.11));
  for (const bb of bbs) if (!canStand(kit, doors, placed, bb, 0.25, 0.35)) return false;
  for (const bb of bbs) addSolid(kit, placed, bb, BASE, BASE + 2.46);
  for (const [u, v] of posts) lbox(B, F, u, v, BASE, 0.18, 2.46, 0.18, COL.woodD);
  lbox(B, F, u0 + 3.0, v0 + 0.14, 2.40, 6.3, 0.12, 0.12, COL.woodD);
  lbox(B, F, u0 + 3.0, v0 + 2.86, 2.40, 6.3, 0.12, 0.12, COL.woodD);
  lbox(B, F, u0 + 0.14, v0 + 1.5, 2.46, 0.12, 0.10, 3.0, COL.woodD);
  lbox(B, F, u0 + 5.86, v0 + 1.5, 2.46, 0.12, 0.10, 3.0, COL.woodD);
  for (let i = 0; i < 10; i++) lbox(B, F, u0 + 0.45 + i * 0.62, v0 + 1.5, 2.54, 0.08, 0.06, 3.2, COL.woodL);
  stats.props++;
  return true;
}
function tryBbq(kit, B, F, doors, placed, u, v, stats) {
  const bb = F.aabb(u - 0.8, u + 0.8, v - 0.48, v + 0.48);
  if (!canStand(kit, doors, placed, bb, 0.3, 0.8)) return false;
  lbox(B, F, u - 0.05, v, BASE, 1.1, 0.70, 0.70, COL.brick);
  lbox(B, F, u - 0.05, v, 0.84, 1.2, 0.06, 0.80, COL.grill);
  lbox(B, F, u + 0.70, v, 0.84, 0.35, 0.05, 0.70, COL.dark);
  lbox(B, F, u - 0.45, v + 0.24, 0.90, 0.22, 0.55, 0.22, COL.dark);
  addSolid(kit, placed, bb, BASE, BASE + 1.3);
  stats.props++;
  return true;
}
function buildPicnic(kit, ctx, B, F, block, doors, placed, stats) {
  const { L, S } = F;
  if (L < 30 || S < 24) return false;
  const rw = 2.4;
  const strips = [[0, L, 0, rw], [0, L, S - rw, S], [0, rw, rw, S - rw], [L - rw, L, rw, S - rw]];
  for (const [u0, u1, v0, v1] of strips) if (freeFrac(kit, F.aabb(u0, u1, v0, v1), 0.45, 3) < 0.85) return false;
  const con = buildConnector(kit, B, F, block, { u0: 0, u1: L, v0: 0, v1: S });
  for (const [u0, u1, v0, v1] of strips) lflat(B, F, u0, u1, v0, v1, BASE, COL.pave);

  const iu0 = rw, iu1 = L - rw, iv0 = rw, iv1 = S - rw, iL = iu1 - iu0, iS = iv1 - iv0;
  const perRow = iL >= 30 ? 5 : 4, spacing = iL / perRow;
  const tableU = [], rowV = [iv0 + iS * 0.33, iv0 + iS * 0.67];
  for (let k = 0; k < perRow; k++) tableU.push(iu0 + spacing * (k + 0.5));
  for (const v of rowV) for (const u of tableU) tryTable(kit, B, F, doors, placed, u, v, stats);

  const pu0 = iu0 + (iL - 6) / 2, pergV = [iv0, iv1 - 3];
  for (const v0 of pergV) tryPergola(kit, ctx, B, F, doors, placed, pu0, v0, stats);
  tryBbq(kit, B, F, doors, placed, pu0 - 1.15, pergV[0] + 1.5, stats);
  tryBbq(kit, B, F, doors, placed, pu0 + 7.15, pergV[1] + 1.5, stats);

  // trees between adjacent tables in each row
  for (let r = 0; r < 2; r++) for (let k = 0; k < perRow - 1; k++) {
    const u = (tableU[k] + tableU[k + 1]) / 2;
    tryTree(kit, ctx, F, doors, placed, u, rowV[r], (k + r) % 2 ? 'maple' : 'broadA', 5 + kit.rng() * 2, stats);
  }

  // benches on the inner edge of the ring path, facing the centre
  for (const [v, face] of [[iv0 + 0.55, 1], [iv1 - 0.55, -1]]) {
    for (const u of [iu0 + 2.0, iu1 - 2.0]) tryBench(kit, ctx, F, doors, placed, u, v, 0, face, stats);
  }
  placeLampsPerimeter(kit, ctx, F, doors, placed, iu0 + 0.5, iv0 + 0.5, iu1 - 0.5, iv1 - 0.5, 16, stats);

  // flower borders along the inner edge of the ring path
  const flower = (u, v) => {
    const kinds = ['flowerA', 'flowerB', 'flowerC'];
    tryFlower(kit, ctx, F, doors, placed, u + (kit.rng() - 0.5) * 0.3, v + (kit.rng() - 0.5) * 0.3, kinds[Math.floor(kit.rng() * 3)], stats);
  };
  for (let u = iu0 + 0.6; u <= iu1 - 0.6; u += 1.7) { flower(u, iv0 + 0.34); flower(u, iv1 - 0.34); }
  for (let v = iv0 + 1.6; v <= iv1 - 1.6; v += 1.7) { flower(iu0 + 0.34, v); flower(iu1 - 0.34, v); }
  connectorLamps(kit, ctx, F, doors, placed, con, stats);
  return true;
}

// ---------------- 3. old-town green ----------------
const CLOTH = ['#c8453a', '#2f6fb0', '#f2c14e', '#f4f4f0', '#4aa36b'];
function tryChess(kit, B, F, doors, placed, u, v, stats) {
  const bb = F.aabb(u - 0.95, u + 0.95, v - 0.95, v + 0.95);
  if (!canStand(kit, doors, placed, bb, 0.3, 0.9)) return false;
  const [x, z] = F.map(u, v);
  cyl(B, x, BASE, z, 0.12, 0.58, COL.dark);
  lbox(B, F, u, v, 0.70, 0.9, 0.07, 0.9, '#b9b3a6');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) lbox(B, F, u - 0.27 + i * 0.18, v - 0.27 + j * 0.18, 0.77, 0.18, 0.012, 0.18, '#4a3a2a');
  for (const [a, b] of [[0.78, 0], [-0.78, 0], [0, 0.78], [0, -0.78]]) { const [sx, sz] = F.map(u + a, v + b); cyl(B, sx, BASE, sz, 0.17, 0.33, '#8f897c'); }
  addSolid(kit, placed, bb, BASE, BASE + 0.63);
  stats.props++;
  return true;
}
function buildOldGreen(kit, ctx, B, F, block, doors, placed, stats) {
  const { L, S } = F, rw = 2.4, cu = L / 2, cv = S / 2, r = 5.5;
  const ring = [[0, L, 0, rw], [0, L, S - rw, S], [0, rw, rw, S - rw], [L - rw, L, rw, S - rw]];
  for (const [u0, u1, v0, v1] of ring) if (freeFrac(kit, F.aabb(u0, u1, v0, v1), 0.45, 3) < 0.8) return false;
  const con = buildConnector(kit, B, F, block, { u0: 0, u1: L, v0: 0, v1: S });
  for (const [u0, u1, v0, v1] of ring) lflat(B, F, u0, u1, v0, v1, BASE, COL.pave);
  // cross paths to a paved square round the old tree
  lflat(B, F, cu - r, cu + r, cv - r, cv + r, BASE, '#bfb29c');
  lflat(B, F, cu - 1.1, cu + 1.1, rw, cv - r, BASE, COL.pave); lflat(B, F, cu - 1.1, cu + 1.1, cv + r, S - rw, BASE, COL.pave);
  lflat(B, F, rw, cu - r, cv - 1.1, cv + 1.1, BASE, COL.pave); lflat(B, F, cu + r, L - rw, cv - 1.1, cv + 1.1, BASE, COL.pave);
  const seat = F.aabb(cu - 1.7, cu + 1.7, cv - 1.7, cv + 1.7), [tx, tz] = F.map(cu, cv);
  if (canStand(kit, doors, placed, seat, 0.4, 1.6)) {
    ctx.assets.add('broadA', tx, BASE + 0.3, tz, { ry: kit.rng() * 6, h: 9.5, tint: 0x5c8f3e, solid: false });
    B.add(CYL, tx, BASE + 0.2, tz, '#a39c8e', 0, 0, 0, 1.7, 0.4, 1.7); B.add(CYL, tx, BASE + 0.42, tz, COL.wood, 0, 0, 0, 1.75, 0.06, 1.75); B.add(CYL, tx, BASE + 0.45, tz, COL.soil, 0, 0, 0, 1.1, 0.06, 1.1);
    addSolid(kit, placed, seat, BASE, BASE + 0.48); kit.collider({ minX: tx - 0.4, maxX: tx + 0.4, minZ: tz - 0.4, maxZ: tz + 0.4, y0: BASE, y1: BASE + 3 }); stats.props++;
  }
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tryChess(kit, B, F, doors, placed, cu + a * 3.9, cv + b * 3.9, stats);
  // one quarter each: pergola, drying racks, tree groups
  const q = [(cu - r + rw) / 2, (cu + r + L - rw) / 2], w = [(rw + cv - 1.1) / 2, (cv + 1.1 + S - rw) / 2];
  tryPergola(kit, ctx, B, F, doors, placed, q[0] - 3, w[0] - 1.5, stats);
  for (const dv of [-1.6, 1.6]) {
    const u0 = q[1] - 3, u1 = q[1] + 3, v = w[1] + dv, bb = F.aabb(u0 - 0.1, u1 + 0.1, v - 0.35, v + 0.35);
    if (!canStand(kit, doors, placed, bb, 0.3, 1.5)) continue;
    for (const u of [u0, u1]) { lbox(B, F, u, v, BASE, 0.07, 1.8, 0.07, COL.steel); lbox(B, F, u, v, BASE + 1.72, 0.06, 0.06, 0.7, COL.steel); }
    lbox(B, F, q[1], v, BASE + 1.74, 6, 0.03, 0.03, COL.steel);
    for (let k = 0; k < 5; k++) { const h = 0.7 + kit.rng() * 0.5; lbox(B, F, u0 + 0.7 + k * 1.15, v, BASE + 1.74 - h, 0.85, h, 0.03, CLOTH[Math.floor(kit.rng() * CLOTH.length)]); }
    addSolid(kit, placed, bb, BASE, BASE + 1.85); stats.props++;
  }
  for (const [u, v] of [[q[1], w[0]], [q[0], w[1]]]) for (const [a, b] of [[-3.5, 0], [3, 1.5], [0.5, -2.5]]) tryTree(kit, ctx, F, doors, placed, u + a, v + b, kit.rng() < 0.6 ? 'broadA' : 'birch', 5 + kit.rng() * 2, stats);
  for (const [v, face] of [[rw + 0.55, 1], [S - rw - 0.55, -1]]) for (const u of [L * 0.2, L * 0.8]) tryBench(kit, ctx, F, doors, placed, u, v, 0, face, stats);
  placeLampsPerimeter(kit, ctx, F, doors, placed, rw + 0.5, rw + 0.5, L - rw - 0.5, S - rw - 0.5, 18, stats);
  connectorLamps(kit, ctx, F, doors, placed, con, stats);
  return true;
}

// ---------------- 4. orchard ----------------
function buildOrchard(kit, ctx, B, F, block, doors, placed, stats) {
  const { L, S } = F, con = buildConnector(kit, B, F, block, { u0: 0, u1: L, v0: 0, v1: S }), P = 5.5, blossom = (block.i + block.j) % 2 === 0;
  const nu = Math.floor((L - 3) / P), nv = Math.floor((S - 3) / P), u0 = (L - (nu - 1) * P) / 2, v0 = (S - (nv - 1) * P) / 2, mid = Math.floor(nv / 2);
  // mown paths between every second pair of rows, bare soil strips under the trees
  for (let j = 0; j < nv; j++) if (j !== mid) lflat(B, F, 1, L - 1, v0 + j * P - 0.7, v0 + j * P + 0.7, BASE, '#8a7350');
  lflat(B, F, 0, L, v0 + mid * P - 1.2, v0 + mid * P + 1.2, BASE, COL.gravel);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (j !== mid)
    tryTree(kit, ctx, F, doors, placed, u0 + i * P, v0 + j * P, 'broadB', 3.8 + kit.rng() * 0.6, stats, blossom ? 0xf2b3c6 : 0x86a648);
  // fruit stand at one end of the path: posts, striped awning, crates
  const su = 3.5, sv = v0 + mid * P - 2.6, bb = F.aabb(su - 1.6, su + 1.6, sv - 0.9, sv + 0.9);
  if (canStand(kit, doors, placed, bb, 0.3, 1.2)) {
    for (const a of [-1.5, 1.5]) for (const b of [-0.8, 0.8]) lbox(B, F, su + a, sv + b, BASE, 0.08, 2.1, 0.08, COL.woodD);
    for (let k = 0; k < 6; k++) lbox(B, F, su - 1.5 + k * 0.6, sv, BASE + 2.1, 0.6, 0.07, 2.2, k % 2 ? '#f4f4f0' : '#c8453a');
    lbox(B, F, su, sv, BASE, 2.8, 0.75, 0.9, COL.wood);
    ['#f08a24', '#d8402f', '#78b43a', '#f2c14e'].forEach((c, k) => { lbox(B, F, su - 1.05 + k * 0.7, sv, BASE + 0.75, 0.6, 0.14, 0.7, COL.woodL); lbox(B, F, su - 1.05 + k * 0.7, sv, BASE + 0.85, 0.5, 0.1, 0.6, c); });
    addSolid(kit, placed, bb, BASE, BASE + 2.2); stats.props++;
  }
  for (const u of [L * 0.35, L * 0.7]) tryBench(kit, ctx, F, doors, placed, u, v0 + mid * P + 1.7, 0, -1, stats);
  for (const u of [L * 0.2, L * 0.52, L * 0.88]) tryLamp(kit, ctx, F, doors, placed, u, v0 + mid * P + 1.6, stats);
  connectorLamps(kit, ctx, F, doors, placed, con, stats);
  return true;
}

// ---------------- entry point ----------------
const BUILD = { sports: buildSports, allotment: buildAllotment, picnic: buildPicnic, oldGreen: buildOldGreen, orchard: buildOrchard };
/** types: the district's list of places, e.g. ['sports', 'allotment', 'picnic'] */
export function buildBlocks(kit, types) {
  const { plan, d } = kit, ctx = kit.ctx, B = new Builder();
  const t0 = performance.now(), stats = { places: 0, props: 0, tris: 0, byType: {}, at: [] };
  const blocks = plan.blocks.filter(b => b.districtId === d.id && b.zone === 'resLow');
  for (const block of blocks) {
    const G = siteGrid(kit, block);
    if (!G || G.frac < 0.5) continue;
    const doors = (plan.doors || []).filter(o => o.x > block.minX - 4 && o.x < block.maxX + 4 && o.z > block.minZ - 4 && o.z < block.maxZ + 4);
    const placed = [], first = (block.i + 2 * block.j) % types.length;
    for (let n = 0, built = 0; n < types.length && built < 2; n++) {       // up to two different places per block
      const type = types[(first + n) % types.length], R = largestRect(G, type === 'sports' ? 1 : 0.88);   // a court needs clear ground; gardens leave out single beds
      if (!R) continue;
      const F = makeFrame(R);
      const ok = BUILD[type](kit, ctx, B, F, block, doors, placed, stats);
      if (!ok) continue;
      built++; stats.places++; stats.byType[type] = (stats.byType[type] || 0) + 1; stats.at.push([type, Math.round((R.minX + R.maxX) / 2), Math.round((R.minZ + R.maxZ) / 2)]);
      const c = R.cells;                                         // keep one cell between two places
      for (let j = Math.max(0, c.j - 1); j < Math.min(G.nz, c.j + c.h + 1); j++) for (let i = Math.max(0, c.i - 1); i < Math.min(G.nx, c.i + c.w + 1); i++) G.free[j * G.nx + i] = 2;
    }
  }
  const g = B.build();
  if (g) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
    const m = new THREE.Mesh(g, mat);
    m.name = 'places:' + d.key; m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true;
    kit.group.add(m);
  }
  stats.tris = Math.round(B.tris); stats.ms = Math.round(performance.now() - t0);
  kit.group.userData.blocks = stats;
}
