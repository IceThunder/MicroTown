// District NE 镜湖区 (lake): leisure back-garden — lakeside promenade (lamps, benches, flower beds, cherry trees), overlook decks, boat docks with
// ticket booths and moored swan pedal boats, café terraces (parasols + tables), ice-cream carts, promenade signposts and cherry-blossom streets.
// Three merged meshes (solid, glow, text). Everything goes through kit.placeable + 3.2 m door lanes + own overlap grid; solid parts register colliders.
// The shore ring is sampled around the lake ellipse (not around any road), so it does not depend on river-side road positions.
import { createEngine } from './ne/engine.js';
import { PROPS, ATLAS, makeAtlas } from './ne/props.js';
import { lakeNorm } from '../plan/cityPlan.js';

export async function refine(kit) {
  const { plan, d, rng } = kit;
  const T0 = performance.now(), ph = {}, lap = (n) => { ph[n] = +(performance.now() - T0).toFixed(1); };
  const eng = createEngine(kit, { triBudget: 115000, atlasCols: ATLAS.cols, atlasRows: ATLAS.rows });
  const stats = { shore: {}, cafe: {}, green: {}, sample: {} };
  const L = plan.lake, WATER = plan.LEVELS?.lakeWater ?? -1.2;
  const dLake = (x, z) => Math.hypot(x - L.cx, z - L.cz);
  const ringPt = (th, s) => [L.cx + L.rx * s * Math.cos(th), L.cz + L.rz * s * Math.sin(th)];
  const faceLake = (x, z) => Math.atan2(L.cx - x, L.cz - z);          // local +Z points at the water
  lap('setup');

  // ---- 1) shore: docks + overlooks first (rare, so they get the good spots), then promenade furniture ----
  const spots = { dock: [], overlook: [] };
  const sep = (k, x, z, m) => spots[k].every(q => Math.hypot(q[0] - x, q[1] - z) > m);
  const tryRing = (kind, th, sMin = 1.05, sMax = 1.7) => {
    for (let s = sMin; s <= sMax; s += 0.04) {
      const [x, z] = ringPt(th, s); if (lakeNorm(x, z) < 1.02) continue;
      const ry = faceLake(x, z);
      if (eng.place(PROPS[kind], x, z, ry, 0.1)) return [x, z, ry];
    }
    return null;
  };
  const th0 = rng() * Math.PI * 2;
  for (let k = 0; k < 6; k++) {                    // docks (>= 150 m apart) and overlooks (>= 90 m apart), alternating around the shore
    const kind = k % 2 ? 'dock' : 'overlook', n = kind === 'dock' ? 3 : 6;
    for (let t = 0; t < 14 && spots[kind].length < (kind === 'dock' ? 3 : 5); t++) {
      const th = th0 + (k + (rng() - 0.5) * 0.4 + t * 0.35 * (rng() < 0.5 ? 1 : -1)) * Math.PI / 3;
      const [px, pz] = ringPt(th, 1.15); if (!sep(kind, px, pz, kind === 'dock' ? 150 : 90)) continue;
      const r = tryRing(kind, th); if (!r) continue;
      spots[kind].push([r[0], r[1]]); stats.shore[kind] = (stats.shore[kind] || 0) + 1;
      if (kind === 'dock') {                       // moored swan pedal boats in the water in front of the dock
        const u = [Math.sin(r[2]), Math.cos(r[2])], v = [u[1], -u[0]];
        let a0 = 6; while (a0 < 60 && lakeNorm(r[0] + u[0] * a0, r[1] + u[1] * a0) > 0.84) a0 += 2;
        for (let i = 0; i < 5; i++) {
          const a = a0 + (i >> 1) * 3.5, off = (i % 2 ? 1 : -1) * (2.2 + (i >> 1) * 1.2), bx = r[0] + u[0] * a + v[0] * off, bz = r[1] + u[1] * a + v[1] * off;
          if (lakeNorm(bx, bz) < 0.93 && eng.place(PROPS.boat, bx, bz, r[2] + (rng() - 0.5) * 0.8, WATER + 0.1, { checks: [] })) stats.shore.boat = (stats.shore.boat || 0) + 1;
        }
      }
    }
  }
  const pf = () => { const r = rng(); return r < 0.3 ? 'lamp' : r < 0.5 ? 'bench' : r < 0.65 ? 'flowers' : r < 0.85 ? 'blossom' : r < 0.9 ? 'icecream' : null; };
  const per = Math.PI * (L.rx + L.rz);
  for (let th = rng() * 0.05; th < Math.PI * 2; th += 7 / (per / (Math.PI * 2) * 1.2)) {
    const kind = pf(); if (!kind) continue;
    const r = tryRing(kind, th, 1.05, 1.45); if (r) stats.shore[kind] = (stats.shore[kind] || 0) + 1;
  }
  lap('shore');

  // ---- 2) café terraces / carts / signposts, concentrated near the lake ----
  eng.walk({
    props: PROPS, stats: stats.cafe, sample: stats.sample,
    weights: {
      street: { cafe: 0.07, cafeBoard: 0.06, icecream: 0.02, signpost: 0.015 },
      avenue: { cafe: 0.14, cafeBoard: 0.1, icecream: 0.04, signpost: 0.03 },
      arterial: { cafe: 0.08, cafeBoard: 0.06, icecream: 0.03, signpost: 0.03 },
    },
    spots: { cafe: (hw, sw) => [hw + 1.3, ...(sw >= 4 ? [hw - 1.2] : [])], cafeBoard: (hw) => [hw + 0.4, hw - 0.4], icecream: (hw, sw) => [hw + 0.9, ...(sw >= 4 ? [hw - 0.9] : [])], signpost: (hw) => [hw + 0.4, hw - 0.4] },
    dens: (x, z) => { if (eng.tris() > 42000) return 0; const dd = dLake(x, z); return dd < 420 ? 1.2 : dd < 800 ? 0.5 : 0.15; },
  });
  lap('cafe');

  // ---- 3) cherry-blossom streets: trees, flower beds, benches, lamps, bike-share racks ----
  eng.walk({
    props: PROPS, stats: stats.green,
    weights: {
      street: { blossom: 0.1, flowers: 0.08, bench: 0.03, lamp: 0.06, rack: 0.03 },
      avenue: { blossom: 0.1, flowers: 0.07, bench: 0.05, lamp: 0.06, rack: 0.04 },
      arterial: { blossom: 0.06, flowers: 0.04, bench: 0.04, lamp: 0.04, rack: 0.03 },
    },
    spots: { blossom: (hw) => [hw + 0.8], flowers: (hw) => [hw + 0.45], bench: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])], lamp: (hw) => [hw + 0.4, hw - 0.4], rack: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])] },
    dens: (x, z) => { if (eng.tris() > 60000) return 0; const dd = dLake(x, z); return dd < 500 ? 0.9 : 0.45; },
  });
  lap('green');

  const out = eng.finish({ atlas: makeAtlas() });
  lap('mesh');
  const all = { ...stats, ...out, ph, docks: spots.dock, overlooks: spots.overlook };
  kit.stats = all; kit.ctx.neStats = all;
}
