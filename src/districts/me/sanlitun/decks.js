// The walkable floors of all levels (L2 decks and slabs, the open L3 / L4 floors) with soffits, fascias and balustrades, every flight
// (escalators and stairs), the columns, the glass bridge over the north street, the curved white west bridge and the glazed third-floor links.
// All of it comes from layout.js: a balustrade with its collider stands on every stretch of every floor edge where no other floor of that
// level, no head or foot of a flight and no wall of a volume joins. Balconies are cantilevered; nothing hangs below the 5.2 m underside.
// Walkable: floors = 'floor' boxes, steps = 'stair' boxes (rise <= 0.19 m), balustrades = 'rail' boxes.
import { PAVILIONS, DECKS, SLABS, UPPER, STAIRS, LINKS, LG_PORTALS, SCREEN, S8_L3_END, S8_TOP, SKY_CURVE, WEST_CURVE, S8_CORE, FOUNTAIN, POOL, TOTEMS, CROSS_STREET, S7_STEPS, L2, L3, L4, DECK_T, GROUND } from './layout.js';
import { LANE_QUADS, STAIR_QUADS, DOORS, insideAny, inRect, nearAny, footprint, polyDist, fasciaPanel, FASCIA, FASCIA_WHITE } from './common.js';
import { getRegion } from '../../../core/region.js';
import { rectPoly, laneQuad, ribbon, bounds } from './poly.js';
import { C, edgesOf, at, ebox, equad, cap } from './geo.js';
import { arrowSign } from './signs.js';
import { stone } from './flagship.js';

const UNDER = L2 - DECK_T;                                   // deck underside
// the walk over the street shops: lime and olive, like the pixel glass behind it
const FASCIA_LIME = { tones: [[0xdfe6a2, 0x8a9a3c], [0xc9d36e, 0x6f7c2e], [0xe8ecb8, 0x9aa54a], [0xb9c46a, 0x5f6a2a]], warm: 0xe6d08a, glow: -0.2 };
const PAVE = [0x8b8883, 0x97938c, 0x817e79, 0x928e87], WOOD = [0xa2774e, 0x946a44, 0xad845a], PALE = [0xdedbd3, 0xd2cfc7, 0xe6e3dc], ROOF = [0xb7a68c, 0xab9a80, 0xc2b298];
/** floors whose timber and furniture are laid by rooftop.js, and the court whose surface is the slab builder's: structure only here */
const BARE = ['l3Corner', 'l4Lounge', 'l4Court'];
const FENCED = ['l4Court'];                                   // a plain fence round the sports court, no slab edge
/** every walkable floor, by level. t = slab thickness, up = upstand over the floor, rail = height of the balustrade */
const LEVELS = [
  { y: L2, t: DECK_T, up: 0.5, rail: 1.14, floors: [...DECKS.map(d => ({ ...d, poly: rectPoly(d), rect: true })), ...SLABS] },
  ...[L3, L4].map(y => ({ y, t: 0.48, up: 0.42, rail: 1.25, floors: UPPER.filter(u => u.y === y && u.inside !== 'S8_CORE') })),     // the stair core's floors and flight are rooftop.js / chevron.js
];

/** convex polygon [[x,z]] cut to the side k * (p[axis] - v) >= 0 */
function half(poly, axis, v, k) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = (a[axis] - v) * k, fb = (b[axis] - v) * k;
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
/** the parts of a floor that none of the rectangles already covers (so that paving and soffit never lie twice) */
const bare = (poly, rects) => rects.reduce((list, r) => list.flatMap(q => {
  const b = bounds(q);
  if (b.x1 <= r.x0 || b.x0 >= r.x1 || b.z1 <= r.z0 || b.z0 >= r.z1) return [q];
  const mid = half(half(q, 0, r.x0, 1), 0, r.x1, -1);
  return [half(q, 0, r.x0, -1), half(q, 0, r.x1, 1), half(mid, 1, r.z0, -1), half(mid, 1, r.z1, 1)].filter(x => x.length > 2);
}), [poly]);
/** strips of width w along x (axis 0) or z over a polygon, f(piece, i); off shifts the joints */
function strips(poly, axis, w, gap, f, off = 0) {
  const lo = Math.min(...poly.map(p => p[axis])), hi = Math.max(...poly.map(p => p[axis]));
  for (let v = Math.floor((lo - off) / w) * w + off, i = 0; v < hi - 0.01; v += w, i++) { const q = half(half(poly, axis, v, 1), axis, v + w - gap, -1); if (q.length > 2) f(q, i); }
}
/** floor colliders under a convex outline: one box for a rectangle, else strips 0.3 m deep (sticking out a little under the rails) */
function floorBoxes(col, poly, y0, y1) {
  const b = bounds(poly);
  if (poly.length === 4 && poly.every(q => (q[0] === b.x0 || q[0] === b.x1) && (q[1] === b.z0 || q[1] === b.z1))) { col(b.x0, b.x1, b.z0, b.z1, y0, y1, 'floor'); return; }
  strips(poly, 1, 0.3, 0, (q) => { const s = bounds(q); if (s.z1 - s.z0 > 0.001) col(s.x0, s.x1, s.z0, s.z1, y0, y1, 'floor'); });
}
/** rail colliders along edge e from a to b: one box on a straight edge, else short pieces */
function railBoxes(col, e, a, b, y0, y1) {
  const n = Math.min(Math.abs(e.tx), Math.abs(e.tz)) < 0.01 ? 1 : Math.ceil((b - a) / 0.3);
  for (let k = 0; k < n; k++) {
    const p = at(e, a + (b - a) * k / n, 0, -0.16), q = at(e, a + (b - a) * (k + 1) / n, 0, 0);
    col(Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[2], q[2]), Math.max(p[2], q[2]), y0, y1, 'rail');
  }
}
/** outlines that wall a floor at height y off: volumes that rise above it (S8's wing only as far as its third / fourth floor goes) */
function wallsAt(y) {
  const core = y === L4 ? [rectPoly(S8_CORE)] : [];                 // the stair house on S8E's roof
  return PAVILIONS.filter(p => p.h > y + 1.2).flatMap(p => {
    if (p.id !== 'S8E' || y <= L2) return [footprint(p)];
    return y < L4 ? [half(p.poly, 1, S8_L3_END, -1)] : S8_TOP;
  }).concat(core);
}
const lineOf = (s) => {
  const len = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]), tx = (s.to[0] - s.from[0]) / len, tz = (s.to[1] - s.from[1]) / len;
  return { len, tx, tz, y0: s.y0 ?? GROUND, y1: s.y1 ?? L2, on: (u) => [s.from[0] + tx * u, s.from[1] + tz * u] };
};
/** the stretches of floor edges at height y that stay open for the heads and feet of flights */
const openings = (y) => STAIRS.filter(s => !s.inside).flatMap(s => {
  const l = lineOf(s), w = s.w / 2 - 0.05;
  return [...(Math.abs(l.y0 - y) < 0.1 ? [laneQuad(l.on(-0.3), l.on(0.6), w)] : []), ...(Math.abs(l.y1 - y) < 0.1 ? [laneQuad(l.on(l.len - 0.6), l.on(l.len + 0.6), w)] : [])];
});
/** the pixel-glass screen is itself the balustrade of the floors along it */
const screenLine = laneQuad(SCREEN.a, SCREEN.b, 0.15);

