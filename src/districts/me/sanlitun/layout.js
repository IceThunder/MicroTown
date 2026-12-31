// 三里屯 masterplan v5 (pure data, world metres; +X east, -Z north): EIGHT city blocks in two car-free compounds, 213 x 213 m each.
//   South compound (blocks 474 475 506 507, z -229 .. -16)
//     SW  太古里西区     one large glass mall with an open plaza on its south side
//     SE  太古里南区     S1..S11, traced 1:1 from the official floor plans S-LG .. S-4/F: x = 1284 + 137.4 u, z = PLAN_Z0 + 179.6 v (u, v = share of the
//                       plans' width / height, no squeeze); a planted forecourt remains in the north, a tree-lined one along 工体北路
//   --- street z = -240, open to cars, zebra plazas and the skybridge ---
//   North compound (blocks 410 411 442 443, z -464 .. -251)
//     SW, W 3.3 潮街     fashion hub right above the south zone, indie pavilions, shaded lanes, pocket park
//     N, E 太古里北区    N1..N8: strictly orthogonal siheyuan; long N4 bar in the west, N5 / N6 bar along 三里屯路, pool and diamond side by side
// South arterial z = 0 = 工体北路, east street x = 1440 = 三里屯路. The streets inside both compounds are closed (CLOSED_STREETS in src/plan/relocate.js).
import { bounds, ribbon } from './poly.js';

export const GROUND = 0.18;           // paving level (flush with the sidewalks around the zones)
export const L2 = 5.7, L3 = 10.7, L4 = 15.7;     // walkable deck / third-floor level. Deck underside 5.2 m: clear of every vehicle
export const DECK_T = 0.5, FLOOR_H = 5;
export const AXIS = 1348;             // x of the north zone's spine: crossing, skybridge, north court
export const SOUTH_AXIS = 1334;       // x of the south zone's spine between S1 and S2 (the skybridge slants over the street from one to the other)
/** official plans -> world */
export const PLAN_Z0 = -208, PLAN_W = 137.4, PLAN_D = 179.6;
export const WEST_LANE = 1279;        // x of 三里屯西街 and its continuation 3.3 潮街
export const CROSS_STREET = { z: -240, half: 11 };   // no column may stand on it

/** plan block ids that belong to the district */
export const BLOCKS = { 410: 'north', 411: 'north', 442: 'north', 443: 'north', 474: 'south', 475: 'south', 506: 'south', 507: 'south' };
/** the two car-free pieces (paving, floor colliders, clearing of assets) */
export const PIECES = { south: { x0: 1211, x1: 1424, z0: -229, z1: -16 }, north: { x0: 1211, x1: 1424, z0: -464, z1: -251 } };
/** the four quarters W, S, F (3.3), N */
export const ZONES = {
  west: { x0: 1211, x1: WEST_LANE, z0: -229, z1: -16 }, south: { x0: WEST_LANE, x1: 1424, z0: -229, z1: -16 },
  fashion: { x0: 1211, x1: 1311, z0: -464, z1: -251 }, north: { x0: 1311, x1: 1424, z0: -464, z1: -251 },
};
export const ZONE_OF = { W: 'west', S: 'south', F: 'fashion', N: 'north' };

const V = (id, no, r, floors, skin, extra) => ({ id, no, zone: id[0], ...r, floors, h: L2 + (floors - 1) * FLOOR_H + 0.6, skin, ...extra });
const P = (id, x0, x1, z0, z1, floors, skin, extra = {}) => V(id, id.replace(/[A-Z]$/, ''), { x0, x1, z0, z1 }, floors, skin, extra);
/** angled volume: convex outline, clockwise seen from above (nw, ne, se, sw); x0..z1 = its bounding box */
const Q = (id, poly, floors, skin, extra = {}) => V(id, id.replace(/[A-Z]$/, ''), { poly, ...bounds(poly) }, floors, skin, extra);

