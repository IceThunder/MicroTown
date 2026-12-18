// Tiny merged-geometry buffer for the underground layer: axis-aligned boxes / slabs with BAKED shading
// (underground view uses unlit-style materials, so no scene lights are needed and toggling never recompiles).
import * as THREE from 'three';

const SH = { top: 1.0, x: 0.8, z: 0.68 };

export class Buf {
  constructor() { this.pos = []; this.col = []; this.tris = 0; }
  _q(a, b, c, d, rgb, k) {
    const r = rgb[0] * k, g = rgb[1] * k, bl = rgb[2] * k;
    for (const p of [a, b, c, a, c, d]) { this.pos.push(p[0], p[1], p[2]); this.col.push(r, g, bl); }
    this.tris += 2;
  }
  /** box; faces: top + 4 sides (never the bottom). opt.sides=false -> top only */
  box(x0, x1, y0, y1, z0, z1, rgb, sides = true) {
    this._q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], rgb, SH.top);
    if (!sides) return;
    this._q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], rgb, SH.x);
    this._q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], rgb, SH.x);
    this._q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], rgb, SH.z);
    this._q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], rgb, SH.z);
  }
  /** sloped slab along x from (xa,ya) to (xb,yb), z in [z0,z1], thickness t */
  ramp(xa, ya, xb, yb, z0, z1, t, rgb) {
    this._q([xa, ya, z1], [xb, yb, z1], [xb, yb, z0], [xa, ya, z0], rgb, 1);
    this._q([xa, ya - t, z1], [xb, yb - t, z1], [xb, yb, z1], [xa, ya, z1], rgb, SH.z);
    this._q([xb, yb - t, z0], [xa, ya - t, z0], [xa, ya, z0], [xb, yb, z0], rgb, SH.z);
  }
  /** flat top-only ribbon through (x,z) samples, half width w, at height y; zf(x)->z centre */
  geometry() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

const _c = new THREE.Color();
export const rgb = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };
export const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
