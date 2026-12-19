// Pure-Node plan invariants + spatial parity check (Issue #83 / #81 Step 2):
//   node scripts/planCheck.mjs [points=200000]
//
// Verifies:
//   1. Plan integrity invariants (roads, doors, metroEntranceRects, HOLLOW_S4_KEEPOUT, transit piers, landmarks).
//   2. Assertion A (200k points): districts/kit.js placeable(x, z, r) vs
//      spatial.placeable(x, z, r, { district: d, legacyKitCompat: true }) === 0 diffs.
//   3. Assertion B (200k points): default spatial.placeable(x, z, r, { district: d }) vs
//      normalised reference oracle (metro + S4 keepouts + multi-cell hollow scan) === 0 diffs.
//   4. Explicit SpatialClaims unit assertions (CLAIM_TAGS, claim, removeClaim, query, hasClaim,
//      checkDoors, checkCustomClaims, summary, getSpatial).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generatePlan, terrainHeight } from '../src/plan/cityPlan.js';
import { createRoadQuery } from '../src/plan/roadQuery.js';
import { getColliders } from '../src/core/colliders.js';
import { CLAIM_TAGS, createSpatial, getSpatial } from '../src/core/spatial.js';
import { mulberry32 } from '../src/core/rng.js';
import { createDistrictKit } from '../src/districts/kit.js';
import { createTerrainProbe } from '../src/districts/dry.js';
import { metroEntranceRects } from '../src/hollow/city/metro.js';
import { HOLLOW_S4_KEEPOUT } from '../src/hollow/samples/metroStationInfo.js';
import { hollowShopLots, hollowPublicLots } from '../src/hollow/lots.js';

const tStart = performance.now();
const N = Math.max(1, parseInt(process.argv[2] || '200000', 10));
const plan = generatePlan();
const rq = createRoadQuery(plan, { terrainHeight });
const HALF = plan.HALF;
const errors = [];

const normRect = (q) => ({
  minX: q.minX ?? q.x0,
  maxX: q.maxX ?? q.x1,
  minZ: q.minZ ?? q.z0,
  maxZ: q.maxZ ?? q.z1,
});
const inRect = (x, z, r, q) => x + r > q.minX && x - r < q.maxX && z + r > q.minZ && z - r < q.maxZ;

// =====================================================================
//  1. Plan Invariants
// =====================================================================
const ixIds = new Set(plan.intersections.map((ix) => ix.id));
let badRoads = 0;
for (const r of plan.roads) {
  if (!ixIds.has(r.from) || !ixIds.has(r.to) || !(r.length > 0)) badRoads++;
}
if (badRoads) errors.push(`roads invalid: ${badRoads}`);

let badDoors = 0, outBoundsDoors = 0, badLotDoors = 0, nullLotDoors = 0;
for (const d of plan.doors) {
  if (!Number.isFinite(d.x) || !Number.isFinite(d.z)) badDoors++;
  else if (Math.abs(d.x) > HALF || Math.abs(d.z) > HALF) outBoundsDoors++;
  if (typeof d.lotId === 'number' && d.lotId >= 0) {
    if (!plan.lots[d.lotId]) badLotDoors++;
  } else {
    nullLotDoors++;
  }
}
if (badDoors || outBoundsDoors || badLotDoors) {
  errors.push(`doors invalid: nonFinite=${badDoors} outOfBounds=${outBoundsDoors} badLotId=${badLotDoors}`);
}

const metroRaw = metroEntranceRects(plan) || [];
const hasS4 = (plan.transit?.stations || []).some((s) => s.id === 'S4');
const s4Raw = hasS4 ? HOLLOW_S4_KEEPOUT : [];
let badMetro = 0;
const metroNorm = [];
const s4Norm = [];
for (const q of metroRaw) {
  const n = normRect(q);
  if (!(Number.isFinite(n.minX) && Number.isFinite(n.maxX) && Number.isFinite(n.minZ) && Number.isFinite(n.maxZ) && n.minX < n.maxX && n.minZ < n.maxZ)) badMetro++;
  else metroNorm.push(n);
}
for (const q of s4Raw) {
  const n = normRect(q);
  if (!(Number.isFinite(n.minX) && Number.isFinite(n.maxX) && Number.isFinite(n.minZ) && Number.isFinite(n.maxZ) && n.minX < n.maxX && n.minZ < n.maxZ)) badMetro++;
  else s4Norm.push(n);
}
if (badMetro) errors.push(`metro/S4 keepout rects invalid: ${badMetro}`);

