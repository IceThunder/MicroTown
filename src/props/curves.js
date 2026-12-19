// =====================================================================
//  Curve helpers for roadsV2 street furniture (RFC 0001 P5, issue #54).
//  A boulevard / ramp / viaduct "chain" is stored as many short straight chords (plan.roads[].chainId). Props that follow the
//  road (lights, trees, rails, signs) must be spaced by ARC LENGTH along the whole chain, not per chord, so the chords are
//  joined here into one Curve (roads/ribbon.js, mitred offsets, lat > 0 = RIGHT of travel like roadQuery).
//  Pure (no three.js), Node-safe.
// =====================================================================
import { Curve } from '../roads/ribbon.js';

/**
 * Ordered chains of the roads accepted by `pred`, joined along from -> to.
 * @returns [{ id, roads:[r], curve:Curve, nodes:[{id,S}], s0Of: Map roadId -> S at its start }]
 */
export function buildChains(plan, pred) {
  const groups = new Map();
  for (const r of plan.roads) {
    if (!pred(r)) continue;
    const k = r.chainId ?? 'r' + r.id;
    let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(r);
  }
  const out = [];
  for (const [id, rs] of groups) {
    const byFrom = new Map(rs.map(r => [r.from, r])), tos = new Set(rs.map(r => r.to));
    const seen = new Set();
    const walk = (s) => { const seq = []; let r = s; while (r && !seen.has(r.id)) { seen.add(r.id); seq.push(r); r = byFrom.get(r.to); } return seq; };
    const seqs = [];
    for (const s of rs) if (!tos.has(s.from)) seqs.push(walk(s));
    for (const s of rs) if (!seen.has(s.id)) seqs.push(walk(s));
    for (const seq of seqs) {
      if (!seq.length) continue;
      const pts = [{ x: seq[0].a.x, z: seq[0].a.z, y: seq[0].ya ?? plan.LEVELS.road }];
      const nodes = [{ id: seq[0].from, S: 0 }];
      for (const r of seq) { pts.push({ x: r.b.x, z: r.b.z, y: r.yb ?? plan.LEVELS.road }); }
      const curve = new Curve(pts);
      seq.forEach((r, i) => nodes.push({ id: r.to, S: curve.cum[i + 1] }));
      const s0Of = new Map(); seq.forEach((r, i) => s0Of.set(r.id, curve.cum[i]));
      out.push({ id, roads: seq, curve, nodes, s0Of, len: curve.len });
    }
  }
  return out;
}

/** world pose at arclength S, lateral offset lat (> 0 right of travel): {x,y,z,tx,tz,nx,nz} (n = right-hand normal) */
export function poseAt(curve, S, lat = 0) {
  const [x, y, z] = curve.point(S, lat), [tx, tz] = curve.tangent(S);
  return { x, y, z, tx, tz, nx: -tz, nz: tx };
}

/** road of the chain under arclength S */
export function roadAt(chain, S) {
  let best = chain.roads[0];
  for (const r of chain.roads) if (chain.s0Of.get(r.id) <= S + 1e-6) best = r;
  return best;
}

/** merge a list of [lo, hi] intervals; returns a predicate "S is inside one (padded by m)" */
export function intervalSet(list) {
  const a = list.slice().sort((p, q) => p[0] - q[0]);
  return (S, m = 0) => { for (const [lo, hi] of a) { if (lo - m > S) break; if (S >= lo - m && S <= hi + m) return true; } return false; };
}
