// District MW 河西区 (westBank): lived-in old-town street life — breakfast stalls, mahjong tables, parked e-bikes and tricycles,
// styrofoam-box gardens, drying racks, clothes lines across the lanes, Earth-God shrine niches, old lamps, notice boards.
// Everything goes through kit.placeable + door / crosswalk clearance + own overlap grid; solid things register colliders.
import { makeAtlas, buildItems } from './mw/items.js';
import { buildBlocks } from './places.js';

const DOOR_CLEAR = 3.2;      // m of free space in front of any door
const TRI_BUDGET = 125000, HOT_P = 0.13, HOT = 0.75, COLD = 0.035;   // hot 'life street' segments are dense, the rest is sparse

export async function refine(kit) {
  const { THREE, ctx, plan, d, rng } = kit;
  const T0 = performance.now(), ph = {}, lap = (n) => { ph[n] = +(performance.now() - T0).toFixed(1); };
  const K = buildItems(THREE), CELL = plan.CELL, HALF = plan.HALF, lineRoad = kit.lineRoad;
  const rect = d.rect;

  // ---- doors near the district (positions may have been moved by the hollow modules) ----
  const doorGrid = new Map(), dk = (x, z) => Math.floor(x / 20) + ',' + Math.floor(z / 20);
  for (const o of plan.doors || []) {
    if (o.x < rect.minX - 10 || o.x > rect.maxX + 10 || o.z < rect.minZ - 10 || o.z > rect.maxZ + 10) continue;
    const k = dk(o.x, o.z); (doorGrid.get(k) || doorGrid.set(k, []).get(k)).push(o);
  }
  const nearDoor = (b) => {
    for (let x = b.minX - DOOR_CLEAR - 20; x <= b.maxX + DOOR_CLEAR + 20; x += 20) for (let z = b.minZ - DOOR_CLEAR - 20; z <= b.maxZ + DOOR_CLEAR + 20; z += 20)
      for (const o of doorGrid.get(dk(x, z)) || [])
        if (o.x > b.minX - DOOR_CLEAR && o.x < b.maxX + DOOR_CLEAR && o.z > b.minZ - DOOR_CLEAR && o.z < b.maxZ + DOOR_CLEAR) return true;
    return false;
  };
  // ---- own overlap grid (kit.placeable only sees colliders that are already committed) ----
  const mine = new Map(), mk = (i, j) => i + ',' + j;
  const mineHit = (b, m = 0.3) => {
    for (let i = Math.floor((b.minX - m) / 8); i <= Math.floor((b.maxX + m) / 8); i++) for (let j = Math.floor((b.minZ - m) / 8); j <= Math.floor((b.maxZ + m) / 8); j++)
      for (const q of mine.get(mk(i, j)) || []) if (b.maxX + m > q.minX && b.minX - m < q.maxX && b.maxZ + m > q.minZ && b.minZ - m < q.maxZ) return true;
    return false;
  };
  const mineAdd = (b) => { for (let i = Math.floor(b.minX / 8); i <= Math.floor(b.maxX / 8); i++) for (let j = Math.floor(b.minZ / 8); j <= Math.floor(b.maxZ / 8); j++) (mine.get(mk(i, j)) || mine.set(mk(i, j), []).get(mk(i, j))).push(b); };

  lap('setup');
  const inst = {}; for (const k in K) inst[k] = [];
  const glow = [];
  let triRun = 0;
  const toW = (cx, cz, ry, lx, lz) => [cx + lx * Math.cos(ry) + lz * Math.sin(ry), cz - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const aabb = (cx, cz, ry, [x0, x1, z0, z1]) => {
    const ps = [toW(cx, cz, ry, x0, z0), toW(cx, cz, ry, x1, z0), toW(cx, cz, ry, x0, z1), toW(cx, cz, ry, x1, z1)];
    return { minX: Math.min(...ps.map(p => p[0])), maxX: Math.max(...ps.map(p => p[0])), minZ: Math.min(...ps.map(p => p[1])), maxZ: Math.max(...ps.map(p => p[1])) };
  };
  // P6 (#55): keep old-town street props, collider AABBs, and clothes lines off new boulevards, ramps, and under low decks.
  const clearOfRoads = (x, z, r = 0.3, minClearY = 4.5) => {
    if (kit.onCarriageway(x, z, r)) return false;
    for (const s of kit.roadQuery.surfacesAt(x, z)) {
      const rd = plan.roads[s.roadId];
      if (rd && (rd.kind === 'boulevard' || rd.kind === 'ramp')) return false;
      if (s.structure !== 'grade' && s.y < minClearY) return false;
    }
    return true;
  };
  function tryPlace(kind, cx, cz, ry, y) {
    const k = K[kind], b = aabb(cx, cz, ry, k.fp);
    if (triRun + k.tri > TRI_BUDGET) return false;
    if (mineHit(b) || nearDoor(b)) return false;
    if (!kit.placeable(cx, cz, k.r)) return false;
    {
      if (!clearOfRoads(cx, cz, k.r)) return false;
      for (const px of [b.minX, b.maxX]) for (const pz of [b.minZ, b.maxZ]) if (!clearOfRoads(px, pz, 0.3)) return false;
      for (const [x0, x1, z0, z1] of k.cols) {
        const c = aabb(cx, cz, ry, [x0, x1, z0, z1]);
        for (const px of [c.minX, c.maxX]) for (const pz of [c.minZ, c.maxZ]) if (!clearOfRoads(px, pz, 0.3)) return false;
      }
    }
    for (const [lx, lz] of [[k.fp[0], k.fp[2]], [k.fp[1], k.fp[2]], [k.fp[0], k.fp[3]], [k.fp[1], k.fp[3]]]) { const [wx, wz] = toW(cx, cz, ry, lx, lz); if (!kit.placeable(wx, wz, 0.15)) return false; }
    mineAdd(b); triRun += k.tri + (k.glow.length * 80);
    const it = { x: cx, y, z: cz, ry }; if (k.tint) it.tint = k.tint[Math.floor(rng() * k.tint.length)];
    inst[kind].push(it);
    for (const [x0, x1, z0, z1, h] of k.cols) { const c = aabb(cx, cz, ry, [x0, x1, z0, z1]); kit.collider({ ...c, y0: 0, y1: h }); }
    for (const [gx, gy, gz] of k.glow) { const [wx, wz] = toW(cx, cz, ry, gx, gz); glow.push({ x: wx, y: y + gy, z: wz, s: k.gs || 1 }); }
    return true;
  }

  // ---- candidate (offset from road centre, minimum sidewalk) per kind; offset > hw = in-block ----
  const SPOTS = {
    stall: (hw, sw) => [hw + 0.85, ...(sw >= 4 ? [hw - 0.85] : [])],
    mahjong: (hw, sw) => [hw + 1.1, ...(sw >= 4 ? [hw - 1.1] : [])],
    trike: (hw, sw) => [hw + 0.75, ...(sw >= 4 ? [hw - 0.75] : [])],
    shrine: (hw, sw) => [hw + 0.65, ...(sw >= 4 ? [hw - 0.7] : [])],
    rack: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])],
    ebike: (hw) => [hw - 0.35, hw + 0.35],
    planter: (hw) => [hw + 0.3, hw - 0.3],
    lamp: (hw) => [hw - 0.3, hw + 0.3],
    board: (hw) => [hw - 0.3, hw + 0.3],
  };
  const WEIGHTS = {
    street: { planter: 0.26, ebike: 0.2, rack: 0.09, trike: 0.07, stall: 0.1, mahjong: 0.05, lamp: 0.06, board: 0.025 },
    avenue: { planter: 0.14, ebike: 0.16, rack: 0.06, trike: 0.06, stall: 0.2, mahjong: 0.1, lamp: 0.06, board: 0.03 },
    arterial: { planter: 0.06, ebike: 0.14, rack: 0.03, trike: 0.04, stall: 0.2, mahjong: 0.08, lamp: 0.05, board: 0.03 },
  };
  const pickKind = (w, dens) => {
    let r = rng(), s = 0;
    for (const k in w) { s += w[k] * dens; if (r < s) return k; }
    return null;
  };

  const i0 = Math.round((rect.minX + HALF) / CELL), i1 = Math.round((rect.maxX + HALF) / CELL);
  const j0 = Math.round((rect.minZ + HALF) / CELL), j1 = Math.round((rect.maxZ + HALF) / CELL);
  const crossHalf = (axis, idx) => lineRoad(axis, idx).width / 2;   // half right-of-way of the road along line idx

  const hotMemo = new Map(), hotList = [];
  const hotSeg = (axis, idx, s) => { const k = axis + idx + ':' + s; if (!hotMemo.has(k)) { const h = rng() < HOT_P; hotMemo.set(k, h); if (h) hotList.push([axis, idx, s]); } return hotMemo.get(k); };
  function walkLine(axis, idx, side) {          // axis 'z': N-S road at x = line idx; 'x': E-W road at z
    const lr = lineRoad(axis, idx), type = lr.type, hw = lr.width / 2, sw = lr.sidewalk, W = WEIGHTS[type], cross = axis === 'z' ? 'x' : 'z';
    const L = -HALF + idx * CELL, a0 = axis === 'z' ? j0 : i0, a1 = axis === 'z' ? j1 : i1;
    for (let s = a0; s < a1; s++) {
      const base = -HALF + s * CELL, lo = base + crossHalf(cross, s) + 7, hi = base + CELL - crossHalf(cross, s + 1) - 7;
      const hot = hotSeg(axis, idx, s), dens = hot ? HOT : COLD;
      let t = lo + rng() * 3;
      while (t < hi) {
        const kind = pickKind(W, dens);
        if (!kind) { t += 4 + rng() * 5; continue; }
        const k = K[kind], len = k.len;
        if (t + len > hi) break;
        const c = t + len / 2, ry = axis === 'z' ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0);
        let ok = false;
        for (const o of SPOTS[kind](hw, sw)) {
          const cx = axis === 'z' ? L + side * o : c, cz = axis === 'z' ? c : L + side * o;
          if (tryPlace(kind, cx, cz, ry, o <= hw ? 0.18 : 0.1)) { ok = true; break; }
        }
        t += ok ? len + 1.5 + rng() * 6 : 3.5 + rng() * 3;
      }
    }
  }
  // ---- Earth-God shrines: one beside some street corners ----
  for (let i = i0 + 1; i < i1; i++) for (let j = j0 + 1; j < j1; j++) {
    if (rng() > 0.3) continue;
    const X = -HALF + i * CELL, Z = -HALF + j * CELL, hx = crossHalf('z', i), hz = crossHalf('x', j);
    const sx = rng() < 0.5 ? -1 : 1, sz = rng() < 0.5 ? -1 : 1;
    // on the z-line (north-south road) side of the corner, 9 m from the junction centre
    const ry = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    for (let n = 0; n < 8; n++) {
      const t = Z + sz * (hz + 7 + n * 1.6 + rng() * 2);
      if (tryPlace('shrine', X + sx * (hx + 0.65), t, ry, 0.1) || (lineRoad('z', i).sidewalk >= 4 && tryPlace('shrine', X + sx * (hx - 0.7), t, ry, 0.18))) break;
    }
  }

  for (let i = i0 + 1; i < i1; i++) for (const sd of [-1, 1]) walkLine('z', i, sd);
  for (let j = j0 + 1; j < j1; j++) for (const sd of [-1, 1]) walkLine('x', j, sd);

  lap('walk');
  // ---- clothes lines across the lanes: two poles at the lane edges, line at ~5 m (no collision at line height) ----
  const tryLaundry = (axis, idx, t) => {
    const hw = lineRoad(axis, idx).width / 2, L = -HALF + idx * CELL, ry = axis === 'z' ? 0 : Math.PI / 2, e = hw + 0.2;
    const cx = axis === 'z' ? L : t, cz = axis === 'z' ? t : L;
    const ends = [-e, e].map(o => axis === 'z' ? [L + o, t] : [t, L + o]);
    const b = { minX: Math.min(ends[0][0], ends[1][0]) - 0.1, maxX: Math.max(ends[0][0], ends[1][0]) + 0.1, minZ: Math.min(ends[0][1], ends[1][1]) - 0.1, maxZ: Math.max(ends[0][1], ends[1][1]) + 0.1 };
    if (triRun + K.laundry.tri > TRI_BUDGET) return;
    {
      for (const f of [0, 0.25, 0.5, 0.75, 1]) {
        const px = ends[0][0] + (ends[1][0] - ends[0][0]) * f, pz = ends[0][1] + (ends[1][1] - ends[0][1]) * f;
        if (!clearOfRoads(px, pz, 0.5, 6.8)) return;
      }
    }
    for (const [x, z] of ends) { if (!kit.placeable(x, z, 0.3)) return; if (nearDoor({ minX: x - 0.1, maxX: x + 0.1, minZ: z - 0.1, maxZ: z + 0.1 })) return; if (mineHit({ minX: x, maxX: x, minZ: z, maxZ: z }, 0.4)) return; }
    for (const [x, z] of ends) { const q = { minX: x - 0.08, maxX: x + 0.08, minZ: z - 0.08, maxZ: z + 0.08 }; mineAdd(q); kit.collider({ ...q, y0: 0, y1: 6 }); }
    triRun += K.laundry.tri; inst.laundry.push({ x: cx, y: 0.1, z: cz, ry });
  };
  for (let i = i0 + 1; i < i1; i++) if (lineRoad('z', i).type === 'street') for (let s = j0; s < j1; s++) {
    const base = -HALF + s * CELL, hot = hotSeg('z', i, s);
    for (let t = base + 22; t < base + CELL - 20; t += 30 + rng() * 25) if (rng() < (hot ? 0.8 : 0.2)) tryLaundry('z', i, t);
  }
  for (let j = j0 + 1; j < j1; j++) if (lineRoad('x', j).type === 'street') for (let s = i0; s < i1; s++) {
    const base = -HALF + s * CELL, hot = hotSeg('x', j, s);
    for (let t = base + 22; t < base + CELL - 20; t += 30 + rng() * 25) if (rng() < (hot ? 0.8 : 0.2)) tryLaundry('x', j, t);
  }

  lap('laundry');
  // ---- meshes ----
  const tex = makeAtlas(THREE); lap('atlas');
  const mat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true });
  const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  let triTotal = 0, meshes = 0;
  const counts = {};
  for (const kind in K) {
    const items = inst[kind]; if (!items.length) continue;
    if (!K[kind].geo) { for (const it of items) ctx.assets.add('lampPark', it.x, it.y, it.z, { h: 3.9, ry: it.ry, solid: false }); counts[kind] = items.length; continue; }
    const m = kit.instanced(K[kind].geo, mat, items, { cast: !!K[kind].cast, receive: false });
    if (K[kind].tint) { const c = new THREE.Color(); items.forEach((it, i) => m.setColorAt(i, c.set(it.tint))); m.instanceColor.needsUpdate = true; }
    triTotal += tris(K[kind].geo) * items.length; meshes++; counts[kind] = items.length;
  }
  lap('mesh');
  // glow bulbs
  lap('inst');
  const gmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.72, 0.4), fog: false });
  const gm = glow.length ? kit.instanced(new THREE.IcosahedronGeometry(0.1, 1), gmat, glow, { cast: false }) : null;
  if (gm) { triTotal += 80 * glow.length; meshes++; }
  const nfApply = (c) => { const nf = c.nightFactor ?? 0; gmat.color.setRGB(1, 0.72, 0.4).multiplyScalar(nf * 1.7); if (gm) gm.visible = nf > 0.03; };
  ctx.onTimeChange?.(nfApply);
  lap('meshes');
  const stats = { ph, counts, tris: triTotal, glow: glow.length, meshes };
  stats.sample = { shrine: inst.shrine[0], laundry: inst.laundry[0], stall: inst.stall[0] };
  lap('end'); ctx.mwStats = stats;
  buildBlocks(kit, ['allotment', 'oldGreen', 'orchard', 'sports']);          // issue #128 M2: the lotless blocks become allotments / old-town greens / sports corners / orchards
}
