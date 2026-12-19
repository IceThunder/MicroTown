import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import {
  createFrame,
  GeoAccumulator,
  ChunkedBuilder,
  createMaterialPool,
  FICTIONAL_BRANDS,
  pickBrand,
  uvRect,
  buildSignAtlas,
  PREFABS,
  placePrefab,
} from '../src/sdk/index.js';
import { mulberry32 } from '../src/core/rng.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function approx(a, b, eps = 1e-6, msg = '') {
  assert.ok(Math.abs(a - b) <= eps, `${msg}: expected ${a} ≈ ${b} (diff ${Math.abs(a - b)})`);
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running MicroTown SDK checks...');

// 1. Frame tests
test('createFrame facing & road-tangent round-trip', () => {
  const dirs = {
    south: [0, 0, 1],
    east: [1, 0, 0],
    north: [0, 0, -1],
    west: [-1, 0, 0],
  };
  for (const [facing, exp] of Object.entries(dirs)) {
    const f = createFrame({ x: 10, y: 2.5, z: -20, facing });
    const d = f.dirToWorld(0, 0, 1);
    approx(d[0], exp[0], 1e-6, `${facing} dx`);
    approx(d[1], exp[1], 1e-6, `${facing} dy`);
    approx(d[2], exp[2], 1e-6, `${facing} dz`);

    const w = f.toWorld(3.2, 1.5, -4.7);
    const l = f.toLocal(w[0], w[1], w[2]);
    approx(l[0], 3.2, 1e-6, `${facing} roundtrip x`);
    approx(l[1], 1.5, 1e-6, `${facing} roundtrip y`);
    approx(l[2], -4.7, 1e-6, `${facing} roundtrip z`);
  }

  const tf = createFrame({ x: -50, y: 1.2, z: 80, tx: 3, tz: 4 });
  const td = tf.dirToWorld(0, 0, 1);
  approx(td[0], 0.6, 1e-6, 'tangent dir x');
  approx(td[1], 0, 1e-6, 'tangent dir y');
  approx(td[2], 0.8, 1e-6, 'tangent dir z');
  const tw = tf.toWorld(-2.5, 4.1, 7.3);
  const tl = tf.toLocal(tw[0], tw[1], tw[2]);
  approx(tl[0], -2.5, 1e-6, 'tangent roundtrip x');
  approx(tl[1], 4.1, 1e-6, 'tangent roundtrip y');
  approx(tl[2], 7.3, 1e-6, 'tangent roundtrip z');

  const rot45 = createFrame({ x: 0, y: 3, z: 0, rot: Math.PI / 4 });
  const box45 = rot45.aabb(-1, 0, -1, 1, 2, 1);
  const s2 = Math.SQRT2;
  approx(box45.minX, -s2, 1e-6, '45deg aabb minX');
  approx(box45.maxX, s2, 1e-6, '45deg aabb maxX');
  approx(box45.minZ, -s2, 1e-6, '45deg aabb minZ');
  approx(box45.maxZ, s2, 1e-6, '45deg aabb maxZ');
  approx(box45.y0, 3, 1e-6, '45deg aabb y0');
  approx(box45.y1, 5, 1e-6, '45deg aabb y1');
});

// 2. GeoAccumulator tests
test('GeoAccumulator box, quad, floor, addGeo, buffer growth & flush', () => {
  const acc = new GeoAccumulator();
  assert.equal(acc.empty, true);

  acc.box('wall', 0, 0, 0, 2, 3, 4, { color: 0xcccccc });
  assert.equal(acc.triangles, 12);

  acc.box('wall', 5, 0, 0, 7, 3, 4, { openBottom: true });
  assert.equal(acc.triangles, 22);

  acc.floor('floor', -2, 2, -2, 2, 0.1, 0x888888);
  assert.equal(acc.triangles, 24);

  acc.quad('paving', [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], [0, 1, 0], 0xffffff);
  assert.equal(acc.triangles, 26);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 20; i++) {
    acc.addGeo('metal', boxGeo, { x: i * 2, y: 1, z: 0, ry: i * 0.1 }, 0xabcdef);
  }
  assert.equal(acc.triangles, 26 + 20 * 12);

  const pool = createMaterialPool({});
  const group = new THREE.Group();
  const meshes = acc.flush(THREE, group, pool, { cast: false, receive: true, noCollide: true });
  assert.equal(meshes.length, 4);
  for (const m of meshes) {
    assert.equal(m.matrixAutoUpdate, false);
    assert.ok(m.geometry.boundingSphere, 'boundingSphere computed');
    assert.equal(m.userData.noCollide, true);
    assert.equal(m.castShadow, false);
    assert.equal(m.receiveShadow, true);
  }
});

