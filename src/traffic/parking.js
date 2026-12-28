// =====================================================================
//  Parking sites + city gateways (pure data, Node-safe, no three.js).
//
//  A *site* is anything a car can be parked at, with LOCAL state only (capacity, occupancy, reserved entries, queue):
//    kind HOME   residential block car parks (garages / carports), one per residential block, entrance on its quietest street
//    kind WORK   basement / podium car parks of cbd, commercial, industrial and civic blocks (capacity from floor area)
//    kind PUBLIC the plan's social car parks: parking_surface (painted bays are modelled and drawn) and parking_garage
//  Every site has a driveway on the kerb lane of the road in front of it: road r, travel direction d, s (m along the road
//  from the start of that direction), the lane point (lx,lz), the unit vector n from the lane towards the site, the mouth M
//  (block edge) and the point I just inside it.  `U` is the intersection a car must start from to take the access road in
//  direction d (routing target).  Surface lots also expose their bays and a drive path (mouth -> front strip -> aisle -> bay)
//  mirroring the geometry drawn by src/buildings/facilities/builders.js parkingSurface().
//
//  Gateways are the ring-road intersections on the world edge whose inbound road is an avenue / arterial: external
//  traffic enters and leaves there.
// =====================================================================
export const KIND_HOME = 0, KIND_WORK = 1, KIND_PUBLIC = 2;
export const D_MIN = 28;                       // driveways keep this far from both junction centres (m)
const FRONT_ROT = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const RES = new Set(['resLow', 'resHigh']);
const WORK_ZONES = new Set(['cbd', 'commercial', 'industrial', 'civic']);

/**
 * Lane slots of one direction of a road, read from the road's own fields (RFC 0001 B.6 / B.7; never from ROAD_TYPES or the grid).
 * Offsets are lateral distances from the centre line, positive towards the driving side; lane 0 = innermost, last car lane = kerb lane.
 *  - two-way road: lanesF / lanesB car lanes per direction either side of the median (`median` m, part of the carriageway):
 *    lane width = (carriageway - median) / (lanesF + lanesB), off(k) = median / 2 + (k + 0.5) * laneW (same as roadQuery.laneCenter).
 *  - one-way road (`oneway`: a->b only, lanesF lanes): the lanes share the whole carriageway, off(k) = -carriageway / 2 + (k + 0.5) * laneW.
 * Legacy rule kept for grid roads: an avenue (1 lane per direction in the plan) is driven as 2 + 2 (#75). Streets are 1 + 1
 * (+ an experimental two-wheeler strip as slot 1 with ?strip=1), arterials use their lanesF.
 * d = +1 for travel a->b, -1 for b->a (lane counts may differ per direction).
 */
