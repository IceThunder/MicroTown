// ME 东城区: geometry toolkit (vertex-coloured Builder, rotated Local frame, text-atlas signs) + the street-life parts:
// night-market stalls & gates, street-food tables, bike-share docks, coach-station forecourt furniture.
// Local frame of a part: +z = front (faces the aisle / street), +x runs along the front, origin on the ground.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { S } from '../../core/i18n.js';

export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.m = new THREE.Matrix4(); this.n3 = new THREE.Matrix3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.c = new THREE.Color(); this.cache = new Map(); }
  _src(geo) { let c = this.cache.get(geo); if (c) return c; const g = geo.index ? geo.toNonIndexed() : geo; c = { p: g.attributes.position.array, n: g.attributes.normal.array }; this.cache.set(geo, c); return c; }
  add(geo, x, y, z, col, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.e.set(rx, ry, rz); this.q.setFromEuler(this.e); this.p.set(x, y, z); this.s.set(sx, sy, sz);
    this.m.compose(this.p, this.q, this.s); this.n3.getNormalMatrix(this.m);
    const { p, n } = this._src(geo), e = this.m.elements, k = this.n3.elements, c = this.c.set(col), P = this.pos, N = this.nor, Cc = this.col;
    for (let i = 0; i < p.length; i += 3) {
      const X = p[i], Y = p[i + 1], Z = p[i + 2], nx = n[i], ny = n[i + 1], nz = n[i + 2];
      P.push(e[0] * X + e[4] * Y + e[8] * Z + e[12], e[1] * X + e[5] * Y + e[9] * Z + e[13], e[2] * X + e[6] * Y + e[10] * Z + e[14]);
      const ax = k[0] * nx + k[3] * ny + k[6] * nz, ay = k[1] * nx + k[4] * ny + k[7] * nz, az = k[2] * nx + k[5] * ny + k[8] * nz, l = Math.hypot(ax, ay, az) || 1;
      N.push(ax / l, ay / l, az / l); Cc.push(c.r, c.g, c.b);
    }
  }
  get tris() { return this.pos.length / 9; }
  build() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

const BOX = new THREE.BoxGeometry(1, 1, 1), CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8), CYL12 = new THREE.CylinderGeometry(1, 1, 1, 12), CONE8 = new THREE.ConeGeometry(1, 1, 8);

/** rotated local frame: local (lx, lz) -> world, boxes given by centre + size, y relative to the base y */
export class Local {
  constructor(B, E, scr, x, y, z, ry) { this.B = B; this.E = E; this.scr = scr; this.x = x; this.y = y; this.z = z; this.ry = ry; this.c = Math.cos(ry); this.s = Math.sin(ry); }
  w(lx, lz) { return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c]; }
  box(lx, lz, y0, sx, h, sz, col, em = false) { const [x, z] = this.w(lx, lz); (em ? this.E : this.B).add(BOX, x, this.y + y0 + h / 2, z, col, 0, this.ry, 0, sx, h, sz); }
  /** tilted slab: pitch about the local x axis (positive = front edge lower) */
  slab(lx, lz, y, sx, th, sz, col, pitch, em = false) { const [x, z] = this.w(lx, lz); (em ? this.E : this.B).add(BOX, x, this.y + y, z, col, pitch, this.ry, 0, sx, th, sz); }
  cyl(lx, lz, y0, r, h, col, em = false, hi = false) { const [x, z] = this.w(lx, lz); (em ? this.E : this.B).add(hi ? CYL12 : CYL8, x, this.y + y0 + h / 2, z, col, 0, 0, 0, r, h, r); }
  cone(lx, lz, y0, r, h, col) { const [x, z] = this.w(lx, lz); this.B.add(CONE8, x, this.y + y0 + h / 2, z, col, 0, this.ry, 0, r, h, r); }
  wheel(lx, lz, y, r, th, col) { const [x, z] = this.w(lx, lz); this.B.add(CYL12, x, this.y + y, z, col, 0, this.ry, Math.PI / 2, r, th, r); }   // axis along local x
  /** text quad facing local +z (back: -z); cell = atlas cell index */
  sign(lx, lz, y, w, h, cell, back = false) {
    const [x, z] = this.w(lx, lz), dir = back ? -1 : 1;
    this.scr.push({ x, y: this.y + y, z, nx: this.s * dir, nz: this.c * dir, w, h, cell });
  }
  /** world AABB of a local rect [x0,x1,z0,z1] */
  aabb([x0, x1, z0, z1]) {
    const ps = [this.w(x0, z0), this.w(x1, z0), this.w(x0, z1), this.w(x1, z1)];
    return { minX: Math.min(...ps.map(p => p[0])), maxX: Math.max(...ps.map(p => p[0])), minZ: Math.min(...ps.map(p => p[1])), maxZ: Math.max(...ps.map(p => p[1])) };
  }
}

