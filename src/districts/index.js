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
  // phase 2 (ground-cover merge, ~0.25 s) only touches the fillCover layer: run it paced after the first frame instead of blocking the load.
  // report.fill is the live report object (phase2Ms / cover* fields appear when it completes; ctx.fillReady resolves then).
  if (fill) {
    report.fill = fill.report;
    ctx.fillReady = (typeof window !== 'undefined' && typeof requestAnimationFrame === 'function' ? fill.finalizeLater() : Promise.resolve(fill.finalize()))
      .catch((e) => console.error('[districts] fill finalize failed:', e));
  }
  ctx.districtReport = report;
  ctx.createDistrictKit = (d) => createDistrictKit(ctx, d);   // debug / tests: placement checks from the console
}
