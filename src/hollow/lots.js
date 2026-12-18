// Shared data for hollow shops (city-wide rollout): which lots are hollow, the shop-row frame and the per-shop layout.
// Used by buildings.js (plinth + raised mass + door placement), entrances.js, frontage/shops.js and hollow/city/shops.js.
//
// Frame of a shop row (world = O + i*d + t*u): d = depth measured inward from the OUTER facade plane, u = lateral position along
// the facade (viewer outside, looking at the building: +u is to his right). Every facing is a 90 degree rotation of the same local row.
export const HOLLOW_SAMPLE_BLOCK = 976;       // the first walk-in sample block (next to 南端駅); now an ordinary hollow-shop block
export const SHELL_TILE = 480;                // streamed shell tile size (m); buildings.js plinth tiles use the same grid (240 m gave +100 draw calls of plinths)
export const SHOP_TOP = 4.4;                  // top of the ground floor = base of the solid building mass above
export const shellTileKey = (x, z) => Math.floor(x / SHELL_TILE) + ',' + Math.floor(z / SHELL_TILE);

const EXCLUDE_LOTS = new Set([1442]);         // 南端駅 entrances sit on this lot: keeps its solid ground floor
let _map = null;

/** Map lotId -> shop doors (plan.doors type 'shop') of every generic lot that becomes a hollow shop row */
export function hollowShopLots(plan) {
  if (_map) return _map;
  const m = new Map(), bad = new Set();
  for (const d of plan.doors || []) if (d.kind === 'open' && d.type !== 'shop') bad.add(d.lotId);   // station / landmark entrances
  for (const d of plan.doors || []) {
    if (d.type !== 'shop') continue;
    const l = plan.lots[d.lotId];
    if (!l || l.id !== d.lotId || (l.use !== 'commercial' && l.use !== 'mixed') || l.supertall || l.height > 55 || l.height < SHOP_TOP + 3) continue;
    if (EXCLUDE_LOTS.has(l.id) || bad.has(l.id)) continue;
    (m.get(l.id) || m.set(l.id, []).get(l.id)).push(d);
  }
  return (_map = m);
}
export function isHollowShopLot(lotId) { return !!_map && _map.has(lotId); }

const DIR = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };
/** gf = world AABB of the ground-floor footprint {minX,maxX,minZ,maxZ}; frontage = facing of the street side */
export function shopFrame(gf, frontage) {
  const o = DIR[frontage] || DIR.south;                // outward unit vector
  const ix = -o[0], iz = -o[1];                        // inward
  let fr;
  if (frontage === 'north') fr = { ox: gf.maxX, oz: gf.minZ, tx: -1, tz: 0, W: gf.maxX - gf.minX, bd: gf.maxZ - gf.minZ };
  else if (frontage === 'east') fr = { ox: gf.maxX, oz: gf.maxZ, tx: 0, tz: -1, W: gf.maxZ - gf.minZ, bd: gf.maxX - gf.minX };
  else if (frontage === 'west') fr = { ox: gf.minX, oz: gf.minZ, tx: 0, tz: 1, W: gf.maxZ - gf.minZ, bd: gf.maxX - gf.minX };
  else fr = { ox: gf.minX, oz: gf.maxZ, tx: 1, tz: 0, W: gf.maxX - gf.minX, bd: gf.maxZ - gf.minZ };
  fr.ix = ix; fr.iz = iz; fr.facing = frontage in DIR ? frontage : 'south';
  return fr;
}
/** world position of local (d, u) */
export const frameXZ = (fr, d, u) => [fr.ox + fr.ix * d + fr.tx * u, fr.oz + fr.iz * d + fr.tz * u];

export const LANE_W = 3.0, LANE_D = 8.0;     // walk-in lane in front of a shop door (width, depth out from the facade)
/** door opening width for a shop of lateral width w (>= 2.4 m always) */
export const doorWidth = (w) => Math.max(Math.min(2.6, w - 0.8), Math.min(2.42, w - 0.4));
/** how far (m) the door centre may move from the shop centre */
export const doorSlack = (w) => Math.max(0, (w - 0.3 - doorWidth(w)) / 2 - 0.1);

/**
 * Shops of a row: doors sorted along the facade, building width split evenly. Each door moves to its shop's facade; the door
 * is shifted laterally (within the shop) so its 3 m lane misses the LRT viaduct piers (plan.transit.piers = [{x,z,r}], known at
 * layout time; colliders are not). If a shop is too narrow to dodge a pier it is MERGED with a neighbour (one room, both plan doors
 * open into it at the clear door position). Moves the plan door records. Returns {fr, W, bd, shops:[{k, door, doors, u0, u1, uc, w}]}.
 */
