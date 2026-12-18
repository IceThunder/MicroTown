// =====================================================================
//  City-wide hollow rollout, phase 2: PUBLIC buildings (HOLLOW.md section 5). Generic adapter:
//    landmark lot of a supported kind  ->  one hollow entry  (shell: real walls / door opening / roof / ground slab, streamed with the
//    240/480 m shell tile;  interior: the existing open-interior VolumeBuilder output, streamed by distance, generator-paced).
//
//  Supported kinds: PUBLIC_KINDS in ../lots.js (schools, library). To add a kind:
//    1. PUBLIC_KINDS row (footprint W x D, H, levels, facade kind, colours) - the footprint is OUR choice, the builder is parametric;
//    2. BUILDERS row below (the open-interior builder; it must use b.shell() once and its levels / H must equal the row);
//    3. the landmark builder (b1/b2/b3...) gets the `L.hollow` branch: hollowMass(k, L) instead of the main mass, rooftop details with noRec().
//  Everything else (door move, doorway, E prompt / scene cut / door prop suppression, plinth-like far proxy) is generic.
//
//  Frames: see lots.js. builder-local (x across, z depth with +z = entrance side, y = 0 at the ground-floor top) maps to the world by
//  center + R(rot) (x,z), world y = PUBLIC_YB + y. Walls 0.5 m (the builder's own envelope: outer W-1 x D-1, inner W-2 x D-2).
//
//  Interior converter: VolumeBuilder output (solid / light / glass buckets of flat-shaded, baked-shade quads) -> one cached template per kind
//  (BufferGeometry in builder-local coords + local colliders). An interior is: 3 meshes (clones of the template geometry with a rotation /
//  translation matrix: no per-lot vertex work) + colliders transformed to world AABBs (walls 'wall', slabs 'floor', stair treads 'stair').
//  Templates are built at load (prewarm) so no frame ever pays for a builder run.
// =====================================================================
import { hollowPublicLots, PUBLIC_KINDS, PUBLIC_YB } from '../lots.js';
import { buildMode } from '../../interior/open/builder.js';
import { buildSchool } from '../../interior/open/school.js';
import { buildLibrary } from '../../interior/open/library.js';
import { buildHospital } from '../../interior/open/hospital.js';
import { buildMuseum } from '../../interior/open/museum.js';
import { buildUniversity } from '../../interior/open/university.js';
import { buildMall } from '../../interior/open/mall.js';
import { buildCommunityHall } from '../../interior/open/communityHall.js';
import { buildParkHouse } from '../../interior/open/parkHouse.js';
import { buildStation, buildCoachStation } from '../../interior/open/station.js';
import { cjkFont } from '../../core/i18n.js';

const BUILDERS = {
  schoolElementary: (W, D) => buildSchool(W, D, 3, 'schoolElementary'),
  schoolJunior: (W, D) => buildSchool(W, D, 3, 'schoolJunior'),
  schoolHigh: (W, D) => buildSchool(W, D, 4, 'schoolHigh'),
  library: (W, D) => buildLibrary(W, D),
  hospital: (W, D) => buildHospital(W, D),
  museum: (W, D) => buildMuseum(W, D),
  university: (W, D) => buildUniversity(W, D),
  shoppingMall: (W, D) => buildMall(W, D, 4, false),
  departmentStore: (W, D) => buildMall(W, D, 8, true),
  communityHall: (W, D) => buildCommunityHall(W, D),
  parkHouse: (W, D) => buildParkHouse(W, D),
  'trainStation:hub': (W, D) => buildStation(W, D, 'hub'),
  'trainStation:coach': (W, D) => buildCoachStation(W, D),
};
const WALL_T = 0.5, GATE_H = 3.2, CANOPY_Y = 3.5;

