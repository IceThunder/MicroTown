// =====================================================================
//  三里屯 on the 2D maps: canvas drawing and map labels shared by cityMap.js and minimap.js.
//  Geometry comes from districts/me/sanlitun/layout.js (pure data). Callers guard with sanlitunOn(plan).
// =====================================================================
import { PAVILIONS, DECKS, SLABS, UPPER, STAIRS, PLAZA, FOUNTAIN, S7_STEPS, PLAZA_TREES, PROMENADE_TREES, POOL, NORTH_COURT, DINING_COURT, WEST_PLAZA, SOUTH_GREEN, CAFE_CORNER, L2_RING, WEDGE_STAIR, WEDGE_UPPER_DOOR, WEDGE_LOWER_DOOR, SCREEN, CANOPY, LG_PORTALS, LIGHT_BOLLARDS, HUB_PLAZA, POCKET_PARK, SHADE_LANE, CROSSINGS, LANES, PIECES, ZONES, ZONE_NAMES, ENTRANCE, ENTRY_WATER, BLOCKS, GROUND, L3, L4, ROUTES, NORTH_GREEN, DESTINATIONS } from '../districts/me/sanlitun/layout.js';
import { polyOf, rectPoly } from '../districts/me/sanlitun/poly.js';
import { pick, S } from '../core/i18n.js';

export const sanlitunOn = (plan) => plan.relocation?.district != null;
export const inSanlitunBlock = (lot) => lot.blockId in BLOCKS;   // generic lot rectangles these replace

export const ZONE_LABEL_S = 0.6;    // px per metre: the four quarter names take over from the single 三里屯 label
export const PIN_S = 0.7;           // destination pins
const DETAIL_S = 0.6;               // decks, stairs, steps, zebra stripes
const NUMBER_S = 1.1;               // building numbers
const CLOSE_S = 1.1;                // trees, canopy, the dashed second-floor ring, the upper flights and the stairs' arrows

const WATER = '#6aa6d9', GREEN = '#9bd28d';   // the maps' water and park colours
const PAVING = { west: '#e6e1d8', south: '#efe2cc', fashion: '#eadfe0', north: '#dedcd3' };
const SKINS = {
  lime: '#bccf73', amber: '#e5b660', coral: '#e28d76', white: '#faf7ef', charcoal: '#80848c',
  darkBronze: '#a08066', darkTimber: '#8a6a5a', cube: '#6fc3e3', emerald: '#35ab82', diamond: '#b3dcf7', prism: '#d3ecf8', mall: '#9fb6c4', hub: '#c45a6c', tower: '#5a4fa0', chevron: '#d39a78', chevronBase: '#d9b597',
};
const LANDMARKS = new Set(['cube', 'tower', 'emerald', 'diamond']);
const vol = (id) => PAVILIONS.find((p) => p.id === id);
const mean = (pts, i) => pts.reduce((a, p) => a + p[i], 0) / pts.length;
// open entrance plaza: from the street corner in between S11C and the S10 building
const [, , WSE, WSW] = vol('S10W').poly, [, , TE, TSE, TSW] = vol('S10').poly, { x1: PX, z1: PZ } = PIECES.south;
const ENTRY_PLAZA = [vol('S11C').poly[1], WSW, WSE, TSW, TSE, TE, [PX, TE[1]], [PX, PZ], [vol('S11C').poly[2][0], PZ], vol('S11C').poly[2]];
// volumes by building number: the parts of a building (and S10 with its glass wedge) are drawn as one shape
const BUILDINGS = new Map();
for (const p of PAVILIONS) { const k = p.no || p.id; if (!BUILDINGS.has(k)) BUILDINGS.set(k, []); BUILDINGS.get(k).push(p); }
// second floor: rects and slanting pieces as one surface; the bridges are white, the rest light blue-grey
// ledges are beams nobody walks on; the floors and the stair inside a closed core are not seen from above
const L2_FLOORS = [...DECKS.filter((d) => !d.ledge).map((d) => ({ pts: rectPoly(d), bridge: d.bridge, span: d.span })), ...SLABS.map((q) => ({ pts: q.poly, bridge: q.bridge, span: q.span }))];
// stacked flights (same axis) are drawn once, as the lowest one
const axis = (t) => String([t.from, t.to]), FLIGHTS = STAIRS.filter((t, i) => !t.inside && STAIRS.findIndex((q) => axis(q) === axis(t)) === i);
// the star canopy: the corners of its outline joined by inward bent edges
const STAR = (() => {
  const P = CANOPY.poly, cx = P.reduce((a, p) => a + p[0], 0) / P.length, cz = P.reduce((a, p) => a + p[1], 0) / P.length;
  return P.flatMap((p, i) => { const q = P[(i + 1) % P.length]; return [p, [cx + ((p[0] + q[0]) / 2 - cx) * 0.55, cz + ((p[1] + q[1]) / 2 - cz) * 0.55]]; });
})();
// markings of the sports court on S11C's roof, inset from the floor's edges
const court = UPPER.find((u) => u.id === 'l4Court').poly, COURT = { x0: court[0][0] + 16, x1: court[1][0] - 3, z0: court[0][1] + 3.3, z1: court[2][1] - 3.6 };
const centre = (id) => { const q = UPPER.find((u) => u.id === id).poly; return [mean(q, 0), mean(q, 1)]; };
export const SANLITUN_CENTER = { x: (PIECES.north.x0 + PIECES.north.x1) / 2, z: (PIECES.north.z0 + PIECES.south.z1) / 2 };   // single label anchor

