# MicroTown 协作开发规则（人类与 Agent 通用）

目标：多人、多 Agent 并行开发时，**不改同一个文件，不破坏别人依赖的接口，不让 main 坏掉**。
本文件规定流程。技术合约（坐标、`ctx` API、性能预算）见 [AGENTS.md](AGENTS.md)。AI Agent 还必须遵守 AGENTS.md 第一部分的额外规则。

---

## 1. 核心原则

1. **先认领，再动手。** 每项工作都对应一个 Issue。认领方式是把 Issue 分配给自己，并开一个 Draft PR。没有 Issue 的改动不会被合并。
2. **一个 Issue 对应一个分支和一个 PR。** PR 要小（建议不超过 400 行有效改动）。大功能拆成多个按顺序合并的 PR。
3. **按目录划分归属。** 每个目录有负责人（见 `.github/CODEOWNERS` 和下面第 3 节）。改别人目录下的文件，要先在 Issue 里征得负责人同意，或请负责人来改。
4. **共享接口先改合约，后改实现。** 共享文件见第 4 节，改动要走"合约 PR"流程。
5. **main 永远可运行。** 只能通过 PR 合并，CI 必须全部通过，不允许直接推送，不允许强推。
6. **结果可复现。** 城市规划由固定种子生成，任何人在任何机器上得到的城市必须完全一致。不能用 `Math.random()`，要用 `src/core/rng.js`。

## 1.1 项目范围

- **剧情和玩法模组：** 欢迎在自己的 fork 或分支里做，但除非必要（例如需要新增公共接口），不会合并进 main。
- **新的空间内容：** 必须遵守 INTERIORS.md 第零节的空间分类规则：公共空间做成空心建筑，私密空间做成独立加载的房间。
- **驾驶类功能：** 开工前必须先提 RFC，并说明和道路保障、交警系统如何联动。

## 2. 工作流程

```text
Issue（带 area 标签和验收标准）
  → 分配给自己，状态移到 In progress
  → 从最新 main 建分支：<type>/<area>-<issue号>-<简述>
       例：feat/traffic-142-junction-reservation、fix/hollow-151-hub-stair
  → 尽早开 Draft PR，标题以 "[WIP]" 开头，正文写 "Closes #142"
  → 小步提交，每天至少 rebase 一次 main
  → 自测：npm run build、plan:stats、截图/巡查（第 6 节）
  → 改成 Ready for review，CODEOWNERS 自动请负责人评审
  → CI 通过 + 至少 1 个负责人批准 → Squash merge（通过合并队列）
  → Issue 自动关闭，Project 看板卡片移到 Done
```

**提交信息**使用 Conventional Commits：`feat(traffic): ...`、`fix(hollow): ...`、`docs: ...`、`perf(roads): ...`、`refactor(ui): ...`。
`type` 取值：feat、fix、perf、refactor、docs、test、chore、plan。其中 `plan` 表示改了规划数据，见 4.2。

**分支保护（main）**
- 必须通过 PR 合并，且 CI 通过（`build`、`plan-stats`、`smoke`）。
- 必须由 CODEOWNERS 批准。
- 必须线性历史（只用 Squash）。
- 禁止强推和删除 main。
- 建议开启 Merge queue，防止两个各自通过 CI 的 PR 合并后才发生冲突。

## 3. 模块归属（谁改什么）

| 区域 | 目录 | 标签 | 说明 |
|---|---|---|---|
| **核心** | `src/main.js`、`src/core/**`、`index.html`、`vite.config.*`、`package.json` | `area:core` | 维护者负责，改动必须走合约 PR |
| **规划** | `src/plan/**` | `area:plan` | 维护者负责，改动必须附 `plan:stats` 对比 |
| 世界 | `src/world/**` | `area:world` | 地形、水面、公园 |
| 道路与轨道 | `src/roads/**` | `area:roads` | 道路、桥梁、轻轨（`transit/`）、地下线路（`underground/`） |
| 建筑 | `src/buildings/**`、`src/signage/**`、`src/props/**` | `area:buildings` | 通用建筑、地标、小区、设施、招牌、街道设施 |
| 空心建筑 | `src/hollow/**` | `area:hollow` | 框架文件 `hollow/index.js` 按核心规则对待 |
| 室内 | `src/interior/**`、`src/interaction/**` | `area:interior` | 住宅房间和开放式 builder |
| 交通 | `src/traffic/**` | `area:traffic` | 车辆、停车场、出行、路径 |
| 人物 | `src/player/**` | `area:player` | 角色、碰撞、相机 |
| 界面 | `src/ui/**` | `area:ui` | HUD、地图、传送列表、门图标 |
| 工具与文档 | `scripts/**`、`*.md`、`.github/**` | `area:tooling` / `area:docs` | |

规则：
- 一个 PR 尽量只动一个区域。跨区域的需求拆成多个 PR，按依赖顺序合并。
- 需要别人区域提供新能力时，在对方区域开 Issue（标签 `needs:api`）描述接口，不要自己去改。
- 新功能尽量放在**新文件**里（例如 `src/hollow/city/xxx.js`），再通过一行注册接入。这是减少冲突最有效的办法。

## 4. 共享文件与合约 PR

### 4.1 共享文件（改动最容易引起冲突）

| 文件 | 共享的内容 |
|---|---|
| `src/main.js` | 启动流程顺序和 `ctx` 定义 |
| `src/core/*` | `colliders.js`（碰撞网格）、`lod.js`、`signals.js`、`i18n.js`、`region.js`、`rng.js` |
| `src/hollow/index.js` | `H.register` 和 api |
| `src/plan/*` | 全城数据，下游所有模块都依赖它 |
| `src/interior/open/builder.js` | 公共建筑室内 |
| 文档 | `AGENTS.md`、`HOLLOW.md`、`INTERIORS.md` 中的合约章节 |

