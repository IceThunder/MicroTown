// City-wide hollow rollout (phase 2): underground commercial streets (地下商业街). Registers hollow buildings via H.register (see HOLLOW.md).
// Called from buildHollowSamples in src/hollow/index.js. Layout (rects, wall intervals, exits) = ./undergroundLayout.js (pure plan data).
//
// Per station with a commercial street (S4 + the 7 city-rollout metro stations):
//   shell  (permanent, merged into the 480 m chunks, ~0 extra draw calls): floor slabs, ceiling / roof slabs flush with the road (0.06) /
//          sidewalk (0.18) / ground (0) above (terrain holes exactly over the void), 0.4 m walls with real openings, exit stair trenches
//          (cheek walls, 38 steps of 0.163 m, glass canopy + EXIT board) up to the sidewalk of a cross road.
//          The street continues the metro stub / concourse seamlessly (metro.js leaves the stub end wall / the side wall open).
//   interior (streamed, ~56 m chunks, generator-paced): shop units on both sides (glass fronts, 2.4 m door gaps, fascia signs from a CJK atlas,
//          fictional names), lighting, piers / columns, benches, planters, hanging wayfinding boards, EXIT boards above the stair openings.
// Level: floor -6, ceiling -1.5 (4.5 m), 12 m wide interior.
import { mulberry32 } from '../../core/rng.js';
import { cjkFont, bi, pair } from '../../core/i18n.js';
import { metroStreetLayout } from './metro.js';
import { UG } from './undergroundLayout.js';
import { buildLobbyShell, buildLobbyInterior } from './undergroundLobbies.js';

const { YC, YCL, YSL, WT, RD, SW } = UG;
const C = { wall: 0xdfe3e6, ceil: 0xf2f4f6, floorTop: 0xb4a894, dark: 0x30343a, pier: 0xe6e8ea, trim: 0xc9b896, stair: 0xe3e6e9, riser: 0xc2c8ce };
const DEPTH = 3.0, CHUNK = 56, FLOOR_T = 0.03;
const FRONT_TOP = -3.4, SILL = -5.5;       // door / glass height, sill height
const GOODS = [0xd9534f, 0x4f8fd9, 0xe3b341, 0x56b06e, 0xb06ac9, 0xe07a3c, 0xf2f2f2, 0x3fb7b0, 0xe86a92, 0x8bc34a];
const PAL = ['#c8372d', '#2d6cc8', '#2f9e5b', '#d98a1c', '#7a3fb0', '#1a9aa0', '#e0457b', '#3c4a57'];

// ---- fictional shop names: [zh, en, ja, category]
const SHOPS = [
  ['鼎味火锅', 'Dingwei Hotpot', '鼎味火鍋', 'food'], ['茶小町奶茶', 'Cha Komachi Tea', 'お茶小町', 'food'], ['老巷面馆', 'Laoxiang Noodles', '老巷麺館', 'food'],
  ['炭火烧烤', 'Tanhuo BBQ', '炭火焼肉', 'food'], ['小笼汤包', 'Xiaolong Dumplings', '小籠包', 'food'], ['一味拉面', 'Ichimi Ramen', '一味ラーメン', 'food'],
  ['鲜榨果汁', 'Fresh Juice Bar', 'フレッシュジュース', 'food'], ['豆研咖啡', 'Douyan Coffee', '豆研珈琲', 'food'],
  ['全时便利', 'Quanshi 24h', '全時コンビニ', 'conv'], ['邻里超市', 'Linli Mart', '近所マート', 'conv'], ['甜蜜零食铺', 'Sweet Snacks', 'おやつ屋', 'conv'],
  ['衣尚坊', 'Yishang Fashion', '衣尚坊', 'fashion'], ['潮鞋集', 'Chaoxie Sneakers', 'スニーカー集', 'fashion'], ['素色女装', 'Suse Ladies', '素色レディース', 'fashion'], ['童趣玩具', 'Tongqu Toys', '童趣おもちゃ', 'fashion'],
  ['智联手机', 'Zhilian Mobile', '智連モバイル', 'phone'], ['数码小站', 'Digital Corner', 'デジタル小駅', 'phone'], ['明视眼镜', 'Mingshi Optical', '明視メガネ', 'phone'],
  ['安康药房', 'Ankang Pharmacy', '安康薬局', 'pharm'], ['健康堂', 'Jiankang Care', '健康堂', 'pharm'],
  ['麦香烘焙', 'Maixiang Bakery', '麦香ベーカリー', 'bakery'], ['蛋糕工坊', 'Cake Workshop', 'ケーキ工房', 'bakery'],
  ['墨林书店', 'Molin Books', '墨林書店', 'misc'], ['剪艺美发', 'Jianyi Hair', '剪藝ヘア', 'misc'], ['花语花店', 'Huayu Florist', '花語フラワー', 'misc'], ['手作工坊', 'Handmade Studio', '手作り工房', 'misc'],
];
const NSHOP = SHOPS.length, ROW_EXIT = NSHOP, ROW_MALL = NSHOP + 1, ROW_LOBBY = NSHOP + 2 /* 4 rows: office, hotel, residence, business */, ROW_REC = NSHOP + 6, ROW_TOMETRO = NSHOP + 7, ROW_TOLOBBY = NSHOP + 8, ROW_HUB = NSHOP + 9 /* up, down */, ROW_STN = NSHOP + 11;
const LOBBY_KIND = { office: 0, hotel: 1, residentialTower: 2, apartment: 2, compound: 2, commercial: 3, mixed: 3 };

