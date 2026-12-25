# 全城共用模型（`ctx.assets`）

树、灌木、花草和公共街具统一从这里取，**不要在各模块里再自己画树、长椅、路灯**。

```js
ctx.assets.add(kind, x, y, z, { ry, h | s, tint, solid });
```

| 参数 | 说明 |
|---|---|
| `kind` | `src/assets/kinds.js` 里的名字，拼错会直接抛错 |
| `y` | 物体脚下的地面高度（人行道 0.18，地块见各模块） |
| `ry` | 绕 Y 轴弧度。用模块自己的确定性随机数，禁止 `Math.random()` |
| `h` / `s` | 目标高度（米）或缩放，二选一 |
| `tint` | 只染叶子（樱花粉、银杏黄、深浅绿）；`pineA` `pineB` `palm` 和街具不受影响 |
| `pool` | 只对 `lampPark`：默认夜间在地面画一圈暖光；自己画光圈的调用方传 `false` |
| `solid` | 树和街具默认带碰撞；自己登记碰撞的调用方必须传 `false`，否则会重复 |

## 种类

- **树**：`broadA`（圆冠，行道树）、`broadB`（斜冠，公园；粉色 = 樱花）、`maple`、`birch`（分层冠；黄色 = 银杏）、`pineA`、`pineB`、`palm`
- **灌木**：`bush`、`bushFlower`、`bushSmall`
- **花草**：`flowerA` `flowerB` `flowerC` `grassTuft` `grassTall`
- **街具**：`bench` `lampPark` `lampTwin` `trashCan` `hydrant` `utilityBoxA` `utilityBoxB` `planterA` `planterB` `cafeSet` `barrier`

模型正面朝 +Z；长边沿 X（`lampTwin`、`cafeSet` 的长边沿 Z）。`lampPark` / `lampTwin` 的灯罩夜间自动发光。

## 时机

1. 在启动流程 `assets` 步骤之前的任何一步都可以 `add`（公园、建筑、街具、分区都在它之前）。之后再加不会显示。
2. `assetColliders` 步骤（signage 之后、traffic 之前）让已登记的碰撞体生效。**hollow 和 districts 在它之后**，它们用自己的 `kit.collider()` / `col()`，并传 `solid: false`。
3. 需要给车道、入口让位时用 `ctx.assets.removeIn(minX, maxX, minZ, maxZ, cls?)`，必须在 `assetColliders` 之前调用。
4. `assetColliders` 步骤会自动移走挡在临街门前 3 米内、或压在车行道上的树和街具；在它之后登记的（hollow、districts）要自己先检查。

## 怎么画的

- 近处（树 110 m、街具 170 m、灌木 80 m、花草 55 m）画真模型，每种一次绘制调用；太密时半径自动缩小（上限见 `index.js` 的 `CLASSES`）。
- 远处的树和灌木是 3 片交叉贴片，**全城一次绘制调用**，每棵 6 个三角面。
- 远处的街具和花草不画。

加新模型：改 `scripts/assets/convert.mjs`，重新生成，登记到 [CREDITS.md](CREDITS.md)。

## 车辆模型（`vehicles/`）

不走 `ctx.assets`，由 `src/traffic/vehicleModels.js` 加载、`src/traffic/traffic.js` 绘制。

- 三级精度：`_hi`（原模型约 2 万面，镜头前方 28 m 内，最高画质 16 辆，低画质最少 2 辆）、`_mid`（约 2400 面，120 m 内）、`_far`（约 250 面，和旧方块车相当）。后两级共用一张 `far.webp`。
- 贴图 alpha = 车漆遮罩：128 处乘实例颜色，255 处保持原色。
- 加一款车：在 `scripts/assets/vehicles.mjs` 的 `MODELS` 写尺寸、车轮位置和 `paint` 规则并重新生成；在 `vehicleModels.js` 的 `VEHICLE_MODELS` 写车灯位置；在 `traffic.js` 的 `K_DETAIL` 指定哪些车种使用。一个车种可以列多款，车辆轮流使用。私家车的玻璃、车灯、格栅用 `carPaint` 的轮廓划分，轮廓在正视图上量，单位是原模型坐标。车长要等于 `BASE` 里的碰撞长度。
- 原文件车头朝后的写 `turn: true`；一款车由几个源文件拼成的写 `parts`（见 `semi`）。车比旧方块车高、又有顶灯的，在 `VEHICLE_MODELS` 写 `roofY`。
- `cut` 去掉源模型的一部分（电动车 = 外卖骑手去掉箱子）。脚本每款车一个子进程，20 款约 1 分钟。
- 只停不动的车（警车、消防车、大巴、叉车，以及地标、设施、空地上的停放车）用 `parkedVehicles(ctx).add(kind, x, y, z, ry, hex)` 登记（`src/traffic/parkedVehicles.js`），自带碰撞，玩家可以直接开走。不要再自己画方块车。
- 停放的两轮车用 `parkedVehicles(ctx).addTwo('scooter' | 'bike' | 'ebike', x, y, z, ry, hex)`（没有骑手的模型）；玩家骑走时换成带骑手的 `ebike` / `cityBike`。
- 玩家可开的车列在 `src/traffic/driveCatalog.js`（尺寸、车轮、速度、镜头、声音），车身就是这里的 `_hi` 模型，由 `driveRig.js` 按车轮位置切开。
- 加载失败时自动退回方块车；`?boxcars` 强制用方块车，便于对比。
