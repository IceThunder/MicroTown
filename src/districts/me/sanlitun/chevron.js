// S8, ONE building of four floors in two wings (layout S8W: the lobe on the piazza, S8E: the wing on 三里屯路) plus S8P, the shops under its
// mezzanine, and SCREEN, the pixel-glass street wall that joins it to S10. Glazed shops on the two lower floors (and on the third floor where
// S8E and S8W face the walk between the wings), muted pixel glass above, one dark roof with light curved ribs. S8E's third floor stops at
// S8_L3_END (café front towards the corner terrace), its fourth is only S8_TOP, whose walls frame the open roof lounge. S8_CORE, the only way up
// to the lounge, is built here: door and vestibule at L3, lift (picture only), enclosed fire stair 's8Fire', stair house on the roof.
// Walkable open floors, rails, escalators and the glass link between the wings: decks.js; furniture: rooftop.js.
import { PAVILIONS, GROUND, L2, L3, L4, S8_L3_END, S8_TOP, S8_CORE, STAIRS, SCREEN, UPPER } from './layout.js';
import { C, at, cap, ebox, edgesOf, equad, lit_ } from './geo.js';
import { shopSign, BAR_NAME, NAME_COUNT } from './signs.js';
import { numberPlaque } from './common.js';
import { carvedColliders, person } from './rooms.js';
import { bounds } from './poly.js';

const WHITE = 0xf0f1ee, DARK = 0x1a1c21, COPE = 0x2b2e36, CHAR = 0x24252c, BRONZE = 0x4a3426;
// pixel glass in muted jewel tones. JOINT is the palette of S10's last metres next to the screen (corner.js); from there the street wall runs
// over teal / olive into S8's lime / yellow. SMOKE = the dark panes, SKY = a pane mirroring the sky.
const JOINT = [[0xc89038, 0xb87c34, 0xd4a450], [0x55568a, 0x6866a0, 0x4a4a78], [0x34706a, 0x468078, 0x2e625e]];
const OLIVE = [0x529080, 0x468078, 0x7a8c42, 0x8ea04a, 0x66907e, 0xa09c48];
const LIME = [0x9cbc48, 0xb8c848, 0xd0bc4a, 0x8c903c, 0x748438, 0x9ec08e, 0xb4c8a0, 0x468880, 0x62a290];
const SMOKE = [0x3a4a4c, 0x4a5a58, 0x58645c, 0x46564a], SKY = [0x88a2b0, 0xa0b4b6];
const PEOPLE = [0xd8584a, 0x3f7fa8, 0xe7b23c, 0x6d9a62, 0xe7e2d6, 0x8a5a9a];
const ROW = (26.5 - GROUND) / 19, COL = 1.5;                     // the cell of S10's street face (corner.js)
const HEAD1 = 4.2, HEAD2 = L2 + 3.05, HEAD3 = L3 + 3.05;          // shopfront heads of the floors
const FASCIA4 = L4 - 0.48;                                        // foot of the roof lounge's edge (decks.js)
let nextName = 0;                                               // shop names are dealt out in turn

export function buildChevron(K) {
  const w = vol('S8W'), east = vol('S8E'), s8p = vol('S8P'), H = east.h, ROOF = H - 0.5;
  const [nw, ne, se, sw, bend] = east.poly, X = ne[0], END = S8_L3_END;
  const [[tnw, tne, , tsw], [wnw, , wse, wsw]] = S8_TOP;          // the north band and the street wing of the fourth floor
  const corner = UPPER.find(f => f.id === 'l3Corner').poly, cw = corner[0];       // cw = the terrace's north-west corner on the slanted face
  /** S8E's third floor, and the roof outline (everything from L4 up) */
  const third = [nw, ne, [X, END], cw, bend], TOP = [tnw, tne, wse, wsw, wnw, tsw];
  nextName = 3;

  // ---------- the two lower floors: shops all round ----------
  const W = edgesOf(w.poly), E = edgesOf(east.poly), P = edgesOf(s8p.poly);
  const ground = [...W, E[0], E[2], E[3], E[4]], upper = [...W, ...E];          // on the ground the street face of S8E is inside S8P
  ground.forEach((e, i) => { shopfronts(K, e, GROUND, HEAD1, i); base(K, e); });
  upper.forEach((e, i) => { shopfronts(K, e, L2, HEAD2, i + 1); band(K, e, HEAD2, L3 - 0.05); });
  for (const i of [0, 1, 2]) { shopfronts(K, P[i], GROUND, HEAD1, i); paneBand(K, P[i]); }
  cap(K.far, s8p.poly, s8p.h - 0.04, C(0x5f5d59));
  cap(K.far, corner, L3 - 0.04, C(0x5f5d59));
  for (const f of UPPER) if (f.id === 'l4Lounge' || f.id === 'l4Landing') cap(K.far, f.poly, L4 - 0.04, C(0x5f5d59));

  // ---------- L3 and L4 ----------
  const T = edgesOf(TOP), L = edgesOf(third), y1 = S8_CORE.y1;
  W.forEach((e, i) => { if (i !== 1) pixels(K, e, L3, ROOF); });
  // S8W's face on the walk between the wings: a shop south of the glass link, pixel glass above and behind the link
  const walk = sub(W[1], 10, W[1].len);
  shopfronts(K, walk, L3, HEAD3, 1); band(K, walk, HEAD3, FASCIA4);
  pixels(K, sub(W[1], 0, 10), L3, FASCIA4, { u0: 1, u1: 10, y: L3 + 3.3 });
  pixels(K, W[1], FASCIA4, ROOF);
  pixels(K, L[0], L3, ROOF);                                     // north
  pixels(K, T[1], L3, ROOF);                                     // the street, as far as the fourth floor goes
  // the short face west: the stair core's part (door3, up to the stair house's roof) and the part behind the glass link
  const core = bend[1] - S8_CORE.z0, d3 = S8_CORE.door3;
  pixels(K, sub(L[4], 0, core), L3, y1, { u0: bend[1] - d3.z - d3.w / 2, u1: bend[1] - d3.z + d3.w / 2, y: L3 + 2.4 });
  pixels(K, sub(L[4], core, L[4].len), L3, ROOF, { u0: 0, u1: 9, y: L3 + 3.3 });
  // the slanted face below the roof lounge: shops as on L2, stopping short of the stair core
  const uz = (z) => L[3].len * (cw[1] - z) / (cw[1] - bend[1]), shops = sub(L[3], 0, uz(S8_CORE.z1 + 0.3));
  shopfronts(K, shops, L3, HEAD3, 2); band(K, shops, HEAD3, FASCIA4);
  pixels(K, sub(L[3], shops.len, L[3].len), L3, FASCIA4);
  pixels(K, sub(L[3], uz(S8_CORE.z1), L[3].len), FASCIA4, y1);
  cafeFront(K, L[2]);
  loungeWall(K, T[2]);                                           // south end of the street wing, over the landing
  const clear = T[3].len - (S8_CORE.z1 - S8_TOP[1][0][1]);       // its west side, south of the stair house
  loungeWall(K, sub(T[3], 0, clear));
  equad(K.far, sub(T[3], clear, T[3].len), 0, T[3].len - clear, y1, L4 + 5.1, 0, C(CHAR));
  equad(K.far, T[4], 0, T[4].len, y1, L4 + 5.1, 0, C(CHAR));     // the north band above the stair house
  stairHouse(K);
  stairCore(K);

  roofEdge(K, W, H);
  roofEdge(K, T, H);
  cap(K.far, w.poly, ROOF, C(0x5c5e64));
  cap(K.far, TOP, ROOF, C(0x5c5e64));
  roofThings(K, ROOF);

  numberPlaque(K, W[2], 1.0, east.no, 2.15, 0.14);
  numberPlaque(K, E[0], 1.0, east.no, 2.15, 0.14);
  numberPlaque(K, P[1], 0.9, east.no, 2.15, 0.14);

  screen(K);

  // ---------- colliders ----------
  carvedColliders(K.col, w.poly, GROUND, H, []);
  carvedColliders(K.col, east.poly, GROUND, L3 - 0.5, []);
  const v = S8_CORE.vestibule, fire = coreStair();
  carvedColliders(K.col, third, L3 - 0.5, L4 - 0.5, [{ x0: v.x0 - 3, x1: v.x1, z0: v.z0, z1: v.z1 }, { x0: v.x1, x1: fire.to, z0: fire.zn, z1: fire.zs }]);
  for (const poly of S8_TOP) carvedColliders(K.col, poly, L4 - 0.5, H, []);
  carvedColliders(K.col, s8p.poly, GROUND, L2 - 0.5, []);
}

