// =====================================================================
//  roadSignPlan - pure (Node-safe) siting of ramp / exit guide signs for roadsV2 (RFC 0001 P5, issue #54).
//  One "exit" per DIVERGE node of the riverside boulevard: the boulevard chain, the travel direction that meets the nose, the
//  ramp's destination district (follow the ramp chain to its end, continue 600 m, ask plan.districts) and the district straight
//  ahead. roadSigns.js draws the signs, props/streetProps.js keeps its trees / lights out of the sign footprints.
//  Right / left traffic: the caller passes drivingSide; sides are expressed as dsg = +1 (keep right) / -1 (keep left).
// =====================================================================
import { buildChains } from '../props/curves.js';

export const GANTRY_D = 100;       // metres before the nose: overhead gantry
export const ADVANCE_D = 230;      // roadside advance sign

/** district record containing (x,z) (clamped into the world) */
export function districtAt(plan, x, z) {
  const H = plan.HALF - 1, cx = Math.max(-H, Math.min(H, x)), cz = Math.max(-H, Math.min(H, z));
  for (const d of plan.districts || []) if (cx >= d.rect.minX && cx <= d.rect.maxX && cz >= d.rect.minZ && cz <= d.rect.maxZ) return d;
  return null;
}

/**
 * @returns { exits: [{ nodeId, x, z, chain, sigma, Sn, dsg, rampSide: 1|-1 (+1 = ramp leaves on the driver's right), T:{x,z}, rampId, exitDest, aheadDest }] }
 *   sigma = +1 when the travel direction runs along the chain (a -> b), -1 against it.
 */
export function planRoadSigns(plan, drivingSide = 'right') {
  const dsg = drivingSide === 'left' ? -1 : 1;
  const nodes = plan.intersections, RL = plan.roads;
  const chains = buildChains(plan, r => r.kind === 'boulevard' && (!r.structure || r.structure === 'grade'));
  const nodeChain = new Map();
  for (const ch of chains) for (const nd of ch.nodes) nodeChain.set(nd.id, { chain: ch, S: nd.S });
  const rampFrom = new Map();
  for (const r of RL) if (r.kind === 'ramp') rampFrom.set(r.from, r);
  const exits = [];
  for (const n of nodes) {
    if (n.kind !== 'diverge' || !n.roads.length) continue;
    const ramp = n.roads.map(i => RL[i]).find(r => r.kind === 'ramp' && r.from === n.id);
    const hit = nodeChain.get(n.id);
    if (!ramp || !hit) continue;
    // the boulevard leg whose travel direction (into the node) matches the ramp heading
    let best = null;
    for (const r of n.roads.map(i => RL[i])) {
      if (r.kind !== 'boulevard') continue;
      const sg = r.to === n.id ? 1 : -1, T = { x: r.dir.x * sg, z: r.dir.z * sg };
      const dot = T.x * ramp.dir.x + T.z * ramp.dir.z;
      if (!best || dot > best.dot) best = { sg, T, dot };
    }
    if (!best || best.dot < 0.1) continue;
    const side = (-best.T.z * ramp.dir.x + best.T.x * ramp.dir.z) >= 0 ? 1 : -1;   // + = ramp on the right of travel
    // destination: end of the ramp chain, then 600 m further along its last direction
    let r = ramp, guard = 0;
    while (guard++ < 80) { const nx = rampFrom.get(r.to); if (!nx || nx.id === r.id) break; r = nx; }
    const end = nodes[r.to];
    const viaBridge = end.roads.some(i => RL[i].kind === 'approach' || RL[i].kind === 'bridge') || r.structure === 'bridge';
    const exitDest = districtAt(plan, end.x + r.dir.x * 600, end.z + r.dir.z * 600);
    const aheadDest = districtAt(plan, n.x + best.T.x * 700, n.z + best.T.z * 700);
    exits.push({ nodeId: n.id, x: n.x, z: n.z, chain: hit.chain, sigma: best.sg, Sn: hit.S, dsg, rampSide: side, T: best.T, rampId: ramp.id, exitDest, aheadDest, viaBridge });
  }
  return { exits, chains };
}
