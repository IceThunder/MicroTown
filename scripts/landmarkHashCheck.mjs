// Pure-Node deterministic deep fingerprint of buildLandmarks(ctx):
// hashes every BufferGeometry attribute (position/normal/uv/color/index), every InstancedMesh
// matrix + color buffer, hollowProxy keys/mesh counts, and ctx.buildingRegistry collision boxes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as THREE from 'three';

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => ({
            fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
            moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, fillText() {}, strokeText() {},
            save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setLineDash() {},
            measureText: (s) => ({ width: String(s).length * 10 }),
            createRadialGradient: () => ({ addColorStop() {} }),
            createLinearGradient: () => ({ addColorStop() {} }),
          }),
        };
      }
      return { style: {} };
    },
  };
}

const { getPlan } = await import('../src/plan/cityPlan.js');
const { buildLandmarks } = await import('../src/buildings/landmarks.js');

function hashTypedArray(h, label, arr) {
  h.update(label + ':' + arr.constructor.name + ':' + arr.length + '\n');
  h.update(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength));
}

function computeDeepFingerprint() {
  const plan = getPlan();
  let layerRoot = null;
  const lodEntries = [];
  const ctx = {
    THREE,
    plan,
    nightFactor: 0,
    buildingRegistry: [],
    lod: { register(obj, opts) { lodEntries.push({ name: obj.name || '', far: opts?.far, near: opts?.near }); } },
    addLayer(name, obj) { if (name === 'landmarks') layerRoot = obj; return obj; },
    onUpdate() {},
    onTimeChange(fn) { fn(ctx); },
  };

  buildLandmarks(ctx);

  const geoHash = crypto.createHash('sha256');
  const instHash = crypto.createHash('sha256');
  let meshCount = 0, instMeshCount = 0, totalVerts = 0, totalInstances = 0;

  layerRoot.traverse((o) => {
    if (!o.isMesh) return;
    if (o.isInstancedMesh) {
      instMeshCount++;
      totalInstances += o.count;
      instHash.update(`inst:${o.name}:${o.count}\n`);
      hashTypedArray(instHash, 'matrix', o.instanceMatrix.array);
      if (o.instanceColor) hashTypedArray(instHash, 'color', o.instanceColor.array);
    } else {
      meshCount++;
      const g = o.geometry;
      geoHash.update(`mesh:${o.name}\n`);
      for (const attrName of ['position', 'normal', 'uv', 'color']) {
        const attr = g.getAttribute(attrName);
        if (attr) {
          if (attrName === 'position') totalVerts += attr.count;
          hashTypedArray(geoHash, attrName, attr.array);
        }
      }
      if (g.index) hashTypedArray(geoHash, 'index', g.index.array);
    }
  });

  const regHash = crypto.createHash('sha256').update(JSON.stringify(ctx.buildingRegistry)).digest('hex');
  const proxyKeys = ctx.hollowProxy ? [...ctx.hollowProxy.keys()].sort() : [];
  const lodHash = crypto.createHash('sha256').update(JSON.stringify({ lodCount: lodEntries.length, proxyKeys })).digest('hex');

  return {
    registryCount: ctx.buildingRegistry.length,
    meshCount,
    instMeshCount,
    totalVerts,
    totalInstances,
    proxyTileCount: proxyKeys.length,
    geometrySha256: geoHash.digest('hex'),
    instancesSha256: instHash.digest('hex'),
    collidersSha256: regHash,
    lodProxySha256: lodHash,
  };
}

const args = process.argv.slice(2);
const cur = computeDeepFingerprint();
if (args[0] === '--write') {
  const out = args[1] || '.scratch/landmarks/main-deep-hash.json';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(cur, null, 2));
  console.log('[landmarkHashCheck] wrote baseline:', cur);
} else if (args[0] === '--verify') {
  const ref = JSON.parse(fs.readFileSync(args[1], 'utf8'));
  const ok = JSON.stringify(ref) === JSON.stringify(cur);
  console.log('[landmarkHashCheck] baseline:', ref);
  console.log('[landmarkHashCheck] current :', cur);
  if (!ok) { console.error('MISMATCH in landmark deep fingerprint!'); process.exit(1); }
  console.log('[landmarkHashCheck] PASS: 100% byte-identical geometry, instances, colliders, and hollow proxies.');
} else {
  if (cur.registryCount <= 0 || cur.meshCount <= 0 || cur.totalVerts <= 0) {
    console.error('Unexpected empty landmark output:', cur); process.exit(1);
  }
  console.log('[landmarkHashCheck] OK:', cur);
}