/** the dark sign band over a run of shopfronts and the white floor line above it */
function band(K, e, head, top) {
  ebox(K.far, e, 0, e.len, head, top - 0.3, -0.5, -0.02, C(0x23252b), { sides: false, top: false, bottom: false });
  ebox(K.far, e, 0, e.len, top - 0.3, top, -0.4, 0.1, C(WHITE), { sides: false, bottom: false });
}
/** ground floor: the sign band under the L2 floor line, warm light on the paving */
function base(K, e) {
  ebox(K.far, e, 0, e.len, HEAD1, 5.2, -0.45, -0.02, C(0x25272d), { sides: false, bottom: false });
  ebox(K.far, e, 0, e.len, 5.2, L2, -0.3, 0.06, C(WHITE), { sides: false, top: false });
  for (let u = 2.5; u < e.len - 1; u += 5) { const q = at(e, u, 0, 1.2); K.pool(q[0], q[2], Math.abs(e.tx) * 2.4 + Math.abs(e.nx) * 1.5, Math.abs(e.tz) * 2.4 + Math.abs(e.nz) * 1.5, 0xffc47e, 0.6); }
}
/** S8P under the mezzanine: a row of small lime and gold panes over the shops */
function paneBand(K, e) {
  const { gloss, far, rng } = K, n = Math.max(1, Math.round(e.len / 0.75)), w = e.len / n;
  for (let i = 0; i < n; i++) {
    gloss.g = rng() < 0.25 ? 0.6 : 0.1;
    equad(gloss, e, i * w + 0.03, (i + 1) * w - 0.03, HEAD1, 5.16, 0.02, C(LIME[Math.floor(rng() * LIME.length)], 1.7));
  }
  gloss.g = 0;
  equad(far, e, 0, e.len, HEAD1 - 0.04, 5.2, -0.02, C(DARK));
}

/** square panes in a slim dark grid on e between y0 and y1 (rows as on S10): pick(u) = colour of a pane, top(u) = the climbing upper edge,
 *  hole = {u0,u1,y} left open */
function grid(K, e, y0, y1, pick, { top = () => y1, hole = null } = {}) {
  const { far, gloss, solid, rng } = K, mull = C(0x23252f);
  const n = Math.max(1, Math.round(e.len / COL)), w = e.len / n;
  const quad = (g, a, b, lo, hi, d, col) => {                    // a pane trimmed by the top edge
    const ta = Math.min(hi, top(a)), tb = Math.min(hi, top(b));
    if (Math.max(ta, tb) <= lo + 0.02) return;
    g.quad(at(e, a, lo, d), at(e, b, lo, d), at(e, b, Math.max(lo, tb), d), at(e, a, Math.max(lo, ta), d), col, e.nx, 0, e.nz);
  };
  /** the parts of [a,b] x [lo,hi] outside the hole */
  const cut = (a, b, lo, hi, f) => {
    if (!hole || b <= hole.u0 || a >= hole.u1 || lo >= hole.y) return f(a, b, lo, hi);
    if (a < hole.u0) f(a, hole.u0, lo, hi);
    if (b > hole.u1) f(hole.u1, b, lo, hi);
    if (hi > hole.y) f(Math.max(a, hole.u0), Math.min(b, hole.u1), hole.y, hi);
  };
  const rows = [y0];
  for (let y = GROUND + ROW; y < y1 - 0.2; y += ROW) if (y > y0 + 0.2) rows.push(y);
  rows.push(y1);
  for (let j = 0; j + 1 < rows.length; j++) {
    for (let i = 0; i < n; i++) {
      const u0 = i * w, split = rng() < 0.5 ? [0.33, 0.5, 0.67][Math.floor(rng() * 3)] : 1;
      for (const [a, b] of split < 1 ? [[0, split], [split, 1]] : [[0, 1]]) {
        const own = pick(u0 + w / 2), mix = rng(), dim = 0.85 + rng() * 0.3;
        const hex = mix < 0.18 ? SMOKE[Math.floor(rng() * SMOKE.length)] : mix < 0.25 ? SKY[Math.floor(rng() * SKY.length)] : own;
        gloss.g = rng() < 0.15 && mix >= 0.18 ? 0.7 : 0.12;              // few rooms lit at night
        cut(u0 + a * w, u0 + b * w, rows[j], rows[j + 1], (p, q, lo, hi) => quad(gloss, p, q, lo, hi, 0, C(hex, dim * 1.9)));
      }
    }
    if (j) cut(0, e.len, rows[j] - 0.022, rows[j] + 0.022, (a, b, lo, hi) => {
      const s = (top(e.len) - top(0)) / e.len;                  // only where the wall is that high
      if (s > 0) a = Math.max(a, (hi - top(0)) / s);
      if (b - a > 0.05) quad(solid, a, b, lo, hi, 0.045, mull);
    });
  }
  gloss.g = 0;
  for (let i = 0; i <= n; i++) {
    const a = Math.max(0, i * w - 0.022), b = Math.min(e.len, i * w + 0.022);
    cut(a, b, y0, y1, (p, q, lo, hi) => quad(far, p, q, lo, hi, 0.04, mull));
  }
}

