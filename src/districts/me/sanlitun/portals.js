// The three ways down to B1 (LG_PORTALS). The terrain stays closed, so the depth is a picture: one flat quad per well whose fragment
// shader casts the view ray into a virtual box (lit walls, a moving escalator going down, the B1 floor and shopfronts at the bottom).
// The same mesh also carries the lettering of the portal signs, so all of it is ONE draw call. Real parts: kerb, glass balustrade,
// newel posts, comb plate, portal sign and a closed belt barrier (B1 cannot be entered); colliders on all four sides.
import * as THREE from 'three';
import { LG_PORTALS, GROUND } from './layout.js';
import { S, cjkFont } from '../../../core/i18n.js';
import { C } from './geo.js';

const KERB = 0.15, COMB = 0.42, Y = GROUND + 0.05;
const IN = { west: [1, 0], east: [-1, 0], north: [0, 1], south: [0, -1] };          // entry side -> unit vector into the well (x, z)
const step = { value: 0 };                              // phase of the moving steps, 0..1

/** a well in its own frame: a = metres from the entry inwards, c = across */
function frame(p) {
  const [ax, az] = IN[p.entry], along = ax !== 0, L = along ? p.x1 - p.x0 : p.z1 - p.z0, W = along ? p.z1 - p.z0 : p.x1 - p.x0;
  const ox = (p.x0 + p.x1) / 2 - ax * L / 2, oz = (p.z0 + p.z1) / 2 - az * L / 2;
  const at = (a, c) => [ox + ax * a - az * c, oz + az * a + ax * c];
  const rect = (a0, a1, c0, c1) => { const u = at(a0, c0), v = at(a1, c1); return [Math.min(u[0], v[0]), Math.max(u[0], v[0]), Math.min(u[1], v[1]), Math.max(u[1], v[1])]; };
  return { ax, az, L, h: W / 2, at, rect };
}
// sign plates over / across the entry: [y0, y1, half width, atlas row]; a = their plane
const PLATES = [[2.3, 2.72, 1.08, 0], [0.74, 0.94, 0.44, 1]];
const PLATE_A = 0.12;

export function buildPortals(K) {
  const { far, glass, glow, solid, col, pool, ctx } = K;
  ctx.onUpdate?.((dt) => { step.value = (step.value + dt * 1.1) % 1; });
  const stone = C(0x8f8b84), steel = C(0xc3c9ce), dark = C(0x202327), black = C(0x141518);
  for (const p of LG_PORTALS) {
    const f = frame(p), { L, h, at, rect } = f;
    const box = (g, a0, a1, c0, c1, y0, y1, hex, bottom) => { const r = rect(a0, a1, c0, c1); g.box(r[0], r[1], y0, y1, r[2], r[3], hex, bottom); };
    const P = (a, c, y) => { const [x, z] = at(a, c); return [x, y, z]; };
    const top = GROUND + 0.12, rail = GROUND + 1.07;
    // kerb round the three closed sides, a thin metal edge along the picture
    for (const s of [-1, 1]) box(far, 0, L, s * h, s * (h - KERB), GROUND, top, stone);
    box(far, L - KERB, L, -h + KERB, h - KERB, GROUND, top, stone);
    // comb plate with its grooves and a yellow line
    box(far, 0, COMB, -h + KERB, h - KERB, GROUND, Y + 0.035, C(0x9aa0a6));
    for (let c = -h + KERB + 0.1; c < h - KERB - 0.05; c += 0.16) box(solid, 0.05, COMB - 0.09, c, c + 0.05, Y, Y + 0.045, C(0x55595e));
    box(solid, COMB - 0.07, COMB - 0.02, -h + KERB, h - KERB, Y, Y + 0.047, C(0xd9a51c));
    // glass balustrade with a steel handrail and a warm line at its foot
    const c = h - KERB / 2;
    const pane = (a0, c0, a1, c1) => glass.quad(P(a0, c0, top), P(a1, c1, top), P(a1, c1, rail - 0.05), P(a0, c0, rail - 0.05), C(0xd8eef4), f.ax, 0, f.az);
    for (const s of [-1, 1]) pane(0.2, s * c, L - KERB / 2, s * c);
    pane(L - KERB / 2, -c, L - KERB / 2, c);
    for (const s of [-1, 1]) {
      solid.beam(P(0.06, s * c, rail), P(L - KERB / 2, s * c, rail), 0.07, steel);
      for (let a = L - KERB / 2; a > 1; a -= (L - 0.3) / 4) solid.beam(P(a, s * c, top), P(a, s * c, rail), 0.045, steel);
      glow.beam(P(0.2, s * (h + 0.005), GROUND + 0.05), P(L, s * (h + 0.005), GROUND + 0.05), 0.025, C(0xffc56a, 0.7));
      // newel post carrying the portal sign
      box(solid, 0.04, 0.2, s * (h - 0.16), s * h, GROUND, GROUND + 2.78, dark);
      box(glow, 0.035, 0.205, s * (h - 0.165), s * (h + 0.005), rail - 0.04, rail + 0.02, C(0xffdcae, 0.9));
    }
    solid.beam(P(L - KERB / 2, -c, rail), P(L - KERB / 2, c, rail), 0.07, steel);
    for (const [y0, y1, w, row] of PLATES) box(solid, PLATE_A - 0.035, PLATE_A + 0.035, -w, w, y0, y1, row ? black : dark, true);
    box(glow, PLATE_A - 0.05, PLATE_A + 0.05, -1.08, 1.08, 2.27, 2.3, C(0xffc978, 0.9), true);
    // the belt that keeps the way closed
    for (const y of [0.98]) solid.beam(P(PLATE_A, -h + 0.14, y), P(PLATE_A, h - 0.14, y), 0.07, C(0xb4232c));
    for (const s of [-1, 1]) solid.beam(P(PLATE_A, s * 0.3, 0.9), P(PLATE_A, s * 0.3, 0.98), 0.025, steel);
    // nobody walks over the picture
    const wall = (a0, a1, c0, c1) => { const r = rect(a0, a1, c0, c1); col(r[0], r[1], r[2], r[3], GROUND, GROUND + 1.15, 'rail'); };
    wall(0, L, -h, -h + KERB); wall(0, L, h - KERB, h); wall(L - KERB, L, -h, h); wall(0, 0.25, -h, h);
    const [px, pz] = at(-1.1, 0), [qx, qz] = at(L + 1, 0);
    pool(px, pz, 2, 2, 0xffd29a, 0.75); pool(qx, qz, 1.6, 1.6, 0xffd29a, 0.4);
  }
}

