// Low-tier old apartment, ~45 m2 (7.5 x 6.0): tile floors, dim, sparse furniture, flickering fluorescent.
import { t } from '../../core/i18n.js';
import * as THREE from 'three';
import { createBuilder, createBackdrop, tileTexture, SKY_DAY, SKY_NIGHT } from './common.js';

export function build(layoutId = 'apartment_low_a') {
  const tile = tileTexture('#b4ad9a', '#6f6a5c', 3);
  const L = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0, ...o });
  const mats = {
    wall: L(0xc9bfa6), accent: L(0x9aa28a), floorTile: L(0xffffff, { map: tile, roughness: 0.6 }), ceil: L(0xd8d2c0),
    wood: L(0x8a6a48), darkWood: L(0x4a3626), fabric: L(0x8a5a4a), bedding: L(0xb8b2a0), rug: L(0x7a6a58),
    white: L(0xdcdad0, { roughness: 0.5 }), steel: L(0xa0a4a8, { roughness: 0.4, metalness: 0.5 }), black: L(0x1a1c20),
    frame: L(0xb8b8b2), plant: L(0x4a6a3a), pot: L(0x8a4a30),
    glass: new THREE.MeshStandardMaterial({ color: 0xa8c4cc, transparent: true, opacity: 0.25, roughness: 0.1, depthWrite: false }),
    screen: new THREE.MeshBasicMaterial({ color: 0x203040 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.6, 1.5) }),
  };
  // per-variant tint / clutter so neighbouring units differ
  const vi = 'abc'.indexOf((layoutId.match(/_([abc])(?:_|$)/) || [])[1] || 'a');
  mats.wall.color.set([0xc9bfa6, 0xcfc6ae, 0xc4b9a0][vi]); mats.accent.color.set([0x9aa28a, 0x8f9a9a, 0xa89a7a][vi]);
  mats.fabric.color.set([0x8a5a4a, 0x5f6a5a, 0x7a6a5a][vi]);
  const B = createBuilder(mats);
  const W = 7.5, D = 6.0, H = 2.45;
  const ext = { t: 0.2 }, int = { t: 0.1, h: H }, E = { ...ext, h: H };
  const win = (a, b, y0 = 0.9, y1 = 1.9) => ({ a, b, y0, y1, glass: true, mullion: b - a > 1.2 });

  B.floor('floorTile', 0, 0, W, D, 0, 1.5);
  B.floor('floorTile', 0, -1.1, 2.8, 0, 0, 1.5);

  B.wall('x', 0, -0.1, W + 0.1, { ...E, openings: [{ a: 0.6, b: 2.4, y0: 0, y1: 2.0, glass: true, mullion: true }, win(5.6, 6.8)] });
  B.wall('x', D, -0.1, W + 0.1, { ...E, openings: [{ a: 0.8, b: 1.8, y1: 2.0, frame: false }, win(6.2, 6.8, 1.5, 2.0)] });
  B.wall('z', 0, 0, D, { ...E, openings: [win(1.2, 2.4)] });
  B.wall('z', W, 0, D, { ...E, openings: [win(1.0, 2.2)] });
  B.wall('z', 4.8, 0.1, D - 0.1, { ...int, openings: [{ a: 2.6, b: 3.4 }, { a: 4.4, b: 5.2 }] });
  B.wall('x', 3.6, 4.85, W - 0.1, int);
  B.wall('x', 4.0, 0.1, 4.75, { ...int, openings: [{ a: 0.1, b: 2.7, y1: 2.0, frame: false }] });
  B.box('accent', 0.1, 0, 0.6, 0.12, H, 3.2);

  B.box('darkWood', 0.8, 0, D - 0.05, 1.8, 1.95, D - 0.01);          // front door
  B.box('wood', 4.8, 0, 2.62, 5.2, 1.95, 2.66);                       // bedroom door ajar
  // balcony: bare railing + clothes line
  B.box('steel', 0, 0, -1.1, 2.8, 0.05, -1.08); B.box('steel', 0, 1.0, -1.1, 2.8, 1.03, -1.08);
  for (const x of [0, 1.4, 2.8]) B.box('steel', x, 0, -1.1, x + 0.04, 1.0, -1.06);
  B.box('wall', -0.1, 0, -1.1, 0.0, 1.0, 0); B.box('wall', 2.8, 0, -1.1, 2.9, 1.0, 0);
  B.box('steel', 0.1, 1.8, -0.5, 2.7, 1.83, -0.47);
  B.box('bedding', 0.6, 1.2, -0.5, 1.2, 1.8, -0.46);                   // hanging laundry

  // living (kotatsu, old TV, small sofa)
  B.box('rug', 0.9, 0.01, 0.8, 2.9, 0.03, 2.6);
  B.box('darkWood', 0.1, 0, 1.2, 0.5, 0.5, 2.3, true);
  B.box('black', 0.15, 0.5, 1.35, 0.55, 0.95, 2.15); B.box('screen', 0.55, 0.55, 1.4, 0.57, 0.9, 2.1);
  B.box('wood', 1.4, 0.3, 1.1, 2.4, 0.38, 2.2, true); for (const [x, z] of [[1.45, 1.15], [2.3, 1.15], [1.45, 2.1], [2.3, 2.1]]) B.box('wood', x, 0, z, x + 0.06, 0.3, z + 0.06);
  B.box('bedding', 1.3, 0.25, 1.0, 2.5, 0.42, 2.3);                    // kotatsu quilt
  B.box('fabric', 3.9, 0, 0.9, 4.7, 0.4, 2.5, true); B.box('fabric', 4.4, 0.4, 0.9, 4.7, 0.8, 2.5);
  B.cyl('pot', 4.4, 0, 3.4, 0.2, 0.3, 8, 0.15); B.sphere('plant', 4.4, 0.6, 3.4, 0.25);

  // kitchenette
  B.box('white', 0.1, 0, 4.2, 0.7, 0.85, 5.3, true); B.box('steel', 0.1, 0.85, 4.2, 0.7, 0.89, 5.3);
  B.box('white', 0.1, 0, 5.3, 0.65, 1.3, 5.9, true);                   // small fridge
  B.box('white', 0.1, 1.5, 4.2, 0.4, 1.9, 5.3);
  B.box('wood', 2.6, 0.7, 4.7, 3.5, 0.74, 5.3, true); B.box('wood', 2.6, 0, 4.7, 2.66, 0.7, 4.76); B.box('wood', 3.44, 0, 5.24, 3.5, 0.7, 5.3);
  B.box('fabric', 2.2, 0, 4.85, 2.55, 0.42, 5.2);

  // bedroom: futon + cheap wardrobe
  B.box('bedding', 5.3, 0.01, 0.5, 7.2, 0.12, 2.5); B.box('white', 5.35, 0.12, 0.55, 5.9, 0.2, 2.45);
  B.box('wood', 5.7, 0, 3.0, 6.6, 1.8, 3.55, true);
  B.box('darkWood', 7.0, 0, 2.8, 7.4, 0.4, 3.5, true);

  // unit bath
  B.box('white', 5.6, 0, 4.9, 6.7, 0.55, 5.9, true);
  B.box('white', 6.9, 0, 5.2, 7.4, 0.4, 5.9, true); B.box('white', 6.9, 0.4, 5.6, 7.4, 0.85, 5.9);
  B.box('white', 6.9, 0.8, 4.0, 7.3, 0.85, 4.6, true);

  // ceiling
  const ceilB = createBuilder(mats);
  ceilB.floor('ceil', -0.1, -0.1, W + 0.1, D + 0.1, H + 0.1, 2, true);
  ceilB.box('ceil', -0.1, H, -0.1, W + 0.1, H + 0.1, D + 0.1);
  ceilB.box('lamp', 1.8, H - 0.06, 1.5, 3.0, H, 1.7);                   // fluorescent tube (living)
  ceilB.cyl('lamp', 6.2, H - 0.12, 1.5, 0.06, 0.12, 8);                 // bare bulb (bedroom)
  ceilB.cyl('lamp', 2.0, H - 0.05, 5.0, 0.18, 0.05, 12);
  if (vi === 1) { B.box('rug', 4.9, 0.01, 0.5, 6.4, 0.03, 1.3); B.box('wood', 6.6, 0, 3.0, 7.2, 0.45, 3.4); B.box('bedding', 6.7, 0.45, 3.05, 7.1, 0.7, 3.35); }
  if (vi === 2) { B.box('bedding', 0.2, 0, 3.2, 0.9, 0.5, 3.9); B.box('bedding', 0.25, 0.5, 3.25, 0.85, 0.8, 3.8); B.box('darkWood', 5.4, 0, 0.3, 6.0, 0.5, 0.9, true); }
  const built = B.finish(), ceilBuilt = ceilB.finish();
  const root = new THREE.Group(); root.add(built.root);
  const ceiling = ceilBuilt.root; ceiling.name = 'ceiling'; root.add(ceiling);

  const hemi = new THREE.HemisphereLight(0xe8e8d8, 0x5a5444, 0.3);
  const lMain = new THREE.PointLight(0xdfffe8, 0, 8, 1.8); lMain.position.set(2.4, H - 0.2, 1.6);
  const lBed = new THREE.PointLight(0xffc880, 0, 5, 1.8); lBed.position.set(6.2, H - 0.3, 1.5);
  const lKit = new THREE.PointLight(0xffe0b0, 0, 5, 1.8); lKit.position.set(2.0, H - 0.3, 5.0);
  const backdrop = createBackdrop(35, 38, 5);
  root.add(hemi, lMain, lBed, lKit, backdrop.group);

  let night = 0, flick = 1, nextDip = 2, dipT = 0;
  const apply = () => {
    hemi.intensity = 0.32 - 0.22 * night;
    lMain.intensity = 1.5 * (0.3 + 0.7 * night) * flick; lBed.intensity = 0.9 * (0.3 + 0.7 * night); lKit.intensity = 0.8 * (0.3 + 0.7 * night);
    mats.lamp.color.setRGB(1.2 + 0.4 * night, 1.35 + 0.35 * night, 1.2 + 0.25 * night).multiplyScalar(flick < 0.6 ? 0.5 : 1);
    mats.screen.color.setRGB(0.12 + 0.3 * night, 0.19 + 0.4 * night, 0.25 + 0.6 * night);
  };
  // ---- interactables (room space; consumed by src/interior/interact) ----
  const tvGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x05080c, emissive: 0x000000, emissiveIntensity: 2, roughness: 0.3 }));
  tvGlow.rotation.y = Math.PI / 2; tvGlow.position.set(0.58, 0.725, 1.75); tvGlow.visible = false; root.add(tvGlow);
  const interactables = [
    { id: 'tv', kind: 'tv', position: [0.5, 0.8, 1.75], radius: 2.6, screen: tvGlow, approach: [0.95, 1.75] },
    { id: 'fridge', kind: 'fridge', position: [0.7, 0.9, 5.6], radius: 1.3, items: t('fridge.items.low'), approach: [1.5, 5.6] },
    { id: 'table_note', kind: 'note', position: [3.05, 0.75, 5.0], radius: 1.3, approach: [2.0, 4.6],
      text: t('note.rent') },
    { id: 'bed', kind: 'bed', position: [6.2, 0.2, 1.5], radius: 1.8, approach: [5.5, 1.5] },
    { id: 'bath', kind: 'bath', position: [6.1, 0.8, 5.4], radius: 1.6, approach: [5.9, 4.3] },
    { id: 'window', kind: 'window', position: [6.2, 1.4, 0.3], radius: 1.8, approach: [6.2, 1.3] },
  ];

  const decor = { spawn: { x: 1.3, z: D - 1.0 }, W, D, H, tier: 'low', bounds: { minX: -0.2, maxX: W + 0.1, minZ: -1.0, maxZ: D + 0.1 }, interactables,
    storeys: [{ colliders: B.colliders, windows: B.windows, parent: root, dy: 0, rooms: [
      [0, 0, 4.8, 4.0, 'living'], [4.8, 0, W, 3.6, 'bed'], [0, 4.0, 4.8, D, 'kitchen'], [4.8, 3.6, W, D, 'bath']] }] };
  const api = {
    decor, id: 'apartmentLow', interactables, layoutId, root, ceiling, tier: 'low',
    colliders: B.colliders, bounds: { minX: -0.2, maxX: W + 0.1, minZ: -1.0, maxZ: D + 0.1 },
    spawn: { x: 1.3, z: D - 1.0, yaw: 0 }, exit: { x: 1.3, z: D - 0.5, r: 1.0 },
    bgDay: SKY_DAY, bgNight: SKY_NIGHT, dollhouse: { x: W / 2, z: D / 2 - 0.4, size: 10 },
    setNight(f) { night = f; apply(); backdrop.setNight(f); },
    update(dt, t) {
      // fluorescent flicker: random short dips, constant faint buzz
      nextDip -= dt;
      if (nextDip <= 0) { dipT = 0.12 + Math.random() * 0.25; nextDip = 1.5 + Math.random() * 4; }
      if (dipT > 0) { dipT -= dt; flick = Math.random() < 0.5 ? 0.25 : 0.9; } else flick = 0.94 + 0.06 * Math.sin(t * 90);
      apply();
    },
    dispose() {
      tvGlow.geometry.dispose(); tvGlow.material.dispose();
      root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      backdrop.geos.forEach(g => g.dispose()); backdrop.mats.forEach(m => m.dispose());
      for (const m of Object.values(mats)) { m.map?.dispose(); m.dispose(); }
    },
  };
  api.setNight(0);
  return api;
}
export default { id: 'apartmentLow', build };
