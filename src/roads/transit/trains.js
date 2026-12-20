// 3-car LRT trains: instanced meshes, per-line timelines with 20 s station dwell, distance culling,
// and zero-allocation state evaluation for the rideable transit system (src/roads/transit/ride.js).
import { GeoBuf } from '../util.js';
import { dwellDoorState } from './metroSchedule.js';

export const CAR_LEN = 13.0, CAR_PITCH = 13.4, CAR_W = 2.65;
const LRT_VMAX = 15.0, LRT_ACC = 0.9, LRT_DWELL = 20.0;

/**
 * Build a closed-cycle timeline through an ordered list of stop records:
 *   stops: [{ s, stIdx, station }]  (strictly increasing s; final wrap returns to stops[0].s + L)
 */
function buildTimeline(stopRecs, L, vmax = LRT_VMAX, a = LRT_ACC, dwell = LRT_DWELL) {
  const segs = [];
  let t = 0;
  const n = stopRecs.length;
  for (let i = 0; i < n; i++) {
    const cur = stopRecs[i];
    const nxt = stopRecs[(i + 1) % n];
    const sNext = i + 1 < n ? nxt.s : nxt.s + L;
    const D = Math.max(0.01, sNext - cur.s);
    segs.push({
      run: false, t0: t, T: dwell, s0: cur.s, D: 0,
      st: cur.station, nextSt: nxt.station, stopIdx: i, nextStopIdx: (i + 1) % n,
    });
    t += dwell;
    const da = (vmax * vmax) / (2 * a);
    let vp, ta, tc;
    if (D >= 2 * da) { vp = vmax; ta = vmax / a; tc = (D - 2 * da) / vmax; }
    else { vp = Math.sqrt(a * D); ta = vp / a; tc = 0; }
    const T = 2 * ta + tc;
    segs.push({
      run: true, t0: t, T, s0: cur.s, D, vp, ta, tc,
      st: cur.station, nextSt: nxt.station, stopIdx: i, nextStopIdx: (i + 1) % n,
    });
    t += T;
  }
  const total = t;

  function findSeg(tt) {
    let lo = 0, hi = segs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const g = segs[mid];
      if (tt < g.t0) hi = mid - 1;
      else if (tt > g.t0 + g.T) lo = mid + 1;
      else return g;
    }
    return segs[0];
  }

  return {
    total,
    segs,
    stops: stopRecs,
    L,
    pos(tt) {
      tt = ((tt % total) + total) % total;
      const g = findSeg(tt);
      if (!g.run) return g.s0;
      const tau = tt - g.t0;
      if (tau < g.ta) return g.s0 + 0.5 * a * tau * tau;
      if (tau < g.ta + g.tc) return g.s0 + 0.5 * a * g.ta * g.ta + g.vp * (tau - g.ta);
      const u = Math.max(0, g.T - tau);
      return g.s0 + g.D - 0.5 * a * u * u;
    },
    eval(tt, out) {
      tt = ((tt % total) + total) % total;
      const g = findSeg(tt);
      const tau = Math.max(0, Math.min(g.T, tt - g.t0));
      let s = g.s0, vel = 0, doorOpen = 0, doorClosing = false, canBoard = false;
      let timeToDepart = 0, timeToArrive = 0;
      if (!g.run) {
        s = g.s0;
        vel = 0;
        const ds = dwellDoorState(tau, g.T);
        doorOpen = ds.doorOpen;
        doorClosing = ds.doorClosing;
        canBoard = ds.canBoard;
        timeToDepart = g.T - tau;
      } else {
        if (tau < g.ta) { s = g.s0 + 0.5 * a * tau * tau; vel = a * tau; }
        else if (tau < g.ta + g.tc) { s = g.s0 + 0.5 * a * g.ta * g.ta + g.vp * (tau - g.ta); vel = g.vp; }
        else { const u = Math.max(0, g.T - tau); s = g.s0 + g.D - 0.5 * a * u * u; vel = a * u; }
        timeToArrive = g.T - tau;
      }
      out.s = ((s % L) + L) % L;
      out.vel = vel;
      out.state = g.run ? 'run' : 'dwell';
      out.doorOpen = doorOpen;
      out.doorClosing = doorClosing;
      out.canBoard = canBoard;
      out.timeToDepart = timeToDepart;
      out.timeToArrive = timeToArrive;
      out.curStation = g.st;
      out.nextStation = g.nextSt;
      out.curStopIdx = g.stopIdx;
      out.nextStopIdx = g.nextStopIdx;
      out.tt = tt;
      out.total = total;
      return out;
    },
  };
}