/** columns under the second floor: only where a deck runs more than 6 m without a volume within 0.5 m of either side; never in a lane, flight,
 *  way down, street, door, water or under the clear span */
export function deckColumns() {
  const out = [], F = FOUNTAIN, feet = PAVILIONS.map(footprint);
  const carried = (x, z) => feet.some(P => polyDist(x, z, P) <= 0.5);
  const keep = [[S7_STEPS, 0.4], [POOL, 0.4], [{ x0: F.x - F.w / 2, x1: F.x + F.w / 2, z0: F.z - F.d / 2, z1: F.z + F.d / 2 }, 0.5], ...LG_PORTALS.map(p => [p, 0.6]), ...DECKS.filter(d => d.span).map(d => [d, 0.3])];
  const free = (x, z) => Math.abs(z - CROSS_STREET.z) > CROSS_STREET.half + 1.2 && !insideAny(x, z, 0.2) && !nearAny(LANE_QUADS, x, z, 0.25) && !nearAny(STAIR_QUADS, x, z, 0.5) && !keep.some(([r, m]) => inRect(x, z, r, m))
    && !DOORS.some(([u, v]) => Math.hypot(x - u, z - v) < 2.3) && !TOTEMS.some(t => Math.hypot(x - t.at[0], z - t.at[1]) < 1.6);
  for (const d of DECKS) {
    if (d.bridge || d.span) continue;                       // bridges and the clear span hang free
    const alongX = d.x1 - d.x0 >= d.z1 - d.z0, a0 = alongX ? d.x0 : d.z0, a1 = alongX ? d.x1 : d.z1;
    const sides = alongX ? [d.z0 + 0.25, d.z1 - 0.25] : [d.x0 + 0.25, d.x1 - 0.25];
    const P = (a, c) => (alongX ? [a, c] : [c, a]);
    const held = (a) => [d[alongX ? 'z0' : 'x0'], d[alongX ? 'z1' : 'x1']].some(c => carried(...P(a, c)));
    for (let a = a0, from = null; ; a += 0.5) {
      const end = a >= a1 - 0.01;
      if (from === null && !end && !held(a)) from = a;
      if (from !== null && (end || held(a))) {
        const to = end ? a1 : a, len = to - from, n = Math.ceil(len / 7) - 1;
        for (let i = 1; i <= n; i++) search: for (const off of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6]) for (const c of sides) {
          const b = from + len * i / (n + 1) + off; if (b < a0 + 0.2 || b > a1 - 0.2) continue;
          const [x, z] = P(b, c);
          if (free(x, z) && !out.some(q => Math.hypot(q[0] - x, q[1] - z) < 2.5)) { out.push([x, z]); break search; }
        }
        from = null;
      }
      if (end) break;
    }
  }
  return out;
}

