// Convex footprints as pure data (no three.js): outlines, separation test, lanes as quads. Points are [x, z], world metres.
export const rectPoly = (r) => [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
export const polyOf = (p) => p.poly || rectPoly(p);
export const bounds = (pts) => ({ x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), z0: Math.min(...pts.map(p => p[1])), z1: Math.max(...pts.map(p => p[1])) });
/** straight stretch a -> b with half width w */
export function laneQuad(a, b, w) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * w, nz = (b[0] - a[0]) / l * w;
  return [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
}
const segDist = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
/** do two convex outlines overlap (touching does not count)? */
export function polyHit(A, B) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], nx = b[1] - a[1], nz = a[0] - b[0];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of A) { const d = q[0] * nx + q[1] * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const q of B) { const d = q[0] * nx + q[1] * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 + 1e-6 || b1 <= a0 + 1e-6) return false;
  }
  return true;
}
/** free distance between two convex outlines (0 = overlapping) */
export function polyGap(A, B) {
  if (polyHit(A, B)) return 0;
  let d = Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let i = 0; i < Q.length; i++) d = Math.min(d, segDist(p, Q[i], Q[(i + 1) % Q.length]));
  return d;
}
/** a bent path as convex quads [left i, left i+1, right i+1, right i], mitred at the joints; edges 0 and 2 are its two sides */
export function ribbon(pts, half) {
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const side = pts.map((p, i) => {
    const a = i ? dir(pts[i - 1], p) : dir(p, pts[1]), b = i < pts.length - 1 ? dir(p, pts[i + 1]) : a, tx = a[0] + b[0], tz = a[1] + b[1], l = Math.hypot(tx, tz), k = half / (l / 2);
    return [p[0] + tz / l * k, p[1] - tx / l * k, p[0] - tz / l * k, p[1] + tx / l * k];
  });
  return side.slice(1).map((q, i) => { const p = side[i]; return [[p[0], p[1]], [q[0], q[1]], [q[2], q[3]], [p[2], p[3]]]; });
}
