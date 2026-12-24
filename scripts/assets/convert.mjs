// Offline converter: CC0 source models -> src/assets/city-assets.glb + kinds.js (see src/assets/CREDITS.md).
// Not part of the build. Needs (outside the repo): @gltf-transform/core, @gltf-transform/extensions, meshoptimizer, sharp.
// Usage: node convert.mjs <natureDir with OBJ/ and Textures/> <polyHavenDir with <id>/m.gltf> <outDir>
// Every kind becomes ONE primitive with POSITION (metres, y0 = ground, centred), NORMAL, TEXCOORD_0 (shared leaf atlas),
// COLOR_0 (bark / diffuse texture baked to vertices, darkened inside crowns) and _TINT (0 fixed, 1 takes the instance colour, 2 lamp glow).
import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire(path.join(process.cwd(), 'x.js'));
const { Document, NodeIO } = req('@gltf-transform/core');
const { KHRMeshQuantization } = req('@gltf-transform/extensions');
const { MeshoptSimplifier } = await import(path.join(process.cwd(), 'node_modules/meshoptimizer/index.js'));
const sharp = req('sharp');
await MeshoptSimplifier.ready;
const [NAT, PH, OUT] = process.argv.slice(2);

// ---- leaf atlas: 4 x 2 cells of 512; cell 7 is solid white (bark, metal, wood)
const CELL = 512, CELLS = ['Leaves_BW', 'PineTree_Leaves', 'MapleTree_Leaves_BW', 'PalmTree_Leaves', 'Flowers', 'Grass', 'Leaves_BW', null];
const cellOf = { NormalTree_Leaves: 0, Bush_Leaves: 0, BirchTree_Leaves: 0, PineTree_Leaves: 1, MapleTree_Leaves: 2, PalmTree_Leaves: 3, Flowers: 4, Grass: 5 };
const TINTED = new Set(['NormalTree_Leaves', 'Bush_Leaves', 'BirchTree_Leaves', 'MapleTree_Leaves', 'Grass']);
const uvIn = (c, u, v) => { const P = 3 / CELL, f = (t) => P + Math.min(1, Math.max(0, t)) * (1 - 2 * P); return [((c % 4) + f(u)) / 4, ((c >> 2) + f(1 - v)) / 2]; };

