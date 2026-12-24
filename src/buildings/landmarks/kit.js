// Geometry kit for landmarks: writes quads/boxes into per-chunk, per-material
// buckets (local landmark frame -> world), plus instanced cars/vehicles. Trees and garden furniture are only
// collected here (world space); landmarks.js hands them to the shared models (ctx.assets).
import * as THREE from 'three';

const CH = 960;
const NCH = 4;
// geometry buckets: solid masses & facades/signs/neon/led are always visible (no LOD) so they merge globally (1 mesh per material);
// small detail (LOD) stays per 960 m chunk so ctx.lod can cull it at distance.
const BUCKETS = ['solid', 'small', 'A', 'B', 'C', 'H', 'sign', 'neon', 'led'];
const GLOBAL_BUCKETS = ['solid', 'A', 'B', 'C', 'H', 'sign', 'neon', 'led'];
const colCache = new Map();
function lin(hex) {
  let c = colCache.get(hex);
  if (!c) { const t = new THREE.Color(hex); c = [t.r, t.g, t.b]; colCache.set(hex, c); }
  return c;
}

class Bucket {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const tplCache = new Map();
function tpl(key, make) {
  let g = tplCache.get(key);
  if (!g) { g = make(); if (g.index) g = g.toNonIndexed(); tplCache.set(key, g); }
  return g;
}
export const T = {
  box: () => tpl('box', () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; }),
  cyl: (seg = 12, rt = 1) => tpl('cyl' + seg + '_' + rt, () => { const g = new THREE.CylinderGeometry(rt, 1, 1, seg, 1); g.translate(0, 0.5, 0); return g; }),
  sphere: () => tpl('sph', () => new THREE.SphereGeometry(1, 8, 6)),
  ico: () => tpl('ico', () => new THREE.IcosahedronGeometry(1, 0)),
  arch: () => tpl('arch', () => { // half cylinder, axis along z, spans x in [-1,1], z in [-.5,.5], y up
    const g = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false, Math.PI / 2, Math.PI); g.rotateX(Math.PI / 2); return g; }),
};

export class Kit {
  constructor(seedRng) {
    this.chunks = new Map();
    this.global = {};
    for (const n of GLOBAL_BUCKETS) this.global[n] = new Bucket();
    this.rng = seedRng;
    this.inst = { car: [], patrol: [], truck: [], bus: [] };
    this.trees = []; this.props = []; // shared-model requests of the current landmark (world space)
    this.proxyRanges = new Map(); // hollow public buildings: tileKey -> [{ chunk, name, v0, v1 }] vertex ranges of the far-proxy mass (hidden while the hollow shell is live)
    this.pools = []; // ground light pools (additive), world space, grouped by chunk key
    this.signCells = new Map(); this.signList = [];
    this.setFrame(0, 0, 0);
    this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._v = new THREE.Vector3();
    this._n3 = new THREE.Matrix3(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
  }

  // ---- frame (local -> world); local +z is the front of the landmark
  setFrame(cx, cz, rot) {
    this.cx = cx; this.cz = cz; this.rot = rot; this.cs = Math.cos(rot); this.sn = Math.sin(rot);
    const ix = THREE.MathUtils.clamp(Math.floor((cx + 1920) / CH), 0, NCH - 1);
    const iz = THREE.MathUtils.clamp(Math.floor((cz + 1920) / CH), 0, NCH - 1);
    const key = ix + iz * NCH;
    let ch = this.chunks.get(key);
    if (!ch) {
      ch = { small: new Bucket() };
      for (const n of GLOBAL_BUCKETS) ch[n] = this.global[n];
      this.chunks.set(key, ch);
    }
    this.cur = ch; this.curKey = key;
  }
  /** hollow public building (src/hollow/city/public.js): everything written between beginProxy / endProxy is the solid FAR PROXY of the building's
   *  mass. It lives in the ordinary chunk buckets (no extra draw calls); landmarks.js hides its vertex ranges while the real shell is live. */
  beginProxy() { this._pv = {}; for (const n of BUCKETS) this._pv[n] = this.cur[n].p.length / 3; this._prec = this.rec; this.rec = null; }
  endProxy(tileKey) {
    let list = this.proxyRanges.get(tileKey); if (!list) this.proxyRanges.set(tileKey, list = []);
    for (const n of BUCKETS) { const v1 = this.cur[n].p.length / 3; if (v1 > this._pv[n]) list.push({ chunk: n === 'small' ? this.curKey : 'g', name: n, v0: this._pv[n], v1 }); }
    this.rec = this._prec; this._pv = null;
  }
  W(x, z) { return [this.cx + x * this.cs + this.sn * z, this.cz - x * this.sn + this.cs * z]; }
  worldPos(x, z) { return this.W(x, z); }

  // ---- low level quad. P: 4 local points [x,y,z]; ref: interior point (for outward winding)
  quad(name, P, ref, hex, uv) {
    let a = P[0], b = P[1], c = P[2];
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (ref) {
      const cx = (P[0][0] + P[2][0]) / 2 - ref[0], cy = (P[0][1] + P[2][1]) / 2 - ref[1], cz = (P[0][2] + P[2][2]) / 2 - ref[2];
      if (nx * cx + ny * cy + nz * cz < 0) {
        P = [P[0], P[3], P[2], P[1]]; if (uv) uv = [uv[0], uv[3], uv[2], uv[1]];
        nx = -nx; ny = -ny; nz = -nz;
      }
    }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const wnx = nx * this.cs + nz * this.sn, wnz = -nx * this.sn + nz * this.cs;
    const bk = this.cur[name]; const col = lin(hex);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = P[i];
      bk.p.push(this.cx + p[0] * this.cs + p[2] * this.sn, p[1], this.cz - p[0] * this.sn + p[2] * this.cs);
      bk.n.push(wnx, ny, wnz);
      if (uv) bk.u.push(uv[i][0], uv[i][1]); else bk.u.push(0, 0);
      bk.c.push(col[0], col[1], col[2]);
    }
  }

