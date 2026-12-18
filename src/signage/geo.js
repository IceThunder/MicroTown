// Merged-geometry builder + shader materials for signage.
import { ATLAS } from './atlas.js';

export class Mesher {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.seed = []; this.boost = []; this.mode = []; this.idx = []; this.kind = null; }
  _quad(p, uvs, c, extra) {
    const base = this.pos.length / 3;
    for (let k = 0; k < 4; k++) {
      this.pos.push(p[k][0], p[k][1], p[k][2]);
      this.uv.push(uvs[k][0], uvs[k][1]);
      if (c !== undefined) this.col.push(c, c, c);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  _uvq(r) { return [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]]; }
  /** oriented box: r = right (xz), n = outward normal (xz); half extents hu (right), hv (up), hw (depth) */
  box(cx, cy, cz, rx, rz, nx, nz, hu, hv, hw, front, side, b, back) {
    this.kind = 'sign';
    const P = (su, sv, sw) => [cx + rx * hu * su + nx * hw * sw, cy + hv * sv, cz + rz * hu * su + nz * hw * sw];
    this._quad([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], this._uvq(front), b);
    if (back) this._quad([P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)], this._uvq(back), b);
    const s = this._uvq(side);
    this._quad([P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], s, b);
    this._quad([P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], s, b);
    this._quad([P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], s, b);
    this._quad([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], s, b);
  }
  /** blade sign: big faces are the two sides facing along the tangent; width extends outward (o) */
  bladeBox(cx, cy, cz, ox, oz, tx, tz, hu, hv, hw, cell, side, b) {
    this.box(cx, cy, cz, tz, -tx, tx, tz, hu, hv, hw, cell, side, b, cell);
  }
  /** LED screen quad, uv 0..1 */
  screen(cx, cy, cz, rx, rz, hu, hv, nx, nz, seed) {
    this.kind = 'screen';
    const base = this.pos.length / 3;
    const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [su, sv] of P) {
      this.pos.push(cx + rx * hu * su, cy + hv * sv, cz + rz * hu * su);
      this.uv.push((su + 1) / 2, (sv + 1) / 2); this.seed.push(seed);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /** axis-aligned thin box between two points (LED strip) */
  stripBox(x0, y0, z0, x1, y1, z1, t, seed, boost, mode) {
    this.kind = 'strip';
    const h = t / 2;
    const a = [Math.min(x0, x1) - h, Math.min(y0, y1) - (y0 === y1 ? h : 0), Math.min(z0, z1) - h];
    const c = [Math.max(x0, x1) + h, Math.max(y0, y1) + (y0 === y1 ? h : 0), Math.max(z0, z1) + h];
    const V = [[a[0], a[1], a[2]], [c[0], a[1], a[2]], [c[0], c[1], a[2]], [a[0], c[1], a[2]], [a[0], a[1], c[2]], [c[0], a[1], c[2]], [c[0], c[1], c[2]], [a[0], c[1], c[2]]];
    const base = this.pos.length / 3;
    for (const v of V) { this.pos.push(v[0], v[1], v[2]); this.seed.push(seed); this.boost.push(boost); this.mode.push(mode); }
    const f = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
    for (const q of f) this.idx.push(base + q[0], base + q[1], base + q[2], base + q[0], base + q[2], base + q[3]);
  }
  /** oriented thin square-section bar between two arbitrary points (slanted verticals, chamfer edges) */
  segBox(a, b, t, seed, boost, mode) {
    this.kind = 'strip';
    const h = t / 2;
    let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d) || 1; d = d.map(v => v / L);
    const ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
    const u = nrm(cr(d, ref)), v = nrm(cr(d, u));
    const base = this.pos.length / 3;
    for (const e of [a, b]) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(e[0] + (u[0] * su + v[0] * sv) * h, e[1] + (u[1] * su + v[1] * sv) * h, e[2] + (u[2] * su + v[2] * sv) * h);
      this.seed.push(seed); this.boost.push(boost); this.mode.push(mode);
    }
    for (const q of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) this.idx.push(base + q[0], base + q[1], base + q[2], base + q[0], base + q[2], base + q[3]);
  }
  build(THREE) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.kind !== 'strip') g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.seed.length) g.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seed, 1));
    if (this.boost.length) { g.setAttribute('aBoost', new THREE.Float32BufferAttribute(this.boost, 1)); g.setAttribute('aMode', new THREE.Float32BufferAttribute(this.mode, 1)); }
    g.setIndex(new THREE.BufferAttribute(this.pos.length / 3 > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const VERT_COMMON = `
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
`;
const FRAG_END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
`;

export function makeStripMaterial(THREE) {
  return new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uNight: { value: 0 } }]),
    vertexShader: VERT_COMMON + `
      attribute float aSeed; attribute float aBoost; attribute float aMode;
      varying vec3 vW; varying float vSeed; varying float vBoost; varying float vMode;
      void main() {
        vW = position; vSeed = aSeed; vBoost = aBoost; vMode = aMode;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform float uNight;
      varying vec3 vW; varying float vSeed; varying float vBoost; varying float vMode;
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      vec3 hsv(float h, float s, float v) { vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
      void main() {
        #include <logdepthbuf_fragment>
        float s = mix(vW.y, (vW.x + vW.z) * 0.7 + vW.y * 0.3, vMode);
        float hue = fract(vSeed * 0.9 + s * 0.004 - uTime * 0.06);
        vec3 c = hsv(hue, 0.95, 1.0);
        float chase = sin(s * 0.09 - uTime * 2.2 + vSeed * 6.28) * 0.5 + 0.5;
        chase = smoothstep(0.35, 1.0, chase);
        float k = mix(0.18, 1.0, uNight) * (0.5 + 1.5 * chase) * vBoost;
        gl_FragColor = vec4(c * k * (0.6 + 2.2 * uNight), 1.0);
      ` + FRAG_END + `}`,
  });
}

export function makeScreenMaterial(THREE, atlas) {
  return new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uNight: { value: 0 }, tAtlas: { value: atlas.texture } }]),
    vertexShader: VERT_COMMON + `
      attribute float aSeed; varying vec2 vUv; varying float vSeed;
      void main() {
        vUv = uv; vSeed = aSeed;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform float uNight; uniform sampler2D tAtlas;
      varying vec2 vUv; varying float vSeed;
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      vec3 cellAt(float idx, vec2 lp) {
        idx = mod(idx, 16.0);
        float col = mod(idx, 8.0), row = floor(idx / 8.0);
        vec2 uv = vec2((col + lp.x * 0.97 + 0.015) / 8.0, 0.25 - 0.125 * (row + 1.0) + 0.125 * (lp.y * 0.97 + 0.015));
        return texture2D(tAtlas, uv).rgb;
      }
      void main() {
        #include <logdepthbuf_fragment>
        float ft = uTime / 3.2 + vSeed * 16.0;
        float fi = floor(ft), ph = fract(ft);
        float cur = fi + floor(vSeed * 7.0) * 3.0;
        vec2 lp = vUv;
        // horizontal wipe between frames
        float wipe = clamp(ph / 0.12, 0.0, 1.0);
        vec3 a = cellAt(cur, lp), b = cellAt(cur - 1.0, lp);
        vec3 c = lp.x < wipe ? a : b;
        float edge = smoothstep(0.0, 0.02, abs(lp.x - wipe)) * 0.5 + 0.5;
        c *= mix(1.0, edge, step(wipe, 0.999));
        // LED pixel grid and shimmer
        vec2 g = fract(lp * vec2(96.0, 54.0));
        float led = smoothstep(0.0, 0.2, g.x) * smoothstep(0.0, 0.2, g.y) * 0.4 + 0.6;
        float scan = 0.92 + 0.08 * sin(lp.y * 400.0 - uTime * 8.0);
        c *= led * scan * (1.0 + 0.15 * sin(uTime * 3.0 + vSeed * 20.0));
        c = pow(c, vec3(1.4)); float k = mix(0.9, 1.5, uNight);
        gl_FragColor = vec4(c * k, 1.0);
      ` + FRAG_END + `}`,
  });
}
