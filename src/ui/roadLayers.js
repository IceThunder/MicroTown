// =====================================================================
//  roadLayers - how the 2D maps (minimap, city map) draw plan.roads (RFC 0001 P0b5).
//  Roads are drawn from the per-road segments (a -> b polylines, incl. oblique chords of roadsV2), never from grid lines, and in
//  vertical layers: grade roads first, then raised surfaces (bridge / viaduct / ramp) from low to high, so ramps and bridges
//  paint over the roads they cross. With roadsV2 off this reproduces the old order (all grade roads, then the bridges).
//  Pure data + a tiny style table; no DOM (Node-safe).
// =====================================================================

/** raised = anything that is not paved at grade (isBridge, structure bridge / viaduct / ramp) */
export const isRaised = (r) => !!r.isBridge || (!!r.structure && r.structure !== 'grade');

/** height used to order raised roads (surface height at the higher end; bridges default to the deck level) */
const heightOf = (r, deck) => Math.max(r.ya ?? (r.isBridge ? deck : 0), r.yb ?? (r.isBridge ? deck : 0));

const memo = new WeakMap();
/** { grade: road[], raised: road[] } (raised sorted by height, then id: stable). Cached per plan. */
export function roadLayers(plan) {
  let L = memo.get(plan);
  if (L) return L;
  const deck = (plan.LEVELS && plan.LEVELS.bridgeDeck) || 0.6;
  const grade = [], raised = [];
  for (const r of plan.roads) (isRaised(r) ? raised : grade).push(r);
  raised.sort((p, q) => heightOf(p, deck) - heightOf(q, deck) || p.id - q.id);
  memo.set(plan, L = { grade, raised });
  return L;
}

/** oblique / curved chord (axis null, or a direction that is not along x or z): needs round caps so chords join without gaps */
export const isOblique = (r) => {
  const d = r.dir || { x: r.b.x - r.a.x, z: r.b.z - r.a.z };
  return Math.abs(d.x) > 1e-6 && Math.abs(d.z) > 1e-6;
};

/** class used to pick a colour: the road's own type when the table knows it, else by kind (boulevard / ramp / ...) */
export const styleKey = (r, table) => (table[r.type] ? r.type : table[r.kind] ? r.kind : r.structure === 'ramp' ? 'ramp' : 'avenue');
