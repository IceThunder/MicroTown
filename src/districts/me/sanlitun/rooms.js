// Walk-in rooms on the second floor and helpers for figures and colliders, shared by S10 and S1 / S6.
import { L2 } from './layout.js';
import { C, ebox, equad, lit_ } from './geo.js';

/** colliders of a convex outline minus free rectangles {x0,x1,z0,z1}: thin strips across z, never sticking out */
export function carvedColliders(col, poly, y0, y1, free) {
  const zs = poly.map(p => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs);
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
  const marks = [z0, z1, ...free.flatMap(f => [f.z0, f.z1]).filter(z => z > z0 && z < z1)].sort((a, b) => a - b);
  for (let m = 0; m + 1 < marks.length; m++) {
    const n = Math.ceil((marks[m + 1] - marks[m]) / 0.45 - 1e-6), h = (marks[m + 1] - marks[m]) / Math.max(1, n);
    for (let k = 0; k < n; k++) {
      const za = marks[m] + k * h, zb = za + h, A = span(za + 1e-6), B = span(zb - 1e-6);
      let runs = [[Math.max(A[0], B[0]), Math.min(A[1], B[1])]];
      for (const f of free) if (f.z0 < zb - 1e-6 && f.z1 > za + 1e-6) runs = runs.flatMap(([a, b]) => [[a, Math.min(b, f.x0)], [Math.max(a, f.x1), b]]);
      for (const [a, b] of runs) if (b - a > 0.05) col(a, b, za, zb, y0, y1, 'wall');
    }
  }
}

/** a standing or walking figure */
export function person(K, x, y, z, hex) {
  const { lit } = K;
  lit.prism(x, z, y, y + 0.85, 0.11, 0.15, 4, C(0x3c3c46, 0.7), false, 0.78);
  lit.prism(x, z, y + 0.85, y + 1.5, 0.17, 0.27, 5, C(hex, 0.66), true, 0.6);
  lit.prism(x, z, y + 1.55, y + 1.82, 0.1, 0.12, 5, C(0xe8ddd0, 0.72));
}

/** floor, ceiling and inward walls of a lobby over rect r; gaps.{n,s,w,e} = [a,b] leaves an opening in that wall (x or z range) */
export function lobbyRoom(K, r, gaps = {}) {
  const { solid, lit } = K, y0 = L2 + 0.03, y1 = L2 + 3;
  lit_(solid, -0.34, () => {
    for (let x = r.x0, i = 0; x < r.x1 - 0.05; x += 1.2, i++) for (let z = r.z0, j = 0; z < r.z1 - 0.05; z += 1.2, j++) solid.flat(x, Math.min(r.x1, x + 1.19), z, Math.min(r.z1, z + 1.19), y0, C((i + j) % 2 ? 0xd8d2c4 : 0xe6e1d5));
  });
  lit_(solid, -0.45, () => solid.flat(r.x0, r.x1, r.z0, r.z1, y1, C(0xf2efe8), -1));
  const wall = (ax, az, bx, bz, nx, nz, hex) => lit_(solid, -0.36, () => solid.quad([ax, y0 - 0.03, az], [bx, y0 - 0.03, bz], [bx, y1, bz], [ax, y1, az], C(hex), nx, 0, nz));
  const run = (from, to, gap, f) => { for (const [a, b] of gap ? [[from, gap[0]], [gap[1], to]] : [[from, to]]) if (b - a > 0.02) f(a, b); };
  run(r.x0, r.x1, gaps.n, (a, b) => wall(a, r.z0, b, r.z0, 0, 1, 0xf0e8da));
  run(r.x0, r.x1, gaps.s, (a, b) => wall(a, r.z1, b, r.z1, 0, -1, 0xf0e8da));
  run(r.z0, r.z1, gaps.w, (a, b) => wall(r.x0, a, r.x0, b, 1, 0, 0xe4d6c0));
  run(r.z0, r.z1, gaps.e, (a, b) => wall(r.x1, a, r.x1, b, -1, 0, 0xc9a878));
  for (let x = r.x0 + 1; x < r.x1 - 0.5; x += 1.6) for (let z = r.z0 + 1; z < r.z1 - 0.5; z += 1.7) lit.flat(x - 0.18, x + 0.18, z - 0.18, z + 0.18, y1 - 0.035, C(0xfff4e0, 1), -1);
}

/** a closed lift door on face e, centred at u, at L2 (visual) */
export function lift(K, e, u) {
  const { solid, glow } = K;
  ebox(solid, e, u - 0.85, u + 0.85, L2, L2 + 2.45, 0, 0.05, C(0x3a3d44));
  lit_(solid, -0.2, () => { for (const [a, b] of [[-0.72, -0.02], [0.02, 0.72]]) equad(solid, e, u + a, u + b, L2 + 0.03, L2 + 2.3, 0.085, C(0xb9c0c6)); });
  ebox(glow, e, u - 0.18, u + 0.18, L2 + 2.55, L2 + 2.66, 0, 0.05, C(0xffb454, 0.9));
}
