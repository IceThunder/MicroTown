// =====================================================================
//  City bus lines (Node-safe, no three.js): every line is a closed loop of directed road legs out to a far terminus and back, so the
//  stops on both sides of the road are served and a bus never has to turn round.
//  leg = road * 2 + (a->b ? 0 : 1), the same key the traffic simulation uses. Same plan + same stops = same lines.
//    createBusLines(plan, { stopOn, may, cost }) -> { lines, byLeg, serving, legLen }
//      stopOn[leg]  index of the stop a bus can pull up at on that leg, -1 = none;  stopAt[leg]  metres along the leg
//      may(a, b)    may a bus go from leg a into leg b (turn rules, room for its body)
//      cost(leg)    relative cost per metre, 0 = closed to buses
//      side(leg)    the same for small streets, used only to reach a stop on a road whose other end meets nothing but small streets
//    line: { id, no, color, legs[], cum[] (metres before each leg), len, stops: [{ stop, k, at }] (loop order), turn (index in stops of the far
//            terminus), a, b (stop indices of the termini) }
// =====================================================================
const COLORS = ['#d8442f', '#1c8a56', '#b0701a', '#2468b4', '#8a3fa0', '#0f8b8d', '#c2356e', '#5b7a1e', '#4a55b8', '#a5522a'];
const NUMBERS = ['1', '2', '3', '5', '6', '7', '8', '9', '10', '11', '12', '15', '16', '18', '19', '20', '21', '22', '23', '25', '26', '27', '28', '29', '30', '31', '32', '33', '35', '36', '37', '38', '39', '50', '51', '52', '53', '55', '56', '57'];