export function buildDecks(K) {
  const { far, gloss, glass, glow, solid, lit, col } = K;
  let panel = 0;

  // ---------- floors of every level ----------
  for (const level of LEVELS) {
    const { y: Y, floors } = level, Y0 = Y - level.t, UP = Y + level.up, upper = Y > L2;
    const walls = wallsAt(Y), open = openings(Y), rects = [];
    floors.forEach((d, n) => {
      const curve = d.id.startsWith('westCurve'), golden = d.span || d.id === 'hub', mezz = d.id === 'mezzanine', fence = FENCED.includes(d.id), b = bounds(d.poly);
      const cx = (b.x0 + b.x1) / 2, pal = mezz ? FASCIA_LIME : curve || upper || cx > 1383 ? FASCIA_WHITE : FASCIA, white = pal === FASCIA_WHITE;
      if (!d.ledge) floorBoxes(col, d.poly, Y0, Y);          // a ledge is an edge beam beside an escalator: not walked
      for (const piece of bare(d.poly, rects)) {
        const s = bounds(piece), alongX = s.x1 - s.x0 >= s.z1 - s.z0, long = alongX ? 0 : 1;
        if (!BARE.includes(d.id)) {
          if (curve) strips(piece, 0, 1.5, 0.02, (q, i) => cap(far, q, Y, C(PALE[(i + n) % 3])));
          else if (d.bridge || upper) strips(piece, upper ? 1 : long, upper ? 0.8 : 0.6, 0.03, (q, i) => cap(far, q, Y, C((upper && d.y === L4 ? ROOF : WOOD)[(i + n) % 3])));
          else strips(piece, 1 - long, Math.min(1.3, (alongX ? s.z1 - s.z0 : s.x1 - s.x0) / 2), 0.02, (row, r) =>      // long stone setts in running rows; timber bands over the shops
            strips(row, long, 1.9, 0.02, (q, i) => cap(far, q, Y, C(mezz && r % 3 === 1 ? WOOD[(i + r) % 3] : PAVE[(i * 3 + r * 2 + n) & 3])), r % 2 * 0.95));
        }
        cap(far, piece, Y - 0.035, C(curve ? 0xa8a6a0 : d.bridge || upper ? 0x5a4632 : 0x5f5d59));
        if (d.on && upper) continue;                          // lies on a volume: no underside
        const fg = far.g; far.g = golden ? -0.55 : upper ? -0.45 : curve ? -0.3 : 0.2;
        cap(far, piece, Y0, C(golden || upper ? 0xf0dab4 : curve ? 0xf4f4f0 : 0xd9d5cb), -1); far.g = fg;
        // soffit downlights: the clear span and the hub carry two close rows
        const across = alongX ? s.z1 - s.z0 : s.x1 - s.x0, len = alongX ? s.x1 - s.x0 : s.z1 - s.z0, mid = alongX ? (s.z0 + s.z1) / 2 : (s.x0 + s.x1) / 2;
        const step = golden ? 1.6 : 3.2, k = Math.floor(len / step), r = golden ? 0.13 : 0.14;
        for (let i = 0; i < k; i++) for (const c of golden ? [mid - across / 2 + 0.75, mid + across / 2 - 0.75] : [mid]) {
          const a = (alongX ? s.x0 : s.z0) + (len - (k - 1) * step) / 2 + i * step, [x, z] = alongX ? [a, c] : [c, a];
          if (polyDist(x, z, piece) === 0 && !insideAny(x, z)) lit.flat(x - r, x + r, z - r, z + r, Y0 - 0.035, C(golden ? 0xffdca4 : 0xffedd0, golden ? 1 : 0.95), -1);
        }
      }
      if (d.rect || (upper && d.poly.every(q => (q[0] === b.x0 || q[0] === b.x1) && (q[1] === b.z0 || q[1] === b.z1)))) rects.push(b);

      // edges, skipping every stretch where another floor, a flight or a wall joins
      for (const e of edgesOf(d.poly)) {
        if (d.ledge && !(e.nx < -0.9 || e.nz > 0.9)) continue;          // one balustrade: its west side and the short return to the hub
        const PT = (u, v) => [e.ax + e.tx * u + e.nx * v, e.az + e.tz * u + e.nz * v];
        const joined = (u) => { const p = PT(u, 0.05); return floors.some(o => o !== d && polyDist(p[0], p[1], o.poly) <= 0.02) || open.some(q => polyDist(p[0], p[1], q) <= 0.01) || walls.some(q => polyDist(...PT(u, 0.3), q) <= 0.01); };
        const spans = [];
        for (let u = 0.05, lo = -1; u < e.len + 0.1; u += 0.1) {
          const gap = u < e.len && !joined(u);
          if (gap && lo < 0) lo = u - 0.05;
          if (!gap && lo >= 0) { const hi = Math.min(e.len, u - 0.05); if (hi - lo > 0.15) spans.push([lo, hi]); lo = -1; }
        }
        for (const [a, b] of spans) {
          if (upper && polyDist(...PT((a + b) / 2, 0), screenLine) === 0) { railBoxes(col, e, a, b, Y, Y + level.rail + 0.06); continue; }
          if (fence) { courtFence(K, e, a, b, Y); continue; }
          const back = C(white ? 0xc4c6c2 : 0x56656d), TOP = Y + level.rail;
          ebox(far, e, a, b, Y0, UP - 0.03, -0.14, 0, back, { bottom: false, sides: e.len - (b - a) > 0.3 });
          far.quad(at(e, a, Y, -0.14), at(e, b, Y, -0.14), at(e, b, UP - 0.03, -0.14), at(e, a, UP - 0.03, -0.14), back, -e.nx, 0, -e.nz);
          const k = Math.max(1, Math.round((b - a) / 2.4)), w = (b - a) / k;
          for (let i = 0; i < k; i++) fasciaPanel(gloss, e, a + i * w + 0.015, a + (i + 1) * w - 0.015, Y0, UP, 0.04, panel++, pal);
          gloss.quad(at(e, a, UP, -0.14), at(e, b, UP, -0.14), at(e, b, UP, 0.04), at(e, a, UP, 0.04), C(white ? 0xf1f2ef : 0xc3d2d6), 0, 1, 0);
          ebox(glow, e, a, b, Y0 - 0.055, Y0 - 0.005, -0.02, 0.07, curve ? C(0xdff2ff, 0.95) : C(0xffc888, 0.8), { sides: false, top: false });
          if (mezz && e.nx > 0.5) {                               // the street side: low tinted panels
            const m = Math.max(1, Math.round((b - a) / 1.2)), v = (b - a) / m, TINT = [0xaab83a, 0x87933a, 0xc3cd5c, 0x6f7a30];
            const g = gloss.g; gloss.g = 0.3;
            for (let i = 0; i < m; i++) equad(gloss, e, a + i * v + 0.04, a + (i + 1) * v - 0.04, UP + 0.04, TOP - 0.06, -0.05, C(TINT[(i * 3 + (i >> 2)) % 4]));
            gloss.g = g;
          } else equad(glass, e, a, b, UP, TOP, -0.05, C(0xd4ecf4));
          ebox(far, e, a, b, TOP, TOP + 0.05, -0.085, -0.015, C(curve ? 0xf6f7f5 : mezz ? 0x4c5228 : upper ? 0x3a3f46 : 0xc8ced4), { sides: false });
          railBoxes(col, e, a, b, Y, TOP + 0.06);
        }
      }
    });
  }

  // ---------- columns ----------
  for (const [x, z] of deckColumns()) {
    far.prism(x, z, GROUND, UNDER, 0.16, 0.16, 8, C(0x565c64), false);
    solid.prism(x, z, GROUND, GROUND + 0.12, 0.24, 0.24, 8, C(0x9a968e));
    col(x - 0.16, x + 0.16, z - 0.16, z + 0.16, GROUND, UNDER, 'prop');
  }

  // in the escalator bay the columns under L2 go on up to the third floor, which repeats the second
  const over = LEVELS[1].floors;
  for (const [x, z] of deckColumns()) {
    if (x < 1383 || x > 1400 || !over.some(f => polyDist(x, z, f.poly) === 0)) continue;
    far.prism(x, z, L2, L3 - 0.48, 0.14, 0.14, 8, C(0x565c64), false);
    col(x - 0.14, x + 0.14, z - 0.14, z + 0.14, L2, L3 - 0.48, 'prop');
  }

  for (const s of STAIRS) if (!s.inside) (s.escalator ? escalator : stair)(K, s);
  westPortals(K);
  skybridge(K);

  // ---------- glazed links at the third floor (axis 'x' unless given; the oblique walls of S10 are met deep inside) ----------
  const white = C(0xe7e3da), frame = C(0x4a4e55);
  for (const l of LINKS) {
    const nsl = l.axis === 'z', ext = nsl ? 1.5 : 0.45;                  // reach the recessed core walls
    const [a0, a1, c0, c1] = nsl ? [l.z0 - ext, l.z1 + ext, l.x0, l.x1] : [l.x0 - ext, l.x1 + ext, l.z0, l.z1];
    const y0 = L3, y1 = L3 + 3.1, P = (a, y, c) => (nsl ? [c, y, a] : [a, y, c]);
    const box = (g, u0, u1, ya, yb, v0, v1, col_, bottom) => (nsl ? g.box(v0, v1, ya, yb, u0, u1, col_, bottom) : g.box(u0, u1, ya, yb, v0, v1, col_, bottom));
    box(far, a0, a1, y0 - 0.25, y0, c0, c1, white, true); box(far, a0, a1, y1, y1 + 0.2, c0, c1, white, true);
    const bays = Math.max(2, Math.round((a1 - a0) / 1.6));
    for (const [c, s] of [[c0, -1], [c1, 1]]) {
      const v = c - s * 0.05;
      glass.quad(P(a0, y0, v), P(a1, y0, v), P(a1, y1, v), P(a0, y1, v), C(0xc4e6f2), nsl ? s : 0, 0, nsl ? 0 : s);
      for (let i = 0; i <= bays; i++) { const a = a0 + (a1 - a0) * i / bays; box(far, a - 0.04, a + 0.04, y0, y1, c - 0.06, c + 0.06, frame); }
      box(glow, a0, a1, y0 - 0.2, y0 - 0.12, c + s * 0.02 - 0.02, c + s * 0.02 + 0.02, C(0x8fe0ff, 0.55));
      box(far, a0, a1, y0 + 1.0, y0 + 1.06, c - 0.05, c + 0.05, frame);
    }
    const mid = (c0 + c1) / 2;
    glow.quad(P(a0 + 0.3, y1 - 0.03, mid - 0.25), P(a1 - 0.3, y1 - 0.03, mid - 0.25), P(a1 - 0.3, y1 - 0.03, mid + 0.25), P(a0 + 0.3, y1 - 0.03, mid + 0.25), C(0xfff0d6, 0.7), 0, -1, 0);
    lit.quad(P(a0, y0 + 0.035, c0 + 0.1), P(a1, y0 + 0.035, c0 + 0.1), P(a1, y0 + 0.035, c1 - 0.1), P(a0, y0 + 0.035, c1 - 0.1), C(0xd9c9a8, 0.6), 0, 1, 0);
  }
}

