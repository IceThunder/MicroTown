# MicroTown 微町 — Agent 协同开发规则 & 技术合约

**写代码前请完整读完本文件。** 适用于在本仓库工作的所有 AI Agent（Claude Code、Codex、Copilot 等）。人类开发者同样遵守第二部分，流程以 [CONTRIBUTING.md](CONTRIBUTING.md) 为准。
相关合约：[HOLLOW.md](HOLLOW.md)（空心建筑）、[INTERIORS.md](INTERIORS.md)（室内）。

---

# 第一部分：Agent 协同规则

## A1. 任务与边界

1. **一个 Agent 一个任务。** 每个任务对应一个 GitHub Issue，Issue 里写清楚**可编辑文件清单**和**验收标准**。只改清单里的文件。
2. **只读其他文件。** 需要别人的文件改动或新接口时，不要自己改，在最终报告或 PR 正文的「Needs from others」一节写清楚：哪个文件、改什么、为什么。由人类或负责该区域的 Agent 处理。
3. **共享文件不碰**，除非任务明确授权：
   - `src/main.js`、`src/core/**`、`src/plan/**`、`src/hollow/index.js`
   - `index.html`、`package.json`
   - 本文件和其他合约文档
   需要新的 pipeline 步骤时，导出 `buildX(ctx)`，并说明应插在启动流程的哪个位置。
4. **新功能放新文件**（例如 `src/hollow/city/foo.js`、`src/traffic/bar.js`），通过一行注册接入，尽量不改别人的大文件。
5. **多个 Agent 并行时**：
   - **分配：** 由人类或主管 Agent 按目录分配文件，同一文件同一时间只分给一个 Agent。
   - **合并：** 合并前先 rebase 最新 main。冲突发生在不属于你的文件里时，停下来报告，不要猜着解决。

## A2. Git 与 PR

1. 分支命名 `agent/<area>-<issue>-<简述>`，从最新 main 拉。**不要推送 main，不要强推，不要改写别人的提交。**
2. 开 Draft PR，正文里写 `Closes #<issue>`，加上标签 `agent` 和 `area:*`。
3. 提交信息使用 Conventional Commits（`feat(traffic): ...`），并在末尾附上 Agent 署名，例如 `Co-Authored-By: <模型名> <noreply@...>`。
4. PR 正文按 `.github/pull_request_template.md` 填写，必须包含：
   - 改了什么、为什么改；
   - 改动的文件列表；
   - 验证证据：构建结果、截图路径或 artifact、遥测数据、前后对比数字；
   - **没验证的内容**，单独列出；
   - Needs from others。
5. **如实报告。** 测试失败就贴失败的输出。只验证了一部分，就说明哪部分没验证。不能声称做过实际没做的检查。

## A3. 运行与验证

1. **临时文件**只写在 `.scratch/<任务名>/` 下，这个目录已加入 gitignore。快照构建：`npx vite build --outDir .scratch/<任务名>/snap`。
2. **不要运行 `npx vite build` 却不加 `--outDir`。** 不加会覆盖别人正在用的 `dist/`。
3. `scripts/inspect.mjs` 的 `--dist` 和输出目录必须用**绝对路径**。
4. 长时间测试在前台运行。不要以"等待后台任务"结束自己的回合，否则会卡住整个流程。
5. **截图：**
   - 加 `SMALL=1 NOUI=1`，每次运行最多 2 个预设。
   - 截图后自己打开看，确认效果后再报告。
6. **可走空间的改动：**
   - 用 inspect 路线实测：进入、上下楼梯、出来，记录高度和是否卡住。
   - 新挖的地形洞要做网格扫描，结果应为 0 个悬空点。
7. **交通改动：**
   - 做长时间模拟（`debugStep` 固定步长），覆盖早晚高峰。
   - 报告路上车辆数、卡住的车、平均速度。
8. **不要编造结果。** 遇到外部阻碍（权限、缺依赖、超时）时停下来报告，不要绕过限制。

## A4. 代码规范（必须）

