// Pipeline step 'districts' (right after hollow): per-district refinement (issue #2, DISTRICTS.md).
// Each district lives in its own file src/districts/<key>.js exporting refine(kit) — one contributor / agent per file.
import { createDistrictKit } from './kit.js';
import { buildFill } from './fill/index.js';   // block-interior fill (issue #36): runs before the refine modules, finalised after them
import * as NW from './nw.js'; import * as NC from './nc.js'; import * as NE from './ne.js';
import * as MW from './mw.js'; import * as MC from './mc.js'; import * as ME from './me.js';
import * as SW from './sw.js'; import * as SC from './sc.js'; import * as SE from './se.js';

const MODULES = { NW, NC, NE, MW, MC, ME, SW, SC, SE };

export async function buildDistrictDetails(ctx) {
  const report = {};
  let fill = null;
  try { fill = await buildFill(ctx); } catch (e) { console.error('[districts] fill failed:', e); }
  for (const d of ctx.plan.districts || []) {
    const mod = MODULES[d.key];
    if (!mod?.refine) continue;
    const kit = createDistrictKit(ctx, d);
    const t0 = performance.now();
    try { await mod.refine(kit); } catch (e) { console.error(`[districts] ${d.key} refine failed:`, e); continue; }
    report[d.key] = { ...kit._finish(), ms: +(performance.now() - t0).toFixed(1) };
  }
  if (fill) { try { report.fill = fill.finalize(); } catch (e) { console.error('[districts] fill finalize failed:', e); } }
  ctx.districtReport = report;
  ctx.createDistrictKit = (d) => createDistrictKit(ctx, d);   // debug / tests: placement checks from the console
}