// skin: lime | amber | coral | white | charcoal (pixel panels: south, 3.3 pavilions) ; darkBronze | darkTimber (north) ;
//       cube | tower | emerald | diamond | mall | hub (landmarks with their own builder)
export const PAVILIONS = [
  // ======== 太古里西区 ========
  P('W', 1213, 1271, -200, -76, 4, 'mall', { no: null }),
  // ======== 太古里南区 ======== (official numbers; letters = volumes of one building)
  P('S1', 1284, 1329, -208, -182.1, 4, 'amber'), P('S1X', 1287, 1306.5, -182.1, -176, 1, 'amber', { no: 'S1', one: 'S1', h: 5.2 }),   // S1X: low part, the walk S1 <-> S3 on its roof
  Q('S2A', [[1341.4, -208], [1405, -208], [1405, -187.5], [1338.5, -187.5]], 4, 'charcoal', { one: 'S2' }), Q('S2B', [[1405, -208], [1421.4, -208], [1421.4, -186.8], [1405, -184.2]], 3, 'charcoal', { one: 'S2' }),
  P('S3A', 1284, 1307.5, -172, -154.5, 4, 'coral', { one: 'S3' }), P('S3B', 1312.8, 1328, -172, -154.5, 3, 'coral', { one: 'S3' }),      // the passage between them holds a way down to B1
  Q('S4A', [[1336, -178.3], [1353.8, -180.3], [1353.8, -159.8], [1336.8, -159.8]], 4, 'lime', { one: 'S4' }), Q('S4B', [[1359.4, -173.7], [1398, -178.3], [1398.8, -166], [1388, -159.8], [1359.4, -159.8]], 4, 'lime', { one: 'S4' }),
  Q('S4C', [[1405.5, -178.5], [1421.4, -181], [1421.4, -162.8], [1405.5, -162.8]], 4, 'lime', { one: 'S4' }),
  Q('S5', [[1286, -147], [1299, -147.5], [1327.6, -139], [1327.6, -122.8], [1286, -122.8]], 4, 'charcoal'),           // slanted north-east front
  Q('S6A', [[1335.4, -153.2], [1353.7, -153.2], [1353.7, -122.8], [1339.2, -122.8]], 4, 'white', { one: 'S6' }), Q('S6B', [[1359.4, -138.5], [1386.4, -145], [1387, -125.5], [1373, -122.8], [1359.4, -122.8]], 4, 'white', { one: 'S6' }),
  Q('S6C', [[1392, -150], [1421.4, -155.9], [1421.4, -127.5], [1392, -125]], 4, 'white', { one: 'S6' }),
  P('S7', 1286, 1326, -117.6, -85.6, 2, 'cube', { enter: 'east' }),                                                  // ANCHOR: stone-and-glass flagship facing the piazza
  // S8 is ONE building of FOUR floors in two wings: the lobe on the piazza (S8W) and the wing on 三里屯路 (S8E), joined by a glass link at L3 / L4; the
  // escalators stand between them. S8P: ground-floor shops under the mezzanine. S8E's third floor ends at S8_L3_END, its fourth covers S8_TOP only
  Q('S8W', [[1359.6, -117], [1388.4, -120], [1388.4, -106], [1374.4, -102.7], [1362.2, -101.5]], 4, 'chevron', { one: 'S8' }),
  Q('S8E', [[1394.4, -120.5], [1418.4, -120.5], [1418.4, -82], [1400.2, -82], [1394.4, -106]], 4, 'chevron', { one: 'S8' }),
  Q('S8P', [[1418.4, -120.5], [1421.4, -120.5], [1421.4, -82], [1418.4, -82]], 1, 'chevronBase', { one: 'S8', h: 5.2 }),
  // S9: the long south wing of the piazza in three parts under one walk
  Q('S9A', [[1286, -74.6], [1318, -74.6], [1314.5, -58.5], [1300, -55.5], [1286, -55.5]], 3, 'amber', { one: 'S9' }), Q('S9B', [[1323, -74.6], [1333, -74.6], [1333, -60.3], [1324, -60.3]], 4, 'amber', { one: 'S9' }),
  Q('S9C', [[1339.6, -74.6], [1366.4, -74.6], [1373.8, -59.5], [1353.4, -58.4], [1338, -58.6]], 4, 'amber', { one: 'S9' }),
  // S10: FIVE-floor corner tower (nw, ne, e, se, sw: sw-se = blue face with the lettering, se-e orange face, e-ne street face) and the glass wedge S10W that leans
  // on it (common wall, no opening): walk-in, upper door from the L2 hub, stair inside, lower door to the promenade
  Q('S10W', [[1376.5, -74.6], [1394.5, -74.6], [1394.5, -60.9], [1385.5, -59.9]], 3, 'prism'),
  Q('S10', [[1394.5, -74.6], [1418.5, -74.6], [1418.8, -64], [1412, -40.2], [1394.5, -43.6]], 5, 'tower', { h: 26.5 }),
  // S11: the bar along 工体北路; the roof of S11C is the sports court (walkable, y = L4)
  Q('S11A', [[1284, -50.4], [1305, -47.3], [1305, -29.8], [1284, -31.9]], 3, 'white', { one: 'S11' }),
  Q('S11B', [[1312.6, -44], [1323, -50.3], [1331, -50.3], [1331, -28.4], [1312.6, -28.4]], 4, 'white', { one: 'S11' }),
  Q('S11C', [[1331, -50.3], [1375, -50.3], [1377.5, -28.4], [1331, -28.4]], 3, 'amber', { one: 'S11', h: L4 - 0.5 }),
  // ======== 太古里北区 ========
  P('N4', 1318, 1335, -424, -304, 3, 'darkBronze'),                                                              // west wing, one long bar
  P('N8', 1341, 1367, -461, -434, 3, 'darkTimber'), P('N7', 1372, 1398, -461, -434, 3, 'darkBronze'),           // north wing
  P('N6', 1404, 1422, -461, -399, 3, 'darkTimber'), P('N5', 1404, 1422, -392, -304, 3, 'darkBronze'),           // east wing on 三里屯路
  P('N2', 1327, 1341, -288, -258, 2, 'darkTimber'),                                                              // south-west corner café
  P('N1', 1358, 1404, -290, -258, 3, 'emerald'), P('N3', 1409, 1422, -290, -258, 3, 'darkBronze'),              // south-east gateway
  P('ATRIUM', 1371, 1399, -382, -354, 3, 'diamond', { no: null, zone: 'N', enter: 'west' }),
  // ======== 3.3 潮街 ========
  P('F33', 1213, 1268, -345, -275, 5, 'hub', { no: null }),
  P('F1', 1285, 1306, -290, -258, 3, 'white', { no: null }), P('F2', 1285, 1306, -330, -303, 2, 'coral', { no: null }), P('F3', 1285, 1306, -364, -335, 3, 'charcoal', { no: null }),
  P('F4', 1285, 1306, -402, -373, 3, 'amber', { no: null }), P('F5', 1285, 1306, -438, -411, 2, 'white', { no: null }),
  P('F6', 1213, 1238, -398, -362, 3, 'charcoal', { no: null }), P('F7', 1246, 1268, -398, -362, 2, 'coral', { no: null }),
];
/** volumes that touch on purpose */
export const ADJOIN = [['S1', 'S1X'], ['S2A', 'S2B'], ['S8E', 'S8P'], ['S10W', 'S10'], ['S11B', 'S11C']];
export const NUMBERS = [...new Set(PAVILIONS.map(p => p.no).filter(Boolean))];