/** a modern outdoor escalator (walkable both ways): level combs at both ends, grooved steel treads with yellow edges, brushed stainless sides,
 *  low glass, black handrails with a lit strip, a closed underside. The newel at the way on shows a green arrow, the other a no-entry disc */
function escalator(K, s) {
  const { glass, solid, lit, signs, col, pool } = K;
  const { len, tx, tz, y0, y1 } = lineOf(s), [fx, fz] = s.from, w = s.w / 2, t = 0.14, up = y0 > 1, base = up ? y0 - 0.45 : y0;
  const sides = [[w - t, w, [w - 0.07]], [-w, -(w - t), [-(w - 0.07)]]], outer = w - 0.07;
  const footGo = (s.escalator === 'up') === (getRegion().drivingSide === 'right');      // left-hand regions swap the lights only
  const P = (u, v, y) => [fx + tx * u - tz * v, y, fz + tz * u + tx * v];
  const box = (u0, u1, v0, v1) => { const a = P(u0, v0, 0), b = P(u1, v1, 0); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])]; };
  const F = 0.7, n = Math.ceil((y1 - y0) / 0.19), rise = (y1 - y0) / n, run = (len - 2 * F) / n, iw = w - 0.14;
  const flat = (g, u0, u1, v0, v1, y, c) => g.quad(P(u0, v0, y), P(u1, v0, y), P(u1, v1, y), P(u0, v1, y), c, 0, 1, 0);
  const sg = solid.g; solid.g = -0.18;
  const treads = [C(0x3a3f47), C(0x444a53)], riser = C(0x23262c), groove = C(0x6b737d), yellow = C(0xffd42a, 0.95);
  for (let i = 0; i < n; i++) {
    const u = F + i * run, y = y0 + (i + 1) * rise;
    flat(solid, u, u + run, -iw, iw, y, treads[i % 2]);
    solid.quad(P(u, -iw, y - rise), P(u, iw, y - rise), P(u, iw, y), P(u, -iw, y), riser, -tx, 0, -tz);
    for (const v of [-iw / 4, iw / 4]) flat(solid, u + 0.1, u + run, v - 0.02, v + 0.02, y + 0.03, groove);
    flat(lit, u, u + 0.07, -iw, iw, y + 0.03, yellow);
    col(...box(u, u + run, -w, w), Math.max(base, y - 0.45), y, 'stair');
  }
  col(...box(len - F, len, -w, w), y1 - 0.45, y1, 'stair');
  if (up) col(...box(0, F, -w, w), base, y0, 'stair');                  // the foot plate reaches out from the floor edge
  // comb plates and landing plates
  for (const [u0, u1, y, c] of [[-0.6, F, y0, F - 0.1], [len - F, len + 0.6, y1, len - F + 0.03]]) {
    flat(solid, u0, u1, -iw, iw, y + 0.035, C(0x9aa1a8));
    flat(lit, c, c + 0.07, -iw, iw, y + 0.07, yellow);
  }
  const knots = [[0, y0], [F, y0 + rise * 0.5], [len - F, y1], [len, y1]];
  const steel = [C(0xbfc5cb), C(0xaab1b8)], cope = C(0x6d747c), black = C(0x121316);
  for (const [va, vb, rails] of sides) {
    const out = [-tz, 0, tx], mid = (va + vb) / 2;                       // out: towards v > 0
    for (let k = 0; k + 1 < knots.length; k++) {
      const [ua, ya] = knots[k], [ub, yb] = knots[k + 1], ta = ya + 0.34, tb = yb + 0.34, ba = Math.max(base, ya - 0.65), bb = Math.max(base, yb - 0.65);
      solid.quad(P(ua, va, ba), P(ub, va, bb), P(ub, va, tb), P(ua, va, ta), steel[k % 2], -out[0], 0, -out[2]);
      solid.quad(P(ua, vb, ba), P(ub, vb, bb), P(ub, vb, tb), P(ua, vb, ta), steel[k % 2], ...out);
      solid.quad(P(ua, va, ta), P(ub, va, tb), P(ub, vb, tb), P(ua, vb, ta), cope, 0, 1, 0);
      if (va > 0 && bb > y0 - 0.5 && (up || bb > y0 + 0.01)) solid.quad(P(ua, -w, ba), P(ub, -w, bb), P(ub, w, bb), P(ua, w, ba), steel[1], 0, -1, 0);      // the closed underside
      for (const v of rails) {
        glass.quad(P(ua, v, ta), P(ub, v, tb), P(ub, v, tb + 0.52), P(ua, v, ta + 0.52), C(0xd4ecf4), ...out);
        solid.beam(P(ua, v, ta + 0.6), P(ub, v, tb + 0.6), 0.11, black);
        lit.beam(P(ua, v, ta + 0.515), P(ub, v, tb + 0.515), 0.035, C(0xeaf6ff, 0.95));
      }
    }
    for (const [u, y, dir] of [[0, y0, -1], [len, y1, 1]]) {
      solid.quad(P(u, va, y0 === y ? base : y - 0.65), P(u, vb, y0 === y ? base : y - 0.65), P(u, vb, y + 0.34), P(u, va, y + 0.34), steel[0], tx * dir, 0, tz * dir);
      for (const v of rails) solid.beam(P(u, v, y + 0.34), P(u, v, y + 0.66), 0.11, black);        // the handrail turns down into the newel
    }
    for (let u = 0; u < len - 0.01; u += 0.6) {
      const y = u < F ? y0 : u > len - F ? y1 : y0 + (y1 - y0) * (u - F) / (len - 2 * F);
      col(...box(u, Math.min(len, u + 0.6), va, vb), Math.max(base, y - 0.4), y + 1.2, 'rail');
    }
  }
  // the little lights on the outer newel: green arrow where one steps on, red no-entry where the flight comes out
  const go = [[0, y0, -1, footGo], [len, y1, 1, !footGo]];
  for (const [u, y, dir, green] of go) {
    const c = P(u, outer, y + 0.17), nx = tx * dir, nz = tz * dir, e = { ax: c[0] + nz * 0.09, az: c[2] - nx * 0.09, tx: -nz, tz: nx, nx, nz, len: 0.18 };
    ebox(solid, e, 0.0, 0.18, y + 0.07, y + 0.29, -0.01, 0.02, black);
    if (green) arrowSign(signs, e, 0.09, y + 0.09, 0.18, 0, 0.055, 0x4dff8a);
    else {
      const p = (a, r) => at(e, 0.09 + Math.cos(a) * r, y + 0.18 + Math.sin(a) * r, 0.055);
      for (let i = 0; i < 8; i++) lit.tri(at(e, 0.09, y + 0.18, 0.055), p(i / 8 * Math.PI * 2, 0.08), p((i + 1) / 8 * Math.PI * 2, 0.08), C(0xff3b30, 0.9), nx, 0, nz);
      equad(lit, e, 0.04, 0.14, y + 0.165, y + 0.195, 0.09, C(0xffffff, 0.8));
    }
  }
  solid.g = sg;
  const f = P(-1.1, 0, 0);
  if (!up) pool(f[0], f[2], 1.6, 1.6, 0xeaf4ff, 0.6);
}

