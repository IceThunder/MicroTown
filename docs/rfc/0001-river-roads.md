# RFC：河道路网重构（滨河大道 + 桥头立交 + z=0 八车道过河桥）

> 追踪 Issue：#40 · 标签：`rfc` `plan-change` `area:plan` `area:roads` `area:traffic` …
> 作者：Opus（规划）· 执行：Sonnet（建造）/ Haiku（细调）
> 状态：草案，待负责人确认第 D 节的问题
> 测量脚本：`.scratch/roadplan/{measure,corridor,near,bridges}.mjs`（只读 `getPlan()`）

---

## 0. 需求原文（意图保持不变）

1. 拆除所有**双向单车道**过河桥。当前方案里就是 11 座 `avenue` 桥（lanes=2，每个方向 1 条车道）：
   B1、B3、B5、B7（axis x），B9、B11、B13、B15、B17、B19、B21（axis z）。没有 `street` 桥。保留 12 座 `arterial` 桥。
2. 城市中央的东西向过河通道，也就是 z=0 主干道上的 **B4**（x −720→−480，`hasRailAbove`），改成**双向 8 车道**（每个方向 4 条）。
   需要拓宽的道路按正常方式**两侧对称**拓宽，沿线地块和建筑同步平移。
3. 沿河两岸新建**滨河大道**（大致平行于河道并跟随河道弯曲），重新整理受影响的道路。
   **水面上不再有平面交叉口**（目前有 37 个 `inWater` 节点）。桥与滨河大道相交的地方改用**曲线立交**；
   单车道桥拆掉以后空间更宽裕，匝道可以用更大的半径和更缓的坡度。
4. 流程：Opus 出方案 → Sonnet 实现 → Haiku 细调。

---

## A. 现状分析

### A.1 路网（`src/plan/cityPlan.js`）

| 项 | 数值 / 位置 |
|---|---|
| 网格 | `CELL = 120`，`N_CELLS = 32`，`lines[k] = −1920 + 120k`（k=0..32），x、z 共用 |
| 道路等级 | `roadTypeForIndex(i)`：`i%4==0` 为 arterial，`i%2==0` 为 avenue，其余为 street |
| `ROAD_TYPES` | arterial：宽 32 / 车行道 22 / 4 车道 / 人行道 5 / 速度 16。avenue：22 / 14 / 2 / 4 / 12。street：12 / 7 / 2 / 2.5 / 8 |
| 路段 | 2006 段（arterial 565，avenue 493，street 948），其中桥段 44 段；全部轴对齐，一段 = 两个相邻网格节点之间 |
| 节点 | 1089 个（`ixId(i,j) = j*33 + i`，与数组下标一致），有道路的 1063 个；**`inWater` 37 个，其中 18 个有道路**（都在桥中间，2 到 4 条路） |
| 桥 | 23 座（12 arterial + 11 avenue），每座由 1 到 2 段组成，长 240 m（B16、B18 为 120 m）；`bridges[].roadIds` 列出组成路段 |
| 生成规则 | `addSeg` 中，离河道中心线不到 `halfWidth+3` 的路段：street 直接丢弃；没有真正跨河的 avenue/arterial 也丢弃（所以岸边会留下“断头”）；跨河的路段标为 `isBridge` |
| 街区 | `halfW(i)` **按整条网格线**给宽度：`block.minX = lines[i] + halfW(i)`，以此类推，所以同一条网格线的宽度全线一致 |
| 地块朝向 | `arterialSide(b)` / `avenueSide(b)` 用网格下标 `%4` / `%2` 判断临街面 |

### A.2 河道（绿川）

- `RIVER.control` 共 11 个控制点，用 Catmull-Rom 插值成 601 个点（间距约 10 m），全长 **5266 m**。
  河道从西北 (−2000, −1320) 流向东南 (2000, 1560)。
- `halfWidth = 46`（地面层水道半宽），`bankSlope = 10`。`terrainHeight` 在距中心 36 m 以内为河床 −6，36–46 m 是护岸坡。水面在 −3。
- 河道走向（与 +z 轴的夹角）：西北段约 68°，中段（z −480 到 600）只有 17°–33°，**几乎是南北向**，东南段 70°–79°，接近东西向。
- `riverSide(x,z)`：**+1 = 西岸 / 南岸**（右岸，例如 (−1500, 0)）；**−1 = 东岸 / 北岸**（左岸，CBD 一侧）。
- 河道与网格线的交点（节选）：z=0 处 x=−576；z=−480 处 x=−795；z=480 处 x=−402；x=0 处 z=942；x=480 处 z=1149；x=960 处 z=1255。

### A.3 河两岸现在有什么

- 84 个 `riverside` 街区，**里面没有任何地块**（全部是开放空间，由 `parks.js` 渲染），另有 42 个 `park` 街区。
- 从河道中心到第一个可建设街区的距离（每 100 m 采样一次，见 `corridor.mjs`）：**通常 100–180 m，最窄 64–80 m**，
  例如东岸 (−1415, 1394) 为 66 m，西岸 (−1340, −1031) 为 64 m，(−530, 120) 两岸都是 72–80 m。
- 距岸线 120 m 以内有 81 个地块：apartment 13、mixed 18、house 18、便利店 7、停车场 6、工厂/仓库 10、学校 3、1 个 transitStation、1 个 compound。
- **假设滨河大道中心线离河道中心 76 m（ROW 60–92 m）**，会压到 21 个地块（约 2450 名居民）。其中需要重点关注的有：
  - lot 1000，南西口站 S8 的 transitStation 地块（最近处 87 m）；
  - lot 1136，第 17 小学（61 m）；
  - lot 1511，compound（−415, 65），在 z=0 东岸（65 m）；
  - 便利店 183、1230；
  - 其余为 house、mixed、apartment、工厂、仓库。
- **轨道交通**
  - 轻轨跨河一共 5 处：L2 在 B12（x=−960）和 **B7**（z=720，avenue），L3 在 **B9**（x=−1680），L4 在 **B21**（x=1680），L5 在 B14（x=0）。
    **其中 3 处（B7/B9/B21）下面的道路桥会被拆掉**。
    `buildPath` 本来就会给跨河段生成独立的钢桁架跨（`P.spans`，水中不立墩），所以拆掉道路桥不影响轻轨桥本身；
    但桁架两端的“重墩”（heavy pier）必须避开新建的滨河大道车行道。重墩位置由 `pierOk` → `road.clear` 判断。
  - M1 是地下线，位于 z=0、x −240→1680，**不过河**。最西端的车站 S9 西中央在 (−240, 0)。
  - 离河 250 m 以内的车站：S8、S10、S16、S19、S30、S37，全部是高架轻轨，不在需要拓宽的范围内。