const piers = plan.transit?.piers || [];
let pierOnCw = 0;
for (const p of piers) {
  if (!rq.clearOfCarriageway(p.x, p.z, p.r || 0.8)) pierOnCw++;
}
if (pierOnCw) errors.push(`transit piers on carriageway: ${pierOnCw}`);

let badLandmarks = 0;
for (const lm of plan.landmarks || []) {
  if (typeof lm.lotId !== 'number' || !plan.lots[lm.lotId]) badLandmarks++;
}
if (badLandmarks) errors.push(`landmarks with invalid lotId: ${badLandmarks}`);

console.log(
  `[invariants] roads=${plan.roads.length} (bad=${badRoads})  doors=${plan.doors.length} (bad=${badDoors}, out=${outBoundsDoors}, badLot=${badLotDoors}, nullLot=${nullLotDoors})  ` +
  `metroRects=${metroNorm.length}+S4:${s4Norm.length} (bad=${badMetro})  piers=${piers.length} (onCw=${pierOnCw})  landmarks=${(plan.landmarks || []).length} (bad=${badLandmarks})`
);

// =====================================================================
//  2. Realistic Populated Context
// =====================================================================
const ctx = {
  THREE,
  plan,
  terrainHeight,
  roadQuery: rq,
  colliders: [],
  layers: new Map(),
  buildingRegistry: [],
};

// Populate realistic building AABBs for lots (skip hollow public/shop footprints so hollow tests stay sharp)
const shopLots = hollowShopLots(plan);
const pubLots = hollowPublicLots(plan);
for (const lot of plan.lots) {
  if (shopLots.has(lot.id) || pubLots.has(lot.id)) continue;
  const pad = Math.min(2, lot.w * 0.1, lot.d * 0.1);
  if (lot.w <= pad * 2 + 1 || lot.d <= pad * 2 + 1) continue;
  ctx.buildingRegistry.push({
    lotId: lot.id,
    use: lot.use,
    boxes: [{
      minX: lot.minX + pad,
      maxX: lot.maxX - pad,
      minZ: lot.minZ + pad,
      maxZ: lot.maxZ - pad,
      y0: 0,
      y1: lot.height || 12,
      role: 'wall',
    }],
  });
}

// Populate ctx.hollow.entries from real hollowShopLots, hollowPublicLots, and metro rects
// (plus boundary entries straddling a 40 m grid line and a district border to exercise edge cases)
const hollowEntries = new Map();
for (const lotId of shopLots.keys()) {
  const lot = plan.lots[lotId];
  if (!lot) continue;
  hollowEntries.set(`shop:${lotId}`, {
    id: `shop:${lotId}`,
    def: { kind: 'shop' },
    bounds: { minX: lot.minX, maxX: lot.maxX, minZ: lot.minZ, maxZ: lot.maxZ, y0: 0, y1: 4.4 },
  });
}
for (const [lotId, h] of pubLots.entries()) {
  if (!h.bounds) continue;
  hollowEntries.set(`pub:${lotId}`, {
    id: `pub:${lotId}`,
    def: { kind: 'public' },
    bounds: { ...h.bounds },
  });
}
for (let i = 0; i < metroNorm.length; i++) {
  const q = metroNorm[i];
  hollowEntries.set(`metro:bounds:${i}`, {
    id: `metro:bounds:${i}`,
    def: { kind: 'metro' },
    bounds: { minX: q.minX + 1, maxX: q.maxX - 1, minZ: q.minZ + 1, maxZ: q.maxZ - 1, y0: -12, y1: 3 },
  });
}
// Synthetic hollow entry sitting right up against a 40 m cell edge inside MC (x=120) so points at x=120.4, r=0.6 cross the boundary
hollowEntries.set('edge:cell40', {
  id: 'edge:cell40',
  def: { kind: 'custom' },
  bounds: { minX: 112, maxX: 119.8, minZ: 100, maxZ: 118, y0: 0, y1: 4 },
});
ctx.hollow = { entries: hollowEntries };

