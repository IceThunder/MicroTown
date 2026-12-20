// City-wide hollow rollout (phase 1): metro. Every underground station (M1 stations other than the hand-built S4) becomes ONE seamless
// walk-in hollow complex, generalised from src/hollow/samples/metroStation.js:
//   street (0) -> stair trench in the sidewalk -> concourse (-6 m, under the arterial) -> ticket gates -> stairs -> island platform (-12 m)
// Built in a LOCAL frame (u along the tunnel axis, v across, origin = station centre on the tunnel line) and mapped to the world by a
// proper rotation (axis 'x': x = cx+u, z = cz+v;  axis 'z': x = cx-v, z = cz+u), so any tunnel direction works.
// Shell (long-lived, merged): floors, ceilings, walls, stairs, trenches, canopies, boards.  Interior (streamed): lights, columns, gates,
// shops, signs, platform fittings, screen doors, tracks, tunnel stubs, trains.
// Entrances come from plan.transit.stations[].entrances: lobby entrances put a stair trench in the sidewalk next to the lobby door, kiosk
// entrances put one beside the surface kiosk (the kiosk box itself is drawn by roads/transit and left alone).
import { MeshBuf } from '../meshbuf.js';
import { mulberry32 } from '../../core/rng.js';
import { cjkFont, bi, pair } from '../../core/i18n.js';
import { hollowMetroStations, metroFrame, METRO_CONC } from '../samples/metroStationInfo.js';
import { undergroundLayout } from './undergroundLayout.js';
import { patchInterior } from '../materials.js';

const YC = -6, YP = -12, YT = -12.9, YCL = -1.5, YSL = -6.5;      // concourse floor, platform top, track bed, concourse ceiling, slab underside
const HL = 44, CW = 15.4, T = 0.3, RD = 0.06, SW = 0.18;
const ROAD_HW = 11.6;                                              // carriageway half width of the arterial (sidewalk beyond)
const SU = 10.5, SN = 36, GATE = 7;                                // platform stair top |u|, steps, ticket gate line |u|
const TR_N = 38, TR_RUN = TR_N * T, TR_W = 3.8;                    // entrance stair: steps, run, trench width
const C = { wall: 0xd9dfe4, floorTop: 0x9aa3ad, ceil: 0xf6f8fa, dark: 0x30343a, yellow: 0xe8c628 };
const NROW_GEN = 4;                                                // generic sign rows: exit, platform, mall, train

function subRects(r, holes) {
  let out = [r];
  for (const h of holes) {
    const nx = [];
    for (const q of out) {
      if (h.x1 <= q.x0 || h.x0 >= q.x1 || h.z1 <= q.z0 || h.z0 >= q.z1) { nx.push(q); continue; }
      if (h.x0 > q.x0) nx.push({ x0: q.x0, x1: h.x0, z0: q.z0, z1: q.z1 });
      if (h.x1 < q.x1) nx.push({ x0: h.x1, x1: q.x1, z0: q.z0, z1: q.z1 });
      const mx0 = Math.max(q.x0, h.x0), mx1 = Math.min(q.x1, h.x1);
      if (h.z0 > q.z0) nx.push({ x0: mx0, x1: mx1, z0: q.z0, z1: h.z0 });
      if (h.z1 < q.z1) nx.push({ x0: mx0, x1: mx1, z0: h.z1, z1: q.z1 });
    }
    out = nx;
  }
  return out;
}

// ------------------------------------------------------------------ local frame -> world writer
const SKIP_Z = { e: 's', w: 'n', s: 'w', n: 'e', u: 'u', d: 'd' };
function makeFrame(api, F) {
  const z = F.axis === 'z';
  const skipMap = (s) => (z && s ? [...s].map((c) => SKIP_Z[c]).join('') : s);
  const P = z ? (u, y, v) => [F.cx - v, y, F.cz + u] : (u, y, v) => [F.cx + u, y, F.cz + v];
  const R = (u0, u1, v0, v1) => (z ? { minX: F.cx - v1, maxX: F.cx - v0, minZ: F.cz + u0, maxZ: F.cz + u1 } : { minX: F.cx + u0, maxX: F.cx + u1, minZ: F.cz + v0, maxZ: F.cz + v1 });
  return {
    P, R,
    box(mat, u0, y0, v0, u1, y1, v1, o = {}) {
      const r = R(u0, u1, v0, v1);
      api.box(mat, r.minX, y0, r.minZ, r.maxX, y1, r.maxZ, o.skip ? { ...o, skip: skipMap(o.skip) } : o);
    },
    col(u0, u1, v0, v1, y0, y1, role = 'wall') { return api.addCollider({ ...R(u0, u1, v0, v1), y0, y1, role }); },
    hole(u0, u1, v0, v1) { return api.addHole(R(u0, u1, v0, v1)); },
    quad(mat, verts, n, color, uv) {
      api.quad(mat, verts.map((q) => P(q[0], q[1], q[2])), z ? [-n[2], n[1], n[0]] : n, color, uv);
    },
    /** local (u,v) -> world [x,z] */
    xz(u, v) { const p = P(u, 0, v); return [p[0], p[2]]; },
  };
}

