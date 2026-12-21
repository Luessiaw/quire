# Quire 开发与验证

> 类型：手册 · 状态：active · 最后验证：2026-12-19
> 在本地或 codex 服务用户下构建 Quire、运行驱动检查与开发模式验证的步骤。

## 前置条件

- Node.js 24、pnpm、C 编译器与可下载的 Electron 依赖（见 `README.md`）。
- `vendor/dsh` 已存在且 `vendor/dsh/PIN` 固定为 `b830ec9`，无需重新下载 DSH。

## 构建

```bash
bash scripts/build.sh
```

脚本按锁文件安装依赖并调用 DSH 官方 artifacts 构建，产物在
`vendor/dsh/apps/web/dist/index.html`。随后把 `packages/quire-web/assets/` 的品牌 favicon
与 PWA manifest 写入 dist，并以 `ChatGPT [Quire]` 作为页面标题。

## 驱动类型检查

```bash
vendor/dsh/node_modules/.bin/tsc -p packages/quire-driver/tsconfig.json --noEmit
```

## 编译并运行 fake Codex 集成测试

```bash
vendor/dsh/node_modules/.bin/tsc -p packages/quire-driver/tsconfig.build.json
cd packages/quire-driver
node dist/fake-smoke.js
```

测试使用 `test/fake-codex.mjs`，覆盖初始化、模型目录、额度、turn、工具链、审批与
thread resume。成功时应输出 `turn: completed "pong"`，并以退出码 0 结束。

## 开发模式

`scripts/dev-codex-setup.sh` 面向 codex 服务用户，默认路径是服务侧路径，不能在 dsh agent
中直接当成部署命令运行。它会把源码同步到 `DEST`，生成：

- `quire-patch.yml`：启用 `quire-driver`（Codex 配置）与 `quire-web`（浏览器品牌/主题客户端插件）；
- `quire-hide.yml`：隐藏 DSH-only 入口、`ui-brand-official` 与 `ui-settings-models`。

支持的模式由 `QUIRE_MODE` 选择：

```bash
QUIRE_MODE=headless  # 一次无头 prompt（默认）
QUIRE_MODE=resume    # resume smoke
QUIRE_MODE=web       # 启动开发 web 服务
```

该脚本包含主机特定的 Codex 二进制、监听地址与 public URL；它不是生产部署入口。生产部署
配置在私有运维仓库，当前状态见 `README.md` 的「状态」章节；品牌与主题由
`packages/quire-web` 提供，`scripts/build.sh` 在 web 构建后设置标题、favicon 与 manifest。