/** S8's skin: lime, yellow, olive, pale green and teal panes */
function pixels(K, e, y0, y1, hole = null) {
  grid(K, e, y0, y1, () => LIME[Math.floor(K.rng() * LIME.length)], { hole });
}
/** the stretch u0..u1 of an edge */
const sub = (e, u0, u1) => ({ ...e, ax: e.ax + e.tx * u0, az: e.az + e.tz * u0, len: u1 - u0 });

/** the pixel-glass street wall from S10 to S8: from L2 over the covered way with its brown metal portal, above L3 the parapet of the corner
 *  terrace and of the roof landing. The top climbs from S10 to the corner terrace's north end and hides the stair to the roof lounge */
function screen(K) {
  const { far, glass, glow, solid, col, pool, rng } = K;
  const { a, b, y0, top: [h0, h1], portal } = SCREEN;
  const south = vol('S8E').z1, north = S8_TOP[1][2][1];               // S8E's south face; where the fourth floor's street wing ends
  const climb = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const line = (p, q) => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / len, tz = (q[1] - p[1]) / len;
    const e = { ax: p[0], az: p[1], tx, tz, nx: -tz, nz: tx, len };
    if (e.nx < 0) { e.nx = -e.nx; e.nz = -e.nz; }
    return e;
  };
  const xAt = (z) => a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]);
  const low = line(a, [xAt(south), south]), high = line([xAt(south), south], [b[0], north]);    // over the covered way / over S8E's own wall
  const topAt = (s) => h0 + (h1 - h0) * Math.min(1, s / climb);      // s = metres from S10
  const one = (l) => l[Math.floor(rng() * l.length)];
  const tone = (from) => (u) => {
    const v = from + u + (rng() - 0.5) * 2;
    return one(v < 5.5 ? one(JOINT) : v < 9.5 ? OLIVE : LIME);
  };
  const uOf = (z) => (z - low.az) / low.tz;
  const hole = { u0: uOf(portal.z1), u1: uOf(portal.z0), y: portal.y1 };
  const P = (e, u, y, d) => at(e, u, y, d), edge = C(COPE);
  for (const [e, from, base, h] of [[low, 0, y0, hole], [high, low.len, L3, null]]) {
    const top = (u) => topAt(from + u);
    // the climb may end inside the second stretch: split there so that the pane tops follow the coping
    const k = climb - from, parts = k > 0.05 && k < e.len - 0.05 ? [[0, k], [k, e.len]] : [[0, e.len]];
    for (const [s0, s1] of parts) {
      const q = { ...e, ax: e.ax + e.tx * s0, az: e.az + e.tz * s0, len: s1 - s0 };
      grid(K, q, base, topAt(from + s1) > topAt(from + s0) ? topAt(from + s1) : topAt(from + s0), tone(from + s0), { top: (u) => top(s0 + u), hole: h });
      const n = q.len, t0 = top(s0), t1 = top(s1);                // coping
      far.quad(P(q, 0, t0 - 0.14, 0.07), P(q, n, t1 - 0.14, 0.07), P(q, n, t1 + 0.06, 0.07), P(q, 0, t0 + 0.06, 0.07), edge, q.nx, 0, q.nz);
      far.quad(P(q, 0, t0 + 0.06, -0.24), P(q, n, t1 + 0.06, -0.24), P(q, n, t1 + 0.06, 0.07), P(q, 0, t0 + 0.06, 0.07), edge, 0, 1, 0);
      far.quad(P(q, 0, t0 - 0.14, -0.24), P(q, n, t1 - 0.14, -0.24), P(q, n, t1 + 0.06, -0.24), P(q, 0, t0 + 0.06, -0.24), edge, -q.nx, 0, -q.nz);
    }
    // inner side: slim dark frame and clear glass
    const inner = { ...e, nx: -e.nx, nz: -e.nz }, D = 0.2;
    const run = (u0, u1, lo) => {
      if (u1 - u0 < 0.05) return;
      glass.quad(P(e, u0, lo, -D), P(e, u1, lo, -D), P(e, u1, top(u1) - 0.1, -D), P(e, u0, top(u0) - 0.1, -D), C(0xbcd8e4), inner.nx, 0, inner.nz);
      const n = Math.max(1, Math.round((u1 - u0) / COL));
      for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n; equad(solid, inner, Math.max(u0, u - 0.05), Math.min(u1, u + 0.05), lo, top(u) - 0.1, D + 0.02, C(DARK)); }
      for (const y of [lo + 0.06, L3 + 0.08]) if (y >= lo) equad(solid, inner, u0, u1, y - 0.06, y + 0.06, D + 0.02, C(DARK));
    };
    if (h) { run(0, h.u0, base); run(h.u0, h.u1, h.y); run(h.u1, e.len, base); } else run(0, e.len, base);
  }
  // the portal: a deep brown metal frame with warm lamps
  const e = low, br = C(BRONZE);
  for (const [u0, u1] of [[hole.u0 - 0.3, hole.u0], [hole.u1, hole.u1 + 0.3]]) ebox(far, e, u0, u1, y0, hole.y, -0.6, 0.55, br, { bottom: false, top: false });
  ebox(far, e, hole.u0 - 0.3, hole.u1 + 0.3, hole.y, hole.y + 0.55, -0.6, 0.55, br);
  ebox(glow, e, hole.u0 + 0.1, hole.u1 - 0.1, hole.y - 0.06, hole.y, -0.4, 0.4, C(0xffc070, 0.55), { sides: false, top: false });
  for (const u of [hole.u0 - 0.15, hole.u1 + 0.15]) for (const d of [0.57, -0.62]) ebox(glow, e, u - 0.07, u + 0.07, y0 + 1.9, y0 + 2.3, d, d + 0.02, C(0xffd9a0, 1), { sides: false, top: false, bottom: false });
  for (const d of [1.2, -1.4]) { const q = at(e, (hole.u0 + hole.u1) / 2, 0, d); pool(q[0], q[2], 1.6, 1.9, 0xffc47a, 0.3); }
  // thin solid wall, open at the portal
  const strip = (q, from, u0, u1, lo) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / 1.2));
    for (let i = 0; i < n; i++) {
      const s = u0 + (u1 - u0) * i / n, t = u0 + (u1 - u0) * (i + 1) / n, za = q.az + q.tz * s, zb = q.az + q.tz * t, x = xAt(za);
      col(x - 0.18, x + 0.12, Math.min(za, zb), Math.max(za, zb), lo, topAt(from + s), 'wall');
    }
  };
  strip(low, 0, 0, hole.u0, y0 - 0.5); strip(low, 0, hole.u0, hole.u1, hole.y); strip(low, 0, hole.u1, low.len, y0 - 0.5);
  strip(high, low.len, 0, high.len, L3 - 0.5);
}
const vol = (id) => PAVILIONS.find(p => p.id === id);

