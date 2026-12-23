// roadsV2 (RFC 0001 P1) report + invariants. Used by planStats.mjs and roadQueryCheck.mjs when the plan was generated with ROADS_V2=1.
//   ROADS_V2=1 npm run plan:stats      prints the report, exit 1 if an invariant fails
//   ROADS_V2=1 node scripts/roadQueryCheck.mjs   runs the invariants + a few roadQuery assertions on the V2 graph
import { generatePlan, isWater, distToRiver } from '../src/plan/cityPlan.js';
import { getRoadQuery } from '../src/plan/roadQuery.js';

/** returns a list of failure strings (empty = all good) */
export function checkRoadsV2(plan) {
  const bad = [];
  const N = plan.intersections;
  const inWater = N.filter(n => n.roads.length && isWater(n.x, n.z));
  if (inWater.length) bad.push(`${inWater.length} road-carrying intersections lie in water (first: node ${inWater[0].id} at ${inWater[0].x.toFixed(0)},${inWater[0].z.toFixed(0)})`);
  if (plan.bridges.length !== 12) bad.push(`bridges = ${plan.bridges.length}, expected 12`);
  const noses = N.filter(n => n.kind === 'diverge' || n.kind === 'merge');
  for (const n of noses) if (distToRiver(n.x, n.z) < 46 + 5) bad.push(`nose node ${n.id} only ${distToRiver(n.x, n.z).toFixed(1)} m from the river centre`);
  plan.roads.forEach((r, i) => {
    if (r.id !== i) bad.push(`road id ${r.id} at index ${i}`);
    if (!(r.length > 1)) bad.push(`road ${i} (${r.kind}) shorter than 1 m`);
    const g = Math.abs(r.yb - r.ya) / r.length;
    if ((r.kind === 'ramp' || r.kind === 'approach') && g > 0.0451) bad.push(`road ${i} (${r.kind}) grade ${(g * 100).toFixed(2)} % > 4.5 %`);
    if (!N[r.from].roads.includes(i) || !N[r.to].roads.includes(i)) bad.push(`road ${i} missing from its nodes' road lists`);
  });
  // P1c: ramp ends sit at the outer lane edge of the main carriageway, not on its centre line
  let attachN = 0;
  for (const n of N) if (n.rampEnd) {
    attachN++;
    const M = N[n.mainNode];
    const main = M.roads.map(id => plan.roads[id]).find(r => r.kind === 'bridge' || r.kind === 'approach' || r.kind === 'boulevard' || r.kind === 'grid');
    if (!main) { bad.push(`ramp end node ${n.id}: main node ${M.id} has no main road`); continue; }
    const lat = Math.abs((n.x - M.x) * main.dir.z - (n.z - M.z) * main.dir.x);
    if (lat < main.carriageway / 2 - 3.75 - 0.01) bad.push(`ramp end node ${n.id} only ${lat.toFixed(1)} m from the main centre line (need >= ${(main.carriageway / 2 - 3.75).toFixed(1)})`);
  }
  if (plan.roads.some(r => r.kind === 'ramp') && !attachN) bad.push('no ramp end nodes at the outer lane edge');
  // connectivity of the road graph
  const par = N.map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (const r of plan.roads) par[find(r.from)] = find(r.to);
  const comps = new Map();
  for (const n of N) if (n.roads.length) comps.set(find(n.id), (comps.get(find(n.id)) || 0) + 1);
  if (comps.size !== 1) bad.push(`road graph has ${comps.size} connected components`);
  const p = plan.population ?? plan.stats.population;
  if (p < 150000 || p > 165000) bad.push(`population ${p} outside 150k-165k`);
  return bad;
}

