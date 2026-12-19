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

const TILE = 1920;   // 2 x 2 tiles: few draw calls (5 materials per tile)
const UP = [0, 1, 0], DOWN = [0, -1, 0];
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

  // ---- colliders ----
  const addBox = (minX, maxX, minZ, maxZ, y0, y1, role) => { colls.push({ minX, maxX, minZ, maxZ, y0, y1, role, noVeh: true }); stats.colliders++; };
  /** a thin wall from p0 to p1 ([x,z]) as short AABBs so an oblique wall does not become one huge box */
  const addWall = (p0, p1, half, y0, y1, role) => {
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    const minor = Math.min(Math.abs(dx), Math.abs(dz)) / L;
    const piece = minor < 0.02 ? 14 : Math.max(2, Math.min(14, 1.2 / minor));
    const n = Math.max(1, Math.ceil(L / piece));
    for (let k = 0; k < n; k++) {
      const ax = p0[0] + dx * k / n, az = p0[1] + dz * k / n, bx = p0[0] + dx * (k + 1) / n, bz = p0[1] + dz * (k + 1) / n;
      addBox(Math.min(ax, bx) - half, Math.max(ax, bx) + half, Math.min(az, bz) - half, Math.max(az, bz) + half, y0, y1, role);
    }
  };

  // ---- deck chords ----
  const rgbOf = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const ptRow = (row, t, dy = 0) => [row.x + row.nx * t, row.y + dy, row.z + row.nz * t];
  for (const c of V.chains) {
    c.roads.forEach((r, ri) => {
      const rows = c.rows[ri];
      const W = r.width, cw = r.carriageway, sw = r.sidewalk, med = r.median || 0, T = SLAB[r.structure] ?? 1.0;
      const big = W > 20;
      const br = bridgeOf.get(r.id);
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
      const mark = (t, wid, rgb, dashed) => {
        B.dash.rgb(...rgb);
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i + 1], ua = dashed ? a.cum / 8 : 0.15, ub = dashed ? b.cum / 8 : 0.15;
          B.dash.quad(ptRow(a, t - wid / 2, 0.04), ptRow(b, t - wid / 2, 0.04), ptRow(b, t + wid / 2, 0.04), ptRow(a, t + wid / 2, 0.04), UP, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
        }
      };
      const edge = cw / 2 - 0.4, nl = Math.max(1, r.lanesF || 0, r.lanesB || 0), nTot = (r.lanesF || 0) + (r.lanesB || 0) || r.lanes || 2;
      mark(edge, 0.15, WHITE, false); mark(-edge, 0.15, WHITE, false);
      if (r.oneway) { for (let k = 1; k < nTot; k++) mark(-cw / 2 + k * cw / nTot, 0.15, WHITE, true); }
      else if (med > 0) { const lw = (cw - med) / (2 * nl); for (let k = 1; k < nl; k++) { mark(med / 2 + k * lw, 0.15, WHITE, true); mark(-med / 2 - k * lw, 0.15, WHITE, true); } }
      else { mark(0.2, 0.14, YELLOW, false); mark(-0.2, 0.14, YELLOW, false); const lw = cw / (2 * nl); for (let k = 1; k < nl; k++) { mark(k * lw, 0.15, WHITE, true); mark(-k * lw, 0.15, WHITE, true); } }

      // soffit
      let anyHigh = false;
      for (const w of rows) if (w.y - T > w.gC + 0.3) anyHigh = true;
      if (anyHigh) { B.conc.rgb(0.56, 0.56, 0.54); strip(B.conc, -W / 2, W / 2, -T, DOWN); }
      // fascia / embankment walls / parapets, per side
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
          buf.quad(ptRow(a, t, 0), ptRow(b, t, 0), [b.x + b.nx * t, botB, b.z + b.nz * t], [a.x + a.nx * t, botA, a.z + a.nz * t], hint);
          if (lowA || lowB) {
            const m = (a.y + b.y) / 2;
            addWall([a.x + a.nx * t, a.z + a.nz * t], [b.x + b.nx * t, b.z + b.nz * t], 0.25, Math.min(botA, botB), m, 'wall');
          }
        }
        // parapet + railing where the deck is above the ground
        const tt = sg * (W / 2 - 0.2);
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i + 1];
          if (a.y - a[gk] < 0.6 && b.y - b[gk] < 0.6) continue;
          if (big) {
            B.conc.rgb(0.82, 0.82, 0.8); B.conc.obox(ptRow(a, tt, 0.2), ptRow(b, tt, 0.2), 0.4, 0.4, UP, true);
            B.steel.rgb(0.87, 0.89, 0.9);
            B.steel.obox(ptRow(a, tt, 1.1), ptRow(b, tt, 1.1), 0.14, 0.1, UP, true);
                        const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(d / 6));
            for (let k = 0; k < n; k++) {
              const u = (k + 0.5) / n, p = [a.x + (b.x - a.x) * u + (a.nx + (b.nx - a.nx) * u) * tt, a.y + (b.y - a.y) * u + 0.4, a.z + (b.z - a.z) * u + (a.nz + (b.nz - a.nz) * u) * tt];
              B.steel.obox(p, [p[0], p[1] + 0.7, p[2]], 0.12, 0.12, UP, true);
            }
          } else {
            B.conc.rgb(0.8, 0.8, 0.78); B.conc.obox(ptRow(a, tt, 0.5), ptRow(b, tt, 0.5), 0.4, 1.0, UP, true);
          }
          addWall([a.x + a.nx * tt, a.z + a.nz * tt], [b.x + b.nx * tt, b.z + b.nz * tt], 0.2, Math.min(a.y, b.y), Math.max(a.y, b.y) + 1.1, 'rail');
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
  root.userData.viaducts = { piers: V.piers.length, chains: V.chains.length, ...stats, report: V.report };
  ctx.addLayer('bridges', root);
  return root;
}
