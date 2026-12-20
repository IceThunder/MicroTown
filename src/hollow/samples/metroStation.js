// Sample 2 (HOLLOW.md 3.2): East Central station (S4), the LRT L1 x metro M1 interchange, as ONE seamless hollow complex (no scene cut, no E prompt).
//   street (0)  ->  concourse (-6 m, under the E-W arterial z=0)  ->  platform (-12 m, island, screen doors, trains)
//   + sunken plaza (40 x 24 m, wide stair + 2 escalators) + two stair entrances + a stair/bridge up to the elevated LRT platform (+9.9 m).
// Everything underground lives inside terrain holes; the hole is roofed by 'floor' slabs at road / sidewalk height so the street above
// stays walkable.  Structure (floors, walls, stairs, canopies, signs) = shell (long-lived, merged); furniture, shops, gates, lights,
// signs inside, benches, columns and the trains = interior (streamed).
import { MeshBuf } from '../meshbuf.js';
import { mulberry32 } from '../../core/rng.js';
import { cjkFont, bi } from '../../core/i18n.js';
import { HOLLOW_STATION_ID as SID, HOLLOW_PLAZA as PZ } from './metroStationInfo.js';
import { metroStreetLayout } from '../city/metro.js';
import { patchInterior } from '../materials.js';

const YC = -6, YP = -12, YT = -12.9, YCL = -1.5, YSL = -6.5;       // concourse floor, platform top, track bed, concourse ceiling, slab underside
const CX0 = 436, CX1 = 524, CZ0 = -15.4, CZ1 = 15.4;                // concourse inner rect (under the arterial + both sidewalks)
const T = 0.3, ROWS = 6;
const RD = 0.06, SW = 0.18;                                          // road / sidewalk surface heights
const XM = (CX0 + CX1) / 2;                                          // 480
// stairs between concourse and platform (west one descends west, east one east); paid zones with ticket gates in front
const SW_TOP = 469.5, SE_TOP = 490.5, SN = 36;
const GATE_W = 473, GATE_E = 487;
// street stairs
const EE = { x0: 512.6, x1: 524, z0: -15.4, z1: -11.6 };           // north-east entrance (trench on the north sidewalk, descends west)
const E1 = { x0: 464.6, x1: 468.4, z0: 15.8, z1: 27.4 };           // south-west entrance (trench on the west sidewalk, descends north)
// plaza east stair: top at x=464 (west sidewalk), descends west; wide stair + two escalators
const PL_TOP = 464, PL_N = 38;
const ST_WIDE = [-38.4, -25.8], ST_ESC1 = [-25.4, -23.9], ST_ESC2 = [-23.6, -22.1];
// LRT access: stair on the west sidewalk, deck to the west LRT platform
const LRT_Y = 9.9, LS_X0 = 466.6, LS_X1 = 468.6, LS_TOP_Z = -24.8, LS_N = 52, LS_T = 0.28;   // 52 risers of 0.187 m, 0.28 m treads (stops short of the shop door at (464,-42.5))
const PLAT_X0 = 472.4, PLAT_X1 = 476.4, PLAT_Z0 = -24.95, PLAT_Z1 = 27.05;

const C = { wall: 0xd9dfe4, floor: 0xcfd4d9, floorTop: 0x9aa3ad, ceil: 0xf6f8fa, band: 0x2a7fc0, dark: 0x30343a, stone: 0xcfc9ba, stone2: 0xb9b3a4, glassFrame: 0xdfe4e8, yellow: 0xe8c628 };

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

// ------------------------------------------------------------------ materials (added to the shared hollow library)
function ensureMats(ctx, H) {
  const { THREE } = ctx, mats = H.lib.mats;
  if (mats.stn) return;
  // underground structure: vertex colour, cool-white emissive (no PointLights), readable day and night
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, emissive: 0xe6f0ff, emissiveIntensity: 0.3 });
  patchInterior(m);
  mats.stn = m;
  // sign atlas: 1024 x (256*ROWS)
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256 * ROWS;
  const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const FONT = (px) => `bold ${px}px ${cjkFont()}`;
  const row = (r, bg, fg, l1, s1, l2, s2, icon) => {
    const y = r * 256;
    g.fillStyle = bg; g.fillRect(0, y, 1024, 256);
    g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(10, y + 10, 1004, 236);
    let cx = 512;
    if (icon) {
      g.fillStyle = '#fff'; g.beginPath(); g.arc(112, y + 128, 78, 0, 6.2832); g.fill();
      g.fillStyle = icon; g.font = FONT(110); g.fillText('M', 112, y + 132);
      cx = 580;
    }
    g.fillStyle = fg;
    const fit = (txt, px) => { g.font = FONT(px); const mw = g.measureText(txt).width, lim = cx === 512 ? 960 : 800; return mw > lim ? Math.floor(px * lim / mw) : px; };
    if (l2) { g.font = FONT(fit(l1, s1)); g.fillText(l1, cx, y + 98); g.font = FONT(fit(l2, s2)); g.fillText(l2, cx, y + 196); }
    else { g.font = FONT(fit(l1, s1)); g.fillText(l1, cx, y + 132); }
  };
  const two = (zh, en, ja) => bi(zh, en, ja);
  const e0 = two('东中央站', 'Higashi-Chuo Station', '東中央駅'), e1 = two('出口', 'EXIT', '出口');
  row(0, '#0d57a0', '#ffffff', e0[0], 128, e0[1], 50, '#d6336c');
  row(1, '#17794a', '#ffffff', e1[1] ? e1[0] + '  ' + e1[1] : e1[0], 120);
  const e2 = two('轻轨换乘', 'LRT Transfer', 'LRT 乗換'), l1 = two('1号线 内环线', 'Line 1 Inner Loop', '1 内環線');
  row(2, '#22903f', '#ffffff', e2[0], 96, l1[0], 46);
  const e3 = two('站台', 'PLATFORM', 'ホーム'), p3 = two('1·2号线站台', 'PLATFORM 1 · 2', '1・2番線');
  row(3, '#0d57a0', '#ffffff', e3[0], 100, p3[0], 48);
  const e4 = two('地下商业街', 'Underground Mall', '地下商業街');
  row(4, '#7a4a1c', '#ffffff', e4[0], 110, e4[1], 46);
  const e5 = two('列车即将进站', 'Train arriving soon', 'まもなく電車が参ります'), p5 = two('下一班 2 分钟', 'Next train 2 min', '次の電車 2分');
  row(5, '#0c0c0e', '#ffb43c', e5[0], 74, p5[0], 56);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  mats.stnsign = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5 });
  ctx.onTimeChange((c) => { mats.stnsign.emissiveIntensity = 0.55 + 0.35 * (c.nightFactor || 0); });
}

