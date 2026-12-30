// The third-floor balconies of layout.L3_BALCONIES (seen, not walked): cantilever slabs hugging the walls, a fascia (the decks' polished
// metal on S6, amber timber boards on S9's wing), clear glass railing, a warm LED line, pale soffit with downlights, planters, café sets
// and people.
import { PAVILIONS, L3_BALCONIES, L3 } from './layout.js';
import { C, edgesOf, at, ebox, equad, cap, lit_ } from './geo.js';
import { fasciaPanel, FASCIA, polyDist } from './common.js';

const DEPTH = 2.2, BACK = 0.45;                     // depth in front of the wall line; the slab reaches back to the core wall
const Y0 = L3 - 0.48, Y1 = L3 + 0.42, RAIL = L3 + 1.25;
const NORMAL = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
/** does edge e of volume p face one of its balcony sides? */
export const plazaSide = (p, e) => !!L3_BALCONIES[p.id]?.some(s => e.nx * NORMAL[s][0] + e.nz * NORMAL[s][1] > 0.3);

/** an open path (running along a clockwise outline) moved out by d, mitred at the joints */
function offset(pts, d) {
  const n = pts.slice(1).map((q, i) => { const p = pts[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
  return pts.map((p, i) => {
    const a = n[Math.max(0, i - 1)], b = n[Math.min(n.length - 1, i)], k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}
/** balcony of volume p on its third-floor outline: the run of walls facing its balcony sides. poly = slab, spans = number of outer edges */
function slabOf(p, wall) {
  const E = edgesOf(wall), n = E.length, on = E.map(e => plazaSide(p, e)), first = on.findIndex((v, i) => v && !on[(i + n - 1) % n]);
  const path = [wall[first]];
  for (let k = 0; k < n && on[(first + k) % n]; k++) path.push(wall[(first + k + 1) % n]);
  const out = offset(path, DEPTH), back = offset(path, -BACK), outer = [back[0], ...out, back[back.length - 1]];
  return { poly: [...outer, ...back.slice(1, -1).reverse()], spans: outer.length - 1 };
}

export function buildBalconies(K, walls) {
  const { far, gloss, glass, glow, solid, lit, rng, asset } = K;
  const person = (x, z, y) => {
    const hex = [0xd8584a, 0x3f7fa8, 0xe7e2d6, 0xe7b23c, 0x3a3a42, 0x6d9a62][Math.floor(rng() * 6)];
    lit.prism(x, z, y, y + 0.85, 0.11, 0.14, 4, C(0x3c3c44, 0.7), false, 0.78);
    lit.prism(x, z, y + 0.85, y + 1.5, 0.17, 0.26, 4, C(hex, 0.6), true, 0.3);
    lit.prism(x, z, y + 1.53, y + 1.8, 0.1, 0.12, 4, C(0xe8cfb8, 0.7), true, 0.8);
  };
  let panel = 0;
  const slabs = Object.keys(L3_BALCONIES).map(id => { const p = PAVILIONS.find(q => q.id === id); return { p, ...slabOf(p, walls[id]) }; });
  for (const { p, poly, spans: count } of slabs) {
    const others = slabs.filter(o => o.p !== p && p.one && o.p.one === p.one);
    cap(far, poly, L3 + 0.006, C(0x8d8478));
    lit_(far, 0.55, () => cap(far, poly, Y0, C(0xe4ddd0), -1));
    // no end face or rail where the balcony runs on into the next part of the same building
    const onward = (e) => others.some(o => polyDist(e.ax + e.tx * e.len / 2 + e.nx * 0.3, e.az + e.tz * e.len / 2 + e.nz * 0.3, o.poly) === 0);
    const spans = edgesOf(poly).slice(0, count).flatMap((e, ei) => (onward(e) ? [] : [[e, ei]]));
    spans.forEach(([e, ei]) => {
      const L = e.len, end = ei === 0 || ei === count - 1;
      // dark backing: shows as the joints between the panels
      equad(far, e, 0, L, Y0, Y1, -0.05, C(0x14171c));
      const n = Math.max(1, Math.round(L / 2.4)), du = L / n, gap = L < 1.5 ? 0.006 : 0.015;
      for (let i = 0; i < n; i++) {
        if (p.no !== 'S9') fasciaPanel(gloss, e, i * du + gap, (i + 1) * du - gap, Y0 + 0.11, Y1, 0.04, panel++, FASCIA);   // the decks' metal
        else lit_(far, 0.45, () => equad(far, e, i * du + gap, (i + 1) * du - gap, Y0 + 0.11, Y1, 0.04, C([0xc98222, 0x8c5424, 0xe29c30][panel++ % 3])));
      }
      ebox(far, e, 0, L, Y1, Y1 + 0.05, -0.16, 0.07, C(0xc3d2d6), { sides: end, bottom: false });
      ebox(glow, e, 0, L, Y0 + 0.02, Y0 + 0.09, -0.02, 0.075, C(0xffc478, 0.8), { sides: false });
      equad(glass, e, 0.04, L - 0.04, Y1 + 0.05, RAIL, -0.08, C(0xd6eef6));
      ebox(far, e, 0, L, RAIL, RAIL + 0.06, -0.12, -0.04, C(0x3a3f46), { sides: false });
      if (L > 1.6) for (let i = 0; i <= n; i++) equad(solid, e, Math.max(0, i * du - 0.025), Math.min(L, i * du + 0.025), Y1 + 0.05, RAIL, -0.065, C(0x6a7078));
      if (end || L < 5) return;
      // downlights in the soffit, then planters, café sets and people behind the glass
      for (let u = 1.4; u < L - 1; u += 2.8) { const q = at(e, u, 0, -DEPTH * 0.45); lit.flat(q[0] - 0.14, q[0] + 0.14, q[2] - 0.14, q[2] + 0.14, Y0 - 0.02, C(0xffedd0, 0.95), -1); }
      const turn = Math.atan2(-e.tz, e.tx);
      for (let u = 2.2, k = 0; u < L - 3; u += 3.4 + rng(), k++) {
        const q = at(e, u, 0, -0.55), t = (k + ei) % 3;
        if (t === 0) {
          ebox(far, e, u - 0.6, u + 0.6, L3, L3 + 0.62, -0.75, -0.3, C(0x2e3138), { bottom: false });
          asset('bush', q[0], L3 + 0.55, q[2], { h: 0.8, tint: 0x8fbf6a, ry: turn });
        } else if (t === 1) {
          const s = at(e, u, 0, -1.0);
          asset('cafeSet', s[0], L3 + 0.01, s[2], { s: 1, ry: turn + Math.PI / 2 });
          for (const du2 of [-0.75, 0.75]) { const m = at(e, u + du2, 0, -1.05); person(m[0], m[2], L3); }
        } else { const m = at(e, u + rng(), 0, -0.6); person(m[0], m[2], L3); }
      }
    });
  }
}
