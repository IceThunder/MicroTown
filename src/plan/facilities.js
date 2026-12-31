// =====================================================================
//  Transport / municipal / logistics facilities (pure data, Node-safe). Called from generatePlan after transit.
//  plan.facilities = [{ id, type, x, z, lotId?, capacity, facing, blockId, name }]
//   types: parking_surface parking_garage ebike_parking ev_charging battery_swap ev_swap fuel_station
//          express_point express_hub logistics_hub waste_station cleaning_depot
//   lotId is set when the facility occupies an existing lot ('parkingLot' lots are repurposed first;
//   the lot then carries lot.facilityId / lot.facilityType). Free-standing ones sit on open block ground
//   (no lotId) at a spot that overlaps no lot, station plaza or other facility.
//  capacity: parking = spaces, ev_charging = chargers, battery_swap / ev_swap = battery bays,
//   fuel_station = pumps, express_* = parcels/day (x100 for hubs), logistics_hub = m2 yard, waste = t/day, depot = vehicles.
//  Counts follow dataset 2.1 (15万人 sheet): 社会停车场 15-30, 加油站 1-3, 充电站 10-20, 快递驿站 40-60,
//  快递分拨 2-4, 垃圾转运 2-4, 物流园 0-1 (the 1-2 here include the industrial-zone transfer yard).
// =====================================================================
import { getRoadQuery } from './roadQuery.js';
import { N, pick as pickName } from '../core/i18n.js';
import { hash2 } from '../core/rng.js';

// ---------------------------------------------------------------------
//  Free-space bookkeeping shared with transit.js (sunken plazas reserve ground first)
// ---------------------------------------------------------------------
const SPACE = new WeakMap();
const spaceOf = (plan) => { let m = SPACE.get(plan); if (!m) SPACE.set(plan, m = new Map()); return m; };

export function reserveRect(plan, blockId, r) {
  const m = spaceOf(plan);
  if (!m.has(blockId)) m.set(blockId, []);
  m.get(blockId).push(r);
}

/** free w x d rectangle inside `block` (no lot / reserved overlap, `margin` clear), closest to (tx,tz); null if none */
export function findFreeRect(plan, block, w, d, tx, tz, margin = 3, step = 4) {
  const rects = [...(spaceOf(plan).get(block.id) || [])];
  for (const id of block.lots) { const l = plan.lots[id]; rects.push({ minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ }); }
  const RQ = getRoadQuery(plan);
  let best = null, bd = Infinity;
  const e = 4; // keep off the block edge (sidewalk side)
  const blockClear = RQ.clearRect(block.minX + e - margin, block.maxX - e + margin, block.minZ + e - margin, block.maxZ - e + margin, 0);   // usual case: no road reaches into the block
  for (let x = block.minX + e + w / 2; x <= block.maxX - e - w / 2; x += step) {
    for (let z = block.minZ + e + d / 2; z <= block.maxZ - e - d / 2; z += step) {
      const dist = Math.abs(x - tx) + Math.abs(z - tz);
      if (dist >= bd) continue;
      let ok = true;
      for (const r of rects) {
        if (x + w / 2 + margin > r.minX && x - w / 2 - margin < r.maxX && z + d / 2 + margin > r.minZ && z - d / 2 - margin < r.maxZ) { ok = false; break; }
      }
      if (ok && !blockClear && !RQ.clearRect(x - w / 2 - margin, x + w / 2 + margin, z - d / 2 - margin, z + d / 2 + margin, 0)) ok = false;   // never over a carriageway (clipped blocks under roadsV2)
      if (ok) { bd = dist; best = { x, z, w, d, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 }; }
    }
  }
  return best;
}

/** side of the block edge nearest to (x,z) = the road it faces ('north' = -z) */
export function edgeFacing(b, x, z) {
  const c = [[x - b.minX, 'west'], [b.maxX - x, 'east'], [z - b.minZ, 'north'], [b.maxZ - z, 'south']];
  return c.sort((p, q) => p[0] - q[0])[0][1];
}


