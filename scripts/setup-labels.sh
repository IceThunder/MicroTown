#!/usr/bin/env bash
# One-time: create the repository labels used by CONTRIBUTING.md (needs the GitHub CLI, `gh auth login`).
# Usage: bash scripts/setup-labels.sh IceThunder/MicroTown
set -euo pipefail
REPO="${1:-IceThunder/MicroTown}"
mk() { gh label create "$1" --repo "$REPO" --color "$2" --description "$3" --force; }
for a in core plan world roads buildings hollow interior traffic player ui tooling docs; do mk "area:$a" 1d76db "区域：$a"; done
mk type:bug d73a4a "缺陷"
mk type:feature a2eeef "功能 / 任务"
mk type:perf fbca04 "性能"
mk type:refactor cfd3d7 "重构（不改行为）"
mk rfc 5319e7 "共享接口 / 合约变更，先讨论"
mk plan-change b60205 "改变规划数据（需 plan:stats 对比）"
mk needs:api 0e8a16 "需要其他区域提供接口"
mk blocked 000000 "被阻塞"
mk agent 7057ff "由 AI Agent 执行"
mk "good first issue" 7057ff "适合新人"
mk skip-changelog ededed "不进发布说明"
