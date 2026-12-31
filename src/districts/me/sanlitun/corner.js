// S10, the one five-cornered corner tower, after the photo of the entrance: a blue-violet face (se -> sw) with the raised lettering and an
// orange face (se -> e) of small glass cells between dark mullions, a yellow line turning the near corner, a triangular glass recess under
// that corner; the street face (e -> ne) and the plain north face towards the covered way carry the pixel pattern on over lit shopfronts.
// The glass wedge S10W leans on the west face (common wall without an opening).
// Five floors. The roof is an open frame: big grey beams at parapet height over a plant deck sunk 2 m, pixel-glass parapet all round.
// A walk-in lobby opens at L2 in the north face; above it, at L3, the closed café front on the corner terrace.
import { PAVILIONS, S10_LOBBY, GROUND, L2, L3 } from './layout.js';
import { C, inset, cap, at, ebox, equad, lit_ } from './geo.js';
import { raisedArt, shopSign } from './signs.js';
import { numberPlaque } from './common.js';
import { carvedColliders, lobbyRoom, lift, person } from './rooms.js';

const P_ = PAVILIONS.find(q => q.skin === 'tower');
const H = P_.h, ROWS = 19, APEX = GROUND + 0.27 * H, KINK = GROUND + 0.48 * H, LEAN = 2;   // parapet top, recess apex, where the far edge bends
const CELL = 1.45, DECK = H - 2;                                                          // cell width (about square), sunk roof deck
const CUT_BLUE = 2.6, CUT_ORANGE = 5;                                                       // base of the recess along each face
const SHOP = 4.6;                                                                         // head of the shopfronts on the street and north faces
// muted jewel tones as the glass shows them in the photo, and dark smoky panes among them
const VIOLET = [0x3e3470, 0x4b3f80, 0x58467e, 0x39406e, 0x5e4a82], BURNT = [0xb0662a, 0xa65628, 0xb47832, 0x8e4228, 0x983a34];
const BOTTLE = [0x2f5a3e, 0x3a6446, 0x4c6a38], PETROL = [0x28586a, 0x2f6470, 0x35566e], GREY = [0x63666c, 0x7e8086, 0x9a968e];
const SMOKY = [0x3a4a4c, 0x4a5a58, 0x58645c], PALE = 0xbcb6aa;
// the last metres of the street face, carried on by the wall towards S6 (amber, indigo, dark teal in equal parts)
const JOINT = [[0xc89038, 0xb87c34, 0xd4a450], [0x55568a, 0x6866a0, 0x4a4a78], [0x34706a, 0x468078, 0x2e625e]], JOINT_W = 4;
/** share of each family per face: [family, share], the rest is PALE */
const MIX = {
  blue: [[VIOLET, 0.68], [PETROL, 0.2], [GREY, 0.07], [BURNT, 0.05]],
  orange: [[BURNT, 0.76], [[0x7e2c44, 0x6e2a3a], 0.1], [VIOLET, 0.08], [GREY, 0.02]],
  other: [[VIOLET, 0.32], [BURNT, 0.26], [BOTTLE, 0.16], [PETROL, 0.14], [GREY, 0.08]],
  north: [[VIOLET, 0.3], [PETROL, 0.26], [GREY, 0.22], [BOTTLE, 0.14]],                  // the plain back: quiet tones
};

/** wall frame from plan point a to b; (ox,oz) says which way is out */
function frame(a, b, ox, oz) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len, s = tz * ox - tx * oz > 0 ? 1 : -1;
  return { ax: a[0], az: a[1], tx, tz, nx: s * tz, nz: -s * tx, len };
}
/** convex polygon [[u,y]...] cut to f(u,y) >= 0 (f linear) */
function clip(poly, f) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a[0], a[1]), fb = f(b[0], b[1]);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