const _q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const EXP_AV1 = _q.get('av1') === '1', EXP_STRIP = _q.get('strip') === '1';   // experiments
/** car lanes in travel direction d (+1 a->b / -1 b->a); 0 when the road is one-way against d */
export function carLanes(road, d = 1) {
  const h = (road.lanes ?? 2) / 2, f = road.lanesF ?? h, b = road.lanesB ?? h;
  if (road.oneway) return d > 0 ? Math.max(1, f) : 0;
  const floor = road.type === 'avenue' && !EXP_AV1 ? 2 : 1;      // legacy 2-lane avenues (#75)
  return Math.max(floor, d > 0 ? f : b);
}
export function laneModel(road, d = 1) {
  const half = road.carriageway / 2, nCar = carLanes(road, d), median = road.median || 0;
  if (road.oneway) {
    const laneW = road.carriageway / nCar;
    return { nCar, nSlots: nCar, laneW, hasStrip: false, off: (k) => -half + (k + 0.5) * laneW };
  }
  const laneW = (road.carriageway - median) / (carLanes(road, 1) + carLanes(road, -1));
  const strip = road.type === 'street' && EXP_STRIP;
  return { nCar, nSlots: nCar + (strip ? 1 : 0), laneW, hasStrip: strip, off: (k) => (k < nCar ? median / 2 + (k + 0.5) * laneW : half - 0.4) };
}
export function buildParking(plan, { side = -1 } = {}) {
  const roads = plan.roads, ints = plan.intersections;
  const NR = roads.length;
  const rank = { street: 0, avenue: 1, arterial: 2 };
  const rax = new Float64Array(NR), raz = new Float64Array(NR), rfx = new Float64Array(NR), rfz = new Float64Array(NR), rlen = new Float64Array(NR);
  const usable = new Uint8Array(NR);
  for (const r of roads) {
    const dx = r.b.x - r.a.x, dz = r.b.z - r.a.z, L = Math.hypot(dx, dz);
    rax[r.id] = r.a.x; raz[r.id] = r.a.z; rfx[r.id] = dx / L; rfz[r.id] = dz / L; rlen[r.id] = L;
    usable[r.id] = !r.isBridge && !r.oneway && (r.structure ?? 'grade') === 'grade' && L >= 2 * D_MIN + 8 && !ints[r.from].inWater && !ints[r.to].inWater ? 1 : 0;
  }
  function nearestRoad(x, z) {
    let best = 1e18, br = -1, bt = 0;
    for (let r = 0; r < NR; r++) {
      if (!usable[r]) continue;
      const t = Math.min(rlen[r], Math.max(0, (x - rax[r]) * rfx[r] + (z - raz[r]) * rfz[r]));
      const px = rax[r] + rfx[r] * t, pz = raz[r] + rfz[r] * t;
      const dd = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (dd < best) { best = dd; br = r; bt = t; }
    }
    return { r: br, t: bt, d2: best };
  }
  /** driveway on the kerb lane of the road in front of (px,pz). tLo/tHi: preferred range along the road axis a->b (optional) */
  function access(px, pz, tLo, tHi) {
    const q = nearestRoad(px, pz);
    if (q.r < 0 || q.d2 > 60 * 60) return null;
    const r = q.r, road = roads[r], fx = rfx[r], fz = rfz[r], L = rlen[r];
    const cxp = rax[r] + fx * q.t, czp = raz[r] + fz * q.t;
    const wl = (px - cxp) * fz - (pz - czp) * fx;            // > 0: site is on the left of a->b travel
    const d = ((side > 0) === (wl > 0)) ? 1 : -1;            // direction whose driving-side kerb faces the site
    // preferred position along the a->b axis, clamped away from both junctions
    let t = q.t;
    if (tLo !== undefined) { const lo = Math.max(tLo, D_MIN), hi = Math.min(tHi, L - D_MIN); if (lo <= hi) t = Math.min(hi, Math.max(lo, 0.5 * (lo + hi))); }
    t = Math.min(L - D_MIN, Math.max(D_MIN, t));
    const s = d > 0 ? t : L - t;
    const lm = laneModel(road, d), k = lm.nCar - 1, off = lm.off(k);
    const tx = d > 0 ? fx : -fx, tz = d > 0 ? fz : -fz;
    const bx = d > 0 ? rax[r] : rax[r] + fx * L, bz = d > 0 ? raz[r] : raz[r] + fz * L;
    const lx = bx + tx * s + side * tz * off, lz = bz + tz * s - side * tx * off;
    const nx = side * tz, nz = -side * tx;
    const out = road.width / 2 - off + 0.4;                  // lane -> block edge
    // exits leave from a second mouth 9 m further along the road, so a car turning in and a car waiting to pull out never need the same spot
    const es = Math.min(s + 9, L - 17);                 // always downstream of the entrance (merge ends at es + 6, before the junction box)
    const elx = bx + tx * es + side * tz * off, elz = bz + tz * es - side * tx * off;
    return {
      r, d, s, es, elx, elz, edge: road.carriageway / 2 - off, emx: elx + nx * out, emz: elz + nz * out,
      lane: k, lx, lz, nx, nz, mx: lx + nx * out, mz: lz + nz * out, ix: lx + nx * (out + 5.5), iz: lz + nz * (out + 5.5),
      U: d > 0 ? road.from : road.to, node: d > 0 ? road.to : road.from, rank: rank[road.type], roadType: road.type,
    };
  }

  const sites = [];
  const mk = (kind, name, cx, cz, cap, w, acc, extra) => {
    const s = {
      id: sites.length, kind, name, x: cx, z: cz, cap, w, occ: 0, ent: 0, qn: 0, vis: false, bays: null, nBays: 0, ...acc, ...extra,
      stat: { arr: 0, dep: 0, full: 0 },
    };
    sites.push(s);
    return s;
  };

  // ---- PUBLIC: plan facilities (surface lots with bays, garages) ----
  for (const f of plan.facilities || []) {
    if (f.type !== 'parking_surface' && f.type !== 'parking_garage') continue;
    const lot = f.lotId != null ? plan.lots[f.lotId] : null;
    if (!lot) continue;
    const lm = plan.landmarks?.[lot.landmarkId] || {};
    const face = lm.faces || lot.frontage || f.facing;
    const rot = FRONT_ROT[face] ?? 0;
    const swap = Math.abs(Math.sin(rot)) > 0.5;
    const w = swap ? lot.d : lot.w, d = swap ? lot.w : lot.d;
    // frontage edge midpoint and its extent along the road
    const fe = { north: [lot.x, lot.minZ], south: [lot.x, lot.maxZ], west: [lot.minX, lot.z], east: [lot.maxX, lot.z] }[face] || [lot.x, lot.maxZ];
    const alongX = face === 'north' || face === 'south';
    let acc = access(fe[0], fe[1]);
    if (!acc) continue;
    {   // keep the driveway inside the lot's frontage when the road allows it (t = distance from the road's a end)
      const r = acc.r, alongRoadX = Math.abs(rfx[r]) > 0.5;
      if (alongRoadX === alongX) {
        const tOf = (v) => (alongRoadX ? (v - rax[r]) * rfx[r] : (v - raz[r]) * rfz[r]);
        const a0 = tOf(alongX ? lot.minX : lot.minZ) + 3, a1 = tOf(alongX ? lot.maxX : lot.maxZ) - 3;
        acc = access(fe[0], fe[1], Math.min(a0, a1), Math.max(a0, a1)) || acc;
      }
    }
    const surface = f.type === 'parking_surface';
    const site = mk(KIND_PUBLIC, f.name, lot.x, lot.z, f.capacity || 40, 1, acc, { facilityId: f.id, lotId: lot.id, surface, rot, lw: w, ld: d, face });
    if (surface) layoutSurface(site, lot, rot, w, d);
    if (surface && site.nBays > 0) { site.cap = site.nBays; site.vis = true; }
    if (site.vis) { site.es = site.s; site.elx = site.lx; site.elz = site.lz; site.emx = site.mx; site.emz = site.mz; }
    site.w = Math.pow(site.cap, 0.6) * (site.vis ? 3 : 1);          // small surface lots are popular: they are what fills up
  }
  function layoutSurface(site, lot, rot, w, d) {
    const cols = Math.floor((w - 6) / 2.5), x0 = -(cols - 1) * 1.25;
    const rows = [];                                           // [local z of row, yaw, aisle z]
    for (let z = -d / 2 + 13; z + 10.4 <= d / 2 - 9; z += 16.4) { rows.push([z + 2.6, Math.PI, z + 5.2], [z + 7.8, 0, z + 5.2]); }
    const n = rows.length * cols;
    const bays = new Float32Array(n * 8);                      // world x,z, heading hx,hz, local x,z, aisle z, side margin x
    const c = Math.cos(rot), s = Math.sin(rot);
    let b = 0;
    const half = cols * 1.25;
    for (const [rz, yaw, az] of rows) for (let k = 0; k < cols; k++) {
      const lx = x0 + k * 2.5;
      bays[b * 8] = lot.x + lx * c + rz * s; bays[b * 8 + 1] = lot.z - lx * s + rz * c;
      bays[b * 8 + 2] = Math.sin(yaw + rot); bays[b * 8 + 3] = Math.cos(yaw + rot);
      bays[b * 8 + 4] = lx; bays[b * 8 + 5] = rz; bays[b * 8 + 6] = az; bays[b * 8 + 7] = half + 1.4;
      b++;
    }
    site.bays = bays; site.nBays = n; site.cols = cols;
    site.frame = { cx: lot.x, cz: lot.z, c, s, w, d };
  }

  // ---- block-level sites ----
  const sideRoadRank = (b) => {
    const pts = [[b.cx, b.minZ], [b.cx, b.maxZ], [b.minX, b.cz], [b.maxX, b.cz]];
    let best = null;
    for (let k = 0; k < 4; k++) {
      const a = access(pts[k][0], pts[k][1]);
      if (!a) continue;
      const sc = a.rank * 10 + ((b.id * 7 + k * 3) % 5) * 0.1;
      if (!best || sc < best.sc) best = { sc, a };
    }
    return best ? best.a : null;
  };
  for (const b of plan.blocks) {
    if (!b.lots.length || b.lots.some(id => plan.lots[id].use === 'lifestyleCenter')) continue;   // 三里屯 is pedestrian: no basement garage, no ramps through its pavilions
    let kind = -1, cap = 0, w = 0, res = 0;
    if (RES.has(b.zone)) {
      kind = KIND_HOME;
      for (const id of b.lots) res += plan.lots[id].residents || 0;
      if (res <= 0) continue;
      w = res;
    } else if (WORK_ZONES.has(b.zone)) {
      kind = KIND_WORK;
      let gfa = 0;
      for (const id of b.lots) { const l = plan.lots[id]; gfa += l.w * l.d * Math.max(1, l.floors || 1); }
      const div = b.zone === 'cbd' ? 1100 : b.zone === 'industrial' ? 1500 : b.zone === 'civic' ? 1300 : 1200;
      cap = Math.max(6, Math.round(gfa / div));
      w = cap;
    } else continue;
    const acc = sideRoadRank(b);
    if (!acc) continue;
    mk(kind, `${b.zone}#${b.id}`, b.cx, b.cz, cap, w, acc, { blockId: b.id, resident: res });
  }
  // private surface car parks without a facility (月極 lots): small work sites
  for (const l of plan.lots) {
    if (l.use !== 'parkingLot' || l.facilityId != null) continue;
    const fe = { north: [l.x, l.minZ], south: [l.x, l.maxZ], west: [l.minX, l.z], east: [l.maxX, l.z] }[l.frontage || 'south'];
    const acc = access(fe[0], fe[1]);
    if (acc) mk(KIND_WORK, `lot#${l.id}`, l.x, l.z, Math.max(8, Math.floor(l.w * l.d / 28)), 4, acc, { lotId: l.id });
  }

  // ---- gateways ----
  const H = plan.HALF, gateways = [];
  for (const n of ints) {
    const onX = Math.abs(Math.abs(n.x) - H) < 1, onZ = Math.abs(Math.abs(n.z) - H) < 1;
    const isGate = n.kind === 'gate' && n.roads.length === 1;                      // roadsV2: a boulevard ends at the world edge (new entry)
    if (!isGate && (onX === onZ || n.inWater || n.roads.length !== 3)) continue;   // corners / not on the edge / odd
    // inbound road = the one that is not along the edge
    let inRoad = isGate ? roads[n.roads[0]] : null;
    for (const rid of n.roads) {
      const r = roads[rid];
      if (!isGate && (onX ? Math.abs(r.dir.x) > 0.7 : Math.abs(r.dir.z) > 0.7)) inRoad = r;   // the leg that runs away from the edge, not along it
    }
    if (!inRoad || inRoad.type === 'street' || inRoad.isBridge) continue;
    gateways.push({
      id: gateways.length, node: n.id, x: n.x, z: n.z, road: inRoad.id, dirIn: inRoad.from === n.id ? 1 : -1,
      type: inRoad.type, w: inRoad.type === 'arterial' || inRoad.type === 'boulevard' ? 3 : 1, nIn: 0, nOut: 0,
    });
  }
  const byKind = [[], [], []];
  for (const s of sites) byKind[s.kind].push(s);
  const nearest = (x, z, list, skip) => {
    let b = null, bd = 1e18;
    for (const s of list) { if (s === skip) continue; const dd = (s.x - x) ** 2 + (s.z - z) ** 2; if (dd < bd) { bd = dd; b = s; } }
    return b;
  };
  return { sites, gateways, home: byKind[0], work: byKind[1], pub: byKind[2], nearest, access };
}