const srgb2lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const small = new Map();
/** blurred 64 px copy of a texture -> linear colour sampler */
async function sampler(file) {
  if (small.has(file)) return small.get(file);
  const S = 64, { data } = await sharp(file).removeAlpha().resize(S, S, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const f = (u, v) => { u -= Math.floor(u); v -= Math.floor(v); const i = (Math.min(S - 1, v * S | 0) * S + Math.min(S - 1, u * S | 0)) * 3; return [data[i], data[i + 1], data[i + 2]].map(c => srgb2lin(c / 255)); };
  small.set(file, f); return f;
}

// ---- triangle soup helpers: soup = { p:[], n:[], uv:[] } per corner
function parseObj(file) {
  const v = [], vt = [], vn = [], out = {}; let m = '';
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    const p = l.trim().split(/\s+/);
    if (p[0] === 'v') v.push(p.slice(1, 4).map(Number)); else if (p[0] === 'vt') vt.push([+p[1], +p[2]]); else if (p[0] === 'vn') vn.push(p.slice(1, 4).map(Number));
    else if (p[0] === 'usemtl') m = p[1];
    else if (p[0] === 'f') {
      const o = out[m] ||= { p: [], n: [], uv: [] }, c = p.slice(1).map(s => s.split('/').map(Number));
      for (let i = 1; i + 1 < c.length; i++) for (const q of [c[0], c[i], c[i + 1]]) { o.p.push(...v[q[0] - 1]); o.uv.push(...(q[1] ? vt[q[1] - 1] : [0, 0])); o.n.push(...(q[2] ? vn[q[2] - 1] : [0, 1, 0])); }
    }
  }
  return out;
}
/** weld by position (+uv), simplify to `target` triangles, return the soup again */
function simplify(s, target, err = 0.08) {
  const map = new Map(), pos = [], src = [], idx = [];
  for (let i = 0; i < s.p.length / 3; i++) {
    const k = [0, 1, 2].map(a => Math.round(s.p[i * 3 + a] * 2000)).join();
    let j = map.get(k); if (j === undefined) { map.set(k, j = src.length); src.push(i); pos.push(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]); }
    idx.push(j);
  }
  const P = new Float32Array(pos); let I = new Uint32Array(idx);
  if (I.length / 3 > target) {
    let [r] = MeshoptSimplifier.simplify(I, P, 3, target * 3, err, ['Prune']);
    if (r.length > target * 3 * 1.3) [r] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, target * 3, 1);
    I = r;
  }
  const o = { p: [], n: [], uv: [] };
  for (const i of I) { const a = src[i]; o.p.push(...s.p.slice(a * 3, a * 3 + 3)); o.uv.push(...s.uv.slice(a * 2, a * 2 + 2)); }
  creased(o, 45); return o;
}
/** normals from the final faces: smooth below `deg`, hard above */
function creased(o, deg) {
  const n = o.p.length / 9, F = [], by = new Map(), cs = Math.cos(deg * Math.PI / 180), key = (i) => o.p.slice(i * 3, i * 3 + 3).map(x => Math.round(x * 2000)).join();
  for (let t = 0; t < n; t++) {
    const q = o.p.slice(t * 9, t * 9 + 9), a = [q[3] - q[0], q[4] - q[1], q[5] - q[2]], b = [q[6] - q[0], q[7] - q[1], q[8] - q[2]];
    F.push([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
    for (let c = 0; c < 3; c++) { const k = key(t * 3 + c); (by.get(k) || by.set(k, []).get(k)).push(t); }
  }
  const len = (v) => Math.hypot(...v) || 1; o.n = [];
  for (let i = 0; i < n * 3; i++) { const f = F[i / 3 | 0], r = [0, 0, 0]; for (const t of by.get(key(i))) { const g = F[t]; if ((g[0] * f[0] + g[1] * f[1] + g[2] * f[2]) / len(g) / len(f) > cs) for (let a = 0; a < 3; a++) r[a] += g[a]; } const l = len(r); o.n.push(...r.map(x => x / l)); }
}

const solids = [], kinds = {}, doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
doc.createExtension(KHRMeshQuantization).setRequired(true);
/** parts: [{ s: soup, col(i)->[r,g,b] linear, tint, cell|null }]; h = target height in metres (null: keep the scale) */
function emit(name, cls, parts, h, extra = {}) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const { s } of parts) for (let i = 0; i < s.p.length; i++) { const a = i % 3; mn[a] = Math.min(mn[a], s.p[i]); mx[a] = Math.max(mx[a], s.p[i]); }
  const k = h ? h / (mx[1] - Math.max(mn[1], extra.sink ?? mn[1])) : 1, ox = extra.trunk ? 0 : (mn[0] + mx[0]) / 2, oz = extra.trunk ? 0 : (mn[2] + mx[2]) / 2, oy = extra.sink ?? mn[1];
  const verts = new Map(), P = [], N = [], U = [], C = [], T = [], I = [];
  let rad = 0;
  for (const { s, col, tint, cell } of parts) for (let i = 0; i < s.p.length / 3; i++) {
    const p = [(s.p[i * 3] - ox) * k, (s.p[i * 3 + 1] - oy) * k, (s.p[i * 3 + 2] - oz) * k], n = s.n.slice(i * 3, i * 3 + 3), uv = cell == null ? uvIn(7, 0.5, 0.5) : uvIn(cell, s.uv[i * 2], s.uv[i * 2 + 1]);
    const c = col(i, p, n), t = typeof tint === 'function' ? tint(i) : tint;
    const key = [...p.map(x => Math.round(x * 1000)), ...n.map(x => Math.round(x * 60)), ...uv.map(x => Math.round(x * 4096)), ...c.map(x => Math.round(x * 128)), t].join();
    let j = verts.get(key); if (j === undefined) { verts.set(key, j = verts.size); P.push(...p); N.push(...n.map(x => Math.round(Math.max(-1, Math.min(1, x)) * 127)), 0); U.push(...uv.map(x => Math.round(x * 65535))); C.push(...c.map(x => Math.round(Math.sqrt(Math.min(1, x)) * 255)), 255); T.push(t); rad = Math.max(rad, Math.hypot(p[0], p[2])); }
    I.push(j);
  }
  // COLOR_0 is stored as sqrt(linear) in 8 bits (squared in the shader) to avoid banding in dark bark
  const acc = (type, arr, norm = false) => doc.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buf);
  const N3 = new Int8Array(P.length / 3 * 4); N3.set(N);
  const pr = doc.createPrimitive().setIndices(acc('SCALAR', P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Int8Array(P.length).map((_, i) => N3[(i / 3 | 0) * 4 + i % 3]), true))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Uint16Array(U), true)).setAttribute('COLOR_0', acc('VEC4', new Uint8Array(C), true)).setAttribute('_TINT', acc('SCALAR', new Uint8Array(T)));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(pr)));
  if (cls === 'tree' || cls === 'shrub') solids.push({ name, P, U, C, T, I, rad, h: (mx[1] - oy) * k });
  const { sink, trunk, ...rest } = extra, r2 = (x) => +x.toFixed(2);
  kinds[name] = { cls, h: r2((mx[1] - oy) * k), w: r2((mx[0] - mn[0]) * k), d: r2((mx[2] - mn[2]) * k), r: r2(rad), tris: I.length / 3, ...rest };
}