export function buildTower(K) {
  const { far, gloss, glass, solid, lit, signs, col, pool, rng } = K;
  const p = P_, [nw, ne, ee, se, sw] = p.poly;
  const cx = p.poly.reduce((a, q) => a + q[0], 0) / 5, cz = p.poly.reduce((a, q) => a + q[1], 0) / 5;
  const out = (a, b) => [(a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cz];
  const face = (a, b) => frame(a, b, ...out(a, b));
  const blue = face(se, sw), orange = face(se, ee), street = face(ee, ne), north = face(ne, nw), west = face(nw, sw);
  // S10W covers the west face from nw as far as its own corner j: that part stays straight (no gap), only the free tail beyond j leans
  const j = PAVILIONS.find(q => q.skin === 'prism').poly[2];
  const party = face(nw, j), tail = face(j, sw);
  const P = (e, u, y, d = 0) => at(e, u, y, d);
  // what remains of each face: (u, y) half planes. The far edge of the blue face leans in low down, and the west tail follows it.
  const lean = (y) => Math.max(0, LEAN * (1 - (y - GROUND) / (KINK - GROUND)));
  const CUTS = new Map([
    [blue, [(u, y) => u / CUT_BLUE + (y - GROUND) / (APEX - GROUND) - 1, (u, y) => blue.len - LEAN + LEAN * (y - GROUND) / (KINK - GROUND) - u, (u) => blue.len - u]],
    [orange, [(u, y) => u / CUT_ORANGE + (y - GROUND) / (APEX - GROUND) - 1]],
    [street, [(u, y) => y - SHOP]],
    [north, [(u, y) => y - SHOP]],
    [party, []],
    [tail, []],
  ]);
  const onTail = (u, y, d) => {                              // west tail: from j to wherever the blue face ends at this height
    const q = P(blue, blue.len - lean(y), y), t = u / tail.len;
    return [j[0] + (q[0] - j[0]) * t + tail.nx * d, y, j[1] + (q[2] - j[1]) * t + tail.nz * d];
  };
  /** flat shape in face coordinates, trimmed by the face's cuts */
  const shape = (g, e, pts, d, col_) => {
    let q = pts;
    for (const f of CUTS.get(e)) { q = clip(q, f); if (q.length < 3) return; }
    const V = e === tail ? (v) => onTail(v[0], v[1], d) : (v) => P(e, v[0], v[1], d);
    let parts = [q];
    if (e === north) for (const h of HOLES) parts = parts.flatMap((r) => {
      const mid = clip(clip(r, (u) => u - h.u0), (u) => h.u1 - u);
      if (mid.length < 3) return [r];
      return [clip(r, (u) => h.u0 - u), clip(r, (u) => u - h.u1), clip(mid, (u, y) => h.y0 - y), clip(mid, (u, y) => y - h.y1)].filter(c => c.length >= 3);
    });
    for (const r of parts) for (let i = 1; i < r.length - 1; i++) g.tri(V(r[0]), V(r[i]), V(r[i + 1]), col_, e.nx, 0, e.nz);
  };
  // the lobby door in the north face: u along that face (from ne), door head
  const uAt = (x) => (x - north.ax) / north.tx, LB = S10_LOBBY, dx0 = LB.door.x - LB.door.w / 2, dx1 = LB.door.x + LB.door.w / 2;
  const DOOR = { u0: uAt(dx1), u1: uAt(dx0), x0: dx0, x1: dx1, y0: L2, y1: L2 + 3 };
  const CAFE = { u0: 0.3, u1: uAt(1396), y0: L3, y1: L3 + 3.3 };     // along the third-floor walk over hub and covered way
  const HOLES = [DOOR, CAFE];
  const box = (u0, u1, y0, y1) => [[u0, y0], [u1, y0], [u1, y1], [u0, y1]];
  const pick = (a) => a[Math.floor(rng() * a.length)];

  /** cell colour: f = height 0..1, bias = this column's own tone, so that vertical streaks show; rest = metres left to the face's end */
  const tone = (face, f, bias, rest) => {
    if (rng() < (face === 'blue' && f < 0.35 ? 0.3 : 0.18)) return pick(SMOKY);
    if (face === 'street' && rest < JOINT_W) return pick(JOINT[rng() < 0.4 ? bias % 3 : Math.floor(rng() * 3)]);
    const mix = MIX[face] || MIX.other;
    let r = rng() < 0.45 ? (bias % 10) / 10 + 0.05 : rng();                 // a column keeps leaning to one family
    for (const [fam, share] of mix) { if (r < share) return pick(fam); r -= share; }
    return PALE;
  };

  // a strict grid of slim mullions; the "pixels" are tinted panes inside it: about half of the cells hold two tones side by side
  const dy = (H - GROUND) / ROWS, mull = C(0x23252f);
  for (const [name, e] of [['blue', blue], ['orange', orange], ['street', street], ['north', north], ['west', party], ['west', tail]]) {
    const nu = Math.max(2, Math.round(e.len / CELL)), du = e.len / nu, front = name !== 'west', bias = Array.from({ length: nu }, () => Math.floor(rng() * 16));
    for (let j = 0; j < ROWS; j++) {
      const y0 = GROUND + j * dy, y1 = y0 + dy, f = (j + 0.5) / ROWS;
      for (let i = 0; i < nu; i++) {
        const u0 = i * du, split = front && rng() < 0.5 ? [0.33, 0.5, 0.67][Math.floor(rng() * 3)] : 1;
        for (const [a, b] of split < 1 ? [[0, split], [split, 1]] : [[0, 1]]) {
          const dim = (name === 'orange' && f < 0.2 ? 0.45 + 2 * f : 0.85 + rng() * 0.3) * (name === 'blue' ? 2.8 : name === 'orange' ? 2.3 : 1.9), own = rng();
          gloss.g = (own < 0.15 ? 0.7 : 0.12) * (front ? 1 : 0.6);
          shape(gloss, e, box(u0 + a * du, u0 + b * du, y0, y1), 0, C(tone(name, f, bias[i], e.len - (i + 0.5) * du), dim));
        }
      }
      shape(solid, e, box(0, e.len, y0 - 0.022, y0 + 0.022), 0.045, mull);
    }
    for (let i = 0; i <= nu; i++) shape(solid, e, box(Math.max(0, i * du - 0.022), Math.min(e.len, i * du + 0.022), GROUND, H), 0.04, mull);
  }
  gloss.g = 0;
  roof(K, p.poly, [blue, orange, street, north, west]);
  cafeFront(K, north, CAFE, 1410);
  shopfronts(K, street, 3, 3, p.no);
  shopfronts(K, north, 6, 16, null);

  // ---------- dusk: the lower half glows warm from inside (additive, night only, part of the light pools) ----------
  { const HALF = 0.5 * H;
    const sheet = (e, u0, u1, y0, y1, hex, k, v0, v1) => K.pools.quad(P(e, u0, y0, 0.015), P(e, u1, y0, 0.015), P(e, u1, y1, 0.015), P(e, u0, y1, 0.015), C(hex, k), e.nx, 0, e.nz, [0.5, v0, 0.5, v1]);
    sheet(street, 0.2, street.len - 0.2, SHOP, HALF, 0xffb864, 0.16, 0.58, 0.95);
    for (const [e, u0, u1] of [[blue, CUT_BLUE, blue.len - LEAN], [orange, CUT_ORANGE, orange.len]]) {
      sheet(e, u0, u1, GROUND, APEX, 0xffb864, 0.25, 0.5, 0.58); sheet(e, 0.2, u1, APEX, HALF + 3, 0xffb864, 0.25, 0.58, 0.95);
      const nu = Math.round(e.len / CELL), du = e.len / nu;
      for (let j = 0; j < 8; j++) for (let i = 0; i < nu; i++) {        // rooms: single cells brighter than the rest
        const a = i * du, y = GROUND + j * dy;
        if (a < u0 || a + du > u1 || rng() > 0.16 * (1 - j / 11)) continue;
        sheet(e, a + 0.08, a + du - 0.08, y + 0.08, y + dy - 0.08, rng() < 0.75 ? 0xffc47a : 0xfff0d0, 0.2 + rng() * 0.3, 0.5, 0.5);
      }
    }
  }
  // ---------- ground outline, core (shadow), colliders ----------
  const B = [P(blue, CUT_BLUE, 0)[0], P(blue, CUT_BLUE, 0)[2]], Cc = [P(orange, CUT_ORANGE, 0)[0], P(orange, CUT_ORANGE, 0)[2]];
  const swg = [P(blue, blue.len - LEAN, 0)[0], P(blue, blue.len - LEAN, 0)[2]];
  const ground = [nw, ne, ee, Cc, B, swg, j];
  // lobby: the room behind the north wall and the short way through it from the terrace
  const room = { x0: LB.x0, x1: LB.x1, z0: LB.z0, z1: LB.z1 }, way = { x0: DOOR.x0, x1: DOOR.x1, z0: LB.door.z - 0.2, z1: LB.z0 };
  carvedColliders(col, ground, GROUND, L2 - 0.05, []);
  carvedColliders(col, ground, L2 - 0.05, DOOR.y1 + 0.05, [room, way]);
  carvedColliders(col, ground, DOOR.y1 + 0.05, H, []);
  col(room.x0, room.x1, room.z0, room.z1, L2 - 0.5, L2, 'floor');
  col(way.x0, way.x1, LB.door.z, LB.z0, L2 - 0.5, L2, 'floor');
  // shadow core; in the lobby's storey its walls stop at the room
  const core = inset(ground, 2.7), dark = C(0x23252c);
  const outside = (a, b) => {                                  // the stretches t of a -> b that are in neither free rectangle
    let keep = [[0, 1]];
    for (const r of [room, way]) {
      let t0 = 0, t1 = 1;
      for (const [k, lo, hi] of [[0, r.x0, r.x1], [1, r.z0, r.z1]]) {
        const d = b[k] - a[k] || 1e-9, p = (lo - 0.05 - a[k]) / d, q = (hi + 0.05 - a[k]) / d;
        t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      }
      if (t1 > t0) keep = keep.flatMap(([u, v]) => [[u, Math.min(v, t0)], [Math.max(u, t1), v]]).filter(([u, v]) => v - u > 0.001);
    }
    return keep;
  };
  for (let i = 0; i < core.length; i++) {
    const a = core[i], b = core[(i + 1) % core.length], at_ = (t, y) => [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t];
    for (const [y0, y1, spans] of [[GROUND, L2 - 0.05, [[0, 1]]], [L2 - 0.05, DOOR.y1 + 0.05, outside(a, b)], [DOOR.y1 + 0.05, DECK - 0.1, [[0, 1]]]])
      for (const [u, v] of spans) far.quad(at_(u, y0), at_(v, y0), at_(v, y1), at_(u, y1), dark, (a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz);
  }
  cap(far, core, DECK - 0.1, dark);
  lobby(K, north, DOOR, room, p.no);

  // ---------- the triangular glass recess at the near corner ----------
  const A = [se[0], APEX, se[1]], B3 = P(blue, CUT_BLUE, GROUND), C3 = P(orange, CUT_ORANGE, GROUND);
  const K2 = 1.67, I1 = P(blue, CUT_BLUE * K2, GROUND), I2 = P(orange, CUT_ORANGE * K2, GROUND);   // inner wall 1.8 m behind the base
  const T1 = [I1[0], APEX, I1[2]], T2 = [I2[0], APEX, I2[2]];
  const nx = (se[0] - cx) / Math.hypot(se[0] - cx, se[1] - cz), nz = (se[1] - cz) / Math.hypot(se[0] - cx, se[1] - cz);
  lit_(far, 1.3, () => {
    far.quad(I1, I2, T2, T1, C(0xd9b98a, 0.75), nx, 0, nz);
    far.quad(B3, I1, T1, A, C(0xc4a070, 0.6), blue.tx * -1 + orange.tx, 0, blue.tz * -1 + orange.tz);
    far.quad(C3, I2, T2, A, C(0xc4a070, 0.6), blue.tx - orange.tx, 0, blue.tz - orange.tz);
    far.tri(A, T1, T2, C(0xf0ddb8, 0.7), 0, -1, 0);
  });
  glass.tri(A, B3, C3, C(0xd6f1fb), nx, 0.5, nz);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const push = (q) => [q[0] + nx * 0.05, q[1], q[2] + nz * 0.05];
  const bar = (a, b, t) => far.beam(push(a), push(b), t, C(0x1b1d22));
  bar(A, B3, 0.22); bar(A, C3, 0.22); bar(B3, C3, 0.2);
  for (let i = 1; i < 7; i++) bar(lerp(B3, C3, i / 7), lerp(A, C3, i / 7), 0.09);
  for (const t of [0.34, 0.66]) bar(lerp(B3, A, t), lerp(C3, A, t), 0.08);
  for (let i = 0; i < 5; i++) {                              // mannequins on lit plinths
    const q = lerp(P(blue, CUT_BLUE * 1.3, GROUND), P(orange, CUT_ORANGE * 1.3, GROUND), 0.12 + i * 0.19), x = q[0], z = q[2], y = GROUND;
    const hex = [0xd8584a, 0x3f7fa8, 0xe7e2d6, 0xe7b23c, 0x2e2e33][i];
    lit.prism(x, z, y, y + 0.12, 0.4, 0.4, 8, C(0xfff0d8, 0.9));
    lit.prism(x, z, y + 0.12, y + 0.95, 0.11, 0.14, 4, C(0x45454d, 0.7), false, 0.78);
    lit.prism(x, z, y + 0.95, y + 1.65, 0.17, 0.27, 5, C(hex, 0.7), true, 0.6);
    lit.prism(x, z, y + 1.7, y + 1.98, 0.1, 0.12, 5, C(0xe8ddd0, 0.75));
  }

  // ---------- door in the lower blue face, about 40 % from the near corner ----------
  const du0 = blue.len * 0.4 - 1.6, du1 = blue.len * 0.4 + 1.6;
  ebox(solid, blue, du0, du1, GROUND, 3.4, -0.05, 0.1, C(0x101216));
  lit.quad(P(blue, du0 + 0.15, GROUND, 0.13), P(blue, du1 - 0.15, GROUND, 0.13), P(blue, du1 - 0.15, 3.15, 0.13), P(blue, du0 + 0.15, 3.15, 0.13), C(0xf3dcb0, 0.72), blue.nx, 0, blue.nz);
  for (const u of [du0 + 0.15, du0 + 1.05, du0 + 1.6, du0 + 2.15, du1 - 0.15]) ebox(solid, blue, u - 0.04, u + 0.04, GROUND, 3.15, 0.1, 0.17, C(0x23262c), { top: false, bottom: false });
  ebox(solid, blue, du0 - 0.2, du1 + 0.2, 3.4, 3.62, -0.05, 0.55, C(0x23262c));
  numberPlaque(K, blue, du1 + 1.6, p.no, 2.1, 0.12);
  numberPlaque(K, orange, orange.len - 3.6, p.no, 2.1, 0.12);

  // ---------- yellow line: up the blue face, round the near corner, along the orange face ----------
  const YL = GROUND + 0.57 * H, U = blue.len * 0.5, TALL = 7, HAN = H - TALL - 0.6, gold = C(0xffd21a, 1.6), w = 0.175;
  lit_(far, 1.1, () => {
    ebox(far, blue, U - w, U + w, YL - w, HAN - 1.5, -0.05, 0.3, gold);
    ebox(far, blue, U - w, U + w, H - 0.4, H + 0.9, -0.05, 0.3, gold);
    ebox(far, blue, -0.3, U - w, YL - w, YL + w, -0.05, 0.3, gold);
    ebox(far, orange, -0.3, orange.len, YL - w, YL + w, -0.05, 0.3, gold);
    far.beam(P(street, -0.2, YL, 0.14), P(street, street.len, YL + 3.6, 0.14), 2 * w, gold);   // on, rising to the north-east corner
  });
  // ---------- lettering on the blue face ----------
  raisedArt(signs, blue, U, HAN, TALL, 'han', 0.08);
  raisedArt(signs, blue, U - 2.85, HAN + 0.1, TALL - 0.1, 'latin', 0.08);      // towards the near corner
  raisedArt(signs, blue, U, HAN - 1.3, 1.15, 'sub', 0.08);

  // light on the paving
  for (const [e, u, hex] of [[blue, du0 + 1.6, 0xffe0b0], [blue, 13, 0xa890ff], [orange, 7, 0xffa050], [orange, 13, 0xff8a60]]) { const q = P(e, u, 0, 2.4); pool(q[0], q[2], 4.5, 4.5, hex, 0.45); }
  const q = P(blue, 0, 0, 0.5); pool(q[0] + nx, q[2] + nz, 6, 6, 0xffe6c0, 0.55);
}

/** open roof: a plant deck sunk 2 m inside the pixel-glass parapet, big grey beams across at parapet height, fans, boxes, a few troughs */
function roof(K, poly, faces) {
  const { far, gloss, solid, glow, rng } = K, grey = C(0x9a9ea5);
  cap(far, poly, DECK, C(0x6b6e75));
  const tints = [0x3e3470, 0x58467e, 0x983a34, 0xa87434, 0x2f625e, 0x35566e];
  for (const e of faces) {                                     // the parapet seen from the roof, its coping
    const back = { ...e, nx: -e.nx, nz: -e.nz }, n = Math.max(1, Math.round(e.len / 2.9)), w = e.len / n;
    for (let i = 0; i < n; i++) equad(gloss, back, i * w, (i + 1) * w, DECK, H - 0.05, 0.22, C(tints[Math.floor(rng() * tints.length)], 1.4));
    for (let i = 0; i <= n; i++) equad(solid, back, Math.max(0, i * w - 0.05), Math.min(e.len, i * w + 0.05), DECK, H - 0.05, 0.26, C(0x23252f));
    ebox(far, e, 0, e.len, H - 0.12, H + 0.08, -0.45, 0.08, C(0x6c7078), { sides: false });
  }
  const inner = inset(poly, 0.35);
  /** the stretch [lo, hi] of the other coordinate that the line (axis k at value v) has inside the outline */
  const span = (k, v) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i], b = inner[(i + 1) % inner.length];
      if (Math.abs(b[k] - a[k]) < 1e-9) continue;
      const t = (v - a[k]) / (b[k] - a[k]);
      if (t >= 0 && t <= 1) { const w = a[1 - k] + (b[1 - k] - a[1 - k]) * t; lo = Math.min(lo, w); hi = Math.max(hi, w); }
    }
    return [lo, hi];
  };
  const xs = inner.map(q => q[0]), zs = inner.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), BX = 6.2, BZ = 5.6;
  for (let x = x0 + 5; x < x1 - 1; x += BX) { const [a, b] = span(0, x); if (b - a > 1) far.beam([x, H - 0.38, a], [x, H - 0.38, b], 0.62, grey); }
  for (let z = z0 + 4.5; z < z1 - 1; z += BZ) { const [a, b] = span(1, z); if (b - a > 1) far.beam([a, H - 0.34, z], [b, H - 0.34, z], 0.62, grey); }
  for (let x = x0 + 5; x < x1 - 1; x += BX) for (let z = z0 + 4.5; z < z1 - 1; z += BZ) { const [a, b] = span(0, x); if (z > a + 0.6 && z < b - 0.6) far.box(x - 0.24, x + 0.24, DECK, H - 0.5, z - 0.24, z + 0.24, grey); }
  for (let x = x0 + 5 - BX; x < x1; x += BX) for (let z = z0 + 4.5 - BZ; z < z1; z += BZ) {
    const u = x + BX / 2, v = z + BZ / 2;
    if (![u - 1.8, u + 1.8].every(q => { const [a, b] = span(0, q); return a < v - 1.8 && b > v + 1.8; })) continue;
    const r = rng();
    if (r < 0.6) {                                             // a large round fan
      solid.prism(u, v, DECK, DECK + 1.15, 1.55, 1.55, 10, C(0xb9bec4), false);
      solid.prism(u, v, DECK, DECK + 0.9, 1.38, 1.38, 10, C(0x23252c));
      for (let n = 0; n < 2; n++) { const a = n * Math.PI / 2 + rng(); solid.beam([u - Math.cos(a) * 1.4, DECK + 1.05, v - Math.sin(a) * 1.4], [u + Math.cos(a) * 1.4, DECK + 1.05, v + Math.sin(a) * 1.4], 0.11, C(0x8d9299)); }
    } else if (r < 0.85) {                                     // two plant boxes
      for (const d of [-0.9, 0.9]) { solid.box(u - 1.5, u + 1.5, DECK, DECK + 0.95, v + d - 0.65, v + d + 0.65, C(0x7f848c)); solid.flat(u - 1.2, u + 1.2, v + d - 0.4, v + d + 0.4, DECK + 0.98, C(0x3a3d44)); }
    } else for (const d of [-1, 0, 1]) {                       // troughs with shrubs
      solid.box(u - 1.6, u + 1.6, DECK, DECK + 0.35, v + d - 0.32, v + d + 0.32, C(0x6a5a48));
      for (let q = u - 1.3; q < u + 1.5; q += 0.65) solid.prism(q, v + d, DECK + 0.33, DECK + 0.65 + rng() * 0.25, 0.3, 0.12, 5, C(rng() < 0.5 ? 0x5c8a42 : 0x46703a), true, rng() * 3);
    }
  }
  for (const [x, z, mh] of [[x0 + 3.5, z0 + 6, 2.6], [x1 - 4, z0 + 8, 1.9], [(x0 + x1) / 2, z1 - 9, 1.5]]) {
    far.beam([x, DECK, z], [x, H + mh, z], 0.12, C(0x9aa0a8));
    solid.prism(x, z, H + mh, H + mh + 0.18, 0.1, 0.1, 4, C(0xff4a3a));
    glow.prism(x, z, H + mh + 0.18, H + mh + 0.3, 0.08, 0.02, 4, C(0xff4a3a, 1.2));
  }
}

