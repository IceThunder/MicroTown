import { generatePlan } from '../../src/plan/cityPlan.js';
import { createSignals } from '../../src/core/signals.js';
const p = generatePlan({ roadsV2: true });
const sg = createSignals(p);
console.log('signalised', sg.ids.size);
const byKind = {};
for (const id of sg.ids) { const k = p.intersections[id].kind; byKind[k] = (byKind[k] || 0) + 1; }
console.log(byKind);
for (const n of p.intersections.filter(n => n.kind === 'tee' || n.kind === 'gate' || n.kind === 'grade')) {
  console.log(n.id, n.kind, `(${n.x | 0},${n.z | 0})`, 'sig', sg.ids.has(n.id), 'ixsignal', n.signal, n.roads.map(q => { const r = p.roads[q]; return `${r.kind[0]}/${r.type[0]}${r.lanesF}`; }).join(' '));
}