// ------------------------------------------------------------ interior templates
/** Bucket {p,c,i} -> BufferGeometry with flat per-triangle normals (builder faces are not consistently wound: the material is double sided) */
function bucketGeometry(THREE, bk, clamp = false) {
  const n = bk.p.length / 3, nor = new Float32Array(n * 3), pos = bk.p;
  for (let t = 0; t < bk.i.length; t += 3) {
    const a = bk.i[t], b = bk.i[t + 1], c = bk.i[t + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const v of [a, b, c]) { nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  let col = bk.c;
  if (clamp) {   // emissive panels / signs: the builder bakes colour multipliers up to 2.6 for its unlit material; here the lamp material adds the (night-scaled) glow, keep albedo <= 0.8 (bloom-safe)
    col = new Array(bk.c.length);
    const big = new Uint8Array(n);   // large lit faces (signs, boards) bloom as a solid slab: dim them
    for (let t = 0; t < bk.i.length; t += 3) {
      const a = bk.i[t], b = bk.i[t + 1], c = bk.i[t + 2];
      const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
      if (0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 2.0) big[a] = big[b] = big[c] = 1;
    }
    for (let i = 0; i < bk.c.length; i += 3) { const m = Math.max(bk.c[i], bk.c[i + 1], bk.c[i + 2], 1e-6), k = Math.min(1, (big[i / 3] ? 0.7 : 0.8) / m); col[i] = bk.c[i] * k; col[i + 1] = bk.c[i + 1] * k; col[i + 2] = bk.c[i + 2] * k; }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (bk.u.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(bk.u, 2));
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(bk.i, 1) : new THREE.Uint16BufferAttribute(bk.i, 1));
  g.computeBoundingSphere();
  return g;
}

const templates = new Map();
const SIGNS = [];   // text sign cells (atlas built in buildCityPublic)
function template(THREE, kind) {
  let t = templates.get(kind);
  if (t) return t;
  const c = PUBLIC_KINDS[kind], t0 = performance.now();
  buildMode.hollow = true;
  let b;
  try { b = BUILDERS[kind](c.W, c.D); } finally { buildMode.hollow = false; }
  if (Math.abs(b.sh - c.H) > 1e-6 || b.levels !== c.levels) console.warn('[hollow public] builder / PUBLIC_KINDS mismatch for', kind, b.sh, c.H, b.levels, c.levels);
  const so = b.shellOpts;
  if (so && (so.floorHex !== c.floorHex || so.ceilHex !== c.ceilHex || so.gate !== c.gate)) console.warn('[hollow public] shell options differ from PUBLIC_KINDS for', kind, so);
  const geo = {};
  for (const [k, name] of [['solid', 'vc'], ['light', 'lamp'], ['glass', 'glass'], ['belt', 'belt']]) if (b[k].i.length) geo[name] = bucketGeometry(THREE, b[k], name === 'lamp');
  const cols = [];
  for (const q of b.colliders) cols.push({ minX: q.minX, maxX: q.maxX, minZ: q.minZ, maxZ: q.maxZ, y0: q.y0, y1: q.y1, role: 'wall' });
  for (const q of b.walk) cols.push({ minX: q.minX, maxX: q.maxX, minZ: q.minZ, maxZ: q.maxZ, y0: q.y0, y1: q.y1, role: q.tread ? 'stair' : 'floor' });
  const signs = (b.textSigns || []).map(q => ({ ...q, idx: SIGNS.push(q) - 1 }));
  t = { geo, cols, signs, tris: b.solid.tris + b.light.tris + b.glass.tris, ms: performance.now() - t0, b };
  templates.set(kind, t);
  return t;
}

// ------------------------------------------------------------ builder-local -> world writer
const letter = (dx, dz) => dx > 0.5 ? 'e' : dx < -0.5 ? 'w' : dz > 0.5 ? 's' : 'n';
function frame(api, H) {
  const { cs, sn, yb } = H, [ox, oz] = H.center;
  const W = (x, z) => [ox + x * cs + z * sn, oz - x * sn + z * cs];
  const map = { e: letter(cs, -sn), w: letter(-cs, sn), s: letter(sn, cs), n: letter(-sn, -cs), u: 'u', d: 'd' };
  const mapSkip = (sk) => { let o = ''; for (const ch of sk) o += map[ch]; return o; };
  const aabb = (x0, z0, x1, z1) => { const [ax, az] = W(x0, z0), [bx, bz] = W(x1, z1); return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)]; };
  return {
    box(name, x0, y0, z0, x1, y1, z1, o = {}) {
      const [a, b, c, d] = aabb(x0, z0, x1, z1);
      const oo = { ...o };
      if (o.skip) oo.skip = mapSkip(o.skip);
      if (o.uvFace) oo.uvFace = map[o.uvFace];
      api.box(name, a, y0 + yb, b, c, y1 + yb, d, oo);
    },
    /** textured / coloured quad from builder-local points [x,y,z] (CCW seen from the normal side), local normal n */
    quad(name, pts, n, c, uv) {
      const P = pts.map(([x, y, z]) => { const [wx, wz] = W(x, z); return [wx, y + yb, wz]; });
      api.quad(name, P, [n[0] * cs + n[2] * sn, n[1], -n[0] * sn + n[2] * cs], c, uv);
    },
    collider(x0, z0, x1, z1, y0, y1, role = 'wall') {
      const [a, b, c, d] = aabb(x0, z0, x1, z1);
      api.addCollider({ minX: a, maxX: c, minZ: b, maxZ: d, y0: y0 + yb, y1: y1 + yb, role });
    },
    aabb,
  };
}

