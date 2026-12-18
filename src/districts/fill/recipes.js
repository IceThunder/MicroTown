// Lot recipes for the block-interior fill (issue #36): decide, per generic lot, which props / ground cover go on the free cells.
// Order per lot: features (court, playground, parking, yard ...) -> base ground cover -> trees / lamps / benches.
import { CS } from './world.js';
import { T, themeOf } from './themes.js';
import * as P from './props.js';

const OWN_FLATS = new Set(['apartment', 'apartmentLow', 'factory', 'warehouse']);   // buildings.js paints lot flats up to y 0.21
export const LEVEL = [0.13, 0.24, 0.23];      // [2] = public landmark grounds (above the landmark pad 0.14 and its paint lines 0.2)
const HOUSE_Y = 0.19;                                                              // garden flat of houses (no cover on them)

export function groupOf(lot, zone) {
  if (lot.use === 'gap') return zone === 'cbd' ? 'cbd' : zone === 'industrial' ? 'ind' : zone === 'commercial' ? 'com' : 'res';
  if (lot.use === 'factory' || lot.use === 'warehouse' || zone === 'industrial') return 'ind';
  if (zone === 'cbd') return 'cbd';
  if (lot.use === 'house' || lot.use === 'apartment' || lot.use === 'apartmentLow' || lot.use === 'residentialTower') return 'res';
  return 'com';
}
const pickW = (rng, o) => { let s = 0; for (const k in o) s += o[k]; let r = rng() * s; for (const k in o) { r -= o[k]; if (r <= 0) return k; } return Object.keys(o)[0]; };

/**
 * @param bd  block raster (world.js) + gt / lv / marks
 * @param S   sink { tree, acc(x,z), col(...), counts, budget }
 */
