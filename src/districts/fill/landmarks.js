// Grounds of block-scale public landmarks (issue #36, part 2): schools, city hall, government, police HQ, fire station, hospital, library,
// museum, university, stadium, park house, community hall. The landmark builders draw the pad, buildings, fences, courts and their own trees;
// world.js blocks all of that (scan of the 'landmarks' layer + registry boxes + hollow shells + door lanes), this recipe dresses what is left:
// lawns / plaza paving, hedges, tree rows, three-pole flag plaza, bike parking, benches, lamps, themed per landmark type.
import { CS } from './world.js';
import { T } from './themes.js';
import * as P from './props.js';

export const LEVEL_PUBLIC = 0.23;                 // above the landmark pad (0.14) and its paint (<= 0.2)
const PROF = {
  cityHall: { style: 'plaza', flags: 3, bench: 3, planters: 4, trees: 0.5 },
  government: { style: 'plaza', flags: 3, bench: 3, planters: 4, trees: 0.5 },
  policeHQ: { style: 'lawn', flags: 3, bench: 1, trees: 0.8, hedge: 1 },
  fireStation: { style: 'apron', flags: 1, bench: 0, trees: 0.4 },
  hospital: { style: 'garden', bench: 4, beds: 1, trees: 1, hedge: 1 },
  library: { style: 'garden', bench: 4, planters: 3, trees: 1, bike: 1 },
  museum: { style: 'plaza', flags: 0, bench: 4, planters: 4, trees: 0.6, fountain: 1 },
  stadium: { style: 'plaza', bench: 2, planters: 4, trees: 0.4, bike: 1 },
  university: { style: 'garden', bench: 5, bike: 2, trees: 1, beds: 1 },
  schoolElementary: { style: 'lawn', bench: 2, bike: 2, trees: 1, edge: 1, hedge: 1 },
  schoolJunior: { style: 'lawn', bench: 2, bike: 2, trees: 1, edge: 1, hedge: 1 },
  schoolHigh: { style: 'lawn', bench: 2, bike: 3, trees: 1, edge: 1, hedge: 1 },
  parkHouse: { style: 'garden', bench: 5, play: 1, trees: 1.2, beds: 1 },
  communityHall: { style: 'lawn', bench: 3, bike: 1, play: 0.5, trees: 1, beds: 1 },
};

