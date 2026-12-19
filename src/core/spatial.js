// Shared read-only spatial aggregator and semantic SpatialClaims contract (Issue #83 / #81 Step 2).
//
// Aggregates existing world geometry lazily on a 40 m grid:
//   - keepout:metro  -> metroEntranceRects(plan) + HOLLOW_S4_KEEPOUT (when S4 is present), normalised to {minX,maxX,minZ,maxZ}
//   - keepout:hollow -> ctx.hollow.entries bounds (auto-synced whenever ctx.hollow or entries.size changes)
//   - keepout:pier   -> plan.transit.piers footprints
//   - keepout:door   -> plan.doors points (indexed lazily on door queries / summary / checkDoors)
//   - hole:terrain   -> explicit hole claims + ctx colliders hole query (colliders.js only exposes hasHoles/inHole)
// Plus explicit semantic claims registered via claim()/removeClaim().
//
// Mounting createSpatial(ctx) early in src/main.js is safe: nothing touches colliders, terrain, hollow,
// or metroEntranceRects until the first query / placeable() / summary() / refresh() call.
import { getColliders } from './colliders.js';
import { getRoadQuery } from '../plan/roadQuery.js';
import { metroEntranceRects } from '../hollow/city/metro.js';
import { HOLLOW_S4_KEEPOUT } from '../hollow/samples/metroStationInfo.js';
import { createTerrainProbe } from '../districts/dry.js';

export const CLAIM_TAGS = Object.freeze([
  'hole:terrain',
  'keepout:metro',
  'keepout:hollow',
  'keepout:door',
  'keepout:pier',
  'curb:no_parking',
  'curb:bus_stop',
  'curb:fire_lane',
  'custom',
]);

const G = 40;
const key = (i, j) => (i + 512) * 2048 + (j + 512);
const inRect = (x, z, r, q) => x + r > q.minX && x - r < q.maxX && z + r > q.minZ && z - r < q.maxZ;
const rectsOverlap = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

function normRect(r, pad = 0) {
  if (!r) return null;
  const x0 = r.minX ?? r.x0, x1 = r.maxX ?? r.x1;
  const z0 = r.minZ ?? r.z0, z1 = r.maxZ ?? r.z1;
  if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isFinite(z0) || !Number.isFinite(z1)) return null;
  const minX = x0 - pad, maxX = x1 + pad, minZ = z0 - pad, maxZ = z1 + pad;
  if (!(minX < maxX && minZ < maxZ)) return null;
  return { minX, maxX, minZ, maxZ };
}

function normPointOrRect(r, pad = 0) {
  if (!r) return null;
  const x0 = r.minX ?? r.x0, x1 = r.maxX ?? r.x1;
  const z0 = r.minZ ?? r.z0, z1 = r.maxZ ?? r.z1;
  if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isFinite(z0) || !Number.isFinite(z1)) return null;
  if (x0 > x1 || z0 > z1) return null;
  return { minX: x0 - pad, maxX: x1 + pad, minZ: z0 - pad, maxZ: z1 + pad };
}

function insertGrid(grid, c) {
  const i0 = Math.floor(c.minX / G), i1 = Math.floor(c.maxX / G);
  const j0 = Math.floor(c.minZ / G), j1 = Math.floor(c.maxZ / G);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const k = key(i, j);
    let a = grid.get(k);
    if (!a) grid.set(k, (a = []));
    a.push(c);
  }
}

function removeGrid(grid, c) {
  const i0 = Math.floor(c.minX / G), i1 = Math.floor(c.maxX / G);
  const j0 = Math.floor(c.minZ / G), j1 = Math.floor(c.maxZ / G);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const k = key(i, j);
    const a = grid.get(k);
    if (!a) continue;
    const idx = a.indexOf(c);
    if (idx >= 0) a.splice(idx, 1);
    if (!a.length) grid.delete(k);
  }
}

function collectGrid(grid, rect, out, seen, tagFilter) {
  const i0 = Math.floor(rect.minX / G), i1 = Math.floor(rect.maxX / G);
  const j0 = Math.floor(rect.minZ / G), j1 = Math.floor(rect.maxZ / G);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = grid.get(key(i, j));
    if (!a) continue;
    for (let m = 0; m < a.length; m++) {
      const c = a[m];
      if (tagFilter && c.tag !== tagFilter) continue;
      if (!seen.has(c) && rectsOverlap(c, rect)) {
        seen.add(c);
        out.push(c);
      }
    }
  }
}

