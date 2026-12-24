# 微町 MicroTown

> 一座可以走进每一扇门的三维城市。three.js + Vite，纯程序化生成，无外部模型与贴图。
> A walkable procedural 3D city (~158k residents) built with three.js — every shop, station and public building is enterable, seamlessly.

**仓库**：<https://github.com/IceThunder/MicroTown>
**协作规则**：人类开发者先读 [CONTRIBUTING.md](CONTRIBUTING.md)，AI Agent 先读 [AGENTS.md](AGENTS.md)（两者必须遵守）。

---

## 项目简介

微町是一座 3.84 km × 3.84 km、人口约 15.8 万的现代城市。街区与路网沿用日本式整齐规划，商业氛围参照上海、深圳。全城由一个固定种子的城市规划（`src/plan/`）确定性生成。

| 方面 | 内容 |
|---|---|
| **城市** | 主干道 / 大道 / 街道三级路网，CBD 三座超高层，住宅小区，学校 59 所，医院、图书馆、商场、博物馆、大学等 |
| **自然** | 绿川由北向南穿城，两岸为河畔绿道；城市东北有镜湖 |
| **轨道交通** | 2 条轻轨环线 + 放射线（全部高架，交叉处 L5 走上层高架）；地铁 M1 在地下；41 个车站，其中 12 个换乘站 |
| **空心建筑** | 约 6500 间商店、全部车站、地下商业街、公共建筑、中央站交通枢纽、客运站、写字楼地下大堂都能直接走进去，不切换场景（为多人联机准备）；只有住宅精装房间（B/C 类）按 `E` 进入独立场景 |
| **交通** | 17 种车辆，信号灯联动，有停车场车位管理、出行目的地和进出城城门，长时间运行不会堵死 |
| **人物** | 第三人称 / 第一人称角色，可步行、冲刺、飞行、传送；碰撞覆盖楼梯、扶梯、地下空间 |
| **界面** | 城市地图（`M`）、传送列表（`L`）、门图标、小地图、时间与画质控制；默认简体中文，可切换英文和日文 |
| **地区设置** | 默认右侧通行 + 简体中文，`?drive=left`、`?lang=en/ja/zh-en` 可切换 |

所有招牌和品牌都是虚构的，不使用任何真实品牌或商标。

## 快速开始

```bash
npm ci               # 安装依赖（运行时只有 three；开发依赖为 vite、playwright-core）
npm run dev          # 开发服务器，在浏览器打开终端显示的地址
npm run build        # 生产构建到 dist/（dist 不提交到仓库，由 GitHub Actions 部署到 Pages）
npm run plan:stats   # 在 Node 中打印城市规划统计（不需要浏览器）
```

**URL 参数**

| 参数 | 作用 |
|---|---|
| `?t=21` | 开场时间（0–24 时） |
| `?cam=x,y,z,tx,tz` | 相机位置与注视点 |
| `?nobloom` | 关闭泛光 |
| `?lang=zh-CN\|en\|ja\|zh-en` | 界面语言 |
| `?drive=right\|left` | 通行方向 |

**无界面测试工具**（需要 Chromium；在 CI 中由 `npx playwright-core install chromium` 提供，本地用 `CHROMIUM=/path/to/chrome`）

| 命令 | 作用 |
|---|---|
| `node scripts/shot.mjs <outDir> overview far` | 截图，并打印绘制调用、三角面数和控制台错误（`QUERY=drive=left` 附加 URL 参数） |
| `node scripts/inspect.mjs <route.json> <outDir> --dist <绝对路径> --small` | 第一人称巡查：按路线传送、行走、按键、截图，输出遥测数据 |

## 操作说明