// ------------------------------------------------------------------ materials: sign atlas (2 columns of 512 x 96 cells)
function ensureAtlas(ctx, H, L) {
  const mats = H.lib.mats;
  if (mats.ugsign) return mats.ugsign.userData.rows;
  const { THREE } = ctx;
  const n = ROW_STN + L.stations.length, R = Math.ceil(n / 2), CW = 512, CH = 96;
  const cv = document.createElement('canvas'); cv.width = CW * 2; cv.height = CH * R;
  const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const FONT = (px) => `bold ${px}px ${cjkFont()}`;
  const cell = (i, bg, fg, l1, s1, l2, s2, icon) => {
    const x = (i % 2) * CW, y = Math.floor(i / 2) * CH;
    g.fillStyle = bg; g.fillRect(x, y, CW, CH);
    g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, CW - 10, CH - 10);
    let cx = x + CW / 2, lim = CW - 40;
    if (icon) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 54, y + CH / 2, 34, 0, 6.2832); g.fill(); g.fillStyle = icon; g.font = FONT(48); g.fillText('M', x + 54, y + CH / 2 + 2); cx = x + 290; lim = 400; }
    g.fillStyle = fg;
    const fit = (t, px) => { g.font = FONT(px); const w = g.measureText(t).width; return w > lim ? Math.floor(px * lim / w) : px; };
    if (l2) { g.font = FONT(fit(l1, s1)); g.fillText(l1, cx, y + CH * 0.38); g.font = FONT(fit(l2, s2)); g.fillText(l2, cx, y + CH * 0.74); }
    else { g.font = FONT(fit(l1, s1)); g.fillText(l1, cx, y + CH / 2 + 2); }
  };
  SHOPS.forEach((s, i) => { const [a, b] = bi(s[0], s[1], s[2]); cell(i, PAL[i % PAL.length], '#ffffff', a, 46, b, 22); });
  { const e = bi('出口', 'EXIT', '出口'); cell(ROW_EXIT, '#17794a', '#ffffff', e[1] ? `${e[0]}  ${e[1]}  ↑` : e[0] + ' ↑', 52); }
  { const m = bi('地下商业街', 'Underground Mall', '地下商業街'); cell(ROW_MALL, '#7a4a1c', '#ffffff', m[0], 46, m[1] || '', 22); }
  { const t = (i, bg, a, b, c) => { const x = bi(a, b, c); cell(i, bg, '#ffffff', x[0], 46, x[1] || '', 22); };
    t(ROW_LOBBY, '#27415e', '写字楼大堂', 'Office Lobby', 'オフィスロビー'); t(ROW_LOBBY + 1, '#6b4a2a', '酒店大堂', 'Hotel Lobby', 'ホテルロビー');
    t(ROW_LOBBY + 2, '#2f6b52', '住宅大堂', 'Residence Lobby', 'レジデンスロビー'); t(ROW_LOBBY + 3, '#5a2f6b', '商务大堂', 'Business Lobby', 'ビジネスロビー');
    t(ROW_REC, '#1f5f8a', '接待', 'Reception', '受付'); t(ROW_TOMETRO, '#0d57a0', '地铁 · 地下商业街 ↓', 'Metro / Underground Mall ↓', '地下鉄 · 地下商業街 ↓'); t(ROW_TOLOBBY, '#27415e', '大堂 ↑', 'Lobby ↑', 'ロビー ↑');
    t(ROW_HUB, '#0d57a0', '中央站 交通枢纽 · 出口 ↑', 'Central Station Hub / Exit ↑', '中央駅 交通ハブ · 出口 ↑'); t(ROW_HUB + 1, '#0d57a0', '中央站 交通枢纽 · 出口 ↓', 'Central Station Hub / Exit ↓', '中央駅 交通ハブ · 出口 ↓'); }
  const rows = { stn: {}, reception: ROW_REC, toMetro: ROW_TOMETRO, toLobby: ROW_TOLOBBY, lobby: ROW_LOBBY };
  const mline = (ctx.plan.transit.lines || []).find((l) => l.mode === 'metro');
  const lc = mline && mline.color ? mline.color : '#d6336c';
  L.stations.forEach((S, i) => {
    const nm = pair(S.st.names || { zh: S.st.name, en: S.st.name, ja: S.st.name });
    rows.stn[S.id] = ROW_STN + i;
    cell(ROW_STN + i, '#0d57a0', '#ffffff', `${nm[0]} ↑`, 44, nm[1] || '', 20, lc);
  });
  rows.NR = n; rows.R = R; rows.uv = (i) => cellUV(rows, i);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.65, roughness: 0.5 });
  m.userData.rows = rows;
  mats.ugsign = m;
  return rows;
}
const cellUV = (rows, i) => { const c = i % 2, r = Math.floor(i / 2), R = rows.R; return [c * 0.5 + 0.003, 1 - (r + 1) / R + 0.002, c * 0.5 + 0.497, 1 - r / R - 0.002]; };

// ------------------------------------------------------------------ helpers
/** subtract rects from a rect -> remaining pieces */
function subRects(r, holes) {
  let out = [r];
  for (const h of holes) {
    const nx = [];
    for (const q of out) {
      if (h.x1 <= q.x0 + 1e-6 || h.x0 >= q.x1 - 1e-6 || h.z1 <= q.z0 + 1e-6 || h.z0 >= q.z1 - 1e-6) { nx.push(q); continue; }
      if (h.x0 > q.x0) nx.push({ x0: q.x0, x1: h.x0, z0: q.z0, z1: q.z1 });
      if (h.x1 < q.x1) nx.push({ x0: h.x1, x1: q.x1, z0: q.z0, z1: q.z1 });
      const mx0 = Math.max(q.x0, h.x0), mx1 = Math.min(q.x1, h.x1);
      if (h.z0 > q.z0) nx.push({ x0: mx0, x1: mx1, z0: q.z0, z1: h.z0 });
      if (h.z1 < q.z1) nx.push({ x0: mx0, x1: mx1, z0: h.z1, z1: q.z1 });
    }
    out = nx;
  }
  return out.filter((q) => q.x1 - q.x0 > 1e-4 && q.z1 - q.z0 > 1e-4);
}
/** footprint of a rect including its walls (0.4 m) on the closed edges */
const expanded = (r) => ({ x0: r.x0 - (r.open && r.open.x0 ? 0 : WT), x1: r.x1 + (r.open && r.open.x1 ? 0 : WT), z0: r.z0 - (r.open && r.open.z0 ? 0 : WT), z1: r.z1 + (r.open && r.open.z1 ? 0 : WT) });

