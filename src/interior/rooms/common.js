// =====================================================================
//  Shared helpers for room templates: geometry buckets merged per material,
//  wall slabs with openings, procedural textures, night backdrop.
//  Local room coords: x east, z south (front door on the +z wall), y up, metres.
// =====================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng.js';

export function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.repeat.set(repeat, repeat);
  return t;
}
/** wood planks, covers 2 m x 2 m */
export function woodTexture(base = '#b98b5a', dark = 0.12) {
  return canvasTex(256, (g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    const r = mulberry32(7); const n = 8, h = s / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(0,0,0,${(r() * dark).toFixed(3)})`; g.fillRect(0, i * h, s, h);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, i * h, s, 1.5);
      const off = r() * s; g.fillRect(off, i * h, 1.5, h);
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(60,30,10,${r() * 0.07})`; g.fillRect(r() * s, i * h + r() * h, 40 + r() * 80, 1); }
    }
  });
}
/** square tiles, 4x4 per 2 m tile texture */
export function tileTexture(base = '#d8d4c8', grout = '#8c897f', n = 4) {
  return canvasTex(256, (g, s) => {
    g.fillStyle = grout; g.fillRect(0, 0, s, s);
    const t = s / n; const r = mulberry32(3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = 1 - r() * 0.06; g.fillStyle = shade(base, v); g.fillRect(x * t + 2, y * t + 2, t - 4, t - 4);
    }
  });
}
function shade(hex, v) {
  const c = new THREE.Color(hex).multiplyScalar(v); return '#' + c.getHexString();
}

/** Builder: collects primitives per material key, merges at finish(). */
export function createBuilder(mats) {
  const buckets = new Map();
  let colliders = [];
  const put = (key, geo) => { if (B.dy) geo.translate(0, B.dy, 0); if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(geo); };
  const B = {
    colliders, dy: 0, windows: [],
    /** switch the active collider list (e.g. per storey) */
    useColliders(arr) { colliders = arr; B.colliders = arr; return B; },
    /** add an arbitrary pre-built geometry to a material bucket */
    add(key, geo) { put(key, geo); return B; },
    box(key, x0, y0, z0, x1, y1, z1, collide = false) {
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      put(key, g);
      if (collide) colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
      return B;
    },
    cyl(key, x, y0, z, r, h, seg = 12, rTop = r) {
      put(key, new THREE.CylinderGeometry(rTop, r, h, seg).translate(x, y0 + h / 2, z)); return B;
    },
    sphere(key, x, y, z, r) { put(key, new THREE.SphereGeometry(r, 10, 8).translate(x, y, z)); return B; },
    /** horizontal quad facing up (floor) or down (ceiling); uv in metres / tile */
    floor(key, x0, z0, x1, z1, y = 0, tile = 2, down = false) {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
      g.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
      g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
      const uv = g.attributes.uv, p = g.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
      put(key, g); return B;
    },
    /**
     * Wall slab. axis 'x': runs along x at z=fixed; axis 'z': runs along z at x=fixed.
     * openings: [{a,b,y0=0,y1=2.1, glass?:key, frame?:true}] (a,b along the wall axis)
     */
    wall(axis, fixed, a, b, { t = 0.12, h = 2.6, key = 'wall', openings = [] } = {}) {
      const ops = [...openings].sort((p, q) => p.a - q.a);
      const seg = (s0, s1, y0, y1, solid) => {
        if (s1 - s0 < 0.001 || y1 - y0 < 0.001) return;
        if (axis === 'x') B.box(key, s0, y0, fixed - t / 2, s1, y1, fixed + t / 2, solid);
        else B.box(key, fixed - t / 2, y0, s0, fixed + t / 2, y1, s1, solid);
      };
      let cur = a;
      for (const o of ops) {
        const y0 = o.y0 ?? 0, y1 = o.y1 ?? 2.1;
        seg(cur, o.a, 0, h, true);
        if (y0 > 0) { seg(o.a, o.b, 0, y0, false); }
        seg(o.a, o.b, y1, h, false);
        // collider: windows block the whole opening, doors are passable
        let wc = null;
        if (y0 > 0.05) { wc = axis === 'x' ? { minX: o.a, maxX: o.b, minZ: fixed - t / 2, maxZ: fixed + t / 2 }
          : { minX: fixed - t / 2, maxX: fixed + t / 2, minZ: o.a, maxZ: o.b }; colliders.push(wc); }
        if (o.glass) B.windows.push({ axis, fixed, a: o.a, b: o.b, y0, y1, t, rect: wc });   // read by variation.js
        if (o.frame !== false) {
          const f = 0.05, d = t + 0.04;
          const fb = (s0, s1, yy0, yy1) => axis === 'x' ? B.box('frame', s0, yy0, fixed - d / 2, s1, yy1, fixed + d / 2) : B.box('frame', fixed - d / 2, yy0, s0, fixed + d / 2, yy1, s1);
          fb(o.a, o.a + f, y0, y1); fb(o.b - f, o.b, y0, y1); fb(o.a, o.b, y1 - f, y1); if (y0 > 0) fb(o.a, o.b, y0, y0 + f);
          if (o.mullion) fb((o.a + o.b) / 2 - 0.02, (o.a + o.b) / 2 + 0.02, y0, y1);
        }
        if (o.glass) {
          const gk = typeof o.glass === 'string' ? o.glass : 'glass';
          if (axis === 'x') B.box(gk, o.a + 0.05, y0 + 0.05, fixed - 0.01, o.b - 0.05, y1 - 0.05, fixed + 0.01);
          else B.box(gk, fixed - 0.01, y0 + 0.05, o.a + 0.05, fixed + 0.01, y1 - 0.05, o.b - 0.05);
        }
        cur = o.b;
      }
      seg(cur, b, 0, h, true);
      return B;
    },
    /** merge buckets -> Group of meshes (one per material). */
    finish() {
      const root = new THREE.Group(); const meshes = {};
      for (const [key, geos] of buckets) {
        const merged = mergeGeometries(geos, false); geos.forEach(g => g.dispose());
        const m = new THREE.Mesh(merged, mats[key]);
        m.name = key; m.matrixAutoUpdate = false; root.add(m); meshes[key] = m;
      }
      return { root, meshes };
    },
  };
  return B;
}