function signQuad(api, face, c, a0, a1, y0, y1, row) {
  const v0 = 1 - (row + 1) / ROWS + 0.003, v1 = 1 - row / ROWS - 0.003, uv = [[0.003, v0], [0.997, v0], [0.997, v1], [0.003, v1]];
  let v, n;
  if (face === '+z') { v = [[a0, y0, c], [a1, y0, c], [a1, y1, c], [a0, y1, c]]; n = [0, 0, 1]; }
  else if (face === '-z') { v = [[a1, y0, c], [a0, y0, c], [a0, y1, c], [a1, y1, c]]; n = [0, 0, -1]; }
  else if (face === '+x') { v = [[c, y0, a1], [c, y0, a0], [c, y1, a0], [c, y1, a1]]; n = [1, 0, 0]; }
  else { v = [[c, y0, a0], [c, y0, a1], [c, y1, a1], [c, y1, a0]]; n = [-1, 0, 0]; }
  api.quad('stnsign', v, n, 0xffffff, uv);
}
/** sign board: axis 'x' = board runs along x (faces +-z) at z=c; axis 'z' = runs along z (faces +-x) at x=c. faces: 'both' | '+' | '-' */
function board(api, axis, c, a0, a1, y0, y1, row, faces = 'both') {
  if (axis === 'x') {
    api.box('metal', a0, y0, c - 0.05, a1, y1, c + 0.05, { color: 0x30343a });
    if (faces !== '-') signQuad(api, '+z', c + 0.06, a0, a1, y0, y1, row);
    if (faces !== '+') signQuad(api, '-z', c - 0.06, a0, a1, y0, y1, row);
  } else {
    api.box('metal', c - 0.05, y0, a0, c + 0.05, y1, a1, { color: 0x30343a });
    if (faces !== '-') signQuad(api, '+x', c + 0.06, a0, a1, y0, y1, row);
    if (faces !== '+') signQuad(api, '-x', c - 0.06, a0, a1, y0, y1, row);
  }
}

