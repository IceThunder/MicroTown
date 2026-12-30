// Totems at the spots of layout.TOTEMS: up to four destinations each on both sides, with arrows computed for the reader of that side;
// the totems south of the street add a last line "stairs, L2" pointing to the nearest stair or up escalator. Small signs stand or hang
// at the ends of the south zone's flights (floor L1..L3, building numbers, pictograms of the 4F lounge and court; B1 where a way
// down is near). Levels and pictograms are drawn from bars, so they read the same in every language.
import { TOTEMS, STAIRS, LG_PORTALS, S8_CORE, DESTINATIONS, FOUNTAIN, S7_STEPS, WEST_PLAZA, CROSS_STREET, WEST_LANE, SOUTH_AXIS, GROUND, L2, L3 } from './layout.js';
import { C, ebox, equad } from './geo.js';
import { destSign, arrowSign, guideSign, numberSign } from './signs.js';

// destination -> point to aim at (straight out to the street for the three street names)
const at = (id) => { const d = DESTINATIONS.find((q) => q.id === id); return () => [d.x, d.z]; };
const TARGET = { fountain: at('fountain'), s7: () => [S7_STEPS.x0 + 1, FOUNTAIN.z], n1: at('emerald'), court: at('court'), diamond: at('diamond'),
  west: () => [(WEST_PLAZA.x0 + WEST_PLAZA.x1) / 2, (WEST_PLAZA.z0 + WEST_PLAZA.z1) / 2], fashion: at('fashion'),
  gongti: ([x]) => [x, -2], road: ([, z]) => [1442, z], north: ([x]) => [x, CROSS_STREET.z] };
// one list per spot of layout.TOTEMS
const PICK = [['fountain', 's7', 'gongti', 'road'], ['fountain', 's7', 'n1', 'court'], ['n1', 'court', 'diamond', 'fountain'], ['n1', 'court', 'diamond', 'fountain'], ['court', 'diamond', 'north', 'fashion'],
  ['west', 'fashion', 'fountain', 'court'], ['fashion', 'court', 'west', 'fountain'], ['fashion', 'court', 'diamond', 'west'], ['west', 'fountain', 'gongti', 's7'], ['fountain', 's7', 'road', 'gongti'], ['court', 'diamond', 'north', 'n1']];
// where the straight line would lead into a wall or the wrong way: totem index -> first turn of the walk
// ('stair' = the last line)
const VIA = {
  0: { fountain: [1381, -29], s7: [1381, -29], stair: [1381, -29] },   // in by the promenade
  2: { fountain: [SOUTH_AXIS - 2, -80] },                               // down the spine
  5: { fountain: [1282, -80], stair: [1282, -80], court: [WEST_LANE, -120] },   // to the lane south of S7, or north by 三里屯西街
  8: { fountain: [WEST_LANE, -24], s7: [WEST_LANE, -24] },              // out to 三里屯西街, not into the west mall
  9: { fountain: [1372, -78.4], s7: [1372, -78.4], stair: [1389, -80] },   // west through the covered way
};
// where the closest stair is not the one to take: totem index -> stair id
const STAIR_AT = { 0: 's11Up', 5: 's7' };
const inSouth = ([x, z]) => z > CROSS_STREET.z && x > WEST_LANE;
/** way up for totem i of the south zone (nearest foot unless STAIR_AT says otherwise), aimed at its middle; else null */
function stairNear(i, [x, z]) {
  if (z < CROSS_STREET.z) return null;
  let best = null, bd = Infinity;
  for (const t of STAIRS) {
    if (t.from[1] < CROSS_STREET.z || t.y0 !== undefined || t.escalator === 'down' || (STAIR_AT[i] && t.id !== STAIR_AT[i])) continue;
    const d = Math.hypot(t.from[0] - x, t.from[1] - z);
    if (d < bd) { bd = d; best = [(t.from[0] + t.to[0]) / 2, (t.from[1] + t.to[1]) / 2]; }
  }
  return best;
}
// pictograms as bars [x0, x1, y0, y1], x towards the reader's right: they read the same in every language
const STEPS = [[-0.2, -0.13, 0, 0.05], [-0.13, -0.06, 0, 0.095], [-0.06, 0.01, 0, 0.14]];
const PARASOL = [[0.18, 0.21, 0, 0.11], [0.09, 0.3, 0.085, 0.11], [0.12, 0.27, 0.11, 0.135], [0.165, 0.225, 0.135, 0.155]];
const FRONT = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };
const W = 1.2, H = 2.85;

