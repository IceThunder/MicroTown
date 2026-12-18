// City-wide hollow shops. Every shop door (plan.doors type 'shop') of a generic commercial / mixed lot becomes a real walk-in shop:
// thick walls, glass shopfront with a >= 2.4 m door opening, party walls, back wall, ceiling slab at SHOP_TOP, streamed interior.
//
// buildings.js lays the rows out (ENT.gf = ground-floor footprint, ENT.shopRow = frame + shops, door records moved to the shop front) and
// keeps a cheap closed "plinth" ground floor per 240 m tile. Here each lot row registers
//   - one 'shop:row:<lot>' entry (floor, party walls, back/rear mass, ceiling, header collider)  [shellStream]
//   - one 'shop:<doorId>' entry per shop (facade pieces + streamed interior)                       [shellStream]
// The framework (src/hollow/index.js) builds the shells of a tile when the focus is within 350 m and drops them beyond 500 m.
//
// Local coordinates of a row: x = depth from the OUTER facade plane inward, z = lateral position along the facade (see hollow/lots.js).
import { mulberry32 } from '../../core/rng.js';
import { getColliders } from '../../core/colliders.js';
import { SHOP_TOP, LANE_W, LANE_D, frameXZ, placeDoor, doorWidth, doorSlack } from '../lots.js';

const FW = 0.3, WT = 0.3, DB = 12.0;          // facade thickness, party / back wall thickness, depth of the back wall's inner face
const CH = 3.5, DOOR_H = 3.0;
const GOODS = [0xd9534f, 0x4f8fd9, 0xe3b341, 0x56b06e, 0xb06ac9, 0xe07a3c, 0xf2f2f2, 0x3fb7b0, 0xe86a92, 0x8bc34a];
const WALL_P = { high: [0xf0e6d6, 0xe8dccb, 0xdfe6dc, 0xf2e0dc], mid: [0xf1efe8, 0xe9eef2, 0xf3ecd9, 0xe6f0e4], low: [0xb9b6ae, 0xa9aaa6, 0xc2bba8] };
const SHELF_C = { high: 0x6a4a30, mid: 0xcfd3d6, low: 0x7d848a };
const FACADE_C = [0x3a3f45, 0x5a4636, 0xe8e0d0, 0x2f4a3f, 0x4a3a52, 0xd8cdb6, 0x364d63];

// ---- local (depth x, lateral z) -> world writer: same box / floor / addCollider signature as the framework api, any facing ----
/** quad with its winding fixed to face the normal n (pts any order of a convex quad's 4 corners, consecutive) */
function quadN(api, name, p, n, c) {
  const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  api.quad(name, cx * n[0] + cy * n[1] + cz * n[2] >= 0 ? p : [p[0], p[3], p[2], p[1]], n, c);
}
const letter = (dx, dz) => dx > 0.5 ? 'e' : dx < -0.5 ? 'w' : dz > 0.5 ? 's' : 'n';
function localApi(api, fr) {
  const W = (x, z) => [fr.ox + fr.ix * x + fr.tx * z, fr.oz + fr.iz * x + fr.tz * z];
  const map = { e: letter(fr.ix, fr.iz), w: letter(-fr.ix, -fr.iz), s: letter(fr.tx, fr.tz), n: letter(-fr.tx, -fr.tz), u: 'u', d: 'd' };
  const mapSkip = (sk) => { if (!sk) return sk; let o = ''; for (const c of sk) o += map[c]; return o; };
  return {
    lib: api.lib,
    box(name, x0, y0, z0, x1, y1, z1, o) {
      const [ax, az] = W(x0, z0), [bx, bz] = W(x1, z1);
      api.box(name, Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), o && o.skip ? { ...o, skip: mapSkip(o.skip) } : o);
    },
    floor(name, x0, x1, z0, z1, y, c) {
      const [ax, az] = W(x0, z0), [bx, bz] = W(x1, z1);
      api.floor(name, Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), y, c);
    },
    /** one quad in the plane x = const, given by lateral / vertical extents, facing -x (outwards) or +x (inwards); c colour */
    pane(name, x, z0, z1, y0, y1, c, outward) {
      const [ax, az] = W(x, z0), [bx, bz] = W(x, z1);
      const n = outward ? [-fr.ix, 0, -fr.iz] : [fr.ix, 0, fr.iz];
      quadN(api, name, [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], n, c);
    },
    addCollider(b) {
      const [ax, az] = W(b.minX, b.minZ), [bx, bz] = W(b.maxX, b.maxZ);
      api.addCollider({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), y0: b.y0, y1: b.y1, role: b.role });
    },
  };
}

