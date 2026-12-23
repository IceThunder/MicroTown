// =====================================================================
//  roadQuery - the ONE place that answers "what road surface is here?" (RFC 0001 B.6, AGENTS.md "道路数据 v2").
//  Pure functions, no three.js, Node-safe (plan/transit.js may use it).
//
//  Model: every plan.roads[i] is a straight chord segment a->b with width / carriageway / median, surface heights ya->yb
//  (optional `profile`), a `structure` ('grade' | 'bridge' | 'viaduct' | 'ramp') and optional one-way / lane counts.
//  Missing v2 fields are normalised to the legacy grid semantics, so the query works on any plan.
//
//  Conventions
//   - t = unit a->b, n = (-t.z, t.x) = the RIGHT-hand normal of the a->b heading (+X east, +Z south => east-heading: n = +Z).
//   - lat > 0 = right of a->b. s = metres along the segment from a.
//   - Segments are bucketed in a 40 m grid.
//
//   - roadsV2 bends: two chords of one chain (or the only two roads of a node) meet at an angle, which leaves a wedge on the outer side
//     that neither rectangle covers. surfacesAt / surfaceAt / groundY / gradeY / onCarriageway extend both chords to the bisector there,
//     the same mitre the renderers draw (roads/ribbon.js, roads/viaductPlan.js). The segment-true tests below stay plain rectangles.
//
//  Two compatibility modes for the "paving" queries (surfaceAt / surfacesAt / groundY / onCarriageway / touchesCarriageway):
//   - gridFallback (default ON while plan.roadsV2 is falsy): the legacy rule "every grid line is a road along its whole length"
//     is applied on top of the real segments (player collision / district kit treated dropped river-side segments as road).
//     This makes the answers identical to the old per-module formulas. roadsV2 turns it off, then only real segments count.
//   - clearOfCarriageway / clearRect / halfAlong / roadsInRect / nearestRoad / frame / laneCenter / frontage / approaches
//     are ALWAYS segment-true (that is what plan/transit.js and roads/transit/path.js roadInfo always used).
// =====================================================================

const B = 40;                       // bucket size (m)
const KEY = (i, j) => (i + 512) * 2048 + (j + 512);
/** metres a mitred end moves out at lateral offset lat; + 1 mm so a point exactly on the bisector belongs to a chord */
const reach = (lat, m) => (lat * m > 0 ? lat * m + 0.001 : 0);
/** split queries: same-structure surfaces further apart than this (one player / car step) stay separate */
const SPLIT_DY = 0.6;
const RANK = { carriageway: 0, median: 0, sidewalk: 1 };

