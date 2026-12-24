// Offline converter: CC0 vehicle models -> src/assets/vehicles/ (vehicles.glb, <name>.webp, <name>_n.webp, far.webp). See src/assets/CREDITS.md.
// Not part of the build. Needs (outside the repo): @gltf-transform/core, @gltf-transform/extensions, meshoptimizer, sharp.
// Usage: node vehicles.mjs <dir with the source .glb files> <outDir>
// Three levels per model, all in metres, y0 = road, +Z = forward, centred:
//   _hi  the full source mesh (~20k triangles), original UVs + 1024 px colour and normal maps
//   _mid / _far  few triangles, UVs projected from 5 sides (left, right, top, front, back) into one atlas shared by every model
// Colour textures carry the paint mask in alpha: 255 = keep the colour, 128 = paint, where rgb is the shading to multiply the instance colour with.
import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire(path.join(process.cwd(), 'x.js'));
const { Document, NodeIO } = req('@gltf-transform/core');
const { KHRMeshQuantization } = req('@gltf-transform/extensions');
const { MeshoptSimplifier: M } = await import(path.join(process.cwd(), 'node_modules/meshoptimizer/index.js'));
const sharp = req('sharp'); await M.ready;
const [SRC, OUT] = process.argv.slice(2);
const TEX = 2048, TEX_OUT = 1024, CELL_W = 1024, CELL_H = 512, FAR_COLS = 2;

