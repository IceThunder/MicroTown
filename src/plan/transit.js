// =====================================================================
//  Urban transit network (pure data, Node-safe). Two phases, called from generatePlan:
//   1. planTransitSites(ctx)  - BEFORE lots: pick one block per station (reusing a surplus 公民館 block when it
//      is next to the anchor), turn it into a block-scale 'transitStation' landmark, rezone the 1-2 blocks beside
//      it to commercial (flag block.stationDir -> the lot loop faces their shop frontage at the station).
//   2. buildTransit(plan, sites) - AFTER lots/doors: lines (dense paths), stations, entrances + station doors.
//  Schema (plan.transit):
//   lines[]    { id, name, mode:'lrt'|'metro', loop, color, path:[{x,z}], stationIds:[] }
//              loop:true -> path is a closed ring WITHOUT repeating the first point (connect last -> first);
//              stationIds are in travel order. LRT = elevated (railDeck) on the arterial/avenue centre line,
//              metro = underground: never draws on the surface and never crosses the river.
//   stations[] { id, name, x, z, mode:'lrt'|'metro'|'interchange', lineIds:[], entrances:[{id,x,z,facing,doorId}], lotId }
//   Extra: station.landmarkId, station.blockId, station.anchor {x,z} (grid intersection on the line).
// =====================================================================
import { hash2 } from '../core/rng.js';
import { N, pick as pickName } from '../core/i18n.js';
import { distToRiver, RIVER } from './cityPlan.js';
import { reserveRect, findFreeRect } from './facilities.js';
import { buildPath, registerLrtLines } from '../roads/transit/path.js';
import { getRoadQuery } from './roadQuery.js';

// ja base name -> [zh, en] (station = base + 站 / Station)
const SITE_NAMES = {
  '北西口': ['北西口', 'Northwest Gate'], '北中央': ['北中央', 'North Central'], '北町': ['北镇', 'Kitamachi'], '北東口': ['北东口', 'Northeast Gate'],
  '東中央': ['东中央', 'East Central'], '南東口': ['南东口', 'Southeast Gate'], '南町': ['南镇', 'Minamimachi'], '南中央': ['南中央', 'South Central'],
  '南西口': ['南西口', 'Southwest Gate'], '西中央': ['西中央', 'West Central'], '西北': ['西北', 'Northwest'], '北辰': ['北辰', 'Hokushin'],
  '湖畔': ['湖畔', 'Lakeside'], '東北': ['东北', 'Northeast'], '東環': ['东环', 'East Loop'], '東南': ['东南', 'Southeast'], '南環': ['南环', 'South Loop'],
  '西南': ['西南', 'Southwest'], '西環': ['西环', 'West Loop'], '川西': ['川西', 'Kawanishi'], '西端': ['西端', 'West End'],
  '西北外': ['西北外环', 'Northwest Outer'], '北西端': ['西北端', 'Northwest End'], '北西外': ['西北外', 'NW Outer'], '北端': ['北端', 'North End'],
  '北東外': ['东北外', 'NE Outer'], '北東端': ['东北端', 'Northeast End'], '東北外': ['东北外环', 'Northeast Outer'], '東端': ['东端', 'East End'],
  '東南外': ['东南外环', 'Southeast Outer'], '南東端': ['东南端', 'Southeast End'], '南東外': ['东南外', 'SE Outer'], '南端': ['南端', 'South End'],
  '南西外': ['西南外', 'SW Outer'], '南西端': ['西南端', 'Southwest End'], '西南外': ['西南外环', 'Southwest Outer'], '中央': ['中央', 'Central'],
  '南川': ['南川', 'Minamikawa'], '市役所前': ['市政府', 'City Hall'], '東町': ['东镇', 'Higashimachi'], '新東': ['新东', 'Shin-Higashi'],
};
const LINE_NAMES = {
  L1: ['内环线', 'Inner Loop', '内環線'], L2: ['外环线', 'Outer Loop', '外環線'], L3: ['北外环线', 'North Outer Line', '北外環線'],
  L4: ['南外环线', 'South Outer Line', '南外環線'], L5: ['南北线', 'North-South Line', '南北線'], M1: ['地铁1号线', 'Metro Line 1', '地下鉄1号線'],
};
function stationNames(ja, interchange) {
  const [zh, en] = SITE_NAMES[ja] || [ja, ja];
  return N(zh + '站', en + (interchange ? ' Interchange' : ' Station'), ja + '駅');
}