### A.4 现有桥梁

| 桥 | 等级 | 轴 | 与河交点 | 交角 | 沿路方向水面长度 | 处理 |
|---|---|---|---|---|---|---|
| B0 | arterial | x | (−1228, −960) | **34°** | 164 m | 保留，斜交，建议改线（B.4） |
| B1 | avenue | x | (−957, −720) | 51° | 119 | **拆除** |
| B2 | arterial | x | (−795, −480) | 60° | 107 | 保留 |
| B3 | avenue | x | (−672, −240) | 67° | 100 | **拆除** |
| B4 | arterial | x | (−576, 0) | 68° | 99 | **保留，改为 8 车道** |
| B5 | avenue | x | (−492, 240) | 73° | 96 | **拆除** |
| B6 | arterial | x | (−402, 480) | 63° | 103 | 保留 |
| B7 | avenue | x | (−243, 720) | 51° | 119 | **拆除**（L2 轻轨桁架保留） |
| B8 | arterial | z | (−1920, −1290) | 70° | 98 | 保留，位于世界边缘 x=−1920 |
| B9 | avenue | z | (−1680, −1201) | 68° | 99 | **拆除**（L3 桁架保留） |
| B10 | arterial | z | (−1440, −1088) | 61° | 105 | 保留 |
| B11 | avenue | z | (−1200, −941) | 55° | 113 | **拆除** |
| B12 | arterial | z | (−960, −723) | **40°** | 144 | 保留，斜交，L2 在上方 |
| B13 | avenue | z | (−240, 724) | 39° | 145 | **拆除** |
| B14 | arterial | z | (0, 942) | 57° | 109 | 保留，L5 在上方 |
| B15 | avenue | z | (240, 1063) | 68° | 99 | **拆除** |
| B16 | arterial | z | (480, 1149) | 74° | 96 | 保留（单段 120 m） |
| B17 | avenue | z | (720, 1204) | 79° | 94 | **拆除** |
| B18 | arterial | z | (960, 1255) | 76° | 95 | 保留（单段 120 m） |
| B19 | avenue | z | (1200, 1325) | 72° | 97 | **拆除** |
| B20 | arterial | z | (1440, 1402) | 73° | 96 | 保留 |
| B21 | avenue | z | (1680, 1471) | 74° | 96 | **拆除**（L4 桁架保留） |
| B22 | arterial | z | (1920, 1538) | 75° | 95 | 保留，位于世界边缘 x=+1920 |

要删除的 22 个路段：314、315、432、433、558、559、684、685、1069、1070、1196、1197、1448、1449、1575、1576、1692、1693、1813、1814、1938、1939。
桥面现状：`bridges.js` 桥面高度 = `LEVELS.bridgeDeck` 0.6，中间最多再拱起 1.4 m，两岸有桥台；arterial 桥带钢拱。

### A.5 依赖“轴对齐网格道路”的模块清单

图例：(a) 拆桥的影响；(b) z=0 拓宽的影响；(c) 曲线滨河大道、曲线匝道和高程变化的影响。
✔ = 只读 `plan` 数据，会自动跟着变；✘ = 会出错或显示错误。

| 模块 / 位置 | 现在依赖什么 | (a) | (b) | (c) |
|---|---|---|---|---|
| `plan/cityPlan.js` `halfW(i)`、`arterialSide`、`avenueSide`、`nearArterial` | 按网格线给宽度和等级 | ✔ | ✘ 宽度按整条线计算，拓宽一段会让整条 z=0 都变宽 → 需要按路段给宽度 | ✘ 街区必须能被裁切（多边形） |
| `plan/transit.js` `fastRoadInfo`、`roadAtLine(v)`、入口放置、`roadRects` | axis 矩形 + 网格下标 | ✔ | ✘ 入口位置（Option 1 范围内没有车站，但公式必须换掉） | ✘ 墩柱和入口避让看不到曲线道路 |
| `plan/facilities.js:76,145` | `nearArterial`、网格下标 | ✔ | ✔ | ✘ 设施可能放到滨河大道或立交绿地上 |
| `plan/compounds.js`（`roadClass` 参数） | 网格线等级 | ✔ | ✘ | ✘ |
| `roads/roads.js` + `roads/util.js` 路口布局（E/W/N/S 四个臂，`Wx`/`Wz`） | axis、最多 4 臂、正交 | ✘ 岸边节点度数变化，需要新的 T 口 | ✔（读 `r.width`） | ✘ 需要曲线带状路面、斜交 T 口、分流/合流鼻端标线 |
| `roads/bridges.js` | `ROAD_TYPES[br.type]`、axis、拱形剖面 | ✘ 桥数量减少 | ✘ 宽度必须读路段，不能读类型 | ✘ 桥面 +6.5、高架引桥、曲线桥面、匝道墩柱 |
| `roads/transit/path.js` `roadInfo`、`viaduct.js` `pierOk` | axis 矩形 | ✔（桁架本来就独立） | ✔ | ✘ 重墩可能落在滨河大道或匝道上 |
| `roads/transit/stations.js`、`hollow/city/lrt.js`、`hollow/samples/lrtStation.js` | 线路的 axis | ✔ | ✔ | ✔（车站离河 ≥ 169 m） |
| `roads/underground/*`、`hollow/city/metro.js`、`undergroundLayout.js:46-62,139,180`（`typeFor` + 车行道公式）、`undergroundStreets.js`、`samples/metroStation.js` `NZ0=-16.2`、`metroStationInfo.js` | 网格公式；S4 写死了 ±16.2 | ✔ | Option 1：✔（拓宽止于 x=−360，S9 在 −240）；Option 2：✘ 大面积返工 | ✔ |
| `core/colliders.js:83-85` | `typeFor` + 车行道公式（车辆是否关心某个盒子） | ✔ | ✘ | ✘ |
| `core/signals.js` | `hasSignal` 要求同时有 x 和 z 方向的路；`state(ixId, axis)` | ✘ 岸边 T 口相位 | ✔ | ✘ 斜交 T 口和匝道口没有 axis，需要按进口道（approach）给相位 |
| `player/collision.js:9-52` | `groundY` 网格公式 + `bridgeRects`（`inWater` ±17） | ✘ 拆桥后桥面矩形还在 | ✘ | ✘ 多层地面（桥下滨河大道 + 桥面 / 匝道） |
| `districts/kit.js:23-29` `onCarriageway` | 网格公式 | ✘ | ✘ | ✘ |
| `districts/mw.js:12-145`（河西区！）、`districts/mc.js:11,58,65` | 网格公式、`CELL` 循环 | ✘ 河西区的小品会放到消失的路上 | ✘ | ✘ |
| `traffic/traffic.js:297-345` | `NK = NR*4`（**每个方向最多 2 条车道**），`rY` 每条路一个常数，`rAxi`，`ixStop` 按 axis，`laneOff` = 车行道/车道数 | ✔ 图会变化 | ✘ **4+4 车道放不进车道键**，没有中央分隔带偏移 | ✘ 单行、纵坡、分流/合流、匝道限速、信号按 axis |
| `traffic/router.js` | 无向邻接表、`ROAD_TYPES[t].speed` | ✔ | ✔ | ✘ 需要有向边（单行匝道）和禁止掉头 |
| `traffic/parking.js:24-58,178-185` | `usable`（非桥、非 `inWater`），车道偏移，边界出入口按 axis | ✔ | ✘ 车道偏移 | ✘ 匝道和高架上不能有车道口；滨河大道在世界边缘的端点变成新出入口 |
| `props/streetProps.js`（26 处） | axis、`carriageway/2` 偏移、信号灯 CORNERS 按 axis、`keepGrid` | ✘ | ✔ / ✘（拐角净距） | ✘ 曲线路灯、高架路灯、匝道护栏 |
| `signage/signage.js:172-211` | `road.axis`、`!inWater` | ✔ | ✔ | ✘ |
| `buildings/entrances.js:82` | `cwRects` axis | ✔ | ✔ | ✘ |
| `buildings/frontage/shops.js:38,50`、`frontage/compound.js:12,30` | `roadClass`：网格线 `%4` / `%2` | ✔ | ✘ **z=0 拓宽后店前人行道宽度会算错** | ✘ 临滨河大道的地块 |
| `hollow/city/shops.js` 等 | 读 `lot`、`frontage` | ✔ | ✔（地块已平移） | ✔ |
| `world/terrain.js` | 护岸、滨河步道、街区铺装 | ✔ | ✔ | ✘ 步道要从桥下穿过；被裁切的街区铺装 |
| `world/parks.js:69` | 道路重叠测试用 axis | ✔ | ✔ | ✘ 河畔公园必须避开滨河大道和匝道；立交绿地 |
| `ui/minimap.js`、`ui/cityMap.js` | 用 a→b 加宽度画线，`isBridge` | ✔ | ✔ | 弦线可以接受，但桥 / 匝道需要分层绘制 |
| `interior/open/*`、`interior/rooms/variation.js`、`interaction/*`、`ui/doorIcons.js` | 本地网格或局部 axis（不是道路） | ✔ | ✔ | ✔（Phase 0 需逐一确认） |

