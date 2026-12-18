# MicroTown 空心无缝建筑（Hollow）— 合约（Round H）

目标：路边商店、轻轨站、地铁站、地下商业街，以及学校/商场/医院/图书馆等大世界建筑，改为**空心建筑**：
建筑本身是有厚度墙体、真实门洞的空盒子，室内直接存在于城市场景中，**不切换场景**。多人同时游玩时所有人在同一个世界里。
住宅精装箱庭房间（B/C 类）暂时保留独立场景。

## 1. 核心框架 `src/hollow/`（由框架 Agent 实现，其他人只调用）

```js
const H = ctx.hollow;            // createHollow(ctx) 在 pipeline 中创建
H.register({
  id: 'shop:22159',              // 唯一 id
  kind: 'shop' | 'lrtStation' | 'metroStation' | 'undergroundStreet' | 'public',
  bounds: { minX, maxX, minZ, maxZ, y0, y1 },   // 世界坐标 AABB（含地下部分，y0 可为负）
  buildShell(api),               // 启动时调用一次：外壳（墙、屋顶、门洞、外立面），长驻、合并、便宜
  buildInterior(api),            // 玩家/相机进入 streamRadius 时调用：室内陈设；离开 disposeRadius 后释放
  streamRadius: 90, disposeRadius: 130,
});
// api（传给 build 函数）：
api.group                        // THREE.Group，往里加 mesh
api.addCollider(box)             // box: { minX,maxX,minZ,maxZ,y0,y1, role:'wall'|'floor'|'stair'|'prop' }
                                 // 'floor' / 'stair' 是可站立面（顶面 y1 可走），其余阻挡
api.addHole(rect)                // { minX,maxX,minZ,maxZ }: 该矩形内地形不再作为地面（下沉广场、地下入口竖井）
api.mat(name)                    // 共享材质库（wall/floor/glass/metal/emissive...），按名字复用
```
- 外壳的碰撞体长驻；室内的碰撞体随室内一起加载/释放。
- 墙必须有厚度（≥0.2 m），门洞真实开口（宽 ≥1.6 m，商店 ≥2.4 m），门洞处不放碰撞体。
- 所有碰撞体走统一网格查询，玩家（`src/player/collision.js`）和车辆都能看到；车辆只关心与车行道相交的盒子。
- 地面高度：玩家脚下取「可站立碰撞体顶面」与「地形/道路地面」中合适者；在 hole 内忽略地形，只认可站立碰撞体（这样可以走下楼梯到地下）。
- 取代旧机制：空心建筑不使用 `openInterior.enter/exit`、`groundOverride`、`interiorOnly`、cut-away 裁剪；对应门不再弹出 E 提示（门是开着的）。

## 2. 性能预算
- 外壳：全城合并，按 480 m 分块；每块 ≤ 6 次绘制调用。
- 室内：同时最多加载 ~12 个（按距离排序），每个 ≤ 8 次绘制调用、≤ 10k 三角形。
- 构建：单个室内 ≤ 40 ms；加载分帧进行，不卡帧。

## 3. 样板（先做样板，确认后推广）
1. 商业街：南端駅旁街区 976（约 65, 1742）一排路边商店（框架 Agent 一起做）。
2. 地铁换乘站：東中央駅（480, 0）+ 下沉广场（约 450, −28）+ 地下商业街，站厅 −6 m、站台 −12 m，楼梯/扶梯连续可走。
3. 轻轨站：一个高架轻轨站，从地面楼梯/电梯上到站台（约 +9 m）。

## 4. 地下约定（不变）
地铁线路在地下，车站向下走（地面 → −6 m 站厅 → −12 m 站台）；轻轨在路面或桥上（目前全部高架）。

## 5. 全城推广（2026-12-17，第一阶段完成）
- 商店：`src/hollow/city/shops.js`，6490 个空心商店（684 排）。外壳按 480 m 分块流式加载（`def.shellStream`，350 m 内建，500 m 外释放），远处由 buildings.js 的“底层封闭体 plinth”代替；门避开轻轨桥墩（`plan.transit.piers`）。
- 轻轨站：`src/hollow/city/lrt.js`，37 个高架站（S4 除外）；6 个交叉换乘站中 L5 在交叉处抬升到 +17.5 m 上层高架（4% 坡道，`src/roads/transit/path.js`）。
- 地铁站：`src/hollow/city/metro.js`，7 个地下站（S4 为原样板）；入口竖井矩形 `metroEntranceRects(plan)`，S4 为 `HOLLOW_S4_KEEPOUT`，街道设施与桥墩避开这些矩形。
- 常驻外壳分块注册 `ctx.lod`（far 1400 m）。

## 6. 第二阶段（2026-12-17 完成）
- 公共建筑：`src/hollow/city/public.js` 通用适配器，复用 `src/interior/open/*` 的室内 builder（`buildMode.hollow`），外壳流式加载，远处由 landmarks 的 `hollowMass` 代理（`ctx.hollowProxy`）。种类与尺寸见 `src/hollow/lots.js` 的 `PUBLIC_KINDS`：火车站 3（中央站、西镇站、东镇站）、学校 59、图书馆 3、医院 2、博物馆、大学、商场 2、百货 2（2 层可走 + 4 层封闭）、社区中心 5、公园管理处 2。扶梯 = 斜坡 stair 碰撞体 + 滚动皮带贴图。
- 地下商业街：`src/hollow/city/undergroundStreets.js` + `undergroundLayout.js`，8 个站共 2803 m、846 个店铺单元、23 个出口楼梯（出口矩形并入 `metroEntranceRects`）。办公楼地下连接（basementLinks）暂未做。
- 剩余场景切换：仅住宅 B/C 箱庭房间（按计划保留）。

## 7. 第三批（2026-12-18）
- 原高架铁路已被轻轨/地铁取代：中央站（lot 717，role 'hub'）改为交通枢纽，大厅楼梯+扶梯直下 S36 地下商业街（`hubOpening(plan)` in src/hollow/lots.js）；西镇/东镇改为客运站（role 'coach'），售票厅 + 候车厅 + 8 个锯齿车位。
- 写字楼地下连接：`undergroundLinks.js` / `undergroundLobbies.js`，8 条（S9×3、S14、S28、S36×3），一楼门厅 → 楼梯/扶梯 → −6 m 电梯厅 → 通道 → 站厅/商业街。未做：小区地块、超高层、S4 lot 798/723、S24/S32（见代理报告）。
- 材质：`patchInterior()`（src/hollow/materials.js）统一室内天花板为浅灰；夜间灯带/招牌自发光下调；公共建筑临街面为真实窗洞。
- 玩家：掉到 y < −30 自动回到最后站稳的位置；脱困先在本层、视线可达范围内找空位。
