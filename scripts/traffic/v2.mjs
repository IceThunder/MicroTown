import { generatePlan } from '../../src/plan/cityPlan.js';
const p = generatePlan({ roadsV2: true });
console.log('roads', p.roads.length, 'ix', p.intersections.length, 'roadsV2', !!p.roadsV2, 'interchanges', p.interchanges?.length, 'boulevards', p.boulevards?.length);
const kinds = {};
for (const r of p.roads) {
  const k = [r.kind, r.type, r.structure, 'F' + r.lanesF, 'B' + r.lanesB, 'm' + r.median, 'ow' + r.oneway, 'sp' + r.speed, r.ya === r.yb ? 'flat' : 'slope', r.axis, r.profile ? 'prof' : ''].join('|');
  kinds[k] = (kinds[k] || 0) + 1;
}
console.log(kinds);
const ixk = {};
for (const n of p.intersections) { const k = [n.kind, 'deg' + n.roads.length, 'sig' + n.signal, n.inWater ? 'water' : ''].join('|'); ixk[k] = (ixk[k] || 0) + 1; }
console.log(ixk);
const ramps = p.roads.filter(r => r.kind === 'ramp');
console.log('ramp sample', JSON.stringify(ramps[0], (k, v) => (k === 'profile' ? '[' + v?.length + ']' : v)));
console.log('keys', Object.keys(p.roads[0]).join(','));
console.log('turnBans', !!p.turnBans, 'interchange sample', JSON.stringify(p.interchanges?.[0], (k, v) => (Array.isArray(v) && v.length > 8 ? '[' + v.length + ']' : v)).slice(0, 500));