**结论：** 至少有 9 处把道路几何的公式各自复制了一份（`typeFor` × 6、axis 矩形 × 5）。**Phase 0 的核心是把这些公式统一到一个查询 API 后面。**

---

## B. 设计

### B.1 拆除 avenue 桥以及断头路的处理

- 删除 22 个桥段，`plan.bridges` 只保留 12 座 arterial 桥。
- 桥中间的 `inWater` 节点保留 id，但 `roads = []`，标记 `dead: true`。现在已经有 26 个空节点，所以消费方本来就要能处理空节点。
- 每座被拆的 avenue 桥两岸各留一段断头，处理规则：
  - avenue **在岸侧以 T 字形接入滨河大道**，全向通行、有信号灯（avenue × 滨河大道）。
  - 如果这个 T 口离立交匝道的鼻端不到 120 m，改为**右进右出（RIRO）**：滨河大道中央分隔带不开口，并且不设信号灯。
  - 滨河大道和水边之间原来的那一小段路删除，归入河畔绿地（亲水平台 / 桥头小广场，`parks.js` 负责）。
- 本 RFC **不做**人行天桥，见 D-2。

### B.2 不再有水上节点（硬性约束）

- 过河道路 = 从一岸节点到另一岸节点的**一条连续路段**（如果是曲线，就是一串弦段，见 B.6）。
  例如 B4 原来的 495、496 两段加上中间的 `inWater` 节点 539，合并成一段。
- 新增校验，写进 `planStats`：`intersections.filter(n => n.roads.length && isWater(n.x, n.z)).length === 0`；
  分流 / 合流鼻端到河道中心的距离 ≥ 46 + 5 m。

### B.3 z=0 八车道过河桥（B4）

**断面（4+4）：**

```
 人行 5 | 路肩0.5 | 3.75×4 车道 → | 中央分隔带 3.0 | ← 3.75×4 车道 | 路肩0.5 | 人行 5
 车行道 34 m，ROW 44 m（原 arterial 车行道 22 m，ROW 32 m）→ 每侧加宽 6 m
 桥上：人行道 3.5 m + 栏杆，桥宽 43 m
```

- 每个方向：内侧 2 条是**直行车道**，外侧 2 条是**辅助车道**（集散车道），连接两岸立交的匝道。
  两岸立交之间约 200 m 是交织段，这样 8 车道不会成为“孤立的瓶颈”。
- 车道宽 3.75 m（比现有 arterial 的 5.5 m 窄，更接近真实尺度，见 D-10）。

**拓宽范围，三个方案：**

| 方案 | 范围 | 影响 | 优点 | 缺点 |
|---|---|---|---|---|
| **1（推荐）** | z=0 上 x −840 → −360：两岸立交 + 桥 + 各一段引道 | j=15 和 j=16 两排、i=9..12 的街区：489（resLow，0 个地块）、490/491/522/523（riverside）、521（学校，街区级地标）、492（commercial，3 个地块）、524（resHigh，就是 compound lot 1511）。街区靠 z=0 的一边进深 98 → 92 m | M1、S9、地下街、枢纽都不受影响；改动面小 | 8 车道到 x=−840 和 −360 处收窄为 4 车道 |
| 2 | 整条 z=0（±1920） | 64 个街区、M1 和 7 座空心地铁站（S4 写死了 ±16.2，`undergroundLayout` 也依赖这个宽度）、S36 枢纽、L1/L2/L3/L4/L5 换乘站、沿线约 6500 间空心商店的一部分 | 形成“长安街”式的城市轴线 | 地下空间要整体返工，风险非常大 |
| 3 | x −960 → −240 | 还会碰到 S18 西环站（−960, 52）和 S9 西中央（−240, 0） | 两端都落在 arterial 上 | 动到两座车站，收益很小 |

