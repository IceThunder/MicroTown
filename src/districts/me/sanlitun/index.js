// 三里屯 (showcase district inside ME), after the real 太古里: west mall, south zone, north zone and the 3.3 quarter.
// Layout: layout.js. Far layer 'sanlitun' (masses, always drawn, 5 meshes + night light pools), near layer 'sanlitunDetail' (fittings, furniture,
// signs, water; LOD 500 m, 5 meshes in two halves, one per compound, that are culled and switched on their own; the light pools are in the far layer so night does not change at the switch). Own seeded RNG; explicit colliders; all emissive scales with nightFactor.
import * as THREE from 'three';
import { mulberry32 } from '../../../core/rng.js';
import { getColliders } from '../../../core/colliders.js';
import { makeGlowMaterial } from '../../../buildings/landmarks/fx.js';
import { BLOCKS, PIECES, CROSSINGS, CROSS_STREET, DECKS, ENTRANCE, GROUND } from './layout.js';
import { Geo, C } from './geo.js';
import { makeSignAtlas } from './signs.js';
import { buildPavilions } from './facades.js';
import { buildDecks } from './decks.js';
import { buildLandmarks } from './landmarks.js';
import { buildPlaza, makeSettTexture } from './plaza.js';
import { buildEmerald } from './emerald.js';
import { buildTower } from './corner.js';
import { buildChevron } from './chevron.js';
import { buildRooftop } from './rooftop.js';
import { buildSlab } from './slab.js';
import { buildMall } from './mall.js';
import { buildHub } from './hub.js';
import { buildPortals, portalWells } from './portals.js';
import { buildTotems } from './wayfinding.js';

