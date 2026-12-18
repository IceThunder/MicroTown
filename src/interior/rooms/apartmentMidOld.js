// Mid-tier 2-bedroom apartment, ~72 m2 (9.0 x 8.0). Living-dining-kitchen, 2 bedrooms, bath, balcony.
import { t } from '../../core/i18n.js';
import * as THREE from 'three';
import { createBuilder, createBackdrop, woodTexture, tileTexture, SKY_DAY, SKY_NIGHT } from './common.js';

const PALETTES = { // [accent wall, sofa, bedding]
  a: [0xd9b48f, 0x7d8f7a, 0xe9e2d4],
  b: [0xc9d3c4, 0xb5835a, 0xdfe6ee],
  c: [0xe3c9c0, 0x6f86a0, 0xf0e4d0],
};

export function build(layoutId = 'apartment_mid_a') {
  const variant = (layoutId.match(/_([abc])(?:_|$)/) || [])[1] || 'a';
  const pal = PALETTES[variant];
  const wood = woodTexture('#b98b5a'), tile = tileTexture('#dcd9cf');
  const L = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0, ...o });
  const mats = {
    wall: L(0xf1e9da), accent: L(pal[0]), floorWood: L(0xffffff, { map: wood, roughness: 0.55 }),
    floorTile: L(0xffffff, { map: tile, roughness: 0.4 }), ceil: L(0xfaf6ee),
    wood: L(0xa97c50, { roughness: 0.6 }), darkWood: L(0x5a3d28, { roughness: 0.6 }),
    fabric: L(pal[1]), bedding: L(pal[2]), rug: L(0xcfc3ad), white: L(0xf4f4f0, { roughness: 0.35 }),
    steel: L(0xb9bec4, { roughness: 0.3, metalness: 0.7 }), black: L(0x1a1c20, { roughness: 0.4 }),
    frame: L(0xe9e9e6, { roughness: 0.5 }), plant: L(0x4f7a45),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }),
    screen: new THREE.MeshBasicMaterial({ color: 0x1e3550 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.6, 1.2) }),
    pot: L(0xb5603c),
  };
  const B = createBuilder(mats);
  const W = 9.0, D = 8.0, H = 2.6;
  const ext = { t: 0.22 }, int = { t: 0.12 };
  const win = (a, b, y0 = 0.9, y1 = 2.1) => ({ a, b, y0, y1, glass: true, mullion: b - a > 1.3 });

  // ---- floors (wood in living/bedrooms, tile in bath/balcony/genkan) ----
  B.floor('floorWood', 0, 0, W, D, 0);
  B.floor('floorTile', 3.2, 5.6, 5.5, D, 0.02);          // bathroom
  B.floor('floorTile', 0, 6.9, 2.2, D, 0.02);            // genkan
  B.floor('floorTile', 0, -1.5, 5.5, 0, 0.0);            // balcony

  // ---- walls ----
  B.wall('x', 0, -0.11, W + 0.11, { ...ext, key: 'wall', openings: [
    { a: 0.7, b: 3.5, y0: 0, y1: 2.25, glass: true, mullion: true },   // balcony sliding glass door
    win(4.2, 5.2, 1.1, 2.1), win(6.4, 8.2)] });
  B.wall('x', D, -0.11, W + 0.11, { ...ext, openings: [
    { a: 1.0, b: 2.1, y0: 0, y1: 2.1, frame: false }, win(4.5, 5.0, 1.4, 2.0), win(5.9, 7.3)] });
  B.wall('z', 0, 0, D, { ...ext, openings: [win(4.2, 5.2, 1.0, 2.1)] });
  B.wall('z', W, 0, D, { ...ext, openings: [win(6.3, 7.5)] });
  B.wall('z', 5.5, 0.11, D - 0.11, { ...int, openings: [{ a: 3.0, b: 3.9 }, { a: 4.6, b: 5.4 }] });
  B.wall('x', 4.4, 5.56, W - 0.11, int);
  B.wall('x', 5.6, 0.11, 5.44, { ...int, openings: [{ a: 0.3, b: 2.8, y1: 2.2, frame: false }, { a: 4.0, b: 4.9 }] });
  B.wall('z', 3.2, 5.66, D - 0.11, int);
  // accent wall behind the sofa/TV and bed head
  B.box('accent', 0.12, 0, 1.0, 0.14, H, 3.9);
  B.box('accent', W - 0.12, 0, 0.8, W - 0.11, H, 3.6);

  // front door leaf + trim
  B.box('darkWood', 1.0, 0, D - 0.05, 2.1, 2.05, D - 0.01);
  B.box('steel', 1.95, 0.95, D - 0.1, 2.02, 1.05, D - 0.04);
  // door leaves (open ~90deg) on the three interior doors
  B.box('wood', 5.44, 0, 3.02, 5.9, 2.0, 3.06);
  B.box('wood', 5.44, 0, 4.62, 5.9, 2.0, 4.66);
  B.box('wood', 4.0, 0, 5.62, 4.04, 2.0, 5.2);

  // ---- balcony ----
  B.box('glass', 0.0, 0.0, -1.52, 5.5, 1.1, -1.5);
  B.box('steel', 0.0, 1.1, -1.53, 5.5, 1.14, -1.49);
  B.box('wall', -0.1, 0, -1.5, 0.0, 1.1, 0); B.box('wall', 5.5, 0, -1.5, 5.6, 1.1, 0);
  B.cyl('steel', 4.6, 0, -1.3, 0.03, 1.9); B.cyl('steel', 5.3, 0, -1.3, 0.03, 1.9);
  B.box('steel', 4.6, 1.85, -1.31, 5.3, 1.88, -1.29);
  B.cyl('pot', 1.0, 0, -1.1, 0.22, 0.4, 10, 0.17); B.sphere('plant', 1.0, 0.75, -1.1, 0.32);

  // ---- living: TV unit on west wall, sofa facing it, coffee table, rug ----
  B.box('rug', 0.7, 0.01, 1.2, 2.55, 0.03, 3.6);
  B.box('darkWood', 0.12, 0, 1.3, 0.5, 0.45, 3.5, true);
  B.box('black', 0.2, 0.45, 1.9, 0.26, 1.35, 2.9);                       // TV
  B.box('screen', 0.265, 0.5, 1.95, 0.285, 1.3, 2.85);
  B.box('fabric', 2.1, 0, 1.2, 3.05, 0.42, 3.8, true);                   // sofa seat
  B.box('fabric', 2.7, 0.42, 1.2, 3.05, 0.85, 3.8);                      // back
  B.box('fabric', 2.1, 0.42, 1.2, 3.05, 0.62, 1.4); B.box('fabric', 2.1, 0.42, 3.6, 3.05, 0.62, 3.8); // arms
  B.box('wood', 1.3, 0.0, 2.0, 1.9, 0.4, 2.9, true);                     // coffee table

  // ---- dining: table + 4 chairs ----
  B.box('wood', 3.4, 0.72, 3.7, 4.4, 0.77, 4.8);
  for (const [x, z] of [[3.45, 3.75], [4.35, 3.75], [3.45, 4.75], [4.35, 4.75]]) B.box('wood', x - 0.03, 0, z - 0.03, x + 0.03, 0.72, z + 0.03);
  B.colliders.push({ minX: 3.4, maxX: 4.4, minZ: 3.7, maxZ: 4.8 });
  for (const [x0, x1, bx] of [[3.0, 3.35, 3.0], [4.45, 4.8, 4.78]]) for (const z of [3.95, 4.55]) {
    B.box('fabric', x0, 0, z - 0.2, x1, 0.45, z + 0.2); B.box('wood', bx, 0.45, z - 0.2, bx + 0.04, 0.95, z + 0.2);
  }
  B.cyl('lamp', 3.9, 1.75, 4.25, 0.25, 0.1, 14);                           // pendant
  B.cyl('black', 3.9, 1.85, 4.25, 0.01, 0.75, 4);

  // ---- kitchen: north wall + east wall counters, fridge ----
  B.box('white', 3.8, 0, 0.12, 5.44, 0.88, 0.74, true); B.box('steel', 3.8, 0.88, 0.12, 5.44, 0.92, 0.76);
  B.box('white', 4.84, 0, 0.74, 5.44, 0.88, 2.0, true); B.box('steel', 4.82, 0.88, 0.74, 5.44, 0.92, 2.0);
  B.box('black', 4.3, 0.925, 0.2, 4.9, 0.935, 0.62);                      // hob
  B.box('steel', 3.95, 0.9, 0.25, 4.25, 0.93, 0.6);                        // sink
  B.box('white', 3.8, 1.5, 0.12, 5.44, 2.1, 0.45);                         // wall cabinets
  B.box('steel', 4.8, 0, 2.05, 5.44, 1.85, 2.75, true);                    // fridge
  B.box('black', 4.78, 0.9, 2.1, 4.8, 1.0, 2.2);

  // ---- bedroom 1 (master, double bed, wardrobe) ----
  B.box('darkWood', 7.0, 0, 1.4, 9.0 - 0.1, 0.35, 3.1, true);
  B.box('bedding', 7.05, 0.35, 1.45, 8.85, 0.55, 3.05);
  B.box('darkWood', 8.85, 0.35, 1.35, 8.95, 1.0, 3.15);                    // headboard
  B.box('white', 8.2, 0.55, 1.5, 8.8, 0.68, 1.95); B.box('white', 8.2, 0.55, 2.55, 8.8, 0.68, 3.0);  // pillows
  for (const z of [0.95]) { B.box('wood', 8.4, 0, z, 8.9, 0.5, z + 0.4, true); B.cyl('lamp', 8.65, 0.5, z + 0.2, 0.07, 0.25, 8); }
  B.box('wood', 6.0, 0, 3.7, 8.0, 2.2, 4.3, true);                          // wardrobe
  B.box('darkWood', 6.99, 0.1, 3.69, 7.01, 2.1, 3.7);
  B.box('rug', 6.2, 0.01, 1.2, 8.3, 0.03, 3.4);

  // ---- bedroom 2 (single bed, desk, wardrobe) ----
  B.box('wood', 7.0, 0, 4.7, 8.9, 0.32, 5.7, true);
  B.box('bedding', 7.05, 0.32, 4.75, 8.85, 0.5, 5.65); B.box('white', 8.35, 0.5, 4.85, 8.8, 0.62, 5.55);
  B.box('wood', 5.9, 0.72, 7.4, 7.4, 0.76, 7.9, true);
  B.box('wood', 5.92, 0, 7.4, 5.98, 0.72, 7.9); B.box('wood', 7.3, 0, 7.4, 7.36, 0.72, 7.9);
  B.box('black', 6.4, 0.76, 7.65, 6.9, 1.05, 7.7); B.box('screen', 6.42, 0.78, 7.64, 6.88, 1.03, 7.65);
  B.box('wood', 7.6, 0, 7.25, 8.8, 2.1, 7.88, true);

  // ---- bathroom ----
  B.box('white', 4.5, 0, 6.7, 5.4, 0.55, 7.9, true); B.box('steel', 4.55, 0.55, 6.75, 5.35, 0.57, 7.85);
  B.box('white', 3.5, 0, 7.4, 4.0, 0.4, 7.88, true); B.box('white', 3.55, 0.4, 7.7, 3.95, 0.9, 7.88);
  B.box('white', 3.3, 0.8, 6.3, 3.8, 0.85, 7.0, true); B.box('wood', 3.3, 0, 6.3, 3.8, 0.8, 7.0);
  B.box('glass', 3.31, 1.1, 6.35, 3.32, 1.7, 6.95);                          // mirror

  // ---- hall: shoe cabinet ----
  B.box('wood', 2.3, 0, 7.45, 3.1, 1.0, 7.9, true);

  // ---- ceiling + fixtures (separate group so a dollhouse view can hide it) ----
  const ceilB = createBuilder(mats);
  ceilB.floor('ceil', -0.11, -0.11, W + 0.11, D + 0.11, H + 0.1, 2, true);
  ceilB.box('ceil', -0.11, H, -0.11, W + 0.11, H + 0.1, D + 0.11);
  const lampSpots = [[2.7, 2.5], [4.4, 4.8], [7.4, 2.2], [7.4, 6.2], [1.6, 7.0], [4.35, 6.8]];
  for (const [x, z] of lampSpots) ceilB.cyl('lamp', x, H - 0.05, z, 0.22, 0.05, 16);
  const built = B.finish(), ceilBuilt = ceilB.finish();
  const root = new THREE.Group(); root.add(built.root);
  const ceiling = ceilBuilt.root; ceiling.name = 'ceiling'; root.add(ceiling);

  // ---- lights + backdrop ----
  const hemi = new THREE.HemisphereLight(0xfff4e0, 0x806a50, 0.5);
  const lights = [[2.7, 2.2, 2.5], [4.4, 2.2, 4.8], [7.4, 2.2, 2.4], [7.4, 2.2, 6.2], [1.6, 2.2, 7.0]].map(([x, y, z]) => {
    const l = new THREE.PointLight(0xffd9a8, 0, 9, 1.6); l.position.set(x, y, z); return l;
  });
  const backdrop = createBackdrop(40, 46, 11);
  root.add(hemi, ...lights, backdrop.group);

  // ---- interactables (room space; consumed by src/interior/interact) ----
  const tvGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x05080c, emissive: 0x000000, emissiveIntensity: 2, roughness: 0.3 }));
  tvGlow.rotation.y = Math.PI / 2; tvGlow.position.set(0.29, 0.9, 2.4); tvGlow.visible = false; root.add(tvGlow);
  const interactables = [
    { id: 'tv', kind: 'tv', position: [0.5, 1.0, 2.4], radius: 3.0, screen: tvGlow, approach: [0.9, 2.4] },
    { id: 'fridge', kind: 'fridge', position: [4.8, 1.1, 2.4], radius: 1.4, approach: [3.9, 2.4] },
    { id: 'bed', kind: 'bed', position: [7.0, 0.5, 2.3], radius: 1.5, label: t('i.bed'), approach: [6.2, 2.3] },
    { id: 'desk_note', kind: 'desk', position: [7.15, 0.8, 7.55], radius: 1.4, approach: [6.6, 6.7],
      text: t('note.homework') },
    { id: 'bath', kind: 'bath', position: [4.95, 0.8, 7.1], radius: 1.8, approach: [4.7, 6.15] },
    { id: 'window', kind: 'window', position: [0.3, 1.5, 4.7], radius: 1.8, approach: [1.2, 4.7] },
  ];

  const decor = { spawn: { x: 1.55, z: D - 1.1 }, W, D, H, tier: 'mid', bounds: { minX: -1.2, maxX: W + 0.2, minZ: -1.4, maxZ: D + 0.1 }, interactables,
    storeys: [{ colliders: B.colliders, windows: B.windows, parent: root, dy: 0, rooms: [
      [0, 0, 3.4, 5.6, 'living'], [3.4, 0, 5.5, 5.6, 'dining'], [5.5, 0, W, 4.4, 'bed'], [5.5, 4.4, W, D, 'bed2'],
      [0, 5.6, 3.2, D, 'genkan'], [3.2, 5.6, 5.5, D, 'bath']] }] };
  const api = {
    decor, id: 'apartmentMid', interactables, layoutId, root, ceiling, tier: 'mid',
    colliders: B.colliders, bounds: { minX: -1.2, maxX: W + 0.2, minZ: -1.4, maxZ: D + 0.1 },
    spawn: { x: 1.55, z: D - 1.1, yaw: 0 },        // yaw 0 looks toward -z (north); forward = (-sin yaw, -cos yaw)
    exit: { x: 1.55, z: D - 0.5, r: 1.1 },
    bgDay: SKY_DAY, bgNight: SKY_NIGHT,
    dollhouse: { x: W / 2, z: D / 2 - 0.5, size: 12 },
    setNight(f) {
      hemi.intensity = 1.0 - 0.85 * f;
      for (const l of lights) l.intensity = 2.4 * (0.25 + 0.75 * f);
      mats.lamp.color.setRGB(1.4 + 0.5 * f, 1.25 + 0.35 * f, 0.95 + 0.2 * f);
      mats.screen.color.setRGB(0.18 + 0.4 * f, 0.3 + 0.55 * f, 0.5 + 0.9 * f);
      backdrop.setNight(f);
    },
    update() {},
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
export default { id: 'apartmentMid', build };
