// =====================================================================
//  Shortest-path routing on the intersection graph (Node-safe, no three.js).
//  Directed graph (RFC 0001 B.7): a two-way road contributes an edge each way, a `oneway` road (a -> b only) one edge.
//  Adjacency is CSR (outStart/outRid for leaving a node, inStart/inRid for arriving), built in the order of
//  plan.intersections[n].roads so a plan without one-way roads routes exactly as before.
//  table(node) = Float32Array(NI): free-flow travel time (s) from every intersection to `node`, cached per target
//  (backward Dijkstra with a binary heap, ~0.2 ms for the 1,089-node graph).  next(node, fromRoad, tab, rng) picks the road
//  to take at `node` towards the target: argmin over roads that may be entered at `node` (not the one we came from, unless it is
//  a dead end and two-way) of time(road) + tab[far end], with a little jitter so a flow spreads over near-equal routes.
//  With turn rules (turns.js, roadsV2) the search runs over directed road legs instead of nodes, because what may follow depends on the leg one
//  arrives on: tab.leg[road * 2 + (a->b ? 0 : 1)] = time from the END of that leg to the target; tab[node] = best over the legs leaving it.
//  `via` = the road taken after the target node (a site's access road): only arrivals that may turn into it count.
// =====================================================================
export function createRouter(plan, rules = null) {
  const TR = rules && rules.any ? rules : null;
  const NI = plan.intersections.length, NR = plan.roads.length;
  const rFrom = new Int32Array(NR), rTo = new Int32Array(NR), rTime = new Float32Array(NR), rOne = new Uint8Array(NR);
  const ints = plan.intersections;
  for (const r of plan.roads) {
    rFrom[r.id] = r.from; rTo[r.id] = r.to; rOne[r.id] = r.oneway ? 1 : 0;
    // seconds-like cost, but speed enters as sqrt(): arterials are preferred without every flow piling onto them
    // (free-flow time would make an arterial 2.5x cheaper than a street and saturate the few corridors)
    const spd = r.speed ?? plan.ROAD_TYPES[r.type].speed;
    let pen = r.type === 'street' ? 3 : r.type === 'avenue' ? 2 : 1;
    let effSpd = spd;
    if (plan.roadsV2) {
      const kf = ints[r.from].kind, kt = ints[r.to].kind;
      if (r.oneway) {
        pen = kt === 'shape' ? 0 : (kt === 'merge' || kt === 'diverge') ? 0.2 : pen;
      } else if (kf === 'shape' && kt === 'shape') {
        pen = 0;
      } else if (kf === 'shape' || kt === 'shape') {
        pen *= 0.5;
      } else if ((r.kind === 'boulevard' || r.kind === 'bridge' || r.kind === 'approach') && (kf === 'merge' || kf === 'diverge' || kt === 'merge' || kt === 'diverge')) {
        pen = 0.3;
      }
      if (r.kind === 'ramp') effSpd = spd * 1.45;
      else if (r.kind === 'boulevard' || r.kind === 'bridge') effSpd = spd * 1.15;
    }
    rTime[r.id] = r.length / (Math.sqrt(effSpd) * 3.46) + pen;
  }
  // may a vehicle ENTER road rid at node n (n is an end of rid)?  one-way roads only at their `from` end
  const canEnter = (rid, n) => !rOne[rid] || rFrom[rid] === n;
  const outStart = new Int32Array(NI + 1), inStart = new Int32Array(NI + 1);
  for (let n = 0; n < NI; n++) {
    let o = 0, i = 0;
    for (const rid of plan.intersections[n].roads) { if (canEnter(rid, n)) o++; if (!rOne[rid] || rTo[rid] === n) i++; }
    outStart[n + 1] = outStart[n] + o; inStart[n + 1] = inStart[n] + i;
  }
  const outRid = new Int32Array(outStart[NI]), inRid = new Int32Array(inStart[NI]);
  for (let n = 0; n < NI; n++) {
    let o = outStart[n], i = inStart[n];
    for (const rid of plan.intersections[n].roads) { if (canEnter(rid, n)) outRid[o++] = rid; if (!rOne[rid] || rTo[rid] === n) inRid[i++] = rid; }
  }
  const cache = new Map();
  const heapN = NR * 2 + NI + 8;

  function dijkstra(target) {
    const dist = new Float32Array(NI).fill(1e9);
    // binary heap of (dist, node)
    const hd = new Float32Array(heapN), hn = new Int32Array(heapN);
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
      for (let p = inStart[n], e = inStart[n + 1]; p < e; p++) {      // roads that can be driven INTO n: relax their far end
        const rid = inRid[p];
        const m = rFrom[rid] === n ? rTo[rid] : rFrom[rid];
        const nd = popD + rTime[rid];
        if (nd < dist[m]) { dist[m] = nd; push(nd, m); }
      }
    }
    return dist;
  }
  // ---- search over directed legs (turn rules) ----
  const legTail = (l) => ((l & 1) === 0 ? rFrom[l >> 1] : rTo[l >> 1]);
  const legHeap = TR ? { d: new Float32Array(NR * 8 + 64), l: new Int32Array(NR * 8 + 64) } : null;
  function dijkstraLegs(target, via) {
    const T = new Float32Array(NR * 2).fill(1e9), dist = new Float32Array(NI).fill(1e9), hd = legHeap.d, hl = legHeap.l;
    let hs = 0;
    const push = (d, l) => {
      let i = hs++;
      while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= d) break; hd[i] = hd[p]; hl[i] = hl[p]; i = p; }
      hd[i] = d; hl[i] = l;
    };
    const seed = (rid) => { const l = rid * 2 + (rTo[rid] === target ? 0 : 1); T[l] = 0; push(0, l); };
    for (let p = inStart[target], e = inStart[target + 1]; p < e; p++) if (via < 0 || (inRid[p] !== via && TR.ok(target, inRid[p], via))) seed(inRid[p]);
    if (hs === 0) for (let p = inStart[target], e = inStart[target + 1]; p < e; p++) seed(inRid[p]);
    dist[target] = 0;
    while (hs > 0) {
      const d0 = hd[0], l = hl[0];
      if (--hs > 0) {
        const d = hd[hs], x = hl[hs];
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= hs) break;
          if (c + 1 < hs && hd[c + 1] < hd[c]) c++;
          if (hd[c] >= d) break;
          hd[i] = hd[c]; hl[i] = hl[c]; i = c;
        }
        hd[i] = d; hl[i] = x;
      }
      if (d0 > T[l]) continue;
      const rid = l >> 1, n = legTail(l), nd = d0 + rTime[rid];           // legs that may continue into l
      if (nd < dist[n]) dist[n] = nd;
      for (let p = inStart[n], e = inStart[n + 1]; p < e; p++) {
        const q = inRid[p];
        if (q === rid || !TR.ok(n, q, rid)) continue;
        const m = q * 2 + (rTo[q] === n ? 0 : 1);
        if (nd < T[m]) { T[m] = nd; push(nd, m); }
      }
    }
    dist.leg = T;
    return dist;
  }
  function table(target, via = -1) {
    const key = TR ? target * (NR + 1) + via + 1 : target;
    let t = cache.get(key);
    if (!t) { t = TR ? dijkstraLegs(target, via) : dijkstra(target); cache.set(key, t); }
    return t;
  }
  /** road to take at `node` towards the table's target, -1 when nothing is better than turning round (never on a one-way road) */
  function next(node, fromRoad, tab, rng, allow, pen, jit = 0.25) {
    let best = -1, bc = 1e18, fallback = -1;
    for (let p = outStart[node], e = outStart[node + 1]; p < e; p++) {
      const rid = outRid[p];
      if (allow && !allow(rid)) continue;
      const m = rFrom[rid] === node ? rTo[rid] : rFrom[rid];
      if (rid === fromRoad) { if (!TR || TR.ok(node, rid, rid)) fallback = rid; continue; }
      if (TR && !TR.ok(node, fromRoad, rid)) continue;
      const rest = TR ? tab.leg[rid * 2 + (m === rTo[rid] ? 0 : 1)] : tab[m];
      if (rest >= 1e8) continue;                         // other component (water / isolated)
      const c = (rTime[rid] + rest + (pen ? pen(rid) : 0)) * (1 + jit * rng());
      if (c < bc) { bc = c; best = rid; }
    }
    return best >= 0 ? best : fallback;
  }
  return { table, next, rTime, NI, canEnter, outStart, outRid, cacheSize: () => cache.size };
}
