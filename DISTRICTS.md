# 分区细化合约（Districts）

全城按 x、z = ±480 的主干道划成 3×3 共 9 个区，数据由 `src/plan/districts.js` 生成，挂在 `plan.districts` 上。
"细化"指给各区加上有特色的细节：街道小品、地面铺装、绿化、立面点缀、区域标识等。**每个区一个文件，一人（或一个 Agent）负责一个区**，彼此不冲突。

## 文件与归属

| 区 | 文件 | 主题 `theme` | 方向建议 |
|---|---|---|---|
| NW 绿川区 | `src/districts/nw.js` | riverHead | 河畔绿道、亲水平台、低层住宅巷弄、清虚观周边香火街 |
| NC 北辰区 | `src/districts/nc.js` | northRes | 社区商业街、菜市场、口袋公园、光明禅寺前广场 |
| NE 镜湖区 | `src/districts/ne.js` | lake | 湖滨步道、观景台、游船码头、休闲咖啡外摆 |
| MW 河西区 | `src/districts/mw.js` | westBank | 老城街巷、骑楼、早点摊、晾衣架、街角小庙 |
| MC 中央区 | `src/districts/mc.js` | cbd | 广场铺装、公共艺术、LED 灯柱、写字楼门前绿化、外卖骑手等候区 |
| ME 东城区 | `src/districts/me.js` | eastMixed | 夜市、街头餐饮外摆、共享单车点、客运站前广场 |
| SW 西林区 | `src/districts/sw.js` | southWest | 郊区独栋花园、社区运动场、西林寺前银杏道 |
| SC 南川区 | `src/districts/sc.js` | southRiver | 南岸公园、跑道、垂钓平台、桥头小广场 |
| SE 港东区 | `src/districts/se.js` | industrial | 货柜堆场、管廊、厂区围墙涂装、物流车位、紫云观 |

如果一个文件写不下，可以新建 `src/districts/<key>/` 子目录，只放该区自己的文件。

## 接口

```js
// src/districts/<key>.js
export async function refine(kit) { ... }
```

`kit`（`src/districts/kit.js`）提供以下内容：

| 成员 | 说明 |
|---|---|
| `THREE, ctx, plan` | 同 AGENTS.md |
| `d` | 本区数据：`key, name, names, theme, color, desc, rect, cx, cz, blocks[], stats` |
| `group` | 本区的根节点。所有网格都挂在这里；本区作为一个图层，按 1400 m 距离做 LOD |
| `rng()` | 本区专用的确定性随机数。**不要用 `Math.random()`** |
| `inside(x,z)` | 点是否在本区内 |
| `onCarriageway(x,z)` | 点是否在车行道上 |
| `placeable(x,z,r)` | 能否在地面放一个半径为 r 的物体。要求：在本区内、不在车道上、不在地铁或地下入口、不在空心建筑范围内、不碰到已有的碰撞体 |
| `groundUsed(x,z,r)` | 地面是否已被占用但没有碰撞体：停车场、建筑用地、球场、小停车位、车棚。铺地面或选场地前要和 `placeable()` 一起查 |
| `instanced(geo, mat, items)` | 生成一个 InstancedMesh（1 次绘制调用）。`items = [{x, y, z, ry, s}]` |
| `collider(box)` | 注册一个实心障碍（世界坐标 AABB），人物和车辆都会被它挡住 |

区内的地块和地标数据：`plan.lots.filter(l => l.districtId === d.id)`、`plan.landmarks.filter(...)`。

## 共用模型

树、灌木、花草、长椅、公园灯等用 `ctx.assets.add()`（[src/assets/README.md](src/assets/README.md)），先过 `placeable()`，用 `kit.collider()` 登记碰撞，并传 `solid: false`。它们不计入本区的绘制调用。

空地块可以直接用 `src/districts/places.js` 的 `buildBlocks(kit, types)`，现有球场、菜园、野餐绿地、老街坊绿地、果园五种场地。

## 规则

1. **只改自己区的文件。** 需要共享能力时（例如新的 kit 方法、新材质、新数据），开 `needs:api` Issue，由维护者加到 `kit.js` 或 plan 中。
2. **性能预算（每个区）：**
   - 新增绘制调用 ≤ 12：按材质合并或用 InstancedMesh，不能一个物体一个 Mesh。
   - 新增三角面 ≤ 150k。
   - `refine()` 构建时间 ≤ 150 ms，`ctx.districtReport` 会记录实际耗时。
3. **不挡路：**
   - 所有可站立或会挡路的东西都必须先通过 `placeable()`；
   - 商店门前 3 m 的通道、地铁出入口、桥墩、人行横道都要留空；
   - 放下实心物体后，用 `collider()` 注册它。
4. **夜间：** 自发光乘以 `ctx.nightFactor`（在 `ctx.onTimeChange` 里更新），白天不能泛光。
5. **文字与品牌：** 招牌和文字走 i18n（`S()`、`nameOf()`），只用虚构品牌。
6. **验收：** PR 里贴出以下内容：
   - 本区白天和夜间各 2 张截图（`scripts/shot.mjs` 自定义预设 `"x,y,z,tx,tz@hour"`）；
   - overview 和 far 两个预设的绘制调用前后对比；
   - `ctx.districtReport[key]`；
   - 一条在本区步行的 inspect 路线，证明没有新挡路。