/** the café on the corner terrace: a glazed front over a warm room, a closed double door at x = doorX, its name above */
function cafeFront(K, e, h, doorX) {
  const { far, glass, glow, solid, lit, signs, rng } = K, dark = C(0x17191d);
  const { u0, u1, y0, y1 } = h, ud = (doorX - e.ax) / e.tx, D = -0.55;
  equad(far, e, u0, u1, y0, y1, D, C(0x6e5844));
  lit.quad(at(e, u0, y0, D + 0.03), at(e, u1, y0, D + 0.03), at(e, u1, y1, D + 0.03), at(e, u0, y1, D + 0.03), C(0xf0cf9c, 0.6), e.nx, 0, e.nz);
  far.quad(at(e, u0, y1, D), at(e, u1, y1, D), at(e, u1, y1, 0), at(e, u0, y1, 0), C(0xe9e2d4), 0, -1, 0);
  for (const u of [u0, u1]) far.quad(at(e, u, y0, D), at(e, u, y0, 0), at(e, u, y1, 0), at(e, u, y1, D), C(0x8a7864), u === u0 ? e.tx : -e.tx, 0, u === u0 ? e.tz : -e.tz);
  for (let u = u0 + 0.7; u < u1 - 0.9; u += 1.9) {             // counter pieces and hanging lamps inside
    if (Math.abs(u + 0.4 - ud) < 1.6) continue;
    equad(lit, e, u, u + 0.9, y0 + 0.05, y0 + 1.05, D + 0.07, C(0x7a5438, 0.7));
    equad(lit, e, u + 0.15, u + 0.35, y0 + 1.05, y0 + 1.35 + rng() * 0.25, D + 0.1, C(rng() < 0.5 ? 0x3f7fa8 : 0xd8584a, 0.7));
    equad(lit, e, u + 0.35, u + 0.55, y0 + 2.45, y0 + 2.6, D + 0.1, C(0xfff0d0, 1));
  }
  equad(glass, e, u0, u1, y0, y1, -0.03, C(0xd6eef6));
  const n = Math.max(1, Math.round((u1 - u0) / 1.8)), w = (u1 - u0) / n;
  for (let i = 0; i <= n; i++) { const u = u0 + i * w; if (Math.abs(u - ud) > 1.15) ebox(solid, e, u - 0.04, u + 0.04, y0, y1, -0.06, 0.05, dark, { top: false, bottom: false }); }
  for (const u of [ud - 1.05, ud, ud + 1.05]) ebox(solid, e, u - 0.07, u + 0.07, y0, y0 + 2.6, -0.06, 0.1, dark, { bottom: false });
  ebox(solid, e, ud - 1.12, ud + 1.12, y0 + 2.55, y0 + 2.72, -0.06, 0.12, dark);
  for (const u of [ud - 0.2, ud + 0.2]) ebox(solid, e, u - 0.025, u + 0.025, y0 + 0.9, y0 + 1.6, 0.05, 0.13, C(0xd9c08a));
  ebox(solid, e, u0, u1, y0 + 2.72, y0 + 2.8, -0.06, 0.05, dark, { sides: false });
  ebox(solid, e, u0 - 0.1, u1 + 0.1, y1, y1 + 0.75, -0.05, 0.14, dark);
  shopSign(signs, e, ud, y1 + 0.12, 0.5, 2, 0.17, 0xfff3df);
  ebox(glow, e, u0, u1, y1 - 0.07, y1, -0.02, 0.12, C(0xffc978, 0.75), { sides: false });
}

