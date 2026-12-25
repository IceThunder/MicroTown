// Vehicles that only stand somewhere: patrol cars, fire engines, coaches, forklifts, cars on landmark / facility / infill lots.
// They are not part of the traffic simulation. Builders register them with parkedVehicles(ctx).add(...) in any step before `parkedVehicles`;
// everything is drawn from a few pools around the camera with the detailed bodies of vehicleModels.js. The player can drive each of them.
import { getColliders } from '../core/colliders.js';
import { driveVehicle } from './driveCatalog.js';

const EVERY = 4, FAR = 1200, MID = 110, HI = 24, HI_MAX = 5, MID_CAP = 24;      // frames; m; m; m; full models at once; medium models per kind
const CARS = ['sedan', 'suv', 'kei', 'sedan', 'suvEv', 'mpv'], VANS = ['cargoVan', 'parcel', 'cargoVan'];

/** the city's list of parked vehicles */
export const parkedVehicles = (ctx) => (ctx.parkedVehicles ||= createList(ctx));

function createList(ctx) {
  const items = [], col = new ctx.THREE.Color(), cells = new Map(), cell = (x, z) => Math.floor(x / 16) * 4096 + Math.floor(z / 16);
  const list = {
    items, dirty: true,
    /**
     * kind: a name of driveCatalog.js, or 'car' / 'van' (any of several, chosen by position); y = ground; ry: 0 = facing +z; hex = paint.
     * body: another model of vehicleModels.js to show while it stands (two-wheelers without their rider).
     * solid: false when the caller has its own collider. Returns null when the place is on a carriageway or taken by another vehicle.
     */
    add(kind, x, y, z, ry = 0, hex = 0xf2f2f0, { solid = true, body = null } = {}) {
      const n = Math.abs(Math.round(x * 7.3) * 31 + Math.round(z * 5.1) * 17), v = driveVehicle(kind === 'car' ? CARS[n % CARS.length] : kind === 'van' ? VANS[n % VANS.length] : kind);
      const hx = Math.sin(ry), hz = Math.cos(ry), id = 'parked:' + items.length; col.set(hex);
      const ex = (Math.abs(hx) * v.L + Math.abs(hz) * v.W) / 2, ez = (Math.abs(hz) * v.L + Math.abs(hx) * v.W) / 2;
      if (y < 1 && ctx.roadQuery?.touchesCarriageway(x - ex, x + ex, z - ez, z + ez, 0)) return null;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(cell(x + i * 16, z + j * 16)) || []) {
        if (Math.abs(o.y - y) < 2 && Math.abs(o.x - x) < o.ex + ex - 0.25 && Math.abs(o.z - z) < o.ez + ez - 0.25) return null;
      }
      const it = { v, body: body || v.id, x, y, z, hx, hz, ex, ez, color: [col.r, col.g, col.b], hidden: false,
        /** taken away by the player / put back */
        hide(h) { it.hidden = h; list.dirty = true; if (solid) { if (h) getColliders(ctx).removeSet(id); else block(); } } };
      const block = () => getColliders(ctx).addSet(id, boxesOf(it));
      items.push(it); if (solid) block();
      const c = cell(x, z); (cells.get(c) || cells.set(c, []).get(c)).push(it);
      return it;
    },
  };
  /** a bicycle or scooter without rider: type 'scooter' | 'bike' | 'ebike' */
  list.addTwo = (type, x, y, z, ry, hex, opt) => list.add(type === 'bike' ? 'cityBike' : 'ebike', x, y, z, ry, hex, { ...opt, body: type + 'P' });
  return list;
}
/** colliders: one box when it stands along an axis, else a chain of small ones */
function boxesOf({ v, x, y, z, hx, hz, ex, ez }) {
  const box = (cx, cz, a, b) => ({ minX: cx - a, maxX: cx + a, minZ: cz - b, maxZ: cz + b, y0: y, y1: y + v.H, role: 'prop', noVeh: true });   // noVeh: not on a road, the traffic need not look at it
  if (Math.min(Math.abs(hx), Math.abs(hz)) < 0.1) return [box(x, z, ex, ez)];
  const n = Math.max(2, Math.ceil(v.L / v.W)), r = v.W * 0.5, out = [];
  for (let i = 0; i < n; i++) { const t = (v.L / 2 - r) * (i / (n - 1) * 2 - 1); out.push(box(x + hx * t, z + hz * t, r, r)); }
  return out;
}