| 操作 | 说明 |
|---|---|
| 左键拖动 / 右键拖动 / 滚轮 | 平移 / 旋转 / 缩放（俯视模式） |
| `H` | 显示或隐藏全部界面 |
| `V` | 切换步行模式：`WASD` 移动，`Shift` 冲刺，`Space` 跳，`Q`/`E` 转向，`G` 第一人称，`F` 飞行，`T` 输入坐标传送，`U` 脱困 |
| `L` / 顶部「传送」 | 传送列表：车站、枢纽、地标、公园、商业街、住宅小区、最近位置，可搜索 |
| `M` / 顶部「地图」 | 全屏城市地图：拖动、缩放、悬停显示名称，点击后确认传送；`Esc` 关闭 |
| `E` | 进入住宅房间（门上有绿色图标） |

**门图标**：步行时，60 m 内可进入的门上方会浮现小图标。
- **颜色：** 住宅为绿色，商店为橙色，轨道交通为蓝色，公共建筑为紫色，办公大堂和地下连通为青色，枢纽和客运站为红色。
- **空心建筑：** 门是敞开的，直接走进去即可。

打开地图或传送列表时会释放鼠标锁定，并屏蔽移动按键。

## 目录结构

```text
src/
  main.js            启动流程（pipeline 顺序）、渲染、后处理、ctx 定义        ← 维护者
  core/              共享基础设施：碰撞网格、LOD、信号灯、i18n、地区、随机数    ← 维护者
  plan/              确定性城市规划数据（路网、地块、门、交通、设施、小区）       ← 维护者
  world/             地形、水面、公园
  roads/             道路、桥梁、轻轨高架与车站、地下线路（underground/）
  buildings/         通用建筑、地标（landmarks/）、小区（compounds/）、设施、临街店面、入口
  props/ signage/    街道设施、招牌 / LED
  traffic/           车辆、停车场（parking.js）、出行（trips.js）、路径（router.js）
  hollow/            空心建筑框架（index.js）与全城生成（city/：商店、轻轨、地铁、公共建筑、地下街、地下连接）
  interior/          住宅箱庭房间（rooms/）与开放式室内 builder（open/，被 hollow 复用）
  player/            角色、碰撞查询、相机
  interaction/       门交互（E 提示）
  ui/                HUD、小地图、城市地图、传送列表、门图标
  districts/         分区细化：每个区一个文件（nw.js … se.js），见 DISTRICTS.md
scripts/             planStats / shot / inspect 测试工具
docs:                AGENTS.md（Agent 合约）、CONTRIBUTING.md（协作流程）、HOLLOW.md（空心建筑合约）、INTERIORS.md（室内合约）
```

## 设计文档

| 文档 | 内容 |
|---|---|
| [AGENTS.md](AGENTS.md) | 技术合约（坐标、`ctx` API、性能预算、风格）以及 Agent 的协作规则 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Issue、分支、PR、评审、合并流程，模块归属，防冲突规则 |
| [HOLLOW.md](HOLLOW.md) | 空心建筑框架合约与全城推广记录 |
| [INTERIORS.md](INTERIORS.md) | 住宅房间与室内 builder 合约 |
| [DISTRICTS.md](DISTRICTS.md) | 9 个行政区与分区细化合约（一区一文件） |
| [SDK.md](SDK.md) | 程序化底座 `src/sdk/` 速查（几何、材质、招牌图集、预制件） |
| [docs/rfc/](docs/rfc/) | 设计提案（RFC），例如 0001 河道路网重构 |

## 路线图

