// roadQuery vs the legacy grid formulas (RFC 0001 A.5 / B.6, P0a acceptance): prints the number of differences, exit 1 if > 0.
//   node scripts/roadQueryCheck.mjs [points=300000]
// The "legacy" functions below are verbatim copies of the formulas the modules use today (source noted on each).
import { generatePlan, terrainHeight } from '../src/plan/cityPlan.js';
import { createRoadQuery } from '../src/plan/roadQuery.js';
import { roadInfo } from '../src/roads/transit/path.js';
import { mulberry32 } from '../src/core/rng.js';

const plan = generatePlan();

if (plan.roadsV2) {   // roadsV2: the legacy grid formulas no longer apply; check the V2 invariants + a few roadQuery assertions instead
  const { checkRoadsV2, checkRoadQueryV2 } = await import('./roadsV2Report.mjs');
  const bad = [...checkRoadsV2(plan), ...checkRoadQueryV2(plan, terrainHeight)];
  console.log(bad.length ? 'roadsV2 checks FAILED:\n  ' + bad.join('\n  ') : 'roadsV2 checks OK (no road-carrying intersection in water; B4 deck / boulevard surfaces answered by roadQuery)');
  process.exit(bad.length ? 1 : 0);
}
const rq = createRoadQuery(plan, { terrainHeight });
const L = plan.LEVELS, HALF = plan.HALF, CELL = plan.CELL, RT = plan.ROAD_TYPES;
const typeFor = (i) => (i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street');

// ---- legacy: player/collision.js (bridgeRects + groundY without ctx overrides / hollow holes)
const bridgeRects = [];
for (const r of plan.roads) {
  if (!r.isBridge) continue;
  const h = r.width / 2;
  bridgeRects.push({ minX: Math.min(r.a.x, r.b.x) - (r.axis === 'x' ? 0 : h), maxX: Math.max(r.a.x, r.b.x) + (r.axis === 'x' ? 0 : h),
    minZ: Math.min(r.a.z, r.b.z) - (r.axis === 'z' ? 0 : h), maxZ: Math.max(r.a.z, r.b.z) + (r.axis === 'z' ? 0 : h) });
}
for (const ix of plan.intersections) if (ix.inWater) bridgeRects.push({ minX: ix.x - 17, maxX: ix.x + 17, minZ: ix.z - 17, maxZ: ix.z + 17 });
const onBridge = (x, z) => { for (const r of bridgeRects) if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return true; return false; };
function legacyGroundY(x, z) {
  if (onBridge(x, z)) return L.bridgeDeck;
  const t = terrainHeight(x, z);
  if (t < -0.05) return t;
  const ii = Math.round((x + HALF) / CELL), jj = Math.round((z + HALF) / CELL);
  let best = Infinity;
  if (ii >= 0 && ii <= plan.N_CELLS) {
    const d = Math.abs(x - (-HALF + ii * CELL)), s = RT[typeFor(ii)];
    if (d <= s.carriageway / 2) best = L.road; else if (d <= s.width / 2) best = L.sidewalk;
  }
  if (jj >= 0 && jj <= plan.N_CELLS) {
    const d = Math.abs(z - (-HALF + jj * CELL)), s = RT[typeFor(jj)];
    const h = d <= s.carriageway / 2 ? L.road : d <= s.width / 2 ? L.sidewalk : Infinity;
    if (h < best) best = h;
  }
  if (best === Infinity) best = L.ground;
  return best;
}
// ---- legacy: districts/kit.js onCarriageway
function legacyOnCarriageway(x, z, m = 0.5) {
  const ii = Math.round((x + HALF) / CELL), jj = Math.round((z + HALF) / CELL);
  if (Math.abs(x - (-HALF + ii * CELL)) <= RT[typeFor(ii)].carriageway / 2 + m) return true;
  if (Math.abs(z - (-HALF + jj * CELL)) <= RT[typeFor(jj)].carriageway / 2 + m) return true;
  return false;
}
// ---- legacy: core/colliders.js touchesRoad
function legacyTouchesRoad(b) {
  const m = 0.3;
  for (let ax = 0; ax < 2; ax++) {
    const lo = ax === 0 ? b.minX : b.minZ, hi = ax === 0 ? b.maxX : b.maxZ;
    const i0 = Math.max(0, Math.floor((lo - 12 + HALF) / CELL)), i1 = Math.min(plan.N_CELLS, Math.ceil((hi + 12 + HALF) / CELL));
    for (let i = i0; i <= i1; i++) {
      const c = -HALF + i * CELL, h = RT[typeFor(i)].carriageway / 2 + m;
      if (c + h > lo && c - h < hi) return true;
    }
  }
  return false;
}
// ---- legacy: hollow/city/undergroundLayout.js lvl (ground level without terrain / bridges)
function legacyLvl(x, z) {
  let best = Infinity;
  for (const v of [x, z]) {
    const i = Math.round((v + HALF) / CELL); if (i < 0 || i > plan.N_CELLS) continue;
    const d = Math.abs(v - (-HALF + i * CELL)), s = RT[typeFor(i)], h = d <= s.carriageway / 2 ? L.road : d <= s.width / 2 ? L.sidewalk : Infinity;
    if (h < best) best = h;
  }
  return best === Infinity ? 0 : best;
}
// ---- legacy: buildings/frontage/compound.js roadClass
const legacyRoadClass = (b, side) => typeFor(side === 'west' ? b.i : side === 'east' ? b.i + 1 : side === 'north' ? b.j : b.j + 1);
// ---- legacy: roads/transit/path.js roadInfo (clear / clearRect / half)
const info = roadInfo(plan);

// ---------------- sampling ----------------
const N = Math.max(1, parseInt(process.argv[2] || '300000', 10));
const rng = mulberry32(0xc0ffee);
const U = (a, b) => a + (b - a) * rng();
const bridgeRoads = plan.roads.filter(r => r.isBridge), water = plan.intersections.filter(n => n.inWater);
const clampW = (v) => Math.max(-HALF, Math.min(HALF, v));
function samplePoint() {
  const k = rng();
  if (k < 0.35) return [U(-HALF, HALF), U(-HALF, HALF)];
  if (k < 0.70) {                                   // hugging a grid line (road edge / kerb / intersection)
    const c = -HALF + Math.floor(rng() * (plan.N_CELLS + 1)) * CELL, o = U(-20, 20);
    return rng() < 0.5 ? [clampW(c + o), U(-HALF, HALF)] : [U(-HALF, HALF), clampW(c + o)];
  }
  if (k < 0.85) { const r = bridgeRoads[Math.floor(rng() * bridgeRoads.length)]; return [clampW((r.a.x + r.b.x) / 2 + U(-130, 130)), clampW((r.a.z + r.b.z) / 2 + U(-130, 130))]; }
  const n = water[Math.floor(rng() * water.length)]; return [clampW(n.x + U(-40, 40)), clampW(n.z + U(-40, 40))];
}

const diff = { groundY: 0, onCarriageway: 0, onCarriageway0: 0, gradeY: 0, touchesRoad: 0, clearRect: 0, clear: 0, half: 0, frontage: 0 };
const first = {};
const note = (k, ...a) => { diff[k]++; if (!first[k]) first[k] = a; };
let compared = 0;
for (let n = 0; n < N; n++) {
  const [x, z] = samplePoint();
  if (legacyGroundY(x, z) !== rq.groundY(x, z)) note('groundY', x, z, legacyGroundY(x, z), rq.groundY(x, z)); compared++;
  if (legacyOnCarriageway(x, z, 0.5) !== rq.onCarriageway(x, z, 0.5)) note('onCarriageway', x, z); compared++;
  if (legacyOnCarriageway(x, z, 0) !== rq.onCarriageway(x, z, 0)) note('onCarriageway0', x, z); compared++;
  if (legacyLvl(x, z) !== rq.gradeY(x, z)) note('gradeY', x, z, legacyLvl(x, z), rq.gradeY(x, z)); compared++;
  const w = U(0.2, 14), d = U(0.2, 14);
  const box = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
  if (legacyTouchesRoad(box) !== rq.touchesCarriageway(box.minX, box.maxX, box.minZ, box.maxZ, 0.3)) note('touchesRoad', JSON.stringify(box)); compared++;
  const m = U(0, 6);
  if (info.clearRect(box.minX, box.maxX, box.minZ, box.maxZ, m) !== rq.clearRect(box.minX, box.maxX, box.minZ, box.maxZ, m)) note('clearRect', JSON.stringify(box), m); compared++;
  if (info.clear(x, z, m) !== rq.clearOfCarriageway(x, z, m)) note('clear', x, z, m); compared++;
  const ang = U(0, Math.PI * 2), tx = Math.cos(ang), tz = Math.sin(ang);
  if (info.half(x, z, tx, tz) !== rq.halfAlong(x, z, tx, tz)) note('half', x, z, tx, tz); compared++;
}
for (const b of plan.blocks) for (const side of ['north', 'south', 'east', 'west']) {
  const f = rq.frontage(b, side), c = RT[legacyRoadClass(b, side)];
  if (f.type !== legacyRoadClass(b, side) || f.width !== c.width || f.carriageway !== c.carriageway || f.sidewalk !== c.sidewalk) note('frontage', b.id, side, f.type);
  compared++;
}
const total = Object.values(diff).reduce((a, b) => a + b, 0);
console.log(`roadQuery vs legacy grid formulas: ${N} random points (+ ${plan.blocks.length * 4} block sides), ${compared} comparisons`);
for (const [k, v] of Object.entries(diff)) console.log(`  ${k.padEnd(14)} differences: ${v}${first[k] ? '   first: ' + first[k].join(' ') : ''}`);
console.log(`TOTAL differences: ${total}`);
process.exit(total ? 1 : 0);
