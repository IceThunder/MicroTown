// =====================================================================
//  Road traffic: ~6000 vehicles of 17 kinds (cars, taxi, ride-hailing, vans, buses, trucks, delivery / logistics /
//  freight, courier trike + scooter, e-bike, bicycle, cleaning + garbage trucks) on the plan's road graph.
//  Trips run between plan.facilities (parking, ebike_parking, express / logistics hubs, waste stations) and random
//  blocks; peak hours (07:30-09:30, 17:00-19:30) bring the whole fleet out and slow arterials, nights thin it out.
//  Driving side comes from getRegion().drivingSide (default RIGHT; ?drive=left for Japan-style).
//
//  - Lane k of a direction sits at laneModel(road).off(k) from the centre line on the driving side (SIDE = +1 left, -1 right):
//    streets 1 car lane, avenues / arterials 2 car lanes (parking.js laneModel; ?strip=1 adds an experimental two-wheeler strip on streets).
//  - Lane changes (MOBIL-style, tryLaneChange): incentive = IDM gain against the leaders of both lanes, safety = IDM braking of the new
//    follower / own braking / gaps / nobody else changing into the same spot; turners pre-position (kerb-side turn: kerb lane, far-side turn:
//    inner lane); heavy vehicles and two-wheelers keep the kerb lane and are passed. The lateral move is interpolated over LC_T s (vLatD,
//    yaw follows), every lateral step goes through the footprint guard, a change held for 4 s is aborted. No change close to a junction.
//  - Straight driving uses IDM car-following against the car ahead in the
//    same lane (vehicles are bucketed per road/direction/lane each frame).
//  - Intersections are crossed on a cubic Bezier that joins the incoming
//    lane point (TURN_R before the node) to the outgoing lane point
//    (TURN_R after the node), with tangents matching both roads.
//  - Bridges and ramps are ordinary road segments with their own heights (ya / yb / profile).
//  - Signals: ctx.signals is obeyed (stop line, yellow dilemma, no entering a full lane).
//  - Collision avoidance (no overlapping vehicles): every vehicle has an oriented footprint (length x width)
//    and is indexed in a 20 m grid each frame. It (1) predicts its own path (lane -> turn -> target lane) and
//    time-aligns it against the predicted paths of all other vehicles, braking for conflicts (probe); (2) waits
//    outside the junction while its turn crosses a path that is in use or that a vehicle with right of way will
//    reach before it is clear (boxConflict, time-to-conflict, ignores vehicles held by a red light or queued
//    behind a standing car); (3) is stopped by a hard footprint guard (moveBlocked) that never lets a move
//    create an overlap (gap >= 0.08 m; squeezed pairs may only relax).
//  - Right of way: in the junction beats entering; straight beats turning; crossing traffic yields to the vehicle
//    from the left (decided from the headings, exactly antisymmetric); neighbouring lanes of one approach: the
//    one further ahead first. Deadlock breaker = yield: a vehicle that has waited > 6 s is ordered by waiting
//    time (strict total order, so yield cycles cannot form) and everybody else keeps waiting outside.
//  - NO teleports. A full target lane makes the vehicle re-plan (another lane of that road or another exit with room)
//    after REPLAN_T s; a vehicle without an alternative waits. A pair locked inside a junction resolves itself:
//    the vehicle that entered later backs out slowly (<= 1.4 m/s, hard guard applies; a queue behind it backs up
//    as well), the senior one creeps (<= 1.5 m/s) past a standing blocker.
//  - Density changes never pop cars in/out in view: vehicles to remove keep driving until they are outside the
//    drawn range (FAR_VIS x lod.scale) and are switched off there; vehicles to add join on a free lane spot that
//    is outside the drawn range.
//  - Parking / trips / gateways (src/traffic/parking.js, trips.js, router.js): the private cars (kei / sedan / suv, ~3900) are parked
//    in sites with local capacity (homes, workplaces, public surface lots + garages; ctx.traffic.parking.sites). Each has a home and
//    maybe a job and follows a game-time schedule (commute / shop / errands / home, quiet nights); outsiders enter and leave through
//    12 gateways on the world edge. A trip is a shortest-path drive (router.js next-hop by intersection) to the site's driveway on the
//    kerb lane: the car slows, reserves a space, turns in on a scripted path (bays of surface lots are drawn through the body
//    InstancedMeshes), parks, and later waits for a gap on the kerb lane to merge out. A full lot makes arrivals queue in the kerb
//    lane (local congestion); after 60-120 s (or at once behind > QMAX cars) they give up for the next-nearest lot (outsiders leave).
//    Far from the camera (bubble) trips are abstract: departures / arrivals are bookkeeping, cars appear / vanish only unseen.
//    Watchdogs: standing > STUCK_REMOVE s out of view -> taken off the road; ctx.traffic.stats() reports everything.
//    Pressure valves: DRIVE_CAP (managed cars driving in the bubble) and VEH_PER_KM2 (the rest of the fleet thins out when over).
//  - Draw calls: 8 body-model InstancedMeshes + shared head / tail / beam / roof-light meshes (12, compacted by camera distance).
//  - LOD: beyond 1300 m vehicles step every 4th frame (accumulated dt) and are not drawn; two-wheelers are not drawn beyond 900 m.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/rng.js';
import { obbGap, staticGap } from './footprint.js';
import { loadVehicleModels, VEHICLE_MODELS } from './vehicleModels.js';
import { getColliders } from '../core/colliders.js';
import { placeGarages, buildGarages, DRIVE_Y } from './garages.js';
import { getRegion } from '../core/region.js';
import { getRoadQuery } from '../plan/roadQuery.js';
import { createRouter } from './router.js';
import { createTurnRules } from './turns.js';
import { createBusLines, nextStopOf, terminusOf, toStop } from './busLines.js';
import { buildParking, roundPath, bayWaypoints, laneModel } from './parking.js';
import { createTrips, SIM_PER_H, P_HOME, P_COMMUTE, P_SHOP, P_ERRAND, P_VISIT, P_LEAVE, P_THROUGH } from './trips.js';

// Lateral sign: +1 = traffic keeps LEFT (offset along (tz,-tx)), -1 = keeps RIGHT.
const SIDE = getRegion().drivingSide === 'left' ? 1 : -1;
const TURN_R = 10;          // turn starts/ends this far (m) from the intersection centre
const TURN_A = 5.5;         // Bezier handle length (m)
const QP0 = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();   // test-only tuning flags
const IDM_A = +QP0.get('idmA') || 3.0, IDM_B = 2.5, IDM_T = +QP0.get('idmT') || 0.6, IDM_S0 = +QP0.get('idmS0') || 1.0;   // queue discharge: shorter headway / standstill gap (was 2.2 / 0.9 / 1.6)

// Body models (one InstancedMesh each); vehicle kinds share a model and differ by scale + colour.
const M_KEI = 0, M_SEDAN = 1, M_VAN = 2, M_BUS = 3, M_TRUCK = 4, M_TRIKE = 5, M_BIKE = 6, M_COURIER = 7;
const MODEL_COUNT = 8;
const BASE = [[3.4, 1.48], [4.7, 1.8], [4.9, 1.88], [10.5, 2.5], [7.0, 2.3], [2.6, 1.1], [1.8, 0.62], [1.9, 0.7]]; // L, W
// Vehicle kinds
const KEI = 0, SEDAN = 1, SUV = 2, VAN = 3, BUS = 4, TRUCK = 5, TAXI = 6, RIDE = 7, DELIVERY = 8, LOGI = 9, FREIGHT = 10,
  TRIKE = 11, COURIER = 12, EBIKE = 13, BICYCLE = 14, CLEAN = 15, GARBAGE = 16;
const KIND_COUNT = 17;
const ROOF_NONE = 0, ROOF_TAXI = 1, ROOF_RIDE = 2, ROOF_BEACON = 3;
const G_PEOPLE = 0, G_SERVICE = 1, G_CLEAN = 2, G_GARB = 3;
// goal modes: 0 roam, 1 car (parking <-> block), 2 two-wheeler (ebike parking <-> block), 3 courier (hub <-> commercial lot),
// 4 logistics (logistics hub <-> commercial lot), 5 garbage (waste station <-> residential block, every ~10 min), 6 ride-hailing (random blocks)
// name, model, sx, sy, sz, lightY, spd, count, allow[street, avenue, arterial], heavy, twoW, group, roof, roofY, goal, dwell s [at a hub/parking, at a block]
const KD = [
  ['kei',      M_KEI,    1,    1,    1,    0.80, 0.92, 650, [1, 1, 0.7],     0, 0, G_PEOPLE,  ROOF_NONE,   0,    1, [4, 0]],
  ['sedan',    M_SEDAN,  1,    1,    1,    0.70, 1.00, 850, [1, 1, 0.8],     0, 0, G_PEOPLE,  ROOF_NONE,   0,    1, [4, 0]],
  ['suv',      M_SEDAN,  1.08, 1.28, 1.04, 0.85, 1.00, 500, [0.8, 1, 1],     0, 0, G_PEOPLE,  ROOF_NONE,   0,    1, [4, 0]],
  ['van',      M_VAN,    1,    1,    1,    0.95, 0.95, 120, [0.4, 1, 1],     0, 0, G_PEOPLE,  ROOF_NONE,   0,    0, [0, 0]],
  ['bus',      M_BUS,    1,    1,    1,    1.00, 0.85, 110, [0, 1, 1],       1, 0, G_PEOPLE,  ROOF_NONE,   0,    0, [0, 0]],
  ['truck',    M_TRUCK,  1,    1,    1,    0.85, 0.85, 130, [0, 1, 1],       1, 0, G_SERVICE, ROOF_NONE,   0,    0, [0, 0]],
  ['taxi',     M_SEDAN,  1,    1,    1,    0.70, 0.98, 250, [0.4, 1, 1],     0, 0, G_PEOPLE,  ROOF_TAXI,   1.62, 6, [7, 7]],   // pick-up / drop-off kerb stops
  ['ride',     M_SEDAN,  1,    1,    1,    0.70, 0.98, 250, [0.6, 1, 1],     0, 0, G_PEOPLE,  ROOF_RIDE,   1.58, 6, [8, 8]],
  ['delivery', M_VAN,    1,    1.12, 1.1,  0.95, 0.90, 180, [1, 1, 0.4],     0, 0, G_PEOPLE,  ROOF_BEACON, 2.18, 3, [14, 10]],
  ['logistic', M_TRUCK,  1.02, 1.12, 1.75, 0.85, 0.8, 100, [0, 0, 1],       1, 0, G_SERVICE, ROOF_NONE,   0,    4, [14, 10]],
  ['freight',  M_TRUCK,  0.82, 0.85, 0.72, 0.80, 0.80, 120, [0.5, 1, 1],     1, 0, G_SERVICE, ROOF_NONE,   0,    3, [10, 8]],
  ['trike',    M_TRIKE,  1,    1,    1,    0.75, 0.7, 160, [1, 0.7, 0],     0, 0, G_PEOPLE,  ROOF_NONE,   0,    3, [8, 6]],
  ['courier',  M_COURIER, 1,   1,    1,    0.80, 1.05, 300, [1, 1, 0.5],     0, 1, G_PEOPLE,  ROOF_NONE,   0,    3, [4, 4]],
  ['ebike',    M_BIKE,   1,    1,    1.05, 0.85, 0.75, 1760, [1, 0.6, 0.15], 0, 1, G_PEOPLE,  ROOF_NONE,   0,    2, [3, 0]],
  ['bicycle',  M_BIKE,   0.9,  0.95, 0.95, 0.80, 0.55, 450, [1, 0.6, 0.1],   0, 1, G_PEOPLE,  ROOF_NONE,   0,    0, [0, 0]],
  ['cleaning', M_TRUCK,  0.95, 0.95, 0.85, 0.80, 0.4, 30,  [0, 0, 1],       1, 0, G_CLEAN,   ROOF_BEACON, 2.85, 0, [0, 0]],
  ['garbage',  M_TRUCK,  1.03, 1.05, 1.05, 0.85, 0.6, 40,  [1, 0.6, 0],     1, 0, G_GARB,    ROOF_BEACON, 3.0,  5, [25, 20]],
];
const K_MODEL = KD.map(k => k[1]);
const K_SX = KD.map(k => k[2]), K_SY = KD.map(k => k[3]), K_SZ = KD.map(k => k[4]);
// kinds drawn with a detailed model (vehicleModels.js, at the real size, no extra scaling); all others keep the box bodies below
// (several models: vehicles of the kind take turns)
const K_DETAIL = { kei: ['kei'], sedan: ['sedan'], suv: ['suv', 'suvEv'], taxi: ['sedan'], ride: ['sedan', 'mpv'], bus: ['bus'], courier: ['courier'],
  van: ['mpv', 'cargoVan'], delivery: ['parcel'], truck: ['boxTruck', 'drinkTruck'], freight: ['miniTruck'], logistic: ['semi'],
  ebike: ['ebike', 'ebikeB'], bicycle: ['cityBike', 'roadBike'], trike: ['trike'], garbage: ['garbage'], cleaning: ['sweeper'] };
const DETAIL = Object.keys(VEHICLE_MODELS).filter(n => !VEHICLE_MODELS[n].parked), K_VIS = KD.map(k => (K_DETAIL[k[0]] || []).map(n => DETAIL.indexOf(n)));
const HI_R = 28, HI_MAX = 16, MID_VR = 120, MID_CAP = 260;   // m / count: full models (all kinds together), then ~2400-triangle ones, then ~250-triangle ones
const DIM = KD.map((k, i) => ({ L: BASE[k[1]][0] * k[4], W: BASE[k[1]][1] * k[2], lightY: k[5], spd: k[6] }));
const FLEET_SCALE = 1.3;   // 6000 -> ~9000 vehicles: the extra fleet is what fills the density bubble around the viewer
// Parking-managed private cars (goal mode 1: kei / sedan / suv): parked in sites, driven by trips (see the block further down)
const MANAGED = KD.map(k => k[14] === 1);
const CAR_MUL = +(typeof location !== 'undefined' ? new URLSearchParams(location.search).get('carmul') : 0) || 1.5;            // private car fleet x this (most of them are parked at any time)
const OUTSIDER_FRAC = 0.18, COMMUTER_FRAC = 0.62;   // share of the managed fleet that lives outside the city / has a workplace
const QMAX = 8, PAT_MIN = 60, PAT_MAX = 120;        // entrance queue: longer than QMAX -> new arrivals give up at once; patience 60-120 s
const MD_DRIVE = 0, MD_PARKED = 1, MD_ENTER = 2, MD_EXITA = 3, MD_EXITW = 4, MD_MERGE = 5, MD_ABS = 6, MD_OUT = 7;
const ANIM_POOL = 64, ANIM_PTS = 40, ANIM_R = 600;  // scripted lot drives (lane <-> bay): pool size, points per path, only within this camera range
const PARK_EXTRA = 1500, PARK_NEAR = 520;           // parked instances appended to the kei / sedan body meshes, drawn within PARK_NEAR m
const QP = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();   // test-only tuning flags: ?dcap= ?vkm2= ?carmul=
const DRIVE_CAP = +QP.get('dcap') || 750;                              // cap on physically driving managed cars = DRIVE_CAP * (bubbleR / 1 km)^2 (pressure valve)
const VEH_PER_KM2 = +QP.get('vkm2') || 1300;                            // road budget of the bubble: managed drivers + other vehicles (they yield to the managed ones when over)
const PHYS_R = 1300;                                // m: managed cars are simulated physically only this close to the camera
const ABS_MIN = 6;                                  // s: shortest abstract trip
const PEN_KERB = +QP0.get('penK') || 3, PEN_FAR = +QP0.get('penF') || 9, TURN_JIT = +QP0.get('jit') || 0.08;   // routing turn penalties (s) and jitter
const WALK_STRAIGHT = +QP0.get('sw') || 2.2, WALK_FAR = +QP0.get('fw') || 0.5;   // random walkers' turn weights
const BOX_M = QP0.has('boxM') ? +QP0.get('boxM') : 0.5, BOX_LK = QP0.has('boxLK') ? +QP0.get('boxLK') : 0.12, TCLEAR_M = QP0.has('tcm') ? +QP0.get('tcm') : 0.8;   // junction conflict clearances
const CONFLICT_WINDOWS = QP0.get('win') === '1', WIN_M = QP0.has('winM') ? +QP0.get('winM') : 1.0;   // (off by default: 1 overlap of 0.3 m seen at WIN_M 0.5)   // junction conflicts as time windows at the crossing point
const PEND_FREE = QP0.has('pend') ? +QP0.get('pend') : 0.4;   // a lane counts as free for the next car once the one turning into it is this far through its turn
const NOLC = QP0.get('nolc') === '1';   // diagnostics: no lane changes
const OVDBG = QP0.get("ovdbg") === "1";   // diagnostics: log the operation that creates each vehicle overlap
const NOSTAT = QP0.get("nostat") === "1", NOSY = QP0.get("nosy") === "1";   // diagnostics: no fixed-obstacle back-out / no below-surface collider filter
globalThis.__NOSY = NOSY;
const NOBOX = QP0.get('nobox') === '1', NORED = QP0.get('nored') === '1';   // diagnostics only: upper bounds on what junction logic / signals cost
const STUCK_REMOVE = 180;                           // s: a vehicle standing this long out of view is taken off the road
const K_COUNT = KD.map(k => Math.round(k[7] * FLEET_SCALE * (k[14] === 1 ? CAR_MUL : 1)));
const K_ALLOW = KD.map(k => k[8]);
const K_HEAVY = KD.map(k => k[9]), K_2W = KD.map(k => k[10]), K_GROUP = KD.map(k => k[11]);
const K_KERB = KD.map(k => (k[9] || k[10]) ? 1 : 0); // heavy vehicles and two-wheelers keep to the kerb-side (outer) lane
const K_ROOF = KD.map(k => k[12]), K_ROOFY = KD.map(k => k[13]), K_GOAL = KD.map(k => k[14]), K_DWELL = KD.map(k => k[15]);
const N_VEHICLES = K_COUNT.reduce((a, b) => a + b, 0);   // ~6000 in the full city
// Fraction of each fleet that is on the road: [peak, day, night]. Peak = 1.8x day, night = 0.4x day (people); freight / cleaning / garbage run more at night.
const ACTIVITY = {
  [G_PEOPLE]: [1, 1 / 1.8, 0.4 / 1.8], [G_SERVICE]: [0.35, 0.55, 0.7], [G_CLEAN]: [0.1, 0.2, 1], [G_GARB]: [0.2, 0.5, 0.9],
};
// Demand curve f(t) (x day base): keyframes [hour, f], smoothstep between them (wraps past 24h).
const DEMAND = [[0, 0.75], [1, 0.5], [2, 0.25], [5, 0.25], [6.5, 0.8], [7.5, 1.8], [9.5, 1.8], [10, 0.9], [16.5, 0.9], [17, 1.8],
  [19.5, 1.8], [20, 1.2], [22.5, 1.1], [23, 1.0], [24, 0.75]];
function demand(h) {
  h = ((h % 24) + 24) % 24;
  for (let i = 1; i < DEMAND.length; i++) {
    if (h <= DEMAND[i][0]) {
      const a = DEMAND[i - 1], b = DEMAND[i], t = (h - a[0]) / (b[0] - a[0]), u = t * t * (3 - 2 * t);
      return a[1] + (b[1] - a[1]) * u;
    }
  }
  return 0.75;
}
const PEAK_SLOW = +QP0.get('pslow') || 0.85;     // arterial speed factor at peak (was 0.6: measured no effect on the peak average, it only throttled free arterials)
const FAR_2W = 900;         // two-wheelers beyond this are not drawn
const MID_R = 650;          // beyond this (m) vehicles are stepped every 2nd frame
const FAR_SLOW = 1300;      // beyond this (= FAR_VIS) positions update only every 4th frame
const GOAL_R = 80;          // m: a goal counts as reached when the vehicle is this close to it
// Spawn mix per road class: kei, sedan, van, bus, truck (legacy table kept for reference only)
// Japanese-ish paint [hex, weight]: mostly white / silver / black
const PAINT = [
  [0xf2f2ee, 30], [0xbfc2c6, 18], [0x1d1f24, 12], [0x70757b, 9], [0x243b63, 5],
  [0xa3222b, 4], [0xcbb99a, 4], [0xe8e3d6, 3], [0x2f5b45, 2], [0xe0b43c, 2],
  [0x3c72b5, 3], [0xd9652c, 1],
];
const PAINT_TOTAL = PAINT.reduce((s, [, w]) => s + w, 0);
const C_PAINT = [1, 1, 1], C_GLASS = [0.09, 0.11, 0.14], C_DARK = [0.07, 0.07, 0.075];
const C_GREEN = [0.12, 0.5, 0.28];
const C_HEAD = [1, 0.97, 0.85], C_TAIL = [1, 0.1, 0.06];
const FAR_VIS = 1300;       // vehicles beyond this (x lod.scale) from the camera are not drawn
const GRID = 20;            // spatial index cell (m)
const LOOK_MIN = 12, LOOK_MAX = 24, PROBES = 8; // path look-ahead (m) and samples along it
const LAT_M = 0.5, LONG_M = 1.2;               // safety margins around other footprints (m)
const PRED_A = +QP0.get('pa') || 1.2, PRED_VC = 9; // look-ahead prediction: vehicles may accelerate at this rate up to this speed (m/s)
const STATIC_YIELD_T = 4;   // s a vehicle waits against a static collider before it looks for another lane / exit
const GUARD_GAP = 0.08;     // hard minimum footprint gap a move may leave (m)
const LV_DY = +QP0.get("lvdy") || 3.6;               // vehicles whose surfaces differ by more than this (m) are on different levels (deck / ramp over a street) and never interact
const RED_LEN = 23;           // s a signal stays red for one axis (CYCLE/2 + all-red)
const REV_T = 3.5;          // s held by the hard guard before a junior vehicle backs out of a mutual block
const REV_V = 1.4, REV_D = 4.5; // reverse speed (m/s) / distance (m) when giving way
const SPAWN_GAP = 3.5;      // minimum footprint gap when spawning (m)
const NUDGE_T = 8, NUDGE_V = 1.5; // deadlock breaker: wait (s) / creep speed (m/s)
const HOLD_MAX = 15;        // s a vehicle waits for a full target lane (after trying other lanes / exits) before forcing its way in
const REPLAN_T = 4;         // s waiting for room before the route is re-planned