/** s = canvas units per metre; hair = thinnest visible line (canvas units) */
export function drawSanlitunPlan(g, X, Y, s, hair = 1) {
  const fill = (r, c) => { g.fillStyle = c; g.fillRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s); };
  const stroke = (r, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.strokeRect(X(r.x0), Y(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s); };
  const trace = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); };
  const path = (pts, c, w) => { trace(pts); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  const shape = (pts, c) => { trace(pts); g.closePath(); g.fillStyle = c; g.fill(); };
  const outline = (pts, c, w) => { trace(pts); g.closePath(); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  const detail = s >= DETAIL_S;
  // several outlines as one shape: casing first, then one fill over it, so that no line is left on a shared seam
  const many = (list) => { g.beginPath(); for (const q of list) { q.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); } };
  const casing = (list, c, w) => { many(list); g.lineJoin = 'miter'; g.strokeStyle = c; g.lineWidth = w * 2; g.stroke(); };
  const paint = (list, c) => { many(list); g.fillStyle = c; g.fill(); };
  g.save();
  g.lineCap = 'butt'; g.lineJoin = 'miter'; g.setLineDash([]);

  for (const k of Object.keys(ZONES)) fill(ZONES[k], PAVING[k]);
  if (detail) for (const k of Object.keys(PIECES)) stroke(PIECES[k], 'rgba(120,100,70,.45)', hair);
  // planting first, so lanes and volumes cut into it
  for (const r of [SOUTH_GREEN, NORTH_GREEN, POCKET_PARK, SHADE_LANE]) fill(r, GREEN);
  for (const l of LANES) path(l.pts, l.id === 'diagonal' ? '#ffffff' : '#fbf8f0', Math.max(hair * 0.6, l.half * 2 * s));

  shape(ENTRY_PLAZA, '#fff0d2');
  // open spaces
  for (const r of [PLAZA, WEST_PLAZA, HUB_PLAZA]) fill(r, '#f7d9a8');
  for (const r of [DINING_COURT, CAFE_CORNER]) fill(r, '#f0c8a6');
  fill(NORTH_COURT, '#d6d8c6');
  // the fountain is a flush dry deck: a wet field with rows of jets, no basin
  const F = FOUNTAIN, wet = { x0: F.x - F.w / 2, x1: F.x + F.w / 2, z0: F.z - F.d / 2, z1: F.z + F.d / 2 };
  fill(wet, '#b8dbee');
  if (detail) {
    g.fillStyle = '#2f7fbe';
    const r = Math.max(hair * 0.7, 0.45 * s);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(X(wet.x0 + F.w * (i + 0.5) / 5), Y(wet.z0 + F.d * (j + 0.5) / 4), r, 0, Math.PI * 2); g.fill(); }
  }
  // S7's front steps, rising west to its floor
  if (detail) {
    fill(S7_STEPS, '#e9e4da');
    for (let i = 0; i <= S7_STEPS.n; i++) { const x = S7_STEPS.x0 + (S7_STEPS.x1 - S7_STEPS.x0) * i / S7_STEPS.n; path([[x, S7_STEPS.z0], [x, S7_STEPS.z1]], '#8a8272', hair); }
  }
  fill(POOL, WATER);
  fill(ENTRY_WATER, WATER);
  const zs = (POOL.z0 + POOL.z1) / 2;   // stepping stones west -> east to the diamond's door
  if (detail) for (let x = POOL.x0 + 2; x < POOL.x1; x += 3.5) fill({ x0: x - 0.8, x1: x + 0.8, z0: zs - 1.2, z1: zs + 1.2 }, '#f4f1e8');

  // zebras over the street between the quarters (paint only)
  for (const c of CROSSINGS) {
    if (detail) for (let z = c.z0 + 0.5; z < c.z1 - 0.5; z += 2) fill({ x0: c.x0, x1: c.x1, z0: z, z1: z + 1 }, '#a9a294');
    else fill(c, 'rgba(150,143,128,.55)');
  }

  // buildings: sharp polygons, one shape per building; S7, the tower, N1 and the diamond get a heavy outline and light facets
  for (const parts of BUILDINGS.values()) {
    const main = parts.find((p) => p.skin === 'tower') || parts[0], list = [main, ...parts.filter((p) => p !== main)].map(polyOf), skin = main.skin, mark = LANDMARKS.has(skin);
    if (mark) casing(list, '#163f55', Math.max(hair, Math.min(3, s * 1.4)) / 2);
    else if (skin === 'prism') casing(list, '#3f7f9f', Math.max(hair, Math.min(2, s)) / 2);
    else if (s >= 0.25) casing(list, 'rgba(60,45,35,.6)', hair * 0.8);
    for (const c of new Set(parts.map((p) => SKINS[p.skin] || '#bbb'))) paint(parts.filter((p) => (SKINS[p.skin] || '#bbb') === c).map(polyOf), c);
    const pts = list[0];
    if (skin === 'tower') {   // two-tone corner: orange face (e - se) and blue lettered face (se - sw) meet at the near corner
      const c = [mean(pts, 0), mean(pts, 1)];
      shape([pts[2], pts[3], c], '#ee8a2c'); shape([pts[3], pts[4], c], '#2f6fc4');
    } else if (mark) shape([pts[0], pts[1], pts[3]], 'rgba(255,255,255,.4)');
    const wedge = parts.find((p) => p.skin === 'prism');
    if (wedge && detail) {   // glass wedge: folded roof running to its southern tip
      const q = polyOf(wedge), apex = q[q.length - 1];
      for (const c of q.slice(0, 2)) path([c, apex], '#5d9dbf', hair);
    }
  }

  // second floor (plan S-2/F) on top of the ground floor: decks and bridges as one network
  const walks = L2_FLOORS.filter((f) => detail || f.bridge);
  casing(walks.map((f) => f.pts), '#4d6587', Math.max(hair * 0.8, Math.min(1.6, s * 0.4)));
  paint(walks.filter((f) => !f.span && !f.bridge).map((f) => f.pts), '#d7e1ee');
  paint(walks.filter((f) => f.bridge).map((f) => f.pts), '#ffffff');
  paint(walks.filter((f) => f.span).map((f) => f.pts), 'rgba(215,225,238,.75)');   // bridge over the promenade: see-through
  // third floor (green) and fourth floor (lilac), each level as one surface
  if (detail) for (const [y, fillColor, edge] of [[L3, '#c4ddc0', '#4f7a5a'], [L4, '#d9cdea', '#6c568c']]) {
    const list = UPPER.filter((u) => u.y === y && !u.ledge && !u.inside).map((u) => u.poly);
    casing(list, edge, hair); paint(list, fillColor);
  }
  if (s >= CLOSE_S) {
    // S11's sports court
    const c = COURT, mid = (c.x0 + c.x1) / 2, mz = (c.z0 + c.z1) / 2;
    stroke(c, '#ffffff', hair * 1.4); path([[mid, c.z0], [mid, c.z1]], '#ffffff', hair * 1.4);
    g.beginPath(); g.arc(X(mid), Y(mz), 2 * s, 0, Math.PI * 2); g.stroke();
    for (const [x, z] of [...PLAZA_TREES, ...PROMENADE_TREES]) {
      g.beginPath(); g.arc(X(x), Y(z), 1.6 * s, 0, Math.PI * 2);
      g.fillStyle = '#5fa854'; g.fill(); g.strokeStyle = '#3c7a37'; g.lineWidth = hair; g.stroke();
    }
    g.fillStyle = '#6f7680';   // the plaza's light columns and the canopy's two
    for (const [x, z] of [...LIGHT_BOLLARDS, ...CANOPY.cols]) { g.beginPath(); g.arc(X(x), Y(z), Math.max(hair, 0.55 * s), 0, Math.PI * 2); g.fill(); }
    g.setLineDash([4 * hair, 3 * hair]);
    path(L2_RING, '#1f66a8', hair * 1.3);   // the closed second-floor walk
    g.setLineDash([]);
  }
  // the dry-deck fountain's ring in the piazza
  if (detail) { g.beginPath(); g.arc(X(FOUNTAIN.x), Y(FOUNTAIN.z), 8.4 * s, 0, Math.PI * 2); g.strokeStyle = '#8a8272'; g.lineWidth = hair; g.stroke(); }
  // ways down to B1: a dark well with a down arrow
  if (s >= NUMBER_S) for (const q of LG_PORTALS) {
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, a = Math.max(2.8, 9 * hair / s) / 2;
    fill({ x0: cx - a, x1: cx + a, z0: cz - a, z1: cz + a }, '#2b3342');
    shape([[cx - a * 0.6, cz - a * 0.15], [cx + a * 0.6, cz - a * 0.15], [cx, cz + a * 0.7]], '#ffffff');
    fill({ x0: cx - a * 0.18, x1: cx + a * 0.18, z0: cz - a * 0.7, z1: cz - a * 0.1 }, '#ffffff');
  }
  // stairs on top, so they are easy to find: cased, tread hatching, and close up an arrow. Arrows run the way one rides
  // (stairs: up); escalators are blue, flights that start above the ground are only drawn close up, dashed
  const flight = (from, to, width, o = {}) => {
    const dx = to[0] - from[0], dz = to[1] - from[1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    const w = Math.max(width, (o.lane ? 2.5 : 6) * hair / s);   // never too thin to see
    const at = (a, c) => [from[0] + ux * a - uz * c, from[1] + uz * a + ux * c];
    const box = [at(0, -w / 2), at(l, -w / 2), at(l, w / 2), at(0, w / 2)];
    shape(box, o.fill || '#ffffff');
    const n = Math.max(3, Math.min(Math.round(l / 1.1), Math.floor(l * s / (3.2 * hair))));
    for (let i = 1; i < n; i++) path([at(l * i / n, -w / 2), at(l * i / n, w / 2)], o.tread || '#7d705c', hair);
    if (o.dashed) g.setLineDash([3 * hair, 2 * hair]);
    outline(box, o.edge || '#5a4a32', hair * 1.2);
    g.setLineDash([]);
    if (s < CLOSE_S) return;
    const head = Math.min(l * 0.3, Math.max(2.2, 6 * hair / s)), half = o.lane ? w * 0.48 : Math.max(w * 0.6, 4 * hair / s);
    const p = (a, c) => at(o.down ? l - a : a, c), color = o.arrow || '#b4470f';
    const tri = [p(l * 0.9, 0), p(l * 0.9 - head, half), p(l * 0.9 - head, -half)], shaft = [p(l * 0.1, 0), p(l * 0.9 - head * 0.7, 0)];
    path(shaft, '#ffffff', Math.max(2.6 * hair, 0.75 * s)); path(shaft, color, Math.max(1.3 * hair, 0.4 * s));
    outline(tri, '#ffffff', hair * 1.2); shape(tri, color);
  };
  if (detail) for (const t of FLIGHTS) {
    const upper = (t.y0 ?? GROUND) > GROUND + 0.1;
    if (upper && s < CLOSE_S) continue;
    const o = t.escalator ? { lane: true, down: t.escalator === 'down', fill: '#d6e7f6', tread: '#5d7894', edge: '#2f4a66', arrow: t.escalator === 'up' ? '#b4470f' : '#1f66a8' } : {};
    if (upper) Object.assign(o, { dashed: true, fill: '#eef2f7', edge: '#6c568c', arrow: '#6c568c', tread: 'rgba(108,86,140,.6)' });
    flight(t.from, t.to, t.w, o);
  }
  if (s >= CLOSE_S) {   // S10's glass wedge is walk-in: its stair and both doors
    flight(WEDGE_STAIR.from, WEDGE_STAIR.to, WEDGE_STAIR.w, { fill: 'rgba(255,255,255,.8)' });
    for (const d of [WEDGE_UPPER_DOOR, WEDGE_LOWER_DOOR]) {
      path([[d.x - d.w / 2, d.z], [d.x + d.w / 2, d.z]], '#ffffff', Math.max(3.6 * hair, 1.3 * s));
      path([[d.x - d.w / 2, d.z], [d.x + d.w / 2, d.z]], '#b4470f', Math.max(1.8 * hair, 0.6 * s));
    }
  }
  // the two citywalks: dotted, on the ground and (west) over the second floor
  if (detail) {
    g.setLineDash([2.5 * hair, 2.5 * hair]);
    for (const r of ROUTES) for (const pts of [r.pts, r.deckPts]) {
      if (!pts) continue;
      path(pts, 'rgba(255,255,255,.9)', Math.max(3 * hair, 1.3 * s));
      path(pts, r.id === 'east' ? '#d6336c' : '#0c8599', Math.max(1.6 * hair, 0.7 * s));
    }
    g.setLineDash([]);
  }
  if (s >= CLOSE_S) outline(STAR, '#343b4a', Math.max(hair, 0.3 * s));   // the star canopy over the piazza's east side
  // the pixel-glass street wall joining S10 and S8, in the two buildings' colours; open where the portal leads through
  const sx = (z) => SCREEN.a[0] + (z - SCREEN.a[1]) / (SCREEN.b[1] - SCREEN.a[1]) * (SCREEN.b[0] - SCREEN.a[0]), half = (SCREEN.a[1] + SCREEN.b[1]) / 2;
  const wide = Math.max(2.8 * hair, 1.5 * s), { z0, z1 } = SCREEN.portal;
  const runs = [[SCREEN.a[1], Math.max(z1, half), '#6b4fa8'], [Math.min(z0, half), SCREEN.b[1], '#9bb83a']];
  for (const [a, b] of runs) path([[sx(a), a], [sx(b), b]], '#2d2740', wide + 2 * hair);
  for (const [a, b, c] of runs) path([[sx(a), a], [sx(b), b]], c, wide);
  path([[sx(z1), z1], [sx(z0), z0]], 'rgba(122,84,52,.45)', wide);
  g.restore();
}

