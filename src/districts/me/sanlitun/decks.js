// Second-floor deck ring, its stairs, balustrades and columns, and the glazed third-floor links.
// Walkable: deck / landing = 'floor' boxes, steps = 'stair' boxes (rise <= 0.2 m), balustrades = 'rail' boxes with gaps at stair heads.
import { DECKS, STAIRS, LINKS, PAVILIONS, L2, L3, DECK_T, GROUND } from './layout.js';
import { C, rect, edgesOf, at, ebox, equad } from './geo.js';

// columns stand at pavilion corners / one side of a deck: never on a street strip, in a shop entrance or mid alley
const COLUMNS = [
  ...[1242.3, 1261.7, 1268.3, 1287.7, 1294.3, 1312.4, 1327.6, 1350, 1356.3, 1377.7, 1397.5].map(x => [x, -87.3]),
  ...[-95, -113, -128.6, -149].flatMap(z => [[1263.5, z], [1354.5, z]]),
  [1288.2, -156.6], [1312.4, -156.6], [1327.6, -156.6], [1340, -156.6],
];

const stairRect = (s) => {
  const [a, b] = [s.from, s.to], ax = a[1] === b[1], w = s.w / 2;
  return { x0: Math.min(a[0], b[0]) - (ax ? 0 : w), x1: Math.max(a[0], b[0]) + (ax ? 0 : w), z0: Math.min(a[1], b[1]) - (ax ? w : 0), z1: Math.max(a[1], b[1]) + (ax ? w : 0) };
};