// ---------------------------------------------------------------------
export const FACILITY_TYPES = ['parking_surface', 'parking_garage', 'ebike_parking', 'ev_charging', 'battery_swap', 'ev_swap',
  'fuel_station', 'express_point', 'express_hub', 'logistics_hub', 'waste_station', 'cleaning_depot'];
const NAME = {
  parking_surface: N('社会停车场', 'Public Parking Lot', '社会停車場'), parking_garage: N('立体停车楼', 'Parking Garage', '立体駐車場'),
  ebike_parking: N('电动车停放点', 'E-bike Parking', '電動自転車置場'), ev_charging: N('充电站', 'EV Charging', '充電スタンド'),
  battery_swap: N('换电站', 'Battery Swap', '電池交換所'), ev_swap: N('电动车换电·充电站', 'EV Swap & Charge Station', 'EV交換・充電ステーション'),
  fuel_station: N('加油站', 'Gas Station', 'ガソリンスタンド'), express_point: N('快递驿站', 'Parcel Station', '宅配ステーション'),
  express_hub: N('快递分拣中心', 'Parcel Sorting Center', '宅配仕分けセンター'), logistics_hub: N('物流中转站', 'Logistics Hub', '物流センター'),
  waste_station: N('垃圾转运站', 'Waste Transfer Station', 'ごみ中継所'), cleaning_depot: N('环卫车库', 'Sanitation Depot', '清掃車庫') };
// free-standing footprint (w along x, d along z)
const SIZE = { ebike_parking: [10, 4], ev_charging: [14, 6], battery_swap: [6, 5], ev_swap: [18, 10], express_point: [6, 5],
  express_hub: [30, 22], waste_station: [22, 16], cleaning_depot: [26, 18], fuel_station: [28, 18] };

