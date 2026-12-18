# 0001 固定 DSH 源码快照

> 类型：决策 · 状态：accepted · 最后验证：2026-12-19
> Quire 使用 `vendor/dsh` 中的 DSH 0.2.1-rc.5 快照，不跟随上游升级。

## 背景

Quire 是 Codex 的网页工作台。前端与交互规则取自 DeepSeek Harness 0.2.1-rc.5，
驱动层把 Codex app-server 协议翻译成 DSH 的 session 事件。前端与宿主行为需要可重复，
而不是随上游版本漂移。

## 决定

- 将 DSH 0.2.1-rc.5（commit `b830ec9`）作为源码快照放入 `vendor/dsh/`。
- `scripts/build.sh` 直接使用该快照构建，不下载 DSH。
- 升级 DSH 是单独的决策，不作为父项目日常跟随；Quire 不宣称跟踪上游。
- 前端与交互规则的适配通过 vendor 快照中的改动或启动 patch 落地。

## 后果

- 升级 DSH 需要重新跑构建、类型检查、fake Codex 测试与真实 Codex 验收。
- 上游修复不会自动进入 Quire。
- 对前端行为的定制必须显式记录在 vendor 改动或 patch 中，不能假设上游会接受。

## 证据

- `vendor/dsh/PIN` 固定 `commit: b830ec9`。
- `README.md` 与 `LICENSE`/`NOTICE` 记录来源与许可证。
- 源码快照引入见提交 `616be6d`。
