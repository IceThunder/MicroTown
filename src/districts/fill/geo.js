// Tiny indexed geometry accumulator with vertex colours + a per-vertex "glow" flag (garden lamps, lit at night).
// All fill content (ground cover, trees, props) goes through it, so every tile ends up as ONE draw call.
import * as THREE from 'three';

const _c = new THREE.Color(), cache = new Map();
/** sRGB hex -> linear [r,g,b] (cached) */
export function rgb(hex) {
  let a = cache.get(hex);
  if (!a) { _c.setHex(hex); a = [_c.r, _c.g, _c.b]; cache.set(hex, a); }
  return a;
}
export function shade(hex, k) { const a = rgb(hex); return [Math.min(1, a[0] * k), Math.min(1, a[1] * k), Math.min(1, a[2] * k)]; }
const asRGB = (c) => (typeof c === 'number' ? rgb(c) : c);

const _qx = new Float64Array(4), _qz = new Float64Array(4);
export class Acc {
  constructor(cap = 2048) {
    this.cap = cap; this.pos = new Float32Array(cap * 3); this.nor = new Float32Array(cap * 3); this.col = new Float32Array(cap * 3);
    this.glow = new Float32Array(cap); this.idx = new Uint32Array(cap * 4); this.n = 0; this.ni = 0;
  }
  _grow(nv, ni) {
    if (this.n + nv > this.cap) {
      let c = this.cap; while (this.n + nv > c) c *= 2;
      const g = (a, k) => { const b = new Float32Array(c * k); b.set(a.subarray(0, this.n * k)); return b; };
      this.pos = g(this.pos, 3); this.nor = g(this.nor, 3); this.col = g(this.col, 3); this.glow = g(this.glow, 1); this.cap = c;
    }
    if (this.ni + ni > this.idx.length) { const b = new Uint32Array(Math.max(this.idx.length * 2, this.ni + ni)); b.set(this.idx.subarray(0, this.ni)); this.idx = b; }
  }
  v(x, y, z, nx, ny, nz, c, gl = 0) {
    const i = this.n++, k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz;
    this.col[k] = c[0]; this.col[k + 1] = c[1]; this.col[k + 2] = c[2]; this.glow[i] = gl; return i;
  }
  tri(a, b, c) { this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c; }
  get tris() { return this.ni / 3; }
  /** up-facing rectangle */
  flat(x0, z0, x1, z1, y, c) {
    c = asRGB(c); this._grow(4, 6);
    const a = this.v(x0, y, z0, 0, 1, 0, c), b = this.v(x0, y, z1, 0, 1, 0, c), d = this.v(x1, y, z1, 0, 1, 0, c), e = this.v(x1, y, z0, 0, 1, 0, c);
    this.tri(a, b, d); this.tri(a, d, e);
  }
  /** box with 4 sides + top (no bottom); optional yaw (about its centre) */
  box(cx, y0, cz, sx, sy, sz, c, ry = 0, top = null) {
    c = asRGB(c); const tc = top ? asRGB(top) : c; this._grow(20, 30);
    const hx = sx / 2, hz = sz / 2, y1 = y0 + sy, cs = Math.cos(ry), sn = Math.sin(ry);
    // corners (-hx,-hz) (hx,-hz) (hx,hz) (-hx,hz) rotated about the centre
    const qx0 = cx + -hx * cs + -hz * sn, qz0 = cz - -hx * sn + -hz * cs, qx1 = cx + hx * cs + -hz * sn, qz1 = cz - hx * sn + -hz * cs;
    const qx2 = cx + hx * cs + hz * sn, qz2 = cz - hx * sn + hz * cs, qx3 = cx + -hx * cs + hz * sn, qz3 = cz - -hx * sn + hz * cs;
    const QX = _qx, QZ = _qz; QX[0] = qx0; QX[1] = qx1; QX[2] = qx2; QX[3] = qx3; QZ[0] = qz0; QZ[1] = qz1; QZ[2] = qz2; QZ[3] = qz3;
    for (let s = 0; s < 4; s++) {
      const s1 = (s + 1) & 3, ax = QX[s], az = QZ[s], bx = QX[s1], bz = QZ[s1], nx = bz - az, nz = -(bx - ax), l = Math.hypot(nx, nz) || 1;
      const ux = nx / l, uz = nz / l;
      const a = this.v(ax, y0, az, ux, 0, uz, c), b = this.v(bx, y0, bz, ux, 0, uz, c), d = this.v(bx, y1, bz, ux, 0, uz, c), e = this.v(ax, y1, az, ux, 0, uz, c);
      this.tri(a, d, b); this.tri(a, e, d);
    }
    const a = this.v(qx0, y1, qz0, 0, 1, 0, tc), b = this.v(qx1, y1, qz1, 0, 1, 0, tc), d = this.v(qx2, y1, qz2, 0, 1, 0, tc), e = this.v(qx3, y1, qz3, 0, 1, 0, tc);
    this.tri(a, d, b); this.tri(a, e, d);
  }
  /** glowing emissive cube (lamp head) */
  lamp(cx, y0, cz, s, c) {
    c = asRGB(c); this._grow(20, 30);
    const base = this.n; this.box(cx, y0, cz, s, s, s, c);
    for (let i = base; i < this.n; i++) this.glow[i] = 1;
  }
  /** pyramid roof (umbrella / tent) */
  pyramid(cx, y0, cz, sx, sz, h, c, ry = 0) {
    c = asRGB(c); this._grow(12, 12);
    const hx = sx / 2, hz = sz / 2, cs = Math.cos(ry), sn = Math.sin(ry);
    const P = (lx, lz) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs];
    const q = [P(-hx, -hz), P(hx, -hz), P(hx, hz), P(-hx, hz)];
    for (let s = 0; s < 4; s++) {
      const A = q[s], B = q[(s + 1) % 4], mx = (A[0] + B[0]) / 2 - cx, mz = (A[1] + B[1]) / 2 - cz, l = Math.hypot(mx, mz) || 1;
      const nx = mx / l * h, nz = mz / l * h, nl = Math.hypot(nx, nz, hx) || 1, ux = nx / nl, uy = Math.max(hx, hz) / nl, uz = nz / nl;
      const a = this.v(A[0], y0, A[1], ux, uy, uz, c), b = this.v(B[0], y0, B[1], ux, uy, uz, c), t = this.v(cx, y0 + h, cz, ux, uy, uz, c);
      this.tri(a, t, b);
    }
  }
  /** upright prism / cylinder with smooth sides and a flat top */
  cyl(cx, y0, cz, r, h, sides, c, topC = null, ry = 0, cap = true) {
    c = asRGB(c); const tc = topC ? asRGB(topC) : c; this._grow(sides * 3 + 1, sides * 9);
    const b0 = this.n;
    for (let i = 0; i < sides; i++) { const a = ry + i / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); this.v(cx + ca * r, y0, cz + sa * r, ca, 0, sa, c); this.v(cx + ca * r, y0 + h, cz + sa * r, ca, 0, sa, c); }
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; const a = b0 + i * 2, b = b0 + j * 2; this.tri(a, b + 1, b); this.tri(a, a + 1, b + 1); }
    if (!cap) return;
    const ct = this.v(cx, y0 + h, cz, 0, 1, 0, tc);
    for (let i = 0; i < sides; i++) { const a = ry + i / sides * Math.PI * 2; const p = this.v(cx + Math.cos(a) * r, y0 + h, cz + Math.sin(a) * r, 0, 1, 0, tc), q = this.v(cx + Math.cos(a + Math.PI * 2 / sides) * r, y0 + h, cz + Math.sin(a + Math.PI * 2 / sides) * r, 0, 1, 0, tc); this.tri(ct, q, p); }
  }
  /** cone (conifer) */
  cone(cx, y0, cz, r, h, sides, c) {
    c = asRGB(c); this._grow(sides + 2, sides * 3);
    const b0 = this.n, nl = Math.hypot(h, r);
    for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); this.v(cx + ca * r, y0, cz + sa * r, ca * h / nl, r / nl, sa * h / nl, shade2(c, 0.8)); }
    const t = this.v(cx, y0 + h, cz, 0, 1, 0, shade2(c, 1.12));
    for (let i = 0; i < sides; i++) this.tri(b0 + i, t, b0 + (i + 1) % sides);
  }
  /** low-poly rounded crown: icosahedron(detail 0) scaled (rx, ry, rx), colour lighter on top */
  ico(cx, cy, cz, rx, ry, c) {
    c = asRGB(c); this._grow(12, 60);
    const b0 = this.n;
    for (let i = 0; i < 12; i++) {
      const [x, y, z] = ICO[i];
      this.v(cx + x * rx, cy + y * ry, cz + z * rx, x, y, z, shade2(c, 0.82 + 0.3 * (y * 0.5 + 0.5)));
    }
    for (const f of ICO_F) this.tri(b0 + f[0], b0 + f[1], b0 + f[2]);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.n, pa = this.pos.slice(0, n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(pa, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 3), 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(this.glow.slice(0, n), 1));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    // same results as computeBoundingBox + computeBoundingSphere (centre = box centre, radius = farthest vertex), on the raw array
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pa.length; i += 3) {
      const x = pa[i], y = pa[i + 1], z = pa[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    if (!n) { g.computeBoundingBox(); g.computeBoundingSphere(); return g; }
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
    const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5; let r2 = 0;
    for (let i = 0; i < pa.length; i += 3) { const dx = cx - pa[i], dy = cy - pa[i + 1], dz = cz - pa[i + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > r2) r2 = d2; }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r2));
    return g;
  }
}
function shade2(c, k) { return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]; }

const T = (1 + Math.sqrt(5)) / 2, L = Math.hypot(1, T);
const ICO = [[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]].map(v => v.map(x => x / L));
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

/** vertex-colour material with the lamp glow hook: material.userData.glow.value = 0..1 (night factor) */
export function makeFillMaterial(THREEref = THREE) {
  const m = new THREEref.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const uGlow = { value: 0 };
  m.userData.glow = uGlow;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = uGlow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * (0.25 + 1.6 * uGlow) * vec3(1.0, 0.82, 0.5);');
  };
  return m;
}