// ---- nature
const bark = { NormalTree_Bark: 'NormalTree_Bark', BirchTree_Bark: 'BirchTree_Bark', MapleTree_Bark: 'MapleTree_Bark', PineTree_Bark: 'PineTree_Bark', PalmTree_Trunk: 'PalmTree_Trunk' };
async function nature(name, file, cls, h, { barkTris = 260, leafTris = 1e9, wide = 1, ...extra } = {}) {
  const src = parseObj(path.join(NAT, 'OBJ', file + '.obj')), parts = [];
  if (wide !== 1) for (const s of Object.values(src)) for (let i = 0; i < s.p.length; i++) if (i % 3 !== 1) s.p[i] *= wide;
  // crown box for the baked ambient occlusion: dark inside and below, bright on the outside and top
  let c0 = [1e9, 1e9, 1e9], c1 = [-1e9, -1e9, -1e9];
  for (const [m, s] of Object.entries(src)) if (cellOf[m] !== undefined) for (let i = 0; i < s.p.length; i++) { c0[i % 3] = Math.min(c0[i % 3], s.p[i]); c1[i % 3] = Math.max(c1[i % 3], s.p[i]); }
  const cc = c0.map((v, a) => (v + c1[a]) / 2), ch = c0.map((v, a) => Math.max(0.01, (c1[a] - v) / 2));
  for (const [m, s0] of Object.entries(src)) {
    if (bark[m]) {
      const s = simplify(s0, barkTris), f = await sampler(path.join(NAT, 'Textures', bark[m] + '.png'));
      parts.push({ s, tint: 0, cell: null, col: (i) => { const c = f(s.uv[i * 2], -s.uv[i * 2 + 1]), g = (c[0] + c[1] + c[2]) / 3; return c.map((v, k) => (g + (v - g) * 0.3) * [1.25, 1.12, 0.95][k]); } });   // muted bark
    } else {
      // leaf cards: thin out evenly by whole quads (2 triangles) and enlarge the ones that stay, so the crown keeps its cover
      const q = s0.p.length / 18, keep = Math.min(1, leafTris / (q * 2)), s = { p: [], n: [], uv: [] }, grow = Math.min(1.7, Math.sqrt(1 / keep));
      for (let i = 0, a = 0; i < q; i++) { a += keep; if (a < 1) continue; a -= 1; const c = s0.p.slice(i * 18, i * 18 + 18), m = [0, 1, 2].map(k => (c[k] + c[k + 3] + c[k + 6] + c[k + 9] + c[k + 12] + c[k + 15]) / 6); s.p.push(...c.map((v, k) => m[k % 3] + (v - m[k % 3]) * grow)); s.uv.push(...s0.uv.slice(i * 12, i * 12 + 12)); s.n.push(...s0.n.slice(i * 18, i * 18 + 18)); }
      const crown = cls === 'tree' || cls === 'shrub';
      // soft crown shading: normals point away from the crown centre (hides the flat cards)
      if (crown) for (let i = 0; i < s.p.length / 3; i++) { const d = [0, 1, 2].map(a => (s.p[i * 3 + a] - cc[a]) / ch[a]); d[1] = d[1] * 0.45 + 0.75; const l = Math.hypot(...d) || 1; for (let a = 0; a < 3; a++) s.n[i * 3 + a] = d[a] / l; }
      else for (let i = 0; i < s.p.length / 3; i++) { s.n[i * 3] *= 0.4; s.n[i * 3 + 1] = 0.9; s.n[i * 3 + 2] *= 0.4; }
      parts.push({ s, tint: TINTED.has(m) ? 1 : 0, cell: cellOf[m], col: (i) => { if (!crown) return [1, 1, 1]; const d = [0, 1, 2].map(a => (s.p[i * 3 + a] - cc[a]) / ch[a]), r = Math.min(1, Math.hypot(...d)), v = Math.min(1, (0.5 + 0.5 * r) * (0.82 + 0.18 * d[1])); return m === 'PineTree_Leaves' ? [v * 0.34, v * 0.62, v * 0.6] : [v, v, v]; } });   // the pack's pine is autumn yellow: shift it to dark green
    }
  }
  emit(name, cls, parts, h, { ...extra, trunk: cls === 'tree', sink: cls === 'tree' || cls === 'shrub' ? 0 : undefined });
}
await nature('broadA', 'NormalTree_1', 'tree', 7.5, { leafTris: 1000, wide: 1.25 });
await nature('broadB', 'NormalTree_3', 'tree', 7.0, { leafTris: 900 });
await nature('maple', 'MapleTree_2', 'tree', 6.5, { leafTris: 900 });
await nature('birch', 'BirchTree_2', 'tree', 8.0, { leafTris: 1000, wide: 1.25 });
await nature('pineA', 'PineTree_1', 'tree', 9.0, { leafTris: 700 });
await nature('pineB', 'PineTree_3', 'tree', 8.0, { leafTris: 700 });
await nature('palm', 'PalmTree_1', 'tree', 7.5);
await nature('bush', 'Bush_Large', 'shrub', 1.1);
await nature('bushFlower', 'Bush_Large_Flowers', 'shrub', 1.15);
await nature('bushSmall', 'Bush_Small', 'shrub', 0.7);
await nature('flowerA', 'Flower_3_Clump', 'plant', 0.45);
await nature('flowerB', 'Flower_4_Clump', 'plant', 0.45);
await nature('flowerC', 'Flower_5_Clump', 'plant', 0.4);
await nature('grassTuft', 'Grass_Small', 'plant', 0.32);
await nature('grassTall', 'Grass_Large', 'plant', 0.5);