  // ---- add a THREE geometry template with local matrix
  geo(g, x, y, z, sx, sy, sz, ry, hex, name = 'solid') {
    const m = this._m.makeRotationY(ry).scale(this._v.set(sx, sy, sz));
    m.setPosition(x, y, z);
    const f = this._m2.makeRotationY(this.rot).setPosition(this.cx, 0, this.cz);
    m.premultiply(f);
    const n3 = this._n3.getNormalMatrix(m);
    const bk = this.cur[name]; const col = lin(hex);
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
    const v = this._v; const e = m.elements; const ne = n3.elements;
    for (let i = 0; i < pa.count; i++) {
      const px = pa.getX(i), py = pa.getY(i), pz = pa.getZ(i);
      bk.p.push(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14]);
      const qx = na.getX(i), qy = na.getY(i), qz = na.getZ(i);
      let nx = ne[0] * qx + ne[3] * qy + ne[6] * qz, ny = ne[1] * qx + ne[4] * qy + ne[7] * qz, nz = ne[2] * qx + ne[5] * qy + ne[8] * qz;
      const l = Math.hypot(nx, ny, nz) || 1; bk.n.push(nx / l, ny / l, nz / l);
      bk.u.push(0, 0); bk.c.push(col[0], col[1], col[2]);
    }
  }

  // ---- primitives (y0 = base, centred on x,z)
  // name: explicit bucket ('neon' etc.); default 'small' for slim/small items, else 'solid'
  box(x, y0, z, w, h, d, hex, ry = 0, topHex = null, name = null) {
    if (h <= 0 || w <= 0 || d <= 0) return;
    if (this.rec && name !== 'neon' && name !== 'led' && name !== 'sign' && h >= 2.5 && y0 < 1.5 && w >= 1.5 && d >= 1.5) {
      const q = ry / (Math.PI / 2);
      if (Math.abs(q - Math.round(q)) < 1e-3) { // axis-aligned in the landmark frame -> world AABB for collision
        const odd = Math.abs(Math.round(q)) % 2 === 1;
        this._rec(x, z, odd ? d : w, odd ? w : d, y0 + h);
      }
    }
    const nm = name ?? (Math.max(w, h, d) < 1.6 ? 'small' : 'solid');
    const hw = w / 2, hd = d / 2, cs = Math.cos(ry), sn = Math.sin(ry);
    const c = (sx, sz) => [x + sx * hw * cs + sz * hd * sn, 0, z - sx * hw * sn + sz * hd * cs];
    const q = [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)];
    const lo = q.map(p => [p[0], y0, p[2]]), hi = q.map(p => [p[0], y0 + h, p[2]]);
    const ref = [x, y0 + h / 2, z];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(nm, [lo[i], lo[j], hi[j], hi[i]], ref, hex); }
    this.quad(nm, [hi[0], hi[1], hi[2], hi[3]], ref, topHex ?? hex);
    if (y0 > 1.2) this.quad(nm, lo, ref, hex);
  }
  /** collision recording (world AABB of a local axis-aligned footprint); y1 = top */
  _rec(x, z, w, d, y1) {
    const a = this.W(x - w / 2, z - d / 2), b = this.W(x + w / 2, z + d / 2);
    this.rec.push({ minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), y0: 0, y1, role: 'main' });
  }
  cyl(x, y0, z, r, h, hex, seg = 12, rTop = 1) {
    if (this.rec && r >= 1.5 && h >= 2.5 && y0 < 1.5 && rTop > 0.5) this._rec(x, z, r * 1.6, r * 1.6, y0 + h);
    this.geo(T.cyl(seg, rTop), x, y0, z, r, h, r, 0, hex, r < 0.6 ? 'small' : 'solid'); }
  /** LED screen quad (facing ry, 0 = +z). phase/hue are encoded in vertex colour for the led shader. */
  screen(x, y, z, w, h, ry = 0, phase = 0, hue = 0) {
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const p = (sx, yy) => [x + sx * w / 2 * cs, yy, z - sx * w / 2 * sn];
    const ref = [x - sn, y, z - cs];
    this.quad('led', [p(-1, y - h / 2), p(1, y - h / 2), p(1, y + h / 2), p(-1, y + h / 2)], ref, 0xffffff, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    const bk = this.cur.led.c, n = bk.length;
    for (let i = n - 18; i < n; i += 3) { bk[i] = phase; bk[i + 1] = hue; bk[i + 2] = 0; }
  }
  /** ground light pool (additive glow), local coords, radius r metres */
  pool(x, z, r, hex = 0xffc070, y = 0.36) {
    const [wx, wz] = this.W(x, z);
    this.pools.push({ x: wx, y, z: wz, r, hex, key: this.curKey });
  }
  ball(x, y, z, r, hex) { this.geo(T.sphere(), x, y, z, r, r, r, 0, hex); }
  flat(x, z, w, d, y, hex, ry = 0) {
    const hw = w / 2, hd = d / 2, cs = Math.cos(ry), sn = Math.sin(ry);
    const c = (sx, sz) => [x + sx * hw * cs + sz * hd * sn, y, z - sx * hw * sn + sz * hd * cs];
    this.quad('solid', [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], [x, y - 1, z], hex);
  }
  line(x1, z1, x2, z2, wd, y, hex) {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
    this.flat((x1 + x2) / 2, (z1 + z2) / 2, len, wd, y, hex, Math.atan2(-dz, dx));
  }
  ring(cx, cz, a, b, wd, y, hex, seg = 40) {
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * Math.PI * 2, t1 = (i + 1) / seg * Math.PI * 2;
      this.line(cx + Math.cos(t0) * a, cz + Math.sin(t0) * b, cx + Math.cos(t1) * a, cz + Math.sin(t1) * b, wd, y, hex);
    }
  }
  disc(x, z, a, b, y, hex, thick = 0.04, seg = 32) { this.geo(T.cyl(seg), x, y - thick, z, a, thick, b, 0, hex); }

  // facade walls with window texture. kind A/B/C. floors*fh tall, 4 sides + flat roof
  fbox(kind, x, y0, z, w, d, floors, fh, hex, roofHex = 0x8a8c8e, o = {}) {
    const H = floors * fh, hw = w / 2, hd = d / 2;
    if (this.rec && H >= 2.5) this._rec(x, z, w, d, y0 + H);
    const bay = o.bay || 3.6;
    const q = [[x - hw, z - hd], [x + hw, z - hd], [x + hw, z + hd], [x - hw, z + hd]];
    const ref = [x, y0 + H / 2, z];
    const sides = o.sides || [1, 1, 1, 1];
    for (let i = 0; i < 4; i++) {
      if (!sides[i]) continue;
      const a = q[i], b = q[(i + 1) % 4];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u = len / (bay * 2), v = floors / 2;
      this.quad(kind, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + H, b[1]], [a[0], y0 + H, a[1]]], ref, hex, [[0, 0], [u, 0], [u, v], [0, v]]);
    }
    if (!o.noRoof) {
      this.quad('solid', [[x - hw, y0 + H, z - hd], [x + hw, y0 + H, z - hd], [x + hw, y0 + H, z + hd], [x - hw, y0 + H, z + hd]], [x, y0, z], roofHex);
      if (o.par !== false) {
        const t = 0.3, ph = 0.9;
        this.box(x, y0 + H, z - hd + t / 2, w, ph, t, roofHex); this.box(x, y0 + H, z + hd - t / 2, w, ph, t, roofHex);
        this.box(x - hw + t / 2, y0 + H, z, t, ph, d - 2 * t, roofHex); this.box(x + hw - t / 2, y0 + H, z, t, ph, d - 2 * t, roofHex);
      }
    }
    if (y0 > 1.2) this.quad('solid', [[x - hw, y0, z - hd], [x + hw, y0, z - hd], [x + hw, y0, z + hd], [x - hw, y0, z + hd]], ref, roofHex);
    return y0 + H;
  }

  // Japanese hip roof with sori (curved eaves). ridge along local x if w>=d
  hipRoof(x, y0, z, w, d, h, hex, lift = 0.7, ridgeFrac = 0.0) {
    const alongX = w >= d;
    const hw = w / 2, hd = d / 2;
    const L = alongX ? hw : hd, S = alongX ? hd : hw;
    const ridge = Math.max(0, L - S) * (1 - ridgeFrac) + 0.0;
    const rings = [];
    const K = 5;
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      const half = L + (ridge - L) * t, side = S * (1 - t);
      const y = y0 + h * Math.pow(t, 1.5);
      const pts = [];
      const lf = lift * (1 - t) * (1 - t);
      const mk = (a, b, ly) => alongX ? [x + a, y + ly, z + b] : [x + b, y + ly, z + a];
      // 8 points around: corners lifted, edge mids not
      pts.push(mk(-half, -side, lf), mk(0, -side, 0), mk(half, -side, lf), mk(half, 0, 0),
        mk(half, side, lf), mk(0, side, 0), mk(-half, side, lf), mk(-half, 0, 0));
      rings.push(pts);
    }
    const ref = [x, y0 - 2, z];
    for (let k = 0; k < K; k++) {
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        this.quad('solid', [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], ref, hex);
      }
    }
    // soffit
    const e = rings[0];
    this.quad('solid', [e[0], e[2], e[4], e[6]], [x, y0 + 5, z], 0x30261c);
  }

  // gable roof (prism), ridge along local x (alongX) or z
  gable(x, y0, z, w, d, rh, hex, alongX = true, ov = 0.6, gableHex = null) {
    const W = w + ov * 2, D = d + ov * 2, hw = W / 2, hd = D / 2;
    const ref = [x, y0 - 1, z];
    if (alongX) {
      this.quad('solid', [[x - hw, y0, z - hd], [x + hw, y0, z - hd], [x + hw, y0 + rh, z], [x - hw, y0 + rh, z]], ref, hex);
      this.quad('solid', [[x - hw, y0, z + hd], [x + hw, y0, z + hd], [x + hw, y0 + rh, z], [x - hw, y0 + rh, z]], ref, hex);
      this.quad('solid', [[x - w / 2, y0, z - d / 2], [x - w / 2, y0, z + d / 2], [x - w / 2, y0 + rh * d / D, z], [x - w / 2, y0 + rh * d / D, z]], ref, gableHex ?? hex);
      this.quad('solid', [[x + w / 2, y0, z - d / 2], [x + w / 2, y0, z + d / 2], [x + w / 2, y0 + rh * d / D, z], [x + w / 2, y0 + rh * d / D, z]], ref, gableHex ?? hex);
    } else {
      this.quad('solid', [[x - hw, y0, z - hd], [x - hw, y0, z + hd], [x, y0 + rh, z + hd], [x, y0 + rh, z - hd]], ref, hex);
      this.quad('solid', [[x + hw, y0, z - hd], [x + hw, y0, z + hd], [x, y0 + rh, z + hd], [x, y0 + rh, z - hd]], ref, hex);
      this.quad('solid', [[x - w / 2, y0, z - d / 2], [x + w / 2, y0, z - d / 2], [x, y0 + rh * w / W, z - d / 2], [x, y0 + rh * w / W, z - d / 2]], ref, gableHex ?? hex);
      this.quad('solid', [[x - w / 2, y0, z + d / 2], [x + w / 2, y0, z + d / 2], [x, y0 + rh * w / W, z + d / 2], [x, y0 + rh * w / W, z + d / 2]], ref, gableHex ?? hex);
    }
  }
  // barrel (arched) roof, axis along local z; spans width w
  barrel(x, y0, z, w, d, rh, hex) { this.geo(T.arch(), x, y0, z, w / 2, rh, d, 0, hex); }

  // ---- signs (atlas cells)
  signCell(text, sub, style) {
    const key = style + '|' + text + '|' + (sub || '');
    let c = this.signCells.get(key);
    if (!c) { c = { idx: this.signList.length, text, sub, style }; this.signCells.set(key, c); this.signList.push(c); }
    return c;
  }
  // plane at local pos facing direction ry (0 = +z). both -> back side too
  sign(text, sub, style, x, y, z, w, h, ry = 0, both = false) {
    const c = this.signCell(text, sub, style);
    const col = 4, rows = 64;
    if (c.idx >= col * rows) return;
    const cx = c.idx % col, cy = Math.floor(c.idx / col);
    const u0 = cx / col, u1 = (cx + 1) / col, v1 = 1 - cy / rows, v0 = 1 - (cy + 1) / rows;
    const one = (r) => {
      const cs = Math.cos(r), sn = Math.sin(r);
      const p = (sx, yy) => [x + sx * w / 2 * cs, yy, z - sx * w / 2 * sn];
      const ref = [x - sn, y, z - cs];
      this.quad('sign', [p(-1, y - h / 2), p(1, y - h / 2), p(1, y + h / 2), p(-1, y + h / 2)], ref, 0xffffff, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    };
    // front normal for ry: (sin ry, cos ry). quad's ref flips winding as required.
    one(ry);
    if (both) { // back plane slightly behind, facing opposite
      const sn = Math.sin(ry), cs = Math.cos(ry);
      const c0 = this.signCell(text, sub, style);
      const bx = x - sn * 0.08, bz = z - cs * 0.08;
      const r2 = ry + Math.PI;
      const cs2 = Math.cos(r2), sn2 = Math.sin(r2);
      const p = (sx, yy) => [bx + sx * w / 2 * cs2, yy, bz - sx * w / 2 * sn2];
      this.quad('sign', [p(-1, y - h / 2), p(1, y - h / 2), p(1, y + h / 2), p(-1, y + h / 2)], [bx - sn2, y, bz - cs2], 0xffffff, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
      void c0;
    }
  }

  // ---- instances
  _inst(list, x, y, z, ry, sx, sy, sz, hex) {
    const m = this._m.makeRotationY(ry + this.rot).scale(this._v.set(sx, sy, sz));
    const [wx, wz] = this.W(x, z);
    m.setPosition(wx, y, wz);
    list.push({ m: m.clone(), hex, key: this.curKey });
  }
  car(x, z, ry = 0, hex = null, type = "car", y = 0.18) {
    const pal = [0xf2f2f2, 0xf2f2f2, 0xdcdcdc, 0x9aa0a6, 0x222428, 0x222428, 0x2f4f8f, 0xa02828, 0xc9c0a0, 0x3d6b4a, 0xe8c84a, 0x6a6e78];
    const h = hex ?? pal[Math.floor(this.rng() * pal.length)];
    this._inst(this.inst[type], x, y, z, ry, 1, 1, 1, h);
  }
  /** s = 1 is about a 6 m tree; hex = leaf colour meaning (see assetTree in landmarks.js), null = any green */
  tree(x, z, s = 1, hex = null, y = 0.14) {
    const ry = this.rng() * 6.28 + this.rot, sy = 0.85 + this.rng() * 0.3;
    if (hex == null) this.rng();   // (was the green picked from a palette: the rng sequence of the landmark stays the same)
    const [wx, wz] = this.W(x, z);
    this.trees.push({ x: wx, y, z: wz, ry, h: 6.2 * s * sy, hex });
  }
  /** shared furniture model; ry is local (0 = facing the landmark front) */
  prop(kind, x, z, { y = 0.14, ry = 0, h = 0, s = 1 } = {}) {
    const [wx, wz] = this.W(x, z);
    this.props.push({ kind, x: wx, y, z: wz, ry: ry + this.rot, h, s });
  }
}
