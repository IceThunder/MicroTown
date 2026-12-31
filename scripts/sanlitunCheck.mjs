// 三里屯 masterplan invariants (pure data). Usage: node scripts/sanlitunCheck.mjs   (exit code 1 on failure)
// volumes inside their quarter, alleys >= 4 m, building numbers, satellite arrangement, lanes / courts / stairs free, decks connected and
// clear of volumes, every volume reachable on foot from the corner (1 m flood fill), inner street closed, dividing street open.
import { getPlan } from '../src/plan/cityPlan.js';
import * as L from '../src/districts/me/sanlitun/layout.js';
import { polyOf, rectPoly, laneQuad, polyHit, polyGap } from '../src/districts/me/sanlitun/poly.js';
const plan = getPlan(), bad = [], by = (id) => L.PAVILIONS.find(p => p.id === id), mid = (r) => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
const floors = [...L.DECKS.map(d => rectPoly(d)), ...L.SLABS.map(d => d.poly)], onFloor = (x, z) => floors.some(q => polyHit(q, rectPoly({ x0: x - 0.01, x1: x + 0.01, z0: z - 0.01, z1: z + 0.01 })));
const hit = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
for (const [id, k] of Object.entries(L.BLOCKS)) { const b = plan.blocks[+id], z = L.PIECES[k]; if (b.minX < z.x0 || b.maxX > z.x1 || b.minZ < z.z0 || b.maxZ > z.z1) bad.push(`block ${id} does not match piece ${k}`); }
const want = [...Array.from({ length: 11 }, (_, i) => 'S' + (i + 1)), ...Array.from({ length: 8 }, (_, i) => 'N' + (i + 1))];
for (const n of want) if (!L.NUMBERS.includes(n)) bad.push(`building number ${n} missing`);
if (L.NUMBERS.length !== want.length) bad.push('unexpected building numbers');
const stairs = L.STAIRS.map(s => ({ id: 'stair ' + s.id, s, q: laneQuad(s.from, s.to, s.w / 2) }));
const lanes = L.LANES.flatMap(l => l.pts.slice(1).map((q, i) => ({ id: 'lane ' + l.id, q: laneQuad(l.pts[i], q, l.half) })));
const court = (id, r) => ({ id, q: rectPoly(r) });
const shrink = (q, k) => { const c = q.reduce((a, b) => [a[0] + b[0] / q.length, a[1] + b[1] / q.length], [0, 0]); return q.map(b => { const l = Math.hypot(b[0] - c[0], b[1] - c[1]); return [b[0] + (b[0] - c[0]) / l * k, b[1] + (b[1] - c[1]) / l * k]; }); };
const portals = L.LG_PORTALS.map(p => court('LG portal ' + p.id, p));
const open = [...portals, ...stairs.filter(s => !s.s.inside), ...lanes, court('dining', L.DINING_COURT), court('west plaza', L.WEST_PLAZA), court('pool', L.POOL), court('café corner', L.CAFE_CORNER), court('hub plaza', L.HUB_PLAZA), court('park', L.POCKET_PARK), ...L.DECKS.map(d => ({ ...court('deck ' + d.id, d), d })), ...L.SLABS.map(d => ({ id: 'slab ' + d.id, q: shrink(d.poly, -0.05), d: { on: 'S1P', into: 'S6P' } }))];
for (const p of L.PAVILIONS) {
  const z = L.ZONES[L.ZONE_OF[p.zone]], A = polyOf(p);
  if (p.x0 < z.x0 + 1 || p.x1 > z.x1 - 1 || p.z0 < z.z0 + 1 || p.z1 > z.z1 - 1) bad.push(`${p.id} leaves its quarter`);
  for (const q of L.PAVILIONS) if (p.id < q.id) { const g = polyGap(A, polyOf(q)), J = L.ADJOIN.some(a => a.includes(p.id) && a.includes(q.id)); if (g < (J ? 0 : 3.99)) bad.push(`${p.id} - ${q.id}: alley ${g.toFixed(1)} m`); }
  for (const o of open) if (polyHit(A, o.q) && ![o.d?.into, o.d?.on].includes(p.id)) bad.push(`${p.id} cuts ${o.id}`);
}
const F = L.FOUNTAIN, basin = { id: 'fountain', q: rectPoly({ x0: F.x - F.w / 2, x1: F.x + F.w / 2, z0: F.z - F.d / 2, z1: F.z + F.d / 2 }) }, water = [basin, court('pool', L.POOL), court('entry water', L.ENTRY_WATER)];
for (const w of water) for (const o of [...stairs.filter(s => (s.s.y0 ?? 0) < 1), ...lanes]) if (polyHit(w.q, o.q)) bad.push(`${o.id} runs into ${w.id}`);
for (const s of stairs) if ((s.s.y0 ?? L.GROUND) < 1) for (const l of lanes) if (polyHit(s.q, l.q)) bad.push(`${s.id} stands in ${l.id}`);
for (const w of portals) for (const o of [...stairs.filter(s => (s.s.y0 ?? 0) < 1), ...lanes, basin]) if (polyHit(w.q, o.q)) bad.push(`${w.id} stands in ${o.id}`);
const seen = new Set([0]); for (let again = true; again;) { again = false; floors.forEach((d, i) => { if (!seen.has(i) && [...seen].some(j => polyHit(shrink(d, 0.06), floors[j]))) { seen.add(i); again = true; } }); }
if (seen.size !== floors.length) bad.push('decks not connected: ' + [...L.DECKS, ...L.SLABS].filter((d, i) => !seen.has(i)).map(d => d.id));
// every flight: foot and head on (or at the edge of) a floor of their level, tread rise <= 0.19 possible, 1 m free at both ends
const level = (y) => y === L.L2 ? [...L.DECKS.map(d => ({ id: d.id, q: rectPoly(d) })), ...L.SLABS.map(d => ({ id: d.id, q: d.poly }))] : L.UPPER.filter(u => u.y === y).map(u => ({ id: u.id, q: u.poly }));
const dot = ([x, z], m = 0.12) => rectPoly({ x0: x - m, x1: x + m, z0: z - m, z1: z + m });
for (const s of L.STAIRS) {
  const y0 = s.y0 ?? L.GROUND, y1 = s.y1 ?? L.L2, l = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]), d = [(s.to[0] - s.from[0]) / l, (s.to[1] - s.from[1]) / l], past = (p, k) => dot([p[0] + d[0] * k, p[1] + d[1] * k]);
  if (l < 9.5) bad.push(`flight ${s.id} too steep`);
  for (const k of [0.3, 1.2]) { if (!level(y1).some(f => polyHit(f.q, past(s.to, k)))) bad.push(`flight ${s.id}: no floor ${k} m past the head`); if (y0 > 1 && !level(y0).some(f => polyHit(f.q, past(s.from, -k)))) bad.push(`flight ${s.id}: no floor ${k} m before the foot`); }
  // headroom: no floor above the treads lower than 2.1 m
  for (let k = 0; k < l; k += 0.25) { const y = y0 + (y1 - y0) * k / l; for (const [Y, fl] of [[L.L2, level(L.L2)], [L.L3, level(L.L3)], [L.L4, level(L.L4)]]) if (Y - L.DECK_T > y - 0.3 && Y - L.DECK_T < y + 2.1 && Y > y + 0.6) for (const f of fl) if (polyHit(f.q, dot([s.from[0] + d[0] * k, s.from[1] + d[1] * k], 0.3))) { bad.push(`flight ${s.id}: head hits ${f.id} at ${k.toFixed(1)} m`); k = l; } }
}
for (const u of L.UPPER) for (const p of L.PAVILIONS) if (p.id !== u.on && p.h > u.y - 0.4 && polyHit(shrink(u.poly, -0.05), polyOf(p))) bad.push(`floor ${u.id} cuts ${p.id}`);
for (const q of L.S8_TOP) for (const u of L.UPPER) if (u.y === L.L4 && polyHit(shrink(q, -0.05), u.poly)) bad.push(`${u.id} cuts S8's fourth floor`);
// one walkable whole: floors of a level that touch and flights between them
{ const all = [L.L2, L.L3, L.L4].flatMap(y => level(y).map(f => ({ ...f, y }))), at = (y, p, sgn, d) => all.findIndex(f => f.y === y && polyHit(f.q, dot([p[0] + d[0] * sgn * 0.4, p[1] + d[1] * sgn * 0.4]))), ok2 = new Set();
  const link = []; all.forEach((f, i) => all.forEach((g, j) => { if (i < j && f.y === g.y && polyHit(shrink(f.q, 0.06), g.q)) link.push([i, j]); }));
  for (const s of L.STAIRS) { const l = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]), d = [(s.to[0] - s.from[0]) / l, (s.to[1] - s.from[1]) / l], h = at(s.y1 ?? L.L2, s.to, 1, d); if ((s.y0 ?? 0) < 1) ok2.add(h); else link.push([at(s.y0, s.from, -1, d), h]); }
  for (let n = -1; n !== ok2.size;) { n = ok2.size; for (const [i, j] of link) if (ok2.has(i) || ok2.has(j)) { ok2.add(i); ok2.add(j); } }
  all.forEach((f, i) => { if (!ok2.has(i)) bad.push(`floor ${f.id} cannot be reached`); }); }
