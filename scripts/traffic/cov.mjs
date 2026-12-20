import { generatePlan } from '../../src/plan/cityPlan.js';
import { getRoadQuery } from '../../src/plan/roadQuery.js';
const plan = generatePlan({ roadsV2: false }), RQ = getRoadQuery(plan);
const seen = new Set(); let bad = 0;
for (const ix of plan.intersections) for (const a of RQ.approaches(ix.id)) {
  const key = a.roadId * 2 + (a.dirIn > 0 ? 0 : 1);
  const r = plan.roads[a.roadId];
  const node = a.dirIn > 0 ? r.to : r.from;
  if (node !== ix.id) bad++;
  seen.add(key);
}
console.log('approach keys', seen.size, 'expected', plan.roads.length * 2, 'bad node', bad);
