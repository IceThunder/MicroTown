# MicroTown Procedural SDK (`src/sdk/`)

Shared procedural building blocks for districts, hollow shells/interiors, and street props. Zero DOM/WebGL requirement for geometry, frames, atlases, and material pools.

## Imports
```js
import {
  createFrame, GeoAccumulator, ChunkedBuilder,
  createMaterialPool,
  FICTIONAL_BRANDS, pickBrand, uvRect, buildSignAtlas,
  PREFABS, placePrefab,
} from '../sdk/index.js';
```

## 1. Coordinate Frames (`geo.js`)
`createFrame(opts)` creates a unified right-handed Y-up local-to-world / world-to-local frame (`+Z` outward):
- Lot frontage: `{ x, y = 0, z, facing }` (`'south'|'north'|'east'|'west'`) or `{ x, y = 0, z, rot }`
- Road tangent: `{ x, y = 0, z, tx, tz }` (unit tangent `(tx, tz)` along local `+Z`)
- Methods:
  - `toWorld(lx, ly, lz) -> [wx, wy, wz]`
  - `toLocal(wx, wy, wz) -> [lx, ly, lz]`
  - `dirToWorld(dx, dy, dz) -> [wx, wy, wz]`
  - `aabb(x0, y0, z0, x1, y1, z1) -> { minX, maxX, minZ, maxZ, y0, y1 }`

## 2. Geometry Accumulation & Chunking (`geo.js`)
`GeoAccumulator` merges geometry per material key into growing `Float32Array` / `Uint32Array` buffers:
- `quad(matKey, v4, normal3, colorHex = 0xffffff, uv4 = null)`
- `box(matKey, x0, y0, z0, x1, y1, z1, opts)` — supports `color`, `top`, `openBottom`, `skip` (`'udnsew'`), `uv`, `uvRect`, `uvFace`, `uvOther`, `frame`
- `floor(matKey, x0, x1, z0, z1, y = 0, colorHex = 0xffffff, opts)`
- `addGeo(matKey, templateBufferGeo, pose = {}, colorHex = 0xffffff)` — caches non-indexed template arrays; `pose`: `{ x, y, z, rx, ry, rz, sx, sy, sz }`
- `flush(THREE, group, matResolver, { cast = false, receive = true, noCollide = false } = {})` -> `THREE.Mesh[]` (`matrixAutoUpdate = false`, `computeBoundingSphere()`)

`ChunkedBuilder({ tileSize = 480 })` buckets `GeoAccumulator`s into spatial tiles:
- `tileAt(wx, wz) -> GeoAccumulator`
- `flushAll(THREE, rootGroup, matResolver, { lod, far = 1400, near, cast, receive, noCollide } = {})` -> `{ tiles, meshes, triangles }` (registers each tile `Group` with `lod?.register(group, { far, near, center, radius })`)

## 3. Material Pool (`materials.js`)
`createMaterialPool(ctx, extra = {})` -> `{ mats, mat(key), setNight(n), dispose() }`:
- Standard keys: `wall`, `floor`, `ceil`, `glass`, `metal`, `darkMetal`, `wood`, `grass`, `paving`, `vertexSolid`, `vertexEmissive` (plus `extra`)
- Hooks `ctx?.onTimeChange?.(...)` once; `vertexEmissive` and `glass` are `0` in daytime (prevents bloom > `0.82`) and scale smoothly with `ctx.nightFactor`.
- Extra materials with `userData.nightEmissive` also scale automatically with `nightFactor`.

## 4. Fictional Brands & Sign Atlas (`atlas.js`)
- `FICTIONAL_BRANDS`: 16 fictional Chinese/English/Japanese brands via `N()` / `S()` (no real trademarks)
- `pickBrand(rng, category?)`: deterministic selection (`rng` from `mulberry32`)
- `uvRect(index, cols, rows, inset = 0.002) -> { u0, v0, u1, v1 }`
- `buildSignAtlas(entries, { cols = 4, cellW = 256, cellH = 128 } = {})` -> `{ cols, rows, width, height, cells, texture }` (`texture` is `THREE.CanvasTexture` with `SRGBColorSpace` in browser, `null` in Node)

## 5. Parametric Prefabs (`prefabs.js`)
`placePrefab(kind, acc, frame, pose = {}, opts = {}) -> { colliders }`:
- Outdoor: `bench`, `streetLamp`, `bollard`, `vendingMachine`, `guardRail`, `treeSimple`
- Circulation: `stairRun` (`steps`, `width`, `rise`, `run`), `escalatorRun` (side balustrades + ramp treads) — both emit `role: 'stair'` standable collider boxes
- Interior: `counter`, `shelf`
- Every solid prefab returns world-space `{ minX, maxX, minZ, maxZ, y0, y1, role }` AABBs via `frame.aabb(...)`.

## 6. Minimal Example
```js
const pool = createMaterialPool(ctx);
const chunks = new ChunkedBuilder({ tileSize: 480 });
const frame = createFrame({ x: 120, y: 0, z: -80, facing: 'south' });
const acc = chunks.tileAt(frame.x, frame.z);

acc.box('wall', -4, 0, -4, 4, 3.6, 4, { color: 0xebe6dc, openBottom: true, frame });
const { colliders } = placePrefab('stairRun', acc, frame, { x: 0, y: 0, z: 4 }, { steps: 8 });
getColliders(ctx).addSet('myLot', colliders);

chunks.flushAll(ctx.THREE, rootGroup, pool, { lod: ctx.lod, far: 1400 });
```

## Guardrails
1. **No `Math.random()`** — always pass deterministic `rng` (`mulberry32`).
2. **No per-object `Mesh`** — accumulate into `GeoAccumulator` / `ChunkedBuilder` and flush once per tile/material.
3. **Zero daytime emissive** — never set daytime emissive > `0.82` (UnrealBloom threshold).
4. **i18n & fictional brands only** — use `S()` / `pair()` / `nameOf()` from `src/core/i18n.js`.