- **确定性。** 随机数用 `src/core/rng.js` 的 `mulberry32(seed)`，禁止使用 `Math.random()`。同样的种子必须生成同样的城市。
- **文本与地区。** 用户能看到的文字一律通过 `src/core/i18n.js` 的 `t()`、`S(zh, en, ja)`、`nameOf()` 生成，默认简体中文。通行方向读 `getRegion().drivingSide`，不能写死。
- **品牌。** 只用虚构品牌和名称，不出现真实商标。
- **依赖。** 不加新的 npm 依赖，运行时不访问外部网络。贴图默认用 CanvasTexture 程序化生成。
- **共用模型。** 树、灌木、花草、长椅、公园灯等一律用 `ctx.assets.add()`（[src/assets/README.md](src/assets/README.md)），不要自己再画一套。模型只收 CC0，来源登记在 `src/assets/CREDITS.md`。
- **性能。** 遵守 B5 的预算，不能每帧分配内存，不能一个物体一个 Mesh。

---

# 第二部分：技术合约

## B1. Run / verify
- `npm run plan:stats` – prints the plan (Node, fast).
- `npx vite build --outDir .scratch/<task>/snap` – must succeed.
- `node scripts/shot.mjs <absOutDir> <preset...>` (`SMALL=1 NOUI=1`) – headless Chromium (SwiftShader), prints build report, `renderer.info` and console errors, writes PNGs.
  - Presets: overview, cbd, river, lake, street, station, industrial, night, nightCbd, nightStreet, shopStreet, nightShop, far.
  - Custom presets: `"x,y,z,tx,tz@hour"`.
- `node scripts/views.mjs <absOutDir> "x,y,z,tx,tz[,ty][@hour]" ...` – several views from one page load; prefer it over repeated shot.mjs runs.
- `node scripts/inspect.mjs <route.json> <absOutDir> --dist <absSnapDir> --small` – first-person field inspection (steps: tp/yaw, fp, time, walk, turn, drag, wait, shot, press); fixed-step simulation through `window.__city.debugStep(dt, n)`.
- `CHROMIUM=/path/to/chrome` overrides the browser path. In CI it comes from `npx playwright-core install chromium`.

## B2. Coordinates & units
- **Axes:** 1 unit = 1 m. +X east, −Z north, +Y up.
- **World:** [−1920, 1920]² (`plan.HALF`). Ground y = 0.
- **Levels:** `plan.LEVELS` (road 0.06, sidewalk 0.18, riverWater −3, lakeWater −1.2, bridgeDeckHigh 6.5).
- **Underground:** concourse −6, metro platform −12.
- **Elevated:** LRT platform ≈ 9.95, upper LRT deck 17.5.
- **Terrain:** use `ctx.terrainHeight(x,z)`.
- **Yaw:** in inspect routes, 0 = north, 90 = east.

## B3. Module signature & ctx
```js
export function buildX(ctx) { ... }   // may be async; registered in the pipeline array in src/main.js (one entry per line)
```

**Scene and lifecycle**
- `THREE, scene, camera, renderer, controls, plan, terrainHeight, sun, hemi`.
- `addLayer(name, obj)`: add your root group through this.
- `onUpdate((dt, elapsed) => {})`: per-frame callback.
- `onTimeChange(ctx => {})`: use `ctx.nightFactor` (0 = day, 1 = night).
- `time`, `timeSpeed`, `setTime(h)`, `focusOn(x,z,dist)`, `layers`, `debugStep(dt, n)`.

**Shared systems**
- `ctx.signals` (src/core/signals.js): traffic lights.
  - `has(ix)`, `state(ix, axis)` → 'green' | 'yellow' | 'red', `timeToGreen`, `ids`, `time`.
  - `stateApproach(ix, roadIdOrRoad)` / `timeToGreenApproach`: phase by the leg a vehicle enters on (oblique legs use their dominant heading). Same cycle as `state`.
  - Uncontrolled junctions always report 'green'.
