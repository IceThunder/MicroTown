// =====================================================================
//  Door / entrance data (INTERIORS.md section 2). Pure data, Node-safe.
//  generateDoors(plan, ghosts?) -> doors[]
//  ghosts: Map lotId -> the lot that stood there before relocate.js overwrote it. Its doors are generated (flagged .ghost)
//  and take part in the biz / tier sequences, so the shops of the rest of the city do not reshuffle. dropGhostDoors(plan)
//  must run after buildTransit to remove them.
//   { id, lotId, buildingId, kind:'open'|'room', floor, y, x, z, facing, roomId,
//     tier, type, layoutId, unitIndex, duplex, biz? }
//  biz (shop / mall doors only) = retail|food|service|entertainment: one shop door = one store unit of the
//  上海型 profile. Shop count per lot comes from plan (lot.shopUnits); biz and tier of shop doors follow
//  profile.js shares exactly (low-discrepancy sequence per biz). Building tiers come from lot.tier (plan quotas).
//  Units of one building repeat the same layouts on every floor (layout is a
//  function of buildingId + unitIndex only, plus a tier bump for tower top floors).
// =====================================================================
import { mulberry32, hash2 } from '../core/rng.js';
import { TIER, SHOP_BIZ_SHARE } from './profile.js';

const RES_USES = new Set(['apartment', 'apartmentLow', 'house', 'mixed', 'residentialTower']);
// lot-level / block-level landmarks that get an open (A-class) entrance, with their door type
const OPEN_TYPES = {
  shoppingMall: 'mall', departmentStore: 'mall', supermarket: 'shop', convenienceStore: 'shop',
  hospital: 'hospital', schoolElementary: 'school', schoolJunior: 'school', schoolHigh: 'school',
  university: 'school', library: 'library', museum: 'park', bank: 'office', postOffice: 'office',
  parkHouse: 'park', communityHall: 'civic',
};
const FACE_VEC = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const TIERS = ['low', 'mid', 'high'];

function edgePoint(lot, facing, t) {
  // t in 0..1 along the frontage edge; door sits exactly on the lot edge
  switch (facing) {
    case 'north': return [lot.minX + lot.w * t, lot.minZ];
    case 'south': return [lot.minX + lot.w * t, lot.maxZ];
    case 'west': return [lot.minX, lot.minZ + lot.d * t];
    default: return [lot.maxX, lot.minZ + lot.d * t];
  }
}

function buildingTier(lot) {
  if (lot.tier) return lot.tier;
  if (lot.use === 'apartmentLow') return 'low';
  const r = mulberry32(lot.seed ^ 0x51ed)();
  const hi = lot.use === 'residentialTower' ? 0.45 : 0.15;
  const lo = lot.use === 'residentialTower' ? 0.05 : 0.30;
  return r < hi ? 'high' : r < hi + (1 - hi - lo) ? 'mid' : 'low';
}

