// =====================================================================
//  viaducts - roadsV2 elevated structures (RFC 0001 P2b, issue #50): the +6.5 m main bridges (B4: 44 m wide), the elevated
//  approaches, the curved one-way ramp bridges with grades, piers, embankment walls, parapets / railings and colliders.
//  Only runs when plan.roadsV2 (hooked from roads/bridges.js; roads/roads.js skips these roads then).
//
//  Surfaces follow the road data exactly: every chord of an elevated road is a strip whose heights come from roadQuery.frame()
//  (ya/yb/profile), so roadQuery.surfaceAt() and the drawn deck agree. Carriageway, median and sidewalks are FLUSH with that
//  height (roadQuery answers the same y for all three on a non-grade structure).
//  Chords of one chain are mitred at their shared nodes so a curved ramp is one continuous ribbon.
//  Where the underside is < EMB above the ground the deck sits on a solid wall (embankment), otherwise on piers (viaductPlan.js).
//  Piers / walls / parapets register AABB colliders into ctx.colliders (oblique pieces are cut into short boxes).
// =====================================================================
import { GeoBuf, getShared } from './util.js';
import { planViaducts, SLAB, EMB } from './viaductPlan.js';
import { createRampGreen } from './rampGreen.js';
import { createRampLines, runsOf } from './rampLines.js';

const TILE = 1920;   // 2 x 2 tiles: few draw calls (5 materials per tile)
const UP = [0, 1, 0], DOWN = [0, -1, 0];
const DY = 0.6, TUCK = 1.4;   // merge openings (#114): decks this close in height are one floor / a parapet would poke through
const WHITE = [0.93, 0.93, 0.9], YELLOW = [0.95, 0.72, 0.08];

/**
 * @param style  from bridges.js: { archColors, emitArch(steel, at, o) }  (arch + railing colour style stays in bridges.js)
 * @returns the viaducts root Group (already registered as the 'bridges' layer)
 */
