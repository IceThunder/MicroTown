// MC 中央区: geometry builder (vertex-coloured, merged into 1-2 meshes) + CBD street-furniture parts.
// Local frame of a placement: u runs along the road, v points from the road centre line outward (toward the buildings).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { S } from '../../core/i18n.js';

export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.m = new THREE.Matrix4(); this.n3 = new THREE.Matrix3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.c = new THREE.Color(); this.cache = new Map(); }
  _src(geo) { // non-indexed position+normal arrays, cached per geometry
    let c = this.cache.get(geo); if (c) return c;
    const g = geo.index ? geo.toNonIndexed() : geo; c = { p: g.attributes.position.array, n: g.attributes.normal.array }; this.cache.set(geo, c); return c;
  }
  /** add a geometry (centred at origin) at world pos with euler rotation (rx,ry,rz), scale and colour; baked straight into the arrays */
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

const BOX = new THREE.BoxGeometry(1, 1, 1), CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8), CYL12 = new THREE.CylinderGeometry(1, 1, 1, 12);
const ICO0 = new THREE.IcosahedronGeometry(1, 0), ICO1 = new THREE.IcosahedronGeometry(1, 1), TOR = new THREE.TorusGeometry(1, 0.06, 6, 20), TORT = new THREE.TorusGeometry(1, 0.012, 4, 40);

/** Placement frame: world(u,v) -> [x,z]; boxes are given in local extents. */
export class Frame {
  constructor(B, E, vert, o, s, y) { this.B = B; this.E = E; this.vert = vert; this.o = o; this.s = s; this.y = y; }
  w(u, v) { return this.vert ? [this.o + this.s * v, u] : [u, this.o + this.s * v]; }
  /** colour box: centre (u,v), base y0 (relative to frame y), local sizes */
  box(u, v, y0, lu, h, lv, col, E = false, ry = 0) {
    const [x, z] = this.w(u, v), sw = this.vert ? lv : lu, sd = this.vert ? lu : lv;
    (E ? this.E : this.B).add(BOX, x, this.y + y0 + h / 2, z, col, 0, ry, 0, sw, h, sd);
  }
  cyl(u, v, y0, r, h, col, E = false, hi = false) { const [x, z] = this.w(u, v); (E ? this.E : this.B).add(hi ? CYL12 : CYL8, x, this.y + y0 + h / 2, z, col, 0, 0, 0, r, h, r); }
  /** wheel: disc with axis along local v */
  wheel(u, v, y, r, th, col) { const [x, z] = this.w(u, v); this.B.add(CYL12, x, this.y + y, z, col, this.vert ? 0 : Math.PI / 2, 0, this.vert ? Math.PI / 2 : 0, r, th, r); }
  ball(u, v, y, r, col, fine = false, sy = 1) { const [x, z] = this.w(u, v); this.B.add(fine ? ICO1 : ICO0, x, this.y + y, z, col, 0, 0.5, 0, r, r * sy, r); }
  /** flat thin LED ring lying on the ground */
  halo(u, v, y, r, col) { const [x, z] = this.w(u, v); this.E.add(TORT, x, this.y + y, z, col, Math.PI / 2, 0, 0, r, r, 1.5); }
  ring(u, v, y, r, col, E = false, rx = Math.PI / 2, ry = 0) { const [x, z] = this.w(u, v); (E ? this.E : this.B).add(TOR, x, this.y + y, z, col, rx, ry, 0, r, r, r * 1.6); }
}

export const C = {
  steel: '#8b9298', dark: '#2c3238', stone: '#c9c5bb', granite: '#5d6168', green: '#4f9a55', green2: '#3f8a4a', wood: '#a47a52',
  trunk: '#6b5a48', teal: '#1fb5a6', orange: '#ff8a2a', yellow: '#f6c320', white: '#eef0f2', gold: '#d6b25e', navy: '#1c2f4f',
  ledC: '#7be8ff', ledW: '#fff6e0', ledM: '#ff6bd0', ledA: '#ffb347',
};