// ------------------------------------------------------------------ materials + sign atlas (rows: exit, platform, mall, train, then per station: name, LRT transfer)
function ensureMats(ctx, H, sts, mline) {
  const { THREE } = ctx, mats = H.lib.mats;
  const rows = {};
  if (mats.mstn) return rows;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, emissive: 0xe6f0ff, emissiveIntensity: 0.3 });
  patchInterior(m);
  mats.mstn = m;
  const RW = 768, RH = 192, NR = NROW_GEN + 2 * sts.length;
  const cv = document.createElement('canvas'); cv.width = RW; cv.height = RH * NR;
  const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const FONT = (px) => `bold ${px}px ${cjkFont()}`;
  const fitPx = (txt, px, lim) => { g.font = FONT(px); const mw = g.measureText(txt).width; return mw > lim ? Math.floor(px * lim / mw) : px; };
  const row = (r, bg, fg, l1, s1, l2, s2, icon) => {
    const y = r * RH;
    g.fillStyle = bg; g.fillRect(0, y, RW, RH);
    g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(8, y + 8, RW - 16, RH - 16);
    let cx = RW / 2, lim = RW - 60;
    if (icon) {
      g.fillStyle = '#fff'; g.beginPath(); g.arc(88, y + RH / 2, 58, 0, 6.2832); g.fill();
      g.fillStyle = icon; g.font = FONT(82); g.fillText('M', 88, y + RH / 2 + 3);
      cx = 440; lim = 560;
    }
    g.fillStyle = fg;
    if (l2) { g.font = FONT(fitPx(l1, s1, lim)); g.fillText(l1, cx, y + RH * 0.38); g.font = FONT(fitPx(l2, s2, lim)); g.fillText(l2, cx, y + RH * 0.76); }
    else { g.font = FONT(fitPx(l1, s1, lim)); g.fillText(l1, cx, y + RH / 2 + 2); }
  };
  const ex = bi('出口', 'EXIT', '出口'); row(0, '#17794a', '#ffffff', ex[1] ? ex[0] + '  ' + ex[1] : ex[0], 90);
  const pl = bi('站台', 'PLATFORM', 'ホーム'); row(1, '#0d57a0', '#ffffff', pl[0], 80, pl[1] || '', 38);
  const ml = bi('地下商业街', 'Underground Mall', '地下商業街'); row(2, '#7a4a1c', '#ffffff', ml[0], 80, ml[1] || '', 36);
  const tr = bi('列车即将进站', 'Train arriving soon', 'まもなく電車が参ります'); row(3, '#0c0c0e', '#ffb43c', tr[0], 56);
  const lc = '#' + (mline && mline.color ? mline.color.slice(1) : 'd6336c');
  sts.forEach((st, i) => {
    const nm = pair(st.names || { zh: st.name, en: st.name, ja: st.name });
    rows[st.id] = { name: NROW_GEN + 2 * i, xfer: NROW_GEN + 2 * i + 1 };
    row(rows[st.id].name, '#0d57a0', '#ffffff', nm[0], 78, nm[1] || '', 34, lc);
    const lrt = (st.lineIds || []).map((id) => ctx.plan.transit.lines.find((l) => l.id === id)).filter((l) => l && l.mode === 'lrt');
    const lt = bi('轻轨换乘', 'LRT Transfer', 'LRT 乗換');
    if (lrt.length) { const ln = pair(lrt[0].names || { zh: lrt[0].name, en: lrt[0].name, ja: lrt[0].name }); row(rows[st.id].xfer, lrt[0].color, '#ffffff', lt[0], 74, ln[0], 40); }
    else row(rows[st.id].xfer, '#22903f', '#ffffff', lt[0], 74);
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  mats.mstnsign = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5 });
  ctx.onTimeChange((c) => { mats.mstnsign.emissiveIntensity = 0.55 + 0.35 * (c.nightFactor || 0); });
  rows.NR = NR;
  return rows;
}

// ------------------------------------------------------------------ entrance layout (local frame)
export function layoutEntrances(st, F, skip = null) {
  const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  const toLocal = (x, z) => (F.axis === 'x' ? [x - F.cx, z - F.cz] : [z - F.cz, F.cx - x]);
  const faceLocal = (f) => { const [fx, fz] = FACE[f] || [0, 1]; return F.axis === 'x' ? [fx, fz] : [fz, -fx]; };
  const clusters = new Map(), trenches = [];
  for (const e of st.entrances || []) {
    if (skip && skip.has(e.id)) continue;            // served by a building lobby + basement link instead (undergroundLayout.js)
    const [u, v] = toLocal(e.x, e.z), [fu, fv] = faceLocal(e.facing);
    const side = v < 0 ? -1 : 1;
    if (Math.abs(fv) >= Math.abs(fu)) {     // door on the arterial sidewalk edge: stair trench along the tunnel axis
      const k = side + ':' + (u < 0 ? -1 : 1);
      let c = clusters.get(k); if (!c) clusters.set(k, c = { side, sg: u < 0 ? -1 : 1, ext: 0, kiosk: e.kind !== 'lobby' });
      c.ext = Math.max(c.ext, Math.abs(u)); (c.eids || (c.eids = [])).push(e.id);
    } else {                                // door on a side street: stair trench along that street's sidewalk, entering the concourse side wall
      const u0 = fu > 0 ? u + 0.6 : u - 0.6 - TR_W;
      trenches.push({ type: 'B', side, u0, u1: u0 + TR_W, vTop: side * 27.4, vBot: side * 16.0, id: e.id, eids: [e.id] });
    }
  }
  for (const c of clusters.values()) {
    let top, dir;
    if (c.kiosk) { top = c.sg * (c.ext + 4.5); dir = c.sg; } else { top = c.sg * (c.ext + 1.5); dir = -c.sg; }
    if (Math.abs(top + dir * TR_RUN) > HL - 0.6) dir = -dir;             // keep the stair inside the concourse
    top = Math.max(-HL + 0.6 + (dir < 0 ? 0 : 0), Math.min(HL - 0.6, top));
    const lo = Math.min(top, top + dir * TR_RUN), hi = Math.max(top, top + dir * TR_RUN);
    trenches.push({ type: 'A', side: c.side, top, dir, u0: lo, u1: hi, v0: c.side > 0 ? ROAD_HW : -CW, v1: c.side > 0 ? CW : -ROAD_HW, eids: c.eids });
  }
  return trenches;
}

/** world-space ground footprints (x0,x1,z0,z1) of the street stair trenches (+ canopies, + 1.5 m of approach at the open top end) of every
 *  city-rollout hollow metro station. Pure plan data (no build needed): street props must keep out of these (+ their own margin). */