export const C = {
  steel: '#8b9298', dark: '#2c3238', stone: '#cfcabd', granite: '#5d6168', brick: '#9a4a3a', white: '#eef0f2', cream: '#f1e6c8', wood: '#a47a52',
  red: '#d0352c', blue: '#2f6fb6', green: '#3f9a58', orange: '#ff8a2a', yellow: '#f4c430', navy: '#1c2f4f', teal: '#1fb5a6', warm: '#ffd9a0', glowR: '#ff4a2a', glowO: '#ffb347',
};
export const AWN = [C.red, C.blue, C.green, C.orange, '#8a3fa8', '#d6a21e'];

// ---------------- sign atlas (grid of 256x128 cells, i18n at build time, fictional names only) ----------------
export const CELL_W = 256, CELL_H = 128, COLS = 4, ROWS = 4;
const SIGNS = [
  [['夜市', 'Night Market', '夜市'], '#7a0f12', '#ffd95a'],
  [['烧烤', 'BBQ', '焼き串'], '#2b1a12', '#ff9a3a'],
  [['小吃', 'Snacks', '軽食'], '#12365c', '#ffe58a'],
  [['糖水·甜品', 'Sweet Soup', 'デザート'], '#5c1a4e', '#ffd0f0'],
  [['骑迹单车', 'RideTrail Bikes', 'シェア自転車'], '#e8620c', '#ffffff'],
  [['东镇客运站', 'East Town Coach Stn', '東町バスターミナル'], '#0f3d7a', '#ffffff'],
  [['出租车 候车', 'Taxi Rank', 'タクシー乗り場'], '#e8b80c', '#1a1a1a'],
  [['自助售票', 'Ticket Machines', '券売機'], '#0f6a5a', '#ffffff'],
  [['麻辣烫', 'Spicy Pot', '麻辣湯'], '#b01818', '#fff0c0'],
  [['冷饮·果茶', 'Iced Tea', 'フルーツティー'], '#0d7a8f', '#ffffff'],
  [['炒粉·炒面', 'Fried Noodles', '焼きそば'], '#3a2a10', '#ffd05a'],
  [['长途 · 旅游', 'Coach · Tours', '長距離バス'], '#1a4d2e', '#ffffff'],
  [['候车厅 →', 'Waiting Hall →', '待合室 →'], '#0f3d7a', '#ffe58a'],
  [['行李寄存', 'Luggage', '手荷物'], '#4a4f57', '#ffffff'],
];
export const SIGN = { market: 0, bbq: 1, snack: 2, sweet: 3, bike: 4, station: 5, taxi: 6, ticket: 7, hotpot: 8, tea: 9, noodle: 10, coach: 11, hall: 12, luggage: 13 };
export const STALL_SIGNS = [1, 2, 3, 8, 9, 10];