/** rounded polyline: pts = flat [x0,z0,x1,z1,...] (n points) -> out (flat), returns point count. Corners are quadratic arcs (radius r). */
export function roundPath(pts, n, out, r = 2.8) {
  let m = 0;
  const put = (x, z) => { out[m * 2] = x; out[m * 2 + 1] = z; m++; };
  put(pts[0], pts[1]);
  for (let i = 1; i < n - 1; i++) {
    const px = pts[i * 2], pz = pts[i * 2 + 1];
    let ax = pts[i * 2 - 2] - px, az = pts[i * 2 - 1] - pz, bx = pts[i * 2 + 2] - px, bz = pts[i * 2 + 3] - pz;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 0.05 || lb < 0.05) continue;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    const ra = Math.min(r, la * 0.5), rb = Math.min(r, lb * 0.5), rr = Math.min(ra, rb);
    const sx = px + ax * rr, sz = pz + az * rr, ex = px + bx * rr, ez = pz + bz * rr;
    for (let k = 0; k <= 4; k++) {
      const u = k / 4, mu = 1 - u;
      put(mu * mu * sx + 2 * mu * u * px + u * u * ex, mu * mu * sz + 2 * mu * u * pz + u * u * ez);
    }
  }
  put(pts[n * 2 - 2], pts[n * 2 - 1]);
  return m;
}

