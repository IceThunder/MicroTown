// District SW 西林区 (southWest): quiet suburbia — front-garden hedges with gates, paths, flower beds and mailboxes on the detached houses,
// low hedges in front of the low-rise apartment blocks, community fitness corners + mini football pitches, and a golden ginkgo avenue
// (lanterns, fallen-leaf carpets, stele) in front of the Buddhist temple 西林寺.
// Everything is merged into ONE vertex-coloured mesh (+ sign atlas) and ONE instanced glow mesh => 2 draw calls.
// Placement always goes through kit.placeable + door lanes + own overlap grid; solid things register colliders.
import * as THREE from 'three';
import { Acc, makeSignAtlas, SIGN_UV } from './sw/geo.js';
import { hash2 } from '../core/rng.js';

const TRI_BUDGET = 120000;
const C = {
  hedgeA: 0x3b7a37, hedgeB: 0x4e9244, stone: 0xd8d2c4, path: 0xc9c0ac, brick: 0xb98467, soil: 0x6b4a32, rubber: 0x4a8f66, rubberB: 0xc9654a,
  blue: 0x2f6fb0, yellow: 0xe8b830, red: 0xd2453b, white: 0xf4f4ee, trunk: 0x6f5a40, dark: 0x3a3f44, pitch: 0x3f9a5a, post: 0x4a5258, wood: 0x9b7a52,
  ginkgo: [0xf2b705, 0xe8a000, 0xf7c820, 0xdf9a0a], leaf: 0xe8c040, garden: [0xd9648a, 0xf0c640, 0xf4f4ee, 0xb95fb5], tree: [0x5aa845, 0x3f8a3c, 0xf1a9c0, 0x7ccb52],
};
const PAD_TOP = 0.30, SIDEWALK_LEAF = 0.215;

