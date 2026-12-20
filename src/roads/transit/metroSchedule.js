// =====================================================================
//  Unified deterministic Metro (M1) schedule & kinematics across all
//  underground stations. Pure math, zero per-frame allocations.
//  All M1 stations lie along z = 0 (x = -240 .. 1680); Track 0 (dir +1,
//  eastbound) sits at z = -6.4, Track 1 (dir -1, westbound) at z = +6.4,
//  island platform in the middle (z = -5 .. +5, y = -12).
// =====================================================================
import { metroFrame } from '../../hollow/samples/metroStationInfo.js';

export const METRO_YT = -12.9;     // track bed y
export const METRO_YP = -12.0;     // island platform top y
export const METRO_VMAX = 18.0;    // m/s (~65 km/h)
export const METRO_ACC = 1.1;      // m/s^2
export const METRO_DWELL = 18.0;   // seconds stopped at station
export const METRO_TURN_EXT = 85;  // reversing siding beyond terminal station (m)

/** Door opening curve during a dwell segment: 0 = closed, 1 = fully open. */
export function dwellDoorState(tau, T) {
  const openStart = 0.9, openEnd = 2.5;
  const closeStart = Math.max(openEnd + 1.0, T - 2.4);
  const closeEnd = Math.max(closeStart + 0.5, T - 0.8);
  const warnStart = Math.max(openEnd, closeStart - 1.5);
  let open = 0;
  if (tau <= openStart || tau >= closeEnd) open = 0;
  else if (tau < openEnd) {
    const u = (tau - openStart) / (openEnd - openStart);
    open = u * u * (3 - 2 * u);
  } else if (tau <= closeStart) open = 1;
  else {
    const u = 1 - (tau - closeStart) / (closeEnd - closeStart);
    open = u * u * (3 - 2 * u);
  }
  return {
    doorOpen: open,
    doorClosing: tau >= warnStart && tau < closeEnd,
    canBoard: open >= 0.45,
  };
}

function buildLinearProfile(D, vmax, a) {
  const da = (vmax * vmax) / (2 * a);
  let vp, ta, tc;
  if (D >= 2 * da) {
    vp = vmax; ta = vmax / a; tc = (D - 2 * da) / vmax;
  } else {
    vp = Math.sqrt(a * D); ta = vp / a; tc = 0;
  }
  return { D, vp, ta, tc, T: 2 * ta + tc };
}

function evalRun(g, tau, a) {
  let d, v;
  if (tau < g.ta) {
    d = 0.5 * a * tau * tau; v = a * tau;
  } else if (tau < g.ta + g.tc) {
    d = 0.5 * a * g.ta * g.ta + g.vp * (tau - g.ta); v = g.vp;
  } else {
    const u = Math.max(0, g.T - tau);
    d = g.D - 0.5 * a * u * u; v = a * u;
  }
  return { d, v };
}

/**
 * Create the deterministic global schedule for all underground metro lines (M1).
 * Returns { lines: [...], trains: [...], stationsById: Map }
 */