function hitGrid(grid, x, z, r, tagFilter) {
  const i0 = Math.floor((x - r) / G), i1 = Math.floor((x + r) / G);
  const j0 = Math.floor((z - r) / G), j1 = Math.floor((z + r) / G);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = grid.get(key(i, j));
    if (!a) continue;
    for (let m = 0; m < a.length; m++) {
      const c = a[m];
      if (tagFilter && c.tag !== tagFilter) continue;
      if (inRect(x, z, r, c)) return true;
    }
  }
  return false;
}

export function createSpatial(ctx) {
  const { plan } = ctx;
  const customClaims = new Map();
  const customGrid = new Map();
  let nextId = 0;
  let holeClaimCount = 0;

  let metroBuilt = false, metroCount = 0;
  const metroGrid = new Map();

  let hollowRef = null, hollowSize = -1, hollowCount = 0;
  const hollowGrid = new Map();

  let piersBuilt = false, pierCount = 0;
  const pierGrid = new Map();

  let doorsBuilt = false, doorCount = 0;
  const doorGrid = new Map();

  let heightAt = null;
  let rq = null;

  const getHeightAt = () => heightAt || (heightAt = ctx.terrainHeight ? createTerrainProbe(ctx) : () => 0);
  const getRq = () => rq || (rq = ctx.roadQuery || getRoadQuery(plan));

  function buildMetro() {
    metroGrid.clear();
    metroCount = 0;
    const raw = [];
    try {
      const list = metroEntranceRects(plan) || [];
      for (let i = 0; i < list.length; i++) raw.push(list[i]);
    } catch { /* minimal plan without metro layout */ }
    if ((plan.transit?.stations || []).some((s) => s.id === 'S4')) {
      for (let i = 0; i < HOLLOW_S4_KEEPOUT.length; i++) raw.push(HOLLOW_S4_KEEPOUT[i]);
    }
    for (let i = 0; i < raw.length; i++) {
      const src = raw[i];
      const n = normRect(src);
      if (!n) continue;
      const c = {
        id: 'metro:' + (src.id || 'm') + ':' + i,
        tag: 'keepout:metro',
        minX: n.minX, maxX: n.maxX, minZ: n.minZ, maxZ: n.maxZ,
        pad: 0, y0: -Infinity, y1: Infinity,
        meta: { stationId: src.id || null, eids: src.eids || null },
      };
      insertGrid(metroGrid, c);
      metroCount++;
    }
    metroBuilt = true;
  }

  function syncHollow() {
    const h = ctx.hollow || null;
    const sz = h && h.entries ? h.entries.size : 0;
    if (h === hollowRef && sz === hollowSize) return;
    hollowGrid.clear();
    hollowCount = 0;
    hollowRef = h;
    hollowSize = sz;
    if (h && h.entries) {
      for (const e of h.entries.values()) {
        const n = normRect(e.bounds);
        if (!n) continue;
        const c = {
          id: 'hollow:' + e.id,
          tag: 'keepout:hollow',
          minX: n.minX, maxX: n.maxX, minZ: n.minZ, maxZ: n.maxZ,
          pad: 0,
          y0: e.bounds.y0 ?? -Infinity,
          y1: e.bounds.y1 ?? Infinity,
          meta: { entryId: e.id, kind: e.def?.kind || null },
          // precomputed for legacyKitCompat district filter (matches districts/kit.js line 20)
          _cx: (n.minX + n.maxX) / 2,
          _cz: (n.minZ + n.maxZ) / 2,
          _span: Math.max(n.maxX - n.minX, n.maxZ - n.minZ),
        };
        insertGrid(hollowGrid, c);
        hollowCount++;
      }
    }
  }

  function buildPiers() {
    pierGrid.clear();
    pierCount = 0;
    const piers = plan.transit?.piers || [];
    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const pr = p.r > 0 ? p.r : 0.8;
      const c = {
        id: 'pier:' + i,
        tag: 'keepout:pier',
        minX: p.x - pr, maxX: p.x + pr, minZ: p.z - pr, maxZ: p.z + pr,
        pad: 0, y0: -1, y1: 12,
        meta: { x: p.x, z: p.z, r: pr },
      };
      insertGrid(pierGrid, c);
      pierCount++;
    }
    piersBuilt = true;
  }

  function buildDoors() {
    doorGrid.clear();
    doorCount = 0;
    const doors = plan.doors || [];
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (!Number.isFinite(d.x) || !Number.isFinite(d.z)) continue;
      const y = Number.isFinite(d.y) ? d.y : (d.floor || 0) * 3.2;
      const c = {
        id: 'door:' + (d.id ?? i),
        tag: 'keepout:door',
        minX: d.x, maxX: d.x, minZ: d.z, maxZ: d.z,
        pad: 0, y0: y, y1: y + 2.4,
        meta: {
          doorId: d.id ?? i,
          lotId: d.lotId ?? null,
          type: d.type || null,
          kind: d.kind || null,
          facing: d.facing || null,
          floor: d.floor || 0,
          lobbyGhost: !!d.lobbyGhost,
        },
      };
      insertGrid(doorGrid, c);
      doorCount++;
    }
    doorsBuilt = true;
  }

  const ensureMetro = () => { if (!metroBuilt) buildMetro(); };
  const ensurePiers = () => { if (!piersBuilt) buildPiers(); };
  const ensureDoors = () => { if (!doorsBuilt) buildDoors(); };

  function refresh() {
    rq = ctx.roadQuery || getRoadQuery(plan);
    heightAt = ctx.terrainHeight ? createTerrainProbe(ctx) : () => 0;
    buildMetro();
    hollowRef = null; hollowSize = -1;
    syncHollow();
    buildPiers();
    buildDoors();
    getColliders(ctx).ensure();
  }

  function claim(rect, opts = {}) {
    const tag = opts.tag ?? 'custom';
    const pad = opts.pad ?? 0;
    const n = normRect(rect, pad);
    if (!n) throw new Error('spatial.claim: invalid rect');
    const id = opts.id ?? ('claim:' + (++nextId));
    if (customClaims.has(id)) removeClaim(id);
    const c = {
      id,
      tag,
      minX: n.minX, maxX: n.maxX, minZ: n.minZ, maxZ: n.maxZ,
      pad,
      y0: opts.y0 ?? -Infinity,
      y1: opts.y1 ?? Infinity,
      meta: opts.meta ?? null,
    };
    customClaims.set(id, c);
    insertGrid(customGrid, c);
    if (tag === 'hole:terrain') holeClaimCount++;
    return id;
  }

  function removeClaim(id) {
    const c = customClaims.get(id);
    if (!c) return false;
    customClaims.delete(id);
    removeGrid(customGrid, c);
    if (c.tag === 'hole:terrain') holeClaimCount--;
    return true;
  }

  function query(rect, opts = {}) {
    const n = normPointOrRect(rect);
    if (!n) return [];
    const tag = opts.tag;
    const out = [], seen = new Set();
    if (!tag || tag === 'keepout:metro') { ensureMetro(); collectGrid(metroGrid, n, out, seen, tag); }
    if (!tag || tag === 'keepout:hollow') { syncHollow(); collectGrid(hollowGrid, n, out, seen, tag); }
    if (!tag || tag === 'keepout:pier') { ensurePiers(); collectGrid(pierGrid, n, out, seen, tag); }
    if (!tag || tag === 'keepout:door') { ensureDoors(); collectGrid(doorGrid, n, out, seen, tag); }
    if (customClaims.size > 0) collectGrid(customGrid, n, out, seen, tag);
    return out;
  }

  function hasClaim(x, z, r = 0, opts = {}) {
    const tag = opts.tag;
    if ((!tag || tag === 'hole:terrain') && (() => { const col = getColliders(ctx); return col.hasHoles && !!col.inHole(x, z); })()) return true;
    if ((!tag || tag === 'keepout:metro') && (ensureMetro(), hitGrid(metroGrid, x, z, r, tag))) return true;
    if ((!tag || tag === 'keepout:hollow') && (syncHollow(), hitGrid(hollowGrid, x, z, r, tag))) return true;
    if ((!tag || tag === 'keepout:pier') && (ensurePiers(), hitGrid(pierGrid, x, z, r, tag))) return true;
    if ((!tag || tag === 'keepout:door') && (ensureDoors(), hitGrid(doorGrid, x, z, r, tag))) return true;
    if (customClaims.size > 0 && hitGrid(customGrid, x, z, r, tag)) return true;
    return false;
  }

  function summary() {
    ensureMetro();
    syncHollow();
    ensurePiers();
    ensureDoors();
    const col = getColliders(ctx);
    return {
      metroKeepouts: metroCount,
      hollowEntries: hollowCount,
      piers: pierCount,
      doors: doorCount,
      holes: holeClaimCount,
      hasColliderHoles: !!col.hasHoles,
      customClaims: customClaims.size,
    };
  }

  /**
   * Free spot for a standing ground object of radius r.
   * Default mode enforces normalised metroEntranceRects + HOLLOW_S4_KEEPOUT (r + 1) and full multi-cell hollow scan (r + 0.5).
   * Pass `legacyKitCompat: true` to reproduce pre-P7 src/districts/kit.js behaviour verbatim (skips un-normalised {x0..z1}
   * metro rects / S4 keepout, and checks only the single floor(x/40), floor(z/40) cell for hollow bounds filtered by rect).
   */
  function placeable(x, z, r = 0.6, opts = {}) {
    const district = opts.district || null;
    const boundRect = district ? district.rect : (opts.rect || null);
    const checkDoors = !!opts.checkDoors;
    const doorClear = opts.doorClear ?? 3.2;
    const checkCustomClaims = opts.checkCustomClaims !== false;
    const legacyKitCompat = !!opts.legacyKitCompat;

    if (boundRect && !inRect(x, z, -r, boundRect)) return false;
    if (getRq().onCarriageway(x, z, 0.5)) return false;
    if (Math.abs(getHeightAt()(x, z)) > 0.3) return false;

    if (!legacyKitCompat) {
      ensureMetro();
      if (hitGrid(metroGrid, x, z, r + 1)) return false;
    }

    const col = getColliders(ctx);
    col.ensure();
    if (col.hasHoles && col.inHole(x, z)) return false;

    syncHollow();
    const hPad = r + 0.5;
    if (legacyKitCompat) {
      const a = hollowGrid.get(key(Math.floor(x / G), Math.floor(z / G)));
      if (a) for (let m = 0; m < a.length; m++) {
        const c = a[m];
        if (boundRect && !inRect(c._cx, c._cz, c._span, boundRect)) continue;
        if (inRect(x, z, hPad, c)) return false;
      }
    } else if (hitGrid(hollowGrid, x, z, hPad)) {
      return false;
    }

    const i0 = Math.floor((x - r) / G), i1 = Math.floor((x + r) / G);
    const j0 = Math.floor((z - r) / G), j1 = Math.floor((z + r) / G);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = col.cell(i, j);
      if (!a) continue;
      for (let m = 0; m < a.length; m++) {
        const b = a[m];
        if (b.y0 < 2 && b.y1 > 0.3 && inRect(x, z, r, b)) return false;
      }
    }

    if (checkDoors) {
      ensureDoors();
      const dPad = r + doorClear;
      const di0 = Math.floor((x - dPad) / G), di1 = Math.floor((x + dPad) / G);
      const dj0 = Math.floor((z - dPad) / G), dj1 = Math.floor((z + dPad) / G);
      for (let i = di0; i <= di1; i++) for (let j = dj0; j <= dj1; j++) {
        const a = doorGrid.get(key(i, j));
        if (!a) continue;
        for (let m = 0; m < a.length; m++) {
          const c = a[m];
          if (c.meta.floor === 0 && !c.meta.lobbyGhost && inRect(x, z, dPad, c)) return false;
        }
      }
    }

    if (checkCustomClaims && customClaims.size > 0) {
      const ci0 = Math.floor((x - r) / G), ci1 = Math.floor((x + r) / G);
      const cj0 = Math.floor((z - r) / G), cj1 = Math.floor((z + r) / G);
      for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++) {
        const a = customGrid.get(key(i, j));
        if (!a) continue;
        for (let m = 0; m < a.length; m++) {
          const c = a[m];
          if (c.y0 < 2 && c.y1 > 0.3 && inRect(x, z, r, c)) return false;
        }
      }
    }

    return true;
  }

  return {
    claim,
    removeClaim,
    query,
    hasClaim,
    placeable,
    refresh,
    summary,
  };
}

export function getSpatial(ctx) {
  return ctx.spatial || (ctx.spatial = createSpatial(ctx));
}
