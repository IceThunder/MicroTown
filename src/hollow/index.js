// =====================================================================
//  Hollow buildings (HOLLOW.md): real, walk-in buildings in the city scene (no scene cut).
//    const H = createHollow(ctx)      -> ctx.hollow
//    H.register({ id, kind, bounds, buildShell(api), buildInterior(api), streamRadius, disposeRadius, lotIds? })
//  api (shell + interior): group, addCollider(box), addHole(rect), mat(name), box(mat,x0,y0,z0,x1,y1,z1,opts) / quad / floor
//  (merged writers: shell geometry is merged per 480 m chunk, interior geometry per material), THREE, ctx, id.
//  buildInterior may be a generator function (yield = give the frame back; stepped under an ~8 ms budget).
//  STREAMED SHELLS (opt-in): def.shellStream = true  (+ optional def.anchor = {x,z}, default bounds centre) puts the entry's buildShell into
//  a SHELL_TILE (240 m) tile instead of the permanent 480 m chunks. A tile's shells (merged meshes + colliders) are built (generator-paced)
//  when the focus (player / orbit target) is within SHELL_BUILD_R of the tile and disposed beyond SHELL_DROP_R. Interiors of streamed entries
//  load only while their tile is live. While a tile is live, ctx.hollowPlinth.get(tileKey) (the cheap closed ground floor drawn by
//  buildings.js) is hidden; it is shown again before the shells are disposed, so there is never a hole.
//  Far proxies of hollow PUBLIC buildings (landmarks.js) are hidden the same way via ctx.hollowProxy (tileKey -> { visible }).
//  Default (shellStream falsy): permanent shell built once at register(), exactly as before.
//  Colliders go through src/core/colliders.js dynamic sets -> same grid the player and vehicles query.
// =====================================================================
import { getColliders } from '../core/colliders.js';
import { createMaterialLib } from './materials.js';
import { MeshBuf } from './meshbuf.js';
import { SHELL_TILE, shellTileKey } from './lots.js';
import { buildMetroStation } from './samples/metroStation.js';
import { buildLrtStation } from './samples/lrtStation.js';
import { buildCityShops } from './city/shops.js';
import { buildCityLrtStations } from './city/lrt.js';
import { buildCityMetroStations } from './city/metro.js';
import { buildCityPublic } from './city/public.js';
import { buildCityUndergroundStreets } from './city/undergroundStreets.js';

const CHUNK = 480, MAX_LOADED = 12, BUDGET_MS = 8;
const SHELL_BUILD_R = 350, SHELL_DROP_R = 500, SHELL_SHARE = 0.6, SHELL_BOOST_MS = 25;