// ------------------------------------------------------------ hub: stair + escalator pair from the hall floor down to the S36 street (y -6)
function hubStairs(F, c, hole) {
  const RISE = 6.2, N = Math.ceil(RISE / 0.19), RH = RISE / N, T = 0.3, zTop = hole.z1 - 0.1, yLow = -RISE - 0.1;
  const flights = [{ x0: -1.4, x1: 0.6, esc: false }, { x0: 2.3, x1: 3.7, esc: true }];
  const grey = [0xc4beae, 0xb8b2a2], wallC = 0xdad7cf;
  for (const f of flights) {
    for (let k = 1; k < N; k++) {
      const za = zTop - k * T, zb = zTop - (k - 1) * T, top = -k * RH;
      F.box('pubVc', f.x0, yLow, za, f.x1, top, zb, { color: f.esc ? 0x6e747a : grey[k % 2], skip: 'd' });
      F.collider(f.x0, za, f.x1, zb, yLow, top, 'stair');
    }
    if (f.esc) {   // belt: visual only (the treads are the stair colliders)
      const y = (z) => -(zTop - z) * RH / T - 0.09, zb = zTop - (N - 1) * T, L = Math.hypot(zTop - zb, y(zTop) - y(zb)), nn = [0, 1, -RH / T], l = Math.hypot(nn[1], nn[2]);
      F.quad('pubBelt', [[f.x0, y(zTop), zTop], [f.x1, y(zTop), zTop], [f.x1, y(zb), zb], [f.x0, y(zb), zb]], [0, nn[1] / l, nn[2] / l], 0xffffff, [[0, 0], [1, 0], [1, L / 0.64], [0, L / 0.64]]);
    }
  }
  // cheek walls / balustrades (groups of 4 treads) and the core between the flights
  const side = (x0, x1, h) => {
    for (let g = 0; g * 4 + 1 < N; g++) {
      const k0 = g * 4 + 1, k1 = Math.min(k0 + 3, N - 1), za = zTop - k1 * T, zb = zTop - (k0 - 1) * T, top = -k0 * RH + h;
      F.box('pubVc', x0, yLow, za, x1, top, zb, { color: wallC, skip: 'd' });
      F.collider(x0, za, x1, zb, yLow, top, 'wall');
    }
  };
  side(-1.5, -1.4, 0.95); side(0.6, 2.0, 0.95); side(2.0, 2.3, 1.05); side(3.7, 4.0, 1.05); side(4.0, 4.1, 0.95);
  // rail on the hall floor along the hole's north edge (nobody walks off the floor into the stairwell); it starts above head height of the street level, so the
  // street-level walker leaving the stair foot passes underneath
  F.box('pubVc', hole.x0, -0.3, hole.z0, hole.x1, 1.0, hole.z0 + 0.3, { color: wallC, skip: '' });
  F.collider(hole.x0, hole.z0, hole.x1, hole.z0 + 0.3, -0.3, 1.0, 'wall');
}

