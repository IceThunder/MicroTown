// =====================================================================
//  Street furniture: street lights, traffic signals, utility poles +
//  wires, street trees, vending machines, bus stops, guard rails, and
//  night light pools. Everything is InstancedMesh, split into ~480 m
//  tiles (one InstancedMesh per part per tile) and registered with ctx.lod.
//  Traffic signals read the shared timing from ctx.signals.
//  Sidewalk top = LEVELS.sidewalk.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, hash2 } from '../core/rng.js';
import { getRegion } from '../core/region.js';
import { hollowShopLots } from '../hollow/lots.js';
import { metroEntranceRects } from '../hollow/city/metro.js';
import { HOLLOW_S4_KEEPOUT } from '../hollow/samples/metroStationInfo.js';
import { buildChains, poseAt, roadAt, intervalSet } from './curves.js';
import { distToRiver } from '../plan/cityPlan.js';
import { planRoadSigns, GANTRY_D, ADVANCE_D } from '../signage/roadSignPlan.js';

const LANE_W = 3.0, LANE_D = 8.0;      // walk-in lane of a hollow shop door: same numbers as src/hollow/city/shops.js
const LANE_OUT = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };
const KEY_CELL = 16;

const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TILE = 960; // supervisor: 960 m tiles halve draw calls (was 480)
const POOL_Y = 0.25;

// Orthonormal frame [X, Y, Z] (right-handed) with the given local X axis.
function frameX(x) {
  const X = x.clone().normalize();
  return [X, UP.clone(), new THREE.Vector3().crossVectors(X, UP).normalize()];
}
// Orthonormal frame with the given local Z (front) axis.
function frameZ(z) {
  const Z = z.clone().normalize();
  return [new THREE.Vector3().crossVectors(UP, Z).normalize(), UP.clone(), Z];
}
// Instance matrix from a frame, position and optional per-axis scale.
function mat(frame, pos, sx = 1, sy = 1, sz = 1) {
  const [X, Y, Z] = frame;
  const m = new THREE.Matrix4().makeBasis(
    X.clone().multiplyScalar(sx), Y.clone().multiplyScalar(sy), Z.clone().multiplyScalar(sz));
  m.setPosition(pos);
  return m;
}
const IDENTITY_FRAME = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];