// ---- single parts ----
export function lightColumn(F, u, v, hue = C.ledC) {
  F.cyl(u, v, 0, 0.2, 0.18, C.dark, false, true); F.cyl(u, v, 0.18, 0.07, 4.2, C.steel);
  F.box(u, v, 1.9, 0.16, 1.9, 0.16, hue, true);          // vertical LED strip
  F.box(u, v, 3.85, 0.4, 0.1, 0.4, C.dark);
}
export function bollard(F, u, v, hue = C.ledW) { F.cyl(u, v, 0, 0.09, 0.8, C.dark); F.cyl(u, v, 0.62, 0.095, 0.07, hue, true); }
export function planter(F, u, v, lu = 2, lv = 0.8) {
  F.box(u, v, 0, lu, 0.55, lv, C.stone); F.box(u, v, 0.04, lu + 0.03, 0.05, lv + 0.03, C.ledW, true); F.box(u, v, 0.55, lu - 0.2, 0.12, lv - 0.2, C.green2);
  const n = Math.max(2, Math.round(lu / 0.9));
  for (let i = 0; i < n; i++) F.ball(u - (lu - 0.9) / 2 + i * (lu - 0.9) / (n - 1), v, 0.95, 0.38, i % 2 ? C.green : C.green2, false, 0.9);
}
export function treePit(F, u, v, s = 1) {
  F.box(u, v, 0.01, 1.2, 0.04, 1.2, C.granite); F.cyl(u, v, 0, 0.1 * s, 2.6, C.trunk);
  F.ball(u, v, 3.3 * s, 1.35 * s, C.green, true, 0.85); F.ball(u + 0.5, v, 2.7 * s, 0.8 * s, C.green2);
}
export function bench(F, u, v, lu = 1.7) { // back towards +v (the buildings)
  F.box(u, v, 0.42, lu, 0.06, 0.5, C.wood); F.box(u, v + 0.22, 0.6, lu, 0.4, 0.05, C.wood);
  F.box(u, v, 0.38, lu - 0.1, 0.03, 0.4, C.ledW, true); F.box(u - lu / 2 + 0.12, v, 0, 0.06, 0.42, 0.45, C.dark); F.box(u + lu / 2 - 0.12, v, 0, 0.06, 0.42, 0.45, C.dark);
}
function bike(F, u, v, col) { // parallel to the kerb, axis along u
  F.wheel(u - 0.55, v, 0.33, 0.33, 0.05, C.dark); F.wheel(u + 0.55, v, 0.33, 0.33, 0.05, C.dark);
  F.box(u, v, 0.45, 1.0, 0.05, 0.05, col); F.box(u + 0.1, v, 0.3, 0.06, 0.4, 0.05, col); F.box(u + 0.5, v, 0.75, 0.05, 0.4, 0.05, col);
  F.box(u - 0.2, v, 0.85, 0.3, 0.05, 0.12, C.dark); F.box(u + 0.5, v, 1.05, 0.05, 0.05, 0.5, C.dark);
}
export function bikeDock(F, u, v, n = 4) {
  const L = n * 1.5;
  F.box(u, v, 0.01, L, 0.04, 0.7, C.granite); F.box(u, v + 0.3, 0.02, L, 0.03, 0.05, C.teal, true);
  for (let i = 0; i < n; i++) {
    const uu = u - L / 2 + 0.75 + i * 1.5;
    F.box(uu - 0.75, v - 0.25, 0.05, 0.08, 0.9, 0.1, C.teal); if (i % 3 !== 2) bike(F, uu, v, i % 2 ? C.teal : C.white);
  }
  F.box(u + L / 2 - 0.1, v - 0.25, 0.05, 0.08, 0.9, 0.1, C.teal); return { lu: L, lv: 0.8 };
}
function ebike(F, u, v) {
  F.wheel(u - 0.6, v, 0.27, 0.27, 0.07, C.dark); F.wheel(u + 0.6, v, 0.27, 0.27, 0.07, C.dark);
  F.box(u, v, 0.28, 1.1, 0.14, 0.22, C.yellow); F.box(u + 0.5, v, 0.42, 0.1, 0.55, 0.2, C.dark); F.box(u + 0.5, v, 0.95, 0.06, 0.06, 0.5, C.dark);
  F.box(u - 0.45, v, 0.45, 0.5, 0.5, 0.5, C.yellow); F.box(u - 0.45, v, 0.92, 0.5, 0.04, 0.5, C.orange); F.box(u + 0.1, v, 0.42, 0.45, 0.08, 0.26, C.dark);
}
export function riderArea(F, u, v, n = 4) { // 骑手驿站: painted slab, e-bikes, rack & lamp post
  const L = n * 1.5 + 1.2;
  F.box(u, v, 0.01, L, 0.04, 1.5, C.yellow); F.box(u, v, 0.03, L - 0.3, 0.03, 1.3, '#d8ad1c');
  for (let i = 0; i < n; i++) ebike(F, u - L / 2 + 1.5 + i * 1.5, v);
  F.box(u + L / 2 - 0.3, v + 0.5, 0, 0.08, 2.2, 0.08, C.dark); F.box(u + L / 2 - 0.3, v + 0.5, 2.1, 0.7, 0.2, 0.08, C.orange, true);
  return { lu: L, lv: 1.6 };
}
export function totem(F, u, v, cell, scr) { // wayfinding slab with two screens (faces ±v); scr(list) records quads
  F.box(u, v, 0, 0.9, 0.12, 0.4, C.dark); F.box(u, v, 0.12, 0.8, 2.5, 0.2, C.navy); F.box(u, v, 2.62, 0.84, 0.06, 0.24, C.steel);
  F.box(u, v, 2.7, 0.5, 0.05, 0.06, C.ledC, true); F.box(u - 0.41, v, 0.3, 0.025, 2.2, 0.22, C.ledC, true); F.box(u + 0.41, v, 0.3, 0.025, 2.2, 0.22, C.ledC, true);
  for (const sg of [-1, 1]) { const [x, z] = F.w(u, v + sg * 0.101); const [nx, nz] = F.vert ? [F.s * sg, 0] : [0, F.s * sg]; scr.push({ x, y: F.y + 1.4, z, nx, nz, w: 0.7, h: 2.2, cell }); }
  return { lu: 0.9, lv: 0.4 };
}
export function sculpture(F, u, v, k = 0) { // abstract public art: twisted stacked slabs + ring on a plinth
  F.cyl(u, v, 0, 1.9, 0.35, C.granite, false, true); F.cyl(u, v, 0.35, 1.5, 0.15, C.stone, false, true);
  F.halo(u, v, 0.37, 1.72, C.gold); const [x, z] = F.w(u, v), B = F.B;
  if (k % 2 === 0) { // twisted tower of rotated slabs
    for (let i = 0; i < 7; i++) B.add(BOX, x, F.y + 0.7 + i * 0.7, z, i % 2 ? C.gold : C.steel, 0, i * 0.34, 0, 1.6 - i * 0.12, 0.45, 0.5);
    F.ring(u, v, 5.9, 0.9, C.gold, true, 0, 0.6);
  } else { // interlocking rings + sphere
    F.ring(u, v, 2.6, 1.9, C.steel, false, 0, 0); F.ring(u, v, 2.6, 1.9, C.gold, true, 0, Math.PI / 2); F.ring(u, v, 2.6, 1.9, C.steel, false, Math.PI / 2, 0);
    F.ball(u, v, 2.6, 0.7, C.white, true);
  }
}
export function kiosk(F, u, v, cell, scr) { // 报刊亭 / newsstand: 2.4 x 2.0 box, awning, counter, rack
  F.box(u, v, 0, 2.4, 0.15, 2.0, C.granite); F.box(u, v, 0.15, 2.2, 2.2, 1.8, '#dfe3e6'); F.box(u, v - 0.05, 0.9, 2.3, 0.08, 1.9, C.dark);
  F.box(u, v, 2.35, 2.7, 0.12, 2.3, C.teal); F.box(u, v - 1.05, 2.34, 2.5, 0.12, 0.05, C.ledW, true);
  F.box(u, v - 1.0, 0.15, 2.0, 0.9, 0.1, C.dark); F.box(u - 0.6, v - 1.05, 1.25, 0.6, 0.9, 0.04, C.orange); F.box(u + 0.5, v - 1.05, 1.25, 0.6, 0.9, 0.04, C.ledC, true);
  const [x, z] = F.w(u, v - 1.17), [nx, nz] = F.vert ? [-F.s, 0] : [0, -F.s]; scr.push({ x, y: F.y + 2.62, z, nx, nz, w: 2.0, h: 0.5, cell, wide: true });
}