// anchors are grid intersections (multiples of 120); stations sit in a block touching that intersection
const L = (x, z, name) => ({ x, z, name });
export const TRANSIT_DEF = {
  lines: [
    { id: 'L1', name: '内環線 Inner Loop', mode: 'lrt', loop: true, color: '#2fa84f', corners: [[-240, -480], [480, -480], [480, 480], [-240, 480]],
      stations: [L(-240, -480, '北西口'), L(0, -480, '北中央'), L(240, -480, '北町'), L(480, -480, '北東口'), L(480, 0, '東中央'),
        L(480, 480, '南東口'), L(240, 480, '南町'), L(0, 480, '南中央'), L(-240, 480, '南西口'), L(-240, 0, '西中央')] },
    { id: 'L2', name: '外環線 Outer Loop', mode: 'lrt', loop: true, color: '#e8a21a', corners: [[-960, -960], [960, -960], [960, 720], [-960, 720]],
      stations: [L(-960, -960, '西北'), L(0, -960, '北辰'), L(960, -960, '湖畔'), L(960, -480, '東北'), L(960, 0, '東環'),
        L(960, 720, '東南'), L(0, 720, '南環'), L(-960, 720, '西南'), L(-960, 0, '西環'), L(-960, -480, '川西')] },
    { id: 'L3', name: '北外環線 North Outer Line', mode: 'lrt', loop: false, color: '#1c8fd6', corners: [[-1680, 0], [-1680, -1680], [1680, -1680], [1680, 0]],
      stations: [L(-1680, 0, '西端'), L(-1680, -840, '西北外'), L(-1680, -1680, '北西端'), L(-840, -1680, '北西外'), L(0, -1680, '北端'),
        L(840, -1680, '北東外'), L(1680, -1680, '北東端'), L(1680, -840, '東北外'), L(1680, 0, '東端')] },
    { id: 'L4', name: '南外環線 South Outer Line', mode: 'lrt', loop: false, color: '#8e5bd6', corners: [[1680, 0], [1680, 1680], [-1680, 1680], [-1680, 0]],
      stations: [L(1680, 0, '東端'), L(1680, 840, '東南外'), L(1680, 1680, '南東端'), L(840, 1680, '南東外'), L(0, 1680, '南端'),
        L(-840, 1680, '南西外'), L(-1680, 1680, '南西端'), L(-1680, 840, '西南外'), L(-1680, 0, '西端')] },
    { id: 'L5', name: '南北線 North-South Line', mode: 'lrt', loop: false, color: '#c2410c', corners: [[0, -1680], [0, 1680]],
      stations: [L(0, -1680, '北端'), L(0, -960, '北辰'), L(0, -480, '北中央'), L(0, 0, '中央'), L(0, 480, '南中央'), L(0, 720, '南環'), L(0, 1200, '南川'), L(0, 1680, '南端')] },
    { id: 'M1', name: '地下鉄1号線 Metro 1', mode: 'metro', underground: true, loop: false, color: '#d6336c', corners: [[-240, 0], [1680, 0]],
      stations: [L(-240, 0, '西中央'), L(0, 0, '中央'), L(240, 0, '市役所前'), L(480, 0, '東中央'),
        L(720, 0, '東町'), L(960, 0, '東環'), L(1200, 0, '新東'), L(1680, 0, '東端')] },
  ],
};

const CELL = 120, ARC_R = 40, STEP = 20, DEPTH = 12;
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** dense polyline through axis-aligned waypoints with quarter-arc corners */
function densePath(pts, closed) {
  const n = pts.length, out = [], r = ARC_R;
  const seg = (a, b) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.round(len / STEP));
    for (let s = 0; s < k; s++) out.push({ x: a[0] + (b[0] - a[0]) * s / k, z: a[1] + (b[1] - a[1]) * s / k });
  };
  const cs = pts.map((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return { s: p, e: p, plain: true };
    const p0 = pts[(i + n - 1) % n], p1 = pts[(i + 1) % n];
    const d0 = [sgn(p[0] - p0[0]), sgn(p[1] - p0[1])], d1 = [sgn(p1[0] - p[0]), sgn(p1[1] - p[1])];
    return { s: [p[0] - d0[0] * r, p[1] - d0[1] * r], e: [p[0] + d1[0] * r, p[1] + d1[1] * r], d0, d1 };
  });
  const arc = (c) => {
    const cx = c.s[0] + c.d1[0] * r, cz = c.s[1] + c.d1[1] * r;
    for (let t = 0; t <= 8; t++) {
      const a = (t / 8) * Math.PI / 2;
      out.push({ x: cx - c.d1[0] * r * Math.cos(a) + c.d0[0] * r * Math.sin(a), z: cz - c.d1[1] * r * Math.cos(a) + c.d0[1] * r * Math.sin(a) });
    }
  };
  if (closed) arc(cs[0]);
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const c1 = cs[(i + 1) % n];
    seg(cs[i].e, c1.s);
    if (!c1.plain && !(closed && i + 1 === n)) arc(c1);
  }
  if (!closed) out.push({ x: pts[n - 1][0], z: pts[n - 1][1] });
  return out.map(p => ({ x: +p.x.toFixed(1), z: +p.z.toFixed(1) }));
}

// ---------------------------------------------------------------------
//  Geometry helpers
// ---------------------------------------------------------------------
/** directions the line leaves an anchor along: [{axis:'x'|'z', dir:+1|-1}] (anchor must lie on the corner polyline) */
function dirsAt(ln, ax, az) {
  const c = ln.corners, n = c.length, out = [];
  const m = ln.loop ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = c[i], b = c[(i + 1) % n];
    const horiz = a[1] === b[1];
    if (horiz ? az !== a[1] : ax !== a[0]) continue;
    const t = horiz ? ax : az, t0 = horiz ? a[0] : a[1], t1 = horiz ? b[0] : b[1];
    const lo = Math.min(t0, t1), hi = Math.max(t0, t1);
    if (t < lo || t > hi) continue;
    const axis = horiz ? 'x' : 'z';
    if (t > lo) out.push({ axis, dir: -1 });
    if (t < hi) out.push({ axis, dir: 1 });
  }
  return out;
}
const U0 = 52; // station point offset from its anchor along the line (clear of the 40 m corner arcs, inside the block frontage)

// ---------------------------------------------------------------------
//  Phase 1
// ---------------------------------------------------------------------
/**
 * ctx: { blocks, landmarks, takenBlocks, N_CELLS, HALF, claimBlock(block,type,name)->landmark }
 * Returns sites: [{ key, anchor, lineIds, name, blockId, landmarkId, quad:{sx,sz}, S:{x,z}, mode }]
 */