推荐 Option 1：它满足“两侧对称、正常拓宽”，代价也最小。

**拓宽怎么落地：**

- 宽度变化是**按路段整体**的（每个路段的宽度是常数），**不画渐变段**。
- 外侧 2 条辅助车道在 x=−840 和 x=−360 两个路口变成转弯专用车道（左转 / 右转），在路口内消化掉。
- 街区计算从 `halfW(line)` 改为“取围合该街区的**实际路段**的半宽”。这样整个下游会自动同步：地块、门、空心商店、`buildingRegistry`。

### B.4 滨河大道

**等级：** 新增 `ROAD_TYPES.boulevard`：

```js
{ width: 32, carriageway: 22, lanes: 4, median: 3, sidewalk: 5, speed: 14 }
```

双向 4 车道（2+2），车道宽 (22−3)/4 = 4.75 m。注意 `median` 是新字段。

**线形：**

- 两岸各一条，从世界边缘到世界边缘，每条长约 5.0–5.3 km。
- 中心线 = 河道中心线向外偏移 **d = 76 m**：水道半宽 46 + 护岸绿道 14 + 半个 ROW 16。
  偏移后用最小转弯半径 **R ≥ 250 m** 做平滑（对 `riverPoints` 做法向偏移，然后再做一次 Catmull-Rom）。
- 遇到需要保护的地块时，偏移可以在 **64–90 m** 范围内局部调整（绿道最窄 2 m）。调整段每侧加 ≥ 120 m 的缓和，坡率 ≤ 1:20。
  需要保护的地块：地标地块、compound、transitStation，即 lot 1000、1136、1511（见 D-3）。
- 普通地块被 ROW 压到时，按“**裁切规则**”处理：
  - 地块矩形与 ROW 加 2 m 后退线相交的，先尝试沿临街方向缩短；
  - 缩短后面宽 < 60%，或者进深 < 原来的 70%，就删除。
  - 预计删除或缩短 15–21 个地块，涉及约 1.8–2.5k 居民（P1 脚本要给出实际数字）。

**和网格怎么接（在陆地上，可以有平面交叉）：** 设 θ 为网格道路与滨河大道的交角。

| θ | 处理 |
|---|---|
| ≥ 60° | 在陆地上做 T 口；网格道路伸到滨河大道和水之间的那一段删除。arterial 或 avenue 接入的 T 口设信号灯；street 接入的 T 口在滨河大道上让行（不设信号） |
| 35°–60° | 网格道路最后约 40–60 m 改成曲线（1 到 2 段弦，R ≥ 60 m），以 ≥ 70° 接入 |
| < 35° | 在前一个网格节点截断，这一段由滨河大道替代。例如东岸 x=−480 那条 arterial，在 z∈[−120, 120] 一带几乎贴着滨河大道 |
| 相邻接入口沿滨河大道间距 < 60 m | 保留等级高的那条，另一条截断 |

- 测量：76 m 偏移线一共穿过 **36 个非桥网格路段**，也就是两岸合计约 36 个候选 T 口，再加上 22 个被拆桥留下的断头。
- 滨河大道在世界边缘的 4 个端点，成为 `parking.js` 里的新出入口（gateway）。

**街区重新切分：**

- `blocks[]` 增加可选字段 `poly: [{x,z}]`（滨河大道 ROW 加后退线之后剩下的多边形）。`minX..maxZ` 保留为外包矩形。
- 街区被裁掉超过 60% 的，归入 `riverside`。
- 被立交匝道占用的，归入新分区 `interchange`。`PARK_ZONES` 只追加，`parks.js` 把它渲染成草地加乔木。
- 地块仍然是**矩形**，只放在 `poly` 内部。这样所有地块消费方都不用改。

**滨河绿道：** 位于滨河大道和护岸之间（14 m）。在桥下穿过，桥下净空 ≥ 3 m；河侧平行匝道占用的地方，绿道改走匝道下方或护岸平台。

### B.5 立交（12 座保留桥 → 22 座半立交 + 2 座边缘喇叭）

**统一竖向：**

- 主桥桥面在滨河大道上方处为 **+6.5**。结构厚 1.2 m，净空 = 6.5 − 1.2 − 0.06 ≈ **5.2 m ≥ 4.5**；
  水面以上净空 9.5 m。
- 引桥纵坡 ≤ 4.5%：+6.5 降到 0.06，水平长度约 143 m（从滨河大道陆侧边缘算起）。
- 引桥经过的第一条平行网格街道：如果该处桥面 ≥ +6.0，街道从桥下穿过（不连通）；否则这条街截断成两个 T 口。
  每个立交都会在 P1 报告里列出来。
- `LEVELS` 新增 `bridgeDeckHigh: 6.5`（只追加）。`bridgeDeck: 0.6` 保留给不跨滨河大道的旧桥面代码，过渡期使用。

**Type A：陆侧双环 + 河侧平行匝道（标准型，6 条匝道）**

局部坐标：u = 桥向陆地方向，v = 滨河大道方向，并定义 v = 行驶方向 +u 的右侧（右侧通行）。
左侧通行时 v 取镜像，见 D-8。

| 匝道 | 象限 | 服务的转向 | 几何 |
|---|---|---|---|
| R1 河侧斜接 | (u<0, v>0) | 过河进来 → 滨河大道 +v（河侧车行道） | 平行于滨河大道，位于绿道带内，宽 6.5 m；R ≥ 120 m，纵坡 ≤ 4.5%，长约 150 m |
| R2 河侧斜接 | (u<0, v<0) | 滨河大道 +v → 上桥过河 | 同上 |
| L1 陆侧环道 | (u>0, v>0) | 过河进来 → 滨河大道 −v（左转） | 270° 环，内缘 **R = 50 m**（30 km/h），长约 236 m，纵坡约 2.7%（很缓） |
| L2 陆侧环道 | (u>0, v<0) | 滨河大道 −v → 上桥过河（左转） | 同上 |
| D1 陆侧斜接 | (u>0, v<0) | 陆侧主干道（−u）→ 滨河大道 −v | R ≥ 90 m，纵坡 ≤ 4.5% |
| D2 陆侧斜接 | (u>0, v>0) | 滨河大道 −v → 陆侧主干道（+u） | 同上 |