export function createHollow(ctx) {
  if (ctx.hollow) return ctx.hollow;
  const { THREE } = ctx;
  const lib = createMaterialLib(ctx);
  const col = getColliders(ctx);
  const root = new THREE.Group();
  ctx.addLayer('hollow', root);
  const entries = new Map(), chunks = new Map(), tiles = new Map(), plain = [], loadedSet = new Set();
  const doorLots = new Set(), doorStations = new Set(), publicLots = new Set();
  const stats = { registered: 0, loaded: 0, building: 0, shellDraw: 0, lastInteriorMs: 0, maxInteriorMs: 0, builds: 0,
    tiles: 0, tilesLive: 0, tilesBuilding: 0, tileShells: 0, shellTris: 0, shellBuilds: 0, lastShellMs: 0, maxShellMs: 0, maxStepMs: 0 };
  let acc = 1, queue = [], shellQueue = [], shellJob = null, curBuild = null, focusTile = null;

  const mkApi = (e, buf, group, sink, which) => ({
    THREE, ctx, id: e.id, group, mat: lib.mat, lib,
    box: (...a) => buf.box(...a), quad: (...a) => buf.quad(...a), floor: (...a) => buf.floor(...a),
    addCollider(b) { sink.boxes.push(b); return b; },
    addHole(r) { sink.holes.push(r); return r; },
    get nightFactor() { return ctx.nightFactor; },
  });

  function chunkFor(x, z) {
    const k = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
    let c = chunks.get(k);
    if (!c) { c = { buf: new MeshBuf(), group: new THREE.Group(), dirty: true }; c.group.name = 'hollowShell:' + k; root.add(c.group); chunks.set(k, c);
      // far views: permanent shells (stations) of a chunk are hidden beyond ~1.4 km (supervisor: far overview draw calls)
      if (ctx.lod) ctx.lod.register(c.group, { far: 1400, center: new THREE.Vector3((Math.floor(x / CHUNK) + 0.5) * CHUNK, 10, (Math.floor(z / CHUNK) + 0.5) * CHUNK), radius: CHUNK * 0.75 }); }
    return c;
  }
  function flush() {
    stats.shellDraw = 0;
    for (const c of chunks.values()) {
      if (c.dirty) {
        for (const m of [...c.group.children]) { if (m.isMesh) { m.geometry.dispose(); c.group.remove(m); } }
        c.buf.flush(THREE, c.group, lib);
        c.dirty = false;
      }
      stats.shellDraw += c.group.children.filter(o => o.isMesh).length;
    }
  }

  function register(def) {
    if (entries.has(def.id)) return entries.get(def.id);
    const b = def.bounds;
    const e = { def, id: def.id, bounds: b, state: 'none', dist: Infinity, stream: def.streamRadius ?? 90, dispose: def.disposeRadius ?? 130,
      meta: def.meta, ig: null, gen: null, sink: null, buf: null, t: 0 };
    entries.set(def.id, e); stats.registered++;
    for (const l of def.lotIds || []) { doorLots.add(l); if (def.kind === 'public') publicLots.add(l); }
    for (const sId of def.stationIds || []) doorStations.add(sId);
    if (def.buildShell && def.shellStream) {
      const a = def.anchor || { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
      const t = tileFor(a.x, a.z); t.entries.push(e); e.tile = t; stats.tileShells++;
    } else if (def.buildShell) {
      const c = chunkFor((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
      const sink = { boxes: [], holes: [] };
      const sg = new THREE.Group(); sg.name = 'shell:' + def.id; root.add(sg);
      def.buildShell(mkApi(e, c.buf, sg, sink, 'shell'));
      c.dirty = true;
      if (sink.boxes.length) col.addSet(def.id + ':shell', sink.boxes);
      if (sink.holes.length) col.addHole(def.id + ':shell', sink.holes);
      e.shellGroup = sg;
    }
    if (!e.tile) plain.push(e);
    return e;
  }

  // ---------------- streamed shell tiles ----------------
  function tileFor(x, z) {
    const key = shellTileKey(x, z);
    let t = tiles.get(key);
    if (!t) {
      const i = Math.floor(x / SHELL_TILE), j = Math.floor(z / SHELL_TILE);
      t = { key, minX: i * SHELL_TILE, maxX: (i + 1) * SHELL_TILE, minZ: j * SHELL_TILE, maxZ: (j + 1) * SHELL_TILE, entries: [], state: 'none', dist: Infinity, group: null, gen: null, setIds: [], tris: 0 };
      tiles.set(key, t); stats.tiles++;
    }
    return t;
  }
  const setPlinth = (t, vis) => {
    const m = ctx.hollowPlinth && ctx.hollowPlinth.get(t.key); if (m) m.visible = vis;
    const p = ctx.hollowProxy && ctx.hollowProxy.get(t.key); if (p) p.visible = vis;   // far proxy of the hollow public buildings of the tile (landmarks.js)
  };
  function* shellGen(t) {
    const buf = new MeshBuf(), sink = { boxes: [], holes: [] }, group = new THREE.Group();
    group.name = 'hollowShellTile:' + t.key; t.buf = buf;
    let n = 0, setN = 0;
    const commit = () => {
      if (sink.boxes.length) { const id = 'tile:' + t.key + ':s' + setN++; col.addSet(id, sink.boxes); t.setIds.push(id); sink.boxes = []; }
      if (sink.holes.length) { const id = 'tile:' + t.key + ':h' + setN++; col.addHole(id, sink.holes); t.holeIds.push(id); sink.holes = []; }
    };
    t.holeIds = [];
    for (const e of t.entries) {
      e.def.buildShell(mkApi(e, buf, group, sink, 'shell'));
      if (sink.boxes.length > 300) commit();
      if ((++n & 7) === 0) yield;
    }
    commit(); yield;
    for (const m of buf.flush(THREE, group, lib, { cast: false })) { m.frustumCulled = true; t.tris += m.geometry.index.count / 3; }
    t.buf = null;
    root.add(group); t.group = group;
    t.state = 'live'; stats.shellBuilds++;
    setPlinth(t, false);     // only now (real shells in place) does the closed ground floor go away
  }
  function disposeTile(t) {
    if (t.state === 'none') return;
    setPlinth(t, true);      // closed ground floor back first: no frame without a ground floor
    for (const e of t.entries) if (e.state !== 'none') disposeInterior(e);
    if (t.group) { t.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); root.remove(t.group); t.group = null; }
    for (const id of t.setIds) col.removeSet(id);
    for (const id of t.holeIds || []) col.removeHole(id);
    t.setIds = []; t.holeIds = []; t.gen = null; t.buf = null; t.tris = 0; t.state = 'none';
    if (shellJob === t) shellJob = null;
  }
  /** build a tile's shells right now (blocking; for tests / teleports) */
  function ensureTile(t) {
    if (t.state === 'live') return;
    if (t.state === 'none') { t.state = 'building'; t.gen = shellGen(t); }
    while (!t.gen.next().done);
    t.gen = null; if (shellJob === t) shellJob = null;
  }

  function startBuild(e) {
    e.state = 'building'; e.t = 0; loadedSet.add(e); curBuild = e;
    e.buf = new MeshBuf(); e.sink = { boxes: [], holes: [] };
    e.ig = new THREE.Group(); e.ig.name = 'interior:' + e.id; root.add(e.ig);
    const r = e.def.buildInterior(mkApi(e, e.buf, e.ig, e.sink, 'interior'));
    e.gen = r && typeof r.next === 'function' ? r : null;
  }
  function finishBuild(e) {
    const f0 = performance.now();
    for (const m of e.buf.flush(THREE, e.ig, lib, { cast: false })) m.frustumCulled = true;
    e.t += performance.now() - f0;
    if (e.sink.boxes.length) col.addSet(e.id + ':int', e.sink.boxes);
    if (e.sink.holes.length) col.addHole(e.id + ':int', e.sink.holes);
    e.buf = null; e.gen = null; e.state = 'ready'; stats.builds++; if (curBuild === e) curBuild = null;
    stats.lastInteriorMs = e.t; stats.maxInteriorMs = Math.max(stats.maxInteriorMs, e.t);
  }
  function disposeInterior(e) {
    if (e.state === 'none') return;
    if (e.ig) {
      e.ig.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      root.remove(e.ig); e.ig = null;
    }
    col.removeSet(e.id + ':int'); col.removeHole(e.id + ':int');
    e.buf = null; e.gen = null; e.sink = null; e.state = 'none'; loadedSet.delete(e); if (curBuild === e) curBuild = null;
  }

  function focus() {
    const P = ctx.player;
    return P && P.enabled ? P.position : ctx.controls.target;
  }
  function refresh() {
    const f = focus(), want = [];
    const consider = (e) => {
      const b = e.bounds;
      const dx = Math.max(b.minX - f.x, 0, f.x - b.maxX), dz = Math.max(b.minZ - f.z, 0, f.z - b.maxZ);
      e.dist = Math.hypot(dx, dz);
      const loaded = e.state !== 'none';
      if (!e.def.buildInterior) return;
      if (e.dist <= e.stream || (loaded && e.dist <= e.dispose)) want.push(e);
      else if (loaded) disposeInterior(e);
    };
    for (const e of plain) consider(e);
    // streamed shell tiles: build near, dispose far (hysteresis), nearest first
    shellQueue = []; focusTile = null;
    for (const t of tiles.values()) {
      const dx = Math.max(t.minX - f.x, 0, f.x - t.maxX), dz = Math.max(t.minZ - f.z, 0, f.z - t.maxZ);
      t.dist = Math.hypot(dx, dz);
      if (t.dist === 0) focusTile = t;
      if (t.state === 'none') { if (t.dist <= SHELL_BUILD_R) shellQueue.push(t); }
      else if (t.dist > SHELL_DROP_R) disposeTile(t);
      if (t.state === 'live') for (const e of t.entries) if (e.def.buildInterior) consider(e);
    }
    shellQueue.sort((a, b) => a.dist - b.dist);
    want.sort((a, b) => a.dist - b.dist);
    want.forEach((e, i) => { if (i >= MAX_LOADED && e.state !== 'none') disposeInterior(e); });
    queue = want.slice(0, MAX_LOADED).filter(e => e.state === 'none' && e.dist <= e.stream);
    stats.loaded = 0; stats.building = 0;
    for (const e of loadedSet) { if (e.state === 'ready') stats.loaded++; else if (e.state === 'building') stats.building++; }
    let live = 0, bld = 0, tris = 0;
    for (const t of tiles.values()) { if (t.state === 'live') { live++; tris += t.tris; } else if (t.state === 'building') bld++; }
    stats.tilesLive = live; stats.tilesBuilding = bld; stats.shellTris = tris;
  }
  function pump() {
    const t0 = performance.now();
    // phase 1: streamed shells (a larger slice when the tile under the focus is not live yet: teleport)
    const boost = focusTile && focusTile.state !== 'live';
    const shellBudget = boost ? SHELL_BOOST_MS : BUDGET_MS * SHELL_SHARE;
    while (shellJob || shellQueue.length) {
      if (!shellJob) {
        const t = shellQueue.shift();
        if (!t || t.state !== 'none') continue;
        t.state = 'building'; t.gen = shellGen(t); t.t = 0; shellJob = t;
      }
      const s = performance.now();
      const done = shellJob.gen.next().done;
      const dt = performance.now() - s;
      stats.maxStepMs = Math.max(stats.maxStepMs, dt); shellJob.t += dt;
      if (done) { stats.lastShellMs = shellJob.t; stats.maxShellMs = Math.max(stats.maxShellMs, shellJob.t); shellJob.gen = null; shellJob = null; }
      if (performance.now() - t0 >= shellBudget) break;
    }
    // phase 2: interiors
    if (performance.now() - t0 >= BUDGET_MS && !boost) return;
    do {
      let cur = curBuild;
      if (!cur) { cur = queue.shift(); if (!cur) return; if (cur.state !== 'none' || (cur.tile && cur.tile.state !== 'live')) continue; startBuild(cur); }
      const s = performance.now();
      let done = true;
      if (cur.gen) done = cur.gen.next().done;
      cur.t += performance.now() - s;
      if (done) finishBuild(cur);
    } while (performance.now() - t0 < BUDGET_MS);
  }

  const H = {
    register, flush, lib, root, stats, entries, tiles,
    /** is the streamed-shell tile under (x,z) live (real shells present, plinth hidden)? */
    shellLive: (x, z) => tiles.get(shellTileKey(x, z))?.state === 'live',
    /** build the streamed shell tile under (x,z) synchronously (tests / teleports) */
    ensureShells(x, z) { const t = tiles.get(shellTileKey(x, z)); if (t) ensureTile(t); },
    /** doors that belong to a hollow building are open openings: no E prompt */
    ownsDoor(d) { return (doorLots.has(d.lotId) && (d.type === 'shop' || d.type === 'station')) || (!!d.stationId && doorStations.has(d.stationId)) || (d.kind === 'open' && publicLots.has(d.lotId)); },
    isLoaded: (id) => entries.get(id)?.state === 'ready',
    refresh, update(dt) {
      if (chunks.size) { let dirty = false; for (const c of chunks.values()) if (c.dirty) dirty = true; if (dirty) flush(); }
      acc += dt; if (acc > 0.25) { acc = 0; refresh(); }
      pump();
    },
  };
  ctx.hollow = H;
  ctx.onUpdate((dt) => H.update(dt));
  return H;
}

/** pipeline step: creates ctx.hollow and registers the samples */
export async function buildHollowSamples(ctx) {
  const H = createHollow(ctx);
  // (the block-976 walk-in sample is now an ordinary hollow-shop block: see city/shops.js)
  buildMetroStation(ctx, H);
  buildLrtStation(ctx, H);
  // city-wide rollout (phase 1): each skips the sample it was generalised from if that sample still registers itself
  buildCityShops(ctx, H);
  buildCityLrtStations(ctx, H);
  buildCityMetroStations(ctx, H);
  // phase 2
  buildCityPublic(ctx, H);
  buildCityUndergroundStreets(ctx, H);
  H.flush(); H.refresh();
}