export function planTransitSites(ctx) {
  const { blocks, landmarks, takenBlocks, N_CELLS, HALF, claimBlock } = ctx;
  const cell = (i, j) => (i < 0 || j < 0 || i >= N_CELLS || j >= N_CELLS ? null : blocks[j * N_CELLS + i]);
  const byKey = new Map();
  for (const ln of TRANSIT_DEF.lines) {
    for (const s of ln.stations) {
      const key = `${s.x},${s.z}`;
      if (!byKey.has(key)) byKey.set(key, { key, anchor: { x: s.x, z: s.z }, name: s.name, ja: s.name, lineIds: [], dirs: [] });
      const e = byKey.get(key);
      e.lineIds.push(ln.id);
      e.dirs.push(...dirsAt(ln, s.x, s.z));
    }
  }
  const SCORE = { cbd: 1, commercial: 1, industrial: 2, resLow: 3, resHigh: 4 };
  const sites = [];
  const used = new Set();
  for (const site of byKey.values()) {
    const interchange = site.lineIds.length > 1;
    const metroOnly = site.lineIds.every(id => TRANSIT_DEF.lines.find(l => l.id === id).mode === 'metro');
    const i0 = Math.round((site.anchor.x + HALF) / CELL), j0 = Math.round((site.anchor.z + HALF) / CELL);
    let best = null, bs = Infinity;
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const b = cell(sx > 0 ? i0 : i0 - 1, sz > 0 ? j0 : j0 - 1);
      if (!b || used.has(b.id)) continue;
      // the station point lies on the line at +-U0 from the anchor; the block must share that side
      let opt = null;
      if (!interchange) {
        opt = site.dirs.find(d => d.axis === 'x' && d.dir === sx) || site.dirs.find(d => d.axis === 'z' && d.dir === sz);
        if (!opt) continue;
      }
      const lm = b.landmark != null ? landmarks[b.landmark] : null;
      let sc;
      if (lm) sc = metroOnly ? Infinity : lm.type === 'communityHall' ? 0 : Infinity;
      else sc = SCORE[b.zone] ?? Infinity;
      if (!isFinite(sc)) continue;
      sc += hash2(b.i, b.j, 4242) * 0.5;
      if (sc < bs) { bs = sc; best = { b, sx, sz, lm, opt }; }
    }
    if (!best) throw new Error('transit: no block for station at ' + site.key);
    const { b, sx, sz, lm, opt } = best;
    used.add(b.id);
    const names = stationNames(site.ja, interchange), name = pickName(names);
    let landmark = lm;
    if (metroOnly) landmark = null; // underground: no surface pavilion, the sunken plaza is placed in phase 2
    else if (lm) { lm.type = 'transitStation'; lm.names = names; lm.name = name; }
    else landmark = claimBlock(b, 'transitStation', names);
    if (landmark) landmark.stationKey = site.key;
    site.S = interchange ? { ...site.anchor }
      : opt.axis === 'x' ? { x: site.anchor.x + opt.dir * U0, z: site.anchor.z } : { x: site.anchor.x, z: site.anchor.z + opt.dir * U0 };
    site.axis = opt ? opt.axis : null;
    site.blockId = b.id; site.landmarkId = landmark ? landmark.id : null; site.metroOnly = metroOnly; site.quad = { sx, sz }; site.name = name; site.names = names;
    sites.push(site);
  }
  // commercial blocks beside each station
  for (const site of sites) {
    const b = blocks[site.blockId];
    const dirs = [[1, 0, 'west'], [-1, 0, 'east'], [0, 1, 'north'], [0, -1, 'south']];
    const order = dirs.map(([di, dj, face]) => {
      const nb = cell(b.i + di, b.j + dj);
      if (!nb || nb.landmark != null || takenBlocks.has(nb.id) || nb.stationDir) return null;
      const sc = ({ commercial: 0, cbd: 0, industrial: 1, resLow: 2, resHigh: 3 })[nb.zone];
      if (sc === undefined) return null;
      return { nb, face, sc: sc + hash2(nb.i, nb.j, 77) * 0.5 };
    }).filter(Boolean).sort((a, c) => a.sc - c.sc);
    let n = 0;
    for (const o of order) {
      if (n >= 2) break;
      if (o.sc >= 2 && n >= 1) continue;
      if (o.nb.zone === 'resLow' || o.nb.zone === 'resHigh' || o.nb.zone === 'industrial') o.nb.zone = 'commercial';
      o.nb.stationDir = o.face;
      n++;
    }
  }
  return sites;
}

// ---------------------------------------------------------------------
//  Phase 2
// ---------------------------------------------------------------------
function distToPath(path, closed, x, z) {
  let best = Infinity;
  const n = path.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = path[i], b = path[(i + 1) % n];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    best = Math.min(best, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
  }
  return best;
}

/**
 * same contract as roads/transit/path.js roadInfo (clear / half), answered by roadQuery (segment-true, handles oblique / curved
 * chords: RFC 0001 P0b5). The old rectangle bucket assumed axis 'x' | 'z' and broke on axis:null roads.
 */
function fastRoadInfo(plan) {
  const q = getRoadQuery(plan);
  return {
    clear: (x, z, m) => q.clearOfCarriageway(x, z, m),
    half: (x, z, tx, tz) => q.halfAlong(x, z, tx, tz),
  };
}

/**
 * LRT viaduct pier columns, reproduced from roads/transit/viaduct.js (same buildPath, same spacing / clearance rules)
 * so entrances can keep clear of them. Returns [{x,z,r}] (r = column half size incl. the 5% skirt).
 */
