// Roads: asphalt, sidewalks/kerbs, markings, intersections. Merged per 960 m tile & material.
import { GeoBuf, getShared, layoutIntersections, emitRoad, roadYFn } from './util.js';
import { getRegion } from '../core/region.js';
import { prepareRoadsV2 } from './junctions.js';   // RFC 0001 P2: roadsV2 ribbons / T mouths / gore noses (only used when plan.roadsV2)

const WHITE = [0.93, 0.93, 0.9], YELLOW = [0.95, 0.72, 0.08];
const RIGHT_HAND = getRegion().drivingSide !== 'left';

// Mainland-China style markings for right-hand traffic (emitRoad in util.js still paints the Japanese
// left-hand set; for right-hand roads its `dash` output is discarded and these markings replace it).
//  street: yellow dashed centre; avenue: yellow dashed centre + solid white edges + white lane dashes;
//  arterial: double solid yellow centre + white edges + white lane dashes; white stop lines on the RIGHT-hand
//  (approach) side of each direction.
function emitCnMarkings({ axis, c, s0, s1, spec, B, hasRail, startCross, endCross, LV, yFn }) {
  const cw = spec.carriageway, my = 0.04, up = [0, 1, 0];
  const med = hasRail ? 4 : (spec.median || 0);   // central strip (rail pier corridor / real median)
  const P = (s, t) => (axis === 'x' ? [s, yFn(s) + my, c + t] : [c + t, yFn(s) + my, s]);
  const strip = (t, wid, rgb, dashed, a0, a1) => {
    B.dash.rgb(...rgb);
    const ua = dashed ? (a0 - s0) / 8 : 0.15, ub = dashed ? (a1 - s0) / 8 : 0.15;
    B.dash.quad(P(a0, t - wid / 2), P(a1, t - wid / 2), P(a1, t + wid / 2), P(a0, t + wid / 2), up, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
  };
  const a0 = s0 + (startCross ? 2.2 : 0.3), a1 = s1 - (endCross ? 2.2 : 0.3);
  const edge = cw / 2 - 1.1;
  const nl = Math.max(1, Math.max(spec.lanesF ?? 0, spec.lanesB ?? 0, (spec.lanes ?? 2) >> 1)), laneW = cw / (spec.lanes ?? 2);
  if (a1 > a0) {
    if (spec.type === 'street') strip(0, 0.15, YELLOW, true, a0, a1);
    else {
      strip(edge, 0.15, WHITE, false, a0, a1); strip(-edge, 0.15, WHITE, false, a0, a1);
      if (med > 0) {
        strip((med / 2 + edge) / 2, 0.15, WHITE, true, a0, a1); strip(-(med / 2 + edge) / 2, 0.15, WHITE, true, a0, a1);
      } else {
        if (spec.type === 'avenue') strip(0, 0.15, YELLOW, true, a0, a1);
        else { strip(0.2, 0.14, YELLOW, false, a0, a1); strip(-0.2, 0.14, YELLOW, false, a0, a1); }
        for (let k = 1; k < nl; k++) { strip(k * laneW, 0.15, WHITE, true, a0, a1); strip(-k * laneW, 0.15, WHITE, true, a0, a1); }
      }
    }
  }
  // stop lines: heading +s the RIGHT side is +t for axis x, -t for axis z
  const rightB = axis === 'x' ? 1 : -1;
  const stop = (sa, sb, side) => {
    const m = med > 0 ? med / 2 + 0.2 : 0.3, t0 = side * m, t1 = side * (cw / 2 - 0.25);
    B.dash.rgb(...WHITE);
    const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
    B.dash.quad(P(sa, lo), P(sb, lo), P(sb, hi), P(sa, hi), up, [[0.15, 0], [0.15, 0], [0.15, 1], [0.15, 1]]);
  };
  if (startCross) stop(s0 + 0.4, s0 + 0.9, -rightB);
  if (endCross) stop(s1 - 0.9, s1 - 0.4, rightB);
}

const TILE = 960;

export function buildRoads(ctx) {
  const { THREE, plan } = ctx;
  const LV = plan.LEVELS;
  const S = getShared(ctx);
  const lay = layoutIntersections(plan);
  const tiles = new Map();
  const bufs = (x, z) => {
    const key = Math.floor((x + plan.HALF) / TILE) + ',' + Math.floor((z + plan.HALF) / TILE);
    let t = tiles.get(key);
    if (!t) { t = { asph: new GeoBuf(), pave: new GeoBuf(0.5), dash: new GeoBuf(), zebra: new GeoBuf() }; tiles.set(key, t); }
    return t;
  };
  const up = [0, 1, 0];
  const v2 = plan.roadsV2 ? prepareRoadsV2(plan, lay, bufs, RIGHT_HAND) : null;   // null with the flag off: legacy path untouched

  // ---- segments ----
  for (const r of plan.roads) {
    if (r.isBridge || v2?.skipRoad(r)) continue;   // non-grade decks / ramps: roads/viaducts.js; chained grade roads: ribbon
    const la = lay.get(r.from), lb = lay.get(r.to);
    const va = v2?.setback(r, 'a'), vb = v2?.setback(r, 'b');   // roadsV2: ends at T / merge / shape nodes
    let s0, s1, c;
    if (r.axis === 'x') { s0 = r.a.x + (va ? va.d : la.Wx / 2); s1 = r.b.x - (vb ? vb.d : lb.Wx / 2); c = r.a.z; }
    else { s0 = r.a.z + (va ? va.d : la.Wz / 2) ; s1 = r.b.z - (vb ? vb.d : lb.Wz / 2); c = r.a.x; }
    if (s1 <= s0) continue;
    const B = bufs((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2), yFn = roadYFn(r, LV);
    const crossA = va ? va.cross : r.axis === 'x' ? la.Wx > 0 : la.Wz > 0, crossB = vb ? vb.cross : r.axis === 'x' ? lb.Wx > 0 : lb.Wz > 0;
    if (RIGHT_HAND) {
      emitRoad({ axis: r.axis, c, s0, s1, spec: r, ss: [s0, s1], yFn, B: { ...B, dash: new GeoBuf() }, bridge: false, hasRail: r.hasRailAbove, startCross: crossA, endCross: crossB, LV });
      emitCnMarkings({ axis: r.axis, c, s0, s1, spec: r, B, hasRail: r.hasRailAbove, startCross: crossA, endCross: crossB, LV, yFn });
    } else emitRoad({ axis: r.axis, c, s0, s1, spec: r, ss: [s0, s1], yFn, B, bridge: false, hasRail: r.hasRailAbove, startCross: crossA, endCross: crossB, LV });
  }

  // ---- intersections ----
  for (const L of lay.values()) {
    const ix = L.ix;
    if (ix.inWater || (plan.roadsV2 && ix.roads.length && ix.roads.every(id => plan.roads[id].structure !== 'grade')) || v2?.skipNode(ix)) continue;
    const ry = L.y ?? LV.road, sy = ry + (LV.sidewalk - LV.road);   // paving level of the arms meeting here
    const B = bufs(ix.x, ix.z);
    const asph = (x0, x1, z0, z1) => {
      if (x1 <= x0 || z1 <= z0) return;
      B.asph.rgb(1, 1, 1);
      const k = 1 / 8;
      B.asph.quad([x0, ry, z1], [x1, ry, z1], [x1, ry, z0], [x0, ry, z0], up, [[x0 * k, z1 * k], [x1 * k, z1 * k], [x1 * k, z0 * k], [x0 * k, z0 * k]]);
    };
    const walk = (x0, x1, z0, z1, kerb = false) => {
      B.pave.rgb(0.72, 0.72, 0.7);
      B.pave.box(x0, x1, 0, sy, z0, z1);
    };
    const { arms, Wx, cwX, Wz, cwZ, swX, swZ } = L;
    const X = ix.x, Z = ix.z;
    if (Wx > 0 && Wz > 0) {
      const hx = Wx / 2, cx = cwX / 2, hz = Wz / 2, cz = cwZ / 2;
      asph(X - cx, X + cx, Z - cz, Z + cz);
      const cell = (has, x0, x1, z0, z1) => (has ? asph(X + x0, X + x1, Z + z0, Z + z1) : walk(X + x0, X + x1, Z + z0, Z + z1));
      cell(arms.N, -cx, cx, -hz, -cz); cell(arms.S, -cx, cx, cz, hz);
      cell(arms.W, -hx, -cx, -cz, cz); cell(arms.E, cx, hx, -cz, cz);
      for (const [x0, x1] of [[-hx, -cx], [cx, hx]]) for (const [z0, z1] of [[-hz, -cz], [cz, hz]]) walk(X + x0, X + x1, Z + z0, Z + z1);
      // kerb-tone inner corner marker: thin lighter strip on each corner (visual kerb)
      // zebra crossings
      const zebra = (x0, x1, z0, z1, alongX) => {
        B.zebra.rgb(0.94, 0.94, 0.92);
        const y = ry + 0.04;
        const v = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
        B.zebra.quad(...v, up, v.map(p => [alongX ? p[0] - x0 : p[2] - z0, 0.5]));
      };
      const dz = Math.min(swZ - 0.5, 4), dx = Math.min(swX - 0.5, 4);
      if (arms.N) zebra(X - cx + 0.3, X + cx - 0.3, Z - hz + 0.25, Z - hz + 0.25 + dz, true);
      if (arms.S) zebra(X - cx + 0.3, X + cx - 0.3, Z + hz - 0.25 - dz, Z + hz - 0.25, true);
      if (arms.W) zebra(X - hx + 0.25, X - hx + 0.25 + dx, Z - cz + 0.3, Z + cz - 0.3, false);
      if (arms.E) zebra(X + hx - 0.25 - dx, X + hx - 0.25, Z - cz + 0.3, Z + cz - 0.3, false);
    } else if (Wx > 0 || Wz > 0) {
      // dead end: cap the single remaining arm
      if (Wz > 0) { // E-W road only
        if (arms.E && !arms.W) walk(X - swZ, X, Z - Wz / 2, Z + Wz / 2);
        else if (arms.W && !arms.E) walk(X, X + swZ, Z - Wz / 2, Z + Wz / 2);
      } else {
        if (arms.S && !arms.N) walk(X - Wx / 2, X + Wx / 2, Z - swX, Z);
        else if (arms.N && !arms.S) walk(X - Wx / 2, X + Wx / 2, Z, Z + swX);
      }
    }
  }

  v2?.emit();

  // ---- meshes ----
  const root = new THREE.Group();
  const mk = (buf, mat, shadow) => {
    if (buf.empty) return;
    const m = new THREE.Mesh(buf.geometry(), mat);
    m.receiveShadow = shadow; m.matrixAutoUpdate = false; m.updateMatrix();
    root.add(m);
    return m;
  };
  for (const t of tiles.values()) {
    mk(t.asph, S.asphalt, true); mk(t.pave, S.paving, true);
    const d = mk(t.dash, S.dash, false); if (d) d.renderOrder = 2;
    const z = mk(t.zebra, S.zebra, false); if (z) z.renderOrder = 2;
  }
  ctx.addLayer('roads', root);
}
