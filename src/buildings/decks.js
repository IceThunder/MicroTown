// Sloped walkable / drivable surfaces inside buildings (car park ramps, stairs). Level floors are ordinary 'floor' colliders; the collider
// grid only knows flat tops, so slopes are looked up here by src/player/collision.js and src/traffic/driving.js.
export const getDecks = (ctx) => (ctx.decks ||= create());

function create() {
  const areas = [];
  return {
    areas,
    /**
     * area: { minX, maxX, minZ, maxZ, maxH, maxL, slopes }. maxH / maxL: largest vehicle let in (m).
     * slope: { minX, maxX, minZ, maxZ, ax, az, ya, yb, n, step }: height ya -> yb along the unit axis (ax, az) of the rectangle, repeated n times every `step` m
     */
    add(area) { areas.push(area); return area; },
    areaAt(x, z) { for (let i = 0; i < areas.length; i++) { const a = areas[i]; if (x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ) return a; } return null; },
    /** highest slope surface at or below feet + 0.6 m; -Infinity when there is none (or no feet height is given) */
    groundAt(x, z, feet) {
      const a = feet < 1e6 ? this.areaAt(x, z) : null; let best = -Infinity; if (!a) return best;
      for (let k = 0; k < a.slopes.length; k++) {
        const s = a.slopes[k]; if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
        const y = heightOn(s, x, z), i = Math.min(s.n - 1, Math.floor((feet + 0.6 - y) / s.step)); if (i >= 0 && y + i * s.step > best) best = y + i * s.step;
      }
      return best;
    },
    /** underside of the lowest slope clearly above the feet, or Infinity */
    ceilingAt(x, z, feet) {
      const a = this.areaAt(x, z); let best = Infinity; if (!a) return best;
      for (let k = 0; k < a.slopes.length; k++) {
        const s = a.slopes[k]; if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
        const y = heightOn(s, x, z), i = Math.max(0, Math.floor((feet + 0.6 - y) / s.step) + 1); if (i < s.n) best = Math.min(best, y + i * s.step - 0.3);
      }
      return best;
    },
  };
}
function heightOn(s, x, z) {
  const t = s.ax ? (s.ax > 0 ? x - s.minX : s.maxX - x) / (s.maxX - s.minX) : (s.az > 0 ? z - s.minZ : s.maxZ - z) / (s.maxZ - s.minZ);
  return s.ya + (s.yb - s.ya) * t;
}