// ------------------------------------------------------------ shell
function shell(api, H) {
  const c = H.cfg, F = frame(api, H), S = H.S;
  const ex = c.W / 2 - WALL_T, ix = c.W / 2 - 1, ez = c.D / 2 - WALL_T, iz = c.D / 2 - 1;      // outer / inner half extents
  const Hh = (c.levels - 1) * S + c.H, Ht = H.Hw, Htop = H.Htot;                                 // ceiling underside / top of the walkable levels / building top
  const fac = 'lm' + c.face, gate = c.gate;
  // one facade piece: along-range [a0,a1] of a wall whose full facade runs A0..A1; uv: 2 bays x 2 storeys per atlas tile, bays of ~3.6 m
  const piece = (alongX, p0, p1, A0, A1, q0, q1, y0, y1, out, skip = 'ud') => {
    const nb = Math.max(2, Math.round((A1 - A0) / 3.6)), u = (a) => (a - A0) / (A1 - A0) * nb * 0.5, v = (y) => y / (2 * S);
    const o = { color: c.wall, skip, uvRect: [u(p0), v(y0), u(p1), v(y1)], uvFace: out, uvOther: c.uvOther };
    if (alongX) F.box(fac, p0, y0, q0, p1, y1, q1, o); else F.box(fac, q0, y0, p0, q1, y1, p1, o);
  };
  const Hw = c.extra ? Htop : Hh;                                                                // wall height (solid extra storeys continue the facade)
  // ground slab (only its top is visible) + collider
  const hole = c.floorHole;
  const slab = (x0, z0, x1, z1) => { F.box('pubVc', x0, -0.3, z0, x1, 0, z1, { color: c.floorHex, skip: 'dewns' }); F.collider(x0, z0, x1, z1, -0.3, 0, 'floor'); };
  if (!hole) slab(-ex, -ez, ex, ez);
  else { slab(-ex, -ez, hole.x0, ez); slab(hole.x1, -ez, ex, ez); slab(hole.x0, -ez, hole.x1, hole.z0); slab(hole.x0, hole.z1, hole.x1, ez); hubStairs(F, c, hole); }
  // walls: back (-z), sides, front (+z) with the doorway
  const bg = c.backGate;
  if (bg) { piece(true, -ix, -bg / 2, -ex, ex, -ez, -iz, 0, Hw, 'n'); piece(true, bg / 2, ix, -ex, ex, -ez, -iz, 0, Hw, 'n'); piece(true, -bg / 2, bg / 2, -ex, ex, -ez, -iz, GATE_H, Hw, 'n', 'u'); }
  else piece(true, -ix, ix, -ex, ex, -ez, -iz, 0, Hw, 'n');
  piece(false, -ez, ez, -ez, ez, -ex, -ix, 0, Hw, 'w');
  piece(false, -ez, ez, -ez, ez, ix, ex, 0, Hw, 'e');
  // street facade (front, +z): REAL window openings - piers + spandrels are facade boxes, each opening holds a glass pane (both faces) mid-wall;
  // the wall colliders below stay solid (glass blocks). Bays that touch the doorway stay solid.
  {
    const nbF = Math.max(2, Math.round(2 * ex / 3.6)), bwF = 2 * ex / nbF, pierW = 0.45, zm = (iz + ez) / 2;
    const solid = (p0, p1, y0, y1) => { if (p1 - p0 > 0.04 && y1 - y0 > 0.04) piece(true, p0, p1, -ex, ex, iz, ez, y0, y1, 's'); };
    for (let i = 0; i < nbF; i++) {
      const a0 = Math.max(-ex + i * bwF, -ix), a1 = Math.min(-ex + (i + 1) * bwF, ix);
      if (a1 - a0 < 0.05) continue;
      if (a1 > -gate / 2 - 0.05 && a0 < gate / 2 + 0.05) { solid(a0, Math.min(a1, -gate / 2), 0, Hw); solid(Math.max(a0, gate / 2), a1, 0, Hw); continue; }
      const pa = Math.min(a0 + pierW, a1);
      solid(a0, pa, 0, Hw);
      for (let l = 0; l * S < Hw - 0.01; l++) {
        const yTop = Math.min((l + 1) * S, Hw);
        if (l >= c.levels) { solid(pa, a1, l * S, yTop); continue; }
        const sill = l * S + 0.2 * S, head = Math.min(l * S + 0.78 * S, yTop - 0.05);
        solid(pa, a1, l * S, sill); solid(pa, a1, head, yTop);
        F.box('glass', pa, sill, zm - 0.03, a1, head, zm + 0.03, { color: 0xffffff, skip: 'udew' });
      }
    }
  }
  piece(true, -gate / 2, gate / 2, -ex, ex, iz, ez, GATE_H, Hw, 's', 'u');           // lintel over the doorway
  if (bg) { F.collider(-ix, -ez, -bg / 2, -iz, 0, Hw); F.collider(bg / 2, -ez, ix, -iz, 0, Hw); F.collider(-bg / 2, -ez, bg / 2, -iz, GATE_H, Hw); } else F.collider(-ix, -ez, ix, -iz, 0, Hw);
  F.collider(-ex, -ez, -ix, ez, 0, Hw); F.collider(ix, -ez, ex, ez, 0, Hw);
  F.collider(-ix, iz, -gate / 2, ez, 0, Hw); F.collider(gate / 2, iz, ix, ez, 0, Hw); F.collider(-gate / 2, iz, gate / 2, ez, GATE_H, Hw);
  const pc = c.roof, pt = 0.25, ph = 0.6, top = Htop;
  if (c.roofGlass) {   // glass roof (park house): thin glass slab + a frame rim; mullions hang inside (builder)
    F.box('glass', -ex, Hh, -ez, ex, Hh + 0.12, ez, { color: 0xffffff });
    F.box('metal', -ex, Hh, -ez, ex, Hh + 0.5, -ez + pt, { color: 0xeceee8 }); F.box('metal', -ex, Hh, ez - pt, ex, Hh + 0.5, ez, { color: 0xeceee8 });
    F.box('metal', -ex, Hh, -ez + pt, -ex + pt, Hh + 0.5, ez - pt, { color: 0xeceee8 }); F.box('metal', ex - pt, Hh, -ez + pt, ex, Hh + 0.5, ez - pt, { color: 0xeceee8 });
  } else {
    // ceiling slab of the walkable levels (ceiling colour underneath), roof colour on top of the building
    F.box('pubVc', -ex, Hh, -ez, ex, Ht, ez, { color: c.ceilHex, skip: 'u' });
    F.box('wall', -ex, top - 0.02, -ez, ex, top, ez, { color: c.roof, skip: 'dewns' });   // roof top (above the solid extra storeys, if any)
    F.box('wall', -ex, top, -ez, ex, top + ph, -ez + pt, { color: pc, skip: 'd' }); F.box('wall', -ex, top, ez - pt, ex, top + ph, ez, { color: pc, skip: 'd' });
    F.box('wall', -ex, top, -ez + pt, -ex + pt, top + ph, ez - pt, { color: pc, skip: 'd' }); F.box('wall', ex - pt, top, -ez + pt, ex, top + ph, ez - pt, { color: pc, skip: 'd' });
  }
  // entrance canopy: slab on two columns
  const cw = gate / 2 + 1.8;
  F.box('wall', -cw - 0.4, CANOPY_Y, ez, cw + 0.4, CANOPY_Y + 0.3, ez + 3.0, { color: 0xeeeae0, top: 0x9a9da0 });
  for (const s of [-1, 1]) { F.box('metal', s * cw - 0.2, 0, ez + 2.6, s * cw + 0.2, CANOPY_Y, ez + 3.0, { color: 0xc9c9c6, skip: 'd' }); F.collider(s * cw - 0.2, ez + 2.6, s * cw + 0.2, ez + 3.0, 0, CANOPY_Y); }
}