/** n lit shop bays along the foot of face e: dark piers, glazing with goods behind it, a fascia with the shop's name */
function shopfronts(K, e, n, seed, no) {
  const { far, solid, lit, signs, glow, pool, rng } = K, dark = C(0x17191d), w = e.len / n;
  equad(far, e, 0, e.len, GROUND, SHOP, 0, C(0x23252c));
  ebox(far, e, 0, e.len, SHOP - 0.22, SHOP + 0.05, -0.05, 0.3, C(0x2e3038));
  for (let i = 0; i < n; i++) {
    const u0 = i * w + 0.3, u1 = (i + 1) * w - 0.3, um = (u0 + u1) / 2;
    const warm = [0xf3dcb0, 0xf6e8cc, 0xead2a8, 0xf0e4d4][(i + seed) % 4];
    equad(lit, e, u0, u1, GROUND, 3.3, 0.04, C(warm, 0.72));
    equad(lit, e, u0, u1, 2.65, 3.3, 0.07, C(warm, 0.95));
    for (let u = u0 + 0.25; u + 0.5 < u1; u += 0.8) {                       // goods on two tables
      if (Math.abs(u + 0.25 - um) < 0.7) continue;
      equad(lit, e, u, u + 0.5, GROUND + 0.1, GROUND + 0.75, 0.08, C(0x6a5a4c, 0.7));
      equad(lit, e, u + 0.05, u + 0.45, GROUND + 0.75, GROUND + 1.1 + rng() * 0.6, 0.11, C([0xd8584a, 0x3f7fa8, 0xe7e2d6, 0xe7b23c, 0x4a7a58][Math.floor(rng() * 5)], 0.66));
    }
    for (const u of [u0, um - 0.6, um + 0.6, u1]) ebox(solid, e, u - 0.05, u + 0.05, GROUND, 3.3, 0.1, 0.18, dark, { top: false, bottom: false });
    ebox(solid, e, u0 - 0.05, u1 + 0.05, 2.55, 2.65, 0.1, 0.18, dark);
    ebox(solid, e, i * w, i * w + 0.24, GROUND, SHOP - 0.2, -0.05, 0.22, C(0x3a3d46), { bottom: false });
    ebox(solid, e, u0, u1, 3.35, 4.25, -0.05, 0.14, dark);
    shopSign(signs, e, um, 3.55, Math.min(0.5, (u1 - u0) / 7.3), seed + i * 3, 0.17, 0xfff3df);
    ebox(glow, e, u0, u1, 3.3, 3.36, 0, 0.16, C(0xffc978, 0.75), { sides: false });
    const q = at(e, um, 0, 1.7); pool(q[0], q[2], 2.2, 2.2, 0xffd9a8, 0.4);
  }
  ebox(solid, e, e.len - 0.24, e.len, GROUND, SHOP - 0.2, -0.05, 0.22, C(0x3a3d46), { bottom: false });
  if (no) numberPlaque(K, e, e.len - 1.0, no, 2.0, 0.25);
}