export function buildCityShops(ctx, H) {
  const plan = ctx.plan, t0 = performance.now();
  const col = getColliders(ctx); col.ensure();
  const rows = [];
  for (const e of ctx.buildingRegistry || []) if (e.shopRow && e.gf) rows.push(e);
  let nShops = 0, nBlocked = 0, nShifted = 0, nNarrow = 0;

  // ---- walk-in lane: nothing the player would bump into (poles, bollards, trees ...) in front of the door -------
  const laneClear = (fr, uc, w = LANE_W) => {
    const [xa, za] = frameXZ(fr, 0, uc - w / 2), [xb, zb] = frameXZ(fr, -LANE_D, uc + w / 2);
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
    for (let i = Math.floor(x0 / col.CELL); i <= Math.floor(x1 / col.CELL); i++) for (let j = Math.floor(z0 / col.CELL); j <= Math.floor(z1 / col.CELL); j++) {
      const a = col.cell(i, j); if (!a) continue;
      for (const b of a) if (b.role !== 'floor' && b.role !== 'stair' && b.y0 < 2.2 && b.y1 > 0.3 && b.maxX > x0 && b.minX < x1 && b.maxZ > z0 && b.minZ < z1) return false;
    }
    return true;
  };

  for (const e of rows) {
    const lot = plan.lots[e.lotId], { fr, W, bd, shops } = e.shopRow, gf = e.gf, n = shops.length;
    const lotRand = mulberry32((lot.seed ^ 0x51ed270b) >>> 0);
    // shop records: door width, door position (dodging street furniture inside the shop's width), look
    for (const s of shops) {
      s.dw = doorWidth(s.w);
      const lim = doorSlack(s.w);
      let best = null;
      const offs = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6].filter(o => Math.abs(o) <= lim + 1e-6);
      for (const off of offs) if (laneClear(fr, s.uc + off)) { best = off; break; }               // full 3 m lane clear
      s.laneClear = best !== null;
      if (best === null) for (const off of offs) if (laneClear(fr, s.uc + off, 1.4)) { best = off; break; }   // at least the door's own strip
      s.doorBlocked = best === null;
      if (s.doorBlocked) nBlocked++; else if (best !== 0) { s.uc += best; nShifted++; }
      if (!s.laneClear) nNarrow++;
      placeDoor(fr, s);
      const d = s.door, r = mulberry32(((d.id + 1) * 2654435761) >>> 0);
      s.tier = d.tier || 'mid'; s.biz = d.biz || 'retail'; s.seed = (d.id * 2654435761) >>> 0; s.fc = FACADE_C[Math.floor(r() * FACADE_C.length)];
      s.awn = r() < 0.55 ? [0xc33a2d, 0x23508c, 0x2d7a4f, 0xd9a22b, 0xf0eee6][Math.floor(r() * 5)] : 0;
    }
    const D = Math.min(DB, bd - 0.5);                    // back wall inner face (rows are at least 21 m deep, so this is DB)
    // ---- the row: floor, party walls, back wall + rear mass, ceiling, header collider ----
    H.register({
      id: `shop:row:${lot.id}`, kind: 'shop', lotIds: [lot.id], shellStream: true, anchor: { x: lot.x, z: lot.z },
      bounds: { minX: gf.minX, maxX: gf.maxX, minZ: gf.minZ, maxZ: gf.maxZ, y0: -0.3, y1: SHOP_TOP },
      buildShell: (api) => rowShell(api, fr, W, bd, D, shops.map(s => s.u0).concat(W)),
    });
    for (const s of shops) {
      const [xa, za] = frameXZ(fr, -0.3, s.u0), [xb, zb] = frameXZ(fr, D + WT, s.u1);
      H.register({
        id: `shop:${s.door.id}`, kind: 'shop', shellStream: true, anchor: { x: lot.x, z: lot.z },
        meta: { doorX: s.door.x, doorZ: s.door.z, laneClear: s.laneClear, doorBlocked: s.doorBlocked, doorW: s.dw, biz: s.biz, tier: s.tier, lotId: lot.id },
        bounds: { minX: Math.min(xa, xb), maxX: Math.max(xa, xb), minZ: Math.min(za, zb), maxZ: Math.max(za, zb), y0: -0.3, y1: SHOP_TOP },
        streamRadius: 90, disposeRadius: 130,
        buildShell: (api) => facade(api, fr, s, lotRand),
        buildInterior: (api) => interior(localApi(api, fr), s, D),
      });
      nShops++;
    }
  }
  console.info(`[hollow shops] ${rows.length} rows, ${nShops} shops (doors dodged ${nShifted}, 3 m lane not clear ${nNarrow}, door strip blocked ${nBlocked}), tiles ${H.tiles.size}, ${(performance.now() - t0).toFixed(0)} ms`);
  H.shopStats = { rows: rows.length, shops: nShops, shifted: nShifted, laneNotClear: nNarrow, doorBlocked: nBlocked };
}

