// Shared helpers for terrain / water / parks (procedural textures, river centre line).
import * as THREE from 'three';

/** Dense river centre line, extended far beyond both world edges. */
export function extendedRiver(plan, far = 9000) {
  const P = plan.river.points.map(p => ({ x: p.x, z: p.z }));
  const ext = (a, b) => {
    const dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz);
    const out = [];
    for (let d = 100; d <= far; d += d < 600 ? 100 : 600) out.push({ x: a.x + dx / l * d, z: a.z + dz / l * d });
    return out;
  };
  const head = ext(P[0], P[3]).reverse();
  const tail = ext(P[P.length - 1], P[P.length - 4]);
  return [...head, ...P, ...tail];
}

/** Tangent-aware frames: returns [{x,z,nx,nz,s}] with s = arc length. */
export function riverFrames(pts) {
  const out = []; let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    if (i > 0) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    out.push({ x: pts[i].x, z: pts[i].z, nx: -tz, nz: tx, s });
  }
  return out;
}

function canvasTex(size, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function speckle(g, s, n, base, spread, minR = 0.5, maxR = 1.6) {
  for (let i = 0; i < n; i++) {
    const v = Math.floor(base + (Math.random() - 0.5) * spread);
    g.fillStyle = `rgb(${v},${v},${v})`;
    const r = minR + Math.random() * (maxR - minR);
    g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
}
const cache = {};
const once = (k, f) => cache[k] || (cache[k] = f());

/** neutral light-grey tileable grass-noise (tinted by material colour / vertex colour). */
export function grassTex() {
  return once('grass', () => canvasTex(256, (g, s) => {
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const v = 150 + Math.random() * 90;
      g.fillStyle = `rgba(${v},${v},${v},0.55)`;
      g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 2 + Math.random() * 5);
    }
    for (let i = 0; i < 40; i++) { // soft patches
      const x = Math.random() * s, y = Math.random() * s, r = 20 + Math.random() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); const v = Math.random() < 0.5 ? 255 : 120;
      gr.addColorStop(0, `rgba(${v},${v},${v},0.12)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }));
}
/** neutral paving: tile joints + speckle. */
export function pavingTex() {
  return once('paving', () => canvasTex(256, (g, s) => {
    g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, s, s); speckle(g, s, 3500, 225, 40, 0.5, 1.5);
    g.strokeStyle = 'rgba(90,90,90,0.35)'; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * s / 4); g.lineTo(s, i * s / 4); g.stroke(); g.beginPath(); g.moveTo(i * s / 4, 0); g.lineTo(i * s / 4, s); g.stroke(); }
  }));
}
export function gravelTex() {
  return once('gravel', () => canvasTex(128, (g, s) => {
    g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, s, s); speckle(g, s, 2500, 200, 90, 0.6, 1.8);
  }));
}
/** revetment: horizontal courses (v) with block joints. u along the river, v up the slope. */
export function revetTex() {
  return once('revet', () => canvasTex(256, (g, s) => {
    g.fillStyle = '#d6d6d4'; g.fillRect(0, 0, s, s); speckle(g, s, 3000, 210, 40, 0.6, 1.4);
    g.strokeStyle = 'rgba(70,70,70,0.45)'; g.lineWidth = 1.5;
    for (let r = 0; r < 4; r++) {
      const y = r * s / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
      for (let k = 0; k < 4; k++) { const x = (k + (r % 2) * 0.5) * s / 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + s / 4); g.stroke(); }
    }
  }));
}

/** Vertex-colour geometry accumulator (position, uv, color, index). */
export class Acc {
  constructor() { this.p = []; this.uv = []; this.c = []; this.i = []; }
  v(x, y, z, u, w, col) { this.p.push(x, y, z); this.uv.push(u, w); this.c.push(col.r, col.g, col.b); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** quad whose winding is flipped if needed so the face normal points along n (default up). */
  quadN(a, b, c, d, n = [0, 1, 0]) {
    const P = this.p, g = (k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
    const A = g(a), B = g(b), C = g(c);
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) this.quad(a, b, c, d); else this.quad(a, d, c, b);
  }
  geo() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeVertexNormals();
    return g;
  }
}
