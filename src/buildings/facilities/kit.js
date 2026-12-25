// Tiny geometry kit for facilities: merged vertex-coloured buckets per chunk (solid / glow / sign) + instanced vehicles.
import * as THREE from 'three';
import { N, pair, cjkFont } from '../../core/i18n.js';
import { getRegion } from '../../core/region.js';
// sign text: primary = first line (active language), secondary = English / local companion line
const pickPrimary = (n) => pair(n)[0], pickSecondary = (n) => (getRegion().lang.startsWith('zh') ? n.en : pair(n)[0]);

export const CH = 1280, NCH = 3;
export const SIGN_CELLS = ['P', 'garage', 'ev', 'swap', 'express', 'logi', 'waste', 'clean', 'fuel', 'ebike', 'hub', 'evswap',
  'oil', 'oilp', 'oilshop', 'price', 'air', 'wash', 'evq', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'];
const COLS = 4, ROWS = 7;
const SIGN_TEXT = {
  P: ['P', N('停车场', 'PARKING', '駐車場'), '#1f4fa0'], garage: [N('P 停车楼', 'P GARAGE', 'P 駐車場'), N('立体停车楼', 'Parking Garage', '立体駐車場'), '#1f4fa0'],
  ev: ['EV', N('充电站', 'EV CHARGING', '充電スタンド'), '#17835a'], swap: [N('换电', 'SWAP', '換電'), N('换电站', 'Battery Swap', '電池交換所'), '#e07a10'],
  express: [N('快递驿站', 'PARCELS', '宅配'), N('快递驿站', 'Parcel Station', '宅配ステーション'), '#f2b705'],
  logi: [N('物流中转站', 'LOGISTICS', '物流'), N('物流中转站', 'Logistics Hub', '物流センター'), '#1b3b6b'],
  waste: [N('垃圾转运站', 'WASTE', 'ごみ中継所'), N('垃圾转运站', 'Waste Transfer', 'ごみ中継所'), '#3c6e47'],
  clean: [N('环卫车库', 'SANITATION', '清掃車庫'), N('环卫车库', 'Sanitation Depot', '清掃車庫'), '#2e7d4f'],
  fuel: [N('加油站', 'GAS', 'ガソリン'), N('加油站', 'Gas Station', 'ガソリンスタンド'), '#c4161c'],
  ebike: [N('电动车', 'E-BIKE', '電動自転車'), N('电动车充电停放', 'E-bike Parking', '充電可 Bike Parking'), '#2a74c8'],
  hub: [N('快递分拣', 'SORTING', '宅配仕分け'), N('快递中转站', 'Parcel Hub', '宅配仕分け'), '#e0891a'],
  evswap: [N('EV换电', 'EV SWAP', 'EV換電'), N('车用电池更换', 'Battery Swap', '車用電池交換'), '#17835a', 4.5],
  // fourth entry: width / height of the panel it is shown on (default 2)
  oil: [N('云岭能源', 'YUNLING ENERGY', '雲嶺エネルギー'), N('加油 · 便利 · 洗车', 'Fuel · Shop · Wash', '給油・売店・洗車'), '#17325c', 7.1], oilp: [N('云岭能源', 'YUNLING', '雲嶺'), N('加油站', 'Gas Station', '給油所'), '#17325c'],
  oilshop: [N('云岭便利店', 'YUNLING SHOP', '雲嶺ストア'), N('24 小时营业', 'Open 24 hours', '24時間営業'), '#d96a10', 8], price: [null],
  air: [N('充气', 'AIR', '空気'), N('免费', 'Free', '無料'), '#1f4fa0'], wash: [N('自动洗车', 'CAR WASH', '洗車'), N('驶入前请收后视镜', 'Fold your mirrors', 'ミラーを畳んで下さい'), '#1c6fa0', 4.2],
  evq: [N('快充站', 'FAST CHARGE', '急速充電'), N('仅限充电车辆停放', 'Charging vehicles only', '充電車両専用'), '#12806a', 5.6],
};
for (let i = 1; i < 10; i++) SIGN_TEXT['n' + i] = [String(i), '', '#17325c', 1.5];
const FUEL = [[N('92号', '92', 'レギュラー'), '7.68'], [N('95号', '95', 'ハイオク'), '8.17'], [N('98号', '98', 'プレミアム'), '9.21'], [N('柴油', 'Diesel', '軽油'), '7.32']];
const lin = new Map();
const rgb = (hex) => { let c = lin.get(hex); if (!c) { const t = new THREE.Color(hex); c = [t.r, t.g, t.b]; lin.set(hex, c); } return c; };

class Bucket { constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  geo(uv) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere(); return g;
  } }