if (L.L2 - L.DECK_T < 5) bad.push('deck underside below 5 m');
for (const l of L.LINKS) { const t = L.PAVILIONS.filter(p => polyGap(polyOf(p), rectPoly(l)) < 0.02); if (t.length !== 2 || t.some(p => p.floors < 3)) bad.push(`link at ${l.x0},${l.z0} must join two volumes of 3+ floors`); }
// arrangement of the official plans S-LG .. S-4/F
const E = (a, b, t) => { if (!(a < b)) bad.push('arrangement: ' + t); }, box = (no) => { const q = L.PAVILIONS.filter(p => p.no === no); return { x0: Math.min(...q.map(p => p.x0)), x1: Math.max(...q.map(p => p.x1)), z0: Math.min(...q.map(p => p.z0)), z1: Math.max(...q.map(p => p.z1)) }; }, c = (no) => mid(box(no));
for (const [a, b] of [['S1', 'S2'], ['S3', 'S4'], ['S5', 'S6'], ['S7', 'S8'], ['S9', 'S10']]) E(box(a).x1, box(b).x0 + 0.1, `${a} west of ${b}`);
for (const [a, b] of [['S1', 'S3'], ['S2', 'S4'], ['S3', 'S5'], ['S4', 'S6'], ['S5', 'S7'], ['S6', 'S8'], ['S7', 'S9'], ['S8', 'S10'], ['S9', 'S11']]) E(box(a).z1, box(b).z0, `${a} north of ${b}`);
E(box('S7').x1, F.x - F.w / 2, 'fountain east of S7'); E(F.x + F.w / 2, box('S8').x0, 'S8 east of the piazza'); E(Math.abs(c('S7')[1] - F.z), 5, "fountain before S7's front");
for (const no of ['S2', 'S4', 'S6', 'S8', 'S10']) E(1418, box(no).x1, `${no} reaches 三里屯路`); for (const [no, n] of [['S3', 2], ['S4', 3], ['S6', 3], ['S8', 3], ['S9', 3], ['S10', 2], ['S11', 3]]) if (L.PAVILIONS.filter(p => p.no === no).length !== n) bad.push(`${no} has ${n} volumes on the plans`);
if (by('S10').floors !== 5 || by('S8E').floors !== 4 || by('S8W').floors !== 4) bad.push('S10 has 5 floors, S8 4'); E(4.5, by('S10').h - by('S8E').h, 'S10 one floor above S8'); E(by('S10').h - by('S8E').h, 5.8, 'S10 one floor above S8');
for (const p of L.PAVILIONS) if (p.zone === 'S' && p.id !== 'S10' && p.floors > 4) bad.push(`${p.id} higher than four floors`);
if (polyGap(polyOf(by('S10W')), polyOf(by('S10'))) > 0.05) bad.push('S10W does not lean on S10');
if (L.LG_PORTALS.length !== 3) bad.push('three ways down to B1');
E(c('S7')[0], c('S8')[0], 'S7 faces S8'); E(mid(by('W'))[0], c('S7')[0], 'west zone lies west of the south zone'); E((by('N4').x1 - by('N4').x0) * 3, by('N4').z1 - by('N4').z0, 'N4 is a long north-south bar');
if (L.PAVILIONS.some(p => p.zone === 'N' && p.poly)) bad.push('north zone must stay orthogonal');
{ const dk = (id) => rectPoly(L.DECKS.find(d => d.id === id)), sl = (k) => L.SLABS.filter(q => q.id.startsWith(k)); if (!polyHit(sl('westCurve')[0].poly, dk('westTerrace')) || !polyHit(sl('westCurve').at(-1).poly, dk('westWalk'))) bad.push('the curved west bridge does not reach both sides');
  if (!polyHit(sl('sky')[0].poly, dk('northWalk')) || !polyHit(sl('sky').at(-1).poly, dk('skybridge'))) bad.push('the skybridge does not reach both sides');
  const br = L.DECKS.find(k => k.id === 'promenadeBridge'); for (const s of L.STAIRS) if (polyHit(laneQuad(s.from, s.to, s.w / 2), rectPoly(br))) bad.push(`stair ${s.id} hangs on the S9 - S10 bridge`); }
