// The pavilions (all but those with their own builder). Far layer: recessed cores (patchwork skin / dark glass), roofs, parapets, cantilevered
// display boxes. Near layer: pixel panels, louvres, windows, bronze fins and timber screens (north), glass shopfronts with lit interiors, signs.
// Two paths: the south zone (S1 .. S11: one skin language per building number, shops on two floors) and the north zone / 3.3 quarter.
import { PAVILIONS, DECKS, UPPER, LINKS, GROUND, L2, L3, L4, FLOOR_H, PLAN_Z0, PIECES, WEST_LANE, NORTH_COURT } from './layout.js';
import { buildBalconies, plazaSide } from './balconies.js';
import { polyOf, rectPoly } from './poly.js';
import { C, edgesOf, inset, rect, at, ebox, equad, cap, lit_ } from './geo.js';
import { shopSign, NAME_COUNT } from './signs.js';
import { buildPrism } from './prism.js';
import { buildPergola } from './pergola.js';
import { warmFacade, slabLines } from './slab.js';
import { hitRect as overlapsR, chamfer, footprint, polyColliders, openEdge, numberPlaque, ledScreen, polyDist, STAIR_QUADS, nearAny } from './common.js';
import { mulberry32 } from '../../../core/rng.js';

const SKIN = {
  lime: { tones: [0xb7d433, 0xa3c428, 0xcbe25a, 0x8aad1f, 0xd9ea8a], core: 0x8ca52c, frame: 0x262b22, led: 0xd2ff4a },
  amber: { tones: [0xf2a51c, 0xe08f10, 0xf9bd3d, 0xc97b0c, 0xffd373], core: 0xc4861c, frame: 0x2b2520, led: 0xffb52e },
  coral: { tones: [0xffc4a0, 0xffb28a, 0xffd6bc, 0xf9a87c, 0xffe4d0], core: 0xffb690, frame: 0xf6f2ec, led: 0xff946c },
  white: { tones: [0xf1f0ea, 0xe2e2dc, 0xfaf9f4, 0xcdd0cc, 0xd9d4c8], core: 0xd0d0ca, frame: 0x22252a, led: 0x9fe4ff },
  charcoal: { tones: [0x3a3e45, 0x2d3036, 0x4a4f57, 0x23262b, 0x646a72], core: 0x33373d, frame: 0xe9e6de, led: 0x6fd8ff },
  /** S9, the long wing on the piazza: amber and timber brown */
  wing: { tones: [0xc98222, 0x8c5424, 0xe29c30, 0x6e4326, 0xb56c1c], core: 0x8c5424, frame: 0x2b1f18, led: 0xffb52e },
};
/** one skin language per building number; du / rows = cell size, p = share of panels, windows, lit windows (the rest: louvres) */
const LANG = {
  S1: { du: 1.9, rows: 3, p: [0.6, 0.15, 0.17] },          // square pixels
  S2: { du: 3.4, rows: 3, p: [0.35, 0.35, 0.3] },          // long horizontal panes under white floor lines
  S3: { du: 1.05, rows: 1, p: [0.55, 0.2, 0.15] },         // tall narrow strips
  S4: { du: 1.5, rows: 2, p: [0.5, 0.15, 0.15] },          // upright pixels and many louvres
  S5: { du: 2.3, rows: 2, p: [0.6, 0.15, 0.2] },
  S6: { du: 2.5, rows: 2, p: [0.62, 0.18, 0.18] },         // big glass pixels
  S9: { du: 1.35, rows: 1, p: [0.5, 0.12, 0.23] },         // timber boards between windows
};
const skinKeyOf = (p) => (p.no === 'S9' ? 'wing' : p.skin);
const skinOf = (p) => SKIN[skinKeyOf(p)];
// massing of the north zone and 3.3, one row per volume and one entry per upper floor: [west, east, north, south inset (negative =
// cantilever), cut corner?, cut]; corners: 0 nw, 1 ne, 2 se, 3 sw (rectangles only). The south zone: see southInset.
const F = [0, 0, 0, 0];
const MASS = {
  F1: [[0, 0, 0, 0, 2, 5], [0, 3, 0, 4]], F2: [[0, 0, 0, 0, 1, 4]], F3: [F, [3, 0, 3, 0]],
  N2: [[0, 0, 0, 0, 3, 4]], N3: [F, [0, 3, 0, 3]], N4: [F, [2.5, 0, 0, 0]], N5: [F, [3, 0, 3, 0]], N6: [F, [3, 0, 0, 3]], N7: [F, [0, 3, 3, 0]], N8: [F, [3, 0, 3, 0]],
};
const BRONZE = 0xb8925c, BRONZE_D = 0x73593a, TIMBER = 0xc48a50, TIMBER_D = 0x966338, DARKGLASS = 0x506b7c, STONE = 0x55504a;
const GF_IN = 2.6, FRONT_IN = 0.3, SOFFIT = 5.2;
// night self-glow of a wall: bright where the fittings at the base and under the eaves would wash it, calm in between
const graded = (y0, top, k) => (y) => k * (0.2 + 0.85 * Math.exp(-Math.max(0, y - y0) / 3.4) + 0.6 * Math.exp(-Math.max(0, top - y) / 2.2));
const SKIN_GLOW = { lime: 0.8, amber: 0.8, coral: 0.85, white: 0.5, charcoal: 0.9, wing: 0.75 };
// shop names and random streams of the north zone, the west mall and the 3.3 hub: continued from fixed points, so that changes in the south never
// repaint them ([calls of the district generator so far, next shop name])
const STREAM = { north: [8244, 110], W: [28310, 150], F33: [29339, 154] };
function stream(calls) { const r = mulberry32(0x3a11f00d); for (let i = 0; i < calls; i++) r(); return r; }
const VILLAGE_NAMES = 35;                       // names dealt out there (later additions to the atlas go to the south)
const hashOf = (id) => [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5) >>> 0;
const LIT_GLOW = 2.2;                                          // far-layer twin of the emissive mesh (same colour at night)

const overlaps = (x0, x1, z0, z1, r, m = 0) => overlapsR({ x0, x1, z0, z1 }, r, m);
const FOCUS = { F: [WEST_LANE, -368], N: [(NORTH_COURT.x0 + NORTH_COURT.x1) / 2, (NORTH_COURT.z0 + NORTH_COURT.z1) / 2] };
/** the three fronts of the south zone on the outer streets: north (S1 / S2), south along 工体北路 (S11), east along 三里屯路 */
const NORTH_FRONT = PLAN_Z0 + 3, SOUTH_FRONT = -33, EAST_FRONT = PIECES.south.x1 - 5;
/** the stretch a..b of edge e as an edge of its own */
const part = (e, a, b) => ({ ...e, ax: e.ax + e.tx * a, az: e.az + e.tz * a, len: b - a });
/** does edge e look towards the heart of its zone? */
function facing(p, e) {
  const fx = FOCUS[p.zone][0] - (e.ax + e.tx * e.len / 2), fz = FOCUS[p.zone][1] - (e.az + e.tz * e.len / 2);
  return (e.nx * fx + e.nz * fz) / (Math.hypot(fx, fz) || 1) > 0.45;
}
/** the other part of the same building behind edge e, if there is one (a shared seam: no wall, sign or parapet there) */
function seamOf(p, e) {
  if (!p.one) return null;
  const x = e.ax + e.tx * e.len / 2 + e.nx * 0.3, z = e.az + e.tz * e.len / 2 + e.nz * 0.3;
  return PAVILIONS.find(q => q !== p && q.one === p.one && polyDist(x, z, polyOf(q)) === 0) || null;
}
/** inset of an outline that leaves shared seams where they are */
const inset_ = (p, poly, d) => inset(poly, (e) => (seamOf(p, e) ? 0 : typeof d === 'function' ? d(e) : d));
const sideOf = (e) => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx < 0 ? 0 : 1) : e.nz < 0 ? 2 : 3);
/** floor bands above ground: [{poly, y0, y1}] */
function massing(p) {
  const n = p.floors - 1, out = [];
  for (let f = 0; f < n; f++) {
    const s = MASS[p.id]?.[f] || F, [w, e, nn, so, corner, c] = s, key = s.join(), y0 = L2 + f * FLOOR_H, y1 = Math.min(y0 + FLOOR_H, p.h - 0.6);
    let poly;
    if (p.poly) poly = s === F ? p.poly : inset_(p, p.poly, (q) => s[sideOf(q)]);
    else {
      poly = rect(p.x0 + w, p.x1 - e, p.z0 + nn, p.z1 - so);
      if (c) poly = chamfer(poly, corner, c);
    }
    const last = out[out.length - 1];
    if (last && last.key === key) last.y1 = y1; else out.push({ poly, key, y0, y1 });
  }
  return out;
}

