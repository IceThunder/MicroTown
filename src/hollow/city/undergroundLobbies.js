// Office basement links, geometry: ground-floor lobby (hollow, cut out of the building's solid ground floor) + stair / escalator pair +
// basement lobby (lift lobby). Layout (rects, corridor, lobby frame) comes from undergroundLayout.js / undergroundLinks.js.
//   local lobby frame: u along the facade (lobby centre = 0, +-HW), w = depth from the facade plane inwards (0 = street side, D = back wall)
//   shell (permanent): solid ground-floor pieces around the lobby, front wall (glass, 3 m open door at the plan door position), ceiling slab,
//                      inner wall panels, floor carpet, stairwell rails, stair + escalator steps ('stair' colliders, risers <= 0.19)
//   interior (streamed): lamps, reception desk + sign, sofas, planters, lift doors (decoration), wayfinding signs
import { UG } from './undergroundLayout.js';
import { LOB } from './undergroundLinks.js';

const { YC, YCL, YSL } = UG;
const K = { stone: 0xd9d4c8, panel: 0xe8e4da, carpet: 0x8a8f96, ceil: 0xf4f2ec, dark: 0x2a2d31, metal: 0xb8bcc2, step: 0xcfd3d6, riser: 0xaeb4ba, escal: 0x3a3f45, desk: 0x6a4a30, floorB: 0xb4a894 };
const GOODS = [0x3f8f4a, 0x5aae5e];

export function lobbyHelpers(api, G) {
  const F = G.F;
  const R = (u0, u1, w0, w1) => F.rect(G.lc + u0, G.lc + u1, G.zf - w1, G.zf - w0);
  const toXZ = (u, w) => [F.wx(G.lc + u, G.zf - w), F.wz(G.lc + u, G.zf - w)];
  return {
    R, toXZ,
    box(mat, u0, u1, w0, w1, y0, y1, o) { const r = R(u0, u1, w0, w1); api.box(mat, r.x0, y0, r.z0, r.x1, y1, r.z1, o); },
    col(u0, u1, w0, w1, y0, y1, role = 'wall') { const r = R(u0, u1, w0, w1); api.addCollider({ minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1, y0, y1, role }); },
    /** vertical quad centred at local (u,w), facing local normal (nu,nw) (world: nu * dirU - nw * dirFront ... computed from the frame), width x [y0,y1] */
    sign(rows, row, u, w, nu, nw, width, y0, y1, outwardFront = false) {
      const dU = F.dirU, dF = F.dirFront;
      let n = [nu * dU[0] - nw * dF[0], nu * dU[1] - nw * dF[1]];
      if (outwardFront) n = [dF[0], dF[1]];
      const [px, pz] = toXZ(u, w), right = [n[1], -n[0]], hw = width / 2;
      const uv = rows.uv(row), uvs = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
      api.quad('ugsign', [[px - right[0] * hw, y0, pz - right[1] * hw], [px + right[0] * hw, y0, pz + right[1] * hw], [px + right[0] * hw, y1, pz + right[1] * hw], [px - right[0] * hw, y1, pz - right[1] * hw]], [n[0], 0, n[1]], 0xffffff, uvs);
    },
  };
}

/** world rect minus a hole */
function sub(r, h) {
  if (h.x1 <= r.x0 || h.x0 >= r.x1 || h.z1 <= r.z0 || h.z0 >= r.z1) return [r];
  const out = [];
  if (h.x0 > r.x0) out.push({ x0: r.x0, x1: h.x0, z0: r.z0, z1: r.z1 });
  if (h.x1 < r.x1) out.push({ x0: h.x1, x1: r.x1, z0: r.z0, z1: r.z1 });
  const m0 = Math.max(r.x0, h.x0), m1 = Math.min(r.x1, h.x1);
  if (h.z0 > r.z0) out.push({ x0: m0, x1: m1, z0: r.z0, z1: h.z0 });
  if (h.z1 < r.z1) out.push({ x0: m0, x1: m1, z0: h.z1, z1: r.z1 });
  return out.filter((q) => q.x1 - q.x0 > 1e-4 && q.z1 - q.z0 > 1e-4);
}

