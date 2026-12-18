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
| `node scripts/shot.mjs <outDir> overview far` | 截图，并打印绘制调用、三角面数和控制台错误 |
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

## 路线图

- [x] 城市规划与渲染、夜景、信号灯与交通
- [x] 人物、碰撞、室内；全城空心化（商店、车站、地下街、公共建筑）
- [x] 停车场 / 出行 / 进出城交通平衡；城市地图、传送列表、门图标
- [ ] 路口通行效率优化（进行中）
- [ ] 分区域地图与细化
- [ ] 剧情内容
- [ ] 多人联机

## 许可证

尚未指定。在仓库添加 LICENSE 之前，默认保留所有权利。