export function createBusLines(plan, { stops, stopOn, stopAt, may, cost, side = () => 0, maxLines = 40, maxLen = 9000, minNew = 2, minStops = 9 }) {
  const roads = plan.roads, ints = plan.intersections, NL = roads.length * 2;
  const head = (l) => { const r = roads[l >> 1]; return (l & 1) ? r.from : r.to; };
  let out = Array.from({ length: NL }, () => null), small = false;
  const open = (l) => cost(l) || (small ? side(l) : 0);
  const next = (l) => {                         // legs a bus may continue on
    if (out[l]) return out[l];
    const n = head(l), a = [];
    for (const q of ints[n].roads) {
      if (q === l >> 1 || (roads[q].oneway && roads[q].from !== n)) continue;
      const m = q * 2 + (roads[q].from === n ? 0 : 1);
      if (open(m) > 0 && may(l, m)) a.push(m);
    }
    return (out[l] = a);
  };
  const served = new Uint8Array(stops.length), used = new Uint8Array(NL);
  const dist = new Float64Array(NL), prev = new Int32Array(NL);
  // cheapest way from leg a to leg b; legs with stops nobody serves yet are attractive, so is the other side of the way out
  function path(a, b, back) {
    dist.fill(Infinity); prev.fill(-1);
    const H = [[0, a]]; dist[a] = 0;
    const push = (e) => { let i = H.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (H[p][0] <= e[0]) break; H[i] = H[p]; i = p; } H[i] = e; };
    const pop = () => { const t = H[0], e = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return t; };
    while (H.length) {
      const [d, l] = pop(); if (d > dist[l]) continue;
      if (l === b && d > 0) break;
      const r = roads[l >> 1], s = (l & 1) ? -1 : 1;
      for (const m of next(l)) {
        const q = roads[m >> 1], t = (m & 1) ? -1 : 1, st = stopOn[m];
        let w = q.length * cost(m) * (st < 0 ? 1.4 : served[st] ? 0.75 : 0.35);
        if (back && back.has(m ^ 1)) w *= 0.7; else if (back && back.has(m)) w *= 2.5;
        if (r.dir.x * s * q.dir.x * t + r.dir.z * s * q.dir.z * t < 0.7) w += 90;      // a turn: real lines go straight
        if (d + w < dist[m]) { dist[m] = d + w; prev[m] = l; push([d + w, m]); }
      }
    }
    if (prev[b] < 0) return null;
    const p = [b]; for (let l = prev[b]; l !== a; l = prev[l]) p.push(l); p.push(a);
    return p.reverse();
  }
  const legOf = new Map(); for (let l = 0; l < NL; l++) if (stopOn[l] >= 0 && cost(l) > 0) legOf.set(stopOn[l], l);
  const all = [...legOf.keys()], lines = [], dead = new Set();
  for (let guard = 0; lines.length < maxLines && guard < 80; guard++) {
    // termini: the unserved stop farthest out, and the stop that lies best across the city from it
    let A = -1, ad = -1; for (const i of all) if (!served[i] && !dead.has(i)) { const d = Math.hypot(stops[i].x, stops[i].z); if (d > ad) { ad = d; A = i; } }
    if (A < 0) break;
    let B = -1, bs = -1;
    for (const i of all) {
      if (i === A) continue;
      const d = Math.hypot(stops[i].x - stops[A].x, stops[i].z - stops[A].z); if (d < 900 || d > 2900) continue;
      const s = (served[i] ? 0.45 : 1) * (1 - Math.abs(d - 2000) / 2600); if (s > bs) { bs = s; B = i; }
    }
    dead.add(A); if (B < 0) continue;
    const la = legOf.get(A), lb = legOf.get(B), go = path(la, lb, null); if (!go) continue;
    const ret = path(lb, la, new Set(go)); if (!ret) continue;
    const legs = [...go, ...ret.slice(1, -1)], cum = []; let len = 0; for (const l of legs) { cum.push(len); len += roads[l >> 1].length; }
    const st = []; let fresh = 0, turn = 0;
    legs.forEach((l, k) => { const i = stopOn[l]; if (i < 0) return; if (l === lb && !turn) turn = st.length; st.push({ stop: i, k, at: cum[k] + stopAt[l] }); if (!served[i]) fresh++; });
    if (fresh < minNew || st.length < minStops || len > 12000) continue;
    for (const q of st) served[q.stop] = 1; for (const l of legs) used[l]++;
    const n = lines.length; lines.push({ id: n, no: NUMBERS[n % NUMBERS.length], color: COLORS[n % COLORS.length], legs, cum, len, stops: st, turn, a: A, b: B });
  }
  // stops still left over: the line that has the shortest way round by them takes them in (neither terminus nor the only line of a stop is cut off)
  const from = (l) => { const r = roads[l >> 1], n = (l & 1) ? r.to : r.from, a = []; for (const q of ints[n].roads) { const m = q * 2 + (roads[q].to === n ? 0 : 1); if (open(m) > 0 && next(m).includes(l)) a.push(m); } return a; };
  const lenOf = (l) => roads[l >> 1].length;
  /** shortest ways from leg u (step = next) or to it (step = from), up to R metres: leg -> [weighted metres of the legs between, leg before it] */
  const around = (u, step, R) => {
    const D = new Map([[u, [0, -1]]]), todo = new Set([u]);
    while (todo.size) {
      let l = -1, d = Infinity; for (const o of todo) if (D.get(o)[0] < d) { d = D.get(o)[0]; l = o; }
      todo.delete(l);
      for (const m of step(l)) { const w = d + (l === u ? 0 : lenOf(l) * open(l)); if (w < R && (!D.has(m) || w < D.get(m)[0])) { D.set(m, [w, l]); todo.add(m); } }
    }
    return D;
  };
  const chain = (D, l) => { const p = []; for (let m = D.get(l)[1]; m >= 0 && D.get(m)[1] >= 0; m = D.get(m)[1]) p.push(m); return p; };      // legs strictly between l and u, from l's side
  const times = new Int32Array(stops.length); for (const L of lines) for (const q of L.stops) times[q.stop]++;
  const measure = (L) => {
    L.cum = []; L.len = 0; for (const l of L.legs) { L.cum.push(L.len); L.len += lenOf(l); }
    L.stops = []; L.legs.forEach((l, k) => { if (stopOn[l] < 0) return; if (stopOn[l] === L.b) L.turn = L.stops.length; L.stops.push({ stop: stopOn[l], k, at: L.cum[k] + stopAt[l] }); });
  };
  for (const pass of [0, 1]) for (const i of all) {
    if (pass && !small) { small = true; out = Array.from({ length: NL }, () => null); }
    if (times[i]) continue;
    const u = legOf.get(i), to = around(u, from, 1500), on = around(u, next, 1500); let best = null, bw = Infinity;
    for (const L of lines) {
      const n = L.legs.length, end = L.legs.indexOf(legOf.get(L.b));
      for (let a = 0; a < n; a++) {
        if (!to.has(L.legs[a])) continue;
        let cut = 0;
        for (let b = a + 1; b <= n && b < a + 16; b++) {
          const lb = L.legs[b % n];
          if (on.has(lb)) {
            const w = to.get(L.legs[a])[0] + lenOf(u) + on.get(lb)[0] - cut;
            if (w < bw && L.len + w < maxLen) {
              const mid = [...chain(to, L.legs[a]), u, ...chain(on, lb).reverse()], rest = new Set([...L.legs.slice(0, a + 1), ...L.legs.slice(b)]);
              if (new Set(mid).size === mid.length && !mid.some((l) => rest.has(l))) { bw = w; best = { L, a, b, mid }; }
            }
          }
          if (b === n || b === end || (stopOn[lb] >= 0 && times[stopOn[lb]] < 2)) break;      // this leg has to stay
          cut += lenOf(lb);
        }
      }
    }
    if (!best) continue;
    const { L, a, b, mid } = best; for (const q of L.stops) times[q.stop]--;
    for (const l of L.legs) used[l]--;
    L.legs.splice(a + 1, b - a - 1, ...mid); measure(L);
    for (const l of L.legs) used[l]++;
    for (const q of L.stops) times[q.stop]++;
  }
  const serving = stops.map(() => []); for (const L of lines) for (const q of L.stops) if (!serving[q.stop].some((o) => o === L)) serving[q.stop].push(L);
  return { lines, serving, used };
}
/** index in line.stops of the next stop for a bus `m` metres round the loop (a stop it stands at counts until it is 6 m behind) */
export function nextStopOf(line, m) { for (let j = 0; j < line.stops.length; j++) if (line.stops[j].at > m - 6) return j; return 0; }
/** stop index of the terminus a bus is heading for when its next stop is line.stops[j] */
export const terminusOf = (line, j) => (j > 0 && j <= line.turn ? line.b : line.a);
/** metres still to go round the loop to line.stops[j] */
export const toStop = (line, m, j) => { const d = line.stops[j].at - m; return d < -6 ? d + line.len : Math.max(0, d); };
