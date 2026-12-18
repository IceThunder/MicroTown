// Shared static colliders: building registry boxes + ctx.colliders (bridges, railway) + boxes derived from the
// baked street-prop / park meshes (poles, lamps, signals, shelters, vending machines, guard rails, benches, trunks).
// One 40 m grid for people (all boxes) and one for vehicles (only boxes that touch a carriageway).
// Box: { minX, maxX, minZ, maxZ, y0, y1, role?, noVeh? }  (noVeh: sits under a deck, vehicles drive over it)
const GC = 40;
const key = (i, j) => (i + 256) * 512 + (j + 256);

export function getColliders(ctx) {
  if (ctx._colliders) return ctx._colliders;
  if (!ctx.colliders) ctx.colliders = [];
  const plan = ctx.plan, HALF = plan.HALF, CELL = plan.CELL, RT = plan.ROAD_TYPES;
  const typeFor = (i) => (i % 4 === 0 ? 'arterial' : i % 2 === 0 ? 'avenue' : 'street');
  const grid = new Map(), vgrid = new Map();
  let derived = null, builtReg = -1, builtExtra = -1;
  const stats = { derived: 0, total: 0, veh: 0, buildMs: 0, deriveMs: 0 };

  function derive() {
    const t0 = performance.now();
    const cells = new Map();
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    const scanGeo = (geo, mw) => {
      const pos = geo.attributes.position; if (!pos) return;
      const idx = geo.index, n = idx ? idx.count : pos.count, pa = pos.array;
      const e = mw ? mw.elements : null;
      const get = (v, o) => {
        const x = pa[v * 3], y = pa[v * 3 + 1], z = pa[v * 3 + 2];
        if (e) { o[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; o[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; o[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
        else { o[0] = x; o[1] = y; o[2] = z; }
      };
      for (let t = 0; t < n; t += 3) {
        const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
        if (!e) {
          const ya = pa[a * 3 + 1], yb = pa[b * 3 + 1], yc = pa[c * 3 + 1];
          if (Math.max(ya, yb, yc) < 0.7 || Math.min(ya, yb, yc) > 1.3) continue;
        }
        get(a, A); get(b, B); get(c, C);
        const y0 = Math.min(A[1], B[1], C[1]), y1 = Math.max(A[1], B[1], C[1]);
        if (y1 < 0.7 || y0 > 1.3) continue;
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz); if (nl < 1e-9 || Math.abs(ny) / nl > 0.75) continue;
        const mnx = Math.min(A[0], B[0], C[0]), mxx = Math.max(A[0], B[0], C[0]);
        const mnz = Math.min(A[2], B[2], C[2]), mxz = Math.max(A[2], B[2], C[2]);
        if (mxx - mnx > 6 && mxz - mnz > 6) continue;
        const k = Math.floor((mnx + mxx) * 0.5) * 100003 + Math.floor((mnz + mxz) * 0.5); // 1 m cells on the centroid
        const q = cells.get(k);
        if (!q) cells.set(k, { minX: mnx, maxX: mxx, minZ: mnz, maxZ: mxz, y0, y1 });
        else { if (mnx < q.minX) q.minX = mnx; if (mxx > q.maxX) q.maxX = mxx; if (mnz < q.minZ) q.minZ = mnz; if (mxz > q.maxZ) q.maxZ = mxz; if (y0 < q.y0) q.y0 = y0; if (y1 > q.y1) q.y1 = y1; }
      }
    };
    const scanObj = (root) => {
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (!o.isMesh || o.name === 'lightPools' || (o.parent && o.parent.name === 'lightPools')) return;
        // moving/animated objects (e.g. swan boats) are not static colliders
        if (o.userData && o.userData.noCollide) return;
        if (o.isInstancedMesh) {
          const m = new ctx.THREE.Matrix4(), w = new ctx.THREE.Matrix4();
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m);
            // an instance still at the default identity matrix has not been placed yet: skip it
            // (otherwise it leaves an invisible collider at the world origin)
            if (m.equals(IDENT(ctx))) continue;
            w.multiplyMatrices(o.matrixWorld, m); scanGeo(o.geometry, w);
          }
        } else scanGeo(o.geometry, o.matrixWorld.equals(IDENT(ctx)) ? null : o.matrixWorld);
      });
    };
    for (const name of ['props', 'parks']) { const r = ctx.layers && ctx.layers.get(name); if (r) scanObj(r); }
    derived = [];
    for (const q of cells.values()) {
      const cx = (q.minX + q.maxX) / 2, cz = (q.minZ + q.maxZ) / 2;
      const hx = Math.max(0.2, (q.maxX - q.minX) / 2), hz = Math.max(0.2, (q.maxZ - q.minZ) / 2);
      derived.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, y0: Math.min(q.y0, 0.3), y1: Math.max(q.y1, 1.8), role: 'prop' });
    }
    stats.derived = derived.length; stats.deriveMs = performance.now() - t0;
  }

  function touchesRoad(b) {
    const m = 0.3; // boxes touching the carriageway (+ a little) matter to vehicles
    for (let ax = 0; ax < 2; ax++) {
      const lo = ax === 0 ? b.minX : b.minZ, hi = ax === 0 ? b.maxX : b.maxZ;
      const i0 = Math.max(0, Math.floor((lo - 12 + HALF) / CELL)), i1 = Math.min(plan.N_CELLS, Math.ceil((hi + 12 + HALF) / CELL));
      for (let i = i0; i <= i1; i++) {
        const c = -HALF + i * CELL, h = RT[typeFor(i)].carriageway / 2 + m;
        if (c + h > lo && c - h < hi) return true;
      }
    }
    return false;
  }
  const owned = new Set();
  function put(map, b, pad, own) {
    const i0 = Math.floor((b.minX - pad) / GC), i1 = Math.floor((b.maxX + pad) / GC);
    const j0 = Math.floor((b.minZ - pad) / GC), j1 = Math.floor((b.maxZ + pad) / GC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j); let a = map.get(k);
      if (!a) { map.set(k, a = []); if (own) own.add(a); } else if (own && !own.has(a)) { a = a.slice(); map.set(k, a); own.add(a); }
      a.push(b);
    }
  }
  // ---- dynamic collider sets (src/hollow): added / removed at run time without a full grid rebuild ----
  const dyn = new Map();      // id -> { boxes }
  const holes = new Map();    // id -> [{minX,maxX,minZ,maxZ,y?}]
  let holeList = [], ready = false;
  function addBox(b) {        // -> true when it is also a vehicle collider
    put(grid, b, 0, owned);
    if (!b.noVeh && b.y0 < 3.2 && b.y1 > 0.5 && touchesRoad(b)) { put(vgrid, b, 2, owned); return true; }
    return false;
  }
  function syncV(b) {
    const i0 = Math.floor((b.minX - 2) / GC), i1 = Math.floor((b.maxX + 2) / GC), j0 = Math.floor((b.minZ - 2) / GC), j1 = Math.floor((b.maxZ + 2) / GC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = i + VO, c = j + VO;
      if (a >= 0 && c >= 0 && a < VW && c < VW) vArr[a * VW + c] = vgrid.get(key(i, j)) || null;
    }
  }
  function takeBox(map, b, pad) {
    const i0 = Math.floor((b.minX - pad) / GC), i1 = Math.floor((b.maxX + pad) / GC), j0 = Math.floor((b.minZ - pad) / GC), j1 = Math.floor((b.maxZ + pad) / GC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j); let a = map.get(k); if (!a) continue;
      if (!owned.has(a)) { a = a.slice(); map.set(k, a); owned.add(a); }
      const n = a.indexOf(b); if (n >= 0) a.splice(n, 1);
      if (!a.length) map.delete(k);
    }
  }
  function normBox(b) {
    if (!b.role) b.role = 'wall';
    if (b.role === 'floor' || b.role === 'stair') b.noVeh = true;   // vehicles never collide with walkable surfaces
    return b;
  }
  let baseGrid = null, baseVeh = null;
  const VO = Math.ceil(HALF / GC) + 2, VW = VO * 2 + 1, vArr = new Array(VW * VW).fill(null);
  function ensure() {
    const reg = ctx.buildingRegistry || [], ex = ctx.colliders;
    if (builtReg === reg.length && builtExtra === ex.length && derived) return;
    if (!derived) derive();
    const t1 = performance.now();
    if (!baseGrid) {   // derived props never change: bucket them once
      baseGrid = new Map(); baseVeh = new Map();
      for (const b of derived) { put(baseGrid, b, 0, null); if (b.y0 < 3.2 && b.y1 > 0.5 && touchesRoad(b)) put(baseVeh, b, 2, null); }
    }
    builtReg = reg.length; builtExtra = ex.length;
    ready = false;
    grid.clear(); vgrid.clear();
    for (const [k, v] of baseGrid) grid.set(k, v);
    for (const [k, v] of baseVeh) vgrid.set(k, v);
    owned.clear();
    let total = derived.length, veh = 0;
    const add = (b) => { total++; if (addBox(b)) veh++; };
    for (const e of reg) for (const b of e.boxes) add(b);
    for (const b of ex) add(b);
    for (const s of dyn.values()) for (const b of s.boxes) add(b);   // hollow-building sets survive a full rebuild
    vArr.fill(null);
    for (const [k, v] of vgrid) { const i = Math.floor(k / 512) - 256 + VO, j = (k % 512) - 256 + VO; if (i >= 0 && j >= 0 && i < VW && j < VW) vArr[i * VW + j] = v; }
    ready = true;
    stats.total = total; stats.veh = veh + baseVeh.size; stats.buildMs = performance.now() - t1; stats.gridMs = stats.buildMs;
  }
  const api = {
    ensure, stats, CELL: GC,
    /** replace the dynamic collider set `id` (boxes {minX,maxX,minZ,maxZ,y0,y1,role}); visible to player + vehicle queries immediately */
    addSet(id, boxes) {
      api.removeSet(id);
      for (const b of boxes) normBox(b);
      dyn.set(id, { boxes });
      if (ready) for (const b of boxes) { if (addBox(b)) syncV(b); }
    },
    removeSet(id) {
      const s = dyn.get(id); if (!s) return;
      dyn.delete(id);
      if (ready) for (const b of s.boxes) { takeBox(grid, b, 0); takeBox(vgrid, b, 2); syncV(b); }
    },
    /** terrain holes: inside the rect the terrain is not ground (only standable colliders are); rect.y = kill floor (default -40) */
    addHole(id, rects) { holes.set(id, rects); holeList = [...holes.values()].flat(); },
    removeHole(id) { holes.delete(id); holeList = [...holes.values()].flat(); },
    inHole(x, z) {
      for (let n = 0; n < holeList.length; n++) { const h = holeList[n]; if (x >= h.minX && x <= h.maxX && z >= h.minZ && z <= h.maxZ) return h; }
      return null;
    },
    get hasHoles() { return holeList.length > 0; },
    cell(i, j) { return grid.get(key(i, j)); },
    /** vehicle-relevant colliders (near a carriageway) in the 40 m cell holding (x,z); null when none */
    vehAt(x, z) {
      const i = Math.floor(x / GC) + VO, j = Math.floor(z / GC) + VO;
      return i >= 0 && j >= 0 && i < VW && j < VW ? vArr[i * VW + j] : null;
    },
  };
  ctx._colliders = api;
  return api;
}
let _id = null;
function IDENT(ctx) { return _id || (_id = new ctx.THREE.Matrix4()); }