/** walkable second floor (y = L2, plan S-2/F): rectangles here, slanting pieces in SLABS. into / on = the volume a deck enters / lies on */
export const DECKS = [
  { id: 'skybridge', x0: 1345.3, x1: 1350.3, z0: -296, z1: -254, bridge: true },       // north leg of the south <-> north bridge (its slanting part: SLABS sky*)
  { id: 'northWalk', x0: 1332, x1: 1404.6, z0: -187.5, z1: -184.3 },                    // south front of S2
  { id: 's1East', x0: 1329, x1: 1332, z0: -187.5, z1: -179 },
  { id: 's1South', x0: 1306.5, x1: 1329, z0: -182.1, z1: -179 },
  { id: 's1s3', x0: 1287, x1: 1306.5, z0: -182.1, z1: -172, on: 'S1X' },                // S1 <-> S3
  { id: 'eastSpine', x0: 1399.2, x1: 1404.6, z0: -184.3, z1: -156.6 },                  // between S4B and S4C
  { id: 's4South', x0: 1332, x1: 1399.2, z0: -159.8, z1: -156.6 },                      // south front of S4
  { id: 's3East', x0: 1328, x1: 1332, z0: -159.8, z1: -151.4 },
  { id: 's3South', x0: 1286, x1: 1328, z0: -154.5, z1: -151.4 },                        // south front of S3
  { id: 'northLand', x0: 1371, x1: 1377, z0: -156.6, z1: -147.6 },                      // head of the escalator between S4 and S6
  { id: 'midSpine', x0: 1387.2, x1: 1392, z0: -156.6, z1: -120 },                       // between S6B and S6C
  { id: 'westWalk', x0: 1283, x1: 1286, z0: -154.5, z1: -74.6 },                        // west front: S5, behind S7 (door to its mezzanine), S9
  { id: 'piazzaNorth', x0: 1286, x1: 1373, z0: -122.8, z1: -119.8 },                    // south front of S5 / S6
  { id: 's7South', x0: 1286, x1: 1301, z0: -85.6, z1: -78.6 },                          // head of the stair along S7
  { id: 's9Walk', x0: 1286, x1: 1366.4, z0: -78.6, z1: -74.6 },                         // S7 <-> S9, the south side of the piazza
  { id: 'promenadeBridge', x0: 1366.4, x1: 1389.1, z0: -78.6, z1: -74.6, span: true },  // S9 <-> S10W over the promenade: no columns, no stair
  { id: 'hub', x0: 1389.1, x1: 1399.8, z0: -83.2, z1: -74.6 },                          // head of the escalators between the wings of S8, S10W's upper door
  { id: 'escEdge', x0: 1388.4, x1: 1389.15, z0: -94.2, z1: -83.2, ledge: 'west' },      // edge beam west of the escalators: only carries the piazza balustrade, right beside them
  { id: 'coveredWay', x0: 1399.8, x1: 1418.4, z0: -82, z1: -74.6 },                     // S8 <-> S10: past S10's lobby door to the portal in SCREEN; the L3 terrace is its roof
  { id: 'mezzanine', x0: 1418.4, x1: 1421.4, z0: -120.3, z1: -74.8, on: 'S8P' },        // walk above the street shops
  { id: 's9s11', x0: 1318.4, x1: 1322.6, z0: -74.6, z1: -50.3 },                        // S9 <-> S11
  { id: 's11Walk', x0: 1322.6, x1: 1363, z0: -52.9, z1: -50.3 },                        // north front of S11
  { id: 's11Land', x0: 1359.4, x1: 1363, z0: -55.3, z1: -52.9 },
  { id: 'westTerrace', x0: 1271, x1: 1274, z0: -172.4, z1: -73 },
  { id: 'westPlaza', x0: 1230, x1: 1271, z0: -76, z1: -73 },
  { id: 'courtSouth', x0: 1341, x1: 1404, z0: -296, z1: -293 },
];
export const WEST_CURVE = { pts: [[1273.5, -91.6], [1277.4, -90.8], [1280.3, -88.2], [1281.9, -84.2], [1283.4, -80]], half: 1.5 };
export const SKY_CURVE = { pts: [[SOUTH_AXIS, -186], [SOUTH_AXIS, -228], [1347.8, -250], [1347.8, -254.1]], half: 2.5 };
/** further L2 floors with slanting edges (convex, flush with the decks). A balustrade stands on every edge of any floor where no floor, stair head or wall joins */
export const SLABS = [
  { id: 's6South', poly: [[1373, -122.8], [1387.2, -125.5], [1387.2, -122.4], [1373, -119.8]] },
  { id: 's8North', poly: [[1388.4, -120], [1394.4, -120], [1394.4, -106], [1388.4, -106]] }, { id: 's8Foot', poly: [[1388.4, -106], [1394.4, -106], [1397.2, -94.2], [1388.4, -94.2]] },   // between the wings of S8: foot of the L3 escalators
  { id: 's8East', poly: [[1393.2, -94.2], [1397.2, -94.2], [1399.9, -83.2], [1393.2, -83.2]] },                    // solid walk between the escalators and the shopfronts of S8E: way from the head back north
  { id: 'hubCorner', poly: [[1389.1, -83.2], [1389.1, -78.6], [1374.8, -78.6]], span: true },                       // slanted edge over the piazza (plan S-2/F)
  ...ribbon(SKY_CURVE.pts, SKY_CURVE.half).map((poly, i) => ({ id: 'sky' + i, poly, bridge: true })),               // S1 / S2 -> north zone, over the street
  ...ribbon(WEST_CURVE.pts, WEST_CURVE.half).map((poly, i) => ({ id: 'westCurve' + i, poly, bridge: true })),       // the curved white bridge west zone <-> south zone
];
/** walkable floors above L2 (convex; y = L3 or L4), all in the open. on = they lie on that volume */
export const UPPER = [
  // S8 / S10 escalator bay: the third floor repeats the second (hub, walk along S8E, floor between the wings)
  { id: 'l3Hub', y: L3, poly: [[1389.1, -83.2], [1399.8, -83.2], [1399.8, -74.6], [1389.1, -74.6]] },
  { id: 'l3HubCorner', y: L3, span: true, poly: [[1389.1, -83.2], [1389.1, -77.6], [1374.8, -77.6]] },
  { id: 'l3EscEdge', y: L3, ledge: 'west', poly: [[1388.4, -94.2], [1389.15, -94.2], [1389.15, -83.2], [1388.4, -83.2]] },
  { id: 'l3S8East', y: L3, poly: [[1393.2, -94.2], [1397.2, -94.2], [1399.9, -83.2], [1393.2, -83.2]] },
  { id: 'l3S8Foot', y: L3, poly: [[1388.4, -106], [1394.4, -106], [1397.2, -94.2], [1388.4, -94.2]] },
  { id: 'l3S8North', y: L3, poly: [[1388.4, -110], [1394.4, -110], [1394.4, -106], [1388.4, -106]] },               // up to the glass link; door of the stair and lift core
  { id: 'l3Way', y: L3, poly: [[1399.8, -82], [1418.4, -82], [1418.4, -74.6], [1399.8, -74.6]] },
  { id: 'l3Corner', y: L3, on: 'S8E', poly: [[1397.78, -92], [1418.4, -92], [1418.4, -82], [1400.2, -82]] },        // café terrace in front of S8E's third floor
  { id: 'l3S9', y: L3, poly: [[1339.6, -77.6], [1389.1, -77.6], [1389.1, -74.6], [1339.6, -74.6]] },                // S9's third-floor walk
  { id: 'l3North', y: L3, poly: [[1359.4, -159.8], [1388, -159.8], [1388, -157.2], [1359.4, -157.2]] },             // S4B's third-floor walk
  { id: 'l3NorthLand', y: L3, poly: [[1371, -157.2], [1377, -157.2], [1377, -147.6], [1371, -147.6]] },
  { id: 'l3S11', y: L3, poly: [[1345.4, -55.3], [1349.4, -55.3], [1349.4, -50.3], [1345.4, -50.3]] },
  { id: 'l4Lounge', y: L4, on: 'S8E', poly: [[1394.64, -105], [1412.5, -105], [1412.5, -92], [1397.78, -92]] },   // S8-40, the open roof lounge; reached from S8_CORE only
  { id: 'l3Core', y: L3, on: 'S8E', inside: 'S8_CORE', poly: [[1394.4, -109.8], [1397.6, -109.8], [1397.6, -105.4], [1394.56, -105.4]] },   // vestibule and landing of the stair core
  { id: 'l4CoreLand', y: L4, on: 'S8E', inside: 'S8_CORE', poly: [[1407.6, -108.6], [1411.6, -108.6], [1411.6, -105], [1407.6, -105]] },
  { id: 'l4Landing', y: L4, on: 'S8E', poly: [[1412.5, -97], [1418.4, -97], [1418.4, -92], [1412.5, -92]] },
  { id: 'l4CourtLand', y: L4, poly: [[1331, -52.7], [1335.6, -52.7], [1335.6, -50.3], [1331, -50.3]] },
  { id: 'l4Court', y: L4, on: 'S11C', poly: [[1331, -50.3], [1375, -50.3], [1377.5, -28.4], [1331, -28.4]] },     // S11-40, the sports court
];
/** all flights; from = foot at y0 (default GROUND), to = head at y1 (default L2), w = clear width */
export const STAIRS = [
  { id: 's7', from: [1312, -83.6], to: [1301, -83.6], w: 2.8 },                         // along S7's south wall
  { id: 'escUp', from: [1390.2, -94.2], to: [1390.2, -83.2], w: 1.9, escalator: 'up' },     // between the wings of S8, climbing south
  { id: 'escDown', from: [1392.2, -94.2], to: [1392.2, -83.2], w: 1.9, escalator: 'down' },
  { id: 'esc3', from: [1390.2, -94.2], to: [1390.2, -83.2], w: 1.9, escalator: 'up', y0: L2, y1: L3 },       // stacked on escUp / escDown, same axes: from the head
  { id: 'esc3Down', from: [1392.2, -94.2], to: [1392.2, -83.2], w: 1.9, escalator: 'down', y0: L2, y1: L3 },   // on L2 turn left, walk back north, climb south again
  { id: 's8Fire', from: [1397.6, -106.6], to: [1407.6, -106.6], w: 1.8, y0: L3, y1: L4, inside: 'S8E' },       // enclosed fire stair in S8_CORE
  { id: 'northUp', from: [1387.5, -152.4], to: [1377, -152.4], w: 1.9, escalator: 'up' },   // between S4 and S6, climbing west
  { id: 'north3', from: [1387.2, -149.6], to: [1377, -149.6], w: 1.9, escalator: 'up', y0: L2, y1: L3 },
  { id: 's11Up', from: [1373, -51.6], to: [1363, -51.6], w: 1.9, escalator: 'up' },         // S11's north face, climbing west
  { id: 's11Up3', from: [1359.4, -54.1], to: [1349.4, -54.1], w: 1.9, escalator: 'up', y0: L2, y1: L3 },
  { id: 'courtStair', from: [1345.4, -51.5], to: [1335.6, -51.5], w: 2, y0: L3, y1: L4 },
  { id: 'east', from: [1414.6, -161.2], to: [1404.6, -161.2], w: 2.6 },                 // along S4C, from 三里屯路
  { id: 'westLane', from: [1272.5, -183], to: [1272.5, -172.4], w: 2.6 },
  { id: 'westPlaza', from: [1238, -63], to: [1238, -73], w: 3.2 },
  { id: 'courtWest', from: [1331, -294.5], to: [1341, -294.5], w: 2.8 },
  { id: 'courtEast', from: [1414, -294.5], to: [1404, -294.5], w: 2.8 },
];
/** ways down to B1 (plan S-LG, the "To LG" marks of S-1/F): the ground cannot be opened, so each is a railed well with the picture of a lit escalator going down
 *  (portals.js), closed to walkers. The rectangle is the well, entry = the open side */