// ------------------------------------------------------------------ shells
const WC = 0xe6e2d8;
function rowShell(api, fr, W, bd, D, bounds) {
  const L = localApi(api, fr), n = bounds.length - 1;
  const col = (x0, x1, z0, z1, y0, y1, role = 'wall') => L.addCollider({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role });
  // floor slab (only its top is ever seen) + ceiling slab (only its underside)
  L.box('wall', 0, -0.3, 0, D, 0.2, W, { color: 0x8d8f8e, top: 0x8d8f8e, skip: 'dewns' }); col(0, D, 0, W, -0.3, 0.2, 'floor');
  L.box('wall', FW, CH, 0, D, SHOP_TOP, W, { color: 0xf2efe8, skip: 'uewns' });
  // party walls (the end ones are the building's side walls)
  for (let k = 0; k <= n; k++) {
    const b = bounds[k], z0 = Math.max(0, b - WT / 2), z1 = Math.min(W, b + WT / 2);
    L.box('wall', 0, 0, z0, D, SHOP_TOP, z1, { color: WC, skip: 'ude' }); col(0, D, z0, z1, 0, SHOP_TOP);
  }
  // back wall (inner face painted) + solid rear mass up to the building's rear face
  L.box('wall', D, 0, 0, D + WT, SHOP_TOP, W, { color: WC, skip: 'udnse' });
  if (bd - D - WT > 0.1) L.box('wall', D + WT, 0, 0, bd, SHOP_TOP, W, { color: 0xcfcdc6, skip: 'udw' });
  col(D, bd, 0, W, 0, SHOP_TOP);
  // fascia band collider over the whole shopfront
  col(0, FW, 0, W, DOOR_H, SHOP_TOP);
}

function facade(api, fr, S, lotRand) {
  const L = localApi(api, fr), { u0, u1, uc, dw, fc } = S;
  const a = u0 + WT / 2, b = u1 - WT / 2, dl = uc - dw / 2, dr = uc + dw / 2, P = 0.35;
  const col = (z0, z1) => L.addCollider({ minX: 0, maxX: FW, minZ: z0, maxZ: z1, y0: 0, y1: DOOR_H, role: 'wall' });
  for (const [za, zb, left] of [[a, dl - 0.06, true], [dr + 0.06, b, false]]) {
    if (zb - za < 0.05) continue;
    L.box('wall', 0, 0, za, FW, 0.9, zb, { color: fc, skip: 'd' });                       // knee wall
    const p0 = left ? za : Math.max(za, zb - P), p1 = left ? Math.min(zb, za + P) : zb;     // outer pier
    L.box('wall', 0, 0.9, p0, FW, DOOR_H, p1, { color: fc, skip: 'ud' });
    if (left ? p1 < zb - 0.02 : p0 > za + 0.02) L.pane('glass', 0.15, left ? p1 : za, left ? zb : p0, 0.9, DOOR_H, 0xffffff, true);
  }
  const pc = 0x2a2d30;
  L.box('wall', -0.04, 0, dl - 0.06, FW - 0.04, DOOR_H, dl, { color: pc, skip: 'd' }); L.box('wall', -0.04, 0, dr, FW - 0.04, DOOR_H, dr + 0.06, { color: pc, skip: 'd' });
  L.box('wall', 0, DOOR_H, a, FW, SHOP_TOP, b, { color: fc, skip: 'u' });   // header / fascia band
  col(a, dl); col(dr, b);
  if (S.awn) { // striped-less awning: one sloped quad over the shopfront (no collider, above head height at the door)
    const y0 = 3.0, y1 = 2.55, x = -0.95, z0 = a + 0.15, z1 = b - 0.15;
    const [p0x, p0z] = frameXZ(fr, 0, z0), [p1x, p1z] = frameXZ(fr, 0, z1), [q0x, q0z] = frameXZ(fr, x, z0), [q1x, q1z] = frameXZ(fr, x, z1);
    const nx = -fr.ix * 0.43, nz = -fr.iz * 0.43, P = [[p0x, y0, p0z], [p1x, y0, p1z], [q1x, y1, q1z], [q0x, y1, q0z]];
    quadN(api, 'wall', P, [nx, 0.9, nz], S.awn);
    quadN(api, 'wall', P, [-nx, -0.9, -nz], 0xb8b4aa);
  }
}

