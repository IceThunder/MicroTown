// Text signs for station interiors: one canvas atlas + one mesh (1 draw call) for all labels of a station.
import * as THREE from 'three';
import { cjkFont } from '../../core/i18n.js';

const ROW_W = 512, ROW_H = 64;

export class TextSigns {
  constructor(b) { this.list = []; this.rows = new Map(); this.b = b; }
  /** label on a vertical plane: axis 'z' (plane normal along z) or 'x'; s = +1/-1 facing direction; (x,y,z) centre; w,h size */
  add(text, color, x, y, z, w, h, axis = 'z', s = 1) {
    const key = text + '|' + color;
    if (!this.rows.has(key)) this.rows.set(key, { text, color, i: this.rows.size });
    this.list.push({ row: this.rows.get(key).i, x, y: y + (this.b ? this.b.oy : 0), z, w, h, axis, s });
  }
  /** returns { mesh, mat, geo, tris } or null; needs a DOM (canvas) */
  build() {
    if (!this.list.length) return null;
    const n = this.rows.size;
    let CH = 64; while (CH < n * ROW_H) CH *= 2;
    const c = document.createElement('canvas'); c.width = ROW_W; c.height = CH;
    const g = c.getContext('2d');
    g.fillStyle = '#10161c'; g.fillRect(0, 0, ROW_W, CH);
    for (const r of this.rows.values()) {
      const y = r.i * ROW_H;
      g.fillStyle = r.color; g.fillRect(0, y, ROW_W, ROW_H);
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y + ROW_H - 6, ROW_W, 6);
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
      let fs = 34; g.font = `700 ${fs}px ${cjkFont()}`;
      const mw = g.measureText(r.text).width;
      if (mw > ROW_W - 24) { fs = Math.floor(fs * (ROW_W - 24) / mw); g.font = `700 ${fs}px ${cjkFont()}`; }
      g.fillText(r.text, ROW_W / 2, y + ROW_H / 2 - 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const P = [], U = [], I = [];
    for (const q of this.list) {
      const v1 = 1 - q.row * ROW_H / CH, v0 = 1 - (q.row + 1) * ROW_H / CH;
      const sg = q.axis === 'z' ? q.s : -q.s;     // direction in which u increases along the plane
      const pt = (t, y) => q.axis === 'z' ? [q.x + sg * (t - 0.5) * q.w, y, q.z] : [q.x, y, q.z + sg * (t - 0.5) * q.w];
      const o = P.length / 3, y0 = q.y, y1 = q.y + q.h;
      P.push(...pt(0, y0), ...pt(1, y0), ...pt(1, y1), ...pt(0, y1));
      U.push(0, v0, 1, v0, 1, v1, 0, v1);
      // winding irrelevant (double sided)
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I); geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    return { mesh, mat, geo, tex, tris: I.length / 3 };
  }
}
