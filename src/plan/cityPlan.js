// =====================================================================
//  MicroTown master plan ("都市計画図")
//  Pure data + pure functions. No three.js imports here so it can be
//  run in Node (scripts/planStats.mjs) and shared by every module.
//
//  Coordinate system (1 unit = 1 metre):
//    +X = east, -Z = north, +Y = up. Ground level y = 0.
//    World spans [-HALF, HALF] on X and Z.
// =====================================================================
import { mulberry32, hash2 } from '../core/rng.js';
import { N, pick as pickName, setNames } from '../core/i18n.js';
import { generateDoors } from './doors.js';
import * as PROFILE from './profile.js';
import { planTransitSites, buildTransit } from './transit.js';
import { buildFacilities, countFacilities } from './facilities.js';
import { planCompounds, COMPOUND_FLOOR_H } from './compounds.js';
import { buildDistricts } from './districts.js';
import { getRegion } from '../core/region.js';
import { buildRoadsV2, widenB4Blocks, clipBlocksAndLots, roadsV2Plan, ROADS_V2_TYPES } from './riverRoads.js';
const { LAYOUT: PL, COUNT, categoryOfUse } = PROFILE;

export const SEED = 20261214;
// tuning (not in profile.js): surplus industrial blocks turned into low-rise housing; number of 高层小区 compounds
const IND_TO_RESLOW = 20, COMPOUND_TARGET = 8, POP_TARGET = 158500;
export const CELL = 120;               // grid spacing between road centre lines
export const N_CELLS = 32;             // 32 x 32 cells
export const WORLD_SIZE = CELL * N_CELLS; // 3840 m
export const HALF = WORLD_SIZE / 2;    // 1920 m

// ---- Vertical levels (shared!) --------------------------------------
export const LEVELS = {
  ground: 0,
  road: 0.06,            // asphalt top
  sidewalk: 0.18,        // kerb / sidewalk top
  riverWater: -3.0,      // river water surface
  riverBed: -6.0,
  lakeWater: -1.2,
  lakeBed: -4.0,
  bridgeDeck: 0.6,       // bridge road surface (slight hump allowed up to +2)
  railDeck: 9.0,         // elevated railway (高架) deck top
};

// ---- Road classes ---------------------------------------------------
// width = full right-of-way (carriageway + both sidewalks)
export const ROAD_TYPES = {
  arterial: { width: 32, carriageway: 22, lanes: 4, sidewalk: 5, speed: 16 },
  avenue:   { width: 22, carriageway: 14, lanes: 2, sidewalk: 4, speed: 12 },
  street:   { width: 12, carriageway: 7,  lanes: 2, sidewalk: 2.5, speed: 8 },
};

// ---- Natural features ------------------------------------------------
export const RIVER = {
  names: N('绿川', 'Midori River', '緑川'), name: pickName(N('绿川', 'Midori River', '緑川')),
  halfWidth: 46,          // water channel half width at ground level (m)
  bankSlope: 10,          // embankment horizontal run (ground -> bed)
  control: [
    [-2000, -1320], [-1500, -1120], [-1050, -820], [-760, -420],
    [-560, 40], [-380, 520], [-60, 900], [420, 1130], [980, 1260],
    [1500, 1420], [2000, 1560],
  ],
};

export const LAKE = {
  names: N('镜湖', 'Kagami Lake', '鏡湖'), name: pickName(N('镜湖', 'Kagami Lake', '鏡湖')),
  cx: 720, cz: -720, rx: 165, rz: 120, // axis-aligned ellipse
  park: { minX: 480, maxX: 960, minZ: -960, maxZ: -480 }, // superblock (between arterial centre lines)
};

// ---- Districts --------------------------------------------------------
export const CENTER = { x: 0, z: -60 }; // CBD centre (near central station)
export const INDUSTRIAL = { minX: 840, minZ: 600 }; // south-east, downstream

// ---- Railway (elevated, runs above arterial at z = 0) ----------------
export const RAILWAY = {
  names: N('微城线', 'MicroTown Line', '微町線'), name: pickName(N('微城线', 'MicroTown Line', '微町線')),
  z: 0,
  minX: -HALF, maxX: HALF,
  deckHeight: LEVELS.railDeck,
  width: 11,             // viaduct width (double track)
  stations: [
    { id: 'central', names: N('中央站', 'Central Station', '中央駅'), x: 60, role: 'hub' },   // transport hub hall, linked to the S36 metro/LRT station
    { id: 'west',    names: N('西镇客运站', 'West Town Coach Station', '西町バスターミナル'), x: -1260, role: 'coach' },   // no rail any more: long-distance coach terminal
    { id: 'east',    names: N('东镇客运站', 'East Town Coach Station', '東町バスターミナル'), x: 1260, role: 'coach' },
  ],
};

for (const st of RAILWAY.stations) st.name = pickName(st.names);

// Uses rendered by src/buildings/landmarks.js (everything else -> buildings.js)
export const LANDMARK_USES = new Set([
  'cityHall', 'government', 'policeHQ', 'policeBox', 'fireStation', 'bank',
  'hospital', 'schoolElementary', 'schoolJunior', 'schoolHigh', 'university',
  'shoppingMall', 'departmentStore', 'supermarket', 'convenienceStore',
  'parkingGarage', 'parkingLot', 'library', 'museum', 'postOffice',
  'shrine', 'temple', 'trainStation', 'stadium', 'parkHouse', 'communityHall',
  'transitStation', // new transit station (plan.transit), block scale
]);

// Generic uses rendered by src/buildings/buildings.js
export const GENERIC_USES = [
  'office', 'hotel', 'residentialTower', 'commercial', 'mixed',
  'apartment', 'apartmentLow', 'house', 'factory', 'warehouse',
];

// Zones rendered as open space by src/world/parks.js
export const PARK_ZONES = new Set(['park', 'riverside', 'lakePark', 'interchange']); // 'interchange' (roadsV2 only): grass + trees inside ramp loops

// =====================================================================
//  Geometry helpers
// =====================================================================
function catmullRom(points, samplesPerSeg) {
  const out = [];
  const p = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i < p.length - 2; i++) {
    const [p0, p1, p2, p3] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  const last = points[points.length - 1];
  out.push({ x: last[0], z: last[1] });
  return out;
}

// Dense river centre line (~10 m spacing)
const riverPoints = catmullRom(RIVER.control, 60);

function distToSegment(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - a.x) * dx + (pz - a.z) * dz) / l2;
  t = Math.max(0, Math.min(1, t));
  const x = a.x + dx * t, z = a.z + dz * t;
  return Math.hypot(px - x, pz - z);
}

