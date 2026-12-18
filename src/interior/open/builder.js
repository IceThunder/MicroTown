// =====================================================================
//  Coarse low-poly volume builder for A-class open interiors.
//  Local frame: x across (-W/2..W/2), z depth (-D/2 back .. +D/2 entrance side),
//  y up from the floor top (y = 0). Geometry is flat-shaded (baked face shade in
//  vertex colours) and merged into 3 meshes: solid, light (emissive), glass.
// =====================================================================
import * as THREE from 'three';

/** set by the hollow adapter (src/hollow/city/public.js) around a builder call: shell() then writes NO envelope (walls, floor slab, roof, windows)
 *  - the hollow shell is the exterior - but records its options in builder.shellOpts. Everything else (rooms, furniture, slabs, stairs) is unchanged. */
export const buildMode = { hollow: false };

const SHADE = { u: 1.0, d: 0.5, px: 0.86, nx: 0.78, pz: 0.92, nz: 0.7 };
const _c = new THREE.Color();

class Bucket {
  constructor() { this.p = []; this.c = []; this.i = []; this.u = []; }
  quad(a, b, c, d, r, g, bl) {
    const o = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) this.c.push(r, g, bl);
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  tri(a, b, c, r, g, bl) {
    const o = this.p.length / 3;
    this.p.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) this.c.push(r, g, bl);
    this.i.push(o, o + 1, o + 2);
  }
  /** textured quad (conveyor belt): uv u 0..1 across, v v0..v1 along */
  uvquad(a, b, c, d, v0, v1) {
    this.quad(a, b, c, d, 1, 1, 1);
    this.u.push(0, v0, 1, v0, 1, v1, 0, v1);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
  get tris() { return this.i.length / 3; }
}

export class VolumeBuilder {
  /**
   * W,D footprint (m), H storey clear height (m), levels = number of walkable floors.
   * Floor n sits at y = n*S (S = H + 0.3 slab). this.H = underside of the top ceiling (== H when levels = 1).
   */
  constructor(W, D, H, levels = 1, opt = {}) {
    // opt.down: the levels descend from the street (level 0 = street, then -1, -2 ... at -S, -2S ...); opt.S: custom level pitch
    this.hollow = buildMode.hollow; this.shellOpts = null;
    this.W = W; this.D = D; this.sh = H; this.S = opt.S ?? H + 0.3; this.levels = levels;
    this.down = !!opt.down; this.minLevel = this.down ? -(levels - 1) : 0;
    this.H = this.down ? H : (levels - 1) * this.S + H;
    this.oy = 0;              // current level offset (see at())
    this.solid = new Bucket(); this.light = new Bucket(); this.glass = new Bucket(); this.belt = new Bucket();
    this.colliders = [];      // local AABBs {minX,maxX,minZ,maxZ,y0,y1} (2D push-out, filtered by player height)
    this.walk = [];           // walkable AABBs {minX,maxX,minZ,maxZ,y0,y1}: slabs, stair treads (registered as world boxes)
    this.escalators = [];     // {axis,dir (movement sign along axis), minX..maxZ, y0, y1}
    this.lights = [];         // centres of ceiling light panels (info only)
  }