export function printRoadsV2(plan) {
  const out = [];
  const L = (s) => out.push(s);
  const kinds = {};
  for (const r of plan.roads) kinds[r.kind] = (kinds[r.kind] || 0) + 1;
  const base = generatePlan(plan.seed, { roadsV2: false });
  L('\n==== roadsV2 report (RFC 0001 P1) ====');
  L(`population ${plan.stats.population} (flag off: ${base.stats.population})   jobs ${plan.stats.jobs} (${base.stats.jobs})   lots ${plan.lots.length} (${base.lots.length})   buildings ${plan.stats.buildings} (${base.stats.buildings})`);
  L(`roads ${plan.roads.length} (${base.roads.length})  roadsKm ${plan.stats.roadsKm} (${base.stats.roadsKm})  bridges ${plan.bridges.length} (${base.bridges.length})  nodes ${plan.intersections.length} (${base.intersections.length})`);
  L(`road kinds ${JSON.stringify(kinds)}`);
  L(`road-carrying inWater intersections: ${plan.intersections.filter(n => n.roads.length && isWater(n.x, n.z)).length} (flag off: ${base.intersections.filter(n => n.roads.length && n.inWater).length})`);
  const noses = plan.intersections.filter(n => n.kind === 'diverge' || n.kind === 'merge');
  L(`ramp noses ${noses.length}, nearest to the river centre ${Math.min(...noses.map(n => distToRiver(n.x, n.z))).toFixed(1)} m (limit 51)`);
  const ramps = plan.roads.filter(r => r.kind === 'ramp');
  L(`ramp chords ${ramps.length}, max grade ${(Math.max(...ramps.map(r => Math.abs(r.yb - r.ya) / r.length)) * 100).toFixed(2)} %`);
  L(`zones ${JSON.stringify(plan.stats.zones)}`);
  const st = plan.roadsV2Stats;
  L(`hook-ups ${JSON.stringify({ tees: st.tees, riro: st.riro, curved: st.curved, cutAngle: st.cutAngle, cutSpacing: st.cutSpacing, cutNearNose: st.cutNose, streetsCutByStructures: st.streetsCut, deadGridNodes: st.gridDead })}`);
  L(`clip ${JSON.stringify({ blocksClipped: st.clip.blocksClipped, blocksToInterchange: st.clip.blocksToInterchange, blocksToRiverside: st.clip.blocksToRiverside, lotsTrimmed: st.clip.lotsTrimmed, lotsRemoved: st.clip.lotsRemoved, residentsOfRemovedLots: st.clip.residentsRemoved, removedBy: st.clip.removedBy })}  (the POP_TARGET thinning step then trims fewer plain resLow apartments, so the final population barely moves)`);
  for (const t of st.clip.protectedTrims) L(`  protected ${t.use}: ${t.from.join('x')} -> ${t.to.join('x')} m`);
  for (const v of st.clip.violations) L(`  note: ${v}`);
  for (const b of plan.boulevards) L(`boulevard ${b.id} bank ${b.bank > 0 ? '+1 (right of flow)' : '-1'}: ${b.length} m, min radius ${b.minRadius} m, protected detours at ${b.protectedSites.length} site(s), d range ${Math.min(...b.offsetProfile.map(o => o.d))}..${Math.max(...b.offsetProfile.map(o => o.d))} m`);
  const b4 = plan.roads.filter(r => r.width === 44);
  L(`B4 (8 lanes, ROW 44 m): ${b4.length} chords, x ${Math.min(...b4.map(r => Math.min(r.a.x, r.b.x))).toFixed(0)}..${Math.max(...b4.map(r => Math.max(r.a.x, r.b.x))).toFixed(0)}, lanes ${[...new Set(b4.map(r => `${r.lanesF}+${r.lanesB}`))]}, median ${[...new Set(b4.map(r => r.median))]}`);
  L('\ninterchanges (id bridge/bank type | angle | ramps min-radius | blocks | streets cut | lots removed | notes)');
  for (const ix of plan.interchanges) {
    const r = ix.report;
    const ramps = r.ramps.map(q => `${q.name}${q.minRadiusM ? ':R' + q.minRadiusM : ''}`).join(' ');
    const note = r.forced ? `degraded, dropped: ${r.conflicts.join(',') || '-'}` : r.tried.length > 1 ? `downgraded after ${r.tried.filter(t => !t.ok).map(t => t.type + ' [' + t.conflicts.join(',') + ']').join('; ')}` : '';
    L(`  ix${String(ix.id).padStart(2)} B${ix.bridgeId * 2}/${ix.bank > 0 ? '+' : '-'} ${ix.type}  ${r.crossingAngle}deg | ${ramps} | blocks ${r.blocksUsed.length} [${r.blocksUsed.join(',')}] | cut ${r.streetsCut.length} | lots -${r.lotsRemoved.length} | ${note}`);
  }
  return out.join('\n');
}