export function layoutShopRow(gf, frontage, doors, piers = []) {
  const fr = shopFrame(gf, frontage);
  const ds = doors.map(d => ({ d, u: (d.x - fr.ox) * fr.tx + (d.z - fr.oz) * fr.tz })).sort((a, b) => a.u - b.u);
  const n = ds.length, w = fr.W / n;
  let shops = ds.map((e, k) => ({ door: e.d, doors: [e.d], u0: k * w, u1: (k + 1) * w, uc: (k + 0.5) * w, w }));
  // piers near this row (world AABBs)
  const near = piers.filter(p => p.x > gf.minX - 12 && p.x < gf.maxX + 12 && p.z > gf.minZ - 12 && p.z < gf.maxZ + 12);
  const hit = (uc, lw) => {
    if (!near.length) return false;
    const [xa, za] = frameXZ(fr, 0, uc - lw / 2), [xb, zb] = frameXZ(fr, -LANE_D, uc + lw / 2);
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
    return near.some(p => p.x + p.r > x0 && p.x - p.r < x1 && p.z + p.r > z0 && p.z - p.r < z1);
  };
  const find = (s, lw) => {
    const lim = doorSlack(s.w);
    for (let o = 0; o <= lim + 1e-6; o += 0.1) for (const sg of o === 0 ? [1] : [1, -1]) if (!hit(s.uc + sg * o, lw)) return sg * o;
    return null;
  };
  if (near.length) {
    for (let k = 0; k < shops.length; k++) {
      const s = shops[k], o = find(s, LANE_W);
      if (o !== null) { s.uc += o; continue; }
      // merge with the right, else the left neighbour; the merged room needs a clear door position of its own
      let done = false;
      for (const [f, t] of [[k, k + 1], [k - 1, k], [k - 1, k + 1], [k, k + 2], [k - 2, k], [k - 2, k + 1], [k - 1, k + 2]]) {
        if (f < 0 || t >= shops.length) continue;
        const sub = shops.slice(f, t + 1);
        const m = { door: sub[0].door, doors: sub.flatMap(q => q.doors), u0: sub[0].u0, u1: sub[sub.length - 1].u1, uc: 0, w: 0 };
        m.w = m.u1 - m.u0; m.uc = (m.u0 + m.u1) / 2;
        const om = find(m, LANE_W);
        if (om !== null) { m.uc += om; shops.splice(f, t - f + 1, m); k = f; done = true; break; }
      }
      if (done) continue;
      const o2 = find(s, 1.4);                      // last resort: at least the door's own strip
      if (o2 !== null) s.uc += o2;
    }
  }
  shops.forEach((s, k) => { s.k = k; });
  for (const s of shops) placeDoor(fr, s);
  return { fr, W: fr.W, bd: fr.bd, shops };
}
export function placeDoor(fr, s) {
  const [x, z] = frameXZ(fr, 0.15, s.uc);
  for (const d of s.doors || [s.door]) { d.x = +x.toFixed(2); d.z = +z.toFixed(2); }
}

// ====================================================================================================================
//  Phase 2: hollow PUBLIC buildings (schools, libraries, ... see src/hollow/city/public.js).
//  Pure data (Node-safe): which landmark lots become hollow, the footprint of the walk-in building on the lot, the door.
//  The VolumeBuilder (src/interior/open/builder.js) of the kind decides the interior; its (W, D) footprint is OURS: the building
//  is a W x D rectangle (envelope W-1 x D-1, walls 0.5 m) at the back of the lot, the rest of the lot stays grounds.
//  Frames. lot-local = landmark frame (Kit.setFrame: world = lot + R(rot)*(x,z), +z = the lot's front / street side, rot from the
//  facing). builder-local = lot-local shifted by (0, zc). world = (cx + lx*cs + lz*sn, cz - lx*sn + lz*cs).
// ====================================================================================================================
export const FRONT_ROT = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
export const PUBLIC_YB = 0.2;                       // world y of the ground-floor top (above the lot pad 0.14 / sidewalk 0.18)
/**
 * Per hollow kind. W, D builder footprint; H, levels storey clear height / number of storeys (must equal the builder's: the adapter checks);
 * face = landmark facade material kind ('A'|'B'|'C'), uvOther = a plain unlit pixel of that atlas for the non-facade faces of a wall box;
 * wall/roof = exterior colours; backMargin = gap between the lot's back edge and the building's back face.
 */
/** hub station hall: opening in the ground slab (builder-local x across, z depth, +z = entrance side) for the stair + escalator pair down to the S36 street
 *  (descent towards -z, 32 treads of 0.3 m from zTop = 14.2 to 4.6, 33 risers of 0.1879 m from y 0.2 to the street floor y -6). */
