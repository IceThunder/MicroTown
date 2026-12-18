// Mid-tier 2LDK apartment, ~72 m2 (9.0 x 8.0) rebuilt from the interior kit (src/interior/kit):
// instanced wall / floor / ceiling modules + prefab furniture (one BatchedMesh). Same layout, colliders and
// interaction spots as the old merged-geometry template (apartmentMidOld.js).
import { t } from '../../core/i18n.js';
import * as THREE from 'three';
import { createBackdrop, SKY_DAY, SKY_NIGHT } from './common.js';
import { createKitRoom, variantPicker, FAMILIES } from '../kit/index.js';

const PALETTES = { // [accent wall, sofa, bedding]
  a: [0xd9b48f, 0x7d8f7a, 0xe9e2d4],
  b: [0xc9d3c4, 0xb5835a, 0xdfe6ee],
  c: [0xe3c9c0, 0x6f86a0, 0xf0e4d0],
};
const PI = Math.PI, H2 = Math.PI / 2;

export function build(layoutId = 'apartment_mid_a') {
  const variant = (layoutId.match(/_([abc])(?:_|$)/) || [])[1] || 'a';
  const pal = PALETTES[variant];
  const K = createKitRoom({ tier: 'mid', palette: { accent: pal[0], fabric: pal[1], bedding: pal[2] } });
  const W = 9.0, D = 8.0, H = 2.6;
  const ext = { t: 0.22 }, int = { t: 0.12 };
  const win = (a, b) => ({ a, b, type: 'window' });
  const nc = { collide: false };

  // ---- floors (wood in living/bedrooms, tile in bath/balcony/genkan) ----
  K.floor('wood', 0, 0, W, D, 0);
  K.floor('tile', 3.2, 5.6, 5.5, D, 0.02);   // bathroom
  K.floor('tile', 0, 6.9, 2.2, D, 0.02);     // genkan
  K.floor('tile', 0, -1.5, 5.5, 0, 0.0);     // balcony

  // ---- walls ----
  for (const [x, z] of [[0, 0], [W, 0], [0, D], [W, D]]) K.corner(x, z, 0.22);
  K.wallRun('x', 0, 0.11, W - 0.11, { ...ext, openings: [{ a: 0.7, b: 3.5, type: 'glassDoor' }, win(4.2, 5.2), win(6.4, 8.2)] });
  K.wallRun('x', D, 0.11, W - 0.11, { ...ext, openings: [{ a: 1.0, b: 2.1, type: 'door' }, win(4.5, 5.0), win(5.9, 7.3)] });
  K.wallRun('z', 0, 0.11, D - 0.11, { ...ext, openings: [win(4.2, 5.2)] });
  K.wallRun('z', W, 0.11, D - 0.11, { ...ext, openings: [win(6.3, 7.5)] });
  K.wallRun('z', 5.5, 0.11, D - 0.11, { ...int, openings: [{ a: 3.0, b: 3.9, type: 'door' }, { a: 4.6, b: 5.4, type: 'door' }] });
  K.wallRun('x', 4.4, 5.56, W - 0.11, int);
  K.wallRun('x', 5.6, 0.11, 5.44, { ...int, openings: [{ a: 0.3, b: 2.8, type: 'arch' }, { a: 4.0, b: 4.9, type: 'door' }] });
  K.wallRun('z', 3.2, 5.66, D - 0.11, int);
  // accent wall behind the sofa/TV and bed head
  K.place('panelAccent', 0.13, 2.45, 0, { sx: 0.02, sy: H, sz: 2.9, ...nc });
  K.place('panelAccent', W - 0.115, 2.2, 0, { sx: 0.01, sy: H, sz: 2.8, ...nc });
  // door leaves
  K.place('doorLeafDark', 1.55, D - 0.03, 0, { sx: 1.1, ...nc });
  K.place('doorLeaf', 5.67, 3.04, 0, { sx: 0.5, ...nc });
  K.place('doorLeaf', 5.67, 4.64, 0, { sx: 0.5, ...nc });
  K.place('doorLeaf', 4.02, 5.41, H2, { sx: 0.5, ...nc });

  // ---- balcony ----
  K.pane(0, 0, -1.51, 0, 5.5, 1.1);
  K.place('barSteel', 2.75, -1.51, 0, { y: 1.1, sx: 5.5, sy: 0.04, sz: 0.04, ...nc });
  K.module('wall1', -0.05, 0, -1.5, -H2, 1.5, 1.1 / 2.6, 0.1); K.module('wall1', 5.55, 0, -1.5, -H2, 1.5, 1.1 / 2.6, 0.1);
  K.place('laundryRack', 4.95, -1.3, 0, nc);
  K.place('plant', 1.0, -1.1, 0, nc);

  // ---- living: TV unit on west wall, sofa facing it, coffee table, rug ----
  K.place('rug', 1.625, 2.4, 0, { y: 0.01, sx: 1.85, sz: 2.4 });
  K.place('tvUnit', 0.31, 2.4, H2);
  K.place('tv', 0.2425, 2.4, H2, { y: 0.45 });
  K.place('sofa3', 2.575, 2.5, -H2);
  K.place('coffeeTable', 1.6, 2.45, H2);

  // ---- dining: table + 4 chairs (chair family swappable per door) ----
  K.place('diningTable', 3.9, 4.25, 0);
  const chairs = FAMILIES.chair.slice(1);
  for (const z of [3.95, 4.55]) { K.place('chairWood', 3.175, z, H2, { collide: false, alts: chairs }); K.place('chairWood', 4.625, z, -H2, { collide: false, alts: chairs }); }
  K.place('pendant', 3.9, 4.25, 0, { y: 1.75 });

  // ---- kitchen ----
  K.place('counter1m', 4.62, 0.43, 0, { sx: 1.64 });
  K.place('counter1m', 5.14, 1.37, -H2, { sx: 1.26 });
  K.place('sink', 4.1, 0.43, 0, { y: 0.91, sx: 0.6, ...nc });
  K.place('stove', 4.6, 0.41, 0, { y: 0.92, ...nc });
  K.place('wallCabinet', 4.62, 0.285, 0, { y: 1.5, sx: 1.64, ...nc });
  K.place('fridge', 5.12, 2.4, -H2);

  // ---- bedroom 1 (master) ----
  K.place('rug', 7.25, 2.3, 0, { y: 0.01, sx: 2.1, sz: 2.2 });
  K.place('bedDouble', 7.95, 2.25, -H2);
  K.place('bedside', 8.65, 1.15, -H2);
  K.place('wardrobe', 6.5, 4.0, PI); K.place('wardrobe', 7.5, 4.0, PI);

  // ---- bedroom 2 ----
  K.place('bedSingle', 7.95, 5.2, -H2);
  K.place('desk', 6.65, 7.65, PI);
  K.place('tv', 6.65, 7.675, PI, { y: 0.76, sx: 0.5, sy: 0.33, ...nc });
  K.place('wardrobe', 8.2, 7.58, PI, { sx: 1.2 });

  // ---- bathroom ----
  K.place('bathtub', 4.95, 7.3, 0);
  K.place('toilet', 3.75, 7.64, PI);
  K.place('vanity', 3.55, 6.65, H2);

  // ---- hall ----
  K.place('shoeCabinet', 2.7, 7.675, PI);

  // ---- ceiling + fixtures (own group so a dollhouse view can hide it) ----
  K.ceiling(-0.11, -0.11, W + 0.11, D + 0.11, H);
  for (const [x, z] of [[2.7, 2.5], [4.4, 4.8], [7.4, 2.2], [7.4, 6.2], [1.6, 7.0], [4.35, 6.8]]) K.place('ceilLamp', x, z, 0, { y: H - 0.05, group: 'ceiling', collide: false });

  const built = K.finish();
  const root = new THREE.Group(); root.add(built.root);
  const ceiling = built.ceiling; ceiling.name = 'ceiling'; built.root.remove(ceiling); root.add(ceiling);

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

  const bounds = { minX: -1.2, maxX: W + 0.2, minZ: -1.4, maxZ: D + 0.1 };
  const decor = { spawn: { x: 1.55, z: D - 1.1 }, W, D, H, tier: 'mid', bounds, interactables,
    storeys: [{ colliders: K.colliders, windows: K.windows, parent: root, dy: 0, rooms: [
      [0, 0, 3.4, 5.6, 'living'], [3.4, 0, 5.5, 5.6, 'dining'], [5.5, 0, W, 4.4, 'bed'], [5.5, 4.4, W, D, 'bed2'],
      [0, 5.6, 3.2, D, 'genkan'], [3.2, 5.6, 5.5, D, 'bath']] }] };
  const api = {
    decor, id: 'apartmentMid', interactables, layoutId, root, ceiling, tier: 'mid',
    colliders: K.colliders, bounds,
    spawn: { x: 1.55, z: D - 1.1, yaw: 0 },        // yaw 0 looks toward -z (north); forward = (-sin yaw, -cos yaw)
    exit: { x: 1.55, z: D - 0.5, r: 1.1 },
    bgDay: SKY_DAY, bgNight: SKY_NIGHT,
    dollhouse: { x: W / 2, z: D / 2 - 0.5, size: 12 },
    kit: K,
    /** per-door furniture choice (same seeding as variation.js). Call with the door on enter: tpl.applyDoor?.(door) */
    applyDoor(door) { K.applyVariants(variantPicker(door, ':kit')); },
    setNight(f) {
      hemi.intensity = 1.0 - 0.85 * f;
      for (const l of lights) l.intensity = 2.4 * (0.25 + 0.75 * f);
      K.kitMaterial.setNight(f);
      backdrop.setNight(f);
    },
    update() {},
    dispose() {
      tvGlow.geometry.dispose(); tvGlow.material.dispose();
      K.dispose();                                   // instance data + room materials; shared kit geometry stays cached
      backdrop.geos.forEach(g => g.dispose()); backdrop.mats.forEach(m => m.dispose());
    },
  };
  api.setNight(0);
  return api;
}
export default { id: 'apartmentMid', build };
