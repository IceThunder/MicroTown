// SE 港东区: geometry toolkit (vertex-coloured Builder, rotated Local frame, text-atlas signs/murals) + industrial / logistics parts
// (mural fences, pipe racks, container yards, truck waiting areas), estuary-park edge props and Taoist incense-street parts.
// Local frame of a part: +z = front (faces the street / aisle), +x runs along the front, origin on the ground.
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
  pipeX(x0, x1, lz, y, r, col) { const [x, z] = this.w((x0 + x1) / 2, lz); this.B.add(CYL8, x, this.y + y, z, col, 0, this.ry, Math.PI / 2, r, x1 - x0, r); }   // pipe along local x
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
  steel: '#8b9298', dark: '#2c3238', concrete: '#c8c6bf', concrete2: '#aeb0ad', asphalt: '#45494f', white: '#eef0f2', wood: '#a47a52', woodD: '#7a5636',
  red: '#c8302a', redD: '#8a1f1c', gold: '#d6a21e', green: '#3f8a52', reed: '#b9a85a', reed2: '#8aa05a', cypress: '#2f5a3a', bamboo: '#6aa04a', stone: '#b8b4aa', stoneD: '#7b7a76',
  glowW: '#fff0c8', glowR: '#ff4a2a', glowO: '#ffb347', glowRed: '#d41f1f',
};
export const BOXC = ['#c0392b', '#2b6cb0', '#e07b1f', '#2f855a', '#7a8288', '#d4a017', '#e8e6df', '#6b3fa0'];

// ---------------- sign / mural atlas (grid of 256x128 cells; text resolved at build time via S(); painted right after refine) ----------------
export const CELL_W = 256, CELL_H = 128, COLS = 4, ROWS = 4;
const SIGNS = [
  [['紫云观', 'Ziyun Taoist Temple', '紫雲観'], '#7a0f12', '#ffd95a'],
  [['香火街', 'Incense Street', '香火街'], '#5a1010', '#ffe08a'],
  [['香烛', 'Incense & Candles', '線香とろうそく'], '#a31f1a', '#ffe9a8'],
  [['平安符', 'Blessing Charms', 'お守り'], '#c8302a', '#fff0c0'],
  [['素斋', 'Vegetarian Meals', '精進料理'], '#2f5a3a', '#fff0c0'],
  [['安全生产', 'Safety First', '安全第一'], '#f0c000', '#1a1a1a'],
  [['港东物流', 'Gangdong Logistics', '港東物流'], '#13427a', '#ffffff'],
  [['卸货区', 'Loading Bay', '荷捌き場'], '#e8620c', '#ffffff'],
  [['车辆等候区', 'Truck Waiting Area', '車両待機場'], '#1f5b3a', '#ffffff'],
  [['河口湿地', 'Estuary Wetland', '河口湿地'], '#1d6a4a', '#e6fff0'],
  [['观鸟台', 'Bird Hide', '探鳥台'], '#40603a', '#ffffff'],
  [['mural:harbour', 'Gangdong Port', ''], '#1b5a8a', '#ffffff'],
  [['mural:gear', 'Made in Gangdong', ''], '#e8a020', '#1a1a1a'],
  [['mural:waves', 'Estuary Gateway', ''], '#176a82', '#ffffff'],
  [['厂区重地', 'Staff Only', '関係者以外立入禁止'], '#7a2020', '#ffffff'],
  [['道法自然', 'The Way Follows Nature', '道は自然に従う'], '#2a2a2a', '#e8c860'],
];
export const SIGN = { temple: 0, incenseSt: 1, incense: 2, charm: 3, veg: 4, safety: 5, logistics: 6, bay: 7, wait: 8, wetland: 9, hide: 10, m1: 11, m2: 12, m3: 13, staff: 14, dao: 15 };
export const MURALS = [11, 12, 13, 5, 6, 14];