export function createMetroSchedule(plan) {
  const tr = plan.transit;
  if (!tr || !tr.lines) return { lines: [], trains: [], stationsById: new Map() };
  const stById = new Map((tr.stations || []).map((s) => [s.id, s]));
  const linesOut = [];
  const trainsOut = [];

  for (const line of tr.lines) {
    if (line.mode !== 'metro') continue;
    const sts = (line.stationIds || []).map((id) => stById.get(id)).filter(Boolean);
    if (sts.length < 2) continue;

    // Determine primary axis and station coordinates along the line
    const f0 = metroFrame(plan, sts[0]);
    const axis = f0.axis; // 'x' for M1
    const cv = axis === 'x' ? f0.cz : f0.cx;
    const stops = sts.map((st) => {
      const f = metroFrame(plan, st);
      return { st, u: axis === 'x' ? f.cx : f.cz, v: axis === 'x' ? f.cz : f.cx, frame: f };
    }).sort((a, b) => a.u - b.u);

    // Build ping-pong cycle:
    //  Forward (dir +1, track v = -6.4): stops[0] -> stops[n-1]
    //  Turnaround siding at stops[n-1] (+METRO_TURN_EXT)
    //  Reverse (dir -1, track v = +6.4): stops[n-1] -> stops[0]
    //  Turnaround siding at stops[0] (-METRO_TURN_EXT)
    const segs = [];
    let t = 0;
    const n = stops.length;

    const addDwell = (si, dir, nextSi) => {
      segs.push({
        kind: 'dwell', t0: t, T: METRO_DWELL,
        u0: stops[si].u, u1: stops[si].u, dir,
        stIdx: si, nextStIdx: nextSi,
        trackV: dir > 0 ? -6.4 : 6.4,
      });
      t += METRO_DWELL;
    };
    const addRun = (u0, u1, dir, fromSi, toSi, turnaround = false) => {
      const D = Math.abs(u1 - u0);
      const prof = buildLinearProfile(D, turnaround ? 12 : METRO_VMAX, METRO_ACC);
      segs.push({
        kind: turnaround ? 'turn' : 'run', t0: t, T: prof.T,
        u0, u1, dir, moveSign: Math.sign(u1 - u0) || 1,
        D: prof.D, vp: prof.vp, ta: prof.ta, tc: prof.tc,
        stIdx: fromSi, nextStIdx: toSi,
        trackV: dir > 0 ? -6.4 : 6.4,
      });
      t += prof.T;
    };

    // Outbound: 0 -> n-1 (dir +1, track v = -6.4)
    for (let i = 0; i < n; i++) {
      const next = i < n - 1 ? i + 1 : i;
      addDwell(i, 1, next);
      if (i < n - 1) addRun(stops[i].u, stops[i + 1].u, 1, i, i + 1, false);
    }
    // Terminal turnaround at east end: pull into siding, switch track, pull back in
    addRun(stops[n - 1].u, stops[n - 1].u + METRO_TURN_EXT, 1, n - 1, n - 1, true);
    addRun(stops[n - 1].u + METRO_TURN_EXT, stops[n - 1].u, -1, n - 1, n - 2, true);

    // Return: n-1 -> 0 (dir -1, track v = +6.4)
    for (let i = n - 1; i >= 0; i--) {
      const next = i > 0 ? i - 1 : 0;
      addDwell(i, -1, next);
      if (i > 0) addRun(stops[i].u, stops[i - 1].u, -1, i, i - 1, false);
    }
    // Terminal turnaround at west end
    addRun(stops[0].u, stops[0].u - METRO_TURN_EXT, -1, 0, 0, true);
    addRun(stops[0].u - METRO_TURN_EXT, stops[0].u, 1, 0, 1, true);

    const total = t;
    const lineRec = { line, axis, cv, stops, segs, total };
    linesOut.push(lineRec);

    // 10 evenly spaced trains -> ~65 s headway per direction (~32 s between trains at island platform)
    const count = 10;
    for (let k = 0; k < count; k++) {
      trainsOut.push({
        id: `${line.id}#${k}`,
        mode: 'metro',
        line,
        lineRec,
        phase: (total * k) / count + 12,
        cars: 3,
        detailed: false,
      });
    }
  }

  const primary = linesOut[0] || null;
  const flatStations = primary ? primary.stops.map((s) => ({ ...s.st, u: s.u, cz: s.v, frame: s.frame })) : [];
  const byId = new Map(flatStations.map((s) => [s.id, s]));

  return {
    lines: linesOut,
    trains: trainsOut,
    stationsById: stById,
    line: primary ? primary.line : null,
    stations: flatStations,
    byId,
    cycleDuration: primary ? primary.total : 0,
  };
}

/**
 * Evaluate a metro train at simTime into `out` (zero allocations).
 */
