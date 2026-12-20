import { generatePlan } from '../../src/plan/cityPlan.js';
const p = generatePlan({ roadsV2: true });
for (const id of process.argv.slice(2).map(Number)) {
  const r = p.roads[id];
  console.log(`road ${id} ${r.kind} ow${r.oneway} len${r.length.toFixed(0)} a(${r.a.x.toFixed(1)},${r.a.z.toFixed(1)}) b(${r.b.x.toFixed(1)},${r.b.z.toFixed(1)}) dir(${r.dir.x.toFixed(2)},${r.dir.z.toFixed(2)}) w${r.width} cw${r.carriageway} ya${r.ya.toFixed(2)} yb${r.yb.toFixed(2)} from${r.from} to${r.to}`);
}
