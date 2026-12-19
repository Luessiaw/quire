# 0002 Codex 审批路由到 user

> 类型：决策 · 状态：accepted · 最后验证：2026-12-19
> Quire 始终把 Codex 的 approval request 路由到 user，不交给自动 reviewer。

## 背景

Codex 0.172.0 的 `approvalsReviewer` 支持 `user`、`auto_review` 与
`guardian_subagent`。如果使用自动 reviewer，沙箱升级请求会被 subagent 审查并自动
批准，DSH 的 `approval/asked` 不会出现，用户也就看不到审批卡。

2026-12-19 的原始 app-server 冒烟显示：`thread/start` 未显式设置 reviewer 时，沙箱
升级走了 `item/autoApprovalReview/started` / `completed` 与 `guardianWarning`，命令
直接执行。显式设置 `approvalsReviewer=user` 后，同一请求变为
`item/commandExecution/requestApproval`，拒绝后命令不执行。

## 决定

- `thread/start`、`thread/resume` 和权限更新都显式传 `approvalsReviewer: 'user'`。
- DSH 的三档权限 preset 继续映射到 Codex 的 `sandbox` 与 `approvalPolicy`。
- 审批回答仍由 DSH approval 服务处理，不引入 `auto_review` / `guardian_subagent`
  作为 Quire 的默认值。

## 后果

- 沙箱升级请求会进入 DSH 审批卡，用户可看到并选择允许一次或拒绝。
- 当前 DSH 审批面板只有 `allowed-once` / `rejected`；本会话授权尚未实现。
- 升级 Codex 后需要重新跑原始冒烟，确认 `approvalsReviewer` 仍为 `user`，且请求
  继续到达客户端。

## 证据

- 2026-12-19 raw smoke：`thread/start ... approvalsReviewer="user"
  sandbox={"type":"readOnly","networkAccess":false}` 后出现
  `REQUEST item/commandExecution/requestApproval`；拒绝后命令未执行。
- 2026-12-19 DSH 会话事件：`approval/asked` + `approval/decided`
  （`allowed-once` 与 `rejected` 均出现）。
- Quire 提交 `a361ad3`。