/** the café front of S8E's third floor behind the corner terrace: glass with a warm room, door in the middle, a white band under the lounge */
function cafeFront(K, e) {
  const { far, glass, glow, solid, lit, signs, rng } = K;
  const head = L3 + 2.9, top = L4 - 0.04, dark = C(DARK), D = 0.7;
  const n = Math.max(1, Math.round(e.len / 2.6)), w = e.len / n, mid = e.len / 2;
  lit_(far, -0.65, () => equad(far, e, 0, e.len, L3, head, -D, C(0xe8c088, 0.5)));
  far.quad(at(e, 0, head, -D), at(e, e.len, head, -D), at(e, e.len, head, 0), at(e, 0, head, 0), C(0xe9e2d4), 0, -1, 0);
  equad(glass, e, 0, e.len, L3, head, -0.03, C(0xd6eef6));
  for (let i = 0; i <= n; i++) ebox(solid, e, Math.max(0, i * w - 0.05), Math.min(e.len, i * w + 0.05), L3, head, -0.09, 0.03, dark, { top: false, bottom: false });
  ebox(solid, e, 0, e.len, head - 0.6, head - 0.53, -0.07, 0.02, dark, { sides: false });
  ebox(far, e, 0, e.len, head, head + 0.95, -0.4, 0.02, C(0x1b1d22), { sides: false });
  equad(far, e, 0, e.len, head + 0.95, top, 0, C(WHITE));
  ebox(glow, e, 0.1, e.len - 0.1, head + 0.01, head + 0.09, 0, 0.06, C(0xffd69a, 0.7), { sides: false });
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * w;
    ebox(lit, e, u - 0.6, u + 0.4, L3, L3 + 1.0, -D + 0.1, -D + 0.36, C(0x7a5438, 0.65), { bottom: false });
    ebox(lit, e, u - 0.1, u + 0.1, head - 0.95, head - 0.8, -0.45, -0.25, C(0xfff0d0, 0.95));
    if (rng() < 0.45) { const q = at(e, u + 0.55, 0, -0.35); person(K, q[0], L3, q[2], PEOPLE[i % PEOPLE.length]); }
  }
  lit_(far, 2.2, () => equad(far, e, mid - 0.95, mid + 0.95, L3, L3 + 2.3, -0.015, C(0xffe0ac, 0.55)));
  ebox(solid, e, mid - 1.1, mid + 1.1, L3 + 2.3, L3 + 2.45, -0.1, 0.12, dark);
  for (const u of [-1.05, -0.04, 0.04, 1.05]) ebox(solid, e, mid + u - 0.045, mid + u + 0.045, L3, L3 + 2.3, -0.05, 0.08, dark, { top: false, bottom: false });
  shopSign(signs, e, mid, head + 0.14, 0.62, nextName++ % NAME_COUNT, 0.06, 0xfff0d0);
}

/** the walls of the fourth floor round the L4 lounge: warm shopfront light behind dark glass, charcoal above */
function loungeWall(K, e) {
  const { far, glass, glow, solid, lit, rng } = K;
  const head = L4 + 2.6, top = L4 + 5.1, dark = C(0x0f1013);
  lit_(far, -0.35, () => equad(far, e, 0, e.len, L4, head, -0.12, C(0x8a6440, 0.6)));
  equad(far, e, 0, e.len, head, top, 0, C(CHAR));
  equad(glass, e, 0, e.len, L4, head, -0.02, C(0x6a8290));
  const n = Math.max(1, Math.round(e.len / 1.6)), w = e.len / n;
  for (let i = 0; i <= n; i++) ebox(solid, e, Math.max(0, i * w - 0.05), Math.min(e.len, i * w + 0.05), L4, head, -0.1, 0.03, dark, { top: false, bottom: false });
  ebox(solid, e, 0, e.len, head - 0.08, head + 0.06, -0.08, 0.06, dark, { sides: false });
  for (let i = 0; i < n; i++) if (rng() < 0.6) ebox(lit, e, i * w + w * 0.3, i * w + w * 0.6, head - 0.75, head - 0.62, -0.1, -0.05, C(0xffd9a0, 0.95));
  ebox(glow, e, 0.1, e.len - 0.1, head + 0.07, head + 0.13, 0, 0.05, C(0xffb860, 0.75), { sides: false });
}

/** parapet, coping and a warm line round a roof outline */
function roofEdge(K, edges, H) {
  const { far, glow } = K, ROOF = H - 0.5;
  for (const e of edges) {
    ebox(far, e, -0.03, e.len + 0.03, ROOF - 0.12, H, -0.28, 0.1, C(0xc9cbc8), { top: false, bottom: false, sides: false });
    ebox(far, e, -0.05, e.len + 0.05, H, H + 0.1, -0.34, 0.14, C(COPE), { bottom: false, sides: false });
    ebox(glow, e, 0.1, e.len - 0.1, ROOF - 0.18, ROOF - 0.12, -0.02, 0.11, C(0xfff0d0, 0.55), { sides: false, top: false, bottom: false });
  }
}
/** on the two dark roofs: light curved ribs, plant boxes and round fans; all placed within layout's S8W outline and S8_TOP */
function roofThings(K, ROOF) {
  const { far, solid } = K, rib = C(0xe6e3da);
  const arch = (x, z0, z1, bow) => {                            // a low arched rib running north-south, bowing east
    const Q = (t) => [x + Math.sin(t * Math.PI) * bow + t * 0.6, ROOF + 0.14 + Math.sin(t * Math.PI) * 0.5, z0 + (z1 - z0) * t];
    for (let k = 0; k < 4; k++) far.beam(Q(k / 4), Q((k + 1) / 4), 0.3, rib);
  };
  const lobe = bounds(vol('S8W').poly), [band_, wing] = S8_TOP.map(bounds);
  const zl = lobe.z0 + 4.5;                                      // the lobe's north edge slants: stay inside it
  [[3.6, 13], [8.8, 12], [14, 11.6], [19.2, 11.2], [24, 10]].forEach(([u, len]) => arch(lobe.x0 + u, zl, zl + len, 0.9));
  for (const u of [3.5, 8.5, 13.5]) arch(band_.x0 + u, band_.z0 + 1.6, band_.z1 - 1.4, 0.6);
  arch(wing.x0 + 1, band_.z0 + 1.6, band_.z1 - 1.4, 0.6);
  arch(wing.x0 + 2.8, wing.z0 + 2, wing.z1 - 2, 0.8);
  for (const [x, z, hx, hz, h] of [[lobe.x0 + 6, zl + 5.5, 1.3, 1.6, 0.7], [lobe.x0 + 22, zl + 3, 1.5, 1.2, 0.6], [lobe.x0 + 16.5, zl + 8, 1.2, 0.9, 0.45], [band_.x0 + 5.8, band_.z0 + 4, 1.1, 1.6, 0.8], [band_.x0 + 18.5, band_.z0 + 7, 1.3, 1, 0.6]]) {
    far.box(x - hx, x + hx, ROOF, ROOF + h, z - hz, z + hz, C(0xa8acb2));
    far.flat(x - hx + 0.15, x + hx - 0.15, z - hz + 0.15, z + hz - 0.15, ROOF + h + 0.03, C(0x44474e));
  }
  for (const [x, z] of [[lobe.x0 + 11.5, zl + 4], [lobe.x0 + 11.8, zl + 7], [lobe.x0 + 17, zl + 2.5], [band_.x0 + 11, band_.z0 + 6.5], [wing.x0 + 4.4, wing.z1 - 3]]) {
    far.prism(x, z, ROOF, ROOF + 0.45, 0.8, 0.8, 8, C(0xb4bac0), false);
    solid.prism(x, z, ROOF, ROOF + 0.3, 0.68, 0.68, 8, C(0x23252c));
    for (const a of [0.4, 1.97]) solid.beam([x - Math.cos(a) * 0.72, ROOF + 0.4, z - Math.sin(a) * 0.72], [x + Math.cos(a) * 0.72, ROOF + 0.4, z + Math.sin(a) * 0.72], 0.08, C(0x9aa0a8));
  }
}