// ------------------------------------------------------------------ shell
function buildShell(api, S, L, rows) {
  const solid = (mat, x0, y0, z0, x1, y1, z1, color, role, o = {}) => { api.box(mat, x0, y0, z0, x1, y1, z1, { color, ...o }); if (role) api.addCollider({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role }); };
  // floor + roof slabs on the non-overlapping decomposition of the expanded footprints
  const done = [...S.foot];
  for (const r of S.rects) {
    for (const p of subRects(expanded(r), done)) {
      solid('mstn', p.x0, YSL, p.z0, p.x1, YC, p.z1, C.ceil, 'floor', { top: C.floorTop, skip: 'nsew' });
      for (const q0 of L.roofPieces(p)) for (const q of (r.roofHoles ? subRects(q0, r.roofHoles) : [q0])) solid('mstn', q.x0, YCL, q.z0, q.x1, q0.top, q.z1, C.ceil, 'floor', { skip: 'unsew' });
      api.addHole({ minX: p.x0, maxX: p.x1, minZ: p.z0, maxZ: p.z1 });
    }
    done.push(expanded(r));
  }
  // walls
  for (const w of S.walls) {
    const a = w.lo - (w.lc ? WT : 0), b = w.hi + (w.hc ? WT : 0), o0 = w.c - w.inw * WT, o1 = w.c;
    const lo = Math.min(o0, o1), hi = Math.max(o0, o1);
    if (w.ax === 'x') solid('mstn', a, YSL, lo, b, YCL, hi, C.wall, 'wall', { skip: 'ud' });
    else solid('mstn', lo, YSL, a, hi, YCL, b, C.wall, 'wall', { skip: 'ud' });
  }
  // lintels over every opening in a wall (exit stairs, corridors of office basement links)
  for (const r of S.rects) for (const op of r.openings || []) {
    const e = op.edge, wx0 = e === 'x0' ? r.x0 - WT : e === 'x1' ? r.x1 : op.a, wx1 = e === 'x0' ? r.x0 : e === 'x1' ? r.x1 + WT : op.b;
    const wz0 = e === 'z0' ? r.z0 - WT : e === 'z1' ? r.z1 : op.a, wz1 = e === 'z0' ? r.z0 : e === 'z1' ? r.z1 + WT : op.b;
    solid('mstn', wx0, -2.4, wz0, wx1, YCL, wz1, C.wall, 'wall', { skip: 'ud' });
  }
  // exits
  for (const e of S.exits) buildExit(api, S, e, solid);
  // office basement links: lobby (ground floor cut, stairs, escalator) -- the room / corridor rects above already carry floors, walls, roofs, holes
  for (const info of S.links || []) { info.lobbyRow = ROW_LOBBY + (LOBBY_KIND[info.G.lot.use] ?? 3); buildLobbyShell(api, info, rows); }
}

function buildExit(api, S, e, solid) {
  const { N, T, RUN } = UG, R = (SW - YC) / N, hw = e.cw / 2, zc = e.zc, e1 = e.e;
  const xa = e.xa, xt = e.xt, lo = Math.min(xa, xt), hi = Math.max(xa, xt);
  for (let k = 1; k <= N; k++) {
    const p0 = xt - e1 * (k - 1) * T, p1 = xt - e1 * k * T, y = SW - k * R, x0 = Math.min(p0, p1), x1 = Math.max(p0, p1);
    api.box('mstn', x0, y - R, zc - hw, x1, y, zc + hw, { color: C.riser, top: C.stair, skip: 'dns' + (e1 > 0 ? 'e' : 'w') });   // tread + the riser facing the stair foot
    api.addCollider({ minX: x0, maxX: x1, minZ: zc - hw, maxZ: zc + hw, y0: YSL, y1: y, role: 'stair' });
  }
  // stair side walls (cheeks), 1.1 m above the sidewalk
  for (const [za, zb] of [[zc - hw - 0.2, zc - hw], [zc + hw, zc + hw + 0.2]]) solid('mstn', lo, YSL, za, hi, 1.1, zb, C.wall, 'wall');
  // trench floor under the stair is solid (no hole below): the terrain hole covers the trench only
  api.addHole({ minX: lo, maxX: hi, minZ: zc - hw - 0.2, maxZ: zc + hw + 0.2 });
  // glass canopy: posts on the cheek walls, glass roof at 3.6 m
  const y0 = 1.1, y1 = 3.6, g = 0.2, zA = zc - hw - 0.2, zB = zc + hw + 0.2;
  const nP = 4;
  for (let i = 0; i < nP; i++) {
    const x = lo + 0.1 + (hi - lo - 0.2) * i / (nP - 1);
    for (const z of [zA + 0.1, zB - 0.1]) solid('metal', x - g / 2, y0, z - g / 2, x + g / 2, y1, z + g / 2, 0xe4e8ec, 'wall');
  }
  api.box('metal', lo, y1, zA, hi, y1 + 0.14, zB, { color: 0xe4e8ec });
  api.box('glass', lo + 0.1, y1 + 0.14, zA + 0.1, hi - 0.1, y1 + 0.2, zB - 0.1, { color: 0xffffff });
  api.box('lamp', (lo + hi) / 2 - 0.2, y1 - 0.02, zA + 0.5, (lo + hi) / 2 + 0.2, y1, zB - 0.5, { color: 0xf4f8ff, skip: 'u' });
}

