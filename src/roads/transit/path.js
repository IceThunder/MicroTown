// Path smoothing, uniform resampling and vertical profile (at-grade in the centre, elevated elsewhere, river span).
import { distToRiver, RIVER } from '../../plan/cityPlan.js';

export const DS = 5;
export const H_EL = 9, H_GR = 0.2, SLOPE = 0.075;
/** grade separation: where two LRT lines cross, the more north-south one climbs to this deck level (lower line trains / pantographs / wire top out at
 *  deck+5.4 m, upper deck underside is H_UP-1.4 m) on ramps of SLOPE_UP (4 %); close crossings stay up in between */
export const H_UP = 17.5, SLOPE_UP = 0.04, RAMP_LEN = (H_UP - H_EL) / SLOPE_UP;

// ---- registry of all LRT raw paths (set by plan/transit.js when the plan is generated; the renderer / hollow code run later in the same page) ----
let LINES = [];
const sigOf = (p) => `${p.length}|${p[0].x},${p[0].z}|${p[p.length - 1].x},${p[p.length - 1].z}`;
export function registerLrtLines(paths) { LINES = paths.map(pts => ({ sig: sigOf(pts), pts })); }
const segX = (a, b, c, d) => {
  const rx = b.x - a.x, rz = b.z - a.z, sx = d.x - c.x, sz = d.z - c.z, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / den, u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? { x: a.x + t * rx, z: a.z + t * rz } : null;
};
/** crossing points of this raw path with the other registered lines where THIS line is the upper one (more north-south at the crossing) */
function upperCrossings(raw) {
  const me = sigOf(raw), out = [];
  for (const L of LINES) {
    if (L.sig === me) continue;
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i], b = raw[i + 1], ml = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (let j = 0; j < L.pts.length - 1; j++) {
        const c = L.pts[j], d = L.pts[j + 1];
        const x = segX(a, b, c, d); if (!x) continue;
        const ol = Math.hypot(d.x - c.x, d.z - c.z) || 1;
        const mv = Math.abs(b.z - a.z) / ml, ov = Math.abs(d.z - c.z) / ol;
        if (mv > ov + 1e-6 || (Math.abs(mv - ov) <= 1e-6 && me > L.sig)) { if (!out.some(q => Math.hypot(q.x - x.x, q.z - x.z) < 6)) out.push(x); }
      }
    }
  }
  return out;
}

function smooth(pts, loop, R) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const v = pts[i];
    if (!loop && (i === 0 || i === n - 1)) { out.push([v.x, v.z]); continue; }
    const p = pts[(i + n - 1) % n], q = pts[(i + 1) % n];
    const d1 = Math.hypot(p.x - v.x, p.z - v.z), d2 = Math.hypot(q.x - v.x, q.z - v.z);
    const c = (v.x - p.x) * (q.z - v.z) - (v.z - p.z) * (q.x - v.x);
    if (d1 < 1e-3 || d2 < 1e-3 || Math.abs(c) < 1e-3 * d1 * d2) { out.push([v.x, v.z]); continue; }
    const r = Math.min(R, d1 / 2, d2 / 2);
    const ax = v.x + (p.x - v.x) / d1 * r, az = v.z + (p.z - v.z) / d1 * r;
    const bx = v.x + (q.x - v.x) / d2 * r, bz = v.z + (q.z - v.z) / d2 * r;
    for (let k = 0; k <= 8; k++) {
      const u = k / 8, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c2 = u * u;
      out.push([a * ax + b * v.x + c2 * bx, a * az + b * v.z + c2 * bz]);
    }
  }
  return out;
}

/** carriageway rectangles of the plan roads: clear(x,z,m) = no carriageway within m metres; half(x,z,tx,tz) = half carriageway
 *  width of the road the path runs ALONG at that point (0 = on none, e.g. on a corner curve / inside an intersection) */