export function buildParkedVehicles(ctx) {
  const { THREE } = ctx, list = parkedVehicles(ctx), items = list.items; if (!items.length) return;
  const models = ctx.traffic?.vehicleModels, group = new THREE.Group(), white = new THREE.Color(1, 1, 1), kinds = [], byKind = new Map(), pools = [];
  const pool = (geo, mat, cap, cast) => {
    const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, white); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.visible = false; m.userData.noCollide = true; group.add(m);
    const p = { m, cap, n: 0, mat: m.instanceMatrix.array, col: m.instanceColor.array }; pools.push(p); return p;
  };
  for (const it of items) { let k = byKind.get(it.body); if (!k) { byKind.set(it.body, k = { v: it.v, body: it.body, n: 0 }); kinds.push(k); } k.n++; it.k = k; }
  const box = models ? null : new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), boxMat = models ? null : new THREE.MeshStandardMaterial({ roughness: 0.5 });
  for (const k of kinds) {
    const D = models?.[k.body];
    if (!D) { k.far = pool(box || new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), boxMat || new THREE.MeshStandardMaterial(), k.n, true); k.sx = k.v.W; k.sy = k.v.H * 0.85; k.sz = k.v.L; continue; }
    k.sx = k.sy = k.sz = 1;
    k.hi = pool(D.hi.geo, D.hi.mat, Math.min(k.n, HI_MAX), true); k.mid = pool(D.mid.geo, D.mid.mat, Math.min(k.n, MID_CAP), true); k.far = pool(D.far.geo, D.far.mat, k.n, false);
  }
  const put = (p, it, k) => {
    const o = p.n * 16, c = p.n * 3, a = p.mat; p.n++;
    a[o] = it.hz * k.sx; a[o + 2] = -it.hx * k.sx; a[o + 5] = k.sy; a[o + 8] = it.hx * k.sz; a[o + 10] = it.hz * k.sz; a[o + 12] = it.x; a[o + 13] = it.y; a[o + 14] = it.z;
    p.col[c] = it.color[0]; p.col[c + 1] = it.color[1]; p.col[c + 2] = it.color[2];
  };
  for (const p of pools) p.mat.fill(0), p.mat.forEach((_, i) => { if (i % 16 === 15) p.mat[i] = 1; });
  let frame = 0, hiN = 0;
  function update() {
    if (!list.dirty && frame++ % EVERY) return;
    list.dirty = false; hiN = 0;
    const cam = ctx.camera.position, sc = ctx.lod ? ctx.lod.scale : 1, low = 0.5 + 0.5 * Math.min(1, Math.max(0, (cam.y - 20) / 130)), far = (FAR * sc * low) ** 2, mid = (MID * sc) ** 2, hi = (HI * sc) ** 2;
    for (const p of pools) p.n = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; if (it.hidden) continue;
      const dx = it.x - cam.x, dy = it.y - cam.y, dz = it.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > far || (ctx.lod && !ctx.lod.sees(dx, dz, 40))) continue;
      const k = it.k;
      if (k.hi && d2 < hi && hiN < HI_MAX && k.hi.n < k.hi.cap) { hiN++; put(k.hi, it, k); } else if (k.mid && d2 < mid && k.mid.n < k.mid.cap) put(k.mid, it, k); else put(k.far, it, k);
    }
    for (const { m, n } of pools) {
      m.count = n; m.visible = n > 0; if (!n) continue;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
      m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true;
    }
  }
  ctx.addLayer('parkedVehicles', group); update(); ctx.onUpdate(update);
  console.info('[parkedVehicles]', items.length, kinds.map((k) => k.body + ' ' + k.n).join(', '));
}