export function fillLot(bd, lot, th, rng, S, zone) {
  const { nx, nz, x0, z0, occ, lotOf, dist, taken, gt, lv } = bd;
  const grp = groupOf(lot, zone), house = lot.use === 'house';
  const lvl = OWN_FLATS.has(lot.use) ? 1 : 0, Y = house ? HOUSE_Y : LEVEL[lvl];
  const i0 = Math.max(0, Math.floor((lot.minX - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((lot.maxX - x0) / CS) - 1);
  const j0 = Math.max(0, Math.floor((lot.minZ - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((lot.maxZ - z0) / CS) - 1);
  let free = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * nx + i; if (lotOf[c] === lot.id && !occ[c]) free++; }
  if (free < 6) return;
  const area = free * CS * CS;
  const L = { id: lot.id, i0, i1, j0, j1 };
  const X = (i) => x0 + i * CS, Zc = (j) => z0 + j * CS;                // cell corner -> world
  const fits = (i, j, w, h, minD = 0, wall = 0) => {
    if (i < i0 || j < j0 || i + w - 1 > i1 || j + h - 1 > j1) return false;
    let md = 99;
    for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) {
      const c = jj * nx + ii;
      if (occ[c] || taken[c] || lotOf[c] !== lot.id || gt[c]) return false;
      const d = dist[c]; if (d < minD) return false; if (d < md) md = d;
    }
    return !wall || md <= wall;
  };
  const spot = (w, h, minD = 0, wall = 0, tries = 12) => {
    for (let t = 0; t < tries; t++) {
      const i = i0 + Math.floor(rng() * (i1 - i0 - w + 2)), j = j0 + Math.floor(rng() * (j1 - j0 - h + 2));
      if (fits(i, j, w, h, minD, wall)) return [i, j];
    }
    return null;
  };
  const take = (i, j, w, h, type, v = 2) => {
    for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) { const c = jj * nx + ii; taken[c] = v; if (type) { gt[c] = type; lv[c] = lvl; } }
  };
  const mark = (x0_, z0_, x1_, z1_, color = 0xf4f4ee) => bd.marks.push([x0_, z0_, x1_, z1_, Y + 0.03, color, lvl]);
  const rect = (i, j, w, h) => [X(i), Zc(j), X(i + w), Zc(j + h)];
  const col = S.col, acc = (x, z) => S.acc(x, z);
  const r1 = () => Math.floor(rng() * 1e6);

  if (!house) {
    // -------------------------------------------------------------- features
    const reps = Math.max(1, Math.round(area / 2200));
    for (let rep = 0; rep < reps; rep++) if (grp === 'res') {
      if (area > 900 && rng() < th.k.court) {                           // basketball / sports court
        const ewc = rng() < 0.5, w = ewc ? 14 : 8, h = ewc ? 8 : 14, p = spot(w, h, 2.5);
        if (p) {
          take(p[0], p[1], w, h, T.COURT);
          const [a, b, c, d] = rect(p[0], p[1], w, h), cx = (a + c) / 2, cz = (b + d) / 2;
          mark(a + 1, b + 1, c - 1, b + 1.1); mark(a + 1, d - 1.1, c - 1, d - 1); mark(a + 1, b + 1, a + 1.1, d - 1); mark(c - 1.1, b + 1, c - 1, d - 1);
          if (ewc) mark(cx - 0.05, b + 1, cx + 0.05, d - 1); else mark(a + 1, cz - 0.05, c - 1, cz + 0.05);
          P.hoopPair(acc(cx, cz), col, cx, cz, Y, ewc, (ewc ? c - a : d - b) - 3);
        }
      }
      if (area > 260 && rng() < th.k.play) {
        const p = spot(5, 5, 2.5);
        if (p) {
          for (let jj = 0; jj < 5; jj++) for (let ii = 0; ii < 5; ii++) { const c = (p[1] + jj) * nx + p[0] + ii; taken[c] = 2; gt[c] = (ii + jj) & 1 ? T.RUBBER_R : T.RUBBER_G; lv[c] = lvl; }
          const [a, b, c, d] = rect(p[0], p[1], 5, 5); P.playground(acc((a + c) / 2, (b + d) / 2), col, (a + c) / 2, (b + d) / 2, Y, rng());
        }
      }
      if (area > 300 && rng() < 0.3) parking(rng() < 0.5, 6, 0.35);
      if (area > 120 && rng() < th.k.bike) {
        const ew = rng() < 0.5, w = ew ? 2 : 3, h = ew ? 3 : 2, p = spot(w, h, 0, 3.0);
        if (p) { take(p[0], p[1], w, h, T.PAVE_B); const [a, b, c, d] = rect(p[0], p[1], w, h); P.bikeShed(acc((a + c) / 2, (b + d) / 2), col, (a + c) / 2, (b + d) / 2, Y, ew, rng()); }
      }
      if (area > 160 && rng() < th.k.dry) {
        const ew = rng() < 0.5, w = ew ? 2 : 3, h = ew ? 3 : 2, p = spot(w, h, 2.8);
        if (p) { take(p[0], p[1], w, h, T.PAVE_A); const [a, b, c, d] = rect(p[0], p[1], w, h); P.dryingRack(acc((a + c) / 2, (b + d) / 2), col, (a + c) / 2, (b + d) / 2, Y, ew, rng()); }
      }
    } else if (grp === 'com') {
      if (area > 240 && rng() < 0.6) { parking(rng() < 0.5, 8, 0.6); if (area > 520 && rng() < 0.5) parking(rng() < 0.5, 6, 0.6); }
      if (area > 380 && rng() < 0.18) truckBay(false);
      if (area > 200 && rng() < th.k.seat) {
        const p = spot(4, 4, 2.2);
        if (p) {
          take(p[0], p[1], 4, 4, T.PAVE_C);
          const [a, b, c, d] = rect(p[0], p[1], 4, 4), ac = acc(a, b);
          for (const [dx, dz] of [[2.2, 2.2], [5.8, 2.6], [2.6, 5.8], [5.8, 5.8]]) if (rng() < 0.75) P.umbrellaSet(ac, col, a + dx, b + dz, Y, rng());
        }
      }
    } else if (grp === 'cbd') {
      if (area > 380 && rng() < 0.4) {
        const p = spot(6, 5, 3);
        if (p) {
          take(p[0], p[1], 6, 5, 0);
          const [a, b, c, d] = rect(p[0], p[1], 6, 5);
          for (let jj = 0; jj < 5; jj++) for (let ii = 0; ii < 6; ii++) { const cc = (p[1] + jj) * nx + p[0] + ii; gt[cc] = (ii === 0 || jj === 0 || ii === 5 || jj === 4) ? T.PAVE_B : T.WATER; lv[cc] = lvl; }
          P.fountainRing(acc((a + c) / 2, (b + d) / 2), col, a + 2, b + 2, c - 2, d - 2, Y);
        }
      }
      if (area > 300 && rng() < 0.2) parking(rng() < 0.5, 6, 0.7);
    } else {   // industrial yard
      if (area > 300 && rng() < 0.5) truckBay(true);
      if (area > 300 && rng() < 0.55) { truckBay(true); }
      for (let n = 0, m = 1 + Math.floor(rng() * 3); n < m && area > 400; n++) {
        const cols = 1 + Math.floor(rng() * 3), lvs = 1 + Math.floor(rng() * 3), ew = rng() < 0.5, lw = 7, sw = Math.ceil(cols * 2.8 / CS) + 1;
        const w = ew ? sw : lw, h = ew ? lw : sw, p = spot(w, h, 2.2);
        if (!p) continue;
        take(p[0], p[1], w, h, T.CONCRETE_B);
        const [a, b, c, d] = rect(p[0], p[1], w, h); P.containerStack(acc((a + c) / 2, (b + d) / 2), col, (a + c) / 2, (b + d) / 2, Y, cols, lvs, ew, r1());
      }
      for (let n = 0, m = 1 + Math.floor(rng() * 3); n < m && area > 250; n++) {
        const p = spot(3, 2, 2.2); if (!p) continue;
        take(p[0], p[1], 3, 2, T.CONCRETE_B); const [a, b, c, d] = rect(p[0], p[1], 3, 2); P.pallets(acc(a, b), col, (a + c) / 2, (b + d) / 2, Y, rng(), false);
      }
      for (let n = 0; n < 2 && rng() < 0.45; n++) {
        const ew = rng() < 0.5, p = spot(ew ? 2 : 3, ew ? 3 : 2, 2.2); if (!p) continue;
        take(p[0], p[1], ew ? 2 : 3, ew ? 3 : 2, T.CONCRETE_B); const [a, b, c, d] = rect(p[0], p[1], ew ? 2 : 3, ew ? 3 : 2); P.forklift(acc(a, b), col, (a + c) / 2, (b + d) / 2, Y, ew);
      }
      if (area > 500 && rng() < 0.4) {
        const ew = rng() < 0.5, len = 10 + Math.floor(rng() * 8) * 2, w = ew ? 2 : len / 2, h = ew ? len / 2 : 2, p = spot(w, h, 0, 3.0);
        if (p) { take(p[0], p[1], w, h, T.CONCRETE_B); const [a, b, c, d] = rect(p[0], p[1], w, h); P.pipeRack(acc((a + c) / 2, (b + d) / 2), col, (a + c) / 2, (b + d) / 2, Y, len - 1, ew); }
      }
      if (area > 700 && rng() < 0.14) {
        const p = spot(5, 5, 2.5); if (p) { take(p[0], p[1], 5, 5, T.CONCRETE_B); const [a, b, c, d] = rect(p[0], p[1], 5, 5); P.tank(acc(a, b), col, (a + c) / 2, (b + d) / 2, Y, rng()); }
      }
    }
  }

  function parking(ew, n, fill) {
    const w = ew ? 3 : Math.ceil(n * 2.5 / CS), h = ew ? Math.ceil(n * 2.5 / CS) : 3, p = spot(w, h, 0, 3.0);
    if (!p) return;
    take(p[0], p[1], w, h, T.ASPHALT);
    const [a, b, c, d] = rect(p[0], p[1], w, h);
    const sx = ew ? a + (c - a - 5.5) / 2 : a + (c - a - n * 2.5) / 2, sz = ew ? b + (d - b - n * 2.5) / 2 : b + (d - b - 5.5) / 2;
    P.parkingRow(acc(a, b), col, { push: (m) => mark(m[0], m[1], m[2], m[3]) }, sx, sz, Y, n, ew, r1(), fill);
  }
  function truckBay(ind) {
    const ew = rng() < 0.5, w = ew ? 8 : 3, h = ew ? 3 : 8, p = spot(w, h, 0, 3.0);
    if (!p) return;
    take(p[0], p[1], w, h, T.ASPHALT);
    const [a, b, c, d] = rect(p[0], p[1], w, h), cx = (a + c) / 2, cz = (b + d) / 2;
    if (ew) { mark(a + 0.5, b + 0.3, c - 0.5, b + 0.45, 0xf2c230); mark(a + 0.5, d - 0.45, c - 0.5, d - 0.3, 0xf2c230); } else { mark(a + 0.3, b + 0.5, a + 0.45, d - 0.5, 0xf2c230); mark(c - 0.45, b + 0.5, c - 0.3, d - 0.5, 0xf2c230); }
    if (rng() < (ind ? 0.75 : 0.6)) P.truck(acc(cx, cz), col, cx, cz, Y, ew, rng());
  }

  // -------------------------------------------------------------- base ground cover
  const sty = grp === 'res' ? pickW(rng, th.res) : grp === 'com' ? pickW(rng, th.com) : grp === 'cbd' ? pickW(rng, { plaza: th.com.plaza + 0.2, green: th.com.green + 0.15 }) : 'yard';
  const apron = grp === 'cbd' ? 4.3 : grp === 'ind' ? 3.2 : 4.2;
  const bedKind = rng() < 0.5 ? T.FLOWER_A : T.FLOWER_B, sp = 3 + Math.floor(rng() * 2);
  const ox = rng() * 8, oz = rng() * 8;
  if (!house) {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * nx + i; if (lotOf[c] !== lot.id || occ[c] || gt[c]) continue;
      const d = dist[c], x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS;
      let t;
      if (grp === 'ind') t = d < apron ? T.LAWN_A : (d > 40 ? T.CONCRETE_B : T.CONCRETE);
      else if (d < apron) t = grp === 'cbd' ? T.PAVE_A : (grp === 'com' && ((Math.floor((x + ox) / 6) + Math.floor((z + oz) / 6)) & 1)) ? T.PAVE_B : T.PAVE_A;
      else if (sty === 'lawn') t = d < apron + 2.2 && area > 500 ? T.SHRUB : ((Math.floor((x + ox) / 4) & 1) ? T.LAWN_B : T.LAWN_A);
      else if (sty === 'grove') t = T.LAWN_B;
      else if (sty === 'beds') { const n = ((Math.floor((z + oz) / 2) % 6) + 6) % 6; t = n === 5 && sp > 3 ? bedKind : (n & 1 ? T.LAWN_B : T.LAWN_A); }
      else if (sty === 'green') t = (Math.floor((x + ox) / 4) & 1) ? T.LAWN_B : T.LAWN_A;
      else if (sty === 'seat') t = ((Math.floor((x + ox) / 6) + Math.floor((z + oz) / 6)) & 1) ? T.PAVE_B : T.PAVE_A;
      else /* plaza */ t = d < apron + 2 ? T.PAVE_C : (((Math.floor((x + ox) / (grp === 'cbd' ? 4 : 6)) + Math.floor((z + oz) / (grp === 'cbd' ? 4 : 6))) & 1) ? T.PAVE_B : T.PAVE_A);
      gt[c] = t; lv[c] = lvl;
    }
  }

  // small flower beds (3 x 3 cells, rim + centre) in lawns
  if (!house && (sty === 'lawn' || sty === 'grove' || sty === 'green') && area > 450) {
    for (let n = 0, m = Math.min(4, Math.floor(area / 900) + 1); n < m; n++) {
      const sz = rng() < 0.5 ? 2 : 3, p = spot(sz, sz, 5.0);
      if (!p) continue;
      for (let jj = 0; jj < sz; jj++) for (let ii = 0; ii < sz; ii++) { const c = (p[1] + jj) * nx + p[0] + ii; taken[c] = 1; gt[c] = (ii + jj) & 1 ? T.FLOWER_B : T.FLOWER_A; lv[c] = lvl; }
    }
  }
  const clusters = [];
  for (let n = 0, m = Math.floor(area / 1100); n < m; n++) { const p = spot(1, 1, 5.0, 0, 8); if (p) clusters.push([x0 + (p[0] + 0.5) * CS, z0 + (p[1] + 0.5) * CS]); }

  // a straight footpath through big open lots
  if (!house && area > 1300) {
    let a0 = 1e9, a1 = -1, b0 = 1e9, b1 = -1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (lotOf[j * nx + i] === lot.id && !occ[j * nx + i]) { if (i < a0) a0 = i; if (i > a1) a1 = i; if (j < b0) b0 = j; if (j > b1) b1 = j; }
    const alongX = a1 - a0 >= b1 - b0, mid = alongX ? Math.floor((b0 + b1) / 2) : Math.floor((a0 + a1) / 2);
    for (let t = alongX ? a0 : b0; t <= (alongX ? a1 : b1); t++) {
      const c = alongX ? mid * nx + t : t * nx + mid;
      if (lotOf[c] === lot.id && !occ[c] && !taken[c] && gt[c] >= T.LAWN_A && gt[c] <= T.FLOWER_B) { gt[c] = T.PAVE_A; taken[c] = 1; }
    }
    for (let t = (alongX ? a0 : b0) + 3; t <= (alongX ? a1 : b1) - 1; t += 6) {   // path lamps
      const c = alongX ? (mid + 1) * nx + t : t * nx + mid + 1;
      if (lotOf[c] === lot.id && !occ[c] && !taken[c] && gt[c] >= T.LAWN_A && gt[c] <= T.FLOWER_B && S.lamps < S.maxLamps) {
        const x = x0 + ((alongX ? t : mid + 1) + 0.5) * CS, z = z0 + ((alongX ? mid + 1 : t) + 0.5) * CS;
        P.lamp(acc(x, z), col, x, z, Y); S.pool(x, z, Y + 0.07); S.lamps++; taken[c] = 1;
      }
    }
  }

  // -------------------------------------------------------------- trees, lamps, benches
  const treeOK = (c) => !occ[c] && !taken[c] && lotOf[c] === lot.id && (house ? true : (gt[c] >= T.LAWN_A && gt[c] <= T.PAVE_C));
  const species = () => { const w = th.trees; let s = 0; for (let k = 0; k < w.length; k++) s += w[k]; let r = rng() * s; for (let k = 0; k < w.length; k++) { r -= w[k]; if (r <= 0) return k; } return 0; };
  const gridTree = sty === 'plaza' && (grp === 'cbd' || grp === 'com') || sty === 'seat';
  let pT = (sty === 'grove' ? 0.24 : sty === 'beds' ? 0.08 : 0.13) * th.treeK * (grp === 'ind' ? 0.6 : 1);
  if (house) pT = 0.1 * th.treeK;
  const step = gridTree ? 4 : clusters.length ? 2 : 3, oi = Math.floor(rng() * step), oj = Math.floor(rng() * step);
  for (let j = j0 + oj; j <= j1; j += step) for (let i = i0 + oi; i <= i1; i += step) {
    const c = j * nx + i; if (!treeOK(c)) continue;
    const d = dist[c]; if (d < (gridTree ? 2.6 : 3.4)) continue;
    if (S.trees >= S.maxTrees) break;
    let pp = pT;
    if (clusters.length) { pp = pT * 0.35; for (const q of clusters) if ((q[0] - (x0 + (i + 0.5) * CS)) ** 2 + (q[1] - (z0 + (j + 0.5) * CS)) ** 2 < 100) { pp = 0.75; break; } }
    if (gridTree ? rng() > 0.45 : rng() > pp) continue;
    const jx = gridTree ? 0 : (rng() - 0.5) * 2.0, jz = gridTree ? 0 : (rng() - 0.5) * 2.0;
    const x = x0 + (i + 0.5) * CS + jx, z = z0 + (j + 0.5) * CS + jz;
    P.tree(acc(x, z), col, x, z, Y, grp === 'ind' && rng() < 0.4 ? 4 : species(), (grp === 'cbd' ? 1.0 : 0.82) + rng() * 0.4, rng());
    S.trees++; taken[c] = 1;
    if (gridTree && !house) for (const c2 of [c, c + 1, c + nx, c + nx + 1]) if (!occ[c2] && !taken[c2] && gt[c2] >= T.PAVE_A && gt[c2] <= T.PAVE_C && lotOf[c2] === lot.id) { gt[c2] = T.LAWN_A; lv[c2] = lvl; }
  }
  if (grp !== 'ind' && !house) {
    // lamps along the apron edge + benches against walls
    let nl = 0, nb = 0;
    const wantB = rng() < th.k.bench ? 1 + (area > 600 ? 1 : 0) : 0;
    for (let t = 0; t < 40 && (nl < 3 || nb < wantB); t++) {
      const i = i0 + Math.floor(rng() * (i1 - i0 + 1)), j = j0 + Math.floor(rng() * (j1 - j0 + 1)), c = j * nx + i;
      if (!treeOK(c) || dist[c] > 3.1) continue;
      const x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS;
      if (nb < wantB && (t & 1)) { const ew = !!(occ[c - 1] || occ[c + 1]); P.bench(acc(x, z), col, x, z, Y, ew); nb++; taken[c] = 1; }
      else if (nl < 3 && S.lamps < S.maxLamps) { P.lamp(acc(x, z), col, x, z, Y); S.pool(x, z, Y + 0.07); nl++; S.lamps++; taken[c] = 1; }
    }
  }
}

export { themeOf };