/** one flight of real steps between glass guards with a lit handrail. From the ground: stone treads between stone cheeks, open underneath
 *  (S7's stands on a solid travertine base and rests half way). Upper flights: thin timber treads on a slim white stringer. */
function stair(K, s) {
  const { far, glass, glow, signs, solid, col, pool } = K;
  const { len, tx, tz, y0, y1 } = lineOf(s), [fx, fz] = s.from, up = y0 > 1;
  const solidBase = s.id === 's7', land = solidBase ? 1.2 : 0, n = Math.ceil((y1 - y0) / 0.19), rise = (y1 - y0) / n, run = (len - land) / n, w = s.w / 2, C_W = up ? 0.1 : 0.18;
  const mid = Math.floor(n / 2), lu = mid * run, base = up ? y0 - 0.45 : GROUND;
  const P = (u, v, y) => [fx + tx * u - tz * v, y, fz + tz * u + tx * v];
  const box = (u0, u1, v0, v1) => { const a = P(u0, v0, 0), b = P(u1, v1, 0); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])]; };
  const gbox = (g, u0, u1, v0, v1, ya, yb, c, bottom) => { const b = box(u0, u1, v0, v1); g.box(b[0], b[1], ya, yb, b[2], b[3], c, bottom); };
  const TREAD = up ? [0xb99a72, 0xae8f68] : [0xc9c3b6, 0xbeb8ab];
  const flight = (u0, u1, y, i) => {
    gbox(far, u0, u1, -w + C_W, w - C_W, solidBase ? GROUND : y - (up ? 0.07 : rise + 0.14), y, C(TREAD[i % 2]), !solidBase);
    col(...box(u0, u1, -w, w), Math.max(base, y - 0.45), y, 'stair');
    glow.quad(P(u0 - 0.035, -w + 0.3, y - 0.065), P(u0 - 0.035, w - 0.3, y - 0.065), P(u0 - 0.035, w - 0.3, y - 0.025), P(u0 - 0.035, -w + 0.3, y - 0.025), C(0xffd08a, 0.55), -tx, 0, -tz);
  };
  for (let i = 0; i < n; i++) { const u0 = i * run + (i >= mid ? land : 0); flight(u0, u0 + run, y0 + (i + 1) * rise, i); }
  if (land) flight(lu, lu + land, y0 + mid * rise, mid);
  // cheeks, guards and handrails follow the pitch: [u, height of the walking line]
  const line = land ? [[0, y0 + rise], [lu, y0 + mid * rise + rise * 0.5], [lu + land, y0 + mid * rise + rise * 0.5], [len, y1]] : [[0, y0 + rise], [len, y1]];
  const face = C(solidBase ? 0xe0c8ae : up ? 0xf1f2ef : 0xcbc4b8), cope = C(solidBase ? 0xf0dfca : up ? 0xd9dbd8 : 0xded9cf);
  const drop = up ? 0.4 : 0.55, lip = up ? 0.12 : 0.22;
  const fg = far.g; far.g = -0.22;
  for (const side of [-1, 1]) {
    const vo = side * w, vi = side * (w - C_W), out = [-tz * side, 0, tx * side];
    for (let k = 0; k + 1 < line.length; k++) {
      const [ua, ya] = line[k], [ub, yb] = line[k + 1], ta = ya + lip, tb = yb + lip;
      const ba = solidBase ? GROUND : Math.max(base, ya - drop), bb = solidBase ? GROUND : Math.max(base, yb - drop);
      far.quad(P(ua, vo, ba), P(ub, vo, bb), P(ub, vo, tb), P(ua, vo, ta), face, ...out);
      far.quad(P(ua, vi, ba), P(ub, vi, bb), P(ub, vi, tb), P(ua, vi, ta), face, -out[0], 0, -out[2]);
      far.quad(P(ua, vi, ta), P(ub, vi, tb), P(ub, vo, tb), P(ua, vo, ta), cope, 0, 1, 0);
      const vg = side * (w - C_W / 2);
      glass.quad(P(ua, vg, ta), P(ub, vg, tb), P(ub, vg, tb + 0.85), P(ua, vg, ta + 0.85), C(0xd4ecf4), ...out);
      far.beam(P(ua, vg, ta + 0.87), P(ub, vg, tb + 0.87), 0.07, C(0xc8ced4));
      glow.beam(P(ua, vg, ta + 0.815), P(ub, vg, tb + 0.815), 0.035, C(0xffd9a6, 0.85));
      // a washed line along the outer face
      glow.quad(P(ua, side * (w + 0.035), ya - 0.3), P(ub, side * (w + 0.035), yb - 0.3), P(ub, side * (w + 0.035), yb - 0.24), P(ua, side * (w + 0.035), ya - 0.24), C(0xffc888, 0.7), ...out);
      for (let u = ua; u < ub - 0.01; u += 0.6) {
        const y = ya + (yb - ya) * (u - ua) / (ub - ua);
        col(...box(u, Math.min(ub, u + 0.6), vi, vo), solidBase ? GROUND : Math.max(base, y - 0.4), y + 1.25, 'rail');
      }
    }
    far.quad(P(0, vi, base), P(0, vo, base), P(0, vo, line[0][1] + lip), P(0, vi, line[0][1] + lip), face, -tx, 0, -tz);
  }
  if (up) { far.g = fg; far.quad(P(0, -w, base), P(0, w, base), P(len, w, y1 - drop), P(len, -w, y1 - drop), C(0xe4dfd4), 0, -1, 0); return; }      // light: only the underside
  if (solidBase) {
    // the back of the base under the landing deck, and the coursed plinth on the open side like the wall it leans on
    far.quad(P(len, -w, GROUND), P(len, w, GROUND), P(len, w, UNDER), P(len, -w, UNDER), face, tx, 0, tz);
    col(...box(len - 0.15, len, -w, w), GROUND, L2 - 0.7, 'wall');
    for (const side of [-1, 1]) {
      const a = P(0, side * (w + 0.035), 0), e = { ax: a[0], az: a[2], tx, tz, nx: -tz * side, nz: tx * side, len };
      if (e.nz < 0) for (let k = 0; k < 8; k++) stone(far, e, k * len / 8 + 0.3, Math.min(len, (k + 1) * len / 8 + 0.3), GROUND, Math.max(GROUND + 0.1, GROUND + (y1 - GROUND) * k / 8 - 0.35), 1, k, null, false);
    }
  }
  far.g = fg;
  // the foot: a pool of light and a small lit post with an arrow, where nothing is in its way
  const f = P(-1.2, 0, 0);
  pool(f[0], f[2], Math.abs(tx) * 2 + 1.8, Math.abs(tz) * 2 + 1.8, 0xffd9a0, 0.75);
  for (const side of [1, -1]) {
    const [x, , z] = P(0.25, side * (w + 0.28), 0);
    if (insideAny(x, z, 0.25) || nearAny(LANE_QUADS, x, z, 0.2) || LG_PORTALS.some(p => inRect(x, z, p, 0.3))) continue;
    const u = Math.abs(tx), hx = u * 0.07 + (1 - u) * 0.2, hz = u * 0.2 + (1 - u) * 0.07;
    solid.box(x - hx, x + hx, GROUND, 1.95, z - hz, z + hz, C(0x23262c));
    const e = { ax: x - tx * 0.09 + tz * 0.2, az: z - tz * 0.09 - tx * 0.2, tx: -tz, tz: tx, nx: -tx, nz: -tz, len: 0.4 };
    arrowSign(signs, e, 0.2, 1.45, 0.36, 0, 0.012, 0xffe2b0);
    ebox(glow, e, 0.06, 0.34, 1.3, 1.36, -0.02, 0.012, C(0xffc888, 0.9), { sides: false });
    col(x - hx, x + hx, z - hz, z + hz, GROUND, 1.95, 'prop');
    break;
  }
}

