// =====================================================================
//  Plan relocation: the school, kindergarten, East Town coach station and one mixed lot move to the four blocks two columns east of
//  the lifestyle district 三里屯 (drawn by src/districts/me/sanlitun/), which fills eight blocks: the four they leave and the four north of them.
//  Pure data, no random numbers. Records are mutated in place and EVERY lot / landmark id is kept, because
//  facilities.js and doors.js hash on them. Runs before doors, transit, facilities, districts and stats.
// =====================================================================
import { N, pick as pickName } from '../core/i18n.js';
import { hash2 } from '../core/rng.js';

/** shared facing of a block-scale landmark that has none of its own */
export const blockFacing = (lm, seed) => ['south', 'east', 'north', 'west'][Math.floor(hash2(lm.id, lm.blockId, seed) * 4) % 4];

// source block -> destination block (two blocks north and two east); what stood on the destination is overwritten
const MOVES = [[474, 412], [475, 413], [506, 444], [507, 445]];
// blocks north of the sources that the district takes over as well
const CLEARED = [410, 411, 442, 443];
// district blocks: how many district lots each one gets (split at mid width) and the side they face
const SLOTS = [[474, 1, 'north'], [475, 1, 'north'], [506, 2, 'south'], [507, 1, 'south'], [410, 1, 'north'], [411, 1, 'north'], [442, 1, 'south'], [443, 1, 'south']];
/** streets that become walking space of the district (read by riverRoads.js): everything inside its two compounds of four blocks. The street
 *  z = -240 between them and all outer streets stay open */
export const CLOSED_STREETS = [{ x0: 1320, x1: 1320, z0: -240, z1: 0 }, { x0: 1200, x1: 1440, z0: -120, z1: -120 }, { x0: 1320, x1: 1320, z0: -480, z1: -240 }, { x0: 1200, x1: 1440, z0: -360, z1: -360 }];
const HOME = 506;                       // the district landmark's blockId
const PLAZA = { x: 1342.8, z: -98.4 };    // map position of the district: its fountain plaza

const rectOf = (r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ });
const sized = (minX, maxX, minZ, maxZ) => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ, minX, maxX, minZ, maxZ });

/**
 * Returns { moves, district, ghosts }, or null (nothing touched) when the city is not laid out as expected (other seed / options).
 * ghosts: Map lotId -> copy of each overwritten lot (.heir = the moved shop building's lot id), so generateDoors can keep the city-wide shop sequences unchanged.
 */
export function relocatePlan({ blocks, lots, landmarks, stations, seed }) {
  const src = MOVES.map(([from]) => blocks[from]), dst = MOVES.map(([, to]) => blocks[to]), cleared = CLEARED.map(id => blocks[id]);
  if (src.some(b => !b) || dst.some(b => !b) || cleared.some(b => !b)) return null;
  const lmOf = (b) => (b.landmark != null ? landmarks[b.landmark] : null);
  const only = (b) => (b.lots.length === 1 ? lots[b.lots[0]] : null);
  const [junior, kinder, coach] = src.map(lmOf);
  const expected = junior?.type === 'schoolJunior' && kinder?.type === 'schoolElementary'
    && coach?.type === 'trainStation' && coach.stationId === 'east' && coach.role === 'coach'
    && [0, 1, 2].every(i => only(src[i])?.landmarkId === src[i].landmark)
    && lmOf(src[3]) === null && only(src[3])?.use === 'mixed';
  const doomed = [...cleared, ...dst].flatMap(b => b.lots.map(id => lots[id]));
  const storeLot = doomed.find(l => l.use === 'convenienceStore');
  if (!expected || doomed.length !== SLOTS.reduce((s, q) => s + q[1], 0) || !storeLot || storeLot.landmarkId == null
    || doomed.some(l => l.compoundId || (l.landmarkId != null && l !== storeLot))
    || [...cleared, ...dst].some(b => b.landmark != null && b.landmark !== storeLot.landmarkId)) return null;

  const zones = src.map(b => b.zone);
  const moved = src.map(b => ({ lot: lots[b.lots[0]], lm: lmOf(b) }));
  const ghosts = new Map(doomed.map(l => [l.id, { ...l }]));
  ghosts.heir = moved.find(q => !q.lm).lot.id;           // the mixed building keeps the parcel point it took over (facilities.js)

  // ---- move the four source lots (and their landmarks) ----
  moved.forEach(({ lot, lm }, k) => {
    const from = src[k], to = dst[k];
    if (lm) {
      if (!lm.faces) lm.faces = blockFacing(lm, seed);   // from the OLD block id, so the building keeps its facing
      const r = sized(to.minX, to.maxX, to.minZ, to.maxZ);
      Object.assign(lot, r, { blockId: to.id });
      Object.assign(lm, r, { blockId: to.id });
      lm.lotId = lot.id;
      for (const st of stations) if (st.id === lm.stationId) st.blockId = to.id;
    } else {
      // same size, same frontage side, flush with the same block edge, same position along it
      const w = Math.min(lot.w, to.w), d = Math.min(lot.d, to.d), side = lot.frontage;
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const minX = side === 'west' ? to.minX : side === 'east' ? to.maxX - w : clamp(lot.minX, to.minX, to.maxX - w);
      const minZ = side === 'north' ? to.minZ : side === 'south' ? to.maxZ - d : clamp(to.minZ + lot.minZ - from.minZ, to.minZ, to.maxZ - d);
      Object.assign(lot, sized(minX, minX + w, minZ, minZ + d), { blockId: to.id });
    }
    to.zone = zones[k]; to.landmark = lm ? lm.id : null; to.lots = [lot.id];
  });

  // ---- the overwritten lots tile the district's blocks; the store's landmark record becomes the district's ----
  const lm = landmarks[storeLot.landmarkId];
  const free = doomed.slice();
  const home = [];
  for (const [bid, n, frontage] of SLOTS) {
    const b = blocks[bid];
    b.lots = [];
    for (let i = 0; i < n; i++) {
      const lot = free.shift(), { id, seed: lotSeed } = lot;
      for (const key of Object.keys(lot)) delete lot[key];
      Object.assign(lot, { id, blockId: bid }, sized(b.minX + (b.w * i) / n, b.minX + (b.w * (i + 1)) / n, b.minZ, b.maxZ),
        { use: 'lifestyleCenter', floors: 0, height: 0, seed: lotSeed, frontage, landmarkId: lm.id, tier: 'high' });
      b.lots.push(id);
      if (bid === HOME) home.push(id);
    }
    b.zone = 'commercial'; b.landmark = lm.id;
  }
  const all = SLOTS.map(([bid]) => blocks[bid]);
  const bounds = rectOf({ minX: Math.min(...all.map(b => b.minX)), maxX: Math.max(...all.map(b => b.maxX)),
    minZ: Math.min(...all.map(b => b.minZ)), maxZ: Math.max(...all.map(b => b.maxZ)) });
  const names = N('三里屯', 'Sanlitun', '三里屯');
  delete lm.frontage;
  Object.assign(lm, { type: 'lifestyleCenter', names, name: pickName(names), scale: 'district', blockId: HOME, blockIds: SLOTS.map(q => q[0]),
    lotId: home[0], ...PLAZA, w: bounds.maxX - bounds.minX, d: bounds.maxZ - bounds.minZ, ...bounds, faces: 'south' });

  return { moves: MOVES.map(([from, to]) => ({ from, to })), district: lm.id, ghosts };
}
