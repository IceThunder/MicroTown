// District ME 东城区 (eastMixed) — street-food and transit life: night-market lanes inside commercial blocks (gates, stalls, string lights),
// street-food tables on shopfront sidewalks, bike-share docks, and the East Town Coach Station forecourt (queue rails, totems,
// shelters, ticket machines, luggage trolleys). Everything merges into 3 meshes (solid, emissive, sign atlas) => 3 draw calls.
// Placement always goes through kit.placeable + 3.6 m shop-door lanes + crosswalk setbacks + an own overlap grid; solids register colliders.
import * as THREE from 'three';
import { Builder, Local, C, STALL, TABLE, SIGN, stall, table, parasol, dock, dockFp, gate, stringLights, totem, shelter, trolleys, ticketMachines, queueRail, makeAtlas, signGeometry } from './me/parts.js';
import { buildBlocks } from './places.js';
import { buildSanlitun } from './me/sanlitun/index.js';

const PAD_Y = 0.1, WALK_Y = 0.18;
const roadT = (c, R) => R[c % 480 === 0 ? 'arterial' : c % 240 === 0 ? 'avenue' : 'street'];

export async function refine(kit) {
  const t0 = performance.now(), { ctx, plan, d, rng, group } = kit, R = plan.ROAD_TYPES, rect = d.rect, HALF = plan.HALF;
  const B = new Builder(), E = new Builder(), scr = [];
  const stats = { markets: [], stalls: 0, tables: 0, docks: 0, forecourt: 0, tries: 0 }, ph = {};
  const lap = (n) => { ph[n] = +(performance.now() - t0).toFixed(1); };

  // ---- shop-door lanes (all door types: 3.6 m clear) ----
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
  /** every ~step m over a local rect, the world point must be placeable */
  const clear = (L, [x0, x1, z0, z1], step = 1.6, r = 0.2) => {
    const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const [x, z] = L.w(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz); if (!kit.placeable(x, z, r)) return false; }
    return true;
  };
  /** place a part: all checks, then draw + collider + occupancy */
  const put = (x, y, z, ry, fp, h, draw, { margin = 0.25, doorLim = 3.6, col = true } = {}) => {
    const L = new Local(B, E, scr, x, y, z, ry), bb = L.aabb(fp);
    stats.tries++;
    if (mineHit(bb, margin) || nearDoor(bb, doorLim) || !clear(L, fp)) return false;
    draw(L); mineAdd(bb);
    if (col) kit.collider({ ...bb, y0: y, y1: y + h });
    return true;
  };

  // ---- blocks by position, for "which zone is behind this sidewalk" ----
  const blocks = plan.blocks.filter(b => b.districtId === d.id);
  const bGrid = new Map();
  for (const b of blocks) { bGrid.set(Math.round(b.i) + ',' + Math.round(b.j), b); }
  const blockAt = (x, z) => bGrid.get(Math.round((x + HALF) / plan.CELL - 0.5) + ',' + Math.round((z + HALF) / plan.CELL - 0.5));
  lap('setup');

  // =========================== 1. night markets ===========================
  const MARKET_ZONES = new Set(['commercial', 'resHigh', 'civic']);
  const cand = blocks.filter(b => MARKET_ZONES.has(b.zone) && b.landmark == null && b.lots.length <= 6).sort(() => rng() - 0.5);
  const MAXM = 5; let nM = 0;
  const STEP = 3.6, AISLE = 5.0;
  for (const b of cand) {
    if (nM >= MAXM) break;
    if (![[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].some(([a, c]) => kit.placeable(b.cx + a * b.w / 4, b.cz + c * b.d / 4, 4))) continue;   // cheap reject: some open ground inside
    let done = false;
    for (const ry0 of rng() < 0.5 ? [0, Math.PI / 2] : [Math.PI / 2, 0]) {
      if (done) break;
      const alongX = ry0 === 0;
      const lenMax = (alongX ? b.w : b.d) - 8, wMax = (alongX ? b.d : b.w) - 8;
      if (lenMax < 24 || wMax < 12) continue;
      for (const n of [10, 7]) {
        if (done) break;
        const len = n * STEP, half = len / 2 + 3;
        if (half * 2 > lenMax) continue;
        for (let tries = 0; tries < 5 && !done; tries++) {
          const cx = alongX ? b.cx + (rng() - 0.5) * (b.w - 2 * half - 8) : b.cx + (rng() - 0.5) * (b.w - 14), cz = alongX ? b.cz + (rng() - 0.5) * (b.d - 14) : b.cz + (rng() - 0.5) * (b.d - 2 * half - 8);
          const C0 = new Local(B, E, scr, cx, PAD_Y, cz, ry0);
          const sz = AISLE / 2 + STALL.fp[3];   // stall origin offset from the aisle centre: its front edge (fp z1) touches the aisle edge
          // quick reject (a few probe points), then the full corridor must be free (stalls + aisle)
          let quick = true; for (const [qx, qz] of [[0, 0], [-half, 0], [half, 0], [-half, sz], [half, -sz], [0, sz], [0, -sz]]) { const [wx, wz] = C0.w(qx, qz); if (!kit.placeable(wx, wz, 1.5)) { quick = false; break; } }
          if (!quick) continue;
          if (!clear(C0, [-half, half, -(sz + 0.9), sz + 0.9], 2.4, 1.0)) continue;
          if (nearDoor(C0.aabb([-half, half, -(sz + 0.9), sz + 0.9]), 1.5) || mineHit(C0.aabb([-half, half, -(sz + 0.9), sz + 0.9]), 1)) continue;
          // pavement
          const [px, pz] = C0.w(0, 0), pw = len + 6, pd = 2 * (sz + 1.0);
          B.add(new THREE.BoxGeometry(1, 1, 1), px, PAD_Y + 0.02, pz, '#5d4c46', 0, ry0, 0, pw, 0.04, pd);
          E.add(new THREE.BoxGeometry(1, 1, 1), px, PAD_Y + 0.045, pz, '#40240e', 0, ry0, 0, len + 4, 0.01, AISLE - 0.2);   // warm light carpet (glows at night)
          const aisle = C0.aabb([-half, half, -(sz + 1), sz + 1]); mineAdd(aisle);
          let cnt = 0;
          for (const side of [-1, 1]) for (let k = 0; k < n; k++) {
            const lx = -len / 2 + STEP / 2 + k * STEP, lz = side * sz, [wx, wz] = C0.w(lx, lz), ry = ry0 + (side < 0 ? 0 : Math.PI);
            const L = new Local(B, E, scr, wx, PAD_Y + 0.04, wz, ry); stall(L, cnt + k * 3 + (side > 0 ? 2 : 0)); cnt++;
            const bb = L.aabb(STALL.fp); kit.collider({ ...bb, y0: PAD_Y, y1: PAD_Y + 1.1 });
          }
          for (let k = 0; k <= n; k += 2) { const [wx, wz] = C0.w(-len / 2 + k * STEP, 0); stringLights(new Local(B, E, scr, wx, PAD_Y, wz, ry0 - Math.PI / 2), AISLE + 1.2); }
          for (const end of [-1, 1]) {
            const [wx, wz] = C0.w(end * (len / 2 + 1.2), 0), G = new Local(B, E, scr, wx, PAD_Y + 0.04, wz, ry0 - Math.PI / 2 + (end < 0 ? Math.PI : 0));
            gate(G, AISLE);
            for (const sx of [-1, 1]) { const [qx, qz] = G.w(sx * (AISLE / 2 + 0.4), 0); kit.collider({ minX: qx - 0.4, maxX: qx + 0.4, minZ: qz - 0.4, maxZ: qz + 0.4, y0: PAD_Y, y1: PAD_Y + 4.6 }); }
          }
          // a few food tables along the aisle's open end (not blocking the aisle: tables sit behind the stall rows' outer ends)
          stats.markets.push([Math.round(cx), Math.round(cz), n * 2, ry0 ? 'z' : 'x']); stats.stalls += cnt; nM++; done = true;
        }
      }
    }
  }
  lap('markets');

  // =========================== 2. street-food tables + 3. bike docks along sidewalks ===========================
  const COMM = new Set(['commercial', 'resHigh', 'civic']);
  const lines = [-480, -240, 0, 240, 480, 720, 960, 1200, 1440, 1680, 1920].filter(v => v >= rect.minX - 0.1 && v <= rect.maxX + 0.1);
  for (const axis of ['z', 'x']) for (const Ln of (axis === 'z' ? lines : lines.filter(v => v >= rect.minZ - 0.1 && v <= rect.maxZ + 0.1))) {
    const rt = roadT(Ln, R), hw = rt.width / 2, cw = rt.carriageway / 2;
    if (rt === R.street) continue;
    const isArt = rt === R.arterial;      // docks need the 5 m arterial sidewalk; tables also on avenues
    for (const s of [-1, 1]) {
      const lo = axis === 'z' ? rect.minZ : rect.minX, hi = axis === 'z' ? rect.maxZ : rect.maxX;
      const ry = axis === 'z' ? s * Math.PI / 2 : (s > 0 ? 0 : Math.PI);
      for (let c = Math.ceil(lo / 120) * 120; c < hi; c += 120) {
        const c0 = c, c1 = c + 120, u0 = c0 + roadT(c0, R).width / 2 + 7, u1 = c1 - roadT(c1, R).width / 2 - 7;
        const xo = (u, v) => axis === 'z' ? [Ln + s * v, u] : [u, Ln + s * v];
        const [mx, mz] = xo((u0 + u1) / 2, hw + 6), blk = blockAt(mx, mz);
        const hot = blk && COMM.has(blk.zone);
        // bike dock: near the middle of the stretch, kerb side
        if (isArt && rng() < (hot ? 0.7 : 0.4)) {
          const n = 5, u = u0 + 6 + rng() * (u1 - u0 - 12), v = cw + 0.9, [x, z] = xo(u, v);
          if (put(x, WALK_Y, z, ry, dockFp(n), 1.1, (L) => dock(L, n), { col: true })) { stats.docks++; (stats.dockAt ||= []).push([Math.round(x), Math.round(z)]); }
        }
        // food tables: against the building side, hot stretches only
        if (hot) for (let u = u0 + 4 + rng() * 6; u < u1 - 4; u += 10 + rng() * 16) {
          if (rng() > 0.5) continue;
          let m = 0;
          for (let k = 0; k < 1 + (rng() < 0.4 ? 1 : 0); k++) {
            const uu = u + k * 3, v = hw - 0.75, [x, z] = xo(uu, v);
            if (uu > u1 - 2) break;
            if (put(x, WALK_Y, z, ry, TABLE.fp, 0.8, (L) => { table(L, stats.tables); if (stats.tables % 2 === 0) parasol(L, stats.tables); }, { margin: 0.5, doorLim: 3.6 })) { stats.tables++; m++; if (stats.tables < 12) (stats.tableAt ||= []).push([Math.round(x), Math.round(z)]); }
          }
        }
      }
    }
  }
  lap('sidewalk');

  // =========================== 4. East Town Coach Station forecourt ===========================
  const st = plan.landmarks.find(l => l.stationId === 'east' && l.role === 'coach');
  if (st) {
    const bx0 = st.minX, bx1 = st.maxX, bz0 = st.minZ, bz1 = st.maxZ;   // block rect: the frontage ('faces') street is the forecourt side
    const sideAt = st.faces || 'south';
    const front = sideAt === 'south' ? 1 : sideAt === 'north' ? -1 : 0;
    // forecourt band: 8..34 m inside the block from the frontage street, plus the sidewalk strip along it (outward ry per side)
    const spots = [];
    for (let a = 2; a < 100; a += 2.4) for (let t = 0; t < 36; t += 2.4) {
      const along = bx0 + a, depth = t;
      if (along > bx1 - 1.5) continue;
      const z = front > 0 ? bz1 - 0.8 - depth : bz0 + 0.8 + depth;
      spots.push([along, z, depth]);
    }
    const ryF = front > 0 ? Math.PI : 0;                                   // local +z points away from the frontage street, into the block
    const tryKind = (count, fp, h, draw, pick, y = WALK_Y) => {
      let n = 0;
      const list = spots.filter(pick).sort(() => rng() - 0.5);
      for (const [x, z] of list) { if (n >= count) break; if (put(x, y, z, ryF, fp, h, draw, { margin: 0.8, doorLim: 3.6 })) n++; }
      stats.forecourt += n; return n;
    };
    const SH = { fp: [-2.9, 2.9, -1.0, 2.6], h: 2.6 };
    tryKind(2, SH.fp, SH.h, (L) => shelter(L, 5), ([x, z, t]) => t < 8 && Math.abs(x - (bx0 + bx1) / 2) > 22);
    tryKind(2, [-0.8, 0.8, -0.4, 0.4], 3.6, (L) => totem(L, SIGN.station), ([x, z, t]) => t < 6, WALK_Y);
    tryKind(1, [-1.6, 1.6, -0.5, 2.1], 1.9, (L) => ticketMachines(L), ([x, z, t]) => t > 6 && t < 16);
    tryKind(2, [-1.6, 1.6, -0.6, 1.0], 1.0, (L) => trolleys(L, 4), ([x, z, t]) => t > 3 && t < 20);
    tryKind(2, [-3.2, 3.2, -0.3, 0.3], 0.95, (L) => queueRail(L, 6), ([x, z, t]) => t > 3 && t < 12);
    tryKind(3, dockFp(5), 1.1, (L) => dock(L, 5), ([x, z, t]) => t > 10 && t < 30);
    for (let i = 0; i < 4; i++) tryKind(1, TABLE.fp, 0.8, (L) => { table(L, 20 + i); parasol(L, 20 + i); }, ([x, z, t]) => t > 6 && t < 34);
  }
  lap('forecourt');

  // =========================== meshes ===========================
  const matS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  const matE = new THREE.MeshBasicMaterial({ vertexColors: true });
  const gS = B.build(), gE = E.build(), gT = signGeometry(scr);
  const mk = (g, mat, cast, name) => { if (!g) return null; const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m); return m; };
  mk(gS, matS, true, 'me:solid'); mk(gE, matE, false, 'me:led');
  const matT = new THREE.MeshBasicMaterial({ map: makeAtlas(), color: 0xffffff });
  mk(gT, matT, false, 'me:signs');
  ctx.onTimeChange?.((c) => { const n = c.nightFactor ?? 0; matE.color.setScalar(0.18 + 2.0 * n); matT.color.setScalar(0.62 + 0.5 * n); });
  stats.tris = Math.round(B.tris + E.tris + scr.length * 2); stats.ph = ph;
  kit.stats = stats; ctx.meStats = stats;
  buildBlocks(kit, ['sports', 'allotment', 'picnic']);
  lap('blocks');
  buildSanlitun(kit);   // 三里屯: four-block open-air shopping village, own layers (src/districts/me/sanlitun/)
  lap('sanlitun');
}