/** Distance (m) from point to the river centre line. */
export function distToRiver(x, z) {
  // coarse upper bound from every 8th point, then exact search with pruning
  let best = Infinity;
  for (let i = 0; i < riverPoints.length; i += 8) {
    const p = riverPoints[i];
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < best) best = d;
  }
  for (let i = 0; i < riverPoints.length - 1; i++) {
    const a = riverPoints[i];
    // cheap reject
    // segments are ~10 m long, so |dx| or |dz| beyond best+15 cannot improve
    if (Math.abs(a.x - x) > best + 15 || Math.abs(a.z - z) > best + 15) continue;
    const d = distToSegment(x, z, a, riverPoints[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

/** Which side of the river a point is on (+1 / -1). */
export function riverSide(x, z) {
  let best = Infinity, side = 1;
  for (let i = 0; i < riverPoints.length - 1; i++) {
    const a = riverPoints[i], b = riverPoints[i + 1];
    const d = distToSegment(x, z, a, b);
    if (d < best) {
      best = d;
      side = ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) >= 0 ? 1 : -1;
    }
  }
  return side;
}

/** Normalised ellipse distance for the lake: <1 inside water. */
export function lakeNorm(x, z) {
  const dx = (x - LAKE.cx) / LAKE.rx, dz = (z - LAKE.cz) / LAKE.rz;
  return Math.sqrt(dx * dx + dz * dz);
}

export function isWater(x, z) {
  return distToRiver(x, z) < RIVER.halfWidth || lakeNorm(x, z) < 1;
}

/**
 * Terrain height. Flat city at 0, with the river channel and lake basin
 * cut in. Everyone (terrain, water, bridges, props) must agree on this.
 */
export function terrainHeight(x, z) {
  let h = LEVELS.ground;
  const dr = distToRiver(x, z);
  const hw = RIVER.halfWidth;
  if (dr < hw) {
    const inner = hw - RIVER.bankSlope;
    if (dr <= inner) h = LEVELS.riverBed;
    else h = LEVELS.riverBed * ((hw - dr) / RIVER.bankSlope);
  }
  const ln = lakeNorm(x, z);
  if (ln < 1) {
    const t = Math.min(1, (1 - ln) / 0.18); // shore slope
    h = Math.min(h, LEVELS.lakeBed * t);
  }
  return h;
}

// =====================================================================
//  Plan generation
// =====================================================================
function roadTypeForIndex(i) {
  if (i % 4 === 0) return 'arterial';
  if (i % 2 === 0) return 'avenue';
  return 'street';
}

function inRect(x, z, r, pad = 0) {
  return x > r.minX + pad && x < r.maxX - pad && z > r.minZ + pad && z < r.maxZ - pad;
}

/** roadsV2 is the default (RFC 0001 P7). Old network, for comparison only until it is deleted: Node `ROADS_V2=0`, browser `?roads=v1`. */
export function roadsV2Flag() {
  try { if (typeof process !== 'undefined' && process.env && process.env.ROADS_V2) return process.env.ROADS_V2 !== '0'; } catch (e) { /* browser */ }
  try { return new URLSearchParams(location.search).get('roads') !== 'v1'; } catch (e) { return true; }
}

export function generatePlan(seed = SEED, opts = {}) {
  const V2 = !!(opts.roadsV2 ?? roadsV2Flag());
  const rng = mulberry32(seed);
  const lines = []; // centre-line coordinates, shared for x and z
  for (let i = 0; i <= N_CELLS; i++) lines.push(-HALF + i * CELL);

  // ---------------- Intersections ----------------
  const intersections = [];
  const ixId = (i, j) => j * (N_CELLS + 1) + i;
  for (let j = 0; j <= N_CELLS; j++) {
    for (let i = 0; i <= N_CELLS; i++) {
      const x = lines[i], z = lines[j];
      intersections.push({
        id: ixId(i, j), i, j, x, z,
        inWater: isWater(x, z),
        roads: [], // filled below (road ids)
        typeX: roadTypeForIndex(i), // type of the N-S road through it
        typeZ: roadTypeForIndex(j), // type of the E-W road through it
      });
    }
  }

  // ---------------- Road segments ----------------
  // Pass 1: candidate segments
  const cand = [];
  const addSeg = (aI, bI, type, axis) => {
    const a = intersections[aI], b = intersections[bI];
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if (inRect(mx, mz, LAKE.park, 1)) return; // lake park interior: no roads
    // River: only real crossings become bridges; roads that merely graze
    // the channel are dropped (they end at the embankment).
    let minD = Infinity;
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      minD = Math.min(minD, distToRiver(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t));
    }
    let isBridge = false;
    if (minD < RIVER.halfWidth + 3) {
      if (type === 'street') return;
      if (a.inWater && b.inWater) return;
      const crosses = riverSide(a.x, a.z) !== riverSide(b.x, b.z);
      if (!crosses && !a.inWater && !b.inWater) return;
      isBridge = true;
    }
    cand.push({ type, axis, a, b, isBridge });
  };
  for (let j = 0; j <= N_CELLS; j++)
    for (let i = 0; i < N_CELLS; i++) addSeg(ixId(i, j), ixId(i + 1, j), roadTypeForIndex(j), 'x');
  for (let i = 0; i <= N_CELLS; i++)
    for (let j = 0; j < N_CELLS; j++) addSeg(ixId(i, j), ixId(i, j + 1), roadTypeForIndex(i), 'z');

  // Pass 2: group consecutive bridge segments; a valid bridge starts and ends on dry land.
  const groups = [];
  {
    const used = new Set();
    for (const c of cand) {
      if (!c.isBridge || used.has(c)) continue;
      const g = [c]; used.add(c);
      let grew = true;
      while (grew) {
        grew = false;
        for (const o of cand) {
          if (!o.isBridge || used.has(o) || o.axis !== c.axis || o.type !== c.type) continue;
          if (g.some(q => (q.a === o.b && q.a.inWater) || (q.b === o.a && q.b.inWater))) { g.push(o); used.add(o); grew = true; }
        }
      }
      g.sort((p, q) => (p.a.x + p.a.z) - (q.a.x + q.a.z));
      const ok = !g[0].a.inWater && !g[g.length - 1].b.inWater;
      if (!ok) g.forEach(q => (q.dropped = true));
      else groups.push(g);
    }
  }

  // Pass 3: final road list
  const roads = [];
  for (const c of cand) {
    if (c.dropped) continue;
    const { a, b, type, axis } = c;
    const spec = ROAD_TYPES[type];
    c.id = roads.length;
    roads.push({
      id: c.id, type, axis, // axis 'x' = runs east-west, 'z' = runs north-south
      a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, // a is always west/north of b
      from: a.id, to: b.id,
      width: spec.width, carriageway: spec.carriageway, lanes: spec.lanes, sidewalk: spec.sidewalk,
      length: Math.hypot(b.x - a.x, b.z - a.z),
      isBridge: c.isBridge,
      hasRailAbove: axis === 'x' && a.z === RAILWAY.z,
      // ---- road data v2 (RFC 0001 B.6): optional fields, defaults == the legacy grid semantics (see AGENTS.md "道路数据 v2")
      dir: { x: (b.x - a.x) / Math.hypot(b.x - a.x, b.z - a.z), z: (b.z - a.z) / Math.hypot(b.x - a.x, b.z - a.z) }, // unit a->b
      kind: 'grid',
      ya: c.isBridge ? LEVELS.bridgeDeck : LEVELS.road, yb: c.isBridge ? LEVELS.bridgeDeck : LEVELS.road, // surface height at a / b
      lanesF: spec.lanes / 2, lanesB: spec.lanes / 2, // lanes per direction (F = a->b)
      median: 0, speed: spec.speed,
      oneway: 0, structure: c.isBridge ? 'bridge' : 'grade',
    });
    a.roads.push(c.id); b.roads.push(c.id);
  }
  const bridges = groups.map((g, id) => ({
    id, type: g[0].type, axis: g[0].axis, width: ROAD_TYPES[g[0].type].width,
    a: { x: g[0].a.x, z: g[0].a.z }, b: { x: g[g.length - 1].b.x, z: g[g.length - 1].b.z },
    roadIds: g.map(q => q.id), hasRailAbove: g[0].axis === 'x' && g[0].a.z === RAILWAY.z,
  }));

  // ---------------- Blocks ----------------
  const halfW = (i) => ROAD_TYPES[roadTypeForIndex(i)].width / 2;
  const blocks = [];
  for (let j = 0; j < N_CELLS; j++) {
    for (let i = 0; i < N_CELLS; i++) {
      const minX = lines[i] + halfW(i), maxX = lines[i + 1] - halfW(i + 1);
      const minZ = lines[j] + halfW(j), maxZ = lines[j + 1] - halfW(j + 1);
      const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
      blocks.push({ id: blocks.length, i, j, minX, maxX, minZ, maxZ, cx, cz,
        w: maxX - minX, d: maxZ - minZ, zone: null, landmark: null, lots: [] });
    }
  }
  const blockAt = (i, j) => blocks[j * N_CELLS + i];
  if (V2) widenB4Blocks(blocks, { lines, N_CELLS }); // RFC 0001 B.3: the 8-lane bridge + approaches (x -840..-360) widen the blocks beside z = 0

  // ---------------- Zoning ----------------
  const blockTouchesRiver = (b) => {
    const pts = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ], [b.cx, b.cz],
      [b.cx, b.minZ], [b.cx, b.maxZ], [b.minX, b.cz], [b.maxX, b.cz]];
    return pts.some(([x, z]) => distToRiver(x, z) < RIVER.halfWidth + 8);
  };
  const nearArterial = (b) => [b.i, b.i + 1].some(k => k % 4 === 0) || [b.j, b.j + 1].some(k => k % 4 === 0);

  for (const b of blocks) {
    const h = hash2(b.i, b.j, seed);
    const d = Math.hypot(b.cx - CENTER.x, b.cz - CENTER.z) + (hash2(b.i, b.j, seed + 7) - 0.5) * 160;
    if (inRect(b.cx, b.cz, LAKE.park)) b.zone = 'lakePark';
    else if (blockTouchesRiver(b)) b.zone = 'riverside';
    else if (b.cx > INDUSTRIAL.minX && b.cz > INDUSTRIAL.minZ && d > 900) b.zone = 'industrial';
    else if (d < 360) b.zone = 'cbd';
    else if (d < 780) b.zone = h < 0.55 ? 'commercial' : 'resHigh';
    else if (d < 1150) b.zone = nearArterial(b) && h < 0.35 ? 'commercial' : (h < 0.06 ? 'park' : h < 0.55 ? 'resHigh' : 'resLow');
    else b.zone = nearArterial(b) && h < 0.12 ? 'resHigh' : (h < 0.05 ? 'park' : 'resLow');
  }

  // Pocket parks: the profile asks for 18 parks + the lake; convert PARK_CONVERT inner resLow blocks (park zone)
  blocks.filter(b => b.zone === 'resLow' && !nearArterial(b))
    .sort((a, b) => hash2(a.i, a.j, seed + 77) - hash2(b.i, b.j, seed + 77))
    .slice(0, PL.PARK_CONVERT).forEach(b => { b.zone = 'park'; });

  // ---------------- Landmarks ----------------
  const landmarks = [];
  const takenBlocks = new Set();
  const BUILDABLE = new Set(['cbd', 'commercial', 'resHigh', 'resLow', 'industrial']);
  const findBlock = (tx, tz, zones = BUILDABLE, filter = () => true) => {
    let best = null, bd = Infinity;
    for (const b of blocks) {
      if (takenBlocks.has(b.id) || !zones.has(b.zone) || !filter(b)) continue;
      const d = Math.hypot(b.cx - tx, b.cz - tz);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  };
  const placeBlockLandmark = (type, name, tx, tz, zones, filter) => {
    const b = findBlock(tx, tz, zones, filter);
    if (!b) return null;
    takenBlocks.add(b.id);
    b.zone = 'civic';
    const lm = { id: landmarks.length, type, names: name, name: pickName(name), scale: 'block', blockId: b.id,
      x: b.cx, z: b.cz, w: b.w, d: b.d, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
    b.landmark = lm.id;
    landmarks.push(lm);
    return lm;
  };

  // Train station blocks: directly north of the railway, containing station x
  for (const st of RAILWAY.stations) {
    const i = Math.floor((st.x + HALF) / CELL), j = Math.floor((RAILWAY.z + HALF) / CELL) - 1;
    const b = blockAt(i, j);
    takenBlocks.add(b.id); b.zone = 'civic';
    const lm = { id: landmarks.length, type: 'trainStation', names: st.names, name: pickName(st.names), stationId: st.id, role: st.role, scale: 'block',
      blockId: b.id, x: b.cx, z: b.cz, w: b.w, d: b.d, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ,
      faces: 'south' };
    b.landmark = lm.id; landmarks.push(lm); st.blockId = b.id; st.landmarkId = lm.id;
  }
  // Station front plaza / bus terminal block south of central station is CBD anyway.

  const ANY = BUILDABLE;
  const RES = new Set(['resHigh', 'resLow']);
  placeBlockLandmark('cityHall', N('市政府', 'City Hall', '市役所'), -300, -420, ANY);
  placeBlockLandmark('government', N('政务服务中心', 'Government Complex', '合同庁舎'), -420, -540, ANY);
  placeBlockLandmark('policeHQ', N('公安局', 'Police HQ', '警察署'), -180, -540, ANY);
  placeBlockLandmark('fireStation', N('中央消防站', 'Central Fire Station', '中央消防署'), 300, -420, ANY);
  placeBlockLandmark('fireStation', N('西消防站', 'West Fire Station', '西消防署'), -1300, -700, ANY);
  placeBlockLandmark('fireStation', N('南消防站', 'South Fire Station', '南消防署'), 600, 1500, ANY);
  placeBlockLandmark('hospital', N('市民医院', 'City Hospital', '市民病院'), 420, -1250, ANY);
  placeBlockLandmark('hospital', N('南区综合医院', 'South General Hospital', '南総合病院'), -700, 1200, ANY);
  placeBlockLandmark('shoppingMall', N('微城购物中心', 'MicroMall', 'ミクロモール'), 1150, 420, ANY);
  placeBlockLandmark('shoppingMall', N('西部购物中心', 'West Shopping Center', '西ショッピングセンター'), -1450, 300, ANY);
  placeBlockLandmark('library', N('市图书馆', 'City Library', '市立図書館'), 1060, -640, ANY);
  placeBlockLandmark('museum', N('市美术馆', 'Art Museum', '市立美術館'), 1060, -880, ANY);
  placeBlockLandmark('stadium', N('综合体育公园', 'Sports Park', '総合運動公園'), -1200, -1500, ANY);
  placeBlockLandmark('university', N('微城大学', 'MicroTown University', '微町大学'), 1400, -1350, ANY);
  placeBlockLandmark('shrine', N('清虚观', 'Qingxu Taoist Temple', '清虚観'), -900, -1100, ANY);
  placeBlockLandmark('shrine', N('紫云观', 'Ziyun Taoist Temple', '紫雲観'), 1500, 1000, ANY);
  placeBlockLandmark('temple', N('光明禅寺', 'Guangming Chan Temple', '光明禅寺'), 200, -1600, ANY);
  placeBlockLandmark('temple', N('西林寺', 'Xilin Temple', '西林寺'), -1650, 1300, ANY);

  // Schools distributed on a coarse grid over residential areas
  const schoolTargets = [];
  for (let gz = -1500; gz <= 1500; gz += 750)
    for (let gx = -1500; gx <= 1500; gx += 750) schoolTargets.push([gx, gz]);
  let nE = 0, nJ = 0, nH = 0;
  schoolTargets.forEach(([x, z], k) => {
    if (Math.hypot(x - CENTER.x, z - CENTER.z) < 300) return;
    placeBlockLandmark('schoolElementary', N(`第${++nE}小学`, `Elementary School #${nE}`, `第${nE}小学校`), x + 120, z + 120, RES);
    if (k % 2 === 0) placeBlockLandmark('schoolJunior', N(`第${++nJ}中学`, `Junior High #${nJ}`, `第${nJ}中学校`), x - 240, z - 120, RES);
  });
  for (const [x, z] of [[-900, 300], [900, -300], [200, 1400]])
    placeBlockLandmark('schoolHigh', N(`第${++nH}高级中学`, `High School #${nH}`, `第${nH}高校`), x, z, RES);

  // Public buildings: park houses (公園館) in park blocks away from the river
  for (const [x, z] of [[-780, -1260], [1140, -300]])
    placeBlockLandmark('parkHouse', N('公园管理处', 'Park House', '公園館'), x, z, new Set(['park', 'riverside']),
      b => distToRiver(b.cx, b.cz) > RIVER.halfWidth + 60);
  // Community facilities: block-scale 公民館 stand for 居委会 / 社区卫生站 / 日间照料 / 文化活动室, and
  // every KINDERGARTEN_EVERY-th one is a 幼稚園 (schoolElementary renderer). Spread on a jittered grid
  // until the public-service count reaches the profile (200 x 1.04).
  {
    const nPublic = () => landmarks.filter(l => categoryOfUse(l.type) === 'public').length;
    const pts = [];
    for (let gz = -1800; gz <= 1800; gz += PL.COMMUNITY_STEP)
      for (let gx = -1800; gx <= 1800; gx += PL.COMMUNITY_STEP)
        pts.push([gx + (hash2(gx, gz, seed + 3) - 0.5) * 120, gz + (hash2(gz, gx, seed + 5) - 0.5) * 120]);
    pts.sort((a, b) => hash2(a[0] | 0, a[1] | 0, seed + 9) - hash2(b[0] | 0, b[1] | 0, seed + 9));
    let nC = 0, nK = 0;
    for (const [x, z] of pts) {
      if (nPublic() + PL.POLICE_BOXES >= COUNT.public) break;
      const kg = (nC + nK) % PL.KINDERGARTEN_EVERY === PL.KINDERGARTEN_EVERY - 1;
      const name = kg ? N(`第${nK + 1}幼儿园`, `Kindergarten #${nK + 1}`, `第${nK + 1}幼稚園`) : N(`社区活动中心 ${nC + 1}号`, `Community Hall #${nC + 1}`, `公民館 ${nC + 1}号`);
      const lm = placeBlockLandmark(kg ? 'schoolElementary' : 'communityHall', name, x, z, RES, bb => Math.hypot(bb.cx - x, bb.cz - z) < 130);
      if (lm) { if (kg) nK++; else nC++; }
    }
  }

  // ---------------- Transit sites + 公民館 reduction ----------------
  // Stations first (they reuse surplus 公民館 blocks next to their anchor), then keep ~5 halls and turn the
  // rest into library / stadium (体育館) / outlets (奥特莱斯, shoppingMall renderer). Landmark records are kept.
  const claimBlock = (b, type, name) => {
    takenBlocks.add(b.id); b.zone = 'civic';
    const lm = { id: landmarks.length, type, names: name, name: pickName(name), scale: 'block', blockId: b.id,
      x: b.cx, z: b.cz, w: b.w, d: b.d, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
    b.landmark = lm.id; landmarks.push(lm);
    return lm;
  };
  const transitSites = planTransitSites({ blocks, landmarks, takenBlocks, N_CELLS, HALF, claimBlock });
  {
    const halls = landmarks.filter(l => l.type === 'communityHall');
    const keep = new Set();
    for (const [tx, tz] of [[-1100, 700], [1100, 800], [-1000, -700], [1100, -1000], [0, 1300]]) {
      const h = halls.filter(l => !keep.has(l)).sort((a, b) => Math.hypot(a.x - tx, a.z - tz) - Math.hypot(b.x - tx, b.z - tz))[0];
      if (h) keep.add(h);
    }
    // dataset caps (totals incl. the existing ones): library 3, stadium 3, shopping malls 2 (the west one is the 奥特莱斯);
    // the other surplus halls go back to ordinary commercial / apartment blocks
    const extra = ['library', 'library', 'stadium', 'stadium'];
    const nm = { library: (n) => N(`图书馆 ${n}号馆`, `Library #${n}`, `図書館 ${n}号`), stadium: (n) => N(`体育馆 ${n}号`, `Gymnasium #${n}`, `体育館 ${n}号`) };
    const cnt = { library: 1, stadium: 1 };
    let nC = 0, k = 0;
    const removed = new Set();
    const west = landmarks.find(l => l.type === 'shoppingMall' && (l.names?.en || l.name).includes('West'));
    if (west) setNames(west, N('奥特莱斯', 'Outlets', 'アウトレット'));
    for (const lm of halls.sort((a, b) => hash2(a.id, 31, seed) - hash2(b.id, 31, seed))) {
      if (keep.has(lm)) { setNames(lm, N(`社区活动中心 ${++nC}号`, `Community Hall #${nC}`, `公民館 ${nC}号`)); continue; }
      if (k < extra.length) { const t = extra[k++]; lm.type = t; setNames(lm, nm[t](++cnt[t])); continue; }
      // back to ordinary use: arterial / avenue frontage -> commercial street, else apartment blocks
      const b = blocks[lm.blockId];
      const art = [b.i, b.i + 1].some(q => q % 4 === 0) || [b.j, b.j + 1].some(q => q % 4 === 0);
      const h = hash2(b.i, b.j, seed + 123);
      b.zone = (art ? h < 0.7 : h < 0.25) ? 'commercial' : h < 0.7 ? 'resHigh' : 'resLow';
      b.landmark = null; takenBlocks.delete(b.id); removed.add(lm);
    }
    // drop removed records and re-index landmark ids (blocks / stations follow)
    const left = landmarks.filter(l => !removed.has(l));
    landmarks.length = 0; landmarks.push(...left);
    landmarks.forEach((l, i) => { l.id = i; blocks[l.blockId].landmark = i; });
    for (const s of transitSites) s.landmarkId = blocks[s.blockId].landmark;
  }

  // ---------------- Industrial zone: down to the profile's factory / warehouse count ----------------
  // 68 industrial blocks x 2 sheds = 136 lots vs the dataset's 47: keep the blocks deepest in the south-east corner
  // (23 blocks x 2 + 1 x 1 = COUNT.industrial lots); the rest of the surplus goes back to the city: the blocks nearest the
  // centre become low-rise housing (resLow), the others a green belt (park). No industrial block lies within 300 m of a metro
  // station (the zone starts 600 m south of the line), so the compounds below are sourced from resLow / resHigh lots.
  const industrialReport = { before: blocks.filter(b => b.zone === 'industrial').length * 2, kept: 0, toResLow: 0, toPark: 0 };
  {
    const ind = blocks.filter(b => b.zone === 'industrial');
    const corner = (b) => Math.hypot(HALF - b.cx, HALF - b.cz);
    ind.sort((a, b) => corner(a) - corner(b));
    const keepN = Math.ceil(COUNT.industrial / 2);
    ind.forEach((b, k) => {
      if (k < keepN) { if (k === keepN - 1 && COUNT.industrial % 2) b.indLots = 1; return; }
      b.zone = k - keepN < IND_TO_RESLOW ? 'resLow' : 'park';
      b.fromIndustrial = true;
    });
    industrialReport.kept = COUNT.industrial;
    industrialReport.toResLow = Math.min(IND_TO_RESLOW, ind.length - keepN);
    industrialReport.toPark = ind.length - keepN - industrialReport.toResLow;
  }

  // ---------------- Lots (上海型 profile, see profile.js) ----------------
  // The dataset has ~1,100 large residential buildings and only ~20 offices for 150k people, so
  // most blocks hold ONE building set against a street edge (the rest of the block stays open
  // ground: courtyards / greens). Lots are not tiles of the whole block any more.
  const lots = [];
  const FLOOR_H = { office: 4.0, hotel: 3.6, residentialTower: 3.3, commercial: 4.2, mixed: 3.4,
    apartment: 3.1, apartmentLow: 3.0, house: 3.0, factory: 6.0, warehouse: 7.0, compound: COMPOUND_FLOOR_H };
  const weighted = (r, list) => {
    const tot = list.reduce((s, [, w]) => s + w, 0);
    let x = r * tot;
    for (const [u, w] of list) { if ((x -= w) <= 0) return u; }
    return list[list.length - 1][0];
  };
  const rng01 = (r, a, b) => a + (b - a) * r;
  const arterialSide = (b) => (b.i % 4 === 0 ? 'west' : (b.i + 1) % 4 === 0 ? 'east' : b.j % 4 === 0 ? 'north' : (b.j + 1) % 4 === 0 ? 'south' : null);
  const avenueSide = (b) => (b.i % 2 === 0 ? 'west' : (b.i + 1) % 2 === 0 ? 'east' : null);
  const addLot = (b, minX, minZ, w, d, use, floors, frontage, r, extra) => {
    const lot = { id: lots.length, blockId: b.id, minX, maxX: minX + w, minZ, maxZ: minZ + d,
      x: minX + w / 2, z: minZ + d / 2, w, d, use, floors,
      height: +(floors * FLOOR_H[use]).toFixed(1), seed: Math.floor(r() * 1e9), frontage, landmarkId: null, ...extra };
    lots.push(lot); b.lots.push(lot.id);
    return lot;
  };
  // building set flush against one block edge: `along` m of frontage, `depth` m deep
  const stripLot = (b, side, along, depth, use, floors, off, r, extra) => {
    along = Math.min(along, (side === 'north' || side === 'south' ? b.w : b.d) - 6);
    switch (side) {
      case 'north': return addLot(b, b.minX + (b.w - along) * off, b.minZ, along, depth, use, floors, side, r, extra);
      case 'south': return addLot(b, b.minX + (b.w - along) * off, b.maxZ - depth, along, depth, use, floors, side, r, extra);
      case 'west': return addLot(b, b.minX, b.minZ + (b.d - along) * off, depth, along, use, floors, side, r, extra);
      default: return addLot(b, b.maxX - depth, b.minZ + (b.d - along) * off, depth, along, use, floors, side, r, extra);
    }
  };
  const SIDES = ['north', 'east', 'south', 'west'];
  const opposite = { north: 'south', south: 'north', east: 'west', west: 'east' };
  // shop units on the frontage of a commercial / mixed lot (one shop door each)
  const shopUnitsOf = (use, lot) => {
    const span = lot.frontage === 'north' || lot.frontage === 'south' ? lot.w : lot.d;
    return use === 'commercial' ? Math.max(2, Math.min(16, Math.round(span / PL.SHOP_W_COMMERCIAL)))
      : Math.max(2, Math.min(12, Math.round(span / PL.SHOP_W_MIXED)));
  };
  // sort key for a stable pseudo-random pick
  const pick = (b, salt) => hash2(b.i, b.j, seed + salt);

  // low-rise house districts: a few resLow blocks (the only detached houses left, ~12% of residential lots)
  const resLowBlocks = blocks.filter(b => b.zone === 'resLow' && !b.fromIndustrial);
  const houseBlocks = new Set(resLowBlocks.filter(b => !arterialSide(b)).sort((a, b) => pick(a, 41) - pick(b, 41)).slice(0, PL.HOUSE_BLOCKS).map(b => b.id));

  for (const b of blocks) {
    if (b.zone === 'civic') {
      const lm = landmarks[b.landmark];
      const lot = { id: lots.length, blockId: b.id, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ,
        x: b.cx, z: b.cz, w: b.w, d: b.d, use: lm.type, landmarkId: lm.id, floors: 0, height: 0,
        seed: Math.floor(rng() * 1e9), frontage: null };
      lm.lotId = lot.id;
      lots.push(lot); b.lots.push(lot.id);
      continue;
    }
    const r = mulberry32(seed ^ (b.id * 7919));
    if (b.zone === 'cbd') {
      // 2 x 2 lots; towers, podium-mixed, shop-front commercial and hotels. Offices are assigned below (quota 22).
      const lw = b.w / 2, ld = b.d / 2;
      for (let rj = 0; rj < 2; rj++) for (let ci = 0; ci < 2; ci++) {
        const minX = b.minX + ci * lw, minZ = b.minZ + rj * ld;
        const use = weighted(r(), PL.CBD_USES);
        const dC = Math.hypot(minX + lw / 2 - CENTER.x, minZ + ld / 2 - CENTER.z);
        const boost = Math.max(0, 1 - dC / 450);
        const f01 = Math.min(1, Math.pow(r(), 1.5) * 0.8 + boost * 0.45);
        const fr = PL.FLOORS[use] || PL.FLOORS.mixed;
        const floors = Math.round(rng01(f01, fr[0], fr[1]));
        const frontage = rj === 0 ? 'north' : 'south';
        const lot = addLot(b, minX, minZ, lw, ld, use, floors, frontage, r);
        if (use === 'commercial' || use === 'mixed') lot.shopUnits = shopUnitsOf(use, lot);
        if (b.stationDir && (b.stationDir === 'north' ? rj === 0 : b.stationDir === 'south' ? rj === 1 : b.stationDir === 'west' ? ci === 0 : ci === 1)) {
          // block beside a transit station: shop front faces the station
          lot.use = 'commercial'; lot.floors = 2 + (lot.seed % 2); lot.height = +(lot.floors * FLOOR_H.commercial).toFixed(1);
          lot.frontage = b.stationDir; lot.stationShop = true; lot.shopUnits = shopUnitsOf('commercial', lot);
        }
      }
    } else if (b.zone === 'commercial') {
      // shop-front strips: 2 x 4 lots (~50 x 25 m), shop doors on the block-edge side
      const cols = 2, rows = 4, lw = b.w / cols, ld = b.d / rows;
      for (let rj = 0; rj < rows; rj++) for (let ci = 0; ci < cols; ci++) {
        let use = weighted(r(), PL.COMMERCIAL_USES);
        const rr = r(), rs = r();
        const faceStation = b.stationDir && (b.stationDir === 'north' ? rj === 0 : b.stationDir === 'south' ? rj === rows - 1
          : b.stationDir === 'west' ? ci === 0 : ci === cols - 1);
        if (faceStation) use = 'commercial';
        if (use === 'none') continue;
        const fr = PL.FLOORS[use];
        const floors = Math.round(rng01(rr, fr[0], fr[1]));
        const frontage = faceStation ? b.stationDir : rj === 0 ? 'north' : rj === rows - 1 ? 'south' : ci === 0 ? 'west' : 'east';
        const lot = addLot(b, b.minX + ci * lw, b.minZ + rj * ld, lw, ld, use, floors, frontage, r);
        lot.shopUnits = shopUnitsOf(use, lot); void rs;
        if (faceStation) lot.stationShop = true;
      }
    } else if (b.zone === 'resHigh' || b.zone === 'resLow') {
      const high = b.zone === 'resHigh';
      if (houseBlocks.has(b.id)) {
        const cols = 5, rows = 4, lw = b.w / cols, ld = b.d / rows;
        for (let rj = 0; rj < rows; rj++) for (let ci = 0; ci < cols; ci++) {
          const frontage = rj === 0 ? 'north' : rj === rows - 1 ? 'south' : ci === 0 ? 'west' : 'east';
          addLot(b, b.minX + ci * lw, b.minZ + rj * ld, lw, ld, 'house', 2 + Math.floor(r() * 2), frontage, r);
          r(); r();
        }
        continue;
      }
      const art = arterialSide(b), ave = avenueSide(b);
      const nLots = high ? (r() < PL.RESHIGH_TWO ? 2 : 1) : (r() < PL.RESLOW_TWO ? 2 : 1);
      const side0 = art || ave || SIDES[Math.floor(r() * 4)];
      const sides = nLots === 2 ? [side0, opposite[side0]] : [side0];
      sides.forEach((side, si) => {
        const rr = r(), ro = r(), rm = r(), rt = r();
        const onArt = art === side;
        let use = 'apartment';
        if (rt < (high ? PL.TOWER_HIGH : PL.TOWER_LOW)) use = 'residentialTower';
        else if (!high && rm < PL.OLD_LOW) use = 'apartmentLow';
        // street-shop (深圳-style) frontage on arterials / avenues: lower floors are shops
        if (use === 'apartment' && (onArt ? rm < PL.MIXED_ARTERIAL : (ave === side && rm < PL.MIXED_AVENUE))) use = 'mixed';
        const fr = PL.FLOORS[use + '_' + (high ? 'high' : 'low')] || PL.FLOORS[use];
        const floors = use === 'apartmentLow' ? 3 + Math.floor(rr * 2) : Math.round(rng01(rr, fr[0], fr[1]));
        const dims = use === 'residentialTower' ? PL.DIM_TOWER : use === 'apartmentLow' ? PL.DIM_LOW : (high ? PL.DIM_HIGH : PL.DIM_LOWRISE);
        const lot = stripLot(b, side, dims[0], dims[1], use, floors, ro, r);
        if (use === 'mixed') lot.shopUnits = shopUnitsOf(use, lot);
      });
    } else if (b.zone === 'industrial') {
      // two big sheds / factories per block (north + south edge), yard between them
      const dims = PL.DIM_INDUSTRIAL;
      for (const side of ['north', 'south'].slice(0, b.indLots || 2)) {
        const use = weighted(r(), [['factory', 1], ['warehouse', 1]]);
        stripLot(b, side, dims[0], dims[1], use, 1, 0.5, r);
      }
    }
  }

  // Residential compounds (高层小区) along the metro: replace generic lots of 6-8 blocks (see compounds.js)
  const compounds = planCompounds({ blocks, lots, landmarks, sites: transitSites, houseBlocks, seed, N_CELLS,
    distToRiver, riverHalf: RIVER.halfWidth, roadClass: roadTypeForIndex, m2PerPerson: PROFILE.M2_PER_PERSON, target: COMPOUND_TARGET });

  // roadsV2 (RFC 0001 P1): rebuild the road graph (boulevards, bridges, interchanges), then clip blocks / lots against it.
  // Runs before the offices / lot landmarks so nothing refers to a removed lot; draws no random numbers.
  let v2 = null;
  if (V2) {
    const protectedRects = lots.filter(l => l.landmarkId !== null || l.use === 'compound').map(l => ({ id: l.id, lotId: l.id, kind: l.use === 'compound' ? 'compound' : 'landmark', minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ }));
    v2 = buildRoadsV2({ intersections, groups, lines, ixId, ROAD_TYPES, LEVELS, HALF, CELL, N_CELLS, RIVER, LAKE, riverPoints, distToRiver, riverSide, lakeNorm,
      inRect, roadTypeForIndex, drivingSide: opts.drivingSide || getRegion().drivingSide, protectedRects });
    const residentsOfLot = (l) => l.use === 'compound' ? compounds[l.compoundId - 1].towers.filter(t => t.lotId === l.id).reduce((q, t) => q + t.residents, 0)
      : l.use === 'house' ? PROFILE.HOUSE_RESIDENTS
      : categoryOfUse(l.use) === 'residential' ? Math.round((PROFILE.lotGfa(l) - (l.use === 'mixed' ? PROFILE.MIXED_SHOP_SHARE * PROFILE.lotGfa(l) / l.floors : 0)) / PROFILE.M2_PER_PERSON) : 0;
    clipBlocksAndLots({ blocks, lots, landmarks, compounds, HALF, LAKE, inRect, riverPoints, distToRiver, shopUnitsOf, residentsOfLot }, v2);
    // v2 replaces the legacy graph in place (the arrays are shared with `plan`)
    roads.length = 0; roads.push(...v2.roads);
    bridges.length = 0; bridges.push(...v2.bridges);
    // compact the lots removed by the clip (ids stay dense; blocks / landmarks / compounds follow)
    const keepL = lots.filter(l => !l.drop), remapL = new Map();
    keepL.forEach((l, i) => remapL.set(l.id, i));
    // key of the random draws below: lots removed inland still count, so removing one does not reshuffle the whole city (#114)
    { let key = 0; for (const l of lots) { if (!l.drop) l.drawKey = key++; else if (l.keepKey) key++; } }
    for (const b of blocks) b.lots = [];
    keepL.forEach((l, i) => { l.id = i; blocks[l.blockId].lots.push(i); });
    for (const lm of landmarks) if (lm.lotId != null) lm.lotId = remapL.get(lm.lotId);
    for (const c of compounds) { c.lotIds = c.lotIds.map(id => remapL.get(id)); for (const t of c.towers) t.lotId = remapL.get(t.lotId); }
    lots.length = 0; lots.push(...keepL);
    v2.remapLot = remapL;
    for (const b of v2.boulevards) b.protectedSites = b.protectedSites.map(id => remapL.get(id)).filter(id => id !== undefined);
  }

  // Offices (quota 22 = 17 here + 5 banks): CBD towers nearest the centre, a few in the business zone
  {
    const dC = (l) => Math.hypot(l.x - CENTER.x, l.z - CENTER.z);
    const mk = (zone, n, f0, f1) => {
      const per = new Map();
      const cand = lots.filter(l => l.landmarkId === null && blocks[l.blockId].zone === zone && l.use !== 'residentialTower' && !l.stationShop)
        .sort((a, b) => dC(a) - dC(b));
      let done = 0;
      for (const l of cand) {
        if (done >= n) break;
        if ((per.get(l.blockId) || 0) >= 1) continue;
        per.set(l.blockId, 1);
        const f = Math.round(f0 + (f1 - f0) * (hash2(l.drawKey ?? l.id, 5, seed) ** 1.5));
        l.use = 'office'; l.floors = f; l.height = +(f * FLOOR_H.office).toFixed(1); delete l.shopUnits; done++;
      }
    };
    mk('cbd', PL.OFFICES_CBD, 8, 14);
    mk('commercial', PL.OFFICES_BIZ, 5, 9);
  }

  // Skyline: three supertall towers (超高层) on CBD office lots nearest the centre.
  // Rendered by buildings.js as bespoke original designs (lot.supertall = 1..3).
  {
    const cands = lots.filter(l => l.use === 'office' && blocks[l.blockId].zone === 'cbd')
      .sort((a, b) => Math.hypot(a.x - CENTER.x, a.z - CENTER.z) - Math.hypot(b.x - CENTER.x, b.z - CENTER.z));
    const picked = [];
    for (const l of cands) {
      if (picked.some(p => p.blockId === l.blockId || Math.hypot(p.x - l.x, p.z - l.z) < 150)) continue;
      picked.push(l);
      if (picked.length === 3) break;
    }
    [118, 92, 74].forEach((f, k) => {
      const l = picked[k]; if (!l) return;
      l.floors = f; l.height = +(f * 4.0).toFixed(1); l.supertall = k + 1;
    });
  }

  // Lot-scale landmarks (re-assign a generic lot)
  const takenLots = new Set();
  const placeLotLandmark = (type, name, tx, tz, zones, floors = 2) => {
    let best = null, bd = Infinity;
    for (const l of lots) {
      if (l.landmarkId !== null || takenLots.has(l.id) || l.supertall || l.use === 'office' || l.use === 'compound') continue;
      if (!zones.has(blocks[l.blockId].zone)) continue;
      const d = Math.hypot(l.x - tx, l.z - tz);
      if (d < bd) { bd = d; best = l; }
    }
    if (!best) return null;
    takenLots.add(best.id);
    const lm = { id: landmarks.length, type, names: name, name: pickName(name), scale: 'lot', blockId: best.blockId, lotId: best.id,
      x: best.x, z: best.z, w: best.w, d: best.d, minX: best.minX, maxX: best.maxX, minZ: best.minZ, maxZ: best.maxZ,
      frontage: best.frontage };
    best.use = type; best.landmarkId = lm.id; best.floors = floors; best.height = floors * 4;
    delete best.shopUnits;
    landmarks.push(lm);
    return lm;
  };
  const Z = (...z) => new Set(z);
  placeLotLandmark('departmentStore', N('中央百货大楼', 'Central Dept. Store', '中央百貨店'), 60, 80, Z('cbd'), 9);
  placeLotLandmark('departmentStore', N('站前百货', 'Station Dept. Store', '駅前百貨店'), -120, 80, Z('cbd'), 8);
  for (const [x, z, n] of [[180, -180, 1], [-200, 120, 2], [300, 200, 3]])
    placeLotLandmark('bank', N(`微城银行 ${n}号支行`, `MicroBank #${n}`, `微町銀行 ${n}号店`), x, z, Z('cbd'), 8);
  placeLotLandmark('bank', N('信用社', 'Credit Union', '信用金庫'), -700, -700, Z('commercial', 'resHigh'), 4);
  placeLotLandmark('bank', N('信用社', 'Credit Union', '信用金庫'), 700, 700, Z('commercial', 'resHigh'), 4);
  placeLotLandmark('postOffice', N('中央邮政局', 'Central Post Office', '中央郵便局'), 180, 60, Z('cbd', 'commercial'), 4);
  placeLotLandmark('postOffice', N('北区邮政局', 'North Post Office', '北郵便局'), -300, -1200, Z('commercial', 'resHigh', 'resLow'), 2);
  placeLotLandmark('postOffice', N('南区邮政局', 'South Post Office', '南郵便局'), 300, 900, Z('commercial', 'resHigh', 'resLow'), 2);
  for (const [x, z] of [[-60, 120], [240, -60], [-260, -60], [120, 300], [-120, -300]])
    placeLotLandmark('parkingGarage', N('立体停车楼', 'Parking Garage', '立体駐車場'), x, z, Z('cbd', 'commercial'), 6);
  // Police boxes (交番) – one near each station + spread
  for (const [x, z] of [[60, 70], [-1260, 70], [1260, 70], [-900, -900], [900, 900], [-1000, 900], [1000, -300], [0, 1400], [0, -1400]])
    placeLotLandmark('policeBox', N('警务亭', 'Police Box', '交番'), x, z, Z('commercial', 'resHigh', 'resLow', 'cbd'), 1);
  // Supermarkets, surface parking, convenience stores spread on a grid
  let k = 0;
  for (let gz = -1650; gz <= 1650; gz += 550) {
    for (let gx = -1650; gx <= 1650; gx += 550) {
      const hx = gx + (hash2(gx, gz, seed) - 0.5) * 200, hz = gz + (hash2(gz, gx, seed) - 0.5) * 200;
      if (k % 2 === 0) placeLotLandmark('supermarket', N('超市', 'Supermarket', 'スーパー'), hx, hz, Z('commercial', 'resHigh', 'resLow'), 1);
      placeLotLandmark('parkingLot', N('停车场', 'Parking', '月極駐車場'), hx + 150, hz - 90, Z('commercial', 'resHigh', 'resLow', 'cbd'), 0);
      k++;
    }
  }
  for (let gz = -1700; gz <= 1700; gz += PL.CONV_STEP)
    for (let gx = -1700; gx <= 1700; gx += PL.CONV_STEP)
      placeLotLandmark('convenienceStore', N('便利店', 'Convenience Store', 'コンビニ'), gx + 60, gz + 60, Z('commercial', 'resHigh', 'resLow', 'cbd'), 1);

  // Social parking / bus depots / charging pockets: top up the transport & municipal count
  {
    const nT = () => landmarks.filter(l => categoryOfUse(l.type) === 'transport').length;
    const pts = [];
    for (let gz = -1650; gz <= 1650; gz += 230)
      for (let gx = -1650; gx <= 1650; gx += 230)
        pts.push([gx + (hash2(gx, gz, seed + 13) - 0.5) * 140, gz + (hash2(gz, gx, seed + 15) - 0.5) * 140]);
    pts.sort((a, b) => hash2(a[0] | 0, a[1] | 0, seed + 19) - hash2(b[0] | 0, b[1] | 0, seed + 19));
    for (const [x, z] of pts) {
      if (nT() >= COUNT.transport) break;
      placeLotLandmark('parkingLot', N('公共停车场', 'Public Parking', '公共駐車場'), x, z, Z('commercial', 'resHigh', 'resLow', 'cbd'), 0);
    }
  }

  // ---------------- Quotas, compaction, tiers ----------------
  {
    const drop = (l) => { l.drop = true; };
    const isRes = (l) => categoryOfUse(l.use) === 'residential';
    // industrial: every industrial block stays built up (visual fill; count exceeds the profile, see report)
    // residential: trim the surplus (plain apartments first, random order)
    const rnd = (l, s) => hash2(l.drawKey ?? l.id, s, seed);
    const alive = (f) => lots.filter(l => !l.drop && f(l));
    let over = alive(isRes).length - COUNT.residential;
    if (over > 0) alive(l => l.landmarkId === null && (l.use === 'apartment' || l.use === 'apartmentLow') && blocks[l.blockId].zone === 'resLow')
      .sort((a, b) => rnd(a, 1) - rnd(b, 1)).slice(0, over).forEach(drop);
    // population window 150k-165k: the compounds and the converted industrial blocks add housing, so thin out the
    // plain low-rise apartments of resLow blocks (random order) until the estimate is POP_TARGET
    {
      const resOf = (l) => l.use === 'compound' ? compounds[l.compoundId - 1].towers.filter(t => t.lotId === l.id).reduce((q, t) => q + t.residents, 0)
        : l.use === 'house' ? PROFILE.HOUSE_RESIDENTS
        : categoryOfUse(l.use) === 'residential' ? Math.round((PROFILE.lotGfa(l) - (l.use === 'mixed' ? PROFILE.MIXED_SHOP_SHARE * PROFILE.lotGfa(l) / l.floors : 0)) / PROFILE.M2_PER_PERSON) : 0;
      let pop = alive(() => true).reduce((q, l) => q + resOf(l), 0);
      const pool = alive(l => l.landmarkId === null && (l.use === 'apartment' || l.use === 'apartmentLow') && blocks[l.blockId].zone === 'resLow')
        .sort((a, b) => rnd(a, 3) - rnd(b, 3));
      for (const l of pool) { if (pop <= POP_TARGET) break; pop -= resOf(l); drop(l); }
    }
    // shop units: trim surplus shop-front strips
    const unitsOf = (l) => (l.shopUnits || (['supermarket', 'convenienceStore', 'shoppingMall', 'departmentStore'].includes(l.use) ? 1 : 0));
    const units = () => alive(() => true).reduce((s, l) => s + unitsOf(l), 0);
    let u = units() - PROFILE.SHOP_UNITS_TARGET;
    if (u > 0) {
      for (const l of alive(l => l.use === 'commercial' && l.landmarkId === null && !l.stationShop).sort((a, b) => rnd(a, 2) - rnd(b, 2))) {
        if (u <= 0) break;
        drop(l); u -= l.shopUnits;
      }
    }
    // compaction (ids stay dense; blocks / landmarks follow)
    const keep = lots.filter(l => !l.drop);
    const remap = new Map();
    keep.forEach((l, i) => remap.set(l.id, i));
    for (const b of blocks) b.lots = [];
    keep.forEach((l, i) => { l.id = i; blocks[l.blockId].lots.push(i); });
    for (const lm of landmarks) if (lm.lotId != null) lm.lotId = remap.get(lm.lotId);
    for (const c of compounds) { // compounds follow the compaction (their lots are never dropped)
      c.lotIds = c.lotIds.map(id => remap.get(id));
      for (const t of c.towers) t.lotId = remap.get(t.lotId);
    }
    lots.length = 0; lots.push(...keep);
    for (const l of lots) delete l.drawKey;
  }
  // tiers by quota (dataset 4.1 / 4.3 上海), ranked by a prestige score so tall / central / large come first
  {
    const noise = (l) => (l.seed % 1000) / 1000;
    const dCen = (l) => Math.hypot(l.x - CENTER.x, l.z - CENTER.z);
    const assign = (cat, arr, score) => {
      const pct = PROFILE.TIER[cat];
      const s = arr.map(l => [l, score(l)]).sort((a, b) => b[1] - a[1]);
      const n = s.length, nh = Math.round(n * pct[0] / 100), nl = Math.round(n * pct[2] / 100);
      s.forEach(([l], i) => { l._t = i < nh ? 'high' : i >= n - nl ? 'low' : 'mid'; });
    };
    const byCat = {};
    for (const l of lots) { const c = categoryOfUse(l.use); if (c) (byCat[c] = byCat[c] || []).push(l); }
    const setTier = (arr, f = 'tier') => arr.forEach(l => { l[f] = l._t; delete l._t; });
    assign('residential', byCat.residential || [], l =>
      -dCen(l) / 1500 + noise(l) * 1.1 + (l.use === 'residentialTower' ? 0.9 : 0) - (l.use === 'apartmentLow' ? 9 : 0)
      - (l.use === 'mixed' ? 0.25 : 0) + (blocks[l.blockId].zone === 'resHigh' ? 0.15 : 0));
    setTier(byCat.residential || []);
    assign('office', byCat.office || [], l => (l.supertall ? 99 : 0) - dCen(l) / 1000 + noise(l) * 0.8);
    setTier(byCat.office || []);
    assign('public', byCat.public || [], l => PROFILE.lotGfa(l) + noise(l) * 1500); setTier(byCat.public || []);
    assign('industrial', byCat.industrial || [], l => noise(l)); setTier(byCat.industrial || []);
    assign('transport', byCat.transport || [], l => PROFILE.lotGfa(l) + noise(l) * 800); setTier(byCat.transport || []);
    // inns: economy hotels / minsu on mixed lots, to reach the lodging count with the hotel lots
    const nHotel = (byCat.lodging || []).length, needInn = Math.max(0, COUNT.lodging - nHotel);
    (byCat.residential || []).filter(l => l.use === 'mixed').sort((a, b) => hash2(a.id, 8, seed) - hash2(b.id, 8, seed))
      .slice(0, needInn).forEach(l => { l.inn = true; });
    const innLots = (byCat.residential || []).filter(l => l.inn), hotels = byCat.lodging || [];
    assign('lodging', hotels.concat(innLots), l => -dCen(l) / 1000 + noise(l) - (l.inn ? 5 : 0));
    hotels.forEach(l => { l.tier = l._t; delete l._t; });
    innLots.forEach(l => { l.innTier = l._t; delete l._t; });
  }

  // ---------------- Population & statistics ----------------
  // residents = residential GFA / 33 m2 (dataset 495万㎡ / 15万人); mixed buildings: ground floor is shops
  let population = 0, jobs = 0;
  for (const l of lots) {
    const g = PROFILE.lotGfa(l);
    if (l.use === 'compound') l.residents = compounds[l.compoundId - 1].towers.filter(t => t.lotId === l.id).reduce((q, t) => q + t.residents, 0);
    else if (l.use === 'house') l.residents = PROFILE.HOUSE_RESIDENTS;
    else if (categoryOfUse(l.use) === 'residential') l.residents = Math.round((g - (l.use === 'mixed' ? PROFILE.MIXED_SHOP_SHARE * g / l.floors : 0)) / PROFILE.M2_PER_PERSON);
    else l.residents = 0;
    population += l.residents;
    const c = categoryOfUse(l.use);
    if (c === 'shop' || c === 'office' || c === 'lodging') jobs += Math.round(g / 18);
    else if (l.use === 'mixed') jobs += Math.round(g / l.floors / 18);
    else if (c === 'public' || c === 'industrial' || c === 'transport' || c === 'retail') jobs += Math.round(g / 40);
  }
  const countBy = (arr, key) => arr.reduce((m, o) => ((m[o[key]] = (m[o[key]] || 0) + 1), m), {});

  const plan = {
    seed, CELL, N_CELLS, WORLD_SIZE, HALF, LEVELS, ROAD_TYPES,
    ...(V2 ? roadsV2Plan(v2, LEVELS, ROAD_TYPES) : {}),
    lines, intersections, roads, bridges, blocks, lots, landmarks, compounds,
    river: { ...RIVER, points: riverPoints },
    lake: LAKE,
    railway: { ...RAILWAY, deprecated: true, note: 'kept for compatibility; plan.transit supersedes it (see plan.transit.notes.replaces)' },
    center: CENTER,
    stats: {
      population, jobs,
      buildings: lots.filter(l => l.use !== 'parkingLot').length,
      roadsKm: +(roads.reduce((s, r) => s + r.length, 0) / 1000).toFixed(1),
      bridges: bridges.length,
      zones: countBy(blocks, 'zone'),
      uses: countBy(lots, 'use'),
      compounds: { count: compounds.length, towers: compounds.reduce((q, c) => q + c.towers.length, 0),
        residents: compounds.reduce((q, c) => q + c.residents, 0), vacancy: compounds.map(c => c.vacancy), industrial: industrialReport },
    },
  };
  // Block-scale landmarks get a single shared facing (exterior and doors read the same value).
  for (const lm of landmarks) {
    if (lm.scale === 'block' && !lm.faces) {
      const h = Math.floor(hash2(lm.id, lm.blockId, seed) * 4) % 4;
      lm.faces = ['south', 'east', 'north', 'west'][h];
    }
  }
  plan.doors = generateDoors(plan);
  plan.transit = buildTransit(plan, transitSites); // pushes station doors after the generated ones
  plan.facilities = buildFacilities(plan);          // after transit: avoids sunken plazas
  plan.stats.facilities = countFacilities(plan.facilities);
  plan.districts = buildDistricts(plan);           // after transit: stations get a districtId too (derived only, no RNG)
  plan.stats.districts = plan.districts.map(d => ({ key: d.key, name: d.name, blocks: d.stats.blocks, population: d.stats.population, stations: d.stats.stations }));
  for (const c of compounds) { // station ids are known only now
    const st = plan.transit.stations.find(q => `${q.anchor.x},${q.anchor.z}` === c.stationKey);
    c.stationId = st ? st.id : null; delete c.stationKey;
  }
  // profile summary: PROFILE does not know use 'compound', so hand it an equivalent lot list (one residentialTower per tower,
  // one 2-storey commercial lot for the podium shops) - same GFA / residents / shop doors, nothing is mutated
  {
    const proxy = [];
    for (const l of lots) {
      if (l.use !== 'compound') { proxy.push(l); continue; }
      const c = compounds[l.compoundId - 1];
      for (const t of c.towers.filter(q => q.lotId === l.id)) {
        proxy.push({ ...l, id: -1 - proxy.length, use: 'residentialTower', x: t.x, z: t.z, w: t.w, d: t.d, floors: t.floors, height: t.floors * COMPOUND_FLOOR_H,
          residents: t.residents, tier: l.tier || (t.floors > 28 ? 'high' : 'mid'), shopUnits: 0 });
      }
      if (l.shopUnits) proxy.push({ ...l, use: 'commercial', w: c.podium.w, d: c.podium.d, floors: 2, height: 8, tier: 'mid' });
    }
    plan.stats.profile = PROFILE.summarize({ ...plan, lots: proxy });
  }
  return plan;
}

// Convenience singleton
let _plan = null;
export function getPlan() { return _plan || (_plan = generatePlan()); }
