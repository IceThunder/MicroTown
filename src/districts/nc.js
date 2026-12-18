// District NC 北辰区 (northRes): lived-in northern neighbourhood — community shopping street furniture (produce stalls, A-frame boards,
// parcel lockers, bike racks), covered neighbourhood markets, pocket parks with a mini playground, ginkgo / planter greening, and the
// 光明禅寺 forecourt (yellow banners, stone lamps, bronze urns, guardian lions). Three merged meshes (solid, glow, text).
// Everything goes through kit.placeable + 3.2 m door lanes + own overlap grid; solid parts register colliders.
import { createEngine } from './nc/engine.js';
import { PROPS, ATLAS, makeAtlas } from './nc/props.js';

export async function refine(kit) {
  const { plan, d, rng } = kit;
  const T0 = performance.now(), ph = {}, lap = (n) => { ph[n] = +(performance.now() - T0).toFixed(1); };
  const eng = createEngine(kit, { triBudget: 115000, atlasCols: ATLAS.cols, atlasRows: ATLAS.rows });
  const stats = { temple: {}, street: {}, green: {}, interior: {} };
  const { CELL, HALF } = plan;
  const temple = plan.landmarks.find(l => l.type === 'temple' && l.districtId === d.id);
  const tx = temple?.x ?? d.cx, tz = temple?.z ?? d.cz, TEMPLE_R = 190;
  const dTemple = (x, z) => Math.hypot(x - tx, z - tz);
  // commercial score of a road segment: share of the 4 surrounding blocks that are commercial
  const zoneOf = new Map(); for (const b of plan.blocks) if (b.districtId === d.id) zoneOf.set(b.i + ',' + b.j, b.zone);
  const comm = (x, z) => { let n = 0; for (const [ox, oz] of [[-20, -20], [20, -20], [-20, 20], [20, 20]]) if (zoneOf.get(Math.floor((x + ox + HALF) / CELL) + ',' + Math.floor((z + oz + HALF) / CELL)) === 'commercial') n++; return n / 4; };
  lap('setup');

  // ---- 1) temple forecourt ----
  eng.walk({
    props: PROPS, stats: stats.temple, sample: (stats.sample = {}),
    weights: {
      street: { banner: 0.2, stonelamp: 0.1, burner: 0.03, lion: 0.03 },
      avenue: { banner: 0.2, stonelamp: 0.1, burner: 0.04, lion: 0.04 },
      arterial: { banner: 0.12, stonelamp: 0.06, burner: 0.02, lion: 0.02 },
    },
    spots: { banner: (hw) => [hw - 0.3, hw + 0.3], stonelamp: (hw) => [hw + 0.45, hw - 0.4], burner: (hw, sw) => [hw + 1.0, ...(sw >= 4 ? [hw - 1.0] : [])], lion: (hw) => [hw + 0.9] },
    dens: (x, z) => { const dd = dTemple(x, z); return eng.tris() > 16000 || dd > TEMPLE_R ? 0 : dd < 90 ? 1.6 : 0.8; },
  });
  lap('temple');

  // ---- 2) community shopping street furniture, strongest on commercial segments ----
  eng.walk({
    props: PROPS, stats: stats.street, sample: stats.sample,
    weights: {
      street: { veg: 0.12, aframe: 0.1, locker: 0.05, rack: 0.06 },
      avenue: { veg: 0.14, aframe: 0.12, locker: 0.06, rack: 0.07 },
      arterial: { veg: 0.06, aframe: 0.05, locker: 0.03, rack: 0.04 },
    },
    spots: { veg: (hw, sw) => [hw + 1.0, ...(sw >= 4 ? [hw - 1.0] : [])], aframe: (hw) => [hw + 0.4, hw - 0.4], locker: (hw) => [hw + 0.5, hw - 0.45], rack: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])] },
    dens: (x, z) => eng.tris() > 38000 ? 0 : 0.06 + 1.0 * comm(x, z),
  });
  lap('street');

  // ---- 3) greening for the whole district: ginkgo, planters, benches, community lamps ----
  eng.walk({
    props: PROPS, stats: stats.green,
    weights: {
      street: { ginkgo: 0.09, planter: 0.1, bench: 0.04, lamp: 0.07 },
      avenue: { ginkgo: 0.08, planter: 0.08, bench: 0.06, lamp: 0.06 },
      arterial: { ginkgo: 0.05, planter: 0.05, bench: 0.04, lamp: 0.04 },
    },
    spots: { ginkgo: (hw) => [hw + 0.8], planter: (hw) => [hw + 0.8, hw - 0.5], bench: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])], lamp: (hw) => [hw + 0.4, hw - 0.4] },
    dens: () => eng.tris() > 58000 ? 0 : 0.4,
  });
  lap('green');

  // ---- 4) block interiors: covered markets (commercial blocks), pocket parks (residential blocks) ----
  const placed = { market: [], pocket: [] };
  const sep = (k, x, z, m) => placed[k].every(q => Math.hypot(q[0] - x, q[1] - z) > m);
  const blocks = plan.blocks.filter(b => b.districtId === d.id && ['commercial', 'resLow', 'resHigh', 'civic'].includes(b.zone));
  for (const b of blocks) {
    const wantMarket = b.zone === 'commercial' && placed.market.length < 10, wantPocket = b.zone !== 'commercial' && b.zone !== 'civic' && placed.pocket.length < 26;
    if (!wantMarket && !wantPocket) continue;
    if (rng() > (wantMarket ? 0.7 : 0.45)) continue;
    const kind = wantMarket ? 'market' : 'pocket', fp = PROPS[kind].fp, m = PROPS[kind].r + 1;
    const cand = [];
    for (let x = b.minX + m; x <= b.maxX - m; x += 8) for (let z = b.minZ + m; z <= b.maxZ - m; z += 8) cand.push([x, z]);
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    let tries = 0;
    for (const [x, z] of cand) {
      if (tries++ > 40) break;
      if (!sep(kind, x, z, wantMarket ? 100 : 55)) continue;
      const ry = Math.floor(rng() * 4) * Math.PI / 2;
      if (eng.place(PROPS[kind], x, z, ry, 0.1)) { placed[kind].push([x, z]); stats.interior[kind] = (stats.interior[kind] || 0) + 1; break; }
    }
  }
  lap('interior');

  const out = eng.finish({ atlas: makeAtlas() });
  lap('mesh');
  const all = { ...stats, ...out, ph };
  kit.stats = all; kit.ctx.ncStats = all;
}