export function buildPavilions(K) {
  const { far, gloss, glass, glow, solid, lit, signs, col, asset } = K;
  let rng = K.rng, nameI = 0, northStream = null, northName = STREAM.north[1];
  const l3Walls = {};                                        // outline of each volume's third floor, for the balconies
  const pick = (a) => a[Math.floor(rng() * a.length)];

  // the west mall and the 3.3 hub share the north zone's shopfronts
  K.groundFloor = (p, full, sk, timber) => { const at_ = STREAM[p.id]; if (at_) { rng = stream(at_[0]); nameI = at_[1]; } groundFloor(p, full, sk, timber); };
  for (const p of PAVILIONS) {
    if (['cube', 'tower', 'diamond', 'emerald', 'mall', 'hub', 'chevron', 'chevronBase'].includes(p.skin)) continue;
    if (p.skin === 'prism') { buildPrism(K, p); continue; }      // a walk-in shop with its own shell and colliders
    polyColliders(col, footprint(p), GROUND, p.h);
    if (p.zone === 'S') { rng = mulberry32(hashOf(p.id)); southVolume(p); continue; }
    if (!northStream) northStream = stream(STREAM.north[0]);
    rng = northStream; nameI = northName;
    villageVolume(p);
    northName = nameI;
  }
  rng = K.rng;
  screens(K);
  buildBalconies(K, l3Walls);
  buildPergola(K);
  plaqueSouth(K);

  /** north zone and 3.3 */
  function villageVolume(p) {
    const south = p.zone !== 'N', sk = south ? skinOf(p) : null, timber = p.skin === 'darkTimber';
    const full = footprint(p), skinKey = skinKeyOf(p);
    const bands = massing(p);
    groundFloor(p, full, sk, timber);
    villagePlaques(p, full);

    // ---------- upper floors ----------
    bands.forEach((band, bi) => {
      const E = edgesOf(band.poly), core = inset_(p, band.poly, 0.45), CE = edgesOf(core);
      // floor slab: soffit and edge (visible where this floor steps out over the one below)
      cap(far, band.poly, band.y0 - (bi ? 0.04 : 0.5), C(south ? 0xe9e6df : STONE), -1);
      E.forEach((e) => ebox(far, e, 0, e.len, band.y0 - (bi ? 0.3 : 0.5), band.y0 + 0.1, -0.45, bi ? 0.04 : 0, C(south ? sk.frame : BRONZE_D), { sides: !south }));
      cap(far, band.poly, band.y0 + 0.02, C(south ? 0xb9b4aa : 0x55504a));
      // core walls (3.3: drawn cell by cell by pixelSkin, so far and near show the same pattern)
      if (!south) for (const e of CE) equad(gloss, e, 0, e.len, band.y0, band.y1, 0, C(DARKGLASS));
      // roof / terrace
      const isTop = bi === bands.length - 1;
      cap(far, band.poly, band.y1 + 0.06, C(south ? 0xd2cfc6 : 0x8a847a));
      if (!isTop) for (const e of E) {      // terrace balustrade below a stepped-back floor
        equad(glass, e, 0, e.len, band.y1 + 0.1, band.y1 + 1.1, -0.1, C(0xcfeaf2));
        ebox(far, e, 0, e.len, band.y1 + 1.1, band.y1 + 1.16, -0.16, -0.04, C(south ? sk.frame : BRONZE));
        ebox(glow, e, 0.1, e.len - 0.1, band.y1 + 0.02, band.y1 + 0.1, -0.02, 0.05, C(south ? sk.led : 0xffc47a, 0.55), { sides: false });
      }
      if (isTop) {
        if (south) {
          for (const e of E) {
            const up = p.h - band.y1 > 1.2 ? p.h - 0.7 : band.y1;      // a taller roof line: cladding or glass below, only the cornice dark
            if (up > band.y1) lit_(far, 0.3, () => equad(far, e, 0, e.len, band.y1, up, -0.04, C(sk.tones[1])));
            ebox(far, e, 0, e.len, up, p.h, -0.35, 0, C(sk.frame === 0xe9e6de ? sk.frame : sk.tones[1]), { sides: false });
            ebox(glow, e, 0.1, e.len - 0.1, p.h - 0.24, p.h + 0.03, -0.02, 0.1, C(sk.led, 0.62), { sides: false });
            lit_(far, 0.9 * SKIN_GLOW[skinKey], () => {       // coping and inner face of the parapet, washed by a hidden strip
              far.quad(at(e, 0, p.h + 0.07, -0.55), at(e, e.len, p.h + 0.07, -0.55), at(e, e.len, p.h + 0.07, -0.03), at(e, 0, p.h + 0.07, -0.03), C(sk.tones[0]), 0, 1, 0);
              equad(far, e, 0, e.len, band.y1, p.h, -0.37, C(sk.tones[0], 0.8));
            });
          }
        } else {
          // thin roof plane with a deep eave and a timber / bronze soffit
          const eave = inset(band.poly, -1.1), EE = edgesOf(eave);
          cap(far, eave, band.y1 + 0.34, C(0x6f685e));
          {                                                     // standing-seam metal field inside a gravel border
            const xs = band.poly.map(q => q[0]), zs = band.poly.map(q => q[1]), ax = Math.min(...xs) + 1, bx = Math.max(...xs) - 1, az = Math.min(...zs) + 1, bz = Math.max(...zs) - 1;
            if (band.poly.length === 4) {
              far.flat(ax, bx, az, bz, band.y1 + 0.375, C(timber ? 0x5e4c3c : 0x494743));
              for (let x = ax + 0.9; x < bx - 0.2; x += 1.8) far.flat(x, x + 0.09, az, bz, band.y1 + 0.41, C(timber ? 0x9a7a58 : 0x827a6c));
            } else cap(far, inset(band.poly, 1), band.y1 + 0.375, C(timber ? 0x5e4c3c : 0x494743));
          }
          cap(far, eave, band.y1 + 0.12, C(timber ? TIMBER : BRONZE_D), -1);
          for (const e of EE) { glow.quad(at(e, 0.2, band.y1 + 0.445, -0.34), at(e, e.len - 0.2, band.y1 + 0.445, -0.34), at(e, e.len - 0.2, band.y1 + 0.445, -0.12), at(e, 0.2, band.y1 + 0.445, -0.12), C(0xffbe6a, 0.42), 0, 1, 0); equad(far, e, 0, e.len, band.y1 + 0.12, band.y1 + 0.34, 0, C(BRONZE)); equad(glow, e, 0.15, e.len - 0.15, band.y1 + 0.14, band.y1 + 0.26, 0.04, C(0xffc47a, 0.62)); }
          for (const e of E) for (let u = 1.2; u < e.len - 1; u += 2.6) { const q = at(e, u, band.y1 + 0.1, 0.55); lit.flat(q[0] - 0.12, q[0] + 0.12, q[2] - 0.12, q[2] + 0.12, q[1], C(0xffd9a0, 0.85), -1); }
        }
        if (south) roofSouth(p, band); else roofKit(p, band, south);
      }
      if (bi) terraces(p, bands[bi - 1], band);
      // near skin
      E.forEach((e, ei) => (south ? pixelSkin(e, CE[ei], band, sk, p) : calmFront(e, CE[ei], band, timber, ei, p)));
    });
    if (south) displayBoxes(p, bands, sk); else planes(p, bands, timber);
    if (p.id === 'N5' || p.id === 'N6') luxury(p);
  }
  /** plaques on the most prominent open faces (north zone) */
  function villagePlaques(p, full) {
    if (!p.no) return;
    const E = edgesOf(full).filter(e => e.len >= 5 && openEdge(e)).sort((a, b) => b.len - a.len);
    if (E.length === 1) { numberPlaque(K, E[0], 1.1, p.no); numberPlaque(K, E[0], E[0].len - 1.1, p.no); }
    else E.slice(0, 3).forEach((e) => numberPlaque(K, e, 1.1, p.no));
  }

  // ================================ 太古里南区 ================================
  function southVolume(p) {
    const sk = skinOf(p), full = footprint(p), lang = LANG[p.no], court = p.id === 'S11C';
    const bands = southMassing(p, full);
    const at3 = bands.find(b => b.y0 <= L3 && b.y1 > L3);
    if (at3) l3Walls[p.id] = at3.poly;
    stepWalls(p, sk);
    southShops(p, full, sk);
    bands.forEach((band, bi) => {
      const E = edgesOf(band.poly), CE = edgesOf(inset_(p, band.poly, 0.45)), own = E.map(e => !seamOf(p, e)), isTop = bi === bands.length - 1;
      lit_(far, 0.45, () => cap(far, band.poly, band.y0 - (bi ? 0.04 : 0.5), C(0xe9dcc4), -1));      // warm soffit
      E.forEach((e, i) => { if (own[i]) equad(far, e, 0, e.len, band.y0 - (bi ? 0.3 : 0.5), band.y0 + 0.1, bi ? 0.04 : 0, C(p.no === 'S9' ? 0xe8ddc8 : sk.frame)); });
      cap(far, band.poly, band.y0 + 0.02, C(0xb9b4aa));
      // floors: second (and third beside a walk or behind a balcony) = glazed shops, above = the building's skin
      E.forEach((e, ei) => {
        if (!own[ei]) return;
        const open = openEdge(e);
        for (let y = band.y0; y < band.y1 - 1; y += FLOOR_H) {
          const top = Math.min(y + FLOOR_H, band.y1), shops = open && (y < L3 - 1 || (y < L3 + 1 && (walkAt(e) || plazaSide(p, e))));
          if (shops) gallery(p, e, CE[ei], y, sk);
          else if (p.no === 'S11') warmFacade(K, p, e, { y0: y, y1: top }, rng);
          else pixelSkin(e, CE[ei], { y0: y, y1: top }, sk, p, null, lang);
        }
      });
      cap(far, band.poly, band.y1 + 0.06, C(0xd2cfc6));
      if (!isTop) {                                         // glass balustrade where the floor above steps back
        const upper = bands[bi + 1].poly;
        E.forEach((e, i) => {
          const m = at(e, e.len / 2, 0, -0.5);
          if (!own[i] || polyDist(m[0], m[2], upper) === 0) return;
          equad(glass, e, 0, e.len, band.y1 + 0.1, band.y1 + 1.1, -0.1, C(0xcfeaf2));
          ebox(far, e, 0, e.len, band.y1 + 1.1, band.y1 + 1.16, -0.16, -0.04, C(sk.frame), { sides: false });
          equad(glow, e, 0.1, e.len - 0.1, band.y1 + 0.02, band.y1 + 0.1, 0.05, C(sk.led, 0.55));
        });
      } else {
        E.forEach((e, i) => {
          if (!own[i]) return;
          // the court's slab closes S11C at y = L4: its cornice ends under it
          const top = court ? L4 - 0.5 : p.h, pale = p.skin === 'white' || p.skin === 'coral', dark = p.skin === 'charcoal' || p.id === 'S11C';
          ebox(far, e, 0, e.len, band.y1, top, -0.35, 0, C(dark ? 0x23262c : pale ? 0xf1efe9 : sk.tones[1]), { sides: false });
          if (!pale) equad(glow, e, 0.1, e.len - 0.1, top - 0.14, top - 0.02, 0.08, C(sk.led, 0.62));
          if (court) return;
          lit_(far, 0.4, () => {
            far.quad(at(e, 0, p.h + 0.04, -0.55), at(e, e.len, p.h + 0.04, -0.55), at(e, e.len, p.h + 0.04, -0.03), at(e, 0, p.h + 0.04, -0.03), C(0xd9d6ce), 0, 1, 0);
            equad(far, e, 0, e.len, band.y1, p.h, -0.37, C(0xc9c6be));
          });
        });
        if (!court) roofSouth(p, band);
      }
      if (bi) terraces(p, bands[bi - 1], band);
    });
    if (p.no === 'S11') slabLines(K, p);
    if (p.no === 'S2') floorLines(p, bands);
    if (p.no === 'S9') wingLedges(p, bands);
    if (['S1', 'S4C', 'S5', 'S6C'].includes(p.id)) displayBoxes(p, bands.map(b => ({ ...b, y0: L3, y1: L3 + FLOOR_H })), sk, 1);
  }
  /** fourth floors step back on the lane sides (plan S-4/F); the three fronts on the outer streets and shared seams stay */
  function southMassing(p, full) {
    const y1 = p.h - 0.6, base = p.poly || full;
    if (p.floors < 4) return [{ poly: base, y0: L2, y1 }];
    const depth = p.z1 - p.z0, d = depth < 10 ? 1.2 : 1.6;
    const back = inset_(p, base, (e) => {
      const x = e.ax + e.tx * e.len / 2, z = e.az + e.tz * e.len / 2;
      const street = (e.nz < -0.8 && z < NORTH_FRONT) || (e.nz > 0.8 && z > SOUTH_FRONT) || (e.nx > 0.8 && x > EAST_FRONT);
      return !street && openEdge(e) ? d : 0;
    });
    return [{ poly: base, y0: L2, y1: L4 }, { poly: back, y0: L4, y1 }];
  }
  /** does a third-floor walk run along this edge? */
  function walkAt(e) {
    for (let u = 1; u < e.len; u += 2) { const q = at(e, u, 0, 1); if (UPPER.some(f => f.y === L3 && polyDist(q[0], q[2], f.poly) === 0)) return true; }
    return false;
  }
  /** S2: a white floor line with a shadow strip under it: the long block reads as horizontal */
  function floorLines(p, bands) {
    for (const band of bands) for (const e of edgesOf(band.poly)) {
      if (seamOf(p, e) || !openEdge(e)) continue;
      for (let y = band.y0 + FLOOR_H; y < band.y1 - 1; y += FLOOR_H) ebox(far, e, 0, e.len, y - 0.12, y + 0.12, -0.4, 0.3, C(0xe9e6de), { sides: false });
    }
  }
  /** S9: continuous pale ledges with a warm edge on every floor above the third, along both long sides */
  function wingLedges(p, bands) {
    for (const band of bands) for (const e of edgesOf(band.poly)) {
      if (seamOf(p, e) || Math.abs(e.nz) < 0.7) continue;
      for (let y = Math.max(band.y0, L4); y < band.y1 - 1; y += FLOOR_H) {
        ebox(far, e, 0, e.len, y - 0.1, y + 0.1, -0.3, 0.55, C(0xe8ddc8));
        ebox(glow, e, 0.1, e.len - 0.1, y - 0.14, y - 0.1, 0.3, 0.52, C(0xffc478, 0.75), { sides: false, top: false });
        equad(glass, e, 0, e.len, y + 0.1, y + 1.05, 0.5, C(0xd6eef6));
        ebox(solid, e, 0, e.len, y + 1.05, y + 1.11, 0.46, 0.54, C(0x3a3f46), { sides: false });
      }
    }
  }
  /** can this front be seen from more than 6 m? Not across a narrow lane, and not on the north side of S1 / S2 (towards the forecourt): those get less detail */
  function wide(e) {
    if (e.nz < -0.8 && e.az < NORTH_FRONT) return false;
    return [0.2, 0.5, 0.8].filter(k => { const q = at(e, e.len * k, 0, 6.2); return !PAVILIONS.some(v => polyDist(q[0], q[2], polyOf(v)) === 0); }).length > 1;
  }
  function nearStair(e, u, d = 0.6) { const q = at(e, u, 0, d); return nearAny(STAIR_QUADS, q[0], q[2], 0.2); }
  /** one glazed floor of shops above the ground: a shop every 6 - 9 m, pale piers between them */
  function gallery(p, e, ce, y0, sk) {
    const pale = p.no === 'S11' && p.skin === 'white';                   // S11's low white part: white bands, dark names
    const k = ce.len / e.len, frame = C(0x24262b), n = Math.max(1, Math.round(e.len / 7.5)), du = e.len / n, head = y0 + 3.55, pier = C(sk.tones[0]), seen = wide(e);
    for (let i = 0; i < n; i++) {
      const u0 = i * du, u1 = u0 + du, mid = u0 + du / 2, hex = pick([0xf0c988, 0xe8b472, 0xf6ddb0, 0xdfa96a]);
      lit_(far, LIT_GLOW * 0.9, () => equad(far, ce, u0 * k, u1 * k, y0, head, 0.012, C(hex, 0.55)));
      equad(lit, e, u0 + 0.12, u1 - 0.12, y0 + 0.1, head, -0.39, C(hex, 0.7));
      equad(glass, e, u0, u1, y0 + 0.05, head, -0.14, C(0xd6eef6));
      lit_(far, pale ? 0.3 : 0, () => equad(far, e, u0, u1, head, y0 + 4.5, -0.12, pale ? C(0xf1f0ea) : frame));   // sign band
      equad(far, e, u0, u1, y0 + 4.5, y0 + 5, -0.04, C(pale ? 0xf1f0ea : 0x33363d));
      equad(glow, e, u0 + 0.15, u1 - 0.15, head - 0.14, head - 0.04, -0.1, C(0xffd69a, 0.62));
      if (e.len < 2) continue;
      lit_(solid, 0.4, () => equad(solid, e, u0, u0 + 0.22, y0, y0 + 4.5, -0.05, pier));
      if (i === n - 1) lit_(solid, 0.4, () => equad(solid, e, u1 - 0.22, u1, y0, y0 + 4.5, -0.05, pier));
      if (du < 2.6) continue;
      ebox(solid, e, u0, u1, y0 + 2.75, y0 + 2.82, -0.16, -0.08, frame, { sides: false, bottom: false, top: false });
      if (seen) for (let u = u0 + 1.5; u < u1 - 1; u += 1.6) if (Math.abs(u - mid) > 1) equad(solid, e, u - 0.03, u + 0.03, y0, head, -0.11, frame);
      for (const u of seen ? [mid - 0.75, mid, mid + 0.75] : [mid - 0.75, mid + 0.75]) equad(solid, e, u - 0.03, u + 0.03, y0, y0 + 2.75, -0.1, frame);   // double door
      shopSign(signs, e, mid, head + 0.17, Math.min(0.68, (du - 0.6) / 7.2), nameI++ % NAME_COUNT, -0.07, pale ? 0x1b1d20 : 0xfff0d4);
      if (!seen) continue;
      // inside: a shelf of goods on one side, a counter on the other, sometimes somebody
      equad(lit, e, u0 + 0.5, mid - 1.1, y0 + 1.5, y0 + 1.6, -0.36, C(0x6d4a30, 0.8));
      for (let u = u0 + 0.6; u < mid - 1.4; u += 1.5) equad(lit, e, u, u + 0.34, y0 + 1.6, y0 + 1.85 + rng() * 0.25, -0.36, C(pick([0xe8e2d4, 0xd8584a, 0x3f7fa8, 0x2e2e33]), 0.66));
      if (du > 4) ebox(lit, e, mid + 1.2, Math.min(u1 - 0.4, mid + 2.9), y0, y0 + 1.0, -0.4, -0.26, C(0x8b6b4a, 0.6), { bottom: false });
      if (rng() < 0.25) figure(e, mid + (rng() - 0.5) * du * 0.6, y0, -0.27, pick([0xd8584a, 0x3f7fa8, 0x39434b, 0xe7b23c]));
    }
  }
  /** street level of the south zone: a dark-framed glazed shop with its own door and name every 6 - 9 m on every face towards a lane */
  function southShops(p, full, sk) {
    const E = edgesOf(full), CE = edgesOf(inset_(p, full, p.z1 - p.z0 < 10 ? 2 : GF_IN)), dark = C(0x2a2a2e), frame = C(0x24262b);
    lit_(far, 0.55, () => cap(far, inset(full, 0.05), SOFFIT, C(0xdccbac), -1));
    cap(far, inset(full, 0.05), SOFFIT + 0.04, C(0xb9b4aa));
    cap(solid, inset(full, 0.35), GROUND + 0.035, C(0xcbbfa8));
    CE.forEach((e, ei) => {
      if (seamOf(p, E[ei])) return;
      const wall = pick([0xf6dfb4, 0xf0e8d8, 0xf5d0a0]);
      lit_(far, LIT_GLOW * 0.9, () => equad(far, e, 0, e.len, GROUND, SOFFIT, 0, C(wall, 0.6)));
      equad(lit, e, 0.2, e.len - 0.2, GROUND + 0.2, 4.2, 0.035, C(wall, 0.72));
    });
    for (const [x, z] of inset_(p, full, 0.45)) far.box(x - 0.2, x + 0.2, GROUND, SOFFIT, z - 0.2, z + 0.2, C(sk.core));
    E.forEach((e, ei) => {
      if (seamOf(p, e)) return;
      const open = openEdge(e), seen = open && wide(e), L = e.len, n = Math.max(1, Math.round(L / 7.5)), du = L / n;
      const pale = p.no === 'S11' && p.skin === 'white', board = C(pale ? 0xf1f0ea : 0x3a3d45);
      const seg = (a, b, d) => {
        if (b - a < 0.2) return;
        ebox(solid, e, a, b, GROUND, GROUND + 0.22, d - 0.12, d + 0.04, dark, { bottom: false, sides: false });
        equad(glass, e, a, b, GROUND + 0.22, 4.15, d - 0.04, C(0xcfe8f0));
        equad(solid, e, a, b, 3.25, 3.33, d, frame);
        for (let u = a, step = (b - a) / Math.max(1, Math.round((b - a) / (seen ? 2.4 : open ? 3.6 : 7))); u <= b + 0.01; u += step) equad(solid, e, u - 0.05, u + 0.05, GROUND, 4.2, d + 0.01, frame);
      };
      equad(far, e, 0, L, 4.2, SOFFIT + 0.02, -0.095, board);
      equad(glow, e, 0.3, L - 0.3, 3.72, 4.1, -FRONT_IN - 0.16, C(0xffd69a, 0.45));
      ebox(solid, e, 0, L, 4.2, SOFFIT + 0.02, -0.5, -0.06, board, { sides: false });
      equad(glow, e, 0.15, L - 0.15, 4.2, 4.3, -0.01, C(sk.led, 0.62));
      if (!open) { seg(0.3, L - 0.3, -FRONT_IN); return; }
      for (let i = 0; i < n; i++) {
        const u0 = i * du, u1 = u0 + du, mid = u0 + du / 2, door = du >= 4;
        for (const u of i === n - 1 ? [u0 + 0.2, u1 - 0.2] : [u0 + 0.2]) ebox(solid, e, u - 0.2, u + 0.2, GROUND, 4.2, -FRONT_IN - 0.1, -0.02, C(0x8d857a), { top: false, bottom: false });
        if (door) {
          seg(u0 + 0.4, mid - 1.3, -FRONT_IN); seg(mid + 1.3, u1 - 0.4, -FRONT_IN); seg(mid - 0.7, mid + 0.7, -FRONT_IN - 0.7);
          for (const u of [mid - 1.3, mid + 1.3]) ebox(solid, e, u - 0.08, u + 0.08, GROUND, 4.2, -FRONT_IN - 0.7, -FRONT_IN + 0.05, frame, { top: false, bottom: false });
          equad(solid, e, mid - 0.14, mid - 0.1, 1.0, 1.9, -FRONT_IN - 0.62, C(0xc9b37a)); equad(solid, e, mid + 0.1, mid + 0.14, 1.0, 1.9, -FRONT_IN - 0.62, C(0xc9b37a));
        } else seg(u0 + 0.4, u1 - 0.4, -FRONT_IN);
        if (du > 3) shopSign(signs, e, mid, 4.34, Math.min(0.82, (du - 0.8) / 7.2), nameI++ % NAME_COUNT, -0.03, pale ? 0x1b1d20 : 0xfff3df);
        // blade sign, not where a flight runs along the wall
        const bu = u1 - 0.7;
        if (rng() < 0.4 && du > 4 && !nearStair(e, bu)) {
          const c = C(pick(sk.tones));
          ebox(solid, e, bu - 0.05, bu + 0.05, 3.0, 4.1, -0.06, 0.7, c);
          for (const s of [1, -1]) lit.quad(at(e, bu + 0.06 * s, 3.3, 0.1), at(e, bu + 0.06 * s, 3.3, 0.6), at(e, bu + 0.06 * s, 3.8, 0.6), at(e, bu + 0.06 * s, 3.8, 0.1), C(0xfff2da, 0.8), e.tx * s, 0, e.tz * s);
        }
        // striped awnings on the street frontages (三里屯路 and 工体北路)
        if (seen && door && ((e.nx > 0.9 && p.x1 > EAST_FRONT) || (e.nz > 0.8 && p.z1 > SOUTH_FRONT))) {
          for (let u = u0 + 0.6, j = 0; u < u1 - 0.9; u += 0.62, j++) {
            const c = C(j % 2 ? 0xf4efe4 : sk.tones[0]);
            far.quad(at(e, u, 4.02, -0.05), at(e, u + 0.62, 4.02, -0.05), at(e, u + 0.62, 3.42, 1.0), at(e, u, 3.42, 1.0), c, e.nx, 1, e.nz);
            solid.quad(at(e, u, 4.0, -0.05), at(e, u + 0.62, 4.0, -0.05), at(e, u + 0.62, 3.4, 1.0), at(e, u, 3.4, 1.0), c, 0, -1, 0);
          }
        }
        // light on the paving and a downlight in the soffit
        const q = at(e, mid, 0, 1.0), rx = 2.6 * Math.abs(e.tx) + 1.5 * Math.abs(e.nx), rz = 2.6 * Math.abs(e.tz) + 1.5 * Math.abs(e.nz);
        K.pool(q[0], q[2], rx, rz, 0xffc47e, 0.75);
        const s = at(e, mid, 0, -0.9); lit.flat(s[0] - 0.4, s[0] + 0.4, s[2] - 0.4, s[2] + 0.4, SOFFIT - 0.03, C(0xffe6c0, 0.9), -1);
      }
      // fittings between the back wall and the glass
      if (!seen) return;
      const ce = CE[ei], bays = Math.max(1, Math.round(ce.len / 5.2)), bw = ce.len / bays;
      for (let i = 0; i < bays; i++) {
        const u0 = i * bw + 0.45, u1 = (i + 1) * bw - 0.45;
        if (u1 - u0 < 1.4) continue;
        if (i % 2 === 0) {
          for (const y of [1.05, 2.15]) {
            ebox(lit, ce, u0, u1, y, y + 0.07, 0.03, 0.42, C(0x8b6b4a, 0.7), { bottom: false, sides: false });
            for (let u = u0 + 0.2; u < u1 - 0.3; u += 1.9 + rng() * 0.8) equad(lit, ce, u, u + 0.42, y + 0.07, y + 0.22 + rng() * 0.28, 0.3, C(pick([0xe8e2d4, 0xd8584a, 0x3f7fa8, 0xe7b23c, 0x6d9a62, 0x2e2e33]), 0.66));
          }
        } else {
          equad(lit, ce, u0 + 0.3, u1 - 0.3, 1.2, 3.4, 0.06, C(pick(sk.tones), 0.62));
          if (i % 4 === 1) figure(ce, (u0 + u1) / 2, GROUND, 1.2, pick(sk.tones));
        }
      }
    });
  }

  /** where one part of a building stands higher than its neighbour, only the step shows on the shared seam */
  function stepWalls(p, sk) {
    for (const e of edgesOf(polyOf(p))) {
      const q = seamOf(p, e);
      if (!q || p.h < q.h + 0.2) continue;
      const y0 = q.h - 0.7;
      lit_(far, 0.2, () => equad(far, e, 0, e.len, y0, p.h, -0.02, C(p.no === 'S11' ? 0xe9e8e2 : sk.core)));
      ebox(far, e, 0, e.len, p.h - 0.3, p.h, -0.35, 0.04, C(p.no === 'S11' ? 0xf4f5f3 : 0x59626b), { sides: false });
      // windows over the neighbour's roof (S11B looks on the sports court)
      if (p.h - y0 > 4) for (let u = 1.2; u < e.len - 2; u += 2.6) {
        equad(gloss, e, u, u + 1.7, L4 + 1.2, L4 + 3.6, 0.02, C(0x3d5261));
        lit_(far, 1.6, () => equad(far, e, u + 0.15, u + 1.55, L4 + 1.35, L4 + 3.45, 0.055, C(0xf1c178, 0.55)));
      }
    }
  }
  /** what stands on a roof or terrace must lie wholly on it: rectangle x0..x1, z0..z1 inside the outline */
  function fits(poly, x0, x1, z0, z1) { return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].every(([x, z]) => polyDist(x, z, poly) === 0); }
  function shrub(x, y, z, sides = 6) { const r = 0.35 + rng() * 0.25; solid.prism(x, z, y, y + r * 1.5, r, r * 0.35, sides, C(pick([0x5f8a3a, 0x76a046, 0x4a7332])), true, rng()); }
  /** flat pale roof of an angled volume: low plant units, dark planter boxes, a small timber terrace */
  function roofSouth(p, band) {
    const room = inset(band.poly, 1), xs = room.map(q => q[0]), zs = room.map(q => q[1]), y = band.y1 + 0.06;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), w = x1 - x0, d = z1 - z0;
    const box = (cx, cz, bw, bd, h, hex) => { if (!fits(room, cx - bw / 2, cx + bw / 2, cz - bd / 2, cz + bd / 2)) return false; far.box(cx - bw / 2, cx + bw / 2, y, y + h, cz - bd / 2, cz + bd / 2, C(hex)); return true; };
    box(x0 + w * 0.3, z0 + d * 0.5, Math.min(4.2, w * 0.24), Math.min(3, d * 0.3), 1.1, 0x8d8f92);
    for (let i = 0; i < 3; i++) box(x0 + w * 0.52 + i * 1.7, z0 + d * 0.38, 1.2, 1.2, 0.5, 0xb6babd);
    for (let x = x0 + 1.4; x < x1 - 1; x += 3.6) if (box(x, z1 - 0.7, 2.2, 0.8, 0.45, 0x2e3138)) for (const u of p.zone === 'S' ? [-0.55, 0.55] : [-0.6, 0.1, 0.7]) shrub(x + u, y + 0.4, z1 - 0.7, p.zone === 'S' ? 4 : 6);
    const tx = x0 + w * 0.68, tz = z0 + d * 0.66;
    if (fits(room, tx - 2.6, tx + 2.6, tz - 1.7, tz + 1.7)) { far.flat(tx - 2.6, tx + 2.6, tz - 1.7, tz + 1.7, y + 0.04, C(0x9b7350)); asset('cafeSet', tx - 0.9, y + 0.05, tz, { ry: 0.3 }); asset('cafeSet', tx + 1.3, y + 0.05, tz, { ry: 2 }); }
  }
  /** the strip of roof left free where the floor above steps back: planter boxes by the parapet, here and there a table */
  function terraces(p, lower, upper) {
    const y = lower.y1 + 0.06;
    edgesOf(lower.poly).forEach((e) => {
      if (seamOf(p, e)) return;
      for (let u = 1.4, k = 0; u < e.len - 2.8; u += 3.8, k++) {
        const m = at(e, u + 0.9, 0, -2.2);
        if (polyDist(m[0], m[2], upper.poly) === 0) continue;     // the floor above comes (almost) to the edge here
        ebox(far, e, u, u + 1.8, y, y + 0.5, -1.0, -0.45, C(0x2e3138));
        for (const o of p.zone === 'S' ? [0.45, 1.35] : [0.35, 0.9, 1.45]) { const q = at(e, u + o, 0, -0.72); shrub(q[0], y + 0.45, q[2], p.zone === 'S' ? 4 : 6); }
        if (k % 2) { const q = at(e, u + 0.9, 0, -1.9); asset('cafeSet', q[0], y, q[2], { s: 0.9, ry: Math.atan2(-e.tz, e.tx) }); }
      }
    });
  }
  /** anodised pixel panels, glass cells, louvres, lit windows. Panels sit between the core (d = -0.45) and the footprint line.
   *  Every cell is also written to the far layer as one flat quad on the core plane, in the same colour and night glow, so
   *  switching the detail layer off at distance changes relief only, not the pattern. */
  function pixelSkin(e, ce, band, sk, p, skinKey, lang) {
    const open = openEdge(e);                                  // towards a neighbour: the flat far cells are enough
    const seen = !lang || (open && wide(e)), cw = lang ? lang.du * (!open ? 2.5 : seen ? 1.15 : 1.6) : 1.9, nu = Math.max(1, Math.round(e.len / cw)), du = e.len / nu;
    const rows = Math.max(1, Math.round((band.y1 - band.y0) / (lang ? FLOOR_H / Math.max(1, lang.rows - (seen ? 0 : 1)) : 1.68))), dy = (band.y1 - band.y0) / rows;
    const wash = graded(L2, p.h, SKIN_GLOW[skinKey || skinKeyOf(p)]), k = ce.len / e.len;
    const [pa, pb, pc] = lang ? lang.p : [0.6, 0.15, 0.13], wideA = lang ? 1.1 : 0.6;
    for (let j = 0; j < rows; j++) {
      const y = band.y0 + j * dy, y1 = y + dy;
      for (let i = 0; i < nu; i++) {
        const u = i * du, r = rng();
        const wide = r > wideA && r < 0.88 && i + 1 < nu && rng() < 0.5 ? 2 : 1, u1 = u + du * wide;
        const cell = (col_, glowK) => lit_(far, glowK, () => equad(far, ce, u * k, u1 * k, y, y1, 0, col_));
        if (!open) cell(C(pick(sk.tones), 0.9), wash);
        else if (r < pa) {
          const depth = r < (lang ? pa * 0.37 : 0.22) ? -0.33 : r < (lang ? pa * 0.73 : 0.44) ? -0.2 : -0.04, hex = pick(sk.tones), own = 0.65 + rng() * 0.7;
          const g = (yy) => wash(yy) * own;
          cell(C(hex), g);
          lit_(solid, g, () => ebox(solid, e, u + 0.03, u1 - 0.03, y + 0.03, y1 - 0.03, -0.45, depth, C(hex), { bottom: depth > -0.1, top: depth > -0.25 && !lang, sides: lang ? depth > -0.1 : depth > -0.25 }));
        } else if (r < pa + pb) {                            // window: dark glass with a slim frame
          const hex = rng() < 0.5 ? 0x45687a : 0x2f4652;
          cell(C(hex), 0);
          equad(gloss, e, u + 0.09, u1 - 0.09, y + 0.09, y1 - 0.09, -0.36, C(hex));
          if (lang) equad(solid, e, u, u1, y, y + 0.1, -0.3, C(sk.frame));
          else { ebox(solid, e, u, u1, y, y + 0.09, -0.45, -0.22, C(sk.frame), { sides: false }); ebox(solid, e, u, u1, y1 - 0.09, y1, -0.45, -0.22, C(sk.frame), { sides: false }); }
          equad(solid, e, u, u + 0.09, y, y1, -0.3, C(sk.frame)); equad(solid, e, u1 - 0.09, u1, y, y1, -0.3, C(sk.frame));
        } else if (r < pa + pb + pc) {                       // lit window
          const hex = rng() < 0.75 ? 0xe6bc80 : 0xbcd6e6;
          cell(C(hex, 0.66), LIT_GLOW);
          equad(lit, e, u + 0.06, u1 - 0.06, y + 0.06, y1 - 0.06, -0.4, C(hex, 0.8));
          equad(solid, e, (u + u1) / 2 - 0.04, (u + u1) / 2 + 0.04, y, y1, -0.34, C(sk.frame));
        } else {                                             // louvre fins
          cell(C(sk.tones[1], 0.55), wash);
          equad(solid, e, u, u1, y, y1, -0.42, C(sk.frame, 0.7));
          lit_(solid, wash, () => { for (let n = 0; n < 2; n++) { const uu = u + (n + 0.35) * du / 2; if (lang) equad(solid, e, uu, uu + 0.12, y + 0.04, y1 - 0.04, -0.03, C(sk.tones[n % 2 ? 2 : 0])); else ebox(solid, e, uu, uu + 0.09, y + 0.04, y1 - 0.04, -0.42, -0.02, C(sk.tones[n % 2 ? 2 : 0]), { top: false, bottom: false }); } });
        }
        if (wide === 2) i++;
      }
    }
    if (open) for (let y = band.y0 + FLOOR_H; y < band.y1 - 1; y += FLOOR_H) ebox(solid, e, 0, e.len, y - 0.07, y + 0.07, -0.45, 0.02, C(sk.frame), { sides: false });
  }
  /** a long front reads as a row of houses: bays of 5 m between deep piers, in stretches of two or three bays that take turns as
   *  glass, travertine and screened glass */
  function calmFront(e, ce, band, timber, ei, p) {
    const turn = ei + p.id.charCodeAt(1) + p.id.charCodeAt(p.id.length - 1);
    if (e.len <= 20) { calmSkin(e, ce, band, timber, ei, e.len > 6 && turn % 4 === 0 ? 'stone' : null); return; }
    const bays = Math.round(e.len / 5.2), bw = e.len / bays, k = ce.len / e.len, pier = C(timber ? TIMBER_D : BRONZE_D);
    for (let i = 0, n = 0; i < bays; n++) {
      const m = Math.min(bays - i, 2 + ((n + turn) % 2)), a = i * bw, b = (i + m) * bw, kind = (n + turn) % 3;
      calmSkin(part(e, a, b), part(ce, a * k, b * k), band, timber, kind === 2 ? 1 : 2, kind === 1 ? 'stone' : null);
      i += m;
    }
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(e.len - 0.22, Math.max(0.22, i * bw));
      ebox(far, e, u - 0.22, u + 0.22, band.y0, band.y1, -0.45, 0.14, pier, { top: false, bottom: false });
    }
  }
  /** dark glass, bronze frames, warm timber screens. Far layer: the same bays as flat quads 3.5 cm before the core glass. */
  function calmSkin(e, ce, band, timber, ei, kind) {
    if (kind === 'stone') { travertine(e, ce, band); return; }
    const h = band.y1 - band.y0, k = ce.len / e.len, wash = graded(band.y0, band.y1 + 0.4, 0.95);
    const nu = Math.max(1, Math.round(e.len / 2.1)), du = e.len / nu;
    const s0 = Math.floor(rng() * nu), sn = timber ? Math.ceil(nu * 0.55) : ei % 2 ? Math.ceil(nu * 0.3) : 0;
    const flat = (u0, u1, y0, y1, col_, glowK) => lit_(far, glowK, () => equad(far, ce, u0 * k, u1 * k, y0, y1, 0.035, col_));
    lit_(solid, wash, () => { for (let i = 0; i <= nu; i++) ebox(solid, e, Math.max(0, i * du - 0.07), Math.min(e.len, i * du + 0.07), band.y0, band.y1, -0.45, -0.12, C(BRONZE), { top: false, bottom: false }); });
    for (let i = 0; i <= nu; i++) flat(Math.max(0, i * du - 0.07), Math.min(e.len, i * du + 0.07), band.y0, band.y1, C(BRONZE), wash);
    lit_(solid, wash, () => { for (let y = band.y0; y <= band.y1 + 0.01; y += FLOOR_H) ebox(solid, e, 0, e.len, y - 0.16, y + 0.08, -0.45, -0.02, C(BRONZE_D), { sides: false }); });
    const screened = (i) => sn && (i - s0 + nu) % nu < sn;
    for (let y = band.y0; y < band.y1 - 1; y += FLOOR_H) {
      // lit rooms behind the glass, unevenly
      for (let i = 0; i < nu; i++) if (rng() < 0.46) {
        const hex = pick([0xd6a466, 0xb08452, 0xe8c088]);
        equad(lit, e, i * du + 0.12, (i + 1) * du - 0.12, y + 0.2, y + 3.4, -0.38, C(hex, 0.62));
        if (!screened(i)) flat(i * du + 0.12, (i + 1) * du - 0.12, y + 0.2, y + 3.4, C(hex, 0.45), LIT_GLOW);
      }
      flat(0, e.len, y - 0.08, y + 0.08, C(BRONZE_D), wash);
      ebox(solid, e, 0, e.len, y + 1.02, y + 1.09, -0.45, -0.28, C(BRONZE), { sides: false });
    }
    for (let n = 0; n < sn; n++) {                            // timber screen over a run of bays
      const i = (s0 + n) % nu;
      flat(i * du + 0.18, (i + 1) * du - 0.15, band.y0 + 0.25, band.y0 + h - 0.3, C(TIMBER, 0.62), wash);
      lit_(solid, wash, () => { for (let u = i * du + 0.18; u < (i + 1) * du - 0.15; u += 0.62) ebox(solid, e, u, u + 0.22, band.y0 + 0.25, band.y0 + h - 0.3, -0.12, 0.04, C(rng() < 0.5 ? TIMBER : TIMBER_D, 1.05), { top: false, bottom: false }); });
    }
  }
  /** travertine wall in staggered courses with a few tall slot windows */
  function travertine(e, ce, band) {
    const k = ce.len / e.len, wash = graded(band.y0, band.y1 + 0.4, 0.8), tone = [0xd9c9a8, 0xcdbb98, 0xe3d5b8];
    for (let y = band.y0, j = 0; y < band.y1 - 0.4; y += 1.25, j++) {
      const h = Math.min(1.25, band.y1 - y);
      for (let u = 0, i = 0; u < e.len - 0.1; i++) {
        const u1 = Math.min(e.len, u + (i ? 4.2 : j % 2 ? 2.1 : 4.2)), c = C(tone[(i + j * 2) % 3]);
        lit_(far, wash, () => equad(far, ce, u * k, u1 * k, y, y + h, 0.035, c));
        lit_(solid, wash, () => ebox(solid, e, u + 0.02, u1 - 0.02, y + 0.02, y + h - 0.02, -0.45, -0.14, c, { sides: false, top: false }));
        u = u1;
      }
    }
    for (let n = Math.max(1, Math.round(e.len / 5)), i = 0, u = e.len / n / 2 - 0.3; i < n; i++, u += e.len / n) {
      equad(lit, e, u, u + 0.6, band.y0 + 0.9, band.y1 - 0.7, -0.11, C(0xe8c088, 0.66));
      lit_(far, LIT_GLOW, () => equad(far, ce, u * k, (u + 0.6) * k, band.y0 + 0.9, band.y1 - 0.7, 0.07, C(0xe8c088, 0.45)));
    }
  }
  /** 三里屯路 frontage of the north zone: tall travertine portals round lit display windows under a slim bronze canopy */
  function luxury(p) {
    const e = edgesOf(rectPoly(p))[1], n = Math.floor(e.len / 6), du = e.len / n;
    for (let i = 0; i <= n; i++) lit_(far, 0.8, () => ebox(far, e, Math.max(0, i * du - 0.45), Math.min(e.len, i * du + 0.45), GROUND, 5.0, -0.3, 0.45, C(0xe3d5b8)));
    ebox(far, e, 0, e.len, 4.95, 5.2, -0.3, 0.9, C(BRONZE));
    ebox(glow, e, 0.1, e.len - 0.1, 4.9, 4.95, 0.3, 0.85, C(0xffd9a0, 0.75), { sides: false, top: false });
    for (let i = 0; i < n; i++) { equad(lit, e, i * du + 0.9, i * du + 1.9, 0.7, 3.6, -0.22, C(0xfff0d8, 0.75)); ebox(solid, e, i * du + 1.1, i * du + 1.7, GROUND, 0.75, -0.25, 0.05, C(0x2b2a28)); }
  }
  function roofKit(p, band, south) {
    const xs = band.poly.map(q => q[0]), zs = band.poly.map(q => q[1]);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs), along = bz1 - bz0 > bx1 - bx0;
    // a long roof gets its plant again every 25 m or so, with a louvred screen between the groups
    const n = Math.max(1, Math.round((along ? bz1 - bz0 : bx1 - bx0) / 25)), step = (along ? bz1 - bz0 : bx1 - bx0) / n;
    for (let i = 0; i < n; i++) {
      const x0 = along ? bx0 : bx0 + i * step, x1 = along ? bx1 : bx0 + (i + 1) * step, z0 = along ? bz0 + i * step : bz0, z1 = along ? bz0 + (i + 1) * step : bz1;
      roofGroup(p, band, south, x0, x1, z0, z1);
      if (i) plantScreen(along ? (bx0 + bx1) / 2 : x0, along ? z0 : (bz0 + bz1) / 2, along, Math.min(8, (along ? bx1 - bx0 : bz1 - bz0) - 6), band.y1);
    }
  }
  /** a louvred screen round roof plant: dark body, pale fins on both long sides, a pale rim */
  function plantScreen(cx, cz, along, len, y) {
    if (len < 2.5) return;
    const hx = along ? len / 2 : 1.3, hz = along ? 1.3 : len / 2;
    far.box(cx - hx, cx + hx, y + 0.3, y + 1.6, cz - hz, cz + hz, C(0x2f2d2a));
    far.flat(cx - hx + 0.2, cx + hx - 0.2, cz - hz + 0.2, cz + hz - 0.2, y + 1.64, C(0x716b60));
    for (const s of [-1, 1]) for (let u = 0.4; u < len - 0.3; u += 0.8) {
      const x = along ? cx - hx + u : cx + s * (hx + 0.04), z = along ? cz + s * (hz + 0.04) : cz - hz + u;
      solid.box(x - (along ? 0.09 : 0.05), x + (along ? 0.09 : 0.05), y + 0.34, y + 1.72, z - (along ? 0.05 : 0.09), z + (along ? 0.05 : 0.09), C(0xa89a80));
    }
  }
  function roofGroup(p, band, south, x0, x1, z0, z1) {
    const y = band.y1;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    if (!south) for (let i = 0; i < 2; i++) {                 // roof lights: warm slots that read from the air
      const x = cx + w * 0.08 + i * 2.2;
      far.box(x - 0.6, x + 0.6, y + 0.41, y + 0.56, cz - d * 0.3, cz + d * 0.12, C(0x3a342c));
      glow.flat(x - 0.42, x + 0.42, cz - d * 0.3 + 0.18, cz + d * 0.12 - 0.18, y + 0.6, C(0xffd29a, 0.55));
    }
    far.box(cx - w * 0.22, cx - w * 0.02, y, y + 1.3, cz - d * 0.2, cz + d * 0.05, C(south ? 0x8d8f92 : 0x3c3a36));
    for (let i = 0; i < 3; i++) { const x = cx + w * 0.06 + i * 1.7; far.box(x, x + 1.2, y, y + 0.55, cz - d * 0.22, cz - d * 0.22 + 1.2, C(0xb6babd)); solid.prism(x + 0.6, cz - d * 0.22 + 0.6, y + 0.55, y + 0.62, 0.42, 0.42, 8, C(0x3a3d40)); }
    if (rng() < 0.6 && d > 12 && band.poly.length === 4) {                              // planted terrace
      const bz = cz + d * 0.22;
      far.box(x0 + 2, x1 - 2, y, y + 0.45, bz, bz + 2.2, C(south ? 0xa8815a : 0x5a4a3a));
      for (let x = x0 + 2.6; x < x1 - 2.4; x += 1.45) { const r = 0.45 + rng() * 0.45; solid.prism(x, bz + 0.7 + rng() * 0.8, y + 0.45, y + 0.45 + r * 1.4, r, r * 0.35, 6, C(pick([0x5f8a3a, 0x76a046, 0x4a7332])), true, rng()); }
    }
  }
  /** 2-4 cantilevered glass display boxes with a contrasting frame */
  function displayBoxes(p, bands, sk, most) {
    const band = bands[0], E = edgesOf(band.poly), want = most || 1 + Math.floor(rng() * 3);
    let made = 0;
    const used = new Set();
    for (let tries = 0; tries < 40 && made < want; tries++) {
      const ei = Math.floor(rng() * E.length), e = E[ei];
      if (e.len < 7 || used.has(ei) || seamOf(p, e) || (most && (walkAt(e) || !openEdge(e)))) continue;
      const w = Math.min(3.6 + rng() * 2.6, e.len - 2), u = 1 + rng() * Math.max(0, e.len - w - 2), floors = Math.floor((band.y1 - band.y0) / FLOOR_H);
      const y = band.y0 + Math.floor(rng() * floors) * FLOOR_H + 1.1, h = 2.8 + rng() * 0.8, out = 0.9 + rng() * 0.45;
      const a = at(e, u - 0.3, 0, 0), b = at(e, u + w + 0.3, 0, out + 0.2);
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[2], b[2]), z1 = Math.max(a[2], b[2]);
      if (y < 7.6 && DECKS.some(r => overlaps(x0, x1, z0, z1, r, 0.3))) continue;
      if (LINKS.some(r => overlaps(x0, x1, z0, z1, r, 0.6))) continue;
      if (most && [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [(x0 + x1) / 2, (z0 + z1) / 2]].some(([x, z]) => nearAny(STAIR_QUADS, x, z, 0.5) || UPPER.some(f => polyDist(x, z, f.poly) < 0.3))) continue;
      used.add(ei); made++;
      const fr = C(sk.frame);
      ebox(far, e, u, u + w, y, y + 0.18, -0.45, out, fr); ebox(far, e, u, u + w, y + h - 0.18, y + h, -0.45, out, fr);
      ebox(far, e, u, u + 0.16, y + 0.18, y + h - 0.18, -0.45, out, fr, { top: false, bottom: false }); ebox(far, e, u + w - 0.16, u + w, y + 0.18, y + h - 0.18, -0.45, out, fr, { top: false, bottom: false });
      equad(glass, e, u + 0.16, u + w - 0.16, y + 0.18, y + h - 0.18, out - 0.06, C(0xbfe2ee));
      equad(glow, e, u + 0.16, u + w - 0.16, y + 0.18, y + h - 0.18, 0.04, C(0xffe0b0, 0.5));
      ebox(solid, e, u + w / 2 - 0.05, u + w / 2 + 0.05, y + 0.18, y + h - 0.18, out - 0.1, out - 0.03, fr);
      for (let k = 0; k < 2; k++) figure(e, u + w * (0.28 + 0.44 * k), y + 0.18, out * 0.45, pick(sk.tones));
    }
  }
  /** north: a projecting timber / bronze bay or a floating sunshade plane */
  function planes(p, bands, timber) {
    const band = bands[0], E = edgesOf(band.poly);
    E.forEach((e) => {
      if (!facing(p, e) || e.len < 9) return;
      const n = Math.max(1, Math.round(e.len / 24)), span = e.len / n;
      for (let i = 0; i < n; i++) plane(e, i * span, span);
    });
    function plane(e, from, span) {
      const w = Math.min(span - 3, 6 + rng() * 5), u = from + 1.5 + rng() * Math.max(0, span - w - 3);
      const a = at(e, u, 0, 0), b = at(e, u + w, 0, 1.3);
      if (LINKS.some(r => overlaps(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), r, 0.5))) return;
      if (timber) { ebox(far, e, u, u + w, band.y1 - 1.2, band.y1 - 1.0, -0.45, 1.2, C(TIMBER_D)); ebox(far, e, u, u + 0.2, band.y0, band.y1 - 1.2, -0.45, 1.2, C(TIMBER), { top: false }); }
      else { ebox(far, e, u, u + w, band.y0 + 1.0, band.y0 + 1.14, -0.45, 1.1, C(BRONZE)); ebox(far, e, u, u + w, band.y0 + 4.2, band.y0 + 4.34, -0.45, 1.1, C(BRONZE)); ebox(far, e, u + w - 0.14, u + w, band.y0 + 1.14, band.y0 + 4.2, -0.45, 1.1, C(BRONZE), { top: false, bottom: false }); equad(glass, e, u, u + w - 0.14, band.y0 + 1.14, band.y0 + 4.2, 1.05, C(0x8a7a66)); }
    }
  }
  /** mannequin-like form: plinth, legs, torso, head */
  function figure(e, u, y, d, hex) {
    const q = at(e, u, y, d), x = q[0], z = q[2];
    lit.prism(x, z, y, y + 0.08, 0.36, 0.36, 5, C(0xfff0d8, 0.8));
    lit.prism(x, z, y + 0.08, y + 0.85, 0.11, 0.14, 4, C(0x45454d, 0.7), false, 0.78);
    lit.prism(x, z, y + 0.85, y + 1.5, 0.17, 0.27, 5, C(hex, 0.62), true, 0.6);
    lit.prism(x, z, y + 1.55, y + 1.82, 0.1, 0.12, 5, C(0xe8ddd0, 0.72));
  }
  /** glass shopfronts with mullions, a recessed entrance, lit back wall, shelves, tables, figures, sign band */
  function groundFloor(p, full, sk, timber) {
    const south = !!sk;
    const E = edgesOf(full), back = inset_(p, full, GF_IN), CE = edgesOf(back);
    const dark = C(south ? 0x2a2a2e : 0x211d19);
    cap(far, inset(full, 0.05), SOFFIT, C(south ? 0xd8d2c6 : timber ? TIMBER_D : 0x3a3128), -1);
    cap(far, inset(full, 0.05), SOFFIT + 0.04, C(south ? 0xb9b4aa : 0x55504a));
    cap(solid, inset(full, 0.35), GROUND + 0.035, C(south ? 0xcbbfa8 : 0x6b5a48));
    CE.forEach((e, ei) => {
      if (seamOf(p, E[ei])) return;
      const wallHex = !south ? 0xa87c4e : pick([0xf1dcb4, 0xe8e4da, 0xf3cfa0]);
      lit_(far, LIT_GLOW * 0.85, () => equad(far, e, 0, e.len, GROUND, SOFFIT, 0, C(wallHex, 0.55)));
      equad(lit, e, 0.25, e.len - 0.25, GROUND + 0.3, 4.2, 0.035, C(wallHex, 0.66));
    });
    // corner piers carry the upper floors
    for (const [x, z] of inset_(p, full, 0.45)) if (!(p.one && PAVILIONS.some(q => q.one === p.one && q.id < p.id && polyDist(x, z, polyOf(q)) < 0.05))) far.box(x - 0.22, x + 0.22, GROUND, SOFFIT, z - 0.22, z + 0.22, C(south ? sk.core : 0xd9c9a8));
    // every face that looks onto a walkway or street is a shopfront with its own door and name
    E.forEach((e, ei) => {
      if (seamOf(p, e)) return;
      const ce = CE[ei];
      const open = openEdge(e), frameHex = south ? sk.frame : BRONZE, frame = C(frameHex);
      // a long front of the north zone / 3.3 is a row of shops of about 11 m between stone piers (the mall and the hub lay out their own)
      const units = STREAM[p.id] || !open || e.len < 20 ? 1 : Math.round(e.len / 11), ul = e.len / units;
      if (units > 1) for (let i = 1; i < units; i++) ebox(far, e, i * ul - 0.35, i * ul + 0.35, GROUND, SOFFIT, -0.5, 0.06, C(0xd9c9a8), { top: false, bottom: false });
      for (let i = 0; i < units; i++) shopUnit(units > 1 ? part(e, i * ul, (i + 1) * ul) : e, open, frameHex, frame);
      if (!open) return;
      fittings(ce, e, STREAM[p.id] ? 4.2 : 6);
    });
    function shopUnit(e, open, frameHex, frame) {
      const L = e.len, mid = L / 2, door = open && L >= 9 ? 3.4 : 0;
      const nu = Math.max(2, Math.round((L - 0.9) / (STREAM[p.id] ? 2.2 : 2.8))), du = (L - 0.9) / nu;
      // plinth, glass, mullions, transom
      const seg = (a, b, d) => {
        if (b - a < 0.2) return;
        ebox(solid, e, a, b, GROUND, GROUND + 0.22, d - 0.12, d + 0.04, dark, { bottom: false });
        equad(glass, e, a, b, GROUND + 0.22, 4.15, d - 0.04, C(south ? 0xcfe8f0 : 0xb5a184));
        ebox(solid, e, a, b, 3.25, 3.33, d - 0.08, d, frame);
        for (let u = a, step = (b - a) / Math.max(1, Math.round((b - a) / (open ? du : 6))); u <= b + 0.01; u += step) ebox(solid, e, u - 0.045, u + 0.045, GROUND, 4.2, d - 0.1, d + 0.02, frame, { top: false, bottom: false });
      };
      if (door) {
        seg(0.45, mid - door / 2, -FRONT_IN); seg(mid + door / 2, L - 0.45, -FRONT_IN);
        seg(mid - door / 2 + 0.9, mid + door / 2 - 0.9, -FRONT_IN - 0.9);         // recessed doors
        for (const u of [mid - door / 2, mid + door / 2]) ebox(solid, e, u - 0.09, u + 0.09, GROUND, 4.2, -FRONT_IN - 0.9, -FRONT_IN + 0.06, frame);
        for (const u of [mid - 0.14, mid + 0.14]) ebox(solid, e, u - 0.025, u + 0.025, 1.0, 1.9, -FRONT_IN - 0.9, -FRONT_IN - 0.82, C(0xc9b37a));
        const q = at(e, mid, 0, -0.5); lit.flat(q[0] - 0.6, q[0] + 0.6, q[2] - 0.6, q[2] + 0.6, 4.12, C(0xffe6c0, 0.8), -1);
      } else seg(0.45, L - 0.45, -FRONT_IN);
      // sign band (and its far twin just behind it), a valance of warm light at the head of the glazing
      equad(far, e, 0, L, 4.2, SOFFIT + 0.02, -0.095, C(south ? frameHex : STONE));
      equad(glow, e, 0.5, L - 0.5, 3.72, 4.14, -FRONT_IN - 0.16, C(south ? 0xffd69a : 0xffb765, 0.42));
      ebox(solid, e, 0, L, 4.2, SOFFIT + 0.02, -0.5, -0.06, C(south ? frameHex : STONE), { sides: !south });
      ebox(glow, e, 0.15, L - 0.15, 4.2, 4.3, -0.06, -0.01, C(south ? sk.led : 0xffc47a, 0.62), { sides: false });
      if (open && L > 6.4) {
        const i = nameI++ % VILLAGE_NAMES, h = Math.min(0.82, (L - 1) / 7.2);
        const lightBand = south && (p.skin === 'coral' || p.skin === 'charcoal');
        shopSign(signs, e, mid, 4.34, h, i, -0.03, lightBand ? 0x1b1d20 : south ? (p.skin === 'white' ? 0xffffff : 0xfff3df) : 0xf0cf96);
        if (rng() < 0.55) {                                       // blade sign
          const u = L - 1.1, c = C(south ? pick(sk.tones) : BRONZE_D);
          ebox(solid, e, u - 0.05, u + 0.05, 3.0, 4.1, -0.06, 0.75, c);
          lit.quad(at(e, u + 0.06, 3.3, 0.1), at(e, u + 0.06, 3.3, 0.65), at(e, u + 0.06, 3.8, 0.65), at(e, u + 0.06, 3.8, 0.1), C(0xfff2da, 0.8), e.tx, 0, e.tz);
          lit.quad(at(e, u - 0.06, 3.3, 0.1), at(e, u - 0.06, 3.3, 0.65), at(e, u - 0.06, 3.8, 0.65), at(e, u - 0.06, 3.8, 0.1), C(0xfff2da, 0.8), -e.tx, 0, -e.tz);
        }
        // striped awnings on the two street frontages (三里屯路 and 工体北路)
        if (south && ((e.nx > 0.9 && p.x1 > EAST_FRONT) || (e.nz > 0.8 && p.z1 > SOUTH_FRONT))) {
          for (let u = 0.8, k = 0; u < L - 1.3; u += 0.62, k++) {
            const c = C(k % 2 ? 0xf4efe4 : sk.tones[0]);
            far.quad(at(e, u, 4.02, -0.05), at(e, u + 0.62, 4.02, -0.05), at(e, u + 0.62, 3.42, 1.05), at(e, u, 3.42, 1.05), c, e.nx, 1, e.nz);
            solid.quad(at(e, u, 4.0, -0.05), at(e, u + 0.62, 4.0, -0.05), at(e, u + 0.62, 3.4, 1.05), at(e, u, 3.4, 1.05), c, 0, -1, 0);
            solid.quad(at(e, u, 3.22, 1.05), at(e, u + 0.62, 3.22, 1.05), at(e, u + 0.62, 3.42, 1.05), at(e, u, 3.42, 1.05), c, e.nx, 0, e.nz);
          }
        }
      }
      // light spilling on the paving
      if (open) for (let u = 3; u < L - 2; u += 5.5) {
        const q = at(e, u, 0, 1.1), x = q[0], z = q[2], rx = 2.6 * Math.abs(e.tx) + 1.7 * Math.abs(e.nx), rz = 2.6 * Math.abs(e.tz) + 1.7 * Math.abs(e.nz);
        K.pool(x, z, rx, rz, south ? 0xffc47e : 0xffaa58, 0.7);
      }
    }
    /** interior fittings between the back wall (ce) and the glass of front e */
    function fittings(ce, e, wide_) {
      const bays = Math.max(1, Math.round(ce.len / wide_)), bw = ce.len / bays;
      for (let i = 0; i < bays; i++) {
        const u0 = i * bw + 0.45, u1 = (i + 1) * bw - 0.45, kind = rng();
        if (kind < 0.55) {                                       // shelving with goods
          for (const y of [1.05, 2.15]) {
            ebox(lit, ce, u0, u1, y, y + 0.07, 0.03, 0.42, C(south ? 0x8b6b4a : 0x6d4a30, 0.7), { bottom: false });
            for (let u = u0 + 0.15; u < u1 - 0.3; u += 1.5 + rng() * 0.6) ebox(lit, ce, u, u + 0.36, y + 0.07, y + 0.22 + rng() * 0.28, 0.1, 0.32, C(pick(south ? [0xe8e2d4, 0xd8584a, 0x3f7fa8, 0xe7b23c, 0x6d9a62, 0x2e2e33] : [0xbfa077, 0x4a4440, 0x8a3b32, 0xd9ccb4]), 0.66), { bottom: false, sides: false });
          }
        } else {                                                 // framed feature panel
          equad(lit, ce, u0 + 0.3, u1 - 0.3, 1.2, 3.4, 0.06, C(pick(south ? sk.tones : [BRONZE, 0x8a3b32]), 0.6));
        }
        const q = at(ce, (u0 + u1) / 2, 0, 1.15), cx = q[0], cz = q[2];
        if (i % 2 === 0) {                                       // display table
          const hx = Math.abs(ce.tx) * 0.8 + Math.abs(ce.nx) * 0.4, hz = Math.abs(ce.tz) * 0.8 + Math.abs(ce.nz) * 0.4;
          lit.shaded(cx - hx, cx + hx, 0.82, 0.9, cz - hz, cz + hz, C(south ? 0xb48a60 : 0x8a6040));
          lit.shaded(cx - hx * 0.6, cx + hx * 0.6, GROUND, 0.82, cz - hz * 0.6, cz + hz * 0.6, C(0x55504a));
          for (const k of [-0.7, 0.7]) { const x = cx + ce.tx * k * 0.45, z = cz + ce.tz * k * 0.45; lit.shaded(x - 0.13, x + 0.13, 0.9, 1.0 + rng() * 0.22, z - 0.13, z + 0.13, C(pick([0xf0ece2, 0xd8584a, 0x3f7fa8, 0xe7b23c]))); }
        } else figure(ce, (u0 + u1) / 2, GROUND, 1.45, pick(south ? sk.tones : [0x8a3b32, 0xbfa077, 0x39434b]));
        lit.flat(cx - 0.7, cx + 0.7, cz - 0.09, cz + 0.09, SOFFIT - 0.02, C(0xfff0d4, 0.85), -1);
      }
    }
  }
}
/** a big LED wall where the village shows itself to the lane in the west */
function screens(K) {
  const p = PAVILIONS.find(q => q.id === 'S3A'), f = edgesOf(rectPoly(p)).find(e => e.nx < -0.9), L = f.len, w = Math.min(L - 1.2, 8);
  ledScreen(K, f, (L - w) / 2, (L + w) / 2, L3 + 0.6, L3 + 4.2, 0.3, 5);
}
/** one number plaque per building of the south zone, on the face towards its busiest lane: [volume, outward direction]
 *  (S7, S8 and S10 carry theirs in their own builders) */
const PLAQUES = [['S1', 0, 1], ['S2A', 0, 1], ['S3B', 1, 0], ['S4A', -1, 0], ['S5', 1, 0], ['S6A', -1, 0], ['S9C', 0, -1], ['S11C', 0, 1]];
function plaqueSouth(K) {
  for (const [id, dx, dz] of PLAQUES) {
    const p = PAVILIONS.find(q => q.id === id), e = edgesOf(footprint(p)).filter(q => q.nx * dx + q.nz * dz > 0.7).sort((a, b) => b.len - a.len)[0];
    if (e) numberPlaque(K, e, 1.1, p.no, 2.15, 0.06);
  }
}
