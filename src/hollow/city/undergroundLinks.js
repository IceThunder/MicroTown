// Office basement links (plan.transit.underground.stations[].basementLinks): pure plan-data geometry (no THREE / DOM).
//   street door -> ground-floor lobby (hollow, 12 x 10 m, cut out of the building's solid ground floor)
//   -> stair + escalator pair down -> basement lobby (-6, same footprint) -> 4 m corridor -> commercial street / metro concourse.
// Used by undergroundLayout.js (routing), undergroundStreets.js (geometry), buildings.js (ground floor cut), entrances.js (door props).
export const LOB = {
  HW: 7, D: 10.3, FT: 0.3,               // lobby half width (along the facade), depth incl. the 0.3 m front wall, front wall thickness
  CUT: 4.5, CUT_COM: 4.4,                // top of the ground floor (towers / commercial)
  CHW: 2,                                // corridor half width
  SN: 32, ST: 0.28125,                   // stair: steps (risers 6/32 = 0.1875), tread
  EN: 40, ET: 0.225,                     // escalator: steps (risers 0.15), tread
  RUN: 9,                                // run of both flights
};
/** grand lobby (supertall towers): 20 x 14 m, 8 m high (double height) */
export const GRAND = { HW: 10, D: 14, CUT: 8, GLASS: 6.6 };
/** compound podium lobby: same plan as the office lobby, 4.5 m ceiling */
const PODIUM_H = 8, PODIUM_Y0 = 0.1;
/** supertall podium rings (superMeridian / superTerraces in buildings.js): half width / depth of the base mass, chamfer, height of the base mass */
export const SUPER_BASE = { 1: { hw: 21, hd: 21, ch: 5, top: 24 }, 2: { hw: 22, hd: 22, ch: 3, top: 38 } };
const SUPPORTED = new Set(['commercial', 'mixed', 'office', 'hotel', 'residentialTower', 'apartment']);
const ROT = { south: 0, north: 1, east: 2, west: 3 };