const col = getColliders(ctx);
// Add prop/edge-height dynamic collider boxes (tests y0 < 2 && y1 > 0.3 exact inequalities)
col.addSet('sample:props', [
  { minX: -205, maxX: -199, minZ: -205, maxZ: -199, y0: 0, y1: 1.8, role: 'prop' },      // active
  { minX: -190, maxX: -184, minZ: -205, maxZ: -199, y0: 2.0, y1: 4.5, role: 'prop' },    // y0 === 2 (ignored)
  { minX: -175, maxX: -169, minZ: -205, maxZ: -199, y0: -1.0, y1: 0.3, role: 'prop' },   // y1 === 0.3 (ignored)
  { minX: 50, maxX: 56, minZ: 50, maxZ: 56, y0: 1.9, y1: 2.5, role: 'prop' },            // active
  { minX: 60, maxX: 64, minZ: 50, maxZ: 54, y0: 0, y1: 0.35, role: 'prop' },             // active
]);
// Add sample terrain holes inside MC, NC, and SW
const sampleHoles = [
  { minX: 100, maxX: 124, minZ: -80, maxZ: -56 },
  { minX: -140, maxX: -116, minZ: -900, maxZ: -876 },
  { minX: -900, maxX: -876, minZ: 900, maxZ: 924 },
];
col.addHole('sample:holes', sampleHoles);
col.ensure();

// Mount spatial lazily (simulating main.js order) then inspect summary
const spatial = getSpatial(ctx);
assert.equal(ctx.spatial, spatial, 'getSpatial must memoize onto ctx.spatial');
const sum = spatial.summary();
console.log('[spatial.summary]', JSON.stringify(sum));
assert.equal(sum.metroKeepouts, metroNorm.length + s4Norm.length);
assert.equal(sum.hollowEntries, hollowEntries.size);
assert.equal(sum.piers, piers.length);
assert.equal(sum.doors, plan.doors.length);
assert.equal(sum.hasColliderHoles, true);
assert.equal(sum.customClaims, 0);

// Prepare district kits + normalised reference oracle
const kits = plan.districts.map((d) => ({ d, kit: createDistrictKit(ctx, d) }));
const heightAt = createTerrainProbe(ctx);
const HG = 40;
const hKey = (i, j) => (i + 512) * 2048 + (j + 512);
const oracleHollowGrid = new Map();
for (const e of hollowEntries.values()) {
  const q = e.bounds;
  for (let i = Math.floor(q.minX / HG); i <= Math.floor(q.maxX / HG); i++) {
    for (let j = Math.floor(q.minZ / HG); j <= Math.floor(q.maxZ / HG); j++) {
      const k = hKey(i, j);
      let a = oracleHollowGrid.get(k);
      if (!a) oracleHollowGrid.set(k, (a = []));
      a.push(q);
    }
  }
}
function hitCollider(x, z, r) {
  for (let i = Math.floor((x - r) / HG); i <= Math.floor((x + r) / HG); i++) {
    for (let j = Math.floor((z - r) / HG); j <= Math.floor((z + r) / HG); j++) {
      const a = col.cell(i, j);
      if (!a) continue;
      for (let m = 0; m < a.length; m++) {
        const b = a[m];
        if (b.y0 < 2 && b.y1 > 0.3 && inRect(x, z, r, b)) return true;
      }
    }
  }
  return false;
}
function oraclePlaceable(x, z, r, d, stats) {
  if (!inRect(x, z, -r, d.rect)) { stats.outRect++; return false; }
  if (rq.onCarriageway(x, z, 0.5)) { stats.cw++; return false; }
  if (Math.abs(heightAt(x, z)) > 0.3) { stats.terrain++; return false; }
  for (let i = 0; i < metroNorm.length; i++) if (inRect(x, z, r + 1, metroNorm[i])) { stats.metro++; return false; }
  for (let i = 0; i < s4Norm.length; i++) if (inRect(x, z, r + 1, s4Norm[i])) { stats.s4++; return false; }
  if (col.hasHoles && col.inHole(x, z)) { stats.hole++; return false; }
  const pad = r + 0.5;
  for (let i = Math.floor((x - pad) / HG); i <= Math.floor((x + pad) / HG); i++) {
    for (let j = Math.floor((z - pad) / HG); j <= Math.floor((z + pad) / HG); j++) {
      const a = oracleHollowGrid.get(hKey(i, j));
      if (!a) continue;
      for (let m = 0; m < a.length; m++) if (inRect(x, z, pad, a[m])) { stats.hollow++; return false; }
    }
  }
  if (hitCollider(x, z, r)) { stats.col++; return false; }
  return true;
}