> 进度看板：[MicroTown 开发看板](https://github.com/users/IceThunder/projects/2)（最后更新 2026-12-20）

**已完成**
- [x] 城市规划与渲染、夜景、信号灯与交通
- [x] 人物、碰撞、住宅房间；全城空心化（商店、车站、地下街、公共建筑、交通枢纽、客运站、写字楼 / 小区 / 超高层地下连接）
- [x] 交通平衡：停车场车位、出行目的、进出城城门；车道变换与性能优化（更新耗时约 4 ms）；偶发路口死锁修复
- [x] 城市地图（`M`）、传送列表（`L`）、门图标；9 个行政区与区域地图界面
- [x] 分区细化第一版：9 个区的街边细节、全城街区内部空地填充、公共建筑场地
- [x] 中式道观 / 寺庙；公共建筑临街、侧面、背面的真实窗洞；第一个私密房间样板（酒店客房）
- [x] 性能：全城俯视绘制调用由约 550 降到约 380（预算 500）
- [x] 协作基础：GitHub 流程、CI 冒烟测试、Pages 在线试玩、`src/sdk/` 程序化底座、`ctx.spatial` / `ctx.events` 等扩展钩子（[#81](https://github.com/IceThunder/MicroTown/issues/81)）

**进行中：河道路网重构（[RFC 0001](docs/rfc/0001-river-roads.md)，[#40](https://github.com/IceThunder/MicroTown/issues/40)）**

目标：撤掉 11 座单车道跨河桥，中轴大桥改为双向 8 车道，两岸修双向 6 车道的滨河大道，河上不设十字路口，改用弯道立交。新路网现在是默认路网；旧路网暂时可用 `?roads=v1` 打开对照，随后删除。

| 阶段 | 内容 | 状态 |
|---|---|---|
| P0 | 统一道路查询接口 `roadQuery`，各模块切换完成 | ✅ |
| P1 / P1b / P1c | 新路网规划数据、斜交桥、匝道接外侧车道、受保护地块、平面穿越和超短路段修正 | ✅ |
| P2 / P2b / P2c | 连续弯道路面与标线、+6.5 m 桥梁与匝道、地形公园与亲水平台 | ✅ |
| P4 / P5 / P6 | 多层碰撞（桥上桥下），沿曲线的附属物与出口标志，细调 | ✅ |
| P3 | 新路网交通（单行匝道、合流 / 分流、T 字口信号）：48 h 长时间模拟已通过（[#52](https://github.com/IceThunder/MicroTown/issues/52) / [#93](https://github.com/IceThunder/MicroTown/pull/93) / [#124](https://github.com/IceThunder/MicroTown/pull/124)） | ✅ |
| P7 | 新路网默认开启，删除旧分支（[#56](https://github.com/IceThunder/MicroTown/issues/56)） | 🔄 已默认开启，待删旧分支 |

**进行中：其他**
- [ ] 私密细节房间扩展：办公室、影院放映厅（[#31](https://github.com/IceThunder/MicroTown/issues/31)）
- [ ] 交通车速提升、`traffic.js` 纯拆分（[#33](https://github.com/IceThunder/MicroTown/issues/33)、[#81](https://github.com/IceThunder/MicroTown/issues/81)，等 P3 合并后开始）
- [ ] 加载性能：分区步骤 ≤ 1.5 s（[#67](https://github.com/IceThunder/MicroTown/issues/67)）

**计划中**
1. **按街区逐步细化**
   - 每个小区的景色；
   - 空心公共建筑和设施；
   - 可进入房间的室内装潢；
   - 第一人称视角下能看到的细节。

   空间按[空间分类规则](INTERIORS.md#零空间分类规则)分两类：公共空间做成直接走入的空心建筑，私密空间做成独立加载的细节房间。
2. **多人联机。** 开放之后，再考虑私密房间的买卖、租用和进入权限。
3. **驾驶交通工具。** 必须和**道路保障部门**、**交通警察**的功能联动，防止玩家车辆造成交通瘫痪。初步规则方向：
   - 玩家车辆同样遵守信号灯和车道规则；
   - 禁止在车道、路口、公交站、消防通道停车；
   - 违停超时会被拖移；
   - 事故自动处理和清障，由道路保障车或拖车负责；
   - 交警可以对拥堵点临时管制或疏导；
   - 玩家车辆在拥堵区域有数量上限。

   开工前会先提 RFC。

其他内容之后再考虑。

**不在计划内：剧情。** 本项目不做官方剧情。欢迎其他开发者在自己的 fork 或分支里制作剧情或玩法模组，但除非必要（例如需要新的公共接口），不会合并进 main。需要的接口请提 `rfc` Issue。

## 许可证

尚未指定。在仓库添加 LICENSE 之前，默认保留所有权利。