/** lot-local frame identical to buildings.js setFrame (local +z faces the street) */
export function lotFrame(lot) {
  const fr = lot.frontage || 'south', rot = ROT[fr] ?? 0, FX = lot.x, FZ = lot.z, ew = fr === 'east' || fr === 'west';
  const LW = ew ? lot.d : lot.w, LD = ew ? lot.w : lot.d;
  const wx = (lx, lz) => FX + (rot === 0 ? lx : rot === 1 ? -lx : rot === 2 ? lz : -lz);
  const wz = (lx, lz) => FZ + (rot === 0 ? lz : rot === 1 ? -lz : rot === 2 ? -lx : lx);
  const toL = (x, z) => (rot === 0 ? [x - FX, z - FZ] : rot === 1 ? [FX - x, FZ - z] : rot === 2 ? [FZ - z, x - FX] : [z - FZ, FX - x]);
  /** local rect -> world AABB {x0,x1,z0,z1} */
  const rect = (lx0, lx1, lz0, lz1) => {
    const ax = wx(lx0, lz0), az = wz(lx0, lz0), bx = wx(lx1, lz1), bz = wz(lx1, lz1);
    return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
  };
  // facing: world direction of local +z / +x
  const dz = [wx(0, 1) - wx(0, 0), wz(0, 1) - wz(0, 0)], dx = [wx(1, 0) - wx(0, 0), wz(1, 0) - wz(0, 0)];
  return { fr, rot, LW, LD, wx, wz, toL, rect, dirFront: dz, dirU: dx };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** geometry of one link's building side, or null when the lot cannot take a lobby */
export function lobbyGeometry(plan, link) {
  const lot = plan.lots[link.lotId], door = plan.doors[link.doorId];
  if (!lot || !door || lot.id !== link.lotId) return null;
  if (lot.use === 'compound') return compoundGeometry(plan, lot, door);
  if (lot.supertall) return superGeometry(plan, lot, door);
  if (!SUPPORTED.has(lot.use) || lot.height < 8) return null;
  const F = lotFrame(lot);
  const gf = { x0: -F.LW / 2 + 0.8, x1: F.LW / 2 - 0.8, z0: -F.LD / 2 + 1.5, z1: F.LD / 2 - 1.2 };      // ground floor footprint (= genCommercial's mass)
  const towerLike = lot.use === 'office' || lot.use === 'hotel' || lot.use === 'residentialTower' || lot.height > 55;   // corner posts (genTower) stay clear of the lobby
  const mg = towerLike ? 4.5 : 2.5;
  if (gf.x1 - gf.x0 < 2 * (LOB.HW + mg) + 0.5 || gf.z1 - gf.z0 < LOB.D + 4) return null;
  const cut = lot.use === 'commercial' || lot.use === 'mixed' ? (lot.height > 55 ? LOB.CUT : LOB.CUT_COM) : LOB.CUT;
  return finishGeometry(lot, door, F, gf, { HW: LOB.HW, D: LOB.D, cut, mg, glass: 3.4 });
}

/** compound (小区): the lobby sits in the 2-floor podium, its front wall on the podium's street face */
function compoundGeometry(plan, lot, door) {
  const cp = (plan.compounds || []).find((c) => (c.lotIds || []).includes(lot.id));
  const pod = cp && cp.podium;
  if (!pod || !pod.facing) return null;
  const pl = { id: lot.id, use: 'compound', x: pod.x, z: pod.z, w: pod.w, d: pod.d, frontage: pod.facing, height: PODIUM_H, compoundId: cp.id };
  const F = lotFrame(pl);
  const gf = { x0: -F.LW / 2, x1: F.LW / 2, z0: -F.LD / 2, z1: F.LD / 2 };
  if (gf.x1 - gf.x0 < 2 * (LOB.HW + 1.5) || gf.z1 - gf.z0 < LOB.D + 1) return null;
  const G = finishGeometry(pl, door, F, gf, { HW: LOB.HW, D: LOB.D, cut: LOB.CUT, mg: 1.5, glass: 3.4, noCarveVisual: true });
  G.kind = 'compound'; G.pod = pod; G.cp = cp; G.top = PODIUM_H + PODIUM_Y0;
  return G;
}

/** supertall tower (lot.supertall 1 / 2): grand lobby in the glass base mass */
function superGeometry(plan, lot, door) {
  const sb = SUPER_BASE[lot.supertall];
  if (!sb) return null;
  const F = lotFrame(lot);
  const gf = { x0: -sb.hw, x1: sb.hw, z0: -sb.hd, z1: sb.hd };
  const G = finishGeometry(lot, door, F, gf, { HW: GRAND.HW, D: GRAND.D, cut: GRAND.CUT, mg: sb.ch + 0.5, glass: GRAND.GLASS, noCarveVisual: true });
  if (!G) return null;
  G.kind = 'super'; G.sb = sb; G.top = sb.top;
  return G;
}

/** shared tail: lobby centre along the front face (follows the plan door), rects, stairwell, frame */
function finishGeometry(lot, door, F, gf, o) {
  const { HW, D, cut, mg } = o;
  if (gf.x1 - gf.x0 < 2 * (HW + mg) - 0.5 || gf.z1 - gf.z0 < D + 1) return null;
  const along = F.toL(door.x, door.z)[0];
  const lc = clamp(along, gf.x0 + HW + mg, gf.x1 - HW - mg), du = clamp(along - lc, -4.5, 4.5);
  const zf = gf.z1;
  const lobbyL = { lx0: lc - HW, lx1: lc + HW, lz0: zf - D, lz1: zf };            // incl. front wall
  const full = F.rect(gf.x0, gf.x1, gf.z0, gf.z1), cutR = F.rect(lobbyL.lx0, lobbyL.lx1, lobbyL.lz0, lobbyL.lz1);
  const room = F.rect(lc - HW, lc + HW, zf - D, zf - LOB.FT);                     // interior (ground lobby = basement lobby footprint)
  // stairwell (hole in the lobby floor): u in [-5, 4] (+ du0) along the facade, depth w in [6.3, 10.3] (+ dw): back part of the lobby, east corner; descent towards -u
  const du0 = HW - LOB.HW, dw = D - LOB.D;
  const well = F.rect(lc - 5 + du0, lc + 4 + du0, zf - D, zf - (6.3 + dw));
  const u2l = (u) => lc + u, w2lz = (w) => zf - w;
  const front = { out: F.dirFront };
  return { lot, door, F, gfL: gf, gf: full, cut, lc, du, zf, lobbyL, cutR, room, well, u2l, w2lz, front, doorXZ: [door.x, door.z], HW, D, du0, dw, glass: o.glass, noCarveVisual: !!o.noCarveVisual, kind: 'lot' };
}

/** the solid ground-floor pieces around the lobby (world rects) */
export function carveRects(G) {
  const out = [{ ...G.gf }];
  let cur = out;
  const h = G.cutR;
  const nx = [];
  for (const q of cur) {
    if (h.x1 <= q.x0 || h.x0 >= q.x1 || h.z1 <= q.z0 || h.z0 >= q.z1) { nx.push(q); continue; }
    if (h.x0 > q.x0) nx.push({ x0: q.x0, x1: h.x0, z0: q.z0, z1: q.z1 });
    if (h.x1 < q.x1) nx.push({ x0: h.x1, x1: q.x1, z0: q.z0, z1: q.z1 });
    const mx0 = Math.max(q.x0, h.x0), mx1 = Math.min(q.x1, h.x1);
    if (h.z0 > q.z0) nx.push({ x0: mx0, x1: mx1, z0: q.z0, z1: h.z0 });
    if (h.z1 < q.z1) nx.push({ x0: mx0, x1: mx1, z0: h.z1, z1: q.z1 });
  }
  return nx.filter((q) => q.x1 - q.x0 > 0.01 && q.z1 - q.z0 > 0.01);
}

// ------------------------------------------------------------------ corridor routing
const hit = (a, b) => a.x0 < b.x1 - 1e-6 && a.x1 > b.x0 + 1e-6 && a.z0 < b.z1 - 1e-6 && a.z1 > b.z0 + 1e-6;
const dirOf = (a, b) => (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? [Math.sign(b[0] - a[0]), 0] : [0, Math.sign(b[1] - a[1])]);
/** edge name of a segment's start (true) / end (false) cap */
function capEdge(p0, p1, start) {
  const d = dirOf(p0, p1);
  if (start) return d[0] > 0 ? 'x0' : d[0] < 0 ? 'x1' : d[1] > 0 ? 'z0' : 'z1';
  return d[0] > 0 ? 'x1' : d[0] < 0 ? 'x0' : d[1] > 0 ? 'z1' : 'z0';
}
/** footprint of a rect incl. its 0.4 m walls on the closed edges */
export function footprint(r, WT = 0.4) {
  return { x0: r.x0 - (r.open && r.open.x0 ? 0 : WT), x1: r.x1 + (r.open && r.open.x1 ? 0 : WT), z0: r.z0 - (r.open && r.open.z0 ? 0 : WT), z1: r.z1 + (r.open && r.open.z1 ? 0 : WT) };
}

/**
 * Route a 4 m corridor from the basement room (interior rect G.room) to a wall of the station's street network or to the concourse side wall.
 * blocks: forbidden footprints (world rects; touching is fine).  Returns the best of all straight / L-shaped candidates, or null:
 *   { rects: [{x0,x1,z0,z1,ax,open,kind:'corr'}], roomOpen: {edge,a,b}, target: {kind:'rect'|'conc', rect?, side?, sg?, a, b}, len }
 */
export function routeCorridor(G, S, blocks, HL = 44) {
  const HW = LOB.CHW, WT = 0.4, room = G.room;
  const roomE = { x0: room.x0 - WT, x1: room.x1 + WT, z0: room.z0 - WT, z1: room.z1 + WT };
  const dU = G.F.dirU, dF = G.F.dirFront;
  const faceOf = (dir) => (dir[0] > 0.5 ? 'x1' : dir[0] < -0.5 ? 'x0' : dir[1] > 0.5 ? 'z1' : 'z0');
  const pt = (u, w) => { const lx = G.u2l(u), lz = G.w2lz(w); return [G.F.wx(lx, lz), G.F.wz(lx, lz)]; };
  const GHW = G.HW || LOB.HW, cands = [[pt(GHW, 3.3), dU], [pt(-GHW, 3.3), [-dU[0], -dU[1]]], [pt(0, 0.3), dF]].map(([p, dir]) => ({ p, dir, edge: faceOf(dir) }));
  // targets: walls of the street rects (not corridors / rooms) and the concourse side walls
  const targets = [];
  for (const r of S.rects) {
    if (r.kind === 'corr' || r.kind === 'room') continue;
    for (const side of ['x0', 'x1', 'z0', 'z1']) {
      if (r.open && r.open[side]) continue;
      const alongX = side[0] === 'z', c = r[side], lo = alongX ? r.x0 : r.z0, hi = alongX ? r.x1 : r.z1;
      const nrm = side === 'x0' ? [-1, 0] : side === 'x1' ? [1, 0] : side === 'z0' ? [0, -1] : [0, 1];
      targets.push({ kind: 'rect', rect: r, side, alongX, nrm, cOut: c + (nrm[0] + nrm[1]) * WT, lo: lo + HW + 1.5, hi: hi - HW - 1.5, openings: (r.openings || []).filter((o) => o.edge === side) });
    }
  }
  for (const sg of S.concSides || [-1, 1]) {
    targets.push({ kind: 'conc', sg, alongX: true, nrm: [0, sg], cOut: S.cz + sg * 15.8, lo: S.cx - HL + HW + 3, hi: S.cx + HL - HW - 3, openings: S.sides.filter((q) => q.sg === sg).map((q) => ({ a: q.x0, b: q.x1 })) });
  }
  const clamp1 = (v, a, b) => Math.min(b, Math.max(a, v));
  let best = null;
  const tryPath = (cd, tg) => {
    const d0 = cd.dir, out = cd.edge, n = tg.nrm, fin = [-n[0], -n[1]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
    if (dot(d0, n) > 0.5) return;                                         // would start away from the wall
    const sx = out === 'x1' ? roomE.x1 : out === 'x0' ? roomE.x0 : cd.p[0], sz = out === 'z1' ? roomE.z1 : out === 'z0' ? roomE.z0 : cd.p[1];
    const okAlong = (q) => q >= tg.lo && q <= tg.hi && !tg.openings.some((o) => q + HW + 1 > o.a && q - HW - 1 < o.b);
    // distance from the start line to the wall along the final direction
    const toWallFrom = (px, pz) => (tg.alongX ? (tg.cOut - pz) * fin[1] : (tg.cOut - px) * fin[0]);
    const seg = (p0, p1) => (Math.abs(p0[0] - p1[0]) < 1e-6
      ? { x0: p0[0] - HW, x1: p0[0] + HW, z0: Math.min(p0[1], p1[1]), z1: Math.max(p0[1], p1[1]), ax: 'z' }
      : { x0: Math.min(p0[0], p1[0]), x1: Math.max(p0[0], p1[0]), z0: p0[1] - HW, z1: p0[1] + HW, ax: 'x' });
    /** build the rects of a polyline, test them against the blocks, keep the best; true when the path is free */
    const attempt = (pts, len) => {
      const rects = [];
      if (pts.length === 2) { const r = seg(pts[0], pts[1]); r.tdir = dirOf(pts[0], pts[1]); r.open = { [capEdge(pts[0], pts[1], true)]: true, [capEdge(pts[0], pts[1], false)]: true }; rects.push(r); }
      else {
        const d1 = dirOf(pts[0], pts[1]), e1 = [pts[1][0] + d1[0] * HW, pts[1][1] + d1[1] * HW];
        const r1 = seg(pts[0], e1); r1.tdir = d1; r1.open = { [capEdge(pts[0], e1, true)]: true };
        const r2 = seg(pts[1], pts[2]); r2.tdir = dirOf(pts[1], pts[2]); r2.open = { [capEdge(pts[1], pts[2], false)]: true };
        rects.push(r1, r2);
      }
      for (const r of rects) { r.kind = 'corr'; const f = footprint(r); const bk = blocks.find((b) => hit(f, b)); if (bk) { if (G.dbg) G.dbg.push({ cand: cd.edge, tg: tg.kind + ':' + (tg.rect ? tg.rect.id : tg.sg) + ':' + (tg.side || ''), seg: [r.x0, r.x1, r.z0, r.z1].map((v) => +v.toFixed(1)), blk: bk }); return false; } }
      const score = len + (pts.length > 2 ? 6 : 0);
      if (best && best.score <= score) return true;
      const last = pts[pts.length - 1], a = (tg.alongX ? last[0] : last[1]) - HW;
      best = { score, len, rects, roomOpen: { edge: out, a: out[0] === 'x' ? sz - HW : sx - HW, b: out[0] === 'x' ? sz + HW : sx + HW }, target: { kind: tg.kind, rect: tg.rect, side: tg.side, sg: tg.sg, a, b: a + 2 * HW } };
      return true;
    };
    if (dot(d0, fin) > 0.5) {                                              // head-on
      const q = tg.alongX ? sx : sz;
      if (!okAlong(q)) return;
      const len = toWallFrom(sx, sz); if (len < 0.3) return;
      attempt([[sx, sz], tg.alongX ? [sx, tg.cOut] : [tg.cOut, sz]], len);
    } else {                                                               // parallel: run along d0 to a free aperture coordinate (the nearest one whose corridor is free), then turn
      const sgn = tg.alongX ? Math.sign(d0[0]) : Math.sign(d0[1]), cur = tg.alongX ? sx : sz;
      for (let t = HW + 0.4; t < 70; t += 0.5) {
        const q = cur + sgn * t; if (!okAlong(q)) continue;
        const el = tg.alongX ? [q, sz] : [sx, q];
        const tw = toWallFrom(el[0], el[1]); if (tw < HW + 0.6) continue;
        if (attempt([[sx, sz], el, tg.alongX ? [q, tg.cOut] : [tg.cOut, q]], t + tw)) break;
      }
    }
  };
  for (const cd of cands) for (const tg of targets) tryPath(cd, tg);
  void clamp1;
  return best;
}