// ---- text atlas (i18n at build time; fictional names only) ----
export const CELLS = { portrait: 4, wide: 2 };
export function makeAtlas() {
  if (typeof document === 'undefined') return null;
  const W = 1024, H = 640, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  // text is painted right after the build step (keeps refine() fast)
  setTimeout(() => { paint(cv.getContext('2d'), W, H); t.needsUpdate = true; }, 0);
  return t;
}
function paint(g, W, H) {
  g.fillStyle = '#10223f'; g.fillRect(0, 0, W, H);
  const FONT = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
  const port = [
    [S('中央站', 'Central Stn', '中央駅'), S('地铁 · 高铁 →', 'Metro · Rail →', '地下鉄 →'), '#7be8ff'],
    [S('云骑单车', 'CloudBike', '雲騎シェア'), S('还车点 前方 50 米', 'Dock 50 m ahead', '前方50m'), '#1fe0c8'],
    [S('骑手驿站', 'Rider Hub', 'ライダー休憩所'), S('休息 · 充电 · 饮水', 'Rest · Charge · Water', '休憩・充電'), '#ffd23f'],
    [S('金融街', 'Finance Row', '金融街'), S('云顶 · 星河 · 极光', 'Skytop · Galaxy · Aurora', '雲頂・星河'), '#ff9de2'],
  ];
  port.forEach(([a, b, col], i) => {
    const x = i * 256; g.fillStyle = '#10223f'; g.fillRect(x, 0, 256, 512);
    g.fillStyle = col; g.fillRect(x + 12, 12, 232, 8); g.fillRect(x + 12, 492, 232, 8);
    g.textAlign = 'center'; g.fillStyle = col; g.font = `bold 52px ${FONT}`; g.fillText(a, x + 128, 150, 224);
    g.fillStyle = '#ffffff'; g.font = `600 26px ${FONT}`; g.fillText(b, x + 128, 210, 224);
    g.fillStyle = col; g.font = `bold 110px ${FONT}`; g.fillText(['↗', '▣', '⚡', '◆'][i], x + 128, 380);
  });
  const wide = [[S('报刊亭', 'Newsstand', '売店'), '#ffd23f'], [S('便民服务', 'City Service', '市民サービス'), '#7be8ff']];
  wide.forEach(([a, col], i) => {
    const x = i * 512; g.fillStyle = '#10223f'; g.fillRect(x, 512, 512, 128); g.fillStyle = col; g.fillRect(x, 512, 512, 6);
    g.textAlign = 'center'; g.font = `bold 70px ${FONT}`; g.fillText(a, x + 256, 600, 480);
  });
}
export function screenGeometry(list) {
  const W = 1024, H = 640, parts = [];
  for (const s of list) {
    const g = new THREE.PlaneGeometry(s.w, s.h), uv = g.attributes.uv;
    const [x, y, w, h] = s.wide ? [s.cell * 512, 512, 512, 128] : [s.cell * 256, 0, 256, 512];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / W, 1 - (y + (1 - uv.getY(i)) * h) / H);
    g.rotateY(Math.atan2(s.nx, s.nz)); g.translate(s.x, s.y, s.z); parts.push(g);
  }
  if (!parts.length) return null;
  const m = mergeGeometries(parts, false); parts.forEach(p => p.dispose()); return m;
}
