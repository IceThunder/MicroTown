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
export const NOSE_T = 28;                       // taper link between the main-road node and the ramp end at the outer lane (m)
const LAM_END = 10;                             // the ramp node stays this far inside the approach (m)
const NOSE_A = 15 * Math.PI / 180;              // departure angle of a land side ramp at its ends
export const MAX_LAND_GRADE = 0.06;             // tight sites only: the radius search aims at MAX_GRADE and accepts up to this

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

  const onBl = (p) => polyProject(bl.poly, bl.cum, p.x, p.z, 250) || polyProject(bl.poly, bl.cum, p.x, p.z);
  /** reasons why a ramp {name, pts, grade, prof?} cannot be built here (empty = fine) */
  function conflictsOf(rp) {
    const why = [], isLand = rp.name[0] !== 'R', rampHalf = (o.lanes === 2 ? 12 : 8) / 2;
    let minRiver = Infinity, outside = false, minSide = Infinity;
    for (const p of rp.pts) {
      minRiver = Math.min(minRiver, distToRiver(p.x, p.z));
      minSide = Math.min(minSide, (p.x - X.x) * nb.x + (p.z - X.z) * nb.z);
      if (Math.abs(p.x) > o.world.half + 2 || Math.abs(p.z) > o.world.half + 2) outside = true;
    }
    // L / D stay on the land side of the boulevard centre line, R on the river side (catches wrong-handed solutions)
    if (isLand) { if (!rp.pts.every(p => { const q = onBl(p); return (p.x - q.x) * nb.x + (p.z - q.z) * nb.z > -3; })) why.push('wrongSide'); }
    else for (const p of rp.pts) { const q = onBl(p); if (distToRiver(p.x, p.z) > distToRiver(q.x, q.z) + 2) { why.push('wrongSide'); break; } }
    if (minRiver < (isLand ? 51 : 47)) why.push('water');
    if (outside) why.push('outsideWorld');
    if (rp.grade > (isLand ? MAX_LAND_GRADE : MAX_GRADE) + 1e-6) why.push('grade');
    if (o.lake) for (const p of rp.pts) if (o.lake.norm(p.x, p.z) < 1.06 || o.lake.inPark(p.x, p.z)) { why.push('lake'); break; }
    for (const rc of o.rects) if (rectPolyDist(rc, rp.pts, 40) < rampHalf + 3) why.push(`${rc.kind}:${rc.lotId ?? rc.id}`);
    return why;
  }

  // ---- land side ramps (issue #114) ----------------------------------------------------------------------------------------
  // One circular arc between the OUTER LANES of the two roads. Built like a real slip road: a taper link (NOSE_T m, added by riverRoads.js)
  // leads from / to the main road, the arc leaves at NOSE_A, the first stretch is level with the main road until the ramp is clear of its
  // footprint, and only the free stretch between the two footprints carries the grade. The radius grows until that stretch is long enough.
  const lanes2 = o.lanes === 2, rampW2 = lanes2 ? 6 : 4;
  const wBr = (lanes2 ? 17 : 11) - 1.5, wBl = 15 - 1.5;                // lateral position of the ramp ends (outer lane of bridge / boulevard)
  const zBr = (lanes2 ? 22 : 16) + rampW2 + 0.5, zBl = 15 + rampW2 + 1;  // centre line further out than this = clear of the deck / of the carriageway
  const rot = (h, a) => { const c = Math.cos(a), q = Math.sin(a), k = r(h); return { x: h.x * c + k.x * q, z: h.z * c + k.z * q }; };
  const landRamp = (name, h0, h1, radii) => {
    const fromBridge = name[1] === '1', hb = fromBridge ? h0 : h1, side = dot(hb, u) > 0 ? 1 : -1, kv = dot(fromBridge ? h1 : h0, v) > 0 ? 1 : -1;
    const A = { x: X.x + r(hb).x * wBr, z: X.z + r(hb).z * wBr };
    let best = null;
    for (const R of radii) {
      let mu = 0, P0, P1, hl, g0, phi, lam;
      for (let it = 0; it < 8; it++) {                                 // the boulevard is curved: iterate on its local tangent
        const q = polyAt(bl.poly, bl.cum, pj.s + vSign * mu);
        hl = { x: q.tx * vSign * kv, z: q.tz * vSign * kv };
        g0 = rot(fromBridge ? hb : hl, NOSE_A); const g1 = rot(fromBridge ? hl : hb, -NOSE_A);
        phi = turn(g0, g1);
        const d = { x: R * (g0.x * Math.sin(phi) + r(g0).x * (1 - Math.cos(phi))), z: R * (g0.z * Math.sin(phi) + r(g0).z * (1 - Math.cos(phi))) };
        const nl = r(hl), B = { x: q.x + nl.x * wBl, z: q.z + nl.z * wBl }, sd = fromBridge ? 1 : -1;
        lam = ((B.x - A.x - sd * d.x) * nl.x + (B.z - A.z - sd * d.z) * nl.z) / dot(u, nl);
        const Pb = { x: A.x + u.x * lam, z: A.z + u.z * lam }, Pl = { x: Pb.x + sd * d.x, z: Pb.z + sd * d.z };
        P0 = fromBridge ? Pb : Pl; P1 = fromBridge ? Pl : Pb;
        mu = (polyProject(bl.poly, bl.cum, Pl.x, Pl.z).s - pj.s) * vSign;
      }
      if (phi > Math.PI * 1.8 && name[0] === 'D') continue;            // no room for a right turn between the noses
      const arc = arcPoints(P0, g0, r, phi, R, Math.min(6, 340 / R));
      const lamM = lam + side * (fromBridge ? -NOSE_T : NOSE_T), sM = pj.s + vSign * (mu + kv * (fromBridge ? NOSE_T : -NOSE_T));
      if (sM < 0 || sM > bl.cum[bl.cum.length - 1]) continue;
      const Mb = at(lamM), ql = polyAt(bl.poly, bl.cum, sM), Ml = { x: ql.x, z: ql.z };
      const pts = [fromBridge ? Mb : Ml, ...arc, fromBridge ? Ml : Mb];
      // grade of the free stretch
      const cum = polyCum(arc), n = arc.length;
      let sB = -1, sL = -1, yB = 0;                                    // arclength (from the bridge end) where the ramp is clear of the deck / reaches the boulevard
      for (let k = 0; k < n; k++) {
        const i = fromBridge ? k : n - 1 - k, P = arc[i], sk = fromBridge ? cum[i] : cum[n - 1] - cum[i];
        if (sB < 0 && Math.abs((P.x - X.x) * rho.x + (P.z - X.z) * rho.z) >= zBr) { sB = sk; yB = approachY((P.x - X.x) * u.x + (P.z - X.z) * u.z, uc); }
        if (sB >= 0 && sL < 0 && sk > sB && (polyProject(bl.poly, bl.cum, P.x, P.z, 120)?.d ?? 99) < zBl) sL = sk;
      }
      const grade = sB < 0 || sL < 0 ? 1 : (yB - G0) / (sL - sB);
      const cand = { R, phi, lamM, sM, Ml, Mb, pts, arc, grade };
      cand.why = lamM < 8 || lamM > ug - LAM_END ? ['badLam'] : [];
      if (grade > MAX_LAND_GRADE) cand.why.push('grade');
      if (!cand.why.length) cand.why.push(...conflictsOf({ name, pts, grade }));      // (slow: only for candidates that are otherwise fine)
      const cost = cand.why.length * 100 + Math.max(0, grade - MAX_GRADE) * 100;
      if (!best || cost < best.cost - 1e-9) best = { ...cand, cost };
      if (cost === 0 || (name[0] === 'D' && lamM > ug - LAM_END)) break;
    }
    if (!best) return;
    const e = { on: 'bl', s: best.sM, x: best.Ml.x, z: best.Ml.z }, br = { on: 'bridge', lam: best.lamM }, yb = approachY(best.lamM, uc);
    addRamp(name, best.pts, fromBridge ? br : e, fromBridge ? e : br, fromBridge ? yb : G0, fromBridge ? G0 : yb, { R: best.R, phi: best.phi * 180 / Math.PI, lam: best.lamM, grade: best.grade, arc: best.arc });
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
  const STRIP = 53, RAMP_FLAT_LAT = o.lanes === 2 ? 27 : 21, RAMP_TAPER = 40, RAMP_GRADE = 0.0435;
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
    const step = 6;
    const dPb = distToRiver(Pb.x, Pb.z);
    /** the ramp with `run` metres of level ground between the grade and the taper. The interchange is chosen with run = 0; riverRoads.js then
     *  lengthens the chosen ramps where there is room (extend), so that they are down before they reach the boulevard lanes (issue #114). */
    const build = (run) => {
      const total = mDesc + run + RAMP_TAPER;
      const pts = [{ x: Pb.x, z: Pb.z }];
      for (let m = step; m <= total + 1e-6; m += step) {
        const mm = Math.min(m, total);
        const q = polyAt(bl.poly, bl.cum, sP + dirS * mm);
        let n = { x: -q.tz, z: q.tx };
        if (n.x * nb.x + n.z * nb.z < 0) n = { x: -n.x, z: -n.z };       // landward normal
        // offset of the strip line towards the river: STRIP, or closer to the quay where the boulevard comes near, so the ramp stays off its lanes
        const dq = distToRiver(q.x, q.z), rv = Math.max(48.8, Math.min(dPb, dq - 19.6));
        const w = Math.max(0, dq - dPb + (dPb - rv) * Math.min(1, mm / 36));
        const k = lerpClamp(1, 0, (mm - mDesc - run) / RAMP_TAPER);
        const e = k * k * (3 - 2 * k);                                     // smoothstep taper to the centre line
        pts.push({ x: q.x - n.x * w * e, z: q.z - n.z * w * e });
        if (mm >= total) break;
      }
      const prof = { mFlat, mDesc, total };
      const bodyR = stripRadius(pts);                         // before the reversal: the taper is at the end
      const grade = polyLength(pts) < total * 0.9 ? 1 : RAMP_GRADE;
      if (!forward) pts.reverse();
      const k = forward ? pts.length - 1 : 0, e = blAttach(pts[k]);
      pts[k] = { x: e.x, z: e.z };
      return { pts, e, prof, bodyR, grade };
    };
    const b0 = build(0), br = { on: 'bridge', lam: lamB }, extra = { lam: lamB, prof: b0.prof, grade: b0.grade, R: b0.bodyR };
    extra.extend = (run) => {                               // -> { pts, prof, end } or null where it does not fit
      const b = build(run);
      return conflictsOf({ name, pts: b.pts, grade: b.grade }).length ? null : { pts: b.pts.map(p => ({ ...p, y: 0 })), prof: b.prof, end: b.e };
    };
    if (forward) addRamp(name, b0.pts, br, b0.e, DECK_HIGH, G0, extra); else addRamp(name, b0.pts, b0.e, br, G0, DECK_HIGH, extra);
  };

  const wantLoops = type === 'A' || type === 'C';
  const RD = Array.from({ length: 34 }, (_, k) => Math.round(55 * 1.06 ** k)), RL = [50, 45, 55, 40, 60, 36];   // 55..376 m
  riverRamp('R1', true);
  riverRamp('R2', false);
  if (type !== 'M') {
    landRamp('D1', neg(u), neg(v), RD);
    landRamp('D2', neg(v), u, RD);
  }
  if (wantLoops) {
    landRamp('L1', u, neg(v), RL);
    landRamp('L2', neg(v), neg(u), RL);
  }

  // ---- validity ---------------------------------------------------------------------------------------------------------
  const conflicts = [];
  for (const rp of ramps) {
    rp.minRiver = Infinity;
    for (const p of rp.pts) rp.minRiver = Math.min(rp.minRiver, distToRiver(p.x, p.z));
    rp.invalid = conflictsOf(rp);
    if (rp.name[0] !== 'R' && (rp.lam < 8 || rp.lam > ug - LAM_END)) rp.invalid.push('badLam');
    if (rp.invalid.length) conflicts.push(`${rp.name}:${rp.invalid.join('+')}`);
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
