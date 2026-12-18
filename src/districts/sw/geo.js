// SW 西林区 — tiny raw-array geometry accumulator (vertex-coloured, flat-ish normals) + canvas sign atlas.
import { S, bi, cjkFont } from '../../core/i18n.js';

const hex = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

export class Acc {
  constructor(THREE) { this.T = THREE; this.cap = 1 << 16; this.nv = 0; this.ni = 0; this.p = new Float32Array(this.cap * 3); this.n = new Float32Array(this.cap * 3); this.c = new Float32Array(this.cap * 3); this.uv = new Float32Array(this.cap * 2); this.ix = new Uint32Array(this.cap * 2); this.tris = 0; }
  _grow() { const g = (a, k) => { const b = new a.constructor(this.cap * 2 * k); b.set(a); return b; }; this.p = g(this.p, 3); this.n = g(this.n, 3); this.c = g(this.c, 3); this.uv = g(this.uv, 2); this.ix = g(this.ix, 2); this.cap *= 2; }
  _i(a, b, c) { if (this.ni + 3 > this.ix.length) this.ix = (() => { const x = new Uint32Array(this.ix.length * 2); x.set(this.ix); return x; })(); this.ix[this.ni++] = a; this.ix[this.ni++] = b; this.ix[this.ni++] = c; }
  _v(x, y, z, nx, ny, nz, col, u = 0.75, v = 0.25) {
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
  /** textured quad (uv rect in atlas), centre x,y,z, size w x h, facing direction f = 'n'|'s'|'e'|'w' (outward normal) */
  quad(x, y, z, w, h, f, u0, v0, u1, v1) {
    const c = [1, 1, 1], hw = w / 2, hh = h / 2, y0 = y - hh, y1 = y + hh;
    let a, b, d, e, nx = 0, nz = 0;
    if (f === 's') { a = [x - hw, y0, z]; b = [x + hw, y0, z]; d = [x + hw, y1, z]; e = [x - hw, y1, z]; nz = 1; }
    else if (f === 'n') { a = [x + hw, y0, z]; b = [x - hw, y0, z]; d = [x - hw, y1, z]; e = [x + hw, y1, z]; nz = -1; }
    else if (f === 'e') { a = [x, y0, z + hw]; b = [x, y0, z - hw]; d = [x, y1, z - hw]; e = [x, y1, z + hw]; nx = 1; }
    else { a = [x, y0, z - hw]; b = [x, y0, z + hw]; d = [x, y1, z + hw]; e = [x, y1, z - hw]; nx = -1; }
    const i = this._v(...a, nx, 0, nz, c, u0, v0), j = this._v(...b, nx, 0, nz, c, u1, v0), k = this._v(...d, nx, 0, nz, c, u1, v1), l = this._v(...e, nx, 0, nz, c, u0, v1);
    this._i(i, j, k); this._i(i, k, l); this.tris += 2;
  }
  geometry() {
    const T = this.T, g = new T.BufferGeometry(), nv = this.nv;
    g.setAttribute('position', new T.BufferAttribute(this.p.slice(0, nv * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(this.n.slice(0, nv * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(this.c.slice(0, nv * 3), 3)); g.setAttribute('uv', new T.BufferAttribute(this.uv.slice(0, nv * 2), 2));
    g.setIndex(new T.BufferAttribute(this.ix.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** sign atlas 512x256: cell 0 white, 1 ginkgo avenue stele, 2 fitness corner board, 3 community pitch board (each 256x128 wide cells) */
export const SIGN_UV = { white: [0.7, 0.2, 0.8, 0.3], ginkgo: [0, 0.5, 0.5, 1], fitness: [0.5, 0.5, 1, 1], pitch: [0, 0, 0.5, 0.5] };
export function makeSignAtlas(THREE) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d'), font = cjkFont();
  const txt = (s, x, y, px, col, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 256);
  // top-left (uv v 0.5..1): ginkgo avenue stele
  g.fillStyle = '#e9c24a'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#7a5a12'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 118);
  const [gz, ge] = bi('银杏道', 'Ginkgo Avenue', '銀杏通り');
  txt(gz, 128, 54, 58, '#5a3a08'); txt(ge, 128, 100, 20, '#6b4a10', 'normal');
  // top-right: fitness corner
  g.fillStyle = '#2f6fb0'; g.fillRect(256, 0, 256, 128);
  g.strokeStyle = '#f2e6b0'; g.lineWidth = 5; g.strokeRect(261, 5, 246, 118);
  const [fz, fe] = bi('社区健身角', 'Community Fitness', 'コミュニティ運動コーナー');
  txt(fz, 384, 52, 40, '#fff6d0'); txt(fe, 384, 98, 18, '#d8e8f8', 'normal');
  // bottom-left: mini pitch
  g.fillStyle = '#2d7d4d'; g.fillRect(0, 128, 256, 128);
  g.strokeStyle = '#f2f2e8'; g.lineWidth = 5; g.strokeRect(5, 133, 246, 118);
  const [pz, pe] = bi('社区足球场', 'Community Pitch', '町内ミニサッカー場');
  txt(pz, 128, 180, 40, '#f4f4e8'); txt(S('免费开放 · 请爱护场地', 'Free to use', '無料開放'), 128, 226, 17, '#d8f0d8', 'normal');
  void pe;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
