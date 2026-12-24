import { generatePlan } from '../src/plan/cityPlan.js';
const t = performance.now();
const p = generatePlan();
console.log('generated in', (performance.now() - t).toFixed(0), 'ms');
console.log(JSON.stringify(p.stats, null, 2));
console.log('roads', p.roads.length, 'lots', p.lots.length, 'landmarks', p.landmarks.length);
console.log('bridges', p.bridges.map(b => `${b.type} ${b.axis} (${b.a.x},${b.a.z})->(${b.b.x},${b.b.z}) rail:${b.hasRailAbove}`).join('\n'));
const missing = p.landmarks.filter(l => !l).length;
console.log('lm types', [...new Set(p.landmarks.map(l => l.type))].join(','));

// road network report + invariants (see scripts/roadsV2Report.mjs)
{
  const { printRoadsV2, checkRoadsV2 } = await import('./roadsV2Report.mjs');
  console.log(printRoadsV2(p));
  const bad = checkRoadsV2(p);
  console.log(bad.length ? '\nroadsV2 invariants FAILED:\n  ' + bad.join('\n  ') : '\nroadsV2 invariants OK (bridges 12, no road-carrying intersection in water, noses on land, grades <= 4.5 %, one connected graph, population 150-165k)');
  if (bad.length) process.exit(1);
}
