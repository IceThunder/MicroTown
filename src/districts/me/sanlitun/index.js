// 三里屯 (showcase district inside ME): an open-air shopping village on four blocks around the crossing (1320,-120).
// Layout: layout.js. Far layer 'sanlitun' (masses, always drawn, 4 meshes + night light pools), near layer 'sanlitunDetail' (fittings, furniture,
// signs, water; LOD 500 m, 5 meshes; the light pools are in the far layer so night does not change at the switch). Own seeded RNG; explicit colliders; all emissive scales with nightFactor.
import * as THREE from 'three';
import { mulberry32 } from '../../../core/rng.js';
import { getColliders } from '../../../core/colliders.js';
import { makeGlowMaterial } from '../../../buildings/landmarks/fx.js';
import { BLOCKS, DECKS } from './layout.js';
import { Geo, C } from './geo.js';
import { makeSignAtlas } from './signs.js';
import { buildPavilions } from './facades.js';
import { buildDecks } from './decks.js';
import { buildLandmarks } from './landmarks.js';
import { buildPlaza } from './plaza.js';

export function buildSanlitun(kit) {
  const t0 = performance.now(), { ctx, plan } = kit;
  const blocks = Object.keys(BLOCKS).map(Number);
  const colliders = [], assets = [];
  const K = {
    ctx, plan, blocks, rng: mulberry32(0x3a11f00d),
    // far layer
    far: new Geo(false, 65536, true), gloss: new Geo(), glass: new Geo(), glow: new Geo(),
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
  buildPlaza(K); lap('plaza'); buildPavilions(K); lap('pavilions'); buildDecks(K); lap('decks'); buildLandmarks(K); lap('landmarks');

  // ---------- shared vegetation and furniture ----------
  if (ctx.assets) {
    // the blocks are ours; trees under the four street crossings of the deck would pierce it
    for (const id of blocks) { const b = plan.blocks[id]; ctx.assets.removeIn(b.minX, b.maxX, b.minZ, b.maxZ); }
    ctx.assets.removeIn(1256, 1276, -18, -6, 'tree');          // the view through the gate from the arterial
    for (const [x, z, hx, hz] of [[1320, -88.5, 10, 6], [1320, -158, 10, 6], [1265, -120, 6, 10], [1353, -120, 6, 10]]) ctx.assets.removeIn(x - hx, x + hx, z - hz, z + hz, 'tree');
    for (const [kind, x, y, z, o] of assets) ctx.assets.add(kind, x, y, z, { ...o, solid: false });
    // one solid piece makes the registry rebuild its collider set, which drops the boxes of the trees removed above
    ctx.assets.add('planterA', 1286.5, 0.18, -84.5, { solid: true });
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
    water: std({ roughness: 0.05, metalness: 0.55, transparent: true, opacity: 0.78, depthWrite: false }),
    jets: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
  };
  M.pools.vertexColors = true;
  // night self-glow: the surface's own colour times the baked aGlow (0 by day)
  const uNight = { value: 0 };
  const selfGlow = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vSelf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSelf = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vSelf;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vSelf * uNight;');
  };
  for (const key of ['far', 'solid', 'water']) M[key].onBeforeCompile = selfGlow;
  lap('atlas');
  const far = new THREE.Group(); far.name = 'sanlitun';
  const near = new THREE.Group(); near.name = 'sanlitunDetail';
  const stats = { near: 0, far: 0, meshes: 0, per: {}, phases };
  const meshes = {};
  const mk = (key, group, cast = false, receive = false) => {
    const g = K[key].build(); if (!g) return null;
    stats.per[key] = K[key].tris;
    const m = new THREE.Mesh(g, M[key]); m.name = 'sanlitun:' + key; m.castShadow = cast; m.receiveShadow = receive;
    m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m);
    stats.meshes++; stats.near += K[key].tris; if (group === far) stats.far += K[key].tris;
    return (meshes[key] = m);
  };
  mk('far', far, true, true); mk('gloss', far, false, true); mk('glass', far); mk('glow', far);
  const pools = mk('pools', far); if (pools) pools.renderOrder = 2;
  mk('solid', near, true, true); mk('lit', near); mk('signs', near); mk('water', near, false, true);
  const jets = mk('jets', near);
  if (jets) { jets.position.copy(K.jetAt); jets.updateMatrix(); }

  lap('meshes');
  ctx.addLayer('sanlitun', far);
  ctx.addLayer('sanlitunDetail', near);
  ctx.lod?.register(near, { far: 500, center: new THREE.Vector3(1317.5, 6, -122), radius: 150 });

  // fountain: the jets breathe (scale only, nothing allocated)
  if (jets) ctx.onUpdate?.((dt, t) => { if (!near.visible) return; jets.scale.y = 1 + 0.16 * Math.sin(t * 2.3) + 0.06 * Math.sin(t * 5.1); jets.updateMatrix(); jets.matrixWorldNeedsUpdate = true; });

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
