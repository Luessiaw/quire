# Quire

Quire 是 Codex 的网页工作台：前端与交互规则取自 vendored DSH 0.2.1-rc.5，
`packages/quire-driver` 把 Codex app-server 协议翻译成 DSH session 事件。

## 先读

- 当前进度与验收：由父仓库 `AGENTS.md` 的 Quire 路由指向运维仓库任务表。
- 文档索引：`docs/README.md`
- 架构与协议边界：`docs/reference/architecture.md`
- 对话内交互图只显示文字：`docs/incidents/2026-12-23-inline-visualization.md`
- 开发与验证：`docs/runbooks/development.md`

## 边界

- DSH 是冻结快照，不要按上游升级或批量改写 `vendor/dsh`。
- 浏览器品牌是 **Codex [Quire]**；品牌/主题/可见文案由 `packages/quire-web` 客户端插件提供（`dsh.client`，host 入口 `src/host.js`），构建脚本只处理标题、favicon、manifest 收尾。
- `scripts/dev-codex-setup.sh` 是开发入口，不是部署入口；包含主机特定路径。
- 2026-12-21 起生产已切到 Quire；旧历史导入与回退演练已按用户决定取消，Q4-T02 真机验收与 Q4-T04 社区发布仍待办。
- 构建产物（`dist/`、`lib/`、`.dsh-build/` 等）不是源码；不要为了让工作树干净而提交它们。