export function makeAtlas() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = CELL_W * COLS; cv.height = CELL_H * ROWS;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const labels = SIGNS.map(([n, bg, fg]) => [S(...n), S(n[1], n[0], n[1]), bg, fg]);   // text resolved now (region known), painted later
  setTimeout(() => {           // painted right after the build step so refine() stays fast
    const g = cv.getContext('2d'), FONT = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
    labels.forEach(([a, b, bg, fg], i) => {
      const x = (i % COLS) * CELL_W, y = Math.floor(i / COLS) * CELL_H;
      g.fillStyle = bg; g.fillRect(x, y, CELL_W, CELL_H); g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, CELL_W - 10, CELL_H - 10);
      g.textAlign = 'center'; g.fillStyle = fg; g.font = `bold 56px ${FONT}`; g.fillText(a, x + CELL_W / 2, y + 72, CELL_W - 24);
      if (b !== a) { g.font = `600 20px ${FONT}`; g.fillText(b, x + CELL_W / 2, y + 108, CELL_W - 24); }
    });
    t.needsUpdate = true;
  }, 0);
  return t;
}
export function signGeometry(list) {
  const W = CELL_W * COLS, H = CELL_H * ROWS, parts = [];
  for (const s of list) {
    const g = new THREE.PlaneGeometry(s.w, s.h), uv = g.attributes.uv, cx = (s.cell % COLS) * CELL_W, cy = Math.floor(s.cell / COLS) * CELL_H;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i) * CELL_W) / W, 1 - (cy + (1 - uv.getY(i)) * CELL_H) / H);
    g.rotateY(Math.atan2(s.nx, s.nz)); g.translate(s.x, s.y, s.z); parts.push(g);
  }
  if (!parts.length) return null;
  const m = mergeGeometries(parts, false); parts.forEach(p => p.dispose()); return m;
}

// ---------------- parts (each has a footprint fp [x0,x1,z0,z1] in local coords and a collider height h) ----------------
/** night-market food stall: 3.4 x 2.05, back at -z, customers at +z */
export const STALL = { fp: [-1.75, 1.75, -0.9, 1.2], h: 1.1 };
export function stall(L, i) {
  const awn = AWN[i % AWN.length], sg = STALL_SIGNS[(i * 5 + 1) % STALL_SIGNS.length];
  L.box(0, -0.85, 0, 3.3, 2.4, 0.08, '#5b5f66');                                     // back tarp wall
  L.box(0, 0.1, 0, 3.0, 0.9, 0.8, '#d9d4c4'); L.box(0, 0.5, 0.9, 3.1, 0.06, 1.1, C.wood);   // counter
  L.box(0, 0.5, 0.2, 3.0, 0.05, 0.06, awn);
  for (const x of [-1.62, 1.62]) { L.box(x, -0.82, 0, 0.07, 2.3, 0.07, C.steel); L.box(x, 1.12, 0, 0.07, 2.3, 0.07, C.steel); }
  L.slab(0, 0.15, 2.32, 3.5, 0.06, 2.1, awn, 0.1);                                    // awning, front edge lower
  for (let k = 0; k < 4; k++) L.slab(-1.3 + k * 0.87, 0.15, 2.345, 0.43, 0.075, 2.12, '#f5f1e6', 0.1);   // white stripes
  L.box(0, 1.2, 2.0, 3.5, 0.3, 0.05, awn);                                            // valance
  L.box(0, 1.14, 1.97, 3.3, 0.08, 0.08, C.warm, true);                                // LED strip under the awning
  for (let k = -1; k <= 1; k++) L.box(k * 1.1, 1.1, 1.74, 0.2, 0.2, 0.2, C.warm, true);   // hanging bulbs
  L.box(-0.9, 0.5, 0.9, 0.7, 0.35, 0.5, '#aab0b5'); L.cyl(0.4, 0.5, 0.9, 0.3, 0.3, '#b9b4a8');   // steamer / pot
  L.box(0.95, 0.5, 0.9, 0.9, 0.2, 0.5, '#2a2a2a'); L.box(0.95, 0.5, 1.09, 0.8, 0.03, 0.4, C.glowR, true);   // grill with embers
  L.sign(0, -0.78, 2.5, 1.7, 0.85, sg);
}
export const TABLE = { fp: [-1.3, 1.3, -0.5, 0.5], h: 0.8 };
export function table(L, i) {         // folding table + 2 plastic stools (street-food seating)
  L.box(0, 0, 0.74, 0.9, 0.04, 0.7, i % 2 ? C.cream : C.blue);
  for (const [x, z] of [[-0.38, -0.28], [0.38, 0.28], [0.38, -0.28], [-0.38, 0.28]]) L.box(x, z, 0, 0.05, 0.74, 0.05, C.steel);
  const sc = [C.red, C.blue, C.green, C.yellow][i % 4];
  for (const x of [-0.85, 0.85]) { L.cyl(x, 0, 0, 0.19, 0.44, sc); L.cyl(x, 0, 0.44, 0.22, 0.04, sc); }
  L.box(0.1, 0, 0.78, 0.14, 0.12, 0.14, C.white);
}
export function parasol(L, i) { L.cyl(0, 0, 0, 0.03, 2.3, C.steel); L.cone(0, 0, 2.15, 1.35, 0.45, AWN[i % AWN.length]); }

