# Quire 架构

> 类型：参考 · 状态：active · 最后验证：2026-12-19
> Quire 由 vendor 的 DSH 前端/宿主与 `quire-driver` 组成；驱动把 Codex app-server 协议翻译成 DSH session 事件。

## 组件

| 路径 | 职责 |
|---|---|
| `vendor/dsh/` | 冻结的 DSH 0.2.1-rc.5 源码快照，提供网页前端、session、agent、approval 与 LLM adapter 基础设施 |
| `packages/quire-driver/` | Quire 驱动包：Codex app-server JSON-RPC、thread 映射、事件投影与 DSH 插件接入 |
| `packages/quire-web/` | 浏览器客户端插件：品牌插槽、主题 token、可见 DSH 文案适配；不修改 vendor DSH |
| `scripts/build.sh` | 从 vendor 快照构建 DSH artifacts 与 web 产物 |
| `scripts/dev-codex-setup.sh` | 开发用启动脚本：同步源码、生成 `quire-patch.yml`/`quire-hide.yml`、构建并运行 headless、resume 或 web 模式 |
| `docs/` | 项目文档与索引 |

## 协议边界

Codex 侧通过 app-server JSON-RPC over stdio 通信；DSH 侧通过 session 事件、approval 服务与
LLM adapter 接收。驱动包内部分工如下：

| 模块 | 职责 |
|---|---|
| `src/rpc.ts` | 启动 Codex app-server、JSON-RPC 请求/通知/响应，处理超时与清理 |
| `src/session.ts` | `CodexThread` 生命周期：`thread/start`、`thread/resume`、`turn/start`，聚合文本与 turn 结果 |
| `src/thread-map.ts` | 把 DSH session id 持久化映射到 Codex thread id 与 cwd，使用原子写 |
| `src/dsh-events.ts` | 把 Codex 通知投影为 DSH `turn/start`、`step/start`、`tool/call`、`tool/result`、`assistant/message`、`turn/end` 等事件 |
| `src/runner.ts` | 串联 thread、turn、审批回调、权限切换与中断 |
| `src/plugin.ts` | DSH 插件入口：AgentFactory、LLM adapter、额度路由与启动时入口隐藏 |
| `src/quota-ui-script.ts` | 输入框底部额度行与设置页额度卡片：对接 `/quire/quota`，渲染 5 小时/本周窗口与刷新时间 tooltip |

## 当前实现范围

- 初始化 app-server，创建与恢复 thread，持久化 session 到 thread 的映射。
- 为每个 CodexAgent 建立独立 DSH scope，通过 sessionPersistence 写入 DSH session 与事件。
- 发送 turn，实时转发 assistant 文本增量，聚合 assistant message 与 token usage。
- 把命令执行映射为 DSH `tool/call` 与 `tool/result`；处理命令、文件变更与权限审批请求。
- `tool/call` 前先写入 assistant/message 的 tool-call block；turn 结束前未结算的工具补合成 error tool/result，保证 DSH session v4 可重放。
- assistant 文本在工具调用与 steer 边界切分为独立 assistant/message；每条消息独占一个 DSH step，上一 step 的工具全部结算后，下一段 assistant 内容触发 `step/end` 与 `step/start`；每次提交结束当前 stream attempt。
- 支持取消时发送 `turn/interrupt`，运行中的追加可转发 `turn/steer`。
- 从 sessionPersistence 恢复 DSH session，并按最后权限 preset 恢复 Codex thread。
- 将 DSH 三档权限 preset 映射为 Codex `sandbox`/`approvalPolicy`，并强制 `approvalsReviewer=user`；会话内切换通过 `thread/settings/update` 更新当前 thread，不再用 `thread/resume(excludeTurns)` 重建 thread。
- 暴露 Codex 模型目录和推理等级；会话内切换模型/推理等级可传到 Codex。
- 收到 `mcpServer/elicitation/request` 时明确返回 decline，避免会话挂起。
- 提供 `account/rateLimits/read`、`/quire/quota`、输入框底部额度行与设置页额度卡片（5 小时/本周剩余、刷新时间、更新时间）；每轮 token 由 DSH 的 `deriveTurnTokenUsage` 从 assistant/message usage 派生。
- 提供 fake Codex 集成测试，覆盖模型目录、额度、turn、工具链、审批与 thread resume；plugin-smoke 覆盖工具/steer 的 assistant 文本切分，fake-smoke 断言 assistant 消息独占 step，并用 DSH `session-format-catalog` 严格校验。
- 工具卡映射：`commandExecution` → DSH `bash` 终端卡（command/description/workdir）；`fileChange` → `edit`/`write` 工具卡并携带 diff `meta`（由 unified diff 或 raw 内容还原 oldText/newText）；`reasoning` summary → assistant/message 的 reasoning 块；`turn/start` 显式传 `summary=auto`。

## 验证状态

- 真实 Codex 的网页 M1 六步已通过：新建会话、项目根 cwd、流式回答、审批卡
  （允许一次 / 拒绝）、命令输出与刷新持久化。DSH 会话事件中可见
  `approval/asked` 与 `approval/decided`。
- 权限三档映射已在真实会话验证：`read-only` 下沙箱升级会发出审批请求；审批路由
  必须显式设置 `approvalsReviewer=user`（见 `docs/decisions/0002-codex-approval-reviewer.md`）。
- 模型与推理等级、三档权限已在真机验证：选择 `gpt-5.6-luna` / `high` 后，`model/selection` 与 turn settings 均记录该值；MCP elicitation 已实现明确拒绝。
- DSH-only 的目标、子代理、工作流、定时、轨迹、交付物入口已隐藏并通过网页检查。
- steer、重启恢复、真实 cancel（assistant `interrupted=true`、`turn/end` `error=interrupted`）和两会话并发已验证；queue 仅由 fake 覆盖且用户暂不需要 UI 验证。
- token usage 映射已通过校验；输入框底部额度行、设置页额度卡片、每轮 token/breakdown 与 assistant source 模型归因均已真机验证，旧悬浮徽标已移除。
- 工具卡 presenter 已通过 fake-smoke 与真机验证：命令终端卡、新增文件 diff 卡、`gpt-5.6-luna` + `high` 的 reasoning 思考块均正常；reasoning summary 事件在 web.log 可见。会话内权限切换于 2026-12-21 真机验证通过：`thread/settings/update` 生效、模型保持、无 `thread replaced`、审批卡正常。
- 2026-12-21 生产验证：侧栏缺失源于 22 条继承的 workspace 归档记录；取消归档后 `srv` 组 21 条历史可读，两个 legacy-cwd 测试会话移入 quarantine，Q3-T09 关闭。旧 `fb289b44` 的 DSH 日志仅含设置事件，其 Codex 线程历史按用户决定不再导入。
- 生产部署配置在私有运维仓库；`scripts/dev-codex-setup.sh` 仍只是开发入口，包含主机特定路径与 Codex 二进制路径。
- 前端由 vendor DSH 加启动 patch 交付；`packages/quire-web` 通过 `dsh.client` 作为客户端插件加载，负责 ChatGPT [Quire] 品牌和主题。构建脚本只对 web dist 做标题/favicon/manifest 收尾，不改 DSH 源码。
