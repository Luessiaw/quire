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

早期开发中：仓库骨架与驱动包，尚未可用。当前生产前端是另一个项目，不在本仓库。

## 结构

```text
vendor/dsh/              冻结的 DSH 0.2.1-rc.5（b830ec9，见 PIN）
packages/quire-driver/   协议翻译与生命周期（独立包）
packages/quire-web/      前端构建与少量适配（待建）
docs/                    公开文档
```

## 与上游的关系

- DSH：MIT，见 `LICENSE` 与 `NOTICE`；Quire 只借用其当前版本的页面与规则，
  不跟随上游升级。
- Covro：MIT；本仓库可能包含从其协议层提取的代码，保留版权与来源注释。
- Codex：OpenAI 的产品；Quire 不是 OpenAI 官方项目。

## 安全

本仓库不包含部署配置、主机名、个人路径、账号或 token。部署方式由使用者自备。

## 许可证

MIT，见 `LICENSE`。
