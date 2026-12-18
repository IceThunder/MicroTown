// Shared constants for the hollow interchange 東中央駅 (S4): read by the old underground module (to skip what this replaces)
// and by src/hollow/samples/metroStation.js.
export const HOLLOW_STATION_ID = 'S4';
/** sunken plaza open to the sky (world rect); the old plan plaza (450,-28, 20x16) is replaced by this one (40 x 24) */
export const HOLLOW_PLAZA = { x0: 424, x1: 464, z0: -40.2, z1: -16.2 };
export const isHollowStation = (id) => id === HOLLOW_STATION_ID;

// ---- city-wide hollow metro rollout (src/hollow/city/metro.js): every underground station is hollow ----
/** metro stations (plan.transit.stations with `underground`) other than the hand-built S4 */
export const hollowMetroStations = (plan) => ((plan && plan.transit && plan.transit.stations) || []).filter((s) => s.underground && s.id !== HOLLOW_STATION_ID);
/** true for S4 and every station made hollow by city/metro.js (underground.js / plaza.js skip their own station boxes / shafts / stairs for these) */
export const isHollowAny = (id, plan) => id === HOLLOW_STATION_ID || hollowMetroStations(plan).some((s) => s.id === id);
/** door ids of all entrances of the city-rollout hollow metro stations (kiosk doors carry no stationId, so the open-interior manager filters by id) */
export function hollowMetroDoorIds(plan) {
  const out = new Set();
  for (const s of hollowMetroStations(plan)) for (const e of s.entrances || []) out.add(e.doorId);
  return out;
}
/** concourse geometry shared with underground.js: half length along the tunnel axis, half width, stub length */
export const METRO_CONC = { HL: 44.4, HW: 15.8, STUB: 16.4 };
/** tunnel axis + centre line of a metro station: from the underground line path nearest to the station */
export function metroFrame(plan, st) {
  const line = ((plan.transit && plan.transit.lines) || []).find((l) => l.mode === 'metro' && (l.stationIds || []).includes(st.id));
  const P = line && line.path;
  let axis = 'x', cx = st.x, cz = st.z;
  if (P && P.length > 1) {
    let bi = 0, bd = 1e18;
    P.forEach((p, i) => { const d = (p.x - st.x) ** 2 + (p.z - st.z) ** 2; if (d < bd) { bd = d; bi = i; } });
    const a = P[Math.max(0, bi - 1)], b = P[Math.min(P.length - 1, bi + 1)];
    axis = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z) ? 'x' : 'z';
    cx = axis === 'x' ? st.x : P[bi].x; cz = axis === 'x' ? P[bi].z : st.z;
  }
  return { axis, cx, cz, line };
}

/** ground footprints (x0,x1,z0,z1) of S4's street stairs (NE + SW entrance trenches with canopies, LRT access stair) + its plaza and plaza stair:
 *  street props keep out of these. Mirrors the constants in metroStation.js. */
export const HOLLOW_S4_KEEPOUT = [
  { x0: 512.2, x1: 525.5, z0: -16.0, z1: -11.2, id: 'S4' },        // NE entrance trench (descends west), +1.5 m approach at the east top end
  { x0: 464.2, x1: 468.8, z0: 15.4, z1: 29.0, id: 'S4' },          // SW entrance trench (descends north), +1.5 m approach
  { x0: 424, x1: 464.4, z0: -40.2, z1: -16.2, id: 'S4' },          // sunken plaza + its stair
  { x0: 466.2, x1: 469.0, z0: -40.0, z1: -24.0, id: 'S4' },        // LRT access stair on the west sidewalk
];