export const LG_PORTALS = [
  { id: 'piazza', x0: 1378, x1: 1384.4, z0: -86.4, z1: -84, entry: 'west' },            // piazza east side, in front of S8's lobe
  { id: 's3', x0: 1308.9, x1: 1311.3, z0: -162, z1: -155.6, entry: 'south' },           // between the parts of S3
  { id: 's4s6', x0: 1360.6, x1: 1367, z0: -153.6, z1: -151.2, entry: 'west' },          // between S4 and S6
];
/** the closed walk round the piazza and S7 at y = L2 */
export const L2_RING = [[1284.5, -76.6], [1284.5, -121.3], [1373, -121.3], [1387.4, -123.9], [1391.2, -118], [1391.2, -97.5], [1395.3, -94], [1396.4, -81.4], [1391, -76.6], [1284.5, -76.6]];
/** three ways on from the escalators between the wings of S8: A back between the wings to S6, S5 and the west, B through S10W and down to the promenade, C through
 *  the covered way and the portal to the mezzanine on 三里屯路 */
export const BRANCHES = {
  A: [[1390.2, -96.4], [1390.2, -81.4], [1396.4, -81.4], [1395.3, -94], [1391.2, -97.5], [1391.2, -118], [1387.4, -123.9], [1373, -121.3], [1284.5, -121.3]],
  B: [[1390.2, -96.4], [1390.2, -78], [1389.5, -74.6], [1389.5, -72], [1389.5, -61.8], [1389.3, -56]],
  C: [[1390.2, -96.4], [1390.2, -78.3], [1419.9, -78.3]],
};
/** S8E: south end of its third floor (L3 .. L4); its fourth floor (above L4) is only S8_TOP, the rest is the roof lounge */
export const S8_L3_END = -92;
export const S8_TOP = [[[1394.4, -120.5], [1418.4, -120.5], [1418.4, -110], [1394.4, -110]], [[1412.5, -110], [1418.4, -110], [1418.4, -97], [1412.5, -97]]];
/** the only way from L3 to the lounge on L4: stair and lift core inside S8E (plan S-3/F), closed off from the shops. Door at L3 in S8E's west wall, vestibule, lift
 *  (picture only) and straight ahead the walkable stair 's8Fire' climbing east; landing at L4, door south to the lounge. At L4 the core is a stair house on the roof, y1 = its top */
