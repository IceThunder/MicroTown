// Landmark buildings (civic, transport, education, commerce, religion, sports).
// Geometry is written into per-chunk merged buckets by material (see landmarks/kit.js);
// cars / vehicles are InstancedMeshes, trees / benches / garden lamps come from ctx.assets. Per chunk: masses always visible,
// small detail / vehicles use ctx.lod, neon / LED / light pools respond to night.
import * as THREE from 'three';
import { LANDMARK_USES } from '../plan/cityPlan.js';
import { mulberry32, hash2 } from '../core/rng.js';
import { Kit } from './landmarks/kit.js';
import { makeMaterials, makeInstGeos, buildSignAtlas } from './landmarks/assets.js';
import { makeGlowMaterial, makeNeonMaterial, setNeon, makeLedMaterial } from './landmarks/fx.js';
import { pair } from '../core/i18n.js';
import * as StationHub from './landmarks/stationHub.js';
import * as Civic from './landmarks/civic.js';
import * as Education from './landmarks/education.js';
import * as Commerce from './landmarks/commerce.js';
import * as Religion from './landmarks/religion.js';
import * as Recreation from './landmarks/recreation.js';
import * as TR from './landmarks/transit.js';
import { hollowPublicLots } from '../hollow/lots.js';

const BUILDERS = {
  trainStation: StationHub.trainStation, cityHall: Civic.cityHall, government: Civic.government, policeHQ: Civic.policeHQ,
  policeBox: Civic.policeBox, fireStation: Civic.fireStation, hospital: Civic.hospital,
  schoolElementary: Education.school, schoolJunior: Education.school, schoolHigh: Education.school,
  university: Education.university, library: Education.library, museum: Education.museum, postOffice: Civic.postOffice, bank: Commerce.bank,
  shoppingMall: Commerce.shoppingMall, departmentStore: Commerce.departmentStore, supermarket: Commerce.supermarket,
  convenienceStore: Commerce.convenienceStore, parkingGarage: Commerce.parkingGarage, parkingLot: Commerce.parkingLot,
  shrine: Religion.shrine, temple: Religion.temple, stadium: Recreation.stadium,
  transitStation: TR.transitStation, parkHouse: Recreation.parkHouse, communityHall: Civic.communityHall,
};
const FRONT_ROT = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const LOD_SMALL = 1000, LOD_VEHICLE = 1200, LOD_POOL = 1500;

// [kind, leaf tint] for trees without a colour of their own
const GREEN_TREES = [['broadA', 0x6f9f45], ['broadA', 0x5c8f3e], ['broadB', 0x639444], ['maple', 0x7ba044], ['broadA', 0x86a648]];
const CROWN = { broadA: 0.38, broadB: 0.49, maple: 0.5, birch: 0.29, pineA: 0.33, pineB: 0.37 };   // crown half width / height

/** one tree requested by a landmark -> shared model. Colour: yellow = ginkgo, pink = cherry, dark = temple conifers.
 *  walls = world boxes of the landmark's buildings: no trunk inside one, and near one the tree gets narrower / lower. */
function assetTree(assets, t, walls) {
  let dist = Infinity;
  for (const b of walls) dist = Math.min(dist, Math.hypot(Math.max(b.minX - t.x, 0, t.x - b.maxX), Math.max(b.minZ - t.z, 0, t.z - b.maxZ)));
  if (dist < 0.3) return 0;
  const n = hash2(Math.round(t.x * 2), Math.round(t.z * 2));
  let kind, tint = t.hex;
  if (tint == null) [kind, tint] = GREEN_TREES[Math.floor(n * GREEN_TREES.length)];
  else {
    const r = tint >> 16, g = (tint >> 8) & 255, b = tint & 255;
    if (r > 0xb0 && g > 0x90 && b < 0x80) kind = 'birch';
    else if (r > 0xc0 && b > 0x80 && g < r) kind = 'broadB';
    else if (g < 0x70) kind = n < 0.5 ? 'pineA' : 'pineB';
    else kind = GREEN_TREES[Math.floor(n * GREEN_TREES.length)][0];
  }
  let h = Math.min(7.5, Math.max(4, t.h));
  if (CROWN[kind] * h > dist + 0.5) {
    if (kind !== 'pineA' && kind !== 'pineB') kind = 'birch';
    h = Math.min(h, Math.max(4, (dist + 0.5) / CROWN[kind]));
  }
  assets.add(kind, t.x, t.y, t.z, { ry: t.ry, h, tint });
  return 1;
}

export function getLandmarkList(plan) {
  return plan.landmarks.map(l => ({ id: l.id, type: l.type, name: l.name, names: l.names, x: l.x, z: l.z }));
}

/** group items by their chunk key (kit entries carry `key`) */
function byKey(list) {
  const m = new Map();
  for (const it of list) { let a = m.get(it.key); if (!a) m.set(it.key, a = []); a.push(it); }
  return m;
}