function lrtPiers(plan, sites) {
  const road = fastRoadInfo(plan);
  // grade separation (roads/transit/path.js): every line needs to know the others' paths (the crossing line climbs to the upper deck level)
  registerLrtLines(TRANSIT_DEF.lines.filter(l => l.mode !== 'metro').map(ln => densePath(ln.corners, ln.loop)));
  const ptOf = new Map(sites.map(si => [si.key, si.S]));
  const out = [];
  for (const ln of TRANSIT_DEF.lines) {
    if (ln.mode === 'metro') continue;
    const sts = ln.stations.map(q => ptOf.get(`${q.x},${q.z}`)).filter(Boolean);
    const P = buildPath(densePath(ln.corners, ln.loop), !!ln.loop, sts, plan.center, road);
    P.road = road;
    const { N, ds } = P, hw = RIVER.halfWidth;
    const heavy = new Set();
    for (const [sL, sR] of P.spans) { heavy.add(sL); heavy.add(sR); }
    const colsAt = (i) => P.rh[i] > 0 ? [-(P.rh[i] + 3), P.rh[i] + 3] : [0];
    // no pier within 12 m of a crossing (the lower line's deck / platforms / stairs are there)
    const pierOk = (i) => { if (P.nearCross(i, 12)) return false; const [nx, nz] = P.nrm(i); return colsAt(i).every(l => road.clear(P.x[i] + nx * l, P.z[i] + nz * l, 2.4)); };
    const pier = (i, hv) => {
      const [nx, nz] = P.nrm(i), w = hv ? 1.5 : 0.85;
      for (const l of colsAt(i)) out.push({ x: P.x[i] + nx * l, z: P.z[i] + nz * l, r: w * 1.05 });
    };
    let since = 1e9;
    for (let i = 0; i < N; i++) {
      since += ds;
      if (P.span[i] && !heavy.has(i)) continue;
      if (!heavy.has(i) && distToRiver(P.x[i], P.z[i]) < hw + 2) continue;
      if (heavy.has(i)) {
        for (let d = 0; d <= 8; d++) { const j = [(i + d) % N, (i - d + N) % N].find(q => pierOk(q)); if (j !== undefined) { pier(j, true); break; } }
        since = 0; continue;
      }
      let nearHeavy = false;
      for (const h of heavy) { const d = Math.min(Math.abs(h - i), N - Math.abs(h - i)) * ds; if (d < 18) { nearHeavy = true; break; } }
      if (since >= 30 && !nearHeavy) {
        since = 0;
        if (P.h[i] > 3 && !pierOk(i)) { since = 1e9; continue; }
        if (P.h[i] > 3) pier(i, false);
      }
    }
  }
  return out;
}

