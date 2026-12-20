// =====================================================================
//  viaductPlan - pure (no three.js, Node-safe) planning for the roadsV2 elevated structures (RFC 0001 P2b):
//  deck chains (bridge / viaduct / ramp roads, ordered and mitred), cross-section rows, and pier positions.
//  Used by roads/viaducts.js (geometry) and roads/viaductCheck.mjs (acceptance script).
//
//  Rules for piers: never on a carriageway (asked of roadQuery with the vertical extent: any other road surface whose
//  deck bottom is below the pier top and above the ground blocks it), never in the greenway strip next to the river bank,
//  never inside a metro entrance footprint or a building lot. Where the deck is low (underside < EMB m above ground) there are no
//  piers: the deck is carried by an embankment wall (see viaducts.js).
// =====================================================================
import { getRoadQuery } from '../plan/roadQuery.js';
import { RIVER, distToRiver, terrainHeight as planTerrain } from '../plan/cityPlan.js';

/** slab (box girder) thickness by structure */
export const SLAB = { bridge: 1.2, viaduct: 1.2, ramp: 0.9 };
export const EMB = 2.4;          // underside - ground below this => embankment wall instead of piers
export const ROW_STEP = 14;      // max distance between cross-section rows
const SAMPLE = 2;                // pier search sampling step (m)
const GREENWAY = [-0.5, 12];     // keep-out strip: distToRiver in [halfWidth + a, halfWidth + b]

export const isElevated = (r) => !!r.structure && r.structure !== 'grade';

const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const FP = [[-1.4, -2.6], [5.8, -2.6], [-1.4, 3.5], [5.8, 3.5]];   // metro kiosk footprint (plan/transit.js footprint())