// =====================================================================
//  3. 200,000-Point Deterministic Parity Tests
// =====================================================================
const rng = mulberry32(20261219);
const U = (a, b) => a + (b - a) * rng();
const RADII = [0.3, 0.6, 1.2, 2.5];
const hollowList = [...hollowEntries.values()].map((e) => e.bounds);
const mcIdx = Math.max(0, kits.findIndex((k) => k.d.key === 'MC'));

function districtAt(x, z) {
  for (let i = 0; i < kits.length; i++) {
    const r = kits[i].d.rect;
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return kits[i];
  }
  return kits[mcIdx];
}

let diffsA = 0, diffsB = 0;
let firstA = null, firstB = null;
let trueA = 0, falseA = 0, trueB = 0, falseB = 0;
let diffMetro = 0, diffS4 = 0, diffHollowBorder = 0;
const hitStats = { outRect: 0, cw: 0, terrain: 0, metro: 0, s4: 0, hole: 0, hollow: 0, col: 0 };

for (let n = 0; n < N; n++) {
  const r = RADII[Math.floor(rng() * RADII.length)];
  const p = rng();
  let x, z, entry;
  if (p < 0.45) {
    entry = kits[n % kits.length];
    const rc = entry.d.rect;
    x = U(rc.minX - 5, rc.maxX + 5);
    z = U(rc.minZ - 5, rc.maxZ + 5);
  } else if (p < 0.60) {
    // Near metro entrance keepout rects
    const q = metroNorm[Math.floor(rng() * metroNorm.length)];
    x = U(q.minX - 4, q.maxX + 4);
    z = U(q.minZ - 4, q.maxZ + 4);
    entry = districtAt(x, z);
  } else if (p < 0.68 && s4Norm.length) {
    // Near S4 keepout rects
    const q = s4Norm[Math.floor(rng() * s4Norm.length)];
    x = U(q.minX - 4, q.maxX + 4);
    z = U(q.minZ - 4, q.maxZ + 4);
    entry = districtAt(x, z);
  } else if (p < 0.80) {
    // Near hollow bounds (including the synthetic 40 m grid-edge entry)
    const q = rng() < 0.15 ? hollowEntries.get('edge:cell40').bounds : hollowList[Math.floor(rng() * hollowList.length)];
    x = U(q.minX - 3, q.maxX + 3);
    z = U(q.minZ - 3, q.maxZ + 3);
    entry = districtAt(x, z);
  } else if (p < 0.90) {
    // Near sample terrain holes or collider edge-height boxes
    if (rng() < 0.5) {
      const h = sampleHoles[Math.floor(rng() * sampleHoles.length)];
      x = U(h.minX - 2, h.maxX + 2);
      z = U(h.minZ - 2, h.maxZ + 2);
    } else {
      x = U(-210, 70);
      z = U(-210, 60);
    }
    entry = districtAt(x, z);
  } else {
    // Along grid road lines / river-like coordinates
    const c = -HALF + Math.floor(rng() * (plan.N_CELLS + 1)) * plan.CELL;
    if (rng() < 0.5) { x = c + U(-16, 16); z = U(-HALF, HALF); }
    else { x = U(-HALF, HALF); z = c + U(-16, 16); }
    entry = districtAt(x, z);
  }

  const d = entry.d;
  const kRes = entry.kit.placeable(x, z, r);
  const sLeg = spatial.placeable(x, z, r, { district: d, legacyKitCompat: true });
  if (kRes !== sLeg) {
    diffsA++;
    if (!firstA) firstA = { x, z, r, district: d.key, kit: kRes, spatialLegacy: sLeg };
  }
  if (kRes) trueA++; else falseA++;

  const sDef = spatial.placeable(x, z, r, { district: d });
  const prevMetro = hitStats.metro, prevS4 = hitStats.s4;
  const oRes = oraclePlaceable(x, z, r, d, hitStats);
  if (sDef !== oRes) {
    diffsB++;
    if (!firstB) firstB = { x, z, r, district: d.key, spatial: sDef, oracle: oRes };
  }
  if (sDef) trueB++; else falseB++;

  if (kRes && !sDef) {
    if (hitStats.metro > prevMetro) diffMetro++;
    else if (hitStats.s4 > prevS4) diffS4++;
    else diffHollowBorder++;
  }
}