/** drop boxes contained in others, round to cm, cap count */
function mergeBoxes(list) {
  const r = v => Math.round(v * 100) / 100;
  const L = list.map(b => ({ minX: r(b.minX), maxX: r(b.maxX), minZ: r(b.minZ), maxZ: r(b.maxZ), y0: 0, y1: r(b.y1), role: 'main' }));
  L.sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ));
  const out = [];
  for (const b of L) {
    if (out.some(o => b.minX >= o.minX - 0.05 && b.maxX <= o.maxX + 0.05 && b.minZ >= o.minZ - 0.05 && b.maxZ <= o.maxZ + 0.05 && b.y1 <= o.y1 + 0.05)) continue;
    out.push(b);
  }
  return out.slice(0, 90);
}

/** stadium stand ring (elliptical, outer 45x36 m in local frame) as axis-aligned slices */
function stadiumStands(kit) {
  const a = 45, b = 36, ia = 37, ib = 28, step = 3, out = [];
  for (let x = -a; x < a; x += step) {
    const xm = Math.min(Math.abs(x), Math.abs(x + step)), xM = Math.max(Math.abs(x), Math.abs(x + step));
    const zo = b * Math.sqrt(Math.max(0, 1 - (xm / a) ** 2));
    const zi = xM >= ia ? 0 : ib * Math.sqrt(1 - (xM / ia) ** 2);
    for (const s of [-1, 1]) {
      const p = kit.W(x, s * zi), q = kit.W(x + step, s * zo);
      out.push({ minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minZ: Math.min(p[1], q[1]), maxZ: Math.max(p[1], q[1]), y0: 0, y1: 5.5, role: 'main' });
    }
  }
  return out;
}

