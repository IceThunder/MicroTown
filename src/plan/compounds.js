// =====================================================================
//  Residential compounds (高层小区, Shanghai / Hangzhou style). Pure data, Node-safe.
//  planCompounds(ctx) is called from generatePlan right after the generic lot loop. It picks 6-8 blocks (or block pairs)
//  within 300 m of a metro / interchange station, replaces their generic lots by one lot per block with
//  use 'compound' (+ compoundId) and returns plan.compounds:
//   { id, name, x, z, w, d, blockIds, lotIds, towers:[{x,z,w,d,floors,vacancy,kind,facing,lotId,residents}],
//     podium:{x,z,w,d,floors:2,shops,facing}, gate:{x,z,facing,w}, greenery:[{x,z,w,d}], play:{x,z,w,d},
//     bikes:[{x,z,w,d}], parking:{underground:true,levels,spaces}, vacancy, residents, stationId, metro }
//  Layout of a block (local frame: u along the street frontage, v inwards from it):
//    2-storey shop podium on the frontage, gate (compound gate) beside it, two tower-type towers at the back, two slab-type slabs on
//    the flanks, greenery + children's play area in the middle, bicycle parking at the gate. The car park is underground.
//  vacancy = share of units that stay empty (dark windows at night), 8-15 % per compound.
// =====================================================================
import { hash2 } from '../core/rng.js';
import { N, pick as pickName } from '../core/i18n.js';

const SIDE_VEC = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
export const COMPOUND_FLOOR_H = 3.0;
const NAMES = ['翠湖', '锦绣', '云栖', '映月', '观澜', '紫金', '望江', '汇景', '星河', '听松', '丽景', '海棠'];
const TYPES = ['苑', '花园', '府', '华庭', '湾', '城', '里'];
const NAMES_EN = ['Cuihu', 'Jinxiu', 'Yunqi', 'Yingyue', 'Guanlan', 'Zijin', 'Wangjiang', 'Huijing', 'Xinghe', 'Tingsong', 'Lijing', 'Haitang'];
const TYPES_EN = ['Court', 'Garden', 'Residence', 'Villas', 'Bay', 'City', 'Lane'];

/**
 * ctx: { blocks, lots, landmarks, sites, houseBlocks:Set, seed, N_CELLS, distToRiver, riverHalf, roadClass(i)->'arterial'|'avenue'|'street',
 *      frontage?(block, side)->{type} (roadQuery.frontage; preferred over roadClass when given: per-road class, no grid index),
 *        m2PerPerson, target (6..8) }
 * Mutates ctx.lots / ctx.blocks (lots of the chosen blocks are replaced, ids stay dense) and returns compounds[].
 */
