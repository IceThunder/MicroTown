// =====================================================================
//  A-class open interiors (INTERIORS.md 一.A / 三.1).  Same city scene, no room switching.
//    buildOpenInteriors(ctx)   // pipeline fn: sets ctx.openInterior, builds NO geometry
//    ctx.openInterior = { enter(doorId), exit(), isInside, current, doors, stats() }
//  doorId: plan.doors id (kind 'open', school / mall / hospital), a door object, or a station id
//  'station:<lotId>' (plan has no door for trainStation, so synthetic doors are exposed in .doors).
//  Mechanism: the building's merged exterior meshes are cut away with a local clip box (material
//  clipping planes, intersection mode) over the lot footprint; the lazily built interior group
//  (3 meshes: solid / emissive lights / glass) is shown at the lot. One interior at a time, LRU cache.
//  Multi-floor: every interior may have several walkable levels (builder.at / slab / stairs / escalator). The
//  walkable surfaces (slabs, stair + escalator treads, raked seat tiers) are registered as world AABBs in
//  ctx.buildingRegistry while inside (the lot's own landmark entry is parked meanwhile), so the player's normal
//  step-up (0.6 m) + supportY logic walks up / down. Escalator belts carry the player. 2D wall colliders carry a
//  y range and only apply on the matching level.
//  Auto enter: walking onto an open door (player mode); auto exit: walking back out through the gate; Esc exits.
// =====================================================================
import { t } from '../../core/i18n.js';
import * as THREE from 'three';
import { FACE_VEC } from '../../plan/doors.js';
import { buildSchool } from './school.js';
import { buildMall } from './mall.js';
import { buildStation } from './station.js';
import { buildTransitStation, STATION_SIZE } from './station_transit.js';
import { hollowLrtDoorIds } from '../../hollow/samples/lrtStation.js';
import { isHollowPublicDoor } from '../../hollow/lots.js';
import { hollowMetroDoorIds } from '../../hollow/samples/metroStationInfo.js';
import { createStationUI } from './station_ui.js';
import { buildHospital } from './hospital.js';
import { buildLibrary } from './library.js';
import { buildMuseum } from './museum.js';
import { buildUniversity } from './university.js';
import { buildParkHouse } from './parkHouse.js';
import { buildCommunityHall } from './communityHall.js';
import { buildShop } from './shop.js';

const KINDS = {
  schoolElementary: (W, D, l) => buildSchool(W, D, l.floors || 3, 'schoolElementary'),
  schoolJunior: (W, D, l) => buildSchool(W, D, l.floors || 3, 'schoolJunior'),
  schoolHigh: (W, D, l) => buildSchool(W, D, l.floors || 4, 'schoolHigh'),
  shoppingMall: (W, D, l) => buildMall(W, D, l.floors || 4, false),
  departmentStore: (W, D, l) => buildMall(W, D, l.floors || 8, true),
  trainStation: (W, D) => buildStation(W, D),
  station: (W, D, l, door, st, transit) => buildTransitStation(W, D, door, st, transit),   // plan.transit stations (door.type 'station', not synthetic)
  hospital: (W, D) => buildHospital(W, D),
  library: (W, D) => buildLibrary(W, D),
  museum: (W, D) => buildMuseum(W, D),
  university: (W, D) => buildUniversity(W, D),
  parkHouse: (W, D) => buildParkHouse(W, D),          // plan has no such lot use / door yet (enter with {use:'parkHouse'})
  communityHall: (W, D) => buildCommunityHall(W, D),  // idem
  shop: (W, D, l, door) => buildShop(W, D, door.tier, door.id),   // street shop (door.type 'shop'): own ~9x13 m footprint at the shop bay, see shopPlace()
};
const ROT = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const RADIUS = 0.45, CACHE = 2, TRIGGER = 1.5;
const SHOP_CLIP_H = 4.1;
/** the interior kind of a door: shop doors (type 'shop') use the shop builder whatever their lot is */
const useOf = (door, lot) => door.type === 'shop' ? 'shop' : (door.type === 'station' && !door.synthetic ? 'station' : (door.use || lot?.use));
/** shop footprint: ~9 x 13 m, inside the lot, front edge on the door, centred on the shop's bay */
function shopPlace(door, lot) {
  const [fx, fz] = FACE_VEC[door.facing] || [0, 1];
  const sideways = door.facing === 'east' || door.facing === 'west';
  const span = sideways ? lot.d : lot.w, depth = sideways ? lot.w : lot.d;
  const n = Math.max(1, Math.min(4, Math.round(span / 12)));
  const W = Math.max(5, Math.min(9, span / n - 0.6)), D = Math.max(7, Math.min(13, depth - 0.5));
  return { W, D, x: door.x - fx * D / 2, z: door.z - fz * D / 2 };
}

