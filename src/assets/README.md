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