- **所有过河的转向都是自由流**，不设信号灯。
- 只有“陆侧主干道 ↔ 滨河大道河侧车行道（+v）”这两个转向没有匝道，由附近的平面 T 口经网格绕行。
  路由器会自动处理。
- 合流加速段 60 m，分流减速段 50 m。鼻端只能在陆地上（B.2）。
- 匝道 1 条车道，车道宽 5.0 m，两侧路肩合计 1.5 m。B4 的匝道用 2 条车道，接 B.3 的辅助车道。
- 占地：每个陆侧象限约 115 m × 115 m，基本是一个街区。具体占掉哪些街区由 P1 脚本统计，粗估 15–25 个可建设街区。

**Type B：陆侧菱形（紧凑型）**

- 用在陆侧象限放不下 115 m 方形，或者会压到受保护地块的地方。
- 4 条匝道平行于滨河大道，在滨河大道上形成 2 个**陆地上**的信号 T 口，河侧匝道仍然是平行匝道。
- 占地约 60 m × 200 m。

**Type C：世界边缘喇叭形（B8、B22）**

- 桥在世界边缘线上（x=±1920），只有城内一侧可以用。
- 滨河大道以一个环道加一条斜接匝道并入边缘主干道，组成三岔的喇叭形立交。

**Type A′：斜交桥改线（B0 34°、B12 40°）**

- 推荐把桥改成曲线桥：两侧引道做 S 形，R ≥ 350 m，使主桥以 ≥ 60° 跨河和跨滨河大道，之后按 Type A 或 B 处理。
- B12 上方有 L2 轻轨。轻轨线不动，道路桥改线后要和轻轨墩柱保持 ≥ 3 m 净距。

**每座桥的初始选型**（P1 用脚本复核，冲突自动降级为 B）：

| 桥 | 西岸 / 南岸 | 东岸 / 北岸 | 备注 |
|---|---|---|---|
| B0 | A′ | A′ | 斜交改线 |
| B2 | A | A | |
| B4 | A（2 车道匝道） | **B（南象限）**，A（北象限） | 东岸南象限是 compound 1511（D-3），西岸南象限靠近学校 521 |
| B6 | A | A | |
| B8 | C | C | 边缘 |
| B10 | A | A | |
| B12 | A′ | A′ | L2 在上方 |
| B14 | A | B | 东岸有第 17 小学（lot 1136），L5 在上方 |
| B16、B18、B20 | A | A | 东南工业区，地块便宜 |
| B22 | C | C | 边缘 |

**示意图：Type A，一侧河岸（右侧通行）**

```
                陆侧 (u>0)            ↑ 主干道（平地，0.06）
          D1  ╲     │ │ │ │     ╱ D2       引桥 4.5% ↓ 到 +6.5
     ╭──────╮  ╲    │ │ │ │    ╱  ╭──────╮
     │  L2  │   ╲   │ │ │ │   ╱   │  L1  │   ← 270° 环，R=50，坡约 2.7%
     ╰───┬──╯    ╲  │ │ │ │  ╱    ╰──┬───╯
 ════════╧════════╧═╪═╪═╪═╪═╧════════╧═══════  滨河大道 −v 车行道（陆侧）
 ───────────────── 分隔带 ── 桥下穿过（净空 5.2 m） ──
 ════════╤═════════╪═╪═╪═╪═════════╤════════  滨河大道 +v 车行道（河侧）
     R2 ╱          │ │ │ │          ╲ R1      ← 平行匝道，在绿道带内
 ~~~~~~~~~~~~~~~~~~│ │ │ │~~~~~~~~~~~~~~~~~~  护岸 / 绿道
 ≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈│ │ │ │≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈  绿川（水面 −3）
                   主桥 +6.5（水面上方无节点）
```

**示意图：河道、滨河大道和 z=0 八车道桥（俯视，北在上）**

```
 x:  -840        -720      -651  -576  -500 -480     -360
       │           │         ┊ ≈≈≈┊≈≈≈ ┊   │          │
 z=0 ══╪═══4车道═══╪═[A 西]══╪≡≡≡8车道桥≡≡╪[A/B 东]══4车道══╪══ → CBD
       │  (x−840 起 8 车道，  ┊ ≈≈≈┊≈≈≈ ┊   (到 x−360 止，外侧 2 条
       │   外侧 2 条变转弯道) 西滨河大道  东滨河大道  变转弯道)
       │                  （偏移 76 m，跟随河道约 22° 斜向）
```

### B.6 数据模型（向后兼容）

**原则：**

- 所有新字段都是**可选**的，缺省值等于旧的语义。
- 网格道路的输出与现在**逐字节一致**（Phase 0 的验收标准）。
- 曲线道路 = 一串**直线弦段**，由度数为 2 的“形状节点”连接。这样 traffic 引擎现有的“直行段 + 节点处 Bezier 转弯”模型可以直接复用。
- 弦长 25–40 m，满足 `L ≥ 2·TURN_R + 5`。R=250 m、弦长 35 m 时，每个节点偏转 8°，Bezier 拟合很平顺。

**`roads[i]`（新增字段）：**

```js
{
  axis: 'x' | 'z' | null,          // null = 斜向；旧代码只识别 'x' / 'z'，Phase 0 之后全部改走查询 API
  dir: { x, z },                   // a→b 单位向量（新增，所有道路都有）
  kind: 'grid' | 'boulevard' | 'bridge' | 'ramp' | 'approach' | 'connector', // 默认 'grid'
  chainId: null | number,          // 同一条曲线的弦段共享 id，渲染时连成一条连续带状路面
  ya: 0.06, yb: 0.06,              // 两端路面高度，段内线性插值（默认 LEVELS.road；旧桥按 bridges.js 的剖面）
  profile: null | [{ s, y }],      // 可选：更细的纵断面（主桥）
  oneway: 0 | 1,                   // 1 = 只允许 a→b（匝道）；0 = 双向
  lanesF: lanes / 2, lanesB: lanes / 2, // 每个方向的车道数（B4 为 4/4，匝道为 1/0 或 2/0）
  median: 0,                       // 中央分隔带宽度（m）
  speed: ROAD_TYPES[type].speed,   // 匝道 9（30 km/h），环道 8
  structure: 'grade' | 'bridge' | 'viaduct' | 'ramp', // 渲染和碰撞用
  interchangeId: null | number,
  // 现有字段保留：type, a, b, from, to, width, carriageway, lanes, sidewalk, length, isBridge, hasRailAbove
}
```