export function planCompounds(ctx) {
  const { blocks, lots, landmarks, sites, houseBlocks, seed, N_CELLS, m2PerPerson } = ctx;
  const target = ctx.target || 7;
  const cell = (i, j) => (i < 0 || j < 0 || i >= N_CELLS || j >= N_CELLS ? null : blocks[j * N_CELLS + i]);
  const used = new Set();
  const stations = sites.filter(s => s.lineIds.includes('M1') || s.lineIds.length > 1)
    .map(s => ({ x: s.S.x, z: s.S.z, metro: s.lineIds.includes('M1'), key: s.key }));

  const eligible = (b) => b && !used.has(b.id) && (b.zone === 'resLow' || b.zone === 'resHigh') && b.landmark == null && !b.stationDir
    && !houseBlocks.has(b.id) && b.w >= 90 && b.d >= 90 && b.lots.length > 0
    && ctx.distToRiver(b.cx, b.cz) > ctx.riverHalf + 80
    && b.lots.every(id => lots[id].landmarkId === null && lots[id].use !== 'house');
  const dist = (b, s) => Math.hypot(b.cx - s.x, b.cz - s.z);

  // ---- choose blocks: metro stations first, one compound per station, spread >= 300 m apart ----
  const order = stations.slice().sort((a, b) => (b.metro - a.metro) || (hash2(a.x, a.z, seed + 71) - hash2(b.x, b.z, seed + 71)));
  const picks = [];
  const farFrom = (b, gap) => picks.every(p => Math.hypot(p.b.cx - b.cx, p.b.cz - b.cz) >= gap);
  for (const gap of [330, 240, 160]) {
    for (const s of order) {
      if (picks.length >= target) break;
      if (picks.some(p => p.s === s)) continue;
      const cands = blocks.filter(b => eligible(b) && dist(b, s) <= 300 && farFrom(b, gap))
        .sort((a, b) => (dist(a, s) + (a.zone === 'resLow' ? 0 : 40)) - (dist(b, s) + (b.zone === 'resLow' ? 0 : 40)));
      if (!cands.length) continue;
      const b = cands[0];
      used.add(b.id);
      picks.push({ b, s, second: null });
    }
    if (picks.length >= target) break;
  }
  // second block for about half of them (adjacent, still within 330 m of the station)
  picks.forEach((p, k) => {
    if (k % 2 !== 1 && !(k === 0 && picks.length > 5)) return;
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => cell(p.b.i + di, p.b.j + dj))
      .filter(b => eligible(b) && dist(b, p.s) <= 330).sort((a, b) => dist(a, p.s) - dist(b, p.s))[0];
    if (nb) { used.add(nb.id); p.second = nb; }
  });

  // ---- layout ----
  const clsRank = { arterial: 3, avenue: 2, street: 1 };
  const sideInfo = (b, s) => ['north', 'south', 'west', 'east'].map(side => {
    const line = side === 'west' ? b.i : side === 'east' ? b.i + 1 : side === 'north' ? b.j : b.j + 1;
    const v = SIDE_VEC[side];
    const toward = (s.x - b.cx) * v[0] + (s.z - b.cz) * v[1];
    return { side, score: clsRank[ctx.frontage ? ctx.frontage(b, side).type : ctx.roadClass(line)] * 100 + Math.max(-60, Math.min(60, toward)) * 0.5 };
  }).sort((a, b) => b.score - a.score);

  const compounds = [];
  const newLots = [];
  const removeBlocks = new Set();
  picks.forEach((p, k) => {
    const id = k + 1;
    const h = (n) => hash2(p.b.i, p.b.j, seed + n);
    const blocksOf = [p.b, ...(p.second ? [p.second] : [])];
    const side = sideInfo(p.b, p.s)[0].side;
    const baseVac = 0.09 + 0.05 * h(5);               // 9 - 14 %
    const ni = (k * 5 + Math.floor(h(3) * 12)) % NAMES.length, ti = Math.floor(h(4) * TYPES.length);
    const cNames = N(NAMES[ni] + TYPES[ti], `${NAMES_EN[ni]} ${TYPES_EN[ti]}`, NAMES[ni] + TYPES[ti]);
    const comp = {
      id, names: cNames, name: pickName(cNames),
      blockIds: blocksOf.map(b => b.id), lotIds: [], towers: [], greenery: [], bikes: [],
      stationId: null, stationKey: p.s.key, metro: p.s.metro, frontage: side,
    };
    // towers per block: single block -> 3-4; two blocks -> 6 (4 + 2)
    blocksOf.forEach((b, bi) => {
      const lay = layoutBlock(b, side, bi === 0, bi === 0 ? (p.second ? 4 : 3 + (h(6) < 0.5 ? 1 : 0)) : 2, (n) => hash2(b.i, b.j, seed + n));
      for (const t of lay.towers) {
        const vac = Math.min(0.15, Math.max(0.08, baseVac + (hash2(t.x | 0, t.z | 0, seed + 8) - 0.5) * 0.02));
        comp.towers.push({ ...t, vacancy: +vac.toFixed(3), blockId: b.id });
      }
      comp.greenery.push(...lay.greenery);
      comp.bikes.push(...lay.bikes);
      if (bi === 0) { comp.podium = lay.podium; comp.gate = lay.gate; comp.play = lay.play; }
      else comp.annexPlay = lay.play;
    });
    // lots (one per block) + residents
    blocksOf.forEach((b, bi) => {
      const ts = comp.towers.filter(t => t.blockId === b.id);
      const floors = Math.max(...ts.map(t => t.floors));
      const lot = { id: -1, blockId: b.id, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, x: b.cx, z: b.cz, w: b.w, d: b.d,
        use: 'compound', floors, height: +(floors * COMPOUND_FLOOR_H).toFixed(1), seed: Math.floor(hash2(b.i, b.j, seed + 9) * 1e9),
        frontage: side, landmarkId: null, compoundId: id, towerCount: ts.length };
      if (bi === 0) lot.shopUnits = comp.podium.shops;
      newLots.push(lot); removeBlocks.add(b.id);
      comp._lots = (comp._lots || []).concat(lot);
      for (const t of ts) t._lot = lot;
    });
    for (const t of comp.towers) {
      t.residents = Math.round(t.w * t.d * t.floors * 0.8 / m2PerPerson * (1 - t.vacancy));
      t.units = Math.max(2, Math.round((t.kind === 'point' ? 4 : 3) * t.floors));
    }
    const units = comp.towers.reduce((s, t) => s + t.units, 0);
    comp.vacancy = +(comp.towers.reduce((s, t) => s + t.vacancy * t.units, 0) / units).toFixed(3);
    comp.residents = comp.towers.reduce((s, t) => s + t.residents, 0);
    comp.parking = { underground: true, levels: 2, spaces: Math.round(comp.residents * 0.45) };
    const xs = blocksOf.flatMap(b => [b.minX, b.maxX]), zs = blocksOf.flatMap(b => [b.minZ, b.maxZ]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    Object.assign(comp, { x: +((x0 + x1) / 2).toFixed(1), z: +((z0 + z1) / 2).toFixed(1), w: +(x1 - x0).toFixed(1), d: +(z1 - z0).toFixed(1) });
    compounds.push(comp);
  });

  // ---- swap the lots (ids stay dense; blocks / landmarks follow) ----
  const keep = lots.filter(l => !removeBlocks.has(l.blockId));
  const all = keep.concat(newLots);
  const remap = new Map();
  lots.forEach(l => { if (!removeBlocks.has(l.blockId)) remap.set(l.id, null); });
  all.forEach((l, i) => { if (remap.has(l.id)) remap.set(l.id, i); });
  for (const lm of landmarks) if (lm.lotId != null) lm.lotId = remap.get(lm.lotId) ?? lm.lotId;
  for (const b of blocks) b.lots = [];
  all.forEach((l, i) => { l.id = i; blocks[l.blockId].lots.push(i); });
  lots.length = 0; lots.push(...all);
  for (const c of compounds) {
    c.lotIds = c._lots.map(l => l.id); delete c._lots;
    for (const t of c.towers) { t.lotId = t._lot.id; delete t._lot; }
    for (const bid of c.blockIds) { blocks[bid].compoundId = c.id; blocks[bid].zone = 'resHigh'; }
  }
  return compounds;
}