/** the fence round the sports court: slim posts, three rails, a kerb */
function courtFence(K, e, a, b, Y) {
  const { far, col } = K, white = C(0xf2f3ee), n = Math.max(1, Math.round((b - a) / 2.2));
  for (let i = 0; i <= n; i++) ebox(far, e, a + (b - a - 0.08) * i / n, a + (b - a - 0.08) * i / n + 0.08, Y, Y + 1.3, -0.12, -0.04, white, { bottom: false });
  for (const h of [0.5, 0.9, 1.26]) far.beam(at(e, a, Y + h, -0.08), at(e, b, Y + h, -0.08), 0.05, white);
  ebox(far, e, a, b, Y - 0.48, Y + 0.14, -0.16, 0, C(0x8a8f96), { bottom: false, sides: false });
  railBoxes(col, e, a, b, Y, Y + 1.3);
}

/** the slim white legs of the curved bridge, outside the walking line of 三里屯西街 (x 1276..1282) */
function westPortals(K) {
  const { far, glow, solid, col, pool } = K, [p, q] = WEST_CURVE.pts, white = C(0xeef0ee);
  const t = 0.35, l = Math.hypot(q[0] - p[0], q[1] - p[1]), x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l, o = WEST_CURVE.half + 0.15;
  const pairs = [[[x + nx * o, z + nz * o], [x - nx * o, z - nz * o]]];       // the east end rests on the west walk
  for (const [a, b] of pairs) {
    for (const [u, v] of [a, b]) {
      far.prism(u, v, GROUND, UNDER, 0.24, 0.13, 8, white, false);
      glow.prism(u, v, 0.5, 0.58, 0.245, 0.24, 8, C(0xdff2ff, 0.9), false);
      solid.prism(u, v, GROUND, GROUND + 0.12, 0.36, 0.34, 8, C(0x9a968e));
      col(u - 0.22, u + 0.22, v - 0.22, v + 0.22, GROUND, UNDER, 'prop');
      pool(u, v, 1.2, 1.2, 0xdff2ff, 0.45);
    }
    far.beam([a[0], UNDER - 0.14, a[1]], [b[0], UNDER - 0.14, b[1]], 0.26, white);
  }
}