for (const [x, z] of [...L.LIGHT_BOLLARDS, ...L.PLAZA_TREES, ...L.PROMENADE_TREES, ...L.CANOPY.cols]) { const k = dot([x, z], 0.35); for (const o of [...stairs.filter(s => (s.s.y0 ?? 0) < 1), ...lanes, ...portals, basin, ...L.PAVILIONS.map(p => ({ id: p.id, q: polyOf(p) }))]) if (polyHit(k, o.q)) bad.push(`tree / column at ${x},${z} stands in ${o.id}`); }
// ring and branches lie on L2 floors (branch B inside S10W, all of them on the escalator at first)
const walk = (pts, n0, name, free = () => false) => pts.slice(n0 + 1).forEach((b, i) => { const a = pts[i + n0]; for (let t = 0; t <= 80; t++) { const x = a[0] + (b[0] - a[0]) * t / 80, z = a[1] + (b[1] - a[1]) * t / 80; if (!onFloor(x, z) && !free(x, z)) { bad.push(`${name} leaves the decks at ${x.toFixed(1)},${z.toFixed(1)}`); return; } } });
walk(L.L2_RING, 0, 'L2 ring'); walk(L.BRANCHES.A, 1, 'branch A'); walk(L.BRANCHES.C, 1, 'branch C');
{ const w = L.WEDGE_STAIR, q = laneQuad(w.from, w.to, w.w / 2), W = polyOf(by('S10W')); for (const k of q) if (!polyHit(dot(k, 0.05), shrink(W, -0.4))) bad.push('stair does not fit into S10W'); }
E(L.L4 + 0.5, L.CANOPY.y, 'canopy above the third floor');
if (!L.DECKS.some(d => d.id === 'westWalk' && Math.abs(d.x1 - L.S7_BACK_DOOR.x) < 0.01 && L.S7_BACK_DOOR.z > d.z0 && L.S7_BACK_DOOR.z < d.z1)) bad.push('S7 back door not on its deck');
const on = (r, f) => f(r.a) && f(r.b);
for (const [n, f] of [['x = 1320', q => Math.abs(q.x - 1320) < 1 && q.z >= -481 && q.z <= 1], ['z = -120', q => Math.abs(q.z + 120) < 1 && q.x >= 1199 && q.x <= 1441], ['z = -360', q => Math.abs(q.z + 360) < 1 && q.x >= 1199 && q.x <= 1441]]) if (plan.roads.some(r => on(r, f))) bad.push(`street ${n} is still a road inside a compound`);
if (plan.roads.filter(r => on(r, q => Math.abs(q.z + 240) < 1 && q.x >= 1199 && q.x <= 1441)).length < 1) bad.push('dividing street z = -240 is not open');
const X0 = 1206, X1 = 1429, Z0 = -469, Z1 = -11, nx = X1 - X0, nz = Z1 - Z0, solid = [...L.PAVILIONS.map(polyOf), basin.q, ...portals.map(p => p.q), ...stairs.filter(s => (s.s.y0 ?? 0) < 1).map(s => s.q)], ok = new Uint8Array(nx * nz);
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = X0 + i, z = Z0 + j, cell = rectPoly({ x0: x - 0.9, x1: x + 1.9, z0: z - 0.9, z1: z + 1.9 }); ok[j * nx + i] = solid.some(q => polyHit(cell, q)) ? 0 : 1; }
const q = [(-13 - Z0) * nx + (1388 - X0)]; ok[q[0]] = 2;
while (q.length) { const k = q.pop(), i = k % nx; for (const n of [i ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (n >= 0 && n < ok.length && ok[n] === 1) { ok[n] = 2; q.push(n); } }
// sides reachable on foot; adjoining volumes have fewer
for (const p of L.PAVILIONS) { const A = polyOf(p); let n = 0; A.forEach((a, i) => { const b = A[(i + 1) % A.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2 + (b[1] - a[1]) / l * 2, z = (a[1] + b[1]) / 2 - (b[0] - a[0]) / l * 2; if (ok[Math.floor(z - Z0) * nx + Math.floor(x - X0)] === 2) n++; }); if (n < (p.no === null && p.id[0] === 'S' ? 1 : { S8P: 1, S11C: 2, S11B: 2, S10W: 2, S10: 3, S2A: 2, S2B: 2, S8E: 1 }[p.id] ?? 3)) bad.push(`${p.id}: only ${n} sides reachable`); }
for (const d of [...L.DESTINATIONS, { id: 'entrance', stand: L.ENTRANCE.stand }]) if (ok[Math.floor(d.stand[1] - Z0) * nx + Math.floor(d.stand[0] - X0)] !== 2) bad.push(`destination ${d.id}: stand point not free`);
console.log(bad.length ? 'sanlitunCheck FAILED:\n  ' + bad.join('\n  ') : `sanlitunCheck OK (${L.PAVILIONS.length} volumes, ${L.NUMBERS.length} building numbers, ${L.DECKS.length} decks, ${L.STAIRS.length} stairs)`);
process.exit(bad.length ? 1 : 0);