/** 0 ahead, 1 right, 2 back, 3 left, for a reader looking against the normal (nx, nz) of the panel */
export function arrowDir(nx, nz, dx, dz) {
  const fx = -nx, fz = -nz, ahead = dx * fx + dz * fz, right = dx * -fz + dz * fx;
  return Math.abs(right) > Math.abs(ahead) ? (right > 0 ? 1 : 3) : ahead > 0 ? 0 : 2;
}

function bars(glow, e, u, list, y, d = 0.125) {
  for (const [a, b, lo, hi] of list) equad(glow, e, Math.min(u(a), u(b)), Math.max(u(a), u(b)), y + lo, y + hi, d, C(0xffffff, 0.9));
}
// level names on a 3 x 5 grid (rows from the top), and the pictograms of the two roof floors
const GLYPHS = { L: ['100', '100', '100', '100', '111'], B: ['110', '101', '110', '101', '110'], F: ['111', '100', '110', '100', '100'],
  1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'] };
const LEVEL = /^(L[123]|B1|4F)$/, CELL = 0.036;
const textBars = (text) => [...text].flatMap((ch, k) => GLYPHS[ch].flatMap((row, r) => [...row].flatMap((on, c) => {
  if (on !== '1') return [];
  const x = (k * 4 + c - (text.length * 4 - 1) / 2) * CELL, y = (4 - r) * CELL;
  return [[x, x + CELL, y, y + CELL]];
})));
const COURT = [[-0.17, 0.17, 0, 0.018], [-0.17, 0.17, 0.165, 0.183], [-0.17, -0.152, 0, 0.183], [0.152, 0.17, 0, 0.183], [-0.009, 0.009, 0, 0.183], [-0.05, 0.05, 0.07, 0.113]];
const LOUNGE = PARASOL.map(([a, b, lo, hi]) => [a - 0.195, b - 0.195, lo + 0.02, hi + 0.02]);
/** one item of a sign row, centred at v (towards the reader's right) */
function item(K, e, u, what, v, y) {
  const at = (w) => u(v + w);
  if (what === 'lounge') bars(K.glow, e, at, LOUNGE, y);
  else if (what === 'court') bars(K.glow, e, at, COURT, y);
  else if (what === 'lift') bars(K.glow, e, at, LIFT, y);
  else if (what === 'stairs') bars(K.glow, e, at, STEPS.map(([a, b, lo, hi]) => [a + 0.095, b + 0.095, lo + 0.02, hi + 0.02]), y);
  else if (LEVEL.test(what)) bars(K.glow, e, at, textBars(what), y);
  else numberSign(K.signs, e, u(v), y - 0.01, 0.21, what, 0.125, 0xffffff);
}
// a car between an up and a down triangle
const LIFT = [[-0.12, -0.1, 0.02, 0.18], [0.02, 0.04, 0.02, 0.18], [-0.1, 0.02, 0.02, 0.04], [-0.1, 0.02, 0.16, 0.18], [0.09, 0.11, 0.14, 0.17], [0.07, 0.13, 0.11, 0.14], [0.09, 0.11, 0.03, 0.06], [0.07, 0.13, 0.06, 0.09]];
const SLOT = 0.4;
// the flights of layout.STAIRS: foot and head [x, z], and a point d metres beyond them in the walking direction up (negative = before)
const flight = (id) => STAIRS.find((t) => t.id === id);
const along = (id, end, d = 0) => {
  const t = flight(id), l = Math.hypot(t.to[0] - t.from[0], t.to[1] - t.from[1]), p = end ? t.to : t.from;
  return [p[0] + (t.to[0] - t.from[0]) / l * d, p[1] + (t.to[1] - t.from[1]) / l * d];
};
const foot = (id, d) => along(id, 0, d), head = (id, d) => along(id, 1, d);
/** two posts `off` metres either side of v */
const pair = (v, off) => [v - off, v + off];
const portal = (id) => { const p = LG_PORTALS.find((q) => q.id === id); return [(p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2]; };
/** signs at the flights of the south zone, at their feet and heads (two of them also point to a way down to B1). at = middle of the board, y = the reader's floor,
 *  posts = the post centres along the board (else hung on rods from the floor above, ceil, or fixed to a wall), rows = [target [x, z], items] */
export const FLIGHT_SIGNS = (() => {
  const esc = flight('escUp').from[0], down = flight('escDown').from[0], footZ = flight('escUp').from[1], headZ = flight('escUp').to[1];
  const beside = down + 2.4, aside = down + 3.7, door = S8_CORE.door3;   // beside: clear of both escalator feet, east of them
  const between = (flight('northUp').from[1] + flight('north3').from[1]) / 2;
  return [
    // the stacked escalators between the wings of S8. At the foot: hung beside them, so that no flight is hidden
    { at: [beside, footZ - 0.3], y: GROUND, faces: 'north', ceil: L2 - 0.5, rows: [[head('escUp'), ['L2', 'S10']], [head('esc3'), ['L3', '4F', 'lounge']], [portal('piazza'), ['B1']]] },
    // head on L2: turn left (east), back north to the next flight
    { at: [esc + 1, headZ + 5.8], y: L2, faces: 'north', ceil: L3 - 0.5, rows: [[[esc + 30, headZ + 5.8], ['L3', '4F']], [[esc, headZ + 30], ['S10', 'L1']], [[esc - 30, headZ + 5.8], ['S9', 'S7']]] },
    // foot of the upper flight on L2, read by somebody coming back north along the walk
    { at: [aside, footZ - 1.2], y: L2, faces: 'south', both: true, ceil: L3 - 0.5, rows: [[foot('esc3'), ['L3']], [foot('esc3'), ['4F', 'lounge']]] },
    // head on L3: left to the lift and fire stair of the lounge
    { at: [esc + 7.3, headZ + 7.8], y: L3, faces: 'north', posts: pair(esc + 7.3, 1.12), rows: [[[esc + 30, headZ + 7.8], ['4F', 'lounge']], [[esc + 30, headZ + 7.8], ['lift', 'stairs']], [[down, footZ], ['L2']]] },
    // over the door of the stair and lift core
    { at: [door.x - 0.13, door.z], y: door.y, faces: 'west', wall: true, rows: [[[door.x + 8, door.z], ['lift', 'stairs', '4F']]] },
    // between S4 and S6
    { at: [foot('northUp', -0.9)[0], between], y: GROUND, faces: 'east', ceil: L2 - 0.5, rows: [[head('northUp'), ['L2', 'S4']], [head('north3'), ['S6', 'L3']], [portal('s4s6'), ['B1']]] },
    { at: [head('northUp', 2.8)[0], between], y: L2, faces: 'east', ceil: L3 - 0.5, rows: [[foot('north3'), ['L3']], [[head('northUp', 3)[0], between - 9], ['S4', 'S6']]] },
    { at: head('north3', 4.6), y: L3, faces: 'east', posts: pair(head('north3')[1], 1.08), rows: [[[head('north3', 4)[0], between - 9], ['S4']], [foot('north3'), ['L2']]] },
    // S11's north face and the court
    { at: foot('s11Up', -0.6), y: GROUND, faces: 'east', posts: pair(foot('s11Up')[1], 1.15), rows: [[head('s11Up'), ['L2', 'S11']], [head('s11Up'), ['4F', 'court']]] },
    { at: head('s11Up', 4.8), y: L2, faces: 'east', posts: pair(head('s11Up')[1], 1.02), rows: [[foot('s11Up3'), ['L3']], [foot('s11Up3'), ['4F', 'court']]] },
    { at: head('s11Up3', 3.8), y: L3, faces: 'east', posts: pair(head('s11Up3')[1], 0.95), rows: [[foot('courtStair'), ['4F', 'court']]] },
    // along S7 and S4C
    { at: foot('s7', -0.7), y: GROUND, faces: 'east', posts: pair(foot('s7')[1], 1.62), rows: [[head('s7'), ['L2', 'S7']], [head('s7'), ['S9']]] },
    { at: foot('east', -0.7), y: GROUND, faces: 'east', posts: pair(foot('east')[1], 1.42), rows: [[head('east'), ['L2', 'S4']], [head('east'), ['S2']]] },
  ];
})();
const ROW = 0.34, POST = 0.05, METAL = 0x1a1d22;
function flightSign(K, f) {
  const [x, z] = f.at, [nx, nz] = FRONT[f.faces], n = Math.max(...f.rows.map((r) => r[1].length)), w = 0.42 + n * SLOT;
  // the board's printed side(s): edge running to that reader's right, u = offset towards it
  const sides = (f.both ? [1, -1] : [1]).map((k) => {
    const fx = nx * k, fz = nz * k, e = { ax: x - fz * w / 2, az: z + fx * w / 2, tx: fz, tz: -fx, nx: fx, nz: fz, len: w };
    const sign = fx * e.tz - fz * e.tx < 0 ? 1 : -1;
    return { e, u: (v) => w / 2 + sign * v };
  });
  const y0 = f.y + (f.wall ? 2.5 : 2.3), y1 = y0 + f.rows.length * ROW + 0.08;
  const box = (cx, cz, hx, hz, a, b) => { K.solid.box(cx - hx, cx + hx, a, b, cz - hz, cz + hz, C(METAL)); K.col(cx - hx, cx + hx, cz - hz, cz + hz, a, b, 'prop'); };
  for (const { e } of sides) equad(K.glow, e, 0.03, w - 0.03, y1 - 0.045, y1 - 0.02, 0.115, C(0xffc978, 0.85));
  const hx = Math.abs(nz) * w / 2 + Math.abs(nx) * 0.11, hz = Math.abs(nx) * w / 2 + Math.abs(nz) * 0.11;
  K.solid.box(x - hx, x + hx, y0, y1, z - hz, z + hz, C(METAL), true);   // closed all round: it is seen from behind too
  K.col(x - hx, x + hx, z - hz, z + hz, y0, y1, 'prop');
  if (f.posts) for (const p of f.posts) {   // posts beside the flight; the board's beam reaches them
    const px = nz ? p : x, pz = nz ? z : p;
    box(px, pz, POST, POST, f.y, y1);
    K.solid.box(Math.min(px, x), Math.max(px, x) + (nz ? 0 : 0.04), y1 - 0.06, y1, Math.min(pz, z), Math.max(pz, z) + (nz ? 0.04 : 0), C(METAL));
  } else if (!f.wall) for (const s of [-1, 1]) box(x - nz * s * (w / 2 - 0.12), z + nx * s * (w / 2 - 0.12), 0.025, 0.025, y1, f.ceil);
  for (const { e, u } of sides) f.rows.forEach(([to, items], k) => {
    const y = y1 - 0.06 - (k + 1) * ROW + 0.08, dir = arrowDir(e.nx, e.nz, to[0] - x, to[1] - z);
    arrowSign(K.signs, e, u(-w / 2 + 0.2), y - 0.01, 0.21, dir, 0.125, 0xffd27a);
    items.forEach((what, i) => item(K, e, u, what, -w / 2 + 0.6 + i * SLOT, y));
  });
}

export function buildTotems(K) {
  const { glow, solid, signs, col, pool } = K;
  TOTEMS.forEach((t, i) => {
    const [x, z] = t.at, [nx, nz] = FRONT[t.faces];
    for (const s of [1, -1]) {
      const fx = nx * s, fz = nz * s, e = { ax: x - fz * W / 2, az: z + fx * W / 2, tx: fz, tz: -fx, nx: fx, nz: fz, len: W };
      ebox(solid, e, 0, W, GROUND, H, 0, 0.11, C(0x1a1d22), { sides: true });
      equad(glow, e, 0.06, W - 0.06, H - 0.1, H - 0.05, 0.115, C(0xffc978, 0.85));
      guideSign(signs, e, W / 2, H - 0.45, 0.34, 0.12, 0xf0d089);
      PICK[i % PICK.length].forEach((key, k) => {
        const [tx, tz] = VIA[i]?.[key] || TARGET[key](t.at), y = H - 0.84 - k * 0.43, dir = arrowDir(fx, fz, tx - x, tz - z);
        // the reader's left is +u or -u depending on the edge direction: e.t = reader's right
        const sign = fx * e.tz - fz * e.tx < 0 ? 1 : -1, u = (v) => W / 2 + sign * v;
        arrowSign(signs, e, u(-0.42), y + 0.01, 0.19, dir, 0.125, 0xffd27a);
        destSign(signs, e, u(0.1), y + 0.02, 0.122, key, 0.125, 0xffffff);
        equad(glow, e, 0.08, W - 0.08, y - 0.08, y - 0.065, 0.115, C(0x8fe4ff, 0.4));
      });
      const near = stairNear(i, t.at), stair = near && (VIA[i]?.stair || near);
      if (stair) {
        const sign = fx * e.tz - fz * e.tx < 0 ? 1 : -1, u = (v) => W / 2 + sign * v, y = H - 0.84 - 4 * 0.43;
        arrowSign(signs, e, u(-0.42), y + 0.01, 0.19, arrowDir(fx, fz, stair[0] - x, stair[1] - z), 0.125, 0xffd27a);
        bars(glow, e, u, STEPS, y + 0.035);
        if (inSouth(t.at)) bars(glow, e, (v) => u(0.22 + v), textBars('L2'), y + 0.02);
        else numberSign(signs, e, u(0.22), y + 0.02, 0.17, '2F', 0.125, 0xffffff);
      }
    }
    const hx = Math.abs(nz) * W / 2 + Math.abs(nx) * 0.12, hz = Math.abs(nx) * W / 2 + Math.abs(nz) * 0.12;
    col(x - hx, x + hx, z - hz, z + hz, GROUND, H, 'prop');
    glow.box(x - hx - 0.02, x + hx + 0.02, GROUND, GROUND + 0.07, z - hz - 0.02, z + hz + 0.02, C(0x8fe4ff, 0.6));
    pool(x + nx, z + nz, 2, 2, 0xfff0d8, 0.45);
  });
  FLIGHT_SIGNS.forEach((f) => flightSign(K, f));
}