export function planViaducts(plan, opts = {}) {
  const rq = opts.roadQuery || getRoadQuery(plan);
  const terrain = opts.terrainHeight || planTerrain;
  const hw = RIVER.halfWidth;
  const el = plan.roads.filter(isElevated);
  const T = (r) => SLAB[r.structure] ?? 1.0;

  // ---------------- chains: ordered, connected runs of elevated roads ----------------
  const groups = new Map();
  for (const r of el) { const k = r.chainId ?? 'r' + r.id; let a = groups.get(k); if (!a) groups.set(k, a = []); a.push(r); }
  const chains = [];
  for (const [id, rs] of groups) {
    const byFrom = new Map(rs.map(r => [r.from, r])), tos = new Set(rs.map(r => r.to));
    const seen = new Set(), starts = rs.filter(r => !tos.has(r.from));
    const order = (start) => { const out = []; let r = start; while (r && !seen.has(r.id)) { seen.add(r.id); out.push(r); r = byFrom.get(r.to); } return out; };
    for (const s of starts.length ? starts : [rs[0]]) { const o = order(s); if (o.length) chains.push({ id, roads: o }); }
    for (const r of rs) if (!seen.has(r.id)) chains.push({ id, roads: order(r) });   // never happens for connected chains
  }

  // ---------------- rows (cross-section stations) ----------------
  function rowsOf(r, prev, next, cum0) {
    const len = r.length, dx = r.dir.x, dz = r.dir.z;
    const ss = [0];
    if (r.profile) for (const p of r.profile) if (p.s > 0.5 && p.s < len - 0.5) ss.push(p.s);
    ss.push(len); ss.sort((p, q) => p - q);
    const full = [];
    for (let i = 0; i < ss.length - 1; i++) {
      const n = Math.max(1, Math.ceil((ss[i + 1] - ss[i]) / ROW_STEP));
      for (let k = 0; k < n; k++) full.push(ss[i] + (ss[i + 1] - ss[i]) * k / n);
    }
    full.push(len);
    const W = r.width, rows = [];
    const miter = (nb) => {           // averaged tangent with a continuing chord of the same width
      if (!nb || Math.abs(nb.width - r.width) > 0.01) return [dx, dz, 1];
      let mx = dx + nb.dir.x, mz = dz + nb.dir.z; const l = Math.hypot(mx, mz);
      if (l < 1e-6) return [dx, dz, 1];
      mx /= l; mz /= l;
      return [mx, mz, 1 / Math.max(0.5, mx * dx + mz * dz)];
    };
    full.forEach((s, i) => {
      let tx = dx, tz = dz, k = 1;
      if (i === 0) [tx, tz, k] = miter(prev); else if (i === full.length - 1) [tx, tz, k] = miter(next);
      const x = r.a.x + dx * s, z = r.a.z + dz * s;
      const nx = -tz * k, nz = tx * k;
      const row = { s, cum: cum0 + s, x, z, nx, nz, y: rq.frame(r.id, s).y };
      row.gL = terrain(x - nx * W / 2, z - nz * W / 2); row.gR = terrain(x + nx * W / 2, z + nz * W / 2); row.gC = terrain(x, z);
      rows.push(row);
    });
    return rows;
  }
  for (const c of chains) {
    let cum = 0; c.rows = []; c.len = 0;
    c.roads.forEach((r, i) => {
      const prev = c.roads[i - 1] && c.roads[i - 1].to === r.from ? c.roads[i - 1] : null;
      const next = c.roads[i + 1] && c.roads[i + 1].from === r.to ? c.roads[i + 1] : null;
      c.rows.push(rowsOf(r, prev, next, cum));
      cum += r.length;
    });
    c.len = cum;
    // roadsV2 P6 (#55): identify single-chord elevated attach links (traffic connectors inside the main bridge deck)
    // and smoothly blend ramp chain noses to flush-match the main deck (0.03 m separation, <= 0.05 m step, zero z-fighting).
    if (plan.roadsV2 && c.roads[0].kind === 'ramp') {
      const nodes = plan.intersections;
      const r0 = c.roads[0], rLast = c.roads[c.roads.length - 1];
      const nf = nodes[r0.from], nt = nodes[rLast.to];
      const isElevMain = (nd) => nd && nd.rampEnd && ((nodes[nd.mainNode]?.y ?? 0) >= 0.5);
      if (c.roads.length === 1 && r0.chainId == null && ((nf?.rampEnd && nf.mainNode === r0.to && (nt?.y ?? 0) >= 0.5) || (nt?.rampEnd && nt.mainNode === r0.from && (nf?.y ?? 0) >= 0.5))) {
        c.elevatedAttach = true;
      } else {
        const mainDeckY = (x, z) => {
          let best = null;
          for (const s of rq.surfacesAt(x, z)) {
            const o = plan.roads[s.roadId];
            if (o && (o.kind === 'bridge' || o.kind === 'approach') && (best === null || s.y > best)) best = s.y;
          }
          return best;
        };
        const blendEnd = (atStart) => {
          const nd = atStart ? nf : nt;
          if (!isElevMain(nd)) return;
          const endRow = atStart ? c.rows[0][0] : c.rows[c.rows.length - 1][c.rows[c.rows.length - 1].length - 1];
          const yMain = mainDeckY(endRow.x, endRow.z);
          if (yMain === null) return;
          const targetY = yMain - 0.03;   // 0.03 m below main deck: <= 0.05 m step and respects B5 >= 0.03 m separation
          const delta = targetY - endRow.y;
          if (Math.abs(delta) <= 0.015) return;
          const blendLen = Math.min(c.len * 0.65, Math.max(28, Math.abs(delta) / 0.045));
          for (const rows of c.rows) {
            for (const row of rows) {
              const d = atStart ? row.cum : c.len - row.cum;
              if (d < blendLen) {
                const w = 0.5 * (1 + Math.cos(Math.PI * d / blendLen));
                row.y += delta * w;
              }
            }
          }
        };
        blendEnd(true);
        blendEnd(false);
        // mark rows whose centerline lies inside the main bridge/approach deck footprint so parapets are omitted across the merge
        for (const rows of c.rows) {
          for (const row of rows) {
            const ym = mainDeckY(row.x, row.z);
            if (ym !== null && Math.abs(ym - row.y) < 0.6) row.inMainDeck = true;
          }
        }
      }
    }
  }

  // ---------------- keep-out data for piers ----------------
  const entRects = [];
  for (const st of (plan.transit && plan.transit.stations) || []) for (const e of st.entrances || []) {
    const f = FACE[e.facing]; if (!f) continue;
    const [dx, dz] = f;
    const c = FP.map(([u, v]) => [e.x + dx * u - dz * v, e.z + dz * u + dx * v]);
    entRects.push({ x0: Math.min(...c.map(q => q[0])) - 1.5, x1: Math.max(...c.map(q => q[0])) + 1.5, z0: Math.min(...c.map(q => q[1])) - 1.5, z1: Math.max(...c.map(q => q[1])) + 1.5 });
  }
  const lotGrid = new Map(), LK = (i, j) => i * 4096 + j, LB = 60;
  for (const l of plan.lots) {
    for (let i = Math.floor((l.minX - 1) / LB); i <= Math.floor((l.maxX + 1) / LB); i++)
      for (let j = Math.floor((l.minZ - 1) / LB); j <= Math.floor((l.maxZ + 1) / LB); j++) { const k = LK(i, j); let a = lotGrid.get(k); if (!a) lotGrid.set(k, a = []); a.push(l); }
  }
  const hitsLot = (x, z, h) => {
    const a = lotGrid.get(LK(Math.floor(x / LB), Math.floor(z / LB)));
    if (a) for (const l of a) if (x + h > l.minX - 1 && x - h < l.maxX + 1 && z + h > l.minZ - 1 && z - h < l.maxZ + 1) return true;
    return false;
  };
  const hitsEntrance = (x, z, h) => { for (const e of entRects) if (x + h > e.x0 && x - h < e.x1 && z + h > e.z0 && z - h < e.z1) return true; return false; };

  /** is a pier footing (square, half-size h, ground g, deck underside `under`) free of every other road surface, the greenway, entrances, lots? */
  function footingBlocked(x, z, h, g, under) {
    const d = distToRiver(x, z);
    if (d > hw + GREENWAY[0] && d < hw + GREENWAY[1]) return 'greenway';
    if (hitsEntrance(x, z, h)) return 'entrance';
    if (hitsLot(x, z, h)) return 'lot';
    const n = Math.max(1, Math.ceil(2 * h / 1.4));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const px = x - h + 2 * h * i / n, pz = z - h + 2 * h * j / n;
      for (const o of rq.surfacesAt(px, pz)) {
        if (o.type === 'sidewalk') continue;
        const tb = o.structure === 'grade' ? 0 : (SLAB[o.structure] ?? 1.0);
        if (o.y > g - 0.3 && o.y - tb < under - 0.2) return 'carriageway';
      }
    }
    return null;
  }

  // ---------------- piers ----------------
  const piers = [], report = { why: {}, chains: chains.length, roads: el.length, longSpans: [], noPier: 0 };
  for (const c of chains) {
    if (c.elevatedAttach) continue;
    const spacing = c.roads[0].width > 20 ? 30 : 22;
    // dense samples along the chain
    const smp = [];
    c.roads.forEach((r) => {
      for (let s = 0; s <= r.length + 1e-6; s += SAMPLE) {
        const f = rq.frame(r.id, Math.min(s, r.length));
        smp.push({ r, s: Math.min(s, r.length), x: f.x, z: f.z, y: f.y, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz });
      }
    });
    let lastIdx = -1;
    const tryAt = (p) => {
      const t = T(p.r), under = p.y - t, W2 = p.r.width;
      const cols = (W2 > 40 ? [-0.28 * W2, 0.28 * W2] : W2 > 20 ? [-W2 / 4, W2 / 4] : [0]).map(l => {
        const x = p.x + p.nx * l, z = p.z + p.nz * l; return { l, x, z, g: terrain(x, z), r: p.r.width > 20 ? 1.15 : 0.9 };
      });
      for (const q of cols) {
        if (under - q.g < EMB) { report.why.low = (report.why.low || 0) + 1; return null; }
        const why = footingBlocked(q.x, q.z, q.r + 0.7, q.g, under);
        if (why) { report.why[why] = (report.why[why] || 0) + 1; return null; }
      }
      return { cols, under };
    };
    for (let i = 0; i < smp.length; i++) {
      const p = smp[i];
      const dist = (i - lastIdx) * SAMPLE;
      if (lastIdx >= 0 && dist < spacing) continue;
      // embankment stretch: no pier here, the wall carries the deck
      if (p.y - T(p.r) - terrain(p.x, p.z) < EMB) { lastIdx = i; continue; }
      let placed = null;
      for (let k = 0; k <= 7 && !placed; k++) for (const sg of k ? [1, -1] : [1]) {
        const j = i + sg * k;
        if (j < 0 || j >= smp.length) continue;
        if (lastIdx >= 0 && (j - lastIdx) * SAMPLE < spacing * 0.5) continue;
        const q = smp[j], res = tryAt(q);
        if (res) { placed = { q, res, j }; break; }
      }
      if (!placed) { report.noPier++; continue; }
      const { q, res, j } = placed;
      piers.push({
        chainId: c.id, roadId: q.r.id, x: q.x, z: q.z, y: q.y, under: res.under, tx: q.tx, tz: q.tz, nx: q.nx, nz: q.nz,
        W: q.r.width, cols: res.cols, water: distToRiver(q.x, q.z) < hw, kind: q.r.kind,
      });
      if (lastIdx >= 0 && (j - lastIdx) * SAMPLE > 62) report.longSpans.push({ chain: c.id, road: q.r.id, span: (j - lastIdx) * SAMPLE });
      lastIdx = j;
    }
  }
  return { chains, piers, rq, terrain, report, isElevated, T, footingBlocked };
}