export function buildSanlitun(kit) {
  const t0 = performance.now(), { ctx, plan } = kit;
  const blocks = Object.keys(BLOCKS).map(Number);
  const colliders = [], assets = [];
  const K = {
    ctx, plan, blocks, rng: mulberry32(0x3a11f00d),
    // far layer
    far: new Geo(false, 65536, true), gloss: new Geo(false, 8192, true), glass: new Geo(), glow: new Geo(), setts: new Geo(true),
    // near layer
    solid: new Geo(false, 262144, true), lit: new Geo(), signs: new Geo(true), pools: new Geo(true), water: new Geo(false, 1024, true), jets: new Geo(),
    jetAt: new THREE.Vector3(),
    col(x0, x1, z0, z1, y0, y1, role) { colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role }); },
    /** additive light pool on the paving */
    pool(x, z, rx, rz, hex, k = 0.4) { K.pools.quad([x - rx, 0.27, z - rz], [x + rx, 0.27, z - rz], [x + rx, 0.27, z + rz], [x - rx, 0.27, z + rz], C(hex, k), 0, 1, 0, [0, 0, 1, 1]); },
    asset(kind, x, y, z, o = {}) { assets.push([kind, x, y, z, o]); },
  };
  const phases = {};
  let tp = performance.now();
  const lap = (n) => { const now = performance.now(); phases[n] = Math.round(now - tp); tp = now; };
  for (const [n, build] of Object.entries({ plaza: buildPlaza, pavilions: buildPavilions, decks: buildDecks, landmarks: buildLandmarks, emerald: buildEmerald, tower: buildTower, slab: buildSlab, mall: buildMall,
    hub: buildHub, chevron: buildChevron, rooftop: buildRooftop, portals: buildPortals, totems: buildTotems })) { build(K); lap(n); }

  // ---------- shared vegetation and furniture ----------
  if (ctx.assets) {
    // the two pieces are ours (whole rects: the plan blocks leave a gap where the closed street was); no trees on the street before the open
    // entrance on the corner, or on the street where the crossings and the skybridge are
    for (const z of Object.values(PIECES)) ctx.assets.removeIn(z.x0, z.x1, z.z0, z.z1);
    ctx.assets.removeIn(ENTRANCE.x, 1436, PIECES.south.z1, -4, 'tree');
    for (const c of CROSSINGS) ctx.assets.removeIn(c.x0 - 4, c.x1 + 4, PIECES.north.z1 - 1, PIECES.south.z0 + 1, 'tree');
    for (const [kind, x, y, z, o] of assets) ctx.assets.add(kind, x, y, z, { ...o, solid: false });
    // one solid piece makes the registry rebuild its collider set, which drops the boxes of the trees removed above
    ctx.assets.add('planterA', 1212.5, GROUND, -214, { solid: true });
  }
  lap('assets');
  getColliders(ctx).addSet('sanlitun', colliders);
  lap('colliders');

  // ---------- materials and meshes ----------
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const M = {
    far: std({ roughness: 0.72, metalness: 0.08 }),
    gloss: std({ roughness: 0.14, metalness: 0.18 }),
    glass: std({ roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    solid: std({ roughness: 0.55, metalness: 0.2 }),
    lit: new THREE.MeshBasicMaterial({ vertexColors: true }),
    signs: new THREE.MeshBasicMaterial({ vertexColors: true, map: (lap('mats'), makeSignAtlas()), alphaTest: 0.22, side: THREE.FrontSide }),
    pools: makeGlowMaterial(),
    setts: std({ roughness: 0.78, metalness: 0.04, map: makeSettTexture() }),
    water: std({ roughness: 0.05, metalness: 0.55, transparent: true, opacity: 0.78, depthWrite: false }),
    jets: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
  };
  M.pools.vertexColors = true;
  // self-glow with the surface's own colour: aGlow > 0 at night only; aGlow < 0 also by day (pale stone and lit rooms stay warm in shade)
  const uNight = { value: 0 };
  const selfGlow = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vSelf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSelf = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vSelf;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * (vSelf < 0.0 ? -vSelf * (1.0 + 0.5 * uNight) : vSelf * uNight);');
  };
  for (const key of ['far', 'gloss', 'solid', 'water']) M[key].onBeforeCompile = selfGlow;
  lap('atlas');
  const far = new THREE.Group(); far.name = 'sanlitun';
  const near = new THREE.Group(); near.name = 'sanlitunDetail';
  // the two compounds: [group, centre of the LOD circle, which triangles]
  const HALVES = Object.entries(PIECES).map(([id, p]) => {
    const g = new THREE.Group(); g.name = 'sanlitunDetail:' + id; near.add(g);
    return { g, center: new THREE.Vector3((p.x0 + p.x1) / 2, 6, (p.z0 + p.z1) / 2), keep: id === 'south' ? (x, z) => z >= CROSS_STREET.z : (x, z) => z < CROSS_STREET.z };
  });
  const stats = { near: 0, far: 0, meshes: 0, per: {}, phases };
  const mk = (key, group, cast = false, receive = false, keep = null) => {
    const g = K[key].build(keep); if (!g) return null;
    const tris = g.index.count / 3;
    stats.per[key] = (stats.per[key] || 0) + tris;
    const m = new THREE.Mesh(g, M[key]); m.name = 'sanlitun:' + key; m.castShadow = cast; m.receiveShadow = receive;
    m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m);
    stats.meshes++; stats.near += tris; if (group === far) stats.far += tris;
    return m;
  };
  mk('far', far, true, true); mk('setts', far, false, true); mk('gloss', far, false, true); mk('glass', far); mk('glow', far);
  const pools = mk('pools', far); if (pools) pools.renderOrder = 2;
  for (const { g, keep } of HALVES) { mk('solid', g, true, true, keep); mk('lit', g, false, false, keep); mk('signs', g, false, false, keep); mk('water', g, false, true, keep); }
  const wells = portalWells(uNight);
  if (wells) { far.add(wells); stats.meshes++; }
  const jets = mk('jets', HALVES[0].g);
  if (jets) { jets.position.copy(K.jetAt); jets.updateMatrix(); }

  lap('meshes');
  ctx.addLayer('sanlitun', far);
  ctx.addLayer('sanlitunDetail', near);
  for (const { g, center } of HALVES) ctx.lod?.register(g, { far: 460, center, radius: 150 });

  // fountain: the jets breathe (scale only, nothing allocated)
  if (jets) ctx.onUpdate?.((dt, t) => { if (!HALVES[0].g.visible) return; jets.scale.y = 1 + 0.16 * Math.sin(t * 2.3) + 0.06 * Math.sin(t * 5.1); jets.updateMatrix(); jets.matrixWorldNeedsUpdate = true; });

  ctx.onTimeChange?.((c) => {
    const n = c.nightFactor ?? 0;
    M.glow.color.setScalar(0.5 + 1.7 * n);
    uNight.value = n;
    M.lit.color.setScalar(0.8 + 0.95 * n);
    M.signs.color.setScalar(0.75 + 0.85 * n);
    M.pools.opacity = 0.95 * n; if (pools) pools.visible = n > 0.02;
    M.glass.opacity = 0.22 - 0.08 * n;
    M.jets.color.setScalar(1 - 0.55 * n);
  });

  stats.near = Math.round(stats.near); stats.far = Math.round(stats.far);
  stats.colliders = colliders.length; stats.assets = assets.length; stats.decks = DECKS.length;
  stats.ms = Math.round(performance.now() - t0);
  ctx.sanlitunStats = stats;
  if (kit.stats) kit.stats.sanlitun = stats;
  return stats;
}
