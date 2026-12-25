// =====================================================================
//  Garage entrances of the parking sites without painted bays (homes, offices, public garages).
//
//  placeGarages(): moves every such driveway to a spot of its block where the way in (and, a bit further down the road, the way
//    out) is free of walls, trees, street furniture and doors.  Sets on the site: s, es, l*, el*, m*, em*, i* (parking.js fields),
//    ex / ez (where a leaving car starts, inside), portal: [{x, z, tx, tz, nx, nz, sw, f, wall, out: 0 in | 1 out | 2 both}] (null: no room found).
//  buildGarages(): draws them: dropped kerb, driveway slab, a small ramp canopy with a dark opening the cars disappear into, and
//    an entrance / exit sign.  One mesh per ~480 m tile, one material.
//  Deterministic: no random numbers, sites are handled in id order.
// =====================================================================
import { S } from '../core/i18n.js';
import { metroEntranceRects } from '../hollow/city/metro.js';
import { D_MIN, KIND_PUBLIC } from './parking.js';

export const DRIVE_Y = 0.21;               // driveway slab = paving level of the surface car parks
const HALF_W = 1.8;                        // canopy half width
const FRONT = 2.6, DEPTH = 6.2;            // canopy: distance from the block edge, length
const IN = 3.4;                            // the car stops this far behind the opening (centre): entirely inside
const EXIT_GAP = 9;                        // way out: at least this far down the road
const TURN_IN = 5;                         // a car starts to turn this far before the driveway (st.s = that point, l* / m* = the driveway itself).
                                           // Not where one mouth serves both ways: the waiting car would stand in front of the one coming out
const RES = 40;

/** 1 m grid of everything drawn 0.45 .. 1.9 m above the ground by the landmark / building / facility layers: fences, railings and other
 *  details without a collider. Only thin or small triangles count (walls, posts, rails; never paving). */
function drawnThings(ctx) {
  const { THREE } = ctx, H = ctx.plan.HALF, N = H * 2, grid = new Uint8Array(N * N), m = new THREE.Matrix4();
  const scan = (geo, mw) => {
    const pos = geo.attributes.position; if (!pos) return;
    const P = pos.array, st = pos.isInterleavedBufferAttribute ? 0 : 3, ix = geo.index, n = ix ? ix.count : pos.count, e = mw.elements;
    if (!st) return;
    for (let t = 0; t < n; t += 3) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let k = 0; k < 3; k++) {
        const v = (ix ? ix.array[t + k] : t + k) * 3, a = P[v], b = P[v + 1], c = P[v + 2];
        const x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      if (y1 < 0.45 || y0 > 1.9 || (x1 - x0 > 3 && z1 - z0 > 3)) continue;
      const i0 = Math.max(0, Math.floor(x0 + H)), i1 = Math.min(N - 1, Math.floor(x1 + H)), j1 = Math.min(N - 1, Math.floor(z1 + H));
      for (let j = Math.max(0, Math.floor(z0 + H)); j <= j1; j++) for (let i = i0; i <= i1; i++) grid[j * N + i] = 1;
    }
  };
  for (const name of ['buildings', 'compounds', 'landmarks', 'facilities', 'frontage']) {
    ctx.layers.get(name)?.traverse((o) => {
      if (!o.isMesh) return;
      o.updateWorldMatrix(true, false);
      if (!o.isInstancedMesh) { scan(o.geometry, o.matrixWorld); return; }
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); scan(o.geometry, m); }
    });
  }
  return (q) => {
    const i1 = Math.floor(q.maxX + H), j1 = Math.floor(q.maxZ + H);
    for (let j = Math.floor(q.minZ + H); j <= j1; j++) for (let i = Math.floor(q.minX + H); i <= i1; i++) if (grid[j * N + i]) return true;
    return false;
  };
}