export function buildTransit(plan, sites) {
  const doors = plan.doors;
  const stations = [];
  const modeOf = new Map(TRANSIT_DEF.lines.map(l => [l.id, l.mode]));
  const idOf = new Map();
  const RQ = getRoadQuery(plan);
  // road running ALONG `run` ('x' = east-west) through (x,z): the per-road fields of the nearest matching segment (never the grid index);
  // if the segment was dropped (roadsV2 river side) fall back to the legacy class of the nearest grid line.
  const roadAlong = (x, z, run) => {
    const hit = RQ.nearestRoad(x, z, { maxDist: 20, filter: (r) => Math.abs(run === 'x' ? r.dir.x : r.dir.z) > 0.7 });
    if (hit) { const r = plan.roads[hit.roadId]; return { width: r.width, carriageway: r.carriageway, sidewalk: r.sidewalk }; }
    const v = run === 'x' ? z : x, i = Math.round((v + plan.HALF) / plan.CELL);
    return plan.ROAD_TYPES[i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street'];
  };
  const ENT_MIN = 12.4, ENT_MAX = 17.6, ENT_GOAL = 15;
  const lobbyReport = [];

  // ---- clash model: what the renderer (roads/transit/stations.js buildEntrance) does with an entrance ----
  // The kiosk footprint (u -1.4..5.8 along the facing, v -2.6..3.5 across) is nudged to the nearest spot that stays
  // 0.8 m off every carriageway; we reproduce that nudge so entrance x,z = the position that is really drawn.
  // An entrance is CLEAR when that footprint touches no LRT pier (origin >= 4 m + column radius from a pier column),
  // no building lot (collider) and no carriageway. Otherwise the entrance moves into a building LOBBY (see below).
  const piers = lrtPiers(plan, sites);
  const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
  const FP = [[-1.4, -2.6], [5.8, -2.6], [-1.4, 3.5], [5.8, 3.5]];
  const footprint = (x, z, facing) => {
    const [dx, dz] = FACE[facing];
    const c = FP.map(([u, v]) => [x + dx * u - dz * v, z + dz * u + dx * v]);
    const xs = c.map(q => q[0]), zs = c.map(q => q[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  };
  const NUDGE = [];
  for (let ox = -14; ox <= 14; ox += 0.5) for (let oz = -14; oz <= 14; oz += 0.5) NUDGE.push([ox * ox + oz * oz, ox, oz]);
  NUDGE.sort((p, q) => p[0] - q[0]);           // stable: ties keep the renderer's loop order
  const MARGIN = 0.85;                         // renderer needs 0.8 m; the extra 5 cm survives the 0.1 m rounding
  const REL = {};
  for (const f of Object.keys(FACE)) REL[f] = footprint(0, 0, f);
  const nudge = (x, z, facing, near) => {
    const R = REL[facing];
    const fits = (px, pz) => {
      const x0 = px + R.x0 - MARGIN, x1 = px + R.x1 + MARGIN, z0 = pz + R.z0 - MARGIN, z1 = pz + R.z1 + MARGIN;
      for (let i = 0; i < near.rects.length; i++) { const r = near.rects[i]; if (r.x0 < x1 && r.x1 > x0 && r.z0 < z1 && r.z1 > z0) return false; }
      return !near.oblique || RQ.clearRect(x0, x1, z0, z1, 0);
    };
    if (fits(x, z)) return [x, z];
    for (let i = 0; i < NUDGE.length; i++) { const n = NUDGE[i]; if (fits(x + n[1], z + n[2])) return [x + n[1], z + n[2]]; }
    return null;
  };
  const clashOf = (x, z, facing, S, ownLot) => {
    const f = footprint(x, z, facing);
    for (const p of piers) {
      if (Math.abs(p.x - S.x) > 80 || Math.abs(p.z - S.z) > 80) continue;
      if (Math.hypot(p.x - x, p.z - z) < 4 + p.r + 0.1) return 'pier';
      const dx = Math.max(f.x0 - p.x, 0, p.x - f.x1), dz = Math.max(f.z0 - p.z, 0, p.z - f.z1);
      if (Math.hypot(dx, dz) < p.r + 0.5) return 'pier';
    }
    for (const l of plan.lots) {
      if (l.id === ownLot || l.use === 'parkingLot') continue;
      if (Math.abs(l.x - S.x) > 120) continue;
      if (l.minX < f.x1 - 0.3 && l.maxX > f.x0 + 0.3 && l.minZ < f.z1 - 0.3 && l.maxZ > f.z0 + 0.3) return 'collider';
    }
    return null;
  };

  // entrance on the sidewalk strip of the road running along `run` ('x' = east-west road), on side `side` (+1 = +z / +x),
  // tangent offset from `ref` having sign `tsign` (|offset| >= minSep), 12.4..17.6 m from the station point S.
  // Returns the first candidate (best score first) whose DRAWN footprint is clear; else {fail:'pier'|'collider'|..., fallback}.
  const entrance = (anchor, S, run, side, tsign, ref, minSep, taken, ownLot) => {
    const road = roadAlong(anchor.x, anchor.z, run);
    const perp = roadAlong(anchor.x, anchor.z, run === 'x' ? 'z' : 'x');
    const h = road.width / 2, perpCar = perp.width / 2 - perp.sidewalk + 0.6;
    const at = run === 'x' ? anchor.x : anchor.z, cr = run === 'x' ? anchor.z : anchor.x;
    const facing = run === 'x' ? (side > 0 ? 'north' : 'south') : (side > 0 ? 'west' : 'east'); // faces the road
    const cands = [];
    for (let d = h - 1.5; d >= h - road.sidewalk + 0.5; d -= 1) {
      for (let t = -70; t <= 70; t += 0.5) {
        if (Math.abs(t) < perpCar) continue;                 // not on the cross road's carriageway
        const tt = at + t, off = tt - ref;
        if (off * tsign < minSep) continue;
        const x = run === 'x' ? tt : cr + side * d, z = run === 'x' ? cr + side * d : tt;
        const dist = Math.hypot(x - S.x, z - S.z);
        if (dist < ENT_MIN || dist > ENT_MAX) continue;
        cands.push({ x, z, sc: Math.abs(dist - ENT_GOAL) - d * 0.01 });
      }
    }
    cands.sort((p, q) => p.sc - q.sc);
    for (const c of cands) c.facing = facing;
    // second chance: any spot within 14 m of the station point, any facing (sidewalk-strip spots above are tried first)
    const wide = [];
    for (let gx = -14; gx <= 14; gx += 2) for (let gz = -14; gz <= 14; gz += 2) {
      const r = Math.hypot(gx, gz); if (r > 14) continue;
      for (const f of ['north', 'south', 'east', 'west']) wide.push({ x: S.x + gx, z: S.z + gz, sc: 100 + Math.abs(r - 12) + (f === facing ? 0 : 1.5), facing: f });
    }
    wide.sort((p, q) => p.sc - q.sc);
    cands.push(...wide);
    // sidewalk strip beyond ENT_MAX of S (roadsV2: B4 is 44 m wide) -> only the wide candidates remain; they are still clash-checked
    if (!cands.length) throw new Error('transit: no entrance spot near ' + S.x + ',' + S.z);
    // carriageways near S: axis-aligned ones as plain rects (fast reject), oblique / curved chords (roadsV2) through roadQuery
    const near = { rects: [], oblique: false };
    for (const id of RQ.roadsInRect(S.x - 90, S.x + 90, S.z - 90, S.z + 90)) {
      const g = RQ.segs[id], h = g.cw;
      if (g.aligned) near.rects.push(g.tx === 0 ? { x0: g.ax - h, x1: g.ax + h, z0: Math.min(g.az, g.bz), z1: Math.max(g.az, g.bz) } : { x0: Math.min(g.ax, g.bx), x1: Math.max(g.ax, g.bx), z0: g.az - h, z1: g.az + h });
      else near.oblique = true;
    }
    let fallback = null, why = null, tries = 0, last = null;
    for (const c of cands) {
      const k = Math.round(c.x * 2) + ',' + Math.round(c.z * 2) + c.facing;
      if (k === last) continue; last = k;
      if (tries++ > 90) break;                               // bounded search (each try = one nudge)
      const q = nudge(c.x, c.z, c.facing, near);
      if (!q) continue;
      const fx = +q[0].toFixed(1), fz = +q[1].toFixed(1);
      if (taken.some(o => Math.hypot(o.x - fx, o.z - fz) < 6)) continue;
      const bad = clashOf(fx, fz, c.facing, S, ownLot);
      if (!bad) return { x: fx, z: fz, run, side, facing: c.facing };
      if (!fallback) { fallback = { x: fx, z: fz, run, side, facing: c.facing }; why = bad; }
    }
    return { fail: why || 'no-spot', fallback, run, side, facing };
  };

  const LOBBY_USES = new Set(['apartment', 'apartmentLow', 'mixed', 'residentialTower', 'commercial', 'office', 'compound']);
  const frontEdge = (l, f, S, k = 0) => {
    // door nearest the station; the 2nd / 3rd door of the same lot sit 7 m / 14 m further along the frontage
    const t = (v, lo, hi) => {
      const a = lo + (hi - lo) * 0.15, b = lo + (hi - lo) * 0.85;
      const base = Math.max(a, Math.min(b, v));
      return base + 7 * k <= b ? base + 7 * k : Math.max(a, base - 7 * k);
    };
    return { north: [t(S.x, l.minX, l.maxX), l.minZ], south: [t(S.x, l.minX, l.maxX), l.maxZ],
      west: [l.minX, t(S.z, l.minZ, l.maxZ)], east: [l.maxX, t(S.z, l.minZ, l.maxZ)] }[f];
  };
  const lotDist = (l, S) => Math.hypot(Math.max(l.minX - S.x, 0, S.x - l.maxX), Math.max(l.minZ - S.z, 0, S.z - l.maxZ));

  for (const s of sites) {
    const b = plan.blocks[s.blockId], lm = s.landmarkId != null ? plan.landmarks[s.landmarkId] : null;
    const modes = new Set(s.lineIds.map(id => modeOf.get(id)));
    const mode = s.lineIds.length > 1 ? 'interchange' : [...modes][0];
    const { sx, sz } = s.quad, A = s.anchor, S = s.S;
    const lotId = lm ? lm.lotId : null;
    const specs = [];
    if (mode === 'interchange') { // three entrances around the crossing (S = the crossing point on both lines)
      specs.push(['z', sx, sz, A.z, 0], ['x', sz, -sx, A.x, 0], ['z', -sx, -sz, A.z, 0]);
    } else if (s.axis === 'x') {
      specs.push(['x', sz, 1, S.x, 5]); if (mode === 'metro') specs.push(['x', sz, -1, S.x, 5]);
    } else {
      specs.push(['z', sx, 1, S.z, 5]); if (mode === 'metro') specs.push(['z', sx, -1, S.z, 5]);
    }
    const spots = [];
    for (const [run, side, ts, ref, ms] of specs) spots.push(entrance(A, S, run, side, ts, ref, ms, spots.filter(q => !q.fail), lotId));
    // lobby fallback: a residential / commercial / office lot within 25 m of the station
    const usedLots = new Map();
    const lobbyFor = () => {
      const base = plan.lots.filter(l => LOBBY_USES.has(l.use) && l.landmarkId == null && l.floors > 0 && (l.use !== 'compound' || l.shopUnits));
      const rank = (r) => base.filter(l => lotDist(l, S) <= r).sort((p, q) => (usedLots.get(p.id) || 0) - (usedLots.get(q.id) || 0) || lotDist(p, S) - lotDist(q, S) || q.w * q.d - p.w * p.d);
      // unused lots within 25 m first; then reuse one (second door along its frontage); then up to 40 m (flagged)
      const fresh = rank(25).filter(l => !usedLots.has(l.id));
      if (fresh.length) return { lot: fresh[0] };
      const again = rank(25);
      if (again.length) return { lot: again[0] };
      const far = rank(40);
      return far.length ? { lot: far[0], far: true } : null;
    };
    if (lm) lm.faces = (spots.find(q => !q.fail) || spots[0].fallback || spots[0]).facing;
    const entrances = [];
    spots.forEach((e, k) => {
      const doorId = doors.length, id = `S${stations.length}E${k}`;
      let lobbyLot = null, farLobby = false;
      if (e.fail) {
        const lf = lobbyFor(); lobbyLot = lf && lf.lot; if (lf && lf.far) farLobby = true;
        if (!lobbyLot) { // nothing within 25 m: keep the least-bad kiosk spot, flagged
          const fb = e.fallback || { x: S.x + 14, z: S.z, facing: e.facing };
          lobbyReport.push({ station: 'S' + stations.length, x: S.x, z: S.z, entrance: k, reason: e.fail, lot: null, note: 'no lobby lot within 25 m, kiosk kept' });
          const x = +fb.x.toFixed(1), z = +fb.z.toFixed(1);
          doors.push({ id: doorId, lotId, buildingId: lotId, kind: 'open', floor: 0, y: 0, x, z, facing: fb.facing,
            roomId: null, tier: 'mid', type: 'station', layoutId: 'station_open', unitIndex: k, duplex: false });
          entrances.push({ id, x, z, facing: fb.facing, doorId, kind: 'kiosk', clash: e.fail });
          return;
        }
      }
      if (lobbyLot) {
        const nUsed = usedLots.get(lobbyLot.id) || 0; usedLots.set(lobbyLot.id, nUsed + 1);
        const f = lobbyLot.frontage || 'south';
        const [lx, lz] = frontEdge(lobbyLot, f, S, nUsed);
        const x = +lx.toFixed(1), z = +lz.toFixed(1);
        doors.push({ id: doorId, lotId: lobbyLot.id, buildingId: lobbyLot.id, kind: 'open', floor: 0, y: 0, x, z, facing: f,
          roomId: null, tier: lobbyLot.tier || 'mid', type: 'station', layoutId: 'station_open', unitIndex: 90 + k, duplex: false,
          lobby: true, stationId: 'S' + stations.length });
        entrances.push({ id, x, z, facing: f, doorId, kind: 'lobby', lotId: lobbyLot.id });
        lobbyReport.push({ station: 'S' + stations.length, x: S.x, z: S.z, entrance: k, reason: e.fail, lot: lobbyLot.id, use: lobbyLot.use, dist: +lotDist(lobbyLot, S).toFixed(1), ...(farLobby ? { far: true } : {}) });
        return;
      }
      const x = e.x, z = e.z;
      doors.push({ id: doorId, lotId, buildingId: lotId, kind: 'open', floor: 0, y: 0, x, z, facing: e.facing,
        roomId: null, tier: 'mid', type: 'station', layoutId: 'station_open', unitIndex: k, duplex: false });
      entrances.push({ id, x, z, facing: e.facing, doorId, kind: 'kiosk' });
    });
    const st = { id: 'S' + stations.length, name: s.name, names: s.names, x: S.x, z: S.z, mode, lineIds: s.lineIds.slice(), entrances, lotId,
      landmarkId: lm ? lm.id : null, blockId: b.id, anchor: A };
    if (modes.has('metro')) { st.underground = true; st.depth = DEPTH; }
    stations.push(st); idOf.set(s.key, st.id);
  }
  const lines = TRANSIT_DEF.lines.map(ln => ({
    id: ln.id, names: N(...LINE_NAMES[ln.id]), name: pickName(N(...LINE_NAMES[ln.id])), mode: ln.mode, loop: ln.loop, color: ln.color, ...(ln.mode === 'metro' ? { underground: true } : {}),
    path: densePath(ln.corners, ln.loop),
    stationIds: ln.stations.map(q => idOf.get(`${q.x},${q.z}`)),
  }));
  // snap onto the dense path (exact for straight sections; guards against rounding)
  for (const st of stations) {
    for (const lid of st.lineIds) {
      const ln = lines.find(l => l.id === lid);
      if (distToPath(ln.path, ln.loop, st.x, st.z) > 2) throw new Error('transit: station off path ' + st.id);
    }
  }
  const replaces = {};
  for (const old of plan.railway.stations) {
    let best = null, bd = Infinity;
    for (const st of stations) { const d = Math.hypot(st.x - old.x, st.z - plan.railway.z); if (d < bd) { bd = d; best = st; } }
    replaces[old.id] = best.id;
  }
  const underground = buildUnderground(plan, stations);
  // lobby entrances: the lot's basement link is the route down to the platform
  for (const st of stations) {
    const lob = st.entrances.filter(e => e.kind === 'lobby');
    if (!lob.length) continue;
    let rec = underground.stations.find(u => u.stationId === st.id);
    if (!rec) { rec = { stationId: st.id, depth: DEPTH, sunkenPlaza: null, basementLinks: [], commercialStreet: [], lobbyOnly: true }; underground.stations.push(rec); }
    for (const e of lob) {
      const old = rec.basementLinks.findIndex(q => q.lotId === e.lotId);
      const link = { lotId: e.lotId, doorId: e.doorId, lobby: true, entranceId: e.id };
      if (old >= 0) rec.basementLinks[old] = link; else rec.basementLinks.unshift(link);
    }
  }
  const coverage = computeCoverage(plan, stations);
  return {
    lines, stations, underground, coverage, piers: piers.map(p => ({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), r: +p.r.toFixed(2) })), lobbies: lobbyReport,
    notes: {
      railway: 'plan.railway (elevated line on z=0) is kept for compatibility only; plan.transit supersedes it.',
      replaces,
      surface: 'LRT lines are elevated on road centre lines (bridges over the river allowed); metro is UNDERGROUND (lines[].underground, stations[].underground): no surface track or pavilion, only sunken plazas (plan.transit.underground).',
      geometry: 'station x,z lies on every served line path (interchanges: the crossing point); entrances are 12.4-17.6 m from it on the sidewalk, facing the road.',
    },
  };
}

// ---------------------------------------------------------------------
//  Underground metro (data only): sunken plaza, basement links, commercial street
// ---------------------------------------------------------------------
const FACE_VEC = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const BASEMENT_USES = { office: 'office', shoppingMall: 'mall', departmentStore: 'mall', hotel: 'office' };

function buildUnderground(plan, stations) {
  const out = [];
  const { blocks, lots, doors } = plan;
  const blockAt = (i, j) => (i < 0 || j < 0 || i >= plan.N_CELLS || j >= plan.N_CELLS ? null : blocks[j * plan.N_CELLS + i]);
  const r1 = (v) => +v.toFixed(1);
  for (const st of stations) {
    if (!st.underground) continue;
    const S = { x: st.x, z: st.z }, A = st.anchor;
    // --- (a) sunken plaza (下沉広場): free ground in a park / commercial / cbd / open block beside the entrances
    const e0 = st.entrances[0], e1 = st.entrances[st.entrances.length - 1];
    const tx = (e0.x + e1.x) / 2, tz = (e0.z + e1.z) / 2;
    const i0 = Math.round((A.x + plan.HALF) / CELL), j0 = Math.round((A.z + plan.HALF) / CELL);
    const ring = [];
    for (let dj = -2; dj <= 1; dj++) for (let di = -2; di <= 1; di++) ring.push(blockAt(i0 + di, j0 + dj));
    const cands = ring
      .filter(b => b && b.landmark == null && ['park', 'commercial', 'cbd', 'resHigh', 'resLow', 'industrial'].includes(b.zone))
      .sort((a, b) => (({ park: 0, commercial: 1, cbd: 1 })[a.zone] ?? 2) - (({ park: 0, commercial: 1, cbd: 1 })[b.zone] ?? 2) + (Math.hypot(a.cx - tx, a.cz - tz) - Math.hypot(b.cx - tx, b.cz - tz)) / 400);
    let plaza = null, pb = null;
    for (const b of cands) {
      for (const [w, d] of [[40, 28], [32, 24], [26, 20], [20, 16]]) {
        const r = findFreeRect(plan, b, w, d, tx, tz, 3, 2);
        if (r) { plaza = r; pb = b; break; }
      }
      if (plaza) break;
    }
    if (!plaza) throw new Error('transit: no room for a sunken plaza at ' + st.id + ' ' + st.name + ' ' + JSON.stringify(cands.map(b => [b.id, b.zone, b.lots.length])) + ' A=' + A.x + ',' + A.z);
    reserveRect(plan, pb.id, plaza);
    // entrances of metro-only stations sit on the plaza rim (stairs / escalators down into it)
    const sunkenPlaza = { x: r1(plaza.x), z: r1(plaza.z), w: plaza.w, d: plaza.d, blockId: pb.id, zone: pb.zone, stairs: 4, escalators: 2 };
    st.sunkenPlazaBlockId = pb.id;
    // --- (b) basement links: big office / mall lots within 220 m
    const near = lots.filter(l => (l.use in BASEMENT_USES) && Math.hypot(l.x - S.x, l.z - S.z) < 220)
      .sort((a, b) => (Math.hypot(a.x - S.x, a.z - S.z) - a.w * a.d / 120) - (Math.hypot(b.x - S.x, b.z - S.z) - b.w * b.d / 120))
      .slice(0, 2);
    const basementLinks = near.map((l) => {
      const f = l.frontage || 'south';
      const [x, z] = { north: [l.x, l.minZ], south: [l.x, l.maxZ], west: [l.minX, l.z], east: [l.maxX, l.z] }[f];
      const doorId = doors.length;
      doors.push({ id: doorId, lotId: l.id, buildingId: l.id, kind: 'open', floor: 0, y: 0, x: r1(x), z: r1(z), facing: f, roomId: null,
        tier: l.tier || 'mid', type: BASEMENT_USES[l.use], layoutId: 'basement_open', unitIndex: 90, duplex: false, basement: true, stationId: st.id });
      return { lotId: l.id, doorId };
    });
    // --- (c) underground commercial street (地下商業街) to the nearest 2-3 blocks
    const targets = blocks.filter(b => b.landmark == null && b.zone !== 'park' && b.lots.length && b.id !== pb.id
      && Math.hypot(b.cx - S.x, b.cz - S.z) < 330 && Math.abs(b.cx - S.x) + Math.abs(b.cz - S.z) > 40)
      .sort((a, b) => Math.hypot(a.cx - S.x, a.cz - S.z) - Math.hypot(b.cx - S.x, b.cz - S.z)).slice(0, 3);
    const commercialStreet = [];
    for (const b of targets) {
      const mid = { x: r1(b.cx), z: r1(S.z) };            // along the metro line, under the road
      if (Math.abs(mid.x - S.x) > 4) commercialStreet.push({ from: { x: r1(S.x), z: r1(S.z) }, to: mid, width: 16 });
      if (Math.abs(b.cz - S.z) > 4) commercialStreet.push({ from: mid, to: { x: r1(b.cx), z: r1(b.cz) }, width: 16 });
    }
    out.push({ stationId: st.id, depth: DEPTH, sunkenPlaza, basementLinks, commercialStreet });
  }
  return { stations: out };
}

// ---------------------------------------------------------------------
//  Walking coverage: block centre -> nearest station / entrance, Manhattan metres (street grid), limit 800 m
// ---------------------------------------------------------------------
function computeCoverage(plan, stations, limit = 800) {
  const pts = [];
  for (const s of stations) { pts.push([s.x, s.z]); for (const e of s.entrances) pts.push([e.x, e.z]); }
  const RC = new Set(['resLow', 'resHigh', 'commercial', 'cbd', 'riverside']);
  let blocks = 0, ok = 0, pop = 0, popOk = 0;
  const uncovered = [];
  for (const b of plan.blocks) {
    if (!RC.has(b.zone) || !b.lots.length || b.landmark != null) continue;
    const res = b.lots.reduce((m, id) => m + (plan.lots[id].residents || 0), 0);
    if (b.zone === 'riverside' && !res && !b.lots.some(id => plan.lots[id].use === 'commercial')) continue;
    let d = Infinity;
    for (const p of pts) d = Math.min(d, Math.abs(p[0] - b.cx) + Math.abs(p[1] - b.cz));
    blocks++; pop += res;
    if (d <= limit) { ok++; popOk += res; } else uncovered.push({ blockId: b.id, dist: Math.round(d) });
  }
  return { limit, blocks, covered: ok, blockPct: +(100 * ok / blocks).toFixed(2), popPct: +(100 * popOk / (pop || 1)).toFixed(2), uncovered };
}