/** bike-share dock: n bikes nose-in to the kerb. local +z = away from the kerb (towards the buildings), x along the kerb */
export function bike(L, lx, lz, col) {      // bike axis along z, wheels r .28 (axis along local x)
  L.wheel(lx, lz - 0.55, 0.28, 0.28, 0.05, C.dark); L.wheel(lx, lz + 0.55, 0.28, 0.28, 0.05, C.dark);
  L.box(lx, lz, 0.4, 0.05, 0.05, 1.1, col); L.box(lx, lz - 0.2, 0.3, 0.05, 0.5, 0.05, col); L.box(lx, lz + 0.5, 0.38, 0.05, 0.55, 0.05, col);
  L.box(lx, lz - 0.25, 0.8, 0.12, 0.05, 0.3, C.dark); L.box(lx, lz + 0.55, 1.0, 0.5, 0.05, 0.05, C.dark); L.box(lx, lz + 0.4, 0.98, 0.3, 0.14, 0.2, '#ffd23f');
}
export const dockFp = (n) => [-n / 2 - 0.4, n / 2 + 0.6, -0.2, 2.0];
export function dock(L, n = 5) {
  const W = n;
  L.box(0, 0.9, 0.01, W + 0.6, 0.03, 2.2, '#4a4f57');                                 // dark paving slab (marks the point)
  L.box(0, -0.15, 0.01, W + 0.6, 0.03, 0.08, C.orange, true);                         // kerb-side LED line
  for (let i = 0; i < n; i++) { const x = -W / 2 + 0.5 + i; L.box(x, 0.15, 0.04, 0.08, 0.7, 0.08, C.steel); if (i % 5 !== 3) bike(L, x, 1.0, i % 2 ? C.orange : C.white); }
  L.box(W / 2 + 0.3, 0.1, 0.04, 0.1, 2.3, 0.1, C.dark); L.sign(W / 2 + 0.3, 0.17, 2.1, 1.0, 0.5, SIGN.bike); L.sign(W / 2 + 0.3, 0.03, 2.1, 1.0, 0.5, SIGN.bike, true);
}

/** night-market gate: two posts + lintel across an aisle of width w (local x), signs on both faces */
export function gate(L, w) {
  const hw = w / 2 + 0.4;
  for (const x of [-hw, hw]) { L.box(x, 0, 0, 0.5, 4.6, 0.5, C.red); L.box(x, 0, 0, 0.8, 0.3, 0.8, C.granite); }
  L.box(0, 0, 4.1, hw * 2 + 0.9, 0.55, 0.6, '#7a0f12'); L.box(0, 0, 4.65, hw * 2 + 1.3, 0.14, 0.8, '#d6a21e');
  L.sign(0, 0.31, 3.2, 5.0, 2.5, SIGN.market); L.sign(0, -0.31, 3.2, 5.0, 2.5, SIGN.market, true);
  for (const x of [-hw + 0.9, hw - 0.9]) { L.cyl(x, 0.35, 3.2, 0.3, 0.8, C.red, false, true); L.cyl(x, 0.35, 3.3, 0.31, 0.6, C.glowR, true, true); }
}
/** a span of string lights across an aisle (local x), at height y */
export function stringLights(L, w, y = 3.4, n = 7) {
  L.box(0, 0, y, w, 0.025, 0.025, '#222');
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; L.box(x, 0, y - 0.18 - (i % 2) * 0.08, 0.16, 0.2, 0.16, i % 3 ? C.glowO : C.glowR, true); }
}

