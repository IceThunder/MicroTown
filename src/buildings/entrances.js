// =====================================================================
//  Entrances: visible doors on building facades (plan.doors).
//  Open doors: glass double door + frame + canopy + emissive light strip.
//  Room doors: leaf + frame per unit (InstancedMesh per tier, per chunk, ground / upper).
//  Local space: door at origin, outward = +Z. Rotated per facing.
// =====================================================================
import { isHollowShopLot, isHollowPublicDoor } from '../hollow/lots.js';
import { hollowLrtDoorIds } from '../hollow/samples/lrtStation.js';
import { metroStreetLayout } from '../hollow/city/metro.js';
const OUT = 0.12;           // offset outward from the lot edge
const CH = 480;             // chunk size (m)

// ---- tiny merged-geometry helper (front/side/top faces only; hidden faces dropped) ----
function makeBuilder(THREE) {
  const pos = [], col = [], nor = [];
  const c = new THREE.Color();
  const quad = (a, b, cc, d, n, color) => {
    for (const p of [a, b, cc, a, cc, d]) { pos.push(...p); nor.push(...n); col.push(color.r, color.g, color.b); }
  };
  return {
    // box centred at (cx, y0..y0+h, cz); faces: front(+z) sides top; bottom/back skipped unless all
    box(w, h, d, cx, y0, cz, hex, all = false) {
      c.set(hex); const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y0 + h, z0 = cz - d / 2, z1 = cz + d / 2;
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], c);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], c);
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], c);
      if (all) {
        quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], c);
      }
      return this;
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return g;
    },
  };
}

const TIER_COL = { high: [0x3a2a22, 0x2a2d31], mid: [0xe8e8e4, 0xb8bcc0], low: [0x9aa2a8, 0x6d757b] };