// ------------------------------------------------------------------ interior geometry helpers
/** wall-local writer: s = along the wall, d = depth into the street (0 at the wall plane), y world */
function wallFrame(api, w) {
  const R = (s0, s1, d0, d1) => { const a = w.c + w.inw * d0, b = w.c + w.inw * d1, lo = Math.min(a, b), hi = Math.max(a, b); return w.ax === 'x' ? [s0, lo, s1, hi] : [lo, s0, hi, s1]; };
  const skipFix = (sk) => sk;
  return {
    box(mat, s0, s1, d0, d1, y0, y1, o) { const [x0, z0, x1, z1] = R(s0, s1, d0, d1); api.box(mat, x0, y0, z0, x1, y1, z1, o && o.skip ? { ...o, skip: skipFix(o.skip) } : o); },
    col(s0, s1, d0, d1, y0, y1, role = 'prop') { const [x0, z0, x1, z1] = R(s0, s1, d0, d1); api.addCollider({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1, role }); },
    pane(mat, s0, s1, d, y0, y1, color) {       // flat quad in the plane at depth d (double sided material)
      const [x0, z0, x1, z1] = R(s0, s1, d, d);
      const n = w.ax === 'x' ? [0, 0, w.inw] : [w.inw, 0, 0];
      api.quad(mat, w.ax === 'x' ? [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]] : [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], n, color);
    },
    /** sign quad facing into the street at depth d */
    sign(rows, row, s0, s1, d, y0, y1) {
      const [x0, z0, x1, z1] = R(s0, s1, d, d), n = w.ax === 'x' ? [0, 0, w.inw] : [w.inw, 0, 0];
      const u = cellUV(rows, row), uv = [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]];
      // viewer looks along -n; right = f x up
      let p;
      if (w.ax === 'x') { const A = w.inw > 0 ? [x0, z0] : [x1, z0], B = w.inw > 0 ? [x1, z0] : [x0, z0]; p = [[A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]]; }
      else { const A = w.inw > 0 ? [x0, z1] : [x0, z0], B = w.inw > 0 ? [x0, z0] : [x0, z1]; p = [[A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]]; }
      api.quad('ugsign', p, n, 0xffffff, uv);
    },
  };
}

/** a hanging board across the street, plane normal along the leg axis, two faces; sgn = +1: face A looks toward +axis */
function signBoard(api, rows, ax, c, a0, a1, y0, y1, rowPlus, rowMinus) {
  const mk = (face, row) => {
    const u = cellUV(rows, row), uv = [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]];
    const off = face * 0.06;
    let p;
    if (ax === 'x') {   // board plane x = c + off, spans z a0..a1; face +1 normal +x: viewer looks -x, right = f x up = (-1,0,0)x(0,1,0) = (0,0,-1)
      p = face > 0 ? [[c + off, y0, a1], [c + off, y0, a0], [c + off, y1, a0], [c + off, y1, a1]] : [[c + off, y0, a0], [c + off, y0, a1], [c + off, y1, a1], [c + off, y1, a0]];
      api.quad('ugsign', p, [face, 0, 0], 0xffffff, uv);
    } else {            // plane z = c + off, spans x a0..a1; face +1 normal +z: viewer looks -z, right = +x
      p = face > 0 ? [[a0, y0, c + off], [a1, y0, c + off], [a1, y1, c + off], [a0, y1, c + off]] : [[a1, y0, c + off], [a0, y0, c + off], [a0, y1, c + off], [a1, y1, c + off]];
      api.quad('ugsign', p, [0, 0, face], 0xffffff, uv);
    }
  };
  if (ax === 'x') api.box('mstn', c - 0.05, y0, a0, c + 0.05, y1, a1, { color: C.dark, skip: 'ud' }); else api.box('mstn', a0, y0, c - 0.05, a1, y1, c + 0.05, { color: C.dark, skip: 'ud' });
  mk(1, rowPlus); mk(-1, rowMinus);
  const m = (a0 + a1) / 2;
  if (ax === 'x') { api.box('mstn', c - 0.04, y1, a0 + 0.3 - 0.04, c + 0.04, YCL, a0 + 0.3 + 0.04, { color: C.dark }); api.box('mstn', c - 0.04, y1, a1 - 0.3 - 0.04, c + 0.04, YCL, a1 - 0.3 + 0.04, { color: C.dark }); }
  else { api.box('mstn', a0 + 0.3 - 0.04, y1, c - 0.04, a0 + 0.3 + 0.04, YCL, c + 0.04, { color: C.dark }); api.box('mstn', a1 - 0.3 - 0.04, y1, c - 0.04, a1 - 0.3 + 0.04, YCL, c + 0.04, { color: C.dark }); }
  void m;
}

// ------------------------------------------------------------------ units (shop slots along the long walls)
function planUnits(S, seed) {
  const clear = S.hub ? S.hub.clear : null;
  const r = mulberry32(seed);
  const units = [];
  let last = -1;
  for (const w of S.walls) {
    // only long walls of a leg (not the 12 m crossing pieces / end caps)
    const len = w.hi - w.lo;
    if (len < 7.5 || w.corr) continue;
    const n = Math.max(1, Math.round((len - 1.0) / 6.4));
    const uw = (len - 1.0) / n;
    for (let i = 0; i < n; i++) {
      let k; do { k = Math.floor(r() * NSHOP); } while (k === last && NSHOP > 1);
      last = k;
      const s0 = w.lo + 0.5 + i * uw, s1 = s0 + uw;
      if (clear) {   // 中央站 hub stair: no shop unit (front, piers) inside the clear zone
        const a = w.c, b = w.c + w.inw * (DEPTH + 0.4), lo = Math.min(a, b), hi = Math.max(a, b);
        const hitc = w.ax === 'x' ? (s1 > clear.x0 && s0 < clear.x1 && hi > clear.z0 && lo < clear.z1) : (hi > clear.x0 && lo < clear.x1 && s1 > clear.z0 && s0 < clear.z1);
        if (hitc) continue;
      }
      units.push({ w, s0, s1, shop: k, seed: Math.floor(r() * 1e9), door: 0 });
    }
  }
  return units;
}