export const HUB_HOLE = { x0: -1.6, x1: 4.1, z0: 4.3, z1: 14.3 };
export const publicKey = (lot, lm) => (lot.use === 'trainStation' ? 'trainStation:' + ((lm && lm.role) || 'hub') : lot.use);
export const PUBLIC_KINDS = {
  schoolElementary: { W: 76, D: 46, H: 4.2, levels: 2, face: 'B', uvOther: [0.1, 0.539], wall: 0xf6f3ea, roof: 0x8d9094, floorHex: 0xc9c2ae, ceilHex: 0xf1efe8, backMargin: 5, gate: 5 },
  schoolJunior:     { W: 76, D: 46, H: 4.2, levels: 2, face: 'B', uvOther: [0.1, 0.539], wall: 0xf0ece0, roof: 0x8d9094, floorHex: 0xc9c2ae, ceilHex: 0xf1efe8, backMargin: 5, gate: 5 },
  schoolHigh:       { W: 76, D: 46, H: 4.2, levels: 2, face: 'B', uvOther: [0.1, 0.539], wall: 0xe6e8ee, roof: 0x7d8388, floorHex: 0xc9c2ae, ceilHex: 0xf1efe8, backMargin: 5, gate: 5 },
  library:          { W: 64, D: 46, H: 4.6, levels: 2, face: 'C', uvOther: [0.254, 0.805], wall: 0xdce6ec, roof: 0x9a7a55, floorHex: 0xc8baa2, ceilHex: 0xf1efe8, backMargin: 8, gate: 5 },
  // phase 2b. extra = solid (closed) storeys above the walkable ones, same pitch: the builder has 1-2 walkable levels, the old landmark was taller
  hospital:         { W: 76, D: 58, H: 4.6, levels: 1, extra: 3, face: 'H', uvOther: [0.1, 0.539], wall: 0xf6f6f4, roof: 0x8e9296, floorHex: 0xd6dcdc, ceilHex: 0xf1efe8, backMargin: 8, gate: 5 },
  museum:           { W: 66, D: 54, H: 5.0, levels: 2, face: 'C', uvOther: [0.254, 0.805], wall: 0xcfd6dc, roof: 0x6a6e72, floorHex: 0xd4cfc4, ceilHex: 0xf1efe8, backMargin: 8, gate: 5 },
  university:       { W: 84, D: 58, H: 5.0, levels: 2, face: 'A', uvOther: [0.1, 0.45], wall: 0xb9856a, roof: 0x6a5a50, floorHex: 0xc9c5ba, ceilHex: 0xf1efe8, backMargin: 6, gate: 5 },
  shoppingMall:     { W: 86, D: 52, H: 5.2, levels: 2, face: 'C', uvOther: [0.254, 0.805], wall: 0xe8eef2, roof: 0xc8c8c4, floorHex: 0xe0dcd2, ceilHex: 0xf1efe8, backMargin: 4, gate: 5 },
  departmentStore:  { W: 44, D: 42, H: 4.8, levels: 2, extra: 4, face: 'B', uvOther: [0.1, 0.539], wall: 0xe9dfd0, roof: 0x8c9094, floorHex: 0xd8d0c4, ceilHex: 0xf1efe8, backMargin: 3, gate: 5 },
  communityHall:    { W: 58, D: 34, H: 4.8, levels: 1, extra: 1, face: 'H', uvOther: [0.1, 0.539], wall: 0xf4f2ec, roof: 0x8d9094, floorHex: 0xc9c0ac, ceilHex: 0xf1efe8, backMargin: 10, gate: 5 },
  // 'trainStation' lots are keyed by landmark.role: 'hub' (中央站: stair + escalator down into the S36 underground street) / 'coach' (客运站: ticket hall, bus bays behind)
  'trainStation:hub':   { W: 60, D: 50, H: 4.6, levels: 2, extra: 1, face: 'C', uvOther: [0.254, 0.805], wall: 0xe4e9ec, roof: 0xa0a4a8, floorHex: 0xd0cdc4, ceilHex: 0xf1efe8, backMargin: 14, gate: 12,
    floorHole: HUB_HOLE },
  'trainStation:coach': { W: 56, D: 38, H: 5.0, levels: 1, face: 'C', uvOther: [0.254, 0.805], wall: 0xe8e4da, roof: 0x8d9094, floorHex: 0xd0cdc4, ceilHex: 0xf1efe8, frontMargin: 12, gate: 8, backGate: 12 },
  parkHouse:        { W: 50, D: 46, H: 9, levels: 1, roofGlass: true, face: 'C', uvOther: [0.254, 0.805], wall: 0xdfeaec, roof: 0xa9cbd6, floorHex: 0xb9c7a6, ceilHex: 0xf1efe8, backMargin: 8, gate: 5 },
};
export const publicStorey = (c) => c.H + 0.3;       // level pitch S
export const publicTotalH = (c) => (c.levels + (c.extra || 0)) * publicStorey(c);   // top of the building above the ground floor (walkable levels + solid extra storeys)

