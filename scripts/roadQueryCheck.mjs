// Road network invariants + roadQuery assertions (RFC 0001 B.6), exit 1 on a failure. Run it after touching roadQuery or the road fields.
//   node scripts/roadQueryCheck.mjs
// (The comparison with the old grid formulas went away together with the old network at P7.)
import { generatePlan, terrainHeight } from '../src/plan/cityPlan.js';
import { checkRoadsV2, checkRoadQueryV2 } from './roadsV2Report.mjs';

const plan = generatePlan();
const bad = [...checkRoadsV2(plan), ...checkRoadQueryV2(plan, terrainHeight)];
console.log(bad.length ? 'road checks FAILED:\n  ' + bad.join('\n  ') : 'road checks OK (no road-carrying intersection in water; B4 deck / boulevard surfaces answered by roadQuery)');
process.exit(bad.length ? 1 : 0);
