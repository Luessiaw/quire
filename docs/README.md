# Quire 文档索引

> 类型：索引 · 状态：active · 最后验证：2026-12-24
> 按问题类型分层；规则条文见父仓库 `docs/README.md` §3，此处只做索引。

## 按问题找文档

| 你在问 | 读这里 |
|---|---|
| Quire 由哪些部分组成、Codex 与 DSH 的边界在哪 | [`reference/architecture.md`](reference/architecture.md) |
| 为什么把 DSH 固定为 vendor 快照 | [`decisions/0001-vendored-dsh-snapshot.md`](decisions/0001-vendored-dsh-snapshot.md) |
| 为什么审批必须路由到 user，而不是自动 reviewer | [`decisions/0002-codex-approval-reviewer.md`](decisions/0002-codex-approval-reviewer.md) |
| 怎么构建、类型检查、跑 fake smoke、启动开发模式 | [`runbooks/development.md`](runbooks/development.md) |
| 当前实现范围与尚未验证项 | [`reference/architecture.md`](reference/architecture.md) |
| 对话里的交互图为什么只显示一行文字 | [`incidents/2026-12-23-inline-visualization.md`](incidents/2026-12-23-inline-visualization.md) |
| 项目总览与状态摘要 | [`../README.md`](../README.md) |

## 文档一览

| 文件 | 类型 | 状态 | 一句话 |
|---|---|---|---|
| [`reference/architecture.md`](reference/architecture.md) | 参考 | active | 组件分工、协议边界与当前实现范围 |
| [`runbooks/development.md`](runbooks/development.md) | 手册 | active | 构建、检查与开发模式启动步骤 |
| [`decisions/0001-vendored-dsh-snapshot.md`](decisions/0001-vendored-dsh-snapshot.md) | 决策 | accepted | 固定 DSH 0.2.1-rc.5 快照，不跟随上游升级 |
| [`decisions/0002-codex-approval-reviewer.md`](decisions/0002-codex-approval-reviewer.md) | 决策 | accepted | Codex 审批必须路由到 user，不能自动批准 |
| [`incidents/2026-12-23-inline-visualization.md`](incidents/2026-12-23-inline-visualization.md) | 复盘 | frozen | 交互图显示异常的证据、复现步骤与验收要点 |
| [`incidents/`](incidents/) | 索引 | active | 事件记录目录 |
| [`reference/`](reference/) | 索引 | active | 参考文档目录 |
| [`runbooks/`](runbooks/) | 索引 | active | 手册目录 |
| [`decisions/`](decisions/) | 索引 | active | 决策目录 |
