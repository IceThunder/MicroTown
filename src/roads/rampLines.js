// =====================================================================
//  rampLines - where white lines have to stop or break at ramp mouths on roadsV2 (issue #114).
//  A ramp's chords run on to the node on the main road's centre line, so its own edge lines must end at the main road, and the main
//  road's solid edge line must open (short dashes) where the ramp joins. Pure functions on the plan; used by viaducts.js and junctions.js.
// =====================================================================
const CELL = 40, DY = 0.7;                 // DY: surfaces closer than this are one level (a deck above / below does not count)
const EDGE_IN = 0.6;                       // another ramp's strip, less its own edge line

/** { hideRamp(road, x, y, z), mouth(x, y, z) } */
export function createRampLines(plan) {
  const grid = new Map();
  const key = (i, j) => i * 4096 + j, cell = (v) => Math.floor(v / CELL) + 1024;
  for (const r of plan.roads) {
    if (r.kind !== 'ramp' && r.kind !== 'boulevard' && r.kind !== 'bridge' && r.kind !== 'approach') continue;
    const h = r.width / 2 + 1;
    const g = { r, ax: r.a.x, az: r.a.z, tx: r.dir.x, tz: r.dir.z, len: r.length, prof: r.profile && r.profile.length > 1 ? r.profile : [{ s: 0, y: r.ya }, { s: r.length, y: r.yb }] };
    for (let i = cell(Math.min(r.a.x, r.b.x) - h); i <= cell(Math.max(r.a.x, r.b.x) + h); i++) for (let j = cell(Math.min(r.a.z, r.b.z) - h); j <= cell(Math.max(r.a.z, r.b.z) + h); j++) {
      const k = key(i, j); (grid.get(k) || grid.set(k, []).get(k)).push(g);
    }
  }
  const heightAt = (g, s) => {
    const p = g.prof; let k = 1; while (k < p.length - 1 && s > p[k].s) k++;
    const u = Math.max(0, Math.min(1, (s - p[k - 1].s) / ((p[k].s - p[k - 1].s) || 1)));
    return p[k - 1].y + (p[k].y - p[k - 1].y) * u;
  };
  const inside = (x, y, z, halfOf) => {
    for (const g of grid.get(key(cell(x), cell(z))) || []) {
      const h = halfOf(g.r); if (!(h > 0)) continue;
      const dx = x - g.ax, dz = z - g.az, s = dx * g.tx + dz * g.tz;
      if (s < -0.8 || s > g.len + 0.8 || Math.abs(dz * g.tx - dx * g.tz) > h) continue;
      if (Math.abs(heightAt(g, s) - y) < DY) return true;
    }
    return false;
  };
  return {
    /** a line of ramp `road` is not drawn here: on the main road (its pavement included) or in the lane of another ramp */
    hideRamp: (road, x, y, z) => inside(x, y, z, (r) => (r.kind !== 'ramp' ? r.width / 2 : r.chainId === road.chainId ? 0 : r.carriageway / 2 - EDGE_IN)),
    /** a ramp crosses the main road's edge line here */
    mouth: (x, y, z) => inside(x, y, z, (r) => (r.kind === 'ramp' ? r.carriageway / 2 : 0)),
  };
}

/** split [0, 1] of a line `len` metres long into runs of equal test(u), step ~0.5 m: [[u0, u1, value], ..] */
export function runsOf(len, test) {
  const n = Math.max(1, Math.ceil(len / 0.5)), out = [];
  for (let i = 0; i < n; i++) {
    const v = test((i + 0.5) / n), last = out[out.length - 1];
    if (last && last[2] === v) last[1] = (i + 1) / n; else out.push([i / n, (i + 1) / n, v]);
  }
  return out;
}
