// Tiny merged-geometry writer for 三里屯: indexed quads / triangles with vertex colours (optional uv), one instance per material.
// Plus the "edge frame" helpers every facade uses: u along a polygon edge, d out of it.
import * as THREE from 'three';

const colorCache = new Map();
const tmp = new THREE.Color();
/** hex (sRGB) -> linear [r,g,b], optionally scaled */
export function C(hex, k = 1) {
  const key = hex * 1000 + Math.round(k * 500);
  let v = colorCache.get(key);
  if (!v) { tmp.setHex(hex); colorCache.set(key, v = [tmp.r * k, tmp.g * k, tmp.b * k]); }
  return v;
}

export class Geo {
  /** selfGlow: adds an 'aGlow' attribute; set .g (number or y => number) before emitting. The material adds colour * aGlow * night. */
  constructor(uv = false, cap = 1024, selfGlow = false) {
    this.E = selfGlow ? new Float32Array(cap) : null; this.g = 0;
    this.P = new Float32Array(cap * 3); this.N = new Float32Array(cap * 3); this.K = new Float32Array(cap * 3); this.U = uv ? new Float32Array(cap * 2) : null;
    this.I = new Uint32Array(cap * 2); this.n = 0; this.ni = 0; this.cap = cap;
  }
  get tris() { return this.ni / 3; }
  /** make room for 4 more vertices / 6 more indices */
  room() {
    if (this.n + 4 > this.cap) {
      const cap = this.cap * 4, grow = (a, k) => { if (!a) return null; const b = new a.constructor(cap * k); b.set(a); return b; };
      this.P = grow(this.P, 3); this.N = grow(this.N, 3); this.K = grow(this.K, 3); this.U = grow(this.U, 2); this.E = grow(this.E, 1); this.cap = cap;
    }
    if (this.ni + 6 > this.I.length) { const b = new Uint32Array(this.I.length * 4); b.set(this.I); this.I = b; }
  }
  vert(x, y, z, nx, ny, nz, c, u, v) {
    const n = this.n++, i = n * 3;
    this.P[i] = x; this.P[i + 1] = y; this.P[i + 2] = z; this.N[i] = nx; this.N[i + 1] = ny; this.N[i + 2] = nz; this.K[i] = c[0]; this.K[i + 1] = c[1]; this.K[i + 2] = c[2];
    if (this.E) this.E[n] = typeof this.g === 'function' ? this.g(y) : this.g;
    if (this.U) { this.U[n * 2] = u || 0; this.U[n * 2 + 1] = v || 0; }
    return n;
  }
  idx(a, b, c) { const I = this.I, n = this.ni; I[n] = a; I[n + 1] = b; I[n + 2] = c; this.ni = n + 3; }
  /** quad a,b,c,d (points as arrays) facing roughly along (hx,hy,hz); winding is fixed up from that hint. uv = [u0,v0,u1,v1] with a=(u0,v0) b=(u1,v0) c=(u1,v1) */
  quad(a, b, c, d, col, hx, hy, hz, uv) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
    const flip = nx * hx + ny * hy + nz * hz < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    this.room();
    const i = this.n;
    this.vert(a[0], a[1], a[2], nx, ny, nz, col, uv && uv[0], uv && uv[1]); this.vert(b[0], b[1], b[2], nx, ny, nz, col, uv && uv[2], uv && uv[1]);
    this.vert(c[0], c[1], c[2], nx, ny, nz, col, uv && uv[2], uv && uv[3]); this.vert(d[0], d[1], d[2], nx, ny, nz, col, uv && uv[0], uv && uv[3]);
    if (flip) { this.idx(i, i + 2, i + 1); this.idx(i, i + 3, i + 2); } else { this.idx(i, i + 1, i + 2); this.idx(i, i + 2, i + 3); }
  }
  tri(a, b, c, col, hx, hy, hz) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
    const flip = nx * hx + ny * hy + nz * hz < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    this.room();
    const i = this.n;
    this.vert(a[0], a[1], a[2], nx, ny, nz, col); this.vert(b[0], b[1], b[2], nx, ny, nz, col); this.vert(c[0], c[1], c[2], nx, ny, nz, col);
    if (flip) this.idx(i, i + 2, i + 1); else this.idx(i, i + 1, i + 2);
  }
  /** flat horizontal rectangle facing up (or down) */
  flat(x0, x1, z0, z1, y, col, up = 1) { this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], col, 0, up, 0); }
  /** axis-aligned box; no bottom face unless bottom = true */
  box(x0, x1, y0, y1, z0, z1, col, bottom = false) {
    this.flat(x0, x1, z0, z1, y1, col);
    if (bottom) this.flat(x0, x1, z0, z1, y0, col, -1);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, 0, 0, 1);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], col, 0, 0, -1);
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], col, 1, 0, 0);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, -1, 0, 0);
  }
  /** box for things seen under shop lighting (emissive material): the shading is baked into the colour */
  shaded(x0, x1, y0, y1, z0, z1, col) {
    const k = (f) => [col[0] * f, col[1] * f, col[2] * f];
    this.flat(x0, x1, z0, z1, y1, k(0.8));
    const a = k(0.62), b = k(0.45);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], a, 0, 0, 1); this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], a, 0, 0, -1);
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], b, 1, 0, 0); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], b, -1, 0, 0);
  }
  /** square beam between two points, thickness t (4 sides, no caps) */
  beam(a, b, t, col) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    let sx = -dz, sy = 0, sz = dx; if (Math.hypot(sx, sz) < 1e-3) { sx = 1; sz = 0; }
    const sl = Math.hypot(sx, sz); sx /= sl; sz /= sl;
    const ux = sy * dz - sz * dy, uy = sz * dx - sx * dz, uz = sx * dy - sy * dx, h = t / 2;
    const c = [[sx + ux, sy + uy, sz + uz], [-sx + ux, -sy + uy, -sz + uz], [-sx - ux, -sy - uy, -sz - uz], [sx - ux, sy - uy, sz - uz]];
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4], at = (o, k) => [o[0] + k[0] * h, o[1] + k[1] * h, o[2] + k[2] * h];
      this.quad(at(a, p), at(b, p), at(b, q), at(a, q), col, p[0] + q[0], p[1] + q[1], p[2] + q[2]);
    }
  }
  /** vertical prism / frustum with `sides` sides */
  prism(x, z, y0, y1, r0, r1, sides, col, cap = true, rot = 0) {
    const pt = (i, r, y) => { const a = rot + i / sides * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
    for (let i = 0; i < sides; i++) {
      const a = rot + (i + 0.5) / sides * Math.PI * 2;
      this.quad(pt(i, r0, y0), pt(i + 1, r0, y0), pt(i + 1, r1, y1), pt(i, r1, y1), col, Math.cos(a), 0.05, Math.sin(a));
      if (cap && r1 > 0.001) this.tri([x, y1, z], pt(i, r1, y1), pt(i + 1, r1, y1), col, 0, 1, 0);
    }
  }
  /** the triangles whose centroid passes keep(x, z); without keep all of them. Attributes are shared (attrs) between several parts of one writer */
  build(keep = null) {
    if (!this.n) return null;
    if (keep) {
      const { P, I } = this, out = new Uint32Array(this.ni); let k = 0;
      for (let i = 0; i < this.ni; i += 3) {
        const a = I[i], b = I[i + 1], c = I[i + 2];
        if (keep((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3)) { out[k++] = a; out[k++] = b; out[k++] = c; }
      }
      if (!k) return null;
      const whole = (this.whole ||= this.build()), g = new THREE.BufferGeometry();
      for (const n of Object.keys(whole.attributes)) g.setAttribute(n, whole.attributes[n]);
      g.setIndex(new THREE.BufferAttribute(out.slice(0, k), 1));
      const box = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = 0; i < k; i++) box.expandByPoint(v.fromArray(P, out[i] * 3));
      g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      return g;
    }
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.P.subarray(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.subarray(0, n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.K.subarray(0, n * 3), 3));
    if (this.E) g.setAttribute('aGlow', new THREE.BufferAttribute(this.E.subarray(0, n), 1));
    if (this.U) g.setAttribute('uv', new THREE.BufferAttribute(this.U.subarray(0, n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(this.I.subarray(0, this.ni), 1));
    g.computeBoundingSphere();      // views into the writer's buffers: no copy
    return g;
  }
}

/** edges of a polygon [[x,z],...] with outward normals: {ax,az,tx,tz,nx,nz,len} */
export function edgesOf(poly) {
  let A = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; A += p[0] * q[1] - q[0] * p[1]; }
  const s = A > 0 ? 1 : -1;
  return poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / len, tz = (q[1] - p[1]) / len;
    return { ax: p[0], az: p[1], tx, tz, nx: s * tz, nz: -s * tx, len };
  });
}
/** polygon moved inwards by d (d may also be a function of the edge) */
export function inset(poly, d) {
  const E = edgesOf(poly), off = E.map(e => (typeof d === 'function' ? d(e) : d));
  return poly.map((_, i) => {
    const j = (i + E.length - 1) % E.length, a = E[j], b = E[i];
    const px = a.ax - a.nx * off[j], pz = a.az - a.nz * off[j], qx = b.ax - b.nx * off[i], qz = b.az - b.nz * off[i];
    const den = a.tx * b.tz - a.tz * b.tx;
    if (Math.abs(den) < 1e-6) return [qx, qz];
    const t = ((qx - px) * b.tz - (qz - pz) * b.tx) / den;
    return [px + a.tx * t, pz + a.tz * t];
  });
}
export const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** point on an edge: u along, y up, d out */
export const at = (e, u, y, d = 0) => [e.ax + e.tx * u + e.nx * d, y, e.az + e.tz * u + e.nz * d];
/** box standing out of an edge (no back face): u0..u1, y0..y1, depth d0..d1 */
/** run fn with g.g = glow, then restore */
export function lit_(g, glow, fn) { const p = g.g; g.g = glow; fn(); g.g = p; }
export function ebox(g, e, u0, u1, y0, y1, d0, d1, col, { top = true, bottom = true, sides = true } = {}) {
  const a = at(e, u0, y0, d1), b = at(e, u1, y0, d1), c = at(e, u1, y1, d1), d = at(e, u0, y1, d1);
  g.quad(a, b, c, d, col, e.nx, 0, e.nz);
  if (d1 - d0 < 0.001) return;
  const A = at(e, u0, y0, d0), B = at(e, u1, y0, d0), Cc = at(e, u1, y1, d0), D = at(e, u0, y1, d0);
  if (sides) { g.quad(A, a, d, D, col, -e.tx, 0, -e.tz); g.quad(b, B, Cc, c, col, e.tx, 0, e.tz); }
  if (top) g.quad(d, c, Cc, D, col, 0, 1, 0);
  if (bottom) g.quad(A, B, b, a, col, 0, -1, 0);
}
/** flat quad on an edge at depth d */
export const equad = (g, e, u0, u1, y0, y1, d, col, uv) => g.quad(at(e, u0, y0, d), at(e, u1, y0, d), at(e, u1, y1, d), at(e, u0, y1, d), col, e.nx, 0, e.nz, uv);
/** polygon cap at height y */
export function cap(g, poly, y, col, up = 1) {
  const pts = poly.map(p => new THREE.Vector2(p[0], p[1]));
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) g.tri([poly[a][0], y, poly[a][1]], [poly[b][0], y, poly[b][1]], [poly[c][0], y, poly[c][1]], col, 0, up, 0);
}