// 3. ChunkedBuilder & LOD mock callback tests
test('ChunkedBuilder tile bucketing & LOD registration', () => {
  const cb = new ChunkedBuilder({ tileSize: 480 });
  cb.tileAt(10, 10).box('wall', 8, 0, 8, 12, 3, 12);
  cb.tileAt(500, 10).box('wall', 498, 0, 8, 502, 3, 12);
  cb.tileAt(-10, -10).floor('floor', -12, -8, -12, -8, 0);

  const registered = [];
  const mockLod = {
    register(obj, opts) {
      registered.push({ obj, opts });
    },
  };
  const pool = createMaterialPool({});
  const root = new THREE.Group();
  const res = cb.flushAll(THREE, root, pool, { lod: mockLod, far: 1400, near: 100 });

  assert.equal(res.tiles, 3);
  assert.equal(res.meshes, 3);
  assert.equal(res.triangles, 12 + 12 + 2);
  assert.equal(registered.length, 3);
  for (const r of registered) {
    assert.equal(r.opts.far, 1400);
    assert.equal(r.opts.near, 100);
    approx(r.opts.radius, Math.hypot(240, 240), 1e-6, 'tile LOD radius');
    assert.ok(r.opts.center && typeof r.opts.center.x === 'number', 'LOD center vector');
  }
});

// 4. Material pool tests
test('createMaterialPool keys, extra, and daytime/night emissive scaling', () => {
  let timeCb = null;
  let hookCalls = 0;
  const mockCtx = {
    nightFactor: 0,
    onTimeChange(fn) {
      hookCalls++;
      timeCb = fn;
    },
  };
  const customMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffaa00, emissiveIntensity: 0 });
  customMat.userData.nightEmissive = 0.9;

  const pool = createMaterialPool(mockCtx, { customSign: customMat, customCfg: { color: 0x123456 } });
  assert.equal(hookCalls, 1);

  const expectedKeys = [
    'wall', 'floor', 'ceil', 'glass', 'metal', 'darkMetal',
    'wood', 'grass', 'paving', 'vertexSolid', 'vertexEmissive',
    'customSign', 'customCfg',
  ];
  for (const k of expectedKeys) {
    assert.ok(pool.mats[k]?.isMaterial, `material ${k} exists`);
    assert.equal(pool.mat(k), pool.mats[k]);
  }

  assert.equal(pool.mats.vertexEmissive.emissiveIntensity, 0, 'daytime vertexEmissive is 0');
  assert.equal(pool.mats.glass.emissiveIntensity, 0, 'daytime glass emissive is 0');
  assert.equal(pool.mats.customSign.emissiveIntensity, 0, 'daytime extra emissive is 0');

  timeCb({ nightFactor: 1 });
  assert.ok(pool.mats.vertexEmissive.emissiveIntensity > 0.82, 'night vertexEmissive glows');
  assert.ok(pool.mats.glass.emissiveIntensity > 0, 'night glass glows');
  approx(pool.mats.customSign.emissiveIntensity, 0.9, 1e-6, 'night customSign scales');

  timeCb({ nightFactor: 0 });
  assert.equal(pool.mats.vertexEmissive.emissiveIntensity, 0, 'returns to 0 at day');
  pool.dispose();
});

// 5. Atlas & fictional brands tests
test('FICTIONAL_BRANDS, pickBrand determinism, uvRect, buildSignAtlas', () => {
  assert.ok(FICTIONAL_BRANDS.length >= 12, 'at least 12 fictional brands');
  for (const b of FICTIONAL_BRANDS) {
    assert.ok(b.names.zh && b.names.en && b.names.ja, `brand ${b.id} has zh/en/ja`);
    assert.ok(b.name.length > 0, `brand ${b.id} resolves name`);
  }

  const r1 = mulberry32(42);
  const r2 = mulberry32(42);
  const seq1 = Array.from({ length: 10 }, () => pickBrand(r1).id);
  const seq2 = Array.from({ length: 10 }, () => pickBrand(r2).id);
  assert.deepEqual(seq1, seq2, 'pickBrand deterministic');
  assert.equal(pickBrand(mulberry32(7), 'cafe').category, 'cafe');

  const uv = uvRect(5, 4, 2, 0.002);
  assert.ok(uv.u0 >= 0 && uv.u0 < uv.u1 && uv.u1 <= 1, 'uvRect u bounds');
  assert.ok(uv.v0 >= 0 && uv.v0 < uv.v1 && uv.v1 <= 1, 'uvRect v bounds');

  const atlas = buildSignAtlas(FICTIONAL_BRANDS.slice(0, 6), { cols: 4, cellW: 256, cellH: 128 });
  assert.equal(atlas.cols, 4);
  assert.equal(atlas.rows, 2);
  assert.equal(atlas.width, 1024);
  assert.equal(atlas.height, 256);
  assert.equal(atlas.texture, null, 'pure Node atlas texture is null');
  assert.equal(atlas.cells.length, 6);
  for (let i = 0; i < atlas.cells.length; i++) {
    const c = atlas.cells[i];
    assert.equal(c.index, i);
    assert.ok(c.u0 >= 0 && c.u0 < c.u1 && c.u1 <= 1);
    assert.ok(c.v0 >= 0 && c.v0 < c.v1 && c.v1 <= 1);
    assert.ok(c.primary.length > 0);
  }
});