// ---------------------------------------------------------------------
//  Geometry (local frame: +Z = forward, +X = left of driver, y = 0 at road)
// ---------------------------------------------------------------------
function paintGeo(g, col) {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  const multi = Array.isArray(col[0]); // per-face colours (box: 4 verts per face)
  for (let v = 0; v < n; v++) {
    const c = multi ? col[Math.floor(v / 4)] : col;
    arr[v * 3] = c[0]; arr[v * 3 + 1] = c[1]; arr[v * 3 + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
// Face order of BoxGeometry: +x, -x, +y, -y, +z, -z
const box = (w, h, d, x, y, z, col) => paintGeo(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col);
const wheel = (r, w, x, y, z) =>
  paintGeo(new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2).translate(x, y, z), C_DARK);

function bodyGeo(kind) {
  const [L, W] = BASE[kind];
  const P = C_PAINT, G = C_GLASS, K = C_DARK;
  const glassCab = [G, G, P, K, G, G]; // glass sides, paint roof
  const parts = [];
  const wheels = (r, w, xOff, zList) => {
    for (const z of zList) for (const s of [-1, 1]) parts.push(wheel(r, w, s * xOff, r, z));
  };
  switch (kind) {
    case M_KEI:
      parts.push(box(W, 0.9, L, 0, 0.7, 0, P));
      parts.push(box(W * 0.92, 0.62, L * 0.6, 0, 1.45, -0.25, glassCab));
      wheels(0.3, 0.2, W / 2 - 0.02, [-L * 0.32, L * 0.32]);
      break;
    case M_SEDAN:
      parts.push(box(W, 0.62, L, 0, 0.6, 0, P));
      parts.push(box(W * 0.86, 0.56, L * 0.46, 0, 1.19, -0.25, glassCab));
      wheels(0.32, 0.22, W / 2 - 0.02, [-L * 0.33, L * 0.33]);
      break;
    case M_VAN:
      parts.push(box(W, 1.6, L, 0, 1.1, 0, P));
      parts.push(box(W + 0.02, 0.42, L * 0.56, 0, 1.55, L * 0.12, glassCab));
      parts.push(box(W * 0.9, 0.7, 0.05, 0, 1.45, L / 2 + 0.01, G));
      wheels(0.36, 0.24, W / 2 - 0.02, [-L * 0.32, L * 0.32]);
      break;
    case M_BUS:
      parts.push(box(W, 2.4, L, 0, 1.8, 0, P));
      parts.push(box(W + 0.02, 0.9, L - 0.1, 0, 1.05, 0, C_GREEN));
      parts.push(box(W + 0.02, 0.95, L - 1.2, 0, 2.3, 0, glassCab));
      parts.push(box(W * 0.92, 1.9, 0.06, 0, 2.0, L / 2 + 0.01, G));
      wheels(0.5, 0.35, W / 2 - 0.12, [L / 2 - 1.6, -L / 2 + 1.6]);
      break;
    case M_TRUCK:
      parts.push(box(W * 0.92, 0.35, L, 0, 0.36, 0, K));
      parts.push(box(W, 1.6, 2.2, 0, 1.25, L / 2 - 1.1, P));
      parts.push(box(W * 0.9, 0.6, 0.05, 0, 1.6, L / 2 + 0.01, G));
      parts.push(box(W, 2.4, L - 2.4, 0, 1.75, -L / 2 + (L - 2.4) / 2, P));
      wheels(0.45, 0.3, W / 2 - 0.1, [L / 2 - 1.2, -L / 2 + 1.3]);
      break;
    case M_TRIKE: // cargo tricycle: cab with driver in front, box behind, 1 + 2 wheels
      parts.push(box(W, 0.14, L * 0.7, 0, 0.45, -0.35, K));
      parts.push(box(W, 0.95, 1.5, 0, 1.0, -0.55, P));
      parts.push(box(0.55, 0.95, 0.5, 0, 1.0, 0.7, P));
      parts.push(box(0.5, 0.5, 0.04, 0, 1.25, 0.96, G));
      parts.push(box(0.3, 0.3, 0.3, 0, 1.75, 0.65, K));
      parts.push(wheel(0.26, 0.1, 0, 0.26, L / 2 - 0.3));
      for (const s of [-1, 1]) parts.push(wheel(0.26, 0.1, s * (W / 2 - 0.05), 0.26, -0.6));
      break;
    case M_BIKE: // bicycle / e-bike with rider
    case M_COURIER: { // courier scooter: rider + insulated delivery box
      const cour = kind === M_COURIER;
      for (const z of [-L * 0.33, L * 0.33]) parts.push(wheel(0.3, 0.07, 0, 0.3, z));
      parts.push(box(0.14, cour ? 0.28 : 0.2, L * 0.75, 0, 0.5, 0, P));
      parts.push(box(0.36, 0.5, 0.3, 0, 1.0, cour ? 0.0 : -0.1, K));
      parts.push(box(0.4, 0.62, 0.3, 0, 1.28, cour ? 0.08 : -0.02, P));
      parts.push(box(0.24, 0.24, 0.26, 0, 1.76, cour ? 0.1 : 0.0, K));
      parts.push(box(0.62, 0.06, 0.06, 0, 1.05, L * 0.28, K));
      if (cour) parts.push(box(0.56, 0.52, 0.56, 0, 1.2, -0.58, P));
      break;
    }
  }
  return mergeGeometries(parts, false);
}

// Shared light geometry (all kinds): unit quads, placed per instance (x scaled by vehicle width, moved to the front / rear).
function lightQuadGeo(flip) {
  const q = (x) => paintGeo(new THREE.PlaneGeometry(0.2, 0.14).translate(x, 0, 0), flip ? C_TAIL : C_HEAD);
  const g = mergeGeometries([q(-0.34), q(0.34)], false);
  if (flip) g.rotateY(Math.PI);
  return g;
}
const headGeo = () => lightQuadGeo(false);
const tailGeo = () => lightQuadGeo(true);
// Additive headlight pool on the road, starting at the front bumper: 3 columns x 4 rows, brightness fades to 0 (no alpha needed).
function beamGeo() {
  // One ground quad, 18 m long and ~4.5 m wide at the far end; the soft falloff comes from beamTexture() (no hard edges).
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);                       // lies on the ground, +Y normal
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * 4.6, 0.05, (pos.getZ(i) * -1 + 0.5) * 18);   // z: 0..18 (front bumper -> ahead)
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), pos.getZ(i) / 18);
  return g;
}
function beamTexture() {
  const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), im = x.createImageData(W, H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (i + 0.5) / W * 2 - 1, v = (j + 0.5) / H;          // v: 0 at the bumper -> 1 at 18 m
    const half = 0.35 + 0.65 * v;                                // cone widens
    const lat = Math.max(0, 1 - Math.abs(u) / 1) ; const l = Math.pow(lat, 1.6) / Math.max(0.5, half * 1.6);
    const len = Math.pow(1 - v, 1.7) * Math.min(1, v * 14 + 0.25);
    const k = Math.max(0, Math.min(1, l * len)) * 255, o = (j * W + i) * 4;
    im.data[o] = k; im.data[o + 1] = k * 0.94; im.data[o + 2] = k * 0.75; im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------------
export async function buildTraffic(ctx) {
  // ?boxcars: test-only, draws the old box bodies
  const detail = QP.has('boxcars') ? null : await loadVehicleModels(Math.min(4, ctx.renderer?.capabilities?.getMaxAnisotropy?.() ?? 1));
  const plan = ctx.plan;
  const roads = plan.roads, ints = plan.intersections;
  const NR = roads.length, NI = ints.length;
  const N = N_VEHICLES;
  const RQ = ctx.roadQuery || getRoadQuery(plan);   // normalised segments (heights, lane counts, one-way) of every road
  const timeNow = () => (typeof ctx.time === 'number' ? ctx.time : 10);
  const rng = mulberry32((plan.seed ^ 0x7af1c) >>> 0);
  const sig = ctx.signals;

  // ---------------- Road tables (typed, indexed by road id) ----------------
  const rAx = new Float32Array(NR), rAz = new Float32Array(NR);
  const rBx = new Float32Array(NR), rBz = new Float32Array(NR);
  const rFx = new Float32Array(NR), rFz = new Float32Array(NR); // unit a->b
  const rLen = new Float32Array(NR);
  // Per (road, direction) tables, index r * 2 + di (di 0 = travel a->b, 1 = b->a). Lane KEYS are prefix sums over the lane slots
  // of every (road, direction): key = rKey[r * 2 + di] + lane, NK = total slots (RFC 0001 B.7; was NR * 4 = at most 2 lanes per direction).
  const rNL = new Uint8Array(NR * 2);      // lane slots per direction (streets: car lane + two-wheeler strip; 0 = one-way against this direction)
  const rNC = new Uint8Array(NR * 2);      // car lanes per direction
  const rKey = new Int32Array(NR * 2 + 1); // lane key of lane 0 of each (road, direction)
  const rYa = new Float32Array(NR), rYb = new Float32Array(NR);   // surface height for vehicles at a / b (linear between, unless the road has a profile)
  const rPf = new Int32Array(NR + 1);      // height profile of road r (roadsV2 bridges / approaches): breakpoints rPf[r] .. rPf[r + 1] - 1 of pfS / pfY (none = linear ya -> yb)
  const nPf = roads.reduce((n, r) => n + (RQ.segs[r.id].profile?.length || 0), 0);
  const pfS = new Float32Array(nPf), pfY = new Float32Array(nPf);   // metres from a, surface height
  const rYlo = new Float32Array(NR), rYhi = new Float32Array(NR);   // height range of the whole road
  const rSpd = new Float32Array(NR);       // road speed (m/s)
  const rWt = new Float32Array(NR);        // route choice / spawn weight
  const rTyp = new Uint8Array(NR);         // class for vehicle permissions: 0 street, 1 avenue, 2 arterial / boulevard / ramp ...
  const rAxi = new Uint8Array(NR);         // signal phase axis of the leg: 0 = runs mostly along x, 1 = along z
  const rOne = new Uint8Array(NR);         // one-way (a -> b only)
  const rFrom = new Int32Array(NR), rTo = new Int32Array(NR);
  // turn start / end distance from the node at either end of road r ([r * 2] = the a end, [r * 2 + 1] = the b end): TURN_R, less on roads shorter than
  // 2 x TURN_R (roadsV2 slip / attach links) so a turn can end before the next one starts, more where a wider road crosses (set with ixStop below)
  const rTE = new Float32Array(NR * 2);
  for (const r of roads) rTE[r.id * 2] = rTE[r.id * 2 + 1] = Math.min(TURN_R, Math.max(2, 0.5 * Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z) - 0.5));
  const trIn = (r, d) => rTE[r * 2 + (d > 0 ? 1 : 0)];      // before the node a vehicle travelling in direction d arrives at
  const trOut = (r, d) => rTE[r * 2 + (d > 0 ? 0 : 1)];     // after the node it comes from
  const laneModels = new Array(NR * 2);    // laneModel(road, d) per (road, direction); read only while building the tables
  let NK = 0;
  for (const r of roads) {
    const id = r.id;
    const dx = r.b.x - r.a.x, dz = r.b.z - r.a.z, L = Math.hypot(dx, dz);
    rAx[id] = r.a.x; rAz[id] = r.a.z; rBx[id] = r.b.x; rBz[id] = r.b.z;
    rFx[id] = dx / L; rFz[id] = dz / L; rLen[id] = L;
    for (let di = 0; di < 2; di++) {
      const lm = laneModels[id * 2 + di] = laneModel(r, di === 0 ? 1 : -1);
      rNC[id * 2 + di] = lm.nCar; rNL[id * 2 + di] = lm.nCar > 0 ? lm.nSlots : 0;
      rKey[id * 2 + di] = NK; NK += rNL[id * 2 + di];
    }
    const sg = RQ.segs[id];                   // heights: the profile, else ya -> yb linear; +0.03 above the paving
    rYa[id] = sg.ya + 0.03; rYb[id] = sg.yb + 0.03;
    rYlo[id] = Math.min(rYa[id], rYb[id]); rYhi[id] = Math.max(rYa[id], rYb[id]);
    rSpd[id] = r.speed ?? plan.ROAD_TYPES[r.type].speed;
    rOne[id] = r.oneway ? 1 : 0;
    rTyp[id] = r.type === 'street' ? 0 : r.type === 'avenue' ? 1 : 2;
    rWt[id] = r.type === 'street' ? 1 : r.type === 'avenue' ? 3 : r.kind === 'ramp' ? 3 : 6 * Math.max(1, ((r.lanesF ?? r.lanes / 2) + (r.lanesB ?? r.lanes / 2)) / 4); // per-length weight: arterial ~1 car / 13 m / lane, avenue ~25 m, street ~50 m
    rAxi[id] = Math.abs(rFx[id]) >= Math.abs(rFz[id]) ? 0 : 1;
    rFrom[id] = r.from; rTo[id] = r.to;
  }
  rKey[NR * 2] = NK;
  for (let r = 0, k = 0; r < NR; r++) {    // pack the profiles in road id order
    rPf[r] = k;
    for (const p of RQ.segs[r].profile || []) {
      pfS[k] = p.s; pfY[k] = p.y + 0.03;
      rYlo[r] = Math.min(rYlo[r], pfY[k]); rYhi[r] = Math.max(rYhi[r], pfY[k]); k++;
    }
    rPf[r + 1] = k;
  }
  const kRoad = new Int32Array(NK), kDir = new Int8Array(NK), kLane = new Uint8Array(NK), kOff = new Float32Array(NK);   // decode a lane key / its lateral offset
  for (let q = 0; q < NR * 2; q++) {
    const lm = laneModels[q];
    for (let k = 0; k < rNL[q]; k++) { const key = rKey[q] + k; kRoad[key] = q >> 1; kDir[key] = (q & 1) ? -1 : 1; kLane[key] = k; kOff[key] = lm.off(k); }
  }
  laneModels.length = 0;
  // roads that meet another road at an acute angle (merge / diverge / oblique approach) or pass within carriageway clearance without a shared node:
  // on those overlap zones (+-20 m around the acute endpoint or crossing point), straight-driving vehicles must not skip the dynamic hard guard or throttle the probe
  const rOvMask = new Uint32Array(NR);
  const rInvLen32 = new Float32Array(NR);
  const rHasLC = new Uint8Array(NR * 2);
  const rHasBlk = new Uint8Array(NR * 2);
  const rIsRamp = new Uint8Array(NR);
  for (let r = 0; r < NR; r++) {
    rInvLen32[r] = 32 / Math.max(1e-3, rLen[r]);
    if (roads[r].kind === 'ramp') rIsRamp[r] = 1;
  }
  const inOverlap = (r, d, s) => {
    const m = rOvMask[r];
    if (m === 0) return false;
    const sAB = d > 0 ? s : rLen[r] - s;
    const b = (sAB * rInvLen32[r]) | 0;
    return (m & (1 << (b < 0 ? 0 : b > 31 ? 31 : b))) !== 0;
  };
  {
    const markOv = (r, s, rad = 22) => {
      const L = rLen[r];
      if (L <= 40) { rOvMask[r] = 0xffffffff; return; }
      const b0 = Math.max(0, Math.min(31, ((s - rad) * rInvLen32[r]) | 0));
      const b1 = Math.max(0, Math.min(31, ((s + rad) * rInvLen32[r]) | 0));
      let m = rOvMask[r];
      for (let b = b0; b <= b1; b++) m |= (1 << b);
      rOvMask[r] = m >>> 0;
    };
    const ptSegT = (px, pz, ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
      const ex = px - (ax + t * dx), ez = pz - (az + t * dz);
      return [ex * ex + ez * ez, t];
    };
    const segCrossTU = (ax, az, bx, bz, cx, cz, dx, dz) => {
      const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz;
      const den = d1x * d2z - d1z * d2x;
      if (Math.abs(den) < 1e-6) return null;
      const t = ((cx - ax) * d2z - (cz - az) * d2x) / den;
      const u = ((cx - ax) * d1z - (cz - az) * d1x) / den;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
    };
    for (let r = 0; r < NR; r++) {
      const pad = 0.5 * roads[r].width + 14;
      const x0 = Math.min(rAx[r], rBx[r]) - pad, x1 = Math.max(rAx[r], rBx[r]) + pad;
      const z0 = Math.min(rAz[r], rBz[r]) - pad, z1 = Math.max(rAz[r], rBz[r]) + pad;
      const near = RQ.roadsInRect(x0, x1, z0, z1);
      const yMinA = rYlo[r], yMaxA = rYhi[r];
      for (let q = 0; q < near.length; q++) {
        const r2 = near[q];
        if (r2 <= r) continue;
        if (yMinA > rYhi[r2] + LV_DY || rYlo[r2] > yMaxA + LV_DY) continue;
        const fa = rFrom[r], ta = rTo[r], fb = rFrom[r2], tb = rTo[r2];
        const sn = (fa === fb || fa === tb) ? fa : (ta === fb || ta === tb) ? ta : -1;
        if (sn >= 0) {
          const s1 = fa === sn ? 1 : -1, s2 = fb === sn ? 1 : -1;
          const dot = (s1 * rFx[r]) * (s2 * rFx[r2]) + (s1 * rFz[r]) * (s2 * rFz[r2]);
          if (dot > 0.25) {
            const sinA = Math.sqrt(Math.max(0.05, 1 - dot * dot));
            const rad = Math.min(80, Math.max(22, (0.5 * (roads[r].carriageway + roads[r2].carriageway) + 5) / sinA));
            markOv(r, fa === sn ? 0 : rLen[r], rad);
            markOv(r2, fb === sn ? 0 : rLen[r2], rad);
          } else if (Math.abs(dot) < 0.85 && (roads[r].carriageway > 18 || roads[r2].carriageway > 18)) {
            markOv(r, fa === sn ? 0 : rLen[r], 22);
            markOv(r2, fb === sn ? 0 : rLen[r2], 22);
          }
        } else {
          const cr = segCrossTU(rAx[r], rAz[r], rBx[r], rBz[r], rAx[r2], rAz[r2], rBx[r2], rBz[r2]);
          if (cr) {
            markOv(r, cr[0] * rLen[r]);
            markOv(r2, cr[1] * rLen[r2]);
          } else if (!(roads[r].chainId && roads[r].chainId === roads[r2].chainId)) {
            const thr = 0.5 * (roads[r].carriageway + roads[r2].carriageway) + 2.5, thr2 = thr * thr;
            const p1 = ptSegT(rAx[r], rAz[r], rAx[r2], rAz[r2], rBx[r2], rBz[r2]);
            const p2 = ptSegT(rBx[r], rBz[r], rAx[r2], rAz[r2], rBx[r2], rBz[r2]);
            const p3 = ptSegT(rAx[r2], rAz[r2], rAx[r], rAz[r], rBx[r], rBz[r]);
            const p4 = ptSegT(rBx[r2], rBz[r2], rAx[r], rAz[r], rBx[r], rBz[r]);
            if (p1[0] < thr2) { markOv(r, 0); markOv(r2, p1[1] * rLen[r2]); }
            if (p2[0] < thr2) { markOv(r, rLen[r]); markOv(r2, p2[1] * rLen[r2]); }
            if (p3[0] < thr2) { markOv(r, p3[1] * rLen[r]); markOv(r2, 0); }
            if (p4[0] < thr2) { markOv(r, p4[1] * rLen[r]); markOv(r2, rLen[r2]); }
          }
        }
      }
    }
  }
  const laneEnter = new Uint32Array(NK);     // usage audit (see _debug.laneEnter)
  const kBlk = new Uint8Array(NK);           // lane has a fixed obstacle (pole, sign, pier) on its line: filled once the static colliders are known
  const laneKey = (r, d, k) => rKey[r * 2 + (d > 0 ? 0 : 1)] + k;
  // merge nodes (roadsV2): the leg that is a one-way ramp ending at a `merge` node gives way to the main line (lowest priority, RFC 0001 B.7)
  const NODE_KEEP = new Uint8Array(NI);   // nodes where a straight-through vehicle keeps its lane index
  for (let n = 0; n < NI; n++) { const kk = ints[n].kind; NODE_KEEP[n] = kk === 'shape' || kk === 'merge' || kk === 'diverge' || (kk === 'grade' && ints[n].roads.length === 2) ? 1 : 0; }   // (a two-arm `grade` node is only the foot of a bridge)
  const rYield = new Uint8Array(NR);
  for (const r of roads) if (r.oneway && r.kind === 'ramp' && ints[r.to].kind === 'merge') rYield[r.id] = 1;
  /** surface height (incl. +0.03) at distance s along road r travelling in direction d (s counted from the start of that direction) */
  const rYs = (r, d, s) => {
    const k0 = rPf[r], k1 = rPf[r + 1];
    if (k0 === k1) return d > 0 ? rYa[r] + (rYb[r] - rYa[r]) * s / rLen[r] : rYb[r] + (rYa[r] - rYb[r]) * s / rLen[r];
    const u = d > 0 ? s : rLen[r] - s;     // profile s is measured from a (same piecewise-linear rule as roadQuery yAt)
    if (u <= pfS[k0]) return pfY[k0];
    for (let k = k0 + 1; k < k1; k++) if (u <= pfS[k]) return pfY[k - 1] + (pfY[k] - pfY[k - 1]) * (u - pfS[k - 1]) / ((pfS[k] - pfS[k - 1]) || 1);
    return pfY[k1 - 1];
  };
  // surface height on a parking site's driveway: road, up the dropped kerb, then the driveway slab / car park paving
  const siteY = (st, x, z) => {
    const ry = rYs(st.r, st.d, st.s), u = ((x - st.lx) * st.nx + (z - st.lz) * st.nz - st.edge + 0.9) / 1.2;
    return u <= 0 ? ry : u >= 1 ? DRIVE_Y : ry + (DRIVE_Y - ry) * u;
  };
  const cum = new Float64Array(NR);
  let cumTotal = 0;
  for (let r = 0; r < NR; r++) { cumTotal += rLen[r] < 32 ? 0 : rLen[r] * rWt[r]; cum[r] = cumTotal; }   // (no random spawns on very short links: not enough room clear of both junctions; they stay routable)

  // Signalised nodes and stop-line distance (from node centre) per approach (road, travel direction), RFC 0001 B.7:
  // half width of the widest road crossing the approach (roadQuery.approaches of the node, |cos| < 0.7) + 2 m (never inside the turn start TURN_R).
  const ixSig = new Uint8Array(NI);
  const ixStop = new Float32Array(NR * 2);
  for (let n = 0; n < NI; n++) {
    if (sig && sig.has(n)) ixSig[n] = 1;
    const legs = RQ.approaches(n);
    for (const a of legs) {
      let c = 6;
      for (const b of legs) if (Math.abs(a.heading.x * b.heading.x + a.heading.z * b.heading.z) < 0.7) c = Math.max(c, roads[b.roadId].width / 2);
      if (a.inbound) ixStop[a.roadId * 2 + (a.dirIn > 0 ? 0 : 1)] = Math.max(c + 2, TURN_R + 1.5);
      // roadsV2: the 8-lane axis and the boulevard are wider than TURN_R reaches: a vehicle held before its turn would stand in their outer lanes (issue #114)
      if (c > 16.5 && NODE_KEEP[n] === 0) {
        const e = a.roadId * 2 + (roads[a.roadId].to === n ? 1 : 0);
        rTE[e] = Math.max(rTE[e], Math.min(c + 0.5, rLen[a.roadId] - rTE[e ^ 1] - 1));
      }
    }
  }
  const stCache = new Int8Array(NI * 2), stStamp = new Int32Array(NI * 2).fill(-1);
  let frameNo = 0;
  // 0 green, 1 yellow, 2 red for a vehicle entering node n on road r (ctx.signals.stateApproach: the phase of that leg, RFC 0001 B.7); cached per frame
  function lightState(n, r) {
    if (NORED) return 0;
    const k = n * 2 + (sig.phaseAxis(n, r) === 'x' ? 0 : 1);
    if (stStamp[k] !== frameNo) {
      const st = sig.stateApproach(n, r);
      stCache[k] = st === 'green' ? 0 : st === 'yellow' ? 1 : 2;
      stStamp[k] = frameNo;
    }
    return stCache[k];
  }

  // Travel direction of road r in direction d (+1: a->b, -1: b->a)
  const tdx = (r, d) => (d > 0 ? rFx[r] : -rFx[r]);
  const tdz = (r, d) => (d > 0 ? rFz[r] : -rFz[r]);
  const startX = (r, d) => (d > 0 ? rAx[r] : rBx[r]);
  const startZ = (r, d) => (d > 0 ? rAz[r] : rBz[r]);

  // ---------------- Vehicle state (struct of arrays) ----------------
  const vKind = new Uint8Array(N), vIdx = new Int32Array(N);
  const vRoad = new Int32Array(N), vDir = new Int8Array(N), vLane = new Uint8Array(N);
  const vS = new Float32Array(N), vV = new Float32Array(N);
  const vLen = new Float32Array(N), vFac = new Float32Array(N);
  const vNRoad = new Int32Array(N), vNDir = new Int8Array(N), vNLane = new Uint8Array(N);
  const vNVT = new Float32Array(N);          // speed limit for the turn at the end of this road
  const vInTurn = new Uint8Array(N);
  const vGo = new Uint8Array(N);             // committed to cross the stop line (yellow / too close to stop)
  const vWait = new Float32Array(N);         // time held for a full target lane
  const vBrk = new Uint8Array(N);            // brake lights on
  const vSrcKey = new Int32Array(N);         // lane key the current turn started from
  const vSrcRoad = new Int32Array(N), vSrcNode = new Int32Array(N);
  const vNTK = new Uint8Array(N);            // planned manoeuvre at the end of this road: 0 straight, 1 kerb-side turn, 2 far-side turn / U-turn
  const vLatD = new Float32Array(N);         // lane change in progress: lateral offset (m) still to close, relative to the lane centre line
  const vLatR = new Float32Array(N);         // lateral speed (m/s) of that lane change
  const vLcOld = new Uint8Array(N), vLcBlk = new Float32Array(N), vLcCD = new Float32Array(N);   // lane left / time the guard held the lateral move / cooldown before the next change
  const vAct = new Uint8Array(N).fill(1);    // simulated at all (setDensity)
  const vLeave = new Uint8Array(N);          // density reduced: keeps driving until it is outside the drawn range, then goes inactive
  const vPend = new Uint8Array(N);           // density raised: waits for a free spot outside the drawn range to join
  const vCol = new Float32Array(N * 3);
  // trips / dwell / LOD
  const vGoal = new Uint8Array(N), vPhase = new Uint8Array(N);           // goal active; trip phase (0: to hub, 1: to block)
  const vGX = new Float32Array(N), vGZ = new Float32Array(N);
  const vArr = new Uint8Array(N), vDw = new Float32Array(N), vDwT = new Float32Array(N); // arrived (wants to stop) / dwell time left / planned dwell
  const vWake = new Float32Array(N);                                    // sim time at which a roaming garbage truck heads for its next stop
  const vAcc = new Float32Array(N), vFar = new Uint8Array(N);           // dt accumulated while skipped (LOD) / beyond the full-rate range
  const vApp = new Uint8Array(N);                                       // ride-hailing app colour index
  const tP = new Float32Array(N * 8);        // cubic Bezier: P0,P1,P2,P3 (x,z)
  const tL = new Float32Array(N), tProg = new Float32Array(N), tVT = new Float32Array(N);
  const tY0 = new Float32Array(N), tY1 = new Float32Array(N);
  const tLegIn = new Int32Array(N), tLegOut = new Int32Array(N);   // turns touching a profiled road: the two legs (road * 2 + di); tLegIn -1 = plain tY0 -> tY1
  const keyOf = new Int32Array(N), order = new Int32Array(N), leadOf = new Int32Array(N);
  const bucket = new Int32Array(NK + 1), cursor = new Int32Array(NK + 1);
  const tailBack = new Float32Array(NK), tailV = new Float32Array(NK);   // rear of the last car in a lane
  const pendP = new Float32Array(NK).fill(1e9);                           // least turn progress (0..1) of the cars mid-turn into a lane
  const pendTo = new Uint8Array(NK);                                      // cars mid-turn heading into a lane
  const turnSrc = new Float32Array(NK);                                   // min turn progress of cars leaving a lane

  // ---------------- Routing ----------------
  // Choose the road to take at the end node of the vehicle's current road.
  // Does the planned turn (vNRoad/vNDir/vNLane of i) sweep the vehicle's footprint through a fixed collider?
  function turnBlocked(i) {
    const o = i * 8, li = vLen[i], wi = vWid[i];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10, mu = 1 - u;
      const b0 = mu * mu * mu, b1 = 3 * mu * mu * u, b2 = 3 * mu * u * u, b3 = u * u * u;
      const d0 = -3 * mu * mu, d1 = 3 * mu * mu - 6 * mu * u, d2 = 6 * mu * u - 3 * u * u, d3 = 3 * u * u;
      const x = b0 * tP[o] + b1 * tP[o + 2] + b2 * tP[o + 4] + b3 * tP[o + 6];
      const z = b0 * tP[o + 1] + b1 * tP[o + 3] + b2 * tP[o + 5] + b3 * tP[o + 7];
      const tx = d0 * tP[o] + d1 * tP[o + 2] + d2 * tP[o + 4] + d3 * tP[o + 6];
      const tz = d0 * tP[o + 1] + d1 * tP[o + 3] + d2 * tP[o + 5] + d3 * tP[o + 7];
      const l = Math.hypot(tx, tz) || 1;
      const a = SC.vehAt(x, z);
      if (a && staticGap(a, x, z, tx / l, tz / l, li, wi, tY0[i] + (tY1[i] - tY0[i]) * u) < 0.2) return true;
    }
    return false;
  }
  // bus stops (ctx.busStops, src/props/busStops.js): buses in the kerb lane pull up, wait BUS_DWELL s and go on. busAt = front of the bus there, m along travel.
  let busServed = 0, busLate = 0;
  let busAvg = 3;      // m/s, measured (stops included)
  const BUS_DWELL = 9, busAt = new Float32Array(NR * 2).fill(-1), busSkip = new Int32Array(N).fill(-1), busT = new Float32Array(N);
  const busStopOf = new Int32Array(NR * 2).fill(-1);      // index in ctx.busStops of the stop on a leg
  (ctx.busStops || []).forEach((b, n) => { if (Math.max(Math.abs(b.x), Math.abs(b.z)) > plan.HALF - 3) return;      // outer side of the rim road: beyond the edge of the walkable world, not served
    const q = b.road * 2 + (b.dir > 0 ? 0 : 1); busAt[q] = b.s + 4.5; busStopOf[q] = n; });
  // bus lines (busLines.js): every bus runs on one; vLine = line, vLeg = its place in line.legs, -1 = pushed off the line (finds its way back)
  let busNet = null, rider = -1, riderHide = false, busCall = null;      // rider: the bus the player sits in; busCall: { stop, line, i, n, jump } bus i is to start a little before that stop
  const vLine = new Int16Array(N).fill(-1), vLeg = new Int32Array(N).fill(-1), vLegOld = new Int32Array(N), busHold = new Float32Array(N);
  const legNow = (i) => vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1);
  function busSync(i) {                      // the bus is on a new leg: where on its line is that?
    const L = busNet.lines[vLine[i]].legs, n = L.length, q = legNow(i), k = vLeg[i];
    if (k >= 0) { vLegOld[i] = k; for (const o of [0, 1, n - 1]) if (L[(k + o) % n] === q) { vLeg[i] = (k + o) % n; return; } }
    let best = -1; for (let o = 0; o < n; o++) if (L[(vLegOld[i] + o) % n] === q) { best = (vLegOld[i] + o) % n; break; }
    vLeg[i] = best;
  }
  function busNext(i) {                      // road along the line, or back to it
    busSync(i);
    const L = busNet.lines[vLine[i]].legs, n = L.length, r = vRoad[i], node = vDir[i] > 0 ? rTo[r] : rFrom[r];
    let l = -1;
    if (vLeg[i] >= 0) l = L[(vLeg[i] + 1) % n];
    else {
      let gr = -1, gn = -1, goal = -1, bc = 1e9;      // the leg ahead that is reached soonest, entered at its start
      for (let o = 2; o <= 8; o += 2) {
        const g = L[(vLegOld[i] + o) % n], a = g >> 1, m = g & 1 ? rTo[a] : rFrom[a], T = router.table(m, a), c = (T.leg ? T.leg[legNow(i)] : T[node]) - o * 6;
        if (c < bc) { bc = c; goal = g; gr = a; gn = m; }
      }
      if (gr < 0) return false;
      if (gn === node && gr !== r && TR.ok(node, r, gr)) l = goal;
      else { const q = router.next(node, r, router.table(gn, gr), rng, ALLOW_FN[BUS], null, 0); if (q < 0 || q === r) return false; l = q * 2 + (rFrom[q] === node ? 0 : 1); }
    }
    setNext(i, l >> 1, l & 1 ? -1 : 1, randLane(l >> 1, l & 1 ? -1 : 1, BUS));
    return true;
  }
  function buildBusNet() {
    const stops = ctx.busStops || []; if (!stops.length) return;
    const memo = new Map(), keep = [vRoad[0], vDir[0], vLane[0], vKind[0], vLen[0], vWid[0]];
    // dry run of the turn with a bus body (slot 0 is borrowed: no vehicle has been placed yet)
    const may = (a, b) => {
      const n = a & 1 ? rFrom[a >> 1] : rTo[a >> 1]; if (!TR.ok(n, a >> 1, b >> 1)) return false;
      const key = a * NR * 2 + b; let ok = memo.get(key);
      if (ok === undefined) { vKind[0] = BUS; vLen[0] = DIM[BUS].L; vWid[0] = DIM[BUS].W; vRoad[0] = a >> 1; vDir[0] = a & 1 ? -1 : 1; vLane[0] = randLane(a >> 1, vDir[0], BUS); const d = b & 1 ? -1 : 1; setNext(0, b >> 1, d, randLane(b >> 1, d, BUS)); memo.set(key, ok = !turnBlocked(0)); }
      return ok;
    };
    const al = K_ALLOW[BUS];
    busNet = createBusLines(plan, { stops, stopOn: busStopOf, stopAt: busAt, may, cost: (l) => { const r = l >> 1, k = roads[r].kind; return (l & 1 && rOne[r]) || rNC[l] === 0 || k === 'boulevard' || k === 'connector' ? 0 : al[rTyp[r]] * (rIsRamp[r] ? 1.8 : 1); },
      side: (l) => { const r = l >> 1; return (l & 1 && rOne[r]) || rNC[l] === 0 || al[rTyp[r]] > 0 ? 0 : 3; } });
    [vRoad[0], vDir[0], vLane[0], vKind[0], vLen[0], vWid[0]] = keep;
    if (!busNet.lines.length) busNet = null;
  }
  const lineLoad = new Int32Array(64);
  /** starting place for bus i: a leg of the line that has the fewest buses for its length around the viewer, or upstream of a stop somebody waits at */
  const busSpot = { r: 0, d: 1, s: 0 };
  function busPlace(i, near) {
    const LS = busNet.lines;
    if (busCall && near) {
      const L = LS[busCall.line], q = L.stops[busCall.j], back = busCall.jump ? 7 + rng() * (36 + busCall.n * 8) : 120 + rng() * 220, m = (q.at - back + L.len) % L.len;
      let k = L.legs.length - 1; while (k > 0 && L.cum[k] > m) k--;
      const r = L.legs[k] >> 1, s = m - L.cum[k]; if (busCall.jump && busCall.n < 6 && k !== q.k) return false;      // past the lights before the stop, if there is room
      if (s < TURN_R + (busCall.jump ? 5.5 : 8) || s > rLen[r] - 26) return false;
      vLine[i] = L.id; vLeg[i] = vLegOld[i] = k; busSpot.r = r; busSpot.d = L.legs[k] & 1 ? -1 : 1; busSpot.s = s; return true;
    }
    lineLoad.fill(0); for (const j of busList) if (vAct[j] && j !== i && vLine[j] >= 0 && vLen[j] > 0) lineLoad[vLine[j]]++;
    let best = -1, bk = 0, bw = 1e9;
    for (let t = 0; t < 14; t++) {
      const L = LS[Math.floor(rng() * LS.length)], k = Math.floor(rng() * L.legs.length), r = L.legs[k] >> 1; if (rLen[r] < 60 || K_ALLOW[BUS][rTyp[r]] <= 0) continue;      // (not on a small street)
      if (near && (((rAx[r] + rBx[r]) / 2 - viewX) ** 2 + ((rAz[r] + rBz[r]) / 2 - viewZ) ** 2 > bubbleR * bubbleR)) continue;
      const w = lineLoad[L.id] / L.len; if (w < bw) { bw = w; best = L.id; bk = k; }
    }
    if (best < 0) return false;
    const l = LS[best].legs[bk]; vLine[i] = best; vLeg[i] = vLegOld[i] = bk; busSpot.r = l >> 1; busSpot.d = l & 1 ? -1 : 1; busSpot.s = TURN_R + 5 + rng() * Math.max(1, rLen[l >> 1] - 32 - TURN_R - 5); return true;
  }
  const busList = [];
  const busAlong = (i) => { const L = busNet.lines[vLine[i]], k = vLeg[i]; return k < 0 ? -1 : (L.cum[k] + (vInTurn[i] ? 0 : vS[i]) + 0.5 * vLen[i]) % L.len; };      // front of the bus, metres round the loop
  function chooseNext(i) {
    for (let t = 0; t < 8; t++) { if (!(t < 4 && vKind[i] === BUS && vLine[i] >= 0 && busNext(i))) pickNext(i); if (!turnBlocked(i)) return true; }
    return false;                           // every random pick is blocked: keep the last one and wait
  }
  const cw = new Float64Array(Math.max(8, ...ints.map(n => n.roads.length)));   // junction degree can exceed 4 (roadsV2 merges / boulevard T-junctions)
  const TR = createTurnRules(plan, -SIDE);                                  // roadsV2: ramps belong to one carriageway, right-in right-out tees (turns.js)
  const rEnter = (rid, n) => rOne[rid] === 0 || rFrom[rid] === n;           // may a vehicle enter road rid at node n (one-way: only at its a end)
  // roadsV2: legs that end where a vehicle class finds no road it may take (only a U-turn over the double line would be left), per permission
  // set; found by working backwards until nothing changes. Random drivers do not turn into them.
  const TRAPS = new Map();
  function trapsOf(kd) {
    const al = K_ALLOW[kd], key = al.map(v => (v > 0 ? 1 : 0)).join('');
    let t = TRAPS.get(key);
    if (t) return t;
    TRAPS.set(key, t = new Uint8Array(NR * 2));
    for (let more = true; more;) {
      more = false;
      for (let l = 0; l < NR * 2; l++) {
        const r = l >> 1, d = (l & 1) === 0 ? 1 : -1;
        if (t[l] || (d < 0 && rOne[r])) continue;
        const node = d > 0 ? rTo[r] : rFrom[r], list = ints[node].roads;
        if (list.length < 2) continue;                          // world edge: turning round is all there is
        let out = false;
        for (const q of list) if (q !== r && al[rTyp[q]] > 0 && rEnter(q, node) && TR.ok(node, r, q) && !t[q * 2 + (rFrom[q] === node ? 0 : 1)]) { out = true; break; }
        if (!out) { t[l] = 1; more = true; }
      }
    }
    return t;
  }
  function pickNext(i) {
    if (MANAGED[vKind[i]] && vTgt[i] >= 0 && routeNext(i)) return;
    const r = vRoad[i], d = vDir[i], kd = vKind[i];
    const node = d > 0 ? rTo[r] : rFrom[r];
    const list = ints[node].roads;
    const al = K_ALLOW[kd];
    const traps = TR.any ? trapsOf(kd) : null;
    const goal = vGoal[i] === 1;
    const d0 = goal ? Math.hypot(ints[node].x - vGX[i], ints[node].z - vGZ[i]) : 0;
    let wsum = 0;
    for (let q = 0; q < list.length; q++) {
      const rid = list[q];
      let w = 0;
      if (rid !== r && rEnter(rid, node) && TR.ok(node, r, rid)) {
        w = rWt[rid] * al[rTyp[rid]];
        if (traps !== null && traps[rid * 2 + (rFrom[rid] === node ? 0 : 1)] === 1) w = 0;
        if (w > 0) {                                  // random walkers also prefer to go straight (fewer junction conflicts)
          const ndc = rFrom[rid] === node ? 1 : -1, tx1 = tdx(r, d), tz1 = tdz(r, d), tx2 = tdx(rid, ndc), tz2 = tdz(rid, ndc);
          if (kd === BUS && busAt[rid * 2 + (ndc > 0 ? 0 : 1)] > 0) w *= 5;      // buses keep to the roads with stops
          if (rIsRamp[rid]) w *= 2.5;
          else if (tx1 * tx2 + tz1 * tz2 > 0.97) w *= WALK_STRAIGHT;
          else if (SIDE * (tz1 * tx2 - tx1 * tz2) <= 0) w *= WALK_FAR;
        }
        if (goal && w > 0) {
          const fn = ints[rFrom[rid] === node ? rTo[rid] : rFrom[rid]];
          const d1 = Math.hypot(fn.x - vGX[i], fn.z - vGZ[i]);
          w *= d1 < d0 - 1 ? 6 : d1 > d0 + 1 ? 0.25 : 1;
        }
      }
      cw[q] = w; wsum += w;
    }
    let nr = r, nd = -d;                    // dead end (or nothing allowed for this kind): U-turn onto the other carriageway (never on a one-way road)
    if (wsum > 0) {
      let x = rng() * wsum, last = -1;
      for (let q = 0; q < list.length; q++) {
        if (cw[q] <= 0) continue;
        last = list[q];
        x -= cw[q];
        if (x <= 0) break;
      }
      nr = last;
      nd = rFrom[nr] === node ? 1 : -1;
    } else if (rOne[r] || (TR.any && list.length > 1)) {  // one-way road / roadsV2 junction: does not turn round, take any exit that may be entered (class permissions waived)
      let ex = -1;
      for (let q = 0; q < list.length; q++) if (list[q] !== r && rEnter(list[q], node) && TR.ok(node, r, list[q])) { ex = list[q]; break; }
      if (ex >= 0) { nr = ex; nd = rFrom[ex] === node ? 1 : -1; } else { nr = r; nd = d; flow.noExit++; }
    }
    setNext(i, nr, nd, randLane(nr, nd, kd));
  }
  function setNext(i, nr, nd, k) {
    const r = vRoad[i], d = vDir[i];
    const node = d > 0 ? rTo[r] : rFrom[r];
    const tx1 = tdx(r, d), tz1 = tdz(r, d), tx2 = tdx(nr, nd), tz2 = tdz(nr, nd);
    const c = tx1 * tx2 + tz1 * tz2;
    // roadsV2 chain / ramp nodes (shape, merge, diverge): going on in a straight line keeps the lane (random lanes would make every 30 m chord
    // node a lane-crossing weave); parking-driveway lanes and kerb-bound kinds are chosen by their callers
    if (c > 0.97 && NODE_KEEP[node] === 1 && !K_KERB[vKind[i]] && !(vSite[i] >= 0 && nr === sites[vSite[i]].r)) k = freeLane(nr, nd, Math.min(vLane[i], rNC[nr * 2 + (nd > 0 ? 0 : 1)] - 1));
    if (rIsRamp[r] && !rIsRamp[nr] && !K_2W[vKind[i]]) k = freeLane(nr, nd, rNC[nr * 2 + (nd > 0 ? 0 : 1)] - 1);   // off a ramp: into the kerb lane, change lanes later
    vNRoad[i] = nr; vNDir[i] = nd; vNLane[i] = k;
    const leftTurn = SIDE * (tz1 * tx2 - tx1 * tz2) > 0; // true = kerb-side turn (tight); left of travel = (tz, -tx)
    // kerb-side turns (right in right-hand traffic, left in left-hand) are tight (slow), far-side turns wide; straight through an
    // uncontrolled junction only slows slightly
    vNTK[i] = c > 0.97 ? 0 : c <= -0.5 ? 3 : leftTurn ? 1 : 2;
    vNVT[i] = c > 0.97 ? (ixSig[node] ? 99 : 0.8 * rSpd[r])
      : c > 0.5 ? (leftTurn ? 8 : 10)
      : c > -0.5 ? (leftTurn ? 5.5 : 7.5)
      : 3.5;
    planTurn(i);
  }

  // Route re-plan (no teleport): the target lane stays full, so pick another lane of the same road or another
  // exit of this junction that has room now. Returns true if the plan changed.
  function replan(i) {
    const r = vRoad[i], d = vDir[i];
    const node = d > 0 ? rTo[r] : rFrom[r];
    const list = ints[node].roads;
    let bestNr = -1, bestNd = 0, bestK = 0, bestRoom = -1;
    for (const rid of list) {
      if (rid === r || (vLine[i] >= 0 && rid !== vNRoad[i] && (i === rider || vWait[i] < 11))) continue;      // buses stay on their line as long as they can, the player's always
      if (K_ALLOW[vKind[i]][rTyp[rid]] <= 0 || !rEnter(rid, node) || !TR.ok(node, r, rid)) continue;
      const nd = rFrom[rid] === node ? 1 : -1;
      for (let k = 0; k < rNL[rid * 2 + (nd > 0 ? 0 : 1)]; k++) {
        if (!laneOK(rid, nd, k, vKind[i])) continue;
        if (rid === vNRoad[i] && k === vNLane[i]) continue;
        const nk = laneKey(rid, nd, k);
        if (kBlk[nk] || (pendTo[nk] && pendP[nk] < PEND_FREE)) continue;
        const room = Math.min(tailBack[nk], 60) + 0.1 * rng();
        if (room > TURN_R + vLen[i] + 4 && room > bestRoom) { bestRoom = room; bestNr = rid; bestNd = nd; bestK = k; }
      }
    }
    if (bestNr < 0) return false;
    setNext(i, bestNr, bestNd, bestK);
    return true;
  }

  // Begin the intersection manoeuvre: Bezier from the incoming lane point
  // (TURN_R before the node) to the outgoing lane point (TURN_R after it).
  // Two-wheelers ride in a bike strip at the kerb edge of their lane: cars drive past them instead of queueing behind them
  const laneOff = (r, d, k) => kOff[rKey[r * 2 + (d > 0 ? 0 : 1)] + k];
  // lane choice: two-wheelers use the kerb slot (street: their own strip), heavy vehicles the kerb car lane, the rest any car lane
  // heavy vehicles keep to the kerb lane, except on 3+ lane carriageways (roadsV2) where the next lane in is theirs: their long, wide bodies swing into the kerb-side furniture on bends
  const kerbLane = (r, d, kd) => { const q = r * 2 + (d > 0 ? 0 : 1); return K_2W[kd] ? rNL[q] - 1 : K_HEAVY[kd] && rNC[q] >= 3 ? rNC[q] - 2 : rNC[q] - 1; };
  const laneOK = (r, d, k, kd) => { const q = r * 2 + (d > 0 ? 0 : 1); return K_2W[kd] ? k === rNL[q] - 1 : k < rNC[q] && (!K_HEAVY[kd] || k === kerbLane(r, d, kd)); };
  const freeLane = (r, d, k) => {   // k, or the nearest car lane without a fixed obstacle on its line (kBlk)
    const q = r * 2 + (d > 0 ? 0 : 1), b = rKey[q], n = rNC[q];
    if (k >= n || !kBlk[b + k]) return k;
    for (let o = 1; o < n; o++) { if (k - o >= 0 && !kBlk[b + k - o]) return k - o; if (k + o < n && !kBlk[b + k + o]) return k + o; }
    return k;
  };
  const randLane = (r, d, kd) => freeLane(r, d, K_KERB[kd] ? kerbLane(r, d, kd) : Math.floor(rng() * rNC[r * 2 + (d > 0 ? 0 : 1)]));
  function planTurn(i, useLat) {
    const r1 = vRoad[i], d1 = vDir[i], k1 = vLane[i];
    const r2 = vNRoad[i], d2 = vNDir[i], k2 = vNLane[i];
    const t1x = tdx(r1, d1), t1z = tdz(r1, d1);
    const t2x = tdx(r2, d2), t2z = tdz(r2, d2);
    const kd = vKind[i], off1 = laneOff(r1, d1, k1) + (useLat ? vLatD[i] : 0), off2 = laneOff(r2, d2, k2);
    const s1 = rLen[r1] - trIn(r1, d1);
    const bx1 = startX(r1, d1), bz1 = startZ(r1, d1);
    const bx2 = startX(r2, d2), bz2 = startZ(r2, d2);
    // left of travel = (tz, -tx)
    const p0x = bx1 + t1x * s1 + SIDE * t1z * off1, p0z = bz1 + t1z * s1 - SIDE * t1x * off1;
    const p3x = bx2 + t2x * trOut(r2, d2) + SIDE * t2z * off2, p3z = bz2 + t2z * trOut(r2, d2) - SIDE * t2x * off2;
    const o = i * 8;
    tP[o] = p0x; tP[o + 1] = p0z;
    tP[o + 2] = p0x + t1x * TURN_A; tP[o + 3] = p0z + t1z * TURN_A;
    tP[o + 4] = p3x - t2x * TURN_A; tP[o + 5] = p3z - t2z * TURN_A;
    tP[o + 6] = p3x; tP[o + 7] = p3z;
    let L = 0;
    for (let j = 0; j < 6; j += 2) L += Math.hypot(tP[o + j + 2] - tP[o + j], tP[o + j + 3] - tP[o + j + 1]);
    tL[i] = L || 1;
    tVT[i] = vNVT[i];
    tY0[i] = rYs(r1, d1, s1); tY1[i] = rYs(r2, d2, trOut(r2, d2));
    const pf = rPf[r1] !== rPf[r1 + 1] || rPf[r2] !== rPf[r2 + 1];
    tLegIn[i] = pf ? r1 * 2 + (d1 > 0 ? 0 : 1) : -1; tLegOut[i] = r2 * 2 + (d2 > 0 ? 0 : 1);
  }
  const turnCnt = new Uint32Array(8);        // [managed S,K,F,U, other S,K,F,U]
  const nodeCross = new Uint32Array(NI);   // vehicles that entered each junction (throughput audit)
  function startTurn(i, over) {
    vOp[i] = 1;
    const r1 = vRoad[i], d1 = vDir[i], k1 = vLane[i];
    const r2 = vNRoad[i], d2 = vNDir[i], k2 = vNLane[i];
    if (vLatD[i] !== 0) { planTurn(i, true); vLatD[i] = 0; }   // lane change not finished: the turn starts from where the car really is
    vSrcKey[i] = laneKey(r1, d1, k1);
    vSrcRoad[i] = r1;
    vSrcNode[i] = d1 > 0 ? rTo[r1] : rFrom[r1];
    nodeCross[vSrcNode[i]]++;
    { const t = vNVT[i]; turnCnt[(MANAGED[vKind[i]] ? 0 : 4) + (t >= 12 ? 0 : (t === 8 || t === 5.5) ? 1 : t === 3.5 ? 3 : 2)]++; }
    tProg[i] = over;
    if (r1 === r2 ? TR.ruled(vSrcNode[i]) : !TR.ok(vSrcNode[i], r1, r2)) flow.badTurn++;   // assertion counter: over the double line into / out of a ramp
    if (rOne[r2] && d2 < 0) flow.wrongWay++;                     // assertion counter: nobody may enter a one-way road against its direction
    vRoad[i] = r2; vDir[i] = d2; vLane[i] = k2;
    if (vLine[i] >= 0) busSync(i);
    vInTurn[i] = 1; vGo[i] = 0; vWait[i] = 0; vTurnAge[i] = 0;
    laneEnter[laneKey(r2, d2, k2)]++;                              // usage audit: vehicles that entered each lane (turn exits / spawns)
    pendTo[laneKey(r2, d2, k2)] = 1;
  }

  function finishTurn(i) {
    vOp[i] = 5;
    const over = tProg[i] - tL[i];
    vS[i] = trOut(vRoad[i], vDir[i]) + Math.max(0, over);
    vInTurn[i] = 0;
    checkGoal(i);
    chooseNext(i);
  }

  // ---------------- Spawn ----------------
  function pickRoad() {
    const x = rng() * cumTotal;
    let lo = 0, hi = NR - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m; }
    return lo;
  }
  // ---------------- Facilities & trip goals ----------------
  let simT = 0;                              // sim seconds (own clock)
  const vGoalExp = new Float32Array(N);
  function nearestRoad(x, z, kd) {            // nearest road centre line (allowed for kind kd when kd >= 0): { r, s, x, z }
    let best = 1e18, br = -1, bs = 0, bx = 0, bz = 0;
    for (let r = 0; r < NR; r++) {
      if (kd >= 0 && K_ALLOW[kd][rTyp[r]] <= 0) continue;
      const t = Math.min(rLen[r], Math.max(0, (x - rAx[r]) * rFx[r] + (z - rAz[r]) * rFz[r]));
      const px = rAx[r] + rFx[r] * t, pz = rAz[r] + rFz[r] * t;
      const dd = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (dd < best) { best = dd; br = r; bs = t; bx = px; bz = pz; }
    }
    return { r: br, s: bs, x: bx, z: bz };
  }
  const FAC = { depot: [], parking: [], ebike: [], express: [], logistics: [], waste: [], commercial: [], blocks: [], resBlocks: [] };
  const facSource = {};
  {
    const pf = plan.facilities;
    const arr = !pf ? [] : Array.isArray(pf) ? pf : Array.isArray(pf.list) ? pf.list : Array.isArray(pf.items) ? pf.items
      : Object.entries(pf).flatMap(([k, v]) => (Array.isArray(v) ? v.map(f => ({ type: k, ...f })) : []));
    const add = (cat, x, z) => { if (Number.isFinite(x) && Number.isFinite(z)) FAC[cat].push({ x, z }); };
    for (const f of arr) {
      const t = String(f.type ?? f.kind ?? f.id ?? '').toLowerCase();
      const x = f.x ?? f.cx ?? f.pos?.x ?? f.position?.x, z = f.z ?? f.cz ?? f.pos?.z ?? f.position?.z;
      if (/parking_(surface|garage)|^parking/.test(t)) add('parking', x, z);
      else if (/cleaning_depot/.test(t)) add('depot', x, z);
      else if (/ebike/.test(t)) add('ebike', x, z);
      else if (/express/.test(t)) add('express', x, z);
      else if (/logistic/.test(t)) add('logistics', x, z);
      else if (/waste|garbage|refuse/.test(t)) add('waste', x, z);
    }
    for (const k of ['parking', 'ebike', 'express', 'logistics', 'waste']) facSource[k] = FAC[k].length ? 'plan.facilities' : 'fallback';
    // Fallback (plan.facilities missing / category empty): derive sites from the plan's lots
    const useOf = (set, every = 1) => plan.lots.filter((l, n) => set.has(l.use) && n % every === 0);
    const lotsTo = (cat, ls) => { for (const l of ls) add(cat, l.x, l.z); };
    if (!FAC.parking.length) lotsTo('parking', useOf(new Set(['parkingLot', 'parkingGarage'])));
    if (!FAC.ebike.length) lotsTo('ebike', useOf(new Set(['transitStation', 'trainStation', 'convenienceStore'])));
    if (!FAC.express.length) lotsTo('express', [...useOf(new Set(['postOffice'])), ...useOf(new Set(['warehouse']), 7)]);
    if (!FAC.logistics.length) lotsTo('logistics', useOf(new Set(['warehouse']), 3));
    if (!FAC.waste.length) lotsTo('waste', useOf(new Set(['factory']), 12));
    lotsTo('commercial', useOf(new Set(['commercial', 'supermarket', 'shoppingMall', 'departmentStore', 'lifestyleCenter', 'convenienceStore', 'office', 'bank', 'hotel'])));
    for (const b of plan.blocks) {
      if (b.zone === 'park' || b.zone === 'lakePark') continue;
      FAC.blocks.push({ x: b.cx, z: b.cz });
      if (b.zone === 'resLow' || b.zone === 'resHigh') FAC.resBlocks.push({ x: b.cx, z: b.cz });
    }
    if (!FAC.commercial.length) FAC.commercial = FAC.blocks;
    if (!FAC.resBlocks.length) FAC.resBlocks = FAC.blocks;
    for (const k of ['depot', 'parking', 'ebike', 'express', 'logistics', 'waste']) for (const f of FAC[k]) Object.assign(f, nearestRoad(f.x, f.z, -1), { fx: f.x, fz: f.z });
  }
  const HOME_OF = [FAC.parking, FAC.parking, FAC.parking, null, null, null, null, FAC.parking, FAC.express, FAC.logistics, FAC.logistics,
    FAC.express, FAC.express, FAC.ebike, FAC.ebike, FAC.depot, FAC.waste];
  const pickFrom = (a) => a[Math.floor(rng() * a.length)];
  const GOAL_LISTS = [null, [FAC.parking, FAC.blocks], [FAC.ebike, FAC.blocks], [FAC.express, FAC.commercial],
    [FAC.logistics, FAC.commercial], [FAC.waste, FAC.resBlocks], [FAC.blocks, FAC.blocks]];
  // next goal of vehicle i for its current phase (0: hub-type site, 1: block-type site); snapped to a road the kind may use
  function setGoal(i) {
    const kd = vKind[i], mode = K_GOAL[kd];
    vGoal[i] = 0;
    if (!mode) return;
    let lst = GOAL_LISTS[mode][vPhase[i] & 1];
    if (!lst.length) lst = FAC.blocks;
    const t = pickFrom(lst);
    const al = K_ALLOW[kd];
    if (al[0] <= 0 || al[1] <= 0 || al[2] <= 0) { const q = nearestRoad(t.fx ?? t.x, t.fz ?? t.z, kd); vGX[i] = q.x; vGZ[i] = q.z; }
    else { vGX[i] = t.fx ?? t.x; vGZ[i] = t.fz ?? t.z; }
    vGoal[i] = 1; vGoalExp[i] = simT + 420;
  }
  function checkGoal(i) {
    const kd = vKind[i], mode = K_GOAL[kd];
    if (!mode || MANAGED[kd]) return;
    if (vGoal[i] === 0) {
      if (mode === 5 && simT >= vWake[i]) setGoal(i);   // garbage truck roams ~10 min between stops
      return;
    }
    const dx = qX[i] - vGX[i], dz = qZ[i] - vGZ[i];
    if (dx * dx + dz * dz < GOAL_R * GOAL_R) {
      const dw = K_DWELL[kd][vPhase[i] & 1] * (0.7 + 0.6 * rng());
      vDwT[i] = dw; vArr[i] = dw > 0 ? 1 : 0;
      vPhase[i] ^= 1;
      if (mode === 5) { vGoal[i] = 0; vWake[i] = simT + 420 + rng() * 360; } else setGoal(i);
    } else if (simT > vGoalExp[i]) setGoal(i);
  }
  const kindCount = new Int32Array(KIND_COUNT);
  let pX = 0, pY = 0, pZ = 0, pC = 1, pS = 0;   // scratch pose written by poseStraight / poseTurn

  // ---------------- Footprints & spatial index ----------------
  const vWid = new Float32Array(N);
  const vOp = new Uint8Array(N);            // diagnostics (?ovdbg=1): last operation that moved the vehicle: 0 drive, 1 startTurn, 2 unTurn, 3 reverse, 4 lane change, 5 finishTurn
  const ovLog = [], ovSeen = new Set();
  function ovCheck(i) {                      // diagnostics: log the operation behind every NEW vehicle overlap
    const op = vOp[i]; vOp[i] = 0;
    const cx0 = gCell(qX[i], -1), cx1 = gCell(qX[i], 1), cz0 = gCell(qZ[i], -1), cz1 = gCell(qZ[i], 1);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
        if (j === i || Math.abs(qY[i] - qY[j]) > LV_DY) continue;
        const g = obbGap(qX[i], qZ[i], qHx[i], qHz[i], vLen[i], vWid[i], qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]);
        if (g < -0.1) {
          const key = i < j ? i * 8192 + j : j * 8192 + i;
          if (ovSeen.has(key)) continue;
          ovSeen.add(key);
          if (ovLog.length < 80) ovLog.push({ t: +simT.toFixed(1), gap: +g.toFixed(2), i, j, op, opj: vOp[j], ti: vInTurn[i], tj: vInTurn[j], ri: vRoad[i], rj: vRoad[j], di: vDir[i], dj: vDir[j], li: vLane[i], lj: vLane[j], si: +vS[i].toFixed(1), sj: +vS[j].toFixed(1), tpi: +tProg[i].toFixed(1), tpj: +tProg[j].toFixed(1), vi: +vV[i].toFixed(1), vj: +vV[j].toFixed(1), mi: vMode[i], mj: vMode[j], x: Math.round(qX[i]), z: Math.round(qZ[i]), ksame: vSrcKey[i] === vSrcKey[j] ? 1 : 0, rev: vRevLeft[i] > 0 ? 1 : 0, revj: vRevLeft[j] > 0 ? 1 : 0, lat: vLatD[i] !== 0 || vLatD[j] !== 0 ? 1 : 0 });
        }
      }
    }
  }
  const SC = getColliders(ctx); SC.ensure();      // static colliders (buildings, piers, poles ...); vehicles use the carriageway-only grid
  let nBlockedLanes = 0;
  for (let q = 0; q < NR * 2; q++) {              // roadsV2 boulevard props sit inside the kerb lane: such lanes are avoided (spawn, turns, lane changes)
    const r = q >> 1, d = (q & 1) ? -1 : 1, tx = tdx(r, d), tz = tdz(r, d), bx = startX(r, d), bz = startZ(r, d);
    for (let k = 0; k < rNC[q]; k++) {
      const key = rKey[q] + k, off = kOff[key];
      for (let s = 3; s < rLen[r] - 3; s += 2) {
        const x = bx + tx * s + SIDE * tz * off, z = bz + tz * s - SIDE * tx * off;
        const a = SC.vehAt(x, z);
        if (a && staticGap(a, x, z, tx, tz, 4.7, 2.7, rYs(r, d, s)) < 0.1) { kBlk[key] = 1; rHasBlk[q] = 1; nBlockedLanes++; break; }
      }
    }
  }
  const vHitS = new Float32Array(N).fill(1e9);    // distance to the first static collider on the path
  let hitS = 1e9;
  const qX = new Float32Array(N), qZ = new Float32Array(N), qY = new Float32Array(N);       // last known centre (qY: surface height; vehicles on different levels, e.g. a deck over a boulevard, never interact)
  const qHx = new Float32Array(N), qHz = new Float32Array(N);     // last known heading (unit)
  const vHitA = new Float32Array(N), vWhy = new Uint8Array(N);
  const vHit = new Int32Array(N).fill(-1), vGB = new Int32Array(N).fill(-1); // probe blocker / hard-guard blocker
  const vTurnAge = new Float32Array(N);                            // seconds since the vehicle entered its turn
  const vStuckT = new Float32Array(N);                            // consecutive time the hard guard held us
  const vIgn = new Int32Array(N).fill(-1);   // blocker the probe ignores (senior creeping past a standing junior; hard guard still applies)
  const vRevFor = new Int32Array(N).fill(-1), vRevTot = new Float32Array(N), vRevBlk = new Float32Array(N);
  const vRevLeft = new Float32Array(N), vHold = new Float32Array(N); // give-way reverse distance left / hold time after it
  const vRevCool = new Float32Array(N), vRevCount = new Uint16Array(N); // anti-oscillation reverse cooldown (s) / forced-reverse counter
  const vBlkT = new Float32Array(N);                              // time spent held by another vehicle
  const GC = Math.ceil((2 * plan.HALF) / GRID) + 2;
  const gHead = new Int32Array(GC * GC).fill(-1), gNext = new Int32Array(N);
  const gCell = (v, o) => Math.min(GC - 1, Math.max(0, Math.floor((v + plan.HALF) / GRID) + o));
  function gridInsert(i) {
    const c = gCell(qZ[i], 0) * GC + gCell(qX[i], 0);
    gNext[i] = gHead[c]; gHead[c] = i;
  }
  // Does a straight-lane spawn of vehicle i (pose already in q*) fit among the inserted vehicles?
  function spawnClear(i) {
    if (staticGap(SC.vehAt(qX[i], qZ[i]), qX[i], qZ[i], qHx[i], qHz[i], vLen[i], vWid[i], qY[i]) < 1.0) return false;
    const cx0 = gCell(qX[i], -1), cx1 = gCell(qX[i], 1), cz0 = gCell(qZ[i], -1), cz1 = gCell(qZ[i], 1);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
        if (j === i || Math.abs(qY[i] - qY[j]) > LV_DY) continue;
        if (obbGap(qX[i], qZ[i], qHx[i], qHz[i], vLen[i], vWid[i], qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]) < SPAWN_GAP) return false;
      }
    }
    return true;
  }
  // Put vehicle i on a random lane position that overlaps nobody (grid holds the other live vehicles).
  // Viewer / density bubble: centre = player (or orbit target), view test = camera frustum within SPAWN_NEAR
  const SPAWN_NEAR = 380;
  let viewX = 0, viewZ = 0, bubbleR = 1100;
  const fr = new THREE.Frustum(), frM = new THREE.Matrix4(), frS = new THREE.Sphere(new THREE.Vector3(), 7);
  const camP = ctx.camera ? ctx.camera.position : { x: 0, y: 0, z: 0 };
  function inView(x, y, z) {
    const dx = x - camP.x, dz = z - camP.z;
    if (dx * dx + dz * dz > SPAWN_NEAR * SPAWN_NEAR) return false;
    frS.center.set(x, y + 1, z);
    return fr.intersectsSphere(frS);
  }
  const camFar2 = () => { const f = FAR_VIS * (ctx.lod ? ctx.lod.scale : 1); return f * f; };
  // farOnly: only accept spots outside the drawn range (cars never pop in where they can be seen); gives up (false) after a few tries
  function placeVehicle(i, kind, farOnly) {
    const kd = vKind[i], al = K_ALLOW[kd], home = HOME_OF[kd];
    for (let tries = 0; ; tries++) {
      let r = -1, s0 = -1;
      if (!farOnly && home && home.length && tries < 12 && rng() < 0.65) {   // start at one of the kind's own facilities
        const f = pickFrom(home);
        if (al[rTyp[f.r]] > 0 && rLen[f.r] > 40) { r = f.r; s0 = Math.min(rLen[r] - 16, Math.max(16, f.s + (rng() - 0.5) * 70)); }
      }
      if (r < 0) {
        r = pickRoad();
        if (kd === BUS && busNet) { if (!busPlace(i, farOnly)) { if (tries > 90) return false; continue; } r = busSpot.r; s0 = busSpot.s; }
        else if (rng() > al[rTyp[r]]) { if (tries > 400) { for (r = 0; r < NR && al[rTyp[r]] <= 0; r++); } else continue; }
      }
      vRoad[i] = r;
      vDir[i] = kd === BUS && busNet ? busSpot.d : rOne[r] ? 1 : rng() < 0.5 ? 1 : -1;
      vLane[i] = randLane(r, vDir[i], kd);
      vS[i] = s0 >= 0 ? Math.max(s0, TURN_R + 5) : TURN_R + 5 + rng() * Math.max(1, rLen[r] - 32 - TURN_R - 5);   // spawn clear of the junction boxes
      if (farOnly) {                                   // density bubble: only roads within RB of the viewer
        const bx = rAx[r] + rFx[r] * vS[i] - viewX, bz = rAz[r] + rFz[r] * vS[i] - viewZ;
        if (bx * bx + bz * bz > bubbleR * bubbleR && !(busCall && busCall.jump)) { if (tries > 90) return false; continue; }
      }
      vLen[i] = DIM[kd].L; vWid[i] = DIM[kd].W;
      vFac[i] = DIM[kd].spd * (0.9 + 0.2 * rng());
      vArr[i] = 0; vDw[i] = 0; vAcc[i] = 0;
      vV[i] = 0.5 * vFac[i] * rSpd[r];
      if (kd === BUS && busCall && busCall.jump) vV[i] = 2.5;
      vInTurn[i] = 0; vGo[i] = 0; vWait[i] = 0; vBlkT[i] = 0; vBrk[i] = 0; vLatD[i] = 0; vLcCD[i] = 3 * rng(); busSkip[i] = -1; busT[i] = 0; busHold[i] = 0;
      poseStraight(i);
      qX[i] = pX; qZ[i] = pZ; qHx[i] = pS; qHz[i] = pC; qY[i] = pY;
      if (farOnly) {
        if (!(busCall && busCall.jump) && inView(pX, pY, pZ)) { if (tries > 90) return false; continue; }   // never appears where it can be seen
        if (spawnClear(i)) break;
        if (tries > 90) return false;
      } else if (spawnClear(i) || tries > 60) break;
    }
    vRevLeft[i] = 0; vHold[i] = 0; vIgn[i] = -1; vStuckT[i] = 0;
    vPhase[i] = rng() < 0.5 ? 0 : 1;
    if (K_GOAL[kd] === 5) { vGoal[i] = 0; vWake[i] = simT + rng() * 600; } else setGoal(i);
    chooseNext(i);
    gridInsert(i);
    return true;
  }
  // =====================================================================
  //  Parking-managed private cars (kei / sedan / suv): home <-> work / shop / errands, parked in sites with local
  //  capacity, entrance queues, gateways (出城 / 进城).  See src/traffic/parking.js, trips.js, router.js.
  //  State machine per car (vMode): DRIVE on the road | PARKED in a site (vAct 0) | ENTER / EXITA / EXITW / MERGE
  //  (short scripted drive between the lane and the bay, vAct 1) | ABS in transit while out of the bubble (vAct 0)
  //  | OUT outside the city (vAct 0).  Everything that is not in view is abstracted; in view nothing pops.
  // =====================================================================
  const router = createRouter(plan, TR);
  const ALLOW_FN = KD.map((k, kd) => (rid) => K_ALLOW[kd][rTyp[rid]] > 0);
  const PKG = buildParking(plan, { side: SIDE });
  const garagePlaced = placeGarages(ctx, PKG, SC), garages = { ...garagePlaced, ...buildGarages(ctx, PKG.sites) };
  SC.ensure();                                 // the canopies are solid too
  const trips = createTrips(rng);
  const sites = PKG.sites;
  const gates = (() => {                       // 3 arterial gateways per world side (nearest to the side centre)
    const bySide = [[], [], [], []];
    for (const g of PKG.gateways) {
      if (g.type !== 'arterial' && g.type !== 'boulevard') continue;
      const s = Math.abs(Math.abs(g.x) - plan.HALF) < 1 ? (g.x < 0 ? 0 : 1) : (g.z < 0 ? 2 : 3);
      bySide[s].push(g);
    }
    const out = [];
    for (const l of bySide) { l.sort((a, b) => (Math.abs(a.x) > plan.HALF - 1 ? Math.abs(a.z) - Math.abs(b.z) : Math.abs(a.x) - Math.abs(b.x))); const arts = l.filter(g => g.type === 'arterial').slice(0, 3), blv = l.filter(g => g.type === 'boulevard'); for (const g of arts.concat(blv)) { g.id = out.length; out.push(g); } }   // + every boulevard entry (roadsV2)
    if (!out.length) for (const g of PKG.gateways.slice(0, 8)) { g.id = out.length; out.push(g); }
    return out;
  })();
  const L_PUBWORK = PKG.pub.concat(PKG.work);
  const L_SHOP = PKG.pub.concat(PKG.work.filter(s => s.blockId != null && /commercial|cbd/.test(plan.blocks[s.blockId].zone)));
  const visSites = sites.filter(s => s.vis);
  const vMode = new Uint8Array(N);
  const vCur = new Int32Array(N).fill(-1), vSite = new Int32Array(N).fill(-1), vGate = new Int16Array(N).fill(-1), vTgt = new Int32Array(N).fill(-1);
  const vHome = new Int32Array(N).fill(-1), vWork = new Int32Array(N).fill(-1);
  const vPurp = new Uint8Array(N), vRole = new Uint8Array(N), vChain = new Uint8Array(N), vTries = new Uint8Array(N);
  const vRes = new Uint8Array(N), vQ = new Uint8Array(N), vRetry = new Uint8Array(N);
  const vDepG = new Float64Array(N), vDepS = new Float64Array(N), vArrS = new Float64Array(N), vMinS = new Float64Array(N);   // depart at game time vDepG (and not before sim time vMinS), or at sim time vDepS (fallback when the clock is slow / paused)
  const vBay = new Int16Array(N).fill(-1);
  const vForce = new Int32Array(N).fill(-1);   // test hook: next destination site
  const vT0 = new Float64Array(N);   // sim time the car started driving (debug / stats)
  const vQT = new Float32Array(N), vPat = new Float32Array(N), vStop = new Float32Array(N);
  const vAnim = new Int8Array(N).fill(-1), vAnimS = new Float32Array(N), vAnimK = new Uint8Array(N);
  const MG = [];                                // indices of the managed cars
  let mgSet = null;
  // scripted-drive path pool
  const animXZ = new Float32Array(ANIM_POOL * ANIM_PTS * 2), animC = new Float32Array(ANIM_POOL * ANIM_PTS), animN = new Uint8Array(ANIM_POOL);
  const animStack = new Int8Array(ANIM_POOL); let animFreeN = ANIM_POOL;
  for (let k = 0; k < ANIM_POOL; k++) animStack[k] = k;
  const rawP = new Float32Array(2 * 16), rawR = new Float32Array(2 * ANIM_PTS);
  const cRole = { commuter: false, outsider: false }, nxt = { dep: 0, purp: 0 };
  // clock in game hours (monotonic, follows ctx.time incl. wrap and set-time jumps)
  let gT = 240 + timeNow(), lastH = timeNow();
  const hourNow = () => ((gT % 24) + 24) % 24;
  function advanceClock() {
    const h = timeNow(); let d = h - lastH; lastH = h;
    if (d > 12) d -= 24; else if (d < -12) d += 24;
    gT += d;
  }
  // flows per game hour of day
  const flow = { gIn: new Float32Array(24), gOut: new Float32Array(24), dep: new Float32Array(24), arr: new Float32Array(24), abs: 0, removed: 0, gaveUp: 0, fullHits: 0, missLane: 0, missPast: 0, noExit: 0, wrongWay: 0, badTurn: 0, staticLC: 0, remLog: [], depPurp: new Float32Array(8), dStartDep: 0, dStartMat: 0, dStartGate: 0, dEndPark: 0, dEndAbs: 0, dEndGate: 0, cum: { gIn: 0, gOut: 0, dep: 0, arr: 0 } };
  let flowHour = -1;
  function bump(arr, key) {
    const h = Math.floor(hourNow());
    if (h !== flowHour) { flowHour = h; flow.gIn[h] = flow.gOut[h] = flow.dep[h] = flow.arr[h] = 0; }
    arr[h]++; flow.cum[key]++;
  }
  // Managed cars drive physically only within PHYS_R of the camera (the bubble itself grows to 2600 m at night, but a physical drive of a
  // few km takes game-hours at the default clock, so night would never go quiet): beyond it their trips are abstract and game-time realistic.
  const physR = () => Math.min(bubbleR, PHYS_R);
  const inBubble = (x, z) => { const dx = x - camP.x, dz = z - camP.z, r = physR(); return dx * dx + dz * dz < r * r; };
  const estSecs = (fromNode, toNode) => { const t = router.table(toNode)[fromNode]; return t >= 1e8 ? 120 : t * 1.35 + 15; };   // free-flow trip time, s
  // An abstract trip (out of the bubble, nobody sees it) lasts as long as it would in game time (est s of game clock), not as long as the slow-motion
  // physical drive in view: sim seconds = est / (3600 * timeSpeed), at least ABS_MIN.  This keeps the parked / on-road balance right at any time speed.
  const absSimSecs = (est) => Math.max(ABS_MIN, est / (3600 * Math.max(0.004, ctx.timeSpeed || 0.02)));
  const fullSite = (st) => st.occ + st.ent >= st.cap;
  function pickWeighted(list, tot) {
    let x = rng() * tot;
    for (let k = 0; k < list.length; k++) { x -= list[k].w; if (x <= 0) return list[k]; }
    return list[list.length - 1];
  }
  function pickSite(list, cur, fx, fz) {       // gravity-ish: best of 4 samples by weight / distance
    let best = null, bs = -1;
    for (let k = 0; k < 4; k++) {
      const s = list[(rng() * list.length) | 0];
      if (s === cur) continue;
      const sc = s.w * (0.35 + rng()) / (1 + Math.hypot(s.x - fx, s.z - fz) / 1000);
      if (sc > bs) { bs = sc; best = s; }
    }
    return best || list[(rng() * list.length) | 0];
  }
  function nearestGate(x, z) {
    let b = gates[0], bd = 1e18;
    for (const g of gates) { const d = (g.x - x) ** 2 + (g.z - z) ** 2; if (d < bd) { bd = d; b = g; } }
    return b;
  }
  function altSite(x, z, excl) {               // one of the 3 nearest other public / work sites
    let a = null, b = null, c = null, da = 1e18, db = 1e18, dc = 1e18;
    for (const s of L_PUBWORK) {
      if (s === excl) continue;
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < da) { c = b; dc = db; b = a; db = da; a = s; da = d; } else if (d < db) { c = b; dc = db; b = s; db = d; } else if (d < dc) { c = s; dc = d; }
    }
    const r = rng();
    return (r < 0.5 || !b) ? a : (r < 0.8 || !c) ? b : c;
  }
  function setTargetSite(i, st) { vSite[i] = st.id; vGate[i] = -1; vTgt[i] = st.U; vQ[i] = 0; vRes[i] = 0; }
  function setTargetGate(i, g) { vSite[i] = -1; vGate[i] = g.id; vTgt[i] = g.node; vQ[i] = 0; vRes[i] = 0; }
  function destFor(i, purp, cur) {             // -> site, or null (gate trips)
    if (vForce[i] >= 0) { const f = sites[vForce[i]]; vForce[i] = -1; return f; }
    if (purp === P_HOME) return sites[vHome[i]];
    if (purp === P_COMMUTE) return sites[vWork[i]];
    if (purp === P_LEAVE) return null;
    return pickSite(purp === P_SHOP ? L_SHOP : L_PUBWORK, cur, cur.x, cur.z);
  }
  const allocBay = (st) => (st.freeN > 0 ? st.free[--st.freeN] : -1);
  function leaveQueue(i, st) { if (vQ[i]) { vQ[i] = 0; if (st.qn > 0) st.qn--; } }
  function schedule(i, arrived) {              // after parking: next departure + purpose
    cRole.commuter = (vRole[i] & 1) !== 0; cRole.outsider = (vRole[i] & 2) !== 0;
    trips.next(cRole, arrived, gT, vChain[i], nxt);
    vDepG[i] = nxt.dep; vPurp[i] = nxt.purp;
    vDepS[i] = simT + Math.min(30, Math.max(0, nxt.dep - gT)) * SIM_PER_H;
    vMinS[i] = simT + (arrived === P_ERRAND ? 25 + 45 * rng() : arrived === P_SHOP ? 45 + 75 * rng() : arrived === P_VISIT ? 60 + 90 * rng() : 10 + 20 * rng());   // minimum real dwell: parked cars stay put a while even when the game clock is fast
  }
  function parkCar(i, st, bay) {
    if (vRes[i]) { st.ent--; vRes[i] = 0; }
    leaveQueue(i, st);
    st.occ++; st.stat.arr++;
    if (st.nBays) { if (bay < 0) bay = allocBay(st); vBay[i] = bay; if (bay >= 0) st.bayCar[bay] = i; } else vBay[i] = -1;
    const arrived = vPurp[i];
    vChain[i] = arrived === P_ERRAND ? Math.min(9, vChain[i] + 1) : 0;
    vCur[i] = st.id; vSite[i] = st.id; vGate[i] = -1; vTgt[i] = -1; vTries[i] = 0; vRetry[i] = 0;
    vMode[i] = MD_PARKED; vAct[i] = 0; vV[i] = 0; vStop[i] = 0;
    schedule(i, arrived);
    bump(flow.arr, 'arr');
  }
  function leaveSite(i, st) {
    if (vBay[i] >= 0) { st.bayCar[vBay[i]] = -1; st.free[st.freeN++] = vBay[i]; vBay[i] = -1; }
    st.occ--; st.stat.dep++;
    bump(flow.dep, 'dep');
  }
  function toOut(i) {
    vMode[i] = MD_OUT; vAct[i] = 0; vSite[i] = -1; vGate[i] = -1; vTgt[i] = -1; vCur[i] = -1; vRes[i] = 0; vQ[i] = 0;
    const dep = trips.nextVisit(gT);
    vDepG[i] = dep; vDepS[i] = simT + Math.min(30, Math.max(0, dep - gT)) * SIM_PER_H; vMinS[i] = simT + 20 + 40 * rng();
    bump(flow.gOut, 'gOut');
  }
  // ---- placing a car on the road (spawn gap check; `unseen`: never inside the camera frustum) ----
  function placeOnRoad(i, r, d, lane, s, v0, unseen) {
    if (rOne[r] && d < 0) { flow.wrongWay++; return false; }
    laneEnter[laneKey(r, d, lane)]++;
    vRoad[i] = r; vDir[i] = d; vLane[i] = lane; vS[i] = s; vV[i] = v0; vLatD[i] = 0;
    vInTurn[i] = 0; vGo[i] = 0; vWait[i] = 0; vBlkT[i] = 0; vBrk[i] = 0; vRevLeft[i] = 0; vHold[i] = 0; vIgn[i] = -1; vStuckT[i] = 0;
    vStop[i] = 0; vArr[i] = 0; vDw[i] = 0; vAcc[i] = 0; vHit[i] = -1; vGB[i] = -1;
    poseStraight(i);
    qX[i] = pX; qZ[i] = pZ; qHx[i] = pS; qHz[i] = pC; qY[i] = pY;
    if (unseen && inView(pX, pY, pZ)) return false;
    if (!spawnClear(i)) return false;
    vAct[i] = 1; vMode[i] = MD_DRIVE; vT0[i] = simT; if (unseen) flow.dStartMat++; else flow.dStartGate++;
    chooseNext(i);
    gridInsert(i);
    return true;
  }
  // abstract car arrives where it is not seen: put it on a road a few hops upstream of the site, heading for it
  function materialiseNear(i, st) {
    const tab = router.table(st.U, st.r);
    for (let tr = 0; tr < 4; tr++) {
      let cur = st.U, prev = -1, road = -1;
      const hops = (st.vis ? 1 : 2) + ((rng() * 3) | 0);
      for (let h = 0; h < hops; h++) {
        let pick = -1, cnt = 0;
        for (const rid of ints[cur].roads) {
          if (rid === prev) continue;
          const m = rFrom[rid] === cur ? rTo[rid] : rFrom[rid];
          if (tab[m] > tab[cur] && tab[m] < 1e8 && rEnter(rid, m) && TR.ok(cur, rid, prev < 0 ? st.r : prev)) { cnt++; if (rng() * cnt < 1) pick = rid; }   // (one-way: it must be drivable from the far end m towards cur)
        }
        if (pick < 0) break;
        cur = rFrom[pick] === cur ? rTo[pick] : rFrom[pick]; prev = pick; road = pick;
      }
      if (road < 0 || rLen[road] < 32 || K_ALLOW[vKind[i]][rTyp[road]] <= 0) continue;   // (no spawns on very short links)
      const d = rFrom[road] === cur ? 1 : -1;
      const s = TURN_R + 5 + rng() * Math.max(1, rLen[road] - 32 - TURN_R - 5);
      if (placeOnRoad(i, road, d, randLane(road, d, vKind[i]), s, 0.5 * vFac[i] * rSpd[road], true)) return true;
    }
    return false;
  }
  function findRoom(st, i) {                    // nearest other public / work site with space, else home
    let best = null, bd = 1e18;
    for (const s of L_PUBWORK) {
      if (s === st || fullSite(s)) continue;
      const d = (s.x - st.x) ** 2 + (s.z - st.z) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best || sites[vHome[i]] || st;
  }
  function absArrive(i) {
    if (vGate[i] >= 0) { toOut(i); return; }
    let st = sites[vSite[i]];
    if (fullSite(st)) { flow.fullHits++; st = findRoom(st, i); vSite[i] = st.id; }
    if (inBubble(st.x, st.z) && nDrive < driveCap()) {   // (over the cap: it just parks, unseen, instead of adding to the traffic)
      if (spawnBudget > 0) {
        setTargetSite(i, st);
        if (materialiseNear(i, st)) { spawnBudget--; vRetry[i] = 0; return; }
      }
      if (++vRetry[i] < 10) { vArrS[i] = simT + 1.5; return; }
    }
    if (st.vis && vRetry[i] < 40 && inView(st.x, 0, st.z)) { vRetry[i]++; vArrS[i] = simT + 1.5; return; }
    vRetry[i] = 0;
    parkCar(i, st, -1);
  }
  function toAbstract(i) {                      // driving car beyond the bubble: finish the trip arithmetically
    const r = vRoad[i], node = vDir[i] > 0 ? rTo[r] : rFrom[r];
    const st = vSite[i] >= 0 ? sites[vSite[i]] : null;
    if (st) { leaveQueue(i, st); if (vRes[i]) { st.ent--; vRes[i] = 0; } }
    const est = vTgt[i] >= 0 ? router.table(vTgt[i])[node] * 1.35 + (rLen[r] - vS[i]) / Math.max(4, rSpd[r] * 0.7) : 30;
    vArrS[i] = simT + absSimSecs(est);
    vMode[i] = MD_ABS; vAct[i] = 0; vInTurn[i] = 0; keyOf[i] = -1; flow.abs++; flow.dEndAbs++;
  }
  function gateExit(i) { flow.dEndGate++; if (vGate[i] >= 0) gates[vGate[i]].nOut++; vAct[i] = 0; vMode[i] = MD_OUT; toOut(i); }
  function removeStuck(i) {                     // last resort: stuck > STUCK_REMOVE s and not seen -> counted as left
    if (i === rider || inView(qX[i], 0, qZ[i])) return false;
    const dx = qX[i] - camP.x, dz = qZ[i] - camP.z;
    if (dx * dx + dz * dz < 80 * 80) return false;
    flow.removed++;
    if (flow.remLog.length < 40) {
      const bj = vGB[i] >= 0 ? vGB[i] : vHit[i], bl = bj >= 0 ? `${KD[vKind[bj]][0]} m${vMode[bj]} road${vRoad[bj]} d${vDir[bj]} L${vLane[bj]} s${vS[bj].toFixed(1)} v${vV[bj].toFixed(1)} turn${vInTurn[bj]} stop${vStop[bj].toFixed(0)} gb${vGB[bj]} hit${vHit[bj]} dist${Math.hypot(qX[bj] - qX[i], qZ[bj] - qZ[i]).toFixed(1)}` : '-';
      flow.remLog.push(`${KD[vKind[i]][0]} road${vRoad[i]} d${vDir[i]} L${vLane[i]} s${vS[i].toFixed(1)} turn${vInTurn[i]} why${vWhy[i]} hit${vHit[i]} gb${vGB[i]} t${hourNow().toFixed(1)} || blocker: ${bl}`);
    }
    if (MANAGED[vKind[i]]) toAbstract(i); else { vAct[i] = 0; vLeave[i] = 0; if (!vPend[i]) { vPend[i] = 1; pendCount++; } }
    vStop[i] = 0;
    return true;
  }
  // ---- retarget after a missed / full driveway ----
  function retarget(i, st, why) {
    leaveQueue(i, st);
    if (vRes[i]) { st.ent--; vRes[i] = 0; }
    if (why === 1) { st.stat.full++; flow.gaveUp++; }
    vTries[i]++;
    if ((vRole[i] & 2) && (vTries[i] >= 2 || why === 1)) { vPurp[i] = P_LEAVE; setTargetGate(i, nearestGate(qX[i], qZ[i])); }
    else if (vTries[i] >= 3) setTargetSite(i, sites[vHome[i]] || altSite(qX[i], qZ[i], st));
    else setTargetSite(i, altSite(qX[i], qZ[i], st));
    chooseNext(i);
  }
  // ---- scripted drives (lane <-> bay) ----
  function setAnim(i, n) {
    const slot = animStack[--animFreeN];
    const m = roundPath(rawP, n, rawR);
    const b = slot * ANIM_PTS;
    let c = 0;
    for (let k = 0; k < m; k++) {
      animXZ[(b + k) * 2] = rawR[k * 2]; animXZ[(b + k) * 2 + 1] = rawR[k * 2 + 1];
      if (k > 0) c += Math.hypot(rawR[k * 2] - rawR[k * 2 - 2], rawR[k * 2 + 1] - rawR[k * 2 - 1]);
      animC[b + k] = c;
    }
    animN[slot] = m; vAnim[i] = slot; vAnimS[i] = 0; vAnimK[i] = 0;
  }
  function startEnter(i, st) {
    if (animFreeN === 0) return false;
    const bay = st.nBays ? allocBay(st) : -1;
    vBay[i] = bay;
    rawP[0] = qX[i]; rawP[1] = qZ[i]; rawP[2] = qX[i] + qHx[i] * 5; rawP[3] = qZ[i] + qHz[i] * 5;
    let n = 2;
    if (bay >= 0) {
      const m = bayWaypoints(st, bay, rawR);
      for (let k = 0; k < m * 2; k++) rawP[n * 2 + k] = rawR[k];
      n += m;
    } else { rawP[4] = st.mx; rawP[5] = st.mz; rawP[6] = st.ix; rawP[7] = st.iz; n = 4; }
    setAnim(i, n);
    leaveQueue(i, st);
    vMode[i] = MD_ENTER; flow.dEndPark++;
    if (st.r >= 0) { rHasLC[st.r * 2] = 1; rHasLC[st.r * 2 + 1] = 1; }
    return true;
  }
  function startMerge(i, st) {
    const t0x = tdx(st.r, st.d), t0z = tdz(st.r, st.d);
    rawP[0] = qX[i]; rawP[1] = qZ[i]; rawP[2] = st.elx; rawP[3] = st.elz; rawP[4] = st.elx + t0x * 6; rawP[5] = st.elz + t0z * 6;
    setAnim(i, 3);
    vMode[i] = MD_MERGE;
    if (st.r >= 0) { rHasLC[st.r * 2] = 1; rHasLC[st.r * 2 + 1] = 1; }
  }
  // Car park exits. A car that has waited at the mouth for EXIT_ASK s asks for a gap: the next driver on the kerb lane who can brake gently stops
  // short of the mouth (yieldS = stop line per lane) and lets one car out. EXIT_HOLD bounds the wait of the lane
  // (it only counts while the road ahead is clear: in a standing queue nobody loses anything), EXIT_REST is the pause after it.
  const EXIT_ASK = 4, EXIT_HOLD = 20, EXIT_REST = 6, EXIT_LINE = 4.5;
  const yieldS = new Float32Array(NK).fill(1e9), yieldN = new Float32Array(NK).fill(1e9);      // this frame / asked for the next one
  // way in = way out: cars go in or out, never both at a time
  const oneMouth = (st) => st.es - st.s < 8;
  // a long vehicle waits further back so that its nose stays off the kerb lane
  const exitBack = (i) => Math.max(0, 0.5 * vLen[i] - 2.5);
  // can car i pull out of the driveway onto the kerb lane right now? (time gap behind, room ahead)
  function laneGapOK(st, i) {
    const key = laneKey(st.r, st.d, st.lane);
    if (pendTo[key] && st.es - trOut(st.r, st.d) < 14 && st.exT < 3 * EXIT_ASK) return false;
    for (let cz = gCell(st.elz, -1), cz1 = gCell(st.elz, 1); cz <= cz1; cz++) for (let cx = gCell(st.elx, -1), cx1 = gCell(st.elx, 1); cx <= cx1; cx++) {
      for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) if (j !== i && vMode[j] === MD_MERGE && (qX[j] - st.elx) ** 2 + (qZ[j] - st.elz) ** 2 < 14 * 14) return false;   // the exit next door goes first
    }
    let ok = true; st.jam = false;
    const ahead = st.es + 6 + 0.5 * vLen[i] + 0.4;
    for (let p = bucket[key]; p < bucket[key + 1]; p++) {
      const j = order[p], h = 0.5 * vLen[j], v = vV[j];
      if (vS[j] + h > st.es - EXIT_LINE - (v < 0.5 ? 0 : 2 + 2.4 * v) && vS[j] - h < ahead) { if (vS[j] > st.es) st.jam = true; ok = false; }
    }
    return ok;
  }
  function releaseAnim(i) { animStack[animFreeN++] = vAnim[i]; vAnim[i] = -1; }
  // advance a scripted drive; sets the pose (pX..)
  function animate(i, dt) {
    const slot = vAnim[i], b = slot * ANIM_PTS, n = animN[slot], md = vMode[i];
    const total = animC[b + n - 1] - (md === MD_EXITA ? exitBack(i) : 0), S0 = vAnimS[i];
    let vt = md === MD_ENTER ? 5.0 : md === MD_EXITA ? 5.0 : 5.5;
    if (md === MD_ENTER && total - S0 < 6) vt = Math.max(1.2, vt * (total - S0) / 6);
    let v = vV[i];
    v += Math.max(-3 * dt, Math.min(2 * dt, vt - v));
    if (v < 0.5) v = 0.5;
    vV[i] = v;
    let S = Math.min(total, S0 + v * dt);
    if (md === MD_EXITA) {                         // the mouth is taken by another exiting car: stop 6 m short instead of stacking on it
      const ow = sites[vCur[i]].exitCar;
      if (ow >= 0 && ow !== i && S > total - 6) { S = Math.max(S0, Math.min(S, total - 6)); v = 0; vV[i] = 0; }
      else if (ow < 0 && S > total - 6) { sites[vCur[i]].exitCar = i; sites[vCur[i]].exT = 0; }      // claim the mouth before arriving at it
    }
    vAnimS[i] = S;
    let k = vAnimK[i];
    while (k < n - 2 && animC[b + k + 1] < S) k++;
    vAnimK[i] = k;
    const x0 = animXZ[(b + k) * 2], z0 = animXZ[(b + k) * 2 + 1], x1 = animXZ[(b + k + 1) * 2], z1 = animXZ[(b + k + 1) * 2 + 1];
    const sl = Math.max(1e-4, animC[b + k + 1] - animC[b + k]), u = Math.min(1, Math.max(0, (S - animC[b + k]) / sl));
    pX = x0 + (x1 - x0) * u; pZ = z0 + (z1 - z0) * u;
    const tl = Math.hypot(x1 - x0, z1 - z0) || 1, tx = (x1 - x0) / tl, tz = (z1 - z0) / tl;
    const a = Math.min(1, 7 * dt);
    let hx = qHx[i] + (tx - qHx[i]) * a, hz = qHz[i] + (tz - qHz[i]) * a;
    const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    pS = hx; pC = hz;
    // never drive a scripted path into another vehicle (a queue may have formed in the lane meanwhile): wait instead
    {
      const cx0 = gCell(pX, -1), cx1 = gCell(pX, 1), cz0 = gCell(pZ, -1), cz1 = gCell(pZ, 1);
      let blocked = false;
      for (let cz = cz0; cz <= cz1 && !blocked; cz++) for (let cx = cx0; cx <= cx1 && !blocked; cx++) {
        for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
          if (j === i) continue;
          const ddx = qX[j] - pX, ddz = qZ[j] - pZ, rr = 0.5 * (vLen[i] + vLen[j]) + 1;
          if (ddx * ddx + ddz * ddz > rr * rr) continue;
          if (ddx * hx + ddz * hz < 0) continue;                 // behind us: moving forward cannot hit it (and it must not wait for us)
          if (obbGap(pX, pZ, hx, hz, vLen[i], vWid[i], qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]) < 0.35) { blocked = true; break; }
        }
      }
      if (blocked) { vAnimS[i] = S0; vV[i] = 0; pX = qX[i]; pZ = qZ[i]; pS = qHx[i]; pC = qHz[i]; pY = siteY(sites[md === MD_ENTER ? vSite[i] : vCur[i]], pX, pZ); return; }
    }
    const st = sites[md === MD_ENTER ? vSite[i] : vCur[i]];
    pY = siteY(st, pX, pZ);
    if (S >= total) finishAnim(i, st);
  }
  function finishAnim(i, st) {
    releaseAnim(i);
    const md = vMode[i];
    if (md === MD_ENTER) { parkCar(i, st, vBay[i]); }
    else if (md === MD_EXITA) { vMode[i] = MD_EXITW; vV[i] = 0; }
    else {                                       // merged: now an ordinary driver on the kerb lane
      vRoad[i] = st.r; vDir[i] = st.d; vLane[i] = st.lane; vS[i] = st.es + 6; vLatD[i] = 0;
      vInTurn[i] = 0; vGo[i] = 0; vWait[i] = 0; vBlkT[i] = 0; vBrk[i] = 0; vRevLeft[i] = 0; vHold[i] = 0; vRevCool[i] = 0; vIgn[i] = -1; vStuckT[i] = 0; vStop[i] = 0; vHit[i] = -1; vGB[i] = -1;
      vMode[i] = MD_DRIVE; vCur[i] = -1; vTries[i] = 0; vT0[i] = simT; flow.dStartDep++;
      if (st.exitCar === i) st.exitCar = -1;
      chooseNext(i);
    }
  }
  function stepManaged(i, dt) {
    const md = vMode[i];
    if (md === MD_EXITW) {
      const st = sites[vCur[i]];
      if (st.exitCar < 0) { st.exitCar = i; st.exT = 0; }
      if (st.exitCar === i) {
        if (animFreeN > 0 && laneGapOK(st, i)) { startMerge(i, st); animate(i, dt); return; }
        if (st.exT <= EXIT_ASK || !st.jam) st.exT += dt;
        if (st.exT > EXIT_ASK) {
          if (st.exT > EXIT_ASK + EXIT_HOLD) st.exT = EXIT_ASK - EXIT_REST;
          else { const key = laneKey(st.r, st.d, st.lane); yieldN[key] = Math.min(yieldN[key], st.es - EXIT_LINE); }
        }
      }
      vV[i] = 0;
      pX = qX[i]; pZ = qZ[i]; pS = qHx[i]; pC = qHz[i]; pY = siteY(st, pX, pZ);
      return;
    }
    animate(i, dt);
  }
  // ---- departures ----
  let sweepPtr = 0, spawnBudget = 0, nDrive = 0;
  // pressure valve: managed cars physically driving inside the bubble are capped by the bubble's road length (~8 per km of one-way road)
  const driveCap = () => DRIVE_CAP * (physR() / 1000) * (physR() / 1000) * (0.25 + 0.75 * wDemand);   // follows the demand curve: quiet at night
  function setDest(i, dest, gate) { if (dest) setTargetSite(i, dest); else setTargetGate(i, gate); }
  function departCar(i) {
    const st = sites[vCur[i]];
    const purp = vPurp[i];
    flow.depPurp[purp]++;
    let dest = destFor(i, purp, st), gate = null;
    if (purp === P_LEAVE) gate = nearestGate(st.x, st.z);
    if (dest === st) {
      if (purp === P_HOME || purp === P_COMMUTE) { schedule(i, P_HOME); return; }   // already there: stay
      dest = altSite(st.x, st.z, st);
    }
    const near = inBubble(st.x, st.z);
    if (near) {
      if (spawnBudget <= 0 || nDrive >= driveCap()) return;
      const anim = st.vis && animFreeN > 0 && (((st.x - camP.x) ** 2 + (st.z - camP.z) ** 2) < ANIM_R * ANIM_R) && vBay[i] >= 0;
      if (!anim && st.exitCar >= 0) return;                       // one car at a time in the driveway
      if (oneMouth(st) && (st.ent > 0 || st.outN > 0 || simT - st.wantIn < 2)) return;   // somebody is turning in, waits to do so, or is on the way out
      st.outN++;
      spawnBudget--;
      if (anim) {
        const b = vBay[i];
        const m = bayWaypoints(st, b, rawR);
        const bo = b * 8;
        rawP[0] = st.bays[bo]; rawP[1] = st.bays[bo + 1];
        for (let k = 0; k < m; k++) { rawP[(1 + k) * 2] = rawR[(m - 1 - k) * 2]; rawP[(1 + k) * 2 + 1] = rawR[(m - 1 - k) * 2 + 1]; }
        qX[i] = rawP[0]; qZ[i] = rawP[1]; qHx[i] = -st.bays[bo + 2]; qHz[i] = -st.bays[bo + 3];   // leaves the bay head-out
        leaveSite(i, st);
        setAnim(i, m + 1);
        vMode[i] = MD_EXITA; vV[i] = 0; vAct[i] = 1;
      } else {
        leaveSite(i, st);
        st.exitCar = i; st.exT = 0;
        const back = Math.max(0, 0.5 * DIM[vKind[i]].L - 2.5);
        qX[i] = st.emx + st.nx * back; qZ[i] = st.emz + st.nz * back; qHx[i] = -st.nx; qHz[i] = -st.nz;
        if (st.portal && animFreeN > 0 && ((st.x - camP.x) ** 2 + (st.z - camP.z) ** 2) < ANIM_R * ANIM_R) {   // comes up out of the garage
          rawP[0] = st.ex; rawP[1] = st.ez; rawP[2] = st.emx; rawP[3] = st.emz;
          qX[i] = st.ex; qZ[i] = st.ez;
          setAnim(i, 2);
          vMode[i] = MD_EXITA;
        } else vMode[i] = MD_EXITW;
        vV[i] = 0; vAct[i] = 1;
      }
      vLen[i] = DIM[vKind[i]].L; vWid[i] = DIM[vKind[i]].W;
      setDest(i, dest, gate);
      vTries[i] = 0;
      return;
    }
    leaveSite(i, st);
    setDest(i, dest, gate);
    vTries[i] = 0;
    vArrS[i] = simT + absSimSecs(estSecs(st.U, vTgt[i]));
    vMode[i] = MD_ABS; vAct[i] = 0; flow.abs++;
  }
  function enterCity(i) {
    const through = rng() < 0.3;
    const g = pickWeighted(gates, gates.reduce((a, q) => a + q.w, 0));
    let dest = null, g2 = null;
    if (through) { do { g2 = gates[(rng() * gates.length) | 0]; } while (g2 === g && gates.length > 1 && rng() < 0.9); } else dest = pickSite(L_PUBWORK, null, g.x, g.z);
    vPurp[i] = through ? P_THROUGH : P_VISIT; vTries[i] = 0; vChain[i] = 0;
    if (inBubble(g.x, g.z)) {
      if (spawnBudget <= 0 || nDrive >= driveCap()) return;
      setDest(i, dest, g2);
      if (!placeOnRoad(i, g.road, g.dirIn, randLane(g.road, g.dirIn, vKind[i]), TURN_R + 6, 0.6 * vFac[i] * rSpd[g.road], false)) { vDepS[i] = simT + 2; return; }
      spawnBudget--; g.nIn++; bump(flow.gIn, 'gIn');
      return;
    }
    setDest(i, dest, g2);
    vArrS[i] = simT + absSimSecs(estSecs(g.node, vTgt[i]));
    vMode[i] = MD_ABS; bump(flow.gIn, 'gIn'); g.nIn++;
  }
  function sweep(dt) {
    const M = MG.length; if (!M) return;
    const n = Math.min(M, Math.ceil(M * dt / 0.5) + 1);
    spawnBudget = 12;
    for (let k = 0; k < n; k++) {
      const i = MG[sweepPtr]; sweepPtr = sweepPtr + 1 === M ? 0 : sweepPtr + 1;
      const md = vMode[i];
      if (md === MD_PARKED) { if ((gT >= vDepG[i] && simT >= vMinS[i]) || simT >= vDepS[i]) departCar(i); }
      else if (md === MD_ABS) { if (simT >= vArrS[i]) absArrive(i); }
      else if (md === MD_OUT) { if ((gT >= vDepG[i] && simT >= vMinS[i]) || simT >= vDepS[i]) enterCity(i); }
    }
  }
  // ---- initial population: homes, jobs, a day of schedule fast-forwarded to "now" ----
  function initManaged() {
    for (const st of sites) {
      st.exitCar = -1; st.exT = 0; st.jam = false; st.outN = 0; st.wantIn = -99; st.occ = 0; st.ent = 0; st.qn = 0;
      if (st.nBays) {
        st.bayCar = new Int32Array(st.nBays).fill(-1); st.free = new Int16Array(st.nBays);
        for (let b = 0; b < st.nBays; b++) st.free[b] = b;
        for (let b = st.nBays - 1; b > 0; b--) { const c = (rng() * (b + 1)) | 0, t = st.free[b]; st.free[b] = st.free[c]; st.free[c] = t; }
        st.freeN = st.nBays;
      }
    }
    for (let i = 0; i < N; i++) if (MANAGED[vKind[i]]) MG.push(i);
    mgSet = new Set(MG);
    const homeW = PKG.home.reduce((a, s) => a + s.w, 0), workW = PKG.work.reduce((a, s) => a + s.w, 0), pubW = PKG.pub.reduce((a, s) => a + s.w, 0);
    const homeCars = new Int32Array(sites.length);
    for (const i of MG) {
      const kd = vKind[i];
      vLen[i] = DIM[kd].L; vWid[i] = DIM[kd].W; vFac[i] = DIM[kd].spd * (0.9 + 0.2 * rng()); vAct[i] = 0;
      if (rng() < OUTSIDER_FRAC) { vRole[i] = 2; continue; }
      vRole[i] = rng() < COMMUTER_FRAC ? 1 : 0;
      const h = pickWeighted(PKG.home, homeW); vHome[i] = h.id; homeCars[h.id]++;
      if (vRole[i] & 1) vWork[i] = (rng() < 0.7 ? pickWeighted(PKG.work, workW) : pickWeighted(PKG.pub, pubW)).id;
    }
    for (const h of PKG.home) h.cap = Math.ceil(homeCars[h.id] * 1.35) + 2;
    const g0 = gT, ts = ctx.timeSpeed > 0 ? ctx.timeSpeed : 0.02;
    for (const i of MG) {
      if (vRole[i] & 2) {                          // outsider: parked as a visitor now, or outside the city
        vCur[i] = -1;
        if (rng() < 0.3) {
          const st = pickSite(L_PUBWORK, null, 0, 0);
          if (!fullSite(st)) { vPurp[i] = P_VISIT; parkCar(i, st, -1); vDepG[i] = g0 + 0.3 + 3 * rng(); vPurp[i] = P_LEAVE; vDepS[i] = simT + (vDepG[i] - g0) * SIM_PER_H; continue; }
        }
        toOut(i);
        continue;
      }
      cRole.commuter = (vRole[i] & 1) !== 0; cRole.outsider = false;
      let cur = sites[vHome[i]], t = Math.floor(g0 / 24) * 24 - 6, arrived = P_HOME, chain = 0;
      for (let ev = 0; ; ev++) {
        trips.next(cRole, arrived, t, chain, nxt);
        const dep = nxt.dep, purp = nxt.purp;
        if (dep > g0 || ev > 10) {                  // parked here until dep
          if (cur.occ + cur.ent >= cur.cap) { vCur[i] = cur.id; vSite[i] = cur.id; vPurp[i] = arrived; vMode[i] = MD_ABS; vArrS[i] = simT + 3 + 40 * rng(); break; }
          vPurp[i] = arrived; vChain[i] = chain; parkCar(i, cur, -1);
          vPurp[i] = purp; vDepG[i] = dep; vDepS[i] = simT + Math.min(30, Math.max(0, dep - g0)) * SIM_PER_H;
          break;
        }
        const dest = destFor(i, purp, cur);
        if (!dest) break;
        const arr = dep + estSecs(cur.U, dest.U) / 3600;     // game hours (a real-time trip)
        if (arr > g0) { vCur[i] = cur.id; vSite[i] = dest.id; vPurp[i] = purp; vChain[i] = chain; vMode[i] = MD_ABS; vArrS[i] = simT + Math.max(ABS_MIN, (arr - g0) / ts); break; }
        t = arr; arrived = purp; chain = purp === P_ERRAND ? chain + 1 : 0; cur = dest;
      }
    }
    for (let h = 0; h < 24; h++) { flow.gIn[h] = flow.gOut[h] = flow.dep[h] = flow.arr[h] = 0; }
    flow.cum.gIn = flow.cum.gOut = flow.cum.dep = flow.cum.arr = 0; flow.abs = 0;
    flowHour = -1;
  }
  // ---- parked cars on the painted bays of surface lots near the camera (drawn through the body InstancedMeshes) ----
  let claimedCarIdx = -1;
  function renderParked(cxx, czz) {
    const sc = ctx.lod ? ctx.lod.scale : 1, r2 = PARK_NEAR * sc * PARK_NEAR * sc;
    for (let q = 0; q < visSites.length; q++) {
      const st = visSites[q];
      const dx = st.x - cxx, dz = st.z - czz;
      if (dx * dx + dz * dz > r2) continue;
      const B = st.bays, bc = st.bayCar;
      for (let b = 0; b < st.nBays; b++) {
        const c = bc[b];
        if (c < 0 || c === claimedCarIdx) continue;
        const kd = vKind[c], ex = B[b * 8] - cxx, ey = 0.21 - camPos.y, ez = B[b * 8 + 1] - czz, dt = vVis[c] >= 0, md = targetOf(c, ex * ex + ey * ey + ez * ez, ex, ez);
        if (md < 0) continue;
        const slot = visCnt[md]++, a = mats[md], o = slot * 16, sx = dt ? 1 : K_SX[kd], sy = dt ? 1 : K_SY[kd], sz = dt ? 1 : K_SZ[kd];
        const hx = B[b * 8 + 2], hz = B[b * 8 + 3];
        a[o] = hz * sx; a[o + 1] = 0; a[o + 2] = -hx * sx; a[o + 3] = 0;
        a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
        a[o + 8] = hx * sz; a[o + 9] = 0; a[o + 10] = hz * sz; a[o + 11] = 0;
        a[o + 12] = B[b * 8]; a[o + 13] = 0.21; a[o + 14] = B[b * 8 + 1]; a[o + 15] = 1;
        const c3 = slot * 3, col = bodyCol[md];
        col[c3] = vCol[c * 3]; col[c3 + 1] = vCol[c * 3 + 1]; col[c3 + 2] = vCol[c * 3 + 2];
      }
    }
  }
  function staticPath(i) {
    const b = i * PK;
    for (let k = 0; k < PK; k++) { pPX[b + k] = qX[i]; pPZ[b + k] = qZ[i]; }
    pBB[i * 4] = pBB[i * 4 + 1] = qX[i]; pBB[i * 4 + 2] = pBB[i * 4 + 3] = qZ[i];
  }
  // ---- routing step ----
  // route choice prefers going straight, then kerb-side turns; far-side (left in RH traffic) turns cost the most: fewer conflicts at junctions
  let tpR = 0, tpD = 1, tpNode = 0;
  function turnPen(rid) {
    if (NODE_KEEP[tpNode] === 1) return 0;
    const nd = rFrom[rid] === tpNode ? 1 : -1;
    const tx1 = tdx(tpR, tpD), tz1 = tdz(tpR, tpD), tx2 = tdx(rid, nd), tz2 = tdz(rid, nd);
    if (tx1 * tx2 + tz1 * tz2 > 0.97) return 0;
    return SIDE * (tz1 * tx2 - tx1 * tz2) > 0 ? PEN_KERB : PEN_FAR;
  }
  function routeNext(i) {
    const r = vRoad[i], d = vDir[i], kd = vKind[i];
    const node = d > 0 ? rTo[r] : rFrom[r];
    const st = vSite[i] >= 0 ? sites[vSite[i]] : null;
    let nr = -1;
    if (st && node === st.U && r !== st.r && TR.ok(node, r, st.r)) nr = st.r;                    // at the access road's start: take it (kerb lane)
    else { tpR = r; tpD = d; tpNode = node; nr = router.next(node, r, router.table(vTgt[i], st ? st.r : -1), rng, ALLOW_FN[kd], turnPen, TURN_JIT); }
    if (nr < 0) return false;
    const nd = rFrom[nr] === node ? 1 : -1;
    setNext(i, nr, nd, (st && nr === st.r && nd === st.d) ? st.lane : randLane(nr, nd, kd));
    return true;
  }
  {
    // fleet composition (fixed quotas per kind), interleaved so that density cuts thin every kind evenly
    let n = 0;
    const left = K_COUNT.slice();
    const order0 = [];
    for (let k = 0; k < KIND_COUNT; k++) for (let c = 0; c < K_COUNT[k]; c++) order0.push(k);
    for (let a = order0.length - 1; a > 0; a--) { const b = Math.floor(rng() * (a + 1)); [order0[a], order0[b]] = [order0[b], order0[a]]; }
    for (const k of order0) { if (k === BUS) busList.push(n); vKind[n] = k; vIdx[n] = kindCount[k]++; n++; }
    void left;
    buildBusNet();
    for (let i = 0; i < N; i++) if (!MANAGED[vKind[i]]) placeVehicle(i, vKind[i], false);
    initManaged();
  }
  // ---------------- Meshes ----------------
  // Draw calls: up to 8 box bodies + 3 per detailed model (only the levels in use) + 1 head + 1 tail + 1 beam + 1 roof-light InstancedMesh = 12 (plus their shadow passes).
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12 });
  const headMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  const tailMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  const roofMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
  });
  headMat.color.setScalar(0.3);

  const group = new THREE.Group();
  const white = new THREE.Color(1, 1, 1);
  const modelCount = new Int32Array(MODEL_COUNT);
  const visCount = new Int32Array(DETAIL.length), vVis = new Int8Array(N).fill(-1);   // vVis: detailed model of each vehicle, -1 = box body
  if (detail) for (let i = 0; i < N; i++) { const L = K_VIS[vKind[i]]; if (L.length) vVis[i] = L[vIdx[i] % L.length]; }
  for (let k = 0; k < KIND_COUNT; k++) if (detail && K_VIS[k].length) for (const v of K_VIS[k]) visCount[v] += Math.ceil(kindCount[k] / K_VIS[k].length); else modelCount[K_MODEL[k]] += kindCount[k];
  const bodies = [], mats = [], bodyCol = [], capOf = [];
  // one entry per draw target: 0..MODEL_COUNT-1 = box bodies, then hi / mid / far of every detailed model
  const addBody = (geo, mat, cap, cast) => {
    const body = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
    capOf.push(body.instanceMatrix.count);
    body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    body.castShadow = cast;
    body.receiveShadow = true;
    body.setColorAt(0, white);
    body.instanceColor.setUsage(THREE.DynamicDrawUsage);
    body.frustumCulled = false;
    body.count = 0; body.visible = false;
    bodies.push(body); mats.push(body.instanceMatrix.array); bodyCol.push(body.instanceColor.array);
    group.add(body);
  };
  for (let m = 0; m < MODEL_COUNT; m++) addBody(bodyGeo(m), bodyMat, modelCount[m] + ((m === M_KEI || m === M_SEDAN) ? PARK_EXTRA : 0), m !== M_BIKE && m !== M_COURIER);
  const PARKS = new Set(KD.flatMap((k, i) => (MANAGED[i] ? K_DETAIL[k[0]] || [] : [])));
  if (detail) DETAIL.forEach((n, v) => {
    const D = detail[n], all = visCount[v] + (PARKS.has(n) ? PARK_EXTRA : 0);
    addBody(D.hi.geo, D.hi.mat, Math.min(all, HI_MAX), true);
    addBody(D.mid.geo, D.mid.mat, Math.min(all, MID_CAP), true);
    addBody(D.far.geo, D.far.mat, all, n !== 'courier');
  });
  const LAMP = DETAIL.map(n => VEHICLE_MODELS[n].lamp), ROOF_AT = DETAIL.map(n => VEHICLE_MODELS[n].roofY || 0);
  // full models go to the vehicles within hiR of the camera; the radius shrinks while more than HI_MAX of them are that close
  let hiR = HI_R, hiN = 0, hiWant = 0, hiMax = HI_MAX;
  /** draw target of vehicle i at squared camera distance d2 (dx, dz on the ground), or -1 when every pool is full; what the camera
   *  cannot see gets the lightest model (it still casts a shadow) */
  function targetOf(i, d2, dx, dz) {
    if (vVis[i] < 0) { const m = K_MODEL[vKind[i]]; return visCnt[m] < capOf[m] ? m : -1; }
    const t = MODEL_COUNT + vVis[i] * 3, sc = ctx.lod ? ctx.lod.scale : 1;
    if (d2 < MID_VR * MID_VR && ctx.lod && !ctx.lod.sees(dx, dz, 6)) return visCnt[t + 2] < capOf[t + 2] ? t + 2 : -1;
    if (d2 < hiR * hiR) { hiWant++; if (hiN < hiMax && visCnt[t] < capOf[t]) { hiN++; return t; } }
    if (d2 < MID_VR * MID_VR * sc * sc && visCnt[t + 1] < capOf[t + 1]) return t + 1;
    return visCnt[t + 2] < capOf[t + 2] ? t + 2 : -1;
  }
  const mkShared = (geo, mat, colour) => {
    const m = new THREE.InstancedMesh(geo, mat, N);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colour) { m.setColorAt(0, white); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    m.frustumCulled = false; m.count = 0;
    group.add(m);
    return m;
  };
  const headM = mkShared(headGeo(), headMat, false);
  const tailM = mkShared(tailGeo(), tailMat, true);
  const beamM = mkShared(beamGeo(), beamMat, false);
  const roofM = mkShared(new THREE.BoxGeometry(1, 1, 1), roofMat, true);
  beamM.visible = false; beamM.renderOrder = 2;
  const headA = headM.instanceMatrix.array, tailA = tailM.instanceMatrix.array, beamA = beamM.instanceMatrix.array, roofA = roofM.instanceMatrix.array;
  const tailCol = tailM.instanceColor.array, roofCol = roofM.instanceColor.array;
  // Paint
  const tmpColor = new THREE.Color();
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const DELIVERY_LIVERY = detail ? [0x1f86b8, 0xd2432a, 0x2a9455, 0xe0a21c, 0x3a3f8f] : [0xf4f4f0];     // fictional courier companies
  const APP = [[0.15, 0.55, 1.0], [0.1, 0.95, 0.35], [1.0, 0.5, 0.1]];   // ride-hailing app roof lights
  for (let i = 0; i < N; i++) {
    const k = vKind[i];
    let hex;
    const wp = () => { let x = rng() * PAINT_TOTAL; for (const [h, w] of PAINT) { x -= w; if (x <= 0) return h; } return PAINT[0][0]; };
    switch (k) {
      case VAN: hex = rng() < 0.8 ? 0xf4f4f0 : wp(); break;
      case BUS: hex = rng() < 0.85 ? 0xf2f2ee : 0xe9e4d4; break;
      case TAXI: hex = rng() < 0.7 ? 0xe9b824 : 0xf2f2ee; break;
      case RIDE: hex = rng() < 0.75 ? 0xf2f2ee : 0xc9ccd0; break;
      case DELIVERY: hex = DELIVERY_LIVERY[i % DELIVERY_LIVERY.length]; break;     // colour of the lower half; the upper half is white
      case LOGI: hex = pick([0xdfe6ee, 0xdfe6ee, 0x3a64a8, 0xe8e3d6]); break;
      case FREIGHT: hex = pick([0xf4f4f0, 0xf4f4f0, 0xbfc2c6, 0x3c72b5]); break;
      case TRIKE: hex = pick([0xf5c518, 0x2a7de1, 0x2fae5a, 0xf2f2ee]); break;
      case COURIER: hex = pick([0xf5c518, 0xf5c518, 0x2a7de1, 0xe5502a]); break;
      case EBIKE: hex = pick([0xf2f2ee, 0x1d1f24, 0xa3222b, 0x3c72b5, 0xd9652c, 0xbfc2c6, 0x2f8f55, 0xf5c518]); break;
      case BICYCLE: hex = pick([0xbfc2c6, 0x3c72b5, 0xa3222b, 0x1d1f24, 0x2f8f55, 0xe8e3d6]); break;
      case CLEAN: hex = pick([0x2f9e57, 0x2b78c8]); break;
      case GARBAGE: hex = pick([0x2e6b4a, 0x35577a, 0xdfe6ee]); break;
      default: hex = wp();
    }
    tmpColor.setHex(hex);
    vCol[i * 3] = tmpColor.r; vCol[i * 3 + 1] = tmpColor.g; vCol[i * 3 + 2] = tmpColor.b;
    vApp[i] = Math.floor(rng() * 3);
  }

  // ---------------- Pose ----------------
  // Column-major rotation-Y + translation: local +Z -> (s,0,c), local +X -> (c,0,-s)
  function poseStraight(i) {
    const r = vRoad[i], d = vDir[i], k = vLane[i];
    const tx = tdx(r, d), tz = tdz(r, d);
    const off = laneOff(r, d, k) + vLatD[i], s = vS[i];
    const bx = startX(r, d), bz = startZ(r, d);
    // left of travel = (tz, -tx)
    pX = bx + tx * s + SIDE * tz * off; pY = rYs(r, d, s); pZ = bz + tz * s - SIDE * tx * off; pC = tz; pS = tx;
    if (vLatD[i] !== 0 && vV[i] > 0.05) {            // lane change: yaw into the lateral motion (smooth ramp from 0, no step snap at low speed)
      const sl = Math.max(-0.3, Math.min(0.3, -Math.sign(vLatD[i]) * vLatR[i] / Math.max(2, vV[i]))) * Math.min(1, vV[i] / 2);
      const hx = tx + sl * SIDE * tz, hz = tz - sl * SIDE * tx, hn = 1 / Math.hypot(hx, hz);
      pS = hx * hn; pC = hz * hn;
    }
  }
  function poseTurn(i) {
    const o = i * 8;
    const u = Math.min(1, Math.max(0, tProg[i] / tL[i])), mu = 1 - u;
    const b0 = mu * mu * mu, b1 = 3 * mu * mu * u, b2 = 3 * mu * u * u, b3 = u * u * u;
    const d0 = -3 * mu * mu, d1 = 3 * mu * mu - 6 * mu * u, d2 = 6 * mu * u - 3 * u * u, d3 = 3 * u * u;
    pX = b0 * tP[o] + b1 * tP[o + 2] + b2 * tP[o + 4] + b3 * tP[o + 6];
    pZ = b0 * tP[o + 1] + b1 * tP[o + 3] + b2 * tP[o + 5] + b3 * tP[o + 7];
    const tx = d0 * tP[o] + d1 * tP[o + 2] + d2 * tP[o + 4] + d3 * tP[o + 6];
    const tz = d0 * tP[o + 1] + d1 * tP[o + 3] + d2 * tP[o + 5] + d3 * tP[o + 7];
    const len = Math.hypot(tx, tz) || 1;
    const q1 = tLegIn[i];
    if (q1 < 0) pY = tY0[i] + (tY1[i] - tY0[i]) * u;
    else {                                     // follow both legs' heights: end of the incoming road, then start of the outgoing one
      const r1 = q1 >> 1, q2 = tLegOut[i], r2 = q2 >> 1, ti = trIn(r1, (q1 & 1) ? -1 : 1), a = u * (ti + trOut(r2, (q2 & 1) ? -1 : 1)) - ti;   // metres past the node
      pY = a < 0 ? rYs(r1, (q1 & 1) ? -1 : 1, rLen[r1] + a) : rYs(r2, (q2 & 1) ? -1 : 1, a);
    }
    pC = tz / len; pS = tx / len;
  }

  // ---------------- Per-frame update ----------------
  const A_LIM = 2.5, B_LIM = -9;
  const camPos = ctx.camera ? ctx.camera.position : { x: 0, y: 0, z: 0 };
  const visCnt = new Int32Array(bodies.length);
  let initial = true, wDemand = 0.5, slowF = 1, wPeak = 0, wNight = 0, dens = 1, actTimer = 0, nHead = 0, nTail = 0, nBeam = 0, nRoof = 0;
  let pendCount = 0, updMs = 0;
  let nightF = 0, tailBase = 0.5, tailBrake = 2.5;

  // IDM interaction term (<= 0) against something `gap` ahead (front-to-rear) moving at vL
  function idmTerm(v, gap, vL) {
    const dv = v - vL;
    const sStar = IDM_S0 + Math.max(0, v * IDM_T + (v * dv) / (2 * Math.sqrt(IDM_A * IDM_B)));
    const g = sStar / Math.max(0.3, gap);
    return -IDM_A * g * g;
  }

  // ---- Look-ahead conflict probe ------------------------------------
  // Every vehicle publishes its predicted centre path (PK points, PSTEP m apart: current lane -> planned
  // turn -> target lane). A vehicle then samples its own front along that path and checks, at the same
  // moment in time, where every other vehicle will be (constant speed along its own path, cut short at
  // its own stop line). Result: hitJ (-1 = clear), hitA (m from our front to the first conflict).
  const PK = 11, PSTEP = 3;
  const pPX = new Float32Array(N * PK), pPZ = new Float32Array(N * PK);
  const pBB = new Float32Array(N * 4);                 // bbox of the published path
  const vLim = new Float32Array(N).fill(1e9);          // room ahead of the centre (stop line / leader gap), m
  const vLimV = new Float32Array(N);                   // speed of whatever limits it (0 = fixed point)
  const gHead3 = new Int32Array(GC * GC).fill(-1), gNext3 = new Int32Array(N * 3), gStamp = new Int32Array(N);
  let stampNo = 0;
  const sxA = new Float64Array(PROBES + 1), szA = new Float64Array(PROBES + 1), tqA = new Float64Array(PROBES + 1);
  let hitJ = -1, hitA = 0;
  function buildPath(i) {
    const turn = vInTurn[i] === 1;
    const o = i * 8, b = i * PK, TL = tL[i];
    let pa0, t1x = 0, t1z = 0, nr, nd;
    if (turn) { pa0 = tProg[i]; nr = vRoad[i]; nd = vDir[i]; }
    else {
      const ro = vRoad[i], dO = vDir[i];
      pa0 = vS[i] - (rLen[ro] - trIn(ro, dO));
      t1x = tdx(ro, dO); t1z = tdz(ro, dO);
      nr = vNRoad[i]; nd = vNDir[i];
    }
    const t2x = tdx(nr, nd), t2z = tdz(nr, nd);
    const p0x = tP[o], p0z = tP[o + 1], p3x = tP[o + 6], p3z = tP[o + 7];
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
    for (let k = 0; k < PK; k++) {
      const pa = pa0 + k * PSTEP;
      let x, z;
      if (pa < 0) { x = p0x + t1x * pa; z = p0z + t1z * pa; }
      else if (pa <= TL) {
        const u = pa / TL, mu = 1 - u;
        const b0 = mu * mu * mu, b1 = 3 * mu * mu * u, b2 = 3 * mu * u * u, b3 = u * u * u;
        x = b0 * p0x + b1 * tP[o + 2] + b2 * tP[o + 4] + b3 * p3x;
        z = b0 * p0z + b1 * tP[o + 3] + b2 * tP[o + 5] + b3 * p3z;
      } else { x = p3x + t2x * (pa - TL); z = p3z + t2z * (pa - TL); }
      pPX[b + k] = x; pPZ[b + k] = z;
      if (x < mnx) mnx = x; if (x > mxx) mxx = x;
      if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    pBB[i * 4] = mnx; pBB[i * 4 + 1] = mxx; pBB[i * 4 + 2] = mnz; pBB[i * 4 + 3] = mxz;
  }
  // register the published path in the cells of its points at 0 / 15 / 30 m
  function registerPath(i) {
    const b = i * PK;
    for (let e = 0; e < 3; e++) {
      const k = e * 5;
      const c = gCell(pPZ[b + k], 0) * GC + gCell(pPX[b + k], 0);
      gNext3[i * 3 + e] = gHead3[c]; gHead3[c] = i * 3 + e;
    }
  }
  // strict total order among waiting vehicles: longer wait (2 s buckets) first, then lower id (transitive, so no cycles)
  function waitFirst(i, j) {
    const bi = Math.floor(vWait[i] * 0.5), bj = Math.floor(vWait[j] * 0.5);
    return bi !== bj ? bi > bj : i < j;
  }
  // roadsV2 chords are only 10-30 m long, so a vehicle at the next node still stands close to the one behind it: j is turning into the road that i
  // is already driving on, i.e. j is BEHIND i. i must not wait for it (j is held by i's body, so both would wait for ever; issue #114).
  const followsMe = (i, j) => vInTurn[j] === 1 && vInTurn[i] === 0 && vRoad[j] === vRoad[i] && vDir[j] === vDir[i] && vMode[i] === 0;
  // true when vehicle i has right of way over j (so it need not stop for j; j must stop for i)
  function hasPriority(i, j) {
    if (followsMe(i, j)) return true;
    if (followsMe(j, i)) return false;
    { // merge node: the ramp leg yields to the main line (both approaching, or both inside the junction); anything already inside still beats entering
      const yi = rYield[vInTurn[i] ? vSrcRoad[i] : vRoad[i]], yj = rYield[vInTurn[j] ? vSrcRoad[j] : vRoad[j]];
      if (yi !== yj && vInTurn[i] === vInTurn[j]) return yi === 0;
    }
    // two vehicles on the same path through the junction (short chord nodes of roadsV2 hold several of them): the one further along leads
    if (vInTurn[i] === 1 && vInTurn[j] === 1 && vSrcKey[i] === vSrcKey[j]) return tProg[i] > tProg[j] || (tProg[i] === tProg[j] && i < j);
    const dot = qHx[i] * qHx[j] + qHz[i] * qHz[j];
    if (dot > 0.7) return false;                       // same direction: plain following
    const ti = vInTurn[i], tj = vInTurn[j];
    if (ti === 0 && tj === 0 && vGo[i] !== vGo[j]) return vGo[i] === 1; // already past the stop line: clear the junction first
    if (ti !== tj) return ti === 1;                    // already in the junction beats entering
    if (ti === 0 && (vWait[i] > 6 || vWait[j] > 6)) return waitFirst(i, j);   // waited longest goes first (breaks yield cycles)
    if (ti === 1) {                                    // both inside: whoever entered first goes first
      const ai = vTurnAge[i], aj = vTurnAge[j];
      return ai > aj + 0.02 || (ai >= aj - 0.02 && i < j);
    }
    if (dot < -0.7) {                                  // oncoming: straight beats turning, else lower id
      const si = vNVT[i] >= 12, sj = vNVT[j] >= 12;
      return si !== sj ? si : i < j;
    }
    // crossing / merging: yield to the vehicle approaching from the kerb-opposite side (left-hand: from the left; right-hand: from the right)
    // (decided from the headings only, so the relation is exactly antisymmetric: never both or neither)
    const lj = SIDE * (qHx[j] * qHz[i] - qHz[j] * qHx[i]);     // > 0: j heads towards i's left side, i.e. comes from i's right
    return lj > 0.05 || (lj >= -0.05 && i < j);
  }
  // Constant-acceleration model used to line vehicles up in time (accelerate at PRED_A up to max(v, PRED_VC)).
  function distAt(v, t) {
    const vc = v > PRED_VC ? v : PRED_VC, tc = (vc - v) / PRED_A;
    return t < tc ? v * t + 0.5 * PRED_A * t * t : v * tc + 0.5 * PRED_A * tc * tc + vc * (t - tc);
  }
  function timeAt(v, x) {
    const vc = v > PRED_VC ? v : PRED_VC, dacc = (vc * vc - v * v) / (2 * PRED_A);
    return x <= dacc ? (Math.sqrt(v * v + 2 * PRED_A * x) - v) / PRED_A : (vc - v) / PRED_A + (x - dacc) / vc;
  }
  function probe(i, v) {
    hitJ = -1;
    const hl = 0.5 * vLen[i];
    const la = Math.min(LOOK_MAX, LOOK_MIN + 0.8 * v);
    const nq = Math.ceil(la / PSTEP);
    const b = i * PK, f0 = hl / PSTEP;
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
    for (let q = 0; q <= nq; q++) {          // front point at q*PSTEP ahead of our front
      tqA[q] = timeAt(v, q * PSTEP);
      const fk = f0 + q, k = Math.min(PK - 2, Math.floor(fk)), fr = Math.min(1.5, fk - k);
      const x = pPX[b + k] + (pPX[b + k + 1] - pPX[b + k]) * fr;
      const z = pPZ[b + k] + (pPZ[b + k + 1] - pPZ[b + k]) * fr;
      sxA[q] = x; szA[q] = z;
      if (x < mnx) mnx = x; if (x > mxx) mxx = x;
      if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    // static colliders: sample the swept front (every PSTEP/2) against boxes of the carriageway-only grid
    hitS = 1e9;
    if (vInTurn[i] !== 0 || vLatD[i] !== 0 || K_2W[vKind[i]] || kBlk[laneKey(vRoad[i], vDir[i], vLane[i])] || rLen[vRoad[i]] - vS[i] <= Math.max(TURN_R, trIn(vRoad[i], vDir[i])) + la + 4) {
      const rw = 0.5 * vWid[i] + 0.4;
      for (let q = 0; q <= nq && hitS > 1e8; q++) for (let h = 0; h < 2; h++) {
        let x = sxA[q], z = szA[q];
        if (h) { if (q === nq) break; x = 0.5 * (x + sxA[q + 1]); z = 0.5 * (z + szA[q + 1]); }
        const a = SC.vehAt(x, z); if (!a) continue;
        for (let k = 0; k < a.length; k++) {
          const b = a[k];
          if (!NOSY && qY[i] > b.y1 + 0.5) continue;                                  // box below the surface we drive on
          if (x + rw > b.minX && x - rw < b.maxX && z + rw > b.minZ && z - rw < b.maxZ) { hitS = (q + 0.5 * h) * PSTEP; break; }
        }
        if (hitS < 1e8) break;
      }
    }
    {
      const pObs = ctx.driving?.obstacle;
      if (pObs && pObs.active && Math.abs(qY[i] - (pObs.y || 0)) <= LV_DY) {
        const odx = pObs.x - qX[i], odz = pObs.z - qZ[i];
        if (odx * odx + odz * odz < 1764) {
          const ohL = 0.5 * (pObs.L + vLen[i]) + 1.0, ohW = 0.5 * (pObs.W + vWid[i]) + 0.45;
          for (let q = 0; q <= nq; q++) {
            const dx = sxA[q] - pObs.x, dz = szA[q] - pObs.z;
            const f = dx * pObs.hx + dz * pObs.hz;
            if (f > ohL || f < -ohL) continue;
            const l = dx * pObs.hz - dz * pObs.hx;
            if (l > ohW || l < -ohW) continue;
            const dHit = q * PSTEP;
            if (dHit < hitS) hitS = dHit;
            break;
          }
        }
      }
    }
    const R = 7.5, GR = R + 7.5;
    const cx0 = gCell(mnx - GR, 0), cx1 = gCell(mxx + GR, 0), cz0 = gCell(mnz - GR, 0), cz1 = gCell(mxz + GR, 0);
    const wi = vWid[i];
    const hxi = qHx[i], hzi = qHz[i];
    stampNo++;
    let bestQ = nq + 1;
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let e = gHead3[cz * GC + cx]; e >= 0; e = gNext3[e]) {
        const j = (e / 3) | 0;
        if (j === i || gStamp[j] === stampNo || j === vIgn[i]) continue;
        if (Math.abs(qY[i] - qY[j]) > LV_DY) continue;                       // another level (deck over a boulevard, ramp over a street)
        gStamp[j] = stampNo;
        if ((vMode[j] === MD_EXITW || vMode[j] === MD_EXITA) && vInTurn[i] === 0) continue;   // stands off the road at a car park exit: no reason to stop (the hard guard still applies)
        if (vMode[j] >= MD_ENTER && vMode[j] <= MD_MERGE && vInTurn[i] === 0 && (qX[j] - qX[i]) * hxi + (qZ[j] - qZ[i]) * hzi < 0) continue;   // turning in or out behind us: it waits for us
        if (vInTurn[i] === 0 && vInTurn[j] === 0 && vRoad[i] === vRoad[j] && vDir[i] === vDir[j] && vLatD[i] === 0 && vLatD[j] === 0 && vMode[j] === 0) continue;   // same road and direction, both straight: the same lane is car-following (IDM leader), neighbouring lanes never conflict (junction exits are handled by boxConflict, the hard guard by moveBlocked)
        const bj = j * PK;
        if (followsMe(i, j)) continue;
        if (pBB[j * 4] > mxx + R || pBB[j * 4 + 1] < mnx - R || pBB[j * 4 + 2] > mxz + R || pBB[j * 4 + 3] < mnz - R) continue;
        const vj = vV[j], moving = vj > 0.3;
        const lim = vLim[j], limV = vLimV[j];
        const par = Math.abs(hxi * qHx[j] + hzi * qHz[j]) > 0.7;
        // j is standing still waiting for us and we have right of way: squeeze past with a thin margin
        const squeeze = !moving && (vBlkT[i] > NUDGE_T || (vHit[j] === i && hasPriority(i, j)) || vGB[j] === i);
        const hLj = 0.5 * vLen[j] + (squeeze ? 0.3 : LONG_M);
        const hWj = 0.5 * (vWid[j] + wi) + (squeeze ? 0.2 : LAT_M);
        const g = par ? 0 : 0.2 * (v + vj);
        for (let q = 0; q < bestQ; q++) {
          let jx, jz, hx, hz;
          const tt = tqA[q];
          const dj = Math.min(distAt(vj, tt), lim + limV * tt);
          if (dj <= 0.01) { jx = qX[j]; jz = qZ[j]; hx = qHx[j]; hz = qHz[j]; }
          else {
            const fk = dj / PSTEP, k = Math.min(PK - 2, Math.floor(fk)), fr = Math.min(1, fk - k);
            const ax = pPX[bj + k], az = pPZ[bj + k], ex = pPX[bj + k + 1] - ax, ez = pPZ[bj + k + 1] - az;
            jx = ax + ex * fr; jz = az + ez * fr;
            const el = Math.hypot(ex, ez) || 1; hx = ex / el; hz = ez / el;
          }
          const dx = sxA[q] - jx, dz = szA[q] - jz;
          const hL = hLj + g + (par ? 0.2 * vj : 0), hW = hWj + g;
          const f = dx * hx + dz * hz;
          if (f > hL || f < -hL) continue;
          const l = dx * hz - dz * hx;
          if (l > hW || l < -hW) continue;
          if (q > 0 && dj > 0.01 && hasPriority(i, j)) break;   // j has to give way to us
          bestQ = q; hitJ = j; break;
        }
      }
    }
    hitA = bestQ * PSTEP;
  }

  // Junction conflict: does the planned turn of entering vehicle i cross the path of a vehicle that is already
  // inside the junction (pure path exclusion, so nobody inside ever has to wait for a late entrant) or of one that
  // is about to enter with right of way? The latter only counts when it can reach the junction before we have
  // cleared it (time-to-conflict from the constant-acceleration model), when it is not held by its red light and
  // not stuck in a queue behind a standing car. Yielding vehicles simply wait outside; no teleport, no forced entry.
  const BZ = 10;
  const bzx = new Float64Array(BZ + 1), bzz = new Float64Array(BZ + 1);
  const vBoxJ = new Int32Array(N).fill(-1);   // who we are waiting for (debug)
  // mid-block (far from the next junction, straight lane): nothing can cross the path, so the probe (static obstacles, scripted
  // lot drives, lane changers) runs at half rate
  const probeMid = (i, v) => vInTurn[i] === 0 && vLatD[i] === 0 && !inOverlap(vRoad[i], vDir[i], vS[i]) && !rHasLC[vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1)] && rLen[vRoad[i]] - vS[i] > TURN_R + 30 + 2 * v;
  // a conflict found stays valid for 2 more frames (the vehicle keeps waiting); a clear result is re-checked every frame
  const vBoxT = new Uint8Array(N);
  function boxCached(i) {
    if (vBoxT[i] > 0) { vBoxT[i]--; return true; }
    if (boxConflict(i)) { vBoxT[i] = vV[i] < 0.3 ? 5 : 2; return true; }
    return false;
  }
  function boxConflict(i) {
    vBoxJ[i] = -1;
    if (NOBOX) return false;
    const oi = i * 8;
    const vi = vV[i];
    const dC = Math.max(0, rLen[vRoad[i]] - trIn(vRoad[i], vDir[i]) - vS[i]);
    const tClear = timeAt(vi, dC + tL[i] + vLen[i]) + TCLEAR_M;   // when we have left the junction paths
    for (let k = 0; k <= BZ; k++) {
      const u = k / BZ, mu = 1 - u;
      const b0 = mu * mu * mu, b1 = 3 * mu * mu * u, b2 = 3 * mu * u * u, b3 = u * u * u;
      bzx[k] = b0 * tP[oi] + b1 * tP[oi + 2] + b2 * tP[oi + 4] + b3 * tP[oi + 6];
      bzz[k] = b0 * tP[oi + 1] + b1 * tP[oi + 3] + b2 * tP[oi + 5] + b3 * tP[oi + 7];
    }
    const mx = bzx[BZ >> 1], mz = bzz[BZ >> 1];
    const hxi = qHx[i], hzi = qHz[i];
    const ownKey = laneKey(vRoad[i], vDir[i], vLane[i]);
    const cx0 = gCell(mx, -2), cx1 = gCell(mx, 2), cz0 = gCell(mz, -2), cz1 = gCell(mz, 2);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
        if (j === i || Math.abs(qY[i] - qY[j]) > LV_DY) continue;
        let u0, dJ = 0;
        const vj = vV[j];
        const turning = vInTurn[j] === 1;
        if (turning) {
          if (vSrcKey[j] === ownKey || followsMe(i, j)) continue;            // same approach lane: following
          // roadsV2 chain / ramp nodes: a vehicle inside that heads the same way (merge / diverge / bend) is handled by the probe + merge priority;
          // waiting for it here deadlocks with its own hard guard (it is held by our footprint while we wait for it)
          const keep = NODE_KEEP[vDir[i] > 0 ? rTo[vRoad[i]] : rFrom[vRoad[i]]] === 1;
          if (keep && qHx[j] * hxi + qHz[j] * hzi > 0.7) continue;
          // weaving ramps: j stands because i is in its way, and nothing is in the way of i: i drives on (the hard guard still applies)
          if (keep && vWait[i] > 3 && vj < 0.3 && vHit[j] === i && vHit[i] !== j && vGB[i] !== j) continue;
          u0 = Math.max(0, (tProg[j] - 0.5 * vLen[j]) / tL[j]);
        } else {
          if (qHx[j] * hxi + qHz[j] * hzi > 0.7) {                          // same direction: following in a lane, but
            // neighbouring lanes of the same approach may still cross inside the junction: the one further ahead goes first
            if (vRoad[j] !== vRoad[i] || vDir[j] !== vDir[i] || vLane[j] === vLane[i]) continue;
            if (vWait[i] > 6 || vWait[j] > 6) { if (!waitFirst(j, i)) continue; }
            else if (!(vS[j] > vS[i] || (vS[j] === vS[i] && j < i))) continue;
            if (rLen[vRoad[j]] - vS[j] > Math.max(TURN_R, trIn(vRoad[j], vDir[j])) + 14 + 1.5 * vj) continue;
          } else if (rLen[vRoad[j]] - vS[j] > Math.max(TURN_R, trIn(vRoad[j], vDir[j])) + 14 + 1.5 * vj || !hasPriority(j, i)) continue;
          { const Lj = leadOf[j]; if (Lj >= 0 && vV[Lj] < 1 && vS[Lj] - vS[j] < 25) continue; }   // j is queued behind a standing car: it cannot enter before that one
          const nj = vDir[j] > 0 ? rTo[vRoad[j]] : rFrom[vRoad[j]];
          if (ixSig[nj] === 1) { const ls = lightState(nj, vRoad[j]); if (ls !== 0 && (!vGo[j] || (ls === 2 && vj < 0.8))) continue; }   // j is held by its red light (also when it stands a hair past the stop line: it cannot enter before its green)
          u0 = 0;
          dJ = Math.max(0, rLen[vRoad[j]] - trIn(vRoad[j], vDir[j]) - vS[j] - 0.5 * vLen[j]);
          if (timeAt(vj, dJ) > tClear) continue;   // j only reaches the junction after we are out of it
        }
        let thr = 0.5 * (vWid[i] + vWid[j]) + BOX_M + BOX_LK * (vLen[i] + vLen[j]);
        if (rNC[vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1)] >= 3 && (turning ? (kRoad[vSrcKey[j]] === vRoad[i] && kDir[vSrcKey[j]] === vDir[i]) : (vRoad[j] === vRoad[i] && vDir[j] === vDir[i]))) thr = 0.5 * (vWid[i] + vWid[j]) + 0.3;   // 3+ lanes of one approach are only 3.2-3.9 m apart: neighbouring lanes need physical room, not the junction clearance
        const thr2 = thr * thr;
        const oj = j * 8;
        for (let m = 0; m <= BZ; m++) {
          const u = u0 + (1 - u0) * (m / BZ), mu = 1 - u;
          const b0 = mu * mu * mu, b1 = 3 * mu * mu * u, b2 = 3 * mu * u * u, b3 = u * u * u;
          const jx = b0 * tP[oj] + b1 * tP[oj + 2] + b2 * tP[oj + 4] + b3 * tP[oj + 6];
          const jz = b0 * tP[oj + 1] + b1 * tP[oj + 3] + b2 * tP[oj + 5] + b3 * tP[oj + 7];
          for (let k = 0; k <= BZ; k++) {
            const dx = bzx[k] - jx, dz = bzz[k] - jz;
            if (dx * dx + dz * dz < thr2) {
              if (turning || !CONFLICT_WINDOWS) { vBoxJ[i] = j; return true; }
              // approaching j: only a conflict if both occupy this crossing point at overlapping times (not for the whole path)
              const dj = dJ + (u0 + (1 - u0) * (m / BZ)) * tL[j], di = dC + (k / BZ) * tL[i];
              const ja = timeAt(vj, Math.max(0, dj - 0.5 * vLen[j])), jc = timeAt(vj, dj + 0.5 * vLen[j]);
              const ia = timeAt(vi, Math.max(0, di - 0.5 * vLen[i])), ic = timeAt(vi, di + 0.5 * vLen[i]);
              if (ja < ic + WIN_M && jc + WIN_M > ia) { vBoxJ[i] = j; return true; }
            }
          }
        }
      }
    }
    return false;
  }

  // Hard guard: would moving vehicle i forward by dlt (m) put its footprint into another one?
  function moveBlocked(i, dlt, relief) {
    const pObs = ctx.driving?.obstacle;
    const nearPObs = !!(pObs && pObs.active && (pObs.x - qX[i]) * (pObs.x - qX[i]) + (pObs.z - qZ[i]) * (pObs.z - qZ[i]) < 576);
    // straight car lane, clear of junctions / overlapping roads / active lane changes / static obstacles: every vehicle that could move into this one
    // runs its own guard; skip pose, static, and dynamic scans when moving forward (dlt > 0) on a clean mid-block segment with no probe hit
    if (!relief && !nearPObs && dlt > 0 && !vInTurn[i] && vLatD[i] === 0 && vHit[i] < 0 && !K_2W[vKind[i]] &&
        !kBlk[laneKey(vRoad[i], vDir[i], vLane[i])] && !inOverlap(vRoad[i], vDir[i], vS[i]) &&
        !rHasLC[vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1)] && vS[i] + dlt < rLen[vRoad[i]] - trIn(vRoad[i], vDir[i]) - 6) {
      const L = leadOf[i];
      if (L < 0 || vS[L] - vS[i] - 0.5 * (vLen[L] + vLen[i]) > dlt + 0.5) return false;
    }
    if (vInTurn[i]) { const t0 = tProg[i]; tProg[i] = t0 + dlt; poseTurn(i); tProg[i] = t0; }
    else {
      const s0 = vS[i], s1 = s0 + dlt, ts = rLen[vRoad[i]] - trIn(vRoad[i], vDir[i]);
      if (s1 >= ts) { const t0 = tProg[i]; tProg[i] = s1 - ts; poseTurn(i); tProg[i] = t0; }
      else { vS[i] = s1; poseStraight(i); vS[i] = s0; }
    }
    const x = pX, y = pY, z = pZ, hx = pS, hz = pC, li = vLen[i], wi = vWid[i];
    {
      const sl = SC.vehAt(x, z);
      if (sl) {
        const g = staticGap(sl, x, z, hx, hz, li, wi, y);
        if (g < GUARD_GAP) {
          const g0 = staticGap(sl, qX[i], qZ[i], qHx[i], qHz[i], li, wi, y);
          if (g < g0 - 0.01 || g < 0.04 || (g < 0.3 && g0 > g)) { vGB[i] = -1; return true; }
        }
      }
    }
    if (nearPObs && Math.abs(y - (pObs.y || 0)) <= LV_DY) {
      const pdx = pObs.x - x, pdz = pObs.z - z, prr = 0.5 * (li + pObs.L) + 0.6;
      if (pdx * pdx + pdz * pdz <= prr * prr) {
        const pg = obbGap(x, z, hx, hz, li, wi, pObs.x, pObs.z, pObs.hx, pObs.hz, pObs.L, pObs.W);
        if (pg < GUARD_GAP) {
          const pg0 = obbGap(qX[i], qZ[i], qHx[i], qHz[i], li, wi, pObs.x, pObs.z, pObs.hx, pObs.hz, pObs.L, pObs.W);
          if (pg < pg0 - 0.01 || pg < 0.04) { vGB[i] = -1; return true; }
        }
      }
    }
    if (!relief && !nearPObs && dlt > 0 && !vInTurn[i] && vLatD[i] === 0 && vHit[i] < 0 && !inOverlap(vRoad[i], vDir[i], vS[i]) && !rHasLC[vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1)] &&
        vS[i] + dlt < rLen[vRoad[i]] - trIn(vRoad[i], vDir[i]) - 6) {
      const L = leadOf[i];
      if (L < 0 || vS[L] - vS[i] - 0.5 * (vLen[L] + li) > dlt + 0.5) return false;
    }
    const cx0 = gCell(x, -1), cx1 = gCell(x, 1), cz0 = gCell(z, -1), cz1 = gCell(z, 1);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
        if (j === i || Math.abs(y - qY[j]) > LV_DY) continue;
        const dx = qX[j] - x, dz = qZ[j] - z, rr = 0.5 * (li + vLen[j]) + 0.5;
        if (dx * dx + dz * dz > rr * rr) continue;
        const g = obbGap(x, z, hx, hz, li, wi, qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]);
        if (g < GUARD_GAP) {
          // already squeezed closer than the guard: moves that do not make it worse are fine (else both are locked for good)
          const g0 = obbGap(qX[i], qZ[i], qHx[i], qHz[i], li, wi, qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]);
          if (relief ? (g < 0.012 || g < g0 - 0.02) : (g < g0 - 0.01 || g < 0.04)) { vGB[i] = j; return true; }
        }
      }
    }
    return false;
  }

  // ---- Give way by backing out (no teleports) ------------------------------
  // A pair (or short cycle) of vehicles that block each other inside a junction (merging / opposing turns) resolves
  // itself: the one that entered later reverses slowly along its own path (hard guard checked) and waits.
  function rankLower(i, j) {
    const ai = vInTurn[i] ? vTurnAge[i] : -1, aj = vInTurn[j] ? vTurnAge[j] : -1;
    return ai < aj - 0.02 || (ai <= aj + 0.02 && i > j);
  }
  const inJunction = (i) => vInTurn[i] === 1 || rLen[vRoad[i]] - vS[i] < Math.max(TURN_R, trIn(vRoad[i], vDir[i])) + 6 + 0.5 * vLen[i];   // (the body counts: a long vehicle 17 m from the node still blocks the turn paths)
  function blockerOf(x) {
    if (vV[x] > 0.3) return -1;
    if (vGB[x] >= 0 && vStuckT[x] > 1) return vGB[x];
    if (vHit[x] >= 0 && vBlkT[x] > 1) return vHit[x];
    if ((vWhy[x] & 4) && vBoxJ[x] >= 0) return vBoxJ[x];
    if ((vWhy[x] & 8) && leadOf[x] >= 0) return leadOf[x];
    return -1;
  }
  function inBlockerCycle(i, j) {
    let cur = j;
    for (let step = 0; step < 6; step++) {
      if (cur < 0) return false;
      if (cur === i) return true;
      cur = blockerOf(cur);
    }
    return false;
  }
  function tryReverse(i, j) {
    if (j < 0 || vRevLeft[i] > 0 || vHold[i] > 0 || vRevCool[i] > 0 || vV[j] > 0.3 || !inJunction(i)) return;
    const cyc = vStop[i] > 10 && inBlockerCycle(i, j);
    if (!(vGB[j] === i || vHit[j] === i || vStuckT[j] > REV_T || cyc)) return;
    if (!rankLower(i, j) && !(vRevLeft[j] <= 0 && (vStuckT[i] > REV_T + 15 || vBlkT[i] > REV_T + 15 || (cyc && (!vInTurn[i] || vStop[i] > 16))))) return;
    vRevLeft[i] = REV_D; vRevFor[i] = j; vRevTot[i] = 0; vRevCool[i] = 25; vRevCount[i]++;
  }
  // blocker id (-1 if clear) at the approach-lane spot a vehicle returns to on unTurn
  function unTurnBlocker(i) {
    const key = vSrcKey[i], r1 = kRoad[key], d1 = kDir[key], k1 = kLane[key];
    const s = rLen[r1] - trIn(r1, d1) - 0.02, tx = tdx(r1, d1), tz = tdz(r1, d1), off = laneOff(r1, d1, k1);
    const x = startX(r1, d1) + tx * s + SIDE * tz * off, z = startZ(r1, d1) + tz * s - SIDE * tx * off, y = rYs(r1, d1, s);
    const cx0 = gCell(x, -1), cx1 = gCell(x, 1), cz0 = gCell(z, -1), cz1 = gCell(z, 1);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
        if (j === i || Math.abs(qY[j] - y) > LV_DY) continue;
        const g = obbGap(x, z, tx, tz, vLen[i], vWid[i], qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]);
        if (g < 0.04) return j;
        if (g < 0.25) {
          const g0 = obbGap(qX[i], qZ[i], qHx[i], qHz[i], vLen[i], vWid[i], qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]);
          if (g < g0 - 0.01) return j;
        }
      }
    }
    return -1;
  }
  const unTurnClear = (i) => unTurnBlocker(i) < 0;
  function unTurn(i) {                      // step back out of a just-started turn onto the approach lane
    vOp[i] = 2;
    const key = vSrcKey[i], r1 = kRoad[key];
    vRoad[i] = r1; vDir[i] = kDir[key]; vLane[i] = kLane[key];
    vS[i] = rLen[r1] - trIn(r1, vDir[i]) - 0.02; vInTurn[i] = 0; vLatD[i] = 0; vGo[i] = ixSig[vSrcNode[i]];
  }
  // Wedged against a fixed structure: stop (already done by the guard) and wait; after a while step back out of a
  // just-started turn / re-plan before the junction so the vehicle takes another lane or exit. Never moves through it.
  function staticYield(i) {
    vStuckT[i] = 0;
    if (vInTurn[i]) { if (tProg[i] < 5 && unTurnClear(i)) { unTurn(i); chooseNext(i); } return; }
    if (rLen[vRoad[i]] - vS[i] < TURN_R + 40) chooseNext(i);
  }
  // returns true while vehicle i is reversing or holding after a reverse (normal driving is skipped)
  function doReverse(i, dt) {
    if (vRevLeft[i] <= 0) {
      if (vHold[i] <= 0) return false;
      const j = vRevFor[i];
      // stay put while the vehicle we gave way to is still crossing close by (max 25 s in total)
      if (j >= 0 && vRevTot[i] < 40 && vInTurn[j] && Math.hypot(qX[j] - qX[i], qZ[j] - qZ[i]) < 0.5 * (vLen[i] + vLen[j]) + 5) {
        vRevTot[i] += dt; if (vHold[i] < 0.6) vHold[i] = 0.6;
      }
      vHold[i] -= dt; vV[i] = 0; vBrk[i] = 1; return true;
    }
    vV[i] = 0; vBrk[i] = 0;
    const j = vRevFor[i];
    // keep backing out while the vehicle we give way to is still held up by us
    if (vRevLeft[i] < 1 && j >= 0 && vRevTot[i] < 16 && vV[j] < 0.3 && (vHit[j] === i || vGB[j] === i)) vRevLeft[i] = 1.5;
    const st = REV_V * dt;
    vRevTot[i] += st;
    if (vInTurn[i] && tProg[i] - st < 0.05) {
      const k = unTurnBlocker(i);
      if (k >= 0) {
        if (vRevLeft[k] <= 0 && vHold[k] <= 0 && qHx[k] * qHx[i] + qHz[k] * qHz[i] > 0.5 &&
            (qX[k] - qX[i]) * qHx[i] + (qZ[k] - qZ[i]) * qHz[i] < 0) { vRevLeft[k] = REV_D; vRevFor[k] = vRevFor[i]; vRevTot[k] = 0; vRevBlk[k] = 0; }
        if ((vRevBlk[i] += dt) > 10) { vRevLeft[i] = 0; vHold[i] = 2; vRevBlk[i] = 0; vRevCool[i] = 25; }
        return true;
      }
      unTurn(i);
      if (vSRev[i]) { vSRev[i] = 0; chooseNext(i); }
      else if (vStop[i] > 15) replan(i);
    }   // backed out of a turn that a fixed obstacle blocks: plan another one
    if (!vInTurn[i] && vS[i] - st < 0) { vRevLeft[i] = 0; vHold[i] = 4; vRevCool[i] = 25; return true; }
    if (moveBlocked(i, -st, true)) {
      // something stands right behind us: ask it to back up too (queue shuffles back), give up after 10 s
      const k = vGB[i];
      if (k >= 0 && vRevLeft[k] <= 0 && vHold[k] <= 0 && qHx[k] * qHx[i] + qHz[k] * qHz[i] > 0.5 &&
          (qX[k] - qX[i]) * qHx[i] + (qZ[k] - qZ[i]) * qHz[i] < 0) { vRevLeft[k] = REV_D; vRevFor[k] = vRevFor[i]; vRevTot[k] = 0; vRevBlk[k] = 0; }
      if ((vRevBlk[i] += dt) > 10) { vRevLeft[i] = 0; vHold[i] = 2; vRevBlk[i] = 0; vRevCool[i] = 25; }
      return true;
    }
    vRevBlk[i] = 0;
    if (vInTurn[i]) tProg[i] -= st; else vS[i] -= st;
    vOp[i] = 3;
    vRevLeft[i] -= st;
    if (vRevLeft[i] <= 0) { vHold[i] = 4; vStuckT[i] = 0; vBlkT[i] = 0; vRevCool[i] = 25; }
    return true;
  }

  // ---- Lane changes (MOBIL-style) -----------------------------------------
  // A car on a road with two car lanes looks at the neighbouring lane every ~8 frames: gain = a_new - a_cur (IDM accelerations
  // against the leader in each lane) - 0.2 * braking it would impose on the new follower; it changes when the gain beats a threshold
  // (a little lower towards the kerb lane) and it is safe (IDM braking of the new follower <= 2.5 m/s2, own <= 2 m/s2, gaps >= 2 m,
  // nobody else changing into the same spot). The lateral move is interpolated over LC_T seconds (vLatD shrinks to 0, yaw follows)
  // and every lateral step goes through the footprint guard; if the guard holds it for 4 s the change is aborted back to the old lane.
  // Heavy vehicles and two-wheelers keep their kerb lane (and are passed). No change near a junction or while heading for a driveway.
  const LC_T = 2.5, LC_LIST = 256;
  const lcList = new Int32Array(LC_LIST); let lcN = 0;
  let pLead = -1, pFol = -1;
  function prospect(i, key, s) {
    pLead = -1; pFol = -1;
    for (let p = bucket[key], e = bucket[key + 1]; p < e; p++) {
      const j = order[p];
      if (j === i || keyOf[j] !== key) continue;
      if (vS[j] > s) { pLead = j; break; }
      pFol = j;
    }
  }
  function changeLane(i, k) {
    vOp[i] = 4;
    const r = vRoad[i], d = vDir[i], old = vLane[i];
    vLcOld[i] = old; vLatD[i] = laneOff(r, d, old) - laneOff(r, d, k); vLatR[i] = Math.abs(vLatD[i]) / LC_T;
    vLane[i] = k; vLcBlk[i] = 0; vLcCD[i] = 5 + 3 * rng();
    planTurn(i, false);
    if (lcN < LC_LIST) lcList[lcN++] = i;
    rHasLC[r * 2 + (d > 0 ? 0 : 1)] = 1;
    lcCount++;
  }
  const vStatT = new Float32Array(N), vSRev = new Uint8Array(N);        // time stopped in front of a static obstacle / backing out of a blocked turn
  function staticLane(i, s) {
    const r = vRoad[i], d = vDir[i], cur = vLane[i], q = r * 2 + (d > 0 ? 0 : 1), nc = rNC[q], base = rKey[q];
    for (let o = 1; o < nc; o++) for (let sg = -1; sg <= 1; sg += 2) {
      const k = cur + sg * o;
      if (k < 0 || k >= nc || kBlk[base + k] || Math.abs(o) > 1) continue;      // adjacent lane only
      prospect(i, base + k, s);
      const gA = pLead >= 0 ? vS[pLead] - s - 0.5 * (vLen[pLead] + vLen[i]) : 1e9, gB = pFol >= 0 ? s - vS[pFol] - 0.5 * (vLen[pFol] + vLen[i]) : 1e9;
      if (gA < 5 || gB < 5) continue;
      changeLane(i, k); flow.staticLC++; return;
    }
  }
  let lcCount = 0, lcAbort = 0;
  function tryLaneChange(i, v, v0, dNode) {
    const kd = vKind[i];
    const r = vRoad[i], d = vDir[i], s = vS[i], cur = vLane[i];
    if (kd === BUS && busAt[r * 2 + (d > 0 ? 0 : 1)] > 0 && busSkip[i] !== r * 2 + (d > 0 ? 0 : 1)) return;      // stop ahead: stay at the kerb
    if (dNode < TURN_R + 12 + (LC_T + 0.5) * v || s < 14) return;
    let want = -1;
    const nc = rNC[r * 2 + (d > 0 ? 0 : 1)];
    if (nc > 1 && vNTK[i] > 0) want = vNTK[i] === 1 ? nc - 1 : 0;   // turn lanes: kerb-side turners keep to the kerb lane, far-side turners use the inner lane
    if (want === cur) want = -1;
    if (vSite[i] >= 0) { const st = sites[vSite[i]]; if (r === st.r && d === st.d) { if (cur !== st.lane && st.s - s > 55) want = st.lane; else return; } }
    const base = rKey[r * 2 + (d > 0 ? 0 : 1)], L = leadOf[i];
    const af = IDM_A * (1 - Math.pow(v / v0, 4));
    const aCur = L >= 0 ? idmTerm(v, vS[L] - s - 0.5 * (vLen[L] + vLen[i]), vV[L]) : 0;
    if (K_KERB[kd] && want < 0) return;                                  // heavy vehicles stay in the kerb lane unless they have to turn across
    if (want < 0 && aCur > -0.25 && cur === nc - 1) return;      // nothing in the way and already in the kerb lane
    let best = -1, bestG = -1e9;
    for (let k = cur - 1; k <= cur + 1; k += 2) {
      if (k < 0 || k >= nc || kBlk[base + k] || (want >= 0 && k !== want)) continue;
      prospect(i, base + k, s);
      const gA = pLead >= 0 ? vS[pLead] - s - 0.5 * (vLen[pLead] + vLen[i]) : 1e9;
      const gB = pFol >= 0 ? s - vS[pFol] - 0.5 * (vLen[pFol] + vLen[i]) : 1e9;
      if (gA < 2 + 0.15 * v || gB < 2.5) continue;
      const aO = pLead >= 0 ? idmTerm(v, gA, vV[pLead]) : 0;
      const aF = pFol >= 0 ? idmTerm(vV[pFol], gB, v) : 0;
      if (aO < -2 || aF < -2.5) continue;
      let busy = false;
      for (let a = 0; a < lcN; a++) { const j = lcList[a]; if (vRoad[j] === r && vDir[j] === d && (vLane[j] === k || vLcOld[j] === k) && Math.abs(vS[j] - s) < 14 + vLen[i]) { busy = true; break; } }
      if (busy) continue;
      const gain = aO - aCur + 0.2 * aF - (k > cur ? 0.2 : 0.35) + (want >= 0 ? 10 : 0);
      if (gain > 0 && gain > bestG) { bestG = gain; best = k; }
    }
    if (best >= 0) changeLane(i, best);
  }
  // one lateral step of a lane change; false = held by the guard
  function latStep(i, dt) {
    const d = vLatD[i], st = Math.min(Math.abs(d), vLatR[i] * dt);
    vLatD[i] = d - Math.sign(d) * st;
    if (moveBlocked(i, 0, false)) {
      vLatD[i] = d;
      if ((vLcBlk[i] += dt) > 4) {                               // give up: back to the lane we came from
        const r = vRoad[i], dr = vDir[i], old = vLcOld[i];
        vLatD[i] = laneOff(r, dr, vLane[i]) + d - laneOff(r, dr, old);
        vLane[i] = old; vLcBlk[i] = 0; vLcCD[i] = 10; lcAbort++;
        planTurn(i, false);
      }
    } else vLcBlk[i] = 0;
  }

  // ---- Time of day: fleet activity (peak / night), arterial slow-down -------
  const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const win = (h, a, b, ramp = 0.5) => smooth(a - ramp, a, h) * (1 - smooth(b, b + ramp, h));   // 1 inside [a,b], smooth edges
  function refreshActivity() {
    const h = timeNow();
    { let v = 0, n = 0; for (const i of busList) if (vAct[i] && !vLeave[i]) { v += vV[i]; n++; } if (n > 3) busAvg += (Math.min(9, Math.max(1.2, v / n)) - busAvg) * 0.04; }
    wPeak = Math.max(win(h, 7.5, 9.5), win(h, 17, 19.5));
    wDemand = Math.min(1, demand(h) / 1.8);   // people fleet fraction from the 24 h demand curve
    { const t = Math.min(1, Math.max(0, (demand(h) - 0.25) / 0.75)); bubbleR = 2600 - 1500 * t * t * (3 - 2 * t); }   // crowded bubble at peak, spread thin at night
    wNight = Math.max(win(h, 22, 24), win(h, 0, 6, 0.5), win(h + 24, 22, 30));   // 22:00 - 06:00
    slowF = 1 - (1 - PEAK_SLOW) * wPeak;
    // road budget: the bubble carries VEH_PER_KM2 vehicles per km2; the parking-managed drivers have priority, the rest of the fleet thins out
    let wantOther = 0;
    for (let k = 0; k < KIND_COUNT; k++) {
      if (MANAGED[k]) continue;
      const a = ACTIVITY[K_GROUP[k]];
      wantOther += kindCount[k] * dens * Math.min(1, K_GROUP[k] === G_PEOPLE ? wDemand : a[1] + (a[0] - a[1]) * wPeak + (a[2] - a[1]) * wNight);
    }
    const budget = VEH_PER_KM2 * Math.PI * (bubbleR / 1000) * (bubbleR / 1000);
    const otherScale = Math.min(1, Math.max(0.35, (budget - nDrive) / Math.max(1, wantOther)));
    for (let i = 0; i < N; i++) {
      const k = vKind[i], a = ACTIVITY[K_GROUP[k]];
      if (MANAGED[k]) continue;                 // parking-managed cars follow their trips, not the demand curve
      const frac = K_GROUP[k] === G_PEOPLE ? wDemand : a[1] + (a[0] - a[1]) * wPeak + (a[2] - a[1]) * wNight;
      const on = vIdx[i] < Math.round(kindCount[k] * dens * Math.min(1, frac) * otherScale) || i === rider;
      if (on) {
        vLeave[i] = 0;
        if (!vAct[i] && !vPend[i]) { vPend[i] = 1; pendCount++; }   // joins on a free spot outside the drawn range
      } else {
        if (vPend[i]) { vPend[i] = 0; pendCount--; }
        if (vAct[i]) { if (initial) vAct[i] = 0; else vLeave[i] = 1; }   // keeps driving until it is out of sight, then it is switched off
      }
    }
  }

  function update(dtF) {
    dtF = Math.min(Math.max(dtF, 0), 0.1);
    frameNo++;
    simT += dtF;
    if (ctx.camera) {
      ctx.camera.updateMatrixWorld();
      frM.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse); fr.setFromProjectionMatrix(frM);
    }
    if (ctx.player && ctx.player.enabled && ctx.player.position) { viewX = ctx.player.position.x; viewZ = ctx.player.position.z; }
    else if (ctx.controls && ctx.controls.target) { viewX = ctx.controls.target.x; viewZ = ctx.controls.target.z; }
    else { viewX = camPos.x; viewZ = camPos.z; }
    if ((actTimer -= dtF) <= 0) { actTimer = 1; refreshActivity(); }
    advanceClock();
    const tU0 = performance.now();

    // 0) spatial index of last frame's poses (20 m cells)
    gHead.fill(-1);
    gHead3.fill(-1);
    let nDrv = 0;
    for (let i = 0; i < N; i++) if (vAct[i]) { gridInsert(i); if (vMode[i] === 0 && MANAGED[vKind[i]]) nDrv++; }
    nDrive = nDrv;
    if (pendCount > 0) {                    // vehicles joining (density raised): only on free spots outside the drawn range
      let budget = 48;
      if (busCall) { const i = busCall.i; if (!vPend[i]) busCall = null; else if (placeVehicle(i, BUS, true)) { vPend[i] = 0; vAct[i] = 1; vLeave[i] = 0; pendCount--; busCall = null; } else if (++busCall.n > 40 && !busCall.jump) busCall = null; }
      const call = busCall; busCall = null;      // the others start anywhere
      for (let i = 0; i < N && budget > 0; i++) {
        if (!vPend[i] || (call && call.i === i)) continue;
        budget--;
        if (placeVehicle(i, vKind[i], true)) { vPend[i] = 0; vAct[i] = 1; vLeave[i] = 0; pendCount--; }
      }
      busCall = call;
    }
    rHasLC.set(rHasBlk);
    { let n = 0; for (let a = 0; a < lcN; a++) { const j = lcList[a]; if (vLatD[j] !== 0 && vAct[j] && !vInTurn[j]) { lcList[n++] = j; rHasLC[vRoad[j] * 2 + (vDir[j] > 0 ? 0 : 1)] = 1; } } lcN = n; }
    yieldS.set(yieldN); yieldN.fill(1e9);
    for (let k = 0; k < sites.length; k++) {
      const st = sites[k], e = st.exitCar;
      if (e >= 0 && (!vAct[e] || vCur[e] !== st.id || vMode[e] < MD_EXITA || vMode[e] > MD_MERGE)) st.exitCar = -1;      // the car was taken off the streets
    }
    sweep(dtF);                            // parked / abstract / outside cars: departures, arrivals, city entries
    for (let k = 0; k < sites.length; k++) sites[k].outN = 0;      // counted again below
    const par = frameNo & 1;               // paths and probes refresh every other frame per vehicle
    const farR = FAR_SLOW * (ctx.lod ? ctx.lod.scale : 1), farR2 = farR * farR;
    const camX = camPos.x, camY = camPos.y, camZ = camPos.z;
    const midR = MID_R * (ctx.lod ? ctx.lod.scale : 1), midR2 = midR * midR;
    for (let i = 0; i < N; i++) {
      if (!vAct[i]) continue;
      const md = vMode[i];
      if (md >= MD_ENTER && md <= MD_MERGE) {
        const sid = md === MD_ENTER ? vSite[i] : vCur[i];
        if (sid >= 0) { if (md !== MD_ENTER) sites[sid].outN++; const sr = sites[sid].r; if (sr >= 0) { rHasLC[sr * 2] = 1; rHasLC[sr * 2 + 1] = 1; } }
      } else if (md === 0 && !vInTurn[i] && (vLatD[i] !== 0 || vDw[i] > 0)) {
        rHasLC[vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1)] = 1;
      }
      const dx = qX[i] - camX, dz = qZ[i] - camZ;
      const far = dx * dx + dz * dz + camY * camY > farR2;
      vFar[i] = far ? 1 : (dx * dx + dz * dz + camY * camY > midR2 ? 2 : 0);   // 1: beyond the drawn range, simulated every 4th frame; 2: far but drawn, every 2nd frame
      if (md !== 0) staticPath(i);                 // scripted lot drives stand still for the others' probes
      else if (vV[i] < 0.05 && vLatD[i] === 0 && vRevLeft[i] <= 0 && !vInTurn[i] && vStop[i] > 0.2) { if (((frameNo + i) & 7) === 0 || frameNo === 1) buildPath(i); }
      else if (far ? ((frameNo + i) & 3) === 0 : ((i & 1) === par || frameNo === 1)) buildPath(i);
      registerPath(i);
    }

    // 1) bucket straight-driving vehicles by lane key, then sort each bucket by s
    bucket.fill(0); pendTo.fill(0); pendP.fill(1e9); turnSrc.fill(1e9); tailBack.fill(1e9); tailV.fill(0);
    for (let i = 0; i < N; i++) {
      if (!vAct[i] || vMode[i] !== 0) { keyOf[i] = -1; continue; }
      if (vInTurn[i]) {
        keyOf[i] = -1;
        { const pk = laneKey(vRoad[i], vDir[i], vLane[i]); pendTo[pk] = 1; const pp = tProg[i] / tL[i]; if (pp < pendP[pk]) pendP[pk] = pp; }
        const sk = vSrcKey[i];
        if (tProg[i] < 5 && tProg[i] < turnSrc[sk]) turnSrc[sk] = tProg[i];
        continue;
      }
      const key = laneKey(vRoad[i], vDir[i], vLane[i]);
      keyOf[i] = key;
      bucket[key + 1]++;
    }
    for (let k = 0; k < NK; k++) bucket[k + 1] += bucket[k];
    cursor.set(bucket);
    let M = 0;
    for (let i = 0; i < N; i++) {
      const key = keyOf[i];
      if (key >= 0) { order[cursor[key]++] = i; M++; }
    }
    for (let p = 1; p < M; p++) {
      const x = order[p], key = keyOf[x], sx = vS[x];
      let q = p - 1;
      while (q >= 0 && keyOf[order[q]] === key && vS[order[q]] > sx) { order[q + 1] = order[q]; q--; }
      order[q + 1] = x;
    }
    {
      let curKey = -1, nextAny = -1;
      for (let p = M - 1; p >= 0; p--) {
        const i = order[p], key = keyOf[i];
        if (key !== curKey) { curKey = key; nextAny = -1; }
        leadOf[i] = nextAny;
        nextAny = i;
      }
      for (let p = 0; p < M; p++) {
        const i = order[p], key = keyOf[i];
        if (p === 0 || keyOf[order[p - 1]] !== key) { tailBack[key] = vS[i] - 0.5 * vLen[i]; tailV[key] = vV[i]; }
      }
    }

    // 2) integrate (+ pose + LOD-compacted matrix writes)
    visCnt.fill(0);
    const far = FAR_VIS * (ctx.lod ? ctx.lod.scale : 1);
    const far2 = far * far;
    const cx = camPos.x, cy = camPos.y, cz = camPos.z;
    const recR2 = Math.max(far2, (bubbleR + 150) * (bubbleR + 150));
    const physAbs2 = (physR() + 150) * (physR() + 150);
    const far2w = (FAR_2W * (ctx.lod ? ctx.lod.scale : 1)) ** 2;
    nHead = nTail = nBeam = nRoof = 0; hiN = hiWant = 0; hiMax = Math.min(HI_MAX, ctx.quality?.hiCars ?? HI_MAX);
    const nightOn = nightF > 0.05, beaconOn = nightF > 0.3;
    for (let i = 0; i < N; i++) {
      if (!vAct[i]) continue;
      let dt = dtF;
      if (vFar[i]) {                       // beyond 650 m: every 2nd frame, beyond the drawn range every 4th, with the accumulated time step
        if (((frameNo + i) & (vFar[i] === 1 ? 3 : 1)) !== 0) { vAcc[i] += dtF; continue; }
        dt = Math.min(0.15, dtF + vAcc[i]); vAcc[i] = 0;
      } else vAcc[i] = 0;
      if (vMode[i] !== 0) { stepManaged(i, dt); if (!vAct[i]) continue; }
      else {
      if (vRevCool[i] > 0) vRevCool[i] = Math.max(0, vRevCool[i] - dt);
      let v = vV[i];
      let acc;
      integrate: {
      if (vRevLeft[i] > 0 || vHold[i] > 0) { if (doReverse(i, dt)) break integrate; }
      // conflict probe against every other footprint along our path (+ deadlock creep)
      if ((vFar[i] === 1 ? (v < 0.3 ? (((frameNo + i) >> 2) & 3) === 0 : (((frameNo + i) >> 2) & 1) === 0) : (v < 0.3 ? ((frameNo + i) & (probeMid(i, v) ? 15 : 7)) === 0 : ((frameNo + i) & (probeMid(i, v) ? 7 : 3)) === 0)) || frameNo === 1) { probe(i, v); vHit[i] = hitJ; vHitA[i] = hitA; vHitS[i] = hitS; }
      else { hitJ = vHit[i]; hitA = Math.max(0, vHitA[i] - v * dt); vHitA[i] = hitA; if (vHitS[i] < 1e8) vHitS[i] = Math.max(0, vHitS[i] - v * dt); }
      vLim[i] = 1e9; vLimV[i] = 0;
      let pTerm = 0, nudge = false;
      if (hitJ >= 0) {
        const j = hitJ;
        if (v < 0.3 && (vBlkT[i] += dt) > REV_T + 2) tryReverse(i, j);
        if (vBlkT[i] > NUDGE_T && vV[j] < 0.3) nudge = true;   // held by a standing vehicle: creep
        if (vBlkT[i] > NUDGE_T + 4 && vV[j] < 0.3 && !rankLower(i, j) && vIgn[i] < 0) vIgn[i] = j; // senior: creep past, guard only
        if (!(nudge && hitA > 2.2)) {
          const vL = Math.max(0, vV[j] * (qHx[i] * qHx[j] + qHz[i] * qHz[j]));
          pTerm = idmTerm(v, Math.max(0.2, hitA - 0.5 * PSTEP), vL);
        }
      } else if (v > 1) vBlkT[i] = 0;
      if (vHitS[i] < 1e8) pTerm = Math.min(pTerm, idmTerm(v, Math.max(0.1, vHitS[i] - 0.5 * PSTEP), 0));   // static obstacle ahead: brake to a stop
      if (vIgn[i] >= 0) {
        const j = vIgn[i], dx = qX[j] - qX[i], dz = qZ[j] - qZ[i];
        if (dx * dx + dz * dz > 144 || vV[j] > 0.5) vIgn[i] = -1; else nudge = true;
      }
      if (vInTurn[i]) {
        vTurnAge[i] += dt;
        if (!NOSTAT && vHitS[i] < 1e8 && vV[i] < 0.3) {                // stopped by a fixed obstacle on the turn path: back out of the turn and take another lane / exit
          if ((vStatT[i] += dt) > 2 * STATIC_YIELD_T) { vStatT[i] = 0; flow.staticLC++; if (tProg[i] < 5 && unTurnClear(i)) { unTurn(i); chooseNext(i); } else { vRevLeft[i] = tProg[i] + 0.5; vRevFor[i] = -1; vRevTot[i] = 0; vRevBlk[i] = 0; vSRev[i] = 1; } }
        } else vStatT[i] = 0;
        const q = v / tVT[i];
        const q2 = q * q;
        acc = IDM_A * (1 - q2 * q2);
        // do not run into the tail of the lane we are turning into
        const tk = laneKey(vRoad[i], vDir[i], vLane[i]);
        if (tailBack[tk] < 1e8) {
          const ahead = trOut(vRoad[i], vDir[i]) - (tL[i] - tProg[i]) + 0.5 * vLen[i]; // approx. front position along the new road
          acc += idmTerm(v, tailBack[tk] - ahead, tailV[tk]);
        }
        if (vKind[i] === BUS && busAt[tLegOut[i]] > 0 && rNC[tLegOut[i]] - 1 === vLane[i]) {      // stop just behind the junction: slow down in time
          const gap = busAt[tLegOut[i]] - (trOut(vRoad[i], vDir[i]) - (tL[i] - tProg[i]) + 0.5 * vLen[i]); if (gap > 0 && gap < 45) acc += idmTerm(v, gap + IDM_S0 - 0.4, 0);
        }
        acc += pTerm;
        if (nudge && v > NUDGE_V) acc = Math.min(acc, -2);
        if (tProg[i] < 3 && ixSig[vSrcNode[i]] === 1) {      // waiting at the start of the turn: never roll in on a stale red
          const sn = vSrcNode[i], sr = vSrcRoad[i];
          if (lightState(sn, sr) === 2 && sig.timeToGreenApproach(sn, sr) < RED_LEN - 0.5) { acc = B_LIM; vWhy[i] |= 64; }
        }
        acc = Math.min(A_LIM, Math.max(B_LIM, acc));
        v = Math.max(0, v + acc * dt);
        if (v > 0 && moveBlocked(i, v * dt)) {
          v = 0; acc = B_LIM;
          if ((vStuckT[i] += dt) > REV_T) tryReverse(i, vGB[i]);
          if (vGB[i] === -1 && vStuckT[i] > STATIC_YIELD_T) staticYield(i);   // wedged against a fixed structure: wait, then take another lane / exit
        } else if (v > 0) vStuckT[i] = 0;
        vV[i] = v;
        tProg[i] += v * dt;
        vBrk[i] = acc < -1 ? 1 : 0;
        if (tProg[i] >= tL[i]) finishTurn(i);
      } else {
        const r = vRoad[i], d = vDir[i];
        const len = rLen[r];
        const s = vS[i], hl = 0.5 * vLen[i];
        const dNode = len - s;
        let v0 = vFac[i] * rSpd[r] * (rTyp[r] === 2 ? slowF : 1);
        const vT = vNVT[i];
        // arrived at a goal: pull up in the lane for the dwell time (pick-up, loading, bin collection)
        let dwellHold = false;
        if (vDw[i] > 0) { dwellHold = true; if (v < 0.3 && (vDw[i] -= dt) <= 0) dwellHold = false; }
        else if (vArr[i] === 1 && dNode > TURN_R + 14 + v * v / 6 && s > 10 && !vGo[i]) {
          vArr[i] = 0; vDw[i] = vDwT[i]; dwellHold = vDw[i] > 0;
        }
        if (vT < v0) {
          // brake for the turn ahead: start slowing when the braking distance is reached
          if (dNode < (v * v - vT * vT) / (2 * IDM_B) + 5) v0 = vT;
        }
        // standing in front of a fixed obstacle (prop on the lane line / bend): after a while move over to a free neighbouring lane
        if (!NOSTAT && vHitS[i] < 1e8 && v < 0.3 && vLatD[i] === 0) { if ((vStatT[i] += dt) > 1.5 * STATIC_YIELD_T) { vStatT[i] = 0; staticLane(i, s); } } else vStatT[i] = 0;
        if (vLatD[i] !== 0) latStep(i, dt);
        else if (vLcCD[i] > 0) vLcCD[i] -= dt;
        else if (!NOLC && rNC[r * 2 + (d > 0 ? 0 : 1)] > 1 && !dwellHold && vFar[i] !== 1 && ((frameNo + i) & 7) === 0) tryLaneChange(i, v, v0, dNode);
        // --- parking: the driveway of the site this car is heading for ---
        let siteTerm = 0;
        if (vSite[i] >= 0) {
          const st = sites[vSite[i]];
          if (r === st.r && d === st.d) {
            const dD = st.s - s;
            if (dD < -1.5) { flow.missPast++; retarget(i, st, 0); }               // drove past
            else if (dD < 70) {
              if (vLane[i] !== st.lane && dD < 45) { flow.missLane++; retarget(i, st, 0); }   // wrong lane: cannot turn in, go round
              else {
                if (vRes[i] === 0) {
                  const one = oneMouth(st), full = fullSite(st);
                  if (one && !full && st.outN > 0 && dD < 25) st.wantIn = simT;
                  if (one ? dD < 16 && !full && st.outN === 0 : dD < 4.5 && v < 6 && !full) { st.ent++; vRes[i] = 1; leaveQueue(i, st); }
                  else {
                    siteTerm = idmTerm(v, Math.max(0.05, one ? st.es - EXIT_LINE + 1 - s - hl : dD + 0.8), 0);          // roll up to the driveway; stop short of it where cars also come out
                    if (full && v < 0.4) {                                       // standing in the entrance queue
                      if (!vQ[i]) { vQ[i] = 1; vQT[i] = 0; st.qn++; vPat[i] = PAT_MIN + rng() * (PAT_MAX - PAT_MIN); if (st.qn > QMAX) vPat[i] = Math.min(vPat[i], 10); }
                      if ((vQT[i] += dt) > vPat[i]) retarget(i, st, 1);
                    } else if (vQ[i] && !full) leaveQueue(i, st);
                  }
                }
                if (vRes[i] === 1) {
                  v0 = Math.min(v0, 4.5);
                  if (dD <= 0.6 && v < 5.5 && !startEnter(i, st)) siteTerm = idmTerm(v, 0.3, 0);
                }
              }
            }
          }
        }
        const q = v / v0;
        const q2 = q * q;
        acc = IDM_A * (1 - q2 * q2);
        let term = 0;
        const L = leadOf[i];
        vWhy[i] = 0;
        if (L >= 0) {
          vWhy[i] |= 8;
          const lg = vS[L] - s - 0.5 * (vLen[L] + vLen[i]);
          term = idmTerm(v, lg, vV[L]);
          vLim[i] = Math.max(0, lg); vLimV[i] = vV[L];
        } else if (dNode < 40) {
          const tm = turnSrc[laneKey(r, d, vLane[i])];
          if (tm < 1e8) term = idmTerm(v, (len - trIn(r, d) + tm) - s - hl - 3, 4); // car ahead still leaving the lane
        }

        const yl = yieldS[laneKey(r, d, vLane[i])];
        if (yl < 1e8) {                        // let a car out of the car park ahead, if a gentle stop is enough
          const gap = yl - s - hl;
          if (gap > -0.3 && gap < 30 && v * v < 5 * Math.max(gap, 0.05)) { const t3 = idmTerm(v, gap + IDM_S0 - 0.5, 0); if (t3 < term) term = t3; }
        }

        if (vKind[i] === BUS) {
          const q = r * 2 + (d > 0 ? 0 : 1), bs = busAt[q], gap = bs - s - hl;
          if (bs > 0 && busSkip[i] !== q && vLane[i] === rNC[q] - 1) {
            if (gap < -2 || v * v > 10 * Math.max(gap, 0.3)) { if (gap < 25) { busSkip[i] = q; if (gap > 0) busLate++; } }      // too late for a gentle stop
            else if (gap < 45) {      // held up right behind the stop (queue, another bus): the doors open there
              const t3 = idmTerm(v, busT[i] > 0 ? 0.3 : gap + IDM_S0 - 0.4, 0); if (t3 < term) term = t3;
              if (gap < (vStop[i] > 2 || busT[i] > 0 ? 9 : 1.6) && v < 0.25 && (busT[i] += dt) > BUS_DWELL + busHold[i]) { busSkip[i] = q; busT[i] = 0; busHold[i] = 0; busServed++; }
            }
          } else if (busSkip[i] >= 0 && busSkip[i] !== q) busSkip[i] = -1;
        }

        // --- junction control: signal stop line / full target lane ---
        if (dNode < 140) {
          const node = d > 0 ? rTo[r] : rFrom[r];
          const front = s + hl;
          const sigCtl = ixSig[node] === 1;
          let obs = 1e9;                       // front position (m along road) we must not pass
          let blockedByRoom = false;
          const entryS = len - trIn(r, d) + 0.5;
          const stopS = sigCtl ? len - ixStop[r * 2 + (d > 0 ? 0 : 1)] : entryS;
          if (sigCtl && !vGo[i]) {
            if (front > stopS + 0.5) vGo[i] = 1;
            else {
              const st = lightState(node, r);
              if (st !== 0) {
                const dist = stopS - front;
                const turning = vT < 12;
                const dec = st === 1 ? (turning ? 7 : 3.5) : 8;
                if (v * v / (2 * dec) <= dist) { obs = stopS; vWhy[i] |= 1; } else vGo[i] = 1;
              }
            }
          }
          if (obs > 1e8 && sigCtl && vGo[i] && v < 5 && s < len - trIn(r, d) + 0.5 &&
              lightState(node, r) === 2 && sig.timeToGreenApproach(node, r) < RED_LEN - 2) {
            // committed on yellow but held back before the box: do not roll in once the light has been red a while
            obs = front + v * v / 16 + 0.3; vWhy[i] |= 32;
          }
          if (obs > 1e8) {
            // target lane must have room for us before we enter the junction
            const nk = laneKey(vNRoad[i], vNDir[i], vNLane[i]);
            if (!(sigCtl && vGo[i]) && vWait[i] < HOLD_MAX && ((pendTo[nk] && pendP[nk] < PEND_FREE) || tailBack[nk] < trOut(vNRoad[i], vNDir[i]) + vLen[i] + 2)) {
              const os = stopS;
              const dist = os - front;
              if (vWait[i] > REPLAN_T && replan(i)) { /* another lane / exit has room: carry on, re-check next frame */ }
              else if (dist > -0.5 && v * v / (2 * 7) <= Math.max(dist, 0)) { obs = os; blockedByRoom = true; vWhy[i] |= 2; }
            }
          }
          if (obs > 1e8 && dNode < Math.max(TURN_R, trIn(r, d)) + 14 + 0.15 * v * v && boxCached(i)) {
            const os = sigCtl && front < stopS + 0.5 ? stopS : entryS;   // wait outside the junction if we still can
            const dist = os - front;
            if (dist > -0.3 && v * v / 14 <= Math.max(dist, 0)) {
              obs = os; blockedByRoom = true; vWhy[i] |= 4;
              // we wait for a vehicle inside the junction that our own footprint holds (directly or via a short cycle): give way by backing out or replanning
              const bj = vBoxJ[i];
              if (bj >= 0 && v < 0.3 && vV[bj] < 0.3) {
                if ((vGB[bj] === i || (vStop[i] > 10 && inBlockerCycle(i, bj))) && (vBlkT[i] += dt) > REV_T + 2) tryReverse(i, bj);
                else if (vWait[i] > 14 && vStop[bj] > 10 && replan(i)) { vBoxT[i] = 0; vWait[i] = 0; }
              }
            }
          }
          if (obs < 1e8) {
            if (obs - front < vLim[i]) { vLim[i] = Math.max(0, obs - front); vLimV[i] = 0; }
            const t2 = idmTerm(v, obs - front, 0);
            if (t2 < term) term = t2;
            if (blockedByRoom && v < 0.5) vWait[i] += dt;
          } else if (vWait[i] > 0 && v > 1) vWait[i] = 0;
        }
        if (siteTerm < term) term = siteTerm;
        if (pTerm < -0.5) vWhy[i] |= 16;
        acc += Math.min(term, pTerm);
        if (nudge && v > NUDGE_V) acc = Math.min(acc, -2);
        if (dwellHold) acc = v > 0.15 ? Math.min(acc, -3) : -0.5;
        acc = Math.min(A_LIM, Math.max(B_LIM, acc));
        v = Math.max(0, v + acc * dt);
        if (v > 0 && moveBlocked(i, v * dt)) {
          v = 0; acc = B_LIM;
          if ((vStuckT[i] += dt) > REV_T) tryReverse(i, vGB[i]);
          if (vGB[i] === -1 && vStuckT[i] > STATIC_YIELD_T) staticYield(i);   // wedged against a fixed structure: wait, then take another lane / exit
        } else if (v > 0) vStuckT[i] = 0;
        vV[i] = v;
        vS[i] += v * dt;
        vBrk[i] = (acc < -0.8 || v < 0.4) ? 1 : 0;
        if (vS[i] >= len - trIn(r, d)) {
          if (vGate[i] >= 0 && (d > 0 ? rTo[r] : rFrom[r]) === gates[vGate[i]].node) { gateExit(i); continue; }   // left the city through its gateway
          startTurn(i, vS[i] - (len - trIn(r, d)));
        }
      }
      }

      // pose + visibility
      if (vInTurn[i]) poseTurn(i); else poseStraight(i);
      if (vV[i] < 0.2) { if ((vStop[i] += dt) > STUCK_REMOVE && removeStuck(i)) continue; } else vStop[i] = 0;
      }
      qX[i] = pX; qZ[i] = pZ; qHx[i] = pS; qHz[i] = pC; qY[i] = pY;
      if (OVDBG) ovCheck(i);
      const ddx = pX - cx, ddy = pY - cy, ddz = pZ - cz;
      if (ddx * ddx + ddy * ddy + ddz * ddz > far2) {
        if (vLeave[i]) { vAct[i] = 0; vLeave[i] = 0; }   // reached the edge of the drawn range: now it can vanish unseen
        else if (ddx * ddx + ddz * ddz > (MANAGED[vKind[i]] ? physAbs2 : recR2)) {
          if (MANAGED[vKind[i]]) { if (vMode[i] === 0) toAbstract(i); }   // left the bubble: finishes its trip arithmetically
          else { vAct[i] = 0; keyOf[i] = -1; if (!vPend[i]) { vPend[i] = 1; pendCount++; } }   // rejoins inside the bubble, unseen
        }
        continue;
      }
      if (vLeave[i] && !inView(pX, pY, pZ)) { vAct[i] = 0; vLeave[i] = 0; continue; }   // demand fell: leaves while out of view
      if (i === rider && riderHide) continue;           // seen from inside: busCabin.js draws it
      const kd = vKind[i];
      const dd2 = ddx * ddx + ddy * ddy + ddz * ddz;
      if (K_2W[kd] === 1 && dd2 > far2w) continue;     // two-wheelers are not drawn beyond 900 m
      const vz = vVis[i], md = targetOf(i, dd2, ddx, ddz), sx = vz >= 0 ? 1 : K_SX[kd], sy = vz >= 0 ? 1 : K_SY[kd], sz = vz >= 0 ? 1 : K_SZ[kd];   // detailed models are built at the real size
      if (md < 0) continue;
      const slot = visCnt[md]++;
      const a = mats[md], o = slot * 16;
      a[o] = pC * sx; a[o + 1] = 0; a[o + 2] = -pS * sx; a[o + 3] = 0;
      a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
      a[o + 8] = pS * sz; a[o + 9] = 0; a[o + 10] = pC * sz; a[o + 11] = 0;
      a[o + 12] = pX; a[o + 13] = pY; a[o + 14] = pZ; a[o + 15] = 1;
      const c3 = slot * 3, bc = bodyCol[md], pc = vCol;
      bc[c3] = pc[i * 3]; bc[c3 + 1] = pc[i * 3 + 1]; bc[c3 + 2] = pc[i * 3 + 2];
      // head / tail lights (unit quads, x scaled by the vehicle width, moved to the bumpers)
      const dm = DIM[kd], hl = dm.L * 0.5 + 0.015, LP = vz >= 0 ? LAMP[vz] : null;
      if (LP === null || nightF > 0.05) {              // detailed models show their own lamps by day
        const lo = nHead++ * 16, W = LP ? dm.W * LP.w : dm.W, z = LP ? LP.z : hl;
        headA[lo] = pC * W; headA[lo + 1] = 0; headA[lo + 2] = -pS * W; headA[lo + 3] = 0;
        headA[lo + 4] = 0; headA[lo + 5] = 1; headA[lo + 6] = 0; headA[lo + 7] = 0;
        headA[lo + 8] = pS; headA[lo + 9] = 0; headA[lo + 10] = pC; headA[lo + 11] = 0;
        headA[lo + 12] = pX + pS * z; headA[lo + 13] = pY + (LP ? LP.y : dm.lightY); headA[lo + 14] = pZ + pC * z; headA[lo + 15] = 1;
      }
      if (LP === null || nightF > 0.05 || vBrk[i]) {
        const l = nTail++, lo = l * 16, W = LP ? dm.W * LP.tw : dm.W, z = LP ? LP.tz : hl;
        tailA[lo] = pC * W; tailA[lo + 1] = 0; tailA[lo + 2] = -pS * W; tailA[lo + 3] = 0;
        tailA[lo + 4] = 0; tailA[lo + 5] = 1; tailA[lo + 6] = 0; tailA[lo + 7] = 0;
        tailA[lo + 8] = pS; tailA[lo + 9] = 0; tailA[lo + 10] = pC; tailA[lo + 11] = 0;
        tailA[lo + 12] = pX - pS * z; tailA[lo + 13] = pY + (LP ? LP.ty : dm.lightY); tailA[lo + 14] = pZ - pC * z; tailA[lo + 15] = 1;
        const ti = LP && nightF <= 0.05 ? 0.9 : vBrk[i] ? tailBrake : tailBase, l3 = l * 3;
        tailCol[l3] = ti; tailCol[l3 + 1] = ti; tailCol[l3 + 2] = ti;
      }
      if (nightOn && K_2W[kd] === 0) {                 // headlight pool in front of the car (additive)
        const bo = nBeam++ * 16, bw = 1;
        beamA[bo] = pC * bw; beamA[bo + 1] = 0; beamA[bo + 2] = -pS * bw; beamA[bo + 3] = 0;
        beamA[bo + 4] = 0; beamA[bo + 5] = 1; beamA[bo + 6] = 0; beamA[bo + 7] = 0;
        beamA[bo + 8] = pS; beamA[bo + 9] = 0; beamA[bo + 10] = pC; beamA[bo + 11] = 0;
        beamA[bo + 12] = pX + pS * (hl - 0.015); beamA[bo + 13] = pY; beamA[bo + 14] = pZ + pC * (hl - 0.015); beamA[bo + 15] = 1;
      }
      const rt = K_ROOF[kd];
      if (rt !== ROOF_NONE && (rt !== ROOF_BEACON || beaconOn)) {   // taxi sign, ride-hailing light, night beacons
        const ro = nRoof * 16, r3 = nRoof * 3; nRoof++;
        let rx = 0.5, ry = 0.18, rz = 0.22, cr, cg, cb;
        if (rt === ROOF_TAXI) { const k = 0.7 + 2.6 * nightF; cr = 1 * k; cg = 0.88 * k; cb = 0.5 * k; }
        else if (rt === ROOF_RIDE) {
          const ap = APP[vApp[i]], k = 0.8 + 2.4 * nightF; rx = 0.2; ry = 0.1; rz = 0.2;
          cr = ap[0] * k; cg = ap[1] * k; cb = ap[2] * k;
        } else {
          const bl = Math.sin(simT * 9 + i * 1.7) > 0.2 ? 3.2 : 0.15; rx = 0.32; ry = 0.18; rz = 0.32;
          cr = bl; cg = bl * 0.5; cb = bl * 0.04;
        }
        roofA[ro] = pC * rx; roofA[ro + 1] = 0; roofA[ro + 2] = -pS * rx; roofA[ro + 3] = 0;
        roofA[ro + 4] = 0; roofA[ro + 5] = ry; roofA[ro + 6] = 0; roofA[ro + 7] = 0;
        roofA[ro + 8] = pS * rz; roofA[ro + 9] = 0; roofA[ro + 10] = pC * rz; roofA[ro + 11] = 0;
        roofA[ro + 12] = pX; roofA[ro + 13] = pY + (vz >= 0 && ROOF_AT[vz] || K_ROOFY[kd]); roofA[ro + 14] = pZ; roofA[ro + 15] = 1;
        roofCol[r3] = cr; roofCol[r3 + 1] = cg; roofCol[r3 + 2] = cb;
      }
    }
    renderParked(cx, cz);
    if (hiWant > hiMax) hiR = Math.max(6, hiR * 0.94); else if (hiWant < hiMax * 0.7) hiR = Math.min(HI_R, hiR * 1.02);
    for (let m = 0; m < bodies.length; m++) {
      const B = bodies[m]; B.count = visCnt[m]; B.visible = visCnt[m] > 0;
      if (B.visible) B.instanceMatrix.needsUpdate = B.instanceColor.needsUpdate = true;
    }
    headM.count = nHead; tailM.count = nTail; beamM.count = nBeam; roofM.count = nRoof;
    headM.instanceMatrix.needsUpdate = tailM.instanceMatrix.needsUpdate = true;
    tailM.instanceColor.needsUpdate = true;
    beamM.instanceMatrix.needsUpdate = true;
    roofM.instanceMatrix.needsUpdate = true; roofM.instanceColor.needsUpdate = true;
    beamM.visible = nightOn && nBeam > 0;
    updMs += (performance.now() - tU0 - updMs) * 0.02;
  }

  // ---------------- Lights & public API ----------------
  ctx.onTimeChange(c => {
    nightF = c.nightFactor; detail?.setNight(nightF);
    headMat.color.setScalar(0.2 + 3.5 * nightF);   // >1 at night so bloom picks them up
    tailBase = 0.5 + 2.0 * nightF;
    tailBrake = 2.5 + 6.0 * nightF;
    beamMat.color.setScalar(0.7 * nightF);
    beamM.visible = nightF > 0.05 && nBeam > 0;
  });
  update(0); // write initial poses before the first frame
  initial = false;
  ctx.addLayer('traffic', group);
  // Inside any interior (room or open) the city traffic is hidden and frozen; on exit the vehicles that sit in the
  // interior's footprint are switched off and rejoin later on a free spot outside the drawn range (never teleported into view).
  let hiddenForInterior = false, groupHidden = false, prevVis = true;
  ctx.onUpdate((dt) => {
    if (ctx.interior?.isInside || ctx.openInterior?.isInside) {
      // a room (ctx.interior) hides and restores every city layer itself, before this runs: only an open interior is hidden here
      if (ctx.openInterior?.isInside && !ctx.interior?.isInside && !groupHidden) { groupHidden = true; prevVis = group.visible; group.visible = false; }
      hiddenForInterior = true;
      return;
    }
    if (hiddenForInterior) {
      hiddenForInterior = false; if (groupHidden) { groupHidden = false; group.visible = prevVis; }
      const f = ctx.openInterior?.lastFootprint;
      if (f) for (let i = 0; i < N; i++) {
        if (vAct[i] && qX[i] > f.minX && qX[i] < f.maxX && qZ[i] > f.minZ && qZ[i] < f.maxZ) {
          if (MANAGED[vKind[i]] && vMode[i] === 0) { toAbstract(i); continue; }
          if (vMode[i] !== 0) continue;
          vAct[i] = 0; vLeave[i] = 0; keyOf[i] = -1;
          if (!vPend[i]) { vPend[i] = 1; pendCount++; }
        }
      }
    }
    update(dt);
  });

  ctx.traffic = {
    count: N,
    /** detailed bodies by name (vehicleModels.js), null when they could not be loaded; shared with the player's vehicle */
    vehicleModels: detail,
    kinds: KD.map((k, i) => ({ name: k[0], count: kindCount[i] })),
    /** where trips start / end: 'plan.facilities' or 'fallback' (derived from plan.lots) per facility category */
    facilitySource: facSource,
    /** simulate/show a fraction (0..1) of the vehicles; the highest instance indices are removed */
    /** number of active vehicles within r metres of (x, z) */
    countNear(x, z, r) {
      let n = 0; const r2 = r * r;
      for (let i = 0; i < N; i++) if (vAct[i]) { const dx = qX[i] - x, dz = qZ[i] - z; if (dx * dx + dz * dz <= r2) n++; }
      return n;
    },
    updateMs: () => updMs,
    /** bus lines and the buses on them (busLines.js; used by busRide.js). A stop is an index into ctx.busStops, a bus an index of the simulation. */
    buses: busNet && {
      lines: busNet.lines, serving: busNet.serving,
      /** where bus i is: pose, speed, at = stop it stands at with open doors (-1 none), line, next = index in line.stops, m = metres round the loop (-1: off its line) */
      get(i, o) {
        const q = legNow(i); o.i = i; o.act = vAct[i] === 1; o.x = qX[i]; o.y = qY[i]; o.z = qZ[i]; o.hx = qHx[i]; o.hz = qHz[i]; o.v = vV[i]; o.line = vLine[i]; o.still = vStop[i]; o.road = vRoad[i];
        o.at = !vInTurn[i] && busT[i] > 0.6 && busSkip[i] !== q ? busStopOf[q] : -1; o.left = o.at >= 0 ? BUS_DWELL + busHold[i] - busT[i] : 0;
        o.m = vLine[i] >= 0 ? busAlong(i) : -1; if (o.m >= 0) { const L = busNet.lines[vLine[i]]; o.next = nextStopOf(L, o.at >= 0 ? o.m - 4 : busSkip[i] === q ? o.m + 8 : o.m); }
        return o;
      },
      /** next bus of each line at a stop: out = [{ line, i, dist, sec, to }], soonest first; i = -1: none under way nearby */
      arrivals(stop) {
        const res = [];
        for (const L of busNet.serving[stop]) {
          let bi = -1, bd = 1e9, to = -1;
          L.stops.forEach((q, j) => {
            if (q.stop !== stop) return; if (to < 0) to = terminusOf(L, (j + 1) % L.stops.length);
            for (const i of busList) {
              if (!vAct[i] || vLeave[i] || vLine[i] !== L.id || vLeg[i] < 0) continue;
              const here = legNow(i) === L.legs[q.k]; if (here && busSkip[i] === legNow(i)) continue;      // just left
              const d = here ? Math.max(0, q.at - busAlong(i)) : toStop(L, busAlong(i), j);
              if (d < bd) { bd = d; bi = i; to = terminusOf(L, (j + 1) % L.stops.length); }
            }
          });
          res.push({ line: L, i: bi, dist: bi < 0 ? -1 : bd, sec: bi < 0 ? -1 : bd / busAvg, to });
        }
        return res.sort((a, b) => (a.sec < 0) - (b.sec < 0) || a.sec - b.sec);
      },
      /** send a bus of the line to a stop: an idle one, or the one farthest from the viewer, starts out of sight a few hundred metres before it.
       *  jump: the screen is dark, it may start right before the stop; own = the bus to use (the player's), j = index in line.stops */
      call(stop, line, { jump = false, own = -1, j = busNet.lines[line].stops.findIndex((q) => q.stop === stop) } = {}) {
        if (busCall && (!jump || busCall.jump)) return false;
        let b = own, bd = 0;
        if (b < 0 && busCall) b = busCall.i;
        if (b < 0) for (const i of busList) if (vPend[i]) { b = i; break; }
        if (b < 0) for (const i of busList) { if (!vAct[i] || i === rider || vLeave[i]) continue; const d = Math.hypot(qX[i] - viewX, qZ[i] - viewZ); if (d > 650 && d > bd && !inView(qX[i], qY[i], qZ[i])) { bd = d; b = i; } }
        if (b < 0) return false;
        if (vAct[b]) { vAct[b] = 0; vLeave[b] = 0; keyOf[b] = -1; vPend[b] = 1; pendCount++; }
        busCall = { stop, line, j, jump, i: b, n: 0 }; return true;
      },
      /** keep the doors open for at least `sec` more */
      hold(i, sec) { if (busT[i] > 0) busHold[i] = Math.max(busHold[i], busT[i] + sec - BUS_DWELL); },
      setRider(i, hide = false) { rider = i; riderHide = hide; },
    },
    /** parking / trips snapshot: counts, per-game-hour flows, the public lots */
    stats() {
      const S = { onRoad: 0, drivingCars: 0, parked: 0, queued: 0, abstract: 0, outside: 0, scripted: 0, stuckOver60s: 0, stuckAll: 0 };
      for (let i = 0; i < N; i++) {
        if (vAct[i]) { S.onRoad++; if (vMode[i] === 0 && vV[i] < 0.2 && vStop[i] > 60) { S.stuckAll++; if (!vQ[i]) S.stuckOver60s++; } }
        if (!MANAGED[vKind[i]]) continue;
        const md = vMode[i];
        if (md === MD_DRIVE) S.drivingCars++; else if (md === MD_ABS) S.abstract++; else if (md === MD_OUT) S.outside++;
        else if (md !== MD_PARKED) S.scripted++;
      }
      for (const st of sites) { S.parked += st.occ; S.queued += st.qn; }
      const h = Math.floor(hourNow()), hp = (h + 23) % 24;
      S.hour = +hourNow().toFixed(2); S.laneChanges = lcCount; S.laneAborts = lcAbort;
      S.inflow = flow.gIn[hp]; S.outflow = flow.gOut[hp]; S.departures = flow.dep[hp]; S.arrivals = flow.arr[hp];   // previous game hour
      S.perHour = { gIn: Array.from(flow.gIn), gOut: Array.from(flow.gOut), dep: Array.from(flow.dep), arr: Array.from(flow.arr) };
      S.depPurp = Array.from(flow.depPurp); S.remLog = flow.remLog;
      S.cum = { ...flow.cum, dStartDep: flow.dStartDep, dStartMat: flow.dStartMat, dStartGate: flow.dStartGate, dEndPark: flow.dEndPark, dEndAbs: flow.dEndAbs, dEndGate: flow.dEndGate, missLane: flow.missLane, missPast: flow.missPast, noExit: flow.noExit, wrongWay: flow.wrongWay, staticLC: flow.staticLC, blockedLanes: nBlockedLanes, abstracted: flow.abs, removedStuck: flow.removed, gaveUp: flow.gaveUp, fullArrivals: flow.fullHits };
      S.lots = PKG.pub.map(st => ({ id: st.id, name: st.name, cap: st.cap, occ: st.occ, queue: st.qn }));
      return S;
    },
    parking: { sites, gates, garages, getSite: (id) => sites[id] },
    findNearestParkedCar(x, z, maxDist = 14) {
      let best = null, bestD2 = maxDist * maxDist;
      const siteR = maxDist + 65, siteR2 = siteR * siteR;
      for (let q = 0; q < visSites.length; q++) {
        const st = visSites[q];
        const sdx = st.x - x, sdz = st.z - z;
        if (sdx * sdx + sdz * sdz > siteR2) continue;
        const B = st.bays, bc = st.bayCar;
        for (let b = 0; b < st.nBays; b++) {
          const c = bc[b];
          if (c < 0 || c === claimedCarIdx) continue;
          const bx = B[b * 8], bz = B[b * 8 + 1];
          const dx = bx - x, dz = bz - z, d2 = dx * dx + dz * dz;
          if (d2 >= bestD2) continue;
          bestD2 = d2;
          const kd = vKind[c], dm = DIM[kd];
          best = {
            siteId: st.id,
            siteName: st.name || 'Roadside Parking',
            bayIdx: b,
            carIdx: c,
            kindName: KD[kd][0],
            model: vVis[c] >= 0 ? DETAIL[vVis[c]] : null,
            color: [vCol[c * 3], vCol[c * 3 + 1], vCol[c * 3 + 2]],
            x: bx,
            y: 0.21,
            z: bz,
            hx: B[b * 8 + 2],
            hz: B[b * 8 + 3],
            L: dm.L,
            W: dm.W,
            dist: Math.sqrt(d2),
          };
        }
      }
      return best;
    },
    claimParkedCar(siteId, bayIdx) {
      const st = sites[siteId];
      if (!st || !st.bayCar || bayIdx < 0 || bayIdx >= st.nBays) return null;
      const c = st.bayCar[bayIdx];
      if (c < 0 || vMode[c] !== MD_PARKED) return null;
      const prevDepG = vDepG[c], prevDepS = vDepS[c];
      vDepG[c] = gT + 1e9;
      vDepS[c] = simT + 1e9;
      claimedCarIdx = c;
      return { siteId, bayIdx, carIdx: c, prevDepG, prevDepS };
    },
    releaseParkedCar(claim) {
      if (!claim) return;
      const c = claim.carIdx;
      if (claimedCarIdx === c) claimedCarIdx = -1;
      if (c >= 0 && c < N && vMode[c] === MD_PARKED) {
        vDepG[c] = Math.max(gT + 120, claim.prevDepG || gT + 600);
        vDepS[c] = simT + 30;
      }
    },
    reserveBay(siteId) {
      const st = sites[siteId];
      if (!st || !st.bayCar || st.freeN <= 0 || fullSite(st)) return null;
      const bay = allocBay(st);
      if (bay < 0) return null;
      st.bayCar[bay] = -2;
      st.occ++;
      return { siteId, bayIdx: bay };
    },
    releaseBay(res) {
      if (!res) return;
      const st = sites[res.siteId];
      if (!st || !st.bayCar || st.bayCar[res.bayIdx] !== -2) return;
      st.bayCar[res.bayIdx] = -1;
      st.free[st.freeN++] = res.bayIdx;
      st.occ--;
    },
    nearestVehicles(x, z, r, out) {
      let n = 0;
      const r2 = r * r, maxN = out.length;
      const cx0 = gCell(x - r, 0), cx1 = gCell(x + r, 0), cz0 = gCell(z - r, 0), cz1 = gCell(z + r, 0);
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
        for (let j = gHead[cz * GC + cx]; j >= 0; j = gNext[j]) {
          if (!vAct[j]) continue;
          const dx = qX[j] - x, dz = qZ[j] - z;
          if (dx * dx + dz * dz > r2) continue;
          const o = out[n++];
          o.x = qX[j]; o.y = qY[j]; o.z = qZ[j]; o.hx = qHx[j]; o.hz = qHz[j];
          o.L = vLen[j]; o.W = vWid[j]; o.v = vV[j];
          if (n >= maxN) return n;
        }
      }
      return n;
    },
    setDensity(f) {
      dens = Math.min(1, Math.max(0, f));
      refreshActivity();
    },
    /** read-only introspection (used by the headless test) */
    _debug: {
      buses() {      // served / late = stops made / driven past since the start; at = where buses stand at a stop now
        const at = [], on = {}; let n = 0, v = 0; for (let i = 0; i < N; i++) if (vKind[i] === BUS && vAct[i]) { n++; const q = vRoad[i] * 2 + (vDir[i] > 0 ? 0 : 1); on[roads[vRoad[i]].type] = (on[roads[vRoad[i]].type] || 0) + 1; if (busAt[q] > 0) { on.stopRoad = (on.stopRoad || 0) + 1; if (vLane[i] === rNC[q] - 1) on.kerb = (on.kerb || 0) + 1; } v += vV[i]; if (busT[i] > 0) at.push([+qX[i].toFixed(1), +qZ[i].toFixed(1), vStop[i] | 0]); } return { n, served: busServed, late: busLate, avgV: +(v / n).toFixed(1), on, at };
      },
      N, get MGset() { return mgSet; }, vMode, vAct, qX, qZ, vRoad, vDir, vLane, vInTurn, vSrcRoad, vKind, vV, qHx, qHz, KD, turnRules: TR, vSite, vCur, sites, gates, PKG, router, flow, MG,
      stuckList(minT = 60) {
        const o = [];
        for (let i = 0; i < N; i++) if (vAct[i] && vMode[i] === 0 && vV[i] < 0.2 && vStop[i] > minT) {
          o.push({ i, kind: KD[vKind[i]][0], road: vRoad[i], s: +vS[i].toFixed(1), len: rLen[vRoad[i]], turn: vInTurn[i], stop: +vStop[i].toFixed(0), why: vWhy[i], wait: +vWait[i].toFixed(1), blk: +vBlkT[i].toFixed(1), hit: vHit[i], gb: vGB[i], boxJ: vBoxJ[i], q: vQ[i], site: vSite[i], age: +(simT - vT0[i]).toFixed(0), tries: vTries[i], purp: vPurp[i], x: +qX[i].toFixed(0), z: +qZ[i].toFixed(0), rev: vRevLeft[i], hold: vHold[i], nr: vNRoad[i] });
        }
        return o;
      },
      roadLoad() { const c = new Map(); for (let i = 0; i < N; i++) if (vAct[i] && vMode[i] === 0) c.set(vRoad[i], (c.get(vRoad[i]) || 0) + 1); return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([r, n]) => `${r}(${plan.roads[r].type[0]}${plan.roads[r].axis}):${n}`).join(' '); },
      trace(minAge) { const o = []; for (const i of MG) if (vAct[i] && vMode[i] === 0 && simT - vT0[i] > minAge) { const st = vSite[i] >= 0 ? sites[vSite[i]] : null; o.push({ i, age: +(simT - vT0[i]).toFixed(0), x: +qX[i].toFixed(0), z: +qZ[i].toFixed(0), road: vRoad[i], dir: vDir[i], s: +vS[i].toFixed(0), v: +vV[i].toFixed(1), tgt: vTgt[i], site: vSite[i], sx: st ? +st.x.toFixed(0) : 0, sz: st ? +st.z.toFixed(0) : 0, sr: st ? st.r : -1, sd: st ? st.d : 0, U: st ? st.U : -1, d2s: st ? Math.round(Math.hypot(st.x - qX[i], st.z - qZ[i])) : -1, tab: vTgt[i] >= 0 ? +router.table(vTgt[i])[vDir[i] > 0 ? rTo[vRoad[i]] : rFrom[vRoad[i]]].toFixed(0) : -1, stop: +vStop[i].toFixed(0), purp: vPurp[i], nr: vNRoad[i], q: vQ[i], res: vRes[i], tries: vTries[i] }); } return o; },
      sendTo(id, n, radius = 500) {   // test hook: n parked cars near the site leave now for it
        const st = sites[id]; let k = 0;
        for (const i of MG) {
          if (k >= n) break;
          if (vMode[i] !== MD_PARKED) continue;
          const c = sites[vCur[i]];
          if ((c.x - st.x) ** 2 + (c.z - st.z) ** 2 > radius * radius || c === st) continue;
          vForce[i] = id; vPurp[i] = P_ERRAND; vDepG[i] = gT - 1; vMinS[i] = 0; vDepS[i] = 0; k++;
        }
        return k;
      },
      sendLeave(x, z, n, radius = 700) {   // test hook: n parked cars near (x,z) leave the city now (nearest gateway)
        let k = 0;
        for (const i of MG) {
          if (k >= n) break;
          if (vMode[i] !== MD_PARKED) continue;
          const c = sites[vCur[i]];
          if ((c.x - x) ** 2 + (c.z - z) ** 2 > radius * radius) continue;
          vPurp[i] = P_LEAVE; vDepG[i] = gT - 1; vMinS[i] = 0; vDepS[i] = 0; k++;
        }
        return k;
      },
      q(i, o) { o.y = qY[i]; o.x = qX[i]; o.z = qZ[i]; o.hx = qHx[i]; o.hz = qHz[i]; o.L = vLen[i]; o.W = vWid[i]; o.mode = vMode[i]; o.act = vAct[i] === 1; return o; },
      animStuck() {   // scripted-drive cars standing still: what is next to them?
        const o = [];
        for (const i of MG) if (vAct[i] && vMode[i] >= MD_ENTER && vMode[i] <= MD_MERGE && vV[i] < 0.1) {
          const nb = [];
          for (let j = 0; j < N; j++) {
            if (j === i || !vAct[j]) continue;
            const dx = qX[j] - qX[i], dz = qZ[j] - qZ[i]; if (dx * dx + dz * dz > 100) continue;
            nb.push(`${KD[vKind[j]][0]}#${j} m${vMode[j]} d${Math.hypot(dx, dz).toFixed(1)} proj${(dx * qHx[i] + dz * qHz[i]).toFixed(1)} gap${obbGap(qX[i], qZ[i], qHx[i], qHz[i], vLen[i], vWid[i], qX[j], qZ[j], qHx[j], qHz[j], vLen[j], vWid[j]).toFixed(2)}`);
          }
          const st = sites[vMode[i] === MD_ENTER ? vSite[i] : vCur[i]], key = laneKey(st.r, st.d, st.lane), lane = [];
          for (let p = bucket[key]; p < bucket[key + 1]; p++) { const j = order[p]; if (Math.abs(vS[j] - st.es) < 25) lane.push(`${KD[vKind[j]][0]} ds${(vS[j] - st.es).toFixed(1)} v${vV[j].toFixed(1)}`); }
          o.push({ len: +rLen[st.r].toFixed(0), es: +st.es.toFixed(0), trOut: +trOut(st.r, st.d).toFixed(0), pend: pendTo[key], anims: animFreeN, own: st.exitCar === i, exT: +st.exT.toFixed(1), yl: yieldN[key] < 1e8, lane, i, mode: vMode[i], site: vMode[i] === MD_ENTER ? vSite[i] : vCur[i], animS: +vAnimS[i].toFixed(1), nb });
        }
        return o;
      },
      nodeCross, turnCnt, laneEnter, rKey, rNL, ovLog, vRevCount,
      profile: { n: 0, sv: 0, stopped: 0, cause: {}, green: {}, samples: 0 },
      profileSample(radius = 1000) {   // where do vehicles in the bubble stand still? (heads of queues by cause, followers)
        const P = this.profile, r2 = radius * radius; P.samples++;
        for (let i = 0; i < N; i++) {
          if (!vAct[i] || vMode[i] !== 0) continue;
          const dx = qX[i] - camPos.x, dz = qZ[i] - camPos.z; if (dx * dx + dz * dz > r2) continue;
          P.n++; P.sv += vV[i];
          if (vV[i] >= 0.3) continue;
          P.stopped++;
          let c;
          if (vInTurn[i]) c = vGB[i] >= 0 ? 'turn:guard' : vHit[i] >= 0 ? 'turn:probe' : (vWhy[i] & 64) ? 'turn:red' : 'turn:other';
          else if (leadOf[i] >= 0 && vV[leadOf[i]] < 0.5) c = 'queue:follower';
          else { const w = vWhy[i]; c = (w & 1) ? 'head:red' : (w & 32) ? 'head:redHold' : (w & 4) ? 'head:boxConflict' : (w & 2) ? 'head:fullTarget' : (vHit[i] >= 0 || (w & 16)) ? 'head:probe' : (vDw[i] > 0 || vArr[i]) ? 'dwell' : 'head:other'; }
          P.cause[c] = (P.cause[c] || 0) + 1;
          if (c.startsWith('head') || c === 'dwell') { const dN = vInTurn[i] ? 0 : rLen[vRoad[i]] - vS[i]; const b = (dN < 30 ? 'near' : 'mid') + (vQ[i] ? '+lotQ' : '') + (vSite[i] >= 0 && vRoad[i] === sites[vSite[i]].r ? '+onAccess' : ''); P.where = P.where || {}; P.where[c + '@' + b] = (P.where[c + '@' + b] || 0) + 1; }
          if (c === 'head:boxConflict' && vBoxJ[i] >= 0) {
            const j = vBoxJ[i], tt = (k) => { const t = vInTurn[k] ? tVT[k] : vNVT[k]; return t >= 12 ? 'S' : (t === 8 || t === 5.5) ? 'K' : t === 3.5 ? 'U' : 'F'; };
            const dot = qHx[i] * qHx[j] + qHz[i] * qHz[j], rel = dot > 0.7 ? 'same' : dot < -0.7 ? 'opp' : 'cross';
            const key = `${tt(i)}-vs-${tt(j)} ${rel} ${vInTurn[j] ? 'inside' : 'approaching'}`;
            P.pairs = P.pairs || {}; P.pairs[key] = (P.pairs[key] || 0) + 1;
          }
          if (!vInTurn[i] && c.startsWith('head')) {               // heads on a green light: what holds them?
            const r = vRoad[i], node = vDir[i] > 0 ? rTo[r] : rFrom[r];
            if (rLen[r] - vS[i] < 45 && (!ixSig[node] || lightState(node, r) === 0)) {
              const w = vWhy[i], g = (w & 4) ? 'box' : (w & 2) ? 'fullTarget' : (vHit[i] >= 0 || (w & 16)) ? 'probe' : (w & 8) ? 'leader' : w === 0 ? (rLen[r] - vS[i] > TURN_R + 14 + 8 ? 'free(not yet started)' : 'none') : 'w' + w;
              P.green = P.green || {}; P.green[g] = (P.green[g] || 0) + 1;
            }
          }
        }
      },
      toSite(id) { const st = sites[id]; const o = []; for (const i of MG) if (vSite[i] === id && vAct[i]) o.push({ i, mode: vMode[i], road: vRoad[i], dir: vDir[i], lane: vLane[i], s: +vS[i].toFixed(1), v: +vV[i].toFixed(1), res: vRes[i], q: vQ[i], dD: +(st.s - vS[i]).toFixed(1), onAccess: vRoad[i] === st.r && vDir[i] === st.d, nr: vNRoad[i], stop: +vStop[i].toFixed(0), age: +(simT - vT0[i]).toFixed(0), tries: vTries[i] }); return { r: st.r, d: st.d, s: st.s, lane: st.lane, U: st.U, occ: st.occ, ent: st.ent, cars: o }; },
      ages() { const a = []; for (const i of MG) if (vAct[i] && vMode[i] === 0) a.push(simT - vT0[i]); a.sort((x, y) => x - y); return { n: a.length, p50: a[a.length >> 1], p90: a[(a.length * 0.9) | 0], max: a[a.length - 1] }; },
      forceFull(id) {   // test hook: the lot is full and nobody leaves
        const st = sites[id]; st.cap = Math.max(0, st.occ + st.ent);
        for (const i of MG) if (vMode[i] === MD_PARKED && vCur[i] === id) { vDepG[i] = gT + 1e6; vDepS[i] = simT + 1e9; }
        return st.cap;
      },
      respawns: () => 0, active: () => vAct.reduce((a, b) => a + b, 0), visible: () => Array.from(visCnt),
      get(i, out = {}) {
        if (vInTurn[i]) poseTurn(i); else poseStraight(i);
        out.kind = vKind[i]; out.x = pX; out.z = pZ; out.hx = pS; out.hz = pC; out.L = vLen[i]; out.W = vWid[i]; out.v = vV[i]; out.turn = vInTurn[i] === 1;
        out.axis = vInTurn[i] ? rAxi[vSrcRoad[i]] : rAxi[vRoad[i]]; // incoming axis (0 = x, 1 = z)
        out.act = vAct[i] === 1; out.why = vWhy[i]; out.sn = vSrcNode[i]; out.tp = tProg[i]; out.hit = vHit[i]; out.gb = vGB[i]; out.blk = vBlkT[i]; out.road = vRoad[i]; out.s = vS[i]; out.len = rLen[vRoad[i]]; out.go = vGo[i]; out.rev = vRevLeft[i]; out.hold = vHold[i]; out.age = vTurnAge[i]; out.stk = vStuckT[i];
        out.nr = vNRoad[i]; out.nd = vNDir[i]; out.nl = vNLane[i]; out.cr = vRoad[i]; out.cd = vDir[i]; out.cl = vLane[i]; out.srcKey = vSrcKey[i];
        out.hitS = vHitS[i]; out.bj = vBoxJ[i]; out.wait = vWait[i]; out.leaving = !vInTurn[i] && vS[i] < rLen[vRoad[i]] * 0.5; // already past its junction
        return out;
      },
    },
  };
}