  /**
   * axis-aligned box centred at (x,z) with size (w,d), from y0 to y0+h.
   * o: { c: collide, k: 'solid'|'light'|'glass', skip: 'u'|'d'|'ud', m: colour multiplier (light) }
   */
  box(x, z, w, d, y0, h, hex, o = {}) {
    const bk = this[o.k || 'solid'];
    _c.set(hex);
    const m = o.m ?? 1;
    const R = _c.r * m, G = _c.g * m, B = _c.b * m;
    y0 += this.oy;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y0 + h;
    const sk = o.skip || '';
    const f = (s) => [R * s, G * s, B * s];
    if (!sk.includes('u')) bk.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], ...f(SHADE.u));
    if (!sk.includes('d')) bk.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], ...f(SHADE.d));
    bk.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], ...f(SHADE.px));
    bk.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], ...f(SHADE.nx));
    bk.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], ...f(SHADE.pz));
    bk.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], ...f(SHADE.nz));
    if (o.c) this.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1 });
    return this;
  }

  /** wedge ramp rising along +z (dir=1) or -z (dir=-1): y0 at the low end, y0+h at the high end */
  ramp(x, z, w, d, y0, h, hex, dir = 1, o = {}) {
    const bk = this[o.k || 'solid'];
    _c.set(hex);
    const f = (s) => [_c.r * s, _c.g * s, _c.b * s];
    const x0 = x - w / 2, x1 = x + w / 2;
    const zl = dir > 0 ? z - d / 2 : z + d / 2, zh = dir > 0 ? z + d / 2 : z - d / 2;
    y0 += this.oy;
    const yh = y0 + h;
    // slope top
    bk.quad([x0, y0, zl], [x1, y0, zl], [x1, yh, zh], [x0, yh, zh], ...f(0.95));
    // high end wall + sides
    if (dir > 0) bk.quad([x0, y0, zh], [x1, y0, zh], [x1, yh, zh], [x0, yh, zh], ...f(0.9));
    else bk.quad([x1, y0, zh], [x0, y0, zh], [x0, yh, zh], [x1, yh, zh], ...f(0.7));
    bk.tri([x1, y0, zl], [x1, y0, zh], [x1, yh, zh], ...f(SHADE.px));
    bk.tri([x0, y0, zh], [x0, y0, zl], [x0, yh, zh], ...f(SHADE.nx));
    if (o.c) this.colliders.push({ minX: x0, maxX: x1, minZ: Math.min(zl, zh), maxZ: Math.max(zl, zh), y0, y1: yh });
    return this;
  }

  /** emissive ceiling panel (flush under ceiling) */
  panel(x, z, w, d, hex = 0xfff2d8, m = 2.6) {
    this.box(x, z, w, d, this.sh - 0.08, 0.06, hex, { k: 'light', m, skip: 'u' });
    this.lights.push([x, z]);
    return this;
  }
  /** emissive vertical sign / screen (thin box) */
  sign(x, y0, z, w, h, d, hex, m = 2) { return this.box(x, z, w, d, y0, h, hex, { k: 'light', m }); }

  /**
   * axis-mapped helper: (a,p) = (along, perpendicular). axis 'x' -> x=a,z=p ; 'z' -> x=p,z=a.
   */
  boxA(axis, a, p, la, lp, y0, h, hex, o) {
    return axis === 'x' ? this.box(a, p, la, lp, y0, h, hex, o) : this.box(p, a, lp, la, y0, h, hex, o);
  }
  /** wall along `axis` at perpendicular position p between a0..a1 with door gaps [[centre,width],...] */
  wallA(axis, p, a0, a1, gaps = [], hex = 0xe9e6dc, h = this.sh, th = 0.25, y0 = 0) {
    const g = gaps.map(([c, w]) => [c - w / 2, c + w / 2]).sort((u, v) => u[0] - v[0]);
    let cur = a0;
    for (const [s, e] of g) { if (s > cur) this.seg(axis, p, cur, s, hex, h, th, y0); cur = Math.max(cur, e); }
    if (a1 > cur) this.seg(axis, p, cur, a1, hex, h, th, y0);
    // lintel above doorways
    for (const [s, e] of g) if (h > 2.4) this.boxA(axis, (s + e) / 2, p, e - s, th, y0 + 2.4, h - 2.4, hex, { skip: 'u' });
    return this;
  }
  seg(axis, p, s, e, hex, h, th, y0) {
    if (e - s < 0.05) return;
    this.boxA(axis, (s + e) / 2, p, e - s, th, y0, h, hex, { c: true });
  }

  /** rows of rooms along a strip. See layouts. */
  roomStrip({ axis, a0, a1, p, dir, depth, width = 8.5, doorW = 1.8, wallHex = 0xe9e6dc, h = this.sh, fill }) {
    const n = Math.max(1, Math.floor((a1 - a0) / width));
    const w = (a1 - a0) / n;
    const gaps = [];
    for (let i = 0; i < n; i++) gaps.push([a0 + (i + 0.5) * w, doorW]);
    this.wallA(axis, p, a0, a1, gaps, wallHex, h);
    for (let i = 1; i < n; i++) this.boxA(axis, a0 + i * w, p + dir * depth / 2, 0.25, depth, 0, h, wallHex, { c: true });
    if (fill) for (let i = 0; i < n; i++) fill(this, { axis, a: a0 + (i + 0.5) * w, p, dir, w, depth, i, n });
    return n;
  }

  /** floor shell: slab, ceiling, 4 walls (front wall has a 5 m gate gap), window strips, ceiling light grid */
  shell({ floorHex = 0xcfc8b8, ceilHex = 0xf1efe8, wallHex = 0xe9e6dc, gate = 5, winEvery = 6, roofGlass = false, noFloor = false } = {}) {
    const { W, D, H, sh } = this;
    if (this.hollow) {
      this.shellOpts = { floorHex, ceilHex, wallHex, gate, winEvery, roofGlass, noFloor };
      if (roofGlass) {   // mullion grid under the glass roof (the roof itself belongs to the hollow shell)
        const mx = W / 2 - 1, mz = D / 2 - 1;
        for (let x = -mx + 4; x < mx - 1; x += 8) this.box(x, 0, 0.25, D - 2, H - 0.25, 0.25, 0xe8ecee, { skip: 'u' });
        for (let z = -mz + 4; z < mz - 1; z += 8) this.box(0, z, W - 2, 0.25, H - 0.25, 0.25, 0xe8ecee, { skip: 'u' });
      }
      return this;
    }
    const th = 0.5, ix = W / 2 - 1, iz = D / 2 - 1;      // inner face of the shell
    if (!noFloor) this.box(0, 0, W - 1, D - 1, -0.2, 0.2, floorHex, { skip: 'd' });   // noFloor: the caller builds slab(0) with shaft holes
    this.box(0, 0, W - 1, D - 1, H, 0.3, ceilHex, { skip: 'u', k: roofGlass ? 'glass' : 'solid' });
    this.box(0, -iz - th / 2, W - 1, th, 0, H, wallHex, { c: true });           // back
    this.box(-ix - th / 2, 0, th, D - 1, 0, H, wallHex, { c: true });           // west
    this.box(ix + th / 2, 0, th, D - 1, 0, H, wallHex, { c: true });            // east
    const fw = (W - 1 - gate) / 2;
    this.box(-(gate / 2 + fw / 2), iz + th / 2, fw, th, 0, H, wallHex, { c: true });  // front-left
    this.box((gate / 2 + fw / 2), iz + th / 2, fw, th, 0, H, wallHex, { c: true });   // front-right
    this.box(0, iz + th / 2, gate, th, 3.2, H - 3.2, wallHex, { skip: 'u' });          // lintel over the gate
    // windows (glass strips on the inner faces), every storey
    const wy = Math.min(1.2, sh * 0.25), wh = Math.max(1.2, sh - wy - Math.max(0.8, sh * 0.18));
    for (let l = 0; l < this.levels; l++) {
      this.oy = l * this.S;
      for (let x = -ix + winEvery / 2; x < ix - 1; x += winEvery) this.pane('z', -iz + 0.03, x, winEvery * 0.6, wy, wh);
      for (let z = -iz + winEvery / 2; z < iz - 1; z += winEvery) {
        this.pane('x', -ix + 0.03, z, winEvery * 0.6, wy, wh);
        this.pane('x', ix - 0.03, z, winEvery * 0.6, wy, wh);
      }
    }
    this.oy = 0;
    if (roofGlass) {   // mullion grid under the glass roof
      for (let x = -ix + 4; x < ix - 1; x += 8) this.box(x, 0, 0.25, D - 2, H - 0.25, 0.25, 0xe8ecee, { skip: 'u' });
      for (let z = -iz + 4; z < iz - 1; z += 8) this.box(0, z, W - 2, 0.25, H - 0.25, 0.25, 0xe8ecee, { skip: 'u' });
    }
    return this;
  }

  /** single-quad window pane on a wall: normal axis 'z' (at z=p, centred at x=c) or 'x' */
  pane(axis, p, c, w, y0, h, hex = 0xbfe3f5) {
    _c.set(hex); y0 += this.oy;
    const q = (a, y) => axis === 'z' ? [a, y, p] : [p, y, a];
    this.glass.quad(q(c - w / 2, y0), q(c + w / 2, y0), q(c + w / 2, y0 + h), q(c - w / 2, y0 + h), _c.r, _c.g, _c.b);
    return this;
  }

  /** run fn with the build origin lifted to the floor of `level` */
  at(level, fn) { const o = this.oy; this.oy = level * this.S; fn(this); this.oy = o; return this; }

  /**
   * Intermediate floor slab (top at level*S) over `rect` minus `holes` ({x0,x1,z0,z1,open?}).
   * Walkable (this.walk). Hole edges get railings (collider 1 m) except the side named by hole.open ('+x','-x','+z','-z')
   * and edges lying on the slab boundary; o.edgeRails lists extra rect edges to rail.
   */
  slab(level, holes = [], o = {}) {
    const r = o.rect || { x0: -this.W / 2 + 1, x1: this.W / 2 - 1, z0: -this.D / 2 + 1, z1: this.D / 2 - 1 };
    const top = level * this.S, y0 = top - 0.3, hex = o.hex ?? 0xdcd7c8, oy = this.oy;
    this.oy = 0;
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const xs = [...new Set([r.x0, r.x1, ...holes.flatMap(h => [cl(h.x0, r.x0, r.x1), cl(h.x1, r.x0, r.x1)])])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i++) {
      const xa = xs[i], xb = xs[i + 1];
      if (xb - xa < 0.02) continue;
      const mx = (xa + xb) / 2;
      const cuts = holes.filter(h => h.x0 < mx && h.x1 > mx).map(h => [cl(h.z0, r.z0, r.z1), cl(h.z1, r.z0, r.z1)]).sort((a, b) => a[0] - b[0]);
      let z = r.z0;
      const emit = (za, zb) => {
        if (zb - za < 0.02) return;
        this.box(mx, (za + zb) / 2, xb - xa, zb - za, y0, 0.3, hex, {});
        this.walk.push({ minX: xa, maxX: xb, minZ: za, maxZ: zb, y0, y1: top });
      };
      for (const [za, zb] of cuts) { emit(z, za); z = Math.max(z, zb); }
      emit(z, r.z1);
    }
    const eps = 0.05, RH = 0x8c9399;
    const rail = (x0, x1, z0, z1) => {
      if (x1 - x0 < 0.05 && z1 - z0 < 0.05) return;
      this.box((x0 + x1) / 2, (z0 + z1) / 2, Math.max(0.08, x1 - x0), Math.max(0.08, z1 - z0), top, 1.0, RH, { c: true, skip: 'ud' });
    };
    for (const h of holes) {
      const x0 = cl(h.x0, r.x0, r.x1), x1 = cl(h.x1, r.x0, r.x1), z0 = cl(h.z0, r.z0, r.z1), z1 = cl(h.z1, r.z0, r.z1);
      if (h.open !== '-x' && x0 > r.x0 + eps) rail(x0, x0, z0, z1);
      if (h.open !== '+x' && x1 < r.x1 - eps) rail(x1, x1, z0, z1);
      if (h.open !== '-z' && z0 > r.z0 + eps) rail(x0, x1, z0, z0);
      if (h.open !== '+z' && z1 < r.z1 - eps) rail(x0, x1, z1, z1);
    }
    for (const e of o.edgeRails || []) {
      if (e === '+z') rail(r.x0, r.x1, r.z1, r.z1); else if (e === '-z') rail(r.x0, r.x1, r.z0, r.z0);
      else if (e === '+x') rail(r.x1, r.x1, r.z0, r.z1); else rail(r.x0, r.x0, r.z0, r.z1);
    }
    this.oy = oy;
    return this;
  }

  /** point from (a along, p perpendicular, y) */
  P(axis, a, p, y) { return axis === 'x' ? [a, y, p] : [p, y, a]; }

  /** triangular-prism wedge along `axis` (stringer / balustrade), low end at a0 rising toward dir by h over run */
  wedgeA(axis, a0, dir, p, wp, run, y0, h, hex) {
    const bk = this.solid; _c.set(hex);
    const f = (s) => [_c.r * s, _c.g * s, _c.b * s];
    y0 += this.oy;
    const a1 = a0 + dir * run, pa = p - wp / 2, pb = p + wp / 2;
    const P = (a, q, y) => this.P(axis, a, q, y);
    bk.quad(P(a0, pa, y0), P(a0, pb, y0), P(a1, pb, y0 + h), P(a1, pa, y0 + h), ...f(0.95));   // slope
    bk.quad(P(a1, pa, y0), P(a1, pb, y0), P(a1, pb, y0 + h), P(a1, pa, y0 + h), ...f(0.8));    // high-end face
    bk.tri(P(a0, pa, y0), P(a1, pa, y0), P(a1, pa, y0 + h), ...f(0.85));
    bk.tri(P(a0, pb, y0), P(a1, pb, y0), P(a1, pb, y0 + h), ...f(0.75));
    return this;
  }

  /**
   * Walkable stairs from `level` up to level+1: axis 'z'|'x' is the run direction, a0 the low-end coordinate,
   * dir (+1/-1) ascent direction, p the centre across, w the clear width. Steps <= 0.19 m (player step-up is 0.6).
   * Returns the slab hole {x0,x1,z0,z1,open} to pass to slab(level+1, [hole]).
   */
  stairs({ axis = 'z', a0, dir = 1, p, w = 3, level = 0, hex = 0xb8b2a2, tread = 0.3 }) {
    const rise = this.S, n = Math.ceil(rise / 0.19), rh = rise / n, base = level * this.S, oy = this.oy;
    this.oy = base;
    for (let k = 0; k < n - 1; k++) {
      const ac = a0 + dir * (k + 0.5) * tread, top = (k + 1) * rh;
      this.boxA(axis, ac, p, tread, w, 0, top, k % 2 ? hex : 0xc4beae, { skip: 'd' });
      this._walkA(axis, ac - tread / 2, ac + tread / 2, p - w / 2, p + w / 2, base, base + top);
    }
    const run = (n - 1) * tread;
    const wedge = (q) => this.wedgeA(axis, a0, dir, q, 0.12, run, 0, rise - rh, 0x9a958a);
    wedge(p - w / 2 - 0.06); wedge(p + w / 2 + 0.06);
    // stringer colliders (also rail the upper floor beside the opening)
    for (const q of [p - w / 2 - 0.06, p + w / 2 + 0.06]) {
      const [lo, hi] = [Math.min(a0, a0 + dir * run), Math.max(a0, a0 + dir * run)];
      const c = axis === 'z' ? { minX: q - 0.06, maxX: q + 0.06, minZ: lo, maxZ: hi } : { minX: lo, maxX: hi, minZ: q - 0.06, maxZ: q + 0.06 };
      this.colliders.push({ ...c, y0: base, y1: base + rise });
    }
    this.oy = oy;
    const lo = Math.min(a0, a0 + dir * run), hi = Math.max(a0, a0 + dir * run), pw = w / 2 + 0.12;
    return axis === 'z' ? { x0: p - pw, x1: p + pw, z0: lo, z1: hi, open: dir > 0 ? '+z' : '-z' }
      : { x0: lo, x1: hi, z0: p - pw, z1: p + pw, open: dir > 0 ? '+x' : '-x' };
  }
  _walkA(axis, a0, a1, p0, p1, y0, y1) {
    if (a0 > a1) [a0, a1] = [a1, a0];
    this.walk.push(axis === 'z' ? { minX: p0, maxX: p1, minZ: a0, maxZ: a1, y0, y1, tread: true } : { minX: a0, maxX: a1, minZ: p0, maxZ: p1, y0, y1, tread: true });
  }

  /**
   * Escalator: same walk collider as stairs (fine treads), a textured moving belt surface (belt bucket, animated by the
   * manager) and balustrades. move: +1 carries up the slope, -1 down. Returns the slab hole.
   */
  escalator({ axis = 'z', a0, dir = 1, p, w = 1.6, level = 0, move = 1, tread = 0.32 }) {
    const rise = this.S, n = Math.ceil(rise / 0.18), rh = rise / n, base = level * this.S, oy = this.oy;
    this.oy = base;
    for (let k = 0; k < n - 1; k++) this._walkA(axis, a0 + dir * k * tread, a0 + dir * (k + 1) * tread, p - w / 2, p + w / 2, base, base + (k + 1) * rh);
    const run = (n - 1) * tread, a1 = a0 + dir * run, yb = rh * 0.5;
    const P = (a, q, y) => this.P(axis, a, q, base + y);
    const vv = (s) => (move > 0 ? s : run - s) / (2 * tread);
    this.belt.uvquad(P(a0, p - w / 2, yb), P(a0, p + w / 2, yb), P(a1, p + w / 2, rise - rh * 0.5), P(a1, p - w / 2, rise - rh * 0.5), vv(0), vv(run));
    for (const q of [p - w / 2 - 0.2, p + w / 2 + 0.2]) {
      this.wedgeA(axis, a0, dir, q, 0.4, run, 0, rise - rh + 0.5, 0x8c969e);
      const [lo, hi] = [Math.min(a0, a1), Math.max(a0, a1)];
      const c = axis === 'z' ? { minX: q - 0.2, maxX: q + 0.2, minZ: lo, maxZ: hi } : { minX: lo, maxX: hi, minZ: q - 0.2, maxZ: q + 0.2 };
      this.colliders.push({ ...c, y0: base, y1: base + rise });
    }
    const [lo, hi] = [Math.min(a0, a1), Math.max(a0, a1)], pw = w / 2 + 0.4;
    const hole = axis === 'z' ? { x0: p - pw, x1: p + pw, z0: lo, z1: hi, open: dir > 0 ? '+z' : '-z' }
      : { x0: lo, x1: hi, z0: p - pw, z1: p + pw, open: dir > 0 ? '+x' : '-x' };
    const inset = axis === 'z' ? { minX: p - w / 2, maxX: p + w / 2, minZ: hole.z0, maxZ: hole.z1 } : { minX: hole.x0, maxX: hole.x1, minZ: p - w / 2, maxZ: p + w / 2 };
    this.escalators.push({ axis, dir: dir * move, ...inset, y0: base, y1: base + rise });
    this.oy = oy;
    return hole;
  }

  /** simple tree: trunk + two canopy blocks */
  tree(x, z, h = 4, hex = 0x3f7a3f, c = true) {
    this.box(x, z, 0.35, 0.35, 0, h * 0.45, 0x6b4a2f, { c });
    this.box(x, z, h * 0.55, h * 0.55, h * 0.4, h * 0.35, hex);
    this.box(x, z, h * 0.34, h * 0.34, h * 0.7, h * 0.3, hex);
    return this;
  }

  /** ceiling lights over a rectangle */
  lightGridRect(x0, x1, z0, z1, every = 8, w = 3, d = 0.7, hex = 0xfff2d8, m = 2.6) {
    const nx = Math.max(1, Math.round((x1 - x0) / every)), nz = Math.max(1, Math.round((z1 - z0) / every));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
      this.panel(x0 + (i + 0.5) * (x1 - x0) / nx, z0 + (j + 0.5) * (z1 - z0) / nz, w, d, hex, m);
  }

  stats() { return { solid: this.solid.tris, light: this.light.tris, glass: this.glass.tris, belt: this.belt.tris }; }
}