const tplCache = {};
function tpl(key, mk) { if (!tplCache[key]) { let g = mk(); if (g.index) g = g.toNonIndexed(); tplCache[key] = g; } return tplCache[key]; }
const BOX = () => tpl('box', () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; });
const CYL = () => tpl('cyl', () => { const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1); g.translate(0, 0.5, 0); return g; });

export function signAtlas() {
  const cw = 256, ch = 128, cols = COLS, rows = ROWS;
  const cv = document.createElement('canvas'); cv.width = cw * cols; cv.height = ch * rows;
  const g = cv.getContext('2d');
  SIGN_CELLS.forEach((k, i) => {
    const ox = (i % cols) * cw, oy = Math.floor(i / cols) * ch, [a0, b0, bg, asp = 2] = SIGN_TEXT[k], sx = 2 / asp;      // sx: squeezed here, right on the panel
    if (k === 'price') {      // portrait panel 2.3 x 3.4
      g.fillStyle = '#10161f'; g.fillRect(ox, oy, cw, ch); g.textBaseline = 'middle';
      FUEL.forEach(([n, v], q) => { const y = oy + 16 + q * 32; g.save(); g.translate(ox, y); g.scale(2.95, 1); g.font = `bold 15px ${cjkFont()}`; g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.fillText(pickPrimary(n), 4, 0, 38); g.fillStyle = '#ffb02e'; g.textAlign = 'right'; g.font = 'bold 18px sans-serif'; g.fillText(v, 83, 0); g.restore(); if (q) { g.fillStyle = '#3a4656'; g.fillRect(ox, y - 16.5, cw, 1); } });
      return;
    }
    const a = typeof a0 === 'string' ? a0 : pickPrimary(a0), b = typeof b0 === 'string' ? b0 : pickSecondary(b0);
    g.fillStyle = bg; g.fillRect(ox, oy, cw, ch);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; if (asp === 2) g.strokeRect(ox + 5, oy + 5, cw - 10, ch - 10);
    g.fillStyle = k === 'express' ? '#1b1b1b' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(ox + cw / 2, oy); g.scale(sx, 1); const room = (cw - 20) / sx;
    if (asp > 3) { g.font = `bold 74px ${cjkFont()}`; g.fillText(a, 0, 50, room); g.font = `bold 27px ${cjkFont()}`; g.fillText(b, 0, 107, room); }
    else if (!b) { g.font = `bold 104px ${cjkFont()}`; g.fillText(a, 0, 68, room); }
    else { g.font = `bold ${a.length > 4 ? 46 : 62}px ${cjkFont()}`; g.fillText(a, 0, 48, room); g.font = `bold 26px ${cjkFont()}`; g.fillText(b, 0, 98, room); }
    g.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---- instanced vehicle / small object geometries (white body takes instance colour; dark parts stay dark)
function merge(parts) {
  const P = [], N = [], C = [];
  for (const [w, h, d, x, y, z, hex] of parts) {
    const g = BOX(), pa = g.attributes.position, na = g.attributes.normal, c = rgb(hex);
    for (let i = 0; i < pa.count; i++) {
      P.push(pa.getX(i) * w + x, pa.getY(i) * h + y, pa.getZ(i) * d + z); N.push(na.getX(i), na.getY(i), na.getZ(i)); C.push(c[0], c[1], c[2]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); return g;
}
const W = 0xffffff, DK = 0x1d2127, GL = 0x28323c;
export const INST_GEO = {
  container: () => merge([[2.4, 2.55, 6.0, 0, 0.0, 0, W], [2.45, 0.08, 6.05, 0, 0.3, 0, 0xcfcfcf], [2.45, 0.08, 6.05, 0, 1.7, 0, 0xcfcfcf]]),
  bin: () => merge([[1.1, 0.95, 0.9, 0, 0.1, 0, W], [1.16, 0.12, 0.95, 0, 1.0, 0, 0x3a3f45], [1.0, 0.1, 0.1, 0, 0.5, 0.45, 0x2a2e33]]),
};
const PARKED = { car: 'car', van: 'van', truck: 'semi', sweeper: 'sweeper' };      // drawn by src/traffic/parkedVehicles.js
export const PALETTE = { car: [0xf2f2f0, 0xd9dbdf, 0x31363d, 0x8d949c, 0xb8201f, 0x2a4f94, 0x3f7a5a, 0xc9b68f, 0x15191d, 0xe9e9e6, 0x7a4c32],
  van: [0xffffff, 0xf4f4f0, 0xe6a317, 0x2d6cc0, 0xd9d9d6, 0x3b8c4a], bike: [0xf2f2ee, 0xc8443e, 0x2f7fb8, 0x3a9c78, 0xe0ab2a, 0x2a2d32, 0x7a6fb0, 0xa9b0b6],
  container: [0xc9402a, 0x2a6fb8, 0xe09a22, 0x3b8c5a, 0x8d96a0, 0xd6d6d0, 0x6d3fa0], truck: [0xffffff, 0xe6e6e0, 0xc9402a, 0x2a6fb8, 0xdadada],
  sweeper: [0x2f8a52, 0xf2f2f0, 0xe2a31b, 0x3f7fc2], bin: [0x2f8a52, 0x2a6fb8, 0xc9a02a, 0x7a808a] };

export class FKit {
  constructor(rng) {
    this.rng = rng; this.chunks = new Map(); this.m = new THREE.Matrix4(); this.f = new THREE.Matrix4();
    this._q = new THREE.Quaternion(); this._qf = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._n = new THREE.Vector3(); this.tris = 0; this.colliders = []; this.props = [];
  }
  setFrame(cx, cz, rot, y0 = 0) {
    this.cx = cx; this.cz = cz; this.rot = rot; this.y0 = y0;
    const ix = THREE.MathUtils.clamp(Math.floor((cx + 1920) / CH), 0, NCH - 1), iz = THREE.MathUtils.clamp(Math.floor((cz + 1920) / CH), 0, NCH - 1);
    const key = ix + iz * NCH; let ch = this.chunks.get(key);
    if (!ch) { ch = { solid: new Bucket(), glow: new Bucket(), sign: new Bucket(), glass: new Bucket(), inst: {} }; this.chunks.set(key, ch); }
    this.ch = ch;
    this.f.compose(new THREE.Vector3(cx, y0, cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(1, 1, 1));
    this._qf.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
  }
  world(x, z) { const c = Math.cos(this.rot), s = Math.sin(this.rot); return [this.cx + x * c + z * s, this.cz - x * s + z * c]; }
  _put(b, g, x, y, z, sx, sy, sz, hex, ry = 0, rx = 0) {
    this._e.set(rx, ry, 0); this._q.setFromEuler(this._e);
    this.m.compose(this._p.set(x, y, z), this._q, this._s.set(sx, sy, sz)).premultiply(this.f);
    this._q.premultiply(this._qf);
    const pa = g.attributes.position, na = g.attributes.normal, c = rgb(hex), e = this.m.elements;
    for (let i = 0; i < pa.count; i++) {
      const px = pa.getX(i), py = pa.getY(i), pz = pa.getZ(i);
      b.p.push(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14]);
      this._n.set(na.getX(i), na.getY(i), na.getZ(i)).applyQuaternion(this._q); b.n.push(this._n.x, this._n.y, this._n.z);
      b.c.push(c[0], c[1], c[2]);
    }
    this.tris += pa.count / 3;
  }
  // base-anchored box centred on (x,z); glow -> emissive bucket
  box(x, y, z, w, h, d, hex, o = {}) { this._put(o.glow ? this.ch.glow : this.ch.solid, BOX(), x, y, z, w, h, d, hex, o.ry || 0, o.rx || 0); }
  cyl(x, y, z, r, h, hex, o = {}) { this._put(o.glow ? this.ch.glow : this.ch.solid, CYL(), x, y, z, r, h, r, hex, 0, 0); }
  // textured sign panel (double sided). cell = SIGN_CELLS name; y is bottom
  sign(cell, x, y, z, w, h, ry = 0) {
    const i = SIGN_CELLS.indexOf(cell), cols = COLS, rows = ROWS, u0 = (i % cols) / cols, u1 = u0 + 1 / cols, v1 = 1 - Math.floor(i / cols) / rows, v0 = v1 - 1 / rows;
    const b = this.ch.sign; this._e.set(0, ry, 0); this._q.setFromEuler(this._e);
    this.m.compose(this._p.set(x, y, z), this._q, this._s.set(1, 1, 1)).premultiply(this.f);
    this._q.premultiply(this._qf);
    const hw = w / 2;
    for (const side of [1, -1]) {
      const pts = side > 0 ? [[-hw, 0], [hw, 0], [hw, h], [-hw, h]] : [[hw, 0], [-hw, 0], [-hw, h], [hw, h]];
      const uv = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], zz = 0.04 * side;
      const nv = this._n.set(0, 0, side).applyQuaternion(this._q).clone();
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const v = new THREE.Vector3(pts[k][0], pts[k][1], zz).applyMatrix4(this.m);
        b.p.push(v.x, v.y, v.z); b.n.push(nv.x, nv.y, nv.z); b.c.push(1, 1, 1); b.u.push(uv[k][0], uv[k][1]);
      }
    }
    this.box(x, y - 0.02, z, w + 0.1, h + 0.04, 0.06, 0x30343a, { ry });
  }
  /** sheet of glass */
  pane(x, y, z, w, h, d) { this._put(this.ch.glass, BOX(), x, y, z, w, h, d, 0xffffff); }
  /** detailed prop of stationProps.js */
  prop(kind, x, y, z, ry = 0) { const [wx, wz] = this.world(x, z); this.props.push({ kind, x: wx, y: this.y0 + y, z: wz, ry: ry + this.rot }); }
  /** collider box of a local box centred on (x, z) (frames are turned by multiples of 90 degrees) */
  solid(x, y, z, w, h, d, role = 'prop') {
    const [a, b] = this.world(x - w / 2, z - d / 2), [c, e] = this.world(x + w / 2, z + d / 2);
    this.colliders.push({ minX: Math.min(a, c), maxX: Math.max(a, c), minZ: Math.min(b, e), maxZ: Math.max(b, e), y0: this.y0 + y, y1: this.y0 + y + h, role });
  }
  // instanced object. y is local height above frame base
  inst(kind, x, y, z, ry = 0, hex = null) {
    const [wx, wz] = this.world(x, z), V = PARKED[kind];
    if (V) { this.parked.add(V, wx, this.y0 + y, wz, ry + this.rot, hex ?? this.pick(kind)); return; }
    if (kind === 'scooter' || kind === 'bike' || kind === 'ebike') { this.parked.addTwo(kind, wx, this.y0 + y, wz, ry + this.rot, hex ?? this.pick('bike')); return; }
    const m = new THREE.Matrix4().compose(new THREE.Vector3(wx, this.y0 + y, wz),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + this.rot), new THREE.Vector3(1, 1, 1));
    (this.ch.inst[kind] ||= []).push({ m, hex: hex ?? this.pick(kind) });
    this.tris += 40;
  }
  pick(kind) { const p = PALETTE[kind] || [0xffffff]; return p[Math.floor(this.rng() * p.length)]; }
}