// ---- labels (city map overlay) ----
const area = (pts) => Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
// one label per building number: on its largest volume, unless NUMBER_AT names a better spot
const NAMED = [...BUILDINGS].filter(([, all]) => all[0].no).map(([no, all]) => {
  const main = all.find((p) => p.skin === 'tower') || all.reduce((a, b) => (area(polyOf(b)) > area(polyOf(a)) ? b : a)), q = polyOf(main);
  return { no, skin: main.skin, x: mean(q, 0), z: mean(q, 1) };
});
// quarter name anchors [x, z of the text top]. mid: heights staggered so long names never collide;
// near (destination pins and numbers shown): on spots that are free of both
const ANCHORS = {
  west: { mid: [1245, -55], near: [1242, -45] }, south: { mid: [1352, -125], near: [1352, -223] },
  fashion: { mid: [1261, -330], near: [1240, -440] }, north: { mid: [1367, -420], near: [1368, -420] },
};

// spots clear of the destination pins (S7, N1), stairs and the other names
const NUMBER_AT = { N1: [1360.5, -274], S7: [1306, -91], S8: [1376, -110], S11: [1320, -38] };
const TERRACE_S = 2.5;               // the roof floors are named once they can hold the words

/** entries for the city map's label list: {sx, sy, text, pri, keep}; sy is the text top */
export function sanlitunLabels(s, X, Y) {
  const out = [];
  if (s < ZONE_LABEL_S) return out;
  for (const k of Object.keys(ZONE_NAMES)) {
    const [x, z] = ANCHORS[k][s >= PIN_S ? 'near' : 'mid'];
    out.push({ sx: X(x), sy: Y(z), text: pick(ZONE_NAMES[k]), pri: 3, keep: true });
  }
  if (s >= NUMBER_S) for (const b of NAMED) {
    const [lx, lz] = NUMBER_AT[b.no] || [b.x, b.z], sy = Y(lz) - 6;
    out.push({ sx: X(lx), sy: b.skin === 'tower' ? Math.min(sy, Y(ENTRANCE.z) - 40) : sy, text: b.no, pri: 0.5 });   // tower: clear of the 24 px entrance pin
  }
  if (s >= TERRACE_S) {
    const [tx, tz] = centre('l4Lounge'), cx = (COURT.x0 + COURT.x1) / 2, cz = (COURT.z0 + COURT.z1) / 2;
    out.push({ sx: X(tx), sy: Y(tz) - 7, text: S('4F 露台', '4F Terrace', '4F テラス'), pri: 0.4 });
    out.push({ sx: X(cx), sy: Y(cz) - 7, text: S('4F 球场', '4F Court', '4F コート'), pri: 0.4 });
    for (const q of LG_PORTALS) out.push({ sx: X((q.x0 + q.x1) / 2), sy: Y((q.z0 + q.z1) / 2) + Math.max(1.4 * s, 5) + 1, text: 'B1', pri: 0.3 });
  }
  return out;
}
