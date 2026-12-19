// Underground commercial streets (地下商业街): pure plan-data layout shared by
//   - src/hollow/city/undergroundStreets.js (builds the hollow shells + interiors),
//   - src/hollow/city/metro.js (opens the stub end walls / concourse side walls where a street continues; street props, LRT piers and
//     station kiosks keep out of the exit trenches through metroEntranceRects),
//   - src/roads/underground/underground.js (x-ray view draws the same rects).
// No THREE, no DOM: usable from Node (plan data only).
//
// Network of one station (all hollow metro stations run along x, centre on z = cz):
//   x-legs   : 12 m wide interior (+0.4 m walls) at street level -6, from the end of the concourse's 16.4 m stub (|u| = 60.4) outwards
//   z-legs   : cross streets under the blocks at x = X (the plan's block-centre line), from the arterial (or from the concourse side
//              wall when X lies within the concourse span) out to the plan's end point
//   exits    : stair trenches in the sidewalk strip of a cross road, entering a z-leg's side wall (like the metro "B" trenches)
import { HOLLOW_S4_KEEPOUT, metroFrame, METRO_CONC } from '../samples/metroStationInfo.js';
import { getRoadQuery } from '../../plan/roadQuery.js';
import { hubOpening } from '../lots.js';
import { lobbyGeometry, routeCorridor, footprint, carveRects } from './undergroundLinks.js';

export const UG = {
  YC: -6, YCL: -1.5, YSL: -6.5,         // floor, ceiling (= roof slab underside), slab underside
  HW: 6, WT: 0.4,                       // interior half width, wall thickness
  STUB_END: METRO_CONC.HL + METRO_CONC.STUB,   // 60.8 - 0.4 = 60.4 : where the metro stub's floor / ceiling end (end wall = +0.4)
  N: 38, T: 0.3, RUN: 38 * 0.3,         // exit stair: steps, tread, run
  RD: 0.06, SW: 0.18,
};
const HL = 44, CWALL = 15.8;             // concourse half length / outer face of its side walls
const STUB_END = 60.4;
const SHIFT_MIN = STUB_END + UG.HW;      // a z-leg closer than this to the stub end is shifted outwards (66.4)
const SIDE_MAX = 36;                     // |u| below this: the z-leg starts at the concourse side wall

const cache = new WeakMap();
const process_dbg = (link) => typeof globalThis !== 'undefined' && globalThis.__ULINK_DBG && globalThis.__ULINK_DBG.has(link.lotId);   // node debug hook (scratch scripts)

/** (cached) layout of every station that has a commercial street. trenchRects = metro street-stair trenches (avoided by the exits). */
export function undergroundLayout(plan, trenchRects) {
  let L = cache.get(plan);
  if (L) return L;
  L = computeLayout(plan, trenchRects || []);
  cache.set(plan, L);
  return L;
}
export const undergroundStationIds = (plan) => ((plan.transit && plan.transit.underground && plan.transit.underground.stations) || [])
  .filter((u) => (u.commercialStreet || []).length).map((u) => u.stationId);

