// Shared layout queries and small fittings of 三里屯: clear walking areas, footprints (rect, angled, cut, rounded) and their wall
// colliders, open facade edges, number plaques, LED screens.
import { PAVILIONS, LANES, STAIRS } from './layout.js';
import { polyOf, rectPoly, laneQuad, bounds } from './poly.js';
import { C, edgesOf, at, ebox, equad, lit_ } from './geo.js';
import { numberSign } from './signs.js';

export const hitRect = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
export const inRect = (x, z, r, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
/** distance from (x,z) to a convex outline, 0 inside */
export function polyDist(x, z, P) {
  let inside = true, sign = 0, d = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], c = dx * (z - a[1]) - dz * (x - a[0]);
    if (c) { if (!sign) sign = Math.sign(c); else if (Math.sign(c) !== sign) inside = false; }
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return inside ? 0 : d;
}
export const LANE_QUADS = LANES.flatMap(l => l.pts.slice(1).map((q, i) => laneQuad(l.pts[i], q, l.half)));
export const STAIR_QUADS = STAIRS.map(s => laneQuad(s.from, s.to, s.w / 2));
export const nearAny = (quads, x, z, m = 0) => quads.some(q => polyDist(x, z, q) <= m);
export const insideAny = (x, z, m = 0) => PAVILIONS.some(p => polyDist(x, z, polyOf(p)) <= m);