function unitInterior(L, rows, u, r, GOOD) {
  const { s0, s1 } = u, W = s1 - s0, cat = SHOPS[u.shop][3];
  // door gap 2.4 m somewhere in the middle third of the unit
  const dw = 2.4, dc = s0 + 0.3 + dw / 2 + 0.6 + r() * Math.max(0, W - 0.6 - dw - 1.2);
  const d0 = dc - dw / 2, d1 = dc + dw / 2;
  const df = DEPTH;
  // piers at both ends
  for (const s of [s0, s1]) { L.box('mstn', s - 0.15, s + 0.15, df - 0.3, df + 0.15, YC, YCL, { color: C.pier, skip: 'd' }); }
  L.col(s0 - 0.15, s0 + 0.15, df - 0.3, df + 0.15, YC, YCL, 'wall'); L.col(s1 - 0.15, s1 + 0.15, df - 0.3, df + 0.15, YC, YCL, 'wall');
  // glass fronts (sill + glass) either side of the door, lintel + fascia band over everything
  for (const [a, b] of [[s0 + 0.15, d0], [d1, s1 - 0.15]]) {
    if (b - a < 0.2) continue;
    L.box('mstn', a, b, df - 0.08, df + 0.08, YC, SILL, { color: 0x4a4f55, skip: 'd' });
    L.pane('glass', a, b, df, SILL, FRONT_TOP, 0xffffff);
    L.col(a, b, df - 0.1, df + 0.1, YC, FRONT_TOP, 'wall');
  }
  for (const s of [d0, d1]) L.box('metal', s - 0.04, s + 0.04, df - 0.05, df + 0.05, YC, FRONT_TOP, { color: 0xb8bcc2, skip: 'd' });
  L.box('mstn', s0 + 0.15, s1 - 0.15, df - 0.1, df + 0.1, FRONT_TOP, YCL, { color: 0x2a2d31, skip: 'ud' });
  L.sign(rows, u.shop, s0 + 0.35, s1 - 0.35, df + 0.11, -3.3, -2.35);
  L.box('lamp', s0 + 0.5, s1 - 0.5, df + 0.1, df + 0.4, -2.34, -2.3, { color: 0xfff0d0, skip: 'd' });
  // shop floor tint + ceiling lamps inside
  const tint = [0xd9cdb8, 0xc7d3da, 0xdccdd6, 0xcfdccd, 0xe0d6bd][u.seed % 5];
  L.box('mstn', s0 + 0.15, s1 - 0.15, 0.0, df - 0.1, YC, YC + FLOOR_T, { color: tint, skip: 'dnsew' });
  L.box('lamp', s0 + 0.8, s1 - 0.8, 1.0, 1.5, YCL - 0.05, YCL, { color: 0xfff6e0, skip: 'u' });
  L.box('lamp', s0 + 0.8, s1 - 0.8, 2.0, 2.4, YCL - 0.05, YCL, { color: 0xfff6e0, skip: 'u' });
  // blade sign on the left pier
  L.box('lamp', s0 - 0.06, s0 + 0.06, df + 0.15, df + 0.75, -3.2, -2.0, { color: [0xff5a4a, 0x4aa8ff, 0xffc83a, 0x4acf7a, 0xd070ff, 0xff7fb0][u.seed % 6], skip: 'd' });
  // fittings by category (all inside d < df - 0.2)
  const wall = (c0, c1, h, color, depth = 0.55) => { L.box('mstn', c0, c1, 0.02, depth, YC, YC + h, { color, skip: 'd' }); L.col(c0, c1, 0.02, depth, YC, YC + h, 'prop'); };
  const goods = (c0, c1, y, hh, depth0 = 0.55, depth1 = 0.8, n = 0) => {
    const k = Math.max(2, Math.floor((c1 - c0) / 0.5));
    for (let i = 0; i < k; i++) L.box('mstn', c0 + i * (c1 - c0) / k + 0.04, c0 + (i + 1) * (c1 - c0) / k - 0.04, depth0, depth1, y, y + hh * (0.6 + 0.4 * r()), { color: GOOD[Math.floor(r() * GOOD.length)], skip: 'd' });
    void n;
  };
  const inner0 = s0 + 0.3, inner1 = s1 - 0.3;
  if (cat === 'food') {
    wall(inner0, inner1, 2.2, 0x6a4a30, 0.35);
    L.box('lamp', inner0 + 0.3, inner1 - 0.3, 0.36, 0.4, YC + 1.4, YC + 2.1, { color: 0xffd9a0, skip: 'd' });   // menu board
    const side = r() < 0.5;
    const c0 = side ? inner0 : inner1 - 2.4, c1 = c0 + 2.4;
    L.box('mstn', c0, c1, 1.0, 1.7, YC, YC + 1.0, { color: 0xc9b896, skip: 'd' }); L.col(c0, c1, 1.0, 1.7, YC, YC + 1.0, 'prop');
    L.box('mstn', c0 - 0.02, c1 + 0.02, 0.95, 1.75, YC + 1.0, YC + 1.06, { color: 0x2f3338, skip: 'd' });
    for (let i = 0; i < 3; i++) { const x = c0 + 0.4 + i * 0.8; L.box('mstn', x - 0.18, x + 0.18, 2.0, 2.36, YC, YC + 0.5, { color: 0xb33a2e, skip: 'd' }); }
  } else if (cat === 'conv') {
    wall(inner0, inner1, 2.0, 0xdadfe3, 0.5);
    goods(inner0 + 0.1, inner1 - 0.1, YC + 0.4, 0.4); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.0, 0.4); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.6, 0.35);
    const sc = (inner0 + inner1) / 2;
    L.box('mstn', sc - 1.2, sc + 1.2, 1.3, 1.8, YC, YC + 1.5, { color: 0xcfd3d6, skip: 'd' }); L.col(sc - 1.2, sc + 1.2, 1.3, 1.8, YC, YC + 1.5, 'prop');
    goods(sc - 1.1, sc + 1.1, YC + 0.5, 0.3, 1.32, 1.5); goods(sc - 1.1, sc + 1.1, YC + 1.0, 0.3, 1.32, 1.5);
    L.box('lamp', inner1 - 1.4, inner1 - 0.1, 0.55, 0.6, YC + 0.3, YC + 1.9, { color: 0xd8f0ff, skip: 'd' });   // fridge
  } else if (cat === 'fashion') {
    for (let i = 0; i < 3; i++) { const x = inner0 + 0.6 + i * Math.max(0.8, (inner1 - inner0 - 1.2) / 2); L.box('metal', x - 0.5, x + 0.5, 1.0 + i * 0.3, 1.04 + i * 0.3, YC + 1.6, YC + 1.65, { color: 0xb8bcc2, skip: 'd' }); goods(x - 0.5, x + 0.5, YC + 0.6, 1.0, 0.95 + i * 0.3, 1.1 + i * 0.3); L.col(x - 0.5, x + 0.5, 0.95 + i * 0.3, 1.12 + i * 0.3, YC, YC + 1.65, 'prop'); }
    wall(inner0, inner1, 2.0, 0xe7e1d6, 0.3);
    goods(inner0, inner1, YC + 0.4, 1.4, 0.3, 0.45);
  } else if (cat === 'phone') {
    for (const dx of [0.2, 0.6]) { L.box('mstn', inner0 + 0.3, inner1 - 0.3, 0.9 + dx * 2, 1.4 + dx * 2, YC, YC + 0.9, { color: 0xe9ecef, skip: 'd' }); L.col(inner0 + 0.3, inner1 - 0.3, 0.9 + dx * 2, 1.4 + dx * 2, YC, YC + 0.9, 'prop'); }
    L.box('lamp', inner0 + 0.3, inner1 - 0.3, 0.9, 1.4, YC + 0.9, YC + 0.93, { color: 0x6ec8ff, skip: 'd' });
    wall(inner0, inner1, 2.1, 0x2f3338, 0.3);
    L.box('lamp', inner0 + 0.2, inner1 - 0.2, 0.31, 0.34, YC + 1.2, YC + 1.9, { color: 0x6ec8ff, skip: 'd' });
  } else if (cat === 'pharm') {
    wall(inner0, inner1, 2.3, 0xeef2f0, 0.5);
    goods(inner0 + 0.1, inner1 - 0.1, YC + 0.5, 0.35); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.1, 0.35); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.7, 0.3);
    L.box('lamp', (inner0 + inner1) / 2 - 0.3, (inner0 + inner1) / 2 + 0.3, 0.52, 0.56, YC + 2.35, YC + 2.95, { color: 0x3de07a, skip: 'd' });
    L.box('mstn', inner0 + 0.3, inner0 + 2.0, 1.4, 1.9, YC, YC + 1.0, { color: 0xffffff, skip: 'd' }); L.col(inner0 + 0.3, inner0 + 2.0, 1.4, 1.9, YC, YC + 1.0, 'prop');
  } else if (cat === 'bakery') {
    wall(inner0, inner1, 2.0, 0xc9a06b, 0.4);
    goods(inner0 + 0.1, inner1 - 0.1, YC + 0.9, 0.3, 0.42, 0.7); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.5, 0.3, 0.42, 0.7);
    L.box('mstn', inner0 + 0.2, inner1 - 0.2, 1.3, 1.9, YC, YC + 1.0, { color: 0xf3e6cf, skip: 'd' }); L.col(inner0 + 0.2, inner1 - 0.2, 1.3, 1.9, YC, YC + 1.0, 'prop');
    L.box('lamp', inner0 + 0.3, inner1 - 0.3, 1.35, 1.85, YC + 1.0, YC + 1.04, { color: 0xffd9a0, skip: 'd' });
    goods(inner0 + 0.4, inner1 - 0.4, YC + 1.04, 0.2, 1.4, 1.7);
  } else {
    wall(inner0, inner1, 2.2, 0x8a6a46, 0.4);
    goods(inner0 + 0.1, inner1 - 0.1, YC + 0.6, 0.35, 0.42, 0.7); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.3, 0.35, 0.42, 0.7); goods(inner0 + 0.1, inner1 - 0.1, YC + 1.9, 0.3, 0.42, 0.7);
    L.box('mstn', (inner0 + inner1) / 2 - 0.8, (inner0 + inner1) / 2 + 0.8, 1.4, 2.0, YC, YC + 0.8, { color: 0xcfd3d6, skip: 'd' }); L.col((inner0 + inner1) / 2 - 0.8, (inner0 + inner1) / 2 + 0.8, 1.4, 2.0, YC, YC + 0.8, 'prop');
  }
}

