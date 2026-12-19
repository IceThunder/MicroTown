// =====================================================================
//  interchanges - ramp geometry for the bridge x riverside-boulevard crossings (RFC 0001 B.5, phase P1)
//  Pure geometry, no plan mutation: planInterchange() returns ramps as point lists + the nodes they attach to;
//  riverRoads.js decides the type (A -> B -> ... downgrade on conflict) and emits roads from the winner.
//
//  Local frame at X (bridge centre line x boulevard centre line):
//    u   unit vector of the bridge pointing LANDWARD, n   = right-hand normal of u (sg = +1 right-hand traffic, -1 left-hand = mirror)
//    v   boulevard tangent at X with v . n > 0 ("right of the direction of travel u"), nb = boulevard normal pointing landward
//  Ramps (all one-way, travel direction = a->b), right-hand names from RFC B.5:
//    R1 river side   bridge (heading u)  -> boulevard +v      R2 river side   boulevard +v -> bridge (heading -u)
//    L1 land loop    bridge (heading u)  -> boulevard -v      L2 land loop    boulevard -v -> bridge (heading -u)   (270 deg, R = 50)
//    D1 land diag    approach (heading -u) -> boulevard -v    D2 land diag    boulevard -v -> approach (heading u)  (R = 90)
//  Type A = all six, B = R1 R2 D1 D2 (compact, R = 60), C = A restricted to the ramps that stay inside the world (edge bridges).
//  Ramp surface falls / rises linearly with arclength between the approach deck height and the boulevard (0.06): grade <= 4.5 %.
// =====================================================================
import { DECK_HIGH, MAX_GRADE, GRADE_LEN, hyp, polyCum, polyAt, polyProject, minRadius, polyLength, rectPolyDist } from './roadChain.js';

const G0 = 0.06;
const TAU = Math.PI * 2;

/** approach deck height at distance lam (m) from X along the landward direction u */
export function approachY(lam, uc) {
  if (lam <= uc) return DECK_HIGH;
  return Math.max(G0, DECK_HIGH - MAX_GRADE * (lam - uc));
}

function arcPoints(P0, h0, r, phi, R, stepDeg = 15) {
  const n = Math.max(3, Math.ceil(Math.abs(phi) / (stepDeg * Math.PI / 180)));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const f = phi * k / n, s = Math.sin(f), c = Math.cos(f);
    out.push({ x: P0.x + R * (h0.x * s + r(h0).x * (1 - c)), z: P0.z + R * (h0.z * s + r(h0).z * (1 - c)) });
  }
  return out;
}

/**
 * @param o { X:{x,z}, u:{x,z} landward unit, bl:{poly,cum} boulevard polyline, sBl: arclength of X on bl,
 *            sg:+1|-1, type:'A'|'B'|'C', lanes:1|2, distToRiver(x,z), world:{half}, rects:[{minX..maxZ,id,kind}], lake:{...}|null }
 */