// ---- per model: size in metres, wheels in source units (z, radius; used for the paint mask and to keep wheels round), triangle targets
// paint(c): c = {r,g,b 0..1, l, sat, x, y, z 0..1 of the height, wheel} -> [mask 0..1, r, g, b]
const grey = (l) => [1, l, l, l];
const MODELS = {
  sedan: {
    file: 'silver-sedan-car.glb', L: 4.7, wheels: [[0.597, 0.15], [-0.54, 0.15]], tris: [20000, 2400, 230],
    paint(c) {
      const ax = Math.abs(c.x);
      if (c.wheel || c.h < 0.1) return [0, c.r, c.g, c.b];
      if (c.z > 0.70 && ax > 0.185 && ax < 0.335 && c.h > 0.415 - 0.1 * (0.3 - ax) + Math.max(0, ax - 0.3) * 0.5 && c.h < 0.455 + 0.33 * (ax - 0.185)) {      // head lamps: the source has them washed out, so draw a dark housing, two projectors and a light strip
        const d = Math.min(Math.hypot(ax - 0.222, (c.h - 0.442) * 0.626), Math.hypot(ax - 0.272, (c.h - 0.45) * 0.626));
        if (d < 0.0125) return [0, 0.93, 0.95, 0.98]; if (d < 0.0165) return [0, 0.45, 0.46, 0.48];
        return c.h > 0.455 + 0.33 * (ax - 0.185) - 0.007 && ax < 0.31 ? [0, 0.62, 0.65, 0.7] : [0, 0.13, 0.14, 0.155];
      }
      if (c.z > 0.78 && ax < 0.178 && c.h > 0.35 && c.h < 0.51 && c.l < 0.66) return [0, c.r * 0.6, c.g * 0.6, c.b * 0.62];   // grille
      if (c.h > 0.58 && c.sat < 0.3 && c.z > -0.8 && c.z < 0.5 && ((c.rough < 0.435 && c.l < 0.76) || c.r - c.b > 0.015 || (c.z < -0.38 && c.z > -0.74 && ax < 0.25 - 0.19 * (c.h - 0.78) && c.l < 0.74))) return [0, 0.05 + c.r * 0.08, 0.055 + c.g * 0.09, 0.065 + c.b * 0.1];   // windows: the source has bright reflections baked in
      if (c.r - c.g > 0.08) return [0, Math.min(1, c.r * 0.85), c.g * 0.25, c.b * 0.25];                                     // tail lamps
      const m = Math.min(1, Math.max(0, (c.l - 0.26) / 0.14)); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.84)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  bus: {
    file: 'electric-city-bus.glb', L: 10.5, W: 2.55, body: 0.577, wheels: [[0.456, 0.15], [-0.45, 0.15]], cap: 0.80, tris: [20000, 2400, 260],
    paint: (c) => [0, c.r, c.g, c.b],                                                                                      // city livery stays as it is
  },
  courier: {
    file: 'delivery-rider-on-scooter.glb', L: 1.9, wheels: [], tris: [20000, 2400, 260],
    paint(c) { const m = Math.min(1, Math.max(0, (c.r - Math.max(c.g, c.b) - 0.12) / 0.2)); return m > 0 ? [m, ...grey(Math.min(1, c.r / 0.95)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
};

async function load(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0), c = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type] * a.count, T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]; return new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + c * T.BYTES_PER_ELEMENT)); };
  const p = j.meshes[0].primitives[0], m = j.materials[0];
  const img = (t) => { const v = j.bufferViews[j.images[j.textures[t.index].source].bufferView]; return Buffer.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)); };
  return { pos: acc(p.attributes.POSITION), nor: acc(p.attributes.NORMAL), uv: acc(p.attributes.TEXCOORD_0), idx: new Uint32Array(acc(p.indices)), color: img(m.pbrMetallicRoughness.baseColorTexture), normal: img(m.normalTexture), mr: img(m.pbrMetallicRoughness.metallicRoughnessTexture) };
}
/** source units -> metres; long bodies are stretched only between / behind the wheels, so wheels stay round */
function fit(m, K) {
  let mn = [9, 9, 9], mx = [-9, -9, -9]; for (let i = 0; i < m.pos.length; i++) { mn[i % 3] = Math.min(mn[i % 3], m.pos[i]); mx[i % 3] = Math.max(mx[i % 3], m.pos[i]); }
  const s = K.W ? K.W / K.body : K.L / (mx[2] - mn[2]), cx = (mn[0] + mx[0]) / 2;
  let map = (z) => (z - (mn[2] + mx[2]) / 2) * s;
  if (K.W) {
    const keep = [...K.wheels.map(([z, r]) => [z - r, z + r]), [K.cap, mx[2]]].sort((a, b) => a[0] - b[0]);
    const kept = (z) => keep.reduce((t, [a, b]) => t + Math.max(0, Math.min(z, b) - a), 0), len = mx[2] - mn[2], K0 = kept(mx[2]);
    const f = (K.L / s - K0) / (len - K0); map = (z) => (kept(z) + (z - mn[2] - kept(z)) * f) * s - K.L / 2;
    console.log('  stretch', f.toFixed(2));
  }
  m.src = m.pos.slice(); m.h = mx[1] - mn[1]; m.y0 = mn[1];
  for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] = (m.pos[i] - cx) * s; m.pos[i + 1] = (m.pos[i + 1] - mn[1]) * s; m.pos[i + 2] = map(m.pos[i + 2]); }
  m.H = m.h * s; m.W = (mx[0] - mn[0]) * s; m.L = K.L;
}
/** rasterise triangles; P(i) -> [x, y, depth] in pixels, put(pixel, a, b, c, w0, w1, w2) for the nearest surface */
function raster(idx, W, H, P, put, depth = null) {
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], A = P(a), B = P(b), C = P(c), D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(D) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]) - 0.5)), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]) - 0.5)), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, w1 = ((px - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (py - A[1])) / D, w2 = ((B[0] - A[0]) * (py - A[1]) - (px - A[0]) * (B[1] - A[1])) / D, w0 = 1 - w1 - w2;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const k = y * W + x; if (depth) { const d = w0 * A[2] + w1 * B[2] + w2 * C[2]; if (d <= depth[k]) continue; depth[k] = d; }
      put(k, a, b, c, w0, w1, w2);
    }
  }
}
/** grow filled pixels into empty ones (full[k] = 1 is filled) */
function dilate(px, full, W, H, steps) {
  for (let s = 0; s < steps; s++) {
    const add = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x; if (full[k]) continue; let n = 0; const v = [0, 0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || !full[q]) continue; n++; for (let c = 0; c < 4; c++) v[c] += px[q * 4 + c]; }
      if (n) add.push(k, v.map(t => t / n));
    }
    if (!add.length) break;
    for (let i = 0; i < add.length; i += 2) { full[add[i]] = 1; px.set(add[i + 1], add[i] * 4); }
  }
}
async function paintMap(m, K) {
  const raw = await sharp(m.color).removeAlpha().resize(TEX, TEX).raw().toBuffer(), mr = await sharp(m.mr).removeAlpha().resize(TEX, TEX).raw().toBuffer(), out = new Float32Array(TEX * TEX * 4), full = new Uint8Array(TEX * TEX), S = m.src;
  raster(m.idx, TEX, TEX, (i) => [m.uv[i * 2] * TEX, m.uv[i * 2 + 1] * TEX], (k, a, b, c, w0, w1, w2) => {
    const at = (o) => S[a * 3 + o] * w0 + S[b * 3 + o] * w1 + S[c * 3 + o] * w2, r = raw[k * 3] / 255, g = raw[k * 3 + 1] / 255, bl = raw[k * 3 + 2] / 255, x = at(0), y = at(1), z = at(2), l = r * 0.3 + g * 0.59 + bl * 0.11, mx = Math.max(r, g, bl);
    const wheel = K.wheels.some(([wz, wr]) => Math.hypot(z - wz, y - m.y0 - wr * 0.93) < wr * 0.97);
    const [mask, R, G, B] = K.paint({ r, g, b: bl, l, sat: mx ? (mx - Math.min(r, g, bl)) / mx : 0, x, y, z, h: (y - m.y0) / m.h, wheel, rough: mr[k * 3 + 1] / 255, metal: mr[k * 3 + 2] / 255 });
    out.set([R * 255, G * 255, B * 255, 255 - 127 * mask], k * 4); full[k] = 1;
  });
  dilate(out, full, TEX, TEX, 10);
  for (let k = 0; k < full.length; k++) if (!full[k]) out.set([raw[k * 3], raw[k * 3 + 1], raw[k * 3 + 2], 255], k * 4);
  return out;
}
/** 5 orthographic views of the full model packed into one atlas cell; returns uvOf(pos, normal) for the light meshes */
function bakeViews(m, tex, cell, atlas, AW, AH) {
  const { L, W, H } = m, pad = 6, d = Math.min((CELL_W - 3 * pad) / Math.max(2 * L, L + 2 * W), (CELL_H - 2 * pad) / (H + Math.max(W, H)));
  const ox = (cell % FAR_COLS) * CELL_W, oy = Math.floor(cell / FAR_COLS) * CELL_H, h1 = Math.ceil(H * d) + pad, l1 = Math.ceil(L * d) + pad, w1 = Math.ceil(W * d) + pad;
  // view: origin, u(p), v(p) in metres from the top left, depth(p), size
  const V = [
    { o: [0, 0], u: (x, y, z) => L / 2 - z, v: (x, y) => H - y, d: (x) => x, w: L, h: H },                 // from +X
    { o: [l1, 0], u: (x, y, z) => z + L / 2, v: (x, y) => H - y, d: (x) => -x, w: L, h: H },               // from -X
    { o: [0, h1], u: (x, y, z) => L / 2 - z, v: (x) => W / 2 - x, d: (x, y) => y, w: L, h: W },            // from above
    { o: [l1, h1], u: (x) => x + W / 2, v: (x, y) => H - y, d: (x, y, z) => z, w: W, h: H },               // from the front
    { o: [l1 + w1, h1], u: (x) => W / 2 - x, v: (x, y) => H - y, d: (x, y, z) => -z, w: W, h: H },         // from behind
  ];
  const SS = 2, P = m.pos;
  for (const q of V) {
    const w = Math.ceil(q.w * d), h = Math.ceil(q.h * d), hw = w * SS, hh = h * SS, buf = new Float32Array(hw * hh * 4), full = new Uint8Array(hw * hh), z = new Float32Array(hw * hh).fill(-1e9);
    raster(m.idx, hw, hh, (i) => { const x = P[i * 3], y = P[i * 3 + 1], zz = P[i * 3 + 2]; return [q.u(x, y, zz) * d * SS, q.v(x, y, zz) * d * SS, q.d(x, y, zz)]; }, (k, a, b, c, w0, w1_, w2) => {
      const u = m.uv[a * 2] * w0 + m.uv[b * 2] * w1_ + m.uv[c * 2] * w2, v = m.uv[a * 2 + 1] * w0 + m.uv[b * 2 + 1] * w1_ + m.uv[c * 2 + 1] * w2;
      const t = (Math.min(TEX - 1, Math.max(0, v * TEX | 0)) * TEX + Math.min(TEX - 1, Math.max(0, u * TEX | 0))) * 4; for (let e = 0; e < 4; e++) buf[k * 4 + e] = tex[t + e]; full[k] = 1;
    }, z);
    dilate(buf, full, hw, hh, 400);
    for (let y = -2; y < h + 2; y++) for (let x = -2; x < w + 2; x++) {
      const X = ox + q.o[0] + x + 2, Y = oy + q.o[1] + y + 2; if (X < ox || Y < oy || X >= ox + CELL_W || Y >= oy + CELL_H) continue;
      const cx = Math.min(w - 1, Math.max(0, x)), cy = Math.min(h - 1, Math.max(0, y)), o = (Y * AW + X) * 4;
      for (let e = 0; e < 4; e++) { let s = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += buf[((cy * SS + j) * hw + cx * SS + i) * 4 + e]; atlas[o + e] = s / SS / SS; }
    }
  }
  return (p, n) => {
    const s = [n[0], -n[0], n[1] * 1.05, n[2], -n[2]]; let b = 0; for (let i = 1; i < 5; i++) if (s[i] > s[b]) b = i;
    if (n[1] < -0.75) return { b: 5, uv: () => [(ox + CELL_W - 4) / AW, (oy + CELL_H - 4) / AH] };           // underside: one dark texel (cell corner)
    const q = V[b]; return { b, uv: (x, y, z) => [(ox + q.o[0] + 2 + q.u(x, y, z) * d) / AW, (oy + q.o[1] + 2 + q.v(x, y, z) * d) / AH] };
  };
}
/** weld by position, simplify, smooth normals below 50 degrees, projected UVs -> indexed mesh */
function light(m, target, uvOf) {
  const map = new Map(), pos = [], idx = [];
  for (const i of m.idx) { const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], k = p.map(v => Math.round(v * 1000)).join(); let j = map.get(k); if (j === undefined) { map.set(k, j = pos.length / 3); pos.push(...p); } idx.push(j); }
  const P = new Float32Array(pos); let I = new Uint32Array(idx), e;
  [I, e] = M.simplify(I, P, 3, target * 3, 1, ['Prune']);
  if (I.length > target * 3.6) { console.log('  sloppy', target, I.length / 3); [I, e] = M.simplifySloppy(new Uint32Array(idx), P, 3, null, target * 3, 1); }
  const F = [], by = new Map(), T = I.length / 3, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], norm = (v) => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  for (let t = 0; t < T; t++) { const [a, b, c] = [0, 1, 2].map(k => at(I[t * 3 + k])), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); F.push([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]); for (let k = 0; k < 3; k++) { const q = I[t * 3 + k]; (by.get(q) || by.set(q, []).get(q)).push(t); } }
  const o = { p: [], n: [], uv: [], i: [] }, seen = new Map();
  for (let t = 0; t < T; t++) {
    const f = norm(F[t]), V = uvOf(null, f);
    for (let k = 0; k < 3; k++) {
      const q = I[t * 3 + k], n = [0, 0, 0]; for (const s of by.get(q)) { const g = norm(F[s]); if (g[0] * f[0] + g[1] * f[1] + g[2] * f[2] > 0.64) for (let a = 0; a < 3; a++) n[a] += F[s][a]; }
      const N = norm(n), key = q + '|' + V.b + '|' + N.map(v => v.toFixed(2)); let j = seen.get(key);
      if (j === undefined) { seen.set(key, j = o.p.length / 3); const p = at(q); o.p.push(...p); o.n.push(...N); o.uv.push(...V.uv(...p)); }
      o.i.push(j);
    }
  }
  o.err = e; return o;
}
function high(m, target) {
  const n = m.pos.length / 3, A = new Float32Array(n * 5); for (let i = 0; i < n; i++) A.set([m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1]], i * 5);
  const [I, e] = M.simplifyWithAttributes(m.idx, m.pos, 3, A, 5, [0.3, 0.3, 0.3, 1, 1], null, Math.min(target * 3, m.idx.length), 1, []);
  const o = { p: [], n: [], uv: [], i: [], err: e }, seen = new Map();
  for (const q of I) { let j = seen.get(q); if (j === undefined) { seen.set(q, j = o.p.length / 3); o.p.push(...m.pos.subarray(q * 3, q * 3 + 3)); o.n.push(...m.nor.subarray(q * 3, q * 3 + 3)); o.uv.push(...m.uv.subarray(q * 2, q * 2 + 2)); } o.i.push(j); }
  return o;
}
const names = Object.keys(MODELS), AW = CELL_W * FAR_COLS, AH = CELL_H * Math.ceil(names.length / FAR_COLS), atlas = new Float32Array(AW * AH * 4).fill(255);
for (let i = 0; i < atlas.length; i += 4) atlas.set([18, 19, 21], i);
fs.mkdirSync(OUT, { recursive: true });
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(); doc.createExtension(KHRMeshQuantization).setRequired(true);
const png = (px, w, h) => sharp(Buffer.from(Uint8ClampedArray.from(px)), { raw: { width: w, height: h, channels: 4 } });
for (const [c, name] of names.entries()) {
  const K = MODELS[name], m = await load(path.join(SRC, K.file)); console.log(name); fit(m, K);
  const tex = await paintMap(m, K), uvOf = bakeViews(m, tex, c, atlas, AW, AH);
  await png(tex, TEX, TEX).resize(TEX_OUT, TEX_OUT).webp({ quality: 84, alphaQuality: 100, exact: true }).toFile(path.join(OUT, name + '.webp'));
  await sharp(m.normal).resize(TEX_OUT, TEX_OUT).webp({ quality: 82 }).toFile(path.join(OUT, name + '_n.webp'));
  const lods = [high(m, K.tris[0]), light(m, K.tris[1], uvOf), light(m, K.tris[2], uvOf)];
  lods.forEach((o, l) => {
    const R = 2 ** Math.ceil(Math.log2(Math.max(...o.p.map(Math.abs)))), A = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), q4 = (v) => { const r = new Int16Array(v.length / 3 * 4); for (let i = 0; i < v.length; i++) r[(i / 3 | 0) * 4 + i % 3] = Math.round(v[i] / R * 32767); return r; };
    const p = doc.createPrimitive().setIndices(A('SCALAR', new Uint16Array(o.i))).setAttribute('POSITION', A('VEC3', q4(o.p).filter((_, i) => i % 4 < 3)).setNormalized(true))
      .setAttribute('NORMAL', A('VEC3', Int8Array.from(o.n, v => Math.round(v * 127))).setNormalized(true)).setAttribute('TEXCOORD_0', A('VEC2', Uint16Array.from(o.uv, v => Math.round(Math.min(1, Math.max(0, v)) * 65535))).setNormalized(true));
    const nm = name + ['_hi', '_mid', '_far'][l]; scene.addChild(doc.createNode(nm).setMesh(doc.createMesh(nm).addPrimitive(p)).setScale([R, R, R]));
    console.log(' ', nm, 'tris', o.i.length / 3, 'verts', o.p.length / 3, 'err', (o.err * 100).toFixed(2) + '%');
  });
  console.log(`  size ${m.L.toFixed(2)} x ${m.W.toFixed(2)} (with mirrors) x ${m.H.toFixed(2)} m`);
}
await png(atlas, AW, AH).webp({ quality: 86, alphaQuality: 100, exact: true }).toFile(path.join(OUT, 'far.webp'));
await new NodeIO().registerExtensions([KHRMeshQuantization]).write(path.join(OUT, 'vehicles.glb'), doc);
