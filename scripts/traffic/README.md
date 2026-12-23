# 交通长时间模拟（soak）与诊断脚本

这些脚本来自 RFC0001 P3（#52 / PR #93）的交通 Agent，接手者可以直接用。它们是诊断工具，不属于运行时代码。

| 脚本 | 用途 |
|---|---|
| `soak.mjs` | 无头浏览器 + `window.__city.debugStep` 固定步长长时间模拟，按游戏时间采样 `ctx.traffic.stats()` |
| `soakReport.mjs` | 读取 `soak.mjs` 日志，按数据完整性、卡死率、增长、逆行、无出口和报错规则判定 PASS/FAIL 并汇总关键指标 |
| `stuck150.mjs` + `chain.js` | 卡死链路转储：找出停了 150 s 以上的车，沿阻挡关系追到队首 |
| `speedprof.mjs` | 分时段平均车速、路口通过量、重叠抽样审计 |
| `v2.mjs` / `ramp.mjs` / `tees.mjs` / `cov.mjs` | roadsV2 专用：匝道使用率、T 字口、车道覆盖等统计 |

用法提示：
- 先构建快照：`npx vite build --outDir <ABS>/.scratch/snap`
- 新路网加 `?roads=v2`，或用 `QUERY=roads=v2`
- 页面上可以开 `?ovdbg=1` 输出逐操作的重叠日志
- 部分脚本里可能写死了原 Agent 的路径或参数，使用前请先打开看一下并按需修改