// ------------------------------------------------------------ interior
const WIN_C = 0x9db8c9;
/** inner-face window panes: one pale glass strip per bay and walkable storey, aligned with the facade windows (sill 0.2 S .. head 0.78 S) */
function innerWindows(api, H) {
  const c = H.cfg, S = H.S, { cs, sn, yb } = H, [ox, oz] = H.center, ix = c.W / 2 - 1, iz = c.D / 2 - 1;
  const W = (x, z) => [ox + x * cs + z * sn, oz - x * sn + z * cs];
  const wall = (alongX, len, fixed, nrm, skipGate, gw = c.gate) => {   // inner plane at `fixed` (z for alongX walls, x otherwise); nrm = inward normal sign along that axis
    const nb = Math.max(2, Math.round(len / 3.6)), bw = len / nb, n = alongX ? [0, 0, nrm] : [nrm, 0, 0];
    const nw = alongX ? [n[2] * sn, 0, n[2] * cs] : [n[0] * cs, 0, -n[0] * sn];
    for (let l = 0; l < c.levels; l++) {
      const y0 = yb + l * S + 0.2 * S, y1 = yb + l * S + 0.78 * S;
      for (let i = 0; i < nb; i++) {
        const a0 = -len / 2 + (i + 0.08) * bw, a1 = -len / 2 + (i + 0.92) * bw;
        if (skipGate && l === 0 && a1 > -gw / 2 - 0.3 && a0 < gw / 2 + 0.3) continue;
        const [p, q] = alongX ? [W(a0, fixed), W(a1, fixed)] : [W(fixed, a0), W(fixed, a1)];
        const v = [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]];
        const ux = v[1][0] - v[0][0], uz = v[1][2] - v[0][2], uy = v[3][1] - v[0][1];   // (ux,0,uz) x (0,uy,0) = (-uz*uy, 0, ux*uy)
        const dot = -uz * uy * nw[0] + ux * uy * nw[2];
        api.quad('vc', dot >= 0 ? v : [v[0], v[3], v[2], v[1]], nw, WIN_C);
      }
    }
  };
  wall(true, 2 * ix, -iz + 0.03, 1, false, c.backGate);   // back wall, faces +z (skips the back doorway)
  // (the front wall has real openings: see shell())
  wall(false, 2 * iz, -ix + 0.03, 1, false);       // west wall, faces +x
  wall(false, 2 * iz, ix - 0.03, -1, false);       // east wall, faces -x
}