export const S8_CORE = { x0: 1394.4, x1: 1412.5, z0: -110, z1: -105, y1: L4 + 3.2,
  door3: { x: 1394.4, z: -108.2, w: 2, y: L3 }, door4: { x: 1409.6, z: -105, w: 2, y: L4 },
  vestibule: { x0: 1394.6, x1: 1397.6, z0: -109.8, z1: -105.4 }, lift: { x0: 1397.6, x1: 1400.2, z0: -109.8, z1: -107.8 }, landing: { x0: 1407.6, x1: 1411.6, z0: -108.6, z1: -105 } };
/** the way up in the bay: L1 -> L2, left turn, back north on L2, L2 -> L3, the same on L3 to the core, fire stair, lounge (walk tests, totems) */
export const S8_WAY_UP = [[1390.2, -96.4, GROUND], [1390.2, -81.4, L2], [1396.4, -81.4, L2], [1395.3, -94, L2], [1390.2, -96.4, L2], [1390.2, -81.4, L3], [1396.4, -81.4, L3], [1395.3, -94, L3],
  [1392.6, -98, L3], [1392.6, -108.2, L3], [1396.2, -108.2, L3], [1396.2, -106.6, L3], [1409.6, -106.6, L4], [1409.6, -101, L4]];
/** S10 and S8 are ONE street front on the second and third floor: the pixel-glass wall from S10 (a) to S8E (b), flush with both; at L2 only over the covered way
 *  (z -82 .. -74.6, S8E's own wall follows), at L3 the parapet of the corner terrace; its top climbs from S10 to S8; the colours go from S10's
 *  violet / amber / teal to S8's lime / yellow / green */