/** coach-station sidewalk furniture */
export function totem(L, cell) {          // 1.2 x 0.4 wayfinding pylon with an LED rim
  L.box(0, 0, 0, 1.2, 0.15, 0.5, C.granite); L.box(0, 0, 0.15, 1.1, 3.3, 0.3, C.navy); L.box(0, 0, 3.45, 1.14, 0.08, 0.34, C.steel);
  L.box(0, 0, 3.53, 0.9, 0.05, 0.1, '#7be8ff', true); L.box(-0.57, 0, 0.3, 0.03, 3.0, 0.32, '#7be8ff', true); L.box(0.57, 0, 0.3, 0.03, 3.0, 0.32, '#7be8ff', true);
  L.sign(0, 0.16, 2.3, 1.0, 0.5, cell); L.sign(0, -0.16, 2.3, 1.0, 0.5, cell, true);
  L.sign(0, 0.16, 1.4, 1.0, 0.5, SIGN.hall); L.sign(0, -0.16, 1.4, 1.0, 0.5, SIGN.hall, true);
}
export function shelter(L, w = 5) {       // bus / coach shelter open to +z, glass back
  L.box(0, -0.9, 0, w, 2.4, 0.06, '#9fc4d4'); L.box(0, 0, 2.5, w + 0.4, 0.12, 2.0, C.navy); L.box(0, 0.95, 2.45, w + 0.4, 0.22, 0.08, C.orange, true);
  for (const x of [-w / 2, w / 2]) L.box(x, -0.9, 0, 0.08, 2.5, 0.08, C.steel);
  L.box(0, -0.65, 0.45, w - 0.8, 0.06, 0.45, C.steel); L.box(0, -0.8, 0, w - 0.8, 0.45, 0.04, C.steel);
  L.sign(w / 2 - 0.8, -0.86, 1.5, 1.2, 0.6, SIGN.coach);
}
export function trolleys(L, n = 4) {     // luggage trolley rank
  for (let i = 0; i < n; i++) {
    const x = -n * 0.35 + i * 0.7;
    L.box(x, 0, 0.12, 0.55, 0.05, 0.9, C.steel); L.box(x, -0.4, 0.12, 0.55, 0.9, 0.04, C.steel); L.box(x, -0.42, 0.95, 0.55, 0.05, 0.05, C.dark);
    for (const dz of [-0.35, 0.35]) for (const dx of [-0.22, 0.22]) L.cyl(x + dx, dz, 0, 0.06, 0.12, C.dark);
  }
}
export function ticketMachines(L) {       // two self-service kiosks
  for (const x of [-0.7, 0.7]) { L.box(x, 0, 0, 0.9, 1.9, 0.5, '#e6e9ec'); L.box(x, 0.26, 1.1, 0.7, 0.45, 0.05, '#103a5a'); L.box(x, 0.26, 1.15, 0.6, 0.35, 0.02, '#7be8ff', true); L.box(x, 0, 1.9, 0.9, 0.12, 0.6, C.teal); }
}
export function queueRail(L, n = 6) {    // taxi queue stanchions with bands
  for (let i = 0; i <= n; i++) L.cyl(-n * 0.5 + i, 0, 0, 0.04, 0.9, C.steel);
  L.box(0, 0, 0.8, n, 0.05, 0.03, C.red); L.box(0, 0, 0.5, n, 0.05, 0.03, C.red);
}