function metroTrenchRects(plan, skip = null) {
  const out = [];
  for (const st of hollowMetroStations(plan)) {
    const F = metroFrame(plan, st);
    const W = (u0, u1, v0, v1) => (F.axis === 'x'
      ? { x0: F.cx + u0, x1: F.cx + u1, z0: F.cz + v0, z1: F.cz + v1, id: st.id }
      : { x0: F.cx - v1, x1: F.cx - v0, z0: F.cz + u0, z1: F.cz + u1, id: st.id });
    for (const t of layoutEntrances(st, F, skip)) {
      if (t.type === 'A') {
        out.push({ ...W(t.u0 - 1.5, t.u1 + 1.5, t.side > 0 ? ROAD_HW : -CW - 0.4, t.side > 0 ? CW + 0.4 : -ROAD_HW), eids: t.eids });
      } else {
        const a = t.side > 0 ? t.vBot : t.vTop, b = t.side > 0 ? t.vTop : t.vBot;   // a < b
        out.push({ ...W(t.u0 - 0.3, t.u1 + 0.3, t.side > 0 ? a - 0.3 : a - 1.5, t.side > 0 ? b + 1.5 : b + 0.3), eids: t.eids });
      }
    }
  }
  return out;
}
/** + the exit trenches of the underground commercial streets (src/hollow/city/undergroundLayout.js): street props / LRT piers / kiosks keep out too */
export function metroEntranceRects(plan) {
  let L = null;
  try { L = metroStreetLayout(plan); } catch (e) { console.warn('[metro] underground street layout', e); }
  // entrances served by an office lobby + basement link have no sidewalk trench any more; the lobby door lanes are kept clear instead
  return [...metroTrenchRects(plan, L && L.routedEntrances), ...(L ? L.exitRects : []), ...(L ? L.doorRects : [])];
}
/** underground street layout (cached per plan; routed against the full trench set, then those trenches that a lobby replaces are dropped) */
export const metroStreetLayout = (plan) => undergroundLayout(plan, metroTrenchRects(plan));
/** entrance ids whose sidewalk trench is replaced by a building lobby route (never S4: its trenches are hand-built) */
export const routedEntranceIds = (plan) => metroStreetLayout(plan).routedEntrances;

// ------------------------------------------------------------------ signs
const ROWS = (S) => S.rows.NR;
function signQuad(L, S, face, c, a0, a1, y0, y1, row) {
  const NR = ROWS(S), v0 = 1 - (row + 1) / NR + 0.002, v1 = 1 - row / NR - 0.002, uv = [[0.003, v0], [0.997, v0], [0.997, v1], [0.003, v1]];
  let v, n;
  if (face === '+v') { v = [[a0, y0, c], [a1, y0, c], [a1, y1, c], [a0, y1, c]]; n = [0, 0, 1]; }
  else if (face === '-v') { v = [[a1, y0, c], [a0, y0, c], [a0, y1, c], [a1, y1, c]]; n = [0, 0, -1]; }
  else if (face === '+u') { v = [[c, y0, a1], [c, y0, a0], [c, y1, a0], [c, y1, a1]]; n = [1, 0, 0]; }
  else { v = [[c, y0, a0], [c, y0, a1], [c, y1, a1], [c, y1, a0]]; n = [-1, 0, 0]; }
  L.quad('mstnsign', v, n, 0xffffff, uv);
}
/** sign board: run 'u' = runs along the tunnel (faces +-v) at v=c; run 'v' = runs across (faces +-u) at u=c. faces: 'both' | '+' | '-' */
function board(L, S, run, c, a0, a1, y0, y1, row, faces = 'both') {
  if (run === 'u') {
    L.box('metal', a0, y0, c - 0.05, a1, y1, c + 0.05, { color: C.dark });
    if (faces !== '-') signQuad(L, S, '+v', c + 0.06, a0, a1, y0, y1, row);
    if (faces !== '+') signQuad(L, S, '-v', c - 0.06, a0, a1, y0, y1, row);
  } else {
    L.box('metal', c - 0.05, y0, a0, c + 0.05, y1, a1, { color: C.dark });
    if (faces !== '-') signQuad(L, S, '+u', c + 0.06, a0, a1, y0, y1, row);
    if (faces !== '+') signQuad(L, S, '-u', c - 0.06, a0, a1, y0, y1, row);
  }
}

