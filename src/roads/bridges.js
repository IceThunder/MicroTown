// Bridges: the arch and colour style; decks, ramps and piers live in viaducts.js (RFC 0001 P2b).
import { buildViaducts } from './viaducts.js';

const archColors = [0x2f6ea6, 0xe9ecef, 0x2e7d5b, 0xc9453b];

/**
 * Style hook for viaducts.js: steel arch over the channel. `at(s)` = deck centre {x,y,z,nx,nz} at chain distance s,
 * the arch spans sA..sB (rise <= 22 m, hangers, cross braces).
 */
function emitArch(steel, at, { sA, sB, W, col }) {
  const span = sB - sA, Rise = Math.min(22, span * 0.16), N = 22, topOff = 0.12;
  const P = (s, t, dy) => { const q = at(s); return [q.x + q.nx * t, q.y + dy, q.z + q.nz * t]; };
  steel.rgb(...col);
  for (const sg of [-1, 1]) {
    const t = sg * (W / 2 - 0.5);
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = P(sA + span * u, t, topOff + 0.3 + Rise * 4 * u * (1 - u));
      if (prev) steel.obox(prev, p, 0.9, 1.1);
      prev = p;
    }
    for (let i = 1; i < N; i += 2) { const u = i / N, s = sA + span * u; steel.obox(P(s, t, topOff), P(s, t, topOff + 0.3 + Rise * 4 * u * (1 - u)), 0.14, 0.14); }
  }
  for (let i = 3; i < N - 2; i += 3) { const u = i / N, s = sA + span * u, y = topOff + 0.3 + Rise * 4 * u * (1 - u); steel.obox(P(s, -W / 2 + 0.5, y), P(s, W / 2 - 0.5, y), 0.6, 0.7); }
}

export function buildBridges(ctx) { return buildViaducts(ctx, { archColors, emitArch }); }
