// =====================================================================
//  Driveable vehicle system + Traffic-Police / Road-Maintenance
//  anti-gridlock tow system (MicroTown AGENTS.md B9).
//
//  Players walk into roadside parking lots, enter parked cars (E),
//  drive across the city road network with 3rd-person / 1st-person
//  camera switching (C / G), and AI traffic yields cleanly without
//  ever gridlocking thanks to automated carriageway clearance.
// =====================================================================
import { S, nameOf } from '../core/i18n.js';
import { getRegion } from '../core/region.js';
import { mulberry32 } from '../core/rng.js';
import { createWorldQuery } from '../player/collision.js';
import { obbGap } from './footprint.js';
import { createDriveableCar } from './carModel.js';
import { createCarAudio } from './carAudio.js';
import { KIND_PUBLIC } from './parking.js';
import { DRIVE_VEHICLES, driveVehicle, isLarge } from './driveCatalog.js';
import { createVehiclePicker } from './vehiclePicker.js';

const ENTER_DIST = 5.6;
const HIGHLIGHT_DIST = 14.0;
const GARAGE_ENTER_DIST = 9.0;
const MAX_REV = 7.5;           // ~27 km/h
const REV_ACCEL = 5.6;
const HANDBRAKE_DECEL = 22.0;
const COAST_DRAG = 1.5;
const TOW_DELAY = 12.0;        // s before abandoned carriageway car is towed back to parking
const IDLE_WARN_T = 12.0;      // s stopped on carriageway (not red light) -> police warning
const IDLE_TOW_T = 32.0;       // s blocking carriageway -> mandatory pull-off to parking
const FAR_RELEASE_DIST = 160;  // m walking away from parked car -> return to traffic bay pool
const UPSTAIRS_DY = 2.0;       // m above the street: a landmark car this high (garage floor, mall roof) starts at a mouth instead
// Spots tried around a driveway mouth, in order: [m towards the lane, m sideways]
const MOUTH_OFFSETS = [
  [0, 0], [-1, 0], [1, 0], [-2, 0], [0, 1.5], [0, -1.5], [-3, 0], [-2, 1.5], [-2, -1.5],
  [0, 3], [0, -3], [-2, 3], [-2, -3], [0, 4.5], [0, -4.5], [0, 6], [0, -6],
];
const PULL_OUT_DIST = 5.4;     // m ahead of a mouth start that must be free of walls and props (street poles stand near mouths)
const LEVEL_DY = 3.6;          // m; vehicles this far apart vertically are on different levels (same as LV_DY in traffic.js)

const kindLabel = (c) => driveVehicle(c.vehicle || c.model || c.kindName).name();

