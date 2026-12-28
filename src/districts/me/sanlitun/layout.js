// 三里屯 masterplan (pure data, world metres; +X east, -Z north). Four blocks around the crossing (1320, -120), whose two streets stay
// open to traffic: SW + SE = colourful south zone, NW + NE = dark-glass north zone. Everything the builders draw comes from here, so
// alley widths, deck heights and crossings can be checked without a browser (scripts/sanlitunCheck.mjs).

export const GROUND = 0.18;           // paving level (flush with the sidewalks around the blocks)
export const L2 = 5.7, L3 = 10.7;     // walkable deck / third-floor level. Deck underside 5.2 m: clear of every vehicle
export const DECK_T = 0.5, FLOOR_H = 5;
export const STREETS = { x: 1320, z: -120, half: 6 };

/** the four blocks (plan block ids) */
export const BLOCKS = { 474: 'northWest', 475: 'northEast', 506: 'southWest', 507: 'southEast' };

const P = (id, zone, x0, x1, z0, z1, floors, skin, extra = {}) => ({ id, zone, x0, x1, z0, z1, floors, h: L2 + (floors - 1) * FLOOR_H + 0.6, skin, ...extra });

// skin: lime | amber | coral | white | charcoal (south, pixel panels) ; darkBronze | darkTimber (north) ; cube | diamond (landmarks)
export const PAVILIONS = [
  // ---- SW: plaza block ----
  P('S1', 'S', 1213, 1236, -112, -90, 3, 'lime'), P('S2', 'S', 1242, 1262, -112, -90, 3, 'white'),
  P('S3', 'S', 1268, 1288, -112, -90, 4, 'coral'), P('S4', 'S', 1294, 1312, -112, -90, 3, 'charcoal'),
  P('S5', 'S', 1213, 1233, -82, -50, 3, 'amber'), P('S6', 'S', 1213, 1236, -44, -18, 4, 'coral'),
  P('S7', 'S', 1242, 1258, -36, -18, 3, 'white'), P('S8', 'S', 1274, 1290, -36, -18, 3, 'lime'),
  P('S9', 'S', 1296, 1312, -44, -18, 4, 'charcoal'),
  P('CUBE', 'S', 1290, 1312, -78, -52, 2, 'cube', { enter: 'west' }),
  // ---- SE: café court block ----
  P('T1', 'S', 1328, 1350, -112, -90, 3, 'amber'), P('T2', 'S', 1356, 1378, -112, -90, 4, 'lime'),
  P('T3', 'S', 1384, 1422, -112, -90, 3, 'white'), P('T5', 'S', 1328, 1348, -80, -50, 3, 'coral'),
  P('T6', 'S', 1328, 1350, -44, -18, 4, 'charcoal'), P('T7', 'S', 1357, 1380, -42, -18, 3, 'amber'),
  P('T8', 'S', 1387, 1422, -44, -18, 3, 'lime'), P('T9', 'S', 1398, 1422, -82, -51, 3, 'coral'),
  // ---- NW: water court block ----
  P('N1', 'N', 1213, 1238, -227, -196, 3, 'darkBronze'), P('N2', 'N', 1244, 1282, -227, -206, 2, 'darkTimber'),
  P('N3', 'N', 1288, 1312, -227, -194, 3, 'darkBronze'), P('N4', 'N', 1213, 1236, -188, -162, 2, 'darkTimber'),
  P('N8', 'N', 1290, 1312, -188, -162, 2, 'darkTimber'), P('N5', 'N', 1213, 1236, -154, -128, 3, 'darkBronze'),
  P('N6', 'N', 1242, 1262, -150, -128, 2, 'darkTimber'), P('N7', 'N', 1268, 1288, -150, -128, 2, 'darkBronze'),
  P('N9', 'N', 1294, 1312, -154, -128, 3, 'darkTimber'),
  // ---- NE: diamond court block ----
  P('M1', 'N', 1328, 1350, -227, -200, 3, 'darkTimber'), P('M2', 'N', 1356, 1392, -227, -206, 2, 'darkBronze'),
  P('M3', 'N', 1398, 1422, -227, -200, 3, 'darkTimber'), P('M4', 'N', 1328, 1346, -192, -162, 2, 'darkBronze'),
  P('M8', 'N', 1402, 1422, -192, -162, 2, 'darkBronze'), P('M5', 'N', 1328, 1350, -154, -128, 3, 'darkBronze'),
  P('M6', 'N', 1356, 1378, -150, -128, 2, 'darkTimber'), P('M7', 'N', 1384, 1422, -154, -128, 3, 'darkBronze'),
  P('DIAMOND', 'N', 1363, 1389, -194, -168, 3, 'diamond', { enter: 'south' }),
];

/** walkable second-floor ring: x0,x1,z0,z1 at y = L2. Two crossings over each street; no column may stand on a street. */
export const DECKS = [
  { id: 'south', x0: 1242, x1: 1398, z0: -90, z1: -87 },
  { id: 'west', x0: 1263.3, x1: 1266.7, z0: -156.4, z1: -90 },
  { id: 'east', x0: 1351.3, x1: 1354.7, z0: -156.4, z1: -90 },
  { id: 'north', x0: 1263.3, x1: 1354.7, z0: -159.6, z1: -156.4 },
];
/** stairs GROUND -> L2. from/to = centre line at foot / head, w = clear width; landing joins the deck. */
export const STAIRS = [
  { id: 'plaza', from: [1250, -85.6], to: [1259.6, -85.6], w: 2.8, landing: { x0: 1259.6, x1: 1262.4, z0: -87, z1: -84.2 } },
  { id: 'cafe', from: [1366, -85.6], to: [1375.6, -85.6], w: 2.8, landing: { x0: 1375.6, x1: 1378.4, z0: -87, z1: -84.2 } },
  { id: 'water', from: [1265, -169.2], to: [1265, -159.6], w: 3.4 },
  { id: 'diamond', from: [1353, -169.2], to: [1353, -159.6], w: 3.4 },
];
/** enclosed glass links between pavilions at L3 (seen, not walked) */
export const LINKS = [
  { x0: 1262, x1: 1268, z0: -104, z1: -100 }, { x0: 1350, x1: 1356, z0: -104, z1: -100 }, { x0: 1236, x1: 1242, z0: -32, z1: -28 },
  { x0: 1290, x1: 1296, z0: -32, z1: -28 }, { x0: 1350, x1: 1357, z0: -34, z1: -30 },
];

export const PLAZA = { x0: 1238, x1: 1288, z0: -84, z1: -40 };
/** stepped seating on the plaza's west side, tiers rise to the west; aisles are half-height steps for walking */
export const AMPHI = { x0: 1238, x1: 1246, z0: -78, z1: -50, tiers: 5, rise: 0.4, aisles: [-71, -57], aisleW: 1.8 };
export const FOUNTAIN = { x: 1267, z: -62, w: 18, d: 13 };
export const GATE = { x: 1266, z: -20, w: 15, h: 9 };         // main archway "三里屯", arterial (south) side
export const MONUMENT = { x: 1266, z: -46.5 };                // low name stone "三里屯太古里" facing south
export const CAFE_COURT = { x0: 1353, x1: 1394, z0: -82, z1: -47 };
export const WATER_COURT = { x0: 1244, x1: 1284, z0: -202, z1: -172 };
export const DIAMOND_COURT = { x0: 1352, x1: 1398, z0: -202, z1: -160 };
