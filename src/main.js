// =====================================================================
//  MicroTown entry: renderer, camera, sky & lighting, day/night, and the
//  module pipeline. Each city system is an independent module with
//  signature   export function buildX(ctx) { ... }   (see AGENTS.md).
// =====================================================================
import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { createContactAO } from './world/contactAO.js';
import { CityAA, createCitySky, lightCity } from './world/cityLighting.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getPlan, terrainHeight } from './plan/cityPlan.js';
import { createSignals } from './core/signals.js';
import { createRoadQuery } from './plan/roadQuery.js';
import { createLOD } from './core/lod.js';
import { createQuality } from './core/quality.js';
import { splitLarge } from './core/splitTiles.js';
import { createSpatial } from './core/spatial.js';
import { getRegion } from './core/region.js';

import { buildTerrain } from './world/terrain.js';
import { buildWater } from './world/water.js';
import { buildParks } from './world/parks.js';
import { buildRoads } from './roads/roads.js';
import { buildBridges } from './roads/bridges.js';
import { buildRailway } from './roads/transit/index.js';
import { buildTransitRide } from './roads/transit/ride.js';
import { buildBuildings } from './buildings/buildings.js';
import { buildLandmarks } from './buildings/landmarks.js';
import { buildStreetProps } from './props/streetProps.js';
import { buildSignage } from './signage/signage.js';
import { buildTraffic } from './traffic/traffic.js';
import { buildParkedVehicles } from './traffic/parkedVehicles.js';
import { buildDriving } from './traffic/driving.js';
import { buildBusRide } from './traffic/busRide.js';
import { createLoading, warmUp } from './ui/loading.js';
import { buildHUD } from './ui/hud.js';
import { buildMinimap } from './ui/minimap.js';
import { buildPlayer } from './player/player.js';
import { createInteriorManager } from './interior/manager.js';
import { buildDoorInteraction } from './interaction/doorInteraction.js';
import { buildDoorIcons } from './ui/doorIcons.js';
import { buildTeleportList } from './ui/teleportList.js';
import { buildCityMap } from './ui/cityMap.js';
import { createMind } from './mind/index.js';
import { createAssets, buildAssets } from './assets/index.js';
import { buildDistrictDetails } from './districts/index.js';
import { buildOpenInteriors } from './interior/open/manager.js';
import { createInteractables } from './interior/interact/interactables.js';
import { buildEntrances } from './buildings/entrances.js';
import { buildFacilities } from './buildings/facilities.js';
import { buildCompounds } from './buildings/compounds.js';
import { buildFrontage } from './buildings/frontage/index.js';
import { buildHollowSamples } from './hollow/index.js';
import { buildUnderground } from './roads/underground/underground.js';
import { buildUndergroundToggle } from './ui/undergroundToggle.js';

const params = new URLSearchParams(location.search);

// ---------- Renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: params.has('shot') });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.info.autoReset = false; // reset once per frame (composer issues several renders)
renderer.toneMappingExposure = 0.9;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb8d0e6, 2200, 9500);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1, 20000);
camera.position.set(900, 750, 1300);

const controls = new MapControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 30;
controls.maxDistance = 5000;
controls.screenSpacePanning = false;

// ---------- Post-processing: bloom (night glow of windows, neon, LED screens) ----------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const ao = createContactAO(composer, camera);
composer.addPass(ao);
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.6, 0.35, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const cityAA = new CityAA();
composer.addPass(cityAA);


// ---------- Sky & lights ----------
const sky = createCitySky(scene.fog);
scene.add(sky);

// Horizon disk: sits below the river bed (hidden under the city), extends past the
// terrain edge so the far distance always dissolves into fog instead of showing sky below.
const horizon = new THREE.Mesh(new THREE.CircleGeometry(19000, 48).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x596e74 }));
horizon.position.y = -8; horizon.matrixAutoUpdate = false; horizon.updateMatrix();
scene.add(horizon);

