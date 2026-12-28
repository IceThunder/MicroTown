// 三里屯 masterplan invariants (pure data): pavilions inside their blocks, alleys >= 4 m, decks clear of volumes, streets and foot of stairs free.
// Usage: node scripts/sanlitunCheck.mjs   (exit code 1 on failure)
import { getPlan } from '../src/plan/cityPlan.js';
import * as L from '../src/districts/me/sanlitun/layout.js';
const plan = getPlan(), bad = [], blocks = Object.keys(L.BLOCKS).map(id => plan.blocks[+id]);
const hit = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
const stair = (s) => { const [a, b] = [s.from, s.to], ax = a[1] === b[1], w = s.w / 2; return { x0: Math.min(a[0], b[0]) - (ax ? 0 : w), x1: Math.max(a[0], b[0]) + (ax ? 0 : w), z0: Math.min(a[1], b[1]) - (ax ? w : 0), z1: Math.max(a[1], b[1]) + (ax ? w : 0) }; };
for (const p of L.PAVILIONS) {
  if (!blocks.some(b => p.x0 >= b.minX + 1 && p.x1 <= b.maxX - 1 && p.z0 >= b.minZ + 1 && p.z1 <= b.maxZ - 1)) bad.push(`${p.id} leaves its block`);
  for (const q of L.PAVILIONS) if (p.id < q.id && hit(p, q, 4)) bad.push(`${p.id} - ${q.id}: alley under 4 m`);
  for (const d of L.DECKS) if (hit(p, d)) bad.push(`${p.id} cuts deck ${d.id}`);
  for (const s of L.STAIRS) { if (hit(p, stair(s), 1)) bad.push(`${p.id} touches stair ${s.id}`); if (s.landing && hit(p, s.landing)) bad.push(`${p.id} cuts landing ${s.id}`); }
  for (const [n, c] of Object.entries({ PLAZA: L.PLAZA, CAFE: L.CAFE_COURT, WATER: L.WATER_COURT })) if (hit(p, c)) bad.push(`${p.id} in ${n}`);
}
for (const l of L.LINKS) if (L.PAVILIONS.filter(p => hit(p, l, 0.01)).length !== 2) bad.push(`link at ${l.x0},${l.z0} does not join two pavilions`);
if (L.L2 - L.DECK_T < 5) bad.push('deck underside below 5 m');
console.log(bad.length ? 'sanlitunCheck FAILED:\n  ' + bad.join('\n  ') : `sanlitunCheck OK (${L.PAVILIONS.length} pavilions, ${L.DECKS.length} decks, ${L.STAIRS.length} stairs)`);
process.exit(bad.length ? 1 : 0);
