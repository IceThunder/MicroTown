// NC 北辰区 — placement + geometry engine shared by the NC prop kinds: local-frame drawing (+Z = front, faces the street),
// door lanes / own overlap grid / kit.placeable footprint checks, three merged meshes (solid, emissive, text quads).
import * as THREE from 'three';

class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.m = new THREE.Matrix4(); this.n3 = new THREE.Matrix3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color(); this.cache = new Map(); }
  _src(geo) { let c = this.cache.get(geo); if (c) return c; const g = geo.index ? geo.toNonIndexed() : geo; c = { p: g.attributes.position.array, n: g.attributes.normal.array }; this.cache.set(geo, c); return c; }
  add(geo, x, y, z, col, ry, sx, sy, sz) {
    this.e.set(0, ry, 0); this.q.setFromEuler(this.e); this.p.set(x, y, z); this.s.set(sx, sy, sz);
    this.m.compose(this.p, this.q, this.s); this.n3.getNormalMatrix(this.m);
    const { p, n } = this._src(geo), e = this.m.elements, k = this.n3.elements, c = this.c.set(col), P = this.pos, N = this.nor, C = this.col;
    for (let i = 0; i < p.length; i += 3) {
      const X = p[i], Y = p[i + 1], Z = p[i + 2], nx = n[i], ny = n[i + 1], nz = n[i + 2];
      P.push(e[0] * X + e[4] * Y + e[8] * Z + e[12], e[1] * X + e[5] * Y + e[9] * Z + e[13], e[2] * X + e[6] * Y + e[10] * Z + e[14]);
      const ax = k[0] * nx + k[3] * ny + k[6] * nz, ay = k[1] * nx + k[4] * ny + k[7] * nz, az = k[2] * nx + k[5] * ny + k[8] * nz, l = Math.hypot(ax, ay, az) || 1;
      N.push(ax / l, ay / l, az / l); C.push(c.r, c.g, c.b);
    }
  }
  get tris() { return this.pos.length / 9; }
  build() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere(); return g;
  }
}
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8), CYL5 = new THREE.CylinderGeometry(1, 1, 1, 5), ICO0 = new THREE.IcosahedronGeometry(1, 0), ICO1 = new THREE.IcosahedronGeometry(1, 1);
const CONE = new THREE.ConeGeometry(1, 1, 4);

