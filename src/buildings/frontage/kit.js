// Frontage kit: a pure-data "ops" list (world rects, Node-safe, used by the overlap check) + a renderer that merges the ops
// into a handful of meshes (solid, paint, hatch); trees and benches are shared models (ctx.assets).
import * as THREE from 'three';
import { Acc } from '../compounds/geo.js';

export const Y = { lawn: 0.19, lane: 0.2, kerb: 0.2, pad: 0.215, mark: 0.225, hatch: 0.235, road: 0.085 };

/** local frame of a block side: u along the frontage, v inwards from it (v < 0 = outwards, over the sidewalk / road) */
export function makeFrame(b, side) {
  const horiz = side === 'north' || side === 'south';
  const W = horiz ? b.w : b.d, D = horiz ? b.d : b.w;
  const toW = (u, v) => side === 'south' ? [b.cx + u, b.maxZ - v] : side === 'north' ? [b.cx + u, b.minZ + v]
    : side === 'west' ? [b.minX + v, b.cz + u] : [b.maxX - v, b.cz + u];
  const toL = (x, z) => side === 'south' ? [x - b.cx, b.maxZ - z] : side === 'north' ? [x - b.cx, z - b.minZ]
    : side === 'west' ? [z - b.cz, x - b.minX] : [z - b.cz, b.maxX - x];
  const rect = (u0, u1, v0, v1) => {
    const a = toW(u0, v0), c = toW(u1, v1);
    return { x0: Math.min(a[0], c[0]), x1: Math.max(a[0], c[0]), z0: Math.min(a[1], c[1]), z1: Math.max(a[1], c[1]) };
  };
  const rectL = (r) => { // world rect -> local (u0,u1,v0,v1)
    const a = toL(r.x0, r.z0), c = toL(r.x1, r.z1);
    return [Math.min(a[0], c[0]), Math.max(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[1], c[1])];
  };
  return { side, horiz, W, D, toW, toL, rect, rectL };
}

export class Ops {
  constructor() { this.list = []; this.cull = []; }
  flat(r, y, hex, k = 'S') { this.list.push({ t: 'flat', k, r, y, hex }); }
  paint(r, hex, y = Y.mark) { this.list.push({ t: 'flat', k: 'P', r, y, hex }); }
  road(r, hex) { this.list.push({ t: 'flat', k: 'P', r, y: Y.road, hex, onRoad: true }); } // painted on a carriageway: allowed, never solid
  hatch(r) { this.list.push({ t: 'flat', k: 'H', r, y: Y.hatch, hex: 0xffffff }); }
  box(r, y, h, hex, col = false) { this.list.push({ t: 'box', r, y, h, hex, col }); }
  cyl(x, z, rad, y, h, hex, seg = 6, col = false) { this.list.push({ t: 'cyl', x, z, rad, y, h, hex, seg, col, r: { x0: x - rad, x1: x + rad, z0: z - rad, z1: z + rad } }); }
  quad(pts, hex) {
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[2]);
    this.list.push({ t: 'quad', pts, hex, r: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) } });
  }
  tree(x, z, s, seed) { this.list.push({ t: 'tree', x, z, s, seed, r: { x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 } }); }
  /** shared model (ctx.assets) with its footprint r */
  asset(kind, x, z, opts, r) { this.list.push({ t: 'asset', kind, x, z, opts, r }); }
  /** world-rect list of every solid op (for collision tests) */
  solids() { return this.list.filter(o => !(o.t === 'flat' && (o.k === 'P' || o.k === 'H' || o.onRoad))); }
}
export const inter = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// [kind, leaf tint] of the courtyard trees
const TREES = [['broadA', 0x6f9f45], ['broadB', 0x639444], ['broadA', 0x5c8f3e], ['maple', 0x7ba044], ['birch', 0x8fae49]];

/** merge ops into meshes; returns { group, stats } and pushes colliders */
export function emit(THREE_, ops, cols, name, assets) {
  const S = new Acc(), P = new Acc(), H = [];
  for (const o of ops.list) {
    const r = o.r, cx = r ? (r.x0 + r.x1) / 2 : 0, cz = r ? (r.z0 + r.z1) / 2 : 0, w = r ? r.x1 - r.x0 : 0, d = r ? r.z1 - r.z0 : 0;
    if (o.t === 'flat') {
      if (o.k === 'H') H.push(r); else (o.k === 'P' ? P : S).flat(cx, o.y, cz, w, d, o.hex);
    } else if (o.t === 'box') {
      if (o.hex != null) S.box(cx, o.y, cz, w, o.h, d, o.hex);
      if (o.col) cols.push({ minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1, y0: o.y, y1: o.y + o.h });
    } else if (o.t === 'cyl') {
      S.cyl(o.x, o.y, o.z, o.rad, o.h, o.hex, o.seg);
      if (o.col) cols.push({ minX: o.x - o.rad, maxX: o.x + o.rad, minZ: o.z - o.rad, maxZ: o.z + o.rad, y0: o.y, y1: o.y + o.h });
    } else if (o.t === 'quad') {
      const c = lin(o.hex), p = o.pts;
      const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[3][0] - p[0][0], vy = p[3][1] - p[0][1], vz = p[3][2] - p[0][2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const [a, b2] of [[nx, 1], [-nx, -1]]) { void a; void b2; }
      for (const k of [0, 1, 2, 0, 2, 3]) S.vert(p[k][0], p[k][1], p[k][2], nx, ny, nz, c, 0);
      for (const k of [0, 2, 1, 0, 3, 2]) S.vert(p[k][0], p[k][1], p[k][2], -nx, -ny, -nz, c, 0); // two-sided
    } else if (o.t === 'tree') {
      const [kind, tint] = TREES[Math.floor(o.seed * 4.99)];
      assets.add(kind, o.x, 0.19, o.z, { ry: o.seed * 6, h: 5.6 * o.s + (o.seed - 0.5) * 0.8, tint });
    } else if (o.t === 'asset') assets.add(o.kind, o.x, o.opts.y, o.z, o.opts);
  }
  const group = new THREE_.Group(); group.name = name;
  const stats = { meshes: 0, tris: 0 };
  const mSolid = new THREE_.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const mPaint = new THREE_.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const mk = (acc, mat, shadow) => {
    if (acc.empty) return;
    const m = new THREE_.Mesh(acc.geometry(), mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    group.add(m); stats.meshes++; stats.tris += acc.tris;
  };
  mk(S, mSolid, true); mk(P, mPaint, false);
  if (H.length) { // red / white hatching
    const pos = [], uv = [];
    for (const r of H) {
      const q = [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z0]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], Y.hatch, q[k][1]); uv.push(q[k][0] / 1.6, q[k][1] / 1.6); }
    }
    const g = new THREE_.BufferGeometry();
    g.setAttribute('position', new THREE_.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE_.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE_.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c2 = cv.getContext('2d'); c2.fillStyle = '#f4f2ee'; c2.fillRect(0, 0, 64, 64); c2.fillStyle = '#c8281e';
    for (const o of [-64, 0, 64]) { c2.beginPath(); c2.moveTo(o, 64); c2.lineTo(o + 32, 64); c2.lineTo(o + 96, 0); c2.lineTo(o + 64, 0); c2.closePath(); c2.fill(); }
    const tex = new THREE_.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE_.RepeatWrapping; tex.colorSpace = THREE_.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE_.Mesh(g, new THREE_.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.receiveShadow = true; group.add(m); stats.meshes++; stats.tris += H.length * 2;
  }
  return { group, stats };
}