export function makeAtlas() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = CELL_W * COLS; cv.height = CELL_H * ROWS;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const labels = SIGNS.map(([n, bg, fg]) => [n[0].startsWith('mural:') ? n[0] : S(...n), S(n[1], n[0], n[1]), bg, fg]);
  setTimeout(() => {
    const g = cv.getContext('2d'), FONT = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
    labels.forEach(([a, b, bg, fg], i) => {
      const x = (i % COLS) * CELL_W, y = Math.floor(i / COLS) * CELL_H;
      g.save(); g.beginPath(); g.rect(x, y, CELL_W, CELL_H); g.clip(); g.translate(x, y);
      g.fillStyle = bg; g.fillRect(0, 0, CELL_W, CELL_H);
      if (a === 'mural:harbour') {          // sky, sea, container ship, crane
        const sk = g.createLinearGradient(0, 0, 0, 80); sk.addColorStop(0, '#7ec8f0'); sk.addColorStop(1, '#e8f4ff'); g.fillStyle = sk; g.fillRect(0, 0, CELL_W, 84);
        g.fillStyle = '#1d6fa5'; g.fillRect(0, 84, CELL_W, 44); g.fillStyle = '#3a8fc0'; for (let k = 0; k < 8; k++) g.fillRect(10 + k * 32, 94 + (k % 3) * 9, 20, 3);
        g.fillStyle = '#3a3f46'; g.fillRect(30, 62, 150, 22); g.fillStyle = '#c0392b'; g.fillRect(40, 48, 26, 14); g.fillStyle = '#2b6cb0'; g.fillRect(66, 48, 26, 14); g.fillStyle = '#e0a020'; g.fillRect(92, 48, 26, 14); g.fillStyle = '#e8e6df'; g.fillRect(150, 36, 24, 26);
        g.strokeStyle = '#d6402a'; g.lineWidth = 5; g.beginPath(); g.moveTo(200, 84); g.lineTo(200, 16); g.lineTo(240, 16); g.moveTo(240, 16); g.lineTo(240, 36); g.stroke();
        g.fillStyle = '#fff'; g.font = `bold 22px ${FONT}`; g.textAlign = 'center'; g.fillText(S('港东 · 通江达海', 'Gangdong Port', '港東港'), 128, 118, 230);
      } else if (a === 'mural:gear') {
        g.fillStyle = '#1a1a1a'; for (const [cx, cy, r] of [[70, 62, 40], [150, 40, 26], [200, 84, 34]]) { g.beginPath(); for (let k = 0; k < 24; k++) { const an = k * Math.PI / 12, rr = r + (k % 2 ? 0 : 7); g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); } g.closePath(); g.fill(); g.fillStyle = '#e8a020'; g.beginPath(); g.arc(cx, cy, r * 0.35, 0, 7); g.fill(); g.fillStyle = '#1a1a1a'; }
        g.font = `bold 24px ${FONT}`; g.textAlign = 'center'; g.fillText(S('制造 · 港东', 'Made in Gangdong', '港東製'), 128, 120, 236);
      } else if (a === 'mural:waves') {
        g.fillStyle = '#e8f4ff'; g.fillRect(0, 0, CELL_W, 70);
        g.fillStyle = '#176a82'; g.fillRect(0, 70, CELL_W, 58);
        g.strokeStyle = '#fff'; g.lineWidth = 3; for (let r = 0; r < 4; r++) { g.beginPath(); for (let k = 0; k <= 256; k += 4) g.lineTo(k, 80 + r * 12 + Math.sin(k / 14 + r) * 4); g.stroke(); }
        g.fillStyle = '#fff'; for (const [cx, cy] of [[50, 36], [130, 24], [200, 44]]) { g.beginPath(); g.moveTo(cx - 18, cy); g.quadraticCurveTo(cx, cy - 16, cx + 18, cy); g.quadraticCurveTo(cx, cy - 6, cx - 18, cy); g.fill(); }
        g.fillStyle = '#fff'; g.font = `bold 22px ${FONT}`; g.textAlign = 'center'; g.fillText(S('河口 · 江海之门', 'Estuary Gateway', '河口'), 128, 28 + 0, 230);
      } else {
        g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(5, 5, CELL_W - 10, CELL_H - 10);
        g.textAlign = 'center'; g.fillStyle = fg; g.font = `bold ${a.length > 5 ? 40 : 56}px ${FONT}`; g.fillText(a, CELL_W / 2, 72, CELL_W - 24);
        if (b !== a) { g.font = `600 20px ${FONT}`; g.fillText(b, CELL_W / 2, 108, CELL_W - 24); }
      }
      g.restore();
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

// ---------------- industrial parts ----------------
/** mural fence run of length len along local x (front +z = street side), murals every ~6 m */
export function fence(L, len, k0 = 0) {
  L.box(len / 2, 0, 0, len, 2.4, 0.3, C.concrete); L.box(len / 2, 0, 2.4, len, 0.12, 0.42, C.concrete2);
  const n = Math.max(1, Math.round(len / 6)), w = len / n;
  for (let i = 0; i < n; i++) L.sign(w * (i + 0.5), 0.17, 1.25, w - 0.2, 2.0, MURALS[(k0 + i) % MURALS.length]);
  for (let x = 0; x <= len + 0.01; x += 6) L.box(x, 0, 0, 0.4, 2.55, 0.5, C.concrete2);     // pilasters
}
/** pipe rack: n spans of 8 m along local x; posts + cross beams + 4 pipes at two levels */
export const RACK_SPAN = 8;
export function pipeRack(L, n, seed = 0) {
  const len = n * RACK_SPAN, cols = [C.steel, '#2b6cb0', '#d4a017', C.red, '#9aa3a8'];
  for (let i = 0; i <= n; i++) { const x = i * RACK_SPAN; L.box(x, -0.7, 0, 0.35, 5.6, 0.35, '#5b6670'); L.box(x, 0.7, 0, 0.35, 5.6, 0.35, '#5b6670'); L.box(x, 0, 4.6, 0.3, 0.3, 1.8, '#5b6670'); L.box(x, 0, 5.5, 0.3, 0.3, 1.8, '#5b6670'); }
  for (let k = 0; k < 4; k++) { const z = -0.7 + k * 0.47, y = k < 2 ? 4.9 : 5.8; L.pipeX(0, len, z, y, 0.22 + (k % 2) * 0.07, cols[(seed + k) % cols.length]); }
  L.pipeX(0, len, 0, 6.15, 0.14, '#555'); L.box(len / 2, 0, 6.3, 0.1, 0.1, 0.1, C.glowRed, true);
  for (let i = 1; i < n; i += 3) { const x = i * RACK_SPAN + 4; L.box(x, 0, 5.4, 0.4, 0.5, 0.4, '#d8d8d0'); }      // valves
  L.box(0, 0, 6.2, 0.16, 0.16, 0.16, C.glowRed, true); L.box(len, 0, 6.2, 0.16, 0.16, 0.16, C.glowRed, true);
}
/** container of 12.2 x 2.4 x 2.6 laid along local x, centred, at height y0 */
export function container(L, lx, lz, y0, col) {
  L.box(lx, lz, y0, 12.2, 2.6, 2.4, col); L.box(lx, lz, y0 + 2.6, 12.0, 0.06, 2.2, '#222');
  for (let i = -4; i <= 4; i += 4) L.box(lx + i, lz, y0 + 0.2, 0.08, 2.2, 2.5, '#1d1d1d');
  L.box(lx + 6.12, lz, y0 + 0.1, 0.06, 2.4, 2.2, '#2a2a2a');
}
/** container yard: nz rows of nx containers (12.2 m each) in stacks of 1..3 */
export function yard(L, nx, nz, rnd) {
  let hmax = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const hgt = 1 + Math.floor(rnd() * 3), col = BOXC[Math.floor(rnd() * BOXC.length)]; hmax = Math.max(hmax, hgt);
    for (let h = 0; h < hgt; h++) container(L, i * 12.6, j * 2.8, h * 2.66, h % 2 ? BOXC[Math.floor(rnd() * BOXC.length)] : col);
  }
  return hmax * 2.66 + 0.1;
}
export function floodMast(L, lx, lz) { L.box(lx, lz, 0, 0.3, 11, 0.3, C.steel); L.box(lx, lz, 10.6, 1.6, 0.5, 0.5, C.glowW, true); L.box(lx, lz, 10.5, 1.8, 0.15, 0.7, '#333'); }
/** truck waiting area parts: tractor + 13 m trailer (heading +z) */
export function truck(L, lx, lz, col) {
  L.box(lx, lz + 6.5, 0.5, 2.5, 2.4, 2.2, col); L.box(lx, lz + 7.2, 1.7, 2.3, 1.1, 1.1, '#bcd2e0'); L.box(lx, lz + 5.5, 0.45, 2.5, 0.4, 2.0, '#222');
  L.box(lx, lz - 1.3, 0.6, 2.5, 2.9, 13, '#e8e8e2'); L.box(lx, lz - 1.3, 0.35, 2.4, 0.3, 11, '#333');
  for (const dz of [-5.5, -4.2, 5.9]) for (const dx of [-1.1, 1.1]) L.cyl(lx + dx, lz + dz, 0, 0.5, 0.3, '#1a1a1a');
  L.box(lx, lz + 7.62, 0.8, 1.6, 0.3, 0.1, C.glowW, true);
}
export function gatehouse(L) { L.box(0, 0, 0, 3, 2.8, 3, '#dcdad2'); L.box(0, 0, 2.8, 3.8, 0.2, 3.8, C.red); L.box(0, 1.55, 1.2, 2.2, 1.0, 0.05, '#8fc0e0'); L.box(0, 1.5, 0, 3.2, 0.2, 0.05, C.glowW, true); }
export function barrier(L, w) { L.box(-w / 2, 0, 0, 0.3, 1.1, 0.3, C.dark); L.box(0, 0, 1.0, w, 0.1, 0.1, '#e8e8e2'); for (let i = 0; i < w; i += 1.2) L.box(-w / 2 + 0.6 + i, 0, 1.0, 0.6, 0.11, 0.11, C.red); }
export function bayLines(L, w, d, n) {          // white stall lines on an asphalt apron
  for (let i = 0; i <= n; i++) L.box(-w / 2 + i * w / n, 0, 0.02, 0.15, 0.02, d, C.white);
  L.box(0, 0, 0.02, w, 0.02, 0.15, C.white);
}

// ---------------- estuary park edge parts ----------------
export function boardwalk(L, len, wd = 2.2) {
  L.box(len / 2, 0, 0, len, 0.22, wd, C.wood);
  for (let x = 0; x <= len; x += 1.2) L.box(x, 0, 0, 0.06, 0.26, wd + 0.06, C.woodD);
  for (let x = 0; x <= len; x += 3) { for (const z of [-wd / 2 + 0.05, wd / 2 - 0.05]) L.box(x, z, 0.2, 0.1, 1.0, 0.1, C.woodD); }
  for (const z of [-wd / 2 + 0.05, wd / 2 - 0.05]) L.box(len / 2, z, 1.1, len, 0.08, 0.08, C.woodD);
}
export function reeds(L, rnd, n = 9) {
  for (let i = 0; i < n; i++) {
    const x = (rnd() - 0.5) * 3, z = (rnd() - 0.5) * 3, h = 1.4 + rnd() * 1.2, col = rnd() < 0.5 ? C.reed : C.reed2;
    L.cone(x, z, 0, 0.12, h, col); L.cone(x + 0.15, z + 0.1, 0, 0.1, h * 0.8, C.reed2);
    L.box(x, z, h - 0.1, 0.05, 0.35, 0.05, '#7a5a2a');
  }
}
export function birdHide(L, cell) {      // small timber hide with roof + sign, open to +z
  L.box(0, -1.4, 0, 4.2, 2.4, 0.15, C.woodD); for (const x of [-2.05, 2.05]) L.box(x, 0, 0, 0.15, 2.4, 3.0, C.woodD);
  L.box(0, 0, 2.4, 4.8, 0.2, 3.6, '#5b6a4a'); L.box(0, 1.2, 0, 3.0, 0.1, 0.5, C.wood); L.box(0, 1.2, 0.5, 3.0, 0.5, 0.1, C.wood);
  L.sign(0, -1.3, 1.0, 1.6, 0.8, cell);
}
export function estuarySign(L, cell) { L.box(-0.8, 0, 0, 0.12, 2.3, 0.12, C.woodD); L.box(0.8, 0, 0, 0.12, 2.3, 0.12, C.woodD); L.box(0, 0, 1.2, 1.8, 1.0, 0.1, '#e8f0e8'); L.sign(0, 0.06, 1.7, 1.7, 0.85, cell); L.sign(0, -0.06, 1.7, 1.7, 0.85, cell, true); }
export function lampPost(L) { L.cyl(0, 0, 0, 0.08, 4.2, C.dark); L.box(0, 0.3, 4.1, 0.15, 0.15, 0.7, C.dark); L.box(0, 0.6, 4.0, 0.3, 0.1, 0.3, C.glowW, true); }
export function benchP(L) { L.box(0, 0, 0.42, 1.7, 0.06, 0.5, C.wood); L.box(0, -0.22, 0.6, 1.7, 0.4, 0.05, C.wood); for (const x of [-0.7, 0.7]) L.box(x, 0, 0, 0.08, 0.42, 0.45, C.dark); }

// ---------------- Taoist incense-street parts (Chinese, no Japanese elements) ----------------
/** 牌坊: a three-bay timber-and-stone gate, opening along local x (width w), signs on both faces */
export function paifang(L, w = 8) {
  const hw = w / 2;
  for (const x of [-hw, -hw / 3, hw / 3, hw]) { L.box(x, 0, 0, 0.7, 0.5, 0.7, C.stoneD); L.cyl(x, 0, 0.5, 0.28, 5.4, C.redD); }
  L.box(0, 0, 4.9, w + 1.4, 0.4, 0.5, C.red); L.box(0, 0, 5.3, w + 1.0, 0.3, 0.6, C.gold); L.box(0, 0, 5.9, w + 2.0, 0.15, 1.2, '#1f3a2a');
  L.box(0, 0, 6.05, w + 1.2, 0.45, 0.8, '#2a5a3a'); L.box(0, 0, 4.1, w, 0.3, 0.45, C.red);
  L.box(0, 0, 6.5, 2.6, 0.5, 1.0, '#1f3a2a'); L.box(0, 0, 6.9, 1.2, 0.4, 0.8, C.gold);
  L.sign(0, 0.28, 4.45, 3.4, 1.0, SIGN.temple); L.sign(0, -0.28, 4.45, 3.4, 1.0, SIGN.temple, true);
  for (const x of [-hw + 0.5, hw - 0.5]) { L.cyl(x, 0.3, 3.7, 0.3, 0.55, C.red, false, true); L.cyl(x, 0.3, 3.8, 0.31, 0.4, C.glowRed, true, true); }
}
export function lions(L) { for (const x of [-1, 1]) { L.box(x * 1.1, 0, 0, 0.9, 0.6, 0.9, C.stoneD); L.box(x * 1.1, 0, 0.6, 0.6, 0.8, 0.6, C.stone); L.box(x * 1.1, 0.1, 1.2, 0.42, 0.42, 0.42, C.stone); L.cone(x * 1.1, 0.05, 1.5, 0.2, 0.3, C.stone); } }
export function incenseBurner(L) {     // big tripod cauldron with red glow
  L.box(0, 0, 0, 2.4, 0.5, 2.4, C.stoneD); L.box(0, 0, 0.5, 1.9, 0.3, 1.9, C.stone);
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0, 0.7]]) L.cyl(x, z, 0.8, 0.12, 0.9, '#3a3228');
  L.cyl(0, 0, 1.6, 0.9, 0.9, '#4a4036', false, true); L.cyl(0, 0, 2.5, 0.75, 0.08, C.glowRed, true, true);
  L.box(0, 0, 2.5, 0.12, 0.7, 0.12, C.glowO, true);
  L.box(-0.9, 0, 2.0, 0.2, 0.4, 0.2, '#3a3228'); L.box(0.9, 0, 2.0, 0.2, 0.4, 0.2, '#3a3228');
}
export function incenseStall(L, i) {     // 香烛摊: red awning, shelves of candles
  L.box(0, -0.7, 0, 3.0, 2.4, 0.08, C.redD); L.box(0, 0.1, 0, 2.8, 0.9, 0.8, '#6a2a1a'); L.box(0, 0.4, 0.9, 2.9, 0.06, 0.9, C.wood);
  for (const x of [-1.5, 1.5]) { L.box(x, -0.7, 0, 0.07, 2.3, 0.07, C.steel); L.box(x, 0.95, 0, 0.07, 2.3, 0.07, C.steel); }
  L.slab(0, 0.1, 2.3, 3.3, 0.06, 1.9, C.red, 0.1); L.slab(0, 0.1, 2.34, 3.0, 0.03, 1.9, C.gold, 0.1);
  for (let k = -1; k <= 1; k++) { L.box(k * 0.9, 0.5, 0.9, 0.3, 0.5, 0.3, C.red); L.box(k * 0.9, 0.5, 1.4, 0.1, 0.3, 0.1, C.glowO, true); }
  L.box(0, 0.95, 2.05, 3.2, 0.08, 0.08, C.glowW, true);
  L.sign(0, -0.65, 2.45, 1.6, 0.8, [SIGN.incense, SIGN.charm, SIGN.veg][i % 3]);
}
export function lanternString(L, w) {     // red lanterns along a string across local x
  L.box(0, 0, 4.0, w, 0.03, 0.03, '#222');
  const n = Math.round(w / 1.4);
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; L.cyl(x, 0, 3.4, 0.28, 0.6, C.glowRed, true, true); L.box(x, 0, 3.25, 0.05, 0.2, 0.05, C.gold); }
}
export function bagua(L) {      // paving disc: round stone with a ring and red/black taiji centre
  L.cyl(0, 0, 0, 5.6, 0.05, '#b9b3a4', false, true); L.cyl(0, 0, 0.05, 4.6, 0.03, '#8a8578', false, true); L.cyl(0, 0, 0.08, 2.4, 0.03, '#1f1f1f', false, true);
  L.box(0, 0.6, 0.11, 1.0, 0.03, 1.2, '#d8d4c8'); L.cyl(0, -0.6, 0.11, 0.55, 0.03, '#d8d4c8', false, true); L.cyl(0, 0.6, 0.11, 0.35, 0.03, '#1f1f1f', false, true);
}
export function cypress(L) { L.cyl(0, 0, 0, 0.18, 1.4, '#5a4a38'); L.cone(0, 0, 1.2, 1.1, 3.6, C.cypress); L.cone(0, 0, 3.4, 0.8, 2.6, '#3a6a44'); }
export function bambooClump(L, rnd) { for (let i = 0; i < 9; i++) { const x = (rnd() - 0.5) * 1.6, z = (rnd() - 0.5) * 1.6, h = 3.5 + rnd() * 2; L.cyl(x, z, 0, 0.05, h, C.bamboo); L.cone(x, z, h - 1.2, 0.35, 1.3, '#4f9040'); } }