const hemi = new THREE.HemisphereLight(0xdfefff, 0x5a6248, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sc = sun.shadow.camera;
sc.left = -700; sc.right = 700; sc.top = 700; sc.bottom = -700; sc.near = 10; sc.far = 4000;
sun.shadow.bias = -0.000045;
sun.shadow.normalBias = 0.25;
scene.add(sun, sun.target);

// ---------- Context shared with all modules ----------
const plan = getPlan();
const updaters = [];
const timeListeners = [];
const layers = new Map();

const ctx = {
  THREE, scene, camera, renderer, controls, plan, terrainHeight,
  /** region settings: lang (zh-CN|en|ja|zh-en) and drivingSide (right|left); see src/core/region.js */
  region: getRegion(),
  /** shared traffic-signal timing (src/core/signals.js); ctx.signals.time = sim seconds */
  signals: createSignals(plan),
  /** road surface / carriageway / lane queries (src/plan/roadQuery.js, AGENTS.md "道路数据 v2"); drivingSide is read lazily from the region */
  roadQuery: createRoadQuery(plan, { terrainHeight, drivingSide: () => getRegion().drivingSide }),
  /** distance LOD manager (src/core/lod.js): ctx.lod.register(obj, {far, near}) */
  lod: createLOD(camera),
  /** registry of generic building masses, filled by buildings.js (see AGENTS.md) */
  buildingRegistry: [],
  /** The HUD's bloom preference is independent of city AO and antialiasing. */
  postfx: { bloom, enabled: !params.has('nobloom') },
  sun, hemi,
  /** 0..24 hours */
  time: params.has('t') ? parseFloat(params.get('t')) : 10,
  /** 0 = full day, 1 = full night (smooth) */
  nightFactor: 0,
  timeSpeed: 0.02, // game hours per real second (HUD may change; 0 = paused)
  /** register per-frame callback (dt seconds, elapsed seconds) */
  onUpdate(fn) { updaters.push(fn); },
  /** register callback(ctx) fired whenever time/nightFactor changes */
  onTimeChange(fn) { timeListeners.push(fn); fn(ctx); },
  /** register a toggleable layer (Object3D) for the HUD */
  addLayer(name, obj, visible = true) { obj.name = name; obj.visible = visible; scene.add(obj); layers.set(name, obj); return obj; },
  layers,
  /** smoothly fly the camera to look at (x,z) */
  focusOn(x, z, dist = 400) {
    const off = camera.position.clone().sub(controls.target).setLength(dist);
    controls.target.set(x, 0, z);
    camera.position.set(x + off.x, Math.max(60, off.y), z + off.z);
  },
  setTime(h) { ctx.time = ((h % 24) + 24) % 24; applyTime(); },
};
ctx.spatial = createSpatial(ctx);
/** picture quality: automatic or fixed (src/core/quality.js) */
ctx.quality = createQuality(ctx, { composer, bloom, params });
window.__city = ctx; // debug handle
// Install capture before city input handlers so a dimension owns its controls.
ctx.mind = createMind(ctx);

// ---------- Day / night ----------
const sunDir = new THREE.Vector3();
let sunUp = true, wasUp = true;
function applyTime() {
  const t = ctx.time;
  // sun elevation: rises 6h, sets 18h
  const ang = ((t - 6) / 12) * Math.PI; // 0 at sunrise, PI at sunset
  const elev = Math.sin(ang);
  const azim = ang;
  sunDir.set(Math.cos(azim) * 0.8, Math.max(-0.3, elev * 0.72), -0.45 + Math.sin(azim) * 0.1).normalize();
  lightCity(ctx, sky, sunDir, elev);
  // No sunlight at night -> skip the shadow pass entirely (saves ~250 draw calls).
  // Toggling autoUpdate (not castShadow) avoids recompiling every material at dusk.
  sunUp = ctx.nightFactor < 0.98;
  if (sunUp !== wasUp) { wasUp = sunUp; renderer.shadowMap.autoUpdate = sunUp; renderer.shadowMap.needsUpdate = true; }
  for (const fn of timeListeners) fn(ctx);
}

function updateSunFollow() {
  // keep the shadow frustum centred on what the camera looks at
  const tg = controls.target;
  sun.target.position.copy(tg);
  sun.position.copy(tg).addScaledVector(sunDir, 2000);
  const dist = camera.position.distanceTo(tg);
  // Pull haze back for the aerial map. Underground mode temporarily disables fog.
  if (sky.visible) {
    const offset = Math.max(0, dist - 650);
    scene.fog.near = 145 + 0.94 * offset;
    scene.fog.far = 2750 + 1.32 * offset;
  }
  const ext = THREE.MathUtils.clamp(dist * 0.88, 155, 1400);
  // Scale the receiver offset with the world-space shadow texel footprint.
  sun.shadow.normalBias = THREE.MathUtils.clamp(1.6 * ext / sun.shadow.mapSize.x, 0.09, 1.25);
  if (Math.abs(sc.right - ext) > 20) {
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix();
  }
}

// ---------- Build pipeline ----------
const pipeline = [
  ['terrain', buildTerrain], ['water', buildWater], ['parks', buildParks],
  ['roads', buildRoads], ['bridges', buildBridges], ['railway', buildRailway],
  ['buildings', buildBuildings], ['compounds', buildCompounds], ['landmarks', buildLandmarks], ['entrances', buildEntrances], ['facilities', buildFacilities],
  ['streetProps', buildStreetProps], ['frontage', buildFrontage], ['signage', buildSignage],
  ['assetColliders', (c) => c.assets.flushColliders()],   // trunks / furniture registered so far: traffic, hollow and districts must see them
  ['traffic', buildTraffic],
  ['hollow', buildHollowSamples],
  ['districts', buildDistrictDetails],   // per-district refinement (src/districts/<key>.js, DISTRICTS.md); after hollow: avoids walk-in buildings
  ['parkedVehicles', buildParkedVehicles],   // draws everything registered through parkedVehicles(ctx).add
  ['assets', buildAssets],   // draws everything registered through ctx.assets.add (src/assets/README.md)
  ['hud', buildHUD], ['minimap', buildMinimap], ['underground', buildUnderground], ['undergroundToggle', buildUndergroundToggle], ['player', buildPlayer], ['transitRide', buildTransitRide], ['busRide', buildBusRide], ['driving', buildDriving], ['interior', async (c) => { createInteriorManager(c); }], ['interactables', async (c) => { const I = createInteractables(c, c.interior.scene); c.onUpdate((dt) => I.update(dt)); }], ['openInterior', buildOpenInteriors], ['doorInteraction', buildDoorInteraction], ['doorIcons', buildDoorIcons], ['teleportList', buildTeleportList], ['cityMap', buildCityMap],
  ['splitTiles', splitLarge],   // last: cuts city-wide merged meshes into tiles the camera can cull
  ['mind', ctx.mind.install],
];
ctx.assets = createAssets(ctx);
const buildReport = [];
async function build() {
  const loading = createLoading(pipeline.map((p) => p[0]));
  for (const [name, fn] of pipeline) {
    await loading.begin(name);
    const t0 = performance.now();
    try { await fn(ctx); buildReport.push([name, 'ok', +(performance.now() - t0).toFixed(0)]); }
    catch (e) { console.error(`[build:${name}]`, e); buildReport.push([name, 'ERROR ' + e.message, 0]); }
    loading.end(name);
  }
  console.table(buildReport);
  window.__buildReport = buildReport;
  applyTime();
  ctx.lod.update();
  // headless tools (?shot) skip the preparation: they look at one place only
  if (!params.has('shot') && !params.has('nowarm')) {
    const useComposer = updateCityEffects();
    await warmUp(ctx, loading, {
      render: () => useComposer ? composer.render(0) : renderer.render(scene, camera),
      target: () => useComposer ? composer.readBuffer : null,
    });
  }
  loading.close(); clock.getDelta();
  window.__ready = true;
}

// ---------- Camera presets via URL (?cam=x,y,z,tx,tz) ----------
if (params.has('cam')) {
  const [x, y, z, tx, tz] = params.get('cam').split(',').map(Number);
  camera.position.set(x, y, z); controls.target.set(tx || 0, 0, tz || 0);
}

// ---------- Loop ----------
const clock = new THREE.Clock();
let elapsed = 0;
// Debug/inspection: advance the simulation by n fixed steps without rendering, so headless
// inspection (scripts/inspect.mjs) moves the player and traffic at true speed even at very low fps.
ctx.debugStep = (dt = 1 / 30, n = 1) => {
  if (ctx.mind.active) {
    for (let k = 0; k < n; k++) ctx.mind.step(dt);
    return;
  }
  for (let k = 0; k < n; k++) {
    elapsed += dt; ctx.signals.time += dt;
    for (const fn of updaters) { try { fn(dt, elapsed); } catch (e) { console.error(e); } }
  }
  controls.update(); updateSunFollow(); ctx.lod.aim(); ctx.lod.update();
};
function updateCityEffects() {
  ctx.quality.frame(performance.now(), sunUp);
  bloom.enabled = bloom.enabled && ctx.postfx.enabled;
  cityAA.enabled = ctx.quality.step >= 2;
  ao.enabled = cityAA.enabled && sky.visible && !params.has('noao') &&
    camera.position.distanceToSquared(controls.target) < 1500 ** 2;
  return bloom.enabled || cityAA.enabled;
}

function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (ctx.mind.active) {
    renderer.info.reset();
    ctx.mind.step(dt);
    ctx.mind.render();
    requestAnimationFrame(frame);
    return;
  }
  elapsed += dt;
  if (ctx.timeSpeed > 0 && window.__ready) { ctx.time = (ctx.time + dt * ctx.timeSpeed) % 24; applyTime(); }
  renderer.info.reset();
  ctx.signals.time += dt;
  controls.update();
  updateSunFollow();
  ctx.lod.tick();
  for (const fn of updaters) { try { fn(dt, elapsed); } catch (e) { console.error(e); } }
  const useComposer = updateCityEffects();
  // Inside a room the interior manager renders its own scene and the city is skipped.
  if (ctx.interior?.render(dt)) { /* handled */ }
  else if (useComposer) composer.render(dt); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloom.resolution.set(window.innerWidth / 2, window.innerHeight / 2);
});

applyTime();
build().then(() => requestAnimationFrame(frame));