// ---- Poly Haven street furniture: diffuse baked to vertex colours
const io = new NodeIO();
const mulM = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
async function furniture(name, id, tris, { h = null, only = null, gain = 1, ...extra } = {}) {
  const dir = path.join(PH, id), json = JSON.parse(fs.readFileSync(path.join(dir, 'm.gltf'))); // only POSITION, TEXCOORD_0 and the diffuse maps are used
  const res = Object.fromEntries(json.buffers.map(b => [b.uri, fs.readFileSync(path.join(dir, b.uri))])); const imgs = json.images.map(i => i.uri);
  const matImg = json.materials.map(m => imgs[json.textures[m.pbrMetallicRoughness?.baseColorTexture?.index]?.source]);
  json.images = []; json.textures = []; json.materials = json.materials.map(m => ({ name: m.name }));
  const d = await io.readJSON({ json, resources: res }), soups = [];
  for (const n of d.getRoot().listNodes()) {
    if (!n.getMesh() || (only && !only.test(n.getName()))) continue;
    const M = n.getWorldMatrix();
    for (const pr of n.getMesh().listPrimitives()) {
      const P = pr.getAttribute('POSITION'), UV = pr.getAttribute('TEXCOORD_0'), ix = pr.getIndices(), mi = d.getRoot().listMaterials().indexOf(pr.getMaterial()), s = { p: [], n: [], uv: [] };
      for (let i = 0; i < ix.getCount(); i++) { const j = ix.getScalar(i); s.p.push(...mulM(M, P.getElement(j, []))); s.uv.push(...UV.getElement(j, [])); }
      soups.push({ s, img: matImg[mi], glow: /glass|bulb/.test(pr.getMaterial().getName()), n: ix.getCount() / 3 });
    }
  }
  const total = soups.reduce((a, q) => a + q.n, 0), parts = [];
  for (const q of soups) {
    const s = simplify(q.s, Math.max(12, Math.round(tris * q.n / total)), 0.05), f = await sampler(path.join(dir, q.img));
    parts.push({ s, tint: q.glow ? 2 : 0, cell: null, col: (i) => (q.glow ? [0.9, 0.85, 0.7] : f(s.uv[i * 2], s.uv[i * 2 + 1]).map(c => c * gain)) });
  }
  emit(name, 'prop', parts, h, extra);
}
await furniture('bench', 'painted_wooden_bench', 630, { gain: 2.2 });
await furniture('lampPark', 'street_lamp_01', 900, { h: 3.4, gain: 1.4 });
await furniture('lampTwin', 'street_lamp_02', 900, { h: 3.8, gain: 1.4 });
await furniture('trashCan', 'metal_trash_can', 500, { only: /^metal_trash_can(_lid|_handle_left|_handle_right)?$/ });
await furniture('hydrant', 'fire_hydrant', 700, { only: /^fire_hydrant(_cap_0\d)?$/ });
await furniture('utilityBoxA', 'utility_box_01', 400);
await furniture('utilityBoxB', 'utility_box_02', 400);
await furniture('planterA', 'planter_box_01', 500);
await furniture('planterB', 'planter_box_02', 500);
await furniture('cafeSet', 'outdoor_table_chair_set_01', 1600);
await furniture('barrier', 'concrete_road_barrier_02', 400);