// ------------------------------------------------------------------ interior (one ~56 m chunk of one leg)
function* buildChunk(api, ctxx, S, chunk, units) {
  const { rows } = ctxx;
  const r = mulberry32(chunk.seed);
  const rect = chunk.rect, ax = rect.ax;
  const [a, b] = chunk.range;                         // along the leg axis
  const cc = ax === 'x' ? (rect.z0 + rect.z1) / 2 : (rect.x0 + rect.x1) / 2;
  if (rect.kind === 'room') { buildLobbyInterior(api, { ...rect.info, lobbyRow: ROW_LOBBY + (LOBBY_KIND[rect.info.G.lot.use] ?? 3) }, rows); return; }
  const holes = rect.roofHoles || [], clears = rect.hubClear || [];
  const hitR = (list, x0, x1, z0, z1, m = 0) => list.some((h) => x0 < h.x1 + m && x1 > h.x0 - m && z0 < h.z1 + m && z1 > h.z0 - m);
  const lampAt = (s, v, hl = 1.0) => { if (holes.length && (ax === 'x' ? hitR(holes, s - hl, s + hl, cc + v - 0.3, cc + v + 0.3) : hitR(holes, cc + v - 0.3, cc + v + 0.3, s - hl, s + hl))) return; if (ax === 'x') api.box('lamp', s - hl, YCL - 0.05, cc + v - 0.25, s + hl, YCL, cc + v + 0.25, { color: 0xfff6e0, skip: 'u' }); else api.box('lamp', cc + v - 0.25, YCL - 0.05, s - hl, cc + v + 0.25, YCL, s + hl, { color: 0xfff6e0, skip: 'u' }); };
  const flat = (s0, s1, v0, v1, y0, y1, color, mat = 'mstn', o = {}) => { if (ax === 'x') api.box(mat, s0, y0, cc + v0, s1, y1, cc + v1, { color, ...o }); else api.box(mat, cc + v0, y0, s0, cc + v1, y1, s1, { color, ...o }); };
  const col = (s0, s1, v0, v1, y0, y1, role = 'prop') => { if (ax === 'x') api.addCollider({ minX: s0, maxX: s1, minZ: cc + v0, maxZ: cc + v1, y0, y1, role }); else api.addCollider({ minX: cc + v0, maxX: cc + v1, minZ: s0, maxZ: s1, y0, y1, role }); };
  // ceiling lamps (two rows) + floor guide stripe
  const lv = rect.kind === 'corr' ? 0.9 : 1.8;
  for (let s = a + 2; s < b - 1; s += 4) { lampAt(s, -lv); lampAt(s, lv); }
  flat(a, b, -0.12, 0.12, YC, YC + FLOOR_T, 0xc9b896, 'mstn', { skip: 'dnsew' });
  for (let s = a + 1; s < b - 3; s += 8) if (!(clears.length && (ax === 'x' ? hitR(clears, s, s + 3.2, cc - 1, cc + 1) : hitR(clears, cc - 1, cc + 1, s, s + 3.2)))) flat(s, s + 3.2, -0.45, 0.45, YC, YC + FLOOR_T * 0.7, 0xd8dde1, 'mstn', { skip: 'dnsew' });
  if (rect.kind === 'corr') {      // office basement corridor: one hanging board (metro direction one way, lobby the other)
    if (b - a > 8) {
      const s = (a + b) / 2, td = rect.tdir || [1, 0], sgn = ax === 'x' ? td[0] : td[1];
      const rowT = rows.stn[S.id], rowL = ROW_TOLOBBY;
      signBoard(api, rows, ax, s, cc - 1.5, cc + 1.5, -3.7, -3.1, sgn > 0 ? rowL : rowT, sgn > 0 ? rowT : rowL);
    }
    return;
  }
  yield;
  // shop units whose centre lies in this chunk
  const rowsMine = units.filter((u) => {
    const m = (u.s0 + u.s1) / 2, w = u.w;
    const onThis = ax === 'x' ? (w.ax === 'x' && (Math.abs(w.c - rect.z0) < 0.01 || Math.abs(w.c - rect.z1) < 0.01)) : (w.ax === 'z' && (Math.abs(w.c - rect.x0) < 0.01 || Math.abs(w.c - rect.x1) < 0.01));
    return onThis && m >= a && m < b;
  });
  const frames = new Map();
  const GOOD = GOODS;
  let n = 0;
  for (const u of rowsMine) {
    let L = frames.get(u.w); if (!L) frames.set(u.w, L = wallFrame(api, u.w));
    unitInterior(L, rows, u, mulberry32(u.seed), GOOD);
    if ((++n & 3) === 0) yield;
  }
  yield;
  // piers carry a hanging planter / benches in front of the glass: benches + planters on the pier positions, alternating sides
  let k = 0;
  const seen = new Set();
  for (const u of rowsMine) {
    const L = frames.get(u.w); if (!L) continue;
    const key = u.w.c.toFixed(1) + ':' + u.s1.toFixed(1); if (seen.has(key)) continue; seen.add(key);
    if (u.s1 - u.s0 > 4 && (++k % 3) === 0) {
      const s = u.s1, bench = (k % 6) === 0;
      if (bench) {
        L.box('mstn', s - 0.8, s + 0.8, DEPTH - 0.9, DEPTH - 0.4, YC, YC + 0.45, { color: 0x8a6a46, skip: 'd' }); L.box('mstn', s - 0.8, s + 0.8, DEPTH - 0.45, DEPTH - 0.4, YC + 0.45, YC + 0.95, { color: 0x8a6a46, skip: 'd' });
        L.col(s - 0.8, s + 0.8, DEPTH - 0.9, DEPTH - 0.4, YC, YC + 0.95, 'prop');
      } else {
        L.box('mstn', s - 0.45, s + 0.45, DEPTH - 1.0, DEPTH - 0.2, YC, YC + 0.5, { color: 0xb9b3a4, skip: 'd' });
        L.box('mstn', s - 0.4, s + 0.4, DEPTH - 0.95, DEPTH - 0.25, YC + 0.5, YC + 1.4, { color: 0x3f8f4a, skip: 'd' });
        L.box('mstn', s - 0.3, s + 0.3, DEPTH - 0.85, DEPTH - 0.35, YC + 1.4, YC + 1.8, { color: 0x5aae5e, skip: 'd' });
        L.col(s - 0.45, s + 0.45, DEPTH - 1.0, DEPTH - 0.2, YC, YC + 1.4, 'prop');
      }
    }
  }
  yield;
  // central planters (every ~28 m) leaving > 4 m clear on both sides
  for (let s = a + 14 + (chunk.seed % 5); s < b - 4; s += 28) {
    const px = ax === 'x' ? s : cc, pz = ax === 'x' ? cc : s;
    if (S.rects.some((o) => o !== rect && px > o.x0 - 9 && px < o.x1 + 9 && pz > o.z0 - 9 && pz < o.z1 + 9)) continue;   // keep crossings and stair openings clear
    if (clears.length && hitR(clears, px - 1, px + 1, pz - 1, pz + 1, 2)) continue;   // hub stair clear zone
    if (S.exits.some((e) => px > e.foot.x0 - 8 && px < e.foot.x1 + 8 && pz > e.foot.z0 - 8 && pz < e.foot.z1 + 8)) continue;
    flat(s - 0.8, s + 0.8, -0.8, 0.8, YC, YC + 0.45, 0xb9b3a4, 'mstn', { skip: 'd' });
    flat(s - 0.7, s + 0.7, -0.7, 0.7, YC + 0.45, YC + 1.2, 0x3f8f4a, 'mstn', { skip: 'd' });
    flat(s - 0.45, s + 0.45, -0.45, 0.45, YC + 1.2, YC + 1.9, 0x5aae5e, 'mstn', { skip: 'd' });
    col(s - 0.8, s + 0.8, -0.8, 0.8, YC, YC + 1.9, 'prop');
  }
  // wayfinding boards: one per chunk, facing the walkers heading towards the station (face A) / away (face B = mall name)
  if (b - a > 20) {
    let s = (a + b) / 2 + (r() - 0.5) * 6;
    if (clears.length && (ax === 'x' ? hitR(clears, s - 0.3, s + 0.3, cc - 2, cc + 2, 3) : hitR(clears, cc - 2, cc + 2, s - 0.3, s + 0.3, 3))) s = -1e9;
    // direction towards the station along the leg axis
    let towards;
    if (ax === 'x') towards = rect.x0 > S.cx ? -1 : 1; else towards = s > S.cz ? -1 : 1;
    // the face visible to somebody walking towards the station looks AWAY from the station: normal = -towards
    const rowT = rows.stn[S.id];
    if (s < -1e8) { /* inside the hub clear zone */ }
    else if (ax === 'x') signBoard(api, rows, 'x', s, cc - 1.6, cc + 1.6, -3.7, -3.1, towards < 0 ? rowT : ROW_MALL, towards < 0 ? ROW_MALL : rowT);
    else signBoard(api, rows, 'z', s, cc - 1.6, cc + 1.6, -3.7, -3.1, towards < 0 ? rowT : ROW_MALL, towards < 0 ? ROW_MALL : rowT);
  }
  // 中央站 hub: wayfinding boards just outside the clear zone of the hall stair (south of it facing the walkers heading north, north of it facing those heading south)
  if (ax === 'z' && clears.length) {
    const h = clears[0], zs = [[h.z1 + 3, 1], [h.z0 - 3, -1]];
    for (const [zb, dir] of zs) if (zb >= a && zb < b) signBoard(api, rows, 'z', zb, cc - 1.6, cc + 1.6, -3.7, -3.1, dir > 0 ? ROW_HUB : ROW_HUB + 1, dir > 0 ? ROW_HUB : ROW_HUB + 1);
  }
  // EXIT boards above the stair openings in this chunk
  for (const e of S.exits) {
    const wallX = e.e > 0 ? e.r.x1 : e.r.x0;
    if (e.r !== rect || e.zc < a - 0.5 || e.zc >= b + 0.5) continue;
    const L = wallFrame(api, { ax: 'z', c: wallX, inw: e.e > 0 ? -1 : 1 });
    L.box('mstn', e.zc - e.cw / 2 - 0.05, e.zc - e.cw / 2 + 0.03, 0.25, 0.3, -3.4, YCL, { color: C.dark, skip: 'ud' });
    L.box('mstn', e.zc + e.cw / 2 - 0.03, e.zc + e.cw / 2 + 0.05, 0.25, 0.3, -3.4, YCL, { color: C.dark, skip: 'ud' });
    L.sign(rows, ROW_EXIT, e.zc - e.cw / 2 - 0.05, e.zc + e.cw / 2 + 0.05, 0.31, -3.4, -2.9);
    L.box('lamp', e.zc - e.cw / 2, e.zc + e.cw / 2, 0.3, 0.5, -2.88, -2.85, { color: 0x9bffc4, skip: 'd' });
  }
}