export function buildEntrances(ctx) {
  const { THREE, plan } = ctx;
  const t0 = performance.now();
  const group = new THREE.Group();
  let lobbyDoors = new Set();   // lots with an office basement link (all their open doors: shop / station / office): the hollow lobby has a real open door (src/hollow/city/undergroundStreets.js)
  const lobbyRects = new Map(), lobbyDoorIds = new Set();  // compound lots: only the doors in front of the podium lobby go (the other podium shops keep their doors)
  try {
    const links = metroStreetLayout(plan).links;
    lobbyDoors = new Set(links.filter((k) => k.G.kind !== 'compound').map((k) => k.link.lotId));
    for (const k of links) if (k.G.kind === 'compound') { lobbyRects.set(k.link.lotId, k.G.cutR); lobbyDoorIds.add(k.link.doorId); }
  } catch (e) { /* no layout */ }
  const inLobby = (d) => { const r = lobbyRects.get(d.lotId); return !!r && d.x > r.x0 - 1 && d.x < r.x1 + 1 && d.z > r.z0 - 3.5 && d.z < r.z1 + 3.5; };
  const hollowLrt = hollowLrtDoorIds(plan);   // hollow LRT station 北町駅: real doorway, no door prop
  const doors = (plan.doors || []).filter(d => !(d.type === 'shop' && isHollowShopLot(d.lotId)) && !hollowLrt.has(d.id) && !(d.kind === 'open' && (lobbyDoors.has(d.lotId) || inLobby(d) || lobbyDoorIds.has(d.id))) && !isHollowPublicDoor(plan, d));   // hollow public buildings (schools, libraries ...) + hollow shops have real door openings (src/hollow)

  // ---------- geometries ----------
  const roomGeo = {};
  for (const tier of Object.keys(TIER_COL)) {
    const b = makeBuilder(THREE);
    const [leaf, frame] = TIER_COL[tier];
    b.box(1.1, 2.1, 0.1, 0, 0, -0.02, frame);          // frame plate (recessed look: leaf sits proud of dark frame)
    b.box(0.9, 2.0, 0.06, 0, 0, 0.05, leaf);           // leaf
    b.box(0.07, 0.07, 0.05, 0.32, 0.98, 0.1, 0xd8c070); // handle
    roomGeo[tier] = b.build();
  }
  const stepGeo = makeBuilder(THREE).box(2.2, 0.18, 0.9, 0, 0, 0.45, 0xb9b4aa, true).box(1.9, 0.09, 0.5, 0, 0.18, 0.35, 0xc8c3b8).build();
  const frameGeo = makeBuilder(THREE)
    .box(0.12, 2.5, 0.2, -1.4, 0, 0.05, 0x30343a).box(0.12, 2.5, 0.2, 1.4, 0, 0.05, 0x30343a)
    .box(0.1, 2.3, 0.2, 0, 0, 0.05, 0x30343a)
    .box(2.92, 0.14, 0.2, 0, 2.5, 0.05, 0x30343a)
    .box(3.8, 0.18, 1.5, 0, 2.75, 0.75, 0x4a4f57, true)      // canopy
    .box(3.8, 0.1, 0.06, 0, 2.65, 1.5, 0x4a4f57)
    .build();
  // canopy-less variant for doors whose canopy would overhang a carriageway
  const frameFlatGeo = makeBuilder(THREE)
    .box(0.12, 2.5, 0.2, -1.4, 0, 0.05, 0x30343a).box(0.12, 2.5, 0.2, 1.4, 0, 0.05, 0x30343a)
    .box(0.1, 2.3, 0.2, 0, 0, 0.05, 0x30343a).box(2.92, 0.14, 0.2, 0, 2.5, 0.05, 0x30343a).build();
  const cwRects = (plan.roads || []).map(r => { const h = r.carriageway / 2; return r.axis === 'x' ? [r.a.x, r.b.x, r.a.z - h, r.a.z + h] : [r.a.x - h, r.a.x + h, r.a.z, r.b.z]; });
  const canopyHitsRoad = (d, x, z) => {
    const nn = NORM[d.facing] || NORM.south, ns = nn[0] === 0;
    const ux = x + nn[0] * 1.75, uz = z + nn[1] * 1.75;
    const x0 = Math.min(x, ux) - (ns ? 1.9 : 0), x1 = Math.max(x, ux) + (ns ? 1.9 : 0), z0 = Math.min(z, uz) - (ns ? 0 : 1.9), z1 = Math.max(z, uz) + (ns ? 0 : 1.9);
    return cwRects.some(r => r[0] < x1 && r[1] > x0 && r[2] < z1 && r[3] > z0);
  };
  const glassGeo = makeBuilder(THREE).box(2.66, 2.4, 0.04, 0, 0.02, 0.0, 0x8fb4c8).build();
  const lightGeo = makeBuilder(THREE).box(3.4, 0.12, 0.08, 0, 2.58, 1.46, 0xffd9a0).build();

  const mat = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  const roomMat = mat({});
  const frameMat = mat({});
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.5, emissive: 0xffc880, emissiveIntensity: 0 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const stepMat = mat({});

  // ---------- bucket doors per chunk ----------
  const ROT = { south: 0, north: Math.PI, east: Math.PI / 2, west: -Math.PI / 2 };
  const NORM = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };
  const buckets = new Map();
  const bucket = (x, z) => {
    const key = Math.floor((x + 1920) / CH) + ',' + Math.floor((z + 1920) / CH);
    let b = buckets.get(key);
    if (!b) buckets.set(key, b = { open: [], flat: [], step: [], gR: { high: [], mid: [], low: [] }, uR: { high: [], mid: [], low: [] } });
    return b;
  };
  // facade snapping: registry boxes (world AABBs) give the real wall position (lots are set back)
  const regBy = new Map();
  for (const e of ctx.buildingRegistry || []) { if (e.boxes) regBy.set(e.lotId, e.gf ? [e.gf, ...e.boxes] : e.boxes); }   // gf: ground floor of a hollow shop row (its podium box is not a collider)
  const snap = (d) => {
    const boxes = regBy.get(d.lotId); if (!boxes) return [d.x, d.z];
    const lot = plan.lots[d.lotId]; if (!lot) return [d.x, d.z];
    const ns = d.facing === 'north' || d.facing === 'south';
    let best = null;
    for (const b of boxes) {
      if (b.y0 > 1.5 || b.y1 < 2.5) continue;
      const a0 = ns ? b.minX : b.minZ, a1 = ns ? b.maxX : b.maxZ, c = ns ? d.x : d.z;
      if (c < a0 - 0.3 || c > a1 + 0.3) continue;
      const edge = d.facing === 'south' ? b.maxZ : d.facing === 'north' ? b.minZ : d.facing === 'east' ? b.maxX : b.minX;
      const lotEdge = d.facing === 'south' ? lot.maxZ : d.facing === 'north' ? lot.minZ : d.facing === 'east' ? lot.maxX : lot.minX;
      const sgn = (d.facing === 'south' || d.facing === 'east') ? 1 : -1;
      if ((lotEdge - edge) * sgn < -0.5 || (lotEdge - edge) * sgn > 20) continue;
      if (!best || (edge - best) * sgn > 0) best = edge;
    }
    if (best == null) return [d.x, d.z];
    return ns ? [d.x, best] : [best, d.z];
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const mk = (d, scale, dy = 0) => {
    const n = NORM[d.facing] || NORM.south;
    q.setFromAxisAngle(up, ROT[d.facing] ?? 0);
    const lot = plan.lots[d.lotId];
    const fh = lot && lot.floors ? lot.height / lot.floors : 4;
    const gy = d.floor === 0 ? (ctx.terrainHeight ? ctx.terrainHeight(d.x, d.z) : 0) : 0;
    const [sx, sz] = snap(d);
    p.set(sx + n[0] * OUT, gy + (d.floor ? d.floor * fh : 0) + dy, sz + n[1] * OUT);
    s.set(scale, scale, scale);
    return m.compose(p, q, s).clone();
  };
  for (const d of doors) {
    const b = bucket(d.x, d.z);
    if (d.kind === 'open') { const mm = mk(d, 1); (canopyHitsRoad(d, mm.elements[12], mm.elements[14]) ? b.flat : b.open).push(mm); continue; }
    const lot = plan.lots[d.lotId];
    if (lot && lot.use === 'house' && d.floor === 0) { b.gR[d.tier].push(mk(d, 1.18, 0.18)); b.step.push(mk(d, 1)); }
    else (d.floor === 0 ? b.gR : b.uR)[d.tier].push(mk(d, 1));
  }

  // ---------- meshes ----------
  const light = [];
  let meshes = 0, tris = 0;
  const addInst = (geo, material, list, far, name, isLight) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, material, list.length);
    for (let i = 0; i < list.length; i++) im.setMatrixAt(i, list[i]);
    im.instanceMatrix.needsUpdate = true;
    im.name = name; im.matrixAutoUpdate = false; im.castShadow = false; im.receiveShadow = false;
    group.add(im);
    ctx.lod?.register(im, { far });
    meshes++; tris += list.length * (geo.attributes.position.count / 3);
  };
  for (const [key, b] of buckets) {
    addInst(frameGeo, frameMat, b.open, 900, 'entOpenFrame:' + key);
    addInst(frameFlatGeo, frameMat, b.flat, 900, 'entOpenFlat:' + key);
    addInst(glassGeo, glassMat, b.open.concat(b.flat), 900, 'entOpenGlass:' + key);
    addInst(lightGeo, lightMat, b.open, 900, 'entOpenLight:' + key);
    addInst(stepGeo, stepMat, b.step, 900, 'entStep:' + key);
    for (const t of ['high', 'mid', 'low']) {
      addInst(roomGeo[t], roomMat, b.gR[t], 900, `entRoomG_${t}:` + key);
      addInst(roomGeo[t], roomMat, b.uR[t], 600, `entRoomU_${t}:` + key);
    }
  }

  const onNight = (c) => {
    const n = c.nightFactor ?? 0;
    lightMat.color.setScalar(0.35 + 0.65 * n);
    glassMat.emissiveIntensity = 0.55 * n;
  };
  ctx.onTimeChange?.(onNight);
  ctx.addLayer('entrances', group);
  console.info(`[entrances] doors ${doors.length}, meshes ${meshes}, tris(total) ${tris}, ${(performance.now() - t0).toFixed(0)} ms`);
}