let _pub = null;
/** Map lotId -> layout for every landmark lot that becomes a hollow public building. Moves the lot's plan door to the building's entrance. */
export function hollowPublicLots(plan) {
  if (_pub) return _pub;
  const m = new Map();
  if (typeof location !== 'undefined' && /[?&]nopub\b/.test(location.search)) return (_pub = m);   // A/B switch for perf comparisons: ?nopub keeps the old solid public buildings
  for (const lot of plan.lots) {
    const lm = plan.landmarks[lot.landmarkId] || {};
    const key = publicKey(lot, lm), c = PUBLIC_KINDS[key];
    if (!c) continue;
    const face = lm.faces || lot.frontage || 'south';
    const rot = FRONT_ROT[face] ?? 0, cs = Math.round(Math.cos(rot)), sn = Math.round(Math.sin(rot));   // exact 0 / +-1 (rot is a multiple of 90 degrees)
    const swap = Math.abs(sn) > 0.5, lw = swap ? lot.d : lot.w, ld = swap ? lot.w : lot.d;
    const backMargin = c.frontMargin != null ? ld - c.D - c.frontMargin : c.backMargin;
    const zc = -ld / 2 + backMargin + c.D / 2 - 0.5;        // builder centre in lot-local z
    const zf = zc + c.D / 2 - 0.5, zbk = zc - c.D / 2 + 0.5;  // outer front / back face
    const toWorld = (lx, lz) => [lot.x + lx * cs + lz * sn, lot.z - lx * sn + lz * cs];
    const hx = (c.W - 1) / 2, hz = (c.D - 1) / 2;
    const pts = [toWorld(-hx, zc - hz), toWorld(hx, zc - hz), toWorld(hx, zc + hz), toWorld(-hx, zc + hz)];
    const H = { lot, use: lot.use, key, role: lm.role || null, cfg: c, face, rot, cs, sn, lw, ld, zc, zf, zbk, S: publicStorey(c), Htot: publicTotalH(c), Hw: c.levels * publicStorey(c), yb: PUBLIC_YB, toWorld,
      tile: shellTileKey(lot.x, lot.z), center: toWorld(0, zc), bounds: { minX: Math.min(...pts.map(p => p[0])), maxX: Math.max(...pts.map(p => p[0])), minZ: Math.min(...pts.map(p => p[1])), maxZ: Math.max(...pts.map(p => p[1])), y0: -0.3, y1: publicTotalH(c) + PUBLIC_YB + 1 },
      doors: [] };
    const [dx, dz] = toWorld(0, zf);
    for (const d of plan.doors || []) if (d.lotId === lot.id && d.kind === 'open') { d.x = +dx.toFixed(2); d.z = +dz.toFixed(2); H.doors.push(d); }
    m.set(lot.id, H);
  }
  return (_pub = m);
}
export const isHollowPublicLot = (plan, lotId) => hollowPublicLots(plan).has(lotId);
/** is this plan door the entrance of a hollow public building (open doorway: no E prompt, no scene cut, no door prop)? */
export const isHollowPublicDoor = (plan, d) => !!d && d.kind === 'open' && hollowPublicLots(plan).has(d.lotId);

/** Hub (中央站) -> S36 underground street. World rects of the stair + escalator pair that descends from the hall floor into the street z-leg (x 60.4..72.4, floor -6):
 *   hole  = the opening in the hall's ground slab. The street's roof slab / ceiling (and anything hung from it) must be OPEN over it: skip the roof slab there and add
 *           no wall (the terrain hole already exists). The stair block itself (treads, cheeks, a solid core) fills x 63.4..69.1 of the street from the floor up.
 *   clear = the whole street width over the descent run (+4 m landing north of the stair foot): no shop units / pillars / furniture / exits there, so that two 3 m side
 *           walkways (x 60.4..63.4 and 69.1..72.4) pass the stair block and the street stays continuous.
 *  null if there is no hub. */
export function hubOpening(plan) {
  for (const h of hollowPublicLots(plan).values()) {
    if (h.key !== 'trainStation:hub') continue;
    const q = h.cfg.floorHole;
    const [ax, az] = [h.center[0] + q.x0 * h.cs + q.z0 * h.sn, h.center[1] - q.x0 * h.sn + q.z0 * h.cs], [bx, bz] = [h.center[0] + q.x1 * h.cs + q.z1 * h.sn, h.center[1] - q.x1 * h.sn + q.z1 * h.cs];
    const hole = { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
    return { lotId: h.lot.id, hole, clear: { x0: hole.x0 - 3.0, x1: hole.x1 + 3.3, z0: hole.z0 - 4, z1: hole.z1 }, topY: h.yb, floorY: -6, facing: h.face,
      note: 'the descent runs from the hall floor (y 0.2) at the south end of the hole (z1) to the street floor (y -6) at its north end (z0 + 0.3)' };
  }
  return null;
}