export function roadInfo(plan) {
  const rs = (plan.roads || []).map(r => {
    const h = r.carriageway / 2;
    return r.axis === 'x' ? { ax: 0, x0: r.a.x, x1: r.b.x, z0: r.a.z - h, z1: r.a.z + h, h, sw: r.sidewalk }
      : { ax: 1, x0: r.a.x - h, x1: r.a.x + h, z0: r.a.z, z1: r.b.z, h, sw: r.sidewalk };
  });
  const dist = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
  return {
    clear: (x, z, m) => !rs.some(r => dist(r, x, z) < m),
    /** no carriageway / intersection square within m metres of the axis-aligned box */
    clearRect: (ax0, ax1, az0, az1, m) => !rs.some(r => r.x0 < ax1 + m && r.x1 > ax0 - m && r.z0 < az1 + m && r.z1 > az0 - m),
    half: (x, z, tx, tz) => {
      let b = 0;
      for (const r of rs) if (dist(r, x, z) < 1 && (r.ax ? Math.abs(tz) : Math.abs(tx)) > 0.7) b = Math.max(b, r.h);
      return b;
    },
    /** inside an intersection (carriageways of both axes within m) */
    inCross: (x, z, m = 0) => { let a = 0, b = 0; for (const r of rs) if (dist(r, x, z) <= m) { if (r.ax) b = 1; else a = 1; } return !!(a && b); },
  };
}

