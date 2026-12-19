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

  const arterialish = (r) => !r.isBridge && (r.type === 'arterial' || r.type === 'avenue');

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
  try { for (const r of metroEntranceRects(plan)) addKeep(r, 1); for (const r of HOLLOW_S4_KEEPOUT) addKeep(r, 1); } catch (e) { console.warn('[streetProps] trench keep-out', e); }
  let nLanes = 0;
  for (const doors of hollowShopLots(plan).values()) for (const d of doors) {
    const o = LANE_OUT[d.facing] || LANE_OUT.south, ex = d.x + o[0] * LANE_D, ez = d.z + o[1] * LANE_D, W = LANE_W / 2;
    addKeep(o[0] === 0 ? { x0: d.x - W, x1: d.x + W, z0: Math.min(d.z, ez), z1: Math.max(d.z, ez) } : { x0: Math.min(d.x, ex), x1: Math.max(d.x, ex), z0: d.z - W, z1: d.z + W }, 0);
    nLanes++;
  }
  const hit = (x, z, pad) => {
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
  const tiles = new Map(); // "tx,tz" -> { [part]: entry[] }
  const WHITE = new THREE.Color(1, 1, 1);
  const COL = {
    metal: new THREE.Color(0x8d939a), wood: new THREE.Color(0x6e5238), sig: new THREE.Color(0x1d2126),
    shelter: new THREE.Color(0x9aa4ae), sign: new THREE.Color(0x1f5aa6), rail: new THREE.Color(0xaab3bb),
    trunk: new THREE.Color(0x5a4634), white: WHITE,
    lamp: new THREE.Color(0xfff1cf), panel: new THREE.Color(0x9fd8ff), glass: new THREE.Color(0xb9dcea),
  };
  const tileKey = (x, z) => Math.floor((x + HALF) / TILE) + ',' + Math.floor((z + HALF) / TILE);
  function place(part, x, z, m, c = null) {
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
      if (r.type !== 'arterial') continue;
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
    if (r.isBridge) continue;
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
    if (r.isBridge || r.type !== 'arterial' || hash2(r.id, 5, SEED) > 0.22) continue;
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
    railBeam: railBeamGeo, railPost: railPostGeo,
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
    'railBeam', 'railPost'],
    staticMat, 1000);
  // Trees: cast shadows
  mergedEmit(['trunk', 'crown'], treeMat, 1500, { shadow: true });
  // Emissive lamp heads + vending panels
  mergedEmit(['lhead', 'utilHead', 'vendPanel'], glowMat, 1000);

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
      const st = ctx.signals.state(h.ixId, h.axis);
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