export const SCREEN = { a: [1418.5, -74.6], b: [1418.4, -92], y0: L2, top: [12.2, 17], portal: { z0: -80.4, z1: -76.2, y1: 8.9 } };
/** S10W inside: upper door in the north wall at L2, stair straight on, lower door in the south wall at GROUND; no opening towards S10 */
export const WEDGE_UPPER_DOOR = { x: 1389.5, z: -74.6, w: 3 };
export const WEDGE_STAIR = { from: [1389.5, -62.6], to: [1389.5, -71.3], w: 2.6 };
export const WEDGE_LOWER_DOOR = { x: 1389.5, z: -60.35, w: 2.8 };
/** S10's walk-in lobby at L2, door in the north wall from the covered way; closed towards S10W */
export const S10_LOBBY = { x0: 1406, x1: 1414, z0: -74.2, z1: -67, door: { x: 1410, z: -74.6, w: 2.6 } };
/** the star-shaped glass canopy over the east side of the piazza (plan S-4/F): folded planes, y = lowest underside; cols = slim columns */
export const CANOPY = { y: 16.4, poly: [[1360.6, -100.6], [1374.4, -101.6], [1381.5, -100.8], [1388.8, -96], [1377.3, -80.4], [1363.6, -80.4]], cols: [[1366, -97], [1371.4, -88]] };
/** enclosed glass links between volumes at L3 (seen, not walked; both sides have 3+ floors) */
export const LINKS = [
  { x0: 1388.4, x1: 1394.4, z0: -119, z1: -110 }, { x0: 1327.6, x1: 1338.9, z0: -133, z1: -127.6 }, { x0: 1307.5, x1: 1312.8, z0: -171, z1: -166 },
  { x0: 1316, x1: 1323.8, z0: -70.4, z1: -65.6 }, { x0: 1305, x1: 1312.6, z0: -41, z1: -36 }, { x0: 1367, x1: 1372, z0: -450, z1: -445 },
];