// ------------------------------------------------------------------ interior (ported from the block-976 sample; lateral coords, depth-relative)
function interior(api, S, D) {
  const r = mulberry32(S.seed), pick = (a) => a[Math.floor(r() * a.length)];
  const x0 = FW, x1 = D, z0 = S.u0 + WT / 2, z1 = S.u1 - WT / 2, zc = (z0 + z1) / 2, tier = S.tier, biz = S.biz, wide = z1 - z0 >= 4.6;
  const wc = pick(WALL_P[tier] || WALL_P.mid), sc = SHELF_C[tier] || SHELF_C.mid, accent = pick(GOODS);
  const B = (xa, ya, za, xb, yb, zb, c, o) => api.box('vc', xa, ya, za, xb, yb, zb, { color: c, ...o });
  const wallBox = (xa, xb, za, zb, y1, role = 'prop') => api.addCollider({ minX: xa, maxX: xb, minZ: za, maxZ: zb, y0: 0.2, y1, role });
  const sign = S.k % 2 ? 1 : -1;          // side of the room the counter / display sits on (alternates along the row)

  // floor
  if (tier === 'high') {
    const w1 = pick([0xa8764a, 0x9a6b42, 0xb98a5a]), w2 = pick([0x8f6038, 0x7d5230, 0xa57a50]);
    for (let z = z0, i = 0; z < z1 - 0.01; z += 0.35, i++) api.floor('vc', x0, x1, z, Math.min(z1, z + 0.35), 0.203, i % 2 ? w1 : w2);
  } else if (tier === 'mid') {
    const t1 = pick([0xe4e0d6, 0xd9e2e6, 0xe8dcc4]), t2 = pick([0xb6bec4, 0xc2a98a, 0x9db39f]);
    for (let x = x0, i = 0; x < x1 - 0.01; x += 1, i++) for (let z = z0, j = 0; z < z1 - 0.01; z += 1, j++) api.floor('vc', x, Math.min(x1, x + 1), z, Math.min(z1, z + 1), 0.203, (i + j) % 2 ? t1 : t2);
  } else {
    api.floor('vc', x0, x1, z0, z1, 0.203, 0x8d8f8e);
    for (let n = 0; n < 5; n++) { const x = x0 + r() * (x1 - x0 - 2), z = z0 + r() * Math.max(0.1, z1 - z0 - 1.6); api.floor('vc', x, x + 0.8 + r() * 1.2, z, Math.min(z1, z + 0.8 + r()), 0.205, 0x777a7a); }
  }
  // wall paint skins (+ skirting, accent band on the back wall)
  B(x0, 0.2, z0, x1, CH, z0 + 0.02, wc, { skip: 'udnwe' });
  B(x0, 0.2, z1 - 0.02, x1, CH, z1, wc, { skip: 'udsew' });
  B(x1 - 0.02, 0.2, z0, x1, CH, z1, wc, { skip: 'udnse' });
  B(x0, 0.2, z0, x1, 0.32, z0 + 0.04, 0x55504a, { skip: 'udnwe' }); B(x0, 0.2, z1 - 0.04, x1, 0.32, z1, 0x55504a, { skip: 'udsew' });
  B(x1 - 0.04, 1.35, z0, x1 - 0.02, 1.55, z1, accent, { skip: 'udnse' });
  B(x0, CH - 0.02, z0, x1, CH, z1, 0xf0ede6, { skip: 'unsew' });   // ceiling underside (lit by the interior material)
  // ceiling lights
  const lc = tier === 'high' ? 0xffd9a0 : tier === 'mid' ? 0xfff4e0 : 0xe8f0ff;
  for (const x of [x0 + 2.6, x0 + 6.2, x0 + 9.8]) for (const z of [z0 + (z1 - z0) * 0.3, z0 + (z1 - z0) * 0.7]) {
    if (tier === 'low' && r() < 0.35) continue;
    api.box('lamp', x - 0.35, CH - 0.05, z - 0.7, x + 0.35, CH, z + 0.7, { color: lc, skip: 'u' });
  }

  // fixtures
  function shelf(ax, a0, a1, base, dir, depth, Hh, levels) {
    const E = (l0, l1, o0, o1, y0, y1, c, o) => ax === 'x'
      ? B(l0, y0, Math.min(base + dir * o0, base + dir * o1), l1, y1, Math.max(base + dir * o0, base + dir * o1), c, o)
      : B(Math.min(base + dir * o0, base + dir * o1), y0, l0, Math.max(base + dir * o0, base + dir * o1), y1, l1, c, o);
    E(a0, a1, 0, 0.04, 0.2, Hh, sc); E(a0, a0 + 0.04, 0, depth, 0.2, Hh, sc); E(a1 - 0.04, a1, 0, depth, 0.2, Hh, sc);
    const gap = (Hh - 0.3) / levels;
    for (let i = 0; i <= levels; i++) E(a0, a1, 0, depth, 0.25 + i * gap - 0.03, 0.25 + i * gap, sc);
    const pal = [pick(GOODS), pick(GOODS), pick(GOODS)];
    for (let i = 0; i < levels; i++) {
      const yb = 0.25 + i * gap;
      for (let l = a0 + 0.08; l < a1 - 0.2;) {
        const w = 0.14 + r() * 0.2, h = 0.12 + r() * Math.min(0.3, gap - 0.14);
        if (r() < 0.82) E(l, Math.min(a1 - 0.06, l + w), 0.06, depth - 0.06 - r() * 0.08, yb, yb + h, r() < 0.6 ? pal[Math.floor(r() * 3)] : pick(GOODS), { skip: 'd' });
        l += w + 0.03;
      }
    }
    if (ax === 'x') wallBox(a0, a1, Math.min(base, base + dir * depth), Math.max(base, base + dir * depth), Hh);
    else wallBox(Math.min(base, base + dir * depth), Math.max(base, base + dir * depth), a0, a1, Hh);
  }
  function counter(xa, xb, za, zb, h, c1, c2) {
    B(xa, 0.2, za, xb, h, zb, c1); B(xa - 0.03, h, za - 0.03, xb + 0.03, h + 0.05, zb + 0.03, c2);
    const cx = (xa + xb) / 2, cz = (za + zb) / 2;
    B(cx - 0.2, h + 0.05, cz - 0.15, cx + 0.2, h + 0.3, cz + 0.15, 0x2a2d30); B(cx - 0.18, h + 0.3, cz - 0.03, cx + 0.18, h + 0.55, cz + 0.03, 0x1b2733);
    wallBox(xa, xb, za, zb, h + 0.05);
  }
  const cTop = tier === 'high' ? 0x2f2f33 : 0xe8e4dc, cBody = tier === 'high' ? 0x6a4a30 : tier === 'mid' ? pick(GOODS) : 0x7d848a;
  const zl = (v) => Math.min(Math.max(v, z0 + 0.3), z1 - 0.3);

  if (biz === 'food') {
    counter(x1 - 3.0, x1 - 1.9, z0 + 0.3, z1 - 1.3, 1.05, cBody, cTop);
    shelf('z', z0 + 0.5, z1 - 0.5, x1, -1, 0.4, 2.0, 3);
    api.box('lamp', x1 - 0.06, 2.2, z0 + 1.2, x1 - 0.02, 2.9, z1 - 1.2, { color: 0xffe2a8, skip: 'udnse' });
    // narrow shops (player radius 0.6 needs a 1.2 m aisle): one small table against a side wall, no chairs
    for (const tx of wide ? [x0 + 3.3, x0 + 6.3] : [x0 + 4.5]) for (const tz of wide ? [z0 + 1.4, z1 - 1.4] : [z0 + 0.6]) {
      B(tx - 0.4, 0.72, tz - 0.4, tx + 0.4, 0.76, tz + 0.4, pick([0xe8dcc4, 0x9a6b42, 0xe4e0d6])); B(tx - 0.04, 0.2, tz - 0.04, tx + 0.04, 0.72, tz + 0.04, 0x333333);
      if (wide) for (const sz of [-0.62, 0.62]) B(tx - 0.17, 0.2, tz + sz - 0.17, tx + 0.17, 0.45, tz + sz + 0.17, accent);
      wallBox(tx - 0.4, tx + 0.4, tz - 0.4, tz + 0.4, 0.76);
    }
  } else if (biz === 'service') {
    counter(x1 - 4.2, x1 - 3.0, z1 - (wide ? 3.6 : 1.7), z1 - 0.5, 1.0, cBody, cTop);
    shelf('z', z0 + 0.5, z1 - 0.5, x1, -1, 0.4, 2.0, 3);
    for (let i = 0; i < (wide ? 3 : 2); i++) { const cx = x0 + 2.1 + i * 1.5; B(cx - 0.3, 0.2, z0 + 0.1, cx + 0.3, 0.46, z0 + 0.6, accent); B(cx - 0.3, 0.46, z0 + 0.1, cx + 0.3, 0.9, z0 + 0.16, accent); }
    wallBox(x0 + 1.8, x0 + (wide ? 6.1 : 4.6), z0 + 0.1, z0 + 0.6, 0.9);
    B(x1 - 1.0, 0.2, z0 + 0.4, x1 - 0.5, 0.6, z0 + 0.9, 0x6b4a2f); B(x1 - 1.1, 0.6, z0 + 0.3, x1 - 0.4, 1.4, z0 + 1.0, 0x3f8f4a); wallBox(x1 - 1.1, x1 - 0.4, z0 + 0.3, z0 + 1.0, 1.4);
  } else if (biz === 'entertainment') {
    const MD = wide ? 0.8 : 0.65;
    for (const [base, dir] of [[z0, 1], [z1, -1]]) {
      for (let i = 0; i < 7; i++) {
        const cx = x0 + 2.7 + i * 1.2, c = pick(GOODS), za = Math.min(base, base + dir * MD), zb = Math.max(base, base + dir * MD);
        B(cx - 0.4, 0.2, za, cx + 0.4, 1.8, zb, 0x22262b);
        api.box('lamp', cx - 0.3, 1.0, base + dir * MD - (dir > 0 ? 0.02 : 0), cx + 0.3, 1.5, base + dir * MD + (dir > 0 ? 0 : 0.02), { color: c });
        B(cx - 0.4, 1.8, za, cx + 0.4, 1.95, zb, c);
      }
      wallBox(x0 + 2.3, x0 + 10.7, Math.min(base, base + dir * MD), Math.max(base, base + dir * MD), 1.95);
    }
    const cl = wide ? 1.6 : 0.6;
    counter(x0 + 0.7, x0 + 1.7, sign > 0 ? z1 - cl : z0 + 0.1, sign > 0 ? z1 - 0.1 : z0 + cl, 1.05, cBody, cTop);   // beside the door lane
    if (wide) { B(x0 + 6.7, 0.2, zc - 0.3, x0 + 8.3, 0.5, zc + 0.3, 0x444a52); wallBox(x0 + 6.7, x0 + 8.3, zc - 0.3, zc + 0.3, 0.5); }
  } else { // retail
    shelf('x', x0 + 3.6, x1 - 0.55, z0, +1, 0.45, 2.0, 3);
    shelf('x', x0 + 3.6, x1 - 0.55, z1, -1, 0.45, 2.0, 3);
    shelf('z', z0 + 0.5, z1 - 0.5, x1, -1, 0.45, 2.0, 3);
    const gz = zl(zc - sign * 1.1);
    if (wide) {
      if (tier === 'high') { // glass-top display cabinets
        for (const cx of [x0 + 4.9, x0 + 7.7]) {
          B(cx - 0.8, 0.2, gz - 0.4, cx + 0.8, 0.9, gz + 0.4, 0x6a4a30); api.box('glass', cx - 0.78, 0.9, gz - 0.38, cx + 0.78, 1.15, gz + 0.38, {});
          for (let n = 0; n < 4; n++) B(cx - 0.6 + n * 0.35, 0.9, gz - 0.12, cx - 0.4 + n * 0.35, 1.04 + r() * 0.1, gz + 0.12, pick(GOODS));
          wallBox(cx - 0.8, cx + 0.8, gz - 0.4, gz + 0.4, 1.15);
        }
      } else {
        shelf('x', x0 + 4.7, x0 + 8.3, gz, +1, 0.4, 1.4, 3); shelf('x', x0 + 4.7, x0 + 8.3, gz, -1, 0.4, 1.4, 3);
      }
    }
    const ct = wide ? 0.8 : 0.5;
    counter(x0 + 0.7, x0 + 3.0, sign > 0 ? z1 - ct : z0 + 0.05, sign > 0 ? z1 - 0.05 : z0 + ct, 1.05, cBody, cTop);
  }
}