function computeLayout(plan, trenchRects) {
  const L = { stations: [], byId: new Map(), exitRects: [], links: [], linkByLot: new Map(), routedEntrances: new Set(), doorRects: [], skipped: [] };
  const tr = plan.transit; if (!tr || !tr.underground) return L;
  const HALF = plan.HALF;
  const RQ = getRoadQuery(plan);
  // axis-aligned road lines from the per-road fields (never from the grid index): xLines = roads running along z (x = c),
  // zLines = roads running along x (z = c). Oblique / curved chords (roadsV2) are handled through roadQuery (obliqueIn).
  const xLines = [], zLines = [], seen = new Set();
  for (const r of plan.roads) {
    const dx = r.dir ? r.dir.x : r.b.x - r.a.x, dz = r.dir ? r.dir.z : r.b.z - r.a.z, len = Math.hypot(dx, dz) || 1;
    const alongZ = Math.abs(dx / len) < 1e-6, alongX = Math.abs(dz / len) < 1e-6;
    if (!alongZ && !alongX) continue;
    const c = alongZ ? r.a.x : r.a.z, k = (alongZ ? 'x' : 'z') + c + ':' + r.carriageway + ':' + r.width;
    if (seen.has(k)) continue; seen.add(k);
    (alongZ ? xLines : zLines).push({ c, t: { carriageway: r.carriageway, width: r.width } });
  }
  xLines.sort((p, q) => p.c - q.c); zLines.sort((p, q) => p.c - q.c);
  const isAligned = (r) => { const d = r.dir; return !d || Math.abs(d.x) < 1e-6 || Math.abs(d.z) < 1e-6; };
  const obliqueIn = (x0, x1, z0, z1) => RQ.roadsInRect(x0, x1, z0, z1).some((id) => !isAligned(plan.roads[id]));
  // ---- ground level (same rule as the player's groundY, no terrain / bridges): road 0.06, sidewalk 0.18, else 0
  const lvl = (x, z) => RQ.gradeY(x, z);
  const breaks = (a, b, lines, oblique) => {
    const out = [a, b];
    for (const l of lines) for (const o of [l.t.carriageway / 2, l.t.width / 2]) for (const s of [-1, 1]) { const q = l.c + s * o; if (q > a + 0.01 && q < b - 0.01) out.push(q); }
    if (oblique) for (let q = a + 2.5; q < b - 0.01; q += 2.5) out.push(q);   // oblique roads: sample the level on a 2.5 m grid
    return [...new Set(out.map((v) => +v.toFixed(3)))].sort((p, q) => p - q);
  };
  /** split a rect into pieces of constant roof level */
  L.roofPieces = (r) => {
    const ob = obliqueIn(r.x0, r.x1, r.z0, r.z1);
    const xs = breaks(r.x0, r.x1, xLines, ob), zs = breaks(r.z0, r.z1, zLines, ob), out = [];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) out.push({ x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1], top: lvl((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2) });
    return out;
  };
  L.level = lvl;

  let hub = null; try { hub = hubOpening(plan); } catch (e) { hub = null; }
  // the clear zone is lengthened by 5 m on the hall's south side so that the two side strips open into the full-width street there (no shop front across them)
  if (hub) hub = { ...hub, clear: { ...hub.clear, z1: hub.clear.z1 + 5 } };
  const doors = (plan.doors || []).filter((d) => d.type === 'shop');
  const FACE = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };
  const piers = (tr.piers || []);
  const taken = [];                       // exit rects chosen so far (outer footprints incl. approach)
  const hit = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

  for (const u of tr.underground.stations) {
    if (!(u.commercialStreet || []).length && !(u.basementLinks || []).length) continue;
    const st = (tr.stations || []).find((s) => s.id === u.stationId); if (!st) continue;
    if (!st.underground) continue;   // LRT / L5 interchanges without a metro concourse: their plan basement links stay with the old scene-cut interiors
    const F = metroFrame(plan, st); if (F.axis !== 'x') continue;
    const cx = F.cx, cz = F.cz;
    const S = { id: st.id, st, cx, cz, rects: [], virt: [], exits: [], ends: { w: false, e: false }, sides: [], zlegs: [] };
    // ---- gather legs from the plan
    const xmax = { '-1': 0, '1': 0 }, zl = new Map();
    for (const c of u.commercialStreet) {
      if (Math.abs(c.from.z - c.to.z) < 0.5) { for (const p of [c.from, c.to]) { const du = p.x - cx, sg = du < 0 ? -1 : 1; xmax[sg] = Math.max(xmax[sg], Math.abs(du)); } }
      else {
        const X = +((c.from.x + c.to.x) / 2).toFixed(1);
        const e = zl.get(X) || zl.set(X, { X, zlo: Infinity, zhi: -Infinity }).get(X);
        for (const p of [c.from, c.to]) { e.zlo = Math.min(e.zlo, p.z - cz); e.zhi = Math.max(e.zhi, p.z - cz); }
      }
    }
    const legs = [];
    for (const e of zl.values()) {
      const du = e.X - cx, sg = du < 0 ? -1 : 1, au = Math.abs(du);
      let Xc = e.X, mode = 'cross';
      if (au < SIDE_MAX) mode = 'side';
      else if (au < SHIFT_MIN) Xc = cx + sg * SHIFT_MIN;
      const hw = UG.HW;
      let z0 = Math.min(e.zlo, -hw), z1 = Math.max(e.zhi, hw);
      if (mode === 'side') { if (e.zhi > 1) { z0 = hw + 9.8; z1 = e.zhi; } else { z1 = -(hw + 9.8); z0 = e.zlo; } }   // starts at the concourse side wall (|v| = 15.8)
      legs.push({ X: Xc, sg, mode, z0: cz + z0, z1: cz + z1, au: Math.abs(Xc - cx) });
    }
    // x-legs: from the stub end out to the farthest cross street (or plan end)
    for (const sg of [-1, 1]) {
      let reach = xmax[sg] > STUB_END + 1 ? xmax[sg] : 0;
      for (const lg of legs) if (lg.mode === 'cross' && lg.sg === sg) reach = Math.max(reach, lg.au);
      if (reach < STUB_END + 1) continue;
      S.ends[sg < 0 ? 'w' : 'e'] = true;
      const a = cx + sg * STUB_END, b = cx + sg * reach;
      S.rects.push({ x0: Math.min(a, b), x1: Math.max(a, b), z0: cz - UG.HW, z1: cz + UG.HW, ax: 'x', open: sg < 0 ? { x1: true } : { x0: true }, id: st.id + ':x' + (sg < 0 ? 'w' : 'e') });
    }
    for (const lg of legs) {
      const r = { x0: lg.X - UG.HW, x1: lg.X + UG.HW, z0: lg.z0, z1: lg.z1, ax: 'z', open: {}, id: st.id + ':z' + Math.round(lg.X), leg: lg };
      if (lg.mode === 'side') {
        if (lg.z0 > cz) { r.open.z0 = true; S.sides.push({ sg: 1, x0: r.x0, x1: r.x1 }); } else { r.open.z1 = true; S.sides.push({ sg: -1, x0: r.x0, x1: r.x1 }); }
      }
      lg.rect = r; S.rects.push(r); S.zlegs.push(r);
    }
    // virtual neighbours (concourse + stubs): not drawn here, they only open the walls that border them
    S.virt.push({ x0: cx - HL - 0.4, x1: cx + HL + 0.4, z0: cz - CWALL, z1: cz + CWALL });
    // stubs: interior reaches 0.4 m past the floor end so that the walls of a cross street starting at the stub end are open towards the stub
    S.virt.push({ x0: cx - STUB_END - 0.4, x1: cx - HL, z0: cz - UG.HW, z1: cz + UG.HW }, { x0: cx + HL, x1: cx + STUB_END + 0.4, z0: cz - UG.HW, z1: cz + UG.HW });
    // footprints (incl. walls) already built by metro.js / S4: floors, roofs and holes of the streets start after them
    S.foot = [S.virt[0], { x0: cx - STUB_END, x1: cx - HL - 0.4, z0: cz - UG.HW - 0.4, z1: cz + UG.HW + 0.4 }, { x0: cx + HL + 0.4, x1: cx + STUB_END, z0: cz - UG.HW - 0.4, z1: cz + UG.HW + 0.4 }];
    if (!S.rects.length && !(u.basementLinks || []).length) continue;

    // ---- exits: stair trenches in cross-road sidewalk strips, entering a z-leg side wall
    const cand = (r, zEnd) => {
      const out = [];
      for (const l of zLines) {
        for (const s of [-1, 1]) {
          const sa = l.c + s * l.t.carriageway / 2, sb = l.c + s * l.t.width / 2, z0 = Math.min(sa, sb), z1 = Math.max(sa, sb);
          if (z0 < r.z0 + 0.6 || z1 > r.z1 - 0.6) continue;
          const sw = z1 - z0, cwid = Math.min(3.0, sw - 0.5), zc = (z0 + z1) / 2;
          for (const e of [-1, 1]) {
            const xa = e > 0 ? r.x1 + UG.WT : r.x0 - UG.WT, xt = xa + e * UG.RUN;
            const foot = { x0: Math.min(xa, xt) - (e > 0 ? 0 : 1.5), x1: Math.max(xa, xt) + (e > 0 ? 1.5 : 0), z0: zc - cwid / 2 - 0.2, z1: zc + cwid / 2 + 0.2 };
            out.push({ r, e, zc, cw: cwid, xa, xt, foot, d: Math.abs(zc - zEnd), lineC: l.c });
          }
        }
      }
      return out;
    };
    const keepOK = (c, strict) => {
      const f = c.foot;
      if (Math.abs(f.x0) > HALF || Math.abs(f.x1) > HALF) return false;
      if (obliqueIn(f.x0 - 1, f.x1 + 1, f.z0 - 1, f.z1 + 1)) return false;   // oblique / curved road (roadsV2): keep the stair trench clear of it
      for (const l of xLines) { const hwx = l.t.width / 2 + 1; if (f.x1 > l.c - hwx && f.x0 < l.c + hwx) return false; }   // never in a crossing road's intersection / sidewalk
      for (const k of trenchRects) if (hit(f, k, 1.2)) return false;
      for (const k of HOLLOW_S4_KEEPOUT) if (hit(f, k, 1.2)) return false;
      for (const k of taken) if (hit(f, k, 1.5)) return false;
      if (hub && hit(f, hub.clear, 1)) return false;
      for (const k of [...L.stations.flatMap((q) => q.rects), ...S.rects]) if (k !== c.r && hit(f, k, 0.5)) return false;
      if (strict) {
        for (const p of piers) if (p.x > f.x0 - p.r - 0.8 && p.x < f.x1 + p.r + 0.8 && p.z > f.z0 - p.r - 0.8 && p.z < f.z1 + p.r + 0.8) return false;
        for (const d of doors) {
          const o = FACE[d.facing] || FACE.south, ex = d.x + o[0] * 8, ez = d.z + o[1] * 8;
          const lane = o[0] === 0 ? { x0: d.x - 1.5, x1: d.x + 1.5, z0: Math.min(d.z, ez), z1: Math.max(d.z, ez) } : { x0: Math.min(d.x, ex), x1: Math.max(d.x, ex), z0: d.z - 1.5, z1: d.z + 1.5 };
          if (hit(f, lane, 0.8)) return false;
        }
      }
      return true;
    };
    for (const r of S.zlegs) {
      const lg = r.leg, jx = Math.abs(lg.z0 - cz) > Math.abs(lg.z1 - cz) ? lg.z0 : lg.z1;
      const ends = [];
      if (Math.abs(r.z0 - cz) > 40) ends.push(r.z0);
      if (Math.abs(r.z1 - cz) > 40) ends.push(r.z1);
      if (!ends.length) ends.push(jx);
      for (const zEnd of ends) {
        const dir = zEnd >= r.z1 - 1e-6 ? 1 : -1;
        let pick = cand(r, zEnd).sort((a, b) => a.d - b.d).find((c) => keepOK(c, true)), relaxed = false;
        if (!pick) {              // no clean spot inside the street: lengthen it (<= 75 m) to the next cross road and try its near sidewalk strip
          const old = r[dir > 0 ? 'z1' : 'z0'], next = zLines.filter((l) => (dir > 0 ? l.c - l.t.carriageway / 2 > old : l.c + l.t.carriageway / 2 < old)).sort((a, b) => dir * (a.c - b.c))[0];
          if (next) {
            r[dir > 0 ? 'z1' : 'z0'] = dir > 0 ? next.c - next.t.carriageway / 2 + 0.7 : next.c + next.t.carriageway / 2 - 0.7;
            if (Math.abs(r[dir > 0 ? 'z1' : 'z0'] - old) <= 75) {
              const zEnd2 = r[dir > 0 ? 'z1' : 'z0'];
              pick = cand(r, zEnd2).sort((a, b) => a.d - b.d).find((c) => keepOK(c, true));
              if (pick) r.extended = true;
            }
            if (!pick) r[dir > 0 ? 'z1' : 'z0'] = old;
          }
        }
        if (!pick) { pick = cand(r, zEnd).sort((a, b) => a.d - b.d).find((c) => keepOK(c, false)); relaxed = !!pick; }
        if (!pick) { S.noExit = (S.noExit || 0) + 1; continue; }
        if (S.exits.some((x) => Math.abs(x.zc - pick.zc) < 0.1 && x.r === pick.r && x.e === pick.e)) continue;
        pick.relaxed = relaxed; pick.id = st.id + ':exit' + S.exits.length;
        S.exits.push(pick); taken.push(pick.foot);
        L.exitRects.push({ x0: pick.foot.x0, x1: pick.foot.x1, z0: pick.foot.z0, z1: pick.foot.z1, id: st.id });
        (r.openings || (r.openings = [])).push({ edge: pick.e > 0 ? 'x1' : 'x0', a: pick.zc - pick.cw / 2, b: pick.zc + pick.cw / 2 });
      }
    }
    // ---- walls: edge intervals not covered by a neighbouring rect / opening, merged per line
    // ---- office basement links: ground lobby + basement lobby + corridor to the street network / concourse
    S.links = [];
    S.concSides = st.id === 'S4' ? [1] : [-1, 1];   // S4's north concourse wall is hand-built around the plaza: only its south wall can open
    for (const link of u.basementLinks || []) {
      const G = lobbyGeometry(plan, link);
      if (L.linkByLot.has(link.lotId)) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'lot already linked to ' + L.linkByLot.get(link.lotId).stationId }); continue; }
      if (!G) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'lot not supported (' + (plan.lots[link.lotId] || {}).use + (plan.lots[link.lotId] && plan.lots[link.lotId].supertall ? ' supertall' : '') + ')' }); continue; }
      const mine = (k) => !(link.entranceId && k.eids && k.eids.includes(link.entranceId));
      const gnd = { x0: G.cutR.x0 - 1, x1: G.cutR.x1 + 1, z0: G.cutR.z0 - 1, z1: G.cutR.z1 + 1 };
      const lane = G.F.rect(G.lc + G.du - 2.2, G.lc + G.du + 2.2, G.zf, G.zf + 8);
      if (st.id === 'S4' || trenchRects.some((k) => mine(k) && hit(lane, k)) || HOLLOW_S4_KEEPOUT.some((k) => hit(lane, k))) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'door lane runs into a metro stair trench (kept)' }); continue; }
      if (trenchRects.some((k) => mine(k) && hit(gnd, k)) || HOLLOW_S4_KEEPOUT.some((k) => hit(gnd, k)) || taken.some((k) => hit(gnd, k))) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'lobby footprint conflicts with a trench / exit' }); continue; }
      const blocks = [];
      for (const q of L.stations.concat([S])) { for (const r of q.rects) blocks.push(footprint(r)); for (const e of q.exits) blocks.push({ x0: e.foot.x0 - 0.5, x1: e.foot.x1 + 0.5, z0: e.foot.z0 - 0.5, z1: e.foot.z1 + 0.5 }); for (const f of q.foot) blocks.push(f); }
      for (const k of trenchRects) if (mine(k)) blocks.push({ x0: k.x0 - 1.2, x1: k.x1 + 1.2, z0: k.z0 - 1.2, z1: k.z1 + 1.2 });
      for (const k of HOLLOW_S4_KEEPOUT) blocks.push({ x0: k.x0 - 1.2, x1: k.x1 + 1.2, z0: k.z0 - 1.2, z1: k.z1 + 1.2 });
      for (const p of piers) if (Math.abs(p.x - G.room.x0) < 140 && Math.abs(p.z - G.room.z0) < 140) blocks.push({ x0: p.x - p.r - 0.6, x1: p.x + p.r + 0.6, z0: p.z - p.r - 0.6, z1: p.z + p.r + 0.6 });   // LRT piers
      if (hub) blocks.push({ x0: hub.clear.x0 - 1, x1: hub.clear.x1 + 1, z0: hub.clear.z0 - 1, z1: hub.clear.z1 + 1 }, { x0: hub.hole.x0 - 1, x1: hub.hole.x1 + 1, z0: hub.hole.z0 - 1, z1: hub.hole.z1 + 1 });
      const roomR = { x0: G.room.x0, x1: G.room.x1, z0: G.room.z0, z1: G.room.z1, ax: (G.room.x1 - G.room.x0 >= G.room.z1 - G.room.z0) ? 'x' : 'z', kind: 'room', open: {}, openings: [] };
      if (blocks.some((b) => hit(footprint(roomR), b)) ) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'basement room blocked' }); continue; }
      if (process_dbg(link)) G.dbg = [];
      const route = routeCorridor(G, S, blocks, HL);
      if (G.dbg && !route) L.skipped.push({ stationId: st.id, lotId: link.lotId, dbg: G.dbg });
      if (route && route.len > 130) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'corridor too long (' + Math.round(route.len) + ' m)' }); continue; }
      if (!route) { L.skipped.push({ stationId: st.id, lotId: link.lotId, reason: 'no corridor route' }); continue; }
      roomR.openings.push({ edge: route.roomOpen.edge, a: route.roomOpen.a, b: route.roomOpen.b });
      const t = route.target;
      if (t.kind === 'rect') (t.rect.openings || (t.rect.openings = [])).push({ edge: t.side, a: t.a, b: t.a + 4 });
      else S.sides.push({ sg: t.sg, x0: t.a, x1: t.a + 4 });
      const rid = st.id + ':L' + link.lotId;
      roomR.id = rid + ':room'; route.rects.forEach((r, i) => { r.id = rid + ':c' + i; });
      S.rects.push(roomR, ...route.rects);
      const info = { link, G, stationId: st.id, room: roomR, corridor: route.rects, route, carve: G.noCarveVisual ? [] : carveRects(G), id: rid, target: t.kind === 'conc' ? 'concourse' : 'street ' + t.rect.id };
      roomR.info = info; roomR.roofHoles = [G.well]; route.rects.forEach((r) => { r.info = info; });
      S.links.push(info); L.links.push(info); L.linkByLot.set(link.lotId, info);
      if (G.kind === 'compound') {   // the podium's plan shop doors inside the lobby span would open scene-cut shop rooms when walking through the lobby door: hand them to the hollow station (ownsDoor in src/hollow/index.js reads door.stationId)
        for (const d of plan.doors) if (d.lotId === link.lotId && d.type === 'shop' && d.x > G.cutR.x0 - 1 && d.x < G.cutR.x1 + 1 && d.z > G.cutR.z0 - 3.5 && d.z < G.cutR.z1 + 3.5) { d.stationId = st.id; d.lobbyGhost = true; }
      }
      if (link.lobby && link.entranceId && st.id !== 'S4') L.routedEntrances.add(link.entranceId);   // S4's trenches are hand-built (metroStation.js): kept
      const w2 = G.F.rect(G.lc + G.du - 2.2, G.lc + G.du + 2.2, G.zf, G.zf + 8);
      L.doorRects.push({ x0: w2.x0, x1: w2.x1, z0: w2.z0, z1: w2.z1, id: st.id });
    }
    // ---- 中央站 hub hall stair (src/hollow/city/public.js via lots.js hubOpening): roof hole + clear zone in the street under it
    if (hub) for (const r of S.rects) {
      if (r.kind === 'corr' || r.kind === 'room') continue;
      if (hit(hub.clear, r)) { (r.hubClear || (r.hubClear = [])).push(hub.clear); S.hub = hub; }
      if (hit(hub.hole, r)) (r.roofHoles || (r.roofHoles = [])).push(hub.hole);
    }
    S.walls = wallIntervals(S);
    L.stations.push(S); L.byId.set(S.id, S);
  }
  return L;
}