console.log(`[parity A: kit vs spatial(legacyKitCompat=true)] points=${N}  true=${trueA}  false=${falseA}  diffs=${diffsA}${firstA ? '  first=' + JSON.stringify(firstA) : ''}`);
console.log(`[parity B: spatial(default) vs normalised oracle] points=${N}  true=${trueB}  false=${falseB}  diffs=${diffsB}${firstB ? '  first=' + JSON.stringify(firstB) : ''}`);
console.log(`[newly protected vs buggy kit.js] total=${diffMetro + diffS4 + diffHollowBorder}  metro=${diffMetro}  s4=${diffS4}  hollowBorder=${diffHollowBorder}`);
console.log(`[branch hits] ${JSON.stringify(hitStats)}`);

if (diffsA > 0) errors.push(`Assertion A failed: ${diffsA} diffs`);
if (diffsB > 0) errors.push(`Assertion B failed: ${diffsB} diffs`);
for (const [k, v] of Object.entries(hitStats)) {
  if (v === 0) errors.push(`Branch '${k}' was never exercised in parity test`);
}

// =====================================================================
//  4. Explicit SpatialClaims Unit Assertions
// =====================================================================
assert.deepEqual(
  CLAIM_TAGS,
  ['hole:terrain', 'keepout:metro', 'keepout:hollow', 'keepout:door', 'keepout:pier', 'curb:no_parking', 'curb:bus_stop', 'curb:fire_lane', 'custom'],
  'CLAIM_TAGS must match contract list'
);

// Find a guaranteed-free spot in MC for claim / door tests
let freeSpot = null;
const mc = plan.districts.find((d) => d.key === 'MC');
for (let z = -300; z <= 300 && !freeSpot; z += 4) {
  for (let x = -300; x <= 300 && !freeSpot; x += 4) {
    if (spatial.placeable(x, z, 0.6, { district: mc })) freeSpot = { x, z };
  }
}
assert.ok(freeSpot, 'must find a free spot in MC');

const cId = spatial.claim({ minX: freeSpot.x - 1, maxX: freeSpot.x + 1, minZ: freeSpot.z - 1, maxZ: freeSpot.z + 1 }, { tag: 'curb:bus_stop', pad: 0.5, meta: { note: 'test' } });
assert.equal(spatial.placeable(freeSpot.x, freeSpot.z, 0.6, { district: mc }), false, 'custom claim must block placeable');
assert.equal(spatial.placeable(freeSpot.x, freeSpot.z, 0.6, { district: mc, checkCustomClaims: false }), true, 'checkCustomClaims:false must ignore custom claim');
assert.equal(spatial.hasClaim(freeSpot.x, freeSpot.z, 0, { tag: 'curb:bus_stop' }), true);
assert.equal(spatial.hasClaim(freeSpot.x, freeSpot.z, 0, { tag: 'curb:fire_lane' }), false);