// ------------------------------------------------------------------ shell
function buildShell(api, S) {
  const L = S.L, lc = S.lc;
  const solid = (mat, u0, u1, v0, v1, y0, y1, color, role = 'wall', o = {}) => { L.box(mat, u0, y0, v0, u1, y1, v1, { color, ...o }); if (role) L.col(u0, u1, v0, v1, y0, y1, role); };
  const vis = (mat, u0, u1, v0, v1, y0, y1, color, o = {}) => L.box(mat, u0, y0, v0, u1, y1, v1, { color, ...o });
  const A = S.trenches.filter((t) => t.type === 'A'), B = S.trenches.filter((t) => t.type === 'B');

  /** one flight of stairs. ax 'u'|'v', dir = descent direction (+1/-1), a0 = top edge coordinate, w0..w1 across, yTop/yBot, n steps */
  function flight(ax, dir, a0, w0, w1, yTop, yBot, n, mat, tread, riser, base) {
    const R = (yTop - yBot) / n;
    const skip = 'd' + (ax === 'u' ? 'ns' : 'ew') + (ax === 'u' ? (dir < 0 ? 'e' : 'w') : (dir < 0 ? 's' : 'n'));
    for (let k = 1; k <= n; k++) {
      const p0 = a0 + dir * (k - 1) * T, p1 = a0 + dir * k * T, lo = Math.min(p0, p1), hi = Math.max(p0, p1), y = yTop - k * R;
      const r = ax === 'u' ? [lo, hi, w0, w1] : [w0, w1, lo, hi];
      L.box(mat, r[0], y - R, r[2], r[1], y, r[3], { color: riser, top: tread, skip });
      L.col(r[0], r[1], r[2], r[3], base, y, 'stair');
    }
  }

  // ================================================================= concourse (-6)
  const stW = { x0: -SU - SN * T, x1: -SU, z0: -1.8, z1: 1.8 }, stE = { x0: SU, x1: SU + SN * T, z0: -1.8, z1: 1.8 };
  for (const r of subRects({ x0: -HL, x1: HL, z0: -CW, z1: CW }, [stW, stE]))
    solid('mstn', r.x0, r.x1, r.z0, r.z1, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
  // roof slabs at street height (road RD / sidewalk SW); only the ceiling underside is drawn. Entrance trenches are cut out.
  const cut = A.map((t) => ({ x0: t.u0, x1: t.u1, z0: t.v0, z1: t.v1 }));
  for (const [v0, v1, top] of [[-CW, -ROAD_HW, SW], [-ROAD_HW, ROAD_HW, RD], [ROAD_HW, CW, SW]])
    for (const r of subRects({ x0: -HL, x1: HL, z0: v0, z1: v1 }, cut))
      solid('mstn', r.x0, r.x1, r.z0, r.z1, YCL, top, C.ceil, 'floor', { skip: 'unsew' });
  // side walls (top flush with the sidewalk); openings where a side-street trench enters, 1.1 m parapet beside an along-axis trench
  const WLo = YSL - 0.01;
  for (const sg of [-1, 1]) {
    const v0 = sg > 0 ? CW : -CW - 0.4, v1 = sg > 0 ? CW + 0.4 : -CW;
    const so = S.open.sides.filter((q) => q.sg === sg);          // underground-street side openings (a z-leg leaves the concourse here)
    const ops = B.filter((t) => t.side === sg).map((t) => [t.u0 + 0.2, t.u1 - 0.2]).concat(so.map((q) => [q.u0, q.u1])).sort((a, b) => a[0] - b[0]);
    for (const q of so) solid('mstn', q.u0, q.u1, sg > 0 ? CW : -CW - 0.4, sg > 0 ? CW + 0.4 : -CW, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
    let cur = -HL - 0.4;
    for (const [a, b] of ops) {
      if (a > cur) solid('mstn', cur, a, v0, v1, WLo, SW, C.wall, 'wall', { skip: 'u' });
      solid('mstn', a, b, v0, v1, -2.4, SW, C.wall, 'wall', { skip: 'u' });                 // lintel over the opening
      cur = b;
    }
    if (cur < HL + 0.4) solid('mstn', cur, HL + 0.4, v0, v1, WLo, SW, C.wall, 'wall', { skip: 'u' });
    for (const t of A.filter((q) => q.side === sg)) solid('mstn', t.u0, t.u1, v0, v1, SW, 1.1, C.wall);
  }
  // end walls with a 12 m opening to the commercial-street stubs
  for (const [ua, ub] of [[-HL - 0.4, -HL], [HL, HL + 0.4]]) {
    solid('mstn', ua, ub, -CW - 0.4, -ROAD_HW, WLo, SW, C.wall, 'wall', { skip: 'u' });
    solid('mstn', ua, ub, -ROAD_HW, -6, WLo, RD, C.wall, 'wall', { skip: 'u' });
    solid('mstn', ua, ub, 6, ROAD_HW, WLo, RD, C.wall, 'wall', { skip: 'u' });
    solid('mstn', ua, ub, ROAD_HW, CW + 0.4, WLo, SW, C.wall, 'wall', { skip: 'u' });
    solid('mstn', ua, ub, -6, 6, -2.4, RD, C.wall, 'wall', { skip: 'u' });
    solid('mstn', ua, ub, -6, 6, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
  }
  // commercial street stubs (same axis / level / height as the plan's commercial street; the long street continues beyond the end walls)
  for (const sg of [-1, 1]) {
    const ua = sg < 0 ? -HL - 16.4 : HL + 0.4, ub = sg < 0 ? -HL - 0.4 : HL + 16.4;
    solid('mstn', ua, ub, -6.4, 6.4, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
    solid('mstn', ua, ub, -6.4, 6.4, YCL, RD, C.ceil, 'floor', { skip: 'unsew' });
    solid('mstn', ua, ub, -6.4, -6, YSL, RD, C.wall, 'wall', { skip: 'u' }); solid('mstn', ua, ub, 6, 6.4, YSL, RD, C.wall, 'wall', { skip: 'u' });
    const ex = sg < 0 ? ua - 0.4 : ub;
    if (!(sg < 0 ? S.open.w : S.open.e)) solid('mstn', ex, ex + 0.4, -6.4, 6.4, YSL, RD, C.wall, 'wall', { skip: 'u' });   // open where an underground street continues
    L.hole(ua - 0.4, ub + 0.4, -6.4, 6.4);
  }
  // whole concourse footprint is a terrain hole (the roof slabs above are the walkable street; walls tops flush with the sidewalk)
  L.hole(-HL - 0.4, HL + 0.4, -CW - 0.4, CW + 0.4);

  // ================================================================= platform (-12) hall structure
  solid('mstn', -HL - 0.4, HL + 0.4, -9.4, -9, YT, YSL, C.wall); solid('mstn', -HL - 0.4, HL + 0.4, 9, 9.4, YT, YSL, C.wall);
  for (const [ua, ub] of [[-HL - 0.4, -HL], [HL, HL + 0.4]]) {              // end walls with two tunnel portals
    solid('mstn', ua, ub, -9.4, -8.2, YT, YSL, C.wall); solid('mstn', ua, ub, -4.6, 4.6, YT, YSL, C.wall); solid('mstn', ua, ub, 8.2, 9.4, YT, YSL, C.wall);
    solid('mstn', ua, ub, -8.2, -4.6, -8.6, YSL, C.wall); solid('mstn', ua, ub, 4.6, 8.2, -8.6, YSL, C.wall);
  }
  solid('mstn', -HL, HL, -5, 5, YT, YP, 0xb9c0c7, 'floor', { top: 0x8e98a3 });  // island platform
  for (const sg of [-1, 1]) L.col(-HL, HL, sg > 0 ? 4.8 : -5, sg > 0 ? 5 : -4.8, YP, -9.7);   // screen-door line (collider only; glass + posts are interior)
  // stairs platform <-> concourse + cheek walls + rims (so nobody drops through the opening)
  flight('u', -1, -SU, -1.6, 1.6, YC, YP, SN, 'mstn', 0xe3e6e9, 0xc2c8ce, YT);
  flight('u', +1, SU, -1.6, 1.6, YC, YP, SN, 'mstn', 0xe3e6e9, 0xc2c8ce, YT);
  for (const s of [stW, stE]) {
    solid('mstn', s.x0, s.x1, -1.8, -1.6, YT, -4.9, C.wall); solid('mstn', s.x0, s.x1, 1.6, 1.8, YT, -4.9, C.wall);
  }
  solid('mstn', stW.x0 - 0.2, stW.x0, -1.8, 1.8, YSL, -4.9, C.wall); solid('mstn', stE.x1, stE.x1 + 0.2, -1.8, 1.8, YSL, -4.9, C.wall);
  // paid zones in front of the stair tops (ticket gates sit on |u| = GATE; interior)
  for (const [ua, ub, uc] of [[-SU, -GATE, -SU - 0.2], [GATE, SU, SU]]) {
    solid('mstn', ua, ub, -6.2, -6, YC, -4.8, C.wall); solid('mstn', ua, ub, 6, 6.2, YC, -4.8, C.wall);
    solid('mstn', uc, uc + 0.2, -6, -1.8, YC, -4.8, C.wall); solid('mstn', uc, uc + 0.2, 1.8, 6, YC, -4.8, C.wall);
  }

  // ================================================================= entrance trenches
  /** glass canopy over a stair mouth: posts on the cheek walls, glass roof at 3.6 m, lit name board on top */
  function canopy(ua, ub, va, vb, along) {
    const y0 = 1.1, y1 = 3.6, g = 0.2;
    const pu = [ua + g / 2, ub - g / 2], pv = [va + g / 2, vb - g / 2];
    for (const u of pu) for (const v of pv) { vis('metal', u - g / 2, u + g / 2, v - g / 2, v + g / 2, y0, y1, 0xe4e8ec); L.col(u - g / 2, u + g / 2, v - g / 2, v + g / 2, y0, y1); }
    vis('metal', ua, ub, va, vb, y1, y1 + 0.14, 0xe4e8ec);
    vis('glass', ua + 0.1, ub - 0.1, va + 0.1, vb - 0.1, y1 + 0.14, y1 + 0.2, 0xffffff);
    if (along === 'u') {      // trench along the tunnel axis: lit panel + board across the strip at both faces
      vis('lamp', ua + 0.5, ub - 0.5, (va + vb) / 2 - 0.2, (va + vb) / 2 + 0.2, y1 - 0.02, y1, 0xf4f8ff, { skip: 'u' });
      board(L, S, 'v', ua + 0.25, va + 0.1, vb - 0.1, y1 + 0.5, y1 + 0.5 + (vb - va - 0.2) / 4, S.rows[S.id].name, '-');
      board(L, S, 'v', ub - 0.25, va + 0.1, vb - 0.1, y1 + 0.5, y1 + 0.5 + (vb - va - 0.2) / 4, S.rows[S.id].name, '+');
    } else {
      vis('lamp', (ua + ub) / 2 - 0.2, (ua + ub) / 2 + 0.2, va + 0.5, vb - 0.5, y1 - 0.02, y1, 0xf4f8ff, { skip: 'u' });
      board(L, S, 'u', va + 0.25, ua + 0.1, ub - 0.1, y1 + 0.5, y1 + 0.5 + (ub - ua - 0.2) / 4, S.rows[S.id].name, '-');
      board(L, S, 'u', vb - 0.25, ua + 0.1, ub - 0.1, y1 + 0.5, y1 + 0.5 + (ub - ua - 0.2) / 4, S.rows[S.id].name, '+');
    }
  }
  for (const t of A) {
    const sg = t.side, w0 = sg > 0 ? ROAD_HW + 0.2 : -CW, w1 = sg > 0 ? CW : -ROAD_HW - 0.2;
    flight('u', t.dir, t.top, w0, w1, SW, YC, TR_N, 'mstn', 0xe3e6e9, 0xc2c8ce, YSL);
    solid('mstn', t.u0, t.u1, sg > 0 ? ROAD_HW : -ROAD_HW - 0.2, sg > 0 ? ROAD_HW + 0.2 : -ROAD_HW, YSL, 1.1, C.wall);   // road-side cheek wall
    canopy(t.u0, t.u1, sg > 0 ? ROAD_HW : -CW - 0.4, sg > 0 ? CW + 0.4 : -ROAD_HW, 'u');
    // railing across the foot of the stair so nobody walks off the street slab into the trench (the top end stays open)
    const fb = t.dir > 0 ? t.u1 : t.u0;
    solid('mstn', t.dir > 0 ? fb - 0.2 : fb, t.dir > 0 ? fb : fb + 0.2, sg > 0 ? ROAD_HW : -CW - 0.4, sg > 0 ? CW + 0.4 : -ROAD_HW, SW, 1.1, C.wall);
  }
  for (const t of B) {
    const sg = t.side, a = sg > 0 ? t.vBot : t.vTop, b = sg > 0 ? t.vTop : t.vBot;     // a < b
    flight('v', -sg, t.vTop, t.u0 + 0.2, t.u1 - 0.2, SW, YC, TR_N, 'mstn', 0xe3e6e9, 0xc2c8ce, YSL);
    solid('mstn', t.u0, t.u0 + 0.2, a + 0.0, b, YSL, 1.1, C.wall); solid('mstn', t.u1 - 0.2, t.u1, a + 0.0, b, YSL, 1.1, C.wall);
    // floor under the wall opening (concourse floor continues through the side wall to the stair foot)
    solid('mstn', t.u0 + 0.2, t.u1 - 0.2, sg > 0 ? CW : -CW - 0.4, sg > 0 ? CW + 0.4 : -CW, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
    solid('mstn', t.u0 + 0.2, t.u1 - 0.2, sg > 0 ? CW + 0.4 : t.vBot, sg > 0 ? t.vBot : -CW - 0.4, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
    L.hole(t.u0, t.u1, sg > 0 ? CW : a, sg > 0 ? b : -CW);
    canopy(t.u0, t.u1, sg > 0 ? a + 2.6 : a - 0.3, sg > 0 ? b + 0.3 : b - 2.6, 'v');
  }
  void lc;
}

// ------------------------------------------------------------------ interior (streamed)
function* buildInterior(api, S, trains) {
  const L = S.L, lc = S.lc, st = S.st;
  const r = mulberry32((0x5eed4 ^ 0x9e3779b9) + st.x * 31 + st.z * 17);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const prop = (u0, u1, v0, v1, y0, y1) => L.col(u0, u1, v0, v1, y0, y1, 'prop');
  const Sx = (u0, u1, v0, v1, y0, y1, color, o = {}) => L.box('mstn', u0, y0, v0, u1, y1, v1, { color, ...o });
  const P = (u0, u1, v0, v1, y0, y1, color, o = {}) => { Sx(u0, u1, v0, v1, y0, y1, color, o); prop(u0, u1, v0, v1, y0, y1); };
  const lamp = (u0, u1, v0, v1, y0, y1, c = 0xf2f8ff, o = { skip: 'u' }) => L.box('lamp', u0, y0, v0, u1, y1, v1, { color: c, ...o });
  const GOODS = [0xd9534f, 0x4f8fd9, 0xe3b341, 0x56b06e, 0xb06ac9, 0xe07a3c, 0xf2f2f2, 0x3fb7b0, 0xe86a92, 0x8bc34a];
  const A = S.trenches.filter((t) => t.type === 'A'), B = S.trenches.filter((t) => t.type === 'B');
  const rows = S.rows[S.id];

  // ---- concourse ceiling light panels + floor guide stripes
  for (let u = -HL + 4; u < HL - 2; u += 6) for (const v of [-11, -4, 4, 11]) {
    if (Math.abs(v) > 9 && A.some((t) => t.side * v > 0 && u + 1.4 > t.u0 && u - 1.4 < t.u1)) continue;
    lamp(u - 1.4, u + 1.4, v - 0.4, v + 0.4, YCL - 0.05, YCL);
  }
  for (const v of [-6.8, 6.8]) Sx(-HL, HL, v - 0.15, v + 0.15, YC + 0.002, YC + 0.006, lc, { skip: 'dnsew' });
  for (let u = -HL + 2; u < HL - 4; u += 8) Sx(u, u + 4, -0.5, 0.5, YC + 0.002, YC + 0.006, 0xaeb9c4, { skip: 'dnsew' });
  for (const sg of [-1, 1]) {                                                   // stub ceilings
    const ua = sg < 0 ? -HL - 16 : HL + 0.4;
    for (let u = ua + 3; u < ua + 13; u += 5) lamp(u - 1.2, u + 1.2, -0.4, 0.4, YCL - 0.05, YCL);
    Sx(ua, ua + 16, -6, -5.6, YC, YC + 1.0, 0xc9b896, { skip: 'dnsew' });
  }
  yield;
  // ---- structural columns in two rows (clear of the stair openings and the stair feet)
  for (let u = -HL + 9; u < HL - 3; u += 10) for (const v of [-8.5, 8.5]) {
    P(u - 0.45, u + 0.45, v - 0.45, v + 0.45, YC, YCL, 0xe8ecef);
    Sx(u - 0.5, u + 0.5, v - 0.5, v + 0.5, YC + 1.1, YC + 1.3, lc, { skip: 'ud' });
  }
  // ---- ticket machines (placeholders) between the gate lines
  for (const v of [-7.4, 7.4]) for (const u of [-4.4, -1.9, 1.9, 4.4]) {
    P(u - 0.5, u + 0.5, v - 0.35, v + 0.35, YC, YC + 1.65, 0x5c6872);
    { const vi = v - Math.sign(v) * 0.35, vo = vi + Math.sign(v) * -0.03; L.box('lamp', u - 0.35, YC + 1.0, Math.min(vi, vo), u + 0.35, YC + 1.45, Math.max(vi, vo), { color: 0x6ec8ff, skip: 'dnsew' }); }
    Sx(u - 0.5, u + 0.5, v - 0.35, v + 0.35, YC + 1.65, YC + 1.7, lc, { skip: 'd' });
  }
  // ---- ticket gates: two lines in front of the stair tops, 1.5 m walkable gaps between machines
  for (const gu of [-GATE, GATE]) for (let j = 0; j < 7; j++) {
    const v = -5.1 + j * 1.7;
    P(gu - 0.7, gu + 0.7, v - 0.1, v + 0.1, YC, YC + 1.05, 0xcdd3d8);
    Sx(gu - 0.7, gu + 0.7, v - 0.13, v + 0.13, YC + 1.05, YC + 1.12, 0x2f3338);
    L.box('lamp', gu - 0.2, YC + 1.12, v - 0.1, gu + 0.2, YC + 1.14, v + 0.1, { color: j % 2 ? 0x56e08a : 0x6ec8ff, skip: 'd' });
  }
  yield;
  // ---- shops along both side walls in the free intervals (fascia from the shared shop-sign atlas)
  let shopN = 0;
  for (const sg of [-1, 1]) {
    const busy = A.filter((t) => t.side === sg).map((t) => [t.u0 - 2, t.u1 + 2]).concat(B.filter((t) => t.side === sg).map((t) => [t.u0 - 5, t.u1 + 5]), S.open.sides.filter((q) => q.sg === sg).map((q) => [q.u0 - 2, q.u1 + 2]));
    for (let x0 = -HL + 3; x0 + 7.4 < HL - 1; x0 += 8) {
      const x1 = x0 + 7.4, zc = (x0 + x1) / 2;
      if (busy.some(([a, b]) => x1 > a && x0 < b)) continue;
      if ((x0 + HL) % 16 > 8.5 && shopN % 3 === 2) { shopN++; continue; }     // a few gaps = side passages
      shopN++;
      const wallV = sg * CW, fv = (z) => wallV - sg * z;                       // distance from the wall -> v
      const cell = 1 + ((shopN * 5 + 3) % 15);
      Sx(x0, x1, Math.min(wallV, fv(0.05)), Math.max(wallV, fv(0.05)), YC, -2.0, 0xf6f4ee, { skip: 'udnsew' });
      const ur = api.lib.signRect(cell);
      const vq = fv(0.09);
      const verts = sg < 0 ? [[x0 + 0.2, -3.5, vq], [x1 - 0.2, -3.5, vq], [x1 - 0.2, -2.55, vq], [x0 + 0.2, -2.55, vq]] : [[x1 - 0.2, -3.5, vq], [x0 + 0.2, -3.5, vq], [x0 + 0.2, -2.55, vq], [x1 - 0.2, -2.55, vq]];
      const uvs = sg < 0 ? [[ur[0], ur[1]], [ur[2], ur[1]], [ur[2], ur[3]], [ur[0], ur[3]]] : [[ur[0], ur[1]], [ur[2], ur[1]], [ur[2], ur[3]], [ur[0], ur[3]]];
      L.quad('sign', verts, [0, 0, -sg], 0xffffff, uvs);
      lamp(x0 + 0.2, x1 - 0.2, Math.min(fv(0.1), fv(0.5)), Math.max(fv(0.1), fv(0.5)), -3.55, -3.5, 0xfff2d0, { skip: 'u' });
      const pal = [pick(GOODS), pick(GOODS)];
      const vA = Math.min(wallV, fv(0.55)), vB = Math.max(wallV, fv(0.55));
      P(x0 + 0.3, x1 - 0.3, vA, vB, YC, YC + 2.0, 0xdadfe3);
      for (let lv = 0; lv < 2; lv++) for (let g = x0 + 0.5; g < x1 - 0.8; g += 0.6) {
        const a = fv(0.55), b = fv(0.75), y = YC + 0.5 + lv * 0.8;
        Sx(g, g + 0.38, Math.min(a, b), Math.max(a, b), y, y + 0.35 + r() * 0.15, r() < 0.6 ? pal[lv] : pick(GOODS), { skip: 'd' });
      }
      const ca = fv(2.9), cb = fv(3.6);
      P(zc - 1.6, zc + 1.6, Math.min(ca, cb), Math.max(ca, cb), YC, YC + 1.0, pick([0x6a4a30, 0xcfd3d6, 0x7d848a]));
      Sx(zc - 1.7, zc + 1.7, Math.min(fv(2.85), fv(3.65)), Math.max(fv(2.85), fv(3.65)), YC + 1.0, YC + 1.06, 0x2f3338);
    }
  }
  yield;
  // ---- signage (hanging boards)
  const hang = (run, c, a0, a1, y0, row) => {
    const h = (a1 - a0) / 4, m = (a0 + a1) / 2;
    if (run === 'u') L.box('metal', m - 0.05, y0 + h, c - 0.04, m + 0.05, YCL, c + 0.04, { color: C.dark });
    else L.box('metal', c - 0.04, y0 + h, m - 0.05, c + 0.04, YCL, m + 0.05, { color: C.dark });
    board(L, S, run, c, a0, a1, y0, y0 + h, row, 'both');
  };
  hang('v', -GATE, -4, 4, -3.5, 1); hang('v', GATE, -4, 4, -3.5, 1);                       // platform boards at the gate lines
  for (const t of A) { const uc = (t.u0 + t.u1) / 2; hang('u', t.side * 10.6, uc - 3, uc + 3, -3.2, 0); }   // exit above the stair foot
  for (const t of B) hang('u', t.side * (CW - 1.2), t.u0 - 0.6, t.u1 + 0.6, -3.2, 0);
  const lrt = (st.lineIds || []).some((id) => S.lrtIds.has(id));
  if (lrt) { hang('v', -22.5, -8, -2, -3.5, rows.xfer); hang('v', 22.5, 2, 8, -3.5, rows.xfer); }
  hang('v', -HL + 1.2, -6, 6, -3.0, 2); hang('v', HL - 1.2, -6, 6, -3.0, 2);
  if (!S.open.w) board(L, S, 'v', -HL - 15.9, -5.6, 5.6, -4.9, -4.9 + 11.2 / 4, 2, '+');
  if (!S.open.e) board(L, S, 'v', HL + 15.9, -5.6, 5.6, -4.9, -4.9 + 11.2 / 4, 2, '-');
  yield;
  // ---- platform fittings
  for (let u = -HL + 4; u < HL - 2; u += 6) for (const v of [-2.5, 2.5, -7, 7]) lamp(u - 1.4, u + 1.4, v - 0.35, v + 0.35, YSL - 0.05, YSL);
  for (let u = -HL + 8; u < HL - 4; u += 8) for (const v of [-3.4, 3.4]) {
    P(u - 0.3, u + 0.3, v - 0.3, v + 0.3, YP, YSL, 0xe8ecef);
    Sx(u - 0.34, u + 0.34, v - 0.34, v + 0.34, YP + 1.3, YP + 1.5, lc, { skip: 'ud' });
  }
  for (const [ua, ub] of [[-7, -1], [1, 7]]) for (const v of [-2.2, 2.2]) {                // benches
    P(ua, ub, v - 0.3, v + 0.3, YP, YP + 0.45, 0x8a6a46); Sx(ua, ub, v - 0.3, v - 0.25, YP + 0.45, YP + 0.95, 0x8a6a46, { skip: 'dnsew' });
  }
  for (let u = -34; u <= 34; u += 17) { if (Math.abs(u) > SU - 2 && Math.abs(u) < SU + SN * T + 2) continue; L.box('metal', u - 0.04, YSL - 1.4, -0.04, u + 0.04, YSL - 0.1, 0.04, { color: C.dark }); board(L, S, 'v', u, -1.6, 1.6, YSL - 1.4, YSL - 0.6, 3); }
  // screen doors: glass panels with posts every 3.5 m (solid collider line is in the shell)
  for (const sg of [-1, 1]) {
    const v = sg * 4.9;
    for (let u = -HL + 0.5; u < HL - 3.5; u += 3.5) {
      L.box('glass', u, YP, v - 0.03, u + 3.0, -9.9, v + 0.03, { color: 0xffffff });
      Sx(u + 3.0, u + 3.5, v - 0.07, v + 0.07, YP, -9.75, 0xdfe3e6);
    }
    Sx(-HL, HL, v - 0.07, v + 0.07, -9.9, -9.75, lc, { skip: 'dnsew' });
    Sx(-HL, HL, sg * 4.5 - 0.22, sg * 4.5 + 0.22, YP + 0.002, YP + 0.012, C.yellow, { skip: 'dnsew' });
    // track bed, rails, sleepers, wall tiles
    const tv = sg * 6.4;
    L.box('mstn', -HL - 0.4, YT, tv - 2.0, HL + 0.4, YT + 0.02, tv + 2.0, { color: 0x4b4e53, skip: 'dnsew' });
    for (const rs of [-0.72, 0.72]) L.box('metal', -HL - 0.4, YT + 0.02, tv + rs - 0.04, HL + 0.4, YT + 0.16, tv + rs + 0.04, { color: 0xb8bcc2 });
    for (let u = -HL + 2; u < HL; u += 3) L.box('mstn', u, YT + 0.02, tv - 1.1, u + 0.2, YT + 0.08, tv + 1.1, { color: 0x6b5f50, skip: 'd' });
    { const sk = 'udew' + (sg < 0 ? 'n' : 's'); L.box('mstn', -HL, YT, Math.min(sg * 9 - sg * 0.02, sg * 9 - sg * 0.03), HL, YT + 4.3, Math.max(sg * 9 - sg * 0.02, sg * 9 - sg * 0.03), { color: 0xe4eaee, skip: sk });
      L.box('mstn', -HL, YT + 2.2, Math.min(sg * 9 - sg * 0.03, sg * 9 - sg * 0.05), HL, YT + 2.8, Math.max(sg * 9 - sg * 0.03, sg * 9 - sg * 0.05), { color: lc, skip: sk }); }
  }
  yield;
  // ---- tunnel stubs behind the portals (dark), where the trains arrive from / leave to
  for (const sg of [-1, 1]) for (const ex of [-1, 1]) {
    const tv = sg * 6.4, ua = ex < 0 ? -HL - 0.4 - 46 : HL + 0.4, ub = ex < 0 ? -HL - 0.4 : HL + 0.4 + 46, dk = 0x1f2228;
    Sx(ua, ub, tv - 2.4, tv + 2.4, YT, YT + 0.03, dk, { skip: 'dnsew' });
    Sx(ua, ub, tv - 2.4, tv + 2.4, YT + 4.3, YT + 4.33, 0x2b2f36, { skip: 'unsew' });
    Sx(ua, ub, tv - 2.4, tv - 2.37, YT, YT + 4.3, 0x2b2f36, { skip: 'udewn' }); Sx(ua, ub, tv + 2.37, tv + 2.4, YT, YT + 4.3, 0x2b2f36, { skip: 'udews' });
    Sx(ex < 0 ? ua : ub - 0.03, ex < 0 ? ua + 0.03 : ub, tv - 2.4, tv + 2.4, YT, YT + 4.3, 0x14171b, { skip: ex < 0 ? 'udnsw' : 'udnse' });   // dark cap at the far end
    for (let u = ua + 8; u < ub - 4; u += 12) lamp(u - 0.5, u + 0.5, tv - 0.2, tv + 0.2, YT + 4.2, YT + 4.3, 0xcfe4ff);
  }
  // ---- trains: one per track, animated by the update registered in buildCityMetroStations
  const tb = new MeshBuf(), hl = 9, hw = 1.4, pitch = 18.4;
  for (let c = -1; c <= 1; c++) {
    const x = c * pitch;
    tb.box('mstn', x - hl, 0.5, -hw, x + hl, 3.6, hw, { color: 0xdfe6ea, top: 0xc9d0d6 });
    tb.box('mstn', x - hl - 0.02, 1.6, -hw - 0.02, x + hl + 0.02, 2.0, hw + 0.02, { color: lc, skip: 'ud' });
    tb.box('mstn', x - hl + 0.4, 2.2, -hw - 0.03, x + hl - 0.4, 3.1, hw + 0.03, { color: 0x1f3a52, skip: 'ud' });
    tb.box('mstn', x - hl, 0.0, -hw + 0.3, x + hl, 0.5, hw - 0.3, { color: 0x2c2e32 });
    tb.box('mstn', x - 0.9, 0.5, -hw - 0.04, x + 0.9, 3.1, hw + 0.04, { color: 0xc9d0d6, skip: 'ud' });   // door leaves
  }
  tb.box('mstn', -pitch - hl - 0.05, 2.0, -0.9, -pitch - hl, 3.0, 0.9, { color: 0x14202a, skip: 'dn' });
  tb.box('mstn', pitch + hl, 2.0, -0.9, pitch + hl + 0.05, 3.0, 0.9, { color: 0x14202a, skip: 'dn' });
  const m1 = tb.flush(api.THREE, api.group, api.lib, { cast: false })[0];
  const m2 = new api.THREE.Mesh(m1.geometry, m1.material); m2.castShadow = false; api.group.add(m2);
  for (const m of [m1, m2]) { m.matrixAutoUpdate = true; m.frustumCulled = false; }
  trains.meshes = [m1, m2];
  trains.place();
}

// ------------------------------------------------------------------ registration
export function buildCityMetroStations(ctx, H) {
  const plan = ctx.plan, tr = plan.transit; if (!tr) return;
  const sts = hollowMetroStations(plan); if (!sts.length) return;
  const mline = (tr.lines || []).find((l) => l.mode === 'metro');
  const rows = ensureMats(ctx, H, sts, mline);
  const lrtIds = new Set((tr.lines || []).filter((l) => l.mode === 'lrt').map((l) => l.id));
  const CYC = 44;
  const prof = (p, dir) => {   // offset from the stopping point (m), signed along the travel direction
    if (p < 9) { const u = 1 - p / 9; return -dir * 78 * u * u; }
    if (p < 32) return 0;
    const u = (p - 32) / 12; return dir * 78 * u * u;
  };
  for (const st of sts) {
    const F = metroFrame(plan, st);
    const line = F.line || mline;
    const lc = line ? parseInt(line.color.slice(1), 16) : 0xd6336c;
    const trenches = layoutEntrances(st, F, routedEntranceIds(plan));
    const S = { st, F, lc, rows, id: st.id, trenches, lrtIds, L: null, open: { w: false, e: false, sides: [] } };
    { const ul = metroStreetLayout(plan).byId.get(st.id); if (ul && F.axis === 'x') S.open = { w: ul.ends.w, e: ul.ends.e, sides: ul.sides.map((q) => ({ sg: q.sg, u0: q.x0 - F.cx, u1: q.x1 - F.cx })) }; }
    const ext = { u: HL + METRO_CONC.STUB + 46 + 1, v: 36 };
    const corners = [[-ext.u, -ext.v], [ext.u, ext.v]].map(([u, v]) => (F.axis === 'x' ? [F.cx + u, F.cz + v] : [F.cx - v, F.cz + u]));
    const bounds = { minX: Math.min(corners[0][0], corners[1][0]), maxX: Math.max(corners[0][0], corners[1][0]), minZ: Math.min(corners[0][1], corners[1][1]), maxZ: Math.max(corners[0][1], corners[1][1]), y0: YT, y1: 12 };
    const trains = { meshes: null, t: (st.x * 0.37 + st.z * 0.11) % CYC, place: null };
    const rotY = F.axis === 'z' ? -Math.PI / 2 : 0;
    trains.place = () => {
      const M = trains.meshes; if (!M) return;
      if (ctx.transitRide?.placeStationMetro?.(st.id, M, F)) return;
      const p0 = F.axis === 'x' ? [F.cx + prof(trains.t % CYC, 1), F.cz - 6.4] : [F.cx + 6.4, F.cz + prof(trains.t % CYC, 1)];
      const p1 = F.axis === 'x' ? [F.cx + prof((trains.t + CYC / 2) % CYC, -1), F.cz + 6.4] : [F.cx - 6.4, F.cz + prof((trains.t + CYC / 2) % CYC, -1)];
      M[0].position.set(p0[0], YT + 0.3, p0[1]); M[0].rotation.y = rotY;
      M[1].position.set(p1[0], YT + 0.3, p1[1]); M[1].rotation.y = rotY + Math.PI;
    };
    H.register({
      id: 'metro:' + st.id, kind: 'metroStation', stationIds: [st.id], meta: { stationId: st.id, concourseY: YC, platformY: YP, axis: F.axis, entrances: trenches.length },
      bounds, streamRadius: 110, disposeRadius: 150,
      buildShell: (api) => { S.L = makeFrame(api, F); buildShell(api, S); },
      buildInterior: (api) => { const Sl = { ...S, L: makeFrame(api, F) }; return buildInterior(api, Sl, trains); },
    });
    ctx.onUpdate((dt) => {
      trains.t += dt;
      const M = trains.meshes; if (!M || !M[0].parent) return;
      trains.place();
    });
  }
}