- 每个路段的 `width`、`carriageway`、`sidewalk` **从此是权威值**。消费方不允许再查 `ROAD_TYPES[r.type]`。
- `type` 继续作为“等级”使用：滨河大道为 `'boulevard'`，匝道为 `'ramp'`，都是新增类型，`ROAD_TYPES` 只追加。

**`intersections[i]`（新增字段）：**

```js
{ kind: 'grid' | 'shape' | 'merge' | 'diverge' | 'tee' | 'dead', y, signal: bool | undefined }
```

- 网格节点保留 `ixId(i,j)`，id 不变。新节点从 1089 开始追加，`i` / `j` 为 null。
- `inWater` 保留，但满足 B.2 之后，有道路的节点上它总是 false。

**新增顶层数据：**

- `plan.interchanges[]`：`{ id, bridgeId, bank: +1 | -1, type: 'A' | 'A2' | 'B' | 'C', rampRoadIds, footprint: poly, report }`。
- `plan.boulevards[]`：`{ id, bank, chainIds, offsetProfile }`。

**查询 API：`src/plan/roadQuery.js`**

- 纯函数，Node 可用（`plan/transit.js` 也要用）。
- 用 40 m 分桶，每个弦段存为一个 OBB。
- 由 `plan.roadQuery = createRoadQuery(plan)` 生成（惰性），`main.js` 挂到 `ctx.roadQuery`（合约 PR）。

```js
surfaceAt(x, z, yHint = +Inf)  → { type: 'carriageway'|'sidewalk'|'median'|null, y, roadId, s, lat, structure }
                                  // 取 ≤ yHint+0.6 的最高路面（玩家在桥下就拿到滨河大道，在桥上就拿到桥面）
surfacesAt(x, z)               → 上述结果的数组（多层）
onCarriageway(x, z, m = 0, yHint)                 // 代替 kit.onCarriageway、colliders 公式
clearOfCarriageway(x, z, m), clearRect(x0, x1, z0, z1, m)   // 代替 transit roadInfo.clear / clearRect
halfAlong(x, z, tx, tz)                           // 代替 roadInfo.half
nearestRoad(x, z, { maxDist, filter }) → { roadId, s, lat, dist }
frame(roadId, s) → { x, y, z, tx, tz, nx, nz }    // 弦段上的位姿 + 纵断面高度
laneCenter(roadId, dir, lane, s) → { x, y, z }    // 考虑 median 和 lanesF / lanesB
frontage(block, side) → { roadId, type, width, carriageway, sidewalk } // 代替 roadClass(plan, b, side)
roadsInRect(x0, x1, z0, z1) → roadId[]
approaches(ixId) → [{ roadId, dirIn, heading:{x,z} }]   // 信号相位、路口布局用
```

**旧公式的兼容：**

- 网格道路上的 `surfaceAt` 必须和 `collision.js` 的 `groundY` 公式、`kit.onCarriageway` 结果完全相同。
- Phase 0 用一个对比脚本，随机抽 20 万个点比较，要求差异为 0。

### B.7 交通

**`traffic.js`：**

- 车道键改为 `laneBase[r] + dirOff + lane`（前缀和），删除 `NK = NR*4`。总键数 Σ(lanesF + lanesB)。
- `laneOff` 加上 `median/2`，车道宽 = `(carriageway − median) / lanes`。
- `rY` 改为 `ya + (yb − ya)·s/L`。转弯的 `tY0` / `tY1` 已经存在，可以直接用。
- 单行道路：`pickNext`、`spawn`、`placeOnRoad` 只能取允许的方向，并且在单行道路上禁止掉头（现在的“死路掉头”只对双向路生效）。
- 合流节点：匝道汇入时让主线（沿用现有冲突模型的“直行优先”规则，再加上 `merge` 节点里匝道的优先级降为最低）。
- 分流节点：普通的选路。
- `ixStop`（停车线距离）改成按进口道计算：`approaches()` 加上交叉道路的半宽。
- `rAxi` 只用于信号，改为按进口道取相位（见下面 signals 部分）。

**`router.js`：**

- 改为有向邻接表 `adjOut[node] = [{ rid, to }]`，`oneway` 只加一个方向。
- 速度取 `r.speed`。
- 合流和分流节点不算“转弯”。可选：禁止某些转向的表 `plan.turnBans`（比如 RIRO T 口不能左转）。

**`signals.js`（core，合约 PR）：**

- 新增 `stateApproach(ixId, roadId)`。旧的 `state(ixId, axis)` 保留：网格节点继续按 axis 判断，新节点按进口道的方向向量投影到 x/z 判断。
- T 口用 2 相位（主路直行 / 支路进出）。`merge` 和 `diverge` 节点没有信号。
- `hasSignal` 按 `plan.intersections[i].signal` 判断；没有这个字段时退回旧规则。

**`parking.js`：**

- `usable` 排除 `kind ∈ {ramp, approach, bridge}`、`structure !== 'grade'` 的路段，以及离分流 / 合流鼻端 80 m 以内的路段。
- 滨河大道陆侧可以有车道口，河侧不行。
- 滨河大道在世界边缘的 4 个端点作为新出入口。

**验收：** 浸泡测试 2 个游戏日，`ctx.traffic.stats()` 中卡住车辆不增长，B4 和各匝道没有永久排队，平均速度比改动前下降不超过 10%。

### B.8 轨道交通

- L2@B7、L3@B9、L4@B21：保留轻轨跨河桁架（`P.spans`）。下面的道路桥拆掉以后，轻轨桥就成了独立的跨河桥，看上去更干净。
- 桁架端墩 `pierOk` 改用 `roadQuery.clearOfCarriageway`，这样会自动避开滨河大道和匝道。
  如果 8 个样本内找不到位置，就延长桁架。现在 `sL` / `sR` 各外扩 3 个样本，可以加大到 6 个以跨过滨河大道。
- 轻轨高架在 9 m，与 +6.5 的道路桥或匝道有交叉时，要求竖向净距 ≥ 1.4 m。
  重点检查 B12、B14 两座立交。不满足时，轻轨局部抬到上层 `H_UP` 17.5（已有机制）。
- 车站全部离河 ≥ 169 m，不需要移动。`plan.transit.piers` 会重新生成，空心商店会读到新的结果。
- M1 不受影响（Option 1）。

### B.9 确定性和 id 变化

- 新几何全部由河道控制点和固定参数推导，**不消耗 `rng`**。
  这里有一个陷阱：`generatePlan` 里 `rng()` 的调用顺序会影响后面的结果（civic 地块 `seed` 用的是 `rng()`）。
  **新步骤不能在已有的 `rng()` 调用之间插入调用。**