// Multi-cell spanning claim must be deduplicated by query()
const spanId = spatial.claim({ minX: -2, maxX: 85, minZ: -2, maxZ: 85 }, { id: 'span:test', tag: 'custom', y0: 5, y1: 10 });
const spanHits = spatial.query({ minX: -10, maxX: 100, minZ: -10, maxZ: 100 }, { tag: 'custom' });
assert.equal(spanHits.filter((c) => c.id === 'span:test').length, 1, 'query must deduplicate multi-cell claims');
assert.equal(spatial.placeable(freeSpot.x, freeSpot.z, 0.6, { district: mc, checkCustomClaims: false }), true);
// Replace same id cleanly (elevated y0=5..10 should not block ground)
assert.equal(spatial.claim({ x0: 10, x1: 20, z0: 10, z1: 20 }, { id: 'span:test', tag: 'custom', y0: 5, y1: 10 }), 'span:test');
assert.equal(spatial.query({ minX: -10, maxX: 5, minZ: -10, maxZ: 5 }, { tag: 'custom' }).length, 0, 'replacing claim id must remove old grid cells');

// Invalid rect throws
assert.throws(() => spatial.claim({ minX: 5, maxX: 2, minZ: 0, maxZ: 1 }), 'invalid rect must throw');

// Hole claim count & collider hole query
const holeClaimId = spatial.claim({ x0: 200, x1: 204, z0: 200, z1: 204 }, { tag: 'hole:terrain' });
assert.equal(spatial.summary().holes, 1);
assert.equal(spatial.hasClaim(110, -70, 0, { tag: 'hole:terrain' }), true, 'hasClaim must see collider holes');
assert.equal(spatial.hasClaim(202, 202, 0, { tag: 'hole:terrain' }), true, 'hasClaim must see explicit hole claims');

// Door / pier / metro / hollow read-only queries
const metroHit = metroNorm[0];
assert.ok(spatial.query(metroHit, { tag: 'keepout:metro' }).length >= 1, 'query must see metro keepouts');
assert.ok(spatial.query({ minX: piers[0].x - 2, maxX: piers[0].x + 2, minZ: piers[0].z - 2, maxZ: piers[0].z + 2 }, { tag: 'keepout:pier' }).length >= 1, 'query must see piers');
const gfDoor = plan.doors.find((d) => (d.floor || 0) === 0 && !d.lobbyGhost);
assert.ok(spatial.query({ minX: gfDoor.x - 1, maxX: gfDoor.x + 1, minZ: gfDoor.z - 1, maxZ: gfDoor.z + 1 }, { tag: 'keepout:door' }).length >= 1, 'query must see doors');
assert.equal(spatial.placeable(gfDoor.x, gfDoor.z, 0.2, { checkDoors: true, doorClear: 3.2 }), false, 'checkDoors must block right on door');

// Remove claims and confirm restoration
assert.equal(spatial.removeClaim(cId), true);
assert.equal(spatial.removeClaim(cId), false);
assert.equal(spatial.removeClaim(spanId), true);
assert.equal(spatial.removeClaim(holeClaimId), true);
assert.equal(spatial.summary().customClaims, 0);
assert.equal(spatial.summary().holes, 0);
assert.equal(spatial.placeable(freeSpot.x, freeSpot.z, 0.6, { district: mc }), true, 'removing claim must restore placeable');

// Verify createSpatial works cleanly on a minimal context with no hollow/terrainHeight
const minSpatial = createSpatial({ plan, roadQuery: rq });
assert.equal(typeof minSpatial.placeable(0, 0, 0.6), 'boolean');

const elapsedMs = (performance.now() - tStart).toFixed(1);
if (errors.length) {
  console.error(`[planCheck] FAILED in ${elapsedMs} ms:\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log(`[planCheck] OK (unit assertions passed, 0 diffs on both ${N}-point suites) in ${elapsedMs} ms`);