/** the lobby at L2: dark portal in the north face, the way through the wall, then a bright room with desk and lift */
function lobby(K, north, door, r, no) {
  const { solid, lit, glow } = K, dark = C(0x15161a), y1 = door.y1;
  for (const [a, b] of [[door.u0 - 0.16, door.u0], [door.u1, door.u1 + 0.16]]) ebox(solid, north, a, b, L2, y1 + 0.3, -0.1, 0.16, dark);
  ebox(solid, north, door.u0, door.u1, y1, y1 + 0.3, -0.1, 0.16, dark);
  ebox(glow, north, door.u0, door.u1, y1 - 0.05, y1, -0.05, 0.14, C(0xfff0d0, 0.9), { sides: false, top: false });
  numberPlaque(K, north, door.u1 + 1.0, no, L2 + 1.5, 0.14);
  // the way in: floor, ceiling, two reveals
  const { x0, x1 } = door, za = north.az, z = r.z0;
  const flat = (y, hex, up, glow_) => lit_(solid, glow_, () => solid.quad([x0, y, za], [x1, y, za], [x1, y, z], [x0, y, z], C(hex), 0, up, 0));
  flat(L2 + 0.03, 0xcfc8b8, 1, -0.34); flat(y1, 0xf2efe8, -1, -0.45);
  for (const [x, nx] of [[x0, 1], [x1, -1]]) lit_(solid, -0.36, () => solid.quad([x, L2, za], [x, L2, z], [x, y1, z], [x, y1, za], C(0xe4d6c0), nx, 0, 0));
  lobbyRoom(K, r, { n: [x0, x1] });
  // reception desk at the east wall, lift in the south wall
  const dx = r.x1 - 1.3, dz = (r.z0 + r.z1) / 2;
  solid.box(dx - 0.35, dx + 0.35, L2, L2 + 1.05, dz - 0.85, dz + 0.85, C(0x8b6b4a));
  lit_(solid, -0.6, () => solid.box(dx - 0.42, dx + 0.42, L2 + 1.05, L2 + 1.11, dz - 0.92, dz + 0.92, C(0xf4f1ea)));
  K.col(dx - 0.42, dx + 0.42, dz - 0.92, dz + 0.92, L2, L2 + 1.1, 'prop');
  person(K, dx + 0.75, L2, dz, 0x8a5a9a);
  for (let z_ = r.z0 + 0.5; z_ < r.z1 - 0.3; z_ += 0.42) lit_(solid, -0.3, () => solid.box(r.x1 - 0.07, r.x1 - 0.01, L2, y1, z_, z_ + 0.12, C(0x7a5c3c)));
  const back = { ax: r.x0, az: r.z1 - 0.02, tx: 1, tz: 0, nx: 0, nz: -1, len: r.x1 - r.x0 };
  lift(K, back, 1.6); lift(K, back, 3.7);
  numberPlaque(K, { ax: r.x0 + 0.02, az: r.z0, tx: 0, tz: 1, nx: 1, nz: 0, len: r.z1 - r.z0 }, 3, no, L2 + 1.4, 0.36);
}