### 4.2 合约 PR 流程
1. 开 Issue，标签 `rfc` 加对应 area，写清新增或改变的接口：签名、语义、默认值，以及对现有调用方的影响。
2. 讨论确定后，先提一个**只改合约的小 PR**，包含：
   - 接口本身，旧行为保持不变（新增参数必须可选，默认等于旧行为）；
   - 文档更新；
   - 必要时提供兼容层。
3. 合约 PR 合并后，各区域再分别提实现 PR。
4. **规划改动**（`src/plan/**`）额外要求：
   - PR 正文贴出改动前后的 `npm run plan:stats` 对比；
   - 加 `plan-change` 标签；
   - 说明哪些下游模块受影响，并 @ 对应负责人。
   - 改变已有地块或门坐标的 PR，要附上受影响区域的截图。
5. **只增不改**：注册表类结构（pipeline 数组、`PUBLIC_KINDS`、`KINDS`、地标 builder 表、`H.register` 选项）只允许追加。删除或改名必须走 RFC。

## 5. 防冲突细则

1. **每行一个注册项。** `main.js` 的 pipeline 和各种注册表，每项占一行。追加时在末尾加一行，两个 PR 就不会改到同一行。（行很长的旧代码逐步改成这种格式。）
2. **i18n 文本放在自己的模块里**，用 `S(zh, en, ja)` 写，不要都往 `src/core/i18n.js` 里加。
3. **不提交生成物。** 以下内容由 `.gitignore` 排除：`dist/`（由 Pages 工作流构建）、`.scratch/`、截图、日志。
4. **临时文件放在 `.scratch/<你的名字或任务>/`。** 不要往 `scripts/` 里加临时脚本，需要的工具单独提 PR。
5. **不加新依赖。** 新增 npm 依赖必须走 `rfc`，并由维护者批准。
6. **大文件拆分要先说一声。** 打算拆分超过 1000 行的文件时，先在 Issue 里通知负责人，避免和正在进行的 PR 冲突。拆分要单独提 PR，不能混入功能改动。
7. **遇到冲突用 rebase 解决，不要合并 main 进分支。** 冲突发生在别人负责的区域时，请对方确认后再合并。
8. **长期分支要拆小。** 分支存活超过 5 天，应拆成可以独立合并的小 PR，或者用功能开关（URL 参数或 `ctx` 标志）先合并到 main，默认关闭。

## 6. 验证与性能（每个 PR 必须）

PR 模板里有对应的勾选项：

- [ ] `npm run build` 通过，浏览器控制台 0 个错误。
- [ ] 改了规划数据：贴出 `npm run plan:stats` 的前后对比。
- [ ] 改了画面：贴出 `node scripts/shot.mjs` 的截图，以及 `overview` / `far` 两个预设的绘制调用数和三角面数（前后对比）。性能预算见 AGENTS.md。
- [ ] 改了可走空间：贴出 `node scripts/inspect.mjs` 的路线和结果（位置、高度、是否卡住）。
- [ ] 改了交通：贴出长时间模拟数据（路上车辆数、卡住的车、平均速度），并说明是否随时间不断上涨。
- [ ] 用户能看到的文字都走 i18n，并按地区设置处理通行方向。

CI（`.github/workflows/ci.yml`）会自动执行构建、规划统计和无界面冒烟测试（加载城市、俯视截图、0 个控制台错误），截图作为 artifact 上传。

## 7. GitHub 功能的使用方式

| 功能 | 用法 |
|---|---|
| **Issues + 表单** | Bug、功能、任务、RFC 四种模板（`.github/ISSUE_TEMPLATE/`），必填区域和验收标准 |
| **标签** | `area:*`（区域）、`type:*`（类型）、`rfc`、`plan-change`、`needs:api`、`blocked`、`good first issue`、`agent`（由 AI Agent 执行） |
| **Projects 看板** | [MicroTown 开发看板](https://github.com/users/IceThunder/projects/2)：Backlog → Ready → In progress → Review → Done；字段：区域、执行者、优先级、预估(天)、迭代。用表单新建的 Issue 会自动加入看板 |
| **Milestones** | 每轮迭代一个里程碑，例如「交通效率」「分区地图与细化」「剧情」 |
| **Draft PR** | 认领任务的信号。看板上能看到谁在改哪个区域 |
| **CODEOWNERS** | 按目录自动请负责人评审（`.github/CODEOWNERS`） |
| **Merge queue** | 合并前用最新 main 再跑一次 CI，防止"各自通过、合并后坏掉" |
| **Actions** | `ci.yml`：构建、规划统计、冒烟截图。`pages.yml`：main 合并后自动部署到 GitHub Pages（在线试玩） |
| **Discussions** | 美术方向、玩法设计等开放讨论。讨论有结论后转成 Issue |
| **Releases** | 每个里程碑打 tag（`v0.x.0`），发布说明根据 PR 标签自动生成 |

## 8. 评审要点（评审人看什么）

1. 是否只改了自己区域的文件，越界改动有没有得到负责人同意。
2. 共享接口有没有保持向后兼容，文档有没有同步更新。
3. 性能数据是否在预算内，有没有每帧分配内存、每个物体一个 Mesh 之类的问题。
4. 是否保持确定性（种子随机数），以及是否用了 i18n 和地区设置。
5. 验证证据是否真实、能复现：截图、巡查数据、长时间模拟数据。