export function placeGarages(ctx, PKG, col) {
  const { plan } = ctx, roads = plan.roads;
  const drawn = drawnThings(ctx);
  const taken = new Map();                 // rects that must stay free: doors, metro entrances, driveways placed so far
  const cells = (q, fn) => { for (let i = Math.floor(q.minX / RES); i <= Math.floor(q.maxX / RES); i++) for (let j = Math.floor(q.minZ / RES); j <= Math.floor(q.maxZ / RES); j++) fn(i, j); };
  const take = (q) => cells(q, (i, j) => { const k = i + ',' + j; const a = taken.get(k); if (a) a.push(q); else taken.set(k, [q]); });
  const over = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
  const F = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  for (const d of plan.doors || []) {
    if ((d.floor || 0) !== 0) continue;
    const f = F[d.facing] || [0, 1], x1 = d.x + f[0] * 7, z1 = d.z + f[1] * 7, hx = f[0] ? 0.5 : 2, hz = f[1] ? 0.5 : 2;
    take({ minX: Math.min(d.x, x1) - hx, maxX: Math.max(d.x, x1) + hx, minZ: Math.min(d.z, z1) - hz, maxZ: Math.max(d.z, z1) + hz });
  }
  for (const q of metroEntranceRects(plan) || []) {
    const x0 = q.minX ?? q.x0, x1 = q.maxX ?? q.x1, z0 = q.minZ ?? q.z0, z1 = q.maxZ ?? q.z1;
    take({ minX: Math.min(x0, x1) - 1, maxX: Math.max(x0, x1) + 1, minZ: Math.min(z0, z1) - 1, maxZ: Math.max(z0, z1) + 1 });
  }
  // offices with a lobby link to the metro get a walk-in ground floor later on (src/hollow): keep off their lots
  for (const u of plan.transit?.underground?.stations || []) for (const k of u.basementLinks || []) { const l = plan.lots[k.lotId]; if (l) take({ minX: l.minX, maxX: l.maxX, minZ: l.minZ, maxZ: l.maxZ }); }
  // small facilities standing on open ground (chargers, lockers, bike sheds ...)
  for (const f of plan.facilities || []) if (!/^parking_|_hub$/.test(f.type)) { const r = f.type === 'ev_charging' || f.type === 'ev_swap' ? 8.5 : 6; take({ minX: f.x - r, maxX: f.x + r, minZ: f.z - r, maxZ: f.z + r }); }
  for (const g of ctx.driveways || []) take(g);
  for (const c of ctx.carParks || []) take(c.gate);      // gates of the multi-storey car parks
  for (const s of PKG.sites) if (s.vis) take(rect(s.mx, s.mz, s.nx, s.nz, -8, 8, 4));

  /** strip from a to b metres behind the block edge, half width h */
  function rect(x, z, nx, nz, a, b, h) {
    const x0 = x + nx * a, z0 = z + nz * a, x1 = x + nx * b, z1 = z + nz * b, ex = Math.abs(nz) * h, ez = Math.abs(nx) * h;
    return { minX: Math.min(x0, x1) - ex, maxX: Math.max(x0, x1) + ex, minZ: Math.min(z0, z1) - ez, maxZ: Math.max(z0, z1) + ez };
  }
  /** opening distance behind the block edge at mouth (x,z): FRONT = room for a canopy, less = in the facade, -1 = no room */
  function front(x, z, nx, nz, sw, wallOk, loose) {
    if (loose) {                           // multi-storey car park: an opening in its own front, as deep in as the way is free
      for (let f = 2.4; f > 0.3; f -= 0.4) {
        const q = rect(x, z, nx, nz, -(sw + 0.4), f, 1.35);
        let ok = !drawn(q);
        if (ok) cells(q, (i, j) => { const k = i + ',' + j; if ((taken.get(k) || []).some(t => over(q, t)) || (col.cell(i, j) || []).some(b => b.role !== 'floor' && b.role !== 'stair' && b.y1 >= 0.4 && b.y0 <= 3 && over(q, b))) ok = false; });
        if (ok) return f;
      }
      return -1;
    }
    const q = rect(x, z, nx, nz, -(sw + 0.4), FRONT + DEPTH + 0.3, HALF_W + 0.25);
    let bad = false, wall = Infinity;
    cells(q, (i, j) => {
      if (bad) return;
      for (const t of taken.get(i + ',' + j) || []) if (over(q, t)) { bad = true; return; }
      for (const b of col.cell(i, j) || []) {
        if (b.role === 'floor' || b.role === 'stair' || b.y1 < 0.4 || b.y0 > 5 || !over(q, b)) continue;
        const f = nx > 0.5 ? b.minX - x : nx < -0.5 ? x - b.maxX : nz > 0 ? b.minZ - z : z - b.maxZ;
        const full = Math.abs(nx) > 0.5 ? b.minZ <= q.minZ && b.maxZ >= q.maxZ && b.maxX - b.minX > 7 : b.minX <= q.minX && b.maxX >= q.maxX && b.maxZ - b.minZ > 7;
        if (wallOk && full && f > 0 && b.y1 > 3.4) wall = Math.min(wall, f); else { bad = true; return; }
      }
    });
    if (bad) return -1;
    if (wall === Infinity) {
      if (drawn(q)) return -1;
      for (const a of [0, FRONT, FRONT + DEPTH]) if (Math.abs(ctx.terrainHeight(x + nx * a, z + nz * a)) > 0.3) return -1;
      return FRONT;
    }
    return wall;
  }
  const perKerb = new Map(), kerb = (a) => a.r * 2 + (a.d > 0 ? 0 : 1);      // sites per road side: a moved driveway never joins another one
  for (const s of PKG.sites) perKerb.set(kerb(s), (perKerb.get(kerb(s)) || 0) + 1);
  let moved = 0, none = 0, shared = 0;
  for (const st of PKG.sites) {
    st.portal = null;
    if (st.vis) continue;
    const lot = st.lotId != null ? plan.lots[st.lotId] : null, b = st.blockId != null ? plan.blocks[st.blockId] : null;
    const accs = [st];
    if (b) for (const [x, z] of [[b.cx, b.minZ], [b.cx, b.maxZ], [b.minX, b.cz], [b.maxX, b.cz]]) {
      const a = PKG.access(x, z);
      if (a && (a.r !== st.r || a.d !== st.d)) accs.push(a);
    }
    if (lot && st.kind === KIND_PUBLIC) for (const [x, z] of [[lot.x, lot.minZ], [lot.x, lot.maxZ], [lot.minX, lot.z], [lot.maxX, lot.z]]) {
      const a = PKG.access(x, z);
      if (a && (a.r !== st.r || a.d !== st.d) && Math.abs((x - a.mx) * a.nx + (z - a.mz) * a.nz) < 4) accs.push(a);
    }
    accs.sort((p, q) => (p === st ? -1 : q === st ? 1 : p.rank - q.rank));
    let hit = null;
    // a multi-storey car park must keep an entrance: as a last resort an opening in its own front
    const own = lot ? plan.blocks[lot.blockId] : b;
    const tries = lot ? [[lot, false, false], [own, false, false], [lot, true, false], [lot, true, true], [own, false, true]] : [[b, false, false], [b, false, true]];
    for (const [area, loose, one] of tries) for (const a of hit ? [] : accs) {
      if (a !== st && perKerb.get(kerb(a))) continue;
      const rd = roads[a.r], L = Math.hypot(rd.b.x - rd.a.x, rd.b.z - rd.a.z), sw = (rd.width - rd.carriageway) / 2;
      const tx = (rd.b.x - rd.a.x) / L * a.d, tz = (rd.b.z - rd.a.z) / L * a.d;
      if (Math.min(Math.abs(tx), Math.abs(tz)) > 0.02) continue;      // oblique road: the canopy would cut through the block edge
      const memo = new Map();
      const at = (s) => {
        let f = memo.get(s); if (f !== undefined) return f;
        const x = a.mx + tx * (s - a.s), z = a.mz + tz * (s - a.s);
        const inside = Math.abs(tx) > 0.5 ? x > area.minX + 2 && x < area.maxX - 2 : z > area.minZ + 2 && z < area.maxZ - 2;
        f = inside ? front(x, z, a.nx, a.nz, sw, st.kind === KIND_PUBLIC, loose && st.kind === KIND_PUBLIC) : -1;
        memo.set(s, f); return f;
      };
      const pair = (s, one) => {
        if (s < D_MIN + TURN_IN - 2 || s > L - D_MIN) return false;
        const f = at(s); if (f < 0) return false;
        if (one) { hit = { a, s, e: s, f, g: f, tx, tz, sw }; return true; }     // way in = way out, like the surface car parks
        for (let e = s + EXIT_GAP; e <= Math.min(s + 40, L - 17); e++) { const g = at(e); if (g >= 0) { hit = { a, s, e, f, g, tx, tz, sw }; return true; } }
        return false;
      };
      for (let k = 0; k < L && !hit; k++) if (pair(a.s + k, one) || (k && pair(a.s - k, one))) break;
      if (hit) break;
    }
    if (!hit) { none++; st.closed = true; continue; }
    const { a, s, e, f, g, tx, tz, sw } = hit;
    if (a !== st) { perKerb.set(kerb(st), perKerb.get(kerb(st)) - 1); perKerb.set(kerb(a), 1); }
    if (a !== st) for (const k of ['r', 'd', 'lane', 'nx', 'nz', 'U', 'node', 'rank', 'roadType', 'edge']) st[k] = a[k];
    if (a !== st || s !== a.s) moved++;
    const D = s - a.s, E = e - a.s, lx = a.lx, lz = a.lz, mx = a.mx, mz = a.mz, { nx, nz } = a;
    st.s = e === s ? s : s - TURN_IN; st.lx = lx + tx * D; st.lz = lz + tz * D; st.mx = mx + tx * D; st.mz = mz + tz * D;
    st.ix = st.mx + nx * (f + IN); st.iz = st.mz + nz * (f + IN);
    st.es = e; st.elx = lx + tx * E; st.elz = lz + tz * E; st.emx = mx + tx * E; st.emz = mz + tz * E;
    st.ex = st.emx + nx * (g + IN); st.ez = st.emz + nz * (g + IN);
    st.portal = [{ x: st.mx, z: st.mz, tx, tz, nx, nz, sw, f, wall: f !== FRONT, out: 0 }, { x: st.emx, z: st.emz, tx, tz, nx, nz, sw, f: g, wall: g !== FRONT, out: 1 }];
    if (e === s) { st.portal.pop(); st.portal[0].out = 2; shared++; }
    for (const p of st.portal) { p.rect = rect(p.x, p.z, nx, nz, -(sw + 0.4), p.wall ? p.f : FRONT + DEPTH + 0.3, HALF_W + 0.4); take(p.rect); }
  }
  // no room for a driveway anywhere on the block: its spaces and visitors go to the nearest site of the same kind
  for (const l of [PKG.home, PKG.work, PKG.pub]) {
    const open = l.filter(q => !q.closed);
    for (const c of l) if (c.closed) { const t = PKG.nearest(c.x, c.z, open); if (t) { t.w += c.w; t.cap += c.cap; } }
    l.splice(0, l.length, ...open);
  }
  return { moved, none, shared };
}