export function generateDoors(plan, ghosts) {
  const doors = [];
  let ghost = false;
  const push = (d) => { d.id = doors.length; if (ghost) d.ghost = true; doors.push(d); };

  for (const real of plan.lots) {
    const lot = ghosts?.get(real.id) || real;
    ghost = lot !== real;
    const use = lot.use;
    const facing = lot.frontage || (lot.landmarkId != null ? (plan.landmarks[lot.landmarkId].faces || 'south') : 'south');
    const floors = Math.max(1, lot.floors || 1);
    const fh = lot.floors ? lot.height / lot.floors : 4;

    // ---- residential compound (高层小区): podium shops on the street edge + apartment doors of its towers ----
    if (use === 'compound') {
      const c = plan.compounds && plan.compounds[lot.compoundId - 1];
      if (!c) continue;
      const horiz = facing === 'north' || facing === 'south';
      if (c.podium && lot.shopUnits) {
        const pd = c.podium, n = lot.shopUnits;
        for (let u = 0; u < n; u++) {
          const t = (u + 0.5) / n;
          const x = horiz ? pd.x - pd.w / 2 + pd.w * t : (facing === 'west' ? lot.minX : lot.maxX);
          const z = horiz ? (facing === 'north' ? lot.minZ : lot.maxZ) : pd.z - pd.d / 2 + pd.d * t;
          const variant = 'abc'[Math.floor(hash2(lot.id, 100 + u, 7) * 3)];
          push({ id: 0, lotId: lot.id, buildingId: lot.id, kind: 'open', floor: 0, y: 0, x: +x.toFixed(1), z: +z.toFixed(1), facing,
            roomId: null, tier: 'mid', type: 'shop', biz: 'retail', layoutId: `shop_open_${variant}`, unitIndex: 100 + u, duplex: false });
        }
      }
      // tower flats: one door per floor per unit on the facade facing the courtyard; empty units (vacancy) are flagged
      c.towers.forEach((t, ti) => {
        if (t.lotId !== lot.id) return;
        const tf = t.facing || facing;
        const tier = hash2(c.id, ti, 3) < 0.35 ? 'high' : 'mid';
        const nU = t.kind === 'point' ? 4 : 3;
        const span = tf === 'north' || tf === 'south' ? t.w : t.d;
        for (let f = 0; f < t.floors; f++) for (let u = 0; u < nU; u++) {
          const q = (u + 0.5) / nU;
          const x = tf === 'north' || tf === 'south' ? t.x - t.w / 2 + span * q : (tf === 'west' ? t.x - t.w / 2 : t.x + t.w / 2);
          const z = tf === 'north' || tf === 'south' ? (tf === 'north' ? t.z - t.d / 2 : t.z + t.d / 2) : t.z - t.d / 2 + span * q;
          const variant = 'abc'[Math.floor(hash2(lot.id * 64 + ti, u, 23) * 3)];
          push({ id: 0, lotId: lot.id, buildingId: lot.id, kind: 'room', floor: f, y: +(f * fh).toFixed(2), x: +x.toFixed(1), z: +z.toFixed(1), facing: tf,
            roomId: `${lot.id}:${ti}:${f}:${u}`, tier, type: 'apartment', layoutId: `apartment_${tier}_${variant}`, unitIndex: ti * 8 + u, duplex: false,
            tower: ti, compoundId: c.id, vacant: hash2(lot.id * 977 + ti * 131 + f, u + 5, 41) < t.vacancy });
        }
      });
      continue;
    }

    // ---- A-class open entrances (landmarks) + shop fronts ----
    if (OPEN_TYPES[use]) {
      const [x, z] = edgePoint(lot, facing, 0.5);
      const type = OPEN_TYPES[use];
      const retail = type === 'shop' || type === 'mall';
      push({ id: 0, lotId: lot.id, buildingId: lot.id, kind: 'open', floor: 0, y: 0, x, z, facing,
        roomId: null, tier: lot.tier || 'mid', type, layoutId: `${type}_open`, unitIndex: 0, duplex: false, ...(retail ? { biz: 'retail' } : {}) });
      continue;
    }
    if (use === 'commercial' || use === 'mixed') {
      const n = lot.shopUnits || Math.max(1, Math.min(4, Math.round((facing === 'north' || facing === 'south' ? lot.w : lot.d) / 12)));
      for (let u = 0; u < n; u++) {
        const [x, z] = edgePoint(lot, facing, (u + 0.5) / n);
        const variant = 'abc'[Math.floor(hash2(lot.id, 100 + u, 7) * 3)];
        push({ id: 0, lotId: lot.id, buildingId: lot.id, kind: 'open', floor: 0, y: 0, x, z, facing,
          roomId: null, tier: 'mid', type: 'shop', biz: 'retail', // biz / tier set by assignShops()
          layoutId: `shop_open_${variant}`, unitIndex: 100 + u, duplex: false });
      }
      if (use === 'commercial') continue;
    }
    if (!RES_USES.has(use)) continue;

    const btier = buildingTier(lot);
    const [fx, fz] = [0, 0]; void fx; void fz;

    // ---- house: one front door ----
    if (use === 'house') {
      const [x, z] = edgePoint(lot, facing, 0.5);
      const villa = btier === 'high';
      const type = villa ? 'villa' : 'house';
      const duplex = btier !== 'low' && lot.floors >= 2 && hash2(lot.id, 1, 11) < (villa ? 0.8 : 0.35);
      const variant = 'abc'[Math.floor(hash2(lot.id, 2, 5) * 3)];
      push({ id: 0, lotId: lot.id, buildingId: lot.id, kind: 'room', floor: 0, y: 0, x, z, facing,
        roomId: `${lot.id}:0:0`, tier: btier, type, layoutId: `${type}_${btier}_${variant}${duplex ? '_duplex' : ''}`,
        unitIndex: 0, duplex });
      continue;
    }

    // ---- apartment / tower / mixed upper floors: one door per floor per unit ----
    const span = facing === 'north' || facing === 'south' ? lot.w : lot.d;
    const nUnits = use === 'apartmentLow' ? Math.min(2, Math.max(1, Math.round(span / 14)))
      : Math.max(2, Math.min(use === 'residentialTower' ? 4 : 3, Math.round(span / 14)));
    // per-building unit table (same for every floor)
    const units = [];
    for (let u = 0; u < nUnits; u++) {
      const tier = btier; // every unit of a building has the building's tier (profile quota is per building)
      const type = 'apartment';
      const variant = 'abc'[Math.floor(hash2(lot.id, u, 23) * 3)];
      const duplex = tier !== 'low' && use !== 'mixed' && hash2(lot.id, u, 29) < (tier === 'high' ? 0.4 : 0.12);
      units.push({ tier, type, variant, duplex });
    }
    const startFloor = use === 'mixed' ? 1 : 0;
    for (let f = startFloor; f < floors; f++) {
      for (let u = 0; u < nUnits; u++) {
        const un = units[u];
        const tier = un.tier;
        if (un.duplex) {
          if ((f - startFloor) % 2 === 1) continue;       // upper storey of a duplex: no own door
          if (f + 1 >= floors) { /* top floor: single-storey fallback below */ }
        }
        const duplex = un.duplex && f + 1 < floors;
        const [x, z] = edgePoint(lot, facing, (u + 0.5) / nUnits);
        push({ id: 0, lotId: lot.id, buildingId: lot.id, kind: 'room', floor: f, y: +(f * fh).toFixed(2), x, z, facing,
          roomId: `${lot.id}:${f}:${u}`, tier, type: un.type,
          layoutId: `${un.type}_${tier}_${un.variant}${duplex ? '_duplex' : ''}`, unitIndex: u, duplex });
      }
    }
  }
  assignShops(doors);
  return doors;
}