export function planInterchange(o) {
  const { X, u, bl, sg, type, distToRiver } = o;
  const r = (h) => ({ x: -sg * h.z, z: sg * h.x });              // "right" normal (mirrored for left-hand traffic)
  const dot = (a, b) => a.x * b.x + a.z * b.z;
  const neg = (a) => ({ x: -a.x, z: -a.z });
  const rho = r(u);
  // boulevard tangent at X, oriented so that v . rho > 0
  const pj = polyProject(bl.poly, bl.cum, X.x, X.z);
  let v = { x: pj.tx, z: pj.tz };
  if (dot(v, rho) < 0) v = neg(v);
  const vSign = (v.x * pj.tx + v.z * pj.tz) > 0 ? 1 : -1;              // +1: +v runs along increasing bl arclength
  // normal of the boulevard pointing landward (towards the side u points to)
  let nb = { x: -v.z, z: v.x };
  if (dot(nb, u) < 0) nb = neg(nb);
  const sinT = Math.abs(u.x * v.z - u.z * v.x);                       // sin of the crossing angle bridge x boulevard
  const theta = Math.asin(Math.min(1, sinT)) * 180 / Math.PI;
  const uc = 18 / Math.max(0.35, sinT);                                // deck stays at +6.5 until clear of the carriageway
  const ug = uc + GRADE_LEN;                                           // distance from X to where the approach touches the ground
  const at = (lam) => ({ x: X.x + u.x * lam, z: X.z + u.z * lam });
  const turn = (h0, h1) => { const a = Math.atan2(dot(h1, r(h0)), dot(h1, h0)); return a < 0 ? a + TAU : a; };
  const blPt = (mu) => { const q = polyAt(bl.poly, bl.cum, pj.s + vSign * mu); return { x: q.x, z: q.z }; };
  const blAttach = (p) => { const q = polyProject(bl.poly, bl.cum, p.x, p.z); return { on: 'bl', s: q.s, x: q.x, z: q.z }; };

  const ramps = [];
  const addRamp = (name, pts, from, to, y0, y1, extra = {}) => {
    // heights: linear in arclength
    const cum = polyCum(pts), L = cum[cum.length - 1];
    const out = pts.map((p, k) => ({ x: p.x, z: p.z, y: y0 + (y1 - y0) * (L ? cum[k] / L : 0) }));
    ramps.push({ name, pts: out, from, to, len: L, grade: extra.grade ?? Math.abs(y1 - y0) / (L || 1), minR: extra.R ?? minRadius(out, 12), y0, y1, ...extra });
  };

  // ---- generic arc ramp whose start lies on line (O, d) and whose end must lie on line (O, nrm) ----------------------------
  // start on the approach (u line) -> end on the boulevard (nb is its normal)   [L1, D1]
  const arcApproachToBl = (name, h0, h1, R0) => {
    let R = R0, res = null;
    for (; R <= 150; R += 10) {
      const phi = turn(h0, h1);
      const delta = { x: R * (h0.x * Math.sin(phi) + r(h0).x * (1 - Math.cos(phi))), z: R * (h0.z * Math.sin(phi) + r(h0).z * (1 - Math.cos(phi))) };
      const lam = -dot(delta, nb) / dot(u, nb);
      const P0 = at(lam);
      const pts = arcPoints(P0, h0, r, phi, R);
      res = { phi, lam, pts, R };
      if (name[0] === 'L') break;                                   // loops keep R = 50
      let L = 0; for (let k = 1; k < pts.length; k++) L += hyp(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
      if ((approachY(lam, uc) - G0) / L <= MAX_GRADE * 0.96 && lam > 8) break;
    }
    const end = res.pts[res.pts.length - 1];
    addRamp(name, res.pts, { on: 'bridge', lam: res.lam }, blAttach(end), approachY(res.lam, uc), G0, { R: res.R, phi: res.phi * 180 / Math.PI, lam: res.lam });
  };
  // start on the boulevard -> end on the approach [L2, D2]
  const arcBlToApproach = (name, h0, h1, R0) => {
    let R = R0, res = null;
    for (; R <= 150; R += 10) {
      const phi = turn(h0, h1);
      const delta = { x: R * (h0.x * Math.sin(phi) + r(h0).x * (1 - Math.cos(phi))), z: R * (h0.z * Math.sin(phi) + r(h0).z * (1 - Math.cos(phi))) };
      const mu = -dot(delta, rho) / dot(v, rho);
      const P0 = { x: X.x + v.x * mu, z: X.z + v.z * mu };
      const pts = arcPoints(P0, h0, r, phi, R);
      const end = pts[pts.length - 1];
      const lam = (end.x - X.x) * u.x + (end.z - X.z) * u.z;
      res = { phi, lam, pts, R, P0 };
      if (name[0] === 'L') break;
      let L = 0; for (let k = 1; k < pts.length; k++) L += hyp(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z);
      if ((approachY(lam, uc) - G0) / L <= MAX_GRADE * 0.96 && lam > 8) break;
    }
    const sP = blAttach(res.P0);
    res.pts[0] = { x: sP.x, z: sP.z };
    addRamp(name, res.pts, sP, { on: 'bridge', lam: res.lam }, G0, approachY(res.lam, uc), { R: res.R, phi: res.phi * 180 / Math.PI, lam: res.lam });
  };

  // ---- river side ramps (Hermite) --------------------------------------------------------------------------------------
  const bridgeNodeAt = (perp) => {            // point on the bridge centre line (riverward of X) whose distance to the river centre is `perp`
    let lam = 0;
    for (; lam > -140; lam -= 0.5) { const p = at(lam); if (distToRiver(p.x, p.z) <= perp) break; }
    return lam;
  };
  // River-side slip roads R1 / R2 (issue #71). The greenway between the water (46 m) and the boulevard ROW (60 m from the river centre at
  // d = 80) is only 14 m wide, so RFC B.5's "R >= 120 m, parallel" cannot be built: a 90 deg turn needs ~R of lateral room. Instead the ramp
  // leaves the bridge at the river bank (distance STRIP from the river centre, one shared node for R1 and R2), turns onto the boulevard direction
  // with a kink at the nose and runs as an offset curve of the boulevard INSIDE the greenway strip (never over the lanes): flat at deck level
  // until clear of the deck footprint, then down at <= 4.35 %, then a 40 m taper onto the river-side carriageway at ground level.
  // Body radius = boulevard radius (>= 500 m); the nose kink is reported separately.
  const STRIP = 53, RAMP_FLAT_LAT = 21, RAMP_TAPER = 40, RAMP_GRADE = 0.0435;
  const lerpClamp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
  const stripRadius = (pts) => {       // radius of the body (the nose kink and the taper are reported apart)
    const cum = polyCum(pts), L = cum[cum.length - 1];
    const body = pts.filter((_, i) => cum[i] > 30 && cum[i] < L - RAMP_TAPER - 6);
    return body.length > 6 ? minRadius(body, 18) : Infinity;
  };
  const riverRamp = (name, forward) => {
    const lamB = bridgeNodeAt(STRIP);
    const Pb = at(lamB);
    const sP = polyProject(bl.poly, bl.cum, Pb.x, Pb.z).s;
    const dirS = forward ? vSign : -vSign;                 // arclength direction along the boulevard polyline
    const sinB = Math.max(0.35, sinT);
    const mFlat = RAMP_FLAT_LAT / sinB;                    // metres of ramp still inside the deck footprint: held at deck height
    const mDesc = mFlat + (DECK_HIGH - G0) / RAMP_GRADE;
    const total = mDesc + RAMP_TAPER;
    const pts = [{ x: Pb.x, z: Pb.z }];
    const step = 6;
    const dPb = distToRiver(Pb.x, Pb.z);
    for (let m = step; m <= total + 1e-6; m += step) {
      const mm = Math.min(m, total);
      const q = polyAt(bl.poly, bl.cum, sP + dirS * mm);
      let n = { x: -q.tz, z: q.tx };
      if (n.x * nb.x + n.z * nb.z < 0) n = { x: -n.x, z: -n.z };       // landward normal
      const w = Math.max(0, distToRiver(q.x, q.z) - dPb);                // offset of the strip line towards the river
      const k = lerpClamp(1, 0, (mm - mDesc) / RAMP_TAPER);
      const e = k * k * (3 - 2 * k);                                     // smoothstep taper to the centre line
      pts.push({ x: q.x - n.x * w * e, z: q.z - n.z * w * e });
      if (mm >= total) break;
    }
    const prof = { mFlat, mDesc, total };
    const bodyR = stripRadius(pts);                         // before the reversal: the taper is at the end
    const short = polyLength(pts) < total * 0.9;
    if (forward) { const e = blAttach(pts[pts.length - 1]); pts[pts.length - 1] = { x: e.x, z: e.z }; addRamp(name, pts, { on: 'bridge', lam: lamB }, e, DECK_HIGH, G0, { lam: lamB, prof, grade: short ? 1 : RAMP_GRADE, R: bodyR }); }
    else { pts.reverse(); const s0 = blAttach(pts[0]); pts[0] = { x: s0.x, z: s0.z }; addRamp(name, pts, s0, { on: 'bridge', lam: lamB }, G0, DECK_HIGH, { lam: lamB, prof, grade: short ? 1 : RAMP_GRADE, R: bodyR }); }
  };

  const wantLoops = type === 'A' || type === 'C';
  const Rd = type === 'B' ? 60 : 90;
  riverRamp('R1', true);
  riverRamp('R2', false);
  if (type !== 'M') {
    arcApproachToBl('D1', neg(u), neg(v), Rd);
    arcBlToApproach('D2', neg(v), u, Rd);
  }
  if (wantLoops) {
    arcApproachToBl('L1', u, neg(v), 50);
    arcBlToApproach('L2', neg(v), neg(u), 50);
  }

  // ---- validity ---------------------------------------------------------------------------------------------------------
  const conflicts = [];
  const keep = [];
  const rampHalf = (o.lanes === 2 ? 12 : 8) / 2;
  for (const rp of ramps) {
    const why = [];
    let minRiver = Infinity, outside = false;
    for (const p of rp.pts) {
      const dr = distToRiver(p.x, p.z);
      if (dr < minRiver) minRiver = dr;
      if (Math.abs(p.x) > o.world.half + 2 || Math.abs(p.z) > o.world.half + 2) outside = true;
    }
    rp.minRiver = minRiver;
    // ramp points that should be land side of the boulevard centre line (L/D) or river side (R) - catches wrong-handed solutions
    const side = rp.pts.map(p => (p.x - X.x) * nb.x + (p.z - X.z) * nb.z);
    const isLand = rp.name[0] === 'L' || rp.name[0] === 'D';
    if (isLand && Math.min(...side) < -3) why.push('wrongSide');
    if (!isLand && rp.prof) {           // strip slip road: must stay on the river side of the boulevard centre line (distance to the river <= that of its projection + 2 m)
      for (const p of rp.pts) { const q = polyProject(bl.poly, bl.cum, p.x, p.z); if (distToRiver(p.x, p.z) > distToRiver(q.x, q.z) + 2) { why.push('wrongSide'); break; } }
    } else if (!isLand && Math.max(...side) > 12) why.push('wrongSide');
    if (rp.lam !== undefined && isLand && (rp.lam < 8 || rp.lam > 400)) why.push('badLam');
    if (minRiver < 51 && (rp.name[0] === 'L' || rp.name[0] === 'D')) why.push('water');
    if (minRiver < 47) why.push('water');
    if (outside) why.push('outsideWorld');
    if (rp.grade > MAX_GRADE + 1e-6) why.push('grade');
    if (o.lake) for (const p of rp.pts) if (o.lake.norm(p.x, p.z) < 1.06 || o.lake.inPark(p.x, p.z)) { why.push('lake'); break; }
    for (const rc of o.rects) {
      if (rectPolyDist(rc, rp.pts, 40) < rampHalf + 3) { why.push(`${rc.kind}:${rc.lotId ?? rc.id}`); }
    }
    rp.invalid = why;
    if (why.length) conflicts.push(`${rp.name}:${why.join('+')}`);
    else keep.push(rp);
  }
  const finish = (pl) => {                 // re-evaluate after the caller added invalid flags (other interchanges)
    const kp = pl.all.filter(q => !q.invalid.length);
    pl.keep = kp;
    pl.ok = type === 'C' ? kp.length >= 3 && kp.some(q => q.name === 'R1' || q.name === 'R2') : kp.length === pl.all.length;
    pl.ramps = type === 'C' ? kp : pl.all;
    return pl;
  };
  return finish({ type, ramps, all: ramps, conflicts, u, v, nb, X, sinT, theta, uc, ug, vSign, bl, sBl: pj.s, finish });
}