- **id 会变：**
  - road id：拆段 + 新增，数组压缩，没有墓碑；
  - lot id：地块删除后压缩；
  - door id；
  - 空心 id（`shop:<lotId>`）；
  - `plan.transit.piers`。
- 节点 id 保持稳定，被拆的节点留作空节点。
- 目前没有存档，`localStorage` 里只有 `mt.lang` / `mt.drive`，所以没有迁移成本。为了将来的多人联机，在 HOLLOW.md / AGENTS.md 里注明：“lot / door / road id 不稳定，跨版本不能持久化”。
- 预计 `plan:stats` 变化（P1 PR 需要贴出实际值）：

  | 项 | 现在 | 预计 |
  |---|---|---|
  | bridges | 23 | 12 |
  | 有道路的 inWater 节点 | 18 | 0 |
  | 路段数 | 2006 | 约 2400–2550（滨河大道约 300 段弦，匝道约 150–250 段） |
  | roadsKm | 240.7 | 约 255–262 |
  | lots | 1523 | 约 1480–1505 |
  | population | 158425 | 约 153–157k（必须仍在 150–165k 窗口内） |

---

## C. 分阶段实施

**通用规则：**

- 一个 PR 只动一个区域（CONTRIBUTING §3）。
- 新几何放在开关后面：`plan` 选项 `roadsV2`。Node 下用 `ROADS_V2=1 npm run plan:stats`，浏览器用 `?roads=v2`。
  默认关闭，直到 P7 才打开，这样 main 一直可以运行。（P7 已完成：新路网是唯一的路网，开关已删除。）
- 每个阶段都要 `npx vite build`，`SMALL=1` 截图最多 2 个预设。

| 阶段 | 目标 | 文件 | 执行者 | 依赖 | 验收 | 并行 |
|---|---|---|---|---|---|---|
| **P0a 合约** | 新增 `src/plan/roadQuery.js` 和 B.6 的可选字段（缺省值 = 旧语义）；`ctx.roadQuery`；`signals.stateApproach`；AGENTS.md 增加“道路数据 v2”一节；对比脚本（单独的 tooling PR） | `src/plan/roadQuery.js`、`cityPlan.js`（只补 `dir`、`kind`、`ya/yb`、`lanesF/B`、`median`、`speed` 的缺省值）、`src/main.js`、`src/core/signals.js`、`AGENTS.md`、`scripts/roadQueryCheck.mjs` | Sonnet（维护者审） | — | `plan:stats` 与改动前**完全相同**；对比脚本 20 万点差异 0；构建通过 | 必须先合并 |
| **P0b 消费方切换**（5 个 PR） | 把各处的网格公式换成 API 调用，**画面零变化** | ① `player/collision.js`、`core/colliders.js`、`districts/kit.js`、`districts/mw.js`、`districts/mc.js`<br>② `traffic/*`（车道键前缀和、`r.speed`、`laneOff` 带 median、`rY` 线性、有向路由，此时没有单行路）<br>③ `roads/roads.js`、`roads/util.js`、`roads/bridges.js`（读 `r.*`，不再读 `ROAD_TYPES`）、`roads/transit/path.js`、`viaduct.js`<br>④ `props/streetProps.js`、`signage/signage.js`、`buildings/entrances.js`、`buildings/frontage/*`<br>⑤ `hollow/city/undergroundLayout.js`、`plan/transit.js`、`plan/facilities.js`、`plan/compounds.js`、`ui/*` | Sonnet × 5 | P0a | `overview` / `far` 截图像素差约为 0，绘制调用和三角面相同；交通浸泡统计与基线误差 ±3%；`inspect.mjs` 跑 3 条路线（桥上、z=0、MW）高度一致 | 5 个 worktree 并行；⑤ 里的 plan 文件由维护者合并 |
| **P1 规划数据** | `roadsV2`：拆 avenue 桥、合并过河段、生成滨河大道（偏移 + 平滑 + 弦化）、网格接入规则、街区 `poly` 裁切、地块裁切、立交生成器（A / A′ / B / C，带冲突自动降级）、B4 八车道、按路段计算街区宽度、`interchanges` / `boulevards` / 报告 | 新文件 `src/plan/riverRoads.js`、`src/plan/interchanges.js`、`src/plan/roadChain.js`；`cityPlan.js` 只加几行钩子 | Sonnet（维护者审） | P0a | `ROADS_V2=1 plan:stats`：bridges 12；有道路的 inWater 0；鼻端都在陆上；人口在 150–165k；输出每座立交的报告（类型、占用街区、截断的街道、被删地块）；开关关闭时与基线完全相同 | 可以和 P0b 并行 |
| **P2 渲染：道路** | 弦链连成连续带状路面（`chainId`）、标线（含中央分隔带、合流 / 分流鼻端、车道减少）、斜交 T 口路面拼接 | 新文件 `src/roads/ribbon.js`、`src/roads/junctions.js`；`roads.js` 加注册 | Sonnet | P0b③、P1 | `roadsV2` 下 `river`、`overview`、`far` 截图，加一个自定义 B4 预设；绘制调用增加 ≤ 20；没有 z-fighting | 和 P3、P4 并行 |
| **P2b 渲染：桥和匝道** | +6.5 主桥（含 B4 的 43 m 宽桥面）、高架引桥、匝道桥（曲线、纵坡）、墩柱（不落在任何车行道上）、护栏、桥下绿道 | 新文件 `src/roads/viaducts.js`；`bridges.js` 只保留拱和栏杆样式 | Sonnet | P1 | 截图；墩柱碰撞体注册到 colliders；三角面增加 ≤ 150k | 和 P2 并行（文件不同） |
| **P2c 地形和公园** | 被裁切街区的铺装、`interchange` 分区的绿地、河畔绿道避开道路并从桥下穿过、断头路变成亲水平台 | `world/terrain.js`、`world/parks.js` | Sonnet | P1 | 截图 `river` / `lake` | 并行 |
| **P3 交通** | 单行、坡度高度、合流 / 分流、按进口道的信号、出入口、停车可用性 | `traffic/*`、`core/signals.js`（合约，已在 P0a 加了接口） | Sonnet | P0b②、P1 | 2 个游戏日浸泡：卡住车辆不增长；B4 每个方向 4 条车道都有车用；每条匝道都有车走；没有车逆行（加断言计数器） | 并行 |
| **P4 碰撞和人物** | 多层地面（`surfaceAt` 带 `yHint`）、桥面和匝道的碰撞、桥下净空 | `player/collision.js`、`core/colliders.js` | Sonnet | P0b①、P1 | `inspect.mjs`：从滨河大道走到桥下，再上桥，再走匝道，高度连续、不卡住、不穿模 | 并行 |
| **P5 附属物** | 路灯 / 信号灯 / 护栏 / 行道树沿曲线布置，匝道标志（中文 i18n、虚构地名），LED 屏的选点，轻轨墩柱复核，空心商店门避开新墩柱，地图分层绘制桥和匝道 | `props/*`、`signage/*`、`roads/transit/*`、`hollow/city/shops.js`、`ui/minimap.js`、`ui/cityMap.js` | Sonnet × 2–3 | P2 | 截图 `nightStreet`、`river` 夜景；行车方向按地区设置 | 并行 |
| **P6 细调** | 标线间距、匝道纵坡平滑、照明的夜间系数、立交绿化、绿道小品、河西区（`districts/mw.js`）在新路网上的细化 | 对应文件 | Haiku × N | P2–P5 | 每项一组前后对比截图；性能在预算内（总绘制调用 < 400） | 按文件并行 |
| **P7 开关切换** | `roadsV2` 默认打开，删除旧分支和旧的 `bridgeDeck` 用法；更新 README、HOLLOW.md、AGENTS.md | `cityPlan.js`、文档 | 维护者 | 全部 | CI 全绿；`plan:stats` 前后对比；`overview` / `far` 截图的绘制调用和三角面数据 | — |