export function buildLandmarks(ctx) {
  const { plan } = ctx;
  const kit = new Kit(mulberry32(777));
  const root = new THREE.Group();
  let treeCount = 0, propCount = 0;
  const HP = hollowPublicLots(plan);   // hollow public buildings (schools, libraries ...): the main mass is drawn as a far proxy only (see below)

  for (const lot of plan.lots) {
    if (!LANDMARK_USES.has(lot.use)) continue;
    const fn = BUILDERS[lot.use];
    if (!fn) continue;
    const lm = plan.landmarks[lot.landmarkId] || {};
    let rot;
    const face = lm.faces || lot.frontage;
    if (face) rot = FRONT_ROT[face] ?? 0;
    else rot = (lot.seed % 4) * Math.PI / 2;
    const swap = Math.abs(Math.sin(rot)) > 0.5;
    const [jp, en] = lm.names ? pair(lm.names) : [lm.name || lot.use, ''];
    const L = {
      type: lot.use, w: swap ? lot.d : lot.w, d: swap ? lot.w : lot.d, jp, en, name: lm.name,
      floors: lot.floors, height: lot.height, seed: lot.seed,
    };
    if (lot.use === 'transitStation') {
      const st = (plan.transit?.stations || []).find(s => s.lotId === lot.id);
      L.mode = st?.mode; L.entrances = st?.entrances || [];
    }
    L.hollow = HP.get(lot.id) || null;
    L.liveParking = lot.use === 'parkingLot' && lot.facilityId != null;   // traffic (src/traffic/parking.js) parks real cars on these bays
    kit.rng = mulberry32(lot.seed ^ 0x9e3779b9);
    kit.setFrame(lot.x, lot.z, rot);
    kit.rec = lot.use === 'parkingLot' ? null : [];
    try { fn(kit, L); } catch (e) { console.error('[landmarks]', lot.use, lot.id, e); }
    // trees / furniture go out now that the buildings are known (a hollow building records no boxes: use its footprint)
    const walls = (kit.rec || []).filter(b => b.y1 > 3.5);
    if (L.hollow) {
      const { zc, cfg } = L.hollow, p = kit.W(-cfg.W / 2, zc - cfg.D / 2), q = kit.W(cfg.W / 2, zc + cfg.D / 2);
      walls.push({ minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minZ: Math.min(p[1], q[1]), maxZ: Math.max(p[1], q[1]) });
    }
    for (const t of kit.trees) treeCount += assetTree(ctx.assets, t, walls);
    for (const p of kit.props) ctx.assets.add(p.kind, p.x, p.y, p.z, { ry: p.ry, h: p.h, s: p.s });
    propCount += kit.props.length;
    kit.trees.length = kit.props.length = 0;
    if (kit.rec) {
      if (lot.use === 'stadium') kit.rec = kit.rec.filter(b => b.y1 - b.y0 > 6 || b.maxX - b.minX > 30).concat(stadiumStands(kit));
      const boxes = mergeBoxes(kit.rec);
      if (boxes.length) {
        ctx.buildingRegistry.push({
          lotId: lot.id, use: lot.use, zone: plan.blocks[lot.blockId].zone, front: face || 'south', shopfront: false,
          roofY: Math.max(...boxes.map(b => b.y1)), supertall: 0, boxes,
        });
      } else console.info('[landmarks] no collision boxes for', lot.use, lot.id);
    }
    kit.rec = null;
  }

  const mats = makeMaterials();
  ctx.landmarkMats = mats;   // the hollow public shells (src/hollow/city/public.js) use the same facade materials as the far proxies
  mats.sign.map = mats.sign.emissiveMap = buildSignAtlas(kit.signList);
  const neon = makeNeonMaterial();
  const led = makeLedMaterial();
  const glow = makeGlowMaterial();
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  const geoOf = new Map();   // 'chunkKey|bucket' -> geometry (far-proxy ranges of hollow buildings are hidden in place)
  const addMesh = (geo, mat, lodFar = 0, gk = null) => {
    if (gk) geoOf.set(gk, geo);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = mat !== neon && mat !== led; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    root.add(m);
    if (lodFar) ctx.lod.register(m, { far: lodFar });
  };
  const g = kit.global;
  if (g.solid.p.length) addMesh(g.solid.geometry(), mats.solid, 0, 'g|solid');
  for (const kd of ['A', 'B', 'C', 'H']) if (g[kd].p.length) addMesh(g[kd].geometry(), mats.facade[kd], 0, 'g|' + kd);
  if (g.sign.p.length) addMesh(g.sign.geometry(), mats.sign, 0, 'g|sign');
  if (g.neon.p.length) addMesh(g.neon.geometry(), neon, 0, 'g|neon');
  if (g.led.p.length) addMesh(g.led.geometry(), led, 0, 'g|led');
  for (const [ck, ch] of kit.chunks) {
    if (ch.small.p.length) addMesh(ch.small.geometry(), mats.solid, LOD_SMALL, ck + '|small');
  }

  // far proxies of hollow public buildings: ctx.hollowProxy.get(tileKey).visible = false zeroes their vertex ranges (the hollow framework does
  // this while the tile's real shells are live, like ctx.hollowPlinth for shops) - no extra meshes / draw calls
  ctx.hollowProxy = new Map();
  for (const [tile, ranges] of kit.proxyRanges) {
    const rs = ranges.map(r => ({ geo: geoOf.get(r.chunk + '|' + r.name), v0: r.v0 * 3, v1: r.v1 * 3, save: null })).filter(r => r.geo);
    let vis = true;
    ctx.hollowProxy.set(tile, {
      get visible() { return vis; },
      set visible(v) {
        if (v === vis) return; vis = v;
        for (const r of rs) {
          const a = r.geo.attributes.position;
          if (!v) { r.save = a.array.slice(r.v0, r.v1); a.array.fill(0, r.v0, r.v1); } else if (r.save) a.array.set(r.save, r.v0);
          a.needsUpdate = true;
        }
      },
    });
  }

  // instanced vehicles, one mesh per chunk and type so LOD can cull them
  const geos = makeInstGeos();
  const col = new THREE.Color();
  const landmarkParkedCars = [];
  for (const key of Object.keys(kit.inst)) {
    for (const items of byKey(kit.inst[key]).values()) {
      const im = new THREE.InstancedMesh(geos[key], mats.inst, items.length);
      items.forEach((it, i) => {
        im.setMatrixAt(i, it.m);
        col.set(it.hex ?? 0xffffff);
        im.setColorAt(i, col);
        if (key === 'car') {
          const e = it.m.elements;
          const hl = Math.hypot(e[8], e[10]) || 1;
          landmarkParkedCars.push({
            im,
            index: i,
            m: it.m.clone(),
            x: e[12],
            y: e[13],
            z: e[14],
            hx: e[8] / hl,
            hz: e[10] / hl,
            color: [col.r, col.g, col.b],
          });
        }
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true; im.receiveShadow = true;
      im.computeBoundingSphere();
      root.add(im);
      ctx.lod.register(im, { far: LOD_VEHICLE, small: true });
    }
  }
  ctx.landmarkParkedCars = landmarkParkedCars;

  // ground light pools (stadium floods, station canopy, shrine/temple lanterns, school masts)
  for (const items of byKey(kit.pools).values()) {
    const im = new THREE.InstancedMesh(poolGeo, glow, items.length);
    const o = new THREE.Object3D();
    items.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z); o.scale.set(p.r * 2, 1, p.r * 2); o.updateMatrix();
      im.setMatrixAt(i, o.matrix); im.setColorAt(i, col.set(p.hex));
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.renderOrder = 5;
    im.computeBoundingSphere();
    root.add(im);
    ctx.lod.register(im, { far: LOD_POOL, small: true });
  }

  ctx.addLayer('landmarks', root);
  ctx.onUpdate((dt, el) => { led.uniforms.uTime.value = el; });
  ctx.onTimeChange(c => {
    const nf = c.nightFactor;
    for (const k of ['A', 'B', 'C']) mats.facade[k].emissiveIntensity = nf * 1.1;
    mats.facade.H.emissiveIntensity = 0.3 + nf * 1.2; // civic offices: partly lit even by day
    mats.sign.emissiveIntensity = nf * 1.6;
    setNeon(neon, nf);
    led.uniforms.uNight.value = nf;
    glow.opacity = 0.95 * nf;
  });
  console.info('[landmarks] built', plan.landmarks.length, 'landmarks; signs:', kit.signList.length,
    'cars', kit.inst.car.length, 'trees', treeCount, 'props', propCount, 'pools', kit.pools.length);
}