export function buildCarGeo() {
  const body = new GeoBuf(), glass = new GeoBuf(), stripe = new GeoBuf(), dark = new GeoBuf();
  const hl = CAR_LEN / 2, hw = CAR_W / 2;
  body.rgb(0.9, 0.91, 0.92); body.box(-hl, hl, 0.9, 3.3, -hw, hw);
  body.rgb(0.8, 0.82, 0.84); body.box(-hl + 0.3, hl - 0.3, 3.3, 3.42, -hw + 0.3, hw - 0.3);
  stripe.rgb(1, 1, 1); stripe.box(-hl - 0.02, hl + 0.02, 0.35, 0.95, -hw - 0.02, hw + 0.02);
  stripe.box(-hl - 0.02, hl + 0.02, 3.0, 3.3, -hw - 0.02, hw + 0.02);
  dark.rgb(0.16, 0.17, 0.19);
  for (const bx of [-4.2, 4.2]) dark.box(bx - 1.2, bx + 1.2, 0.0, 0.4, -hw + 0.3, hw - 0.3);
  dark.box(-1.2, 1.2, 3.42, 3.95, -0.7, 0.7); dark.box(-0.1, 0.1, 3.42, 4.1, -0.4, 0.4);
  for (const sg of [-1, 1]) {
    const za = sg > 0 ? hw : -hw - 0.03, zb = sg > 0 ? hw + 0.03 : -hw;
    glass.rgb(1, 1, 1);
    for (const wx of [-4.6, -1.5, 1.5, 4.6]) glass.box(wx - 1.0, wx + 1.0, 1.4, 2.8, za, zb);
    dark.rgb(0.45, 0.47, 0.5);
    for (const dx of [-3.0, 3.0]) dark.box(dx - 0.6, dx + 0.6, 0.95, 2.9, za, zb);
    const a = sg > 0 ? hl : -hl - 0.03, b = sg > 0 ? hl + 0.03 : -hl;
    glass.box(a, b, 1.3, 2.9, -1.0, 1.0);
    glass.box(a, b, 0.75, 1.0, -1.0, -0.7); glass.box(a, b, 0.75, 1.0, 0.7, 1.0);
  }
  return { body, glass, stripe, dark };
}

/**
 * Create deterministic LRT trains for a line.
 * - Loop lines (L1, L2): trains run in both dir +1 and dir -1 on opposite tracks.
 * - Non-loop lines (L3, L4, L5): path P is a folded round-trip (0..L/2 outbound, L/2..L return),
 *   so dir +1 trains naturally serve BOTH tracks and stop at every station in both directions!
 */
export function createTrains(ctx, P, line, count, stations = null) {
  const L = P.L;
  const stList = stations || (line.stationIds || []).map((id) => ctx.plan?.transit?.stations?.find((s) => s.id === id)).filter(Boolean);
  const rawStops = P.stIdx.map((idx, k) => ({ s: idx * P.ds, stIdx: idx, station: stList[k] || null }))
    .sort((a, b) => a.s - b.s);

  const trains = [];
  if (line.loop) {
    const stopsF = rawStops.length ? rawStops : [{ s: 0, stIdx: 0, station: null }];
    const stopsR = stopsF.map((r) => ({ s: (L - r.s) % L, stIdx: r.stIdx, station: r.station }))
      .sort((a, b) => a.s - b.s);
    const tlF = buildTimeline(stopsF, L);
    const tlR = buildTimeline(stopsR, L);
    // ~55-70 s headway per direction
    const perDir = count ? Math.max(1, Math.ceil(count / 2)) : Math.max(3, Math.round(tlF.total / 68));
    for (let k = 0; k < perDir; k++) {
      trains.push({
        id: `${line.id}:F${k}`, mode: 'lrt', dir: 1, tl: tlF, P,
        phase: (tlF.total * k) / perDir + 7 * line.idx,
        cars: 3, line, detailed: false,
      });
      trains.push({
        id: `${line.id}:R${k}`, mode: 'lrt', dir: -1, tl: tlR, P,
        phase: (tlR.total * (k + 0.5)) / perDir + 13 * line.idx,
        cars: 3, line, detailed: false,
      });
    }
  } else {
    // Non-loop line: outbound stops along 0..L/2 + mirrored return stops along L/2..L
    const fullStops = [];
    for (let i = 0; i < rawStops.length; i++) fullStops.push(rawStops[i]);
    for (let i = rawStops.length - 2; i >= 1; i--) {
      const r = rawStops[i];
      fullStops.push({ s: L - r.s, stIdx: r.stIdx, station: r.station });
    }
    fullStops.sort((a, b) => a.s - b.s);
    const tl = buildTimeline(fullStops.length ? fullStops : [{ s: 0, stIdx: 0, station: null }], L);
    const totalTrains = count || Math.max(6, Math.round(tl.total / 72));
    for (let k = 0; k < totalTrains; k++) {
      trains.push({
        id: `${line.id}:B${k}`, mode: 'lrt', dir: 1, tl, P,
        phase: (tl.total * k) / totalTrains + 9 * line.idx,
        cars: 3, line, detailed: false,
      });
    }
  }
  return trains;
}