// ---- open spaces ----
export const PLAZA = { x0: 1330, x1: 1385, z0: -117.6, z1: -79 };                        // 南区喷泉广场
export const FOUNTAIN = { x: 1342.8, z: -98.4, w: 12, d: 12, flush: true };              // dry-deck jets in the paving: no basin, no collider
export const S7_FLOOR = GROUND + 0.45;                                                // S7's floor, three low steps above the plaza
export const S7_STEPS = { x0: 1326, x1: 1329.6, z0: -117.6, z1: -85.6, n: 3 };             // across the whole front, rising to the west
export const S7_BACK_DOOR = { x: 1286, z: -108, w: 2.6 };                              // mezzanine (y = L2) <-> deck westWalk
/** tall slim light columns on the piazza's east side */
export const LIGHT_BOLLARDS = [[1356.2, -114], [1356.8, -108.6], [1357.4, -103.2], [1358, -97.8], [1353, -115], [1354, -110]];
export const PLAZA_TREES = [[1333.4, -114.6], [1333.4, -89]];                          // one large tree each side of S7's front
export const PROMENADE_TREES = [[1380.2, -25], [1379.4, -34], [1390.8, -50], [1392, -38]];
/** visible third-floor balconies (seen, not walked): volume id -> sides */
export const L3_BALCONIES = { S9A: ['north'], S9B: ['north'], S6A: ['south'], S6B: ['south'] };
/** open entrance plaza between S11C and S10 (no gate, no sign stones); out = unit vector towards the street, stand = arrival point */
export const ENTRANCE = { x: 1387, z: -34, out: [0.2, 0.98], stand: [1388, -20] };
export const ENTRY_WATER = { x0: 1400, x1: 1411, z0: -34, z1: -29 };                 // low sculptural water feature before S10's blue face
export const DINING_COURT = { x0: 1331, x1: 1350, z0: -86, z1: -81.6 };              // a few café tables in front of the south wing
export const WEST_PLAZA = { x0: 1213, x1: 1272, z0: -72, z1: -18 };                   // open plaza of the west zone
export const SOUTH_GREEN = { x0: 1284, x1: 1376, z0: -26.5, z1: -17 };                  // tree belt between S11 and 工体北路 (only where free of S11)
export const NORTH_COURT = { x0: 1341, x1: 1401, z0: -430, z1: -304 };                // 北区中央庭院
export const POOL = { x0: 1343, x1: 1365, z0: -383, z1: -353 };                       // square reflecting pool; stepping stones west -> east on z = -368 to the diamond's door
export const CAFE_CORNER = { x0: 1312, x1: 1326, z0: -288, z1: -258 };                // café terrace beside N2
export const HUB_PLAZA = { x0: 1213, x1: 1272, z0: -273, z1: -254 };                  // forecourt of the 3.3 hub
export const POCKET_PARK = { x0: 1213, x1: 1272, z0: -461, z1: -404 };                // shaded pocket park
export const SHADE_LANE = { x0: 1307, x1: 1317, z0: -461, z1: -305 };                 // tree-lined lane between 3.3 and the north zone
/** planted forecourt between S1 / S2 and the street z = -240 */
export const NORTH_GREEN = { x0: 1284, x1: 1421, z0: -227, z1: -211 };
/** zebra plazas over the street z = -240 (paint only: the road stays a road) */
export const CROSSINGS = [{ x0: SOUTH_AXIS - 5, x1: AXIS + 5, z0: -251, z1: -229 }, { x0: WEST_LANE - 5, x1: WEST_LANE + 5, z0: -251, z1: -229 }];

