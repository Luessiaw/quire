# Quire

Quire 是一个 **Codex 的网页工作台**：前端与交互规则取自
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) `0.2.1-rc.5`，
驱动层把 Codex app-server 协议翻译成 DSH 的 session 事件。

> Based on DeepSeek Harness 0.2.1-rc.5. This is a **vendored snapshot**:
> Quire does not track DSH upstream.

## 构建

```bash
bash scripts/build.sh
```

DSH 源码已在 `vendor/dsh`（固定 `b830ec9`），不需要再下载 DSH。
脚本按锁文件安装 npm 依赖，然后调用 DSH 官方构建；需要 Node 24、pnpm、
C 编译器（native addon）与可下载的 Electron 依赖。

## 状态

驱动层 MVP 已实现：Codex app-server 的 thread/turn、工具链、审批、取消、resume、
模型与推理等级、额度与用量均已接入 DSH 会话事件，并通过 fake Codex 集成测试。
真实 Codex 的网页 M1 链路已通过：新建会话、项目根 cwd、流式回答、命令审批卡
（允许一次 / 拒绝）、命令输出与刷新持久化。DSH 权限三档已映射到 Codex，并强制
`approvalsReviewer=user`，沙箱升级请求会进入 DSH 审批流程。

2026-12-21 起，本项目已作为生产工作台部署（部署配置留在私有仓库）；`/healthz` 提供
无 cookie 的健康检查。UI 品牌为 **Codex [Quire]**：自绘图标、绿/黑配色，由 `packages/quire-web` 浏览器客户端插件替换 DSH 品牌插槽和主题；DSH 引擎源码
保持冻结。旧原生 Codex 历史读取未实现，生产按用户决定不迁移旧历史；MCP/web/image
工具卡与队列 UI 等仍在继续完善。

开发、类型检查与 fake smoke 的步骤见 [`docs/runbooks/development.md`](docs/runbooks/development.md)；
文档索引见 [`docs/README.md`](docs/README.md)。

## 结构

```text
vendor/dsh/              冻结的 DSH 0.2.1-rc.5（b830ec9，见 PIN）
packages/quire-driver/   协议翻译与生命周期（独立包）
packages/quire-web/      浏览器品牌/主题客户端插件
packages/quire-recovery/ 一次性 Codex 历史回填插件（需生产 patch 显式配置）
scripts/                 构建与开发启动脚本
docs/                    公开文档与索引
```

## 与上游的关系

- DSH：MIT，见 `LICENSE` 与 `NOTICE`；Quire 只借用其当前版本的页面与规则，
  不跟随上游升级。
- Covro：MIT；本仓库可能包含从其协议层提取的代码，保留版权与来源注释。
- Codex：OpenAI 的产品与商标；Quire 不是 OpenAI 官方项目，界面中的 Codex 名称和
  自绘图标仅用于描述工作台风格。

## 安全

本仓库不包含部署配置、主机名、个人路径、账号或 token。部署方式由使用者自备。

## 许可证

MIT，见 `LICENSE`。