export function buildFacilities(plan, seed = plan.seed || 1, ghosts) {
  const out = [];
  const { blocks, lots } = plan;
  const H = (a, b, s = 0) => hash2(a, b, seed + 900 + s);
  const centre = plan.center || { x: 0, z: 0 };
  const dCen = (o) => Math.hypot(o.x - centre.x, o.z - centre.z);
  const nearArterial = (b) => [b.i, b.i + 1].some(k => k % 4 === 0) || [b.j, b.j + 1].some(k => k % 4 === 0);
  const blockOfLot = (l) => blocks[l.blockId];
  const add = (type, x, z, o = {}) => {
    const f = { id: 'F' + out.length, type, x: +x.toFixed(1), z: +z.toFixed(1), capacity: o.capacity, facing: o.facing || 'south',
      ...(o.lotId != null ? { lotId: o.lotId } : {}), blockId: o.blockId, names: NAME[type], name: pickName(NAME[type]) };
    out.push(f);
    return f;
  };
  const byType = (t) => out.filter(f => f.type === t);
  const stations = plan.transit ? plan.transit.stations : [];
  const dStation = (o) => stations.reduce((m, s) => Math.min(m, Math.hypot(s.x - o.x, s.z - o.z)), Infinity);

  // pick up to n items of `pool` (lowest score first) keeping `sep` metres between picks of this call
  const pick = (pool, n, score, sep = 350) => {
    const res = [];
    const cand = pool.map(o => [o, score(o)]).sort((a, b) => a[1] - b[1]);
    for (const [o] of cand) {
      if (res.length >= n) break;
      if (res.some(r => Math.hypot(r.x - o.x, r.z - o.z) < sep)) continue;
      res.push(o);
    }
    for (const [o] of cand) { if (res.length >= n) break; if (!res.includes(o)) res.push(o); }
    for (const o of res) pool.splice(pool.indexOf(o), 1);
    return res;
  };

  // ---- lot-backed facilities --------------------------------------------------------------
  const pool = lots.filter(l => l.use === 'parkingLot' && l.facilityId == null);
  const onLot = (type, l, capacity) => {
    const f = add(type, l.x, l.z, { lotId: l.id, capacity, facing: l.frontage || 'south', blockId: l.blockId });
    l.facilityId = f.id; l.facilityType = type;
    return f;
  };
  const spaces = (l) => Math.round(Math.max(30, Math.min(60, (l.w * l.d) / 24)));

  for (const l of pick(pool, 2, l => (nearArterial(blockOfLot(l)) ? 0 : 1000) - dCen(l) * 0.4 + H(l.id, 1) * 100, 900))
    onLot('fuel_station', l, 8);
  for (const l of pick(pool, 3, l => (nearArterial(blockOfLot(l)) ? 0 : 1000) + H(l.id, 2) * 300, 700))
    onLot('express_hub', l, 800 + Math.round(H(l.id, 3) * 600));
  // multi-storey garages: the existing parking-garage landmarks + 3 more beside stations
  for (const l of lots.filter(q => q.use === 'parkingGarage')) onLot('parking_garage', l, Math.round(l.w * l.d * l.floors / 28 / 10) * 10);
  for (const l of pick(pool, 3, l => dStation(l) + H(l.id, 4) * 100, 500))
    onLot('parking_garage', l, 180 + Math.round(H(l.id, 5) * 120));
  for (const l of pick(pool, 3, l => (nearArterial(blockOfLot(l)) ? 0 : 1000) + H(l.id, 6) * 300, 600))
    onLot('ev_swap', l, 6 + Math.floor(H(l.id, 7) * 6));
  for (const l of pick(pool, 3, l => -dCen(l) + H(l.id, 8) * 200, 600))   // residential edges, far from the centre
    onLot('waste_station', l, 40 + Math.round(H(l.id, 9) * 40));
  for (const l of pick(pool, 2, l => H(l.id, 10) * 1000, 1000)) onLot('cleaning_depot', l, 8 + Math.floor(H(l.id, 11) * 6));
  for (const l of pick(pool, 28, l => H(l.id, 12) * 100, 220)) onLot('parking_surface', l, spaces(l));
  // logistics hubs: big industrial sheds on an arterial, spread apart
  const sheds = lots.filter(l => (l.use === 'warehouse' || l.use === 'factory') && l.facilityId == null && nearArterial(blockOfLot(l)));
  for (const l of pick(sheds.slice(), 2, l => (l.use === 'warehouse' ? 0 : 500) + H(l.id, 13) * 100, 600)) onLot('logistics_hub', l, Math.round(l.w * l.d));
  // shortfall (small plans): free-standing fallbacks below via `free`

  // ---- free-standing --------------------------------------------------------------------------
  const okBlock = (b) => b && b.landmark == null && ['resLow', 'resHigh', 'commercial', 'cbd', 'industrial'].includes(b.zone);
  const free = (type, near, capacity, blocksTry, o = {}) => {
    const [w, d] = SIZE[type];
    for (const b of blocksTry) {
      if (!okBlock(b)) continue;
      const r = findFreeRect(plan, b, w, d, near.x, near.z);
      if (!r) continue;
      reserveRect(plan, b.id, r);
      return add(type, r.x, r.z, { capacity, facing: edgeFacing(b, r.x, r.z), blockId: b.id, ...o });
    }
    return null;
  };
  const around = (x, z, k = 1) => {
    const res = [];
    const i0 = Math.floor((x + plan.HALF) / plan.CELL), j0 = Math.floor((z + plan.HALF) / plan.CELL);
    for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i >= 0 && j >= 0 && i < plan.N_CELLS && j < plan.N_CELLS) res.push(blocks[j * plan.N_CELLS + i]);
    }
    return res.sort((a, b) => Math.hypot(a.cx - x, a.cz - z) - Math.hypot(b.cx - x, b.cz - z));
  };
  const resBlocks = blocks.filter(b => (b.zone === 'resLow' || b.zone === 'resHigh') && b.landmark == null && b.lots.length);
  const spreadRes = (n, s) => { // deterministic spread of residential blocks
    const c = resBlocks.map(b => [b, H(b.i, b.j, s)]).sort((a, b) => a[1] - b[1]);
    const res = [];
    for (const [b] of c) { if (res.length >= n) break; if (res.every(r => Math.hypot(r.cx - b.cx, r.cz - b.cz) > 160)) res.push(b); }
    return res;
  };

  // e-bike parking: one beside every station entrance cluster (up to 16) + residential blocks (24)
  stations.slice(0, 16).forEach((s) => {
    const e = s.entrances[0] || s;
    free('ebike_parking', e, 60 + Math.round(H(s.x, s.z, 1) * 60), around(e.x, e.z, 1));
  });
  for (const b of spreadRes(24, 20)) free('ebike_parking', { x: b.cx, z: b.cz }, 40 + Math.round(H(b.i, b.j, 21) * 60), [b]);
  // battery swap (e-bike / scooter): near residential blocks and commercial streets
  for (const b of spreadRes(10, 30)) free('battery_swap', { x: b.cx, z: b.cz }, 24 + Math.floor(H(b.i, b.j, 31) * 24), [b]);
  // EV charging clusters: on public car parks / garages (share the lot) and a few beside stations
  const carParks = out.filter(f => f.type === 'parking_surface' || f.type === 'parking_garage');
  carParks.filter((f, i) => i % 3 === 0).slice(0, 10).forEach((f) => {
    add('ev_charging', f.x, f.z, { lotId: f.lotId, capacity: 10 + Math.floor(H(f.x | 0, f.z | 0, 41) * 14), facing: f.facing, blockId: f.blockId });
  });
  stations.filter((s, i) => i % 5 === 2).slice(0, 4).forEach((s) => {
    const e = s.entrances[s.entrances.length - 1] || s;
    free('ev_charging', e, 10 + Math.floor(H(s.x, s.z, 42) * 10), around(e.x, e.z, 1));
  });
  // waste / depot / hub fallbacks if lots ran out
  const need = (type, n, near, tryFn) => { while (byType(type).length < n) { const f = free(type, near, 30, tryFn(byType(type).length)); if (!f) break; } };
  need('fuel_station', 1, { x: 900, z: 900 }, () => around(900, 900, 4));
  need('waste_station', 2, { x: -1200, z: 1200 }, () => around(-1200, 1200, 4));
  need('cleaning_depot', 1, { x: 0, z: 1300 }, () => around(0, 1300, 4));
  need('express_hub', 2, { x: 0, z: 0 }, () => around(0, 0, 8));

  // express points (快递驿站): in shop / mixed lots (frontage) and beside residential blocks
  // ghosts (relocate.js): overwritten lots still take part in the spread, then hand their point to the shop building that was moved
  // (ghosts.heir), or else to the nearest free shop lot,
  // so the other points of the city and all facility ids stay as they are
  const isShop = (l) => (l.use === 'commercial' || l.use === 'mixed') && l.landmarkId == null && !blocks[l.blockId].stationDir;
  const shopLots = lots.map(l => ghosts?.get(l.id) || l).filter(isShop);
  const picked = shopLots.map(l => [l, H(l.id, 50)]).sort((a, b) => a[1] - b[1]);
  const spread = [];
  for (const [l] of picked) {
    if (spread.length >= 38) break;
    if (spread.some(r => Math.hypot(r.x - l.x, r.z - l.z) < 150)) continue;
    spread.push(l);
  }
  spread.forEach((g, i) => {
    if (g === lots[g.id]) return;
    const d = (l) => (ghosts.heir === l.id ? -1 : Math.hypot(l.x - g.x, l.z - g.z));
    spread[i] = lots.filter(l => isShop(l) && !spread.includes(l)).sort((a, b) => d(a) - d(b) || a.id - b.id)[0];
  });
  for (const l of spread) {
    const e = { north: [l.x, l.minZ], south: [l.x, l.maxZ], west: [l.minX, l.z], east: [l.maxX, l.z] }[l.frontage || 'south'];
    add('express_point', e[0], e[1], { lotId: l.id, capacity: 150 + Math.round(H(l.id, 51) * 250), facing: l.frontage || 'south', blockId: l.blockId });
  }
  for (const b of spreadRes(16, 60)) free('express_point', { x: b.cx, z: b.cz }, 150 + Math.round(H(b.i, b.j, 61) * 250), [b]);

  return out;
}

export function countFacilities(list) {
  const c = {};
  for (const t of FACILITY_TYPES) c[t] = 0;
  for (const f of list) c[f.type] = (c[f.type] || 0) + 1;
  return c;
}
