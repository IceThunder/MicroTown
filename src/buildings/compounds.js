// High-rise residential compounds (高层小区): towers, podium with shopfronts, gate house, internal road, greenery,
// playground, bike shed, car ramp. Merged per material per compound; LOD on the small-detail group.
import * as THREE from 'three';
import { Acc } from './compounds/geo.js';
import { makeMaterials } from './compounds/materials.js';
import { metroStreetLayout } from '../hollow/city/metro.js';
import { carveRects } from '../hollow/city/undergroundLinks.js';

const FH = 3.0, LOBBY = 4.2, PODH = 8, BAY = 3.6;
const rng32 = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const TONES = [0xf1efe6, 0xe5dbc4, 0xd9dcdc, 0xeae6d8, 0xd8cfbb, 0xe9ece9];
const FACING = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

/** rect minus holes -> pieces */
function cutRects(r, holes) {
  let out = [r];
  for (const h of holes) {
    const nx = [];
    for (const q of out) {
      if (h.x1 <= q.x0 || h.x0 >= q.x1 || h.z1 <= q.z0 || h.z0 >= q.z1) { nx.push(q); continue; }
      if (h.x0 > q.x0) nx.push({ x0: q.x0, x1: h.x0, z0: q.z0, z1: q.z1 });
      if (h.x1 < q.x1) nx.push({ x0: h.x1, x1: q.x1, z0: q.z0, z1: q.z1 });
      const m0 = Math.max(q.x0, h.x0), m1 = Math.min(q.x1, h.x1);
      if (h.z0 > q.z0) nx.push({ x0: m0, x1: m1, z0: q.z0, z1: h.z0 });
      if (h.z1 < q.z1) nx.push({ x0: m0, x1: m1, z0: h.z1, z1: q.z1 });
    }
    out = nx;
  }
  return out;
}

