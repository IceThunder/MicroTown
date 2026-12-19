// District NW 绿川区 (riverHead): green riverside district — shaded greenway furniture (hedges, benches, bamboo, willows, stone lanterns,
// shared-bike racks, greenway signposts), pavilions and waterfront decks in the riverside blocks, and the 清虚观 incense street
// (incense stalls, red-lantern poles, bronze burners, fortune boards, paifang arches over the lanes). Three merged meshes (solid, glow, text).
// Everything goes through kit.placeable + 3.2 m door lanes + own overlap grid; solid parts register colliders.
import { createEngine } from './nw/engine.js';
import { PROPS, ATLAS, makeAtlas } from './nw/props.js';
import { distToRiver } from '../plan/cityPlan.js';

const TRI_BUDGET = 110000;

export async function refine(kit) {
  const { plan, d, rng } = kit;
  const T0 = performance.now(), ph = {}, lap = (n) => { ph[n] = +(performance.now() - T0).toFixed(1); };
  const eng = createEngine(kit, { triBudget: TRI_BUDGET, atlasCols: ATLAS.cols, atlasRows: ATLAS.rows });
  const stats = { greenway: {}, incense: {}, riverside: {}, arches: 0 };
  const shrine = plan.landmarks.find(l => l.type === 'shrine' && l.districtId === d.id);
  const sx = shrine?.x ?? d.cx, sz = shrine?.z ?? d.cz, INCENSE_R = 210;
  const dShrine = (x, z) => Math.hypot(x - sx, z - sz);
  lap('setup');

  // ---- 1) incense street around 清虚观: stalls, lantern poles, burners, fortune boards ----
  eng.walk({
    props: PROPS, stats: stats.incense, sample: (stats.sample = {}),
    weights: {
      street: { stall: 0.1, pole: 0.22, burner: 0.04, fortune: 0.05 },
      avenue: { stall: 0.12, pole: 0.2, burner: 0.05, fortune: 0.05 },
      arterial: { stall: 0.05, pole: 0.14, burner: 0.02, fortune: 0.03 },
    },
    spots: {
      stall: (hw, sw) => [hw + 1.0, ...(sw >= 4 ? [hw - 1.0] : [])], pole: (hw) => [hw - 0.3, hw + 0.3],
      burner: (hw, sw) => [hw + 0.9, ...(sw >= 4 ? [hw - 0.9] : [])], fortune: (hw) => [hw + 0.3, hw - 0.3],
    },
    dens: (x, z) => { const dd = dShrine(x, z); return eng.tris() > 20000 || dd > INCENSE_R ? 0 : dd < 90 ? 1.5 : 0.8; },
  });
  // paifang arches over the narrow lanes near the temple (columns on the sidewalks, beam at 5-7 m: traffic and people pass under)
  const mid = (r) => [(r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2];
  const tryArch = (road) => {
    const [mx, mz] = mid(road), hw = road.width / 2 - 1.0, ry = road.axis === 'z' ? 0 : Math.PI / 2;
    for (const dz of [0, 8, -8, 16, -16]) {
      const x = road.axis === 'z' ? mx : mx + dz, z = road.axis === 'z' ? mz + dz : mz;
      if (eng.place(PROPS.arch(hw), x, z, ry, 0.18, { checks: [[-hw, 0], [hw, 0]] })) return true;
    }
    return false;
  };
  const near = plan.roads.filter(r => r.type === 'street' && !r.isBridge && !r.hasRailAbove && dShrine(...mid(r)) < 190).sort((a, b) => dShrine(...mid(a)) - dShrine(...mid(b)));
  const archAt = [];
  for (const r of near) {
    if (stats.arches >= 5) break;
    const c = mid(r);
    if (archAt.some(q => Math.hypot(q[0] - c[0], q[1] - c[1]) < 110)) continue;
    if (tryArch(r)) { stats.arches++; archAt.push(c); }
  }
  lap('incense');

  // ---- 2) greenway sidewalk furniture, denser near the river ----
  eng.walk({
    props: PROPS, stats: stats.greenway,
    weights: {
      street: { hedge: 0.16, bamboo: 0.05, willow: 0.07, lantern: 0.06, bench: 0.04, rack: 0.03, sign: 0.015 },
      avenue: { hedge: 0.1, bamboo: 0.04, willow: 0.08, lantern: 0.05, bench: 0.07, rack: 0.05, sign: 0.025 },
      arterial: { hedge: 0.05, bamboo: 0.02, willow: 0.05, lantern: 0.03, bench: 0.05, rack: 0.04, sign: 0.03 },
    },
    spots: {
      hedge: (hw) => [hw + 0.45], bench: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])], bamboo: (hw) => [hw + 1.0],
      willow: (hw) => [hw + 0.8], lantern: (hw) => [hw + 0.45, hw - 0.4], rack: (hw, sw) => [hw + 0.5, ...(sw >= 4 ? [hw - 0.5] : [])], sign: (hw) => [hw + 0.4, hw - 0.4],
    },
    dens: (x, z) => { if (eng.tris() > 45000) return 0; const r = distToRiver(x, z); return 0.6 * (r < 160 ? 1.0 : r < 380 ? 0.6 : 0.3) * (dShrine(x, z) < INCENSE_R ? 0.7 : 1); },
  });
  lap('greenway');

  // ---- 3) riverside blocks: pavilions + waterfront decks (facing the water), lanterns & benches along the paths ----
  const rp = plan.river.points, nearRiver = (x, z) => { let b = null, bd = 1e12; for (let i = 0; i < rp.length; i += 4) { const q = (rp[i].x - x) ** 2 + (rp[i].z - z) ** 2; if (q < bd) { bd = q; b = rp[i]; } } return b; };
  const blocks = plan.blocks.filter(b => b.districtId === d.id && (b.zone === 'riverside' || b.zone === 'park'));
  const placed = { pavilion: [], deck: [] };
  const sep = (k, x, z, m) => placed[k].every(q => Math.hypot(q[0] - x, q[1] - z) > m);
  // roadsV2: a deck is turned to face the water, so its axis-aligned collider box (the AABB of the rotated rail) can reach past the
  // footprint corners that kit.placeable checks; test those box corners against the new carriageways (flag off: always true, no rng use)
  const colsClearRoad = (prop, x, z, ry) => {
    if (!plan.roadsV2) return true;
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const [x0, x1, z0, z1] of prop.cols || []) {
      const P = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([lx, lz]) => [x + lx * c + lz * s, z - lx * s + lz * c]);
      const xs = P.map(p => p[0]), zs = P.map(p => p[1]);
      for (const px of [Math.min(...xs), Math.max(...xs)]) for (const pz of [Math.min(...zs), Math.max(...zs)]) if (kit.onCarriageway(px, pz, 0.3)) return false;
    }
    return true;
  };
  for (const b of blocks) {
    const cand = [];
    for (let x = b.minX + 6; x <= b.maxX - 6; x += 9) for (let z = b.minZ + 6; z <= b.maxZ - 6; z += 9) cand.push([x, z]);
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    let np = 0, nd = 0;
    for (const [x, z] of cand) {
      if (np >= 1 && nd >= 1) break;
      const rv = nearRiver(x, z), fz = rv ? Math.atan2(rv.x - x, rv.z - z) : 0;
      if (nd < 1 && rng() < 0.6 && sep('deck', x, z, 45) && colsClearRoad(PROPS.deck, x, z, fz) && eng.place(PROPS.deck, x, z, fz, 0.1)) { placed.deck.push([x, z]); nd++; stats.riverside.deck = (stats.riverside.deck || 0) + 1; continue; }
      if (np < 1 && rng() < 0.45 && sep('pavilion', x, z, 60) && eng.place(PROPS.pavilion, x, z, Math.floor(rng() * 4) * Math.PI / 2, 0.1)) { placed.pavilion.push([x, z]); np++; stats.riverside.pavilion = (stats.riverside.pavilion || 0) + 1; }
    }
    // lanterns / benches / bamboo along the inside of the block edge (greenway), fronting the nearest edge
    for (let t = 9; t < Math.max(b.w, b.d) - 6; t += 11 + rng() * 8) {
      const side = Math.floor(rng() * 4), kind = ['lantern', 'bench', 'bamboo', 'willow', 'lantern'][Math.floor(rng() * 5)];
      const [x, z, ry] = side === 0 ? [b.minX + t, b.minZ + 3.8, Math.PI] : side === 1 ? [b.minX + t, b.maxZ - 3.8, 0] : side === 2 ? [b.minX + 3.8, b.minZ + t, -Math.PI / 2] : [b.maxX - 3.8, b.minZ + t, Math.PI / 2];
      if (x > b.maxX || z > b.maxZ) continue;
      if (eng.place(PROPS[kind], x, z, ry, 0.1)) stats.riverside[kind] = (stats.riverside[kind] || 0) + 1;
    }
  }
  lap('riverside');

  const out = eng.finish({ atlas: makeAtlas() });
  lap('mesh');
  const all = { ...stats, ...out, ph };
  kit.stats = all; kit.ctx.nwStats = all;
}