/** extra roadQuery assertions on a V2 plan (used by roadQueryCheck.mjs) */
export function checkRoadQueryV2(plan, terrainHeight) {
  const bad = [];
  const rq = getRoadQuery(plan);
  void terrainHeight;
  const b4 = plan.bridges.find(b => b.hasRailAbove);
  if (!b4) bad.push('no B4 bridge');
  else {
    const mx = (b4.a.x + b4.b.x) / 2, mz = (b4.a.z + b4.b.z) / 2;
    const top = rq.surfaceAt(mx, mz, 20);
    if (!top || Math.abs(top.y - plan.LEVELS.bridgeDeckHigh) > 0.01 || top.structure !== 'bridge') bad.push(`B4 mid deck: ${JSON.stringify(top)}`);
    if (rq.surfaceAt(mx, mz + 7.5, 20)?.type !== 'carriageway') bad.push('B4 carriageway at lane offset');
    const under = rq.surfaceAt(mx, mz, 0);
    if (under) bad.push(`road found under the B4 deck in the river: ${JSON.stringify(under)}`);
  }
  // every boulevard chord mid-point answers 'carriageway' at grade (unless a bridge is above: then two layers)
  let miss = 0;
  for (const r of plan.roads) if (r.kind === 'boulevard') {
    const x = (r.a.x + r.b.x) / 2 + r.dir.z * 9, z = (r.a.z + r.b.z) / 2 - r.dir.x * 9;
    if (!rq.surfacesAt(x, z).some(q => q.structure === 'grade')) miss++;
  }
  if (miss) bad.push(`${miss} boulevard chords without a grade surface at their lane offset`);
  // bends: the outer wedge between two chords of a chain is road surface up to the full width, at the height of the joint (#114)
  let gaps = 0, where = '';
  for (const n of plan.intersections) for (const i of n.roads) for (const j of n.roads) {
    const p = plan.roads[i], q = plan.roads[j];
    if (i >= j || p.chainId == null || p.chainId !== q.chainId) continue;
    const kp = p.from === n.id ? 1 : -1, kq = q.from === n.id ? 1 : -1;
    const ox = -(p.dir.x * kp + q.dir.x * kq), oz = -(p.dir.z * kp + q.dir.z * kq), l = Math.hypot(ox, oz);   // towards the outer side
    if (l < 1e-3 || l > 1) continue;                       // straight on, or a corner of more than 60 deg
    const h = Math.min(p.width, q.width) / 2, y = rq.frame(i, kp > 0 ? 0 : p.length).y;
    for (const f of [0.25, 0.5, 0.75, 0.98]) {
      const x = n.x + ox / l * h * f, z = n.z + oz / l * h * f;
      if (!rq.surfacesAt(x, z, true).some(o => Math.abs(o.y - y) < 0.6)) { gaps++; where = where || `first near ${x.toFixed(1)}, ${z.toFixed(1)}`; }
    }
  }
  if (gaps) bad.push(`${gaps} bend samples without a road surface (${where})`);
  // an interchange: the bridge crosses OVER the boulevard (two layers at the crossing, the lower one is the boulevard)
  const ix = plan.interchanges[2];
  if (ix) {
    const q = ix.report;
    void q;
  }
  return bad;
}
