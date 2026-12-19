// Bridges: decks following a gentle hump, sidewalks, railings, piers, abutments, steel arches on arterials.
import { GeoBuf, getShared, layoutIntersections, emitRoad } from './util.js';
import { RIVER, distToRiver } from '../plan/cityPlan.js';
import { buildViaducts } from './viaducts.js';

const sm = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const archColors = [0x2f6ea6, 0xe9ecef, 0x2e7d5b, 0xc9453b];

/**
 * roadsV2 (viaducts.js) style hook: steel arch over the channel. `at(s)` = deck centre {x,y,z,nx,nz} at chain distance s,
 * the arch spans sA..sB; same shape as the legacy arch below (rise <= 22 m, hangers, cross braces).
 */
function emitArch(steel, at, { sA, sB, W, col }) {
  const span = sB - sA, Rise = Math.min(22, span * 0.16), N = 22, topOff = 0.12;
  const P = (s, t, dy) => { const q = at(s); return [q.x + q.nx * t, q.y + dy, q.z + q.nz * t]; };
  steel.rgb(...col);
  for (const sg of [-1, 1]) {
    const t = sg * (W / 2 - 0.5);
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = P(sA + span * u, t, topOff + 0.3 + Rise * 4 * u * (1 - u));
      if (prev) steel.obox(prev, p, 0.9, 1.1);
      prev = p;
    }
    for (let i = 1; i < N; i += 2) { const u = i / N, s = sA + span * u; steel.obox(P(s, t, topOff), P(s, t, topOff + 0.3 + Rise * 4 * u * (1 - u)), 0.14, 0.14); }
  }
  for (let i = 3; i < N - 2; i += 3) { const u = i / N, s = sA + span * u, y = topOff + 0.3 + Rise * 4 * u * (1 - u); steel.obox(P(s, -W / 2 + 0.5, y), P(s, W / 2 - 0.5, y), 0.6, 0.7); }
}