function signAtlas(THREE) {
  const W = 512, H = 384;        // rows: entrance, exit, both, plain white (rest)
  const mk = (glow) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.fillStyle = glow ? '#000' : '#fff'; g.fillRect(0, 0, W, H);
    [S('地库入口', 'Garage In', '駐車場 入口'), S('地库出口', 'Garage Out', '駐車場 出口'), S('地库出入口', 'Garage', '駐車場 出入口')].forEach((txt, k) => {
      const y = k * 96;
      g.fillStyle = k === 1 ? '#1c7a4a' : '#1f5fae'; g.fillRect(0, y, W, 96);
      g.fillStyle = '#fff'; g.fillRect(14, y + 12, 72, 72);
      g.fillStyle = k === 1 ? '#1c7a4a' : '#1f5fae'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 62px sans-serif'; g.fillText('P', 50, y + 51);
      g.fillStyle = '#fff'; g.font = 'bold 60px "Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'; g.fillText(txt, 300, y + 51, 400);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  return [mk(false), mk(true)];
}

export function buildGarages(ctx, sites) {
  const { THREE } = ctx, group = new THREE.Group(), tiles = new Map(), boxes = [];
  const WHITE = [0.5, 0.05], C = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const SLAB = C(0x8d8f8e), KERB = C(0xa9aaa5), WALL = C(0xc9ccca), GLASS = C(0x3d4d57), ROOF = C(0x59636a), DARK = C(0x07080a), FLOOR = C(0x2b2d2f), LAMP = C(0xd8d2b4), YEL = C(0xd9a520), BLK = C(0x1c1c1c);
  let T = null, P = null;
  const pt = (a, y, c) => [P.x + P.tx * a + P.nx * c, y, P.z + P.tz * a + P.nz * c];   // a along the road, c into the block
  /** quad p0..p3 facing the side of `out` (a, y, c direction in portal space) */
  function quad(p, out, colr, uv) {
    const w = p.map(q => pt(...q)), o = [P.tx * out[0] + P.nx * out[2], out[1], P.tz * out[0] + P.nz * out[2]];
    const u = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]], v = [w[2][0] - w[0][0], w[2][1] - w[0][1], w[2][2] - w[0][2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1, flip = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0; n = n.map(q => q / l * (flip ? -1 : 1));
    const base = T.pos.length / 3;
    w.forEach((q, i) => { T.pos.push(...q); T.nor.push(...n); T.col.push(...(Array.isArray(colr[0]) ? colr[i] : colr)); T.uv.push(...(uv ? uv[i] : WHITE)); });
    T.idx.push(...(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map(i => base + i));
  }
  /** box in portal space; y1b = top height at the far end (sloping roof) */
  function box(a0, a1, y0, y1, c0, c1, colr, y1b = y1, y0b = y0) {
    quad([[a0, y1, c0], [a1, y1, c0], [a1, y1b, c1], [a0, y1b, c1]], [0, 1, 0], colr);
    quad([[a0, y0, c0], [a1, y0, c0], [a1, y1, c0], [a0, y1, c0]], [0, 0, -1], colr);
    quad([[a0, y0b, c1], [a1, y0b, c1], [a1, y1b, c1], [a0, y1b, c1]], [0, 0, 1], colr);
    quad([[a0, y0, c0], [a0, y0b, c1], [a0, y1b, c1], [a0, y1, c0]], [-1, 0, 0], colr);
    quad([[a1, y0, c0], [a1, y0b, c1], [a1, y1b, c1], [a1, y1, c0]], [1, 0, 0], colr);
  }
  let n = 0;
  for (const st of sites) for (const p of st.portal || []) {
    P = p; n++;
    const key = Math.floor(p.x / 480) + ',' + Math.floor(p.z / 480);
    T = tiles.get(key); if (!T) tiles.set(key, T = { pos: [], nor: [], col: [], uv: [], idx: [] });
    const h = HALF_W, Y = DRIVE_Y, k = -(p.sw + 0.4), f = p.f, w = h + 0.35;    // k = kerb line
    // dropped kerb + slab
    quad([[-w, 0.075, k - 0.45], [w, 0.075, k - 0.45], [w, Y, k + 0.25], [-w, Y, k + 0.25]], [0, 1, 0], KERB);
    quad([[-w, Y, k + 0.25], [w, Y, k + 0.25], [w, Y, f], [-w, Y, f]], [0, 1, 0], SLAB);
    for (const a of [-w, w]) quad([[a, 0.05, k - 0.45], [a, 0.05, f], [a, Y, f], [a, Y, k + 0.25]], [Math.sign(a), 0, 0], KERB);
    for (let q = 0; q < 6; q++) quad([[-1.5 + q * 0.5, Y + 0.03, f - 0.75], [-1 + q * 0.5, Y + 0.03, f - 0.75], [-1 + q * 0.5, Y + 0.03, f - 0.4], [-1.5 + q * 0.5, Y + 0.03, f - 0.4]], [0, 1, 0], q & 1 ? BLK : YEL);   // speed bump
    // opening: a dark plane the cars drive through, painted as a ramp going down
    const o = 1.5, top = 2.55, d = p.wall ? f - 0.06 : f + 0.35;
    quad([[-o, Y, d], [o, Y, d], [o, top, d], [-o, top, d]], [0, 0, -1], DARK);
    quad([[-o, Y, d - 0.03], [o, Y, d - 0.03], [0.55, 0.85, d - 0.03], [-0.55, 0.85, d - 0.03]], [0, 0, -1], [FLOOR, FLOOR, DARK, DARK]);
    quad([[-0.5, top - 0.12, d - 0.03], [0.5, top - 0.12, d - 0.03], [0.4, top - 0.22, d - 0.03], [-0.4, top - 0.22, d - 0.03]], [0, 0, -1], LAMP);
    const v1 = 1 - p.out / 4, v0 = v1 - 1 / 4, sg = (q0, y0, y1, c) => {
      // seen from the road, "right" is -t on one side and +t on the other: text must read left to right
      const right = P.nx * P.tz - P.nz * P.tx < 0 ? -1 : 1;      // sign of a pointing to the viewer's right
      quad([[-q0 * right, y0, c], [q0 * right, y0, c], [q0 * right, y1, c], [-q0 * right, y1, c]], [0, 0, -1], [1, 1, 1], [[0, v0 + 0.004], [1, v0 + 0.004], [1, v1 - 0.004], [0, v1 - 0.004]]);
    };
    if (p.wall) {
      box(-h, -o, Y, top + 0.55, f - 0.15, f, WALL); box(o, h, Y, top + 0.55, f - 0.15, f, WALL); box(-o, o, top, top + 0.55, f - 0.15, f, WALL);
      sg(1.4, top + 0.05, top + 0.5, f - 0.18);
      continue;
    }
    const e = f + DEPTH, hb = 1.95;        // the canopy gets lower towards the back, following the ramp
    for (const s of [-1, 1]) {
      const a0 = s < 0 ? -h : o, a1 = s < 0 ? -o : h;
      box(a0, a1, 0.1, 1.05, f, e, WALL, 1.05);
      box(a0 + 0.06, a1 - 0.06, 1.05, top + 0.05, f + 0.3, e - 0.1, GLASS, hb, 1.05);
      box(a0, a1, 1.05, top + 0.05, f, f + 0.3, WALL);
    }
    box(-o, o, 0.1, hb, e - 0.25, e, WALL);
    box(-h - 0.12, h + 0.12, top + 0.05, top + 0.2, f - 0.25, e + 0.1, ROOF, hb + 0.17, hb + 0.02);
    box(-h, h, top + 0.05, top + 0.62, f - 0.1, f + 0.15, ROOF);
    sg(1.35, top + 0.1, top + 0.57, f - 0.13);
    const B = (a0, a1, c0, c1, y1) => { const q = pt(a0, 0, c0), r = pt(a1, 0, c1); boxes.push({ minX: Math.min(q[0], r[0]), maxX: Math.max(q[0], r[0]), minZ: Math.min(q[2], r[2]), maxZ: Math.max(q[2], r[2]), y0: 0, y1, role: 'prop' }); };
    B(-h, h, f + 0.35, e, 2.4);
  }
  const [map, glow] = signAtlas(THREE);
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.8, metalness: 0, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0 });
  for (const t of tiles.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2)); g.setIndex(t.idx);
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; m.name = 'garages';
    group.add(m); ctx.lod.register(m, { far: 450 });
  }
  const host = ctx.layers.get('facilities');
  if (host) host.add(group); else ctx.addLayer('garages', group);
  if (!ctx.colliders) ctx.colliders = [];
  for (const b of boxes) ctx.colliders.push(b);
  ctx.onTimeChange?.((c) => { mat.emissiveIntensity = 0.75 * c.nightFactor; });
  return { portals: n, tiles: tiles.size };
}