- `ctx.roadQuery` (src/plan/roadQuery.js): the only sanctioned way to ask "what road surface / carriageway / lane is here?". See B4a.
- `ctx.lod.register(obj, {far, near, center?, radius?})`: register chunked objects (~480 m tiles), never thousands of small ones.
- `ctx.buildingRegistry`: masses of generic buildings, `{lotId, use, front, shopfront, roofY, supertall, boxes[{…role}], gf?, shopRow?}`. Signage attaches to these.
- `ctx.assets` (src/assets/README.md): bundled CC0 trees, plants and street furniture. `add(kind, x, y, z, {ry, h|s, tint, solid})` before the `assets` pipeline step; `removeIn(rect)`.
- `ctx.postfx = {bloom, enabled}`: bloom threshold 0.82. Scale daytime emissive by `nightFactor`.
- `ctx.region = getRegion()` → `{lang, drivingSide}`.

**Collision and hollow buildings**
- `getColliders(ctx)` (src/core/colliders.js): the shared collider grid used by the player and vehicles.
  - Box roles: `'wall' | 'floor' | 'stair' | 'prop' | …`. `floor` / `stair` tops are walkable.
  - Calls: `addSet/removeSet(id, boxes)`, `addHole/removeHole(id, rects)`, `inHole(x,z)`.
  - Exclude a mesh from derived colliders with `mesh.userData.noCollide = true`.
- `ctx.hollow` (src/hollow/index.js, see HOLLOW.md): `register({id, kind, bounds, buildShell, buildInterior, streamRadius, disposeRadius, lotIds, stationIds, shellStream?, anchor?})`, `ownsDoor(d)`, `shellLive`, `ensureShells`.
- `ctx.hollowPlinth`, `ctx.hollowProxy`: far-away proxies that are hidden while the shells are live.

**Player, traffic and UI**
- `ctx.player`:
  - `teleport(x,z[,y,face])`, `setEnabled`, `toggleFirstPerson`, `toggleFly`, `unstick`, `position`, `getYaw/setYaw`.
  - Falling below y −30 restores the last safe position.
- `ctx.traffic`:
  - `stats()` → `{onRoad, parked, queued, stuckOver60s, flows, lots[]}`.
  - `parking`: parking sites and gateways.
  - `countNear(x,z,r)`.
- `ctx.doorIcons`, the teleport list and the city map live in src/ui (L / M hotkeys).

## B4. Plan data (`ctx.plan`, src/plan/*)
- **Roads and blocks**
  - `roads[]`: `{id, type:'arterial'|'avenue'|'street', axis, a, b, width, carriageway, lanes, sidewalk, length, isBridge, from, to}`.
  - `intersections[]`: `{id, x, z, roads, inWater, typeX, typeZ}`.
  - `bridges[]`.
  - `blocks[]`: `{id, i, j, minX..maxZ, cx, cz, w, d, zone, landmark, lots}`.
  - Zones: cbd, commercial, resHigh, resLow, industrial, civic, park, riverside, lakePark.
- **Lots and landmarks**
  - `lots[]`: `{id, blockId, minX..maxZ, x, z, w, d, use, floors, height, seed, frontage, landmarkId, residents, supertall?, facilityId?}`.
  - `landmarks[]`: `{id, type, name, names, scale, blockId, lotId, x, z, w, d, minX..maxZ, faces?, stationId?, role?}`.
  - `trainStation` landmarks carry `role`: 'hub' (中央站) or 'coach' (客运站).
- **Doors, compounds and facilities**
  - `doors[]`: `{id, type, kind:'open'|'room', lotId, x, z, facing, tier?, biz?, stationId?, floor?}`.
    - Hollow modules may move door records to the real opening at runtime.
    - `lobbyGhost` marks doors absorbed by an underground-link lobby.
  - `compounds[]`, `facilities[]` (parking_surface, parking_garage, ebike_parking, express/logistics hubs, waste, fuel, ev …).
- **Transit (`transit`)**
  - `lines[]` (LRT L1–L5 elevated, metro M1 underground).
  - `stations[]`: 41 stations, `{id, names, x, z, mode:'lrt'|'metro'|'interchange', lineIds, entrances[], lotId}`.
  - `underground.stations[]`: `{commercialStreet[], basementLinks[], sunkenPlaza}`.
  - `piers[]`.