// 6. Prefabs & standable stair colliders tests
test('PREFABS registry, placePrefab colliders, and stairRun / escalatorRun', () => {
  const required = [
    'bench', 'streetLamp', 'bollard', 'vendingMachine', 'guardRail',
    'treeSimple', 'stairRun', 'escalatorRun', 'counter', 'shelf',
  ];
  for (const k of required) {
    assert.equal(typeof PREFABS[k], 'function', `PREFABS.${k} is function`);
  }

  const acc = new GeoAccumulator();
  const frame = createFrame({ x: 100, y: 1.5, z: -40, facing: 'east' });

  for (const k of required) {
    const prevTris = acc.triangles;
    const { colliders } = placePrefab(k, acc, frame, { x: 2, y: 0, z: 3, rot: 0.25 });
    assert.ok(acc.triangles > prevTris, `${k} emits geometry`);
    assert.ok(Array.isArray(colliders) && colliders.length > 0, `${k} emits colliders`);
    for (const c of colliders) {
      assert.ok(c.minX < c.maxX && c.minZ < c.maxZ && c.y0 < c.y1, `${k} valid AABB`);
      assert.ok(c.y0 >= 1.5 - 1e-6, `${k} collider y0 respects frame.y`);
      assert.ok(typeof c.role === 'string', `${k} collider has role`);
    }
  }

  const stairAcc = new GeoAccumulator();
  const stairFrame = createFrame({ x: 0, y: 0, z: 0, facing: 'south' });
  const stairRes = placePrefab('stairRun', stairAcc, stairFrame, {}, { steps: 12, width: 2.0, rise: 0.18, run: 0.30 });
  const stairCols = stairRes.colliders.filter((c) => c.role === 'stair');
  assert.equal(stairCols.length, 12);
  for (let i = 0; i < 12; i++) {
    approx(stairCols[i].y0, i * 0.18, 1e-6, `stair step ${i} y0`);
    approx(stairCols[i].y1, (i + 1) * 0.18, 1e-6, `stair step ${i} y1`);
    approx(stairCols[i].minZ, i * 0.30, 1e-6, `stair step ${i} minZ`);
    approx(stairCols[i].maxZ, (i + 1) * 0.30, 1e-6, `stair step ${i} maxZ`);
  }

  const escAcc = new GeoAccumulator();
  const escRes = placePrefab('escalatorRun', escAcc, stairFrame, {}, { steps: 10, width: 1.2, rise: 0.2, run: 0.32 });
  assert.equal(escRes.colliders.filter((c) => c.role === 'stair').length, 10);
  assert.equal(escRes.colliders.filter((c) => c.role === 'wall').length, 2);

  assert.throws(() => placePrefab('nonExistentPrefab', stairAcc, stairFrame), /Unknown prefab/);
});

// 7. Determinism across two full builds
test('Full deterministic build repeatability', () => {
  const buildOnce = (seed) => {
    const rng = mulberry32(seed);
    const cb = new ChunkedBuilder({ tileSize: 480 });
    const cols = [];
    for (let i = 0; i < 8; i++) {
      const brand = pickBrand(rng);
      const x = Math.round((rng() - 0.5) * 800);
      const z = Math.round((rng() - 0.5) * 800);
      const f = createFrame({ x, y: 0, z, rot: rng() * Math.PI * 2 });
      const acc = cb.tileAt(x, z);
      const { colliders } = placePrefab(i % 2 === 0 ? 'bench' : 'vendingMachine', acc, f);
      cols.push({ id: brand.id, colliders });
    }
    return { tris: cb.triangles, cols };
  };
  const a = buildOnce(2026);
  const b = buildOnce(2026);
  assert.deepEqual(a, b, 'identical seed yields identical triangles and colliders');
});

// 8. SDK.md line budget & zero Math.random in src/sdk/
test('SDK.md <= 150 lines and zero Math.random in src/sdk/', () => {
  const sdkMd = fs.readFileSync(path.join(ROOT, 'SDK.md'), 'utf8');
  const lines = sdkMd.split('\n').length - (sdkMd.endsWith('\n') ? 1 : 0);
  console.log(`    SDK.md line count: ${lines}`);
  assert.ok(lines <= 150, `SDK.md must be <= 150 lines (got ${lines})`);

  const sdkDir = path.join(ROOT, 'src', 'sdk');
  const files = fs.readdirSync(sdkDir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 5);
  for (const file of files) {
    const text = fs.readFileSync(path.join(sdkDir, file), 'utf8');
    assert.equal(text.includes('Math.random'), false, `${file} must not contain Math.random`);
  }
});

console.log(`All ${passed} SDK checks passed.`);