/** wall intervals along every rect edge: { ax: 'x'|'z' (direction the wall runs), c: line coordinate, lo, hi, inw: +1|-1 (interior side), lc, hc (corner flags) } */
function wallIntervals(S) {
  const all = [...S.rects, ...S.virt];
  const lines = new Map();
  for (const r of S.rects) {
    for (const side of ['x0', 'x1', 'z0', 'z1']) {
      if (r.open && r.open[side]) continue;
      const alongX = side[0] === 'z', c = r[side], lo = alongX ? r.x0 : r.z0, hi = alongX ? r.x1 : r.z1;
      const cov = [];
      for (const o of all) {
        if (o === r) continue;
        const [c0, c1] = alongX ? [o.z0, o.z1] : [o.x0, o.x1], [a0, a1] = alongX ? [o.x0, o.x1] : [o.z0, o.z1];
        if (c > c0 + 1e-6 && c < c1 - 1e-6) cov.push([a0, a1]);
      }
      for (const op of r.openings || []) if (op.edge === side) cov.push([op.a, op.b]);
      cov.sort((p, q) => p[0] - q[0]);
      let cur = lo; const out = [];
      for (const [a, b] of cov) { if (a > cur + 1e-6) out.push([cur, Math.min(a, hi)]); cur = Math.max(cur, b); if (cur >= hi) break; }
      if (cur < hi - 1e-6) out.push([cur, hi]);
      const inw = side.endsWith('0') ? 1 : -1;
      for (const [a, b] of out) {
        if (b - a < 1e-3) continue;
        const key = (alongX ? 'x' : 'z') + ':' + c.toFixed(2) + ':' + inw;
        let arr = lines.get(key); if (!arr) lines.set(key, arr = []);
        const o0 = alongX ? r.open && r.open.x0 : r.open && r.open.z0, o1 = alongX ? r.open && r.open.x1 : r.open && r.open.z1;
        arr.push({ corr: r.kind === 'corr' || r.kind === 'room', ax: alongX ? 'x' : 'z', c, inw, lo: a, hi: b, lc: Math.abs(a - lo) < 1e-6 && !o0, hc: Math.abs(b - hi) < 1e-6 && !o1 });
      }
    }
  }
  const res = [];
  for (const arr of lines.values()) {
    arr.sort((p, q) => p.lo - q.lo);
    let cur = null;
    for (const w of arr) {
      if (cur && w.lo <= cur.hi + 1e-6) { if (w.hi > cur.hi) { cur.hi = w.hi; cur.hc = w.hc; } cur.corr = cur.corr && w.corr; } else { if (cur) res.push(cur); cur = { ...w }; }
    }
    if (cur) res.push(cur);
  }
  return res;
}