/**
 * Remove the ghost doors, keeping id === index. Door ids seed shop facades and room variations, so instead of renumbering
 * everything after a hole, only the last doors of the list move into the holes; plan.transit references follow.
 */
export function dropGhostDoors(plan) {
  const doors = plan.doors, n = doors.length - doors.filter(d => d.ghost).length;
  const tail = doors.slice(n).filter(d => !d.ghost), moved = new Map();
  for (let i = 0; i < n; i++) {
    if (!doors[i].ghost) continue;
    const d = tail.shift();
    moved.set(d.id, i); d.id = i; doors[i] = d;
  }
  doors.length = n;
  const follow = (o) => {
    if (!o || typeof o !== 'object') return;
    if (moved.has(o.doorId)) o.doorId = moved.get(o.doorId);   // new ids are < n, moved keys >= n: visiting twice is safe
    for (const v of Object.values(o)) follow(v);
  };
  follow(plan.transit);
}

// biz + tier of every shop / mall door: golden-ratio sequences give exact profile shares, spatially mixed
function assignShops(doors) {
  const PHI = 0.6180339887498949, PSI = 0.7548776662466927;
  const { food, service, entertainment } = SHOP_BIZ_SHARE;
  const cnt = { retail: 0, food: 0, service: 0, entertainment: 0 };
  let k = 0;
  for (const d of doors) {
    if (!d.biz) continue;
    if (d.type === 'shop' && d.unitIndex >= 100) { // street shop unit (landmark shops / malls stay retail)
      const u = ((k++ + 0.5) * PSI) % 1;
      d.biz = u < food ? 'food' : u < food + service ? 'service' : u < food + service + entertainment ? 'entertainment' : 'retail';
    }
    const t = TIER[d.biz], v = ((cnt[d.biz]++ + 0.5) * PHI) % 1;
    d.tier = v < t[0] / 100 ? 'high' : v >= 1 - t[2] / 100 ? 'low' : 'mid';
  }
}

export { FACE_VEC };