export function buildBridges(ctx) {
  const { THREE, plan, terrainHeight, scene } = ctx;
  if (plan.roadsV2) return buildViaducts(ctx, { archColors, emitArch });   // RFC 0001 P2b: decks, ramps, piers live in viaducts.js
  const LV = plan.LEVELS;
  const S = getShared(ctx);
  const lay = layoutIntersections(plan);
  const root = new THREE.Group();
  const B = { asph: new GeoBuf(), pave: new GeoBuf(0.5), dash: new GeoBuf() };
  const conc = new GeoBuf(0.2), steel = new GeoBuf(0.2), rail = new GeoBuf();
  const hw = RIVER.halfWidth;
  const colls = (ctx.colliders ??= []);
  // under-deck structures: people/vehicles move on the deck above them (noVeh), walkers below the deck are blocked
  const addC = (minX, maxX, y0, y1, minZ, maxZ, role) => colls.push({ minX, maxX, minZ, maxZ, y0, y1, role, noVeh: true });

  for (const br of plan.bridges) {
    const first = plan.roads[br.roadIds[0]], last = plan.roads[br.roadIds[br.roadIds.length - 1]];
    const la = lay.get(first.from), lb = lay.get(last.to);
    const axis = br.axis;
    const sp = first;   // cross-section (width / carriageway / sidewalk / lanes / median / type) comes from the road itself
    let s0, s1, c;
    if (axis === 'x') { s0 = br.a.x + la.Wx / 2; s1 = br.b.x - lb.Wx / 2; c = br.a.z; }
    else { s0 = br.a.z + la.Wz / 2; s1 = br.b.z - lb.Wz / 2; c = br.a.x; }
    const Ls = s1 - s0, W = first.width, cw = first.carriageway;
    const yDa = first.ya ?? LV.bridgeDeck, yDb = last.yb ?? yDa;   // deck level at the first / last road of the crossing
    const P = (s, t, y) => (axis === 'x' ? [s, y, c + t] : [c + t, y, s]);
    const wx = (s, t = 0) => (axis === 'x' ? [s, c + t] : [c + t, s]);
    const rd = (s) => { const [x, z] = wx(s); return distToRiver(x, z); };
    const yFn = (s) => {
      const e = Math.min(s - s0, s1 - s);
      const hump = 1.4 * sm(1 - rd(s) / (hw + 90));
      const deck = yDa === yDb ? yDa : yDa + (yDb - yDa) * Math.max(0, Math.min(1, (s - s0) / Ls));
      return LV.road + (deck - LV.road) * sm(e / 25) + hump;
    };
    const ss = []; const n = Math.max(2, Math.ceil(Ls / 4));
    for (let i = 0; i <= n; i++) ss.push(s0 + (Ls * i) / n);
    const hasRail = br.hasRailAbove;
    emitRoad({ axis, c, s0, s1, spec: sp, ss, yFn, B, bridge: true, hasRail, startCross: la.Wz > 0 || la.Wx > 0 ? (axis === 'x' ? la.Wx > 0 : la.Wz > 0) : false, endCross: axis === 'x' ? lb.Wx > 0 : lb.Wz > 0, LV });

    const steelStyle = first.type === 'arterial';
    const col = archColors[br.id % archColors.length];
    const slabT = steelStyle ? 0.7 : 1.0;
    const topOff = LV.sidewalk - LV.road;
    // slab
    conc.rgb(0.62, 0.62, 0.6);
    for (let i = 0; i < ss.length - 1; i++) {
      const a = ss[i], b = ss[i + 1], ya = yFn(a) - 0.03, yb = yFn(b) - 0.03;
      const o = (t) => [P(0, t, 0), P(0, t + 1, 0)];
      conc.quad(P(a, -W / 2, ya - slabT), P(b, -W / 2, yb - slabT), P(b, W / 2, yb - slabT), P(a, W / 2, ya - slabT), [0, -1, 0]);
      conc.quad(P(a, -W / 2, ya - slabT), P(b, -W / 2, yb - slabT), P(b, -W / 2, yb), P(a, -W / 2, ya), [P(0, -1, 0)[0] - P(0, 0, 0)[0], 0, P(0, -1, 0)[2] - P(0, 0, 0)[2]]);
      conc.quad(P(a, W / 2, ya - slabT), P(b, W / 2, yb - slabT), P(b, W / 2, yb), P(a, W / 2, ya), [P(0, 1, 0)[0] - P(0, 0, 0)[0], 0, P(0, 1, 0)[2] - P(0, 0, 0)[2]]);
    }
    // steel fascia girders / concrete parapet + railings
    const side = (sg) => {
      const t = sg * (W / 2 - 0.15);
      if (steelStyle) {
        steel.color(col);
        for (let i = 0; i < ss.length - 1; i++) {
          const a = ss[i], b = ss[i + 1], ya = yFn(a), yb = yFn(b);
          const tt = sg * (W / 2);
          const outv = [P(0, sg, 0)[0] - P(0, 0, 0)[0], 0, P(0, sg, 0)[2] - P(0, 0, 0)[2]];
          steel.quad(P(a, tt, ya - 2.4), P(b, tt, yb - 2.4), P(b, tt, yb - 0.03), P(a, tt, ya - 0.03), outv);
        }
      }
      // railing: posts every 3 m (merged), top rail + mid rail following the deck
      rail.color(steelStyle ? 0xdfe3e6 : 0xcfcfcf);
      for (let s = s0 + 1.5; s < s1 - 1; s += 3) {
        const y = yFn(s) + topOff;
        const p0 = P(s, t, y), p1 = P(s, t, y + 1.1);
        rail.obox(p0, p1, 0.12, 0.12);
      }
      for (let i = 0; i < ss.length - 1; i++) {
        const a = ss[i], b = ss[i + 1];
        for (const h of [1.1, 0.55]) rail.obox(P(a, t, yFn(a) + topOff + h), P(b, t, yFn(b) + topOff + h), h > 1 ? 0.14 : 0.07, h > 1 ? 0.1 : 0.07);
      }
      if (!steelStyle) { // concrete base wall
        conc.rgb(0.8, 0.8, 0.78);
        for (let i = 0; i < ss.length - 1; i++) {
          const a = ss[i], b = ss[i + 1];
          conc.obox(P(a, sg * (W / 2 - 0.2), yFn(a) + topOff + 0.2), P(b, sg * (W / 2 - 0.2), yFn(b) + topOff + 0.2), 0.4, 0.4);
        }
      }
    };
    side(-1); side(1);
    // cross beams under the deck (steel)
    if (steelStyle) {
      steel.color(col);
      for (let s = s0 + 10; s < s1 - 8; s += 10) {
        const y = yFn(s) - 1.4;
        steel.obox(P(s, -W / 2, y), P(s, W / 2, y), 0.4, 0.8);
      }
    }
    // abutments: where the terrain drops below the road
    let sA = null, sB = null;
    for (let s = s0; s <= s1; s += 1) { const [x, z] = wx(s); if (terrainHeight(x, z) < -0.5) { sA = s; break; } }
    for (let s = s1; s >= s0; s -= 1) { const [x, z] = wx(s); if (terrainHeight(x, z) < -0.5) { sB = s; break; } }
    const colTop = (s) => yFn(s) - slabT - 0.05;
    conc.rgb(0.58, 0.58, 0.56);
    const abut = (s, dir) => {
      const [x, z] = wx(s + dir * 2); const bot = terrainHeight(x, z) - 1.5;
      const a = P(s, -W / 2, 0), b = P(s + dir * 3.5, W / 2, 0);
      const xs = [a[0], b[0]], zs = [a[2], b[2]];
      conc.box(Math.min(...xs), Math.max(...xs), bot, yFn(s) - 0.03, Math.min(...zs), Math.max(...zs));
      addC(Math.min(...xs), Math.max(...xs), bot, yFn(s) - 0.03, Math.min(...zs), Math.max(...zs), 'abutment');
    };
    if (sA != null && sB != null && sB - sA > 10) {
      abut(sA - 0.5, -1); abut(sB + 0.5, 1);
      // piers
      const span = sB - sA; const np = Math.max(1, Math.round(span / 36));
      const pierCount = np - 1;
      for (let k = 1; k <= pierCount; k++) {
        const s = sA + (span * k) / np;
        const top = colTop(s);
        const thick = 1.8;
        if (steelStyle) {
          for (const t of [-W / 4, W / 4]) {
            const [x, z] = wx(s, t); const bot = terrainHeight(x, z) - 1.2;
            conc.rgb(0.66, 0.66, 0.64); conc.cyl(x, bot, top - 0.8, z, 1.15, 14);
            conc.box(x - 2, x + 2, bot, bot + 1.0, z - 2, z + 2);
            addC(x - 2, x + 2, bot, bot + 1.0, z - 2, z + 2, 'pier'); addC(x - 1.15, x + 1.15, bot, top - 0.8, z - 1.15, z + 1.15, 'pier');
          }
          const a = P(s - 1.2, -W / 2 + 1, 0), b = P(s + 1.2, W / 2 - 1, 0);
          conc.box(Math.min(a[0], b[0]), Math.max(a[0], b[0]), top - 1.0, top, Math.min(a[2], b[2]), Math.max(a[2], b[2]));
          addC(Math.min(a[0], b[0]), Math.max(a[0], b[0]), top - 1.0, top, Math.min(a[2], b[2]), Math.max(a[2], b[2]), 'pier');
        } else {
          const t0 = -W / 2 + 3.5, t1 = W / 2 - 3.5;
          const a = P(s - thick / 2, t0, 0), b = P(s + thick / 2, t1, 0);
          const [x, z] = wx(s); const bot = terrainHeight(x, z) - 1.2;
          conc.rgb(0.7, 0.7, 0.68);
          const bx = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], bz = [Math.min(a[2], b[2]), Math.max(a[2], b[2])];
          conc.box(bx[0], bx[1], bot, top - 0.9, bz[0], bz[1]);
          addC(bx[0], bx[1], bot, top - 0.9, bz[0], bz[1], 'pier');
          const c0 = P(s - thick / 2 - 0.5, -W / 2 + 1.5, 0), c1 = P(s + thick / 2 + 0.5, W / 2 - 1.5, 0);
          conc.rgb(0.62, 0.62, 0.6);
          conc.box(Math.min(c0[0], c1[0]), Math.max(c0[0], c1[0]), top - 0.9, top, Math.min(c0[2], c1[2]), Math.max(c0[2], c1[2]));
          const fa = P(s - thick / 2 - 1, t0 - 1, 0), fb = P(s + thick / 2 + 1, t1 + 1, 0);
          conc.box(Math.min(fa[0], fb[0]), Math.max(fa[0], fb[0]), bot, bot + 1.0, Math.min(fa[2], fb[2]), Math.max(fa[2], fb[2]));
          addC(Math.min(fa[0], fb[0]), Math.max(fa[0], fb[0]), bot, bot + 1.0, Math.min(fa[2], fb[2]), Math.max(fa[2], fb[2]), 'pier');
        }
      }
      // steel arch over the channel (arterial bridges without the railway above)
      if (steelStyle && !hasRail && span > 60) {
        const Rise = Math.min(22, span * 0.16);
        steel.color(col);
        const N = 22;
        for (const sg of [-1, 1]) {
          const t = sg * (W / 2 - 0.5);
          let prev = null;
          for (let i = 0; i <= N; i++) {
            const u = i / N, s = sA + span * u;
            const p = P(s, t, yFn(s) + topOff + 0.3 + Rise * 4 * u * (1 - u));
            if (prev) steel.obox(prev, p, 0.9, 1.1);
            prev = p;
          }
          for (let i = 1; i < N; i += 1) {
            const u = i / N, s = sA + span * u;
            if (i % 2) steel.obox(P(s, t, yFn(s) + topOff), P(s, t, yFn(s) + topOff + 0.3 + Rise * 4 * u * (1 - u)), 0.14, 0.14);
          }
        }
        for (let i = 3; i < N - 2; i += 3) {
          const u = i / N, s = sA + span * u; const y = yFn(s) + topOff + 0.3 + Rise * 4 * u * (1 - u);
          steel.obox(P(s, -W / 2 + 0.5, y), P(s, W / 2 - 0.5, y), 0.6, 0.7);
        }
      }
    }
  }

  const mk = (buf, mat, cast = true) => {
    if (buf.empty) return; const m = new THREE.Mesh(buf.geometry(), mat);
    m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m); return m;
  };
  mk(B.asph, S.asphalt, false); mk(B.pave, S.paving);
  const d = mk(B.dash, S.dash, false); if (d) { d.renderOrder = 2; d.castShadow = false; }
  mk(conc, S.concrete); mk(steel, S.steel);
  mk(rail, S.steel);
  ctx.addLayer('bridges', root);
}