// ------------------------------------------------------------------ shell
export function buildLobbyShell(api, info, rows) {
  const G = info.G, H = lobbyHelpers(api, G), cut = G.cut, HW = G.HW, D = G.D, FT = LOB.FT, du = G.du, GT = G.glass, du0 = G.du0, dw = G.dw, grand = G.kind === 'super';
  // solid ground-floor pieces around the lobby (visuals only: the building registry owns their colliders)
  const stone = [0xd9d4c8, 0xcfd3d6, 0xddd2bf, 0xc9ced2][info.link.lotId % 4];
  for (const q of info.carve) api.box('wall', q.x0, 0, q.z0, q.x1, cut, q.z1, { color: stone, skip: 'ud' });   // (compound / supertall: the host mass draws its own skin, no carve visuals)
  // inner panels + ceiling + carpet
  const panel = (u0, u1, w0, w1) => H.box('mstn', u0, u1, w0, w1, 0, cut - 0.15, { color: K.panel, skip: 'ud' });
  panel(-HW, -HW + 0.06, FT, D); panel(HW - 0.06, HW, FT, D); panel(-HW, HW, D - 0.06, D);
  H.box('mstn', -HW, HW, 0, D, cut - 0.15, cut, { color: K.ceil, skip: 'unsew' });
  const carpetRects = sub(H.R(-HW, HW, FT, D), G.well);
  for (const q of carpetRects) api.box('mstn', q.x0, 0, q.z0, q.x1, 0.03, q.z1, { color: K.carpet, skip: 'dnsew' });
  // front wall: glass with a 3 m open door at the plan door position, sill 0.5, header band, mullions
  const dl = du - 1.5, dr = du + 1.5;
  const glassSeg = (a, b) => {
    if (b - a < 0.2) return;
    H.box('mstn', a, b, 0, FT, 0, 0.5, { color: 0x4a4f55, skip: 'd' });
    const r0 = H.R(a, b, 0.15, 0.15);
    const p = G.F.dirFront;
    const n = [p[0], 0, p[1]];
    api.quad('glass', [[r0.x0, 0.5, r0.z0], [r0.x1, 0.5, r0.z1], [r0.x1, GT, r0.z1], [r0.x0, GT, r0.z0]], n, 0xffffff);
    H.col(a, b, 0, FT, 0, GT);
    const nm = Math.max(0, Math.round((b - a) / 2.4) - 1);
    for (let i = 1; i <= nm; i++) { const m = a + (b - a) * i / (nm + 1); H.box('metal', m - 0.04, m + 0.04, 0.05, 0.25, 0.5, GT, { color: K.metal }); }
  };
  H.box('mstn', -HW, -HW + 0.4, 0, FT, 0, cut, { color: stone }); H.col(-HW, -HW + 0.4, 0, FT, 0, cut);
  H.box('mstn', HW - 0.4, HW, 0, FT, 0, cut, { color: stone }); H.col(HW - 0.4, HW, 0, FT, 0, cut);
  glassSeg(-HW + 0.4, dl); glassSeg(dr, HW - 0.4);
  for (const s of [dl, dr]) H.box('metal', s - 0.06, s + 0.06, 0, FT + 0.1, 0, GT, { color: 0x30343a });
  H.box('mstn', -HW + 0.4, HW - 0.4, 0, FT, GT, cut, { color: stone, skip: 'd' });
  H.box('lamp', dl, dr, 0.3, 0.45, GT - 0.05, GT, { color: 0xfff0d0, skip: 'u' });
  if (grand) H.box('lamp', -HW + 0.6, HW - 0.6, 0.3, 0.45, GT - 0.05, GT, { color: 0xfff0d0, skip: 'u' });
  H.sign(rows, info.lobbyRow, du, -0.03, 0, 0, grand ? 6.0 : 4.0, GT + 0.1, GT + 0.1 + (grand ? 1.125 : 0.75), true);            // lobby name above the door, facing the street
  // --- stairwell: stair (2.0 m) + escalator (1.1 m), descent towards -u; well u in [-5, 4], depth w in [6.3, 10.3]
  const ut = 4 + du0, N = LOB.SN, T = LOB.ST, R = (0 - YC) / N, NE = LOB.EN, TE = LOB.ET, RE = (0 - YC) / NE;
  for (let k = 1; k <= N; k++) {
    const u0 = ut - k * T, u1 = ut - (k - 1) * T, y = -k * R;
    H.box('mstn', u0, u1, 7.9 + dw, 9.9 + dw, YSL, y, { color: K.riser, top: K.step, skip: 'd' });
    H.col(u0, u1, 7.9 + dw, 9.9 + dw, YSL, y, 'stair');
  }
  for (let k = 1; k <= NE; k++) {
    const u0 = ut - k * TE, u1 = ut - (k - 1) * TE, y = -k * RE;
    H.box('mstn', u0, u1, 6.55 + dw, 7.65 + dw, YSL, y, { color: K.escal, top: (k % 2 ? 0x555b62 : 0x484e55), skip: 'd' });
    H.col(u0, u1, 6.55 + dw, 7.65 + dw, YSL, y, 'stair');
  }
  // balustrades: lobby side rail (glass + hand rail), divider between the flights, end cap at the back wall
  H.box('glass', -5 + du0, ut, 6.3 + dw, 6.34 + dw, 0.05, 1.05, { color: 0xffffff });
  H.box('metal', -5 + du0, ut, 6.28 + dw, 6.42 + dw, 1.05, 1.13, { color: K.metal });
  H.col(-5 + du0, ut, 6.28 + dw, 6.42 + dw, 0, 1.13);
  H.box('mstn', -4.9 + du0, ut, 7.65 + dw, 7.9 + dw, YSL, 1.1, { color: K.stone, skip: 'd' });
  H.col(-4.9 + du0, ut, 7.65 + dw, 7.9 + dw, YSL, 1.1);
  H.box('metal', -4.9 + du0, ut, 7.6 + dw, 7.95 + dw, 1.1, 1.16, { color: K.metal });
}