/** convex outline with one corner (index i) cut by c metres */
export function chamfer(poly, i, c) {
  const n = poly.length;
  return poly.flatMap((p, k) => {
    if (k !== i) return [p];
    const toward = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) / l * c, p[1] + (q[1] - p[1]) / l * c]; };
    return [toward(poly[(k + n - 1) % n]), toward(poly[(k + 1) % n])];
  });
}
/** rounded corner(s) of a 4-gon: radius r on the listed corner indices */
export function rounded(poly, corners, r, steps = 6) {
  const n = poly.length;
  return poly.flatMap((p, k) => {
    if (!corners.includes(k)) return [p];
    const toward = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) / l * r, p[1] + (q[1] - p[1]) / l * r]; };
    const a = toward(poly[(k + n - 1) % n]), b = toward(poly[(k + 1) % n]), out = [];
    for (let i = 0; i <= steps; i++) {                        // quadratic curve through the corner: close to a circular arc
      const t = i / steps, u = 1 - t, w = 1 + 0.41 * 2 * t * u * 0, m = u * u + 2 * t * u * 0.707 + t * t;
      out.push([(u * u * a[0] + 2 * t * u * 0.707 * p[0] + t * t * b[0]) / m * w, (u * u * a[1] + 2 * t * u * 0.707 * p[1] + t * t * b[1]) / m * w]);
    }
    return out;
  });
}
/** ground-floor outline of a volume */
export function footprint(p) {
  if (p.skin === 'mall') return rounded(rectPoly(p), [2, 3], 9);
  if (p.id === 'N1') return chamfer(rectPoly(p), 3, 5);
  return polyOf(p);
}
/** wall colliders of a convex outline: one box for a rectangle, else thin strips across z that never stick out (error <= 0.45 m) */
export function polyColliders(col, poly, y0, y1, role = 'wall') {
  const b = bounds(poly);
  if (poly.length === 4 && poly.every(q => (q[0] === b.x0 || q[0] === b.x1) && (q[1] === b.z0 || q[1] === b.z1))) { col(b.x0, b.x1, b.z0, b.z1, y0, y1, role); return; }
  const span = (z) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      if (Math.abs(p[1] - q[1]) < 1e-9) { if (Math.abs(p[1] - z) < 1e-6) { lo = Math.min(lo, p[0], q[0]); hi = Math.max(hi, p[0], q[0]); } continue; }
      const t = (z - p[1]) / (q[1] - p[1]);
      if (t >= -1e-9 && t <= 1 + 1e-9) { const x = p[0] + (q[0] - p[0]) * t; lo = Math.min(lo, x); hi = Math.max(hi, x); }
    }
    return [lo, hi];
  };
  const n = Math.ceil((b.z1 - b.z0) / 0.45), h = (b.z1 - b.z0) / n;
  let run = null;
  const flush = () => { if (run) col(run[0], run[1], run[2], run[3], y0, y1, role); run = null; };
  for (let k = 0; k < n; k++) {
    const za = b.z0 + k * h, zb = k === n - 1 ? b.z1 : za + h, A = span(za), B = span(zb), lo = Math.max(A[0], B[0]), hi = Math.min(A[1], B[1]);
    if (!(hi > lo + 0.05)) { flush(); continue; }
    if (run && Math.abs(run[0] - lo) < 0.02 && Math.abs(run[1] - hi) < 0.02) run[3] = zb; else { flush(); run = [lo, hi, za, zb]; }
  }
  flush();
}
/** is the edge of a ground floor open to a walkway (not facing into a neighbour)? */
export const openEdge = (e) => !insideAny(e.ax + e.tx * e.len / 2 + e.nx * 3, e.az + e.tz * e.len / 2 + e.nz * 3);
/** spots in front of shop doors: columns and furniture stay away */
export const DOORS = PAVILIONS.flatMap(p => (['cube', 'tower', 'diamond', 'emerald'].includes(p.skin) ? [] : edgesOf(footprint(p)).filter(e => e.len >= 9 && openEdge(e)).map(e => [e.ax + e.tx * e.len / 2 + e.nx * 1.4, e.az + e.tz * e.len / 2 + e.nz * 1.4])));
/** street-level building number: dark plate on the facade line, u = centre along edge e */
export function numberPlaque(K, e, u, no, y = 2.15, d = 0.04) {
  ebox(K.solid, e, u - 0.68, u + 0.68, y, y + 0.94, d - 0.34, d, C(0x17191d));
  ebox(K.glow, e, u - 0.68, u + 0.68, y - 0.06, y, d - 0.04, d + 0.01, C(0xffc978, 0.7), { sides: false });
  numberSign(K.signs, e, u, y + 0.1, 0.74, no, d + 0.02, 0xffffff);
}
/** plaques on the two most prominent open faces of an outline */
export function plaques(K, poly, no) {
  if (!no) return;
  const E = edgesOf(poly).filter(e => e.len >= 5 && openEdge(e)).sort((a, b) => b.len - a.len);
  if (E.length === 1) { numberPlaque(K, E[0], 1.1, no); numberPlaque(K, E[0], E[0].len - 1.1, no); }
  else E.slice(0, 3).forEach((e) => numberPlaque(K, e, 1.1, no));
}
/** LED screen: a mosaic of slowly shifting hues with a slim frame */
export function ledScreen(K, e, u0, u1, y0, y1, d, seed = 0) {
  const HUES = [0x2b6cff, 0x7a3cf0, 0xe63b8a, 0xff7a3c, 0xffc83c, 0x38d6c4];
  const nu = Math.max(2, Math.round((u1 - u0) / 1.1)), ny = Math.max(2, Math.round((y1 - y0) / 1.1)), du = (u1 - u0) / nu, dy = (y1 - y0) / ny;
  for (let i = 0; i < nu; i++) for (let j = 0; j < ny; j++) {
    const w = Math.sin(i * 0.55 + seed) + Math.sin(j * 0.8 - i * 0.3 + seed * 2), k = Math.floor((w + 2) * 1.4 + seed) % HUES.length;
    equad(K.glow, e, u0 + i * du + 0.02, u0 + (i + 1) * du - 0.02, y0 + j * dy + 0.02, y0 + (j + 1) * dy - 0.02, d, C(HUES[k], 0.42 + 0.14 * ((i + j) % 3)));
  }
  for (const [a, b, c, f] of [[u0 - 0.2, u1 + 0.2, y0 - 0.2, y0], [u0 - 0.2, u1 + 0.2, y1, y1 + 0.2], [u0 - 0.2, u0, y0, y1], [u1, u1 + 0.2, y0, y1]]) ebox(K.far, e, a, b, c, f, d - 0.5, d + 0.05, C(0x1c1f24));
}
/** polished metal fascia: [sky (top), body] per panel tone, plus the warm light of the street caught along the lower edge */
export const FASCIA = { tones: [[0xd3e8ea, 0x7699a2], [0xbfd8de, 0x688993], [0xe2eef0, 0x87a6ae], [0xb5d3d4, 0x5d8288], [0xcadde4, 0x718e9c], [0xdbeae6, 0x7d9f9d]], warm: 0xd9b596, glow: -0.22 };
/** the crisp white cladding of the east side (S1's gallery, its L3 front), faintly pink along the foot */
export const FASCIA_WHITE = { tones: [[0xfbfbf8, 0xe4e5e2], [0xf6f6f3, 0xdcdedc], [0xfefdfb, 0xe9e8e5]], warm: 0xf2dcd8, glow: -0.36 };
/** warm gold-tinted metal: the roof edge of S10C's golden podium */
export const FASCIA_GOLD = { tones: [[0xfae6b8, 0xb79455], [0xf2d9a0, 0xa9854a], [0xfff0cc, 0xc4a466]], warm: 0xf0b878, glow: -0.24 };
/** one mirror panel on edge e from u0..u1, y0..y1, standing d out of the edge: vertical gradient, tone picked by the panel index i.
 *  g = K.gloss, pal = FASCIA or FASCIA_WHITE. Front face only (4 triangles): the caller draws the backing (joints show it) and the top cap. */
export function fasciaPanel(g, e, u0, u1, y0, y1, d = 0.06, i = 0, pal = FASCIA) {
  const [sky, body] = pal.tones[(i * 5 + (i >> 3)) % pal.tones.length], ym = y0 + (y1 - y0) * 0.3;
  const band = (a, b, lo, hi) => {
    const n = g.n; equad(g, e, u0, u1, a, b, d, C(lo));
    const c = C(hi); for (let v = n + 2; v < n + 4; v++) g.K.set(c, v * 3);          // the two upper corners
  };
  lit_(g, pal.glow, () => { band(y0, ym, pal.warm, body); band(ym, y1, body, sky); });
}
export { at };