/** clear walking lines: centre line + half width that must stay free of volumes (lines may be oblique) */
export const LANES = [
  { id: 'diagonal', half: 3.2, pts: [[1388, -18], [1384, -44], [1380, -59.6], [1371.7, -75], [1357, -90]] }, { id: 'spine', half: 2.5, pts: [[1345, -113], [1331.6, -120], [1332, -178], [SOUTH_AXIS, -186], [SOUTH_AXIS, -229]] },
  { id: 'gateway', half: 5, pts: [[AXIS, -251], [AXIS, -303]] }, { id: 'courtWestSide', half: 2, pts: [[1338, -298], [1338, -463]] }, { id: 'northExit', half: 2, pts: [[1369.5, -426], [1369.5, -463]] },
  { id: 'courtNorth', half: 3, pts: [[1338, -428], [1401, -428]] }, { id: 'eastExitNorth', half: 2, pts: [[1401, -395.5], [1424, -395.5]] },
  { id: 'northWestGate', half: 2.2, pts: [[1279, -300], [1345, -300]] }, { id: 'northEastGate', half: 1.8, pts: [[1351, -300.5], [1424, -300.5]] },
  { id: 'westStreet', half: 3, pts: [[WEST_LANE, -16], [WEST_LANE, -229]] }, { id: 'fashionStreet', half: 4, pts: [[WEST_LANE, -251], [WEST_LANE, -462]] },
  { id: 'fashionCross', half: 2, pts: [[1212, -353.5], [1282, -353.5]] }, { id: 'shadeLane', half: 1.8, pts: [[1312, -302], [1312, -462]] },
  { id: 'lane1', half: 1.5, pts: [[1282, -173.8], [1309, -173.8], [1331, -176.4], [1334.4, -183.9], [1355, -183.9], [1405, -181.4], [1424, -183.8]] },
  { id: 'lane2', half: 1.4, pts: [[1282, -149.6], [1331.5, -149.6], [1333, -156.5], [1396, -156.5], [1424, -159.2]] },
  { id: 'lane3', half: 1.4, pts: [[1282, -120.2], [1356, -120.2], [1373, -120.6], [1390, -122.8], [1424, -123.8]] }, { id: 'lane4', half: 1.6, pts: [[1282, -80], [1372, -80]] }, { id: 'eastLane', half: 1.7, pts: [[1368, -78.4], [1424, -78.4]] },
  { id: 'lane5', half: 1.3, pts: [[1282, -52.8], [1309, -52.8], [1318, -56.7], [1379, -56.7]] }, { id: 'midNorth', half: 1.5, pts: [[1356.5, -184], [1356.5, -119]] }, { id: 'eastNorth', half: 1.6, pts: [[1402, -182], [1402, -156.5]] },
  { id: 'eastMid', half: 1.2, pts: [[1389.6, -156], [1389.6, -124], [1391.2, -96.6]] }, { id: 's9Gap', half: 1.4, pts: [[1320.4, -80], [1320.4, -54]] }, { id: 's11Gap', half: 2, pts: [[1308.8, -16], [1308.8, -54]] },
];
/** the two citywalks (map drawing, walk tests, totems) */
export const ROUTES = [
  { id: 'east', pts: [[1388, -18], [1384, -44], [1380, -59.6], [1371.7, -75], [1357, -90], [1356, -108], [1345, -113], [1331.6, -120], [1332, -178], [SOUTH_AXIS, -186], [SOUTH_AXIS, -227], [AXIS, -254], [AXIS, -300], [1340, -304], [1340, -368], [1340, -428], [1369.5, -428], [1369.5, -462]] },
  { id: 'west', deckPts: [[1301, -83.6], [1284.5, -83.6], ...[...WEST_CURVE.pts].reverse().slice(1), [1272.5, -91.6], [1272.5, -172.4]], pts: [[WEST_LANE, -186], [WEST_LANE, -300], [1338, -300], [1340, -304]] },
];
/** wayfinding totems [x, z, facing]; destinations are chosen per spot in wayfinding.js */
export const TOTEMS = [
  { at: [1395, -27], faces: 'south' }, { at: [1375, -83.6], faces: 'south' }, { at: [1329.9, -210], faces: 'south' }, { at: [1342.3, -256.6], faces: 'south' },
  { at: [1343.6, -306.4], faces: 'south' }, { at: [1283, -70], faces: 'west' }, { at: [1273.4, -256.6], faces: 'south' }, { at: [1283.6, -303.6], faces: 'south' },
  { at: [1268, -20], faces: 'south' }, { at: [1423.3, -82.4], faces: 'east' }, { at: [1365.6, -431.6], faces: 'north' },
];

const names = (zh, en, ja) => ({ zh, en, ja });
export const ZONE_NAMES = {
  south: names('三里屯太古里南区', 'Taikoo Li South', '三里屯太古里南区'), north: names('三里屯太古里北区', 'Taikoo Li North', '三里屯太古里北区'),
  west: names('太古里西区', 'Taikoo Li West', '太古里西区'), fashion: names('3.3 潮街', '3.3 Fashion Street', '3.3 ファッション通り'),
};
/** citywalk destinations (teleport list, city map): marker x,z ; stand = where the player lands, look = unit view direction */
export const DESTINATIONS = [
  { id: 'fountain', names: names('三里屯南区 · 喷泉广场', 'Sanlitun South · Fountain Plaza', '三里屯南区・噴水広場'), x: FOUNTAIN.x, z: FOUNTAIN.z, stand: [1354, -88], look: [-0.73, -0.68] },
  { id: 'cube', names: names('三里屯南区 · 玻璃旗舰馆 (S7)', 'Sanlitun South · Glass Flagship (S7)', '三里屯南区・ガラス旗艦館 (S7)'), x: 1306, z: -101.6, stand: [1333.4, -101.6], look: [-1, 0] },
  { id: 'west', names: names('太古里西区', 'Taikoo Li West', '太古里西区'), x: 1242, z: -138, stand: [1250, -40], look: [-0.2, -0.98] },
  { id: 'emerald', names: names('三里屯北区 · 绿璃门户 (N1)', 'Sanlitun North · Emerald Gateway (N1)', '三里屯北区・翠ガラスの門 (N1)'), x: 1381, z: -274, stand: [1365, -254], look: [0.7, -0.714] },
  { id: 'court', names: names('三里屯北区 · 中央庭院', 'Sanlitun North · Central Courtyard', '三里屯北区・中央中庭'), x: 1354, z: -368, stand: [1346, -320], look: [0.3, -0.954] },
  { id: 'diamond', names: names('三里屯北区 · 钻石中庭', 'Sanlitun North · Diamond Atrium', '三里屯北区・ダイヤモンドアトリウム'), x: 1385, z: -368, stand: [1368, -368], look: [1, 0] },
  { id: 'fashion', names: names('3.3 潮街', '3.3 Fashion Street', '3.3 ファッション通り'), x: 1240, z: -310, stand: [WEST_LANE, -256], look: [-0.3, -0.954] },
];