export function evalMetroTrain(train, simTime, out) {
  const { lineRec, phase } = train;
  const { axis, cv, stops, segs, total } = lineRec;
  const tt = (((simTime + phase) % total) + total) % total;

  // Binary search segment
  let lo = 0, hi = segs.length - 1, g = segs[0];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid];
    if (tt < s.t0) hi = mid - 1;
    else if (tt > s.t0 + s.T) lo = mid + 1;
    else { g = s; break; }
  }

  const tau = Math.max(0, Math.min(g.T, tt - g.t0));
  let u = g.u0, vel = 0, doorOpen = 0, doorClosing = false, canBoard = false;
  let timeToDepart = 0, timeToArrive = 0;

  if (g.kind === 'dwell') {
    u = g.u0;
    vel = 0;
    const ds = dwellDoorState(tau, g.T);
    doorOpen = ds.doorOpen;
    doorClosing = ds.doorClosing;
    canBoard = ds.canBoard;
    timeToDepart = g.T - tau;
    timeToArrive = 0;
  } else {
    const r = evalRun(g, tau, METRO_ACC);
    u = g.u0 + g.moveSign * r.d;
    vel = r.v;
    timeToArrive = g.T - tau;
  }

  // World position & tangent
  const dir = g.dir;
  const tv = g.trackV;
  const wx = axis === 'x' ? u : cv - tv;
  const wz = axis === 'x' ? cv + tv : u;
  const tx = axis === 'x' ? dir : 0;
  const tz = axis === 'x' ? 0 : dir;
  // Local +X = travel direction (tx, tz); Local +Z = right-hand normal (-tz, tx) -> points toward island platform!
  const nx = -tz, nz = tx;

  out.x = wx;
  out.y = METRO_YT + 0.3;
  out.z = wz;
  out.u = u;
  out.trackV = tv;
  out.tx = tx;
  out.tz = tz;
  out.nx = nx;
  out.nz = nz;
  out.dh = 0;
  out.dir = dir;
  out.vel = vel;
  out.state = g.kind;
  out.doorOpen = doorOpen;
  out.doorClosing = doorClosing;
  out.canBoard = canBoard;
  out.timeToDepart = timeToDepart;
  out.timeToArrive = timeToArrive;
  out.curStation = stops[g.stIdx].st;
  out.nextStation = stops[g.nextStIdx].st;
  out.terminus = dir > 0 ? stops[stops.length - 1].st : stops[0].st;
  out.curStopIdx = g.stIdx;
  out.nextStopIdx = g.nextStIdx;
  out.stops = stops;
  out.tt = tt;
  out.total = total;
  out.inStation = null;

  // Check if train center is inside any station box (|u - st.u| < 52)
  for (let i = 0; i < stops.length; i++) {
    if (Math.abs(u - stops[i].u) < 52) {
      out.inStation = stops[i].st;
      break;
    }
  }
  return out;
}

/**
 * Find the next arriving or currently docked metro train for a given stationId and direction (+1 or -1).
 * Returns { train, waitSec, docked, doorOpen, canBoard, timeToDepart, terminus, nextStation } or null.
 */
export function nextMetroAt(schedule, stationId, dir, simTime) {
  let best = null;
  let bestWait = Infinity;
  for (const train of schedule.trains) {
    const { segs, stops, total } = train.lineRec;
    const si = stops.findIndex((s) => s.st.id === stationId);
    if (si < 0) continue;
    const seg = segs.find((g) => g.kind === 'dwell' && g.stIdx === si && g.dir === dir);
    if (!seg) continue;
    const tt = (((simTime + train.phase) % total) + total) % total;
    // Currently dwelling at this station?
    if (tt >= seg.t0 && tt <= seg.t0 + seg.T) {
      const tau = tt - seg.t0;
      const ds = dwellDoorState(tau, seg.T);
      return {
        train,
        wait: 0,
        waitSec: 0,
        dist: 0,
        docked: true,
        doorOpen: ds.doorOpen,
        doorClosing: ds.doorClosing,
        canBoard: ds.canBoard,
        timeToDepart: seg.T - tau,
        terminus: dir > 0 ? stops[stops.length - 1].st : stops[0].st,
        nextStation: stops[seg.nextStIdx].st,
      };
    }
    const dt = (seg.t0 - tt + total) % total;
    if (dt < bestWait) {
      bestWait = dt;
      const tmp = {};
      evalMetroTrain(train, simTime, tmp);
      best = {
        train,
        wait: dt,
        waitSec: dt,
        dist: Math.abs(tmp.u - stops[si].u),
        docked: false,
        doorOpen: 0,
        doorClosing: false,
        canBoard: false,
        timeToDepart: 0,
        terminus: dir > 0 ? stops[stops.length - 1].st : stops[0].st,
        nextStation: stops[seg.nextStIdx].st,
      };
    }
  }
  return best;
}