// ------------------------------------------------------------------ interior (lobby + basement lift lobby)
export function buildLobbyInterior(api, info, rows) {
  const G = info.G, H = lobbyHelpers(api, G), cut = G.cut, HW = G.HW, D = G.D, du0 = G.du0, dw = G.dw, grand = G.kind === 'super';
  const prop = (u0, u1, w0, w1, y0, y1) => H.col(u0, u1, w0, w1, y0, y1, 'prop');
  const lampG = (u, w, y, hl = 1.1) => H.box('lamp', u - hl, u + hl, w - 0.3, w + 0.3, y - 0.04, y, { color: 0xfff6e0, skip: 'u' });
  // ---- ground lobby
  for (const u of (grand ? [-7.5, -2.5, 2.5, 7.5] : [-4.5, 0, 4.5])) for (const w of (grand ? [2.5, 5.5, 8.5, 11.5] : [2.5, 5.2, 8.0])) { if (u > -5 + du0 - 0.5 && u < 4 + du0 + 0.5 && w > 6.3 + dw - 0.5) continue; lampG(u, w, cut - 0.15, grand ? 1.4 : 1.1); }
  // reception desk against the west wall behind the stairwell's foot (clear of the door lane and the way to the stair) + sign on the wall
  H.box('mstn', -HW + 0.1, -HW + 1.3, 6.4 + dw, 9.8 + dw, 0, 1.05, { color: K.desk, top: 0x2f3338, skip: 'd' }); prop(-HW + 0.1, -HW + 1.3, 6.4 + dw, 9.8 + dw, 0, 1.05);
  H.box('mstn', -HW + 0.1, -HW + 0.9, 6.5 + dw, 9.7 + dw, 1.05, 1.1, { color: 0x2f3338, skip: 'd' });
  H.box('lamp', -HW + 0.4, -HW + 0.9, 7.4 + dw, 8.0 + dw, 1.1, 1.4, { color: 0x6ec8ff, skip: 'd' });                       // screen
  H.sign(rows, rows.reception, -HW + 0.07, 8.1 + dw, 1, 0, 3.2, 2.3, 2.3 + 0.6);
  // sofa along the east wall + planters in the front corners (all outside the 3 m door lane, which is at most |u| <= 6 from the centre)
  H.box('mstn', HW - 1.1, HW - 0.1, 2.8, 5.0, 0, 0.45, { color: 0x56606a, skip: 'd' }); H.box('mstn', HW - 0.4, HW - 0.1, 2.8, 5.0, 0.45, 0.95, { color: 0x56606a, skip: 'd' });
  prop(HW - 1.1, HW - 0.1, 2.8, 5.0, 0, 0.95);
  for (const [u, w] of [[HW - 0.6, 0.9], [-HW + 0.6, 0.9], [-HW + 0.6, 4.6]]) {
    H.box('mstn', u - 0.35, u + 0.35, w - 0.35, w + 0.35, 0, 0.5, { color: 0xb9b3a4, skip: 'd' });
    H.box('mstn', u - 0.3, u + 0.3, w - 0.3, w + 0.3, 0.5, 1.5, { color: GOODS[0], skip: 'd' });
    H.box('mstn', u - 0.22, u + 0.22, w - 0.22, w + 0.22, 1.5, 1.9, { color: GOODS[1], skip: 'd' });
    prop(u - 0.35, u + 0.35, w - 0.35, w + 0.35, 0, 1.9);
  }
  // lifts on the back wall right of the stair top (decoration: frame + closed doors + call lamp)
  for (const u of [5.0 + du0, 6.2 + du0]) lift(H, u, D - 0.04, -1, 0, 2.3);
  // wayfinding: "Metro / Underground mall" above the stair
  H.sign(rows, rows.toMetro, -0.5 + du0, D - 0.04, 0, -1, 4.2, 2.4, 2.4 + 0.79);
  // ---- basement lift lobby (y = -6)
  for (const u of (grand ? [-7.5, -5, -2.5, 0, 2.5, 5, 7.5] : [-5, -2.5, 0, 2.5, 5])) lampG(u, 2.6, YCL - 0.05);
  if (D > 12) for (const u of (grand ? [-7.5, -2.5, 2.5, 7.5] : [-4.5, 0, 4.5])) { if (u > -5 + du0 - 0.5 && u < 4 + du0 + 0.5) continue; lampG(u, 9.0, YCL - 0.05, 1.4); }
  for (const u of [-5.2, -3.7, 3.7, 5.2]) lift(H, u, 0.3 + 0.02, 1, YC, 2.3);
  H.sign(rows, rows.toLobby, 0, 0.32, 0, 1, 4.0, YC + 3.0, YC + 3.0 + 0.75);
  H.box('mstn', -HW + 0.1, HW - 0.1, 0.8, 1.0, YC, YC + FLOOR, { color: 0xc9b896, skip: 'dnsew' });
  H.box('mstn', -4.7 + du0, 4 + du0, 5.6 + dw, 6.0 + dw, YC, YC + 0.03, { color: 0xc9b896, skip: 'dnsew' });
}
const FLOOR = 0.03;

/** decorative lift: dark frame, two light door leaves, call lamp; wall at w = w0 facing +w (dir=1) or -w (dir=-1) */
function lift(H, u, w, dir, y0, h) {
  const t = 0.12 * dir, w0 = Math.min(w, w + t), w1 = Math.max(w, w + t);
  H.box('mstn', u - 0.7, u + 0.7, w0, w1, y0, y0 + h + 0.1, { color: 0x30343a, skip: 'd' });
  const t2 = 0.16 * dir, a = Math.min(w, w + t2), b = Math.max(w, w + t2);
  H.box('metal', u - 0.6, u - 0.02, a, b, y0, y0 + h, { color: 0xc8ccd0 });
  H.box('metal', u + 0.02, u + 0.6, a, b, y0, y0 + h, { color: 0xc8ccd0 });
  const t3 = 0.2 * dir, c = Math.min(w, w + t3), d = Math.max(w, w + t3);
  H.box('lamp', u - 0.12, u + 0.12, c, d, y0 + h + 0.12, y0 + h + 0.26, { color: 0xff9a3a, skip: 'd' });
}