/** legacy grid rule (cityPlan roadTypeForIndex). Kept here only for gridFallback; removed with the fallback at P7. */
const gridTypeFor = (i) => (i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street');

const memo = new WeakMap();
/** cached roadQuery for a plan (default options). Node callers use this; main.js builds ctx.roadQuery with createRoadQuery. */
export function getRoadQuery(plan) {
  let q = memo.get(plan);
  if (!q) memo.set(plan, q = createRoadQuery(plan));
  return q;
}

/**
 * @param plan  generatePlan() result
 * @param opts  { terrainHeight?: (x,z)=>y   needed only by groundY,
 *                drivingSide?: () => 'right'|'left'   read lazily by laneCenter (default 'right'; never hard-code in callers),
 *                gridFallback?: boolean (default !plan.roadsV2) }
 */
export function createRoadQuery(plan, opts = {}) {
  const L = plan.LEVELS, HALF = plan.HALF, CELL = plan.CELL, NC = plan.N_CELLS, RT = plan.ROAD_TYPES;
  const gridFallback = opts.gridFallback ?? !plan.roadsV2;
  const drivingSide = opts.drivingSide || (() => 'right');
  const terrainHeight = opts.terrainHeight || null;
  const KERB = L.sidewalk - L.road;

  // ---------------- normalised segments ----------------
  const segs = new Array(plan.roads.length);
  const buckets = new Map();
  let maxCw = 0;
  for (const r of plan.roads) {
    const ax = r.a.x, az = r.a.z, bx = r.b.x, bz = r.b.z;
    const len = Math.hypot(bx - ax, bz - az);
    const tx = r.dir ? r.dir.x : (bx - ax) / len, tz = r.dir ? r.dir.z : (bz - az) / len;
    const structure = r.structure || (r.isBridge ? 'bridge' : 'grade');
    const yDef = structure === 'grade' ? L.road : L.bridgeDeck;
    const lanes = r.lanes ?? 2;
    const g = {
      id: r.id, r, ax, az, bx, bz, len, tx, tz, nx: -tz, nz: tx,
      hw: r.width / 2, cw: r.carriageway / 2, mw: (r.median || 0) / 2,
      ya: r.ya ?? yDef, yb: r.yb ?? yDef, profile: r.profile || null, structure,
      oneway: r.oneway ? 1 : 0, lanesF: r.lanesF ?? lanes / 2, lanesB: r.lanesB ?? lanes / 2,
      aligned: tx === 0 || tz === 0,
      ma: 0, mb: 0,          // mitre at a / b: the end moves out by max(0, lat * m) metres (roadsV2 bends)
    };
    segs[r.id] = g;
    if (g.cw > maxCw) maxCw = g.cw;
  }
  if (plan.roadsV2) for (const g of segs) { g.ma = mitre(g, g.r.from, -1); g.mb = mitre(g, g.r.to, 1); }
  for (const g of segs) {
    // register in every bucket touched by the centre-line AABB padded by half width (a mitred corner is up to hypot(1, m) half widths away)
    const { ax, az, bx, bz } = g, pad = g.hw * Math.hypot(1, Math.max(Math.abs(g.ma), Math.abs(g.mb)));
    const x0 = Math.min(ax, bx) - pad, x1 = Math.max(ax, bx) + pad, z0 = Math.min(az, bz) - pad, z1 = Math.max(az, bz) + pad;
    for (let i = Math.floor(x0 / B); i <= Math.floor(x1 / B); i++)
      for (let j = Math.floor(z0 / B); j <= Math.floor(z1 / B); j++) {
        const k = KEY(i, j); let a = buckets.get(k); if (!a) buckets.set(k, a = []); a.push(g);
      }
  }
  /** signed tan(half bend angle) towards the road that continues g at a node (end -1 = a, 1 = b): lat * m > 0 on the outer side. 0 = plain end */
  function mitre(g, nodeId, end) {
    const ids = plan.intersections[nodeId].roads, ox = g.tx * end, oz = g.tz * end;   // heading out of g through the node
    let m = 0, best = 0.45;                                                           // sharper than ~63 deg is a corner, not a bend
    for (const id of ids) {
      const h = segs[id];
      if (h === g || !(ids.length === 2 || (g.r.chainId != null && h.r.chainId === g.r.chainId))) continue;
      const k = h.r.from === nodeId ? 1 : -1, hx = h.tx * k, hz = h.tz * k, cos = ox * hx + oz * hz;
      if (cos > best) { best = cos; m = -(g.nx * hx + g.nz * hz) / (1 + cos); }
    }
    return Math.abs(m) < 1e-6 ? 0 : m;
  }
  const deckSquares = gridFallback ? plan.intersections.filter(n => n.inWater) : [];   // legacy bridge deck squares (collision.js bridgeRects)

  const cellsOf = (x0, x1, z0, z1, fn) => {
    for (let i = Math.floor(x0 / B); i <= Math.floor(x1 / B); i++)
      for (let j = Math.floor(z0 / B); j <= Math.floor(z1 / B); j++) { const a = buckets.get(KEY(i, j)); if (a) fn(a); }
  };

  // ---------------- per-segment geometry ----------------
  const yAt = (g, s) => {
    if (g.profile && g.profile.length) {
      const p = g.profile;
      if (s <= p[0].s) return p[0].y;
      for (let k = 1; k < p.length; k++) if (s <= p[k].s) return p[k - 1].y + (p[k].y - p[k - 1].y) * (s - p[k - 1].s) / ((p[k].s - p[k - 1].s) || 1);
      return p[p.length - 1].y;
    }
    if (g.ya === g.yb) return g.ya;
    return g.ya + (g.yb - g.ya) * Math.max(0, Math.min(1, s / g.len));
  };
  const surfaceY = (g, type, s) => {
    const y = yAt(g, s);
    if (type !== 'sidewalk' || g.structure !== 'grade') return y;
    return y === L.road ? L.sidewalk : y + KERB;
  };
  /** distance from (x,z) to the segment's carriageway rectangle (0 inside) */
  const distCw = (g, x, z) => {
    const dx = x - g.ax, dz = z - g.az, s = dx * g.tx + dz * g.tz, lat = dx * g.nx + dz * g.nz;
    return Math.hypot(Math.max(-s, 0, s - g.len), Math.max(Math.abs(lat) - g.cw, 0));
  };

  // ---------------- legacy grid formulas (gridFallback) ----------------
  /** {type, lat} of the paved grid at (x,z) or null. Same maths as player/collision.js groundY / districts/kit.js. */
  function gridHit(x, z) {
    let best = Infinity, lat = 0;
    const ii = Math.round((x + HALF) / CELL), jj = Math.round((z + HALF) / CELL);
    if (ii >= 0 && ii <= NC) {
      const d = Math.abs(x - (-HALF + ii * CELL)), s = RT[gridTypeFor(ii)];
      if (d <= s.carriageway / 2) { best = L.road; lat = d; } else if (d <= s.width / 2) { best = L.sidewalk; lat = d; }
    }
    if (jj >= 0 && jj <= NC) {
      const d = Math.abs(z - (-HALF + jj * CELL)), s = RT[gridTypeFor(jj)];
      const h = d <= s.carriageway / 2 ? L.road : d <= s.width / 2 ? L.sidewalk : Infinity;
      if (h < best) { best = h; lat = d; }
    }
    return best === Infinity ? null : { type: best === L.road ? 'carriageway' : 'sidewalk', lat };
  }
  const gridStripsTouch = (lo, hi, m, scale) => {   // is [lo,hi] within carriageway+m of any grid line? (colliders.js touchesRoad rule)
    const i0 = Math.max(0, Math.floor((lo - scale + HALF) / CELL)), i1 = Math.min(NC, Math.ceil((hi + scale + HALF) / CELL));
    for (let i = i0; i <= i1; i++) {
      const c = -HALF + i * CELL, h = RT[gridTypeFor(i)].carriageway / 2 + m;
      if (c + h > lo && c - h < hi) return true;
    }
    return false;
  };

  // ---------------- surfaces ----------------
  const layerOf = (structure, y, split) => (structure === 'grade' ? 0 : split ? structure + Math.round(y / 3) : 1 + Math.round(y / 3));
  /** every road surface at (x,z), one per vertical layer, highest first */
  //  (split: of two overlapping ramps within one step of each other the upper one is what is drawn and stood on)
  function surfacesAt(x, z, split = false) {   // split: keep a ramp / slip road and the deck it merges into as separate surfaces (player walking)
    let out = null;
    const add = (type, y, roadId, s, lat, structure) => {
      const lay = layerOf(structure, y, split);
      if (!out) out = [];
      for (const o of out) {
        if (o._l !== lay || (split && Math.abs(o.y - y) > SPLIT_DY)) continue;   // split: two ramps crossing at different heights are both real
        if (RANK[type] < RANK[o.type] || (RANK[type] === RANK[o.type] && (split ? y > o.y : y < o.y))) { o.type = type; o.y = y; o.roadId = roadId; o.s = s; o.lat = lat; o.structure = structure; }
        return;
      }
      out.push({ type, y, roadId, s, lat, structure, _l: lay });
    };
    const a = buckets.get(KEY(Math.floor(x / B), Math.floor(z / B)));
    if (a) for (const g of a) {
      const dx = x - g.ax, dz = z - g.az, s = dx * g.tx + dz * g.tz;
      const lat = dx * g.nx + dz * g.nz, al = Math.abs(lat);
      if (al > g.hw || s < -reach(lat, g.ma) || s > g.len + reach(lat, g.mb)) continue;
      const type = al <= g.cw ? (g.mw > 0 && al <= g.mw ? 'median' : 'carriageway') : 'sidewalk';
      add(type, surfaceY(g, type, s), g.id, Math.max(0, Math.min(g.len, s)), lat, g.structure);
    }
    if (gridFallback) {
      const h = gridHit(x, z);
      if (h) add(h.type, h.type === 'carriageway' ? L.road : L.sidewalk, -1, 0, h.lat, 'grade');
      for (const n of deckSquares) if (x >= n.x - 17 && x <= n.x + 17 && z >= n.z - 17 && z <= n.z + 17) { add(h ? h.type : 'sidewalk', L.bridgeDeck, -1, 0, 0, 'bridge'); break; }
    }
    if (!out) return [];
    if (out.length > 1) out.sort((p, q) => q.y - p.y);
    for (const o of out) delete o._l;
    return out;
  }
  /** highest surface not above yHint + 0.6 (a player under a bridge gets the road below, on the deck gets the deck). null = no road here. */
  function surfaceAt(x, z, yHint = Infinity, split = false) {
    const all = surfacesAt(x, z, split), lim = yHint + 0.6;
    for (const o of all) if (o.y <= lim) return o;
    return null;
  }
  /** paving level ignoring bridges and terrain (hollow/city/undergroundLayout lvl rule): road 0.06 / sidewalk 0.18 / ground 0 */
  function gradeY(x, z) {
    for (const o of surfacesAt(x, z)) if (o.structure === 'grade') return o.y;
    return L.ground;
  }
  /** terrain + road + bridge level (no buildings): drop-in for player/collision.js groundY minus the ctx overrides / hollow holes */
  function groundY(x, z, yHint = Infinity, split = false) {
    const s = surfaceAt(x, z, yHint, split);
    if (s && s.structure !== 'grade') return s.y;               // decks stay walkable over water
    const t = terrainHeight ? terrainHeight(x, z) : 0;
    if (t < -0.05) return t;                                    // river channel / lake basin
    return s ? s.y : L.ground;
  }

  // ---------------- carriageway tests ----------------
  /** is there carriageway (asphalt, incl. median) within m metres of (x,z)? Drop-in for districts/kit.js onCarriageway (pass m = 0.5). */
  function onCarriageway(x, z, m = 0, yHint = Infinity) {
    const lim = yHint + 0.6;
    let hit = false;
    cellsOf(x - m, x + m, z - m, z + m, (a) => {
      if (hit) return;
      for (const g of a) {
        const dx = x - g.ax, dz = z - g.az, s = dx * g.tx + dz * g.tz, lat = dx * g.nx + dz * g.nz;
        if (Math.abs(lat) > g.cw + m || s < -m - reach(lat, g.ma) || s > g.len + m + reach(lat, g.mb)) continue;
        if (lim !== Infinity && yAt(g, Math.max(0, Math.min(g.len, s))) > lim) continue;
        hit = true; return;
      }
    });
    if (hit) return true;
    if (gridFallback) {
      const ii = Math.round((x + HALF) / CELL), jj = Math.round((z + HALF) / CELL);
      if (ii >= 0 && ii <= NC && Math.abs(x - (-HALF + ii * CELL)) <= RT[gridTypeFor(ii)].carriageway / 2 + m) return true;
      if (jj >= 0 && jj <= NC && Math.abs(z - (-HALF + jj * CELL)) <= RT[gridTypeFor(jj)].carriageway / 2 + m) return true;
    }
    return false;
  }
  /** segment-true: no carriageway within m metres of the point (roadInfo.clear semantics) */
  function clearOfCarriageway(x, z, m) {
    let ok = true;
    cellsOf(x - m, x + m, z - m, z + m, (a) => { if (ok) for (const g of a) if (distCw(g, x, z) < m) { ok = false; return; } });
    return ok;
  }
  /** does the carriageway rectangle of g (inflated by m) overlap the AABB? strict inequalities (touching = no) */
  function overlapsRect(g, half, x0, x1, z0, z1, m) {
    if (g.aligned) {
      const sx0 = Math.min(g.ax, g.bx), sx1 = Math.max(g.ax, g.bx), sz0 = Math.min(g.az, g.bz), sz1 = Math.max(g.az, g.bz);
      const ex = g.tx === 0 ? half : 0, ez = g.tz === 0 ? half : 0;
      return sx0 - ex < x1 + m && sx1 + ex > x0 - m && sz0 - ez < z1 + m && sz1 + ez > z0 - m;
    }
    // oriented segment vs AABB (SAT on x, z, t, n), box inflated by m
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2 + m, hz = (z1 - z0) / 2 + m;
    const mx = (g.ax + g.bx) / 2, mz = (g.az + g.bz) / 2, hl = g.len / 2;
    const dx = mx - cx, dz = mz - cz;
    const ex = Math.abs(g.tx) * hl + Math.abs(g.nx) * half, ez = Math.abs(g.tz) * hl + Math.abs(g.nz) * half;
    if (Math.abs(dx) >= hx + ex || Math.abs(dz) >= hz + ez) return false;
    const rt = Math.abs(g.tx) * hx + Math.abs(g.tz) * hz, rn = Math.abs(g.nx) * hx + Math.abs(g.nz) * hz;
    return Math.abs(dx * g.tx + dz * g.tz) < hl + rt && Math.abs(dx * g.nx + dz * g.nz) < half + rn;
  }
  /** segment-true: no carriageway within m of the AABB (roadInfo.clearRect semantics) */
  function clearRect(x0, x1, z0, z1, m = 0) {
    let ok = true;
    cellsOf(x0 - m, x1 + m, z0 - m, z1 + m, (a) => { if (ok) for (const g of a) if (overlapsRect(g, g.cw, x0, x1, z0, z1, m)) { ok = false; return; } });
    return ok;
  }
  /** does the AABB touch carriageway (+m)? Drop-in for core/colliders.js touchesRoad (pass m = 0.3). Honours gridFallback. */
  function touchesCarriageway(x0, x1, z0, z1, m = 0) {
    if (gridFallback && (gridStripsTouch(x0, x1, m, 12) || gridStripsTouch(z0, z1, m, 12))) return true;
    return !clearRect(x0, x1, z0, z1, m);
  }
  /** half carriageway width of the road the heading (tx,tz) runs ALONG at (x,z); 0 on none / inside an intersection (roadInfo.half) */
  function halfAlong(x, z, tx, tz) {
    let best = 0;
    cellsOf(x - 1, x + 1, z - 1, z + 1, (a) => {
      for (const g of a) {
        if (distCw(g, x, z) >= 1) continue;
        if (Math.abs(tx * g.tx + tz * g.tz) > 0.7 && g.cw > best) best = g.cw;
      }
    });
    return best;
  }

  // ---------------- lookup / geometry ----------------
  function nearestRoad(x, z, o = {}) {
    const maxDist = o.maxDist ?? 20, filter = o.filter;
    let best = null;
    cellsOf(x - maxDist, x + maxDist, z - maxDist, z + maxDist, (a) => {
      for (const g of a) {
        if (filter && !filter(g.r)) continue;
        const dx = x - g.ax, dz = z - g.az, s = dx * g.tx + dz * g.tz, sc = Math.max(0, Math.min(g.len, s));
        const lat = dx * g.nx + dz * g.nz, dist = Math.hypot(s - sc, lat);
        if (dist <= maxDist && (!best || dist < best.dist || (dist === best.dist && g.id < best.roadId))) best = { roadId: g.id, s: sc, lat, dist };
      }
    });
    return best;
  }
  /** pose on a segment: position, surface height (profile aware), unit tangent a->b and right-hand normal */
  function frame(roadId, s) {
    const g = segs[roadId], u = Math.max(0, Math.min(g.len, s));
    return { x: g.ax + g.tx * u, y: yAt(g, u), z: g.az + g.tz * u, tx: g.tx, tz: g.tz, nx: g.nx, nz: g.nz };
  }
  /**
   * centre of a lane. dir = +1 (travelling a->b) or -1 (b->a); lane 0 = innermost (next to the median / centre line,
   * for one-way roads: the lane next to the left edge); drivingSide() decides which half the traffic keeps to.
   * Same offsets as traffic.js laneOff for median = 0: (lane + 0.5) * carriageway / lanes.
   */
  function laneCenter(roadId, dir, lane, s) {
    const g = segs[roadId], f = frame(roadId, s), along = dir >= 0 ? 1 : -1;
    const oneWay = g.oneway || g.lanesF === 0 || g.lanesB === 0;
    let lat;     // offset along the a->b right normal n
    if (oneWay) {
      const n = Math.max(1, g.lanesF || g.lanesB), w = (g.cw * 2) / n;
      lat = along * (-g.cw + (lane + 0.5) * w);                 // travel-frame: from the left edge towards the right
    } else {
      const w = (g.cw * 2 - g.mw * 2) / (g.lanesF + g.lanesB);
      lat = along * (drivingSide() === 'left' ? -1 : 1) * (g.mw + (lane + 0.5) * w);
    }
    return { x: f.x + f.nx * lat, y: f.y, z: f.z + f.nz * lat, tx: f.tx * along, tz: f.tz * along };
  }
  /** road along one side of a block: replaces frontage/compound.js roadClass(plan, b, side). Segment-true, grid-rule fallback if the segment was dropped. */
  function frontage(block, side) {
    const horiz = side === 'north' || side === 'south';       // the road runs along x
    const line = side === 'west' ? block.i : side === 'east' ? block.i + 1 : side === 'north' ? block.j : block.j + 1;
    const px = side === 'west' ? block.minX - 1 : side === 'east' ? block.maxX + 1 : block.cx;
    const pz = side === 'north' ? block.minZ - 1 : side === 'south' ? block.maxZ + 1 : block.cz;
    let best = null;
    const a = buckets.get(KEY(Math.floor(px / B), Math.floor(pz / B)));
    if (a) for (const g of a) {
      if (Math.abs(horiz ? g.tx : g.tz) < 0.7) continue;
      const dx = px - g.ax, dz = pz - g.az, s = dx * g.tx + dz * g.tz;
      if (s < 0 || s > g.len || Math.abs(dx * g.nx + dz * g.nz) > g.hw) continue;
      if (!best || g.id < best.id) best = g;
    }
    if (best) { const r = best.r; return { roadId: r.id, type: r.type, width: r.width, carriageway: r.carriageway, sidewalk: r.sidewalk }; }
    const t = RT[gridTypeFor(line)];
    return { roadId: -1, type: gridTypeFor(line), width: t.width, carriageway: t.carriageway, sidewalk: t.sidewalk };
  }
  function roadsInRect(x0, x1, z0, z1) {
    const ids = new Set();
    cellsOf(x0, x1, z0, z1, (a) => { for (const g of a) if (!ids.has(g.id) && overlapsRect(g, g.hw, x0, x1, z0, z1, 0)) ids.add(g.id); });
    return [...ids].sort((p, q) => p - q);
  }
  /**
   * legs of an intersection. heading = direction of travel of traffic ENTERING the node on that leg, dirIn = +1 if that is a->b;
   * arm = unit vector from the node out along the road; inbound = traffic can enter the node on this leg (false for the exit end of a one-way).
   */
  function approaches(ixId) {
    const out = [];
    for (const id of plan.intersections[ixId].roads) {
      const g = segs[id];
      if (g.r.to === ixId) out.push({ roadId: id, dirIn: 1, heading: { x: g.tx, z: g.tz }, arm: { x: -g.tx, z: -g.tz }, inbound: true });
      else out.push({ roadId: id, dirIn: -1, heading: { x: -g.tx, z: -g.tz }, arm: { x: g.tx, z: g.tz }, inbound: !g.oneway });
    }
    return out;
  }

  return {
    gridFallback, segs,
    surfaceAt, surfacesAt, gradeY, groundY,
    onCarriageway, clearOfCarriageway, clearRect, touchesCarriageway, halfAlong,
    nearestRoad, frame, laneCenter, frontage, roadsInRect, approaches,
  };
}
