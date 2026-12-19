// roadsV2 elevated structures check (RFC 0001 P2b): no pier footing on any carriageway, none in a metro entrance / lot / greenway strip.
//   ROADS_V2=1 node src/roads/viaductCheck.mjs      exit 1 on a violation
import { generatePlan, terrainHeight } from '../plan/cityPlan.js';
import { getRoadQuery } from '../plan/roadQuery.js';
import { planViaducts, SLAB } from './viaductPlan.js';

const plan = generatePlan(undefined, { roadsV2: process.env.ROADS_V2 !== '0' });
if (!plan.roadsV2) { console.log('roadsV2 off: nothing to check (use ROADS_V2=1)'); process.exit(0); }
const rq = getRoadQuery(plan);
const t0 = Date.now();
const V = planViaducts(plan, { roadQuery: rq, terrainHeight });
const bad = [];
let cols = 0;
for (const p of V.piers) for (const c of p.cols) {
  cols++;
  // independent re-check with a 0.5 m grid over the column footing (radius + 0.4 m)
  const h = c.r + 0.4;
  for (let x = c.x - h; x <= c.x + h + 1e-6; x += 0.5) for (let z = c.z - h; z <= c.z + h + 1e-6; z += 0.5) {
    if (Math.hypot(x - c.x, z - c.z) > h) continue;
    for (const o of rq.surfacesAt(x, z)) {
      if (o.type === 'sidewalk') continue;
      const tb = o.structure === 'grade' ? 0 : (SLAB[o.structure] ?? 1);
      if (o.y > c.g - 0.3 && o.y - tb < p.under - 0.2) bad.push(`pier on road ${o.roadId} (${o.type}, y ${o.y.toFixed(2)}) at ${c.x.toFixed(1)},${c.z.toFixed(1)} chain ${p.chainId}`);
    }
  }
  const blocked = V.footingBlocked(c.x, c.z, c.r + 0.7, c.g, p.under);
  if (blocked) bad.push(`pier footing blocked (${blocked}) at ${c.x.toFixed(1)},${c.z.toFixed(1)}`);
}
const kinds = {};
for (const p of V.piers) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
console.log('rejected candidates', JSON.stringify(V.report.why));
console.log(`chains ${V.chains.length}  elevated roads ${V.report.roads}  piers ${V.piers.length} (${cols} columns) ${JSON.stringify(kinds)}  in water ${V.piers.filter(p => p.water).length}  no-pier spots ${V.report.noPier}  spans > 62 m: ${V.report.longSpans.length}  (${Date.now() - t0} ms)`);
for (const s of V.report.longSpans.slice(0, 10)) console.log('  long span', JSON.stringify(s));
console.log(bad.length ? 'VIADUCT CHECK FAILED:\n  ' + bad.slice(0, 30).join('\n  ') : 'viaduct check OK: no pier on a carriageway / greenway / metro entrance / lot');
process.exit(bad.length ? 1 : 0);