export function buildDecks(K) {
  const { far, glass, glow, solid, lit, col } = K;
  const walk = [...DECKS, ...STAIRS.filter(s => s.landing).map(s => s.landing)];
  const stairs = STAIRS.map(stairRect);
  const white = C(0xe7e3da), steel = C(0x4a4e55), wood = [C(0xa2774e), C(0x946a44), C(0xad845a)];

  // ---------- slabs ----------
  walk.forEach((d, n) => {
    const y = L2 + (n % 2) * 0.004 + (d.id === 'north' || d.id === 'south' ? 0 : 0.008);   // overlapping ends: no coplanar tops
    col(d.x0, d.x1, d.z0, d.z1, L2 - DECK_T, L2, 'floor');
    const alongX = d.x1 - d.x0 >= d.z1 - d.z0;
    // timber boards across the walking direction
    const a0 = alongX ? d.x0 : d.z0, a1 = alongX ? d.x1 : d.z1;
    for (let a = a0, i = 0; a < a1 - 0.01; a += 0.6, i++) {
      const b = Math.min(a1, a + 0.6);
      if (alongX) far.flat(a, b, d.z0 + 0.12, d.z1 - 0.12, y, wood[i % 3]); else far.flat(d.x0 + 0.12, d.x1 - 0.12, a, b, y, wood[i % 3]);
    }
    far.flat(d.x0, d.x1, d.z0, d.z1, L2 - 0.035, white);                 // under the boards
    far.flat(d.x0, d.x1, d.z0, d.z1, L2 - DECK_T, C(0xd6d1c6), -1);
    // edges: fascia, LED line, glass balustrade (skipping every stretch where another deck, landing or stair joins)
    for (const e of edgesOf(rect(d.x0, d.x1, d.z0, d.z1))) {
      const cuts = [];
      for (const o of [...walk, ...stairs]) {
        if (o === d) continue;
        const mx = (u) => e.ax + e.tx * u + e.nx * 0.05, mz = (u) => e.az + e.tz * u + e.nz * 0.05;
        let lo = -1, hi = -1;
        for (let u = 0.05; u < e.len; u += 0.1) if (mx(u) >= o.x0 - 0.02 && mx(u) <= o.x1 + 0.02 && mz(u) >= o.z0 - 0.02 && mz(u) <= o.z1 + 0.02) { if (lo < 0) lo = u - 0.05; hi = u + 0.05; }
        if (lo >= 0) cuts.push([lo, hi]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      let u = 0;
      const spans = [];
      for (const [a, b] of cuts) { if (a - u > 0.15) spans.push([u, a]); u = Math.max(u, b); }
      if (e.len - u > 0.15) spans.push([u, e.len]);
      for (const [a, b] of spans) {
        ebox(far, e, a, b, L2 - DECK_T, L2 + 0.06, -0.14, 0.02, white);
        ebox(glow, e, a + 0.05, b - 0.05, L2 - DECK_T + 0.1, L2 - DECK_T + 0.17, 0.02, 0.05, C(0xffd9a6, 0.6), { sides: false });
        glow.quad(at(e, a, L2 + 0.095, -0.05), at(e, b, L2 + 0.095, -0.05), at(e, b, L2 + 0.095, 0.02), at(e, a, L2 + 0.095, 0.02), C(0xffd9a6, 0.75), 0, 1, 0);
        ebox(glow, e, a, b, L2 - DECK_T - 0.03, L2 - DECK_T + 0.02, -0.02, 0.06, C(0xffc888, 0.6), { sides: false, top: false });
        equad(glass, e, a, b, L2 + 0.1, L2 + 1.05, -0.08, C(0xcfeaf2));
        ebox(far, e, a, b, L2 + 1.05, L2 + 1.11, -0.13, -0.03, steel);
        for (let v = a; v <= b + 0.01; v += (b - a) / Math.max(1, Math.round((b - a) / 2.2))) ebox(solid, e, v - 0.025, v + 0.025, L2, L2 + 1.05, -0.11, -0.05, steel, { top: false, bottom: false });
        const p = at(e, a, 0, -0.16), q = at(e, b, 0, 0);
        col(Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[2], q[2]), Math.max(p[2], q[2]), L2, L2 + 1.1, 'rail');
      }
    }
    // soffit downlights
    for (let a = a0 + 2; a < a1 - 1; a += 4) { const x = alongX ? a : (d.x0 + d.x1) / 2, z = alongX ? (d.z0 + d.z1) / 2 : a; lit.flat(x - 0.18, x + 0.18, z - 0.18, z + 0.18, L2 - DECK_T - 0.02, C(0xffedd0, 0.85), -1); }
  });

  // ---------- columns ----------
  for (const [x, z] of COLUMNS) {
    far.prism(x, z, GROUND, L2 - DECK_T, 0.16, 0.16, 8, steel, false);
    solid.prism(x, z, GROUND, GROUND + 0.12, 0.24, 0.24, 8, C(0x9a968e));
    col(x - 0.16, x + 0.16, z - 0.16, z + 0.16, GROUND, L2 - DECK_T, 'prop');
  }

  // ---------- stairs ----------
  for (const s of STAIRS) {
    const [fx, fz] = s.from, [tx0, tz0] = s.to, len = Math.hypot(tx0 - fx, tz0 - fz), tx = (tx0 - fx) / len, tz = (tz0 - fz) / len;
    const n = Math.ceil((L2 - GROUND) / 0.2), rise = (L2 - GROUND) / n, run = len / n, w = s.w / 2;
    const box = (u0, u1, v0, v1) => {
      const ax = fx + tx * u0 - tz * v0, az = fz + tz * u0 + tx * v0, bx = fx + tx * u1 - tz * v1, bz = fz + tz * u1 + tx * v1;
      return [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)];
    };
    for (let i = 0; i < n; i++) {
      const y = GROUND + (i + 1) * rise, u0 = i * run, u1 = u0 + run;
      const [x0, x1, z0, z1] = box(u0, u1, -w + 0.12, w - 0.12);
      col(...box(u0, u1, -w, w), GROUND, y, 'stair');
      far.box(x0, x1, y - rise - 0.16, y, z0, z1, i % 2 ? C(0xd9d3c6) : C(0xcfc8ba), true);
      // step nosing light
      const [a0, a1, b0, b1] = box(u0, u0 + 0.05, -w + 0.2, w - 0.2);
      glow.box(a0, a1, y - 0.07, y - 0.03, b0 - (tz ? 0.012 : 0), b1 + 0.0, C(0xffd08a, 0.45));
    }
    for (const side of [-1, 1]) {
      const v = side * (w - 0.06), P = (u, y) => [fx + tx * u - tz * v, y, fz + tz * u + tx * v];
      // stringer, sloped glass guard and handrail
      far.quad(P(0, GROUND), P(len, L2 - 0.45), P(len, L2 + 0.05), P(0, GROUND + 0.45), C(0x6a6e74), -tz * side, 0, tx * side);
      glass.quad(P(0, GROUND + 0.45), P(len, L2 + 0.05), P(len, L2 + 1.05), P(0, GROUND + 1.3), C(0xcfeaf2), -tz * side, 0, tx * side);
      far.beam(P(0, GROUND + 1.33), P(len, L2 + 1.08), 0.08, steel);
      far.beam(P(0, GROUND), P(0, GROUND + 1.33), 0.08, steel); far.beam(P(len, L2), P(len, L2 + 1.08), 0.08, steel);
      for (let i = 0; i < n; i += 2) {
        const y = GROUND + i * rise;
        col(...box(i * run, Math.min(len, (i + 2) * run), side * w - 0.06, side * w + 0.06), y, y + 2 * rise + 1.1, 'rail');
      }
    }
  }

  // ---------- glazed links at the third floor ----------
  for (const l of LINKS) {
    const touching = PAVILIONS.filter(p => l.x0 < p.x1 + 0.01 && l.x1 > p.x0 - 0.01 && l.z0 < p.z1 && l.z1 > p.z0);
    if (!touching.length) continue;
    const y0 = L3, y1 = L3 + 3.1, x0 = l.x0 - 0.45, x1 = l.x1 + 0.45;     // reach the recessed core walls
    far.box(x0, x1, y0 - 0.25, y0, l.z0, l.z1, white, true); far.box(x0, x1, y1, y1 + 0.2, l.z0, l.z1, white, true);
    for (const [z, nz] of [[l.z0, -1], [l.z1, 1]]) {
      glass.quad([x0, y0, z - nz * 0.05], [x1, y0, z - nz * 0.05], [x1, y1, z - nz * 0.05], [x0, y1, z - nz * 0.05], C(0xc4e6f2), 0, 0, nz);
      for (let x = l.x0; x <= l.x1 + 0.01; x += (l.x1 - l.x0) / 4) far.box(x - 0.05, x + 0.05, y0, y1, z - 0.06, z + 0.06, steel);
      glow.box(x0, x1, y0 - 0.2, y0 - 0.12, z + nz * 0.02 - 0.02, z + nz * 0.02 + 0.02, C(0x8fe0ff, 0.55));
    }
    glow.flat(x0 + 0.3, x1 - 0.3, (l.z0 + l.z1) / 2 - 0.25, (l.z0 + l.z1) / 2 + 0.25, y1 - 0.03, C(0xfff0d6, 0.5), -1);
  }
}