// ---- text signs (wayfinding / boards): one atlas for all templates, quads written per interior
const SIGN_STYLE = { blue: ['#1b4a8a', '#ffffff'], green: ['#1f7a3a', '#ffffff'], dark: ['#10161e', '#ffb84d'] };
function makeSignAtlas(THREE) {
  const CW = 512, CH = 96, cols = 2, rows = Math.max(1, Math.ceil(SIGNS.length / cols));
  const cv = document.createElement('canvas'); cv.width = CW * cols; cv.height = CH * rows;
  const g = cv.getContext('2d');
  g.fillStyle = '#222'; g.fillRect(0, 0, cv.width, cv.height);
  g.textBaseline = 'middle';
  SIGNS.forEach((sg, i) => {
    const x = (i % cols) * CW, y = Math.floor(i / cols) * CH, st = SIGN_STYLE[sg.style] || SIGN_STYLE.blue;
    g.fillStyle = st[0]; g.fillRect(x, y, CW, CH);
    g.strokeStyle = st[1]; g.globalAlpha = 0.5; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, CW - 6, CH - 6); g.globalAlpha = 1;
    g.font = `bold ${sg.h < 0.55 ? 46 : 52}px ${cjkFont()}`;
    const w = g.measureText(sg.text).width, sc = Math.min(1, (CW - 36) / w);
    g.save(); g.translate(x + CW / 2, y + CH / 2 + 2); g.scale(sc, 1); g.fillStyle = st[1]; g.textAlign = 'center'; g.fillText(sg.text, 0, 0); g.restore();
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const uvOf = (i) => { const c = i % cols, r = Math.floor(i / cols); return [c / cols + 0.004, 1 - (r + 1) / rows + 0.004, (c + 1) / cols - 0.004, 1 - r / rows - 0.004]; };
  return { tex, uvOf };
}
/** sign plane of w x h at builder-local (x, z) facing dir, y = centre: corners left-bottom -> right-bottom -> right-top -> left-top as seen from the front */
function writeSigns(api, H, t, uvOf) {
  const F = frame(api, H);
  for (const sg of t.signs) {
    const { x, y, z, w, h } = sg, o = 0.06, hw = w / 2, hh = h / 2, [u0, v0, u1, v1] = uvOf(sg.idx);
    let P, n;
    if (sg.dir === '+z') { n = [0, 0, 1]; P = [[x - hw, y - hh, z + o], [x + hw, y - hh, z + o], [x + hw, y + hh, z + o], [x - hw, y + hh, z + o]]; }
    else if (sg.dir === '-z') { n = [0, 0, -1]; P = [[x + hw, y - hh, z - o], [x - hw, y - hh, z - o], [x - hw, y + hh, z - o], [x + hw, y + hh, z - o]]; }
    else if (sg.dir === '+x') { n = [1, 0, 0]; P = [[x + o, y - hh, z + hw], [x + o, y - hh, z - hw], [x + o, y + hh, z - hw], [x + o, y + hh, z + hw]]; }
    else { n = [-1, 0, 0]; P = [[x - o, y - hh, z - hw], [x - o, y - hh, z + hw], [x - o, y + hh, z + hw], [x - o, y + hh, z - hw]]; }
    F.quad('pubSign', P, n, 0xffffff, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
}

function* interior(api, H, THREE, mats, mapBelt, uvOf) {
  const t = template(THREE, H.key);          // prewarmed at load: a cache hit
  yield;
  const m4 = new THREE.Matrix4().makeRotationY(H.rot).setPosition(H.center[0], H.yb, H.center[1]);
  for (const name of ['vc', 'lamp', 'glass', 'belt']) {
    const g = t.geo[name]; if (!g) continue;
    const m = new THREE.Mesh(g.clone(), name === 'glass' ? api.mat('glass') : name === 'belt' ? mapBelt() : mats[name]);
    m.matrixAutoUpdate = false; m.matrix.copy(m4); m.matrixWorldNeedsUpdate = true;
    m.castShadow = false; m.receiveShadow = false; m.frustumCulled = true;
    api.group.add(m);
    yield;
  }
  innerWindows(api, H);
  if (t.signs.length) writeSigns(api, H, t, uvOf);
  yield;
  const F = frame(api, H);
  let n = 0;
  for (const q of t.cols) { F.collider(q.minX, q.minZ, q.maxX, q.maxZ, q.y0, q.y1, q.role); if ((++n & 127) === 0) yield; }
}

// ------------------------------------------------------------ registration
export function buildCityPublic(ctx, H) {
  const { THREE, plan } = ctx, t0 = performance.now();
  const lots = hollowPublicLots(plan);
  if (!lots.size) return;
  // double-sided interior materials (the builder's faces are not consistently wound). Night: the interiors have no real lights, so the
  // vertex-colour emissive carries them: a modest constant by day (no sun model inside), a little less at night (ctx.nightFactor); lamps and
  // signs glow only at night (bloom-safe: albedo is clamped in the template, emissive <= ~0.9)
  const dbl = (base) => { const m = base.clone(); m.side = THREE.DoubleSide; m.onBeforeCompile = base.onBeforeCompile; return m; };
  const mats = { vc: dbl(H.lib.mats.vc), lamp: dbl(H.lib.mats.lamp) };
  let beltMat = null, beltTex = null;
  const mapBelt = () => {    // escalator belts: striped texture scrolled in onUpdate (visual only; the treads are 'stair' colliders)
    if (beltMat) return beltMat;
    const cv = document.createElement('canvas'); cv.width = 8; cv.height = 32;
    const g = cv.getContext('2d');
    g.fillStyle = '#4a4f55'; g.fillRect(0, 0, 8, 32); g.fillStyle = '#9aa2aa'; g.fillRect(0, 0, 8, 6); g.fillStyle = '#2e3236'; g.fillRect(0, 16, 8, 3);
    beltTex = new THREE.CanvasTexture(cv); beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.magFilter = THREE.NearestFilter;
    beltMat = new THREE.MeshBasicMaterial({ map: beltTex, vertexColors: true, side: THREE.DoubleSide });
    return beltMat;
  };
  ctx.onUpdate((dt) => { if (beltTex) beltTex.offset.y -= dt * 0.7 / 0.64; });
  ctx.onTimeChange((c) => {
    const n = c.nightFactor ?? 0;
    mats.vc.emissiveIntensity = 0.36 - 0.04 * n;
    mats.lamp.emissiveIntensity = 0.3 + 0.95 * n;
    if (beltMat) beltMat.color.setScalar(1 - 0.55 * n);
  });
  H.lib.mats.pubVc = mats.vc;
  // facade materials shared with the landmark far proxies (identical look, night windows driven by landmarks.js)
  const fm = ctx.landmarkMats && ctx.landmarkMats.facade;
  for (const k of ['A', 'B', 'C', 'H']) H.lib.mats['lm' + k] = (fm && fm[k]) || H.lib.mats.upper;
  const counts = {};
  for (const kind of new Set([...lots.values()].map(h => h.key))) template(THREE, kind);   // prewarm (builder runs here, not in a frame)
  const atlas = makeSignAtlas(THREE);
  const signMat = new THREE.MeshStandardMaterial({ map: atlas.tex, emissiveMap: atlas.tex, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.6 });
  H.lib.mats.pubSign = signMat; H.lib.mats.pubBelt = mapBelt();
  ctx.onTimeChange((c) => { signMat.emissiveIntensity = 0.3 + 0.35 * (c.nightFactor ?? 0); });
  for (const h of lots.values()) {
    const lot = h.lot;
    H.register({
      id: `pub:${lot.id}`, kind: 'public', lotIds: [lot.id], shellStream: true, anchor: { x: lot.x, z: lot.z },
      meta: { use: lot.use, lotId: lot.id, doorX: h.doors[0]?.x, doorZ: h.doors[0]?.z, facing: h.face },
      bounds: h.bounds, streamRadius: 80, disposeRadius: 120,
      buildShell: (api) => shell(api, h),
      buildInterior: (api) => interior(api, h, THREE, mats, mapBelt, atlas.uvOf),
    });
    counts[lot.use] = (counts[lot.use] || 0) + 1;
  }
  const tp = [...templates.entries()].map(([k, t]) => `${k}:${t.tris}tris/${t.cols.length}col/${t.ms.toFixed(0)}ms`).join(' ');
  H.publicStats = { counts, templates: tp };
  console.info(`[hollow public] ${lots.size} buildings`, JSON.stringify(counts), '| templates', tp, `| ${(performance.now() - t0).toFixed(0)} ms`);
}
