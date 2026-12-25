// Fast exact terrain probe for the district placement code (issue #67). terrainHeight() walks the whole river polyline per call;
// away from the river channel and the lake basin only local land relief contributes, so a 40 m cell grid (lazily classified with one exact
// call per cell, using the 1-Lipschitz bound of distToRiver) answers "dry" without touching it. Wet cells fall through to the real
// ctx.terrainHeight, so results are bit-identical.
import { distToRiver, lakeNorm, RIVER, LAKE } from '../plan/cityPlan.js';

const G = 40, S = 8, HALFDIAG = G * Math.SQRT1_2 + 0.5, SUPER = G * S, SUPERDIAG = SUPER * Math.SQRT1_2 + 0.5;
export function createTerrainProbe(ctx) {
  const th = ctx.terrainHeight, wet = new Map(), sup = new Map(), lakeK = HALFDIAG / Math.min(LAKE.rx, LAKE.rz), lakeKS = SUPERDIAG / Math.min(LAKE.rx, LAKE.rz), hw = RIVER.halfWidth;
  return (x, z) => {
    const i = Math.floor(x / G), j = Math.floor(z / G), k = i * 100003 + j;
    let w = wet.get(k);
    if (w === undefined) {
      const si = Math.floor(i / S), sj = Math.floor(j / S), sk = si * 100003 + sj;
      let sw = sup.get(sk);
      if (sw === undefined) {      // 320 m super cell: wholly dry -> every 40 m cell in it is dry without a polyline walk
        const cx = (si + 0.5) * SUPER, cz = (sj + 0.5) * SUPER;
        sw = distToRiver(cx, cz) - SUPERDIAG < hw || lakeNorm(cx, cz) - lakeKS < 1 ? 1 : 0; sup.set(sk, sw);
      }
      if (!sw) w = 0;
      else { const cx = (i + 0.5) * G, cz = (j + 0.5) * G; w = distToRiver(cx, cz) - HALFDIAG < hw || lakeNorm(cx, cz) - lakeK < 1 ? 1 : 0; }
      wet.set(k, w);
    }
    return w ? th(x, z) : (ctx.landRise?.(x, z) ?? 0);
  };
}
