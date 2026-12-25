// Offline converter: CC0 props of filling / charging stations -> src/assets/stations/props.glb + props.webp (one shared texture).
// Not part of the build. Run from a folder that has @gltf-transform/core, @gltf-transform/extensions, meshoptimizer and sharp:
//   node props.mjs <dir with the source .glb files> <outDir>      (sources: src/assets/CREDITS.md)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const req = createRequire(path.join(process.cwd(), 'x.js')), { Document, NodeIO } = req('@gltf-transform/core'), { KHRMeshQuantization } = req('@gltf-transform/extensions'), sharp = req('sharp');
const { MeshoptSimplifier: M } = await import(path.join(process.cwd(), 'node_modules/meshoptimizer/index.js')); await M.ready;
const [SRC, OUT] = process.argv.slice(2), CELL = 512, COLS = 3, ROWS = 1;
/** H: height in metres; tris: triangles kept (the distance is drawn with plain boxes, stationProps.js) */
const PROPS = {
  pump: { file: 'modern-fuel-pump.glb', H: 2.05, tris: 5000 },
  charger: { file: 'ev-charging-station.glb', H: 1.9, tris: 4500 },
  vending: { file: 'outdoor-vending-machine.glb', H: 1.95, tris: 3000 },
};
function read(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n), p = j.meshes[0].primitives[0], m = j.materials[p.material];
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], C = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], k = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0); return new C(new Uint8Array(bin.subarray(o, o + a.count * k * C.BYTES_PER_ELEMENT)).buffer); };
  const v = j.bufferViews[j.images[j.textures[m.pbrMetallicRoughness.baseColorTexture.index].source].bufferView];
  return { p: acc(p.attributes.POSITION), n: acc(p.attributes.NORMAL), uv: acc(p.attributes.TEXCOORD_0), i: Uint32Array.from(acc(p.indices)), img: Buffer.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)) };
}
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(); doc.createExtension(KHRMeshQuantization).setRequired(true); fs.mkdirSync(OUT, { recursive: true });
const cells = [];
for (const [c, [name, K]] of Object.entries(PROPS).entries()) {
  const m = read(path.join(SRC, K.file)), lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < m.p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], m.p[i]); hi[i % 3] = Math.max(hi[i % 3], m.p[i]); }
  const s = K.H / (hi[1] - lo[1]), off = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; for (let i = 0; i < m.p.length; i++) m.p[i] = (m.p[i] - off[i % 3]) * s;
  console.log(name, 'size', hi.map((h, a) => ((h - lo[a]) * s).toFixed(2)).join(' x '));
  cells.push({ input: await sharp(m.img).removeAlpha().resize(CELL, CELL).png().toBuffer(), left: (c % COLS) * CELL, top: Math.floor(c / COLS) * CELL });
  const n = m.p.length / 3, A = new Float32Array(n * 5); for (let i = 0; i < n; i++) A.set([m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1]], i * 5);
  const pad = 1.5 / CELL, U = (u) => (c % COLS + pad + Math.min(1, Math.max(0, u)) * (1 - 2 * pad)) / COLS, V = (v) => (Math.floor(c / COLS) + pad + Math.min(1, Math.max(0, v)) * (1 - 2 * pad)) / ROWS;
  {
    const target = K.tris;
    let [I, e] = M.simplifyWithAttributes(m.i, m.p, 3, A, 5, [0.3, 0.3, 0.3, 1, 1], null, target * 3, 1, []);
    if (I.length > target * 4) [I, e] = M.simplifySloppy(m.i, m.p, 3, null, target * 3, 1);
    const o = { p: [], n: [], uv: [], i: [] }, seen = new Map();
    for (const q of I) { let k = seen.get(q); if (k === undefined) { seen.set(q, k = o.p.length / 3); o.p.push(...m.p.subarray(q * 3, q * 3 + 3)); o.n.push(...m.n.subarray(q * 3, q * 3 + 3)); o.uv.push(U(m.uv[q * 2]), V(m.uv[q * 2 + 1])); } o.i.push(k); }
    const R = 4, q3 = Int16Array.from(o.p, v => Math.round(v / R * 32767)), at = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), nm = name;
    const pr = doc.createPrimitive().setIndices(at('SCALAR', new Uint16Array(o.i))).setAttribute('POSITION', at('VEC3', q3).setNormalized(true)).setAttribute('NORMAL', at('VEC3', Int8Array.from(o.n, v => Math.round(v * 127))).setNormalized(true)).setAttribute('TEXCOORD_0', at('VEC2', Uint16Array.from(o.uv, v => Math.round(v * 65535))).setNormalized(true));
    scene.addChild(doc.createNode(nm).setMesh(doc.createMesh(nm).addPrimitive(pr)).setScale([R, R, R])); console.log(' ', nm, 'tris', o.i.length / 3, 'verts', o.p.length / 3, 'err', (e * 100).toFixed(2) + '%');
  }
}
await sharp({ create: { width: CELL * COLS, height: CELL * ROWS, channels: 3, background: '#777' } }).composite(cells).webp({ quality: 86 }).toFile(path.join(OUT, 'props.webp'));
await new NodeIO().registerExtensions([KHRMeshQuantization]).write(path.join(OUT, 'props.glb'), doc);