export function fillPublicLot(bd, lot, th, rng, S) {
  const pf = PROF[lot.use]; if (!pf) return 0;
  const { nx, nz, x0, z0, occ, lotOf, dist, taken, gt, lv } = bd;
  const Y = LEVEL_PUBLIC, LV = 2;
  const i0 = Math.max(0, Math.floor((lot.minX - x0) / CS)), i1 = Math.min(nx - 1, Math.ceil((lot.maxX - x0) / CS) - 1);
  const j0 = Math.max(0, Math.floor((lot.minZ - z0) / CS)), j1 = Math.min(nz - 1, Math.ceil((lot.maxZ - z0) / CS) - 1);
  const mine = (c) => lotOf[c] === lot.id && !occ[c];
  let free = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (mine(j * nx + i)) free++;
  if (free < 12) return 0;
  const col = S.col, acc = (x, z) => S.acc(x, z);
  const fits = (i, j, w, h, minD = 0, wall = 0) => {
    if (i < i0 || j < j0 || i + w - 1 > i1 || j + h - 1 > j1) return false;
    let md = 99;
    for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) {
      const c = jj * nx + ii; if (!mine(c) || taken[c] || gt[c]) return false;
      const d = dist[c]; if (d < minD) return false; if (d < md) md = d;
    }
    return !wall || md <= wall;
  };
  const spot = (w, h, minD = 0, wall = 0, tries = 40) => {
    for (let t = 0; t < tries; t++) {
      const i = i0 + Math.floor(rng() * (i1 - i0 - w + 2)), j = j0 + Math.floor(rng() * (j1 - j0 - h + 2));
      if (fits(i, j, w, h, minD, wall)) return [i, j];
    }
    return null;
  };
  const take = (i, j, w, h, type) => { for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) { const c = jj * nx + ii; taken[c] = 2; if (type) { gt[c] = type; lv[c] = LV; } } };
  const rect = (i, j, w, h) => [x0 + i * CS, z0 + j * CS, x0 + (i + w) * CS, z0 + (j + h) * CS];
  const ox = rng() * 8, oz = rng() * 8, plaza = pf.style === 'plaza', apron = pf.style === 'apron';
  // ---- ground cover on every free cell
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = j * nx + i; if (!mine(c) || gt[c]) continue;
    const d = dist[c], x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS, ck = (Math.floor((x + ox) / 6) + Math.floor((z + oz) / 6)) & 1;
    let t;
    if (apron) t = d < 3.2 ? T.LAWN_A : d < 6 ? T.CONCRETE_B : T.CONCRETE;
    else if (d < 2.6) t = plaza ? T.PAVE_C : T.PAVE_A;
    else if (plaza) t = d < 4.8 ? T.PAVE_C : d > 6.5 && ((Math.floor((x + ox) / 12) + Math.floor((z + oz) / 12)) & 1) ? ((Math.floor((x + ox) / 4) & 1) ? T.LAWN_B : T.LAWN_A) : ck ? T.PAVE_B : T.PAVE_A;
    else if (pf.hedge && d < 4 && free > 500) t = T.SHRUB;
    else if (pf.beds && (((Math.floor((z + oz) / 2) % 7) + 7) % 7) === 6 && d > 5) t = T.FLOWER_A + (Math.floor((x + ox) / 5) & 1);
    else t = (Math.floor((x + ox) / 4) & 1) ? T.LAWN_B : T.LAWN_A;
    gt[c] = t; lv[c] = LV;
  }
  // ---- flag plaza: three poles on a paved strip
  if (pf.flags) {
    const n = pf.flags, w = n === 3 ? 7 : 3, p = spot(w, 3, 2.4);
    if (p) {
      take(p[0], p[1], w, 3, T.PAVE_C);
      const [a, b, c, d] = rect(p[0], p[1], w, 3), cz = (b + d) / 2, ac = acc(a, b);
      for (let k = 0; k < n; k++) P.flagPole(ac, col, (a + c) / 2 + (k - (n - 1) / 2) * 4.2, cz, Y, 10 + (k === 1 ? 1.5 : 0), 0xf4f4ee, k !== 2);
    }
  }
  // ---- museum fountain, playground
  if (pf.fountain) {
    const p = spot(6, 5, 3);
    if (p) {
      take(p[0], p[1], 6, 5, 0);
      const [a, b, c, d] = rect(p[0], p[1], 6, 5);
      for (let jj = 0; jj < 5; jj++) for (let ii = 0; ii < 6; ii++) { const cc = (p[1] + jj) * nx + p[0] + ii; gt[cc] = (ii === 0 || jj === 0 || ii === 5 || jj === 4) ? T.PAVE_B : T.WATER; lv[cc] = LV; }
      P.fountainRing(acc((a + c) / 2, (b + d) / 2), col, a + 2, b + 2, c - 2, d - 2, Y);
    }
  }
  if (pf.play && rng() < Math.min(1, pf.play)) {
    const p = spot(5, 5, 2.5);
    if (p) {
      for (let jj = 0; jj < 5; jj++) for (let ii = 0; ii < 5; ii++) { const c = (p[1] + jj) * nx + p[0] + ii; taken[c] = 2; gt[c] = (ii + jj) & 1 ? T.RUBBER_R : T.RUBBER_G; lv[c] = LV; }
      const [a, b, c, d] = rect(p[0], p[1], 5, 5); P.playground(acc((a + c) / 2, (b + d) / 2), col, (a + c) / 2, (b + d) / 2, Y, rng());
    }
  }
  // ---- bike parking against walls / fences
  for (let n = 0; n < (pf.bike || 0); n++) {
    const ew = rng() < 0.5, w = ew ? 2 : 3, h = ew ? 3 : 2, p = spot(w, h, 0, 3.4);
    if (!p) continue;
    take(p[0], p[1], w, h, T.PAVE_B); const [a, b, c, d] = rect(p[0], p[1], w, h);
    P.bikeShed(acc(a, b), col, (a + c) / 2, (b + d) / 2, Y, ew, rng());
  }
  // ---- planters on plazas
  for (let n = 0; n < (pf.planters || 0); n++) {
    const ew = rng() < 0.5, w = ew ? 1 : 2, h = ew ? 2 : 1, p = spot(w, h, 2.6);
    if (!p) continue;
    take(p[0], p[1], w, h, 0); const [a, b, c, d] = rect(p[0], p[1], w, h);
    P.planter(acc(a, b), col, (a + c) / 2, (b + d) / 2, Y, ew, 3.4);
  }
  // ---- trees: grid on plazas (grass patch under each), rows along walls / fields ("edge"), scattered on lawns
  let trees = 0;
  const species = () => { const w = th.trees; let s = 0; for (const k of w) s += k; let r = rng() * s; for (let k = 0; k < w.length; k++) { r -= w[k]; if (r <= 0) return k; } return 0; };
  const okTree = (c) => mine(c) && !taken[c] && gt[c] >= T.LAWN_A && gt[c] <= T.PAVE_C && gt[c] !== T.SHRUB;
  const step = plaza ? 4 : 3, oi = Math.floor(rng() * step), oj = Math.floor(rng() * step), tk = (pf.trees ?? 1) * th.treeK;
  for (let j = j0 + oj; j <= j1; j += step) for (let i = i0 + oi; i <= i1; i += step) {
    const c = j * nx + i; if (!okTree(c) || S.trees >= S.maxTrees) continue;
    const d = dist[c], edge = d <= 5.2;
    if (d < 3.0) continue;
    const p = plaza ? 0.35 : pf.edge && edge ? 0.7 : edge ? 0.35 : 0.12;
    if (rng() > p * tk) continue;
    const x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS;
    P.tree(acc(x, z), col, x, z, Y, apron && rng() < 0.4 ? 4 : species(), 0.85 + rng() * 0.4, rng());
    S.trees++; trees++; taken[c] = 1;
    if (plaza) for (const c2 of [c, c + 1, c + nx, c + nx + 1]) if (mine(c2) && !taken[c2] && gt[c2] >= T.PAVE_A && gt[c2] <= T.PAVE_C) { gt[c2] = T.LAWN_A; lv[c2] = LV; }
  }
  // ---- benches + lamps next to walls
  let nb = 0, nl = 0; const wantB = pf.bench || 0;
  for (let t = 0; t < 120 && (nl < 3 || nb < wantB); t++) {
    const i = i0 + Math.floor(rng() * (i1 - i0 + 1)), j = j0 + Math.floor(rng() * (j1 - j0 + 1)), c = j * nx + i;
    if (!mine(c) || taken[c] || gt[c] < T.LAWN_A || gt[c] > T.PAVE_C || dist[c] > 3.3 || dist[c] < 1.9) continue;
    const x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS;
    if (nb < wantB && (t & 1)) { P.bench(acc(x, z), col, x, z, Y, !!(occ[c - 1] || occ[c + 1])); nb++; taken[c] = 1; }
    else if (nl < 3 && S.lamps < S.maxLamps) { P.lamp(acc(x, z), col, x, z, Y); S.pool(x, z, Y + 0.07); nl++; S.lamps++; taken[c] = 1; }
  }
  return free;
}