/**
 * Raw waypoints (flat x,z) of the drive from the mouth to bay `b` of a surface site (entering).  Returns the point count.
 */
export function bayWaypoints(site, b, out) {
  const f = site.frame, o = b * 8, B = site.bays;
  const dx = site.mx - f.cx, dz = site.mz - f.cz;
  const mlx = dx * f.c - dz * f.s, mlz = dx * f.s + dz * f.c;                      // mouth in lot coordinates
  const half = B[o + 7];
  const bx = B[o + 4], bz = B[o + 5], az = B[o + 6];
  const xe = Math.max(-(f.w / 2 - 3), Math.min(f.w / 2 - 3, mlx));
  const zf = f.d / 2 - 4.5;
  const sgn = bx >= xe ? 1 : -1;
  // side margin lane on the side nearer to the bay, as long as it is not behind the entrance
  const xs = (Math.abs(bx) < Math.abs(xe) && Math.abs(xe) > half) ? Math.sign(xe) * half : sgn * half;
  const pts = [[mlx, f.d / 2 + 0.5], [xe, zf], [xs, zf], [xs, az], [bx, az], [bx, bz]];
  let m = 0;
  for (const [lx, lz] of pts) {
    out[m * 2] = f.cx + lx * f.c + lz * f.s; out[m * 2 + 1] = f.cz - lx * f.s + lz * f.c; m++;
  }
  return m;
}
