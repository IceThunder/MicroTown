// Run with node scripts/reliefCheck.mjs. No browser or WebGL context needed.
import assert from 'node:assert/strict';
import { getPlan, terrainHeight } from '../src/plan/cityPlan.js';
import { createRoadQuery } from '../src/plan/roadQuery.js';
import { Acc } from '../src/world/common.js';
import { buildHillPark, installRelief } from '../src/world/relief.js';

const plan = getPlan(), roadQuery = createRoadQuery(plan, { terrainHeight });
const ctx = { plan, roadQuery, terrainHeight, assets: { add() {} } };
installRelief(ctx);
let peak = 0, points = 0, maxGrade = 0;
function scan(rect) {
  for (let x = rect.minX; x <= rect.maxX; x++) for (let z = rect.minZ; z <= rect.maxZ; z++) {
    const y = ctx.landRise(x, z);
    assert(Number.isFinite(y) && y >= 0);
    if (!y) continue;
    assert(!roadQuery.surfaceAt(x, z), 'Relief crosses road at ' + [x, z]);
    assert.equal(roadQuery.groundY(x, z), y);
    assert.equal(ctx.terrainHeight(x, z), y);
    peak = Math.max(peak, y);
    points++;
  }
}

scan(plan.lake.park);
assert(peak > 0);
assert.equal(ctx.terrainHeight(plan.lake.cx, plan.lake.cz), plan.LEVELS.lakeBed);
assert(ctx.parkHills.size > 0);
for (const hill of ctx.parkHills.values()) {
  scan(hill.block);
  const grass = new Acc(), trail = new Acc();
  buildHillPark(ctx, hill, grass, trail, [], (x0, z0, x1, z1) => {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) assert.equal(ctx.landRise(x, z), 0);
  });
  // Compare the centre of each rendered triangle with the collision surface.
  for (const { p, i } of [grass, trail]) for (let k = 0; k < i.length; k += 3) {
    const center = d => (p[3 * i[k] + d] + p[3 * i[k + 1] + d] + p[3 * i[k + 2] + d]) / 3;
    assert(Math.abs(center(1) - 0.03 - roadQuery.groundY(center(0), center(2))) < 0.0001);
  }
  const p = trail.p;
  for (let i = 0; i < p.length; i += 6) {
    assert(Math.abs(p[i + 1] - p[i + 4]) < 0.001, 'Uneven trail cross section');
    if (!i) continue;
    const run = Math.hypot(p[i] - p[i - 6], p[i + 2] - p[i - 4]);
    maxGrade = Math.max(maxGrade, Math.abs(p[i + 1] - p[i - 5]) / run);
  }
}
assert(maxGrade < 0.12);
console.log({ parks: ctx.parkHills.size, points, peak, maxGrade });
