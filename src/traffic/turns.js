// =====================================================================
//  Turn rules of the roadsV2 graph (Node-safe, no three.js).  Issue #114.
//  A ramp touches only ONE carriageway of the road it leaves / joins, but the graph node is shared by both directions. Without rules a
//  vehicle on the far carriageway could swing back over the double yellow line into an exit, or leave an entry ramp against the traffic.
//    merge / diverge   each leg belongs to one direction ("stream") of the main road: a movement must stay in its stream
//    shape             a bend of one road: no turning round
//    tee with `riro`   right-in right-out: only the kerb-side turns and straight on
//  Everything else (grid junctions, signalled tees, world-edge gates) is free, as is the whole legacy network.
// =====================================================================
/** @param side +1 right-hand traffic, -1 left-hand.  @returns {{ ok(node, rIn, rOut): boolean, ruled(node): boolean, any: boolean }} */
export function createTurnRules(plan, side = 1) {
  const ints = plan.intersections, roads = plan.roads;
  const banned = new Set(), ruled = new Uint8Array(ints.length), NR = roads.length;
  if (plan.roadsV2) for (const nd of ints) {
    const k = nd.kind, junction = k === 'merge' || k === 'diverge';
    if (!(junction || k === 'shape' || (k === 'tee' && nd.riro)) || nd.roads.length < 2) continue;
    ruled[nd.id] = 1;
    // unit headings away from the node
    const legs = nd.roads.map((id) => { const r = roads[id], s = r.from === nd.id ? 1 : -1; return { id, r, x: r.dir.x * s, z: r.dir.z * s }; });
    const axis = legs.find(l => l.r.kind !== 'ramp') || legs[0];
    for (const a of legs) for (const b of legs) {                       // drive in on a, out on b
      if (a.r.oneway && a.r.to !== nd.id) continue;
      if (b.r.oneway && b.r.from !== nd.id) continue;
      let ok = a !== b;
      if (ok && junction) ok = -(a.x * axis.x + a.z * axis.z) * (b.x * axis.x + b.z * axis.z) > 0;
      if (ok && k === 'tee') { const c = -(a.x * b.x + a.z * b.z), t = -a.x * b.z + a.z * b.x; ok = c > 0.8 || t * side > 0; }   // t > 0: b lies to the right of the way in
      if (!ok) banned.add(a.id * NR + b.id);
    }
  }
  // two roads can share both ends only on a ring of two; the key is still unique per node because a ban names (in, out) and `node` is where they meet
  return { ok: (node, rIn, rOut) => ruled[node] === 0 || !banned.has(rIn * NR + rOut), ruled: (node) => ruled[node] === 1, any: banned.size > 0, count: banned.size };
}