/** lettering of the two plates: white on the plate colour, one row each */
function signTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
  const g = cv.getContext('2d'), font = cjkFont();
  const rows = [[S('地下一层  B1', 'Lower Ground  B1', '地下1階  B1'), '#1c1f23', '#ffffff', 2.16 / 0.42], [S('即将开放', 'Opening soon', 'まもなくオープン'), '#141518', '#ffd27a', 0.88 / 0.2]];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  rows.forEach(([text, bg, fg, aspect], i) => {
    g.fillStyle = bg; g.fillRect(0, i * 96, 512, 96);
    // the row is stretched onto its plate: draw with the inverse stretch
    const k = (512 / 96) / aspect;
    let px = 62; g.font = `700 ${px}px ${font}`;
    const w = g.measureText(text).width * k; if (w > 470) { px = Math.floor(px * 470 / w); g.font = `700 ${px}px ${font}`; }
    g.save(); g.translate(256, i * 96 + 51); g.scale(k, 1); g.fillStyle = fg; g.fillText(text, 0, 0); g.restore();
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const VERT = `attribute vec2 aLocal;
attribute vec4 aBox;
varying vec2 vLocal;
varying vec4 vBox;
varying vec3 vWorld;`;

// well frame: x = inwards from the entry, y = up (0 = paving), z = across. vBox = (length, half width, inward axis x, z); length < 0 = sign
const FRAG = `uniform float uNight;
uniform float uStep;
uniform sampler2D uSign;
varying vec2 vLocal;
varying vec4 vBox;
varying vec3 vWorld;
const float DEPTH = 4.5;
const float SLOPE = 0.74;
float band(float v, float a, float b) { return step(a, v) * step(v, b); }
vec3 lgWell() {
  vec3 rd = vWorld - cameraPosition;
  vec2 A = vBox.zw;
  vec3 d = normalize(vec3(dot(rd.xz, A), rd.y, dot(rd.xz, vec2(-A.y, A.x))));
  d.y = min(d.y, -1e-4);
  d.x = abs(d.x) < 1e-4 ? 1e-4 : d.x;
  d.z = abs(d.z) < 1e-4 ? 1e-4 : d.z;
  float L = vBox.x, H = vBox.y, EW = H - 0.36, x0 = ${COMB.toFixed(2)};
  vec3 o = vec3(vLocal.x, 0.0, vLocal.y);
  float tx = d.x > 0.0 ? (L - o.x) / d.x : (x0 - o.x) / d.x;
  float tz = ((d.z > 0.0 ? H : -H) - o.z) / d.z;
  float ty = -DEPTH / d.y;
  float t = min(min(tx, tz), ty);
  vec3 p = o + d * t;
  float near = 1.0 / (1.0 + t * 0.06);
  vec3 col;
  if (t == ty) {                                   // B1 floor: pale tiles, brighter towards the shops
    float joint = max(step(fract(p.x / 0.7), 0.05), step(fract(p.z / 0.7 + 0.5), 0.05));
    col = mix(vec3(0.30, 0.23, 0.15), vec3(0.75, 0.56, 0.34), clamp((p.x - x0) / (L - x0), 0.0, 1.0)) * (1.0 - 0.4 * joint);
  } else if (t == tz) {                            // side walls: warm light panels and a glowing hand-rail line
    float pane = step(0.07, fract(p.x / 1.3)) * band(p.y, -3.9, -0.3);
    col = mix(vec3(0.20, 0.17, 0.14), vec3(1.05, 0.74, 0.42) * (0.75 + 0.35 * clamp(-p.y / DEPTH, 0.0, 1.0)), pane);
    float h = p.y + SLOPE * (p.x - x0);
    col = mix(col, vec3(1.5, 1.15, 0.72), band(h, 0.9, 0.98));
    col *= mix(0.55, 1.0, smoothstep(0.0, 0.8, -p.y));
  } else if (d.x > 0.0) {                          // far wall: shopfronts of B1
    float up = p.y + DEPTH;
    float glass = band(up, 0.12, 2.1) * step(0.06, fract(p.z * 1.45 + 0.5));
    col = mix(vec3(0.34, 0.27, 0.2), vec3(1.35, 1.0, 0.6) * (0.75 + 0.25 * step(0.9, up)), glass);
    col = mix(col, p.z < 0.0 ? vec3(0.85, 0.12, 0.32) : vec3(0.05, 0.55, 0.62), band(up, 2.22, 2.6) * step(0.08, abs(p.z)));
    col = mix(col, vec3(1.5, 1.3, 1.0), band(up, 3.2, 3.34) + band(up, 3.9, 4.0));
  } else {                                         // under the entry
    col = vec3(0.16, 0.13, 0.1) * mix(0.6, 1.3, clamp(-p.y / DEPTH, 0.0, 1.0));
  }
  // the escalator: an inclined plane from the comb plate down
  float den = d.y + SLOPE * d.x;
  if (den < -1e-4) {
    float te = -SLOPE * (o.x - x0) / den;
    vec3 e = o + d * te;
    if (te >= 0.0 && te < t && abs(e.z) < EW) {
      t = te;
      float f = fract((e.x - x0) / 0.42 - uStep);
      float fine = 1.0 / (1.0 + te * te * 0.012);
      float comb = mix(0.8, 0.55 + 0.5 * step(0.45, fract(e.z * 13.0)), fine);
      vec3 tread = vec3(0.20, 0.20, 0.21) * comb * (1.0 - 0.72 * smoothstep(0.55, 0.75, f));
      tread = mix(tread, vec3(0.75, 0.5, 0.03), band(f, 0.0, 0.08));
      tread = mix(tread, vec3(0.75, 0.5, 0.03), step(EW - 0.07, abs(e.z)) * step(f, 0.55));
      col = tread * (0.85 + 0.9 * clamp((e.x - x0) * SLOPE / DEPTH, 0.0, 1.0));
    }
  }
  // its two balustrades: tinted glass with a black hand-rail
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? EW + 0.06 : -EW - 0.06;
    float tr = (side - o.z) / d.z;
    if (tr <= 0.0 || tr >= t) continue;
    vec3 r = o + d * tr;
    float h = r.y + SLOPE * (r.x - x0);
    if (r.x < x0 || r.x > L || h < 0.0 || h > 0.86) continue;
    if (h > 0.72) { col = vec3(0.008, 0.008, 0.01) + vec3(0.12) * band(h, 0.83, 0.86); t = tr; }
    else col = mix(col, vec3(0.3, 0.42, 0.45), 0.16) + vec3(0.5, 0.36, 0.2) * band(h, 0.0, 0.05);
  }
  return col * mix(0.95, 1.05, uNight) * mix(1.0, near, 0.35);
}`;

/** the wells' own mesh (picture of a lit escalator going down, plus the sign lettering), or null */
export function portalWells(uNight) {
  if (!LG_PORTALS.length || typeof document === 'undefined') return null;
  const pos = [], loc = [], box = [], idx = [];
  const quad = (pts, uv, b) => { const n = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(...pts[i]); loc.push(...uv[i]); box.push(...b); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (const p of LG_PORTALS) {
    const f = frame(p), h = f.h - KERB, L = f.L - KERB;
    const P = (a, c, y) => { const [x, z] = f.at(a, c); return [x, y, z]; };
    const uv = [[COMB, -h], [COMB, h], [L, h], [L, -h]];
    quad(uv.map(([a, c]) => P(a, c, Y)), uv, [L, h, f.ax, f.az]);
    for (const [y0, y1, w, row] of PLATES) for (const s of [1, -1]) {       // s = 1 faces the person arriving (towards -inwards)
      const a = PLATE_A - s * 0.052, v0 = 1 - (row + 1) / 2, v1 = 1 - row / 2;
      quad([P(a, -s * w, y0), P(a, s * w, y0), P(a, s * w, y1), P(a, -s * w, y1)], [[0, v0], [1, v0], [1, v1], [0, v1]], [-1, 0, 0, 0]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aLocal', new THREE.Float32BufferAttribute(loc, 2));
  g.setAttribute('aBox', new THREE.Float32BufferAttribute(box, 4));
  g.setIndex(idx); g.computeBoundingSphere();
  const uSign = { value: signTexture() };
  const m = new THREE.MeshBasicMaterial();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight, uStep: step, uSign });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = aLocal; vBox = aBox; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vBox.x < 0.0 ? texture2D(uSign, vLocal).rgb * (0.9 + 0.7 * uNight) : lgWell();');
  };
  m.customProgramCacheKey = () => 'sanlitunWells';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'sanlitun:wells';
  mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true;
  return mesh;
}