export function buildPath(rawPath, loopIn, stationPts, center, road) {
  let pts = rawPath.slice(), loop = loopIn;
  if (!loop) { pts = pts.concat(pts.slice(1, -1).reverse()); loop = true; }
  const poly = smooth(pts, true, 30);
  // cumulative length
  const m = poly.length, cum = [0];
  for (let i = 0; i < m; i++) { const a = poly[i], b = poly[(i + 1) % m]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[m], N = Math.max(8, Math.round(L / DS)), ds = L / N;
  const x = new Float32Array(N), z = new Float32Array(N), tx = new Float32Array(N), tz = new Float32Array(N);
  let k = 0;
  for (let i = 0; i < N; i++) {
    const s = i * ds;
    while (k < m - 1 && cum[k + 1] < s) k++;
    const a = poly[k], b = poly[(k + 1) % m], f = (s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]);
    x[i] = a[0] + (b[0] - a[0]) * f; z[i] = a[1] + (b[1] - a[1]) * f;
  }
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N;
    const dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l; tz[i] = dz / l;
  }
  const P = { N, ds, L, x, z, tx, tz };
  // stations -> nearest sample
  P.stIdx = stationPts.map(sp => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < N; i++) { const d = (x[i] - sp.x) ** 2 + (z[i] - sp.z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  });
  // zones
  const hw = RIVER.halfWidth;
  P.inRiver = new Uint8Array(N);
  const A = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const dr = distToRiver(x[i], z[i]);
    P.inRiver[i] = dr < hw + 4 ? 1 : 0;
    const dc = Math.hypot(x[i] - center.x, z[i] - center.z);
    // at grade ONLY where the track bed is >= 3.5 m clear of every carriageway (no median / dedicated corridor exists on the road
    // network, so a track on a road centre line is always elevated on a viaduct whose piers stand outside the carriageway)
    A[i] = dc < 480 && dr > hw + 130 && road && road.clear(x[i], z[i], 3.5) ? 1 : 0;
  }
  const around = (i, m2, fn) => { const r = Math.ceil(m2 / ds); for (let d = -r; d <= r; d++) fn((i + d + N * 4) % N); };
  const atGradeSt = P.stIdx.map(i => A[i] === 1);
  P.stIdx.forEach((i, j) => { if (atGradeSt[j]) around(i, 50, q => { if (distToRiver(x[q], z[q]) > hw + 130) A[q] = 1; }); });
  P.stIdx.forEach((i, j) => { if (!atGradeSt[j]) around(i, 170, q => { A[q] = 0; }); });
  P.stGrade = P.stIdx.map(i => A[i] === 1);
  // distance (in samples) to nearest A sample, cyclic two-lap relaxation
  const dist = new Float32Array(N).fill(1e9);
  for (let i = 0; i < N; i++) if (A[i]) dist[i] = 0;
  for (let lap = 0; lap < 2; lap++) {
    for (let i = 0; i < N; i++) dist[i] = Math.min(dist[i], dist[(i + N - 1) % N] + 1);
    for (let i = N - 1; i >= 0; i--) dist[i] = Math.min(dist[i], dist[(i + 1) % N] + 1);
  }
  P.h = new Float32Array(N);
  for (let i = 0; i < N; i++) P.h[i] = H_GR + Math.min(H_EL - H_GR, SLOPE * dist[i] * ds);
  // river runs -> span [sL, sR]
  P.span = new Uint8Array(N); P.spans = [];
  for (let i = 0; i < N; i++) {
    if (P.inRiver[i] && !P.inRiver[(i + N - 1) % N]) {
      let j = i; while (P.inRiver[(j + 1) % N] && j - i < N) j++;
      const sL = (i - 3 + N) % N, sR = (j + 3) % N;
      P.spans.push([sL, sR]);
      for (let q = sL; q !== (sR + 1) % N; q = (q + 1) % N) { P.span[q] = 1; P.h[q] = H_EL; }
    }
  }
  // ---- grade separation (see H_UP) ----
  P.cross = [];
  const cps = LINES.length ? upperCrossings(rawPath) : [];
  if (cps.length) {
    const cyc = (a, b) => { const d = Math.abs(a - b); return Math.min(d, N - d) * ds; };
    const ks = [];
    for (const c of cps) {
      const dd = new Float32Array(N); for (let i = 0; i < N; i++) dd[i] = Math.hypot(x[i] - c.x, z[i] - c.z);
      for (let i = 0; i < N; i++) if (dd[i] < 8 && dd[i] <= dd[(i + N - 1) % N] && dd[i] < dd[(i + 1) % N]) ks.push(i);
    }
    ks.sort((a, b) => a - b);
    P.cross = ks;
    const near = (k) => P.stIdx.some(si => cyc(si, k) < 45);
    const flat = ks.map(k => near(k) ? 42 : 16);
    const tent = new Float32Array(N).fill(-1e9);
    for (let i = 0; i < N; i++) ks.forEach((k, q) => { const dd = cyc(i, k); tent[i] = Math.max(tent[i], H_UP - SLOPE_UP * Math.max(0, dd - flat[q])); });
    // crossings closer than two ramps (+ margin): stay up in between
    for (let q = 0; q < ks.length; q++) {
      const a = ks[q], b = ks[(q + 1) % ks.length], q2 = (q + 1) % ks.length, D = (((b - a) % N + N) % N) * ds;
      if (ks.length > 1 && D > 0 && D - flat[q] - flat[q2] < 2 * RAMP_LEN + 60) for (let i = a; i !== b; i = (i + 1) % N) tent[i] = H_UP;
    }
    const near2 = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (tent[i] > P.h[i]) P.h[i] = tent[i];
      if (ks.some((k, q) => cyc(i, k) < flat[q] + RAMP_LEN + 30)) near2[i] = 1;
    }
    // soften the ramp ends (box filter +-3 samples; flat tops are unchanged)
    const h0 = Float32Array.from(P.h);
    for (let i = 0; i < N; i++) {
      if (!near2[i]) continue;
      let sum = 0; for (let d = -3; d <= 3; d++) sum += h0[(i + d + N) % N];
      P.h[i] = sum / 7;
    }
  }
  P.nearCross = (i, m) => P.cross.some(k => { const d = Math.abs(i - k); return Math.min(d, N - d) * ds < m; });
  P.rh = new Float32Array(N); if (road) for (let i = 0; i < N; i++) P.rh[i] = road.half(x[i], z[i], tx[i], tz[i]);
  P.nrm = (i) => [-tz[i], tx[i]];
  /** interpolated pose at arclength s */
  P.at = (s) => {
    s = ((s % L) + L) % L;
    const f = s / ds, i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
    let ax = tx[i] + (tx[j] - tx[i]) * u, az = tz[i] + (tz[j] - tz[i]) * u; const l = Math.hypot(ax, az) || 1;
    return { x: x[i] + (x[j] - x[i]) * u, z: z[i] + (z[j] - z[i]) * u, tx: ax / l, tz: az / l, h: P.h[i] + (P.h[j] - P.h[i]) * u, dh: (P.h[j] - P.h[i]) / ds };
  };
  return P;
}
