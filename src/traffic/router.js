// =====================================================================
//  Shortest-path routing on the intersection graph (Node-safe, no three.js).
//  table(node) = Float32Array(NI): free-flow travel time (s) from every intersection to `node`, cached per target
//  (Dijkstra with a binary heap, ~0.2 ms for the 1,089-node graph).  next(node, fromRoad, tab, rng) picks the road
//  to take at `node` towards the target: argmin over roads (not the one we came from, unless it is a dead end) of
//  time(road) + tab[far end], with a little jitter so a flow spreads over near-equal routes.
// =====================================================================
export function createRouter(plan) {
  const NI = plan.intersections.length, NR = plan.roads.length;
  const spd = (t) => plan.ROAD_TYPES[t].speed;
  const rFrom = new Int32Array(NR), rTo = new Int32Array(NR), rTime = new Float32Array(NR);
  for (const r of plan.roads) {
    rFrom[r.id] = r.from; rTo[r.id] = r.to;
    // seconds-like cost, but speed enters as sqrt(): arterials are preferred without every flow piling onto them
    // (free-flow time would make an arterial 2.5x cheaper than a street and saturate the few corridors)
    rTime[r.id] = r.length / (Math.sqrt(spd(r.type)) * 3.46) + (r.type === 'street' ? 3 : r.type === 'avenue' ? 2 : 1);
  }
  const adj = plan.intersections.map(n => n.roads);
  const cache = new Map();

  function dijkstra(target) {
    const dist = new Float32Array(NI).fill(1e9);
    // binary heap of (dist, node)
    const hd = new Float32Array(NI * 4), hn = new Int32Array(NI * 4);
    let hs = 0;
    const push = (d, n) => {
      let i = hs++;
      while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= d) break; hd[i] = hd[p]; hn[i] = hn[p]; i = p; }
      hd[i] = d; hn[i] = n;
    };
    const pop = () => {
      const d0 = hd[0], n0 = hn[0];
      hs--;
      if (hs > 0) {
        const d = hd[hs], n = hn[hs];
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= hs) break;
          if (c + 1 < hs && hd[c + 1] < hd[c]) c++;
          if (hd[c] >= d) break;
          hd[i] = hd[c]; hn[i] = hn[c]; i = c;
        }
        hd[i] = d; hn[i] = n;
      }
      popD = d0; return n0;
    };
    let popD = 0;
    dist[target] = 0; push(0, target);
    while (hs > 0) {
      const n = pop();
      if (popD > dist[n]) continue;
      for (const rid of adj[n]) {
        const m = rFrom[rid] === n ? rTo[rid] : rFrom[rid];
        const nd = popD + rTime[rid];
        if (nd < dist[m]) { dist[m] = nd; push(nd, m); }
      }
    }
    return dist;
  }
  function table(target) {
    let t = cache.get(target);
    if (!t) { t = dijkstra(target); cache.set(target, t); }
    return t;
  }
  /** road to take at `node` towards the table's target, -1 when nothing is better than turning round */
  function next(node, fromRoad, tab, rng, allow, pen, jit = 0.25) {
    let best = -1, bc = 1e18, fallback = -1;
    for (const rid of adj[node]) {
      if (allow && !allow(rid)) continue;
      const m = rFrom[rid] === node ? rTo[rid] : rFrom[rid];
      if (rid === fromRoad) { fallback = rid; continue; }
      if (tab[m] >= 1e8) continue;                       // other component (water / isolated)
      const c = (rTime[rid] + tab[m] + (pen ? pen(rid) : 0)) * (1 + jit * rng());
      if (c < bc) { bc = c; best = rid; }
    }
    return best >= 0 ? best : fallback;
  }
  return { table, next, rTime, NI, cacheSize: () => cache.size };
}