/** the L2 bridge over the north street: steel trusses with glass, a glass roof, lit edges, portal frames at both ends of the crossing. It follows
 *  layout.SKY_CURVE (slanting over the street) and ends along the straight north deck. Floors and balustrades: the loop above. */
function skybridge(K) {
  const { far, glass, glow, solid, col, pool } = K;
  const steel = C(0x3d444e), pale = C(0xdfe5ea), TOP = L2 + 3.25, W = SKY_CURVE.half;
  const north = DECKS.find(d => d.id === 'skybridge'), pts = [...SKY_CURVE.pts.slice(0, -1), [SKY_CURVE.pts.at(-1)[0], north.z0 + 3]];
  const z0 = DECKS.find(d => d.id === 'northWalk').z0, path = [[pts[0][0], z0], ...pts.slice(1)];         // the roof starts beside S1 and S2
  const floors = LEVELS[0].floors.filter(d => !d.bridge);
  const quads = ribbon(path, W);
  for (const q of quads) {
    // left and right side of the piece, running the same way
    for (const [a, b, o] of [[q[0], q[1], q[3]], [q[3], q[2], q[0]]]) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
      let nx = -tz, nz = tx; if ((a[0] - o[0]) * nx + (a[1] - o[1]) * nz < 0) { nx = -nx; nz = -nz; }
      const P = (u, y, d = -0.06) => [a[0] + tx * u + nx * d, y, a[1] + tz * u + nz * d];
      const n = Math.max(1, Math.round(l / 3.2)), bay = l / n;
      for (let i = 0; i < n; i++) {
        const u = i * bay, m = P(u + bay / 2, 0, 0.5);
        if (floors.some(f => polyDist(m[0], m[2], f.poly) < 0.3)) continue;
        far.beam(P(u, L2 + 0.05), P(u, TOP), 0.14, steel);
        far.beam(P(u, i % 2 ? L2 + 0.05 : TOP), P(u + bay, i % 2 ? TOP : L2 + 0.05), 0.09, steel);
        far.beam(P(u + bay, L2 + 0.05), P(u + bay, TOP), 0.14, steel);
        glass.quad(P(u, L2 + 1.2), P(u + bay, L2 + 1.2), P(u + bay, TOP - 0.1), P(u, TOP - 0.1), C(0xbfe6f4), nx, 0, nz);
      }
      far.beam(P(0, TOP + 0.11), P(l, TOP + 0.11), 0.22, pale);
      glow.beam(P(0, TOP + 0.1, 0.1), P(l, TOP + 0.1, 0.1), 0.07, C(0x8fe4ff, 0.9));
    }
    const V = (p, y) => [p[0], y, p[1]];
    glass.quad(V(q[0], TOP + 0.18), V(q[1], TOP + 0.18), V(q[2], TOP + 0.18), V(q[3], TOP + 0.18), C(0xcfeefa), 0, 1, 0);
    far.beam(V(q[0], TOP + 0.08), V(q[3], TOP + 0.08), 0.12, pale);
    far.beam(V(q[1], TOP + 0.08), V(q[2], TOP + 0.08), 0.12, pale);
    glow.beam([(q[0][0] + q[3][0]) / 2, TOP - 0.02, (q[0][1] + q[3][1]) / 2], [(q[1][0] + q[2][0]) / 2, TOP - 0.02, (q[1][1] + q[2][1]) / 2], 0.14, C(0xfff2da, 0.75));
  }
  // portal frames on the two straight stretches, never on the street: one on each kerb side carries the slanting span over it (about 28 m), one more
  // halfway along each stretch; the legs step out until no walking lane or flight is in the way
  const x0 = SKY_CURVE.pts[0][0], x1 = SKY_CURVE.pts.at(-1)[0], kerbS = CROSS_STREET.z + CROSS_STREET.half + 1.5, kerbN = CROSS_STREET.z - CROSS_STREET.half - 1.5;
  for (const [mid, z] of [[x0, (z0 + kerbS) / 2], [x0, kerbS], [x1, kerbN], [x1, (kerbN + pts.at(-1)[1]) / 2]]) {
    const legs = [-1, 1].map(side => {
      for (let o = W + 0.45; o < W + 3.5; o += 0.25) { const x = mid + side * o; if (!nearAny(LANE_QUADS, x, z, 0.4) && !nearAny(STAIR_QUADS, x, z, 0.4) && !insideAny(x, z, 0.3)) return x; }
      return mid + side * (W + 0.45);
    });
    for (const x of legs) {
      far.box(x - 0.22, x + 0.22, GROUND, TOP + 0.9, z - 0.25, z + 0.25, pale);
      glow.box(x - 0.24, x + 0.24, 0.55, 4.4, z - 0.04, z + 0.04, C(0x8fe4ff, 0.75));
      solid.box(x - 0.3, x + 0.3, GROUND, GROUND + 0.14, z - 0.32, z + 0.32, C(0x9a968e));
      col(x - 0.22, x + 0.22, z - 0.25, z + 0.25, GROUND, TOP + 0.9, 'prop');
    }
    far.box(legs[0], legs[1], UNDER - 0.36, UNDER - 0.02, z - 0.2, z + 0.2, steel, true);
    far.box(legs[0] - 0.22, legs[1] + 0.22, TOP + 0.55, TOP + 0.9, z - 0.25, z + 0.25, pale, true);
    glow.box(legs[0], legs[1], TOP + 0.5, TOP + 0.55, z - 0.1, z + 0.1, C(0x8fe4ff, 0.8));
    pool(mid, z, 6, 2.4, 0x9fdcff, 0.3);
  }
}
