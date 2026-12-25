// Filling up, charging, changing the battery: stop the driven car at a pump, in a charging bay or in a swap station (ctx.energyPoints, src/buildings/facilities/energy.js).
// There is no fuel gauge, so this is only shown as notices.
import { S } from '../core/i18n.js';

const TEXT = {
  fuel: [() => S('正在加油…', 'Filling up…', '給油中…'), () => S('已加满，祝一路顺风', 'Tank full. Have a good trip', '満タンです。お気をつけて')],
  charge: [() => S('正在充电…', 'Charging…', '充電中…'), () => S('充电完成，可以出发了', 'Charged. Ready to go', '充電完了。出発できます')],
  swap: [() => S('正在更换电池…', 'Changing the battery…', 'バッテリー交換中…'), () => S('电池已换好，可以出发了', 'Battery changed. Ready to go', '交換完了。出発できます')],
};
const WAIT = 0.6, TIME = 5;

export function createServices(ctx, notice) {
  let at = null, t = 0;
  /** call every frame while driving */
  return function update(dt, x, y, z, speed) {
    const pts = ctx.energyPoints; if (!pts) return;
    if (at) {      // leaving ends it; a new stop starts again
      if (Math.abs(x - at.x) > at.r + 0.6 || Math.abs(z - at.z) > at.r + 0.6) { at = null; return; }
      if (t >= WAIT + TIME) return;
      if (Math.abs(speed) > 0.3) { t = 0; return; }
      const b = t; t += dt;
      if (b < WAIT && t >= WAIT) notice(TEXT[at.kind][0]()); else if (t >= WAIT + TIME) notice(TEXT[at.kind][1]());
      return;
    }
    if (Math.abs(speed) > 0.3) return;
    for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (Math.abs(x - p.x) < p.r && Math.abs(z - p.z) < p.r && Math.abs(y - p.y) < 1.5) { at = p; t = 0; return; } }
  };
}