/** one block: podium + gate (primary only), towers, greenery, play area, bikes (world coordinates) */
function layoutBlock(b, side, primary, nTowers, h) {
  const horiz = side === 'north' || side === 'south';
  const W = horiz ? b.w : b.d, D = horiz ? b.d : b.w;
  const s = Math.max(0.78, Math.min(1, W / 98, D / 98));
  // local (u, v) -> world centre
  const at = (u, v) => side === 'south' ? [b.cx + u, b.maxZ - v] : side === 'north' ? [b.cx + u, b.minZ + v]
    : side === 'west' ? [b.minX + v, b.cz + u] : [b.maxX - v, b.cz + u];
  const rect = (u, v, wu, wv) => { const [x, z] = at(u, v); return { x: +x.toFixed(1), z: +z.toFixed(1), w: +(horiz ? wu : wv).toFixed(1), d: +(horiz ? wv : wu).toFixed(1) }; };
  const faceOf = (u, v) => { // cardinal direction from (u,v) towards the block centre line
    const du = -u, dv = D / 2 - v;
    const [cx, cz] = at(0, D / 2), [px, pz] = at(u, v);
    void du; void dv;
    const dx = cx - px, dz = cz - pz;
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : (dz > 0 ? 'south' : 'north');
  };
  const towers = [];
  const P = 33 * s, SL = 17 * s, SLL = 40 * s;
  const e = 4;
  const back = D - e - P / 2, mid = 40 * s + (D - 98 * s) * 0.3;
  const slots = [
    { kind: 'point', u: -W / 4, v: back, wu: P, wv: P },
    { kind: 'point', u: W / 4, v: back, wu: P, wv: P },
    { kind: 'slab', u: -(W / 2 - e - SL / 2), v: mid, wu: SL, wv: SLL },
    { kind: 'slab', u: W / 2 - e - SL / 2, v: mid, wu: SL, wv: SLL },
  ];
  // choose which slots to build: 2 -> the two points; 3 -> + one slab (away from the gate); 4 -> all
  const gateSide = primary ? 1 : 0; // gate sits at +u: keep the +u slab lower-numbered last
  let chosen;
  if (nTowers <= 2) chosen = [0, 1];
  else if (nTowers === 3) chosen = [0, 1, h(21) < 0.5 ? 2 : 3];
  else chosen = [0, 1, 2, 3];
  void gateSide;
  chosen.forEach((q, n) => {
    const sl = slots[q], hh = h(30 + q * 3 + n);
    const floors = sl.kind === 'point' ? 24 + Math.floor(hh * 10) : 18 + Math.floor(hh * 13);
    const r = rect(sl.u, sl.v, sl.wu, sl.wv);
    towers.push({ ...r, floors: Math.min(33, floors), kind: sl.kind, facing: faceOf(sl.u, sl.v) });
  });
  const greenery = [rect(0, D * 0.46, Math.max(20, W - 2 * (e + SL) - 8), Math.max(24, (mid + SLL / 2) - 22 * s)),
    rect(0, D - 2, W - 12, 3)];
  const play = rect(-4 * s, D * 0.46, 18 * s, 14 * s);
  let podium = null, gate = null;
  const bikes = [];
  if (primary) {
    const pw = W - 28 * s, pu = -W / 2 + 4 + pw / 2;
    podium = { ...rect(pu, 2 + 7 * s, pw, 14 * s), floors: 2, facing: side };
    podium.shops = Math.max(6, Math.min(14, Math.round(pw / 6)));
    const gu = W / 2 - 12 * s;
    const [gx, gz] = at(gu, 0);
    gate = { x: +gx.toFixed(1), z: +gz.toFixed(1), facing: side, w: 8 };
    bikes.push(rect(gu - 8 * s, 8 * s, 10 * s, 3), rect(gu + 6 * s, 8 * s, 6 * s, 3));
  } else bikes.push(rect(W / 2 - 14, D - 14, 10, 3));
  return { towers, greenery, play, podium, gate, bikes };
}