**冲突规避：**

- P0b 的 5 个 PR 各在自己的区域内。
- P1 只新建 plan 文件，在 `cityPlan.js` 里加钩子。
- P2 / P2b / P2c / P3 / P4 改的文件互不重叠，可以开 5 个 worktree 并行。
- 唯一的共享文件是 `core/signals.js` 和 `main.js`，在 P0a 一次性改完。

---

## 决议（负责人，2026-12-18）

| 编号 | 问题 | 决定 |
|---|---|---|
| D1 | B4 八车道的拓宽范围 | **只拓宽大桥和两岸引道**（x −840 → −360，两端渐变）；地铁 M1、各站和地下街不动 |
| D2 | 拆除的 avenue 桥原位是否保留步行桥 | **不保留**，全部拆除 |
| D4 | 滨河大道规模 | **双向 6 车道（3+3）**，带中央分隔带，约 40 m 宽，**不是**推荐的 2+2。B.4 中的宽度、偏移和地块裁切都要按 40 m 重新计算；P1 的报告必须给出新的人口和受影响地块数（仍要求 150–165k） |
| 其余（D3、D5–D11） | — | **全部按推荐执行**：局部绕行保护 S8 车站、学校、小区；桥面 +6.5 m；世界边缘两座桥做喇叭形立交；B0 / B12 改为 S 形弯桥；B4 车道 3.75 m；只在主干道和大道与滨河大道的交口设信号灯；左侧通行时匝道镜像 |

另外：交通里车道键 `NK = NR*4` 限制每个方向最多 2 条车道，B4 的 4+4 和滨河大道的 3+3 都要求在 P0b② 里改成前缀和车道键（RFC B.7 已经写了）。

## D. 需要负责人决定的问题（附推荐）

1. **8 车道的拓宽范围。** 推荐 Option 1（x −840 → −360），不动 M1 和地下空间。如果想要整条“城市轴线”，选 Option 2，但要多出一整轮地下空间返工。
2. **原 avenue 桥的位置是否保留人行桥 / 非机动车桥？** 需求是拆除车行桥。推荐在 B3、B5、B15 三处保留轻量人行桥，因为这几处步行跨河最多；或者完全不保留（本 RFC 默认不保留）。
3. **滨河大道压到的地块。** 推荐：地标地块（S8 的 lot 1000、第 17 小学 1136）和 compound 1511 通过局部调整线形来保护（必要时 B4 东岸南象限用 Type B）；普通地块接受删除或缩短（约 2k 居民），人口仍在窗口内。是否同意？
4. **滨河大道等级。** 推荐 2+2 加中央分隔带（ROW 32）。3+3 的话 ROW 要 40，压到的地块大约翻倍。
5. **“半立交”是否可以接受？** Type A 下，所有过河转向都是自由流；只有“陆侧主干道 ↔ 河侧车行道”要经网格绕行。推荐接受，因为可以省掉河侧象限的环道（河侧没有空间）。
6. **世界边缘的 B8、B22。** 推荐 Type C 喇叭形，滨河大道的端点作为新的出入城口。另一个选择是这两座桥不做立交、直接取消，但这会减少出入城的通道。
7. **斜交桥 B0、B12。** 推荐改成 S 形曲线桥（R ≥ 350），以 ≥ 60° 跨河。另一个选择是保留斜交直桥，但匝道会变得很别扭。
8. **匝道拓扑取决于通行方向。** 推荐 `generatePlan` 读取 `getRegion().drivingSide`，左侧通行时把 v 轴镜像。代价是 `?drive=left` 下的路网（以及 road id）和默认不同，`planStats` 两种都要打印。另一个选择是只为右侧通行设计，左侧通行时接受“左出口”。
9. **主桥 +6.5 会改变河景。** 桥变高，岸线会多出引桥。推荐接受，这是立交必需的净空。也可以降到 +5.5，但净空只剩 4.2 m，公交车不够。
10. **车道宽度。** B4 推荐 3.75 m，现有 arterial 是 5.5 m，视觉上会有落差。是否要把其他道路一起统一成真实尺度，另开 RFC 讨论。
11. **滨河大道上的信号灯。** 推荐只在 arterial / avenue 接入的 T 口设信号，street 接入的 T 口让行；这样一共约 20–25 组新信号灯。

---

## E. 附：立交竖向剖面（沿主桥中心线，Type A）

```
 y(m)
 6.5 ┤            ┌──────────── 主桥 ────────────┐
     │           ╱┊ 滨河大道        滨河大道 ┊╲
 3.0 ┤   4.5% ╱  ┊ （净空5.2）   ≈≈≈水面−3≈≈≈ ┊  ╲ 4.5%
 0.06┼──────╱────┴─────────────────────────────┴────╲──────
     └── 约143 m ──┘←─ 绿道 14 ─┘←─ 水面约 99 m ─→┘└── 约143 m ──┘
     陆侧第一条平行街：桥面 ≥ 6.0 时从桥下穿过，否则截断
```