/** glass shopfronts on e from y0 up to head: slim dark grid, shallow warm interior, door, sign */
function shopfronts(K, e, y0, head, shift = 0) {
  const { far, glass, glow, lit, solid, signs, rng } = K;
  const PIER = 0.45, n = Math.max(1, Math.round((e.len - 2 * PIER) / 4.6)), w = (e.len - 2 * PIER) / n, dark = C(DARK), D = 0.85;
  for (const [a, b] of [[0, PIER], [e.len - PIER, e.len]]) ebox(far, e, a, b, y0, head, -D, 0.02, C(0xdcdcd6), { bottom: false, top: false });
  lit_(far, -0.25, () => far.quad(at(e, PIER, y0 + 0.03, -D), at(e, e.len - PIER, y0 + 0.03, -D), at(e, e.len - PIER, y0 + 0.03, 0), at(e, PIER, y0 + 0.03, 0), C(0xc9b89c), 0, 1, 0));
  far.quad(at(e, PIER, head, -D), at(e, e.len - PIER, head, -D), at(e, e.len - PIER, head, 0), at(e, PIER, head, 0), C(0xe9e2d4), 0, -1, 0);
  for (let i = 0; i < n; i++) {
    const u0 = PIER + i * w, u1 = u0 + w, mid = (u0 + u1) / 2, k = i + shift;
    lit_(far, -0.65, () => equad(far, e, u0, u1, y0, head, -D, C([0xe8c088, 0xd9a86c, 0xf2d6a4, 0xc99a66][k % 4], 0.5)));
    equad(glass, e, u0, u1, y0, head, -0.04, C(0xd6eef6));
    for (const u of [u0 + 0.04, u1 - 0.04]) ebox(solid, e, u - 0.05, u + 0.05, y0, head, -0.09, 0.03, dark, { top: false, bottom: false });
    ebox(solid, e, u0, u1, head - 0.65, head - 0.58, -0.07, 0.02, dark, { sides: false });
    ebox(solid, e, u0, u1, y0, y0 + 0.16, -0.1, 0.03, dark, { sides: false, bottom: false });
    for (const u of [mid - 0.75, mid, mid + 0.75]) equad(solid, e, u - 0.03, u + 0.03, y0, head - 0.6, -0.02, dark);   // double door
    if (y0 > GROUND + 1) {                                        // on the walks above: a bronze door case and brass pulls
      const bronze = C(BRONZE), brass = C(0xe6c27a);
      for (const u of [mid - 0.84, mid + 0.84]) ebox(solid, e, u - 0.07, u + 0.07, y0, y0 + 2.45, -0.05, 0.07, bronze, { top: false, bottom: false });
      ebox(solid, e, mid - 0.91, mid + 0.91, y0 + 2.45, y0 + 2.6, -0.05, 0.08, bronze);
      for (const u of [mid - 0.12, mid + 0.12]) ebox(solid, e, u - 0.025, u + 0.025, y0 + 0.85, y0 + 1.45, -0.02, 0.06, brass, { top: false, bottom: false });
    }
    // shelf with goods, counter, hanging lamps, somebody
    const sh = k % 2 ? u0 + 0.35 : u1 - 1.45;
    ebox(lit, e, sh, sh + 1.1, y0 + 1.4, y0 + 1.47, -D + 0.02, -D + 0.3, C(0x7a5a3a, 0.7), { bottom: false });
    for (let u = sh + 0.12; u < sh + 0.9; u += 0.52) ebox(lit, e, u, u + 0.22, y0 + 1.47, y0 + 1.7 + rng() * 0.3, -D + 0.06, -D + 0.24, C(PEOPLE[Math.floor(rng() * PEOPLE.length)], 0.66), { sides: false, bottom: false });
    const c = k % 2 ? u1 - 1.5 : u0 + 0.35;
    ebox(lit, e, c, c + 1.15, y0, y0 + 1.0, -D + 0.15, -D + 0.45, C(0x86603f, 0.62), { bottom: false });
    for (const u of [mid - 1, mid + 1]) ebox(lit, e, u - 0.08, u + 0.08, head - 0.95, head - 0.8, -D + 0.4, -D + 0.56, C(0xfff0d0, 0.95));
    if (rng() < 0.3) { const q = at(e, c + 0.55, 0, -0.3); person(K, q[0], y0, q[2], PEOPLE[(k * 2) % PEOPLE.length]); }
    equad(glow, e, u0 + 0.15, u1 - 0.15, head - 0.12, head - 0.04, 0, C(0xffd69a, 0.62));
    // sign on the band above
    shopSign(signs, e, mid, head + 0.14, Math.min(0.6, (w - 0.3) / 7.2), nextName++ % NAME_COUNT, 0.05, k % 2 ? 0xffffff : 0xffe2b0);
  }
}