export function buildOpenInteriors(ctx) {
  const { scene, plan, renderer } = ctx;
  const root = new THREE.Group();
  root.name = 'openInterior'; root.visible = false;
  scene.add(root);

  const stationUI = createStationUI(ctx);
  const transit = plan.transit;
  const stationOf = (door) => (transit?.stations || []).find(st => (st.entrances || []).some(e => e.doorId === door.id || (e.x === door.x && e.z === door.z)))
    || (transit?.stations || []).find(st => st.lotId === door.lotId) || { id: 'station:' + door.id, name: t('st.station'), mode: 'lrt', lineIds: [], entrances: [] };
  /** transit station footprint: door on the front edge, extends away from the road, centred on the door */
  function stationPlace(door) {
    const st = stationOf(door), { W, D } = STATION_SIZE[st.mode === 'interchange' ? 'interchange' : 'station'];
    const [fx, fz] = FACE_VEC[door.facing] || [0, 1];
    return { W, D, x: door.x - fx * D / 2, z: door.z - fz * D / 2, st };
  }

  // ---- door table (open doors of supported lots + synthetic station doors) ----
  const lotOf = (id) => plan.lots[id];
  const doors = [];
  const hollowLrt = hollowLrtDoorIds(plan);   // hollow LRT station: open doorway, no scene-cut interior
  for (const id of hollowMetroDoorIds(plan)) hollowLrt.add(id);   // hollow metro stations (src/hollow/city/metro.js): same
  for (const d of plan.doors || []) {
    if (d.kind !== 'open' || hollowLrt.has(d.id) || isHollowPublicDoor(plan, d)) continue;   // hollow public buildings: open doorway, no scene cut
    const lot = lotOf(d.lotId);
    // shop doors sit on commercial lots, which have no KINDS entry: accept them by door type
    if (d.type === 'shop' || d.type === 'station' || (lot && KINDS[lot.use] && lot.use !== 'trainStation')) doors.push(d);
  }
  // (the 'trainStation' landmarks are hollow public buildings now, src/hollow/city/public.js: no synthetic scene-cut doors)
  const doorById = new Map(doors.map(d => [d.id, d]));
  const resolve = (id) => (id && typeof id === 'object' ? id : doorById.get(id));

  // ---- lazy cache ----
  const cache = new Map();   // lotId -> entry
  const mats = {
    solid: new THREE.MeshBasicMaterial({ vertexColors: true }),
    light: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshBasicMaterial({ vertexColors: true }),
    belt: null,
  };
  for (const k of ['solid', 'light', 'glass']) mats[k].side = THREE.DoubleSide;
  let beltTex = null;
  function beltMaterial() {   // lazily: striped conveyor texture scrolled in update()
    if (mats.belt) return mats.belt;
    const c = document.createElement('canvas'); c.width = 8; c.height = 32;
    const g = c.getContext('2d');
    g.fillStyle = '#4a4f55'; g.fillRect(0, 0, 8, 32);
    g.fillStyle = '#9aa2aa'; g.fillRect(0, 0, 8, 6); g.fillStyle = '#2e3236'; g.fillRect(0, 16, 8, 3);
    beltTex = new THREE.CanvasTexture(c);
    beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.magFilter = THREE.NearestFilter;
    mats.belt = new THREE.MeshBasicMaterial({ map: beltTex, vertexColors: true, side: THREE.DoubleSide });
    return mats.belt;
  }
  function getEntry(door) {
    const isSt = useOf(door, lotOf(door.lotId)) === 'station';
    const ck = door.type === 'shop' ? 'shop:' + door.id : isSt ? 'st:' + stationOf(door).id : door.lotId + ':' + (door.use || '');
    let e = cache.get(ck);
    if (e) { cache.delete(ck); cache.set(ck, e); return e; }
    const lot = lotOf(door.lotId) || { id: -2 }, use = useOf(door, lot);
    const sideways = door.facing === 'east' || door.facing === 'west';
    let W = sideways ? lot.d : lot.w, D = sideways ? lot.w : lot.d;
    if (use === 'shop') ({ W, D } = shopPlace(door, lot));
    let st = null;
    if (use === 'station') ({ W, D, st } = stationPlace(door));
    const b = KINDS[use](W, D, lot, door, st, transit);
    const g = new THREE.Group();
    const geos = [];
    for (const k of ['solid', 'light', 'glass', 'belt']) {
      if (!b[k].i.length) continue;
      const geo = b[k].geometry(); geos.push(geo);
      const m = new THREE.Mesh(geo, k === 'belt' ? beltMaterial() : mats[k]);
      m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
      g.add(m);
    }
    for (const m of b.extraMeshes || []) { m.frustumCulled = false; g.add(m); geos.push(...(b.extraDispose || [])); }
    e = { lot, W, D, group: g, geos, H: b.H, sh: b.sh, S: b.S, levels: b.levels, minLevel: b.minLevel || 0, down: !!b.down, colliders: b.colliders, walk: b.walk, escalators: b.escalators, stats: b.stats(), flicker: !!b.flicker, items: b.items, meta: b.meta, textMats: b.textMats, isStation: use === 'station' };
    cache.set(ck, e);
    while (cache.size > CACHE) {
      const [k, old] = cache.entries().next().value;
      if (old === cur?.entry) break;
      cache.delete(k); old.geos.forEach(x => x.dispose?.()); if (old.group.parent) old.group.parent.remove(old.group);
    }
    return e;
  }

  // ---- clip box on the exterior (landmark) materials ----
  const planes = Array.from({ length: 6 }, () => new THREE.Plane());
  let clipped = [];
  function setClip(lot, y0, on, shop, clipH = SHOP_CLIP_H) {
    if (!on) {
      for (const m of clipped) { m.clippingPlanes = null; m.clipIntersection = false; m.needsUpdate = true; }
      clipped = []; return;
    }
    const e = 0.2;
    if (shop) lot = shop;   // {minX,maxX,minZ,maxZ}: only the shop's own bay, ground storey only
    planes[0].set(new THREE.Vector3(1, 0, 0), -(lot.maxX - (shop ? 0 : e)));   // x - maxX < 0 inside
    planes[1].set(new THREE.Vector3(-1, 0, 0), lot.minX + (shop ? 0 : e));
    planes[2].set(new THREE.Vector3(0, 0, 1), -(lot.maxZ - (shop ? 0 : e)));
    planes[3].set(new THREE.Vector3(0, 0, -1), lot.minZ + (shop ? 0 : e));
    planes[4].set(new THREE.Vector3(0, 1, 0), -(y0 + (shop ? clipH : 250)));
    planes[5].set(new THREE.Vector3(0, -1, 0), y0 + 0.05);
    renderer.localClippingEnabled = true;
    const seen = new Set();
    for (const ln of shop ? ['landmarks', 'buildings', 'entrances', 'props', 'signage', 'pedestrians'] : ['landmarks', 'entrances', 'props', 'signage']) ctx.layers?.get(ln)?.traverse(o => {
      const m = o.material;
      if (!m || seen.has(m) || m.isShaderMaterial) return;
      seen.add(m);
      m.clippingPlanes = planes; m.clipIntersection = true; m.needsUpdate = true; clipped.push(m);
    });
  }

  // ---- ground cut-out for underground stations (same intersection-clip trick as the landmark clip) ----
  const gplanes = Array.from({ length: 6 }, () => new THREE.Plane());
  let gclipped = [];
  function setGroundClip(entry, on) {
    for (const m of gclipped) { m.clippingPlanes = null; m.clipIntersection = false; m.needsUpdate = true; }
    gclipped = [];
    if (!on) return;
    const hw = entry.W / 2 - 0.5, hd = entry.D / 2 - 0.5;
    const pts = [toWorld(-hw, -hd), toWorld(hw, -hd), toWorld(hw, hd), toWorld(-hw, hd)];
    const mnX = Math.min(...pts.map(p => p[0])), mxX = Math.max(...pts.map(p => p[0]));
    const mnZ = Math.min(...pts.map(p => p[1])), mxZ = Math.max(...pts.map(p => p[1]));
    gplanes[0].set(new THREE.Vector3(1, 0, 0), -mxX); gplanes[1].set(new THREE.Vector3(-1, 0, 0), mnX);
    gplanes[2].set(new THREE.Vector3(0, 0, 1), -mxZ); gplanes[3].set(new THREE.Vector3(0, 0, -1), mnZ);
    gplanes[4].set(new THREE.Vector3(0, 1, 0), -(cur.y + 0.6)); gplanes[5].set(new THREE.Vector3(0, -1, 0), cur.y - 3);   // clips y in (cur.y-3, cur.y+0.6)
    renderer.localClippingEnabled = true;
    const seen = new Set();
    for (const ln of ['terrain', 'roads', 'parks']) ctx.layers?.get(ln)?.traverse(o => {
      const m = o.material;
      if (!m || seen.has(m) || m.isShaderMaterial || m.clippingPlanes) return;
      seen.add(m);
      m.clippingPlanes = gplanes; m.clipIntersection = true; m.needsUpdate = true; gclipped.push(m);
    });
  }

  // ---- state ----
  let cur = null, cooldown = 0, lastNight = -1, seenTp = 0, armed = true;
  const out = new THREE.Vector3();

  function toLocal(wx, wz) {
    const { x, z, rot } = cur;
    const dx = wx - x, dz = wz - z, c = Math.cos(rot), s = Math.sin(rot);
    return [dx * c - dz * s, dx * s + dz * c];          // inverse of rotation.y = rot
  }
  function toWorld(lx, lz) {
    const { x, z, rot } = cur, c = Math.cos(rot), s = Math.sin(rot);
    return [x + lx * c + lz * s, z - lx * s + lz * c];
  }

  function tint(force) {
    const n = THREE.MathUtils.clamp(ctx.nightFactor ?? 0, 0, 1);
    if (!force && Math.abs(n - lastNight) < 0.01) return;
    lastNight = n;
    const stn = cur?.entry.isStation;   // stations stay bright at night
    for (const m of cur?.entry.textMats || []) m.color.setScalar(THREE.MathUtils.lerp(0.85, 1.3, n));
    if (stn) {
      mats.solid.color.setScalar(THREE.MathUtils.lerp(1.0, 0.72, n)); mats.light.color.setScalar(THREE.MathUtils.lerp(0.7, 1.3, n));
      mats.glass.color.setScalar(THREE.MathUtils.lerp(1.0, 0.25, n)); return;
    }
    mats.solid.color.setScalar(THREE.MathUtils.lerp(1.0, 0.4, n));
    mats.solid.color.multiply(new THREE.Color().setRGB(1, 0.97 + 0.0 * n, 0.92 + 0.04 * n));   // warm white
    mats.light.color.setScalar(THREE.MathUtils.lerp(0.55, 1.0, n));
    mats.glass.color.setScalar(THREE.MathUtils.lerp(1.0, 0.12, n));
  }

  function enter(id) {
    const door = resolve(id);
    if (!door || cur) return false;
    const lot = lotOf(door.lotId) || (door.type === 'station' ? { id: -2 } : null);
    if (!lot || !KINDS[useOf(door, lot)]) return false;
    const entry = getEntry(door);
    const rot = ROT[door.facing] ?? 0;
    const stn = useOf(door, lot) === 'station';
    const shop = useOf(door, lot) === 'shop' || stn;
    const pl = stn ? stationPlace(door) : shop ? shopPlace(door, lot) : null;
    const px0 = pl ? pl.x : lot.x, pz0 = pl ? pl.z : lot.z;
    const gy = ctx.terrainHeight(px0, pz0);
    cur = { door, entry, lot, x: px0, z: pz0, y: gy + (shop ? 0.25 : 0.03),   // shops sit just above the sidewalk (0.18) and block pavement, avoiding z-fight
       rot, savedCtl: ctx.controls?.enabled };
    root.clear(); root.add(entry.group);
    root.position.set(px0, cur.y, pz0); root.rotation.y = rot; root.updateMatrixWorld(true);
    root.visible = true;
    let box = null;
    if (shop) {   // world AABB of the shop footprint (inner shell face + 0.5 m wall), front pushed out over the facade
      const sw = door.facing === 'east' || door.facing === 'west';
      const hx = (sw ? entry.D : entry.W) / 2 - 0.45, hz = (sw ? entry.W : entry.D) / 2 - 0.45;
      const [fx, fz] = FACE_VEC[door.facing] || [0, 1];
      box = { minX: px0 - hx - Math.max(0, -fx) * 0.75, maxX: px0 + hx + Math.max(0, fx) * 0.75, minZ: pz0 - hz - Math.max(0, -fz) * 0.75, maxZ: pz0 + hz + Math.max(0, fz) * 0.75 };
    }
    setClip(lot, gy, true, box, stn ? entry.H + 1.5 : SHOP_CLIP_H);
    ctx.interiorOnly = true;   // inside any open interior only its own boxes collide: surface colliders (fence, podium, props, LRT piers) overlapping the footprint must not wedge the player
    if (entry.down) {   // underground station: cut the ground (terrain / roads / parks) over the footprint so the shaft is visible, and take over the floor query
      cur.voidY = cur.y + entry.minLevel * entry.S - 3;
      ctx.groundOverride = () => (cur ? cur.voidY : undefined);
      setGroundClip(entry, true);
    }
    parkRegistry();
    tint(true);
    // place the player 3.5 m inside the gate
    const [px, pz] = toWorld(0, entry.D / 2 - 3.5);
    const P = ctx.player;
    if (P) {
      if (!P.enabled) P.setEnabled(true);
      P.teleport(px, pz, undefined, false); P.position.set(px, cur.y, pz);   // exact spawn (>= 2.5 m inside the door line)
    } else if (ctx.controls) {
      ctx.controls.target.set(px, cur.y + 1.5, pz);
      const [cx, cz] = toWorld(0, entry.D / 2 - 1.5);
      ctx.camera.position.set(cx, cur.y + 2.6, cz);
    }
    const fb = box || lot;
    api.lastFootprint = Number.isFinite(fb.minX) ? { minX: fb.minX - 2, maxX: fb.maxX + 2, minZ: fb.minZ - 2, maxZ: fb.maxZ + 2 }
      : { minX: px0 - entry.W / 2 - 2, maxX: px0 + entry.W / 2 + 2, minZ: pz0 - entry.D / 2 - 2, maxZ: pz0 + entry.D / 2 + 2 };
    api.isInside = true;
    return true;
  }

  // ---- walkable surfaces as world boxes in ctx.buildingRegistry ----
  let serial = 0;
  function parkRegistry() {
    const reg = ctx.buildingRegistry; if (!reg) return;
    const n0 = reg.length, saved = [];
    for (let i = reg.length - 1; i >= 0; i--) if (reg[i].lotId === cur.lot.id && reg[i].boxes) { saved.unshift([i, reg[i]]); reg.splice(i, 1); }
    const boxes = [];
    for (const w of cur.entry.walk) {
      const [ax, az] = toWorld(w.minX, w.minZ), [bx, bz] = toWorld(w.maxX, w.maxZ);
      boxes.push({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz), y0: cur.y + w.y0, y1: cur.y + w.y1, role: 'interior' });
    }
    const mine = { lotId: -1, use: 'interior', boxes, roofY: cur.y, interior: true }, dummies = [];
    reg.push(mine);
    // the collision grid is rebuilt when registry.length changes: keep it different from the outside / previous interior state
    while (reg.length < n0 + 1 + (serial++ & 1)) { const d = { lotId: -1, use: 'pad', boxes: [] }; dummies.push(d); reg.push(d); }
    cur.reg = { saved, mine, dummies };
  }
  function unparkRegistry() {
    const reg = ctx.buildingRegistry; if (!reg || !cur.reg) return;
    const { saved, mine, dummies } = cur.reg;
    for (const x of [mine, ...dummies]) { const i = reg.indexOf(x); if (i >= 0) reg.splice(i, 1); }
    for (const [i, e] of saved) reg.splice(Math.min(i, reg.length), 0, e);
    cur.reg = null;
  }

  function exit() {
    if (!cur) return false;
    unparkRegistry(); drag = 0; stationUI.reset();
    const { door, savedCtl } = cur;
    setClip(null, 0, false); setGroundClip(null, false); ctx.groundOverride = null; ctx.interiorOnly = false;
    root.visible = false; root.clear();
    const [fx, fz] = FACE_VEC[door.facing] || [0, 1];
    const P = ctx.player;
    cur = null; api.isInside = false; cooldown = 1.5;
    if (P && P.enabled) { P.teleport(door.x + fx * 2.5, door.z + fz * 2.5, undefined, [fx, fz]); }   // clear, reachable spot on the street side
    else if (ctx.controls && savedCtl !== undefined) ctx.controls.enabled = savedCtl;
    return true;
  }

  const hit = (c, x, z) => {
    const px = Math.max(c.minX, Math.min(x, c.maxX)), pz = Math.max(c.minZ, Math.min(z, c.maxZ));
    return (x - px) ** 2 + (z - pz) ** 2 < RADIUS * RADIUS;
  };

  function update(dt) {
    cooldown = Math.max(0, cooldown - dt);
    const P = ctx.player;
    if (!cur) {
      if (!P || !P.enabled || P.mode === 'fly' || cooldown > 0) return;
      const p = P.position;
      // a teleport landing never enters: auto-enter stays disarmed until the player has been outside every door zone, then walks in
      if (P.teleportCount !== seenTp) { seenTp = P.teleportCount; armed = false; }
      let near = null;
      for (const d of doors) {
        if (ctx.hollow?.ownsDoor(d)) continue;   // hollow building: walk straight in, no scene cut
        if (Math.abs(p.x - d.x) > TRIGGER || Math.abs(p.z - d.z) > TRIGGER) continue;
        if (Math.abs(p.y - ctx.terrainHeight(d.x, d.z)) > 1.5) continue;
        near = d; break;
      }
      if (!near) armed = true;
      else if (armed && enter(near)) return;
      return;
    }
    tint(false);
    if (cur.entry.flicker) {   // dim, unreliable tube light (low-tier shops)
      const t = performance.now() * 0.001, f = 0.55 + 0.25 * Math.sin(t * 7.1) * Math.sin(t * 2.3) + (Math.sin(t * 31) > 0.93 ? -0.35 : 0);
      mats.light.color.setScalar(THREE.MathUtils.lerp(0.55, 1.0, lastNight < 0 ? 0 : lastNight) * Math.max(0.15, f));
    }
    if (ctx.controls) ctx.controls.enabled = false;   // map controls must not fight the orbit camera
    if (beltTex) beltTex.offset.y -= dt * 0.7 / (0.64);   // belt speed 0.7 m/s (one texture unit = 0.64 m)
    if (!P || !P.enabled) return;
    const { entry } = cur, p = P.position, cam = ctx.camera;
    let [lx, lz] = toLocal(p.x, p.z);
    const ox = lx, oz = lz;
    const fy = p.y - cur.y;                                   // feet height above the ground floor
    // escalator belts carry the player along the slope
    for (const e of entry.escalators) {
      if (lx < e.minX || lx > e.maxX || lz < e.minZ || lz > e.maxZ || fy < e.y0 - 0.1 || fy > e.y1 + 0.25) continue;
      if (e.axis === 'z') lz += e.dir * 0.7 * dt; else lx += e.dir * 0.7 * dt;
    }
    // exit through the gate (ground floor only)
    // strict: leave only by actually crossing the door line outward through the gate gap (never just near the spawn)
    const prevLz = cur.pl ? cur.pl[1] : lz, age = (cur.age = (cur.age || 0) + dt);
    if (fy < 1.2 && fy > -1.5 && age > 0.8 && lz > entry.D / 2 - 0.3 && prevLz > entry.D / 2 - 1.2 && lz >= prevLz - 0.01 && Math.abs(lx) < 2.5) { exit(); return; }
    // collision vs interior boxes (circle vs AABB, push out) + footprint bounds; swept from last frame's
    // resolved position in <= 0.2 m sub-steps so thin rails / walls cannot be tunnelled at low frame rates
    const resolve2 = (rx, rz) => {
      for (let it = 0; it < 3; it++) for (const c of entry.colliders) {
        if (fy >= c.y1 - 0.35 || fy + 1.8 <= c.y0) continue;   // other level / stepped over
        const px = Math.max(c.minX, Math.min(rx, c.maxX)), pz = Math.max(c.minZ, Math.min(rz, c.maxZ));
        const dx = rx - px, dz = rz - pz, d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (RADIUS - d) / d; rx += dx * k; rz += dz * k; }
        else {   // centre inside box: push along the shortest axis
          const a = rx - c.minX, b = c.maxX - rx, cc = rz - c.minZ, dd = c.maxZ - rz, m = Math.min(a, b, cc, dd);
          if (m === a) rx = c.minX - RADIUS; else if (m === b) rx = c.maxX + RADIUS; else if (m === cc) rz = c.minZ - RADIUS; else rz = c.maxZ + RADIUS;
        }
      }
      return [Math.max(-entry.W / 2 + 0.3, Math.min(entry.W / 2 - 0.3, rx)), Math.max(-entry.D / 2 + 0.3, Math.min(entry.D / 2, rz))];
    };
    const pv = cur.pl, tx = lx, tz = lz;
    const dist = pv ? Math.hypot(tx - pv[0], tz - pv[1]) : 0;
    if (pv && dist > 0.2 && dist < 6) {
      let sx = pv[0], sz = pv[1];
      const n = Math.ceil(dist / 0.2);
      for (let i = 1; i <= n; i++) [sx, sz] = resolve2(sx + (tx - sx) / (n - i + 1), sz + (tz - sz) / (n - i + 1));
      lx = sx; lz = sz;
    } else [lx, lz] = resolve2(lx, lz);
    cur.pl = [lx, lz];
    if (lx !== ox || lz !== oz) {
      const [wx, wz] = toWorld(lx, lz);
      cam.position.x += wx - p.x; cam.position.z += wz - p.z;
      p.x = wx; p.z = wz;
    }
    if (entry.items?.length) stationUI.update(entry, lx, lz, fy, dt);
    orbitCamera(dt, p, fy);
  }

  // ---- orbit camera (right / left drag = yaw + pitch, wheel = distance 2..25 m) ----
  // The player module owns WASD and its own private yaw (camera-relative walking). We mirror its yaw by forwarding every
  // drag to it (left-drag is forwarded as a synthetic right-drag) so walking stays relative to the view; yaw is
  // re-derived from the player's own camera whenever the player stands still, so drift cannot build up.
  const D2R = Math.PI / 180, PITCH_MIN = -80 * D2R, PITCH_MAX = 60 * D2R;
  const dom = renderer.domElement;
  const inUI = (t) => t && t.closest && t.closest('#ui-root');
  let lastX = null, lastY = null;
  let drag = 0;   // 0 none, 1 real right-drag, 2 left-drag (forwarded)
  const fwdEv = (type, e, button) => dom.dispatchEvent(new PointerEvent(type, { pointerId: e.pointerId, button, bubbles: true, movementX: e.movementX || 0, movementY: e.movementY || 0 }));
  window.addEventListener('pointerdown', (e) => {
    if (!cur || !e.isTrusted || e.target !== dom || inUI(e.target)) return;
    lastX = e.clientX; lastY = e.clientY;
    if (e.button === 2) drag = 1;
    else if (e.button === 0) { drag = 2; try { dom.setPointerCapture(e.pointerId); } catch (_) {} fwdEv('pointerdown', e, 2); }
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!drag || !cur || !e.isTrusted) return;
    const mx = lastX === null ? 0 : e.clientX - lastX, my = lastY === null ? 0 : e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    cur.yaw -= mx * 0.005;
    cur.pitch = THREE.MathUtils.clamp(cur.pitch + my * 0.005, PITCH_MIN, PITCH_MAX);
    if (drag === 2) fwdEv('pointermove', e, 2);
  }, true);
  const endDrag = (e) => {
    if (!drag || !e.isTrusted) return;
    if (drag === 2) { fwdEv('pointerup', e, 2); try { dom.releasePointerCapture(e.pointerId); } catch (_) {} }
    drag = 0;
  };
  window.addEventListener('pointerup', endDrag, true);
  window.addEventListener('pointercancel', endDrag, true);
  window.addEventListener('wheel', (e) => {
    if (!cur || inUI(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    if (cur.yaw === undefined) return;
    let dx = e.deltaX, dy = e.deltaY;
    if (e.shiftKey && dx === 0) { dx = dy; dy = 0; }
    if (dx) cur.yaw -= THREE.MathUtils.clamp(dx, -200, 200) * 0.005;
    if (dy) cur.distWant = THREE.MathUtils.clamp(cur.distWant * Math.exp(THREE.MathUtils.clamp(dy, -200, 200) * 0.0012), 2, 25);
  }, { capture: true, passive: false });

  /** ray (local coords) vs interior walls / slabs; returns hit distance or Infinity */
  function rayHit(o, d, maxT) {
    let best = Infinity;
    const test = (b, y0, y1) => {
      let t0 = 0, t1 = maxT;
      const lo = [b.minX - 0.12, y0 - 0.12, b.minZ - 0.12], hi = [b.maxX + 0.12, y1 + 0.12, b.maxZ + 0.12];
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return; continue; }
        let a = (lo[i] - o[i]) / d[i], c = (hi[i] - o[i]) / d[i];
        if (a > c) { const t = a; a = c; c = t; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        if (t0 > t1) return;
      }
      if (t0 > 0 && t0 < best) best = t0;
    };
    const base = cur.y, { entry } = cur;
    for (const c of entry.colliders) if (c.y1 - c.y0 >= 2) test(c, c.y0, c.y1);        // walls (rails / furniture are lower)
    for (const w of entry.walk) if (w.y1 - w.y0 <= 0.6 && w.maxX - w.minX > 2.5 && w.maxZ - w.minZ > 2.5) test(w, w.y0, w.y1);   // slabs
    return best;
  }

  function orbitCamera(dt, p, fy) {
    const cam = ctx.camera, { entry } = cur;
    if (cur.yaw === undefined) {   // first frame: adopt the player's own camera direction, then take over
      cur.dist = 7; cur.distWant = 7; cur.pitch = 0.5; still = 0;
      cur.yaw = Math.atan2(cam.position.x - p.x, cam.position.z - p.z);
      cur.lastP = [p.x, p.z]; cur.piv = new THREE.Vector3(p.x, p.y + 1.5, p.z);
    }
    // The orbit yaw is the single source of truth: pick up Q/E turns the player module applied, then push it back so
    // walking stays camera-relative. (Never re-derive it from the camera: that is what used to snap the view back.)
    const P = ctx.player;
    if (P?.getYaw) {
      if (!drag && cur.pyaw !== undefined) cur.yaw += P.getYaw() - cur.pyaw;
      P.setYaw(cur.yaw); cur.pyaw = P.getYaw();
    }
    cur.lastP[0] = p.x; cur.lastP[1] = p.z;
    cur.piv.lerp(_v.set(p.x, p.y + 1.5, p.z), 1 - Math.exp(-dt * 14));
    const piv = cur.piv, cp = Math.cos(cur.pitch);
    const dx = Math.sin(cur.yaw) * cp, dy = Math.sin(cur.pitch), dz = Math.cos(cur.yaw) * cp;
    let want = cur.distWant;
    // walls / slabs (local space)
    const [lox, loz] = toLocal(piv.x, piv.z), [lex, lez] = toLocal(piv.x + dx, piv.z + dz);
    const o = [lox, piv.y - cur.y, loz], d = [lex - lox, dy, lez - loz];
    want = Math.min(want, rayHit(o, d, want + 0.5) - 0.4);
    // footprint (the gate gap stays open so the player can be seen leaving)
    const hx = entry.W / 2 - 0.5, hz = entry.D / 2 - 0.5;
    if (Math.abs(d[0]) > 1e-6) want = Math.min(want, ((d[0] > 0 ? hx : -hx) - o[0]) / d[0]);
    if (Math.abs(d[2]) > 1e-6) {
      const tz = ((d[2] > 0 ? hz : -hz) - o[2]) / d[2];
      const gate = d[2] > 0 && Math.abs(o[0] + d[0] * tz) < 2.5;
      if (!gate) want = Math.min(want, tz);
    }
    // floor / ceiling of the current level
    const lvl = Math.max(entry.minLevel, Math.min(entry.minLevel + entry.levels - 1, Math.floor((fy + 0.4) / entry.S)));
    // down stations: only the top level has a ceiling to clamp to (lower ceilings are slabs, handled by rayHit, so the camera can look down / up the shafts)
    const yLo = lvl * entry.S + 0.25, yHi = entry.down && lvl < 0 ? Infinity : lvl * entry.S + entry.sh - 0.3, oy = o[1];
    if (dy > 1e-6) want = Math.min(want, (yHi - oy) / dy); else if (dy < -1e-6) want = Math.min(want, (yLo - oy) / dy);
    want = Math.max(0.6, want);
    if (cur.snapD || want < cur.dist) cur.dist = want; else cur.dist += (want - cur.dist) * (1 - Math.exp(-dt * 5));
    cur.snapD = false;
    cam.position.set(piv.x + dx * cur.dist, piv.y + dy * cur.dist, piv.z + dz * cur.dist);
    cam.lookAt(piv);
  }
  let still = 0;
  const _v = new THREE.Vector3();

  window.addEventListener('keydown', (e) => { if (cur && e.code === 'Escape' && performance.now() - (window.__plUnlockT || -1e9) > 150) exit(); });
  ctx.onUpdate((dt) => update(dt));

  const api = {
    enter, exit, doors, isInside: false, station: stationUI,
    /** true if enter(door) can build an interior for this door (any door object with lotId / type) */
    supports(door) { if (door && (hollowLrt.has(door.id) || isHollowPublicDoor(plan, door))) return false; const lot = door && lotOf(door.lotId); return !!(lot && KINDS[useOf(door, lot)]) || !!(door && door.type === 'station' && KINDS.trainStation); },
    get current() { return cur ? cur.door : null; },
    /** station interactables of the current interior (local coords) + local->world helper (debug / tests) */
    get items() { return cur?.entry.items || []; },
    localToWorld(lx, lz, level = 0) { const [x, z] = toWorld(lx, lz); return { x, z, y: cur.y + level * cur.entry.S }; },
    get cacheSize() { return cache.size; },
    stats() { return cur ? { ...cur.entry.stats, drawCalls: root.children[0]?.children.length ?? 0 } : null; },
    /** debug helper: first door of a landmark type, e.g. firstDoor('schoolElementary') */
    firstDoor(use) { return doors.find(d => lotOf(d.lotId).use === use); },
  };
  ctx.openInterior = api;
  console.info('[openInterior] ready:', doors.length, 'open doors (no geometry built)');
  return api;
}
