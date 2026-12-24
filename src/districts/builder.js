// Shared vertex-coloured geometry builder of the district modules (issue #67: MC / ME / SE / NW / NC / NE each carried a copy that
// pushed every vertex into plain arrays). Bakes template geometries (centred at the origin) straight into growing Float32Arrays.
import * as THREE from 'three';

export class Builder {
  constructor(order = 'XYZ', bounds = false) { this.bounds = bounds; this.pos = new Float32Array(3 << 16); this.nor = new Float32Array(3 << 16); this.col = new Float32Array(3 << 16); this.n = 0; this.m = new THREE.Matrix4(); this.n3 = new THREE.Matrix3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, order); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.c = new THREE.Color(); this.cache = new Map(); }
  _src(geo) { let c = this.cache.get(geo); if (c) return c; const g = geo.index ? geo.toNonIndexed() : geo; c = { p: g.attributes.position.array, n: g.attributes.normal.array }; this.cache.set(geo, c); return c; }
  _room(k) {
    if (this.n + k <= this.pos.length) return;
    let c = this.pos.length; while (this.n + k > c) c *= 2;
    const g = (a) => { const b = new Float32Array(c); b.set(a.subarray(0, this.n)); return b; };
    this.pos = g(this.pos); this.nor = g(this.nor); this.col = g(this.col);
  }
  add(geo, x, y, z, col, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    if (rx === 0 && ry === 0 && rz === 0 && sx > 0 && sy > 0 && sz > 0) return this._addStraight(geo, x, y, z, col, sx, sy, sz);
    this.e.set(rx, ry, rz); this.q.setFromEuler(this.e); this.p.set(x, y, z); this.s.set(sx, sy, sz);
    this.m.compose(this.p, this.q, this.s); this.n3.getNormalMatrix(this.m);
    const { p, n } = this._src(geo), e = this.m.elements, k = this.n3.elements, c = this.c.set(col); this._room(p.length);
    const P = this.pos, N = this.nor, C = this.col, cr = c.r, cg = c.g, cb = c.b;
    let o = this.n;
    for (let i = 0; i < p.length; i += 3, o += 3) {
      const X = p[i], Y = p[i + 1], Z = p[i + 2], nx = n[i], ny = n[i + 1], nz = n[i + 2];
      P[o] = e[0] * X + e[4] * Y + e[8] * Z + e[12]; P[o + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13]; P[o + 2] = e[2] * X + e[6] * Y + e[10] * Z + e[14];
      const ax = k[0] * nx + k[3] * ny + k[6] * nz, ay = k[1] * nx + k[4] * ny + k[7] * nz, az = k[2] * nx + k[5] * ny + k[8] * nz, l = Math.hypot(ax, ay, az) || 1;
      N[o] = ax / l; N[o + 1] = ay / l; N[o + 2] = az / l; C[o] = cr; C[o + 1] = cg; C[o + 2] = cb;
    }
    this.n = o;
  }
  /** add() without rotation (most parts are upright boxes): no matrices */
  _addStraight(geo, x, y, z, col, sx, sy, sz) {
    const { p, n } = this._src(geo), c = this.c.set(col); this._room(p.length);
    const P = this.pos, N = this.nor, C = this.col, cr = c.r, cg = c.g, cb = c.b;
    let o = this.n;
    for (let i = 0; i < p.length; i += 3, o += 3) {
      P[o] = p[i] * sx + x; P[o + 1] = p[i + 1] * sy + y; P[o + 2] = p[i + 2] * sz + z;
      const ax = n[i] / sx, ay = n[i + 1] / sy, az = n[i + 2] / sz, l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
      N[o] = ax / l; N[o + 1] = ay / l; N[o + 2] = az / l; C[o] = cr; C[o + 1] = cg; C[o + 2] = cb;
    }
    this.n = o;
  }
  get tris() { return this.n / 9; }
  build() {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.n), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.n), 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.n), 3));
    g.computeBoundingSphere(); if (this.bounds) g.computeBoundingBox(); return g;
  }
}