// ---------------------------------------------------------------- S8_CORE ----------------------------------------------------------------
/** the fire stair's plan: from / to = x of foot and head, zn / zs = its two walls, zc = axis */
function coreStair() {
  const s = STAIRS.find(q => q.id === 's8Fire'), zc = s.from[1];
  return { from: s.from[0], to: s.to[0], zc, zn: zc - s.w / 2, zs: zc + s.w / 2 };
}
/** frames of an inner or outer wall: at x = const facing k (+1 east), or at z = const facing k (+1 south); u grows towards south / east */
const wallX = (x, z0, z1, k) => ({ ax: x, az: z0, tx: 0, tz: 1, nx: k, nz: 0, len: z1 - z0 });
const wallZ = (z, x0, x1, k) => ({ ax: x0, az: z, tx: 1, tz: 0, nx: 0, nz: k, len: x1 - x0 });
/** wall y0..y1 with a doorway u0..u1 up to head */
function holed(g, e, y0, y1, col, u0, u1, head) {
  equad(g, e, 0, u0, y0, y1, 0, col); equad(g, e, u1, e.len, y0, y1, 0, col); equad(g, e, u0, u1, head, y1, 0, col);
}
/** green escape sign with the running figure (geometry only), centre u, foot y; the figure runs to the viewer's left (k = -1) or right */
function exitSign(K, e, u, y, d, k = 1) {
  const g = K.lit, r = (e.nz * e.tx - e.nx * e.tz > 0 ? 1 : -1) * k, white = C(0xf4fff6, 0.9);
  ebox(g, e, u - 0.36, u + 0.36, y, y + 0.34, d, d + 0.03, C(0x17a354, 0.9));
  const P = (a, b) => at(e, u + a * r, y + b, d + 0.036);
  const tri = (a, b, c) => g.tri(P(...a), P(...b), P(...c), white, e.nx, 0, e.nz);
  const bar = (a, b, w) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = -(b[1] - a[1]) / l * w, z = (b[0] - a[0]) / l * w; tri([a[0] + x, a[1] + z], [b[0] + x, b[1] + z], [b[0] - x, b[1] - z]); tri([a[0] + x, a[1] + z], [b[0] - x, b[1] - z], [a[0] - x, a[1] - z]); };
  tri([-0.13, 0.245], [-0.07, 0.245], [-0.07, 0.3]); tri([-0.13, 0.245], [-0.07, 0.3], [-0.13, 0.3]);    // head
  bar([-0.12, 0.23], [-0.17, 0.14], 0.022); bar([-0.17, 0.14], [-0.1, 0.1], 0.02); bar([-0.1, 0.1], [-0.11, 0.04], 0.018);
  bar([-0.17, 0.14], [-0.22, 0.08], 0.02); bar([-0.22, 0.08], [-0.29, 0.06], 0.017);
  bar([-0.13, 0.2], [-0.06, 0.17], 0.015); bar([-0.14, 0.2], [-0.23, 0.19], 0.015);
  bar([0.06, 0.17], [0.22, 0.17], 0.025); tri([0.2, 0.1], [0.31, 0.17], [0.2, 0.24]);                    // arrow
}
/** the stair house on S8E's roof: dark cladding with the bar's neon name towards the lounge, door4, the lift overrun */
function stairHouse(K) {
  const { far, glow, signs } = K, { x0, x1, z0, z1, y1, door4: d, lift: lf } = S8_CORE;
  const lounge = UPPER.find(f => f.id === 'l4Lounge').poly[0], e = wallZ(z1, lounge[0], x1, 1);
  const u = d.x - e.ax, clad = C(CHAR), head = L4 + 2.3;
  holed(far, e, FASCIA4, y1, clad, u - d.w / 2, u + d.w / 2, head);
  for (let x = 0.9; x < u - d.w / 2 - 0.5; x += 1.8) equad(far, e, x - 0.02, x + 0.02, L4, y1, 0.015, C(0x3a3c46));      // panel joints
  cap(far, [[x0, z0], [x1, z0], [x1, z1], [lounge[0], z1], [x0, z1 - 1]], y1, C(0x5c5e64));
  ebox(far, e, -0.05, e.len, y1 - 0.14, y1 + 0.08, -0.3, 0.08, C(COPE), { sides: false });
  ebox(glow, e, 0.1, e.len - 0.1, y1 - 0.2, y1 - 0.14, 0, 0.05, C(0xfff0d0, 0.55), { sides: false, top: false });
  // the bar's name over the bar
  const h = 0.8, mid = 5.4, half = h * 512 / 72 / 2;
  shopSign(signs, e, mid, L4 + 2.23, h, BAR_NAME, 0.07, 0xff6ad8);
  ebox(glow, e, mid - half, mid + half, L4 + 2.16, L4 + 2.21, 0, 0.07, C(0x4ae8ff, 1.3), { sides: false });
  ebox(glow, e, mid - half, mid + half, y1 - 0.14 - 0.14, y1 - 0.22, 0, 0.07, C(0xff5ac8, 1.1), { sides: false });
  // door case, canopy and the escape sign
  for (const s of [-1, 1]) ebox(far, e, u + s * d.w / 2 - 0.08, u + s * d.w / 2 + 0.08, L4, head, -0.2, 0.08, C(0x9aa0a8), { top: false, bottom: false });
  ebox(far, e, u - d.w / 2 - 0.2, u + d.w / 2 + 0.2, head, head + 0.14, -0.2, 0.55, C(0x9aa0a8));
  ebox(glow, e, u - 0.7, u + 0.7, head - 0.02, head, 0.1, 0.4, C(0xffe2b0, 1), { sides: false, top: false });
  exitSign(K, e, u, head + 0.24, 0.02, -1);
  // lift overrun with louvres
  far.box(lf.x0 - 0.2, lf.x1 + 0.2, y1, y1 + 1.3, z0 + 0.1, lf.z1 + 0.2, C(0x8d9299));
  for (let y = y1 + 0.35; y < y1 + 1.1; y += 0.22) far.quad([lf.x0, y, lf.z1 + 0.22], [lf.x1, y, lf.z1 + 0.22], [lf.x1, y + 0.09, lf.z1 + 0.22], [lf.x0, y + 0.09, lf.z1 + 0.22], C(0x2b2e36), 0, 0, 1);
}
/** inside the core: vestibule with the lift at L3, the fire stair climbing east, the landing at L4 */
function stairCore(K) {
  const { solid, lit, pools, col } = K, { x0, x1, z1, y1, door3, door4, vestibule: v, landing: ld } = S8_CORE, st = coreStair();
  const WALL = C(0xcfd0ca), DADO = C(0x6f8078), FLOOR = [C(0x8c8b86), C(0x97968f)], STEEL = C(0x3c4148), CEIL = C(0xe4e3dd);
  const west = v.x0, VC = L3 + 3.2, SC = y1 - 0.25, HEAD = L3 + 2.4, TOPDOOR = L4 + 2.3;
  const g0 = solid.g; solid.g = -0.3;
  const tiles = (ax, bx, az, bz, y) => { for (let x = ax, i = 0; x < bx - 0.05; x += 0.9, i++) for (let z = az, j = 0; z < bz - 0.05; z += 0.9, j++) solid.flat(x, Math.min(bx, x + 0.89), z, Math.min(bz, z + 0.89), y, FLOOR[(i + j) % 2]); };
  const lamp = (x, y, z, rx, rz) => { lit.flat(x - rx, x + rx, z - rz, z + rz, y, C(0xfff4de, 1), -1); };
  const pool = (x, y, z, rx, rz) => pools.quad([x - rx, y + 0.05, z - rz], [x + rx, y + 0.05, z - rz], [x + rx, y + 0.05, z + rz], [x - rx, y + 0.05, z + rz], C(0xffe6c0, 0.45), 0, 1, 0, [0, 0, 1, 1]);
  /** plain wall with a dark dado and a skirting */
  const plain = (e, y0, top, dado = true) => {
    equad(solid, e, 0, e.len, y0, top, 0, WALL);
    if (dado) equad(solid, e, 0, e.len, y0, y0 + 1.05, 0.012, DADO);
  };

  // ---------- vestibule ----------
  tiles(x0, v.x1, v.z0, v.z1, L3 + 0.008);
  col(x0, v.x1, v.z0, v.z1, L3 - 0.48, L3, 'floor');
  solid.flat(west, v.x1, v.z0, v.z1, VC, CEIL, -1);
  lamp((west + v.x1) / 2, VC - 0.03, (v.z0 + v.z1) / 2, 0.5, 0.5); pool((west + v.x1) / 2, L3, (v.z0 + v.z1) / 2, 1.6, 2.2);
  plain(wallZ(v.z0, west, v.x1, 1), L3, VC);
  plain(wallZ(v.z1, west, v.x1, -1), L3, VC);
  const w = wallX(west, v.z0, v.z1, 1), du = door3.z - v.z0, a = du - door3.w / 2, b = du + door3.w / 2;
  holed(solid, w, L3, VC, WALL, a, b, HEAD);
  // reveal, frame and the steel leaf held open against the north side
  for (const [z, k] of [[door3.z - door3.w / 2, 1], [door3.z + door3.w / 2, -1]]) equad(solid, wallZ(z, x0, west, k), 0, west - x0, L3, HEAD, 0, DADO);
  solid.flat(x0, west, door3.z - door3.w / 2, door3.z + door3.w / 2, HEAD, DADO, -1);
  solid.box(west, west + 0.95, L3 + 0.02, HEAD - 0.05, door3.z - door3.w / 2 - 0.08, door3.z - door3.w / 2 - 0.02, C(0x8d969c), true);
  solid.box(west + 0.66, west + 0.82, L3 + 1.0, L3 + 1.08, door3.z - door3.w / 2 - 0.02, door3.z - door3.w / 2 + 0.02, STEEL, true);
  col(west, west + 0.95, door3.z - door3.w / 2 - 0.1, door3.z - door3.w / 2, L3, HEAD, 'prop');
  const east = wallX(v.x1, v.z0, v.z1, -1), open0 = st.zn - v.z0, open1 = st.zs - v.z0;
  holed(solid, east, L3, VC, WALL, open0, open1, L3 + 2.7);
  for (const u of [open0, open1]) ebox(solid, east, u - 0.06, u + 0.06, L3, L3 + 2.7, -0.02, 0.05, STEEL, { bottom: false });
  ebox(solid, east, open0 - 0.06, open1 + 0.06, L3 + 2.7, L3 + 2.8, -0.02, 0.05, STEEL);
  exitSign(K, east, (open0 + open1) / 2, L3 + 2.82, 0.02, 1);
  // the lift: steel case, two brushed leaves, floor indicator, call panel (no ride)
  const lu = (S8_CORE.lift.z0 + S8_CORE.lift.z1) / 2 - v.z0;
  ebox(solid, east, lu - 0.82, lu + 0.82, L3, L3 + 2.4, 0, 0.04, STEEL, { bottom: false });
  for (const [p, q] of [[-0.7, -0.012], [0.012, 0.7]]) equad(solid, east, lu + p, lu + q, L3 + 0.02, L3 + 2.28, 0.052, C(0xc3cad0));
  ebox(lit, east, lu - 0.25, lu + 0.25, L3 + 2.48, L3 + 2.66, 0, 0.04, C(0x191b20));
  ebox(lit, east, lu - 0.06, lu + 0.06, L3 + 2.52, L3 + 2.62, 0.04, 0.05, C(0xffa844, 1));
  const call = open0 - 0.22;
  ebox(solid, east, call - 0.08, call + 0.08, L3 + 1.0, L3 + 1.4, 0, 0.035, C(0xd7dce0));
  for (const y of [1.13, 1.27]) ebox(lit, east, call - 0.025, call + 0.025, L3 + y, L3 + y + 0.05, 0.035, 0.045, C(0xffa844, 0.9));
  // extinguisher cabinet
  const south = wallZ(v.z1, west, v.x1, -1);
  ebox(solid, south, 1.2, 1.75, L3 + 0.3, L3 + 1.15, 0, 0.16, C(0xc83a30));
  equad(lit, south, 1.32, 1.63, L3 + 0.75, L3 + 1.0, 0.17, C(0xf4f0f8, 0.6));
  col(west + 1.2, west + 1.75, v.z1 - 0.16, v.z1, L3 + 0.3, L3 + 1.15, 'prop');

  // ---------- the stair ----------
  const len = st.to - st.from, n = Math.ceil((L4 - L3) / 0.19), rise = (L4 - L3) / n, run = len / n;
  for (let i = 0; i < n; i++) {
    const ax = st.from + i * run, y = L3 + (i + 1) * rise;
    solid.flat(ax, ax + run, st.zn, st.zs, y, FLOOR[i % 2]);
    solid.quad([ax, y - rise, st.zn], [ax, y - rise, st.zs], [ax, y, st.zs], [ax, y, st.zn], C(0x5d5c58), -1, 0, 0);
    lit.flat(ax, ax + 0.06, st.zn + 0.04, st.zs - 0.04, y + 0.008, C(0xe8c030, 0.75));
    col(ax, ax + run, st.zn, st.zs, L3 - 0.45, y, 'stair');
  }
  for (const [z, k] of [[st.zn, 1], [st.zs, -1]]) {
    const up = (top0, top1, d, c) => solid.quad([st.from, L3, z + k * d], [st.to, L4, z + k * d], [st.to, top1, z + k * d], [st.from, top0, z + k * d], c, 0, 0, k);
    up(SC, SC, 0, WALL);                                            // wall from the pitch line to the ceiling
    up(L3 + 1.0, L4 + 1.0, 0.012, DADO);
    // handrail on brackets, with level ends
    const zr = z + k * 0.09, H = 0.98;
    solid.beam([st.from - 0.25, L3 + H, zr], [st.from, L3 + H + rise, zr], 0.07, STEEL);
    solid.beam([st.from, L3 + H + rise, zr], [st.to - run, L4 + H, zr], 0.07, STEEL);
    solid.beam([st.to - run, L4 + H, zr], [st.to, L4 + H, zr], 0.07, STEEL);
    for (let i = 3; i < n; i += 6) solid.beam([st.from + i * run, L3 + H + (i + 1) * rise - 0.03, z], [st.from + i * run, L3 + H + (i + 1) * rise - 0.03, zr], 0.04, STEEL);
  }
  equad(solid, wallX(v.x1 + 0.005, st.zn, st.zs, 1), 0, st.zs - st.zn, VC, SC, 0, WALL);      // over the vestibule's ceiling
  solid.flat(st.from, st.to, st.zn, st.zs, SC, CEIL, -1);
  // lamps: two bulkheads on the south wall, the ceiling over the landing
  for (const f of [0.22, 0.62]) {
    const e = wallZ(st.zs, st.from, st.to, -1), u = f * len, y = L3 + f * (L4 - L3) + 2.3;
    ebox(lit, e, u - 0.22, u + 0.22, y, y + 0.2, 0, 0.09, C(0xfff4de, 1));
    pool(st.from + u, L3 + f * (L4 - L3) + 0.05, st.zc, 1.3, 0.9);
  }
  exitSign(K, wallZ(st.zn, st.from, st.to, 1), len * 0.6, L3 + 0.6 * (L4 - L3) + 1.5, 0.02, 1);

  // ---------- the landing ----------
  const zd = z1 - 0.2;                                               // inner face of the wall with door4
  tiles(ld.x0, ld.x1, ld.z0, z1, L4 + 0.008);
  col(ld.x0, ld.x1, ld.z0, z1, L4 - 0.48, L4, 'floor');
  solid.flat(ld.x0, ld.x1, ld.z0, zd, SC, CEIL, -1);
  lamp((ld.x0 + ld.x1) / 2, SC - 0.03, (ld.z0 + zd) / 2, 0.45, 0.45); pool((ld.x0 + ld.x1) / 2, L4, (ld.z0 + zd) / 2, 1.8, 1.8);
  plain(wallZ(ld.z0, ld.x0, ld.x1, 1), L4, SC);
  plain(wallX(ld.x1, ld.z0, zd, -1), L4, SC);
  plain(wallX(ld.x0, ld.z0, st.zn, 1), L4, SC);
  plain(wallX(ld.x0, st.zs, zd, 1), L4, SC);
  const s = wallZ(zd, ld.x0, ld.x1, -1), u4 = door4.x - ld.x0, c = u4 - door4.w / 2, d = u4 + door4.w / 2;
  holed(solid, s, L4, SC, WALL, c, d, TOPDOOR);
  for (const [x, k] of [[door4.x - door4.w / 2, 1], [door4.x + door4.w / 2, -1]]) equad(solid, wallX(x, zd, z1, k), 0, z1 - zd, L4, TOPDOOR, 0, DADO);
  solid.flat(door4.x - door4.w / 2, door4.x + door4.w / 2, zd, z1, TOPDOOR, DADO, -1);
  exitSign(K, s, u4, TOPDOOR + 0.14, 0.02, 1);
  // its leaf stands open outwards, on the lounge side
  solid.box(door4.x - door4.w / 2 - 0.08, door4.x - door4.w / 2 - 0.02, L4 + 0.02, TOPDOOR - 0.05, z1, z1 + 0.9, C(0x8d969c), true);
  col(door4.x - door4.w / 2 - 0.1, door4.x - door4.w / 2, z1, z1 + 0.9, L4, TOPDOOR, 'prop');
  solid.g = g0;

  // ---------- walls: nothing but these ways, up to the roof of the stair house ----------
  const wall = (ax, bx, az, bz, y0 = L3 - 0.5, top = y1) => col(ax, bx, az, bz, y0, top, 'wall');
  wall(x0, west, v.z0, door3.z - door3.w / 2, L3 - 0.5, VC); wall(x0, west, door3.z + door3.w / 2, v.z1, L3 - 0.5, VC);
  wall(x0, west, door3.z - door3.w / 2, door3.z + door3.w / 2, HEAD, VC);
  wall(west, v.x1, v.z0 - 0.2, v.z0, L3 - 0.5, VC); wall(west, v.x1, v.z1, v.z1 + 0.2, L3 - 0.5, VC);
  wall(v.x1, v.x1 + 0.2, v.z0, st.zn, L3 - 0.5, VC);
  wall(st.from, st.to, st.zn - 0.2, st.zn); wall(st.from, st.to, st.zs, st.zs + 0.2);
  wall(ld.x0 - 0.2, ld.x1 + 0.2, ld.z0 - 0.2, ld.z0, L4 - 0.5);
  wall(ld.x1, x1, ld.z0, z1, L4 - 0.5);
  wall(ld.x0 - 0.2, ld.x0, ld.z0, st.zn, L4 - 0.5); wall(ld.x0 - 0.2, ld.x0, st.zs, z1, L4 - 0.5);
  wall(ld.x0, door4.x - door4.w / 2, zd, z1, L4 - 0.5); wall(door4.x + door4.w / 2, ld.x1, zd, z1, L4 - 0.5);
  wall(door4.x - door4.w / 2, door4.x + door4.w / 2, zd, z1, TOPDOOR);
  // the stair house outside the landing
  wall(x0 + 0.2, ld.x0, z1 - 0.2, z1, L4 - 0.5); wall(x0, x0 + 0.2, S8_CORE.z0, z1, L4 - 0.5);
  // over door3 on the walk: the lounge's name points the way up
  const out = wallX(x0, v.z0, v.z1, -1);
  for (const u of [a, b]) ebox(K.far, out, u - 0.08, u + 0.08, L3, HEAD, -0.05, 0.1, C(0x9aa0a8), { bottom: false });
  ebox(K.far, out, a - 0.2, b + 0.2, HEAD, HEAD + 0.12, -0.05, 0.4, C(0x9aa0a8));
  ebox(K.glow, out, a, b, HEAD - 0.03, HEAD, 0.05, 0.3, C(0xffe2b0, 1), { sides: false, top: false });
  exitSign(K, out, du, HEAD + 0.18, 0.06, 1);
  // a blade sign south of the door, seen from the walk up from the escalators
  const blade = wallZ(door3.z + door3.w / 2 + 0.25, x0 - 0.95, x0, 1);
  ebox(K.solid, blade, 0, 0.95, L3 + 2.45, L3 + 2.95, -0.06, 0, C(0x17191d));
  exitSign(K, blade, 0.47, L3 + 2.53, 0.01, 1);
  ebox(K.solid, out, du - 1.2, du + 1.2, HEAD + 0.58, HEAD + 0.98, 0.04, 0.1, C(0x17191d));
  shopSign(K.signs, out, du, HEAD + 0.6, 0.34, BAR_NAME, 0.115, 0xff6ad8);
}