/** Distant lit city outside the windows: tower silhouettes + window dots (night glow). */
export function createBackdrop(radius = 45, count = 46, seed = 11) {
  const r = mulberry32(seed);
  const towers = [], dots = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.1;
    const d = radius + r() * 60, w = 6 + r() * 12, h = 14 + r() * 70;
    const x = 4.5 + Math.cos(a) * d, z = 4 + Math.sin(a) * d;
    towers.push(new THREE.BoxGeometry(w, h, w).translate(x, h / 2 - 6, z));
    const nd = 6 + Math.floor(r() * 10);
    for (let k = 0; k < nd; k++) {
      const yy = r() * (h - 6) - 3, off = (r() - 0.5) * w * 0.8;
      // dots on the face looking toward the room centre
      const nx = -Math.cos(a), nz = -Math.sin(a);
      dots.push(new THREE.BoxGeometry(0.9, 0.9, 0.2).rotateY(Math.atan2(nx, nz)).translate(x + nx * (w / 2 + 0.05) - nz * off, yy, z + nz * (w / 2 + 0.05) + nx * off));
    }
  }
  const tm = new THREE.MeshBasicMaterial({ color: 0x9aa7b4, fog: false });
  const dm = new THREE.MeshBasicMaterial({ color: 0x9aa7b4, fog: false });
  const tg = mergeGeometries(towers), dg = mergeGeometries(dots);
  towers.forEach(g => g.dispose()); dots.forEach(g => g.dispose());
  const grp = new THREE.Group();
  const tmsh = new THREE.Mesh(tg, tm), dmsh = new THREE.Mesh(dg, dm);
  tmsh.frustumCulled = dmsh.frustumCulled = false;
  grp.add(tmsh, dmsh);
  const cDayT = new THREE.Color(0x9aa7b4), cNightT = new THREE.Color(0x0b1220);
  const cDayD = new THREE.Color(0xaab6c2), cNightD = new THREE.Color(1.6, 1.15, 0.55);
  return {
    group: grp, geos: [tg, dg], mats: [tm, dm],
    setNight(f) { tm.color.lerpColors(cDayT, cNightT, f); dm.color.lerpColors(cDayD, cNightD, f); },
  };
}

export const SKY_DAY = new THREE.Color(0xa9cdee), SKY_NIGHT = new THREE.Color(0x070b16);
