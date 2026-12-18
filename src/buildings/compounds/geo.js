// Tiny merged-geometry accumulators for compounds (vertex colour + optional glow / facade cell attributes).
import * as THREE from 'three';

const colCache = new Map();
function lin(hex) {
  let c = colCache.get(hex);
  if (!c) { const t = new THREE.Color(hex); c = [t.r, t.g, t.b]; colCache.set(hex, c); }
  return c;
}
const FACES = [
  [[1, 0, 0], [[.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5]]],
  [[-1, 0, 0], [[-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, .5], [-.5, 1, -.5]]],
  [[0, 1, 0], [[-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5]]],
  [[0, 0, 1], [[-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5]]],
  [[0, 0, -1], [[.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, -.5], [.5, 1, -.5]]],
];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

export class Acc {
  constructor(facade = false) { this.p = []; this.n = []; this.c = []; this.g = []; this.u = []; this.s = []; this.facade = facade; }
  get tris() { return this.p.length / 9; }
  get empty() { return this.p.length === 0; }
  vert(x, y, z, nx, ny, nz, col, glow, u = 0, v = 0, s0 = 0, s1 = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]);
    if (this.facade) { this.u.push(u, v); this.s.push(s0, s1); } else this.g.push(glow);
  }
  /** box with bottom at y, centred on cx,cz; yaw ry, tilt rx (about local X, pivot at bottom centre) */
  box(cx, y, cz, w, h, d, hex, ry = 0, rx = 0, glow = 0, noTop = false) {
    const col = lin(hex);
    _e.set(rx, ry, 0, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p.set(cx, y, cz), _q, _s.set(w, h, d));
    for (const [nrm, cs] of FACES) {
      if (noTop && nrm[1] === 1) continue;
      _v.set(nrm[0], nrm[1], nrm[2]).applyQuaternion(_q);
      const w4 = cs.map((c) => new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(_m));
      for (const k of [0, 1, 2, 0, 2, 3]) { const a = w4[k]; this.vert(a.x, a.y, a.z, _v.x, _v.y, _v.z, col, glow); }
    }
  }
  /** horizontal quad (up normal), yaw ry */
  flat(cx, y, cz, w, d, hex, ry = 0, glow = 0) {
    const col = lin(hex), c = Math.cos(ry), s = Math.sin(ry);
    const pts = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
    for (const k of [0, 1, 2, 0, 2, 3]) this.vert(pts[k][0], y, pts[k][1], 0, 1, 0, col, glow);
  }
  disc(cx, y, cz, r, hex, seg = 20, glow = 0) {
    const col = lin(hex);
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      this.vert(cx, y, cz, 0, 1, 0, col, glow);
      this.vert(cx + Math.sin(a1) * r, y, cz + Math.cos(a1) * r, 0, 1, 0, col, glow);
      this.vert(cx + Math.sin(a0) * r, y, cz + Math.cos(a0) * r, 0, 1, 0, col, glow);
    }
  }
  cyl(cx, y, cz, r, h, hex, seg = 8, rTop = r, glow = 0) {
    const col = lin(hex);
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
      const P = (s, c, rr, yy) => [cx + s * rr, yy, cz + c * rr];
      const b0 = P(s0, c0, r, y), b1 = P(s1, c1, r, y), t0 = P(s0, c0, rTop, y + h), t1 = P(s1, c1, rTop, y + h);
      for (const [a, nx, nz] of [[b0, s0, c0], [b1, s1, c1], [t1, s1, c1], [b0, s0, c0], [t1, s1, c1], [t0, s0, c0]]) this.vert(a[0], a[1], a[2], nx, 0, nz, col, glow);
      this.vert(cx, y + h, cz, 0, 1, 0, col, glow); this.vert(t1[0], t1[1], t1[2], 0, 1, 0, col, glow); this.vert(t0[0], t0[1], t0[2], 0, 1, 0, col, glow);
    }
  }
  /** facade quad on a vertical plane from (ax,az) to (bx,bz) seen from outside (outward = away from ox,oz). U/V = repeat counts */
  face(ax, az, bx, bz, y0, y1, U, V, hex, seed, vac, ox, oz) {
    let dx = bx - ax, dz = bz - az;
    if ((-dz) * ((ax + bx) / 2 - ox) + dx * ((az + bz) / 2 - oz) < 0) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; dx = -dx; dz = -dz; }
    const l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, col = lin(hex);
    const q = [[ax, az, y0, 0, 0], [bx, bz, y0, U, 0], [bx, bz, y1, U, V], [ax, az, y1, 0, V]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const a = q[k]; this.vert(a[0], a[2], a[1], nx, 0, nz, col, 0, a[3], a[4], seed, vac); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.facade) { g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aV', new THREE.Float32BufferAttribute(this.s, 2)); }
    else g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
