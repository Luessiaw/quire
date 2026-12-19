# Quire

Quire 是 Codex 的网页工作台：前端与交互规则取自 vendored DSH 0.2.1-rc.5，
`packages/quire-driver` 把 Codex app-server 协议翻译成 DSH session 事件。

## 先读

- 当前进度与验收：由父仓库 `AGENTS.md` 的 Quire 路由指向运维仓库任务表。
- 文档索引：`docs/README.md`
- 架构与协议边界：`docs/reference/architecture.md`
- 开发与验证：`docs/runbooks/development.md`

## 边界

- DSH 是冻结快照，不要按上游升级或批量改写 `vendor/dsh`。
- `scripts/dev-codex-setup.sh` 是开发入口，不是部署入口；包含主机特定路径。
- M1 网页验收已通过；Q3 能力对齐与生产部署尚未完成。
- 构建产物（`dist/`、`lib/`、`.dsh-build/` 等）不是源码；不要为了让工作树干净而提交它们。