// ------------------------------------------------------------------ shell
function buildShell(api, info) {
  const col = (x0, x1, z0, z1, y0, y1, role = 'wall') => api.addCollider({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role });
  const solid = (mat, x0, x1, z0, z1, y0, y1, color, role = 'wall', o = {}) => { api.box(mat, x0, y0, z0, x1, y1, z1, { color, ...o }); if (role) col(x0, x1, z0, z1, y0, y1, role); };
  const vis = (mat, x0, x1, z0, z1, y0, y1, color, o = {}) => api.box(mat, x0, y0, z0, x1, y1, z1, { color, ...o });
  const lc = info.lineColor;

  /** one flight of stairs. ax 'x'|'z', dir = descent direction (+1/-1), a0 = top edge coordinate, w0..w1 across, yTop/yBot, n steps */
  function flight(ax, dir, a0, w0, w1, yTop, yBot, n, mat, tread, riser, base, T = 0.3) {
    const R = (yTop - yBot) / n;
    const skip = 'd' + (ax === 'x' ? 'ns' : 'ew') + (ax === 'x' ? (dir < 0 ? 'e' : 'w') : (dir < 0 ? 's' : 'n'));
    for (let k = 1; k <= n; k++) {
      const p0 = a0 + dir * (k - 1) * T, p1 = a0 + dir * k * T, lo = Math.min(p0, p1), hi = Math.max(p0, p1), y = yTop - k * R;
      const r = ax === 'x' ? [lo, hi, w0, w1] : [w0, w1, lo, hi];
      api.box(mat, r[0], y - R, r[2], r[1], y, r[3], { color: riser, top: tread, skip });
      api.addCollider({ minX: r[0], maxX: r[1], minZ: r[2], maxZ: r[3], y0: base, y1: y, role: 'stair' });
    }
  }

  // ================================================================= concourse (-6)
  const stW = { x0: SW_TOP - SN * T, x1: SW_TOP, z0: -1.8, z1: 1.8 }, stE = { x0: SE_TOP, x1: SE_TOP + SN * T, z0: -1.8, z1: 1.8 };
  for (const r of subRects({ x0: CX0, x1: CX1, z0: CZ0, z1: CZ1 }, [stW, stE]))
    solid('stn', r.x0, r.x1, r.z0, r.z1, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
  // roof slabs at street height (road 0.06 / sidewalk 0.18); only the ceiling underside is drawn
  for (const [z0, z1, top] of [[CZ0, -11, SW], [-11, 11, RD], [11, CZ1, SW]])
    for (const r of subRects({ x0: CX0, x1: CX1, z0, z1 }, [EE]))
      solid('stn', r.x0, r.x1, r.z0, r.z1, YCL, top, C.ceil, 'floor', { skip: 'unsew' });
  // outer walls (top flush with the street; the plaza side is a 1.1 m parapet)
  const wy1 = SW, WLo = YSL - 0.01;
  const NZ0 = -16.2;
  solid('stn', 436, 440, NZ0, CZ0, WLo, 1.1, C.wall);                       // north wall, plaza part (concourse side visible at x>=436)
  solid('stn', 440, 452, NZ0, CZ0, -2.4, 1.1, C.wall);                      // lintel over the 12 m plaza opening
  solid('stn', 452, 464, NZ0, CZ0, WLo, 1.1, C.wall);
  solid('stn', 464, CX1 + 0.4, NZ0, CZ0, WLo, wy1, C.wall);
  {   // south wall with the 3.4 m opening of the SW stair + the 4 m openings of underground-street / office basement corridors (city/undergroundLayout.js)
    const ops = [[464.8, 468.2, true]].concat(((info.ug && info.ug.sides) || []).filter((q) => q.sg > 0).map((q) => [q.x0, q.x1, false])).sort((p, q) => p[0] - q[0]);
    let cur = CX0 - 0.4;
    for (const [a, b, stair] of ops) {
      if (a > cur) solid('stn', cur, a, CZ1, 15.8, WLo, wy1, C.wall);
      solid('stn', a, b, CZ1, 15.8, -2.4, wy1, C.wall);
      if (!stair) solid('stn', a, b, CZ1, 15.8, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });   // floor continues through the wall
      cur = b;
    }
    if (cur < CX1 + 0.4) solid('stn', cur, CX1 + 0.4, CZ1, 15.8, WLo, wy1, C.wall);
  }
  for (const [xa, xb] of [[CX0 - 0.4, CX0], [CX1, CX1 + 0.4]]) {   // west / east end walls with a 12 m opening to the commercial street stubs
    solid('stn', xa, xb, NZ0, -6, WLo, wy1, C.wall); solid('stn', xa, xb, 6, 15.8, WLo, wy1, C.wall);
    solid('stn', xa, xb, -6, 6, -2.4, wy1, C.wall);
    solid('stn', xa, xb, -6, 6, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
  }
  // commercial street stubs (same axis / level / height as plan commercialStreet; the long street continues beyond the end walls)
  for (const sg of [-1, 1]) {
    const xa = sg < 0 ? CX0 - 16.4 : CX1 + 0.4, xb = sg < 0 ? CX0 - 0.4 : CX1 + 16.4;
    solid('stn', xa, xb, -6.4, 6.4, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
    solid('stn', xa, xb, -6.4, 6.4, YCL, RD, C.ceil, 'floor', { skip: 'unsew' });
    solid('stn', xa, xb, -6.4, -6, YSL, RD, C.wall); solid('stn', xa, xb, 6, 6.4, YSL, RD, C.wall);
    const ex = sg < 0 ? xa - 0.4 : xb;
    if (!(info.ug && (sg < 0 ? info.ug.ends.w : info.ug.ends.e))) solid('stn', ex, ex + 0.4, -6.4, 6.4, YSL, RD, C.wall);   // end wall (open where the underground street continues: city/undergroundLayout.js)
    api.addHole({ minX: xa - 0.4, maxX: xb + 0.4, minZ: -6.4, maxZ: 6.4 });
  }

  // ================================================================= platform (-12) hall structure
  solid('stn', CX0 - 0.4, CX1 + 0.4, -9.4, -9, YT, YSL, C.wall); solid('stn', CX0 - 0.4, CX1 + 0.4, 9, 9.4, YT, YSL, C.wall);
  for (const [xa, xb] of [[CX0 - 0.4, CX0], [CX1, CX1 + 0.4]]) {              // end walls with two tunnel portals
    solid('stn', xa, xb, -9.4, -8.2, YT, YSL, C.wall); solid('stn', xa, xb, -4.6, 4.6, YT, YSL, C.wall); solid('stn', xa, xb, 8.2, 9.4, YT, YSL, C.wall);
    solid('stn', xa, xb, -8.2, -4.6, -8.6, YSL, C.wall); solid('stn', xa, xb, 4.6, 8.2, -8.6, YSL, C.wall);
  }
  solid('stn', CX0, CX1, -5, 5, YT, YP, 0xb9c0c7, 'floor', { top: 0x8e98a3 });  // island platform
  for (const sg of [-1, 1]) col(CX0, CX1, sg > 0 ? 4.8 : -5, sg > 0 ? 5 : -4.8, YP, -9.7);   // screen-door line (collider only; glass panels + posts are drawn by the interior)
  // stairs platform <-> concourse + cheek walls + rims (so nobody drops through the opening)
  flight('x', -1, SW_TOP, -1.6, 1.6, YC, YP, SN, 'stn', 0xe3e6e9, 0xc2c8ce, YT);
  flight('x', +1, SE_TOP, -1.6, 1.6, YC, YP, SN, 'stn', 0xe3e6e9, 0xc2c8ce, YT);
  for (const s of [stW, stE]) {
    solid('stn', s.x0, s.x1, -1.8, -1.6, YT, -4.9, C.wall); solid('stn', s.x0, s.x1, 1.6, 1.8, YT, -4.9, C.wall);
  }
  solid('stn', stW.x0 - 0.2, stW.x0, -1.8, 1.8, YSL, -4.9, C.wall); solid('stn', stE.x1, stE.x1 + 0.2, -1.8, 1.8, YSL, -4.9, C.wall);
  // paid zones in front of the stair tops (ticket gates sit on GATE_W / GATE_E; interior)
  for (const [xa, xb, xc] of [[SW_TOP, GATE_W, SW_TOP - 0.2], [GATE_E, SE_TOP, SE_TOP]]) {
    solid('stn', xa, xb, -6.2, -6, YC, -4.8, C.wall); solid('stn', xa, xb, 6, 6.2, YC, -4.8, C.wall);
    solid('stn', xc, xc + 0.2, -6, -1.8, YC, -4.8, C.wall); solid('stn', xc, xc + 0.2, 1.8, 6, YC, -4.8, C.wall);
  }

  // ================================================================= sunken plaza (open to the sky, floor -6)
  const PX0 = PZ.x0, PX1 = PZ.x1, PZ0 = PZ.z0, PZ1 = PZ.z1;
  api.addHole({ minX: PX0, maxX: PX1, minZ: PZ0, maxZ: PZ1 + 0.8 });
  api.addHole({ minX: CX0 - 0.4, maxX: CX1 + 0.4, minZ: CZ0 - 0.8, maxZ: 15.8 });
  const PFX = PL_TOP - PL_N * T;                                              // 452.6: foot of the stair
  solid('stn', PX0, PFX, PZ0, CZ0, YSL, YC, C.stone2, 'floor', { top: C.stone, skip: 'nsew' });
  for (let x = PX0 + 4; x < PFX; x += 4) vis('stn', x - 0.04, x + 0.04, PZ0, CZ0, YC + 0.005, YC + 0.01, 0xa7a190, { skip: 'dnsew' });
  vis('stn', PX0, PFX, -34, -34 + 0.08, YC + 0.005, YC + 0.01, 0xa7a190, { skip: 'dnsew' });
  solid('stn', PX0 - 0.4, PX0, PZ0 - 0.4, NZ0, YSL, 1.1, C.stone2);          // west wall
  solid('stn', PX0, PX1, PZ0 - 0.4, PZ0, YSL, 1.1, C.stone2);                // north wall
  solid('stn', PX0, 436, NZ0, CZ0, YSL, 1.1, C.stone2);                      // south parapet, west of the concourse
  for (const [a, b] of [[ST_WIDE[0] - 0.2, ST_WIDE[0]], [ST_WIDE[1], ST_ESC1[0]], [ST_ESC1[1], ST_ESC2[0]], [ST_ESC2[1], ST_ESC2[1] + 0.3]])
    solid('stn', PFX, PL_TOP, a, b, YSL, 1.1, C.stone2);                    // retaining walls between wide stair / escalators
  flight('x', -1, PL_TOP, ST_WIDE[0], ST_WIDE[1], SW, YC, PL_N, 'stn', 0xd6d1c4, 0xaaa597, YSL);
  flight('x', -1, PL_TOP, ST_ESC1[0], ST_ESC1[1], SW, YC, PL_N, 'metal', 0x4a4f56, 0x2c3035, YSL);
  flight('x', -1, PL_TOP, ST_ESC2[0], ST_ESC2[1], SW, YC, PL_N, 'metal', 0x4a4f56, 0x2c3035, YSL);
  // planter blocks around the stair mouth (solid, 0.9 m high, trees are interior)
  solid('stn', PFX, PL_TOP, PZ0, ST_WIDE[0] - 0.2, YSL, 0.9, 0x7c9a5a, 'stn', { top: 0x5f8a3c });
  solid('stn', PFX, PL_TOP, ST_ESC2[1] + 0.3, PZ1, YSL, 0.9, 0x7c9a5a, 'stn', { top: 0x5f8a3c });
  // glass canopy over the two escalators + station-name board
  const cz0 = ST_ESC1[0] - 0.25, cz1 = ST_ESC2[1] + 0.25, cx0 = PFX + 1, cx1 = PL_TOP + 0.4, cy = 3.7;
  for (const x of [cx0 + 0.3, (cx0 + cx1) / 2, cx1 - 0.3]) for (const z of [cz0 + 0.05, cz1 - 0.15]) {
    vis('metal', x - 0.1, x + 0.1, z, z + 0.2, 1.1, cy, 0xe4e8ec); col(x - 0.1, x + 0.1, z, z + 0.2, 1.1, cy);
  }
  vis('metal', cx0, cx1, cz0, cz1, cy, cy + 0.14, 0xe4e8ec, { skip: '' });
  vis('glass', cx0 + 0.1, cx1 - 0.1, cz0 + 0.1, cz1 - 0.1, cy + 0.14, cy + 0.2, 0xffffff);
  vis('lamp', cx0 + 1, cx1 - 1, (cz0 + cz1) / 2 - 0.2, (cz0 + cz1) / 2 + 0.2, cy - 0.02, cy, 0xf4f8ff, { skip: 'u' });
  board(api, 'x', (cz0 + cz1) / 2, cx0 - 0.2, cx1 + 0.2, cy + 0.5, cy + 0.5 + (cx1 - cx0 + 0.4) / 4.6, 0);
  // street-side name board facing the N-S road, standing on the planter block (kept off the walking strip of the sidewalk)
  for (const z of [-40.0, -38.9]) { vis('metal', 463.4, 463.8, z - 0.1, z + 0.1, 0.9, 4.4, 0xdfe4e8); col(463.4, 463.8, z - 0.1, z + 0.1, 0.9, 4.4); }
  board(api, 'z', 463.6, -41.4, -36.8, 4.4, 5.4 + 0.4, 0);

  // ================================================================= NE entrance trench (north sidewalk, descends west)
  flight('x', -1, EE.x1, EE.z0, EE.z1 - 0.2, SW, YC, 38, 'stn', 0xe3e6e9, 0xc2c8ce, YSL);
  solid('stn', EE.x1 - 38 * T, EE.x1, EE.z1 - 0.2, EE.z1, YSL, 1.1, C.wall);
  solid('stn', CX1, CX1 + 0.4, EE.z0, EE.z1, YSL, SW, C.wall);
  api.addHole({ minX: EE.x0 - 0.4, maxX: EE.x1 + 0.4, minZ: EE.z0, maxZ: EE.z1 });
  entranceCanopy(EE.x1 - 38 * T + 0.2, EE.x1 + 0.4, EE.z0 + 0.1, EE.z1, 'x', -1);
  solid('stn', EE.x0, EE.x0 + 0.2, EE.z0, EE.z1 - 0.2, SW, 1.1, C.wall);       // railing across the foot of the stair (street-slab side): nobody walks off into the trench (top end stays open)

  // ================================================================= SW entrance trench (west sidewalk, descends north)
  flight('z', -1, E1.z1, E1.x0 + 0.2, E1.x1 - 0.2, SW, YC, 38, 'stn', 0xe3e6e9, 0xc2c8ce, YSL);
  solid('stn', E1.x0, E1.x0 + 0.2, E1.z0 + 0.2, E1.z1, YSL, 1.1, C.wall); solid('stn', E1.x1 - 0.2, E1.x1, E1.z0 + 0.2, E1.z1, YSL, 1.1, C.wall);
  solid('stn', E1.x0 + 0.2, E1.x1 - 0.2, 15.8, 16.1, YSL, YC, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
  api.addHole({ minX: E1.x0, maxX: E1.x1, minZ: 15.8, maxZ: E1.z1 + 0.05 });
  entranceCanopy(E1.x0, E1.x1, 18.6, E1.z1 + 0.3, 'z', 1);
  solid('stn', E1.x0 + 0.2, E1.x1 - 0.2, 15.8, 16.0, SW, 1.1, C.wall);          // railing across the foot of the stair, on the concourse wall top

  /** glass canopy over a stair mouth: posts on the cheek walls, glass roof at 3.6 m, lit name board on top */
  function entranceCanopy(xa, xb, za, zb, along, face) {
    const y0 = 1.1, y1 = 3.6, g = 0.2;
    const px = [xa + g / 2, xb - g / 2], pz = [za + g / 2, zb - g / 2];
    for (const x of px) for (const z of pz) { vis('metal', x - g / 2, x + g / 2, z - g / 2, z + g / 2, y0, y1, 0xe4e8ec); col(x - g / 2, x + g / 2, z - g / 2, z + g / 2, y0, y1); }
    vis('metal', xa, xb, za, zb, y1, y1 + 0.14, 0xe4e8ec);
    vis('glass', xa + 0.1, xb - 0.1, za + 0.1, zb - 0.1, y1 + 0.14, y1 + 0.2, 0xffffff);
    vis('lamp', xa + 0.5, xb - 0.5, (za + zb) / 2 - 0.2, (za + zb) / 2 + 0.2, y1 - 0.02, y1, 0xf4f8ff, { skip: 'u' });
    if (along === 'x') {      // trench along x: board on the roof facing the road (+z) and the street behind (-z)
      board(api, 'x', (za + zb) / 2, xa + 0.2, xb - 0.2 + 0.4, y1 + 0.6, y1 + 0.6 + (xb - xa) / 4.6, 0);
    } else {                  // trench along z: board faces the N-S road (+x) and the sidewalk side (-x)
      board(api, 'z', (xa + xb) / 2, za + 0.2, zb - 0.2, y1 + 0.6, y1 + 0.6 + (zb - za - 0.4) / 4.6, 0);
    }
    void face;
  }
  // east-facing board at the NE trench mouth (visible when approaching along the sidewalk)
  board(api, 'z', CX1 + 0.2, EE.z0 - 0.6, EE.z1 + 0.6, 3.9, 3.9 + (EE.z1 - EE.z0 + 1.2) / 4.6, 0, '+');

  // ================================================================= LRT access: west sidewalk stair + deck to the west platform (+9.9)
  const LB = 0.18;
  flight('z', -1, LS_TOP_Z, LS_X0 + 0.2, LS_X1 - 0.2, LRT_Y, SW, LS_N, 'wall', 0xd9d6cc, 0xb4b0a4, LB, LS_T);
  const R = (LRT_Y - SW) / LS_N;
  for (let k = 0; k < LS_N; k += 1) {                                           // cheek walls follow the steps (handrail height 1.0)
    const z0 = LS_TOP_Z - (k + 1) * LS_T, z1 = LS_TOP_Z - k * LS_T, y = LRT_Y - (k + 1) * R;
    for (const [a, b] of [[LS_X0, LS_X0 + 0.2], [LS_X1 - 0.2, LS_X1]]) solid('wall', a, b, z0, z1, LB, y + 1.0, 0xc8c4b8, 'wall', { skip: k === 0 ? '' : 'n' });
  }
  const DZ0 = LS_TOP_Z, DZ1 = -21.8;
  solid('wall', LS_X0, PLAT_X0, DZ0, DZ1, LRT_Y - 0.6, LRT_Y, 0xcfcbc0, 'floor', { top: 0xdcd8cd });       // deck
  solid('wall', LS_X0 + 0.0, LS_X0 + 0.5, DZ1 - 0.5, DZ1, LB, LRT_Y - 0.6, 0xbdb9ad);                      // support column
  for (const [x0, x1, z0, z1] of [[LS_X0, PLAT_X0, DZ1 - 0.2, DZ1], [LS_X0, LS_X0 + 0.2, DZ0, DZ1], [LS_X1, PLAT_X0, DZ0, DZ0 + 0.2]]) {
    vis('metal', x0, x1, z0, z1, LRT_Y, LRT_Y + 1.1, 0x9aa3ab, { skip: '' }); col(x0, x1, z0, z1, LRT_Y, LRT_Y + 1.1);
  }
  // glass roof over the deck + the first metres of the stair
  vis('metal', LS_X0 - 0.1, PLAT_X0 - 0.2, DZ0 - 3, DZ1 + 0.1, LRT_Y + 3.0, LRT_Y + 3.14, 0xe4e8ec);
  vis('glass', LS_X0, PLAT_X0 - 0.3, DZ0 - 2.9, DZ1, LRT_Y + 3.14, LRT_Y + 3.2, 0xffffff);
  for (const [x, z] of [[LS_X0 + 0.1, DZ1 - 0.1], [LS_X1 + 1.2, DZ1 - 0.1], [LS_X0 + 0.1, DZ0 - 2.8], [LS_X1 - 0.1, DZ0 - 2.8]]) {
    vis('metal', x - 0.1, x + 0.1, z - 0.1, z + 0.1, LRT_Y + 1.1, LRT_Y + 3.0, 0xe4e8ec); col(x - 0.1, x + 0.1, z - 0.1, z + 0.1, LRT_Y + 1.1, LRT_Y + 3.0);
  }
  board(api, 'x', DZ1 - 0.1, LS_X0, PLAT_X0 - 0.4, LRT_Y + 3.3, LRT_Y + 3.3 + (PLAT_X0 - 0.4 - LS_X0) / 4.6, 2, '+');
  // west LRT platform deck (visual platform already exists; this is its walkable surface) + edge guards
  col(PLAT_X0, PLAT_X1, PLAT_Z0, PLAT_Z1, 7.6, LRT_Y, 'floor');
  col(PLAT_X1 - 0.2, PLAT_X1, PLAT_Z0, PLAT_Z1, LRT_Y, LRT_Y + 1.1);                                       // track side
  col(PLAT_X0, PLAT_X1, PLAT_Z0 - 0.2, PLAT_Z0, LRT_Y, LRT_Y + 1.1); col(PLAT_X0, PLAT_X1, PLAT_Z1, PLAT_Z1 + 0.2, LRT_Y, LRT_Y + 1.1);
  col(PLAT_X0 - 0.2, PLAT_X0, DZ1, PLAT_Z1, LRT_Y, LRT_Y + 1.1); col(PLAT_X0 - 0.2, PLAT_X0, PLAT_Z0, DZ0, LRT_Y, LRT_Y + 1.1);
  void lc;
}

// ------------------------------------------------------------------ interior (streamed): lights, signs, shops, gates, furniture, platform fittings, trains
function* buildInterior(api, info, trains) {
  const r = mulberry32(0x5eed4 ^ 0x9e3779b9);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const prop = (x0, x1, z0, z1, y0, y1) => api.addCollider({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role: 'prop' });
  const S = (x0, x1, z0, z1, y0, y1, color, o = {}) => api.box('stn', x0, y0, z0, x1, y1, z1, { color, ...o });
  const P = (x0, x1, z0, z1, y0, y1, color, o = {}) => { S(x0, x1, z0, z1, y0, y1, color, o); prop(x0, x1, z0, z1, y0, y1); };
  const lamp = (x0, x1, z0, z1, y0, y1, c = 0xf2f8ff, o = { skip: 'u' }) => api.box('lamp', x0, y0, z0, x1, y1, z1, { color: c, ...o });
  const GOODS = [0xd9534f, 0x4f8fd9, 0xe3b341, 0x56b06e, 0xb06ac9, 0xe07a3c, 0xf2f2f2, 0x3fb7b0, 0xe86a92, 0x8bc34a];
  const lc = info.lineColor;

  // ---- concourse ceiling light panels (cool white, emissive) + floor guide stripes
  for (let x = CX0 + 4; x < CX1 - 2; x += 6) for (const z of [-11, -4, 4, 11]) lamp(x - 1.4, x + 1.4, z - 0.4, z + 0.4, YCL - 0.05, YCL);
  for (const z of [-6.8, 6.8]) S(CX0, CX1, z - 0.15, z + 0.15, YC + 0.002, YC + 0.006, lc, { skip: 'dnsew' });
  for (let x = 442; x < 520; x += 8) S(x, x + 4, -0.5, 0.5, YC + 0.002, YC + 0.006, 0xaeb9c4, { skip: 'dnsew' });
  for (const sg of [-1, 1]) {                                                   // stub ceilings
    const xa = sg < 0 ? CX0 - 16 : CX1 + 0.4;
    for (let x = xa + 3; x < xa + 13; x += 5) lamp(x - 1.2, x + 1.2, -0.4, 0.4, YCL - 0.05, YCL);
    S(xa, xa + 16, -6, -5.6, YC, YC + 1.0, 0xc9b896, { skip: 'dnsew' });
  }
  yield;
  // ---- structural columns in two rows
  for (let x = 444; x < 520; x += 10) for (const z of [-9.5, 9.5]) {
    if (x > 460 && x < 478 || x > 482 && x < 500) { if (Math.abs(z) < 9) { /* keep columns clear of the paid zones' fences */ } }
    P(x - 0.45, x + 0.45, z - 0.45, z + 0.45, YC, YCL, 0xe8ecef);
    S(x - 0.5, x + 0.5, z - 0.5, z + 0.5, YC + 1.1, YC + 1.3, lc, { skip: 'ud' });
  }
  // ---- ticket machines (placeholders) in the central free area + information pillar
  for (let i = 0; i < 6; i++) {
    const x = 474.5 + i * 2.2 + (i > 2 ? 0.4 : 0), z = -9.2;
    P(x - 0.5, x + 0.5, z - 0.35, z + 0.35, YC, YC + 1.65, 0x5c6872);
    api.box('lamp', x - 0.35, YC + 1.0, z + 0.34, x + 0.35, YC + 1.45, z + 0.37, { color: 0x6ec8ff, skip: 'dnsew' });
    S(x - 0.5, x + 0.5, z - 0.35, z + 0.35, YC + 1.65, YC + 1.7, lc, { skip: 'd' });
  }
  // ---- ticket gates: two lines in front of the stair tops, 0.9 m walkable gaps between machines
  for (const gx of [GATE_W, GATE_E]) {
    for (let j = 0; j < 7; j++) {   // 7 machines, 1.5 m walkable gaps (player radius 0.6)
      const z = -5.1 + j * 1.7;
      P(gx - 0.7, gx + 0.7, z - 0.1, z + 0.1, YC, YC + 1.05, 0xcdd3d8);
      S(gx - 0.7, gx + 0.7, z - 0.13, z + 0.13, YC + 1.05, YC + 1.12, 0x2f3338);
      api.box('lamp', gx - 0.2, YC + 1.12, z - 0.1, gx + 0.2, YC + 1.14, z + 0.1, { color: j % 2 ? 0x56e08a : 0x6ec8ff, skip: 'd' });
    }
  }
  yield;
  // ---- shops along the north wall (x 454..510), fascia from the shop sign atlas
  const NZ = CZ0;
  for (let i = 0; i < 7; i++) {
    const x0 = 454.5 + i * 8, x1 = x0 + 7.4, zc = (x0 + x1) / 2;
    const cell = 1 + ((i * 5 + 3) % 15);
    S(x0, x1, NZ, NZ + 0.05, YC, -2.0, 0xf6f4ee, { skip: 'udnsew' });
    const ur = api.lib.signRect(cell);
    api.quad('sign', [[x0 + 0.2, -3.5, NZ + 0.09], [x1 - 0.2, -3.5, NZ + 0.09], [x1 - 0.2, -2.55, NZ + 0.09], [x0 + 0.2, -2.55, NZ + 0.09]], [0, 0, 1], 0xffffff, [[ur[0], ur[1]], [ur[2], ur[1]], [ur[2], ur[3]], [ur[0], ur[3]]]);
    lamp(x0 + 0.2, x1 - 0.2, NZ + 0.1, NZ + 0.5, -3.55, -3.5, 0xfff2d0, { skip: 'u' });
    // shelves along the back wall, counter in front, walkable lane in between
    const pal = [pick(GOODS), pick(GOODS), pick(GOODS)];
    P(x0 + 0.3, x1 - 0.3, NZ, NZ + 0.55, YC, YC + 2.0, 0xdadfe3);
    for (let lv = 0; lv < 3; lv++) for (let g = x0 + 0.5; g < x1 - 0.8; g += 0.45) S(g, g + 0.3 + r() * 0.1, NZ + 0.55, NZ + 0.75, YC + 0.4 + lv * 0.6, YC + 0.4 + lv * 0.6 + 0.3 + r() * 0.15, r() < 0.6 ? pal[lv] : pick(GOODS), { skip: 'd' });
    P(zc - 1.6, zc + 1.6, NZ + 1.6, NZ + 2.3, YC, YC + 1.0, pick([0x6a4a30, 0xcfd3d6, 0x7d848a]));
    S(zc - 1.7, zc + 1.7, NZ + 1.55, NZ + 2.35, YC + 1.0, YC + 1.06, 0x2f3338);
  }
  // exit-stair side shop (NE) and kiosk blocks along the south wall
  for (let i = 0; i < 4; i++) {
    const x0 = 477 + i * 9, x1 = x0 + 5, z0 = CZ1 - 1.3;
    P(x0, x1, z0, CZ1, YC, YC + 1.1, pick([0x3d8fd1, 0xe0584a, 0x4cae6b, 0xf2b632]));
    S(x0 - 0.05, x1 + 0.05, z0 - 0.05, CZ1, YC + 1.1, YC + 1.18, 0xf0f0ee);
    S(x0, x1, z0, CZ1, YC + 2.4, YC + 3.2, pick([0xe0584a, 0x3d8fd1, 0x4cae6b, 0xf2b632]), { skip: 'd' });
  }
  yield;
  // ---- signage (hanging boards + wall)
  const hang = (axis, c, a0, a1, y0, row, faces) => {
    const h = (a1 - a0) / 4;
    api.box('metal', axis === 'x' ? (a0 + a1) / 2 - 0.05 : c - 0.04, y0 + h, axis === 'x' ? c - 0.04 : (a0 + a1) / 2 - 0.05, axis === 'x' ? (a0 + a1) / 2 + 0.05 : c + 0.04, YCL, axis === 'x' ? c + 0.04 : (a0 + a1) / 2 + 0.05, { color: 0x30343a });
    board(api, axis, c, a0, a1, y0, y0 + h, row, 'both'); void faces;
  };
  hang('z', GATE_W, -4, 4, -3.5, 3, '+');           // platform board facing the concourse centre
  hang('z', GATE_E, -4, 4, -3.5, 3, '-');
  hang('z', 513.2, -15.2, -11.8, -3.2, 1, '-');     // exit to the NE entrance
  hang('x', 14.6, 462.6, 470.4, -3.2, 1, '-');      // exit to the SW entrance
  hang('x', -14.2, 440, 452, -3.2, 1, '+');         // exit / plaza
  hang('z', 488.5, -10, -4, -3.5, 2, '-'); hang('z', 471.5, 4, 10, -3.5, 2, '+');   // LRT transfer
  hang('z', CX0 + 1.2, -6, 6, -3.0, 4, '+'); hang('z', CX1 - 1.2, -6, 6, -3.0, 4, '-');
  if (!(info.ug && info.ug.ends.w)) board(api, 'z', CX0 - 15.9, -5.6, 5.6, -4.9, -4.9 + 11.2 / 4, 4, '+');
  if (!(info.ug && info.ug.ends.e)) board(api, 'z', CX1 + 15.9, -5.6, 5.6, -4.9, -4.9 + 11.2 / 4, 4, '-');
  yield;
  // ---- plaza furniture: planters with trees, benches
  const plant = (x, z) => {
    P(x - 1.2, x + 1.2, z - 1.2, z + 1.2, YC, YC + 0.55, 0xa79f8f); api.box('stn', x - 1.0, YC + 0.55, z - 1.0, x + 1.0, YC + 0.65, z + 1.0, { color: 0x5b4632, skip: 'd' });
    api.box('stn', x - 0.15, YC + 0.65, z - 0.15, x + 0.15, YC + 3.0, z + 0.15, { color: 0x6b4a2e });
    api.box('stn', x - 1.5, YC + 2.6, z - 1.5, x + 1.5, YC + 4.0, z + 1.5, { color: 0x3f8a3c }); api.box('stn', x - 1.0, YC + 4.0, z - 1.0, x + 1.0, YC + 5.0, z + 1.0, { color: 0x56a04a });
  };
  for (const [x, z] of [[428, -37], [436, -37], [428, -21], [436, -20.5], [446, -38.2]]) plant(x, z);
  for (const [x, z] of [[430, -29], [436, -29]]) { P(x - 1.1, x + 1.1, z - 0.3, z + 0.3, YC, YC + 0.45, 0x9a6b42); S(x - 1.1, x + 1.1, z + 0.3, z + 0.36, YC + 0.45, YC + 0.9, 0x9a6b42, { skip: 'dnsew' }); }
  for (const x of [428, 436, 444]) for (const z of [-39.8, -16.6]) { /* wall lamps */ api.box('lamp', x - 0.4, YC + 3.2, z - 0.05 * Math.sign(z + 28), x + 0.4, YC + 3.4, z + 0.05, { color: 0xf4f8ff }); }
  yield;

  // ---- platform fittings
  for (let x = CX0 + 4; x < CX1 - 2; x += 6) for (const z of [-2.5, 2.5, -7, 7]) lamp(x - 1.4, x + 1.4, z - 0.35, z + 0.35, YSL - 0.05, YSL);
  for (let x = CX0 + 8; x < CX1 - 4; x += 8) for (const z of [-3.4, 3.4]) {
    if (x > 455 && x < 472 || x > 488 && x < 505) { if (Math.abs(z) < 1.9) continue; }
    P(x - 0.3, x + 0.3, z - 0.3, z + 0.3, YP, YSL, 0xe8ecef);
    S(x - 0.34, x + 0.34, z - 0.34, z + 0.34, YP + 1.3, YP + 1.5, lc, { skip: 'ud' });
  }
  for (const [xa, xb] of [[473, 479], [481, 487]]) for (const z of [-2.2, 2.2]) {                // benches
    P(xa, xb, z - 0.3, z + 0.3, YP, YP + 0.45, 0x8a6a46); S(xa, xb, z - 0.3, z - 0.25, YP + 0.45, YP + 0.95, 0x8a6a46, { skip: 'dnsew' });
  }
  for (let x = 446; x <= 514; x += 17) { api.box('metal', x - 0.04, YSL - 1.4, -0.04, x + 0.04, YSL - 1.4 + 1.3, 0.04, { color: 0x30343a }); board(api, 'x', 0, x - 1.6, x + 1.6, YSL - 1.4 - 0.3 + 0.3, YSL - 0.9 + 0.3 + 0.3, 5); }
  for (let x = 442; x <= 520; x += 7) for (const z of [-3.4, 3.4]) if (!(x > 455 && x < 505)) board(api, 'x', z * 0.9, x - 1.5, x + 1.5, YSL - 2.5, YSL - 1.75, 3, z > 0 ? '+' : '-');
  // screen doors: glass panels with posts every 3.5 m (solid collider line is in the shell)
  for (const sg of [-1, 1]) {
    const z = sg * 4.9;
    for (let x = CX0 + 0.5; x < CX1 - 3.5; x += 3.5) {
      api.box('glass', x, YP, z - 0.03, x + 3.0, -9.9, z + 0.03, { color: 0xffffff });
      S(x + 3.0, x + 3.5, z - 0.07, z + 0.07, YP, -9.75, 0xdfe3e6);
    }
    S(CX0, CX1, z - 0.07, z + 0.07, -9.9, -9.75, lc, { skip: 'dnsew' });
    S(CX0, CX1, sg * 4.5 - 0.22, sg * 4.5 + 0.22, YP + 0.002, YP + 0.012, C.yellow, { skip: 'dnsew' });
    // track bed, rails, wall tiles
    const tz = sg * 6.4;
    api.box('stn', CX0 - 0.4, YT, tz - 2.0, CX1 + 0.4, YT + 0.02, tz + 2.0, { color: 0x4b4e53, skip: 'dnsew' });
    for (const rs of [-0.72, 0.72]) api.box('metal', CX0 - 0.4, YT + 0.02, tz + rs - 0.04, CX1 + 0.4, YT + 0.16, tz + rs + 0.04, { color: 0xb8bcc2 });
    for (let x = CX0 + 2; x < CX1; x += 3) api.box('stn', x, YT + 0.02, tz - 1.1, x + 0.2, YT + 0.08, tz + 1.1, { color: 0x6b5f50, skip: 'd' });
    api.box('stn', CX0, YT, sg * 9 - 0.01, CX1, YT + 4.3, sg * 9 + 0.01, { color: 0xe4eaee, skip: 'dnsew' });
    S(CX0, CX1, sg * 9 - 0.03, sg * 9 + 0.03, YT + 2.2, YT + 2.8, lc, { skip: 'dnsew' });
  }
  yield;
  // ---- tunnel stubs behind the portals (dark), where the trains arrive from / leave to
  for (const sg of [-1, 1]) for (const ex of [-1, 1]) {
    const tz = sg * 6.4, xa = ex < 0 ? CX0 - 0.4 - 46 : CX1 + 0.4, xb = ex < 0 ? CX0 - 0.4 : CX1 + 0.4 + 46, dk = 0x1f2228;
    S(xa, xb, tz - 2.4, tz + 2.4, YT, YT + 0.03, dk, { skip: 'dnsew' });
    S(xa, xb, tz - 2.4, tz + 2.4, YT + 4.3, YT + 4.33, 0x2b2f36, { skip: 'unsew' });
    S(xa, xb, tz - 2.4, tz - 2.37, YT, YT + 4.3, 0x2b2f36, { skip: 'udnsew' }); S(xa, xb, tz + 2.37, tz + 2.4, YT, YT + 4.3, 0x2b2f36, { skip: 'udnsew' });
    for (let x = xa + 8; x < xb - 4; x += 12) lamp(x - 0.5, x + 0.5, tz - 0.2, tz + 0.2, YT + 4.2, YT + 4.3, 0xcfe4ff);
  }
  // ---- trains: one per track, parked / animated by update (see buildMetroStation)
  const tb = new MeshBuf(), hl = 9, hw = 1.4, pitch = 18.4;
  for (let c = -1; c <= 1; c++) {
    const x = c * pitch;
    tb.box('stn', x - hl, 0.5, -hw, x + hl, 3.6, hw, { color: 0xdfe6ea, top: 0xc9d0d6 });
    tb.box('stn', x - hl - 0.02, 1.6, -hw - 0.02, x + hl + 0.02, 2.0, hw + 0.02, { color: lc, skip: 'ud' });
    tb.box('stn', x - hl + 0.4, 2.2, -hw - 0.03, x + hl - 0.4, 3.1, hw + 0.03, { color: 0x1f3a52, skip: 'ud' });
    tb.box('stn', x - hl, 0.0, -hw + 0.3, x + hl, 0.5, hw - 0.3, { color: 0x2c2e32 });
    tb.box('stn', x - 0.9, 0.5, -hw - 0.04, x + 0.9, 3.1, hw + 0.04, { color: 0xc9d0d6, skip: 'ud' });   // door leaves
  }
  tb.box('stn', -pitch - hl - 0.05, 2.0, -0.9, -pitch - hl, 3.0, 0.9, { color: 0x14202a, skip: 'dn' });
  tb.box('stn', pitch + hl, 2.0, -0.9, pitch + hl + 0.05, 3.0, 0.9, { color: 0x14202a, skip: 'dn' });
  const m1 = tb.flush(api.THREE, api.group, api.lib, { cast: false })[0];
  const m2 = new api.THREE.Mesh(m1.geometry, m1.material); m2.castShadow = false; api.group.add(m2);
  const meshes = [m1, m2];
  for (const m of meshes) { m.matrixAutoUpdate = true; m.frustumCulled = false; }
  meshes[0].position.set(XM, YT + 0.3, -6.4); meshes[1].position.set(XM, YT + 0.3, 6.4); meshes[1].rotation.y = Math.PI;
  trains.meshes = meshes;
}

// ------------------------------------------------------------------ registration
export function buildMetroStation(ctx, H) {
  const tr = ctx.plan.transit; if (!tr) return;
  const st = (tr.stations || []).find((s) => s.id === SID); if (!st) return;
  const metro = (tr.lines || []).find((l) => l.mode === 'metro' && (l.stationIds || []).includes(SID));
  const info = { lineColor: metro ? parseInt(metro.color.slice(1), 16) : 0xd6336c, st, ug: metroStreetLayout(ctx.plan).byId.get(SID) || null };
  ensureMats(ctx, H);
  const trains = { meshes: null, t: 0 };
  H.register({
    id: 'metro:' + SID, kind: 'metroStation', stationIds: [SID], lotIds: [803, 798, 1514], meta: { stationId: SID, plaza: PZ, concourseY: YC, platformY: YP, lrtY: LRT_Y },
    bounds: { minX: 372, maxX: 572, minZ: -42, maxZ: 29, y0: YT, y1: 12 },
    streamRadius: 110, disposeRadius: 150,
    buildShell: (api) => buildShell(api, info),
    buildInterior: (api) => buildInterior(api, info, trains),
  });
  // trains: arrive, dwell ~23 s, leave (one per track, opposite directions, half a cycle apart)
  const CYC = 44;
  const prof = (p, dir) => {   // offset from the stopping point (m), signed along the travel direction
    if (p < 9) { const u = 1 - p / 9; return -dir * 78 * u * u; }
    if (p < 32) return 0;
    const u = (p - 32) / 12; return dir * 78 * u * u;
  };
  ctx.onUpdate((dt) => {
    trains.t += dt;
    const M = trains.meshes; if (!M || !M[0].parent) return;
    if (ctx.transitRide?.placeStationMetro?.(SID, M, { axis: 'x', cx: XM, cz: 0 })) return;
    M[0].position.x = XM + prof((trains.t) % CYC, 1);
    M[1].position.x = XM + prof((trains.t + CYC / 2) % CYC, -1);
  });
}
