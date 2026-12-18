// SC 南川区 — tiny raw-array geometry accumulator (vertex-coloured, flat-ish normals) + canvas sign atlas.
import { S, bi, cjkFont } from '../../core/i18n.js';

const hex = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

export class Acc {
  constructor(THREE) { this.T = THREE; this.cap = 1 << 16; this.nv = 0; this.ni = 0; this.p = new Float32Array(this.cap * 3); this.n = new Float32Array(this.cap * 3); this.c = new Float32Array(this.cap * 3); this.uv = new Float32Array(this.cap * 2); this.ix = new Uint32Array(this.cap * 2); this.tris = 0; }
  _grow() { const g = (a, k) => { const b = new a.constructor(this.cap * 2 * k); b.set(a); return b; }; this.p = g(this.p, 3); this.n = g(this.n, 3); this.c = g(this.c, 3); this.uv = g(this.uv, 2); this.ix = g(this.ix, 2); this.cap *= 2; }
  _i(a, b, c) { if (this.ni + 3 > this.ix.length) this.ix = (() => { const x = new Uint32Array(this.ix.length * 2); x.set(this.ix); return x; })(); this.ix[this.ni++] = a; this.ix[this.ni++] = b; this.ix[this.ni++] = c; }
  _v(x, y, z, nx, ny, nz, col, u = 0.9, v = 0.1) {
    if (this.nv >= this.cap) this._grow();
    const i = this.nv++, a = i * 3; this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.n[a] = nx; this.n[a + 1] = ny; this.n[a + 2] = nz; this.c[a] = col[0]; this.c[a + 1] = col[1]; this.c[a + 2] = col[2]; this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; return i;
  }
  /** axis-aligned box */
  box(x0, x1, y0, y1, z0, z1, color) {
    const c = hex(color), f = (a, b, cc, d, nx, ny, nz) => { const i = this._v(...a, nx, ny, nz, c), j = this._v(...b, nx, ny, nz, c), k = this._v(...cc, nx, ny, nz, c), l = this._v(...d, nx, ny, nz, c); this._i(i, j, k); this._i(i, k, l); };
    f([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], 0, 1, 0);
    f([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], 0, -1, 0);
    f([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1);
    f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1);
    f([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0);
    f([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0);
    this.tris += 12;
  }
  /** copy of a template geometry (non-indexed or indexed) scaled + translated */
  mesh(g, x, y, z, sx, sy, sz, color) {
    const c = hex(color), pos = g.attributes.position, nor = g.attributes.normal, base = this.nv;
    for (let i = 0; i < pos.count; i++) this._v(x + pos.getX(i) * sx, y + pos.getY(i) * sy, z + pos.getZ(i) * sz, nor.getX(i), nor.getY(i), nor.getZ(i), c);
    if (g.index) for (let i = 0; i < g.index.count; i += 3) this._i(base + g.index.getX(i), base + g.index.getX(i + 1), base + g.index.getX(i + 2)); else for (let i = 0; i < pos.count; i += 3) this._i(base + i, base + i + 1, base + i + 2);
    this.tris += (g.index ? g.index.count : pos.count) / 3;
  }
  /** vertical textured quad centred at (x,y,z), outward normal (nx,nz) (unit), size w x h, atlas rect u0,v0,u1,v1 */
  quadN(x, y, z, w, h, nx, nz, [u0, v0, u1, v1]) {
    const c = [1, 1, 1], rx = nz * w / 2, rz = -nx * w / 2, hh = h / 2;
    const i = this._v(x - rx, y - hh, z - rz, nx, 0, nz, c, u0, v0), j = this._v(x + rx, y - hh, z + rz, nx, 0, nz, c, u1, v0), k = this._v(x + rx, y + hh, z + rz, nx, 0, nz, c, u1, v1), l = this._v(x - rx, y + hh, z - rz, nx, 0, nz, c, u0, v1);
    this._i(i, j, k); this._i(i, k, l); this.tris += 2;
  }
  /** flat quad facing up, corners p0..p3 = [x,z] in order (counter-clockwise seen from above is NOT required: winding is fixed up) */
  flat(p0, p1, p2, p3, y, color) {
    const c = hex(color), i = this._v(p0[0], y, p0[1], 0, 1, 0, c), j = this._v(p1[0], y, p1[1], 0, 1, 0, c), k = this._v(p2[0], y, p2[1], 0, 1, 0, c), l = this._v(p3[0], y, p3[1], 0, 1, 0, c);
    const cr = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);   // y-up facing needs a negative z-cross with this winding
    if (cr < 0) { this._i(i, j, k); this._i(i, k, l); } else { this._i(i, k, j); this._i(i, l, k); }
    this.tris += 2;
  }
  /** box oriented in plan: centre (cx,cz), axis u = (ux,uz) unit, half sizes hu (along u) / hv (across), y0..y1 */
  obox(cx, cz, ux, uz, hu, hv, y0, y1, color) {
    const c = hex(color), vx = -uz, vz = ux;
    const P = (a, b) => [cx + ux * hu * a + vx * hv * b, cz + uz * hu * a + vz * hv * b];
    const q = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)];
    const face = (a, b, d, e, nx, ny, nz) => { const i = this._v(...a, nx, ny, nz, c), j = this._v(...b, nx, ny, nz, c), k = this._v(...d, nx, ny, nz, c), l = this._v(...e, nx, ny, nz, c); this._i(i, j, k); this._i(i, k, l); };
    face([q[0][0], y1, q[0][1]], [q[3][0], y1, q[3][1]], [q[2][0], y1, q[2][1]], [q[1][0], y1, q[1][1]], 0, 1, 0);
    face([q[0][0], y0, q[0][1]], [q[1][0], y0, q[1][1]], [q[2][0], y0, q[2][1]], [q[3][0], y0, q[3][1]], 0, -1, 0);
    const sides = [[0, 1, -vx, -vz], [1, 2, ux, uz], [2, 3, vx, vz], [3, 0, -ux, -uz]];
    for (const [a, b, nx, nz] of sides) { const pa = q[a], pb = q[b]; face([pa[0], y0, pa[1]], [pb[0], y0, pb[1]], [pb[0], y1, pb[1]], [pa[0], y1, pa[1]], nx, 0, nz); }
    this.tris += 12;
  }
  geometry() {
    const T = this.T, g = new T.BufferGeometry(), nv = this.nv;
    g.setAttribute('position', new T.BufferAttribute(this.p.slice(0, nv * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(this.n.slice(0, nv * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(this.c.slice(0, nv * 3), 3)); g.setAttribute('uv', new T.BufferAttribute(this.uv.slice(0, nv * 2), 2));
    g.setIndex(new T.BufferAttribute(this.ix.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** sign atlas 1024x512 = 4 x 4 cells of 256x128. cells 0..9 jogging distance markers, 10 fishing, 11 plaza, 12 jogging route, 15 white */
export const cellUV = (c) => { const col = c % 4, row = Math.floor(c / 4); return [(col + 0.03) / 4, 1 - (row + 1 - 0.03) / 4, (col + 0.97) / 4, 1 - (row + 0.03) / 4]; };
export const MARK_COUNT = 10;
export function makeSignAtlas(THREE) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d'), font = cjkFont();
  const txt = (s, x, y, px, col, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const cell = (c, fn) => { g.save(); g.translate((c % 4) * 256, Math.floor(c / 4) * 128); g.beginPath(); g.rect(0, 0, 256, 128); g.clip(); fn(); g.restore(); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 512);
  for (let k = 0; k < MARK_COUNT; k++) cell(k, () => {
    const m = (k + 1) * 150, big = m >= 1000 ? (m / 1000).toFixed(2).replace(/0$/, '') + ' km' : m + ' m';
    g.fillStyle = '#c4553a'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#f6efe0'; g.fillRect(6, 6, 244, 116);
    txt(big, 128, 52, 56, '#8a2c1a'); txt(S('南岸跑道', 'River Run', '南岸ランニング'), 128, 100, 24, '#555', 'normal');
  });
  cell(10, () => {
    g.fillStyle = '#1f6f8f'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#e8f4f8'; g.lineWidth = 4; g.strokeRect(6, 6, 244, 116);
    txt(S('垂钓平台', 'Fishing Deck', '釣りデッキ'), 128, 48, 40, '#f4fbff'); txt(S('请注意安全 · 禁止游泳', 'Mind the edge', '安全にご注意'), 128, 94, 20, '#cfe8f0', 'normal');
  });
  cell(11, () => {
    g.fillStyle = '#3d6b4f'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#efe3b8'; g.lineWidth = 4; g.strokeRect(6, 6, 244, 116);
    txt(S('南岸桥头广场', 'Bridgehead Plaza', '橋詰広場'), 128, 50, 36, '#f7efd0'); txt(S('歇脚 · 看河', 'Rest by the river', '川辺の休憩'), 128, 94, 22, '#d6e6c8', 'normal');
  });
  cell(12, () => {
    g.fillStyle = '#fff4d6'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#c4553a'; g.fillRect(0, 0, 256, 14);
    txt(S('河畔跑步道', 'Riverside Run', '川沿いジョギング'), 128, 62, 34, '#8a2c1a'); txt(S('每 150 米一个里程牌', 'marker every 150 m', '150mごとに標識'), 128, 98, 20, '#666', 'normal');
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
export const WHITE_UV = [0.88, 0.05, 0.92, 0.1];