const GARAGE_PALETTE = [
  [0.92, 0.92, 0.90],
  [0.72, 0.74, 0.77],
  [0.14, 0.16, 0.20],
  [0.18, 0.28, 0.46],
  [0.64, 0.16, 0.18],
  [0.20, 0.38, 0.28],
];

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function buildDriving(ctx) {
  const { THREE, camera, controls, plan } = ctx;
  const world = createWorldQuery(ctx);
  const region = ctx.region || getRegion();
  const drivingSide = region.drivingSide || 'right';

  const car = createDriveableCar(THREE, { drivingSide });
  const audio = createCarAudio();

  const layer = new THREE.Group();
  layer.name = 'drivingLayer';
  layer.add(car.root);

  // Subtle ground highlight ring shown under the nearest enterable parked car while walking
  const ringGeo = new THREE.RingGeometry(1.75, 2.08, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const highlightRing = new THREE.Mesh(ringGeo, ringMat);
  highlightRing.visible = false;
  highlightRing.userData.noCollide = true;
  layer.add(highlightRing);
  ctx.addLayer('driving', layer);

  // ---- Runtime Vehicle State ----
  let isDriving = false;
  let carActive = false;       // true while detailed car exists in world (driven or parked nearby)
  let cameraMode = 'third';    // 'third' | 'first'
  let carX = 0, carY = 0.21, carZ = 0;
  let carHeading = 0;          // 0 = +Z, +PI/2 = +X
  let speed = 0;               // m/s along heading (+ forward, - reverse)
  let steer = 0;               // rad (+ left, - right)
  let carL = 4.66, carW = 1.84, carH = 1.55;
  let carKind = 'sedan';
  let spec = driveVehicle('sedan');   // entry of driveCatalog.js
  let carColor = [0.9, 0.91, 0.93];
  let carLotName = '';
  let claimed = null;          // { siteId, bayIdx, carIdx, ... } from ctx.traffic.claimParkedCar
  let reservedBay = null;      // { siteId, bayIdx } from ctx.traffic.reserveBay
  let claimedLandmark = null;  // entry from ctx.landmarkParkedCars hidden while player drives it
  const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  let lightsOn = false;
  let manualLights = false;
  let nightFactor = ctx.nightFactor || 0;

  // Suspension & visual smoothing
  let suspPitch = 0, suspRoll = 0, roadPitch = 0;
  let prevSpeed = 0;

  // Camera orbit / look state (driven by player's mouse yaw/pitch deltas)
  let camYawOffset = 0;        // relative to car heading
  let camPitch = 0.24;         // 3rd-person elevation rad
  let fpYawOffset = 0;         // 1st-person head turn rad
  let fpPitchOffset = 0;       // 1st-person head tilt rad
  let lastPlayerYaw = 0;
  let lastPlayerPitch = 0;
  let mouseIdleT = 0;
  let camDist = 7.4;
  let snapCam = true;

  // Anti-gridlock Traffic-Police & Road-Maintenance state (AGENTS.md B9)
  let towCountdown = 0;        // > 0 when abandoned on carriageway
  let idleOnRoadT = 0;         // > 0 when stopped on carriageway while driving
  let policeNoticeText = '';
  let policeNoticeT = 0;       // transient toast timer
  let towCount = 0;
  let warningCount = 0;

  // Shared obstacle descriptor read by traffic.js (zero per-frame allocations)
  const obstacle = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    hx: 0,
    hz: 1,
    L: 4.66,
    W: 1.84,
    v: 0,
  };

  // Pre-allocated scratch vectors & vehicle query buffer (zero GC)
  const _eyeLocal = new THREE.Vector3();
  const _tgtLocal = new THREE.Vector3();
  const _camTarget = new THREE.Vector3();
  const _camTargetS = new THREE.Vector3();
  const _camDir = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _nearVehs = [];
  for (let k = 0; k < 32; k++) _nearVehs.push({ x: 0, y: 0, z: 0, hx: 0, hz: 1, L: 4.5, W: 1.8, v: 0 });
  let nearestCand = null;

  function syncObstacle() {
    const onRoad = carActive && (isDriving || towCountdown > 0 || (ctx.roadQuery ? ctx.roadQuery.onCarriageway(carX, carZ, 0.35, carY) : false));
    obstacle.active = onRoad;
    obstacle.x = carX;
    obstacle.y = carY;
    obstacle.z = carZ;
    obstacle.hx = Math.sin(carHeading);
    obstacle.hz = Math.cos(carHeading);
    obstacle.L = carL;
    obstacle.W = carW;
    obstacle.v = Math.abs(speed);
  }

  // ---- Ground & Collision Helpers ----
  // The ground query must keep ramps and decks in separate layers (same as player/collision.js).
  const ROAD_SPLIT = !!ctx.roadQuery;
  const LV_SIDEWALK = plan.LEVELS.sidewalk;
  function sampleGroundY(x, z, yHint) {
    let g = ctx.roadQuery ? ctx.roadQuery.groundY(x, z, yHint, ROAD_SPLIT) : world.groundY(x, z, yHint);
    if (ROAD_SPLIT && g > LV_SIDEWALK + 0.02) {
      // Where a ramp overlaps the deck it merges into, only the deck is drawn: the deck wins over a ramp surface within 0.6 m.
      let ramp = false, deck = -Infinity;
      for (const o of ctx.roadQuery.surfacesAt(x, z, true)) {
        if (o.structure === 'grade' || o.y > g + 0.01 || o.y <= g - 0.6) continue;
        if (o.structure !== 'ramp') deck = Math.max(deck, o.y);
        else if (Math.abs(o.y - g) < 0.01) ramp = true;
      }
      if (ramp && deck > -Infinity) g = deck;
    }
    const sup = world.supportY(x, z, yHint, 0.85);
    if (sup > g && sup - yHint <= 0.9) g = sup;
    // Surface parking lot asphalt pads sit at y = 0.21 (matching traffic.js renderParked)
    if (yHint < 2.0 && g < 0.21 && ctx.traffic?.parking?.sites) {
      const sites = ctx.traffic.parking.sites;
      for (let i = 0; i < sites.length; i++) {
        const st = sites[i];
        if (!st.vis || !st.frame) continue;
        const f = st.frame;
        const dx = x - f.cx, dz = z - f.cz;
        if (Math.abs(dx) > f.w + f.d || Math.abs(dz) > f.w + f.d) continue;
        const lx = dx * f.c + dz * f.s;
        const lz = -dx * f.s + dz * f.c;
        if (Math.abs(lx) <= f.w * 0.5 && Math.abs(lz) <= f.d * 0.5) {
          g = 0.21;
          break;
        }
      }
    }
    return g;
  }

  function hitsStaticOrWater(x, z, heading, y) {
    const H = plan.HALF - 1;   // outermost roads sit at +-1920 (inner lanes +-1917.25); world.waterAt handles the edge
    if (x < -H || x > H || z < -H || z > H) return true;
    const sh = Math.sin(heading), ch = Math.cos(heading);
    const hl = carL * 0.46, hw = carW * 0.44;
    // three points (middle and both sides) every ~2.2 m along the vehicle
    const rows = Math.max(2, Math.ceil(hl * 2 / 2.2)), top = Math.max(1.25, carH * 0.8);
    for (let k = 0; k <= rows; k++) {
      const lz = hl * (2 * k / rows - 1);
      for (let m = -1; m <= 1; m++) {
        const lx = hw * m;
        const wx = x + ch * lx + sh * lz;
        const wz = z - sh * lx + ch * lz;
        if (world.waterAt(wx, wz, y)) return true;
        if (world.hitBox(wx, wz, 0.34, y + 0.22, top, 0.55)) return true;
      }
    }
    return false;
  }

  function hitsTraffic(x, z, heading) {
    if (!ctx.traffic?.nearestVehicles) return false;
    const n = ctx.traffic.nearestVehicles(x, z, 8.5 + carL * 0.5, _nearVehs);
    if (n <= 0) return false;
    const sh = Math.sin(heading), ch = Math.cos(heading);
    for (let k = 0; k < n; k++) {
      const v = _nearVehs[k];
      // Vehicles on another level (e.g. a viaduct overhead) never block us; same threshold as LV_DY in traffic.js.
      if (Math.abs(v.y - carY) > LEVEL_DY) continue;
      const g = obbGap(x, z, sh, ch, carL, carW, v.x, v.z, v.hx, v.hz, v.L, v.W);
      if (g < 0.08) return true;
    }
    return false;
  }

  function atRedLight(x, z, heading) {
    if (!ctx.signals || !plan.intersections) return false;
    const sh = Math.sin(heading), ch = Math.cos(heading);
    const axis = Math.abs(sh) >= Math.abs(ch) ? 'x' : 'z';
    for (let i = 0; i < plan.intersections.length; i++) {
      const ix = plan.intersections[i];
      const dx = ix.x - x, dz = ix.z - z;
      if (dx * dx + dz * dz > 36 * 36) continue;
      if (!ctx.signals.has(ix.id)) continue;
      // Intersection ahead of us?
      if (dx * sh + dz * ch < 0) continue;
      if (ctx.signals.state(ix.id, axis) === 'red') return true;
    }
    return false;
  }

  // ---- Street-level start at a driveway mouth (garages, and landmark cars parked upstairs) ----
  const isGarage = (st) => st.kind === KIND_PUBLIC && !st.surface;

  // Site whose mouth serves an upstairs car: the garage whose lot holds it, else (mall roofs) the nearest site with a mouth.
  function mouthSiteFor(c) {
    const sites = ctx.traffic?.parking?.sites;
    if (!sites) return null;
    let best = null, bestD2 = Infinity;
    for (let i = 0; i < sites.length; i++) {
      const st = sites[i];
      if (st.mx === undefined) continue;
      const lot = isGarage(st) ? plan.lots[st.lotId] : null;
      if (lot && c.x >= lot.minX && c.x <= lot.maxX && c.z >= lot.minZ && c.z <= lot.maxZ) return st;
      const d2 = (st.x - c.x) ** 2 + (st.z - c.z) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = st; }
    }
    return best;
  }

  function onAsphalt(x, z, heading, y) {
    if (!ctx.roadQuery) return false;
    const sh = Math.sin(heading), ch = Math.cos(heading);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const lx = b * carW * 0.5, lz = a * carL * 0.5;
        if (ctx.roadQuery.onCarriageway(x + ch * lx + sh * lz, z - sh * lx + ch * lz, 0, y)) return true;
      }
    }
    return false;
  }

  function pullOutBlocked(x, z, heading, y) {
    const sh = Math.sin(heading), ch = Math.cos(heading);
    for (let d = 0.45; d <= PULL_OUT_DIST; d += 0.45) {
      if (hitsStaticOrWater(x + sh * d, z + ch * d, heading, y)) return true;
    }
    return false;
  }

  // Free street-level spot at the site's mouth, facing the lane, or null. Leaves the module car state as it found it.
  function findStartSpot(st, L, W) {
    if (!st) return null;
    let hx = st.lx - st.mx, hz = st.lz - st.mz;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const heading = Math.atan2(hx, hz);
    const oldL = carL, oldW = carW, oldY = carY;
    carL = L;
    carW = W;
    let spot = null;
    for (let i = 0; i < MOUTH_OFFSETS.length && !spot; i++) {
      const a = MOUTH_OFFSETS[i][0], b = MOUTH_OFFSETS[i][1];
      const x = st.mx + hx * a + hz * b, z = st.mz + hz * a - hx * b;
      const y = sampleGroundY(x, z, 0.5);
      carY = y; // hitsTraffic compares levels against carY
      if (!hitsStaticOrWater(x, z, heading, y) && !hitsTraffic(x, z, heading) && !onAsphalt(x, z, heading, y)
        && !pullOutBlocked(x, z, heading, y)) {
        spot = { x, y, z, heading };
      }
    }
    carL = oldL;
    carW = oldW;
    carY = oldY;
    return spot;
  }

  // ---- Roadside Parking Candidate Search ----
  function findGarageCandidate(px, py, pz) {
    const sites = ctx.traffic?.parking?.sites;
    if (!sites) return null;
    let best = null, bestD2 = GARAGE_ENTER_DIST * GARAGE_ENTER_DIST;
    for (let i = 0; i < sites.length; i++) {
      const st = sites[i];
      if (!isGarage(st)) continue; // public parking garage
      const dx = st.x - px, dz = st.z - pz;
      const d2 = dx * dx + dz * dz;
      const dmx = st.mx - px, dmz = st.mz - pz;
      const dm2 = dmx * dmx + dmz * dmz;
      const useD2 = Math.min(d2, dm2);
      if (useD2 < bestD2) {
        const streetY = sampleGroundY(st.mx, st.mz, 0.5);
        if (Math.abs(py - streetY) > 2.4) continue; // upstairs, on a roof or underground
        bestD2 = useD2;
        const hx = st.lx - st.mx, hz = st.lz - st.mz;
        const hl = Math.hypot(hx, hz) || 1;
        const rng = mulberry32(st.id * 97 + 13);
        const col = GARAGE_PALETTE[Math.floor(rng() * GARAGE_PALETTE.length)];
        best = {
          source: 'garage',
          siteId: st.id,
          siteName: st.name || S('公共停车楼', 'Parking Garage', '立体駐車場'),
          kindName: 'sedan',
          color: col,
          x: st.mx,
          y: streetY,
          z: st.mz,
          hx: hx / hl,
          hz: hz / hl,
          L: 4.7,
          W: 1.8,
          dist: Math.sqrt(useD2),
        };
      }
    }
    return best;
  }

  function findLandmarkParkedCar(px, py, pz) {
    const list = ctx.landmarkParkedCars;
    if (!list || !list.length) return null;
    let best = null, bestD2 = HIGHLIGHT_DIST * HIGHLIGHT_DIST;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c === claimedLandmark) continue;
      if (Math.abs(c.y - py) > 2.2) continue;
      const dx = c.x - px, dz = c.z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= bestD2) continue;
      bestD2 = d2;
      best = {
        source: 'landmark',
        entry: c,
        siteName: S('路边停车场', 'Parking Lot', '駐車場'),
        kindName: 'sedan',
        color: c.color,
        x: c.x,
        y: c.y,
        z: c.z,
        hx: c.hx,
        hz: c.hz,
        L: 4.66,
        W: 1.84,
        dist: Math.sqrt(d2),
      };
    }
    return best;
  }

  function findNearestCandidate(px, py, pz) {
    let best = null;
    // 1. Player's own currently spawned parked car
    if (carActive && Math.abs(carY - py) <= 2.4) {
      const d = Math.hypot(carX - px, carZ - pz);
      if (d <= HIGHLIGHT_DIST) {
        best = {
          source: 'own',
          siteName: carLotName || S('当前车辆', 'Your Car', '現在の車'),
          kindName: carKind,
          vehicle: carKind,
          color: carColor,
          x: carX,
          y: carY,
          z: carZ,
          hx: Math.sin(carHeading),
          hz: Math.cos(carHeading),
          L: carL,
          W: carW,
          dist: d,
        };
      }
    }
    // 2. Roadside surface parking lot bay car (live traffic lots)
    const bay = ctx.traffic?.findNearestParkedCar?.(px, pz, HIGHLIGHT_DIST);
    if (bay && Math.abs((bay.y ?? 0.21) - py) <= 2.4 && (!best || bay.dist < best.dist)) {
      best = {
        source: 'bay',
        ...bay,
      };
    }
    // 3. Landmark / private parking lot parked cars (parkingLot, supermarkets, malls, civic lots)
    const lm = findLandmarkParkedCar(px, py, pz);
    if (lm && (!best || lm.dist < best.dist)) {
      best = lm;
    }
    if (best && best.dist <= ENTER_DIST) return best;
    // 4. Public parking garage entrance (if closer or no car within enter distance)
    const gar = findGarageCandidate(px, py, pz);
    if (gar && (!best || gar.dist < best.dist)) return gar;
    return best;
  }

  // ---- Tow / Return to Nearest Roadside Parking Lot (Anti-Gridlock B9) ----
  function findNearestSafeParkingSpot(x, z) {
    const sites = ctx.traffic?.parking?.sites;
    if (!sites) return null;
    let best = null, bestD2 = Infinity;
    for (let i = 0; i < sites.length; i++) {
      const st = sites[i];
      if (!st.vis || !st.bays || !st.bayCar || st.freeN <= 0 || st.occ + st.ent >= st.cap) continue;   // (same test as reserveBay)
      const dx = st.x - x, dz = st.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= bestD2) continue;
      let chosenB = -1;
      for (let b = 0; b < st.nBays; b++) {
        if (st.bayCar[b] === -1) { chosenB = b; break; }
      }
      if (chosenB < 0) continue;
      bestD2 = d2;
      const bo = chosenB * 8;
      best = {
        site: st,
        x: st.bays[bo],
        z: st.bays[bo + 1],
        hx: st.bays[bo + 2],
        hz: st.bays[bo + 3],
        name: st.name || S('路边停车场', 'Roadside Parking', '沿道駐車場'),
      };
    }
    return best;
  }

  // Free stretch of the outer lane near a point: where vehicles too long for a driveway start.
  function findRoadSpot(x, z, v) {
    const rq = ctx.roadQuery; if (!rq) return null;
    const oL = carL, oW = carW, oH = carH, oY = carY; let best = null, bestD = Infinity;
    carW = v.W; carH = v.H;
    for (const id of rq.roadsInRect(x - 90, x + 90, z - 90, z + 90)) {
      const road = plan.roads[id]?.id === id ? plan.roads[id] : plan.roads.find((o) => o.id === id);
      if (!road || road.structure && road.structure !== 'grade' || road.isBridge) continue;
      const m = v.L * 0.5 + 14;                                     // stay clear of the junctions at both ends
      for (let s = m; s <= road.length - m; s += 6) for (const dir of [1, -1]) {
        const lanes = dir > 0 ? road.lanesF ?? road.lanes / 2 : road.oneway ? 0 : road.lanesB ?? road.lanes / 2; if (lanes < 1) continue;
        const c = rq.laneCenter(id, dir, lanes - 1, s), d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d >= bestD || d > 90 * 90) continue;
        const f = rq.frame(id, s), h = Math.atan2(f.tx * dir, f.tz * dir), y = sampleGroundY(c.x, c.z, 0.5); carY = y;
        carL = v.L; if (hitsStaticOrWater(c.x, c.z, h, y)) continue;
        carL = v.L + 7; if (hitsTraffic(c.x, c.z, h)) continue;      // leave the cars around it room to react
        best = { x: c.x, y, z: c.z, heading: h }; bestD = d;
      }
    }
    carL = oL; carW = oW; carH = oH; carY = oY;
    return best;
  }

  const restPitch = () => (spec.view === 'ride' ? -0.4 : 0);      // riders look down a little, so that the handlebar is in view
  function setVehicle(id, color) {
    spec = driveVehicle(id);
    carKind = spec.id; carL = spec.L; carW = spec.W; carH = spec.H; carColor = color || spec.color;
    car.applySpec({ vehicle: spec, model: ctx.traffic?.vehicleModels?.[spec.id] || null, color: carColor });
    audio.setVoice(spec.voice);
  }

  /** put the player into another vehicle: on the same spot when it fits, else at the nearest free stretch of road */
  function changeVehicle(id, color) {
    const v = driveVehicle(id); if (!isDriving || Math.abs(speed) > 1) return false;
    const old = { L: carL, W: carW, H: carH };
    let spot = null;
    if (v.L > old.L || v.W > old.W || v.H > old.H) {
      carL = v.L; carW = v.W; carH = v.H;
      const inBay = reservedBay || claimed || claimedLandmark, onRoad = ctx.roadQuery?.onCarriageway(carX, carZ, 0, carY);
      const fits = !(isLarge(v) && inBay && !onRoad) && !hitsStaticOrWater(carX, carZ, carHeading, carY) && !hitsTraffic(carX, carZ, carHeading);
      carL = old.L; carW = old.W; carH = old.H;
      if (!fits) {
        spot = findRoadSpot(carX, carZ, v);
        if (!spot) { notice(S('这里放不下这辆车，请开到宽一点的地方再换', 'No room for this vehicle here', 'ここには入りません。広い場所で替えてください')); return false; }
      }
    }
    setVehicle(v.id, color);
    if (spot) {
      carX = spot.x; carY = spot.y; carZ = spot.z; carHeading = spot.heading; releaseReservedBay();
      notice(S('车辆已停在旁边的路上', 'Your vehicle is waiting on the road nearby', '車両を近くの道路に用意しました'));
    }
    speed = steer = prevSpeed = idleOnRoadT = 0; camYawOffset = fpYawOffset = 0; fpPitchOffset = restPitch(); snapCam = true;
    ctx.player.position.set(carX, carY, carZ);
    car.setView(cameraMode === 'first');
    if (!audio.muted) audio.startEngine();
    updateCarTransform(0, 0); syncObstacle(); refreshUI();
    return true;
  }
  function notice(text) { policeNoticeText = text; policeNoticeT = 4.5; }

  function releaseReservedBay() {
    if (reservedBay) ctx.traffic?.releaseBay?.(reservedBay);
    reservedBay = null;
  }

  function releaseClaimedCar() {
    if (claimed && ctx.traffic?.releaseParkedCar) {
      ctx.traffic.releaseParkedCar(claimed);
    }
    claimed = null;
    releaseReservedBay();
    if (claimedLandmark) {
      claimedLandmark.im.setMatrixAt(claimedLandmark.index, claimedLandmark.m);
      claimedLandmark.im.instanceMatrix.needsUpdate = true;
      claimedLandmark = null;
    }
  }

  function towCarToParking(reason) {
    towCount++;
    towCountdown = 0;
    idleOnRoadT = 0;
    speed = 0;
    steer = 0;

    releaseReservedBay();
    if (!isDriving && isLarge(spec)) reason = S('道路清障完成：大车已拖走，行车道恢复畅通', 'Road clearance complete: the large vehicle was towed away', 'レッカー移動完了：大型車を撤去しました');
    // If player was still sitting inside and forced-towed, relocate cleanly with car
    const spot = findNearestSafeParkingSpot(carX, carZ);
    if (!isDriving && claimed) {
      // Abandoned car: return cleanly to its original traffic bay pool -> 0 extra meshes!
      releaseClaimedCar();
      carActive = false;
      car.root.visible = false;
      syncObstacle();
    } else if (isLarge(spec)) {
      // too long for a bay: taken off the road, the driver is left on the pavement
      if (isDriving) exitCar(true);
      towCountdown = 0; releaseClaimedCar(); carActive = false; car.root.visible = false; syncObstacle();
      audio.playPoliceChirp();
      notice(S('大车不能停进停车位，已由清障车拖走', 'Too long for a parking bay: the vehicle was towed away', '駐車枠に入らないため、レッカー移動しました'));
      refreshUI();
      return;
    } else {
      const res = spot ? ctx.traffic?.reserveBay?.(spot.site.id) : null;
      if (res) {
        reservedBay = res;
        const st = spot.site;
        const bo = res.bayIdx * 8;
        carX = st.bays[bo];
        carZ = st.bays[bo + 1];
        carY = sampleGroundY(carX, carZ, 0.25);
        carHeading = Math.atan2(st.bays[bo + 2], st.bays[bo + 3]);
        carLotName = spot.name;
        updateCarTransform(0, 0);
        syncObstacle();
        if (isDriving) {
          ctx.player.position.set(carX, carY, carZ);
          snapCam = true;
        }
      } else if (isDriving) {
        idleOnRoadT = 0;
        return;
      } else {
        releaseClaimedCar();
        carActive = false;
        car.root.visible = false;
        syncObstacle();
      }
    }

    audio.playPoliceChirp();
    policeNoticeText = reason || S(
      '道路清障完成：违停车辆已移回最近停车场，行车道恢复畅通',
      'Road clearance complete: parked car relocated to nearest lot',
      'レッカー移動完了：駐車車両を最寄りの駐車場へ移動しました'
    );
    policeNoticeT = 6.0;
    refreshUI();
  }

  // ---- Enter / Exit Driving Mode ----
  function enterCar(cand, pickId = null, pickColor = null) {
    if (!cand || isDriving || !ctx.player?.enabled) return false;
    if (ctx.transitRide?.isRiding || ctx.interior?.isInside || ctx.openInterior?.isInside) return false;

    // Garage cars and upstairs landmark cars start at a driveway mouth; find the spot before changing anything.
    let start = null;
    const upstairs = cand.source === 'landmark' && !!cand.entry
      && cand.entry.y - sampleGroundY(cand.entry.x, cand.entry.z, 0.5) > UPSTAIRS_DY;
    if (upstairs || cand.source === 'garage') {
      const site = upstairs ? mouthSiteFor(cand.entry) : ctx.traffic?.parking?.sites?.[cand.siteId];
      start = findStartSpot(site, cand.L || 4.66, cand.W || 1.84);
      if (!start) return false;
    }

    if (cand.source === 'bay') {
      releaseClaimedCar();
      const cl = ctx.traffic?.claimParkedCar?.(cand.siteId, cand.bayIdx);
      if (!cl) return false;
      claimed = cl;
      carKind = cand.kindName || 'sedan';
      carColor = cand.color || [0.9, 0.91, 0.93];
      carL = cand.L || 4.66;
      carW = cand.W || 1.84;
      carX = cand.x;
      carZ = cand.z;
      carY = sampleGroundY(carX, carZ, cand.y ?? 0.21);
      carHeading = Math.atan2(cand.hx, cand.hz);
      carLotName = cand.siteName || S('路边停车场', 'Roadside Parking', '沿道駐車場');
    } else if (cand.source === 'landmark' && cand.entry) {
      releaseClaimedCar();
      claimedLandmark = cand.entry;
      claimedLandmark.im.setMatrixAt(claimedLandmark.index, _zeroMat);
      claimedLandmark.im.instanceMatrix.needsUpdate = true;
      carKind = cand.kindName || 'sedan';
      carColor = cand.color || [0.9, 0.91, 0.93];
      carL = cand.L || 4.66;
      carW = cand.W || 1.84;
      carX = cand.x;
      carZ = cand.z;
      carY = Math.max(sampleGroundY(carX, carZ, cand.y ?? 0.18), cand.y ?? 0.18);
      carHeading = Math.atan2(cand.hx, cand.hz);
      carLotName = cand.siteName || S('路边停车场', 'Parking Lot', '駐車場');
    } else if (cand.source === 'garage') {
      releaseClaimedCar();
      carKind = cand.kindName || 'sedan';
      carColor = cand.color || [0.9, 0.91, 0.93];
      carL = cand.L || 4.66;
      carW = cand.W || 1.84;
      carX = cand.x;
      carZ = cand.z;
      carY = sampleGroundY(carX, carZ, cand.y ?? 0.21);
      carHeading = Math.atan2(cand.hx, cand.hz);
      carLotName = cand.siteName || S('公共停车楼', 'Parking Garage', '立体駐車場');
    }
    // source === 'own' reuses existing carX/Y/Z/Heading/claimed
    if (start) {
      carX = start.x;
      carY = start.y;
      carZ = start.z;
      carHeading = start.heading;
    }
    if (upstairs) {
      policeNoticeText = S('车辆已为您开到出口', 'Your car has been brought to the exit', '車を出口まで移動しました');
      policeNoticeT = 4.0;
    }

    setVehicle(cand.vehicle || cand.model || carKind, carColor);
    car.setView(cameraMode === 'first');
    car.root.visible = true;
    carActive = true;
    isDriving = true;
    speed = 0;
    steer = 0;
    prevSpeed = 0;
    towCountdown = 0;
    idleOnRoadT = 0;
    if (!manualLights) lightsOn = nightFactor > 0.3;

    // Align camera & mouse-look tracking
    camYawOffset = 0;
    fpYawOffset = 0;
    fpPitchOffset = restPitch();
    camPitch = 0.24;
    snapCam = true;
    lastPlayerYaw = ctx.player.getYaw();
    lastPlayerPitch = ctx.player.getPitch();
    mouseIdleT = 0;

    ctx.player.group.visible = false;
    ctx.player.keys.clear();
    ctx.player.resetMotion();
    highlightRing.visible = false;

    updateCameraNear();
    updateCarTransform(0, 0);
    syncObstacle();
    audio.playDoor();
    audio.startEngine();
    if (pickId) changeVehicle(pickId, pickColor);
    refreshUI();
    return true;
  }

  function findExitSpot() {
    const sh = Math.sin(carHeading), ch = Math.cos(carHeading);
    const side = car.driverSign; // +1 = left (+X), -1 = right (-X)
    const offsets = [
      [side * (carW * 0.5 + 0.85), 0.0],
      [-side * (carW * 0.5 + 0.85), 0.0],
      [0, -(carL * 0.5 + 1.1)],
      [0, carL * 0.5 + 1.1],
      [side * (carW * 0.5 + 1.6), -0.8],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const lx = offsets[i][0], lz = offsets[i][1];
      const wx = carX + ch * lx + sh * lz;
      const wz = carZ - sh * lx + ch * lz;
      const wy = sampleGroundY(wx, wz, carY);
      if (!world.waterAt(wx, wz, wy) && !world.hitBox(wx, wz, 0.55, wy + 0.1, 1.75, 0.6)) {
        return { x: wx, y: wy, z: wz };
      }
    }
    return { x: carX + ch * side * 1.5, y: carY, z: carZ - sh * side * 1.5 };
  }

  function exitCar(silent = false) {
    if (!isDriving) return false;
    isDriving = false;
    speed = 0;
    steer = 0;
    idleOnRoadT = 0;

    const spot = findExitSpot();
    ctx.player.position.set(spot.x, spot.y, spot.z);
    ctx.player.resetMotion();
    ctx.player.keys.clear();
    ctx.player.group.visible = !ctx.player.firstPerson;
    ctx.player.setYaw(carHeading + Math.PI);
    ctx.player.setPitch(0);
    if (ctx.camera) {
      ctx.camera.near = ctx.player.enabled ? 0.15 : 1;
      ctx.camera.updateProjectionMatrix();
    }

    audio.stopEngine();
    car.setView(false);
    if (!silent) audio.playDoor();

    // Anti-gridlock check (AGENTS.md B9): parked on carriageway vs parking lot
    const onRoad = ctx.roadQuery ? ctx.roadQuery.onCarriageway(carX, carZ, 0.35, carY) : false;
    if (onRoad) {
      towCountdown = TOW_DELAY;
      warningCount++;
      if (!silent) audio.playPoliceChirp();
      policeNoticeText = '';
    } else {
      towCountdown = 0;
      if (!silent) {
        policeNoticeText = S(
          '车辆已安全停放（按 E 可再次上车）',
          'Vehicle parked safely (press E to drive again)',
          '駐車完了（Eキーで再び乗車できます）'
        );
        policeNoticeT = 3.5;
      }
    }
    syncObstacle();
    refreshUI();
    return true;
  }

  function onPlayerLeave() {
    if (isDriving) exitCar(true);
  }

  function updateCameraNear() {
    if (!ctx.camera) return;
    const want = isDriving && cameraMode === 'first' ? 0.08 : (ctx.player?.enabled ? 0.15 : 1);
    if (Math.abs(ctx.camera.near - want) > 0.005) {
      ctx.camera.near = want;
      ctx.camera.updateProjectionMatrix();
    }
  }

  function setCameraMode(mode) {
    const next = mode === 'first' ? 'first' : 'third';
    if (next === cameraMode) return cameraMode;
    cameraMode = next;
    fpYawOffset = 0;
    fpPitchOffset = restPitch();
    camYawOffset = 0;
    snapCam = true;
    if (isDriving) car.setView(cameraMode === 'first');
    updateCameraNear();
    refreshUI();
    return cameraMode;
  }

  function toggleCameraMode() {
    return setCameraMode(cameraMode === 'third' ? 'first' : 'third');
  }

  // ---- Transform & Physics Update ----
  function updateCarTransform(dt, elapsed) {
    car.root.position.set(carX, carY, carZ);
    car.root.rotation.set(roadPitch, carHeading, 0, 'YXZ');

    const gear = !isDriving ? 'P' : speed < -0.15 ? 'R' : 'D';
    const braking = isDriving && (
      ctx.player.keys.has('Space') ||
      (speed > 0.3 && (ctx.player.keys.has('KeyS') || ctx.player.keys.has('ArrowDown'))) ||
      (speed < -0.3 && (ctx.player.keys.has('KeyW') || ctx.player.keys.has('ArrowUp'))) ||
      Math.abs(speed) < 0.25
    );
    const hazard = towCountdown > 0 || idleOnRoadT >= IDLE_WARN_T;

    car.updateVisuals({
      dt,
      speed,
      steer,
      braking,
      reversing: gear === 'R',
      lightsOn: isDriving && lightsOn,
      nightFactor,
      pitch: suspPitch,
      roll: suspRoll,
      gear,
      hazard,
      elapsed,
      warning: hazard,
    });
  }

  function stepPhysics(dt, elapsed) {
    const k = (c) => !picker?.isOpen && ctx.player.keys.has(c);
    const ACCEL = spec.acc, BRAKE_DECEL = spec.brake, MAX_FWD = spec.vmax, WHEELBASE = spec.wb, maxRev = Math.min(MAX_REV, spec.vmax * 0.35);
    const throttleIn = (k('KeyW') || k('ArrowUp')) ? 1 : 0;
    const brakeIn = (k('KeyS') || k('ArrowDown')) ? 1 : 0;
    const handbrake = k('Space');
    const steerIn = ((k('KeyA') || k('ArrowLeft')) ? 1 : 0) - ((k('KeyD') || k('ArrowRight')) ? 1 : 0);

    // Longitudinal dynamics
    if (handbrake) {
      if (Math.abs(speed) <= Math.min(HANDBRAKE_DECEL, BRAKE_DECEL * 1.35) * dt) speed = 0;
      else speed -= Math.sign(speed) * Math.min(HANDBRAKE_DECEL, BRAKE_DECEL * 1.35) * dt;
    } else if (throttleIn) {
      if (speed < -0.2) speed = Math.min(0, speed + BRAKE_DECEL * dt);
      else speed = Math.min(MAX_FWD, speed + ACCEL * dt * (1 - Math.max(0, speed) / (MAX_FWD * 1.35)));
    } else if (brakeIn) {
      if (speed > 0.2) speed = Math.max(0, speed - BRAKE_DECEL * dt);
      else speed = Math.max(-maxRev, speed - Math.min(REV_ACCEL, ACCEL) * dt);
    } else {
      const drag = (COAST_DRAG + 0.012 * speed * speed) * dt;
      if (Math.abs(speed) <= drag) speed = 0;
      else speed -= Math.sign(speed) * drag;
    }

    // Speed-sensitive Ackermann steering
    const maxSteer = spec.lock / (1 + Math.abs(speed) * 0.068);
    const targetSteer = steerIn * maxSteer;
    const steerRate = steerIn !== 0 ? 5.2 : 7.5;
    steer += (targetSteer - steer) * (1 - Math.exp(-dt * steerRate));

    // Bicycle kinematic heading integration
    let nextHeading = carHeading;
    if (Math.abs(speed) > 0.04) {
      const hbBoost = handbrake ? 1.35 : 1.0;
      const omega = (speed / WHEELBASE) * Math.tan(steer) * hbBoost;
      nextHeading = wrapAngle(carHeading + omega * dt);
    }

    // Sub-stepped displacement & collision checking
    const disp = speed * dt;
    const steps = Math.max(1, Math.ceil(Math.abs(disp) / 0.45));
    const subDisp = disp / steps;
    const dHead = wrapAngle(nextHeading - carHeading) / steps;
    let collided = false;

    for (let s = 0; s < steps; s++) {
      const candH = wrapAngle(carHeading + dHead);
      const nx = carX + Math.sin(candH) * subDisp;
      const nz = carZ + Math.cos(candH) * subDisp;
      if (!hitsStaticOrWater(nx, nz, candH, carY) && !hitsTraffic(nx, nz, candH)) {
        carX = nx;
        carZ = nz;
        carHeading = candH;
      } else {
        // Attempt gentle axis-aligned glancing slide before stopping
        const tryX = !hitsStaticOrWater(nx, carZ, carHeading, carY) && !hitsTraffic(nx, carZ, carHeading);
        const tryZ = !hitsStaticOrWater(carX, nz, carHeading, carY) && !hitsTraffic(carX, nz, carHeading);
        if (tryX && Math.abs(nx - carX) > 1e-4) {
          carX = nx;
          speed *= 0.86;
        } else if (tryZ && Math.abs(nz - carZ) > 1e-4) {
          carZ = nz;
          speed *= 0.86;
        } else {
          collided = true;
          speed = Math.abs(speed) > 2.5 ? -speed * 0.18 : 0;
          break;
        }
      }
    }

    if (reservedBay) {
      const st = ctx.traffic?.parking?.sites?.[reservedBay.siteId];
      if (st?.bays) {
        const bo = reservedBay.bayIdx * 8;
        const dx = carX - st.bays[bo], dz = carZ - st.bays[bo + 1];
        if (dx * dx + dz * dz > 9) releaseReservedBay();
      }
    }

    // Multi-level road / bridge / ramp elevation + road slope pitch
    const gCenter = sampleGroundY(carX, carZ, carY);
    carY += (gCenter - carY) * (1 - Math.exp(-dt * 18));
    const sh = Math.sin(carHeading), ch = Math.cos(carHeading);
    const half = spec.wb * 0.62;
    const gFront = sampleGroundY(carX + sh * half, carZ + ch * half, carY);
    const gRear = sampleGroundY(carX - sh * half, carZ - ch * half, carY);
    const targetSlope = Math.atan2(gRear - gFront, 2 * half); // +X rotation pitches nose down when rear > front
    roadPitch += (THREE.MathUtils.clamp(targetSlope, -0.28, 0.28) - roadPitch) * (1 - Math.exp(-dt * 10));

    // Suspension squat / dive & cornering roll
    const accelEst = dt > 1e-4 ? (speed - prevSpeed) / dt : 0;
    prevSpeed = speed;
    const wantSuspPitch = THREE.MathUtils.clamp(-accelEst * 0.0055, -0.045, 0.045);
    const latAccel = speed * (speed / WHEELBASE) * Math.tan(steer);
    const wantSuspRoll = spec.lean ? THREE.MathUtils.clamp(-Math.atan(latAccel / 9.8), -0.45, 0.45)   // riders lean into the turn
      : THREE.MathUtils.clamp(latAccel * 0.009, -0.065, 0.065);
    suspPitch += (wantSuspPitch - suspPitch) * (1 - Math.exp(-dt * 9));
    suspRoll += (wantSuspRoll - suspRoll) * (1 - Math.exp(-dt * 9));

    // Keep player position synced with car (updates minimap, LOD, hollow streaming, sun shadow frustum)
    ctx.player.position.set(carX, carY, carZ);
    controls.target.set(carX, carY + 1.0, carZ);

    // Anti-gridlock Traffic-Police check while driving (AGENTS.md B9)
    const onRoad = ctx.roadQuery ? ctx.roadQuery.onCarriageway(carX, carZ, 0.35, carY) : false;
    if (onRoad && Math.abs(speed) < 0.35 && !atRedLight(carX, carZ, carHeading)) {
      const prevIdle = idleOnRoadT;
      idleOnRoadT += dt;
      if (prevIdle < IDLE_WARN_T && idleOnRoadT >= IDLE_WARN_T) {
        warningCount++;
        audio.playPoliceChirp();
      }
      if (idleOnRoadT >= IDLE_TOW_T) {
        towCarToParking(S(
          '交警清障：车辆在行车道长时间阻挡交通，已协助移至最近停车场',
          'Traffic Police: vehicle blocking carriageway moved to nearest parking lot',
          '交通整理：車道を長時間塞いでいたため最寄りの駐車場へ移動しました'
        ));
      }
    } else {
      idleOnRoadT = 0;
    }

    audio.updateEngine(Math.abs(speed), throttleIn > 0 || brakeIn > 0);
    updateCarTransform(dt, elapsed);
    syncObstacle();
    return collided;
  }

  // Garage buildings have no colliders (only their stair tower), so the chase camera has to be told about them:
  // distance along the ray to the nearest facade, Infinity when none is hit or the ray starts inside one.
  const garageBoxes = plan.lots.filter((l) => l.use === 'parkingGarage')
    .map((l) => ({ minX: l.minX + 3, maxX: l.maxX - 3, minZ: l.minZ + 3, maxZ: l.maxZ - 3, y1: Math.max(3, Math.min(8, l.floors || 6)) * 3 + 1 }));
  function rayGarages(o, d) {
    let best = Infinity;
    for (let i = 0; i < garageBoxes.length; i++) {
      const b = garageBoxes[i];
      const ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9);
      const x0 = (b.minX - o.x) * ix, x1 = (b.maxX - o.x) * ix;
      const y0 = -o.y * iy, y1 = (b.y1 - o.y) * iy;
      const z0 = (b.minZ - o.z) * iz, z1 = (b.maxZ - o.z) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1));
      const far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
      if (near > 0 && near <= far && near < best) best = near;
    }
    return best;
  }

  function updateDrivingCamera(dt) {
    // Capture mouse look deltas accumulated by player.js
    const curPYaw = ctx.player.getYaw();
    const curPPitch = ctx.player.getPitch();
    const dYaw = curPYaw - lastPlayerYaw;
    const dPitch = curPPitch - lastPlayerPitch;
    lastPlayerYaw = curPYaw;
    lastPlayerPitch = curPPitch;

    if (Math.abs(dYaw) > 1e-5 || Math.abs(dPitch) > 1e-5) {
      mouseIdleT = 0;
      if (cameraMode === 'first') {
        fpYawOffset = THREE.MathUtils.clamp(fpYawOffset + dYaw, -2.0, 2.0);
        fpPitchOffset = THREE.MathUtils.clamp(fpPitchOffset + dPitch, -0.45, 0.72);
      } else {
        camYawOffset = wrapAngle(camYawOffset + dYaw);
        camPitch = THREE.MathUtils.clamp(camPitch - dPitch, 0.05, 1.05);
      }
    } else {
      mouseIdleT += dt;
    }

    const sh = Math.sin(carHeading), ch = Math.cos(carHeading);

    if (cameraMode === 'first') {
      // Driver eye in local car coordinates -> world coordinates
      car.getDriverEyeLocal(_eyeLocal);
      const lean = spec.lean ? suspRoll : 0;      // on two wheels the head goes with the machine
      if (lean) { _eyeLocal.x -= Math.sin(lean) * _eyeLocal.y; _eyeLocal.y *= Math.cos(lean); }
      const ex = carX + ch * _eyeLocal.x + sh * _eyeLocal.z;
      const ey = carY + _eyeLocal.y - _eyeLocal.z * Math.sin(roadPitch);
      const ez = carZ - sh * _eyeLocal.x + ch * _eyeLocal.z;
      camera.position.set(ex, ey, ez);

      const lookYaw = carHeading + fpYawOffset;
      const lookPitch = THREE.MathUtils.clamp(fpPitchOffset - roadPitch * 0.75, -0.55, 0.75);
      const cp = Math.cos(lookPitch);
      camera.lookAt(
        ex + Math.sin(lookYaw) * cp * 12,
        ey + Math.sin(lookPitch) * 12,
        ez + Math.cos(lookYaw) * cp * 12
      );
      if (lean) camera.rotateZ(-lean * 0.6);
      snapCam = false;
      return;
    }

    // Third-person smooth chase camera
    if (Math.abs(speed) > 1.2 && mouseIdleT > 0.75) {
      camYawOffset *= Math.exp(-dt * 2.8);
    }

    car.getTargetLocal(_tgtLocal);
    _camTarget.set(
      carX + ch * _tgtLocal.x + sh * _tgtLocal.z,
      carY + _tgtLocal.y,
      carZ - sh * _tgtLocal.x + ch * _tgtLocal.z
    );
    if (snapCam) _camTargetS.copy(_camTarget);
    else _camTargetS.lerp(_camTarget, 1 - Math.exp(-dt * 12));

    // Camera sits behind heading (carHeading + PI + camYawOffset)
    const behindYaw = carHeading + Math.PI + camYawOffset;
    const cp = Math.cos(camPitch);
    _camDir.set(Math.sin(behindYaw) * cp, Math.sin(camPitch), Math.cos(behindYaw) * cp);

    const baseDist = 2.2 + carL * 1.06 + Math.min(2.2, Math.abs(speed) * 0.085);
    let wantDist = baseDist;
    const rayHit = Math.min(world.rayBoxes(_camTargetS.x, _camTargetS.y, _camTargetS.z, _camDir.x, _camDir.y, _camDir.z, wantDist + 0.5),
      rayGarages(_camTargetS, _camDir));
    if (rayHit < wantDist + 0.5) wantDist = Math.max(2.6, rayHit - 0.5);
    if (snapCam || wantDist < camDist) camDist = wantDist;
    else camDist += (wantDist - camDist) * (1 - Math.exp(-dt * 5.5));

    _camPos.copy(_camTargetS).addScaledVector(_camDir, camDist);
    const floorMin = sampleGroundY(_camPos.x, _camPos.z, carY + 1.2) + 0.75;
    if (_camPos.y < floorMin) _camPos.y = floorMin;
    const ceilMax = world.ceilingY(_camPos.x, _camPos.z, carY);
    if (ceilMax !== Infinity && _camTargetS.y < ceilMax && _camPos.y > ceilMax - 0.15) {
      _camPos.y = ceilMax - 0.15;
    }
    camera.position.copy(_camPos);
    camera.lookAt(_camTargetS);
    snapCam = false;
  }

  // ---- Compact Non-Occluding UI (zero backdrop-filter, zero pulsing dots) ----
  const uiRoot = typeof document !== 'undefined' ? (document.getElementById('ui-root') || document.body) : null;
  let picker = null, swapBtnEl = null;
  let promptEl = null, hudEl = null, toastEl = null;
  let speedValEl = null, gearValEl = null, camBtnEl = null, lightBtnEl = null, muteBtnEl = null;
  let lastPromptText = '', lastToastText = '';

  if (uiRoot) {
    // Enter-car prompt shown when walking near a parked car
    promptEl = document.createElement('div');
    promptEl.style.cssText = 'position:fixed;left:50%;bottom:48px;transform:translateX(-50%);padding:7px 14px;border-radius:6px;background:rgba(12,18,28,0.88);border:1px solid rgba(56,189,248,0.45);color:#f1f5f9;font:500 13px/1.35 system-ui,"PingFang SC",sans-serif;z-index:55;display:none;white-space:nowrap;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.35)';
    promptEl.addEventListener('click', () => { if (nearestCand) enterCar(nearestCand); });
    uiRoot.appendChild(promptEl);

    // Non-blocking Traffic-Police / Road-Maintenance banner
    toastEl = document.createElement('div');
    toastEl.style.cssText = 'position:fixed;left:50%;bottom:88px;transform:translateX(-50%);padding:6px 14px;border-radius:6px;background:rgba(34,24,10,0.92);border:1px solid rgba(245,158,11,0.6);color:#fde68a;font:500 12px/1.4 system-ui,"PingFang SC",sans-serif;z-index:56;display:none;white-space:nowrap;pointer-events:none;box-shadow:0 4px 12px rgba(0,0,0,0.35)';
    uiRoot.appendChild(toastEl);

    // Bottom driving telemetry & control bar
    hudEl = document.createElement('div');
    hudEl.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);display:none;align-items:center;gap:8px;padding:7px 12px;border-radius:8px;background:rgba(11,16,24,0.88);border:1px solid rgba(148,163,184,0.28);color:#f8fafc;font:12px/1.2 system-ui,"PingFang SC",sans-serif;z-index:56;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,0.4)';

    const btnCss = 'padding:5px 9px;border-radius:5px;border:1px solid rgba(148,163,184,0.32);background:rgba(30,41,59,0.9);color:#e2e8f0;font:500 12px/1 system-ui,"PingFang SC",sans-serif;cursor:pointer';

    const speedWrap = document.createElement('div');
    speedWrap.style.cssText = 'display:flex;align-items:baseline;gap:4px;padding-right:8px;border-right:1px solid rgba(148,163,184,0.22)';
    speedValEl = document.createElement('span');
    speedValEl.style.cssText = 'font:700 20px/1 ui-monospace,SFMono-Regular,monospace;font-variant-numeric:tabular-nums;min-width:34px;text-align:right;color:#f8fafc';
    speedValEl.textContent = '0';
    const unitEl = document.createElement('span');
    unitEl.style.cssText = 'font-size:11px;color:#94a3b8';
    unitEl.textContent = 'km/h';
    gearValEl = document.createElement('span');
    gearValEl.style.cssText = 'margin-left:4px;padding:2px 6px;border-radius:4px;background:#1e293b;border:1px solid #38bdf8;font:700 12px/1 ui-monospace,monospace;color:#38bdf8';
    gearValEl.textContent = 'D';
    speedWrap.append(speedValEl, unitEl, gearValEl);

    camBtnEl = document.createElement('button');
    camBtnEl.type = 'button';
    camBtnEl.style.cssText = btnCss;
    camBtnEl.addEventListener('click', () => toggleCameraMode());

    lightBtnEl = document.createElement('button');
    lightBtnEl.type = 'button';
    lightBtnEl.style.cssText = btnCss;
    lightBtnEl.addEventListener('click', () => { manualLights = true; lightsOn = !lightsOn; refreshUI(); });

    const hornBtn = document.createElement('button');
    hornBtn.type = 'button';
    hornBtn.style.cssText = btnCss;
    hornBtn.textContent = S('鸣笛 [H]', 'Horn [H]', 'クラクション [H]');
    hornBtn.addEventListener('click', () => audio.playHorn());

    muteBtnEl = document.createElement('button');
    muteBtnEl.type = 'button';
    muteBtnEl.style.cssText = btnCss;
    muteBtnEl.addEventListener('click', () => {
      audio.setMuted(!audio.muted);
      if (!audio.muted && isDriving) audio.startEngine();
      refreshUI();
    });

    const parkBtn = document.createElement('button');
    parkBtn.type = 'button';
    parkBtn.style.cssText = btnCss;
    parkBtn.textContent = S('回停车场 [R]', 'Return Lot [R]', '駐車場へ [R]');
    parkBtn.addEventListener('click', () => {
      towCarToParking(S('已将车辆移回最近停车场', 'Vehicle returned to nearest parking lot', '最寄りの駐車場へ戻しました'));
    });

    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.style.cssText = btnCss + ';background:rgba(127,29,29,0.85);border-color:rgba(248,113,113,0.45);color:#fee2e2';
    exitBtn.textContent = S('下车 [E]', 'Exit [E]', '降車 [E]');
    exitBtn.addEventListener('click', () => exitCar());

    swapBtnEl = document.createElement('button');
    swapBtnEl.type = 'button';
    swapBtnEl.style.cssText = btnCss;
    swapBtnEl.addEventListener('click', () => openPicker());

    picker = createVehiclePicker(uiRoot, {
      onPick: (v, color) => { if (isDriving) changeVehicle(v.id, color); else if (canEnter()) enterCar(nearestCand, v.id, color); },
      onClose: () => ctx.player.keys.clear(),
    });

    hudEl.append(speedWrap, swapBtnEl, camBtnEl, lightBtnEl, hornBtn, muteBtnEl, parkBtn, exitBtn);
    uiRoot.appendChild(hudEl);
  }

  const canEnter = () => nearestCand && nearestCand.dist <= (nearestCand.source === 'garage' ? GARAGE_ENTER_DIST : ENTER_DIST);
  function openPicker() {
    if (picker?.isOpen) { picker.hide(); return; }
    if (isDriving && Math.abs(speed) > 1) { notice(S('停车后才能换车', 'Stop first to change vehicle', '停車してから替えてください')); return; }
    if (isDriving || canEnter()) picker?.show(isDriving ? carKind : nearestCand.vehicle || nearestCand.model || nearestCand.kindName);
  }

  function refreshUI() {
    if (!uiRoot) return;
    hudEl.style.display = isDriving ? 'flex' : 'none';
    if (isDriving) {
      speedValEl.textContent = String(Math.round(Math.abs(speed) * 3.6));
      const g = speed < -0.15 ? 'R' : Math.abs(speed) < 0.15 ? 'P' : 'D';
      gearValEl.textContent = g;
      gearValEl.style.color = g === 'R' ? '#fbbf24' : '#38bdf8';
      gearValEl.style.borderColor = g === 'R' ? '#f59e0b' : '#38bdf8';
      swapBtnEl.textContent = S(`${spec.name()} · 换车 [N]`, `${spec.name()} · change [N]`, `${spec.name()}・替える [N]`);
      camBtnEl.textContent = cameraMode === 'first'
        ? S('第一人称 [C]', '1st Person [C]', '一人称 [C]')
        : S('第三人称 [C]', '3rd Person [C]', '三人称 [C]');
      lightBtnEl.textContent = lightsOn
        ? S('车灯:开 [B]', 'Lights:On [B]', 'ライト:ON [B]')
        : S('车灯:关 [B]', 'Lights:Off [B]', 'ライト:OFF [B]');
      muteBtnEl.textContent = audio.muted ? S('静音', 'Muted', '消音') : S('音效', 'Audio', '音声');
    }

    // Enter-car prompt
    let pText = '';
    if (!isDriving && ctx.player?.enabled && nearestCand && nearestCand.dist <= (nearestCand.source === 'garage' ? GARAGE_ENTER_DIST : ENTER_DIST)) {
      const kLbl = kindLabel(nearestCand);
      const lot = typeof nearestCand.siteName === 'string' ? nearestCand.siteName : nameOf(nearestCand.siteName);
      pText = nearestCand.source === 'garage'
        ? S(`[E] 从${lot}取车驾驶`, `[E] Take car from ${lot}`, `[E] ${lot}から出庫して運転`)
        : nearestCand.source === 'own'
          ? S(`[E] 继续驾驶这辆${kLbl}`, `[E] Drive this ${kLbl}`, `[E] この${kLbl}を運転`)
          : S(`[E] 驾驶这辆${kLbl}（${lot}）`, `[E] Drive ${kLbl} (${lot})`, `[E] この${kLbl}を運転（${lot}）`);
    }
    if (pText) pText += S('　[N] 选别的车', '　[N] Choose another', '　[N] ほかの車');
    if (pText !== lastPromptText) {
      lastPromptText = pText;
      promptEl.textContent = pText;
      promptEl.style.display = pText ? 'block' : 'none';
    }

    // Traffic-Police / Road-Maintenance anti-gridlock notice
    let tText = '';
    if (towCountdown > 0) {
      const sec = Math.ceil(towCountdown);
      tText = isLarge(spec) ? S(`道路清障提示：车辆违停在行车道，${sec} 秒后拖走`, `Road Clearance: vehicle on carriageway — towed away in ${sec}s`, `レッカー警告：車道駐車を検知、${sec}秒後に撤去します`) : S(
        `道路清障提示：车辆违停在行车道，${sec} 秒后自动移回最近停车场（防止拥堵）`,
        `Road Clearance: vehicle on carriageway — towing to parking lot in ${sec}s`,
        `レッカー警告：車道駐車を検知、${sec}秒後に最寄りの駐車場へ移動します`
      );
    } else if (isDriving && idleOnRoadT >= IDLE_WARN_T) {
      const left = Math.max(1, Math.ceil(IDLE_TOW_T - idleOnRoadT));
      tText = S(
        `交警提示：请勿在行车道长时间停车以免拥堵（${left} 秒后将引导回停车场）`,
        `Traffic Police: do not block carriageway (${left}s before relocation)`,
        `交通整理：車道での長時間停車はご遠慮ください（${left}秒後に移動）`
      );
    } else if (policeNoticeT > 0 && policeNoticeText) {
      tText = policeNoticeText;
    }
    if (tText !== lastToastText) {
      lastToastText = tText;
      toastEl.textContent = tText;
      toastEl.style.display = tText ? 'block' : 'none';
    }
  }

  // ---- Keyboard Bindings ----
  if (typeof window !== 'undefined') {
    const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
    window.addEventListener('keydown', (e) => {
      if (typing(e) || e.metaKey || e.repeat) return;
      if (!ctx.player?.enabled) return;
      const c = e.code;
      if (c === 'KeyE') {
        if (isDriving) {
          e.preventDefault();
          e.stopImmediatePropagation();
          exitCar();
        } else if (nearestCand && nearestCand.dist <= (nearestCand.source === 'garage' ? GARAGE_ENTER_DIST : ENTER_DIST)
          && !ctx.doorInteraction?.reachAt?.(ctx.player.position.x, ctx.player.position.z)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          enterCar(nearestCand);
        }
      } else if (c === 'KeyN') {
        if (isDriving || canEnter()) { e.preventDefault(); openPicker(); }
      } else if (isDriving) {
        if (c === 'KeyC' || c === 'KeyG') {
          e.preventDefault();
          toggleCameraMode();
        } else if (c === 'KeyB') {
          manualLights = true;
          lightsOn = !lightsOn;
          refreshUI();
        } else if (c === 'KeyH') {
          audio.playHorn();
        } else if (c === 'KeyR') {
          towCarToParking(S('已将车辆移回最近停车场', 'Vehicle returned to nearest parking lot', '最寄りの駐車場へ戻しました'));
        }
      }
    });
  }

  // ---- Time of Day Sync ----
  ctx.onTimeChange((c) => {
    nightFactor = c.nightFactor;
    if (!manualLights) lightsOn = nightFactor > 0.3;
  });

  // ---- Per-Frame Update ----
  ctx.onUpdate((dt, elapsed) => {
    dt = Math.min(Math.max(dt, 0), 0.1);

    if (policeNoticeT > 0) {
      policeNoticeT = Math.max(0, policeNoticeT - dt);
    }

    if (isDriving) {
      if (!ctx.player?.enabled) { exitCar(true); return; }
      stepPhysics(dt, elapsed);
      updateDrivingCamera(dt);
      refreshUI();
      return;
    }

    // Abandoned car on carriageway -> Road-Maintenance tow countdown (B9)
    if (carActive && towCountdown > 0) {
      towCountdown -= dt;
      updateCarTransform(dt, elapsed);
      syncObstacle();
      if (towCountdown <= 0) {
        towCarToParking();
      }
    } else if (carActive) {
      // Auto-release parked car back to bay pool if player moves far away (keeps overview at 0 extra draw calls)
      const px = ctx.player?.position ? ctx.player.position.x : 0;
      const pz = ctx.player?.position ? ctx.player.position.z : 0;
      if (!ctx.player?.enabled || Math.hypot(carX - px, carZ - pz) > FAR_RELEASE_DIST) {
        releaseClaimedCar();
        carActive = false;
        car.root.visible = false;
        syncObstacle();
      } else {
        updateCarTransform(dt, elapsed);
      }
    }

    // Walking mode: scan nearby parked cars in roadside lots
    const canBoard = ctx.player?.enabled && !ctx.transitRide?.isRiding && !ctx.interior?.isInside && !ctx.openInterior?.isInside;
    if (canBoard) {
      const px = ctx.player.position.x, py = ctx.player.position.y, pz = ctx.player.position.z;
      nearestCand = findNearestCandidate(px, py, pz);
      // A door in reach owns E: no car prompt or highlight (doorInteraction.reachAt is fresh, no cache)
      if (nearestCand && ctx.doorInteraction?.reachAt?.(px, pz)) nearestCand = null;
      if (nearestCand && nearestCand.source !== 'garage') {
        highlightRing.position.set(nearestCand.x, (nearestCand.y ?? 0.21) + 0.05, nearestCand.z);
        highlightRing.visible = true;
      } else {
        highlightRing.visible = false;
      }
    } else {
      nearestCand = null;
      highlightRing.visible = false;
    }
    refreshUI();
  });

  // ---- Public API on ctx.driving ----
  const api = {
    get isDriving() { return isDriving; },
    get cameraMode() { return cameraMode; },
    get obstacle() { return obstacle; },
    enterNearest() {
      if (!ctx.player?.enabled) return false;
      const px = ctx.player.position.x, py = ctx.player.position.y, pz = ctx.player.position.z;
      const cand = findNearestCandidate(px, py, pz);
      return cand ? enterCar(cand) : false;
    },
    enterCar,
    changeVehicle,
    vehicles: DRIVE_VEHICLES.map((v) => v.id),
    exit: () => exitCar(false),
    onPlayerLeave,
    setCameraMode,
    toggleCameraMode,
    towToParking: () => towCarToParking(),
    state() {
      return {
        isDriving,
        carActive,
        cameraMode,
        x: +carX.toFixed(2),
        y: +carY.toFixed(2),
        z: +carZ.toFixed(2),
        heading: +carHeading.toFixed(3),
        speed: +speed.toFixed(2),
        kmh: Math.round(Math.abs(speed) * 3.6),
        steer: +steer.toFixed(3),
        kind: carKind,
        lightsOn,
        drivingSide,
        driverSign: car.driverSign,
        towCountdown: +towCountdown.toFixed(1),
        idleOnRoadT: +idleOnRoadT.toFixed(1),
        towCount,
        warningCount,
        obstacleActive: obstacle.active,
      };
    },
    _car: car,
    /** test hook: put the driven vehicle somewhere */
    _place(x, z, heading) { carX = x; carZ = z; carY = sampleGroundY(x, z, 0.5); carHeading = heading; speed = steer = 0; snapCam = true; updateCarTransform(0, 0); syncObstacle(); },
  };
  ctx.driving = api;
  return api;
}