export async function refine(kit) {
  const { ctx, plan, d, rng } = kit, R = plan.ROAD_TYPES, CELL = plan.CELL, HALF = plan.HALF, rect = d.rect;
  const T0 = performance.now(), ph = {}, lap = (n) => { ph[n] = +(performance.now() - T0).toFixed(1); };
  const typeFor = (i) => (i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street');
  const A = new Acc(THREE), glow = [];
  const ico = new THREE.IcosahedronGeometry(1, 1), disc = new THREE.CylinderGeometry(1, 1, 0.01, 9, 1);

  // ---- door lanes ----
  const DG = 8, doors = new Map();
  for (const o of plan.doors || []) {
    if (o.x < rect.minX - 8 || o.x > rect.maxX + 8 || o.z < rect.minZ - 8 || o.z > rect.maxZ + 8) continue;
    const k = Math.floor(o.x / DG) + ',' + Math.floor(o.z / DG); (doors.get(k) || doors.set(k, []).get(k)).push(o);
  }
  const nearDoor = (x, z, r, skipLot = -1) => {
    for (let i = Math.floor((x - r) / DG); i <= Math.floor((x + r) / DG); i++) for (let j = Math.floor((z - r) / DG); j <= Math.floor((z + r) / DG); j++)
      for (const o of doors.get(i + ',' + j) || []) if (o.lotId !== skipLot && (o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return true;
    return false;
  };
  const houseDoor = new Map(); for (const o of plan.doors || []) if (o.type === "house" && o.x > rect.minX && o.x < rect.maxX && o.z > rect.minZ && o.z < rect.maxZ) houseDoor.set(o.lotId, o);
  // ---- own overlap grid ----
  const mine = new Map(), OG = 8;
  const mineHit = (b, m = 0.2) => {
    for (let i = Math.floor((b.minX - m) / OG); i <= Math.floor((b.maxX + m) / OG); i++) for (let j = Math.floor((b.minZ - m) / OG); j <= Math.floor((b.maxZ + m) / OG); j++)
      for (const q of mine.get(i + ',' + j) || []) if (b.maxX + m > q.minX && b.minX - m < q.maxX && b.maxZ + m > q.minZ && b.minZ - m < q.maxZ) return true;
    return false;
  };
  const mineAdd = (b) => { for (let i = Math.floor(b.minX / OG); i <= Math.floor(b.maxX / OG); i++) for (let j = Math.floor(b.minZ / OG); j <= Math.floor(b.maxZ / OG); j++) (mine.get(i + ',' + j) || mine.set(i + ',' + j, []).get(i + ',' + j)).push(b); };
  const solid = (b, h) => { mineAdd(b); kit.collider({ ...b, y0: 0, y1: h }); };
  const bb = (x, z, r) => ({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });

  // ---- trees (ornamental garden trees and ginkgos) ----
  // shared CC0 models (ctx.assets): ginkgo -> birch, pink garden trees -> broadB (sakura), other garden trees -> broadA
  function tree(x, z, y, kind, s = 1, col) {
    const ry = hash2(Math.round(x), Math.round(z), 88) * Math.PI * 2;
    if (kind === 'ginkgo') {
      const c = col ?? C.ginkgo[Math.floor(rng() * 4)];
      ctx.assets.add('birch', x, y, z, { h: 6.5 * s, tint: c, ry, solid: false });
    } else {
      const c = col ?? C.tree[Math.floor(rng() * 4)];
      if (c === C.tree[2]) ctx.assets.add('broadB', x, y, z, { h: 4.5 * s, tint: 0xf3b3c8, ry, solid: false });
      else ctx.assets.add('broadA', x, y, z, { h: 4.5 * s, tint: c, ry, solid: false });
    }
  }
  const parkLamp = (x, z, y, h) => ctx.assets.add('lampPark', x, y, z, { h, solid: false });   // 3.5-4.2 m garden lamps (emissive head dropped)
  const lampPost = (x, z, y, h = 3.4) => { A.box(x - 0.05, x + 0.05, y, y + h, z - 0.05, z + 0.05, C.post); A.box(x - 0.16, x + 0.16, y + h, y + h + 0.1, z - 0.16, z + 0.16, C.post); glow.push({ x, y: y + h - 0.05, z, s: 1.5 }); };

  // ================= 1. ginkgo avenue in front of 西林寺 =================
  const temple = plan.landmarks.find(l => l.type === 'temple' && l.districtId === d.id);
  let avenue = 0, sampleTree = null;
  if (temple) {
    const face = temple.faces || 'east', ew = face === 'east' || face === 'west', sgn = face === 'east' || face === 'south' ? 1 : -1;
    const edge = ew ? (sgn > 0 ? temple.maxX : temple.minX) : (sgn > 0 ? temple.maxZ : temple.minZ);
    const centre = ew ? temple.z : temple.x;
    let L = null, hw = 6, sw = 2.5;
    for (let i = 0; i <= Math.round(2 * HALF / CELL); i++) {
      const l = -HALF + i * CELL;
      if ((l - edge) * sgn > 0 && Math.abs(l - edge) < 40) { L = l; hw = R[typeFor(i)].width / 2; sw = R[typeFor(i)].sidewalk; break; }
    }
    if (L !== null) {
      const crossings = []; for (let k = 0; k <= Math.round(2 * HALF / CELL); k++) { const l = -HALF + k * CELL; if (Math.abs(l - centre) < 260) crossings.push([l, R[typeFor(k)].width / 2]); }
      const inCross = (t) => crossings.some(([l, h]) => Math.abs(t - l) < h + 3.5);
      const W = (road, t) => (ew ? [road, t] : [t, road]);                      // road-offset, along-road -> world
      const rows = [[-(hw - sw / 2), true], [hw - sw / 2, true], [-(hw + 2.2), false], [hw + 2.2, false]];
      let n = 0;
      for (let t = centre - 112; t <= centre + 112; t += 6.5) {
        if (inCross(t)) continue;
        for (const [off, side] of rows) {
          const [x, z] = W(L + off, t);
          if (nearDoor(x, z, 2.6) || mineHit(bb(x, z, 0.5), 0.6) || !kit.placeable(x, z, 0.55)) continue;
          const y = side ? 0.18 : 0.1;
          tree(x, z, y, 'ginkgo', 0.95 + rng() * 0.2);
          if (side) A.mesh(disc, x, SIDEWALK_LEAF, z, 2.1, 1, 2.1, C.leaf);
          solid(bb(x, z, 0.3), 3); n++; if (n === 8) sampleTree = [x, z];
        }
        if (Math.round((t - centre) / 6.5) % 2 === 0) {                           // warm lantern posts on the temple side
          const [x, z] = W(L + (sgn > 0 ? -1 : 1) * (hw - 0.5), t + 3.25);
          if (!inCross(t + 3.25) && !mineHit(bb(x, z, 0.3), 0.3) && kit.placeable(x, z, 0.3)) { parkLamp(x, z, 0.18, 3.5); solid(bb(x, z, 0.12), 3.5); }
        }
      }
      avenue = n;
      // steles at both ends of the avenue
      for (const [t, f] of [[centre - 100, ew ? 's' : 'e'], [centre + 100, ew ? 'n' : 'w']]) {
        for (let dt = 0; dt < 30; dt += 2) {
          const [x, z] = W(L + (hw - 0.6), t + (f === 's' || f === 'e' ? 1 : -1) * dt); if (inCross(t + (f === 's' || f === 'e' ? 1 : -1) * dt)) continue;
          if (mineHit(bb(x, z, 0.9), 0.3) || !kit.placeable(x, z, 0.9) || nearDoor(x, z, 2.6)) continue;
          const [u0, v0, u1, v1] = SIGN_UV.ginkgo;
          A.box(x - (ew ? 0.15 : 0.8), x + (ew ? 0.15 : 0.8), 0.18, 0.6, z - (ew ? 0.8 : 0.15), z + (ew ? 0.8 : 0.15), C.stone);
          // slab with the sign on both long faces
          const ex = ew ? 0.16 : 0, ez = ew ? 0 : 0.16;
          A.box(x - (ew ? 0.1 : 0.7), x + (ew ? 0.1 : 0.7), 0.6, 1.6, z - (ew ? 0.7 : 0.1), z + (ew ? 0.7 : 0.1), C.dark);
          if (ew) { A.quad(x + 0.11, 1.1, z, 1.4, 0.95, 'e', u0, v0, u1, v1); A.quad(x - 0.11, 1.1, z, 1.4, 0.95, 'w', u0, v0, u1, v1); }
          else { A.quad(x, 1.1, z + 0.11, 1.4, 0.95, 's', u0, v0, u1, v1); A.quad(x, 1.1, z - 0.11, 1.4, 0.95, 'n', u0, v0, u1, v1); }
          void ex; void ez;
          solid({ minX: x - (ew ? 0.2 : 0.85), maxX: x + (ew ? 0.2 : 0.85), minZ: z - (ew ? 0.85 : 0.2), maxZ: z + (ew ? 0.85 : 0.2) }, 1.6);
          break;
        }
      }
    }
  }
  lap('ginkgo');

  // ================= 2. community sports corners =================
  const rot = (cx, cz, q, lx, lz) => (q ? [cx + lz, cz - lx] : [cx + lx, cz + lz]);        // local -> world (q = 90 deg turn)
  const lb = (cx, cz, q, x0, x1, y0, y1, z0, z1, col) => {
    const p = rot(cx, cz, q, x0, z0), r = rot(cx, cz, q, x1, z1);
    A.box(Math.min(p[0], r[0]), Math.max(p[0], r[0]), y0, y1, Math.min(p[1], r[1]), Math.max(p[1], r[1]), col);
  };
  const lbox = (cx, cz, q, x0, x1, z0, z1) => { const p = rot(cx, cz, q, x0, z0), r = rot(cx, cz, q, x1, z1); return { minX: Math.min(p[0], r[0]), maxX: Math.max(p[0], r[0]), minZ: Math.min(p[1], r[1]), maxZ: Math.max(p[1], r[1]) }; };
  const footOk = (cx, cz, q, hl, hw) => {                                                    // one conservative square test (r = half diagonal-ish)
    const r = Math.max(hl, hw) + 0.5, b = lbox(cx, cz, q, -hl, hl, -hw, hw);
    return !mineHit(b, 1) && !nearDoor(cx, cz, r + 3) && kit.placeable(cx, cz, r);
  };
  const sign = (cx, cz, q, lx, lz, which, face) => {                                         // board on two posts, facing local +z (or -z)
    const [u0, v0, u1, v1] = SIGN_UV[which], [wx, wz] = rot(cx, cz, q, lx, lz);
    const f = q ? (face > 0 ? 'w' : 'e') : (face > 0 ? 's' : 'n');
    lb(cx, cz, q, lx - 0.9, lx - 0.8, PAD_TOP, PAD_TOP + 1.7, lz - 0.05, lz + 0.05, C.post); lb(cx, cz, q, lx + 0.8, lx + 0.9, PAD_TOP, PAD_TOP + 1.7, lz - 0.05, lz + 0.05, C.post);
    const sx = q ? wx + face * -0.07 : wx, sz = q ? wz : wz + face * 0.07;
    A.quad(sx, PAD_TOP + 1.3, sz, 1.6, 0.8, f, u0, v0, u1, v1);
    A.quad(q ? wx + face * 0.07 : wx, PAD_TOP + 1.3, q ? wz : wz - face * 0.07, 1.6, 0.8, q ? (face > 0 ? 'e' : 'w') : (face > 0 ? 'n' : 's'), 0.7, 0.2, 0.8, 0.3);
  };
  function fitness(cx, cz, q) {
    const HL = 6, HW = 3.5;
    lb(cx, cz, q, -HL, HL, 0, PAD_TOP, -HW, HW, C.rubber); lb(cx, cz, q, -HL, HL, PAD_TOP, PAD_TOP + 0.03, -HW, -HW + 0.35, C.rubberB); lb(cx, cz, q, -HL, HL, PAD_TOP, PAD_TOP + 0.03, HW - 0.35, HW, C.rubberB);
    const Y = PAD_TOP;
    // pull-up bars
    for (const x of [-4.9, -3.5]) lb(cx, cz, q, x - 0.05, x + 0.05, Y, Y + 2.3, -1.4, -1.3, C.blue);
    lb(cx, cz, q, -4.95, -3.45, Y + 2.2, Y + 2.3, -1.4, -1.3, C.blue); lb(cx, cz, q, -4.9, -3.5, Y + 1.7, Y + 1.78, -1.4, -1.3, C.blue);
    // chest press + leg press
    lb(cx, cz, q, -2.4, -1.4, Y, Y + 0.18, -1.6, -0.8, C.yellow); lb(cx, cz, q, -2.1, -1.7, Y + 0.18, Y + 0.95, -1.3, -1.2, C.blue); lb(cx, cz, q, -2.2, -1.6, Y + 0.18, Y + 0.5, -1.0, -0.9, C.blue);
    // waist twister
    lb(cx, cz, q, 0.0, 0.2, Y, Y + 1.1, -1.35, -1.15, C.yellow); lb(cx, cz, q, -0.4, 0.6, Y + 1.1, Y + 1.15, -1.5, -1.0, C.blue);
    // ping-pong table
    lb(cx, cz, q, 2.4, 5.0, Y + 0.72, Y + 0.78, 0.4, 1.9, 0x2a6a9a); lb(cx, cz, q, 3.68, 3.72, Y + 0.78, Y + 0.79, 0.4, 1.9, C.white);
    lb(cx, cz, q, 3.68, 3.72, Y + 0.78, Y + 0.95, 0.35, 1.95, C.dark);
    for (const x of [2.6, 4.8]) for (const z of [0.5, 1.8]) lb(cx, cz, q, x - 0.04, x + 0.04, Y, Y + 0.72, z - 0.04, z + 0.04, C.post);
    // benches + sign + lamp
    for (const x of [-3.2, 0.4]) { const [bx, bz] = rot(cx, cz, q, x, 2.8); ctx.assets.add('bench', bx, Y, bz, { ry: q ? -Math.PI / 2 : Math.PI, s: 1.2, solid: false }); }   // faces the court
    sign(cx, cz, q, -0.8, 3.1, 'fitness', 1);
    const [lx, lz] = rot(cx, cz, q, 5.5, -3.0); parkLamp(lx, lz, Y, 4.2);
    for (const [x0, x1, z0, z1, h] of [[-5.0, -3.4, -1.5, -1.2, 2.3], [-2.4, -1.4, -1.6, -0.8, 1.0], [-0.4, 0.6, -1.5, -1.0, 1.2], [2.4, 5.0, 0.4, 1.9, 0.95], [-4.1, 1.1, 2.55, 3.05, 0.5]]) solid(lbox(cx, cz, q, x0, x1, z0, z1), Y + h);
    solid(bb(lx, lz, 0.15), Y + 4.2);
    solid(lbox(cx, cz, q, -0.9, 0.9, 3.0, 3.2), Y + 1.7);   // sign posts footprint
  }
  function pitch(cx, cz, q) {
    const HL = 12, HW = 7, Y = PAD_TOP;
    lb(cx, cz, q, -HL, HL, 0, Y, -HW, HW, C.pitch);
    const ln = (x0, x1, z0, z1) => lb(cx, cz, q, x0, x1, Y, Y + 0.04, z0, z1, C.white);
    ln(-HL + 0.5, HL - 0.5, -HW + 0.5, -HW + 0.62); ln(-HL + 0.5, HL - 0.5, HW - 0.62, HW - 0.5); ln(-HL + 0.5, -HL + 0.62, -HW + 0.5, HW - 0.5); ln(HL - 0.62, HL - 0.5, -HW + 0.5, HW - 0.5); ln(-0.06, 0.06, -HW + 0.5, HW - 0.5);
    for (const s of [-1, 1]) {                                                          // goals + penalty boxes
      const gx = s * (HL - 0.5);
      ln(s > 0 ? HL - 4 : -HL + 3.9, s > 0 ? HL - 3.9 : -HL + 4, -3, 3); ln(Math.min(gx, s * (HL - 4)), Math.max(gx, s * (HL - 4)), -3.06, -2.94); ln(Math.min(gx, s * (HL - 4)), Math.max(gx, s * (HL - 4)), 2.94, 3.06);
      const x0 = s > 0 ? HL - 0.45 : -HL - 0.35, x1 = x0 + 0.8;
      for (const z of [-1.5, 1.5]) lb(cx, cz, q, x0, x0 + 0.08, Y, Y + 2.0, z - 0.05, z + 0.05, C.white);
      lb(cx, cz, q, x0, x0 + 0.08, Y + 1.95, Y + 2.05, -1.55, 1.55, C.white); lb(cx, cz, q, x1 - 0.04, x1, Y + 0.0, Y + 2.0, -1.5, 1.5, 0xdadfe2);
      solid(lbox(cx, cz, q, x0, x1, -1.6, 1.6), Y + 2.0);
    }
    for (const s of [-1, 1]) { const [lx, lz] = rot(cx, cz, q, s * (HL - 1.0), HW + 0.6); lampPost(lx, lz, Y - 0.1, 6.5); glow[glow.length - 1].s = 2.4; solid(bb(lx, lz, 0.15), 6.5); }
    for (const x of [-6, 6]) { const [bx, bz] = rot(cx, cz, q, x, HW + 0.3); ctx.assets.add('bench', bx, Y, bz, { ry: q ? -Math.PI / 2 : Math.PI, s: 1.2, solid: false }); solid(lbox(cx, cz, q, x - 0.75, x + 0.75, HW + 0.1, HW + 0.5), Y + 0.6); }
    sign(cx, cz, q, 0, -HW - 0.4, 'pitch', -1); solid(lbox(cx, cz, q, -0.9, 0.9, -HW - 0.5, -HW - 0.3), Y + 1.7);
  }
  const swBlocks = plan.blocks.filter(b => b.districtId === d.id && (b.zone === 'resLow' || b.zone === 'resHigh' || b.zone === 'civic') && !b.landmark);
  const fitSpots = [], pitchSpots = [];
  const far = (arr, x, z, m) => arr.every(p => (p[0] - x) ** 2 + (p[1] - z) ** 2 > m * m);
  for (const b of swBlocks) {
    if (b.zone === 'civic') continue;
    // pitch first (rarer, larger), then a fitness corner
    if (rng() < 0.45) for (let t = 0; t < 4; t++) {
      const q = rng() < 0.5 ? 0 : 1, cx = b.minX + 16 + rng() * Math.max(1, b.w - 32), cz = b.minZ + 16 + rng() * Math.max(1, b.d - 32);
      if (!far(pitchSpots, cx, cz, 180) || !footOk(cx, cz, q, 12.5, 7.5)) continue;
      pitch(cx, cz, q); pitchSpots.push([cx, cz]); break;
    }
    if (rng() < 0.7) for (let t = 0; t < 6; t++) {
      const q = rng() < 0.5 ? 0 : 1, cx = b.minX + 10 + rng() * Math.max(1, b.w - 20), cz = b.minZ + 10 + rng() * Math.max(1, b.d - 20);
      if (!far(fitSpots, cx, cz, 100) || !footOk(cx, cz, q, 6.5, 4)) continue;
      fitness(cx, cz, q); fitSpots.push([cx, cz]); break;
    }
  }
  lap('sports');

  // ================= 3. front gardens and hedges =================
  const regs = new Map();
  for (const r of (ctx.buildingRegistry instanceof Map ? [...ctx.buildingRegistry.values()] : ctx.buildingRegistry || [])) regs.set(r.lotId, r);
  const frame = (lot) => {
    const f = lot.frontage;
    if (f === 'north') return { len: lot.w, w: (u, v) => [lot.minX + u, lot.minZ + v], ax: 'x' };
    if (f === 'south') return { len: lot.w, w: (u, v) => [lot.minX + u, lot.maxZ - v], ax: 'x' };
    if (f === 'west') return { len: lot.d, w: (u, v) => [lot.minX + v, lot.minZ + u], ax: 'z' };
    return { len: lot.d, w: (u, v) => [lot.maxX - v, lot.minZ + u], ax: 'z' };
  };
  const fbox = (F, u0, u1, v0, v1, y0, y1, col) => {
    const p = F.w(u0, v0), r = F.w(u1, v1);
    A.box(Math.min(p[0], r[0]), Math.max(p[0], r[0]), y0, y1, Math.min(p[1], r[1]), Math.max(p[1], r[1]), col);
  };
  const fb = (F, u0, u1, v0, v1) => { const p = F.w(u0, v0), r = F.w(u1, v1); return { minX: Math.min(p[0], r[0]), maxX: Math.max(p[0], r[0]), minZ: Math.min(p[1], r[1]), maxZ: Math.max(p[1], r[1]) }; };
  const hedgeRun = (F, u0, u1) => {
    if (u1 - u0 < 0.6) return;
    fbox(F, u0, u1, 1.0, 1.66, 0.1, 1.25, C.hedgeA); fbox(F, u0 + 0.05, u1 - 0.05, 1.06, 1.6, 1.25, 1.5, C.hedgeB);
    const b = fb(F, u0, u1, 1.0, 1.66); mineAdd(b); kit.collider({ ...b, y0: 0, y1: 1.5 });
  };
  const lotsIn = plan.lots.filter(l => l.districtId === d.id && l.frontage && (l.use === 'house' || ((l.use === 'apartment' || l.use === 'apartmentLow') && plan.blocks[l.blockId].zone === 'resLow')));
  let houses = 0, hedgeRuns = 0;
  for (const lot of lotsIn) {
    if (A.tris > TRI_BUDGET) break;
    const F = frame(lot), house = lot.use === 'house';
    const door = houseDoor.get(lot.id);
    const gateU = house && door ? (F.ax === 'x' ? door.x - lot.minX : door.z - lot.minZ) : F.len / 2;
    const gap = house ? 3.4 : 4.2;
    // hedge cells along the front
    let run = null;
    for (let u = 0.6; u < F.len - 0.6; u += 2.4) {
      const m = u + 1.2, [x, z] = F.w(m, 1.33);
      const inGap = Math.abs(m - gateU) < gap / 2 + 1.2 || Math.abs(m - F.len / 2) < (house ? 0 : 3.2);
      const ok = !inGap && m < F.len - 0.6 && kit.placeable(x, z, 0.5) && (house || !nearDoor(x, z, 2.2)) && !mineHit(bb(x, z, 0.3), 0.1);
      if (ok) { if (!run) run = [u, u + 2.4]; else run[1] = u + 2.4; } else if (run) { hedgeRun(F, run[0], run[1]); hedgeRuns++; run = null; }
    }
    if (run) { hedgeRun(F, run[0], Math.min(run[1], F.len - 0.6)); hedgeRuns++; }
    if (!house) {                                              // gate pots for apartments
      for (const s of [-1, 1]) { const [x, z] = F.w(F.len / 2 + s * 3.0, 1.5); if (kit.placeable(x, z, 0.5) && !mineHit(bb(x, z, 0.4)) && !nearDoor(x, z, 2.2)) { A.box(x - 0.3, x + 0.3, 0.1, 0.6, z - 0.3, z + 0.3, C.brick); A.mesh(ico, x, 0.95, z, 0.45, 0.45, 0.45, C.hedgeB); solid(bb(x, z, 0.32), 1.0); } }
      continue;
    }
    houses++;
    // gate posts + mailbox
    for (const s of [-1, 1]) {
      const [x, z] = F.w(gateU + s * (gap / 2 + 0.15), 1.33);
      A.box(x - 0.14, x + 0.14, 0.1, 1.35, z - 0.14, z + 0.14, C.stone); A.box(x - 0.18, x + 0.18, 1.35, 1.42, z - 0.18, z + 0.18, C.dark);
      mineAdd(bb(x, z, 0.16)); kit.collider({ ...bb(x, z, 0.16), y0: 0, y1: 1.4 });
      if (s > 0) { A.box(x - 0.14, x + 0.14, 0.95, 1.2, z - 0.1, z + 0.1, C.red); }
      else glow.push({ x, y: 1.5, z, s: 0.8 });
    }
    // path + beds + garden tree, depth from the registry mass
    const reg = regs.get(lot.id), main = reg?.boxes?.find(b => b.role === 'main') || reg?.boxes?.[0];
    let depth = 5;
    if (main) depth = lot.frontage === 'north' ? main.minZ - lot.minZ : lot.frontage === 'south' ? lot.maxZ - main.maxZ : lot.frontage === 'west' ? main.minX - lot.minX : lot.maxX - main.maxX;
    if (depth > 2) fbox(F, gateU - 0.7, gateU + 0.7, 0.8, Math.max(1, depth - 0.1), 0.19, 0.225, C.path);
    if (depth > 3.8) for (const s of [-1, 1]) {
      const u0 = gateU + s * 1.3, u1 = gateU + s * 3.2, v1 = Math.min(3.2, depth - 1), b = fb(F, Math.min(u0, u1), Math.max(u0, u1), 2.0, v1);
      if (Math.min(u0, u1) < 1 || Math.max(u0, u1) > F.len - 1) continue;
      const [cx, cz] = F.w((u0 + u1) / 2, (2.0 + v1) / 2);
      if (!kit.placeable(cx, cz, 0.6) || mineHit(b, 0.1)) continue;
      fbox(F, Math.min(u0, u1), Math.max(u0, u1), 2.0, v1, 0.1, 0.4, C.brick);
      for (let k = 0; k < 4; k++) { const uu = Math.min(u0, u1) + 0.35 + k * 0.4, [fx, fz] = F.w(uu, (2.0 + v1) / 2); ctx.assets.add(['flowerA', 'flowerB', 'flowerC'][(k + houses) % 3], fx, 0.4, fz, { h: 0.45, solid: false }); }
      mineAdd(b); kit.collider({ ...b, y0: 0, y1: 0.45 });
    }
    if (depth > 4 && rng() < 0.75) {
      const s = rng() < 0.5 ? -1 : 1, [x, z] = F.w(F.len / 2 + s * (F.len / 2 - 2.6), Math.min(depth - 1.6, 3.2));
      if (!mineHit(bb(x, z, 0.8), 0.3) && kit.placeable(x, z, 0.9)) { tree(x, z, 0.19, 'garden', 0.95 + rng() * 0.3); solid(bb(x, z, 0.2), 3.5); }
    }
  }
  lap('gardens');

  // ---- meshes ----
  const atlas = makeSignAtlas(THREE);
  const mat = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
  const geo = A.geometry(), mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true; mesh.name = 'swDetail';
  kit.group.add(mesh);
  const gmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.76, 0.42), fog: false });
  const gm = glow.length ? kit.instanced(new THREE.IcosahedronGeometry(0.14, 1), gmat, glow, { cast: false }) : null;
  ctx.onTimeChange?.((c) => { const nf = c.nightFactor ?? 0; gmat.color.setRGB(1, 0.76, 0.42).multiplyScalar(nf * 1.7); if (gm) gm.visible = nf > 0.03; });
  lap('end');
  ctx.swStats = { sampleTree, fit: fitSpots.slice(0, 4), pit: pitchSpots.slice(0, 2), ph, tris: A.tris + glow.length * 80, ginkgo: avenue, houses, hedgeRuns, fitness: fitSpots.length, pitches: pitchSpots.length, glow: glow.length, apartments: lotsIn.length - houses };
}
