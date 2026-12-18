// =====================================================================
//  Structure modules (built once, shared). Wall modules run along +x from 0..L, thickness is 1 unit (centred on z)
//  and is set per instance by scaling z, so one geometry serves 12 cm interior and 22 cm exterior walls.
//    wall1 / wall2 / wall3   solid segments 1, 2, 3 m
//    wallDoor   0.9 m door opening (lintel + jambs)         wallWin   1.2 m window opening (sill + lintel + frame)
//    wallGlassDoor 1.4 m full-height glass-door opening      wallHead  1 m lintel only (wide archways)
//    corner     1x1 post (scale to wall thickness)           doorLeaf / doorLeafDark  door panels (batched prefabs)
//    pane       1x1 glass quad (window / balcony glass)      floorTile 1x1 up-facing   ceilTile 1x1 down-facing
// =====================================================================
import * as THREE from 'three';
import { cached, geoBuilder } from './geo.js';

export const WALL_H = 2.6;
const DOOR_TOP = 2.1, WIN_Y0 = 0.9, WIN_Y1 = 2.1, GLASS_TOP = 2.25, HEAD_Y = 2.2, FD = 1.2, F = 0.05;

export const MODULES = {
  wall1: { len: 1 }, wall2: { len: 2 }, wall3: { len: 3 },
  wallDoor: { len: 0.9 }, wallWin: { len: 1.2 }, wallGlassDoor: { len: 1.4 }, wallHead: { len: 1 }, corner: { len: 1 },
};
const solid = (L) => () => geoBuilder().box('wall', 0, 0, -0.5, L, WALL_H, 0.5).build();
const builders = {
  wall1: solid(1), wall2: solid(2), wall3: solid(3),
  wallDoor() {
    const L = 0.9, P = geoBuilder();
    P.box('wall', 0, DOOR_TOP, -0.5, L, WALL_H, 0.5);
    P.box('frame', 0, 0, -FD / 2, F, DOOR_TOP, FD / 2).box('frame', L - F, 0, -FD / 2, L, DOOR_TOP, FD / 2).box('frame', F, DOOR_TOP - F, -FD / 2, L - F, DOOR_TOP, FD / 2);
    return P.build();
  },
  wallWin() {
    const L = 1.2, P = geoBuilder();
    P.box('wall', 0, 0, -0.5, L, WIN_Y0, 0.5).box('wall', 0, WIN_Y1, -0.5, L, WALL_H, 0.5);
    P.box('frame', 0, WIN_Y0, -FD / 2, F, WIN_Y1, FD / 2).box('frame', L - F, WIN_Y0, -FD / 2, L, WIN_Y1, FD / 2);
    P.box('frame', F, WIN_Y1 - F, -FD / 2, L - F, WIN_Y1, FD / 2).box('frame', F, WIN_Y0, -FD / 2, L - F, WIN_Y0 + F, FD / 2);
    return P.build();
  },
  wallGlassDoor() {
    const L = 1.4, P = geoBuilder();
    P.box('wall', 0, GLASS_TOP, -0.5, L, WALL_H, 0.5);
    P.box('frame', 0, 0, -FD / 2, F, GLASS_TOP, FD / 2).box('frame', L - F, 0, -FD / 2, L, GLASS_TOP, FD / 2).box('frame', F, GLASS_TOP - F, -FD / 2, L - F, GLASS_TOP, FD / 2);
    P.box('frame', L / 2 - 0.02, 0, -FD / 2, L / 2 + 0.02, GLASS_TOP, FD / 2);
    return P.build();
  },
  wallHead: () => geoBuilder().box('wall', 0, HEAD_Y, -0.5, 1, WALL_H, 0.5).build(),
  corner: () => geoBuilder().box('wall', -0.5, 0, -0.5, 0.5, WALL_H, 0.5).build(),
};
export const moduleGeometry = (name) => cached('module:' + name, builders[name]);

export const paneGeometry = () => cached('module:pane', () => geoBuilder().plane('white', new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0)).build());
export const floorTileGeometry = () => cached('module:floorTile', () => {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0.5); return geoBuilder().plane('white', g).build();
});
export const ceilTileGeometry = () => cached('module:ceilTile', () => {
  const g = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0.5, 0, 0.5); return geoBuilder().plane('ceil', g).build();
});
export const OPENING = { door: { mod: 'wallDoor', len: 0.9, y0: 0, y1: DOOR_TOP }, window: { mod: 'wallWin', len: 1.2, y0: WIN_Y0, y1: WIN_Y1 },
  glassDoor: { mod: 'wallGlassDoor', len: 1.4, y0: 0, y1: GLASS_TOP }, arch: { mod: 'wallHead', len: 1, y0: 0, y1: HEAD_Y } };