// Warm radial gradient used for the night light pools.
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,222,160,1)');
  grd.addColorStop(0.35, 'rgba(255,196,120,0.45)');
  grd.addColorStop(0.7, 'rgba(255,180,100,0.12)');
  grd.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildStreetProps(ctx) {
  const RIGHT = getRegion().drivingSide !== 'left';   // right-hand traffic: kerb on the driver's right
  const { plan, terrainHeight } = ctx;
  const SW_Y = plan.LEVELS.sidewalk;
  const SEED = plan.seed;
  const HALF = plan.HALF ?? 1920;
  const ok = (x, z) => terrainHeight(x, z) >= -0.1;

  const ixMap = new Map(plan.intersections.map(i => [i.id, i]));
  const roadsAt = (ixId) => (ixMap.get(ixId)?.roads ?? []).map(id => plan.roads[id]);

  // Distance from an intersection centre (along the road) that props must keep.
  // Clears the cross road's full width plus 1 m, never less than 8 m.
  function clearAt(road, ixId) {
    let c = 8;
    for (const r of roadsAt(ixId)) if (r !== road && Math.abs(dirOf(r).x * dirOf(road).x + dirOf(r).z * dirOf(road).z) < 0.7) c = Math.max(c, r.width / 2 + 1);   // crossing roads only (by direction, not axis)
    return c;
  }
  const clearA = (r) => clearAt(r, r.from);
  const clearB = (r) => clearAt(r, r.to);

  // unit a->b of a road (v2 field, falls back to the chord)
  const dirOf = (road) => road.dir || (() => { const L = Math.hypot(road.b.x - road.a.x, road.b.z - road.a.z) || 1; return { x: (road.b.x - road.a.x) / L, z: (road.b.z - road.a.z) / L }; })();
  // Side normal of a road: the a->b normal (-dz, dx) flipped so that its x + z component is positive, i.e. side +1 = south
  // for east-west roads and east for north-south roads (same sides as the old grid code); never branches on axis.
  const sideNormal = (road) => { const d = dirOf(road); let nx = -d.z, nz = d.x; if (nx + nz < 0) { nx = -nx; nz = -nz; } return { nx: nx + 0, nz: nz + 0 }; };

  // Point on road at distance s from end a, offset o toward side (+1 / -1); outward normal n = side * sideNormal.
  function pt(road, s, o, side) {
    const { x: dx, z: dz } = dirOf(road), sn = sideNormal(road);
    const nx = sn.nx * side, nz = sn.nz * side;
    return { x: road.a.x + dx * s + nx * o, z: road.a.z + dz * s + nz * o, dx, dz, nx, nz };
  }
  // Inward (toward road centre) unit vector for a point returned by pt().
  const inward = (p) => V(-p.nx, 0, -p.nz);

  // Stations along a road between the two intersection clearances.
  function stations(road, spacing, phase) {
    const out = [];
    const cA = clearA(road), cB = clearB(road), L = road.length;
    for (let s = cA + phase; s <= L - cB; s += spacing) out.push(s);
    return out;
  }
  const phaseOf = (road, spacing, salt) => hash2(road.id, salt, SEED) * spacing;

  // roadsV2 (RFC 0001 P5): elevated roads (bridge / viaduct / ramp decks) are NOT street-level roads: grid furniture skips them,
  // the V2 sections below (deck lights, ramp trees ...) handle them. With the flag off grade() is always true (output unchanged).
  const V2 = !!plan.roadsV2;
  const grade = (r) => !V2 || !r.structure || r.structure === 'grade';
  const arterialish = (r) => !r.isBridge && grade(r) && (r.type === 'arterial' || r.type === 'avenue');

  // ------------------------------------------------------------------
  // Keep-out zones: (a) station stair trenches (+1 m margin), (b) the 3 m x 8 m walk-in lane in front of every hollow shop door.
  // Door positions are the runtime plan.doors that buildings.js moved to the facade centre (streetProps runs after buildings).
  // `hit(x, z, pad)` = a prop of half-size `pad` at (x,z) would sit in a zone; `free()` shifts a kerb prop along the road until it is clear.
  // ------------------------------------------------------------------
  const KEEP = [], keepGrid = new Map();
  const addKeep = (r, margin) => {
    const q = { x0: r.x0 - margin, x1: r.x1 + margin, z0: r.z0 - margin, z1: r.z1 + margin };
    KEEP.push(q);
    for (let i = Math.floor(q.x0 / KEY_CELL); i <= Math.floor(q.x1 / KEY_CELL); i++) for (let j = Math.floor(q.z0 / KEY_CELL); j <= Math.floor(q.z1 / KEY_CELL); j++) {
      const k = i + ',' + j; let a = keepGrid.get(k); if (!a) keepGrid.set(k, a = []); a.push(q);
    }
  };
  // roadsV2: piers, embankment walls and low parapets of the new decks / ramps (registered by roads/viaducts.js, built before this module)
  if (plan.roadsV2) for (const b of ctx.colliders || []) {
    if ((b.role === 'pier' || b.role === 'wall' || b.role === 'rail' || b.role === 'lrtPier') && b.y0 < 3.5 && b.y1 > 0.2) addKeep({ x0: b.minX, x1: b.maxX, z0: b.minZ, z1: b.maxZ }, 0.6);
  }
  try { for (const r of metroEntranceRects(plan)) addKeep(r, 1); for (const r of HOLLOW_S4_KEEPOUT) addKeep(r, 1); } catch (e) { console.warn('[streetProps] trench keep-out', e); }
  let nLanes = 0;
  for (const doors of hollowShopLots(plan).values()) for (const d of doors) {
    const o = LANE_OUT[d.facing] || LANE_OUT.south, ex = d.x + o[0] * LANE_D, ez = d.z + o[1] * LANE_D, W = LANE_W / 2;
    addKeep(o[0] === 0 ? { x0: d.x - W, x1: d.x + W, z0: Math.min(d.z, ez), z1: Math.max(d.z, ez) } : { x0: Math.min(d.x, ex), x1: Math.max(d.x, ex), z0: d.z - W, z1: d.z + W }, 0);
    nLanes++;
  }
  const hit = (x, z, pad) => {
    if (V2) {   // roadsV2: look in every grid cell the padded point touches (the legacy single-cell lookup missed lanes that end just across a cell border)
      for (let i = Math.floor((x - pad) / KEY_CELL); i <= Math.floor((x + pad) / KEY_CELL); i++) for (let j = Math.floor((z - pad) / KEY_CELL); j <= Math.floor((z + pad) / KEY_CELL); j++) {
        const a = keepGrid.get(i + ',' + j); if (!a) continue;
        for (const q of a) if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return true;
      }
      return false;
    }
    const a = keepGrid.get(Math.floor(x / KEY_CELL) + ',' + Math.floor(z / KEY_CELL)); if (!a) return false;
    for (const q of a) if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return true;
    return false;
  };
  const SHIFTS = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3, 3.5, -3.5, 4, -4];
  // kerb prop: point at station s, shifted along the road (|shift| <= maxShift) to the nearest spot clear of the keep-out zones; null if none
  function free(road, s, o, side, pad, lo, hi, maxShift = 4) {
    for (const d of SHIFTS) {
      if (Math.abs(d) > maxShift) break;
      const s2 = s + d; if (s2 < lo || s2 > hi) continue;
      const p = pt(road, s2, o, side);
      if (!hit(p.x, p.z, pad)) return p;
    }
    return null;
  }

  // ------------------------------------------------------------------
  // Tiling: every instance goes into the ~480 m tile holding its position.
  // place() returns an entry; emit() later creates one InstancedMesh per
  // (tile, part) and fills entry.mesh / entry.i (used for signal lenses).
  // ------------------------------------------------------------------
  let v2dropped = 0;
  const tiles = new Map(); // "tx,tz" -> { [part]: entry[] }
  const WHITE = new THREE.Color(1, 1, 1);
  const COL = {
    metal: new THREE.Color(0x8d939a), wood: new THREE.Color(0x6e5238), sig: new THREE.Color(0x1d2126),
    shelter: new THREE.Color(0x9aa4ae), sign: new THREE.Color(0x1f5aa6), rail: new THREE.Color(0xaab3bb),
    trunk: new THREE.Color(0x5a4634), white: WHITE,
    lamp: new THREE.Color(0xfff1cf), panel: new THREE.Color(0x9fd8ff), glass: new THREE.Color(0xb9dcea),
  };
  const tileKey = (x, z) => Math.floor((x + HALF) / TILE) + ',' + Math.floor((z + HALF) / TILE);
  // roadsV2: a ground-level prop never stands on asphalt (grade / ramp carriageway below 1 m) of a road other than `ownRoads`
  // (roadQuery surface test, not a fixed offset; median is allowed: barriers and masts live there). Flag off: never runs.
  let ownRoads = null;
  const onPave = (x, z) => {
    for (const o of ctx.roadQuery.surfacesAt(x, z)) if (o.type === 'carriageway' && o.y < 1.0 && !(ownRoads && ownRoads.has(o.roadId))) return true;
    return false;
  };
  const droppedEntry = () => ({ m: null, c: null, mesh: null, i: -1 });
  function place(part, x, z, m, c = null) {
    if (V2 && ctx.roadQuery && part !== 'lens' && part !== 'pool' && m.elements[13] < 2 && onPave(x, z)) { v2dropped++; return droppedEntry(); }
    const k = tileKey(x, z);
    let t = tiles.get(k);
    if (!t) tiles.set(k, t = {});
    const e = { m, c, mesh: null, i: -1 };
    (t[part] ??= []).push(e);
    return e;
  }

  // ------------------------------------------------------------------
  // 0. Bus stops (on arterials, every ~400 m along each line)
  // ------------------------------------------------------------------
  const stops = []; // {x, z, I}
  {
    const lines = new Map();
    for (const r of plan.roads) {
      if (r.type !== 'arterial' || !grade(r)) continue;
      const d = dirOf(r), sn = sideNormal(r);
      const key = Math.round(Math.abs(d.x) * 1e3) + ',' + Math.round(Math.abs(d.z) * 1e3) + ':' + Math.round((r.a.x * sn.nx + r.a.z * sn.nz) * 100);   // collinear segments form one line
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push(r);
    }
    for (const rs of lines.values()) {
      rs.sort((p, q) => (p.a.x * dirOf(p).x + p.a.z * dirOf(p).z) - (q.a.x * dirOf(q).x + q.a.z * dirOf(q).z));
      let S0 = 0, cursor = 200, idx = 0;
      for (const r of rs) {
        const L = r.length, cA = clearA(r), cB = clearB(r);
        while (cursor < S0 + L) {
          const s = cursor - S0;
          const side = idx % 2 === 0 ? 1 : -1;
          const p = r.isBridge ? pt(r, s, r.carriageway / 2 + 1.5, side) : (free(r, s, r.carriageway / 2 + 1.5, side, 2.4, cA, L - cB, 8) || pt(r, s, r.carriageway / 2 + 1.5, side));
          if (!r.isBridge && s >= cA && s <= L - cB && ok(p.x, p.z) && !hit(p.x, p.z, 2.4)) {
            // sign pole goes at the upstream end of the stop: travel dir T has the kerb (outward normal n) on its
            // right (right-hand traffic) or left; the shelter geometry puts the pole at local -X = -(I.z, -I.x)
            const nx = p.nx, nz = p.nz, T = RIGHT ? [nz, -nx] : [-nz, nx];
            const X = [-nz, nx];                                  // local +X of frameZ(inward) = (I.z, -I.x) with I = -n
            stops.push({ x: p.x, z: p.z, I: inward(p), mirror: X[0] * T[0] + X[1] * T[1] < 0 });
            cursor += 400; idx++;
          } else {
            cursor += 25;
          }
        }
        S0 += L;
      }
    }
  }
  for (const s of stops) {
    const m = mat(frameZ(s.I), V(s.x, SW_Y, s.z));
    place(s.mirror ? 'shelterR' : 'shelter', s.x, s.z, m, COL.shelter);
    place('shelterGlass', s.x, s.z, m, COL.glass);
    place(s.mirror ? 'stopSignR' : 'stopSign', s.x, s.z, m, COL.sign);
  }
  const stopC = stops.map(s => [s.x, s.z]);
  const inStop = (x, z) => stopC.some(([a, b]) => (x - a) * (x - a) + (z - b) * (z - b) < 16);

  // Light pool: flat quad at POOL_Y, diameter D (m), brightness k (0..1).
  const addPool = (x, z, D, k) =>
    place('pool', x, z, mat(IDENTITY_FRAME, V(x, POOL_Y, z), D, 1, D), new THREE.Color(k, k, k));

  // ------------------------------------------------------------------
  // 1. Street lights (arterials + avenues, both sides, every ~30 m)
  // ------------------------------------------------------------------
  for (const r of plan.roads) {
    if (!arterialish(r)) continue;
    const o = r.carriageway / 2 + 0.6;
    for (const side of [-1, 1]) {
      for (const s of stations(r, 30, phaseOf(r, 30, 11 + side))) {
        const p = free(r, s, o, side, 0.5, clearA(r), r.length - clearB(r), 5);
        if (!p || !ok(p.x, p.z) || inStop(p.x, p.z)) continue;
        const I = inward(p);
        const fr = frameX(I);
        const base = V(p.x, SW_Y, p.z);
        place('lpole', p.x, p.z, mat(fr, base), COL.metal);
        place('lhead', p.x, p.z, mat(fr, base), COL.lamp);
        addPool(p.x + I.x * 1.5, p.z + I.z * 1.5, 20, 1.0);
      }
    }
  }

  // ------------------------------------------------------------------
  // 2. Traffic signals (Japanese horizontal 3-lamp heads on corner poles)
  //    Only at ctx.signals.has(ix.id) intersections. Each head remembers
  //    its intersection and the axis it controls ('z' N-S, 'x' E-W).
  //    corner: sx,sz (±1) ; g: 0 = N-S heads, 1 = E-W heads ; I = arm direction
  // ------------------------------------------------------------------
  // One mast per (approach, side): a pole on a far-side corner of the junction with an arm over the road and a
  // head facing back at the approaching traffic. Left-hand traffic (Japan): far-left corner only. Right-hand
  // traffic (China / US): far-RIGHT corner (primary) plus far-LEFT corner (secondary head).
  // dir = travel direction of the approach (world x/z), lat = lateral side of the pole (+1 = right of travel).
  const APPROACHES = [
    { dir: [0, -1], axis: 'z' }, { dir: [0, 1], axis: 'z' },   // northbound, southbound
    { dir: [1, 0], axis: 'x' }, { dir: [-1, 0], axis: 'x' },   // eastbound, westbound
  ];
  const POLE_SIDES = RIGHT ? [1, -1] : [-1]; // right of travel = (-tz, tx)
  const CORNERS = [];
  for (const ap of APPROACHES) for (const lat of POLE_SIDES) {
    const [tx, tz] = ap.dir, rx = -tz, rz = tx;                   // right of travel
    // corner offset = far along dir + lat * right: signs of x / z components
    const sx = Math.sign(tx * 1 + lat * rx), sz = Math.sign(tz * 1 + lat * rz);
    CORNERS.push({ sx, sz, axis: ap.axis, I: [-lat * rx, 0, -lat * rz], face: [-tx, 0, -tz] });
  }
  // lens colours (linear, x4 so lit lenses pass the bloom threshold); off = near-black
  const OFF = new THREE.Color(0.03, 0.03, 0.03);
  const LIT = [
    new THREE.Color(1.0, 0.12, 0.06).multiplyScalar(4), // k0 red
    new THREE.Color(1.0, 0.62, 0.08).multiplyScalar(4), // k1 yellow
    new THREE.Color(0.1, 1.0, 0.35).multiplyScalar(4),  // k2 green
  ];
  const STATE_K = { red: 0, yellow: 1, green: 2 };
  const heads = []; // { ixId, axis, lens: [entry x3], st }
  for (const ix of plan.intersections) {
    if (!ctx.signals.has(ix.id)) continue;
    const rs = roadsAt(ix.id);
    const xr = rs.find(r => Math.abs(dirOf(r).x) >= Math.abs(dirOf(r).z)), zr = rs.find(r => Math.abs(dirOf(r).z) > Math.abs(dirOf(r).x));   // E-W / N-S leg by direction
    if (!xr || !zr) continue;
    const cwNS = zr.carriageway, cwEW = xr.carriageway;
    for (const c of CORNERS) {
      let px = ix.x + c.sx * (cwNS / 2 + 1), pz = ix.z + c.sz * (cwEW / 2 + 1);
      if (hit(px, pz, 0.5)) {          // corner pole inside a station stair trench / shop lane: slide it away from the junction along the kerb
        const x0 = px, z0 = pz; let found = false;
        for (let d = 0.5; d <= 8 && !found; d += 0.5) for (const [dx, dz] of [[c.sx * d, 0], [0, c.sz * d]]) if (!hit(x0 + dx, z0 + dz, 0.5)) { px = x0 + dx; pz = z0 + dz; found = true; break; }
        if (!found) { px = x0; pz = z0; }
      }
      if (!ok(px, pz)) continue;
      const I = V(...c.I);
      const fr = frameX(I);
      const base = V(px, SW_Y, pz);
      place('sigBody', px, pz, mat(fr, base), COL.sig);
      const F = fr[2], fs = F.x * c.face[0] + F.z * c.face[2] >= 0 ? 0.17 : -0.17; // lens on the side that faces the approach
      const head = { ixId: ix.id, axis: c.axis, lens: [], st: null };
      [-0.3, 0, 0.3].forEach((ox, k) => {
        const lp = base.clone().addScaledVector(I, 2.2 + ox).add(V(0, 5.1, 0)).addScaledVector(F, fs);
        head.lens.push(place('lens', lp.x, lp.z, mat(fr, lp), OFF.clone()));
      });
      heads.push(head);
    }
  }

  // ------------------------------------------------------------------
  // 3. Utility poles (電柱) on street-type roads, every ~25 m, one side,
  //    crossarm + sagging wires between consecutive poles. Each pole also
  //    carries a small street lamp over the road (+ a light pool).
  // ------------------------------------------------------------------
  const wireBuckets = new Map();
  const addWire = (A, B) => {
    const sag = 0.012 * A.distanceTo(B);
    const k = tileKey(A.x, A.z);
    let arr = wireBuckets.get(k);
    if (!arr) wireBuckets.set(k, arr = []);
    let prev = null;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const p = new THREE.Vector3().lerpVectors(A, B, t);
      p.y -= sag * 4 * t * (1 - t);
      if (prev) arr.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
  };
  for (const r of plan.roads) {
    if (r.isBridge || r.type !== 'street') continue;
    const side = hash2(r.id, 21, SEED) > 0.5 ? 1 : -1;
    const o = r.carriageway / 2 + 0.9;
    const sn = sideNormal(r), Xw = V(sn.nx, 0, sn.nz); // crossarm runs across the road
    const fr = frameX(Xw);
    let prev = null;
    for (const s of stations(r, 25, phaseOf(r, 25, 25))) {
      const p = pt(r, s, o, side);
      if (!ok(p.x, p.z)) { prev = null; continue; }
      if (hit(p.x, p.z, 0.5)) continue;          // trench / shop lane: drop this pole, the wires span over the gap
      const cur = V(p.x, SW_Y, p.z);
      place('utilPole', p.x, p.z, mat(fr, cur), COL.wood);
      const I = inward(p);
      const lf = frameX(I);
      place('utilArm', p.x, p.z, mat(lf, cur), COL.metal);
      place('utilHead', p.x, p.z, mat(lf, cur), COL.lamp);
      addPool(p.x + I.x * 2.2, p.z + I.z * 2.2, 14, 0.6);
      if (prev) {
        for (const off of [-0.9, 0, 0.9]) {
          const A = prev.clone().addScaledVector(Xw, off).add(V(0, 8.35, 0));
          const B = cur.clone().addScaledVector(Xw, off).add(V(0, 8.35, 0));
          addWire(A, B);
        }
      }
      prev = cur;
    }
  }

  // ------------------------------------------------------------------
  // 4. Street trees (arterial + avenue sidewalks, every ~15 m)
  // ------------------------------------------------------------------
  for (const r of plan.roads) {
    if (!arterialish(r)) continue;
    const o = r.carriageway / 2 + r.sidewalk * 0.55;
    for (const side of [-1, 1]) {
      for (const s of stations(r, 15, phaseOf(r, 15, 41 + side))) {
        const p = free(r, s, o, side, 0.7, clearA(r), r.length - clearB(r), 3);
        if (!p || !ok(p.x, p.z) || inStop(p.x, p.z)) continue;
        const h1 = hash2(Math.round(p.x), Math.round(p.z), SEED);
        const h2 = hash2(Math.round(p.z) + 9, Math.round(p.x) - 3, SEED + 1);
        const h3 = hash2(Math.round(p.x) + 5, Math.round(p.z) + 2, SEED + 2);
        const a = h1 * Math.PI * 2;
        const sc = 0.85 + 0.35 * h2;
        const m = mat(frameX(V(Math.cos(a), 0, Math.sin(a))), V(p.x, SW_Y, p.z), sc, sc, sc);
        place('trunk', p.x, p.z, m, COL.trunk);
        // ginkgo (yellow-green) to zelkova (deep green) mix
        place('crown', p.x, p.z, m, new THREE.Color().setHSL(0.17 + 0.12 * h2, 0.42 + 0.2 * h3, 0.28 + 0.12 * h1));
      }
    }
  }

  // ------------------------------------------------------------------
  // 5. Vending machines (~400 on sidewalks of all road types)
  // ------------------------------------------------------------------
  const vendCand = [];
  for (const r of plan.roads) {
    if (r.isBridge || !grade(r)) continue;
    const o = r.width / 2 - 0.5;
    for (const side of [-1, 1]) {
      for (const s of stations(r, 12, phaseOf(r, 12, 61 + side))) {
        const p = free(r, s, o, side, 1.0, 0, r.length, 4);
        if (!p || !ok(p.x, p.z) || inStop(p.x, p.z)) continue;
        vendCand.push({ p, I: inward(p) });
      }
    }
  }
  const vrng = mulberry32(SEED ^ 0x5a5a);
  const VEND_N = Math.min(400, vendCand.length);
  for (let i = 0; i < VEND_N; i++) { // partial Fisher-Yates
    const j = i + Math.floor(vrng() * (vendCand.length - i));
    [vendCand[i], vendCand[j]] = [vendCand[j], vendCand[i]];
  }
  const vendPalette = [0xd6322b, 0x2a5fb0, 0xe9e9ec, 0x2e8b57, 0xe8b020, 0x7a3fa0, 0xf2f2f2, 0x1f7f9a];
  for (let i = 0; i < VEND_N; i++) {
    const { p, I } = vendCand[i];
    const m = mat(frameZ(I), V(p.x, SW_Y, p.z));
    place('vendBody', p.x, p.z, m, new THREE.Color(vendPalette[Math.floor(vrng() * vendPalette.length)]));
    place('vendPanel', p.x, p.z, m, COL.panel);
  }

  // ------------------------------------------------------------------
  // 6. Guard rails on a few arterial edges
  // ------------------------------------------------------------------
  for (const r of plan.roads) {
    if (r.isBridge || r.type !== 'arterial' || !grade(r) || hash2(r.id, 5, SEED) > 0.22) continue;
    const side = hash2(r.id, 6, SEED) < 0.5 ? -1 : 1;
    const o = r.carriageway / 2 + 0.3;
    const s0 = clearA(r) + 1, s1 = r.length - clearB(r) - 1;
    if (s1 - s0 < 4) continue;
    const p0 = pt(r, s0, o, side), p1 = pt(r, s1, o, side), pm = pt(r, (s0 + s1) / 2, o, side);
    if (!ok(p0.x, p0.z) || !ok(p1.x, p1.z) || !ok(pm.x, pm.z)) continue;
    const dir = V(p1.x - p0.x, 0, p1.z - p0.z);
    const fr = frameX(dir);
    // split into runs of free 2 m segments: the rail stops at trench strips and shop walk-in lanes
    let runStart = null, last = s0;
    const closeRun = (sEnd) => {
      if (runStart === null || sEnd - runStart < 1) { runStart = null; return; }
      const a0 = pt(r, runStart, o, side), a1 = pt(r, sEnd, o, side);
      const len = Math.hypot(a1.x - a0.x, a1.z - a0.z);
      place('railBeam', (a0.x + a1.x) / 2, (a0.z + a1.z) / 2, mat(fr, V((a0.x + a1.x) / 2, SW_Y, (a0.z + a1.z) / 2), len, 1, 1), COL.rail);
      for (let q = runStart; q <= sEnd + 1e-6; q += 2) { const w = pt(r, Math.min(q, sEnd), o, side); place('railPost', w.x, w.z, mat(fr, V(w.x, SW_Y, w.z)), COL.rail); }
      runStart = null;
    };
    for (let s = s0; s < s1; s += 2) {
      const e = Math.min(s + 2, s1), m = pt(r, (s + e) / 2, o, side);
      const blocked = hit(m.x, m.z, 1.2);
      if (blocked) closeRun(last); else if (runStart === null) runStart = s;
      last = e;
    }
    closeRun(last);
  }

  // ==================================================================
  //  roadsV2 (RFC 0001 P5, issue #54): furniture that FOLLOWS the new curved roads.
  //  Everything below runs only with plan.roadsV2 and is appended AFTER the grid sections, so with the flag off the instance lists
  //  are byte-identical. Chains (props/curves.js) are spaced by arc length; every ground prop is tested against roadQuery
  //  (never on a carriageway / median, never under a deck), the gore noses, the piers / walls (keep-out grid) and the shop lanes.
  // ==================================================================
  const v2 = { lights: 0, trees: 0, deckLights: 0, rails: 0, heads: 0, rampTrees: 0, skipped: 0 };
  const rq = ctx.roadQuery;
  const sideLightsS = new Map();
  if (V2 && rq) {
    const nodes = plan.intersections;
    const clampS = (c, S) => Math.max(0, Math.min(c.len - 1e-3, S));
    const noses = nodes.filter(n => n.roads.length && (n.kind === 'diverge' || n.kind === 'merge'));
    const nearNose = (x, z, m) => { for (const n of noses) if (Math.abs(n.x - x) < m && Math.abs(n.z - z) < m && Math.hypot(n.x - x, n.z - z) < m) return true; return false; };
    // trunk on the sidewalk only (grade sidewalk surface or nothing); crown ring: nothing elevated overhead (overhanging a carriageway is fine)
    const trunkFree = (x, z) => { for (const o of rq.surfacesAt(x, z)) if (o.structure !== 'grade' || o.type !== 'sidewalk') return false; return true; };
    const crownFree = (x, z, R) => {
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; for (const o of rq.surfacesAt(x + Math.cos(a) * R, z + Math.sin(a) * R)) if (o.structure !== 'grade') return false; }
      return true;
    };
    // roadsV2: a deck pole stands on its own deck's edge line by design. It is rejected only by a carriageway of a DIFFERENT road (`own` = the
    // chain's road ids) whose surface lies at a height between the pole base and its top, within 0.5 m of the 9-point footprint.
    // Split layers (surfacesAt(x, z, true)) so a ramp next to a deck does not hide the deck surface.
    const footprintOnRoad = (x, y, z, h, own) => {
      for (let k = -1; k <= 1; k++) for (let l = -1; l <= 1; l++) for (const o of rq.surfacesAt(x + k * 0.5, z + l * 0.5, true)) if (o.type === 'carriageway' && !own.has(o.roadId) && o.y > y - 0.3 && o.y < y + h) return true;
      return false;
    };
    const deckAbove = (x, z, g) => { for (const o of rq.surfacesAt(x, z)) if (o.structure !== 'grade' && o.y > g + 1.5) return true; return false; };
    const armOf = (n, r) => (r.from === n.id ? { x: r.dir.x, z: r.dir.z } : { x: -r.dir.x, z: -r.dir.z });
    // light-pool variant that follows the deck height
    const poolAt = (x, y, z, D, k) => place('pool', x, z, mat(IDENTITY_FRAME, V(x, y + 0.07, z), D, 1, D), new THREE.Color(k, k, k));
    const treeAt = (x, y, z) => {
      const h1 = hash2(Math.round(x), Math.round(z), SEED), h2 = hash2(Math.round(z) + 9, Math.round(x) - 3, SEED + 1), h3 = hash2(Math.round(x) + 5, Math.round(z) + 2, SEED + 2);
      const a = h1 * Math.PI * 2, sc = 0.85 + 0.35 * h2;
      const m = mat(frameX(V(Math.cos(a), 0, Math.sin(a))), V(x, y, z), sc, sc, sc);
      place('trunk', x, z, m, COL.trunk);
      place('crown', x, z, m, new THREE.Color().setHSL(0.17 + 0.12 * h2, 0.42 + 0.2 * h3, 0.28 + 0.12 * h1));
    };

    // W-beam along a curve: one 2 m beam + post per piece (a long oblique beam would become one huge derived collider box)
    const railRun = (poseOf, S0, S1, y0) => {
      const n = Math.max(1, Math.ceil((S1 - S0) / 2));
      let a = poseOf(S0);
      for (let k = 1; k <= n; k++) {
        const b = poseOf(S0 + (S1 - S0) * k / n), len = Math.hypot(b.x - a.x, b.z - a.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        const fr = frameX(V(b.x - a.x, 0, b.z - a.z)), y = y0 ?? a.y;
        if (!onPave(a.x, a.z) && !onPave(b.x, b.z)) place('railBeam', mx, mz, mat(fr, V(mx, y, mz), len, 1, 1), COL.rail);
        place('railPost', a.x, a.z, mat(fr, V(a.x, y, a.z)), COL.rail);
        a = b;
      }
      const fr = frameX(V(1, 0, 0)); place('railPost', a.x, a.z, mat(fr, V(a.x, y0 ?? a.y, a.z)), COL.rail);
    };
    // ---- 7. boulevards: lights, trees, kerb rails and median barriers, spaced by arc length along the whole curved chain ----
    // P4: the walking lane of a boulevard sidewalk must stay >= 2.5 m: every pole / trunk sits in the 0.3-1.4 m kerb band (5 m sidewalk => >= 3.5 m free)
    const exitAt = new Map(planRoadSigns(plan, getRegion().drivingSide).exits.map(e => [e.nodeId, e]));   // exit sign sites (signage/roadSigns.js): keep trees / lamps out of them
    for (const ch of buildChains(plan, r => r.kind === 'boulevard' && grade(r))) {
      const cid = Number(ch.id) || 0, c = ch.curve;
      const excl = [];
      for (const nd of ch.nodes) {
        const n = nodes[nd.id];
        if (n.kind === 'tee') {
          for (const rid of n.roads) {
            const r = plan.roads[rid]; if (r.kind === 'boulevard') continue;
            const arm = armOf(n, r), [tx, tz] = c.tangent(clampS(c, nd.S)), sin = Math.abs(arm.x * tz - arm.z * tx);
            const e = (r.width / 2) / Math.max(sin, 0.45) + 3;
            excl.push([nd.S - e, nd.S + e]);
          }
        } else if (n.kind === 'diverge' || n.kind === 'merge') { excl.push([nd.S - 12, nd.S + 12]); }
        else if (n.kind === 'gate') excl.push([nd.S - 12, nd.S + 12]);
        else if (n.kind === 'grid' || n.kind === 'grade' || n.kind == null) excl.push([nd.S - 20, nd.S + 20]);
        const ex = exitAt.get(nd.id);
        if (ex) for (const [d, h] of [[GANTRY_D, 7], [ADVANCE_D, 9]]) { const sc = nd.S - ex.sigma * d; excl.push([sc - h, sc + h]); }
      }
      const blocked = intervalSet(excl);
      const lightsS = { 1: [], '-1': [] };
      // street lights: both sides, staggered, 32 m
      for (const side of [-1, 1]) {
        const sp = 32, ph = hash2(cid, 301 + side, SEED) * sp + (side > 0 ? sp / 2 : 0);
        for (let S = 6 + ph; S < c.len - 6; S += sp) {
          if (blocked(S, 1.5)) continue;
          const r = roadAt(ch, S), P = poseAt(c, S, side * (r.carriageway / 2 + 0.95));
          if (!ok(P.x, P.z) || hit(P.x, P.z, 0.5) || !trunkFree(P.x, P.z) || inStop(P.x, P.z)) { v2.skipped++; continue; }
          const I = V(-side * P.nx, 0, -side * P.nz), fr = frameX(I), base = V(P.x, SW_Y, P.z);
          place('lpole', P.x, P.z, mat(fr, base), COL.metal);
          place('lhead', P.x, P.z, mat(fr, base), COL.lamp);
          addPool(P.x + I.x * 1.5, P.z + I.z * 1.5, 20, 1.0);
          lightsS[side].push(S); v2.lights++;
        }
      }
      // street trees: 13 m, kerb band (1.2 m from the carriageway edge), never within 3 m of a lamp
      for (const side of [-1, 1]) {
        const sp = 13, ph = hash2(cid, 311 + side, SEED) * sp;
        for (let S = 8 + ph; S < c.len - 8; S += sp) {
          if (blocked(S, 2) || lightsS[side].some(q => Math.abs(q - S) < 3)) continue;
          const r = roadAt(ch, S), P = poseAt(c, S, side * (r.carriageway / 2 + 1.6));
          if (!ok(P.x, P.z) || hit(P.x, P.z, 0.7) || inStop(P.x, P.z) || !trunkFree(P.x, P.z) || !crownFree(P.x, P.z, 2)) { v2.skipped++; continue; }
          treeAt(P.x, SW_Y, P.z); v2.trees++;
        }
      }
      // rails: kerb W-beam on the river side in ~25 % of 90 m windows, and a median barrier in ~35 % of 120 m windows
      const r0 = ch.roads[0];
      // median barrier: the whole 1.2 m strip around the centre line must be median surface of the boulevard (no ramp / gore asphalt)
      const medianOnly = (q) => [-0.6, 0, 0.6].every(l => { const P = poseAt(c, q, l); const sf = rq.surfacesAt(P.x, P.z); return sf.length > 0 && sf.every(o => o.structure === 'grade' && o.type === 'median'); });
      const rail = (S0, S1, lat) => {
        let run = null;
        const close = (sEnd) => {
          if (run === null || sEnd - run < 1) { run = null; return; }
          railRun((q) => poseAt(c, q, lat), run, sEnd, SW_Y); v2.rails++; run = null;
        };
        let last = S0;
        for (let S = S0; S < S1; S += 2) {
          const e = Math.min(S + 2, S1), m = poseAt(c, (S + e) / 2, lat);
          if (blocked((S + e) / 2, 1) || hit(m.x, m.z, 1.2) || !ok(m.x, m.z) || (lat === 0 && ![S, (S + e) / 2, e].every(q => medianOnly(q)))) close(last); else if (run === null) run = S;
          last = e;
        }
        close(last);
      };
      for (let w = 0; w * 90 + 100 < c.len; w++) {
        if (hash2(cid, 321 + w, SEED) > 0.25) continue;
        const mid = poseAt(c, w * 90 + 50, 0);
        // river side: the side whose kerb is nearer to the river centre line
        const dR = distToRiver(mid.x + mid.nx * 18, mid.z + mid.nz * 18), dL = distToRiver(mid.x - mid.nx * 18, mid.z - mid.nz * 18);
        rail(w * 90 + 10, w * 90 + 80, (dR < dL ? 1 : -1) * (r0.carriageway / 2 + 0.6));
      }
      if (r0.median > 0) for (let w = 0; w * 120 + 130 < c.len; w++) if (hash2(cid, 331 + w, SEED) < 0.35) rail(w * 120 + 15, w * 120 + 105, 0);
    }

    // ---- 8. traffic signals at the new boulevard T-junctions (one mast per inbound leg, head per approach) ----
    for (const ix of nodes) {
      if (ix.kind !== 'tee' || !ix.roads.length) continue;
      const legs = rq.approaches(ix.id);
      const major = legs.some(l => { const r = plan.roads[l.roadId]; return r.kind !== 'boulevard' && (r.type === 'arterial' || r.type === 'avenue'); });
      if (!major && !ctx.signals.has(ix.id)) continue;
      for (const L of legs) {
        if (!L.inbound) continue;
        const r = plan.roads[L.roadId], T = L.heading, Rt = { x: -T.z, z: T.x };
        let d = 8;
        for (const o of legs) {
          if (o === L) continue;
          const sin = Math.abs(L.arm.x * o.arm.z - L.arm.z * o.arm.x); if (sin < 0.5) continue;
          d = Math.max(d, plan.roads[o.roadId].width / 2 / sin + 2.5);
        }
        const masts = [{ lat: RIGHT ? 1 : -1, off: r.carriageway / 2 + 0.9 }];
        if (RIGHT && r.median > 0) masts.push({ lat: 0, off: 0 });        // second head on the median
        for (const m of masts) {
          const px = ix.x + L.arm.x * d + Rt.x * m.lat * m.off, pz = ix.z + L.arm.z * d + Rt.z * m.lat * m.off;
          if (!ok(px, pz) || hit(px, pz, 0.5) || onPave(px, pz)) continue;
          const side = m.lat === 0 ? 1 : m.lat;             // arm points to the road centre (median pole: over the own lanes)
          const I = V(-side * Rt.x, 0, -side * Rt.z), fr = frameX(I), base = V(px, SW_Y, pz);
          place('sigBody', px, pz, mat(fr, base), COL.sig);
          const F = fr[2], fs = F.x * -T.x + F.z * -T.z >= 0 ? 0.17 : -0.17;
          const head = { ixId: ix.id, roadId: L.roadId, axis: null, lens: [], st: null };
          [-0.3, 0, 0.3].forEach((ox) => {
            const lp = base.clone().addScaledVector(I, 2.2 + ox).add(V(0, 5.1, 0)).addScaledVector(F, fs);
            head.lens.push(place('lens', lp.x, lp.z, mat(fr, lp), OFF.clone()));
          });
          heads.push(head); v2.heads++;
        }
      }
    }

    // ---- 9. decks: bridge / viaduct / ramp lighting, ramp-side trees, W-beam where a ramp is still at grade ----
    const decks = buildChains(plan, r => r.structure && r.structure !== 'grade');
    for (const ch of decks) {
      const cid = Number(ch.id) || 0, c = ch.curve;
      const first = ch.roads[0], ramp = first.kind === 'ramp', own = new Set(ch.roads.map(q => q.id));
      const joints = intervalSet(ch.nodes.filter(n => nodes[n.id].roads.length >= 3 || n === ch.nodes[0] || n === ch.nodes[ch.nodes.length - 1]).map(n => [n.S - 12, n.S + 12]));
      // lights on the deck (flush with the deck level)
      const sp = ramp ? 42 : 36;
      const sides = ramp ? [hash2(cid, 341, SEED) > 0.5 ? 1 : -1] : [-1, 1];
      for (const side of sides) {
        const ph = hash2(cid, 351 + side, SEED) * sp + (side > 0 && !ramp ? sp / 2 : 0);
        for (let S = 10 + ph; S < c.len - 10; S += sp) {
          if (joints(S)) continue;
          const r = roadAt(ch, S), W = r.width, kind = r.kind;
          const lat = side * (ramp ? W / 2 + 0.2 : kind === 'bridge' ? W / 2 - 2.0 : W / 2 - 1.0);
          const P = poseAt(c, S, lat);
          if (rq.surfacesAt(P.x, P.z).some(o => o.type === 'carriageway' && Math.abs(o.y - P.y) < 1.6 && !own.has(o.roadId))) continue;   // another ramp / deck passes here
          if (footprintOnRoad(P.x, P.y, P.z, r.hasRailAbove ? 3.2 : 7, own)) { v2.skipped++; continue; }   // pole would stand on a carriageway (roadsV2, refs #114)
          const I = V(-side * P.nx, 0, -side * P.nz), fr = frameX(I), base = V(P.x, P.y, P.z);
          if (r.hasRailAbove) {   // an LRT guideway crosses above: low post-top lamp on the parapet line (3.2 m) instead of a 7 m mast
            place('dpost', P.x, P.z, mat(fr, base), COL.metal); place('dhead', P.x, P.z, mat(fr, base), COL.lamp);
            poolAt(P.x + I.x * 0.8, P.y, P.z + I.z * 0.8, 12, 1.0);
          } else {
            place('lpole', P.x, P.z, mat(fr, base), COL.metal); place('lhead', P.x, P.z, mat(fr, base), COL.lamp);
            poolAt(P.x + I.x * 1.5, P.y, P.z + I.z * 1.5, 20, 1.0);
          }
          (ctx.colliders ??= []).push({ minX: P.x - 0.2, maxX: P.x + 0.2, minZ: P.z - 0.2, maxZ: P.z + 0.2, y0: P.y, y1: P.y + (r.hasRailAbove ? 3.2 : 7), role: 'pole', noVeh: true });
          v2.deckLights++;
        }
      }
      if (!ramp) continue;
      // ramp-side trees on the ground, outside the deck, off carriageways / gore noses / piers
      {
        const side = hash2(cid, 361, SEED) > 0.5 ? 1 : -1, spT = 17;
        for (let S = 12 + hash2(cid, 362, SEED) * spT; S < c.len - 12; S += spT) {
          if (hash2(cid, 363 + Math.round(S), SEED) > 0.6) continue;
          const r = roadAt(ch, S), P = poseAt(c, S, side * (r.width / 2 + 3.2));
          if (P.y - terrainHeight(P.x, P.z) > 3.5 || !ok(P.x, P.z) || hit(P.x, P.z, 0.9) || nearNose(P.x, P.z, 22)) continue;
          if (rq.onCarriageway(P.x, P.z, 3) || deckAbove(P.x, P.z, 0) || !trunkFree(P.x, P.z) || !crownFree(P.x, P.z, 2.2)) continue;
          const g = Math.max(0, terrainHeight(P.x, P.z));
          treeAt(P.x, g, P.z); v2.rampTrees++;
        }
      }
      // W-beam on both edges while the ramp deck is still within 0.6 m of the ground (no parapet there yet), not within 12 m of the nose
      ownRoads = new Set(ch.roads.map(q => q.id));
      for (const side of [-1, 1]) {
        let run = null;
        const lat = side * (first.carriageway / 2 + 0.15);
        const closeRun = (sEnd) => {
          if (run === null || sEnd - run < 3) { run = null; return; }
          railRun((q) => poseAt(c, q, lat), run, sEnd, null); v2.rails++; run = null;
        };
        let last = 0;
        for (let S = 12; S < Math.min(c.len, 60); S += 2) {
          const P = poseAt(c, S, lat);
          if (P.y - Math.max(0, terrainHeight(P.x, P.z)) < 0.6 && !hit(P.x, P.z, 1.0) && [-0.5, 0, 0.5].every(d => rq.surfacesAt(P.x + P.nx * d, P.z + P.nz * d).every(o => own.has(o.roadId) || o.type === 'sidewalk'))) { if (run === null) run = S; } else closeRun(last);
          last = S + 2;
        }
        closeRun(last);
      }
      ownRoads = null;
    }
    console.info(`[streetProps v2] boulevard lights ${v2.lights}, trees ${v2.trees}, kerb/median rails ${v2.rails}, junction heads ${v2.heads}, deck lights ${v2.deckLights}, ramp trees ${v2.rampTrees}, skipped ${v2.skipped}, dropped on asphalt ${v2dropped}`);
  }

  // ==================================================================
  //  Geometry (canonical, origin at sidewalk level, local +X = arm / +Z = front)
  // ==================================================================
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const cyl = (rt, rb, h, seg, x, y, z) => new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z);
  const merge = (list) => mergeGeometries(list);

  const armCurve = new THREE.QuadraticBezierCurve3(V(0, 6.9, 0), V(1.0, 7.25, 0), V(1.8, 6.95, 0));
  const lightPoleGeo = merge([cyl(0.1, 0.14, 7.0, 6, 0, 3.5, 0),
    new THREE.TubeGeometry(armCurve, 8, 0.05, 3, false)]);
  const lightHeadGeo = box(0.55, 0.12, 0.26, 1.8, 6.82, 0);

  const sigBodyGeo = merge([cyl(0.09, 0.11, 6.0, 6, 0, 3, 0), box(2.2, 0.12, 0.12, 1.1, 5.75, 0),
    box(1.0, 0.36, 0.3, 2.2, 5.1, 0)]);
  const lensGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.04, 12).rotateX(Math.PI / 2);

  // roadsV2: low post-top lamp for decks with an LRT guideway above (B4)
  const deckPostGeo = merge([cyl(0.08, 0.1, 3.0, 6, 0, 1.5, 0), box(0.5, 0.06, 0.06, 0.25, 3.0, 0)]);
  const deckHeadGeo = box(0.34, 0.26, 0.34, 0.5, 2.86, 0);

  const utilGeo = merge([cyl(0.11, 0.15, 9.5, 6, 0, 4.75, 0), box(1.9, 0.12, 0.14, 0, 8.6, 0)]);
  const utilArmGeo = box(1.3, 0.08, 0.08, 0.65, 7.85, 0);
  const utilHeadGeo = box(0.5, 0.12, 0.26, 1.3, 7.78, 0);

  const trunkGeo = cyl(0.12, 0.2, 3.4, 6, 0, 1.7, 0);
  const crownGeo = new THREE.IcosahedronGeometry(2.1, 0).scale(1, 0.85, 1).translate(0, 4.6, 0);

  const vendBodyGeo = box(0.9, 1.85, 0.75, 0, 0.925, 0);
  const vendPanelGeo = box(0.66, 1.0, 0.02, 0, 1.2, 0.385);

  // pole + sign at the upstream end; R variants mirror it for the other travel direction
  const shelterFrame = (m) => merge([
    box(4.2, 0.12, 2.6, 0, 2.5, 0),
    box(0.07, 2.5, 0.07, -2.0, 1.25, 1.2), box(0.07, 2.5, 0.07, 2.0, 1.25, 1.2),
    box(0.07, 2.5, 0.07, -2.0, 1.25, -1.2), box(0.07, 2.5, 0.07, 2.0, 1.25, -1.2),
    cyl(0.05, 0.05, 2.6, 6, -2.6 * m, 1.3, 0.6),
  ]);
  const shelterFrameGeo = shelterFrame(1), shelterFrameGeoR = shelterFrame(-1);
  const shelterGlassGeo = box(4.0, 1.6, 0.03, 0, 1.4, -1.2);
  const stopSignGeo = box(0.6, 0.7, 0.05, -2.6, 2.75, 0.6), stopSignGeoR = box(0.6, 0.7, 0.05, 2.6, 2.75, 0.6);

  const railBeamGeo = box(1, 0.1, 0.08, 0, 0.7, 0);
  const railPostGeo = box(0.08, 0.75, 0.08, 0, 0.375, 0);

  // Canonical geometry for merged parts: non-indexed, position + normal only (uv dropped).
  const CANON = {};
  for (const [k, g] of Object.entries({
    lpole: lightPoleGeo, lhead: lightHeadGeo, sigBody: sigBodyGeo, utilPole: utilGeo, utilArm: utilArmGeo,
    utilHead: utilHeadGeo, trunk: trunkGeo, crown: crownGeo, vendBody: vendBodyGeo, vendPanel: vendPanelGeo,
    shelter: shelterFrameGeo, shelterR: shelterFrameGeoR, shelterGlass: shelterGlassGeo, stopSign: stopSignGeo, stopSignR: stopSignGeoR,
    railBeam: railBeamGeo, railPost: railPostGeo, dpost: deckPostGeo, dhead: deckHeadGeo,
  })) {
    const ng = g.toNonIndexed();
    ng.deleteAttribute('uv');
    CANON[k] = ng;
  }

  // ==================================================================
  //  Materials: one vertex-coloured Lambert for all static metal/wood/plastic,
  //  separate emissive / transparent / per-instance-colour materials only where needed.
  // ==================================================================
  const staticMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // lamp heads + vending panels (vertex colour = diffuse; emissive = night glow)
  const glowMat = new THREE.MeshStandardMaterial({ emissive: 0xffd890, emissiveIntensity: 0.05,
    vertexColors: true });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1b1b1b });
  // unlit: the instance colour IS the lens colour (lit x4 -> blooms at night)
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffffff, transparent: true,
    opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });

  // ==================================================================
  //  Emit
  //  - mergedEmit: all entries of several parts in a tile baked into ONE Mesh
  //    (world-space vertices + vertex colours)
  //  - emit: one InstancedMesh per (tile, part) for per-instance colour (lenses, pools)
  // ==================================================================
  const root = new THREE.Group();
  root.name = 'streetProps';
  const poolRoot = new THREE.Group();
  poolRoot.name = 'lightPools';
  root.add(poolRoot);

  const _v = new THREE.Vector3(), _n = new THREE.Vector3();
  const mergedEmit = (parts, material, far, { shadow = false } = {}) => {
    for (const t of tiles.values()) {
      const P = [], N = [], C = [];
      for (const part of parts) {
        const list = t[part];
        if (!list) continue;
        const g = CANON[part];
        const pa = g.attributes.position, na = g.attributes.normal;
        const nm = new THREE.Matrix3();
        for (const e of list) {
          const m = e.m;
          nm.getNormalMatrix(m);
          const col = e.c ?? WHITE;
          for (let i = 0; i < pa.count; i++) {
            _v.fromBufferAttribute(pa, i).applyMatrix4(m);
            P.push(_v.x, _v.y, _v.z);
            _n.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
            N.push(_n.x, _n.y, _n.z);
            C.push(col.r, col.g, col.b);
          }
        }
      }
      if (!P.length) continue;
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      bg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      bg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      const mesh = new THREE.Mesh(bg, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = false;
      root.add(mesh);
      ctx.lod.register(mesh, { far });
    }
  };

  const emitAll = (part, geo, material, { color = false, parent = root } = {}) => {
    const list = [];
    for (const t of tiles.values()) if (t[part]) list.push(...t[part]);
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((e, i) => {
      im.setMatrixAt(i, e.m);
      if (color && e.c) im.setColorAt(i, e.c);
      e.mesh = im; e.i = i;
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    parent.add(im);
  };
  const emit = (part, geo, material, far, { color = false, parent = root } = {}) => {
    for (const t of tiles.values()) {
      const list = t[part];
      if (!list) continue;
      const im = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((e, i) => {
        im.setMatrixAt(i, e.m);
        if (color && e.c) im.setColorAt(i, e.c);
        e.mesh = im; e.i = i;
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = false;
      im.receiveShadow = false;
      parent.add(im);
      ctx.lod.register(im, { far });
    }
  };

  // Static props (poles, arms, signal bodies, vending bodies, bus shelters, rails)
  mergedEmit(['lpole', 'utilPole', 'utilArm', 'sigBody', 'vendBody', 'shelter', 'shelterR', 'shelterGlass', 'stopSign', 'stopSignR',
    'railBeam', 'railPost', 'dpost'],
    staticMat, 1000);
  // Trees: cast shadows
  mergedEmit(['trunk', 'crown'], treeMat, 1500, { shadow: true });
  // Emissive lamp heads + vending panels
  mergedEmit(['lhead', 'utilHead', 'vendPanel', 'dhead'], glowMat, 1000);

  // traffic signal lenses: per tile (LOD-culled), per-instance colour driven by ctx.signals
  emit('lens', lensGeo, lensMat, 800, { color: true });
  // light pools: city-wide (additive, quads are cheap), in a group hidden by day
  emitAll('pool', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, { color: true, parent: poolRoot });
  // utility wires
  {
    const all = [];
    for (const arr of wireBuckets.values()) for (const v of arr) all.push(v);
    if (all.length) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
      root.add(new THREE.LineSegments(wg, wireMat));
    }
  }

  ctx.addLayer('props', root);

  // ==================================================================
  //  Night: lamps, vending panels and light pools follow nightFactor
  // ==================================================================
  ctx.onTimeChange(c => {
    const nf = c.nightFactor;
    glowMat.emissiveIntensity = 0.05 + 2.7 * nf;  // night 4.55 -> 2.75 (~40% dimmer)
    poolMat.opacity = 0.39 * nf;                  // night 0.6 -> 0.39 (~35% lower)
    poolRoot.visible = nf > 0.05;
  });

  // ==================================================================
  //  Traffic signal lenses: follow ctx.signals (shared timing), 4 Hz check,
  //  instanceColor uploaded only when a head changes state.
  // ==================================================================
  const dirty = new Set();
  const updateSignals = () => {
    for (const h of heads) {
      const st = h.roadId !== undefined ? ctx.signals.stateApproach(h.ixId, h.roadId) : ctx.signals.state(h.ixId, h.axis);
      if (st === h.st) continue;
      h.st = st;
      const lit = STATE_K[st];
      for (let k = 0; k < 3; k++) {
        const e = h.lens[k];
        e.mesh.setColorAt(e.i, k === lit ? LIT[k] : OFF);
        dirty.add(e.mesh);
      }
    }
    for (const m of dirty) m.instanceColor.needsUpdate = true;
    dirty.clear();
  };
  updateSignals();
  let sigTimer = 0;
  ctx.onUpdate((dt) => {
    sigTimer -= dt;
    if (sigTimer > 0) return;
    sigTimer = 0.25;
    updateSignals();
  });
}