const comp = [];
for (let c = 0; c < 8; c++) {
  const left = (c % 4) * CELL, top = (c >> 2) * CELL;
  comp.push({ left, top, input: CELLS[c] ? await sharp(path.join(NAT, 'Textures', CELLS[c] + '.png')).ensureAlpha().resize(CELL, CELL, { fit: 'fill' }).png().toBuffer() : await sharp({ create: { width: CELL, height: CELL, channels: 4, background: '#ffffff' } }).png().toBuffer() });
}
fs.mkdirSync(OUT, { recursive: true });
const atlas = await sharp({ create: { width: CELL * 4, height: CELL * 2, channels: 4, background: { r: 90, g: 110, b: 60, alpha: 0 } } }).composite(comp).png().toBuffer();
await sharp(atlas).webp({ quality: 88, alphaQuality: 95 }).toFile(path.join(OUT, 'leaf-atlas.webp'));

// ---- far impostors: every tree / shrub drawn by a small z-buffer rasteriser. One column per kind, 4 rows from the bottom:
// side colour, top colour, side leaf mask, top leaf mask (the instance colour only tints where the mask is white)
{
  const IMP = 256, SS = 3, S = IMP * SS, { data: tex } = await sharp(atlas).raw().toBuffer({ resolveWithObject: true }), TW = CELL * 4, TH = CELL * 2;
  const n = solids.length, out = Buffer.alloc(n * IMP * IMP * 4 * 4);
  const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  solids.forEach((o, ki) => {
    for (let view = 0; view < 2; view++) {
      const z = new Float32Array(S * S).fill(-1e9), px = new Float32Array(S * S * 5);
      const sx = (j) => (o.P[j * 3] / o.rad * 0.5 + 0.5) * S, sy = (j) => (view ? (0.5 + o.P[j * 3 + 2] / o.rad * 0.5) : 1 - o.P[j * 3 + 1] / o.h) * S, dz = (j) => (view ? o.P[j * 3 + 1] : o.P[j * 3 + 2]);
      for (let t = 0; t < o.I.length; t += 3) {
        const [a, b, c] = [o.I[t], o.I[t + 1], o.I[t + 2]], x = [a, b, c].map(sx), y = [a, b, c].map(sy), A = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
        if (Math.abs(A) < 1e-9) continue;
        for (let Y = Math.max(0, Math.floor(Math.min(...y))); Y <= Math.min(S - 1, Math.ceil(Math.max(...y))); Y++) for (let X = Math.max(0, Math.floor(Math.min(...x))); X <= Math.min(S - 1, Math.ceil(Math.max(...x))); X++) {
          const w1 = ((X + 0.5 - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (Y + 0.5 - y[0])) / A, w2 = ((x[1] - x[0]) * (Y + 0.5 - y[0]) - (X + 0.5 - x[0]) * (y[1] - y[0])) / A, w0 = 1 - w1 - w2;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const d = w0 * dz(a) + w1 * dz(b) + w2 * dz(c), i = Y * S + X; if (d <= z[i]) continue;
          const mixA = (arr, st, k) => w0 * arr[a * st + k] + w1 * arr[b * st + k] + w2 * arr[c * st + k];
          const q = (Math.min(TH - 1, mixA(o.U, 2, 1) / 65535 * TH | 0) * TW + Math.min(TW - 1, mixA(o.U, 2, 0) / 65535 * TW | 0)) * 4; if (tex[q + 3] < 102) continue;
          z[i] = d; for (let k = 0; k < 3; k++) px[i * 5 + k] = srgb2lin(tex[q + k] / 255) * (mixA(o.C, 4, k) / 255) ** 2;
          px[i * 5 + 3] = 1; px[i * 5 + 4] = o.T[a] === 1 ? 1 : 0;
        }
      }
      for (let Y = 0; Y < IMP; Y++) for (let X = 0; X < IMP; X++) {
        const s = [0, 0, 0, 0, 0]; for (let v = 0; v < SS; v++) for (let u = 0; u < SS; u++) for (let k = 0; k < 5; k++) s[k] += px[((Y * SS + v) * S + X * SS + u) * 5 + k];
        const put = (row, c, al) => { const i = (((3 - row) * IMP + Y) * n * IMP + ki * IMP + X) * 4; for (let k = 0; k < 3; k++) out[i + k] = Math.round(c[k] * 255); out[i + 3] = Math.round(al * 255); };
        const cov = s[3] / SS / SS; put(view, cov ? [0, 1, 2].map(k => lin2srgb(Math.min(1, s[k] / s[3]))) : [0, 0, 0], cov); put(view + 2, cov ? [s[4] / s[3], s[4] / s[3], s[4] / s[3]] : [0, 0, 0], cov);
      }
    }
  });
  await sharp(out, { raw: { width: n * IMP, height: IMP * 4, channels: 4 } }).webp({ quality: 85, alphaQuality: 90 }).toFile(path.join(OUT, 'impostor-atlas.webp'));
}
fs.writeFileSync(path.join(OUT, 'city-assets.glb'), await new NodeIO().registerExtensions([KHRMeshQuantization]).writeBinary(doc));
fs.writeFileSync(path.join(OUT, 'kinds.js'), '// Generated by scripts/assets/convert.mjs: size in metres, triangles. Do not edit by hand.\nexport const KINDS = {\n' + Object.entries(kinds).map(([k, v]) => `  ${k}: ${JSON.stringify(v).replace(/"(\w+)":/g, ' $1: ').replace(/"/g, "'")},`).join('\n') + '\n};\n/** columns of impostor-atlas.webp */\nexport const IMPOSTORS = ' + JSON.stringify(solids.map(o => o.name)).replace(/"/g, "'") + ';\n');
console.log(fs.readFileSync(path.join(OUT, 'kinds.js'), 'utf8'));
