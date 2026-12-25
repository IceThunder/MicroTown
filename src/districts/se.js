// District SE 港东区 (industrial) — industrial / logistics street character (mural fences, pipe racks, container yards, truck waiting
// areas with bays), estuary-park edge props (boardwalks, reeds, bird hides, lamps, signs) and the Ziyun Taoist Temple incense street
// (牌坊, incense burner, taiji paving, incense stalls, red lantern strings, cypress and bamboo; Chinese only, no Japanese elements).
// Merged into 3 meshes (solid, emissive, sign/mural atlas) => 3 draw calls. Placement always goes through kit.placeable + door lanes +
// an own overlap grid; solids register colliders. Nothing depends on where river-adjacent roads run: only blocks and free ground.
import { parkedVehicles } from '../traffic/parkedVehicles.js';
import * as THREE from 'three';
import { Builder, Local, C, SIGN, fence, pipeRack, RACK_SPAN, yard, floodMast, gatehouse, barrier, bayLines, boardwalk, reeds, birdHide, estuarySign, lampPost, benchP, setAssets, paifang, lions, incenseBurner, incenseStall, lanternString, bagua, cypress, bambooClump, makeAtlas, signGeometry } from './se/parts.js';

const PAD_Y = 0.1;

export async function refine(kit) {
  const t0 = performance.now(), { ctx, plan, d, rng, group } = kit, rect = d.rect, river = plan.river;
  setAssets(ctx.assets);
  const B = new Builder(), E = new Builder(), scr = [];
  const stats = { pos: { fence: [], rack: [], yard: [], wait: [] }, fences: 0, fenceM: 0, racks: 0, yards: 0, waits: 0, reeds: 0, boards: 0, hides: 0, signs: 0, temple: 0, tries: 0 }, ph = {};
  const lap = (n) => { ph[n] = +(performance.now() - t0).toFixed(1); };
  const BOX = new THREE.BoxGeometry(1, 1, 1);

  // ---- door lanes ----
  const DG = 8, doors = new Map();
  for (const o of plan.doors || []) {
    if (o.x < rect.minX - 8 || o.x > rect.maxX + 8 || o.z < rect.minZ - 8 || o.z > rect.maxZ + 8) continue;
    const k = Math.floor(o.x / DG) + ',' + Math.floor(o.z / DG); (doors.get(k) || doors.set(k, []).get(k)).push(o);
  }
  const nearDoor = (b, lim = 3.6) => {
    for (let i = Math.floor((b.minX - lim) / DG); i <= Math.floor((b.maxX + lim) / DG); i++) for (let j = Math.floor((b.minZ - lim) / DG); j <= Math.floor((b.maxZ + lim) / DG); j++)
      for (const o of doors.get(i + ',' + j) || []) if (o.x > b.minX - lim && o.x < b.maxX + lim && o.z > b.minZ - lim && o.z < b.maxZ + lim) return true;
    return false;
  };
  // ---- own overlap grid ----
  const mine = new Map(), OG = 8;
  const mineHit = (b, m = 0.25) => {
    for (let i = Math.floor((b.minX - m) / OG); i <= Math.floor((b.maxX + m) / OG); i++) for (let j = Math.floor((b.minZ - m) / OG); j <= Math.floor((b.maxZ + m) / OG); j++)
      for (const q of mine.get(i + ',' + j) || []) if (b.maxX + m > q.minX && b.minX - m < q.maxX && b.maxZ + m > q.minZ && b.minZ - m < q.maxZ) return true;
    return false;
  };
  const mineAdd = (b) => { for (let i = Math.floor(b.minX / OG); i <= Math.floor(b.maxX / OG); i++) for (let j = Math.floor(b.minZ / OG); j <= Math.floor(b.maxZ / OG); j++) (mine.get(i + ',' + j) || mine.set(i + ',' + j, []).get(i + ',' + j)).push(b); };
  /** sampled placeability over a local rect */
  const clear = (L, [x0, x1, z0, z1], step = 3, r = 0.3) => {
    const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const [x, z] = L.w(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz); if (!kit.placeable(x, z, r)) return false; }
    return true;
  };
  const free = (L, fp, { step = 3, r = 1.2, margin = 0.5, door = 3.6 } = {}) => { const bb = L.aabb(fp); stats.tries++; return !mineHit(bb, margin) && !nearDoor(bb, door) && clear(L, fp, step, r) ? bb : null; };

  const zoneBlocks = (zs) => plan.blocks.filter(b => b.districtId === d.id && zs.includes(b.zone));
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const ind = zoneBlocks(['industrial']), comm = zoneBlocks(['commercial']);
  /** find a free local rect fp (w x dep) inside one of the blocks: returns {L, bb, ry} with the part's origin at the rect's local origin */
  const openMemo = new Map();
  const openOf = (b) => {            // grid points of the block that no lot rectangle covers (+4 m margin)
    let a = openMemo.get(b.id); if (a) return a; a = [];
    const lots = b.lots.map(i => plan.lots[i]);
    for (let x = b.minX + 8; x < b.maxX - 6; x += 8) for (let z = b.minZ + 8; z < b.maxZ - 6; z += 8) if (!lots.some(l => x > l.minX - 4 && x < l.maxX + 4 && z > l.minZ - 4 && z < l.maxZ + 4)) a.push([x, z]);
    openMemo.set(b.id, a); return a;
  };
  const findSpot = (blocks, fpFor, tries = 24) => {
    for (let n = 0; n < tries; n++) {
      const b = blocks[Math.floor(rng() * blocks.length)], ry = Math.floor(rng() * 4) * Math.PI / 2, o = openOf(b);
      if (!o.length) continue;
      const [x, z] = o[Math.floor(rng() * o.length)];
      if (!kit.placeable(x, z, 1.0)) continue;
      const L = new Local(B, E, scr, x, PAD_Y, z, ry), fp = fpFor(), bb = L.aabb(fp);
      if (bb.minX < b.minX + 1 || bb.maxX > b.maxX - 1 || bb.minZ < b.minZ + 1 || bb.maxZ > b.maxZ - 1) continue;
      if (free(L, fp, { step: 4, r: 1.0, margin: 0.3 })) { mineAdd(bb); return { L, bb, fp, ry }; }
    }
    return null;
  };
  lap('setup');

  // =========================== 1. mural fences along industrial block edges ===========================
  const fenceBlocks = shuffle(ind.slice()).slice(0, 12);
  const SEG = 6;
  for (const b of fenceBlocks) {
    // edges: [start x, start z, outward ry, length]; local +x runs along the edge
    const edges = [
      [b.minX, b.minZ + 0.4, Math.PI, b.w], [b.minX, b.maxZ - 0.4, 0, b.w],
      [b.minX + 0.4, b.minZ, -Math.PI / 2, b.d], [b.maxX - 0.4, b.minZ, Math.PI / 2, b.d],
    ];
    for (const [sx, sz, ry, len] of edges) {
      const dir = [Math.cos(ry), -Math.sin(ry)];                 // local x axis in world
      const [ox, oz] = dir[0] + dir[1] < 0 ? [sx - dir[0] * len, sz - dir[1] * len] : [sx, sz];   // run origin: the low end of the edge
      let runStart = -1, k0 = Math.floor(rng() * 6);
      const flush = (end) => {
        if (runStart < 0) return;
        const l = end - runStart;
        if (l >= SEG * 1.5) {
          const L = new Local(B, E, scr, ox + dir[0] * runStart, PAD_Y, oz + dir[1] * runStart, ry), bb = L.aabb([0, l, -0.3, 0.3]);
          fence(L, l, k0); k0 += Math.round(l / SEG); kit.collider({ ...bb, y0: PAD_Y, y1: PAD_Y + 2.6 }); mineAdd(bb); stats.fences++; stats.fenceM += Math.round(l); if (stats.pos.fence.length < 6) stats.pos.fence.push([Math.round(bb.minX), Math.round(bb.minZ)]);
        }
        runStart = -1;
      };
      for (let t = 8; t + SEG <= len - 8; t += SEG) {
        const gate = Math.round((t - 8) / SEG) % 8 === 4;
        const mx = ox + dir[0] * (t + SEG / 2), mz = oz + dir[1] * (t + SEG / 2);
        const bb = { minX: Math.min(ox + dir[0] * t, ox + dir[0] * (t + SEG)) - 0.4, maxX: Math.max(ox + dir[0] * t, ox + dir[0] * (t + SEG)) + 0.4, minZ: Math.min(oz + dir[1] * t, oz + dir[1] * (t + SEG)) - 0.4, maxZ: Math.max(oz + dir[1] * t, oz + dir[1] * (t + SEG)) + 0.4 };
        const okSeg = !gate && [-2, 0, 2].every((q) => kit.placeable(mx + dir[0] * q, mz + dir[1] * q, 0.7)) && !nearDoor(bb, 3) && !mineHit(bb, 0.1);
        if (okSeg) { if (runStart < 0) runStart = t; } else flush(t);
      }
      flush(len - 8 - ((len - 16) % SEG));
    }
  }
  lap('fences');

  // =========================== 2. pipe racks ===========================
  for (let n = 0; n < 16 && stats.racks < 9; n++) {
    const spans = 3 + Math.floor(rng() * 4), len = spans * RACK_SPAN;
    const sp = findSpot(ind, () => [-1.5, len + 1.5, -2.0, 2.0], 4);
    if (!sp) continue;
    const { L, fp } = sp; pipeRack(L, spans, stats.racks);
    for (let i = 0; i <= spans; i++) for (const z of [-0.7, 0.7]) { const bb = L.aabb([i * RACK_SPAN - 0.2, i * RACK_SPAN + 0.2, z - 0.2, z + 0.2]); kit.collider({ ...bb, y0: PAD_Y, y1: PAD_Y + 5.8 }); }
    void fp; stats.racks++; stats.pos.rack.push([Math.round(L.x), Math.round(L.z)]);
  }
  lap('racks');

  // =========================== 3. container yards + truck waiting areas ===========================
  const cYard = [...ind, ...comm];
  for (let n = 0; n < 16 && stats.yards < 9; n++) {
    const nx = 1 + Math.floor(rng() * 2), nz = 2 + Math.floor(rng() * 2), w = nx * 12.6 + 3, dz = nz * 2.8 + 3;
    const sp = findSpot(cYard, () => [-4, w - 4, -3, dz - 3], 4);
    if (!sp) continue;
    const { L } = sp, h = yard(L, nx, nz, rng);
    const cb = L.aabb([-6.3, (nx - 1) * 12.6 + 6.3, -1.4, (nz - 1) * 2.8 + 1.4]); kit.collider({ ...cb, y0: PAD_Y, y1: PAD_Y + h });
    floodMast(L, -7.5, -2.5); floodMast(L, (nx - 1) * 12.6 + 7.5, (nz - 1) * 2.8 + 2.5);
    for (const [lx, lz] of [[-7.5, -2.5], [(nx - 1) * 12.6 + 7.5, (nz - 1) * 2.8 + 2.5]]) { const q = L.aabb([lx - 0.2, lx + 0.2, lz - 0.2, lz + 0.2]); kit.collider({ ...q, y0: PAD_Y, y1: PAD_Y + 11 }); }
    stats.yards++; stats.pos.yard.push([Math.round(L.x), Math.round(L.z)]);
  }
  for (let n = 0; n < 24 && stats.waits < 5; n++) {
    const W = 18, D = 17;
    const sp = findSpot([...ind, ...comm], () => [-W / 2, W / 2, -2, D], 2);
    if (!sp) continue;
    const { L } = sp, [px, pz] = L.w(0, D / 2 - 1);
    B.add(BOX, px, PAD_Y + 0.03, pz, C.asphalt, 0, sp.ry, 0, W, 0.06, D + 2);
    bayLines(new Local(B, E, scr, px, PAD_Y + 0.07, pz, sp.ry), W - 2, D - 2, 4);
    for (let i = 0; i < 3; i++) if (rng() < 0.85) { const [tx, tz] = L.w(-W / 2 + 3.4 + i * 5, 6); parkedVehicles(ctx).add('semi', tx, PAD_Y + 0.06, tz, sp.ry, [0xc0392b, 0x2b6cb0, 0xe07b1f, 0x2f855a][i]); }
    const GL = new Local(B, E, scr, ...L.w(W / 2 - 1.7, -0.3), PAD_Y + 0.06, 0, sp.ry); gatehouse(GL);
    { const gb = GL.aabb([-1.6, 1.6, -1.6, 1.6]); kit.collider({ ...gb, y0: PAD_Y, y1: PAD_Y + 2.9 }); }
    const SL = new Local(B, E, scr, ...L.w(-W / 2 + 0.6, -1.6), PAD_Y, 0, sp.ry); SL.box(0, 0, 0, 0.12, 3.2, 0.12, C.steel); SL.sign(0, 0.1, 2.6, 2.2, 1.1, SIGN.wait); SL.sign(0, -0.1, 2.6, 2.2, 1.1, SIGN.wait, true);
    { const sb = SL.aabb([-0.1, 0.1, -0.1, 0.1]); kit.collider({ ...sb, y0: PAD_Y, y1: PAD_Y + 3.3 }); }
    for (const x of [-W / 2 + 4, W / 2 - 4]) floodMast(new Local(B, E, scr, ...L.w(x, D - 1), PAD_Y, 0, sp.ry), 0, 0);
    stats.waits++; stats.pos.wait.push([Math.round(L.x), Math.round(L.z)]);
  }
  lap('yards');

  // =========================== 4. estuary-park edge props ===========================
  const park = zoneBlocks(['park', 'riverside']);
  const HW = river.halfWidth;
  const rp = river.points.filter((_, i) => i % 2 === 0), rd = (x, z) => { let m = 1e9; for (const q of rp) { const v = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z); if (v < m) m = v; } return Math.sqrt(m); };   // coarse distance to the river centre line
  const grad = (x, z) => { const a = rd(x + 4, z), b = rd(x - 4, z), c = rd(x, z + 4), e = rd(x, z - 4); const gx = a - b, gz = c - e, l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
  const near = park.map(b => [b, rd(b.cx, b.cz)]).filter(([, dist]) => dist < HW + 110).map(([b]) => b);
  const spots = [];
  for (const b of near) for (let x = b.minX + 6; x < b.maxX - 4; x += 16) for (let z = b.minZ + 6; z < b.maxZ - 4; z += 16) {
    const dd = rd(x, z) - HW;
    if (dd > 3 && dd < 38 && kit.placeable(x, z, 1.5)) spots.push([x, z, dd]);
  }
  shuffle(spots);
  const taken = [];
  const apart = (x, z, r) => taken.every(q => Math.hypot(q[0] - x, q[1] - z) > r);
  for (const [x, z, dd] of spots) {
    if (!apart(x, z, 11)) continue;
    const [gx, gz] = grad(x, z);            // gx,gz points away from the river
    const ryFace = Math.atan2(-gx, -gz);    // local +z towards the river
    const kind = stats.reeds < 40 && dd < 15 ? 'reeds' : (dd > 8 && dd < 24 && stats.boards < 9 && rng() < 0.5) ? 'board' : (stats.hides < 3 && dd > 10 && dd < 28 && rng() < 0.25) ? 'hide' : (stats.signs < 5 && rng() < 0.3) ? 'sign' : null;
    if (!kind) continue;
    if (kind === 'reeds') {
      const L = new Local(B, E, scr, x, 0.02, z, ryFace), bb = L.aabb([-2, 2, -2, 2]); if (mineHit(bb, 0)) continue;
      reeds(L, rng); mineAdd(bb); taken.push([x, z]); stats.reeds++;
    } else if (kind === 'board') {
      const tang = ryFace + Math.PI / 2, L = new Local(B, E, scr, x, 0.02, z, tang), fp = [-6, 6, -1.4, 1.4];     // boardwalk 12 m along the shore; its local x
      const bb = free(L, fp, { step: 3, r: 1.3 }); if (!bb) continue;
      const BL = new Local(B, E, scr, ...L.w(-6, 0), 0.02, 0, tang); boardwalk(BL, 12, 2.2); mineAdd(bb);
      const LL = new Local(B, E, scr, ...L.w(-5.5, -1.7), 0.02, 0, ryFace); lampPost(LL); kit.collider({ ...LL.aabb([-0.15, 0.15, -0.15, 0.15]), y0: 0, y1: 4.2 });
      const BN = new Local(B, E, scr, ...L.w(2, -2.0), 0.02, 0, ryFace); benchP(BN); kit.collider({ ...BN.aabb([-0.9, 0.9, -0.3, 0.3]), y0: 0, y1: 0.9 });
      taken.push([x, z]); stats.boards++;
    } else if (kind === 'hide') {
      const L = new Local(B, E, scr, x, 0.02, z, ryFace), fp = [-2.6, 2.6, -1.7, 4.2], bb = free(L, fp, { step: 2.5, r: 1.3 }); if (!bb) continue;
      birdHide(L, SIGN.hide); mineAdd(bb); kit.collider({ ...L.aabb([-2.5, 2.5, -1.6, 0.3]), y0: 0, y1: 2.5 }); taken.push([x, z]); stats.hides++;
    } else {
      const L = new Local(B, E, scr, x, 0.02, z, ryFace), fp = [-1, 1, -0.3, 0.3], bb = free(L, fp, { step: 1, r: 0.6 }); if (!bb) continue;
      estuarySign(L, SIGN.wetland); mineAdd(bb); kit.collider({ ...bb, y0: 0, y1: 2.4 }); taken.push([x, z]); stats.signs++;
    }
  }
  lap('estuary');

  // =========================== 5. Ziyun Taoist Temple: incense street (modules scattered around the gate) ===========================
  const tm = plan.landmarks.find(l => l.type === 'shrine' && l.districtId === d.id);
  if (tm) {
    const gx = tm.faces === 'east' ? tm.maxX : tm.faces === 'west' ? tm.minX : tm.x, gz = tm.faces === 'south' ? tm.maxZ : tm.faces === 'north' ? tm.minZ : tm.z;
    const cands = [];
    for (let x = gx - 96; x <= gx + 96; x += 4) for (let z = gz - 96; z <= gz + 96; z += 4) if (x > rect.minX + 4 && x < rect.maxX - 4 && z > rect.minZ + 4 && z < rect.maxZ - 4) cands.push([x, z, Math.hypot(x - gx, z - gz)]);
    cands.sort((p, q) => p[2] - q[2]);
    const faceGate = (x, z) => { const dx = gx - x, dz = gz - z; return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : (dz > 0 ? 0 : Math.PI); };   // local +z towards the gate
    let budget = 320, from = 0;
    /** place `count` modules: the first free spot scanning outwards from index `from` (min/max distance from the gate) */
    const module = (count, fp, h, draw, { dmin = 0, dmax = 96, r = 0.6, step = 1.5, apart = 0, ryOf = faceGate } = {}) => {
      let n = 0; const pts = [];
      for (const [x, z, dist] of cands) {
        if (n >= count || budget <= 0) break;
        if (dist < dmin || dist > dmax) continue;
        if (apart && pts.some(q => Math.hypot(q[0] - x, q[1] - z) < apart)) continue;
        if (!kit.placeable(x, z, r)) continue;
        budget--;
        const L = new Local(B, E, scr, x, 0.1, z, ryOf(x, z));
        const bb = free(L, fp, { step, r, margin: 0.4, door: 4 }); if (!bb) continue;
        draw(L); mineAdd(bb); kit.collider({ ...bb, y0: 0.1, y1: 0.1 + h }); pts.push([x, z]); n++;
      }
      return pts;
    };
    stats.temple = 0;
    const PF = 8;
    const pf = module(1, [-PF / 2 - 0.6, PF / 2 + 0.6, -0.8, 0.8], 6, (L) => { paifang(L, PF); }, { dmin: 10, dmax: 60, r: 1, step: 2 });
    if (pf.length) { stats.temple += 1; stats.templeAt = [Math.round(pf[0][0]), Math.round(pf[0][1])]; }
    stats.temple += module(1, [-1.3, 1.3, -1.3, 1.3], 2.6, (L) => { bagua(L); incenseBurner(L); }, { dmin: 6, dmax: 70, r: 1.5, step: 2 }).length;
    module(1, [-1.8, 1.8, -0.7, 2.0], 1.2, (L) => lions(L), { dmin: 8, dmax: 70, r: 1, step: 1.5 });
    stats.temple += module(6, [-1.75, 1.75, -0.9, 1.2], 1.1, (L) => incenseStall(L, stats.stalls = (stats.stalls || 0) + 1), { dmin: 8, dmax: 90, r: 1, apart: 6 }).length;
    module(8, [-0.3, 0.3, -0.3, 0.3], 4.2, (L) => { L.box(0, 0, 0, 0.16, 4.2, 0.16, C.redD); L.cyl(0, 0, 3.0, 0.3, 0.6, C.glowRed, true, true); L.cyl(0, 0, 3.7, 0.3, 0.6, C.glowRed, true, true); }, { dmin: 5, dmax: 96, r: 0.4, step: 1, apart: 9 });
    module(8, [-0.5, 0.5, -0.5, 0.5], 5, (L) => cypress(L), { dmin: 8, dmax: 96, r: 0.8, step: 1, apart: 10 });
    module(4, [-1, 1, -1, 1], 5, (L) => bambooClump(L, rng), { dmin: 10, dmax: 96, r: 1, step: 1, apart: 16 });
    module(1, [-0.9, 0.9, -0.3, 0.3], 2.7, (L) => { L.box(-0.6, 0, 0, 0.12, 2.6, 0.12, C.redD); L.box(0.6, 0, 0, 0.12, 2.6, 0.12, C.redD); L.box(0, 0, 1.6, 2.0, 1.0, 0.1, '#3a1010'); L.sign(0, 0.06, 2.1, 1.8, 0.9, SIGN.incenseSt); L.sign(0, -0.06, 2.1, 1.8, 0.9, SIGN.incenseSt, true); }, { dmin: 6, dmax: 40, r: 0.8, step: 1 });
    stats.templeBudgetLeft = budget;
  }
  lap('temple');

  // =========================== meshes ===========================
  const matS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 });
  const matE = new THREE.MeshBasicMaterial({ vertexColors: true });
  const gS = B.build(), gE = E.build(), gT = signGeometry(scr);
  const mk = (g, mat, cast, name) => { if (!g) return null; const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m); return m; };
  mk(gS, matS, true, 'se:solid'); mk(gE, matE, false, 'se:led');
  const matT = new THREE.MeshBasicMaterial({ map: makeAtlas(), color: 0xffffff });
  mk(gT, matT, false, 'se:signs');
  ctx.onTimeChange?.((c) => { const n = c.nightFactor ?? 0; matE.color.setScalar(0.2 + 1.8 * n); matT.color.setScalar(0.62 + 0.45 * n); });
  stats.tris = Math.round(B.tris + E.tris + scr.length * 2); stats.ph = ph;
  kit.stats = stats; ctx.seStats = stats;
}