// ------------------------------------------------------------------ registration
export function buildCityUndergroundStreets(ctx, H) {
  const plan = ctx.plan, t0 = performance.now();
  const L = metroStreetLayout(plan);
  if (!L.stations.length) return;
  const rows = ensureAtlas(ctx, H, L);
  const stats = { stations: 0, length: 0, units: 0, exits: 0, chunks: 0, perStation: {} };
  let ci = 0;
  for (const S of L.stations) {
    const units = planUnits(S, 0x9e3779b1 ^ (S.cx * 31 + 7));
    // shell: one permanent entry per station (merged into the 480 m shell chunks)
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, len = 0;
    for (const r of S.rects) { minX = Math.min(minX, r.x0); maxX = Math.max(maxX, r.x1); minZ = Math.min(minZ, r.z0); maxZ = Math.max(maxZ, r.z1); len += Math.max(r.x1 - r.x0, r.z1 - r.z0); }
    for (const e of S.exits) { minX = Math.min(minX, e.foot.x0); maxX = Math.max(maxX, e.foot.x1); minZ = Math.min(minZ, e.foot.z0); maxZ = Math.max(maxZ, e.foot.z1); }
    H.register({
      id: 'ugs:' + S.id, kind: 'undergroundStreet', stationIds: [S.id], lotIds: (S.links || []).filter((k) => k.G.kind !== 'compound').map((k) => k.G.lot.id),   // (compounds keep the scene-cut interiors of their other podium shops)   // lobby lots: their old shop / station doors are open doorways now (no scene-cut interior)

      bounds: { minX, maxX, minZ, maxZ, y0: YSL, y1: 6 }, meta: { stationId: S.id, rects: S.rects.length, exits: S.exits.length },
      buildShell: (api) => buildShell(api, S, L, rows),
    });
    // interiors: chunks of <= CHUNK m along each leg
    for (const r of S.rects) {
      const ax = r.ax, lo = ax === 'x' ? r.x0 : r.z0, hi = ax === 'x' ? r.x1 : r.z1, nCh = Math.max(1, Math.round((hi - lo) / CHUNK)), step = (hi - lo) / nCh;
      for (let i = 0; i < nCh; i++) {
        const a = lo + i * step, b = a + step, chunk = { rect: r, range: [a, b], seed: (ci * 2654435761 + 12345) >>> 0 };
        const bounds = ax === 'x' ? { minX: a, maxX: b, minZ: r.z0 - 0.4, maxZ: r.z1 + 0.4, y0: YSL, y1: YCL } : { minX: r.x0 - 0.4, maxX: r.x1 + 0.4, minZ: a, maxZ: b, y0: YSL, y1: YCL };
        const ctxx = { rows };
        H.register({
          id: `ugs:${S.id}:i${ci++}`, kind: 'undergroundStreet', stationIds: [S.id], bounds, streamRadius: 100, disposeRadius: 140,
          buildInterior: (api) => buildChunk(api, ctxx, S, chunk, units),
        });
        stats.chunks++;
      }
    }
    stats.stations++; stats.length += len; stats.units += units.length; stats.exits += S.exits.length;
    stats.perStation[S.id] = { length: Math.round(len), units: units.length, exits: S.exits.length, rects: S.rects.length };
  }
  H.undergroundStats = stats;
  console.info(`[hollow underground streets] ${stats.stations} stations, ${Math.round(stats.length)} m of street, ${stats.units} shop units, ${stats.exits} exits, ${stats.chunks} interior chunks, ${(performance.now() - t0).toFixed(0)} ms`);
}