/**
 * Evaluate an LRT train at simTime into `out` (zero allocations).
 */
export function evalLrtTrain(t, simTime, out) {
  const P = t.P;
  t.tl.eval(simTime + t.phase, out);
  const sc0 = t.dir > 0 ? out.s : (P.L - out.s) % P.L;
  const p = P.at(sc0);
  const side = t.dir > 0 ? 1.9 : -1.9;
  const nx0 = -p.tz, nz0 = p.tx;
  // Travel direction & right-hand normal (always points toward the adjacent side platform!)
  const tx = t.dir > 0 ? p.tx : -p.tx;
  const tz = t.dir > 0 ? p.tz : -p.tz;
  const nx = -tz, nz = tx;

  out.sc0 = sc0;
  out.x = p.x + nx0 * side;
  out.y = p.h + 0.45;
  out.deckY = p.h;
  out.z = p.z + nz0 * side;
  out.tx = tx;
  out.tz = tz;
  out.nx = nx;
  out.nz = nz;
  out.dh = p.dh * (t.dir > 0 ? 1 : -1);
  out.dir = t.dir;
  out.stops = t.tl.stops;
  // Terminus label for non-loop lines (or next major station for loop lines)
  if (!t.line.loop) {
    const half = P.L * 0.5;
    const raw = t.tl.stops;
    out.terminus = out.s < half - 5 ? raw[Math.floor(raw.length / 2)]?.station || out.nextStation : raw[0]?.station || out.nextStation;
  } else {
    out.terminus = out.nextStation;
  }
  return out;
}

export function trainSystem(ctx, trainList) {
  const { THREE } = ctx;
  const total = trainList.reduce((s, t) => s + t.cars, 0);
  const geo = buildCarGeo();
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x1a2a3a, roughness: 0.15, metalness: 0.4, emissive: 0xffe8b0, emissiveIntensity: 0 });
  const mats = {
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5 }),
    glass: glassMat,
    stripe: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.3 }),
  };
  const meshes = {};
  for (const k of Object.keys(geo)) {
    const m = new THREE.InstancedMesh(geo[k].geometry(), mats[k], Math.max(1, total));
    m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0;
    meshes[k] = m;
  }
  const list = Object.values(meshes), stripeM = meshes.stripe;
  const m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), qz = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  for (const t of trainList) t.col = new THREE.Color(t.line.color);
  const update = (elapsed) => {
    const simTime = elapsed + (ctx.transitTimeOffset || 0);
    const cam = ctx.camera.position, far = 1200 * (ctx.lod?.scale ?? 1);
    let n = 0;
    for (const t of trainList) {
      if (t.detailed) continue; // rendered as hollow walk-in 3-car cabin by ride.js
      const P = t.P, s = t.tl.pos(simTime + t.phase), sc0 = t.dir > 0 ? s : P.L - s;
      const head = P.at(sc0);
      if (Math.hypot(head.x - cam.x, head.z - cam.z) > far + 40) continue;
      const side = t.dir > 0 ? 1.9 : -1.9;
      for (let k = 0; k < t.cars; k++) {
        const off = (k - (t.cars - 1) / 2) * CAR_PITCH * t.dir;
        const p = P.at(sc0 + off);
        const nx = -p.tz, nz = p.tx;
        pv.set(p.x + nx * side, p.h + 0.45, p.z + nz * side);
        const fw = t.dir > 0 ? 0 : Math.PI;
        qy.setFromAxisAngle(Y, Math.atan2(-p.tz, p.tx) + fw);
        qz.setFromAxisAngle(Z, Math.atan(p.dh) * (t.dir > 0 ? 1 : -1));
        q.copy(qy).multiply(qz);
        m4.compose(pv, q, sc);
        for (const m of list) m.setMatrixAt(n, m4);
        stripeM.setColorAt(n, t.col);
        n++;
      }
    }
    for (const m of list) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
    if (stripeM.instanceColor) stripeM.instanceColor.needsUpdate = true;
  };
  return { meshes: list, glassMat, update };
}