export function buildCompounds(ctx) {
  const plan = ctx.plan, list = plan.compounds;
  if (!list || !list.length) return;
  const t0 = performance.now();
  const THREE_ = ctx.THREE || THREE;
  const mats = makeMaterials();
  const root = new THREE.Group(); root.name = 'compounds';
  const cols = (ctx.colliders ??= []);
  const stats = { tris: 0, meshes: 0, towers: 0 };
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const dummy = new THREE.Object3D(), colr = new THREE.Color();
  let LKS = null;   // office / compound basement links (src/hollow/city/undergroundLayout.js): a podium lobby is cut out of the compound's podium
  try { LKS = metroStreetLayout(plan).linkByLot; } catch (e) { console.warn('[compounds] basement links', e); }
  const GREENS = [0x4f8a3f, 0x5b9a47, 0x3f7a3a, 0x6aa04c, 0x4b8445, 0xb9a23a];

  for (const cp of list) buildOne(cp);

  ctx.addLayer('compounds', root);
  ctx.onTimeChange((cx) => {
    const n = cx.nightFactor;
    mats.solid.emissiveIntensity = n < 0.05 ? 0 : 1.3 * n;
    mats.facade.emissiveIntensity = n < 0.05 ? 0 : 1.1 * n;
  });
  console.info(`[compounds] ${list.length} compounds, ${stats.towers} towers, ${stats.meshes} meshes, ${stats.tris} tris, ${(performance.now() - t0).toFixed(0)} ms`);

  function addBox(minX, maxX, minZ, maxZ, y1, y0 = 0) { cols.push({ minX, maxX, minZ, maxZ, y0, y1 }); }
  /** collider for a (possibly yawed) box centred cx,cz of size w,d */
  function colBox(cx, cz, w, d, ry, y1) {
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
    addBox(cx - hx, cx + hx, cz - hz, cz + hz, y1);
  }

  function buildOne(cp) {
    const R = rng32((cp.id | 0) * 7919 + 17 + (Math.floor(cp.x) * 31 ^ Math.floor(cp.z)));
    const M = new Acc(), D = new Acc(), F = new Acc(true);
    const hw = cp.w / 2, hd = cp.d / 2;
    const blks = (cp.blockIds || []).map((id, i) => {
      const b = plan.blocks[id];
      if (!b) return null;
      if (plan.roadsV2 && cp.lotIds && cp.lotIds[i] != null) {
        const lid = cp.lotIds[i];
        const l = (plan.lots[lid] && plan.lots[lid].id === lid) ? plan.lots[lid] : plan.lots.find((q) => q.id === lid);
        if (l && l.clipped) return { ...b, minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ };
      }
      return b;
    }).filter(Boolean);
    if (!blks.length) blks.push({ minX: cp.x - hw, maxX: cp.x + hw, minZ: cp.z - hd, maxZ: cp.z + hd });
    const LKI = (() => { for (const id of cp.lotIds || []) { const k = LKS && LKS.get(id); if (k && k.G.kind === 'compound') return k; } return null; })();
    const LG = LKI && LKI.G;                                                         // podium lobby geometry (or null)
    const lobbyDoor = LG ? [LG.F.wx(LG.lc + LG.du, LG.zf), LG.F.wz(LG.lc + LG.du, LG.zf)] : null;
    const gp = cp.gate || { x: cp.x, z: cp.z + hd };
    const gb = blks.find((b) => gp.x >= b.minX - 1 && gp.x <= b.maxX + 1 && gp.z >= b.minZ - 1 && gp.z <= b.maxZ + 1) || blks[0];
    const x0 = gb.minX, x1 = gb.maxX, z0 = gb.minZ, z1 = gb.maxZ;     // the gate block: everything gate-relative stays inside it
    const inBlk = (x, z, m = 0.5) => blks.some((b) => x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m);
    const clip = (g, b) => { const a0 = Math.max(g.x - g.w / 2, b.minX), a1 = Math.min(g.x + g.w / 2, b.maxX), c0 = Math.max(g.z - g.d / 2, b.minZ), c1 = Math.min(g.z + g.d / 2, b.maxZ); return a1 - a0 > 0.5 && c1 - c0 > 0.5 ? { x: (a0 + a1) / 2, z: (c0 + c1) / 2, w: a1 - a0, d: c1 - c0 } : null; };
    const towers = cp.towers || [];
    const pod = cp.podium;
    const defVac = cp.vacancy ?? 0.15;
    // ----- gate frame: local x = r (along the edge), local z = inward
    const gt = cp.gate || { x: cp.x, z: z1, facing: 'south' };
    let fv = typeof gt.facing === 'number' ? [Math.sin(gt.facing), Math.cos(gt.facing)] : (FACING[gt.facing] || [0, 1]);
    const fl = Math.hypot(fv[0], fv[1]); fv = [fv[0] / fl, fv[1] / fl];
    const iv = [-fv[0], -fv[1]], rv = [-fv[1], fv[0]], gry = Math.atan2(-rv[1], rv[0]);
    const L = (lx, lz) => [gt.x + lx * rv[0] + lz * iv[0], gt.z + lx * rv[1] + lz * iv[1]];
    const Din = Math.abs(iv[0]) > 0.5 ? x1 - x0 : z1 - z0;
    const lbox = (lx, lz, w, d, y, h, hex, o = {}) => { // local-frame box into acc
      const [wx, wz] = L(lx, lz);
      (o.acc || M).box(wx, y, wz, w, h, d, hex, gry, 0, o.glow || 0);
      if (o.col) colBox(wx, wz, w, d, gry, y + h);
    };
    const lflat = (lx, lz, w, d, y, hex, acc = M) => { const [wx, wz] = L(lx, lz); acc.flat(wx, y, wz, w, d, hex, gry); };

    // ----- ground, perimeter
    for (const b of blks) {
      // the lobby of a basement link is a hole in the paving (the lobby floor / stairwell lie below it)
      const hole = LG && LG.cutR.x1 > b.minX && LG.cutR.x0 < b.maxX && LG.cutR.z1 > b.minZ && LG.cutR.z0 < b.maxZ ? [LG.cutR] : [];
      for (const q of cutRects({ x0: b.minX, x1: b.maxX, z0: b.minZ, z1: b.maxZ }, hole)) M.flat((q.x0 + q.x1) / 2, 0.10, (q.z0 + q.z1) / 2, q.x1 - q.x0, q.z1 - q.z0, 0xbdb9ad);
    }
    const fenceSeg = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az); if (len < 0.5) return;
      const ry = Math.atan2(-(bz - az), bx - ax), cx = (ax + bx) / 2, cz = (az + bz) / 2;
      D.box(cx, 0.1, cz, len, 0.45, 0.25, 0x8b8a82, ry); D.box(cx, 1.45, cz, len, 0.07, 0.07, 0x3f4a46, ry); D.box(cx, 0.55, cz, len, 0.9, 0.04, 0x55625b, ry);
      const n = Math.max(1, Math.round(len / 6));
      for (let i = 0; i <= n; i++) D.box(ax + (bx - ax) * i / n, 0.1, az + (bz - az) * i / n, 0.22, 1.5, 0.22, 0x70776f);
      colBox(cx, cz, Math.abs(bx - ax) + 0.3, Math.abs(bz - az) + 0.3, 0, 1.5);
    };
    const GAP = 6;
    const gaps = [{ x: gt.x, z: gt.z, h: GAP, near: 2.5 }];
    if (lobbyDoor) gaps.push({ x: lobbyDoor[0], z: lobbyDoor[1], h: 3.6, near: 3.5 });   // the lobby door opens through the fence
    const edge = (ax, az, bx, bz) => { // split an edge around the gate gap (+ the lobby door)
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz), cuts = [];
      for (const g of gaps) {
        const t = ((g.x - ax) * dx + (g.z - az) * dz) / (len * len), px = ax + dx * t, pz = az + dz * t;
        if (t > 0 && t < 1 && Math.hypot(px - g.x, pz - g.z) < g.near) cuts.push([t - g.h / len, t + g.h / len]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      let cur = 0;
      for (const [c0, c1] of cuts) { if (c0 > cur) fenceSeg(ax + dx * cur, az + dz * cur, ax + dx * c0, az + dz * c0); cur = Math.max(cur, c1); }
      if (cur < 1) fenceSeg(ax + dx * cur, az + dz * cur, bx, bz);
    };
    for (const b of blks) { edge(b.minX, b.minZ, b.maxX, b.minZ); edge(b.maxX, b.minZ, b.maxX, b.maxZ); edge(b.maxX, b.maxZ, b.minX, b.maxZ); edge(b.minX, b.maxZ, b.minX, b.minZ); }

    // ----- internal road (spine from gate) + kerbs
    const spine = Math.min(Din * 0.6, 70), RW = 6.5;
    lflat(0, spine / 2, RW, spine, 0.16, 0xd9d5cb);
    lflat(0, spine / 2, 0.15, spine - 4, 0.17, 0xf2f2ee);
    for (const sd of [-1, 1]) lbox(sd * (RW / 2 + 0.1), spine / 2, 0.2, spine, 0.1, 0.12, 0xa9a69c);
    const [ex, ez] = L(0, spine);
    const roadRect = (() => { const a = L(-RW / 2 - 4, 0), b = L(RW / 2 + 4, spine); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; })();
    // turning circle
    M.disc(ex, 0.165, ez, 6, 0xd9d5cb, 20);

    // ----- obstacles for trees / props
    const obst = [roadRect];
    for (const t of towers) obst.push([t.x - t.w / 2 - 3, t.x + t.w / 2 + 3, t.z - t.d / 2 - 3, t.z + t.d / 2 + 3]);
    if (pod) obst.push([pod.x - pod.w / 2 - 2, pod.x + pod.w / 2 + 2, pod.z - pod.d / 2 - 2, pod.z + pod.d / 2 + 2]);
    // gate-side service area (shed + ramp)
    { const a = L(-16, 0), b = L(26, 22); obst.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]); }
    const blocked = (x, z, m = 0) => { for (const o of obst) if (x > o[0] - m && x < o[1] + m && z > o[2] - m && z < o[3] + m) return true; return false; };

    // ----- towers
    const trees = [];
    for (const t of towers) {
      stats.towers++;
      const fl = Math.max(6, t.floors | 0), H = LOBBY + (fl - 1) * FH, hwx = t.w / 2, hwz = t.d / 2;
      const slab = Math.max(t.w, t.d) >= 36, tone = TONES[Math.floor(R() * TONES.length)];
      const seed = R() * 100, vac = Math.min(0.95, Math.max(0, t.vacancy ?? defVac));
      const corners = [[t.x - hwx, t.z - hwz], [t.x + hwx, t.z - hwz], [t.x + hwx, t.z + hwz], [t.x - hwx, t.z + hwz]];
      M.box(t.x, 0.1, t.z, t.w, LOBBY, t.d, 0xaea79a);                   // lobby / stilted base
      for (let i = 0; i < 4; i++) {
        const a = corners[i], b = corners[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        F.face(a[0], a[1], b[0], b[1], LOBBY + 0.1, H + 0.1, Math.max(1, Math.round(len / BAY)), fl - 1, tone, seed, vac, t.x, t.z);
      }
      for (const c of corners) M.box(c[0], LOBBY + 0.1, c[1], 0.7, H - LOBBY, 0.7, 0xcfc9bb);  // corner pilasters
      M.box(t.x, H + 0.1, t.z, t.w + 0.2, 0.35, t.d + 0.2, 0x8d9094);   // roof slab
      for (const [px, pz, w, d] of [[0, -hwz, t.w, 0.3], [0, hwz, t.w, 0.3], [-hwx, 0, 0.3, t.d], [hwx, 0, 0.3, t.d]]) M.box(t.x + px, H + 0.4, t.z + pz, w, 0.9, d, 0xdad6ca);
      const nPent = slab ? 2 : 1;
      for (let k = 0; k < nPent; k++) {
        const off = slab ? (k - 0.5) * Math.max(t.w, t.d) * 0.4 : 0, alongX = t.w >= t.d;
        const px = t.x + (alongX ? off : 0), pz = t.z + (alongX ? 0 : off);
        const pw = alongX ? t.w * 0.22 : t.w * 0.45, pd = alongX ? t.d * 0.45 : t.d * 0.22;
        M.box(px, H + 0.45, pz, pw, 3.4, pd, 0xc9c4b8); M.box(px, H + 3.85, pz, pw + 0.4, 0.3, pd + 0.4, 0x777b80);
      }
      // rooftop water tank on legs + antenna
      const tx = t.x + hwx * 0.55, tz = t.z - hwz * 0.55;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) M.box(tx + a * 0.9, H + 0.45, tz + b * 0.9, 0.2, 1.4, 0.2, 0x6c7075);
      M.cyl(tx, H + 1.85, tz, 1.5, 2.0, 0xb7bcc0, 10);
      M.box(t.x - hwx * 0.5, H + 0.45, t.z + hwz * 0.5, 0.15, 6, 0.15, 0x555a5f);
      if (fl > 22) M.box(t.x - hwx * 0.5, H + 6.3, t.z + hwz * 0.5, 0.5, 0.5, 0.5, 0xff3322, 0, 0, 1);
      if (slab) { // protruding stair/lift core on one long side
        const alongX = t.w >= t.d;
        if (alongX) M.box(t.x, LOBBY + 0.1, t.z + hwz + 0.3, 6, H - LOBBY, 0.7, 0xd0cabc); else M.box(t.x + hwx + 0.3, LOBBY + 0.1, t.z, 0.7, H - LOBBY, 6, 0xd0cabc);
      }
      // lobby entrance on the face nearest the road end
      const dxr = ex - t.x, dzr = ez - t.z, fx = Math.abs(dxr) / hwx > Math.abs(dzr) / hwz;
      const ox = fx ? Math.sign(dxr) : 0, oz = fx ? 0 : Math.sign(dzr);
      const ex0 = t.x + ox * (hwx + 0.15), ez0 = t.z + oz * (hwz + 0.15), ew = fx ? 0.5 : 4.2, ed = fx ? 4.2 : 0.5;
      M.box(ex0, 0.1, ez0, ew, 3.0, ed, 0x2a3138, 0, 0, 0.55);
      M.box(ex0 + ox * 0.9, 3.4, ez0 + oz * 0.9, fx ? 2.2 : 6, 0.25, fx ? 6 : 2.2, 0xe8e4d8);
      addBox(t.x - hwx, t.x + hwx, t.z - hwz, t.z + hwz, H);
      // clear lawn stripe in front of the lobby handled by tree obstacle margin
    }

    // ----- podium
    if (pod) {
      const phx = pod.w / 2, phz = pod.d / 2, py = 0.1, vp = 0.3;
      const pc = [[pod.x - phx, pod.z - phz], [pod.x + phx, pod.z - phz], [pod.x + phx, pod.z + phz], [pod.x - phx, pod.z + phz]];
      // street-facing edge = edge closest to the compound boundary
      const dists = [pod.x - phx - x0, x1 - (pod.x + phx), pod.z - phz - z0, z1 - (pod.z + phz)];
      let se = 0; for (let i = 1; i < 4; i++) if (dists[i] < dists[se]) se = i;
      if (pod.facing) se = { west: 0, east: 1, north: 2, south: 3 }[pod.facing] ?? se;
      for (let i = 0; i < 4; i++) {
        const a = pc[i], b = pc[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]), seed = R() * 100;
        const mx = (a[0] + b[0]) / 2 - pod.x, mz = (a[1] + b[1]) / 2 - pod.z;
        if (LG && mx * LG.F.dirFront[0] + mz * LG.F.dirFront[1] > Math.hypot(mx, mz) * 0.9) {
          // street face with the lobby: the glass front of the lobby replaces the facade below the ceiling; two full-height pieces beside it + the facade above
          const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]), c0 = alongX ? a[0] : a[1], c1 = alongX ? b[0] : b[1];
          const t0 = Math.min(1, Math.max(0, ((alongX ? LG.cutR.x0 : LG.cutR.z0) - c0) / (c1 - c0))), t1 = Math.min(1, Math.max(0, ((alongX ? LG.cutR.x1 : LG.cutR.z1) - c0) / (c1 - c0)));
          const ta = Math.min(t0, t1), tb = Math.max(t0, t1), P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const piece = (u0, u1, y0, fl) => { const l = len * (u1 - u0); if (l < 0.2) return; const p0 = P(u0), p1 = P(u1); F.face(p0[0], p0[1], p1[0], p1[1], y0, PODH + py, Math.max(1, Math.round(l / BAY)), fl, 0xe0dccf, seed, vp, pod.x, pod.z); };
          piece(0, ta, py, 2); piece(tb, 1, py, 2); piece(ta, tb, LG.cut, 1);
        } else F.face(a[0], a[1], b[0], b[1], py, PODH + py, Math.max(1, Math.round(len / BAY)), 2, 0xe0dccf, seed, vp, pod.x, pod.z);
      }
      M.box(pod.x, PODH + py, pod.z, pod.w + 0.4, 0.25, pod.d + 0.4, 0x8d9094);
      for (const [px, pz, w, d] of [[0, -phz, pod.w, 0.3], [0, phz, pod.w, 0.3], [-phx, 0, 0.3, pod.d], [phx, 0, 0.3, pod.d]]) M.box(pod.x + px, PODH + 0.3, pod.z + pz, w, 0.9, d, 0xcfcabd);
      if (LG) {   // solid podium minus the lobby: pieces beside / behind it, the mass above its ceiling
        for (const q of carveRects(LG)) addBox(q.x0, q.x1, q.z0, q.z1, PODH);
        addBox(LG.cutR.x0, LG.cutR.x1, LG.cutR.z0, LG.cutR.z1, PODH, LG.cut);
      } else addBox(pod.x - phx, pod.x + phx, pod.z - phz, pod.z + phz, PODH);
      // roof garden: lawn, planters, pergola, a few trees
      const RY = PODH + py + 0.28;
      M.flat(pod.x, RY, pod.z, pod.w - 2, pod.d - 2, 0x6d9b52);
      M.flat(pod.x, RY + 0.01, pod.z, Math.max(2, pod.w - 14), 2.4, 0xcfc9bb);
      for (let i = 0; i < Math.min(8, Math.floor(pod.w * pod.d / 400)); i++) {
        const tx = pod.x + (R() - 0.5) * (pod.w - 8), tz = pod.z + (R() - 0.5) * (pod.d - 8);
        if (towers.some((t) => Math.abs(tx - t.x) < t.w / 2 + 2 && Math.abs(tz - t.z) < t.d / 2 + 2)) continue;
        D.cyl(tx, RY, tz, 0.12, 1.6, 0x6b4b32, 5); trees.push([tx, RY + 2.4, tz, 1.3 + R() * 0.5, R()]);
      }
      // shopfront band on the street-facing edge
      const alongX = se >= 2, len = alongX ? pod.w : pod.d, sgn = se === 0 || se === 2 ? -1 : 1;
      const base = alongX ? pod.z + sgn * (phz + 0.12) : pod.x + sgn * (phx + 0.12);
      const start = (alongX ? pod.x : pod.z) - len / 2 + 1;
      const lobSpan = LG ? (alongX ? [LG.cutR.x0 - 0.4, LG.cutR.x1 + 0.4] : [LG.cutR.z0 - 0.4, LG.cutR.z1 + 0.4]) : null;   // no shopfront in front of the lobby glass
      for (let p = start; p < start + len - 2;) {
        const sw = Math.min(5 + R() * 5, start + len - 1 - p); if (sw < 2.5) break;
        const glow = R() < 0.65 ? 0.55 : 0.05, fas = [0xe9e2d0, 0xd8e0e2, 0xe7d3c0, 0xdfe4d6][Math.floor(R() * 4)];
        const parts = [];
        if (lobSpan && p < lobSpan[1] && p + sw > lobSpan[0]) { if (lobSpan[0] - p >= 2.5) parts.push([p, lobSpan[0]]); if (p + sw - lobSpan[1] >= 2.5) parts.push([lobSpan[1], p + sw]); } else parts.push([p, p + sw]);
        for (const [q0, q1] of parts) {
          const w = q1 - q0, mid = (q0 + q1) / 2;
          const gx = alongX ? mid : base, gz = alongX ? base : mid;
          M.box(gx, py, gz, alongX ? w - 0.6 : 0.2, 3.3, alongX ? 0.2 : w - 0.6, 0x23303a, 0, 0, glow);
          M.box(gx + (alongX ? 0 : sgn * 0.1), 3.6, gz + (alongX ? sgn * 0.1 : 0), alongX ? w : 0.5, 1.0, alongX ? 0.5 : w, fas); // plain fascia
          const px = alongX ? q0 : base, pz = alongX ? base : q0;
          M.box(px, py, pz, alongX ? 0.5 : 0.4, 4.6, alongX ? 0.4 : 0.5, 0xd2cdbf);
        }
        p += sw;
      }
    }

    // ----- gate house
    lbox(-5.2, 1, 1.2, 1.2, 0.1, 5.2, 0xd6d1c4, { acc: M, col: true });
    lbox(5.2, 1, 1.2, 1.2, 0.1, 5.2, 0xd6d1c4, { acc: M, col: true });
    lbox(0, 1, 12.4, 1.9, 5.3, 0.55, 0xcfc9bb, { acc: M });         // canopy beam
    lbox(0, 1, 13.4, 2.4, 5.85, 0.2, 0x6a6e73, { acc: M });         // canopy roof
    lbox(0, 0.4, 7, 0.25, 4.5, 0.5, 0xc0392b, { acc: M });          // 小区 sign band (plain)
    lbox(0, 1.1, 5.2, 0.15, 5.0, 0.2, 0xf2f2ee, { acc: M, glow: 0.45 });
    lbox(7.6, 2, 2.6, 2.6, 0.1, 2.7, 0xcfc9bb, { col: true });      // guard booth
    lbox(7.6, 0.6, 2.7, 0.1, 1.2, 1.1, 0x23303a, { glow: 0.6 });
    lbox(7.6, 2, 3.0, 3.0, 2.8, 0.2, 0x6a6e73);
    // fit helper: local-frame rect must lie inside the compound's own block (never on road / sidewalk)
    const fits = (lx, lz, w, d, m = 1.2) => {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => L(lx + a * w / 2, lz + b * d / 2));
      if (LG && pod) {   // (podium lobby: the shed / ramp never overlap the podium - they used to hide inside it)
        const ax0 = Math.min(...c.map((q) => q[0])), ax1 = Math.max(...c.map((q) => q[0])), az0 = Math.min(...c.map((q) => q[1])), az1 = Math.max(...c.map((q) => q[1]));
        if (ax1 > pod.x - pod.w / 2 - 0.5 && ax0 < pod.x + pod.w / 2 + 0.5 && az1 > pod.z - pod.d / 2 - 0.5 && az0 < pod.z + pod.d / 2 + 0.5) return false;
      }
      return c.every(([x, z]) => x > x0 + m && x < x1 - m && z > z0 + m && z < z1 - m);
    };
    let shedSide = 0, SW = 12;
    for (const w of [12, 8, 6]) { for (const sd of [1, -1]) if (fits(sd * (w / 2 + 9), 5.5, w + 0.8, 5.4)) { shedSide = sd; SW = w; break; } if (shedSide) break; }
    // car ramp: try the side opposite the shed, then the shed side, then the shed side set deeper (clear of the shed)
    let ms = 0, RXo = 12, ZO = 0;
    const ovl = (a0, a1, c0, c1) => a0 < c1 && c0 < a1;
    for (const [m, zo] of [[-shedSide || 1, 0], [shedSide || -1, 0], [shedSide || -1, 9], [-shedSide || 1, 9]]) {
      if (ms) break;
      const lx = -m * RXo, sx = shedSide * (SW / 2 + 9);
      if (!fits(lx, 14.5 + zo, 9.2, 21.5)) continue;
      if (shedSide && ovl(lx - 4.6, lx + 4.6, sx - SW / 2 - 0.4, sx + SW / 2 + 0.4) && zo === 0) continue;
      ms = m; ZO = zo;
    }
    // ----- bike shed (non-motorised parking)
    const SZ = 5.5, SD = 4.6, SX = shedSide * (SW / 2 + 9);
    if (shedSide) {
    lbox(SX, SZ, SW, SD, 0.1, 0.12, 0x8a8f94, { acc: D });
    lbox(SX, SZ - SD / 2 + 0.2, SW, 0.2, 0.1, 1.1, 0xb7b3a6, { acc: D });  // low back wall
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) lbox(SX + sx * (SW / 2 - 0.2), SZ + sz * (SD / 2 - 0.2), 0.18, 0.18, 0.1, 2.5, 0x6c7075, { acc: D });
    lbox(SX, SZ, SW + 0.8, SD + 0.8, 2.6, 0.18, 0x4a8fb0, { acc: D });
    for (let i = 0; i < 9; i++) { const b = [0x2f5d8a, 0xb23a3a, 0x3c3c3c, 0x3d7a4b, 0xc9a227][Math.floor(R() * 5)]; lbox(SX - SW / 2 + 1.1 + i * 1.2, SZ, 0.45, 1.8, 0.1, 1.0, b, { acc: D }); }
    { const [cx, cz] = L(SX, SZ); colBox(cx, cz, SW, SD, gry, 2.7); }
    }
    // ----- car ramp (visible as ramp entrance) + barrier arm
    if (ms) {
    const RX = -ms * RXo;
    lflat(RX, 12 + ZO, 5.2, 16, 0.17, 0x44464a, D);
    for (const sx of [-1, 1]) lbox(RX + sx * 2.9, 12 + ZO, 0.5, 16, 0.1, 1.1, 0xbdb8aa, { acc: D, col: true });
    for (let i = 0; i < 4; i++) lflat(RX, 6 + ZO + i * 3, 0.15, 1.6, 0.18, 0xf0ede0, D);
    lbox(RX, 22.5 + ZO, 9, 5, 0.1, 3.4, 0xb7b1a2, { acc: M, col: true });                // portal mass
    lbox(RX, 19.95 + ZO, 5.2, 0.1, 0.1, 2.7, 0x0c0d0f, { acc: M });                       // dark opening
    lbox(RX, 20.1 + ZO, 6.0, 0.6, 2.8, 0.3, 0x6a6e73, { acc: M });
    lbox(RX + ms * 3, 4.3 + ZO, 0.5, 0.5, 0.1, 1.1, 0x555a5f, { acc: D, col: true });           // barrier post
    for (let i = 0; i < 4; i++) lbox(RX + ms * (0.9 + i * 1.05), 4.3 + ZO, 1.05, 0.12, 1.05, 0.1, i % 2 ? 0xf2f2ee : 0xd42a2a, { acc: D });
    }

    // ----- greenery
    const greens = (cp.greenery && cp.greenery.length ? cp.greenery : []);
    const gs = greens.slice().sort((a, b) => b.w * b.d - a.w * a.d);
    gs.forEach((g0, i) => {
      for (const b of blks) {
        const g = clip(g0, b); if (!g) continue;
        M.flat(g.x, 0.14, g.z, g.w, g.d, i % 2 ? 0x679a4d : 0x5b9047);
        M.flat(g.x + g.w * 0.12, 0.145, g.z - g.d * 0.1, g.w * 0.4, g.d * 0.35, 0x6aa352);
      }
    });
    const area = cp.w * cp.d;
    let playDone = false;
    for (const g of gs) { // fountain in the biggest big green
      if (!fountain && area > 8000 && Math.min(g.w, g.d) >= 24 && !blocked(g.x, g.z) && inBlk(g.x - 9, g.z - 9, 0.5) && inBlk(g.x + 9, g.z + 9, 0.5)) { makeFountain(g.x, g.z); break; }
    }
    var fountain;
    if (cp.play && inBlk(cp.play.x - 9, cp.play.z - 8, 0.5) && inBlk(cp.play.x + 9, cp.play.z + 8, 0.5)) { makePlayground(cp.play.x, cp.play.z); playDone = true; }
    if (!playDone) for (const [lx, lz] of [[24, 30], [-24, 30], [24, 50], [-24, 50]]) { const [px, pz] = L(lx, lz); if (!blocked(px, pz, -1) && inBlk(px - 9, pz - 8) && inBlk(px + 9, pz + 8)) { makePlayground(px, pz); break; } }
    function makeFountain(fx, fz) {
      fountain = true; obst.push([fx - 9, fx + 9, fz - 9, fz + 9]);
      M.disc(fx, 0.15, fz, 8.5, 0xcfc9bb, 28); D.cyl(fx, 0.15, fz, 5.2, 0.55, 0xb7b1a2, 20); D.disc(fx, 0.62, fz, 4.7, 0x4f8fa8, 20);
      D.cyl(fx, 0.15, fz, 0.8, 1.6, 0xb7b1a2, 8); D.cyl(fx, 1.7, fz, 0.1, 1.8, 0xd7eef5, 6, 0.04, 0.3);
      addBox(fx - 5.2, fx + 5.2, fz - 5.2, fz + 5.2, 0.7);
      for (let a = 0; a < 4; a++) { const an = a * Math.PI / 2 + 0.4; bench(fx + Math.sin(an) * 7.2, fz + Math.cos(an) * 7.2, an + Math.PI / 2); }
    }
    function bench(bx, bz, ry) {
      D.box(bx, 0.2, bz, 1.7, 0.08, 0.5, 0x8b5a2b, ry); D.box(bx, 0.55, bz, 1.7, 0.4, 0.07, 0x8b5a2b, ry, 0);
      const c = Math.cos(ry), s = Math.sin(ry);
      D.box(bx + 0.7 * c, 0.1, bz - 0.7 * s, 0.1, 0.4, 0.4, 0x4a4a4a, ry); D.box(bx - 0.7 * c, 0.1, bz + 0.7 * s, 0.1, 0.4, 0.4, 0x4a4a4a, ry);
    }
    function lamp(lx, lz) {
      D.cyl(lx, 0.14, lz, 0.07, 3.4, 0x40454a, 6); D.box(lx, 3.45, lz, 0.5, 0.18, 0.5, 0xf6efd8, 0, 0, 1);
    }
    function makePlayground(px, pz) {
      obst.push([px - 9, px + 9, pz - 8, pz + 8]);
      M.flat(px, 0.15, pz, 16, 13, 0xb9604a); M.flat(px + 3, 0.155, pz - 2, 7, 6, 0x3f7fb0);
      // slide: ladder tower + sloped chute
      const sx = px - 4.5, sz = pz - 2;
      for (const [a, b] of [[-0.55, -0.55], [0.55, -0.55], [0.55, 0.55], [-0.55, 0.55]]) D.box(sx + a, 0.15, sz + b, 0.1, 2.0, 0.1, 0xd8a31a);
      D.box(sx, 2.0, sz, 1.4, 0.1, 1.4, 0xe0533d); D.box(sx, 2.1, sz, 1.5, 0.45, 0.06, 0xd8a31a, 0, 0); D.box(sx, 0.2, sz + 0.65, 0.12, 0.1, 0.12, 0xd8a31a);
      D.box(sx + 1.9, 0.5, sz, 0.8, 0.08, 3.1, 0x3b82c4, Math.PI / 2, -0.55); D.box(sx - 0.55, 0.2, sz - 0.8, 0.08, 1.8, 0.7, 0x777777, 0, 0);
      addBox(sx - 1, sx + 3.3, sz - 1.7, sz + 1.7, 2.2);
      // swing frame
      const wx = px + 4, wz = pz - 3;
      for (const a of [-1.8, 1.8]) for (const s of [-1, 1]) D.box(wx + a, 0.15, wz + s * 0.9, 0.12, 2.5, 0.12, 0x2e7d5a, 0, s * 0.3);
      D.box(wx, 2.55, wz, 4.0, 0.14, 0.14, 0x2e7d5a);
      for (const a of [-0.8, 0.8]) { D.box(wx + a, 0.65, wz, 0.02, 1.9, 0.02, 0x555555); D.box(wx + a, 0.6, wz, 0.5, 0.06, 0.25, 0xd8501f); }
      addBox(wx - 2, wx + 2, wz - 1.2, wz + 1.2, 2.6);
      // sandbox
      const bx = px + 1, bz = pz + 3.8;
      D.box(bx, 0.15, bz - 1.6, 4, 0.3, 0.2, 0xc98c3c); D.box(bx, 0.15, bz + 1.6, 4, 0.3, 0.2, 0xc98c3c); D.box(bx - 2, 0.15, bz, 0.2, 0.3, 3.2, 0xc98c3c); D.box(bx + 2, 0.15, bz, 0.2, 0.3, 3.2, 0xc98c3c);
      D.flat(bx, 0.32, bz, 3.8, 3.0, 0xe3cb8a); addBox(bx - 2.1, bx + 2.1, bz - 1.7, bz + 1.7, 0.4);
      bench(px - 6.5, pz + 3, Math.PI / 2); bench(px + 6.5, pz + 3, -Math.PI / 2); lamp(px - 7, pz - 5.5); lamp(px + 7, pz + 5.5);
    }

    // paths: spine end to each tower lobby, pavers
    for (const t of towers) {
      if (!inBlk(t.x, t.z, 0) || t.x < x0 || t.x > x1 || t.z < z0 || t.z > z1) continue;
      const dx = t.x - ex, dz = t.z - ez, len = Math.hypot(dx, dz) - Math.max(t.w, t.d) / 2;
      if (len > 3) M.flat(ex + dx / Math.hypot(dx, dz) * len / 2, 0.155, ez + dz / Math.hypot(dx, dz) * len / 2, 2.2, len, 0xd5d0c3, Math.atan2(dx, dz) + Math.PI);
    }
    // lamps + benches along the spine
    for (let s = 8; s < spine; s += 14) { for (const sd of [-1, 1]) { const [lx, lz] = L(sd * (RW / 2 + 1.2), s); lamp(lx, lz); } }
    for (let s = 14; s < spine; s += 26) { const [bx, bz] = L(RW / 2 + 2.2, s); bench(bx, bz, gry + Math.PI / 2); }
    // trees
    for (const g of gs) {
      const n = Math.min(26, Math.floor(g.w * g.d / 120));
      for (let i = 0; i < n; i++) {
        const tx = g.x + (R() - 0.5) * (g.w - 2), tz = g.z + (R() - 0.5) * (g.d - 2);
        if (blocked(tx, tz, 1) || !inBlk(tx, tz, 1)) continue;
        const h = 2.4 + R() * 1.4;
        D.cyl(tx, 0.14, tz, 0.16, h, 0x6b4b32, 5);
        addBox(tx - 0.25, tx + 0.25, tz - 0.25, tz + 0.25, 3);
        trees.push([tx, 0.14 + h + 1.2, tz, 1.7 + R() * 1.4, R()]);
      }
    }
    // lamps around greens
    for (const g of gs) { for (const [a, b] of [[-1, -1], [1, 1]]) { const lx = g.x + a * (g.w / 2 - 1.5), lz = g.z + b * (g.d / 2 - 1.5); if (!blocked(lx, lz, 0.5) && inBlk(lx, lz, 1)) lamp(lx, lz); } }

    // ----- emit meshes
    const grpMain = new THREE.Group(), grpDet = new THREE.Group();
    const mk = (acc, mat, grp, shadow) => {
      if (acc.empty) return;
      const m = new THREE.Mesh(acc.geometry(), mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
      grp.add(m); stats.tris += acc.tris; stats.meshes++;
    };
    mk(M, mats.solid, grpMain, true); mk(F, mats.facade, grpMain, true); mk(D, mats.solid, grpDet, false);
    if (trees.length) {
      const im = new THREE.InstancedMesh(ico, mats.tree, trees.length);
      trees.forEach((t, i) => {
        dummy.position.set(t[0], t[1], t[2]); dummy.scale.set(t[3], t[3] * (0.9 + 0.3 * t[4]), t[3]); dummy.rotation.y = t[4] * 6; dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix); colr.setHex(GREENS[Math.floor(t[4] * 5.99)]); colr.offsetHSL(0, 0, (t[4] - 0.5) * 0.05); im.setColorAt(i, colr);
      });
      im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false;
      grpDet.add(im); stats.tris += trees.length * 80; stats.meshes++;
    }
    root.add(grpMain); root.add(grpDet);
    ctx.lod.register(grpDet, { far: 1200 });
  }
}