export function buildViaducts(ctx, style) {
  const { THREE, plan, terrainHeight } = ctx;
  const S = getShared(ctx);
  const V = planViaducts(plan, { roadQuery: ctx.roadQuery, terrainHeight });
  const root = new THREE.Group();
  const colls = (ctx.colliders ??= []);
  const tiles = new Map();
  const tile = (x, z) => {
    const key = Math.floor((x + plan.HALF) / TILE) + ',' + Math.floor((z + plan.HALF) / TILE);
    let t = tiles.get(key);
    if (!t) tiles.set(key, t = { asph: new GeoBuf(), pave: new GeoBuf(0.5), dash: new GeoBuf(), conc: new GeoBuf(0.2), steel: new GeoBuf(0.2) });
    return t;
  };
  const bridgeOf = new Map();
  for (const br of plan.bridges) for (const id of [...br.roadIds, ...(br.approachIds || [])]) bridgeOf.set(id, br);
  const stats = { colliders: 0 };
  const green = createRampGreen(ctx);   // flower boxes, creeper, crash cushions (#114)

  // ---- colliders ----
  const addBox = (minX, maxX, minZ, maxZ, y0, y1, role) => { colls.push({ minX, maxX, minZ, maxZ, y0, y1, role, noVeh: true }); stats.colliders++; };
  /** a thin wall from p0 to p1 ([x,z]) as short AABBs: a piece sticks out at most ~0.35 m beside an oblique wall (it was 1.2 m, which
   *  caught walkers a metre away from the railing). y1 = top, or [top at p0, top at p1] to follow the grade. */
  const addWall = (p0, p1, half, y0, y1, role) => {
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    const minor = Math.min(Math.abs(dx), Math.abs(dz)) / L;
    const piece = minor < 0.02 ? 14 : Math.max(0.7, Math.min(14, 0.5 / minor));
    const n = Math.max(1, Math.ceil(L / piece));
    const top = (k) => (Array.isArray(y1) ? y1[0] + (y1[1] - y1[0]) * (k + 0.5) / n : y1);
    for (let k = 0; k < n; k++) {
      const ax = p0[0] + dx * k / n, az = p0[1] + dz * k / n, bx = p0[0] + dx * (k + 1) / n, bz = p0[1] + dz * (k + 1) / n;
      addBox(Math.min(ax, bx) - half, Math.max(ax, bx) + half, Math.min(az, bz) - half, Math.max(az, bz) + half, y0, top(k), role);
    }
  };

  // ---- shop door lanes (#55): embankment walls and parapets are cut where a walk-in shop door needs a clear lane ----
  // The lane is LANE_W (3 m) wide in front of the door and LANE_OUT m out from the facade (lots.js LANE_D = 8 m; margin added for door shifts).
  const LANE_HALF = 3.1, LANE_IN = 1.5, LANE_OUT = 8.5;
  const FACE_DIR = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  const laneRects = [];
  {
    let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
    for (const c of V.chains) for (const rows of c.rows) for (const w of rows) {
      if (w.x < bx0) bx0 = w.x; if (w.x > bx1) bx1 = w.x; if (w.z < bz0) bz0 = w.z; if (w.z > bz1) bz1 = w.z;
    }
    bx0 -= 20; bx1 += 20; bz0 -= 20; bz1 += 20;
    for (const d of plan.doors || []) {
      const f = d.type === 'shop' && FACE_DIR[d.facing];
      if (!f || d.x < bx0 || d.x > bx1 || d.z < bz0 || d.z > bz1) continue;
      const lx = -f[1], lz = f[0];
      const pts = [[-LANE_IN, -LANE_HALF], [-LANE_IN, LANE_HALF], [LANE_OUT, -LANE_HALF], [LANE_OUT, LANE_HALF]]
        .map(([s, l]) => [d.x + f[0] * s + lx * l, d.z + f[1] * s + lz * l]);
      laneRects.push({
        x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])),
        z0: Math.min(...pts.map(q => q[1])), z1: Math.max(...pts.map(q => q[1])),
      });
    }
  }
  // ---- merge openings (#114): no wall / parapet where its own line lies on another deck at about the same height ----
  // Footprints are the drawn chords, inset to just inside the parapet line so coincident edges keep their railing. Removing
  // only those parts leaves the outline of the union of the decks: there is deck on both sides of every opening.
  const INSET = 0.25, decks = [];
  for (const c of V.chains) {
    if (c.elevatedAttach) continue;   // not drawn
    c.roads.forEach((r, ri) => {
      const rows = c.rows[ri], h = r.width / 2 - INSET;
      for (let i = 0; i < rows.length - 1; i++) {
        const a = rows[i], b = rows[i + 1], l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
        const q = [[a, -h], [b, -h], [b, h], [a, h]].map(([w, t]) => [w.x + w.nx * t, w.z + w.nz * t]);
        const xs = q.map(p => p[0]), zs = q.map(p => p[1]);
        decks.push({ c, a, b, l2, q, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
      }
    });
  }
  /** intervals [u0,u1] of P->Q (x = [0], y = [1], z = [2]) on the deck of a chain other than `own`, lo <= P.y - deck.y <= hi */
  const deckCuts = (P, Q, own, lo = -DY, hi = DY) => {
    const cut = [];
    for (const D of decks) {
      if (D.c === own || D.l2 < 1e-6 || Math.max(P[0], Q[0]) < D.x0 || Math.min(P[0], Q[0]) > D.x1 || Math.max(P[2], Q[2]) < D.z0 || Math.min(P[2], Q[2]) > D.z1) continue;
      let u0 = 0, u1 = 1;
      const keep = (f0, f1) => {   // clip [u0,u1] to where the linear function f0 -> f1 is >= 0
        if (f0 < 0 && f1 < 0) u1 = -1;
        else if (f0 < 0) u0 = Math.max(u0, f0 / (f0 - f1));
        else if (f1 < 0) u1 = Math.min(u1, f0 / (f0 - f1));
      };
      D.q.forEach((e, i) => {   // the four sides of the (convex, counter-clockwise in x/z) footprint
        const g = D.q[(i + 1) % 4], ex = g[0] - e[0], ez = g[1] - e[1];
        keep(ex * (P[2] - e[1]) - ez * (P[0] - e[0]), ex * (Q[2] - e[1]) - ez * (Q[0] - e[0]));
      });
      const { a, b, l2 } = D;
      const dy = (p) => p[1] - a.y - (b.y - a.y) * ((p[0] - a.x) * (b.x - a.x) + (p[2] - a.z) * (b.z - a.z)) / l2;
      const d0 = dy(P), d1 = dy(Q);
      keep(hi - d0, hi - d1); keep(d0 - lo, d1 - lo);
      if (u1 > u0) cut.push([u0, u1]);
    }
    return cut;
  };
  /** intervals of the segment P->Q inside a shop door lane */
  const doorCuts = (P, Q) => {
    const cut = [];
    for (const R of laneRects) {
      let u0 = 0, u1 = 1, hit = true;
      for (const ax of [0, 2]) {
        const d = Q[ax] - P[ax], lo = ax === 0 ? R.x0 : R.z0, hi = ax === 0 ? R.x1 : R.z1;
        if (Math.abs(d) < 1e-9) { if (P[ax] < lo || P[ax] > hi) { hit = false; break; } continue; }
        let ta = (lo - P[ax]) / d, tb = (hi - P[ax]) / d;
        if (ta > tb) { const q = ta; ta = tb; tb = q; }
        u0 = Math.max(u0, ta); u1 = Math.min(u1, tb);
        if (u0 >= u1) { hit = false; break; }
      }
      if (hit) cut.push([u0, u1]);
    }
    return cut;
  };
  /** sub-spans of [0, 1] left after removing the intervals `cut` */
  const openSpans = (cut) => {
    if (!cut.length) return [[0, 1]];
    cut.sort((p, q) => p[0] - q[0]);
    const out = [];
    let s = 0;
    for (const [c0, c1] of cut) { if (c0 > s) out.push([s, c0]); if (c1 > s) s = c1; }
    if (s < 1) out.push([s, 1]);
    return out.filter(([p, q]) => q - p > 0.01);
  };
  const lerp3 = (P, Q, u) => [P[0] + (Q[0] - P[0]) * u, P[1] + (Q[1] - P[1]) * u, P[2] + (Q[2] - P[2]) * u];
  const nightLit = new GeoBuf();   // B4 architectural night lighting (0 draw calls & 0 emissive in daytime, 1 draw call at night)
  const GOLD = [1.0, 0.84, 0.52], WASH = [0.88, 0.92, 1.0];

  // ---- deck chords ----
  const lines = createRampLines(plan);
  const rgbOf = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const ptRow = (row, t, dy = 0) => [row.x + row.nx * t, row.y + dy, row.z + row.nz * t];
  for (const c of V.chains) {
    if (c.elevatedAttach) continue;   // P6 (#55): elevated attach link lies inside main bridge deck footprint
    c.roads.forEach((r, ri) => {
      const rows = c.rows[ri];
      const W = r.width, cw = r.carriageway, sw = r.sidewalk, med = r.median || 0, T = SLAB[r.structure] ?? 1.0;
      const big = W > 20;
      const br = bridgeOf.get(r.id);
      const isB4 = !!br && br.width > 36;
      const steelFascia = !!br && r.kind === 'bridge' && r.type === 'arterial' && !br.hasRailAbove;
      const col = br ? rgbOf(style.archColors[br.id % style.archColors.length]) : null;
      const B = tile((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2);
      const strip = (buf, t0, t1, dy, hint, uvf) => {
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i + 1];
          const p0 = ptRow(a, t0, dy), p1 = ptRow(b, t0, dy), p2 = ptRow(b, t1, dy), p3 = ptRow(a, t1, dy);
          buf.quad(p0, p1, p2, p3, hint, uvf ? uvf(p0, p1, p2, p3, a, b) : undefined);
        }
      };
      const asphUV = (p0, p1, p2, p3) => [p0, p1, p2, p3].map(p => [p[0] / 8, p[2] / 8]);

      // surfaces (all flush with the road height)
      B.asph.rgb(1, 1, 1);
      if (med > 0) { strip(B.asph, -cw / 2, -med / 2, 0, UP, asphUV); strip(B.asph, med / 2, cw / 2, 0, UP, asphUV); }
      else strip(B.asph, -cw / 2, cw / 2, 0, UP, asphUV);
      if (med > 0) {
        B.pave.rgb(0.8, 0.8, 0.78); strip(B.pave, -med / 2, med / 2, 0, UP);
        // central barrier
        B.conc.rgb(0.78, 0.78, 0.76);
        for (let i = 0; i < rows.length - 1; i++) B.conc.obox(ptRow(rows[i], 0, 0.4), ptRow(rows[i + 1], 0, 0.4), 0.45, 0.8, UP, true);
      }
      if (sw > 0) for (const sg of [-1, 1]) {
        B.pave.rgb(0.93, 0.93, 0.91); strip(B.pave, Math.min(sg * cw / 2, sg * (cw / 2 + 0.3)), Math.max(sg * cw / 2, sg * (cw / 2 + 0.3)), 0, UP);
        B.pave.rgb(0.72, 0.72, 0.7); strip(B.pave, Math.min(sg * (cw / 2 + 0.3), sg * W / 2), Math.max(sg * (cw / 2 + 0.3), sg * W / 2), 0, UP);
      }
      // markings
      const isRamp = r.kind === 'ramp';
      const mark = (t, wid, rgb, dashed, isEdge = false) => {      // ramp lines end at the main road; a main road's edge line is dashed across a ramp mouth
        B.dash.rgb(...rgb);
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i + 1], L0 = ptRow(a, t - wid / 2, 0.04), L1 = ptRow(b, t - wid / 2, 0.04), R0 = ptRow(a, t + wid / 2, 0.04), R1 = ptRow(b, t + wid / 2, 0.04);
          const P = ptRow(a, t), Q = ptRow(b, t);
          const test = (u) => { const p = lerp3(P, Q, u); return isRamp ? lines.hideRamp(r, ...p) : lines.mouth(...p); };
          for (const [u0, u1, v] of isRamp || isEdge ? runsOf(Math.hypot(Q[0] - P[0], Q[2] - P[2]), test) : [[0, 1, false]]) {
            if (v && isRamp) continue;
            const per = v ? 3 : 8, on = dashed || v, ua = on ? (a.cum + (b.cum - a.cum) * u0) / per : 0.15, ub = on ? (a.cum + (b.cum - a.cum) * u1) / per : 0.15;
            B.dash.quad(lerp3(L0, L1, u0), lerp3(L0, L1, u1), lerp3(R0, R1, u1), lerp3(R0, R1, u0), UP, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
          }
        }
      };
      const edge = cw / 2 - 0.4, nl = Math.max(1, r.lanesF || 0, r.lanesB || 0), nTot = (r.lanesF || 0) + (r.lanesB || 0) || r.lanes || 2;
      mark(edge, 0.15, WHITE, false, true); mark(-edge, 0.15, WHITE, false, true);
      if (r.oneway) { for (let k = 1; k < nTot; k++) mark(-cw / 2 + k * cw / nTot, 0.15, WHITE, true); }
      else if (med > 0) { const lw = (cw - med) / (2 * nl); for (let k = 1; k < nl; k++) { mark(med / 2 + k * lw, 0.15, WHITE, true); mark(-med / 2 - k * lw, 0.15, WHITE, true); } }
      else { mark(0.2, 0.14, YELLOW, false); mark(-0.2, 0.14, YELLOW, false); const lw = cw / (2 * nl); for (let k = 1; k < nl; k++) { mark(k * lw, 0.15, WHITE, true); mark(-k * lw, 0.15, WHITE, true); } }

      // soffit
      let anyHigh = false;
      for (const w of rows) if (w.y - T > w.gC + 0.3) anyHigh = true;
      if (anyHigh) { B.conc.rgb(0.56, 0.56, 0.54); strip(B.conc, -W / 2, W / 2, -T, DOWN); }

      // P6 (#55): B4 bridge night lighting — warm-gold fascia outline LEDs + transverse under-deck soffit flood accents
      if (isB4) {
        for (const sg of [-1, 1]) {
          const tOut = sg * (W / 2 + 0.04);
          nightLit.rgb(...GOLD);
          for (let i = 0; i < rows.length - 1; i++) {
            const a = rows[i], b = rows[i + 1];
            const gk = sg > 0 ? 'gR' : 'gL';
            if (a.y - a[gk] < 0.8 && b.y - b[gk] < 0.8) continue;
            const hint = [sg * a.nx, 0, sg * a.nz];
            // upper fascia outline strip
            nightLit.quad(ptRow(a, tOut, -0.14), ptRow(b, tOut, -0.14), ptRow(b, tOut, -0.34), ptRow(a, tOut, -0.34), hint);
            // lower fascia outline strip where elevated above embankment
            if (a.y - T > a[gk] + 0.5 && b.y - T > b[gk] + 0.5) {
              nightLit.quad(ptRow(a, tOut, -T + 0.24), ptRow(b, tOut, -T + 0.24), ptRow(b, tOut, -T + 0.06), ptRow(a, tOut, -T + 0.06), hint);
            }
          }
        }
        // transverse under-deck soffit flood accent ribs over elevated spans
        nightLit.rgb(...WASH);
        for (let i = 0; i < rows.length; i++) {
          const w = rows[i];
          if (w.y - T <= w.gC + 1.5) continue;
          const dx = r.dir.x * 0.22, dz = r.dir.z * 0.22;
          const L0 = [w.x - w.nx * (W / 2 - 1.2) - dx, w.y - T - 0.04, w.z - w.nz * (W / 2 - 1.2) - dz];
          const L1 = [w.x - w.nx * (W / 2 - 1.2) + dx, w.y - T - 0.04, w.z - w.nz * (W / 2 - 1.2) + dz];
          const R1 = [w.x + w.nx * (W / 2 - 1.2) + dx, w.y - T - 0.04, w.z + w.nz * (W / 2 - 1.2) + dz];
          const R0 = [w.x + w.nx * (W / 2 - 1.2) - dx, w.y - T - 0.04, w.z + w.nz * (W / 2 - 1.2) - dz];
          nightLit.quad(L0, L1, R1, R0, DOWN);
        }
      }

      // fascia / embankment walls / parapets, per side (cut where they cross another deck; walls and low parapets also at the shop door lanes)
      for (const sg of [-1, 1]) {
        const gk = sg > 0 ? 'gR' : 'gL';
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i + 1];
          const lowA = a.y - T - a[gk] < EMB, lowB = b.y - T - b[gk] < EMB;
          if (a.y < a[gk] + 0.25 && b.y < b[gk] + 0.25) continue;   // deck lies on the ground: nothing to hold up
          const botA = lowA ? a[gk] - 0.3 : a.y - T, botB = lowB ? b[gk] - 0.3 : b.y - T;
          const wall = lowA && lowB, buf = wall || !steelFascia ? B.conc : B.steel;
          if (wall) buf.rgb(0.7, 0.7, 0.68); else if (steelFascia) buf.rgb(...col); else buf.rgb(0.62, 0.62, 0.6);
          const t = sg * W / 2, hint = [sg * a.nx, 0, sg * a.nz];
          const Pa = ptRow(a, t, 0), Pb = ptRow(b, t, 0), Ba = [Pa[0], botA, Pa[2]], Bb = [Pb[0], botB, Pb[2]];
          const cut = deckCuts(Pa, Pb, c);
          const pieces = openSpans(lowA || lowB ? cut.concat(doorCuts(Pa, Pb)) : cut);
          for (const [u0, u1] of pieces) {
            buf.quad(lerp3(Pa, Pb, u0), lerp3(Pa, Pb, u1), lerp3(Ba, Bb, u1), lerp3(Ba, Bb, u0), hint);
            if (wall) green.wall(lerp3(Pa, Pb, u0), lerp3(Pa, Pb, u1), a[gk] + (b[gk] - a[gk]) * u0, a[gk] + (b[gk] - a[gk]) * u1, sg * a.nx, sg * a.nz);
            if (lowA || lowB) {
              const P0 = lerp3(Pa, Pb, u0), P1 = lerp3(Pa, Pb, u1);
              addWall([P0[0], P0[2]], [P1[0], P1[2]], 0.25, Math.min(botA, botB), [P0[1], P1[1]], 'wall');
            }
          }
        }
        // parapet + railing where the deck is above the ground
        const tt = sg * (W / 2 - 0.2);
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i + 1];
          if (a.y - a[gk] < 0.6 && b.y - b[gk] < 0.6) continue;
          const at = (dy, u) => lerp3(ptRow(a, tt, dy), ptRow(b, tt, dy), u);
          const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
          // P6 (#55, refs #94): overhead decks (y >= 2.1) sit above pedestrian head height (1.8 m), so keep the full parapet;
          // low decks (0.6..2.1 m) over shop door lanes replace the bare drop-off with a safe low kerb + steel guardrail whose
          // collider starts at max(1.85, minY) so ground shoppers pass cleanly while deck walkers cannot fall off.
          const overhead = minY >= 2.1;
          const Ea = ptRow(a, tt, 0), Eb = ptRow(b, tt, 0), cut = deckCuts(Ea, Eb, c);
          // just under another deck (ramp mouth): a full parapet would stick up through it, so keep only a low kerb
          const tuck = deckCuts(Ea, Eb, c, -TUCK, -DY);
          const spans = openSpans(cut.concat(tuck, overhead ? [] : doorCuts(Ea, Eb)));
          for (const [u0, u1] of openSpans(cut.concat(openSpans(tuck.slice())))) {
            B.conc.rgb(0.82, 0.82, 0.8); B.conc.obox(at(0.2, u0), at(0.2, u1), 0.4, 0.4, UP, true);
            const P0 = at(0, u0), P1 = at(0, u1);
            addWall([P0[0], P0[2]], [P1[0], P1[2]], 0.2, Math.min(P0[1], P1[1]), [P0[1] + 0.4, P1[1] + 0.4], 'rail');
          }
          for (const [u0, u1] of spans) {
            if (r.kind === 'ramp') green.rail(r.chainId, sg, a.cum + (b.cum - a.cum) * u0, at(0, u0), at(0, u1));
            if ((r.kind === 'ramp' || r.kind === 'approach') && minY - Math.max(a[gk], b[gk]) > 1.4) {   // flower boxes, not where they would hang over another deck
              const G0 = lerp3(ptRow(a, sg * W / 2), ptRow(b, sg * W / 2), u0), G1 = lerp3(ptRow(a, sg * W / 2), ptRow(b, sg * W / 2), u1), ox = sg * a.nx * 0.7, oz = sg * a.nz * 0.7;
              for (const [g0, g1] of openSpans(deckCuts([G0[0] + ox, G0[1], G0[2] + oz], [G1[0] + ox, G1[1], G1[2] + oz], c, -2, 2))) green.parapet(lerp3(G0, G1, g0), lerp3(G0, G1, g1), sg * a.nx, sg * a.nz);
            }
            if (big) {
              B.conc.rgb(0.82, 0.82, 0.8); B.conc.obox(at(0.2, u0), at(0.2, u1), 0.4, 0.4, UP, true);
              B.steel.rgb(0.87, 0.89, 0.9);
              B.steel.obox(at(1.1, u0), at(1.1, u1), 0.14, 0.1, UP, true);
            } else {
              B.conc.rgb(0.8, 0.8, 0.78); B.conc.obox(at(0.5, u0), at(0.5, u1), 0.4, 1.0, UP, true);
            }
            const P0 = at(0, u0), P1 = at(0, u1);
            addWall([P0[0], P0[2]], [P1[0], P1[2]], 0.2, Math.min(P0[1], P1[1]), [P0[1] + 1.1, P1[1] + 1.1], 'rail');
          }
          if (!overhead) {
            const cutSpans = openSpans(cut.concat(tuck, spans));   // door lanes only, never a merge opening
            for (const [u0, u1] of cutSpans) {
              B.conc.rgb(0.84, 0.84, 0.82); B.conc.obox(at(0.125, u0), at(0.125, u1), 0.32, 0.25, UP, true);
              B.steel.rgb(0.87, 0.89, 0.9);
              B.steel.obox(at(0.95, u0), at(0.95, u1), 0.12, 0.08, UP, true);
              B.steel.obox(at(0.55, u0), at(0.55, u1), 0.08, 0.06, UP, true);
              for (const u of [u0, (u0 + u1) / 2, u1]) {
                const p = at(0.25, u);
                B.steel.obox(p, [p[0], p[1] + 0.72, p[2]], 0.1, 0.1, UP, true);
              }
              const P0 = at(0, u0), P1 = at(0, u1);
              addWall([P0[0], P0[2]], [P1[0], P1[2]], 0.18, Math.max(1.85, minY), maxY + 1.15, 'rail');
            }
          }
          if (big) {   // railing posts every ~6 m along the whole chord, only those outside the door lanes
            const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(d / 6));
            for (let k = 0; k < n; k++) {
              const u = (k + 0.5) / n;
              if (!spans.some(([u0, u1]) => u >= u0 && u <= u1)) continue;
              const p = at(0.4, u);
              B.steel.obox(p, [p[0], p[1] + 0.7, p[2]], 0.12, 0.12, UP, true);
            }
          }
        }
      }
    });
  }

  // ---- piers ----
  for (const p of V.piers) {
    const B = tile(p.x, p.z), big = p.W > 20, ls = p.cols.map(q => q.l);
    for (const q of p.cols) {
      const bot = q.g - 1.0, top = p.under - 0.85;
      B.conc.rgb(0.66, 0.66, 0.64); B.conc.cyl(q.x, bot, top, q.z, q.r, 10);
      addBox(q.x - q.r, q.x + q.r, q.z - q.r, q.z + q.r, bot, p.under, 'pier');
      if (q.g < -0.5) {   // pile cap under water
        B.conc.rgb(0.6, 0.6, 0.58); B.conc.box(q.x - 2.2, q.x + 2.2, bot, bot + 1.2, q.z - 2.2, q.z + 2.2);
        addBox(q.x - 2.2, q.x + 2.2, q.z - 2.2, q.z + 2.2, bot, bot + 1.2, 'pier');
      }
      // P6 (#55): subtle vertical pier uplight accents on B4's piers
      if (p.W > 36 && top - Math.max(q.g, -2.5) > 1.5) {
        const y0 = Math.max(q.g, -2.5) + 0.3, y1 = top - 0.15, rr = q.r + 0.05;
        nightLit.rgb(...GOLD);
        for (const sg of [-1, 1]) {
          const ox = p.nx * sg * rr, oz = p.nz * sg * rr;
          nightLit.obox([q.x + ox, y0, q.z + oz], [q.x + ox, y1, q.z + oz], 0.14, 0.14, UP, true);
        }
      }
    }
    // hammerhead cap under the soffit
    const l0 = p.cols.length > 1 ? Math.min(...ls) - 2.4 : -(p.W / 2 - 0.8), l1 = p.cols.length > 1 ? Math.max(...ls) + 2.4 : p.W / 2 - 0.8;
    B.conc.rgb(0.6, 0.6, 0.58);
    B.conc.obox([p.x + p.nx * l0, p.under - 0.45, p.z + p.nz * l0], [p.x + p.nx * l1, p.under - 0.45, p.z + p.nz * l1], big ? 2.6 : 2.0, 0.9);
  }

  // ---- steel arches over the river (arterial bridges without anything above) ----
  for (const br of plan.bridges) {
    if (br.hasRailAbove || br.type !== 'arterial') continue;
    const ch = V.chains.find(c => c.roads.some(r => r.id === br.roadIds[0]));
    if (!ch) continue;
    const rows = [];
    ch.roads.forEach((r, ri) => { if (br.roadIds.includes(r.id)) rows.push(...ch.rows[ri]); });
    const at = (cum) => {
      let i = 0; while (i < rows.length - 2 && rows[i + 1].cum < cum) i++;
      const a = rows[i], b = rows[i + 1], u = Math.max(0, Math.min(1, (cum - a.cum) / ((b.cum - a.cum) || 1)));
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, nx: a.nx + (b.nx - a.nx) * u, nz: a.nz + (b.nz - a.nz) * u };
    };
    let sA = null, sB = null;
    for (let s = rows[0].cum; s <= rows[rows.length - 1].cum; s += 1) { const q = at(s); if (terrainHeight(q.x, q.z) < -0.5) { if (sA == null) sA = s; sB = s; } }
    if (sA == null || sB - sA < 60) continue;
    const mid = at((sA + sB) / 2), B = tile(mid.x, mid.z);
    style.emitArch(B.steel, at, { sA, sB, W: br.width, col: rgbOf(style.archColors[br.id % style.archColors.length]) });
  }

  // ---- meshes ----
  const mk = (buf, mat, cast) => {
    if (buf.empty) return null;
    const m = new THREE.Mesh(buf.geometry(), mat);
    m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m); return m;
  };
  for (const t of tiles.values()) {
    mk(t.asph, S.asphalt, false); mk(t.pave, S.paving, true);
    const d = mk(t.dash, S.dash, false); if (d) d.renderOrder = 2;
    mk(t.conc, S.concrete, true); mk(t.steel, S.steel, true);
  }
  if (!nightLit.empty) {
    const litMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: false });
    const litMesh = new THREE.Mesh(nightLit.geometry(), litMat);
    litMesh.castShadow = false; litMesh.receiveShadow = false; litMesh.matrixAutoUpdate = false; litMesh.updateMatrix();
    litMesh.userData.noCollide = true; litMesh.name = 'b4NightLights';
    litMesh.visible = false;
    root.add(litMesh);
    const applyNight = (c) => {
      const nf = c.nightFactor ?? 0;
      litMat.color.setScalar(nf * 1.35);
      litMesh.visible = nf > 0.03;
    };
    applyNight(ctx);
    ctx.onTimeChange?.(applyNight);
  }
  root.add(green.finish());
  root.userData.viaducts = { piers: V.piers.length, chains: V.chains.length, ...stats, report: V.report };
  ctx.addLayer('bridges', root);
  return root;
}