- **Legacy and helpers**
  - `railway` is **deprecated**: there is no heavy rail any more.
  - Helpers: `distToRiver, riverSide, lakeNorm, isWater, terrainHeight, LANDMARK_USES, GENERIC_USES, PARK_ZONES`.
- **Determinism:** the plan is deterministic (`SEED`). Changes need the `plan-change` label and a `plan:stats` diff.

## B4a. 道路数据 v2 (road data v2, RFC 0001 B.6)
Contract for the river-roads rework (docs/rfc/0001-river-roads.md).
No module may re-derive road geometry from the grid (`i % 4`, `ROAD_TYPES[type]`, `CELL` loops, axis rectangles). Ask `ctx.roadQuery`.

**Road fields** (all optional for readers; defaults = a plain grid road; each road's values are authoritative, never read `ROAD_TYPES[r.type]`):
- `dir {x,z}` unit a→b. `axis` is `'x' | 'z'`, `null` for oblique chords; **never branch on axis, use `dir`**.
- `kind` `'grid'|'boulevard'|'bridge'|'ramp'|'approach'|'connector'` (default `'grid'`), `structure` `'grade'|'bridge'|'viaduct'|'ramp'` (default `'grade'`).
- `ya, yb` surface height at a / b, linear between (default `LEVELS.road`, bridges, ramps and approaches always carry their own `ya` / `yb`); optional `profile [{s,y}]`.
- `lanesF, lanesB` lanes per direction (F = a→b; default `lanes/2`), `median` width in m (default 0, part of `carriageway`), `speed` (default `ROAD_TYPES[type].speed`), `oneway` 0|1 (1 = a→b only).
- `chainId`, `interchangeId` and `profile` are present only on some roads; readers must tolerate their absence.

**Conventions:** `t` = unit a→b, `n = (-t.z, t.x)` is the RIGHT-hand normal of a→b (east heading → +Z). `lat > 0` = right of a→b, `s` = metres from a. Right/left traffic is read from `drivingSide()` (never hard-code).

**API** (`createRoadQuery(plan, {terrainHeight, drivingSide})`; Node code uses `getRoadQuery(plan)`; pure functions, 40 m buckets):
| call | meaning |
|---|---|
| `surfaceAt(x,z,yHint=Inf)` | `{type:'carriageway'\|'median'\|'sidewalk', y, roadId, s, lat, structure}` of the highest surface <= `yHint+0.6`, else `null`. Under a bridge you get the road below, on it the deck. |
| `surfacesAt(x,z)` | every layer, highest first |
| `groundY(x,z,yHint)` | terrain + road + deck level, drop-in for player/collision.js `groundY` (without ctx overrides / hollow holes); `gradeY(x,z)` = paving level ignoring bridges and terrain (undergroundLayout `lvl`) |
| `onCarriageway(x,z,m=0,yHint)` | asphalt within m (kit.js passes 0.5); `touchesCarriageway(x0,x1,z0,z1,m)` for colliders `touchesRoad` (m 0.3) |
| `clearOfCarriageway(x,z,m)`, `clearRect(x0,x1,z0,z1,m)`, `halfAlong(x,z,tx,tz)` | segment-true replacements of transit `roadInfo` clear / clearRect / half |
| `nearestRoad(x,z,{maxDist,filter})`, `roadsInRect(x0,x1,z0,z1)` | lookup (ids ascending) |
| `frame(roadId,s)` | `{x,y,z,tx,tz,nx,nz}` pose incl. profile height |
| `laneCenter(roadId,dir,lane,s)` | lane centre; `dir` +1 = a→b; lane 0 = innermost (next to median); honours `median`, `lanesF/B`, `oneway`, `drivingSide` |
| `frontage(block, side)` | `{roadId,type,width,carriageway,sidewalk}`, replaces `frontage/compound.js roadClass` |
| `approaches(ixId)` | legs `{roadId, dirIn, heading, arm, inbound}` for signal phases / junction layout |

**Segment-true:** every query answers from the real road segments. The old network, its `?roads=` / `ROADS_V2` switch and the "every grid line is road" rule were removed at RFC P7; "roadsV2" in comments and function names means today's network. `scripts/roadQueryCheck.mjs` checks the network invariants; run it after touching roadQuery or the road fields.

## B5. Performance budgets
- **Draw calls:** ≤ ~500 at the full overview / far presets (current ≈ 480). Report before/after for every visual PR.
- **Instancing and merging:** **never one Mesh per building/tree/car.** Use `InstancedMesh`, and merge by material per ~480 m tile (`mergeGeometries`).
- **Hollow buildings:**
  - Shell ≤ ~6 draw calls per tile.
  - Interior ≤ ~8–12 calls and ≤ 10k triangles.
  - Generator-paced with an 8 ms budget per frame. No frame over ~10 ms.
- **Traffic update:** ≤ ~6 ms at peak (headless reference). No per-frame allocations.
- **Static meshes:**
  - Set `matrixAutoUpdate = false`.
  - Shadows: casters for buildings, bridges and trees; receivers for ground and roads.
  - Layered surfaces must be at least 0.03 m apart (logarithmic depth buffer).

## B6. Ownership map (who renders what)
| Area | Files | Renders / owns |
|---|---|---|
| core | src/main.js, src/core/** | pipeline, ctx, colliders, lod, signals, i18n, region, rng |
| plan | src/plan/** | all city data |
| world | src/world/** | terrain, water, parks |
| assets | src/assets/**, scripts/assets/** | shared CC0 models: near instances, far impostors, their colliders |
| roads | src/roads/** | roads, bridges, LRT viaducts / stations (`transit/`), metro tunnels / x-ray view (`underground/`), plazas |
| buildings | src/buildings/**, src/signage/**, src/props/** | generic buildings + plinths, landmarks (`landmarks/`), compounds, facilities, frontage, entrances, signs, street props |
| hollow | src/hollow/** | walk-in shells / interiors: shops, LRT, metro, public buildings, underground streets, basement links |
| interior | src/interior/**, src/interaction/** | residential box rooms (E), open-interior builders reused by hollow |
| traffic | src/traffic/** | vehicles, parking, trips, routing, gateways |
| player | src/player/** | character, collision queries, camera |
| ui | src/ui/** | HUD, minimap, city map, teleport list, door icons |
| districts | src/districts/<key>.js | per-district refinement, one file per district (DISTRICTS.md); kit.js / index.js are maintainer-owned |

Pipeline order (src/main.js):
1. World: terrain, water, parks, roads, bridges, railway.
2. Buildings: buildings, compounds, landmarks, entrances, facilities, streetProps, frontage, signage.
3. Traffic and walk-in buildings: assetColliders, traffic, hollow, districts, assets.
4. UI: hud, minimap, underground, undergroundToggle.
5. Player and interiors: player, interior, interactables, openInterior, doorInteraction.
6. Navigation UI: doorIcons, teleportList, cityMap.

## B7. Art direction
- **Base:** a Japanese-planned modern city (tidy blocks, light façades, balconies, rooftop equipment, embanked green river).
- **Commercial energy:** Shanghai / Shenzhen style.
  - Colourful Chinese shop signs above every shopfront.
  - Blade signs, rooftop billboards, LED screens.
  - Tower outline lighting at night.
- **Religious sites:** Chinese Taoist (道观) and Buddhist (寺庙) temples. No Japanese shrine elements.
- **Brands:** fictional only.

## B8. Space classification (INTERIORS.md §0)
- **Public spaces are hollow walk-in buildings** (src/hollow, no scene switch). This covers public buildings and facilities, schools, stations, shops, malls, underground streets and ground-floor lobbies.
- **Private spaces are separately loaded detail rooms** (src/interior, E to enter). This covers high-floor offices, cinema auditoriums, homes, villas and hotel rooms.
- Ownership, renting and access permissions come only after multiplayer, and need an RFC first.

## B9. Out of scope
- **Story content** is not part of this project. Others may build it in forks or branches. It is not merged into main unless a shared interface is needed (RFC).
- **Vehicle driving** (roadmap) must be built together with road-maintenance and traffic-police systems so player vehicles can never gridlock the city. RFC first.