export function createEngine(kit, { triBudget = 120000, doorClear = 3.2, atlasCols = 4, atlasRows = 2 } = {}) {
  const { ctx, plan, d, rng } = kit, rect = d.rect;
  const B = new Builder(), E = new Builder(), TX = { pos: [], nor: [], uv: [] };
  // ---- doors (positions can be moved by hollow modules; read now) ----
  const doorGrid = new Map(), dk = (x, z) => Math.floor(x / 20) + ',' + Math.floor(z / 20);
  for (const o of plan.doors || []) {
    if (o.x < rect.minX - 10 || o.x > rect.maxX + 10 || o.z < rect.minZ - 10 || o.z > rect.maxZ + 10) continue;
    const k = dk(o.x, o.z); (doorGrid.get(k) || doorGrid.set(k, []).get(k)).push(o);
  }
  const nearDoor = (b) => {
    for (let x = b.minX - doorClear - 20; x <= b.maxX + doorClear + 20; x += 20) for (let z = b.minZ - doorClear - 20; z <= b.maxZ + doorClear + 20; z += 20)
      for (const o of doorGrid.get(dk(x, z)) || [])
        if (o.x > b.minX - doorClear && o.x < b.maxX + doorClear && o.z > b.minZ - doorClear && o.z < b.maxZ + doorClear) return true;
    return false;
  };
  // ---- own overlap grid ----
  const mine = new Map(), mk = (i, j) => i + ',' + j;
  const mineHit = (b, m = 0.3) => {
    for (let i = Math.floor((b.minX - m) / 8); i <= Math.floor((b.maxX + m) / 8); i++) for (let j = Math.floor((b.minZ - m) / 8); j <= Math.floor((b.maxZ + m) / 8); j++)
      for (const q of mine.get(mk(i, j)) || []) if (b.maxX + m > q.minX && b.minX - m < q.maxX && b.maxZ + m > q.minZ && b.minZ - m < q.maxZ) return true;
    return false;
  };
  const mineAdd = (b) => { for (let i = Math.floor(b.minX / 8); i <= Math.floor(b.maxX / 8); i++) for (let j = Math.floor(b.minZ / 8); j <= Math.floor(b.maxZ / 8); j++) (mine.get(mk(i, j)) || mine.set(mk(i, j), []).get(mk(i, j))).push(b); };
  const toW = (cx, cz, ry, lx, lz) => [cx + lx * Math.cos(ry) + lz * Math.sin(ry), cz - lx * Math.sin(ry) + lz * Math.cos(ry)];
  const aabb = (cx, cz, ry, [x0, x1, z0, z1]) => {
    const ps = [toW(cx, cz, ry, x0, z0), toW(cx, cz, ry, x1, z0), toW(cx, cz, ry, x0, z1), toW(cx, cz, ry, x1, z1)];
    return { minX: Math.min(...ps.map(p => p[0])), maxX: Math.max(...ps.map(p => p[0])), minZ: Math.min(...ps.map(p => p[1])), maxZ: Math.max(...ps.map(p => p[1])) };
  };
  // ---- local drawing frame ----
  const frame = (x, z, ry, y) => {
    const w = (lx, lz) => toW(x, z, ry, lx, lz);
    return {
      box(lx, y0, lz, sx, h, sz, col, em = false, dry = 0) { const [wx, wz] = w(lx, lz); (em ? E : B).add(BOX, wx, y + y0 + h / 2, wz, col, ry + dry, sx, h, sz); },
      cyl(lx, y0, lz, r, h, col, em = false, seg = 8) { const [wx, wz] = w(lx, lz); (em ? E : B).add(seg === 5 ? CYL5 : CYL8, wx, y + y0 + h / 2, wz, col, 0, r, h, r); },
      ball(lx, cy, lz, r, col, sy = 1, fine = false, em = false) { const [wx, wz] = w(lx, lz); (em ? E : B).add(fine ? ICO1 : ICO0, wx, y + cy, wz, col, 0.5, r, r * sy, r); },
      /** four-sided pyramid roof (sx x sz footprint) */
      roof(lx, y0, lz, sx, h, sz, col, dry = 0) { const [wx, wz] = w(lx, lz); B.add(CONE, wx, y + y0 + h / 2, wz, col, ry + dry + Math.PI / 4, sx * 0.7071, h, sz * 0.7071); },
      /** text quad facing local +Z (cell index in the atlas) */
      sign(cell, lx, cy, lz, sw, sh, back = false) {
        const f = back ? -1 : 1, [wx, wz] = w(lx, lz), c = Math.cos(ry) * f, s = Math.sin(ry) * f, nx = Math.sin(ry) * f, nz = Math.cos(ry) * f;
        const col = cell % atlasCols, row = Math.floor(cell / atlasCols), u0 = (col + 0.02) / atlasCols, u1 = (col + 0.98) / atlasCols, v0 = 1 - (row + 0.98) / atlasRows, v1 = 1 - (row + 0.02) / atlasRows;
        const P = (sx_, sy_) => [wx + sx_ * c, y + cy + sy_, wz - sx_ * s];
        const a = P(-sw / 2, -sh / 2), b = P(sw / 2, -sh / 2), cc = P(sw / 2, sh / 2), dd = P(-sw / 2, sh / 2);
        for (const [p, uv] of [[a, [u0, v0]], [b, [u1, v0]], [cc, [u1, v1]], [a, [u0, v0]], [cc, [u1, v1]], [dd, [u0, v1]]]) { TX.pos.push(...p); TX.nor.push(nx, 0, nz); TX.uv.push(...uv); }
      },
    };
  };
  const tris = () => B.tris + E.tris + TX.pos.length / 9;
  /** try to place a prop: prop = { fp:[x0,x1,z0,z1], r, h, cols?, draw(g) }; opt.checks = local points to test instead of the footprint corners */
  function place(prop, x, z, ry, y, opt = {}) {
    if (tris() > triBudget) return false;
    const b = aabb(x, z, ry, prop.fp);
    if (mineHit(b) || nearDoor(b)) return false;
    if (!opt.checks && !kit.placeable(x, z, prop.r)) return false;
    const pts = opt.checks || [[prop.fp[0], prop.fp[2]], [prop.fp[1], prop.fp[2]], [prop.fp[0], prop.fp[3]], [prop.fp[1], prop.fp[3]]];
    for (const [lx, lz] of pts) { const [wx, wz] = toW(x, z, ry, lx, lz); if (!kit.placeable(wx, wz, 0.15)) return false; }
    const cols = prop.cols || [[prop.fp[0], prop.fp[1], prop.fp[2], prop.fp[3], prop.h]];
    for (const [x0, x1, z0, z1] of cols) if (nearDoor(aabb(x, z, ry, [x0, x1, z0, z1]))) return false;
    mineAdd(b);
    for (const [x0, x1, z0, z1, h] of cols) { const c = aabb(x, z, ry, [x0, x1, z0, z1]); kit.collider({ ...c, y0: y, y1: y + h }); }
    prop.draw(frame(x, z, ry, y), rng); return true;
  }
  /** walk the sidewalks of every road line of the district; cfg = { props, weights:{type:{kind:p}}, spots:{kind:(hw,sw)=>[offsets]}, dens(x,z,type)->0..1, stats } */
  function walk(cfg) {
    const { CELL, HALF, ROAD_TYPES: R } = plan, typeFor = (i) => (i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street');
    const i0 = Math.round((rect.minX + HALF) / CELL), i1 = Math.round((rect.maxX + HALF) / CELL), j0 = Math.round((rect.minZ + HALF) / CELL), j1 = Math.round((rect.maxZ + HALF) / CELL);
    const crossHalf = (idx) => R[typeFor(idx)].width / 2;
    const line = (axis, idx, side) => {
      const type = typeFor(idx), hw = R[type].width / 2, sw = R[type].sidewalk, W = cfg.weights[type], L = -HALF + idx * CELL, a0 = axis === 'z' ? j0 : i0, a1 = axis === 'z' ? j1 : i1;
      for (let s = a0; s < a1; s++) {
        const base = -HALF + s * CELL, lo = base + crossHalf(s) + 7, hi = base + CELL - crossHalf(s + 1) - 7;
        const mx = axis === 'z' ? L : base + CELL / 2, mz = axis === 'z' ? base + CELL / 2 : L;
        const dens = cfg.dens(mx, mz, type); if (dens <= 0) continue;
        let t = lo + rng() * 3;
        while (t < hi) {
          const r = rng(); let kind = null, acc = 0;
          for (const k in W) { acc += W[k] * dens; if (r < acc) { kind = k; break; } }
          if (!kind) { t += 4 + rng() * 5; continue; }
          const pr = cfg.props[kind], len = pr.len;
          if (t + len > hi) break;
          const c = t + len / 2, ry = axis === 'z' ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0);
          let ok = false;
          for (const o of cfg.spots[kind](hw, sw)) {
            const cx = axis === 'z' ? L + side * o : c, cz = axis === 'z' ? c : L + side * o;
            if (place(pr, cx, cz, ry, o <= hw ? 0.18 : 0.1)) { ok = true; if (cfg.stats) cfg.stats[kind] = (cfg.stats[kind] || 0) + 1; if (cfg.sample && !cfg.sample[kind]) cfg.sample[kind] = [+cx.toFixed(1), +cz.toFixed(1), +ry.toFixed(2)]; break; }
          }
          t += ok ? len + 1.5 + rng() * 6 : 3.5 + rng() * 3;
        }
      }
    };
    for (let i = i0 + 1; i < i1; i++) for (const sd of [-1, 1]) line('z', i, sd);
    for (let j = j0 + 1; j < j1; j++) for (const sd of [-1, 1]) line('x', j, sd);
  }
  /** build the three meshes; glow/signLevel = [day, night] colour multipliers of the emissive / text meshes */
  function finish({ atlas, glow = [0.4, 1.3], signLevel = [0.75, 1.15] }) {
    const { group } = kit;
    const matS = new THREE.MeshLambertMaterial({ vertexColors: true }), matE = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const gS = B.build(), gE = E.build();
    const mesh = (g, mat, cast) => { if (!g) return null; const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m); return m; };
    mesh(gS, matS, true); mesh(gE, matE, false);
    const matT = new THREE.MeshBasicMaterial({ map: atlas, color: 0xffffff });
    if (TX.pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(TX.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(TX.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(TX.uv, 2));
      g.computeBoundingSphere(); mesh(g, matT, false);
    }
    ctx.onTimeChange((c) => { const n = c.nightFactor ?? 0; matE.color.setScalar(glow[0] + (glow[1] - glow[0]) * n); matT.color.setScalar(signLevel[0] + (signLevel[1] - signLevel[0]) * n); });
    return { tris: Math.round(tris()), meshes: group.children.length };
  }
  return { place, walk, finish, aabb, toW, nearDoor, mineHit, B, E, TX, frame, tris };
}
